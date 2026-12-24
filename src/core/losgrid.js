/* ============================================================
   core/losgrid.js — broadphase for raycasts against CBZ.losBlockers.

   WHY: CBZ.losBlockers holds ~17k wall meshes. Every occlusion/LOS test
   (camera occluders, clearLineOfFire's THREE passes, guard vision, cop
   shoot-checks, rain-roof probes…) called raycaster.intersectObjects(blk)
   which walks ALL ~17k meshes per call — measured at 6-8ms per frame for
   the camera alone and ~20ms/frame during a wanted-5 firefight. This
   module answers the same query through a uniform XZ grid: the ray only
   tests blockers whose AABB overlaps the cells it actually crosses
   (typically 10-100 meshes, not 17k).

   SEMANTICS (kept bit-compatible with the r128 path it replaces):
     • FRONT-FACE ONLY, like Mesh.raycast on FrontSide walls: a ray that
       STARTS INSIDE a box reports no hit for that box (this exact fact is
       load-bearing for city/los.js's dual-direction wall test — see the
       DUAL-DIRECTION note there).
     • Hits carry {distance, point, face:{normal}, object} sorted nearest-
       first — the fields every call site reads. `point` is world-space,
       `normal` is the struck axis face (object space == world space for
       the identity-rotation walls the fast path accepts — see below).
     • visible=false blockers still hit (r128 raycast ignores visibility;
       core/batch.js hides wall originals and relies on them still
       blocking LOS).
     • near/far are distances along the (normalized) ray, same as
       Raycaster.near/far.
   Blockers that the fast path can't mirror EXACTLY — rotated meshes,
   non-box geometry, non-FrontSide or transparent-tested materials — go to
   an "exact" list that still uses the real THREE raycast, so odd geometry
   keeps r128 behaviour verbatim (the list is tiny: walls are axis-aligned
   boxes in this game).

   REBUILD: lazy, and re-armed whenever the losBlockers array identity or
   length changes (demolition splices, mode resets). CBZ.losGridDirty()
   forces one for anything that mutates a blocker in place.

   HIT OBJECTS ARE POOLED: the returned array + hit objects are reused by
   the NEXT losRaycast call. Every current call site consumes hits before
   issuing another cast (verified); don't retain them across calls.

   Flag: CBZ.CONFIG.LOS_GRID (default ON) — false restores the plain
   intersectObjects path at every patched call site through this module.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  if (CBZ.CONFIG && CBZ.CONFIG.LOS_GRID == null) CBZ.CONFIG.LOS_GRID = true;

  const CELL = 24;                 // world units per grid cell (city blocks ~18-30u)
  let builtFor = null, builtLen = 0, dirty = true, buildId = 0;

  // packed blocker data (parallel arrays — cache-friendly slab tests)
  let n = 0;
  let minX, minY, minZ, maxX, maxY, maxZ; // Float64Array AABBs
  let objs = [];                   // index -> mesh (for hit.object)
  let exact = [];                  // meshes the fast path must not approximate
  // ---- exact-list BROADPHASE (see the note beside exactHits) --------------
  // parallel to `exact`: a world AABB per entry and the matrixWorld it was
  // measured at, so a mover's box is re-derived only when the mover moves.
  let exAabb = null;               // Float64Array(6 * exact.length)
  let exMat = null;                // Float64Array(16 * exact.length)
  let exSeen = null;               // Uint8Array — has this entry ever been measured
  const exList = [];               // per-call survivors handed to the real raycast
  let cells = new Map();           // cellKey -> int[] blocker indices
  const _cellPool = [];
  let stamps = null;               // Uint32Array dedupe stamps
  let stamp = 0;
  let gx0 = 0, gz0 = 0;            // grid origin (cell coords offset)

  const _box = new THREE.Box3();
  const _ray = new THREE.Raycaster();

  function keyOf(cx, cz) { return (cx - gx0) * 100003 + (cz - gz0); }

  function isIdentityRot(m) {
    const e = m.elements;
    // no rotation and no negative scale: off-diagonals ~0, diagonals > 0
    return Math.abs(e[1]) < 1e-6 && Math.abs(e[2]) < 1e-6 &&
           Math.abs(e[4]) < 1e-6 && Math.abs(e[6]) < 1e-6 &&
           Math.abs(e[8]) < 1e-6 && Math.abs(e[9]) < 1e-6 &&
           e[0] > 0 && e[5] > 0 && e[10] > 0;
  }

  /* ---- A DOOR IS NOT A WALL, AND THE GRID CANNOT TELL (the armory bug).
     OWNER: "armory door when open I shoot from armory out and there's invisible
     door left behind armory door when open so you can't shoot thru."

     Exactly that, and it is arithmetic. build() BAKES each blocker's world AABB
     into the parallel arrays and files it into the XZ cells it covered AT THAT
     MOMENT, and the rebuild trigger is the losBlockers array's identity/length.
     A door that OPENS changes neither: world/gunroom.js slides the armory gate
     from y=3 to y=9 and world/door.js does the same to the yard door — the mesh
     is metres in the air, the array is the same array, and the grid still has a
     6 m slab standing in the doorway. Every LOS consumer then agrees the shot is
     blocked: clearLineOfFire refuses to let a guard shoot out, the camera pulls
     in on nothing, and a bullet fired through an open door stops in mid-air.
     Removing the COLLIDER (which both files correctly do) never touched this,
     because colliders and losBlockers are two different lists.

     A mover's AABB is by definition not knowable at build time, so a mover has
     no business in a baked grid: it joins `exact`, the list that still runs the
     real THREE raycast against the live matrix every call. That is the same
     escape hatch rotated and non-box blockers already use, and it self-heals —
     any future door, gate or lift inherits the fix by being tagged the way
     core/batch.js and core/staticfreeze.js already require it to be tagged.

     Cost: `exact` grows by the number of moving LOS blockers in the world,
     which is two in the prison (the armory gate, the yard door) and zero in the
     city. LOS_GRID=false still bypasses this whole file. */
  // (a hidden box of a house is only its numbers: it is asked where it stands without being made whole, core/piece.js)
  const _mw = new THREE.Matrix4(), worldOf = CBZ.worldOf || function (o) { return o.matrixWorld; }, dataOf = CBZ.dataOf || function (o) { return o.userData; };
  function isMover(m) {
    for (let o = m, i = 0; o && i < 6; o = o.parent, i++) {
      const u = dataOf(o); if (u && (u.mover || u.dynamic)) return true;
    }
    return false;
  }

  // a blocker the fast path mirrors exactly: an axis-aligned FrontSide box
  function gridOk(m) {
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    const geoOk = m.geometry.parameters && m.geometry.parameters.width != null; // Box(Buffer)Geometry
    const sideOk = !mat || (mat.side || 0) === 0;   // FrontSide only
    return geoOk && sideOk && isIdentityRot(worldOf(m, _mw)) && !isMover(m);
  }
  // bake one gridded blocker into slot n and file it into its cells
  function fileSlot(j) {
    const cx0 = Math.floor(minX[j] / CELL), cx1 = Math.floor(maxX[j] / CELL);
    const cz0 = Math.floor(minZ[j] / CELL), cz1 = Math.floor(maxZ[j] / CELL);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const k = cx * 100003 + cz;
        let arr = cells.get(k);
        if (!arr) { arr = _cellPool.length ? _cellPool.pop() : []; cells.set(k, arr); }
        arr.push(j);
      }
    }
  }
  /* A BLOCKER OF MANY BOXES (city/buildings.js, a far shell's unbuilt
     storeys). `m._losBoxes` is a Float64Array of WORLD boxes, six numbers
     each (minX, minY, minZ, maxX, maxY, maxZ): the exact boxes of the wall
     pieces that left the scene. Each is filed as its own slot whose hit
     object is `m`, so a ray meets the same walls, openings and floors it met
     before the pieces went, and the hit names the one stand-in mesh. The
     slots are contiguous (_losJ.._losJ+_losN-1) so a removal nulls them in
     place. Outside the grid (LOS_GRID off) `m` raycasts as its own box. */
  function boxCount(m) { const B = m && m._losBoxes; return B ? (B.length / 6) | 0 : 1; }
  function fileBoxes(m) {
    const B = m._losBoxes, k = (B.length / 6) | 0;
    m._losJ = n; m._losN = k; m._losB = buildId; m._losSlots = null;
    for (let i = 0; i < k; i++) {
      const j = n++, o = i * 6;
      objs[j] = m;
      minX[j] = B[o]; minY[j] = B[o + 1]; minZ[j] = B[o + 2];
      maxX[j] = B[o + 3]; maxY[j] = B[o + 4]; maxZ[j] = B[o + 5];
      fileSlot(j);
    }
  }
  function fileGrid(m) {
    if (m._losBoxes) { fileBoxes(m); return; }
    const g = m.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    _box.copy(g.boundingBox).applyMatrix4(worldOf(m, _mw));
    const j = n++;
    objs[j] = m;
    m._losJ = j; m._losN = 1; m._losB = buildId;
    minX[j] = _box.min.x; minY[j] = _box.min.y; minZ[j] = _box.min.z;
    maxX[j] = _box.max.x; maxY[j] = _box.max.y; maxZ[j] = _box.max.z;
    fileSlot(j);
  }
  // Slots kept free past the built length, so a carve's remnant flanks or a
  // plywood board can be appended in place (losAdd) instead of re-arming a
  // whole-grid rebuild.
  const SPARE = 1024;
  let capN = 0;
  function ensureCap(need) {
    if (need <= capN) return;
    const cap = need + SPARE;
    const grow = function (src, Ctor) {
      const dst = new Ctor(cap);
      if (src) dst.set(src.subarray(0, n));
      return dst;
    };
    minX = grow(minX, Float64Array); minY = grow(minY, Float64Array); minZ = grow(minZ, Float64Array);
    maxX = grow(maxX, Float64Array); maxY = grow(maxY, Float64Array); maxZ = grow(maxZ, Float64Array);
    stamps = grow(stamps, Uint32Array);
    capN = cap;
  }
  function recycleCells() {
    if (cells.size) {
      cells.forEach(function (a) { a.length = 0; if (_cellPool.length < 16384) _cellPool.push(a); });
      cells.clear();
    }
  }
  /* A WALL THAT WAS LET GO OF (core/citystream.js letGo: its town is freed) is a wall no more, wherever it still
     stands listed: not filed, not asked, but COUNTED. losGridStats.dead is 0 as long as whoever takes a town away
     takes its walls out of CBZ.losBlockers; 6,000 of them were asked by every ray once and nothing said so. */
  function deadWall(m) { const h = m._losHome || m; return !!(h.userData && h.userData._cbzFreed); }
  let dead = 0;
  function stats(blk) { CBZ.losGridStats = { blockers: blk.length, gridded: n, exact: exact.length, cells: cells.size, dead: dead }; }
  function build(blk) {
    exStamp = -1;
    builtFor = blk; builtLen = blk.length; builtTail = builtLen > 0 ? blk[builtLen - 1] : null; dirty = false; buildId++;
    n = 0; dead = 0; objs.length = 0; exact.length = 0; recycleCells();
    let need = 0;
    for (let i = 0; i < blk.length; i++) need += boxCount(blk[i]);
    if (need > capN || !minX) {
      const cap = need + SPARE;
      capN = cap;
      minX = new Float64Array(cap); minY = new Float64Array(cap); minZ = new Float64Array(cap);
      maxX = new Float64Array(cap); maxY = new Float64Array(cap); maxZ = new Float64Array(cap);
      stamps = new Uint32Array(cap);
    }
    for (let i = 0; i < blk.length; i++) {
      const m = blk[i];
      if (!m || !m.geometry) continue;
      if (deadWall(m)) { dead++; continue; }
      if (m._losBoxes) { fileBoxes(m); continue; }       // world boxes already: exact by construction
      m.updateWorldMatrix(true, false);
      if (!gridOk(m)) { exact.push(m); continue; }
      fileGrid(m);
    }
    stamp = 0;
    if (!exAabb || exAabb.length < exact.length * 6) exAabb = new Float64Array(Math.max(exact.length, 64) * 6);
    if (!exMat || exMat.length < exact.length * 16) exMat = new Float64Array(Math.max(exact.length, 64) * 16);
    if (!exSeen || exSeen.length < exact.length) exSeen = new Uint8Array(Math.max(exact.length, 64));
    else exSeen.fill(0, 0, exact.length);
    stats(blk);
  }
  let builtTail = null;
  function appendTail(blk) {
    let extra = 0;
    for (let i = builtLen; i < blk.length; i++) extra += boxCount(blk[i]);
    ensureCap(n + extra);
    const prevEx = exact.length; exStamp = -1;
    for (let i = builtLen; i < blk.length; i++) {
      const m = blk[i];
      if (!m || !m.geometry) continue;
      if (deadWall(m)) { dead++; continue; }
      if (m._losBoxes) { fileBoxes(m); continue; }
      m.updateWorldMatrix(true, false);
      if (!gridOk(m)) { exact.push(m); continue; }
      fileGrid(m);
    }
    if (exact.length > prevEx) {
      if (!exAabb || exAabb.length < exact.length * 6) {
        const na = new Float64Array(exact.length * 6); if (exAabb) na.set(exAabb.subarray(0, prevEx * 6)); exAabb = na;
        const nm = new Float64Array(exact.length * 16); if (exMat) nm.set(exMat.subarray(0, prevEx * 16)); exMat = nm;
        const ns = new Uint8Array(exact.length); if (exSeen) ns.set(exSeen.subarray(0, prevEx)); exSeen = ns;
      } else {
        exSeen.fill(0, prevEx, exact.length);
      }
    }
    builtLen = blk.length;
    builtTail = builtLen > 0 ? blk[builtLen - 1] : null;
    stats(blk);
  }

  /* ---- THE EXACT LIST NEEDS A BROADPHASE TOO -------------------------------
     Treating movers as exact (above) is what makes an opened door stop
     blocking, but it moved a real cost with it: the exact list went from ~4
     meshes to ~372 in the city (every shop door leaf is a mover), and each one
     used to eat a full Mesh.raycast — matrix inverse plus twelve triangles —
     on EVERY query, whether or not the ray went anywhere near it.

     So the exact list gets the same treatment the grid gives everything else: a
     cheap conservative reject first. Each entry keeps a WORLD AABB and a copy of
     the matrixWorld it was measured at; a ray whose slab test misses that box
     cannot possibly hit the mesh, so only the survivors reach THREE. The box is
     re-derived only when the matrix actually changes, which for a door is the
     handful of frames it is swinging.

     Correctness is unchanged in both directions: the AABB of a rotated leaf is
     LOOSE (it can only ever admit too many, never reject a real hit), and the
     surviving meshes are still intersected by the real raycast, so hit points,
     normals and distances are r128's own. Like Mesh.raycast itself this reads
     `matrixWorld` without forcing an update — the same matrix THREE would have
     used, so a stale one is stale identically.

     MEASURED (city seed 90210, 2000 warmed casts, best of three):
       before the mover rule   8.3 us/cast   exact 6
       movers exact, no filter 73-93 us/cast exact 372   <- unshippable
       with this broadphase   19.3 us/cast   exact 372
     i.e. ~11 us/cast, and the game issues single-digit LOS casts per frame —
     ~0.05 ms/frame for doors that stop being ghosts. The refresh is deliberately
     per-CALL rather than cached against a frame token: a token that failed to
     tick would reintroduce exactly the staleness bug this whole block exists to
     kill, and 11 us is a cheaper price than that risk.
     (By the day of the army it was 0.4 ms of every step on a Mac, a dozen casts against four hundred
     doors, sixteen numbers each: 2026-12-23. The token is the one the loop itself moves on before any
     updater runs, core/loop.js _matrixOwnStamp; where nobody moves it on, in a tool, every cast looks
     as it did. A door that swings in the middle of a step is seen by the next.) */
  const _exBox = new THREE.Box3();
  let exStamp = -1, exN = -1;
  function exactFresh() {
    const s = CBZ._matrixOwnStamp || 0;
    if (s > 0 && s === exStamp && exN === exact.length) return;
    exStamp = s; exN = exact.length;
    for (let i = 0; i < exN; i++) if (!exactRefresh(i)) exSeen[i] = 0;
  }
  function exactRefresh(i) {
    const m = exact[i];
    const W = worldOf(m, _mw), e = W.elements, mo = i * 16;
    if (exSeen[i]) {
      let same = true;
      for (let k = 0; k < 16; k++) { if (exMat[mo + k] !== e[k]) { same = false; break; } }
      if (same) return true;
    }
    const g = m.geometry;
    if (!g) return false;
    if (!g.boundingBox) { try { g.computeBoundingBox(); } catch (_) { return false; } }
    if (!g.boundingBox) return false;
    _exBox.copy(g.boundingBox).applyMatrix4(W);
    const ao = i * 6;
    exAabb[ao] = _exBox.min.x; exAabb[ao + 1] = _exBox.min.y; exAabb[ao + 2] = _exBox.min.z;
    exAabb[ao + 3] = _exBox.max.x; exAabb[ao + 4] = _exBox.max.y; exAabb[ao + 5] = _exBox.max.z;
    for (let k = 0; k < 16; k++) exMat[mo + k] = e[k];
    exSeen[i] = 1;
    return true;
  }
  // does the segment [near,far] along (o,d) touch entry i's AABB at all? Plain
  // slab overlap — unlike slab() above this does NOT cull a ray that starts
  // inside, because the real raycast that follows is the one allowed to decide.
  function exHitsBox(i, ox, oy, oz, dx, dy, dz, near, far) {
    const a = i * 6;
    let tmin = near, tmax = far;
    if (dx !== 0) {
      const inv = 1 / dx; let t1 = (exAabb[a] - ox) * inv, t2 = (exAabb[a + 3] - ox) * inv;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return false;
    } else if (ox < exAabb[a] || ox > exAabb[a + 3]) return false;
    if (dy !== 0) {
      const inv = 1 / dy; let t1 = (exAabb[a + 1] - oy) * inv, t2 = (exAabb[a + 4] - oy) * inv;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return false;
    } else if (oy < exAabb[a + 1] || oy > exAabb[a + 4]) return false;
    if (dz !== 0) {
      const inv = 1 / dz; let t1 = (exAabb[a + 2] - oz) * inv, t2 = (exAabb[a + 5] - oz) * inv;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return false;
    } else if (oz < exAabb[a + 2] || oz > exAabb[a + 5]) return false;
    return true;
  }

  /* A SHAPE WHOSE VERTICES ARE GONE. The streamer packs a parked model's arrays
     (core/citystream.js) and the batcher drops them once the card has them
     (core/batch.js). THREE's raycast then reads null and throws, and with it
     died the whole step of whoever asked: every guard near one such mesh lost
     his eyes, his feet and his turn for that frame, thirty times a minute.
     What is packed comes back. What only the card has is asked as its box if it
     is thin (a wall, a door, a sheet of glass); a big hollow thing is let
     through rather than turned into a solid block. losGridStats.gone names them. */
  function vertsGone(g) {
    const p = g && g.attributes && g.attributes.position;
    if (!p) return true;
    if (!p.array && !(p.data && p.data.array)) return true;
    return !!(g.index && !g.index.array);
  }
  function vertsBack(m) {
    if (CBZ.geoExpandAll) { try { CBZ.geoExpandAll(m.geometry); } catch (e) {} }
    if (!vertsGone(m.geometry)) return true;
    const st = CBZ.losGridStats, nm = m.name || (m.parent && m.parent.name) || (m.material && m.material.name) || m.type;
    if (st) { const L = st.gone || (st.gone = {}); L[nm] = (L[nm] || 0) + 1; }
    return false;
  }
  const GONE_THIN = 0.7, _inv = new THREE.Matrix4(), _lo = new THREE.Vector3(), _ld = new THREE.Vector3(), _sc = new THREE.Vector3();
  // asked in the mesh's own space, so a wall that stands at an angle is as thin as it is
  function goneHit(i, ox, oy, oz, dx, dy, dz, near, far, nHits) {
    const m = exact[i], b = m.geometry.boundingBox, lo = b.min, hi = b.max;
    _sc.setFromMatrixScale(m.matrixWorld);
    if (Math.min((hi.x - lo.x) * _sc.x, (hi.y - lo.y) * _sc.y, (hi.z - lo.z) * _sc.z) > GONE_THIN) return nHits;
    _inv.copy(m.matrixWorld).invert();
    _lo.set(ox, oy, oz).applyMatrix4(_inv); _ld.set(ox + dx, oy + dy, oz + dz).applyMatrix4(_inv).sub(_lo);   // t stays the world's
    let t = near, t2 = far, ax = -1;
    for (let k = 0; k < 3; k++) {
      const o = _lo.getComponent(k), d = _ld.getComponent(k), a = lo.getComponent(k), c = hi.getComponent(k);
      if (Math.abs(d) < 1e-9) { if (o < a || o > c) return nHits; continue; }
      let q1 = (a - o) / d, q2 = (c - o) / d; if (q1 > q2) { const q = q1; q1 = q2; q2 = q; }
      if (q1 > t) { t = q1; ax = k; } if (q2 < t2) t2 = q2; if (t > t2) return nHits;
    }
    if (ax < 0) return nHits;                           // he stands in it
    const h = getHit(nHits);
    h.distance = t; h.object = m;
    h.point.set(ox + dx * t, oy + dy * t, oz + dz * t);
    h.face.normal.set(ax === 0 ? (_ld.x > 0 ? -1 : 1) : 0, ax === 1 ? (_ld.y > 0 ? -1 : 1) : 0, ax === 2 ? (_ld.z > 0 ? -1 : 1) : 0);
    outHits[nHits++] = h;
    return nHits;
  }

  /* A BIG SHAPE IS ASKED WHERE THE RAY GOES. An odd one (a front with its windows cut
     out, all the storeys of a tower in one mesh) went to three's own test, triangle by
     triangle: two rays for the boom and five for the room it is in were 7 ms of every
     frame in the Executive's office on a Mac, four times that on a phone, for as long as
     he stood in it (profile, 2026-12-22). Its triangles lie in the order they were built,
     so each two dozen that follow one another are close together: their box is kept
     (24 bytes for 24 triangles), and three is asked about those whose box the ray
     crosses, by the draw range it already heeds. The same test, the same hits. What is
     packed away (core/heldpack.js) is not even opened when no box is crossed. */
  const PACK3 = 24 * 3, BIG = 96;
  const _pv = new THREE.Vector3(), _rng = [];
  function packsOf(g, may) {
    const ix = g.index, p = g.attributes.position; if (!p) return null;
    const nC = ix ? ix.count : p.count; if (nC < BIG * 3) return null;
    // (whoever changes corners or triangles where they lie says so to the card, by the version)
    let C = g._losPacks; const iv = ix ? ix.version : 0, pv = p.isInterleavedBufferAttribute ? p.data.version : p.version;
    if (C && C.ix === ix && C.p === p && C.n === nC && C.iv === iv && C.pv === pv) return C;
    if (!may) return null;                                             // (its corners are not to be had now)
    const m = Math.ceil(nC / PACK3), B = new Float32Array(m * 6);
    for (let k = 0; k < m; k++) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = k * PACK3, e = Math.min(nC, i + PACK3); i < e; i++) {
        _pv.fromBufferAttribute(p, ix ? ix.getX(i) : i);
        if (_pv.x < x0) x0 = _pv.x; if (_pv.x > x1) x1 = _pv.x; if (_pv.y < y0) y0 = _pv.y; if (_pv.y > y1) y1 = _pv.y; if (_pv.z < z0) z0 = _pv.z; if (_pv.z > z1) z1 = _pv.z;
      }
      const o = k * 6, pad = (a, b) => 1e-3 + 1e-6 * Math.max(Math.abs(a), Math.abs(b));      // (never less than it is: thin sheets, single precision)
      const px = pad(x0, x1), py = pad(y0, y1), pz = pad(z0, z1);
      B[o] = x0 - px; B[o + 1] = y0 - py; B[o + 2] = z0 - pz; B[o + 3] = x1 + px; B[o + 4] = y1 + py; B[o + 5] = z1 + pz;
    }
    // (and the box round all of them: a ray that misses the thing asks nothing more)
    const W = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let o = 0; o < B.length; o += 6) for (let q = 0; q < 3; q++) { if (B[o + q] < W[q]) W[q] = B[o + q]; if (B[o + q + 3] > W[q + 3]) W[q + 3] = B[o + q + 3]; }
    C = { ix: ix, p: p, n: nC, iv: iv, pv: pv, B: B, m: m, W: W };
    Object.defineProperty(g, "_losPacks", { value: C, configurable: true, writable: true, enumerable: false });
    return C;
  }
  function plainMesh(m) {
    const g = m.geometry, r = g.drawRange;
    return m.isMesh && !m.isInstancedMesh && !m.isSkinnedMesh && m.raycast === THREE.Mesh.prototype.raycast && !(g.morphAttributes && g.morphAttributes.position) && r.start === 0 && r.count === Infinity;
  }
  // the runs of triangles whose boxes the segment crosses, into _rng: [start, count, ...]
  function crossed(C, m, ox, oy, oz, dx, dy, dz, near, far) {
    _rng.length = 0;
    _inv.copy(m.matrixWorld).invert();
    _lo.set(ox, oy, oz).applyMatrix4(_inv); _ld.set(ox + dx, oy + dy, oz + dz).applyMatrix4(_inv).sub(_lo);      // (t stays the world's)
    const B = C.B, qx = _lo.x, qy = _lo.y, qz = _lo.z, ix = 1 / _ld.x, iy = 1 / _ld.y, iz = 1 / _ld.z;               // (1 / 0 is infinite: the slabs still answer)
    {
      const W = C.W; let a = (W[0] - qx) * ix, b = (W[3] - qx) * ix, t0 = a < b ? a : b, t1 = a < b ? b : a;
      a = (W[1] - qy) * iy; b = (W[4] - qy) * iy; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b;
      a = (W[2] - qz) * iz; b = (W[5] - qz) * iz; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b;
      if (t0 > t1 || t1 < near || t0 > far) return 0;
    }
    for (let k = 0, o = 0; k < C.m; k++, o += 6) {
      let a = (B[o] - qx) * ix, b = (B[o + 3] - qx) * ix, t0 = a < b ? a : b, t1 = a < b ? b : a;
      a = (B[o + 1] - qy) * iy; b = (B[o + 4] - qy) * iy; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b;
      a = (B[o + 2] - qz) * iz; b = (B[o + 5] - qz) * iz; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b;
      if (t0 > t1 || t1 < near || t0 > far) continue;
      const s = k * PACK3, L = _rng.length;
      if (L && _rng[L - 2] + _rng[L - 1] === s) _rng[L - 1] += PACK3; else _rng.push(s, PACK3);
    }
    return _rng.length;
  }

  // pooled hits (reused per call — see header)
  const hitPool = [];
  function getHit(k) {
    let h = hitPool[k];
    if (!h) {
      h = { distance: 0, point: new THREE.Vector3(), face: { normal: new THREE.Vector3() }, object: null };
      hitPool[k] = h;
    }
    return h;
  }
  const outHits = [], bigHits = [];
  function byDist(a, b) { return a.distance - b.distance; }

  // slab test: returns entry distance in [near, far] or -1 (front faces only)
  function slab(j, ox, oy, oz, dx, dy, dz, near, far) {
    let tmin = near, tmax = far;
    // X
    if (dx !== 0) {
      const inv = 1 / dx;
      let t1 = (minX[j] - ox) * inv, t2 = (maxX[j] - ox) * inv;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    } else if (ox < minX[j] || ox > maxX[j]) return -1;
    // Y
    if (dy !== 0) {
      const inv = 1 / dy;
      let t1 = (minY[j] - oy) * inv, t2 = (maxY[j] - oy) * inv;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    } else if (oy < minY[j] || oy > maxY[j]) return -1;
    // Z
    if (dz !== 0) {
      const inv = 1 / dz;
      let t1 = (minZ[j] - oz) * inv, t2 = (maxZ[j] - oz) * inv;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    } else if (oz < minZ[j] || oz > maxZ[j]) return -1;
    // tmin==near means the entry face is at/behind near: r128 with ray.near
    // still reports hits AT near, so accept tmin>=near — but reject rays that
    // started INSIDE the box (entry face behind the origin = culled backface).
    const oxIn = ox > minX[j] && ox < maxX[j];
    const oyIn = oy > minY[j] && oy < maxY[j];
    const ozIn = oz > minZ[j] && oz < maxZ[j];
    if (oxIn && oyIn && ozIn) return -1;
    return tmin;
  }

  function normalFor(h, j, ox, oy, oz, dx, dy, dz, t) {
    // which slab produced t? re-derive by comparing entry distances
    const nrm = h.face.normal;
    const px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t;
    h.point.set(px, py, pz);
    const ex = Math.min(Math.abs(px - minX[j]), Math.abs(px - maxX[j]));
    const ey = Math.min(Math.abs(py - minY[j]), Math.abs(py - maxY[j]));
    const ez = Math.min(Math.abs(pz - minZ[j]), Math.abs(pz - maxZ[j]));
    if (ex <= ey && ex <= ez) nrm.set(dx > 0 ? -1 : 1, 0, 0);
    else if (ey <= ez) nrm.set(0, dy > 0 ? -1 : 1, 0);
    else nrm.set(0, 0, dz > 0 ? -1 : 1);
  }

  function testCell(k, ox, oy, oz, dx, dy, dz, near, far, nHits) {
    const arr = cells.get(k);
    if (!arr) return nHits;
    for (let i = 0; i < arr.length; i++) {
      const j = arr[i];
      if (stamps[j] === stamp || objs[j] === null) continue;   // null: removed in place (losRemoveMany)
      stamps[j] = stamp;
      const t = slab(j, ox, oy, oz, dx, dy, dz, near, far);
      if (t < 0) continue;
      const h = getHit(nHits);
      h.distance = t; h.object = objs[j];
      normalFor(h, j, ox, oy, oz, dx, dy, dz, t);
      outHits[nHits++] = h;
    }
    return nHits;
  }

  // The drop-in: same result shape as raycaster.intersectObjects(blockers,false).
  // Falls back to the real raycast when the flag is off or blockers isn't the
  // canonical losBlockers array this grid indexes.
  /* ---- A LOOK STOPS WHERE A BODY STOPS -----------------------------------
     The motel, the towns' houses, a village's huts, a base and the partitions
     between two flats held a body and nothing else: their walls were colliders and
     were never in CBZ.losBlockers. Somebody in the next room was seen, and shot,
     through the wall (page, 2026-12-22, looks/storm6: the same in the Mansion).
     They are given to the grid as DATA: one entry of losBlockers for a whole house,
     six numbers a wall (`_losBoxes`), no mesh, no draw.

     CBZ.losWalls(owner, cols)   the walls among these colliders: as tall as a man,
         a stride long, not a door that opens. `c.eyes` = [a0, a1, y0, y1]: a window,
         along the wall's length and in height, that is looked through. Runs of one
         wall become one box.
     CBZ.losWallsDrop(owner)     that house is gone.
     CBZ.losInner(owner, m, x0, y0, z0, x1, y1, z1)   one partition, drawn as mesh
         `m`; filed with all the others of its house (`owner`: its group) at the
         next look. Whoever takes a house down takes owner._losWalls with it.
     CBZ.losOpen(m)              that partition has been blown open. true: it was one. */
  const TALL = 1.9, LONG = 0.75;
  let _wallGeo = null, _wallMat = null;
  // (whose house: what the streamer goes by, for it hangs in none; core/citystream.js topOf)
  function homeOf(owner) { return owner.isObject3D ? owner : owner.group && owner.group.isObject3D ? owner.group : null; }
  function wallEntry(boxes, owner) {
    if (!_wallGeo) _wallGeo = new THREE.BoxGeometry(0.15, 1, 0.15);       // (los.js reads a wall's thickness off it)
    const m = new THREE.Mesh(_wallGeo, _wallMat || (_wallMat = new THREE.MeshBasicMaterial({ color: 0xd8d2c4 })));     // (never drawn: the dust a round knocks out of it)
    m.name = "walls-of-a-house"; m.visible = false; m.raycast = function () {}; m.matrixAutoUpdate = false; m._losBoxes = boxes; m._losHome = homeOf(owner);
    return m;
  }
  CBZ.losWalls = function (owner, cols) {
    const L = []; let lens = true;                                          // the camera goes through all of them, or it does not
    const put = function (x0, y0, z0, x1, y1, z1) { if (x1 - x0 > 0.01 && y1 - y0 > 0.05 && z1 - z0 > 0.01) L.push([x0, y0, z0, x1, y1, z1]); };
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i], w = c.maxX - c.minX, d = c.maxZ - c.minZ, y0 = c.y0 == null ? 0 : c.y0, y1 = c.y1 == null ? y0 + 3 : c.y1;
      if (c.door || c.isGlass || c.yaw || c.noLook || y1 - y0 < TALL || Math.max(w, d) < LONG) continue;
      if (!c.noCam) lens = false;
      const e = c.eyes; if (!e) { put(c.minX, y0, c.minZ, c.maxX, y1, c.maxZ); continue; }
      const X = w >= d, a = X ? c.minX : c.minZ, b = X ? c.maxX : c.maxZ, side = function (p, q, lo, hi) { if (X) put(p, lo, c.minZ, q, hi, c.maxZ); else put(c.minX, lo, p, c.maxX, hi, q); };
      side(a, Math.max(a, e[0]), y0, y1); side(Math.min(b, e[1]), b, y0, y1); side(Math.max(a, e[0]), Math.min(b, e[1]), y0, e[2]); side(Math.max(a, e[0]), Math.min(b, e[1]), e[3], y1);
    }
    // runs of the same wall: the same thickness and height, end to end
    const near = function (p, q) { return Math.abs(p - q) < 0.02; };
    for (let i = 0; i < L.length; i++) for (let j = L.length - 1; j > i; j--) {
      const p = L[i], q = L[j]; if (!near(p[1], q[1]) || !near(p[4], q[4])) continue;
      if (near(p[2], q[2]) && near(p[5], q[5]) && q[0] < p[3] + 0.02 && q[3] > p[0] - 0.02) { p[0] = Math.min(p[0], q[0]); p[3] = Math.max(p[3], q[3]); L.splice(j, 1); j = L.length; }
      else if (near(p[0], q[0]) && near(p[3], q[3]) && q[2] < p[5] + 0.02 && q[5] > p[2] - 0.02) { p[2] = Math.min(p[2], q[2]); p[5] = Math.max(p[5], q[5]); L.splice(j, 1); j = L.length; }
    }
    if (!L.length || !CBZ.losBlockers) return null;
    const B = new Float64Array(L.length * 6); for (let i = 0; i < L.length; i++) B.set(L[i], i * 6);
    const m = wallEntry(B, owner); if (lens) m.userData.noCam = true; (owner._losWalls || (owner._losWalls = [])).push(m); CBZ.losAdd(m);
    return m;
  };
  CBZ.losWallsDrop = function (owner) { const L = owner && owner._losWalls; if (!L) return; owner._losWalls = null; CBZ.losRemoveMany(L); };
  const PEND = new Map();
  CBZ.losInner = function (owner, m, x0, y0, z0, x1, y1, z1) {
    let e = PEND.get(owner), fresh = null; if (!e) { fresh = wallEntry(null, owner); PEND.set(owner, e = { p: fresh, B: [], M: [] }); }
    m._losInner = { p: e.p, i: e.M.length }; e.M.push(m); e.B.push(x0, y0, z0, x1, y1, z1);
    if (fresh) (owner._losWalls || (owner._losWalls = [])).push(fresh);
  };
  function flushInner() {
    for (const e of PEND.values()) { if (deadWall(e.p)) continue; e.p._losBoxes = Float64Array.from(e.B); for (let i = 0; i < e.M.length; i++) if (!e.M[i]._losInner) e.p._losBoxes.fill(1e9, i * 6, i * 6 + 6); CBZ.losAdd(e.p); }
    PEND.clear();
  }
  CBZ.losOpen = function (m) {
    const r = m && m._losInner; if (!r) return false;
    m._losInner = null; const B = r.p._losBoxes; if (!B) return true;                       // (not filed yet: flushInner leaves it out)
    B.fill(1e9, r.i * 6, r.i * 6 + 6);
    const S = slotsOf(r.p), j = S ? S[r.i] : null; if (j != null) { minX[j] = minY[j] = minZ[j] = maxX[j] = maxY[j] = maxZ[j] = 1e9; }
    return true;
  };

  CBZ.losRaycast = function (raycaster, blockers) {
    if (PEND.size && (!blockers || blockers === CBZ.losBlockers)) flushInner();
    const blk = blockers || CBZ.losBlockers;
    if (!blk || !blk.length) { outHits.length = 0; return outHits; }
    if (!(CBZ.CONFIG && CBZ.CONFIG.LOS_GRID) || blk !== CBZ.losBlockers) {
      return raycaster.intersectObjects(blk, false);
    }
    if (dirty || blk !== builtFor) build(blk);
    else if (blk.length !== builtLen) {
      if (blk.length > builtLen && (builtLen === 0 || blk[builtLen - 1] === builtTail)) appendTail(blk);
      else build(blk);
    }
    const o = raycaster.ray.origin, d = raycaster.ray.direction;
    const near = raycaster.near || 0;
    const far = (raycaster.far == null || raycaster.far === Infinity) ? 1e6 : raycaster.far;
    const ox = o.x, oy = o.y, oz = o.z, dx = d.x, dy = d.y, dz = d.z;
    stamp++;
    if (stamp === 0xffffffff) { stamps.fill(0); stamp = 1; }
    outHits.length = 0;
    let nHits = 0;

    // 2D DDA over the XZ cells the segment [0..far] crosses (near just trims
    // hit acceptance — walking from the origin keeps the traversal simple).
    const adx = Math.abs(dx), adz = Math.abs(dz);
    if (adx < 1e-9 && adz < 1e-9) {
      // vertical ray: one cell column holds every blocker whose AABB overlaps it
      nHits = testCell(Math.floor(ox / CELL) * 100003 + Math.floor(oz / CELL),
        ox, oy, oz, dx, dy, dz, near, far, nHits);
    } else {
      let cx = Math.floor(ox / CELL), cz = Math.floor(oz / CELL);
      const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
      const tDeltaX = adx > 1e-9 ? CELL / adx : Infinity;
      const tDeltaZ = adz > 1e-9 ? CELL / adz : Infinity;
      let tMaxX = adx > 1e-9
        ? ((dx > 0 ? (cx + 1) * CELL - ox : ox - cx * CELL) / adx) : Infinity;
      let tMaxZ = adz > 1e-9
        ? ((dz > 0 ? (cz + 1) * CELL - oz : oz - cz * CELL) / adz) : Infinity;
      let t = 0;
      // visit cells until past far (+1 cell of slack so a hit on the boundary isn't missed)
      const tEnd = far + CELL;
      let guard = 0;
      while (t <= tEnd && guard++ < 4096) {
        nHits = testCell(cx * 100003 + cz, ox, oy, oz, dx, dy, dz, near, far, nHits);
        if (tMaxX < tMaxZ) { t = tMaxX; tMaxX += tDeltaX; cx += stepX; }
        else { t = tMaxZ; tMaxZ += tDeltaZ; cz += stepZ; }
      }
    }

    // exact-list stragglers (rotated / non-box / DoubleSide / MOVERS) — broad-
    // phased by their own cached AABB, then the real THREE raycast on whatever
    // survives. In the common case nothing does and this costs one slab test
    // per entry.
    if (exact.length) {
      exList.length = 0; exactFresh();
      // the box round the ray first: four hundred doors, and one or two of them anywhere near it
      const ex = ox + dx * far, ey = oy + dy * far, ez = oz + dz * far, E = 1e-4;
      const x0 = Math.min(ox, ex) - E, x1 = Math.max(ox, ex) + E, y0 = Math.min(oy, ey) - E, y1 = Math.max(oy, ey) + E, z0 = Math.min(oz, ez) - E, z1 = Math.max(oz, ez) + E;
      for (let i = 0, a = 0; i < exN; i++, a += 6) {
        const seen = exSeen[i] === 1;
        if (seen && (exAabb[a] > x1 || exAabb[a + 3] < x0 || exAabb[a + 2] > z1 || exAabb[a + 5] < z0 || exAabb[a + 1] > y1 || exAabb[a + 4] < y0 ||
          !exHitsBox(i, ox, oy, oz, dx, dy, dz, near, far))) continue;   // (unmeasurable → never reject)
        const big = exact[i], bg = big.geometry, fast = bg && bg.attributes && plainMesh(big);
        let C = fast ? packsOf(bg, false) : null;
        if (C && !crossed(C, big, ox, oy, oz, dx, dy, dz, near, far)) continue;
        if (vertsGone(exact[i].geometry) && !vertsBack(exact[i])) { if (seen) nHits = goneHit(i, ox, oy, oz, dx, dy, dz, near, far, nHits); continue; }
        if (fast && !C) { C = packsOf(bg, true); if (C && !crossed(C, big, ox, oy, oz, dx, dy, dz, near, far)) continue; }
        if (!C) { exList.push(big); continue; }
        if (!big.layers.test(_ray.layers)) continue;
        _ray.ray.origin.copy(o); _ray.ray.direction.copy(d); _ray.near = near; _ray.far = far;
        const r = bg.drawRange, h0 = bigHits.length = 0;
        try { for (let k = 0; k < _rng.length; k += 2) { r.start = _rng[k]; r.count = _rng[k + 1]; big.raycast(_ray, bigHits); } }
        finally { r.start = 0; r.count = Infinity; }
        for (let k = h0; k < bigHits.length; k++) outHits[nHits++] = bigHits[k];
      }
      if (exList.length) {
        _ray.ray.origin.copy(o); _ray.ray.direction.copy(d);
        _ray.near = near; _ray.far = far;
        const ex = _ray.intersectObjects(exList, false);
        for (let i = 0; i < ex.length; i++) outHits[nHits++] = ex[i];
      }
    }
    outHits.length = nHits;
    if (nHits > 1) outHits.sort(byDist);
    return outHits;
  };

  /* ONE SHAPE, ASKED WHERE THE RAY GOES: the same hits as mesh.raycast(raycaster, out), for whoever
     asks a car or a statue himself (systems/gore.js: every drop of blood near a car asked all its
     triangles, 8 ms a step at five stars, r82). What is no plain mesh, or small, goes to three. */
  CBZ.rayMesh = function (m, rc, out) {
    const g = m.geometry;
    if (!g || !g.attributes || !plainMesh(m)) { m.raycast(rc, out); return out; }
    const o = rc.ray.origin, d = rc.ray.direction, far = rc.far === Infinity ? 1e9 : rc.far;
    let C = packsOf(g, false);
    if (C && !crossed(C, m, o.x, o.y, o.z, d.x, d.y, d.z, rc.near, far)) return out;
    if (vertsGone(g) && !vertsBack(m)) return out;
    if (!C) { C = packsOf(g, true); if (C && !crossed(C, m, o.x, o.y, o.z, d.x, d.y, d.z, rc.near, far)) return out; }
    if (!C) { m.raycast(rc, out); return out; }
    const r = g.drawRange;
    try { for (let k = 0; k < _rng.length; k += 2) { r.start = _rng[k]; r.count = _rng[k + 1]; m.raycast(rc, out); } } finally { r.start = 0; r.count = Infinity; }
    return out;
  };

  CBZ.losGridDirty = function () { dirty = true; };
  /* LET GO. The grid keeps its own references to every blocker (objs, exact)
     until the next cast rebuilds it, and out at sea between the isles nothing
     casts: a dropped island's walls, and through their parents the whole
     island, stayed alive in here until the next island was in force
     (memscope --isles --travel --in-jet: ~130 MB). A teardown that took a
     batch of blockers out calls this; the next cast rebuilds, as dirty did. */
  CBZ.losGridRelease = function () {
    dirty = true; builtFor = null; builtLen = 0; builtTail = null;
    n = 0; dead = 0; objs.length = 0; exact.length = 0; recycleCells();
  };

  /* REMOVE IN PLACE. A building teardown (city/structural.js hideReal,
     city/demolition.js) drops its walls from CBZ.losBlockers; the length
     change used to re-derive the whole grid (~17k meshes: a world-matrix walk,
     a Box3 and six fresh Float64Arrays) on the next cast, and a nuke tears a
     building down every frame for seconds. A gridded blocker is simply retired
     from its slot (the cell walk skips a null slot), so the grid stays the
     answer a rebuild would give. An `exact`-list member still forces the lazy
     rebuild (that list is the movers and odd shapes: walls never are). */
  /* APPEND IN PLACE: push one blocker onto CBZ.losBlockers and, when the grid
     is current, file it into a spare slot. Anything the fast path cannot
     mirror (a mover, a rotated or non-box mesh) or a full spare pool re-arms
     the lazy rebuild exactly as a plain push did. */
  CBZ.losAdd = function (m) {
    const blk = CBZ.losBlockers;
    if (!blk || !m) return;
    const inSync = !dirty && blk === builtFor && blk.length === builtLen;
    blk.push(m);
    if (!inSync) return;
    if (m.geometry) {
      if (m._losBoxes) {
        if (n + boxCount(m) > capN) { dirty = true; return; }
        fileBoxes(m);
      } else {
        m.updateWorldMatrix(true, false);
        if (n >= capN || !gridOk(m)) { dirty = true; return; }
        fileGrid(m);
      }
    }
    builtLen = blk.length;
  };
  // the grid slots a blocker holds in the CURRENT build (null: not gridded)
  function slotsOf(m) {
    if (!m || m._losB !== buildId || objs[m._losJ] !== m) return null;
    if (m._losSlots) return m._losSlots;
    const k = m._losN || 1, s = new Array(k);
    for (let i = 0; i < k; i++) s[i] = m._losJ + i;
    return s;
  }
  CBZ.losRemoveMany = function (list) {
    const blk = CBZ.losBlockers;
    if (!blk || !list || !(list.length || list.size)) return 0;
    const drop = list instanceof Set ? list : new Set(list);
    const inSync = !dirty && blk === builtFor && blk.length === builtLen;
    let w = 0, removed = 0;
    for (let i = 0; i < blk.length; i++) {
      const m = blk[i];
      if (!drop.has(m)) { blk[w++] = m; continue; }
      removed++;
      if (!inSync) continue;
      const S = slotsOf(m);
      if (S) { for (let s = 0; s < S.length; s++) objs[S[s]] = null; }
      else dirty = true;                                      // an exact-list member
    }
    blk.length = w;
    if (inSync && !dirty) builtLen = w;
    return removed;
  };

  /* ONE FOR MANY, IN THE SAME SLOTS (city/buildings.js: a far shell's
     storeys leave the scene and come back). losSwapOut: the `pieces` leave
     CBZ.losBlockers and `proxy` (whose _losBoxes are the pieces' own boxes,
     in the same order) joins it, taking over the pieces' grid slots in
     place: no rebuild, and the cells hold exactly the boxes they held.
     losSwapIn: the reverse, the slots handed back one per piece. Anything
     not gridded in the current build (or a stale grid) just re-arms the
     lazy rebuild, which files the proxy's boxes from _losBoxes. */
  CBZ.losSwapOut = function (pieces, proxy) {
    const blk = CBZ.losBlockers;
    if (!blk || !proxy) return;
    const inSync = !dirty && blk === builtFor && blk.length === builtLen;
    const drop = new Set(pieces);
    let w = 0;
    for (let i = 0; i < blk.length; i++) { const m = blk[i]; if (!drop.has(m)) blk[w++] = m; }
    blk.length = w;
    blk.push(proxy);
    if (!inSync) return;
    const S = new Int32Array(pieces.length);
    for (let i = 0; i < pieces.length; i++) {
      const s = slotsOf(pieces[i]);
      if (!s || s.length !== 1) { for (const m of pieces) { const q = slotsOf(m); if (q) for (const j of q) objs[j] = null; } dirty = true; return; }
      S[i] = s[0];
    }
    for (let i = 0; i < S.length; i++) objs[S[i]] = proxy;
    proxy._losSlots = S; proxy._losJ = S.length ? S[0] : 0; proxy._losN = S.length; proxy._losB = buildId;
    builtLen = blk.length;
  };
  CBZ.losSwapIn = function (proxy, pieces) {
    const blk = CBZ.losBlockers;
    if (!blk || !proxy) return;
    const inSync = !dirty && blk === builtFor && blk.length === builtLen;
    const S = inSync ? slotsOf(proxy) : null;
    let w = 0, had = false;
    for (let i = 0; i < blk.length; i++) { const m = blk[i]; if (m === proxy) { had = true; continue; } blk[w++] = m; }
    blk.length = w;
    for (let i = 0; i < pieces.length; i++) blk.push(pieces[i]);
    if (!inSync) return;
    if (!had || !S || S.length !== pieces.length) { if (S) for (const j of S) objs[j] = null; dirty = true; return; }
    for (let i = 0; i < S.length; i++) {
      const m = pieces[i], j = S[i];
      objs[j] = m; m._losJ = j; m._losN = 1; m._losB = buildId; m._losSlots = null;
    }
    proxy._losSlots = null; proxy._losB = -1;
    builtLen = blk.length;
  };
})();
