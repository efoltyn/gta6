/* ============================================================
   core/instcull.js — InstancedMesh pools get REAL frustum culling.

   THE WASTE (measured 2026-09-28, tools/speed.mjs --shadows, seed 90210,
   tier 2, real GPU): every sun-map refresh drew 15-19 M vertices, and
   10-14 M of them were InstancedMesh pools (Redhollow canopies and crowns,
   backcountry forest chunks, scatter rocks, arena seats) lying ENTIRELY
   outside the 220 m shadow box. The main view and the CCTV feed paid the
   same way for pools behind the camera. They are drawn because r128 tests
   an InstancedMesh by its prototype geometry's sphere (one tree at the
   origin), which is wrong for a pool, so r128 itself builds every
   InstancedMesh with `frustumCulled = false` and draws it from anywhere.

   THE FIX. An InstancedMesh now reports frustumCulled = true whenever its
   instances can be bounded from instanceMatrix alone, and the frustum test it
   then meets (every camera: the view, the sun's shadow camera, mirrors, CCTV)
   uses the UNION of its instances' bounds: each instance's transformed
   prototype-sphere centre, padded by the prototype radius times that
   instance's largest axis scale. That box contains every vertex any instance
   can emit, so a pool whose box misses the frustum cannot put a single
   fragment or shadow texel on screen: skipping it is exact, not a LOD.

   WHEN A POOL IS LEFT ALONE (drawn exactly as before, whatever its owner set):
     - its instanceMatrix is not StaticDrawUsage (actors, traffic, FX, sky);
     - its instanceMatrix has not been uploaded to the GPU yet;
     - it has an onBeforeRender hook;
     - its material (or its customDepthMaterial) is a Shader/RawShaderMaterial,
       has a displacementMap, or has an onBeforeCompile that WRITES vertex
       positions (transformed =, gl_Position =, or replaces <begin_vertex>):
       those shaders can move vertices anywhere, instanceMatrix does not say.
       (Read-only uses like core/gfx.js's world-position varyings are fine.)
     - its geometry has morph targets.
   The owner's own frustumCulled value is kept and is what the property reads
   for any such pool, so nothing that sets or reads it changes meaning.

   Why an accessor and not a registry: every InstancedMesh ever built gets the
   behaviour through its prototype, with no scene walk, no list to keep in
   sync, and nothing for builders to remember. This file loads straight after
   three.r187.js so no pool is constructed before the accessor exists.

   Bounds are cached per pool and re-measured only when its instanceMatrix
   version, count or geometry changes. Pools that rewrite every frame
   (instanced crowds, traffic) are re-measured once per frame: O(count).
============================================================ */
(function () {
  "use strict";
  const THREE = window.THREE;
  if (!THREE || !THREE.InstancedMesh || !THREE.Frustum) return;
  const IMP = THREE.InstancedMesh.prototype;
  if (Object.getOwnPropertyDescriptor(IMP, "frustumCulled")) return;

  const ctl = { on: true, tested: 0, culled: 0, measured: 0 };
  const DEFAULT_OBC = THREE.Material.prototype.onBeforeCompile;
  const NOOP_OBR = THREE.Object3D.prototype.onBeforeRender;
  const MOVES = /(transformed|mvPosition|gl_Position)\s*(\.[xyzw]+)?\s*[-+*\/]?=(?!=)|<begin_vertex>/;

  const matOk = new WeakMap();
  function materialPredictable(m) {
    if (!m) return true;
    let v = matOk.get(m);
    if (v !== undefined && v.obc === m.onBeforeCompile) return v.ok;
    let ok = !(m.isShaderMaterial || m.isRawShaderMaterial || m.displacementMap);
    // A material that DECLARES its vertex edits stay inside each instance's
    // prototype bounds (world/treelod.js: a dither band that only collapses
    // an instance, an impostor quad whose geometry sphere holds every corner
    // it can emit) is as predictable as a stock one.
    if (ok && m.userData && m.userData.cbzInstanceBounded) { matOk.set(m, { obc: m.onBeforeCompile, ok: true }); return true; }
    if (ok && m.onBeforeCompile !== DEFAULT_OBC) {
      let src = "";
      try { src = String(m.onBeforeCompile); } catch (e) { src = "gl_Position="; }
      ok = !MOVES.test(src);
    }
    matOk.set(m, { obc: m.onBeforeCompile, ok: ok });
    return ok;
  }
  function predictable(o) {
    const g = o.geometry;
    if (!g || !o.instanceMatrix) return false;
    // (the packer's own plain forms, core/drawpack.js: they get their places while a picture is asked for. What the pool itself
    // holds is one place of nobody, never on the card, until another camera drew the scene: from then on it was measured, was
    // empty, and was not even asked for. Every lamp post past seventeen metres was gone from the main picture, 24 Dec 2026)
    if (o.userData.packPlain) return false;
    // SCENERY ONLY: pools whose owner declared them static (r128's default
    // StaticDrawUsage). Actor, traffic, FX and camera-following pools are
    // DynamicDrawUsage; they are few, move every frame, and one of them at the
    // Gang City spawn (40 instances, rewritten after build) was measured
    // drawing where its array said it wasn't. They keep stock behaviour.
    if (o.instanceMatrix.usage !== THREE.StaticDrawUsage) return false;
    // A pool that places its instances in onBeforeRender only gets that call
    // when it is drawn: culled once, it would never move back into view.
    if (o.onBeforeRender !== NOOP_OBR) return false;
    const ma = g.morphAttributes;
    if (ma && ma.position && ma.position.length) return false;
    const m = o.material;
    if (Array.isArray(m)) { for (let i = 0; i < m.length; i++) if (!materialPredictable(m[i])) return false; }
    else if (!materialPredictable(m)) return false;
    if (o.customDepthMaterial !== undefined && !materialPredictable(o.customDepthMaterial)) return false;
    return true;
  }

  Object.defineProperty(IMP, "frustumCulled", {
    configurable: true,
    get: function () { return this._cbzFrustumCulled || (ctl.on && predictable(this)); },
    set: function (v) { this._cbzFrustumCulled = v; },
  });

  // THE GPU'S COPY IS THE TRUTH, NOT THE ARRAY. three uploads instanceMatrix
  // at the pool's first draw with whatever the array holds at that moment, and
  // after that only when `version` moves. Builders legally write matrices
  // after construction without flagging needsUpdate (the first upload takes
  // them anyway), so bounds measured before that upload can be stale with an
  // unchanged version: that is exactly how a 40-instance pool at the Gang City
  // spawn got culled out of half the screen. So a pool is never culled until
  // its instanceMatrix has been uploaded (r128 calls onUploadCallback right
  // after the first bufferData), and its bounds are re-measured at that point.
  // r128 assigns onUploadCallback per attribute in the constructor, so the hook
  // is an accessor: whatever callback is assigned still runs, after the mark.
  // It sits on BufferAttribute because r128's instanceMatrix is a plain
  // BufferAttribute (InstancedBufferAttribute came later).
  function uploaded() { this._cbzUploaded = true; if (this._cbzWas) CBZ.held.asItWas(this); const f = this._cbzUploadCb; if (f) return f.apply(this, arguments); }
  Object.defineProperty(THREE.BufferAttribute.prototype, "onUploadCallback", {
    configurable: true,
    get: function () { return uploaded; },
    set: function (f) { this._cbzUploadCb = f; },
  });

  // True prototype vertex sphere (ignoring world-space cell spheres builders
  // stamped onto g.boundingSphere for legacy r128 culling — multiplying a
  // 1.5 km world sphere by every instance matrix blew cells up to 6 km wide
  // and defeated both main-view and shadow-map frustum culling).
  const _protoSpheres = new WeakMap();
  function protoSphereOf(o) {
    const g = o.geometry;
    const m = o.material;
    // Shader-billboarded impostors (world/treelod.js) expand in the vertex
    // shader to fit g.boundingSphere; honour their declared sphere.
    if (m && !Array.isArray(m) && m.userData && m.userData.cbzInstanceBounded === true) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      return g.boundingSphere;
    }
    const pos = g && g.attributes && g.attributes.position;
    if (!pos || !pos.count) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      return g.boundingSphere;
    }
    let ps = _protoSpheres.get(pos);
    if (ps) return ps;
    let mnx = Infinity, mny = Infinity, mnz = Infinity, mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
    for (let i = 0, n = pos.count; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (x < mnx) mnx = x; if (x > mxx) mxx = x;
      if (y < mny) mny = y; if (y > mxy) mxy = y;
      if (z < mnz) mnz = z; if (z > mxz) mxz = z;
    }
    const cx = (mnx + mxx) * 0.5, cy = (mny + mxy) * 0.5, cz = (mnz + mxz) * 0.5;
    let r2 = 0;
    for (let i = 0, n = pos.count; i < n; i++) {
      const dx = pos.getX(i) - cx, dy = pos.getY(i) - cy, dz = pos.getZ(i) - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) r2 = d2;
    }
    ps = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.sqrt(r2));
    _protoSpheres.set(pos, ps);
    return ps;
  }

  // Local-space union box of a pool's instances, cached per matrix version.
  const cache = new WeakMap();
  function localBounds(o) {
    const im = o.instanceMatrix, n = o.count | 0, g = o.geometry;
    let b = cache.get(o);
    if (b && b.a === im && b.v === im.version && b.n === n && b.g === g && b.u === !!im._cbzUploaded) return b;
    if (!b) { b = { a: null, v: -1, n: -1, g: null, box: new THREE.Box3() }; cache.set(o, b); }
    b.a = im; b.u = !!im._cbzUploaded; b.v = im.version; b.n = n; b.g = g;
    ctl.measured++;
    const gs = protoSphereOf(o);
    const cx = gs.center.x, cy = gs.center.y, cz = gs.center.z, gr = gs.radius;
    const a = im.array;
    let mnx = Infinity, mny = Infinity, mnz = Infinity, mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
    for (let i = 0; i < n; i++) {
      const q = i * 16;
      const e0 = a[q], e1 = a[q + 1], e2 = a[q + 2], e4 = a[q + 4], e5 = a[q + 5], e6 = a[q + 6], e8 = a[q + 8], e9 = a[q + 9], e10 = a[q + 10];
      const x = e0 * cx + e4 * cy + e8 * cz + a[q + 12];
      const y = e1 * cx + e5 * cy + e9 * cz + a[q + 13];
      const z = e2 * cx + e6 * cy + e10 * cz + a[q + 14];
      const r = gr * Math.sqrt(Math.max(e0 * e0 + e1 * e1 + e2 * e2, e4 * e4 + e5 * e5 + e6 * e6, e8 * e8 + e9 * e9 + e10 * e10));
      if (x - r < mnx) mnx = x - r; if (x + r > mxx) mxx = x + r;
      if (y - r < mny) mny = y - r; if (y + r > mxy) mxy = y + r;
      if (z - r < mnz) mnz = z - r; if (z + r > mxz) mxz = z + r;
    }
    // NaN anywhere (a degenerate matrix) leaves the box unusable: draw it.
    if (n > 0 && mnx <= mxx && mny <= mxy && mnz <= mxz) { b.box.min.set(mnx, mny, mnz); b.box.max.set(mxx, mxy, mxz); b.all = false; }
    else { b.box.makeEmpty(); b.all = n > 0; }
    return b;
  }

  const _box = new THREE.Box3();
  const _sph = new THREE.Sphere();
  const baseIntersects = THREE.Frustum.prototype.intersectsObject;
  // r128's test for a pool or a skinned body: its GEOMETRY's sphere, placed
  // by matrixWorld. three r187 tests an object.boundingSphere it computes
  // ONCE (every instance / every skinned vertex, on the CPU) and never again,
  // so a pool whose instances move or a body that changes pose would cull on
  // stale bounds, and the first sight of every body pays the skinning.
  // A static builder may supply a whole cell on the pool. Prefer that
  // explicit extent even in the dynamic/shader fallback. A bare
  // object.boundingSphere can be stale after a moving pool is rewritten.
  function ownerSphere(object) {
    if (object._cbzCellSphere) return object._cbzCellSphere;
    const g = object.geometry;
    if (g.boundingSphere === null) g.computeBoundingSphere();
    return g.boundingSphere;
  }
  function geoSphere(f, object) {
    const g = object.geometry;
    if (!g) return true;
    return f.intersectsSphere(_sph.copy(ownerSphere(object)).applyMatrix4(object.matrixWorld));
  }
  /* A DRAW DISTANCE FOR DETAIL POOLS. A pool whose owner set
     userData.drawDist (metres) is not drawn once the main camera is farther
     than that from it. Owners set it only where the detail is small enough
     to vanish into a phone screen first (city/buildings.js facade trim,
     systems/pushables.js loose furniture, on a phone or tablet): measured at
     the Gang City rooftop spawn on the phone profile, office chairs inside
     towers were 0.63 M of the frame's 7 M triangles and window trim 0.76 M,
     none of it larger than a few pixels. The main camera's distance is used
     for every pass (a shadow or mirror camera has no business drawing a pool
     the view itself would drop). */
  const _cp = new THREE.Vector3();
  function tooFar(object, f) {
    let dd = object.userData && object.userData.drawDist;
    if (!(dd > 0)) return false;
    if (CBZ.drawEnd) dd = CBZ.drawEnd(object);
    const C = window.CBZ && window.CBZ.camera;
    if (!C) return false;
    _cp.setFromMatrixPosition(C.matrixWorld);
    if (f === 1) return _box.distanceToPoint(_cp) > dd;
    const g = object.geometry;
    if (!g) return false;
    _sph.copy(ownerSphere(object)).applyMatrix4(object.matrixWorld);
    return _sph.distanceToPoint(_cp) > dd;
  }
  THREE.Frustum.prototype.intersectsObject = function (object) {
    if (object.isSkinnedMesh) return geoSphere(this, object);
    if (!object.isInstancedMesh) return baseIntersects.call(this, object);
    if (!ctl.on || !predictable(object)) return tooFar(object, 0) ? false : geoSphere(this, object);
    // not on the GPU yet: draw it (that first draw uploads the real matrices)
    if (!object.instanceMatrix._cbzUploaded) return true;
    ctl.tested++;
    const b = localBounds(object);
    if (b.all) return true;
    if (b.box.isEmpty()) { ctl.culled++; return false; }
    _box.copy(b.box).applyMatrix4(object.matrixWorld);
    if (tooFar(object, 1)) { ctl.culled++; return false; }
    if (this.intersectsBox(_box)) return true;
    ctl.culled++;
    return false;
  };

  // Audit / A-B handle for tools (tools/speed.mjs --shadows flips `on`).
  ctl.materialOk = materialPredictable;      // (core/drawpack.js asks the same of a material before it divides a pool)
  THREE.InstancedMesh.cbzCull = ctl;
})();
