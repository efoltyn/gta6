/* ============================================================
   core/farcull.js — distance culling for the static city.

   WHY: at low quality tiers the fog is pulled in hard (quality.js
   publishes CBZ.cityFogFar), so everything beyond fog.far renders as a
   fully fog-coloured silhouette — invisible, yet still fully drawn.
   Frustum culling can't reject what's IN FRONT of the camera, and the
   glass/emissive window meshes can't be batch-merged (they shatter
   individually), so a distant tower still costs hundreds of draw calls
   to paint pure fog. This module hides whole top-level city groups
   (building shells + their windows + towns + islands) once they sit
   entirely past the full-detail radius. A building continues through the
   atmospheric range as its own far copy in the metro HLOD (city/metro.js
   BUILT), so its shell may go once past the swap (see core/quality.js's
   QUALITY table for the tier radii).

   SAFETY RULES (why this can't break gameplay):
     • visible=false does NOT affect r128 raycasts (LOS keeps hitting),
       colliders read rects, so physics/AI are untouched — the exact
       fact the wall-batch pass (core/batch.js) is built on.
     • We only ever RE-SHOW groups WE hid (own WeakSet). A group some
       other system hid (demolition's batchHideGroup companion
       b.group.visible=false, mode roots…) is skipped entirely, so we
       never resurrect a demolished building.
     • Anything dynamic is skipped: userData.dynamic subtrees, the
       named crowd root, and any group whose position moves between
       sweeps gets permanently blacklisted from culling.
     • Bounds are cached once per group (radius from a one-time Box3);
       the 4Hz sweep is a flat distance test per top-level child.
   Flag: CBZ.CONFIG.CITY_FAR_CULL (default ON). Flip false → every
   group this module hid is restored on the next sweep and it goes idle.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_FAR_CULL == null) CBZ.CONFIG.CITY_FAR_CULL = true;

  const hidByUs = new Set();        // groups WE set visible=false on
  // a group this sweep just showed again (the drive test's pop census counts
  // these as LOD handoffs, not as something built in view)
  const shownAt = new WeakMap();
  CBZ.farcullShownAt = function (o) { return shownAt.get(o) || 0; };
  /* Did THIS cull hide it? Then it is only not drawn: it still stands where
     it stood, with its collider (systems/debris.js's tree audit asks, so a
     far trunk is not read as a tree that is gone). */
  CBZ.farcullHides = function (o) { return hidByUs.has(o); };
  /* GPU EVICTION (owner, 2026-09-29: "when I drive the car ... the screen just
     goes to dark navy": iOS dropping the context under GPU memory). Everything
     a drive passes used to stay on the GPU for the rest of the session. A
     group we hid that is also EVICT metres past the cull radius gives its
     vertex buffers back (geometry.dispose(): three uploads them again, from
     the arrays it keeps, the next time the group is drawn, which is the cull
     radius, inside the fog). Only geometry marked _evictable (core/batch.js's
     merged meshes: each owned by exactly one mesh) and only while its CPU
     arrays are there to bring it back. */
  const EVICT = CBZ.deviceClass === "phone" ? 40 : 220;
  const evicted = new WeakSet();
  const compacted = new WeakSet();
  const _evStats = { groups: 0, geos: 0, compacted: 0 };
  CBZ.farcullEvictStats = _evStats;
  function compactNotUp(o) {
    if (!CBZ.isMobileDevice || !CBZ.geoReuploadable || !CBZ.geoCompactOwned) return;
    did = false; o.traverse(compactOne);
    if (did) compacted.add(o);
  }
  let did = false;
  function compactOne(c) {
      if (!c.isMesh || c.isInstancedMesh) return;
      const g = c.geometry;
      if (!g || !g._evictable || !g.attributes || !g.attributes.position || g.attributes.position._cbzUploaded || g._cbzNoDraw) return;
      if (CBZ.geoReuploadable(g)) {
        CBZ.geoCompactOwned(g);
        _evStats.compacted++;
        did = true;
      }
  }
  function expandUnder(o) {
    if (!CBZ.geoExpandAll) return;
    o.traverse(function (c) {
      const g = c.geometry;
      if (!g) return;
      const a = g.attributes;
      if (g._cbzNoDraw || (a && ((a.position && a.position._cbzQ) || (a.normal && a.normal._cbzQn)))) {
        CBZ.geoExpandAll(g);
      }
    });
  }
  /* PACKED MEANS NOT DRAWN (g._cbzNoDraw: three skips it without a word), so
     whoever shows a thing this file put away unpacks it first. A tier that
     turns the cull off used to show every far shell again without: the walls
     were visible, and not there. */
  function unpack(o) {
    if (evicted.has(o) || compacted.has(o)) expandUnder(o);
    evicted.delete(o); compacted.delete(o);
  }
  function evict(o) {
    evicted.add(o); _evStats.groups++;
    o.traverse(function (c) {
      if (!c.isMesh || c.isInstancedMesh) return;
      const g = c.geometry;
      if (!g || !g._evictable || !g.attributes || !g.attributes.position) return;
      if (!g.attributes.position._cbzUploaded) {
        if (CBZ.isMobileDevice && CBZ.geoReuploadable && CBZ.geoReuploadable(g) && CBZ.geoCompactOwned) {
          CBZ.geoCompactOwned(g);
          _evStats.compacted++;
        }
        return;
      }
      if (CBZ.geoReuploadable && !CBZ.geoReuploadable(g)) {
        // GPU-ONLY (its arrays were dropped after upload): read back ASYNC
        // (core/batch.js: fenced, one per frame), packed, then released.
        // Skip on desktop so Metal/D3D never stalls on getBufferSubData.
        if (!CBZ.isMobileDevice || !CBZ.batchQueueEvict) return;
        CBZ.batchQueueEvict(g, function () { return evicted.has(o) && o.visible === false; }, function () {
          if (CBZ.geoCompactOwned) CBZ.geoCompactOwned(g);
          g.dispose();
          for (const k in g.attributes) g.attributes[k]._cbzUploaded = false;
          if (g.index) g.index._cbzUploaded = false;
          _evStats.readback = (_evStats.readback || 0) + 1;
        });
        return;
      }
      g.dispose();
      for (const k in g.attributes) g.attributes[k]._cbzUploaded = false;
      if (g.index) g.index._cbzUploaded = false;
      _evStats.geos++;
    });
  }
  const bounds = new WeakMap();     // group -> {x,z,r,px,pz,dynamic}
  const _box = new THREE.Box3();
  const _v = new THREE.Vector3();

  /* ---- HYSTERESIS THAT OUTRUNS THE VIEWER --------------------------------
     The show/hide band was a flat literal 20 u, and the sweep's own comment
     names the assumption it was sized against: "4Hz is plenty for walking/
     driving speeds". Two facts make that false in an aircraft, and the
     aircraft is what is new:
       • the sweep is AMORTIZED — at most a quarter of the root's children are
         tested per 250 ms tick, so any ONE object is re-tested about once a
         SECOND, not four times;
       • a plane covers 90-200 m in that second — 4.5 to 10 times the entire
         20 u band.
     So an object can cross the whole band between two consecutive tests of
     itself and toggle on every test: hide, show, hide. That is the flicker,
     it only appears at flight speed, and no amount of tuning a CONSTANT fixes
     it — the band has to be DERIVED from how far the viewer travels between
     two looks at the same object. 1.5x that distance, floored at the original
     20 u so a standing player behaves exactly as before. Widening the band
     only ever keeps things visible LONGER, which is the safe direction.
  ------------------------------------------------------------------------ */
  let _spd = 0, _lastPX = null, _lastPZ = 0, _lastSpdT = 0, _retest = 1, _jumped = false;
  function hysBand() { return Math.min(320, Math.max(20, _spd * _retest * 1.5)); }
  function trackViewer(P, now, kids, slice) {
    // objects per sweep vs. objects total = how many 250 ms ticks until this
    // one comes round again. Measured from the live sweep, never assumed.
    _retest = (slice > 0 && kids > 0) ? Math.max(0.25, (kids / slice) * 0.25) : 1;
    _jumped = false;
    if (!P) { _spd = 0; _lastPX = null; return; }
    if (_lastPX == null) { _lastPX = P.x; _lastPZ = P.z; _lastSpdT = now; return; }
    const dt = (now - _lastSpdT) / 1000;
    if (dt <= 0) return;
    const dist = Math.hypot(P.x - _lastPX, P.z - _lastPZ);
    // A teleport / origin spawn jump (>400 m in one tick) is NOT flight speed:
    // without this guard a Pilot Mode Fort Brandt spawn spiked _spd to 3600 m/s
    // and blew hysBand() to 5.4 km, keeping 50 downtown skyscrapers drawn from 3.7 km away.
    if (dist > 400) { _spd = 0; _jumped = true; _lastPX = P.x; _lastPZ = P.z; _lastSpdT = now; return; }
    const v = Math.min(260, dist / dt);
    // rise fast (a launch must widen the band immediately), fall slow (landing
    // must not snap the band shut while things are still mid-band).
    _spd = v > _spd ? v : _spd + (v - _spd) * 0.25;
    _lastPX = P.x; _lastPZ = P.z; _lastSpdT = now;
  }

  // (THE FAR SKYLINE OF PAINTED BOXES IS GONE. A building's far form is a
  // copy of its own shell in the metro HLOD: city/metro.js BUILT. This file
  // only drops what the fog or that copy has made invisible.)

  /* A GROUP'S FOOTPRINT, ITS POOLS MEASURED BY THEIR INSTANCES. three's
     Box3.setFromObject (r187 Box3.expandByObject) measures an InstancedMesh
     by its prototype geometry at the pool's own transform and never reads
     the instance matrices. A pool's instances carry world positions and the
     pool sits at the origin, so a group holding pools was measured with a
     ten-metre box at the world origin in it, and a group holding nothing
     but pools was nothing but that box: city/localinst.js's container, and
     the group a streamed job settles into (core/citystream.js settle) when
     the job built only pools. The backcountry forest's near form is such a
     job, so it was hidden whenever the eye was a fog's length from
     downtown, and the forest's mid copies had already handed it the first
     200 m round the eye: every streamed chunk showed a bare disc with only
     the trees' dark feet on it (the Redhollow's banks). This is
     Box3.setFromObject's walk with a pool measured like a root-level one
     below (a glass pool rewrites its matrices, but its panes stay on their
     own walls). An empty pool adds nothing (a night-pane pool
     by day: its panes lie on the walls measured beside it). Returns false
     when a pool's matrices cannot be read: that group is never culled. */
  const _gb = new THREE.Box3();
  function groupBox(root, box) {
    box.makeEmpty();
    let fixed = true;
    const walkBox = function (c) {
      if (c !== root && c.name === "cbz-hidden-bin") return;
      c.updateWorldMatrix(false, false);
      const g = c.geometry;
      if (g && g.isBufferGeometry) {
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox;
        if (!c.isInstancedMesh) {
          if (bb && !bb.isEmpty()) box.union(_gb.copy(bb).applyMatrix4(c.matrixWorld));
        } else {
          const im = c.instanceMatrix, n = c.count | 0, a = im && (CBZ.held && CBZ.held.peek(im) || im.array);
          if (!a) { fixed = false; }
          else if (n) {
            const e = c.matrixWorld.elements;
            const plain = e[0] === 1 && e[5] === 1 && e[10] === 1 && !e[1] && !e[2] && !e[4] && !e[6] && !e[8] && !e[9];
            let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, s2 = 0;
            for (let i = 0; i < n; i++) {
              const q = i * 16;
              let x = a[q + 12], y = a[q + 13], z = a[q + 14];
              if (plain) { x += e[12]; y += e[13]; z += e[14]; }
              else { _v.set(x, y, z).applyMatrix4(c.matrixWorld); x = _v.x; y = _v.y; z = _v.z; }
              if (x < x0) x0 = x; if (x > x1) x1 = x;
              if (y < y0) y0 = y; if (y > y1) y1 = y;
              if (z < z0) z0 = z; if (z > z1) z1 = z;
              // the instance's largest axis scale, squared (its basis columns)
              const sa = a[q] * a[q] + a[q + 1] * a[q + 1] + a[q + 2] * a[q + 2];
              const sb = a[q + 4] * a[q + 4] + a[q + 5] * a[q + 5] + a[q + 6] * a[q + 6];
              const sc = a[q + 8] * a[q + 8] + a[q + 9] * a[q + 9] + a[q + 10] * a[q + 10];
              if (sa > s2) s2 = sa; if (sb > s2) s2 = sb; if (sc > s2) s2 = sc;
            }
            if (x1 >= x0 && z1 >= z0) {
              // the prototype's reach from its own origin, at the largest instance scale
              const reach = bb && !bb.isEmpty()
                ? Math.hypot(Math.max(-bb.min.x, bb.max.x), Math.max(-bb.min.y, bb.max.y), Math.max(-bb.min.z, bb.max.z)) : 2;
              const pad = Math.max(0.5, reach * (s2 > 0 ? Math.sqrt(s2) : 1) * (plain ? 1 : c.matrixWorld.getMaxScaleOnAxis()));
              _gb.min.set(x0 - pad, y0 - pad, z0 - pad); _gb.max.set(x1 + pad, y1 + pad, z1 + pad);
              box.union(_gb);
            }
          }
        }
      }
      const ch = c.children;
      for (let i = 0; i < ch.length; i++) walkBox(ch[i]);
    };
    walkBox(root);
    return fixed;
  }

  function boundsFor(o) {
    let b = bounds.get(o);
    // A pool's bounds are its INSTANCES, so the "it MOVED → don't trust the
    // cache" rule the sweep applies to o.position has to apply to them too:
    // an InstancedMesh never moves its object transform, it rewrites matrices.
    // BufferAttribute bumps `version` on every needsUpdate, so that is the
    // cheap tell. Re-measure rather than blacklist — the pane pools legitimately
    // rewrite matrices on every shatter and every dusk flip, and a pool that
    // gets blacklisted for doing its job is the exemption bug all over again.
    if (b && b.dynamic) return b;
    if (b && !(o.isInstancedMesh && o.instanceMatrix && b.iv !== o.instanceMatrix.version)) return b;
    // one-time measure. Meshes with a bounding sphere are cheap; groups pay
    // one Box3 walk. Anything unmeasurable or world-spanning is marked
    // dynamic=true (== never cull).
    b = { x: 0, z: 0, maxY: 40, r: 1e9, px: o.position.x, pz: o.position.z, dynamic: false };
    // A verdict taken from a TRANSIENT state must not be cached. The warm
    // night-pane pools sit at count 0 all day (city/buildings.js zeroes them so
    // ~60k degenerate instances stop entering the vertex shader); measuring one
    // at noon and caching "dynamic" would exempt it from culling for the whole
    // session, and it is exactly the pool that lights up after dusk.
    let cacheable = true;
    try {
      if (o.userData && ((o.userData.dynamic && !o.userData.part) || o.userData.terrain)) { b.dynamic = true; }
      else if (o.name === "city-crowd") { b.dynamic = true; }
      else if (o.isInstancedMesh) {
        // an InstancedMesh's geometry sphere is ONE prototype at the object's
        // own (usually origin) transform — measuring that hid far-flung pools
        // whenever the player left the origin, or never culled them at all.
        // Aggregate the true spread from the instance matrices once (positions
        // live at elements 12/14 of each 16-float block).
        //
        // THE GHOST CITY WAS THIS LINE. The per-instance slack used to be
        // `geometry.boundingSphere.radius * 3` — which assumes that sphere
        // describes ONE instance. city/buildings.js's pooledIM() deliberately
        // HAND-SETS an AGGREGATE sphere spanning its whole 320 u sector, so
        // r128 can frustum-cull the sector (its own comment: "core/farcull.js
        // can drop far cells wholesale"). Two files describing one object
        // independently: a populated downtown sector reads radius ~230, x3 =
        // ~690 of "slack", and b.r lands ~920 — straight past the 400 u
        // never-cull guard below. EVERY glass-pane, interior-mullion and
        // masonry-veneer pool in the world was therefore permanently exempt
        // from the culling it exists to enable, while the SHELLS those panes
        // belong to (building groups + core/batch.js's per-building merged
        // walls) culled normally. Past the radius the walls went and the
        // windows stayed: a see-through city of frames on empty ground.
        // The slack is now measured off the instances themselves — the
        // prototype's own extent (boundingBox, which never touches the
        // hand-set boundingSphere) times the largest instance scale — so it
        // is correct for a hand-set sphere and a real prototype alike.
        const a = o.instanceMatrix && (CBZ.held && CBZ.held.peek(o.instanceMatrix) || o.instanceMatrix.array);
        const n = o.count | 0;
        if (!a || !n) { b.dynamic = true; cacheable = false; b.later = true; }      // (later: it cannot be told now)
        else {
          let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, maxY = -1e9, maxS = 0;
          for (let i = 0; i < n; i++) {
            const o16 = i * 16;
            const x = a[o16 + 12], y = a[o16 + 13], z = a[o16 + 14];
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
            // columns 0..2 of the instance matrix are the SCALED basis vectors:
            // their lengths are the instance's scale on each axis.
            const sx = Math.hypot(a[o16], a[o16 + 1], a[o16 + 2]);
            const sy = Math.hypot(a[o16 + 4], a[o16 + 5], a[o16 + 6]);
            const sz = Math.hypot(a[o16 + 8], a[o16 + 9], a[o16 + 10]);
            if (sx > maxS) maxS = sx; if (sy > maxS) maxS = sy; if (sz > maxS) maxS = sz;
          }
          // computeBoundingBox does NOT write boundingSphere, so a pool that
          // published its own sector sphere keeps it (and keeps frustum-culling).
          // Guard against any pool that hand-set geo.boundingBox to its sector box:
          // glassPool / masonryPool prototypes are unit boxes (radius ~0.87).
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox;
          const nmP = o.name || "";
          const isUnitPool = !!((o.userData && (o.userData.glassPool || o.userData.masonryPool)) ||
            nmP.indexOf("glassPool") === 0 || nmP.indexOf("masonryPool") === 0);
          const rawR = bb
            ? Math.hypot(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) * 0.5
            : 2;
          const protoR = (isUnitPool && rawR > 4) ? 0.87 : rawR;
          const proto = Math.max(0.5, protoR * (maxS > 0 ? maxS : 1));
          // instance positions are pool-local; nearly every pool sits at the
          // identity, but honour a translated pool object anyway.
          b.x = (minX + maxX) / 2 + o.position.x; b.z = (minZ + maxZ) / 2 + o.position.z;
          b.maxY = (maxY > -1e8 ? maxY : 0) + o.position.y + proto;
          b.r = Math.hypot(maxX - minX, maxZ - minZ) / 2 + proto;
          b.iv = o.instanceMatrix.version;     // the measurement's own receipt
        }
      }
      else if (o.isMesh && o.geometry) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const s = o.geometry.boundingSphere;
        // its world matrix NOW: a mesh added this frame has not been through
        // a render yet, and an identity matrixWorld put it at the origin, so
        // it was judged kilometres off and hidden for good (the war room's
        // apron at Kesh, placed after the loader, never drew)
        o.updateWorldMatrix(true, false);
        _v.copy(s.center).applyMatrix4(o.matrixWorld);
        b.x = _v.x; b.z = _v.z; b.r = s.radius * Math.max(o.scale.x, o.scale.z, 1);
        b.maxY = _v.y + b.r;
      } else {
        // a group: its subtree, each pool in it by its instances (groupBox)
        if (!groupBox(o, _box)) b.dynamic = true;
        else if (isFinite(_box.min.x) && isFinite(_box.max.x)) {
          b.x = (_box.min.x + _box.max.x) / 2; b.z = (_box.min.z + _box.max.z) / 2;
          b.maxY = _box.max.y; b.tall = _box.max.y - _box.min.y;
          b.r = Math.hypot(_box.max.x - _box.min.x, _box.max.z - _box.min.z) / 2;
        } else b.dynamic = true;
      }
      // a footprint wider than a few blocks (terrain tiles, the sea, road
      // webs) never culls anyway — skip it forever instead of re-testing.
      // (world/detail_kit.js's dressing pools are ONE InstancedMesh per prop
      // type for the WHOLE world by design, so they land here and stay drawn;
      // that is correct — a world-spanning pool cannot be dropped wholesale.)
      if (b.r > 400 && !(o.userData && o.userData.drawDist > 0)) b.dynamic = true;
    } catch (e) { b.dynamic = true; }
    if (cacheable) bounds.set(o, b);
    return b;
  }

  /* A NEW CITY IS JUDGED WHOLE, ON ITS FIRST FRAME. The sweep below is
     budgeted (32 fresh group measures a sweep, 4 sweeps a second), which is
     right for a world that is already measured and wrong for one that is
     not: a fresh city has ~1-2k building groups, so the first several
     SECONDS after the loader went drew every far building's unbatched live
     parts (doors, signs, panes, collider-ref trim: 300-500 draw calls of
     fog colour) until the crawl reached them. The first frame of a root is
     drawn behind the boot card (systems/state.js holds it until frames are
     cheap), so the whole root is measured and judged right there, once,
     with no budget; from then on everything is a cached bound and the sweep
     is the flat distance test it was meant to be. Streamed jobs are judged
     as they join (CBZ.farcullAdopt). */
  function isCullDown(o) {
    if (!o) return false;
    const ud = o.userData;
    if (ud) {
      if (ud.cullLocked || ud._cbzDown || ud._cbzGroupHidden) return true;
      const b = ud.bld;
      if (b) {
        if (b._tornDown || b.fallen) return true;
        if (CBZ.isBuildingDown && CBZ.isBuildingDown(null, b)) return true;
      }
      if (ud._batchTop && ud._batchTop !== o && isCullDown(ud._batchTop)) return true;
    }
    return false;
  }
  function restoreAllHid() {
    if (!hidByUs.size) return;
    const sync = [];
    hidByUs.forEach(function (o) {
      if (isCullDown(o)) { o._cbzFarcullHid = false; return; }
      unpack(o);
      o.visible = true;
      o._cbzFarcullHid = false;
      if (CBZ.metroBuiltSync) sync.push(o);
    });
    hidByUs.clear();
    for (let i = 0; i < sync.length; i++) CBZ.metroBuiltSync(sync[i], true);
  }
  function syncBatchWalls(o, vis) {
    const bw = o.userData && o.userData._batchWalls;
    if (!bw || !bw.length) return;
    const now = vis ? performance.now() : 0;
    const oDown = vis && isCullDown(o);
    for (let i = 0; i < bw.length; i++) {
      const w = bw[i];
      if (!w || !w.parent) continue;
      if (!vis) {
        if (w.visible) {
          w.visible = false;
          w._cbzFarcullHid = true;
          hidByUs.add(w);
        }
      } else {
        if (oDown || isCullDown(w)) {
          hidByUs.delete(w);
          w._cbzFarcullHid = false;
          continue;
        }
        unpack(w);
        if (hidByUs.has(w)) {
          w.visible = true;
          w._cbzFarcullHid = false;
          hidByUs.delete(w);
          shownAt.set(w, now);
        }
      }
    }
  }
  function judgeStreamChildren(o, P, covers, RV, RB, budgetObj) {
    const parentKeepFar = !!(o.userData && (o.userData.keepFar || o.userData.landmark));
    const sch = o.children;
    for (let si = 0; si < sch.length; si++) {
      const ch = sch[si];
      if (!ch || (!ch.isMesh && !ch.isGroup)) continue;
      const cud = ch.userData;
      if (cud && (cud.terrain || cud.worldSurface || cud.unifiedSurface || (cud.dynamic && !cud.part))) continue;
      if (budgetObj && !bounds.has(ch)) {
        const cheapC = ch.isMesh && !ch.isInstancedMesh && ch.geometry && ch.geometry.boundingSphere;
        if (!cheapC) { if (budgetObj.left <= 0) continue; budgetObj.left--; }
      }
      const cb = boundsFor(ch);
      if (cb.dynamic) { if (!cb.later) giveBack(ch); continue; }
      judge(ch, cb, P, covers, RV, RB, parentKeepFar);
    }
  }
  let primedRoot = null;
  function primeAll(root, P, covers, RV, RB) {
    const kids = root.children;
    let n = 0;
    for (let i = 0; i < kids.length; i++) {
      const o = kids[i];
      if (!o || (!o.isMesh && !o.isGroup)) continue;
      if (o.name === "stream-job") {
        if (o.children && o.children.length) judgeStreamChildren(o, P, covers, RV, RB, null);
        n++;
        continue;
      }
      const b = boundsFor(o);
      if (b.dynamic) continue;
      judge(o, b, P, covers, RV, RB);
      n++;
    }
    _primeStats.roots++; _primeStats.judged = n;
    return n;
  }
  const _primeStats = { roots: 0, judged: 0, ms: 0 };
  CBZ.farcullPrimeStats = _primeStats;

  let lastSweepAt = 0, cursor = 0, activeRoot = null;
  function farcullRootFor(mode) {
    if (mode === "city") return CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (mode === "survival") return CBZ.surv && CBZ.surv.arena && CBZ.surv.arena.root;
    if (mode === "escape") return CBZ.prisonRoot || null;
    return null;
  }
  function sweep() {
    // WALL-CLOCK pacing, not game-dt: dt is clamped to 0.05s/frame, so on a
    // low-fps machine (the exact machines the cull radius exists FOR) a
    // dt-accumulated "4Hz" sweep degraded to once per several wall-seconds
    // and freshly-built worlds sat unculled for minutes.
    const now = performance.now();
    if (now - lastSweepAt < 250) return;   // 4Hz is plenty for walking/driving speeds
    lastSweepAt = now;
    const g = CBZ.game;
    const mode = g && g.mode;
    const supported = mode === "city" || mode === "survival" || mode === "escape";
    // (the jail that stands in a country, frontier/jail.js: small, and the country it stands in is still on the picture.
    //  Giving back all that was put away would draw and send to the card a map nobody can see over the wall)
    if (CBZ.jailHost && CBZ.jailHost.on) return;
    const root = supported ? farcullRootFor(mode) : null;
    if (root !== activeRoot) {
      restoreAllHid();
      activeRoot = root;
      primedRoot = null;
      cursor = 0;
    }
    /* WHAT THE CAMERA SEES (core/sight.js): measured from the EYE, out to
       the fog this eye has. It was the player's feet and a private airborne
       radius; from a heli boom or a lifted lens that hid groups standing in
       the picture. Every group is drawn as itself out to the fog's end. A
       building shell whose far copy stands in the metro HLOD (city/metro.js
       BUILT) goes earlier: once past the swap and its 30 m crossfade (the
       `detail` ring, core/sight.js), where the copy is whole over it. */
    const SG = CBZ.sight();
    const P = (CBZ.camera || CBZ.player) ? { x: SG.x, y: SG.y || 0, z: SG.z, air: !!SG.airborne, end: SG.horizon + 30 } : null;
    const fogFar = (CBZ.scene && CBZ.scene.fog && isFinite(CBZ.scene.fog.far) && CBZ.scene.fog.far > 0)
      ? CBZ.scene.fog.far : (CBZ.cityFogFar || 380);
    const cullOn = CBZ.CONFIG && CBZ.CONFIG.CITY_FAR_CULL !== false && supported;
    const baseR = !cullOn ? 0
      : (mode === "city"
        ? (CBZ.cityCullRadius || 0)
        : (CBZ.cityCullRadius || (CBZ.isMobileDevice ? Math.min(280, fogFar) : 0)));
    const R0 = baseR;
    const RV = R0 ? Math.max((mode === "city" ? SG.far : fogFar) + 30, R0) : 0;
    const covers = mode === "city" ? (CBZ.metroBuiltCovers || null) : null;
    if (!root) return;
    const kids = root.children;
    if (!kids.length) return;
    // amortize: at most ~1/4 of the children measured/tested per sweep → the
    // whole city re-evaluates every ~1s, still far faster than you can drive
    // through a fog wall. Hysteresis (show at R - hysBand()) stops boundary
    // flicker — and the band is DERIVED from this very slice, see hysBand().
    const slice = Math.max(64, Math.ceil(kids.length / 4));
    // measure the viewer BEFORE anything reads hysBand() this tick
    trackViewer(P, now, kids.length, slice);
    if (cutNow) { _jumped = true; _spd = 0; }
    const sweepN = _jumped ? kids.length : slice;
    const RB = R0 ? swapR(SG, R0) : 0;
    if (!R0) {                      // OFF (high tiers / flag) — restore and idle
      restoreAllHid();
      return;
    }
    if (!P) return;
    if (root !== primedRoot) {
      primedRoot = root;
      const t0 = performance.now();
      primeAll(root, P, covers, RV, RB);
      _primeStats.ms = Math.round((performance.now() - t0) * 10) / 10;
      return;
    }
    // First-time measurements are the expensive part (a group pays a Box3
    // subtree walk) — measured 30-50ms hitch-stacks right after a tier drop
    // when ~1000 unmeasured children landed in one sweep. Cap fresh measures
    // per sweep; already-measured children stay full-rate (they're a Map hit).
    // MESHES with a precomputed bounding sphere are O(1) to measure (batch.js
    // computes spheres for every merged tile/shell) — measuring them free of
    // the budget keeps ~1k merged meshes from sitting unculled for ~30s after
    // a build/tier change while the budget crawls to them.
    let freshMeasures = cutNow ? 2000 : _jumped ? 128 : 32;
    const plGrp = CBZ.player && CBZ.player.group;
    for (let n = 0; n < sweepN; n++) {
      cursor = (cursor + 1) % kids.length;
      const o = kids[cursor];
      if (!o || (!o.isMesh && !o.isGroup)) continue;
      // Unmanaged character-model rigs placed directly in arena.root (outside
      // CBZ.cityPeds) carry userData.dynamic=true and otherwise draw lips/hands/
      // shoes from 3-6 km away in flight and downtown. Hide past 280 m (180 m
      // high airborne) and restore cleanly inside 240 m.
      if (o.userData && o.userData.humanScale && !o.userData._pedOwned && o !== plGrp) {
        const hdx = o.position.x - P.x, hdy = (o.position.y || 0) - (P.y || 0), hdz = o.position.z - P.z;
        const hd2 = hdx * hdx + hdy * hdy + hdz * hdz;
        const airHigh = !!(P.air && (P.y || 0) > 140);
        const hLim = airHigh ? 180 : 280;
        if (hd2 > hLim * hLim) {
          if (o.visible) { o.visible = false; hidByUs.add(o); }
        } else if (!airHigh && hd2 < 240 * 240 && hidByUs.has(o)) {
          o.visible = true; hidByUs.delete(o);
        }
        continue;
      }
      // Stream-job containers must NEVER be culled wholesale (terrain, runways,
      // and keepFar bases like Fort Brandt live inside them); drill into their
      // non-terrain direct children instead.
      if (o.name === "stream-job") {
        if (hidByUs.has(o)) { o.visible = true; o._cbzFarcullHid = false; hidByUs.delete(o); }
        if (o.visible && o.children && o.children.length) {
          const bud = { left: freshMeasures };
          judgeStreamChildren(o, P, covers, RV, RB, bud);
          freshMeasures = bud.left;
        }
        continue;
      }
      if (!bounds.has(o)) {
        // plain mesh with a precomputed sphere = O(1); instanced pools pay an
        // O(instances) aggregate scan, so they stay on the budget.
        const cheap = o.isMesh && !o.isInstancedMesh && o.geometry && o.geometry.boundingSphere;
        if (!cheap) {
          if (freshMeasures <= 0) continue;
          freshMeasures--;
        }
      }
      const b = boundsFor(o);
      if (b.dynamic) { if (!b.later) giveBack(o); continue; }
      if (o.userData && o.userData.part && (o.position.x !== b.px || o.position.z !== b.pz)) {
        // a gate that slides along its wall is where it is now, and as far away as the wall (core/slice.js userData.part)
        b.x += o.position.x - b.px; b.z += o.position.z - b.pz; b.px = o.position.x; b.pz = o.position.z;
      } else if (o.position.x !== b.px || o.position.z !== b.pz) {
        // it MOVED — an actor/vehicle, not static city. Blacklist forever and
        // hand visibility back if we were the ones who hid it.
        b.dynamic = true;
        if (hidByUs.has(o)) { o.visible = true; o._cbzFarcullHid = false; hidByUs.delete(o); if (CBZ.metroBuiltSync) CBZ.metroBuiltSync(o, true); }
        continue;
      }
      judge(o, b, P, covers, RV, RB);
    }
  }
  CBZ.onAlways(3.6, sweep);
  /* A CUT IS LOOKED ROUND AT ONCE. He is set down somewhere (city/fitout.js says so) and what was put away there, when it
     was far, is put back before that very picture: the sweep comes four times a second, takes a quarter of the city a time
     when the way was under four hundred metres, and runs before the lens has gone after him. He stood in a diner without
     its walls, the beds of the floor above hanging in the air, for a quarter of a second to a whole one (27 Dec 2026).
     (94.55: the lens is where it will be, and the depths of what stands before it are not yet taken, core/viewscope.js.) */
  let cutNow = false;
  const atCut = CBZ.atCut = CBZ.atCut || [];          // (and who else looks round only a few times a second: lifts, rooms)
  CBZ.farcullCut = function () { cutNow = true; };
  CBZ.onAlways(94.55, function () {
    if (!cutNow) return;
    try { lastSweepAt = 0; sweep(); for (const f of atCut) try { f(); } catch (e) { console.error("[at a cut]", e); } } finally { cutNow = false; }
  });
  /* (from the menu, round where he will stand, after all the others there: what is past
     the fog is neither linked nor drawn beforehand. Primed again in play: he may begin
     elsewhere, and what is measured is measured.) */
  CBZ.farcullAtStart = function () { lastSweepAt = 0; sweep(); primedRoot = null; };
  function mergedCovered(o, covers) {
    if (!covers) return false;
    const ud = o.userData;
    if (!ud) return false;
    // Exact per-building batch-wall ownership (core/batch.js): never blindly
    // assume an 800 m BUILT tile covers hangars, towers, bridges, or airports!
    if (ud._batchTop) return !!covers(ud._batchTop);
    if (ud._batchBldOnly && ud._batchTops && ud._batchTops.length) {
      const tops = ud._batchTops;
      for (let i = 0; i < tops.length; i++) if (!covers(tops[i])) return false;
      return true;
    }
    return false;
  }
  /* WHERE A HOUSE GIVES WAY TO ITS FAR COPY. The copy covers its house whenever the house is not there (city/metro.js BUILT:
     `ready`, not a distance), so on a phone it is the quality's own ring (200 m, 262 at the next setting: past that the trim of
     a real one is under a pixel there, core/quality.js), and no longer sixty metres of houses farther. */
  function swapR(SG, R0) { return CBZ.cityHouseR = CBZ.deviceClass === "phone" ? R0 : Math.max(SG.detail + (CBZ.SIGHT_FADE_BAND || 30) / 2 + 10, R0); }
  const sizeOf = function (b) { return Math.max(2 * b.r, b.tall || 0); };
  // points of the screen a metre is at one metre's distance
  let _pts = 0, _ptsAt = 0;
  function pointsAt() {
    const t = performance.now(); if (_pts && t - _ptsAt < 500) return _pts; _ptsAt = t;
    return _pts = (window.innerHeight || 800) / (2 * Math.tan((CBZ.camera && CBZ.camera.fov || 60) * Math.PI / 360));
  }
  /* NO LONGER OURS TO JUDGE, SO NOT LEFT HIDDEN EITHER. A pool that was put away while it stood in one town and then got places in
     another is measured anew, is too wide to cull, and nobody asked for it again: it was gone for good (the lids of the roof huts). */
  function giveBack(o) {
    if (!hidByUs.has(o)) return;
    hidByUs.delete(o); o._cbzFarcullHid = false;
    if (isCullDown(o)) return;
    unpack(o); o.visible = true; shownAt.set(o, performance.now());
  }
  function judge(o, b, P, covers, RV, RB, parentKeepFar) {
    if (isCullDown(o)) {
      // (it stays noted as packed: rebuilt, it is unpacked before it draws)
      hidByUs.delete(o);
      o._cbzFarcullHid = false;
      return;
    }
    const dx = b.x - P.x, dz = b.z - P.z;
    const nm = o.name || "";
    const isMergedCity = nm === "batch-wall" || nm === "batch-inert";
    const isCovered = !!(covers && o.userData && o.userData.bld && covers(o))
      || !!(isMergedCity && mergedCovered(o, covers));
    const keepFar = !!(parentKeepFar || (o.userData && (o.userData.landmark || o.userData.keepFar)));
    const isPoolSector = !!((o.userData && (o.userData.glassPool || o.userData.masonryPool)) ||
      nm.indexOf("glassPool") === 0 || nm.indexOf("masonryPool") === 0);
    // While airborne, measure true 3D distance above the object's top so cruising
    // at 1,750 m directly above a district uses its metro HLOD instead of drawing
    // ground-level walls, motel interiors, bunker dugouts, and street props.
    const topY = Math.max(35, Math.min(280, b.maxY || 40));
    const dy = (P.air && P.y > 70) ? Math.max(0, P.y - topY) : 0;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - b.r;   // nearest possible point
    // (RV: see above. Ground holds everything to fog's end; airborne keeps
    // terrain/sea/mountains/metro HLOD/impostors/keepFar bases to 11 km, while
    // capping tiny props and indoor clutter so 30 cm props don't draw from 4 km.)
    let R = isCovered ? Math.min(RV, RB) : RV;
    const dd = CBZ.drawEnd ? CBZ.drawEnd(o) : o.userData && o.userData.drawDist;
    if (dd > 0) {
      R = Math.min(R, dd);
    } else if (P.air && isPoolSector) {
      R = Math.min(R, Math.max(RB + 60, CBZ.cityCullRadius || 0));
    } else if (P.air && !isCovered && !keepFar) {
      const isTinyOrIndoor = b.r < 22 || nm === "hmRoom" || nm === "cityMotel" ||
        nm === "casino-fixtures" || nm === "harbour-office-fitout" || nm === "breakable-glass" ||
        nm === "house-numbers" || nm.indexOf("bunker-") === 0 || nm.indexOf("stunt-ramp") === 0;
      // (WHAT IT IS ON THE SCREEN, NOT HOW WIDE IT STANDS: a water tower thirty metres high, a church, a school
      // are not 22 m across, and stood there at once from 520 m, twenty points tall. A thing goes when it is
      // under two points, whoever is resident out to the end of the air; what is indoors goes at 520)
      const highAir = P.y > 120;
      const small = b.r < 22 && (CBZ.FRONTIER || b.tall > 14) && nm !== "hmRoom" && nm !== "cityMotel" && nm !== "casino-fixtures" && nm !== "harbour-office-fitout" && nm !== "breakable-glass" && nm !== "house-numbers" && nm.indexOf("bunker-") !== 0;
      if (small) R = Math.min(P.end || R, Math.max(highAir ? Math.min(RB, 360) : Math.max(RB, 520), sizeOf(b) * pointsAt() / 2));
      else if (isTinyOrIndoor) R = Math.min(R, highAir ? Math.min(RB, 300) : Math.max(RB, 520));
      else if (b.r <= 120) R = Math.min(R, Math.max(1800, b.r * 24));
      else R = Math.min(R, Math.max(3600, b.r * 20));
    }
    const H = hysBand();
    if (d > R + H) {
      // no `!hidByUs.has(o)` guard: if another system handed visibility back
      // (a quality tier restoring the masonry veneer), the sweep must be able
      // to re-take it, or the object stays drawn forever while the set still
      // claims we own it. Re-adding to a Set is free.
      if (o.visible) {
        o.visible = false;
        o._cbzFarcullHid = true;
        hidByUs.add(o);
        if (o.userData && o.userData.bld) syncBatchWalls(o, false);
        if (CBZ.metroBuiltSync) CBZ.metroBuiltSync(o, false);
      }
      if (CBZ.isMobileDevice && !compacted.has(o)) compactNotUp(o);
      // Desktop skips GPU eviction + readbacks so Metal/D3D never stalls on
      // getBufferSubData; mobile evicts far city buffers to stay under VRAM cap.
      if (CBZ.isMobileDevice && d > R + H + EVICT && hidByUs.has(o) && !evicted.has(o)) evict(o);
    } else if (d < R) {
      // userData.cullLocked = "another system wants this hidden at this
      // quality tier" (city/buildings.js's masonry veneer is dropped whole at
      // tier 0). Re-showing on approach would override that owner. Culling it
      // is still fine — hidden is hidden.
      unpack(o);        // a packed eviction comes back to full size before it can draw
      if (hidByUs.has(o) && !isCullDown(o)) {
        o.visible = true;
        o._cbzFarcullHid = false;
        hidByUs.delete(o);
        shownAt.set(o, performance.now());
      }
      if (o.visible && o.userData && o.userData.bld && !isCullDown(o)) syncBatchWalls(o, true);
      if (o.visible && isCovered && CBZ.metroBuiltSync && !isCullDown(o)) CBZ.metroBuiltSync(o, true);
    } else {
      if (o.visible && isCovered && CBZ.metroBuiltSync && !isCullDown(o)) CBZ.metroBuiltSync(o, true);
    }
  }
  /* ADOPT: judge a group the moment it joins the root (a streamed job just
     built or re-attached, core/citystream.js), before any frame draws it.
     The streamer builds 6 s ahead of a car, far past the fog: unjudged, such
     a group was drawn (and its buffers uploaded) on its first frame as pure
     fog colour, hidden by the next sweep, and its GPU-only buffers were then
     READ BACK for eviction, to be uploaded again on approach. Judged at
     once, it is never drawn or uploaded until it comes within the fog.
     (On the desktop stream-job groups are not evicted: the streamer parks
     and frees them itself, past the keep circle, and the read-back is churn.
     A phone evicts them as before: its GPU memory is the budget, +6% on the
     drive in the paired A/B without it.) */
  CBZ.farcullAdopt = function (o) {
    const g = CBZ.game, root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (!o || !root || o.parent !== root || !g || g.mode !== "city") return;
    if (!(CBZ.CONFIG && CBZ.CONFIG.CITY_FAR_CULL !== false) || !(CBZ.cityCullRadius > 0)) return;
    if (!o.isMesh && !o.isGroup) return;
    const SG = CBZ.sight();
    const R0 = CBZ.cityCullRadius;
    const RV = Math.max(SG.far + 30, R0);
    const RB = swapR(SG, R0);
    o.updateWorldMatrix(true, true);
    const P = { x: SG.x, y: SG.y || 0, z: SG.z, air: !!SG.airborne, end: SG.horizon + 30 };
    const covers = CBZ.metroBuiltCovers || null;
    if (o.name === "stream-job") {
      if (o.children && o.children.length) judgeStreamChildren(o, P, covers, RV, RB, null);
      return;
    }
    const b = boundsFor(o);
    if (b.dynamic) return;
    judge(o, b, P, covers, RV, RB);
  };

  /* ==================================================================
     SCENERY POOLS ARE DEALT INTO CELLS (2026-09-28, the "too many trees"
     wave).

     MEASURED (Metal GPU headless, Medium tier, Gang City spawn): 5.5 M of
     the 9.6 M triangles in a frame were trees, drawn whatever the camera
     looked at, and the shadow casters among them (Redhollow's mature wood,
     Mount Mercy's crowns: 1.5 M) went into every sun-map refresh as well.
     r128 tests an InstancedMesh by its prototype's sphere, so every forest
     pool is built `frustumCulled = false`.

     core/instcull.js makes every InstancedMesh cullable by the union box of
     its instances, for every camera. That is exact, but a pool is as big as
     its builder made it: continent.js deals the backcountry in 1.6 km
     chunks, Redhollow is one pool per species for the whole biome, and a box
     that size meets almost any frustum. So each scenery pool is re-dealt,
     once, into CELL-sized children: the same geometry and material, the
     same instance matrices and colours, split by position. Each cell's box
     is then tight, and the view and the sun draw only the cells they can
     see. No pixel changes.

     The original pool object stays exactly where it was, matrices and all,
     as the cells' parent: every reference other code holds (collider refs,
     continent.js's chunk disc toggling `.visible`, tier code flipping
     `castShadow`) still points at the thing it always did. It is taken off
     the draw list with layers (mask 0; children keep their own), and ray
     hits on a cell come back as hits on the original pool with the original
     instance index. Kept honest every second: flags are mirrored onto the
     cells; a pool that rewrites its matrices or colours or changes count or
     geometry is re-dealt; one that keeps doing it is an actor pool, not
     scenery, and is handed back whole.
  ================================================================== */
  const CELL = 600;                    // metres: the widest a cell may be (420/700/1000 measured: same GPU, fewer calls wider)
  const CELL_MIN = 48;                 // ...unless it is already this sparse
  // A pool that casts shadows is dealt finer: the sun's box is ~300 m across,
  // and a caster cell that clips it sends every tree it holds to the shadow map.
  const CELL_CASTER = 240;
  const splitPools = new Set();
  const HIDDEN_LAYER_MASK = 0;
  const _cellSphereC = new THREE.Vector3();
  // What the BUILDER set. core/instcull.js turns InstancedMesh.frustumCulled
  // into an accessor that answers true for any pool it can bound, and keeps
  // the owner's own value in _cbzFrustumCulled.
  function ownerCulled(o) { return o._cbzFrustumCulled !== undefined ? o._cbzFrustumCulled : o.frustumCulled; }
  function scenic(o) {
    const ud = o.userData || {};
    return !!(ud.vegetationLayer || ud.forestBelt || ud.sceneryScale || ud.terrain);
  }
  function cellRaycast(raycaster, hits) {
    const pool = this.userData.cellOf;
    const before = hits.length;
    THREE.InstancedMesh.prototype.raycast.call(this, raycaster, hits);
    const map = this.userData.cellIndex;
    for (let i = before; i < hits.length; i++) {
      const h = hits[i];
      h.object = pool;
      if (h.instanceId != null) h.instanceId = map[h.instanceId];
    }
  }
  function syncFlags(o) {
    const cells = o.userData.cells;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      c.material = o.material;
      c.castShadow = o.castShadow;
      c.receiveShadow = o.receiveShadow;
      if (c.customDepthMaterial !== o.customDepthMaterial) c.customDepthMaterial = o.customDepthMaterial;
      if (c.customDistanceMaterial !== o.customDistanceMaterial) c.customDistanceMaterial = o.customDistanceMaterial;
      c.renderOrder = o.renderOrder;
    }
  }
  function unsplit(o) {
    const cells = o.userData.cells || [];
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      o.remove(c);
      if (c._cbzFogHid === true) { c._cbzFogHid = false; if (!c._cbzScopeHidden && !c._cbzFarcullHid) c.visible = true; }
    }
    o.userData.cells = null;
    o.userData.cellSplit = 0;
    o.layers.mask = o.userData.cellLayerMask == null ? 1 : o.userData.cellLayerMask;
    splitPools.delete(o);
  }
  const _fcProtoSpheres = new WeakMap();
  function fcProtoSphere(o) {
    const g = o.geometry;
    const m = o.material;
    if (m && !Array.isArray(m) && m.userData && m.userData.cbzInstanceBounded === true) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      return g.boundingSphere;
    }
    const pos = g && g.attributes && g.attributes.position;
    if (!pos || !pos.count) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      return g.boundingSphere;
    }
    let ps = _fcProtoSpheres.get(pos);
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
    _fcProtoSpheres.set(pos, ps);
    return ps;
  }
  function split(o) {
    const n = o.count | 0, g = o.geometry;
    const a = o.instanceMatrix.array, col = o.instanceColor ? o.instanceColor.array : null;
    const ps = fcProtoSphere(o);
    // THE DEAL: a k-d split on the instance positions, longer axis at the
    // median, until a cell is no wider than CELL or holds no more than
    // 2 x CELL_MIN trees. A dense wood comes out as CELL-sized blocks; a
    // sparse scatter (forty rocks across the country) stays a few big cells
    // instead of forty one-rock draw calls.
    const all = new Array(n);
    for (let i = 0; i < n; i++) all[i] = i;
    const groups = [], W = o.castShadow ? CELL_CASTER : CELL;
    (function deal(idx) {
      let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
      for (let j = 0; j < idx.length; j++) {
        const q = idx[j] * 16, x = a[q + 12], z = a[q + 14];
        if (x < mnx) mnx = x; if (x > mxx) mxx = x;
        if (z < mnz) mnz = z; if (z > mxz) mxz = z;
      }
      const wx = mxx - mnx, wz = mxz - mnz;
      if ((wx <= W && wz <= W) || idx.length <= CELL_MIN * 2) { groups.push(idx); return; }
      const off = wx >= wz ? 12 : 14;
      idx.sort(function (p, q) { return a[p * 16 + off] - a[q * 16 + off]; });
      const h = idx.length >> 1;
      deal(idx.slice(0, h)); deal(idx.slice(h));
    })(all);
    const cells = [];
    groups.forEach(function (idx) {
      const m = idx.length;
      const im = new THREE.InstancedMesh(g, o.material, m);
      const dst = im.instanceMatrix.array;
      const cc = col ? new Float32Array(m * 3) : null;
      // the cell's sphere: prototype sphere centre through each instance
      // matrix, radius = prototype radius x that instance's largest scale
      let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1e9, mxy = -1e9, mxz = -1e9;
      const cs = new Array(m * 4);
      for (let j = 0; j < m; j++) {
        const q = idx[j] * 16;
        for (let k = 0; k < 16; k++) dst[j * 16 + k] = a[q + k];
        if (cc) { const s = idx[j] * 3; cc[j * 3] = col[s]; cc[j * 3 + 1] = col[s + 1]; cc[j * 3 + 2] = col[s + 2]; }
        const cx = ps.center.x, cy = ps.center.y, cz = ps.center.z;
        const x = a[q] * cx + a[q + 4] * cy + a[q + 8] * cz + a[q + 12];
        const y = a[q + 1] * cx + a[q + 5] * cy + a[q + 9] * cz + a[q + 13];
        const z = a[q + 2] * cx + a[q + 6] * cy + a[q + 10] * cz + a[q + 14];
        const s = Math.max(Math.hypot(a[q], a[q + 1], a[q + 2]), Math.hypot(a[q + 4], a[q + 5], a[q + 6]), Math.hypot(a[q + 8], a[q + 9], a[q + 10]));
        const r = ps.radius * s;
        cs[j * 4] = x; cs[j * 4 + 1] = y; cs[j * 4 + 2] = z; cs[j * 4 + 3] = r;
        if (x - r < mnx) mnx = x - r; if (x + r > mxx) mxx = x + r;
        if (y - r < mny) mny = y - r; if (y + r > mxy) mxy = y + r;
        if (z - r < mnz) mnz = z - r; if (z + r > mxz) mxz = z + r;
      }
      _cellSphereC.set((mnx + mxx) / 2, (mny + mxy) / 2, (mnz + mxz) / 2);
      let R = 0;
      for (let j = 0; j < m; j++) {
        const d = Math.hypot(cs[j * 4] - _cellSphereC.x, cs[j * 4 + 1] - _cellSphereC.y, cs[j * 4 + 2] - _cellSphereC.z) + cs[j * 4 + 3];
        if (d > R) R = d;
      }
      if (cc) im.instanceColor = new THREE.InstancedBufferAttribute(cc, 3);
      im.instanceMatrix.needsUpdate = true;
      im.name = o.name;
      // Culling is core/instcull.js's: it bounds the cell by its own
      // instances. The owner value stays what the scenery builders set.
      im.frustumCulled = false;
      im.matrixAutoUpdate = false;
      im.matrixWorldNeedsUpdate = true;    // one world multiply under the (frozen) pool, then static
      im.userData = {
        cellOf: o, cellIndex: idx, sphere: new THREE.Sphere(_cellSphereC.clone(), R),
        vegetationLayer: o.userData.vegetationLayer, sceneryScale: o.userData.sceneryScale,
      };
      im.raycast = cellRaycast;
      cells.push(im);
      o.add(im);
    });
    o.userData.cells = cells;
    o.userData.cellSplit = cells.length;
    o.userData.cellStamp = { iv: o.instanceMatrix.version, cv: o.instanceColor ? o.instanceColor.version : -1, n: n, g: g };
    // the mask the pool draws with when whole. 0 is the fog-reach pass's
    // (below: past the fog, held back by layers), never the pool's own:
    // recorded, unsplit() put it back, and a pool parked and brought back
    // (a forest chunk built at boot, when the player returns) drew nothing
    // until it was dealt into cells again
    if (o.userData.cellLayerMask == null) o.userData.cellLayerMask = o.layers.mask || 1;
    o.layers.mask = HIDDEN_LAYER_MASK;
    syncFlags(o);
    splitPools.add(o);
  }
  /* Dealing ~430 pools (~136k instances) takes a noticeable slice of a
     frame, so it is done under a per-frame BUDGET from a queue: the first
     second of play never hitches for it, and a pool simply draws the old
     way until its turn comes. */
  const SPLIT_BUDGET_MS = CBZ.isMobileDevice ? 6 : 16;
  const queue = [];
  let lastPoolScan = 0, scannedKids = -1, scannedRoot = null;
  let cellsOn = true;                   // tools' in-page A/B handle only (CBZ.sceneryCells.set)
  function honest(root) {
    // a rebuilt city is a new root: let go of the old one's pools
    if (root !== scannedRoot && splitPools.size) splitPools.forEach(unsplit);
    // keep the split pools honest (cheap: a handful of number compares each)
    splitPools.forEach(function (o) {
      const st = o.userData.cellStamp;
      if (o.parent !== root) { unsplit(o); return; }
      if (o.instanceMatrix.version !== st.iv || (o.instanceColor ? o.instanceColor.version : -1) !== st.cv ||
          (o.count | 0) !== st.n || o.geometry !== st.g) {
        unsplit(o);
        o.userData.cellResplits = (o.userData.cellResplits || 0) + 1;
        if (o.userData.cellResplits <= 3) queue.push(o);
        return;
      }
      syncFlags(o);
    });
  }
  function scan(root) {
    // Cells only pay off when something culls them: core/instcull.js. Without
    // it they would be the same triangles in more draw calls.
    if (!root || !THREE.InstancedMesh.cbzCull) return;
    if (root === scannedRoot && root.children.length === scannedKids) return;
    if (root !== scannedRoot) queue.length = 0;
    scannedRoot = root; scannedKids = root.children.length;
    const kids = root.children;
    for (let i = 0; i < kids.length; i++) {
      const o = kids[i];
      if (!o.isInstancedMesh || ownerCulled(o) !== false || splitPools.has(o) || queue.indexOf(o) >= 0) continue;
      if (!scenic(o) || (o.userData && o.userData.dynamic) || (o.userData.cellResplits || 0) > 3) continue;
      if ((o.count | 0) < 8 || !o.instanceMatrix || o.geometry.morphAttributes.position) continue;
      queue.push(o);
    }
    // Split heaviest pools (e.g. backcountry-rocks 467k tris) FIRST so they
    // start frustum/reach-culling on frame 1 instead of waiting behind 300 tiny pools.
    if (queue.length > 1) {
      queue.sort(function (a, b) {
        const ga = a.geometry, gb = b.geometry;
        const ta = (a.count | 0) * (ga && ga.index ? ga.index.count : (ga && ga.attributes.position ? ga.attributes.position.count : 0));
        const tb = (b.count | 0) * (gb && gb.index ? gb.index.count : (gb && gb.attributes.position ? gb.attributes.position.count : 0));
        return tb - ta;
      });
    }
  }
  function drain(budgetMs) {
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < budgetMs) {
      const o = queue.shift();
      if (o.parent === scannedRoot && !splitPools.has(o)) split(o);
    }
  }
  CBZ.onAlways(3.59, function () {
    if (!cellsOn) return;
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    const now = performance.now();
    // On a newly mounted city root, scan immediately instead of waiting 1 s
    // while 300+ unsplit forest pools submit millions of off-screen triangles.
    const freshRoot = !!(root && root !== scannedRoot);
    if (freshRoot || now - lastPoolScan >= 1000) {
      lastPoolScan = now;
      honest(root);
      scan(root);
    }
    drain(freshRoot ? (CBZ.isMobileDevice ? 14 : 45) : SPLIT_BUDGET_MS);
  });

  CBZ.sceneryCells = {
    audit: function () {
      let pools = 0, cells = 0, instances = 0;
      const byName = Object.create(null);
      splitPools.forEach(function (o) {
        pools++; cells += o.userData.cellSplit; instances += o.count;
        const k = o.name || "?", r = byName[k] || (byName[k] = { pools: 0, cells: 0, instances: 0 });
        r.pools++; r.cells += o.userData.cellSplit; r.instances += o.count;
      });
      return { on: cellsOn, cell: CELL, min: CELL_MIN, pools: pools, queued: queue.length, cells: cells, instances: instances, byName: byName };
    },
    // IN-PAGE A/B for tools (the way core/instcull.js exposes `on`): applied
    // at once, so a probe can time both sides in the same world, same frame.
    set: function (o) {
      o = o || {};
      // off = the pools draw themselves again and their cells stand aside
      // (no re-deal either way, so flipping costs microseconds)
      if (o.on != null && !!o.on !== cellsOn) {
        cellsOn = !!o.on;
        splitPools.forEach(function (p) {
          p.layers.mask = cellsOn ? HIDDEN_LAYER_MASK : p.userData.cellLayerMask;
          for (let i = 0; i < p.userData.cells.length; i++) {
            const c = p.userData.cells[i];
            c.visible = cellsOn && c._cbzFogHid !== true && !c._cbzScopeHidden && !c._cbzFarcullHid;
          }
        });
      }
      if (cellsOn && queue.length) drain(1e9);
      return cellsOn;
    },
  };

  /* ==================================================================
     CBZ.farcullAudit() — WHAT IS EXEMPT FROM DISTANCE CULLING, AND WHY.

     The ghost city was not a coordinate bug: it was a shell that culled
     and a window that did not. Two numbers therefore have to be visible
     together, or a "fix" that simply stops drawing something passes.

       poolsExempt — pooled facade geometry (glass panes, interior sky/
                     mullion strips, masonry veneer) that boundsFor marks
                     dynamic, i.e. can never be dropped with the wall it
                     is stuck to. MUST BE 0.
       unproxied   — buildings with no far copy in the metro HLOD
                     (city/metro.js BUILT), so past the cull radius they
                     leave nothing but their fittings. MUST BE 0.
       shells/lots/proxied/pools are printed BESIDE them so neither can
       be zeroed by building or drawing less.

     Pure read: it measures through the same boundsFor the sweep uses, so
     it cannot disagree with the live behaviour. NOT YET PINNED — whoever
     runs it first writes the numbers into CLAUDE.md (do not repeat the
     propUseAudit mistake of pinning a guess).
  ================================================================== */
  CBZ.farcullForget = function (root) {
    if (!root) return 0;
    const dead = new Set();
    root.traverse(function (c) {
      dead.add(c);
      hidByUs.delete(c);
      bounds.delete(c);
      evicted.delete(c);
      compacted.delete(c);
      shownAt.delete(c);
      splitPools.delete(c);
    });
    if (queue.length) {
      let w = 0;
      for (let i = 0; i < queue.length; i++) if (!dead.has(queue[i])) queue[w++] = queue[i];
      queue.length = w;
    }
    return dead.size;
  };

  CBZ.farcullAudit = function () {
    const A = CBZ.city && CBZ.city.arena;
    const root = A && A.root;
    const air = (CBZ.detailKit && CBZ.detailKit.airLOD) ? CBZ.detailKit.airLOD() : null;
    const out = {
      radius: CBZ.cityCullRadius || 0, hidden: hidByUs.size,
      // the derived show/hide band and the viewer speed it came from — a band
      // stuck at 20 while `viewerSpd` is 150 is the flicker, visible as a number
      hysBand: Math.round(hysBand()), viewerSpd: Math.round(_spd), retestSec: Math.round(_retest * 100) / 100,
      // world-pool dressing suppressed at altitude (the fittings-without-walls
      // ghost); null when world/detail_kit.js is absent
      dressingAloft: air ? !!air.aloft : null,
      shells: 0, lots: 0, proxied: 0, unproxied: 0,
      pools: 0, poolsExempt: 0, poolsIdle: 0, worldPools: 0,
    };
    if (!root) return out;
    const shells = (root.userData && root.userData.shells) || [];
    out.shells = shells.length;
    let lots = (A.lots || []);
    if (A.annex && Array.isArray(A.annex.lots)) lots = lots.concat(A.annex.lots);
    out.lots = lots.length;
    // A building is "proxied" when its far copy in the metro HLOD (city/metro.js
    // BUILT) is matched to its group: an identity test, not a coordinate one.
    const covers = CBZ.metroBuiltCovers || function () { return false; };
    const all = [];
    for (let i = 0; i < lots.length; i++) if (lots[i] && lots[i].building) all.push(lots[i].building);
    for (let i = 0; i < shells.length; i++) all.push(shells[i]);
    const seenB = new Set();
    for (let i = 0; i < all.length; i++) {
      const b = all[i];
      if (!b || b.park || !b.group || seenB.has(b.group)) continue;
      if (!(+b.w > 1 && +b.d > 1 && +b.h > 1)) continue;
      seenB.add(b.group);
      if (covers(b.group)) out.proxied++; else out.unproxied++;
    }
    // pooled facade geometry: buildings.js tags every one of its pools.
    // A pool at count 0 submits nothing (the warm night panes by day), so it
    // cannot ghost anything and is reported apart rather than failing the gate.
    const kids = root.children;
    for (let i = 0; i < kids.length; i++) {
      const o = kids[i];
      if (!o || !o.isInstancedMesh) continue;
      const ud = o.userData || {};
      if (!(ud.glassPool || ud.masonryPool)) { if (!ud.dynamic) out.worldPools++; continue; }
      if (!(o.count | 0)) { out.poolsIdle++; continue; }
      out.pools++;
      if (boundsFor(o).dynamic) out.poolsExempt++;
    }
    return out;
  };

  // tier changed → new radius applies next sweep; if it WIDENED, groups past
  // the old radius but inside the new one re-show within a second via the
  // rolling cursor. Nothing to do here beyond an immediate restore when OFF.
  if (CBZ.onQualityChange) CBZ.onQualityChange(function () {
    if (!(CBZ.cityCullRadius || 0)) restoreAllHid();
  });

  /* ---- FOG REACH (phones and tablets only) --------------------------------
     MEASURED 2026-09-27 (tools/ipad-perf.mjs, Gang City spawn, iPad viewport):
     8.7 M triangles a frame at the Fast tier, and ~6 M of them were scenery
     pools that are NEVER frustum-culled (backcountry forest chunks, Redhollow
     crowns and wood, scatter rocks): r128 tests an InstancedMesh by its
     prototype's sphere, so every such pool is `frustumCulled = false` and
     draws in full from anywhere in the country. The farcull sweep above
     exempts them (terrain-flagged, r > 400), and continent.js's forest disc
     keeps chunks out to 3.5 km whatever the fog says.
     On a desktop that is a fair price for a horizon. On a tablet at the Fast
     tier the fog ends at 560 m, and a low tree 1.5 km away is fog colour that
     still costs its whole vertex pass, every frame, in the main pass and the
     shadow pass. So here a scenery pool (or cell) whose NEAREST point is past
     the eye's fog (core/sight.js: the airborne range once the eye is up) is
     removed from rendering via layers (never .visible, which the owners and
     the tier gates own), and put back before it comes within reach. Mountains
     are plain meshes and are left to their own tier gates. */
  /* EVERY DEVICE (2026-10-14). It was phones and tablets only, on the
     belief that a desktop pool past the fog was "a fair price for a
     horizon". Past `reach` there is no horizon to pay for: every pixel of a
     pool there is fog.color (core/sight.js), on any device. On the desktop
     it takes only pools whose material takes the plain scene fog, so its
     picture is exactly the old one; phones and tablets keep the rule they
     shipped with (every scenery pool: a tree's foot decal and mulch go with
     the tree, which the fog has already taken, and the far street-light
     pools with them).
     A PHONE IN THE AIR (2026-12-20) is the one eye whose `reach` is not its
     fog: its air goes on to sight's `horizon` (core/sight.js, THE AIR FROM
     A HEIGHT) while `reach` stays what a phone can stand as itself. There a
     pool past `reach` is held back as that budget, in clear air, and the
     far forms (plate, far tiles, far copies, impostors) are the picture. */
  function reachSafe(o) {
    if (CBZ.isMobileDevice) return true;
    // Small ground clutter (rocks, bushes, scrub) is sub-pixel past 620 m even
    // when its material carries terrainFogScale; allow reach-cull so 2,596
    // continent-wide backcountry stones don't draw 467k tris from 6 km away.
    const ud = o.userData || {};
    const nm = (o.name || "") + " " + (ud.vegetationLayer || "");
    if (CLUTTER_REACH_RE.test(nm)) return true;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m) return true;
    return !(m.fog === false || m.isShaderMaterial || (m.userData && m.userData._cbzFogScaled));
  }
  const CLUTTER_REACH_RE = /thicket|bush|rock|canopy-lower|subcanopy|scrub|krummholz|undergrowth/i;
  const FURNISH_REACH_RE = /loose:furnish:|taskChair|officeChair/i;
  function poolReachFor(o, baseReach) {
    const ud = o.userData || {};
    const nm = (o.name || "") + " " + (ud.vegetationLayer || "");
    if (FURNISH_REACH_RE.test(nm)) {
      return Math.min(baseReach, ud.drawDist || (CBZ.isMobileDevice ? 120 : 260));
    }
    if (CLUTTER_REACH_RE.test(nm)) {
      return Math.min(baseReach, CBZ.isMobileDevice ? 460 : 900);      // (a bush of a metre and a half went at 320 m, before the haze had it)
    }
    // Metro street trees (4 m tall) are sub-pixel past ~1.85 km and the ground
    // farCityMap already paints parks/lawns green; capping their 3D reach keeps
    // 4.5M tris of distant Karvel/Kingsport/Goldspire street trees from drawing
    // from 4-11 km away during high-altitude flight.
    if (ud.vegetationLayer === "metro") {
      return Math.min(baseReach, CBZ.isMobileDevice ? 900 : 1850);
    }
    return baseReach;
  }
  {
    const reachHidden = new Set();
    let reachT = 0, reachRoot = null, reachCamX = 1e9, reachCamY = 1e9, reachCamZ = 1e9;
    const reachStat = { cands: 0, reach: 0, camY: 0 };
    // Own measurement, not viewscope's subtreeSphere: that one marks anything
    // wider than 400 m unscopeable, which is every forest chunk (1.6 km).
    // Instanced pools are measured over their instances (r128 only knows the
    // prototype), cached until the pool rewrites its matrices.
    const reachBounds = new WeakMap();
    const _rv = new THREE.Vector3();
    function reachSphere(o) {
      let b = reachBounds.get(o);
      if (b && (b.moving || b.iv == null || !o.instanceMatrix || o.instanceMatrix.version === b.iv)) return b;
      // A pool that keeps rewriting its matrices is actors (crowd, instanced
      // peds, traffic), not scenery: after three rewrites it is left alone.
      const rewrites = b ? (b.rewrites || 0) + 1 : 0;
      if (rewrites > 3) { b.moving = true; return b; }
      b = { x: 0, y: 0, z: 0, r: 0, iv: null, ok: false, rewrites: rewrites, moving: false };
      try {
        const g = o.geometry;
        if (o.isInstancedMesh) {
          const a = o.instanceMatrix && (CBZ.held && CBZ.held.peek(o.instanceMatrix) || o.instanceMatrix.array), n = o.count | 0;
          if (a && n) {
            let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9, mnz = 1e9, mxz = -1e9, maxS = 0;
            for (let i = 0; i < n; i++) {
              const q = i * 16, x = a[q + 12], y = a[q + 13], z = a[q + 14];
              if (x < mnx) mnx = x; if (x > mxx) mxx = x;
              if (y < mny) mny = y; if (y > mxy) mxy = y;
              if (z < mnz) mnz = z; if (z > mxz) mxz = z;
              const s = Math.max(Math.hypot(a[q], a[q + 1], a[q + 2]), Math.hypot(a[q + 4], a[q + 5], a[q + 6]), Math.hypot(a[q + 8], a[q + 9], a[q + 10]));
              if (s > maxS) maxS = s;
            }
            const ps = fcProtoSphere(o);
            const proto = (ps ? ps.radius : 2) * (maxS || 1);
            b.x = (mnx + mxx) / 2 + o.position.x; b.y = (mny + mxy) / 2 + o.position.y; b.z = (mnz + mxz) / 2 + o.position.z;
            b.r = Math.hypot(mxx - mnx, mxy - mny, mxz - mnz) * 0.5 + proto;
            b.iv = o.instanceMatrix.version; b.ok = true;
          }
        } else if (g) {
          if (!g.boundingSphere) g.computeBoundingSphere();
          const s = g.boundingSphere;
          if (s) {
            _rv.copy(s.center).applyMatrix4(o.matrixWorld);
            b.x = _rv.x; b.y = _rv.y; b.z = _rv.z;
            b.r = s.radius * Math.max(Math.abs(o.scale.x), Math.abs(o.scale.y), Math.abs(o.scale.z), 1); b.ok = true;
          }
        }
      } catch (e) { b.ok = false; }
      reachBounds.set(o, b);
      return b;
    }
    function endAt(o, lim) {
      const L = o.userData.cells; if (o.userData.softEnd !== lim) { o.userData.softEnd = lim; CBZ.softEdge(o.material); }
      if (L) for (let k = 0; k < L.length; k++) if (L[k].userData.softEnd !== lim) L[k].userData.softEnd = lim;
    }
    function restoreReach() {
      reachHidden.forEach(function (o) {
        if (o._cbzFogHid === true) {
          o._cbzFogHid = false;
          if (!o._cbzScopeHidden && !o._cbzFarcullHid) o.visible = true;
        }
      });
      reachHidden.clear();
    }
    CBZ.onAlways(3.61, reachPass);
    atCut.push(function () { reachT = -1e9; reachPass(); });
    function reachPass() {
      const g = CBZ.game, root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
      const now = performance.now();
      const rootChanged = root !== reachRoot;
      const cam = CBZ.camera, fog = CBZ.scene && CBZ.scene.fog;
      const movedFar = !cam || Math.hypot(cam.position.x - reachCamX, cam.position.y - reachCamY, cam.position.z - reachCamZ) > 10;
      if (!rootChanged && now - reachT < (movedFar ? 300 : 900)) return;
      reachT = now;
      if (rootChanged && reachHidden.size) restoreReach();
      reachRoot = root;
      if (!g || g.mode !== "city" || !root || !cam || (CBZ.CONFIG && CBZ.CONFIG.MOBILE_FOG_REACH === false)) {
        if (reachHidden.size) restoreReach();
        return;
      }
      reachCamX = cam.position.x; reachCamY = cam.position.y; reachCamZ = cam.position.z;
      // core/sight.js: the fog this eye has (the airborne range once it is
      // up). Past it a pool is fog colour; the height fog's floor leaves a
      // tall hill a trace of contrast there, which is the terrain's (never
      // held back), not a pool's.
      const reach = CBZ.sight().reach;
      const kids = root.children;
      let cands = 0, freshBudget = cutNow ? 1000 : 16;
      const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
      const hold = function (o, b, lim) {
        cands++;
        const d = Math.hypot(b.x - cx, b.y - cy, b.z - cz) - b.r;
        if (d > lim) {
          if (o._cbzFogHid !== true && o.visible !== false && !o._cbzScopeHidden && !o._cbzFarcullHid) {
            o._cbzFogHid = true;
            o.visible = false;
            reachHidden.add(o);
          }
        } else if (o._cbzFogHid === true) {
          o._cbzFogHid = false;
          reachHidden.delete(o);
          if (!o._cbzScopeHidden && !o._cbzFarcullHid) o.visible = true;
        }
      };
      for (let i = 0; i < kids.length; i++) {
        const o = kids[i];
        const ud = o.userData;
        const isSplit = !!(ud && ud.cellSplit && ud.cells);
        if (!isSplit && !(o.isInstancedMesh || (ud && (ud.vegetationLayer || ud.sceneryScale)))) continue;
        // Skip cheap checks BEFORE reachSafe / poolReachFor regexes.
        if (o.visible === false && o._cbzFogHid !== true) continue;
        if (!isSplit && o.frustumCulled !== false && !o.isInstancedMesh) continue;   // r128 already culls it
        if (ud && ud.dynamic) continue;
        // A pool dealt into frustum cells (above) is held back cell by cell:
        // its own layer mask is the split's, never this pass's.
        if (!reachSafe(o)) continue;
        const lim = poolReachFor(o, reach);
        // (a rock of three metres, a bush, a street tree eight pixels tall: cells of them came and went whole. Each dissolves before it)
        if (lim < reach && lim > 200 && o.isInstancedMesh && CBZ.softEdge) endAt(o, lim);
        if (isSplit) {
          if (reachHidden.has(o)) {
            if (o._cbzFogHid === true) { o._cbzFogHid = false; if (!o._cbzScopeHidden && !o._cbzFarcullHid) o.visible = true; }
            reachHidden.delete(o);
          }
          if (!cellsOn) continue;
          for (let k = 0; k < ud.cells.length; k++) {
            const c = ud.cells[k], s = c.userData.sphere;
            // (the cell's sphere in world space, kept with it: no object per cell per pass)
            const w = c.userData._reachS || (c.userData._reachS = { x: 0, y: 0, z: 0, r: 0 });
            w.x = s.center.x + o.position.x; w.y = s.center.y + o.position.y; w.z = s.center.z + o.position.z; w.r = s.radius;
            hold(c, w, lim);
          }
          continue;
        }
        if (!reachBounds.has(o)) { if (freshBudget <= 0) continue; freshBudget--; }
        const b = reachSphere(o);
        if (!b.ok || b.moving) continue;
        hold(o, b, lim);
      }
      reachStat.cands = cands; reachStat.reach = reach; reachStat.camY = cam.position.y;
    }
    CBZ.fogReachAudit = function () { return { hidden: reachHidden.size, candidates: reachStat.cands, reach: Math.round(reachStat.reach), camY: Math.round(reachStat.camY) }; };
  }
})();
