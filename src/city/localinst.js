/* ============================================================
   city/localinst.js — LOCAL_INSTANCING: collapse repeated STATIC props into
   per-tile InstancedMesh pools (round-3 teardown lever #1).

   The census (tools/perf-ab/census.mjs) found ~9,366 repeated static prop
   meshes — tiny trim/fixtures/glows — that core/batch.js leaves as individual
   draw calls (it skips emissive/transparent/textured/referenced meshes, which
   is most of these). Each is its own draw call; together they are the bulk of
   the ~99%-static draw-call bottleneck this pass targets.

   WHY IT'S SAFE (the trap prior rounds hit — ITER3 interior-LOD +428%):
     • runs AFTER CBZ.batchStaticUnder(root) so it only sees what batch LEFT
       (no double-processing of already-merged/removed deco);
     • candidate filter mirrors batch's exclusions — skips anything referenced
       by a collider/LOS/platform, anything carrying userData (interactive/
       mover/door), array materials, and whole dynamic/mover subtrees;
     • buckets PER TILE (112u, same as batch V2) so each pool has tight bounds
       and core/farcull can reject distant pools — draw distance still works;
     • DEMOLITION-SAFE: every instance is mapped to its owning top group (the
       direct child of the root, exactly what demolition.js passes to
       batchHideGroup). We wrap batchHideGroup/batchShowGroup so a collapsing
       building ZERO-SCALES its instanced trim too — no floating props (the
       demolition-check float invariant guards this);
     • DETERMINISTIC: pure traversal of the already-deterministic built world,
       no rng, identical on every client → MP-safe;
     • REVERSIBLE: flag off → inert (never runs); on → originals are only
       hidden (visible=false), never disposed, so state is fully restorable.

   Flag: CBZ.CONFIG.LOCAL_INSTANCING (default off). URL: ?cfg_LOCAL_INSTANCING=1
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  // Default ON since 2026-08-03: pixel-parity pass on stadium aerial+ground
  // (artifacts/visual-comparisons/localinst-parity2, OFF-vs-OFF control in
  // localinst-control pinned the only deltas to boot noise) plus the ROUND 3b
  // A/B (−30% draw calls, two seeds, demo-inst-safety green). Revert: =false.
  if (CBZ.CONFIG && CBZ.CONFIG.LOCAL_INSTANCING == null) CBZ.CONFIG.LOCAL_INSTANCING = true;

  // Cell size + min pool size are tunable for A/B (bigger cells collapse more
  // in-view props per pool at the cost of coarser frustum granularity).
  // Defaults chosen by A/B (tools/perf-ab/inst-*.json): 672u cells collapse the
  // in-view props ~1:many (calm 90210 draw calls 5,441 → 3,826, −30%); the finer
  // 112u cell was a wash because in-view props scatter thinly across many tiles.
  function TILE_SIZE() { const v = CBZ.CONFIG && +CBZ.CONFIG.LOCAL_INST_TILE; return v > 0 ? v : 672; }
  function MIN_POOL() { const v = CBZ.CONFIG && +CBZ.CONFIG.LOCAL_INST_MIN; return v > 0 ? v : 4; }

  // topGroup(object) -> [{ im, idx, mat4 }] so demolition can zero this
  // building's instanced trim. WeakMap: entries vanish with the group.
  const topGroupInstances = new WeakMap();
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

  // Wrap the demolition hide/show contract ONCE so instanced trim follows the
  // building it belongs to. Idempotent (copy the *Wrapped marker forward, per
  // the explosion-wrapper doctrine) — safe if batch.js loads before/after us.
  function wrapDemolition() {
    const oh = CBZ.batchHideGroup, os = CBZ.batchShowGroup;
    if (oh && !oh._localInstWrapped) {
      const wrapped = function (top) {
        const n = oh.apply(this, arguments);
        const arr = topGroupInstances.get(top);
        if (arr) for (let i = 0; i < arr.length; i++) {
          const e = arr[i]; if (e._hidden) continue;
          e.im.setMatrixAt(e.idx, ZERO); e.im.instanceMatrix.needsUpdate = true; e._hidden = true;
        }
        return n;
      };
      wrapped._localInstWrapped = true;
      CBZ.batchHideGroup = wrapped;
    }
    if (os && !os._localInstWrapped) {
      const wrapped = function (top) {
        const n = os.apply(this, arguments);
        const arr = topGroupInstances.get(top);
        if (arr) for (let i = 0; i < arr.length; i++) {
          const e = arr[i]; if (!e._hidden) continue;
          e.im.setMatrixAt(e.idx, e.mat4); e.im.instanceMatrix.needsUpdate = true; e._hidden = false;
        }
        return n;
      };
      wrapped._localInstWrapped = true;
      CBZ.batchShowGroup = wrapped;
    }
  }
  wrapDemolition();

  /* WHAT THIS PASS POOLS, as a rule another pass can ask BEFORE this one runs
     (CBZ.localInstRule). core/batch.js's follow-up merge runs first and used
     to write a geometry out once per mesh that shared it; it now leaves a
     heavy run of one geometry to this pass, and it asks with the SAME test
     and the SAME key this pass uses, so "will be pooled" cannot drift from
     "is pooled". The reference sets (LOS, colliders, platforms) are not part
     of the rule: they are the asker's to check, as they are this pass's. */
  function poolable(m) {
    if (!m.isMesh || m.isInstancedMesh) return false;
    if (m.userData && (m.userData._localInst || m.userData.adBoard || m.userData.dynamic)) return false;
    if (m.name === "batch-inert" || m.name === "batch-wall") return false;
    const mat = m.material;
    if (!mat || Array.isArray(mat) || mat._ad) return false;       // never freeze ad-board faces
    if (m.userData && Object.keys(m.userData).length > 0) return false; // interactive/mover/door
    const g = m.geometry;
    return !!(g && g.attributes && g.attributes.position);
  }
  /* A HEAVY RUN IS POOLED A BUILDING AT A TIME (`tight`). The 672 m tile is
     right for what this pass was made for, trim of a few dozen triangles:
     one draw for a district's worth, and the pool's box is the district.
     A run the merge leaves here is the opposite, thousands of triangles an
     instance (a vault's cash: 648 a brick, a hundred bricks): pooled by
     that tile, three banks 280 m apart were one pool of 191,000 triangles
     drawn whenever any corner of its box was in view. Those meshes are
     named by the asker (rule.tight) and keyed by core/batch.js's own 112 m
     tile, so the pool's box is its building's and it is culled as one. */
  const TIGHT_TILE = 112;
  const tight = new WeakSet();
  // one pool: a tile, a geometry, a material (m.matrixWorld must be fresh)
  function poolKey(m) {
    const e = m.matrixWorld.elements, tg = tight.has(m);
    const T = tg ? TIGHT_TILE : TILE_SIZE(); const tx = Math.floor(e[12] / T), tz = Math.floor(e[14] / T);
    return (tg ? "t" : "") + tx + "," + tz + "|" + (m.geometry.uuid || m.geometry.id) + "|" + (m.material.uuid || m.material.id);
  }
  CBZ.localInstRule = {
    on: function () { return !!(CBZ.CONFIG && CBZ.CONFIG.LOCAL_INSTANCING); },
    min: MIN_POOL, poolable: poolable, key: poolKey, tight: tight,
  };

  /* `late` = { tops: [Object3D], only: Set<Object3D> }: content built under a
     root this pass has ALREADY run on (a phone's deferred interior, core/
     batch.js THE FAR INTERIOR, which hands the same record to the merge
     first). Only the tops' subtrees are walked and only the objects in
     `only` are candidates; their pools join the root's pool container. */
  // (it may stop between two of the root's own parts, and between two pools: config.js CBZ.steps)
  CBZ.instanceStaticUnder = CBZ.steps(function* (root, late) {
    if (!CBZ.CONFIG || !CBZ.CONFIG.LOCAL_INSTANCING) return null;
    if (!root) return null;
    if (!root.userData) root.userData = {};
    if (late) { if (!root.userData._localInstanced || !late.tops || !late.only) return null; }
    else {
      if (root.userData._localInstanced) return null;
      root.userData._localInstanced = true;
    }
    const only = late ? late.only : null;
    wrapDemolition();   // batch.js may have defined the hooks after our module loaded

    // reference sets — never touch a mesh some system reads (LOS raycasts,
    // collider/platform refs); identical policy to core/batch.js consider().
    const losSet = root._streamRefs || new Set(CBZ.losBlockers || []);
    const refSet = new Set(), isRef = CBZ.colliderRefHas || null;                      // (whose box: physics.js)
    if (!isRef) for (const c of (CBZ.colliders || [])) if (c && c.ref) refSet.add(c.ref);
    if (!root._streamRefs) for (const p of (CBZ.platforms || [])) if (p && p.ref) refSet.add(p.ref);

    function topGroupOf(m) {
      let o = m, prev = m;
      while (o && o.parent && o.parent !== root) { prev = o; o = o.parent; }
      return (o && o.parent === root) ? o : prev;   // direct child of root == demolition's b.group
    }
    function isCandidate(m) {
      if (only && !only.has(m)) return false;
      if (!poolable(m)) return false;
      return !(losSet.has(m) || refSet.has(m) || (isRef && isRef(m)));                      // referenced — keep identity
    }

    const buckets = new Map();   // key -> { geo, mat, proto, items:[{mesh,mat4,top}], box }
    function collect(m) {
      m.updateWorldMatrix(true, false);
      const key = poolKey(m);
      let b = buckets.get(key);
      if (!b) { b = { geo: m.geometry, mat: m.material, proto: m, items: [], box: new THREE.Box3() }; buckets.set(key, b); }
      b.items.push({ mesh: m, mat4: m.matrixWorld.clone(), top: topGroupOf(m) });
      // grow a WORLD-space box over this pool's members (its bounding-sphere source
      // for the manual frustum cull below — the InstancedMesh built-in cull uses
      // the prototype geometry's origin sphere and can't see the tile spread).
      b.box.expandByObject(m);
    }
    function walk(o) {
      if (o.userData && (o.userData.dynamic || o.userData.mover)) return;  // whole live subtree — skip
      if (o.isGroup && (isRef ? isRef(o) : refSet.has(o))) return;  // keep knockables attached
      if (o.isMesh) { if (isCandidate(o)) collect(o); return; }
      const kids = o.children ? o.children.slice() : [];
      for (let i = 0; i < kids.length; i++) walk(kids[i]);
    }
    const tired = CBZ.pacer();
    for (const c of (late ? late.tops : root.children.slice())) { walk(c); if (tired()) { yield; tired(true); } }

    // All pools live under ONE container child of the root. core/farcull sweeps
    // root.children and would fight our per-pool visibility if the pools were
    // direct children; instead it sees the (map-spanning, always-visible-in-city)
    // container as a single node and leaves the per-pool cull to us. (It
    // measured the container by its pools' prototypes at the world origin
    // until it measured a pool by its instances, and so hid every pool a
    // fog's length from the origin: most of downtown on a phone's Fast tier.)
    // (a direct child, found among them: getObjectByName walks the whole city
    // depth-first before it reaches the last child of the root)
    /* A LATE CALL'S POOLS GET A CONTAINER OF THEIR OWN. core/farcull.js
       measures a container once, by its pools' instances, and keeps that
       box: pools added to the boot container afterwards, outside the box,
       would be hidden with it whenever the player stood far from the BOOT
       pools, however near the new ones. A fresh container is measured as
       what it is. Made only when there is a pool to put in it. */
    let poolRoot = null;
    if (!late) {
      for (let i = root.children.length - 1; i >= 0 && !poolRoot; i--) if (root.children[i].name === "local-inst-pools") poolRoot = root.children[i];
      if (!poolRoot) { poolRoot = new THREE.Group(); poolRoot.name = "local-inst-pools"; root.add(poolRoot); }
    }
    const pools = CBZ.__localInstPools = CBZ.__localInstPools || [];

    let poolCount = 0, collapsed = 0;
    const _c = new THREE.Vector3(), _s = new THREE.Vector3();
    for (const b of buckets.values()) {
      if (tired()) { yield; tired(true); }
      if (b.items.length < MIN_POOL()) continue;
      const im = new THREE.InstancedMesh(b.geo, b.mat, b.items.length);
      im.name = "local-inst";
      im.userData._localInst = true;
      im.castShadow = b.proto.castShadow;
      im.receiveShadow = b.proto.receiveShadow;
      im.matrixAutoUpdate = false;
      // The built-in InstancedMesh frustum cull uses the prototype geometry's
      // ORIGIN-centred sphere, not the tile spread → wrong. Disable it and cull
      // each pool ourselves (onAlways sweep below) against its real world sphere.
      im.frustumCulled = false;
      for (let i = 0; i < b.items.length; i++) {
        const it = b.items[i];
        im.setMatrixAt(i, it.mat4);
        let arr = topGroupInstances.get(it.top);
        if (!arr) { arr = []; topGroupInstances.set(it.top, arr); }
        arr.push({ im: im, idx: i, mat4: it.mat4, _hidden: false });
        it.mesh.visible = false;                 // hide original (reversible; not disposed)
        it.mesh.userData = it.mesh.userData || {};
        it.mesh.userData._instHidden = true;
        // Move hidden leaf into one invisible sibling bin so projectObject,
        // shadowMap.render, and updateMatrixWorld skip thousands of dead
        // children per building in a single `if (!bin.visible)` check.
        const par = it.mesh.parent;
        if (par && !it.mesh.children.length) {
          let bin = par._cbzHiddenBin;
          if (!bin) {
            bin = new THREE.Group();
            bin.name = "cbz-hidden-bin";
            bin.visible = false;
            bin.matrixAutoUpdate = false;
            bin.matrixWorld.copy(par.matrixWorld);
            par._cbzHiddenBin = bin;
            par.add(bin);
          }
          bin.add(it.mesh);
        }
        collapsed++;
      }
      im.instanceMatrix.needsUpdate = true;
      im.updateMatrix();
      // world-space bounding sphere + tight AABB for manual frustum & occlusion cull
      b.box.getCenter(_c); b.box.getSize(_s);
      pools.push({ im: im, cx: _c.x, cy: _c.y, cz: _c.z, r: _s.length() * 0.5 + 1, fogged: fogPlain(b.mat),
        minX: b.box.min.x, minY: b.box.min.y, minZ: b.box.min.z,
        maxX: b.box.max.x, maxY: b.box.max.y, maxZ: b.box.max.z });
      if (!poolRoot) { poolRoot = new THREE.Group(); poolRoot.name = "local-inst-pools-late"; root.add(poolRoot); }
      poolRoot.add(im);
      poolCount++;
    }

    armPoolCull();

    CBZ.localInstStats = { pools: poolCount, collapsed: collapsed, buckets: buckets.size };
    return CBZ.localInstStats;
  });

  /* Per-frame frustum cull for the pools — replicates the exact per-object
     culling the original individual props got (which is why disabling it
     regressed draw calls: all-directions pools vs a view-cone of props).
     ARMED FROM MODULE SCOPE. It was registered inside instanceStaticUnder,
     and a closure keeps its whole creating context: the boot city's losSet
     and refSet (every LOS blocker and collider ref of the boot world, ~48k
     meshes on the phone profile) and its buckets stayed alive for the
     session, so every one of those meshes outlived its removal from the
     world (a freed stream job, a demolished or carved wall, a far shell's
     unbuilt pieces: city/buildings.js). Measured: 8,250 of 8,250 removed
     wall meshes still alive after a GC, held by exactly these two Sets. */
  /* PAST THE FOG, THE SAME RULE (core/viewscope.js's fog half): a pool
     wholly past core/sight.js's `reach` from the eye can only paint fog
     colour, so it is not drawn either. Only a pool whose material takes the
     scene fog plainly qualifies (a fog-free glow, a blended or fog-scaled
     surface is seen past it), and only while the fog is the linear one
     sight.js measures. */
  function fogPlain(m) {
    if (!m || Array.isArray(m) || m.fog === false || m.isShaderMaterial || m.isRawShaderMaterial) return false;
    if (m.blending !== undefined && m.blending !== THREE.NormalBlending && m.blending !== THREE.NoBlending) return false;
    return !(m.userData && m.userData._cbzFogScaled);
  }
  function armPoolCull() {
    if (CBZ.__localInstCull) return;
    CBZ.__localInstCull = true;
    const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere();
    // Run at 999.4 — after camera finalize (50-52) AND software occlusion build (94.6)
    CBZ.onAlways(999.4, function () {
      if (CBZ.game && CBZ.game.mode !== "city") return;
      const list = CBZ.__localInstPools;
      if (!list || !list.length || !CBZ.camera) return;
      const cam = CBZ.camera;
      cam.updateMatrixWorld();
      _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      _fr.setFromProjectionMatrix(_pm);
      const cp = cam.position;
      const SG = CBZ.sight ? CBZ.sight() : null;
      const maxD = (SG && SG.airborne) ? 520 : Math.max(450, (SG && SG.detail) || 550);
      // past the fog's reach (fogPlain above): only while the fog is the
      // linear one sight.js measures
      const fog = CBZ.scene && CBZ.scene.fog;
      const reach = fog && fog.isFog && SG && SG.reach > 0 ? SG.reach : Infinity;
      const occOn = !!(CBZ.viewOcclusionValid && CBZ.viewOcclusionValid());
      const shFrame = !!(occOn && CBZ.viewOcclusionShadowFrame && CBZ.viewOcclusionShadowFrame());
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        // (its district was freed: core/citystream.js letGo. Every pool ever made stood here)
        if (p.im.userData._cbzFreed) { list[i--] = list[list.length - 1]; list.pop(); continue; }
        const dx = p.cx - cp.x, dy = p.cy - cp.y, dz = p.cz - cp.z;
        const lim = maxD + p.r;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > lim * lim) {
          if (p.im.visible) p.im.visible = false;
          continue;
        }
        _sp.center.set(p.cx, p.cy, p.cz); _sp.radius = p.r;
        if (!_fr.intersectsSphere(_sp)) {
          if (p.im.visible) p.im.visible = false;
          continue;
        }
        // past the fog's reach: nothing of the group can be seen (plain-fog materials only)
        if (p.fogged && reach < Infinity && Math.hypot(p.cx - SG.x, p.cz - SG.z) - p.r > reach) {
          if (p.im.visible) p.im.visible = false;
          continue;
        }
        if (occOn && !(shFrame && p.im.castShadow && d2 < 240 * 240) &&
            CBZ.isBoxOccluded(p.minX, p.minY, p.minZ, p.maxX, p.maxY, p.maxZ, 1.0)) {
          if (p.im.visible) p.im.visible = false;
          continue;
        }
        if (!p.im.visible) p.im.visible = true;
      }
    });
  }

  // Test hook: for a top group, how many of its mapped instances are still LIVE
  // (non-zero-scaled). After CBZ.batchHideGroup(group) this must be 0 — the exact
  // demolition-safety invariant (tools/perf-ab/demo-inst-safety.mjs), immune to
  // the footprint-box inflation that a geometric check suffers.
  // a building's own instances [{ im, idx, mat4, _hidden }] (city/collapse.js: a struck building draws them, and lets each go with its piece)
  CBZ.localInstOf = function (top) { return topGroupInstances.get(top) || null; };
  CBZ.localInstGroupLive = function (top) {
    const arr = topGroupInstances.get(top);
    if (!arr) return { mapped: 0, live: 0 };
    let live = 0;
    for (let i = 0; i < arr.length; i++) if (!arr[i]._hidden) live++;
    return { mapped: arr.length, live: live };
  };
})();
