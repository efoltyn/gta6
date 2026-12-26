/* ============================================================
   core/viewscope.js — HIDE WHOLE BUILDINGS THE CAMERA CANNOT SEE, EXACTLY.

   MEASURED 2026-09-05 (Gang City, Balanced, headed Chrome on the owner's Mac,
   CPU sampling profiler + per-updater timers): the frame was CPU-bound at
   ~67 ms, and ~14 ms of it was three.js's OWN walk before a single draw —
   with the player indoors and 22 draw calls on screen. r128 frustum-tests
   every MESH one by one (projectObject → Frustum.intersectsObject, a sphere
   transform each) and never a GROUP, so a building whose 3,700 interior meshes
   are all behind the camera still costs 3,700 sphere tests in the main pass,
   3,700 more in the shadow pass, and a matrix recompose check each. A census
   at street level: 373 static arena groups inside the cull radius, 261 of them
   entirely outside the view frustum, holding 17,600 of the ~30,000 visible
   nodes. Hiding a group makes projectObject, the shadow walk and
   core/matrixskip.js skip its whole subtree in one comparison.

   EXACT, NOT APPROXIMATE. A group is hidden for THIS frame's render only when
   its measured sphere (padded) misses the camera frustum AND, on a frame the
   sun shadow map is refreshed, also misses the sun's shadow frustum — which is
   precisely the pair of tests r128 was about to apply to every mesh inside it.
   Nothing that would have drawn or cast is dropped, so the picture is byte-
   identical; only the walk is shorter. The shadow frustum is built the way
   WebGLShadowMap builds it (LightShadow.updateMatrices from the light's world
   matrix), one frame ahead of the renderer doing the same.

   ONE FRAME AT A TIME. Everything hidden here is shown again at the head of the
   next frame (first updater AND first always runner, so a paused game restores
   too) before any simulation code can read `.visible`. farcull.js's distance
   hides are a different owner and are left alone (we skip anything already
   hidden); a group that moves is an actor and is blacklisted, exactly like
   farcull does.

   LIGHTS HIDE WITH THEIR SUBTREE, AND THAT IS FINE. A hidden group takes its
   lights out of the frame, but core/lightpin.js pins the shader light COUNT
   at render time (dummies top the budget up), so no program is re-keyed.
   Every group this pass hides is flagged `_cbzScopeHidden` so lightpin can
   rank lights exactly as if this pass had not run (the look the light
   budget always had), then keep only the ones still drawn. (A 2026-09-28
   rule that never hid a lit subtree made MORE far lamps real shader lights:
   Gouraud-lit terrain triangles hundreds of metres wide paled the aerial
   horizon. It is gone here; the pin covers what it was for. `b.lit` is
   still measured: city/cctv.js keeps lit subtrees in its feed.)

   CBZ.subtreeSphere(o) is the ONE 3-D subtree measurement (moved here from
   city/cctv.js, which now calls it): a cached world-space sphere per top-level
   arena child, instanced pools measured over their instances, world-spanning
   things marked dyn and never scoped.

   PAST THE FOG, THE SAME RULE (2026-10-14). A subtree whose nearest point
   lies past core/sight.js's `reach` (the farthest range at which any pixel of
   the frame is still short of full fog: the fog's end over the cosine of the
   lens corner, plus the raised eye's haze margin) can only paint fog.color,
   so it is hidden for the frame too, exactly like a group behind the camera.
   That includes ACTORS: a parked airliner with its crew, a herd, a convoy
   (userData.dynamic, never touched by core/farcull.js's distance hides) were
   drawn mesh by mesh as pure fog colour (measured at the downtown spawn on
   the desktop tier: 367 meshes and 117k triangles past the fog, most of them
   moving things). Exact, so only subtrees whose every material takes the
   scene fog and blends normally qualify (an emissive light, a fog-scaled
   street or HLOD, an additive glow, a shader of its own are seen past the
   fog and keep the subtree drawn), and only while the scene fog is the
   linear THREE.Fog core/sight.js measures. A moving subtree's sphere rides
   its root (offset + radius measured, re-measured every few seconds).

   Audit: CBZ.viewScopeAudit(). Revert: ?cfg_VIEW_SCOPE=0 (the fog half
   alone: ?cfg_VIEW_FOG_SCOPE=0).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.VIEW_SCOPE == null) CBZ.CONFIG.VIEW_SCOPE = true;

  const MAX_R = 400;   // a footprint wider than this (terrain, sea, road web) is never scoped
  const PAD = 12;      // metres of slack on every sphere: shader displacement, late matrices

  // ---- the measurement ----------------------------------------------------
  // o._cbzView = { x,y,z,r, px,pz, iv, dyn }, and of a mover _cbzFog, _cbzSafe (below). On the thing itself: the pass asks two
  // thousand of them in every picture, and three look-ups in a table for each were most of it (tools/three/build.mjs has the fields)
  const _box = new THREE.Box3();
  const _v = new THREE.Vector3();
  // Streaming attaches interiors after their shells. An old box must not
  // reject the new contents, even in the fog check that precedes the frustum.
  function cachedView(o) {
    const b = o._cbzView;
    if (!b || b.dyn) return b;
    if (o.children.length !== b.kids || (b.iv != null && (o.instanceMatrix.version !== b.iv || o.count !== b.count))) {
      o._cbzView = undefined;
      return undefined;
    }
    const p = o.position, q = o.quaternion, s = o.scale;
    if (p.x !== b.px || p.y !== b.py || p.z !== b.pz ||
        q.x !== b.qx || q.y !== b.qy || q.z !== b.qz || q.w !== b.qw ||
        s.x !== b.sx || s.y !== b.sy || s.z !== b.sz) b.dyn = true;
    return b;
  }
  // Metro preallocates its children. A tile can gain its entire mesh after
  // measurement with no change in the parent child count. Only the individual
  // tiles have usable bounds. This also covers CCTV measuring the parent first.
  function streamedMetro(o) { return o.isGroup && o.userData?.terrain && o.userData.metro; }
  CBZ.subtreeSphereMeasured = function (o) { return cachedView(o) !== undefined; };
  CBZ.subtreeSphere = function (o) {
    let b = cachedView(o);
    if (b) return b;
    b = { x: 0, y: 0, z: 0, r: 0, px: o.position.x, py: o.position.y, pz: o.position.z, iv: null, dyn: false, loose: false, lit: false,
      kids: o.children.length, count: o.count, qx: o.quaternion.x, qy: o.quaternion.y, qz: o.quaternion.z, qw: o.quaternion.w,
      sx: o.scale.x, sy: o.scale.y, sz: o.scale.z,
      hasBox: false, minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
    try {
      if (streamedMetro(o) || (o.userData && o.userData.dynamic) || o.name === "cbz-hidden-bin") b.dyn = true;
      else if (o.isInstancedMesh) {
        // r128's Box3.expandByObject uses geometry.boundingBox * matrixWorld
        // and NEVER looks at instance matrices, so a pool measured that way
        // reads as one prototype sitting at the pool origin. Scan the instances.
        const a = o.instanceMatrix && o.instanceMatrix.array, n = o.count | 0;
        if (!a || !n) b.dyn = true;
        else {
          let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9, mnz = 1e9, mxz = -1e9, maxS = 0;
          for (let i = 0; i < n; i++) {
            const q = i * 16, x = a[q + 12], y = a[q + 13], z = a[q + 14];
            if (x < mnx) mnx = x; if (x > mxx) mxx = x;
            if (y < mny) mny = y; if (y > mxy) mxy = y;
            if (z < mnz) mnz = z; if (z > mxz) mxz = z;
            // columns 0..2 are the SCALED basis vectors — their lengths are
            // the instance's per-axis scale.
            const sx = Math.hypot(a[q], a[q + 1], a[q + 2]);
            const sy = Math.hypot(a[q + 4], a[q + 5], a[q + 6]);
            const sz = Math.hypot(a[q + 8], a[q + 9], a[q + 10]);
            if (sx > maxS) maxS = sx; if (sy > maxS) maxS = sy; if (sz > maxS) maxS = sz;
          }
          // computeBoundingBox does NOT write boundingSphere, so a pool that
          // hand-published a sector sphere keeps it (and keeps frustum-culling).
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox;
          // Translations locate the prototype origin, often the foot of a
          // tree. Bound its most distant corner, including any centre offset.
          if (!bb || bb.isEmpty()) { b.dyn = true; return o._cbzView = b; }
          const protoR = Math.hypot(Math.max(-bb.min.x, bb.max.x), Math.max(-bb.min.y, bb.max.y), Math.max(-bb.min.z, bb.max.z));
          const proto = Math.max(0.5, protoR * (maxS > 0 ? maxS : 1));
          o.updateWorldMatrix(true, false);
          _v.set((mnx + mxx) / 2, (mny + mxy) / 2, (mnz + mxz) / 2).applyMatrix4(o.matrixWorld);
          b.x = _v.x; b.y = _v.y; b.z = _v.z;
          b.r = (Math.hypot(mxx - mnx, mxy - mny, mxz - mnz) * 0.5 + proto) * o.matrixWorld.getMaxScaleOnAxis();
          _box.min.set(mnx - proto, mny - proto, mnz - proto);
          _box.max.set(mxx + proto, mxy + proto, mxz + proto);
          _box.applyMatrix4(o.matrixWorld);
          b.minX = _box.min.x; b.minY = _box.min.y; b.minZ = _box.min.z;
          b.maxX = _box.max.x; b.maxY = _box.max.y; b.maxZ = _box.max.z;
          b.hasBox = true;
          b.iv = o.instanceMatrix.version;
        }
      }
      else if (o.isMesh && o.geometry) {
        if (o.children.length) o.traverse(function (x) { if (x.isLight) b.lit = true; });
        if (o.frustumCulled === false) b.loose = true;
        // O(1): batch.js/buildings.js already computed these spheres.
        // Ensure freshly-spawned meshes added to arena.root (like cash bags or
        // dropped props) have their current matrixWorld before caching bounds —
        // otherwise identity matrixWorld caches them permanently at (0, 0, 0)!
        o.updateMatrixWorld(true);
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const s = o.geometry.boundingSphere;
        if (!s) b.dyn = true;
        else {
          _v.copy(s.center).applyMatrix4(o.matrixWorld);
          b.x = _v.x; b.y = _v.y; b.z = _v.z;
          b.r = s.radius * Math.max(Math.abs(o.scale.x), Math.abs(o.scale.y), Math.abs(o.scale.z), 1);
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox;
          if (bb && isFinite(bb.min.x) && isFinite(bb.max.x)) {
            _box.copy(bb).applyMatrix4(o.matrixWorld);
            b.minX = _box.min.x; b.minY = _box.min.y; b.minZ = _box.min.z;
            b.maxX = _box.max.x; b.maxY = _box.max.y; b.maxZ = _box.max.z;
            b.hasBox = true;
          }
        }
      }
      else {
        _box.setFromObject(o);           // the expensive case: a subtree walk
        // EXACT MEANS: only what r128 would have frustum-rejected anyway may
        // be skipped. A mesh with frustumCulled=false is drawn wherever it is
        // (the sea, the far thickets, an airfield's lights), and an instanced
        // pool inside a group is measured by Box3 from its PROTOTYPE at the
        // pool origin, not its instances — its true footprint is unknown here.
        // Either one inside this subtree makes the group unscopeable for the
        // main camera. `loose` is separate from `dyn` because the CCTV feed
        // (city/cctv.js) accepts that approximation for its 256 px monitor.
        const walkSub = function (x) {
          if (x !== o && x.name === "cbz-hidden-bin") return;
          if (x.isMesh && (x.frustumCulled === false || x.isInstancedMesh)) b.loose = true;
          if (x.isLight) b.lit = true;
          const ch = x.children;
          for (let i = 0; i < ch.length; i++) walkSub(ch[i]);
        };
        walkSub(o);
        if (isFinite(_box.min.x) && isFinite(_box.max.x)) {
          _box.getCenter(_v);
          b.x = _v.x; b.y = _v.y; b.z = _v.z;
          b.r = Math.hypot(_box.max.x - _box.min.x,
                           _box.max.y - _box.min.y,
                           _box.max.z - _box.min.z) * 0.5;
          b.minX = _box.min.x; b.minY = _box.min.y; b.minZ = _box.min.z;
          b.maxX = _box.max.x; b.maxY = _box.max.y; b.maxZ = _box.max.z;
          b.hasBox = true;
        } else b.dyn = true;
      }
      // world-spanning things (terrain tiles, the sea, the road web, the
      // whole-world dressing pools) can never be dropped wholesale and their
      // measured sphere is the least trustworthy — stop testing them forever.
      if (b.r > MAX_R) b.dyn = true;
    } catch (e) { b.dyn = true; }
    o._cbzView = b;
    return b;
  };

  // ---- past the fog: can this subtree only ever paint fog colour? ---------
  /* WHERE it is: a static group uses the frustum half's own cached sphere
     (no second subtree walk); a mover (userData.dynamic, or a group seen to
     move) has a sphere of its own that rides o.position (a hidden node's
     matrixWorld is not kept up to date, core/matrixskip.js), re-measured
     every few seconds since its parts move (a crew, a rotor).
     WHETHER it may go: checked once, lazily, only for a subtree that is past
     the reach, and again if its child count changes. */
  // _cbzFog: mover -> { ox, oy, oz, r, ok, at }      _cbzSafe: subtree -> { safe, kids }
  const FOG_REMEASURE_MS = 4000;
  function isIdentity(m) { const e = m.elements; return e[0] === 1 && e[5] === 1 && e[10] === 1 && e[15] === 1 && !e[1] && !e[2] && !e[4] && !e[6] && !e[8] && !e[9] && !e[12] && !e[13] && !e[14]; }
  function fogSafeMat(m) {
    if (!m) return true;
    if (m.fog === false || m.isShaderMaterial || m.isRawShaderMaterial) return false;
    if (m.blending !== undefined && m.blending !== THREE.NormalBlending && m.blending !== THREE.NoBlending) return false;
    const u = m.userData;
    return !(u && u._cbzFogScaled);
  }
  function fogSafeTree(o) {
    let safe = true;
    const walk = function (x) {
      if (!safe) return;
      if (x !== o && x.name === "cbz-hidden-bin") return;
      if (x.isSprite) { if (!fogSafeMat(x.material)) { safe = false; return; } }
      else if (x.isMesh || x.isPoints || x.isLine) {
        if (x.isInstancedMesh) { safe = false; return; }          // footprint is its instances, not its box
        const mats = Array.isArray(x.material) ? x.material : [x.material];
        for (let i = 0; i < mats.length; i++) if (!fogSafeMat(mats[i])) { safe = false; return; }
      }
      const ch = x.children;
      for (let i = 0; i < ch.length; i++) walk(ch[i]);
    };
    walk(o);
    return safe;
  }
  function moverSphere(o, now) {
    const f = { ox: 0, oy: 0, oz: 0, r: 0, ok: false, at: now };
    try {
      o.updateWorldMatrix(true, true);
      _box.setFromObject(o);
      if (isFinite(_box.min.x) && isFinite(_box.max.x)) {
        _box.getCenter(_v);
        // root-space (the city root is the identity, checked by the pass); a
        // mover turns, so its centre's offset is folded into the radius
        const ox = _v.x - o.position.x, oy = _v.y - o.position.y, oz = _v.z - o.position.z;
        f.r = Math.hypot(_box.max.x - _box.min.x, _box.max.y - _box.min.y, _box.max.z - _box.min.z) * 0.5 + PAD + Math.hypot(ox, oy, oz) + 20;
        f.ok = true;
      }
    } catch (e) { f.ok = false; }
    o._cbzFog = f;
    return f;
  }

  // ---- TIER-3 2-LEVEL HI-Z SOFTWARE OCCLUSION PYRAMID (256x144 -> 64x36 -> 16x9) ----
  // Rasterizes up to 64 closest intact solid building shells + large solid
  // highway overpass decks / concrete walls (conservatively inset inside real
  // walls) into a 256x144 linear-1/w depth buffer with 64x36 mid & 16x9 top min-1/w
  // Hi-Z pyramid. Built at onAlways(94.6) right after camera finalize so
  // pedinstance (96), street_hardware (999.3), localinst (999.4), carinstances
  // (999.5) and viewscope (999.9) all query the exact same frame-fresh pyramid.
  if (CBZ.CONFIG.VIEW_OCCLUSION == null) CBZ.CONFIG.VIEW_OCCLUSION = true;
  // (it was 128 x 72: at a hundred metres a pixel of it is a metre and a half, and every house lost three of them on each side.
  // A tenth of a millisecond more, a third less behind the houses left over)
  const OCC_W = 256, OCC_H = 144, OCC_CW = 64, OCC_CH = 36, OCC_TW = 16, OCC_TH = 9;
  const occZ = new Float32Array(OCC_W * OCC_H);
  const occCoarse = new Float32Array(OCC_CW * OCC_CH);
  const occTop = new Float32Array(OCC_TW * OCC_TH);
  const occVP = new Float32Array(16);
  let occValid = false, occCamX = 0, occCamY = 0, occCamZ = 0, occShadowFrame = false;
  /* THE DEPTHS ARE OF ONE LENS. Whoever asks before this frame's are drawn (the updaters do) or after somebody has turned the
     camera since asks a picture that is no longer the one he will be seen in: what reached over its edge was called hidden for
     the part one saw, and that part's other half came into view on the turn, missing for a frame. Turning alone changes nothing
     behind a wall, so then all of the thing must have lain in that picture; and the houses' boxes are drawn 1.15 m inside
     their walls, which is what the eye may have gone aside meanwhile, and no more. */
  let occNow = false, occQx = 0, occQy = 0, occQz = 0, occQw = 1, occStep = 0;
  function sameLens() {
    const c = CBZ.camera; if (!occNow || !c) return false;
    const p = c.position, q = c.quaternion;
    return p.x === occCamX && p.y === occCamY && p.z === occCamZ && q.x === occQx && q.y === occQy && q.z === occQz && q.w === occQw;
  }
  // may an answer from the older picture stand (its things whole in it)?
  function nearLens() {
    const c = CBZ.camera; if (!c || occStep > 0.9) return false;
    const p = c.position, a = p.x - occCamX, b = p.y - occCamY, d = p.z - occCamZ;
    return a * a + b * b + d * d < 0.81;
  }
  const _occPool = [];
  for (let i = 0; i < 64; i++) _occPool.push({ b: null, score: 0, by: 0 });
  const _inX = new Float32Array(8), _inY = new Float32Array(8), _inW = new Float32Array(8);
  const _clX = new Float32Array(8), _clY = new Float32Array(8), _clW = new Float32Array(8);
  const _prX = new Float32Array(8), _prY = new Float32Array(8), _prIW = new Float32Array(8);
  const OCC_NEAR = 0.55;
  const OCC_MAX_BLDS = 64;

  function occRasterTri(x0, y0, z0, x1, y1, z1, x2, y2, z2) {
    let area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (area > -1.2 && area < 1.2) return;
    if (area < 0) {
      let t = x1; x1 = x2; x2 = t;
      t = y1; y1 = y2; y2 = t;
      t = z1; z1 = z2; z2 = t;
      area = -area;
    }
    let mnX = x0 < x1 ? x0 : x1; if (x2 < mnX) mnX = x2;
    let mxX = x0 > x1 ? x0 : x1; if (x2 > mxX) mxX = x2;
    let mnY = y0 < y1 ? y0 : y1; if (y2 < mnY) mnY = y2;
    let mxY = y0 > y1 ? y0 : y1; if (y2 > mxY) mxY = y2;
    const ix0 = mnX > 0 ? Math.floor(mnX) : 0;
    const ix1 = mxX < OCC_W ? (Math.ceil(mxX) - 1) : (OCC_W - 1);
    const iy0 = mnY > 0 ? Math.floor(mnY) : 0;
    const iy1 = mxY < OCC_H ? (Math.ceil(mxY) - 1) : (OCC_H - 1);
    if (ix0 > ix1 || iy0 > iy1) return;

    const dx0 = x1 - x0, dy0 = y1 - y0;
    const dx1 = x2 - x1, dy1 = y2 - y1;
    const dx2 = x0 - x2, dy2 = y0 - y2;
    // Inner 0.55 px shrink on all 3 edges: pixel only writes if its entire 1x1
    // square lies strictly inside the inset solid building face.
    const m0 = 0.55 * (Math.abs(dx0) + Math.abs(dy0));
    const m1 = 0.55 * (Math.abs(dx1) + Math.abs(dy1));
    const m2 = 0.55 * (Math.abs(dx2) + Math.abs(dy2));
    const dE0x = -dy0, dE0y = dx0;
    const dE1x = -dy1, dE1y = dx1;
    const dE2x = -dy2, dE2y = dx2;
    const invA = 1.0 / area;
    const dZx = (dE1x * z0 + dE2x * z1 + dE0x * z2) * invA;
    const dZy = (dE1y * z0 + dE2y * z1 + dE0y * z2) * invA;
    // Subtract half-pixel gradient so written 1/w is <= farthest corner of pixel.
    const zSafe = 0.55 * (Math.abs(dZx) + Math.abs(dZy));

    const sx = ix0 + 0.5, sy = iy0 + 0.5;
    let e0r = dx0 * (sy - y0) - dy0 * (sx - x0);
    let e1r = dx1 * (sy - y1) - dy1 * (sx - x1);
    let e2r = dx2 * (sy - y2) - dy2 * (sx - x2);
    let zr = (e1r * z0 + e2r * z1 + e0r * z2) * invA - zSafe;

    for (let iy = iy0; iy <= iy1; iy++) {
      let e0 = e0r, e1 = e1r, e2 = e2r, z = zr;
      let idx = iy * OCC_W + ix0;
      for (let ix = ix0; ix <= ix1; ix++, idx++) {
        if (e0 >= m0 && e1 >= m1 && e2 >= m2) {
          if (z > occZ[idx]) occZ[idx] = z;
        }
        e0 += dE0x; e1 += dE1x; e2 += dE2x; z += dZx;
      }
      e0r += dE0y; e1r += dE1y; e2r += dE2y; zr += dZy;
    }
  }

  function occRasterQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
    const m = occVP;
    _inX[0] = m[0] * ax + m[4] * ay + m[8] * az + m[12];
    _inY[0] = m[1] * ax + m[5] * ay + m[9] * az + m[13];
    _inW[0] = m[3] * ax + m[7] * ay + m[11] * az + m[15];
    _inX[1] = m[0] * bx + m[4] * by + m[8] * bz + m[12];
    _inY[1] = m[1] * bx + m[5] * by + m[9] * bz + m[13];
    _inW[1] = m[3] * bx + m[7] * by + m[11] * bz + m[15];
    _inX[2] = m[0] * cx + m[4] * cy + m[8] * cz + m[12];
    _inY[2] = m[1] * cx + m[5] * cy + m[9] * cz + m[13];
    _inW[2] = m[3] * cx + m[7] * cy + m[11] * cz + m[15];
    _inX[3] = m[0] * dx + m[4] * dy + m[8] * dz + m[12];
    _inY[3] = m[1] * dx + m[5] * dy + m[9] * dz + m[13];
    _inW[3] = m[3] * dx + m[7] * dy + m[11] * dz + m[15];

    if (_inW[0] < OCC_NEAR && _inW[1] < OCC_NEAR && _inW[2] < OCC_NEAR && _inW[3] < OCC_NEAR) return;
    // Clip against cw >= OCC_NEAR
    let nv = 0;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3;
      const wi = _inW[i], wj = _inW[j];
      const inI = wi >= OCC_NEAR, inJ = wj >= OCC_NEAR;
      if (inI) {
        _clX[nv] = _inX[i]; _clY[nv] = _inY[i]; _clW[nv] = wi; nv++;
      }
      if (inI !== inJ) {
        const t = (OCC_NEAR - wi) / (wj - wi);
        _clX[nv] = _inX[i] + (_inX[j] - _inX[i]) * t;
        _clY[nv] = _inY[i] + (_inY[j] - _inY[i]) * t;
        _clW[nv] = OCC_NEAR;
        nv++;
      }
    }
    if (nv < 3) return;
    let mnX = 1e9, mxX = -1e9, mnY = 1e9, mxY = -1e9;
    for (let i = 0; i < nv; i++) {
      const iw = 1.0 / _clW[i];
      const sx = (_clX[i] * iw * 0.5 + 0.5) * OCC_W;
      const sy = (_clY[i] * iw * 0.5 + 0.5) * OCC_H;
      _prX[i] = sx; _prY[i] = sy; _prIW[i] = iw;
      if (sx < mnX) mnX = sx; if (sx > mxX) mxX = sx;
      if (sy < mnY) mnY = sy; if (sy > mxY) mxY = sy;
    }
    if (mxX <= 0 || mnX >= OCC_W || mxY <= 0 || mnY >= OCC_H) return;
    for (let k = 1; k < nv - 1; k++) {
      occRasterTri(_prX[0], _prY[0], _prIW[0], _prX[k], _prY[k], _prIW[k], _prX[k + 1], _prY[k + 1], _prIW[k + 1]);
    }
  }

  function buildOcclusion() {
    occValid = false; OC.on = false;
    if (CBZ.CONFIG.VIEW_SCOPE === false || CBZ.CONFIG.VIEW_OCCLUSION === false || CBZ.loopHold) return;
    if (!CBZ.CONFIG || CBZ.CONFIG.RENDER_FRAMES === false) return;
    const g = CBZ.game;
    if (!g || g.mode !== "city") return;
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    const shells = root && root.userData && root.userData.shells;
    const cam = CBZ.camera;
    if (!root || !root.visible || !shells || !shells.length || !cam || !cam.isPerspectiveCamera) return;
    cam.updateWorldMatrix(true, false);
    const cp = cam.position;
    occStep = Math.hypot(cp.x - occCamX, cp.y - occCamY, cp.z - occCamZ);
    occCamX = cp.x; occCamY = cp.y; occCamZ = cp.z;
    { const q = cam.quaternion; occQx = q.x; occQy = q.y; occQz = q.z; occQw = q.w; }
    const _arena = CBZ.city.arena;
    const _gY = typeof _arena.groundHeightAt === "function" ? Math.max(0, +_arena.groundHeightAt(cp.x, cp.z) || 0) : 0;
    const _agl = cp.y - _gY;
    // Above 75 m AGL (high-altitude flight) buildings rarely occlude the skyline;
    // skip rasterization completely so aerial frames pay 0.00 ms.
    if (_agl > 75) return;
    const t0 = performance.now();
    _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    occVP.set(_m.elements); occNow = true;
    const R = CBZ.renderer, sun = CBZ.sun;
    occShadowFrame = !!(R && R.shadowMap && R.shadowMap.enabled && sun && sun.castShadow && sun.shadow &&
      (R.shadowMap.needsUpdate || R.shadowMap.autoUpdate));
    // Forward XZ direction for fast behind-camera pre-reject of occluders
    const ce = cam.matrixWorld.elements;
    const fx = -ce[8], fy = -ce[9], fz = -ce[10];
    // Collect any breached buildings so carved/holed walls never occlude
    const breaches = CBZ.cityBreaches;
    const hasBreaches = !!(breaches && breaches.length);

    let nCand = 0, minScore = -1, minIdx = -1;
    const maxDist = 260, maxDist2 = maxDist * maxDist;
    for (let i = 0; i < shells.length; i++) {
      const b = shells[i];
      if (!b || !b.group || !b.group.parent || b.group.visible === false) continue;
      // Never rasterize an invisible building (e.g. inside a hidden stream-job) as an occluder
      let anc = b.group.parent, ancVis = true, dep = 0;
      while (anc && anc !== root && dep++ < 8) { if (anc.visible === false) { ancVis = false; break; } anc = anc.parent; }
      if (!ancVis) continue;
      if (b.w < 6 || b.d < 6 || b.h < 6.5) continue;
      if (b.demolished || b.collapsed || b._collapsed || b._holed) continue;
      if (b.doors && b.doors.length && b.doors[0] && b.doors[0].demolished) continue;
      const rot = b.group.rotation, scl = b.group.scale;
      if (rot && (Math.abs(rot.x) > 1e-4 || Math.abs(rot.y) > 1e-4 || Math.abs(rot.z) > 1e-4)) continue;
      if (scl && (Math.abs(scl.x - 1) > 1e-4 || Math.abs(scl.y - 1) > 1e-4 || Math.abs(scl.z - 1) > 1e-4)) continue;
      const hw = b.w * 0.5, hd = b.d * 0.5;
      const dx = b.ox - cp.x, dz = b.oz - cp.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > maxDist2) continue;
      const by = b.group.position ? b.group.position.y : 0;
      // Exclude any building the camera is inside or hugging closely (3 m pad)
      if (Math.abs(dx) < hw + 3.0 && Math.abs(dz) < hd + 3.0 && cp.y < by + b.h + 3.0 && cp.y > by - 2.0) continue;
      // Reject buildings completely behind camera
      const rad = Math.hypot(hw, hd, b.h * 0.5);
      const dy = (by + b.h * 0.5) - cp.y;
      if (dx * fx + dy * fy + dz * fz < -rad) continue;
      if (hasBreaches) {
        let holed = false;
        for (let k = 0; k < breaches.length; k++) {
          const br = breaches[k];
          if (br && Math.abs(br.x - b.ox) < hw + 2 && Math.abs(br.z - b.oz) < hd + 2) { holed = true; break; }
        }
        if (holed) continue;
      }
      // Solid-angle proxy score: big close skyscrapers first
      const score = ((b.w + b.d) * Math.min(b.h, 60)) / (d2 + 40);
      if (nCand < OCC_MAX_BLDS) {
        const slot = _occPool[nCand++];
        slot.b = b; slot.score = score; slot.by = by;
      } else {
        if (minIdx < 0) {
          minScore = _occPool[0].score; minIdx = 0;
          for (let j = 1; j < OCC_MAX_BLDS; j++) if (_occPool[j].score < minScore) { minScore = _occPool[j].score; minIdx = j; }
        }
        if (score > minScore) {
          _occPool[minIdx].b = b; _occPool[minIdx].score = score; _occPool[minIdx].by = by;
          minIdx = -1;
        }
      }
    }
    if (!nCand) return;

    occZ.fill(0);
    for (let i = 0; i < nCand; i++) {
      const rec = _occPool[i], b = rec.b, by = rec.by;
      const inX = Math.min(1.15, b.w * 0.16), inZ = Math.min(1.15, b.d * 0.16);
      const x0 = b.ox - b.w * 0.5 + inX, x1 = b.ox + b.w * 0.5 - inX;
      const z0 = b.oz - b.d * 0.5 + inZ, z1 = b.oz + b.d * 0.5 - inZ;
      if (x1 <= x0 + 1.8 || z1 <= z0 + 1.8) continue;
      // Glazed shopfronts keep ground floor transparent so corner windows never false-cull
      const y0 = by + (b.shopBays ? Math.min(b.FH || 4.0, b.h * 0.42) : 0.45);
      const y1 = by + b.h - Math.min(1.5, b.h * 0.18);
      if (y1 <= y0 + 1.8) continue;
      if (cp.x > x1) occRasterQuad(x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0);
      else if (cp.x < x0) occRasterQuad(x0, y0, z1, x0, y0, z0, x0, y1, z0, x0, y1, z1);
      if (cp.z > z1) occRasterQuad(x1, y0, z1, x0, y0, z1, x0, y1, z1, x1, y1, z1);
      else if (cp.z < z0) occRasterQuad(x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0);
      if (cp.y > y1 && !b.openRoof) occRasterQuad(x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1);
    }
    // Also rasterize large solid elevated platforms (highway overpass decks,
    // parking decks, solid concrete embankments) within 180 m to boost driving occlusion.
    const plats = CBZ.platforms;
    if (plats && plats.length) {
      let nPlat = 0;
      for (let i = 0; i < plats.length && nPlat < 16; i++) {
        const pl = plats[i];
        if (!pl || pl.minX == null || pl.y == null || pl.y < 3.5) continue;
        const pw = pl.maxX - pl.minX, pd = pl.maxZ - pl.minZ;
        if (pw < 10 || pd < 10) continue;
        const pcx = (pl.minX + pl.maxX) * 0.5, pcz = (pl.minZ + pl.maxZ) * 0.5;
        const dxp = pcx - cp.x, dzp = pcz - cp.z;
        if (dxp * dxp + dzp * dzp > 180 * 180) continue;
        if (cp.x >= pl.minX - 2 && cp.x <= pl.maxX + 2 && cp.z >= pl.minZ - 2 && cp.z <= pl.maxZ + 2) continue;
        if (dxp * fx + (pl.y - cp.y) * fy + dzp * fz < -Math.hypot(pw * 0.5, pd * 0.5)) continue;
        const px0 = pl.minX + 1.0, px1 = pl.maxX - 1.0, pz0 = pl.minZ + 1.0, pz1 = pl.maxZ - 1.0;
        if (px1 <= px0 + 4 || pz1 <= pz0 + 4) continue;
        const yBot = pl.y - 1.4, yTop = pl.y - 0.15;
        if (cp.y < yBot) occRasterQuad(px0, yBot, pz1, px1, yBot, pz1, px1, yBot, pz0, px0, yBot, pz0);
        else if (cp.y > yTop + 1.2) occRasterQuad(px0, yTop, pz0, px1, yTop, pz0, px1, yTop, pz1, px0, yTop, pz1);
        nPlat++;
      }
    }

    // Build 2-level Hi-Z min-1/w pyramid: 256x144 -> 64x36 -> 16x9
    let filled = 0;
    for (let cy = 0; cy < OCC_CH; cy++) {
      const fy0 = cy << 2;
      const fy1 = fy0 + 4 < OCC_H ? fy0 + 4 : OCC_H;
      for (let cx = 0; cx < OCC_CW; cx++) {
        const fx0 = cx << 2;
        const fx1 = fx0 + 4 < OCC_W ? fx0 + 4 : OCC_W;
        let mn = 1e9;
        for (let fy = fy0; fy < fy1; fy++) {
          const row = fy * OCC_W;
          for (let fx = fx0; fx < fx1; fx++) {
            const v = occZ[row + fx];
            if (v > 0) filled++;
            if (v < mn) mn = v;
          }
        }
        occCoarse[cy * OCC_CW + cx] = mn < 1e8 ? mn : 0;
      }
    }
    for (let ty = 0; ty < OCC_TH; ty++) {
      const cy0 = ty << 2, cy1 = cy0 + 4 < OCC_CH ? cy0 + 4 : OCC_CH;
      for (let tx = 0; tx < OCC_TW; tx++) {
        const cx0 = tx << 2, cx1 = cx0 + 4 < OCC_CW ? cx0 + 4 : OCC_CW;
        let mn = 1e9;
        for (let cy = cy0; cy < cy1; cy++) {
          const row = cy * OCC_CW;
          for (let cx = cx0; cx < cx1; cx++) {
            const v = occCoarse[row + cx];
            if (v < mn) mn = v;
          }
        }
        occTop[ty * OCC_TW + tx] = mn < 1e8 ? mn : 0;
      }
    }
    occValid = filled > 384; hFrame++;
    { // (for whoever keeps an answer: with which lens it was asked, and whether other houses stand in it now)
      const pe = cam.projectionMatrix.elements; let q = nCand; for (let i = 0; i < nCand; i++) { const b = _occPool[i].b; q = (Math.imul(q, 31) + Math.round(b.ox * 7) * 13 + Math.round(b.oz * 7)) | 0; }
      if (q !== OC.who) { OC.who = q; OC.stamp++; }
      OC.on = occValid && Math.abs(pe[8]) < 1e-6 && Math.abs(pe[9]) < 1e-6; OC.x = cp.x; OC.y = cp.y; OC.z = cp.z; OC.fx = fx; OC.fy = fy; OC.fz = fz; OC.kx = pe[0] * 0.5 * OCC_W; OC.ky = pe[5] * 0.5 * OCC_H; }
    for (let i = nCand; i < _occPool.length; i++) _occPool[i].b = null;      // (a place nobody has now remembers no house)
    A.occOccluders = nCand;
    A.occFillPct = Math.round((filled / (OCC_W * OCC_H)) * 100);
    A.occMs = +(A.occMs * 0.9 + (performance.now() - t0) * 0.1).toFixed(3);
  }

  // (whole: only if all of it is in the picture, for whoever keeps the answer while the lens turns a little)
  /* NO NUMBER IS HANDED OVER IN A CALL HERE, they are laid in Q. A fraction given to a function that is not written out in its
     caller is put in a little object of its own by Chrome's engine: the picks of a turn of the head ask this of thousands of
     pieces, six numbers each, and that alone was a megabyte a frame (24 Dec 2026). Q: 0 to 5 the box, 6 the wider, 7 the depth. */
  const Q = new Float64Array(8);
  function isBoxOccluded(minX, minY, minZ, maxX, maxY, maxZ, pad, whole) {
    Q[0] = minX; Q[1] = minY; Q[2] = minZ; Q[3] = maxX; Q[4] = maxY; Q[5] = maxZ; Q[6] = pad != null ? pad : 1.2; return boxIn(whole === true);
  }
  function boxIn(whole) {
    if (!occValid) return false;
    if (!sameLens()) { if (!nearLens()) return false; whole = true; }
    A.occTests++;
    const p = Q[6], x0 = Q[0] - p, x1 = Q[3] + p, y0 = Q[1] - p, y1 = Q[4] + p, z0 = Q[2] - p, z1 = Q[5] + p;
    if (occCamX >= x0 && occCamX <= x1 && occCamY >= y0 && occCamY <= y1 && occCamZ >= z0 && occCamZ <= z1) return false;

    const m = occVP;
    const m0 = m[0], m1 = m[1], m3 = m[3];
    const m4 = m[4], m5 = m[5], m7 = m[7];
    const m8 = m[8], m9 = m[9], m11 = m[11];
    const m12 = m[12], m13 = m[13], m15 = m[15];
    let minW = 1e9, sMinX = 1e9, sMaxX = -1e9, sMinY = 1e9, sMaxY = -1e9;
    for (let ci = 0; ci < 8; ci++) {
      const vx = (ci & 1) ? x1 : x0;
      const vy = (ci & 2) ? y1 : y0;
      const vz = (ci & 4) ? z1 : z0;
      const cw = m3 * vx + m7 * vy + m11 * vz + m15;
      if (cw <= 0.65) return false;
      const iw = 1.0 / cw;
      const sx = ((m0 * vx + m4 * vy + m8 * vz + m12) * iw * 0.5 + 0.5) * OCC_W;
      const sy = ((m1 * vx + m5 * vy + m9 * vz + m13) * iw * 0.5 + 0.5) * OCC_H;
      if (cw < minW) minW = cw;
      if (sx < sMinX) sMinX = sx; if (sx > sMaxX) sMaxX = sx;
      if (sy < sMinY) sMinY = sy; if (sy > sMaxY) sMaxY = sy;
    }
    if (sMaxX <= 0 || sMinX >= OCC_W || sMaxY <= 0 || sMinY >= OCC_H) return false;
    if (whole === true && (sMinX < 4 || sMaxX > OCC_W - 4 || sMinY < 4 || sMaxY > OCC_H - 4)) return false;
    const px0 = sMinX > 1 ? (Math.floor(sMinX) - 1) : 0;
    const px1 = sMaxX < OCC_W - 2 ? (Math.ceil(sMaxX) + 1) : (OCC_W - 1);
    const py0 = sMinY > 1 ? (Math.floor(sMinY) - 1) : 0;
    const py1 = sMaxY < OCC_H - 2 ? (Math.ceil(sMaxY) + 1) : (OCC_H - 1);
    Q[7] = 1.0 / Math.max(0.2, minW - 1.2);

    return rectHid(px0, px1, py0, py1);
  }
  // are all of these pixels nearer than that (Q[7]) already
  function rectHid(px0, px1, py0, py1) {
    const testInvW = Q[7];
    // Level-2 Top Hi-Z (16x9) instant accept for large/mid screen boxes
    const tx0 = px0 >> 4, tx1 = px1 >> 4, ty0 = py0 >> 4, ty1 = py1 >> 4;
    let topOk = true;
    for (let ty = ty0; ty <= ty1 && topOk; ty++) {
      const row = ty * OCC_TW;
      for (let tx = tx0; tx <= tx1; tx++) {
        if (occTop[row + tx] <= testInvW) { topOk = false; break; }
      }
    }
    if (topOk) { A.occHits++; return true; }

    // Level-1 Mid Hi-Z (64x36) fast accept
    const cx0 = px0 >> 2, cx1 = px1 >> 2, cy0 = py0 >> 2, cy1 = py1 >> 2;
    let coarseOk = true;
    for (let cy = cy0; cy <= cy1 && coarseOk; cy++) {
      const row = cy * OCC_CW;
      for (let cx = cx0; cx <= cx1; cx++) {
        if (occCoarse[row + cx] <= testInvW) { coarseOk = false; break; }
      }
    }
    if (coarseOk) { A.occHits++; return true; }

    // Level-0 Fine (256x144) exact test with instant early-out
    for (let py = py0; py <= py1; py++) {
      const row = py * OCC_W;
      for (let px = px0; px <= px1; px++) {
        if (occZ[row + px] <= testInvW) return false;
      }
    }
    A.occHits++;
    return true;
  }

  /* THE SAME QUESTION FOR A PIECE OF A MERGED MESH (core/drawpack.js cuts them into cells of twelve metres and asks for each).
     It knows already where the piece lies in the lens: a to the right, c up, f ahead, r its ball. What reaches over the edge of
     the picture is not hidden: its picks stand until the lens has turned a degree and a half or gone half a metre, and nothing
     was drawn out there to hide it (the houses' boxes are 1.15 m inside their walls: that is what the half metre costs). */
  const OC = CBZ.occ = { on: false, q: Q, stamp: 0, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, kx: 0, ky: 0, tests: 0, hits: 0, hid: ballHid, box: boxHid, inHouse: inHouse, wall: wallHid, indoors: indoors, house: house };
  // (q: a, c, f, r)
  function ballHid() {
    const a = Q[0], c = Q[1], f = Q[2], r = Q[3];
    const n = f - r; if (n < 3) return false;
    const e = f + r, l = a - r, h = a + r, b = c - r, t = c + r;
    const x0 = (l < 0 ? l / n : l / e) * OC.kx + OCC_W / 2, x1 = (h > 0 ? h / n : h / e) * OC.kx + OCC_W / 2;
    if (x0 < 4 || x1 > OCC_W - 4) return false;
    const y0 = (b < 0 ? b / n : b / e) * OC.ky + OCC_H / 2, y1 = (t > 0 ? t / n : t / e) * OC.ky + OCC_H / 2;
    if (y0 < 4 || y1 > OCC_H - 4) return false;
    OC.tests++;
    Q[7] = 1 / (n - 0.5); if (!rectHid(Math.floor(x0) - 1, Math.ceil(x1), Math.floor(y0) - 1, Math.ceil(y1))) return false;
    OC.hits++; return true;
  }
  // the same of a box in the world, the six numbers from B[i] on, as wide as it is and more to every side, 2 m (wide) or 0.4 (a street's things are twelve metres wide and three high: their ball stands over the roofs)
  function boxHid(B, i, wide) { OC.tests++; const w = wide ? 2 : 0.4; Q[0] = B[i] - w; Q[1] = B[i + 1] - 0.3; Q[2] = B[i + 2] - w; Q[3] = B[i + 3] + w; Q[4] = B[i + 4] + 0.3; Q[5] = B[i + 5] + w; Q[6] = 0; if (!boxIn(true)) return false; OC.hits++; return true; }
  // an upright sheet from a to b, y0 to y1: what lies beyond it, seen through it, is hidden when all of it is (the far sea: world/water_spec.js)
  function wallHid(ax, az, bx, bz, y0, y1) {
    if (!occValid || !sameLens() && !nearLens()) return false;
    const m = occVP; let near = 1e9, x0 = 1e9, x1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (let c = 0; c < 4; c++) {
      const x = c & 1 ? bx : ax, z = c & 1 ? bz : az, y = c & 2 ? y1 : y0, w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < 3) return false;
      const sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * OCC_W, sy = ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5 + 0.5) * OCC_H;
      if (w < near) near = w; if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < v0) v0 = sy; if (sy > v1) v1 = sy;
    }
    if (x0 < 4 || x1 > OCC_W - 4 || v0 < 4 || v1 > OCC_H - 4) return false;
    OC.tests++; Q[7] = 1 / (near - 0.5); if (!rectHid(Math.floor(x0) - 1, Math.ceil(x1), Math.floor(v0) - 1, Math.ceil(v1))) return false;
    OC.hits++; return true;
  }
  /* WHAT STANDS IN A HOUSE IS NOT HIDDEN BY THAT HOUSE: one looks in at its windows. The picture of depths does not know which
     house it was, so a piece that seems hidden and stands in one is hidden only when the whole house is, behind others.
     indoors(x, y, z): it stands in a house that is not (inHouse: the same of what lies in q: a middle, and half of the box to each side). (The houses in squares of 32 m, made again when there are more.) */
  const HS = 32, hq = (i, j) => (i + 2048) * 4096 + j + 2048; let hGrid = null, hN = -1, hRoot = null, hFrame = 0, hL = null, hAt = null, hHid = null, hB = null;      // (the squares hold numbers: which house of the list)
  function houses() {
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root, L = root && root.userData && root.userData.shells; if (!L) return null;
    if (hGrid && hRoot === root && hN === L.length) return hGrid;
    hGrid = new Map(); hRoot = root; hN = L.length; hL = L; hAt = new Int32Array(hN).fill(-1); hHid = new Uint8Array(hN); hB = new Float64Array(hN * 6);
    for (let i = 0; i < L.length; i++) {
      const b = L[i]; if (!b || !(b.w > 0) || !(b.d > 0) || !(b.h > 0) || b.w > 400 || b.d > 400) continue;
      for (let a = Math.floor((b.ox - b.w / 2) / HS); a <= Math.floor((b.ox + b.w / 2) / HS); a++) for (let c = Math.floor((b.oz - b.d / 2) / HS); c <= Math.floor((b.oz + b.d / 2) / HS); c++) { const k = hq(a, c), q = hGrid.get(k); if (q) q.push(i); else hGrid.set(k, [i]); }
    }
    return hGrid;
  }
  // the house a place belongs to, its trim and sills with it (pad metres off its walls), or null
  function house(x, y, z, pad) {
    const H = houses(), L = hL, q = H && H.get(hq(Math.floor(x / HS), Math.floor(z / HS))); if (!q) return null;
    for (let i = 0; i < q.length; i++) { const b = L[q[i]], by = b.group && b.group.position ? b.group.position.y || 0 : 0; if (Math.abs(x - b.ox) <= b.w / 2 + pad && Math.abs(z - b.oz) <= b.d / 2 + pad && y >= by + 0.6 && y <= by + b.h + 6) return b; }
    return null;
  }
  // (a box's middle, and half of it to each side: any part of it that is inside a house counts)
  function indoors(x, y, z, hx, hy, hz) { Q[0] = x; Q[1] = y; Q[2] = z; Q[3] = hx || 0; Q[4] = hy || 0; Q[5] = hz || 0; return inHouse(); }
  function inHouse() {
    const H = houses(); if (H === null) return false;
    const x = Q[0], y = Q[1], z = Q[2], ax = Q[3] - 0.5, az = Q[5] - 0.5, ay = Q[4], wx = ax > 0 ? ax : 0, wz = az > 0 ? az : 0;
    const i0 = Math.floor((x - wx) / HS), i1 = Math.floor((x + wx) / HS), k0 = Math.floor((z - wz) / HS), k1 = Math.floor((z + wz) / HS);
    if (i1 - i0 > 4 || k1 - k0 > 4) return true;
    for (let a = i0; a <= i1; a++) for (let c = k0; c <= k1; c++) {
      const q = H.get(hq(a, c)); if (q === undefined) continue;
      for (let i = 0; i < q.length; i++) {
        const n = q[i], o = n * 6; if (hAt[n] !== hFrame) houseNow(n);
        if (x + ax < hB[o] || x - ax > hB[o + 3] || z + az < hB[o + 2] || z - az > hB[o + 5] || y + ay < hB[o + 1] || y - ay > hB[o + 4]) continue;
        if (hHid[n] === 0) { Q[0] = hB[o]; Q[1] = hB[o + 1]; Q[2] = hB[o + 2]; Q[3] = hB[o + 3]; Q[4] = hB[o + 4]; Q[5] = hB[o + 5]; Q[6] = 0.4; hHid[n] = boxIn(true) ? 1 : 2; }
        if (hHid[n] === 2) return true;
      }
    }
    return false;
  }
  // where a house stands in this frame (what falls, falls: its floor is read again), and that nobody has asked yet whether it is hidden
  function houseNow(n) {
    const b = hL[n], o = n * 6, by = b.group && b.group.position ? b.group.position.y || 0 : 0; hAt[n] = hFrame; hHid[n] = 0;
    hB[o] = b.ox - b.w / 2; hB[o + 1] = by; hB[o + 2] = b.oz - b.d / 2; hB[o + 3] = b.ox + b.w / 2; hB[o + 4] = by + b.h; hB[o + 5] = b.oz + b.d / 2;
  }
  CBZ.isBoxOccluded = isBoxOccluded;
  CBZ.isSphereOccluded = function (x, y, z, r) {
    if (!occValid) return false;
    Q[0] = x - r; Q[1] = y - r; Q[2] = z - r; Q[3] = x + r; Q[4] = y + r; Q[5] = z + r; Q[6] = 0.35; return boxIn(false);
  };
  CBZ.viewOcclusionValid = function () { return occValid; };
  CBZ.viewOcclusionShadowFrame = function () { return occShadowFrame; };
  if (CBZ.onAlways) CBZ.onAlways(94.6, buildOcclusion); else CBZ.always.push({ order: 94.6, fn: buildOcclusion });

  // ---- the pass -----------------------------------------------------------
  const old = function () { occNow = false; };
  const hidden = [];
  const viewF = new THREE.Frustum(), sunF = new THREE.Frustum();
  const _m = new THREE.Matrix4(), _s = new THREE.Sphere();
  const A = CBZ.viewScopeStats = { frames: 0, shadowFrames: 0, tested: 0, hidden: 0, measures: 0, lastHidden: 0, fogHidden: 0, lastFogHidden: 0, fogMeasures: 0,
    occHidden: 0, lastOccHidden: 0, occMs: 0, occOccluders: 0, occFillPct: 0, occTests: 0, occHits: 0 };
  const FOG_MEASURES_PER_FRAME = 8;    // movers' spheres a frame (the fog half's own: never the frustum half's)
  const FOG_SAFE_PER_FRAME = 8;        // material walks a frame, only for subtrees already past the reach
  const MEASURES_PER_FRAME = 24;   // fresh Box3 subtree walks allowed per frame (the 30-50 ms hitch-stack farcull budgets against)

  function restore() {
    for (let i = hidden.length - 1; i >= 0; i--) { hidden[i].visible = true; hidden[i]._cbzScopeHidden = false; }
    hidden.length = 0;
  }
  // Both chains: updaters do not run while paused, the always chain does.
  if (CBZ.onUpdate) CBZ.onUpdate(-99, restore); else CBZ.updaters.push({ order: -99, fn: restore });
  if (CBZ.onAlways) CBZ.onAlways(-99, restore); else CBZ.always.push({ order: -99, fn: restore });
  // (a new frame: the depths are the last one's until 94.6)
  if (CBZ.onUpdate) CBZ.onUpdate(-99, old);
  if (CBZ.onAlways) CBZ.onAlways(-99, old);

  /* WHAT THIS EYE CANNOT SEE ANOTHER MAY. All of it is hidden for the main camera's picture and shown again when the next frame begins. A
     picture taken by another camera in between (a photograph, a glass that turns up late) had the main eye's gaps: the walls of the
     house behind him were not there. So it is shown for the length of that picture, and what others hide for the main eye alone
     with it (CBZ.eyeHides: fn(list) puts them on the list; city/street_hardware.js, core/batch.js). */
  function wrap(R) {
    if (!R || R._cbzEyeWrap || typeof R.render !== "function") return;
    R._cbzEyeWrap = true; const draw = R.render, more = [];
    R.render = function (scene, cam) {
      if (scene !== CBZ.scene || !cam || cam === CBZ.camera) return draw.apply(this, arguments);
      const n = hidden.length, L = more.length ? [] : more, was = [];
      for (let i = 0; i < n; i++) if (!hidden[i].visible) was.push(hidden[i]);
      for (const f of CBZ.eyeHides || []) f(L);
      for (let i = 0; i < L.length; i++) if (!L[i].visible) was.push(L[i]);
      L.length = 0;
      for (let i = 0; i < was.length; i++) was[i].visible = true;
      if (was.length && CBZ.walkUnswapAll) CBZ.walkUnswapAll();
      try { return draw.apply(this, arguments); } finally { for (let i = 0; i < was.length; i++) was[i].visible = false; }
    };
  }
  // Per-frame scalars shared between pass() and judgeOne() (zero allocation per frame)
  let _v0x = 0, _v0y = 0, _v0z = 0, _v0w = 0, _v1x = 0, _v1y = 0, _v1z = 0, _v1w = 0;
  let _v2x = 0, _v2y = 0, _v2z = 0, _v2w = 0, _v3x = 0, _v3y = 0, _v3z = 0, _v3w = 0;
  let _v4x = 0, _v4y = 0, _v4z = 0, _v4w = 0, _v5x = 0, _v5y = 0, _v5z = 0, _v5w = 0;
  let _s0x = 0, _s0y = 0, _s0z = 0, _s0w = 0, _s1x = 0, _s1y = 0, _s1z = 0, _s1w = 0;
  let _s2x = 0, _s2y = 0, _s2z = 0, _s2w = 0, _s3x = 0, _s3y = 0, _s3z = 0, _s3w = 0;
  let _s4x = 0, _s4y = 0, _s4z = 0, _s4w = 0, _s5x = 0, _s5y = 0, _s5z = 0, _s5w = 0;
  let _occOn = false, _shadowFrame = false, _reach = Infinity, _sgX = 0, _sgZ = 0, _now = 0;
  let _n = 0, _nf = 0, _no = 0, _spent = 0, _measures = 0, _loneMeasures = 0, _fogMeasures = 0, _safeChecks = 0;

  function judgeOne(o, hasReach, allowInst) {
    if (!o.visible) return;                                     // farcull's (or anyone's) hide — theirs
    const isGrp = o.isGroup;
    if (!isGrp && !o.isMesh) return;
    if (isGrp && (!o.children.length || streamedMetro(o))) return;
    const isInst = o.isInstancedMesh;
    if (isInst && !allowInst) return;
    let b = cachedView(o);
    if (hasReach && !isInst) {
      let cx = 0, cy = 0, cz = 0, r = -1;
      if (b && !b.dyn && !b.loose) { cx = b.x; cy = b.y; cz = b.z; r = b.r + PAD; }
      else if ((b && b.dyn && !(b.r > MAX_R)) || (!b && o.userData && o.userData.dynamic)) {
        let f = o._cbzFog;
        if ((!f || _now - f.at >= FOG_REMEASURE_MS) && _fogMeasures > 0) { _fogMeasures--; A.fogMeasures++; f = moverSphere(o, _now); }
        if (f && f.ok) { cx = o.position.x; cy = o.position.y; cz = o.position.z; r = f.r; }
      }
      if (r >= 0) {
        const dx = cx - _sgX, dz = cz - _sgZ, rr = _reach + r;
        if (dx * dx + dz * dz > rr * rr) {
          let sc = o._cbzSafe;
          if ((!sc || sc.kids !== o.children.length) && _safeChecks > 0) { _safeChecks--; sc = { safe: fogSafeTree(o), kids: o.children.length }; o._cbzSafe = sc; }
          if (sc && sc.safe && sc.kids === o.children.length) {
            const nr = -r;
            const inSun = _shadowFrame &&
              !(_s0x * cx + _s0y * cy + _s0z * cz + _s0w < nr ||
                _s1x * cx + _s1y * cy + _s1z * cz + _s1w < nr ||
                _s2x * cx + _s2y * cy + _s2z * cz + _s2w < nr ||
                _s3x * cx + _s3y * cy + _s3z * cz + _s3w < nr ||
                _s4x * cx + _s4y * cy + _s4z * cz + _s4w < nr ||
                _s5x * cx + _s5y * cy + _s5z * cz + _s5w < nr);
            if (!inSun) {
              o.visible = false; o._cbzScopeHidden = true; hidden.push(o); _nf++;
              return;
            }
          }
        }
      }
    }
    if (!isGrp && !isInst && !_occOn) return; // a lone mesh is one O(1) frustum test already when occlusion is off
    // Lone THREE.Mesh measurement is O(1) (boundingBox already cached) — do
    // NOT consume MEASURES_PER_FRAME so batch-wall/batch-inert occlusion-cull on frame 1!
    const fresh = b === undefined;
    if (fresh) {
      // (and no more than three milliseconds of them: a street that has just come has groups of thousands, and two
      // dozen of those were 71 ms in one step, r80 @999.9. What is not measured yet is drawn, as ever)
      if (_spent > 3) return;
      if (isGrp || isInst) { if (_measures <= 0) return; _measures--; }
      else if (o.name !== "batch-wall" && o.name !== "batch-inert") { if (_loneMeasures <= 0) return; _loneMeasures--; }
      A.measures++;
      const q0 = performance.now();
      b = CBZ.subtreeSphere(o);
      _spent += performance.now() - q0;
    }
    if (b.dyn) return;
    if (b.loose && !(_occOn && o.userData && o.userData.bld && b.hasBox)) return;
    A.tested++;
    const bx = b.x, by = b.y, bz = b.z, nr = -(b.r + PAD);
    if (!b.loose &&
        (_v0x * bx + _v0y * by + _v0z * bz + _v0w < nr ||
         _v1x * bx + _v1y * by + _v1z * bz + _v1w < nr ||
         _v2x * bx + _v2y * by + _v2z * bz + _v2w < nr ||
         _v3x * bx + _v3y * by + _v3z * bz + _v3w < nr ||
         _v4x * bx + _v4y * by + _v4z * bz + _v4w < nr ||
         _v5x * bx + _v5y * by + _v5z * bz + _v5w < nr)) {
      if (_shadowFrame &&
          !(_s0x * bx + _s0y * by + _s0z * bz + _s0w < nr ||
            _s1x * bx + _s1y * by + _s1z * bz + _s1w < nr ||
            _s2x * bx + _s2y * by + _s2z * bz + _s2w < nr ||
            _s3x * bx + _s3y * by + _s3z * bz + _s3w < nr ||
            _s4x * bx + _s4y * by + _s4z * bz + _s4w < nr ||
            _s5x * bx + _s5y * by + _s5z * bz + _s5w < nr)) return;
      o.visible = false; o._cbzScopeHidden = true; hidden.push(o); _n++;
      return;
    }
    // Building-box software occlusion test (only when visible in view frustum)
    if (_occOn && b.hasBox &&
        !(_shadowFrame &&
          !(_s0x * bx + _s0y * by + _s0z * bz + _s0w < nr ||
            _s1x * bx + _s1y * by + _s1z * bz + _s1w < nr ||
            _s2x * bx + _s2y * by + _s2z * bz + _s2w < nr ||
            _s3x * bx + _s3y * by + _s3z * bz + _s3w < nr ||
            _s4x * bx + _s4y * by + _s4z * bz + _s4w < nr ||
            _s5x * bx + _s5y * by + _s5z * bz + _s5w < nr))) {
      Q[0] = b.minX; Q[1] = b.minY; Q[2] = b.minZ; Q[3] = b.maxX; Q[4] = b.maxY; Q[5] = b.maxZ; Q[6] = 1.2;
      if (boxIn(false)) {
        o.visible = false; o._cbzScopeHidden = true; hidden.push(o); _no++;
        return;
      }
    }
  }

  function pass() {
    wrap(CBZ.renderer);                                     // (now, when all others have wrapped it: core/matrixskip.js leaves the hidden out first)
    if (CBZ.CONFIG.VIEW_SCOPE === false || CBZ.loopHold) return;
    if (!CBZ.CONFIG || CBZ.CONFIG.RENDER_FRAMES === false) return;   // nothing is drawn, nothing to save
    const g = CBZ.game;
    if (!g || g.mode !== "city") return;
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (!root || !root.visible) return;
    const cam = CBZ.camera, R = CBZ.renderer;
    if (!cam || !R) return;
    // The same matrices renderer.render() is about to build its frustum from
    // (ancestors too — a camera parented to a rig is otherwise a frame stale).
    cam.updateWorldMatrix(true, false);
    _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    viewF.setFromProjectionMatrix(_m);
    const vp = viewF.planes;
    const vp0 = vp[0].normal; _v0x = vp0.x; _v0y = vp0.y; _v0z = vp0.z; _v0w = vp[0].constant;
    const vp1 = vp[1].normal; _v1x = vp1.x; _v1y = vp1.y; _v1z = vp1.z; _v1w = vp[1].constant;
    const vp2 = vp[2].normal; _v2x = vp2.x; _v2y = vp2.y; _v2z = vp2.z; _v2w = vp[2].constant;
    const vp3 = vp[3].normal; _v3x = vp3.x; _v3y = vp3.y; _v3z = vp3.z; _v3w = vp[3].constant;
    const vp4 = vp[4].normal; _v4x = vp4.x; _v4y = vp4.y; _v4z = vp4.z; _v4w = vp[4].constant;
    const vp5 = vp[5].normal; _v5x = vp5.x; _v5y = vp5.y; _v5z = vp5.z; _v5w = vp[5].constant;
    const sun = CBZ.sun;
    _shadowFrame = !!(R.shadowMap && R.shadowMap.enabled && sun && sun.castShadow && sun.shadow &&
      (R.shadowMap.needsUpdate || R.shadowMap.autoUpdate));
    _s0x = _s0y = _s0z = _s0w = _s1x = _s1y = _s1z = _s1w = 0;
    _s2x = _s2y = _s2z = _s2w = _s3x = _s3y = _s3z = _s3w = 0;
    _s4x = _s4y = _s4z = _s4w = _s5x = _s5y = _s5z = _s5w = 0;
    if (_shadowFrame) {
      // WebGLShadowMap.render builds the shadow camera from the light's world
      // matrix and its target's; do the identical thing one frame early.
      try {
        sun.updateWorldMatrix(true, false);
        if (sun.target) sun.target.updateWorldMatrix(true, false);
        sun.shadow.updateMatrices(sun);
        sunF.copy(sun.shadow.getFrustum());
      } catch (e) { return; }              // cannot be exact → hide nothing this frame
      const sp = sunF.planes;
      const sp0 = sp[0].normal; _s0x = sp0.x; _s0y = sp0.y; _s0z = sp0.z; _s0w = sp[0].constant;
      const sp1 = sp[1].normal; _s1x = sp1.x; _s1y = sp1.y; _s1z = sp1.z; _s1w = sp[1].constant;
      const sp2 = sp[2].normal; _s2x = sp2.x; _s2y = sp2.y; _s2z = sp2.z; _s2w = sp[2].constant;
      const sp3 = sp[3].normal; _s3x = sp3.x; _s3y = sp3.y; _s3z = sp3.z; _s3w = sp[3].constant;
      const sp4 = sp[4].normal; _s4x = sp4.x; _s4y = sp4.y; _s4z = sp4.z; _s4w = sp[4].constant;
      const sp5 = sp[5].normal; _s5x = sp5.x; _s5y = sp5.y; _s5z = sp5.z; _s5w = sp[5].constant;
      A.shadowFrames++;
    }
    _occOn = occValid && A.occOccluders > 0;
    // PAST THE FOG (see the header): the eye and the range past which every
    // pixel is fog colour, when the scene fog is the linear one sight.js reads
    const fog = CBZ.scene && CBZ.scene.fog;
    const SG = (fog && fog.isFog && CBZ.CONFIG.VIEW_FOG_SCOPE !== false && CBZ.sight) ? CBZ.sight() : null;
    root.updateWorldMatrix(false, false);
    const rootId = isIdentity(root.matrixWorld);
    const hasReach = !!(rootId && SG && SG.reach > 0);
    _reach = hasReach ? SG.reach : Infinity;
    _sgX = hasReach ? SG.x : 0; _sgZ = hasReach ? SG.z : 0;
    _now = hasReach ? performance.now() : 0;
    const kids = root.children, nKids = kids.length;
    _n = 0; _nf = 0; _no = 0; _spent = 0;
    _measures = MEASURES_PER_FRAME;
    _loneMeasures = CBZ.deviceClass === "phone" ? 24 : 120;
    _fogMeasures = FOG_MEASURES_PER_FRAME;
    _safeChecks = FOG_SAFE_PER_FRAME;
    for (let i = 0; i < nKids; i++) {
      const o = kids[i];
      // Test the stream-job container first: an off-screen non-poisoned job
      // hides as one subtree (just like R7). Only recurse into children when
      // it stays visible (partially visible or poisoned b.loose/b.dyn).
      if (o.name === "stream-job") {
        judgeOne(o, hasReach, true);
        if (!o.visible) continue;
        const sch = o.children, nSch = sch.length;
        if (!nSch) continue;
        o.updateWorldMatrix(false, false);
        const sjId = isIdentity(o.matrixWorld);
        const sjReach = hasReach && sjId;
        for (let j = 0; j < nSch; j++) {
          const ch = sch[j];
          if (!ch || !ch.visible) continue;
          const nm = ch.name;
          if (nm === "local-inst-pools" || nm === "cbz-hidden-bin") continue;
          const cud = ch.userData;
          if (cud && (cud.dynamic || cud.terrain || cud.worldSurface || cud.unifiedSurface)) continue;
          judgeOne(ch, sjReach, sjId);
        }
        continue;
      }
      judgeOne(o, hasReach, true);
    }
    A.frames++; A.hidden += _n; A.lastHidden = _n; A.fogHidden += _nf; A.lastFogHidden = _nf; A.occHidden += _no; A.lastOccHidden = _no;
  }
  // Last thing before the draw: after the camera (50), first person (52), the
  // sky rig (99) and the campaign's late syncs (999.x) have all had their say.
  if (CBZ.onAlways) CBZ.onAlways(999.9, pass); else CBZ.always.push({ order: 999.9, fn: pass });

  // Tools: apply / undo by hand around a manual render (the pixel-exactness
  // check and the render benchmark both need the two halves separately).
  CBZ.viewScopePass = pass;
  CBZ.viewScopeRestore = restore;

  CBZ.viewScopeAudit = function () {
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    return {
      on: CBZ.CONFIG.VIEW_SCOPE !== false, frames: A.frames, shadowFrames: A.shadowFrames,
      lastHidden: A.lastHidden, avgHidden: A.frames ? +(A.hidden / A.frames).toFixed(1) : 0,
      lastFogHidden: A.lastFogHidden, avgFogHidden: A.frames ? +(A.fogHidden / A.frames).toFixed(1) : 0, fogMeasures: A.fogMeasures,
      lastOccHidden: A.lastOccHidden, avgOccHidden: A.frames ? +(A.occHidden / A.frames).toFixed(1) : 0,
      occMs: A.occMs, occOccluders: A.occOccluders, occFillPct: A.occFillPct, occTests: A.occTests, occHits: A.occHits,
      tested: A.tested, measures: A.measures, arenaChildren: root ? root.children.length : 0,
    };
  };
})();
