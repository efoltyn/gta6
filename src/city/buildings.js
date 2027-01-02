/* ============================================================
   city/buildings.js — every lot becomes a REAL, walkable place or an
   ABANDONED gang-run derelict. Hooked by world.js via CBZ.cityBuildings.

   REAL buildings:
     • Shops (16 trades + a Realtor + a Chop Shop) — furnished interior,
       a counter and a vendor who runs the business.
     • Residences (apartments / office towers) — furnished rooms, a few
       residents, and many are FOR SALE / FOR RENT homes (city/realestate.js
       reads lot.building.home). One flagship tower carries a ground-floor
       GARAGE zone + an ELEVATOR to a penthouse.
   GANG HIDEOUTS (lot kind "abandoned"):
     • A walk-up of its street that a crew holds: every storey planned as
       rooms by city/fitout_gang.js, the street glass boarded over, and the
       gang's STASH on the count table. Each is assigned to a gang by
       city/gangs.js.

   Buildings stay ENTERABLE & climbable (the proven switchback-stair rig).

   APPEARANCE PASS (why: more buildings + more windows = more places to rob,
   own and show off — and the skyline now TELLS you where the money is):
     • INSTANCED GLASS: every window pane used to be its OWN transparent mesh
       (thousands of draw calls — the single biggest sink). Panes are
       axis-aligned boxes, so they all collapse into a few InstancedMesh pools
       (one per glass tint + one warm "lit at night" pool). The cityGlass
       shatter contract is unchanged — records carry {pool,inst} instead of a
       mesh; bursting zeroes the instance matrix, reset restores it.
     • Panes moved to the STREET side of the wall (they sat a hair inside the
       room before, hidden behind the opaque facade), pane rows densified
       (4..8 per face), 3 cached tints, ~15% of panes glow warm after dusk.
     • MULLION frames + cornices + plinths + pilasters + varied parapets: all
       flat opaque boxes, merged per building via THREE.BufferGeometryUtils
       (src/vendor/) then batch-merged across the city by core/batch.js.
     • DISTRICT HEIGHT FIELD: storey counts read lot.district (core 4-8,
       commercial 3-5, projects/industrial 1-3) — downtown towers over you,
       the projects squat low. Costs no pane draw calls now glass is pooled.
     • VERTEX FACE SHADING (fake AO) on structural walls/roofs — a one-time
       colour attribute, zero runtime cost, de-flattens every box.

   ROOMS WORTH ENTERING + PARKS WORTH CROSSING (why: tours, elevators and
   robberies walk players INSIDE — bare slabs say "nothing here", furnished
   floors say "money lives here"):
     • every storey above ground in residences/shops gets the generic
       apartment dresser (furnishApartmentFloor: ~10 opaque boxes, all
       clearFloorPoint-gated, batch-merged — ≈zero extra draw calls);
     • listed homes dress their TOP floor with the tier furnishing — the
       floor home.floorY tours/elevators land on (the old pass dressed y≈0,
       so arriving "home" meant a bare plate: fixed);
     • parks (makePark) earn the cut-through: fountain + benches + gravel
       paths + hedge ring + two tree silhouettes;
     • Island annex shells furnish via CBZ.cityFurnishApartment.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const mat = CBZ.mat;
  // FEATURE FLAGS owned by this file (default ON; each a one-line revert).
  //   SHOPS_ROBBABLE_V1 — shop shelves/gondolas become SHOPLIFT sources and the
  //     bank vault becomes a heist SURFACE (the runtime blocks near the bottom
  //     of this file + city/heists.js read it). Flag off → the shelves are inert
  //     decor again and the vault is board-only, exactly as before.
  //   FACADES_V2 — per-window lit-room variation at night and roofline/parapet
  //     trim for the plain tops the BUILDING_MASSING_V2 pass leaves on low
  //     blocks. All deterministic (CBZ.hash01), flat-Lambert, batch-mergeable,
  //     zero new colliders.
  //   FACADE_AC_UNITS — the old through-the-wall window AC boxes (owner-cut:
  //     they covered shop signage). Default OFF = no AC boxes; true restores
  //     them. Placement is position-hashed (CBZ.hash01, no shared rng draws),
  //     so toggling emits/skips meshes without shifting any other stream.
  // Self-defaulted here (config.js may also set them); every read uses the
  // `!== false` idiom so an unset value still counts as ON (FACADE_AC_UNITS
  // is the exception: default OFF, read with `=== true`).
  if (CBZ.CONFIG) {
    if (CBZ.CONFIG.SHOPS_ROBBABLE_V1 == null) CBZ.CONFIG.SHOPS_ROBBABLE_V1 = true;
    if (CBZ.CONFIG.FACADES_V2 == null) CBZ.CONFIG.FACADES_V2 = true;
    if (CBZ.CONFIG.FACADE_AC_UNITS == null) CBZ.CONFIG.FACADE_AC_UNITS = false;
    // BLD_COLOR_GRADE — see gradeHex below. false = the old raw paint.
    if (CBZ.CONFIG.BLD_COLOR_GRADE == null) CBZ.CONFIG.BLD_COLOR_GRADE = true;
  }
  // FACADES_V2 build-time counters (deterministic per seed): how many windows the
  // massing chose LIT at night + how many got an AC unit, accumulated as the world
  // builds. Exposed for the determinism gate (two boots of one seed must agree).
  // `sideBoxes` is a structural zero: the old balconyWindow terminal glued a
  // solid-looking black slab/rail onto arbitrary curtain-wall bays (the boxes
  // filmed on Threads & Drip). The terminal and its emitter are deleted below.
  let _facadeLit = 0, _facadeAC = 0, _facadeTrim = 0;
  CBZ.cityFacadeStats = function () { return { lit: _facadeLit, ac: _facadeAC, trim: _facadeTrim, sideBoxes: 0 }; };

  // FLOOR-TO-FLOOR — world units are metres and the converted character is
  // ~1.82m. 3.2m yields a plausible apartment/office floor with a 0.2m slab,
  // instead of the former 4.6m floors that made every six-storey block read
  // like a twelve-storey tower.
  // Mirrored by city/elevators.js (fire-escape flights); everything in this
  // file derives from FH — never hardcode a multiple of it.
  const FH = 3.2;      // floor-to-floor
  const FH_STD = FH;   // makeBuilding shadows FH per shell (opts.fh); this is the default it falls back to
  // pedestrian DOORWAY/HEADER height — PERSON-scaled on purpose, so it does
  // NOT ride FH. 2.25m clears the 1.82m body and matches common real doors.
  const DOORH = 2.25;
  const WT = 0.4;      // wall thickness
  const DOORW = 1.6;   // generous double-clear pedestrian door; garages use GW
  const GLASS = 0x9fd8ee;
  // Physical air behind display glass. Screen faces used to touch/intersect
  // their dark housings; at oblique angles the depth buffer alternated which
  // surface won. This distance survives the static batcher.
  const SCREEN_GAP = 0.025;

  // ---- SHATTERABLE GLASS (city-wide) ------------------------------------
  // Every window pane registers here so a crash / blast / gunshot can burst
  // it: the pane hides — and SOLID showroom glass also drops its collider so
  // you can drive straight THROUGH the hole — while a few glass shards rain
  // down. One shared translucent material + shard geometry keep it cheap.
  const cityGlass = [];
  CBZ.cityGlassRecs = cityGlass;   // read-only: probes (the lab's window-break kit) pick a pane by record
  // The shop front rests on masonry. The drive-in and garage bays
  // start at grade. Interior screens and roof lights also carry a
  // role, but do not belong to the street frontage.
  const SHOP_RISER = 0.5;
  CBZ.cityGlassRealityAudit = function () {
    let frontagePanes = 0, groundPanes = 0, upperPanes = 0, colliderMissing = 0;
    const byRole = {}, stacks = new Map();
    for (let i = 0; i < cityGlass.length; i++) {
      const gp = cityGlass[i];
      const role = gp.frontageRole;
      if (role !== "storefront" && role !== "showroom" && role !== "garage-front") continue;
      const base = role === "storefront" ? SHOP_RISER : 0;
      frontagePanes++;
      const bottom = gp.y - gp.hh;
      // a frontage pane sits on its frame's bottom rail (facadeOpenings: <= 7 cm)
      if (Math.abs(bottom - base) <= 0.08) groundPanes++;
      else if (bottom > base + 0.08) upperPanes++;
      if (!gp.col) colliderMissing++;
      byRole[gp.frontageRole] = (byRole[gp.frontageRole] || 0) + 1;
      // A floor-to-header wall is a vertical GRID: only its lowest pane should
      // touch grade. Group equal X/Z/span panes into one mullion column and test
      // the bottom of the whole column, rather than falsely calling every upper
      // pane a floating storefront.
      const key = gp.frontageRole + "|" + gp.x.toFixed(3) + "|" + gp.z.toFixed(3)
        + "|" + gp.hw.toFixed(3) + "|" + gp.hd.toFixed(3);
      const st = stacks.get(key);
      if (!st || bottom < st.bottom) stacks.set(key, {
        role, x: gp.x, z: gp.z, bottom, base
      });
    }
    let groundColumns = 0, offGradeColumns = 0, maxGroundError = 0;
    const samples = [];
    stacks.forEach(function (st) {
      const err = Math.abs(st.bottom - st.base);
      if (err <= 0.08) groundColumns++;
      else {
        offGradeColumns++;
        if (err > maxGroundError) maxGroundError = err;
        if (samples.length < 8) samples.push({
          role: st.role, x: +st.x.toFixed(2), z: +st.z.toFixed(2),
          bottom: +st.bottom.toFixed(3), base: st.base
        });
      }
    });
    return {
      frontagePanes, frontageColumns: stacks.size, groundPanes, upperPanes,
      groundColumns, offGradeColumns, colliderMissing,
      maxGroundError: +maxGroundError.toFixed(3), byRole, samples
    };
  };
  let shatteredPanes = 0;   // live count of open holes (fast-path for cityShotHole)
  // THE BROKEN ONES, BY NAME. cityShotHole is asked on every line-of-fire test
  // (npcAttack's muzzle gate, the flee exit search, the player's reticle) and
  // walked ALL 37,540 panes looking for the handful that are broken — 3.9% of
  // the frame during a street fight, on a loop that skipped 99.9% of what it
  // read. The three places a pane breaks push it here; the re-glaze empties it.
  const shatteredList = [];
  let _gmat = null, _crackTex = null;
  // THE reference glass — now sourced from CBZ.glass() so the cockpit, the
  // cabin windows and anything else with a pane get THIS material, not a
  // guess at it. Degrade-safe: no CBZ.glass (materials.js stripped) and the
  // exact original inline recipe still runs, so the city cannot regress.
  function glassMat() {
    // (the city's own pane of that glass: the hair's difference in `ei` is its
    // key in CBZ.glass's cache, so dimming the city's at night dims no cockpit)
    if (CBZ.glass) return selfLit(seatGlass(CBZ.glass({ ei: 0.501 })));
    return _gmat || (_gmat = selfLit(seatGlass(new THREE.MeshLambertMaterial({ color: 0xbfe9f7, emissive: 0x3f8aa6, emissiveIntensity: 0.5, transparent: true, opacity: 0.6 }))));
  }

  /* A PANE SHINES WITH THE SKY'S LIGHT, SO IT STOPS AT NIGHT. Every pane
     carries a cool self-light that stands for the sky in it (a Lambert has no
     reflection), and it was the same at noon and at midnight: with the street
     dark, a shop window was a flat turquoise panel over the lit room behind it.
     It goes down with the daylight to a trace (NIGHT_LIFT) and comes back with
     it: seven shared materials, written only when the night has moved. */
  const NIGHT_LIFT = 0.12, _selfLitMats = [];
  let _lift = 1;
  function selfLit(m) {
    for (const q of [m, m && m._cbzTwin]) {
      if (!q || q._cbzDayEi != null) continue;
      q._cbzDayEi = q.emissiveIntensity; q.emissiveIntensity = q._cbzDayEi * _lift;
      q._shared = true;      // (one for the whole city, and not a lamp: city/view.js turns up what glows at dusk, and would turn this back on)
      _selfLitMats.push(q);
    }
    return m;
  }
  function glassSkylight(night) {
    const n = Math.max(0, Math.min(1, night)), k = 1 - (1 - NIGHT_LIFT) * n * n * (3 - 2 * n);
    if (k === _lift || (n > 0 && n < 1 && Math.abs(k - _lift) < 0.01)) return;
    _lift = k;
    for (let i = 0; i < _selfLitMats.length; i++) _selfLitMats[i].emissiveIntensity = _selfLitMats[i]._cbzDayEi * k;
    if (CBZ.windowGlass) CBZ.windowGlass.night(n);
    if (CBZ.shopSign) CBZ.shopSign.night(n);
    if (CBZ.wallSkin) CBZ.wallSkin.night(n);
  }

  /* GLASS SITS IN ITS FRAME, AT EVERY RANGE. A pane is 2 cm thick and the
     frame members, glazing bars and sills round it stand 1-2.5 cm proud of its
     face (facade_openings.js FO.window). A 24-bit depth buffer resolves that
     to ~130 m at the on-foot near plane and ~90 m in first person; past it the
     pane and the bar in front of it trade pixels, and which wins changes with
     every sub-pixel move of the camera (owner, iPad: facades flicker "when you
     move your look"; tools/facade-census.mjs DEPTH BANDS: ~20k glass/bar
     pairs). Polygon offset in UNITS is exactly that resolution: GLASS_SEAT
     units = GLASS_SEAT depth steps at whatever range the pane is seen, so the
     pane always loses to the frame in front of it and never to the room 15 cm
     and more behind it. No slope factor: at a glancing angle that would push
     a pane back by metres. Pure GL state: no shader, no recompile, no geometry. */
  const GLASS_SEAT = 6;
  function seatGlass(m) {
    if (m && !m.polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = GLASS_SEAT; }
    return m;
  }
  CBZ.citySeatGlass = seatGlass;

  // ---- INSTANCED GLASS POOLS ---------------------------------------------
  // Window panes are all axis-aligned boxes, so the whole city's glass folds
  // into ONE InstancedMesh per tint (+ one warm lit-at-night pool): ~4 draw
  // calls instead of thousands. Pool capacity is exact: panes queue in
  // pendingGlass during worldgen and the pools are built on the next city
  // frame (late builders — the expansion island — just get a new generation
  // of pools). Solid showroom panes (collider-bound) and EXTERNAL one-offs
  // (jewelry cases, which watch rec.mesh) stay individual meshes.
  const GLASS_TINTS = 3;
  let _tintMats = null, _litWinMat = null, _unitBox = null;
  function unitBox() { return _unitBox || (_unitBox = new THREE.BoxGeometry(1, 1, 1)); }
  function tintMats() {
    if (_tintMats) return _tintMats;
    _tintMats = [
      glassMat(),   // the classic cool blue
      new THREE.MeshLambertMaterial({ color: 0xc8efdb, emissive: 0x3f9c7d, emissiveIntensity: 0.5, transparent: true, opacity: 0.6 }),  // green
      new THREE.MeshLambertMaterial({ color: 0xf0ddb2, emissive: 0xa6803f, emissiveIntensity: 0.5, transparent: true, opacity: 0.6 }),  // amber
    ];
    _tintMats.forEach(seatGlass);
    _tintMats.forEach(selfLit);
    if (CBZ.windowGlass) for (const m of _tintMats) { CBZ.windowGlass.wear(m); if (m._cbzTwin) CBZ.windowGlass.wear(m._cbzTwin); }      // (the sky and the houses opposite in it: city/window_glass.js)
    return _tintMats;
  }
  // VIEW glass: the pane you stand behind to look at the city. The default
  // pane is a 0.6-opacity sheet with its own blue underlight, which from the
  // inside of a 160 m high office reads as a grey fog wall, not a window.
  // Real low-iron curtain glass barely tints what is behind it: a faint cool
  // tint, near-zero self-light. Shared by the pooled VIEW panes and any
  // interior partition that wants the same glass (CBZ.cityViewGlassMat).
  let _viewGlassMat = null;
  function viewGlassMat() {
    return _viewGlassMat || (_viewGlassMat = seatGlass(new THREE.MeshLambertMaterial({ color: 0xd4e4ea, emissive: 0x0c1418, emissiveIntensity: 1, transparent: true, opacity: 0.13 })));
  }
  CBZ.cityViewGlassMat = viewGlassMat;
  function litWinMat() { return _litWinMat || (_litWinMat = seatGlass(new THREE.MeshLambertMaterial({ color: 0xffe2a8, emissive: 0xffb648, emissiveIntensity: 0.85, transparent: true, opacity: 0.66 }))); }
  // REFLECTIVE glass (offices/apartments by default): a mirror-ish, near-opaque
  // tint you can NOT see through — until it shatters into a real see-through
  // hole. r128 has no PMREM/envMap reflection that works under a Lambert world
  // (MeshStandard+envMap renders near-black), so we FAKE it: opaque (0.80) cool
  // Lambert per tint with a brighter cool emissive so the pane reads as a lit
  // sky-reflecting sheet day and night. Pooled per tint = draw-call identical.
  let _reflectMats = null;
  function reflectMats() {
    if (_reflectMats) return _reflectMats;
    _reflectMats = [
      new THREE.MeshLambertMaterial({ color: 0xbfe9f7, emissive: 0x6f9fb8, emissiveIntensity: 0.75, transparent: true, opacity: 0.80 }),
      new THREE.MeshLambertMaterial({ color: 0xc8efdb, emissive: 0x6fb89a, emissiveIntensity: 0.75, transparent: true, opacity: 0.80 }),
      new THREE.MeshLambertMaterial({ color: 0xf0ddb2, emissive: 0xb89a6f, emissiveIntensity: 0.75, transparent: true, opacity: 0.80 }),
    ];
    _reflectMats.forEach(seatGlass);
    _reflectMats.forEach(selfLit);
    return _reflectMats;
  }
  const glassPools = [];     // every live pool (all generations)
  const litPools = [];       // the warm night pools only (count-gated by day)
  let pendingGlass = [];     // recs registered this build, awaiting a pool
  let glassNightOn = false;  // the dusk flip state (lit panes swapped in)
  const _pPos = new THREE.Vector3(), _pScl = new THREE.Vector3(), _pQ = new THREE.Quaternion(), _pM = new THREE.Matrix4();
  const _pEul = new THREE.Euler(0, 0, 0, "YXZ");
  const _zeroM = new THREE.Matrix4().makeScale(0, 0, 0);   // zero-scale = hidden instance
  function paneMatrix(gp) {
    if (gp._localM) return gp._localM;
    _pPos.set(gp.x, gp.y, gp.z); _pScl.set(gp.hw * 2, gp.hh * 2, gp.hd * 2);
    return _pM.compose(_pPos, _pQ, _pScl);
  }
  // show/hide one pooled pane, honouring the current night state (a lit pane
  // shows in the warm pool after dusk and in its tint pool by day)
  function paneShow(gp, show) {
    if (!gp.pool) return;
    const night = glassNightOn && gp.lit;
    /* A PANE OF A GROUP'S OWN POOL (_localM false: CBZ.addBreakableGlass) lies in its group's frame, and its slot holds that
       matrix until the pane is first hidden: only then is a copy taken (a Matrix4 for each was kept from birth). */
    if (gp._localM === false) {
      if (show && !night) return;
      gp.pool.getMatrixAt(gp.inst, gp._localM = new THREE.Matrix4());
    }
    gp.pool.setMatrixAt(gp.inst, (show && !night) ? paneMatrix(gp) : _zeroM);
    gp.pool.instanceMatrix.needsUpdate = true;
    if (gp.litPool) {
      gp.litPool.setMatrixAt(gp.litId, (show && night) ? paneMatrix(gp) : _zeroM);
      gp.litPool.instanceMatrix.needsUpdate = true;
    }
  }
  // SECTORED pools: with the solid curtain-wall panes now pooled too there
  // are ~60k+ instances — one city-spanning frustumCulled=false pool would
  // dodge the draw-call cost but still push EVERY pane through the vertex
  // shader every frame. So pools are built per (tint, kind, 320u world cell),
  // each with its own cloned unit-box geometry carrying a hand-set bounding
  // sphere over exactly its instances → real frustum culling per sector, and
  // core/farcull.js can drop far cells wholesale at low tiers. Dozens of draw
  // calls city-wide instead of tens of thousands of meshes.
  const GLASS_SECT = 320;
  function sectorKey(r) { const s = (CBZ.deviceClass === "phone") ? GLASS_SECT : (packOn() ? 1536 : GLASS_SECT); return Math.floor(r.x / s) + "," + Math.floor(r.z / s); }
  // the pools' own glass on a phone, a shade like its original in all else, and dimmed with it at night (selfLit)
  const _turned = new WeakMap();
  function turnedGlass(m) {
    let q = _turned.get(m); if (q) return q;
    q = CBZ.shape.paneMat(m); _turned.set(m, q);
    if (m._cbzGlassWorn) CBZ.windowGlass.wear(q);
    if (m._cbzDayEi != null) { q.emissiveIntensity = m._cbzDayEi; selfLit(q); }
    return q;
  }
  function packOn() {
    const v = CBZ.CONFIG && CBZ.CONFIG.DRAW_PACK;
    if (v === false || v === "0") return false;
    if (CBZ.deviceClass === "phone" || v === "all") return true;
    return !!(CBZ.renderer ? CBZ.renderer.capabilities && CBZ.renderer.capabilities.isWebGL2 && !CBZ.renderer.isWebGPURenderer : typeof WebGL2RenderingContext !== "undefined");
  }
  // InstancedMesh owns its sector bounds. Its geometry stays a unit pane:
  // r187 transforms that prototype once per instance for frustum tests and
  // raycasts. A sector centre on the geometry transformed the town twice.
  // Include every record even in pools that start dark or shattered.
  function sectorSphere(recs) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const r of recs) {
      x0 = Math.min(x0, r.x - r.hw); x1 = Math.max(x1, r.x + r.hw);
      y0 = Math.min(y0, r.y - r.hh); y1 = Math.max(y1, r.y + r.hh);
      z0 = Math.min(z0, r.z - r.hd); z1 = Math.max(z1, r.z + r.hd);
    }
    return new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
      Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 0.01);
  }
  function pooledIM(recs, mat) {
    const turn = !!(CBZ.shape && CBZ.shape.pane) && packOn();      // (DRAW_PACK sends the sides that look at the camera)
    const geo = turn ? CBZ.shape.pane() : unitBox().clone(); if (turn) mat = turnedGlass(mat);
    // Panes are vertical sheets: their ±Y faces are millimetre top/bottom
    // slivers nobody can see, yet they were a third of every pool's triangles
    // (the pools carry ~2/3 of ALL drawn city tris). Keep faces ±X,±Z only.
    // r128 BoxGeometry index layout verified: 6 indices per face in order
    // +X,-X,+Y,-Y,+Z,-Z. Groups are cleared (single material ignores them).
    if (!turn) (function () {
      const idx = geo.index.array;
      const kept = new idx.constructor(24);
      kept.set(idx.subarray(0, 12), 0);      // +X, -X
      kept.set(idx.subarray(24, 36), 12);    // +Z, -Z
      geo.setIndex(new THREE.BufferAttribute(kept, 1));
      geo.clearGroups();
    })();
    if (CBZ.softEdge) CBZ.softEdge(mat);              // (a pane dissolves into its house's far copy: core/sight.js)
    const im = new THREE.InstancedMesh(geo, mat, recs.length);
    im._cbzCellSphere = im.boundingSphere = sectorSphere(recs);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceMatrix._cbzCalm = true;      // (written when one breaks: between that it may lie packed, core/heldpack.js)
    im.castShadow = false; im.receiveShadow = false; im.renderOrder = 1;
    // Three r128 defaults InstancedMesh.frustumCulled to false. We built the
    // tight sector sphere above specifically so off-screen glass sectors can
    // skip their whole draw and vertex workload.
    im.frustumCulled = true;
    im.userData.glassPool = true; im.userData.packFar = 1;      // (core/drawpack.js: gone where its building stands as a far copy)
    return im;
  }
  /* A POOL IS ITS PARCEL'S. What waits for a pool is often flushed by somebody else: the next parcel makes room for its own before
     it begins, and a shop fitted out as one walks up to it files its panes when nobody is counting. Such a pool was on no
     parcel's list, and stood, empty of houses, for ever: 246 of them with 16 MB of places after three rounds of two towns
     (Frontier, 24 Dec 2026). Each thing that waits knows whose it is (CBZ._texOwner, core/citystream.js capture), or whose house
     it hangs on; every parcel gets pools of its own, and they are handed to it (streamGive). */
  const ownerNow = () => { const j = CBZ._texOwner; return j && typeof j.state === "string" && j.rect ? j : null; };
  const paneOwners = new Map();      // (whose a waiting pane is; not a field on it: it is wanted only until its pool is made)
  function eachOwner(batch, make) {
    const by = new Map();
    for (const r of batch) { const j = r._own || paneOwners.get(r) || (CBZ.streamOwnerOf && r._grp ? CBZ.streamOwnerOf(r._grp) : null); let a = by.get(j); if (!a) by.set(j, a = []); a.push(r); if (r._own) r._own = null; paneOwners.delete(r); }
    by.forEach(function (recs, j) { if (j && j.state === "queued" && !j._acc && j !== CBZ._texOwner) return; make(recs, j); });      // (its parcel has gone meanwhile: nobody needs them)
  }
  function give(im, j) { if (j && j !== CBZ._texOwner && CBZ.streamGive) CBZ.streamGive(j, im); }
  CBZ.poolOwner = ownerNow; CBZ.poolsByOwner = eachOwner; CBZ.poolGive = give;      // (city/facade_openings.js: the house numbers)
  const arenaRoot = () => (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ._cityRootBuilding || CBZ.scene;
  function buildGlassPools() {
    if (!pendingGlass.length) return;
    const batch = pendingGlass; pendingGlass = []; eachOwner(batch, glassPoolsOf);
  }
  function glassPoolsOf(batch, owner) {
    // parent the pools to the city root (the building groups' parent) so they
    // inherit the mode-visibility toggle. Records hold WORLD coords and the
    // root is at identity (the collider math proves it), so no re-basing.
    let root = null;
    for (const r of batch) { if (r._grp && r._grp.parent) { root = r._grp.parent; break; } }
    if (!root || root === CBZ.scene) root = arenaRoot();
    const mats = tintMats(), rmats = reflectMats();
    // partition by (tint, kind, sector) — see the sectored-pools note above.
    const buckets = new Map(), litBuckets = new Map();
    for (const r of batch) {
      // kind index: 0 clear, 1 reflective, 2 VIEW (a floor that exists to be
      // looked OUT of: exec_office.js retags its storey's panes to this).
      const k = (r.tint * 3 + (r.kind === "reflective" ? 1 : r.kind === "view" ? 2 : 0)) + "|" + sectorKey(r);
      let a = buckets.get(k); if (!a) { a = []; buckets.set(k, a); } a.push(r);
      if (r.lit) { const lk = sectorKey(r); let la = litBuckets.get(lk); if (!la) { la = []; litBuckets.set(lk, la); } la.push(r); }
      r._grp = null;
    }
    buckets.forEach(function (recs, k) {
      const bidx = parseInt(k, 10);                 // tint*3+kind prefix of the key
      const t = (bidx / 3) | 0, kn = bidx % 3;
      const im = pooledIM(recs, kn === 2 ? viewGlassMat() : kn ? rmats[t] : mats[t]);
      for (let i = 0; i < recs.length; i++) {
        const r = recs[i]; r.pool = im; r.inst = i;
        im.setMatrixAt(i, r.shattered ? _zeroM : paneMatrix(r));
      }
      im.instanceMatrix.needsUpdate = true;
      root.add(im); glassPools.push(im); give(im, owner);
    });
    const litAll = [];
    litBuckets.forEach(function (recs) {
      const lp = pooledIM(recs, litWinMat());
      for (let i = 0; i < recs.length; i++) {
        const r = recs[i]; r.litPool = lp; r.litId = i;
        lp.setMatrixAt(i, _zeroM);    // lit pool stays dark until dusk
        litAll.push(r);
      }
      lp.instanceMatrix.needsUpdate = true;
      // By day every instance is zero-scaled — degenerate but still submitted
      // (~60k instances through the vertex shader for nothing). count=0 skips
      // the draw outright; the dusk flip below restores full capacity.
      lp.userData.litCapacity = recs.length;
      if (!glassNightOn) lp.count = 0;
      litPools.push(lp);
      root.add(lp); glassPools.push(lp); give(lp, owner);
    });
    // a build landing mid-night flips its lit panes on immediately
    if (glassNightOn) for (const r of litAll) if (!r.shattered) paneShow(r, true);
    // THE LIT PANES AT DISTANCE (core/lodlights.js): one warm light per lit
    // pane, handing over by the pane's size on screen (it takes over as the
    // pane itself goes under a few pixels)
    if (CBZ.lodLights && litAll.length) {
      const key = "panes:" + (++_lodPaneBatch); if (owner) (owner.lamps || (owner.lamps = [])).push(key);      // (dropped with the parcel: core/citystream.js freeOne)
      CBZ.lodLights.lights(key, litAll.map(function (r) {
        return { x: r.x, y: r.y, z: r.z, c: 0xffc77a, s: Math.max(0.8, 2 * Math.max(r.hw, r.hd)), g: 2.6, f: -2.5 };
      }));
    }
  }
  let _lodPaneBatch = 0;

  // ---- THE WINDOW AND DOOR MODULES, INSTANCED -------------------------------
  // Every frame member, mullion, glazing bar, sill, lintel, door stop, step
  // and stoop city/facade_openings.js builds is one instance of ONE unit box,
  // coloured per instance, in a pool per 320 m cell on the city root (the same
  // lifecycle and sectoring as the glass panes). Merged into each building's
  // trim they cost a full box of vertices apiece (~0.8 KB); an instance is a
  // matrix and a colour (76 B), and a whole city of windows is a few dozen
  // draw calls. Records hold WORLD coords (the root is at identity).
  // A record lives until its pool is built (buildTrimPools): the instance
  // matrix and colour are the trim from then on. (A module-wide list of
  // every record used to be kept for a count: 79k objects, ~10 MB of the
  // phone boot's heap, read by nothing.)
  let trimCount = 0;
  let pendingTrim = [];
  function addTrim(group, lx, ly, lz, bw, bh, bd, col, ox, oz) {
    const rec = { x: ox + lx, y: ly, z: oz + lz, hw: bw / 2, hh: bh / 2, hd: bd / 2, col: gradeHex(col >>> 0), pool: null, inst: -1, _grp: group, _own: ownerNow() };
    pendingTrim.push(rec); trimCount++;
    return rec;
  }
  const _trimC = new THREE.Color();
  function buildTrimPools() {
    if (!pendingTrim.length) return;
    const batch = pendingTrim; pendingTrim = []; eachOwner(batch, trimPoolsOf);
  }
  function trimPoolsOf(batch, owner) {
    let root = null;
    for (const r of batch) { if (r._grp && r._grp.parent) { root = CBZ.poolIdentityHost ? (CBZ.poolIdentityHost(r._grp) || r._grp.parent) : r._grp.parent; break; } }
    if (!root || root === CBZ.scene) root = arenaRoot();
    if (!root) return;
    const bySect = new Map();
    const TRIM_SECT = packOn() ? (CBZ.deviceClass === "phone" ? 192 : 1024) : 48;      // (DRAW_PACK sends bar by bar, core/drawpack.js: small sectors only cost draws)
    for (const r of batch) {
      const k = Math.floor(r.x / TRIM_SECT) + "," + Math.floor(r.z / TRIM_SECT);
      let a = bySect.get(k); if (!a) { a = []; bySect.set(k, a); } a.push(r);
      r._grp = null;
    }
    // (a bar shows three of its six sides, and a phone is sent those: core/drawpack.js CBZ.shape)
    const m0 = CBZ.cmat ? CBZ.cmat(0xffffff) : new THREE.MeshLambertMaterial({ color: 0xffffff }), three = !!CBZ.shape && packOn(), m = three ? CBZ.shape.mat(m0) : m0;
    if (CBZ.softEdge) CBZ.softEdge(m);                // (a sill dissolves before its 85 m: core/sight.js)
    bySect.forEach(function (recs) {
      const geo = three ? CBZ.shape.box().clone() : unitBox().clone(); if (three) geo._cbzHalf = 18;
      const im = new THREE.InstancedMesh(geo, m, recs.length);
      im._cbzCellSphere = im.boundingSphere = sectorSphere(recs);
      for (let i = 0; i < recs.length; i++) {
        const r = recs[i]; r.pool = im; r.inst = i;
        im.setMatrixAt(i, paneMatrix(r));
        im.setColorAt(i, _trimC.setHex(r.col));
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = false; im.receiveShadow = true;
      im.frustumCulled = true;
      im.name = "facade-trim";
      im.userData.glassPool = true;              // the pane pools' lifecycle (distance sweep, audits)
      im.userData.packFar = 1;
      // Keep window frames, mullions, sills, lintels, canopies & stoops across street blocks.
      im.userData.drawDist = CBZ.isMobileDevice ? 115 : 230;
      root.add(im); glassPools.push(im); give(im, owner);
    });
  }
  CBZ.cityTrimStats = function () { return { recs: trimCount, pending: pendingTrim.length }; };

  // ---- MASONRY VENEER POOLS (BLD_MASONRY_TEXTURE) -------------------------
  // THE BATCHING PROBLEM, stated plainly: core/batch.js refuses to merge ANY
  // mesh whose material carries a `map` (batch.js:171/:196). Brick is the most
  // object-dense material in the game, so texturing the STRUCTURAL walls would
  // opt hundreds of collider-bearing wall boxes per building out of the
  // city-wide merge — the single worst draw-call trade available.
  //
  // THE ANSWER: structural masonry stays flat-Lambert + untextured (fully
  // mergeable, unchanged); the brick/stone COURSING rides thin VENEER TILES on
  // InstancedMesh pools, exactly like the window panes above. Pools partition
  // by (colourway, 320u sector) — with world/textures_masonry.js's fixed SIX
  // colourways that is at most 6 draw calls per populated sector, for the whole
  // city's brickwork. Tiles are ~1.6m × 0.8m so ONE tile == ONE texture repeat
  // (r128 BoxGeometry UVs run 0..1 per face), which is why the consumer stamps
  // a grid of tiles instead of one stretched panel per band.
  const masonryPools = [];
  let pendingMasonry = [];
  function addMasonryTile(group, lx, ly, lz, bw, bh, bd, cwid, ox, oz) {
    pendingMasonry.push({ x: ox + lx, y: ly, z: oz + lz, hw: bw / 2, hh: bh / 2, hd: bd / 2, cw: cwid, _grp: group, _own: ownerNow() });
  }
  // like pooledIM, but the veneer is a LIT surface that must take the sun's
  // shadow (a brick band that ignores shadows reads as a decal), and it draws
  // in the opaque pass (renderOrder 0) since it is fully opaque.
  function masonryIM(recs, matM) {
    const geo = unitBox().clone();
    // veneer tiles are vertical sheets: drop the ±Y slivers exactly as the
    // pane pools do (a third of the triangles, invisible either way).
    const idx = geo.index.array;
    const kept = new idx.constructor(24);
    kept.set(idx.subarray(0, 12), 0);      // +X, -X
    kept.set(idx.subarray(24, 36), 12);    // +Z, -Z
    geo.setIndex(new THREE.BufferAttribute(kept, 1));
    geo.clearGroups();
    if (CBZ.softEdge) CBZ.softEdge(matM);
    const im = new THREE.InstancedMesh(geo, matM, recs.length);
    im._cbzCellSphere = im.boundingSphere = sectorSphere(recs);
    im.castShadow = false; im.receiveShadow = true; im.renderOrder = 0;
    im.frustumCulled = true;
    im.userData.masonryPool = true;    // non-empty userData → core/batch.js skips it
    im.userData.packFar = 1;
    return im;
  }
  function buildMasonryPools() {
    if (!pendingMasonry.length) return;
    const batch = pendingMasonry; pendingMasonry = [];
    if (!CBZ.masonryMat) return;                       // textures module absent → geometry-only masonry
    eachOwner(batch, masonryPoolsOf);
    hookMasonryQuality();
    if (CBZ.getQualityLevel && CBZ.getQualityLevel() <= 0) masonryTier(0);
  }
  function masonryPoolsOf(batch, owner) {
    let root = null;
    for (const r of batch) { if (r._grp && r._grp.parent) { root = r._grp.parent; break; } }
    if (!root || root === CBZ.scene) root = arenaRoot();
    const byKS = new Map();
    for (const r of batch) {
      const k = r.cw + "|" + sectorKey(r);
      let a = byKS.get(k); if (!a) { a = []; byKS.set(k, a); } a.push(r);
      r._grp = null;
    }
    byKS.forEach(function (recs, k) {
      const id = k.slice(0, k.indexOf("|"));
      let matM = null;
      try { matM = CBZ.masonryMat(id); } catch (e) { matM = null; }
      if (!matM) return;
      const im = masonryIM(recs, matM);
      for (let i = 0; i < recs.length; i++) {
        const r = recs[i];
        _pPos.set(r.x, r.y, r.z); _pScl.set(r.hw * 2, r.hh * 2, r.hd * 2);
        im.setMatrixAt(i, _pM.compose(_pPos, _pQ, _pScl));
      }
      im.instanceMatrix.needsUpdate = true;
      root.add(im); masonryPools.push(im); give(im, owner);
    });
  }
  // ONE writer for the veneer's tier visibility. `cullLocked` tells
  // core/farcull.js that somebody else owns this object's hidden state, so its
  // re-show-on-approach pass leaves it alone — without it, walking up to a
  // sector farcull had culled would resurrect the brickwork at tier 0.
  function masonryTier(lvl) {
    const off = lvl <= 0;
    for (let i = 0; i < masonryPools.length; i++) {
      const p = masonryPools[i];
      p.userData.cullLocked = off;
      if (off) p.visible = false;
      else if (!p.visible) p.visible = true;
    }
  }
  // Tier gate: at the lowest quality tier the veneer is pure decoration on top
  // of an already-correct flat wall, so drop it wholesale rather than paying
  // its vertex cost. (Texture RESOLUTION is tiered separately, inside
  // world/textures_masonry.js, at first-use.)
  // Registered LAZILY on the first pool build — core/quality.js loads AFTER
  // this file (index.html: buildings.js ~470, quality.js ~988), so
  // CBZ.onQualityChange does not exist at parse time.
  let _masonryQHooked = false;
  function hookMasonryQuality() {
    if (_masonryQHooked || !CBZ.onQualityChange) return;
    _masonryQHooked = true;
    CBZ.onQualityChange(function (lvl) { masonryTier(lvl); });
  }

  // ---- BUILDING-DOWN STATE & HOOKS -----------------------------------------
  // Canonical source of truth for collapsed / demolished buildings. Shallow
  // copies (`lot.building = { ...b }`) share `group.userData.bld` (`realB`), so
  // queries and mutations synchronize across `lot`, `b`, `realB`, and `grp`.
  const _downBuildings = new WeakSet();
  const _downLots = new WeakSet();
  const _downNotified = new WeakSet();
  const _downListeners = [];

  function resolveDownPair(lot, b) {
    const bld = b || (lot && lot.building) || null;
    const grp = bld && bld.group;
    const realB = (grp && grp.userData && grp.userData.bld) || null;
    return { lot: lot || null, b: bld, grp: grp || null, realB: realB };
  }

  function isBuildingDown(lot, b) {
    if (lot && (lot.demolished || _downLots.has(lot))) return true;
    const r = resolveDownPair(lot, b);
    if (r.b && (r.b._tornDown || r.b._down || _downBuildings.has(r.b))) return true;
    if (r.realB && r.realB !== r.b && (r.realB._tornDown || r.realB._down || _downBuildings.has(r.realB))) return true;
    if (r.grp && r.grp.userData && r.grp.userData._cbzDown) return true;
    return false;
  }

  function clearBuildingBreaches(b, realB) {
    const targets = [];
    if (b) targets.push(b);
    if (realB && realB !== b) targets.push(realB);
    const remCols = [];
    for (let ti = 0; ti < targets.length; ti++) {
      const t = targets[ti];
      if (Array.isArray(t._breachKeys) && t._breachKeys.length) {
        if (CBZ.debris && CBZ.debris.clear) {
          for (let i = 0; i < t._breachKeys.length; i++) {
            try { CBZ.debris.clear(t._breachKeys[i]); } catch (e) {}
          }
        }
        t._breachKeys.length = 0;
      }
      if (Array.isArray(t._remnCols) && t._remnCols.length) {
        for (let i = 0; i < t._remnCols.length; i++) remCols.push(t._remnCols[i]);
        t._remnCols.length = 0;
      }
    }
    let clipDirty = false;
    if (typeof cityBreaches !== "undefined" && cityBreaches.length) {
      for (let bi = cityBreaches.length - 1; bi >= 0; bi--) {
        const rec = cityBreaches[bi];
        if (!rec) continue;
        const rb = rec.bld || (rec.gap && rec.gap.parent && rec.gap.parent.userData && rec.gap.parent.userData.bld) || null;
        if (!rb || (rb !== b && rb !== realB)) continue;
        cityBreaches.splice(bi, 1);
        if (rec.extras) {
          for (let ei = 0; ei < rec.extras.length; ei++) {
            const m = rec.extras[ei];
            if (!m) continue;
            if (m.parent) m.parent.remove(m); else if (CBZ.scene) CBZ.scene.remove(m);
            if (m.geometry) { try { m.geometry.dispose(); } catch (e) {} }
            if (CBZ.losBlockers) { const li = CBZ.losBlockers.indexOf(m); if (li >= 0) CBZ.losBlockers.splice(li, 1); }
          }
        }
        if (rec.remnCols) {
          for (let ri = 0; ri < rec.remnCols.length; ri++) remCols.push(rec.remnCols[ri]);
        }
        if (rec.clippedCols) {
          for (let ci = 0; ci < rec.clippedCols.length; ci++) {
            const q = rec.clippedCols[ci];
            if (!q || !q.c) continue;
            q.c.minX = q.minX; q.c.maxX = q.maxX; q.c.minZ = q.minZ; q.c.maxZ = q.maxZ;
            clipDirty = true;
          }
        }
        if (rec.debrisKey && CBZ.debris && CBZ.debris.clear) {
          try { CBZ.debris.clear(rec.debrisKey); } catch (e) {}
        }
        if (rec.hidRefs) {
          for (let hi = 0; hi < rec.hidRefs.length; hi++) if (rec.hidRefs[hi]) rec.hidRefs[hi].visible = true;
        }
        if (rec.wall) {
          if (!(CBZ.batchWallShow && CBZ.batchWallShow(rec.wall))) rec.wall.visible = true;
          rec.wall._breached = false;
          if (rec.wallWasLos) {
            for (let ti = 0; ti < targets.length; ti++) {
              const lm = targets[ti].losMeshes;
              if (lm && lm.indexOf(rec.wall) < 0) lm.push(rec.wall);
            }
          }
        }
      }
    }
    if (remCols.length) {
      const remSet = new Set(remCols);
      if (CBZ.colliderRemoveMany) {
        try { CBZ.colliderRemoveMany(remSet); } catch (e) {}
      } else if (CBZ.colliders) {
        let w = 0;
        for (let i = 0; i < CBZ.colliders.length; i++) {
          const c = CBZ.colliders[i];
          if (!remSet.has(c)) CBZ.colliders[w++] = c;
        }
        CBZ.colliders.length = w;
        clipDirty = true;
      }
      for (let ti = 0; ti < targets.length; ti++) {
        const bc = targets[ti].colliders;
        if (!Array.isArray(bc) || !bc.length) continue;
        let w = 0;
        for (let i = 0; i < bc.length; i++) if (!remSet.has(bc[i])) bc[w++] = bc[i];
        bc.length = w;
      }
    }
    if (clipDirty && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }

  /* `stands`: the building was CUT by its first hit (city/collapse.js swap): its
     pieces draw it now, so everything hung on the old shell lets go exactly as
     for one that fell, but it is standing. Its lot is not demolished and its
     own boxes are not torn out. (It was marked fallen here: from the first
     shell on the ledger no longer knew the lot, no second hit counted, it
     could never be condemned, and a wall one piece of which was gone lost its
     box along the whole front.) */
  function markBuildingDown(lot, b, stands) {
    const r = resolveDownPair(lot, b);
    const key = r.realB || r.b || r.lot;
    const already = key ? _downNotified.has(key) : false;
    if (r.lot) { if (!stands) r.lot.demolished = true; _downLots.add(r.lot); }
    if (r.b) { if (!stands) r.b._tornDown = r.b._down = true; _downBuildings.add(r.b); }
    if (r.realB && r.realB !== r.b) {
      if (!stands) r.realB._tornDown = r.realB._down = true;
      _downBuildings.add(r.realB);
    }
    if (r.grp && r.grp.userData) r.grp.userData._cbzDown = true;
    clearBuildingBreaches(r.b, r.realB);
    if (!already && key) {
      _downNotified.add(key);
      if (r.b && r.b !== key) _downNotified.add(r.b);
      if (r.lot && r.lot !== key) _downNotified.add(r.lot);
      for (let i = 0; i < _downListeners.length; i++) {
        try { _downListeners[i](r.lot, r.realB || r.b); } catch (e) {}
      }
    }
  }

  function clearBuildingDown(lot, b) {
    const r = resolveDownPair(lot, b);
    if (r.lot) { r.lot.demolished = false; _downLots.delete(r.lot); _downNotified.delete(r.lot); }
    if (r.b) { r.b._tornDown = false; r.b._down = false; _downBuildings.delete(r.b); _downNotified.delete(r.b); }
    if (r.realB && r.realB !== r.b) {
      r.realB._tornDown = false; r.realB._down = false; _downBuildings.delete(r.realB); _downNotified.delete(r.realB);
    }
    if (r.grp && r.grp.userData) delete r.grp.userData._cbzDown;
  }

  function onBuildingDown(fn) {
    if (typeof fn === "function" && _downListeners.indexOf(fn) < 0) _downListeners.push(fn);
  }

  CBZ.isBuildingDown = isBuildingDown;
  CBZ.markBuildingDown = markBuildingDown;
  CBZ.clearBuildingDown = clearBuildingDown;
  CBZ.onBuildingDown = onBuildingDown;
  (CBZ._downWaiting || []).forEach(onBuildingDown); CBZ._downWaiting = null;      // (city/interior_programs.js is read first)

  // ---- WORLD-SPACE POOL TEARDOWN / RESTORE FOR DEMOLISHED BUILDINGS ---------
  // Every window frame/sill/mullion/lintel (`facade-trim` in glassPools),
  // brick/stone veneer tile (`masonryPools`), glass pane / lit pane pool,
  // interior glow plane, broken-window tooth, and rooftop attachment sits in
  // world-space InstancedMeshes on the city root rather than inside `b.group`.
  // Hide every instance inside `b`'s footprint when `b` comes down (saving its
  // exact matrix on `b._hiddenWorldInsts` so demolition.js rebuild() puts it
  // back intact — zero floating windowsills, frames, or roof billboards).
  const _wZero = new Float32Array(16);
  CBZ.hideBuildingWorldPools = function (b) {
    if (!b || !isFinite(b.ox) || !isFinite(b.oz)) return 0;
    const baseHw = Math.max(0.5, (b.w || 10) * 0.5) + 0.38;
    const baseHd = Math.max(0.5, (b.d || 10) * 0.5) + 0.38;
    // Projecting entrance canopies (FO.DOOR.CANOPY = 1.5 m), townhouse stoops
    // (1.39 m), lobby steps (1.2 m), adobe village portals (2.0-2.30 m), and
    // facade awnings emit into world-space trim pools outside the tight wall box.
    // Include them up to +2.5 m while guarding against touching any neighbor's core wall.
    const hw = Math.max(0.5, (b.w || 10) * 0.5) + 2.5;
    const hd = Math.max(0.5, (b.d || 10) * 0.5) + 2.5;
    const gy = isFinite(b.gy) ? b.gy : 0;
    const h = b.h || ((b.storeys || 4) * (b.FH || 3.2)) || 14;
    const yLo = gy - 0.6, yHi = gy + h + 16;
    const yaw = b.yaw || (b.group && b.group.rotation ? b.group.rotation.y : 0) || 0;
    const co = Math.cos(yaw), si = Math.sin(yaw);
    const wr = Math.hypot(hw, hd, (yHi - yLo) * 0.5) + 3;
    const wcx = b.ox, wcy = (yLo + yHi) * 0.5, wcz = b.oz;

    // Nearby standing buildings so the +2.5 m canopy/portal margin never clips a neighbor
    const neighbors = [];
    const arena = CBZ.city && CBZ.city.arena;
    const lotLists = [];
    if (arena && arena.lots && arena.lots.length) lotLists.push(arena.lots);
    if (arena && arena.annex && arena.annex.lots && arena.annex.lots.length) lotLists.push(arena.annex.lots);
    if (CBZ.structure && CBZ.structure.extraLots && CBZ.structure.extraLots.length) lotLists.push(CBZ.structure.extraLots);
    if (lotLists.length) {
      const limX = hw + 28, limZ = hd + 28;
      const maxR2 = limX * limX + limZ * limZ;
      for (let li = 0; li < lotLists.length; li++) {
        const lots = lotLists[li];
        for (let i = 0; i < lots.length; i++) {
          const lot = lots[i], ob = lot && lot.building;
          if (!ob || ob === b) continue;
          const ox = ob.ox, oz = ob.oz;
          if (!isFinite(ox) || !isFinite(oz)) continue;
          const dx = ox - b.ox, dz = oz - b.oz;
          if (dx * dx + dz * dz > maxR2 || Math.abs(dx) > limX || Math.abs(dz) > limZ) continue;
          if (lot.demolished || ob._tornDown || isBuildingDown(lot, ob)) continue;
          const oy = ob.yaw || (ob.group && ob.group.rotation ? ob.group.rotation.y : 0) || 0;
          neighbors.push({
            ox: ox, oz: oz,
            hw: Math.max(0.5, (ob.w || 10) * 0.5) + 0.35,
            hd: Math.max(0.5, (ob.d || 10) * 0.5) + 0.35,
            yaw: oy, co: Math.cos(oy), si: Math.sin(oy),
          });
        }
      }
    }

    const pools = new Set();
    for (let i = 0; i < glassPools.length; i++) if (glassPools[i]) pools.add(glassPools[i]);
    for (let i = 0; i < masonryPools.length; i++) if (masonryPools[i]) pools.add(masonryPools[i]);
    const hosts = new Set();
    if (b.group && b.group.parent) hosts.add(b.group.parent);
    if (b.group && CBZ.poolIdentityHost) { try { const hh = CBZ.poolIdentityHost(b.group); if (hh) hosts.add(hh); } catch (e) {} }
    if (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) hosts.add(CBZ.city.arena.root);
    hosts.forEach(function (host) {
      if (!host || !host.children) return;
      for (let i = 0; i < host.children.length; i++) {
        const ch = host.children[i];
        if (!ch || !ch.isInstancedMesh) continue;
        const u = ch.userData || {};
        if (u.glassPool || u.masonryPool || u.litCapacity != null || u.worldSpacePool) pools.add(ch);
      }
    });

    // what was put away: one list of numbers and one of places per pool (an object
    // and an array of its own for every pane of a fallen district was 15 MB)
    const saved = b._hiddenWorldInsts || (b._hiddenWorldInsts = []);
    let hidden = 0;
    pools.forEach(function (im) {
      if (!im || !im.instanceMatrix) return;
      const u = im.userData || {};
      const bs = im.boundingSphere || im.geometry && im.geometry.boundingSphere;
      // Only use boundingSphere culling for real sector-sized pools
      // (radius > 4 m). Unit-primitive world pools like cityInteriorGlow (1x1 plane,
      // radius 0.707 at origin) span the whole city and must NOT be skipped here!
      if (bs && bs.radius > 4.0 && !u.worldSpacePool && im.frustumCulled !== false) {
        const dx = bs.center.x - wcx, dy = bs.center.y - wcy, dz = bs.center.z - wcz;
        const lim = bs.radius + wr;
        if (dx * dx + dy * dy + dz * dz > lim * lim) return;
      }
      const arr = im.instanceMatrix.array;
      const cap = Math.min(im.instanceMatrix.count || 0, Math.max(im.count || 0, u.litCapacity || 0));
      const ids = [];
      for (let i = 0; i < cap; i++) {
        const o = i * 16;
        // Skip already-zeroed instances (e.g. already hidden by collapse.js or shattered pane)
        if (arr[o] === 0 && arr[o + 5] === 0 && arr[o + 10] === 0) continue;
        const py = arr[o + 13];
        if (py < yLo || py > yHi) continue;
        const wx = arr[o + 12], wz = arr[o + 14];
        const rx = wx - b.ox, rz = wz - b.oz;
        const lx = yaw ? (rx * co - rz * si) : rx;
        const lz = yaw ? (rx * si + rz * co) : rz;
        if (lx < -hw || lx > hw || lz < -hd || lz > hd) continue;
        // If in the outer canopy/stoop margin, never hide trim owned by a neighbor's wall
        if ((lx < -baseHw || lx > baseHw || lz < -baseHd || lz > baseHd) && neighbors.length) {
          let onNeighbor = false;
          for (let ni = 0; ni < neighbors.length; ni++) {
            const nb = neighbors[ni];
            const nrx = wx - nb.ox, nrz = wz - nb.oz;
            const nlx = nb.yaw ? (nrx * nb.co - nrz * nb.si) : nrx;
            const nlz = nb.yaw ? (nrx * nb.si + nrz * nb.co) : nrz;
            if (nlx >= -nb.hw && nlx <= nb.hw && nlz >= -nb.hd && nlz <= nb.hd) { onNeighbor = true; break; }
          }
          if (onNeighbor) continue;
        }
        ids.push(i);
      }
      if (!ids.length) return;
      const at = Uint32Array.from(ids), m = new Float32Array(at.length * 16);
      for (let q = 0; q < at.length; q++) { const o = at[q] * 16; m.set(arr.subarray(o, o + 16), q * 16); arr.set(_wZero, o); }
      saved.push({ im: im, at: at, m: m });
      hidden += at.length;
      im.instanceMatrix.needsUpdate = true;
    });
    if (b._roofExtras) {
      for (let i = 0; i < b._roofExtras.length; i++) {
        if (b._roofExtras[i]) b._roofExtras[i].visible = false;
      }
    }
    {
      const ex = yaw ? (Math.abs(co) * hw + Math.abs(si) * hd) : hw;
      const ez = yaw ? (Math.abs(si) * hw + Math.abs(co) * hd) : hd;
      const bx0 = b.ox - ex, bx1 = b.ox + ex, bz0 = b.oz - ez, bz1 = b.oz + ez;
      if (CBZ.facadeNumbersHideInBox) { try { CBZ.facadeNumbersHideInBox(bx0, bx1, yLo, yHi, bz0, bz1); } catch (e) {} }
      if (CBZ.sootClearInBox) { try { CBZ.sootClearInBox(bx0, bx1, yLo, yHi, bz0, bz1); } catch (e) {} }
      if (CBZ.crackClearInBox) { try { CBZ.crackClearInBox(bx0, bx1, yLo, yHi, bz0, bz1); } catch (e) {} }
      if (CBZ.bulletHolesClearInBox) { try { CBZ.bulletHolesClearInBox(bx0, bx1, yLo, yHi, bz0, bz1); } catch (e) {} }
    }
    return hidden;
  };
  CBZ.showBuildingWorldPools = function (b) {
    if (!b) return 0;
    let restored = 0;
    const saved = b._hiddenWorldInsts;
    if (saved && saved.length) {
      for (let i = 0; i < saved.length; i++) {
        const r = saved[i], im = r.im;
        if (!im || !im.instanceMatrix || !im.instanceMatrix.array.length) continue;      // (its district was freed meanwhile)
        const arr = im.instanceMatrix.array;
        for (let q = 0; q < r.at.length; q++) arr.set(r.m.subarray(q * 16, q * 16 + 16), r.at[q] * 16);
        im.instanceMatrix.needsUpdate = true;
        restored += r.at.length;
      }
      saved.length = 0;
    }
    if (b._roofExtras) {
      for (let i = 0; i < b._roofExtras.length; i++) {
        if (b._roofExtras[i]) b._roofExtras[i].visible = true;
      }
    }
    return restored;
  };

  /* ==================================================================
     A POOL IN WORLD COORDINATES MUST HANG AT IDENTITY
     ------------------------------------------------------------------
     Three pools in this file (panes / room dressing / masonry veneer)
     and one in city/interiorlight.js all compose their instance
     matrices from WORLD coordinates — `addCityGlass`, `addRoomDeco` and
     `addMasonryTile` every one of them store `ox + lx`. A building
     GROUP, by contrast, is TRANSLATED (`bgroup.position.set(ox,0,oz)`,
     ~line 2279) and everything drawn into it is LOCAL. Mixing the two
     is a silent, total displacement: parent a world-coordinate pool to
     a building group and EVERY instance in the city moves by that one
     building's origin — no error, no warning, and (because the Y offset
     is 0) the panels keep plausible heights, so the result reads as a
     second, ghost city standing on open ground a few hundred metres
     away. That shipped, twice, and the owner found it both times.

     The old cure was RELATIVE — "one hop up from the building group".
     It is right only while every builder nests a building group exactly
     one level under identity, which is true today (all ~12
     cityMakeBuilding callers pass `city.root`) and is not a law anybody
     wrote down. So the anchor is now ABSOLUTE and DERIVED:
     poolIdentityHost walks the ancestor chain from the TOP and returns
     the DEEPEST node whose accumulated transform is still identity —
     `city.root` for the shipped world (so the mode-visibility toggle
     still owns these pools and nothing changes), and still the correct
     node under any future nesting.
     ================================================================== */
  function nodeMoved(n) {
    const p = n.position, r = n.rotation, s = n.scale;
    if (p && (p.x || p.y || p.z)) return true;
    if (r && (r.x || r.y || r.z)) return true;
    if (s && (s.x !== 1 || s.y !== 1 || s.z !== 1)) return true;
    return false;
  }
  // The search deliberately starts ABOVE the caller's own group. A shared pool
  // must outlive any one building: if a building happened to sit at ox=oz=0 its
  // group would BE an identity node, and hanging the whole city's panels off it
  // would be coordinate-correct and lifecycle-fatal — demolishing that one
  // building would take every window in the city with it. So the caller's group
  // is never a candidate, only its ancestors.
  CBZ.poolIdentityHost = function (node) {
    if (!node) return null;
    const chain = [];
    for (let n = node.parent; n; n = n.parent) chain.push(n);
    let host = null;
    for (let i = chain.length - 1; i >= 0; i--) {
      if (nodeMoved(chain[i])) break;      // this node and all below it are displaced
      host = chain[i];
    }
    return host;                            // null → caller keeps its own fallback
  };

  /* RATCHET — CBZ.poolParentAudit().
     Measures the law above over the LIVE scene graph, so it can never
     disagree with what actually renders. It reads the stamps the pools
     ALREADY carry (`glassPool`, `masonryPool`, `worldDetail`) plus the
     generic `worldSpacePool` a new pool declares in one line, so nobody
     registers anything and there is no parallel bookkeeping to rot.
       pools               — every InstancedMesh in the scene
       worldPools          — every mesh DECLARING world-space records,
                             instanced or merged. world/detail_kit.js's Sheet
                             is a plain merged Mesh carrying `worldDetail` and
                             is exactly as displaceable as an InstancedMesh, so
                             the test is the CLAIM, never the class.
       atRoot              — world-space pools whose whole ancestor chain
                             (including the mesh itself) is identity: CORRECT
       atTranslatedParent  — world-space pools hanging under a moved node.
                             THE BUG. PIN AT 0.
       localSpace          — instanced meshes with no world-space claim that
                             sit under a moved node (a gatehouse's own
                             fittings, an aircraft's cabin rows). By design;
                             reported so `atTranslatedParent` cannot be
                             "fixed" by quietly reclassifying an offender.
       offenders           — {name, dx, dy, dz} for every atTranslatedParent,
                             so a failure names the file instead of a count. */
  CBZ.poolParentAudit = function () {
    const out = { pools: 0, worldPools: 0, atRoot: 0, atTranslatedParent: 0,
                  localSpace: 0, offenders: [] };
    const scene = CBZ.scene;
    if (!scene || !scene.traverse) return out;
    scene.traverse(function (o) {
      if (!o.isMesh) return;
      const u = o.userData || {};
      const world = !!(u.glassPool || u.masonryPool || u.worldDetail || u.worldSpacePool);
      if (!o.isInstancedMesh && !world) return;      // an ordinary local mesh is not this law's business
      if (o.isInstancedMesh) out.pools++;
      // accumulate the chain INCLUDING the mesh itself — a pool nudged by its
      // own position displaces its instances exactly as a moved parent does.
      let dx = 0, dy = 0, dz = 0, moved = false;
      for (let n = o; n; n = n.parent) {
        if (nodeMoved(n)) {
          moved = true;
          if (n.position) { dx += n.position.x; dy += n.position.y; dz += n.position.z; }
        }
      }
      if (!world) { if (moved) out.localSpace++; return; }
      out.worldPools++;
      if (!moved) { out.atRoot++; return; }
      out.atTranslatedParent++;
      out.offenders.push({ name: o.name || u.worldDetail || u.worldSpacePool || "(unnamed)",
                           dx: +dx.toFixed(3), dy: +dy.toFixed(3), dz: +dz.toFixed(3) });
    });
    return out;
  };

  // PUBLIC: swap the ~15% "someone's home" panes between their day tint and
  // the warm lit pool. Idempotent; self-driven below on view.js's hysteresis
  // thresholds, but exposed so the dusk pass can call it directly too.
  CBZ.cityGlassNight = function (on, now) {
    on = !!on;
    if (on === glassNightOn) return;
    glassNightOn = on;
    // day → the all-zero lit pools stop being submitted at all (count 0);
    // night → restore capacity BEFORE the matrices flip in.
    // One pool after another, a millisecond and a half a step: every lit pane of the city in one frame was the first dusk's
    // worst (and each pool is sent to the card anew). They come on over a few steps, as windows do.
    const by = new Map(); for (const lp of litPools) by.set(lp, []);
    for (let i = 0; i < cityGlass.length; i++) { const gp = cityGlass[i]; if (gp.lit && gp.pool && gp.litPool && by.has(gp.litPool)) by.get(gp.litPool).push(gp); }
    flipQ = Array.from(by);
    if (now || !CBZ.game || CBZ.game.mode !== "city" || CBZ.game.state !== "playing" || CBZ.cardUp) flipSome(1e9);
  };
  let flipQ = [];
  function flipSome(ms) {
    const t = performance.now();
    while (flipQ.length) {
      const lp = flipQ[0][0], L = flipQ.shift()[1];
      if (glassNightOn) lp.count = lp.userData.litCapacity || 0;
      for (const gp of L) if (gp.pool && !gp.shattered) paneShow(gp, true);
      if (!glassNightOn) lp.count = 0;
      if (performance.now() - t > ms) return;
    }
  };
  // High-resolution (512x512) multi-variant spider-crack fracture decals:
  // Hertzian crushed central crater, double-refraction parallax fracture lines
  // (dark internal shadow paired with crisp bright ice-white specular line),
  // branching radial cracks tapering cleanly before the border, staggered
  // irregular polygonal cross-fractures, and faint tilted-facet sky glints.
  const CRACK_VARIANTS = 3;
  let _glassCrackMats = null;
  function paintCrackTex(seed) {
    const S = 512;
    const c = document.createElement("canvas"); c.width = S; c.height = S;
    const x = c.getContext("2d");
    x.clearRect(0, 0, S, S);
    let rs = (seed * 2654435761 + 1013904223) & 0x7fffffff;
    const r = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x7fffffff; };
    const cx = S * 0.5, cy = S * 0.5, maxR = S * 0.46;

    // 1. Irregular radial primary crack paths (with organic kinks + outer forks)
    const nSpokes = 15 + ((r() * 5) | 0);
    const baseA = r() * Math.PI * 2;
    const wts = [];
    let sumW = 0;
    for (let i = 0; i < nSpokes; i++) { const w = 0.55 + r() * 1.1; wts.push(w); sumW += w; }
    const spokes = [];
    let acc = baseA;
    for (let i = 0; i < nSpokes; i++) {
      const a = acc;
      acc += (wts[i] / sumW) * Math.PI * 2;
      const len = maxR * (0.50 + r() * 0.46);
      const pts = [[cx, cy]];
      const segs = 5;
      let curA = a;
      for (let s = 1; s <= segs; s++) {
        curA += (r() - 0.5) * 0.14;
        const rr = len * (s / segs);
        pts.push([cx + Math.cos(curA) * rr, cy + Math.sin(curA) * rr]);
      }
      spokes.push({ a, len, pts });
    }

    // 2. Subtle tilted-facet specular sheen on ~35% of inner jagged glass wedges
    const ringFracs = [0.16, 0.30, 0.48, 0.68];
    const ringPts = [];
    for (let ri = 0; ri < ringFracs.length; ri++) {
      const arr = [];
      for (let i = 0; i < nSpokes; i++) {
        const sp = spokes[i];
        const frac = ringFracs[ri] * (0.76 + r() * 0.46);
        const dist = sp.len * Math.min(0.92, frac);
        // Interpolate point along the kinked spoke
        const f = Math.min(sp.pts.length - 1.001, (dist / sp.len) * (sp.pts.length - 1));
        const idx = f | 0, t = f - idx;
        const p0 = sp.pts[idx], p1 = sp.pts[idx + 1];
        arr.push({
          x: p0[0] + (p1[0] - p0[0]) * t,
          y: p0[1] + (p1[1] - p0[1]) * t,
          ok: dist < sp.len * 0.88 && (ri < 2 || r() < 0.72),
        });
      }
      ringPts.push(arr);
    }
    for (let ri = 0; ri < 2; ri++) {
      for (let i = 0; i < nSpokes; i++) {
        if (r() > 0.48) continue;
        const j = (i + 1) % nSpokes;
        const a0 = ri === 0 ? { x: cx, y: cy, ok: true } : ringPts[ri - 1][i];
        const b0 = ri === 0 ? { x: cx, y: cy, ok: true } : ringPts[ri - 1][j];
        const a1 = ringPts[ri][i], b1 = ringPts[ri][j];
        if (!a1.ok || !b1.ok) continue;
        const darkFacet = r() < 0.42;
        const op = darkFacet ? (0.10 + r() * 0.14) : (0.14 + r() * 0.18);
        const g = x.createLinearGradient(a0.x, a0.y, (a1.x + b1.x) * 0.5, (a1.y + b1.y) * 0.5);
        g.addColorStop(0, darkFacet ? ("rgba(18,40,52," + op.toFixed(3) + ")") : ("rgba(240,252,255," + op.toFixed(3) + ")"));
        g.addColorStop(1, darkFacet ? ("rgba(12,28,38," + (op * 0.25).toFixed(3) + ")") : ("rgba(195,234,246," + (op * 0.25).toFixed(3) + ")"));
        x.fillStyle = g;
        x.beginPath();
        x.moveTo(a0.x, a0.y); x.lineTo(a1.x, a1.y); x.lineTo(b1.x, b1.y);
        if (ri > 0) x.lineTo(b0.x, b0.y);
        x.closePath(); x.fill();
      }
    }

    // Helper: draw a double-refraction glass crack (crisp dark internal shadow + bright white specular edge)
    function strokeCrack(pts, w0, w1, alpha) {
      if (pts.length < 2) return;
      x.lineCap = "round"; x.lineJoin = "round";
      for (let i = 0; i + 1 < pts.length; i++) {
        const p0 = pts[i], p1 = pts[i + 1];
        const f = i / Math.max(1, pts.length - 1);
        const w = w0 + (w1 - w0) * f;
        const a = alpha * (1 - f * 0.45);
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dl = Math.hypot(dx, dy) || 1;
        const ox = -dy / dl * 1.45, oy = dx / dl * 1.45;
        // High-contrast dark refractive shadow edge (makes cracks read sharply even on bright walls!)
        x.strokeStyle = "rgba(8,22,32," + (a * 0.68).toFixed(3) + ")";
        x.lineWidth = w * 1.35;
        x.beginPath(); x.moveTo(p0[0] + ox, p0[1] + oy); x.lineTo(p1[0] + ox, p1[1] + oy); x.stroke();
        // Crisp bright specular ice-white fracture edge
        x.strokeStyle = "rgba(246,254,255," + Math.min(1, a * 1.04).toFixed(3) + ")";
        x.lineWidth = w;
        x.beginPath(); x.moveTo(p0[0], p0[1]); x.lineTo(p1[0], p1[1]); x.stroke();
      }
    }

    // 3. Staggered irregular polygonal cross-fractures (never concentric circles)
    for (let ri = 0; ri < ringPts.length; ri++) {
      const rp = ringPts[ri];
      const alpha = ri === 0 ? 0.94 : ri === 1 ? 0.84 : ri === 2 ? 0.68 : 0.48;
      const w = ri === 0 ? 2.15 : ri === 1 ? 1.75 : 1.3;
      for (let i = 0; i < nSpokes; i++) {
        const j = (i + 1) % nSpokes;
        if (!rp[i].ok || !rp[j].ok) continue;
        if (ri >= 2 && r() < 0.30) continue;
        // Slight bow/kink midpoint so each cross-crack is jagged, not mechanical
        const mx = (rp[i].x + rp[j].x) * 0.5 + (r() - 0.5) * (6 + ri * 4);
        const my = (rp[i].y + rp[j].y) * 0.5 + (r() - 0.5) * (6 + ri * 4);
        strokeCrack([[rp[i].x, rp[i].y], [mx, my], [rp[j].x, rp[j].y]], w, w * 0.85, alpha);
      }
    }

    // 4. Primary radial cracks + branching forks
    for (let i = 0; i < nSpokes; i++) {
      const sp = spokes[i];
      const w0 = 3.0 + r() * 1.3;
      strokeCrack(sp.pts, w0, 0.9, 0.98);
      // Fork branch off mid-spoke
      if (r() < 0.65 && sp.pts.length >= 4) {
        const bi = 2 + ((r() * 2) | 0);
        const bp = sp.pts[bi];
        const ba = sp.a + (r() < 0.5 ? -1 : 1) * (0.24 + r() * 0.32);
        const blen = sp.len * (0.26 + r() * 0.30);
        const bmid = [bp[0] + Math.cos(ba) * blen * 0.55, bp[1] + Math.sin(ba) * blen * 0.55];
        const bend = [bp[0] + Math.cos(ba + (r() - 0.5) * 0.2) * blen, bp[1] + Math.sin(ba + (r() - 0.5) * 0.2) * blen];
        // Clamp fork strictly inside circular safe fade radius
        if (Math.hypot(bend[0] - cx, bend[1] - cy) < maxR * 0.98) {
          strokeCrack([bp, bmid, bend], 1.85, 0.65, 0.84);
        }
      }
    }

    // 5. Central Hertzian crushed impact crater (irregular pulverized glass cone, NOT a smooth circle)
    const halo = x.createRadialGradient(cx, cy, 2, cx, cy, 28);
    halo.addColorStop(0, "rgba(248,254,255,0.92)");
    halo.addColorStop(0.32, "rgba(225,244,250,0.58)");
    halo.addColorStop(0.7, "rgba(210,238,246,0.16)");
    halo.addColorStop(1, "rgba(210,238,246,0)");
    x.fillStyle = halo;
    x.beginPath(); x.arc(cx, cy, 28, 0, Math.PI * 2); x.fill();
    // Pulverized white micro-flakes & jagged inner core
    for (let i = 0; i < 18; i++) {
      const a = r() * Math.PI * 2, d = 3 + r() * 15, sz = 2 + r() * 5;
      x.fillStyle = r() < 0.7 ? "rgba(246,254,255,0.88)" : "rgba(180,224,238,0.65)";
      x.beginPath();
      x.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
      x.lineTo(cx + Math.cos(a + 0.35) * (d + sz), cy + Math.sin(a + 0.35) * (d + sz));
      x.lineTo(cx + Math.cos(a - 0.25) * (d + sz * 0.7), cy + Math.sin(a - 0.25) * (d + sz * 0.7));
      x.closePath(); x.fill();
    }
    // Tiny dark entry pit right at center
    x.fillStyle = "rgba(10,18,24,0.82)";
    x.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, rr = 3.2 + r() * 2.4;
      const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
      if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
    x.closePath(); x.fill();

    // Soft radial edge fade mask so the quad NEVER shows a rectangular boundary
    x.globalCompositeOperation = "destination-in";
    const mask = x.createRadialGradient(cx, cy, maxR * 0.72, cx, cy, S * 0.49);
    mask.addColorStop(0, "rgba(255,255,255,1)");
    mask.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = mask;
    x.fillRect(0, 0, S, S);
    x.globalCompositeOperation = "source-over";

    const t = new THREE.CanvasTexture(c);
    t.transparent = true;
    t.anisotropy = 4;
    return t;
  }
  function glassCrackMat(variant) {
    if (!_glassCrackMats) {
      _glassCrackMats = [];
      for (let i = 0; i < CRACK_VARIANTS; i++) {
        const m = new THREE.MeshBasicMaterial({
          map: paintCrackTex(17 + i * 31), transparent: true, depthWrite: false, opacity: 0.96,
          side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        });
        m._shared = true;
        _glassCrackMats.push(m);
      }
    }
    return _glassCrackMats[(variant != null ? variant : ((Math.random() * CRACK_VARIANTS) | 0)) % CRACK_VARIANTS];
  }
  const _decalNoop = function () {};
  const crackQuads = [];   // pooled spider-crack decals waiting for a burst

  // register a pane; group/local coords mirror lbox, (ox,oz) → world. opts.solid
  // makes it a height-gated collider (showroom walls) tracked so a burst frees
  // it. opts.tint picks the pooled glass tint; opts.external (jewelry cases)
  // forces an individual mesh because the owner watches rec.mesh directly.
  function GlassRef(parent) { this.parent = parent; this.visible = false; }
  GlassRef.prototype.isGlassRef = true;
  GlassRef.prototype.name = "glass-proxy";
  let _refMat = null;
  Object.defineProperty(GlassRef.prototype, "material", { get: function () { return _refMat || (_refMat = glassMat()); } });
  Object.defineProperty(GlassRef.prototype, "userData", { get: function () { return GLASS_REF_UD; } });
  const GLASS_REF_UD = Object.freeze({});
  // one tag for all the panes of a building: nothing is written on it and nobody tells two apart (25,000 were made for 160 groups)
  const glassRefs = new WeakMap();
  function glassRefOf(group) { let r = glassRefs.get(group); if (!r) glassRefs.set(group, r = new GlassRef(group)); return r; }
  /* A PANE'S RECORD. There are 23,000 of them in Gang City, and thirty fields in each, of which two in three said the same in
     nearly every pane: clear, whole, square to the street, unlit. Those stand once, on the class; a pane has its own where it
     differs (the garbage collector walks what is there, 24 Dec 2026). */
  function Pane(x, y, z, hw, hh, hd) { this.x = x; this.y = y; this.z = z; this.hw = hw; this.hh = hh; this.hd = hd; this.win = null; this.pool = null; this.inst = -1; this.col = null; this._grp = null; }
  Object.assign(Pane.prototype, { mesh: null, litPool: null, litId: -1, lit: false, tint: 0, kind: "clear", frontageRole: "", glassStyle: "plate", hp: 1, maxHp: 1, yaw: 0, yc: 1, ys: 0, shattered: false });
  Object.defineProperty(Pane.prototype, "span", { get: function () { return Math.max(this.hw, this.hd); } });
  // (the stand-in is its collider's: a field of its own took every solid pane past the twelve it holds without a second store.
  // Releasing a pane nulls its col, so the setter has nothing to do)
  Object.defineProperty(Pane.prototype, "proxy", { get: function () { const r = this.col && this.col.ref; return r && r.isGlassRef ? r : null; }, set: function () {} });
  function addCityGlass(group, lx, ly, lz, pw, ph, pd, ox, oz, o, list) {
    o = o || {};
    // OWNER RULE: no gray windows. The "reflective" mirror panes read as flat
    // gray slabs next to the see-through tints, so every pane is CLEAR unless
    // CBZ.CONFIG.CITY_REFLECTIVE_GLASS is flipped back on (one-line revert).
    if (CBZ.CONFIG && CBZ.CONFIG.CITY_REFLECTIVE_GLASS == null) CBZ.CONFIG.CITY_REFLECTIVE_GLASS = false;
    const allowMirror = !!(CBZ.CONFIG && CBZ.CONFIG.CITY_REFLECTIVE_GLASS);
    const wx = o.wx != null ? o.wx : ((ox || 0) + lx);
    const wy = o.wy != null ? o.wy : ((o.oy || 0) + ly);
    const wz = o.wz != null ? o.wz : ((oz || 0) + lz);
    const yaw = o.yaw || 0;
    const rec = new Pane(wx, wy, wz, pw / 2, ph / 2, pd / 2);
    rec.win = o.win || null;                                                         // the window this pane glazes (a facade window), or null
    const tint = (o.tint || 0) % GLASS_TINTS; if (tint) rec.tint = tint;
    if (allowMirror && o.kind === "reflective") rec.kind = "reflective";             // pooled-pane glass kind (see-through vs mirror-ish)
    if (o.role) rec.frontageRole = o.role;
    if (o.laminated) { rec.glassStyle = "laminated"; rec.hp = rec.maxHp = 3; } else if (o.tempered || o.role === "shop") rec.glassStyle = "tempered";
    if (yaw) { rec.yaw = yaw; rec.yc = Math.cos(yaw); rec.ys = Math.sin(yaw); }
    if (o.external) {
      // EXTERNAL panes (executive partitions, airports, terminals, showrooms,
      // fuel stations, shelters, display cases): one shared breakable glass
      // material (Executive low-iron view glass when o.view is set) + real
      // breakable collider tagged isGlassRef so bullets, melee, cars & blasts
      // all shatter them identically.
      const mat = o.mat || (o.view && CBZ.cityViewGlassMat ? CBZ.cityViewGlassMat() : glassMat());
      const m = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, pd), mat);
      m.position.set(lx, ly, lz);
      if (o.localYaw) m.rotation.y = o.localYaw;
      if (o.localRx) m.rotation.x = o.localRx;
      m.castShadow = false; m.receiveShadow = false; m.renderOrder = 1;
      m.isGlassRef = true;
      group.add(m); rec.mesh = m;
      if (o.solid) {
        let c;
        if (yaw && CBZ.orientedCollider) {
          c = CBZ.orientedCollider(wx, wz, Math.max(0.04, pw / 2), Math.max(0.04, pd / 2), yaw, wy - ph / 2, wy + ph / 2);
          c.ref = m; c.isGlass = true;
        } else {
          const ex = yaw ? (Math.abs(rec.yc) * pw + Math.abs(rec.ys) * pd) * 0.5 : pw / 2;
          const ez = yaw ? (Math.abs(rec.ys) * pw + Math.abs(rec.yc) * pd) * 0.5 : pd / 2;
          c = { minX: wx - ex, maxX: wx + ex, minZ: wz - ez, maxZ: wz + ez, ref: m, isGlass: true, y0: wy - ph / 2, y1: wy + ph / 2 };
        }
        if (CBZ.colliderAdd) CBZ.colliderAdd(c);
        else { CBZ.colliders.push(c); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
        rec.col = c; c.pane = rec;
      }
    } else {
      // POOLED pane — the ONLY rendered form now. Solid (collider-backed)
      // panes used to get an individual Mesh + unique BoxGeometry each; the
      // curtain-wall pane grids made that ~63,000 meshes/geometries — the
      // single biggest draw-call + heap cost in the whole game (measured).
      // A solid pane now keeps its physics via an INVISIBLE proxy mesh
      // (shared unit-box geometry, zero draw calls, kept only because
      // collider consumers identify glass through c.ref.material) while the
      // instanced pools carry its pixels like every other pane. rec.mesh
      // stays null so every show/hide site takes the paneShow() path.
      if (o.solid) {
        /* THE COLLIDER'S NAME TAG, NOT A MESH. Consumers identify glass by
           c.ref.material (transparent) and walk c.ref.parent; nothing ever
           drew, raycast or measured the old invisible proxy Mesh, and there
           were ~10.5k of them (an Object3D apiece, measured on the phone).
           A plain tag carries exactly what is read. */
        const m = glassRefOf(group);
        const c = { minX: ox + lx - pw / 2, maxX: ox + lx + pw / 2, minZ: oz + lz - pd / 2, maxZ: oz + lz + pd / 2, ref: m, y0: ly - ph / 2, y1: ly + ph / 2 };
        CBZ.colliders.push(c); rec.col = c; c.pane = rec;
      } else {
        // ~15% of non-solid panes are flagged "lit after dusk" — deterministic
        // per world position so the night skyline doesn't reshuffle every run.
        const hsh = Math.sin(rec.x * 12.9898 + rec.y * 78.233 + rec.z * 37.719) * 43758.5453;
        if ((hsh - Math.floor(hsh)) < 0.15) rec.lit = true;
      }
      rec._grp = group;
      const own = ownerNow(); if (own) paneOwners.set(rec, own);
      pendingGlass.push(rec);
    }
    cityGlass.push(rec); if (list) list.push(rec);
    return rec.mesh;
  }
  // ---- CRACKED PANES -------------------------------------------------------
  // A PUNCH THAT NEVER LANDS TWICE NEVER BREAKS ANYTHING. Melee is deliberately
  // two-stage (first swing spider-cracks, second blows it out), but `cracked`
  // used to be cleared by the DECAL's expiry — and the decal lives 0.45-0.70s.
  // So the second punch had to arrive inside a ~half-second window or the pane
  // silently re-healed and you were back at swing one, forever. Measured: a
  // pooled (non-collider) pane — which is every interior/partition pane in the
  // game — was effectively unbreakable by fist at any human click rate, while
  // collider-backed curtain-wall panes burst on hit one. That is exactly the
  // "the office glass isn't real like the window glass" report.
  //
  // The decal and the STATE then ran on separate clocks (a 0.5 s fade, a 6 s
  // re-heal). Neither has a clock now:
  //
  //  2026-10-09 (owner: "bullet holes disappear after a while, which is
  //  dumb"): a struck pane STAYS cracked, and its crack STAYS drawn, until it
  //  bursts or the city re-glazes for a new run. No re-heal clock, no fade.
  const crackedPanes = [];   // panes holding "one more hit finishes it"
  function markCracked(gp) {
    gp.cracked = true;
    for (let i = crackedPanes.length - 1; i >= 0; i--) if (crackedPanes[i].shattered) crackedPanes.splice(i, 1);
    if (crackedPanes.indexOf(gp) === -1) crackedPanes.push(gp);
  }
  // the crack decal pool: capped, and when full the crack furthest from the
  // lens (behind it first) gives its quad to the new one. Its pane stays
  // cracked; only the far-away drawing is reused.
  function crackCap() { return (CBZ.qScale ? CBZ.qScale(24, CBZ.isMobileDevice ? 48 : 160) : 64) | 0; }
  const _ccd = new THREE.Vector3();
  function farCrack() {
    const cam = CBZ.camera;
    if (!cam) return 0;
    cam.getWorldDirection(_ccd);
    let best = 0, bs = -Infinity;
    for (let i = 0; i < crackQuads.length; i++) {
      const p = crackQuads[i].mesh.position;
      const dx = p.x - cam.position.x, dy = p.y - cam.position.y, dz = p.z - cam.position.z;
      let sc = dx * dx + dy * dy + dz * dz;
      if (dx * _ccd.x + dy * _ccd.y + dz * _ccd.z < 0) sc += 1e6;
      if (sc > bs) { bs = sc; best = i; }
    }
    return best;
  }
  // lay a fading spider-crack decal flat over a pane (just before it bursts).
  // Cheap: a single quad on a shared material, pooled and capped.
  // (bx,bz) points from the pane back toward whoever struck it, so the decal
  // lands on the face being HIT. It used to be placed by the pane's own world
  // sign (`gp.z >= 0`), which put the crack on the far side of the glass for
  // half the map and on the outside of every interior pane — you punched, the
  // only feedback rendered behind the wall, and the swing read as a whiff.
  function crackPane(gp, hx, hy, hz, bx, bz, allowMulti) {
    if (gp.shattered || (gp.cracked && !allowMulti)) return;
    markCracked(gp);                     // state FIRST: a capped decal pool must
                                         // never cost the player a landed hit
    if (crackQuads.length >= crackCap()) {
      const old = crackQuads.splice(farCrack(), 1)[0];
      CBZ.scene.remove(old.mesh);
      old.mesh.geometry.dispose();
    }
    const horiz = gp.hd <= gp.hw;        // pane wider along local X than Z → faces local ±Z
    const yc = gp.yc != null ? gp.yc : Math.cos(gp.yaw || 0);
    const ys = gp.ys != null ? gp.ys : Math.sin(gp.yaw || 0);
    // local +X -> (yc, 0, -ys), local +Z -> (ys, 0, yc)
    const ux = horiz ? yc : ys, uz = horiz ? -ys : yc;
    let nx = horiz ? ys : yc, nz = horiz ? yc : -ys;
    const halfW = Math.max(0.06, horiz ? gp.hw : gp.hd);
    const halfH = Math.max(0.06, gp.hh);
    const halfT = horiz ? gp.hd : gp.hw;
    if (bx != null || bz != null) {
      if (nx * (bx || 0) + nz * (bz || 0) < 0) { nx = -nx; nz = -nz; }
    } else if (nx * gp.x + nz * gp.z < 0) {
      nx = -nx; nz = -nz;
    }
    const maxSpan = Math.min(halfW * 2, halfH * 2) * 0.94;
    const sz = Math.min(1.4, Math.min(maxSpan, Math.max(0.32, Math.min(gp.span, maxSpan))));
    const halfSz = sz * 0.5;
    const px = hx != null ? hx : gp.x, py = hy != null ? hy : gp.y, pz = hz != null ? hz : gp.z;
    let du = (px - gp.x) * ux + (pz - gp.z) * uz;
    let dv = py - gp.y;
    const limU = Math.max(0, halfW - halfSz);
    const limV = Math.max(0, halfH - halfSz);
    du = Math.max(-limU, Math.min(limU, du));
    dv = Math.max(-limV, Math.min(limV, dv));
    const lift = halfT + 0.005;
    const q = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), glassCrackMat());
    q.position.set(gp.x + ux * du + nx * lift, gp.y + dv, gp.z + uz * du + nz * lift);
    q.rotation.order = "YXZ";
    q.rotation.y = Math.atan2(nx, nz);
    q.rotation.z = Math.random() * Math.PI * 2;
    q.renderOrder = 3;
    q.raycast = _decalNoop;
    q.userData.decal = true;
    q.userData.noHit = true;
    q.userData.goreDecal = true;
    CBZ.scene.add(q);
    crackQuads.push({ mesh: q, gp });
  }
  // ---- THE HOLE A PANE LEAVES ----------------------------------------------
  /* A broken window is an OPENING with the wreck of its glass in it, not a
     missing texture. Two things stay behind when a pane bursts:

     1. THE FRAME REMNANTS ("TEETH"). Real broken windows retain their largest
        shards wedged tightly in the 4 CORNERS of the frame plus jagged stepped
        shards and low ragged glass strips locked flush in the sill/head/jamb
        putty — NEVER floating tilted cartoon triangles sticking out of the
        frame. Three shared InstancedMesh pools (corner L-wedge, jagged edge
        dagger, low ragged strip) give every broken pane real 3D thickness
        (clear Fresnel glass faces + gleaming frosted ice-white fractured cut
        rims) tinted per instance to match the pane, in 3 draw calls city-wide.

     2. THE ROOM (city/interiorlight.js cityInteriorBreak): the painted room
        that stood behind the glass comes out of the hole, and a dark room box
        goes in behind it, so the hole reads as an unlit room, never as the
        grey painting or the hollow shell's far wall. */
  const TEETH_MAX = 4096;
  let teethPools = null;    // [cornerPool, daggerPool, stripPool], each { im, next }
  const _tX = new THREE.Vector3(), _tY = new THREE.Vector3(), _tZ = new THREE.Vector3(), _tT = new THREE.Vector3(), _tN = new THREE.Vector3(), _tM = new THREE.Matrix4();
  const _tCol = new THREE.Color();

  // Build a real 3D fractured glass remnant from a 2D polygon `pts` (CCW in XY),
  // with `brokenEdges` listing edge indices i (pts[i]->pts[i+1]) that are fresh
  // fractured glass cuts (bright frosted ice-white bevels catching light!).
  function makeToothGeo(pts, brokenEdges) {
    const hz = 0.0045;   // 9 mm realistic architectural plate glass thickness
    const P = [], C = [];
    const tri = (a, b, c, cr, cg, cb) => {
      P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (let k = 0; k < 3; k++) C.push(cr, cg, cb);
    };
    // Fan from vertex 0 (all polygons are star-shaped from pts[0] at the frame corner/base)
    const p0 = pts[0];
    for (let i = 1; i + 1 < pts.length; i++) {
      const pa = pts[i], pb = pts[i + 1];
      // Front & back clear Fresnel glass faces
      tri([p0[0], p0[1], hz], [pa[0], pa[1], hz], [pb[0], pb[1], hz], 0.84, 0.95, 0.98);
      tri([p0[0], p0[1], -hz], [pb[0], pb[1], -hz], [pa[0], pa[1], -hz], 0.84, 0.95, 0.98);
    }
    // Razor-thin gleaming sea-glass jade-white fractured cut-edge bevels along every broken edge
    for (const ei of brokenEdges) {
      const a = pts[ei], b = pts[(ei + 1) % pts.length];
      const af = [a[0], a[1], hz], bf = [b[0], b[1], hz];
      const ab = [a[0], a[1], -hz], bb = [b[0], b[1], -hz];
      tri(af, bf, bb, 1.48, 1.68, 1.64);
      tri(af, bb, ab, 1.48, 1.68, 1.64);
      // Slim specular fracture lip just inside the broken edge on both faces
      const dx = b[0] - a[0], dy = b[1] - a[1], dl = Math.hypot(dx, dy) || 1;
      const ix = -dy / dl * 0.017, iy = dx / dl * 0.017;   // inward normal (CCW polygon)
      const ai = [a[0] + ix, a[1] + iy], bi = [b[0] + ix, b[1] + iy];
      tri([a[0], a[1], hz * 1.08], [b[0], b[1], hz * 1.08], [bi[0], bi[1], hz * 1.08], 1.32, 1.48, 1.45);
      tri([a[0], a[1], hz * 1.08], [bi[0], bi[1], hz * 1.08], [ai[0], ai[1], hz * 1.08], 1.32, 1.48, 1.45);
      tri([a[0], a[1], -hz * 1.08], [bi[0], bi[1], -hz * 1.08], [b[0], b[1], -hz * 1.08], 1.32, 1.48, 1.45);
      tri([a[0], a[1], -hz * 1.08], [ai[0], ai[1], -hz * 1.08], [bi[0], bi[1], -hz * 1.08], 1.32, 1.48, 1.45);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(C), 3));
    g.computeVertexNormals();
    return g;
  }

  /* The glass left standing in a broken frame is three instanced pools built
     by the first pane that breaks: their program (instanced, instance
     colours, the glass fresnel: no other object has that key) linked on the
     frame of the first shot or blast near a window. Declared so it is built
     and linked ahead (core/fxwarm.js, THE DECLARED WARM SETS). Built with no
     host: teethPoolList parents a pool that has none when it is first used. */
  (CBZ.warmSets || (CBZ.warmSets = [])).push({
    id: "glass-teeth", order: 6, upload: false,
    ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && CBZ.scene); },
    make: function () { const p = teethPoolList(null) || []; return p.map(function (q) { return q.im; }); },
  });
  function teethPoolList(host) {
    if (teethPools) {
      for (let i = 0; i < teethPools.length; i++) {
        if (!teethPools[i].im.parent && host && host.add) host.add(teethPools[i].im);
      }
      return teethPools;
    }
    // 0: Corner L-wedge (locked to frame corner (0,0), edges along +X and +Y, concave jagged diagonal)
    const cornerGeo = makeToothGeo([
      [0, 0], [1.0, 0], [0.76, 0.22], [0.46, 0.34], [0.34, 0.54], [0.16, 0.78], [0, 1.0],
    ], [1, 2, 3, 4, 5]);
    // 1: Asymmetric stepped jagged dagger (base strictly flush along y = 0, x in [-0.5, 0.5])
    const daggerGeo = makeToothGeo([
      [-0.5, 0], [0.5, 0], [0.42, 0.28], [0.20, 0.44], [0.06, 1.0], [-0.18, 0.56], [-0.38, 0.32],
    ], [1, 2, 3, 4, 5, 6]);
    // 2: Low ragged putty-line strip with multi-peak broken silhouette (base strictly flush y = 0)
    const stripGeo = makeToothGeo([
      [-0.5, 0], [0.5, 0], [0.44, 0.52], [0.24, 0.24], [0.04, 0.92], [-0.16, 0.38], [-0.36, 0.74], [-0.46, 0.22],
    ], [1, 2, 3, 4, 5, 6, 7]);

    const m = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true,
      roughness: 0.05, metalness: 0.08,
      envMap: CBZ.ENV || null, envMapIntensity: 1.65,
      transparent: true, opacity: 0.28,
      side: THREE.DoubleSide, depthWrite: false,
    });
    if (CBZ.debris && CBZ.debris.glassMaterials && CBZ.debris.glassMaterials.applyFresnel) {
      CBZ.debris.glassMaterials.applyFresnel(m, { frBoost: 0.62, skyK: 0.56, specK: 2.1, specPow: 120.0, rimTint: true });
    }
    seatGlass(m);
    const caps = [Math.floor(TEETH_MAX * 0.45), Math.floor(TEETH_MAX * 0.35), Math.floor(TEETH_MAX * 0.20)];
    const geos = [cornerGeo, daggerGeo, stripGeo];
    teethPools = [];
    for (let k = 0; k < 3; k++) {
      const im = new THREE.InstancedMesh(geos[k], m, caps[k]);
      im.count = 0;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(caps[k] * 3).fill(1), 3);
      im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = false; im.receiveShadow = false; im.renderOrder = 1;
      im.frustumCulled = false;
      im.name = "cityGlassTeeth";
      im.userData.worldSpacePool = "cityGlassTeeth";
      if (host && host.add) host.add(im);
      teethPools.push({ im, cap: caps[k], next: 0 });
    }
    return teethPools;
  }

  // One dirty span per attribute, even across multiple breaks while a
  // pool is offscreen. Include earlier edits until Three clears the range.
  function dirtyTooth(a, index) {
    if (!a.addUpdateRange) return;
    const start = index * a.itemSize, r = a.updateRanges[0];
    if (!r) a.addUpdateRange(start, a.itemSize);
    else {
      const end = Math.max(r.start + r.count, start + a.itemSize);
      r.start = Math.min(r.start, start);
      r.count = end - r.start;
    }
  }

  function pushTooth(pools, kind, pos, xV, yV, zV, col, ids) {
    const P = pools[kind];
    // Guarantee right-handed basis (det > 0) so cut-edge bevel normals never invert on mirrored corners
    _tN.crossVectors(xV, yV);
    if (_tN.dot(zV) < 0) zV.negate();
    _tM.makeBasis(xV, yV, zV);
    _tM.setPosition(pos);
    let idx;
    if (P.im.count < P.cap) idx = P.im.count++;
    else { idx = P.next; P.next = (P.next + 1) % P.cap; }
    P.im.setMatrixAt(idx, _tM);
    P.im.setColorAt(idx, col);
    dirtyTooth(P.im.instanceMatrix, idx);
    dirtyTooth(P.im.instanceColor, idx);
    P.dirty = true;
    ids.push([kind, idx]);
  }

  function teethHost(gp) {
    return gp.pool ? (CBZ.poolIdentityHost(gp.pool) || gp.pool.parent) : (gp._grp ? CBZ.poolIdentityHost(gp._grp) : null) || CBZ.scene;
  }
  function addTeeth(gp, hit) {
    const host = teethHost(gp);
    const pools = teethPoolList(host);
    if (!pools) return;
    const horiz = gp.hd <= gp.hw;
    const yc = gp.yc != null ? gp.yc : 1, ys = gp.ys != null ? gp.ys : 0;
    const W = Math.max(gp.hw, gp.hd) * 2, H = gp.hh * 2;
    if (W < 0.12 || H < 0.12) return;
    const nx = horiz ? ys : yc, nz = horiz ? yc : -ys;
    const ux = horiz ? yc : ys, uz = horiz ? -ys : yc;
    const minD = Math.min(W, H);
    const ids = gp.teethIds || (gp.teethIds = []);
    // Match the tint of the broken pane subtly (cool clear, green, amber, or low-iron clear)
    const tintHex = gp.kind === "view" ? 0xe0f2f6 : (gp.tint === 1 ? 0xd2f2e2 : gp.tint === 2 ? 0xf2e4c6 : 0xd6eff8);
    _tCol.setHex(tintHex);
    // Relative strike point in pane coordinates [-W/2..W/2, -H/2..H/2]
    const hu = hit ? ((hit.x - gp.x) * ux + (hit.z - gp.z) * uz) : 0;
    const hv = hit ? (hit.y - gp.y) : 0;

    // (a pressure wave throws most of a pane out: this frame keeps a corner, the next one nothing. A street of round holes, all alike, it was)
    const wave = !!(hit && hit.wave), left = wave ? Math.random() : 1, keep = wave ? (left < 0.3 ? 0.08 : left < 0.7 ? 0.4 : 0.85) : 1;
    // 1. FOUR FRAME CORNERS: real broken glass clings most heavily in the 4 frame corners
    const corners = [
      [-W * 0.5, -H * 0.5,  1,  1],
      [ W * 0.5, -H * 0.5, -1,  1],
      [-W * 0.5,  H * 0.5,  1, -1],
      [ W * 0.5,  H * 0.5, -1, -1],
    ];
    for (let ci = 0; ci < 4; ci++) {
      const c = corners[ci];
      const dHit = Math.hypot(c[0] - hu, c[1] - hv) / Math.max(0.4, Math.hypot(W, H) * 0.5);
      // Corners further from the impact survive larger; almost always 3-4 corners retain glass
      if (Math.random() > (0.68 + Math.min(0.28, dHit * 0.25)) * keep) continue;
      const cw = Math.min(W * 0.42, Math.max(0.08, minD * (0.16 + Math.random() * 0.24) * (0.72 + dHit * 0.45)));
      const ch = Math.min(H * 0.42, Math.max(0.08, minD * (0.16 + Math.random() * 0.24) * (0.72 + dHit * 0.45)));
      _tX.set(ux * c[2], 0, uz * c[2]).multiplyScalar(cw);
      _tY.set(0, c[3], 0).multiplyScalar(ch);
      _tZ.set(nx, 0, nz);
      _tT.set(gp.x + ux * c[0], gp.y + c[1], gp.z + uz * c[0]);
      pushTooth(pools, 0, _tT, _tX, _tY, _tZ, _tCol, ids);
    }

    // 2. EDGE SHARDS & RAGGED PUTTY STRIPS: base strictly flush along the frame edge (shear leans the tip, never lifts the base!)
    const cap = Math.min(0.34, 0.24 * minD);
    const edges = [
      [-W * 0.5, -H * 0.5, 1, 0, 0,  1, W, W > 1.2 ? 3 : 2],   // sill
      [-W * 0.5,  H * 0.5, 1, 0, 0, -1, W, W > 1.2 ? 2 : 1],   // head
      [-W * 0.5, -H * 0.5, 0, 1, 1,  0, H, H > 1.2 ? 2 : 1],   // left jamb
      [ W * 0.5, -H * 0.5, 0, 1, -1, 0, H, H > 1.2 ? 2 : 1],   // right jamb
    ];
    for (const e of edges) {
      const n = e[7], span = e[6];
      const pad = Math.min(span * 0.22, 0.18);
      const usable = Math.max(0.05, span - pad * 2);
      for (let i = 0; i < n; i++) {
        if (Math.random() < 0.16 || keep < 1 && Math.random() > keep) continue;
        const t = pad + ((i + 0.18 + Math.random() * 0.64) / n) * usable;
        const pu = e[0] + e[2] * t, py = e[1] + e[3] * t;
        const useStrip = Math.random() < 0.42;
        const maxB = Math.min(usable / n * 0.92, (span - t) * 1.6, t * 1.6);
        const b = Math.max(0.06, Math.min(maxB, (useStrip ? 0.24 : 0.14) + Math.random() * (useStrip ? 0.34 : 0.20)));
        const h = cap * (useStrip ? (0.20 + Math.random() * 0.36) : (0.32 + Math.random() * 0.68));
        // Shear leans tip along the edge while keeping y=0 base 100% flush inside the frame
        const shear = (Math.random() - 0.5) * 0.55;
        _tX.set(ux * e[2], e[3], uz * e[2]).multiplyScalar(b);
        _tY.set(ux * (e[4] + e[2] * shear), e[5] + e[3] * shear, uz * (e[4] + e[2] * shear)).multiplyScalar(h);
        _tZ.set(nx, 0, nz);
        _tT.set(gp.x + ux * pu, gp.y + py, gp.z + uz * pu);
        pushTooth(pools, useStrip ? 2 : 1, _tT, _tX, _tY, _tZ, _tCol, ids);
      }
    }
    gp.teeth = ids.length;
    for (let k = 0; k < pools.length; k++) {
      if (!pools[k].dirty) continue;
      pools[k].dirty = false;
      pools[k].im.instanceMatrix.needsUpdate = true;
      if (pools[k].im.instanceColor) pools[k].im.instanceColor.needsUpdate = true;
    }
  }
  // a re-glazed (or streamed-out, or demolished) pane takes its teeth and its
  // window's room with it
  function dropHole(gp) {
    if (gp.teethIds && teethPools) {
      const dirty = [false, false, false];
      for (const pair of gp.teethIds) {
        const k = pair[0], idx = pair[1];
        if (teethPools[k]) { teethPools[k].im.setMatrixAt(idx, _zeroM); dirtyTooth(teethPools[k].im.instanceMatrix, idx); dirty[k] = true; }
      }
      for (let k = 0; k < teethPools.length; k++) if (dirty[k]) teethPools[k].im.instanceMatrix.needsUpdate = true;
    }
    gp.teethIds = null; gp.teeth = 0;
    if (gp.win && gp.win.room && CBZ.cityInteriorMend) CBZ.cityInteriorMend(gp.win);
    if (gp.win && gp.win.fit && CBZ.fitoutPaneMend) CBZ.fitoutPaneMend(gp.win);
  }
  CBZ.cityPaneHoleDrop = dropHole;
  // (city/collapse.js: a struck building shows its real rooms, so the room painted behind the hole goes; what clings in the frame stays)
  CBZ.cityPaneRoomDrop = function (gp) { if (gp.win && gp.win.fit && CBZ.cityInteriorPane) CBZ.cityInteriorPane(gp.win, true); const t = gp.teethIds, n = gp.teeth; gp.teethIds = null; dropHole(gp); gp.teethIds = t; gp.teeth = n; };
  CBZ.cityPaneTeeth = function (gp, hit) { if (gp.teethIds || gp.noTeeth || Math.min(gp.hw, gp.hd) > 0.14) return; try { addTeeth(gp, hit || null); } catch (e) {} };
  // the opening a pane's break leaves: teeth in the frame, a room behind it
  function openHole(gp, hit) {
    // Vertical flat framed panes — INCLUDING external panes like bank teller
    // windows, executive partitions, shelters, and terminals — leave jagged 3D
    // glass remnants wedged in their frames. Only thick 3D box display cases
    // (jewelry cubes where both horizontal extents > 0.16m) skip frame teeth.
    const flatPane = Math.min(gp.hw, gp.hd) <= 0.14;
    // (they are wedged in the frame a step after a single shot, behind the falling pieces)
    if (flatPane && !gp.noTeeth) {
      const h = hit ? { x: hit.x, y: hit.y, z: hit.z, wave: hit.wave || hit.mass } : null;
      if (CBZ.debris && CBZ.debris.later && !(hit && (hit.mass || hit.wave))) CBZ.debris.later(function () { if (gp.shattered && !gp.teethIds) addTeeth(gp, h); });
      else { try { addTeeth(gp, h); } catch (e) {} }
    }
    if (gp.mesh) return;
    const w = gp.win;
    if (!w) return;
    if (CBZ.cityInteriorBreak) { try { CBZ.cityInteriorBreak(w, gp.pool || gp._grp || CBZ.scene, { x: gp.x, y: gp.y, z: gp.z }); } catch (e) {} }
    // A GROUND-FLOOR WINDOW IS A WAY IN: the burglary hook below watches the
    // player cross its plane (shops.js cityWindowEntry). One entry per window.
    if (!w.entry && w.y0 < 1.6) {
      w.entry = { rec: { gap: { horiz: w.horiz, u0: w.u0, u1: w.u1, fixed: w.fixed, v1: w.y1, outS: w.out } }, side: 0 };
      winOpenings.push(w.entry);
    }
  }
  const _shatM = new THREE.Matrix4(), _shatP = new THREE.Vector3(), _shatQ = new THREE.Quaternion(), _shatS = new THREE.Vector3(), _shatE = new THREE.Euler(0, 0, 0, "YXZ");
  // hit (optional): {x, y, z, dx, dz, power, mass} — where the pane was struck and
  // which way the blow travelled, so the shards radiate from the strike.
  function burstPane(gp, hit) {
    if (gp.shattered) return;
    if (!gp._burstQ && CBZ.cityGlassTell) CBZ.cityGlassTell(gp);     // (the others in the room: net/netseen.js)
    // The collision and shards are immediate. Leave optional background
    // character assembly for another tick, as with a driver impact.
    const eye = CBZ.player?.pos;
    if (CBZ.isMobileDevice && eye && (gp.x-eye.x)**2 + (gp.z-eye.z)**2 < 36) CBZ.cityImpactAt = CBZ.now;
    CBZ.playLog?.log("glass",eye ? Math.hypot(gp.x-eye.x,gp.z-eye.z) : -1,shatteredPanes);
    gp.shattered = true; shatteredPanes++; shatteredList.push(gp);
    if (gp.mesh) gp.mesh.visible = false;
    else paneShow(gp, false);          // pooled pane: zero its instance matrix
    if (gp.col) CBZ.colliderRemove(gp.col);   // incremental: the glass debris below queries the grid
    // clear any lingering crack decal for this pane + bullet holes on its face
    for (let i = crackQuads.length - 1; i >= 0; i--) {
      if (crackQuads[i].gp === gp) {
        CBZ.scene.remove(crackQuads[i].mesh);
        if (crackQuads[i].mesh.geometry) crackQuads[i].mesh.geometry.dispose();
        crackQuads.splice(i, 1);
      }
    }
    if (CBZ.bulletHolesClearInBox) {
      const yc = gp.yc != null ? Math.abs(gp.yc) : 1, ys = gp.ys != null ? Math.abs(gp.ys) : 0;
      const ex = yc * gp.hw + ys * gp.hd + 0.14, ez = ys * gp.hw + yc * gp.hd + 0.14;
      CBZ.bulletHolesClearInBox(gp.x - ex, gp.x + ex, gp.y - gp.hh - 0.14, gp.y + gp.hh + 0.14, gp.z - ez, gp.z + ez);
    }
    if (CBZ.shopNight && !(hit && hit.told)) CBZ.shopNight.glass(gp.x, gp.z);     // (a shop that has shut: somebody hears it, or a bell does)
    if (!gp._cutFacade) openHole(gp, hit);                  // corner & edge glass remnants in the frame, room behind
    else if (CBZ.collapse && CBZ.collapse.paneGone) { CBZ.cityPaneTeeth(gp, hit); CBZ.collapse.paneGone(gp); }   // (a cut building draws its panes itself)
    if (!CBZ.debris) return;
    // THE PANE ITSELF BREAKS: oriented to the pane's true world yaw/rake (fixes
    // rotated/tilted panes and thin X-axis panes), cut into aligned radial
    // spiderweb shards around the strike, with crystal Fresnel faces, gleaming
    // frosted cut edges, impact-cone kinematics, splinters, and micro-glints.
    if (hit && hit.bits) { if (hit.power > 0.5 && CBZ.debris.seen && CBZ.debris.seen(gp.x, gp.y, gp.z, 0.05)) CBZ.debris.chips(gp.x, gp.y, gp.z, { kind: "glass", count: CBZ.deviceClass === "phone" ? 2 : 6, power: 0.8, dir: { x: hit.dx, y: 0, z: hit.dz }, spread: 3, dust: false }); return; }
    const horiz = gp.hd <= gp.hw;
    const yc = gp.yc != null ? gp.yc : 1, ys = gp.ys != null ? gp.ys : 0;
    const outN = horiz ? (gp.z >= 0 ? 1 : -1) : (gp.x >= 0 ? 1 : -1);
    let dx = (horiz ? ys : yc) * outN, dz = (horiz ? yc : -ys) * outN;
    if (hit && (hit.dx || hit.dz)) { dx = hit.dx; dz = hit.dz; }
    const at = hit ? { x: hit.x, y: hit.y, z: hit.z } : { x: gp.x + (Math.random() - 0.5) * gp.hw, y: gp.y + (Math.random() - 0.5) * gp.hh, z: gp.z + (Math.random() - 0.5) * gp.hd };
    const mat = (gp.mesh && gp.mesh.material) || (gp.proxy && gp.proxy.material) || (gp.pool && gp.pool.material) || glassMat();
    const gStyle = gp.glassStyle || (gp.col && gp.kind === "view" ? "tempered" : "plate");
    const realT = gStyle === "tempered" ? 0.005 : (gStyle === "laminated" ? 0.006 : 0.0065);
    let w = Math.max(gp.hw * 2, realT), h = Math.max(gp.hh * 2, realT), d = Math.max(gp.hd * 2, realT);
    // Clamp the thin pane axis to true architectural glass thickness (5-6.5 mm)
    // instead of the 40-120 mm collision/box depth used for wall Z-clearance.
    if (horiz && d < w * 0.45 && d < h * 0.45) d = realT;
    else if (!horiz && w < d * 0.45 && w < h * 0.45) w = realT;
    const area = Math.max(w, d) * h;
    // Detailed shard spiderweb / tempered cascade for single window breaks; trim gently during huge blasts
    const massBlast = !!(hit && hit.mass);
    /* one of many panes a pressure wave took (a blast, a collapse landing, a
       tornado): the pane is gone either way, and its shards are made only
       where they can be seen and can live (systems/debris.js PIECES ARE MADE
       WHERE...). A pane somebody shot, hit or drove through always shards. */
    const wave = !!(hit && (hit.mass || hit.wave));
    const pieces = massBlast
      ? Math.max(7, Math.min(12, Math.round(6 + area * 2.4)))
      : (gStyle === "tempered"
        ? Math.max(10, Math.min(16, Math.round(8 + area * 3.8)))
        : Math.max(13, Math.min(24, Math.round(9 + area * 5.6))));
    const pwr = hit && hit.power != null ? hit.power : 0.95;
    const gritMult = gStyle === "tempered" ? 1.75 : 1.45;
    /* A SHOP WINDOW A BLAST TAKES is in pieces the size of a plate, not of a door: a dozen cells of three metres by two and
       a half flew over the street as sheets. Two hand's breadths of it are cut into shards, the rest goes as splinters. */
    if (massBlast && area > 1.6) {
      const along = Math.max(w, d), nu = horiz ? 1 : 0, mx = horiz ? yc : ys, mz = horiz ? -ys : yc;
      for (let k = 0; k < 3; k++) {
        const su = 0.45 + Math.random() * 0.35, sv = 0.4 + Math.random() * 0.4, u = (Math.random() - 0.5) * (along - su), v = (Math.random() - 0.5) * (h - sv), X = gp.x + mx * u, Y = gp.y + v, Z = gp.z + mz * u;
        const q = { x: X, y: Y, z: Z }, o = { kind: "glass", glassStyle: gStyle, at: q, dir: { x: dx, y: 0.06, z: dz }, power: pwr, maxPieces: 5, grit: gritMult * 1.3, speed: 2.5, optional: true };
        if (gp.yaw || gp.rx) { _shatP.set(X, Y, Z); _shatE.set(gp.rx || 0, gp.yaw || 0, 0, "YXZ"); _shatQ.setFromEuler(_shatE); _shatS.set(nu ? su : realT, sv, nu ? realT : su); _shatM.compose(_shatP, _shatQ, _shatS); CBZ.debris.shatter({ geometry: unitBox(), matrixWorld: _shatM, material: mat }, o); }
        else { const hx = nu ? su / 2 : realT / 2, hz = nu ? realT / 2 : su / 2; CBZ.debris.shatterBox({ minX: X - hx, maxX: X + hx, minY: Y - sv / 2, maxY: Y + sv / 2, minZ: Z - hz, maxZ: Z + hz }, mat, o); }
      }
      return;
    }
    if (gp.yaw || gp.rx) {
      _shatP.set(gp.x, gp.y, gp.z);
      _shatE.set(gp.rx || 0, gp.yaw || 0, 0, "YXZ");
      _shatQ.setFromEuler(_shatE);
      _shatS.set(w, h, d);
      _shatM.compose(_shatP, _shatQ, _shatS);
      CBZ.debris.shatter({ geometry: unitBox(), matrixWorld: _shatM, material: mat }, {
        kind: "glass", glassStyle: gStyle, at, dir: { x: dx, y: 0.06, z: dz },
        power: pwr, maxPieces: pieces, grit: gritMult, speed: 2.5, optional: wave, later: !wave,
      });
    } else {
      CBZ.debris.shatterBox({
        minX: gp.x - w * 0.5, maxX: gp.x + w * 0.5, minY: gp.y - h * 0.5, maxY: gp.y + h * 0.5,
        minZ: gp.z - d * 0.5, maxZ: gp.z + d * 0.5,
      }, mat, {
        kind: "glass", glassStyle: gStyle, at, dir: { x: dx, y: 0.06, z: dz },
        power: pwr, maxPieces: pieces, grit: gritMult, speed: 2.5, optional: wave, later: !wave,
      });
    }
  }
  // Glass is audible only when the player personally strikes/shoots a pane.
  // The physical shatter APIs are also called by NPC fire, crashes, tornadoes,
  // aircraft and explosions, so those callers must opt in explicitly instead
  // of making a global pane-state change sound like it happened beside you.
  // A small local rolloff makes a far pane disappear beneath the player's gun
  // report; beyond 55m it is intentionally inaudible.
  const PLAYER_GLASS_HEAR_DIST = 55;
  // gain scales the whole cue: 1 = a pane coming down, ~0.4 = a pane taking a
  // hit and holding (the melee crack stage).
  function playPlayerGlass(gp, gain) {
    if (!gp || !CBZ.sfx) return;
    gain = gain == null ? 1 : gain;
    const p = CBZ.player && CBZ.player.pos;
    let dist = null;
    if (p) dist = Math.hypot(gp.x - p.x, gp.y - (p.y || 0), gp.z - p.z);
    if (dist != null && dist >= PLAYER_GLASS_HEAR_DIST) return;
    const volume = (dist == null ? 1 : Math.max(0, 1 - Math.max(0, dist - 8) / (PLAYER_GLASS_HEAR_DIST - 8))) * gain;
    CBZ.sfx("glass", dist == null ? { volume: volume } : { dist: dist, volume: volume });
  }
  // burst every intact pane within r of (x,z) — called on car crashes etc.
  // (A blast used to also queue wall CARVES at the nearest windows, from the
  // days when a pane hung on a solid wall: the walls are built round their
  // openings now, so a burst pane already leaves a real hole. See openHole.)
  /* A WIDE SHATTER BREAKS OVER A FEW FRAMES. Every burst is a real fracture
     of the pane into shards (debris.js), and a big radius — a nuke's pressure
     receipts, a collapse's ground impact, a tornado — selects up to 51 panes,
     so 51 fractures used to run inside one frame. The first BURST_NOW break
     on the call (every small event is exactly as before); the rest queue and
     break within the next frames under a time budget, in the same order. */
  /* THE QUEUE HAD A FLOOR OF EIGHT A FRAME, AND A BLAST BROKE EIGHT IN ITS OWN.
     One pane's break is the pane hidden, its teeth, its room, and its
     fracture: 3.8 ms of fracture alone on the phone profile. So the first
     BURST_NOW of a blast were ~30 ms inside the explosion's frame (the
     larger part of what a bomb cost: measured 33 ms a blast), and the drain's
     test was "stop once EIGHT are done and the budget is spent", so every
     following frame broke at least eight more: 30 ms frames for as long as
     the queue lasted (the 61 ms buildings.js frames of a bombing run).
     Two changes, a flag each:
       GLASS_BURST_BUDGET  the drain stops when BURST_BUDGET_MS is spent,
                           with a floor of ONE pane a frame, not eight.
       BLAST_GLASS_PACE    an explosion (blastBuildings) breaks none in its
                           own frame: all its panes queue, nearest the camera
                           first, and break from the next frame on. The flash
                           is on screen first; a pressure wave is not instant.
     Small events are as they were: a car through a storefront, a shot, a
     melee break still break their first panes in the call.
     CBZ.cityGlassBurstWork counts; the drain's time is stage `glass.drain`. */
  if (CBZ.CONFIG.GLASS_BURST_BUDGET == null) CBZ.CONFIG.GLASS_BURST_BUDGET = true;
  if (CBZ.CONFIG.BLAST_GLASS_PACE == null) CBZ.CONFIG.BLAST_GLASS_PACE = true;
  const BURST_NOW = 8, BURST_BUDGET_MS = CBZ.isMobileDevice ? 2 : 5;
  const burstQ = [];
  let burstQi = 0;
  const burstWork = { queued: 0, drained: 0, frames: 0, maxFrameMs: 0, maxPending: 0 };
  CBZ.cityGlassBurstWork = burstWork;
  function drainBursts() {
    const t0 = performance.now();
    const floor = CBZ.CONFIG.GLASS_BURST_BUDGET !== false ? 1 : BURST_NOW;
    let k = 0;
    while (burstQi < burstQ.length) {
      const it = burstQ[burstQi]; burstQ[burstQi++] = null; k++;
      it.gp._burstQ = false;
      try { burstPane(it.gp, it.hit); } catch (e) {}
      if (k >= floor && performance.now() - t0 > BURST_BUDGET_MS) break;
    }
    if (burstQi >= burstQ.length) { burstQ.length = 0; burstQi = 0; }
    const ms = performance.now() - t0;
    burstWork.drained += k; burstWork.frames++;
    if (ms > burstWork.maxFrameMs) burstWork.maxFrameMs = +ms.toFixed(1);
    if (CBZ.impact && CBZ.impact.stage) CBZ.impact.stage("glass.drain", t0);
  }
  function dropBursts() { for (let i = burstQi; i < burstQ.length; i++) burstQ[i].gp._burstQ = false; burstQ.length = 0; burstQi = 0; }
  function queueBurst(gp, hit) {
    if (CBZ.cityGlassTell) CBZ.cityGlassTell(gp);
    gp._burstQ = true; burstQ.push({ gp: gp, hit: hit });
    burstWork.queued++;
    const pend = burstQ.length - burstQi;
    if (pend > burstWork.maxPending) burstWork.maxPending = pend;
  }
  /* (the so many nearest, kept in order as the list is read. Every pane inside the circle was a record of its own, sorted:
     a blast over a town has all its windows in it, for the sixty that break, and a nuclear one asks ring by ring) */
  const NEAREST = 140, _nearPane = new Array(NEAREST).fill(null), _nearD = new Float64Array(NEAREST);
  CBZ.cityShatter = function (x, z, r, opts) {
    opts = opts || {};
    const r2 = r * r; let n = 0, near = null;
    // an explosion's panes all wait for the next frames (see the note above)
    const paced = !!opts.blast && CBZ.CONFIG.BLAST_GLASS_PACE !== false && !!CBZ.game && CBZ.game.mode === "city" && CBZ.game.state === "playing";
    const cam = CBZ.camera ? CBZ.camera.position : null, wave = !!opts.blast, most = wave ? (CBZ.deviceClass === "phone" ? 60 : NEAREST) : 51;
    /* THE NEAREST ONES, WHICHEVER FLOOR. It took the first fifty of the city's list inside the circle: at a tower those were
       forty floors of one corner, and the windows beside the hole stood there whole. (opts.y: how high it went off. Toward the
       rim of its reach a pane holds here and there.) */
    for (let i = 0; i < cityGlass.length; i++) {
      const gp = cityGlass[i]; if (gp.shattered || gp._burstQ) continue;
      const dx = gp.x - x, dz = gp.z - z; let dd = dx * dx + dz * dz; if (dd > r2) continue;
      // (from the pane's nearest edge: a shop's glass is four metres wide, and by its middle it came after every window upstairs)
      if (wave && gp.hw > 0.9) { const d0 = Math.sqrt(dd), near = Math.max(0, d0 - gp.hw * 0.85); dd = near * near; }
      if (opts.y != null) { const dy = Math.max(0, Math.abs(gp.y - opts.y) - (wave ? gp.hh || 0 : 0)); dd += dy * dy; if (dd > r2) continue; }
      if (wave && dd > r2 * 0.45 && Math.random() < (Math.sqrt(dd / r2) - 0.67) * 2.2) continue;
      if (n === most && dd >= _nearD[n - 1]) continue;
      let k = n < most ? n++ : n - 1;
      for (; k > 0 && _nearD[k - 1] > dd; k--) { _nearD[k] = _nearD[k - 1]; _nearPane[k] = _nearPane[k - 1]; }
      _nearD[k] = dd; _nearPane[k] = gp;
    }
    if (n) near = _nearPane[0];
    // (its shards are made of those he sees best; the others go as splinters, and their teeth stay)
    let whole = CBZ.deviceClass === "phone" ? 7 : 18;
    for (let i = 0; i < n; i++) {
      const gp = _nearPane[i], d = Math.sqrt(_nearD[i]) || 1, fall = Math.max(0.35, 1.6 - d / Math.max(1, r)), ph = Math.hypot(gp.x - x, gp.z - z) || 1;
      const seen = cam ? (gp.x - cam.x) * (gp.x - cam.x) + (gp.z - cam.z) * (gp.z - cam.z) < 3600 : true;
      const hit = { x: gp.x, y: gp.y, z: gp.z, dx: (gp.x - x) / ph, dz: (gp.z - z) / ph, power: Math.min(2.2, fall * (opts.power || 1.2)), mass: i >= 4, wave: wave, bits: wave && !(seen && whole-- > 0) };
      if (!paced && i < BURST_NOW) burstPane(gp, hit); else queueBurst(gp, hit);
    }
    _nearPane.fill(null);
    if (n > 0 && opts.directPlayer && near) playPlayerGlass(near);
    // a hard impact (big radius shatter = a car ploughing a storefront) also
    // knocks a couple of concrete chunks off and leaves no scorch — just rubble.
    if (r >= 7 && near && CBZ.debris) CBZ.debris.chips(near.x, near.y, near.z, { kind: "glass", count: 10, power: 1 });
    return n;
  };
  /* A BODY BREAKS THE GLASS IT TOUCHES, AND ONLY THAT GLASS. cityShatter is
     a pressure wave: every pane within r in plan, every floor — right for a
     blast, wrong for a car, which used to set it off by passing within a
     couple of metres of a storefront and took the whole column of windows
     up the tower with it. A glass collider carries its pane (c.pane).
     cityBreakPane bursts exactly that one. */
  CBZ.cityBreakPane = function (gp, hit, opts) {
    if (!gp || gp.shattered || gp._burstQ) return false;
    burstPane(gp, hit || null);
    if (opts && opts.directPlayer) playPlayerGlass(gp);
    return true;
  };
  /* cityShatterBox: every intact pane a solid box overlaps — centre (cx,cz),
     yaw as rotation.y, half-width hw across and half-length hl along, y0..y1
     tall. The panes a crashing car's crushed front actually reaches,
     colliderless window panes included. Separating-axis test on the two
     footprints (the box's two axes and the pane's two), then the heights. */
  CBZ.cityShatterBox = function (cx, cz, yaw, hw, hl, y0, y1, opts) {
    opts = opts || {};
    if (!(isFinite(cx) && isFinite(cz) && hw > 0 && hl > 0)) return 0;
    const s = Math.sin(yaw || 0), c = Math.cos(yaw || 0);
    const aux = c, auz = -s, afx = s, afz = c;
    const reach = Math.sqrt(hw * hw + hl * hl);
    let n = 0, near = null, nearD = 1e9;
    for (let i = 0; i < cityGlass.length; i++) {
      const gp = cityGlass[i]; if (gp.shattered || gp._burstQ) continue;
      if (gp.y + gp.hh < y0 || gp.y - gp.hh > y1) continue;
      const dx = gp.x - cx, dz = gp.z - cz, lim = reach + gp.hw + gp.hd;
      if (dx > lim || dx < -lim || dz > lim || dz < -lim) continue;
      const yc = gp.yc != null ? gp.yc : 1, ys = gp.ys != null ? gp.ys : 0;
      const bux = yc, buz = -ys, bfx = ys, bfz = yc;
      let apart = false;
      for (let k = 0; k < 4 && !apart; k++) {
        const ax = k === 0 ? aux : k === 1 ? afx : k === 2 ? bux : bfx;
        const az = k === 0 ? auz : k === 1 ? afz : k === 2 ? buz : bfz;
        const ra = hw * Math.abs(aux * ax + auz * az) + hl * Math.abs(afx * ax + afz * az);
        const rb = gp.hw * Math.abs(bux * ax + buz * az) + gp.hd * Math.abs(bfx * ax + bfz * az);
        if (Math.abs(dx * ax + dz * az) > ra + rb) apart = true;
      }
      if (apart) continue;
      // strike point: where the box's centre line meets the pane, at the
      // middle of the overlap in height
      const t = Math.max(-gp.hw, Math.min(gp.hw, -(dx * bux + dz * buz)));
      const hy = (Math.max(y0, gp.y - gp.hh) + Math.min(y1, gp.y + gp.hh)) * 0.5;
      const hit = { x: gp.x + bux * t, y: hy, z: gp.z + buz * t,
        dx: opts.dx != null ? opts.dx : dx, dz: opts.dz != null ? opts.dz : dz,
        power: Math.min(2.2, opts.power || 1.2) };
      const hl2 = Math.hypot(hit.dx, hit.dz) || 1; hit.dx /= hl2; hit.dz /= hl2;
      if (n < BURST_NOW) burstPane(gp, hit);
      else queueBurst(gp, hit);
      const dd = dx * dx + dz * dz;
      if (dd < nearD) { nearD = dd; near = gp; }
      if (++n > 50) break;
    }
    if (n > 0 && opts.directPlayer && near) playPlayerGlass(near);
    return n;
  };
  // SHOOTING a window: ray-test (origin, dir) against every intact pane and burst
  // the NEAREST one the bullet actually passes through, within maxDist. Glass has
  // no collider in the gun's wall raycast, so the shot passes through it invisibly —
  // this is what makes the pane you fired through actually break. Returns the rec.
  let bestHX = 0, bestHY = 0, bestHZ = 0;   // impact point of the last ray-shatter
  // distance along the shot ray at which the last cityShatterRay broke a pane,
  // or -1 if it broke nothing. The shot caller can read this to suppress the
  // wall pock that the SOLID wall behind the glass would otherwise stamp on the
  // very frame the pane bursts (intact pane → wall registers the round, glass
  // breaks: a pock-behind-the-glass double hit). CITY-only consumer.
  CBZ.cityLastShatterDist = -1;
  // force=true (bullets) blows the pane out on the FIRST hit — a fired round
  // through a window should never read as "nothing happened". Default (melee)
  // keeps the two-stage crack-then-burst, so punching a window takes a couple
  // of swings.
  //
  // POINT-BLANK STABILITY: the old slab test used `t = tmin>0 ? tmin : 0`, so any
  // pane whose slab the MUZZLE sat inside collapsed to entry distance 0. With a
  // storefront's many adjacent panes that made every flush pane a 0-distance tie
  // — array order (not the aimed pane) won, so a point-blank shot could burst a
  // pane off to the side, the impact point snapped to the muzzle (outside the
  // pane), and a grazing/parallel muzzle-inside shot could pop a pane it never
  // actually crossed (flicker / wrong-pane break). Now: clip the ray to the
  // pane's slab, require a real FORWARD crossing (positive-length forward segment
  // ahead of the muzzle within range), select by true forward entry distance, and
  // take the impact point at the MIDPOINT of the segment inside the pane so the
  // decal/chip always lands in the glass — stable from touching distance to range.
  // opts.back — THE FIST INSIDE THE PANE. A shot starts at a muzzle held out in
  // front of you; a PUNCH starts at your own centre, and a body standing flush
  // against glass has its centre within a body-radius (0.38m) of the pane plane
  // — or straight past it, whenever the glass carries no collider and you simply
  // walked into it. A pane that is not strictly FORWARD of the origin was never
  // tested, so the swing sailed through and nothing broke: measured, a punch
  // landed at every standoff from 3.0m down to 0.0m and then failed at every
  // negative one. That is the owner's "you have to be a perfect distance away to
  // punch glass — too close and your punch registers thru it". `back` lets a
  // strike reach that far BEHIND its own origin, which is where the glass you
  // are pressed against actually is. Bounded to roughly a body radius so it can
  // never reach a different pane standing behind you, and it defaults to 0, so
  // every gun/blast caller keeps byte-identical behaviour.
  /* WHERE EVERY PANE IS, IN ONE ROW OF NUMBERS. The slab test below was asked of every
     pane in the city, and a pane is an object somewhere in memory: up to 2 ms a shot, for
     every shot anybody fires within 85 m of you (phone profile, 2026-12-22). Three numbers
     a pane (its middle and how far it reaches from it) say which ones the line comes near;
     only those are asked. Taken anew when panes were added, moved or taken away. */
  let glassAt = null, glassN = -1, glassLast = null, glassVer = 0, glassOf = -1;
  function glassRow() {
    const n = cityGlass.length, last = n ? cityGlass[n - 1] : null;
    if (glassN === n && glassLast === last && glassOf === glassVer) return glassAt;
    // (only more of them at the end: the ones before stay)
    let i0 = glassOf === glassVer && glassN > 0 && glassN < n && cityGlass[glassN - 1] === glassLast ? glassN : 0;
    if (!glassAt || glassAt.length < n * 3) { const a = new Float32Array(Math.ceil(n * 1.25) * 3 + 96); if (i0) a.set(glassAt.subarray(0, i0 * 3)); glassAt = a; }
    for (let i = i0; i < n; i++) { const gp = cityGlass[i]; glassAt[i * 3] = gp.x; glassAt[i * 3 + 1] = gp.z; glassAt[i * 3 + 2] = Math.hypot(gp.hw, gp.hd) + 0.05; }
    glassN = n; glassLast = last; glassOf = glassVer;
    return glassAt;
  }
  CBZ.cityShatterRay = function (ox, oy, oz, dx, dy, dz, maxDist, force, opts) {
    opts = opts || {};
    const nl = Math.hypot(dx, dy, dz) || 1; dx /= nl; dy /= nl; dz /= nl;
    const lim = maxDist != null ? maxDist : 1e9;
    const back = opts.back > 0 ? Math.min(opts.back, 0.75) : 0;
    CBZ.cityLastShatterDist = -1;
    // Collect all intact panes crossed by the ray so bullets break EVERY pane
    // they actually pass through (bus shelters, glass vestibules, showcases, etc.,
    // in order), while melee still strikes only the single nearest pane.
    if (opts.round) opts.round.stoppedAt = null;
    const hits = [];
    const GA = glassRow(), flat = dx * dx + dz * dz, steep = flat < 1e-6, fl = Math.sqrt(flat) || 1;
    for (let i = 0, j = 0, n = cityGlass.length; i < n; i++, j += 3) {
      const px = GA[j] - ox, pz = GA[j + 1] - oz, pr = GA[j + 2], pd2 = px * px + pz * pz;
      if (steep) { if (pd2 > pr * pr) continue; }
      else {
        const al = px * dx + pz * dz;                  // along the line on the ground (its own length times)
        if (pd2 - al * al / flat > pr * pr) continue;
        const tn = al / flat; if (tn < -back - pr / fl || tn > lim + pr / fl) continue;
      }
      const gp = cityGlass[i]; if (gp.shattered) continue;
      let tmin = -1e9, tmax = 1e9;                     // ray-vs-AABB / OBB slab test
      let rox, roy, roz, rdx, rdy, rdz;
      if (gp.yaw) {
        // Transform ray into pane's yawed local frame (Three.js +Y inverse rotation)
        const c = gp.yc != null ? gp.yc : Math.cos(gp.yaw);
        const s = gp.ys != null ? gp.ys : Math.sin(gp.yaw);
        const rx = ox - gp.x, rz = oz - gp.z;
        rox = rx * c - rz * s; roy = oy - gp.y; roz = rx * s + rz * c;
        rdx = dx * c - dz * s; rdy = dy;        rdz = dx * s + dz * c;
      } else {
        rox = ox - gp.x; roy = oy - gp.y; roz = oz - gp.z;
        rdx = dx;        rdy = dy;        rdz = dz;
      }
      if (Math.abs(rdx) < 1e-8) { if (Math.abs(rox) > gp.hw) continue; }
      else { let a = (-gp.hw - rox) / rdx, b = (gp.hw - rox) / rdx; if (a > b) { const s = a; a = b; b = s; } if (a > tmin) tmin = a; if (b < tmax) tmax = b; }
      if (Math.abs(rdy) < 1e-8) { if (Math.abs(roy) > gp.hh) continue; }
      else { let a = (-gp.hh - roy) / rdy, b = (gp.hh - roy) / rdy; if (a > b) { const s = a; a = b; b = s; } if (a > tmin) tmin = a; if (b < tmax) tmax = b; }
      if (Math.abs(rdz) < 1e-8) { if (Math.abs(roz) > gp.hd) continue; }
      else { let a = (-gp.hd - roz) / rdz, b = (gp.hd - roz) / rdz; if (a > b) { const s = a; a = b; b = s; } if (a > tmin) tmin = a; if (b < tmax) tmax = b; }
      if (tmax < tmin) continue;                        // ray misses the box entirely
      const tEnter = tmin > -back ? tmin : -back;       // clamp the origin-inside case to the reach-behind
      const tExit = tmax < lim ? tmax : lim;            // bounded by the round's reach
      if (tExit <= -back + 1e-5 || tExit <= tEnter) continue;
      if (tEnter > lim) continue;
      const tMid = (tEnter + tExit) * 0.5;
      hits.push({ gp, tEnter, tExit, hx: ox + dx * tMid, hy: oy + dy * tMid, hz: oz + dz * tMid });
    }
    if (!hits.length) return null;
    if (hits.length > 1) {
      hits.sort(function (a, b) {
        if (Math.abs(a.tEnter - b.tEnter) > 1e-4) return a.tEnter - b.tEnter;
        return a.tExit - b.tExit;
      });
    }
    const maxPanes = force ? (opts.round ? hits.length : Math.min(3, hits.length)) : 1;
    const first = hits[0];
    bestHX = first.hx; bestHY = first.hy; bestHZ = first.hz;
    CBZ.cityLastShatterDist = first.tEnter;
    // (only asked: the pane, how far, and which way its face looks)
    if (opts.dry) { const q = first.gp, c = q.yaw ? Math.cos(q.yaw) : 1, s = q.yaw ? Math.sin(q.yaw) : 0, z = q.hd <= q.hw; let nx = z ? s : c, nz = z ? c : -s; if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz; } return { pane: q, dist: first.tEnter, nx: nx, nz: nz }; }
    for (let hi = 0; hi < maxPanes; hi++) {
      const h = hits[hi], gp = h.gp;
      if (gp.shattered) continue;
      // Laminated security glass (e.g. bank teller partitions) absorbs early hits
      // with progressive spiderweb fractures + glass powder/sliver bursts before blowing out!
      if (gp.glassStyle === "laminated" && (gp.hp == null ? 1 : gp.hp) > 1 && !opts.blast) {
        gp.hp = (gp.hp || 3) - (force ? 1 : 0.5);
        if (gp.hp > 0) {
          crackPane(gp, h.hx, h.hy, h.hz, -dx, -dz, true);
          if (CBZ.debris && CBZ.debris.glassSpray) {
            CBZ.debris.glassSpray(h.hx, h.hy, h.hz, { style: "laminated", dir: { x: dx, y: dy, z: dz }, power: force ? 0.9 : 0.55, spread: 0.14 });
          } else {
            spawnGlassChip(h.hx, h.hy, h.hz, -dx, -dz);
          }
          if (opts.directPlayer && hi === 0) playPlayerGlass(gp, 0.55);
          if (opts.round) opts.round.stoppedAt = h.tEnter;
          break;                                        // laminated pane holds back further penetration until blown out
        }
      }
      if (force || gp.cracked || gp.col) {
        burstPane(gp, { x: h.hx, y: h.hy, z: h.hz, dx: dx, dz: dz, power: force ? 1.1 : 0.7 });
        if (opts.directPlayer && hi === 0) playPlayerGlass(gp);
      } else {
        crackPane(gp, h.hx, h.hy, h.hz, -dx, -dz, false);
        spawnGlassChip(h.hx, h.hy, h.hz, -dx, -dz);
        if (opts.directPlayer && hi === 0) playPlayerGlass(gp, 0.4);
      }
    }
    return first.gp;
  };
  // crisp glass splinters + micro-glints spit off the impact point on a stage-1 crack
  function spawnGlassChip(x, y, z, dx, dz) {
    if (CBZ.debris) {
      CBZ.debris.chips(x, y, z, { kind: "glass", count: 5 + ((Math.random() * 4) | 0), dir: { x: dx || 0, y: 0.16, z: dz || 0 }, power: 0.55, size: 0.032, spread: 0.16, dust: false });
    }
  }
  // Decals and surface marks should avoid the actual missing pane. A
  // nearby wall, jamb or rail remains solid. The shell cuts its openings
  // before emitting the walls, so extending the pane through the wall's
  // whole depth would also erase unrelated objects inside the room.
  CBZ.cityShotHole = function (px, py, pz, nx, nz) {
    if (!shatteredPanes || (!nx && !nz)) return false;
    for (let i = 0; i < shatteredList.length; i++) {
      const gp = shatteredList[i];
      if (!gp.shattered || Math.abs(py - gp.y) > gp.hh + 0.005) continue;
      const c = gp.yc, s = gp.ys;
      const dx = px - gp.x, dz = pz - gp.z;
      const ax = Math.abs(nx*c - nz*s), az = Math.abs(nx*s + nz*c);
      if (ax >= az ? gp.hw > gp.hd : gp.hd > gp.hw) continue;
      if (Math.abs(dx*c - dz*s) <= gp.hw + 0.005 && Math.abs(dx*s + dz*c) <= gp.hd + 0.005) return true;
    }
    return false;
  };
  // re-glaze the whole city for a new game (restore panes + their colliders)
  // internal export for city/demolition.js: per-pane show/hide against the
  // instanced pools (demolition hides a whole building's panes on collapse and
  // re-seats them on rebuild — same primitive burstPane/cityGlassReset use).
  CBZ._paneShow = paneShow;
  CBZ.cityGlassReset = function () {
    shatteredPanes = 0; shatteredList.length = 0;
    dropBursts();
    /* CBZ.CONFIG.DEMO_FAST_PURGE (declared in city/demolition.js, which loads
       after this file — so it is read here at CALL time, never at parse time,
       and an absent demolition.js simply leaves it undefined => legacy path).
       The re-seat test below was `CBZ.colliders.indexOf(gp.col) === -1`: a full
       scan of the city's 123,332-entry collider array PER PANE, across 37,540
       panes. Normally only a handful of panes are broken so the loop is cheap —
       but after a city-wide nuke EVERY pane is shattered and the reset pays all
       37,540 scans in one frame: measured 553 ms, on the reset that is supposed
       to hand the player a clean city. One membership Set, built once, makes it
       O(colliders + panes). Same cure as the removal direction (city/
       demolition.js's destroy() and city/structural.js's purge()). */
    const have = CBZ.CONFIG.DEMO_FAST_PURGE ? new Set(CBZ.colliders) : null;
    for (const gp of cityGlass) {
      if (gp.shattered) {
        gp.shattered = false;
        if (gp.teethIds || (gp.win && (gp.win.room || gp.win.fit))) dropHole(gp);
        if (gp.win) gp.win.entry = null;
        if (gp.mesh) gp.mesh.visible = true;
        else paneShow(gp, true);       // pooled pane: restore (honours night state)
        // (a pane whose storey is parked on a phone comes back with it: DOWNTOWN STREAMS)
        if (gp.col && !parkedCols.has(gp.col)) {
          if (have) { if (!have.has(gp.col)) { CBZ.colliders.push(gp.col); have.add(gp.col); } }
          else if (CBZ.colliders.indexOf(gp.col) === -1) CBZ.colliders.push(gp.col);
        }
      }
      // (written only where it differs: writing what a pane already says gave every pane two fields and a second store for them)
      if (gp.cracked) gp.cracked = false;
      if (gp.maxHp != null && gp.hp !== gp.maxHp) gp.hp = gp.maxHp;
    }
    crackedPanes.length = 0;   // a re-glazed city holds no half-broken panes
    // every broken window's painted room comes back, every dark room goes,
    // and the teeth pool starts empty
    if (CBZ.cityInteriorMend) CBZ.cityInteriorMend();
    if (teethPools) {
      for (let k = 0; k < teethPools.length; k++) {
        teethPools[k].im.count = 0; teethPools[k].next = 0;
        teethPools[k].im.instanceMatrix.needsUpdate = true;
      }
    }
    winOpenings.length = 0;
    for (const cq of crackQuads) { CBZ.scene.remove(cq.mesh); if (cq.mesh.material && !cq.mesh.material._shared) cq.mesh.material.dispose(); cq.mesh.geometry.dispose(); }
    crackQuads.length = 0;
    CBZ.cityDamageReset && CBZ.cityDamageReset();
    // demolition FIRST (it clears the door demolished flags + re-registers a
    // rebuilt building's colliders), THEN doors reset can re-seat every leaf.
    if (CBZ.cityDemolition && CBZ.cityDemolition.reset) try { CBZ.cityDemolition.reset(); } catch (e) {}
    CBZ.cityDoorsReset && CBZ.cityDoorsReset();
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  };
  // register an EXTERNAL pane (the jewelry display cases — city/jewelry.js) in
  // the shared city-glass list, so bullets (cityShatterRay), blasts/crashes
  // (cityShatter) and the new-run re-glaze (cityGlassReset) all treat it as the
  // SAME real glass as every storefront — zero special-case shatter code
  // downstream. Returns the live pane record (rec.shattered = "is it broken",
  // rec.mesh = the pane) so the owner can watch it break and re-glaze on restock.
  CBZ.cityRegisterGlass = function (group, lx, ly, lz, pw, ph, pd, ox, oz, o) {
    const list = [];
    o = o || {};
    o.external = true;   // owners watch rec.mesh, so external panes stay individual meshes
    addCityGlass(group, lx, ly, lz, pw, ph, pd, ox || 0, oz || 0, o, list);
    return list[0] || null;
  };
  /* LETTING PANES GO. A shop that is built when you come near it and freed
     when you leave (a town's gun shop, pawnbroker and jeweller: their case
     glass is registered above) hands its panes back here: out of the city's
     list and every list that holds a cracked, broken or bursting one, its
     collider out of the world, its crack decal, bullet holes and hole gone.
     The owner takes its meshes out with its own group. Returns how many of
     the city's panes went. */
  CBZ.cityGlassRelease = function (recs) {
    if (!recs || !recs.length) return 0;
    const dead = new Set();
    for (let i = 0; i < recs.length; i++) if (recs[i] && !recs[i].released) dead.add(recs[i]);
    if (!dead.size) return 0;
    const drop = function (list) {
      let k = 0;
      for (let i = 0; i < list.length; i++) if (!dead.has(list[i])) list[k++] = list[i];
      const n = list.length - k; list.length = k; return n;
    };
    const n = drop(cityGlass); glassVer++;
    drop(crackedPanes);
    shatteredPanes = Math.max(0, shatteredPanes - drop(shatteredList));
    for (let i = burstQ.length - 1; i >= burstQi; i--) if (dead.has(burstQ[i].gp)) burstQ.splice(i, 1);
    for (let i = crackQuads.length - 1; i >= 0; i--) {
      if (!dead.has(crackQuads[i].gp)) continue;
      CBZ.scene.remove(crackQuads[i].mesh);
      if (crackQuads[i].mesh.geometry) crackQuads[i].mesh.geometry.dispose();
      crackQuads.splice(i, 1);
    }
    if (pendingGlass.length) pendingGlass = pendingGlass.filter(function (r) { return !dead.has(r); });
    let cols = false;
    dead.forEach(function (gp) {
      paneOwners.delete(gp);
      if (gp.teethIds || (gp.win && (gp.win.room || gp.win.fit))) dropHole(gp);
      if (gp.win && gp.win.entry) { const k = winOpenings.indexOf(gp.win.entry); if (k >= 0) winOpenings.splice(k, 1); gp.win.entry = null; }
      // (colliderRemove keeps the broadphase grid in step; a bare splice needs a rebuild)
      if (gp.col) { if (CBZ.colliderRemove) CBZ.colliderRemove(gp.col); else { const k = CBZ.colliders.indexOf(gp.col); if (k >= 0) { CBZ.colliders.splice(k, 1); cols = true; } } gp.col = null; }
      if (gp.pool) paneShow(gp, false);
      if (CBZ.bulletHolesClearInBox) {
        const yc = gp.yc != null ? Math.abs(gp.yc) : 1, ys = gp.ys != null ? Math.abs(gp.ys) : 0;
        const ex = yc * gp.hw + ys * gp.hd + 0.14, ez = ys * gp.hw + yc * gp.hd + 0.14;
        CBZ.bulletHolesClearInBox(gp.x - ex, gp.x + ex, gp.y - gp.hh - 0.14, gp.y + gp.hh + 0.14, gp.z - ez, gp.z + ez);
      }
      gp.released = true; gp.mesh = null; gp.proxy = null;
    });
    if (cols && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return n;
  };
  // =========================================================================
  //  ONE UNIFIED BREAKABLE GLASS SYSTEM — CBZ.addBreakableGlass(group, spec)
  //  Executive-mode low-iron architectural glass that shatters cleanly on
  //  bullets, melee, cars, and explosions — anywhere in the world (airports,
  //  terminals, control towers, marina, fuel stations, bus shelters, lobbies,
  //  casinos, shops, houses). Automatically subdivides wide/tall walls into
  //  real individual panes and supports arbitrary yaw rotations!
  // =========================================================================
  // Local-space instanced glass pools for CBZ.addBreakableGlass().
  // Previously every 2.4 m breakable pane across airport terminals (500),
  // hangars (131), jet bridges (92), fire stations, govcomplex, marina,
  // casinos, escalators & exec offices created an individual THREE.Mesh
  // (~1,400 extra draw calls every frame). Pooling per (group, material) —
  // and per 320 m sector when parented to a world root — collapses all of
  // those into ~25 frustum-culled InstancedMeshes with identical shatter,
  // crack, teeth, re-glaze and collider behaviour.
  function breakableGlassPoolFor(group, mat, worldSector, needExtra) {
    const ud = group.userData || (group.userData = {});
    const map = ud._cbzBreakGlassPools || (ud._cbzBreakGlassPools = Object.create(null));
    const key = (worldSector ? worldSector + "|" : "") + (mat.uuid || "m");
    let P = map[key];
    if (!P) {
      let cap = 16;
      while (cap < needExtra) cap <<= 1;
      const geo = unitBox().clone();
      const im = new THREE.InstancedMesh(geo, mat, cap);
      im._cbzCellSphere = im.boundingSphere = new THREE.Sphere();
      im.count = 0;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = false; im.receiveShadow = false; im.renderOrder = 1;
      im.frustumCulled = true;
      im.name = "breakable-glass";
      im.userData.breakableGlassPool = true;
      group.add(im);
      P = map[key] = { im: im, recs: [], cap: cap, minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9, minZ: 1e9, maxZ: -1e9, maxS: 0 };
    } else if (P.recs.length + needExtra > P.cap) {
      let newCap = P.cap;
      while (newCap < P.recs.length + needExtra) newCap <<= 1;
      const oldIm = P.im;
      const newIm = new THREE.InstancedMesh(oldIm.geometry, mat, newCap);
      newIm._cbzCellSphere = newIm.boundingSphere = oldIm.boundingSphere.clone();
      newIm.instanceMatrix.array.set(oldIm.instanceMatrix.array.subarray(0, P.recs.length * 16));
      newIm.count = P.recs.length;
      newIm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      newIm.instanceMatrix.needsUpdate = true;
      newIm.castShadow = false; newIm.receiveShadow = false; newIm.renderOrder = 1;
      newIm.frustumCulled = true;
      newIm.name = "breakable-glass";
      newIm.userData.breakableGlassPool = true;
      for (let i = 0; i < P.recs.length; i++) P.recs[i].pool = newIm;
      if (oldIm.parent) oldIm.parent.remove(oldIm);
      // A queued stream job can reattach a retired batch after this removal.
      // Retire its instances and keep the shared geometry valid for traversal.
      oldIm.visible = false;
      oldIm.count = 0;
      if (oldIm.dispose) { try { oldIm.dispose(); } catch (e) {} }
      group.add(newIm);
      P.im = newIm;
      P.cap = newCap;
    }
    return P;
  }
  function addPooledBreakablePane(group, lx, ly, lz, pw, ph, pd, o, worldSector, needExtra) {
    const wx = o.wx != null ? o.wx : lx;
    const wy = o.wy != null ? o.wy : ly;
    const wz = o.wz != null ? o.wz : lz;
    const yaw = o.yaw || 0;
    const mat = o.mat || (o.view && CBZ.cityViewGlassMat ? CBZ.cityViewGlassMat() : glassMat());
    const P = breakableGlassPoolFor(group, mat, worldSector, needExtra || 1);
    const idx = P.recs.length;
    _pPos.set(lx, ly, lz);
    _pScl.set(pw, ph, pd);
    if (o.localYaw || o.localRx) {
      _pEul.set(o.localRx || 0, o.localYaw || 0, 0, "YXZ");
      _pQ.setFromEuler(_pEul);
      _pM.compose(_pPos, _pQ, _pScl);
      _pQ.identity();
    } else {
      _pM.compose(_pPos, _pQ, _pScl);
    }
    P.im.setMatrixAt(idx, _pM);
    P.im.count = idx + 1;
    P.im.instanceMatrix.needsUpdate = true;
    const hs = Math.hypot(pw, ph, pd) * 0.5;
    if (lx < P.minX) P.minX = lx; if (lx > P.maxX) P.maxX = lx;
    if (ly < P.minY) P.minY = ly; if (ly > P.maxY) P.maxY = ly;
    if (lz < P.minZ) P.minZ = lz; if (lz > P.maxZ) P.maxZ = lz;
    if (hs > P.maxS) P.maxS = hs;
    const bs = P.im.boundingSphere;
    bs.center.set((P.minX + P.maxX) * 0.5, (P.minY + P.maxY) * 0.5, (P.minZ + P.maxZ) * 0.5);
    bs.radius = Math.hypot(P.maxX - P.minX, P.maxY - P.minY, P.maxZ - P.minZ) * 0.5 + P.maxS + 0.5;

    // (a Pane like every other: what says the same as on the class is not written again)
    const rec = new Pane(wx, wy, wz, pw / 2, ph / 2, pd / 2);
    rec.pool = P.im; rec.inst = idx; rec._grp = group; rec._localM = false;
    if (o.view) rec.kind = "view";
    if (o.role) rec.frontageRole = o.role;
    const style = o.laminated ? "laminated" : (o.tempered || o.view ? "tempered" : "plate");
    if (style !== "plate") rec.glassStyle = style;
    if (o.laminated) rec.hp = rec.maxHp = 3;
    if (yaw) { rec.yaw = yaw; rec.yc = Math.cos(yaw); rec.ys = Math.sin(yaw); }
    if (o.localRx) rec.rx = o.localRx;
    if (o.solid) {
      const m = glassRefOf(group);
      rec.proxy = m;
      let c;
      if (yaw && CBZ.orientedCollider) {
        c = CBZ.orientedCollider(wx, wz, Math.max(0.04, pw / 2), Math.max(0.04, pd / 2), yaw, wy - ph / 2, wy + ph / 2);
        c.ref = m; c.isGlass = true;
      } else {
        const ex = yaw ? (Math.abs(rec.yc) * pw + Math.abs(rec.ys) * pd) * 0.5 : pw / 2;
        const ez = yaw ? (Math.abs(rec.ys) * pw + Math.abs(rec.yc) * pd) * 0.5 : pd / 2;
        c = { minX: wx - ex, maxX: wx + ex, minZ: wz - ez, maxZ: wz + ez, ref: m, isGlass: true, y0: wy - ph / 2, y1: wy + ph / 2 };
      }
      if (CBZ.colliderAdd) CBZ.colliderAdd(c);
      else { CBZ.colliders.push(c); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
      rec.col = c; c.pane = rec;
    }
    P.recs.push(rec);
    cityGlass.push(rec);
    return rec;
  }

  CBZ.addBreakableGlass = function (group, spec) {
    if (!group || !spec) return [];
    const w = Math.max(0.03, +spec.w || 0.04);
    const h = Math.max(0.05, +spec.h || 1.0);
    const d = Math.max(0.03, +spec.d || 0.04);
    const lx0 = +spec.x || 0, ly0 = +spec.y || 0, lz0 = +spec.z || 0;
    const ox = spec.world ? 0 : (+spec.ox || 0);
    const oy = spec.world ? 0 : (+spec.oy || 0);
    const oz = spec.world ? 0 : (+spec.oz || 0);
    const yaw = +spec.yaw || 0;
    const localYaw = spec.localYaw != null ? +spec.localYaw : (spec.world ? yaw : 0);
    const maxW = spec.maxBayW != null ? +spec.maxBayW : 2.6;
    const maxH = spec.maxBayH != null ? +spec.maxBayH : 3.2;
    const nx = (w > d && maxW > 0 && w > maxW * 1.15) ? Math.max(1, Math.round(w / maxW)) : 1;
    const nz = (d >= w && maxW > 0 && d > maxW * 1.15) ? Math.max(1, Math.round(d / maxW)) : 1;
    const ny = (maxH > 0 && h > maxH * 1.15) ? Math.max(1, Math.round(h / maxH)) : 1;
    const pw = w / nx, ph = h / ny, pd = d / nz;
    const gap = (nx > 1 || nz > 1 || ny > 1) ? 0.014 : 0;
    const cy = yaw ? Math.cos(yaw) : 1, sy = yaw ? Math.sin(yaw) : 0;
    const lcy = localYaw ? Math.cos(localYaw) : 1, lsy = localYaw ? Math.sin(localYaw) : 0;
    const out = [];
    const viewStyle = spec.view !== false;
    const usePool = !spec.individual && !spec.mat && !!THREE.InstancedMesh;
    const totalNew = nx * nz * ny;
    for (let ix = 0; ix < nx; ix++) {
      const dx = (ix + 0.5) * pw - w * 0.5;
      for (let iz = 0; iz < nz; iz++) {
        const dz = (iz + 0.5) * pd - d * 0.5;
        for (let iy = 0; iy < ny; iy++) {
          const dy = (iy + 0.5) * ph - h * 0.5;
          // Local placement inside `group`
          const px = lx0 + dx * lcy + dz * lsy;
          const py = ly0 + dy;
          const pz = lz0 - dx * lsy + dz * lcy;
          // World placement for cityShatterRay / cityShatter / collider
          let wx, wy, wz;
          if (spec.world) {
            wx = px; wy = py; wz = pz;
          } else if (spec.worldPt) {
            const p = spec.worldPt(px, pz);
            wx = p[0]; wy = oy + py; wz = p[1];
          } else if (yaw && !spec.localYaw) {
            wx = ox + px * cy + pz * sy;
            wy = oy + py;
            wz = oz - px * sy + pz * cy;
          } else {
            wx = ox + px; wy = oy + py; wz = oz + pz;
          }
          const bw = Math.max(0.03, pw - (nx > 1 ? gap : 0));
          const bh = Math.max(0.05, ph - (ny > 1 ? gap : 0));
          const bd = Math.max(0.03, pd - (nz > 1 ? gap : 0));
          const opts = {
            wx: wx, wy: wy, wz: wz, yaw: yaw, localYaw: localYaw, localRx: spec.localRx || 0,
            solid: spec.solid !== false, view: viewStyle, mat: spec.mat || null,
            role: spec.role || "", tempered: !!spec.tempered, laminated: !!spec.laminated,
          };
          const rec = usePool
            ? addPooledBreakablePane(group, px, py, pz, bw, bh, bd, opts, spec.world ? sectorKey({ x: wx, z: wz }) : "", totalNew)
            : CBZ.cityRegisterGlass(group, px, py, pz, bw, bh, bd, 0, 0, opts);
          if (rec) out.push(rec);
        }
      }
    }
    return out;
  };
  // Rotate/translate cityGlass records built before `turnAll` (house_metro.js diagonal houses)
  CBZ.cityTransformGlass = function (fromIdx, X) {
    if (!X || !X.pt) return;
    glassVer++;
    const r = X.r || 0;
    for (let i = Math.max(0, fromIdx | 0); i < cityGlass.length; i++) {
      const gp = cityGlass[i];
      if (!gp || gp._hmX) continue;
      gp._hmX = true;
      const p = X.pt(gp.x, gp.z);
      gp.x = p[0]; gp.z = p[1];
      gp.yaw = (gp.yaw || 0) + r;
      gp.yc = Math.cos(gp.yaw); gp.ys = Math.sin(gp.yaw);
    }
  };
  // (the crack decals and the cracked state have no clock any more: a crack
  // goes when its pane bursts, when the pool recycles the furthest one, or
  // when the city re-glazes — see markCracked)

  // ---- VERTEX FACE SHADING (fake AO) ---------------------------------------
  // One-time colour attribute on a box: top face full-bright, ±X/±Z faces
  // stepped down, bottom face + the ground ring of wall verts darkest. It
  // multiplies material.color (vertexColors:true), so every flat box
  // de-flattens for ZERO runtime cost. Only applied to meshes the batcher
  // SPARES (collider/LOS refs keep their identity) — core/batch.js drops
  // every attribute but position/normal/uv when it merges, so a shaded mesh
  // that got merged would render black.
  function shadeGeo(geo, groundRing) {
    const pos = geo.attributes.position, nrm = geo.attributes.normal, n = pos.count;
    let minY = 1e9;
    for (let i = 0; i < n; i++) { const y = pos.getY(i); if (y < minY) minY = y; }
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const ny = nrm.getY(i);
      let f;
      if (ny > 0.5) f = 1.0;
      else if (ny < -0.5) f = 0.55;
      else {
        f = Math.abs(nrm.getX(i)) > 0.5 ? 0.86 : 0.78;
        if (groundRing && pos.getY(i) <= minY + 0.01) f = 0.55;   // grounded walls darken at the street line
      }
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = f;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return geo;
  }
  // ---- SHARED lbox RESOURCES (2026-08-03 slow-boot wave) -------------------
  // lbox built a FRESH BoxGeometry + Lambert material for every box, and once
  // interiors started building mid-play that measured ~960 new materials in
  // 20s (heap churn, GC pressure, and a program-cache-key string computed per
  // material on its first rendered frame). Plain boxes now share unit-cube
  // geometry — dimensions live in mesh.scale; batch.js clones/toNonIndexed()s
  // before baking matrixWorld, so merged output is byte-identical — and
  // cmat()-cached materials. shadeGeo's colours depend only on normals plus
  // the ground-ring flag, never on box dimensions, so los boxes share one of
  // two pre-shaded unit cubes. Emissive boxes keep FRESH materials: the sign
  // glow pulse (interior_programs.js) mutates emissiveIntensity per mesh and
  // a shared material would bleed the pulse across every same-colour box.
  let _lboxGeoLos = null, _lboxGeoLosGround = null;
  function unitBoxGeo(los, ground) {
    if (!los) { const g = unitBox(); g._shared = true; return g; }
    const make = (shadeGround) => {
      const g = new THREE.BoxGeometry(1, 1, 1);
      shadeGeo(g, shadeGround);
      g._shared = true;
      return g;
    };
    if (ground) return _lboxGeoLosGround || (_lboxGeoLosGround = make(true));
    return _lboxGeoLos || (_lboxGeoLos = make(false));
  }
  // ONE MATERIAL PER LIGHT RECIPE. Every emissive lbox (ceiling strips, shop
  // panels, chandelier drops, beacons) used to mint its own material, so
  // city/localinst.js — which pools repeated statics by geometry + material —
  // could never pool a single fixture: each was its own draw. Equal recipes
  // now share one material, so a tile's identical fixtures instance into one
  // draw. It is deliberately NOT tagged _shared: the dusk flip (city/view.js)
  // and the interior light ramp (interior_programs.js STRIPS) still find and
  // drive it, and every light of one recipe carries the same authored
  // intensity, so they already moved in lockstep.
  const _emisMats = new Map();
  function emisMat(col, em, ei, los) {
    const k = col + "|" + em + "|" + ei + (los ? "|l" : "");
    let m = _emisMats.get(k);
    if (!m) {
      m = mat(col, { emissive: em, ei: ei });
      if (los) m.vertexColors = true;
      if (CBZ.fitoutLamp) CBZ.fitoutLamp(m);        // out when the building it hangs in has no light on (city/fitout.js)
      _emisMats.set(k, m);
    }
    return m;
  }
  const _vcMats = new Map();
  function vcMat(col, kind) {
    if (kind && CBZ.wallSkin) return CBZ.wallSkin.mat(col, kind, true);
    let m = _vcMats.get(col);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color: col, vertexColors: true });
      m._shared = true;
      _vcMats.set(col, m);
    }
    return m;
  }

  /* A LAMP AT A DOOR IS OUT BY DAY. The lantern beside every door, the two lights under a
     canopy, a porch's own, the flood over a roller door: one glow at noon and at midnight. They
     go by the same number as every lamp in the street (CBZ.litAmount: dusk, dawn, a power cut). */
  const _doorLamps = new Map();
  let _doorLit = 0;
  function doorLampMat(col, ei) {
    const k = col + "|" + ei;
    let m = _doorLamps.get(k);
    if (!m) {
      m = mat(col, { emissive: col, ei: ei });
      if (CBZ.fitoutLamp) CBZ.fitoutLamp(m);
      m._shared = true;      // (city/view.js turns up what glows at dusk: this one is turned here)
      m._cbzLampEi = ei; m.emissiveIntensity = ei * (0.03 + 0.97 * _doorLit);
      _doorLamps.set(k, m);
    }
    return m;
  }
  function doorLamps(lit) {
    const n = Math.max(0, Math.min(1, lit));
    if (n === _doorLit || (n > 0 && n < 1 && Math.abs(n - _doorLit) < 0.02)) return;
    _doorLit = n;
    _doorLamps.forEach(function (m) { m.emissiveIntensity = m._cbzLampEi * (0.03 + 0.97 * n); });
  }

  // a darkened wall-colour variant (plinths/cornices/pilasters) — derived from
  // the shared palettes so trim colours bucket together for the batcher.
  function shadeHex(hex, f) {
    const r = Math.min(255, (((hex >> 16) & 255) * f) | 0);
    const g = Math.min(255, (((hex >> 8) & 255) * f) | 0);
    const b = Math.min(255, ((hex & 255) * f) | 0);
    return (r << 16) | (g << 8) | b;
  }

  /* ---- THE SHELL COLOUR GRADE (BLD_COLOR_GRADE) ---------------------------
     Every colour a grammar or this file writes (brick 0x8a3b26, limestone
     0xcfc6b0, the street's wall tints) is an sRGB DISPLAY colour, the swatch
     an architect would hold up. It went to the lights as if it were LINEAR
     reflectance, then out through sRGB encoding and ACES, so the shell read
     about twice as bright as its swatch: Eastgate's red brick came out salmon
     (~210,120,80), Westend's limestone and every cream trim landed at the
     sky's own white, and a street of brick, stone and concrete read as one
     pale wash (shots/buildings/*-before). city/metro_fabric.js found the
     same thing on the far city and decodes there; the shells never did, so
     near and far disagreed as well.

     The fix is at the paint, once: decode the swatch (the sRGB curve, the
     polynomial metro_fabric uses) and ease it 30% toward its own grey (the
     grade adds saturation and ACES pushes reds to orange), as
     metro_fabric's MF_MAIN does; b.wallColor carries the graded paint, so a
     shell and its MF_RAW far copy are one colour.
     Applied where a shell's paint becomes a material: the merged trim
     (flushDeco), the structural boxes (lbox), the round primitives, the
     window-trim instances and the debris skin. Pure function of the hex and
     cached, so trim still buckets by colour for the batcher. */
  const _gradeCache = new Map();
  function gradeHex(hex) {
    if (typeof hex !== "number" || !(CBZ.CONFIG ? CBZ.CONFIG.BLD_COLOR_GRADE !== false : true)) return hex;
    hex = hex >>> 0;
    let g = _gradeCache.get(hex);
    if (g != null) return g;
    // 18% of the swatch is kept under the decode: a fully decoded slate or
    // iron (0x2c3036 -> 6,7,8) went to pure black under the city's lights,
    // and real dark paint and slate still show their colour in the sun
    const dec = function (c) { return 0.82 * c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878) + 0.18 * c; };
    const r = dec(((hex >> 16) & 255) / 255), gg = dec(((hex >> 8) & 255) / 255), b = dec((hex & 255) / 255);
    const L = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    const out = function (c) { return Math.max(0, Math.min(255, Math.round((L + (c - L) * 0.7) * 255))); };
    g = (out(r) << 16) | (out(gg) << 8) | out(b);
    _gradeCache.set(hex, g);
    return g;
  }
  CBZ.cityGradeHex = gradeHex;

  /* ---- THE SKIN: what each wall of a building LOOKS like ------------------
     The shell walls (lbox, the colliders, the carve targets, b.losMeshes) are
     painted in the shell's base tint. On a facade-kit building nobody sees
     that tint: the grammar lays its brick piers / ashlar / stucco over every
     face as dbox trim, and core/batch.js then merges that trim away into
     city-wide buckets. So everything that broke a wall used to break the
     SHELL and threw pieces in a colour that was never on screen (the pink
     brick debris). makeBuilding records, while the kit paints, the skin
     colour of each face (area-weighted, the dark glazing/iron left out) and
     what the grammar says it is made of; CBZ.citySkin hands any breaker a
     shared skin material for the face a point is on (CBZ.debris.skinMat: a
     flat colour for a falling shell, a coursed textured sibling for pieces).
     Faces: 0 = -z, 1 = +z, 2 = -x, 3 = +x (the veneerBand convention). */
  function skinLum(c) { return (((c >> 16) & 255) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114) / 255; }
  function skinNote(acc, W, D, x, y, z, bw, bh, bd, col) {
    if (!(bh > 0.3) || typeof col !== "number" || !isFinite(col)) return;
    const hw = W / 2, hd = D / 2;
    const x0 = x - bw / 2, x1 = x + bw / 2, z0 = z - bd / 2, z1 = z + bd / 2;
    const add = (f, a) => { const m = acc[f]; m.set(col, (m.get(col) || 0) + a); };
    // on a face = reaches the wall plane from outside, stands no more than a
    // couple of metres proud, and does not run back into the building
    if (bw > 0.3) {
      if (z0 < -hd + 0.05 && z0 > -hd - 2.5 && z1 < -hd + 1.2) add(0, bw * bh);
      if (z1 > hd - 0.05 && z1 < hd + 2.5 && z0 > hd - 1.2) add(1, bw * bh);
    }
    if (bd > 0.3) {
      if (x0 < -hw + 0.05 && x0 > -hw - 2.5 && x1 < -hw + 1.2) add(2, bd * bh);
      if (x1 > hw - 0.05 && x1 < hw + 2.5 && x0 > hw - 1.2) add(3, bd * bh);
    }
  }
  // per face: the dominant opaque skin colour, or null where the kit left the
  // shell showing (under 30% of the face clad) — the shell IS the skin there
  function skinPick(acc, W, D, H) {
    const faces = [null, null, null, null], all = new Map();
    for (let f = 0; f < 4; f++) {
      const area = (f < 2 ? W : D) * H;
      let clad = 0, best = null, bestA = 0;
      acc[f].forEach(function (a, col) {
        if (skinLum(col) < 0.1) return;              // glazing, iron, voids
        clad += a;
        if (a > bestA) { bestA = a; best = col; }
      });
      if (best != null && clad >= area * 0.3) {
        faces[f] = best;
        all.set(best, (all.get(best) || 0) + bestA);
      }
    }
    let hex = null, top = 0;
    all.forEach(function (a, col) { if (a > top) { top = a; hex = col; } });
    return hex == null ? null : { faces, hex };
  }
  // what a front comes to from far off: everything that clads it, by its area (graded, as it is painted), the bare shell between
  function skinMean(acc, W, D, H, wallHex) {
    let r = 0, g = 0, b = 0, A = 0;
    const put = function (hex, a) { r += ((hex >> 16) & 255) * a; g += ((hex >> 8) & 255) * a; b += (hex & 255) * a; A += a; };
    for (let f = 0; f < 4; f++) {
      const area = (f < 2 ? W : D) * H; let clad = 0;
      acc[f].forEach(function (a, col) { if (FO_glass(col)) return; clad += a; put(gradeHex(col), a); });
      if (clad < area * 0.6) put(wallHex, area * 0.6 - clad);
    }
    return A > 0 ? (Math.round(r / A) << 16) | (Math.round(g / A) << 8) | Math.round(b / A) : wallHex;
  }
  function FO_glass(c) { const FO = CBZ.facadeOpenings; return !!(FO && FO.isGlassHex && FO.isGlassHex(c)); }
  const SKIN_OF_STRUCTURE = {
    brick: ["brick", "brick"], masonry: ["brick", "brick"], stone: ["ashlar", "rock"],
    adobe: [null, "dirt"], timber: [null, "wood"],
  };
  /* WHAT EACH BOX OF A FRONT IS MADE OF (core/wallskin.js draws it: bond, courses, joints, weather). A grammar says it in two
     words, skin: { field, trim } beside its structure: the field is the wall between the windows, the trim what is laid on it.
     Which of the two a box is goes by its colour (the field's own, in any shade), what is dark or gilt is metal, and which way
     its joints run by its shape: a pier is laid in drums, a course is butted end to end, a block too small for a joint has none. */
  const FIELD_OF = { brick: "brick", stone: "ashlar", concrete: "concrete", steel: "metal", glassbox: "metal" };
  function surfacesOf(def, refs, bare, told) {
    const WS = CBZ.wallSkin; if (!WS) return null;
    const K = WS.KIND, say = def && def.skin || null, house = !!(def && def.ownDoor);
    const field = say && say.field || (def ? FIELD_OF[def.structure] : bare) || "render";
    const trim = say && say.trim || (house || field === "render" ? "render" : field === "metal" ? "metal" : "stone");
    const hues = [];
    for (const h of refs) if (h != null) { const l = skinLum(h) || 0.004; hues.push([((h >> 16) & 255) / 255 / l, ((h >> 8) & 255) / 255 / l, (h & 255) / 255 / l, l]); }
    const known = new Map();
    const sort = function (col) {                  // 0 the field, 1 the trim, 2 metal
      let q = known.get(col); if (q != null) return q;
      const r = ((col >> 16) & 255) / 255, g = ((col >> 8) & 255) / 255, b = (col & 255) / 255, l = skinLum(col) || 0.004;
      const own = hues.some(function (h) { return Math.abs(r / l - h[0]) + Math.abs(g / l - h[1]) + Math.abs(b / l - h[2]) < 0.34 && l / h[3] > 0.5 && l / h[3] < 1.9; });
      const gilt = r > g && g > b && b < r * 0.55 && g > r * 0.66 && l > 0.3;
      q = own ? 0 : !house && (l < 0.2 && !(say && say.dark === "stone") || gilt) ? 2 : 1;
      known.set(col, q); return q;
    };
    const kind = function (col, bw, bh, bd) {
      const L = Math.max(bw, bd), q = sort(col), what = told && told[col] || (q === 2 ? "metal" : q ? trim : field);
      if (what === "metal") return K.metal;
      if (what === "render" || Math.max(L, bh) < 0.4) return K.render;
      // a lintel, a hood, a sill course in the wall's own colour: one long stone standing well off the brick
      if (what === "brick" && bh < 0.45 && Math.min(bw, bd) > 0.15) return L < 0.9 ? K.render : K.band;
      if (what === "brick") return bh < 0.07 ? K.render : K.brick;
      if (what === "concrete") return bh < 0.3 ? K.render : K.concrete;
      if (L < 0.9) return bh > 1.2 ? K.pier : K.render;
      return bh > 0.9 ? K.ashlar : K.band;
    };
    kind.wall = K[field] || K.render;
    return kind;
  }
  function skinMat(col, kind) { return kind && CBZ.wallSkin ? CBZ.wallSkin.mat(gradeHex(col), kind) : CBZ.cmat ? CBZ.cmat(gradeHex(col)) : mat(gradeHex(col)); }

  /* The skin material of building b at world (wx, wz) — the face nearest the
     point — or its dominant skin with no point. null = no skin recorded (the
     shell is what shows): keep the caller's own material. */
  CBZ.citySkin = function (b, wx, wz) {
    const s = b && b.skin;
    if (!s || !CBZ.debris || !CBZ.debris.skinMat) return null;
    let hex = s.hex;
    if (wx != null && wz != null && isFinite(wx) && isFinite(wz)) {
      const lx = wx - b.ox, lz = wz - b.oz;
      const e = [Math.abs(lz + b.d / 2), Math.abs(lz - b.d / 2), Math.abs(lx + b.w / 2), Math.abs(lx - b.w / 2)];
      let f = 0;
      for (let i = 1; i < 4; i++) if (e[i] < e[f]) f = i;
      hex = s.faces[f];
    }
    if (hex == null) return null;
    const own = s.masonry && CBZ.masonryMat ? CBZ.masonryMat(s.masonry) : null;
    return CBZ.debris.skinMat(hex, s.pattern, s.kind, own && (own.userData.debrisSkin || own));
  };
  // Is this the building's shell-wall paint (the tint the skin covers)?
  CBZ.cityIsShellMat = function (b, m) {
    if (Array.isArray(m)) m = m[0];
    return !!(b && m && m.color && !m.map && !m.transparent && b.wallColor != null && m.color.getHex() === b.wallColor);
  };

  // ---- BUILDING DAMAGE: knocked-off chunks + crack marks -----------------
  // (Bullet holes live in ONE place: systems/gunfx.js CBZ.bulletHole — the
  // per-material atlas on one InstancedMesh. This file used to run a second,
  // parallel 110-quad pool with its own grey smudge; cityBulletHole below is
  // now a thin seam onto the real thing.)
  // a shared CRACKED-CONCRETE decal (jagged radiating fracture lines on a faint
  // grey scuff) painted once — the tier-2 wound mark before a wall blows open.
  let _wallCrackMat = null;
  function wallCrackMat() {
    if (_wallCrackMat) return _wallCrackMat;
    const c = document.createElement("canvas"); c.width = 64; c.height = 64;
    const x = c.getContext("2d");
    // faint concrete bruise behind the cracks
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, "rgba(30,30,34,0.5)"); g.addColorStop(0.6, "rgba(40,40,44,0.22)"); g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    // jagged radiating fracture lines (a few branch)
    x.strokeStyle = "rgba(12,12,14,0.85)"; x.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * 6.28 + (i * 1.3);
      let px = 32, py = 32, ang = a, len = 0; x.lineWidth = 1.6;
      x.beginPath(); x.moveTo(px, py);
      const segs = 4 + (i % 3);
      for (let s = 0; s < segs; s++) {
        ang += (((i * 7 + s * 5) % 9) - 4) * 0.16; len = 4 + (s + 1) * 2.6;
        px += Math.cos(ang) * len; py += Math.sin(ang) * len; x.lineTo(px, py);
      }
      x.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    _wallCrackMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    _wallCrackMat._shared = true;
    return _wallCrackMat;
  }
  // orient a decal quad so its +Z faces along the surface normal (nx,ny,nz)
  const _nrm = new THREE.Vector3(), _q = new THREE.Quaternion(), _zAxis = new THREE.Vector3(0, 0, 1);
  function aimDecal(mesh, nx, ny, nz) {
    _nrm.set(nx, ny, nz); if (_nrm.lengthSq() < 1e-6) _nrm.set(0, 0, 1); _nrm.normalize();
    _q.setFromUnitVectors(_zAxis, _nrm); mesh.quaternion.copy(_q);
  }

  // PUBLIC (legacy seam): a bullet hole on a building face at (x,y,z) facing
  // (nx,ny,nz) — routed to the one hole system (systems/gunfx.js).
  CBZ.cityBulletHole = function (x, y, z, nx, ny, nz) {
    if (!CBZ.bulletHole) return null;
    return CBZ.bulletHole({ x: x, y: y, z: z }, { x: nx || 0, y: ny || 0, z: nz == null ? 1 : nz }, { noProp: true });
  };

  // Compatibility seam for the many explosion/crash callers. The former
  // implementation painted a generated soot texture onto the ground and nearby
  // facades; that entire printed-mark effect is owner-cut. Physical chunks,
  // shattered glass, cracks and carved openings carry building damage instead.
  CBZ.cityScorch = function () { return null; };

  // PUBLIC: knock chips of a surface off it on a big hit (blast / ram).
  // opts {count, force, dirx, dirz, color, material}: the chips + dust take the
  // colour of the surface that was hit (pass its material) — CBZ.debris owns
  // them; the struck wall's actual volume only ever leaves through a carve.
  CBZ.cityChunk = function (x, y, z, opts) {
    opts = opts || {};
    if (!CBZ.debris) return;
    const n = opts.count || (2 + ((Math.random() * 3) | 0));
    const hasDir = opts.dirx != null || opts.dirz != null;
    CBZ.debris.chips(x, y, z, {
      count: Math.round(n * 3), material: opts.material || null, color: opts.color,
      dir: hasDir ? { x: opts.dirx || 0, y: 0.35, z: opts.dirz || 0 } : null,
      power: Math.max(0.5, Math.min(2.2, (opts.force || 3) / 3.5)), spread: 0.6,
    });
  };

  // PUBLIC: CINEMATIC STRUCTURAL DAMAGE at an impact point (missiles, rockets,
  // big blasts). Called by the aircraft + explosion agents. At (x,y,z) it:
  //   1) finds the nearest building WALL face so debris flings OUTWARD,
  //   2) knocks off concrete CHUNKS scaled by `power`,
  //   3) BURSTS every window pane within blast radius (spider-cracks → out),
  //   4) accumulates real structural damage toward a carved opening.
  // Pooled + capped throughout. `power` ~0.5 (light) … 3 (heavy ordnance).
  const _wallScan = [];      // scratch for the two nearest-wall searches below
  CBZ.cityDamageBuilding = function (x, y, z, power, opts) {
    power = power || 1;
    if (y == null) y = (CBZ.floorAt ? CBZ.floorAt(x, z) : 0) + 1.4;
    // locate the nearest tall wall collider to derive an outward normal + a
    // surface point for debris and structural damage at the actual facade.
    let best = null, bestD = 1e9, bnx = 0, bnz = 1, bsx = x, bsz = z, bsy = y;
    const searchR2 = 36;   // 6m: a wall right at the impact
    // (the boxes within those 6 m, in the array's own order: the walk of every
    // collider in the city this was, cut to the grid cells it can find one in.
    // systems/physics.js collidersNearOrdered; same wall, tools/impact-scan-check.mjs)
    const near = CBZ.collidersNearOrdered ? CBZ.collidersNearOrdered(x, z, 6, _wallScan) : CBZ.colliders;
    for (let i = 0; i < near.length; i++) {
      const c = near[i]; if (c.y1 == null || c.y1 < y - 1.2) continue;
      const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
      const sx = Math.max(c.minX, Math.min(c.maxX, x)), sz = Math.max(c.minZ, Math.min(c.maxZ, z));
      const dx = x - sx, dz = z - sz, dd = dx * dx + dz * dz;
      if (dd > searchR2 || dd >= bestD) continue;
      bestD = dd; best = c;
      const wx = c.maxX - c.minX, wz = c.maxZ - c.minZ;
      // outward normal = the broad face nearest the impact
      if (wx >= wz) { bnz = (z - cz) < 0 ? -1 : 1; bnx = 0; bsz = bnz < 0 ? c.minZ - 0.04 : c.maxZ + 0.04; bsx = sx; }
      else { bnx = (x - cx) < 0 ? -1 : 1; bnz = 0; bsx = bnx < 0 ? c.minX - 0.04 : c.maxX + 0.04; bsz = sz; }
      bsy = Math.max(c.y0 + 0.4, Math.min(c.y1 - 0.4, y));
    }
    const onWall = !!best;
    // (2) concrete chunks blown outward from the wall (or all around if open air)
    CBZ.cityChunk(onWall ? bsx : x, onWall ? bsy : y, onWall ? bsz : z, {
      count: Math.round(3 + 3 * power), force: 4 + 2.5 * power,
      dirx: onWall ? bnx : null, dirz: onWall ? bnz : null,
      material: onWall && best.ref ? best.ref.material : null,
    });
    // (3) shatter every pane within the blast radius (cracked → blown out).
    // A blast's pressure wave does that; a car does not (opts.glass false):
    // its glass is the glass its body reached, broken by the car itself.
    if (!opts || opts.glass !== false) CBZ.cityShatter(x, z, 4.0 + power * 2.2);
    // (4) ACCUMULATE a persistent wound on the struck wall — repeated hits/blasts
    // on the SAME wall escalate cracks → a real blown-open carve. We
    // already located the wall + its surface point + outward normal above, so
    // hand them straight to cityWoundWall (zero extra search).
    if (onWall && best && CBZ._cityWoundWallRec) CBZ._cityWoundWallRec(best, bsx, bsy, bsz, power, bnx, bnz);
    // (5) feedback
    if (CBZ.shake) CBZ.shake(Math.min(1.2, 0.3 + power * 0.3));
    return { x: onWall ? bsx : x, y: onWall ? bsy : y, z: onWall ? bsz : z, nx: bnx, nz: bnz, onWall };
  };

  // ---- ESCALATING WALL WOUNDS ----------------------------------------------
  // WHY: one rocket carves a wall open instantly, but a wall raked by rifle fire
  // or peppered with small blasts used to shrug it ALL off — nothing accumulated.
  // Now every hit on a wall builds a damage record on THAT collider: it cracks,
  // then (once enough damage piles on) the wall genuinely BLOWS OPEN into the
  // room behind it — the satisfying "keep hitting it and it gives" beat.
  // The decals are pooled+capped and the auto-carve routes through the fracture
  // ledger so it counts against the 24-hole budget and boards over like any breach.
  const wallDmg = new Map();   // wall collider -> { dmg, x,y,z (impact centroid), nx,nz }
  const WALLDMG_CAP = 40;
  let _crackGeo = null;
  function crackGeo() { return _crackGeo || (_crackGeo = new THREE.PlaneGeometry(0.3, 0.3)); }
  // a tiny dedicated CRACK-decal pool (kept apart from the bullet holes so cracks don't
  // thrash the bullet-hole LRU). Small cap — only a handful of wounded walls
  // ever show cracks at once before they auto-carve.
  // No clock: a wall crack stays until the pool is full, and then the crack
  // furthest from the lens (behind it first) is the one reused.
  const crackPool = []; let crackIdx = 0;
  function wallCrackCap() { return (CBZ.qScale ? CBZ.qScale(24, CBZ.isMobileDevice ? 48 : 128) : 48) | 0; }
  const _wcd = new THREE.Vector3();
  function placeCrack(px, py, pz, nx, nz, scale, col) {
    if (!CBZ.scene) return;
    const nl = Math.hypot(nx || 0, nz || 0);
    if (nl < 1e-4) return;
    nx /= nl; nz /= nl;
    let s = scale || 1.3;
    let x = px, y = py, z = pz;
    // Clamp flush onto the real wall collider face and within its edges so cracks
    // never float proud of a facade or hang off corners / sills / window openings.
    if (col && col.minX != null && col.maxX != null) {
      const horiz = Math.abs(nz) >= Math.abs(nx);
      const faceSpan = horiz ? (col.maxX - col.minX) : (col.maxZ - col.minZ);
      const y0 = col.y0 != null ? col.y0 : 0;
      const y1 = col.y1 != null ? col.y1 : (y + 2);
      const wallH = y1 - y0;
      const maxS = Math.min(faceSpan, wallH) * 0.92 / 0.3;
      if (maxS < 0.45) return;
      s = Math.min(s, maxS);
      const half = 0.15 * s;
      if (horiz) {
        x = Math.max(col.minX + half, Math.min(col.maxX - half, x));
        z = (nz > 0 ? col.maxZ : col.minZ) + nz * 0.008;
      } else {
        z = Math.max(col.minZ + half, Math.min(col.maxZ - half, z));
        x = (nx > 0 ? col.maxX : col.minX) + nx * 0.008;
      }
      y = Math.max(y0 + half, Math.min(y1 - half, y));
    } else {
      x += nx * 0.008; z += nz * 0.008;
    }
    if (CBZ.cityShotHole && CBZ.cityShotHole(x, y, z, nx, nz)) return;
    let m = null;
    for (let i = 0; i < crackPool.length && !m; i++) if (!crackPool[i].visible) m = crackPool[i];
    if (!m && crackPool.length < wallCrackCap()) {
      m = new THREE.Mesh(crackGeo(), wallCrackMat());
      m.renderOrder = 3;
      m.raycast = _decalNoop;
      m.userData.decal = true;
      m.userData.noHit = true;
      m.userData.goreDecal = true;
      CBZ.scene.add(m);
      crackPool.push(m);
    }
    if (!m) {
      const cam = CBZ.camera;
      let bs = -Infinity;
      if (cam) cam.getWorldDirection(_wcd);
      for (let i = 0; i < crackPool.length; i++) {
        const p = crackPool[i].position;
        let sc = 0;
        if (cam) {
          const dx = p.x - cam.position.x, dy = p.y - cam.position.y, dz = p.z - cam.position.z;
          sc = dx * dx + dy * dy + dz * dz;
          if (dx * _wcd.x + dy * _wcd.y + dz * _wcd.z < 0) sc += 1e6;
        }
        if (sc > bs) { bs = sc; m = crackPool[i]; }
      }
    }
    m.visible = true;
    if (m.parent !== CBZ.scene) CBZ.scene.add(m);
    m.position.set(x, y, z);
    aimDecal(m, nx, 0, nz);
    m.rotateZ(Math.random() * Math.PI);
    m.scale.set(s, s, s);
  }
  // INTERNAL: accumulate a wound on an ALREADY-LOCATED wall collider (cityDamage-
  // Building calls this — it found `best` for us). Tiers fire as the total climbs.
  CBZ._cityWoundWallRec = function (col, sx, sy, sz, power, nx, nz) {
    if (!col) return;
    let rec = wallDmg.get(col);
    if (!rec) {
      // cap the map — evict the least-damaged record so a long firefight can't
      // grow it unbounded (the evicted wall just loses its accumulator, not its
      // already-stamped decals).
      if (wallDmg.size >= WALLDMG_CAP) {
        let lo = null, loV = 1e9; for (const [k, v] of wallDmg) { if (v.dmg < loV) { loV = v.dmg; lo = k; } }
        if (lo) wallDmg.delete(lo);
      }
      rec = { dmg: 0, x: sx, y: sy, z: sz, nx: nx, nz: nz, t2: 0, n: 0 };
      wallDmg.set(col, rec);
    }
    // running impact centroid (so the auto-carve opens where the wall took the
    // most fire, not at the first stray round).
    rec.n++; const k = 1 / rec.n;
    rec.x += (sx - rec.x) * k; rec.y += (sy - rec.y) * k; rec.z += (sz - rec.z) * k;
    rec.nx = nx; rec.nz = nz;
    const before = rec.dmg; rec.dmg += power;
    // TIER 2 (>=1.6): 1-2 crack decals + a knock of chunks (each threshold-cross
    // adds one crack, capped at 2, so a pummelled wall visibly spiderwebs).
    if (rec.dmg >= 1.6 && before < rec.dmg && rec.t2 < 2 && Math.floor((rec.dmg - 1.6) / 0.6) >= rec.t2) {
      rec.t2++;
      // Jitter ONLY along the wall tangent (-nz, nx) and Y — never along the normal!
      const nl = Math.hypot(nx || 0, nz || 0) || 1;
      const tx = -(nz || 0) / nl, tz = (nx || 0) / nl;
      const ju = (Math.random() - 0.5) * 0.45, jv = (Math.random() - 0.5) * 0.45;
      placeCrack(sx + tx * ju, sy + jv, sz + tz * ju, nx, nz, 1.2 + Math.random() * 0.5, col);
      CBZ.cityChunk(sx, sy, sz, { count: 2 + ((Math.random() * 2) | 0), force: 3, dirx: nx, dirz: nz, material: col.ref ? col.ref.material : null });
    }
    // TIER 3 (>=2.8): the wall finally GIVES — promote to a real walk-through
    // carve at the accumulated impact centroid, routed through the fracture
    // ledger (so it counts against the hole budget + boards over like a breach).
    if (rec.dmg >= 2.8) {
      wallDmg.delete(col);                                 // spent — it's a hole now
      const fr = CBZ.cityFracture;
      if (fr && fr.recent && fr.recent(rec.x, rec.z)) return;   // already opened here
      const r2 = carveHole(rec.x, rec.y, rec.z, 1.3, { search: 1.2 });
      if (r2) {
        if (fr && fr._adopt) fr._adopt(r2, 1.3);
        const g = r2.gap, gc = (g.u0 + g.u1) / 2;
        const rx = g.horiz ? gc : g.fixed, rz = g.horiz ? g.fixed : gc;
        CBZ.cityChunk(rx, (g.v0 + g.v1) / 2, rz, { count: 4 + ((Math.random() * 3) | 0), force: 5, dirx: -nx, dirz: -nz, material: r2.wall && r2.wall.material });
        if (CBZ.shake) CBZ.shake(0.5);
      }
    }
  };
  // PUBLIC: wound the nearest wall at (x,y,z) — same wall-selection as carveHole,
  // so callers that DON'T already have the collider (sustained gunfire impacts,
  // small grenade splashes) can feed the accumulator. Feature-detected by callers.
  CBZ.cityWoundWall = function (x, y, z, power, nx, nz) {
    if (!CBZ.scene || !CBZ.colliders) return;
    if (y == null) y = (CBZ.floorAt ? CBZ.floorAt(x, z) : 0) + 1.4;
    // reuse carveHole's nearest-opaque-wall selection (y-span contains hit,
    // height>=1.6, thin face, opaque material).
    let best = null, bestD = 1e9, sr2 = 6.25;   // 2.5m search
    const near = CBZ.collidersNearOrdered ? CBZ.collidersNearOrdered(x, z, 2.5, _wallScan) : CBZ.colliders;   // (see cityDamageBuilding)
    for (let i = 0; i < near.length; i++) {
      const c = near[i];
      if (c.y1 == null || !c.ref || !c.ref.isMesh) continue;
      if (y < c.y0 - 0.3 || y > c.y1 + 0.3) continue;
      if (c.y1 - c.y0 < 1.6) continue;
      if (Math.min(c.maxX - c.minX, c.maxZ - c.minZ) > 0.9) continue;
      const mt = c.ref.material; if (mt && mt.transparent) continue;
      const bld = shellOf(c);
      if (bld && isBuildingDown(null, bld)) continue;
      const px = Math.max(c.minX, Math.min(c.maxX, x)), pz = Math.max(c.minZ, Math.min(c.maxZ, z));
      const dx = x - px, dz = z - pz, dd = dx * dx + dz * dz;
      if (dd > sr2 || dd >= bestD) continue;
      bestD = dd; best = c;
    }
    if (!best) return;
    // derive the outward normal + surface point if the caller didn't pass one
    let onx = nx, onz = nz, ssx = x, ssz = z;
    const c = best, cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
    const wx = c.maxX - c.minX, wz = c.maxZ - c.minZ;
    const psx = Math.max(c.minX, Math.min(c.maxX, x)), psz = Math.max(c.minZ, Math.min(c.maxZ, z));
    if (nx == null || nz == null) {
      if (wx >= wz) { onz = (z - cz) < 0 ? -1 : 1; onx = 0; ssz = onz < 0 ? c.minZ - 0.04 : c.maxZ + 0.04; ssx = psx; }
      else { onx = (x - cx) < 0 ? -1 : 1; onz = 0; ssx = onx < 0 ? c.minX - 0.04 : c.maxX + 0.04; ssz = psz; }
    } else {
      if (onx !== 0) ssx = onx < 0 ? c.minX - 0.04 : c.maxX + 0.04; else ssx = psx;
      if (onz !== 0) ssz = onz < 0 ? c.minZ - 0.04 : c.maxZ + 0.04; else ssz = psz;
    }
    const ssy = Math.max(c.y0 + 0.4, Math.min(c.y1 - 0.4, y));
    CBZ._cityWoundWallRec(best, ssx, ssy, ssz, power || 0.4, onx, onz);
  };

  CBZ.crackClearInBox = function (x0, x1, y0, y1, z0, z1) {
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    const minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1);
    let cleared = 0;
    for (let i = crackQuads.length - 1; i >= 0; i--) {
      const cq = crackQuads[i];
      const p = cq && cq.mesh && cq.mesh.position;
      if (!p) continue;
      if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY && p.z >= minZ && p.z <= maxZ) {
        if (CBZ.scene) CBZ.scene.remove(cq.mesh);
        if (cq.mesh.geometry) cq.mesh.geometry.dispose();
        crackQuads.splice(i, 1);
        cleared++;
      }
    }
    for (let i = 0; i < crackPool.length; i++) {
      const cm = crackPool[i];
      if (!cm || !cm.visible) continue;
      const p = cm.position;
      if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY && p.z >= minZ && p.z <= maxZ) {
        cm.visible = false;
        cleared++;
      }
    }
    return cleared;
  };

  CBZ.cityDamageReset = function () {
    if (CBZ.bulletHolesReset) CBZ.bulletHolesReset();
    if (crackPool) { for (const m of crackPool) m.visible = false; crackIdx = 0; }
    if (wallDmg) wallDmg.clear();   // wipe the accumulated wall-wound records
    resetBreaches();
  };

  // ---- RPG WALL BREACHES -------------------------------------------------
  // A direct rocket / heavy blast against a GROUND-FLOOR wall blasts a real,
  // WALKABLE hole through it — "like a car smashing through". With no CSG / no
  // BufferGeometryUtils in r128 we fake the boolean the same proven way the
  // DOOR system does: hide the solid wall, drop its collider from the broadphase
  // (markCollidersDirty), and rebuild the SURVIVING flanks as two thin remnant
  // boxes (each with its own height-gated collider) so only the GAP is passable.
  // A dark scorched backing quad makes the interior read through the hole, with
  // rubble blown inward + nearby panes burst. Every created mesh/collider is
  // tracked so a new run fully undoes the breach (wall restored, flanks removed).
  const cityBreaches = [];   // [{wall, col, remnCols:[], extras:[], wallWasLos}]
  CBZ.cityBreaches = cityBreaches;
  function resetBreaches() {
    if (!cityBreaches.length) return;
    let dirty = false;
    // REVERSE: a hole carved into another hole's remnant must restore first,
    // so the outer record then owns deleting that remnant — never re-adding a
    // disposed mesh/collider to the live sets.
    for (let bi = cityBreaches.length - 1; bi >= 0; bi--) {
      const b = cityBreaches[bi];
      const ob = b.bld || null;
      const realOb = (ob && ob.group && ob.group.userData && ob.group.userData.bld) || null;
      if (ob && ob._breachKeys) ob._breachKeys.length = 0;
      if (realOb && realOb._breachKeys) realOb._breachKeys.length = 0;
      if (ob && ob._remnCols) ob._remnCols.length = 0;
      if (realOb && realOb._remnCols) realOb._remnCols.length = 0;
      // remove the dressing meshes (remnant flanks, backing quad, etc.)
      for (const m of b.extras) {
        if (m.parent) m.parent.remove(m); else CBZ.scene.remove(m);
        if (m.geometry) m.geometry.dispose();
        if (CBZ.losBlockers) { const li = CBZ.losBlockers.indexOf(m); if (li >= 0) CBZ.losBlockers.splice(li, 1); }   // drop any remnant LOS ref
      }
      // pull every remnant collider back out of the broadphase
      for (const rc of b.remnCols) {
        const i = CBZ.colliders.indexOf(rc); if (i >= 0) { CBZ.colliders.splice(i, 1); dirty = true; }
        if (ob && ob.colliders) { const j = ob.colliders.indexOf(rc); if (j >= 0) ob.colliders.splice(j, 1); }
        if (realOb && realOb !== ob && realOb.colliders) { const j = realOb.colliders.indexOf(rc); if (j >= 0) realOb.colliders.splice(j, 1); }
      }
      // put the OPENING back: colliders lifted out of the hole return, clipped
      // ones get their original extents, hidden neighbours are drawn again.
      // (See "CLEAR THE OPENING" in carveHole — without this a new run would
      // inherit a facade quietly missing its sill run and its mullions.)
      if (b.clearedCols) for (const cc of b.clearedCols) { if (CBZ.colliders.indexOf(cc) === -1) { CBZ.colliders.push(cc); dirty = true; } }
      if (b.clippedCols) for (const q of b.clippedCols) { q.c.minX = q.minX; q.c.maxX = q.maxX; q.c.minZ = q.minZ; q.c.maxZ = q.maxZ; dirty = true; }
      // the hole's own debris (welded rim + what it threw) goes with it
      if (b.debrisKey && CBZ.debris) CBZ.debris.clear(b.debrisKey);
      if (b.hidRefs) for (const hr of b.hidRefs) hr.visible = true;
      // restore the original wall mesh + its collider. A BATCH-V2 merged wall
      // renders through its slice in the merged shell — restore the slice and
      // keep the original invisible (visible=true would double-draw it).
      if (b.wall) {
        if (!(CBZ.batchWallShow && CBZ.batchWallShow(b.wall))) b.wall.visible = true;
        b.wall._breached = false;
        if (CBZ.losBlockers && b.wallWasLos && CBZ.losBlockers.indexOf(b.wall) === -1) CBZ.losBlockers.push(b.wall);
      }
      if (b.col && CBZ.colliders.indexOf(b.col) === -1) { CBZ.colliders.push(b.col); dirty = true; }
    }
    cityBreaches.length = 0;
    if (dirty && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    if (CBZ.cityFracture && CBZ.cityFracture._cleared) CBZ.cityFracture._cleared();   // wipe the hole ledger with the walls
  }

  // ---- GENERALIZED WALL CARVE (any height) -------------------------------
  // The ground-floor breach grown up: walls are one solid box PER STOREY PER
  // FACE, so carving at any height just means picking the wall collider whose
  // y-span CONTAINS the hit instead of gating to the street. The opening gets
  // full-height flanks + partial-height SILL/HEADER remnants — CBZ.collide's
  // y-gating makes a chest-high murder hole shoot-through but not walk-through,
  // while a floor-level hole drops its sill and reads as a blasted doorway.
  // Dressing per hole: see WHAT IS BEHIND THE HOLE inside carveHole.
  // city/fracture.js drives this primitive and owns ledger/caps/persistence.
  let holeDebrisSeq = 0;
  let _plyMat = null, _plyBatMat = null, _sootMat = null;
  let _rebarMat = null;
  // Every surface behind a hole is LIT BY THE SCENE (Lambert). A window's
  // empty unit carries a low emissive fill — the building's own interior
  // light — so it reads as a room by day and a dim one at night; a blast
  // pocket carries none, because a charred hole is dark.
  function lit(color, fill, side) {
    const m = new THREE.MeshLambertMaterial({ color: color, side: side || THREE.FrontSide });
    if (fill > 0) m.emissive = new THREE.Color(color).multiplyScalar(fill);
    return m;
  }
  function sootMat() { return _sootMat || (_sootMat = lit(0x2e2a26, 0, THREE.BackSide)); }        // a blast pocket: charred, unlit by itself
  function rebarMat() { return _rebarMat || (_rebarMat = lit(0x41434a, 0)); }
  function plyMat() { return _plyMat || (_plyMat = new THREE.MeshLambertMaterial({ color: 0x9a7b4f })); }
  function plyBatMat() { return _plyBatMat || (_plyBatMat = new THREE.MeshLambertMaterial({ color: 0x6f5636 })); }

  /* ---- WHAT COUNTS AS A CARVABLE WALL -------------------------------------
     MEASURED 2026-08-06, escape mode, seed 90210: of 240 live prison
     colliders, 214 carry a mesh, 45 carry a y0/y1 band, 8 of those are >=1.6 m
     tall and **ZERO** survived the thickness test. Not one prison wall was
     carvable — a forced carve on the biggest wall in the block returned
     "REFUSED (no eligible wall collider)". Yet 73 prison colliders are
     wall-SHAPED by geometry (>=1.6 m tall measured off the mesh, <=0.9 m thin,
     opaque), and ZERO of those 73 declare a band.

     The reason is one line in world/materials.js: CBZ.addBox pushes
     {minX,maxX,minZ,maxZ,ref} and only attaches y0/y1 when the caller asks.
     The prison was built before that contract existed, so its walls are real
     walls with real meshes that simply never said how tall they are — and the
     filter's FIRST test is `c.y1 == null`. The mode gate on blastAt was never
     what stopped the prison being breachable; this was.

     So derive the band the same way systems/physics.js:338 already does for
     the vault probe — from the registered mesh's own bounds. Reading a solid's
     visual height is not inventing geometry, it is asking the thing that is
     already there. A collider with no mesh stays non-carvable, as before. */
  const carveBounds = window.THREE && THREE.Box3 ? new THREE.Box3() : null;
  const carveBand = { y0: 0, y1: 0, derived: false };
  /* The LONG horizontal axis a band-less collider must span to count as a WALL
     rather than a post (see the eligibility loop in carveHole). Deliberately
     the plain "how wide is it" test and NOT an aspect ratio: a ratio veto
     rejected the 1.4 m-thick × 2.5 m heavy wall that tools/breach-check.mjs
     opens with the heavy explosive rows (2.5/1.4 = 1.79), which is a real wall
     and must still open. Every band-less thing in the city that is ALSO thin
     enough to reach this test is street furniture spanning ≤ 0.84 m (the
     widest is a barrel), so 1.2 m clears the largest offender by 43% while
     sitting well under the 2.5 m the probe itself uses to recognise a wall.
     City facades never reach this test at all — they declare y0/y1. */
  const POST_SPAN = (CBZ.blastLaw && CBZ.blastLaw.PROP_SPAN) || 1.2;
  // The shell a wall/course belongs to — one hop through the mesh's parent
  // group (makeBuilding stamps userData.bld). Null for scene-level props, the
  // prison's world root, and anything not raised by makeBuilding.
  function shellOf(c) {
    let p = c && c.ref && c.ref.parent;
    while (p && p.name === "cbz-hidden-bin") p = p.parent;
    return (p && p.userData && p.userData.bld) || null;
  }
  function wallBandOf(c) {
    if (!c) return null;
    if (c.ref) {
      let bld = null;
      for (let p = c.ref.parent; p; p = p.parent) {
        if (p.name === "cbz-hidden-bin") continue;
        if (p.visible === false) return null;
        if (!bld && p.userData && p.userData.bld) bld = p.userData.bld;
      }
      if (bld && isBuildingDown(null, bld)) return null;
    }
    if (c.y0 != null && c.y1 != null && isFinite(c.y0) && isFinite(c.y1)) return c;   // zero-alloc hot path
    if (!c.ref || c.ref.visible === false || !carveBounds) return null;
    try {
      carveBounds.setFromObject(c.ref);
      if ((carveBounds.isEmpty && carveBounds.isEmpty()) ||
          !isFinite(carveBounds.min.y) || !isFinite(carveBounds.max.y)) return null;
      carveBand.y0 = carveBounds.min.y; carveBand.y1 = carveBounds.max.y;
      carveBand.derived = true;
      return carveBand;
    } catch (e) { return null; }
  }

  // WHAT THE LAST CARVE ACTUALLY DID. The owner's "the response is fake, you
  // can't walk through it" was two separate faults stacked (a surviving sill
  // course, and neighbours left solid inside the opening) and NEITHER was
  // visible from outside the function — every number below was reconstructed
  // by a probe walking a body at the hole. Publishing them turns the next
  // "the hole doesn't work" into one call instead of another probe round.
  const carveDbg = {};
  // `live` = how many carves are on the books right now. tools/prop-blast-check
  // reads it across a detonation to prove a blast against a lamp post opens
  // NOTHING — the count is the only way to tell "refused" from "carved
  // something else nearby" without walking the scene graph.
  CBZ.cityBreachAudit = function () { return Object.assign({ live: cityBreaches.length }, carveDbg); };

  const _carveNear = [], _carveLip = [], _carveClr = [], _carveRef = [];   // carveHole's broadphase scratch
  const _refBox = new THREE.Box3();
  /* Does any live collider still carry this mesh? Its boxes lie on the mesh,
     so the grid cells under the mesh's own world bounds (+2 m) hold every one
     of them; the old answer walked the whole city per swept box. */
  function refStillCarried(ref) {
    if (CBZ.queryCollidersNear) {
      try {
        _refBox.setFromObject(ref);
        if (!_refBox.isEmpty()) {
          const cx = (_refBox.min.x + _refBox.max.x) / 2, cz = (_refBox.min.z + _refBox.max.z) / 2;
          const rad = Math.max(_refBox.max.x - _refBox.min.x, _refBox.max.z - _refBox.min.z) / 2 + 2;
          const list = CBZ.queryCollidersNear(cx, cz, rad, _carveRef);
          for (let k = 0; k < list.length; k++) if (list[k].ref === ref) return true;
          return false;
        }
      } catch (e) {}
    }
    for (let k = 0; k < CBZ.colliders.length; k++) if (CBZ.colliders[k].ref === ref) return true;
    return false;
  }
  function carveHole(x, y, z, r, opts) {
    opts = opts || {};
    r = r || 1.2;
    if (!CBZ.scene || !CBZ.colliders) return null;
    carveDbg.calls = (carveDbg.calls || 0) + 1;
    carveDbg.at = [Math.round(x), +(+y).toFixed(2), Math.round(z)];
    carveDbg.r = r; carveDbg.result = "searching";
    // A CHARGE lets the law price the wall (systems/breach.js): any thickness
    // is a candidate and the breaching radius decides. Without one (a ram, a
    // structural failure, a window) a single event never opens a pier.
    const charge = opts.charge && opts.charge.W > 0 && CBZ.blastLaw ? opts.charge : null;
    const maxThick = opts.maxThick > 0 ? opts.maxThick : (charge ? 3.0 : 0.9);
    carveDbg.maxThick = maxThick;
    carveDbg.law = null;
    // --- nearest WALL box whose y-span contains the hit ---
    const sr = opts.search != null ? opts.search : 2.6, sr2 = sr * sr;
    let best = null, bestD = 1e9, bestY0 = 0, bestY1 = 0, bestSy0 = 0, bestSy1 = 0;
    /* THE BROADPHASE, NOT THE CITY. Every box that can pass the `dd > sr2`
       reach test below lies in the collider grid's cells under (x,z) +- sr
       (systems/physics.js files each box into every cell it reaches), so the
       candidates are those cells' boxes, not a walk of all ~142k. A nuke
       carves a wound into every building its front wounds, several bays each:
       that was one full city walk per bay (plus the lip walk below). */
    const near = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, sr + 0.01, _carveNear) : CBZ.colliders;
    for (let i = 0; i < near.length; i++) {
      const c = near[i];
      if (!c.ref || c.pieceId != null) continue;            // no mesh: nothing to hide or remnant; a piece somebody built answers for itself (systems/structdamage.js, city/walls.js)
      // Vehicles/hardware Groups are damaged by systems/strike.js, never carved
      // into raw BoxGeometry wall remnants.
      if (!c.ref.isMesh || (c.ref.userData && (c.ref.userData.milKind || c.ref.userData.hwKind))) continue;
      // THE PERIMETER HOLDS. A wall the world declares un-breachable is not a
      // candidate at any radius — see world/yard.js. The blast still scars,
      // shakes and throws debris there; it just does not open.
      if (c.noBreach) continue;
      // DISTANCE FIRST. This loop walks every collider in the city (~142k);
      // wallBandOf below runs a Box3.setFromObject mesh traversal for each
      // band-less one (every lamp, hydrant, bollard, tree trunk on the map),
      // which made a single window carve cost tens of ms. Out-of-reach boxes
      // are dropped by the same `dd > sr2` test that ends the loop body, so
      // the chosen wall (and its array-order tie-break) is unchanged.
      { const qx = Math.max(c.minX, Math.min(c.maxX, x)) - x, qz = Math.max(c.minZ, Math.min(c.maxZ, z)) - z;
        if (qx * qx + qz * qz > sr2) continue; }
      const band = wallBandOf(c);
      if (!band) continue;                                  // heightless AND no readable mesh
      const cy0 = band.y0, cy1 = band.y1;
      // A full-height wall box must CONTAIN the hit. A curtain-wall COURSE is
      // height-tested against its STOREY instead, three lines down — a sill
      // never contains a hit aimed at the glass above it.
      if (cy1 - cy0 >= 1.6 && (y < cy0 - 0.3 || y > cy1 + 0.3)) continue;
      /* A CURTAIN WALL IS AN ASSEMBLY, NOT A BOX (owner-filmed 2026-08-27:
         "buildings don't look real when hit by an explosion" — MEASURED, a
         direct MIM-104/missile row hit, power 3.0 radius 16, on an 8-storey
         glass office left the facade WITHOUT A SCRATCH).

         Here is the arithmetic of why. A city office storey's street face is
         built (see the CLEAN CURTAIN-WALL FACADE block) out of exactly four
         solid boxes plus a pane grid:
             sill course   full width x 0.55 m   <- shorter than 1.6, rejected
             header course full width x 0.45 m   <- shorter than 1.6, rejected
             two end jambs 0.55 m x ~3.1 m       <- tall, but at the far CORNERS
             the glazing    transparent          <- rejected two lines down
         So at a hit in the middle of the face there was NOTHING ELIGIBLE, at
         any power. carveHole returned "no eligible wall", cityDamageBuilding's
         tier-3 promotion carved nothing, and the whole ordnance table — RPG,
         missile, airstrike, C4 — could only ever break glass on the most
         common building type in the game.

         The 1.6 m rule is still right about what it was written for (window
         sills, counters, plinths: things that are a LEDGE, not a wall). What it
         got wrong is that a facade course is neither — it is one lamination of
         a wall whose real structural unit is the STOREY. So a short box that is
         a course OF A REAL SHELL is admitted, and the storey band it belongs to
         (from that shell's own floor grid) is carried down to the opening: the
         hole then runs floor-to-ceiling like a blown-open bay instead of being
         clamped into a 0.55 m letterbox. Remnants stay clamped to the struck
         COURSE, so the sill still survives left and right of the hole.
*/
      let cSy0 = 0, cSy1 = 0;                               // storey band, curtain courses only
      if (cy1 - cy0 < 1.6) {
        const shell = shellOf(c);
        if (!shell) continue;                               // not a course of anything
        // a course SPANS (same principle as A POST IS NOT A WALL below)
        if (Math.max(c.maxX - c.minX, c.maxZ - c.minZ) < 2.5) continue;
        const sFH = shell.FH > 0 ? shell.FH : 4.1;
        const k = Math.max(0, Math.min((shell.storeys | 0) - 1, Math.floor(((cy0 + cy1) / 2) / sFH)));
        cSy0 = k * sFH; cSy1 = Math.min(shell.h || (k + 1) * sFH, (k + 1) * sFH);
        if (cSy1 - cSy0 < 1.6) continue;                    // degenerate grid: leave it alone
        if (y < cSy0 - 0.3 || y > cSy1 + 0.3) continue;      // the STOREY must contain the hit
      }
      // THICKNESS IS A PRICE, NOT A VETO. 0.9 m is right for ONE hit — a
      // single rocket should not open a structural pier. But a wall that has
      // absorbed enough explosive should go, which is the owner's "the parts
      // that fake blow up, with enough C4 actually blowing up". systems/
      // breach.js raises this ceiling as its ledger crosses the heavier rows,
      // so a thick wall opens when the POUNDS say it does. Default unchanged.
      if (Math.min(c.maxX - c.minX, c.maxZ - c.minZ) > maxThick) continue;   // thick = counters/plinths, skip
      /* A POST IS NOT A WALL (owner-filmed: an RPG into a STREET LAMP).
         Every street prop in the city — lamp masts, sign poles, hydrants,
         bollards, parking meters, tree trunks — registers through props.js
         solidCollider(x, z, r, ref), which pushes a SQUARE footprint box and
         no y-band. The band therefore comes from `derived` above, off the
         mesh, and a 5.6 m lamp mast on a 0.34 m box clears BOTH gates: taller
         than 1.6, thinner than 0.9. So the rocket picked the lamp as its
         "wall", hid the mast, and — because a lamp's parent group is
         translated to the kerb, which is exactly what `freeStanding` reads as
         "there is a building behind this" — dressed the full interior room
         over the sidewalk: an ~8 m unlit-white pocket liner, a glowing
         ceiling slab, furniture silhouettes, and a ~57-piece rubble heap on
         the grass. None of it existed; it was a lamp.
         A wall is a RUN: it spans. A footprint under POST_SPAN in BOTH
         horizontal axes is a post, and the file already refuses to open piers.
         Gated to DERIVED bands only, so every first-class wall collider (which
         declares y0/y1) keeps its exact old eligibility — including the
         measured 0.6 m facade segments — while the prison's 5.5 m band-less
         wall boxes and the heavy-explosive test wall still pass. The blast
         still scars, shakes, shatters glass and throws its debris at a post;
         it just no longer remodels one into an apartment. */
      if (CBZ.blastLaw ? CBZ.blastLaw.isProp(c, !band.derived) : (band.derived && Math.max(c.maxX - c.minX, c.maxZ - c.minZ) < POST_SPAN)) continue;
      const mt = c.ref.material; if (mt && mt.transparent) continue;    // glass/doors keep their own systems
      const sx = Math.max(c.minX, Math.min(c.maxX, x)), sz = Math.max(c.minZ, Math.min(c.maxZ, z));
      const dx = x - sx, dz = z - sz, dd = dx * dx + dz * dz;
      if (dd > sr2 || dd >= bestD) continue;
      bestD = dd; best = c; bestY0 = cy0; bestY1 = cy1;
      bestSy0 = cSy0; bestSy1 = cSy1;      // 0/0 for an ordinary full-height wall
    }
    const wall = best && best.ref;
    if (!wall) { carveDbg.result = "no eligible wall"; return null; }
    if (wall._breached) { carveDbg.result = "already breached"; return null; }
    /* ---- THE CHARGE LAW DECIDES (systems/breach.js) -----------------------
       The wall is known now: its thickness, what it is made of, and how far
       the charge sat off it. Ask the law. A wall that holds keeps what it
       took (the bank) and sheds a few chips off its face; a wall that breaches
       opens exactly ~2 R_b across — an RPG ~0.7 m, a tank round ~1.5 m, a
       bomb several metres — never a room-sized constant. */
    let lawHole = null;
    if (charge) {
      const L = CBZ.blastLaw;
      const bThick = Math.min(best.maxX - best.minX, best.maxZ - best.minZ);
      const bShell = shellOf(best);
      const hint = bShell ? bShell.facade : null;
      const standoff = charge.contact ? 0 : Math.max(Math.sqrt(bestD), charge.standoff || 0);
      const prior = CBZ.breachBanked ? CBZ.breachBanked(x, y, z) : 0;
      lawHole = L.hole(charge.W, { thick: bThick, hint: hint, standoff: standoff,
        shaped: !!charge.shaped, jetPen: charge.jetPen || 0, banked: prior });
      if (CBZ.breachBank) CBZ.breachBank(x, y, z, lawHole.Weff);
      carveDbg.law = { W: +charge.W.toFixed(3), thick: +bThick.toFixed(2), k: lawHole.k, standoff: +standoff.toFixed(2),
        Rb: +lawHole.Rb.toFixed(3), r: +lawHole.r.toFixed(3), jet: lawHole.jet, banked: +(prior + lawHole.Weff).toFixed(3) };
      if (!lawHole.breach) {
        carveDbg.result = "held";
        // the face still loses its skin: chips of THIS wall, thrown back at the charge
        const bhz = (best.maxX - best.minX) >= (best.maxZ - best.minZ);
        const bfix = bhz ? (best.minZ + best.maxZ) / 2 : (best.minX + best.maxX) / 2;
        const side = ((bhz ? z : x) - bfix) >= 0 ? 1 : -1;
        const fx = bhz ? Math.max(best.minX, Math.min(best.maxX, x)) : bfix + side * bThick / 2;
        const fz = bhz ? bfix + side * bThick / 2 : Math.max(best.minZ, Math.min(best.maxZ, z));
        CBZ.cityChunk(fx, Math.max(bestY0 + 0.2, Math.min(bestY1 - 0.2, y)), fz, {
          count: Math.max(1, Math.round(1 + 4 * lawHole.scarR)), force: 3 + 4 * lawHole.scarR,
          dirx: bhz ? 0 : side, dirz: bhz ? side : 0, material: wall.material,
        });
        return null;
      }
      r = lawHole.r;
    }
    wall._breached = true;
    carveDbg.result = "carved";
    carveDbg.band = [+bestY0.toFixed(2), +bestY1.toFixed(2)];

    const c = best;
    let parent = wall.parent;                               // the building group (unwrap batch.js's cbz-hidden-bin)
    while (parent && parent.name === "cbz-hidden-bin") parent = parent.parent;
    const px = parent ? parent.position.x : 0, pz = parent ? parent.position.z : 0;
    // FREE-STANDING vs FACADE. A city building group is TRANSLATED to its lot
    // (bgroup.position.set(ox,0,oz), ~line 2279) — that offset is what "there
    // is a building volume behind this wall" looks like in the scenegraph. A
    // wall hanging off an identity-positioned parent (the scene itself, the
    // prison-world root, Gun Game's worldRoot, scene-level props) is a lone
    // slab in the open: nothing behind it. Three decisions below change on
    // that fact — the gap width, the outward side, and whether the hole gets
    // an interior dress at all.
    const freeStanding = !parent || parent === CBZ.scene ||
      (!(parent.userData && parent.userData.bld) &&          // a building group at (0,0) is still a building
       Math.abs(parent.position.x) < 1e-6 && Math.abs(parent.position.z) < 1e-6);
    carveDbg.freeStanding = freeStanding;
    const horiz = (c.maxX - c.minX) >= (c.maxZ - c.minZ);   // wall runs along X if wider in X
    const minU = horiz ? c.minX : c.minZ, maxU = horiz ? c.maxX : c.maxZ;   // wall extent (world) along its axis
    const len = maxU - minU;
    const thick = horiz ? (c.maxZ - c.minZ) : (c.maxX - c.minX);
    const fixed = horiz ? (c.minZ + c.maxZ) / 2 : (c.minX + c.maxX) / 2;    // world coord on the off-axis
    // the band the search settled on — DECLARED (city walls) or DERIVED off the
    // mesh (the prison's, which predate the y0/y1 contract). Every remnant below
    // is built against it, so a carved prison wall leaves properly height-gated
    // flanks/sill/header where the original collider was full-height.
    const y0 = bestY0, y1 = bestY1;
    // A curtain-wall COURSE carries the storey band it is one lamination of.
    const sy0 = bestSy0, sy1 = bestSy1, curtain = sy1 > sy0;
    const hit = horiz ? x : z;                              // where the blast struck along the wall axis
    // gap = the opening centred on the hit, clamped within the wall, sized to the blast
    // (opts.gapW overrides for callers that know the exact opening — window frames)
    /* THE HOLE IS THE SIZE OF THE ORDNANCE, NOT OF ONE BOX.
       MEASURED, city lot (-130,-778): an RPG (r = 3.94, which fracture.js
       floors deliberately so the wound reads as "a blown-open apartment") cut
       a gap of **0.50 m**. Both clamps below did it — `len * 0.8` and then
       `Math.max(minU, …)` — because a city facade is not one wall, it is a run
       of SHORT segments, and the one the rocket struck was 0.6 m long. A body
       is 1.1 m across. That is the whole of the owner's "you can't actually
       walk through it": the fireball, the lit room, the fractured rim and the
       debris all fire, and the passage is a half-metre slit.
       (The prison never showed it because its walls are single 5.5 m boxes.)
       So the span comes from the blast, and the neighbouring segments inside
       it are cleared below. This can only ever WIDEN an existing carve — the
       old value is kept as a floor — and a window opening, which passes an
       explicit gapW, is untouched. */
    const ordnanceW = Math.min(opts.gapW != null ? opts.gapW : r * 2, 9);
    /* The ordnance floor below exists because a city facade is a RUN of short
       segments (the measured 0.50 m slit above) — the gap must span the struck
       box's neighbours, which the opening sweep then clears. A free-standing
       wall IS the whole wall: letting ordnanceW bypass the len clamp there
       swallows the entire box — both flanks come out negative-width and are
       skipped — so the wall vanishes and only the dress would remain standing.
       The bypass is facade-only; a lone slab keeps its flanks. */
    const gapW = freeStanding
      ? Math.max(0.5, Math.min(len * 0.8, ordnanceW))
      : Math.max(0.5, Math.min(len * 0.8, opts.gapW != null ? opts.gapW : r * 2), ordnanceW);
    let u0 = hit - gapW / 2, u1 = hit + gapW / 2;
    if (u1 - u0 < 0.4) { u0 = (minU + maxU) / 2 - gapW / 2; u1 = (minU + maxU) / 2 + gapW / 2; }
    // the STRUCK box's own surviving extent (its remnants can never be wider
    // than the box they came from — the neighbours own their own geometry)
    const su0 = Math.max(minU, u0), su1 = Math.min(maxU, u1);
    // vertical opening, clamped to the storey box. A bottom near the floor
    // drops the SILL entirely (a blasted doorway); a top near the slab keeps
    // no header. Anything between leaves real partial-height remnants.
    /* THE OPENING'S CEILING IS THE STOREY, NOT THE COURSE. For a full-height
       wall box these are the same two numbers. For a curtain-wall course they
       are not: clamping the hole to the 0.55 m sill the rocket happened to
       strike is how a blown-open bay becomes a letterbox. The REMNANTS below
       stay clamped to y0/y1 (the course's own extent), so the sill still runs
       left and right of the hole and no phantom full-storey slab is minted. */
    const vy0 = curtain ? sy0 : y0, vy1 = curtain ? sy1 : y1;
    const yc = Math.max(vy0 + 0.3, Math.min(vy1 - 0.3, y));
    let v0 = Math.max(vy0, yc - r), v1 = Math.min(vy1, yc + r);
    // explicit vertical rect (window openings keep their sill + header exactly)
    if (opts.v0 != null) v0 = Math.max(vy0, opts.v0);
    if (opts.v1 != null) v1 = Math.min(vy1, opts.v1);
    // A law-sized hole keeps the size the law gave it (an RPG's 0.7 m wound is
    // not a doorway); only a WALKABLE breach reaches the floor and the slab.
    const walkOpen = !lawHole || lawHole.walkable;
    const minH = lawHole ? Math.max(0.4, 2 * r) : 1.0;
    if (v1 - v0 < minH) { const vm = (v0 + v1) / 2; v0 = Math.max(vy0, vm - minH / 2); v1 = Math.min(vy1, vm + minH / 2); }
    if (walkOpen && v0 - vy0 < 0.55) v0 = vy0;      // no ankle lip — clean walk-through bottom
    if (walkOpen && vy1 - v1 < 0.35) v1 = vy1;
    /* THE ANKLE LIP ACROSS A STACKED FACADE. The line above has always meant
       "a breach near the bottom should reach the floor", but it measures
       against THIS BOX's own y0 — and a city facade is a stack of courses, so
       the box the rocket struck starts 0.55 m up with a separate SILL course
       beneath it. Result, measured on lot (-130,-778): the opening's bottom
       sat at 0.55 m and the sill run survived as a kerb across the doorway —
       and STEP_UP is 0.45, so the player could not step over it. A drawn hole
       you cannot walk through is the owner's "fake response".
       So walk DOWN the courses that sit directly under the opening in this same
       wall plane and take the opening to the real floor. Bounded hard: at most
       four courses and 1.4 m, and only courses whose TOP is the current bottom
       — a breach two storeys up finds nothing under it and is unchanged. */
    const v0Lip = v0;
    if (walkOpen && v0 > 0.02) {
      let openBottom = v0;
      // the boxes under the opening in this wall plane, from the grid (the
      // same set the old whole-city walk could ever accept)
      const lipU = (u0 + u1) / 2, lipR = Math.max((u1 - u0) / 2, thick / 2 + 0.35) + 0.1;
      const lipList = CBZ.queryCollidersNear
        ? CBZ.queryCollidersNear(horiz ? lipU : fixed, horiz ? fixed : lipU, lipR, _carveLip) : CBZ.colliders;
      for (let pass = 0; pass < 4; pass++) {
        let stepTo = null;
        for (let i = 0; i < lipList.length; i++) {
          const o = lipList[i];
          if (o === c || !o || !o.ref || o.y0 == null || o.y1 == null || o.noBreach) continue;
          const oF = horiz ? (o.minZ + o.maxZ) / 2 : (o.minX + o.maxX) / 2;
          if (Math.abs(oF - fixed) > thick / 2 + 0.35) continue;      // in this wall, not behind it
          const oU0 = horiz ? o.minX : o.minZ, oU1 = horiz ? o.maxX : o.maxZ;
          if (oU1 <= u0 + 0.02 || oU0 >= u1 - 0.02) continue;         // not under the opening
          if (Math.abs(o.y1 - openBottom) > 0.06) continue;           // its TOP is our bottom
          if (stepTo == null || o.y0 < stepTo) stepTo = o.y0;
        }
        if (stepTo == null || openBottom - stepTo < 0.02) break;
        openBottom = stepTo;
        if (v0 - openBottom > 1.4) break;                             // that is a storey, not a lip
      }
      if (openBottom < v0 - 0.02 && v0 - openBottom <= 1.4) v0 = openBottom;
      carveDbg.lipFrom = v0Lip; carveDbg.lipTo = v0;
    }
    // OUTWARD side: from the building centre when we have one (stable across
    // replays), else from the side the hit came from (scene-level props).
    // The centre-offset trick only means "outward" when the parent is a
    // building group positioned at its lot. A scene parent sits at (0,0,0),
    // so cOff is just the wall's world coordinate — its sign says which side
    // of the MAP ORIGIN the wall is on, not which way is out — and the dress
    // and rim extruded on the wrong side for most of the prison.
    const cOff = horiz ? fixed - pz : fixed - px;
    let outS;
    if (!freeStanding && Math.abs(cOff) > 0.6) outS = cOff >= 0 ? 1 : -1;
    else { const off = horiz ? (z - fixed) : (x - fixed); outS = off >= 0 ? 1 : -1; }

    let ownerBld = shellOf(c);
    for (let a = parent; a && !ownerBld; a = a.parent) ownerBld = (a.userData && a.userData.bld) || null;
    const ownerRealB = (ownerBld && ownerBld.group && ownerBld.group.userData && ownerBld.group.userData.bld) || null;
    const trackRemnCol = function (rc) {
      if (!rc || !ownerBld) return;
      (ownerBld._remnCols || (ownerBld._remnCols = [])).push(rc);
      if (ownerBld.colliders) ownerBld.colliders.push(rc);
      if (ownerRealB && ownerRealB !== ownerBld) {
        (ownerRealB._remnCols || (ownerRealB._remnCols = [])).push(rc);
        if (ownerRealB.colliders) ownerRealB.colliders.push(rc);
      }
    };

    const wmat = wall.material;
    const rec = { wall, col: c, bld: ownerRealB || ownerBld, remnCols: [], extras: [], wallWasLos: false, curtain: curtain,
      lawR: lawHole ? lawHole.r : 0, rect: !!opts.storey,
      gap: { horiz, fixed, thick, u0, u1, v0, v1, y0, y1, px, pz, outS, parent, minU, maxU } };

    // hide the solid wall mesh + remove it from LOS (cops can see/shoot through).
    // BATCH-V2 merged this wall's verts into the building shell — zero just its
    // slice there too (visible=false only silences the already-hidden original).
    wall.visible = false;
    if (CBZ.batchWallHide) CBZ.batchWallHide(wall);
    // (in place: core/losgrid.js keeps its grid instead of rebuilding ~17k walls)
    if (CBZ.losOpen && CBZ.losOpen(wall)) rec.wallWasLos = true;             // a partition (its own box, not a mesh in the list)
    else if (CBZ.losBlockers) {
      if (CBZ.losRemoveMany) { if (CBZ.losRemoveMany([wall])) rec.wallWasLos = true; }
      else { const li = CBZ.losBlockers.indexOf(wall); if (li >= 0) { CBZ.losBlockers.splice(li, 1); rec.wallWasLos = true; } }
    }

    // --- SURVIVING REMNANTS: full-height flanks either side of the gap plus
    //     partial-height sill/header boxes across it (parented to the building
    //     group — local coords subtract the parent position). Each gets its own
    //     height-gated collider; slivers are skipped. ---
    function addRemnant(a, b, ry0, ry1) {
      const fw = b - a; if (fw < 0.3) return;
      if (ry0 == null) ry0 = y0; if (ry1 == null) ry1 = y1;
      const rh = ry1 - ry0; if (rh < 0.18) return;
      const ucen = (a + b) / 2, ymid = (ry0 + ry1) / 2;
      const wx = horiz ? ucen : fixed, wz = horiz ? fixed : ucen;
      const bw = horiz ? fw : thick, bd = horiz ? thick : fw;
      const g = new THREE.BoxGeometry(bw, rh, bd);
      // the wall material carries vertexColors (fake-AO walls) — the remnant
      // geometry needs the colour attribute too or it samples black
      if (wmat && wmat.vertexColors) shadeGeo(g, ry0 <= 0.2);
      const m = new THREE.Mesh(g, wmat);
      // parent-local position = world minus parent offset (parent has y=0 offset)
      m.position.set(wx - px, ymid, wz - pz);
      m.castShadow = true; m.receiveShadow = true;
      if (parent) parent.add(m); else CBZ.scene.add(m);
      rec.extras.push(m);
      const col = { minX: wx - bw / 2, maxX: wx + bw / 2, minZ: wz - bd / 2, maxZ: wz + bd / 2, ref: m, y0: ry0, y1: ry1 };
      CBZ.colliderAdd(col); rec.remnCols.push(col); trackRemnCol(col);
      if (rec.wallWasLos && CBZ.losBlockers) { if (CBZ.losAdd) CBZ.losAdd(m); else CBZ.losBlockers.push(m); }
    }
    /* The neighbour form of addRemnant: hide a course that runs past the
       opening and rebuild the surviving run(s) from its OWN band, material and
       parent. Kept separate from addRemnant because that one is bound to the
       struck box's thickness/plane/material — a neighbour may be a different
       course entirely (a 0.45 m header where the rocket struck the sill). */
    let coursesCut = 0;
    function cutCourseMesh(o, oU0, oU1, keepL, keepR) {
      if (coursesCut >= 8) return;
      const src = o.ref;
      if (!src || src.visible === false || !src.material || !src.parent) return;
      if (o.y0 == null || o.y1 == null || o.y1 - o.y0 < 0.08) return;
      // Never cut a mesh that another live collider still depends on — the
      // same shared-ref test the wholly-inside branch makes before hiding.
      for (let k = 0; k < CBZ.colliders.length; k++) {
        if (CBZ.colliders[k] !== o && CBZ.colliders[k].ref === src) return;
      }
      const par = src.parent, ppx = par.position.x, ppz = par.position.z;
      const oFix = horiz ? (o.minZ + o.maxZ) / 2 : (o.minX + o.maxX) / 2;
      const oThk = Math.max(0.06, horiz ? (o.maxZ - o.minZ) : (o.maxX - o.minX));
      const rh = o.y1 - o.y0, ymid = (o.y0 + o.y1) / 2;
      const piece = function (a, b) {
        const fw = b - a; if (fw < 0.12) return;
        const ucen = (a + b) / 2;
        const wx = horiz ? ucen : oFix, wz = horiz ? oFix : ucen;
        const bw = horiz ? fw : oThk, bd = horiz ? oThk : fw;
        const g = new THREE.BoxGeometry(bw, rh, bd);
        if (src.material.vertexColors) shadeGeo(g, o.y0 <= 0.2);
        const m = new THREE.Mesh(g, src.material);
        m.position.set(wx - ppx, ymid, wz - ppz);
        m.castShadow = true; m.receiveShadow = true;
        par.add(m); rec.extras.push(m);
      };
      if (keepL) piece(oU0, u0);
      if (keepR) piece(u1, oU1);
      src.visible = false; rec.hidRefs.push(src);
      coursesCut++;
    }

    // Remnants belong to the STRUCK box, so they are clamped to its own extent
    // (su0/su1). With an ordnance-sized gap the opening routinely runs past
    // both ends of that box; the flanks then come out negative-width and
    // addRemnant skips them, which is correct — there is nothing of THIS box
    // left on that side. The neighbours the gap now covers are handled by the
    // opening sweep further down, each against its own geometry.
    addRemnant(minU, su0);                        // left flank
    addRemnant(su1, maxU);                        // right flank
    addRemnant(su0 - 0.01, su1 + 0.01, y0, v0);   // sill below the opening
    addRemnant(su0 - 0.01, su1 + 0.01, v1, y1);   // header above it

    // OPEN THE COLLIDER: splice the original wall AABB out + rebuild broadphase
    CBZ.colliderRemove(c);

    /* ---- CLEAR THE OPENING ------------------------------------------------
       OWNER, 2026-08-06: "you can shoot a window and walk through it, but if
       you shoot a building with an RPG the response is fake — you can't
       actually walk through it."  He is right, and this is why.

       Everything above removes exactly ONE collider: the wall box the search
       struck. A city facade is not one box, it is a STACK — measured on lot
       (-130,-778), the rocket struck the storey infill band (y 0.55..2.75,
       0.4 thin) and left standing, inside the hole it had just drawn:
         y 0..0.55   28 m long  <- the SILL run under the whole facade
         y 0.55..2.75 0.55 deep <- a pier stub in the opening
         y 0.55..2.75 0.07 thin <- a mullion across it
       Three of those four had `visible === false` already. So the player got a
       drawn hole, a lit room behind it, a fractured rim — and an INVISIBLE
       FORCE FIELD in the doorway, plus a 0.55 m sill lip that STEP_UP (0.45)
       refuses to climb. A walk from 2.5 m outside to 2.5 m inside stopped 38%
       of the way. That is the whole "fake response".

       So the opening is CLEARED, not just the one box: any collider living in
       THIS wall plane (never a structural pier a metre inside the building)
       whose band overlaps the opening is lifted out if it sits wholly inside,
       and CLIPPED to the surviving side(s) if it runs past — which is exactly
       what addRemnant already does for the struck wall, applied to its
       neighbours. Every edit is recorded on the rec so resetBreaches puts the
       facade back byte-for-byte on a new run. */
    /* WHAT LEAVES THE WORLD IS WHAT LANDS IN THE STREET. Every solid this carve
       takes out is recorded here as {box, mat} and handed to
       CBZ.debris.shatterBox below, which cuts it into real pieces. Nothing
       else mints debris for this event. See CONSERVATION OF MATTER. */
    rec.shed = [];
    const shedBox = (a, b, ry0, ry1, mat) => {
      if (!mat || b - a < 0.04 || ry1 - ry0 < 0.04) return;
      rec.shed.push({
        minX: horiz ? a : fixed - thick / 2, maxX: horiz ? b : fixed + thick / 2,
        minY: ry0, maxY: ry1,
        minZ: horiz ? fixed - thick / 2 : a, maxZ: horiz ? fixed + thick / 2 : b,
        mat: mat,
      });
    };
    // the struck course itself, clipped to the opening
    shedBox(Math.max(minU, u0), Math.min(maxU, u1), Math.max(y0, v0), Math.min(y1, v1), wmat);
    rec.clearedCols = [];      // lifted out whole (restored on reset)
    rec.clippedCols = [];      // {c, minX, maxX, minZ, maxZ} originals to restore
    rec.hidRefs = [];          // meshes hidden because they sat inside the hole
    const planeTol = thick / 2 + 0.35;   // "in this wall", not "behind it"
    // Only boxes in this wall plane across the opening can be swept: they are
    // the grid's boxes around it (a snapshot, so the edits below never skip
    // or revisit one), not a reverse walk of all ~142k.
    const clrU = (u0 + u1) / 2, clrR = Math.max((u1 - u0) / 2, planeTol) + 0.1;
    const clrList = CBZ.queryCollidersNear
      ? CBZ.queryCollidersNear(horiz ? clrU : fixed, horiz ? fixed : clrU, clrR, _carveClr).slice()
      : CBZ.colliders.slice();
    for (let ci = clrList.length - 1; ci >= 0; ci--) {
      const o = clrList[ci], oi = undefined;
      if (o === c || !o || rec.remnCols.indexOf(o) >= 0) continue;
      // A WALL THAT REFUSES TO BE BREACHED ALSO REFUSES TO BE DELETED BY ITS
      // NEIGHBOUR'S BREACH. Caught by tools/mode-engine-check.mjs the first run
      // after the opening was widened to ordnance size: the blast could not
      // carve the prison perimeter directly (1 m thick, over the 0.9 m limit)
      // but a carve on a wall NEAR it swept the perimeter collider out of the
      // opening — "PERIMETER BREACHED" through the side door.
      if (o.noBreach) continue;
      /* AND NEITHER DOES A LAMP POST. This sweep exists to clear the WALL
         SEGMENTS that sit inside the new opening — the sill course under it,
         the neighbouring facade boxes it now spans. It clears them by splicing
         the collider and hiding the mesh. A post standing on the pavement in
         front of the facade is within `planeTol` of the wall plane and is
         narrow enough to fall "wholly inside the hole", so a rocket into the
         shopfront behind it deleted the lamp as collateral — measured by
         tools/prop-blast-check.mjs, which caught a 7 m mast vanishing from a
         blast that never carved it. Same rule as the eligibility loop: a
         band-less collider that does not SPAN is street furniture, and street
         furniture is not part of the wall it happens to stand near. */
      if (o.y0 == null && o.y1 == null &&
          (CBZ.blastLaw ? CBZ.blastLaw.isProp(o, false) : Math.max(o.maxX - o.minX, o.maxZ - o.minZ) < POST_SPAN)) continue;
      const oFixed = horiz ? (o.minZ + o.maxZ) / 2 : (o.minX + o.maxX) / 2;
      if (Math.abs(oFixed - fixed) > planeTol) continue;
      // a heightless collider is full-height, so it always overlaps
      const oy0 = o.y0 == null ? -1e3 : o.y0, oy1 = o.y1 == null ? 1e3 : o.y1;
      if (oy1 <= v0 + 0.02 || oy0 >= v1 - 0.02) continue;
      const oU0 = horiz ? o.minX : o.minZ, oU1 = horiz ? o.maxX : o.maxZ;
      if (oU1 <= u0 + 0.02 || oU0 >= u1 - 0.02) continue;      // clear of the gap
      if (oU0 >= u0 - 0.02 && oU1 <= u1 + 0.02) {
        // wholly inside the hole — it goes, and so does its picture if that
        // mesh is not also carrying another live collider somewhere else.
        CBZ.colliderRemove(o, oi);
        rec.clearedCols.push(o);
        if (o.ref && o.ref.material && o.y0 != null && o.y1 != null && !(o.ref.material.transparent)) {
          shedBox(oU0, oU1, o.y0, o.y1, o.ref.material);          // it went; it falls
        }
        if (o.ref && o.ref.visible !== false && o.ref !== wall) {
          if (!refStillCarried(o.ref)) { o.ref.visible = false; rec.hidRefs.push(o.ref); }
        }
        continue;
      }
      // runs past the opening — keep whichever parts survive OUTSIDE it.
      // Both survivors must be real: clipping to a sliver (or, worse, to an
      // INVERTED box when the gap swallows one end) leaves an AABB whose min
      // exceeds its max, and the shared resolver treats that as a phantom wall
      // sitting exactly where the doorway is.
      const leftLen = u0 - oU0, rightLen = oU1 - u1;
      const keepL = leftLen > 0.12, keepR = rightLen > 0.12;
      if (!keepL && !keepR) {                                   // nothing outside worth keeping
        CBZ.colliderRemove(o, oi);
        rec.clearedCols.push(o);
        continue;
      }
      rec.clippedCols.push({ c: o, minX: o.minX, maxX: o.maxX, minZ: o.minZ, maxZ: o.maxZ });
      // A COURSE THAT MERELY GETS CLIPPED STILL DRAWS ACROSS THE HOLE. The
      // sweep above has always cut the physics of a neighbour that runs past
      // the opening and left its PICTURE whole — invisible on a facade of
      // 0.6 m segments (they land "wholly inside" and get hidden), glaring on
      // a curtain wall, where the sill and header are ONE box the full width
      // of the face: the blown-open bay kept a concrete curb across its floor
      // and a lintel across its head, and read as a big window. Cut the mesh
      // the same way the struck wall's is cut. Bounded so a huge opening over
      // a finely-segmented facade cannot mint meshes without limit.
      cutCourseMesh(o, oU0, oU1, keepL, keepR);
      if (o.ref && o.ref.material && !o.ref.material.transparent) {
        shedBox(Math.max(oU0, u0), Math.min(oU1, u1), o.y0, o.y1, o.ref.material);
      }
      if (keepL) {
        if (horiz) o.maxX = u0; else o.maxZ = u0;
        if (keepR) {                                            // both sides survive
          const cp = { minX: o.minX, maxX: o.maxX, minZ: o.minZ, maxZ: o.maxZ, ref: o.ref };
          if (o.y0 != null) cp.y0 = o.y0;
          if (o.y1 != null) cp.y1 = o.y1;
          if (o.noBreach) cp.noBreach = true;
          if (o.noStep) cp.noStep = true;
          if (horiz) { cp.minX = u1; cp.maxX = oU1; } else { cp.minZ = u1; cp.maxZ = oU1; }
          CBZ.colliderAdd(cp); rec.remnCols.push(cp); trackRemnCol(cp);
        }
      } else if (horiz) o.minX = u1; else o.minZ = u1;          // only the far side survives
      { const q = rec.clippedCols[rec.clippedCols.length - 1]; CBZ.colliderShrunk(o, q.minX, q.maxX, q.minZ, q.maxZ); }
    }
    carveDbg.gapU = [+u0.toFixed(2), +u1.toFixed(2)];
    carveDbg.gapV = [+v0.toFixed(2), +v1.toFixed(2)];
    carveDbg.cleared = rec.clearedCols.length;
    carveDbg.clipped = rec.clippedCols.length;
    // (the broadphase was edited in place above: colliderAdd/Remove/Shrunk)

    // window panes hanging on the carved band would float over the hole —
    // clear them silently (the carve's debris/replay-silence owns the moment;
    // cityGlassReset restores them with the wall on a new run)
    for (let i = 0; i < cityGlass.length; i++) {
      const gp = cityGlass[i];
      if (gp.shattered) continue;
      const gu = horiz ? gp.x : gp.z, gf = horiz ? gp.z : gp.x;
      if (Math.abs(gf - fixed) > thick / 2 + 0.5) continue;
      if (gu < u0 - 0.2 || gu > u1 + 0.2 || gp.y < v0 - 0.3 || gp.y > v1 + 0.3) continue;
      gp.shattered = true; shatteredPanes++; shatteredList.push(gp);
      if (gp.mesh) gp.mesh.visible = false; else paneShow(gp, false);
      if (gp.col) CBZ.colliderRemove(gp.col);
      for (let qi = crackQuads.length - 1; qi >= 0; qi--) {
        if (crackQuads[qi].gp === gp) {
          CBZ.scene.remove(crackQuads[qi].mesh);
          if (crackQuads[qi].mesh.geometry) crackQuads[qi].mesh.geometry.dispose();
          crackQuads.splice(qi, 1);
        }
      }
      // A PANE IS MATERIAL TOO. It leaves in the same instant the concrete
      // does, so it falls as ITS OWN glass rather than as more grey masonry —
      // which is why a curtain wall now sheds mostly glass and a brick pier
      // sheds mostly brick, with nobody tuning a ratio.
      const gm = (gp.mesh && gp.mesh.material) || (gp.proxy && gp.proxy.material) || (gp.pool && gp.pool.material) || glassMat();
      if (gm) rec.shed.push({
        minX: gp.x - gp.hw, maxX: gp.x + gp.hw,
        minY: gp.y - gp.hh, maxY: gp.y + gp.hh,
        minZ: gp.z - gp.hd, maxZ: gp.z + gp.hd,
        mat: gm, glass: true,
      });
    }
    // Clear wall cracks & world bullet holes that sat on the blown-out opening
    {
      const bx0 = horiz ? u0 - 0.15 : fixed - thick * 0.5 - 0.35;
      const bx1 = horiz ? u1 + 0.15 : fixed + thick * 0.5 + 0.35;
      const bz0 = horiz ? fixed - thick * 0.5 - 0.35 : u0 - 0.15;
      const bz1 = horiz ? fixed + thick * 0.5 + 0.35 : u1 + 0.15;
      const by0 = v0 - 0.15, by1 = v1 + 0.15;
      for (let ci = 0; ci < crackPool.length; ci++) {
        const cm = crackPool[ci];
        if (!cm.visible) continue;
        const p = cm.position;
        if (p.x >= bx0 && p.x <= bx1 && p.y >= by0 && p.y <= by1 && p.z >= bz0 && p.z <= bz1) cm.visible = false;
      }
      if (CBZ.bulletHolesClearInBox) CBZ.bulletHolesClearInBox(bx0, bx1, by0, by1, bz0, bz1);
    }
    // THE FAKE INTERIOR GOES WITH THE GLASS IT WAS BEHIND. city/interiorlight.js
    // parks one painted room-plane 0.18 m inside every opening; with the bay
    // blown out it stands in the hole as a flat tan billboard in front of the
    // real slabs. Box it out in world coords — a little slack on the wall axis
    // so the inset panel is inside the box, generous on the plane axes.
    /* FLUSH THE SHED. One place, after every removal this carve makes is known,
       so the budget can be spent across the real solids in proportion to how
       much of each actually went — a 0.55 m sill course gets a handful of
       cells, a two-storey brick pier gets the lion's share, and the total is
       bounded whatever the ordnance was. Glass dices finer than concrete
       because glass breaks smaller. */
    rec.debrisKey = "hole" + (++holeDebrisSeq);
    const shedBld = ownerRealB || ownerBld;
    if (ownerBld) (ownerBld._breachKeys || (ownerBld._breachKeys = [])).push(rec.debrisKey);
    if (ownerRealB && ownerRealB !== ownerBld) (ownerRealB._breachKeys || (ownerRealB._breachKeys = [])).push(rec.debrisKey);
    const shedFacade = shedBld ? shedBld.facade : null;
    if (CBZ.debris && rec.shed.length) {
      let vol = 0;
      for (const b of rec.shed) vol += (b.maxX - b.minX) * (b.maxY - b.minY) * (b.maxZ - b.minZ);
      const TOTAL = 44;
      const outN = { x: horiz ? 0 : outS, y: 0.15, z: horiz ? outS : 0 };
      const P = lawHole ? Math.min(2.6, Math.max(0.7, 0.9 * CBZ.blastLaw.cbrt(charge.W) + 0.5))
                        : Math.min(2.6, Math.max(0.7, (r || 1.3) * 0.7));
      /* A BLAST HAS TWO FACES. The skin the charge hit craters BACK toward it
         (near-face spall), and the far skin scabs off and is blown THROUGH
         (the jet, the shock, the gas). So a charged hole's solids are cut at
         the wall's mid-plane and each half flies its own way: some chunks land
         in the street at the shooter's feet, more inside the room. */
      const bSide = ((horiz ? z : x) - fixed) >= 0 ? 1 : -1;
      const nearN = { x: horiz ? 0 : bSide, y: 0.3, z: horiz ? bSide : 0 };
      const farN = { x: horiz ? 0 : -bSide, y: 0.12, z: horiz ? -bSide : 0 };
      const shedOne = function (b, budget, dir, skinMat) {
        CBZ.debris.shatterBox(b, skinMat || b.mat, {
          at: { x, y, z }, dir: dir, power: P,
          // what the wall is MADE of: a brick building sheds brick; civic /
          // fortified shells are stone and concrete; glass is glass
          kind: b.glass ? "glass" : skinMat ? undefined : (shedFacade === "brick" ? "brick" : (shedFacade === "civic" ? "rock" : undefined)),
          // the rim of surviving wall stays welded: a broken edge, not a saw cut
          keepEdge: b.glass ? 0 : 0.35,
          maxPieces: b.glass ? Math.min(budget, 14) : budget,
          owner: rec.debrisKey,
          grit: b.glass ? 1 : 0.8,
        });
      };
      for (const b of rec.shed) {
        const v = (b.maxX - b.minX) * (b.maxY - b.minY) * (b.maxZ - b.minZ);
        const share = vol > 0 ? v / vol : 0;
        const budget = Math.max(2, Math.round(TOTAL * share));
        // the face the player SEES: a shell course under a facade skin is
        // painted by that skin, so its pieces wear the skin of THIS face
        // (brick coursing, ashlar, stucco), never the shell's hidden tint
        let skinMat = null;
        if (!b.glass && shedBld && CBZ.cityIsShellMat(shedBld, b.mat)) {
          try { skinMat = CBZ.citySkin(shedBld, (b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2); } catch (e) { skinMat = null; }
        }
        const lo = horiz ? b.minZ : b.minX, hi = horiz ? b.maxZ : b.maxX;
        if (!lawHole || b.glass || hi - lo < 0.12) { shedOne(b, budget, lawHole ? farN : outN, skinMat); continue; }
        const mid = (lo + hi) / 2;
        const nearB = Object.assign({}, b), farB = Object.assign({}, b);
        if (horiz) { if (bSide > 0) { nearB.minZ = mid; farB.maxZ = mid; } else { nearB.maxZ = mid; farB.minZ = mid; } }
        else { if (bSide > 0) { nearB.minX = mid; farB.maxX = mid; } else { nearB.maxX = mid; farB.minX = mid; } }
        shedOne(nearB, Math.max(1, Math.round(budget * 0.4)), nearN, skinMat);
        shedOne(farB, Math.max(1, Math.round(budget * 0.6)), farN, skinMat);
      }
    }
    /* TELL THE LEDGER WHAT IS PHYSICALLY GONE.

       city/structural.js has carried a `severWidth` input since it was written
       — "METRES of the struck floor's load-bearing cross-section physically
       REMOVED. Geometry, not damage" — and it is the input its whole 9/11 model
       turns on: a sever takes a floor straight past its failure threshold, the
       yield latches how long the structure has left, and collapse.js runs the
       grammar. Nothing in the game had ever set it. MEASURED: eighteen rockets
       through the base of a 52-storey tower, `sever: 0.000`.

       The carve is the only code that knows. It is opening a hole of a known
       width in a known face of a known storey, so it accumulates that width per
       floor per face on the shell and reports the RUNNING TOTAL — which is what
       makes "keep shooting the bottom until it comes down" a real sentence
       rather than a wish. Damage is not double-counted: the ordnance row that
       caused this carve was already priced by the bus, and this call carries
       amount 0 and geometry only. */
    const shell = (parent && parent.userData && parent.userData.bld) || null;
    if (shell && CBZ.structure && CBZ.structure.hit && !opts.quiet && !opts.storey) {
      const sFH = shell.FH > 0 ? shell.FH : 4.1;
      const vMid = (v0 + v1) / 2;
      const k = Math.max(0, Math.floor(vMid / sFH));
      const open = (shell._openW || (shell._openW = {}));
      open[k] = (open[k] || 0) + (u1 - u0);
      /* RESOLVE IT AGAINST THE WHOLE FLOOR, NOT THE FACE WE HIT. Handing over a
         raw severWidth lets structural.js divide by the cross-section
         PERPENDICULAR TO TRAVEL — which is right for an airframe flying through
         a tower and wrong for a man with a rocket launcher standing on one
         pavement. MEASURED against the engine's own constants: one face as the
         denominator condemns a 52-storey tower after TWO full-width carves; the
         floor's real load-bearing run, 2*(w+d), takes EIGHT. Eight is a
         magazine emptied into the base, which is the thing being asked for;
         two is a stray rocket levelling a skyscraper.
         So we pass the fraction pre-resolved (the API takes either), and it
         accumulates across every face of that storey — because it does not
         matter which side you stand on, it matters how much of the floor is
         gone. */
      const perim = 2 * ((shell.w > 0 ? shell.w : 10) + (shell.d > 0 ? shell.d : 10));
      const sev = Math.min(1, open[k] / Math.max(8, perim));
      const wx = horiz ? (u0 + u1) / 2 : fixed, wz = horiz ? fixed : (u0 + u1) / 2;
      try {
        CBZ.structure.hit(wx, vMid, wz, 0, {
          kind: "breach", sever: sev,
          dirx: horiz ? 0 : outS, dirz: horiz ? outS : 0,
          byPlayer: !!opts.byPlayer,
        });
      } catch (e) {}
    }
    if (CBZ.cityInteriorGlowClearBox) {
      const gTol = thick / 2 + 0.85;
      const gMinX = horiz ? u0 - 0.3 : fixed - gTol, gMaxX = horiz ? u1 + 0.3 : fixed + gTol;
      const gMinZ = horiz ? fixed - gTol : u0 - 0.3, gMaxZ = horiz ? fixed + gTol : u1 + 0.3;
      try {
        rec.glowCleared = CBZ.cityInteriorGlowClearBox(gMinX, gMaxX, v0 - 0.4, v1 + 0.4, gMinZ, gMaxZ);
      } catch (e) {}
    }

    /* ---- WHAT IS BEHIND THE HOLE ------------------------------------------
       (1) opts.open (a window carve) and a curtain-wall bay: a real interior is
           already behind it — no dress at all.
       (2) a free-standing slab or anything prop-sized: nothing is behind it —
           no dress (gta6-props-are-not-walls: the lamp-post "glowing room").
       (3) a BLAST hole: a charred pocket. One soot-lined box you look into,
           Lambert-lit like the wall around it (dark at night, because it is),
           and the reinforcement the blast exposed hanging off the header. The
           old prefab — full-bright cream liner, glowing ceiling slab, box
           furniture, warm spill — is gone: the owner filmed it as a "glowing
           fake wall" and it was never what a blast leaves. */
    const gapU = u1 - u0, gapCen = (u0 + u1) / 2;
    if (opts.open || curtain) {
      cityBreaches.push(rec);
      return rec;
    }
    if (freeStanding || propSized()) {
      cityBreaches.push(rec);
      return rec;
    }
    // a blast pocket is as deep as the wound is wide (a 0.7 m rocket hole does
    // not open onto a 2.6 m stage set); a gutted bay shows the room
    const dep = opts.dep != null ? opts.dep
      : (opts.storey ? 2.6 : Math.min(2.6, Math.max(0.9, gapU * 1.3)));
    const floorY = opts.storey ? y0 : v0;
    const podV0 = Math.min(v0, floorY), podV1 = v1 + 0.2;
    const podCen = (podV0 + podV1) / 2, podH = podV1 - podV0;
    const inCtr = fixed - outS * (dep - thick) / 2;    // pocket centred inward from the outer plane
    const addPart = function (m) {
      m.castShadow = false; m.receiveShadow = false;
      if (parent) parent.add(m); else CBZ.scene.add(m);
      rec.extras.push(m);
      return m;
    };
    const im = addPart(new THREE.Mesh(
      new THREE.BoxGeometry(horiz ? gapU + 0.2 : dep, podH, horiz ? dep : gapU + 0.2),
      sootMat()));
    im.position.set((horiz ? gapCen : inCtr) - px, podCen, (horiz ? inCtr : gapCen) - pz);
    {
      // exposed reinforcement: bars torn out of the broken header, sized to the
      // wound (a small hole shows one or two, a gutted bay a row of them) —
      // merged into ONE mesh, so a hole costs two draws (pocket + steel)
      const nBar = Math.max(1, Math.min(5, Math.round(gapU * 1.4)));
      const pos = [], nrm = [];
      const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
      for (let bi = 0; bi < nBar; bi++) {
        const bl = 0.25 + Math.random() * Math.min(0.8, gapU * 0.5);
        const along = (Math.random() - 0.5) * gapU * 0.8;
        const bx = horiz ? gapCen + along : fixed + outS * (thick / 2 - 0.08);
        const bz = horiz ? fixed + outS * (thick / 2 - 0.08) : gapCen + along;
        const g = new THREE.BoxGeometry(0.03, bl, 0.03).toNonIndexed();
        _e.set((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5);
        g.applyMatrix4(_m4.compose(_v.set(bx - px, v1 - bl / 2 + 0.04, bz - pz), _q.setFromEuler(_e), _s));
        const pa = g.attributes.position.array, na = g.attributes.normal.array;
        for (let k = 0; k < pa.length; k++) { pos.push(pa[k]); nrm.push(na[k]); }
        g.dispose();
      }
      const bars = new THREE.BufferGeometry();
      bars.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      bars.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
      addPart(new THREE.Mesh(bars, rebarMat()));
    }

    cityBreaches.push(rec);
    return rec;

    // Is the thing we just carved PROP-SIZED rather than a building? A hoisted
    // function so the free-standing early-out above can call it. Returns false
    // fast for any wall long enough to be architecture on its own (the whole
    // city-facade path), so the Box3 traversal only ever runs on the short,
    // suspicious boxes — a lamp mast, a fence post, a sign.
    function propSized() {
      if (len >= 3.0) return false;              // a 3 m run is a wall, whatever it hangs off
      if (!parent || !carveBounds) return false;
      /* CHEAP ANSWER FIRST. A city facade is a RUN of short segments, so
         `len < 3` is the COMMON case here, not the exotic one — and the bounds
         traversal below walks a whole building's mesh tree. A building group
         carries a collider per wall box per storey per face; a prop group
         carries its own post and nothing else. Counting siblings is one pass
         over a flat array with an early-out, so the ordinary facade carve
         answers "yes, a building" almost immediately and never pays for the
         traversal. Only the genuinely ambiguous few reach the Box3. */
      let sib = 0;
      for (let i = 0; i < CBZ.colliders.length; i++) {
        const o = CBZ.colliders[i];
        if (o !== c && o.ref && o.ref.parent === parent && ++sib >= 4) return false;
      }
      try {
        carveBounds.setFromObject(parent);
        if (carveBounds.isEmpty && carveBounds.isEmpty()) return false;
        const bw = carveBounds.max.x - carveBounds.min.x;
        const bd = carveBounds.max.z - carveBounds.min.z;
        if (!isFinite(bw) || !isFinite(bd)) return false;
        carveDbg.parentFootprint = [+bw.toFixed(2), +bd.toFixed(2)];
        return Math.min(bw, bd) < 3.0;           // narrower than a corridor = furniture
      } catch (e) { return false; }
    }

  }
  // PUBLIC primitive for city/fracture.js (ledger/caps/persistence live there).
  // (a carve near a shell whose upper storeys are parked wakes them first: the
  // wall it is aimed at has to be in the broadphase to be found)
  CBZ.cityCarveWall = function (x, y, z, r, opts) {
    if (CBZ.cityShellsWakeNear) { try { CBZ.cityShellsWakeNear(x, z, (r || 1.2) + 4); } catch (e) {} }
    return carveHole(x, y, z, r, opts);
  };

  /* ---- DOWNTOWN STREAMS ON A PHONE: A FAR SHELL'S STRUCTURE IS DATA -------
     Every structural box of a shell (the facade's piers, sills and lintels,
     the parapets, the partitions: ~67 a storey) is a THREE.Mesh that
     core/batch.js keeps INVISIBLE once its drawn copy is merged into the
     shell's buffer: line of sight (core/losgrid.js) reads its box and hands
     it back as the hit, the carve keys the wall's slice of the merged shell
     by it (CBZ.batchWallSliceOf), the collapse reads it, the bullet decals
     ride its collider's ref. ~20.6k of them at the downtown spawn on the
     phone profile, ~0.9 KB of JS each, every one of them in the scene graph.
     Round six took the upper storeys' COLLIDERS out of the broadphase for a
     far shell (four outer boxes stood in); the meshes stayed.

     MEASURED, round seven (phone profile, downtown spawn): the 36 downtown
     lots all stand within 200 m of the spawn (the core grid is ~440 m
     across), so streaming them by the 380 m fog unbuilds nothing there. What
     a far shell holds that nobody can see or reach is its hidden structure,
     so that is what streams, by distance, both ways, per BAND (0: above the
     street storey, 1: the street storey):

     OUT (band 0 when the player and the eye are both past PARK_M; band 1
     past the ground fog's end + FAR_PAD): the band's colliders leave the
     broadphase (four outer boxes stand in), then its hidden piece meshes
     leave the scene, a chunk at a time: each piece becomes a row of numbers
     (geometry, material, transform, flags, parent, its collider records,
     its merged-shell slice), and the chunk's line-of-sight boxes join ONE
     invisible stand-in mesh that takes over the pieces' own grid slots
     (CBZ.losSwapOut): a ray meets exactly the walls, openings and floors it
     met before; only the hit's object is the stand-in.
     IN: the pieces are made again from their rows, chunk by chunk from
     PREWET_M (the same geometry, material, transform, name and flags under
     the same parent, the same collider records pointing at them, the same
     merged-shell slice, the same LOS boxes in the same grid slots:
     CBZ.losSwapIn), and inside UNPARK_M the colliders return. Whatever has
     to be whole NOW is made whole at once: inside UNPARK_M (checked for
     every shell every tick: a teleport, a respawn), and whenever a carve, a
     collapse or a tool asks (CBZ.cityShellWake / cityShellsWakeNear). A
     shell a carve or a collapse woke stays whole for good (its carved and
     collapsed state is the real pieces'); one torn down (core/batch.js
     batchHideGroup: demolition, a strike, a collapse's swap) is left exactly
     as it is until it is put back (batchShowGroup). While out, b.colliders
     and b.losMeshes hold the stand-ins in place of what left, so a teardown
     takes them down and a restore puts them back.
     Switches (both live): ?cfg_PHONE_DOWNTOWN_STREAM=0 is round six exactly
     (upper colliders parked, every piece kept); ?cfg_PHONE_SHELL_PARK=0
     parks nothing. */
  const PARK_M = 135, PREWET_M = 128, UNPARK_M = 115, SHELL_SCAN = 10, FAR_PAD = 40, FAR_HYST = 20;
  /* THE WORK IS SPREAD. The plan (who should be what) runs at 4 Hz; what is
     under way (colliders out a slice at a time, pieces out a chunk at a time,
     the pre-wet) goes on EVERY frame within FRAME_BUDGET_MS, so a tower's
     2,800 pieces leave over a couple of seconds of frames, never in one. */
  const PARK_BUDGET_MS = 4, FRAME_BUDGET_MS = 2.5, COL_CHUNK = 300, PIECE_CHUNK = 120;
  // (the broadphase edit is paid at the flush, ~16 us a box at CPU 4x: a frame takes out at most DROP_CAP)
  const DROP_CAP = 400;
  function room(E, until) { return until === Infinity || (performance.now() < until && E.drop.size < DROP_CAP); }
  const SHELL_UD = Object.freeze({});
  const SHELL_MAT = Object.freeze({ transparent: false, opacity: 1, visible: true });
  function ShellRef(group) { this.parent = group; }
  ShellRef.prototype.isShellRef = true;
  ShellRef.prototype.visible = false;
  ShellRef.prototype.name = "shell-proxy";
  ShellRef.prototype.material = SHELL_MAT;
  ShellRef.prototype.userData = SHELL_UD;
  const shellPark = { root: null, list: [], cursor: 0, st: new Map(), busy: new Set(),
    stats: { parked: 0, unparked: 0, colsOut: 0, dried: 0, wetted: 0, woken: 0, worstMs: 0, lastMs: 0, maxMs: { plan: 0, dry: 0, wet: 0, cols: 0, flush: 0 } } };
  function noteMs(k, t0) { const ms = performance.now() - t0, M = shellPark.stats.maxMs; if (ms > M[k]) M[k] = +ms.toFixed(1); }
  // the colliders out with a parked band (cityGlassReset leaves those to the band)
  const parkedCols = new WeakSet();
  function shellOn() {
    return !!(CBZ.isMobileDevice && CBZ.CONFIG.PHONE_SHELL_PARK !== false && CBZ.game && CBZ.game.mode === "city" && CBZ.colliderRemoveMany && CBZ.colliderAddMany);
  }
  function streamOn() { return CBZ.CONFIG.PHONE_DOWNTOWN_STREAM !== false && !!CBZ.losSwapOut && !!CBZ.batchWallSliceSet; }
  function inScene(o) { let r = o; while (r && r.parent) r = r.parent; return r === CBZ.scene; }
  // the shells inside a streamed job are the streamer's to park (core/citystream.js)
  function jobTops() {
    const s = new Set(), J = CBZ.streamJobs || [];
    for (let i = 0; i < J.length; i++) { const objs = J[i].objs; if (objs) for (let k = 0; k < objs.length; k++) if (objs[k] && objs[k].o) s.add(objs[k].o); }
    return s;
  }
  function shellOfRef(ref) {
    for (let p = ref, n = 0; p && n < 8; p = p.parent, n++) if (p.userData && p.userData.bld) return p.userData.bld;
    return null;
  }
  // remove the members of `set` from `arr` in place; the removed, in order
  function takeFrom(arr, set) {
    const out = [];
    if (!arr) return out;
    let w = 0;
    for (let i = 0; i < arr.length; i++) { const v = arr[i]; if (set.has(v)) out.push(v); else arr[w++] = v; }
    arr.length = w;
    return out;
  }
  function hasKeys(o) { for (const k in o) return true; return false; }
  function newBand(cols) { return { cols: cols, outN: 0, inB: [], chunks: [], pend: null, pi: 0, dried: false }; }
  // the outer shell is an axis-aligned box: only such a shell can be parked
  function parkable(b) {
    if (!b || !b.group || !(b.storeys >= 2) || !(b.FH > 0)) return false;
    const e = b.group.rotation, s = b.group.scale;
    if (Math.abs(e.y) > 1e-4 || Math.abs(e.x) > 1e-4 || Math.abs(e.z) > 1e-4) return false;
    return !(Math.abs(s.x - 1) > 1e-6 || Math.abs(s.y - 1) > 1e-6 || Math.abs(s.z - 1) > 1e-6);
  }
  // which of `shells` owns each parkable collider of `cols`, by band
  function indexInto(shells, cols) {
    const byShell = new Map(), owner = new Map(), doors = new Set();
    for (const b of shells) {
      byShell.set(b, [[], []]);
      for (const c of b.colliders || []) if (c && !c.ref) owner.set(c, b);
      for (const dr of b.doors || []) if (dr && dr.col) doors.add(dr.col);
    }
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c.y0 == null || c.y1 == null || c._cbzSub || c._cbzS || c.mover || doors.has(c)) continue;
      let b = null;
      if (!c.ref) b = owner.get(c) || null;
      else if (c.ref.isGlassRef || (c.ref.isMesh && c.ref.visible === false)) b = shellOfRef(c.ref);
      if (!b) continue;
      const L = byShell.get(b);
      if (L) L[c.y0 < b.FH - 0.05 ? 1 : 0].push(c);
    }
    byShell.forEach(function (L, b) {
      if (L[0].length < 24) return;
      let g0 = 0;
      for (const c of L[1]) if (c.y0 < g0) g0 = c.y0;
      shellPark.list.push(b);
      shellPark.st.set(b, { b: b, bands: [newBand(L[0]), newBand(L[1])], ground: g0, shell: null, shellY: null,
        tg: null, never: false, down: false, away: false, level: 0 });
    });
  }
  // the boot's shells: one walk over the broadphase, once
  function indexShells() {
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    const shells = (root && root.userData && root.userData.shells) || [];
    const tops = jobTops(), mine = [];
    for (const b of shells) {
      if (!parkable(b)) continue;
      let streamed = false;
      if (!lodged.has(b)) for (let p = b.group; p; p = p.parent) if (tops.has(p)) { streamed = true; break; }
      if (!streamed && inScene(b.group)) mine.push(b);
    }
    shellPark.list = []; shellPark.busy.clear();
    indexInto(mine, CBZ.colliders);
    shellPark.root = root;
  }
  /* A SHELL WITH A JOB OF ITS OWN (core/citystream.js streamParkPruned: a
     building the boot stood past the keep circle) is parked here too while it
     stands. It was skipped as the streamer's, so on a phone that started away
     from downtown every hidden piece of every downtown shell stayed a mesh:
     13,000 more in the scene than the same street has from a downtown start.
     The streamer says when it stands (cityShellStands, with its colliders) and
     when it leaves (cityShellLeaves). A shell leaves as it is, pieces out or
     not, and stands again the same way: both hand back its stand-in boxes,
     which live in the broadphase for as long as it stands. */
  const lodged = new Set();
  CBZ.cityShellStands = function (b, cols) {
    if (!b) return null;
    lodged.add(b);
    let S = shellPark.st.get(b);
    if (!S && shellPark.root && shellOn() && parkable(b)) { indexInto([b], cols || []); S = shellPark.st.get(b); }
    if (!S) return null;
    S.away = false;
    if (S.wakeOnReturn) { S.wakeOnReturn = false; Promise.resolve().then(function () { wake(S); }); }
    return S.shell;
  };
  CBZ.cityShellLeaves = function (b) {
    const S = b && shellPark.st.get(b);
    if (!S) return null;
    S.away = true;
    for (const B of S.bands) { B.pend = null; B.pi = 0; }
    shellPark.busy.delete(S);
    return S.shell;
  };
  // out of the broadphase with a parked band (its shell's stand-in boxes are in)
  CBZ.cityShellColOut = function (c) { return parkedCols.has(c); };
  function outerShell(b, y0) {
    const T = Math.max(0.2, b.wt || 0.3), x0 = b.ox - b.w / 2, x1 = b.ox + b.w / 2, z0 = b.oz - b.d / 2, z1 = b.oz + b.d / 2;
    const y1 = (b.h || b.storeys * b.FH) + (b.parapetH || 1);
    const ref = new ShellRef(b.group);
    const box = function (a, c, e, f) { return { minX: a, maxX: c, minZ: e, maxZ: f, y0: y0, y1: y1, ref: ref, noBreach: true, noCam: true, noStep: true, _shellProxy: true }; };
    return [box(x0, x1, z0, z0 + T), box(x0, x1, z1 - T, z1), box(x0, x0 + T, z0, z1), box(x1 - T, x1, z0, z1)];
  }
  function rectD2(b, x, z) {
    const dx = Math.max(0, Math.abs(x - b.ox) - b.w / 2), dz = Math.max(0, Math.abs(z - b.oz) - b.d / 2);
    return dx * dx + dz * dz;
  }
  // one tick's collider edits, applied together (each bulk edit walks the broadphase once)
  function newEdit() { return { drop: new Set(), addNew: [], addBack: [] }; }
  function flushEdit(E) {
    const t0 = performance.now();
    // a collider taken out and put back inside one edit never left
    const back = [];
    for (const c of E.addBack) { if (E.drop.has(c)) E.drop.delete(c); else back.push(c); }
    if (E.drop.size) shellPark.stats.colsOut += CBZ.colliderRemoveMany(E.drop);
    if (back.length) CBZ.colliderAddMany(back);
    if (E.addNew.length) CBZ.colliderAddMany(E.addNew.filter(function (c) { return !E.drop.has(c); }));
    noteMs("flush", t0);
  }
  // a slice of a band's colliders leaves the broadphase and the shell's own list
  function colsOutStep(S, k, E, max) {
    const t0 = performance.now();
    const B = S.bands[k], L = B.cols, end = Math.min(L.length, B.outN + max), set = new Set();
    for (let i = B.outN; i < end; i++) { const c = L[i]; E.drop.add(c); parkedCols.add(c); set.add(c); }
    const took = takeFrom(S.b.colliders, set);
    for (const c of took) B.inB.push(c);
    B.outN = end;
    noteMs("cols", t0);
  }
  // ... and all of them come back as they were: one a carve took down, a
  // collapse filed, a pane that burst meanwhile, or whose mesh left the
  // shell, stays out
  function colsIn(S, k, E) {
    const B = S.bands[k], b = S.b, dead = new Set();
    if (!B.outN) return;
    for (const gp of b.windows || []) if (gp && gp.shattered && gp.col) dead.add(gp.col);
    for (let i = 0; i < B.outN; i++) {
      const c = B.cols[i];
      parkedCols.delete(c);
      if (c._cbzGone || c._cbzSub || c._out || dead.has(c)) continue;
      const r = c.ref;
      if (r && (r._breached || (r.isMesh && !r.parent))) continue;
      E.addBack.push(c);
    }
    const BC = b.colliders;
    for (const c of B.inB) BC.push(c);
    B.inB = []; B.outN = 0;
  }
  // the four outer boxes from y0 (null: none), in place of the old
  function standIns(S, y0, E) {
    if (S.shellY === y0) return;
    const b = S.b;
    if (S.shell) {
      const old = new Set(S.shell);
      old.forEach(function (c) { E.drop.add(c); });
      takeFrom(b.colliders, old);
      S.shell = null;
    }
    S.shellY = y0;
    if (y0 == null) return;
    S.shell = outerShell(b, y0);
    for (const c of S.shell) { E.addNew.push(c); b.colliders.push(c); }
  }

  /* THE PIECES AS DATA. A piece is a hidden mesh of the shell's structure:
     merged into the shell's buffer (it has a slice), nothing interactive on
     it (no userData), not a floor slab (city/elevators.js carves those by
     their records), axis-aligned, wholly in the band, every collider that
     names it out with the band, and, when it blocks sight, a plain box the
     grid files as such. Anything else stays a mesh. */
  let _proxyGeo = null;
  const _pbb = new THREE.Box3(), _pmw = new THREE.Matrix4();
  function proxyGeo() { return _proxyGeo || (_proxyGeo = new THREE.BoxGeometry(1, 1, 1)); }
  function makeProxy(b, boxes, mat, k) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < boxes.length; i += 6) {
      if (boxes[i] < x0) x0 = boxes[i]; if (boxes[i + 1] < y0) y0 = boxes[i + 1]; if (boxes[i + 2] < z0) z0 = boxes[i + 2];
      if (boxes[i + 3] > x1) x1 = boxes[i + 3]; if (boxes[i + 4] > y1) y1 = boxes[i + 4]; if (boxes[i + 5] > z1) z1 = boxes[i + 5];
    }
    const g = b.group, m = new THREE.Mesh(proxyGeo(), mat);
    m.name = k ? "shell-street-standin" : "shell-storeys-standin";
    m.visible = false; m.castShadow = false; m.receiveShadow = false;
    // its own box is the chunk's bounds (what a plain raycast sees with the grid off)
    m.position.set((x0 + x1) / 2 - g.position.x, (y0 + y1) / 2 - g.position.y, (z0 + z1) / 2 - g.position.z);
    m.scale.set(Math.max(0.01, x1 - x0), Math.max(0.01, y1 - y0), Math.max(0.01, z1 - z0));
    m.updateMatrix(); m.matrixAutoUpdate = false;
    m._losBoxes = boxes;
    g.add(m);
    m.matrixWorld.multiplyMatrices(g.matrixWorld, m.matrix);
    return m;
  }
  // which pieces of band k can leave (its colliders all out already)
  function planDry(S, k, E) {
    const t0 = performance.now();
    const b = S.b, g = b.group, cut = b.FH - 0.05, B = S.bands[k];
    g.updateWorldMatrix(true, true);
    // every collider record naming a mesh of this shell, and whether all of them are out with this band
    const parked = new Set(B.cols), byRef = new Map();
    const note = function (c, ok) {
      const r = c && c.ref;
      if (!r || !r.isMesh) return;
      let e = byRef.get(r);
      if (!e) byRef.set(r, e = { cols: [], ok: true });
      if (e.cols.indexOf(c) < 0) e.cols.push(c);
      if (!ok) e.ok = false;
    };
    for (const c of B.cols) note(c, true);
    for (const c of b.colliders) if (!parked.has(c)) note(c, false);
    for (const c of S.bands[1 - k].cols) if (!parked.has(c)) note(c, false);
    const slab = new Set();
    for (const fs of (b.floorSlabs || []).concat(b.roofSlab ? [b.roofSlab] : [])) for (const pc of (fs && fs.pieces) || []) if (pc.mesh) slab.add(pc.mesh);
    const carved = g.userData && g.userData.carvedSlabs;
    if (carved) for (const m of carved) slab.add(m);
    const own = new Set(b.losMeshes || []), may = new Set(), los = new Set();
    const R = CBZ.batchRangesOf ? CBZ.batchRangesOf(g) : null, wallsOf = new Map();
    if (R) for (const e of R) if (e && e.walls) for (const w of e.walls) { let a = wallsOf.get(w); if (!a) wallsOf.set(w, a = []); a.push(e); }
    const pend = [];
    g.traverse(function (m) {
      if (!m.isMesh || m.isInstancedMesh || m.visible !== false || m._losBoxes) return;
      const ud = CBZ.dataOf ? CBZ.dataOf(m) : m.userData;
      if (!((ud && hasKeys(ud)) || slab.has(m) || !CBZ.batchWallSliceOf(m))) may.add(m);
    });
    // (which of them block sight: the list is gone through once. A set of all of it, tens of thousands, was made for every house)
    if (may.size) for (const m of CBZ.losBlockers || []) if (may.has(m)) los.add(m);
    may.forEach(function (m) {
      const e = byRef.get(m), isLos = los.has(m);
      if (e ? !e.ok : !isLos) return;
      const me = (CBZ.worldOf ? CBZ.worldOf(m, _pmw) : m.matrixWorld).elements;      // (core/piece.js)
      if (Math.abs(me[1]) > 1e-6 || Math.abs(me[2]) > 1e-6 || Math.abs(me[4]) > 1e-6 || Math.abs(me[6]) > 1e-6 ||
          Math.abs(me[8]) > 1e-6 || Math.abs(me[9]) > 1e-6 || !(me[0] > 0 && me[5] > 0 && me[10] > 0)) return;
      const geo = m.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) return;
      if (isLos) {
        if (!(geo.parameters && geo.parameters.width != null)) return;         // the grid files plain boxes only
        const mt = Array.isArray(m.material) ? m.material[0] : m.material;
        if (mt && (mt.side || 0) !== 0) return;
      }
      if (!geo.boundingBox) geo.computeBoundingBox();
      if ((me[13] + geo.boundingBox.min.y * me[5] >= cut) !== (k === 0)) return;
      for (let p = m.parent; p && p !== g; p = p.parent) if (p.userData && (p.userData.mover || p.userData.dynamic)) return;
      pend.push({ m: m, cols: e ? e.cols : null, walls: wallsOf.get(m) || null, los: isLos, own: own.has(m) });
    });
    B.pend = pend; B.pi = 0; B.dried = false;
    noteMs("plan", t0);
  }
  // the next chunk of planned pieces leaves the scene
  function dryStep(S, k, E, max) {
    const t0 = performance.now();
    const b = S.b, B = S.bands[k], P = B.pend, i0 = B.pi, n = Math.min(P.length - i0, max);
    B.pi += n;
    if (B.pi >= P.length) { B.pend = null; B.pi = 0; B.dried = true; }
    if (n <= 0) return 0;
    const T = new Float64Array(n * 10), geo = new Array(n), mat = new Array(n), par = new Array(n), name = new Array(n);
    const fl = new Uint8Array(n), slice = new Array(n), walls = new Array(n), cols = new Array(n);
    let extra = null;
    const losP = [], boxes = [], vol = new Map(), gone = new Set(), ents = new Set();
    for (let i = 0; i < n; i++) {
      const it = P[i0 + i], m = it.m, o = i * 10, small = !!CBZ.pieceRow && CBZ.pieceRow(m, T, o);
      if (!small) {
        const p = m.position, q = m.quaternion, s = m.scale;
        T[o] = p.x; T[o + 1] = p.y; T[o + 2] = p.z; T[o + 3] = q.x; T[o + 4] = q.y; T[o + 5] = q.z; T[o + 6] = q.w;
        T[o + 7] = s.x; T[o + 8] = s.y; T[o + 9] = s.z;
      }
      geo[i] = m.geometry; mat[i] = m.material; par[i] = m.parent; name[i] = m.name;
      fl[i] = (m.castShadow ? 1 : 0) | (m.receiveShadow ? 2 : 0) | (it.los ? 4 : 0) | (m.matrixAutoUpdate ? 8 : 0) |
        (m.frustumCulled ? 16 : 0) | (m.matrixWorldAutoUpdate !== false ? 32 : 0) | (it.own ? 64 : 0);
      if (m.renderOrder || !small && m.layers.mask !== 1) (extra || (extra = {}))[i] = [m.renderOrder, m.layers.mask];
      slice[i] = CBZ.batchWallSliceOf(m);
      walls[i] = it.walls; cols[i] = it.cols;
      if (it.walls) for (const e of it.walls) ents.add(e);
      gone.add(m);
      if (it.los) {
        losP.push(m);
        _pbb.copy(m.geometry.boundingBox).applyMatrix4(CBZ.worldOf ? CBZ.worldOf(m, _pmw) : m.matrixWorld);
        boxes.push(_pbb.min.x, _pbb.min.y, _pbb.min.z, _pbb.max.x, _pbb.max.y, _pbb.max.z);
        vol.set(m.material, (vol.get(m.material) || 0) + (_pbb.max.x - _pbb.min.x) * (_pbb.max.y - _pbb.min.y) * (_pbb.max.z - _pbb.min.z));
      }
      P[i0 + i] = null;
    }
    // the pieces leave every list that names them
    let proxy = null;
    if (losP.length) {
      let best = null, bv = -1;
      vol.forEach(function (v, mt) { if (v > bv) { bv = v; best = mt; } });
      proxy = makeProxy(b, new Float64Array(boxes), Array.isArray(best) ? best[0] : best, k);
      CBZ.losSwapOut(losP, proxy);
    }
    if (b.losMeshes) { takeFrom(b.losMeshes, gone); if (proxy) b.losMeshes.push(proxy); }
    ents.forEach(function (e) { takeFrom(e.walls, gone); });
    for (let i = 0; i < n; i++) if (cols[i]) for (const c of cols[i]) c.ref = null;
    new Set(par).forEach(function (p) { p.children = p.children.filter(function (c) { return !gone.has(c); }); });
    gone.forEach(function (m) { m.parent = null; });
    B.chunks.push({ n: n, T: T, geo: geo, mat: mat, par: par, name: name, fl: fl, slice: slice, walls: walls, cols: cols, extra: extra, proxy: proxy });
    shellPark.stats.dried++;
    noteMs("dry", t0);
    return n;
  }
  // ... and the last chunk out is made again from its rows
  function wetStep(S, k, E) {
    const t0 = performance.now();
    const B = S.bands[k], R = B.chunks.pop();
    if (!R) return 0;
    B.dried = false;
    const b = S.b, n = R.n, T = R.T, losP = [], ownP = [];
    for (let i = 0; i < n; i++) {
      const o = i * 10, f = R.fl[i], p = R.par[i], back = CBZ.pieceBack ? CBZ.pieceBack(R.geo[i], R.mat[i], T, o) : null, m = back || new THREE.Mesh(R.geo[i], R.mat[i]);
      if (m.name !== R.name[i]) m.name = R.name[i];
      if (!back) { m.position.set(T[o], T[o + 1], T[o + 2]); m.quaternion.set(T[o + 3], T[o + 4], T[o + 5], T[o + 6]); m.scale.set(T[o + 7], T[o + 8], T[o + 9]); }
      m.castShadow = !!(f & 1); m.receiveShadow = !!(f & 2); if (m.frustumCulled !== !!(f & 16)) m.frustumCulled = !!(f & 16);
      const x = R.extra && R.extra[i];
      m.visible = false;
      // the matrices are set here, never left to a frame (static subtrees may skip the walk). A piece makes them when it is asked
      if (!back) m.updateMatrix();
      if (m.matrixAutoUpdate !== !!(f & 8)) m.matrixAutoUpdate = !!(f & 8);
      if (m.matrixWorldAutoUpdate !== !!(f & 32)) m.matrixWorldAutoUpdate = !!(f & 32);
      p.add(m);
      if (!back) m.matrixWorld.multiplyMatrices(p.matrixWorld, m.matrix);
      if (x) { m.renderOrder = x[0]; m.layers.mask = x[1]; }
      if (R.slice[i]) CBZ.batchWallSliceSet(m, R.slice[i]);
      if (R.walls[i]) for (const e of R.walls[i]) e.walls.push(m);
      if (R.cols[i]) { for (const c of R.cols[i]) c.ref = m; if (CBZ.colliderRefSay) CBZ.colliderRefSay(m); }
      if (f & 4) losP.push(m);
      if (f & 64) ownP.push(m);
    }
    const proxy = R.proxy;
    if (proxy) {
      CBZ.losSwapIn(proxy, losP);
      if (proxy.parent) proxy.parent.remove(proxy);
      proxy._losBoxes = null;
    }
    if (b.losMeshes) { if (proxy) takeFrom(b.losMeshes, new Set([proxy])); for (const m of ownP) b.losMeshes.push(m); }
    shellPark.stats.wetted++;
    noteMs("wet", t0);
    return n;
  }

  /* WHAT A SHELL SHOULD BE at distance d: per band, colliders out? pieces
     out? (hysteresis on each). The current state is the bands' own. */
  function bandOut(B) { return B.outN > 0; }
  function bandDry(B) { return B.chunks.length > 0 || !!B.pend || B.dried; }
  function targetFor(S, d, farM) {
    const B0 = S.bands[0], B1 = S.bands[1], on = streamOn();
    const out0 = d >= UNPARK_M && (bandOut(B0) || d > PARK_M);
    const dry0 = out0 && on && (d > PARK_M || (bandDry(B0) && d >= PREWET_M));
    const out1 = out0 && on && (d > farM || (bandOut(B1) && d > farM - FAR_HYST));
    const dry1 = out1 && (d > farM || (bandDry(B1) && d > farM - FAR_HYST / 2));
    return [out0, dry0, out1, dry1];
  }
  const TG_IN = [false, false, false, false];
  function settled(S, tg) {
    for (let k = 0; k < 2; k++) {
      const B = S.bands[k], out = tg[k * 2], dr = tg[k * 2 + 1];
      if (out ? B.outN !== B.cols.length : B.outN !== 0) return false;
      if (dr ? !B.dried : (B.chunks.length || B.pend)) return false;
    }
    return S.shellY === shellYFor(S);
  }
  function shellYFor(S) { return S.bands[1].outN > 0 ? S.ground : S.bands[0].outN > 0 ? S.b.FH : null; }
  /* One shell toward its target. Everything coming IN is done first, and
     done whole when `now` (a band whose colliders must return); what goes
     OUT and the pre-wet go a step at a time until `until` (performance.now
     ms; Infinity = all of it). Returns true when the shell is settled. */
  function advance(S, tg, E, until, now, colsOnly) {
    for (let k = 1; k >= 0; k--) {
      const B = S.bands[k];
      if (!tg[k * 2] && B.outN) {
        while (B.chunks.length) wetStep(S, k, E);
        B.pend = null; B.pi = 0; B.dried = false;
        colsIn(S, k, E);
      } else if (!tg[k * 2 + 1] && (B.chunks.length || B.pend || B.dried)) {
        B.pend = null; B.pi = 0; B.dried = false;
        while (B.chunks.length && (now || performance.now() < until)) wetStep(S, k, E);
      }
    }
    for (let k = 0; k < 2; k++) {
      const B = S.bands[k];
      if (!tg[k * 2]) continue;
      while (B.outN < B.cols.length && room(E, until)) colsOutStep(S, k, E, COL_CHUNK);
      if (B.outN < B.cols.length || !tg[k * 2 + 1] || colsOnly) continue;
      if (!B.dried && !B.pend && room(E, until)) planDry(S, k, E);
      while (B.pend && room(E, until)) dryStep(S, k, E, PIECE_CHUNK);
    }
    standIns(S, shellYFor(S), E);
    const lv = S.bands[1].outN ? 2 : S.bands[0].outN ? 1 : 0;
    if (lv > S.level) shellPark.stats.parked++; else if (lv < S.level) shellPark.stats.unparked++;
    S.level = lv;
    return settled(S, tg);
  }
  // whole again, for good (a carve, a collapse, a tool); a torn-down shell is left as it is
  function wake(S) {
    if (S.away) { S.wakeOnReturn = true; return; }        // (with the streamer: made whole when it stands again)
    S.never = true;
    shellPark.busy.delete(S);
    if (S.down || (!S.level && settled(S, TG_IN))) return;
    const E = newEdit();
    advance(S, TG_IN, E, Infinity, true);
    flushEdit(E);
    shellPark.stats.woken++;
  }
  // wake every parked shell within r of (x, z) for good (a carve, a collapse)
  CBZ.cityShellsWakeNear = function (x, z, r) {
    if (!shellPark.list.length) return;
    const r2 = r * r;
    for (const b of shellPark.list) { if (rectD2(b, x, z) > r2) continue; const S = shellPark.st.get(b); if (S) wake(S); }
  };
  CBZ.cityShellWake = function (b) { const S = b && shellPark.st.get(b); if (S) wake(S); };
  // core/batch.js: a building torn down (batchHideGroup) or put back (batchShowGroup)
  CBZ.cityShellDown = function (top, down) {
    const b = top && top.userData && top.userData.bld, S = b && shellPark.st.get(b);
    if (!S) return;
    S.down = !!down;
    if (S.down) { for (const B of S.bands) { B.pend = null; B.pi = 0; } shellPark.busy.delete(S); }
  };
  CBZ.cityShellParkAudit = function () {
    let parked = 0, out = 0, lvl2 = 0, dryN = 0, standIn = 0, boxes = 0;
    shellPark.st.forEach(function (S) {
      if (S.level) parked++;
      if (S.level === 2) lvl2++;
      for (const B of S.bands) {
        out += B.outN;
        for (const R of B.chunks) { dryN += R.n; if (R.proxy) { standIn++; boxes += R.proxy._losBoxes.length / 6; } }
      }
    });
    return Object.assign({ shells: shellPark.list.length, parkedNow: parked, level2: lvl2, piecesOut: out, meshesOut: dryN,
      standIns: standIn, losBoxes: boxes, busy: shellPark.busy.size, stream: streamOn() }, shellPark.stats);
  };
  // (probes: a shell's stream state, and a level forced now, whole; the next tick re-judges it)
  CBZ.cityShellStreamDebug = {
    state: function (b) { return shellPark.st.get(b) || null; },
    set: function (b, L) {
      const S = shellPark.st.get(b), on = streamOn();
      if (!S || S.never || S.down) return false;
      const E = newEdit();
      advance(S, [L >= 1, L >= 1 && on, L >= 2 && on, L >= 2 && on], E, Infinity, true);
      flushEdit(E);
      return true;
    },
  };
  // a shell that left the world: its stand-ins go, it is never judged again
  function forget(S, E) {
    const b = S.b;
    if (S.shell) { for (const c of S.shell) E.drop.add(c); takeFrom(b.colliders, new Set(S.shell)); S.shell = null; S.shellY = null; }
    const px = [];
    for (const B of S.bands) { for (const R of B.chunks) if (R.proxy) px.push(R.proxy); B.chunks = []; B.pend = null; }
    if (px.length) { CBZ.losRemoveMany(px); takeFrom(b.losMeshes, new Set(px)); }
    S.never = true; S.level = 0;
    shellPark.busy.delete(S);
  }
  let _shellT = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(37.95, function (dt) {
    if (!shellOn()) {
      // (switched off, or not the city: everything parked comes back)
      if (shellPark.st.size) {
        const E = newEdit();
        shellPark.st.forEach(function (S) { if (!S.down && !S.away && S.b.group && inScene(S.b.group) && !settled(S, TG_IN)) advance(S, TG_IN, E, Infinity, true); });
        shellPark.busy.clear();
        flushEdit(E);
      }
      return;
    }
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (shellPark.root !== root) { shellPark.st.clear(); shellPark.list = []; shellPark.busy.clear(); if (shellPark.root) lodged.clear(); shellPark.root = null; }
    const tick = (_shellT -= dt) <= 0;
    if (tick) _shellT = 0.25;
    else if (!shellPark.busy.size) return;
    // the index waits for the world to settle (the batch, the street furniture)
    if (!shellPark.root) {
      if (!tick || !(CBZ.game.elapsed > 3) || !root) return;
      indexShells();
      return;
    }
    const P = CBZ.player, cam = CBZ.camera;
    if (!P || !P.pos) return;
    const t0 = performance.now(), until = t0 + (tick ? PARK_BUDGET_MS : FRAME_BUDGET_MS);
    const px = P.pos.x, pz = P.pos.z, cx = cam ? cam.position.x : px, cz = cam ? cam.position.z : pz;
    const farM = (+CBZ.cityFogFar > 0 ? +CBZ.cityFogFar : 1000) + FAR_PAD;
    const L = shellPark.list, E = newEdit();
    const dist = function (b) { return Math.sqrt(Math.min(rectD2(b, px, pz), rectD2(b, cx, cz))); };
    // 1) a band whose colliders must return returns now, every shell every
    //    tick (a teleport, a respawn, a fast car): never on the scan's schedule
    if (tick) for (let i = 0; i < L.length; i++) {
      const S = shellPark.st.get(L[i]);
      if (!S || !S.level || S.never || S.down || S.away || !S.b.group || !inScene(S.b.group)) continue;
      const tg = S.tg = targetFor(S, dist(S.b), farM);
      if ((!tg[0] && S.bands[0].outN) || (!tg[2] && S.bands[1].outN)) {
        if (!advance(S, tg, E, until, true)) shellPark.busy.add(S); else shellPark.busy.delete(S);
      }
    }
    // 2) the scan finds what changed (it only takes colliders out: the
    //    pieces go in the busy pass, so one tower's plan never holds it up)
    const n = tick ? Math.min(L.length, SHELL_SCAN) : 0;
    for (let k = 0; k < n; k++) {
      if (shellPark.cursor >= L.length) shellPark.cursor = 0;
      const b = L[shellPark.cursor++], S = shellPark.st.get(b);
      if (!S || S.never || S.down || S.away || shellPark.busy.has(S)) continue;
      // a shell that left the world (demolished, swapped out) is forgotten
      if (!b.group || !inScene(b.group)) { forget(S, E); continue; }
      S.tg = targetFor(S, dist(b), farM);
      if (settled(S, S.tg)) continue;
      advance(S, S.tg, E, until, false, true);
      shellPark.busy.add(S);
    }
    // 3) what is under way goes on, every shell's colliders first (the
    //    broadphase is what round six parked, and it parks as fast)
    shellPark.busy.forEach(function (S) {
      if (!room(E, until) || S.never || S.down || !S.b.group || !inScene(S.b.group)) return;
      S.tg = targetFor(S, dist(S.b), farM);
      advance(S, S.tg, E, until, false, true);
    });
    shellPark.busy.forEach(function (S) {
      if (!room(E, until)) return;
      if (S.never || S.down || !S.b.group || !inScene(S.b.group)) { shellPark.busy.delete(S); return; }
      S.tg = targetFor(S, dist(S.b), farM);
      if (advance(S, S.tg, E, until, false)) shellPark.busy.delete(S);
    });
    flushEdit(E);
    const ms = performance.now() - t0;
    shellPark.stats.lastMs = +ms.toFixed(2);
    if (ms > shellPark.stats.worstMs) shellPark.stats.worstMs = +ms.toFixed(1);
  });
  /* THE FACADE LEDGER, in numbers a report can print. carveDbg already existed
     for one-shot debugging; this is the cumulative read a before/after gate
     needs: how many openings are standing, how much facade area is actually
     gone, how many of those are curtain-wall bays (zero before
     STRUCT_CURTAIN_BREACH_V1 — a glass office could not be opened at all), and
     how many fake-interior panels were pulled out of them. */
  CBZ.cityFacadeBreachAudit = function () {
    let area = 0, curtainN = 0, glow = 0, remn = 0;
    for (let i = 0; i < cityBreaches.length; i++) {
      const b = cityBreaches[i], g = b && b.gap;
      if (!g) continue;
      area += Math.max(0, g.u1 - g.u0) * Math.max(0, g.v1 - g.v0);
      if (b.curtain) curtainN++;
      glow += b.glowCleared || 0;
      remn += (b.extras ? b.extras.length : 0);
    }
    return {
      openings: cityBreaches.length,
      curtainOpenings: curtainN,
      openArea: +area.toFixed(1),
      glowPanelsCleared: glow,
      ruinPieces: remn,
      panesLost: shatteredPanes,
      lastCarve: { result: carveDbg.result, gapU: carveDbg.gapU, gapV: carveDbg.gapV,
                   cleared: carveDbg.cleared, clipped: carveDbg.clipped },
    };
  };

  // PUBLIC: plywood a hole over — the city patches its oldest wounds when the
  // fracture ledger overflows. A board + battens on the street face, a solid
  // collider filling the opening and the board back in the LOS set; everything
  // rides the SAME rec, so the run-reset chain tears it down with the breach.
  CBZ.cityBoardHole = function (rec) {
    if (!rec || rec.boarded || !rec.gap) return;
    rec.boarded = true;
    const g = rec.gap;
    const gapU = g.u1 - g.u0, gapV = g.v1 - g.v0, uc = (g.u0 + g.u1) / 2, vc = (g.v0 + g.v1) / 2;
    const nOff = g.fixed + g.outS * (g.thick / 2 + 0.07);
    const board = new THREE.Mesh(new THREE.BoxGeometry(g.horiz ? gapU + 0.3 : 0.12, gapV + 0.25, g.horiz ? 0.12 : gapU + 0.3), plyMat());
    board.position.set((g.horiz ? uc : nOff) - g.px, vc, (g.horiz ? nOff : uc) - g.pz);
    board.castShadow = false; board.receiveShadow = true;
    if (g.parent) g.parent.add(board); else CBZ.scene.add(board);
    rec.extras.push(board);
    const bOff = g.fixed + g.outS * (g.thick / 2 + 0.16);
    for (const fy of [vc - gapV * 0.28, vc + gapV * 0.28]) {
      const bat = new THREE.Mesh(new THREE.BoxGeometry(g.horiz ? gapU + 0.42 : 0.08, 0.16, g.horiz ? 0.08 : gapU + 0.42), plyBatMat());
      bat.position.set((g.horiz ? uc : bOff) - g.px, fy, (g.horiz ? bOff : uc) - g.pz);
      bat.castShadow = false;
      if (g.parent) g.parent.add(bat); else CBZ.scene.add(bat);
      rec.extras.push(bat);
    }
    // the opening blocks bodies AND sightlines again
    const col = { minX: g.horiz ? g.u0 : g.fixed - g.thick / 2, maxX: g.horiz ? g.u1 : g.fixed + g.thick / 2,
      minZ: g.horiz ? g.fixed - g.thick / 2 : g.u0, maxZ: g.horiz ? g.fixed + g.thick / 2 : g.u1,
      ref: board, y0: g.v0, y1: g.v1 };
    CBZ.colliderAdd(col); rec.remnCols.push(col);
    if (CBZ.losBlockers) { if (CBZ.losAdd) CBZ.losAdd(board); else CBZ.losBlockers.push(board); }
  };

  // ---- BROKEN WINDOWS YOU CAN CLIMB THROUGH ---------------------------------
  // A ground-floor window whose glass is gone is a way in (openHole pushes it
  // here): every shop window a burglary route after hours, an escape hatch
  // mid-chase. The frame update below reports the player crossing its plane
  // to shops.js (CBZ.cityWindowEntry), which owns the crime. Re-glaze clears it.
  const winOpenings = [];   // [{rec: {gap}, side}]
  CBZ.cityWindowOpenings = winOpenings;   // read-only for shops/wanted wiring

  /* RATCHET — what a broken window left behind, over every broken facade pane:
     panes still drawn (must be 0), panes with no teeth in their frame, windows
     with no room behind them, painted-room panels still standing in a broken
     window (the grey slab; must be 0). */
  const _holeM = new THREE.Matrix4();
  function paneDrawn(gp) {
    if (gp.mesh) return gp.mesh.visible !== false;
    if (!gp.pool || gp.inst < 0) return false;
    gp.pool.getMatrixAt(gp.inst, _holeM);
    const e = _holeM.elements;
    return Math.abs(e[0]) + Math.abs(e[5]) + Math.abs(e[10]) > 1e-7;
  }
  CBZ.cityBrokenWindowAudit = function () {
    const out = { broken: 0, drawn: 0, noTeeth: 0, windows: 0, noRoom: 0, ok: true };
    const wins = new Set();
    for (const gp of shatteredList) {
      if (!gp.shattered || !gp.win || gp._cutFacade) continue;
      out.broken++;
      if (paneDrawn(gp)) out.drawn++;
      if (!gp.teeth) out.noTeeth++;
      wins.add(gp.win);
    }
    wins.forEach(function (w) { out.windows++; if (!w.room && !w.fit && !w.furnished) out.noRoom++; });
    if (CBZ.cityInteriorRoomsAudit) out.rooms = CBZ.cityInteriorRoomsAudit();
    out.ok = out.drawn === 0 && out.noRoom === 0;
    return out;
  };
  // Dev/test-only: shoot out the nearest intact facade window to (x,z) and
  // return the audit. Gameplay never calls this.
  CBZ.debugWindowOpeningProbe = function (x, z) {
    let best = null, bd = Infinity;
    for (const gp of cityGlass) {
      if (!gp || gp.shattered || !gp.win) continue;
      const d = Number.isFinite(x) && Number.isFinite(z) ? (gp.x - x) * (gp.x - x) + (gp.z - z) * (gp.z - z) : 0;
      if (d < bd) { bd = d; best = gp; }
    }
    if (!best) return Object.assign(CBZ.cityBrokenWindowAudit(), { ok: false, error: "no intact facade window" });
    burstPane(best);
    const audit = CBZ.cityBrokenWindowAudit();
    audit.openings = audit.windows;
    audit.target = { x: best.x, y: best.y, z: best.z };
    return audit;
  };

  // PUBLIC: open the nearest ground-floor wall to (x,z) with a KNOWN opening
  // radius — a vehicle through a shopfront, a scripted breach. No charge law
  // here (nothing exploded); the size is the caller's. A no-op when a blast
  // at this spot already asked the wall this frame (fracture.recent).
  CBZ.cityBreach = function (x, z, r) {
    const fr = CBZ.cityFracture;
    if (!fr || !fr.blastAt || !CBZ.scene || !CBZ.colliders) return false;
    if (fr.recent && fr.recent(x, z)) return true;
    const gy = CBZ.floorAt ? CBZ.floorAt(x, z) : 0;
    return !!fr.blastAt({ x: x, y: gy + 1.2, z: z }, { r: r || 1.6, search: 5, now: true });
  };

  /* ============================================================
     CBZ.blastBuildings(x, y, z, opts) — WHAT ONE EXPLOSION DOES TO THE BUILT
     WORLD. Called once per detonation by the explosion itself (crashfx.js
     cityExplosion / cityAirstrikeExplosion), in every mode. Everything is
     derived from ONE number, the charge W (kg TNT-equivalent), through
     systems/breach.js's law:
       1. glass     every pane inside Z_GLASS . W^(1/3)
       2. a target  a declared door/vault in reach is paid (and the wall left)
       3. the wall  fracture.blastAt -> carveHole asks the law: breach or hold,
                    and how big (shaped charges perforate on their jet)
       4. the ledger (city/structural.js S.charge) for a blast the ordnance bus
                    did not route — the bus feeds the ledger itself, with the
                    same law, for everything it detonates.
     W comes from opts.charge (the bus and C4 always pass it), else from the
     reference charge of the named ordnance, else from `power` (legacy callers;
     W = 0.1 . power^3, so an RPG-power blast is an RPG-sized charge).
     ============================================================ */
  CBZ.blastBuildings = function (x, y, z, opts) {
    opts = opts || {};
    const L = CBZ.blastLaw;
    if (opts.noDamage || !L) return null;
    const ref = L.CHARGES[opts.ordnance] || L.CHARGES[opts.kind] || null;
    const W = opts.charge > 0 ? +opts.charge : (ref ? ref.W : L.chargeOfPower(opts.power || 1));
    if (!(W > 0)) return null;
    const shaped = opts.shaped != null ? !!opts.shaped : !!(ref && ref.shaped);
    const jetPen = opts.jetPen > 0 ? +opts.jetPen : (ref && ref.jetPen) || 0;
    const out = { W: W, glassR: L.glassR(W), target: null };
    const B = CBZ.impact, st = B && B.stage;          // the blast's stage clock (systems/impactbus.js)
    let tS = performance.now();
    try {
      if (!CBZ.game || CBZ.game.mode === "city") {
        CBZ.cityShatter(x, z, out.glassR, { power: Math.min(2.2, 0.8 + 0.45 * L.cbrt(W)), blast: true, y: y });
      } else if (CBZ.shatterGlass) CBZ.shatterGlass(x, z, out.glassR);
    } catch (e) {}
    if (st) { st("bld.glass", tS); tS = performance.now(); }
    const dup = L.recent(x, y, z);
    if (!dup && (!CBZ.modeHas || CBZ.modeHas("breach"))) {
      let t = null;
      if (!opts.noWallCarve && CBZ.breachTargetStrike) {
        try { t = CBZ.breachTargetStrike(x, y, z, W, !!opts.contact, opts); } catch (e) { t = null; }
      }
      out.target = t;
      if (st) { st("bld.target", tS); tS = performance.now(); }
      // (a charge on a house's wall: the hole every round makes, city/collapse.js; anything else that stands is carved)
      if (!t && !opts.noWallCarve && !opts.airburst && W >= 0.3 && (!CBZ.game || CBZ.game.mode === "city") && CBZ.structure && CBZ.structure.impactSurface) {
        try { out.cut = CBZ.structure.impactSurface(x, y, z, W, opts); } catch (e) { out.cut = null; }
      }
      if (!t && !out.cut && !opts.noWallCarve && !opts.airburst && CBZ.cityFracture && CBZ.cityFracture.blastAt) {
        try {
          CBZ.cityFracture.blastAt({ x: x, y: y, z: z }, {
            charge: W, contact: !!opts.contact, shaped: shaped, jetPen: jetPen, byPlayer: !!opts.byPlayer,
          });
        } catch (e) {}
        if (st) { st("bld.wall", tS); tS = performance.now(); }
      }
    }
    L.stamp(x, y, z);
    // an airframe's crash blast is priced by its strike (city/aircraftimpact.js
    // A.claims): the explosion that carries it must not charge the ledger too
    const busOwned = opts._impact || (CBZ.impact && CBZ.impact.inBusBlast && CBZ.impact.inBusBlast()) ||
      (CBZ.cityAircraftImpact && CBZ.cityAircraftImpact.claims && CBZ.cityAircraftImpact.claims(x, y, z));
    if (!busOwned && !dup && CBZ.structure && CBZ.structure.charge) {
      try {
        CBZ.structure.charge(x, y, z, W, { kind: opts.ordnance || opts.kind || "explosion",
          byPlayer: !!opts.byPlayer, fire: opts.fire || 0, cutMesh: !!out.cut, lot: out.cut ? out.cut.lot : null });
      } catch (e) {}
      if (st) st("bld.ledger", tS);
    }
    return out;
  };

  CBZ.onUpdate(0.01, function () {
    /* A SHELL'S GLASS, TRIM AND VENEER ARE DRAWN ON WHATEVER PAGE IT STANDS.
       makeBuilding only writes them down; this turns them into pools. It used
       to wait for game.mode "city", so every page that stands a real building
       in another mode (NPC War's Talloran: 60 towers) drew bare frames and
       floor slabs, with no pane, mullion or brick on them. During live play
       in the city, at most 1 pool type a frame, so streaming a new town never
       spikes 29 ms on one frame. */
    const live = CBZ.game.mode === "city" && CBZ.game.state === "playing";
    if (live) {
      if (pendingGlass.length) buildGlassPools();
      else if (pendingTrim.length) buildTrimPools();
      else if (pendingMasonry.length) buildMasonryPools();
      else if (CBZ.houseSkin && CBZ.houseSkin.pending()) CBZ.houseSkin.flush();
      else { if (CBZ.facadeNumbersFlush) CBZ.facadeNumbersFlush(); if (CBZ.wallFix) CBZ.wallFix.flush(); }
    } else CBZ.cityFlushPools();
    if (CBZ.game.mode !== "city") {
      // (a page with a night of its own says so: CBZ.glassNight = { lit, sky 0..1 }; nobody else is touched)
      const own = CBZ.glassNight;
      if (own ? !!own.lit !== glassNightOn : glassNightOn) CBZ.cityGlassNight(own ? !!own.lit : false, true);
      glassSkylight(own ? own.sky : 0);
      if (burstQ.length) dropBursts();
      return;
    }
    /* THE TEETH POOLS EXIST BEFORE THE FIRST PANE BREAKS. They were made by
       the first break: three instanced pools and a glass material whose
       program (MeshStandardMaterial + fresnel, instanced, vertex colours) was
       then compiled inside the first explosion's frame. Made here, empty, as
       soon as the city has glass and its environment map (the material reads
       CBZ.ENV when it is made), they are in the scene for core/fxwarm.js to
       compile with everything else. Same pools, same material, 310 KB. */
    if (!teethPools && cityGlass.length && (CBZ.ENV || CBZ.game.state === "playing")) {
      try { teethPoolList(teethHost(cityGlass[0])); } catch (e) {}
    }
    if (burstQ.length) drainBursts();          // the wide shatters' remaining panes
    // the dusk/dawn LIT-PANE flip — the same hysteresis thresholds as
    // view.js's emissive night pass so the whole night look lands together.
    const n = CBZ.nightAmount == null ? 0 : CBZ.nightAmount;
    const lit = CBZ.litAmount == null ? n : CBZ.litAmount;          // (the panes that are lit; how dark the sky in the others is stays the night's)
    CBZ.cityGlassNight(glassNightOn ? lit > 0.45 : lit > 0.6);
    if (flipQ.length) flipSome(1.5);
    glassSkylight(n);
    doorLamps(lit);
    // PLAYER CLIMBING THROUGH a shot-out window: crossing the wall plane inside
    // a live opening, street→room, fires the burglary hook. buildings.js only
    // REPORTS the route — shops/wanted own the crime (after-hours register/case
    // entry should ride the same path the front door uses). ≤12 openings, so
    // this is a handful of compares a frame, and zero when none exist.
    if (winOpenings.length && CBZ.player && CBZ.player.pos) {
      const P = CBZ.player.pos;
      for (let i = 0; i < winOpenings.length; i++) {
        const o = winOpenings[i], rec = o.rec;
        if (!rec || rec.boarded) { o.side = 0; continue; }
        const g = rec.gap;
        const u = g.horiz ? P.x : P.z, off = (g.horiz ? P.z : P.x) - g.fixed;
        if (u < g.u0 - 0.4 || u > g.u1 + 0.4 || Math.abs(off) > 1.4 || P.y > g.v1) { o.side = 0; continue; }
        const s = off >= 0 ? 1 : -1;
        if (o.side && s !== o.side) {
          rec.entered = true;                               // the route got used
          if (s !== g.outS && CBZ.cityWindowEntry) CBZ.cityWindowEntry(rec);   // inward = breaking and entering
        }
        o.side = s;
      }
    }
  });

  // ---- OPENABLE STORE DOORS ----------------------------------------------
  // Every real doorway gets a swinging glass-and-frame panel on a hinge pivot.
  // Closed, the panel is a height-gated collider that fills the gap (so you
  // can't just walk through a "closed" shop). When the player (or a ped/car)
  // comes within range the door SWINGS open (and its collider is pulled so the
  // doorway is passable), then closes itself a beat after everyone leaves.
  // One shared frame/glass material, capped, pooled-free (fixed at worldgen).
  const cityDoors = [];
  let _doorLeafMat = null, _doorVisionMat = null, _doorFrameMat = null, _doorBarMat = null;
  let _helipad = null;   // {x,y,z} world centre of the rooftop helipad (one per city)
  // THE DOOR LEAF reads SOLID so a CLOSED door obviously looks shut. The old leaf
  // was a ~0.5-opacity glass panel — you saw straight through it, so a closed
  // door read "open AND closed at once". Now the leaf is a near-opaque slab
  // (opacity 0.97) with only a small clear VISION WINDOW inset, a clear dark
  // FRAME, and a bright push-BAR — the unambiguous closed/open states the door
  // literature (Liz England's "door problem") calls for.
  /* THE LEAF. Owner, looking at a facade sheet: "where's the door tho, it's a
     hole and frame." The door was always there — this leaf, on its pivot, with
     the open/lock logic already written against it — but it did not READ as one:
     a pale blue-grey slab at 97% opacity, flat, with no panelling, which under
     any bright light washes out into the wall behind it. It is now a door
     COLOUR (a painted timber tone, dark enough to hold its own against pale
     stucco and pale stone alike) and fully opaque, because 3% transparency
     bought nothing and cost sorting and raycast correctness. */
  function doorLeafMat() { return _doorLeafMat || (_doorLeafMat = new THREE.MeshLambertMaterial({ color: 0x4a5560, emissive: 0x10161c, emissiveIntensity: 0.16 })); }
  let _doorRailMat = null;
  function doorRailMat() { return _doorRailMat || (_doorRailMat = new THREE.MeshLambertMaterial({ color: 0x6a7683 })); }
  function doorVisionMat() { return _doorVisionMat || (_doorVisionMat = new THREE.MeshLambertMaterial({ color: 0xb2ced4, emissive: 0x1d343a, emissiveIntensity: 0.16, transparent: true, depthWrite: false, opacity: 0.23 })); }
  function doorFrameMat() { return _doorFrameMat || (_doorFrameMat = new THREE.MeshLambertMaterial({ color: 0x21262d })); }
  function doorBarMat() { return _doorBarMat || (_doorBarMat = new THREE.MeshLambertMaterial({ color: 0xc8ccd2, emissive: 0x44484e, emissiveIntensity: 0.3 })); }
  // a derelict's door: old, dark, scuffed paint — one shared material for every abandoned building
  let _derelictLeafMat = null;
  function derelictLeafMat() { return _derelictLeafMat || (_derelictLeafMat = new THREE.MeshLambertMaterial({ color: 0x3b3027 })); }

  function cityRetailOf(opts) { return !!(opts.retail && CBZ.game && CBZ.game.mode === "city"); }
  /* A TOWN SHOP'S DOOR IS JOINERY. One leaf's boxes [lat, y, out, w, h, d, colour, turn] about its middle (out: toward the
     street), and its pane [y, w, h] or null. free: which way its free edge lies. M { kind, paint, trim, metal }:
       half    glass over raised panels, a kick plate
       pair    tall glass over a kick panel, a push plate (a saloon's, hung in twos)
       panel   three raised panels and a small light at the top (a bank)
       plank   upright boards on ledges and a brace, strap hinges, a small light
       carved  coffers cut in thick boards, studs, a ring (adobe)
       steel   glass in a painted frame (a new building)                   */
  function timberLeaf(M, lw, dh, T, free) {
    const B = [], P = M.paint, TR = M.trim, lo = shadeHex(P, 0.74), hi = shadeHex(P, 1.14), ME = M.metal, k = M.kind;
    const st = k === "steel" ? 0.07 : Math.min(0.13, lw * 0.15), bot = -dh / 2, top = dh / 2, iw = lw - 2 * st;
    const both = function (lat, y, out, w, h, d, c, turn) { B.push([lat, y, out, w, h, d, c, turn || 0]); B.push([lat, y, -out, w, h, d, c, turn || 0]); };
    const field = function (lat, y, w, h) { B.push([lat, y, 0, w, h, T * 0.34, lo, 0], [lat, y, 0, w - 0.09, h - 0.09, T * 0.74, hi, 0]); };
    const pull = function (y, h) { const x = free * (lw / 2 - st / 2); both(x, y, T / 2 + 0.05, 0.024, h, 0.022, ME); for (const s of [-1, 1]) both(x, y + s * (h / 2 - 0.03), T / 2 + 0.022, 0.026, 0.03, 0.044, ME); };
    let pane = null;
    if (k === "plank" || k === "carved") {
      const n = Math.max(3, Math.round(lw / (k === "plank" ? 0.17 : 0.24))), w = lw / n, a = k === "plank" ? 0.44 : 2, py = top - 0.52;
      for (let i = 0; i < n; i++) {
        const x = -lw / 2 + (i + 0.5) * w, c = shadeHex(P, 0.9 + 0.2 * ((i * 7 + 3) % 5) / 4);
        if (k === "plank" && Math.abs(x) < a / 2) { const y0 = py - 0.22, y1 = py + 0.22; B.push([x, (bot + y0) / 2, 0, w - 0.012, y0 - bot, T * 0.6, c, 0], [x, (y1 + top) / 2, 0, w - 0.012, top - y1, T * 0.6, c, 0]); }
        else B.push([x, 0, 0, w - 0.012, dh, T * 0.6, c, 0]);
      }
      if (k === "plank") {
        let g = 0; for (let i = 0; i < n; i++) if (Math.abs(-lw / 2 + (i + 0.5) * w) < a / 2) g += w;
        pane = [py, g, 0.44];
        B.push([0, 0, 0, lw, 0.03, T * 0.3, lo, 0], [0, bot + 0.02, 0, lw, 0.04, T * 0.3, lo, 0]);
        for (const y of [bot + 0.28, 0.12, top - 0.17]) both(0, y, T * 0.42, lw - 0.05, 0.14, T * 0.26, TR);
        for (const [y0, y1] of [[bot + 0.35, 0.05]]) { const W = lw - 0.2, H = y1 - y0; both(0, (y0 + y1) / 2, T * 0.41, Math.hypot(W, H) - 0.06, 0.12, T * 0.22, TR, free * Math.atan2(H, W)); }
        for (const y of [bot + 0.28, 0.12, top - 0.17]) both(-free * lw * 0.24, y, T * 0.6, lw * 0.44, 0.045, 0.012, ME);
        both(0, py, T * 0.34, 0.03, 0.44, 0.018, TR); both(0, py, T * 0.34, g, 0.03, 0.018, TR);
        pull(-0.02, 0.24);
      } else {
        B.push([0, 0, 0, lw, dh, T * 0.4, lo, 0]);
        const rows = 5, ch = (dh - 0.3) / rows, cw = (lw - 0.14) / 2;
        for (let r = 0; r < rows; r++) for (const s of [-1, 1]) { const y = bot + 0.15 + (r + 0.5) * ch; both(s * cw / 2, y, T * 0.36, cw - 0.07, ch - 0.07, T * 0.22, (r + (s > 0 ? 1 : 0)) % 2 ? P : hi); both(s * cw / 2, y, T * 0.5, 0.07, 0.07, 0.03, TR, Math.PI / 4); }
        for (const s of [-1, 0, 1]) both(s * (lw / 2 - 0.035), 0, T * 0.37, 0.07, dh, T * 0.24, lo);
        both(free * (lw / 2 - 0.09), -0.04, T * 0.62, 0.05, 0.17, 0.05, ME); both(free * (lw / 2 - 0.09), 0.09, T * 0.54, 0.09, 0.09, 0.03, ME, Math.PI / 4);
      }
      return { list: B, pane: pane };
    }
    // stiles and rails round what the leaf holds
    const glassY0 = k === "steel" ? bot + 0.14 : k === "half" ? bot + dh * 0.44 : k === "pair" ? bot + dh * 0.3 : top - 0.13 - dh * 0.2, glassY1 = top - (k === "steel" ? 0.08 : 0.13);
    for (const s of [-1, 1]) B.push([s * (lw - st) / 2, 0, 0, st, dh, T, P, 0]);
    B.push([0, (glassY1 + top) / 2, 0, iw, top - glassY1, T, P, 0]);
    pane = [(glassY0 + glassY1) / 2, iw, glassY1 - glassY0];
    if (k === "steel") { B.push([0, (bot + glassY0) / 2, 0, iw, glassY0 - bot, T, P, 0]); pull(-0.02, dh * 0.4); return { list: B, pane: pane }; }
    const r = 0.13, br = 0.2;
    B.push([0, glassY0 - r / 2, 0, iw, r, T, P, 0], [0, bot + br / 2, 0, iw, br, T, P, 0]);
    // the bead round the glass, and a bar across a tall light
    for (const s of [-1, 1]) { both(s * (iw / 2 - 0.012), pane[0], T * 0.44, 0.03, pane[2], 0.03, TR); both(0, pane[0] + s * (pane[2] / 2 - 0.012), T * 0.44, iw, 0.03, 0.03, TR); }
    if (k === "half") { both(0, pane[0], T * 0.2, 0.028, pane[2], 0.02, P); both(0, pane[0], T * 0.2, iw, 0.028, 0.02, P); }
    const y0 = bot + br, y1 = glassY0 - r, h = y1 - y0;
    if (k === "panel") { const g = 0.1, ph = (h - g) / 2; for (const s of [0, 1]) field(0, y0 + ph / 2 + s * (ph + g), iw, ph); B.push([0, y0 + ph + g / 2, 0, iw, g, T, P, 0]); }
    else if (iw > 0.8) { B.push([0, (y0 + y1) / 2, 0, 0.1, h, T, P, 0]); for (const s of [-1, 1]) field(s * (iw + 0.1) / 4, (y0 + y1) / 2, (iw - 0.1) / 2, h); }
    else field(0, (y0 + y1) / 2, iw, h);
    both(0, bot + br * 0.5, T / 2 + 0.005, lw - 0.08, br * 0.7, 0.008, ME);
    if (k === "pair") both(free * (lw / 2 - st / 2), 0.02, T / 2 + 0.005, st * 0.7, 0.3, 0.008, ME);
    if (k === "panel") { both(free * (lw / 2 - st / 2), -0.02, T / 2 + 0.03, 0.055, 0.055, 0.05, ME); both(free * (lw / 2 - st / 2), -0.02, T / 2 + 0.006, 0.07, 0.2, 0.01, ME); } else pull(0.02, 0.26);
    return { list: B, pane: pane };
  }
  // those boxes as one coloured mesh; at(lat, y, out) -> the pivot's own frame (lat, up and out are a right-handed three)
  function leafBoxGeometry(list, at) {
    const n = list.length, P = new Float32Array(n * 72), N = new Float32Array(n * 72), C = new Float32Array(n * 72), I = new Uint16Array(n * 36), v = [0, 0, 0];
    const o0 = at(0, 0, 0); let p = 0, q = 0;
    for (const b of list) {
      const c = Math.cos(b[7]), s = Math.sin(b[7]), hex = CBZ.cityGradeHex ? CBZ.cityGradeHex(b[6]) : b[6];
      for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
        const j = (ax + 1) % 3, k = (ax + 2) % 3, i0 = p / 3;
        for (let e = 0; e < 4; e++) {
          v[ax] = sg * b[3 + ax] / 2; v[j] = (e === 1 || e === 2 ? 1 : -1) * b[3 + j] / 2; v[k] = (e > 1 ? 1 : -1) * b[3 + k] / 2;
          const w = at(b[0] + c * v[0] - s * v[1], b[1] + s * v[0] + c * v[1], b[2] + v[2]);
          v[0] = v[1] = v[2] = 0; v[ax] = sg; const m = at(c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]);
          for (let d = 0; d < 3; d++) { P[p + d] = w[d]; N[p + d] = m[d] - o0[d]; C[p + d] = (hex >> (16 - 8 * d) & 255) / 255; }
          p += 3;
        }
        const f = sg > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; for (let d = 0; d < 6; d++) I[q++] = i0 + f[d];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("color", new THREE.BufferAttribute(C, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
    return g;
  }

  /* THE STREET DOOR'S LEAF — a real hinged door for the gap at localDoor
     (group-local; localDoor.nx/nz is the INWARD normal). One or two leaves on
     hinge pivots, each a frame of stiles and rails round a panel (solid) or
     a pane (opts.glazed: a shop or office door you can see through), a push
     bar, and a collider that fills the closed gap. Registered for the
     proximity opener below.
     opts: recess   how far the leaf's outer face sits BEHIND the wall's outer
                    face (a real door is set back in its reveal; 0 = the old
                    flush leaf, kept for the penthouse door)
           double   two leaves meeting in the middle (an apartment lobby)
           glazed   glass in the leaf instead of a panel; `frame` the paint of its stiles, `slim` a lobby's: glass from the
                    bottom rail to the top one in a frame two fingers wide, and a pull as tall as a man's arm
           timber   a panelled leaf in this wood or paint (home: the same, a house's)
           make     { kind, paint, trim, metal }: a joiner's door (timberLeaf)
           y0, y1   leaf bottom / top (default 0.05 .. DOORH-0.1)
           frameH   legacy: leaf top = frameH - 0.80                        */
  function makeDoorPanel(bgroup, ox, oz, localDoor, panelW, opts) {
    opts = opts || {};
    const gap = (panelW || DOORW);                 // the doorway opening width
    const dw = gap - 0.16;                          // leaf(s) a hair narrower so they swing free
    const ly0 = opts.y0 != null ? opts.y0 : 0.05;
    const ly1 = opts.y1 != null ? opts.y1 : (opts.frameH != null ? opts.frameH - 0.80 : DOORH - 0.1);
    const dh = ly1 - ly0;                           // leaf height
    const nx = localDoor.nx, nz = localDoor.nz;
    const tx = -nz, tz = nx;                         // tangent along the doorway width
    const along = Math.abs(nx) > 0.5;               // door faces ±X → leaf spans Z
    const slabT = 0.1;                               // leaf thickness
    const rec0 = opts.recess || 0;
    // the leaf's centre plane: recess + half its thickness in from the outer face
    const inset = rec0 > 0 ? rec0 + slabT / 2 : 0;
    const cxD = localDoor.x + nx * inset, czD = localDoor.z + nz * inset;
    const hingeSign = (nx !== 0 ? nx : nz) >= 0 ? 1 : -1;   // deterministic jamb side
    const leaves = opts.double ? [{ side: hingeSign, w: dw / 2 }, { side: -hingeSign, w: dw / 2 }] : [{ side: hingeSign, w: dw }];
    const made = [];
    for (const L of leaves) {
      const lw = L.w;
      // pivot at this leaf's hinge jamb; the leaf hangs from it
      const pivot = new THREE.Group();
      pivot.userData.mover = true;   // swings every frame — core/staticfreeze.js must not freeze it
      pivot.position.set(cxD + tx * (dw / 2) * L.side, ly0 + dh / 2, czD + tz * (dw / 2) * L.side);
      bgroup.add(pivot);
      // the leaf's centre, from its pivot
      const lcx = -tx * (lw / 2) * L.side, lcz = -tz * (lw / 2) * L.side;
      const stile = opts.slim ? 0.07 : Math.min(0.15, lw * 0.14), rail = opts.slim ? 0.105 : Math.min(0.17, dh * 0.09);
      let leaf;
      const KIT = (opts.home || opts.timber != null) && CBZ.cityUnitDoors && CBZ.cityUnitDoors.leafGeometry ? CBZ.cityUnitDoors : null;
      if (KIT) {
        /* A HOUSE'S STREET DOOR: the panelled leaf every hinged door in the
           city wears (interior_programs.js leafGeometry: stiles and rails,
           six raised panels, a brass knob on its rose, hinge knuckles), in a
           front-door paint. A pair of them fills the opening, as the Natural
           Disaster island's houses have. The pivot, the collider and the
           lock are the ones every street door has. */
        const dxl = -tx * L.side, dzl = -tz * L.side, th = Math.atan2(-dzl, dxl);
        const hf = (Math.sin(th) * nx + Math.cos(th) * nz) >= 0 ? 1 : -1;
        const GK = KIT.leafGeometry(lw - 0.004, dh, hf);
        leaf = new THREE.Mesh(GK.wood, CBZ.cmat(opts.timber != null ? gradeHex(opts.timber) : opts.paint != null ? opts.paint : 0x24503a));
        const brass = new THREE.Mesh(GK.brass, CBZ.cmat(0xc9a45a));
        for (const m of [leaf, brass]) { m.rotation.y = th; m.position.y = -dh / 2; m.castShadow = false; m.receiveShadow = true; pivot.add(m); }
        L.brass = brass; L.knob = { x: lw - 0.072, y: Math.min(1.0, dh * 0.47) }; L.grip = { x: lw - 0.072, y: Math.min(1.0, dh * 0.47), out: 0.05 }; L.t = 0.0225; L.stuff = "wood";
      } else if (opts.make) {
        const TL = timberLeaf(opts.make, lw - 0.012, dh, 0.07, -L.side);
        leaf = new THREE.Mesh(leafBoxGeometry(TL.list, function (lat, y, out) { return [lcx + tx * lat - nx * out, y, lcz + tz * lat - nz * out]; }), CBZ.cmat(0xffffff, { vc: true }));
        leaf.castShadow = false; leaf.receiveShadow = true; pivot.add(leaf);
        if (TL.pane) {
          const pane = new THREE.Mesh(new THREE.BoxGeometry(along ? 0.018 : TL.pane[1], TL.pane[2], along ? TL.pane[1] : 0.018), doorVisionMat());
          pane.position.set(lcx, TL.pane[0], lcz); pane.renderOrder = 1; pivot.add(pane); L.pane = pane;
        }
        L.grip = { x: lw - 0.07, y: 1.03, out: 0.05, bar: true }; L.t = 0.035; L.stuff = opts.make.kind === "steel" ? "glass" : "wood";
      } else {
        // Build around the opening. A continuous opaque leaf behind a vision
        // panel used to tint the metal blue and block the view through it.
        // The same cutout is used by the LOS mesh on either side of the door.
        const glass = !!opts.glazed;
        const vw = glass ? lw - stile * 2 : lw * 0.5;
        const vh = glass ? dh - rail * 2.9 : dh * 0.26;
        const gy = glass ? rail * 0.45 : dh * 0.2;
        const sideW = (lw - vw) / 2, lower = (dh - vh) / 2 + gy, upper = dh - lower - vh;
        // Packed door-local boxes keep the frame, edging and hardware to
        // one mesh apiece even on the double doors of an office.
        function part(a, lat, y, depth, w, h, d) {
          a.push(lcx + tx * lat + nx * depth, y, lcz + tz * lat + nz * depth,
            along ? d : w, h, along ? w : d);
        }
        const frame = [];
        for (const s of [-1, 1]) part(frame, s * (lw - sideW) / 2, 0, 0, sideW, dh, slabT);
        part(frame, 0, (dh - upper) / 2, 0, vw, upper, slabT);
        part(frame, 0, (lower - dh) / 2, 0, vw, lower, slabT);
        leaf = new THREE.Mesh(mergedBoxGeometry(frame, frame.length / 6),
          glass ? (opts.frame != null ? CBZ.cmat(gradeHex(opts.frame)) : doorFrameMat()) : opts.weathered ? derelictLeafMat() : doorLeafMat());
        leaf.castShadow = false; leaf.receiveShadow = true; pivot.add(leaf);
        const pane = new THREE.Mesh(new THREE.BoxGeometry(along ? 0.018 : vw, vh, along ? vw : 0.018), doorVisionMat());
        pane.position.set(lcx, gy, lcz); pane.renderOrder = 1; pivot.add(pane); L.pane = pane;
        if (!glass) {
          const trim = [], lip = 0.038;
          // A return on the glazing bead reads from both the street and the room.
          for (const s of [-1, 1]) {
            part(trim, s * (vw + lip) / 2, gy, 0, lip + 0.008, vh, slabT + 0.034);      // (4 mm into the light, over the leaf's own reveal)
            part(trim, 0, gy + s * (vh + lip) / 2, 0, vw + 2 * lip, lip + 0.008, slabT + 0.034);
          }
          part(trim, 0, -dh * 0.36, 0, lw - 0.11, dh * 0.16, slabT + 0.016);
          L.rails = new THREE.Mesh(mergedBoxGeometry(trim, trim.length / 6), doorRailMat());
          L.rails.castShadow = false; L.rails.receiveShadow = true; pivot.add(L.rails);
        }

        // The old floating pull had no mounts and nothing on the inside.
        // Clamp the standoffs to the free stile even on narrow double leaves.
        const metal = [], lat = -(lw / 2 - Math.min(sideW / 2, 0.115)) * L.side, pull = opts.slim ? 0.56 : 0.36;
        for (const s of [-1, 1]) {
          part(metal, lat, -0.02, s * (slabT / 2 + 0.076), 0.033, dh * pull, 0.036);
          for (const j of [-1, 1]) part(metal, lat, -0.02 + j * dh * pull * 0.4,
            s * (slabT / 2 + 0.029), 0.032, 0.043, 0.058);
        }
        const bar = new THREE.Mesh(mergedBoxGeometry(metal, metal.length / 6), doorBarMat());
        bar.castShadow = false; pivot.add(bar);
        L.grip = { x: lw - Math.min(sideW / 2, 0.115), y: 1.03, out: 0.076, bar: true }; L.t = slabT / 2; L.stuff = glass ? "glass" : "wood";
      }
      L.pivot = pivot; L.leaf = leaf;
      made.push(L);
    }
    // collider that exactly fills the CLOSED doorway gap (height-gated), at the leaf
    // (a door up in a building, a stair hut's on a roof, is gated from its own
    // sill: from the ground it stood in every storey's doorway below it)
    const wx = ox + cxD, wz = oz + czD;
    const half = dw / 2 + 0.06;
    const cy0 = ly0 > 1 ? ly0 - 0.05 : 0.0;
    const col = along
      ? { minX: wx - 0.2, maxX: wx + 0.2, minZ: wz - half, maxZ: wz + half, ref: made[0].leaf, y0: cy0, y1: ly1 + 0.1 }
      : { minX: wx - half, maxX: wx + half, minZ: wz - 0.2, maxZ: wz + 0.2, ref: made[0].leaf, y0: cy0, y1: ly1 + 0.1 };
    CBZ.colliders.push(col);
    for (const L of made) CBZ.losBlockers.push(L.leaf);
    // OPEN SWING is INWARD (toward the room) so each leaf tucks flat against
    // the inner wall. A leaf's free edge sits on the -side tangent; working
    // THREE's Y-rotation through, its pivot turns by -side·θ to carry that
    // edge toward +n (into the room). ~95° (1.66 rad) lands it on the wall.
    const rec = {
      pivot: made[0].pivot, col, wx, wz, t: 0, open: false, hold: 0,
      maxAng: -made[0].side * 1.66, colIn: true,
      inx: nx, inz: nz, w: gap,                    // inward normal (for proximity test), the opening's width
      leaf: made[0].leaf, rails: made[0].rails || null,   // so a facade can paint this door
      brass: made[0].brass || null,
      leafH: dh, leafT: made[0].t, stuff: made[0].stuff, grip: made[0].grip, knob: made[0].knob, pane: made[0].pane || null,      // (city/doorwork.js: how it is struck, and where a hand takes it)
      glazed: !!opts.glazed || !!opts.make, painted: !!opts.glazed || !!opts.make || opts.timber != null, recess: rec0,      // (painted: a facade leaves it its colours)
      home: !!opts.home,                            // a house's own door: left as it is left (see the opener)
    };
    // a door above the ground knows its own height: only bodies at that
    // height open it (doorWorldY, doorOccupied)
    if (ly0 > 1) rec.doorY = ((bgroup.position && bgroup.position.y) || 0) + ly0 + 1.5;
    if (made[1]) { rec.pivot2 = made[1].pivot; rec.maxAng2 = -made[1].side * 1.66; rec.leaf2 = made[1].leaf; rec.rails2 = made[1].rails || null; rec.brass2 = made[1].brass || null; rec.pane2 = made[1].pane || null; }
    col._street = rec;                             // (a shut street door is a way in, not a wall: city/citynav.js)
    cityDoors.push(rec);
    return rec;
  }

  CBZ.cityMakeDoor = makeDoorPanel;               // (a street door for a structure of its own: city/venue_grounds.js)
  function doorNearActor(dr, x, z, radius) {
    const ax = x - dr.wx, az = z - dr.wz;
    const across = ax * dr.inx + az * dr.inz;            // + = inside the building
    const side = ax * -dr.inz + az * dr.inx;             // along the door width
    const lat = Math.abs(side), r = radius || 1.0;
    // widened the OUTSIDE reach (-3.4 vs -2.8) so a shop door begins easing open
    // a stride earlier as the player walks up to it, instead of popping at the jamb.
    if (lat < 1.65 + r * 0.45 && across > -3.4 - r && across < 4.6 + r) return true;
    return ax * ax + az * az < r * r;
  }
  /* IS HE COMING IN? Every shop door on the street opened for whoever passed it on
     the pavement: the reach was everybody within four and a half metres. It opens
     for a body in the doorway, and for one whose way leads through it: a walker
     from a stride and a half off, a runner from as far as he needs. */
  function comesIn(dr, pd, ax, az) {
    const across = ax * dr.inx + az * dr.inz, side = az * dr.inx - ax * dr.inz, lat = Math.abs(side), half = (dr.w || 1.2) / 2;
    if (Math.abs(across) < 0.8 && lat < half + 0.3) return true;
    if (dr.open && Math.abs(across) < 1.5 && lat < half + 0.4 && (Math.abs(across) < 0.95 || (pd._mv && Math.hypot(pd._mv.vx || 0, pd._mv.vz || 0) > 0.25))) return true;             // (never shut on somebody's heels)
    const m = pd._mv, vx = m ? m.vx || 0 : 0, vz = m ? m.vz || 0 : 0, v = Math.hypot(vx, vz);
    if (v < 0.25) return false;
    const va = vx * dr.inx + vz * dr.inz; if (va * across > 0 || Math.abs(va) < v * 0.3) return false;
    const T = Math.abs(across / va), at = side + (vz * dr.inx - vx * dr.inz) * T;         // where he crosses the door's line
    if (Math.abs(at) > half + 0.45 || Math.abs(across) > (across > 0 ? 1.35 : 1.1) + v * 0.55) return false;
    // with his hand: pushed from the side it opens away from, pulled from the other
    if ((!dr._who || dr._pw !== dr._who) && CBZ.bodyDoors && CBZ.bodyDoors.walksAt && CBZ.bodyDoors.walksAt(pd)) dr._who = pd;
    return true;
  }
  const _pvA = new THREE.Vector3(), _pvB = new THREE.Vector3();
  function nearer(a, b, p) { a.getWorldPosition(_pvA); b.getWorldPosition(_pvB); return Math.hypot(_pvA.x - p.x, _pvA.z - p.z) < Math.hypot(_pvB.x - p.x, _pvB.z - p.z); }
  function carDoorRadius(car) {
    const w = car && car.model && car.model.w ? car.model.w : 1.9;
    const l = car && car.model && car.model.l ? car.model.l : 4.2;
    return Math.max(3.6, Math.min(6.2, (w + l) * 0.58));
  }
  function doorWorldY(dr) {
    if (dr.doorY != null) return dr.doorY;
    const y = CBZ.floorAt ? +CBZ.floorAt(dr.wx, dr.wz) : 0;
    return (isFinite(y) ? y : 0) + 1.5;
  }
  /* THE PLAYER IS AT IT WHEN HE GOES THROUGH IT. A shop's door used to sweep open by itself for whoever came within six
     metres of it. On foot now: he stands in the opening, or he walks (runs) at it and his line goes through the
     opening; the faster he comes the sooner, so that his hand is there before he is and a runner has it flying open
     in front of him. A car is still a car, and an aircraft never opens a door under it. */
  function playerAtDoor(dr) {
    const player = CBZ.player, P = player && player.pos;
    if (!P || player._aircraft || dr.demolished) return false;
    // (with a charge in his hands he does not lean on it: it stays shut, or there is nothing to press it on)
    if (!dr.open && CBZ.heldItem?.placeable?.()) return false;
    if (Math.abs(P.y - doorWorldY(dr)) >= (player.driving ? 5.5 : 3.5)) return false;
    if (player.driving) return !dr.home && doorNearActor(dr, P.x, P.z, 4.6);
    return atOpening(dr, P.x - dr.wx, P.z - dr.wz, player.moveX || 0, player.moveZ || 0);
  }
  function atOpening(dr, ax, az, vx, vz) {
    const into = ax * dr.inx + az * dr.inz, lat = az * dr.inx - ax * dr.inz, half = (dr.w || 1.2) / 2 + 0.12, n = Math.abs(into), sp = Math.hypot(vx, vz);
    if (dr.sliding) return n < 2.6 && Math.abs(lat) < half + 0.4;              // (an eye over it sees whoever stands there)
    if (n < 0.6 && Math.abs(lat) < half && (dr.open || dr.t > 0)) return true;
    if (sp < 0.4) return dr.open && n < 1.0 && Math.abs(lat) < half;
    const go = (vx * dr.inx + vz * dr.inz) * (into < 0 ? 1 : -1);          // his pace towards the plane of it
    if (go < sp * 0.34) return dr.open && n < 1.0 && Math.abs(lat) < half;
    const reach = 1.25 + Math.max(0, sp - 1.5) * 0.24;
    return n < reach && Math.abs(lat + (vz * dr.inx - vx * dr.inz) / go * Math.max(0, n - 0.3)) < half;
  }
  function playerInsideDoorBuilding(dr, P) {
    const b = dr.building;
    if (!b || !P) return false;
    const by = b.group && b.group.position ? (b.group.position.y || 0) : 0;
    return P.y >= by - 0.8 && P.y <= by + b.h + 3.2 &&
      Math.abs(P.x - b.ox) <= b.w / 2 + 0.35 &&
      Math.abs(P.z - b.oz) <= b.d / 2 + 0.35;
  }
  const DOOR_HEAR_DIST = 34;
  function playPhysicalDoor(dr, open, playerCaused) {
    const player = CBZ.player;
    const P = player && player.pos;
    if (!CBZ.sfx || !P || player._aircraft) return;
    const dy = P.y - doorWorldY(dr);
    const dist = Math.hypot(P.x - dr.wx, dy, P.z - dr.wz);
    // A door is audible only when this player caused its current open/close
    // cycle, or it belongs to the shell the player is physically inside. Even
    // then it has a hard local cutoff: `sfx({dist})` deliberately retains a
    // far-field floor for guns, which is wrong for quiet indoor hardware.
    if ((!playerCaused && !playerInsideDoorBuilding(dr, P)) || dist >= DOOR_HEAR_DIST) return;
    const volume = dist <= 5 ? 1 : Math.max(0.06, 1 - (dist - 5) / (DOOR_HEAR_DIST - 5));
    CBZ.sfx(open ? "door_open" : "door_close", { dist: dist, volume: volume });
  }
  // the other players: in the doorway, or coming to a door that is locked to nobody
  const _others = []; let _othersT = -1;
  function othersAt(dr) {
    const N = CBZ.net; if (!N || !N.active || !CBZ.netRemoteTargets) return false;
    if (_othersT !== CBZ.now) { _othersT = CBZ.now; _others.length = 0; CBZ.netRemoteTargets(_others); }
    for (const R of _others) {
      const p = R.pos || (R.group && R.group.position); if (!p || Math.abs((p.y || 0) - doorWorldY(dr)) > 3.5) continue; const ax = p.x - dr.wx, az = p.z - dr.wz;
      if (Math.abs(ax * dr.inx + az * dr.inz) < (dr._playerLock || dr._ownerLock ? 0.5 : 1.3) && Math.abs(az * dr.inx - ax * dr.inz) < (dr.w || 1.2) / 2 + 0.1) return true;
    }
    return false;
  }
  function doorOccupied(dr, includeCars) {
    if (dr._charge) return false;                           // (a charge sits on it: nobody touches that handle)
    // A HOUSE DOOR YOU HOLD NO KEY TO stays shut for you (city/realestate.js
    // stamps _playerLock on a house's street door: the lockbox key off its
    // FOR SALE sign, the deed, or the lease opens it).
    if (!dr.noAuto && playerAtDoor(dr) && !(dr._playerLock && dr._playerLock(dr))) { if (!dr._who && dr.t < 0.02 && !CBZ.player.driving && CBZ.bodyDoors) dr._who = CBZ.bodyDoors.me; return true; }
    if (othersAt(dr)) return true;
    /* A HOUSE'S FRONT DOOR opens for a body IN its doorway, not for one
       standing about on the path: the shop door's reach (4.6 m out, 5.8 m
       in) kept a house door open while a bystander lingered on the walk, so
       the player's "Shut the door" (and his next taps on it) were undone the
       next frame. No car ever opens one. */
    const peds = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds;
    // (an officer is on the police's list, not on the street's: one sent in by city/errand.js stood before the shut door, and before each one inside)
    if ((dr._errand > (CBZ.now || 0) || CBZ.insiders && CBZ.insiders.busy()) && CBZ.cityCops) for (let k = 0; k < CBZ.cityCops.length; k++) {
      const c = CBZ.cityCops[k]; if (!c || c.dead || !c.pos || !c._insider && !(c.moveOrder && dr._errand > (CBZ.now || 0))) continue;
      const ax = c.pos.x - dr.wx, az = c.pos.z - dr.wz; if (Math.abs(ax * dr.inx + az * dr.inz) < 0.95 && Math.abs(az * dr.inx - ax * dr.inz) < 0.85) return true;
    }
    if (dr.home) {
      if (peds) for (let k = 0; k < peds.length; k++) {
        const pd = peds[k]; if (!pd || pd.dead || !pd.pos || pd.enterT > 0) continue;
        const ax = pd.pos.x - dr.wx, az = pd.pos.z - dr.wz;
        if (ax * ax + az * az > 4) continue;
        if (dr._ownerLock && !(CBZ.cityPlotFriendly && CBZ.cityPlotFriendly(pd, dr))) continue;
        if (Math.abs(ax * dr.inx + az * dr.inz) < 0.8 && Math.abs(az * dr.inx - ax * dr.inz) < 0.85) return true;
      }
      return false;
    }
    if (includeCars && CBZ.cityCars && dr.doorY == null) {
      for (let k = 0; k < CBZ.cityCars.length; k++) {
        const c = CBZ.cityCars[k]; if (!c || c.dead || !c.pos) continue;
        const dx = c.pos.x - dr.wx, dz = c.pos.z - dr.wz;
        if (dx * dx + dz * dz > 48) continue;
        if (doorNearActor(dr, c.pos.x, c.pos.z, carDoorRadius(c))) return true;
      }
    }
    if (peds) {
      for (let k = 0; k < peds.length; k++) {
        const pd = peds[k]; if (!pd || !pd.pos || pd.enterT > 0 || pd.culled) continue;
        const dx = pd.pos.x - dr.wx, dz = pd.pos.z - dr.wz;
        if (dx * dx + dz * dz > 22) continue;
        if (dr.doorY != null && Math.abs((pd.pos.y || 0) + 1.5 - dr.doorY) > 2.5) continue;   // a storey away
        if (pd.dead) {
          // A corpse lying across the doorway holds an already-open door clear so
          // its collider never slams back through the body, without opening shut doors.
          if (dr.open || !dr.colIn) {
            const across = Math.abs(dx * dr.inx + dz * dr.inz);
            const side = Math.abs(dx * -dr.inz + dz * dr.inx);
            if (across < 1.15 && side < 1.25) return true;
            if (pd.char && pd.char.head && pd.char.head.matrixWorld) {
              const he = pd.char.head.matrixWorld.elements;
              if (he) {
                const hdx = he[12] - dr.wx, hdz = he[14] - dr.wz;
                if (Math.abs(hdx * dr.inx + hdz * dr.inz) < 0.7 && Math.abs(hdx * -dr.inz + hdz * dr.inx) < 1.0) return true;
              }
            }
          }
          continue;
        }
        // YOUR DOOR IS LOCKED TO OTHERS (city/plots.js stamps _ownerLock on
        // every door of a building the player owns): it only swings for you
        // and your people.
        // (a shop's, after hours: out, and in for whoever has its key: city/shopnight.js)
        if (dr._ownerLock && !(dr._shopNight ? CBZ.shopNight.lets(dr, pd) : CBZ.cityPlotFriendly && CBZ.cityPlotFriendly(pd, dr))) continue;
        if (comesIn(dr, pd, dx, dz)) return true;
      }
    }
    return false;
  }

  /* ITS GLASS WHILE THE ROOM IS NOT THERE. The windows of a shop are its painting until the room behind them is whole (city/
     interiorlight.js THE VEIL); the pane in its door was clear from any distance, and one saw the bare shell through it, and the
     shelves come. It is dark glass with the sky on it wherever the windows are a painting, and clears with them. */
  let _doorDarkMat = null; const PANES = [];
  function doorDarkMat() { if (!_doorDarkMat) { _doorDarkMat = doorVisionMat().clone(); _doorDarkMat.color.setHex(0x55666d); _doorDarkMat.emissive.setHex(0x0e171b); _doorDarkMat.opacity = 0.96; } return _doorDarkMat; }
  function veilDoor(dr, v) {
    if (dr._veil == null && dr.pane.material !== _doorVisionMat) { dr._veil = -1; return; }          // (somebody's own glass)
    if (dr._veil === v || dr._veil === -1) return;
    dr._veil = v; const a = doorVisionMat(), b = doorDarkMat(); let m = v < 0.01 ? a : v > 0.99 ? b : null;
    if (m) { if (dr._vm) { PANES.push(dr._vm); dr._vm = null; } }
    else { m = dr._vm || (dr._vm = PANES.pop() || a.clone()); m.opacity = a.opacity + (b.opacity - a.opacity) * v; m.color.copy(a.color).lerp(b.color, v); m.emissive.copy(a.emissive).lerp(b.emissive, v); }
    dr.pane.material = m; if (dr.pane2) dr.pane2.material = m;
  }
  function veilWanted(dr, d2) {
    const r = d2 < 64 * 64 && CBZ.roomAtDoor ? CBZ.roomAtDoor(dr) : d2 < 64 * 64 ? -1 : dr._room == null ? -1 : dr._room, c = CBZ.camera && CBZ.camera.position, V = CBZ.roomVeil; dr._room = r;
    if (r < 0 || !V || !c) return 0;
    return r === 0 ? 1 : Math.max(0, Math.min(1, (Math.hypot(c.x - dr.wx, c.z - dr.wz) - V.near) / (V.far - V.near)));
  }
  /* A SHOP'S DOOR IS HEAVY. Should the room behind it still want a few pieces when his hand is on it, the closer holds the leaf a
     moment, as it does on a real one: never more than HEAVE seconds, and each step of it goes to the room. */
  const HEAVE = 0.6;
  function heavy(dr, dt) {
    if (dr.open || dr.t > 0.001 || !(dr._heave < HEAVE) && dr._heave != null || CBZ.player.driving || !CBZ.roomAtDoor) return false;
    const P = CBZ.player.pos; if ((P.x - dr.wx) * dr.inx + (P.z - dr.wz) * dr.inz > 0 || CBZ.roomAtDoor(dr) !== 0) return false;
    dr._heave = (dr._heave || 0) + dt; CBZ.roomPress(dr); return true;
  }

  // both leaves on their hinges at t open (past square only inwards: out there is a wall beside it), and what a blow adds
  function hingeAt(dr, a, b) { const k = dr.t * ((dr.swingSign || 1) < 0 ? -0.92 : 1); dr.pivot.rotation.y = k * dr.maxAng + a; if (dr.pivot2) dr.pivot2.rotation.y = k * dr.maxAng2 + b; }
  // proximity-driven auto-opener: open when the player, peds or cars approach
  // the doorway; ease the swing; pull/restore the collider only when the passage
  // is clear. Cheap: still culled to doors near the player unless a door is open.
  let _doorLodT = 0;
  let _doorSkipF = 0, _doorsHiddenAir = false;
  const _doorsNow = [];
  CBZ.cityDoorsNear = () => _doorsNow;
  CBZ.onUpdate(34.3, function (dt) {
    if (CBZ.game.mode !== "city" || !cityDoors.length) return;
    const P = CBZ.player && CBZ.player.pos;
    const px = P ? P.x : 0, pz = P ? P.z : 0;
    const doLod = (_doorLodT -= dt || 0.016) <= 0;
    if (doLod) _doorLodT = 0.25;
    const flying = CBZ.aloft(45);
    if (flying) {
      if (_doorsHiddenAir && !doLod) return;
      _doorsHiddenAir = true;
    } else {
      _doorsHiddenAir = false;
    }
    _doorSkipF++;
    const drivingFast = !!(CBZ.player && CBZ.player.driving && Math.abs(CBZ.player.speed || 0) > 8);
    if (drivingFast && !doLod && (_doorSkipF & 3) !== 0) return;
    // (every door there is four times a second; between, those within reach of the next quarter second, the open ones
    // and those somebody has business at: twenty of several hundred)
    if (doLod) _doorsNow.length = 0;
    const list = doLod ? cityDoors : _doorsNow;
    for (let i = 0; i < list.length; i++) {
      const dr = list[i];
      if (dr.demolished) continue;                 // building is rubble — no door to swing
      const dxp = dr.wx - px, dzp = dr.wz - pz;
      const d2 = dxp * dxp + dzp * dzp;
      if (doLod) {
        if (d2 < 56 * 56 || dr.open || dr.t > 0.001 || dr._errand > (CBZ.now || 0)) _doorsNow.push(dr);
        const wantPivot = !flying && d2 < 160 * 160;
        if (dr.pivot && dr.pivot.visible !== wantPivot) dr.pivot.visible = wantPivot;
        if (dr.pivot2 && dr.pivot2.visible !== wantPivot) dr.pivot2.visible = wantPivot;
        if (dr.brass) {
          const wantBrass = wantPivot && d2 < 38 * 38;
          if (dr.brass.visible !== wantBrass) dr.brass.visible = wantBrass;
          if (dr.brass2 && dr.brass2.visible !== wantBrass) dr.brass2.visible = wantBrass;
        }
      }
      if (flying) continue;
      if (dr.pane) {
        if (doLod) dr._veilTo = veilWanted(dr, d2);
        const v = dr._veil, to = dr._veilTo; if (to != null && v !== to && v !== -1) veilDoor(dr, v == null || doLod && d2 > 56 * 56 ? to : to > v ? Math.min(to, v + dt / 0.7) : Math.max(to, v - dt / 0.7));
      }
      const farFromPlayer = d2 > 1600;   // 40m: skip cold distant doors
      // (somebody with business inside is at it, errand.js: a shop's door opened for nobody unless you were within forty
      // metres, and a thief two streets off stood before the shut leaf until he gave it up)
      if (farFromPlayer && !dr.open && dr.t <= 0.001 && !(dr._errand > (CBZ.now || 0))) continue;
      const wasOpen = dr.open;
      const playerNear = playerAtDoor(dr);
      const farDoor = d2 > 10 * 10 && !dr.open && !playerNear;
      const near = (farDoor && ((_doorSkipF + i) & 3) !== 0) ? !!dr._lastOcc : (dr._lastOcc = doorOccupied(dr, true));
      // you walk at a door you have no key to: it is tried, and it is locked
      if (playerNear && !dr.open && dr.t <= 0 && dr._playerLock && dr._playerLock(dr)) {
        if (CBZ.doorDenied) CBZ.doorDenied(dr,dr.wx,dr.wz);
        else if (CBZ.bodyDoors?.walksAt?.(CBZ.player)) CBZ.bodyDoors.rattle?.(dr,CBZ.player,null,dr.wx,dr.wz);
      }
      if (dr.home && dr.noAuto && !playerNear) dr.noAuto = false;
      if (!playerNear && !dr.open) dr._heave = 0;
      if (near && playerNear && heavy(dr, dt)) { /* in a moment */ }
      else if (near) { dr.open = true; dr.hold = 1.8; if (dr.home && playerNear && !dr.noAuto && !(dr._playerLock && dr._playerLock(dr))) dr.stay = true; }
      else if (dr.stay) { /* left open */ }
      else if (dr.hold > 0) { dr.hold -= dt; if (dr.hold <= 0) dr.open = false; }
      if (dr.home && dr.stay !== dr._staySaid) { if (dr._staySaid != null && CBZ.doorwork) CBZ.doorwork.moved(dr, dr.stay); dr._staySaid = dr.stay; }      // (left open, or shut by hand: for the others too)
      if (dr.open !== wasOpen) {
        // (it is heard to open when it comes off its frame, and to shut when it is in it again: below)
        if (dr.open) { dr.playerSoundCycle = playerNear; playPhysicalDoor(dr, true, playerNear); }
      }

      // ease the swing toward target (open=1 / closed=0)
      let target = dr.open ? 1 : 0;
      if (!dr.open) dr._who = null;
      if (Math.abs(dr.t - target) > 0.001) {
        /* A DOOR IS PUSHED AWAY FROM YOU. The leaf is solid (systems/doorleaf.js):
           a house door you walk into from the hall used to swing in, across
           you, and the leaf swept you into the pocket behind it. Leaving
           from inside, it now swings out onto the step (a recessed door has
           no room for that and keeps its inward swing: it is pulled). And a body running into a leaf drives
           it at its own pace: the swing is no slower than he is. */
        if (target === 1 && dr.t < 0.02) {
          const P = CBZ.player && CBZ.player.pos, me = CBZ.bodyDoors && CBZ.bodyDoors.me;
          dr.swingSign = (!dr.recess && dr.leaf && P && (dr._who ? dr._who === me : playerNear) &&
            (P.x - dr.wx) * dr.inx + (P.z - dr.wz) * dr.inz > 0) ? -1 : 1;
        }
        const sg = dr.swingSign || 1;
        // pushed open by a hand, a leaf is as far open as he has come (systems/bodydoors.js push)
        if (dr.sliding) dr._who = null;      // (glass that slides has no leaf for a hand to push)
        const mine = !!dr._who && !!CBZ.bodyDoors && dr._who === CBZ.bodyDoors.me;
        if (target === 1 && dr._who) {
          const wp = dr._who.pos, into = wp ? (wp.x - dr.wx) * dr.inx + (wp.z - dr.wz) * dr.inz : 9; if (dr._pw !== dr._who) { dr._pull = into > 0 && sg > 0; dr._pArm = null; }
          const s = wp ? (dr._pull || sg < 0 ? into : -into) : -9;
          if (dr._pw !== dr._who || !dr._plf) dr._plf = dr.leaf2 && wp && dr.pivot2 && nearer(dr.pivot2, dr.pivot, wp) ? dr.leaf2 : dr.leaf;      // (of two leaves, the one he started on)
          const lim = CBZ.bodyDoors ? CBZ.bodyDoors[dr._pull ? "pull" : "push"](dr, dr._who, s, dr._plf, dr.maxAng, dt) : null;
          if (lim == null) dr._who = null; else target = Math.max(dr.t, lim);
        }
        const BD = CBZ.bodyDoors;
        if (dr.sliding && BD && BD.slide) BD.slide(dr, target, dt);
        else if (BD && BD.swing) BD.swing(dr, target, dt, dr._who ? (mine ? 40 : true) : false, dr.open && playerNear ? 1.2 + (CBZ.player.speed || 0) * 0.9 : 0);
        else dr.t += (target - dr.t) * Math.min(1, dt * 6.5);
        if (Math.abs(dr.t - target) < 0.01 && !(target === 1 && Math.abs(dr.tv || 0) > 0.12)) dr.t = target;
        if (!dr.open && dr.t <= 0) { playPhysicalDoor(dr, false, !!dr.playerSoundCycle); dr.playerSoundCycle = false; }
        if (!dr.sliding) hingeAt(dr, 0, 0);
      }

      // (struck and still shut, it shudders on its hinges: the leaf that has it, and the other a third of that; city/doorwork.js)
      if (dr.shakeT > 0 && dr.pivot && dr.pivot.isObject3D && CBZ.bodyDoors) { const q = CBZ.bodyDoors.shake(dr, dt); if (dr.shakeL) hingeAt(dr, -q * 0.35, q); else hingeAt(dr, q, -q * 0.35); }

      // Collider sync is evaluated EVERY frame (not only mid-swing) so the
      // doorway is reliably passable while open and reliably solid once shut.
      //  - drop the collider as soon as the leaf has swung clear (t > 0.30) so
      //    you can actually walk through the gap you can see is open;
      //  - restore it once the leaf is MOSTLY shut (t < 0.25) AND nobody is in
      //    the doorway. Re-adding at 0.25 (not the old 0.12) closes the gap
      //    where the leaf looked nearly shut but the wall collider was still
      //    pulled — you could ghost through a door that visually read closed.
      //    The doorOccupied guard below still prevents snapping a wall onto an
      //    actor lingering in the gap, so this is safe to tighten.
      if (dr._palmL && !dr._who) dr._palmL = null;
      // (IN PLACE: colliderRemove/colliderAdd edit only the door's grid
      // cells. This used to splice the 140k-box array and mark the whole
      // broadphase dirty, so every door that swung near you cost a full
      // grid rebuild — tens of ms — on the next collide: a hitch per door.)
      // (or as soon as a hand has it moving: he is right behind it)
      if (dr.colIn && (dr.t > 0.30 || (dr._who && dr._pw === dr._who && dr._palmL && !dr._pull && dr._ps < (dr._who.isPlayer ? 0.8 : 0.6)))) {
        CBZ.colliderRemove(dr.col);
        dr.colIn = false;
        // the doorway is open; the leaf standing in the room is solid (systems/doorleaf.js). A terminal's glass slides
        // along its own wall (city/airport_kit.js door): no leaf stands in the room, and its pivot is a number, no Object3D
        if (CBZ.doorLeaf && !dr.sliding) CBZ.doorLeaf.set(dr, [dr.pivot, dr.pivot2], true);
      } else if (!dr.colIn && dr.t < 0.25) {
        // leaf is shut. If someone is still standing in the gap, hold it open a
        // beat longer rather than trapping them; otherwise re-solidify the wall.
        if (doorOccupied(dr, true)) {
          dr.open = true; dr.hold = Math.max(dr.hold, 0.4);
        } else {
          if (CBZ.colliders.indexOf(dr.col) === -1) CBZ.colliderAdd(dr.col);
          dr.colIn = true;
          if (CBZ.doorLeaf) CBZ.doorLeaf.set(dr, null, false);
        }
      }
    }
  });

  // restore every door to CLOSED for a new game (collider back in place)
  CBZ.cityDoorsReset = function () {
    if (CBZ.doorwork) CBZ.doorwork.reset();              // (what was broken is hung again)
    if (CBZ.doorLeaf) CBZ.doorLeaf.clear();
    for (const dr of cityDoors) {
      if (CBZ.doorwork) CBZ.doorwork.mend(dr, true); dr.shakeT = 0; dr._who = null;
      dr.open = false; dr.hold = 0; dr.t = 0; dr.playerSoundCycle = false; dr.pivot.rotation.y = 0; dr.stay = false; dr.noAuto = false; dr.swingSign = 1;
      if (dr.pivot2) dr.pivot2.rotation.y = 0;
      if (dr.demolished) continue;                 // demolition owns this door's collider until rebuilt
      if (!dr.colIn) { if (CBZ.colliders.indexOf(dr.col) === -1) CBZ.colliders.push(dr.col); dr.colIn = true; }
    }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  };

  // Expose the live door array to the shared nav module (citynav.js): it
  // snapshots door {wx,wz,inx,inz} for the flee-EQS and reads .open/.t per
  // frame to treat an open leaf as a passable gap. Read-only consumer; the
  // door sim above remains the sole writer.
  CBZ.cityDoorsGet = function () { return cityDoors; };
  // the hinged street door, for a builder that lays its own walls round a
  // doorway (city/govcomplex.js's motor pools): same leaf, collider, opener
  CBZ.cityDoorPanel = makeDoorPanel;

  // Business catalogue. `sign` = awning/sign colour; `name` shown on the
  // door + HUD; `kind` = the shop kind city/shops.js switches on.
  const SHOPS = [
    { kind: "guns",     name: "Lock & Load Firearms", sign: 0x394b2e, storeys: 1, retail: true },
    { kind: "jewelry",  name: "Carat & Karat Jewelers", sign: 0xf2c43d, storeys: 1, retail: true },
    { kind: "pawn",     name: "Last Chance Pawn", sign: 0x8a5a2b, storeys: 1, retail: true },
    { kind: "gas",      name: "Pump & Go Fuel",  sign: 0xe24b4b, storeys: 1, gas: true, retail: true },
    { kind: "clothing", name: "Threads & Drip",  sign: 0xc792ea, storeys: 1, retail: true },
    { kind: "drugs",    name: "The Trap House",  sign: 0x4caf6e, storeys: 1, retail: true },
    { kind: "food",     name: "The Greasy Spoon", sign: 0xff9e6b, storeys: 1, retail: true },
    { kind: "bar",      name: "Velvet Club",     sign: 0xe85d8a, storeys: 2 },
    { kind: "bank",     name: "Meridian Trust",  sign: 0x5b8bff, storeys: 2 },
    { kind: "hardware", name: "Hammer & Nail Hardware", sign: 0xffd166, storeys: 1, retail: true },
    { kind: "gym",      name: "Iron Temple Gym", sign: 0x66d9c0, storeys: 1, retail: true },
    { kind: "security", name: "Bayfront Security", sign: 0x49566b, storeys: 1 },
    { kind: "hospital", name: "City Hospital",   sign: 0xe8e8ee, storeys: 2, hospital: true },
    { kind: "barber",   name: "Fresh Cuts",      sign: 0x6bb6ff, storeys: 1, retail: true },
    // SHADES — the sunglass store. Its whole stock is the glasses slot
    // (economy.js SHOP_STOCK.eyewear), every pair a real frame that goes on
    // your face, standing on the shelves as its own model.
    { kind: "eyewear",  name: "Shades Optical",  sign: 0x2f3a4a, storeys: 1, retail: true },
    // every shoe in it a real one (entities/shoepack.js), one of each on the wall, pairs on the tables
    { kind: "shoes",    name: "Sole Street",     sign: 0x8a5a34, storeys: 1, retail: true },
    { kind: "electronics", name: "Volt Electronics", sign: 0x39d0c0, storeys: 1, retail: true },
    // the chemist's: medicine over the dispensary counter, first aid, drinks
    // and the small things a drugstore keeps by its till
    { kind: "pharmacy", name: "Crownhill Pharmacy", sign: 0x2f8a5a, storeys: 1, retail: true },
    { kind: "carlot",   name: "Premium Autos",   sign: 0xe88a3c, storeys: 1, carlot: true, retail: true },
    { kind: "realtor",  name: "Keystone Realty", sign: 0x4fd0a0, storeys: 1, realtor: true },
    { kind: "chop",     name: "Cut-Rate Chop Shop", sign: 0xd0a23c, storeys: 1, chop: true, retail: true },
    { kind: "casino",   name: "The Golden Ace Casino", sign: 0xc9a227, storeys: 2 },
    { kind: "raceway",  name: "City Speedway",   sign: 0x2f6fed, storeys: 1 },
    { kind: "arena",    name: "The Coliseum Fight Club", sign: 0xd94f45, storeys: 2 },
    { kind: "paintball", name: "Splat Zone Paintball", sign: 0x7ed957, storeys: 1 },
    { kind: "transit",  name: "Central Transit", sign: 0x39c0d0, storeys: 1 },
    { kind: "cityhall", name: "City Hall",       sign: 0xd8dde8, storeys: 2 },
    { kind: "airfield", name: "Skyline Airfield", sign: 0x8a93a3, storeys: 1 },
  ];
  const TOWER_PALETTE = [0x5b6b82, 0x6f7e96, 0x8a98ac, 0x49566b, 0x7a6f8c, 0x5e7d86];

  // ---- DISTRICT MATERIAL / FACADE KITS (PROCGEN.md roadmap #7) -----------
  // Wall palette + glass-tint bias, keyed by
  // district kind (city/config.js CITY.districts[].kind, read via the city's
  // districtKind(lot) and threaded into makeBuilding as opts.district). Same
  // shell code, different NEIGHBOURHOOD READ per district. Window cells are
  // always intentional glazing: no random grey blank panels and no facade AC
  // boxes or arbitrary projecting "balcony" boxes. Whole windowless service
  // floors are authored at the building level rather than sprinkled randomly
  // across a facade.
  const DISTRICT_KITS = {
    core:        { hueJitter: 4,  satMul: [1.00, 1.05], lightMul: [1.00, 1.05], glassTintBias: 0 },
    commercial:  { hueJitter: 8,  satMul: [0.95, 1.08], lightMul: [0.96, 1.06], glassTintBias: 1 },
    residential: { hueJitter: 14, satMul: [0.90, 1.12], lightMul: [0.92, 1.08], glassTintBias: 0 },
    projects:    { hueJitter: 10, satMul: [0.55, 0.82], lightMul: [0.76, 0.92], glassTintBias: 2 },
    industrial:  { hueJitter: 10, satMul: [0.60, 0.86], lightMul: [0.78, 0.94], glassTintBias: 2 },
  };
  const DEFAULT_KIT = { hueJitter: 10, satMul: [0.92, 1.08], lightMul: [0.94, 1.06], glassTintBias: 0 };

  // hue-locked wall jitter: keep the district's hue family but jitter sat/light
  // a touch per-building so a whole block isn't one flat colour. Position-hashed
  // (CBZ.hash01) off the building's world origin — deterministic, no rng() draw,
  // so this can never desync the city's shared RNG stream.
  function districtWallColor(hex, kit, ox, oz) {
    const c = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    const hj = CBZ.hash01(ox, oz, 0xd15c) - 0.5;         // -0.5..0.5
    const sj = CBZ.hash01(ox, oz, 0xd15d);
    const lj = CBZ.hash01(ox, oz, 0xd15e);
    hsl.h = (hsl.h + hj * (kit.hueJitter / 360) + 1) % 1;
    hsl.s = Math.max(0, Math.min(1, hsl.s * (kit.satMul[0] + sj * (kit.satMul[1] - kit.satMul[0]))));
    hsl.l = Math.max(0, Math.min(1, hsl.l * (kit.lightMul[0] + lj * (kit.lightMul[1] - kit.lightMul[0]))));
    c.setHSL(hsl.h, hsl.s, hsl.l);
    return c.getHex();
  }

  /* ---- MERGED BOXES, WITHOUT THE BOXES ---------------------------------
     The deco path used to make a THREE.BoxGeometry per trim box (six
     buildPlane calls pushing into JS arrays, three typed-array copies, a
     translate through Vector3 + a normal-matrix inverse), then hand hundreds
     of them to BufferGeometryUtils.mergeBufferGeometries, which copies them
     all again. That was most of makeBuilding. This writes the merged
     geometry straight into its final typed arrays with the SAME arithmetic:
     BoxGeometry's buildPlane expressions (width/1, width/2, ix*seg - half,
     x*udir), Float32 storage, then Vector3.applyMatrix4's translation
     expression on the stored values, normals/uv/index off a real r128
     BoxGeometry template (the normal only depends on the signs of the dims).
     Same attribute order, same index type rule, same mergedUserData. */
  const _boxNrm = new Map();                 // sign pattern -> 72 normals (a real translated BoxGeometry's)
  let _boxUv = null, _boxIdx = null;
  function boxTemplate(bw, bh, bd) {
    const key = (bw > 0 ? 1 : 0) | (bh > 0 ? 2 : 0) | (bd > 0 ? 4 : 0) | (-bw > 0 ? 8 : 0) | (-bh > 0 ? 16 : 0) | (-bd > 0 ? 32 : 0);
    let n = _boxNrm.get(key);
    if (!n) {
      const g = new THREE.BoxGeometry(bw, bh, bd);
      g.translate(1.5, -2.25, 3.125);
      n = new Float32Array(g.attributes.normal.array);
      if (!_boxUv) { _boxUv = new Float32Array(g.attributes.uv.array); _boxIdx = Array.from(g.index.array); }
      _boxNrm.set(key, n);
      g.dispose();
    }
    return n;
  }
  const _bp = new Float64Array(3);
  // one buildPlane (gridX = gridY = 1), BoxGeometry's own expressions; writes
  // 4 vertices at `o` (float32 via the target array)
  function boxPlane(P, o, u, v, w, udir, vdir, width, height, depth) {
    const segmentWidth = width / 1, segmentHeight = height / 1;
    const widthHalf = width / 2, heightHalf = height / 2, depthHalf = depth / 2;
    for (let iy = 0; iy < 2; iy++) {
      const y = iy * segmentHeight - heightHalf;
      for (let ix = 0; ix < 2; ix++) {
        const x = ix * segmentWidth - widthHalf;
        _bp[u] = x * udir; _bp[v] = y * vdir; _bp[w] = depthHalf;
        P[o] = _bp[0]; P[o + 1] = _bp[1]; P[o + 2] = _bp[2];
        o += 3;
      }
    }
    return o;
  }
  // boxes: flat [lx, ly, lz, bw, bh, bd, ...]; n boxes. Returns the geometry
  // mergeBufferGeometries(boxes.map(BoxGeometry(bw,bh,bd).translate(lx,ly,lz))) returns.
  //
  // THE ARRAYS ARE WRITTEN THE FIRST TIME ANYBODY READS THEM. A building's
  // trim is one of these per colour, and most of them never need their
  // vertices in JS: the batch pass reads them once to merge them (and throws
  // them away), a slice or the streamed city prunes the far ones before that
  // (they were ~100 MB of arrays held by lot records in a far slice, and a
  // 285 MB garbage spike in the whole-city build), and the GPU reads what is
  // drawn. So the geometry keeps its box list (6 numbers a box instead of
  // ~800 bytes of vertices) and each attribute's `array` is an accessor that
  // runs the same arithmetic as before, once, on first read. Bounds are the
  // boxes' own, so pruning and culling never trigger it.
  function lazyAttr(Ctor, itemSize, count, get, normalized) {
    const a = new THREE.BufferAttribute(new Ctor(0), itemSize, !!normalized);
    a.count = count;
    a.array = null;
    a._cbzMake = get;
    return a;
  }
  /* A PHONE'S TRIM: the same boxes without the faces nobody sees: the edges of a board under 55 mm (a stick keeps its sides), the top of a ledge over one's head, the back against the wall
     (hw, hd: the walls' outer planes, up to the roof at top), the underside of what stands on the ground. About half. */
  /* Written straight into a scratch and cut to length. As growing plain lists, with five small arrays a face, this was
     ~130 MB of garbage in one stretch of the tour, among which the lasting records were born. The scratch holds one face
     per box side of the largest call so far. */
  let _lbP = null, _lbN = null, _lbU = null, _lbI = null;
  function leanBoxGeometry(boxes, n, hw, hd, top) {
    const near = 0.06;
    if (!_lbP || _lbP.length < n * 72) { const c = Math.max(256, n) * 6; _lbP = new Float32Array(c * 12); _lbN = new Int8Array(c * 12); _lbU = new Float32Array(c * 8); _lbI = new Uint32Array(c * 6); }
    const P = _lbP, N = _lbN, U = _lbU, I = _lbI;
    let f = 0;                                                                     // faces written
    const corner = function (o, i, ax, sg, x, y, z) {
      P[o] = x; P[o + 1] = y; P[o + 2] = z;
      N[o] = ax === 0 ? 127 * sg : 0; N[o + 1] = ax === 1 ? 127 * sg : 0; N[o + 2] = ax === 2 ? 127 * sg : 0;
      const u = f * 8 + i * 2; U[u] = i === 1 || i === 2 ? 1 : 0; U[u + 1] = i > 1 ? 1 : 0;
    };
    const face = function (ax, sg, x0, x1, y0, y1, z0, z1) {
      const p = f * 12, v = f * 4, j = f * 6;
      if (ax === 0) {
        const x = sg > 0 ? x1 : x0, za = sg > 0 ? z1 : z0, zb = sg > 0 ? z0 : z1;
        corner(p, 0, ax, sg, x, y0, za); corner(p + 3, 1, ax, sg, x, y0, zb); corner(p + 6, 2, ax, sg, x, y1, zb); corner(p + 9, 3, ax, sg, x, y1, za);
      } else if (ax === 1) {
        const y = sg > 0 ? y1 : y0, za = sg > 0 ? z1 : z0, zb = sg > 0 ? z0 : z1;
        corner(p, 0, ax, sg, x0, y, za); corner(p + 3, 1, ax, sg, x1, y, za); corner(p + 6, 2, ax, sg, x1, y, zb); corner(p + 9, 3, ax, sg, x0, y, zb);
      } else {
        const xa = sg > 0 ? x0 : x1, xb = sg > 0 ? x1 : x0, za = sg > 0 ? z1 : z0;
        corner(p, 0, ax, sg, xa, y0, za); corner(p + 3, 1, ax, sg, xb, y0, za); corner(p + 6, 2, ax, sg, xb, y1, za); corner(p + 9, 3, ax, sg, xa, y1, za);
      }
      I[j] = v; I[j + 1] = v + 1; I[j + 2] = v + 2; I[j + 3] = v; I[j + 4] = v + 2; I[j + 5] = v + 3;
      f++;
    };
    for (let b = 0; b < n; b++) {
      const k = b * 6, w = boxes[k + 3], h = boxes[k + 4], d = boxes[k + 5];
      const x0 = boxes[k] - w / 2, x1 = x0 + w, y0 = boxes[k + 1] - h / 2, y1 = y0 + h, z0 = boxes[k + 2] - d / 2, z1 = z0 + d, on = y1 < top + 0.05;
      const e = w + h + d - Math.min(w, h, d) - Math.max(w, h, d) > 0.08 ? 0.055 : 0;
      if (h >= e && d >= e) { if (!(on && x1 < 0 && x1 > -hw - near)) face(0, 1, x0, x1, y0, y1, z0, z1); if (!(on && x0 > 0 && x0 < hw + near)) face(0, -1, x0, x1, y0, y1, z0, z1); }
      if (w >= e && d >= e) { if (!(on && y0 > 1.8 && Math.min(w, d) < 0.16)) face(1, 1, x0, x1, y0, y1, z0, z1); if (y0 > 0.05) face(1, -1, x0, x1, y0, y1, z0, z1); }
      if (w >= e && h >= e) { if (!(on && z1 < 0 && z1 > -hd - near)) face(2, 1, x0, x1, y0, y1, z0, z1); if (!(on && z0 > 0 && z0 < hd + near)) face(2, -1, x0, x1, y0, y1, z0, z1); }
    }
    if (!f) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P.slice(0, f * 12), 3)); g.setAttribute("normal", new THREE.BufferAttribute(N.slice(0, f * 12), 3, true)); g.setAttribute("uv", new THREE.BufferAttribute(U.slice(0, f * 8), 2));
    const ix = I.subarray(0, f * 6);
    g.setIndex(new THREE.BufferAttribute(f * 4 > 65535 ? ix.slice() : new Uint16Array(ix), 1)); g.computeBoundingSphere();
    if (_lbP.length > 73728) _lbP = _lbN = _lbU = _lbI = null;      // (a tower's thousand boards: that much is not kept)
    return g;
  }
  function mergedBoxGeometry(boxes, n) {
    const mob = !!CBZ.isMobileDevice;
    const BX = (mob ? Float32Array : Float64Array).from(boxes.length === n * 6 ? boxes : boxes.slice(0, n * 6));
    let built = null;
    function build() {
      if (built) return built;
      const P = new Float32Array(n * 72), N = mob ? new Int8Array(n * 72) : new Float32Array(n * 72), U = new Float32Array(n * 48);
      const I = n * 24 - 1 > 65535 ? new Uint32Array(n * 36) : new Uint16Array(n * 36);
      boxTemplate(BX[3], BX[4], BX[5]);
      const tu = _boxUv, ti = _boxIdx;
      for (let b = 0; b < n; b++) {
        const k = b * 6, lx = BX[k], ly = BX[k + 1], lz = BX[k + 2];
        const bw = BX[k + 3], bh = BX[k + 4], bd = BX[k + 5];
        const o0 = b * 72;
        let o = o0;
        o = boxPlane(P, o, 2, 1, 0, -1, -1, bd, bh, bw);     // px
        o = boxPlane(P, o, 2, 1, 0, 1, -1, bd, bh, -bw);     // nx
        o = boxPlane(P, o, 0, 2, 1, 1, 1, bw, bd, bh);       // py
        o = boxPlane(P, o, 0, 2, 1, 1, -1, bw, bd, -bh);     // ny
        o = boxPlane(P, o, 0, 1, 2, 1, -1, bw, bh, bd);      // pz
        o = boxPlane(P, o, 0, 1, 2, -1, -1, bw, bh, -bd);    // nz
        // translate: Vector3.applyMatrix4 with makeTranslation(lx, ly, lz),
        // element by element, on the stored float32 values
        for (let i = o0; i < o; i += 3) {
          const x = P[i], y = P[i + 1], z = P[i + 2];
          const w = 1 / (0 * x + 0 * y + 0 * z + 1);
          P[i] = (1 * x + 0 * y + 0 * z + lx) * w;
          P[i + 1] = (0 * x + 1 * y + 0 * z + ly) * w;
          P[i + 2] = (0 * x + 0 * y + 1 * z + lz) * w;
        }
        const tn = boxTemplate(bw, bh, bd);
        if (mob) {
          for (let j = 0; j < 72; j++) {
            const q = Math.round(tn[j] * 127);
            N[o0 + j] = q < -127 ? -127 : (q > 127 ? 127 : q);
          }
        } else {
          N.set(tn, o0);
        }
        U.set(tu, b * 48);
        const io = b * 36, vo = b * 24;
        for (let j = 0; j < 36; j++) I[io + j] = ti[j] + vo;
      }
      built = { P: P, N: N, U: U, I: I };
      return built;
    }
    let builtLeft = 4;
    function take(k) {
      const b = build();
      const v = b[k];
      b[k] = null;
      if (--builtLeft <= 0) built = null;
      return v;
    }
    const g = new THREE.BufferGeometry();
    const nv = n * 24;
    /* THE BATCH PASS READS THE BOXES, NOT THE ARRAYS (core/batch.js): one box
       at a time into a 24-vertex scratch, the same float32 arithmetic as
       build() above, so a trim geometry that is merged away never allocates
       its own arrays at all (they were ~285 MB of build garbage citywide). */
    g._cbzBoxSource = {
      n: n, idx: null,
      built: function () { return built !== null || builtLeft < 4; },
      box: function (b, P, N) {
        if (!_boxUv) boxTemplate(BX[3], BX[4], BX[5]);
        const k = b * 6, lx = BX[k], ly = BX[k + 1], lz = BX[k + 2];
        const bw = BX[k + 3], bh = BX[k + 4], bd = BX[k + 5];
        let o = 0;
        o = boxPlane(P, o, 2, 1, 0, -1, -1, bd, bh, bw);
        o = boxPlane(P, o, 2, 1, 0, 1, -1, bd, bh, -bw);
        o = boxPlane(P, o, 0, 2, 1, 1, 1, bw, bd, bh);
        o = boxPlane(P, o, 0, 2, 1, 1, -1, bw, bd, -bh);
        o = boxPlane(P, o, 0, 1, 2, 1, -1, bw, bh, bd);
        o = boxPlane(P, o, 0, 1, 2, -1, -1, bw, bh, -bd);
        for (let i = 0; i < o; i += 3) {
          const x = P[i], y = P[i + 1], z = P[i + 2];
          const w = 1 / (0 * x + 0 * y + 0 * z + 1);
          P[i] = (1 * x + 0 * y + 0 * z + lx) * w;
          P[i + 1] = (0 * x + 1 * y + 0 * z + ly) * w;
          P[i + 2] = (0 * x + 0 * y + 1 * z + lz) * w;
        }
        N.set(boxTemplate(bw, bh, bd), 0);
        return _boxIdx;
      },
    };
    const nAttr = lazyAttr(mob ? Int8Array : Float32Array, 3, nv, function () { return take("N"); }, mob);
    const uAttr = lazyAttr(Float32Array, 2, nv, function () { return take("U"); }, false);
    g.setIndex(lazyAttr(nv - 1 > 65535 ? Uint32Array : Uint16Array, 1, n * 36, function () { return take("I"); }, false));
    g.setAttribute("position", lazyAttr(Float32Array, 3, nv, function () { return take("P"); }, false));
    g.setAttribute("normal", nAttr);
    g.setAttribute("uv", uAttr);
    if (CBZ.deviceClass === "phone") {
      const hookGo = function (name, attr) {
        attr.onUpload(function () {
          if (CBZ.gpuOnlyAttrs && !attr._cbzGO && !attr._cbzMake) CBZ.gpuOnlyAttrs(g, [name]);
        });
      };
      hookGo("normal", nAttr);
      hookGo("uv", uAttr);
    }
    // bounds from the boxes themselves (what computeBoundingBox would find)
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let b = 0; b < n; b++) {
      const k = b * 6, hx = Math.abs(BX[k + 3]) / 2, hy = Math.abs(BX[k + 4]) / 2, hz = Math.abs(BX[k + 5]) / 2;
      if (BX[k] - hx < x0) x0 = BX[k] - hx; if (BX[k] + hx > x1) x1 = BX[k] + hx;
      if (BX[k + 1] - hy < y0) y0 = BX[k + 1] - hy; if (BX[k + 1] + hy > y1) y1 = BX[k + 1] + hy;
      if (BX[k + 2] - hz < z0) z0 = BX[k + 2] - hz; if (BX[k + 2] + hz > z1) z1 = BX[k + 2] + hz;
    }
    g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    return g;
  }

  /* WHAT A SHELL IS BUILT OF AND WHAT COLOUR ITS WALLS ARE, from its
     position, its caller's colour and opts alone (no geometry, no rng): the
     facade family (office / retail / brick / civic / fortified), the masonry
     colourway, and the final wall colour. makeBuilding builds with it, and
     the far copy of a shell that is not built yet (city/metro.js BUILT: a
     streamed town's parcel, a deferred apartment block) is painted with it,
     so the copy is the colour the shell will be. */
  function shellColorway(ox, oz, color, opts) {
    opts = opts || {};
    const DKIT = DISTRICT_KITS[opts.district] || DEFAULT_KIT;
    const MASONRY_ON = !(CBZ.CONFIG && CBZ.CONFIG.BLD_MASONRY_V1 === false);
    let FACADE = opts.facade ||
      (opts.retail || opts.showroom ? "retail"
        : "office");
    if (FACADE === "residential") FACADE = MASONRY_ON ? "brick" : "office";
    // A civic owner may opt one landmark back into the monumental grammar
    // without reviving the retired citywide brick/masonry pass. This is the
    // narrow seam used by the Executive Mansion: a declared dome and Doric
    // order must not collapse into a curtain-wall office merely because
    // residential masonry is disabled globally.
    const landmarkCivic = FACADE === "civic" && opts.civic && opts.civic.monumental === true;
    if (!MASONRY_ON && !landmarkCivic &&
        (FACADE === "brick" || FACADE === "civic" || FACADE === "fortified")) FACADE = "office";
    // (A 45% position-hashed "masonry share" for callers with no facade
    // preference used to flip town shells to punched brick one by one. The
    // facade kit's neighbourhood pick — facadeAutoDress, below — now decides
    // what a street is built of, for the whole street at once.)
    const punched = FACADE === "brick";
    const civicF = FACADE === "civic";
    const fortified = FACADE === "fortified";
    const MASONRY = punched || civicF || fortified;
    // MASONRY PALETTE — a SMALL fixed colourway set (world/textures_masonry.js)
    // deliberately shared city-wide so the flat structural walls still bucket
    // together for core/batch.js. Position-hashed pick (never rng), so lot #23's
    // brick colour is decidable without building lots 0..22.
    const civicSpec = opts.civic || null;
    let MPAL = null;
    if (MASONRY && CBZ.masonryPalette) {
      // ashlar STONE for the monumental trades; the humbler civic kinds that
      // declare stone:false (a records office, a fire house) are brick, because
      // that is what the real ones are built of.
      const fam = (civicSpec && civicSpec.stone === false) ? "brick"
        : ((civicF || fortified || (civicSpec && civicSpec.stone)) ? "ashlar" : "brick");
      const cwid = opts.masonry || (CBZ.masonryPick ? CBZ.masonryPick(fam, ox, oz, 0xb21c) : null);
      if (cwid) MPAL = CBZ.masonryPalette(cwid);
    }
    // DISTRICT WALL KIT: hue-locked jitter so buildings in the same district
    // read as a coherent palette family (core cool/clean, projects/industrial
    // grimier/desaturated) while still varying building-to-building. Applied
    // only when a district was actually threaded in, so callers that don't
    // pass one (island buildings, the flagship's raw 0x223040, etc.) render
    // exactly as before. MASONRY buildings skip it: their colourway IS the
    // curated family, and jittering it would break the wall↔veneer colour match
    // the batching split depends on.
    if (MPAL) color = MPAL.wall;
    else if (opts.district) color = districtWallColor(color, DKIT, ox, oz);
    return { facade: FACADE, punched: punched, civicF: civicF, fortified: fortified, masonry: MASONRY, mpal: MPAL, color: color };
  }
  CBZ.cityShellColorway = shellColorway;

  /* THE GRAMMAR A SHELL WEARS, from its position, storeys and opts alone. An
     explicit spec (or `false`) from the call site wins; otherwise facade_kit's
     coherent neighbourhood pick. makeBuilding dresses with it and fitShell
     (below) sizes the shell for it, so the two can never disagree. */
  function shellDress(ox, oz, storeys, opts) {
    opts = opts || {};
    if (opts.dress === false) return false;
    if (opts.dress) return opts.dress;
    return CBZ.facadeAutoDress ? CBZ.facadeAutoDress(ox, oz, storeys,
      opts.garageGround ? "deck" : opts.showroom ? "showroom" : opts.retail ? "shop" : null) : null;
  }
  /* WHAT A SHELL WILL LOOK LIKE BEFORE IT STANDS, for the copy that is seen from afar (city/metro.js BUILT). A plan said the
     paint its caller asked for; the shell wears its street's grammar over that paint, and a pale house arrived dark brown
     (eleven of the annex's thirty-three by more than 100 of 441 in RGB). The grammar is run dry here, as facadeReach runs
     it: its boxes are counted by the very skinNote / skinPick the shell uses, nothing is built. A grammar repeats itself
     storey by storey, so a tall one is run at a few storeys less than it may not go under.
     -> { hex, style } or null for a bare shell. */
  CBZ.cityShellSkin = function (ox, oz, w, d, storeys, doorSide, color, opts) {
    opts = opts || {};
    const dress = shellDress(ox, oz, storeys, opts), def = dress && dress.style && CBZ.facadeDef ? CBZ.facadeDef(dress.style) : null;
    if (!def || typeof CBZ.dressFacade !== "function") return null;
    const FH = (opts.fh > 2.4 && opts.fh < 12) ? +opts.fh : FH_STD;
    const st = Math.min(storeys, Math.max(def.minStoreys || 1, 12)), cw = shellColorway(ox, oz, color, opts), wall = cw.color;
    const acc = [new Map(), new Map(), new Map(), new Map()];
    const box = function (x, y, z, bw, bh, bd, col) { skinNote(acc, w, d, x, y, z, bw, bh, bd, col); };
    const nop = function () { return null; };
    const ctx = {
      ox: ox, oz: oz, w: w, d: d, storeys: st, FH: FH, WT: 0.4, rTop: st * FH, pp: 0.8, doorSide: doorSide || 0,
      slabCx: 0, slabCz: 0, slabW: w - 0.8, slabD: d - 0.8, garageGround: !!opts.garageGround, showroom: !!opts.showroom,
      civic: null, dress: dress, openRoof: true, dry: true, keepClear: shellKeepClear(w, d, doorSide || 0, FH, opts),
      pal: cw.mpal || { wall: wall, stone: shadeHex(wall, 0.72), dirt: 0x2a2420, kind: "brick", id: null },
      color: wall, TRIM: shadeHex(wall, 0.72), BASE: shadeHex(wall, 0.55), PIL: shadeHex(wall, 0.85), MULL: 0x262b31,
      hash: function (salt) { return CBZ.hash01 ? CBZ.hash01(ox, oz, salt) : 0.42; }, doorW: 1.6, doorH: 2.6,
      dbox: box, lbox: box, beam: nop, solid: nop, flag: nop, plat: nop, ball: nop, column: nop, cone: nop, disc: nop, lamp: nop, fix: nop,
      dome: nop, plaque: nop, seal: nop, frustum: nop, publishOrder: nop,
    };
    try { CBZ.dressFacade(ctx); } catch (e) { return null; }
    return { hex: skinMean(acc, w, d, st * FH, gradeHex(wall)), style: dress.style };
  };
  /* The volumes a grammar must leave open on this shell (building-local
     {x0,x1,y0,y1,z0,z1}): the caller's own (the mega-tower's executive
     storey) plus THE STOREFRONT BAY. A shop's ground storey on its door face
     belongs to the shop: the shell's clear glazing, its door, and the fascia +
     awning signAwning hangs on the header band. No grammar ornament may clad
     over it — every box a facade lays there is re-emitted around this volume
     (corner piers survive, 0.7 m each end). */
  function shellKeepClear(w, d, doorSide, FH, opts) {
    const kc = Array.isArray(opts.keepClear) ? opts.keepClear.slice() : [];
    if (opts.storefront === true || (opts.storefront !== false && (opts.retail || opts.showroom))) {
      const hz = doorSide === 0 || doorSide === 1;
      const span = hz ? w : d, half = (hz ? d : w) / 2;
      const sgn = (doorSide === 0 || doorSide === 2) ? -1 : 1;
      const out = opts.dress && opts.dress.front ? 0.12 : 40;      // (a town front stands its own walk and board there and leaves the glass and the door open: facades/townfronts.js)
      const n0 = sgn > 0 ? half - 0.05 : -half - out, n1 = sgn > 0 ? half + out : -half + 0.05;
      const t0 = -span / 2 + 0.7, t1 = span / 2 - 0.7;
      kc.push(hz ? { x0: t0, x1: t1, y0: -1, y1: FH - 0.02, z0: n0, z1: n1 }
                 : { x0: n0, x1: n1, y0: -1, y1: FH - 0.02, z0: t0, z1: t1 });
    }
    return kc.length ? kc : null;
  }

  /* SIZE THE SHELL FOR ITS FACADE. OWNER: "facades, many spill onto streets."

     Every lot used to be built as (parcel - a setback constant) and dressed
     afterwards, so a grammar whose entrance is deep — stone's terrace and
     flight (4.1 m), a Queen Anne porch (4.4 m), Greek Revival's stylobate
     (5.8 m) — either had its stairs sawn off at the parcel line (the
     downtown's fence) or ran them out over the footway and into the road
     (the towns, which had no fence at all). The facade's depth is a fact
     about the grammar, knowable before a single box is laid
     (CBZ.facadeReach dry-runs it), so the shell is sized from it:

       setback = max(the street's own setback, how far the facade stands
                     proud of the wall at this size)

     iterated, because a grammar re-proportions to its host (stone's terrace
     is 12% of the depth). The shell never shrinks under MIN_FRAC of its
     parcel (or 8 m): a lot too small for its grammar keeps a sane building
     and the parcel fence (makeBuilding opts.reach) trims the rest. Pass the
     result's `setback` as opts.reach so that fence is the parcel line.

     (cx, cz) parcel centre; (lotW, lotD) the parcel; minSetback the street's
     own build line; storeys + opts exactly as makeBuilding will get them.
     Returns { w, d, setback, need }. Pure: no rng, no scene graph. */
  // WHAT KIND OF STREET DOOR a shell gets (facade_openings FO.door kinds)
  const TOWNHOUSE_STYLES = { brickhouse: 1, queenanne: 1, victorian: 1 };
  const HOUSE_STYLES = { terracevilla: 1, executive: 1, manor: 1, ranch: 1, techhouse: 1, plantation: 1, greekrev: 1, spanish: 1, romanvilla: 1, georgian: 1, grandvictorian: 1, chalet: 1, hacienda: 1, machiya: 1, desertmod: 1, adobe: 1, metrohouse: 1, trailer: 1 };
  function shellDoorKind(opts, dressDef, storeys, FACADE) {
    if (opts.garageGround) return "deck";          // the drive-in bays on every face are its entrances
    if (dressDef && dressDef.door) return dressDef.door;   // the grammar says what its entrance is
    if (opts.showroom || opts.retail || opts.storefront) return "shop";
    if (opts.district === "industrial" || opts.industrial) return "service";
    if (dressDef && TOWNHOUSE_STYLES[dressDef.id] && storeys <= 4) return "townhouse";
    if (dressDef && HOUSE_STYLES[dressDef.id]) return "house";
    if (opts.office || FACADE === "office" && storeys >= 6 && !dressDef) return "office";
    if (storeys >= 3) return "lobby";
    return "house";
  }
  // OPEN-ROOF POLICY: every multi-storey tower / commercial / apartment shell
  // that can carry a rooftop elevator or helipad keeps an open flat roof field
  // (perimeter parapets, cornices and finials stay; blocking crowns/attics do
  // not). Classical civic domes/clock-towers and low-rise pitched houses keep
  // their real roofs and do not get rooftop elevator stops.
  const ENCLOSED_CROWN_STYLES = { pagoda: 1, mosque: 1, garage: 1 };
  function shellOpenRoof(storeys, dress, opts) {
    if (opts && opts.openRoof != null) return !!opts.openRoof;
    if (dress && dress.helideck) return true;
    const st = dress && dress.style;
    if (st && ENCLOSED_CROWN_STYLES[st]) return false;
    if (opts && opts.garageGround) return true;
    const civicCrown = !!(opts && opts.civic && opts.civic.crown !== "none");
    if (civicCrown) return false;
    if (storeys >= 5) return true;
    if (storeys < 2 || (opts && opts.abandoned)) return false;
    if (st && (HOUSE_STYLES[st] || (TOWNHOUSE_STYLES[st] && storeys <= 4))) return false;
    return true;
  }
  const FIT_MIN_FRAC = 0.55;
  const REACH_CACHE = new Map();
  function fitShell(cx, cz, lotW, lotD, minSetback, storeys, doorSide, opts) {
    opts = opts || {};
    let s = Math.max(0, minSetback || 0);
    const res = { w: lotW - 2 * s, d: lotD - 2 * s, setback: s, need: 0 };
    const dress = shellDress(cx, cz, storeys, opts);
    const dressDef = dress && dress.style && CBZ.facadeDef ? CBZ.facadeDef(dress.style) : null;
    const FH = (opts.fh > 2.4 && opts.fh < 12) ? +opts.fh : FH_STD;
    const sMax = Math.max(s, Math.min((lotW - Math.max(8, lotW * FIT_MIN_FRAC)) / 2, (lotD - Math.max(8, lotD * FIT_MIN_FRAC)) / 2));
    const sides = doorSide == null ? [0, 1, 2, 3] : [doorSide];
    const hash = function (salt) { return CBZ.hash01 ? CBZ.hash01(cx, cz, salt) : 0.42; };
    // the street door's own step / stoop / canopy (facade_openings FO.door)
    const FO = CBZ.facadeOpenings;
    const kind = shellDoorKind(opts, dressDef, storeys, shellColorway(cx, cz, 0x888888, opts).facade);
    const doorReach = FO && FO.doorReach && kind !== "deck"
      ? FO.doorReach(kind === "derelict" ? "house" : kind, { own: !!(dressDef && dressDef.ownDoor), light: kind !== "derelict" && kind !== "shop", canopy: opts.nameOver || dressDef && dressDef.canopy === false ? false : undefined }) : 0;
    // the facade's own depth at this size, per parcel (a grammar's details
    // are position-hashed: a brickhouse stoop varies 0.3 m lot to lot), per
    // style / storeys / program / door axis / 0.5 m of plan. ~0.4 ms a run.
    const kitReach = function (w, d, side) {
      if (!dressDef || typeof CBZ.facadeReach !== "function") return 0;
      const key = Math.round(cx) + "," + Math.round(cz) + "|" + dress.style + "|" + storeys + "|" + FH + "|" + (opts.garageGround ? "g" : opts.showroom ? "v" : "") +
        (shellKeepClear(1, 1, 0, FH, opts) ? "s" : "") + "|" + (side & 2) + "|" + Math.round(w * 2) + "x" + Math.round(d * 2);
      let r = REACH_CACHE.get(key);
      if (!r) {
        r = CBZ.facadeReach({
          ox: cx, oz: cz, w: w, d: d, storeys: storeys, FH: FH, WT: WT, rTop: storeys * FH, pp: 0.8, doorSide: side,
          slabCx: 0, slabCz: 0, slabW: w - 2 * WT, slabD: d - 2 * WT,
          garageGround: !!opts.garageGround, showroom: !!opts.showroom, civic: opts.civic || null, dress: dress,
          openRoof: shellOpenRoof(storeys, dress, opts),
          keepClear: shellKeepClear(w, d, side, FH, opts), doorW: DOORW, doorH: DOORH + 0.5,
          pal: { wall: 0x888888, stone: 0xbbbbbb, dirt: 0x2a2420, kind: "brick", id: null },
          color: 0x888888, TRIM: 0x666666, BASE: 0x4b4b4b, PIL: 0x777777, MULL: 0x262b31, hash: hash,
        });
        REACH_CACHE.set(key, r);
      }
      return Math.max(r[0], r[1], r[2], r[3]);
    };
    for (let it = 0; it < 4; it++) {
      const w = lotW - 2 * s, d = lotD - 2 * s;
      let need = doorReach;
      for (const side of sides) need = Math.max(need, kitReach(w, d, side));
      res.need = need;
      // 5 cm of air between the outermost piece and the footway's back edge
      const want = Math.min(sMax, need + 0.05);
      if (want <= s + 0.01) break;
      s = want;
    }
    res.setback = s; res.w = lotW - 2 * s; res.d = lotD - 2 * s;
    return res;
  }
  CBZ.cityFitShell = fitShell;

  /* THE STREET IDENTITY TABLE (cityBuildings reads it per lot; see the
     comment there). setback = the street's minimum build line. */
  const STREET_STYLE = {
    Midtown:    { grammar: "artdeco",                 shop: "artdeco", storeys: [12, 16], shopSt: 4, mixSt: 7, setback: 1.5, walls: [0xcfc2a4, 0xbdb096] },
    Eastgate:   { grammar: "brick",                   shop: "brick",   storeys: [10, 8], shopSt: 3, mixSt: 6, setback: 1.5, walls: [0x8a3b26, 0x7d3624] },
    Westend:    { grammar: "stone",                   shop: "stone",   storeys: [8, 10], shopSt: 3, mixSt: 6, setback: 1.5, walls: [0xcab99a, 0xb9a887] },
    Harborside: { grammar: "brick",                   shop: "brick",   storeys: [7, 6],  shopSt: 3, mixSt: 5, setback: 1.5, walls: [0x6e4634, 0x62402f] },
    Northpoint: { grammar: "brickhouse",              shop: "brick",   storeys: [3, 3],  shopSt: 2, setback: 3.5, walls: [0x98482e, 0x8c432c] },
    Crownhill:  { grammar: ["queenanne", "victorian"], shop: "stone",  storeys: [3, 3],  shopSt: 2, setback: 3.5, walls: [0x6f8ea4, 0xb09a78] },
    Southside:  { grammar: "brutalist",               shop: "brick",   storeys: [7, 8],  shopSt: 2, setback: 3.0, walls: [0x8c8983, 0x807d77] },
    Ironworks:  { grammar: "brick",                   shop: "brick",   storeys: [3, 3],  shopSt: 2, setback: 2.0, walls: [0x5c3a2c, 0x543428] },
    Dockyard:   { grammar: "brutalist",               shop: "brick",   storeys: [3, 4],  shopSt: 2, setback: 2.0, walls: [0x77746c, 0x6b6861] },
  };
  CBZ.CITY_STREET_STYLE = STREET_STYLE;
  /* ONE BUILD LINE PER STREET, deep enough for everything the street
     builds: its homes and towers in either grammar at either height, its
     storefronts (whose door-face ground storey the shop keeps clear) from
     shopSt to mixSt (a lot that wears something else, the bank's ashlar
     front, stands back further on its own: cityBuildings standBack). Each case is sized by
     fitShell (the facade's own depth, dry-run); the street takes the
     deepest, so every building on it still stands on one line. Cached per
     street + parcel size: no rng, no geometry. */
  const _streetSB = new Map();
  function streetSetbackFor(SS, cx, cz, lotW, lotD) {
    const key = SS.grammar + "|" + SS.shop + "|" + SS.setback + "|" + lotW + "x" + lotD;
    let sb = _streetSB.get(key);
    if (sb != null) return sb;
    sb = SS.setback;
    const fit = function (style, st, shop) {
      const def = CBZ.facadeDef ? CBZ.facadeDef(style) : null;
      if (!def || st < (def.minStoreys || 0) || st > (def.maxStoreys || Infinity)) return;
      const r = fitShell(cx, cz, lotW, lotD, SS.setback, st, null,
        shop ? { retail: true, storefront: true, dress: { style: style } } : { dress: { style: style } });
      if (r.setback > sb) sb = r.setback;
    };
    const grammars = Array.isArray(SS.grammar) ? SS.grammar : [SS.grammar];
    const heights = Array.isArray(SS.storeys) ? SS.storeys : [SS.storeys];
    for (const g of grammars) for (const st of heights) fit(g, st, false);
    for (const st of [SS.shopSt, SS.mixSt || SS.shopSt]) fit(SS.shop, st, true);
    _streetSB.set(key, sb);
    return sb;
  }
  CBZ.cityStreetSetback = streetSetbackFor;

  // ---- the enterable building (one group; switchback stairs to the roof) ----
  /* A DOOR SIDE IS A FACE INDEX: 0 -z (north), 1 +z (south), 2 -x (west),
     3 +x (east). Callers write it either way (the biome landmarks pass
     "south" / "north"), and the shell indexes FACES[doorSide]: a word there
     came back undefined and threw inside FO.door, aborting the landmass
     builder that raised it (the forest cabin, the desert's station store,
     diner and ore shed). Anything else falls to 3, as doorInfo always did. */
  const SIDE_OF = { north: 0, south: 1, west: 2, east: 3 };
  function sideIndex(s) {
    if (s === 0 || s === 1 || s === 2 || s === 3) return s;
    const k = SIDE_OF[String(s).toLowerCase()];
    return k != null ? k : 3;
  }
  CBZ.citySideIndex = sideIndex;
  function makeBuilding(root, ox, oz, w, d, storeys, color, doorSide, opts) {
    const it = buildingSteps(root, ox, oz, w, d, storeys, color, doorSide, opts, null); let r; do r = it.next(); while (!r.done); return r.value;
  }
  /* THE SAME HOUSE IN PIECES, for whoever builds while you look on (city/expansion.js: a
     tower came in one step of 70 to 95 ms on the Mac, a third of a second on a phone).
     `yield*` it; it stops where a few milliseconds are up (config.js CBZ.pacer): between
     its sections and inside the long passes over the trim. */
  makeBuilding.steps = function* (root, ox, oz, w, d, storeys, color, doorSide, opts) { return yield* buildingSteps(root, ox, oz, w, d, storeys, color, doorSide, opts, CBZ.pacer ? CBZ.pacer() : pacer()); };
  function pacer() { let due = performance.now() + 5; return function (on) { const t = performance.now(); if (!on && t < due) return false; due = t + 5; return true; }; }
  /* (a pass of city/facade_openings.js that can stop: on this pace, or to the end.
     Safari keeps a finished generator's last variables, and whoever ran it with yield* keeps the generator: for as long as
     the shell's lbox lives. Eight megabytes of these passes' tables stood behind 57 houses, so the pass is let go here) */
  function* paced(it, pace) { let q = it.next(); while (!q.done) { if (pace) { yield; pace(true); } q = it.next(); } const v = q.value; it = q = null; return v; }
  const NOPACE = function () { return false; };
  function* buildingSteps(root, ox, oz, w, d, storeys, color, doorSide, opts, pace) {
    const late = pace || NOPACE;
    doorSide = sideIndex(doorSide);
    // PER-SHELL STOREY HEIGHT. Every ordinary lot keeps the 3.2 m metre
    // contract; a landmark that is MEANT to be taller per floor (a head of
    // state's residence, whose state rooms stand 4-5 m) passes `opts.fh`.
    // Shadowing FH here moves every derived dimension of this one shell with
    // it, and the record carries it out as `FH`, which occupy.js, the stair
    // core, the fitout, structural.js and the interior programs already read.
    const FH = (opts && opts.fh > 2.4 && opts.fh < 12) ? +opts.fh : FH_STD;
    opts = opts || {};
    // what a shell looks like is dealt from where it stands; one that was looked at first and moved (city/homes.js) says from where
    const HX = opts.seedAt ? opts.seedAt[0] : ox, HZ = opts.seedAt ? opts.seedAt[1] : oz;
    // THE FACES THIS SHELL SHARES WITH A NEIGHBOUR (opts.party: face indices,
    // cityBuildings' party walls): no openings on them, no dressing past them
    const PARTY = Array.isArray(opts.party) && opts.party.length ? [0, 1, 2, 3].map(function (s) { return opts.party.indexOf(s) >= 0; }) : null;
    // how far out of the middle the shell's trim may go on each side where a neighbour stands: to the wall they share,
    // or half way over the slit between two shops of a row (opts.reachSide). Two copings through each other flicker.
    const BESIDE = PARTY || opts.reachSide != null ? [0, 1, 2, 3].map(function (s) { return (s < 2 ? d : w) / 2 + (PARTY && PARTY[s] ? -0.022 : opts.reachSide != null && (s < 2) !== (doorSide < 2) ? opts.reachSide : 1e4); }) : null;      // (-0.022: a side may still go out by one 2 cm step to be clear of another)
    const bgroup = new THREE.Group();
    bgroup.position.set(ox, 0, oz);
    root.add(bgroup);
    // losMeshes/doorRecs: per-building mirrors of the global CBZ.losBlockers /
    // cityDoors registrations (cols/plats already mirror CBZ.colliders/platforms).
    // Without these a demolished building would leave ghost LOS blockers
    // (Raycaster hits meshes regardless of scene membership) and a phantom
    // swinging door. demolition reads b.losMeshes / b.doors to splice them.
    const cols = [], plats = [], windows = [], painted = [], losMeshes = [], doorRecs = [];
    const ixMin = -w / 2 + WT, ixMax = w / 2 - WT;
    const izMin = -d / 2 + WT, izMax = d / 2 - WT;
    // (opts.doorT: how far from the middle of its front the street door is, along x or z; a town shop's, src/frontier/towns.js)
    const DOORT = opts.doorT || 0, localDoor = doorInfo(0, 0, w, d, doorSide, DOORT);
    // DISTRICT MATERIAL KIT (opts.district — threaded in by cityBuildings via
    // districtKind(lot)): wall hue-lock, glass-tint bias, facade terminal
    // weights. Falls back to a neutral kit for callers that don't pass one
    // (island/expansion buildings, etc.) so nothing regresses.
    const DKIT = DISTRICT_KITS[opts.district] || DEFAULT_KIT;

    // per-building deterministic VARIETY seed (glass tint, parapet height) —
    // derived from the lot position so the same lot reads the same every run.
    const vhash = Math.abs(Math.sin(ox * 12.9898 + oz * 78.233) * 43758.5453) % 1;
    const tintIdx = (((vhash * 7.13) | 0) + (DKIT.glassTintBias || 0)) % GLASS_TINTS;
    // GLASS KIND: retail/showrooms = CLEAR (see-through storefronts, always);
    // everything else (offices/apartments) = REFLECTIVE (mirror-ish until shot).
    // opts.glassKind overrides. City-only opts, default falsy elsewhere.
    const GKIND = opts.glassKind ? opts.glassKind : ((opts.retail || opts.showroom) ? "clear" : "reflective");

    // ===== FACADE TYPE =======================================================
    // FIVE archetypes now, not two (BLD_MASONRY_V1 — owner: "make new building
    // types like gov buildings and brick buildings"):
    //   office / retail  — the proven glass curtain-wall shells (unchanged)
    //   brick            — punched masonry: brick piers between real punched
    //                      windows, stone sills + lintels, muntins. This is the
    //                      grammar that has sat DEAD in this file behind
    //                      `const punched = false` since the giant brown
    //                      envelopes were pulled; it is revived here in a
    //                      DISCIPLINED form (see the punched branch below: a
    //                      curated masonry colourway, real string courses and a
    //                      corbelled cornice instead of a flat brown box).
    //   civic            — government/monumental: ashlar stone, tall
    //                      symmetrical bays on a pilaster order, entablature.
    //   fortified        — bank/security: heavier wall, narrow security slots.
    // `residential` remains an accepted alias, now routed to brick rather than
    // silently downgraded to office.
    //
    // ONE-LINE REVERT: CBZ.CONFIG.BLD_MASONRY_V1 = false (or
    // ?cfg_BLD_MASONRY_V1=0) collapses every masonry request back to the exact
    // prior office/retail shell — the hard-off guard the old code had, kept as
    // a flag instead of a literal.
    // THE FACADE FAMILY, THE MASONRY COLOURWAY AND THE FINAL WALL COLOUR:
    // shellColorway (above makeBuilding), the one answer the far copy of a
    // shell that is not built yet (city/metro.js BUILT) reads too
    const CW = shellColorway(HX, HZ, color, opts);
    const FACADE = CW.facade, punched = CW.punched, civicF = CW.civicF, fortified = CW.fortified, MASONRY = CW.masonry;
    const civicSpec = opts.civic || null;
    // FACADE KIT: does the requested facade crown the roof? This has to be
    // answered HERE, before the roofline code below, because the shell decides
    // its own setback crown and corner finials long before dressFacade() runs.
    // A dome, a minaret, a mansard or a setback tower must not have the host's
    // own spire growing up through it.
    // THE GRAMMAR THIS SHELL WEARS, decided once, here. An explicit spec (or
    // `false`) from the call site wins; otherwise facade_kit.js's coherent
    // neighbourhood pick. Recorded on the built record as `dress`, so
    // structural.js / collapse.js ask facadePick the same question and get
    // the same answer.
    const DRESS = shellDress(HX, HZ, storeys, opts);
    const openRoof = shellOpenRoof(storeys, DRESS, opts), OWNFRONT = !!(DRESS && DRESS.front);      // (its belts, corners and shop board are the grammar's: facades/townfronts.js)
    const facadeTakesRoof = !!(CBZ.facadeCrownsRoof && CBZ.facadeCrownsRoof(DRESS,
      function (salt) { return CBZ.hash01 ? CBZ.hash01(HX, HZ, salt) : 0.42; }, storeys));
    const MPAL = CW.mpal;
    color = CW.color;
    // trim palette: darks derived from the wall colour (shared palettes →
    // shared colour buckets, so the batcher still collapses trim city-wide)
    const MULL = 0x262b31;                 // mullion-frame dark
    const SKY = 0xd6e6f2;                  // interior window "daylight" backing —
    // the wall behind every pane is a SOLID box, so without this bright slab a
    // window reads as blank wall from INSIDE the room. One extra colour bucket
    // in the merged deco pass (≈1 mesh/building pre-batch), it scene-lights
    // down with the sun so night interiors dim naturally.
    // MASONRY swaps the trim family from "a darker shade of the wall" to a
    // genuinely CONTRASTING stone — the single strongest cue that a wall is
    // brick with stone dressings rather than one painted colour. Still a
    // SHARED palette entry (six colourways, six trim buckets), so the batcher
    // collapses trim city-wide exactly as before.
    const TRIM = MPAL ? MPAL.stone : shadeHex(color, 0.72);    // cornice / sill / parapet coping
    const BASE = MPAL ? shadeHex(MPAL.stone, 0.80) : shadeHex(color, 0.55);   // ground-floor plinth
    const PIL = MPAL ? shadeHex(MPAL.stone, 0.92) : shadeHex(color, 0.85);    // corner pilasters
    const REVEAL = shadeHex(color, 1.12);  // bright window-reveal liner (catches light in the recess)

    // FACADE DECO accumulator: every flat opaque dressing box (mullion frames,
    // cornices, plinth, pilasters, coping) is collected as raw geometry and
    // merged into ONE mesh per colour via the vendored BufferGeometryUtils —
    // a whole building's trim lands as 2-4 meshes pre-batch, and core/batch.js
    // then merges those across buildings at load. Falls back to individual
    // meshes (still batch-merged later) if the vendor script is missing.
    // per colour: flat [lx, ly, lz, bw, bh, bd, ...] (see mergedBoxGeometry)
    // in EMISSION ORDER: the last word on a shared plane goes to the box laid
    // last (facadeOpenings.resolveCoplanar, run once at the flush)
    const decoList = [];
    const decoFixed = [];                         // the trim as drawn, for later dressers' fixed planes
    const shellRecs = [];                         // a house's own shell, piece by piece (facades/house_parts.js)
    function dbox(lx, ly, lz, bw, bh, bd, col) {
      if (!(bw > 0) || !(bh > 0) || !(bd > 0)) return;
      if (BESIDE) {
        const x0 = Math.max(lx - bw / 2, -BESIDE[2]), x1 = Math.min(lx + bw / 2, BESIDE[3]), z0 = Math.max(lz - bd / 2, -BESIDE[0]), z1 = Math.min(lz + bd / 2, BESIDE[1]);
        if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
        if (x1 - x0 < bw - 1e-6) { lx = (x0 + x1) / 2; bw = x1 - x0; } if (z1 - z0 < bd - 1e-6) { lz = (z0 + z1) / 2; bd = z1 - z0; }
      }
      decoList.push([lx, ly, lz, bw, bh, bd, col]);
    }
    /* A MEMBER AT AN ANGLE (facade kit F.beam): one box from p0 to p1,
       `wid` across it in the face, `dep` along the face normal (nx, nz).
       Merged per colour into one mesh at the flush, like the deco boxes. */
    const beamList = [];
    // A CROWN IS FLOODLIT: what a tall front of an ornamental kind carries over its last storey
    const FLOOD = { artdeco: 1, sunburst: 1, neogothic: 1, ziggurat: 1, pyramid: 1, postmodern: 1, pencil: 1, stone: 1 };
    let litFrom = null;
    function crownLit(y) {
      if (litFrom == null) litFrom = CBZ.wallSkin && dressDef && FLOOD[dressDef.id] && storeys >= 8 && (CBZ.hash01 ? CBZ.hash01(HX, HZ, 0x4c7) : 0) < 0.72 ? rTop - 1.2 : Infinity;
      return y >= litFrom ? CBZ.wallSkin.LIT : 0;
    }
    let surf = null;                              // which material a box of the front is (surfacesOf), once the facade has run
    function beam(x0, y0, z0, x1, y1, z1, wid, dep, nx, nz, col) {
      if (!(wid > 0) || !(dep > 0) || !Number.isFinite(x0 + y0 + z0 + x1 + y1 + z1)) return;
      if (Math.hypot(x1 - x0, y1 - y0, z1 - z0) < 0.02) return;
      beamList.push([x0, y0, z0, x1, y1, z1, wid, dep, nx, nz, col]);
    }
    /* A STONE WITH SLANTED SIDES (facade kit F.plate, F.mould, F.taper): what lies between two loops of as many corners,
       [x, y, z] each, convex: a voussoir, a gable, a weathering, a cyma, a spire. `what`: { kind: a word of core/wallskin.js,
       base: the first loop is seen too, sides: which of its sides are (0 none, 2 every other one; else all) }. Merged with the slanted members, per colour and kind. */
    const loftList = [], putList = [];            // (putList: whole shapes, [geometry in the building's frame, colour])
    function loft(a, b, col, what) { if (a && b && a.length === b.length && a.length > 2) loftList.push([a, b, col, what || null]); }
    function loftGeometry(a, b, base, sides) {
      const n = a.length, P = [], N = [], I = [], c = [0, 0, 0];
      for (const q of a) for (let i = 0; i < 3; i++) c[i] += q[i] / (2 * n);
      for (const q of b) for (let i = 0; i < 3; i++) c[i] += q[i] / (2 * n);
      const face = function (L) {
        let x = 0, y = 0, z = 0, mx = 0, my = 0, mz = 0;
        for (let i = 0; i < L.length; i++) {
          const p = L[i], q = L[(i + 1) % L.length];
          x += (p[1] - q[1]) * (p[2] + q[2]); y += (p[2] - q[2]) * (p[0] + q[0]); z += (p[0] - q[0]) * (p[1] + q[1]);
          mx += p[0] / L.length; my += p[1] / L.length; mz += p[2] / L.length;
        }
        const len = Math.hypot(x, y, z); if (len < 1e-5) return;
        const out = x * (mx - c[0]) + y * (my - c[1]) + z * (mz - c[2]) < 0 ? -1 : 1, k = P.length / 3;
        for (const p of L) { P.push(p[0], p[1], p[2]); N.push(out * x / len, out * y / len, out * z / len); }
        for (let i = 1; i < L.length - 1; i++) { if (out > 0) I.push(k, k + i, k + i + 1); else I.push(k, k + i + 1, k + i); }
      };
      face(b); if (base) face(a);
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (sides === 0 || sides === 2 && i % 2) continue; face([a[i], a[j], b[j], b[i]]); }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I);
      return g;
    }
    function loftKind(r) {
      if (!surf) return 0;
      const up = Math.min(r[0][0][1], r[1][0][1]);
      if (r[3] && r[3].kind) return (CBZ.wallSkin.KIND[r[3].kind] || 0) | crownLit(up);
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (const L of [r[0], r[1]]) for (const p of L) for (let i = 0; i < 3; i++) { if (p[i] < lo[i]) lo[i] = p[i]; if (p[i] > hi[i]) hi[i] = p[i]; }
      return surf(r[2], hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) | crownLit(up);
    }
    const _bU = new THREE.Vector3(), _bV = new THREE.Vector3(), _bN = new THREE.Vector3(), _bM = new THREE.Matrix4();
    function flushBeams() {
      if (!beamList.length && !loftList.length && !putList.length) return;
      const BGU = THREE.BufferGeometryUtils;
      const byCol = new Map();
      for (const r of beamList) {
        _bU.set(r[3] - r[0], r[4] - r[1], r[5] - r[2]);
        const L = _bU.length(); _bU.multiplyScalar(1 / L);
        _bN.set(r[8], 0, r[9]).normalize();
        _bV.crossVectors(_bN, _bU).normalize();
        _bN.crossVectors(_bU, _bV);
        const g = new THREE.BoxGeometry(L, r[6], r[7]);
        _bM.makeBasis(_bU, _bV, _bN).setPosition((r[0] + r[3]) / 2, (r[1] + r[4]) / 2, (r[2] + r[5]) / 2);
        g.applyMatrix4(_bM);
        const key = r[10] * 16 + (surf ? surf(r[10], 9, 0.2, 9) | crownLit(Math.min(r[1], r[4])) : 0);
        let arr = byCol.get(key); if (!arr) { arr = []; byCol.set(key, arr); }
        arr.push(g);
      }
      for (const r of loftList) {
        const key = r[2] * 16 + loftKind(r);
        let arr = byCol.get(key); if (!arr) { arr = []; byCol.set(key, arr); }
        arr.push(loftGeometry(r[0], r[1], !!(r[3] && r[3].base), r[3] ? r[3].sides : 1));
      }
      for (const r of putList) {
        const g = r[0]; if (!g.index) { const I = []; for (let i = 0; i < g.attributes.position.count; i++) I.push(i); g.setIndex(I); }
        const key = r[1] * 16; let arr = byCol.get(key); if (!arr) { arr = []; byCol.set(key, arr); }
        arr.push(g);
      }
      beamList.length = loftList.length = putList.length = 0;
      if (CBZ.facadeOpenings) CBZ.facadeOpenings.apartGeos([...byCol.values()], false, null, structBoxes.concat(veneerRecs, trimLocal, decoFixed));      // (no face of a beam in the plane of a board's, or of the wall's or the parapet's)
      byCol.forEach(function (geos, key) {
        const matD = skinMat(Math.floor(key / 16), key % 16);
        const geo = (BGU && BGU.mergeBufferGeometries && geos.length > 1) ? BGU.mergeBufferGeometries(geos) : null;
        const list = geo ? [geo] : geos;
        for (const g of list) {
          const m = new THREE.Mesh(g, matD);
          m.name = "facade-beam";
          m._cbzExterior = true;
          m.castShadow = false; m.receiveShadow = true;
          bgroup.add(m);
        }
        if (geo) for (const g of geos) g.dispose();
      });
    }
    function* flushDeco(fixed) {
      const BGU = THREE.BufferGeometryUtils;
      // (a foot that ends level with the ground ends a centimetre under it)
      for (const r of decoList) if (r[4] > 0.05 && Math.abs(r[1] + r[4] / 2) < 0.004) { r[4] -= 0.01; r[1] -= 0.005; }
      if (CBZ.facadeOpenings && decoList.length) { yield* paced(CBZ.facadeOpenings.resolveCoplanarSteps(decoList, fixed || null, undefined, late, opts.facadeBake), pace); if (late()) { yield; pace(true); } }
      const decoGeos = new Map();
      for (const r of decoList) {
        // (a broad low piece at the foot of a wall is a step or a landing: feet go on it, not in it)
        const top = r[1] + r[4] / 2;
        if (top > 0.03 && top <= 0.46 && r[1] - r[4] / 2 < 0.05 && Math.min(r[3], r[5]) >= 0.4 && Math.max(r[3], r[5]) >= 0.8) {
          const p = { minX: ox + r[0] - r[3] / 2, maxX: ox + r[0] + r[3] / 2, minZ: oz + r[2] - r[5] / 2, maxZ: oz + r[2] + r[5] / 2, top: top };
          CBZ.platforms.push(p); plats.push(p);
        }
        const key = r[6] * 16 + (surf ? surf(r[6], r[3], r[4], r[5]) | crownLit(r[1] - r[4] / 2) : 0);
        let arr = decoGeos.get(key);
        if (!arr) { arr = []; decoGeos.set(key, arr); }
        arr.push(r[0], r[1], r[2], r[3], r[4], r[5]);
      }
      for (const r of decoList) decoFixed.push([r[0] - r[3] / 2, r[0] + r[3] / 2, r[1] - r[4] / 2, r[1] + r[4] / 2, r[2] - r[5] / 2, r[2] + r[5] / 2]);
      decoList.length = 0;
      decoGeos.forEach(function (boxes, key) {
        const matD = skinMat(Math.floor(key / 16), key % 16);
        const n = boxes.length / 6;
        if (CBZ.facadeLite && CBZ.facadeLite()) {
          const g = leanBoxGeometry(boxes, n, w / 2, d / 2, storeys * FH); if (!g) return;
          const m = new THREE.Mesh(g, matD); m._cbzExterior = true; m.castShadow = false; m.receiveShadow = true; bgroup.add(m);
        } else if (BGU && BGU.mergeBufferGeometries && n > 1) {
          const m = new THREE.Mesh(mergedBoxGeometry(boxes, n), matD);
          m._cbzExterior = true;
          m.castShadow = false; m.receiveShadow = true;
          bgroup.add(m);
        } else {
          for (let k = 0; k < boxes.length; k += 6) {
            const g = new THREE.BoxGeometry(boxes[k + 3], boxes[k + 4], boxes[k + 5]);
            g.translate(boxes[k], boxes[k + 1], boxes[k + 2]);
            const m = new THREE.Mesh(g, matD);
            m._cbzExterior = true;
            m.castShadow = false; m.receiveShadow = true; bgroup.add(m);
          }
        }
      });
      fixed = null; decoGeos.clear();
    }

    // ---- MASONRY VENEER (BLD_MASONRY_TEXTURE) -------------------------------
    // Stamps a grid of ~1.6×0.8m brick/ashlar tiles across ONE solid face band.
    // Tiles ride the shared InstancedMesh pools (see addMasonryTile at the top
    // of this file) — the ONLY textured surfaces a building emits, precisely
    // because core/batch.js cannot merge a textured material. They sit 0.03
    // proud of the wall's outer plane, so nothing is coplanar (no z-fighting)
    // and the stone string courses / sills stay proud of the brick, as built.
    const VENEER_ON = !!MPAL && !!CBZ.masonryTile && !!CBZ.masonryMat
      && !(CBZ.CONFIG && CBZ.CONFIG.BLD_MASONRY_TEXTURE === false);
    // solid band heights the masonry branches below share with the veneer, so
    // the brick always lands exactly on wall and never across a window.
    const MSILL = civicF ? 1.15 : 1.05;    // solid spandrel, floor → window sill
    const MHDR = fortified ? 0.45 : (civicF ? 0.85 : 0.7);   // solid header, window head → ceiling
    const veneerQueue = [];
    function veneerBand(s, y0, y1, skipHalf) {
      if (!VENEER_ON || y1 - y0 < 0.25) return;
      const TL = CBZ.masonryTile;
      const horiz = (s === 0 || s === 1), outS = (s === 0 || s === 2) ? -1 : 1;
      const span = horiz ? w : d, halfN = (horiz ? d : w) / 2;
      const cols = Math.max(1, Math.round(span / TL.w));
      const rows = Math.max(1, Math.round((y1 - y0) / TL.h));
      const tw = span / cols, th = (y1 - y0) / rows;
      const nOff = outS * (halfN + 0.03);
      for (let i = 0; i < cols; i++) {
        const t = -span / 2 + (i + 0.5) * tw;
        if (skipHalf && Math.abs(t) < skipHalf + tw * 0.5) continue;   // keep the doorway clear
        for (let r = 0; r < rows; r++) {
          const cy = y0 + (r + 0.5) * th;
          // queued: laid once the openings are known, never across one
          veneerQueue.push({ s: s, t: t, cy: cy, tw: tw, th: th, horiz: horiz, nOff: nOff });
        }
      }
    }

    // Interior decoration is allowed only outside the entrance aisle and the
    // dedicated stairwell. The aisle reaches from just outside the door into
    // the room so furniture never makes an enterable building feel blocked.
    // shaftRects: building-local rects reserved by an elevator shaft (filled in
    // by CBZ.cityCarveShaft); furnishing/props gate off these too. Declared up
    // here so clearFloorPoint closes over the SAME array the return object exposes.
    const shaftRects = [];
    // keepRects: floor you WALK through but nothing may stand on — the landing
    // in front of the stair core's door on every floor (see cityStairPlan).
    // Unlike a shaft it is floored, so fit-out floor planes still cover it.
    const keepRects = [];
    // a door off the middle: the way in from it, along behind the front and up to the counter, which stands opposite the middle
    if (DOORT) for (const [t0, t1, v0, v1] of [[DOORT - 0.75, DOORT + 0.75, 0, 2.7], [Math.min(DOORT, 0) - 0.65, Math.max(DOORT, 0) + 0.65, 1.3, 2.7], [-1.3, 0.8, 1.3, 5.2]]) {
      const al = Math.abs(localDoor.nx) > 0.5, a = (al ? localDoor.x : localDoor.z) + v0 * (localDoor.nx + localDoor.nz), b2 = a + (v1 - v0) * (localDoor.nx + localDoor.nz), lo = Math.min(a, b2), hi = Math.max(a, b2);
      keepRects.push(al ? { x0: lo, x1: hi, z0: t0, z1: t1, levels: [0], way: true } : { x0: t0, x1: t1, z0: lo, z1: hi, levels: [0], way: true });      // (way: to a counter opposite the middle; a shop on a plan of its own has another way in, gunstore.js shopPlan)
    }
    function clearFloorPoint(lx, lz, pad, level) {
      pad = pad == null ? 0.8 : pad;
      if (level == null || level === 0) {
        const dx = lx - localDoor.x, dz = lz - localDoor.z;
        const inward = dx * localDoor.nx + dz * localDoor.nz;
        const cross = Math.abs(dx * localDoor.nz - dz * localDoor.nx);
        if (inward > -0.8 && inward < 4.8 && cross < DOORW / 2 + pad) return false;
      }
      // RESERVED footprints (building-local rects): the lift chase stamped by
      // CBZ.cityCarveShaft, and the stair core + its landing, reserved the
      // moment the shell is made (cityStairPlan, bottom of makeBuilding) so
      // every eager furnisher and the lift's lobby pick already stay out of it.
      for (let i = 0; i < shaftRects.length; i++) {
        const r = shaftRects[i];
        if (lx > r.x0 - pad && lx < r.x1 + pad && lz > r.z0 - pad && lz < r.z1 + pad) return false;
      }
      for (let i = 0; i < keepRects.length; i++) {
        const r = keepRects[i];
        if (r.levels && level && r.levels.indexOf(level) < 0) continue;
        if (lx > r.x0 - pad && lx < r.x1 + pad && lz > r.z0 - pad && lz < r.z1 + pad) return false;
      }
      return lx > ixMin + pad && lx < ixMax - pad && lz > izMin + pad && lz < izMax - pad;
    }

    /* NOTHING IS DRAWN IN A STAIRWELL. OWNER: "when you walk through the
       stairs, you have to go through the floor". A reserved hole (a stair
       core, a lift chase, a grand stair's opening: b.shaftRects, optionally
       limited to the slab `levels` it opens) had only the SLAB taken out of
       it; every box a program drew afterwards in that slab's band — the
       floor covering of the storey above, a rug, the coffers, cornice and
       chandeliers of the storey below — still spanned the opening, and the
       climb went through them. So the one box primitive clips: a box lying
       wholly inside a slab's band (1.35 m under the slab .. 0.4 m over it)
       loses the part over the hole (split into up to four rim boxes, the
       way cityCarveShaft splits the slab). The stair itself passes
       o.stair, structure (o.los) is never touched, and a shell with no
       reserved hole never pays for the test. */
    function holeClip(lx, lz, bw, bd, yb, yt) {
      let parts = null;
      for (let i = 0; i < shaftRects.length; i++) {
        const r = shaftRects[i];
        if (lx + bw / 2 <= r.x0 || lx - bw / 2 >= r.x1 || lz + bd / 2 <= r.z0 || lz - bd / 2 >= r.z1) continue;
        let hit = false;
        const lv = r.levels;
        const nL = lv ? lv.length : storeys - 1;
        for (let j = 0; j < nL && !hit; j++) {
          const L = lv ? lv[j] : j + 1;
          const top = L * FH;
          if (yb >= top - 1.35 && yt <= top + 0.4) hit = true;
        }
        if (!hit) continue;
        if (!parts) parts = [{ x0: lx - bw / 2, x1: lx + bw / 2, z0: lz - bd / 2, z1: lz + bd / 2 }];
        const next = [];
        for (const p of parts) {
          if (p.x1 <= r.x0 || p.x0 >= r.x1 || p.z1 <= r.z0 || p.z0 >= r.z1) { next.push(p); continue; }
          const cx0 = Math.max(r.x0, p.x0), cx1 = Math.min(r.x1, p.x1), cz0 = Math.max(r.z0, p.z0), cz1 = Math.min(r.z1, p.z1);
          for (const q of [[p.x0, p.x1, p.z0, cz0], [p.x0, p.x1, cz1, p.z1], [p.x0, cx0, cz0, cz1], [cx1, p.x1, cz0, cz1]])
            if (q[1] - q[0] > 0.02 && q[3] - q[2] > 0.02) next.push({ x0: q[0], x1: q[1], z0: q[2], z1: q[3] });
        }
        parts = next;
      }
      return parts;
    }
    const structBoxes = [];                       // [x0,x1,y0,y1,z0,z1] of every structural box
    const roundRecs = [];                         // the caps of round primitives (columns, cones), as thin boxes
    const fixRecs = [];                           // what world/wallfix.js hangs here: in the way of a number or a camera, and of nothing else
    /* WHAT IS HUNG BY A DOOR LIES ON WHAT COVERS THE WALL. The number, and the lantern on the door's other side (a fitting asked
       for with o.flat: how far out it was asked for), wait till the whole front stands. A number goes on the doorcase's frieze where the
       grammar built one (ctx.__numberY), else beside the door where it was meant to be, or as much further along as it takes
       to find a flat piece of wall its own size, else over the door; a lantern likewise beside it, a little lower if a band runs
       behind its cap. Never on a shutter, over a casing or behind anything that stands out there. Nowhere: none. */
    const numWant = [];
    const fit = function (kind, lx, ly, lz, nx, nz, o) { if (CBZ.wallFix) CBZ.wallFix.fit(bgroup, kind, ox + lx, ly, oz + lz, nx, nz, o, fixRecs, ox, oz); };
    const fix = function (kind, lx, ly, lz, nx, nz, o) { if (o && o.flat) numWant.push([lx, ly, lz, { x: nx, z: nz }, kind, 0.2, o]); else fit(kind, lx, ly, lz, nx, nz, o); };
    const _hk = new THREE.Vector3(), _hp = new THREE.Vector3();
    function hangNumbers() {
      const LISTS = [structBoxes, veneerRecs, roundRecs, trimLocal, decoFixed];
      for (const q of numWant) {
        const nrm = q[3], alongX = Math.abs(nrm.z) > 0.5, s = alongX ? nrm.z : nrm.x, lamp = typeof q[6].flat === "number" ? q[6] : null, over = lamp ? null : q[6];
        const wall = (alongX ? q[2] : q[0]) - s * (lamp ? lamp.flat : 0.12), t0 = alongX ? q[0] : q[2], y0 = q[1];
        const hw = lamp ? 0.06 : q[4].length * q[5] * 0.34 + 0.01, hh = q[5] / 2 + 0.01, bw = lamp ? 0.13 : hw, up = lamp ? 0.27 : hh, dn = lamp ? 0.16 : hh;
        const away = Math.sign(t0 - (alongX ? localDoor.x : localDoor.z)) || 1, tops = over ? over.top + 0.75 : y0 + 0.6;
        const near = [], no = [];            // [t0, t1, y0, y1, inner, outer] of every box about there; of what nothing is hung on
        const take = function (r, to) {
          if (r[2] > tops || r[3] < y0 - 0.6) return;
          const a = alongX ? r[0] : r[4], b = alongX ? r[1] : r[5]; if (b < t0 - 1.6 || a > t0 + 1.6) return;
          const c = alongX ? r[4] : r[0], d = alongX ? r[5] : r[1], i = s > 0 ? c - wall : wall - d, o = s > 0 ? d - wall : wall - c;
          if (o > -0.45 && i < 0.7) to.push([a, b, r[2], r[3], i, o]);
        };
        for (const L of LISTS) for (const r of L) take(r, near);
        for (const r of fixRecs) take(r, no);
        // (a lantern, a bell pull, anything small and round hung by the door is a mesh of its own and in none of the lists)
        for (const m of bgroup.children) {
          const g = m.isMesh && !m.isInstancedMesh && m.geometry; if (!g || !g.attributes.position || g.attributes.position.count > 400) continue;
          if (!g.boundingBox) g.computeBoundingBox(); const B = g.boundingBox, k = CBZ.sizeOf ? CBZ.sizeOf(m, _hk) : m.scale, w = (B.max.x - B.min.x) * k.x, h = (B.max.y - B.min.y) * k.y, d = (B.max.z - B.min.z) * k.z; if (!(Math.max(w, h, d) < 1.2)) continue;
          const at = CBZ.placeOf ? CBZ.placeOf(m, _hp) : m.position;
          take([at.x + B.min.x * k.x, at.x + B.max.x * k.x, at.y + B.min.y * k.y, at.y + B.max.y * k.y, at.z + B.min.z * k.z, at.z + B.max.z * k.z], no);
        }
        // the outermost face at a spot, through everything that hangs together from the wall out; what stands off it (a post, an awning) is in front
        const face = function (t, yy) {
          let o = -1, more = true;
          while (more) { more = false; for (const b of near) if (t > b[0] && t < b[1] && yy > b[2] && yy < b[3] && b[5] > o + 0.001 && b[4] < (o < -0.9 ? 0.06 : o + 0.04)) { o = b[5]; more = true; } }
          for (const b of near) if (t > b[0] && t < b[1] && yy > b[2] && yy < b[3] && b[4] > o + 0.001) return -1;
          return o;
        };
        const at = function (t, y) {
          const f = face(t, y); if (f < -0.9) return null;
          const before = function (b) { return b[0] < t + bw && b[1] > t - bw && b[2] < y + up && b[3] > y - dn; };
          if (no.some(before) || near.some(function (b) { return b[5] > f + 0.026 && before(b); })) return null;      // (a pilaster's edge, a band: something in front of part of it)
          return [[-hw, -hh], [hw, -hh], [-hw, hh], [hw, hh], [-hw, 0], [hw, 0]].every(function (e) { return Math.abs(face(t + e[0], y + e[1]) - f) < 0.026; }) ? [t, wall + s * (f + (lamp ? 0 : 0.03)), y] : null;
        };
        let put = over && kitNumberY ? at(over.t, kitNumberY) : null;
        for (const dy of lamp ? [0, -0.12, -0.24, 0.12] : [0]) for (let k = 0; k <= 12 && !put; k++) put = at(t0 + away * k * 0.1, y0 + dy);
        if (over) for (let y = over.top + 0.14; !put && y < over.top + 0.6; y += 0.06) put = at(over.t, y);
        if (!put) continue;
        if (lamp) fit(q[4], alongX ? put[0] : put[1], put[2], alongX ? put[1] : put[0], nrm.x, nrm.z, lamp);
        else if (CBZ.facadeNumber) CBZ.facadeNumber(bgroup, ox + (alongX ? put[0] : put[1]), put[2], oz + (alongX ? put[1] : put[0]), nrm, q[4], q[5]);
      }
      numWant.length = 0;
    }
    // the partitions as they are drawn; and how much of a new one stands inside those at its two ends, as lbox's o.shrink
    const innerWalls = [];
    function runsInto(lx, ly, lz, bw, bh, bd) {
      const q = [lx - bw / 2, lx + bw / 2, ly - bh / 2, ly + bh / 2, lz - bd / 2, lz + bd / 2], a = bw > bd ? 0 : 4, c = 4 - a, e = 0.002; let k = null;
      for (const w of innerWalls) {
        if (w[2] > q[2] + e || w[3] < q[3] - e || w[c] > q[c] + e || w[c + 1] < q[c + 1] - e) continue;      // (it does not stand over the whole of this one's end)
        if (w[a] <= q[a] + e && w[a + 1] > q[a] + e && w[a + 1] < q[a + 1] - 0.05) { k = k || [0, 0, 0, 0, 0, 0]; k[a] += w[a + 1] - q[a]; q[a] = w[a + 1]; }
        else if (w[a + 1] >= q[a + 1] - e && w[a] < q[a + 1] - e && w[a] > q[a] + 0.05) { k = k || [0, 0, 0, 0, 0, 0]; k[a + 1] += q[a + 1] - w[a]; q[a + 1] = w[a]; }
      }
      // (and the ends of those drawn before it that stand in it: they go no further than its face either)
      for (const w of innerWalls) {
        if (w.a !== c || !w.m || q[2] > w[2] + e || q[3] < w[3] - e || q[a] > w[a] + e || q[a + 1] < w[a + 1] - e) continue;
        let s0 = 0, s1 = 0;
        if (q[c] <= w[c] + e && q[c + 1] > w[c] + e && q[c + 1] < w[c + 1] - 0.05) s0 = q[c + 1] - w[c];
        else if (q[c + 1] >= w[c + 1] - e && q[c] < w[c + 1] - e && q[c] > w[c] + 0.05) s1 = w[c + 1] - q[c];
        if (!s0 && !s1) continue;
        w[c] += s0; w[c + 1] -= s1; const x = c === 0 ? "x" : "z"; w.m.position[x] += (s0 - s1) / 2; w.m.scale[x] -= s0 + s1; if (!w.m.matrixAutoUpdate) w.m.updateMatrix();
      }
      q.a = a; innerWalls.push(q); return k;
    }
    function lbox(lx, ly, lz, bw, bh, bd, col, o) {
      o = o || {};
      if (shaftRects.length && !o.stair && !o.los && !o._clipped) {
        const parts = holeClip(lx, lz, bw, bd, ly - bh / 2, ly + bh / 2);
        if (parts) {
          const o2 = Object.assign({}, o, { _clipped: true });
          let first = null;
          for (const p of parts) {
            const m = lbox((p.x0 + p.x1) / 2, ly, (p.z0 + p.z1) / 2, p.x1 - p.x0, bh, p.z1 - p.z0, col, o2);
            if (!first) first = m;
          }
          // wholly over the hole: a mesh that is in no scene, so a caller that
          // keeps the handle (a light strip, a collider ref) holds nothing drawn
          return first || new THREE.Mesh(unitBoxGeo(false, false), CBZ.cmat(o.raw ? col : gradeHex(col)));
        }
      }
      // fake-AO vertex shading on structural LOS surfaces (walls/roofs/rims) —
      // exactly the meshes batch.js spares, so the colour attribute survives
      let mm;
      // o.screen / o.print: a picture off city/screens.js on the box (a monitor's glass, a framed print)
      const pic = CBZ.screens && (o.screen || o.print);
      if (pic) mm = o.screen ? CBZ.screens.mat() : CBZ.screens.print();
      else if (o.emissive) mm = emisMat(col, o.emissive, o.ei || 0.5, !!o.los);
      // the shell's own paint is graded (gradeHex); a caller furnishing the
      // inside through the record's lbox (o.raw, see `built.lbox`) keeps its swatch
      else { const gc = o.raw ? col : gradeHex(col); mm = o.mat || (o.los ? vcMat(gc, o.skin) : o.skin && CBZ.wallSkin ? CBZ.wallSkin.mat(gc, o.skin) : CBZ.cmat(gc)); }
      const bgeo = pic ? CBZ.screens.box(pic) : unitBoxGeo(!!o.los, ly - bh / 2 <= 0.2);
      const m = CBZ.Piece && !pic ? new CBZ.Piece(bgeo, mm, lx, ly, lz, bw, bh, bd) : new THREE.Mesh(bgeo, mm);      // (core/piece.js: hidden once it is merged)
      if (!m.isPiece) { m.position.set(lx, ly, lz); m.scale.set(bw, bh, bd); }
      // o.shrink [-x, +x, -y, +y, -z, +z]: the DRAWN box stands that far in
      // from the solid one on each side (the collider keeps the full box). A
      // house of state's partition is drawn 3 cm inside its own faces, so the
      // fit-out's plaster skin over it never shares its depth (the flicker).
      // (a partition that runs into another is drawn as far as its face: in the corner they shared two planes, each with its own shade, and they flickered)
      const k = o.shrink || ((o.inner || o.within) && o.los ? runsInto(lx, ly, lz, bw, bh, bd) : null);
      if (k) {
        m.position.set(lx + (k[0] - k[1]) / 2, ly + (k[2] - k[3]) / 2, lz + (k[4] - k[5]) / 2);
        m.scale.set(Math.max(0.002, bw - k[0] - k[1]), Math.max(0.002, bh - k[2] - k[3]), Math.max(0.002, bd - k[4] - k[5]));
      }
      if (!o.shrink && (o.inner || o.within) && o.los) innerWalls[innerWalls.length - 1].m = m;
      m.castShadow = o.cast !== false; m.receiveShadow = true;
      bgroup.add(m);
      if (o.solid) {
        // o.y0/o.y1: a band of its own (city/furniture.js: a sofa's seat is
        // solid floor-to-cushion while the drawn box is just the cushion), the
        // same contract CBZ.addBox and every venue box already honour
        const c = { minX: ox + lx - bw / 2, maxX: ox + lx + bw / 2, minZ: oz + lz - bd / 2, maxZ: oz + lz + bd / 2, ref: m,
          y0: o.y0 != null ? o.y0 : ly - bh / 2, y1: o.y1 != null ? o.y1 : ly + bh / 2 };
        if (o.noBreach) c.noBreach = true;
        if (o.noStep) c.noStep = true;           // furniture: a blocker, never a stair
        CBZ.colliders.push(c); cols.push(c);
      }
      if (o.plat) { const p = { minX: ox + lx - bw / 2, maxX: ox + lx + bw / 2, minZ: oz + lz - bd / 2, maxZ: oz + lz + bd / 2, top: ly + bh / 2 }; CBZ.platforms.push(p); plats.push(p); }
      // (inner: a partition between two rooms is one more box in its house's own entry, core/losgrid.js, not a blocker of its own)
      if (o.los && o.inner && CBZ.losInner) CBZ.losInner(bgroup, m, ox + lx - bw / 2, ly - bh / 2, oz + lz - bd / 2, ox + lx + bw / 2, ly + bh / 2, oz + lz + bd / 2);
      else if (o.los) { CBZ.losBlockers.push(m); losMeshes.push(m); }
      // the shell's structure (walls, slabs, parapets, the foundation): fixed
      // planes no dressing may share (facadeOpenings.resolveCoplanar)
      // (inner: a partition between two rooms stops a look, and is no plane the outside is dressed against)
      if ((o.los && !o.inner) || o.fixed) structBoxes.push([lx - bw / 2, lx + bw / 2, ly - bh / 2, ly + bh / 2, lz - bd / 2, lz + bd / 2]);
      return m;
    }

    // foundation floor slab — its TOP must sit ABOVE the lot's grass yard pad
    // (world.js draws a grass plane at y≈0.10 on every lot) or you'd see grass
    // through the ground floor. Top at 0.14 (a tiny doorway step the forgiving
    // auto-climb absorbs) covers the lawn so the interior reads as a real floor.
    // Every floor of a shell is CONCRETE, poured and floated, and its underside is what the sheets left (core/wallskin.js):
    // what a garage has for good, and any house until its rooms are laid.
    const SLAB = CBZ.wallSkin ? CBZ.wallSkin.KIND.concrete : 0;
    lbox(0, -0.21, 0, w - WT, 0.7, d - WT, opts.garageGround ? 0x98948b : 0x85827b, { plat: true, fixed: true, skin: SLAB });

    // doorSide: 0=-z (front), 1=+z, 2=-x, 3=+x. Door pierces the ground floor.
    const wallOpt = { solid: true, los: true };
    // what a shop's rooms are painted: a floor let to nobody is grey with old paste
    const LINING = !cityRetailOf(opts) ? null : opts.vacant ? 0xa49b8a : [0xe2d9c6, 0xcfd6c8, 0xd9d2c4, 0xc8d0d2, 0xdcc9a6, 0xd8c3b4][Math.min(5, ((CBZ.hash01 ? CBZ.hash01(HX, HZ, 0x11e) : 0.4) * 6) | 0)];
    const modern = storeys >= 3;   // tall towers get fuller, near floor-to-ceiling glass

    // ============================================================
    //  THE SKIN, IN ONE PASS (city/facade_openings.js)
    // ============================================================
    // The order is the whole fix. A facade grammar used to be laid OVER a
    // shell that had already decided where its own windows were, so the two
    // disagreed: the grammar painted dark "glass" panels over the real glass
    // (1,091 of 1,373 openings covered on a dressed street), and the shell's
    // reveal liners, sills and corner columns sat in the same planes as its
    // walls (the flicker). Now:
    //   1. the facade runs FIRST, recorded, not drawn;
    //   2. the openings are decided once: where the facade left the wall open
    //      (facadeOpenings.scan), or the shell's own rhythm when undressed;
    //   3. the WALL is built round those openings (solidRects), so every
    //      opening has real reveal faces and nothing is stacked on a wall;
    //   4. every opening gets the one window (facadeOpenings.window) and the
    //      street door the one door (facadeOpenings.door);
    //   5. the facade's boxes are cut out of the openings and drawn, and no
    //      two surfaces are left in one plane (facadeOpenings.resolveCoplanar).
    const FO = CBZ.facadeOpenings;
    const slabMinX = ixMin;
    const slabW = ixMax - slabMinX, slabCx = (slabMinX + ixMax) / 2, slabD = izMax - izMin, slabCz = (izMin + izMax) / 2;
    const rTop = storeys * FH;
    // FACADE MASSING: parapet height varies per building (0.55..1.05)
    const pp = opts.parapet != null ? opts.parapet : 0.55 + vhash * 0.5;   // (a pitched roof of the caller's own sits lower: city/mansions.js)
    const cityRetail = cityRetailOf(opts);
    const FACES = FO.faces(w, d);
    const h01b = (salt) => (CBZ.hash01 ? CBZ.hash01(HX, HZ, salt) : 0.42);
    // the wall a face owns: faces 0/1 run corner to corner, faces 2/3 between
    // them (the corner column belongs to ONE wall, never two)
    function faceSpan(f) { return f.horiz ? [-w / 2, w / 2] : [-d / 2 + WT, d / 2 - WT]; }

    // ---- WHAT KIND OF STREET DOOR -------------------------------------------
    const dressDef = DRESS && DRESS.style && CBZ.facadeDef ? CBZ.facadeDef(DRESS.style) : null;
    const doorKind = shellDoorKind(opts, dressDef, storeys, FACADE);
    // a way out the back: the caller's (opts.backDoor, a plan or what plans it
    // for this shell: city/shopplans.js rear), or the grammar's own
    // (and none in a wall shared with the house behind: it opened flat onto the library's bricks)
    const BACK = opts.garageGround || opts.showroom || (PARTY && PARTY[doorSide ^ 1]) ? null
      : typeof opts.backDoor === "function" ? opts.backDoor({ w: w, d: d, wt: WT, ox: ox, oz: oz, FH: FH, storeys: storeys, stairs: opts.stairs, doorSide: doorSide, localDoor: localDoor, air: opts.wallAir })
      : opts.backDoor !== undefined ? opts.backDoor
      : dressDef && dressDef.backDoor ? dressDef.backDoor(w, d, WT, doorSide, ox, oz) : null;
    if (BACK && BACK.clear) keepRects.push(BACK.clear);
    // the hole: a transom light over the leaf where the storey has the height
    const DOOR_SILL = 0.13;                       // threshold top (the slab's top is 0.14)
    const transomDoor = (doorKind === "townhouse" || doorKind === "lobby" || doorKind === "office") && FH >= 3.0;
    const doorTop = transomDoor ? DOORH + 0.5 : DOORH;
    const leafTop = DOORH - 0.02;
    const DOORHALF = DOORW / 2 + 0.75;            // the piers either side carry the lantern and the number
    const houseNo = opts.houseNumber === false ? null : opts.houseNumber != null ? opts.houseNumber : FO.houseNumber(ox, oz, doorSide);
    /* A FIRE HOUSE'S FRONT IS ITS ENGINE DOORS (opts.apparatus { w, h }). It
       was a shop's front: one 4.8 m roll-up hole between two panes of shop
       glass, on a 3.2 m storey a fire engine does not fit under. Now: an
       engine door either side of the street door, as wide and as tall as an
       engine needs (the storey is passed tall, opts.fh), each in line with
       its bay inside (city/downtown_rooms.js reads these same numbers off
       the record), and the street door between them on its own piers. */
    const apparatusBays = opts.apparatus ? (function () {
      const AW = opts.apparatus.w || 3.7, AH = Math.min(opts.apparatus.h || 4.2, FH - 0.4);
      const tc = DOORHALF + 0.4 + AW / 2;
      return [-tc, tc].map(function (t) { return { t: t, t0: t - AW / 2, t1: t + AW / 2, h: AH, w: AW }; });
    })() : null;

    // ---- 1. THE FACADE, RECORDED -------------------------------------------
    const kitRecs = [];                           // [x, y, z, w, h, d, col] building-local
    const kitLate = [];
    let fine = null;                              // the grammar's own skin, when it builds one (ctxC.fine)
    let kitTint = null;                           // the door colour the facade chose
    function kitRec(x, y, z, bw, bh, bd, col) {
      if (!(bw > 0) || !(bh > 0) || !(bd > 0) || !Number.isFinite(x + y + z + bw + bh + bd)) return;
      kitRecs.push([x, y, z, bw, bh, bd, col]);
    }
    const veneerRecs = [];                        // the masonry veneer tiles, fixed planes for the resolver
    let kitDressedDef = null, kitDoorDrawn = false, kitGlass = null, kitBlind = null, kitFaced = null, kitShut = null, kitNumberY = 0;
    // the grammar's own window decisions (facade_kit F.windowStyle / F.windowFrame)
    let kitWinStyle = null, kitWinFrame = null, kitNumber = null;
    // where the grammar built the trade's sign panel (F.signPanel): the shop's
    // painted name goes there instead of on the generic fascia (signAwning)
    let kitSign = null;
    let kitFlankSigns = null;                     // name bands a grammar laid on side walls (the garage): signAwning letters them
    // the facade's glass: the colours it declared (F.glass), or a dark cool panel
    const kitIsGlass = function (c) { return (kitGlass && kitGlass.has(c >>> 0)) || FO.isGlassHex(c); };
    let roofCrowned = false, dressedId = null, crownBoxesOut = [];
    // the visible wall skin (see THE SKIN). A masonry shell with its textured
    // veneer: every face is that brick/ashlar; the facade kit overrides below.
    let skin = null, frontHex = null;
    if (MPAL) {
      const mk = MPAL.kind === "ashlar" ? "ashlar" : "brick";
      const sw = gradeHex(MPAL.wall);
      skin = { faces: [sw, sw, sw, sw], hex: sw, pattern: mk,
        kind: mk === "ashlar" ? "rock" : "brick", masonry: VENEER_ON ? MPAL.id : null };
    }
    let civicOrderRec = null;
    const bareWall = MPAL ? (MPAL.kind === "ashlar" ? "ashlar" : "brick") : civicF ? "ashlar" : "render";
    surf = surfacesOf(dressDef, [color], bareWall);       // (for what is stood up while the facade runs; the boxes are told apart by the front it made)
    {
      const bhash = (salt) => (CBZ.hash01 ? CBZ.hash01(HX, HZ, salt) : 0.42);
      const addMesh = (geo, col, lx, ly, lz, emissive) => {
        const mm = emissive ? doorLampMat(col, 1.2) : skinMat(col, surf ? surf(col, 0.5, 3, 0.5) | crownLit(ly) : 0);
        const m = new THREE.Mesh(geo, mm);
        m.position.set(lx, ly, lz);
        m._cbzExterior = true;
        m.castShadow = !emissive; m.receiveShadow = true;
        bgroup.add(m);
        return m;
      };
      const ctxC = {
        group: bgroup, ox, oz, w, d, storeys, FH, WT, rTop, pp, doorSide,
        // the civic order reports what it actually stood on the front (its
        // column stations, entablature line, deck) so a host that hangs
        // things on that front reads the built numbers instead of re-deriving
        // them in a second file (the drift that floats banners).
        publishOrder: function (rec) { civicOrderRec = rec; },
        slabCx, slabCz, slabW, slabD,
        // how much air there is before face s (0 -z, 1 +z, 2 -x, 3 +x), to the next house: nothing is lettered where nobody can stand to read it
        air: opts.wallAir || function () { return 1e9; },
        garageGround: !!opts.garageGround,
        showroom: !!opts.showroom,
        // the engine doors: the order leaves their whole span open
        apparatus: apparatusBays ? { span: 2 * apparatusBays[1].t1, h: apparatusBays[1].h } : null,
        civic: civicSpec,
        // THE FACADE KIT's spec, written at the CALL SITE exactly the way
        // govcomplex.js writes {crown, order, motto} for the Capitol. Absent on
        // every existing caller, so the kit is inert until someone asks for it.
        dress: DRESS || (DRESS === false ? false : null),   // false = explicit opt-out
        openRoof: openRoof,
        // volumes (building-local {x0,x1,y0,y1,z0,z1}) the facade kit must leave
        // open: dressFacade re-emits any grammar box through one as the pieces
        // around it. The mega-tower hands in its executive storey here; a
        // shop's storefront bay is one too (shellKeepClear).
        keepClear: shellKeepClear(w, d, doorSide, FH, opts),
        pal: MPAL || { wall: color, stone: TRIM, dirt: 0x2a2420, kind: "brick", id: null },
        color, TRIM, BASE, PIL, MULL,
        hash: bhash,
        dbox: kitRec,
        lbox: kitRec,
        late: kitLate,                               // f(holes), called once every opening is known: what a grammar lays on a wall round them
        beam: beam,
        loft: loft,
        // the shell's real doorway, so the kit's door carve cuts the hole the
        // door module frames (a transom door is taller)
        doorW: DOORW, doorT: DOORT, doorH: doorTop,
        // the real door in the back wall, where one is fixed: face s, centre t,
        // w x h. A grammar hangs its hood and its step on this one, or on none
        backDoor: BACK && BACK.lat != null && BACK.lat0 === BACK.lat1
          ? { s: doorSide ^ 1, t: BACK.lat * (doorSide < 2 ? -localDoor.nz : localDoor.nx), w: DOORW, h: DOORH } : null,
        /* A BODY FOR A DRESSING. dbox trim is merged into one deco mesh per
           colour, so a facade that draws something you would walk into — a
           column order on the front walk, cheek walls, a fire escape's hanging
           flight — had no mesh to measure and no way to say "this is solid"
           (this ctx is the facade kits' only door to the world). This is that
           door: a building-local box (same args as dbox) registered as a
           y-banded collider and filed on the building's own `cols`, so
           demolition/collapse take it down with the shell. Never a wall to
           the fracture/breach passes (noBreach); ref-less, so nothing is
           spared from the batcher on its account. */
        solid: function (lx, ly, lz, bw, bh, bd, so) {
          if (!(bw > 0) || !(bd > 0) || !(bh > 0)) return null;
          const c = { minX: ox + lx - bw / 2, maxX: ox + lx + bw / 2, minZ: oz + lz - bd / 2, maxZ: oz + lz + bd / 2,
            y0: ly - bh / 2, y1: ly + bh / 2, ref: null, noBreach: true };
          if (so && so.noCam) c.noCam = true;
          CBZ.colliders.push(c); cols.push(c);
          return c;
        },
        /* PAINT THE DOOR. The shell hangs the leaf long before a facade runs,
           and it has no idea what palette that facade is about to put on the
           walls — so the door was left in one fixed tone for every grammar. A
           facade knows its own colours, so it gets to pick one: this hands it
           the leaf and its stiles/rails to tint. The materials are CLONED on
           first use, because the untinted ones are shared singletons and
           writing to them would repaint every door in the city. */
        doorTint: function (leafHex, railHex) { kitTint = [leafHex, railHex]; },
        // building-local rect → a real walk PLATFORM (mirrored into b.platforms
        // so demolition can splice it back out). NO collider: a monumental
        // stair must never be able to seal a building's own front door.
        plat: function (lx0, lx1, lz0, lz1, top, ramp) {
          const p = { minX: ox + lx0, maxX: ox + lx1, minZ: oz + lz0, maxZ: oz + lz1, top: top };
          if (ramp) p.ramp = ramp;
          CBZ.platforms.push(p); plats.push(p);
        },
        // a piece of a shape of its own, whole in one geometry (city/buildings_civic.js: a drum, a dome, a gable)
        part: function (geo, col, lx, ly, lz) { return addMesh(geo, col, lx, ly, lz); },
        stands: function (list) { for (const q of list) shellRecs.push(q); },      // what a part is made of, boxes [x0, x1, y0, y1, z0, z1]: no board of this front may share a face with them
        ball: function (lx, ly, lz, r, col) { addMesh(new THREE.SphereGeometry(r, 10, 7), col, lx, ly, lz); },
        // a flagpole and the nation's flag (city/flags.js), building-local
        flag: function (lx, ly, lz, h, o) {
          if (!CBZ.flags) return null;
          return CBZ.flags.pole(bgroup, Object.assign({ x: lx, y: ly, z: lz, height: h, wx: ox + lx, wz: oz + lz }, o || {}));
        },
        column: function (lx, ly, lz, r, h, col, seg) {
          // 12 mm into whatever it stands on and carries: a column's caps never share a plane with a plinth, a slab or an entablature
          addMesh(new THREE.CylinderGeometry(r, r, h + 0.024, seg || 12), col, lx, ly + h / 2, lz);
          roundRecs.push([lx - r, lx + r, ly + h + 0.010, ly + h + 0.012, lz - r, lz + r], [lx - r, lx + r, ly - 0.012, ly - 0.010, lz - r, lz + r]);
        },
        cone: function (lx, ly, lz, r, h, col) { addMesh(new THREE.ConeGeometry(r, h + 0.012, 14), col, lx, ly + h / 2 - 0.006, lz); roundRecs.push([lx - r, lx + r, ly - 0.012, ly - 0.010, lz - r, lz + r]); },
        // tapered prism/spire/bell frustum (seg=4 + rotY=PI/4 aligns flat faces with world axes)
        frustum: function (lx, ly, lz, rTop, rBot, h, col, seg, rotY) {
          const g = new THREE.CylinderGeometry(rTop, rBot, h + 0.016, seg || 4);
          if (rotY) g.rotateY(rotY);
          addMesh(g, col, lx, ly + h / 2 - 0.008, lz);
        },
        // r128 SphereGeometry(radius, wSeg, hSeg, phiStart, phiLength, thetaStart, thetaLength)
        // — thetaLength = PI/2 gives the upper hemisphere (a real dome shell).
        dome: function (lx, ly, lz, r, col) {
          addMesh(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), col, lx, ly, lz);
        },
        lamp: function (lx, ly, lz, r, col) { addMesh(new THREE.SphereGeometry(r, 8, 6), col, lx, ly, lz, true); },
        fix: fix,
        // a place on a wall nothing else is hung on, though it is drawn as part of no wall (a shutter, a casing in a free mesh)
        taken: function (x0, x1, y0, y1, z0, z1) { fixRecs.push([x0, x1, y0, y1, z0, z1]); },
        // a sculpted architectural clock face on one side of a clock stage:
        // solid ivory backing (visible at all LOD distances), 3D bronze outer
        // torus bezel, antique brass inner fillet ring, crisp Roman-numeral
        // canvas dial with subtle warm night glow, and 3D joined 10:10 hands.
        disc: function (lx, ly, lz, r, horiz, sg, faceCol, handCol, accentCol) {
          const rotY = horiz ? (sg > 0 ? 0 : Math.PI) : (sg > 0 ? Math.PI / 2 : -Math.PI / 2);
          const nx = horiz ? 0 : sg, nz = horiz ? sg : 0;
          const brass = accentCol != null ? accentCol : 0xc5a358, LO = CBZ.deviceClass === "phone";
          // 1. Solid ivory backing cylinder sunk into wall (stays crisp past far-LOD)
          const backGeo = new THREE.CylinderGeometry(r * 1.01, r * 1.01, 0.16, 28);
          backGeo.rotateX(Math.PI / 2);
          if (rotY) backGeo.rotateY(rotY);
          addMesh(backGeo, faceCol, lx + nx * 0.04, ly, lz + nz * 0.04);
          // 2. Sculpted 3D bronze outer bezel torus + antique brass inner fillet ring
          const bezGeo = new THREE.TorusGeometry(r * 1.045, Math.max(0.055, r * 0.072), LO ? 5 : 10, LO ? 20 : 32);
          if (rotY) bezGeo.rotateY(rotY);
          addMesh(bezGeo, handCol, lx + nx * 0.125, ly, lz + nz * 0.125);
          const rimGeo = new THREE.TorusGeometry(r * 0.98, Math.max(0.022, r * 0.026), LO ? 4 : 8, LO ? 20 : 32);
          if (rotY) rimGeo.rotateY(rotY);
          addMesh(rimGeo, brass, lx + nx * 0.155, ly, lz + nz * 0.155);
          // 3. Textured Roman-numeral clock dial (1 shared CanvasTexture city-wide)
          if (CBZ.civicClockTex) {
            const tex = CBZ.civicClockTex();
            const dm = new THREE.Mesh(
              new THREE.CircleGeometry(r * 0.975, 32),
              new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffe4aa, emissiveMap: tex, emissiveIntensity: 0.16 })
            );
            dm.position.set(lx + nx * 0.138, ly, lz + nz * 0.138);
            dm.rotation.y = rotY;
            dm._cbzExterior = true;
            dm.castShadow = false; dm.receiveShadow = true;
            bgroup.add(dm);
          }
          // 4. The hands are not in the building: they are two of core/clockface.js's pool, turned to the game's time
          //    when somebody stands near enough to read it (the hour hand stands 0.172, the minute hand 0.202 off the dial's plane)
          if (CBZ.clock && CBZ.clock.hang) CBZ.clock.hang({
            group: bgroup, x: lx, y: ly, z: lz, yaw: rotY, r: r, range: 150, col: handCol,
            d1: 0.172, d2: 0.202, lh: r * 0.64, lm: r * 0.9, wh: Math.max(0.065, r * 0.072), wm: Math.max(0.048, r * 0.052), th: 0.036,
          });
          // 5. Antique brass center boss joining both hands
          const hubGeo = new THREE.CylinderGeometry(r * 0.078, r * 0.095, 0.09, 12);
          hubGeo.rotateX(Math.PI / 2);
          if (rotY) hubGeo.rotateY(rotY);
          const hub = addMesh(hubGeo, brass, lx + nx * 0.195, ly, lz + nz * 0.195);
          hub.castShadow = false;
        },
        // ---- the ONLY textured (canvas `map`) meshes a building emits, and
        // only on civic anchors: core/batch.js spares anything with a map, so
        // this is 2 extra draw calls on ~4-6 buildings city-wide. Deliberate.
        plaque: function (f, cy, pw, ph, text, stoneHex, out) {      // (out: how far off the wall what it is cut into stands)
          if (!CBZ.civicPlaqueTex || pw < 1.2) return;
          const halfN = (f.horiz ? d : w) / 2;
          const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph),
            new THREE.MeshBasicMaterial({ map: CBZ.civicPlaqueTex(text, stoneHex) }));
          if (f.horiz) { m.position.set(0, cy, f.out * (halfN + (out != null ? out + 0.012 : 0.38))); m.rotation.y = f.out > 0 ? 0 : Math.PI; }
          else { m.position.set(f.out * (halfN + (out != null ? out + 0.012 : 0.38)), cy, 0); m.rotation.y = f.out > 0 ? Math.PI / 2 : -Math.PI / 2; }
          m.renderOrder = 2; bgroup.add(m);
        },
        // words on a face: centre (t, y), n off the wall (city/shop_signs.js; o as its mesh() takes it)
        words: function (f, t, y, w, h, n, text, o) {
          if (!CBZ.shopSign) return;
          const m = CBZ.shopSign.mesh(Object.assign({ text: text, w: w, h: h, back: 0 }, o)), q = f.out * (f.halfN + n);
          m.position.set(f.horiz ? t : q, y, f.horiz ? q : t); m.rotation.y = f.horiz ? (f.out > 0 ? 0 : Math.PI) : f.out > 0 ? Math.PI / 2 : -Math.PI / 2;
          m.userData.shopSign = true; bgroup.add(m);
        },
        // a painted panel on a wall: centre (t along the face, y), n off it, a
        // shared textured material and the part of its sheet [u0, v0, u1, v1]
        wallAd: function (f, t, y, w, h, n, mat, uv) {
          const g = new THREE.PlaneGeometry(w, h), q = g.attributes.uv, o = f.out * (f.halfN + n);
          for (let i = 0; i < q.count; i++) q.setXY(i, uv[0] + q.getX(i) * (uv[2] - uv[0]), uv[1] + q.getY(i) * (uv[3] - uv[1]));
          const m = new THREE.Mesh(g, mat);
          if (f.horiz) { m.position.set(t, y, o); m.rotation.y = f.out > 0 ? 0 : Math.PI; }
          else { m.position.set(o, y, t); m.rotation.y = f.out > 0 ? Math.PI / 2 : -Math.PI / 2; }
          m.receiveShadow = true; m.name = "wall-ad"; bgroup.add(m);
          // (in the form of a window, for whoever hangs something on this wall: frontier/street.js)
          painted.push(f.horiz ? { x: ox + t, y: y, z: oz + o, hw: w / 2, hh: h / 2, hd: 0.05 } : { x: ox + o, y: y, z: oz + t, hw: 0.05, hh: h / 2, hd: w / 2 });
        },
        seal: function (f, cy, r, kind, out) {
          if (!CBZ.civicSealTex || r < 0.4) return;
          const halfN = (f.horiz ? d : w) / 2;
          const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2),
            new THREE.MeshBasicMaterial({ map: CBZ.civicSealTex(kind), transparent: true }));
          if (f.horiz) { m.position.set(0, cy, f.out * (halfN + (out != null ? out + 0.2 : 0.62))); m.rotation.y = f.out > 0 ? 0 : Math.PI; }
          else { m.position.set(f.out * (halfN + (out != null ? out + 0.2 : 0.62)), cy, 0); m.rotation.y = f.out > 0 ? Math.PI / 2 : -Math.PI / 2; }
          m.renderOrder = 3; bgroup.add(m);
          // the stone boss it is set in, from the wall out to its face: the
          // seal was a sheet of paper hung 34 to 62 cm off the wall
          const boss = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r * 1.14, out != null ? 0.28 : 0.63, 28), CBZ.cmat ? CBZ.cmat(TRIM) : new THREE.MeshLambertMaterial({ color: TRIM }));
          if (f.horiz) { boss.position.set(0, cy, f.out * (halfN + (out != null ? out + 0.05 : 0.295))); boss.rotation.x = f.out * Math.PI / 2; }
          else { boss.position.set(f.out * (halfN + (out != null ? out + 0.05 : 0.295)), cy, 0); boss.rotation.z = -f.out * Math.PI / 2; }
          boss.castShadow = false; boss.receiveShadow = true; bgroup.add(boss);
        },
      };
      /* THE PARCEL LINE. opts.reach = how far past the wall the parcel runs
         before the footway starts (Gang City: the lot's front setback). All
         dressing — masonry trim, the civic order and its steps, the facade
         kit, the door reveal — goes through ctxC, so this one fence keeps
         every piece of it off the pavement: a box that crosses the line is
         cut back to it, one wholly outside is dropped, a round piece (column,
         ball, dome) outside it is dropped, a walk platform is clamped. */
      // (a PARTY face's fence is its own wall plane: nothing a grammar lays
      // stands past it into the neighbour, the cornice stops at the party line)
      // (opts.reachSide: the same for the two faces beside the door's, where the next shop of a row stands a hand away)
      if ((opts.reach != null && opts.reach >= 0) || opts.reachSide != null || PARTY) {
        const RR = opts.reach != null && opts.reach >= 0 ? opts.reach : 1e4, RS = opts.reachSide != null ? Math.min(RR, opts.reachSide) : RR;
        const outOf = function (s) { return PARTY && PARTY[s] ? 0 : (s < 2) === (doorSide < 2) ? RR : RS; };
        ctxC.beside = BESIDE;                             // (a house's one mesh is cut at the neighbour's side by itself: facades/house_parts.js)
        const LXn = w / 2 + outOf(2), LXp = w / 2 + outOf(3), LZn = d / 2 + outOf(0), LZp = d / 2 + outOf(1);
        // (two shells that share a wall lap by 4 cm: what is laid on each stops short of the line, or the bands of one shimmer through the other's)
        const lap = function (s) { return PARTY && PARTY[s] ? 0.023 : 0; }, BXn = -LXn + lap(2), BXp = LXp - lap(3), BZn = -LZn + lap(0), BZp = LZp - lap(1);
        const clipBox = function (fn) {
          return function (x, y, z, bw, bh, bd) {
            const x0 = Math.max(BXn, x - bw / 2), x1 = Math.min(BXp, x + bw / 2);
            const z0 = Math.max(BZn, z - bd / 2), z1 = Math.min(BZp, z + bd / 2);
            if (x1 - x0 < 0.02 || z1 - z0 < 0.02) return;
            const a = Array.prototype.slice.call(arguments);
            // (what is cut stops short of the line, each colour by its own few millimetres: all of them on it, their ends shimmered through each other)
            const in0 = x1 - x0 > 0.06 && z1 - z0 > 0.06 ? ((a[6] >>> 0) % 7 + 1) * 0.002 : 0;
            const xa = x0 + (x - bw / 2 < BXn - 1e-4 ? in0 : 0), xb = x1 - (x + bw / 2 > BXp + 1e-4 ? in0 : 0), za = z0 + (z - bd / 2 < BZn - 1e-4 ? in0 : 0), zb = z1 - (z + bd / 2 > BZp + 1e-4 ? in0 : 0);
            a[0] = (xa + xb) / 2; a[2] = (za + zb) / 2; a[3] = xb - xa; a[5] = zb - za;
            return fn.apply(this, a);
          };
        };
        const inside = function (x, z, r) { return x - r >= -LXn - 1e-3 && x + r <= LXp + 1e-3 && z - r >= -LZn - 1e-3 && z + r <= LZp + 1e-3; };
        // a member at an angle cannot be cut back to the line: across it, it is
        // dropped (it was the one thing the fence let through: the stringers of
        // a stair whose balcony had been cut away, a brace inside the neighbour)
        const beam0 = ctxC.beam;
        ctxC.beam = function (x0, y0, z0, x1, y1, z1) { if (inside(x0, z0, 0) && inside(x1, z1, 0)) return beam0.apply(this, arguments); };
        ctxC.loft = function (a, b, col, what) {        // (its corners are drawn back to the line)
          const back = function (p) { return [Math.max(-LXn, Math.min(LXp, p[0])), p[1], Math.max(-LZn, Math.min(LZp, p[2]))]; };
          return loft(a.map(back), b.map(back), col, what);
        };
        // how far a dressing may stand out from face s before the fence cuts it
        ctxC.room = outOf;
        const ad0 = ctxC.wallAd;
        ctxC.wallAd = function (f, t, y, w, h, n) { if (ctxC.room(f.s) >= n) return ad0.apply(this, arguments); };
        ctxC.dbox = clipBox(ctxC.dbox);
        ctxC.lbox = clipBox(ctxC.lbox);
        ctxC.solid = clipBox(ctxC.solid);
        const flag0 = ctxC.flag;                        // (its fourth is a height, not a radius)
        ctxC.flag = function (x, y, z) { return inside(x, z, 0.1) ? flag0.apply(this, arguments) : null; };
        for (const nm of ["ball", "column", "cone", "dome", "lamp"]) {
          const fn0 = ctxC[nm];
          ctxC[nm] = function (x, y, z, r) { if (inside(x, z, r || 0)) return fn0.apply(this, arguments); };
        }
        {
          const fr0 = ctxC.frustum;
          ctxC.frustum = function (x, y, z, rTop, rBot) { if (inside(x, z, Math.max(rTop || 0, rBot || 0))) return fr0.apply(this, arguments); };
        }
        ctxC.fix = function (kind, x, y, z, nx, nz, o) { const r = o && o.out || 0.25; if (inside(x, z, 0) && inside(x + nx * r, z + nz * r, 0)) fix.apply(null, arguments); };
        const plat0 = ctxC.plat;
        ctxC.plat = function (x0, x1, z0, z1, top, ramp) {
          const a0 = Math.max(-LXn, x0), a1 = Math.min(LXp, x1), b0 = Math.max(-LZn, z0), b1 = Math.min(LZp, z1);
          if (a1 - a0 < 0.05 || b1 - b0 < 0.05) return;
          return plat0.call(this, a0, a1, b0, b1, top, ramp);
        };
      }
      if (MASONRY) {
        // BRICK/STONE VENEER — the spandrel band under every storey's sills plus
        // the header band under each floor line (never the TOP one: the corbelled
        // cornice covers it, so those tiles would be pure waste). Bounded by
        // construction: solid bands only, so brick never crosses a window.
        if (VENEER_ON) {
          for (let k = 0; k < storeys; k++) {
            if (opts.garageGround && k === 0) continue;
            for (let s = 0; s < 4; s++) {
              const isFront = (k === 0 && s === doorSide);
              if (isFront && (opts.showroom || opts.retail)) continue;   // storefront owns that band
              veneerBand(s, k * FH + 0.12, k * FH + MSILL - 0.05, isFront ? (DOORW / 2 + 0.4) : 0);
              if (k < storeys - 1) veneerBand(s, (k + 1) * FH - MHDR + 0.06, (k + 1) * FH - 0.10, 0);
            }
          }
        }
        if (CBZ.bldMasonryDress) CBZ.bldMasonryDress(ctxC);
      }
      if (civicF && civicSpec) {
        if (CBZ.bldCivicOrder) CBZ.bldCivicOrder(ctxC);
        if (CBZ.bldCivicCrown) CBZ.bldCivicCrown(ctxC);
      }
      // ---- THE FACADE KIT (city/facade_kit.js + city/facades/*.js) --------
      // The generalisation of what govcomplex.js does to this same building:
      // an object literal at the call site turns the base office shell into a
      // brick loft / an ashlar bank / a mosque / a pagoda, deriving every
      // dimension from w, d, storeys, FH and rTop. Emitted here so it lands in
      // the merged deco buckets below — a dressed building is draw-call equal
      // to a bare one. Returns the def so we can tell whether it took the roof.
      // THE SKIN is recorded as the kit paints (see skinNote): every box a
      // grammar lays on a face, by colour and area.
      const skinAcc = [new Map(), new Map(), new Map(), new Map()];
      const hostDbox = ctxC.dbox, hostLbox = ctxC.lbox;
      ctxC.dbox = function (x, y, z, bw, bh, bd, col) {
        skinNote(skinAcc, w, d, x, y, z, bw, bh, bd, col);
        return hostDbox.apply(this, arguments);
      };
      ctxC.lbox = function (x, y, z, bw, bh, bd, col) {
        skinNote(skinAcc, w, d, x, y, z, bw, bh, bd, col);
        return hostLbox.apply(this, arguments);
      };
      /* A GRAMMAR THAT BUILDS ITS OWN SKIN (city/facades/estate_kit.js: one textured mesh, not boxes). It states its windows
         (openings: { s, k, t0, t1, y0, y1, style }), says whose roof it is (roofed: no parapet) and leaves `finish`,
         called once the holes are settled (the back door takes a bay, a party wall has none) with what they came to. */
      fine = ctxC.fine = {
        openings: [], roofed: false, finish: null, stands: function (list) { for (const q of list) shellRecs.push(q); },
        add: function (m) { bgroup.add(m); return m; },
        clad: function (s, hex, area) { skinAcc[s].set(hex, (skinAcc[s].get(hex) || 0) + area); },
        pane: function (x, y, z, pw, ph, nx, nz) {
          if (CBZ.cityInteriorGlow) CBZ.cityInteriorGlow(bgroup, ox + x, y, oz + z, pw, ph, { x: nx, z: nz }, { lit: false, warm: 0.8, inset: -0.01, keep: true });
        },
      };
      const dressed = CBZ.dressFacade ? CBZ.dressFacade(ctxC) : null;
      if (!dressed || !fine.finish) fine = null;
      kitDressedDef = dressed || null;
      // the kit's own door reveal brings a threshold of its own
      kitDoorDrawn = !!(dressed && ctxC.__kitDoor);
      kitGlass = ctxC.__glass || null;
      kitBlind = ctxC.__blind || null;
      kitShut = ctxC.__shut || null;
      kitNumberY = ctxC.__numberY || 0;
      kitWinStyle = ctxC.__winStyle || null;
      kitNumber = ctxC.__number || null;
      kitFaced = ctxC.__faced || null;
      kitWinFrame = ctxC.__winFrame != null ? ctxC.__winFrame : null;
      kitSign = ctxC.__sign || null;
      if (opts.doorPaint) kitTint = opts.doorPaint;               // (what it wore on the street before it was raised: city/metro_walkin.js)
      kitFlankSigns = ctxC.__flankSigns || null;
      if (dressed) dressedId = dressed.id;
      ctxC.dbox = hostDbox; ctxC.lbox = hostLbox;
      if (dressed) {
        const pk = skinPick(skinAcc, w, d, storeys * FH);
        if (pk) {
          frontHex = pk.hex;
          const sm = SKIN_OF_STRUCTURE[dressed.structure] || [null, "concrete"];
          skin = { faces: pk.faces.map(function (c) { return c == null ? null : gradeHex(c); }), hex: gradeHex(pk.hex), pattern: sm[0], kind: sm[1], masonry: null,
            mean: skinMean(skinAcc, w, d, storeys * FH, gradeHex(color)) };
        }
      }
      // ROOF CLUTTER on every real building (not just masonry) — flat empty
      // roofs are the second-biggest "this is a box" tell after flat facades.
      // Skipped on civic anchors: their DOME / CLOCK TOWER already owns the
      // roof centre, and a water tank next to a courthouse dome is comedy.
      // Skipped for the same reason when a facade crowned its own roof.
      // A roof somebody else crowned (a dome, a clock tower, a mansard, a
      // mosque) is not a plant deck: world/building_dress.js reads this flag
      // and leaves it alone. Everything else gets its roof plant there, after
      // the lifts, stashes and helipad have claimed their ground.
      // A grammar that "crowns the roof" with nothing but its parapet and
      // cornice (brick, stone, deco: every downtown street) left the whole
      // roof bare: no plant, no tank, a flat membrane from the air. The roof
      // is crowned only when the grammar actually stood something on the
      // field of it, inside a 1.6 m margin from the walls (ctx.crown, the
      // boxes it laid above the roofline).
      const crownBoxes = (ctxC.crown && ctxC.crown.boxes) || [];
      crownBoxesOut = crownBoxes;
      const RM = 1.6, crownInField = crownBoxes.some(function (q) {
        return q[1] > -w / 2 + RM && q[0] < w / 2 - RM && q[5] > -d / 2 + RM && q[4] < d / 2 - RM && q[3] > rTop + pp + 0.4;
      });
      roofCrowned = !!((civicF && civicSpec && civicSpec.crown !== "none" && civicSpec.crown !== "flat") || (dressed && dressed.crownsRoof && crownInField));
      /* THE CROWN IS SOLID. Every piece a grammar stood on the roof was
         merged trim with no collider: a body on the roof walked straight into
         the plant storeys, the setback stages, the bulkheads and the masts,
         and stood inside them. Each massive piece over the roof field (a
         volume at least 0.9 m tall and 0.3 m across) gets a y-banded
         collider; thin trim (rings, louvres, copings) and the pieces on the
         walls (the parapet's) stay drawn only. A lift shaft the grammar was
         told to keep clear stays open: that carve came first. (An open roof,
         openRoof above, keeps no piece over its field: the facade kit drops
         them, so only a crown that still stands is made solid.) */
      if (crownBoxes.length && ctxC.solid) {
        const inX = w / 2 - WT - 0.3, inZ = d / 2 - WT - 0.3, sol = [];
        for (const q of crownBoxes) {
          if (q[3] - q[2] < 0.9 || Math.min(q[1] - q[0], q[5] - q[4]) < 0.3 || q[3] < rTop + 0.3) continue;
          if (Math.abs((q[0] + q[1]) / 2) > inX || Math.abs((q[4] + q[5]) / 2) > inZ) continue;
          sol.push(q);
        }
        const holds = function (c, a) { return a[0] >= c[0] - 0.02 && a[1] <= c[1] + 0.02 && a[2] >= c[2] - 0.02 && a[3] <= c[3] + 0.02 && a[4] >= c[4] - 0.02 && a[5] <= c[5] + 0.02; };
        for (let i = 0; i < sol.length; i++) {
          const a = sol[i];
          let held = false;
          for (let j = 0; j < sol.length && !held; j++) if (j !== i && holds(sol[j], a) && (!holds(a, sol[j]) || j < i)) held = true;
          if (held) continue;
          const c = ctxC.solid((a[0] + a[1]) / 2, (a[2] + a[3]) / 2, (a[4] + a[5]) / 2, a[1] - a[0], a[3] - a[2], a[5] - a[4]);
          if (c) c.crown = true;                       // (city/elevators.js opens a lift's roof door through it)
        }
      }
      // A LOW SLAB ON THE ROOF IS FLOOR: a crown piece standing on the roof and
      // low enough to step onto (the postmodern pediment's plinth course over
      // the whole roof, a plant curb) gets a walk platform at its top, inside
      // the walls. Without it you stood on the roof, sunk 0.3 m in the slab.
      if (crownBoxes.length && ctxC.plat) {
        const fx = w / 2 - WT, fz = d / 2 - WT;
        for (const q of crownBoxes) {
          if (q[2] > rTop + 0.05 || q[3] <= rTop + 0.05 || q[3] > rTop + 0.45) continue;
          const x0 = Math.max(q[0], -fx), x1 = Math.min(q[1], fx), z0 = Math.max(q[4], -fz), z1 = Math.min(q[5], fz);
          if (x1 - x0 < 0.5 || z1 - z0 < 0.5) continue;
          ctxC.plat(x0, x1, z0, z1, q[3]);
        }
      }
    }

    const dressedKit = kitDressedDef;
    surf = surfacesOf(dressedKit, [frontHex, color], bareWall, kitFaced);
    if (surf) wallOpt.skin = surf.wall;
    // between the bars of a metal front its own metal shows, not the paint of a shell nobody sees
    // (a grammar with a wall of its own paints the shell under it: what shows in the window reveals and inside the parapet is that wall)
    const ownPal = kitDressedDef && !fine && CBZ.HOUSE_PARTS && CBZ.HOUSE_PARTS.palAt(ox, oz);
    const shellHex = ownPal && ownPal.body != null && !ownPal.own ? ownPal.body : surf && surf.wall === CBZ.wallSkin.KIND.metal && frontHex != null ? shadeHex(frontHex, 0.8) : color;

    if (late()) { yield; pace(true); }
    // ---- 2. THE OPENINGS ------------------------------------------------------
    // every opening on the shell: { s, k, t0, t1, y0, y1, style, bare, lintel,
    // arch, broken }. Special fronts (a drive-in deck, a showroom, a shop's
    // storefront) build their own storey of their own face.
    function special(f, k) {
      if (k !== 0) return false;
      if (opts.garageGround) return true;
      return f.s === doorSide && (opts.showroom || cityRetail || !!apparatusBays);
    }
    const openings = [];
    const doorBand = function (f, k) { return k === 0 && f.s === doorSide && !opts.garageGround; };
    // keep a window off the door and its piers: split it round [-DOORHALF, DOORHALF]
    function pushClear(op, f) {
      if (doorBand(f, op.k)) {
        const pieces = [[op.t0, Math.min(op.t1, -DOORHALF)], [Math.max(op.t0, DOORHALF), op.t1]];
        for (const pc of pieces) if (pc[1] - pc[0] >= 0.6) openings.push(Object.assign({}, op, { t0: pc[0], t1: pc[1] }));
        return;
      }
      openings.push(op);
    }
    if (fine) {
      for (const op of fine.openings) {
        const sp = faceSpan(FACES[op.s]), t0 = Math.max(op.t0, sp[0] + 0.3), t1 = Math.min(op.t1, sp[1] - 0.3);
        const y0 = Math.max(op.y0, op.k * FH + 0.3), y1 = Math.min(op.y1, (op.k + 1) * FH - 0.3);
        if (t1 - t0 >= 0.45 && y1 - y0 >= 0.45 && !special(FACES[op.s], op.k)) openings.push(Object.assign({ bare: false, lintel: false, forced: false, reach: 0 }, op, { t0: t0, t1: t1, y0: y0, y1: y1 }));
      }
    } else if (dressedKit) {
      // WHERE THE FACADE LEFT THE WALL OPEN — the grammar is the author of
      // its own windows; its painted glass marks them
      const styleId = FO.styleFor ? FO.styleFor(dressedKit, storeys) : FO.styleForStructure(dressedKit.structure, storeys);
      // a storey the grammar glazed differently (a shop front under loft sashes)
      const styleOf = function (s, k) {
        const w = kitWinStyle && (kitWinStyle[s + ":" + k] || kitWinStyle[s + ":*"]);
        return w && FO.STYLES[w] ? w : styleId;
      };
      const found = yield* paced(FO.scanSteps(kitRecs, { w: w, d: d, storeys: storeys, fh: FH, doorSide: doorSide, isGlass: kitIsGlass,
        doorHalf: opts.garageGround ? 0 : DOORHALF, tower: storeys >= 8,
        shut: kitShut, skip: function (f, k) { return special(f, k); } }, late), pace);
      for (const op of found) {
        const f = FACES[op.s], sp = faceSpan(f);
        const t0 = Math.max(op.t0, sp[0] + 0.3), t1 = Math.min(op.t1, sp[1] - 0.3);
        if (t1 - t0 < 0.45) continue;
        const k = op.k, y0 = Math.max(op.y0, k * FH + 0.3), y1 = Math.min(op.y1, (k + 1) * FH - 0.3);
        if (y1 - y0 < 0.45) continue;
        openings.push({ s: op.s, k: k, t0: t0, t1: t1, y0: y0, y1: y1, style: styleOf(op.s, k), bare: op.bare, lintel: false, forced: !!op.forced, reach: op.reach || 0 });
      }
      /* A CURTAIN WALL IS ONE OPENING PER STOREY. A glass grammar paints its
         glass bay by bay between thin fins; read literally that is a framed
         hole per bay with a strip of wall between each (a tower came out at
         700 openings, 4x the geometry). Where two openings on a storey are
         parted by less than 45 cm (a fin, a mullion), they are one opening:
         the band glazes behind the grammar's fins, which still stand in front
         of it, and the window's own mullions divide it on the module. */
      if (styleId === "curtain" || styleId === "industrial" || (FO.STYLES[styleId] && FO.STYLES[styleId].band)) {
        openings.sort(function (a, b) { return a.s - b.s || a.k - b.k || a.t0 - b.t0; });
        const merged = [];
        for (const op of openings) {
          const m = merged[merged.length - 1];
          if (m && m.s === op.s && m.k === op.k && op.t0 - m.t1 < 0.45 &&
              Math.min(m.y1, op.y1) - Math.max(m.y0, op.y0) > 0.7 * Math.min(m.y1 - m.y0, op.y1 - op.y0)) {
            m.t1 = Math.max(m.t1, op.t1); m.y0 = Math.min(m.y0, op.y0); m.y1 = Math.max(m.y1, op.y1);
            m.bare = m.bare && op.bare; m.forced = m.forced && op.forced; m.reach = Math.max(m.reach, op.reach);
            continue;
          }
          merged.push(op);
        }
        openings.length = 0;
        for (const op of merged) openings.push(op);
      }
    } else {
      // THE SHELL'S OWN RHYTHM, by what it is built of
      const arched = h01b(0x4a2c) < 0.45;
      for (let k = 0; k < storeys; k++) {
        const fy0 = k * FH, fy1 = fy0 + FH;
        for (const f of FACES) {
          if (special(f, k)) continue;
          const span = f.span;
          if (punched) {
            const margin = 0.7, usable = span - 2 * margin;
            const nWin = Math.max(1, Math.round(usable / 2.6)), cell = usable / nWin;
            const winW = Math.min(2.0, cell * 0.68);
            for (let i = 0; i < nWin; i++) {
              const t = -usable / 2 + (i + 0.5) * cell;
              pushClear({ s: f.s, k: k, t0: t - winW / 2, t1: t + winW / 2, y0: fy0 + MSILL, y1: fy1 - MHDR, style: "sash", lintel: true, arch: arched }, f);
            }
          } else if (civicF) {
            const endPier = Math.max(1.0, span * 0.075), usable = span - 2 * endPier;
            const nBay = Math.max(1, Math.round(usable / 4.0)), cell = usable / nBay;
            const winW = Math.min(2.6, cell * 0.56);
            for (let i = 0; i < nBay; i++) {
              const t = -usable / 2 + (i + 0.5) * cell;
              pushClear({ s: f.s, k: k, t0: t - winW / 2, t1: t + winW / 2, y0: fy0 + MSILL, y1: fy1 - MHDR, style: "civic", lintel: true, civicBay: { cell: cell, pierW: (cell - winW) / 2, last: i === nBay - 1 } }, f);
            }
          } else if (fortified) {
            const margin = 0.9, usable = span - 2 * margin;
            const nWin = Math.max(1, Math.round(usable / 4.2)), cell = usable / nWin;
            const winW = Math.min(0.95, cell * 0.32), winPh = Math.min(2.2, FH * 0.5), cy = fy0 + FH * 0.5 + 0.3;
            for (let i = 0; i < nWin; i++) {
              const t = -usable / 2 + (i + 0.5) * cell;
              pushClear({ s: f.s, k: k, t0: t - winW / 2, t1: t + winW / 2, y0: cy - winPh / 2, y1: cy + winPh / 2, style: "security" }, f);
            }
          } else {
            // the curtain wall: one glazed opening per storey per face
            const sillH = modern ? 0.55 : 0.9, hdrH = modern ? 0.45 : 0.7, jamb = 0.55;
            pushClear({ s: f.s, k: k, t0: -span / 2 + jamb, t1: span / 2 - jamb, y0: fy0 + sillH, y1: fy1 - hdrH, style: "curtain" }, f);
          }
        }
      }
    }

    // A PARTY WALL HAS NO WINDOWS: whatever the grammar painted on a face this
    // shell shares with its neighbour, or the scan forced onto it, is not an
    // opening (the wall above a lower neighbour stands blank, as party walls do)
    if (PARTY) for (let i = openings.length - 1; i >= 0; i--) if (PARTY[openings[i].s]) openings.splice(i, 1);
    // nor has a face its grammar calls blind (a cinema's flanks, a cold store: ctx.__blind = { face: 1 })
    if (kitBlind) for (let i = openings.length - 1; i >= 0; i--) if (kitBlind[openings[i].s]) openings.splice(i, 1);
    /* A SHOP'S STREET FLOOR HAS NO WINDOWS BEHIND ITS COUNTER: that wall is the menu, the hood, the bottles, the shelves,
       and the stretch of each side wall by it is the kitchen's and the stockroom's (city/fitout_rooms.js). The windows the
       grammar gave those walls had all of that hung across them. A house of rooms keeps them (opts.backWindows). */
    if ((opts.retail || opts.storefront === true) && !opts.civic && !opts.showroom && !opts.garageGround && !opts.apparatus && !opts.backWindows && !opts.house) {
      const hz = FACES[doorSide].horiz, deep = hz ? d : w, n = hz ? localDoor.nz : localDoor.nx, e = deep / 2 - Math.min(4.2, deep * 0.32);      // (n: which way is in, along a side wall; e: how far in its windows may go)
      for (let i = openings.length - 1; i >= 0; i--) {
        const op = openings[i]; if (op.k !== 0 || op.s === doorSide) continue;
        if (op.s === (doorSide ^ 1)) { openings.splice(i, 1); continue; }
        const t0 = n < 0 ? Math.max(op.t0, -e) : op.t0, t1 = n > 0 ? Math.min(op.t1, e) : op.t1;
        if (t0 === op.t0 && t1 === op.t1) continue;
        openings.splice(i, 1); if (t1 - t0 >= 0.9) openings.push(Object.assign({}, op, { t0: t0, t1: t1 }));
      }
    }

    // Banks, hospitals and other service trades keep their own bay and
    // sill pattern. Stop their ground-floor glass below the shop sign
    // and awning rail, as on the retail front below. Otherwise a full
    // row of transoms sits behind the fascia.
    if (opts.storefront && opts.nameOver && !cityRetail && !opts.showroom) {
      for (let i = openings.length - 1; i >= 0; i--) {
        const op = openings[i];
        if (op.s !== doorSide || op.k !== 0) continue;
        op.y1 = Math.min(op.y1, 2.2);
        if (op.y1 - op.y0 < 0.45) openings.splice(i, 1);
      }
    }

    // THE SPECIAL FRONTS — a shop's storefront, a showroom's drive-in bay, the
    // flagship's parking deck: glazed floor to header, built by the same wall
    // and the same window as every other opening on the shell
    const bays = [];                              // open holes with no glass (drive-in)
    const rollers = [];                           // closed roller shutters: a goods door, a garage's bays
    let sideDoor = null;                          // a showroom's personnel door
    const shopBays = [];                          // a shop front's glazed bays on the door face: [t0, t1, y0, y1]
    const barnLeaves = [];                        // the leaves of a barn door, open against the wall
    for (const f of FACES) {
      if (!special(f, 0)) continue;
      const span = f.span, sp = faceSpan(f), lo = sp[0] + 0.3, hi = sp[1] - 0.3;
      const flank = function (t0, t1, y1, role, y0) {
        t0 = Math.max(t0, lo); t1 = Math.min(t1, hi);
        if (t1 - t0 >= 0.6) openings.push({ s: f.s, k: 0, t0: t0, t1: t1, y0: y0 || 0, y1: y1, style: role === "storefront" ? "storefront" : "shop", bare: false, role: role, front: true });
        return t1 - t0 >= 0.6;
      };
      if (apparatusBays) {
        for (const ab of apparatusBays) bays.push({ s: f.s, t0: ab.t0, t1: ab.t1, y1: ab.h, engine: true });
        // the wall beyond each engine door keeps a tall window of the order's
        const outer = apparatusBays[1].t1 + 1.0, edge = Math.min(hi, span / 2 - 1.0);
        if (edge - outer >= 1.3) {
          const ww = Math.min(2.2, edge - outer), wc = (outer + edge) / 2;
          for (const sg of [-1, 1]) openings.push({ s: f.s, k: 0, t0: sg * wc - ww / 2, t1: sg * wc + ww / 2, y0: 1.0, y1: Math.min(apparatusBays[1].h, FH - 0.8),
            style: civicF ? "civic" : "sash", lintel: true });
        }
      } else if (opts.garageGround && opts.hangarBay && opts.hangarBay.s === f.s) {
        // THE HANGAR DOOR (the flagship's deck keeps an F-35A: 10.7 m span,
        // 4.4 m tall): one opening as wide as the jet plus a metre a side and
        // through TWO storeys (the deck is double height over the bay, see
        // makeMegaTower), so the jet taxis out under nothing
        const HB = opts.hangarBay, HW = Math.min(HB.w / 2, span / 2 - 1.5), HDR = FH - 0.85, post = 0.85;
        bays.push({ s: f.s, t0: -HW, t1: HW, y1: HB.h, tall: true });
        flank(-span / 2 + post, -HW - 0.2, HDR, "garage-front");
        flank(HW + 0.2, span / 2 - post, HDR, "garage-front");
      } else if (opts.garageGround) {
        const GW = Math.min(5.0, span * 0.52), HDR = FH - 0.85, post = 0.85;
        bays.push({ s: f.s, t0: -GW / 2, t1: GW / 2, y1: HDR });
        flank(-span / 2 + post, -GW / 2 - 0.2, HDR, "garage-front");
        flank(GW / 2 + 0.2, span / 2 - post, HDR, "garage-front");
      } else if (opts.showroom && DRESS && DRESS.style === "garage") {
        // A SERVICE GARAGE'S FRONT IS DOORS (facades/commercial.js "garage"):
        // the drive-in bay open in the middle, a closed roller shutter in a
        // bay either side where the front is wide enough, the personnel door
        // at one end. No shop glass: it is a workshop, not a showroom.
        const GW = Math.min(4.4, span * 0.36), HDR = Math.max(2.72, FH - 0.45), pitch = GW + 1.1;
        bays.push({ s: f.s, t0: -GW / 2, t1: GW / 2, y1: HDR, rollup: true });
        const L0 = -span / 2 + 0.7, R1 = span / 2 - 0.7;
        sideDoor = { s: f.s, t: L0 + DOORW / 2 + 0.5 };
        for (const sg of [-1, 1]) {
          const tc = sg * pitch, a = tc - GW / 2, b = tc + GW / 2;
          // face-fixed (the coil box and guides on the wall face, the wall
          // whole behind it): no hole, so no extra wall pieces or colliders
          if (sg < 0 ? a > sideDoor.t + DOORW / 2 + 0.6 : b < R1) rollers.push({ s: f.s, t0: a, t1: b, y1: HDR, face: true });
        }
      } else if (opts.showroom) {
        // Generous drive-out bay (4.8m wide x 2.75m+ tall) so SUVs, pickups,
        // and sports cars on the showroom floor can drive cleanly onto the street.
        const GW = Math.min(4.8, span * 0.50), HDR = Math.max(2.75, FH - 0.44);
        bays.push({ s: f.s, t0: -GW / 2, t1: GW / 2, y1: HDR, rollup: true });
        const L0 = -span / 2 + 0.7, L1 = -GW / 2 - 0.15;
        if (L1 - L0 > DOORW + 1.1) {
          // a glazed personnel door in the left flank: the bay is for cars
          const tc = (L0 + L1) / 2;
          sideDoor = { s: f.s, t: tc };
          flank(L0, tc - DOORW / 2 - 0.25, HDR, "showroom");
          flank(tc + DOORW / 2 + 0.25, L1, HDR, "showroom");
        } else flank(L0, L1, HDR, "showroom");
        flank(GW / 2 + 0.15, span / 2 - 0.7, HDR, "showroom");
      } else {
        /* THE SHOP FRONT STANDS ON THE BUILDING'S OWN PIERS. It was one sheet
           of glass from corner to corner, floor to header, and the brick
           piers of the storey above stood on it. A shopfitter glazes BETWEEN
           the piers the facade brings down to the pavement, on a stall riser
           (the low base that takes the kicks and the mop): the piers here
           are the gaps between the windows of the storey above, or a 4.5 m
           module where nothing stands over the front (one storey, a curtain
           wall). The door keeps its own reveal. */
        const HDR = FH - 1.0, STALL = SHOP_RISER, MOD = 4.5, LAY = DRESS && DRESS.lay;
        const L0 = -span / 2 + 0.7, R1 = span / 2 - 0.7;
        const d0 = DOORT - DOORW / 2 - 0.3, d1 = DOORT + DOORW / 2 + 0.3;
        const ups = openings.filter(function (op) { return op.s === f.s && op.k === 1; }).sort(function (a, b) { return a.t0 - b.t0; });
        const piers = [];
        for (let i = 1; i < ups.length; i++) {
          const g0 = ups[i - 1].t1, g1 = ups[i].t0;
          if (g1 - g0 < 0.25) continue;
          const c = (g0 + g1) / 2, pw = Math.max(0.5, Math.min(0.95, g1 - g0));
          // a pier over the door gives way to the door's own surround
          if (c + pw / 2 > d0 - 0.35 && c - pw / 2 < d1 + 0.35) continue;
          if (c - pw / 2 < L0 + 0.8 || c + pw / 2 > R1 - 0.8) continue;
          piers.push([c - pw / 2, c + pw / 2]);
        }
        /* A TOWN'S SHOPS ARE NOT ONE SHOP. The door is where the walk comes to it (DOORT); what stands either side of
           it is the builder's (dress.lay): "small" single windows in a thick wall, "odd" a display window one side and a small
           one the other, "trio" a narrow light by the door and a low display window past a pier, "barn" one wide opening to the
           ground with its leaves folded back beside it (drawn below: barnLeaves). */
        const single = function (t, w0, y0) { const a = t - w0 / 2, b2 = t + w0 / 2; openings.push({ s: f.s, k: 0, t0: a, t1: b2, y0: y0, y1: HDR, style: "sash", bare: true, role: "storefront", front: true, small: true }); shopBays.push([a, b2, y0, HDR]); };
        const big = DOORT ? -Math.sign(DOORT) : h01b(0x1a7) < 0.5 ? -1 : 1;
        for (const run of [[L0, d0], [d1, R1]]) {
          const len0 = run[1] - run[0], sd = run[1] === d0 ? -1 : 1;
          if (len0 < 0.7) continue;
          if (LAY === "small" || (sd !== big && (LAY === "odd" || LAY === "barn"))) {
            const n = Math.max(1, Math.round(len0 / (LAY === "small" ? 2.5 : 3.6))), w0 = Math.min(LAY === "small" ? 1.25 : 1.45, len0 - 0.6);
            if (w0 >= 0.7) for (let i = 0; i < n; i++) single(run[0] + (i + 0.5) * len0 / n, w0, 0.88);
            continue;
          }
          if (LAY === "trio" && len0 > 3) {
            const u = function (a, b2) { return sd > 0 ? [run[0] + a, run[0] + b2] : [run[1] - b2, run[1] - a]; }, n1 = u(0, 0.72), n2 = u(1.12, len0);
            if (flank(n1[0], n1[1], HDR, "storefront", 0.32)) shopBays.push([n1[0], n1[1], 0.32, HDR]);
            if (flank(n2[0], n2[1], HDR, "storefront", 0.32)) shopBays.push([Math.max(n2[0], lo), Math.min(n2[1], hi), 0.32, HDR]);
            continue;
          }
          if (LAY === "barn" && len0 > 3.6) {
            const w0 = Math.min(2.7, len0 / 1.7), c = (run[0] + run[1]) / 2;
            if (flank(c - w0 / 2, c + w0 / 2, HDR, "storefront", 0.17)) { shopBays.push([c - w0 / 2, c + w0 / 2, 0.17, HDR]); barnLeaves.push({ s: f.s, t0: c - w0 / 2, t1: c + w0 / 2, w: Math.min(w0 / 2, (len0 - w0) / 2 - 0.05), y1: HDR }); }
            continue;
          }
          // the runs between piers; any longer than a shop window gets the module
          const cuts = [run[0]];
          for (const p of piers) if (p[0] > run[0] && p[1] < run[1]) cuts.push(p[0], p[1]);
          cuts.push(run[1]);
          for (let i = 0; i < cuts.length; i += 2) {
            const a = cuts[i], b2 = cuts[i + 1], len = b2 - a;
            const n = len > MOD * 1.45 ? Math.round(len / MOD) : 1;
            const pw = 0.6, step = (len - (n - 1) * pw) / n;
            for (let k = 0; k < n; k++) {
              const t0 = a + k * (step + pw), t1 = t0 + step;
              if (flank(t0, t1, HDR, "storefront", STALL)) shopBays.push([Math.max(t0, lo), Math.min(t1, hi), STALL, HDR]);
            }
          }
        }
      }
    }

    // ---- A WAY OUT THE BACK (opts.backDoor: a gang's house) -------------------
    // A leaf in the wall opposite the street door. { lat, lat0, lat1 } are
    // metres across along the street door's own tangent (the frame the
    // interior planner works in): where it wants the door and the span its
    // back passage can take one in. Inside that span the door takes the
    // place of a ground-floor window, so it stands in a bay of the wall
    // instead of being cut across a pier; the windows give way round it.
    let backDoor = null;
    if (BACK && BACK.lat != null) {
      const bs = doorSide ^ 1, f = FACES[bs], sp = faceSpan(f), BD = BACK;
      const kk = f.horiz ? -localDoor.nz : localDoor.nx;        // lateral -> this face's own t (both are +-1)
      const half = DOORW / 2;
      let t = BD.lat * kk;
      const ta = Math.min((BD.lat0 != null ? BD.lat0 : BD.lat) * kk, (BD.lat1 != null ? BD.lat1 : BD.lat) * kk);
      const tb = Math.max((BD.lat0 != null ? BD.lat0 : BD.lat) * kk, (BD.lat1 != null ? BD.lat1 : BD.lat) * kk);
      let best = null;
      for (const op of openings) {
        if (op.s !== bs || op.k !== 0 || op.t1 - op.t0 < DOORW - 0.3) continue;
        const c = (op.t0 + op.t1) / 2;
        if (c < ta - 0.01 || c > tb + 0.01) continue;
        if (best == null || Math.abs(c - t) < Math.abs(best - t)) best = c;
      }
      if (best != null) t = best;
      t = Math.max(sp[0] + half + 0.7, Math.min(sp[1] - half - 0.7, t));
      backDoor = { s: bs, t: t, lat: t * kk };
      const g0 = t - half - 0.35, g1 = t + half + 0.35;
      for (let i = openings.length - 1; i >= 0; i--) {
        const op = openings[i];
        if (op.s !== bs || op.k !== 0 || op.t1 <= g0 || op.t0 >= g1) continue;
        openings.splice(i, 1);
        if (g0 - op.t0 >= 0.6) openings.push(Object.assign({}, op, { t1: g0 }));
        if (op.t1 - g1 >= 0.6) openings.push(Object.assign({}, op, { t0: g1 }));
      }
    }

    // ---- an industrial building's goods door: a roller shutter on a flank ---
    if (doorKind === "service" && !opts.garageGround) {
      const fsI = (doorSide === 0 || doorSide === 1) ? (h01b(0x7b1) < 0.5 ? 2 : 3) : (h01b(0x7b1) < 0.5 ? 0 : 1);
      const f = FACES[fsI], sp = faceSpan(f);
      const RW = Math.min(4.2, (sp[1] - sp[0]) - 2.4), RH = Math.min(FH - 0.35, 3.2);
      if (RW > 2.6) rollers.push({ s: fsI, t0: -RW / 2, t1: RW / 2, y1: RH });
    }
    for (const ro of rollers) {
      if (ro.face) continue;
      for (let i = openings.length - 1; i >= 0; i--) { const op = openings[i]; if (op.s === ro.s && op.k === 0 && op.t1 > ro.t0 - 0.6 && op.t0 < ro.t1 + 0.6) openings.splice(i, 1); }
    }

    /* ---- THE FIRE ESCAPE'S DOORS (opts.fireEscape: { m }, the +x or -x face)
       The escape city/elevators.js hangs on this face had nowhere to go but
       the street and the roof: no window or door opened onto a landing. The
       shell now plans it with its walls. The landings are put in front of two
       of the face's window bays (the flights run between them: a half-run of
       2.3 to 3.4 m, 25 to 35 degrees), and on every storey above the street
       the window behind its landing becomes a door, cut floor to head through
       the wall like the street door, framed, hung, and kept clear inside. No
       pair of bays fits: the rig stands in the middle as it used to and its
       doors are cut through the wall where the landings fall. The plan rides
       out on the record (b.fePlan) and the rig is built to it. */
    const exits = [];
    let fePlan = null;
    if (opts.fireEscape && storeys >= 2) {
      const m = opts.fireEscape.m > 0 ? 1 : -1, fs = m > 0 ? 3 : 2, LD = 1.2, EXW = 1.0;
      const bays = openings.filter(function (op) { return op.s === fs && op.k === 1 && op.t1 - op.t0 >= 0.8; })
        .map(function (op) { return (op.t0 + op.t1) / 2; }).sort(function (p, q) { return p - q; });
      // a door at street level on this face (a crew's back door, opts.backDoor
      // { lat, lat0, lat1 } along the street door's tangent) is not built in
      // front of: the rig, foot to far landing, keeps 0.3 m off its whole span
      let keepOff = null;
      if (BACK && BACK.lat != null && (doorSide ^ 1) === fs) {
        const BD = BACK, kk = localDoor.nx || 1;
        const ta = Math.min((BD.lat0 != null ? BD.lat0 : BD.lat) * kk, (BD.lat1 != null ? BD.lat1 : BD.lat) * kk);
        const tb = Math.max((BD.lat0 != null ? BD.lat0 : BD.lat) * kk, (BD.lat1 != null ? BD.lat1 : BD.lat) * kk);
        keepOff = [ta - DOORW / 2 - 0.3, tb + DOORW / 2 + 0.3];
      }
      const clearOf = function (zc, hr) { return !keepOff || zc + hr + LD < keepOff[0] || zc - hr - LD > keepOff[1]; };
      let best = null;
      for (let i = 0; i < bays.length; i++) for (let j = i + 1; j < bays.length; j++) {
        const hr = (bays[j] - bays[i]) / 2 - LD / 2, zc = (bays[i] + bays[j]) / 2;
        if (hr < 2.3 || hr > 3.4 || Math.abs(zc) + hr + LD > d / 2 - 0.35 || !clearOf(zc, hr)) continue;
        const score = Math.abs(hr - 3.0) + Math.abs(zc) * 0.15;
        if (!best || score < best.score) best = { hr: hr, zc: zc, score: score };
      }
      if (!best) best = { hr: Math.min((d - 1.2 - 2 * LD) / 2, 3.2), zc: 0 };
      if (best.hr >= 1.6 && clearOf(best.zc, best.hr)) {
        fePlan = { m: m, s: fs, hr: best.hr, zc: best.zc, onBays: best.score != null, doors: [] };
        for (let k = 1; k < storeys; k++) {
          const dir = ((k - 1) % 2 === 0) ? 1 : -1;               // the flight from storey k-1 lands at this end
          const tc = best.zc + dir * (best.hr + LD / 2);
          const ex = { s: fs, k: k, t0: tc - EXW / 2, t1: tc + EXW / 2, dir: dir };
          // the window there gives way: dropped, or split round the door and its frame
          const a0 = ex.t0 - 0.45, a1 = ex.t1 + 0.45;
          for (let i = openings.length - 1; i >= 0; i--) {
            const op = openings[i];
            if (op.s !== fs || op.k !== k || op.t1 <= a0 || op.t0 >= a1) continue;
            openings.splice(i, 1);
            if (a0 - op.t0 >= 0.6) openings.push(Object.assign({}, op, { t1: a0 }));
            if (op.t1 - a1 >= 0.6) openings.push(Object.assign({}, op, { t0: a1 }));
          }
          exits.push(ex);
          fePlan.doors.push({ k: k, t: tc, w: EXW });
          // inside: a clear floor behind the door the fit-outs keep off
          const xIn = m * (w / 2 - WT), xIn2 = m * (w / 2 - WT - 1.4);
          keepRects.push({ x0: Math.min(xIn, xIn2), x1: Math.max(xIn, xIn2), z0: tc - 0.9, z1: tc + 0.9 });
        }
      }
    }

    /* ---- WAYS THROUGH THE WALL (opts.ways: [{ s, k, t, w, h, leaf, col }]) ----
       A house of several blocks is walked through: the hall into a wing, the salon
       onto its terrace, a landing onto the roof of the loggia. Any face, any storey,
       t the middle along the face; leaf "glass" | "house" hangs a pair of doors,
       nothing leaves an open archway. They ride with the fire escape's doors. */
    for (const q of opts.ways || []) {
      const f = FACES[q.s], sp = faceSpan(f), W0 = q.w || DOORW, k = Math.min(storeys - 1, q.k | 0);
      const tc = Math.max(sp[0] + W0 / 2 + 0.3, Math.min(sp[1] - W0 / 2 - 0.3, q.t));
      const ex = { s: q.s, k: k, t0: tc - W0 / 2, t1: tc + W0 / 2, h: Math.min(FH - 0.3, q.h || DOORH), way: true, leaf: q.leaf || null, col: q.col };
      const a0 = ex.t0 - 0.3, a1 = ex.t1 + 0.3;
      for (let i = openings.length - 1; i >= 0; i--) {
        const op = openings[i];
        if (op.s !== ex.s || op.k !== k || op.t1 <= a0 || op.t0 >= a1) continue;
        openings.splice(i, 1);
        if (a0 - op.t0 >= 0.6) openings.push(Object.assign({}, op, { t1: a0 }));
        if (op.t1 - a1 >= 0.6) openings.push(Object.assign({}, op, { t0: a1 }));
      }
      exits.push(ex);
    }

    if (late()) { yield; pace(true); }
    // ---- 3. THE WALL, BUILT ROUND THE OPENINGS ---------------------------------
    const ROOMSIDE = gradeHex(doorKind === "derelict" ? 0x9a9384 : opts.showroom || opts.garageGround ? 0xbdbdb8 : [0xcdc6b7, 0xc5c8c4, 0xd0c4ac, 0xc9c1bb][(h01b(0x4c1) * 4) | 0]);
    const doorHole = (!opts.garageGround && !opts.showroom) ? { s: doorSide, k: 0, t0: DOORT - DOORW / 2, t1: DOORT + DOORW / 2, y0: 0, y1: doorTop, door: true } : null;
    function wallPiece(f, a0, a1, y0, y1) {
      const n = f.out * (f.halfN - WT / 2);
      const m = f.horiz ? lbox((a0 + a1) / 2, (y0 + y1) / 2, n, a1 - a0, y1 - y0, WT, shellHex, wallOpt)
        : lbox(n, (y0 + y1) / 2, (a0 + a1) / 2, WT, y1 - y0, a1 - a0, shellHex, wallOpt);
      m._cbzWallOut = f.s;                         // (core/batch.js: the side towards the room is plaster)
      m._cbzWallIn = LINING != null ? gradeHex(LINING) : ROOMSIDE;      // (never the paint of the street side: through a shop's glass that was a yard with a brick wall)
    }
    // a bay taller than its storey (the hangar door) takes the windows of the
    // storeys it rises through
    for (const bb of bays) {
      if (!bb.tall) continue;
      for (let i = openings.length - 1; i >= 0; i--) {
        const op = openings[i];
        if (op.s === bb.s && op.k > 0 && op.y0 < bb.y1 && op.t1 > bb.t0 - 0.3 && op.t0 < bb.t1 + 0.3) openings.splice(i, 1);
      }
    }
    const allHoles = [];                          // every hole cut, per face, for the veneer
    for (let k = 0; k < storeys; k++) {
      const fy0 = k * FH, fy1 = fy0 + FH;
      for (const f of FACES) {
        const holes = [];
        for (const op of openings) if (op.s === f.s && op.k === k) holes.push({ a0: op.t0, a1: op.t1, y0: op.y0, y1: op.y1 });
        if (doorHole && k === 0 && f.s === doorSide) holes.push({ a0: doorHole.t0, a1: doorHole.t1, y0: -1, y1: doorTop });
        // (the fire escape's doors, one a storey: opts.fireEscape above)
        for (const ex of exits) if (ex.s === f.s && ex.k === k) holes.push({ a0: ex.t0, a1: ex.t1, y0: fy0 - (ex.way && !k ? 1 : 0.05), y1: fy0 + (ex.h || DOORH) });
        if (k === 0) for (const ro of rollers) if (ro.s === f.s && !ro.face) holes.push({ a0: ro.t0, a1: ro.t1, y0: -1, y1: ro.y1 });
        if (k === 0) for (const bb of bays) if (bb.s === f.s) holes.push({ a0: bb.t0, a1: bb.t1, y0: -1, y1: bb.y1 });
        if (k > 0) for (const bb of bays) if (bb.tall && bb.s === f.s && bb.y1 > fy0) holes.push({ a0: bb.t0, a1: bb.t1, y0: fy0 - 1, y1: bb.y1 });
        if (k === 0 && sideDoor && sideDoor.s === f.s) holes.push({ a0: sideDoor.t - DOORW / 2, a1: sideDoor.t + DOORW / 2, y0: -1, y1: DOORH });
        if (k === 0 && backDoor && backDoor.s === f.s) holes.push({ a0: backDoor.t - DOORW / 2, a1: backDoor.t + DOORW / 2, y0: -1, y1: DOORH });
        const sp = faceSpan(f);
        for (const r of FO.solidRects(sp[0], sp[1], fy0, fy1, holes, 0.003)) wallPiece(f, r[0], r[1], r[2], r[3]);
        for (const h of holes) allHoles.push({ s: f.s, a0: h.a0, a1: h.a1, y0: h.y0, y1: h.y1 });
      }
    }
    // THE BRICK VENEER, laid only on wall: a tile that would cross an opening
    // (a window, the door, a transom) is not laid
    for (const q of veneerQueue) {
      let hit = false;
      for (const h of allHoles) {
        if (h.s !== q.s) continue;
        if (q.t + q.tw / 2 > h.a0 + 0.01 && q.t - q.tw / 2 < h.a1 - 0.01 && q.cy + q.th / 2 > h.y0 + 0.01 && q.cy - q.th / 2 < h.y1 - 0.01) { hit = true; break; }
      }
      if (hit) continue;
      if (q.horiz) addMasonryTile(bgroup, q.t, q.cy, q.nOff, q.tw, q.th, 0.06, MPAL.id, ox, oz);
      else addMasonryTile(bgroup, q.nOff, q.cy, q.t, 0.06, q.th, q.tw, MPAL.id, ox, oz);
      if (q.horiz) veneerRecs.push([q.t - q.tw / 2, q.t + q.tw / 2, q.cy - q.th / 2, q.cy + q.th / 2, q.nOff - 0.03, q.nOff + 0.03]);
      else veneerRecs.push([q.nOff - 0.03, q.nOff + 0.03, q.cy - q.th / 2, q.cy + q.th / 2, q.t - q.tw / 2, q.t + q.tw / 2]);
    }

    if (late()) { yield; pace(true); }
    // ---- 4. THE WINDOWS ------------------------------------------------------
    // the frame colour is one decision per building, from what it is built of
    const FRAMES = {
      curtain: [0x2a2f35, 0x4a4036, 0x8d9399],
      sash: [0xe9e5da, 0x2f3a33, 0x1f2326, 0x5a2a22],
      civic: [0x3a3428, 0x2c3238],
      security: [0x30343a],
      industrial: [0x2e3338, 0x3c4a3c],
      house: [0xf1eee6, 0x3a4a5a, 0x2c2c2c],
    };
    const MAKE = DRESS && DRESS.front && DRESS.door || null;      // a town shop's joinery: its door and what frames its glass
    const framePick = function (st) {
      // the grammar named its frame (a Seagram's bronze): every window takes it,
      // except a shop front, which is the shop's
      if (kitWinFrame != null && st !== "storefront" && st !== "shop") return kitWinFrame;
      if (MAKE && st === "storefront") return MAKE.trim;
      const a = FRAMES[st] || (FO.STYLES[st] && FO.STYLES[st].frames) || FRAMES.curtain;
      return a[Math.min(a.length - 1, (h01b(0xf4a3) * a.length) | 0)];
    };
    const WPAL = { trim: TRIM, stone: MPAL ? MPAL.stone : shadeHex(TRIM, 1.18) };
    const trimLocal = [];                         // the module's boxes, building-local, fixed planes for the resolver
    /* THE WINDOW A PANE BELONGS TO, in world terms: what a break needs to put
       a room behind the hole (city/interiorlight.js cityInteriorBreak). Every
       light of one window shares the record, so the window is broken once,
       whichever of its panes goes first. */
    const winRecs = new Map();
    function winRecOf(o, x, y, z) {
      const op = o && o.win, f = o && o.face;
      if (!op || !f) return null;
      let w = winRecs.get(op);
      if (w) return w;
      const k = op.k != null ? op.k : Math.max(0, Math.floor(y / FH));
      w = { horiz: f.horiz, out: f.out, fixed: f.horiz ? oz + z : ox + x,
        u0: (f.horiz ? ox : oz) + op.t0, u1: (f.horiz ? ox : oz) + op.t1, y0: op.y0, y1: op.y1,
        fy0: k <= 0 ? 0.14 : k * FH, fy1: (k + 1) * FH - 0.22, room: null,
        // a shop front / showroom has its real furnished room behind it (and
        // no painted panel): the break must not wall it off with a dark box
        furnished: !!op.front };
      winRecs.set(op, w);
      return w;
    }
    const E = {
      dbox: dbox,
      trim: function (x, y, z, bw, bh, bd, col) {
        addTrim(bgroup, x, y, z, bw, bh, bd, col, ox, oz);
        trimLocal.push([x - bw / 2, x + bw / 2, y - bh / 2, y + bh / 2, z - bd / 2, z + bd / 2]);
      },
      glass: function (x, y, z, bw, bh, bd, o) {
        addCityGlass(bgroup, x, y, z, bw, bh, bd, ox, oz, { solid: true, tint: tintIdx, kind: "clear", role: (o && o.role) || "", win: winRecOf(o, x, y, z) }, windows);
      },
      glow: function (x, y, z, ww, hh, nrm, o) {
        if (CBZ.cityInteriorGlow) CBZ.cityInteriorGlow(bgroup, ox + x, y, oz + z, ww, hh, nrm, o);
      },
      lamp: function (x, y, z, bw, bh, bd, col) { lbox(x, y, z, bw, bh, bd, col, { mat: doorLampMat(col, 1.25), cast: false }); },
      fix: fix,
      rod: function (p, q, thick, col) { beam(p[0], p[1], p[2], q[0], q[1], q[2], thick, thick, q[0] === p[0] ? 1 : 0, q[0] === p[0] ? 0 : 1, col); },
      loft: loft,
      put: function (geo, col, x, y, z) { geo.translate(x, y, z); putList.push([geo, col]); },
      solid: function (x0, x1, z0, z1, y0, y1) { const c = { minX: ox + x0, maxX: ox + x1, minZ: oz + z0, maxZ: oz + z1, y0: y0, y1: y1, ref: null, noBreach: true }; CBZ.colliders.push(c); cols.push(c); },
      number: function (x, y, z, nrm, text, hh, over) { numWant.push([x, y, z, nrm, String(text), hh || 0.18, over]); },      // (hung when the front is finished: hangNumbers)
      plat: function (x0, x1, z0, z1, top) {
        const p = { minX: ox + x0, maxX: ox + x1, minZ: oz + z0, maxZ: oz + z1, top: top };
        CBZ.platforms.push(p); plats.push(p);
      },
    };
    // lit rooms at night: a per-building occupancy, busy floors light more
    function litFor(wx, cy, wz, k) {
      if (!CBZ.hash01) return false;
      const occ = 0.10 + CBZ.hash01(HX, HZ, 0x71c) * 0.28;
      const floorLit = CBZ.hash01(HX, HZ, 0x33 + k * 101);
      const bias = occ * (0.55 + 0.9 * floorLit);
      return CBZ.hash01(wx + cy * 0.7, wz, 0x5ad + k * 7) < Math.min(0.62, bias);
    }
    /* A SHOP'S PANES look into ITS room, from across the town: until he is near enough to see the real one (city/interiorlight.js
       THE VEIL). They used to have no painting, for the room behind them was real: but nobody had furnished it yet, and one
       looked through the whole front of a street into bare shells that filled up as one came. */
    function shopRoom(f, t0, t1, y0, y1, lobby) {
      const half = (f.horiz ? w : d) / 2 - WT, t = (t0 + t1) / 2, right = f.horiz ? f.out : -f.out;       // (the pane's own right hand, along the face)
      return { sill: y0 - 0.14, over: FH - 0.24 - y1, deep: Math.max(4, Math.min(11, (f.horiz ? d : w) * 0.62)), left: half + right * t, right: half - right * t, look: opts.vacant ? 14 : lobby ? 15 : h01b(0x9d2) * 10 };
    }
    const HALL = doorKind === "office" || doorKind === "lobby" && storeys >= 6 && !punched;      // the ground floor on the street is the building's entrance hall
    const residential = punched || doorKind === "townhouse" || doorKind === "house" || doorKind === "lobby";
    for (const op of openings) {
      const f = FACES[op.s];
      const S = FO.STYLES[op.style] || FO.STYLES.curtain;
      if (op.small) {                             // (a plain cased window in the wall)
        const fc = MAKE ? MAKE.trim : framePick("house");
        for (const sg of [0, 1]) { const a = sg ? op.t1 : op.t0 - 0.11; FO.box(E, f, a, a + 0.11, op.y0, op.y1, 0.002, 0.075, fc); }
        FO.box(E, f, op.t0 - 0.15, op.t1 + 0.15, op.y1, op.y1 + 0.13, 0.002, 0.095, fc);
      } else if (op.role === "storefront" && op.y0 > 0.3) {
        // the stall riser under a shop window: a framed panel and a sill cap
        // (the panel stops where the cap starts: they share a face, and the
        // 2 cm they overlapped by flickered between two colours from 6 m)
        const fc = MAKE ? MAKE.paint : framePick("storefront");
        FO.box(E, f, op.t0, op.t1, 0.03, op.y0 - 0.07, 0.005, 0.05, fc);
        if (op.t1 - op.t0 > 0.6) FO.box(E, f, op.t0 + 0.1, op.t1 - 0.1, 0.13, op.y0 - 0.15, 0.05, 0.075, shadeHex(fc, 1.3));
        FO.box(E, f, op.t0 - 0.03, op.t1 + 0.03, op.y0 - 0.07, op.y0 + 0.005, 0.005, 0.1, MAKE ? MAKE.trim : WPAL.stone);
      }
      const tc = (op.t0 + op.t1) / 2, cy = (op.y0 + op.y1) / 2;
      const wx = ox + (f.horiz ? tc : f.out * f.halfN), wz = oz + (f.horiz ? f.out * f.halfN : tc);
      const lit = litFor(wx, cy, wz, op.k);
      if (lit) _facadeLit++;
      const warm = CBZ.hash01 ? (CBZ.hash01(wx, wz, 0x3a7 + op.k * 17) < (residential ? 0.72 : 0.28) ? 0.8 : 0.22) : 0.5;
      FO.window(E, f, op, S, Object.assign({ frame: framePick(op.style) }, WPAL), {
        sill: op.bare !== false, lintel: !!op.lintel, arch: !!op.arch, archCol: shadeHex(color, 0.88),
        tint: tintIdx, kind: "clear", role: op.role || "", glow: opts.showroom && op.front ? null : op.front && op.k === 0 ? { lit: !opts.vacant, warm: h01b(0x3a7) < 0.28 ? 0.8 : 0.22, clear: true, room: shopRoom(f, op.t0, op.t1, op.y0, op.y1) }
          : HALL && op.k === 0 && op.s === doorSide && op.y0 < 1.4 ? { lit: true, warm: 0.5, room: shopRoom(f, op.t0, op.t1, op.y0, op.y1, true) } : { lit: lit, warm: warm, office: !!opts.office },
      });
      if (op.civicBay && !op.civicBay.last && op.civicBay.pierW > 0.3 && !(op.k === 0 && f.s === doorSide && Math.abs(op.t1 + op.civicBay.pierW) < DOORHALF + 0.5)) {
        // an engaged pilaster on the pier between civic bays, standing on the wall
        const pw2 = Math.min(0.85, op.civicBay.pierW * 0.72), pT = op.t1 + op.civicBay.pierW;
        const fy0 = op.k * FH;
        FO.box(E, f, pT - pw2 / 2, pT + pw2 / 2, fy0 + 0.05, fy0 + FH - 0.05, 0, 0.11, PIL);
        FO.box(E, f, pT - pw2 / 2 - 0.12, pT + pw2 / 2 + 0.12, op.y1 + 0.26, op.y1 + 0.46, 0, 0.17, TRIM);
      }
    }

    if (late()) { yield; pace(true); }
    // ---- 5. THE STREET DOOR ----------------------------------------------------
    let doorFrontKit = null;
    /* WHAT HANGS IN THE STREET DOOR. A shop's is glass in the shop front's own frame. The way into a tower, an office or a block
       of flats is a pair of glass leaves in dark metal, or in what its grammar says (facadeDef.leaf: "timber" a panelled pair,
       "bronze"). The steel leaf with a port and a kick plate is a service door, and hangs at the back. */
    const SHOPFRAME = framePick("storefront"), WAYIN = (doorKind === "lobby" || doorKind === "office") ? (kitDressedDef && kitDressedDef.leaf) || "glass" : "";
    const TIMBER = opts.doorWood != null ? opts.doorWood : [0x3e2616, 0x4c301c, 0x30201a, 0x4a3020][(h01b(0x1d4) * 4) | 0];
    const DOORFRAME = MAKE ? MAKE.trim : WAYIN === "timber" ? shadeHex(TIMBER, 0.8) : WAYIN === "bronze" ? 0x6a4c2c : WAYIN ? (kitWinFrame != null && skinLum(kitWinFrame) < 0.35 ? kitWinFrame : 0x2a2e33) : doorKind === "shop" ? SHOPFRAME : doorKind === "derelict" ? 0x2b2824 : shadeHex(color, 0.45);
    // a showroom's drive-in bay: the roll-up shutter wound up tight in its head
    // (0.22 m drop, leaving >=2.53 m clear drive-through height for SUVs/trucks)
    for (const bb of bays) {
      if (!bb.rollup) continue;
      const f = FACES[bb.s];
      FO.box(E, f, bb.t0 + 0.05, bb.t1 - 0.05, bb.y1 - 0.22, bb.y1, -0.34, -0.06, 0x8a93a0);
      for (let i = 0; i < 2; i++) FO.box(E, f, bb.t0 + 0.1, bb.t1 - 0.1, bb.y1 - 0.10 - i * 0.08, bb.y1 - 0.07 - i * 0.08, -0.06, -0.03, 0x6b7480);
    }
    // the engine doors: raised, their leaves up under the ceiling on their
    // tracks, the jambs, the bollards, the lamps, the lines on the apron
    // (city/firehouse.js)
    if (apparatusBays && CBZ.firehouseFront) {
      try { CBZ.firehouseFront(E, FO, FACES[doorSide], apparatusBays, { WT: WT, FH: FH, reach: opts.reach || 0, color: color }); }
      catch (err) { console.warn("[fire house front]", err); }
    }
    if (sideDoor) {
      const f = FACES[sideDoor.s];
      const pt = FO.at(f, sideDoor.t, 0, 0, 0, 0, 0);
      const ld = { x: pt[0], z: pt[2], nx: localDoor.nx, nz: localDoor.nz };
      const dr = makeDoorPanel(bgroup, ox, oz, ld, DOORW, { recess: FO.DOOR.LEAF_RECESS, y0: 0.155, y1: leafTop, glazed: true, frame: SHOPFRAME });
      if (dr) doorRecs.push(dr);
      doorFrontKit = FO.door(E, f, { t: sideDoor.t, w: DOORW, y: DOOR_SILL, top: DOORH, leafTop: leafTop, leafW: DOORW - 0.16, recess: FO.DOOR.LEAF_RECESS, depth: WT * 0.5 },
        "shop", { number: houseNo, frameCol: SHOPFRAME, stoneCol: WPAL.stone, light: false, numberOver: true });
    }
    if (backDoor) {
      // the back door: a pair of panelled leaves in old paint, their frame, sill and step
      const f = FACES[backDoor.s];
      const pt = FO.at(f, backDoor.t, 0, 0, 0, 0, 0);
      const ld = { x: pt[0], z: pt[2], nx: -localDoor.nx, nz: -localDoor.nz };
      const dr = makeDoorPanel(bgroup, ox, oz, ld, DOORW, { recess: FO.DOOR.LEAF_RECESS, y0: 0.155, y1: leafTop, double: true, home: true, paint: 0x4d5550 });
      // it swings for a body in its doorway (a house door's rule), not for
      // the man posted inside it or a passer-by in the yard
      if (dr) { dr.back = true; dr.home = true; doorRecs.push(dr); }
      FO.door(E, f, { t: backDoor.t, w: DOORW, y: DOOR_SILL, top: DOORH, leafTop: leafTop, leafW: DOORW - 0.16, recess: FO.DOOR.LEAF_RECESS, depth: WT * 0.5 },
        BACK.kind || "house", { number: null, frameCol: 0x2b2824, stoneCol: WPAL.stone, light: true, lampSide: 1, inside: !opts.house });
      backDoor.x = ld.x; backDoor.z = ld.z; backDoor.nx = ld.nx; backDoor.nz = ld.nz;
    }
    // Panel each solid stall riser directly below the real shop pane. The
    // timber / metal base and drip cap end at the piers. All four faces
    // share the shell's instanced trim, including in rotated town blocks.
    if (shopBays.length && !MAKE) {
      const f = FACES[doorSide], enamel = shadeHex(color, 0.48);
      const edge = h01b(0x721) < 0.44 ? 0xb99a66 : 0x768086;
      for (const bay of shopBays) {
        const a = bay[0] + 0.04, z = bay[1] - 0.04, y = bay[2];
        if (z - a < 0.7 || y < 0.24) continue;
        FO.box(E, f, a, z, 0.045, y - 0.085, -0.012, 0.045, enamel);
        FO.box(E, f, a, z, y - 0.085, y - 0.055, -0.012, 0.077, edge);
        FO.box(E, f, a + 0.07, z - 0.07, 0.078, y - 0.122, 0.045, 0.068, shadeHex(enamel, 1.24));
      }
    }
    for (const q of barnLeaves) {
      const f = FACES[q.s], c = MAKE ? MAKE.paint : shadeHex(color, 0.6), tr = MAKE ? MAKE.trim : shadeHex(color, 0.4), nrm = f.horiz ? [0, f.out] : [f.out, 0];
      for (const sg of [-1, 1]) {
        const a = sg < 0 ? q.t0 - q.w - 0.03 : q.t1 + 0.03, b2 = a + q.w, n = Math.max(3, Math.round(q.w / 0.2)), pw = q.w / n, y0 = 0.16, y1 = q.y1 + 0.06;
        const e0 = FO.at(f, a - 0.03, 0, 0.1, 0, 0, 0), e1 = FO.at(f, b2 + 0.03, 0, 0.14, 0, 0, 0);
        fixRecs.push([Math.min(e0[0], e1[0]), Math.max(e0[0], e1[0]), y0, y1, Math.min(e0[2], e1[2]), Math.max(e0[2], e1[2])]);      // (no house number on a leaf)
        for (let i = 0; i < n; i++) FO.box(E, f, a + i * pw + 0.005, a + (i + 1) * pw - 0.005, y0, y1, 0.02, 0.06, shadeHex(c, 0.92 + 0.16 * ((i * 3 + 1) % 4) / 3));
        for (const y of [y0 + 0.12, y1 - 0.26]) FO.box(E, f, a + 0.03, b2 - 0.03, y, y + 0.14, 0.055, 0.085, tr);
        const p = FO.at(f, a + 0.1, y0 + 0.28, 0.068, 0, 0, 0), r = FO.at(f, b2 - 0.1, y1 - 0.28, 0.068, 0, 0, 0);
        if (sg > 0) beam(p[0], p[1], p[2], r[0], r[1], r[2], 0.12, 0.028, nrm[0], nrm[1], tr); else beam(p[0], r[1], p[2], r[0], p[1], r[2], 0.12, 0.028, nrm[0], nrm[1], tr);
      }
      FO.box(E, f, q.t0 - q.w - 0.1, q.t1 + q.w + 0.1, q.y1 + 0.08, q.y1 + 0.15, 0.004, 0.09, 0x2c2c2e);            // the rail they run on
    }
    if (doorHole) {
      const f = FACES[doorSide];
      // every building has its street door; a derelict's is the old one, still
      // hung (the gang inside comes and goes through it)
      {
        const dr = makeDoorPanel(bgroup, ox, oz, localDoor, DOORW, {
          recess: FO.DOOR.LEAF_RECESS, y0: 0.155, y1: leafTop, make: MAKE,
          double: MAKE ? MAKE.kind !== "half" && MAKE.kind !== "plank" : doorKind === "lobby" || doorKind === "office" || doorKind === "house" || doorKind === "townhouse",
          glazed: doorKind === "shop" || !!WAYIN && WAYIN !== "timber", frame: DOORFRAME, slim: !!WAYIN, timber: WAYIN === "timber" ? TIMBER : null,
          // a house: a pair of panelled leaves in a front-door paint
          home: doorKind === "house" || doorKind === "townhouse",
          paint: FO.DOOR_PAINTS ? FO.DOOR_PAINTS[(h01b(0x1d4) * FO.DOOR_PAINTS.length) | 0] : null,
          weathered: doorKind === "derelict" });
        if (dr) doorRecs.push(dr);
        // (a glass door looks into the same room as the windows beside it)
        if ((cityRetail && doorKind === "shop" || WAYIN && WAYIN !== "timber") && CBZ.cityInteriorGlow) E.glow(f.horiz ? DOORT : f.out * f.halfN, (0.14 + doorTop) / 2, f.horiz ? f.out * f.halfN : DOORT, DOORW / 1.04, (doorTop - 0.14) / 1.04,
          f.horiz ? { x: 0, z: f.out } : { x: f.out, z: 0 }, { lit: !opts.vacant, warm: h01b(0x3a7) < 0.28 ? 0.8 : 0.22, clear: true, inset: 0.32, room: shopRoom(f, DOORT - DOORW / 2, DOORT + DOORW / 2, 0.14, doorTop, doorKind !== "shop") });
      }
      // how high the canopy's rods may be tied back: to the wall under the windows over the door, by a hand's breadth, never to a pane
      const rodTop = function (f) {
        let y = 99;
        for (const op of openings) if (op.s === f.s && op.y1 > doorTop + 0.6) for (const x of [DOORT - DOORW / 2 - 0.67, DOORT + DOORW / 2 + 0.67]) if (op.t0 < x + 0.1 && op.t1 > x - 0.1) y = Math.min(y, op.y0 - 0.2);
        return y;
      };
      // two troughs beside the door, clear of the front's piers and plinths and of a drive-in: how far from the door's middle, 0 for nowhere
      const troughAt = function (f) {
        const near = function (t, half, c) { return Math.abs(t - DOORT - c) < half + 0.62 || Math.abs(t - DOORT + c) < half + 0.62; };
        for (let c = DOORW / 2 + 1.5, end = Math.min((f.horiz ? w : d) / 2 - 1 - Math.abs(DOORT), DOORW / 2 + 3.4); c < end; c += 0.15) {
          if (rollers.some((r) => r.s === f.s && near((r.t0 + r.t1) / 2, (r.t1 - r.t0) / 2, c))) continue;
          if (!kitRecs.some((r) => {
            const o = f.out * (f.horiz ? r[2] : r[0]) - f.halfN, deep = (f.horiz ? r[5] : r[3]) / 2;
            return r[1] - r[4] / 2 < 1 && r[1] + r[4] / 2 > 0.15 && o + deep > 0.3 && o - deep < 0.9 && near(f.horiz ? r[0] : r[2], (f.horiz ? r[3] : r[5]) / 2, c);
          })) return c;
        }
        return 0;
      };
      doorFrontKit = FO.door(E, f, { t: DOORT, w: DOORW, y: DOOR_SILL, top: doorTop, leafTop: leafTop, leafW: DOORW - 0.16, recess: FO.DOOR.LEAF_RECESS, depth: WT * 0.5 },
        doorKind === "derelict" ? "house" : doorKind, {
          number: doorKind === "derelict" ? null : houseNo, inside: !opts.house,
          frameCol: DOORFRAME, rodTop: rodTop(f),
          numberOver: doorKind === "shop", canopyCol: kitWinFrame != null && skinLum(kitWinFrame) < 0.35 ? kitWinFrame : undefined,
          stoneCol: WPAL.stone, cheekCol: shadeHex(color, 0.92),
          light: doorKind !== "derelict" && doorKind !== "shop",
          // a grammar that built its own doorcase and stoop keeps them
          own: !!(kitDressedDef && kitDressedDef.ownDoor),
          step: !kitDoorDrawn || doorKind === "townhouse",   // a townhouse always gets its stoop
          lampSide: (h01b(0x1a3) < 0.5 ? 1 : -1),
          // (a deep portal has it on its pier, not in the shade behind that)
          numberAt: fine && fine.number ? fine.number : kitDressedDef && kitDressedDef.portal && storeys >= 2 && doorKind !== "shop" ? kitDressedDef.portal : kitNumber,
          canopy: opts.nameOver || kitDressedDef && kitDressedDef.canopy === false ? false : undefined,         // the host letters the wall over this door
          planters: (doorKind === "lobby" || doorKind === "office") && !opts.nameOver && !(kitDressedDef && (kitDressedDef.canopy === false || kitDressedDef.portal)) &&
            !(opts.reach != null && opts.reach < 1.2) && h01b(0x5e1) < 0.6 ? troughAt(f) : 0,
        });
    }
    for (const roller of rollers) {
      // the shutter: a closed curtain of slats in the reveal, its guides, a
      // hood box over it, a floodlight and two bollards on the apron
      const f = FACES[roller.s], t0 = roller.t0, t1 = roller.t1, RH = roller.y1;
      const SH = 0x8b9096, SDK = 0x6d7278;
      // a shutter in its reveal sits back in the hole; a face-fixed one on the wall
      const oS0 = roller.face ? 0.0 : -0.26, oS1 = roller.face ? 0.06 : -0.2;
      FO.box(E, f, t0, t1, 0.15, RH, oS0, oS1 - 0.02, SH);      // from the slab's top: never in its face
      const put = function (kind, t, y, n, o) { const q = FO.at(f, t, y, n, 0, 0, 0); E.fix(kind, q[0], q[1], q[2], f.horiz ? 0 : f.out, f.horiz ? f.out : 0, o); };
      put("shutter", (t0 + t1) / 2, 0.15, oS1 - 0.02, { w: t1 - t0, h: RH - 0.15, tint: SH });
      put("rollBox", (t0 + t1) / 2, RH, 0, { w: t1 - t0 + 0.4, tint: SDK });
      for (const tb of [t0 - 0.45, t1 + 0.45]) put("bollard", tb, 0, 0.34);
      put("wallpack", (t0 + t1) / 2, RH + 0.62, 0);
      if (roller.face) continue;                  // the wall behind it is the body
      const c0 = FO.at(f, (t0 + t1) / 2, RH / 2, (oS0 + oS1) / 2, t1 - t0, RH, 0.3);
      const c = { minX: ox + c0[0] - c0[3] / 2, maxX: ox + c0[0] + c0[3] / 2, minZ: oz + c0[2] - c0[5] / 2, maxZ: oz + c0[2] + c0[5] / 2, y0: 0, y1: RH, ref: null, noBreach: true };
      CBZ.colliders.push(c); cols.push(c);
    }
    // THE FIRE ESCAPE'S DOORS: a steel frame and sill in the hole, a weathered
    // leaf hung at its storey. doorY is the height it answers at (a body's
    // middle on that floor, as a street door's is): one on the landing or the
    // floor behind it opens it; the landings over and under it stand at the
    // rig's other end or two storeys off, out of its reach.
    for (const ex of exits) {
      const f = FACES[ex.s], fy = ex.k * FH, tc = (ex.t0 + ex.t1) / 2, W0 = ex.t1 - ex.t0;
      if (ex.way) {
        // the threshold, level with the floor inside; a leaf pair where it is a door
        const top = ex.k ? fy + 0.004 : 0.144, sill = FO.at(f, tc, 0, -WT / 2, W0, 0, WT + 0.02);
        lbox(sill[0], top - 0.06, sill[2], sill[3], 0.12, sill[5], 0xb8b2a6, { plat: true });
        if (!ex.leaf) continue;
        const lt = ex.h - 0.06, glass = ex.leaf === "glass";
        FO.door(E, f, { t: tc, w: W0, y: fy + (ex.k ? 0.02 : DOOR_SILL), top: fy + ex.h, leafTop: fy + lt, leafW: W0 - 0.16, recess: FO.DOOR.LEAF_RECESS, depth: WT * 0.5 },
          "house", { step: false, light: false, number: null, frameCol: ex.col != null ? ex.col : 0x2f3336, stoneCol: WPAL.stone, own: true });
        const pt = FO.at(f, tc, 0, 0, 0, 0, 0), n0 = bgroup.children.length;
        const dr = makeDoorPanel(bgroup, ox, oz, { x: pt[0], z: pt[2], nx: f.horiz ? 0 : -f.out, nz: f.horiz ? -f.out : 0 }, W0,
          { recess: FO.DOOR.LEAF_RECESS, y0: 0.155, y1: lt, double: W0 > 1.3, glazed: glass, home: !glass, paint: ex.col });
        if (fy) for (let i = n0; i < bgroup.children.length; i++) bgroup.children[i].position.y += fy;
        if (dr) { if (fy && dr.col) { dr.col.y0 += fy; dr.col.y1 += fy; } if (fy) dr.doorY = fy + 1.5; doorRecs.push(dr); }
        continue;
      }
      FO.door(E, f, { t: tc, w: W0, y: fy + 0.02, top: fy + DOORH, leafTop: fy + DOORH - 0.04, leafW: W0 - 0.16, recess: FO.DOOR.LEAF_RECESS, depth: WT * 0.5 },
        "house", { step: false, light: false, number: null, frameCol: 0x2b2824, stoneCol: WPAL.stone });
      const pt = FO.at(f, tc, 0, 0, 0, 0, 0);
      const n0 = bgroup.children.length;
      const dr = makeDoorPanel(bgroup, ox, oz, { x: pt[0], z: pt[2], nx: -f.out, nz: 0 }, W0, { recess: FO.DOOR.LEAF_RECESS, y0: 0.155, y1: DOORH - 0.06, weathered: true });
      for (let i = n0; i < bgroup.children.length; i++) bgroup.children[i].position.y += fy;
      if (dr) {
        if (dr.col) { dr.col.y0 += fy; dr.col.y1 += fy; }
        dr.doorY = fy + 1.5; dr.escape = true;
        doorRecs.push(dr);
      }
    }
    // EVERY slab above the foundation is a CARVABLE record (see
    // CBZ.cityCarveShaft): a lift chase and a stair core each open their own
    // hole, in any order, any number of times. floorSlabs = the intermediate
    // floors L=1..storeys-1; roofSlab = the roof (carved only by a stair core
    // that surfaces in a bulkhead, never by the lift, whose headhouse stands
    // on it). The foundation is ground and is never carved.
    const floorSlabs = [];
    let roofSlab = null;
    // THE ROOF is a granulated bitumen membrane (world/building_dress.js
    // roofDeckMaterial: real-scale rolls, laps, patches, ponding, parapet
    // dirt), not the old flat 0x9fa6ad slab that read near-white from above.
    const roofMat = CBZ.roofDeckMaterial ? CBZ.roofDeckMaterial() : null;
    for (let L = 1; L <= storeys; L++) {
      const isRoof = L === storeys;
      const sm = lbox(slabCx, L * FH - 0.1, slabCz, slabW, 0.2, slabD, isRoof ? 0x6f6c66 : 0xb8b5ad,
        { plat: true, los: true, cast: isRoof, mat: isRoof ? roofMat : null, skin: SLAB });
      const rec = slabRecord(sm, plats[plats.length - 1], L * FH - 0.1, isRoof);
      if (isRoof) roofSlab = rec; else floorSlabs.push(rec);
    }
    // FACADE MASSING: parapet height varies per building (0.55..1.05, was a
    // flat 0.7) and a coping lip caps it — rooflines stop reading identical.
    // PARAPET = the facade wall carried up past the roof, in the facade's own
    // colour (it was one fixed grey band on every building in the city), with
    // a metal coping that oversails both faces, and on the roof side the
    // membrane turned up the wall as base flashing with its termination bar.
    const PARC = shadeHex(shellHex, 0.94), FLASHC = 0x4d4a45, TBAR = 0x7c8084;
    // The +-z runs are FULL building width: they used to span only the slab,
    // which left a WT x WT notch out of the parapet at all four corners.
    if (!(fine && fine.roofed)) {
      lbox(0, rTop + pp / 2, d / 2 - WT / 2, w, pp, WT, PARC, { los: true, skin: wallOpt.skin });
      lbox(w / 2 - WT / 2, rTop + pp / 2, slabCz, WT, pp, slabD, PARC, { los: true, skin: wallOpt.skin });
      lbox(0, rTop + pp / 2, -d / 2 + WT / 2, w, pp, WT, PARC, { los: true, skin: wallOpt.skin });
      lbox(-w / 2 + WT / 2, rTop + pp / 2, slabCz, WT, pp, slabD, PARC, { los: true, skin: wallOpt.skin });
    }
    // a house that wears its own grammar has its own foot, corners and eaves (and, pitched, no parapet to cope or flash)
    const HOMELY = !!(dressedId && (HOUSE_STYLES[dressedId] || (TOWNHOUSE_STYLES[dressedId] && storeys <= 4)));
    const PITCHED = fine ? !!fine.roofed : HOMELY && roofCrowned && !openRoof && !/^(adobe|desertmod|techhouse|terracevilla)$/.test(dressedId);
    if (!PITCHED) {
    // (opts.ownFace: the caller lays its own walls, corners, plinth and cornice over the shell: city/mansions.js)
    const LIP = opts.ownFace ? 0.02 : 0.16;
    dbox(0, rTop + pp + 0.05, d / 2 - WT / 2, w + LIP, 0.1, WT + LIP, TRIM);
    dbox(w / 2 - WT / 2, rTop + pp + 0.05, slabCz, WT + LIP, 0.1, slabD + LIP - 0.06, TRIM);
    dbox(0, rTop + pp + 0.05, -d / 2 + WT / 2, w + LIP, 0.1, WT + LIP, TRIM);
    dbox(-w / 2 + WT / 2, rTop + pp + 0.05, slabCz, WT + LIP, 0.1, slabD + LIP - 0.06, TRIM);
    }
    // base flashing + termination bar on the four inner faces that meet the membrane
    if (!PITCHED) {
      const FH_UP = 0.3, T = 0.025;
      const iz = d / 2 - WT - T / 2, ix = w / 2 - WT - T / 2;
      for (const e of [1, -1]) {
        dbox(slabCx, rTop + FH_UP / 2, e * iz, slabW, FH_UP, T, FLASHC);
        dbox(slabCx, rTop + FH_UP + 0.02, e * (iz - 0.012), slabW, 0.04, 0.02, TBAR);
        dbox(e * ix, rTop + FH_UP / 2, slabCz, T, FH_UP, slabD, FLASHC);
        dbox(e * (ix - 0.012), rTop + FH_UP + 0.02, slabCz, 0.02, 0.04, slabD, TBAR);
      }
    }

    if (late()) { yield; pace(true); }
    // ---- FACADE MASSING (all flat opaque deco boxes; merged by flushDeco) --
    // OWNER (screenshot): a glass curtain-wall TOWER must read as CLEAN GLASS —
    // not a building wrapped in a thick cage. The old per-floor cornice beams
    // (a heavy lip spanning the WHOLE facade at every storey line on all four
    // faces) + the chunky 0.5×0.5 full-height corner PILASTERS formed exactly
    // that cage ("a frame around the building — delete those"). On a modern
    // glass shell the floor slabs are hidden behind spandrel glass and the
    // mullions are minimal (research: clean all-glass facades hide/minimize
    // framing), so the cage is pure wasted geometry. We DROP both on glass/
    // office facades; a genuine masonry (residential/brick) facade — which the
    // city normalizes away today but the code path is kept — still earns its
    // street-reading cornice + pilasters. Window panes (cityGlass) are untouched
    // and collision/LOS (solid()/los boxes) are unaffected (these were deco-only
    // dbox→flushDeco merged meshes), so this is draw-call NEUTRAL or BETTER.
    // MASONRY earns its street-reading trim. When buildings_civic.js is loaded
    // the RICH dressing (string courses, quoins, water table, corbelled cornice,
    // parapet piers, weathering) replaces this legacy per-floor cornice lip
    // wholesale — running both would double every floor line.
    const masonryTrim = MASONRY && !CBZ.bldMasonryDress;
    if (masonryTrim) {
      // cornice lip at every floor line so masonry storeys read from the street
      for (let L = 1; L < storeys; L++) {
        const cy = L * FH;
        dbox(0, cy, -d / 2 - 0.02, w + 0.2, 0.13, 0.12, TRIM);
        dbox(0, cy, d / 2 + 0.02, w + 0.2, 0.13, 0.12, TRIM);
        dbox(-w / 2 - 0.02, cy, 0, 0.12, 0.13, d + 0.2, TRIM);
        dbox(w / 2 + 0.02, cy, 0, 0.12, 0.13, d + 0.2, TRIM);
      }
    }
    // darker ground-floor PLINTH band (skips the door face — the entrance /
    // storefront dressing owns that — and garage-deck buildings, whose whole
    // ground floor is drive-in bays). Sits below the lowest window band. This
    // is a GROUND grounding band only (not part of the per-floor cage), so it
    // stays on every facade so a tower meets the street instead of floating.
    // (MASONRY skips this band: its base is a real grade plinth + water table +
    // the textured veneer, all emitted by bldMasonryDress/veneerBand, and a flat
    // painted plinth on top of them would just z-fight the brick.)
    if (!opts.garageGround && !HOMELY && !fine && !opts.ownFace && !(MASONRY && CBZ.bldMasonryDress)) {
      for (const f of FACES) {
        if (f.s === doorSide) continue;
        if (rollers.some(function (ro) { return ro.s === f.s; })) continue;
        let top = 0.66;
        for (const op of openings) if (op.s === f.s && op.k === 0) top = Math.min(top, op.y0 - 0.12);
        if (top < 0.2) continue;
        // from the wall face out (never sunk into it), closed at the corners (its ends in the next one's own face, not 5 cm out, where
        // half the grammars have their skin: the two in one plane threw that skin off the wall), and
        // open round a back door: nobody steps over a plinth to get out
        if (backDoor && backDoor.s === f.s) {
          FO.box({ dbox: dbox }, f, -f.span / 2 - 0.07, backDoor.t - DOORW / 2, 0, top, 0, 0.07, BASE);
          FO.box({ dbox: dbox }, f, backDoor.t + DOORW / 2, f.span / 2 + 0.07, 0, top, 0, 0.07, BASE);
        } else FO.box({ dbox: dbox }, f, -f.span / 2 - 0.07, f.span / 2 + 0.07, 0, top, 0, 0.07, BASE);
      }
    }
    if (masonryTrim) {
      // corner PILASTERS tying the floors to the parapet line (masonry only)
      for (const sxp of [-1, 1]) for (const szp of [-1, 1])
        dbox(sxp * (w / 2 - 0.02), (rTop + pp) / 2, szp * (d / 2 - 0.02), 0.5, rTop + pp, 0.5, PIL);
    } else if (OWNFRONT) {
      // a town front turns its own corners
    }
    // (A bare shell's walls meet at the corner. A dark hairline post stood there, ground to parapet, and read as a slit in the wall.)

    if (late()) { yield; pace(true); }
    // ===== TRIPARTITE MASSING + ROOFLINE GRAMMAR (reference SkyscraperGenerator)
    // Adoption A (CBZ.CONFIG.BUILDING_MASSING_V2, default ON): give city/town
    // towers a base / shaft / crown reading. EVERYTHING here is merged DECO (dbox
    // → flushDeco) or a rotated flat-Lambert mesh that core/batch.js folds at load,
    // and it sits at floor lines or ABOVE the roof — no new ground colliders, so
    // doors / interiors / stairs / the elevator shaft / roofloot / helipad are all
    // untouched. Deterministic per lot via CBZ.hash01(ox,oz,salt) — never rng(),
    // never a shared-stream draw. Skips the bespoke flagship (garageGround).
    let crownRect = null;   // building-local footprint of the setback crown (roof plant keeps off it)
    if ((CBZ.CONFIG ? CBZ.CONFIG.BUILDING_MASSING_V2 !== false : true) && !opts.garageGround && !fine && !opts.ownFace) {
      const h01 = (salt) => CBZ.hash01 ? CBZ.hash01(HX, HZ, salt) : 0.4;
      // a projecting horizontal belt wrapping a centred rectangle at world height y.
      const beltAt = (cx0, cz0, bw, bd, y, proj, th, c) => {
        const bhw = bw / 2, bhd = bd / 2;
        dbox(cx0, y, cz0 - bhd - proj / 2, bw + 2 * proj, th, proj, c);   // -z
        dbox(cx0, y, cz0 + bhd + proj / 2, bw + 2 * proj, th, proj, c);   // +z
        dbox(cx0 - bhw - proj / 2, y, cz0, proj, th, bd + 2 * proj, c);   // -x
        dbox(cx0 + bhw + proj / 2, y, cz0, proj, th, bd + 2 * proj, c);   // +x
      };
      const belt = (y, proj, th, c) => beltAt(0, 0, w, d, y, proj, th, c);
      // (A front out of the facade kit has its own courses and its own cornice: these are the bare shell's. Both together were a
      //  dark belt across a gothic hall's window heads and a second cornice through every deco pier.)
      // ---- BASE: a two-step belt cornice capping the podium (storeys >= 3) ----
      if (storeys >= 3 && !OWNFRONT && !dressedKit) {
        const baseFloors = storeys >= 8 ? 2 : 1;
        const by = baseFloors * FH;
        belt(by - 0.03, 0.16, 0.30, BASE);        // deep lower course
        belt(by + 0.15, 0.10, 0.12, TRIM);        // upper lip
      }
      // ---- SHAFT: projecting string courses every N floors (storeys >= 4) ----
      if (storeys >= 4 && !dressedKit) {
        const every = 3 + ((h01(0x57c) * 3) | 0);           // 3..5 floors apart
        const startF = storeys >= 8 ? 2 : 1;
        for (let L = startF + every; L < storeys; L += every) belt(L * FH - 0.02, 0.09, 0.16, TRIM);
      }
      // ---- MAIN ROOFLINE: a two-step projecting cornice under the parapet ----
      if (storeys >= 2 && !OWNFRONT && !dressedKit) {
        belt(rTop - 0.06, 0.14, 0.22, TRIM);
        belt(rTop + 0.12, 0.22, 0.14, shadeHex(color, 0.80));
      }
      // (CORNER PINNACLES deleted 2026-09-27: four stubby trim cubes stood on
      // the parapet corners of every 3+ storey office and apartment block. No
      // real curtain-wall or walk-up roofline carries finials; they read as
      // placeholder blocks from every window above them. A facade that really
      // has pinnacles, merlons or cresting draws its own via the facade kit.)
      // ===== SETBACK CROWN (storeys >= 6): an inset capping volume with 45°
      // chamfered corners + a stepped spire — the tripartite silhouette. DECO
      // ONLY (cast shadow, no collider), seated ON the roof slab and inset from
      // it, so a walkable terrace remains around it (roofloot / helipad / snipers
      // keep working) and no interior floor is touched.
      // Skipped outright when a facade crowns the roof — this volume plus its
      // spire is exactly what was growing through the domes and mansards.
      if (storeys >= 6 && !facadeTakesRoof && !openRoof) {
        // CENTRE THE CROWN ON THE ROOF SLAB (slabCx/slabCz/slabW/slabD — the solid
        // walkable roof, which already excludes the -x stairwell strip) and rise
        // from rTop, so the crown base sits ON the roof (never floating above the
        // parapet, never overhanging the open stairwell) and a terrace remains.
        // (never closer than 3.8 m to the slab edge: a lift's roof cab is 2.2 m
        //  deep off its wall and its riders step out onto 1.4 m in front of it)
        const inset = Math.max(3.8, Math.min(slabW, slabD) * (0.18 + h01(0x9a1) * 0.08));   // 18..26%
        const cw = slabW - 2 * inset, cdp = slabD - 2 * inset;
        if (cw > 3 && cdp > 3) {
          const crownH = FH * (1.4 + h01(0x9a2) * 1.6);              // ~1.4..3 floors
          const cy0 = rTop;                                          // base on the roof surface
          const cx0 = slabCx, cz0 = slabCz;                          // roof-slab centre
          const chw = cw / 2, chd = cdp / 2, cyc = cy0 + crownH / 2;
          const cCol = shadeHex(color, 1.04);                        // crown a touch brighter
          const crownMat = CBZ.cmat ? CBZ.cmat(gradeHex(cCol)) : mat(gradeHex(cCol));
          dbox(cx0, cyc, cz0 - chd, cw, crownH, WT, cCol);          // four crown walls
          dbox(cx0, cyc, cz0 + chd, cw, crownH, WT, cCol);
          dbox(cx0 - chw, cyc, cz0, WT, crownH, cdp, cCol);
          dbox(cx0 + chw, cyc, cz0, WT, crownH, cdp, cCol);
          dbox(cx0, cy0 + crownH - 0.12, cz0, cw, 0.24, cdp, cCol);  // solid top (not hollow from distance)
          // 45° CHAMFERED CORNERS aimed outward: a rotated flat panel bridging each
          // corner (dbox is axis-aligned, so build these as rotated meshes; opaque
          // Lambert, no userData → core/batch.js bakes the rotation in at load).
          const chamW = Math.min(cw, cdp) * 0.30;
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            const m = new THREE.Mesh(new THREE.BoxGeometry(chamW, crownH, WT), crownMat);
            m.position.set(cx0 + sx * chw, cyc, cz0 + sz * chd);
            m.rotation.y = Math.atan2(sx, sz);                       // face the outward diagonal
            m.castShadow = true; m.receiveShadow = true;
            bgroup.add(m);
          }
          const ctop = cy0 + crownH;
          beltAt(cx0, cz0, cw, cdp, ctop + 0.10, 0.20, 0.16, TRIM);  // crown cornice
          beltAt(cx0, cz0, cw, cdp, ctop + 0.36, 0.05, 0.5, cCol);   // crown parapet
          // THIS IS THE MECHANICAL PENTHOUSE, so it breathes like one: a band
          // of louvred intake/exhaust grilles across each long wall (dark
          // plenum behind, blades proud of it) instead of the old stepped
          // ziggurat of trim cubes on its lid. The lid carries one guyed
          // antenna mast on a base plate, off-centre like a real rooftop mast.
          {
            const LV = 0x3a3f45, BL = shadeHex(cCol, 0.82);
            const lh = Math.min(1.6, crownH * 0.45), ly = cy0 + crownH * 0.55;
            const lw = Math.min(cw, cdp) * 0.5;
            const nb = Math.max(4, Math.round(lh / 0.16));
            for (const s of [-1, 1]) {
              dbox(cx0, ly, cz0 + s * (chd + WT / 2 + 0.01), lw, lh, 0.02, LV);
              dbox(cx0 + s * (chw + WT / 2 + 0.01), ly, cz0, 0.02, lh, lw, LV);
              for (let k = 0; k < nb; k++) {
                const by = ly - lh / 2 + (k + 0.5) * (lh / nb);
                dbox(cx0, by, cz0 + s * (chd + WT / 2 + 0.05), lw, 0.035, 0.07, BL);
                dbox(cx0 + s * (chw + WT / 2 + 0.05), by, cz0, 0.07, 0.035, lw, BL);
              }
            }
            const mx = cx0 + cw * 0.22, mz = cz0 - cdp * 0.18, mH = 3.2 + h01(0x9a3) * 2.4;
            dbox(mx, ctop + 0.03, mz, 0.6, 0.06, 0.6, MULL);          // base plate
            dbox(mx, ctop + mH / 2, mz, 0.09, mH, 0.09, MULL);        // mast
            dbox(mx, ctop + mH * 0.7, mz, 0.9, 0.03, 0.03, MULL);     // dipole arms
            dbox(mx, ctop + mH * 0.85, mz, 0.6, 0.03, 0.03, MULL);
          }
          crownRect = { x0: cx0 - chw, x1: cx0 + chw, z0: cz0 - chd, z1: cz0 + chd };
          // the mechanical penthouse is a solid volume (it was deco: a body on
          // the roof walked through its louvres and stood inside it)
          {
            const c = { minX: ox + cx0 - chw - WT / 2, maxX: ox + cx0 + chw + WT / 2, minZ: oz + cz0 - chd - WT / 2, maxZ: oz + cz0 + chd + WT / 2,
              y0: cy0, y1: cy0 + crownH + 0.6, ref: null, noBreach: true, crown: true };
            CBZ.colliders.push(c); cols.push(c);
          }
        }
      }
    }
    // ============================================================
    //  MASONRY / CIVIC / ROOF-CLUTTER DRESSING (buildings_civic.js)
    // ============================================================
    // Everything below is emitted BEFORE flushDeco so it folds into this
    // building's merged trim buckets (and then into core/batch.js's city-wide
    // merge). The helper module owns the vocabulary; this block owns the
    // plumbing — a small ctx of closures + the building's real dimensions, so
    // buildings_civic.js never touches the scene graph, colliders or rng.
    if (late()) { yield; pace(true); }
    // ---- 6. THE FACADE'S BOXES: out of the openings, then drawn ----------------
    // (in emission order AFTER the shell's own massing, so where a grammar and
    // the shell lay a face in one plane the grammar's wins: the resolver at the
    // flush pulls the shell's back behind it)
    {
      const holes = openings.map(function (op) { return { s: op.s, t0: op.t0, t1: op.t1, y0: op.y0, y1: op.y1, forced: !!op.forced, reach: op.reach || 0 }; });
      if (doorHole) holes.push({ s: doorSide, t0: doorHole.t0, t1: doorHole.t1, y0: 0, y1: doorTop });
      for (const ro of rollers) if (!ro.face) holes.push({ s: ro.s, t0: ro.t0, t1: ro.t1, y0: 0, y1: ro.y1 });
      // (the fire escape's doors are walked through: a grammar's sill or band across one goes)
      for (const ex of exits) holes.push({ s: ex.s, t0: ex.t0, t1: ex.t1, y0: ex.k * FH - 0.05, y1: ex.k * FH + (ex.h || DOORH), reach: ex.way ? 0 : 0.4 });
      // THE DRIVE-IN BAYS ARE HOLES TOO. They were never in this list, so a
      // grammar's ground storey (brick's dark storefront "glass", its water
      // table and spandrel panels; stone's plinth ring and sills) was laid
      // straight across every bay of the flagship's parking deck: a dark slab
      // over the opening and a ledge across the floor you drive in on, at the
      // Executive's own door. A car passes through, so anything standing
      // proud in front of a bay goes too (reach).
      for (const bb of bays) holes.push({ s: bb.s, t0: bb.t0, t1: bb.t1, y0: -1, y1: bb.y1, reach: 1.2 });
      // the back door is walked through: a water table or plinth the grammar
      // ran across it goes as well (reach)
      if (backDoor) holes.push({ s: backDoor.s, t0: backDoor.t - DOORW / 2, t1: backDoor.t + DOORW / 2, y0: -1, y1: DOORH, reach: 1.2 });
      for (const f of kitLate) f(holes);
      kitLate.length = 0;                          // (each holds the whole of the grammar's drawing board)
      if (kitRecs.length) yield* paced(FO.cutRecsSteps(kitRecs, holes, { w: w, d: d, wt: WT, isGlass: kitIsGlass }, late), pace);
      /* A HOUSE'S PAINTED PANES. What stands proud of the wall (a bay, a turret, a
         dormer, a gable's attic window) is a box in the glass colour with nothing
         behind it: two black windows on the front of a lit house. Each gets the
         painted room every other window has, on its outer face, and goes with the
         household (city/household.js). Houses only: a tower's crown has thousands; and
         not the villa's tower (an open arcade) nor the Greek gable's loft light. */
      if (CBZ.cityInteriorGlow && kitGlass && storeys <= 4 && dressedId && dressedId !== "romanvilla" && dressedId !== "greekrev" && (HOUSE_STYLES[dressedId] || TOWNHOUSE_STYLES[dressedId])) for (const r of kitRecs) {
        const alongX = r[3] > r[5], span = alongX ? r[3] : r[5], thin = alongX ? r[5] : r[3];
        if (!kitGlass.has(r[6] >>> 0) || thin > 0.14 || span < 0.3 || r[4] < 0.5) continue;
        const c = alongX ? r[2] : r[0];
        for (const s of Math.abs(c) > 0.3 ? [Math.sign(c)] : [-1, 1])                         // (a pane faces away from the middle of the house: tools/painted-pane-check.mjs)
          CBZ.cityInteriorGlow(bgroup, ox + r[0] + (alongX ? 0 : s * thin / 2), r[1], oz + r[2] + (alongX ? s * thin / 2 : 0), span / 1.04, r[4] / 1.04, alongX ? { x: 0, z: s } : { x: s, z: 0 }, { lit: false, warm: 0.8, inset: -0.01, keep: true });
      }
      for (const r of kitRecs) dbox(r[0], r[1], r[2], r[3], r[4], r[5], r[6]);
      kitRecs.length = 0;
      if (fine) fine.finish(openings, { front: doorHole ? { s: doorSide, t0: doorHole.t0, t1: doorHole.t1, y1: doorTop } : null, back: backDoor ? { s: backDoor.s, t0: backDoor.t - DOORW / 2, t1: backDoor.t + DOORW / 2, y1: DOORH } : null });
      if (kitTint) {
        const leafHex = kitTint[0], railHex = kitTint[1];
        for (let i = 0; i < doorRecs.length; i++) {
          const r = doorRecs[i];
          if (r.back) continue;                   // a back door keeps its own old paint
          for (const lf of [r.leaf, r.leaf2]) if (lf && leafHex != null && !r.painted) {
            if (!lf.userData.tinted) { lf.material = lf.material.clone(); lf.userData.tinted = true; }
            lf.material.color.setHex(leafHex);
          }
          for (const rl of [r.rails, r.rails2]) if (rl && railHex != null && !r.painted) {
            if (!rl.userData.tinted) { rl.material = rl.material.clone(); rl.userData.tinted = true; }
            rl.material.color.setHex(railHex);
          }
        }
      }
    }
    if (late()) { yield; pace(true); }
    yield* flushDeco(structBoxes.concat(veneerRecs, roundRecs, trimLocal, shellRecs));
    if (late()) { yield; pace(true); }
    flushBeams();

    // PER-FLOOR ARRIVAL HEIGHTS (ground..roof) for the elevator agent's multi-
    // stop logic (elevators.js consumes b.floorTops). Each entry is the exact
    // slab-TOP a rider stands on at that floor: the foundation floor's walkable
    // top is 0.14 (lbox(0,-0.21,...,0.7,...) → top -0.21+0.35=0.14), and every
    // upper floor L=1..storeys is the slab at lbox(...,L*FH-0.1,...,0.2,...) →
    // top L*FH. floorTops[0]=ground, floorTops[storeys]=roof. Real slab math.
    const floorTops = [0.14];
    for (let L = 1; L <= storeys; L++) floorTops.push(L * FH);

    const built = { group: bgroup, ox, oz, w, d, h: storeys * FH, storeys, facade: FACADE,
      party: PARTY ? opts.party.slice() : null,      // the faces shared with a neighbour (cityBuildings)
      // the paint ON SCREEN (gradeHex of the swatch): every breaker, cityIsShellMat,
      // and the debris read this, so they match the shell wall material (skin.hex
      // lives on skin.hex and is forwarded to metro.js BUILT HLOD separately).
      wallColor: gradeHex(color), masonry: MASONRY ? (MPAL ? MPAL.id : true) : null,
      isHouse: !!(opts.house || (dressedId && HOUSE_STYLES[dressedId])),
      roofKind: dressedId && (opts.house || HOUSE_STYLES[dressedId]) && CBZ.cityHouse ? CBZ.cityHouse.roofOf(dressedId, ox, oz) : (dressedId === "victorian" ? "mansard" : "flat"),
      skin,                                          // the visible wall skin per face (CBZ.citySkin)   // the FINAL wall colour/colourway (masonry overrides the caller's), so exterior dressers match the shell
      boarded: !!opts.boarded, office: !!opts.office, parapetH: pp, roofCrown: crownRect, roofCrowned, openRoof, crownBoxes: crownBoxesOut, colliders: cols, platforms: plats, windows, painted, losMeshes, doors: doorRecs,
      // interiors furnish through this: their swatches are their own (o.raw), not the shell's grade
      lbox: function (lx, ly, lz, bw, bh, bd, col, o) { return lbox(lx, ly, lz, bw, bh, bd, col, Object.assign({ raw: true, within: true }, o || {})); }, FH,
      civicOrder: civicOrderRec,                    // bldCivicOrder's built front (building-local), or null
      // a fire house's engine doors on the door face ({t, t0, t1, h, w}, t along the face): its bays line up on them
      apparatus: apparatusBays ? { side: doorSide, bays: apparatusBays } : null,
      clearFloorPoint, wt: WT,                      // wt: exact wall thickness, so elevators.js seats rigs flush to the real facade
      localDoor,                                    // building-local doorway + INWARD normal (interior programs orient rooms off the way you arrive)
      floorSlabs,                                   // intermediate floor slabs, each a carvable list of pieces (CBZ.cityCarveShaft)
      roofSlab,                                     // the roof slab, same record (carved only for a stair bulkhead)
      floorTops,                                    // per-floor arrival Y (ground..roof) — elevators.js multi-stop contract
      shaftRects,                                   // reserved shaft footprints (building-local), so clearFloorPoint keeps later furniture/props out of the chase
      keepRects,                                    // reserved walk-through floor (the stair core's landing mouth)
      stairPlan: null,                              // where this shell's stair core goes (cityStairPlan), built lazily by elevators.js
      dress: DRESS || (DRESS === false ? false : null),   // the facade-kit spec this shell was built with (false = opted out); structural.js asks facadePick with it
      dressStyle: dressedId,                         // the grammar actually worn (null = bare shell)
      kitSign: kitSign,                              // the grammar's sign panel {s, y, h, w, proj} (building-local)
      fePlan: fePlan,                                // the fire escape this shell was built for (its face, landings, doors), or null
      ways: exits.filter((e) => e.way),
      kitFlankSigns: kitFlankSigns,                  // [{s, y, h, w, proj}] name bands on side walls (building-local), or null
      openFront: !!opts.showroom,                    // (its cars stand behind clear glass from any distance: no painted room in it, city/interiorlight.js)
      shopBays: shopBays.length ? shopBays : null,   // a shop front's glazed bays on the door face, [t0, t1, y0, y1] in the face's tangent
      // all the glass there is beside the street door, the same way, from left to right (signAwning hangs an awning over each)
      frontGlass: openings.filter(function (op) { return op.s === doorSide && op.k === 0 && op.y0 < 1.9 && op.y1 > 1.6; }).map(function (op) { return [op.t0, op.t1, op.y0, op.y1]; }).sort(function (a, b) { return a[0] - b[0]; }),
      rollBay: (function (r) { return r ? { s: r.s, t0: r.t0, t1: r.t1, y1: r.y1 } : null; })(bays.find(function (q) { return q.rollup; })),   // a drive-in bay's opening: whoever pulls its shutter down (city/modshop.js)
      // the back door (opts.backDoor), building-local on the back wall's outer
      // face + its INWARD normal (like localDoor), its face and t; or null
      backDoor: backDoor && backDoor.x != null ? { x: backDoor.x, z: backDoor.z, nx: backDoor.nx, nz: backDoor.nz, s: backDoor.s, t: backDoor.t, room: BACK.room || null } : null,
      // THE SKIN (city/facade_openings.js): every opening cut in this shell,
      // the street door's kind and kit, the house number, and the window
      // pattern the distance proxy paints (core/farcull.js)
      openings: openings, holes: allHoles, bays: bays, doorKind: doorKind, doorKit: doorFrontKit, houseNumber: doorKind === "derelict" ? null : houseNo,
      facadePattern: Object.assign(FO.pattern(w, d, FH, storeys, openings), { tint: tintIdx }),
      // the shell's own surfaces (structure + the window and door modules),
      // building-local [x0,x1,y0,y1,z0,z1]: planes a later dresser must not
      // share. Only a caller that dresses the shell afterwards asks for them
      // (opts.keepPlanes: govcomplex.js's houseDress); see the release below.
      fixedPlanes: opts.keepPlanes ? structBoxes.concat(veneerRecs, roundRecs, trimLocal, decoFixed) : null,
      reach: opts.reach != null ? opts.reach : null, // parcel depth past the wall (the footway starts there)
      roofCx: ox + slabCx, roofCz: oz + slabCz, slabW, slabD };   // world centre + size of the solid roof slab (clear of the -x stairwell)
    // A swinging entrance only speaks when this player caused its cycle or is
    // physically inside THIS shell. Keep the ownership link on the mechanism,
    // not on a global "indoors" flag that could bless a different building.
    for (const dr of doorRecs) dr.building = built;
    // THE STAIR CORE IS RESERVED NOW, built later. Every multi-storey shell
    // gets a switchback core (elevators.js CBZ.cityStairCore builds it the
    // first time somebody walks up to the building). Its footprint and the
    // landing in front of its door are reserved HERE, before any furnisher,
    // the lift's lobby pick or the roof dresser runs, so all of them already
    // keep out of it. (The parking-deck flagship has its own lift + exec core.)
    if (storeys >= 2 && opts.stairs !== false && !opts.garageGround) {
      // (with a fire escape: the back corner away from where its bridge comes
      // over the parapet, city/elevators.js feTop, so the stair's hut on the
      // roof is not where the escape lands)
      let stairSide;
      if (fePlan) {
        const bz = fePlan.zc + (((storeys - 1) % 2 === 0) ? 1 : -1) * (fePlan.hr + 0.6);
        stairSide = Math.abs(localDoor.nx) > 0.5 ? -(bz >= 0 ? 1 : -1) * Math.sign(localDoor.nx) : fePlan.m * Math.sign(localDoor.nz);
      }
      const plan = CBZ.cityStairPlan(built, stairSide);
      if (plan) {
        built.stairPlan = plan;
        shaftRects.push(plan.rect);
        keepRects.push(plan.mouth);
      }
    }
    // THE SHELL A WALL BELONGS TO, reachable from any collider in one hop
    // (collider.ref.parent.userData.bld). carveHole needs it to answer "what
    // STOREY is this 0.55 m spandrel a course of" — see A CURTAIN WALL IS AN
    // ASSEMBLY, NOT A BOX. Nothing else may treat this as an ownership edge;
    // it is a read-only back-pointer to a record this function already made.
    bgroup.userData.bld = built;
    // ---- THE SHELL REGISTRY (read by city/metro.js BUILT: every shell's far
    //      copy in the metro HLOD, and when the shell itself is in the scene) ----
    // WHAT BUILDINGS EXIST had only ever been answerable through `arena.lots`,
    // and a lot is an ECONOMY record — Zillow, shops, jobs, map POIs. Four
    // builders raise real shells and sell nothing, so they wrote no lot:
    // govcomplex.js's nine complexes, island_military.js, island_airport.js's
    // terminal and biome_forest.js's cabins. They therefore had NO distance
    // LOD box at all, and past the cull radius their walls were culled while
    // their pooled panes, interior mullion strips and brick veneer — which
    // live in sector pools on the CITY ROOT, not inside the shell — kept
    // drawing: the see-through frame city on empty ground.
    // Every shell in the game is minted by this one function, so this is the
    // only place that can answer the question without anybody opting in.
    // It hangs off the ROOT ON PURPOSE: a rebuilt world gets a new root and
    // therefore a fresh list by construction, where a module-level array would
    // hand the next world the previous one's coordinates — which is the actual
    // ghost city this registry exists to prevent.
    if (root && root.userData) (root.userData.shells || (root.userData.shells = [])).push(built);
    /* THE PLANE LISTS GO WITH THE BUILD. `built.lbox` keeps this whole
       function's scope alive for the life of the shell, so every list in it
       stayed: one small [x0,x1,y0,y1,z0,z1] array per structural box, trim
       module, veneer tile and deco box, ~200k arrays citywide, the largest
       live V8 sites of the phone boot (trim 11 MB, flushDeco 9 MB, a share of
       lbox's 21 MB). Their one reader, flushDeco, ran above; fixedPlanes
       holds its own copy when it was asked for. */
    if (numWant.length) hangNumbers();
    if (opts.watched && CBZ.cctvSeats) built.camSeats = CBZ.cctvSeats({ lists: [structBoxes, veneerRecs, roundRecs, trimLocal, decoFixed, fixRecs], w: w, d: d, top: storeys * FH + pp, shared: opts.party, door: doorSide, fascia: !!opts.nameOver && !kitSign });
    if (CBZ.wallFix && CBZ.wallFix.clearOf) CBZ.wallFix.clearOf(bgroup, [structBoxes, veneerRecs, roundRecs, trimLocal, decoFixed, shellRecs], ox, oz);
    { // a house with land round it: how it stands, for who lays that land (city/house_yard.js), as far up as a garage goes
      const land = CBZ.houseLot && CBZ.houseLot.plannedAt && CBZ.houseLot.plannedAt(ox, oz);
      if (land) { const L = []; for (const l of [structBoxes, veneerRecs, roundRecs, trimLocal, decoFixed, shellRecs]) for (const q of l) if (q[2] < 4 && q[3] > -0.5) L.push(q[0], q[1], q[2], q[3], q[4], q[5]); land.stands = new Float32Array(L); }
      // (Frontier hangs a roof's drain on a shop's blank side when the street is dressed, frontier/street.js: the trim up there it must keep out of the plane of)
      else if (CBZ.frontier) { const L = [], y = storeys * FH - 1.6; for (const l of [veneerRecs, roundRecs, trimLocal, decoFixed, shellRecs]) for (const q of l) if (q[3] > y && (q[0] < -w / 2 - 0.02 || q[1] > w / 2 + 0.02 || q[4] < -d / 2 - 0.02 || q[5] > d / 2 + 0.02)) L.push(q[0] + ox, q[1] + ox, q[2], q[3], q[4] + oz, q[5] + oz); built.brow = new Float32Array(L); }
    }
    structBoxes.length = 0; veneerRecs.length = 0; roundRecs.length = 0; trimLocal.length = 0; decoFixed.length = 0; fixRecs.length = 0; shellRecs.length = 0; veneerQueue.length = 0; winRecs.clear();
    return built;
  }
  // The connected island district reuses the exact same enterable shell and
  // stair rig, so every added tower behaves like the original city buildings.
  CBZ.cityMakeBuilding = makeBuilding;
  /* THE AIR BEFORE A WALL, for makeBuilding's opts.wallAir: metres from face s of a shell (x, z, w, d) to the next one on `list` (lots:
     cx, cz, w, d; `_foot` [x, z, w, d] once it is known what stands there, till then the parcel less a metre). */
  CBZ.cityWallAir = function (list, self, x, z, w, d) {
    const A = CBZ.city && CBZ.city.arena, all = A && A.lots && A.lots !== list ? A.lots : null;      // (and whatever else stands there by the time it is asked)
    return function (s) {
      const hz = s < 2, out = s === 0 || s === 2 ? -1 : 1; let best = 1e9;
      for (let i = 0, n = list.length; i < n + (all ? all.length : 0); i++) {
        const l = i < n ? list[i] : all[i - n]; if (!l || l === self || l.kind === "park" || l.cx == null) continue;
        const q = l._foot || (i < n ? [l.cx, l.cz, l.w - 1, l.d - 1] : [l.cx, l.cz, l.w, l.d]);
        if (Math.abs(q[0] - x) < 1 && Math.abs(q[1] - z) < 1) continue;                    // (itself)
        const side = hz ? Math.abs(q[0] - x) - (q[2] + w) / 2 : Math.abs(q[1] - z) - (q[3] + d) / 2; if (side > -0.2) continue;
        const gap = hz ? out * (q[1] - z) - (q[3] + d) / 2 : out * (q[0] - x) - (q[2] + w) / 2;
        if (gap > -1 && gap < best) best = gap;
      }
      return Math.max(0, best);
    };
  };
  // The ONE shared translucent glass material (windows/shards/awnings pool).
  // Exported so interior builders outside this file (city/exec_office.js's
  // meeting-room front) share the same cached material instance instead of
  // minting a lookalike — one material, one batch bucket, zero extra state.
  CBZ.cityGlassMat = glassMat;

  // ---- THE SLAB CARVE ----------------------------------------------------
  // A floor slab is a LIST OF PIECES ({mesh, plat}), not one box. Every hole
  // cut through it (a lift chase, a stair core) splits EVERY piece it touches
  // into up to four rim pieces, so any number of holes land in any order.
  //
  // WHY (measured, stairs wave 2026-09-28): the old carve marked a slab
  // `carved` after its first hole and skipped it forever after. Every
  // building whose lift carved first kept its WHOLE slab over the stairwell
  // the stair core carved later: the floor platform stayed across the flight
  // (descending walked out onto it and never went down; climbing put the head
  // through it). The lead measured it in the live city: route(2,0) from 6.4 m
  // ended at 6.4 m. elevators.js called the skip "harmless". It was the bug.
  //
  // A carve that happens AFTER core/batch.js merged the shell (a stair core
  // built the first time you walk up) must also take the slab out of the
  // merged buffer: CBZ.batchWallHide zeroes its vertex slice (the same seam
  // cityFracture punches walls with); unmerged pieces are simply detached.
  function slabRecord(mesh, plat, y, isRoof) {
    return { y: y, roof: !!isRoof, mat: mesh.material, cast: !!mesh.castShadow,
             pieces: [{ mesh: mesh, plat: plat }], holes: [], carved: false };
  }
  // A carved piece is a RECT + its platform, not a mesh: every carved slab of a
  // building draws from ONE merged mesh per slab material (rebuildCarved), so
  // a lift chase through 40 storeys is 1-2 draws, not up to 160 unmerged,
  // auto-updating boxes (carving runs after the batch pass: the lift and the
  // stair cores go up lazily).
  function slabPiece(b, fs, x0, x1, z0, z1) {
    if (x1 - x0 < 0.05 || z1 - z0 < 0.05) return null;
    const pl = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: fs.y + 0.1 };
    if (CBZ.platforms) CBZ.platforms.push(pl);
    if (b.platforms) b.platforms.push(pl);
    return { mesh: null, plat: pl };
  }
  function unlist(m, b) {
    for (const list of [CBZ.losBlockers, b.losMeshes]) { const i = list ? list.indexOf(m) : -1; if (i >= 0) list.splice(i, 1); }
  }
  // THE CARVED-SLAB MESHES LIVE ON THE GROUP, not on the record. govcomplex's
  // civic() hands the lot a SHALLOW COPY of the building record (same slabs,
  // same group, its own top-level fields): the Mansion's grand stair carved
  // slab 1 through the shell, the service core then carved it again through
  // the lot's copy, and each copy kept its own list, so the copy's rebuild
  // never took the shell's first mesh down. That stale slab (a full-width
  // strip over the whole service core at 4.3-4.5 m) is the floor you walked
  // through going down the Mansion's back stair. One list per drawn group.
  function carvedList(b) {
    const ud = b.group && b.group.userData;
    if (ud) return ud.carvedSlabs || null;
    return b._carvedSlabs || null;
  }
  function setCarvedList(b, L) {
    const ud = b.group && b.group.userData;
    if (ud) ud.carvedSlabs = L; else b._carvedSlabs = L;
    return L;
  }
  function rebuildCarved(b) {
    const old = carvedList(b);
    // (a carve BEFORE the batch pass gets its mesh merged into the shell like
    // any slab: a later carve zeroes that slice, exactly as dropPiece does)
    if (old) for (const m of old) {
      const merged = CBZ.batchWallHide && CBZ.batchWallHide(m);
      if (m.parent) m.parent.remove(m);
      unlist(m, b);
      if (!merged) m.geometry.dispose();
    }
    const carved = setCarvedList(b, []);
    const groups = new Map();
    const recs = (b.floorSlabs || []).concat(b.roofSlab ? [b.roofSlab] : []);
    for (const fs of recs) {
      if (!fs.carved) continue;
      for (const pc of fs.pieces) {
        if (pc.mesh) continue;
        const k = fs.mat.uuid + (fs.cast ? "|c" : "|-");
        let e = groups.get(k); if (!e) groups.set(k, e = { mat: fs.mat, cast: fs.cast, list: [] });
        e.list.push(pc.plat, fs.y);
      }
    }
    const U = unitBoxGeo(true, false), UP = U.attributes.position.array, UN = U.attributes.normal.array;
    const UC = U.attributes.color ? U.attributes.color.array : null, UV = U.attributes.uv ? U.attributes.uv.array : null;
    const UI = U.index.array, nv = UP.length / 3;
    groups.forEach(function (e) {
      const n = e.list.length / 2;
      const mob = CBZ.deviceClass === "phone";
      const P = new Float32Array(n * nv * 3), N = mob ? new Int8Array(n * nv * 3) : new Float32Array(n * nv * 3);
      const C = UC ? (mob ? new Uint8Array(n * nv * 3) : new Float32Array(n * nv * 3)) : null, T = UV ? new Float32Array(n * nv * 2) : null;
      const I = new Uint16Array(n * UI.length);
      for (let i = 0; i < n; i++) {
        const pl = e.list[i * 2], y = e.list[i * 2 + 1];
        const sx = pl.maxX - pl.minX, sz = pl.maxZ - pl.minZ;
        const cx = (pl.minX + pl.maxX) / 2 - b.ox, cz = (pl.minZ + pl.maxZ) / 2 - b.oz;
        const vo = i * nv;
        for (let v = 0; v < nv; v++) {
          const o = (vo + v) * 3;
          P[o] = UP[v * 3] * sx + cx; P[o + 1] = UP[v * 3 + 1] * 0.2 + y; P[o + 2] = UP[v * 3 + 2] * sz + cz;
          if (mob) {
            const nx = Math.round(UN[v * 3] * 127), ny = Math.round(UN[v * 3 + 1] * 127), nz = Math.round(UN[v * 3 + 2] * 127);
            N[o] = nx < -127 ? -127 : nx > 127 ? 127 : nx;
            N[o + 1] = ny < -127 ? -127 : ny > 127 ? 127 : ny;
            N[o + 2] = nz < -127 ? -127 : nz > 127 ? 127 : nz;
          } else {
            N[o] = UN[v * 3]; N[o + 1] = UN[v * 3 + 1]; N[o + 2] = UN[v * 3 + 2];
          }
        }
        if (C) {
          if (mob) {
            for (let j = 0; j < UC.length; j++) {
              const cv = Math.round(UC[j] * 255);
              C[vo * 3 + j] = cv < 0 ? 0 : cv > 255 ? 255 : cv;
            }
          } else {
            C.set(UC, vo * 3);
          }
        }
        if (T) T.set(UV, vo * 2);
        for (let j = 0; j < UI.length; j++) I[i * UI.length + j] = UI[j] + vo;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(P, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(N, 3, mob));
      if (C) g.setAttribute("color", new THREE.BufferAttribute(C, 3, mob));
      if (T) g.setAttribute("uv", new THREE.BufferAttribute(T, 2));
      g.setIndex(new THREE.BufferAttribute(I, 1));
      g.computeBoundingSphere();
      if (mob && CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(g, ["normal", "color", "uv"]);
      const m = new THREE.Mesh(g, e.mat);
      m.name = "slab-carved";
      m.castShadow = e.cast; m.receiveShadow = true;
      b.group.add(m);
      m.updateMatrix(); m.matrixAutoUpdate = false;
      if (CBZ.losBlockers) CBZ.losBlockers.push(m);
      if (b.losMeshes) b.losMeshes.push(m);
      carved.push(m);
    });
  }
  function dropPiece(b, pc) {
    const m = pc.mesh;
    if (m) {
      if (CBZ.batchWallHide) CBZ.batchWallHide(m);     // merged into the shell's buffer: zero its slice
      if (m.parent) m.parent.remove(m);
      unlist(m, b);
    }
    for (const list of [CBZ.platforms, b.platforms]) { const i = list ? list.indexOf(pc.plat) : -1; if (i >= 0) list.splice(i, 1); }
  }
  // cut the world rect [hx0,hx1]x[hz0,hz1] out of one slab record; true if it touched
  function carveSlab(b, fs, hx0, hx1, hz0, hz1) {
    if (!fs || !fs.pieces) return false;
    let hit = false;
    const next = [];
    for (const pc of fs.pieces) {
      const p = pc.plat;
      if (!p || hx1 <= p.minX || hx0 >= p.maxX || hz1 <= p.minZ || hz0 >= p.maxZ) { next.push(pc); continue; }
      hit = true;
      dropPiece(b, pc);
      const cx0 = Math.max(hx0, p.minX), cx1 = Math.min(hx1, p.maxX);
      const cz0 = Math.max(hz0, p.minZ), cz1 = Math.min(hz1, p.maxZ);
      for (const r of [[p.minX, p.maxX, p.minZ, cz0], [p.minX, p.maxX, cz1, p.maxZ],
                       [p.minX, cx0, cz0, cz1], [cx1, p.maxX, cz0, cz1]]) {
        const q = slabPiece(b, fs, r[0], r[1], r[2], r[3]);
        if (q) next.push(q);
      }
    }
    fs.pieces = next;
    if (hit) { fs.holes.push({ minX: hx0, maxX: hx1, minZ: hz0, maxZ: hz1 }); fs.carved = true; }
    return hit;
  }
  // PUBLIC. Given a world-space column (centre wx/wz, half-extents hw/hd):
  //   1) reserves it (building-local) in b.shaftRects — unless the same rect is
  //      already reserved (the stair core reserved itself at shell creation) —
  //      so any LATER furniture/prop gates off it via clearFloorPoint;
  //   2) cuts it out of every intermediate floor slab (and, with opts.roof,
  //      the roof slab too — a stair core surfacing in a bulkhead).
  // Returns the number of slabs it opened.
  CBZ.cityCarveShaft = function (b, wx, wz, hw, hd, opts) {
    if (!b || !b.floorSlabs) return 0;
    opts = opts || {};
    if (b.shaftRects && opts.reserve !== false) {
      const r = { x0: wx - b.ox - hw, x1: wx - b.ox + hw, z0: wz - b.oz - hd, z1: wz - b.oz + hd };
      // the slabs it opens (lbox clips its drawing out of exactly those)
      if (Array.isArray(opts.levels)) r.levels = opts.levels.slice();
      const dup = b.shaftRects.some((q) => Math.abs(q.x0 - r.x0) < 1e-3 && Math.abs(q.x1 - r.x1) < 1e-3
        && Math.abs(q.z0 - r.z0) < 1e-3 && Math.abs(q.z1 - r.z1) < 1e-3);
      if (!dup) b.shaftRects.push(r);
    }
    const hx0 = wx - hw, hx1 = wx + hw, hz0 = wz - hd, hz1 = wz + hd;
    let n = 0;
    // opts.levels: carve only the listed storey slabs (1 = the slab you stand
    // on upstairs of the ground floor). A grand stair that rises one storey
    // opens one slab, not a well through the whole house.
    const lv = Array.isArray(opts.levels) ? opts.levels : null;
    for (let i = 0; i < b.floorSlabs.length; i++) {
      if (lv && lv.indexOf(i + 1) < 0) continue;
      if (carveSlab(b, b.floorSlabs[i], hx0, hx1, hz0, hz1)) n++;
    }
    if (opts.roof && b.roofSlab && carveSlab(b, b.roofSlab, hx0, hx1, hz0, hz1)) n++;
    if (n && b.group) rebuildCarved(b);
    if (n && CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    return n;
  };

  // ---- WHERE THE STAIR CORE GOES -------------------------------------------
  // CBZ.cityStairPlan(b, side?) — pure geometry, no meshes. A switchback core
  // two lanes wide, flush into a back corner (the far wall from the street
  // door + one side wall), its door facing back into the room. makeBuilding
  // reserves plan.rect (the core and its walls) and plan.mouth (the landing
  // outside its door) the moment the shell exists; elevators.js
  // CBZ.cityStairCore builds the flights, walls and carves from the SAME plan.
  //
  // Frame: `dep` = metres from the DOOR wall's inner face toward the far wall,
  // `lat` = metres across, from the centreline (tx,tz = the lateral unit).
  // Sizes: CW 4.4 = two 2.2 m lanes (a 0.38 m body + rails, and two people
  // pass); CD 5.6 = a 1.3 m landing at each end and a 3.0 m run, which for a
  // 1.6 m half-storey rise (FH 3.2) is a 28 degree stair of 9 x 0.178 m risers
  // on 0.33 m goings. A tight plan shrinks to CW 3.0 / CD 4.4 (a 1.8 m run,
  // 42 degrees: steep, still under STEP_UP per 0.29 m substep) and below that
  // there is no core rather than an unwalkable one.
  const CORE_W = 4.4, CORE_WMIN = 3.0, CORE_D = 5.6, CORE_DMIN = 4.4, MOUTH_D = 1.6, MOUTH_HW = 1.2;
  function stairPlanFor(b, side) {
    const wt = b.wt != null ? b.wt : WT;
    const ixMin = -b.w / 2 + wt, ixMax = b.w / 2 - wt, izMin = -b.d / 2 + wt, izMax = b.d / 2 - wt;
    const dn = b.localDoor || { x: 0, z: -b.d / 2, nx: 0, nz: 1 };
    const nx = dn.nx, nz = dn.nz, along = Math.abs(nx) > 0.5;
    const tx = -nz, tz = nx;
    const base = along ? { x: nx > 0 ? ixMin : ixMax, z: (izMin + izMax) / 2 }
                       : { x: (ixMin + ixMax) / 2, z: nz > 0 ? izMin : izMax };
    const depthSpan = along ? ixMax - ixMin : izMax - izMin;
    const latSpan = along ? izMax - izMin : ixMax - ixMin;
    // (2.2 m of floor beside it; on a narrow plot 1.15 will do, a passage: a corner shop 6 m wide has
    // flats over it, and with 2.2 asked for it had no stair and nobody ever got up there)
    const CW = Math.min(CORE_W, Math.max(latSpan - 2.2, Math.min(CORE_WMIN, latSpan - 1.15)));
    // A taller storey needs a longer run for the same pitch: the core grows
    // with the shell's own FH (x1 at the 3.2 m contract), capped by the plate.
    const fhK = Math.max(1, (b.FH > 0 ? b.FH : FH) / FH);
    const CD = Math.min(CORE_D * fhK, depthSpan - MOUTH_D - 3.0);   // leave the room a floor between door and core
    if (CW < CORE_WMIN || CD < CORE_DMIN) return null;
    const pt = function (dep, lat) { return { x: base.x + nx * dep + tx * lat, z: base.z + nz * dep + tz * lat }; };
    const rect = function (d0, d1, l0, l1) {
      const p = pt(d0, l0), q = pt(d1, l1);
      return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), z0: Math.min(p.z, q.z), z1: Math.max(p.z, q.z) };
    };
    const D1 = depthSpan, D0 = D1 - CD;
    const L1 = side * (latSpan / 2), L0 = L1 - side * CW, latMid = (L0 + L1) / 2;
    return {
      side: side, along: along, nx: nx, nz: nz, tx: tx, tz: tz, base: base, pt: pt, rect2: rect,
      D0: D0, D1: D1, L0: L0, L1: L1, latMid: latMid, CW: CW, CD: CD,
      hole: rect(D0, D1, L0, L1),                                     // what the slabs lose
      rect: rect(D0 - 0.12, D1, L0 - side * 0.12, L1),               // + its shaft wall and door stubs
      mouth: rect(D0 - MOUTH_D, D0 - 0.12, latMid - MOUTH_HW, latMid + MOUTH_HW),
    };
  }
  function rectsHit(a, b2, pad) {
    return a.x0 < b2.x1 + pad && a.x1 > b2.x0 - pad && a.z0 < b2.z1 + pad && a.z1 > b2.z0 - pad;
  }
  CBZ.cityStairPlan = function (b, side) {
    if (!b || b.w == null || b.d == null) return null;
    const dn = b.localDoor || { nx: 0, nz: 1 };
    // (a street door well off the middle: the stair stands in the other back corner, and the room inside the door stays whole.
    // On the door's own side it left nine of Frontier's gun shops, tailors and jewellers no room for a shop: a counter and bare walls)
    const off = b.localDoor ? dn.z * dn.nx - dn.x * dn.nz : 0;
    const pref = side === 1 || side === -1 ? side : Math.abs(off) > 2.5 ? (off > 0 ? -1 : 1)
      : (Math.abs(dn.nx) > 0.5 ? (dn.nx > 0 ? -1 : 1) : (CBZ.hash01(b.ox || 0, b.oz || 0, 0x57a1) < 0.5 ? -1 : 1));
    const wt = b.wt != null ? b.wt : WT;
    const door = b.localDoor ? { x0: b.localDoor.x - 1.3, x1: b.localDoor.x + 1.3, z0: b.localDoor.z - 1.3, z1: b.localDoor.z + 1.3 } : null;
    for (const s2 of [pref, -pref]) {
      const P = stairPlanFor(b, s2);
      if (!P) return null;
      let bad = false;
      // never over a reserved chase that is not this core's own (a lift built
      // before the plan existed), nor over the street door's threshold
      for (const r of (b.shaftRects || [])) if (r !== (b.stairPlan && b.stairPlan.rect) && (rectsHit(P.rect, r, 0.9) || rectsHit(P.mouth, r, 0.3))) bad = true;
      if (door && (rectsHit(P.rect, door, 0) || rectsHit(P.mouth, door, 0))) bad = true;
      if (!bad) return P;
    }
    return null;
  };

  // THE LONGEST CLEAR RUN for a wall-hugging fixture (a shop counter): a
  // segment along x (alongX) or z centred `c` with half-length `half`, whose
  // cross band is [c0, c1], slid and if need be shortened so it misses every
  // reserved rect (stair core + its landing, lift chase) by 0.3 m. Returns
  // {c, half} (unchanged when already clear) or null when nothing fits 1.8 m.
  function freeRun(b, alongX, c0, c1, c, half, lo, hi) {
    const R = (b.shaftRects || []).concat(b.keepRects || []);
    const cuts = [];
    for (const r of R) {
      const b0 = alongX ? r.z0 : r.x0, b1 = alongX ? r.z1 : r.x1;
      if (b1 <= c0 || b0 >= c1) continue;
      cuts.push([(alongX ? r.x0 : r.z0) - 0.3, (alongX ? r.x1 : r.z1) + 0.3]);
    }
    if (!cuts.length) return { c: c, half: half };
    cuts.sort((p, q) => p[0] - q[0]);
    const runs = [];
    let a = lo;
    for (const k of cuts) { if (k[0] > a) runs.push([a, Math.min(k[0], hi)]); a = Math.max(a, k[1]); }
    if (a < hi) runs.push([a, hi]);
    let best = null;
    for (const r of runs) {
      const len = r[1] - r[0];
      if (len < 1.8) continue;
      const hh = Math.min(half, len / 2);
      const cc = Math.max(r[0] + hh, Math.min(r[1] - hh, c));
      const score = hh * 10 - Math.abs(cc - c);
      if (!best || score > best.score) best = { c: cc, half: hh, score: score };
    }
    return best;
  }

  // a back-wall shop counter (centre ccx/ccz, size cw x cd, building-local)
  // slid / narrowed along its wall onto the run clear of the reserved stair
  // core and lift chase. doorNx: the door's inward x normal (0 = door on a
  // ±z wall, so the counter runs along x). Shared by city + town shops.
  /* THE STORE'S SAFE (city/bank.js CBZ.cityStoreSafeSite): these trades keep
     a floor safe, and it is built INTO THE BACK OF THE COUNTER at the end
     away from the register: its back to the counter's front panel, its door
     to the clerk, hidden from the shop floor by the counter itself. (It used
     to stand free against the back wall, door turned to the room, in plain
     view of the door and the street windows over the clerk's shoulder.) A
     filling station always has one (in the clerk's corner,
     world/fuel_station.js), and it is the one that stocks its shelves with
     real goods (city/storegoods.js). */
  const SAFE_TRADES = { gas: 1, store: 1, food: 1, hardware: 1, electronics: 1, drugs: 1, transit: 1, barber: 1, eyewear: 1, shoes: 1, gym: 1, pharmacy: 1 };
  function storeSafeBehindCounter(b, lot, kind, door, ccx, ccz, cw, cd) {
    if (!SAFE_TRADES[kind] || !CBZ.cityStoreSafeSite || !b || !b.group) return null;
    if (lot.plan && lot.plan.safe === false) return null;
    const inx = door.nx, inz = door.nz, tx = -inz, tz = inx;
    const halfIn = (inx ? b.w : b.d) / 2, wt = b.wt != null ? b.wt : WT;
    const hLat = (inx ? cd : cw) / 2;
    if (hLat < 0.9) return null;
    const cLat = ccx * tx + ccz * tz;
    // the counter's back face (the clerk's side), in from the building centre
    const back = (ccx * inx + ccz * inz) + (inx ? cw : cd) / 2;
    // the safe is 0.62 deep and 0.80 tall under a 1.2 m counter: its body sits
    // in the counter's carcass, its door 4 cm proud of the clerk's face
    const dIn = Math.min(back + 0.04 - 0.31, halfIn - wt - 0.36);
    void wt;
    for (const sd of [1, -1]) {
      const lat = cLat + sd * (hLat - 0.42);
      const lx = inx * dIn + tx * lat, lz = inz * dIn + tz * lat;
      if (b.clearFloorPoint && !b.clearFloorPoint(lx, lz, 0.32)) continue;
      return CBZ.cityStoreSafeSite(lot, { parent: b.group, lx: lx, ly: groundTop(b) + 0.06, lz: lz, yaw: Math.atan2(inx, inz) });
    }
    return null;
  }
  // a filling station's store: its shelves stocked with the real goods, its safe
  function stationShopFloor(lot, st) {
    const sf = st && st.shopFloor;
    if (!sf) return;
    if (CBZ.storeGoodsStation) { try { CBZ.storeGoodsStation(lot, sf); } catch (e) { console.error("[station goods]", e); } }
    if (CBZ.cityStoreSafeSite) CBZ.cityStoreSafeSite(lot, { parent: sf.group, lx: sf.safe.lx, ly: sf.fy + 0.01, lz: sf.safe.lz, yaw: sf.safe.yaw });
  }
  CBZ.cityStationShopFloor = stationShopFloor;
  CBZ.cityStoreSafeBehindCounter = storeSafeBehindCounter;

  function fitCounter(b, doorNx, ccx, ccz, cw, cd) {
    const alongX = !doorNx, wt = b.wt != null ? b.wt : WT;
    const c0 = alongX ? ccz - cd / 2 - 1.4 : ccx - cw / 2 - 1.4;     // its band + the clerk behind it
    const c1 = alongX ? ccz + cd / 2 + 1.4 : ccx + cw / 2 + 1.4;
    const fit = freeRun(b, alongX, c0, c1, alongX ? ccx : ccz, (alongX ? cw : cd) / 2,
      alongX ? -b.w / 2 + wt + 0.3 : -b.d / 2 + wt + 0.3, alongX ? b.w / 2 - wt - 0.3 : b.d / 2 - wt - 0.3);
    if (fit) { if (alongX) { ccx = fit.c; cw = Math.max(0.8, fit.half * 2); } else { ccz = fit.c; cd = Math.max(0.8, fit.half * 2); } }
    return { ccx, ccz, cw, cd };
  }
  CBZ.cityFitCounter = fitCounter;

  // doorway world position + the inward normal, given the door side
  function doorInfo(ox, oz, w, d, side, t) {
    t = t || 0;
    if (side === 0) return { x: ox + t, z: oz - d / 2, nx: 0, nz: 1 };
    if (side === 1) return { x: ox + t, z: oz + d / 2, nx: 0, nz: -1 };
    if (side === 2) return { x: ox - w / 2, z: oz + t, nx: 1, nz: 0 };
    return { x: ox + w / 2, z: oz + t, nx: -1, nz: 0 };
  }

  // ---- REUSABLE INTERIOR ROOM-KIT ----------------------------------------
  // WHY: lots are huge (usable ~27-29u square, FH=4.6) but the old furnishers
  // dropped a sparse scatter into ONE undivided box. roomKit() is the shared
  // layer that turns a plate into PROGRAMMED ROOMS: partition walls (with real
  // doorways) + a furniture-set vocabulary.
  //
  // A WALL YOU WALK THROUGH IS A PAINTING OF A WALL (owner: "interiors have
  // tons of fake walls ... i dont like interior walls unless they are
  // intentional"). These partitions used to be NON-collider on purpose, which
  // meant every "room" in the game was a decal. They are SOLID now — and the
  // only callers left are the ones whose rooms are real: a HOME's bedroom
  // wing and the single-flat apartment fallback. The office bullpen's meeting
  // strip, its break corner and the penthouse's master suite were all fake
  // walls around furniture that reads fine on an open plate, and they are
  // deleted rather than made solid: open space is the default now.
  //
  // Still draw-call-cheap: cast:false, no userData, ONE shared wall colour
  // (PCOL) → core/batch.js merges a collider-referenced wall down its WALL
  // path (identity kept, hidden, zero extra draw calls) exactly as it does the
  // building's own facade. Every placement is gated through clearFloorPoint so
  // the door aisle / stair strip / elevator shaftRects stay walkable. baseY
  // lifts the whole kit onto an upper floor (the furnishPenthouse/furnishHome
  // precedent).
  const PWT = 0.16;          // thin partition thickness (one place, shared by pool floor too)
  const PCOL = 0xb9bcc4;     // one shared partition colour bucket
  const KITWALL = { cast: false, solid: true };   // a partition is a WALL, not a decal

  // ---- THE SHELL IS THE LAW ------------------------------------------------
  // OWNER: "INTERIORS SHOULD NOT SPILL ONTO THE STREET AS MANY LIKE MERIDIAN
  // TRUST DO."  The dressers in this file do not agree with each other about
  // where the wall is: roomKit measures from ±(w/2 − wt − 0.4) and
  // furnishInterior measures every `lat`/`inDepth` from ±w/2 — the OUTSIDE of
  // the building — so "hug the side wall" lands inside the plaster and the
  // bank's vault partition ran clean through the facade. Rather than re-typing
  // ~200 coordinates (and having the next dresser re-type the mistake), every
  // furnish pass runs inside city/interior_programs.js's ONE clamp: a box
  // outside the shell is refused, a box straddling a wall is trimmed to the
  // wall face. It covers this file's boxes, the interior programs' boxes,
  // roombuild.js's planner and furniture.js's kit, because all four draw
  // through the SAME `b.lbox`. Degrade-safe: no kit, no clamp, no change.
  /* THE GROUND FLOOR IS THE SLAB TOP, NOT 0. Every shell pours a foundation
     slab whose top is floorTops[0] (0.14). Anything a dresser lays "on the
     ground floor" at y = 0 is INSIDE that slab: floor tints, mats and bay
     stripes vanish and furniture stands sunk in the concrete. One answer for
     every caller, instead of a copy of this ternary per file. */
  function groundTop(b) {
    return (b && Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
  }
  CBZ.cityGroundTop = groundTop;
  // storey k's floor, building-local: the shell's own floor tops (a fire
  // station's storeys are 4.6 m), else the standard storey
  function upperY(b, k) {
    return (b && Array.isArray(b.floorTops) && b.floorTops[k] != null) ? b.floorTops[k] : k * (b && b.FH > 2.4 ? b.FH : FH);
  }
  function bounded(b, site, fn) {
    return CBZ.interiorBounded ? CBZ.interiorBounded(b, fn, site) : fn();
  }
  function roomKit(b, baseY) {
    const W = b.w, D = b.d, FHl = b.FH || FH, Y = baseY || 0;
    let WALLH = (Y < 0.5 ? FHl - Y : FHl) - 0.20;
    if (Array.isArray(b.floorTops)) {
      for (let fi = 0; fi < b.floorTops.length - 1; fi++) {
        if (Math.abs(b.floorTops[fi] - Y) < 0.35) { WALLH = Math.max(2.2, b.floorTops[fi + 1] - 0.20 - Y); break; }
      }
    }
    // usable band, clear of the facade walls
    const xLo = -W / 2 + (b.wt || WT) + 0.4;
    const xHi = W / 2 - (b.wt || WT) - 0.4;
    const zLo = -D / 2 + (b.wt || WT) + 0.4;
    const zHi = D / 2 - (b.wt || WT) - 0.4;
    // clearFloorPoint-gated opaque box (cast:false, batch-safe, NON-collider)
    function put(x, y, z, w, h, d, c, pad) {
      if (b.clearFloorPoint && !b.clearFloorPoint(x, z, pad == null ? 0.7 : pad)) return false;
      b.lbox(x, Y + y, z, w, h, d, c, { cast: false });
      return true;
    }
    function glow(x, y, z, w, h, d, c, ei, pad) {
      if (b.clearFloorPoint && !b.clearFloorPoint(x, z, pad == null ? 0.7 : pad)) return false;
      b.lbox(x, Y + y, z, w, h, d, c, { emissive: c, ei: ei || 0.5, cast: false });
      return true;
    }
    // the glass of a television on something put there: it looks along z (city/television.js spot)
    function tv(x, y, z, nz, w, h) { if (CBZ.tv && CBZ.tv.spot && b.group) CBZ.tv.spot({ host: b.group, x: x, y: Y + y, z: z, nx: 0, nz: nz, w: w, h: h, kind: "home" }); }
    // a partition never crosses a reserved stair core / lift chase / stair
    // landing: its runs are cut where one lies across its line (the core's own
    // wall closes the end)
    function clipRuns(segs, alongX, at) {
      const R = (b.shaftRects || []).concat(b.keepRects || []);
      let out = segs;
      for (const r of R) {
        const c0 = alongX ? r.z0 : r.x0, c1 = alongX ? r.z1 : r.x1;
        if (at + PWT / 2 <= c0 || at - PWT / 2 >= c1) continue;
        const r0 = alongX ? r.x0 : r.z0, r1 = alongX ? r.x1 : r.z1, nx = [];
        for (const sg of out) {
          if (sg[1] <= r0 || sg[0] >= r1) { nx.push(sg); continue; }
          if (sg[0] < r0) nx.push([sg[0], r0]);
          if (sg[1] > r1) nx.push([r1, sg[1]]);
        }
        out = nx;
      }
      return out;
    }
    // a full-height SOLID partition running along X at fixed z (x0..x1), split
    // into ≤2 spans around a doorway centred at gapX (width gapW) with a lintel
    // over it. Collider-backed: you walk around it or through the doorway.
    function wallX(z, x0, x1, gapX, gapW) {
      gapW = gapW || 1.6;
      const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
      const g0 = gapX != null ? gapX - gapW / 2 : hi + 1, g1 = gapX != null ? gapX + gapW / 2 : hi + 1;
      const segs = clipRuns(gapX != null && gapX > lo && gapX < hi ? [[lo, g0], [g1, hi]] : [[lo, hi]], true, z);
      for (let i = 0; i < segs.length; i++) {
        const s0 = segs[i][0], s1 = segs[i][1]; if (s1 - s0 < 0.2) continue;
        b.lbox((s0 + s1) / 2, Y + WALLH / 2, z, s1 - s0, WALLH, PWT, PCOL, KITWALL);
      }
      if (gapX != null && gapX > lo && gapX < hi)   // lintel over the doorway so it reads as a portal
        b.lbox(gapX, Y + WALLH - 0.18, z, gapW, 0.36, PWT, PCOL, KITWALL);
    }
    // a full-height SOLID partition running along Z at fixed x (z0..z1), doorway at gapZ.
    function wallZ(x, z0, z1, gapZ, gapW) {
      gapW = gapW || 1.6;
      const lo = Math.min(z0, z1), hi = Math.max(z0, z1);
      const g0 = gapZ != null ? gapZ - gapW / 2 : hi + 1, g1 = gapZ != null ? gapZ + gapW / 2 : hi + 1;
      const segs = clipRuns(gapZ != null && gapZ > lo && gapZ < hi ? [[lo, g0], [g1, hi]] : [[lo, hi]], false, x);
      for (let i = 0; i < segs.length; i++) {
        const s0 = segs[i][0], s1 = segs[i][1]; if (s1 - s0 < 0.2) continue;
        b.lbox(x, Y + WALLH / 2, (s0 + s1) / 2, PWT, WALLH, s1 - s0, PCOL, KITWALL);
      }
      if (gapZ != null && gapZ > lo && gapZ < hi)
        b.lbox(x, Y + WALLH - 0.18, gapZ, PWT, 0.36, gapW, PCOL, KITWALL);
    }
    // PROPS_PURPOSE anchors — seats/beds the kit's furniture sets place
    // register sit/sleep spots for city/propuse.js (world = building-local +
    // b.ox/b.oz; y = this floor's Y). Feature-detected no-ops when absent.
    const abx = b.ox != null ? b.ox : 0, abz = b.oz != null ? b.oz : 0;
    // `cushion` is propuse.js's 7th `geom` argument — the cushion top ABOVE
    // this floor, and the ONLY thing that buys a seat the real feet-on-the-
    // floor pose instead of the legacy squat. It is OPTIONAL on purpose: a
    // caller may only declare it when its MESH actually has its sitting
    // surface there (propSeatRef refuses to infer for exactly this reason), so
    // a set that still draws a 0.90 block must keep passing nothing.
    function seatAt(x, z, face, kind, cushion) {
      if (CBZ.propRegisterSeat)
        CBZ.propRegisterSeat(abx + x, Y, abz + z, face, kind, null,
          cushion != null ? { cushion: cushion, floorBelow: 0 } : null);
    }
    function bedAt(x, z, hx, hz, len, topLocalY) { if (CBZ.propRegisterBed) CBZ.propRegisterBed(abx + x, Y, abz + z, hx, hz, len, Y + topLocalY, "bed", null); }
    // `b` rides along so the furniture sets below can reach b.lbox / b.ox /
    // b.oz / b.clearFloorPoint and hand a whole piece to CBZ.furnish (see
    // kitPiece) instead of re-typing it out of raw boxes.
    return { b: b, W: W, D: D, FHl: FHl, Y: Y, xLo: xLo, xHi: xHi, zLo: zLo, zHi: zHi, put: put, glow: glow, tv: tv, wallX: wallX, wallZ: wallZ, seatAt: seatAt, bedAt: bedAt };
  }

  // ---- THE KIT BRIDGE ------------------------------------------------------
  // ONE line replaces the 5-8 raw boxes plus the hand-rolled k.seatAt that
  // every furniture set below used to spell out: gate the piece's footprint on
  // the building's own aisle predicate, then let city/furniture.js draw it
  // THROUGH b.lbox (so it batch-folds into the buckets the shell already
  // merges) and register its own propuse anchor carrying the cushion height it
  // actually drew.
  //
  // Returns null when the kit is absent, the verb is unknown, the piece threw,
  // or the spot is on the door/stair aisle — so `if (!kitPiece(...)) { …old
  // boxes… }` is a complete, always-safe degrade path (BLOCK LAW #2), and
  // FURNISH_KIT=false puts every set back byte-for-byte.
  //
  // `pad` is the clearFloorPoint radius, defaulted to the 0.9 the sets already
  // use for a furniture-sized object: keeping the SAME pad is what stops a
  // migration from growing a footprint into a walkway and pushing
  // propUseAudit().blocked up (that counter may only go down).
  function kitPiece(k, name, x, z, yaw, o, pad) {
    const F = CBZ.furnish;
    if (!F || typeof F[name] !== "function") return null;
    const b = k && k.b;
    if (!b || typeof b.lbox !== "function") return null;
    if (b.clearFloorPoint && !b.clearFloorPoint(x, z, pad == null ? 0.9 : pad)) return null;
    const oo = { box: b.lbox, ox: b.ox != null ? b.ox : 0, oz: b.oz != null ? b.oz : 0 };
    if (o) for (const kk in o) if (oo[kk] === undefined) oo[kk] = o[kk];
    // chairs and stools are LOOSE in the shell (furniture.js makeLoose): a
    // body you shove and knock over, on the building's own collider ledger
    if (oo.loose === undefined && b.group && b.group.isObject3D && Array.isArray(b.colliders)) oo.loose = { parent: b.group, ledger: b.colliders, mode: "city" };
    // F.lamp has no yaw (a lamp has no front) — furniture.js's one signature
    // exception, mirrored here and in world/roombuild.js's executor.
    try { return (name === "lamp") ? F.lamp(x, k.Y, z, oo) : F[name](x, k.Y, z, yaw, oo); }
    catch (e) { return null; }
  }

  // ---- FURNITURE-SET VOCABULARY ------------------------------------------
  // Each set takes a roomKit `k` and a room rect {x0,x1,z0,z1} (building-local)
  // and drops a focal-point-oriented cluster of ~4-8 cast:false boxes. Every
  // piece routes through k.put/k.glow so it stays off the aisle. Reused by the
  // apartment / home / office / shop programs below. WHY-first: each set reads as
  // a real, purposeful room, not scattered furniture.
  function rcx(r) { return (r.x0 + r.x1) / 2; }
  function rcz(r) { return (r.z0 + r.z1) / 2; }
  /* WHAT LIES ON A ROOM'S FLOOR ENDS ABOVE IT. The finished floor of a flat is a
     slab on the plate, 0 to 40 mm. A rug and a bathroom's tiles were boxes of 0
     to 40 mm too: two tops in one plane, and which of them won a pixel changed
     with every move of the eye. They end 12 mm higher now, and still start on
     the plate, for the rooms that have no slab. */
  const RUG_H = 0.052, RUG_Y = RUG_H / 2;

  function setBedroom(k, r, linen) {
    linen = linen || 0x6b7da0;
    const cx = rcx(r), z0 = r.z0;
    k.put(cx, RUG_Y, rcz(r), Math.min(r.x1 - r.x0 - 0.6, 3.2), RUG_H, Math.min(r.z1 - r.z0 - 0.6, 3.0), 0x4a3f4a, 1.2);  // rug
    // THE BED IS THE KIT'S. F.bed's yaw runs from the mattress centre toward
    // the PILLOW, so PI (forward = -z) puts the headboard against the r.z0
    // wall — the same wall the hand-rolled version leaned on, at the same
    // centre, at the same 0.55 mattress top, but with side rails, a duvet with
    // a turn-down fold and two pillows instead of nine flat slabs. The linen
    // colour the caller chose rides in as a literal tone so a migration never
    // repaints a room.
    const bedZ = z0 + 1.5;
    const bedW = Math.max(1.2, Math.min(1.9, r.x1 - r.x0 - 1.4));
    if (!kitPiece(k, "bed", cx, bedZ, Math.PI, { len: 2.2, wide: bedW, tone: { linen: linen } }, 1.0)) {
      // PROPS_PURPOSE: bed ENLARGED to fit a ~1.8u character (lie axis 1.7→2.2)
      // and registered as a SLEEP anchor (head at the z0/headboard end).
      k.put(cx, 0.35, z0 + 1.5, 2.0, 0.4, 2.2, 0x4a4036, 1.0);          // bed frame AGAINST wall
      if (k.put(cx, 0.62, z0 + 1.5, 1.9, 0.2, 2.1, linen, 1.0))         // mattress
        k.bedAt(cx, z0 + 1.5, 0, -1, 2.1, 0.72);
      k.put(cx, 0.8, z0 + 0.6, 1.84, 0.22, 0.5, 0xe8e8ee, 1.0);         // pillows (in from the mattress's sides, never level with them)
      k.put(cx, 1.15, z0 + 0.2, 2.1, 0.95, 0.16, 0x55606e, 1.0);        // headboard against wall
    }
    for (const s of [-1, 1]) { k.put(cx + s * 1.35, 0.4, z0 + 0.7, 0.5, 0.5, 0.5, 0x55452e, 0.9); }  // 2 nightstands
    k.glow(cx + 1.35, 0.8, z0 + 0.7, 0.36, 0.14, 0.36, 0xffe6b0, 0.5, 0.9);   // lamp
    // the wardrobe on the far wall is a LOCKER run: doors, handles, the same
    // 0.5 depth and the same corner. `n` is derived from the wall it has to
    // fit, so it never grows past the footprint the flat box occupied.
    const wardZ = Math.min(r.z1 - r.z0 - 1.2, 2.4);
    const nDoor = Math.max(2, Math.min(6, Math.floor(wardZ / 0.42)));
    if (!kitPiece(k, "locker", r.x1 - 0.6, rcz(r), -Math.PI / 2, { n: nDoor, h: 2.0 }, 0.9))
      k.put(r.x1 - 0.6, 1.1, rcz(r), 0.6, 2.0, wardZ, 0x2e2620, 0.9);  // wardrobe against far wall
  }
  function setLiving(k, r, sofa) {
    sofa = sofa || 0x8a5a2b;
    const cx = rcx(r), cz = rcz(r);
    k.put(cx, RUG_Y, cz, Math.min(r.x1 - r.x0 - 0.6, 3.4), RUG_H, Math.min(r.z1 - r.z0 - 0.8, 2.8), 0x4a3f55, 1.4);  // rug
    // THE SOFA IS THE KIT'S. It was TWO boxes — a 0.55-tall slab with a second
    // slab behind it — and three seat anchors declaring nothing, which is what
    // put every living room in the game in propUseAudit().noGeom and gave
    // everybody who sat down the legacy squat. F.sofa is a plinth, a frame,
    // three SEPARATE seat cushions with real seams, three back cushions and two
    // padded arms, its cushion is the real 0.40, and it files its own anchors
    // with that number. Back to +z, so the sitters look -z at the media wall.
    if (!kitPiece(k, "sofa", cx, r.z1 - 1.0, Math.PI, { len: 2.6, tone: { cloth: sofa } }, 1.1)) {
      if (k.put(cx, 0.45, r.z1 - 1.0, 2.6, 0.55, 0.9, sofa, 1.1)) {     // sofa FLOATED, back to +z, ≥0.9 walkway behind
        // 3 SEAT anchors along the sofa, facing the TV wall (-z → face π)
        for (const sx of [-0.85, 0, 0.85]) k.seatAt(cx + sx, r.z1 - 1.0, Math.PI, "sofa");
      }
      k.put(cx, 0.88, r.z1 - 0.7, 2.6, 0.5, 0.22, sofa, 1.1);          // sofa back
    }
    // the coffee table was a 0.34-tall block whose top landed at 0.51 — HIGHER
    // than the sofa cushion it serves. F.coffee tops out at 0.40, level with
    // the cushion, on legs, with a magazine shelf under it.
    if (!kitPiece(k, "coffee", cx, cz, 0, { len: 1.4, deep: 0.8 }, 0.9))
      k.put(cx, 0.34, cz, 1.4, 0.34, 0.8, 0x6b4a2a, 0.9);              // coffee table
    k.put(cx, 0.4, r.z0 + 0.3, Math.min(r.x1 - r.x0 - 0.8, 3.2), 0.8, 0.4, 0x2a2f37, 0.9);  // media wall console
    if (k.put(cx, 1.4, r.z0 + 0.22, Math.min(r.x1 - r.x0 - 1.4, 2.6), 1.2, 0.1, 0x14171c, 0.9) && k.tv)  // TV on the media wall
      k.tv(cx, 1.4, r.z0 + 0.22 + 0.05 + SCREEN_GAP + 0.052, 1, Math.min(r.x1 - r.x0 - 1.46, 2.54), 1.14);
    k.glow(cx, 1.4, r.z0 + 0.22 + 0.05 + SCREEN_GAP + 0.025,
      Math.min(r.x1 - r.x0 - 1.8, 2.2), 0.9, 0.05, 0x39516a, 0.4, 0.9);  // glass faces the sofa
  }
  function setKitchen(k, r) {
    const cz = rcz(r);
    // L counter on 2 walls: a back-wall run + a side-wall run
    k.put(rcx(r), 0.55, r.z1 - 0.55, r.x1 - r.x0 - 0.8, 1.0, 0.8, 0x55606e, 0.9);  // back-wall counter
    k.put(rcx(r), 1.08, r.z1 - 0.55, r.x1 - r.x0 - 0.7, 0.08, 0.9, 0xe6e8ee, 0.9); // worktop
    k.put(r.x1 - 0.55, 0.55, cz, 0.8, 1.0, r.z1 - r.z0 - 1.6, 0x55606e, 0.9);      // side-wall run (L)
    k.put(r.x1 - 0.55, 1.08, cz, 0.9, 0.08, r.z1 - r.z0 - 1.6, 0xe6e8ee, 0.9);     // worktop
    k.put(rcx(r), 1.95, r.z1 - 0.4, r.x1 - r.x0 - 1.0, 0.7, 0.4, 0x49505b, 0.9);   // upper cabinets
    k.put(rcx(r), 0.55, cz, 1.6, 1.0, 1.0, 0x49505b, 1.0);                          // island
    k.put(rcx(r), 1.08, cz, 1.7, 0.08, 1.1, 0xc8ccd4, 1.0);                         // island top
    // ISLAND STOOLS. The old pair were 0.9-tall blocks — top at 0.90, i.e. the
    // height of the worktop they were parked at — filed as kind "stool" with no
    // geometry, so propuse read them as undeclared and the rig squatted on the
    // worktop line. F.stool is a real pedestal stool with its cushion at the
    // 0.68 that goes with a 0.92 counter, and it declares it.
    for (const s of [-1, 1]) {
      const sx = rcx(r) + s * 0.55, face = Math.atan2(-s * 0.55, 0.9);
      if (kitPiece(k, "stool", sx, cz - 0.9, face, null, 0.9)) continue;
      if (k.put(sx, 0.45, cz - 0.9, 0.38, 0.9, 0.38, 0x3a2b1e, 0.9))  // 2 stools
        k.seatAt(sx, cz - 0.9, face, "stool");   // face the island
    }
    k.put(r.x0 + 0.6, 0.556, r.z1 - 0.55, 0.6, 1.012, 0.6, 0x2a2f37, 0.9);             // range/sink block
  }
  function setBath(k, r) {
    const cx = rcx(r), cz = rcz(r);
    k.put(cx, RUG_Y, cz, r.x1 - r.x0 - 0.4, RUG_H, r.z1 - r.z0 - 0.4, 0x3a4250, 1.0);  // tile floor
    k.put(r.x1 - 0.8, 0.3, r.z1 - 1.0, 1.4, 0.6, 1.6, 0xd8dde6, 0.8);                // tub/shower base
    k.put(r.x1 - 0.8, 1.4, r.z1 - 1.0, 1.4, 1.6, 0.08, GLASS, 0.8);                  // shower glass
    k.put(r.x0 + 0.6, 0.45, cz, 0.7, 0.9, 1.2, 0x55606e, 0.8);                       // vanity
    k.put(r.x0 + 0.6, 0.92, cz, 0.8, 0.08, 1.3, 0xe6e8ee, 0.8);                      // vanity top
    k.put(cx, 0.3, r.z0 + 0.6, 0.5, 0.6, 0.6, 0xe8e8ee, 0.8);                        // toilet
  }
  function setDining(k, r) {
    const cx = rcx(r), cz = rcz(r);
    k.put(cx, RUG_Y, cz, Math.min(r.x1 - r.x0 - 0.6, 3.4), RUG_H, Math.min(r.z1 - r.z0 - 0.6, 3.0), 0x3a2f3a, 1.4);  // rug
    // THE DINING SET IS ONE KIT CALL. F.table rings its own chairs, all facing
    // the centre, all declaring the 0.45 they actually draw — where the old set
    // drew six 0.9-tall blocks (top at 0.90: a chair you sit on at worktop
    // height) and filed six undeclared "chair" anchors. yaw = 90 degrees puts
    // the table's LONG axis along z, exactly the 1.4 by 2.4 footprint it had,
    // and 6 seats reproduces the 3-a-side ring. `deep` is 1.16, not the old
    // block's 1.4, because F.table puts its ring at deep/2 + 0.42: 1.16 lands
    // the six chairs on the ±1.0 the set already used, so not one anchor moves
    // outward into a walkway (propUseAudit().blocked may only go DOWN).
    if (!kitPiece(k, "table", cx, cz, Math.PI / 2, { len: 2.4, deep: 1.16, seats: 6 }, 1.2)) {
      k.put(cx, 0.5, cz, 1.4, 0.5, 2.4, 0x6b4a2a, 1.2);                                // table centred, ≥1.2 clearance
      for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) if (k.put(cx + s * 1.0, 0.45, cz + i * 0.85, 0.45, 0.9, 0.45, 0x49505b, 1.0))  // chairs
        k.seatAt(cx + s * 1.0, cz + i * 0.85, Math.atan2(-s * 1.0, -i * 0.85), "chair");   // face the table
    }
  }
  function setReception(k, r, accent) {
    accent = accent || 0x9fd8ee;
    const cx = rcx(r), cz = rcz(r);
    k.put(cx, 0.5, cz, 2.4, 1.0, 0.9, 0x49505b, 1.0);                                // reception desk
    k.put(cx, 1.08, cz, 2.5, 0.08, 1.0, 0xe6e8ee, 1.0);                              // desk top
    // 2 WAITING CHAIRS (face the desk, -z). Real armchairs now: the pair used
    // to be a 0.4-tall pad at 0.62 plus a separate back slab, filed as kind
    // "waiting" with no geometry — three ways of being wrong at once. F.armchair
    // draws one seat cushion between two padded arms and declares the 0.42
    // propuse already holds for that shape.
    for (const s of [-1, 1]) {
      const wx2 = cx + s * 1.8;
      if (kitPiece(k, "armchair", wx2, r.z1 - 0.9, Math.PI, { len: 0.86 }, 0.9)) continue;
      if (k.put(wx2, 0.42, r.z1 - 0.9, 0.7, 0.4, 0.7, 0x2a2f37, 0.9)) k.seatAt(wx2, r.z1 - 0.9, Math.PI, "waiting");
      k.put(wx2, 0.85, r.z1 - 0.6, 0.7, 0.5, 0.16, 0x2a2f37, 0.9);
    }
    k.glow(cx, 2.2, r.z0 + 0.18, 2.6, 0.9, 0.06, accent, 0.4, 0.9);                  // logo wall
  }
  function setMeeting(k, r) {
    const cx = rcx(r), cz = rcz(r);
    // a glass-wall conference room: table + chairs + a wall screen
    k.put(cx, 0.5, cz, Math.min(r.x1 - r.x0 - 1.6, 2.6), 0.5, Math.min(r.z1 - r.z0 - 1.6, 1.4), 0x3a2b1e, 1.0);  // table
    // the ring stays hand-placed (the table above is a glass-room conference
    // slab this set draws itself), but every chair is now a KIT chair with a
    // real 0.45 cushion, thin legs and a raked back instead of a 0.9 block.
    for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) {
      const chx = cx + i * 0.9, chz = cz + s * 0.95, face = Math.atan2(-i * 0.9, -s * 0.95);
      if (kitPiece(k, "chair", chx, chz, face, null, 0.9)) continue;
      if (k.put(chx, 0.45, chz, 0.42, 0.9, 0.42, 0x2a2f37, 0.9))  // chairs
        k.seatAt(chx, chz, face, "chair");   // face the table
    }
    k.put(cx, 1.5, r.z0 + 0.2, Math.min(r.x1 - r.x0 - 1.4, 2.2), 1.1, 0.1, 0x14171c, 0.9);  // wall screen
    k.glow(cx, 1.5, r.z0 + 0.2 + 0.05 + SCREEN_GAP + 0.025,
      Math.min(r.x1 - r.x0 - 1.8, 1.8), 0.8, 0.05, 0x39516a, 0.4, 0.9);
  }
  function setBreak(k, r) {
    const cx = rcx(r), cz = rcz(r);
    k.put(cx, 0.55, r.z1 - 0.5, Math.min(r.x1 - r.x0 - 1.0, 2.4), 1.0, 0.7, 0x55606e, 0.9);  // counter
    k.put(cx, 1.08, r.z1 - 0.5, Math.min(r.x1 - r.x0 - 0.9, 2.5), 0.08, 0.8, 0xe6e8ee, 0.9); // counter top
    k.put(r.x0 + 0.7, 1.0, r.z1 - 0.5, 0.8, 1.8, 0.8, 0xd8dde6, 0.9);                // fridge
    // the break table + its two chairs, as ONE kit call: F.table's ring is
    // placed at deep/2 + 0.42, so deep 0.96 puts the pair back on the ±0.9 the
    // set already used and nothing moves into the aisle.
    if (!kitPiece(k, "table", cx, cz, Math.PI / 2, { len: 1.1, deep: 0.96, seats: 2 }, 0.9)) {
      k.put(cx, 0.45, cz, 1.1, 0.5, 1.1, 0x6b4a2a, 0.9);                               // small table
      for (const s of [-1, 1]) if (k.put(cx + s * 0.9, 0.42, cz, 0.42, 0.85, 0.42, 0x2a2f37, 0.9))  // chairs
        k.seatAt(cx + s * 0.9, cz, -s * Math.PI / 2, "chair");   // face the little table
    }
  }
  function setBackroom(k, r) {
    // SPACE DOCTRINE (owner): a separate back room is an OFFICE — ONE desk
    // with a lit screen, one chair, ONE shelf run, and SPACE. The old fill
    // (two tall shelving runs + three crate stacks, squatting right on the
    // doorway line) read as a junk cage. Everything hugs a wall or corner
    // now; the centre — the walking line through the partition gap — is OPEN.
    const hor = (r.x1 - r.x0) >= (r.z1 - r.z0);        // long axis of the room
    // ONE tall shelf run against a short-end wall, clear of the centre line
    if (hor) k.put(r.x0 + 0.6, 1.2, rcz(r), 0.6, 2.2, Math.min(r.z1 - r.z0 - 0.8, 3.2), 0x55606e, 0.8);
    else     k.put(rcx(r), 1.2, r.z0 + 0.6, Math.min(r.x1 - r.x0 - 0.8, 3.2), 2.2, 0.6, 0x55606e, 0.8);
    // ONE desk in the far corner (long side along the wall), screen lit
    const dx = hor ? r.x1 - 1.2 : r.x1 - 0.75, dz = hor ? r.z1 - 0.75 : r.z1 - 1.2;
    const dw = hor ? 1.6 : 0.8, dd = hor ? 0.8 : 1.6;
    if (k.put(dx, 0.4, dz, dw, 0.8, dd, 0x6b4a2a, 0.8)) {
      k.glow(dx, 0.95, dz, hor ? 0.5 : 0.08, 0.3, hor ? 0.08 : 0.5, 0x9fd8ee, 0.5, 0.8);   // desk monitor (seated on the 0.8 desktop)
      const cx2 = hor ? dx : dx - 1.05, cz2 = hor ? dz - 1.05 : dz;
      const cface = Math.atan2(dx - cx2, dz - cz2);
      if (!kitPiece(k, "chair", cx2, cz2, cface, null, 0.7) && k.put(cx2, 0.45, cz2, 0.45, 0.9, 0.45, 0x2a2f37, 0.7))
        k.seatAt(cx2, cz2, cface, "chair");   // face the desk
    }
  }

  // ---- INTERIOR_ROOMPLAN — THE LAYOUT PLANNER AS A FURNITURE SET -----------
  // world/roombuild.js (CBZ.roomPlan / CBZ.roomFurnish) is a complete,
  // constraint-checked interior planner — real circulation widths, chair
  // pull-out, sofa-to-screen distance, and a flood fill from the doorway that
  // DROPS any piece whose propuse entry point it cannot reach — and it had ZERO
  // callers anywhere in the repo. It is a drop-in peer of the sets above: same
  // building-local rect, same `b`, same Y. Two things it buys that a set cannot:
  // the pieces come from CBZ.furnish, so every seat is filed with REAL cushion
  // geometry (the sets' own k.seatAt files none, which is what puts them in
  // propUseAudit().noGeom and gives the legacy squat pose), and a bed's
  // headboard is placed against a wall by construction rather than by the
  // author remembering.
  //
  // EVERY CALL SITE KEEPS ITS SHIPPED SET behind the null return, so flag-off
  // (or a build without roombuild.js) is byte-identical to today.
  function planSet(b, Y, rect, prog, door, tone) {
    if (CBZ.CONFIG.INTERIOR_ROOMPLAN === false || !CBZ.roomFurnish) return null;
    if (!(rect.x1 - rect.x0 > 2.2) || !(rect.z1 - rect.z0 > 2.2)) return null;
    let p = null;
    try {
      p = CBZ.roomFurnish({ x0: rect.x0, x1: rect.x1, z0: rect.z0, z1: rect.z1, y: Y }, prog, {
        box: b.lbox, ox: b.ox != null ? b.ox : 0, oz: b.oz != null ? b.oz : 0,
        // the building's own aisle / stair-strip / lift-chase predicate. Without
        // it the planner furnishes the doorway it is supposed to keep clear.
        clear: b.clearFloorPoint || null,
        door: door || null,
        // DETERMINISM, and it carries the monotony doctrine: the seed is the
        // BUILDING's origin and nothing else, so every storey of one tower plans
        // the identical flat (which is the point) and two towers do not.
        seed: (Math.round(b.ox || 0) * 401) ^ (Math.round(b.oz || 0) * 733),
        tone: tone || "warm",
      });
    } catch (e) { p = null; }
    return (p && p.pieces && p.pieces.length) ? p : null;
  }
  // The planner places FURNITURE; a screen on a wall is architecture, and its
  // `lounge` program deliberately draws none. Put one back on the wall the sofa
  // it just placed is actually looking at — the same three boxes setLiving uses,
  // in the same buckets — so a planned living room is never poorer than the set.
  function planMediaWall(b, Y, rect, plan) {
    let s = null;
    for (let i = 0; i < plan.pieces.length; i++) if (plan.pieces[i].tag === "sofa") { s = plan.pieces[i]; break; }
    if (!s) return;
    const fx = Math.round(Math.sin(s.yaw)), fz = Math.round(Math.cos(s.yaw));
    if (!fx && !fz) return;
    const across = Math.min(fx ? (rect.z1 - rect.z0) : (rect.x1 - rect.x0), 3.2) - 0.6;
    if (across < 1.4) return;
    const wx = fx > 0 ? rect.x1 : fx < 0 ? rect.x0 : s.x;
    const wz = fz > 0 ? rect.z1 : fz < 0 ? rect.z0 : s.z;
    const ccx = wx - fx * 0.34, ccz = wz - fz * 0.34;
    if (b.clearFloorPoint && !b.clearFloorPoint(ccx, ccz, 0.5)) return;
    b.lbox(ccx, Y + 0.4, ccz, fx ? 0.5 : across, 0.8, fx ? across : 0.5, 0x2a2f37, { cast: false });
    // A SCREEN NEEDS A WALL. When the sofa is looking at the CURTAIN WALL — the
    // premium layout, and the one this plate produces most often — hanging a
    // panel there would put a television in the window, which is the exact class
    // of "nobody chose this" the whole pass is against. The console stays (a low
    // sideboard under the glass is what is actually there); the screen does not.
    const wt = b.wt != null ? b.wt : 0.4;
    const onFacade = fx ? (Math.abs(wx) > b.w / 2 - wt - 0.9) : (Math.abs(wz) > b.d / 2 - wt - 0.9);
    if (onFacade) return;
    b.lbox(wx - fx * 0.2, Y + 1.4, wz - fz * 0.2, fx ? 0.1 : across - 0.6, 1.1, fx ? across - 0.6 : 0.1,
      0x14171c, { cast: false });
    // The sofa is opposite the wall direction, so move glass farther INTO the
    // room (-facing), beyond the backing's visible face.
    const screenOff = 0.2 + 0.05 + SCREEN_GAP + 0.025;
    b.lbox(wx - fx * screenOff, Y + 1.4, wz - fz * screenOff,
      fx ? 0.05 : across - 0.9, 0.85, fx ? across - 0.9 : 0.05,
      0x39516a, { emissive: 0x39516a, ei: 0.4, cast: false });
    const o1 = screenOff + 0.026;
    if (CBZ.tv && CBZ.tv.spot && b.group) CBZ.tv.spot({ host: b.group, x: wx - fx * o1, y: Y + 1.4, z: wz - fz * o1, nx: -fx, nz: -fz, w: across - 0.66, h: 1.04, kind: "home" });
  }

  // ---- interior furnishing ------------------------------------------------
  // A real, kind-specific room: a back COUNTER (placed by the caller) gets a
  // register; wall SHELVES/cases are stocked with kind-appropriate props; a
  // floor mat + an emissive ceiling strip give the room a lit feel. Everything
  // is gated by b.clearFloorPoint so the door->stair aisle stays walkable, and
  // only large pieces collide (decor is non-solid so you can brush past it).
  //
  // Local axis convention (matches makeBuilding & the caller's counter math):
  //   IN  = direction from door into the room  =  (door.nx, door.nz)
  //   the BACK wall sits at  IN*roomHalf;  side walls run along the TANGENT.
  function furnishInterior(b, kind, door) {
    return bounded(b, "shop:" + kind, function () { return furnishInteriorBody(b, kind, door); });
  }
  function furnishInteriorBody(b, kind, door) {
    // a public building whose rooms city/civic_rooms.js plans (the fit-out
    // builds them at the door): nothing is stood here
    if (b._civicRoom) { if (CBZ.civicRoomEager) CBZ.civicRoomEager(b, kind); return null; }
    // the trap house's rooms are city/fitout_gang.js's (CBZ.trapPlan): no
    // shop ceiling panels, no till on a back-wall counter that is not there
    if (b._trapPlan) return null;
    const W = b.w, D = b.d, FHl = b.FH;
    const inx = door.nx, inz = door.nz;            // inward unit (one axis is 0)
    const tx = -inz, tz = inx;                     // tangent (perpendicular) unit
    const along = Math.abs(inx) > 0.5;             // door faces ±X → room spans Z
    const halfIn = (along ? W : D) / 2;            // distance door-wall→centre along IN
    const halfTan = (along ? D : W) / 2;           // half-width along the tangent

    // place a (lx,lz) point: `inDepth` from the door wall along IN, `lat`
    // sideways along the tangent. Returns null if it lands on the aisle/stairs.
    function pt(inDepth, lat, pad) {
      const lx = inx * (-halfIn + inDepth) + tx * lat;
      const lz = inz * (-halfIn + inDepth) + tz * lat;
      if (b.clearFloorPoint && !b.clearFloorPoint(lx, lz, pad == null ? 0.7 : pad)) return null;
      return { x: lx, z: lz };
    }
    // THE FLOOR IS AT GF, NOT AT 0. Every height in this dresser was authored
    // as if the ground floor were y = 0, but the foundation slab's top is 0.14
    // and the fit-out lays the finished floor 6 cm over it (0.20), so every
    // table, bench, bed, stool and booth in every shop stood 20 cm INTO the
    // floor (a booth "cushion at 0.44" sat 24 cm off the tiles). box() and the
    // kit bridge now stand everything on GF; the few direct b.lbox calls below
    // that are floor-relative add it themselves.
    const GF = groundTop(b) + 0.06;
    // a box whose footprint we orient with the tangent (w = across-aisle span)
    function box(p, y, across, h, deep, col, o) {
      const bw = along ? deep : across, bd = along ? across : deep;
      return b.lbox(p.x, y + GF, p.z, bw, h, bd, col, o);
    }
    function decor(p, y, across, h, deep, col) { return box(p, y, across, h, deep, col, { cast: false }); }
    function solidBox(p, y, across, h, deep, col) { return box(p, y, across, h, deep, col, { solid: true, cast: false }); }
    function glow(p, y, across, h, deep, col, ei) { return box(p, y, across, h, deep, col, { emissive: col, ei: ei || 0.5, cast: false }); }
    // PROPS_PURPOSE anchors for the seats/beds this dresser places (ground
    // floor; world = building-local + b.ox/b.oz). Feature-detected no-ops.
    const abx = b.ox != null ? b.ox : 0, abz = b.oz != null ? b.oz : 0;
    // `cushion` (optional) is propuse.js's `geom` — the cushion top above this
    // floor. Pass it ONLY where the mesh drawn just above really does put its
    // sitting surface there; a declared height that disagrees with the box
    // buries the body in the furniture, which is why propSeatRef refuses to
    // infer one from the kind. Every site below that passes one had its boxes
    // rebuilt to the real height in the same edit.
    function seatP(p, face, kind, cushion) {
      if (p && CBZ.propRegisterSeat)
        CBZ.propRegisterSeat(abx + p.x, GF, abz + p.z, face, kind, null,
          cushion != null ? { cushion: cushion, floorBelow: 0 } : null);
    }
    function bedP(p, hx, hz, len, topY) { if (p && CBZ.propRegisterBed) CBZ.propRegisterBed(abx + p.x, GF, abz + p.z, hx, hz, len, topY + GF, "bed", null); }
    // THE KIT BRIDGE for this dresser: hand a piece to city/furniture.js and it
    // draws through the SAME b.lbox every box here uses (so it batch-folds and
    // rides the interior clamp) and files its own anchor WITH geometry. `p` is
    // already aisle-gated by pt(); null p, no kit or an unknown verb returns
    // null, which is the `if (!kitP(...)) { …old boxes… }` degrade path.
    function kitP(name, p, yaw, o) {
      const F = CBZ.furnish;
      if (!p || !F || typeof F[name] !== "function" || typeof b.lbox !== "function") return null;
      const oo = { box: b.lbox, ox: abx, oz: abz };
      if (o) for (const kk in o) if (oo[kk] === undefined) oo[kk] = o[kk];
      // chairs and stools are LOOSE in the shell (furniture.js makeLoose): a
      // body you shove and knock over, on the building's own collider ledger
      if (oo.loose === undefined && b.group && b.group.isObject3D && Array.isArray(b.colliders)) oo.loose = { parent: b.group, ledger: b.colliders, mode: "city" };
      try { return (name === "lamp") ? F.lamp(p.x, GF, p.z, oo) : F[name](p.x, GF, p.z, yaw, oo); }
      catch (e) { return null; }
    }
    // a point offset from `p` by `d` metres along the TANGENT (+ = the +t side)
    // and `e` metres along IN — the two axes this whole dresser is written in.
    function off(p, d, e) { return { x: p.x + tx * d + inx * (e || 0), z: p.z + tz * d + inz * (e || 0) }; }

    // ---- CEILING FIXTURES, AS THE STREET SEES THEM ----------------------------
    // The walk-in fit-out (fitout_work.js) hangs the real troffer grid and bakes
    // its light the moment you are near; these are what the storefront glass
    // shows before that. They used to be trade-COLOURED glowing slabs hanging
    // 7 cm under the ceiling line (green in the gun store, teal in the phone
    // shop, cyan over the security desk) plus a third emissive strip across the
    // room: lights nobody installs. Now: flush 600 x 1200 panels in neutral shop
    // white on a real module, 2 mm above the fit-out's ceiling plane so the real
    // grid covers them once it builds. Only the bar and the casino keep a
    // coloured wash, because that is what a bar's lighting is.
    // (Also deleted from here: a per-trade floor-tint slab drawn at y 0..0.04,
    // INSIDE the 0.14-topped foundation slab and so never once visible, and a
    // door mat whose own aisle gate always refused it. fitout_work.js lays the
    // real floor and the real entrance mat.)
    {
      const NIGHT = { bar: [0xe85d8a, 0.6], casino: [0xc9a227, 0.62] };
      const fx = NIGHT[kind] || [0xf4f1e6, 0.55];
      const fyc = FHl - 0.205;
      for (const dIn of [halfIn * 0.55, halfIn, halfIn * 1.45]) {
        for (const lat of [-halfTan * 0.35, halfTan * 0.35]) {
          const p = pt(dIn, lat, 0.3); if (!p) continue;
          b.lbox(p.x, fyc, p.z, along ? 1.2 : 0.6, 0.01, along ? 0.6 : 1.2, fx[0], { emissive: fx[0], ei: fx[1], cast: false });
        }
      }
    }

    // ---- THE TILL on the counter the caller placed ------------------------------
    // A POS terminal built like one: a cash drawer, a stem, a screen turned to the
    // clerk, a receipt printer with its paper curl. It was a 0.7 x 0.28 slab with
    // a glowing strip in the trade's accent colour. It stands on the fit-out's
    // worktop (1.24) or, where a flagship file owns the counter, on the bare
    // counter top (1.20).
    const FLAG_COUNTER = { guns: 1, jewelry: 1, pawn: 1, bank: 1, casino: 1, realtor: 1, carlot: 1, chop: 1, clothing: 1, raceway: 1 };
    // (A bank with a strongroom has no back-wall counter: that spot is INSIDE
    //  the strongroom, and this till stood in there on a counter of its own.
    //  city/bank.js CBZ.bankPlan lays the branch out and its teller line has
    //  a screen and a drawer per window. Nor in a planned shop,
    //  CBZ.shopRoomPlan: its counter is not on this line any more and its own
    //  file stands the till. This one hung in mid-air at the far end of the gun
    //  shop's hall.)
    const bankPlan = (kind === "bank" && CBZ.bankPlan) ? CBZ.bankPlan(b) : null;
    // (Casinos build their own cashier cage counter + till in front of their BOH
    //  partition via storeFixtureKit.till; a generic POS at 2.8 m off the back wall
    //  would float inside the back-of-house count room.)
    const regP = (bankPlan || b.shopPlan || kind === "casino") ? null : (pt(2 * halfIn - 2.8, -0.7, 0.4) || pt(2 * halfIn - 2.8, 0, 0.4));
    if (regP) {
      const TOP = (FLAG_COUNTER[kind] ? 1.2 : 1.24) - GF;                          // decor() adds GF back
      decor(regP, TOP + 0.05, 0.42, 0.1, 0.4, 0x2a2d31);                          // cash drawer
      decor(regP, TOP + 0.103, 0.36, 0.006, 0.3, 0x3a3e44);                      // drawer lid seam
      decor(off(regP, 0, 0.13), TOP + 0.19, 0.05, 0.18, 0.05, 0x3a3e44);         // stem
      decor(off(regP, 0, 0.13), TOP + 0.38, 0.36, 0.25, 0.035, 0x1d1f22);        // screen housing
      glow(off(regP, 0, 0.15), TOP + 0.38, 0.31, 0.2, 0.006, 0x9ec3d4, 0.32);    // the screen, facing the clerk
      decor(off(regP, 0.34, 0.06), TOP + 0.065, 0.15, 0.13, 0.2, 0x34383e);      // receipt printer
      decor(off(regP, 0.34, -0.02), TOP + 0.132, 0.08, 0.004, 0.06, 0xf4f2ea);   // paper curl
      // exact world faceplate of the cash drawer (slides out toward the clerk along +in)
      b.registerPos = {
        x: abx + regP.x + inx * 0.20,
        y: TOP + 0.05 + GF,
        z: abz + regP.z + inz * 0.20,
        outX: inx, outZ: inz,
        width: 0.42, height: 0.10, depth: 0.36,
      };
      if (CBZ.cityRegisterPoint) {
        CBZ.cityRegisterPoint(b.registerPos.x, b.registerPos.y, b.registerPos.z, inx, inz,
          { width: 0.42, height: 0.10, depth: 0.36 });
      }
    }

    // (DELETED: wallShelves / stockRow / recordStock / baseClutter. The wall
    //  shelves asked for 0.8 m of clearance from the very wall they hugged, so
    //  their gate never once passed and none of the painted 22 cm "goods" cubes
    //  meant to stand on them was ever drawn; the potted plant and the waste bin
    //  had the same gate problem; the one piece of it that did land was a third
    //  glowing ceiling strip. A shop's shelving, goods, cooler and coffee station
    //  are city/storegoods.js; its plant, bin, floor and troffers are
    //  fitout_work.js.)

    // ---- BACK-OF-HOUSE WALL: the bank and the civic halls only ----------------
    // A public counter hall is backed by offices the public never sees; a full-
    // height SOLID wall runs across the room at backDepth with a doorway, and the
    // back band holds a small office (setBackroom).
    //
    // IT USED TO RUN ACROSS EVERY SHOP, and in a shop it stood IN FRONT of the
    // counter: backDepth is 5.5 m off the back wall, the counter 2.8 m off it,
    // so the till, the clerk, the gun store's rack wall and the jeweller's vault
    // case were all shut in a 5.5 m strip you reached through a 1.7 m hole in a
    // grey partition. A shop's stockroom is a room BESIDE the counter, which is
    // what fitout_work.js's buildStockroom stands whenever this wall is absent.
    // NOT THE BANK. Its back of house is the strongroom city/bank.js stands
    // rd (<= 4.6 m) off the back wall, with the tellers in front of it. This
    // wall at 5.5 m stood a metre in FRONT of that partition, so the vault door
    // (offset 2.2 m to one side) was walled in behind solid plaster with only
    // the centred doorway into the gap, and the teller line and the manager
    // were squeezed into a 1 m slot between two walls.
    const BACK_OF_HOUSE = { bank: 1, cityhall: 1, courthouse: 1, federal: 1, cityannex: 1, postoffice: 1, dmv: 1, library: 1 };
    const vaultBack = kind === "bank" && !(CBZ.CONFIG && CBZ.CONFIG.BANK_VAULT_V1 === false);
    const backWalled = !!BACK_OF_HOUSE[kind] && !vaultBack && (2 * halfTan) >= 8 && (2 * halfIn) >= 13;
    if (backWalled) {
      const WALLH = FHl - 0.05;
      const backDepth = 2 * halfIn - 5.5;            // wall sits ~5.5u in front of the back wall
      const pad = 0.14;
      // Collect reserved rects (stair core, landing, shaftRects) so the BOH
      // partition never slices through a stair core or shaft.
      const resRects = [];
      if (Array.isArray(b.shaftRects)) {
        for (let ri = 0; ri < b.shaftRects.length; ri++) if (b.shaftRects[ri]) resRects.push(b.shaftRects[ri]);
      }
      if (b.stairPlan) {
        const sp = b.stairPlan;
        for (const r of [sp.rect, sp.hole, sp.mouth]) if (r) resRects.push(r);
      }
      const cuts = [];
      const depLo = backDepth - PWT / 2 - pad, depHi = backDepth + PWT / 2 + pad;
      for (let ri = 0; ri < resRects.length; ri++) {
        const r = resRects[ri];
        if (r.x0 == null || r.x1 == null || r.z0 == null || r.z1 == null) continue;
        const dA = r.x0 * inx + r.z0 * inz + halfIn, dB = r.x1 * inx + r.z1 * inz + halfIn;
        const d0 = Math.min(dA, dB), d1 = Math.max(dA, dB);
        if (d1 <= depLo || d0 >= depHi) continue;
        const lA = r.x0 * tx + r.z0 * tz, lB = r.x1 * tx + r.z1 * tz;
        cuts.push([Math.min(lA, lB) - pad, Math.max(lA, lB) + pad]);
      }
      // doorway centred (lat 0) — shift away from a core if the core cuts the center gap
      const gapW = 1.7, segHalf = halfTan;
      let gapLat = 0;
      const gapHits = function (g) {
        for (let ci = 0; ci < cuts.length; ci++) {
          if (g + gapW / 2 > cuts[ci][0] && g - gapW / 2 < cuts[ci][1]) return true;
        }
        return false;
      };
      if (gapHits(gapLat)) {
        const maxLat = Math.max(0, segHalf - gapW / 2 - 0.4);
        for (const shift of [2.0, -2.0, 3.5, -3.5, 5.0, -5.0]) {
          if (Math.abs(shift) <= maxLat && !gapHits(shift)) { gapLat = shift; break; }
        }
      }
      const gapClear = !gapHits(gapLat);
      let spans = gapClear
        ? [[-segHalf, gapLat - gapW / 2], [gapLat + gapW / 2, segHalf]]
        : [[-segHalf, segHalf]];
      for (let ci = 0; ci < cuts.length; ci++) {
        const c0 = cuts[ci][0], c1 = cuts[ci][1], next = [];
        for (let si = 0; si < spans.length; si++) {
          const s0 = spans[si][0], s1 = spans[si][1];
          if (s1 <= c0 || s0 >= c1) { next.push(spans[si]); continue; }
          if (s0 < c0) next.push([s0, c0]);
          if (s1 > c1) next.push([c1, s1]);
        }
        spans = next;
      }
      const sh = b.group && b.group.userData && b.group.userData.bld;
      const pushBOHKeep = function (x0, x1, z0, z1) {
        const entry = { x0: x0, x1: x1, z0: z0, z1: z1, local: true, pad: 0.22 };
        const kc = b.keepClear || (b.keepClear = []);
        kc.push(entry);
        if (sh && sh !== b) {
          const skc = sh.keepClear || (sh.keepClear = []);
          if (skc !== kc) skc.push(entry);
        }
      };
      // (finished with the hall's other walls when it is fitted out: the two beside the doorway are one wall with a doorway in it, and
      //  a wall that stops short of the stair core is finished up to it)
      if (CBZ.stoodWall) {
        const put = function (a0, a1, gaps) {
          const short = function (v, e) { return cuts.some(function (c) { return Math.abs(v - c[e > 0 ? 0 : 1]) < 0.01; }) ? v + e * (pad - 0.09) : v; }, c = inx * (-halfIn + backDepth) + inz * (-halfIn + backDepth), q = tx + tz;
          const e0 = short(a0, -1) * q, e1 = short(a1, 1) * q;
          CBZ.stoodWall(b, { axis: along ? "z" : "x", at: c, t: PWT, lo: Math.min(e0, e1), hi: Math.max(e0, e1), top: WALLH, gaps: gaps.map(function (g) { return { c: g * q, w: gapW, h: WALLH - 0.36 - groundTop(b) }; }) });
        };
        const wide = spans.filter(function (q) { return q[1] - q[0] >= 0.2; }), l = gapClear && wide.find(function (q) { return Math.abs(q[1] - (gapLat - gapW / 2)) < 0.01; }), r = gapClear && wide.find(function (q) { return Math.abs(q[0] - (gapLat + gapW / 2)) < 0.01; });
        for (const q of wide) if (q === l && r) put(l[0], r[1], [gapLat]); else if (!(q === r && l)) put(q[0], q[1], []);
      }
      for (let s = 0; s < spans.length; s++) {
        const a0 = spans[s][0], a1 = spans[s][1]; if (a1 - a0 < 0.2) continue;
        const latC = (a0 + a1) / 2, len = a1 - a0;
        const lx = inx * (-halfIn + backDepth) + tx * latC;
        const lz = inz * (-halfIn + backDepth) + tz * latC;
        const bw = along ? PWT : len, bd = along ? len : PWT;
        b.lbox(lx, WALLH / 2, lz, bw, WALLH, bd, PCOL, KITWALL);
        pushBOHKeep(lx - bw / 2, lx + bw / 2, lz - bd / 2, lz + bd / 2);
      }
      // lintel over the doorway (only when the doorway itself is clear of any core)
      if (gapClear) {
        const llx = inx * (-halfIn + backDepth) + tx * gapLat, llz = inz * (-halfIn + backDepth) + tz * gapLat;
        const lbw = along ? PWT : gapW, lbd = along ? gapW : PWT;
        b.lbox(llx, WALLH - 0.18, llz, lbw, 0.36, lbd, PCOL, KITWALL);
        pushBOHKeep(llx - lbw / 2, llx + lbw / 2, llz - lbd / 2, llz + lbd / 2);
      }
      // BACK-OFFICE fill behind the wall (setBackroom: one desk + one shelf). The
      // back band runs from the partition (backDepth) to the back wall, across the
      // tangent — convert those IN-frame corners to a building-local axis rect.
      const k = roomKit(b, groundTop(b));
      const cA = [inx * (-halfIn + backDepth) + tx * (-(halfTan - 0.5)), inz * (-halfIn + backDepth) + tz * (-(halfTan - 0.5))];
      const cB = [inx * (-halfIn + (2 * halfIn - 0.8)) + tx * (halfTan - 0.5), inz * (-halfIn + (2 * halfIn - 0.8)) + tz * (halfTan - 0.5)];
      setBackroom(k, { x0: Math.min(cA[0], cB[0]), x1: Math.max(cA[0], cB[0]), z0: Math.min(cA[1], cB[1]), z1: Math.max(cA[1], cB[1]) });
    }
    // a screen or panel HUNG ON THE BACK WALL behind the clerk (the TV wall,
    // the CCTV bank): no floor gate, 3 cm proud of the inner back face.
    const Bwall = 2 * halfIn - (b.wt != null ? b.wt : WT);
    function backWallBox(lat, yC, wAcross, h, depth, col, o) {
      const dIn = Bwall - 0.03 - (o && o.off || 0) - depth / 2;      // (off: hung on the front of something that deep)
      const lx = inx * (-halfIn + dIn) + tx * lat, lz = inz * (-halfIn + dIn) + tz * lat;
      return b.lbox(lx, yC, lz, along ? depth : wAcross, h, along ? wAcross : depth, col, o || { cast: false });
    }

    // dispatch to the trade-specific dresser
    switch (kind) {
      case "guns": {
        // (Stylised two-box "rifles" on wall cabinets used to be dealt here, onto
        //  shelves whose clearance gate never let one stand: dead code, deleted.
        //  The gun wall is city/gunstore.js, hung with the real weapon models.)
        // (The two freestanding deco pistol-case islands + the deco ammo crates
        //  are CUT — space doctrine: gunstore.js stands the REAL counter case,
        //  rack wall, ammo crates and armor row on this lot, and the deco twins
        //  doubled all of it while pinching the counter approach.)
        break;
      }
      case "jewelry":
      case "pawn": {
        // (DELETED: wall cases of painted "gem" cubes that never placed, and the
        //  pawn shop's "junk pile", a plain 2.4 m grey box. jewelry.js stands
        //  the real vitrines; pawnshop.js stands the real pawned goods.)
        break;
      }
      case "bar":
      case "casino": {
        // CASINO: casino.js builds the whole gaming floor (felt tables with
        // seats, the slot bank, the bar corner, the cashier cage). The glowing
        // felt boxes and the four slot "cabinets" this dresser used to add were
        // a second, fake casino on the same floor: deleted.
        if (kind === "casino") break;
        // THE VELVET CLUB's whole interior (bar and back bar, stools, booths,
        // DJ booth, dance floor, lighting rig) is city/club.js. The eager copy
        // that used to stand here (glowing floor tiles under the slab, a
        // glowing mirror-ball cube, gate-refused booths, a DJ box with two cyan
        // squares) was a second club on the same floor: deleted.
        break;
      }
      case "food": {
        // (DELETED 2026-12-05: two booth tables a side by the front windows,
        //  the whole "dining room" of a 23 m hall. city/fitout_trades.js lays
        //  out the diner for real: booths down both walls, tables in the
        //  middle, the kitchen line behind the counter, the restrooms.)
        // (the diner's lit boards went the same way: city/fitout_rooms.js lightbox. A chowder house and a corner store are "food" too.)
        break;
      }
      // (bank, cityhall, courthouse, federal, cityannex, postoffice, dmv,
      //  library, firestation: DELETED. The public buildings are planned
      //  room by room (city/civic_rooms.js, city/downtown_rooms.js,
      //  city/civic_upper.js) and the bank is city/bank.js. What stood here
      //  was the crude set for a hall with no plan: three teller boxes with a
      //  sheet of glass each, a judge's bench and pews of slabs, a grid of
      //  boxes for PO boxes, rope posts as sticks, a detector arch of three
      //  boxes, shelves of coloured cubes, coats and boots as boxes on a
      //  locker slab and a square brass pole.)
      // (gym, barber, pharmacy, hospital: DELETED. The benches, the barber's stations, the dispensary and the ward beds are
      //  built with the rest of their rooms, city/fitout_trades.js and city/fitout_rooms.js.)
      case "drugs": {
        // trap house: a beat couch, a low table with baggies, stash shelves
        const cp = pt(2 * halfIn - 4.0, halfTan - 1.7, 0.9);
        if (cp) {
          // THE BEAT COUCH IS THE KIT'S. It was two stacked slabs — a 0.65-top
          // "seat" with a 0.95-top "back" sharing one centreline — and two
          // undeclared "couch" anchors, so everybody who flopped on it squatted
          // in mid-air. F.sofa's long axis is its LATERAL axis and this couch's
          // runs on IN, so yaw (the way the sitters look) is -tangent: exactly
          // the face the old anchors already used. Same centre, same 2.4 length,
          // real 0.40 cushion, declared.
          const cface = Math.atan2(-tx, -tz);
          if (!kitP("sofa", cp, cface, { len: 2.4, tone: { cloth: 0x4a423a, frame: 0x3a352e } })) {
            decor(cp, 0.4, along ? 0.9 : 2.4, 0.5, along ? 2.4 : 0.9, 0x4a423a); decor(cp, 0.75, along ? 0.9 : 2.4, 0.4, along ? 2.4 : 0.9, 0x3a352e);
            // 2 SEATS along the couch (its long axis runs on the IN axis), both
            // facing the room centre (-tangent side).
            for (const e of [-0.6, 0.6]) seatP({ x: cp.x + inx * e, z: cp.z + inz * e }, cface, "couch");
          }
        }
        // THE TABLE IN FRONT OF THE COUCH, built like one. It was a 0.1 m slab
        // floating 0.35 m up with four painted 14 cm cubes on it ("baggies").
        // Now: a low coffee table on four legs standing on the finished floor
        // (0.20), a digital pocket scale with its lit readout, and clear baggies
        // with the product visible inside, the size baggies are.
        const tp = pt(2 * halfIn - 6.0, halfTan - 2.4, 0.9);
        if (tp) {
          const FL = 0, TT = FL + 0.44;                                                            // decor() stands it on GF
          decor(tp, TT - 0.02, 1.1, 0.04, 0.6, 0x3a2e24);                                         // top
          for (const e1 of [-1, 1]) for (const e2 of [-1, 1]) decor(off(tp, e1 * 0.5, e2 * 0.25), FL + 0.21, 0.045, 0.42, 0.045, 0x2a221b);
          decor(off(tp, -0.3, 0), TT + 0.012, 0.14, 0.024, 0.1, 0x2a2d31);                         // scale body
          decor(off(tp, -0.3, 0.012), TT + 0.026, 0.1, 0.004, 0.07, 0xb9bec4);                       // platter
          glow(off(tp, -0.3, -0.04), TT + 0.025, 0.06, 0.004, 0.016, 0x9fd8a0, 0.35);               // readout
          // (the five painted baggies on it are gone: product you could not
          //  take is not product. What the trap sells is sold over its counter.)
        }
        // (the "stash shelves" that used to follow never placed: deleted)
        break;
      }
      case "electronics": {
        // THE TV WALL behind the counter: three 55-inch sets hung on the back
        // wall, each a bezel with its picture a few mm proud. It used to be a
        // 3 m free-standing slab of teal glow at 2hi-1.8, i.e. between the
        // counter and where the clerk stands; plus a plain box "gadget island"
        // in the door-to-till aisle. (The wall shelving and its teal "screens"
        // never placed. The shelves are city/storegoods.js now.)
        // (DELETED 2026-12-03: the three sets were pictures on boxes you could
        //  not buy. The store's TVs are the real "Flat TV" on its shelves,
        //  city/storegoods.js: take one, pay for it or run.)
        break;
      }
      case "hardware": {
        // (DELETED: a plain box "island", four planks stacked in mid-aisle as
        //  "lumber" in front of the wall bays, a pegboard that glowed yellow and
        //  never passed its gate, and wall racks of painted cubes that never
        //  placed. The racks and their stock are city/storegoods.js; the tool
        //  pegboard is fitout_work.js's shopPegboard.)
        break;
      }
      case "gas": {
        // (DELETED: a 3 m block of pale-blue glow standing at the counter line as
        //  the "cooler", a plain box "snack endcap" in the middle of the
        //  door-to-till aisle, a box with an orange glowing top as the "coffee
        //  machine", and wall shelves that never placed. The gondolas, the
        //  reach-in cooler bank and the coffee station are city/storegoods.js.)
        break;
      }
      case "carlot":
      case "chop":
      case "realtor": {
        if (kind === "realtor") {
          // THE ESTATE AGENT'S OFFICE is city/realtor_office.js: a sales floor
          // inside the door (cards behind the shop glass, reception, a waiting
          // corner, agents' desks, the development model, a wall of listings),
          // then a wall, and behind it a glazed closing room, a kitchen, a
          // store and the principal's office. (What stood here: two brown
          // slabs with a white cube each for desks, a glowing green slab for
          // the listings board, three grey cubes on a board for the model,
          // and a SOLD sign whose own gate never let it stand.)
          if (CBZ.realtorOffice) CBZ.realtorOffice.furnish(b);
        } else {
          // car lot / chop shop SHOWROOM: a full display floor — a GRID of
          // turntable pads, each holding a DIFFERENT car from the catalog with a
          // name/price placard, so the dealership actually shows its inventory
          // instead of one lonely box. Spread across EVERY storey of the building
          // (showroomFloor is also called per-upper-floor by the city builder) so
          // every floor is full of cars. A parts/tyre wall keeps the trade read.
          // the chop shop is a working garage (city/modshop.js dresses it), not
          // a dealership: no turntables, no price placards
          if (kind === "carlot") showroomFloor(b, kind, door, 0, 0);   // ground floor = catalog start
        }
        break;
      }
      case "security": {
        // (a firm planned as rooms, b.shopPlan, has its monitoring wall behind
        //  its desk, city/shopplans.js: the shell's back wall is back of house)
        if (b.shopPlan && b.shopPlan.kind === "security") break;
        // THE CCTV BANK on the back wall behind the counter: six monitors in two
        // rows on a wall rail, wired to 6 distinct live multi-channel CCTV feeds!
        backWallBox(0, 1.72, 3.1, 0.038, 0.04, 0x2a2d31);                                 // wall rail (between the two rows, not behind them in their plane)
        for (let r = 0; r < 2; r++) for (let i = -1; i <= 1; i++) {
          const y = 1.5 + r * 0.44;
          const lat = i * 0.92;
          backWallBox(lat, y, 0.84, 0.4, 0.07, 0x16181b);
          backWallBox(lat, y, 0.76, 0.34, 0.016, 0x7f949e, { emissive: 0x7f949e, ei: 0.38, cast: false, off: 0.06 });
          if (CBZ.cctvAddScreen) {
            const dFront = Bwall - 0.03 - 0.076;
            const wx = (b.ox || 0) + inx * (-halfIn + dFront) + tx * lat;
            const wz = (b.oz || 0) + inz * (-halfIn + dFront) + tz * lat;
            CBZ.cctvAddScreen(wx, y, wz, -inx, -inz, { w: 0.74, h: 0.32, channel: r * 3 + (i + 1) });
          }
        }
        break;
      }
      // (raceway: the City Speedway's betting hall is city/downtown_rooms.js's
      //  plan. What stood here was three grey boxes with a sheet of glass on
      //  each for betting windows, a glowing slab for the odds board and a
      //  board for the track map; a shell the plan does not fit gets the
      //  counter alone, not that.)
      default: {
        // generic store: the whole sales floor (wall bays, gondola aisles, the
        // cooler bank) is city/storegoods.js. What stood here was one solid
        // 2.4 x 1.1 m grey box with four painted cubes on it as the "gondola".
      }
    }

    // ---- THE STRONGROOM, AND NOTHING ELSE --------------------------------
    // A shop floor used to be diced up by six trades' worth of fake sub-rooms:
    // fitting booths, an enclosed kitchen, hospital exam bays, a gym locker
    // room, a realtor's back office, a bank manager's glass cell. Every one of
    // them was a full-height (4.55 m) wall with NO collider — you walked
    // through the changing room to reach the till.
    //
    // OWNER: "i dont like interior walls unless they are intentional, aka ...
    // bank vault, but i like open space and theres a lot of unnecessary walls
    // rn." So they are gone. What survives is the ONE room on a shop floor
    // that has to be a room — the bank's strongroom, whose whole point is that
    // you cannot walk into it — and it is SOLID: a collider-backed wall the
    // heist has to go through, not around.
    function partAlong(inDepth, lat0, lat1, c) {
      const latC = (lat0 + lat1) / 2, len = Math.abs(lat1 - lat0);
      if (len < 0.2) return;
      const lx = inx * (-halfIn + inDepth) + tx * latC, lz = inz * (-halfIn + inDepth) + tz * latC;
      b.lbox(lx, (FHl - 0.05) / 2, lz, along ? PWT : len, FHl - 0.05, along ? len : PWT, c || PCOL, KITWALL);
    }
    // the same wall perpendicular (running INWARD) at a fixed tangent `lat`.
    function partIn(d0, d1, lat, c) {
      const dC = (d0 + d1) / 2, len = Math.abs(d1 - d0);
      if (len < 0.2) return;
      const lx = inx * (-halfIn + dC) + tx * lat, lz = inz * (-halfIn + dC) + tz * lat;
      b.lbox(lx, (FHl - 0.05) / 2, lz, along ? len : PWT, FHl - 0.05, along ? PWT : len, c || PCOL, KITWALL);
    }
    if ((2 * halfTan) >= 8 && (2 * halfIn) >= 13) {
      if (kind === "clothing") {
        // (DELETED: three 2.2 m curtain SLABS standing free on the shop floor as
        //  "fitting booths", no walls, no rail, nothing to stand in. The fitting
        //  room is clothingstore.js's, in a back corner, with its mirror.)
      } else if (kind === "food") {
        // THE PREP TABLE of the open kitchen behind the counter, built like one:
        // a stainless top at 0.9 m on four legs with an undershelf and a
        // splashback, standing against the side wall with its long side on the
        // wall, a cutting board and a hotel pan on it. It was a 1 m grey block
        // whose orientation flipped with the side the door was on.
        const FL = 0.2, Lg = 2.0, Dp = 0.72;
        const kd = 2 * halfIn - 3.0, kl = halfTan - (b.wt != null ? b.wt : WT) - Dp / 2 - 0.03;
        const kp = { x: inx * (-halfIn + kd) + tx * kl, z: inz * (-halfIn + kd) + tz * kl };
        if (!b.clearFloorPoint || b.clearFloorPoint(kp.x, kp.z, Dp / 2 - 0.05)) {
          const STEEL = 0xb9bfc4;
          const kb = function (dl, de, y, sl, h, si, col) {        // (lat off, in off, centre y, lat size, h, in size)
            const q = off(kp, dl, de);
            b.lbox(q.x, y, q.z, along ? si : sl, h, along ? sl : si, col, { cast: false });
          };
          kb(0, 0, FL + 0.885, Dp, 0.03, Lg, STEEL);                                              // top
          kb(Dp / 2 - 0.01, 0, FL + 1.0, 0.02, 0.2, Lg, STEEL);                                  // splashback (wall side)
          kb(0, 0, FL + 0.19, Dp - 0.08, 0.02, Lg - 0.08, 0x9aa0a6);                             // undershelf
          for (const e1 of [-1, 1]) for (const e2 of [-1, 1]) kb(e1 * (Dp / 2 - 0.04), e2 * (Lg / 2 - 0.04), FL + 0.435, 0.04, 0.87, 0.04, 0x9aa0a6);
          kb(-0.05, -0.45, FL + 0.91, 0.3, 0.02, 0.45, 0xd8c3a0);                                // cutting board
          kb(-0.02, 0.35, FL + 0.935, 0.32, 0.065, 0.52, 0xc9cfd4);                              // hotel pan
          kb(-0.02, 0.35, FL + 0.972, 0.29, 0.004, 0.49, 0x8e3b24);                              // what is in it
        }
      } else if (kind === "bank") {
        // (DELETED: two full-height partitions that walled off a back corner as
        //  "the strongroom". The strongroom is city/bank.js's room, somewhere
        //  else on the back wall; these walled nothing, with no door, across
        //  the corner the shell keeps for its stair core.)
        // A bank laid out in rooms (city/bank.js CBZ.bankPlan, the full plan)
        // has its officers' desks in the hall and a manager's office of its
        // own. A small branch on the short plan keeps the one desk against the
        // side wall of its hall.
        const od = (bankPlan && (bankPlan.full || bankPlan.mid)) ? null : pt(6.6, -(halfTan - 1.05), 0.8);
        if (od) {
          decor(od, 0.4, 0.8, 0.8, 1.6, 0x6b4a2a);                   // the ONE desk (long side on the wall)
          glow({ x: od.x, z: od.z }, 0.95, 0.08, 0.3, 0.5, 0x5b8bff, 0.5);   // desk screen (seated on the 0.8 desktop)
          const oc = pt(6.6, -(halfTan - 2.05), 0.7);
          // the office chair: a kit chair (real 0.45 cushion, declared) instead
          // of a 0.9-tall block whose "seat" was the top of a waist-high post.
          if (oc && !kitP("chair", oc, Math.atan2(-tx, -tz))) {
            decor(oc, 0.45, 0.45, 0.9, 0.45, 0x2a2f37); seatP(oc, Math.atan2(-tx, -tz), "chair");   // chair faces the desk
          }
        }
      } else if (kind === "hospital") {
        // CURTAINED exam bays along one side wall — a row of beds down an open
        // ward, which is what a curtain is for. The corridor wall and the three
        // bay dividers that used to enclose them were full-height and
        // walk-through: three fake rooms on every hospital lot in the world.
        // Each is the kit's clinic bed (frame, mattress, pillow, a declared
        // sleep anchor), not the 0.5 m white slab it used to be.
        const lat = halfTan - 1.8;
        for (let i = 0; i < 3; i++) {
          const d = 6.0 + i * 3.2; if (d > 2 * halfIn - 5.0) break;
          const bp = pt(d - 1.4, lat, 0.8);
          if (bp) kitP("bed", bp, Math.atan2(inx, inz), { len: 1.9, wide: 0.8, tone: "clinic" });
        }
      } else if (kind === "gym") {
        // a bank of LOCKERS against the back wall. The two partitions that used
        // to wall the corner off were walk-through; the lockers themselves are
        // the read, and now the whole floor is one room you can cross.
        // It was four 2.2 m blocks standing 1.85 m OFF the back wall in a row.
        // Now: the kit's steel lockers (door faces, handles, one collider) with
        // their backs on the back wall, in the + corner (the fit-out's
        // stockroom prefers the - corner for a gym).
        const wIn = b.wt != null ? b.wt : WT;
        for (let i = 0; i < 2; i++) {
          const lat = (halfTan - wIn) - 0.4 - 1.26 / 2 - i * 1.3;
          const dIn = 2 * halfIn - wIn - 0.26;
          const lp2 = { x: inx * (-halfIn + dIn) + tx * lat, z: inz * (-halfIn + dIn) + tz * lat };
          if (b.clearFloorPoint && !b.clearFloorPoint(lp2.x, lp2.z, 0.2)) continue;
          kitP("locker", lp2, Math.atan2(-inx, -inz), { n: 3 });
        }
      } else if (kind === "realtor") {
        // (the estate agent's back rooms are real rooms now, with solid walls
        //  and doors: city/realtor_office.js, called from the switch above.
        //  The lone desk that stood here in a back corner went with the hall.)
      }
    }
    return null;        // (no flavour-word shoplift shelves any more: storegoods.js sells the real stock)
  }

  // a small accent colour per trade (register screen / glow tint)
  function kindAccent(kind) {
    const A = { guns: 0x7ed957, jewelry: 0xffe08a, pawn: 0xffe08a, bar: 0xe85d8a, bank: 0x5b8bff,
      food: 0xff9e6b, gym: 0x66d9c0, clothing: 0xc792ea, drugs: 0x4caf6e, electronics: 0x39d0c0, pharmacy: 0x2f8a5a,
      hardware: 0xffd166, hospital: 0xff6b6b, gas: 0xe24b4b, security: 0x49a0c0, casino: 0xc9a227,
      barber: 0x6bb6ff, realtor: 0x4fd0a0, carlot: 0xe88a3c, chop: 0xd0a23c, cityhall: 0xd8dde8 };
    if (A[kind] != null) return A[kind];
    // the civic trades (courthouse/federal/library/...) carry their own accents
    if (CBZ.CIVIC_ACCENT && CBZ.CIVIC_ACCENT[kind] != null) return CBZ.CIVIC_ACCENT[kind];
    return 0x9fd8ee;
  }

  // public hook (and back-compat wrapper) — every shop building gets dressed
  /* FURNISHED LATER, AS ONE WALKS UP: a shop whose furniture is long hands its parts over here (CBZ.furnishLater) and they follow, one a
     piece, within the same walls' rule as the rest. */
  function* shopSteps(b, lot, door) {
    const later = CBZ.furnishLater = []; try { furnishShop(b, lot, door); } finally { CBZ.furnishLater = null; }
    const kind = (b.shop && b.shop.kind) || lot.kind || "shop";
    for (const it of later) for (let r = { done: false }; !r.done;) { yield; bounded(b, "shop:" + kind, function () { try { r = it.next(); } catch (e) { r = { done: true }; console.error("[" + kind + "]", e); } }); }
  }
  function furnishShop(b, lot, door) {
    const kind = (lot.building && lot.building.shop && lot.building.shop.kind) || (lot.kind) || "store";
    furnishInterior(b, kind, door);
    // lot.building is a shallow clone made before furnishShop runs — carry over
    // the exact POS register coordinates so CBZ.cityRegisters aligns cleanly.
    if (b && b.registerPos && lot && lot.building) lot.building.registerPos = b.registerPos;
  }
  CBZ.cityFurnishInterior = function (b, kind, door) { furnishInterior(b, kind, door); };

  /* THE LISTED HOME ON A TOWER'S TOP STOREY IS A FLAT ON THAT FLOOR, not the
     whole 27 m plate. The storey is a corridor of flats like the ones under
     it (interior_programs.js "residential"); one of them, a run of bays for
     the bigger rungs of the ladder, is the home, and it gets a floor plan of
     its own (city/house_plan.js furnishUnit: entry, living room and kitchen,
     bedrooms, a bathroom) and the house fit-out. A plate that cannot be a
     corridor of flats keeps the whole-plate dressing below. */
  function furnishHome(b, rng, tier, baseY, lot) {
    b.resBlock = true;                 // flats from the ground up (city/res_plan.js plans its halls round its lift)
    const HK = CBZ.cityHouse;
    if (HK && HK.furnish && (baseY || 0) <= 1 && (b.storeys | 0) <= 1 && interiorsV2() && CBZ.CONFIG.INTERIOR_COHERENCE_V1 !== false) {
      let hp = null;
      try { hp = HK.furnish(b, lot || null); } catch (e) { hp = null; }
      if (hp) return;
    }
    if (HK && HK.furnishUnit && interiorsV2() && CBZ.CONFIG.INTERIOR_COHERENCE_V1 !== false && baseY > 1) {
      const t = (tier && tier.tier) || 1;
      let res = null;
      try { res = dressFloorWith(b, baseY, "residential", { home: { bays: t >= 4 ? 3 : t >= 3 ? 2 : 1 } }); } catch (e) { res = null; }
      if (res) {
        if (res.beds && res.beds.length) declareResidents(b, res.beds);
        if (res.home) { try { HK.furnishUnit(b, lot || null, res.home); } catch (e) { if (window.console) console.warn("[home flat]", e); } }
        return;
      }
    }
    return bounded(b, "home", function () { return furnishHomeBody(b, rng, tier, baseY); });
  }
  function furnishHomeBody(b, rng, tier, baseY) {
    // a real living space dressed to the home's TIER so each rung of the ladder
    // feels DISTINCT and lived-in — a bare studio at the bottom, a richly
    // appointed aerie near the top. Every piece is gated by clearFloorPoint so the
    // door->stair aisle never gets blocked. Draw-call-cheap: higher tiers add a
    // handful more cached-material boxes, not a denser per-floor furnish.
    //   t1 studio : bed, kitchenette, one chair, a lamp, a rug, basic art.
    //   t2 flat   : + a real couch + coffee table + TV, a bookshelf, a plant.
    //   t3 loft   : + a dining set, a media console, area rugs, more greenery/art.
    //   t4 aerie  : + premium finishes — a sectional, a bar cart, statement art,
    //               accent uplighting, a console table — the "glass perch" look.
    // `baseY` (the furnishPenthouse pattern) lifts the whole dressing onto an
    // upper floor — the listed home lives at home.floorY (the top storey), so
    // the tier furnishing goes WHERE the tour/elevator actually lands.
    const W = b.w, D = b.d, FHl = b.FH || FH;
    const Y = baseY || 0;
    const beds = (tier && tier.beds) || 1;
    const t = (tier && tier.tier) || 1;
    const cz = D / 2 - 2.0;
    function decor(x, y, z, w, h, d, color, pad) {
      if (!b.clearFloorPoint || b.clearFloorPoint(x, z, pad)) { b.lbox(x, Y + y, z, w, h, d, color, { cast: false }); return true; }
      return false;
    }
    function glowAt(x, y, z, w, h, d, color, ei, pad) {
      if (!b.clearFloorPoint || b.clearFloorPoint(x, z, pad)) b.lbox(x, Y + y, z, w, h, d, color, { emissive: color, ei: ei || 0.5, cast: false });
    }
    // PROPS_PURPOSE anchors (world = local + b.ox/b.oz, y = this floor)
    const abx = b.ox != null ? b.ox : 0, abz = b.oz != null ? b.oz : 0;
    function seatH(x, z, face, kind) { if (CBZ.propRegisterSeat) CBZ.propRegisterSeat(abx + x, Y, abz + z, face, kind, null); }
    // the kit bridge for the tiered home: same contract as kitPiece/kitP —
    // aisle-gate, draw through b.lbox, let the piece file its own anchor with
    // real geometry, return null so the caller's old boxes take over.
    function kitH(name, x, z, yaw, o, pad) {
      const F = CBZ.furnish;
      if (!F || typeof F[name] !== "function" || typeof b.lbox !== "function") return null;
      if (b.clearFloorPoint && !b.clearFloorPoint(x, z, pad == null ? 1.0 : pad)) return null;
      const oo = { box: b.lbox, ox: abx, oz: abz };
      if (o) for (const kk in o) if (oo[kk] === undefined) oo[kk] = o[kk];
      try { return (name === "lamp") ? F.lamp(x, Y, z, oo) : F[name](x, Y, z, yaw, oo); }
      catch (e) { return null; }
    }
    function bedH(x, z, hx, hz, len, topLocalY) { if (CBZ.propRegisterBed) CBZ.propRegisterBed(abx + x, Y, abz + z, hx, hz, len, Y + topLocalY, "bed", null); }
    // emissive CEILING FIXTURE (warm) — homes read lit. Higher tiers add a second
    // back-of-room fixture so the bigger spaces aren't dark in the corners.
    b.lbox(0, Y + FHl - 0.3, 0, 2.0, 0.1, 0.5, 0xffd9a0, { emissive: 0xffd9a0, ei: 0.42, cast: false });
    if (t >= 3) glowAt(-W / 2 + 2.6, FHl - 0.3, cz, 1.6, 0.1, 0.5, 0xffe6c0, 0.4, 1.0);

    // a HARDWOOD/tinted FLOOR slab so each tier reads a different finish underfoot.
    // On an upper floor the slab is clamped to the SOLID part of the plate — the
    // -x stair strip is an open shaft up there (only the ground floor has a
    // full foundation slab to cover).
    const FLOORHEX = [0x3a322a, 0x3a322a, 0x33373f, 0x2e2f36, 0x2a2c34][Math.min(4, t)];
    const fx0 = -W / 2 + 0.7;
    const fx1 = W / 2 - 0.7;
    b.lbox((fx0 + fx1) / 2, Y + 0.02, 0, Math.max(1, fx1 - fx0), 0.04, D - 1.4, FLOORHEX, { cast: false });

    // ---- TIER-SCALED PROGRAMMED HOME (large plates, t>=2) ----------------------
    // WHY: a home should read as ROOMS, not one open box. The room COUNT scales
    // off the tier so each rung of the ladder feels distinct:
    //   t2 flat  : enclosed bedroom + bath nook, the rest open living/kitchen.
    //   t3 loft  : two enclosed bedrooms + bath + open living/kitchen/dining.
    //   t4 aerie : a bedroom SUITE (walk-in + ensuite) + a great-room.
    // Partitions batch-fold; every piece is clearFloorPoint-gated. Studios (t<=1)
    // and tiny plates fall through to the open-plan scatter below.
    const kh = roomKit(b, baseY);
    if (t >= 2 && (kh.xHi - kh.xLo) >= 10 && (kh.zHi - kh.zLo) >= 10) {
      const linenH = [0,0, 0x5a6f9a, 0x7a6f8c, 0x8a6f9c][Math.min(4, t)];
      const sofaH = t >= 4 ? 0x5a4f6a : 0x8a5a2b;
      const midX = kh.xLo + (kh.xHi - kh.xLo) * (t >= 3 ? 0.42 : 0.40);   // private wing on the -x side, living on +x
      const wantBeds = Math.max(1, Math.min(2, t >= 3 ? 2 : 1));
      // VERTICAL partition splitting the private bedroom wing from the great-room
      // (with two rooms in the wing their dividing wall comes to the middle: the door is in
      // front of it, not astride its end, where a wing of 260 square metres had no way in)
      const wingDoorZ = kh.zLo + (kh.zHi - kh.zLo) * 0.5 - (wantBeds >= 2 ? 1.35 : 0);
      kh.wallZ(midX, kh.zLo, kh.zHi, wingDoorZ, 1.7);
      // INTERIOR_ROOMPLAN: the enclosed rooms are handed to the layout planner,
      // which knows where a bed goes (headboard on a wall, bedside clearance on
      // the side you approach from) and drops anything it cannot walk to. The
      // `|| set…` fallback is the whole degrade path.
      const tone = t >= 4 ? "exec" : t >= 3 ? "cool" : "warm";
      const wingDoor = { x: (kh.xLo + midX) / 2 };
      if (wantBeds >= 2) {
        // split the wing into two bedrooms + a shared bath strip
        const splitZ = kh.zLo + (kh.zHi - kh.zLo) * 0.5;
        kh.wallX(splitZ, kh.xLo, midX, (kh.xLo + midX) / 2, 1.6);
        const bedA = { x0: kh.xLo + 0.3, x1: midX - 0.3, z0: kh.zLo + 0.3, z1: splitZ - 0.3 };
        if (!planSet(b, Y, bedA, "bedroom", { x: wingDoor.x, z: splitZ }, tone)) setBedroom(kh, bedA, linenH);
        // second bedroom OR an ensuite bath for the lower half
        const lowR = { x0: kh.xLo + 0.3, x1: midX - 0.3, z0: splitZ + 0.3, z1: kh.zHi - 0.3 };
        if (t >= 4) setBath(kh, lowR);
        else if (!planSet(b, Y, lowR, "bedroom", { x: wingDoor.x, z: splitZ }, tone)) setBedroom(kh, lowR, 0x7a6f8c);
      } else {
        // t2: one enclosed bedroom in the top of the wing + a bath nook below it
        const splitZ = kh.zLo + (kh.zHi - kh.zLo) * 0.58;
        kh.wallX(splitZ, kh.xLo, midX, (kh.xLo + midX) / 2, 1.6);
        const bedA = { x0: kh.xLo + 0.3, x1: midX - 0.3, z0: kh.zLo + 0.3, z1: splitZ - 0.3 };
        if (!planSet(b, Y, bedA, "bedroom", { x: wingDoor.x, z: splitZ }, tone)) setBedroom(kh, bedA, linenH);
        if (kh.zHi - splitZ >= 2.2) setBath(kh, { x0: kh.xLo + 0.3, x1: midX - 0.3, z0: splitZ + 0.3, z1: kh.zHi - 0.3 });
      }
      // t4: a WALK-IN closet carved off the bedroom suite (a slim run along -x wall)
      if (t >= 4) {
        kh.put(kh.xLo + 0.6, 1.1, kh.zLo + (kh.zHi - kh.zLo) * 0.25, 0.6, 2.0, 2.4, 0x2e2620, 0.8);  // wardrobe carcass
        kh.glow(kh.xLo + 0.9, 2.0, kh.zLo + (kh.zHi - kh.zLo) * 0.25, 0.06, 0.08, 2.2, 0xfff0d0, 0.4, 0.8);  // rail light
      }
      // the GREAT-ROOM (+x side): living + kitchen + (t3+) a dining set
      const greatX0 = midX + 0.3;
      const livG = { x0: greatX0, x1: kh.xHi, z0: kh.zLo + 0.3, z1: kh.zLo + (kh.zHi - kh.zLo) * 0.5 - 0.3 };
      const livPlan = planSet(b, Y, livG, "lounge", { x: greatX0, z: wingDoorZ }, tone);
      if (livPlan) planMediaWall(b, Y, livG, livPlan);
      else setLiving(kh, livG, sofaH);
      setKitchen(kh, { x0: greatX0, x1: kh.xHi, z0: kh.zHi - (kh.zHi - kh.zLo) * 0.36, z1: kh.zHi });
      if (t >= 3) setDining(kh, { x0: greatX0, x1: kh.xHi, z0: kh.zLo + (kh.zHi - kh.zLo) * 0.5, z1: kh.zHi - (kh.zHi - kh.zLo) * 0.36 - 0.4 });
      return;
    }

    // PRIMARY BED in the back corner (base + mattress + pillow). Linen colour +
    // a headboard richen with tier.
    const linen = [0x6b7da0, 0x6b7da0, 0x5a6f9a, 0x7a6f8c, 0x8a6f9c][Math.min(4, t)];
    // PROPS_PURPOSE: bed ENLARGED (lie axis 1.3→2.2 — it was far too short for
    // a 1.8u character) + registered as a SLEEP anchor, head at the -z pillow end.
    // THE PRIMARY BED IS THE KIT'S: yaw PI (forward = -z) points from the
    // mattress centre at the PILLOW end, i.e. the -z wall, which is exactly
    // where the hand-rolled pillow and headboard were. Same centre, same 2.2
    // lie axis, same 0.55 mattress top — plus rails, a duvet with a turn-down
    // and two pillows, and a bed anchor that declares its own mattress.
    if (!kitH("bed", -W / 2 + 2.0, -D / 2 + 2.6, Math.PI, { len: 2.2, wide: 1.9, tone: { linen: linen } }, 1.1)) {
      decor(-W / 2 + 2.0, 0.35, -D / 2 + 2.6, 2.0, 0.4, 2.2, 0x4a4036, 1.1);   // frame
      if (decor(-W / 2 + 2.0, 0.62, -D / 2 + 2.6, 1.9, 0.2, 2.1, linen, 1.1))  // mattress
        bedH(-W / 2 + 2.0, -D / 2 + 2.6, 0, -1, 2.1, 0.72);
      decor(-W / 2 + 2.0, 0.8, -D / 2 + 1.7, 1.84, 0.22, 0.5, 0xe8e8ee, 1.1);   // pillow
      if (t >= 2) decor(-W / 2 + 2.0, 1.1, -D / 2 + 1.4, 2.0, 0.9, 0.16, [0x55606e, 0x6b4a2a, 0x5a1622][Math.min(2, t - 2)], 1.1);  // headboard (head end)
    }
    if (t >= 3) { decor(-W / 2 + 0.9, 0.45, -D / 2 + 2.2, 0.5, 0.5, 0.5, 0x55452e, 1.1); glowAt(-W / 2 + 0.9, 0.85, -D / 2 + 2.2, 0.4, 0.16, 0.4, 0xffe6b0, 0.5, 1.1); }  // nightstand + lamp
    // a SECOND bed for multi-bed tiers (same enlargement, head at the +z wall)
    if (beds >= 2 && !kitH("bed", -W / 2 + 2.0, D / 2 - 2.6, 0, { len: 2.2, wide: 1.7, tone: { linen: 0x7a6f8c } }, 1.1)) {
      decor(-W / 2 + 2.0, 0.35, D / 2 - 2.6, 1.8, 0.4, 2.2, 0x4a4036, 1.1);
      if (decor(-W / 2 + 2.0, 0.62, D / 2 - 2.6, 1.7, 0.2, 2.1, 0x7a6f8c, 1.1))
        bedH(-W / 2 + 2.0, D / 2 - 2.6, 0, 1, 2.1, 0.72);
      decor(-W / 2 + 2.0, 0.8, D / 2 - 1.7, 1.64, 0.22, 0.5, 0xe8e8ee, 1.1);
    }

    // KITCHEN counter along the back wall (every tier gets a real kitchen). Higher
    // tiers upgrade to a stone worktop + an island.
    decor(W / 2 - 1.6, 0.6, cz, 1.0, 1.0, Math.min(D - 3, 4), 0x55606e, 1.0);
    if (t >= 2) decor(W / 2 - 1.6, 1.12, cz, 1.1, 0.08, Math.min(D - 3, 4), 0xe6e8ee, 1.0);   // stone worktop
    if (t >= 3) { decor(W / 2 - 3.4, 0.55, cz, 1.6, 1.0, 2.4, 0x49505b, 1.0); decor(W / 2 - 3.4, 1.08, cz, 1.7, 0.08, 2.5, 0xc8ccd4, 1.0); }  // kitchen island

    // ---- a STUDIO (t1) keeps it sparse: a single chair + a small rug + a lamp ----
    if (t <= 1) {
      // the studio's ONE chair is now a real armchair (cushion 0.42, declared)
      // rather than a 0.7-topped cube with a plank behind it.
      if (!kitH("armchair", W / 2 - 2.4, -D / 2 + 2.6, Math.PI, { len: 0.9, tone: { cloth: 0x6b5a4a } }, 1.0)) {
        if (decor(W / 2 - 2.4, 0.45, -D / 2 + 2.6, 0.9, 0.5, 0.9, 0x6b5a4a, 1.0))      // armchair seat
          seatH(W / 2 - 2.4, -D / 2 + 2.6, Math.PI, "chair");                          // back at +z → faces -z
        decor(W / 2 - 2.4, 0.95, -D / 2 + 3.0, 0.9, 0.6, 0.16, 0x6b5a4a, 1.0);         // chair back
      }
      decor(W / 2 - 2.0, RUG_Y, -D / 2 + 2.8, 2.2, RUG_H, 2.0, 0x5a4a4a, 1.2);         // small rug
      decor(W / 2 - 1.6, 0.7, -D / 2 + 1.4, 0.12, 1.4, 0.12, 0x2a2f37, 0.7);         // lamp pole
      glowAt(W / 2 - 1.6, 1.5, -D / 2 + 1.4, 0.42, 0.32, 0.42, 0xffe6b0, 0.6, 0.7);  // lamp shade
      glowAt(0, 2.4, -D / 2 + 0.18, 1.2, 0.8, 0.05, 0x5b8bff, 0.16, 0.4);            // one piece of art
      return;
    }

    // ---- t2+ : a full LIVING set (couch + coffee table + TV on a stand + rug) ----
    const sofaC = t >= 4 ? 0x5a4f6a : 0x8a5a2b;
    const sofaTone = { cloth: sofaC };
    if (t >= 4) { // aerie gets an L-sectional
      // THE L IS A COMPOSITION, not one box bent round a corner: a full sofa on
      // the main run plus a matching return. Both are kit pieces in the SAME
      // cloth, so the L still reads as one sectional while every seat on it
      // declares the real 0.40 cushion. Yaws are unchanged (main run looks +z,
      // the return looks -x), so nobody's entry point moves.
      if (!kitH("sofa", W / 2 - 2.6, -D / 2 + 2.6, 0, { len: 2.8, tone: sofaTone }, 1.2)
        && decor(W / 2 - 2.6, 0.45, -D / 2 + 2.6, 2.8, 0.6, 1.0, sofaC, 1.2))
        for (const sx of [-0.8, 0.8]) seatH(W / 2 - 2.6 + sx, -D / 2 + 2.6, 0, "sofa");   // main run faces +z (the room)
      if (!kitH("sofa", W / 2 - 1.4, -D / 2 + 4.0, -Math.PI / 2, { len: 2.4, tone: sofaTone }, 1.2)
        && decor(W / 2 - 1.4, 0.45, -D / 2 + 4.0, 1.0, 0.6, 2.4, sofaC, 1.2))
        seatH(W / 2 - 1.4, -D / 2 + 4.0, -Math.PI / 2, "sofa");                          // return faces -x
    } else {
      const cface = Math.atan2((W / 2 - 1.6) - (W / 2 - 2.4), 0 - (-D / 2 + 2.4));
      if (!kitH("sofa", W / 2 - 2.4, -D / 2 + 2.4, cface, { len: 2.4, tone: sofaTone }, 1.2)
        && decor(W / 2 - 2.4, 0.45, -D / 2 + 2.4, 2.4, 0.6, 1.0, sofaC, 1.2)) {           // couch
        // 2 SEATS facing the TV stand at (W/2-1.6, 0)
        for (const sx of [-0.7, 0.7]) seatH(W / 2 - 2.4 + sx, -D / 2 + 2.4, Math.atan2((W / 2 - 1.6) - (W / 2 - 2.4 + sx), 0 - (-D / 2 + 2.4)), "sofa");
      }
    }
    // the coffee table topped out at 0.65 — a foot ABOVE the cushion it serves.
    // F.coffee lands at 0.40, level with it. Gold on the aerie, as before.
    if (!kitH("coffee", 0, 0, 0, { len: 1.4, deep: 0.9, tone: { wood: t >= 4 ? 0xcaa64a : 0x9aa0a8 } }, 1.0))
      decor(0, 0.4, 0, 1.4, 0.5, 0.9, t >= 4 ? 0xcaa64a : 0x9aa0a8, 1.0);             // coffee table (gold on aerie)
    decor(W / 2 - 1.4, RUG_Y, -D / 2 + 2.6, 3.0, RUG_H, 2.6, [0,0,0x5a4a6a,0x4a3f55,0x4a3550][Math.min(4, t)], 1.4);  // rug

    // a TV on a low STAND / console facing the couch (dark screen + under-glow)
    decor(W / 2 - 1.6, 0.35, 0, 1.8, 0.5, 0.5, 0x2a2f37, 1.0);                       // stand
    const tvW = t >= 4 ? 2.2 : 1.4;
    if (decor(W / 2 - 1.6, 1.1, 0, tvW, 1.0, 0.08, 0x14171c, 1.0) && CBZ.tv && CBZ.tv.spot && b.group)  // screen
      CBZ.tv.spot({ host: b.group, x: W / 2 - 1.6, y: Y + 1.1, z: -0.04 - SCREEN_GAP - 0.052, nx: 0, nz: -1, w: tvW - 0.06, h: 0.94, kind: "home" });
    glowAt(W / 2 - 1.6, 1.1, -0.04 - SCREEN_GAP - 0.025,
      tvW - 0.3, 0.7, 0.05, 0x39516a, 0.4, 1.0);                         // glass faces couch

    // a BOOKSHELF against a wall (body + a couple of coloured book bands)
    if (decor(-W / 2 + 1.4, 0.9, 0.5, 0.6, 1.8, 1.6, 0x6b4a2a, 0.9)) {
      for (let i = 0; i < 3; i++) glowAt(-W / 2 + 1.4, 0.6 + i * 0.5, 0.5, 0.5, 0.18, 1.4, [0x8a5a2b, 0x5b8bff, 0x4caf6e][i % 3], 0.0, 0.9);
    }

    // a POTTED PLANT in a corner + a floor LAMP (emissive shade) by the couch
    kitH("planter", W / 2 - 1.2, -D / 2 + 1.2, 0, { kind: "tree", s: 1 }, 0.8);        // (it was a green cube on a brown one)
    decor(W / 2 - 2.6, 0.7, -D / 2 + 1.4, 0.12, 1.4, 0.12, 0x2a2f37, 0.7);           // lamp pole
    glowAt(W / 2 - 2.6, 1.5, -D / 2 + 1.4, 0.45, 0.35, 0.45, 0xffe6b0, 0.7, 0.7);    // lamp shade

    // ---- t3+ : a DINING set + a second plant + extra art for the lived-in feel ----
    if (t >= 3) {
      // dining set as ONE kit call: long axis on z (yaw 90), `deep` 1.06 so the
      // ring lands on the ±0.95 the six blocks already used — no anchor moves.
      if (!kitH("table", 0, cz - 0.4, Math.PI / 2, { len: 2.6, deep: 1.06, seats: 6 }, 1.1)) {
        decor(0, 0.5, cz - 0.4, 1.2, 0.5, 2.6, 0x6b4a2a, 1.1);                          // dining table
        for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) if (decor(0 + s * 0.95, 0.45, cz - 0.4 + i * 0.9, 0.45, 0.9, 0.45, 0x49505b, 1.1))  // chairs
          seatH(s * 0.95, cz - 0.4 + i * 0.9, Math.atan2(-s * 0.95, -i * 0.9), "chair");   // face the table
      }
      kitH("planter", -W / 2 + 2.0, D / 2 - 2.2, 0, { kind: "tree", s: 1.1 }, 0.9);            // second planter
      glowAt(-W / 2 + 0.22, 2.0, 0, 0.05, 1.2, 2.0, 0xc792ea, 0.18, 0.4);            // side-wall art column
    }

    // ---- t4 aerie : a BAR CART + a console table + accent uplighting (the perch) ----
    if (t >= 4) {
      decor(W / 2 - 2.2, 0.5, D / 2 - 2.6, 0.9, 1.0, 1.4, 0x3a2b1e, 0.9);            // bar cart body
      glowAt(W / 2 - 1.5, 1.4, D / 2 - 2.6, 0.06, 0.9, 1.2, 0x39d0ff, 0.4, 0.9);     // backlit bottles
      decor(-W / 2 + 1.4, 0.5, -D / 2 + 4.2, 0.6, 1.0, 1.8, 0x55452e, 0.9);          // console table
      for (const s of [-1, 1]) glowAt(s * (W / 2 - 0.6), 0.5, 0, 0.18, 1.0, 0.18, 0xffe6c0, 0.5, 0.6);  // accent uplights by the glass
      glowAt(0, 2.5, -D / 2 + 0.18, 2.4, 1.1, 0.05, 0xcaa64a, 0.2, 0.4);             // statement art
    }

    // 1-2 WALL-ART planes (framed colour) high on the back/side wall
    glowAt(0, 2.4, -D / 2 + 0.18, 1.4, 0.9, 0.05, [0x5b8bff, 0xc792ea, 0xff9e6b][t % 3], 0.18, 0.4);
    if (t >= 2) glowAt(W / 2 - 0.18, 2.3, 0, 0.05, 0.8, 1.2, [0x4caf6e, 0xe85d8a][t % 2], 0.18, 0.4);
  }

  // ---- THE GENERIC PER-FLOOR APARTMENT --------------------------------------
  // WHY: tours, stair climbs, elevator rides and stash robberies walk players
  // THROUGH upper storeys that used to be bare slabs. Every storey above ground
  // in a residence/shop now reads as someone's flat — somebody LIVES on the
  // money you're climbing past. ONE dresser ≈ 10 opaque boxes (bed + couch +
  // kitchen run + rug + coffee table + lamp), every piece point-gated by
  // clearFloorPoint so the -x stair strip and the door aisle stay walkable on
  // every floor. No emissive, no textures, cast:false → core/batch.js folds
  // every floor city-wide into a handful of colour buckets (≈zero extra draw
  // calls; merged tris only). `idx` rotates the linen/sofa/rug palettes so
  // stacked flats don't read copy-pasted. Exposed below for the island annex.
  function furnishApartmentFloor(b, baseY, idx) {
    // TYPE COHERENCE (INTERIOR_COHERENCE_V1). OWNER: "A FULL FLOOR OF TINY
    // APARTMENTS EACH WITH A BED THATS IT, TINY TINY APARTMENTS." A residential
    // storey is a CORRIDOR WITH DOORS OFF IT, not one dwelling spread over the
    // whole plate — which on a 27 m lot is a penthouse on every floor of a
    // tenement. The `residential` program DECLINES a plate too small to hold two
    // flats (which genuinely IS one flat) and the dresser below still owns that
    // case, so nothing regresses on a small shell.
    /* A ONE-STOREY SHELL TOO SMALL FOR A HALL OF FLATS IS A HOUSE BY ITSELF
       (the hunter's cabin: 9 m by 7 m). It was offered to the flats' program,
       which found no flat whose door was clear and left a bare box with a
       strip light. It gets a house's floor plan (city/house_plan.js: a room
       to live and cook in, a bedroom, a bathroom). */
    if ((baseY || 0) < 1 && (b.storeys | 0) <= 1 && Math.min(b.w || 99, b.d || 99) < 14
        && CBZ.cityHouse && CBZ.cityHouse.furnish && interiorsV2() && CBZ.CONFIG.INTERIOR_COHERENCE_V1 !== false) {
      let hp = null;
      try { hp = CBZ.cityHouse.furnish(b, null); } catch (e) { hp = null; if (window.console) console.warn("[cabin]", e); }
      if (hp) return;
    }
    // (a ground storey of flats: the whole building is flats, city/res_plan.js)
    if ((baseY || 0) < 1) b.resBlock = true;
    const res = coherentFloor(b, baseY, "home");
    if (res) {
      if (res.beds && res.beds.length) declareResidents(b, res.beds);
      return;
    }
    // NEVER dump the front door of a multi-storey residential building straight
    // into someone's personal apartment (bed/sofa/kitchen on floor 0): fall back
    // to a clean ground-floor residential lobby (mailbox wall, bench, stairs) instead.
    if ((baseY || 0) < 1 && (b.storeys | 0) >= 2) {
      const lob = dressFloorWith(b, baseY, "lobby", { flavor: "residential" });
      if (lob) return;
    }
    return bounded(b, "apartment", function () { return furnishApartmentFloorBody(b, baseY); });
  }
  /* A plate the flats' program has no hall for: its stair, a landing, and the
     flat or two the stair leaves, drawn when you come near (fitout_plans.js
     "flat"). */
  function furnishApartmentFloorBody(b, baseY) {
    const Y = baseY || 0, k = roomKit(b, baseY), lv = Math.round(Y / (b.FH || FH));
    // what the street sees of it until then: a light against the slab
    b.lbox((k.xLo + k.xHi) / 2, Y + (b.FH || FH) - 0.205, 0, 1.8, 0.01, 0.5, 0xffd9a0, { emissive: 0xffd9a0, ei: 0.4, cast: false });
    if (!CBZ.fitoutDeclare) return;
    CBZ.fitoutDeclare(b, Y, "flat", CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b, lv) : null, {});
    if (CBZ.fitoutSmallDoors) CBZ.fitoutSmallDoors(b, lv, Y);
  }
  // the island annex (city/expansion.js) builds shells through cityMakeBuilding
  // but has no dresser of its own — this is its furnishing hook.
  CBZ.cityFurnishApartment = function (b, baseY, idx) { furnishApartmentFloor(b, baseY, idx); };

  // ---- INTERIORS INTENTIONALITY (owner doctrine) ----------------------------
  // "It should be empty, or it should be designed, or it should be a dystopian
  // feeling — intentionally monotonous. I don't want things designed because
  // they have to be." Every office interior is now ONE of: an intentionally
  // EMPTY lit shell (most of them), a DESIGNED PROGRAM (the desk-farm / one
  // meeting room / uniform racks — city/interior_programs.js), or that program
  // repeated floor-for-floor with ZERO variation. The archetype is a
  // per-BUILDING, floor-invariant hash (seed-stable, multiplayer-safe): a
  // tower is ONE thing all the way up — never a different scatter per storey,
  // and never the old reception/meeting/break partition mishmash whose walls
  // read as nobody's plan. Flag-off restores the legacy furnisher verbatim.
  function interiorsV2() { return CBZ.CONFIG.INTERIORS_INTENTIONAL_V1 !== false && !!CBZ.interiorProgram; }
  function officeArchetype(b) {
    if (!CBZ.hash01) return "deskfarm";
    const r = CBZ.hash01(b.ox || 0, b.oz || 0, 0x0FF1);
    if (r < 0.46) return "empty";      // MOST interiors: the clean shell
    if (r < 0.82) return "deskfarm";   // the flagship: rows of desks + working AIs
    if (r < 0.93) return "meeting";    // one room, one table, space
    return "storage";                  // uniform archive racks
  }
  // ---- TYPE COHERENCE (INTERIOR_COHERENCE_V1) ------------------------------
  // OWNER: "EVERY SINGLE INTERIOR SHOULD CONNECT TO THE TYPE OF BUILDING."
  // The three lines below are the whole adoption: ask the ONE mix table what
  // stands on this floor of this kind of building, dress it, and fall back to
  // whatever the caller drew before if the program declines the plate.
  // CBZ.interiorMix REFINES officeArchetype rather than replacing it, so the
  // owner-endorsed 46% intentionally-empty share is untouched.
  function floorIdx(b, baseY) { return Math.max(0, Math.round((baseY || 0) / (b.FH || FH))); }
  function floorsOf(b) {
    return CBZ.interiorFloorCount ? Math.max(1, CBZ.interiorFloorCount(b)) : Math.max(1, b.storeys | 0);
  }
  // dress ONE floor with a NAMED program. null → the caller keeps its own dresser.
  function dressFloorWith(b, baseY, prog, opts) {
    if (!interiorsV2() || !prog) return null;
    const k = roomKit(b, baseY);
    if (k.xHi - k.xLo < 2.4 || k.zHi - k.zLo < 2.4) return null;
    const o = { door: b.localDoor || null, floor: floorIdx(b, baseY) };
    if (opts) for (const q in opts) o[q] = opts[q];
    return CBZ.interiorProgram(prog, { x0: k.xLo, x1: k.xHi, z0: k.zLo, z1: k.zHi, y: baseY || 0 },
      { b: b, opts: o });
  }
  // ask the mix, then dress. `where:"above"` = the storeys over a storefront.
  function coherentFloor(b, baseY, kind, where, archetype) {
    if (!interiorsV2() || !CBZ.interiorMix || CBZ.CONFIG.INTERIOR_COHERENCE_V1 === false) return null;
    // (a block of flats is never a stack of bare slabs: a third of them used
    // to be dealt "empty" on every storey under the listed home, ground floor
    // included, and later one flat in six of the others.)
    const prog = CBZ.interiorMix({ kind: kind, where: where || null, archetype: archetype || null,
      floor: floorIdx(b, baseY), floors: floorsOf(b), b: b });
    if (!prog) return null;
    const opts = (prog === "lobby" && CBZ.interiorFamily && CBZ.interiorFamily(kind, where) === "home")
      ? { flavor: "residential" } : null;
    return dressFloorWith(b, baseY, prog, opts);
  }
  // ---- WHO IS INSIDE (INTERIOR_LIFE_V1) ------------------------------------
  // peds.js's lazy vendor pass already stands a clerk at every shop counter.
  // What a bank, a jeweller, a casino or an office lobby has that this game did
  // not is somebody WATCHING THE DOOR. One declared job through
  // city/citystaff.js — no spawner, no brain, no budget of its own.
  const GUARD_TRADES = { bank: 1, jewelry: 1, casino: 1, security: 1, cityhall: 1, courthouse: 1,
    federal: 1, cityannex: 1, hospital: 1, pawn: 1, guns: 1, transit: 1 };
  function declareInteriorGuard(b, id, n) {
    if (!CBZ.interiorPeople || !CBZ.interiorDoorPost) return 0;
    // occupy.js's ROLES table is the ONE declaration of what a guard IS — never
    // a second set of numbers here (its `job` is a real aigoals CITY_JOBS row,
    // which is what keeps the Lv.N pill and the shift honest).
    const R = (CBZ.cityOccupyRoles && CBZ.cityOccupyRoles.guard) || null;
    const jobs = [];
    for (let i = 0; i < (n || 1); i++) {
      const p = CBZ.interiorDoorPost(b, 3.6 + i * 0.8, i === 0 ? 2.1 : -2.1)
        || CBZ.interiorDoorPost(b, 3.6 + i * 0.8, i === 0 ? -2.1 : 2.1);
      if (!p) continue;
      const o = { guard: { x: p.x, z: p.z } };
      if (R) { for (const q in R) if (q !== "job" && q !== "archetype" && q !== "pose") o[q] = R[q]; }
      else { o.kind = "security"; o.armed = true; o.weapon = "Pistol"; o.aggr = 0.6; }
      jobs.push({ x: p.x, z: p.z, face: p.face, pose: (R && R.pose) || "foldarms",
        job: (R && R.job) || "security guard", archetype: (R && R.archetype) || "security", opts: o });
    }
    return jobs.length ? CBZ.interiorPeople(id, jobs) : 0;
  }
  // ONE resident per residential building, asleep in a REAL bed the corridor of
  // flats registered — the `alive` gate is the clock, so he exists at night and
  // the row costs nothing by day. He is given NO job string on purpose: peds.js
  // deals him a trade (CLAUDE.md — "resident" is not a role).
  function declareResidents(b, beds) {
    if (!CBZ.interiorPeople || !beds || !beds.length || b._interiorResidents) return 0;
    b._interiorResidents = true;
    // Not every block: a body is ~16 draw calls and citystaff's live budget is
    // shared with the marina, the airside and the casino. About half the
    // residential buildings carry a sleeper, picked on the building hash — so
    // it is the same buildings every run, and a lit window with somebody in it
    // means something because the next one is dark.
    if (CBZ.hash01 && CBZ.hash01(b.ox || 0, b.oz || 0, 0x1E5D) >= 0.5) return 0;
    const pick = beds[(Math.abs(Math.round(b.ox || 0)) + Math.abs(Math.round(b.oz || 0))) % beds.length];
    if (!pick) return 0;
    return CBZ.interiorPeople("home:" + Math.round(b.ox || 0) + ":" + Math.round(b.oz || 0), [{
      x: pick.x, z: pick.z, face: pick.face || 0, bed: pick,
      opts: { floorY: pick.y || 0 },
      alive: function () { return (CBZ.nightAmount == null ? 0 : CBZ.nightAmount) > 0.45; },
      near: 60, far: 110,
    }]);
  }

  function furnishOfficeFloorV2(b, baseY) {
    const arch = officeArchetype(b);
    // the mix decides WHICH program on THIS storey (desks, a meeting floor, one
    // break floor on a cadence); the archetype still decides empty-vs-programmed.
    const res = coherentFloor(b, baseY, "office", null, arch)
      || dressFloorWith(b, baseY, arch);
    return (res && res.anchors) || [];
  }

  // ---- THE GENERIC PER-FLOOR OFFICE -----------------------------------------
  // WHY: an OFFICE tower full of seated workers is a living floor you see through
  // the curtain wall, a payroll to rob, and witnesses who panic + call cops when
  // you barge in armed (city/officejobs.js wires the consequence). The dressing
  // is the apartment dresser's twin: rows of WORK DESKS on the solid half of the
  // plate (the -x stairwell + the door aisle stay walkable via clearFloorPoint),
  // each desk = a top slab + pedestal + a monitor + a chair, all plain opaque
  // cast:false boxes with NO userData so core/batch.js folds every office floor
  // city-wide into a handful of colour buckets (≈zero extra draw calls).
  //
  // For EACH desk it computes the seat as a WORLD-coord anchor {x,y,z,face} — the
  // chair position at floor height, facing the monitor — and RETURNS the floor's
  // anchors. The caller accumulates them across storeys and registers the whole
  // building's seats once via CBZ.cityRegisterOfficeDesks (officejobs.js seats
  // workers there; a seated worker = an AI working a job, not decoration).
  function furnishOfficeFloor(b, baseY, idx) {
    // DOCTRINE PATH: one archetype per building, identical on every floor.
    // (idx — the per-floor palette/scatter rotator — is deliberately unused
    // there: variation between storeys is exactly what the owner killed.)
    if (interiorsV2()) return furnishOfficeFloorV2(b, baseY);
    return bounded(b, "office", function () { return furnishOfficeFloorBody(b, baseY, idx); });
  }
  function furnishOfficeFloorBody(b, baseY, idx) {
    const W = b.w, D = b.d, FHl = b.FH || FH, Y = baseY || 0;
    idx = idx | 0;
    const anchors = [];
    // desk + chair palette rotates per floor so stacked floors don't read cloned.
    const DESKC = [0x6b5a44, 0x55606e, 0x5a5048, 0x4a5560];
    const CHAIRC = [0x2a2f37, 0x36302a, 0x2e333b, 0x332e2a];
    const PANELC = [0x9fb4c8, 0xb0a8c0, 0xa8b8a8, 0x9fb0c4];   // monitor face tint (opaque, batch-safe)
    const desk = DESKC[idx & 3], chair = CHAIRC[(idx + 1) & 3], panel = PANELC[(idx + 2) & 3];
    // emissive ceiling strip so the floor reads LIT through the glass — one box
    // (the only emissive piece; the lit-fixture precedent from furnishApartment).
    b.lbox(1.0, Y + FHl - 0.22, 0, Math.min(W * 0.5, 5.0), 0.1, 0.5, 0xeef2ff, { emissive: 0xeef2ff, ei: 0.35, cast: false });

    // ONE workstation: desk slab + pedestal + monitor + chair, gated on the chair
    // point (pad clears the stair strip / door aisle). `dir` = +1 → the chair sits
    // on the +z side and the worker faces -z (toward the monitor on the desk's -z
    // edge); -1 mirrors it. Records the seat anchor in WORLD coords when it lands.
    function station(cx, cz, dir) {
      const seatZ = cz + dir * 0.85;          // chair sits one side of the desk centre
      const monZ = cz - dir * 0.42;           // monitor on the far (work) edge
      // gate on BOTH the chair AND the desk body so neither pokes the stairs/door
      if (!b.clearFloorPoint || !b.clearFloorPoint(cx, seatZ, 0.6) || !b.clearFloorPoint(cx, cz, 0.7)) return;
      // desk: a 0.7-tall pedestal under a thin worktop
      b.lbox(cx, Y + 0.36, cz, 1.5, 0.66, 0.85, desk, { cast: false });
      b.lbox(cx, Y + 0.72, cz, 1.62, 0.08, 0.95, 0xc9ccd2, { cast: false });   // pale worktop
      // monitor: a thin dark slab + a pale opaque "screen" face (no emissive →
      // stays in the batch; reads as a lit display at office scale)
      b.lbox(cx, Y + 1.02, monZ, 0.7, 0.46, 0.06, 0x14181e, { cast: false });
      b.lbox(cx, Y + 1.04, monZ + dir * (0.03 + SCREEN_GAP + 0.01),
        0.58, 0.36, 0.02, panel, { cast: false });
      b.lbox(cx, Y + 0.74, monZ, 0.12, 0.12, 0.12, 0x14181e, { cast: false });   // stand
      // CHAIR: a task chair, not two slabs. Star base + gas post + a pad that
      // oversails its frame + a raked back (stacked panels stepped aft, the
      // furniture.js rake trick — boxes here are never rotated) + armrests.
      // The pad's TOP stays at exactly 0.48, which is the cushionH declared in
      // the anchor below; move one and you must move the other.
      const FD = CBZ.CONFIG.FURNISH_DETAIL !== false;
      if (FD) {
        b.lbox(cx, Y + 0.03, seatZ, 0.56, 0.06, 0.56, 0x14181e, { cast: false });         // star base
        b.lbox(cx, Y + 0.22, seatZ, 0.09, 0.32, 0.09, 0x14181e, { cast: false });         // gas post
        b.lbox(cx, Y + 0.41, seatZ, 0.50, 0.06, 0.50, 0x14181e, { cast: false });         // seat frame
        b.lbox(cx, Y + 0.455, seatZ, 0.60, 0.05, 0.60, chair, { cast: false });           // pad → 0.48
        b.lbox(cx, Y + 0.60, seatZ + dir * 0.24, 0.58, 0.20, 0.09, chair, { cast: false });  // lumbar
        b.lbox(cx, Y + 0.82, seatZ + dir * 0.30, 0.58, 0.26, 0.09, chair, { cast: false });  // upper back, stepped aft
        b.lbox(cx, Y + 1.00, seatZ + dir * 0.34, 0.60, 0.09, 0.10, chair, { cast: false });  // head rail
        for (const a of [-1, 1])
          b.lbox(cx + a * 0.31, Y + 0.62, seatZ + dir * 0.04, 0.06, 0.05, 0.34, 0x14181e, { cast: false });  // armrests
      } else {
        b.lbox(cx, Y + 0.42, seatZ, 0.6, 0.12, 0.6, chair, { cast: false });        // seat pad
        b.lbox(cx, Y + 0.78, seatZ + dir * 0.26, 0.6, 0.7, 0.12, chair, { cast: false });  // backrest
        b.lbox(cx, Y + 0.2, seatZ, 0.1, 0.4, 0.1, 0x14181e, { cast: false });        // post
      }
      // SEAT ANCHOR (world coords): the chair point at floor height, facing the
      // monitor. The monitor sits straight across the desk in z, so the yaw is
      // atan2(dx,dz) toward it — the SAME facing convention peds use everywhere.
      anchors.push({
        x: b.ox + cx, y: Y, z: b.oz + seatZ,
        face: Math.atan2(0, monZ - seatZ),
        cushionH: 0.48, floorBelow: 0,
      });
    }

    // ---- ZONED (not walled) SHELL around the bullpen (large plates only) -----
    // WHY: a real office has a reception you arrive into, a meeting end and a
    // break corner. It used to have PARTITIONS around them — walls with no
    // collider, i.e. paintings of walls, which is exactly the owner's complaint
    // ("i dont like interior walls unless they are intentional ... i like open
    // space"). The rooms are still ZONES: the desk grid still stops short of the
    // meeting strip and the break corner, so the furniture reads as three
    // distinct areas of one open floor. The walls are gone, not made solid — an
    // office floor is not an apartment and not a vault.
    const k = roomKit(b, baseY);
    let bullZ1 = k.zHi;                          // back limit of the desk grid (shrinks if rooms claim the back)
    let bullX1 = k.xHi;                          // +x limit of the desk grid (shrinks if a break room claims a corner)
    const bigOffice = (k.xHi - k.xLo) >= 12 && (k.zHi - k.zLo) >= 12;
    if (bigOffice) {
      // RECEPTION near the door aisle, against the -z front: a desk + waiting chairs
      const recR = { x0: k.xLo + 0.4, x1: Math.min(k.xLo + 5.5, k.xHi), z0: k.zLo + 0.4, z1: k.zLo + 3.4 };
      setReception(k, recR, 0xeef2ff);
      // 1-2 enclosed MEETING ROOMS along the +z back wall (glass-walled conf rooms)
      const mzDepth = 4.2;
      const mz0 = k.zHi - mzDepth;
      bullZ1 = mz0 - 0.6;                        // desks stop short of the meeting strip
      const mw = (k.xHi - k.xLo);
      const nMeet = mw >= 18 ? 2 : 1;
      for (let m = 0; m < nMeet; m++) {
        const mx0 = k.xLo + m * (mw / nMeet), mx1 = k.xLo + (m + 1) * (mw / nMeet);
        setMeeting(k, { x0: mx0 + 0.3, x1: mx1 - 0.3, z0: mz0 + 0.3, z1: k.zHi - 0.3 });
      }
      // a BREAK corner in the back +x of the plate (the desks yield the space)
      const brW = 4.2, brD = 4.0;
      const brX0 = k.xHi - brW, brZ1 = bullZ1, brZ0 = brZ1 - brD;
      if (brZ0 > k.zLo + 3.5) {
        setBreak(k, { x0: brX0 + 0.3, x1: k.xHi - 0.3, z0: brZ0 + 0.3, z1: brZ1 - 0.3 });
        bullX1 = brX0 - 0.6;                     // desks stop short of the break corner... (only in the back rows)
      }
    }

    // lay desks across the SOLID half of the plate (right of the -x stairwell,
    // out to the +x wall), in columns × depth rows, so a wide core tower seats a
    // whole bullpen and a narrow walk-up a couple of desks. clearFloorPoint
    // silently drops any station landing in the stair strip or entrance aisle, so
    // the spread can run the full width without ever blocking the climb/door.
    const xHi = W / 2 - 2.0;                                  // first column off the +x wall
    const xLo = -W / 2 + 2.0;
    const cols = Math.max(1, Math.min(4, Math.floor((xHi - xLo) / 3.0) + 1));
    const dxc = cols > 1 ? (xHi - xLo) / (cols - 1) : 0;
    // grid runs from the front (just inside the reception/door zone) to bullZ1
    // (short of the back meeting strip when the office is partitioned).
    const z0 = bigOffice ? Math.max(-D / 2 + 2.2, k.zLo + 3.8) : (-D / 2 + 2.2);
    const zEnd = bigOffice ? bullZ1 : (D / 2 - 2.2);
    const rows = Math.max(2, Math.min(6, Math.floor((zEnd - z0) / 2.6) + 1));
    const dz = rows > 1 ? (zEnd - z0) / (rows - 1) : 0;
    for (let c = 0; c < cols; c++) {
      const cx = xHi - c * dxc;
      for (let r = 0; r < rows; r++) {
        const cz = z0 + r * dz;
        // skip desks that would fall inside the break-room corner
        if (bigOffice && cx > bullX1 && cz > bullZ1 - 4.6) continue;
        // alternate which side the chair sits so back-to-back rows share an aisle
        station(cx, cz, (r & 1) ? 1 : -1);
      }
    }
    return anchors;
  }

  /* THE PENTHOUSE is a home with rooms (city/penthouse.js): a foyer off the
     lift, a front door, a gallery, a study, a games room, a master suite, a
     guest room, and a great room with the kitchen in it. It was one square
     white floor with a bed on a plinth in a corner and blocks for a kitchen,
     a bar and a piano. A shell it cannot plan gets a storey of flats. */
  function furnishPenthouse(b, baseY) {
    return bounded(b, "penthouse", function () {
      let P = null;
      try { P = CBZ.cityPenthouse ? CBZ.cityPenthouse.furnish(b, baseY) : null; }
      catch (e) { P = null; if (window.console) console.warn("[penthouse]", e); }
      if (!P) furnishApartmentFloor(b, baseY, 0);
      return P;
    });
  }

  /* THE POOL FLOOR of a tower (city/poolfloor.js): a tiled tank with a coping,
     steps and a ladder, loungers down both sides, changing rooms with
     showers, a hot tub and a sauna. It was a blue rectangle on a white plate
     and three white boxes. A shell it cannot plan gets a storey of flats. */
  function furnishPoolFloor(b, baseY) {
    return bounded(b, "pool", function () {
      let P = null;
      try { P = CBZ.cityPoolFloor ? CBZ.cityPoolFloor.furnish(b, baseY) : null; }
      catch (e) { P = null; if (window.console) console.warn("[pool floor]", e); }
      if (!P) furnishApartmentFloor(b, baseY, 0);
      return P;
    });
  }

  // ---- REAL detailed car as static scenery --------------------------------
  // Stand the SAME detailed per-car visual that traffic / parked / driven cars
  // use (CBZ.cityBuildPlayerCarVisual) on a building group: wheels rested on the
  // floor at local y `ly`, nose along `rotY`. Returns true if the real car went
  // in; false → the caller draws its blocky box fallback (headless / no visual
  // system). Pure scenery — no traffic, AI, or physics entanglement.
  function realCarVisual(b, lx, ly, lz, rotY, model, solid) {
    if (!CBZ.cityBuildPlayerCarVisual || !b || !b.group || !b.group.add) return false;
    let v = null;
    try {
      const style = (CBZ.cityInferCarStyle && CBZ.cityInferCarStyle(model)) || "muscle";
      v = CBZ.cityBuildPlayerCarVisual(style, model && model.color, null, model);
    } catch (e) { v = null; }
    if (!v) return false;
    v.rotation.y = rotY || 0;
    let minY = 0;
    try { if (THREE.Box3) minY = new THREE.Box3().setFromObject(v).min.y; } catch (e) { minY = 0; }
    if (!isFinite(minY)) minY = 0;
    v.position.set(lx, ly - minY, lz);                 // rest the wheels on the floor
    if (v.traverse) v.traverse(function (o) { if (o) o.castShadow = false; });   // scenery: no shadow cost
    b.group.add(v);
    if (solid && CBZ.colliders) {
      // the parked car is solid AS DRAWN: its 2.1 x 4.7 m footprint turned
      // with the car (an unrotated box round a car at an angle was a slab of
      // invisible wall off its corners and a gap through its nose)
      const bx = b.ox != null ? b.ox : 0, bz = b.oz != null ? b.oz : 0;
      const gy = (b.group.rotation && b.group.rotation.y) || 0, gc = Math.cos(gy), gs = Math.sin(gy);
      const wx = bx + lx * gc + lz * gs, wz = bz - lx * gs + lz * gc, yaw = (rotY || 0) + gy;
      const c = CBZ.orientedCollider ? CBZ.orientedCollider(wx, wz, 1.05, 2.35, yaw, ly, ly + 1.5)
        : { minX: wx - 1.05, maxX: wx + 1.05, minZ: wz - 2.35, maxZ: wz + 2.35, y0: ly, y1: ly + 1.5 };
      c.ref = v;
      CBZ.colliders.push(c);
    }
    return v;
  }
  function pickCarModel(fallbackColor) {
    let model = null;
    try { if (CBZ.cityEcon && CBZ.cityEcon.pickCar) model = CBZ.cityEcon.pickCar(); } catch (e) { model = null; }
    if (!model || typeof model !== "object") model = { color: fallbackColor };
    return model;
  }

  // ---- THE SHOWROOM FLOOR: lay out a GRID of the car catalog ----------------
  // WHY: a dealership exists to SHOW its inventory. The old interior put ONE car
  // on the floor and left the rest of the (often multi-storey) building empty.
  // Now each floor is a real showroom: turntable display pads in a grid, each on
  // its own pad holding a DIFFERENT catalog car (real per-car visual) angled
  // 25° off the aisle (the dealer convention — you read length + face at once),
  // with a name/price placard sprite. The catalog index continues across floors
  // (`startIdx`) so a tall tower walks you past the whole line-up and repeats
  // only once everything's shown. Every pad is gated by clearFloorPoint so the
  // stairwell + door aisle stay walkable; cars are capped per floor for perf
  // (each real-car visual is detailed). Returns how many cars it placed so the
  // caller can advance the catalog index for the next floor.
  // every car standing on a dealer's floor, by the shell it stands in
  const SHOWCARS = new WeakMap();
  CBZ.cityShowroomCars = function (group) { return (group && SHOWCARS.get(group)) || null; };
  // Queue of real drivable indoor cars (dealership showrooms, Spire Mega-Tower
  // ground parking deck) materialized by vehicles.js CBZ.citySpawnIndoorCars().
  // Every indoor car is now a real CBZ.cityCars vehicle you can walk up to,
  // enter with [F], and drive straight out the showroom bay or through the glass!
  const indoorCarQueue = CBZ._indoorCarQueue || (CBZ._indoorCarQueue = []);
  function queueIndoorCar(b, spec) {
    if (!b || !b.group) return null;
    const rec = Object.assign({
      b: b, group: b.group, kind: "carlot", model: null, color: null,
      lx: 0, ly: 0.16, lz: 0, ang: 0, floorY: 0, soldT: 0, stock: null,
      spawned: false, car: null,
    }, spec);
    indoorCarQueue.push(rec);
    return rec;
  }
  function showroomFloor(b, kind, door, baseY, startIdx) {
    return bounded(b, "showroom", function () { return showroomFloorBody(b, kind, door, baseY, startIdx); });
  }
  function showroomFloorBody(b, kind, door, baseY, startIdx) {
    const cars = (CBZ.cityEcon && Array.isArray(CBZ.cityEcon.CARS) && CBZ.cityEcon.CARS.length) ? CBZ.cityEcon.CARS : null;
    // LIMITED EDITIONS on a dealer's ground floor in Gang City (Westhaven has its
    // own lineup out front, frontier/carlots.js). Nobody stands on two floors: one
    // that is queued already counts as sold. The first pad: the next coupe from a
    // million up. The second: the dearest one left. The third, where there is room
    // for more than three: the newest one under a million.
    const left = cars && kind === "carlot" && !CBZ.FRONTIER && !baseY && !startIdx ? (ok) => cars.filter((m) => m.single && ok(m) && CBZ.cityEcon.free(m) && !indoorCarQueue.some((r) => r && r.model === m)) : null;
    const limited = (pad) => !left ? null : pad === 0 ? left((m) => m.body === "coupe" && m.value >= 1e6)[0] : pad === 1 ? left((m) => m.value >= 1e6).sort((a, b) => b.value - a.value)[0] : pad === 2 && MAXPF > 3 ? left((m) => m.value < 1e6).pop() : null;
    const W = b.w, D = b.d, Y = baseY || 0;
    const inx = door.nx, inz = door.nz;
    const yaw = Math.atan2(-inx, -inz);             // "face the glass front" base yaw
    // Generous wall & storefront glass clearance (3.0 m inside every wall) so
    // pickup/SUV noses never poke through the front window panes.
    const marginX = Math.min(3.0, Math.max(1.8, W * 0.22));
    const marginZ = Math.min(3.1, Math.max(1.8, D * 0.22));
    let xLo = -W / 2 + marginX, xHi = W / 2 - marginX;
    let zLo = -D / 2 + marginZ, zHi = D / 2 - marginZ;
    if (xLo > xHi) { xLo = 0; xHi = 0; }
    if (zLo > zHi) { zLo = 0; zHi = 0; }
    // Spacious display bays (~4.9 m pitch) so every car has room to walk around
    // its driver door and steer cleanly out of the showroom.
    const BAY = 4.9;
    let cols = Math.max(1, Math.floor((xHi - xLo) / BAY) + 1);
    let rows = Math.max(1, Math.floor((zHi - zLo) / BAY) + 1);
    const groundFloor = Y < 0.5;
    cols = Math.min(cols, groundFloor ? 3 : 2);
    rows = Math.min(rows, groundFloor ? 3 : 2);
    const dxc = cols > 1 ? (xHi - xLo) / (cols - 1) : 0;
    const dzc = rows > 1 ? (zHi - zLo) / (rows - 1) : 0;
    let idx = startIdx | 0, placed = 0;
    const MAXPF = groundFloor
      ? Math.round(CBZ.qScale ? CBZ.qScale(3, 6) : 5)
      : Math.round(CBZ.qScale ? CBZ.qScale(2, 4) : 3);
    const PADC = kind === "chop" ? 0x201f22 : 0x26282e;
    // THE DEALER'S GROUND FLOOR IS A SHOWROOM, NOT A GRID (city/shopplans.js
    // CBZ.shopPlans.dealer): two cars in the window turned to the street, the
    // hero on the door's line, the rest down one wall, and the other side of
    // the floor left for the desks. The grid below stood its pads from one
    // side until the cap ran out, so a third of the hall was bare and the last
    // pad (a van's) stood on the sales desk. A dealer does not stock a liveried
    // cab either: the taxi is left out of the line-up.
    const DP = (kind === "carlot" && groundFloor && CBZ.shopPlans && CBZ.shopPlans.dealer) ? CBZ.shopPlans.dealer(b, door) : null;
    if (DP) {
      // nor a cargo van among them. Premium Autos in the city shows what its name says, the dearest first: the ordinary ones stand on its forecourt.
      const floor = cars ? cars.filter(function (m) { return m && !m.single && m.body !== "van" && !/\b(cab|taxi)\b/i.test(String(m.name || "")); }) : null;
      const dear = floor && !CBZ.FRONTIER ? floor.filter(function (m) { return m.value >= 60000; }).sort(function (p, q) { return q.value - p.value; }) : null;
      const stock = dear && dear.length > 3 ? dear : floor;
      for (let i = 0; i < DP.spots.length && placed < MAXPF; i++) {
        const sp = DP.spots[i], lx = DP.lx(sp.u, sp.v), lz = DP.lz(sp.u, sp.v);
        if (b.clearFloorPoint && !b.clearFloorPoint(lx, lz, 1.8)) continue;
        b.lbox(lx, Y + 0.16, lz, 3.7, 0.04, 3.7, 0xb4b9bf, { cast: false });
        b.lbox(lx, Y + 0.185, lz, 3.6, 0.015, 3.6, PADC, { cast: false, plat: true });   // the dark top inside its bright rim
        const use = limited(placed) || (stock && stock.length ? stock[idx % stock.length] : null) || pickCarModel(0xe88a3c);
        const rec = queueIndoorCar(b, { kind: kind, model: use, color: use && use.color, lx: lx, ly: Y + 0.18, lz: lz, ang: DP.front + sp.a, floorY: Y });
        if (rec && b.group) { let L = SHOWCARS.get(b.group); if (!L) SHOWCARS.set(b.group, L = []); L.push(rec); }
        idx++; placed++;
      }
      try { CBZ.shopPlans.dealerDesk(b, DP, b.sign != null ? b.sign : null); } catch (e) { console.error("[dealer desk]", e); }
      if (placed > 0 && CBZ.citySpawnIndoorCars && CBZ.city && CBZ.city.arena) { try { CBZ.citySpawnIndoorCars(); } catch (e) {} }
      return placed;
    }
    for (let c = 0; c < cols && placed < MAXPF; c++) {
      for (let r = 0; r < rows && placed < MAXPF; r++) {
        const lx = cols > 1 ? (xHi - c * dxc) : (xLo + xHi) * 0.5;
        const lz = rows > 1 ? (zLo + r * dzc) : (zLo + zHi) * 0.5;
        if (b.clearFloorPoint && !b.clearFloorPoint(lx, lz, groundFloor ? 1.8 : 1.4)) continue;   // skip stair/door aisle
        // Flush low-profile turntable pad (4 cm) so real drivable tyres roll smoothly off it
        b.lbox(lx, Y + 0.16, lz, 3.7, 0.04, 3.7, 0xb4b9bf, { cast: false });
        b.lbox(lx, Y + 0.185, lz, 3.6, 0.015, 3.6, PADC, { cast: false, plat: true });   // the dark top inside its bright rim
        // Alternate angle gently (~20 deg) so every nose aims cleanly toward the bay/glass
        const model = cars ? cars[idx % cars.length] : pickCarModel(kind === "chop" ? 0x8a1f24 : 0xe88a3c);
        const ang = yaw + ((r + c) & 1 ? 0.34 : -0.34);
        const use = limited(placed) || model || pickCarModel(0xe88a3c);
        // Queue a REAL drivable vehicle (materialized by vehicles.js into CBZ.cityCars)
        // instead of baking static un-takable scenery geometry into the shell.
        const rec = queueIndoorCar(b, {
          kind: kind, model: use, color: use && use.color,
          lx: lx, ly: Y + 0.18, lz: lz, ang: ang, floorY: Y,
        });
        if (rec && kind === "carlot" && b.group) {
          let L = SHOWCARS.get(b.group);
          if (!L) SHOWCARS.set(b.group, L = []);
          L.push(rec);
        }
        idx++; placed++;
      }
    }
    // If vehicle system is already live (streamed town / late build), materialize immediately
    if (placed > 0 && CBZ.citySpawnIndoorCars && CBZ.city && CBZ.city.arena) {
      try { CBZ.citySpawnIndoorCars(); } catch (e) {}
    }
    return placed;
  }
  // city builder hook: dress each UPPER floor of a dealership as more showroom
  // (the catalog index carries across floors via the caller).
  CBZ.cityFurnishShowroomFloor = function (b, kind, door, baseY, startIdx) { return showroomFloor(b, kind, door, baseY, startIdx); };

  // Parked cars on the Spire Mega-Tower's ground-floor garage deck: real
  // drivable CBZ.cityCars vehicles beside the hangar bay, so you can walk up
  // and drive any of them straight out. The -x side is the lift's. On the +x
  // side the fire stair may stand (b.stairPlan, reserved before this is
  // called): a car goes to the nearest place along the wall that is clear of
  // the stair, its door and the other car, or it is not there.
  function deckCars(b, w, d) {
    const x = w * 0.27, HW = 1.15, HL = 2.6, taken = [];      // (half a car, with room to open a door)
    const kept = [b.stairPlan && b.stairPlan.rect, b.stairPlan && b.stairPlan.mouth].concat(b.keepRects || []);
    const free = function (z) {
      if (Math.abs(z) + HL > d / 2 - WT - 0.4) return false;
      const c = { x0: x - HW, x1: x + HW, z0: z - HL, z1: z + HL };
      for (const r of kept) if (r && rectsHit(c, r, 0.1)) return false;
      for (const r of taken) if (rectsHit(c, r, 0.3)) return false;
      taken.push(c);
      return true;
    };
    for (const s of [{ z: -d * 0.27, c: 0x2e86de }, { z: d * 0.27, c: 0x8e44ad }]) {
      let z = null;
      for (let k = 0; k < 24 && z == null; k++) { const q = s.z + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 0.6 * Math.sign(-s.z); if (free(q)) z = q; }
      if (z == null) continue;
      queueIndoorCar(b, {
        kind: "deck", model: pickCarModel(s.c), color: s.c,
        lx: x, ly: 0.18, lz: z, ang: 0, floorY: 0,
      });
    }
    if (CBZ.citySpawnIndoorCars && CBZ.city && CBZ.city.arena) {
      try { CBZ.citySpawnIndoorCars(); } catch (e) {}
    }
  }

  // ===== THE MEGA-TOWER — the flagship skyscraper, the tallest in the game =====
  // ~30 storeys (DOUBLE the 15-storey island Twin Towers). It reuses makeBuilding's
  // proven enterable shell + switchback stairs scaled tall, so it's fully
  // climbable; makeBuilding's "modern" path already hangs a floor-to-ceiling glass
  // CURTAIN WALL on every storey (perf-safe: shared cached glass mat, capped pane
  // count per face). The ground floor is a wraparound HANGAR/garage deck (drive in
  // from any side). The top floor is a lavish PENTHOUSE (furnishPenthouse) with a
  // clean swing DOOR off the elevator landing. The rooftop HELIPAD is added by the
  // worldgen post-pass via makeHelipad (which also sets lot.building.helipad).
  //
  // Tags set: lot.building.home (penthouse tier), lot.building.hangar {x,z,w,d},
  // lot.building.helipad (by makeHelipad), lot.building.garage, lot.building.elevatorPad.
  // Returns { b, penthouseDoor } for the worldgen caller + CBZ.cityMegaTower().
  let _megaTower = null;   // { lot, penthouseDoor } cached for CBZ.cityMegaTower()
  function makeMegaTower(root, lot, w, d, side, door, doorPt, FLAGSHIP) {
    const STOREYS = 52;                                  // massive skyline anchor (~166m at FH=3.2)
    const color = 0x223040;                              // dark glass-tower mullion tone
    // reuse the proven shell: tall enough that makeBuilding's `modern` (storeys>=3)
    // curtain-wall path lights up on every floor; garageGround makes the ground a
    // drive-in deck. Stairs auto-engage (storeys>1, lot is wide), so it's climbable.
    // the flagship always lands on a core/commercial lot (see the lux-lot pick
    // above) — kit it as "core" explicitly (makeMegaTower has no city/districtKind
    // in scope) so it keeps the glassiest, cleanest split-grammar mix.
    // THE EXECUTIVE FLOOR (CBZ.CONFIG.EXEC_TOP_OFFICE): storey 50 — directly
    // under the penthouse — is the Executive origin's suite, dressed by
    // city/exec_office.js. The natatorium slides one storey down. The curtain
    // wall goes CLEAR glass (the same pooled see-through panes office towers
    // use — identical instanced draw calls) because the whole point of the
    // suite is SEEING the city 160m below; the reflective mirror kit is
    // near-opaque from inside. Flag off → the exact old layout + mirror skin.
    const EXECF = !!(CBZ.CONFIG && CBZ.CONFIG.EXEC_TOP_OFFICE);
    const execY = (STOREYS - 2) * FH;
    // THE SUITE HAS TO SEE OUT. The flagship wears a skyline facade grammar
    // (megabrace.js's "Braced Tube", named in shellOpts below), and those
    // grammars skin the tower in a CONTINUOUS dark
    // window field standing 0.04-0.2 m proud of the glass, with X-brace and
    // megacolumn blocks up to ~1.7 m thick whose inner faces reach a metre
    // INTO the rooms. From storey 50 that read as opaque brown panels in
    // every bay and as floating planks / boxes over the floor by the sills.
    // Two keep-clear volumes for the facade kit's carve: nothing a grammar
    // lays may stand inside the executive storey's footprint, and nothing
    // within 0.35 m of the wall may cross its window band. The spandrel
    // lines at the slab edges and the outer faces of any brace or column
    // stay, so from the street the structure still reads continuous.
    // EVERY STOREY, not only 50: the same brace and megacolumn blocks poke a
    // metre into the flats, the pool floor and the penthouse on every other
    // storey. So the whole footprint, garage deck to roof slab, is keep-clear:
    // anything a grammar lays inside the wall plane is carved away and only
    // the parts standing outside the building survive. The executive storey
    // additionally keeps its window band clear so the suite sees out.
    const bodyClear = { x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2, y0: 0.01, y1: STOREYS * FH - 0.01 };
    const execClear = EXECF ? [
      bodyClear,
      { x0: -w / 2 - 0.35, x1: w / 2 + 0.35, z0: -d / 2 - 0.35, z1: d / 2 + 0.35, y0: execY + 0.5, y1: execY + FH - 0.4 },
    ] : [bodyClear];
    /* THE HANGAR BAY. The deck keeps the owner's F-35A (15.7 m long, 10.7 m
       span, 4.4 m to the fin tips), on a storey 3.2 m tall: the jet stands in
       a DOUBLE-HEIGHT bay (storey 1's slab is open over it, 6.4 m clear) that
       runs out to a 13 m x 5.6 m hangar door on a street face, nose to the
       door. The bay is on the z axis (faces 0/1): the stair strip and the lift
       are on -x, the deck cars stand at |x| 7.6 (outside the 13 m slot). */
    const HB_FACE = (side === 0 || side === 1) ? side : 1;
    const HB = { s: HB_FACE, w: 13, h: 2 * FH - 0.8, slotW: 13, tail: 9.5 };
    // THE FLAGSHIP NAMES ITS GRAMMAR. With no spec it fell to the automatic
    // pick's drive-in branch, which hands a neighbourhood's SHOP front to
    // anything with a parking deck: a 52-storey Chicago-loft walk-up in
    // navy brick, the tallest thing on the map reading as a black window grid.
    // It is the Braced Tube (city/facades/megabrace.js, the Hancock Center).
    const shellOpts = { garageGround: true, district: "core", keepClear: execClear, reach: (lot.w - w) / 2, hangarBay: HB, dress: { style: "megabrace", helideck: true } };
    shellOpts.facadeBake = "city-megabrace";
    if (EXECF) shellOpts.glassKind = "clear";
    const b = makeBuilding(root, lot.cx, lot.cz, w, d, STOREYS, color, side, shellOpts);
    // (the flats' planner and the lift's pick both read this: city/res_plan.js)
    b.megaDeck = true;
    // storey 1 opens over the bay: from behind the jet's tail out to the door
    const hbOut = HB_FACE === 1 ? 1 : -1;
    const hz0 = hbOut > 0 ? -HB.tail : -(d / 2), hz1 = hbOut > 0 ? d / 2 : HB.tail;
    if (CBZ.cityCarveShaft) {
      CBZ.cityCarveShaft(b, lot.cx, lot.cz + (hz0 + hz1) / 2, HB.slotW / 2, (hz1 - hz0) / 2, { levels: [1] });
    }
    // THE FIRE STAIR. A drive-in deck reserves no core (makeBuilding skips
    // garageGround), so 52 storeys were reached by the lift alone and the
    // flats by nothing when it was out. The tower gets the city's switchback
    // core like every other shell: reserved here, before the executive suite,
    // the flats' planner and the lift's pick, so all of them plan round it
    // (it lands clear of the hangar bay, which is reserved just above).
    if (!b.stairPlan && CBZ.cityStairPlan) {
      const sp = CBZ.cityStairPlan(b);
      if (sp) { b.stairPlan = sp; b.shaftRects.push(sp.rect); b.keepRects.push(sp.mouth); }
    }
    // a rail round the open edge upstairs (the three sides that are not the door)
    {
      const ry = FH + 0.55, rx = HB.slotW / 2 + 0.06, zIn = hbOut > 0 ? hz0 : hz1;
      const zA = Math.min(hz0, hz1) + (hbOut > 0 ? 0 : WT), zB = Math.max(hz0, hz1) - (hbOut > 0 ? WT : 0);
      for (const sx of [-1, 1]) b.lbox(sx * rx, ry, (zA + zB) / 2, 0.08, 1.0, zB - zA, 0x8a939c, { solid: true });
      b.lbox(0, ry, zIn - hbOut * 0.06, HB.slotW + 0.2, 1.0, 0.08, 0x8a939c, { solid: true });
    }
    const topY = (STOREYS - 1) * FH;                      // the top interior floor (penthouse)
    deckCars(b, w, d);                                   // a few parked cars so the hangar deck reads as one
    // On phone, defer the Mega-Tower's 48 apartment floors + pool + penthouse
    // until the player enters/rises in the tower (keeps ground hangar deck,
    // exterior shell, doors, elevator, and helipad 100% live while saving ~5k meshes at boot).
    // (a floor at a time: config.js CBZ.steps, core/batch.js lazyFurnishSteps)
    const furnishMegaUpper = CBZ.steps(function* () {
      furnishPenthouse(b, topY);
      for (let k = 1; k < STOREYS - 1; k++) {
        if (k === 1) continue;                               // the hangar's upper storey: the bay is open through it
        yield;
        if (k === 2) {
          // Floor 2 (first full floor directly above the hangar bay): dedicated
          // multi-screen CCTV Security Control Room watching the tower & city!
          if (!dressFloorWith(b, k * FH, "securityroom")) furnishApartmentFloor(b, k * FH, k);
          b.securityFloor = k * FH;
          continue;
        }
        if (EXECF && k === STOREYS - 2) continue;           // the executive suite — dressed below
        if (k === STOREYS - (EXECF ? 3 : 2)) furnishPoolFloor(b, k * FH);
        else furnishApartmentFloor(b, k * FH, k);
      }
    });
    if (EXECF) {
      // exec_office.js (loads after this file; the city builds long after both)
      // owns the suite: one corner office, one meeting room, one reception,
      // acres of floor. It stamps b.execOffice = { floorY, spawn, … } which the
      // Executive origin + the express lift + the rent-unit skips all read.
      // Fallback: the generic office dresser, so the floor is never bare.
      if (CBZ.cityFurnishExecOffice) bounded(b, "exec-office", function () {
        return CBZ.cityFurnishExecOffice(b, execY, lot);
      });
      else { furnishOfficeFloor(b, execY, 0); b.execOffice = { floorY: execY }; }
    }

    // (after the executive suite: the lift's slot is picked with its keep-clear
    // anchors known, whoever asks first; city/res_plan.js asks from the flats)
    if (CBZ.deviceClass === "phone") {
      queueLazyInterior(b, lot.cx, lot.cz, furnishMegaUpper, { r: 55, minY: 4 });
    } else {
      furnishMegaUpper();
    }
    // A clean PENTHOUSE DOOR off the elevator landing on the top floor. The shell's
    // ground door slot was consumed by the garage deck, so the penthouse gets its
    // own swing door at floor level `topY`, set into the stairwell-side wall the
    // elevator lands beside — a real shut/open threshold into the living space.
    // It is an interior door (no exterior wall to pierce), so we hand it a short
    // partition wall + the standard hinged leaf, framed and flush like every door.
    // (the door stands in the foyer's inner wall, where the penthouse's plan
    // puts it: city/penthouse.js. No plan: the old spot, with a stub of wall
    // either side for the leaf to seat into.)
    let phPlan = null;
    try { phPlan = CBZ.cityPenthouse ? CBZ.cityPenthouse.plan(b) : null; } catch (e) { phPlan = null; }
    const phDoorLocal = phPlan ? phPlan.door : { x: -(w / 2) + WT + 5.2, z: 0, nx: 1, nz: 0 };
    if (!phPlan) {
      const partW = 0.4, gap = DOORW;
      for (const s of [-1, 1]) {
        const pz = phDoorLocal.z + s * (gap / 2 + 1.4 + partW / 2);
        b.lbox(phDoorLocal.x, topY + (DOORH - 0.15) / 2 + 0.02, pz, partW, DOORH - 0.15, 2.8, 0x2a323c, { solid: true });
      }
    }
    const phDoorRec = makeDoorPanelAtY(b.group, lot.cx, lot.cz, phDoorLocal, DOORW, topY, b);
    if (phDoorRec) (b.doors || (b.doors = [])).push(phDoorRec);
    const penthouseDoor = { x: lot.cx + phDoorLocal.x + phDoorLocal.nx * 1.6, z: lot.cz + phDoorLocal.z + phDoorLocal.nz * 1.6,
      nx: phDoorLocal.nx, nz: phDoorLocal.nz, y: topY };

    // tag the lot's building + the penthouse HOME record (the apex tier)
    lot.kind = "tower";
    lot.building = { ...b, name: FLAGSHIP.name, sign: color, side, door: doorPt };
    lot.building.home = {
      tier: FLAGSHIP.tier, id: FLAGSHIP.id, name: FLAGSHIP.name, price: FLAGSHIP.price, rent: 0,
      sqft: FLAGSHIP.sqft, beds: 2, garage: FLAGSHIP.garage, elevator: true,
      flagship: true, listed: true, owned: false,
      // OWNING THE MEGA-TOWER = an airbase: a rooftop HELIPAD + a podium HANGAR.
      // These flags are the WHY behind the price — Phase 3 reads g.cityOwnsHeli /
      // g.cityOwnsHangar + the helipad to spawn + fly the missile chopper / F-22.
      helipad: true, hangar: true,
      // the penthouse lives on the TOP interior floor; the elevator lands here.
      floorY: topY, loftY: topY, blurb: FLAGSHIP.blurb, door: penthouseDoor,
    };
    // the parking deck IS the ground floor; retrieved cars appear just outside a bay
    lot.building.garage = { x: door.x + door.nx * 3.0, z: door.z + door.nz * 3.0, spots: [] };
    lot.building.elevatorPad = { x: lot.cx - (w / 2 - 2.0), z: lot.cz, floorY: topY };
    lot.building.poolY = (STOREYS - (EXECF ? 3 : 2)) * FH;   // the lift stops at the pool (city/elevators.js)
    // the HANGAR: the ground/podium drive-in bay (a flagged WORLD-space zone). A
    // ground-level bay the size of the deck footprint, centred on the lot — Phase 3
    // reads this to place + roll out the F-22 once the hangar is bought.
    lot.building.hangar = { x: lot.cx, z: lot.cz, w: w - 2 * WT, d: d - 2 * WT, y: 0,
      heading: hbOut > 0 ? 0 : Math.PI, clear: 2 * FH, door: { face: HB_FACE, w: HB.w, h: HB.h } };

    _megaTower = { lot, penthouseDoor };
    return { b, penthouseDoor };
  }

  // build a hinged door whose whole rig sits at interior floor height `baseY`
  // (for the penthouse, which has no ground-floor wall to pierce). Reuses
  // makeDoorPanel, then lifts the pivot + frame/header meshes added during this
  // call up to baseY. Cheap: a handful of meshes, identical clean leaf/frame.
  function makeDoorPanelAtY(bgroup, ox, oz, localDoor, panelW, baseY, building) {
    const before = bgroup.children.length;
    const rec = makeDoorPanel(bgroup, ox, oz, localDoor, panelW);
    // lift every mesh/group makeDoorPanel just appended (jambs, header, pivot) up
    for (let i = before; i < bgroup.children.length; i++) bgroup.children[i].position.y += baseY;
    // lift the height-gated collider too so it blocks at the penthouse floor
    if (rec.col) { rec.col.y0 += baseY; rec.col.y1 += baseY; }
    rec.doorY = baseY;   // only auto-open when an actor is near this floor in Y
    rec.building = building || null;
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return rec;
  }

  // THE GANG'S STASH: a record, not a mesh. It sits at the back-centre of the
  // plate; the walk-in fit-out (city/fitout_gang.js) stands the count table
  // and the real duffel there and moves stash.x/z onto the table. (This used
  // to be a 1 m eager box glowing in the gang's colour: the "pink box".)
  function makeStash(b, lot) {
    lot.building.stash = {
      x: lot.cx, z: lot.cz + (b.d / 2 - 2.6), looted: false,
      // wealth set when the gang takes the building (city/gangs.js may bump it)
      cash: 300 + ((b.storeys || 1) * 150), drugs: 1 + ((b.storeys || 1)), weapon: null,
      mesh: null,
    };
  }

  // ---- OWNERSHIP -----------------------------------------------------------
  // EVERY lot ends up with lot.building.owner = {type, id, name, buyable}. One
  // canonical field name (`owner`) consumed by zillow/gangs. Names come from a
  // deterministic pool so the same lot reads the same proprietor each run.
  const PROPRIETORS = ["Marcus Webb", "Lena Cho", "Tony Russo", "Dev Patel", "Rosa Vega",
    "Grant Okafor", "Mei Lin", "Sal Bianchi", "Nadia Haq", "Cole Brennan", "Yuki Tanaka",
    "Priya Rao", "Omar Said", "Greta Voss", "Hank Doyle", "Ivy Nguyen"];
  const LANDLORDS = ["Crestview Holdings", "B. Falcone", "Sunset Property Co", "M. Delgado",
    "Harborline LLC", "K. Sorensen", "Pinnacle Residential", "T. Okonkwo", "Ridgeway Estates",
    "V. Castellano", "Northgate Rentals", "A. Lindqvist"];
  function nameFor(pool, lot, idx) {
    const seed = ((lot.i | 0) * 31 + (lot.j | 0) * 17 + (idx | 0) * 7) >>> 0;
    return pool[seed % pool.length];
  }
  // stamp a single canonical owner. For homes the `type` is a live getter off
  // home.owned, so the EXISTING realestate home.owned reset flips it back to
  // 'landlord' on a new run — no parallel un-reset state in this file.
  // STARTING-CASH SEED for the wallet ledger (LE6). WHY: a shop must be able to
  // pay a clerk's wage on day one, and a landlord needs a float to be owed rent
  // against — without a believable opening balance the ledger reads $0 and no
  // money ever moves. We scale the seed by what the business plausibly holds:
  // a bank/casino/jeweller sits on a vault, a food cart on pocket change; a
  // landlord's float tracks the rent they collect. This is a PLAIN data property
  // dropped alongside the owner stub — wallet.js (LE1) lazily creates _acct if
  // absent and PREFERS lot._company.cash once companies.js routes a real company
  // here, so this is only the pre-company fallback (and the wage/rent float).
  const ACCT_SEED = { bank: 9000, casino: 8000, jewelry: 6500, security: 5000, realtor: 4200, carlot: 4000, chop: 3000, gym: 2200, clothing: 2000, guns: 2400, pawn: 2600, bar: 2800, gas: 1600, drugs: 1800, hospital: 3500, cityhall: 5000, arena: 4000, raceway: 3600, transit: 2000, food: 900 };
  // the new civic trades bring their own opening float (city/buildings_civic.js
  // owns the table; merged here so stampOwner needs no special case).
  if (CBZ.CIVIC_ACCT_SEED) for (const ck in CBZ.CIVIC_ACCT_SEED)
    if (ACCT_SEED[ck] == null) ACCT_SEED[ck] = CBZ.CIVIC_ACCT_SEED[ck];
  function stampOwner(lot, idx) {
    const b = lot.building; if (!b || b.owner) return;
    const kind = lot.kind;
    if (kind === "abandoned") {
      b.owner = { type: "gang", id: null, name: "(gang turf)", buyable: false };  // gangs.js sets owner.id
    } else if (b.shop) {
      const sk = (b.shop && b.shop.kind) || "store";
      const seed = (ACCT_SEED[sk] != null ? ACCT_SEED[sk] : 1500) + (((b.storeys || 1) - 1) * 250);
      b.owner = { type: "business", id: null, name: nameFor(PROPRIETORS, lot, idx), buyable: true, _acct: { cash: seed } };
    } else if (b.home) {
      const home = b.home, landlord = nameFor(LANDLORDS, lot, idx);
      // a landlord float scaled by what this place rents for (so rent can be
      // owed/paid out of a believable balance). Cheap micro-units → small float.
      const rent = (home.rent || 0);
      const rentSeed = Math.round(400 + rent * 6 + (b.storeys || 1) * 80);
      b.owner = {
        id: null, buyable: home.listed !== false,   // only the curated ladder is for sale
        _acct: { cash: rentSeed },                  // plain data float ALONGSIDE the getters
        get type() { return home.owned ? "player" : "landlord"; },
        get name() { return home.owned ? "You" : landlord; },
      };
    } else {
      // any other real building (towers without a home record, etc.)
      b.owner = { type: "landlord", id: null, name: nameFor(LANDLORDS, lot, idx), buyable: true, _acct: { cash: 600 + (b.storeys || 1) * 90 } };
    }
  }

  // a streamed job's panes / veneer become pools at the END of
  // the job (core/citystream.js), so the pools are that job's own objects
  CBZ.cityFlushPools = function () {
    if (CBZ.flags && CBZ.flags.flush) CBZ.flags.flush();      // (pooled later they were in no parcel: they stayed when it went, and one more stood in the same place at each return)
    if (pendingGlass.length) buildGlassPools();
    if (pendingTrim.length) buildTrimPools();
    if (pendingMasonry.length) buildMasonryPools();
    if (CBZ.houseSkin) CBZ.houseSkin.flush();
    if (CBZ.facadeNumbersFlush) CBZ.facadeNumbersFlush();
    if (CBZ.wallFix) CBZ.wallFix.flush();
  };
  // the module lists a streamed job writes to (freed with it)
  if (CBZ.streamBus) {
    CBZ.streamBus(cityGlass, "cityGlass"); CBZ.streamBus(cityDoors, "cityDoors");
    // (every pool of panes, window bars and bricks ever made stood in these: core/citystream.js letGo)
    CBZ.streamBus(glassPools, "glassPools"); CBZ.streamBus(litPools, "litPools"); CBZ.streamBus(masonryPools, "masonryPools");
  }
  // a freed job's broken panes take their teeth and their windows' rooms out
  // of the shared pools (those outlive every job)
  if (CBZ.streamBusHook) CBZ.streamBusHook({
    mark: function () { return cityGlass.length; },
    since: function (m) { return cityGlass.slice(m); },
    drop: function (items) {
      for (const gp of items) if (gp.teethIds || (gp.win && (gp.win.room || gp.win.fit))) dropHole(gp);
      if (!shatteredList.length) return;
      const gone = new Set(items);
      for (let i = shatteredList.length - 1; i >= 0; i--) if (gone.has(shatteredList[i])) { shatteredList.splice(i, 1); shatteredPanes = Math.max(0, shatteredPanes - 1); }
    },
  });
  // ---- PHONE LAZY BUILDING INTERIORS + SURFACE/ROOFPLANT MEMORY PASSES ----
  function makeLocalRng(seed) {
    let s = (seed | 0) || 1337;
    return function () { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) % 100000) / 100000; };
  }
  function currentEye(city) {
    const P = CBZ.player, S = CBZ.slice, cam = CBZ.camera;
    if (P && P.pos && (P.pos.x || P.pos.z)) return { x: P.pos.x, z: P.pos.z };
    if (S && S.stream) return { x: S.x || 0, z: S.z || 0 };
    if (cam && cam.position && (cam.position.x || cam.position.z)) return { x: cam.position.x, z: cam.position.z };
    return (city && city.center) || { x: 0, z: 0 };
  }
  function isFarForPhone(x, z, city, dist) {
    if (CBZ.deviceClass !== "phone") return false;
    const e = currentEye(city);
    const dx = x - e.x, dz = z - e.z;
    const lim = dist != null ? dist : 85;
    return dx * dx + dz * dz > lim * lim;
  }
  /* The queue, the rule that starts a build and what becomes of what it
     builds are core/batch.js's (THE FAR INTERIOR: a late interior goes
     through the same merge, pools and freeze as a boot one, the tick it is
     built). A page without that file furnishes now. */
  function queueLazyInterior(b, ox, oz, fn, opts) {
    if (CBZ.cityQueueLazyInterior) return CBZ.cityQueueLazyInterior(b, ox, oz, fn, opts);
    fn();
    return null;
  }

  function optimizeCitySurfaces(root) {
    if (!root || !CBZ.gpuOnlyAttrs) return;
    for (let i = 0; i < root.children.length; i++) {
      const o = root.children[i];
      if (!o || !o.isMesh || !o.geometry) continue;
      if (o.name === "street-footway" || o.name === "mainland-city-surface") {
        CBZ.gpuOnlyAttrs(o.geometry, ["normal", "color"]);
      }
    }
  }
  function dedupRoofPlantPools(root) {
    if (!root) return;
    const canon = Object.create(null);
    for (let i = 0; i < root.children.length; i++) {
      const o = root.children[i];
      if (!o || !o.isInstancedMesh || !o.geometry || !o.name || o.name.indexOf("roofplant-") !== 0) continue;
      const g = o.geometry;
      if (g._cbzRoofShared) continue;
      const key = o.name;
      const first = canon[key];
      if (!first) {
        canon[key] = g;
        g._cbzRoofShared = true;
        if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(g, ["normal", "color"]);
      } else if (first !== g && g.attributes && first.attributes &&
          g.attributes.position && first.attributes.position &&
          g.attributes.position.count === first.attributes.position.count) {
        for (const ak in first.attributes) g.attributes[ak] = first.attributes[ak];
        if (first.index) g.index = first.index;
        g._cbzRoofShared = true;
      }
    }
  }
  let _postOptRoot = null;
  if (CBZ.onUpdate) {
    CBZ.onUpdate(36.85, function () {
      const gm = CBZ.game;
      if (!gm || gm.mode !== "city") return;
      const A = CBZ.city && CBZ.city.arena;
      if (!A || !A.root || A.root === _postOptRoot) return;
      _postOptRoot = A.root;
      optimizeCitySurfaces(A.root);
      dedupRoofPlantPools(A.root);
    });
  }

  // Separate parcels keep the original shops, landmark reservations and lot ids.
  // Place only after the annex and the ground/water regions have been built.
  CBZ.cityOutskirts = CBZ.steps(function* (city) {              // (a house at a time: config.js)
    if (!CBZ.cityClearParcel || !city.homeLots || !city.shopLots) return;
    const occupied = city.lots.concat(city.annex && city.annex.lots || []);
    const clearParcel = CBZ.cityParcelFilter ? CBZ.cityParcelFilter(city, occupied, []) :
      (x, z, w, d) => CBZ.cityClearParcel(city, occupied, [], x, z, w, d);
    const metros=(CBZ.metroCities || []).concat(CBZ.metroCountryside || []);
    const specs = [
      ["Ivory Ridge Mansion","greekrev",0xf4efe1,24,16,2,4200000,"18 North Ridge Drive",{garden:"formal"}],
      ["Foxglove Hall","manor",0xb48b73,20,16,3,3650000,"62 Foxglove Lane",{garden:"yew",walls:"brick"}],
      ["Villa Solana","romanvilla",0xe5c697,22,18,2,2950000,"27 Sunset Terrace",{garden:"south",design:"belvedere",stucco:0xd3a868}],
      ["Royale Casino","casino",0xcc9a37,18,16,2,0,"310 Bay Road"],
      ["Crown Bank","bank",0x487fd7,16,14,2,0,"84 Valley Parkway"],
      ["Royale Casino","casino",0xcc9a37,18,16,2,0,"711 Ridge Road"],
      ["Crown Bank","bank",0x487fd7,16,14,2,0,"208 Bay Road"]
    ];
    // Keep every existing parcel id and first choice of site. The new
    // homes share a single pass over the streets, including on a phone.
    const existing = specs.length;
    if (CBZ.cityEstate) specs.push(
      ["Glasswater House","terracevilla",0xe2e5e0,23,17,2,4800000,"15 Glasswater Lane",{garden:"modern",design:"pavilion"}],
      ["Villa Alba","spanish",0xe7c591,21,15,2,3350000,"91 Alba Drive",{garden:"south"}],
      ["Copper Falls","terracevilla",0xb3aca1,20,16,3,6200000,"72 Copper Falls Road",{garden:"modern",design:"prairie",fh:3.4}],
      ["Hawthorn Court","grandvictorian",0x71889a,19,15,3,3900000,"12 Hawthorn Court",{garden:"cottage",design:"queenanne"}],
      ["The Cypresses","romanvilla",0xeac691,23,16,2,4300000,"31 Cypress Crescent",{garden:"south",design:"palladian",reach:5,porch:5.6}],
      ["Slate House","terracevilla",0x71828d,22,15,2,4050000,"58 Slate Heights",{garden:"modern",design:"barns"}],
      ["Linden Hall","georgian",0xeee4cd,21,17,2,3850000,"8 Linden Terrace",{garden:"formal",design:"georgian",reach:2.4}],
      ["The Overlook","terracevilla",0xe4dfd4,24,17,3,6950000,"40 Overlook Drive",{garden:"modern",design:"terraces",reach:4.6,fh:3.4}]
    );
    let nextStreet=0, attempts=0;
    // Reserve the entire garden against a flat street. The lot normal points
    // out to the curb, opposite the inward-facing interaction normal.
    const streets = city.roads.filter(r => (r.metro || r.grid || r.district === "island") &&
      r.len >= 60 && !r.elevated && !r.ramp && !r.bridge && !r.median);
    const range = r => Math.hypot(r.x-city.center.x, r.z-city.center.z);
    const terrain=city.mapTerrain;
    const shore=terrain && terrain.shoreAt;
    const coast=shore && CBZ.CONFIG.CONTINENT_COAST!==false;
    const verge=3.25;
    streets.sort((a,b) => range(a)-range(b));
    function segHitsBox(ax, az, bx, bz, x0, x1, z0, z1) {
      const dx = bx - ax, dz = bz - az;
      let t0 = 0, t1 = 1;
      const clip = (p, q) => {
        if (Math.abs(p) < 1e-9) return q >= 0;
        const t = q / p;
        if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
        else { if (t < t0) return false; if (t < t1) t1 = t; }
        return true;
      };
      return clip(-dx, ax - x0) && clip(dx, x1 - ax) && clip(-dz, az - z0) && clip(dz, z1 - az);
    }
    function estateSite(width,depth,opts) {
      const minDist=(opts && opts.minDist) || 460;
      const commercial=!!(opts && opts.commercial);
      const frontage=commercial ? width+10 : width+14, length=commercial ? depth+12 : depth+20;
      const extra=!!(opts && opts.extra);
      for (let i=extra?nextStreet:0;i<streets.length;i++) {
        const r=streets[i];
        if (extra) nextStreet=i+1;
        const w=r.vertical?length:frontage, d=r.vertical?frontage:length;
        const offset=r.w/2+verge+length/2;
        const limit=(r.len-frontage)/2-10;
        for (let t=0;t<=limit;t+=8) for (const along of t?[t,-t]:[0]) for (const sign of [-1,1]) {
          const nx=r.vertical?sign:0, nz=r.vertical?0:sign;
          const cx=r.x+(r.vertical?0:along)-nx*offset;
          const cz=r.z+(r.vertical?along:0)-nz*offset;
          const distance=Math.hypot(cx-city.center.x,cz-city.center.z);
          if (distance<minDist || distance>2400) continue;
          if (extra && ++attempts>1600) return;
          // cityClearParcel adds four metres on each edge and a 3 m road buffer.
          if (!clearParcel(cx,cz,w-8,d-8)) continue;
          const yLot=city.groundHeightAt ? Math.max(0.03,+city.groundHeightAt(cx,cz) || 0) : 0.03;
          if (yLot>0.20) continue;
          const vx0=cx-w/2+(nx<0?-verge:0), vx1=cx+w/2+(nx>0?verge:0);
          const vz0=cz-d/2+(nz<0?-verge:0), vz1=cz+d/2+(nz>0?verge:0);
          const rx=cx+nx*offset, rz=cz+nz*offset;
          if ((city.intersections || []).some(j=>Math.abs(j.x-rx)<w/2+9 && Math.abs(j.z-rz)<d/2+9)) continue;
          const near=metros.filter(m=>{
            const b=m.plan && m.plan.bounds;
            // Include streets and buildings on the far side of a boundary road.
            return m.id===r.metro || !b || (cx+60>=b.minX && cx-60<=b.maxX && cz+60>=b.minZ && cz-60<=b.maxZ);
          });
          // Local streets can end at this avenue without crossing the lot.
          // Keep the entire frontage out of those junctions, too.
          let clear=true;
          if (CBZ.metroEach) for (const m of near) {
            CBZ.metroEach(m,"bldgs",vx0-6,vx1+6,vz0-6,vz1+6,b=>{
              const radius=Math.hypot(b.w,b.d)/2;
              if (b.x+radius+3>vx0-3 && b.x-radius-3<vx1+3 && b.z+radius+3>vz0-3 && b.z-radius-3<vz1+3) clear=false;
            });
            CBZ.metroEach(m,"streets",Math.min(vx0,rx-w/2)-12,Math.max(vx1,rx+w/2)+12,Math.min(vz0,rz-d/2)-12,Math.max(vz1,rz+d/2)+12,s=>{
              if (!s.axis && s.pts && s.pts.length>1) {
                const sw=(s.w || 10)/2+3;
                for (let k=0;k+1<s.pts.length;k++) {
                  const p0=s.pts[k], p1=s.pts[k+1];
                  if (segHitsBox(p0.x,p0.z,p1.x,p1.z,vx0-sw,vx1+sw,vz0-sw,vz1+sw)) { clear=false; return; }
                  const dx=p1.x-p0.x, dz=p1.z-p0.z, l2=dx*dx+dz*dz;
                  const u=l2>0 ? Math.max(0,Math.min(1,((rx-p0.x)*dx+(rz-p0.z)*dz)/l2)) : 0;
                  if (Math.hypot(rx-(p0.x+dx*u),rz-(p0.z+dz*u))<frontage/2+sw) { clear=false; return; }
                }
                return;
              }
              if ((s.axis==="x")===r.vertical) return;
              const cross=r.vertical?rz:rx, along=r.vertical?rx:rz;
              if (Math.abs(s.at-cross)<frontage/2+s.w/2+3 &&
                  along>=s.a0-r.w && along<=s.a1+r.w) clear=false;
            });
          }
          for (let u=0;u<=6 && clear;u++) for (let v=0;v<=6;v++) {
            const x=vx0+(vx1-vx0)*(u/6), z=vz0+(vz1-vz0)*(v/6);
            const inLot=x>=cx-w/2-0.01 && x<=cx+w/2+0.01 && z>=cz-d/2-0.01 && z<=cz+d/2+0.01;
            const gh=city.groundHeightAt ? (+city.groundHeightAt(x,z) || 0) : 0;
            if ((coast && shore(x,z)<10) ||
                Math.abs(gh-yLot)>0.08 ||
                (CBZ.cityWaterAt && CBZ.cityWaterAt(x,z)) ||
                (CBZ.metroPointOpen && near.some(m=>!CBZ.metroPointOpen(m,x,z,inLot?3:0)))) {
              clear=false; break;
            }
          }
          if (!clear || (CBZ.colliders || []).some(c=>c.maxX>vx0 && c.minX<vx1 &&
              c.maxZ>vz0 && c.minZ<vz1)) continue;
          if (CBZ.terrainFlattenUnder) {
            CBZ.terrainFlattenUnder({minX:vx0,maxX:vx1,minZ:vz0,maxZ:vz1,pad:2,name:"outskirts "+(commercial?"shop":"estate")});
          }
          const side=nx?(nx<0?2:3):(nz<0?0:1);
          if (commercial) {
            const bw=r.vertical?depth:width, bd=r.vertical?width:depth;
            return {cx,cz,w,d,bw,bd,side,y:yLot,nx,nz,verge,streetFront:true};
          }
          const yard=CBZ.houseLot.plan({cx,cz,w,d,nx,nz,want:{w:width,d:depth},
            minW:width,minD:depth,front:10,rear:8,garageW:6,tier:"rich",estate:true});
          return {cx,cz,w,d,yard,side,y:yLot};
        }
      }
    }
    const place = function ([name,style,color,w,d,st,price,address,look],i) {      // look: what the grammar is told (city/facades/), its garden (city/estates.js)
      let lot=estateSite(w,d,price ? (i>=existing?{extra:true}:null) : {commercial:true,minDist:210});
      if (!price && !lot) for (let radius=210; radius<=1050 && !lot; radius+=32) {
        for (let k=0;k<36;k++) {
          const a=(i*5 + (k%2 ? -1 : 1)*Math.ceil(k/2))*Math.PI/18;
          const x=Math.round(city.center.x+radius*Math.sin(a)), z=Math.round(city.center.z-radius*Math.cos(a));
          if (!clearParcel(x,z,w+10,d+12)) continue;
          // The streamed suburbs have streets and buildings outside city.lots.
          const pad=Math.hypot(w/2+8,d/2+8);
          if (CBZ.metroPointOpen && metros.some(m=>{
            const r=m.plan && m.plan.bounds;
            if (r && (x<r.minX-pad || x>r.maxX+pad || z<r.minZ-pad || z>r.maxZ+pad)) return false;
            return !CBZ.metroPointOpen(m,x,z,pad);
          })) continue;
          if (city.groundHeightAt && [-1,0,1].some(u=>[-1,0,1].some(v=>
            Math.abs(city.groundHeightAt(x+u*w/2,z+v*d/2))>0.25))) continue;
          if ((CBZ.colliders || []).some(c=>c.maxX>x-w/2-3 && c.minX<x+w/2+3 && c.maxZ>z-d/2-4 && c.minZ<z+d/2+4)) continue;
          lot={cx:x,cz:z,w:w+10,d:d+12,side:z<city.center.z?1:0};
          break;
        }
      }
      if (!lot) return;
      Object.assign(lot,{i:100+i,j:100,district:0,outskirtsId:"outer_"+i,streetAddress:address,kind:price?"home":style});
      const {yard,side}=lot;
      const x=yard?yard.x:lot.cx,z=yard?yard.z:lot.cz;
      if (yard) { w=yard.w; d=yard.d; }
      else if (lot.bw && lot.bd) { w=lot.bw; d=lot.bd; }
      const door=doorInfo(x,z,w,d,side);
      const dress={style:price?style:style==="bank"?"stone":"artdeco",towerSide:yard&&yard.garage?(yard.driveAt>0?1:-1):undefined,...look},      // (its tower and the long porch stand away from the garage)
        fh=look?look.fh||(st>2?3.3:3.6):null;
      // Keep the kitchen or dining room connected to the garden, as in town.
      const backDoor=price && CBZ.cityHouse?.backDoor?.(w,d,st,side,x,z,fh,{cx:lot.cx,cz:lot.cz,wealth:1});
      const b=CBZ.cityMakeBuilding(city.root,x,z,w,d,st,price?color:0xd4cabc,side,
        {facade:"office",dress,fh:fh||undefined,stairs:price?false:undefined,retail:!price,house:!!price,backDoor});
      if (!b) return;
      lot.building=b;
      b.name=name; b.side=side; b.sign=color;
      b.door={x:door.x+door.nx*1.6,z:door.z+door.nz*1.6,nx:door.nx,nz:door.nz};
      if (price) {
        lot.wealth=1;
        b.home={id:lot.outskirtsId,name,price,tier:5,listed:true,owned:false,door:b.door,
          floorY:0,beds:4,sqft:Math.round(w*d*st*10.76),blurb:name+" · Private estate with "+st+" furnished floors."};
        if (CBZ.cityHouse) CBZ.cityHouse.furnish(b,lot);
        const land={...yard,verge,y:lot.y!=null?lot.y:0.03,storeys:st,wealth:1,tier:"rich",lot,estate:!!CBZ.cityEstate.grounds,style:"wall"};
        CBZ.houseLot.dress(city.root,land);
        if (land.estate) CBZ.cityEstate.grounds(city.root,land,b,look);
        city.homeLots.push(lot);
      } else {
        lot.chain=style==="casino" ? "royale" : "crown";
        b.shop={kind:style,name,sign:color,storeys:st,retail:true,chain:lot.chain};
        signAwning(b,side,w,d,color,name,style);
        if (lot.streetFront && city.root && THREE) {
          const onx=-door.nx, onz=-door.nz;
          const frontGap=((onx ? lot.w-w : lot.d-d)/2) || 6;
          const apronLen=frontGap+(lot.verge!=null?lot.verge:verge);
          const apronSpan=(onx?d:w)+4;
          const fx=x+onx*(w/2), fz=z+onz*(d/2);
          const yA=lot.y!=null?lot.y:0.03;
          const matFn=CBZ.cmat || CBZ.mat || (c=>new THREE.MeshLambertMaterial({color:c}));
          const apron=new THREE.Mesh(
            new THREE.BoxGeometry(onx?apronLen:apronSpan,0.09,onx?apronSpan:apronLen),
            matFn(0x9a9790)
          );
          apron.position.set(fx+onx*(apronLen/2),yA,fz+onz*(apronLen/2));
          apron.receiveShadow=true; apron.castShadow=false;
          apron.matrixAutoUpdate=false; apron.updateMatrix();
          apron.name="outskirts-forecourt";
          city.root.add(apron);
          {const aw=(onx?apronLen:apronSpan)/2,ad=(onx?apronSpan:apronLen)/2,ap=apron.position;
            CBZ.registerDrawnGround?.([{x0:ap.x-aw,x1:ap.x+aw,z0:ap.z-ad,z1:ap.z+ad,y:yA+0.045}],{name:"forecourt "+Math.round(ap.x)+","+Math.round(ap.z)});}
        }
        // Banks (city/bank.js) and casinos (city/casino.js) build their own
        // teller line / cashier cage in front of their strongroom / BOH band;
        // a generic counter 2.8 m off the back wall stood inside the vault/BOH.
        const bPlan = (style === "bank" && CBZ.bankPlan) ? CBZ.bankPlan(b) : null;
        const inx = door.nx, inz = door.nz;
        const counter = (bPlan && bPlan.counterBox) ? bPlan.counterBox
          : fitCounter(b,inx,inx*(w/2-2.8),inz*(d/2-2.8),inx?0.8:4.5,inz?0.8:4.5);
        if (style !== "casino" && !(bPlan && bPlan.counterBox)) {
          b.lbox(counter.ccx,0.6,counter.ccz,counter.cw,1.2,counter.cd,0x574536,{solid:true});
        }
        if (bPlan && bPlan.vendor) {
          b.vendorSpot={x:x+bPlan.vendor.x,z:z+bPlan.vendor.z,face:bPlan.vendor.face!=null?bPlan.vendor.face:Math.atan2(-inx,-inz)};
        } else {
          b.vendorSpot={x:x+counter.ccx+inx*1.2,z:z+counter.ccz+inz*1.2,face:Math.atan2(-inx,-inz)};
        }
        furnishShop(b,lot,door);
        if (CBZ.fitoutDeclare) CBZ.fitoutDeclare(b,0,"shop",CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b,0):null,
          {kind:style,name,counter:style==="casino"?null:{x:counter.ccx,z:counter.ccz,w:counter.cw,d:counter.cd},door:b.localDoor,flags:{retail:true}});
        furnishApartmentFloor(b,FH,i);
        city.shopLots.push(lot);
        // cityWorldGeo() runs the order-90 casino/bank landmass dress passes
        // BEFORE cityOutskirts() runs (world.js:812 vs 815), so outskirts
        // Royale Casinos and Crown Banks must dress here just like late town shells.
        if (style === "casino" && CBZ.dressCasino) {
          try { CBZ.dressCasino(city.root, lot); } catch (e) { console.error("[outskirts casino]", e); }
        }
        if (style === "bank" && CBZ.cityBankDress) {
          try { CBZ.cityBankDress(lot); } catch (e) { console.error("[outskirts bank]", e); }
        }
      }
      occupied.push(lot); city.lots.push(lot);
    };
    for (let i = 0; i < specs.length; i++) { yield; place(specs[i], i); }
    if (CBZ.mansions && CBZ.mansions.city) yield* CBZ.mansions.place(city, CBZ.mansions.city);       // (houses of several blocks on their own land: city/mansion_designs.js)
  });

  // (a build that can stop, config.js CBZ.steps: at every parcel)
  CBZ.cityBuildings = CBZ.steps(function* (city) {
    const root = city.root, rng = city.rng;
    if (CBZ.cityLazyInteriorReset) CBZ.cityLazyInteriorReset(root);
    _postOptRoot = null;
    optimizeCitySurfaces(root);
    const C = CBZ.CITY;
    const placed = [], abandonedLots = [], homeLots = [];
    // PROPS_PURPOSE: fresh world → drop every seat/bed/poster anchor from the
    // old one; the furnishing below re-registers them in placement lockstep.
    if (CBZ.propPurposeReset) CBZ.propPurposeReset();
    indoorCarQueue.length = 0;

    // ---- DISTRICT HEIGHT FIELD --------------------------------------------
    // WHY: the skyline should TELL you where the money is — the core towers
    // over you, commercial strips sit mid-rise, the projects and industry
    // squat low. Storey counts read lot.district (config.js CITY.districts).
    // Now that window glass is instanced, the extra storeys cost no pane draw
    // calls — only walls (which the batcher/collider model already absorbs).
    function districtKind(lot) {
      const D = (city.districts && city.districts[lot.district]) || null;
      return D ? D.kind : null;
    }
    /* ---- STREET IDENTITY: the deterministic district style table ---------
       OWNER: "many facades suck ... they take up street in gang life, and the
       facades feel random. Make it very not random."

       What was here: every lot rolled its own height (rng 4-8 + a land-value
       bonus), its own wall colour (TOWER_PALETTE / the shop's sign colour),
       brick-or-glass off a position hash, and then facade_kit.js dealt it one
       of 31 grammars off another position hash. Four independent dice per
       building, so no two neighbours agreed on anything.

       Now each district (config.js CITY.districts, 2x2 blocks each) is ONE
       street identity: one grammar family, one material pair, one height
       pair, one front setback. Neighbours vary DELIBERATELY: the checkerboard
       parity (i + j) picks the A or B entry of each pair, so a street reads
       A-B-A-B with a shared cornice rhythm instead of noise.

         grammar  facade kit style for homes/towers/hideouts ([A, B] or one)
         shop     style for storefront trades (ground storey kept clear for
                  the shop's glass, door, fascia and awning)
         storeys  [A, B] for towers/homes; shopSt = minimum for a shop.
         mixSt    MIXED USE (layout wave 2): on the core and commercial
                  streets a shopfront is the ground floor of a mid-rise, the
                  flats stacked over it to mixSt storeys, so the street wall
                  at eye level is the tallest in the city. Floors above shopSt
                  are fitted out LAZILY (city/fitout.js "flat": built when you
                  walk in, freed when you leave), so the height costs shell
                  geometry only, never an eager interior per storey. Drive-in
                  trades and civic porticoes keep their own heights.
                  THE CORE IS THE PEAK (layout wave, 2026-10-08): the walk-up
                  and tower lots of the commercial streets stand 8-10 storeys
                  and the projects 7-8, so the downtown is the tallest place
                  near the spawn and the boroughs step DOWN from it. Before,
                  they stood 4-5 and the Gang City West borough across the
                  harbour out-topped them with 10-27 storey towers.
                  city/zoning.js CORE_ST.downtown (10) is this street wall.
         setback  the street's MINIMUM metres from the wall to the footway's
                  back edge; the line is pushed back as far as the street's
                  grammars stand proud of their walls (streetSetbackFor), so
                  every porch, terrace and flight is built whole on the parcel.
                  makeBuilding opts.reach stays the parcel fence.
         walls    [A, B] wall tones (the grammar derives its trim from these)

       rng() draws are kept where the old code drew them (the value is simply
       no longer used), so the rest of the deterministic build is unchanged. */
    // the table: STREET_STYLE (module scope, above makeBuilding)
    const KIND_STYLE = { core: "Midtown", commercial: "Eastgate", residential: "Northpoint", projects: "Southside", industrial: "Ironworks" };
    function streetStyle(lot) {
      const D = (city.districts && city.districts[lot.district]) || null;
      return (D && STREET_STYLE[D.name]) || STREET_STYLE[KIND_STYLE[D && D.kind] || "Eastgate"];
    }
    function lotParity(lot) { return ((lot.i | 0) + (lot.j | 0)) & 1; }
    function pick2(v, lot) { return Array.isArray(v) ? v[lotParity(lot) % v.length] : v; }
    function streetDress(lot, storeys, asShop) {
      const id = asShop ? streetStyle(lot).shop : pick2(streetStyle(lot).grammar, lot);
      const def = CBZ.facadeDef ? CBZ.facadeDef(id) : null;
      if (!def || storeys < (def.minStoreys || 0) || storeys > (def.maxStoreys || Infinity)) return null;
      return { style: id };
    }
    // a house of flats has no shop under it: facades/walkup.js, in the street's own colour (the projects' tall slabs stay slabs)
    function flatsDress(lot, storeys) {
      const d = streetDress(lot, storeys, false), def = CBZ.facadeDef && CBZ.facadeDef("walkup");
      return d && def && storeys >= def.minStoreys && storeys <= def.maxStoreys && (d.style === "brick" || d.style === "stone" || d.style === "brutalist" && storeys <= 5) ? { style: "walkup" } : d;
    }
    function streetWall(lot) { return pick2(streetStyle(lot).walls, lot); }
    // the street's build line, deep enough for its facades (streetSetbackFor)
    function streetSetback(lot) { return streetSetbackFor(streetStyle(lot), lot.cx, lot.cz, lot.w, lot.d); }
    function districtStoreys(lot) {
      rng();   // the old per-lot height roll, drawn and discarded (RNG order preserved)
      return pick2(streetStyle(lot).storeys, lot);
    }

    let chopShop = null, realtor = null, luxury = null, luxBuilding = null, clubLot = null, gunLot = null, jewelryLot = null;
    /* THE APARTMENT BLOCKS ARE STREAMED BY CELL (streamed city only). A generic
       home's shell carries no rng draws, so it is queued here, per 200 m cell,
       and every cell becomes ONE job after the lot loop: a cell in sight runs
       at once (and is still a job the streamer can park and free when the
       player drives away, with its glass/deco/veneer pools its own); a cell
       out of sight waits until it is. The lot records (kind, door, home) are
       all written in the loop, in the same order as always. */
    const HOME_CELL = 200, homeCells = new Map();
    function homeCell(lot, fn) {
      const k = Math.floor(lot.cx / HOME_CELL) + "," + Math.floor(lot.cz / HOME_CELL);
      let c = homeCells.get(k);
      if (!c) homeCells.set(k, c = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, fns: [], lots: [] });
      c.lots.push(lot);
      c.minX = Math.min(c.minX, lot.cx - lot.w / 2); c.maxX = Math.max(c.maxX, lot.cx + lot.w / 2);
      c.minZ = Math.min(c.minZ, lot.cz - lot.d / 2); c.maxZ = Math.max(c.maxZ, lot.cz + lot.d / 2);
      c.fns.push(function () {
        if (isBuildingDown(lot, lot && lot.building)) return;
        if (CBZ.structure && CBZ.structure.condemned && CBZ.structure.condemned(lot)) return;
        fn();
      });
    }

    /* WHAT STANDS ON EACH PARCEL IS THE PLAN'S (city/downtown_plan.js:
       lot.plan.use): a trade by its kind, a civic building, the Apex tower
       ("lux"), a listed home ("home:<tier id>"), a block of flats, a hideout,
       the park, the motel; the street its door is on (lot.face); and, for the
       buildings the first sweep fitted interiors to, their storeys. This used
       to be a deal: a shuffled shop queue floated by an affinity table onto
       lots reserved by distance from the centre, City Hall on the most central
       lot, the civic trades on the next ten per cent, one listed home spread
       across the lot list, the rest rolled park / hideout / shop / flat on a
       distance-weighted coin. That is how a drug house came to stand between
       City Hall and the courthouse; it is gone. */
    const shopOfKind = function (k) { for (const sh of SHOPS) if (sh.kind === k) return sh; return null; };
    const CITYHALL_SHOP = shopOfKind("cityhall");

    // The property ladder is SHORT and every rung is a real, visitable building:
    // one lot per LISTED level (studio → aerie), plus the flagship Spire on the
    // lux lot. Every OTHER residence is a generic, occupied apartment (ranked for
    // the empire board, but NOT on the market) so Zillow stays a handful of
    // clearly-different LEVELS rather than a hundred near-identical listings.
    const HOME_TIERS = (C.homes || []).filter((h) => h.tier > 0);
    // THE APEX home goes on the lux lot as the MEGA-TOWER's penthouse. It is the
    // highest-tier flagship in the ladder: once RE adds the tier-6 "penthouse"
    // record (id "penthouse", flagship:true) it wins here; before that lands, the
    // existing tier-5 Spire flagship is the fallback so the city always builds.
    const FLAGSHIPS = HOME_TIERS.filter((h) => h.flagship);
    const FLAGSHIP =
      HOME_TIERS.find((h) => h.id === "penthouse") ||
      (FLAGSHIPS.length ? FLAGSHIPS.reduce((a, b) => (b.tier > a.tier ? b : a)) : HOME_TIERS[HOME_TIERS.length - 1]);
    // listed market rungs = everything that ISN'T the apex flagship (studio..aerie,
    // and the old Spire too if the penthouse has superseded it as the apex).
    const LISTED_TIERS = HOME_TIERS.filter((h) => h !== FLAGSHIP && !h.flagship);
    const GENERIC = LISTED_TIERS[0] || FLAGSHIP;                   // furniture template for filler apts
    const tierOfId = function (id) { for (const h of HOME_TIERS) if (h.id === id) return h; return null; };

    /* PARTY WALLS. A block's buildings stood apart: a 30 m parcel, 2 m to the
       next, and every shell set back from all four of its parcel lines, so
       neighbours on a street stood 5 to 9 m apart, each a free-standing box
       with windows on all four sides. A city street is built wall to wall: a
       build line on the street, and between neighbours one wall on one line,
       the party wall. Two parcels side by side on a block (the plan's pairs,
       2 m apart) now share that line, halfway across the gap; each shell
       runs to it on that side and keeps its street setback on the others.
       The shell stays centred on its lot (a hundred places read lot.cx as
       the building's centre), so the lot record takes the extent its shell
       needs: on the shared side it runs past the party line by exactly the
       setback the shell keeps (lot.parcel keeps the plan's own parcel), and
       makeBuilding gets the shared face as opts.party: no windows on it,
       nothing a grammar lays stands past it. Not paired: the park, the motel
       (its court is its own), the car dealer and the chop shop (forecourts
       and yards beside them), and the Apex tower (its podium deck is drive-in
       on every side). Only the plan's 2 m pairs share a wall: a gap of 3 m or
       more is a passage between the buildings and stays open (the rows 5.5 m
       apart, the towers along the avenue, the backland shops 3 m behind a
       row, whose backs keep their back doors). */
    const NO_PARTY = { park: 1, motel: 1, carlot: 1, chop: 1, lux: 1 };
    const PARTY_GAP = 2.5;
    const partyOf = new Map();
    {
      const L = city.lots.filter(function (l) { return l && l.plan && l.grid && !NO_PARTY[l.plan.use] && !l.plan.drive; });
      const add = function (l, side, half) { let a = partyOf.get(l); if (!a) partyOf.set(l, a = []); a.push({ side: side, half: half }); };
      for (let a = 0; a < L.length; a++) for (let c = a + 1; c < L.length; c++) {
        const A = L[a], B = L[c];
        if (A.bi !== B.bi || A.bj !== B.bj) continue;                       // neighbours on one block
        if (Math.abs(A.cz - B.cz) < 0.5) {
          const gap = Math.abs(A.cx - B.cx) - (A.w + B.w) / 2;
          if (!(gap >= 0 && gap <= PARTY_GAP)) continue;
          const lo = A.cx < B.cx ? A : B, hi = lo === A ? B : A;
          add(lo, 3, gap / 2); add(hi, 2, gap / 2);
        } else if (Math.abs(A.cx - B.cx) < 0.5) {
          const gap = Math.abs(A.cz - B.cz) - (A.d + B.d) / 2;
          if (!(gap >= 0 && gap <= PARTY_GAP)) continue;
          const lo = A.cz < B.cz ? A : B, hi = lo === A ? B : A;
          add(lo, 1, gap / 2); add(hi, 0, gap / 2);
        }
      }
    }
    // the lot's extent for a shell kept `s` back from its street lines and
    // run to the party line on its shared side (from the plan's own parcel)
    function partyFit(lot, s) {
      const P = partyOf.get(lot);
      if (!P) return null;
      const q = lot.parcel || (lot.parcel = { cx: lot.cx, cz: lot.cz, w: lot.w, d: lot.d });
      let x0 = q.cx - q.w / 2, x1 = q.cx + q.w / 2, z0 = q.cz - q.d / 2, z1 = q.cz + q.d / 2;
      for (const p of P) {
        const ext = p.half + s;
        if (p.side === 0) z0 -= ext; else if (p.side === 1) z1 += ext; else if (p.side === 2) x0 -= ext; else x1 += ext;
      }
      lot.cx = (x0 + x1) / 2; lot.cz = (z0 + z1) / 2; lot.w = x1 - x0; lot.d = z1 - z0;
      return P.map(function (p) { return p.side; });
    }
    for (const lot of city.lots) {
      yield;
      const P = lot.plan || {}, use = String(P.use || "");
      if (!lot.plan) console.error("[city buildings] a parcel with no plan at", lot.cx, lot.cz);
      const isLux = use === "lux";                                      // the Apex tower
      const isCivic = use === "cityhall";                               // City Hall
      const civicShop = (CBZ.civicShop && CBZ.civicShop(use)) || null;  // a government building
      const forcedTier = use.indexOf("home:") === 0 ? tierOfId(use.slice(5)) : null;   // a listed home
      // the number by its door is its address on the street it fronts (city/downtown_plan.js)
      const addrNum = lot.address ? lot.address.num : undefined;
      // THE PARK (the one in the Civic Square). A park needs NO collider/door,
      // but a benign lot.building stub so the city has NO unowned lots.
      if (use === "park") {
        lot.kind = "park"; makePark(root, lot, rng);
        // A park needs NO collider/door. But a few downstream lot.building.door
        // consumers (careers' courier drop, lotDoor) read .door unguarded once a
        // building exists — so we hand it a benign door at the park's own
        // centre (the nearest open sidewalk-ish point), never a real entrance.
        // nx/nz are omitted on purpose; readers that need a normal already guard
        // door.nx != null (death/camera) and fall back to a centroid facing.
        lot.building = {
          park: true, name: "City Park",
          door: { x: lot.cx, z: lot.cz },
          owner: { type: "city", id: null, name: "City of Freeland", buyable: false },
        };
        placed.push(lot); continue;
      }

      // THE SETBACK is the street's, not the lot's accident: every building
      // on a district's blocks stands the same distance behind the footway.
      // A civic anchor's portico + steps are 2.5 m deep, so it stands back
      // far enough to keep them on its own parcel. The flagship tower keeps
      // its build-to-line 1 m (its podium deck is drive-in on every side).
      // AND THE STREET'S LINE IS DEEP ENOUGH FOR ITS FACADES (streetSetback):
      // the table's setback is a minimum; a street whose grammar builds a
      // terrace and a flight of steps stands back far enough to keep them on
      // its own parcel instead of having them sawn off at the footway.
      const SS = streetStyle(lot);
      let setback = isLux ? 1 : (isCivic || civicShop) ? Math.max(streetSetback(lot), 3.2) : streetSetback(lot);
      // (a paired lot: its shell runs to the party line, see PARTY WALLS)
      const party = partyFit(lot, setback);
      let w = lot.w - 2 * setback, d = lot.d - 2 * setback;
      // THE DOOR IS ON THE STREET THE PARCEL FRONTS (the plan's `face`). It
      // used to be on whichever face was turned toward the middle of the map,
      // which on half the blocks was a side street while a blank wall ran
      // along the main road, and on the beach row was the back of the
      // building.
      const side = lot.face && lot.face.side != null ? lot.face.side : 0;
      let door = doorInfo(lot.cx, lot.cz, w, d, side);
      let doorPt = { x: door.x + door.nx * 1.6, z: door.z + door.nz * 1.6, nx: door.nx, nz: door.nz };
      // a lot that wears something deeper than its street's own grammar (the
      // bank's ashlar front and its flight of steps) stands back further than
      // the street line, on its own parcel, instead of being sawn off at it
      const standBack = function (storeys, opts) {
        if (party && opts) opts.party = party;
        const f = fitShell(lot.cx, lot.cz, lot.w, lot.d, setback, storeys, side, opts);
        if (!(f.setback > setback + 0.01)) return;
        setback = f.setback; w = f.w; d = f.d;
        // the party side still meets the line: the lot is re-fitted to the new setback
        if (party) { partyFit(lot, setback); w = lot.w - 2 * setback; d = lot.d - 2 * setback; }
        door = doorInfo(lot.cx, lot.cz, w, d, side);
        doorPt = { x: door.x + door.nx * 1.6, z: door.z + door.nz * 1.6, nx: door.nx, nz: door.nz };
      };

      // ---- GANG-RUN HIDEOUT ----
      if (use === "hideout") {
        // Keep the gang turf/stash gameplay, but remove the old boarded derelict
        // visual shell. Those near-windowless boxes were clipping into the read of
        // shops like Cluckin' Diner / The Trap House and made good glass blocks feel
        // cluttered. A hideout is now just another windowed city building that a
        // crew happens to control.
        // A crew's building is a building OF ITS STREET — the same grammar,
        // walls and setback as its neighbours (a hideout that looks different
        // is a hideout the cops can spot). Capped at 4 storeys.
        const storeys = Math.max(1, Math.min(4, (P && P.storeys) || districtStoreys(lot)));
        rng(); rng();   // the old palette + facade-variant draws (RNG order preserved)
        const color = streetWall(lot);
        // its street's grammar, stripped: the trade that hung an awning over
        // the shop glass is long gone (facade_kit.js F.storefront)
        const hideDress = streetDress(lot, storeys, false);
        if (hideDress) hideDress.stripped = true;
        // keepPlanes: the crew's paint outside is laid on the shell's own
        // surfaces (city/fitout_gang.js THE PAINT OUTSIDE)
        const hideOpts = { facade: "office", district: districtKind(lot), dress: hideDress || false, houseNumber: addrNum, keepPlanes: true };
        standBack(storeys, hideOpts);
        // THE CREW'S WAY OUT: an iron fire escape on a side wall (not the door
        // face, and only where the rig stands clear of the next parcel), its
        // landings and their doors planned with the shell (makeBuilding
        // opts.fireEscape), the rig itself hung by city/elevators.js
        if (storeys >= 2) {
          const sideClear = function (m) {
            if ((m > 0 ? 3 : 2) === side) return false;
            const x0 = lot.cx + Math.min(m * (w / 2), m * (w / 2 + 2.6)), x1 = lot.cx + Math.max(m * (w / 2), m * (w / 2 + 2.6));
            const z0 = lot.cz - d / 2 + 0.3, z1 = lot.cz + d / 2 - 0.3;
            for (const o of city.lots) {
              if (o === lot || !(o.w > 0) || !(o.d > 0)) continue;
              if (o.cx + o.w / 2 > x0 && o.cx - o.w / 2 < x1 && o.cz + o.d / 2 > z0 && o.cz - o.d / 2 < z1) return false;
            }
            return true;
          };
          const pref = side === 3 ? -1 : 1;
          const m = sideClear(pref) ? pref : sideClear(-pref) ? -pref : 0;
          if (m) hideOpts.fireEscape = { m: m };
        }
        hideOpts.reach = setback;
        // A WAY OUT THE BACK: the planner says where its back passage meets
        // the back wall, and the shell hangs a door there
        if (CBZ.hideoutBackDoorSpan) {
          try { hideOpts.backDoor = CBZ.hideoutBackDoorSpan(w, d, side, lot.cx, lot.cz, storeys); } catch (e) { hideOpts.backDoor = null; }
        }
        const b = yield* makeBuilding.steps(root, lot.cx, lot.cz, w, d, storeys, color, side, hideOpts);
        lot.kind = "abandoned";
        lot.building = { ...b, name: "Gang Hideout", sign: color, side, door: doorPt, abandoned: true, gang: null };
        makeStash(b, lot);
        // a crew's building, every floor of it: the fit-out (city/fitout_gang.js)
        // stands the count room, the lounge, the cook kitchen and the mattresses.
        if (CBZ.fitoutDeclareBuilding) CBZ.fitoutDeclareBuilding(b, "hideout", { door: b.localDoor });
        abandonedLots.push(lot);
        placed.push(lot);
        continue;
      }

      // ---- REAL: a business or a residence ----
      // City Hall, a government building (courthouse / federal / post office /
      // records: city/buildings_civic.js), or the plan's trade.
      let shop = null;
      if (isCivic && CITYHALL_SHOP) shop = CITYHALL_SHOP;
      else if (civicShop) shop = civicShop;
      else if (!isLux && !forcedTier) {
        // the plan's trade (flats and the motel find no trade of that name
        // and fall through to the residences)
        shop = shopOfKind(use) || (CBZ.cityVenues ? CBZ.cityVenues.shopOf(use) : null);
      }

      if (shop) {
        // The shell wears its STREET's walls; the trade's colour lives on its
        // fascia and awning, where a shop's colour actually is.
        const color = streetWall(lot);
        // shops rise to their street's storefront height (homes over the
        // shop), so a row of shopfronts shares one cornice line. Drive-in
        // trades (gas, car lot, chop) keep the catalogue height outside the
        // two dense district kinds. Interior stamps gate through
        // clearFloorPoint, which keeps them off the stair core.
        const dk = districtKind(lot);
        if (shop.venue) {                                  // (city/venues.js; it holds a residence's parcel: one draw, as that made)
          rng();
          yield* CBZ.cityVenues.raise({ root: root, city: city, lots: null, district: lot.district }, { kind: shop.venue, lot: lot, x: lot.cx, z: lot.cz, w: w, d: d, side: side, storeys: P && P.storeys > 0 ? P.storeys : 0, reach: setback, houseNumber: addrNum, party: party });
          placed.push(lot);
          continue;
        }
        if (dk === "core" || dk === "commercial") rng();   // the old height roll (RNG order preserved)
        const driveIn = !!(shop.gas || shop.carlot || shop.chop || shop.showroom);
        let baseShopSt = (driveIn && dk !== "core" && dk !== "commercial") ? shop.storeys
          : Math.max(shop.storeys, SS.shopSt);
        const civicKind = !!(CBZ.CIVIC_FACADE_KINDS && CBZ.CIVIC_FACADE_KINDS.has(shop.kind));
        const mixSt = (!driveIn && !civicKind && (dk === "core" || dk === "commercial")) ? (SS.mixSt || 0) : 0;
        let shopStoreys = Math.max(baseShopSt, mixSt);
        // the plan's height (what the trade's rooms were fitted to): the
        // trade keeps its own storeys below it, flats fill the rest
        if (P && P.storeys > 0) { shopStoreys = Math.max(shop.storeys, P.storeys); baseShopSt = Math.min(baseShopSt, shopStoreys); }
        // FACADE POLICY BY TRADE. Still NO deliberately sealed facades — the
        // owner's blank-block complaint stands. What changes: the civic trades
        // (and the bank / security firm, which have always been civic in
        // everything but their skin) render with the MONUMENTAL ashlar facade —
        // tall symmetrical bays on a pilaster order — instead of the same glass
        // curtain wall as a phone shop. The `fortified` archetype stays
        // unreachable from this pass on purpose: it is the narrow-slot look the
        // owner cut, and it is reachable only via an explicit opts.facade.
        const civicSpec = CBZ.civicSpecFor ? CBZ.civicSpecFor(shop.kind) : null;
        const wantCivic = !!(CBZ.CIVIC_FACADE_KINDS && CBZ.CIVIC_FACADE_KINDS.has(shop.kind));
        const specialFacade = wantCivic ? "civic"
          : (shop.kind === "bank" || shop.kind === "security") ? "office" : undefined;
        // A colonnaded courthouse does not wear a diner awning: when the
        // monumental portico is live it already carries carved lettering (the
        // plaque) and the civic seal, so the storefront kit stands down. The
        // trade name still lives on lot.building.name for HUD/map/interactions.
        // (a public building opts back in with `monumental` while the masonry
        // pass is off for ordinary lots: city/buildings_civic.js)
        const porticoLive = !!(civicSpec && civicSpec.civic && CBZ.bldCivicOrder
          && !(CBZ.CONFIG && (CBZ.CONFIG.BLD_CIVIC_PODIUM === false || (CBZ.CONFIG.BLD_MASONRY_V1 === false && civicSpec.monumental !== true))));
        // WHICH GRAMMAR: a live portico IS the grammar (no kit on top of it);
        // the bank and the security firm wear the ashlar bank front; every
        // other trade wears its street's storefront style. A one-storey
        // drive-in is what it is in a real city: the car dealer a franchise
        // showroom, the chop shop a block-built service garage
        // (city/facades/commercial.js), the trade's colour on its brand wall.
        const shopDress = porticoLive ? false
          : (shop.kind === "bank" || shop.kind === "security") ? ({ style: "stone" })
          : shop.kind === "hospital" || shop.kind === "transit" ? { style: shop.kind }
          : (driveIn && shopStoreys <= 2) ? (shop.carlot ? { style: "showroom", accent: shop.sign } : shop.chop ? { style: "garage", accent: shop.sign } : false)
          : (streetDress(lot, shopStoreys, true) || false);
        // THE FIRE HOUSE stands its engines on a storey an engine fits
        // under (4.6 m) behind two engine doors (makeBuilding: apparatusBays)
        const engines = shop.kind === "firestation";
        // (a grammar with a street floor of its own hangs its own canopy and glass: city/facades/bigbuildings.js)
        const ownFront = !porticoLive && !!(shopDress && CBZ.facadeDef && (CBZ.facadeDef(shopDress.style) || 0).ownFront);
        const shopOpts = {
          showroom: driveIn && !engines,
          apparatus: engines ? { w: 3.7, h: 4.2 } : null, fh: engines ? 4.6 : undefined,
          retail: !!shop.retail && !ownFront, facade: specialFacade, district: dk,
          civic: civicSpec, dress: shopDress,
          storefront: !porticoLive && !ownFront, nameOver: !porticoLive, watched: !!CBZ.cctvGuards && CBZ.cctvGuards(shop.kind), houseNumber: addrNum, wallAir: CBZ.cityWallAir(city.lots, lot, lot.cx, lot.cz, w, d),
        };
        standBack(shopStoreys, shopOpts);
        shopOpts.reach = setback;
        // THE FUEL TRADE IS A FILLING STATION (world/fuel_station.js, the one
        // forecourt builder, laid out to this lot): canopy and pumps facing the
        // street, the store across the back with its counter and clerk. It was
        // a glass shop shell with no pump. city/fuel.js finds the pumps by the
        // door; shops.js serves at the vendor spot.
        if (shop.gas && CBZ.buildFuelStation) {
          const nOut = [[0, -1], [0, 1], [-1, 0], [1, 0]][side];
          const fr = nOut[1] ? lot.w : lot.d, dp = nOut[1] ? lot.d : lot.w;
          const st = CBZ.buildFuelStation({ parent: root, x: lot.cx, z: lot.cz, y: 0, rotY: Math.atan2(-nOut[0], -nOut[1]),
            frontage: fr - 1.0, depth: dp - 1.0, deck: 0.06, walkRise: 0.15, apron: 0, realGoods: true });
          lot.kind = shop.kind;
          // the mainland's door point is 1.6 m inside, its normal inward
          // (doorInfo); the station hands back the walk 1.6 m outside the store
          const sd = { x: st.door.x - st.door.nx * 3.2, z: st.door.z - st.door.nz * 3.2, nx: -st.door.nx, nz: -st.door.nz };
          lot.building = { shop, name: shop.name, sign: shop.sign, side, door: sd, vendorSpot: st.vendor,
            gas: true, station: st.group, stationRec: st.stationRec, fuelStation: true, w: fr - 1.0, d: dp - 1.0 };
          if (st.stationRec) st.stationRec.lot = lot;
          stationShopFloor(lot, st);
          placed.push(lot);
          continue;
        }
        // (a way out the back, where the shop's floor leads to one: city/shopplans.js)
        if (CBZ.shopPlans && !civicSpec && !porticoLive) shopOpts.backDoor = function (q) { return CBZ.shopPlans.rear(shop.kind, q); };
        const b = yield* makeBuilding.steps(root, lot.cx, lot.cz, w, d, shopStoreys, color, side, shopOpts);
        if (!porticoLive) signAwning(b, side, w, d, shop.sign, shop.name, shop.kind);
        // Counter toward the back, vendor behind it. The back wall is also
        // where the shell reserved its stair core (a back corner), so the
        // counter is slid/narrowed along the wall onto the free run beside it.
        let ccx = door.nx * (w / 2 - 2.8), ccz = door.nz * (d / 2 - 2.8);
        let cw = door.nx ? 0.8 : Math.min(w - 2, 4.5);
        let cd = door.nz ? 0.8 : Math.min(d - 2, 4.5);
        // THE GUN SHOP IS A SHOP-SIZED ROOM IN ITS SHELL (city/gunstore.js
        // CBZ.gunShopPlan: the sales floor inside the door, the counter across
        // it, a barred back room behind): the counter stands where that plan
        // puts it, and gunstore.js builds it (a glass display counter is not
        // a brown box). Every other trade keeps the back-wall counter.
        // THE JEWELLER, THE PAWN SHOP AND THE OUTFITTER TAKE THE SAME PLAN
        // (CBZ.shopRoomPlan) with their own sizes: each was one counter at the
        // far wall of the whole 26 m shell. city/shopplans.js stands the room's
        // walls and what is behind them; the trade's own file fits the room.
        const roomPlan = (CBZ.shopRoomPlan && CBZ.shopPlans) ? CBZ.shopRoomPlan(b, shop.kind) : null;
        const gunPlan = shop.kind === "guns" ? (roomPlan || (CBZ.gunShopPlan ? CBZ.gunShopPlan(b) : null)) : null;
        // THE BANK AND THE ESTATE AGENT HAVE A PLAN OF THEIR OWN (city/bank.js
        // CBZ.bankPlan, city/realtor_office.js CBZ.realtorPlan): the back-wall
        // counter and its clerk stood INSIDE the bank's strongroom. A plan
        // hands back { counterBox, vendor: { x, z, face } } in building-local
        // metres and its own file builds the counter.
        const ownPlan = (gunPlan || roomPlan) ? null
          : (shop.kind === "bank" && CBZ.bankPlan) ? CBZ.bankPlan(b)
          : (shop.kind === "realtor" && CBZ.realtorPlan) ? CBZ.realtorPlan(b)
          // the trap house is a house a crew sells out of (city/fitout_gang.js
          // CBZ.trapPlan): a front room, a barred hatch, the dealer behind it
          : (shop.kind === "drugs" && CBZ.trapPlan) ? CBZ.trapPlan(b) : null;
        // A PUBLIC BUILDING IS ROOMS (city/civic_rooms.js CBZ.civicRoomPlan: the
        // hospital, the courthouse, the counter halls). The plan says where the
        // desk the clerk stands behind is; the fit-out builds it and everything
        // else, so no brown counter box and no eager dresser here.
        const civPlan = (!gunPlan && !roomPlan && !ownPlan && CBZ.civicRoomPlanLift) ? CBZ.civicRoomPlanLift(b, shop.kind, shopStoreys) : null;
        if (civPlan) { b._civicRoom = civPlan; if (civPlan.goodsHint) b.planHints = Object.assign(b.planHints || {}, civPlan.goodsHint); }
        const planBox = (roomPlan || gunPlan || civPlan || ownPlan || {}).counterBox || null;
        if (planBox) ({ ccx, ccz, cw, cd } = planBox);
        else ({ ccx, ccz, cw, cd } = fitCounter(b, door.nx, ccx, ccz, cw, cd));
        // the plain brown counter: the default shop and the room-plan shops
        // (their trade file dresses it); a gun, civic, bank or realtor plan
        // builds its own
        if (!gunPlan && !civPlan && !(ownPlan && ownPlan.counterBox)) b.lbox(ccx, 0.6, ccz, cw, 1.2, cd, 0x6b4a2a, { solid: true });
        if (roomPlan) {
          b.shopPlan = roomPlan;                       // (rides onto lot.building below)
          try {
            if (shop.kind !== "guns") CBZ.shopPlans.walls(b, roomPlan);
            CBZ.shopPlans.backOfHouse(b, roomPlan);
          } catch (e) { console.error("[shop plan]", e); }
        }
        let vsx = lot.cx + ccx + door.nx * 1.2, vsz = lot.cz + ccz + door.nz * 1.2;
        let vsFace = Math.atan2(-door.nx, -door.nz);
        if (ownPlan && ownPlan.vendor) { vsx = lot.cx + ownPlan.vendor.x; vsz = lot.cz + ownPlan.vendor.z; if (ownPlan.vendor.face != null) vsFace = ownPlan.vendor.face; }
        lot.kind = shop.kind;
        lot.building = {
          ...b, shop, name: shop.name, sign: shop.sign, side, door: doorPt,
          vendorSpot: { x: vsx, z: vsz, face: vsFace },
          civic: !!(civicKind || civicSpec || isCivic),
          gas: !!shop.gas, hospital: !!shop.hospital, carlot: !!shop.carlot,
          realtor: !!shop.realtor, chop: !!shop.chop,
        };
        // THE LIFT'S SLOT IS FIXED NOW, before any storey over the shop is
        // planned: the counter and the clerk are known (it keeps off them) and
        // the flats' planner (city/res_plan.js) then runs its hall to the lift
        // doors instead of building a flat round the shaft. It was picked when
        // the lift went up, after the flats, so it stood in somebody's bedroom.
        // The gun shop's room plan is known here too: its counter is stamped
        // first (the pick keeps off it) and its whole room, the sales floor
        // and the barred back room, is held off the pick for the moment of
        // the pick, so the lift stands in the hall beside it. (It used to be
        // picked when the lift went up, after the flats over the shop were
        // planned, and the lift stood inside one of them.)
        if (shopStoreys >= 2 && CBZ.cityLiftPick && !shop.carlot && !shop.chop) {
          let held = null;
          if (gunPlan) {
            lot.building.gunstore = gunPlan.descriptor(lot.cx, lot.cz, shop.name);
            const gb = lot.building.gunstore.bounds;
            held = { x0: gb.minX - lot.cx, x1: gb.maxX - lot.cx, z0: gb.minZ - lot.cz, z1: gb.maxZ - lot.cz };
            if (b.keepRects) b.keepRects.push(held);
          }
          try { CBZ.cityLiftPick(lot.building); } catch (e) { console.warn("[lift pick]", e); }
          if (held && b.keepRects) { const hi = b.keepRects.indexOf(held); if (hi >= 0) b.keepRects.splice(hi, 1); }
        }
        // (a planned ground floor with a shop room in it hands that room to the
        //  goods planner as its own store floor: city/downtown_rooms.js)
        if (civPlan && civPlan.onLot) { try { civPlan.onLot(lot, b); } catch (e) { console.error("[shop room]", e); } }
        if (!gunPlan) storeSafeBehindCounter(b, lot, shop.kind, door, ccx, ccz, cw, cd);
        // the jeweller's and the pawnbroker's safe stands in the back room, in the
        // corner away from its door, facing the room (the gun shop stands its own)
        if (roomPlan && (shop.kind === "jewelry" || shop.kind === "pawn") && CBZ.cityStoreSafeSite && b.group) {
          const sU = roomPlan.ua + 0.5, sV = roomPlan.SD + roomPlan.T + roomPlan.BD - 0.55;
          CBZ.cityStoreSafeSite(lot, { parent: b.group, lx: roomPlan.lx(sU, sV), ly: groundTop(b) + 0.06, lz: roomPlan.lz(sU, sV), yaw: roomPlan.yaw(1, 0), grade: "office" });
        }
        const deferShopInt = isFarForPhone(lot.cx, lot.cz, city, 85);
        if (!deferShopInt) {
          furnishShop(b, lot, door);
        }
        // THE FIT-OUT (city/fitout.js) learns what this ground floor is: the
        // trade, the counter it stands behind, the door you came in by.
        if (CBZ.fitoutDeclare) CBZ.fitoutDeclare(b, 0, civPlan ? "civicroom" : ((ownPlan && ownPlan.prog) || "shop"), CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b, 0) : null,
          { kind: shop.kind, name: shop.name, counter: { x: ccx, z: ccz, w: cw, d: cd }, door: b.localDoor,
            flags: { gas: !!shop.gas, hospital: !!shop.hospital, carlot: !!shop.carlot, chop: !!shop.chop, realtor: !!shop.realtor, retail: !!shop.retail } });
        // the district field stacks HOMES over the storefront — stairs (and
        // anyone ducking upstairs mid-robbery) walk through them, so every
        // upper floor is a dressed flat, not a bare slab. EXCEPT dealerships:
        // a car showroom fills EVERY floor with inventory (the catalog index
        // carries across floors so the whole line-up is shown before repeating).
        if (shop.carlot || shop.chop) {
          const dealKind = shop.chop ? "chop" : "carlot";
          // ground floor placed ~ up to 10 cars; continue the catalog upstairs.
          if (deferShopInt) {
            queueLazyInterior(b, lot.cx, lot.cz, CBZ.steps(function* () {
              yield* shopSteps(b, lot, door);
              let carIdx = 10;
              for (let k = 1; k < shopStoreys; k++) { yield; carIdx += showroomFloor(b, dealKind, door, k * FH, carIdx); }
            }), { r: 45 });
          } else {
            let carIdx = 10;
            for (let k = 1; k < shopStoreys; k++) carIdx += showroomFloor(b, dealKind, door, k * FH, carIdx);
          }
        } else {
          // WHAT STANDS OVER A STOREFRONT IS A PROPERTY OF THE TRADE.
          const eagerUpperK = [];
          for (let k = 1; k < shopStoreys; k++) {
            // the mixed-use storeys over the old storefront height: flats the
            // fit-out builds when you walk in (no eager interior per storey)
            if (k >= baseShopSt && CBZ.fitoutDeclare) {
              CBZ.fitoutDeclare(b, k * FH, "flat", CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b, k) : null, { floor: k, floors: shopStoreys });
              continue;
            }
            // the storey over a hospital's emergency floor is its ward, not an
            // office; the storeys over a courthouse, a federal building, a
            // records office, a post office and City Hall are that building's
            // own rooms (city/civic_upper.js), not a desk farm or a store
            const upProg = (CBZ.civicRoomUpper && CBZ.fitoutDeclare) ? CBZ.civicRoomUpper(b, shop.kind, k, shopStoreys) : null;
            if (upProg) {
              // (what must stand at world build: the security control room, who works where)
              if (upProg === "civicupper" && CBZ.civicUpperEager) { try { CBZ.civicUpperEager(b, lot, shop.kind, k, shopStoreys); } catch (e) { console.error("[civic upper]", e); } }
              CBZ.fitoutDeclare(b, (b.floorTops && b.floorTops[k] != null) ? b.floorTops[k] : k * FH, upProg === true ? "civicward" : upProg, CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b, k) : null, { kind: shop.kind, floor: k, floors: shopStoreys });
              continue;
            }
            if (deferShopInt) eagerUpperK.push(k);
            // (a bank's first floor is rooms off an open office: city/bank.js)
            // (each storey at the shell's own floor top: the fire station's are 4.6 m)
            else if (!(shop.kind === "bank" && CBZ.bankUpperFloor && CBZ.bankUpperFloor(b, k, shopStoreys))
              && !coherentFloor(b, upperY(b, k), shop.kind, "above"))
              furnishApartmentFloor(b, upperY(b, k), (lot.i | 0) * 7 + (lot.j | 0) + k);
          }
          if (deferShopInt) {
            queueLazyInterior(b, lot.cx, lot.cz, CBZ.steps(function* () {
              yield* shopSteps(b, lot, door);
              for (let ui = 0; ui < eagerUpperK.length; ui++) {
                const k = eagerUpperK[ui];
                yield;
                if (!(shop.kind === "bank" && CBZ.bankUpperFloor && (yield* CBZ.bankUpperFloor.steps(b, k, shopStoreys)))
                  && !coherentFloor(b, upperY(b, k), shop.kind, "above"))
                  furnishApartmentFloor(b, upperY(b, k), (lot.i | 0) * 7 + (lot.j | 0) + k);
              }
            }), { r: 45 });
          }
        }
        // …and somebody watching the door of the trades that need one. The
        // clerk at the counter already exists (peds.js's lazy vendor pass) —
        // this is the guard the game never had. ONE declared job.
        if (GUARD_TRADES[shop.kind] && CBZ.CONFIG.INTERIOR_LIFE_V1 !== false)
          declareInteriorGuard(b, "shop:" + (lot.i | 0) + ":" + (lot.j | 0),
            (shop.kind === "bank" || shop.kind === "casino" || shop.kind === "jewelry") ? 2 : 1);
        if (shop.chop) {
          chopShop = lot;
          // (the lift and the bay are the garage's: city/modshop.js, city/chopshop.js)
        }
        if (shop.realtor) realtor = lot;
        // ===== THE GUN STORE — the walk-in armory (city/gunstore.js) =====
        // The shell already exists (door, counter, clerk vendor, furnished
        // guns interior); what the walk-in needs is WHERE to hang the REAL
        // purchasable weapon models. Stamp a WORLD-frame descriptor — the
        // back-wall rack line behind the clerk, the actual counter slab for
        // the glass pistol case, and the walkable room bounds for the browse
        // gate — so gunstore.js does zero geometry math. The clubLot pattern,
        // applied to iron.
        if (shop.kind === "guns") {
          gunLot = lot;
          const inx = door.nx, inz = door.nz, tgx = -inz, tgz = inx;   // inward + wall-tangent units
          const halfIn = (inx !== 0 ? w : d) / 2;                       // door wall → room centre
          const halfTan = (inx !== 0 ? d : w) / 2;
          // (a shell with a shop plan: the room, the gun wall and the counter are the plan's)
          lot.building.gunstore = gunPlan ? (lot.building.gunstore || gunPlan.descriptor(lot.cx, lot.cz, shop.name)) : {
            name: shop.name,
            // the walkable interior footprint ("you're in the store")
            bounds: { minX: lot.cx - w / 2 + WT, maxX: lot.cx + w / 2 - WT, minZ: lot.cz - d / 2 + WT, maxZ: lot.cz + d / 2 - WT },
            // BACK-WALL RACK face behind the clerk: centre + the normal facing
            // back INTO the room (toward the door) + the wall tangent. span is
            // capped so the wall of guns reads dense, not scattered.
            rack: {
              x: lot.cx + inx * (halfIn - WT - 0.18),
              z: lot.cz + inz * (halfIn - WT - 0.18),
              nx: -inx, nz: -inz, tx: tgx, tz: tgz,
              span: Math.min(12, Math.max(5, 2 * halfTan - 4)),
            },
            // the REAL counter slab (top = 1.2: the 0.6-centre, 1.2-tall box
            // above) — gunstore.js sets its glass display case on this top.
            counter: { x: lot.cx + ccx, z: lot.cz + ccz, w: cw, d: cd, top: 1.2, tx: tgx, tz: tgz },
          };
        }
        // ===== THE JEWELRY STORE — glass-case smash-and-grab (city/jewelry.js) =====
        // The shell (door, counter, clerk, lit wall shelves) already exists; what
        // the smash-and-grab needs is WHERE the four GLASS DISPLAY CASES stand.
        // Stamp WORLD-frame anchors — two front cases flanking the entrance
        // aisle, a mid-aisle feature island, and the back VAULT case behind the
        // counter (the clerk's body shields it: front cases live in their gaze,
        // the vault sits at their back) — each pre-clamped onto solid floor
        // (stair strip + walls) exactly like the counter was, so jewelry.js does
        // zero geometry math. The gunstore pattern, applied to ice.
        if (shop.kind === "jewelry") {
          jewelryLot = lot;
          const inx = door.nx, inz = door.nz, tgx = -inz, tgz = inx;   // inward + wall-tangent units
          const halfIn = (inx !== 0 ? w : d) / 2;
          const halfTan = (inx !== 0 ? d : w) / 2;
          // door-relative depth + tangent → a world point clamped onto open floor
          const caseAt = function (depth, lat, extra) {
            let lx = inx * (depth - halfIn) + tgx * lat, lz = inz * (depth - halfIn) + tgz * lat;
            lx = Math.min(w / 2 - WT - 0.9, Math.max(-w / 2 + WT + 0.9, lx));
            lz = Math.min(d / 2 - WT - 0.9, Math.max(-d / 2 + WT + 0.9, lz));
            const c = { x: lot.cx + lx, z: lot.cz + lz };
            if (extra) for (const k in extra) c[k] = extra[k];
            return c;
          };
          const counterDepth = (ccx * inx + ccz * inz) + halfIn;       // counter, door-relative
          // vault slides sideways off the clerk's post (counter tangent seat)
          const vendLat = ccx * tgx + ccz * tgz;
          const vaultLat = vendLat <= 0 ? Math.min(halfTan - 1.7, vendLat + 2.8)
                                        : Math.max(-(halfTan - 1.7), vendLat - 2.8);
          // (a planned room: its cases down the side walls, the crown case in the strongroom)
          lot.building.jewelry = roomPlan ? CBZ.shopPlans.jewelry(roomPlan, lot.cx, lot.cz, shop.name) : {
            name: shop.name,
            // the walkable interior footprint ("you're in the store")
            bounds: { minX: lot.cx - w / 2 + WT, maxX: lot.cx + w / 2 - WT, minZ: lot.cz - d / 2 + WT, maxZ: lot.cz + d / 2 - WT },
            tx: tgx, tz: tgz, inx, inz,
            // tier 0 = street ice up front, tier 1 = the iced feature island,
            // tier 2 = the VAULT case behind the counter (the jackpot pieces).
            cases: [
              caseAt(3.2, -1.7, { tier: 0 }),
              caseAt(3.2, 1.7, { tier: 0 }),
              caseAt(Math.max(4.6, Math.min(6.6, counterDepth - 2.6)), 0, { tier: 1 }),
              caseAt(2 * halfIn - 1.4, vaultLat, { tier: 2, vault: true }),
            ],
          };
        }
        // ===== THE VELVET CLUB — the city's one EXCLUSIVE nightclub =====
        // The single "bar" shop IS the marquee club: a velvet rope across the
        // door, a bouncer who stands just inside it, and a queue lane snaking
        // out front. city/club.js reads lot.building.club to run the line +
        // the drip-gated bouncer (money → clothes → drip → past the rope). We
        // expose everything in WORLD coords so club.js needs no geometry math.
        if (shop.kind === "bar") {
          clubLot = lot;
          // doorInfo's nx/nz is the INWARD normal — negate it: the rope, the
          // queue and the bouncer all live on the SIDEWALK (the old +n maths
          // formed the whole line INSIDE the bar and put insideSpot outside).
          const inx = door.nx, inz = door.nz;
          const nx = -inx, nz = -inz, tx = -nz, tz = nx;         // out-normal + sidewalk tangent
          const dx = door.x, dz = door.z;                        // door-wall centre (world)
          // the rope sits right at the threshold; the bouncer holds the inside
          // edge of it (one step toward the door), facing OUT at the line.
          const ropeX = dx + nx * 1.4, ropeZ = dz + nz * 1.4;
          // the QUEUE: single file along the club's own front wall, from the
          // rope's end, on the pavement in front of it. (It marched straight
          // out from the rope, 13 m: across the footway and into the street.)
          const qSide = (CBZ.hash01 ? CBZ.hash01(lot.cx, lot.cz, "clubq") : 0.3) < 0.5 ? -1 : 1;
          const queue = [];
          for (let i = 0; i < 8; i++) {
            const lat = qSide * (2.5 + i * 0.85);                // along the wall from the door
            queue.push({ x: dx + nx * 1.2 + tx * lat, z: dz + nz * 1.2 + tz * lat });
          }
          lot.building.club = {
            name: shop.name,
            door: { x: door.x + inx * 1.2, z: door.z + inz * 1.2, nx: inx, nz: inz },   // step INTO the club
            // bouncer stands at the rope, just OUTSIDE the door, facing the line
            bouncerSpot: { x: ropeX, z: ropeZ, face: Math.atan2(nx, nz) },
            // where an ADMITTED VIP lands once the rope opens (just inside)
            insideSpot: { x: dx + inx * 3.2, z: dz + inz * 3.2 },
            // the rope itself (so club.js can flash/open it) + the line anchors
            ropePost: { x: ropeX, z: ropeZ },
            queue,
            tangent: { x: tx, z: tz }, normal: { x: nx, z: nz },
          };
          // ---- the exterior VELVET ROPE: two brass stanchions + a red sash
          //   slung across the threshold, plus a short carpet runner. Cheap decor
          //   (no colliders) gated through clearFloorPoint so it never blocks the
          //   door. Built in WORLD space (this lot's frame) like signAwning.
          clubRope(root, b, lot, door);
        }
      } else if (isLux) {
        // ===== THE MEGA-TOWER — the flagship, the TALLEST building in the city =====
        // Built by makeMegaTower(): 52 storeys — a genuine super-tall city anchor,
        // a glass curtain wall on EVERY floor, a ground/podium HANGAR deck you
        // drive into from any side, a lavish top-floor PENTHOUSE, a clean
        // penthouse door, and a rooftop HELIPAD. It tags lot.building.home (the
        // penthouse tier), lot.building.helipad and lot.building.hangar, and is
        // exposed via CBZ.cityMegaTower().
        // its podium is drive-in on every side (no steps), but the grammar's
        // piers, cornices and fire escapes still stand proud of the wall
        standBack(52, { garageGround: true, district: "core" });
        const mega = makeMegaTower(root, lot, w, d, side, door, doorPt, FLAGSHIP);
        luxury = lot; luxBuilding = mega.b;
        homeLots.push(lot);
      } else {
        // residence / office tower — enterable, climbable, FURNISHED, a HOME.
        // The first few residence lots BECOME the listed ladder (studio..aerie);
        // the rest are generic, occupied apartments (off the market).
        // Heights ride the district field (core 4-8 … projects low-rise);
        // floor of 2 so every HOME keeps an upstairs to furnish.
        const storeys = Math.max(2, (P && P.storeys) || districtStoreys(lot));
        rng();   // the old palette draw (RNG order preserved)
        const color = streetWall(lot);
        const dk = districtKind(lot);
        // OFFICE TOWER? world.js owns the policy (city.officeLot): a downtown/
        // midtown subset of TALL, NON-listed towers become workplaces, not homes.
        // The listed home ladder (forcedTier) is always a HOME. Decided off a
        // deterministic predicate — NO rng() draw — so later placement is stable.
        const wantOffice = !forcedTier && storeys >= 3 &&
          city.officeLot && city.officeLot(lot);
        if (wantOffice) {
          // a glass OFFICE shell — clear curtain wall so the seated workers READ
          // through it from the street (the living-floor "why"). Same enterable/
          // climbable rig; upper floors get desks instead of flats.
          const offOpts = { office: true, glassKind: "clear", district: dk, dress: streetDress(lot, storeys, false) || false, houseNumber: addrNum };
          standBack(storeys, offOpts);
          offOpts.reach = setback;
          const b = yield* makeBuilding.steps(root, lot.cx, lot.cz, w, d, storeys, color, side, offOpts);
          const v2 = interiorsV2();
          const dressOfficeTower = CBZ.steps(function* () {
            const deskAnchors = [];
            // Vacant offices keep an open, unstaffed entrance. Finish its
            // floor, lights and threshold only when the player approaches.
            let reception = null;
            if (v2 && officeArchetype(b) === "empty") {
              if (CBZ.fitoutDeclare && CBZ.interiorFloorRoom)
                CBZ.fitoutDeclare(b, groundTop(b), "empty", CBZ.interiorFloorRoom(b, 0), { shellEntry: true, door: b.localDoor });
            } else if (v2) {
              const kg = roomKit(b, groundTop(b));
              const lr = CBZ.interiorProgram("lobby", { x0: kg.xLo, x1: kg.xHi, z0: kg.zLo, z1: kg.zHi, y: groundTop(b) },
                { b: b, opts: { door: b.localDoor || { x: door.x - b.ox, z: door.z - b.oz, nx: door.nx, nz: door.nz } } });
              if (lr && lr.anchors && lr.anchors.length) reception = lr.anchors[0];
            }
            for (let k = 1; k < storeys; k++) {
              yield;
              const fa = furnishOfficeFloor(b, k * FH, (lot.i | 0) * 5 + (lot.j | 0) * 3 + k);
              if (fa && fa.length) for (let a = 0; a < fa.length; a++) deskAnchors.push(fa[a]);
            }
            if (v2 && (reception || deskAnchors.length) && CBZ.interiorStaff && CBZ.hash01) {
              const seats = [];
              if (reception) { reception._staffed = true; seats.push(reception); }
              const perFloor = {};
              for (let a = 0; a < deskAnchors.length && seats.length < 6; a++) {
                const an = deskAnchors[a];
                if (an.y > FH * 3 + 0.1) break;                    // anchors arrive in floor order
                const fk = Math.round(an.y / FH);
                if ((perFloor[fk] | 0) >= 2) continue;             // sparse: ≤2 seated workers a floor
                if (CBZ.hash01(an.x, an.z, 0x5EA7) >= 0.3) continue;
                perFloor[fk] = (perFloor[fk] | 0) + 1;
                an._staffed = true; seats.push(an);
              }
              if (seats.length) CBZ.interiorStaff("interior:office:" + (lot.i | 0) + ":" + (lot.j | 0), b.group,
                seats.map(function (s) {
                  const sy = s.y || 0;
                  const floorLift = sy < 0.1 ? 0.15 : 0.05;
                  return { x: s.lx != null ? s.lx : s.x - b.ox, y: sy + floorLift,
                           z: s.lz != null ? s.lz : s.z - b.oz, yaw: s.face || 0,
                           cushionH: s.cushionH, floorBelow: (s.floorBelow || 0) + floorLift };
                }));
            }
            const walkIns = [];
            for (let a = 0; a < deskAnchors.length; a++) if (!deskAnchors[a]._staffed) walkIns.push(deskAnchors[a]);
            if (walkIns.length && CBZ.cityRegisterOfficeDesks) CBZ.cityRegisterOfficeDesks(lot, walkIns);
            if (lot.building) lot.building.deskCount = walkIns.length;
            return walkIns.length;
          });
          if (v2 && officeArchetype(b) !== "empty" && CBZ.CONFIG.INTERIOR_LIFE_V1 !== false)
            declareInteriorGuard(b, "office:" + (lot.i | 0) + ":" + (lot.j | 0), 1);
          lot.kind = "office";
          lot.building = { ...b, name: "Office Tower", sign: color, side, door: doorPt, office: true, deskCount: 0 };
          if (isFarForPhone(lot.cx, lot.cz, city, 85)) {
            queueLazyInterior(b, lot.cx, lot.cz, dressOfficeTower, { r: 45 });
          } else {
            lot.building.deskCount = dressOfficeTower();
          }
          placed.push(lot);
          continue;
        }
        // ---- HOMES: the street's grammar, the street's walls, the street's
        // setback. (A per-lot hash used to flip each home between a punched
        // brick shell and a glass one, and the facade kit then rolled a third
        // die on top; STREET_STYLE owns that decision now.) Explicit "office"
        // shell: it is the base the facade kit's grammars are drawn against.
        const listed = !!forcedTier;                 // only reserved lots are on the market
        const tierDef = forcedTier || GENERIC;
        /* A HOME NOBODY CAN SEE IS A RECORD UNTIL SOMEBODY CAN. In the streamed
           city a generic apartment block outside the keep circle gets its lot
           record now (kind, door, the home: tier, rent, floor) and its shell,
           flats and street dressing as a job when the player comes within
           sight (core/citystream.js). The shell never drew from the city rng,
           so every later lot gets exactly the draws it always did. Listed
           homes (the property ladder) are always built. */
        standBack(storeys, { district: dk, facade: "office", dress: flatsDress(lot, storeys) || false });
        const HS = CBZ.slice;
        /* A HOUSE STREET'S HOME IS A HOUSE ON A LOT (city/house_yard.js).
           Northpoint and Crownhill wear house grammars, and every one of their
           30 m parcels used to hold a single 23 m three-storey block filling
           it to the setback: a Georgian the size of an office. A streamed home
           there is now a house of a house's size, standing back behind a front
           yard beside a garage on the lot's centreline (the driveway the
           approach lays), its land dressed when the shell is. Listed homes
           (the property ladder) and the unstreamed build keep their block:
           their furnishing draws from the city rng as it builds, and a
           different plan would draw differently. Pure geometry: no rng. */
        const hDr = !listed && HS && HS.stream && CBZ.houseLot ? streetDress(lot, storeys, false) : null;
        const HLOT = hDr && hDr.style && (HOUSE_STYLES[hDr.style] || TOWNHOUSE_STYLES[hDr.style])
          ? CBZ.houseLot.plan({ cx: lot.cx, cz: lot.cz, w: lot.w, d: lot.d,
              nx: side === 2 ? -1 : side === 3 ? 1 : 0, nz: side === 0 ? -1 : side === 1 ? 1 : 0,
              want: { w: 12.5, d: 11.5 }, minW: 9, minD: 9, front: 7.5, garage: true, driveFixed: true })
          : null;
        if (HLOT) {
          w = HLOT.w; d = HLOT.d;
          door = doorInfo(HLOT.x, HLOT.z, w, d, side);
          doorPt = { x: door.x + door.nx * 1.6, z: door.z + door.nz * 1.6, nx: door.nx, nz: door.nz };
        }
        if (!listed && HS && HS.stream && CBZ.sliceAt) {
          lot.kind = "tower";
          // (w, d and the wall colour the shell will have: city/metro.js
          // BUILT draws the block's far copy before the shell exists)
          lot.building = { name: HLOT ? "House" : "Apartments", sign: color, side, door: doorPt, storeys: storeys, h: storeys * FH, w: w, d: d, deferred: true,
            x: HLOT ? HLOT.x : lot.cx, z: HLOT ? HLOT.z : lot.cz,
            farWall: gradeHex(shellColorway(lot.cx, lot.cz, color, { district: dk, facade: "office" }).color),
            farWallGraded: true, isHouse: !!HLOT, roofKind: HLOT ? "gable" : "flat" };
          lot.building.home = {
            tier: tierDef.tier, id: tierDef.id, name: tierDef.name, price: 0, rent: tierDef.rent || 0,
            sqft: tierDef.sqft, beds: tierDef.beds || 1, garage: tierDef.garage, elevator: !!tierDef.elevator,
            listed: false, owned: false, floorY: (storeys - 1) * FH, blurb: tierDef.blurb, door: doorPt,
          };
          const lotRef = lot, stC = storeys, colC = color, sideC = side, dkC = dk, sbC = setback, wC = w, dC = d, tierC = tierDef, partyC = HLOT ? null : party;
          homeCell(lot, function () {
            if (lotRef.kind !== "tower" || isBuildingDown(lotRef, lotRef.building)) return;   // the parcel was taken or demolished
            const hl = HLOT;
            // A HOUSE ON A HOUSE LOT IS A HOUSE INSIDE TOO (city/house_plan.js):
            // its own stair instead of a block's service core, and below, in
            // place of the flat on every floor, a house's floor plan
            const houseK = hl && CBZ.cityHouse && stC <= 4 ? CBZ.cityHouse : null;
            const bb = makeBuilding(root, hl ? hl.x : lotRef.cx, hl ? hl.z : lotRef.cz, wC, dC, stC, colC, sideC,
              hl ? { district: dkC, facade: "office", dress: streetDress(lotRef, stC, false) || false, stairs: houseK ? false : undefined,
                     backDoor: houseK?.backDoor?.(wC,dC,stC,sideC,hl.x,hl.z,null,lotRef), houseNumber: lotRef.address ? lotRef.address.num : undefined }
                 : { district: dkC, facade: "office", dress: flatsDress(lotRef, stC) || false, reach: sbC, houseNumber: lotRef.address ? lotRef.address.num : undefined, party: partyC });
            const topY2 = (stC - 1) * FH;
            const pool2 = (!houseK && tierC.tier >= 4 && stC >= 3) ? Math.max(1, Math.min(stC - 2, stC - 2)) : -1;
            const hbx = hl ? hl.x : lotRef.cx, hbz = hl ? hl.z : lotRef.cz;
            const deferRes = isFarForPhone(hbx, hbz, city, 85);
            if (!houseK && !deferRes) {
              for (let k = 0; k < stC - 1; k++) {
                if (k === pool2) furnishPoolFloor(bb, k * FH);
                else furnishApartmentFloor(bb, k * FH, (lotRef.i | 0) * 5 + (lotRef.j | 0) * 3 + k);
              }
              furnishHome(bb, rng, tierC, topY2, lotRef);
            }
            resFacade(bb, sideC, wC, dC, bb.wallColor != null ? bb.wallColor : colC, lotRef);
            if (hl) {
              const hw = houseK ? houseK.wealth(lotRef) : 0.5;
              try { CBZ.houseLot.dress(root, Object.assign({}, hl, { y: city.street && city.street.yLot != null ? city.street.yLot : 0.03, verge: (lotRef.plan && lotRef.plan.drive) ? 0 : (city.street && city.street.footway ? city.street.footway : 2.0), storeys: stC, wealth: hw, tier: houseK ? houseK.tierOf(hw) : "mid", lot: lotRef, backDoor: bb.backDoor })); } catch (e) {}
            }
            // the record keeps what it said (door, home, owner...); the shell's fields join it
            // (the data keys are the ones it had before its first shell: a re-run
            // after the streamer freed it must take the NEW shell's fields)
            const rec = lotRef.building, keep = {};
            if (!rec._dataKeys) Object.defineProperty(rec, "_dataKeys", { value: Object.keys(rec), enumerable: false });
            for (const k of rec._dataKeys) keep[k] = rec[k];
            Object.assign(rec, bb, keep);
            rec.deferred = false;
            if (pool2 >= 1) rec.poolY = pool2 * FH;
            if (deferRes) {
              const locRng = makeLocalRng(((hbx | 0) * 73856093) ^ ((hbz | 0) * 19349663));
              queueLazyInterior(bb, hbx, hbz, CBZ.steps(function* () {
                if (houseK) {
                  try { houseK.furnish(rec, lotRef); } catch (e) { console.warn("[house]", e); }
                } else {
                  for (let k = 0; k < stC - 1; k++) {
                    if (k === pool2) furnishPoolFloor(bb, k * FH);
                    else furnishApartmentFloor(bb, k * FH, (lotRef.i | 0) * 5 + (lotRef.j | 0) * 3 + k);
                    yield;
                  }
                  furnishHome(bb, locRng, tierC, topY2, lotRef);
                  if (bb.unitRects0) rec.unitRects0 = bb.unitRects0;
                  if (bb.lobbyRect0) rec.lobbyRect0 = bb.lobbyRect0;
                }
              }), { r: 45 });
            } else if (houseK) {
              try { houseK.furnish(rec, lotRef); } catch (e) { console.warn("[house]", e); }
            }
          });
          homeLots.push(lot);
          placed.push(lot);
          continue;
        }
        // (an unstreamed build has no parcel left as a record: the motel takes its block here)
        // HARNESS TRAP: this branch was run in node only (the claim's own logic), never
        // booted with ?stream=0: the streamed city, which is every normal boot, takes the
        // parcel after the loop instead.
        if (!listed && (!P || use === "motel") && CBZ.cityMotelClaim && CBZ.cityMotelClaim(city, null, lot, storeys * FH)) { placed.push(lot); continue; }
        const b = yield* makeBuilding.steps(root, lot.cx, lot.cz, w, d, storeys, color, side,
          { district: dk, facade: "office", dress: flatsDress(lot, storeys) || false, reach: setback, houseNumber: addrNum, party: party });
        // THE HOME lives on the TOP floor — home.floorY below — which is where
        // the Zillow tour / safehouse elevator actually lands.
        const topY = (storeys - 1) * FH;
        const poolStorey = (tierDef.tier >= 4 && storeys >= 3) ? Math.max(1, Math.min(storeys - 2, storeys - 2)) : -1;   // ∈ [1, storeys-2]
        if (isFarForPhone(lot.cx, lot.cz, city, 85)) {
          const locRng = makeLocalRng(((lot.cx | 0) * 73856093) ^ ((lot.cz | 0) * 19349663));
          queueLazyInterior(b, lot.cx, lot.cz, CBZ.steps(function* () {
            for (let k = 0; k < storeys - 1; k++) {
              if (k === poolStorey) furnishPoolFloor(b, k * FH);
              else furnishApartmentFloor(b, k * FH, (lot.i | 0) * 5 + (lot.j | 0) * 3 + k);
              yield;
            }
            furnishHome(b, locRng, tierDef, topY, lot);
            if (lot.building) {
              if (b.unitRects0) lot.building.unitRects0 = b.unitRects0;
              if (b.lobbyRect0) lot.building.lobbyRect0 = b.lobbyRect0;
            }
          }), { r: 45 });
        } else {
          for (let k = 0; k < storeys - 1; k++) {
            if (k === poolStorey) furnishPoolFloor(b, k * FH);
            else furnishApartmentFloor(b, k * FH, (lot.i | 0) * 5 + (lot.j | 0) * 3 + k);
          }
          furnishHome(b, rng, tierDef, topY, lot);
        }
        resFacade(b, side, w, d, b.wallColor != null ? b.wallColor : color, lot);   // residential exterior dressing (b.wallColor = the FINAL shell colour: a brick walk-up's stoop must match its brick, not the discarded tower palette entry)
        lot.kind = "tower";
        lot.building = { ...b, name: "Apartments", sign: color, side, door: doorPt };
        if (poolStorey >= 1) lot.building.poolY = poolStorey * FH;   // additive tag (safe)
        lot.building.home = {
          tier: tierDef.tier, id: tierDef.id, name: tierDef.name,
          price: listed ? tierDef.price : 0,    // 0 → registry values filler by floor area, not the studio price
          rent: tierDef.rent || 0,
          sqft: tierDef.sqft, beds: tierDef.beds || 1, garage: tierDef.garage, elevator: !!tierDef.elevator,
          listed: listed, owned: false, floorY: (storeys - 1) * FH, blurb: tierDef.blurb,
          door: doorPt,
          unitId: (b._homeUnit && b._homeUnit.id) || (b._flat && b._flat.unit && b._flat.unit.id) || null,
          unitLabel: (b._homeUnit && b._homeUnit.label) || (b._flat && b._flat.unit && b._flat.unit.label) || null,
        };
        lot.building.name = listed ? tierDef.name : "Apartments";
        homeLots.push(lot);
      }
      placed.push(lot);
    }

    // THE MOTEL (city/motel.js) takes one plain apartment parcel whose block
    // is still a record (see homeCell): the rim of the grid if it can. No
    // rng draw: every other parcel is what it was.
    // (on the planned downtown: the parcel the plan gave it, on the beachfront row)
    if (CBZ.cityMotelClaim) {
      try {
        const planned = homeLots.filter(function (l) { return l.plan && l.plan.use === "motel"; });
        if (planned.length) { if (CBZ.cityMotelClaim(city, planned)) { const k = homeLots.indexOf(planned[0]); if (k >= 0 && planned[0].kind === "motel") homeLots.splice(k, 1); } }
        else CBZ.cityMotelClaim(city, homeLots);
      } catch (e) { console.error("[motel]", e); }
    }

    // the streamed apartment cells (see homeCell): one job each, IN STEPS
    // (core/citystream.js): one block a step, so a 200 ms cell is spread over
    // the frames while it is still past the fog, and joins the scene whole
    homeCells.forEach(function (c, k) {
      const job = CBZ.sliceAt({ minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ }, c.fns.map(function (fn) {
        return function () { try { fn(); } catch (e) { console.error("[home cell " + k + "]", e); } };
      }), { name: "homes " + k });
      // (its houses can fall before they are raised: city/structural.js boxOf. Not one that somebody else has built on since)
      if (job) job.lots = c.lots;
      if (job) for (const l of c.lots) if (l.kind === "tower") Object.defineProperty(l, "job", { value: job, writable: true, configurable: true });
    });

    // OWNERSHIP POST-PASS: give EVERY building an owner (shop→business,
    // home/tower→landlord(→player when owned), abandoned→gang, park→city).
    // Parks already carry their own owner stub above; this fills the rest. The
    // canonical field is lot.building.owner everywhere; gangs.js sets owner.id
    // on abandoned lots at spawn, realestate flips home owners via home.owned.
    for (let i = 0; i < placed.length; i++) stampOwner(placed[i], i);

    // ROOFTOP HELIPAD on the flagship luxury tower (the tallest building) — a
    // marked landing pad the aircraft agent flies to. cityHelipad() returns it.
    if (luxBuilding) makeHelipad(luxBuilding, luxury);

    // ---- VERTICAL-ACCESS REGISTRY (rigs built by city/elevators.js) --------
    // WHY: height is status — the property ladder ends on a roof with a
    // helipad, so getting UP has to feel like arriving. The lot POLICY lives
    // here with the lots: the few TALLEST towers rate a real street-level
    // ELEVATOR to the roof (the flagship mega-tower first), and a handful of
    // mid-rises get exterior FIRE-ESCAPE stairs — the loud chase route up.
    // elevators.js consumes these lists and owns the meshes/colliders/platforms.
    {
      // (this list was filtered on the dead `hasStairs` gate, so it was always
      // empty and not one fire escape was ever built in the city)
      const rigged = placed.filter((l) => l.building && l.building.group && !l.building.park);
      // ===== ELEVATORS — OWNER: "elevator only works on the massive building." =
      // The old policy capped lifts at the few TALLEST towers (and required
      // interior stairs), so the city felt like only the mega-tower had one. The
      // engine is mesh-count bound but generous, so we serve a much LARGER set:
      // ANY enterable multi-floor building (group + storeys>=2 + not park/
      // abandoned) qualifies — the hasStairs requirement is DROPPED so small/
      // narrow towers (which can't fit an interior switchback) still get a lift.
      // Stairs (now fixed/nice) STAY as a working fallback wherever they exist —
      // both coexist like a real building; elevators.js places the cab on a
      // non-stairwell interior wall. Capped (perf), prioritised tallest + most
      // central so the biggest/most-visited towers are always served and the cap
      // (if hit) only drops the shortest fringe walk-ups (which still have stairs
      // where present). elevators.js (VERT) makes the rig robust on ANY building.
      // bounded for mesh-count; rides the quality tier (build-once read,
      // lo 48 → hi 140); at mid tier it still covers ~every real tower.
      const EV_CAP = Math.round(CBZ.qScale ? CBZ.qScale(48, 140) : 80);
      const ctr = city.center || { x: 0, z: 0 };
      const evCand = placed.filter((l) =>
        l.building && l.building.group && l.building.storeys >= 2 &&
        !l.building.park && !l.building.abandoned &&
        !(l.building.roofCrowned && l.building.storeys <= 3 && !l.building.civicOrder));
      // priority score: tallest first, central as tiebreak (closer = higher).
      // Normalise distance to a small fraction so height dominates ordering.
      const evPool = evCand.slice().sort((a, b) => {
        const hb = (b.building.h || 0) - (a.building.h || 0);
        if (Math.abs(hb) > 0.01) return hb;
        const da = Math.hypot((a.cx || 0) - ctr.x, (a.cz || 0) - ctr.z);
        const db = Math.hypot((b.cx || 0) - ctr.x, (b.cz || 0) - ctr.z);
        return da - db;   // closer to centre wins the tie
      });
      city.elevatorLots = evPool.slice(0, EV_CAP);
      const served = new Set(city.elevatorLots);

      // ===== FIRE ESCAPES — OWNER: "ladders on the FRONT of tall glass
      // buildings that only go to the second floor — retarded ladder." A rig
      // climbs the full height on a side wall, never the door face.
      // THE ESCAPES ARE THE ONES THE SHELLS WERE BUILT FOR. A crew's building
      // plans its fire escape with its walls (the hideout branch above,
      // makeBuilding opts.fireEscape): the landings stand in front of window
      // bays and each one above the street has a door cut through behind it.
      // (The rig used to be bolted on afterwards to a pick of unserved lots, on
      // whichever face was free, in front of whatever wall was there: no
      // window or door opened onto a landing.) Never on a lifted lot.
      city.fireEscapeLots = rigged.filter((l) => l.building.fePlan && !served.has(l));
      for (const l of city.fireEscapeLots) l.building.feSide = l.building.fePlan.m;   // CONTRACT stamp for elevators.js
    }

    city.shopLots = placed.filter((l) => l.building && l.building.shop);
    city.abandonedLots = abandonedLots;
    city.homeLots = homeLots;
    city.chopShop = chopShop;
    city.realtor = realtor;
    city.luxuryLot = luxury;
    city.clubLot = clubLot;          // THE Velvet Club lot (city/club.js reads its .building.club)
    city.gunShopLot = gunLot;        // the walk-in armory lot (city/gunstore.js hangs the real stock here)
    city.jewelryLot = jewelryLot;    // the smash-and-grab lot (city/jewelry.js stands the glass cases here)
  });

  /* COLOURS A SIGN SHOP AND AN AWNING MAKER STOCK. A trade's colour is a bright mark for the map; paint, vinyl and canvas are not:
     the same hue at a given lightness, its strength held down. */
  function tone(hex, light, sat) {
    const r = (hex >> 16 & 255) / 255, g = (hex >> 8 & 255) / 255, b = (hex & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
    const l0 = (mx + mn) / 2, s0 = c < 0.02 ? 0 : c / (1 - Math.abs(2 * l0 - 1) || 1), s = Math.min(s0, sat);
    let h = 0; if (c >= 0.02) h = mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
    const C = (1 - Math.abs(2 * light - 1)) * s, X = C * (1 - Math.abs(h % 2 - 1)), m = light - C / 2;
    const q = h < 1 ? [C, X, 0] : h < 2 ? [X, C, 0] : h < 3 ? [0, C, X] : h < 4 ? [0, X, C] : h < 5 ? [X, 0, C] : [C, 0, X];
    return Math.round((q[0] + m) * 255) << 16 | Math.round((q[1] + m) * 255) << 8 | Math.round((q[2] + m) * 255);
  }
  // a tin of paint as it is named (a town's list, facades/townfronts.js), as deep as it stands in this light
  function inShade(hex) { const q = (n) => Math.round(255 * Math.pow((hex >> n & 255) / 255, 2.2)) << n; return q(16) | q(8) | q(0); }
  // what a front's sign is made of and painted (city/shop_signs.js makes it)
  function signLook(kind, name, color) {
    const style = CBZ.shopSign.kindFor(kind, name), h = CBZ.hash01(String(name).length * 3.1, String(name).charCodeAt(0) || 1, 0x7c1), pale = 0xf1ede2;
    // (noon light in this city is worth about two: paint is mixed darker than it is to look)
    if (style === "neon") return { style: style, panel: 0x0e0f12, face: tone(color, 0.58, 1), trim: 0x17181b };
    if (style === "board") return { style: style, panel: tone(color, 0.075, 0.55), face: h < 0.6 ? 0xb8923f : 0xc9bd9f, trim: tone(color, 0.035, 0.5) };
    if (style === "pin") return h < 0.5 ? { style: style, panel: 0x1d1e21, face: 0xa88748, trim: 0x17181b } : { style: style, panel: 0x857d6e, face: 0x171716, trim: 0x5d584d };
    if (style === "box") return h < 0.5 ? { style: style, panel: 0xc9c4b6, face: tone(color, 0.17, 0.85), trim: tone(color, 0.28, 0.85), bar: true } : { style: style, panel: tone(color, 0.16, 0.85), face: 0xd8d3c4, trim: 0xc9c4b6, bar: true };
    return h < 0.6 ? { style: style, panel: tone(color, 0.10, 0.5), face: 0xd9d5c8, trim: 0x101113 } : { style: style, panel: 0x7d7a72, face: tone(color, 0.24, 0.9), trim: 0x121314 };
  }

  // striped awning canvas, cached per colour and run direction: the stripes run
  // down the slope (across the storefront), whichever axis the storefront is on
  const awnMatCache = new Map();
  function awningMat(hex, along) {
    const key = hex + (along ? "a" : "b");
    let m = awnMatCache.get(key); if (m) return m;
    const base = "#" + ("000000" + hex.toString(16)).slice(-6);
    const paintAwn = function (x) {
      for (let i = 0; i < 8; i++) {
        x.fillStyle = (i & 1) ? "#a8a294" : base;
        if (along) x.fillRect(0, i * 16, 128, 16); else x.fillRect(i * 16, 0, 16, 128);
      }
      x.fillStyle = "rgba(0,0,0,0.06)";                         // canvas weave
      for (let i = 0; i < 128; i += 2) { x.fillRect(i, 0, 1, 128); x.fillRect(0, i, 128, 1); }
    };
    let t;
    if (CBZ.lazyCanvasTexture) t = CBZ.lazyCanvasTexture(128, 128, paintAwn, { name: "shop-awning" });
    else { const c = document.createElement("canvas"); c.width = c.height = 128; paintAwn(c.getContext("2d")); t = new THREE.CanvasTexture(c); if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t); }
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    // 8 stripes per texture across a 4 m awning -> two repeats = 25 cm stripes
    t.repeat.set(along ? 1 : 2, along ? 2 : 1);
    m = new THREE.MeshLambertMaterial({ map: t });
    awnMatCache.set(key, m);
    return m;
  }
  // a real STOREFRONT: a BIG illuminated sign board carrying the shop NAME baked
  // right onto the facade (no freestanding sidewalk sign), plus a canopy awning.
  // `along` = the facade runs perpendicular to the door normal.
  CBZ.cityShopFront = function (b, side, w, d, color, name, kind) { return signAwning(b, sideIndex(side), w, d, color, name, kind); };
  /* SOME DOORS ARE NOT ADVERTISED. Owner, 2026-12-06: "some buildings should
     be intentionally unsigned ... THE TRAP HOUSE WHY WOULD THAT BE SIGNED".
     A drug house, a crew's hideout, a stash or a safe house puts no name over
     its door, no fascia, no blade sign, no trade colours: a plain front. A chop
     shop hides behind an ordinary trade: its sign says what the street is
     meant to think it is. The game still names the place where the player
     needs it (the interaction prompt, the map, the realtor's listing). */
  const UNSIGNED_KINDS = { drugs: 1, hideout: 1, stash: 1, safehouse: 1, abandoned: 1 };
  const COVER_NAMES = { chop: "Auto Repair" };
  CBZ.unsignedKinds = UNSIGNED_KINDS;
  CBZ.coverSignName = function (kind, name) { return COVER_NAMES[kind] || name; };
  function signAwning(b, side, w, d, color, name, kind) {
    if (UNSIGNED_KINDS[kind]) return;
    if (COVER_NAMES[kind]) name = COVER_NAMES[kind];
    const di = doorInfo(0, 0, w, d, side);
    const along = Math.abs(di.nx) > 0.5;          // door faces ±X → storefront spans Z
    const facade = along ? d : w;                  // width available across the storefront
    const sw = Math.min(facade - 0.6, DOORW + 4.2); // sign board spans most of the facade
    const fx = (lw, h, ld) => (along ? [ld, h, lw] : [lw, h, ld]);   // size helper (swap by facing)
    // NOTE: doorInfo's nx/nz is the INWARD normal — every offset below uses
    // -n (toward the STREET). The old +n offsets hung this whole storefront
    // INSIDE the shop/wall: the sign board sat buried in the facade and the two
    // "display windows" straddled the wall plane exactly coplanar with it — the
    // filmed dithered/moiré panels flanking every shop door.
    const onx = -di.nx, onz = -di.nz;             // outward (street) normal
    // per-kind storefront variety: the awning band picks up the trade accent and
    // the neon trim glows that accent so each storefront reads differently.
    // (canvas comes in a few sober colours; every third shop has it striped)
    const LOOK = signLook(kind, name, color), paint = b.kitSign && b.kitSign.paint, lum = (c) => (c >> 16) * 0.3 + (c >> 8 & 255) * 0.59 + (c & 255) * 0.11,
      // (a front that paints its own board has its canvas from the same tins: the darker of the two)
      awnCol = tone(paint ? (lum(paint.bg) < lum(paint.fg) ? paint.bg : paint.fg) : kindAccent(kind), 0.12, 0.45), striped = CBZ.hash01(b.cx || 0, b.cz || 0, 0xa3) < 0.34;
    b.group.userData.shopTint = awnCol;                         // (its far copy wears the same band: city/facade_openings.js FO.panes)
    const onFront = function (m, y, out, across) {      // a sign's own frame: x along the front, z out to the street
      m.position.set(di.x + onx * out + (along ? 0 : 1) * (across || 0), y, di.z + onz * out + (along ? 1 : 0) * (across || 0));
      m.rotation.y = along ? (di.nx > 0 ? -Math.PI / 2 : Math.PI / 2) : di.nz > 0 ? Math.PI : 0;
      m.userData.shopSign = true; b.group.add(m); return m;
    };
    const BGU = THREE.BufferGeometryUtils, merge = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries);
    const addMerged = function (list, m) {
      if (!list.length) return [];
      const geo = merge ? merge.call(BGU, list.map(function (g2) { return g2.index ? g2.toNonIndexed() : g2; }), false) : null;
      return (geo ? [geo] : list).map(function (g2) { const me = new THREE.Mesh(g2, m); me.castShadow = false; me.receiveShadow = true; b.group.add(me); return me; });
    };
    // CANOPY awning over the door (angled colour band, kind-tinted). The pitch
    // rotates about the FACADE-TANGENT axis (x for a ±z door, z for a ±x door —
    // the old axes were swapped, rolling the band sideways instead of pitching
    // its street edge down).
    // THE AWNING IS CANVAS. It was a 32 cm-thick slab glowing in the trade
    // colour with a neon strip under its lip: a lit brick over every door in
    // the city. Now: a striped canvas sheet pitched down to the street from a
    // header rail on the facade, with a solid valance hanging off its front
    // edge. Nothing on it glows; the street lights and the shop window light it.
    // THE SHOPFRONT, as a shopfitter builds one on a 3.2 m ground storey:
    //   glazing + door   0 .. 2.2   (the shell's clear panes and real door)
    //   FASCIA           2.3 .. 3.12, the full width between the corner piers,
    //                    painted in the trade colour, the name centred on it
    //   AWNING           hung from a rail under the fascia over the glazing,
    //                    shallow enough to stay on the shop's own parcel
    // The old board hung at FH + 0.45, straddling the first-floor sill line,
    // so every grammar's upper windows ran behind it. The facade kit keeps
    // this whole ground-storey bay clear on a shop (makeBuilding's
    // opts.storefront), so the fascia sits on the shell's own header band.
    const runW = Math.max(sw, facade - 1.5);                     // corner pier to corner pier
    const reach = b.reach != null ? b.reach : 1.0;
    const driveIn = kind === "gas" || kind === "carlot" || kind === "chop";
    // awning: over the glazing, never deeper than the parcel in front of it
    // rail at 2.5 + shallow pitch + 15 cm valance: valance lip clears ~2.1 m
    // (was 1.8 m at 2.28/0.26/20 cm: a hem at forehead height on every shop)
    // (no deeper than 0.75: its front edge stood across the lower edge of the name plate for anybody within two metres of the wall)
    // (a front with a painted board: the rail at the head of its own glass, the canvas deeper and as steep as leaves two metres under a scalloped hem)
    const own = !!(b.kitSign && b.kitSign.paint), AD = own ? Math.max(0.6, Math.min(0.95, reach - 0.1)) : Math.max(0.6, Math.min(0.75, reach - 0.2));
    const railY = own && b.shopBays ? Math.max(2.42, b.shopBays[0][3] + 0.07) : 2.42, PITCH = own ? Math.asin(Math.max(0.13, Math.min(0.42, railY - 2.18)) / AD) : 0.18, drop = Math.sin(PITCH) * AD;
    /* ONE AWNING PER WINDOW, over the glass that is really there (the shell's b.frontGlass; no glass, no awning): a hand's
       breadth past its frame at each end, where the arms are bolted to the pier, never past the door's jamb, its neighbour's or
       the corner pier. Lights with no pier between them share one. Rail, two arms, canvas, valance, a cheek at each end: all of
       them three meshes. */
    // a bank, a clinic or a public office does not hang striped canvas over
    // its windows: its front is the stone and the lettering
    const formal = { empty: 1, bank: 1, hospital: 1, cityhall: 1, courthouse: 1, federal: 1, dmv: 1, postoffice: 1, transit: 1, security: 1 };
    if (!driveIn && !formal[kind] && !(b.kitSign && b.kitSign.awn === false)) {
      const tx = along ? 0 : 1, tz = along ? 1 : 0;           // the front's tangent (local)
      // (none over a small town window, nor a barn's doorway)
      const bays = [], edge = facade / 2 - 0.45, jamb = DOORW / 2 + 0.1, dm = b.localDoor ? (along ? b.localDoor.z : b.localDoor.x) : 0;
      for (const q of b.frontGlass || []) { if (own && (q[2] > 0.7 || q[2] < 0.2)) continue; const L = bays[bays.length - 1]; if (L && q[0] - L[1] < 0.25) L[1] = Math.max(L[1], q[1]); else bays.push([q[0], q[1]]); }
      const ends = bays.map(function (q, i) {
        const P = bays[i - 1], N = bays[i + 1];
        return [Math.max(q[0] - 0.13, -edge, P ? (P[1] + q[0]) / 2 + 0.08 : -edge, q[0] > dm ? dm + jamb : -edge), Math.min(q[1] + 0.13, edge, N ? (q[1] + N[0]) / 2 - 0.08 : edge, q[1] < dm ? dm - jamb : edge)];
      });
      const canvasG = [], valG = [], steelG = [];
      const place = function (list, geo, t, y, out) {
        geo.translate(di.x + onx * out + tx * t, y, di.z + onz * out + tz * t);
        list.push(geo);
      };
      const tilt = along ? PITCH * di.nx : -PITCH * di.nz;      // the street edge dips
      const cOff = Math.cos(PITCH) * AD / 2, cY = railY - drop / 2, vOff = Math.cos(PITCH) * AD;
      for (const q of ends) {
        const t0 = q[0], t1 = q[1], AW = t1 - t0, tc = (t0 + t1) / 2;
        if (AW < 0.8) continue;
        const cg = new THREE.BoxGeometry(...fx(AW, 0.025, AD));
        if (along) cg.rotateZ(tilt); else cg.rotateX(tilt);
        place(canvasG, cg, tc, cY, cOff);
        place(valG, new THREE.BoxGeometry(...fx(AW, own ? 0.08 : 0.16, 0.018)), tc, railY - drop - (own ? 0.04 : 0.08), vOff);
        if (own) {
          const m = Math.max(2, Math.round(AW / 0.24)), r = AW / m / 2, v = [], y = railY - drop - 0.08, at = function (i, a) { const t = t0 + r * (2 * i + 1) - Math.cos(a) * r; return [di.x + onx * vOff + tx * t, y - Math.sin(a) * 0.09, di.z + onz * vOff + tz * t]; };
          for (let i = 0; i < m; i++) for (let k = 1; k < 4; k++) { const p = at(i, 0), q1 = at(i, k * Math.PI / 4), q2 = at(i, (k + 1) * Math.PI / 4); v.push(...p, ...q1, ...q2, ...p, ...q2, ...q1); }
          const g2 = new THREE.BufferGeometry(); g2.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g2.computeVertexNormals(); g2.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); valG.push(g2);
        }
        // the cheeks: a triangle of canvas at each end, wall to front edge
        for (const te of [t0 + 0.02, t1 - 0.02]) {
          const ch = new THREE.BufferGeometry();
          const P = [[0, railY], [vOff, railY - drop], [vOff, railY - drop - 0.16], [0, railY - drop - 0.16]];
          const v = [];
          const pt = function (o, y) { return [di.x + onx * o + tx * te, y, di.z + onz * o + tz * te]; };
          const quad = [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2];          // both windings: seen from either side
          for (const i of quad) v.push.apply(v, pt(P[i][0], P[i][1]));
          ch.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
          ch.computeVertexNormals();
          const uv = new Float32Array(v.length / 3 * 2); ch.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
          valG.push(ch);
        }
        // the steel: a wall rail, two drop arms from the wall up to the front
        // bar, and the front bar the canvas is laced to
        place(steelG, new THREE.BoxGeometry(...fx(AW - 0.03, 0.07, 0.07)), tc, railY + 0.02, 0.04);
        place(steelG, new THREE.BoxGeometry(...fx(AW - 0.03, 0.035, 0.035)), tc, railY - drop - 0.01, vOff - 0.032);      // (behind the valance, not in its face)
        const mountY = railY - 0.16, rise = railY - drop - mountY;
        const armL = Math.hypot(vOff, rise), armA = Math.atan2(rise, vOff);
        for (const te of [t0 + 0.05, t1 - 0.05]) {
          const ag = new THREE.BoxGeometry(...fx(0.03, 0.03, armL));
          // from the header to the front edge
          if (along) ag.rotateZ(di.nx > 0 ? -armA : armA); else ag.rotateX(di.nz > 0 ? armA : -armA);
          place(steelG, ag, te, mountY + rise / 2, vOff / 2);
          place(steelG, new THREE.BoxGeometry(...fx(0.075, 0.12, 0.028)), te, mountY, 0.014);   // wall plate, on the pier beside the glass
        }
      }
      addMerged(canvasG, striped ? awningMat(awnCol, along) : mat(awnCol));
      addMerged(valG, mat(shadeHex(awnCol, 0.78)));
      addMerged(steelG, mat(0x2b2e33));
    }
    // A GRAMMAR THAT BUILT ITS OWN SIGN (facades/commercial.js: the dealer's
    // brand wall, the garage's parapet band) carries the name there; the
    // generic fascia below would be a second sign under the first.
    // THE NAME ON A SIDE WALL (a garage on a corner paints it along the top
    // of its flank: the grammar laid the band, b.kitFlankSigns says where)
    if (b.kitFlankSigns) for (const FS of b.kitFlankSigns) {
      const sh = Math.max(0.5, FS.h), long = FS.w > sh * 12;
      for (const t of long ? [-FS.w / 4, FS.w / 4] : [0]) {
        const pl = CBZ.shopSign.mesh(Object.assign({}, LOOK, { text: name, w: Math.min(long ? FS.w * 0.46 : FS.w, sh * 8), h: sh, letter: sh * 0.55, back: 0.1 })), o = FS.proj + 0.08;
        if (FS.s === 0) { pl.position.set(t, FS.y, -d / 2 - o); pl.rotation.y = Math.PI; }
        else if (FS.s === 1) { pl.position.set(t, FS.y, d / 2 + o); }
        else if (FS.s === 2) { pl.position.set(-w / 2 - o, FS.y, t); pl.rotation.y = -Math.PI / 2; }
        else { pl.position.set(w / 2 + o, FS.y, t); pl.rotation.y = Math.PI / 2; }
        pl.userData.shopSign = true; b.group.add(pl);
      }
    }
    const KS = b.kitSign;
    if (KS && KS.s === side) {
      const ksH = KS.paint ? KS.h - 0.06 : Math.max(0.55, KS.h - 0.04), ksW = KS.paint ? KS.w : Math.min(KS.w, ksH * 9), P = KS.paint;
      const look = P ? { style: "board", font: P.face, panel: inShade(P.bg), face: inShade(P.fg), trim: shadeHex(inShade(P.bg), 0.55), lamps: 2, letter: ksH * 0.6 } : Object.assign({}, LOOK, { letter: ksH * 0.56 });
      onFront(CBZ.shopSign.mesh(Object.assign(look, { text: name, w: ksW, h: ksH, back: P ? 0 : 0.1 })), KS.y, KS.proj + (P ? 0.045 : 0.085));
      return;
    }
    /* THE FASCIA, under the 3.20 m belt course and proud of every pilaster and door head: a board from pier to pier between a
       console at each end, a rail below and a small cornice above it that throws the rain clear. The sign is its face. */
    const fasY0 = 2.446, fasY1 = 3.19, OUT = 0.42, PNL = OUT - 0.075, fasC = (fasY0 + 0.05 + fasY1 - 0.09) / 2, plH = fasY1 - fasY0 - 0.14;
    const tx = along ? 0 : 1, tz = along ? 1 : 0, wood = [], iron = [];
    const slab = function (list, wid, hh, dd, t, y, out) { const g = new THREE.BoxGeometry(...fx(wid, hh, dd)); g.translate(di.x + onx * out + tx * t, y, di.z + onz * out + tz * t); list.push(g); return g; };
    slab(wood, runW, fasY1 - fasY0, PNL, 0, (fasY0 + fasY1) / 2, PNL / 2);
    slab(wood, runW, 0.05, 0.107, 0, fasY0 + 0.025, OUT - 0.04);                    // the rail
    slab(wood, runW + 0.10, 0.04, OUT + 0.03, 0, fasY1 - 0.07, (OUT + 0.03) / 2);   // the cornice: a fillet, and the drip over it
    slab(wood, runW + 0.16, 0.05, OUT + 0.067, 0, fasY1 - 0.025, (OUT + 0.067) / 2);
    for (const sg of [-1, 1]) {                                                    // consoles
      slab(wood, 0.20, fasY1 - fasY0 - 0.09, OUT + 0.012, sg * (runW / 2 - 0.10), (fasY0 + fasY1 - 0.09) / 2, (OUT + 0.012) / 2);
      slab(wood, 0.12, plH - 0.22, 0.03, sg * (runW / 2 - 0.10), fasC, OUT + 0.02);
    }
    const plW = runW - 0.40, letters = Math.min(plW - 0.4, Math.max(4.2, plH * 7.5)), lamps = LOOK.style === "board" && reach >= 0.8 ? Math.max(2, Math.round(plW / 1.9)) : 0;
    const plate = onFront(CBZ.shopSign.mesh(Object.assign({}, LOOK, { text: name, w: plW, h: plH, letter: 0.32, maxText: letters, lamps: lamps, back: 0 })), fasC, LOOK.style === "letters" || LOOK.style === "pin" ? OUT - 0.008 : PNL + 0.012);
    for (let i = 0; i < lamps; i++) {
      // a swan neck over the board: up from the cornice, out, a shade looking back at the letters
      const t = ((i + 0.5) / lamps - 0.5) * plW;
      slab(iron, 0.022, 0.17, 0.022, t, fasY1 + 0.085, OUT - 0.02);
      slab(iron, 0.022, 0.022, 0.27, t, fasY1 + 0.17, OUT + 0.104);
      const g = new THREE.CylinderGeometry(0.03, 0.095, 0.10, CBZ.deviceClass === "phone" ? 6 : 10, 1, true), a = 0.5;
      if (along) g.rotateZ(onx > 0 ? -a : a); else g.rotateX(onz > 0 ? a : -a);
      g.translate(di.x + onx * (OUT + 0.23) + tx * t, fasY1 + 0.115, di.z + onz * (OUT + 0.23) + tz * t); iron.push(g);
    }

    // THE BLADE, read from down the pavement: the same sign hung from an iron arm over the corner pier, above the board and never
    // before it (cut letters on a stone front have none, nor a front with no wall up there)
    const bIn = 0.34, bW = Math.min(0.86, reach - 0.06 - bIn), bH = 0.62, bY = fasY1 + 0.16 + bH / 2, bOff = facade / 2 - 0.5;
    if (runW >= 5.0 && bW >= 0.45 && LOOK.style !== "pin" && (b.h || 9) > bY + 0.7) {
      const bT = 0.10, bOut = bIn + bW / 2, aY = bY + bH / 2 + 0.09, arm = [];
      const bl = CBZ.shopSign.mesh(Object.assign({}, LOOK, { text: name, style: LOOK.style === "letters" ? "box" : LOOK.style, w: bW, h: bH, letter: 0.13, lines: 2, two: bT, maxText: bW - 0.12, bar: false, lamps: 0, font: LOOK.style === "letters" ? "grotesk" : null }));
      onFront(bl, bY, bOut, bOff); bl.rotation.y += Math.PI / 2;
      slab(arm, 0.035, 0.035, bIn + bW + 0.03, bOff, aY, (bIn + bW + 0.03) / 2);
      for (const o of [bIn + 0.09, bIn + bW - 0.09]) slab(arm, 0.02, 0.10, 0.02, bOff, aY - 0.05, o);
      addMerged(arm, mat(0x24272c));
    }
    addMerged(wood, mat(shadeHex(LOOK.style === "box" ? 0x232529 : LOOK.panel, 0.86)));
    addMerged(iron, mat(0x24272c));
    // (DISPLAY WINDOWS REMOVED: two raw glass boxes used to sit flush in the
    // wall here, their street faces EXACTLY coplanar with the facade — the
    // z-fighting panels the player filmed. makeBuilding already glazes the
    // door flanks with pooled, shatterable storefront panes; these were
    // redundant, un-shatterable, and 4 extra meshes per shop.)
    // (CH1 — FLOATING NAME SPRITE REMOVED: the store name is already painted on
    // the lit board PLATE above the door, so a second hovering camera-facing
    // label was redundant text floating off the
    // facade. Cutting it saves 1 Sprite + 1 SpriteMaterial cache entry per shop
    // and respects "no dumb floating UI". Interactions read lot.building.shop.name,
    // never this sprite, so nothing gameplay-side depends on it.)
  }
  // ---- THE VELVET CLUB ENTRANCE: the rope line out front ---------------------
  // Two brass stanchions either side of the door (a weighted base, a domed
  // collar, the post, a ball top and the eye the rope hooks into), a red
  // velvet rope hanging between them in a real sag with a brass snap at each
  // end, a red carpet from the door out past the rope, and over the door a
  // canopy on two tie rods with a pink strip light under its front edge. It
  // was three straight boxes for the rope, a pink slab floating over the door
  // and a dozen meshes; it is four merged meshes now, one per material. Decor
  // only (no colliders), in the building's own frame, as signAwning.
  function clubRope(root, b, lot, door) {
    const w = b.w, d = b.d, side = lot.building.side;
    const di = doorInfo(0, 0, w, d, side);
    const along = Math.abs(di.nx) > 0.5;          // door faces +-X: the entrance spans Z
    const tx = along ? 0 : 1, tz = along ? 1 : 0; // across the doorway
    const nx = -di.nx, nz = -di.nz;               // out to the street (doorInfo's normal points in)
    const BGU = THREE.BufferGeometryUtils, merge = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries);
    const parts = { brass: [], dark: [], velvet: [], carpet: [], glow: [] };
    const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1);
    const yaw = Math.atan2(nx, nz);
    // a geometry placed at (out, across, y) in the door's frame
    const put = function (key, geo, out, lat, y) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      if (g !== geo) geo.dispose();
      Q.setFromAxisAngle(V.set(0, 1, 0), yaw);
      M4.compose(V.set(di.x + nx * out + tx * lat, y, di.z + nz * out + tz * lat), Q, S1);
      g.applyMatrix4(M4);
      for (const k in g.attributes) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
      parts[key].push(g);
    };
    const OUT = 1.7, HALF = 1.45, TOP = 0.98;    // the rope line: out from the wall, half its span, its hook height
    for (const s of [-1, 1]) {
      const L = s * HALF;
      put("dark", new THREE.CylinderGeometry(0.16, 0.17, 0.035, 20), OUT, L, 0.0175);            // the weighted base
      put("brass", new THREE.CylinderGeometry(0.05, 0.15, 0.06, 20), OUT, L, 0.065);             // the domed collar
      put("brass", new THREE.CylinderGeometry(0.024, 0.024, 0.86, 12), OUT, L, 0.095 + 0.43);    // the post
      put("brass", new THREE.SphereGeometry(0.045, 14, 10), OUT, L, TOP + 0.04);                 // the ball top
      put("brass", new THREE.TorusGeometry(0.03, 0.007, 6, 14), OUT, L - s * 0.03, TOP - 0.02);  // the eye
    }
    // the rope: a sag through the middle, a brass snap at each eye
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, lat = -HALF + 0.06 + (2 * HALF - 0.12) * t;
      pts.push(new THREE.Vector3(lat, TOP - 0.03 - 0.2 * (1 - Math.pow(2 * t - 1, 2)), 0));
    }
    const rope = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.026, 8, false);
    put("velvet", rope, OUT, 0, 0);
    for (const s of [-1, 1]) put("brass", new THREE.CylinderGeometry(0.03, 0.03, 0.07, 10).rotateZ(Math.PI / 2), OUT, s * (HALF - 0.08), TOP - 0.03);
    // the carpet: from the door out past the rope, a hair proud of the pavement
    put("carpet", new THREE.BoxGeometry(1.5, 0.012, 3.0), 1.55, 0, 0.026);
    // the canopy over the door, under the fascia and between the window
    // bays' awnings (signAwning), its two tie rods back to the wall, the
    // strip light under its front edge
    const CY = DOORH + 0.11;
    put("dark", new THREE.BoxGeometry(2.0, 0.12, 1.1), 0.58, 0, CY);
    for (const s of [-1, 1]) {
      // from the wall 0.8 m over the canopy down to its front edge
      const rod = new THREE.CylinderGeometry(0.012, 0.012, 1.27, 6);
      rod.rotateX(-Math.atan2(1.03, 0.74));
      put("dark", rod, 0.535, s * 0.85, CY + 0.43);
    }
    put("glow", new THREE.BoxGeometry(1.85, 0.03, 0.05), 1.08, 0, CY - 0.075);
    const MATS = {
      brass: mat(0xcaa64a, { emissive: 0xcaa64a, ei: 0.18 }), dark: mat(0x1e1d22), velvet: mat(0x8a1f2b),
      carpet: mat(0x7a141f), glow: mat(0xe85d8a, { emissive: 0xe85d8a, ei: 0.95 }),
    };
    for (const key in parts) {
      const list = parts[key];
      if (!list.length) continue;
      const geos = merge ? [merge(list)] : list;
      if (merge) for (const g of list) g.dispose();
      for (const g of geos) {
        if (!g) continue;
        const m = new THREE.Mesh(g, MATS[key]);
        m.castShadow = key === "brass" || key === "dark"; m.receiveShadow = key === "carpet";
        b.group.add(m);
      }
    }
  }

  // a bright, readable sprite tint derived from the sign colour (push it light)
  function spriteTint(hex) {
    let r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    r = Math.round(r * 0.5 + 170); g = Math.round(g * 0.5 + 170); b = Math.round(b * 0.5 + 170);
    return "#" + ((1 << 24) + (Math.min(255, r) << 16) + (Math.min(255, g) << 8) + Math.min(255, b)).toString(16).slice(1);
  }

  // a small painted HOUSE-NUMBER plate (brass-on-dark), cached per number.
  const numTexCache = new Map();
  function houseNumTex(num) {
    let t = numTexCache.get(num); if (t) return t;
    const c = document.createElement("canvas"); c.width = 128; c.height = 64;
    const x = c.getContext("2d");
    x.fillStyle = "#1c2026"; x.fillRect(0, 0, 128, 64);
    x.strokeStyle = "#caa64a"; x.lineWidth = 4; x.strokeRect(4, 4, 120, 56);
    x.fillStyle = "#e8d8a8"; x.font = "900 40px Fredoka, Arial Black, sans-serif";
    x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("" + num, 64, 34);
    t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    numTexCache.set(num, t); return t;
  }

  // ---- RESIDENTIAL FACADE dressing (homes/towers get NO storefront sign) ----
  // A light residential frontage: an entry STOOP + canopy over the door, a brass
  // HOUSE-NUMBER plate, and an AC window unit. (No front-face ladder — the real
  // climbable fire escapes live on REAR/side faces via elevators.js.)
  // FO.door already fits a transom wherever the shell cuts a taller opening.
  function resFacade(b, side, w, d, color, lot) {
    // A dressed home already has its entrance: the grammar's porch / stoop /
    // doorcase plus the kit's reveal around the real door. This generic
    // grey stoop + black canopy + posts bolted on top of it was a second,
    // unrelated entrance stuck through the first one.
    if (b.dressStyle) return;
    const di = doorInfo(0, 0, w, d, side);
    const along = Math.abs(di.nx) > 0.5;          // door faces ±X → facade spans Z
    const tx = along ? 0 : 1, tz = along ? 1 : 0; // facade tangent
    const fx = (lw, h, ld) => (along ? [ld, h, lw] : [lw, h, ld]);   // swap by facing
    const g = b.group;
    const darkTrim = 0x2a2f37;
    // NOTE: doorInfo's nx/nz is the INWARD normal — every offset below uses
    // -n (toward the STREET). The old +n offsets buried this entire frontage:
    // stoop/canopy/posts INSIDE the lobby, the house-number plate and fire
    // escape inside the wall, the transom glass entombed in the door header.
    const onx = -di.nx, onz = -di.nz;             // outward (street) normal
    // ENTRY STOOP: a low step slab just outside the door
    const stoop = new THREE.Mesh(new THREE.BoxGeometry(...fx(DOORW + 1.0, 0.28, 1.4)), mat(0x8a8f97));
    stoop.position.set(di.x + onx * 0.7, 0.14, di.z + onz * 0.7); stoop.castShadow = false; g.add(stoop);
    // CANOPY over the entrance (trim-coloured, slight lip) — door-anchored:
    // it shelters the DOORWAY, so it rides DOORH, not the floor line above.
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(...fx(DOORW + 1.4, 0.18, 1.3)), mat(darkTrim));
    canopy.position.set(di.x + onx * 0.6, DOORH + 0.1, di.z + onz * 0.6); canopy.castShadow = false; g.add(canopy);
    for (const s of [-1, 1]) {                    // two thin support posts
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, DOORH - 0.1, 0.12), mat(darkTrim));
      post.position.set(di.x + onx * 1.15 + tx * s * (DOORW * 0.5 + 0.4), (DOORH - 0.1) / 2, di.z + onz * 1.15 + tz * s * (DOORW * 0.5 + 0.4));
      post.castShadow = false; g.add(post);
    }
    // HOUSE-NUMBER plate beside the door (one street-facing plane, 0.07 proud)
    const num = 100 + ((((lot.i | 0) * 17 + (lot.j | 0) * 7) % 89) * 10);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45),
      new THREE.MeshBasicMaterial({ map: houseNumTex(num), transparent: true }));
    plate.position.set(di.x + onx * 0.07 + tx * (DOORW * 0.5 + 0.5), 2.3, di.z + onz * 0.07 + tz * (DOORW * 0.5 + 0.5));
    if (along) plate.rotation.y = di.nx > 0 ? -Math.PI / 2 : Math.PI / 2;
    else if (di.nz > 0) plate.rotation.y = Math.PI;
    plate.renderOrder = 2; g.add(plate);
    // AC WINDOW UNIT — CUT (owner, second screenshot: "you said they were gone
    // but ac units are still on some buildings").
    //
    // THIS WAS THE SURVIVOR, and it survived because it was the only one of the
    // four producers that was never behind a flag. The other three were all
    // switched off in earlier waves and correctly report zero:
    //   • buildings.js:2959   punched-window AC  — gated FACADE_AC_UNITS (false)
    //   • buildings.js:3261   split-grammar acUnit terminal — deleted outright
    //   • building_dress.js:551 window AC x260   — gated PROPS_PURGE_V1 (true)
    // so every census said "acBoxes: 0" while this one kept drawing, once per
    // residential building, unconditionally. And `resFacade` is NOT just for
    // houses — its caller sets `lot.kind = "tower"` (line ~6936), so every
    // apartment TOWER in the city, glass curtain wall included, wore a
    // 0.8 x 0.5 x 0.5 grey box bolted to its elevation at FH + 0.55. That is
    // the box in the screenshot.
    //
    // It is now behind the SAME flag as its sibling, so FACADE_AC_UNITS is the
    // one switch that governs every facade AC box in the game rather than two
    // of the three. Default false = gone.
    if (CBZ.CONFIG && CBZ.CONFIG.FACADE_AC_UNITS === true) {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(...fx(0.8, 0.5, 0.5)), mat(0xb9bec6));
      ac.position.set(di.x + onx * 0.2 + tx * (along ? d : w) * 0.28, FH + 0.55, di.z + onz * 0.2 + tz * (along ? d : w) * 0.28);
      ac.castShadow = false; g.add(ac);
      _facadeAC++;
    }
    // (REMOVED) the old FRONT-FACE cosmetic fire-escape ladder rig — owner-filmed
    // as "a retarded ladder on the front of a glass tower that only reaches the
    // 2nd floor." It was purely decorative (rails/rungs/landing, no collider or
    // platform). The REAL climbable fire escapes are built by elevators.js
    // buildFireEscape on REAR/side faces at FULL height, so nothing is lost here.
  }

  // ---- ROOFTOP HELIPAD -----------------------------------------------------
  // The flagship tower's landing deck: a low steel helideck standing on the
  // actual roof beside the lift's roof room, with its lights, windsock and
  // steps (city/helideck.js; the roof is open, city/facades/megabrace.js).
  // It used to be a painted square on the roof slab under the crown, ringed
  // by orange cubes: the chopper parked inside the crown.
  function makeHelipad(b, lot) {
    const hp = CBZ.cityBuildHelideck ? CBZ.cityBuildHelideck(b) : null;
    if (!hp) return;
    _helipad = { x: hp.x, y: hp.y, z: hp.z, r: hp.r };
    if (lot && lot.building) lot.building.helipad = _helipad;
  }
  // PUBLIC: where the rooftop helipad is (the aircraft agent lands here). Returns
  // {x,y,z,r} or null if no city is built yet.
  CBZ.cityHelipad = function () { return _helipad; };

  // PUBLIC: the flagship MEGA-TOWER (the apex penthouse home). Returns
  //   { lot, penthouseDoor, helipad, hangar }
  // or null before a city is built. helipad/hangar are read live off the lot's
  // building so they reflect the post-pass helipad too. Phase 3 (aircraft) reads
  // this to base the missile chopper on the helipad and the F-22 in the hangar.
  CBZ.cityMegaTower = function () {
    if (!_megaTower || !_megaTower.lot) return null;
    const lb = _megaTower.lot.building || {};
    /* THE `|| _helipad` FALLBACK MUST NOT OUTLIVE A COLLAPSE.
       city/demolition.js's suspendAir() nulls b.helipad and b.hangar while the
       tower is rubble and restores them on the rebuild calendar — the entire
       basis of its DEMO_LANDMARKS decision ("flying a plane into your own
       hangar should cost you the hangar, and then give it back"). `hangar`
       below honours that, because it reads the building and stops. `helipad`
       did not: the module-global `_helipad` (stamped by the rooftop-pad
       post-pass) survives the teardown untouched, so the fallback handed
       playeraircraft.js / phone.js a pad on a tower that is a smoking pile,
       and the missile chopper spawned in mid-air over rubble.
       `lb._demoAir` is demolition's own suspension stamp — the record it
       writes on the building the moment it takes the tags away — so it is the
       exact tell for "suspended, do not fall back". The fallback still covers
       the case it was written for: the boot window before the post-pass has
       stamped lot.building.helipad, where no suspension record exists. */
    return {
      lot: _megaTower.lot,
      penthouseDoor: _megaTower.penthouseDoor,
      helipad: lb.helipad || (lb._demoAir ? null : (_helipad || null)),
      hangar: lb.hangar || null,
    };
  };

  // PUBLIC (LE6): break a residential building into its individual RENTAL UNITS —
  // one (or more) per floor, INCLUDING a dirt-cheap "micro" tier on the bottom.
  // WHY: the home-bond system (housing.js) has to give EVERY ped a roof they can
  // afford, so a tower can't be one listing — it's a stack of flats, and the low
  // rungs are sub-basement-cheap studios nobody is priced out of. The TOP home
  // floor (the player-buyable penthouse/listed tier) is EXCLUDED — that one is
  // owned, not rented. Returns [] for anything without a home record (offices,
  // parks, derelicts) so the caller skips them.
  //
  // Shape matches housing.js's own unit record EXACTLY — { id, lot, building,
  // floorY, door, tier, rent, occupant } — because buildings.js loads first, so
  // THIS is the canonical CBZ.cityFloorUnits the contract names (housing.js then
  // defers to it). tier 0 = the affordable MICRO floor; higher tiers read nicer.
  // Allocation-light (one array out, called once at assign time); we never mutate
  // the building (no geometry, no draw calls).
  CBZ.cityFloorUnits = function (lot) {
    const b = lot && lot.building;
    const home = b && b.home;
    if (!b || !home || b.park || b.abandoned || lot.kind === "office") return [];   // no residence → no units
    const storeys = Math.max(1, (b.storeys | 0) || (b.floorTops ? b.floorTops.length - 1 : 1));
    const FHl = b.FH || FH;
    // per-floor arrival Y from the real slab math (elevators.js contract); else a
    // synthetic ladder so headless/oddly-built shells still split.
    let tops = b.floorTops;
    if (!tops || !tops.length) { tops = [0.14]; for (let L = 1; L <= storeys; L++) tops.push(L * FHl); }
    const door = home.door || b.door || null;
    const topFloorY = home.floorY;                          // the listed/penthouse tier — NEVER rented
    // base MICRO rent by district value: pricier address → pricier studio, but the
    // floor stays cheap so the poorest ped is always housed. home.rent (if any) is
    // the headline the upper floors climb toward.
    const headlineRent = home.rent ? home.rent : Math.round(120 + storeys * 18);
    const MICRO_RENT = 45;
    const foot = ((b.w || 12) * (b.d || 12));
    const perFloor = foot > 520 ? 3 : foot > 300 ? 2 : 1;   // bigger footprint → more flats per floor
    const units = [];
    for (let f = 0; f < storeys; f++) {
      const fy = tops[f];
      if (fy == null) continue;
      // skip the top home floor precisely (compare by Y so a flagship penthouse on
      // the very top slab is excluded even when indexing differs).
      if (topFloorY != null && Math.abs(fy - topFloorY) < 0.05) continue;
      // skip the EXECUTIVE FLOOR too (the mega-tower suite) — a corner office
      // is not a rentable flat; without this a tenant would lease the suite.
      if (b.execOffice && b.execOffice.floorY != null && Math.abs(fy - b.execOffice.floorY) < 0.05) continue;
      const lift = storeys > 1 ? f / (storeys - 1) : 0;     // 0 at ground → 1 near top
      for (let u = 0; u < perFloor; u++) {
        // the FIRST unit on the two lowest floors is the dirt-cheap MICRO tier so
        // affordable stock always exists at the bottom of the stack.
        const micro = (f <= 1 && u === 0);
        const tier = micro ? 0 : (f === storeys - 1 ? 3 : f === 0 ? 1 : 2);
        const rent = micro
          ? Math.max(8, MICRO_RENT + f * 8)
          : Math.max(8, Math.round(MICRO_RENT + (headlineRent - MICRO_RENT) * (0.25 + 0.75 * lift) + u * 22));
        units.push({
          id: lot.i + "_" + lot.j + "_f" + f + "_u" + u,
          lot, building: b, floorY: fy, door, tier, rent, occupant: null,
        });
      }
    }
    return units;
  };

  // ---- PARKS WORTH CROSSING -------------------------------------------------
  // A park is the block's meeting spot: a stone FOUNTAIN at the heart,
  // BENCHES facing it from the four path mouths, crossing PATHS, a clipped
  // HEDGE ring framing the lawn (broken at the path mouths so the cut-through
  // stays obvious), a low steel RAILING at the lot edge, and four real trees.
  //
  // DE-SLOP (2026-09-27): it was all flat-colour primitives: a box bench (an
  // iron slab under a plank), box hedges, a cube-stack "broadleaf", a lawn
  // that was whatever lot pad the district happened to lay (downtown parks
  // were grass-free concrete), gravel paths as flat beige quads with no
  // texture, and a fountain whose water GLOWED (emissive 0.4, lit at noon)
  // under a 16 cm BoxGeometry "jet". Now: a textured lawn with a stone edging
  // kerb, gravel paths with steel edging strips, a paved plaza, a coped stone
  // basin with dark (unlit-by-itself) water, a two-tier bowl with a water
  // column and a falling curtain, the kerb kit's cast-iron slatted bench
  // (city/props.js, the one outdoor-furniture vocabulary), clipped hedges
  // with a rounded top in a leafy texture, and trees from the tree grammar +
  // vegetation kit (bark bole with root flare, leaf-card crown).
  // Colliders: fountain basin + tree trunks + the railing ONLY — benches,
  // hedges and paths stay brushable so chases never snag.
  // rng budget: exactly the 12 draws the old pass made (worldgen stream safe).
  let _parkWaterM = null, _parkFallM = null;
  function parkWaterMat() {
    return _parkWaterM || (_parkWaterM = new THREE.MeshLambertMaterial({ color: 0x2f5560, transparent: true, opacity: 0.86, depthWrite: false }));
  }
  function parkFallMat() {
    return _parkFallM || (_parkFallM = new THREE.MeshLambertMaterial({ color: 0xcfe3ea, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }));
  }
  const _parkMats = new Map();
  // a Lambert keyed by colour + optional surface-library map (repeat 1: the
  // geometry's own UVs are scaled to metres, so nothing stretches)
  function parkMat(c, surf, o) {
    const key = c + "|" + (surf || "") + "|" + ((o && o.off) || 0);
    let m = _parkMats.get(key);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color: c });
      const maps = surf && CBZ.surfaceMaps ? CBZ.surfaceMaps(surf, { repeat: 1 }) : null;
      if (maps && maps.map) m.map = maps.map;
      // tint colours are authored to multiply the map; with the library off
      // (tier 0) stand in for the map's own luminance instead of glowing pale
      else if (surf) m.color.multiplyScalar(surf === "grass" ? 0.42 : 0.6);
      if (o && o.off) { m.polygonOffset = true; m.polygonOffsetFactor = -o.off; m.polygonOffsetUnits = -o.off * 2; }
      _parkMats.set(key, m);
    }
    return m;
  }
  // scale a geometry's UVs so one texture repeat covers `metres`
  function uvMetres(g, su, sv) {
    const uv = g.attributes.uv; if (!uv) return g;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    return g;
  }
  function makePark(root, lot, rng) {
    const cx = lot.cx, cz = lot.cz, w = lot.w, d = lot.d;
    const Y = 0.125;                                     // the lot pad the park stands on
    function add(g, mat, x, y, z, o) {
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      if (o && o.rx != null) m.rotation.x = o.rx;
      if (o && o.ry != null) m.rotation.y = o.ry;
      m.castShadow = !!(o && o.cast); m.receiveShadow = true; root.add(m);
      return m;
    }
    const flat = (W, D, tile) => { const g = new THREE.PlaneGeometry(W, D); uvMetres(g, W / tile, D / tile); return g; };
    const STONE = 0xb9b2a3, EDGE = 0x8f8a80;
    // LAWN inside a stone edging kerb (whatever the district's lot pad is)
    const lw = w - 1.6, ld = d - 1.6;
    // THE GROUND IS PAINTED, NOT STACKED. city/cityground.js lays the lawn,
    // the decomposed-granite paths, the paved plaza and rim, mulch rings at
    // the trunks and bald turf at the benches straight into the lot surface
    // from this same layout (lw/ld, PW, plazaR, the tree list below). The
    // three tinted overlay planes that used to sit here are only drawn when
    // that system is missing.
    const PAINTED = !!(CBZ.cityGround && lot.grid);    // only the grid's pads carry the splat
    lot.groundTrees = [];
    if (!PAINTED) add(flat(lw, ld, 3.2), parkMat(0x9fc07e, "grass", { off: 1 }), cx, Y + 0.012, cz, { rx: -Math.PI / 2 });
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(lw + 0.3, 0.1, 0.15), parkMat(EDGE), cx, Y + 0.05, cz + s * (ld / 2 + 0.075));
      add(new THREE.BoxGeometry(0.15, 0.1, ld), parkMat(EDGE), cx + s * (lw / 2 + 0.075), Y + 0.05, cz);
    }
    // PATHS: gravel with steel edging strips, meeting on a paved plaza
    const PW = 2.2, GRAVEL = 0xdac7a0;          // tan decomposed granite
    if (!PAINTED) {
      add(flat(lw, PW, 2), parkMat(GRAVEL, "concrete", { off: 2 }), cx, Y + 0.018, cz, { rx: -Math.PI / 2 });
      add(flat(PW, ld, 2), parkMat(GRAVEL, "concrete", { off: 2 }), cx, Y + 0.018, cz, { rx: -Math.PI / 2 });
    }
    const edgeM = parkMat(0x3a3834);
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(lw, 0.03, 0.035), edgeM, cx, Y + 0.02, cz + s * PW / 2);
      add(new THREE.BoxGeometry(0.035, 0.03, ld), edgeM, cx + s * PW / 2, Y + 0.02, cz);
    }
    const plazaR = Math.min(w, d) * 0.17;
    const plazaG = new THREE.CircleGeometry(plazaR, 28);
    uvMetres(plazaG, plazaR * 2 / 1.2, plazaR * 2 / 1.2);
    if (!PAINTED) add(plazaG, parkMat(0xcfc8b8, "concrete", { off: 3 }), cx, Y + 0.022, cz, { rx: -Math.PI / 2 });
    const ringG = new THREE.RingGeometry(plazaR - 0.02, plazaR + 0.18, 28);
    add(ringG, parkMat(EDGE, null, { off: 4 }), cx, Y + 0.024, cz, { rx: -Math.PI / 2 });

    // the FOUNTAIN: coped stone basin, dark water, two-tier bowl, a column of
    // water from the top and a thin curtain falling off the bowl's lip
    const stoneM = parkMat(STONE, "concrete");
    const BR = 1.9, BH = 0.5;
    const outer = new THREE.CylinderGeometry(BR, BR + 0.05, BH, 32, 1, true); uvMetres(outer, 2 * Math.PI * BR / 1.5, BH / 1.5);
    add(outer, stoneM, cx, Y + BH / 2, cz, { cast: true });
    const inner = new THREE.CylinderGeometry(BR - 0.26, BR - 0.26, BH, 32, 1, true); uvMetres(inner, 2 * Math.PI * BR / 1.5, BH / 1.5);
    add(inner, parkMat(0x9d978a, "concrete"), cx, Y + BH / 2, cz).material.side = THREE.BackSide;
    const cope = new THREE.RingGeometry(BR - 0.3, BR + 0.08, 32); uvMetres(cope, 2, 2);
    add(cope, stoneM, cx, Y + BH + 0.005, cz, { rx: -Math.PI / 2 });
    add(new THREE.CircleGeometry(BR - 0.26, 28), parkMat(0x3b4644), cx, Y + 0.08, cz, { rx: -Math.PI / 2 });   // basin floor
    const water = add(new THREE.CircleGeometry(BR - 0.26, 28), parkWaterMat(), cx, Y + BH - 0.09, cz, { rx: -Math.PI / 2 });
    water.renderOrder = 1;
    add(new THREE.CylinderGeometry(0.2, 0.28, 0.95, 12), stoneM, cx, Y + 0.475, cz, { cast: true });
    const bowlY = Y + 0.95;
    add(new THREE.CylinderGeometry(0.78, 0.26, 0.24, 20), stoneM, cx, bowlY + 0.12, cz, { cast: true });
    add(new THREE.CylinderGeometry(0.12, 0.16, 0.45, 10), stoneM, cx, bowlY + 0.46, cz);
    add(new THREE.CylinderGeometry(0.34, 0.12, 0.12, 14), stoneM, cx, bowlY + 0.72, cz);
    const bowlWater = add(new THREE.CircleGeometry(0.72, 20), parkWaterMat(), cx, bowlY + 0.225, cz, { rx: -Math.PI / 2 });
    bowlWater.renderOrder = 1;
    const col = add(new THREE.CylinderGeometry(0.035, 0.05, 0.42, 8, 1, true), parkFallMat(), cx, bowlY + 0.98, cz);
    col.renderOrder = 2;
    const curtainH = bowlY + 0.2 - (Y + BH - 0.09);
    const curtain = add(new THREE.CylinderGeometry(0.8, 0.86, curtainH, 24, 1, true), parkFallMat(), cx, (Y + BH - 0.09) + curtainH / 2, cz);
    curtain.renderOrder = 2;
    CBZ.colliders.push({ minX: cx - BR, maxX: cx + BR, minZ: cz - BR, maxZ: cz + BR, ref: null, noCam: true, noBreach: true, y0: Y, y1: Y + BH + 0.05 });

    // BENCHES facing the fountain, set just off each path arm (kerb kit bench)
    const KK = CBZ.kerbKit ? (function () { try { return CBZ.kerbKit(); } catch (e) { return null; } })() : null;
    const VCM = CBZ.streetHW && CBZ.streetHW.hardwareMaterial ? CBZ.streetHW.hardwareMaterial(false) : null;
    const bo = Math.min(w, d) * 0.23;
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      // beside the path (1.9 m off its centre line), on the lawn, facing the fountain
      const bx = cx + sx * bo + (sx === 0 ? 2.0 : 0);
      const bz = cz + sz * bo + (sz === 0 ? 2.0 : 0);
      const face = Math.atan2(-sx, -sz);                 // +z of the bench toward the fountain
      if (KK && KK.bench && VCM) {
        for (const p of KK.bench.parts) add(p.geo, VCM, bx, Y + 0.012, bz, { ry: face, cast: true });
        const seatReg = CBZ.propRegisterSeat || CBZ.roomSeatAnchor;
        if (seatReg) {
          const tx = Math.cos(face), tz = -Math.sin(face);
          for (const l of [-0.6, 0, 0.6]) seatReg(bx + tx * l, Y + 0.012, bz + tz * l, face, "bench", lot, { cushion: 0.46, floorBelow: 0 });
        }
      }
    }
    // RAILING at the lot edge: 0.75 m steel pickets on two rails, gaps at the
    // path mouths, one merged vertex-coloured mesh per park
    if (CBZ.kerbBake && VCM) {
      try {
        const B = CBZ.kerbBake(), IRON = 0x24272a;
        const fx = w / 2 - 0.35, fz = d / 2 - 0.35, open = 2.6, H = 0.8;
        const runs = [];
        for (const s of [-1, 1]) {
          runs.push([-fx, s * fz, -open / 2, s * fz], [open / 2, s * fz, fx, s * fz]);
          runs.push([s * fx, -fz, s * fx, -open / 2], [s * fx, open / 2, s * fx, fz]);
        }
        for (const r of runs) {
          const x0 = r[0], z0 = r[1], x1 = r[2], z1 = r[3];
          const len = Math.hypot(x1 - x0, z1 - z0), ax = (x1 - x0) / len, az = (z1 - z0) / len;
          const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, ry = Math.atan2(ax, az);
          B.box(0.035, 0.035, len, IRON, mx, 0.16, mz, 0, ry, 0);
          B.box(0.045, 0.035, len, IRON, mx, H - 0.04, mz, 0, ry, 0);
          const n = Math.floor(len / 0.14);
          for (let k = 0; k <= n; k++) {
            const t = k / n, px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t;
            B.box(0.016, H - 0.02, 0.016, IRON, px, (H - 0.02) / 2, pz);
          }
          for (const t of [0, 1]) B.box(0.06, H + 0.08, 0.06, IRON, x0 + (x1 - x0) * t, (H + 0.08) / 2, z0 + (z1 - z0) * t);
          const cxr = cx + mx, czr = cz + mz, hx = Math.abs(ax) * len / 2 + 0.05, hz = Math.abs(az) * len / 2 + 0.05;
          const rc = { minX: cxr - hx, maxX: cxr + hx, minZ: czr - hz, maxZ: czr + hz, ref: null, noCam: true, noBreach: true, y0: Y, y1: Y + H }; if (CBZ.standing) CBZ.standing.mark(rc, { mat: "mesh", t: 0.2, h: H }); CBZ.colliders.push(rc);
        }
        const rail = new THREE.Mesh(B.geo(), VCM);
        rail.position.set(cx, Y, cz); rail.castShadow = true; rail.receiveShadow = true; root.add(rail);
      } catch (e) { /* a railing is never worth a failed park */ }
    }

    // TREES in the lawn quadrants, clear of the paths and the fountain. (3 rng draws a tree: what is built after counts on it)
    const VK = CBZ.vegetationKit;
    const REG = !!(CBZ.CONFIG && CBZ.CONFIG.TREES_V2 !== false && CBZ.treeRegisterTree);
    if (REG && makePark._regRoot !== root && CBZ.treeAuditResetSite) {
      CBZ.treeAuditResetSite("park"); makePark._regRoot = root;   // reset once per world build
    }
    let vi = 0;
    const feet = [], afar = [];
    // (the two north quadrants hold the playground and the pavilion,
    // city/park_kit.js: their trees stand out in the quadrants' far corners)
    for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const tf = (qz < 0 && CBZ.parkFacilities) ? 0.42 : 0.28;
      const x = cx + qx * w * tf + (rng() - 0.5) * 2.0;
      const z = cz + qz * d * tf + (rng() - 0.5) * 2.0;
      lot.groundTrees.push({ x, z });                    // the painted mulch ring (city/cityground.js)
      const grown = rng(), hv = CBZ.hash01 ? CBZ.hash01(x, z, 9103) : 0.5, conifer = (vi++ % 2 === 0);
      if (!VK || !VK.planted) continue;
      const PT = VK.planted(conifer ? "fir" : "big"), sc = (conifer ? 1.05 : 0.82) + grown * 0.22, hex = PT.hex[vi % 2], ry = hv * 6.28, y = Y - 0.04;
      const put = function (g, m, h) { const o = add(g, m, x, h, z, { cast: true, ry: ry }); o.scale.setScalar(sc); o.updateMatrix(); return o; };
      const t = put(PT.wood, VK.material("wood", PT.bark), y), lf = VK.leaves(PT.crown, hex), c = put(lf.geometry, lf.material, y + PT.seat * sc);
      if (VK.depthMaterial) c.customDepthMaterial = VK.depthMaterial("foliage");
      const y0 = y + PT.seat * sc, y1 = y0 + PT.h * sc, r = PT.r * sc, b = PT.bole * 1.5 * sc;
      afar.push({ x: x, y: Y, z: z, h: y0 - Y, top: y1 - Y, r: r, bole: PT.bole * sc, conifer: conifer, hex: hex, ry: ry });
      const tc = { minX: x - b, maxX: x + b, minZ: z - b, maxZ: z + b, ref: t, noCam: true, noBreach: true }; if (CBZ.standing) CBZ.standing.mark(tc, CBZ.standing.trunk(PT.bole * sc, (PT.seat + PT.h) * sc)); CBZ.colliders.push(tc);
      if (REG) CBZ.treeRegisterTree("park", Y, [x - b, Y - 0.09, z - b, x + b, y0 + 0.3, z + b, x - r, y0, z - r, x + r, y1, z + r]);
      feet.push(x, Y, z, r * 1.15, 0);                  // (the mulch ring is painted into the lot splat)
    }
    if (CBZ.treeFoot) CBZ.treeFoot.add(root, feet, { name: "park", fogScale: 0.10 });
    /* the four from afar, for the way back into town (world/far_stand.js). What says that the park stands is a pebble in the
       bed of its first tree: an instanced mesh, which no batch pass folds into another mesh */
    if (CBZ.farStand && CBZ.farStand.wanted() && afar.length) {
      const key = "park@" + Math.round(cx) + "," + Math.round(cz), here = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.03), parkMat(0x5a5048), 1);
      here.setMatrixAt(0, new THREE.Matrix4()); here.position.set(afar[0].x, Y + 0.01, afar[0].z); here.name = "park-stands"; root.add(here);
      CBZ.farStand.trees(key, root, afar); CBZ.farStand.real(key, here);
    }
    // THE PARK'S BUILDINGS: a pavilion, public toilets, a playground
    // (city/park_kit.js; no rng: everything above drew what it always drew)
    if (CBZ.parkFacilities) { try { CBZ.parkFacilities(root, lot, { cx: cx, cz: cz, Y: Y, w: w, d: d }); } catch (e) { console.error("[park facilities]", e); } }
  }

  // (the flavour-word shelf grab that stood here is gone: every shop's
  //  shelves are city/storegoods.js's real goods, and taking one is the one
  //  shop ledger every store keeps, city/shopfloor.js CBZ.shopFloor.till)
})();
