/* ============================================================
   systems/physics.js — player movement, gravity, and circle-vs-box
   collision resolution against the world colliders.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const { player, playerChar, keys, lerpAngle, animChar } = CBZ;
  const T = CBZ.TUNE;

  // vertical-physics constants (survival's multi-storey buildings)
  // STEP_UP lowered 0.9→0.45 (Source sv_stepsize≈18u/0.45m; Unity stepOffset
  // 0.1-0.4m): the old 0.9 over-climbed and let the player snap up nearly a
  // whole flight in one frame, which jittered and let groundAt grab a far higher
  // ramp top across a seam. 0.45 still clears every real riser (~0.18m) and curbs
  // but no longer over-reaches. The stairs are now a CONTINUOUS ramp collider
  // (buildings.js), so the player follows a smooth slope, not tread-by-tread.
  const STEP_UP = 0.45;     // auto-climb a riser/curb/sill, not a whole flight
  const STEP_DOWN = 0.9;    // small drops you step down; bigger ones you fall off
  const SNAP_DOWN = 0.35;   // ~one riser + margin: max distance we GLUE feet to a
                            // floor a hair below them (kills descend-bounce / the
                            // "airborne off each nosing → fall through" bug). A
                            // real ledge (drop > SNAP_DOWN) still falls normally.
  const BODY_H = 1.7;       // collision body height for height-gated walls
  // THE STEP LINE. Walking bodies (player, peds) hand collide() their feet
  // RAISED by this much, so a banded box whose top is under it is strode over
  // rather than pushed back from (see REAL STEP-UP ONTO SOLID STEPS).
  const STEP_SOLID = 0.42;
  // An OBJECT (c.noStep: furniture, cars) is never strode onto. collide()
  // takes the step line back off its feet for those, so a sofa seat is a
  // blocker at shin height, and stepTopAt() only lets you stand on its top
  // once your feet are already there (you jumped or vaulted up).
  const ON_TOP_EPS = 0.05;
  // A box narrower than this (a handrail, a balustrade, a parapet coping, a
  // fence, a sofa back) is never a FLOOR: a foot cannot be planted on it, so
  // stepTopAt does not stand a body on its top. It stays a blocker.
  const STAND_MIN = 0.25;
  const AIR_STEER = 0.7;          // 1/s: how much the stick bends a flight (on foot it is 11-14)
  /* AIR DRAG on a falling body: drag = k v^2 with k set so a man tops out at
     ~54 m/s (belly-to-earth terminal velocity). Without it a fall from the
     160 m executive floor hit the street at 84 m/s and nothing ever slowed. */
  const FALL_TERMINAL = 54;
  const FALL_DRAG = 1 / (FALL_TERMINAL * FALL_TERMINAL);
  CBZ.FALL_TERMINAL = FALL_TERMINAL;   // grapple.js drags thrown bodies by the same air
  function airFall(p, h) {
    const g = (CBZ.TUNE && CBZ.TUNE.gravity) || 22;
    const v = p.vy || 0;
    p.vy = v - g * h + (v < 0 ? g * FALL_DRAG * v * v * h : 0);
  }

  // ---- static-world collision broad phase ---------------------------
  // Most colliders are inert walls and props. Index their expanded bounds
  // once, then resolve an actor against only the bucket under its feet.
  // This changes actor-vs-world collision from O(all walls) to O(local walls).
  const COL_CELL = 8;
  const COL_PAD = 1.0;      // larger than any actor radius in this game
  const COL_OFF = 16000;    // keys < 2^30: small integers, not boxed doubles (8 m cells: +-128 km)
  const COL_SPAN = 32000;
  const EMPTY_COLS = [];
  const colBuckets = new Map();
  const _bucketPool = [];
  const POOL_KEEP = 512;      // spare lists kept between edits: each still has the room it grew to
  let colCount = -1, colDirty = true;
  // the collider object at index colCount - 1 when the grid last matched the
  // array: a plain push leaves it where it was (see gridFresh)
  let colTail = null;
  function tailMark() { colTail = colCount > 0 ? CBZ.colliders[colCount - 1] : null; }

  function colKey(gx, gz) { return ((gx + COL_OFF) * COL_SPAN + (gz + COL_OFF)) | 0; }   // (int32: a small-integer Map key, never a boxed double)

  /* WHAT THE GRID COST, for the tools: every full rebuild and how many boxes
     it filed (CBZ.colliderGridWork). A rebuild is the price of ONE edit that
     did not go through colliderAdd / colliderRemove / colliderRemoveMany. */
  const gridWork = { rebuilds: 0, rebuiltBoxes: 0, dirtied: 0 };
  CBZ.colliderGridWork = gridWork;
  /* IS THIS MESH SOMEBODY'S WALL? Every streamed parcel that settled asked it of its
     meshes twice (core/citystream.js freeStaticArrays, systems/gore.js) by laying the
     ref of every one of the world's 57 thousand boxes in a new Set first. A box says it
     once, as it is filed; one that has no mesh yet is asked again at the next question,
     and whoever gives a filed box its mesh later says so (colliderRefSay).
     (Once a wall, always a wall: nobody takes a mesh's corners away for a box that is
     gone.) */
  const refSeen = new WeakSet(), refLate = [];
  function refAsk() { for (let i = 0; i < refLate.length; i++) { const r = refLate[i].ref; if (r && typeof r === "object") refSeen.add(r); } refLate.length = 0; }
  function refNote(c) {
    const r = c.ref;
    if (r && typeof r === "object") refSeen.add(r); else if (r === undefined || r === null) { refLate.push(c); if (refLate.length > 131072) refAsk(); }
  }
  CBZ.colliderRefSay = function (o) { if (o && typeof o === "object") refSeen.add(o); };
  let refStale = false;                        // (boxes were changed by hand since: every one is asked for its mesh again)
  CBZ.colliderRefHas = function (o) {
    gridFresh();
    if (refStale) { refStale = false; refLate.length = 0; for (const c of CBZ.colliders) { const r = c.ref; if (r === undefined || r === null || !refSeen.has(r)) refNote(c); } }
    if (refLate.length) refAsk(); return refSeen.has(o);
  };
  // a box's place in CBZ.colliders relative to every other indexed box (see
  // CBZ.collidersNearOrdered): stamped as it is filed, always in array order
  let ordSeq = 0;
  const filed = [];                  // _ord -> the box that is filed under it, or null (a copy of a box has its number too, and is not)
  /* WHERE A SQUARE'S BOXES LIE, AS NUMBERS. A square of eight metres in town holds twenty to a hundred boxes, made in
     three hundred and seventy places with a hundred and twenty sets of fields, and a man who asks what he touches read
     the bounds of every one of them off the box itself: that was most of what a collide took. The bounds are written down
     once for a square somebody asks (four floats a box, in the bucket's order), and only a box whose bounds come within
     a metre of the question is looked at. The metre is COL_PAD: by so much a box may shift without telling the grid, as
     ever; whoever moves one further says so (colliderMoved, markCollidersDirty). Heights are always asked of the box: a door
     is opened by its heights. */
  function boundsOf(b) {
    let B = b.bb; const n = b.length; if (B && b.bn === n) return B;
    if (!B || B.length < n * 4) B = new Float32Array(Math.max(16, n + (n >> 2)) * 4);
    for (let i = 0, q = 0; i < n; i++, q += 4) { const c = b[i]; if (c.minX == null) { B[q] = B[q + 1] = B[q + 2] = B[q + 3] = NaN; continue; } B[q] = c.minX - COL_PAD; B[q + 1] = c.maxX + COL_PAD; B[q + 2] = c.minZ - COL_PAD; B[q + 3] = c.maxZ + COL_PAD; }
    b.bb = B; b.bn = n; return B;
  }
  function rebuildColliderGrid() {
    colBuckets.forEach(function (b) { b.length = 0; b.bb = null; if (_bucketPool.length < 32768) _bucketPool.push(b); });
    colBuckets.clear();
    const cols = CBZ.colliders;
    gridWork.rebuilds++; gridWork.rebuiltBoxes += cols.length;
    for (let i = 0; i < filed.length; i++) if (filed[i] && filed[i]._ord === i) filed[i]._ord = null;
    ordSeq = filed.length = refLate.length = 0;
    for (let i = 0; i < cols.length; i++) gridInsert(cols[i]);
    if (_bucketPool.length > POOL_KEEP) _bucketPool.length = POOL_KEEP;    // (what this rebuild did not take back)
    refStale = false;
    colCount = cols.length;
    colDirty = false;
    tailMark();
    CBZ.colliderBroadphaseStats = { colliders: colCount, buckets: colBuckets.size };
  }
  // into the squares its bounds reach, last in each; _g0 and _g1 say which those are (the least square and the greatest; none: _g1 < _g0)
  function reach(c, out) {
    const x0 = Math.floor((c.minX - COL_PAD) / COL_CELL), x1 = Math.floor((c.maxX + COL_PAD) / COL_CELL), z0 = Math.floor((c.minZ - COL_PAD) / COL_CELL), z1 = Math.floor((c.maxZ + COL_PAD) / COL_CELL);
    if (x0 <= x1 && z0 <= z1) { out[0] = colKey(x0, z0); out[1] = colKey(x1, z1); } else { out[0] = 0; out[1] = -1; }
  }
  const _rc = [0, 0];
  function file(c) {
    reach(c, _rc); const g0 = c._g0 = _rc[0], g1 = c._g1 = _rc[1]; if (g1 < g0) return;
    const w = (g1 - g0) % COL_SPAN;
    for (let row = g0; row + w <= g1; row += COL_SPAN) for (let key = row; key <= row + w; key++) {
      let bucket = colBuckets.get(key);
      if (!bucket) { bucket = _bucketPool.length ? _bucketPool.pop() : []; colBuckets.set(key, bucket); }
      bucket.push(c); bucket.bn = -1;
    }
  }
  /* SOMEBODY CHANGED THE LIST BY HAND (markCollidersDirty, a splice): what is filed is held against what is there, and only what is
     new, gone or elsewhere is filed again. All of them again were 20 to 36 ms each time in Gang City, in whatever step asked next. False: they stand
     in another order, or one stands there twice; then it is made anew. */
  function reconcile() {
    const cols = CBZ.colliders, n = cols.length, S = ++colQueryId; if (!filed.length) return false;
    let last = -1, i = 0;
    for (; i < n; i++) { const c = cols[i], o = c._ord; if (o == null || o <= last || filed[o] !== c) break; last = o; c._qSeen = S; }
    for (let k = i; k < n; k++) if (cols[k]._ord != null && filed[cols[k]._ord] === cols[k]) return false;       // (after the first new one only new ones)
    for (let k = 0; k < filed.length; k++) if (filed[k] && filed[k]._ord !== k) return false;                  // (it stood there twice)
    for (let k = 0; k < filed.length; k++) { const c = filed[k]; if (c && c._qSeen !== S) unfile(c); }          // (gone: filed, and not in the list)
    colBuckets.forEach(function (b) { b.bn = -1; });                          // (and any may have shifted within its squares)
    for (let k = 0; k < i; k++) { const c = cols[k]; reach(c, _rc); if (_rc[0] !== c._g0 || _rc[1] !== c._g1) refile(c); }
    if (ordSeq > i * 2 + 4096) { for (let k = 0; k < i; k++) { cols[k]._ord = k; filed[k] = cols[k]; } filed.length = ordSeq = i; }      // (numbered closely again)
    for (; i < n; i++) gridInsert(cols[i]);
    colCount = n; colDirty = false; refStale = true; tailMark(); gridWork.reconciled = (gridWork.reconciled | 0) + 1;
    return true;
  }
  // true when the square lies in what _g0 and _g1 reach
  function within(key, g0, g1) { if (g1 < g0 || key < g0 || key > g1) return false; const w = (g1 - g0) % COL_SPAN; return (key - g0) % COL_SPAN <= w; }
  // out of its squares, as it was filed
  function unfile(c) {
    const g0 = c._g0, g1 = c._g1; let ok = c._ord != null && filed[c._ord] === c; if (!ok) return false;
    filed[c._ord] = null; c._ord = null; if (g1 < g0) return true;
    const w = (g1 - g0) % COL_SPAN;
    for (let row = g0; row + w <= g1; row += COL_SPAN) for (let key = row; key <= row + w; key++) if (!bucketDrop(key, c)) ok = false;
    return ok;
  }
  // it reaches other squares than it did: out of those it has left, into the new ones at its own place in the list's order
  function refile(c) {
    const a0 = c._g0, a1 = c._g1; reach(c, _rc); const g0 = c._g0 = _rc[0], g1 = c._g1 = _rc[1];
    if (a1 >= a0) { const w = (a1 - a0) % COL_SPAN; for (let row = a0; row + w <= a1; row += COL_SPAN) for (let key = row; key <= row + w; key++) if (!within(key, g0, g1)) bucketDrop(key, c); }
    if (g1 >= g0) { const w = (g1 - g0) % COL_SPAN; for (let row = g0; row + w <= g1; row += COL_SPAN) for (let key = row; key <= row + w; key++) {
      let b = colBuckets.get(key); if (b) b.bn = -1; if (within(key, a0, a1)) continue;
      if (!b) { b = _bucketPool.length ? _bucketPool.pop() : []; b.bn = -1; colBuckets.set(key, b); }
      let i = b.length; while (i > 0 && b[i - 1]._ord > c._ord) i--;
      if (i === b.length) b.push(c); else b.splice(i, 0, c);
    } }
  }

  CBZ.markCollidersDirty = function () { colDirty = true; gridWork.dirtied++; };

  /* INCREMENTAL EDITS. The city holds ~142k colliders; a full rebuild costs
     tens of ms, and it used to run once per EDIT whenever a query landed
     between two edits. An aircraft crash bursts up to 50 panes, and each
     burst spliced one pane collider out and then spawned glass debris whose
     birth query (queryCollidersNear) rebuilt the whole grid — dozens of
     rebuilds in one frame, a multi-second hitch. Every settled solid debris
     piece and every carved window then cost one more rebuild on later frames.
     These three edit the grid in place (the cells the box covers) instead.
     They produce the grid a full rebuild would: an added box is appended to
     the end of its buckets exactly as it is appended to the array, a removed
     one leaves each bucket in order, and a shrink only drops the cells the
     box no longer reaches. If the grid was already stale (someone pushed or
     spliced without these), they fall back to the old lazy full rebuild. */
  function gridInsert(c) { filed[ordSeq] = c; c._ord = ordSeq++; refNote(c); file(c); }          // (only ever called for a box appended to the array)
  function bucketDrop(key, c) {
    const bucket = colBuckets.get(key), i = bucket ? bucket.indexOf(c) : -1;
    if (i < 0) return false;
    bucket.splice(i, 1); bucket.bn = -1;
    if (!bucket.length) { bucket.bb = null; colBuckets.delete(key); if (_bucketPool.length < POOL_KEEP) _bucketPool.push(bucket); }
    return true;
  }
  // (what was only pushed since is taken up first: a builder that puts up ten walls and takes one out had the whole grid made anew)
  function gridInSync() {
    const cols = CBZ.colliders; if (colDirty || colCount > cols.length || (colCount && cols[colCount - 1] !== colTail) || (!colCount && cols.length)) return false;
    if (colCount < cols.length) { for (let i = colCount; i < cols.length; i++) gridInsert(cols[i]); colCount = cols.length; tailMark(); }
    return true;
  }
  // push one collider onto CBZ.colliders and index it
  CBZ.colliderAdd = function (c) {
    const sync = gridInSync();
    CBZ.colliders.push(c);
    if (sync) { gridInsert(c); colCount++; tailMark(); }
    return c;
  };
  // splice one collider out of CBZ.colliders and unindex it. `at` is an
  // optional known array index (a caller already walking the array).
  CBZ.colliderRemove = function (c, at) {
    const cols = CBZ.colliders;
    const i = at != null && cols[at] === c ? at : cols.indexOf(c);
    if (i < 0) return false;
    const sync = gridInSync();
    cols.splice(i, 1);
    if (sync) { if (unfile(c)) { colCount--; tailMark(); } else colDirty = true; }
    else colDirty = true;
    return true;
  };
  /* BULK, FOR THE STREAMER (core/citystream.js). A park took a job's walls
     out and an unpark or a finished job put them back, each with a full
     rebuild of the ~140k-box grid on the next query: tens of ms and a few MB
     of fresh bucket arrays, several times a second while driving. These
     edit only the cells the job's boxes cover. */
  CBZ.colliderAddMany = function (list) {
    if (!list || !list.length) return;
    const sync = gridInSync(), cols = CBZ.colliders;
    for (let i = 0; i < list.length; i++) { cols.push(list[i]); if (sync) gridInsert(list[i]); }
    if (sync) { colCount = cols.length; tailMark(); }
  };
  // `list` may be an array or a Set (a building teardown already holds one).
  CBZ.colliderRemoveMany = function (list, gone) {                // (gone: an array that takes what was found and left)
    if (!list || !(list.length || list.size)) return 0;
    const cols = CBZ.colliders, sync = gridInSync(), drop = list instanceof Set ? list : new Set(list);
    let w = 0, n = 0, i = 0;
    const out = function (c) { n++; if (gone) gone.push(c); if (sync && !unfile(c)) colDirty = true; };
    /* (what a house put into the list lies there in one piece, as it was put in: found by its first box and taken out whole. Every
       one of 145 thousand was asked whether it was to go, 20 ms and more for each house that left) */
    const L = Array.isArray(list) ? list : Array.from(list), at = cols.indexOf(L[0]);
    if (at >= 0) { let k = 1; while (k < L.length && cols[at + k] === L[k]) k++; if (k === L.length) { for (k = 0; k < L.length; k++) out(L[k]); w = at; i = at + k; } }
    if (!n) for (; i < cols.length && n < L.length; i++) { const c = cols[i]; if (drop.has(c)) out(c); else cols[w++] = c; }
    if (w !== i) while (i < cols.length) cols[w++] = cols[i++]; else w = cols.length;
    cols.length = w;
    if (n) {
      if (sync && !colDirty) { colCount = w; tailMark(); }
      else colDirty = true;
      forgetQueries();
    }
    return n;
  };
  // colliders APPENDED since the grid last matched `n0` entries (a streamed
  // job that only pushed): index just those instead of rebuilding
  CBZ.colliderIndexAppended = function (n0) {
    const cols = CBZ.colliders;
    if (colCount !== n0 || cols.length < n0) return false;
    for (let i = n0; i < cols.length; i++) gridInsert(cols[i]);
    colCount = cols.length; colDirty = false; tailMark();
    return true;
  };
  CBZ.colliderGridInSync = gridInSync;
  // PROOF for probes: is the in-place-edited grid bucket-for-bucket, in
  // order, the grid a full rebuild makes right now? (Leaves it rebuilt.)
  CBZ.colliderGridAudit = function () {
    if (!gridInSync()) { rebuildColliderGrid(); return { ok: true, stale: true }; }
    const before = new Map();
    for (const [k, b] of colBuckets) before.set(k, b.slice());
    rebuildColliderGrid();
    let bad = 0;
    if (before.size !== colBuckets.size) bad++;
    for (const [k, b] of colBuckets) {
      const o = before.get(k);
      if (!o || o.length !== b.length) { bad++; continue; }
      for (let i = 0; i < b.length; i++) if (o[i] !== b[i]) { bad++; break; }
    }
    return { ok: bad === 0, mismatched: bad, buckets: colBuckets.size };
  };
  /* MOVED, NOT REBUILT. A chair pushed half a metre threw the whole grid away, every frame it was pushed (systems/pushables.js). It
     leaves the squares it no longer reaches and is filed in the new ones; clipped smaller it only leaves some. */
  CBZ.colliderShrunk = CBZ.colliderMoved = function (c) { if (gridInSync() && c._ord != null && filed[c._ord] === c) refile(c); else colDirty = true; };

  /* APPENDED, NOT REBUILT. ~225 call sites push straight onto CBZ.colliders
     (a parked hull, a streamed job's walls, a door). Each push used to cost
     the NEXT query a full rebuild of the ~145k-box grid (~20 ms): the fort's
     fleet parks one hull a frame on arrival, so whoever asked first that
     frame (the wall-hands probe, systems/verbs_pickup.js) paid ~20 ms a frame
     for it. A push leaves every indexed entry where it was, so the box at
     colCount - 1 is still the one we last indexed; then the new tail is
     filed exactly as a rebuild would file it (appended to its buckets, in
     array order). A splice shifts that slot and falls back to the rebuild. */
  function gridFresh() {
    const cols = CBZ.colliders;
    if (colDirty || colCount !== cols.length) {
      if (!colDirty && colCount > 0 && cols.length > colCount && cols[colCount - 1] === colTail) {
        for (let i = colCount; i < cols.length; i++) gridInsert(cols[i]);
        colCount = cols.length; tailMark();
      } else if (!reconcile()) rebuildColliderGrid();
    }
  }

  // Dedup across grid cells by stamping the collider with the query id — a
  // property compare instead of a Set hash per candidate. Every multi-cell
  // walk in this file (queries, the big-body gather, sweeps, rays) shares it.
  let colQueryId = 0;

  /* CANDIDATES FOR A BODY OF ANY SIZE. The grid files every box into each
     cell its bounds reach PLUS COL_PAD, so the one bucket under a point holds
     every box within COL_PAD of that point. That is plenty for a person
     (0.38-0.55 m) and NOT for the cars (1.0-1.3 m), the truck-spot probes and
     everything else that calls collide() with a bigger radius: a wall 1.1 m
     from a 1.3 m hull sat in the next cell's bucket and the hull drove into
     it. `reach` = how far from (x,z) a box may be and still matter. Up to
     COL_PAD this is the old single Map lookup (no stamp, no copy, no cost);
     past it the neighbouring cells are unioned into a scratch list. */
  const _gather = [];
  function gatherColliders(x, z, reach) {
    gridFresh();
    const ext = reach - COL_PAD;
    if (ext <= 0) return colBuckets.get(colKey(Math.floor(x / COL_CELL), Math.floor(z / COL_CELL))) || EMPTY_COLS;
    const out = _gather;
    let n = 0;
    const qid = ++colQueryId;
    const gx0 = Math.floor((x - ext) / COL_CELL), gx1 = Math.floor((x + ext) / COL_CELL);
    const gz0 = Math.floor((z - ext) / COL_CELL), gz1 = Math.floor((z + ext) / COL_CELL);
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const bucket = colBuckets.get(colKey(gx, gz));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const c = bucket[i];
        if (c._qSeen === qid) continue;
        c._qSeen = qid;
        out[n++] = c;
      }
    }
    out.length = n;
    return out;
  }

  // Broadphase query for systems that need to inspect nearby world geometry
  // without resolving a collision. Callers own/reuse `out`; results are the
  // same collider objects from CBZ.colliders, deduplicated across grid cells.
  // This runs for every steering ped and crowd agent every frame.
  //
  //   queryCollidersNear(x, z, r, out) -> out, out.length = the count
  //   queryCollidersInto(x, z, r, buf) -> the count n; buf[0..n) are the
  //     boxes and buf keeps whatever lies past n (its length is never cut)
  //
  /* ZERO GARBAGE. `out.length = 0` then push() threw the scratch array's
     backing store away on every query and grew it back 4, 8, 16... (a
     debris piece in a tower meets a hundred stacked boxes: ~5 KB of garbage
     per piece per substep). Writing by index and setting the length once
     still trims the store whenever a query returns under half the last one
     and regrows it on the next big one; the Into form never cuts the length,
     so a hot caller that reuses one buffer allocates nothing at all. */
  function queryInto(x, z, radius, out) {
    gridFresh();
    let n = 0;
    const qid = ++colQueryId;
    // same mode gate as collide(): stamped city colliders are phantom walls
    // in the prison/survival coordinate space, so queries skip them there.
    const cityOn = !CBZ.game || CBZ.game.mode === "city";
    const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    const gx0 = Math.floor((x - radius) / COL_CELL), gx1 = Math.floor((x + radius) / COL_CELL);
    const gz0 = Math.floor((z - radius) / COL_CELL), gz1 = Math.floor((z + radius) / COL_CELL);
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const bucket = colBuckets.get(colKey(gx, gz));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const c = bucket[i];
        if ((c._city && !cityOn) || (c._prison && !prisonOn)) continue;
        if (c._qSeen === qid) continue;
        c._qSeen = qid;
        out[n++] = c;
      }
    }
    return n;
  }
  CBZ.queryCollidersInto = queryInto;
  /* THE SAME FOR A RECTANGLE, q: x0, x1, z0, z1, and only the boxes that come within a metre of it, by the squares' numbers
     (boundsOf): the camera's arm is four metres long and was asked against every box of nine squares, ten numbers each. */
  CBZ.queryCollidersRect = function (q, out) {
    gridFresh(); let n = 0; const qid = ++colQueryId, x0 = q[0], x1 = q[1], z0 = q[2], z1 = q[3];
    const cityOn = !CBZ.game || CBZ.game.mode === "city", prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    const gx0 = Math.floor(x0 / COL_CELL), gx1 = Math.floor(x1 / COL_CELL), gz0 = Math.floor(z0 / COL_CELL), gz1 = Math.floor(z1 / COL_CELL);
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const bucket = colBuckets.get(colKey(gx, gz)); if (!bucket) continue;
      const B = boundsOf(bucket);
      for (let i = 0, k = 0; i < bucket.length; i++, k += 4) {
        if (B[k] > x1 || B[k + 1] < x0 || B[k + 2] > z1 || B[k + 3] < z0) continue;
        const c = bucket[i]; if ((c._city && !cityOn) || (c._prison && !prisonOn) || c._qSeen === qid) continue;
        c._qSeen = qid; out[n++] = c;
      }
    }
    return n;
  };
  CBZ.queryCollidersNear = function (x, z, radius, out) {
    out = out || [];
    out.length = queryInto(x, z, radius, out);
    if (out.length && !queryOuts.has(out) && queryOuts.size < 64) queryOuts.add(out);
    return out;
  };
  /* IS ANYTHING SOLID WITHIN r OF HERE (and `up` of this height)? One look on
     the same grid, by the same rules, as the twenty or thirty collide() calls a
     lying or falling body's points would make. Most people go down in the open,
     and there the walls need not be asked anything (city/ragdoll.js,
     systems/bodyfall.js). */
  const _snA = [], _snC = [];
  CBZ.solidNear = function (x, y, z, r, up, skipCar) {
    const n = queryInto(x, z, r, _snA);
    for (let i = 0; i < n; i++) {
      const c = _snA[i];
      if (c.minX == null) return true;
      if (c.maxX < x - r || c.minX > x + r || c.maxZ < z - r || c.minZ > z + r) continue;
      if ((c.y1 != null && c.y1 < y - up) || (c.y0 != null && c.y0 > y + up)) continue;
      return true;
    }
    return !!(CBZ.carCollidersNear && CBZ.cityCars && CBZ.cityCars.length && CBZ.carCollidersNear(x, z, r, skipCar || null, _snC).length);
  };
  /* THE BOXES A WALK OF THE WHOLE ARRAY WOULD MEET NEAR A POINT, IN THE ORDER
     IT WOULD MEET THEM. Half a dozen impact paths (city/buildings.js
     cityDamageBuilding, city/aircraftimpact.js facadeAt + wallNear,
     systems/impactbus.js facadeAt) answer "which wall is this point on" by
     walking all of CBZ.colliders (~49k boxes on a phone, ~145k on a desktop)
     and keeping the FIRST box that qualifies, or the first of the nearest:
     the array's order is part of their answer, which is why they never moved
     to queryCollidersNear (bucket order). This is that walk cut down to the
     cells the point's square reaches: every box whose bounds touch
     [x-r, x+r] x [z-r, z+r] (and some that only come near), each once,
     sorted by its place in the array (_ord, stamped as a box is filed). No
     mode gate: a whole-array walk has none, and the answer has to be the same
     one. tools/impact-scan-check.mjs proves both. */
  function byOrd(a, b) { return a._ord - b._ord; }
  CBZ.collidersNearOrdered = function (x, z, radius, out) {
    gridFresh();
    out = out || [];
    let n = 0;
    const qid = ++colQueryId;
    const gx0 = Math.floor((x - radius) / COL_CELL), gx1 = Math.floor((x + radius) / COL_CELL);
    const gz0 = Math.floor((z - radius) / COL_CELL), gz1 = Math.floor((z + radius) / COL_CELL);
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const bucket = colBuckets.get(colKey(gx, gz));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const c = bucket[i];
        if (c._qSeen === qid) continue;
        c._qSeen = qid;
        out[n++] = c;
      }
    }
    out.length = n;
    if (n > 1) out.sort(byOrd);
    if (n && !queryOuts.has(out) && queryOuts.size < 64) queryOuts.add(out);
    return out;
  };
  /* CBZ.wallBetween(ax, az, bx, bz, y, opts) -> the collider standing between
     two points at height y, or null. "Can a hand get from A to B": the
     interaction registry asks it so nothing is used through a wall.
     A box that holds either end does not count (the item on the counter, the
     ATM set into the wall, the door you are at): only one the segment enters
     AND leaves is between. A box below y (a table, a counter, a low sill) is
     reached over. Oriented boxes are tested in their own frame. */
  const _wbOut = [];
  function insideBox(lx, lz, hw, hd) { return lx > -hw && lx < hw && lz > -hd && lz < hd; }
  CBZ.wallBetween = function (ax, az, bx, bz, y, opts) {
    const skip = opts && opts.skip;
    // a pane standing on a counter (its foot above slotOver) has the slot under
    // it a teller's or a clerk's hand goes through; glass down to the floor does not
    const slotOver = opts && opts.slotOver != null ? opts.slotOver : Infinity;
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    const half = Math.hypot(bx - ax, bz - az) * 0.5;
    if (half < 0.05) return null;
    const n = queryInto(mx, mz, half + 0.5, _wbOut);
    for (let i = 0; i < n; i++) {
      const c = _wbOut[i];
      if (c === skip || c._car || c._out) continue;
      if (c.y0 != null && c.y0 > y) continue;
      if (c.y1 != null && c.y1 < y) continue;
      if (c.y0 != null && c.y0 > slotOver && (c.isGlass || c.grille || (c.ref && c.ref.material && c.ref.material.transparent))) continue;
      let hw, hd, l0x, l0z, l1x, l1z;
      if (c.yaw && c.hw != null) {
        oriTrig(c);
        const co = c._co, si = c._si;
        hw = c.hw; hd = c.hd;
        let rx = ax - c.cx, rz = az - c.cz; l0x = rx * co - rz * si; l0z = rx * si + rz * co;
        rx = bx - c.cx; rz = bz - c.cz; l1x = rx * co - rz * si; l1z = rx * si + rz * co;
      } else {
        hw = (c.maxX - c.minX) * 0.5; hd = (c.maxZ - c.minZ) * 0.5;
        const cx = c.minX + hw, cz = c.minZ + hd;
        l0x = ax - cx; l0z = az - cz; l1x = bx - cx; l1z = bz - cz;
      }
      // a hair of slack so a segment grazing a jamb's corner is not a wall
      hw -= 0.04; hd -= 0.04;
      if (hw <= 0 || hd <= 0) continue;
      if (insideBox(l0x, l0z, hw, hd) || insideBox(l1x, l1z, hw, hd)) continue;
      // slab test: does the segment cross the box?
      const dx = l1x - l0x, dz = l1z - l0z;
      let t0 = 0, t1 = 1;
      if (Math.abs(dx) < 1e-9) { if (l0x <= -hw || l0x >= hw) continue; }
      else {
        let ta = (-hw - l0x) / dx, tb = (hw - l0x) / dx;
        if (ta > tb) { const q = ta; ta = tb; tb = q; }
        if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
        if (t0 >= t1) continue;
      }
      if (Math.abs(dz) < 1e-9) { if (l0z <= -hd || l0z >= hd) continue; }
      else {
        let ta = (-hd - l0z) / dz, tb = (hd - l0z) / dz;
        if (ta > tb) { const q = ta; ta = tb; tb = q; }
        if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
        if (t0 >= t1) continue;
      }
      _wbOut.length = 0;
      return c;
    }
    _wbOut.length = 0;
    return null;
  };
  /* THE LAST ANSWER IS NOT A REFERENCE TO KEEP. Every caller's reusable
     result array (and the collide pass's own) held the walls of its last
     query until its next one, and out at sea between the isles nobody
     queries: a dropped island's walls, their meshes and through them the
     whole island stayed alive (memscope --isles --travel --in-jet). Walls
     leaving the world empty them. */
  const queryOuts = new Set();
  function forgetQueries() {
    for (const o of queryOuts) o.length = 0;
    if (typeof _near !== "undefined") _near.fill(null);
  }

  /* SEGMENT QUERY WITH AN EARLY OUT. combat_iq's position picker asked
     queryCollidersNear for a DISC around each candidate lane (radius half the
     lane + slack — up to ~17 m, twenty-five 8 m cells), had every collider in
     it stamped and pushed into an array, and only THEN walked the array to
     find the first box the lane crosses. With 142k colliders in the city and
     ~40 lanes per pick per shooter, the gather alone profiled at 15% of the
     whole frame during a street fight. This walks the same buckets but tests
     each collider as it is met (cheap slab reject, then the caller's
     predicate) and returns on the first hit — no output array, no stamps,
     and most lanes in a built-up block are blocked within the first cell.
     Duplicates across cells cost a repeated reject, never a wrong answer.

     hit(c) → true if this collider blocks the segment. `pad` widens the cell
     band and the slab reject (a body radius). Same mode gate as collide(). */
  CBZ.segmentHitsCollider = function (ax, az, bx, bz, pad, hit) {
    gridFresh();
    pad = pad || 0;
    const cityOn = !CBZ.game || CBZ.game.mode === "city";
    const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    const minX = Math.min(ax, bx) - pad, maxX = Math.max(ax, bx) + pad;
    const minZ = Math.min(az, bz) - pad, maxZ = Math.max(az, bz) + pad;
    const gx0 = Math.floor(minX / COL_CELL), gx1 = Math.floor(maxX / COL_CELL);
    /* ALONG THE LINE, NOT ALL OVER ITS RECTANGLE. A lane of thirty metres across the corner asked sixteen squares of eight
       metres; it goes through five to seven. A box is filed in every square it comes within a metre of (COL_PAD), so
       the squares the line itself passes hold whatever lies within `pad` of it, up to that metre; a wider pad widens the band.
       And a box the line passes by is turned away by its written bounds, before anybody looks at it. */
    const dx = bx - ax, dz = bz - az, wide = Math.max(0, pad - COL_PAD) + 0.01, steep = Math.abs(dx) > 1e-6 ? dz / dx : 0;
    const len = Math.hypot(dx, dz) || 1, nx = -dz / len, nz = dx / len, nd = nx * ax + nz * az, anx = Math.abs(nx), anz = Math.abs(nz);
    for (let gx = gx0; gx <= gx1; gx++) {
      let z0 = minZ, z1 = maxZ;
      if (steep !== 0 || Math.abs(dx) > 1e-6) {
        // the stretch of it over this column of squares
        const xa = Math.max(gx * COL_CELL - wide, Math.min(ax, bx)), xb = Math.min((gx + 1) * COL_CELL + wide, Math.max(ax, bx));
        const za = az + (Math.min(xa, Math.max(ax, bx)) - ax) * steep, zb = az + (Math.max(xb, Math.min(ax, bx)) - ax) * steep;
        z0 = Math.max(minZ, Math.min(za, zb) - wide); z1 = Math.min(maxZ, Math.max(za, zb) + wide);
      }
      const gz0 = Math.floor(z0 / COL_CELL), gz1 = Math.floor(z1 / COL_CELL);
    for (let gz = gz0; gz <= gz1; gz++) {
      const bucket = colBuckets.get(colKey(gx, gz));
      if (!bucket) continue;
      const B = boundsOf(bucket);
      for (let i = 0, q = 0; i < bucket.length; i++, q += 4) {
        if (B[q] > maxX || B[q + 1] < minX || B[q + 2] > maxZ || B[q + 3] < minZ) continue;
        if (Math.abs(nx * (B[q] + B[q + 1]) * 0.5 + nz * (B[q + 2] + B[q + 3]) * 0.5 - nd) > (anx * (B[q + 1] - B[q]) + anz * (B[q + 3] - B[q + 2])) * 0.5 + pad) continue;
        const c = bucket[i];
        if ((c._city && !cityOn) || (c._prison && !prisonOn)) continue;
        if (c.minX == null) continue;
        // slab reject against the segment's own bounding box first
        if (c.maxX < minX || c.minX > maxX || c.maxZ < minZ || c.minZ > maxZ) continue;
        if (hit(c)) return true;
      }
    }
    }
    return false;
  };
  // ============================================================
  //  SHARED WALL RESOLVER — CBZ.collide  (THE entry every moving
  //  body, player AND NPC, calls each frame to slide out of walls)
  // ============================================================
  //   CBZ.collide(pos, radius, feetY, headY) -> moved:boolean
  //     pos    — {x,z(,y)} mutated in place (the moving body's centre);
  //              pos.y is never touched.
  //     radius — the body's collision radius. The player is 0.38
  //              (TUNE.playerRadius), peds/crowd 0.5, cars 1.0-1.3. ANY
  //              radius is exact: past COL_PAD the candidate gather widens
  //              to the neighbouring cells (gatherColliders above).
  //     feetY  — optional bottom of the body's vertical span.
  //     headY  — optional top of the body's vertical span.
  //   Returns true iff a WORLD collider pushed the body (the old version
  //   returned nothing, and no caller reads it).
  //
  // feetY/headY gate HEIGHT-LIMITED colliders (windows, upper floors,
  // shot-open sill remnants, furniture): a box with c.y0!=null is skipped
  // when the body is entirely below it (headY<=y0) or entirely above it
  // (feetY>=y1). Omit both args and EVERY collider acts full-height.
  //
  // ---- CONVERGED, DEEPEST-FIRST (2026-09-29) ----------------------------
  // This used to be ONE Gauss-Seidel pass in array order: each box pushed
  // the body in turn, and a push out of box 7 could shove it into box 3,
  // which had already been tested. That is the inside-corner bug — a body
  // wedged into two walls came out of one and sat inside the other until
  // next frame, and a narrow wedge pumped it through. Every NPC mover that
  // noticed wrapped it in collideSlide's 3-pass loop; the player never did.
  // Now each pass collects the contacts, resolves them DEEPEST FIRST (each
  // one re-measured from the body's updated position, so a contact the
  // first push already cleared costs nothing), and repeats until a pass
  // finds no contact (cap MAX_PASSES). A body in open air costs exactly one
  // scan, as before; a body on one wall costs one scan plus a re-check of
  // the handful of boxes within reach (the `near` list), not the bucket.
  //
  // ---- ORIENTED COLLIDERS (c.yaw) -----------------------------------
  // An AABB cannot describe a diagonal wall (the speedway fence once had a
  // NINE METRE invisible wall). A collider may carry an oriented body
  // {cx, cz, hw, hd, yaw}: half-extents along the box's own local +x/+z.
  // minX..maxZ stay on the record as the CONSERVATIVE outer AABB, so every
  // broadphase keeps bucketing exactly as before; only the resolve is exact.
  // Build one with CBZ.orientedCollider (below), never by hand.
  //
  // THREE's rotation.y sends local +x -> world (cos,-sin) and local +z ->
  // world (sin,cos); world -> local is its transpose. Getting these the
  // wrong way round is silently wrong at every angle except multiples of
  // 45 deg, which is exactly the range a corner arc lives in.
  const PH = { x: 0, z: 0, d: 0 };       // pushOut's answer: world push + depth
  function oriTrig(c) {
    if (c._triYaw !== c.yaw) { c._triYaw = c.yaw; c._co = Math.cos(c.yaw); c._si = Math.sin(c.yaw); }
  }
  // Minimum-translation push of a circle (x,z,radius) out of collider c.
  // rr = the contact threshold (radius minus a hair, so a body resolved to
  // exactly `radius` is not re-counted as a contact on the next pass).
  // Centre INSIDE the box: out through the nearest face (min-penetration
  // axis), never along a degenerate zero-length normal.
  const PQ = new Float64Array(4);        // pushOut's question: x, z, radius, rr (as arguments each was a boxed number, per box)
  function pushOut(c) {
    const x = PQ[0], z = PQ[1], radius = PQ[2], rr = PQ[3];
    let lx, lz, hw, hd, co = 1, si = 0, ori = false;
    if (c.yaw) {
      oriTrig(c); co = c._co; si = c._si; ori = true;
      const rx = x - c.cx, rz = z - c.cz;
      lx = rx * co - rz * si;              // world -> local
      lz = rx * si + rz * co;
      hw = c.hw; hd = c.hd;
    } else {
      const x0 = c.minX, z0 = c.minZ;
      hw = (c.maxX - x0) * 0.5; hd = (c.maxZ - z0) * 0.5;
      lx = x - (x0 + hw); lz = z - (z0 + hd);
    }
    const qx = lx < -hw ? -hw : (lx > hw ? hw : lx);
    const qz = lz < -hd ? -hd : (lz > hd ? hd : lz);
    const dx = lx - qx, dz = lz - qz;
    const d2 = dx * dx + dz * dz;
    if (!(d2 < rr)) return false;          // also rejects NaN records
    let px, pz;
    if (d2 < 1e-8) {
      const penX = hw - (lx < 0 ? -lx : lx), penZ = hd - (lz < 0 ? -lz : lz);
      if (penX < penZ) { px = (lx < 0 ? -1 : 1) * (penX + radius); pz = 0; PH.d = penX + radius; }
      else { px = 0; pz = (lz < 0 ? -1 : 1) * (penZ + radius); PH.d = penZ + radius; }
    } else {
      const d = Math.sqrt(d2), k = (radius - d) / d;
      px = dx * k; pz = dz * k; PH.d = radius - d;
    }
    if (ori) { PH.x = px * co + pz * si; PH.z = -px * si + pz * co; }   // local -> world
    else { PH.x = px; PH.z = pz; }
    return true;
  }

  /* ---- CARS ARE SOLID TO PEOPLE (2026-10-11) ----------------------------
     OWNER: "players phase through cars ... a person standing looks like
     they're inside a car, standing through the hood."

     ROOT CAUSE: nothing in the single-player game ever told a walking body
     that a car was there. collide() resolved against CBZ.colliders, and no
     car is in CBZ.colliders (it moves; the static grid cannot hold it). The
     only car-vs-person contact was the run-over (city/carstrike.js), which
     fires on a MOVING car's swept footprint — so a parked car, a car in a
     jam, a wreck, or a car that crept into you was air: you walked through
     the bonnet, peds stood inside doors, a cop stood in the boot. (Remote
     players' cars were solid — net/networld.js wrote its own push-out for
     those — and local cars, the commonest case, were not.)

     Now every car in CBZ.cityCars is an oriented box IN THIS resolver: the
     same vehicleDims footprint every other system reads, heading-oriented,
     banded from just above the road to its roof. It joins the SAME
     deepest-first, two-plane solve as the walls, so a body pinned between a
     car and a wall comes out of both in one call instead of being shoved
     back and forth by two resolvers on alternate frames (the jitter).

     Who it applies to: UPRIGHT bodies — radius <= CAR_BODY_R and a feet-to-
     head band of a standing person (or no band). Ragdoll points and corpse
     probes (tiny bands) keep their own car contact in carstrike.js, which
     wraps a body over a bonnet that a full-height box would shove off. Car
     calls (radius >= 1) never see cars here — car-vs-car is vehicles.js's
     SAT. A body never collides with the car it is in (the player's
     _vehicle, its npcDriver) or the car it is boarding (pos.skipCar). */
  const CAR_BODY_R = 0.75;
  const CAR_CELL = 8, CAR_PAD = 3;        // pad: a car may move this far after the per-frame bucket
  const carBuckets = new Map();
  const _carUsed = [];
  let carStale = true, _carGridGen = 0, _carTickN = 0;
  const _carNear = [];
  let _lastGroundCar = null;              // the car that supported the most recent carGroundAt hit
  // CAR_PAD = 3 m covers 4 frames of idle/slow car travel; rebuild immediately when moving fast.
  CBZ.onUpdate(0.02, function () {
    const pl = CBZ.player;
    const fast = !!(pl && (Math.abs(pl.speed || 0) > 4 || ((pl.vx || 0) * (pl.vx || 0) + (pl.vz || 0) * (pl.vz || 0)) > 16));
    if ((++_carTickN & 3) === 0 || !_carUsed.length || fast) carStale = true;
  });
  function carDimsOf(car) { return car._visualDims || car.dims || (car.group && car.group.userData && car.group.userData.vehicleDims) || null; }
  function carBaseY(car) { return (car.group && car.group.position ? car.group.position.y : (car.pos ? car.pos.y : 0)) || 0; }
  // (what the three words below are read from. carProfile keeps the answer as long as they are the same words: every body near a
  // car asks, every frame, and lowering them and a dozen patterns over them was most of what a street of parked cars cost)
  function carWordStyle(car) { const ud = car.group && car.group.userData, vis = ud && ud.carVisual; return (vis && vis.userData && vis.userData.partCtx && vis.userData.partCtx.style) || (ud && ud.carStyle) || ""; }
  function carWordBody(car) { const ud = car.group && car.group.userData; return car._bk || (ud && ud.bodyKind) || (car.model && car.model.body) || ""; }
  function carWordName(car) { return (car.model && car.model.name) || ""; }
  function carBodyKind(style, body, name) {
    const st = String(style).toLowerCase();
    if (/motorcycle|bike/.test(st)) return "bike";
    if (/pickup/.test(st)) return "pickup";
    if (/cybertruck/.test(st)) return "cybertruck";
    if (/van|ambulance|firetruck|bearcat/.test(st)) return "van";
    if (/semi/.test(st)) return "semi";
    const bk = String(body).toLowerCase();
    if (bk) return bk;
    const nm = String(name).toLowerCase();
    if (/\b(pickup|truck|f-?150|hilux|raptor|ram)\b/.test(nm)) return "pickup";
    if (/\b(suv|tahoe|rover|explorer|escalade|interceptor)\b/.test(nm)) return "suv";
    if (/\b(van|ambulance|fire|swat|bearcat)\b/.test(nm)) return "van";
    if (/\b(semi|tractor|trailer)\b/.test(nm)) return "semi";
    if (/\b(bike|moto|ducati|ninja)\b/.test(nm)) return "bike";
    return "sedan";
  }
  function carPartCtx(car) {
    const ud = car && car.group && car.group.userData;
    if (!ud) return null;
    const vis = ud.carVisual;
    return (vis && vis.userData && vis.userData.partCtx) || ud.partCtx || null;
  }
  function clampN(v, a, b) { return v < a ? a : (v > b ? b : v); }
  // Real contoured surface & collision profile of a road car in its local frame
  // (+Z nose, -Z tail, +X left, Y up from ground). Reads playercars.js's exact
  // loft partCtx when present; falls back to per-bodyKind proportions fitted to
  // vehicleDims so box bodies, proxies and headless tests behave identically.
  function carProfile(car) {
    const d = carDimsOf(car);
    if (!d) return null;
    const ctx = carPartCtx(car);
    const p = car._surfProf, wS = carWordStyle(car), wB = carWordBody(car), wN = carWordName(car);
    let kind;
    if (p && p._wS === wS && p._wB === wB && p._wN === wN) kind = p._wK;
    else { kind = carBodyKind(wS, wB, wN); if (p) { p._wS = wS; p._wB = wB; p._wN = wN; p._wK = kind; } }
    const w = Math.max(0.6, +d.width || 2), l = Math.max(1.2, +d.length || 4.4), h = Math.max(0.6, +d.height || 1.5);
    if (p && p._d === d && p._ctx === ctx && p._w === w && p._l === l && p._h === h && p._kind === kind) return p;
    const hw = w * 0.5, hl = l * 0.5;
    let zN = hl, zT = -hl, zCowl, zRoofF, zRoofR, zDeck;
    let yNose, yCowl, yRoof = h, yDeck, yTail, roofHw = hw * 0.84;
    let bed = null;
    const bike = kind === "bike" || kind === "motorcycle";
    if (ctx && !bike) {
      if (ctx.frontZ != null) zN = +ctx.frontZ;
      if (ctx.rearZ != null) zT = +ctx.rearZ;
      if (ctx.roofY != null && ctx.roofY > 0.5) yRoof = +ctx.roofY;
      zCowl = clampN(ctx.zCowl != null ? +ctx.zCowl : hl * 0.42, zT, zN);
      const rfRaw = ctx.zRoofF != null ? +ctx.zRoofF : (ctx.roofZ != null && ctx.roofLen != null ? +ctx.roofZ + (+ctx.roofLen) * 0.5 : zCowl - 0.6);
      const rrRaw = ctx.zRoofR != null ? +ctx.zRoofR : (ctx.roofZ != null && ctx.roofLen != null ? +ctx.roofZ - (+ctx.roofLen) * 0.5 : -hl * 0.4);
      zRoofF = clampN(rfRaw, zT, zCowl);
      zRoofR = clampN(rrRaw, zT, zRoofF);
      zDeck = clampN(ctx.zDeck != null ? +ctx.zDeck : zRoofR - 0.3, zT, zRoofR);
      yNose = ctx.noseTopY != null ? +ctx.noseTopY : yRoof * 0.58;
      yCowl = ctx.yCowl != null ? +ctx.yCowl : (ctx.beltY != null ? +ctx.beltY + 0.03 : yRoof * 0.68);
      yDeck = ctx.yDeck != null ? +ctx.yDeck : (ctx.beltY != null ? +ctx.beltY + 0.03 : yCowl);
      yTail = ctx.tailTopY != null ? +ctx.tailTopY : yDeck;
      if (ctx.roofW != null && ctx.roofW > 0.3) roofHw = Math.min(hw, +ctx.roofW * 0.5);
      if (ctx.bed && ctx.bed.z1 > ctx.bed.z0) {
        const wy = ctx.bed.wallY != null ? +ctx.bed.wallY : Math.max(yDeck, yTail);
        bed = {
          z0: +ctx.bed.z0, z1: +ctx.bed.z1,
          floorY: +ctx.bed.floorY,
          halfX: Math.max(0.4, Math.min(hw - 0.06, +ctx.bed.halfX || (hw - 0.14))),
          wallY: Math.max(+ctx.bed.floorY + 0.22, wy),
        };
      }
    } else if (kind === "pickup") {
      zCowl = hl * 0.44; zRoofF = hl * 0.24; zRoofR = -hl * 0.22; zDeck = -hl * 0.25;
      yNose = h * 0.64; yCowl = h * 0.67; yDeck = h * 0.66; yTail = h * 0.66;
      roofHw = hw * 0.88;
      bed = { z0: -hl + 0.08, z1: -hl * 0.27, floorY: h * 0.48, halfX: Math.max(0.45, hw - 0.14), wallY: h * 0.66 };
    } else if (kind === "cybertruck") {
      zCowl = hl * 0.52; zRoofF = hl * 0.08; zRoofR = hl * 0.04; zDeck = -hl * 0.94;
      yNose = h * 0.57; yCowl = h * 0.74; yDeck = h * 0.73; yTail = h * 0.72;
      roofHw = hw * 0.78;
    } else if (kind === "van" || kind === "semi" || kind === "ambulance" || kind === "firetruck" || kind === "bearcat") {
      zCowl = hl * 0.78; zRoofF = hl * 0.62; zRoofR = zT; zDeck = zT;
      yNose = h * 0.48; yCowl = h * 0.58; yDeck = h; yTail = h;
      roofHw = hw * 0.94;
    } else if (kind === "suv" || kind === "hatch") {
      zCowl = hl * 0.46; zRoofF = hl * 0.20; zRoofR = -hl * 0.78; zDeck = -hl * 0.88;
      yNose = h * 0.56; yCowl = h * 0.65; yDeck = h * 0.65; yTail = h * 0.63;
      roofHw = hw * 0.86;
    } else if (kind === "coupe" || kind === "sports") {
      zCowl = hl * 0.36; zRoofF = hl * 0.04; zRoofR = -hl * 0.28; zDeck = -hl * 0.72;
      yNose = h * 0.44; yCowl = h * 0.68; yDeck = h * 0.78; yTail = h * 0.74;
      roofHw = hw * 0.76;
    } else if (bike) {
      zCowl = hl * 0.3; zRoofF = 0; zRoofR = -hl * 0.5; zDeck = -hl;
      yNose = h * 0.75; yCowl = h; yDeck = h * 0.85; yTail = h * 0.8;
      roofHw = hw;
    } else {
      // sedan / muscle / lowrider / police cruiser
      zCowl = hl * 0.42; zRoofF = hl * 0.12; zRoofR = -hl * 0.36; zDeck = -hl * 0.68;
      yNose = h * 0.50; yCowl = h * 0.67; yDeck = h * 0.70; yTail = h * 0.67;
      roofHw = hw * 0.82;
    }
    const out = {
      _d: d, _ctx: ctx, _w: w, _l: l, _h: h, _kind: kind, _wS: wS, _wB: wB, _wN: wN, _wK: kind,
      hw, hl, H: h, zN, zT, zCowl, zRoofF, zRoofR, zDeck,
      yNose, yCowl, yRoof, yDeck, yTail, roofHw, bed, bike, kind,
    };
    car._surfProf = out;
    return out;
  }
  function carOpenTrunk(car) {
    if (!car || !CBZ.carTrunk || !CBZ.carTrunk.lidOpen || !CBZ.carLid) return null;
    if (!(CBZ.carTrunk.lidOpen(car) > 0.65)) return null;
    const L = CBZ.carLid(car);
    if (!L || L.kind !== "boot" || !L.cavity) return null;
    return L.cavity;
  }
  function carOpenHold(car, pos) {
    const h = car && car.hold;
    if (!h || h.inert || !h._hold || !h._hold.floor) return null;
    const H = h._hold;
    const open = (H.rampT > 0.15) || H.phase !== "closed" ||
      (pos && h.contains && h.contains(pos.x, (pos.y || 0) + 0.5, pos.z));
    if (!open) return null;
    const f = H.floor;
    return { z0: f.z - f.d * 0.5, z1: f.z + f.d * 0.5, floorY: f.top, roofY: H.roof, halfX: f.w * 0.5 };
  }
  // Exact local walkable height above carBaseY(car) at local (lx, lz), or NaN
  // where there is no standable surface (outside hull, bike, hold interior
  // owned by movingPlatform, or a narrow pickup bed rail unless allowRim=true).
  function carSurfaceAt(car, lx, lz, fromY, allowRim) {
    const P = carProfile(car);
    if (!P || P.bike) return NaN;
    if (lx < -P.hw - 0.002 || lx > P.hw + 0.002 || lz < P.zT - 0.002 || lz > P.zN + 0.002) return NaN;
    const base = carBaseY(car);
    const hold = carOpenHold(car, null);
    const rawHold = !hold && car.hold && !car.hold.inert && car.hold._hold && car.hold._hold.floor ? car.hold._hold : null;
    if ((hold || rawHold) && fromY != null) {
      const hz0 = hold ? hold.z0 : rawHold.floor.z - rawHold.floor.d * 0.5;
      const hz1 = hold ? hold.z1 : rawHold.floor.z + rawHold.floor.d * 0.5;
      const hRoof = hold ? hold.roofY : rawHold.roof;
      // Inside a van/semi hold, platforms_moving owns the floor; only expose the roof up top
      if (lz <= hz1 && lz >= hz0 - 0.1 && (fromY - base) < hRoof - 0.35) return NaN;
    }
    if (P.bed && lz < P.bed.z1) {
      if (lz >= P.bed.z0 && Math.abs(lx) <= P.bed.halfX) return P.bed.floorY;
      return allowRim ? P.bed.wallY : NaN;
    }
    const cav = carOpenTrunk(car);
    if (cav && lz >= cav.z0 && lz <= cav.z1 && Math.abs(lx) <= cav.halfX) {
      return cav.floorY;
    }
    let y;
    if (lz >= P.zCowl) {
      const span = P.zN - P.zCowl;
      const t = span > 0.02 ? clampN((lz - P.zCowl) / span, 0, 1) : 0;
      y = P.yCowl + (P.yNose - P.yCowl) * t;
    } else if (lz >= P.zRoofF) {
      const span = P.zCowl - P.zRoofF;
      const t = span > 0.08 ? clampN((P.zCowl - lz) / span, 0, 1) : 1;
      y = P.yCowl + (P.yRoof - P.yCowl) * t;
    } else if (lz >= P.zRoofR) {
      const edge = P.hw > 0.1 ? Math.min(1, Math.abs(lx) / P.hw) : 0;
      y = P.yRoof - 0.03 * edge * edge;
    } else if (lz >= P.zDeck) {
      const span = P.zRoofR - P.zDeck;
      const t = span > 0.14 ? clampN((lz - P.zDeck) / span, 0, 1) : 0;
      y = P.yDeck + (P.yRoof - P.yDeck) * t;
    } else {
      const span = P.zDeck - P.zT;
      const t = span > 0.02 ? clampN((lz - P.zT) / span, 0, 1) : 1;
      y = P.yTail + (P.yDeck - P.yTail) * t;
    }
    // Slight hill pitch/roll compensation so feet stay flush with tilted bodies
    const g = car.group;
    if (g && g.rotation) {
      if (g.rotation.x) y -= lz * Math.sin(g.rotation.x);
      if (g.rotation.z) y += lx * Math.sin(g.rotation.z);
    }
    return y;
  }
  CBZ.carSurfaceAt = function (car, wx, wz, fromY) {
    if (!car || !car.pos) return NaN;
    const h = +car.heading || (car.group && car.group.rotation ? car.group.rotation.y : 0) || 0;
    const c = Math.cos(h), s = Math.sin(h);
    const dx = wx - car.pos.x, dz = wz - car.pos.z;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const sy = carSurfaceAt(car, lx, lz, fromY, false);
    return sy === sy ? carBaseY(car) + sy : NaN;
  };
  const _carBucketPool = [];              // a parked street rebuilds this every frame: no fresh arrays
  function rebuildCarGrid() {
    carStale = false;
    // Keep the Map hash table alive across frames (only reset every 256 rebuilds)
    // to avoid dropping and regrowing the backing table every frame.
    if (++_carGridGen >= 256) {
      _carGridGen = 0;
      for (let i = 0; i < _carUsed.length; i++) { _carUsed[i].length = 0; _carBucketPool.push(_carUsed[i]); }
      _carUsed.length = 0;
      carBuckets.clear();
    } else {
      for (let i = 0; i < _carUsed.length; i++) _carUsed[i].length = 0;
    }
    // every vehicle world (config.js CBZ.VEHICLE_MODES), each seeing only its own records
    const cars = (!CBZ.game || (CBZ.vehicleModeOn ? CBZ.vehicleModeOn() : CBZ.game.mode === "city")) ? CBZ.cityCars : null;
    if (!cars) return;
    const vw = CBZ.vehicleInWorld, wm = CBZ.game && CBZ.game.mode;
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (!car || car._sleep || !car.pos || !carDimsOf(car)) continue;
      if (vw && wm && !vw(car, wm)) continue;
      const g = car.group;
      // despawned / parked out of the scene (a car carinstances.js draws in a
      // pool has its own group hidden, and is every bit as solid)
      if (g && g.isObject3D && (!g.parent || (g.visible === false && !car._proxy))) continue;
      if (car._roadBody == null) car._roadBody = isTraversalRoadCar(car);
      if (!car._roadBody) continue;                              // boats + aircraft have their own hulls
      const d = carDimsOf(car);
      const hw = (+d.width || 2) * 0.5, hl = (+d.length || 4.4) * 0.5;
      const r = Math.sqrt(hw * hw + hl * hl) + CAR_PAD;
      const x0 = Math.floor((car.pos.x - r) / CAR_CELL) | 0, x1 = Math.floor((car.pos.x + r) / CAR_CELL) | 0;
      const z0 = Math.floor((car.pos.z - r) / CAR_CELL) | 0, z1 = Math.floor((car.pos.z + r) / CAR_CELL) | 0;
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const k = colKey(gx, gz);
        let b = carBuckets.get(k);
        if (!b) { b = _carBucketPool.pop() || []; carBuckets.set(k, b); _carUsed.push(b); }
        b.push(car);
      }
    }
  }
  // Write one local-frame sub-box of a car into a reusable oriented collider slot
  function setCarBox(pool, idx, car, carX, carZ, base, yaw, co, si, ac, as, x0, x1, z0, z1, y0, y1, bedWall) {
    const shw = (x1 - x0) * 0.5, shd = (z1 - z0) * 0.5;
    if (!(shw > 0.015 && shd > 0.015 && y1 > y0 + 0.01)) return idx;
    let r = pool[idx];
    if (!r) r = pool[idx] = { minX: 0, maxX: 0, minZ: 0, maxZ: 0, cx: 0, cz: 0, hw: 1, hd: 1, yaw: 0, y0: 0, y1: 1, ref: null, _car: car, noStep: true, _carBedWall: false };
    const ox = (x0 + x1) * 0.5, oz = (z0 + z1) * 0.5;
    const wx = carX + ox * co + oz * si;
    const wz = carZ - ox * si + oz * co;
    const ex = shw * ac + shd * as, ez = shw * as + shd * ac;
    r.cx = wx; r.cz = wz; r.hw = shw; r.hd = shd;
    r.yaw = (as > 1e-4 && ac > 1e-4) ? yaw : 0;
    r.minX = wx - ex; r.maxX = wx + ex; r.minZ = wz - ez; r.maxZ = wz + ez;
    r.y0 = base + y0; r.y1 = base + y1;
    r._base = base;
    r.ref = car.group || null; r._car = car; r._carBedWall = !!bedWall;
    return idx + 1;
  }
  // Real multi-zone car solids: hood, lower cabin, upper roof, rear deck, hollow
  // pickup bed (with real side walls & tailgate), open sedan trunk, open hold.
  // Invariant: at every walkable (lx, lz) no solid sub-box exceeds carSurfaceAt.
  function carSolids(car, pos) {
    const P = carProfile(car);
    if (!P) return null;
    let st = car._solids;
    if (!st) st = car._solids = { boxes: [], count: 0, minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
    const yaw = +car.heading || (car.group && car.group.rotation ? car.group.rotation.y : 0) || 0;
    const x = car.pos.x, z = car.pos.z, base = carBaseY(car);
    const cav = carOpenTrunk(car);
    const hold = carOpenHold(car, pos);
    const modeKey = (cav ? 2 : 0) | (hold ? 4 : 0);
    if (st._P === P && st._yaw === yaw && st._x === x && st._z === z && st._base === base && st._mk === modeKey) {
      return st;
    }
    st._P = P; st._yaw = yaw; st._x = x; st._z = z; st._base = base; st._mk = modeKey;
    const co = Math.cos(yaw), si = Math.sin(yaw);
    const ac = co < 0 ? -co : co, as = si < 0 ? -si : si;
    const oex = P.hw * ac + P.hl * as, oez = P.hw * as + P.hl * ac;
    st.minX = x - oex; st.maxX = x + oex; st.minZ = z - oez; st.maxZ = z + oez;
    const B = st.boxes;
    let n = 0;
    const hw = P.hw, zN = P.zN, zT = P.zT;
    const roofW = Math.min(hw, P.roofHw + 0.08);
    if (P.bike) {
      n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, hw, zT, zN, 0.18, P.yRoof, false);
    } else if (hold) {
      // Open van/semi cargo hold: under-floor chassis + cab ahead of hold; hold's movingPlatform owns the room walls
      n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, hw, zT, zN, 0.18, Math.max(0.28, hold.floorY), false);
      n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, hw, hold.z1, zN, hold.floorY, P.yRoof - 0.02, false);
    } else if (P.bed) {
      const bd = P.bed;
      const frontY = Math.max(bd.floorY + 0.05, Math.min(P.yNose, P.yCowl));
      // Lower chassis under the bed floor (full footprint)
      n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, hw, zT, zN, 0.18, bd.floorY, false);
      // Front hood + lower cab (ahead of the bed bulkhead)
      n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, hw, bd.z1, zN, bd.floorY, frontY, false);
      // Upper cab / roof (vertical bulkhead at bed.z1 up to windshield top zRoofF)
      n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -roofW, roofW, bd.z1, P.zRoofF, frontY, P.yRoof - 0.02, false);
      // Left bed side wall, right bed side wall, and rear tailgate (hollow bed interior!)
      n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, bd.halfX, hw, bd.z0, bd.z1, bd.floorY, bd.wallY, true);
      n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, -bd.halfX, bd.z0, bd.z1, bd.floorY, bd.wallY, true);
      n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, hw, zT, bd.z0, bd.floorY, bd.wallY, true);
    } else {
      const hoodY = Math.max(0.32, Math.min(P.yNose, P.yCowl));
      const beltY = Math.max(0.36, Math.min(P.yCowl, P.yDeck));
      // Front hood
      n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, hw, P.zCowl, zN, 0.18, hoodY, false);
      // Mid cabin lower body (below belt/windshield base)
      n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, hw, P.zDeck, P.zCowl, 0.18, beltY, false);
      // Upper cabin / roof (starts behind windshield rake so walking up windshield never snags)
      if (P.zRoofF - P.zRoofR > 0.08 && P.yRoof - beltY > 0.08) {
        n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -roofW, roofW, P.zRoofR, P.zRoofF, beltY, P.yRoof - 0.02, false);
      }
      // Rear deck / trunk (hollow when boot lid is open!)
      if (P.zDeck - zT > 0.05) {
        if (cav && cav.z1 > cav.z0) {
          const fl = Math.max(0.28, cav.floorY);
          const rearY = Math.max(fl + 0.05, Math.min(P.yTail, P.yDeck));
          n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, hw, zT, P.zDeck, 0.18, fl, false);
          n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, cav.halfX, hw, cav.z0, cav.z1, fl, rearY, true);
          n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, -cav.halfX, cav.z0, cav.z1, fl, rearY, true);
          n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, hw, zT, cav.z0, fl, rearY, true);
        } else {
          const rearY = Math.max(0.32, Math.min(P.yTail, P.yDeck));
          n = setCarBox(B, n, car, x, z, base, yaw, co, si, ac, as, -hw, hw, zT, P.zDeck, 0.18, rearY, false);
        }
      }
    }
    st.count = n;
    return st;
  }
  function carsNear(pos, x, z, reach, skipCar) {
    if (carStale) rebuildCarGrid();
    _carNear.length = 0;
    if (!carBuckets.size) return 0;
    const b = carBuckets.get(colKey(Math.floor(x / CAR_CELL), Math.floor(z / CAR_CELL)));
    if (!b) return 0;
    const P = CBZ.player, own = P && pos === P.pos ? P._vehicle : null;
    for (let i = 0; i < b.length; i++) {
      const car = b[i];
      if (car === own || car === skipCar || car.pos === pos || (pos && pos.skipCar && (pos.skipCar === car || pos.skipCar === car.group))) continue;
      if (car.npcDriver && car.npcDriver.pos === pos) continue;
      // Walking ON TOP of a car's exterior (hood -> windshield -> roof -> trunk):
      // its sloped shell is underfoot via carGroundAt, not a wall ahead of you.
      // Only keep cavity walls active while actually INSIDE a recessed bed or open trunk
      // (checking local Z as well as Y so standing on a pickup's front hood never matches the rear bed!).
      if (P && pos === P.pos && P._rideCar === car && P.grounded) {
        const prof = carProfile(car);
        const base = carBaseY(car);
        let inCavity = false;
        if (prof && (prof.bed || carOpenTrunk(car))) {
          const ch = +car.heading || (car.group && car.group.rotation ? car.group.rotation.y : 0) || 0;
          const lz = (pos.x - car.pos.x) * Math.sin(ch) + (pos.z - car.pos.z) * Math.cos(ch);
          if (prof.bed && lz <= prof.bed.z1 + 0.05 && pos.y < base + prof.bed.wallY - 0.04) inCavity = true;
          const cav = !inCavity ? carOpenTrunk(car) : null;
          if (cav && lz <= cav.z1 + 0.05 && pos.y < base + Math.min(prof.yTail, prof.yDeck) - 0.04) inCavity = true;
        }
        if (!inCavity) continue;
      }
      const st = carSolids(car, pos);
      if (!st || !st.count) continue;
      if (x < st.minX - reach || x > st.maxX + reach || z < st.minZ - reach || z > st.maxZ + reach) continue;
      for (let k = 0; k < st.count; k++) {
        const c = st.boxes[k];
        if (x < c.minX - reach || x > c.maxX + reach || z < c.minZ - reach || z > c.maxZ + reach) continue;
        _carNear.push(c);
      }
    }
    return _carNear.length;
  }
  // Public query for ragdoll / corpse sweep against nearby parked & stopped cars
  CBZ.carCollidersNear = function (x, z, reach, skipCar, out) {
    out = out || [];
    out.length = 0;
    const cityOn = !CBZ.game || CBZ.game.mode === "city";
    if (!CBZ.cityCars || !(cityOn || !!(CBZ.vehicleModeOn && CBZ.vehicleModeOn()))) return out;
    const n = carsNear(null, x, z, reach, skipCar || null);
    for (let i = 0; i < n; i++) out.push(_carNear[i]);
    _carNear.length = 0;
    return out;
  };
  // Highest walkable car surface under (x, z) reachable from fromY.
  // When walking on the street, cars are noStep (only standable once feet are
  // on/above them); when already riding `ridingCar`, slope step-up (STEP_UP)
  // lets you walk smoothly up the hood and raked windshield onto the roof;
  // when airborne, `extraReach` (knee-tuck) catches hoods, trunks, roofs & beds.
  function carGroundAt(x, z, fromY, footPad, extraReach, ridingCar) {
    _lastGroundCar = null;
    const cityOn = !CBZ.game || CBZ.game.mode === "city" || !!(CBZ.vehicleModeOn && CBZ.vehicleModeOn());
    if (!cityOn || !CBZ.cityCars || !CBZ.cityCars.length) return -Infinity;
    if (carStale) rebuildCarGrid();
    if (!carBuckets.size) return -Infinity;
    const b = carBuckets.get(colKey(Math.floor(x / CAR_CELL), Math.floor(z / CAR_CELL)));
    if (!b) return -Infinity;
    const P = CBZ.player, own = P && P.driving ? P._vehicle : null;
    const pad = footPad || 0, air = extraReach || 0;
    let best = -Infinity, winCar = null;
    for (let i = 0; i < b.length; i++) {
      const car = b[i];
      if (!car || car === own || !car.pos) continue;
      const prof = carProfile(car);
      if (!prof || prof.bike) continue;
      const h = +car.heading || (car.group && car.group.rotation ? car.group.rotation.y : 0) || 0;
      const co = Math.cos(h), si = Math.sin(h);
      const dx = x - car.pos.x, dz = z - car.pos.z;
      const lx = dx * co - dz * si, lz = dx * si + dz * co;
      if (lx < -prof.hw - pad || lx > prof.hw + pad || lz < prof.zT - pad || lz > prof.zN + pad) continue;
      // Query exact point first; only clamp to the outer hull edge when outside it
      // (so walking near a pickup bed wall never clamps up onto the bed rail!)
      let sy;
      if (lx >= -prof.hw && lx <= prof.hw && lz >= prof.zT && lz <= prof.zN) {
        sy = carSurfaceAt(car, lx, lz, fromY, false);
      } else {
        const clx = clampN(lx, -prof.hw, prof.hw), clz = clampN(lz, prof.zT, prof.zN);
        sy = carSurfaceAt(car, clx, clz, fromY, false);
      }
      if (!(sy === sy)) continue;
      const top = carBaseY(car) + sy;
      if (top <= best) continue;
      const reach = fromY + (air > 0 ? Math.max(ON_TOP_EPS, air) : (car === ridingCar ? STEP_UP : ON_TOP_EPS));
      if (top <= reach) { best = top; winCar = car; }
    }
    _lastGroundCar = winCar;
    return best;
  }

  const _carRide = { car: null, x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, vy: 0, launchVx: 0, launchVz: 0, launchT: 0 };
  function snapCarRide(car) {
    if (!car || !car.pos) { _carRide.car = null; return; }
    _carRide.car = car;
    _carRide.x = car.pos.x; _carRide.y = carBaseY(car); _carRide.z = car.pos.z;
    _carRide.h = +car.heading || (car.group && car.group.rotation ? car.group.rotation.y : 0) || 0;
  }
  function clearCarRide(keepLaunch) {
    if (player) player._rideCar = null;
    _carRide.car = null;
    _carRide.vx = _carRide.vz = _carRide.vy = 0;
    if (!keepLaunch) { _carRide.launchVx = _carRide.launchVz = 0; _carRide.launchT = 0; }
  }
  function carryOnCar(dt) {
    const car = player && player._rideCar;
    if (!car || _carRide.car !== car || !player.grounded || player.dead || player.driving ||
        player._traversal || player._swim || player._aircraft || player._doorArc || (player.ko > 0)) {
      if (_carRide.car && (!player || !player._rideCar)) _carRide.car = null;
      return;
    }
    if (!car.pos || (car.dead && !car._husk) || (car.group && car.group.isObject3D && !car.group.parent)) {
      clearCarRide(false);
      return;
    }
    if (!(dt > 0)) dt = 1 / 60;
    const nx = car.pos.x, ny = carBaseY(car), nz = car.pos.z;
    const nh = +car.heading || (car.group && car.group.rotation ? car.group.rotation.y : 0) || 0;
    const rx = _carRide.x, ry = _carRide.y, rz = _carRide.z, rh = _carRide.h;
    let dh = nh - rh;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    if (Math.abs(nx - rx) < 1e-6 && Math.abs(ny - ry) < 1e-6 && Math.abs(nz - rz) < 1e-6 && Math.abs(dh) < 1e-6) {
      _carRide.vx *= 0.5; _carRide.vz *= 0.5; _carRide.vy = 0;
      return;
    }
    const c0 = Math.cos(rh), s0 = Math.sin(rh);
    const dx0 = player.pos.x - rx, dz0 = player.pos.z - rz;
    const lx = dx0 * c0 - dz0 * s0, lz = dx0 * s0 + dz0 * c0;
    const c1 = Math.cos(nh), s1 = Math.sin(nh);
    const wx = nx + lx * c1 + lz * s1, wz = nz - lx * s1 + lz * c1;
    const ddx = wx - player.pos.x, ddz = wz - player.pos.z, ddy = ny - ry;
    if (Math.abs(ddx) > 6 || Math.abs(ddz) > 6 || Math.abs(ddy) > 4 || Math.abs(dh) > 1.0) {
      clearCarRide(false);
      return;
    }
    player.pos.x += ddx; player.pos.z += ddz; player.pos.y += ddy;
    const sy = carSurfaceAt(car, lx, lz, player.pos.y, false);
    if (sy === sy && Math.abs(player.pos.y - (ny + sy)) < 0.35) player.pos.y = ny + sy;
    if (playerChar && playerChar.group) {
      playerChar.group.position.x += ddx;
      playerChar.group.position.z += ddz;
      playerChar.group.position.y += ddy;
      if (dh) playerChar.group.rotation.y += dh;
    }
    player._velPx = player.pos.x; player._velPz = player.pos.z;
    _carRide.vx = ddx / dt; _carRide.vz = ddz / dt; _carRide.vy = ddy / dt;
    _carRide.x = nx; _carRide.y = ny; _carRide.z = nz; _carRide.h = nh;
  }
  CBZ.onUpdate(38.5, carryOnCar);

  /* A BLADE IS NOT A STEP. feetY is the body's feet raised by STEP_SOLID
     (0.42 m) so a stair tread is strode onto, and a jump's apex is 0.96 m
     (jumpVel 6.5, gravity 22): together any box whose top is within 1.38 m
     of where you jumped from was "stepped over" in mid-air. From a 1.1 m
     counter that is everything up to ~2.5 m: the teller glass (2.3 m), a
     cashier cage's bars, an open door's leaf. Nobody strides onto the top
     edge of a 3 cm pane: a box thinner than a foot (< 0.2 m) and taller
     than a step is cleared only by the real feet. Low thin strips (a
     threshold, a kerb edge) keep the stride. */
  function thinBlade(c) {
    if (c._carBedWall || c.y0 == null || c.y1 - c.y0 < 0.5) return false;
    if (c.yaw != null && c.hd != null) return (c.hw < c.hd ? c.hw : c.hd) < 0.1;
    return (c.maxX - c.minX) < 0.2 || (c.maxZ - c.minZ) < 0.2;
  }
  function stepless(c) { return c.noStep || thinBlade(c); }
  /* A box nobody gave a height (some 1,500 posts, kiosks and counters in Gang City) is as high as a man can get on foot. It
     is not a column into the sky: a parachute hit a lamp post at 570 m. What it stands for says how high, twelve metres at least. */
  function openTop(c) {
    if (c._openTop != null) return c._openTop;
    const x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2; let t = (CBZ.floorAt ? +CBZ.floorAt(x, z) || 0 : 0) + 12; const m = c.ref;
    if (m && m.isMesh && m.geometry && !m.isInstancedMesh) { try { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); const y = _openBox.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld).max.y; if (y > t && y < 1e4) t = y + 0.5; } catch (e) {} }
    return (c._openTop = t);
  }
  const _openBox = new THREE.Box3();
  const MAX_PASSES = 4;
  const CT_MAX = 16, NEAR_MAX = 32;
  const PEN_EPS = 1e-4;                  // 0.1 mm: below this a contact is resolved
  const _ctC = new Array(CT_MAX), _ctD = new Float64Array(CT_MAX);
  const _ctX = new Float64Array(CT_MAX), _ctZ = new Float64Array(CT_MAX);   // each contact's push
  const _near = new Array(NEAR_MAX);
  function collide(pos, radius, feetY, headY, opts) {
    const tuck = typeof opts === "number" ? (opts > 0 ? opts : 0) : (opts && opts.airTuck > 0 ? opts.airTuck : 0);
    const colOpts = (opts && typeof opts === "object") ? opts : null;
    // city-owned colliders (stamped by city/mode.js's build) are only solid in
    // city mode: the airport/military rects overlap the prison's coordinate
    // space, and their hidden geometry must not wall off jail rooms.
    const cityOn = !CBZ.game || CBZ.game.mode === "city";
    const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    const rr = radius > PEN_EPS ? (radius - PEN_EPS) * (radius - PEN_EPS) : 0;
    // how far the body may be pushed before its candidate set is stale: the
    // rest of COL_PAD for a person (so the gather stays ONE bucket), a flat
    // quarter metre for anything bigger
    const slack = radius < COL_PAD - 0.25 ? COL_PAD - radius : 0.25;
    const reach = radius + slack;
    let gx = pos.x, gz = pos.z;            // where `cols` was gathered
    let cols = gatherColliders(gx, gz, reach);
    // Cars are solid to upright bodies AND to lying corpses / ragdolls when
    // opts.cars is set (parked & stopped cars — excluding any car actively
    // engaged in carstrike via opts.skipCar).
    const forceCars = !!(colOpts && colOpts.cars);
    const skipCar = colOpts && colOpts.skipCar || null;
    const carsOn = (cityOn || !!(CBZ.vehicleModeOn && CBZ.vehicleModeOn())) && radius <= CAR_BODY_R && (forceCars || !(headY - feetY < 1.0)) && !!CBZ.cityCars;
    let carN = carsOn ? carsNear(pos, gx, gz, reach, skipCar) : 0;
    let nearN = -1;                         // -1: scan the whole gathered list
    let moved = false;
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      const x = pos.x, z = pos.z;
      PQ[0] = x; PQ[1] = z; PQ[2] = radius; PQ[3] = rr;
      if (pass && (x - gx > slack || gx - x > slack || z - gz > slack || gz - z > slack)) {
        gx = x; gz = z; cols = gatherColliders(x, z, reach); nearN = -1;
        if (carsOn) carN = carsNear(pos, x, z, reach, skipCar);
      }
      let n = 0;
      if (nearN < 0) {
        // FULL SCAN: find the contacts, and remember the few boxes within
        // `reach` — the only ones a later pass can possibly touch
        let nn = 0, over = false;
        const nCol = cols.length, B = nCol > 3 && cols !== _gather ? boundsOf(cols) : null, qx0 = x - reach, qx1 = x + reach, qz0 = z - reach, qz1 = z + reach;
        for (let i = 0, N = nCol + carN; i < N; i++) {
          if (B !== null && i < nCol) { const q = i * 4; if (B[q] > qx1 || B[q + 1] < qx0 || B[q + 2] > qz1 || B[q + 3] < qz0) continue; }
          const c = i < nCol ? cols[i] : _carNear[i - nCol];
          if ((c._city && !cityOn) || (c._prison && !prisonOn)) continue;
          // body clears this box. Thin blades (glass panes, bars, open doors)
          // clear only on real feet; standable objects & pickup bed walls clear
          // on real feet while walking and real feet + knee-tuck while jumping.
          // Lying corpses with forceCars collide down to tyre/bumper height (+0.04).
          const cY0 = (forceCars && c._car) ? Math.min(c.y0, (c._base || 0) + 0.04) : c.y0;
          if (cY0 != null) {
            const effFeet = thinBlade(c) ? (feetY - STEP_SOLID)
              : (c.noStep ? (feetY - STEP_SOLID + tuck) : feetY);
            if (headY <= cY0 || effFeet >= c.y1) continue;
          } else if (feetY > 12 && feetY > openTop(c)) continue;
          // (each bound read off the box once: they are made in a hundred shapes, and a decimal read off one of many shapes is a new object)
          const x0 = c.minX, x1 = c.maxX, z0 = c.minZ, z1 = c.maxZ;
          if (!(x >= x0 - reach && x <= x1 + reach && z >= z0 - reach && z <= z1 + reach)) continue;
          if (nn < NEAR_MAX) _near[nn++] = c; else over = true;
          if (!(x >= x0 - radius && x <= x1 + radius && z >= z0 - radius && z <= z1 + radius)) continue;
          if (n < CT_MAX && pushOut(c)) { _ctC[n] = c; _ctD[n] = PH.d; _ctX[n] = PH.x; _ctZ[n] = PH.z; n++; }
        }
        nearN = over ? -1 : nn;
      } else {
        for (let i = 0; i < nearN; i++) {
          const c = _near[i];
          if (!(x >= c.minX - radius && x <= c.maxX + radius && z >= c.minZ - radius && z <= c.maxZ + radius)) continue;
          if (n < CT_MAX && pushOut(c)) { _ctC[n] = c; _ctD[n] = PH.d; _ctX[n] = PH.x; _ctZ[n] = PH.z; n++; }
        }
      }
      if (!n) break;
      // deepest first (insertion sort, n is tiny)
      for (let i = 1; i < n; i++) {
        const c = _ctC[i], d = _ctD[i], hx = _ctX[i], hz = _ctZ[i];
        let j = i - 1;
        while (j >= 0 && _ctD[j] < d) { _ctC[j + 1] = _ctC[j]; _ctD[j + 1] = _ctD[j]; _ctX[j + 1] = _ctX[j]; _ctZ[j + 1] = _ctZ[j]; j--; }
        _ctC[j + 1] = c; _ctD[j + 1] = d; _ctX[j + 1] = hx; _ctZ[j + 1] = hz;
      }
      let from = 0;
      if (n >= 2) {
        // TWO-PLANE SOLVE. Sequential pushes zig-zag down an acute wedge (at
        // 30 deg each pass only closes ~25% of the remaining error), so the
        // two deepest contacts are solved together: each is a half-plane
        // n.p >= b (b = where its push would leave the body), project onto
        // the deepest, then onto the second, and if that breaks the first
        // the answer is where the two lines cross — the one spot that
        // clears both. Exact for two flat faces; a corner contact is its
        // tangent line, and the next pass re-measures anyway.
        const d1 = _ctD[0], d2 = _ctD[1];
        const n1x = _ctX[0] / d1, n1z = _ctZ[0] / d1, n2x = _ctX[1] / d2, n2z = _ctZ[1] / d2;
        const b1 = n1x * x + n1z * z + d1, b2 = n2x * x + n2z * z + d2;
        let px = x, pz = z;
        const v1 = b1 - (n1x * px + n1z * pz);
        if (v1 > 0) { px += n1x * v1; pz += n1z * v1; }
        const v2 = b2 - (n2x * px + n2z * pz);
        if (v2 > 0) {
          const qx = px + n2x * v2, qz = pz + n2z * v2;
          const det = n1x * n2z - n1z * n2x;
          if (b1 - (n1x * qx + n1z * qz) > PEN_EPS && det * det > 1e-6) {
            const ix = (b1 * n2z - n1z * b2) / det, iz = (n1x * b2 - n2x * b1) / det;
            const lim = 4 * radius + d1 + d2;
            if ((ix - x) * (ix - x) + (iz - z) * (iz - z) < lim * lim) { px = ix; pz = iz; }
            else { px = qx; pz = qz; }
          } else { px = qx; pz = qz; }
        }
        pos.x = px; pos.z = pz; moved = true; from = 2;
      }
      for (let i = from; i < n; i++) {
        // re-measured from where the earlier (deeper) pushes left the body
        PQ[0] = pos.x; PQ[1] = pos.z;
        if (pushOut(_ctC[i])) { pos.x += PH.x; pos.z += PH.z; moved = true; }
      }
    }
    if (cols === _gather) _gather.length = 0;   // do not pin removed boxes in the scratch
    if (carN) _carNear.length = 0;
    // MOVING WALLS (systems/platforms_moving.js): same shortest-exit resolver,
    // run in a moving parent's LOCAL frame (a boat's gunwales, a gangway's
    // handrails). Feature-detected + flagged.
    if (CBZ.mpCollide) CBZ.mpCollide(pos, radius, feetY, headY);
    return moved;
  }
  CBZ.collide = collide;
  /* THE SAME, FOR SOMEBODY WHO WALKS: out of it a step's length at a time. collide() answers where the body is clear of
     everything, and for a man caught between a barrier and the truck that came through it that is two metres along the
     barrier: he lay there in one picture and here in the next. So the body goes that way, MOST metres a call, and the rest
     at the next one. -> true while he still has some way to go. Behind the loading card he is simply put there. */
  const MOST = 0.22;
  CBZ.collideWalk = function (pos, radius, feetY, headY, opts) {
    const x = pos.x, z = pos.z; if (!collide(pos, radius, feetY, headY, opts)) return false;
    const dx = pos.x - x, dz = pos.z - z, d = dx * dx + dz * dz;
    if (!(d > MOST * MOST && d < 16) || CBZ.cardUp) return false;
    const k = MOST / Math.sqrt(d); pos.x = x + dx * k; pos.z = z + dz * k; return true;
  };
  // ---- THE ONE PLACE A ROTATED WALL BECOMES A COLLIDER ----------------
  // Builds the record `collide()` reads above: the oriented body PLUS the
  // conservative AABB the broadphase needs. Every ring-walking builder in
  // the game used to derive that AABB itself and then register it as the
  // whole collider — same three lines of yaw-extent trig copied into
  // arena_venue, arena_fights, speedway_structures and continent, each of
  // them correct about the bounding box and wrong about the wall. Two
  // numbers describing one object must never be typed independently.
  //
  //   cx,cz   centre of the box in world space
  //   hw,hd   half-extents along the box's OWN local +x / +z
  //   yaw     rotation about Y, matching THREE's mesh.rotation.y
  //   y0,y1   optional vertical band (omit for a full-height wall)
  //
  // An axis-aligned box (yaw within a hair of a right angle) is returned as
  // a PLAIN AABB with no `yaw`, because the exact path is already exact for
  // those and a straight wall should not pay for the rotation.
  const ORI_EPS = 1e-4;
  CBZ.orientedCollider = function (cx, cz, hw, hd, yaw, y0, y1) {
    yaw = +yaw || 0;
    const co = Math.cos(yaw), si = Math.sin(yaw);
    const ac = co < 0 ? -co : co, as = si < 0 ? -si : si;
    const ex = hw * ac + hd * as, ez = hw * as + hd * ac;   // conservative AABB
    const c = { minX: cx - ex, maxX: cx + ex, minZ: cz - ez, maxZ: cz + ez };
    if (as > ORI_EPS && ac > ORI_EPS) {          // genuinely diagonal
      c.cx = cx; c.cz = cz; c.hw = hw; c.hd = hd; c.yaw = yaw;
    }
    if (y0 != null) { c.y0 = y0; c.y1 = y1; }
    return c;
  };

  // How much solid nothing would this box have added if it had been
  // registered as its own AABB? Builders report it; the gate reads it.
  // (worst-case outward reach past the wall face, on the box's normal)
  CBZ.orientedSlack = function (hw, hd, yaw) {
    const co = Math.cos(yaw), si = Math.sin(yaw);
    const ac = co < 0 ? -co : co, as = si < 0 ? -si : si;
    const ex = hw * ac + hd * as, ez = hw * as + hd * ac;
    return (ex * as + ez * ac) - hd;   // AABB support along the wall normal, minus the wall
  };

  // ---- CBZ.collideSlide — kept name for the NPC movers ------------------
  //   CBZ.collideSlide(pos, radius, feetY, headY) -> moved:boolean
  // collide() now converges on its own (deepest-first, up to MAX_PASSES), so
  // this is collide() plus a "did it actually move" answer: true iff the body
  // was displaced >= CONVERGE_EPS this call (moving walls included). Callers
  // use that to re-pick a waypoint instead of grinding the wall. The old
  // 5th `passes` argument is accepted and ignored.
  const CONVERGE_EPS = 0.002;
  function collideSlide(pos, radius, feetY, headY) {
    const bx = pos.x, bz = pos.z;
    collide(pos, radius, feetY, headY);
    const dx = pos.x - bx, dz = pos.z - bz;
    return dx * dx + dz * dz >= CONVERGE_EPS * CONVERGE_EPS;
  }
  CBZ.collideSlide = collideSlide;

  // ============================================================
  //  CONTINUOUS COLLISION — CBZ.sweepCircle
  // ============================================================
  //   CBZ.sweepCircle(from, to, radius, feetY, headY, out?) -> hit:boolean
  //     from/to — {x,z}: the body centre last settled / now (not mutated)
  //     out     — { hit, t, x, z, nx, nz, c } (a module scratch if omitted)
  //       t     — fraction of from->to at first contact (1 = no hit)
  //       x,z   — the safe centre: the contact point backed off SKIN metres
  //               along the path (== to when nothing is hit)
  //       nx,nz — unit outward surface normal at the contact
  //       c     — the collider hit
  //
  // collide() is a POSITION resolver: it only sees where a body ended up. A
  // body that moved further in one frame than its radius plus half a wall
  // (a sprint at 10 fps, a thrown corpse, a launched bot) ends up with its
  // centre past the wall's middle, and the shortest exit is out the FAR
  // side — it tunnelled. This sweeps the circle analytically along the step
  // (ray vs the box's Minkowski rounded rectangle: two slabs plus four
  // corner circles, in the box's own frame for oriented colliders), so there
  // is no substep count to get wrong: the exact first contact, any speed.
  // Same gates as collide() (city stamp, y0/y1 band vs feetY/headY). A box
  // the body already overlaps at `from` is collide()'s business and is
  // ignored — unless the step drives deeper into it, which counts as t=0.
  const SWEEP = { hit: false, t: 1, x: 0, z: 0, nx: 0, nz: 0, c: null };
  const SW = { t: 0, nx: 0, nz: 0 };
  const SW_SKIN = 0.01;
  // first contact t in [0,tMax) of circle (ax,az)+v*t radius r vs collider c
  function sweepBox(ax, az, vx, vz, r, c, tMax) {
    let ox, oz, lvx, lvz, hw, hd, co = 1, si = 0, ori = false;
    if (c.yaw) {
      oriTrig(c); co = c._co; si = c._si; ori = true;
      const rx = ax - c.cx, rz = az - c.cz;
      ox = rx * co - rz * si; oz = rx * si + rz * co;
      lvx = vx * co - vz * si; lvz = vx * si + vz * co;
      hw = c.hw; hd = c.hd;
    } else {
      hw = (c.maxX - c.minX) * 0.5; hd = (c.maxZ - c.minZ) * 0.5;
      ox = ax - (c.minX + hw); oz = az - (c.minZ + hd);
      lvx = vx; lvz = vz;
    }
    let t = -1, nx = 0, nz = 0;
    // already touching at the start?
    const qx = ox < -hw ? -hw : (ox > hw ? hw : ox), qz = oz < -hd ? -hd : (oz > hd ? hd : oz);
    const sx = ox - qx, sz = oz - qz, s2 = sx * sx + sz * sz;
    if (s2 < r * r) {
      if (s2 < 1e-10) return false;                      // centre inside: collide()'s job
      if (sx * lvx + sz * lvz >= 0) return false;        // leaving (or sliding along) it
      t = 0; const s = Math.sqrt(s2); nx = sx / s; nz = sz / s;
    } else {
      // ray vs the rectangle grown by r on both axes
      const ex = hw + r, ez = hd + r;
      let t0 = -Infinity, t1 = Infinity, axis = -1;
      if (lvx > -1e-12 && lvx < 1e-12) { if (ox < -ex || ox > ex) return false; }
      else {
        let ta = (-ex - ox) / lvx, tb = (ex - ox) / lvx;
        if (ta > tb) { const q = ta; ta = tb; tb = q; }
        if (ta > t0) { t0 = ta; axis = 0; }
        if (tb < t1) t1 = tb;
      }
      if (lvz > -1e-12 && lvz < 1e-12) { if (oz < -ez || oz > ez) return false; }
      else {
        let ta = (-ez - oz) / lvz, tb = (ez - oz) / lvz;
        if (ta > tb) { const q = ta; ta = tb; tb = q; }
        if (ta > t0) { t0 = ta; axis = 1; }
        if (tb < t1) t1 = tb;
      }
      if (t0 > t1 || t1 < 0 || t0 >= tMax) return false;
      let cxn, czn;                                      // the corner to test, if any
      if (t0 < 0) {
        // starts inside the grown rect but clear of the rounded one: it is
        // in a corner square, and only that corner's circle can be met first
        cxn = ox < 0 ? -hw : hw; czn = oz < 0 ? -hd : hd;
      } else {
        const px = ox + lvx * t0, pz = oz + lvz * t0;
        if (axis === 0 && pz >= -hd && pz <= hd) { t = t0; nx = lvx > 0 ? -1 : 1; }
        else if (axis === 1 && px >= -hw && px <= hw) { t = t0; nz = lvz > 0 ? -1 : 1; }
        else { cxn = px < 0 ? -hw : hw; czn = pz < 0 ? -hd : hd; }
      }
      if (t < 0) {
        // ray vs the corner circle (a miss here is a miss: the circle covers
        // the corner square's inner edges, so the face slabs are never
        // reached without meeting it first)
        const mx = ox - cxn, mz = oz - czn;
        const a = lvx * lvx + lvz * lvz, b = mx * lvx + mz * lvz, cc = mx * mx + mz * mz - r * r;
        if (cc > 0 && b > 0) return false;
        const disc = b * b - a * cc;
        if (disc < 0 || a < 1e-18) return false;
        t = (-b - Math.sqrt(disc)) / a;
        if (t < 0) t = 0;
        nx = (mx + lvx * t) / r; nz = (mz + lvz * t) / r;
        const nl = Math.sqrt(nx * nx + nz * nz) || 1; nx /= nl; nz /= nl;
      }
    }
    if (t >= tMax) return false;
    SW.t = t;
    if (ori) { SW.nx = nx * co + nz * si; SW.nz = -nx * si + nz * co; }
    else { SW.nx = nx; SW.nz = nz; }
    return true;
  }
  // opts (optional) — { cars, self }: cars = the road cars are solid to this
  // sweep too (an UPRIGHT body: the same cars collide() puts round it); self =
  // the body's own position object, so it never meets the car it is in or
  // boarding (carsNear's rules)
  function sweepCircle(from, to, radius, feetY, headY, out, opts) {
    out = out || SWEEP;
    const ax = from.x, az = from.z, bx = to.x, bz = to.z;
    const vx = bx - ax, vz = bz - az;
    out.hit = false; out.t = 1; out.x = bx; out.z = bz; out.nx = 0; out.nz = 0; out.c = null;
    const len2 = vx * vx + vz * vz;
    if (!(len2 > 1e-12)) return false;
    gridFresh();
    const cityOn = !CBZ.game || CBZ.game.mode === "city";
    const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    const ext = radius > COL_PAD ? radius - COL_PAD : 0;
    const minX = (ax < bx ? ax : bx) - radius, maxX = (ax > bx ? ax : bx) + radius;
    const minZ = (az < bz ? az : bz) - radius, maxZ = (az > bz ? az : bz) + radius;
    const gx0 = Math.floor(((ax < bx ? ax : bx) - ext) / COL_CELL), gx1 = Math.floor(((ax > bx ? ax : bx) + ext) / COL_CELL);
    const gz0 = Math.floor(((az < bz ? az : bz) - ext) / COL_CELL), gz1 = Math.floor(((az > bz ? az : bz) + ext) / COL_CELL);
    const qid = ++colQueryId;
    let best = 1, bnx = 0, bnz = 0, bc = null;
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const bucket = colBuckets.get(colKey(gx, gz));
      if (!bucket) continue;
      const B = boundsOf(bucket);
      for (let i = 0, q = 0; i < bucket.length; i++, q += 4) {
        if (B[q] > maxX || B[q + 1] < minX || B[q + 2] > maxZ || B[q + 3] < minZ) continue;
        const c = bucket[i];
        if (c._qSeen === qid) continue;
        c._qSeen = qid;
        if ((c._city && !cityOn) || (c._prison && !prisonOn)) continue;
        if (c.y0 != null && (headY <= c.y0 || (stepless(c) ? feetY - STEP_SOLID : feetY) >= c.y1)) continue;
        if (!(c.maxX >= minX && c.minX <= maxX && c.maxZ >= minZ && c.minZ <= maxZ)) continue;
        if (sweepBox(ax, az, vx, vz, radius, c, best)) { best = SW.t; bnx = SW.nx; bnz = SW.nz; bc = c; }
      }
    }
    if (opts && opts.cars && CBZ.cityCars && (cityOn || !!(CBZ.vehicleModeOn && CBZ.vehicleModeOn()))) {
      const n = carsNear(opts.self || from, (ax + bx) * 0.5, (az + bz) * 0.5, Math.sqrt(len2) * 0.5 + radius, opts.skipCar || null);
      for (let i = 0; i < n; i++) {
        const c = _carNear[i];
        const cY0 = Math.min(c.y0, (c._base || 0) + 0.04);
        if (headY <= cY0 || feetY - STEP_SOLID >= c.y1) continue;
        if (sweepBox(ax, az, vx, vz, radius, c, best)) { best = SW.t; bnx = SW.nx; bnz = SW.nz; bc = c; }
      }
      _carNear.length = 0;
    }
    if (!bc) return false;
    const tb = Math.max(0, best - SW_SKIN / Math.sqrt(len2));
    out.hit = true; out.t = best; out.c = bc;
    out.x = ax + vx * tb; out.z = az + vz * tb; out.nx = bnx; out.nz = bnz;
    return true;
  }
  CBZ.sweepCircle = sweepCircle;

  // ============================================================
  //  ONE RAY FOR THE COLLIDER WORLD — CBZ.rayColliders
  // ============================================================
  //   CBZ.rayColliders(ox,oy,oz, dx,dy,dz, maxT, out?, opts?) -> collider|null
  //     ray p(t) = o + d*t, t in [0, maxT]; d need NOT be unit (t is in
  //     units of |d|: pass b-a and maxT 1 for a segment a->b).
  //     out  — { hit, c, t, x,y,z, nx,ny,nz } (a module scratch if omitted):
  //            the NEAREST box's entry, the entry point, and the unit
  //            outward normal of the face entered (world frame).
  //     opts — { any, inside, minT, noCam, skip, filter, y0, y1 }
  //       any    — return the FIRST hit met, not the nearest (LOS "blocked?")
  //       inside — a box CONTAINING the origin counts as a hit at t=0
  //                (normal = -d). Default: skipped (it has no entry face).
  //       minT   — entries nearer than this are ignored (the whole box)
  //       noCam  — skip boxes flagged c.noCam
  //       skip   — one collider to ignore (the caller's own)
  //       filter — fn(c) -> false to ignore c; asked only of a box the ray
  //                actually enters nearer than the current best
  //       y0/y1  — the vertical span given to a box WITHOUT a band
  //                (default: unbounded, a full-height wall)
  //
  // Exact 3-D slab test, oriented boxes in their own frame, y0/y1 bands
  // honoured, the same city stamp gate as collide(). Walked through the
  // broadphase grid cell by cell along the ray (Amanatides-Woo DDA) and
  // stopped as soon as the nearest hit lies inside the cells already
  // walked, so a long ray that hits a wall 2 m out reads one or two buckets.
  const RAYHIT = { hit: false, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  const NO_OPTS = {};
  const R3 = { ax: -1, sg: 0, co: 1, si: 0, ori: false };
  // entry t of the ray into c (>= 0), -1 on a miss, -2 if the origin is inside
  function rayBox3(c, ox, oy, oz, dx, dy, dz, tMax, y0d, y1d) {
    let lox = ox, loz = oz, ldx = dx, ldz = dz, x0, x1, z0, z1;
    R3.ori = false;
    if (c.yaw) {
      oriTrig(c);
      const co = c._co, si = c._si, rx = ox - c.cx, rz = oz - c.cz;
      lox = rx * co - rz * si; loz = rx * si + rz * co;
      ldx = dx * co - dz * si; ldz = dx * si + dz * co;
      x0 = -c.hw; x1 = c.hw; z0 = -c.hd; z1 = c.hd;
      R3.ori = true; R3.co = co; R3.si = si;
    } else {
      x0 = c.minX; x1 = c.maxX; z0 = c.minZ; z1 = c.maxZ;
    }
    const y0 = c.y0 != null ? c.y0 : y0d, y1 = c.y1 != null ? c.y1 : y1d;
    let t0 = -Infinity, t1 = tMax, ax = -1, sg = 0;
    if (ldx > -1e-12 && ldx < 1e-12) { if (!(lox >= x0 && lox <= x1)) return -1; }
    else {
      let ta = (x0 - lox) / ldx, tb = (x1 - lox) / ldx;
      if (ta > tb) { const q = ta; ta = tb; tb = q; }
      if (ta > t0) { t0 = ta; ax = 0; sg = ldx > 0 ? -1 : 1; }
      if (tb < t1) t1 = tb;
      if (t0 > t1) return -1;
    }
    if (dy > -1e-12 && dy < 1e-12) { if (!(oy >= y0 && oy <= y1)) return -1; }
    else {
      let ta = (y0 - oy) / dy, tb = (y1 - oy) / dy;
      if (ta > tb) { const q = ta; ta = tb; tb = q; }
      if (ta > t0) { t0 = ta; ax = 1; sg = dy > 0 ? -1 : 1; }
      if (tb < t1) t1 = tb;
      if (t0 > t1) return -1;
    }
    if (ldz > -1e-12 && ldz < 1e-12) { if (!(loz >= z0 && loz <= z1)) return -1; }
    else {
      let ta = (z0 - loz) / ldz, tb = (z1 - loz) / ldz;
      if (ta > tb) { const q = ta; ta = tb; tb = q; }
      if (ta > t0) { t0 = ta; ax = 2; sg = ldz > 0 ? -1 : 1; }
      if (tb < t1) t1 = tb;
      if (t0 > t1) return -1;
    }
    if (t1 < 0) return -1;
    if (t0 < 0 || ax < 0) return -2;
    R3.ax = ax; R3.sg = sg;
    return t0;
  }
  CBZ.rayColliders = function (ox, oy, oz, dx, dy, dz, maxT, out, opts) {
    out = out || RAYHIT;
    opts = opts || NO_OPTS;
    out.hit = false; out.c = null; out.t = maxT;
    out.x = ox + dx * maxT; out.y = oy + dy * maxT; out.z = oz + dz * maxT;
    out.nx = 0; out.ny = 0; out.nz = 0;
    if (!(maxT > 0)) return null;
    gridFresh();
    const any = !!opts.any, inside = !!opts.inside, minT = opts.minT || 0;
    const noCam = !!opts.noCam, skip = opts.skip || null, filter = opts.filter || null;
    const y0d = opts.y0 != null ? opts.y0 : -1e9, y1d = opts.y1 != null ? opts.y1 : 1e9;
    const cityOn = !CBZ.game || CBZ.game.mode === "city";
    const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    const qid = ++colQueryId;
    let best = maxT, bc = null, bax = -1, bsg = 0, bori = false, bco = 1, bsi = 0, bIn = false;
    // DDA over the 8 m cells the ray's XZ shadow crosses
    let gx = Math.floor(ox / COL_CELL), gz = Math.floor(oz / COL_CELL);
    const adx = dx < 0 ? -dx : dx, adz = dz < 0 ? -dz : dz;
    const stepX = adx > 1e-12 ? (dx > 0 ? 1 : -1) : 0, stepZ = adz > 1e-12 ? (dz > 0 ? 1 : -1) : 0;
    const tdX = stepX ? COL_CELL / adx : Infinity, tdZ = stepZ ? COL_CELL / adz : Infinity;
    let tmX = stepX ? (stepX > 0 ? (gx + 1) * COL_CELL - ox : ox - gx * COL_CELL) / adx : Infinity;
    let tmZ = stepZ ? (stepZ > 0 ? (gz + 1) * COL_CELL - oz : oz - gz * COL_CELL) / adz : Infinity;
    for (let guard = 0; guard < 100000; guard++) {
      const tExit = tmX < tmZ ? tmX : tmZ;
      const bucket = colBuckets.get(colKey(gx, gz));
      if (bucket) {
        // (the box round the whole ray, as far as it still goes)
        const B = boundsOf(bucket), ex = ox + dx * best, ez = oz + dz * best, qx0 = ox < ex ? ox : ex, qx1 = ox > ex ? ox : ex, qz0 = oz < ez ? oz : ez, qz1 = oz > ez ? oz : ez;
        for (let i = 0, q = 0; i < bucket.length; i++, q += 4) {
          if (B[q] > qx1 || B[q + 1] < qx0 || B[q + 2] > qz1 || B[q + 3] < qz0) continue;
          const c = bucket[i];
          if (c._qSeen === qid) continue;
          c._qSeen = qid;
          if ((c._city && !cityOn) || (c._prison && !prisonOn)) continue;
          if (c === skip || (noCam && c.noCam) || c.minX == null) continue;
          const t = rayBox3(c, ox, oy, oz, dx, dy, dz, best, y0d, y1d);
          if (t === -1) continue;
          if (t === -2) {
            if (!inside) continue;
            if (filter && filter(c) === false) continue;
            best = 0; bc = c; bIn = true;
            break;                          // nothing is nearer than t=0
          }
          if (t < minT || t >= best) continue;
          if (filter && filter(c) === false) continue;
          best = t; bc = c; bax = R3.ax; bsg = R3.sg; bori = R3.ori; bco = R3.co; bsi = R3.si; bIn = false;
          if (any) break;
        }
      }
      if (bc && (any || bIn || best <= tExit)) break;   // nothing in a later cell can be nearer
      if (tExit >= best || tExit >= maxT) break;
      if (tmX < tmZ) { gx += stepX; tmX += tdX; } else { gz += stepZ; tmZ += tdZ; }
    }
    if (!bc) return null;
    out.hit = true; out.c = bc; out.t = best;
    out.x = ox + dx * best; out.y = oy + dy * best; out.z = oz + dz * best;
    if (bIn) {
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      out.nx = -dx / l; out.ny = -dy / l; out.nz = -dz / l;
    } else {
      let nx = bax === 0 ? bsg : 0, nz = bax === 2 ? bsg : 0;
      if (bori) { const wx = nx * bco + nz * bsi, wz = -nx * bsi + nz * bco; nx = wx; nz = wz; }
      out.nx = nx; out.ny = bax === 1 ? bsg : 0; out.nz = nz;
    }
    return bc;
  };

  // ---- CBZ.colliderRayT2 — the per-box 2-D primitive -------------------
  //   CBZ.colliderRayT2(c, ox, oz, dx, dz, pad?, maxT?) -> t | -1
  // Entry t (units of |d|) of the XZ ray o + d*t, t in [0, maxT] (default
  // unbounded), into collider c grown by `pad` on every side (in its own
  // frame when oriented). Origin inside the grown box -> 0. Miss -> -1.
  // No band, no gates: the caller filters. For code that already holds its
  // own candidate list (a queryCollidersNear result, a map snapshot).
  CBZ.colliderRayT2 = function (c, ox, oz, dx, dz, pad, maxT) {
    pad = pad || 0;
    if (maxT == null) maxT = 1e9;
    let lox = ox, loz = oz, ldx = dx, ldz = dz, x0, x1, z0, z1;
    if (c.yaw && c.hw != null) {
      oriTrig(c);
      const co = c._co, si = c._si, rx = ox - c.cx, rz = oz - c.cz;
      lox = rx * co - rz * si; loz = rx * si + rz * co;
      ldx = dx * co - dz * si; ldz = dx * si + dz * co;
      x0 = -c.hw - pad; x1 = c.hw + pad; z0 = -c.hd - pad; z1 = c.hd + pad;
    } else {
      if (c.minX == null) return -1;
      x0 = c.minX - pad; x1 = c.maxX + pad; z0 = c.minZ - pad; z1 = c.maxZ + pad;
    }
    let t0 = 0, t1 = maxT;
    if (ldx > -1e-12 && ldx < 1e-12) { if (!(lox >= x0 && lox <= x1)) return -1; }
    else {
      let ta = (x0 - lox) / ldx, tb = (x1 - lox) / ldx;
      if (ta > tb) { const q = ta; ta = tb; tb = q; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return -1;
    }
    if (ldz > -1e-12 && ldz < 1e-12) { if (!(loz >= z0 && loz <= z1)) return -1; }
    else {
      let ta = (z0 - loz) / ldz, tb = (z1 - loz) / ldz;
      if (ta > tb) { const q = ta; ta = tb; tb = q; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return -1;
    }
    return t0;
  };

  // ============================================================
  //  SHARED CHARACTER TRAVERSAL — jump, vault, mantle
  //
  //  Space used to be a vertical impulse even when a solid waist-high box was
  //  directly in the run line. The body rose, CBZ.collide pushed its XZ back to
  //  the near face, and it landed exactly where it started. NPCs had it worse:
  //  peds.js has no jump state at all, so its steering either went around or
  //  ground against the same face forever.
  //
  //  This is the geometry/trajectory owner for BOTH the player and full-rig
  //  NPCs. It only considers things that are already physically registered:
  //    • a CBZ.collider with y0/y1 or a registered solid-mesh ref, or
  //    • a real, nearly-stationary CBZ.cityCars record.
  //  A decorative prop with no collider is deliberately invisible here; prop
  //  solidity remains the prop-physics owner's job.
  //
  //  Public capability:
  //    CBZ.characterTraversal.probe(actor, rig, dx, dz, opts)
  //    CBZ.characterTraversal.start(actor, rig, dx, dz, opts)
  //    CBZ.characterTraversal.step(actor, rig, dt, animate)
  //    CBZ.characterTraversal.cancel(actor, rig)
  //
  //  Callers keep ownership of WHEN to try it. updatePlayer uses a Space edge;
  //  city/peds.js uses it only for a genuinely running chase/flee body. Once
  //  started, this state owns that actor's transform for less than ~1.2 s.
  // ============================================================
  const TRAV_MIN_RISE = 0.42;       // == STEP_SOLID below: anything you can STEP onto is a step, not a vault
  const TRAV_VAULT_RISE = 1.34;     // waist/chest-high: clear in one flowing vault
  const TRAV_VAULT_SPAN = 3.25;     // enough to cross a car SIDE, not its full length
  const TRAV_MANTLE_SPAN = 2.45;    // a thin wall/van side can be hauled over
  const TRAV_REACH_BASE = 1.15;     // probe from the body's collision shell
  const TRAV_REACH_SPEED = 0.105;   // faster run sees the face a little earlier
  const TRAV_CAR_SPEED = 1.15;      // moving traffic is danger, never a parkour prop
  const TRAV_LAND_PAD = 0.20;       // actor centre clears the far face before collision resumes
  const TRAV_TOP_INSET = 0.34;      // chest/hips arrive just inside a climbable top
  const TRAV_EPS = 0.015;
  const TRAV_DROP_OFF = 1.5;        // a far side lower than this is a drop: the move ends in the air, over it
  /* ---- ONE-LINE REVERT (doctrine.md's DEGRADE-SAFE point) -----------------
     `CBZ.CONFIG.PARKOUR_V2 = false`, or `?cfg_PARKOUR_V2=0`, restores this
     file's shipped traversal EXACTLY: no aperture move, smooth01 root motion
     on its old fixed duration windows, no edge catch, no airborne pose and no
     landing beat. Every addition below is behind one read of this flag, which
     is also what makes tools/visual-presets/parkour-moves.mjs a real
     before/after — the "before" side is this same checkout with the flag off,
     so the two frames differ by the change and by nothing else. */
  if (!CBZ.CONFIG) CBZ.CONFIG = {};
  if (CBZ.CONFIG.PARKOUR_V2 == null) CBZ.CONFIG.PARKOUR_V2 = true;
  function parkourV2() { return CBZ.CONFIG.PARKOUR_V2 !== false; }

  /* ---- THE APERTURE: the "go THROUGH it" half of traversal ----------------
     OWNER (2026-08-17): "if I go up to a building like the airport where
     there's one floor and I break a window, I can't jump through after —
     because I can jump OVER but I can't go THROUGH a space."

     He is describing a real hole that the game already draws and already
     opens. city/buildings.js's carveHole leaves an opening as THREE surviving
     remnant boxes: a SILL course under it, a HEADER course above it, and full-
     height FLANKS either side (addRemnant, ~line 1823). The passage between
     sill and header is genuinely empty — the collider was spliced out.

     Every one of those apertures was refused, and it was this file that
     refused them. Measured against the shipped build, a running body at a
     shot-out window:

         sill 0.90 m, aperture 1.40 m  ->  REFUSED
         sill 1.20 m, aperture 1.40 m  ->  REFUSED
         C4 mousehole, aperture 1.00 m ->  REFUSED

     The sill probes fine — waist-high, thin, a textbook speed vault. Then
     buildTraversal validates the arc, the arc goes UP (that is what a vault
     is), the head enters the HEADER's band, and the "low ceiling / second
     wall" veto throws the whole traversal away. The move was never wrong; the
     TRAJECTORY was, because the only trajectory this file knew was "over the
     top". A window has a top you cannot go over — that is what makes it a
     window.

     So a third kind joins vault and mantle. `through` keeps the body LOW and
     threads it between the sill and the header instead of arcing over the
     sill into the header. Two silhouettes fall out of the measurement, not
     out of taste:

       "step"  headroom clears the standing body — stride through, tall.
       "dive"  it does not — commit, go horizontal, arms first, land and roll.

     A dive is not a smaller step. It is the move that exists precisely
     because the hole is smaller than the person, which is the whole reason
     mouse-holing (systems/breach.js) is a tactic and not a doorway. -------- */
  const TRAV_GAP_MIN = 0.62;        // smallest hole a committed dive threads
  const TRAV_GAP_DIVE_H = 0.58;     // a diving body is this tall, not BODY_H
  /* A BODY GOING OVER SOMETHING IS FOLDED, NOT STANDING. This fraction is the
     whole reason the aperture test can be strict without breaking ordinary
     indoor vaults, and getting it wrong is measurable: the first draft asked
     for full standing clearance above every obstacle, and four prison props
     under the cell block's 2.4 m ceiling — stools and a bench that had always
     been vaultable — became unvaultable in one line, because a 1.82 m standing
     body plus a 0.24 m arc does not fit under 2.4 m while a folded one does
     easily. Landing ON a top is the deliberate exception: you finish upright
     up there, so that case still asks for the whole body. */
  const TRAV_FOLD = 0.74;           // vaulting profile as a fraction of standing height
  const TRAV_TOP_CLEAR = 0.26;      // arc clearance the trajectory takes over the top
  const TRAV_GAP_STEP_SILL = 0.55;  // a lip this low is STRIDDEN over, not dived across
  const TRAV_GAP_STEP_H = 0.78;     // …and needs this fraction of standing height to duck through
  /* HOW DEEP AN OPENING STILL COUNTS AS ONE. A wall is thin — city facades run
     0.4 m, the prison's heavy sections about 1 m, and breach.js's mousehole
     rows go through the thickest of them. 1.6 m covers every real wall in the
     game with margin and stops the move being offered for things that merely
     have a gap in them lengthways: a 2.6 m-deep bunk approached along its
     length, a stack of crates, a mess bench. Those are not doorways, and
     threading one is a crawl, not a dive. */
  const TRAV_GAP_DEPTH = 1.6;       // wall thickness one move can thread
  const TRAV_GAP_SILL = 1.60;       // a "sill" taller than this is a wall with a hole ABOVE reach
  const TRAV_GAP_TUCK = 0.72;       // a threading body's shell, as a fraction of its standing radius
  /* ---- CATCHING THE EDGE --------------------------------------------------
     The other half of the owner's list: "real parkour jumping, catching self,
     landing, catching edge". A body in the air that comes up short at a roof
     lip currently does exactly one thing — it keeps falling, because nothing
     in the engine ever looks UP from a falling body. catchLedge does, and it
     hands what it finds to the mantle that already exists. -------------- */
  const TRAV_CATCH_LOW = 0.30;      // ledge must be at least this far above the feet to be a catch
  const TRAV_CATCH_REACH = 1.05;    // how far in FRONT of the body the hands find a lip
  const TRAV_CATCH_RISE = 0.9;      // and no faster than this UPWARD (a rising body has not fallen yet)
  /* AND NO FASTER THAN THIS DOWNWARD. Hands can arrest a body that has
     dropped about a metre: past that the load on the fingers is several
     times body weight and the grip tears off the lip. This gate was missing,
     so a man falling from storey 50 at 40 m/s grabbed a window sill on the
     way past, stopped dead, and (the catch zeroes the fall) walked away
     unhurt. 6.5 m/s is a one-metre drop at this game's gravity (22). */
  const TRAV_CATCH_MAX_FALL = 6.5;
  const travQuery = [], travClearQuery = [];
  const travPoint = { x: 0, y: 0, z: 0 };
  const travBounds = window.THREE && window.THREE.Box3 ? new window.THREE.Box3() : null;
  const travDerivedBand = { y0: 0, y1: 0, authored: false, ref: null };
  const travAudit = {
    probes: 0, starts: 0, vaults: 0, mantles: 0, cars: 0, throughs: 0, catches: 0,
    dives: 0, rolls: 0, gapRefused: 0,
    completed: 0, cancelled: 0, lastCancel: "",
  };
  /* WHY A PROBE SAID NO. Same reason city/buildings.js publishes carveDbg: the
     honest answer to "I walked up to it and nothing happened" was previously
     another instrumented probe round, because every refusal in this file is a
     bare `return null` inside a loop over a collider bucket. A counter per
     reason turns that into one call. Costs one string-keyed increment on a
     path that only runs on an explicit jump/probe event, never in a walking
     frame. `travWhy` carries the nearest candidate's reason out to the audit. */
  const travWhy = Object.create(null);
  let travWhyLast = "";
  function travNo(reason) {
    travWhy[reason] = (travWhy[reason] || 0) + 1;
    travWhyLast = reason;
    return null;
  }

  function smooth01(t) {
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return t * t * (3 - 2 * t);
  }

  /* ---- WHY THE VAULT LOOKED GLITCHY, AND WHAT REPLACES smooth01 ------------
     OWNER: "improving the current vault that looks glitchy".

     smooth01 has ZERO DERIVATIVE AT BOTH ENDS. That is exactly what you want
     for a pose blend and exactly what you must not use for the ROOT MOTION of
     a body that is already moving: a man sprinting at 7 m/s reaches the wall,
     his horizontal speed drops to zero for one frame, he floats over on a
     bell curve, arrives at zero speed again, and the gait resumes at 7 m/s on
     the next frame. Two velocity discontinuities per vault, one at each end,
     and the eye reads both as dropped frames — the body visibly hitches at
     the obstacle and again on the far side. Nothing was ever "glitching"; the
     curve was authored as a fade, not as a move.

     A cubic Hermite fixes it by construction, because it takes the END
     TANGENTS as inputs: feed it the speed the body actually arrived with and
     the motion is continuous through both seams. The pleasant part is that
     when the duration is chosen as pathLength / speed (which buildTraversal
     now does), the matched tangent is exactly 1 and the Hermite degenerates
     to a straight constant-speed line — so a well-matched vault carries the
     run straight through the obstacle with no easing artefact at all, and
     only a MISmatched one (a slow body over a long span) eases, which is the
     case where easing is the honest answer.

     `m` is clamped to [0,3] because that is the monotonicity bound for this
     basis with equal end tangents (p'(0.5) = 1.5 - 0.5m). Past it the curve
     overshoots and walks BACKWARDS mid-vault, which would be a real glitch
     rather than the imaginary one we are fixing. */
  function hermite01(u, m) {
    // p0=0, p1=1, both tangents = m. Expanded from the standard basis.
    const u2 = u * u, u3 = u2 * u;
    return m * (2 * u3 - 3 * u2 + u) + (3 * u2 - 2 * u3);
  }

  /* "AT WHAT FRACTION OF THE MOVE AM I THIS FAR ALONG THE PATH?" — the inverse
     of the curve above, which the aperture needs because it must pin the root
     height to the wall's real faces and those are known as DISTANCES, not as
     time. Bisection rather than Newton: the clamp on `m` guarantees the curve
     is monotonic, so bisection cannot diverge, and 18 halvings resolve to
     ~4e-6 of the move — far finer than a frame. Runs once per traversal
     START, never per frame. */
  function hermiteInvert(target, m) {
    if (!(target > 0)) return 0;
    if (target >= 1) return 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) * 0.5;
      if (hermite01(mid, m) < target) lo = mid; else hi = mid;
    }
    return (lo + hi) * 0.5;
  }

  /* THE LOWEST THING OVERHEAD along the crossing, or Infinity for open sky.
     Scans the same collider bucket the probe already pulled and asks one
     question per box: does it hang over the path between `t0` and `t1`, above
     `floorY`? A header remnant answers yes and its y0 IS the aperture's
     ceiling. Deliberately ignores the obstacle being crossed (`skip`), which
     is the thing we are standing on, not a roof. */
  function ceilingOver(ap, dirX, dirZ, t0, t1, floorY, radius, skip) {
    const midT = (t0 + t1) * 0.5;
    const mx = ap.x + dirX * midT, mz = ap.z + dirZ * midT;
    const reach = Math.max(0.6, (t1 - t0) * 0.5 + radius + 0.3);
    CBZ.queryCollidersNear(mx, mz, reach, travClearQuery);
    let ceil = Infinity, ref = null;
    for (let i = 0; i < travClearQuery.length; i++) {
      const c = travClearQuery[i];
      if (c === skip) continue;
      const band = colliderVerticalBand(c);
      // A heightless legacy collider is full-height by contract, so it is a
      // solid wall rather than a header and cannot frame an aperture. Treat
      // it as no ceiling here; the ordinary clearance sweep still vetoes it.
      if (!band) continue;
      if (band.y1 <= floorY + 0.02) continue;            // entirely below the sill: not overhead
      if (band.y0 >= ceil) continue;                     // already have a lower ceiling
      const hitRect = traversalRay(c, ap, dirX, dirZ, radius);
      if (!hitRect) continue;
      if (hitRect.exit <= t0 + 0.02 || hitRect.enter >= t1 - 0.02) continue;   // not over this stretch
      if (band.y0 <= floorY + 0.02) {
        // It starts at or below the sill top AND continues above it: this is
        // not a header over a hole, it is a solid wall in the way. Report a
        // zero-height aperture so the caller refuses rather than diving into
        // masonry.
        ceil = floorY; ref = c;
        break;
      }
      ceil = band.y0; ref = c;
    }
    ceilingOver.ref = ref;
    return ceil;
  }

  // Ray vs XZ AABB. Direction is normalized, so returned t values are metres.
  function rayRect(ox, oz, dx, dz, minX, maxX, minZ, maxZ, maxT) {
    let lo = 0, hi = maxT;
    if (Math.abs(dx) < 1e-7) {
      if (ox < minX || ox > maxX) return null;
    } else {
      let a = (minX - ox) / dx, b = (maxX - ox) / dx;
      if (a > b) { const q = a; a = b; b = q; }
      if (a > lo) lo = a; if (b < hi) hi = b;
      if (hi < lo) return null;
    }
    if (Math.abs(dz) < 1e-7) {
      if (oz < minZ || oz > maxZ) return null;
    } else {
      let a = (minZ - oz) / dz, b = (maxZ - oz) / dz;
      if (a > b) { const q = a; a = b; b = q; }
      if (a > lo) lo = a; if (b < hi) hi = b;
      if (hi < lo) return null;
    }
    if (hi < 0 || lo > maxT) return null;
    return { enter: Math.max(0, lo), exit: hi };
  }

  // A diagonal wall's broadphase bounds fill the entire corner of the
  // street. Measure reach, wall depth, headroom and exit space in its axes.
  function traversalRay(c, ap, dx, dz, pad) {
    if (!c.yaw) return rayRect(ap.x, ap.z, dx, dz, c.minX-pad, c.maxX+pad, c.minZ-pad, c.maxZ+pad, 64);
    oriTrig(c);
    const co = c._co, si = c._si, x = ap.x - c.cx, z = ap.z - c.cz;
    return rayRect(x*co-z*si, x*si+z*co, dx*co-dz*si, dx*si+dz*co,
      -c.hw-pad, c.hw+pad, -c.hd-pad, c.hd+pad, 64);
  }

  function traversalTouches(c, x, z, radius) {
    if (!c.yaw) return circleTouchesRect(x,z,radius,c.minX,c.maxX,c.minZ,c.maxZ);
    oriTrig(c);
    x -= c.cx; z -= c.cz;
    return circleTouchesRect(x*c._co-z*c._si, x*c._si+z*c._co, radius, -c.hw,c.hw,-c.hd,c.hd);
  }

  function circleTouchesRect(x, z, radius, minX, maxX, minZ, maxZ) {
    const cx = Math.max(minX, Math.min(x, maxX));
    const cz = Math.max(minZ, Math.min(z, maxZ));
    const dx = x - cx, dz = z - cz;
    return dx * dx + dz * dz < radius * radius - 1e-7;
  }

  function rigHeight(rig, opts) {
    if (opts && opts.height > 0) return opts.height;
    if (rig && rig.metric && rig.metric.height > 0) return rig.metric.height;
    return BODY_H;
  }

  function carLocal(car, x, z, out) {
    const h = car.heading || (car.group && car.group.rotation.y) || 0;
    const s = Math.sin(h), c = Math.cos(h);
    const wx = x - car.pos.x, wz = z - car.pos.z;
    out.x = wx * c - wz * s;
    out.z = wx * s + wz * c;
    out.s = s; out.c = c;
    return out;
  }

  const carFrame = { x: 0, z: 0, s: 0, c: 1 };
  const carDir = { x: 0, z: 0 };

  // WHERE A BODY IS, whoever owns it. City pedestrians and survival/gun-game
  // bots carry their own `.pos` vector; the PRISON's guards and inmates ARE
  // their THREE.Group — `n.group.position` is the authoritative position and
  // there is no `.pos` field at all (entities/npc.js, entities/guards.js).
  // That single missing field is the second reason the prison never vaulted:
  // even with the mode gate open, probeTraversal's `!actor.pos` guard would
  // have refused every guard and every inmate in the block. Reading through
  // this accessor is the same idiom systems/humancontact.js:25 already uses,
  // and it means NO prison record has to grow a field (an aliased `.pos` would
  // have silently switched those records onto city-shaped code paths in
  // weather.js, tornado.js and combat_iq.js, all of which use `!a.pos` as
  // their "this is not a positioned actor" test).
  function travPos(a) { return (a && (a.pos || (a.group && a.group.position))) || null; }

  // CBZ.cityCars is a CITY record list living in a coordinate space that
  // overlaps the prison arena (the same overlap city/mode.js stamps `_city` on
  // its colliders to fix). Outside city mode those cars are not in this world,
  // so neither the vault probe nor the landing check may see them.
  function traversalCars() {
    return (!CBZ.game || CBZ.game.mode === "city") ? CBZ.cityCars : null;
  }

  function colliderVerticalBand(c) {
    if (c.y0 != null && c.y1 != null && isFinite(c.y0) && isFinite(c.y1)) {
      return c;                         // zero-allocation hot path
    }
    // Legacy solid props often predate the y0/y1 collider contract but still
    // carry the actual Mesh/Group they block with. Reading that registered
    // solid's visual height is character physics, not prop-physics invention:
    // no ref (a decorative/anonymous blocker) remains non-traversable.
    const ref = c.ref;
    if (!ref || ref.visible === false || !travBounds || typeof travBounds.setFromObject !== "function") return null;
    try {
      travBounds.setFromObject(ref);
      if ((travBounds.isEmpty && travBounds.isEmpty()) ||
          !isFinite(travBounds.min.y) || !isFinite(travBounds.max.y) ||
          travBounds.max.y - travBounds.min.y < 0.05) return null;
      // Deliberately recompute instead of caching world Y: the prop-physics
      // owner may later move/tilt this same registered mesh. The probe is an
      // explicit jump/run event over a tiny local collider bucket, so this
      // shared Box3 costs nothing in the normal walking frame.
      travDerivedBand.y0 = travBounds.min.y;
      travDerivedBand.y1 = travBounds.max.y;
      travDerivedBand.ref = ref;
      return travDerivedBand;
    } catch (e) {
      return null;
    }
  }

  function isTraversalRoadCar(car) {
    if (!car) return false;
    const model = car.model || {};
    const ud = car.group && car.group.userData;
    const body = String(car._bk || model.body || (ud && ud.bodyKind) || "").toLowerCase();
    const name = String(model.name || car.displayName || car.kind || "").toLowerCase();
    // cityCars is the general drivable-vehicle bus: boats and some specialist
    // aircraft share the same record shape. They are not the parked road-car
    // silhouette this move is authored for (and a boat belongs to water/deck
    // traversal, not a roof spin from the quay).
    if (car._boatKey || car._boatRec || body === "boat" ||
        /\b(boat|yacht|dinghy|skiff|trawler|catamaran)\b/.test(name)) return false;
    if (car.airClass || car.flightKind || car._aircraft ||
        /\b(plane|aircraft|helicopter|chopper)\b/.test(body)) return false;
    return true;
  }

  function colliderCandidate(actor, rig, dirX, dirZ, opts, c, radius, height, reach) {
    if (!c) return null;
    if (c.noVault || c.noClimb || c._noTraversal) return travNo("opted-out");
    if (c.wire && opts.npc) return travNo("wire");         // only a player is fool enough (city/walls.js snag)
    const band = colliderVerticalBand(c);
    if (!band) return null;
    const ap = travPos(actor);
    if (!ap) return null;
    const feet = ap.y || 0;
    // A suspended rail/awning is not a ledge. The solid face has to begin at
    // (or just below) this body's feet so there is something to plant against.
    const low = band.y1 <= feet + TRAV_MIN_RISE;
    if (band.y0 > feet + 0.38 || band.y1 <= feet + .08 || (low && !parkourV2())) return travNo("not-a-face");
    // READ THE BAND OUT NOW. colliderVerticalBand hands back the SHARED
    // travDerivedBand for any legacy heightless collider, and ceilingOver
    // below calls it again for every box overhead — so a `band.y1` read after
    // that point is whichever wall was scanned last, not this obstacle.
    // (Found the honest way: the first draft kept the reference and a window
    // header silently became the sill's own top.)
    const bandY0 = band.y0, bandAuthored = band.authored, baseTop = band.y1;
    let bandY1 = band.y1;
    let rise = bandY1 - feet;
    const maxRise = height + Math.max(0.48, Math.min(0.72, height * 0.34));
    // (c.foot: how high its foot of masonry is. One foot up on that and the hands are that much higher: the
    // railing round the mansion, 3.4 m, which nobody could get over)
    if (rise > maxRise + (c.foot || 0)) return travNo("above-reach");        // hands cannot reach the top

    const expanded = traversalRay(c, ap, dirX, dirZ, radius);
    if (!expanded || expanded.enter > reach) return travNo("out-of-reach");
    const raw = traversalRay(c, ap, dirX, dirZ, 0);
    if (!raw || raw.exit <= TRAV_EPS) return travNo("not-in-line");
    const span = Math.max(0.04, raw.exit - raw.enter);
    // NPC base speeds are deliberately human-scale and much lower than the
    // player tune, so callers may declare that this mover is already in its run
    // gait. Without that bit, a fleeing pedestrian would turn every waist-high
    // box into a slow two-handed climb instead of the flowing vault it deserves.
    const fast = opts.running === true ||
      (opts.speed || 0) > (((CBZ.TUNE && CBZ.TUNE.walkSpeed) || 2) * 0.82);

    // ---- PLAN A: OVER THE TOP / ON TOP ------------------------------------
    let kind = rise <= TRAV_VAULT_RISE && span <= TRAV_VAULT_SPAN && fast ? "vault" : "mantle";
    let landOnTop = false;
    let overOK = true;
    const overLimit = kind === "vault" ? TRAV_VAULT_SPAN : TRAV_MANTLE_SPAN;
    if (span > overLimit) {
      // Landing on top needs the ordinary collider resolver to understand that
      // vertical band on the next frame. A legacy heightless collider does not,
      // so it may be crossed when thin but never used as a sticky top surface.
      if (!opts.allowTop || bandAuthored === false) overOK = false;
      else { landOnTop = true; kind = "mantle"; }
    } else if (opts.allowTop && bandAuthored !== false && parkourV2()) {
      // Wide standable solids (crates, dumpsters, tables, containers, ledges)
      // land you ON TOP when mantling or approaching without a sprint, while
      // thin walls/fences (<= 1.25 m) and Shift-sprints still vault right over.
      if (kind === "mantle" && span >= 0.85) {
        landOnTop = true;
      } else if (kind === "vault" && !opts.sprinting && span > 1.25) {
        landOnTop = true;
        kind = "mantle";
      }
    }

    /* ---- IS THERE A ROOF ON THIS THING? ----------------------------------
       Everything above this line asked only "how high is the top and how wide
       is the box" — the two questions you need in order to go OVER something.
       Neither of them can tell a garden wall from a window sill, because the
       difference is not in the sill at all: it is whether there is sky above
       it. So ask, and let the answer choose between the two plans. */
    let top = bandY1;
    const v2 = parkourV2();
    // FLAG OFF: never look up at all, and refuse a too-wide obstacle exactly
    // where the shipped file refused it. That is the whole old behaviour.
    if (!v2 && !overOK) return travNo("span-too-wide");
    let ceilY = v2 ? ceilingOver(ap, dirX, dirZ, raw.enter, raw.exit, top, radius, c) : Infinity;
    // A facade with staggered windows can have several horizontal masonry
    // courses below one opening. Follow only contiguous, flush courses on
    // this shell. A second wall, a pane or a freestanding prop is still solid.
    if (v2 && ceilY === top && c.ref?.parent?.userData?.bld) {
      while (ceilY === top) {
        const step = ceilingOver.ref;
        if (!step || step.isGlass || step.ref?.parent !== c.ref.parent ||
            Math.abs(step.y0 - top) > .005 || !(step.y1 > top && step.y1 <= feet + TRAV_GAP_SILL)) break;
        const face = traversalRay(step, ap, dirX, dirZ, 0);
        if (!face || Math.abs(face.enter-raw.enter) > .005 || Math.abs(face.exit-raw.exit) > .005) break;
        top = bandY1 = step.y1;
        rise = top - feet;
        ceilY = ceilingOver(ap, dirX, dirZ, raw.enter, raw.exit, top, radius, c);
      }
    }
    // A narrow jamb can touch the standing shoulders while leaving enough
    // room for a tucked dive. Recheck with the same radius as the sweep.
    // Require a real header here so the retry cannot turn an open corner
    // into a vault. Intact glass and any wall across the gap still block it.
    let narrow = false;
    if (ceilY - top < TRAV_GAP_MIN && opts.through !== false && rise <= TRAV_GAP_SILL && span <= TRAV_GAP_DEPTH) {
      const tuckedY = ceilingOver(ap, dirX, dirZ, raw.enter, raw.exit, top, radius * TRAV_GAP_TUCK, c);
      if (tuckedY < Infinity && tuckedY - top >= TRAV_GAP_MIN) {
        ceilY = tuckedY;
        narrow = true;
      }
    }
    const headroom = ceilY - top;
    const needOver = landOnTop ? height + 0.10 : TRAV_TOP_CLEAR + height * TRAV_FOLD;
    // Low shop sills are normally a step. With a header or transom above,
    // a standing body can snag its head, so use the duck-through move.
    // Even a low remaining lip on the display side of a window needs
    // an explicit step when the thin wall can't serve as a stair tread.
    if (low && (ceilY === Infinity || (headroom >= height + .1 && !stepless(c)))) return travNo("not-a-face");
    if (v2 && (low || narrow || (bandY1 !== baseTop && headroom < height + .1) || !overOK || headroom < needOver)) {
      /* ---- PLAN B: THROUGH IT ------------------------------------------
         Either there is no way over the top at all, or the ceiling will not
         let a body be carried over one. If what is left between the top and
         that ceiling is man-sized, thread it. */
      if (opts.through === false) { travAudit.gapRefused++; return travNo("gap-not-allowed"); }
      if (rise > TRAV_GAP_SILL) { travAudit.gapRefused++; return travNo("gap-sill-too-high"); }
      if (span > TRAV_GAP_DEPTH) { travAudit.gapRefused++; return travNo("gap-too-deep"); }
      if (headroom < TRAV_GAP_MIN) { travAudit.gapRefused++; return travNo("gap-too-short"); }
      /* STRIDE vs COMMIT, and the deciding fact is the SILL, not the ceiling.
         A blown doorway with an ankle-high lip is stepped through with a
         ducked head no matter how tight the header is, because your legs can
         still do the work. A waist-high window sill takes your legs out of it
         — there is nothing to stride with — so the only way through is to go
         horizontal and let your arms lead. That is why a dive is a different
         move and not a smaller step. */
      const gapStyle = (rise <= TRAV_GAP_STEP_SILL && headroom >= height * TRAV_GAP_STEP_H)
        ? "step" : "dive";
      const passH = gapStyle === "dive" ? TRAV_GAP_DIVE_H : height * TRAV_GAP_STEP_H;
      const passY = top + 0.05;
      if (passY + passH > ceilY + 0.02) { travAudit.gapRefused++; return travNo("gap-body-wont-fit"); }
      /* A dive lands LONG and rolls out; a step puts a foot down just clear.
         The extra metre is not decoration: the root is pinned at the sill line
         until the whole body is past the far face (sampleTraversal's faceOutU),
         so all of the descent has to happen in the stretch after it. Pad it too
         tightly and a 0.95 m drop gets squeezed into ~0.09 s, which reads as
         the body being yanked to the floor. Landing long spends that height
         over roughly twice the time, and the roll then absorbs it. */
      const gapEndT = expanded.exit + (gapStyle === "dive" ? 1.05 : TRAV_LAND_PAD);
      const gx = ap.x + dirX * gapEndT, gz = ap.z + dirZ * gapEndT;
      const ground = groundAt(gx, gz, feet);
      // From an upstairs window there may be no landing at all. Release
      // the body to gravity as soon as it clears the frame, retaining the
      // normal rollout on an actual balcony immediately outside it.
      const clearT = expanded.exit + TRAV_LAND_PAD;
      const shortExit = ground < feet - TRAV_DROP_OFF;
      const support = shortExit ? groundAt(ap.x + dirX * clearT, ap.z + dirZ * clearT, feet) : ground;
      const dropOff = support < feet - TRAV_DROP_OFF;
      return {
        kind: "through", gapStyle, car: null, collider: c, ceilRef: ceilingOver.ref,
        // passH travels WITH the move: entities/character.js lays the body out
        // inside this exact envelope, so the pose and the fit check can never
        // disagree about how tall a threading body is.
        rise, top, span, landOnTop: false, passY, passH, headroom,
        enter: expanded.enter, exit: expanded.exit, faceT: raw.enter,
        contactT: Math.max(0, raw.enter - Math.min(0.42, height * 0.22)),
        dropOff, endT: shortExit ? clearT : gapEndT, endY: dropOff ? passY : support,
        minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ,
      };
    }

    let contactT = Math.max(0, expanded.enter + 0.03);
    if (kind === "mantle") {
      // A collision radius is a hip/torso clearance, not an arm length. Stop a
      // climbing body's centre far enough outside the face for its bent arms to
      // carry the hang; using radius alone put the shoulders almost over the
      // lip and forced the elbows into an implausible 150° fold.
      contactT = Math.max(0, raw.enter - Math.min(0.58, height * 0.30));
    }
    let endT, endY, dropOff = false;
    if (landOnTop) {
      // Expanded entry is one radius before the face. Move one radius plus a
      // small inset so the hips finish over the top rather than hanging outside.
      endT = Math.min(raw.exit - 0.10, expanded.enter + radius + TRAV_TOP_INSET);
      if (endT <= raw.enter + 0.05) return travNo("top-too-narrow");   // cannot receive a body
      endY = bandY1;
    } else {
      endT = expanded.exit + TRAV_LAND_PAD;
      const ex = ap.x + dirX * endT, ez = ap.z + dirZ * endT;
      endY = groundAt(ex, ez, feet);
      /* OVER A RAIL WITH NOTHING BEHIND IT (a tower catwalk, a roof edge, a
         balcony). The move used to "land" on whatever floor was under the far
         side however far down it was: a vault off a twelve-metre catwalk was a
         0.4 s authored arc straight to the ground, no fall, no landing, no
         consequence — or, where a collider stood in the way, no move at all.
         A vault carries you OVER; it does not carry you DOWN. Past a real drop
         the move ends at the height you left from, clear of the rail, and
         gravity takes it from there (the fall is tracked and the landing is
         paid for, cityFallLand / CBZ.prisonFallLand). */
      if (endY < feet - TRAV_DROP_OFF) { endY = feet; dropOff = v2; }
    }
    return {
      kind, car: null, collider: c, rise, top: bandY1, span, landOnTop,
      enter: expanded.enter, exit: expanded.exit, faceT: raw.enter,
      contactT, endT, endY, dropOff,
      minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ,
    };
  }

  function carCandidate(actor, rig, dirX, dirZ, opts, car, radius, height, reach) {
    if (!isTraversalRoadCar(car) || !car.pos || car.player || (car.dead && !car._husk)) return null;
    const speed = Math.max(Math.abs(car.v || 0), Math.hypot(car.vx || 0, car.vz || 0));
    if (speed > TRAV_CAR_SPEED) return null;
    // (over the same car once: back over it he goes on foot, round it)
    // (and not two of them over it one behind the other)
    if (opts.npc && (actor._overCar === car && (CBZ.now || 0) - actor._overAt < 20000 || (CBZ.now || 0) - (car._overAt || -1e9) < 6000)) return null;
    const dims = carDimsOf(car);
    if (!dims || !(dims.width > 0) || !(dims.length > 0) || !(dims.height > 0)) return null;
    const ap = travPos(actor);
    if (!ap) return null;
    const prof = carProfile(car);
    if (!prof) return null;
    const feet = ap.y || 0;
    const base = carBaseY(car);
    const maxRise = height + Math.max(0.48, Math.min(0.72, height * 0.34));

    carLocal(car, ap.x, ap.z, carFrame);
    // Transform the world heading into the car's local frame.
    carDir.x = dirX * carFrame.c - dirZ * carFrame.s;
    carDir.z = dirX * carFrame.s + dirZ * carFrame.c;
    const hw = prof.hw, zT = prof.zT, zN = prof.zN;

    // Already ON/INSIDE this car (e.g. standing in a pickup bed or on a hood):
    // allow climbing up onto the cab roof ahead, or return null so Space hops
    // cleanly out of the bed / off the roof instead of re-vaulting the car.
    const onThisCar = Math.abs(carFrame.x) <= hw + 0.12 && carFrame.z >= zT - 0.12 && carFrame.z <= zN + 0.12 && feet >= base + 0.35;
    if (onThisCar) {
      if (!opts.allowTop || prof.bike) return null;
      const cabRise = base + prof.yRoof - feet;
      if (cabRise <= TRAV_MIN_RISE || cabRise > maxRise) return null;
      const zCab0 = prof.bed ? prof.bed.z1 : prof.zRoofR;
      const zCab1 = prof.zRoofF;
      if (!(zCab1 > zCab0 + 0.1)) return null;
      const cabExp = rayRect(carFrame.x, carFrame.z, carDir.x, carDir.z,
        -prof.roofHw - radius, prof.roofHw + radius, zCab0 - radius, zCab1 + radius, 64);
      const cabRaw = rayRect(carFrame.x, carFrame.z, carDir.x, carDir.z,
        -prof.roofHw, prof.roofHw, zCab0, zCab1, 64);
      if (!cabExp || cabExp.enter > reach || !cabRaw || cabRaw.exit <= TRAV_EPS || cabRaw.enter <= 0.02) return null;
      const endT = Math.min(cabRaw.exit - 0.15, cabRaw.enter + radius + 0.25);
      if (endT <= cabRaw.enter + 0.05) return null;
      return {
        kind: "mantle", car, collider: null, rise: cabRise, top: base + prof.yRoof,
        span: cabRaw.exit - cabRaw.enter, landOnTop: true,
        enter: cabExp.enter, exit: cabExp.exit, faceT: cabRaw.enter,
        contactT: Math.max(0, cabRaw.enter - Math.min(0.48, height * 0.26)),
        endT, endY: base + prof.yRoof,
      };
    }

    const expanded = rayRect(carFrame.x, carFrame.z, carDir.x, carDir.z,
      -hw - radius, hw + radius, zT - radius, zN + radius, 64);
    if (!expanded || expanded.enter > reach) return null;
    const raw = rayRect(carFrame.x, carFrame.z, carDir.x, carDir.z,
      -hw, hw, zT, zN, 64);
    const hasRaw = !!(raw && raw.exit > TRAV_EPS);
    // Corner-graze: if the body's collision shell hits the front/side corner of a car
    // within reach, allow climbing onto the car even when the zero-width center ray misses.
    if (!hasRaw && (!opts.allowTop || prof.bike || !parkourV2())) return null;
    const faceT = hasRaw ? raw.enter : Math.max(0, expanded.enter + radius * 0.45);
    const rawExit = hasRaw ? raw.exit : Math.max(faceT + 0.6, expanded.exit - radius * 0.35);
    const span = Math.max(0.04, rawExit - faceT);

    const toW = (lx, lz) => ({
      x: car.pos.x + lx * carFrame.c + lz * carFrame.s,
      z: car.pos.z - lx * carFrame.s + lz * carFrame.c,
    });

    const inT = hasRaw
      ? Math.min(rawExit - 0.15, faceT + radius + 0.28)
      : (faceT + radius + 0.24);
    const lxFace = clampN(carFrame.x + carDir.x * faceT, -hw, hw);
    const lzFace = clampN(carFrame.z + carDir.z * faceT, zT, zN);
    let lxIn = carFrame.x + carDir.x * inT;
    let lzIn = carFrame.z + carDir.z * inT;
    // Entering through the front nose of a short-hood vehicle (van/hatch): keep the
    // landing target squarely on the hood instead of overshooting up into the tall roof.
    if (lzFace >= zN - 0.14 && carDir.z < -0.25 && (zN - prof.zCowl) >= 0.40) {
      lzIn = Math.max(prof.zCowl + 0.10, lzIn);
    }

    // 1) PICKUP BED / OPEN SEDAN TRUNK: hop/climb right INSIDE the recessed space!
    if (opts.allowTop && !prof.bike && parkourV2()) {
      const bd = prof.bed;
      if (bd && lzIn <= bd.z1 + 0.12 && lzIn >= zT - 0.05 && (!opts.sprinting || span > TRAV_VAULT_SPAN)) {
        const rimTop = base + bd.wallY;
        const rimRise = rimTop - feet;
        if (rimRise > TRAV_MIN_RISE && rimRise <= maxRise) {
          const padX = Math.min(bd.halfX - 0.05, radius + 0.04);
          const padZ = Math.min((bd.z1 - bd.z0) * 0.45, radius + 0.06);
          const bx = clampN(lxIn, -bd.halfX + padX, bd.halfX - padX);
          const bz = clampN(lzIn, bd.z0 + padZ, bd.z1 - padZ);
          const wp = toW(bx, bz);
          const endT = Math.max(faceT + 0.35, Math.hypot(wp.x - ap.x, wp.z - ap.z));
          return {
            kind: "mantle", car, collider: null, rise: rimRise, top: rimTop, span,
            landOnTop: true, dropInto: true, rimT: faceT + 0.12,
            enter: expanded.enter, exit: expanded.exit, faceT,
            contactT: Math.max(0, faceT - Math.min(0.48, height * 0.26)),
            endT, endX: wp.x, endZ: wp.z, endY: base + bd.floorY,
          };
        }
      }
      const cav = carOpenTrunk(car);
      if (cav && lzIn <= cav.z1 + 0.12 && lzIn >= zT - 0.05 && (!opts.sprinting || span > TRAV_VAULT_SPAN)) {
        const rimTop = base + Math.max(prof.yTail, prof.yDeck);
        const rimRise = rimTop - feet;
        if (rimRise > TRAV_MIN_RISE && rimRise <= maxRise) {
          const bx = clampN(lxIn, -cav.halfX + 0.25, cav.halfX - 0.25);
          const bz = clampN(lzIn, cav.z0 + 0.22, cav.z1 - 0.22);
          const wp = toW(bx, bz);
          const endT = Math.max(faceT + 0.30, Math.hypot(wp.x - ap.x, wp.z - ap.z));
          return {
            kind: "mantle", car, collider: null, rise: rimRise, top: rimTop, span,
            landOnTop: true, dropInto: true, rimT: faceT + 0.12,
            enter: expanded.enter, exit: expanded.exit, faceT,
            contactT: Math.max(0, faceT - Math.min(0.45, height * 0.25)),
            endT, endX: wp.x, endZ: wp.z, endY: base + cav.floorY,
          };
        }
      }
    }

    // Measure actual surface height along this crossing (hood vs roof vs trunk!)
    const midT = (faceT + rawExit) * 0.5;
    const lxMid = carFrame.x + carDir.x * midT, lzMid = carFrame.z + carDir.z * midT;
    const surfIn = carSurfaceAt(car, clampN(lxIn, -hw, hw), clampN(lzIn, zT, zN), feet, true);
    const surfMid = carSurfaceAt(car, clampN(lxMid, -hw, hw), clampN(lzMid, zT, zN), feet, true);
    const topIn = (surfIn === surfIn) ? base + surfIn : base + prof.yRoof;
    const topOver = Math.max(topIn, (surfMid === surfMid) ? base + surfMid : base + prof.yRoof);

    // 2) CLIMB / HOP ON TOP OF CAR (hood, roof, trunk) when allowTop=true:
    //    Clean, unambiguous intent split without losing vault ability:
    //      • Normal W+Space (no Shift) from ANY angle -> hop/climb ONTO the car!
    //      • Shift+W+Space (sprint) from front/rear long axis -> fast hop ONTO hood/trunk!
    //      • Shift+W+Space (sprint) side-on across the car -> athletic lazy/hood-slide VAULT!
    if (opts.allowTop && !prof.bike && parkourV2()) {
      const longAxis = !hasRaw || span > TRAV_VAULT_SPAN + 0.35 || Math.abs(carDir.z) > 0.55;
      const wantTop = !opts.sprinting || longAxis;
      if (wantTop) {
        const lxClamp = clampN(lxIn, -hw + 0.24, hw - 0.24);
        const lzClamp = clampN(lzIn, zT + 0.24, zN - 0.24);
        const exactH = carSurfaceAt(car, lxClamp, lzClamp, feet, false);
        if (exactH === exactH) {
          const endY = base + exactH;
          const riseIn = endY - feet;
          if (riseIn > 0.22 && riseIn <= maxRise) {
            const wp = toW(lxClamp, lzClamp);
            const endT = Math.max(faceT + 0.25, Math.hypot(wp.x - ap.x, wp.z - ap.z));
            return {
              kind: "mantle", car, collider: null, rise: riseIn, top: endY, span,
              landOnTop: true,
              enter: expanded.enter, exit: expanded.exit, faceT,
              contactT: Math.max(0, faceT - Math.min(0.44, height * 0.24)),
              endT, endX: wp.x, endZ: wp.z, endY,
            };
          }
        }
        if (longAxis || !hasRaw) return null;
      }
    }

    // 3) VAULT / LAZY-VAULT OVER THE CAR SIDE-ON (Shift-sprinting player or NPCs)
    if (!hasRaw) return null;
    const rise = topOver - feet;
    if (rise <= TRAV_MIN_RISE || rise > maxRise) return null;
    if (span > TRAV_VAULT_SPAN + 0.35) return null;
    const kind = rise <= height + 0.16 ? "vault" : "mantle";
    const contactT = kind === "mantle"
      ? Math.max(0, faceT - Math.min(0.58, height * 0.30))
      : Math.max(0, expanded.enter + 0.03);
    const endT = expanded.exit + TRAV_LAND_PAD;
    const ex = ap.x + dirX * endT, ez = ap.z + dirZ * endT;
    return {
      kind, car, collider: null, rise, top: topOver, span, landOnTop: false,
      enter: expanded.enter, exit: expanded.exit, faceT,
      contactT, endT,
      endY: groundAt(ex, ez, feet),
    };
  }

  function landingClear(cand, x, z, feet, height, radius) {
    // "Do not vault into water." cityWaterAt answers for the CITY's water
    // field (and, through world/water_survival.js's wrapper, the disaster
    // island's) — it knows nothing about the prison, whose slab sits in the
    // same coordinate space the city calls ocean. Asking it there would refuse
    // every vault in the block once the campaign has built the city. Ask only
    // where the answer is about this world.
    const wetMode = !CBZ.game || CBZ.game.mode === "city" || CBZ.islandModeOn(CBZ.game.mode);
    if (wetMode && CBZ.cityWaterAt) {
      try { if (CBZ.cityWaterAt(x, z)) return false; } catch (e) {}
    }
    CBZ.queryCollidersNear(x, z, radius + 0.2, travClearQuery);
    const head = feet + height;
    for (let i = 0; i < travClearQuery.length; i++) {
      const c = travClearQuery[i];
      if (c === cand.collider) continue;
      if (c.y0 != null && (head <= c.y0 || feet >= c.y1)) continue;
      if (traversalTouches(c, x, z, radius)) return false;
    }
    const cars = traversalCars();
    if (cars && cars.length) {
      for (let i = 0; i < cars.length; i++) {
        const car = cars[i];
        if (!car || car === cand.car || !car.pos || (car.dead && !car._husk)) continue;
        const dims = carDimsOf(car);
        if (!dims) continue;
        carLocal(car, x, z, carFrame);
        if (circleTouchesRect(carFrame.x, carFrame.z, radius,
          -dims.width * 0.5, dims.width * 0.5, -dims.length * 0.5, dims.length * 0.5)) return false;
      }
    }
    return true;
  }

  function sampleTraversal(s, u, out) {
    if (s.kind === "vault") {
      // Velocity-matched horizontal root motion (see hermite01).
      const ease = s.tangent == null ? smooth01(u) : hermite01(u, s.tangent);
      out.x = s.startX + (s.endX - s.startX) * ease;
      out.z = s.startZ + (s.endZ - s.startZ) * ease;
      if (s.tangent == null) {
        // Legacy PARKOUR_V2=false revert path: preserve shipped vault arc
        const base = s.startY + (s.endY - s.startY) * ease;
        const lift = Math.max(0.28, s.crestY - Math.max(s.startY, s.endY));
        out.y = base + Math.sin(Math.PI * u) * lift;
        return out;
      }
      // Physically-scaled athletic vault arc: holds the HIPS 40-48 cm above the
      // obstacle top across [faceInU..faceOutU] so the pelvis, thighs, knees,
      // shins, and feet sail cleanly over the obstacle with real daylight while
      // the banked/pitched torso keeps planted shoulders right inside arm reach.
      const hipH = (s.height || BODY_H) * 0.488;
      const hipClear = s.style === "kong" ? 0.44 : (s.style === "lazy" ? 0.40 : 0.40);
      const middle = (s.startY + s.endY) * 0.5;
      const crestY = Math.max(middle + 0.22, s.top + hipClear - hipH);
      const inU = s.faceInU != null ? s.faceInU : 0.34;
      const outU = s.faceOutU != null ? s.faceOutU : 0.66;
      if (u <= inU) {
        const q = inU > 1e-4 ? Math.max(0, Math.min(1, u / inU)) : 1;
        const p = Math.sin(Math.PI * 0.5 * Math.pow(q, 0.85));
        out.y = s.startY + (crestY - s.startY) * p;
      } else if (u < outU) {
        const midQ = (u - inU) / Math.max(1e-4, outU - inU);
        const crown = s.style === "kong" ? 0.10 : 0.06;
        out.y = crestY + crown * Math.sin(Math.PI * midQ);
      } else {
        const q = Math.max(0, Math.min(1, (u - outU) / Math.max(1e-4, 1 - outU)));
        const p = Math.cos(Math.PI * 0.5 * Math.pow(q, 1.15));
        out.y = s.endY + (crestY - s.endY) * p;
      }
      return out;
    }
    if (s.kind === "through") {
      /* THREADING A HOLE, in three beats and one constraint: between the
         near face and the far face the root Y is PINNED to passY, because
         that is the only band the body fits in. Outside the wall it is free
         to rise off the ground and settle onto the landing. Ballistic-looking
         curves are wrong here — an arc is exactly what the header rejects. */
      const ease = hermite01(u, s.tangent != null ? s.tangent : 1);
      out.x = s.startX + (s.endX - s.startX) * ease;
      out.z = s.startZ + (s.endZ - s.startZ) * ease;
      /* Defaulted rather than trusted. buildTraversal always sets both of these
         for a `through` state, but the failure mode if it ever did not is
         `u - undefined` = NaN written straight into the actor's position — a
         body that vanishes to nowhere and takes the camera with it. A wrong
         pin height is a cosmetic bug; a NaN root is not recoverable. */
      const inU = s.faceInU != null ? s.faceInU : 0.30;
      const outU = s.faceOutU != null ? s.faceOutU : 0.70;
      if (u <= inU) {
        // approach: lift the feet from the floor to the sill line
        const q = smooth01(inU > 1e-4 ? u / inU : 1);
        out.y = s.startY + (s.passY - s.startY) * q;
      } else if (u < outU) {
        out.y = s.passY;                       // inside the aperture: held flat
      } else {
        const q = smooth01((u - outU) / Math.max(1e-4, 1 - outU));
        // A dive keeps its height a beat longer and drops late (it is still
        // horizontal); a step puts a foot down straight away.
        const drop = s.gapStyle === "dive" ? q * q : q;
        out.y = s.passY + (s.endY - s.passY) * drop;
      }
      return out;
    }
    if (s.hopUp) {
      // Athletic hop-onto / step-up onto knee- or waist-high surfaces (car hoods,
      // trunks, crates, low roofs): smooth forward momentum + crisp parabolic arc,
      // no awkward outside-bumper cliff-hang stall and zero teleport pop.
      const ease = smooth01(u);
      out.x = s.startX + (s.endX - s.startX) * ease;
      out.z = s.startZ + (s.endZ - s.startZ) * ease;
      const lift = Math.max(0.10, Math.min(0.20, 0.08 + s.rise * 0.08));
      const crest = Math.max(s.startY, s.endY) + lift;
      const peakU = 0.56;
      if (u <= peakU) {
        const q = Math.sin(Math.PI * 0.5 * (u / peakU));
        out.y = s.startY + (crest - s.startY) * q;
      } else {
        const q = Math.cos(Math.PI * 0.5 * ((u - peakU) / (1 - peakU)));
        out.y = s.endY + (crest - s.endY) * q;
      }
      return out;
    }
    if (u < 0.28) {
      const q = smooth01(u / 0.28);
      out.x = s.startX + (s.contactX - s.startX) * q;
      out.z = s.startZ + (s.contactZ - s.startZ) * q;
      out.y = s.startY + (s.hangY - s.startY) * q;
    } else if (u < 0.68) {
      const phase = (u - 0.28) / 0.40;
      const q = smooth01(phase);
      // Rise against the face first, then bring the hips across. Normalize `cross`
      // against crestY so out.x/z meets crestX/z continuously at u = 0.68 (no pop).
      out.y = s.hangY + (s.crestY - s.hangY) * q;
      const crossSpan = Math.max(0.15, s.crestY - (s.top - 0.30));
      const cross = s.top != null
        ? smooth01((out.y - (s.top - 0.30)) / crossSpan)
        : smooth01((phase - 0.12) / 0.88);
      out.x = s.contactX + (s.crestX - s.contactX) * cross;
      out.z = s.contactZ + (s.crestZ - s.contactZ) * cross;
    } else {
      const q = smooth01((u - 0.68) / 0.32);
      out.x = s.crestX + (s.endX - s.crestX) * q;
      out.z = s.crestZ + (s.endZ - s.crestZ) * q;
      out.y = s.crestY + (s.endY - s.crestY) * q;
    }
    return out;
  }

  function buildTraversal(actor, rig, dirX, dirZ, opts, hit) {
    // nobody crosses a thing to get to where he would then have to turn back from
    if (opts.goal > 0 && !hit.landOnTop && hit.endT > opts.goal - 0.3) return travNo("short-of-it");
    const p = travPos(actor), height = rigHeight(rig, opts), radius = opts.radius || actor.radius || 0.5;
    const endX = hit.endX != null ? hit.endX : p.x + dirX * hit.endT;
    const endZ = hit.endZ != null ? hit.endZ : p.z + dirZ * hit.endT;
    const contactX = p.x + dirX * hit.contactT, contactZ = p.z + dirZ * hit.contactT;
    // The animator targets this actual near/top edge with both wrists. Keeping
    // the ledge point in world space lets a short/young rig solve its own arm
    // chain instead of inheriting one adult "arms up" angle.
    const faceT = hit.faceT != null ? hit.faceT : hit.enter + radius;
    const ledgeX = p.x + dirX * faceT, ledgeZ = p.z + dirZ * faceT;
    const crestT = hit.dropInto
      ? (hit.rimT != null ? hit.rimT : faceT + 0.12)
      : (hit.landOnTop
        ? hit.endT
        : Math.max(hit.contactT, Math.min(hit.endT, (hit.enter + hit.exit) * 0.5)));
    const crestX = (hit.landOnTop && !hit.dropInto && hit.endX != null) ? endX : (p.x + dirX * crestT);
    const crestZ = (hit.landOnTop && !hit.dropInto && hit.endZ != null) ? endZ : (p.z + dirZ * crestT);
    let style = "climb";
    let styleIndex = -1;
    if (hit.kind === "through") {
      style = hit.gapStyle || "dive";
    } else if (hit.kind === "vault") {
      // Real parkour vault vocabulary — zero fake 360-degree helicopter barrel rolls:
      //   "speed"  crisp one-hand speed vault (waist/medium walls, rails, barriers)
      //   "kong"   explosive two-hand monkey/kong vault (thin-to-medium obstacles)
      //   "lazy"   flowing athletic two-beat lazy / hood-slide vault (sprinting across
      //            parked cars and wider barriers: near hand plants, legs sweep sideways,
      //            far hand pushes off smoothly into the sprint)
      const sprinting = opts.sprinting === true;
      const roomForLazy = sprinting && hit.span >= 0.70;
      const canKong = !hit.car && hit.span <= 1.35;
      const styles = roomForLazy
        ? (canKong ? ["speed", "kong", "lazy"] : ["speed", "lazy"])
        : (canKong ? ["speed", "kong"] : ["speed"]);
      const previous = actor._traverseStyle == null ? -1 : actor._traverseStyle;
      const n = (previous + 1) % styles.length;
      style = hit.car && roomForLazy ? "lazy" : styles[n];
      styleIndex = style === "speed" ? 0 : (style === "kong" ? 1 : 2);
    }
    /* ---- HOW LONG THE MOVE TAKES, AND WHY IT IS NOT A CONSTANT ------------
       The shipped durations were fixed windows (0.68-0.92 s for a vault) and
       that is the other half of the "glitchy vault". A body arrives at the
       obstacle at anywhere from 2 to 9 m/s; giving all of them the same 0.8 s
       to cross the same 2.5 m means the fast ones are held back to a float
       and the slow ones are flung. Combined with smooth01's zero end
       tangents, the fast case — which is the case you actually play — stalled
       at the wall and then teleported off it.

       So the vault and the aperture are timed at pathLength / approach speed,
       which is what "keep running, the wall is just terrain" means, and the
       tangent is then whatever ratio survives the clamps. A mantle keeps a
       rise-scaled duration because hauling your own weight up IS slow and its
       tempo has nothing to do with how fast you were walking. */
    const pathLen = Math.max(0.35, Math.hypot(endX - p.x, endZ - p.z));
    const approach = Math.max(1.6, hit.kind === "through" || hit.kind === "vault"
      ? (opts.speed || 0) : 0);
    const hopUp = !!(parkourV2() && hit.kind === "mantle" && hit.landOnTop && !hit.dropInto && !hit.caught && hit.rise <= TRAV_VAULT_RISE);
    let duration;
    if (!parkourV2()) {
      // The shipped windows, byte for byte, and sampleTraversal falls back to
      // smooth01 because `tangent` is left null on the state.
      duration = hit.kind === "vault"
        ? (style === "lazy"
            ? Math.min(0.95, 0.56 + hit.span * 0.14)
            : Math.min(0.92, 0.68 + hit.span * 0.07))
        : Math.min(1.36, 0.96 + hit.rise * 0.15);
    } else if (hit.kind === "mantle") {
      if (hopUp) {
        duration = Math.max(0.34, Math.min(0.56, 0.24 + hit.rise * 0.26));
      } else if (hit.landOnTop && hit.rise <= TRAV_VAULT_RISE) {
        duration = Math.max(0.46, Math.min(0.84, 0.34 + hit.rise * 0.34));
      } else {
        duration = hit.rise > 2.6 ? Math.min(2.2, 0.75 + hit.rise * 0.4) : Math.min(1.36, 0.96 + hit.rise * 0.15);
      }
    } else if (style === "lazy") {
      // Two-beat lazy / hood-slide vault carries sprint momentum across wide
      // cars and barriers briskly (~0.48-0.82 s) instead of a 1.3 s slow-mo float.
      duration = Math.max(0.46, Math.min(0.86, pathLen / Math.max(2.6, approach * 0.88)));
    } else {
      duration = Math.max(0.32, Math.min(0.92, pathLen / approach));
    }
    // Tangent in path-lengths-per-duration; 1 is a perfectly matched, perfectly
    // straight carry-through. 3 is the monotonicity ceiling for this basis.
    const tangent = parkourV2()
      ? Math.max(0, Math.min(3, (approach * duration) / pathLen))
      : null;
    const s = {
      kind: hit.kind, style, car: hit.car, collider: hit.collider,
      styleIndex, tangent, pathLen,
      gapStyle: hit.gapStyle || null, ceilRef: hit.ceilRef || null, dropOff: !!hit.dropOff,
      passY: hit.passY, passH: hit.passH, headroom: hit.headroom,
      landOnTop: hit.landOnTop, dropInto: !!hit.dropInto, hopUp, top: hit.top, rise: hit.rise, span: hit.span,
      minX: hit.minX, maxX: hit.maxX, minZ: hit.minZ, maxZ: hit.maxZ,
      startX: p.x, startY: p.y || 0, startZ: p.z,
      endX, endY: hit.endY, endZ,
      contactX, contactZ, ledgeX, ledgeZ,
      crestX, crestZ,
      hangY: Math.max(p.y + 0.12, hit.top - height * 0.70),
      crestY: hit.top + (hit.landOnTop ? 0.04 : 0.20),
      dirX, dirZ, yaw: Math.atan2(dirX, dirZ),
      radius, height, speed: opts.speed || 0, sprinting: opts.sprinting === true,
      // WHOSE FIELD IS `.speed`? For a city pedestrian and a survival bot it is
      // the CURRENT speed, recomputed every frame, and stepTraversal writing the
      // vault speed into it is what keeps the animator in sync. For a PRISON
      // inmate it is the record's BASE walking speed, read as
      // `CBZ.aiThink(n, dt) || n.speed` (entities/npc.js) — writing to it would
      // permanently re-tune that inmate to whatever pace they last vaulted at.
      // Callers who own a base-speed field opt out with speedField:false.
      speedField: opts.speedField !== false,
      duration, elapsed: 0, t: 0,
      wallStart: (CBZ.now != null ? CBZ.now : (typeof performance !== "undefined" ? performance.now() : 0)),
      sounded: false,
    };
    if (hit.kind === "through") {
      // WHERE THE WALL IS, AS A FRACTION OF THE MOVE. sampleTraversal pins the
      // root height between these two, so they have to be the real faces
      // solved back through the SAME Hermite the XZ uses — solving them off a
      // linear u would pin the wrong stretch on any mismatched crossing and
      // clip the body's feet through the sill.
      s.faceInU = hermiteInvert(Math.max(0, hit.faceT - radius * 0.5) / hit.endT, tangent);
      s.faceOutU = hermiteInvert(Math.min(1, (hit.exit + 0.05) / hit.endT), tangent);
      if (s.faceOutU <= s.faceInU) s.faceOutU = Math.min(1, s.faceInU + 0.08);
    } else if (hit.kind === "vault") {
      const mT = tangent != null ? tangent : 1;
      const inFrac = Math.max(0.10, Math.min(0.65, (faceT - radius * 0.30) / Math.max(0.2, hit.endT)));
      const outFrac = Math.max(inFrac + 0.10, Math.min(0.88, (faceT + hit.span + radius * 0.25) / Math.max(0.2, hit.endT)));
      s.faceInU = tangent != null ? hermiteInvert(inFrac, mT) : inFrac;
      s.faceOutU = tangent != null ? hermiteInvert(outFrac, mT) : outFrac;
      if (s.faceOutU < s.faceInU + 0.08) s.faceOutU = Math.min(0.90, s.faceInU + 0.08);
    }
    // Validate the destination and two body-sized samples over the obstacle.
    if (!landingClear(hit, endX, endZ, hit.endY, height, radius)) return travNo("landing-blocked");
    /* A THREADING BODY IS NARROWER AND SHORTER THAN A STANDING ONE, and the
       aperture's own frame is not an obstacle to it. Both facts have to reach
       this sweep or it refuses every hole it was just written to find: the
       header is by definition inside the head band (that is what made it a
       header), and the standing radius is a hip clearance for someone walking
       upright, which a diver is not. Everything ELSE — a flank, a pier, a
       second wall a metre behind — still vetoes at full strictness, so the
       exemption is exactly two boxes wide and cannot open a path through
       masonry. */
    const thru = hit.kind === "through";
    // The profile here MUST be the same one colliderCandidate measured the
    // ceiling against, or the two disagree and a move the candidate approved
    // gets thrown away by its own validator — which is precisely how a window
    // used to be refused. Folded for anything crossing an obstacle, full
    // height only when the body is going to stand up on top of it.
    const sweepH = !parkourV2() ? height
      : (thru
        ? (hit.gapStyle === "dive" ? TRAV_GAP_DIVE_H : height * TRAV_GAP_STEP_H)
        : (hit.landOnTop ? height : height * TRAV_FOLD));
    const sweepR = radius * (thru ? TRAV_GAP_TUCK : 0.82);
    const samples = thru ? [0.30, 0.50, 0.70] : [0.42, 0.66];
    for (let i = 0; i < samples.length; i++) {
      sampleTraversal(s, samples[i], travPoint);
      CBZ.queryCollidersNear(travPoint.x, travPoint.z, radius + 0.05, travClearQuery);
      for (let j = 0; j < travClearQuery.length; j++) {
        const c = travClearQuery[j];
        if (c === hit.collider) continue;
        if (thru && c === hit.ceilRef) continue;           // the aperture's own header
        const head = travPoint.y + sweepH;
        if (c.y0 != null && (head <= c.y0 || travPoint.y >= c.y1)) continue;
        if (traversalTouches(c, travPoint.x, travPoint.z, sweepR)) {
          return travNo(thru ? "gap-path-blocked" : "path-blocked");   // second wall / low ceiling
        }
      }
    }
    return s;
  }

  function probeTraversal(actor, rig, dirX, dirZ, opts) {
    opts = opts || {};
    travAudit.probes++;
    // THE CAPABILITY, NOT THE SCENARIO (systems/modecaps.js). This line used to
    // read `CBZ.game.mode !== "city"`, which is why the prison's own mess
    // tables and stools — which already register exactly the y0/y1 + ref
    // colliders this probe wants (world/cafeteria.js:320,342) — could not be
    // vaulted by anybody. Nothing below reads a city record: colliders,
    // platforms and the character rig are engine, not city.
    const traverseOn = CBZ.modeHas ? CBZ.modeHas("traverse") : CBZ.game.mode === "city";
    if (!actor || !rig || !traverseOn) return null;
    const apos = travPos(actor);
    if (!apos) return null;
    if (actor._traversal || actor.dead || actor.driving || actor.inCar) return null;
    let dl = Math.hypot(dirX, dirZ);
    if (dl < 0.5) return null;
    dirX /= dl; dirZ /= dl;
    const radius = opts.radius || actor.radius || 0.5;
    const height = rigHeight(rig, opts);
    const reach = opts.reach || Math.min(2.25, TRAV_REACH_BASE + Math.max(0, opts.speed || 0) * TRAV_REACH_SPEED);
    const cands = [];
    CBZ.queryCollidersNear(apos.x + dirX * reach * 0.5,
      apos.z + dirZ * reach * 0.5, reach + 1.2, travQuery);
    for (let i = 0; i < travQuery.length; i++) {
      const hit = colliderCandidate(actor, rig, dirX, dirZ, opts, travQuery[i], radius, height, reach);
      if (hit) cands.push(hit);
    }
    const roadCars = traversalCars();
    if (opts.cars !== false && roadCars && roadCars.length) {
      // Every running pedestrian probed EVERY car in the city (500+) through
      // carCandidate's frame transform and rectangle sweep — 2% of the whole
      // frame in the profiler, for cars streets away. A car whose centre is
      // farther than reach + its own half-length + the body radius cannot be
      // entered within reach; skip it on one squared distance.
      const ax = apos.x, az = apos.z;
      for (let i = 0; i < roadCars.length; i++) {
        const car = roadCars[i];
        if (!car || !car.pos) continue;
        const cd = carDimsOf(car);
        const span = reach + radius + 0.5 + (cd ? Math.max(cd.length || 0, cd.width || 0) * 0.5 : 6);
        const cdx = car.pos.x - ax, cdz = car.pos.z - az;
        if (cdx * cdx + cdz * cdz > span * span) continue;
        const hit = carCandidate(actor, rig, dirX, dirZ, opts, car, radius, height, reach);
        if (hit) cands.push(hit);
      }
    }
    if (!cands.length) return null;
    if (cands.length > 1) cands.sort((a, b) => a.enter - b.enter);
    const lim = Math.min(cands.length, 6);
    for (let i = 0; i < lim; i++) {
      const s = buildTraversal(actor, rig, dirX, dirZ, opts, cands[i]);
      if (s) return s;
    }
    return null;
  }

  function startTraversal(actor, rig, dirX, dirZ, opts) {
    opts = opts || {};
    const s = probeTraversal(actor, rig, dirX, dirZ, opts);
    if (!s) return null;
    if (s.collider && s.collider.wire && CBZ.walls && CBZ.walls.snag(actor, rig, s) === false) return null;
    actor._traversal = s;
    if (s.car && opts.npc) { actor._overCar = s.car; actor._overAt = s.car._overAt = CBZ.now || 0; }
    if (s.styleIndex >= 0) actor._traverseStyle = s.styleIndex;
    actor._traverseSurface = null;
    actor.vy = 0;
    if (actor.grounded != null) actor.grounded = false;
    if (rig) {
      rig.slidePose = false; rig.pronePose = false; rig.crouch = false;
      rig.traversePose = s;
    }
    travAudit.starts++;
    if (s.kind === "vault") travAudit.vaults++;
    else if (s.kind === "through") { travAudit.throughs++; if (s.gapStyle === "dive") travAudit.dives++; }
    else travAudit.mantles++;
    if (s.car) travAudit.cars++;
    if (actor === player && CBZ.sfx) CBZ.sfx("jump");
    return s;
  }

  /* ---- CATCHING THE EDGE --------------------------------------------------
     A body in the air, falling, with a lip in front of it at hand height.
     Everything needed to finish that sentence already exists — the mantle
     hauls a body from a hang onto a top, and `landOnTop` makes the collider
     resolver understand the surface it arrives on. What was missing is
     nobody ever LOOKED, because probeTraversal reads the obstacle band
     against the FEET and a falling body's feet are below the ledge it is
     about to miss.

     So this is a second entry point, not a second mechanic: it finds the lip,
     and hands the ordinary mantle a hit record describing it. Deliberately
     narrow — it may only ever produce a landOnTop mantle onto a real authored
     band, so the worst case of a false positive is a body standing on a
     surface it could have vaulted onto anyway. */
  function catchLedge(actor, rig, dirX, dirZ, opts) {
    opts = opts || {};
    if (!parkourV2()) return null;
    const traverseOn = CBZ.modeHas ? CBZ.modeHas("traverse") : CBZ.game.mode === "city";
    if (!actor || !rig || !traverseOn) return null;
    if (actor._traversal || actor.dead || actor.driving || actor.inCar || actor.grounded) return null;
    if (actor.noVault || actor._noTraversal) return null;
    if ((actor.vy || 0) > TRAV_CATCH_RISE) return null;      // still going up: nothing has gone wrong yet
    if (-(actor.vy || 0) > TRAV_CATCH_MAX_FALL) return null;  // too fast: the grip tears off the lip
    const ap = travPos(actor);
    if (!ap) return null;
    let dl = Math.hypot(dirX, dirZ);
    if (dl < 0.35) return null;                              // no committed direction = no reach
    dirX /= dl; dirZ /= dl;
    const radius = opts.radius || actor.radius || 0.5;
    const height = rigHeight(rig, opts);
    const feet = ap.y || 0;
    const reach = TRAV_CATCH_REACH + radius;
    CBZ.queryCollidersNear(ap.x + dirX * reach * 0.5, ap.z + dirZ * reach * 0.5, reach + 1.0, travQuery);
    let best = null, bestD = 1e9;
    for (let i = 0; i < travQuery.length; i++) {
      const c = travQuery[i];
      if (!c || c.noVault || c.noClimb || c._noTraversal) continue;
      // Authored band only: the hands are about to put the whole body's weight
      // on this top, and a derived band is a picture's bounding box, not a
      // surface groundAt will still be holding us up on next frame.
      if (c.y0 == null || c.y1 == null || !isFinite(c.y1)) continue;
      const lip = c.y1 - feet;
      // The hands work between chest and a little over the head. Below that
      // the body would have landed on it; above it, there is nothing to grab.
      if (lip < TRAV_CATCH_LOW || lip > height * 0.95) continue;
      const hitRect = rayRect(ap.x, ap.z, dirX, dirZ,
        c.minX - radius, c.maxX + radius, c.minZ - radius, c.maxZ + radius, 64);
      if (!hitRect || hitRect.enter > reach) continue;
      const raw = rayRect(ap.x, ap.z, dirX, dirZ, c.minX, c.maxX, c.minZ, c.maxZ, 64);
      if (!raw || raw.exit <= TRAV_EPS) continue;
      // The top has to be able to RECEIVE a body — a 20 cm parapet cap is a
      // handhold with nowhere to go, and pulling onto it would leave the
      // actor standing on air the moment traversalSurfaceY stops matching.
      if (c.yaw ? (c.hw < STAND_MIN / 2 || c.hd < STAND_MIN / 2)
        : (c.maxX - c.minX < STAND_MIN || c.maxZ - c.minZ < STAND_MIN)) continue;
      const endT = Math.min(raw.exit - 0.10, hitRect.enter + radius + TRAV_TOP_INSET);
      if (endT <= raw.enter + 0.05) continue;
      if (hitRect.enter >= bestD) continue;
      bestD = hitRect.enter;
      best = {
        kind: "mantle", car: null, collider: c, rise: lip, top: c.y1, span: raw.exit - raw.enter,
        landOnTop: true, enter: hitRect.enter, exit: hitRect.exit, faceT: raw.enter,
        contactT: Math.max(0, raw.enter - Math.min(0.58, height * 0.30)),
        endT, endY: c.y1,
        minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ,
      };
    }
    // Also catch stationary road-vehicle edges (car roofs, hoods, trunks, pickup beds)
    const roadCars = traversalCars();
    if (opts.cars !== false && roadCars && roadCars.length) {
      for (let i = 0; i < roadCars.length; i++) {
        const car = roadCars[i];
        if (!car || !car.pos || car.player || (car.dead && !car._husk) || !isTraversalRoadCar(car)) continue;
        const speed = Math.max(Math.abs(car.v || 0), Math.hypot(car.vx || 0, car.vz || 0));
        if (speed > TRAV_CAR_SPEED) continue;
        const prof = carProfile(car);
        if (!prof || prof.bike) continue;
        const spanCheck = reach + radius + 0.5 + Math.max(prof.hl, prof.hw);
        const cdx = car.pos.x - ap.x, cdz = car.pos.z - ap.z;
        if (cdx * cdx + cdz * cdz > spanCheck * spanCheck) continue;
        carLocal(car, ap.x, ap.z, carFrame);
        carDir.x = dirX * carFrame.c - dirZ * carFrame.s;
        carDir.z = dirX * carFrame.s + dirZ * carFrame.c;
        const hw = prof.hw, zT = prof.zT, zN = prof.zN, base = carBaseY(car);
        const hitRect = rayRect(carFrame.x, carFrame.z, carDir.x, carDir.z,
          -hw - radius, hw + radius, zT - radius, zN + radius, 64);
        if (!hitRect || hitRect.enter > reach || hitRect.enter >= bestD) continue;
        const raw = rayRect(carFrame.x, carFrame.z, carDir.x, carDir.z, -hw, hw, zT, zN, 64);
        if (!raw || raw.exit <= TRAV_EPS) continue;
        const inT = Math.min(raw.exit - 0.15, raw.enter + radius + 0.28);
        const lxIn = carFrame.x + carDir.x * inT, lzIn = carFrame.z + carDir.z * inT;
        const bd = prof.bed;
        if (bd && lzIn <= bd.z1 + 0.12 && lzIn >= zT - 0.05) {
          const lip = base + bd.wallY - feet;
          if (lip >= TRAV_CATCH_LOW && lip <= height * 0.98) {
            const padX = Math.min(bd.halfX - 0.05, radius + 0.04);
            const padZ = Math.min((bd.z1 - bd.z0) * 0.45, radius + 0.06);
            const bx = clampN(lxIn, -bd.halfX + padX, bd.halfX - padX);
            const bz = clampN(lzIn, bd.z0 + padZ, bd.z1 - padZ);
            const wx = car.pos.x + bx * carFrame.c + bz * carFrame.s;
            const wz = car.pos.z - bx * carFrame.s + bz * carFrame.c;
            bestD = hitRect.enter;
            best = {
              kind: "mantle", car, collider: null, rise: lip, top: base + bd.wallY,
              span: raw.exit - raw.enter, landOnTop: true, dropInto: true, rimT: raw.enter + 0.12,
              enter: hitRect.enter, exit: hitRect.exit, faceT: raw.enter,
              contactT: Math.max(0, raw.enter - Math.min(0.48, height * 0.26)),
              endT: Math.max(raw.enter + 0.35, Math.hypot(wx - ap.x, wz - ap.z)),
              endX: wx, endZ: wz, endY: base + bd.floorY,
            };
          }
        } else {
          const lxClamp = clampN(lxIn, -hw + 0.24, hw - 0.24);
          const lzClamp = clampN(lzIn, zT + 0.24, zN - 0.24);
          const sy = carSurfaceAt(car, lxClamp, lzClamp, feet, false);
          if (sy === sy) {
            const topY = base + sy;
            const lip = topY - feet;
            if (lip >= TRAV_CATCH_LOW && lip <= height * 0.98) {
              const wx = car.pos.x + lxClamp * carFrame.c + lzClamp * carFrame.s;
              const wz = car.pos.z - lxClamp * carFrame.s + lzClamp * carFrame.c;
              bestD = hitRect.enter;
              best = {
                kind: "mantle", car, collider: null, rise: lip, top: topY,
                span: raw.exit - raw.enter, landOnTop: true,
                enter: hitRect.enter, exit: hitRect.exit, faceT: raw.enter,
                contactT: Math.max(0, raw.enter - Math.min(0.52, height * 0.28)),
                endT: Math.max(raw.enter + 0.25, Math.hypot(wx - ap.x, wz - ap.z)),
                endX: wx, endZ: wz, endY: topY,
              };
            }
          }
        }
      }
    }
    // Also catch static platform ledges (balconies, roofs, porches, loading docks, walkTop props)
    if (CBZ.platforms && CBZ.platforms.length) {
      const cand = platsAt(ap.x + dirX * reach * 0.5, ap.z + dirZ * reach * 0.5);
      for (let i = 0; i < cand.length; i++) {
        const pl = cand[i];
        if (!pl || pl.ramp || pl.obb || !isFinite(pl.top)) continue;
        if (pl.maxX - pl.minX < STAND_MIN || pl.maxZ - pl.minZ < STAND_MIN) continue;
        const lip = pl.top - feet;
        if (lip < TRAV_CATCH_LOW || lip > height * 0.95) continue;
        const hitRect = rayRect(ap.x, ap.z, dirX, dirZ,
          pl.minX - radius, pl.maxX + radius, pl.minZ - radius, pl.maxZ + radius, 64);
        if (!hitRect || hitRect.enter > reach || hitRect.enter >= bestD) continue;
        const raw = rayRect(ap.x, ap.z, dirX, dirZ, pl.minX, pl.maxX, pl.minZ, pl.maxZ, 64);
        if (!raw || raw.exit <= TRAV_EPS || raw.enter <= 0.02) continue;
        const endT = Math.min(raw.exit - 0.10, hitRect.enter + radius + TRAV_TOP_INSET);
        if (endT <= raw.enter + 0.05) continue;
        bestD = hitRect.enter;
        best = {
          kind: "mantle", car: null, collider: null, rise: lip, top: pl.top,
          span: raw.exit - raw.enter, landOnTop: true,
          enter: hitRect.enter, exit: hitRect.exit, faceT: raw.enter,
          contactT: Math.max(0, raw.enter - Math.min(0.58, height * 0.30)),
          endT, endY: pl.top,
          minX: pl.minX, maxX: pl.maxX, minZ: pl.minZ, maxZ: pl.maxZ,
        };
      }
    }
    if (!best) return null;
    best.caught = true;
    const s = buildTraversal(actor, rig, dirX, dirZ, opts, best);
    if (!s) return null;
    s.caught = true;
    actor._traversal = s;
    actor._traverseSurface = null;
    actor.vy = 0;
    actor._fallPeak = 0;         // the catch IS the save: no fall damage on arrival
    if (actor.grounded != null) actor.grounded = false;
    rig.slidePose = false; rig.pronePose = false; rig.crouch = false;
    rig.traversePose = s;
    travAudit.starts++; travAudit.mantles++; travAudit.catches++;
    if (actor === player && CBZ.sfx) CBZ.sfx("hit");     // palms slapping the lip
    return s;
  }

  /* ---- THE LANDING ---------------------------------------------------------
     OWNER: "real parkour jumping, catching self, LANDING, catching edge".

     Landing was the one beat the engine never had. A traversal ended by
     nulling the pose on the frame the root reached its destination, and the
     walk cycle resumed on the very next frame from a full tuck — so the body
     went from horizontal to strolling with nothing in between. Same for an
     ordinary fall: vy zeroed and you were simply walking again.

     A landing is not a pose, it is a BUDGET: how much vertical energy has to
     go somewhere. Under a step-down it is absorbed by the ankles and nobody
     notices. Over it the knees fold. Past what the knees can take, a body
     that is still MOVING FORWARD converts the drop into a roll — which is
     the whole reason a roll exists in parkour and not a stylistic choice —
     and a body that is not, takes the hit standing and stumbles.

     This owns the ARMING only. entities/character.js owns the pose and runs
     the clock, exactly the way `_traverseRecover` already works, so nothing
     here needs a per-frame updater and an NPC with no landing animator pays
     one property write. */
  /* CALIBRATED AGAINST THIS GAME'S OWN NUMBERS, not against 9.8 m/s². TUNE
     gravity is 22 and jumpVel is 8.2, so an ordinary jump lands at 8.2 m/s and
     a step off the 0.45 m STEP_UP kerb arrives at 4.4. Those two facts set both
     thresholds: 5.5 leaves every curb and stair silent while giving a plain
     jump a small honest settle (hard ≈ 0.3), and the roll line is pinned to
     FALL_SAFE — the exact speed at which cityFallLand starts charging for the
     landing — so the move appears at the moment it becomes worth doing. */
  const LAND_SOFT = 5.5;        // m/s — below this the ankles eat it, no pose at all
  const LAND_ROLL = 11.0;       // m/s — == FALL_SAFE: you roll out of the fall that would hurt
  const ROLL_CREDIT = 2.6;      // m/s of impact a completed roll dissipates
  function armLanding(rig, impact, forwardSpeed, opts) {
    if (!rig || !parkourV2()) return null;
    const v = Math.max(0, impact || 0);
    if (v < LAND_SOFT && !(opts && opts.force)) return null;
    // Rolling out needs somewhere to roll TO. A body that lands stationary
    // (dropped straight down, or ran into something) has no line for it and
    // absorbs standing instead — trying to roll from a standstill is the
    // "canned animation fires at the wrong moment" that reads as a bug.
    const roll = v >= LAND_ROLL && (forwardSpeed || 0) > 2.4 && !(opts && opts.noRoll);
    rig.landPose = {
      t: 0,
      // 0 = a knee-bend you barely see, 1 = everything the body has.
      hard: Math.max(0, Math.min(1, (v - LAND_SOFT) / 9)),
      roll,
      dur: roll ? 0.62 : 0.34,
    };
    if (roll) travAudit.rolls++;
    return rig.landPose;
  }
  CBZ.charArmLanding = armLanding;

  function clearTraversalPose(rig) {
    if (!rig) return;
    rig.traversePose = null;
    rig._traverseRecover = 1;
    // A full spin ends at ±2π, which is visually zero. Store zero so the next
    // animator frame does not numerically unwind a completed barrel roll.
    if (rig.model) rig.model.rotation.set(0, 0, 0);
  }

  function cancelTraversal(actor, rig, keepSurface, reason) {
    if (!actor) return false;
    const had = !!actor._traversal;
    actor._traversal = null;
    if (!keepSurface) actor._traverseSurface = null;
    clearTraversalPose(rig);
    if (had) {
      travAudit.cancelled++;
      travAudit.lastCancel = reason || "external";
    }
    return had;
  }

  function stepTraversal(actor, rig, dt, animate) {
    const s = actor && actor._traversal;
    if (!s || !rig) return false;
    const ap = travPos(actor);
    if (!ap) { cancelTraversal(actor, rig, false, "no-position"); return false; }
    const now = (CBZ.now != null ? CBZ.now : (typeof performance !== "undefined" ? performance.now() : 0));
    let cancelReason = "";
    if (actor.dead) cancelReason = "dead";
    else if (actor.driving || actor.inCar) cancelReason = "vehicle-owner";
    else if ((actor.ko || 0) > 0) cancelReason = "knockdown";
    else if ((now - s.wallStart) > (s.duration + 0.9) * 1000) cancelReason = "stalled";
    else if (s.car && Math.max(Math.abs(s.car.v || 0),
      Math.hypot(s.car.vx || 0, s.car.vz || 0)) > TRAV_CAR_SPEED * 2.2) cancelReason = "car-moved";
    if (cancelReason) {
      cancelTraversal(actor, rig, false, cancelReason);
      return false;
    }
    s.elapsed += Math.max(0, dt || 0);
    s.t = Math.min(1, s.elapsed / s.duration);
    sampleTraversal(s, s.t, travPoint);
    ap.x = travPoint.x; ap.y = travPoint.y; ap.z = travPoint.z;
    // Animation uses the current root and the fixed ledge point to keep the
    // palms planted while the shoulder rises through the pull.
    s.rootX = travPoint.x; s.rootY = travPoint.y; s.rootZ = travPoint.z;
    if (s.speedField) actor.speed = s.speed;
    if (actor.grounded != null) actor.grounded = false;
    if (rig.group.position !== ap) rig.group.position.copy(ap);
    /* HE TURNS INTO IT. He was put square to the wall in one frame, whatever way
       he came at it: a quarter turn in a sixtieth of a second. The turn takes the
       gather, at a man's pivot (9 rad/s, never past a third of the move), while
       his hands are still on their way to the wall. */
    if (s.yaw0 == null) { s.yaw0 = rig.group.rotation.y; let d = (s.yaw - s.yaw0) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; s.yawD = d; }
    const tk = Math.min(1, s.elapsed / Math.max(0.05, Math.min(Math.abs(s.yawD) / 9 * 1.5, s.duration / 3)));
    rig.group.rotation.y = s.yaw0 + s.yawD * tk * tk * (3 - 2 * tk);
    rig.traversePose = s;
    if (!s.sounded && s.t >= 0.30) {
      s.sounded = true;
      if (actor === player && CBZ.sfx) CBZ.sfx("whoosh");
    }
    if (animate !== false) animChar(rig, s.speed, dt);
    if (s.t < 1) return true;

    ap.x = s.endX; ap.y = s.endY; ap.z = s.endZ;
    if (rig.group.position !== ap) rig.group.position.copy(ap);
    actor.vy = 0;
    if (actor.grounded != null) actor.grounded = !s.dropOff;
    if (s.dropOff && actor === player) {
      // The ordinary mover discards stale samples after an authored move.
      // Carry the crossing's exit velocity into the first free-fall step.
      const v = Math.hypot(s.endX - s.startX, s.endZ - s.startZ) * s.tangent / s.duration;
      actor._velX = s.dirX * v; actor._velZ = s.dirZ * v;
      actor._velPx = ap.x; actor._velPz = ap.z; actor._velAt = now;
    }
    /* THE MOVE PAYS FOR ITS OWN LANDING. A vault that drops the body a metre
       onto the far side, and every dive through a window, arrive with real
       downward energy that the old instant pose-clear simply deleted. Score
       it off the geometry the trajectory already knows — the height given up
       plus the pace carried — rather than off vy, which a scripted
       trajectory never accumulates. A committed dive always earns the roll:
       going horizontal through a hole is the half of the move that MAKES it a
       dive, and coming out of one on your feet is not a thing bodies do. */
    // A ledge you have just finished pulling onto must not be caught again on
    // the next frame's fall — that loop is what makes an auto-grab feel sticky
    // instead of generous. One beat of immunity is enough; the body is standing
    // by then.
    actor._noGrabT = 0.35;
    const dropped = Math.max(0, (s.kind === "through" ? s.passY : s.top) - s.endY);
    const landV = Math.sqrt(2 * 9.8 * dropped) + (s.style === "lazy" ? 1.2 : 0);
    if (!s.dropOff) armLanding(rig, s.gapStyle === "dive" ? Math.max(landV, LAND_ROLL) : landV,
      s.speed, { noRoll: s.landOnTop });
    if (s.landOnTop && s.collider) {
      actor._traverseSurface = {
        collider: s.collider, top: s.top,
        minX: s.minX, maxX: s.maxX, minZ: s.minZ, maxZ: s.maxZ,
        radius: s.radius,
      };
    }
    if (s.landOnTop && s.car) {
      actor._rideCar = s.car;
      if (actor === player) snapCarRide(s.car);
    }
    actor._traversal = null;
    clearTraversalPose(rig);
    travAudit.completed++;
    return true;                                            // traversal owned this whole frame
  }

  function traversalSurfaceY(actor, x, z, baseY) {
    const s = actor && actor._traverseSurface;
    if (!s) return baseY;
    const inset = Math.min(0.12, (s.radius || 0.5) * 0.2);
    if (x < s.minX - inset || x > s.maxX + inset || z < s.minZ - inset || z > s.maxZ + inset ||
        (s.collider && s.collider.ref && s.collider.ref.visible === false)) {
      actor._traverseSurface = null;
      return baseY;
    }
    return Math.max(baseY, s.top);
  }

  CBZ.characterTraversal = {
    probe: probeTraversal,
    start: startTraversal,
    step: stepTraversal,
    cancel: cancelTraversal,
    catchLedge: catchLedge,
    land: armLanding,
    surfaceY: traversalSurfaceY,
    active: function (actor) { return !!(actor && actor._traversal); },
    stats: function () {
      return {
        probes: travAudit.probes, starts: travAudit.starts,
        vaults: travAudit.vaults, mantles: travAudit.mantles,
        throughs: travAudit.throughs, dives: travAudit.dives,
        catches: travAudit.catches, rolls: travAudit.rolls,
        gapRefused: travAudit.gapRefused,
        cars: travAudit.cars, completed: travAudit.completed, cancelled: travAudit.cancelled,
        lastCancel: travAudit.lastCancel,
        // WHY the refusals happened, by reason. See travNo.
        why: Object.assign({}, travWhy), lastRefuse: travWhyLast,
      };
    },
    // Reset the refusal ledger so a tool can attribute one specific probe.
    clearWhy: function () {
      for (const k in travWhy) delete travWhy[k];
      travWhyLast = "";
    },
  };

  // Highest walkable surface under (x,z): the terrain height field, raised by
  // any building floor/stair/roof platform whose top is within reach. `fromY`
  // is the feet height we're testing from — a platform only counts as support
  // if it's no more than STEP_UP above us (so you can't walk up a sheer wall,
  // only stairs).
  /* ---- WHY THE PRISON USED TO BE EXEMPT, AND WHY IT IS NOT ANY MORE -------
     This test read `&& CBZ.game.mode !== "escape"` for its whole life, on the
     stated grounds that "in the prison there are no platforms, so this is just
     terrain". That was true the day it was written and has been false for a
     long time, silently:

       • world/towers.js registers a rung ladder + cabin deck per tower as
         CBZ.platforms ramp/landing records — and its own header has admitted
         since it shipped that they are INERT because of this one line.
       • world/props.js's picnic table is a systems/pieces.js `walkTop:true`
         piece, which is the engine's ONE standable-top contract; pieces.js
         pushes the platform record and this line threw it away.

     MEASURED, not assumed. In escape mode CBZ.platforms holds 17 records and
     every one of them is the prison's own (16 tower + 1 table). The adversarial
     case — play the CITY first, whose lazy build takes the array to 3,278, then
     come back — still leaves exactly those 17 inside the compound's AABB: the
     city is built nowhere near the yard, and nothing wider than PLAT_GIANT
     spans in. So the gate protected nothing that could be stood on by accident.
     The performance argument died earlier still: the bucket grid twenty lines
     up turned this from a linear scan into one Map lookup.

     What it cost: every "stand on the furniture" verb in the prison. A prop
     that moves keeps its support because systems/pushprops.js translates its
     platform record with its collider and calls markPlatformsDirty(). */
  /* ---- THE PLATFORM GRID -------------------------------------------------
     groundAt LINEARLY SCANNED every platform record — and it is called per
     vehicle per frame, plus by the player, plus by every ground query in the
     game. That was tolerable at a few hundred records; the 20-tier stadium
     pushes one platform PER DECK ROW and took the world to ~3,000.

     This is deliberately NOT a new data structure. Twenty lines up this same
     file already solves the identical problem for ~5,000 colliders with a
     SPARSE uniform bucket grid, and that pattern is the right one here: at a
     few thousand axis-aligned rects queried BY POINT, a grid is O(1) with a
     tiny constant, while an R-tree's O(log n) only starts winning somewhere
     above ~10k or under real density skew. A third-party index would also owe
     this repo's determinism law an audit of its bulk-load order, for nothing.
     So: same shape, same key scheme, own cell size.

     TWO THINGS THE COLLIDER GRID ALREADY GETS RIGHT AND WE INHERIT:
     • MULTI-CELL INSERTION into a SPARSE Map. A doorstep touches one cell, a
       stadium deck touches many, and memory grows only with OCCUPIED cells —
       a dense array at this cell size over a ~7000-unit world would be ~750k
       cells that are mostly nothing.
     • Rebuild keyed on array length, so a world rebuild re-buckets and nothing
       else has to remember to.
     PLUS ONE THIS PROBLEM NEEDS AND THAT ONE DOES NOT: a genuinely enormous
     platform would smear across hundreds of cells and bloat every bucket near
     it, so anything wider than GIANT goes in a short unconditional list
     instead. There are very few, and it keeps the common bucket short. */
  const PLAT_CELL = 24;         // platforms skew far bigger than wall colliders
  const PLAT_GIANT = 240;       // wider than this and it goes in the small list
  const platBuckets = new Map();
  const platGiant = [];
  const EMPTY_PLATS = [];
  let platCount = -1, platDirty = true;
  // the record at platCount - 1 when the grid last matched the array (the
  // collider grid's tailMark): a plain push leaves it where it was, so the
  // pushed tail is filed as a rebuild would file it instead of a rebuild
  let platTail = null;
  function platTailMark() { platTail = platCount > 0 ? CBZ.platforms[platCount - 1] : null; }
  function platFresh() {
    const plats = CBZ.platforms;
    if (!platDirty && platCount === plats.length) return;
    if (!platDirty && platCount > 0 && platTail && plats.length > platCount && plats[platCount - 1] === platTail) {
      for (let i = platCount; i < plats.length; i++) if (plats[i]) platInsert(plats[i]);
      platCount = plats.length; platTailMark();
    } else rebuildPlatformGrid();
  }

  function rebuildPlatformGrid() {
    platBuckets.clear(); platGiant.length = 0;
    const plats = CBZ.platforms;
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i];
      if (!p) continue;
      if ((p.maxX - p.minX) > PLAT_GIANT || (p.maxZ - p.minZ) > PLAT_GIANT) { platGiant.push(p); continue; }
      const x0 = Math.floor(p.minX / PLAT_CELL), x1 = Math.floor(p.maxX / PLAT_CELL);
      const z0 = Math.floor(p.minZ / PLAT_CELL), z1 = Math.floor(p.maxZ / PLAT_CELL);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const k = colKey(gx, gz);
        let b = platBuckets.get(k);
        if (!b) { b = []; platBuckets.set(k, b); }
        b.push(p);
      }
    }
    platCount = plats.length;
    platDirty = false;
    platTailMark();
  }
  /* A PLATFORM THAT MOVES NEEDS THE SAME DOORBELL A COLLIDER HAS. The grid
     above re-buckets when the ARRAY LENGTH changes, which catches every build
     and despawn — and misses the one case a pushable prop is: a record mutated
     in place. Its AABB is right and its bucket is stale, so a query at the
     prop's NEW position looks in a cell the record was never filed under and
     finds nothing. Same fix, same name, same one-liner as markCollidersDirty. */
  CBZ.markPlatformsDirty = function () { platDirty = true; };
  /* BULK EDITS IN PLACE, the platform twin of colliderRemoveMany/AddMany. A
     building teardown (city/structural.js hideReal, city/demolition.js) takes
     its floors, roofs and stairs out of CBZ.platforms; the length change above
     then re-bucketed EVERY platform in the city on the next query, and a nuke
     tears a building down every frame for seconds. These touch only the cells
     the removed/added records cover and leave each bucket in array order, so
     the grid is the one a full rebuild would make. A stale grid falls back to
     the lazy rebuild. */
  function platInSync() { return !platDirty && platCount === CBZ.platforms.length; }
  function platRange(p) {
    return [Math.floor(p.minX / PLAT_CELL), Math.floor(p.maxX / PLAT_CELL),
            Math.floor(p.minZ / PLAT_CELL), Math.floor(p.maxZ / PLAT_CELL)];
  }
  function platGiantOf(p) { return (p.maxX - p.minX) > PLAT_GIANT || (p.maxZ - p.minZ) > PLAT_GIANT; }
  function platInsert(p) {
    if (platGiantOf(p)) { platGiant.push(p); return; }
    const r = platRange(p);
    for (let gx = r[0]; gx <= r[1]; gx++) for (let gz = r[2]; gz <= r[3]; gz++) {
      const k = colKey(gx, gz);
      let b = platBuckets.get(k);
      if (!b) { b = []; platBuckets.set(k, b); }
      b.push(p); b.bn = -1;
    }
  }
  function platUnfile(p) {
    if (platGiantOf(p)) { const i = platGiant.indexOf(p); if (i < 0) return false; platGiant.splice(i, 1); return true; }
    const r = platRange(p);
    let ok = true;
    for (let gx = r[0]; gx <= r[1]; gx++) for (let gz = r[2]; gz <= r[3]; gz++) {
      const k = colKey(gx, gz), b = platBuckets.get(k), i = b ? b.indexOf(p) : -1;
      if (i < 0) { ok = false; continue; }
      b.splice(i, 1); b.bn = -1;
      if (!b.length) platBuckets.delete(k);
    }
    return ok;
  }
  CBZ.platformRemoveMany = function (list) {
    const plats = CBZ.platforms;
    if (!plats || !list || !(list.length || list.size)) return 0;
    const sync = platInSync(), drop = list instanceof Set ? list : new Set(list);
    let w = 0, n = 0;
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i];
      if (drop.has(p)) { n++; if (sync && p && !platUnfile(p)) platDirty = true; }
      else plats[w++] = p;
    }
    plats.length = w;
    if (sync && !platDirty) { platCount = w; platTailMark(); }
    if (n) forgetQueries();
    return n;
  };
  CBZ.platformAddMany = function (list) {
    const plats = CBZ.platforms;
    if (!plats || !list || !list.length) return;
    const sync = platInSync();
    for (let i = 0; i < list.length; i++) { plats.push(list[i]); if (sync && list[i]) platInsert(list[i]); }
    if (sync) { platCount = plats.length; platTailMark(); }
  };
  // The candidate list under a point: one Map lookup plus the giants.
  const _platOut = [];
  function platsAt(x, z) {
    platFresh();
    const b = platBuckets.get(colKey(Math.floor(x / PLAT_CELL), Math.floor(z / PLAT_CELL)));
    if (!b) return platGiant.length ? platGiant : EMPTY_PLATS;
    if (!platGiant.length) return b;
    _platOut.length = 0;
    for (let i = 0; i < b.length; i++) _platOut.push(b[i]);
    for (let i = 0; i < platGiant.length; i++) _platOut.push(platGiant[i]);
    return _platOut;
  }
  CBZ.platformGridAudit = function () {
    const plats = CBZ.platforms || [];
    if (platDirty || platCount !== plats.length) rebuildPlatformGrid();
    let maxBucket = 0, total = 0;
    platBuckets.forEach(function (b) { total += b.length; if (b.length > maxBucket) maxBucket = b.length; });
    return {
      platforms: plats.length, cells: platBuckets.size, giants: platGiant.length,
      meanBucket: platBuckets.size ? +(total / platBuckets.size).toFixed(1) : 0,
      maxBucket: maxBucket, cell: PLAT_CELL,
    };
  };

  /* THE CEILING. Nothing in this engine has ever clamped ASCENT: collide()
     resolves x/z only, and its y-band test (see the c.y0/c.y1 check above)
     SKIPS a wall the body clears rather than stopping it. That was harmless
     while the only thing overhead was sky. It stops being harmless the moment
     the ground has a lid on it — a room under an intact street — because a jump
     would put your head through the road. systems/solidground.js answers with
     the underside of the nearest solid span above you, and Infinity when there
     is none, which is every column in a world with no lids: this is a compare
     and a branch that never fires until something is actually overhead. */
  // stance-aware in spirit; the crouch cases pass their own headroom
  function bodyHeight() { return 1.7; }
  /* A ROOM HAS A CEILING. CBZ.ceilAt (systems/solidground.js) only ever
     knew the lids over carved ground, so nothing stopped a body rising under
     a building's upper floor or roof: up on a bank counter (1.1 m), a jump
     (0.96 m apex) put a 1.8 m body's crown ~3.9 m up, through a ~3.6 m storey,
     and the camera looked out over the next floor. The floor above you is
     already a walk surface (CBZ.platforms: every storey's slab, every roof,
     deck, balcony, mezzanine); its underside is your ceiling. Only a surface
     overhead that your head is arriving at counts (a platform you were already
     through, or are standing on, is not one), and a stair ramp is left to its
     own geometry. */
  const PLAT_THICK = 0.24;
  function platCeilAt(x, z, feetY, headY) {
    const plats = CBZ.platforms;
    if (!plats || !plats.length) return Infinity;
    platFresh();
    const b = platBuckets.get(colKey(Math.floor(x / PLAT_CELL), Math.floor(z / PLAT_CELL)));
    const gn = platGiant.length;
    if (!b && !gn) return Infinity;
    let best = Infinity, floor = null;
    for (let pass = 0; pass < 2; pass++) {
      const cand = pass === 0 ? b : (gn ? platGiant : null);
      if (!cand) continue;
      for (let i = 0; i < cand.length; i++) {
        const p = cand[i];
        if (p.ramp || p.surf || p.noCeil) continue;
        if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
        if (p.obb) {
          const o = p.obb, rx = x - o.cx, rz = z - o.cz;
          const a = rx * o.ux + rz * o.uz, c = rx * o.uz - rz * o.ux;
          if (a < -o.hl || a > o.hl || c < -o.hw || c > o.hw) continue;
        }
        const bot = p.top - (p.thick != null ? p.thick : PLAT_THICK);
        if (bot < headY - 0.5) continue;                 // already through it: not this body's ceiling
        // a surface lower than a standing body over the floor you are on is a
        // ledge you are beside, not a ceiling to be pressed down under
        if (floor === null) floor = groundAt(x, z, feetY);
        if (bot < floor + 1.55) continue;
        if (bot < best) best = bot;
      }
    }
    return best;
  }
  // the ceiling over (x,z) for a thing spanning feetY..headY (Infinity: open sky)
  CBZ.ceilingOver = function (x, z, feetY, headY) {
    const a = CBZ.ceilAt ? CBZ.ceilAt(x, z, feetY) : Infinity;
    const b = platCeilAt(x, z, feetY, headY);
    return a < b ? a : b;
  };
  /* THE DRAWN CROWN, not the 1.7 m collision body: the head you can see is
     what must stay under a ceiling (a 1.7 m stop left the top of a 1.82 m
     head and hair in the slab). */
  function playerScale() { return CBZ.game.mode === "city" && playerChar.stature || 1; }
  function standCrown() {
    const ch = CBZ.playerChar, m = ch && ch.group && ch.group.userData && ch.group.userData.characterMetric;
    const h = m && m.height > 0.5 ? m.height : 1.82;
    return Math.max(h, BODY_H * playerScale());
  }
  let _cdStamp = -1, _cdX = NaN, _cdY = NaN, _cdZ = NaN, _cdProne = false, _cdMount = null, _cdCLen = -1, _cdPLen = -1, _cdAge = 0, _cdDuck = false, _cdCrouch = false, _cdForceProne = false;
  let _pgX = NaN, _pgY = NaN, _pgZ = NaN, _pgCrouch = false, _pgProne = false, _pgMount = null;
  let _pgColN = -1, _pgPlatN = -1, _pgStamp = -1, _pgCarGen = -1, _pgAge = 99;
  function ceilDuck() {
    const px = player.pos.x, py = player.pos.y, pz = player.pos.z;
    const pr = !!player.prone, mt = player._mountedAnimal || null;
    const cLen = CBZ.colliders ? CBZ.colliders.length : 0;
    const pLen = CBZ.platforms ? CBZ.platforms.length : 0;
    const stamp = CBZ._matrixOwnStamp;
    if (px === _cdX && py === _cdY && pz === _cdZ && pr === _cdProne && mt === _cdMount &&
        cLen === _cdCLen && pLen === _cdPLen &&
        ((stamp != null && stamp === _cdStamp) || _cdAge < 10)) {
      if (stamp != null && stamp !== _cdStamp) { _cdStamp = stamp; _cdAge++; }
      player._ceilDuck = _cdDuck;
      if (_cdDuck) {
        if (_cdCrouch) player.crouch = true;
        if (_cdForceProne) player.prone = true;
      }
      return;
    }
    _cdStamp = stamp != null ? stamp : -1;
    _cdX = px; _cdY = py; _cdZ = pz; _cdProne = pr; _cdMount = mt;
    _cdCLen = cLen; _cdPLen = pLen; _cdAge = 0;
    _cdDuck = false; _cdCrouch = false; _cdForceProne = false;
    player._ceilDuck = false;
    if (!player.prone && !player._mountedAnimal) {
      const crown = standCrown();
      const room = CBZ.ceilingOver(px, pz, py, py + crown) - py;
      if (room < crown + 0.02) {
        _cdDuck = true; _cdCrouch = true;
        player._ceilDuck = true;
        player.crouch = true;
        if (room < crown * CROUCH_BODY_H / BODY_H + 0.02) { _cdForceProne = true; player.prone = true; }
      }
    }
  }
  function playerCrown() {
    const h = standCrown();
    if (player.prone) return PRONE_BODY_H * playerScale();
    if (player.crouch) return h * CROUCH_BODY_H / BODY_H;
    return h;
  }
  function clampCeiling(p, headroom) {
    if (p === player && !headroom) headroom = playerCrown();
    const hh = headroom || bodyHeight();
    let c = CBZ.ceilAt ? CBZ.ceilAt(p.pos.x, p.pos.z, p.pos.y) : Infinity;
    const pc = platCeilAt(p.pos.x, p.pos.z, p.pos.y, p.pos.y + hh);
    if (pc < c) c = pc;
    if (!(c < Infinity)) return false;
    // standing on something: never press the feet down into it (the duck,
    // above, is what fits a body under a low ceiling)
    if (c - hh < p.pos.y && !(p.vy > 0)) return false;
    const head = p.pos.y + (headroom || bodyHeight());
    if (head <= c) return false;
    p.pos.y = c - (headroom || bodyHeight());
    if (p.vy > 0) p.vy = 0;
    return true;
  }

  function groundAt(x, z, fromY, ignoreParent = null) {
    /* fromY is passed through so the ground can answer with the surface you are
       actually near, not just the topmost one: over an intact lid the street,
       inside the room below it the room floor. With no carvings in the world
       this is byte-identical — solidground.js's fast path ignores it. */
    const floor = CBZ.floorAt ? CBZ.floorAt(x, z, fromY) : 0;
    // (no fromY: reach is measured from the floor, as it always was)
    const built = builtOver(x, z, fromY != null ? fromY : floor, -Infinity, ignoreParent);
    if (built >= floor) return built;
    /* OVER THE SEA THE FLOOR IS A PHANTOM: floorAt answers a flat 0 out to
       the horizon, and the sea itself is the swim controller's. So a deck
       that floats on the water (a marina pontoon 6 cm below 0, dipping 16 cm
       on the swell) or a ramp running down under it is the real surface
       there, not the phantom above it: you stood 0-16 cm over the pontoon,
       fell off its ride as it dipped, and walked level over a slipway. */
    if (built > -Infinity && seaFloor(x, z)) return built;
    return floor;
  }
  function seaFloor(x, z) {
    const W = CBZ.waterField;
    return !!(W && W.coastAt && W.coastAt(x, z) < 0);
  }
  /* THE BUILT SURFACE, ASKED ALONE. groundAt is the bare floor with every
     walk surface somebody built laid over it (CBZ.platforms + moving decks).
     A swimmer has to ask for the built part on its own: out at sea the bare
     floor is a flat phantom at y=0, and a marina pontoon riding 6 cm under it
     is invisible to groundAt, so nothing could find a dock to climb onto or a
     deck overhead. -Infinity where nothing was built within STEP_UP of fromY
     (fromY omitted: seen from the sky). */
  CBZ.builtTopAt = function (x, z, fromY) {
    return builtOver(x, z, fromY == null ? Infinity : fromY, -Infinity);
  };
  function builtOver(x, z, fromY, best, ignoreParent) {
    const plats = CBZ.platforms;
    if (plats.length) {
      const reach = (fromY != null ? fromY : best) + STEP_UP;
      // (the square's floors by their numbers, boundsOf above; then the few giants. A list of both was made for every question)
      platFresh();
      const near = platBuckets.get(colKey(Math.floor(x / PLAT_CELL), Math.floor(z / PLAT_CELL))) || EMPTY_PLATS, n0 = near.length, B = n0 ? boundsOf(near) : null;
      for (let i = 0, q = 0, n = n0 + platGiant.length; i < n; i++, q += 4) {
        if (i < n0 && (B[q] > x || B[q + 1] < x || B[q + 2] > z || B[q + 3] < z)) continue;
        const p = i < n0 ? near[i] : platGiant[i - n0];
        if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
        // a DIAGONAL flight (systems/stairs.js) carries an oriented footprint:
        // its AABB is only the broadphase, the stair is the rectangle inside it
        if (p.obb) {
          const o = p.obb, rx = x - o.cx, rz = z - o.cz;
          const a = rx * o.ux + rz * o.uz, c = rx * o.uz - rz * o.ux;
          if (a < -o.hl || a > o.hl || c < -o.hw || c > o.hw) continue;
        }
        // stairs are stored as a sloped ramp so you glide up smoothly instead
        // of hopping tread to tread; flat floors/roofs just use their top.
        let top = p.top;
        // a drawn surface (meshCollider.surface): the triangle under you
        if (p.surf) {
          top = CBZ.meshCollider.surfTop(p.surf, x, z);
          if (top <= reach && top > best) best = top;
          continue;
        }
        // B3: ramp gained an optional x-axis sibling (core/interfaces.js #4 —
        // additive to the DATA SHAPE only, not CBZ.collide's frozen signature).
        // r.axis === "x" interpolates along x0/x1 instead of z0/z1; every
        // existing ramp record (no axis field, city/buildings.js's stairs
        // included) takes the untouched z-branch below, byte-identical math.
        if (p.ramp) {
          const r = p.ramp;
          let t = r.dir ? ((x - r.ox) * r.dx + (z - r.oz) * r.dz) / r.len
            : (r.axis === "x") ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0);
          if (t < 0) t = 0; else if (t > 1) t = 1;
          top = r.steps ? CBZ.rampTop(r, t) : r.y0 + t * (r.y1 - r.y0);
        }
        if (top <= reach && top > best) best = top;
      }
    }
    // MOVING DECKS (systems/platforms_moving.js): a walk surface on a parent
    // that moves cannot live in the world-space CBZ.platforms array — its AABB
    // would be stale the moment the parent turns. The rig keeps its decks in the
    // parent's LOCAL frame and transforms the query point in. Feature-detected +
    // flagged: absent or off, this is byte-identical to before.
    if (CBZ.mpGroundAt) { const t = CBZ.mpGroundAt(x, z, fromY, best, ignoreParent); if (t > best) best = t; }
    return best;
  }
  CBZ.groundAt = groundAt;

  // Stance-aware collision height: prone squeezes under height-gated walls
  // (window sills, half-walls), slide/stance-crouch duck the head band. Escape
  // and flags-off recompute to exactly BODY_H every frame — nothing to restore,
  // the height IS a pure function of the current stance.
  function playerBodyH() {
    if (player.prone) return PRONE_BODY_H * playerScale();
    if (player.crouch && CBZ.game.mode !== "escape") return CROUCH_BODY_H * playerScale();
    return BODY_H * playerScale();
  }
  /* ---- REAL STEP-UP ONTO SOLID STEPS --------------------------------------
     The resolver used to hand collide() feet at pos.y + 0.25, and nothing
     ever stood you ON a collider: only CBZ.platforms are ground. So any
     solid thing between 0.25 m and 0.45 m tall — a built step, a stage riser,
     a loading-dock lip, a sill remnant, a kerb box — was a wall a man could
     not step onto, although STEP_UP (0.45) says he can climb exactly that.
     Two halves of one rule now:
       · collide() gets feet at pos.y + STEP_SOLID, so a banded box whose top
         is within a step of the feet no longer pushes you back, and
       · stepTopAt() makes that same box's top a surface you stand on, the
         moment your centre is over it.
     A box that is floating (its bottom above your ankles) is never a step,
     and a full-height collider (no y0) never is either: it is a wall.

     THE BOX YOU ARE STANDING ON IS GROUND (2026-10-13). This used to ask
     only for tops ABOVE the feet (y1 > feetY + 0.02). The frame after you
     stepped up, your feet were AT the top, so the box no longer counted, the
     floor 0.4 m down was "ground" again, the snap pulled you down to it, and
     the next frame stepped you back up: the owner's "walk up to a couch and
     the game starts glitching up and down". A box under you is support at
     any depth below the feet (walkGroundAt keeps the higher of it and the
     platforms, so a lower box can never pull you down).

     FURNITURE IS NOT A STAIR. A record marked noStep (every city/furniture.js
     solid, cars) is a blocker at shin height: collide() measures it from the
     real feet, and its top is ground only once the feet are already on it
     (ON_TOP_EPS), i.e. you jumped or vaulted onto the sofa. Walking into it
     just stops you.

     A RAIL IS NOT A FLOOR (2026-10-14). "Any depth below the feet" made the
     top of EVERY banded box a floor the moment a falling body's centre
     crossed its footprint. The owner, in President mode: "if I jump over the
     railing near the stairs, I'm standing on air instead of dropping down a
     floor". He came down beside the grand stair's balustrade: its collider
     (18 cm, 6 cm proud of the drawn rail so nobody steps off the open side)
     caught the body's centre, its top 1.0 m over the treads became ground,
     and he stood there in the air for good (before 10-13 the same top caught
     the fall for one frame and then let go, a stutter rather than a hang).
     Guard rails, balusters, parapet copings and sofa backs are all
     blockers that are too narrow to stand on; their tops are no longer a
     floor (STAND_MIN). A step, a kerb, a tread mass, a seat or a crate is
     wider than that and is still stood on. lab kit stair-drop reproduces it. */
  const AIR_TUCK_MAX = 0.34;     // knee-tuck clearance near jump apex/descent (clears 1.28 m pickup tailgates & hoods)
  const FOOT_PAD_AIR = 0.12;     // half-foot overhang forgiveness when landing on a wide-enough surface
  const FOOT_PAD_WALK = 0.12;    // matching shoe-edge support while standing/walking (no visual float, no slip-off)
  const WALK_SNAP_DOWN = 0.42;   // drops taller than knee height enter gravity instead of snapping down in 1 frame

  function stepTopAt(x, z, feetY, airTuck, footPad) {
    gridFresh();
    const b = colBuckets.get(colKey(Math.floor(x / COL_CELL), Math.floor(z / COL_CELL)));
    if (!b) return -Infinity;
    const cityOn = !CBZ.game || CBZ.game.mode === "city";
    const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    const air = airTuck > 0 ? airTuck : 0;
    const pad = footPad > 0 ? footPad : 0;
    const hi = feetY + Math.max(STEP_UP, air);
    const onTop = feetY + (air > 0 ? Math.max(ON_TOP_EPS, air) : ON_TOP_EPS);
    const base = feetY + 0.1;
    let best = -Infinity; const B = boundsOf(b);
    for (let i = 0, q = 0; i < b.length; i++, q += 4) {
      if (B[q] > x + pad || B[q + 1] < x - pad || B[q + 2] > z + pad || B[q + 3] < z - pad) continue;
      const c = b[i];
      if (c.y0 == null || c.y1 == null || c.y1 <= best || c.y1 > (c.noStep ? onTop : hi)) continue;
      if (!air && c.y0 > base) continue;
      if ((c._city && !cityOn) || (c._prison && !prisonOn)) continue;
      const bw = c.yaw ? c.hw * 2 : (c.maxX - c.minX);
      const bd = c.yaw ? c.hd * 2 : (c.maxZ - c.minZ);
      if (bw < STAND_MIN || bd < STAND_MIN) continue;   // a rail: blocker, never floor
      const p = pad > 0 ? Math.min(pad, Math.min(bw, bd) * 0.35) : 0;
      if (x < c.minX - p || x > c.maxX + p || z < c.minZ - p || z > c.maxZ + p) continue;
      if (c.yaw) {
        oriTrig(c);
        const rx = x - c.cx, rz = z - c.cz;
        const lx = rx * c._co - rz * c._si, lz = rx * c._si + rz * c._co;
        if (lx < -c.hw - p || lx > c.hw + p || lz < -c.hd - p || lz > c.hd + p) continue;
      }
      best = c.y1;
    }
    return best;
  }
  function hasHeadroomAt(x, z, surfaceY, r, bodyH) {
    const cl = CBZ.ceilingOver(x, z, surfaceY, surfaceY + bodyH);
    if (cl < surfaceY + bodyH) return false;
    gridFresh();
    const b = colBuckets.get(colKey(Math.floor(x / COL_CELL), Math.floor(z / COL_CELL)));
    if (!b) return true;
    const cityOn = !CBZ.game || CBZ.game.mode === "city";
    const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    const lo = surfaceY + 0.14, hi = surfaceY + bodyH;
    const rr = r * r, B = boundsOf(b);
    PQ[0] = x; PQ[1] = z; PQ[2] = r; PQ[3] = rr;
    for (let i = 0, q = 0; i < b.length; i++, q += 4) {
      if (B[q] > x + r || B[q + 1] < x - r || B[q + 2] > z + r || B[q + 3] < z - r) continue;
      const c = b[i];
      if ((c._city && !cityOn) || (c._prison && !prisonOn)) continue;
      if (c.y0 != null && (c.y1 <= lo || c.y0 >= hi)) continue;
      if (x < c.minX - r || x > c.maxX + r || z < c.minZ - r || z > c.maxZ + r) continue;
      if (pushOut(c)) return false;
    }
    return true;
  }
  // the one ground a WALKING body reads: platforms + terrain + solid steps + cars
  function walkGroundAt(x, z, fromY) {
    let best = groundAt(x, z, fromY);
    if (fromY == null) return best;
    const s = stepTopAt(x, z, fromY, 0, 0);
    if (s > best) best = s;
    const c = carGroundAt(x, z, fromY, 0, 0, null);
    if (c > best) best = c;
    return best;
  }
  CBZ.walkGroundAt = walkGroundAt;

  /* ---- WHAT A BODY THAT IS NOT WALKING COMES TO REST ON ------------------
     CBZ.surfaceTopAt(x, z, fromY, pad) -> the highest solid top at (x,z) at
     or below fromY + STEP_UP: terrain, every PLATFORM (building roofs,
     floors, decks, helipads), moving decks, and the top of any height-banded
     collider within `pad` of the point (a roof plant box, a parapet, a
     container stack). The landing gear of everything that flies reads this.

     WHY: the aircraft asked the wrong question. playeraircraft.js and the
     police gunship (aircraft.js) each found "the roof" by scanning
     CBZ.colliders for a banded box within half a metre of the craft. A
     building's ROOF is not a collider at all — it is a CBZ.platforms slab
     (buildings.js slabPiece, the same record the player stands on). The
     only colliders up there are the perimeter wall bands, so over the middle
     of any roof the scan found nothing, the landing surface fell to the
     terrain, and the helicopter settled through the slab to the street.
     One ground for a foot and a skid: groundAt is the platform query the
     player has always used; this adds the banded-box tops and nothing else. */
  const _surfCols = [];
  CBZ.surfaceTopAt = function (x, z, fromY, pad) {
    if (fromY == null || !(fromY === fromY)) fromY = 1e6;
    pad = pad || 0;
    let best = groundAt(x, z, fromY);
    const reach = fromY + STEP_UP;
    const cols = CBZ.queryCollidersNear(x, z, pad, _surfCols);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.y1 == null || c.y1 > reach || c.y1 <= best) continue;
      if (c._city && CBZ.game.mode !== "city" || c._prison && CBZ.prisonRoot && CBZ.prisonRoot.visible === false) continue;      // (another world's box, in the same numbers)
      if (x < c.minX - pad || x > c.maxX + pad || z < c.minZ - pad || z > c.maxZ + pad) continue;
      if (c.yaw) {
        oriTrig(c);
        const rx = x - c.cx, rz = z - c.cz;
        const lx = rx * c._co - rz * c._si, lz = rx * c._si + rz * c._co;
        if (lx < -c.hw - pad || lx > c.hw + pad || lz < -c.hd - pad || lz > c.hd + pad) continue;
      }
      best = c.y1;
    }
    _surfCols.length = 0;
    return best;
  };
  function resolveCollisions(airTuck) {
    const tuck = airTuck > 0 ? airTuck : 0;
    collide(player.pos, player.radius, player.pos.y + STEP_SOLID, player.pos.y + playerBodyH(), tuck);
  }

  // ---- FEEL: local wall-clock player motion (slow-mo-under-load fix) --------
  // loop.js clamps the WORLD dt to ~0.05s so the 27ms sim can't spiral on the
  // weak Mac. But at 200ms/frame that clamp also throttles the LOCAL PLAYER to
  // ~25% wall-clock speed — the "wading through molasses" feel. Per the cross-
  // agent contract, loop.js exposes CBZ.feelDt = the REAL frame delta clamped to
  // FEEL_MAX (~0.1s), gated by CBZ.feelMotion. We read it ONLY for the player's
  // own integration so the avatar covers correct ground per frame; the heavy
  // world stays on the small clamped dt. MP-safe: every client runs this for its
  // OWN avatar identically; we sync POSITIONS not timesteps.
  //
  // ADVERSARIAL: a bigger feel-dt = a bigger position step. Max on-foot speed is
  // walkSpeed*sprintMul (~7*1.7=11.9 m/s); at fdt=0.1 that's a 1.19m step, but the
  // player radius (0.38) only resolves overlaps up to radius+half-wall (~0.58m) —
  // a single big step could TUNNEL a 0.4m-thick wall or overshoot a thin floor's
  // landing test. Fix (the canonical character-controller answer): SUB-STEP the
  // player's OWN movement+collision when the step is large. We split fdt into N
  // equal slices sized so no slice can move farther than a safe fraction of the
  // radius, capped at FEEL_SUBSTEP_MAX so a pathological frame can't multiply the
  // tiny player integrator into a spiral. Collision is resolved EVERY slice, so a
  // wall is caught mid-traverse exactly as it is at full FPS.
  // m — max horizontal move per collision slice. THE MARGIN IS THINNER THAN
  // THIS LINE USED TO CLAIM: it read "< player radius 0.55", but the shipped
  // radius is 0.38 (config.js TUNE.playerRadius), so the cushion is 0.35 vs
  // 0.38 — about 8%, not the ~36% the old number implied. Still sound (a step
  // shorter than the radius cannot clear the body's own footprint, so an
  // overlap always registers) but there is no room to raise this without
  // raising the radius with it.
  const FEEL_SAFE_STEP = Math.min(0.35, (player?.radius || 0.38) * (0.35 / 0.38));
  const FEEL_SUBSTEP_MAX = 5;       // hard cap on player slices/frame (player integ is ~µs; 5× is free vs the 27ms world sim).
                                    // Sized so even the raised loop FEEL_MAX (0.12s)
                                    // at max on-foot speed (11.9 m/s) slices to
                                    // ≤0.12*11.9/5 ≈ 0.29m per slice — still under
                                    // FEEL_SAFE_STEP, so the collider never tunnels.

  // Returns how many equal slices to split a feel-frame into so the player can't
  // out-run its own collision. Based on the worst-case horizontal step this frame
  // (desired move speed) AND the vertical fall step (fast tower falls), whichever
  // would travel farther, divided by the safe slice distance. Falls back to 1
  // (today's single integration) whenever feel-dt is absent or already small.
  function feelSubsteps(fdt, horizSpeed, vy) {
    const reach = Math.max(horizSpeed, Math.abs(vy)) * fdt;   // farthest this body could move this frame
    if (reach <= FEEL_SAFE_STEP) return 1;
    let n = Math.ceil(reach / FEEL_SAFE_STEP);
    if (n > FEEL_SUBSTEP_MAX) n = FEEL_SUBSTEP_MAX;
    return n;
  }

  // ---- STAIRS: seam-bridging ground support (anti-fall-through) -------------
  // OWNER ("stairs suck — you can fall through them down many floors"). The walk
  // surface on a building climb is CBZ.platforms ramp/landing records; groundAt()
  // returns the highest one whose XZ-AABB contains the EXACT query point. Even
  // with AGENT BUILD closing the geometry gaps, a fast player can land a substep
  // EXACTLY on a hairline seam between two ramp AABBs (or just outside one by a
  // sub-millimetre) — groundAt then reads only the terrain floor far below and the
  // grounded path mistakes that one-sample dropout for "walked off a roof rim",
  // handing you to gravity → you plummet through the whole stairwell.
  //
  // The canonical character-controller cure is a STEP-DOWN / anti-bump probe:
  // before believing a sudden large drop, re-sample support at the MIDPOINT of the
  // move you just swept and, if it still has valid in-reach support, snap there —
  // a geometry seam between two ramp AABBs is a hairline crack, so half a substep
  // back (≤ ~0.15m) is reliably still on solid ramp/landing, while the bad END
  // sample fell into the crack. We deliberately probe ONLY the midpoint, never the
  // pre-move start: a real ledge (roof rim / balcony) ALWAYS has solid support at
  // the start point you just left, so bridging from there would glue you to every
  // edge and you could never walk off — the midpoint (a fraction of a step back)
  // is narrow enough to bridge a seam yet far short of any real walkable ledge, so
  // stepping off a roof still drops you. Cost: this whole probe runs ONLY when the
  // direct sample shows a sudden below-step-down drop while grounded in CITY mode
  // with platforms present — flat ground / smooth ramps / every other mode pay
  // nothing and stay byte-identical. Returns the bridged support, else `direct`
  // (the real-ledge case → caller hands off to gravity exactly as before).
  function stairSupport(direct, px0, pz0, x1, z1, fromY) {
    // only the city building-stair climb has these ramp/landing platforms; this
    // never fires in escape/survival (no city platforms under the player there).
    if (CBZ.game.mode !== "city" || !CBZ.platforms || !CBZ.platforms.length) return direct;
    const sMid = groundAt((px0 + x1) * 0.5, (pz0 + z1) * 0.5, fromY);
    if (sMid > direct && sMid <= fromY + STEP_UP && sMid >= fromY - STEP_DOWN) return sMid;
    // tight snap-down probe at the END point too: if a floor sits within one
    // riser+margin below the feet (a nosing/seam), prefer it over the far drop.
    if (direct < fromY - SNAP_DOWN) {
      const sEnd = groundAt(x1, z1, fromY);
      if (sEnd > direct && sEnd >= fromY - SNAP_DOWN && sEnd <= fromY + STEP_UP) return sEnd;
    }
    return direct;
  }

  // ---- CITY fall damage -------------------------------------------------
  // Falling used to be free: you'd land and vy just zeroed. In CITY mode a hard
  // landing now HURTS, scaled to the speed you hit the ground at. A normal jump
  // (vy≈T.jumpVel on landing) and any short step-down are well under the safe
  // threshold and do nothing; ~2 storeys takes a real chunk; a rooftop or tower
  // fall is LETHAL — and a lethal fall reads as a gory splat (death.js dials the
  // gore up for reason "fell"). The prison hands its landings to
  // CBZ.prisonFallLand (systems/capture.js); survival to the trauma ledger.
  //
  // We track the player's PEAK downward speed in the air (impact speed at the
  // floor underestimates it if a collision clipped vy on the way down) and arm
  // the landing once we're moving down fast enough to matter.
  const FALL_SAFE = 11.0;     // m/s — clears a full jump (lands ≈ jumpVel 8.2) + small drops
  const FALL_K = 0.95;        // quadratic scale on the excess speed → damage (a ~6-storey rooftop is lethal; a tower is gibbing-certain)
  function cityFallLand(impactSpeed) {
    // impactSpeed is a positive m/s. Use the worst of (this) and the tracked peak.
    let v = impactSpeed;
    if (player._fallPeak && player._fallPeak > v) v = player._fallPeak;
    player._fallPeak = 0;
    /* ---- THE LANDING IS ENGINE; THE DAMAGE IS THE CITY'S -------------------
       Everything below this block is gated to a mode (city charges for the
       fall, survival routes it to the trauma ledger, escape does neither).
       The BODY, though, lands the same way in all three — that is what makes
       it a body — so the pose is armed here, before the first gate, off the
       one number this function already holds. This is also the only place in
       the file that knows the impact speed of an ordinary fall.

       AND A ROLL IS WORTH SOMETHING. Converting a drop into a forward roll is
       not decoration: it is the technique's entire purpose, and a game that
       plays the animation and then charges full price for the landing has
       taught the player that parkour is cosmetic. The credit is deliberately
       a small FLAT subtraction off the impact rather than a fraction: at the
       height where landing starts to hurt it wipes out most of the sting,
       and at a tower fall 2.6 m/s is noise against 40 — so "a rooftop is
       lethal, a tower is gibbing-certain" survives intact and you cannot roll
       your way off a skyscraper. */
    const landed = armLanding(playerChar, v, player.speed, null);
    if (landed && landed.roll) {
      if (CBZ.sfx) CBZ.sfx("whoosh");
      v = Math.max(0, v - ROLL_CREDIT);
    }
    // SURVIVAL: no fall DAMAGE (the disasters fling you constantly — charging
    // for every landing would decide rounds by physics noise), but a long drop
    // is one of the three things the owner named as having to draw blood, and
    // the island's refuge mountain is a 26 m cone you can be shoved off. The
    // impact speed is already in hand, so hand it to the trauma ledger and let
    // systems/trauma.js decide whether that landing opened you up. It is the
    // same call grapple.js makes for a bot's landing, so player and bot bleed
    // off one rule. Everything below stays city-only, byte for byte.
    if (CBZ.islandModeOn(CBZ.game.mode)) {
      if (CBZ.trauma && CBZ.surv && !player.dead) CBZ.trauma.slam(CBZ.surv.playerActor, v, { dir: { x: 0, y: 1, z: 0 } });
      return;
    }
    // THE PRISON pays for a fall too (it used to charge nothing: a man walked
    // away from a twelve-metre tower). What a landing does to a body there —
    // the ankle, the legs, the count on the ground — is systems/capture.js's,
    // the one way the player is hurt in that mode; the height is the fact.
    if (CBZ.game.mode === "escape") {
      if (CBZ.prisonFallLand && v > FALL_SAFE) CBZ.prisonFallLand(v * v / (2 * (T.gravity || 22)), { speed: v, roll: !!(landed && landed.roll) });
      return;
    }
    if (CBZ.game.mode !== "city") return;
    if (player.dead || (CBZ.game.invuln || 0) > 0) return;
    if (v <= FALL_SAFE) return;                  // a hop / step-down / normal jump
    const excess = v - FALL_SAFE;
    // quadratic-ish in the excess speed: gentle near the threshold, brutal high up.
    // pre-DR (death.js halves it via CITY_DR), so a tower fall blows past max HP.
    let dmg = FALL_K * excess * excess + excess * 2.0;
    const hard = v > FALL_SAFE + 4;              // ~1.5 storeys+: a real crunch, not a stumble
    // juicy feedback: a speed-scaled shake + a bone-crunch on a hard landing
    if (CBZ.shake) CBZ.shake(Math.min(1.4, 0.25 + excess * 0.05));
    if (hard && CBZ.sfx) { CBZ.sfx("ko"); CBZ.sfx("hit"); }
    if (CBZ.doHitstop && excess > 8) CBZ.doHitstop(Math.min(0.14, 0.04 + excess * 0.006));
    if (CBZ.cityHurtPlayer) {
      // hand the impact speed to death.js so the splat FX scales to the fall,
      // and the body's real velocity so the corpse goes down along it.
      player._fellSpeed = v;
      player._fellVel = { x: player._impVx || 0, y: -v, z: player._impVz || 0 };
      // "fell" reason so death.js's WASTED path can render the gory splat.
      CBZ.cityHurtPlayer(dmg, player.pos.x, player.pos.z, "fell", false, null, false);
      // a dead man does not finish a knee-bend or a parkour roll: the landing
      // pose armed above is the living body's, the ragdoll owns this one
      if (player.dead && playerChar) playerChar.landPose = null;
      // ..and one who lives does not stand there as if nothing had been: he goes
      // down on it, and walks on a bad leg for a while
      if (!player.dead && playerChar && excess > 4) {
        const lh = playerChar.legHurt, sev = Math.min(0.9, 0.3 + excess * 0.035);
        if (!(lh && lh.sev >= sev && !lh._nd)) playerChar.legHurt = { side: Math.random() < 0.5 ? -1 : 1, sev: sev, t: 20 + excess * 3 };
        const A = CBZ.city && CBZ.city.playerActor, yw = playerChar.group.rotation.y;
        if (excess > 7 && A && CBZ.body && CBZ.body.knockdown) { playerChar.landPose = null; CBZ.body.knockdown(A, { dir: { x: Math.sin(yw), z: Math.cos(yw) }, force: 2, t: Math.min(2.6, 0.8 + excess * 0.1), forceDown: true }); }
      }
    }
  }
  CBZ.cityFallLand = cityFallLand;

  // THEIRS: trauma.js slam brings it here from both places a thrown body lands
  // (ragdoll.js, grapple.js). Nobody called it: a man thrown off an eleven-metre
  // roof sat up and walked. Ten metres kill; from less he keeps a bad leg.
  CBZ.cityPedFallImpact = function (ped, impactSpeed) {
    if (CBZ.game.mode !== "city" || !ped || ped.dead) return;
    if (impactSpeed <= FALL_SAFE + 3) return;    // peds shrug off small drops
    const excess = impactSpeed - FALL_SAFE;
    if (ped.hp != null) ped.hp -= FALL_K * excess * excess;
    if ((impactSpeed > 20 || ped.hp <= 0) && CBZ.cityKillPed) {
      CBZ.cityKillPed(ped, { fromX: ped.pos.x, fromZ: ped.pos.z, speed: impactSpeed, byPlayer: ped._pHitT != null && CBZ.now - ped._pHitT < 6000 }, "fell");
      return;
    }
    if (CBZ.cityBrain && CBZ.cityBrain.gather) CBZ.cityBrain.gather(ped.pos.x, ped.pos.z, ped, { y: ped.pos.y || 0, quiet: excess < 5 });
    const ch = ped.char, sev = Math.min(0.95, 0.35 + excess * 0.07);
    if (ch && !(ch.legHurt && ch.legHurt.sev >= sev)) ch.legHurt = { side: ped.pos.x * 7.3 % 2 < 1 ? 1 : -1, sev: sev, t: 90 };
  };

  // ============================================================
  //  STANCE MACHINE — COD-style SLIDE + double-crouch PRONE
  //  (PLAYER_SLIDE / PLAYER_PRONE, config.js — both default ON)
  // ============================================================
  // City + survival grow a real console stance vocabulary; jail (escape)
  // keeps its hold-Ctrl/C sneak untouched. Crouch here is a PRESS-toggled
  // latch (not a hold): tap = crouch, tap again = stand, double-tap = PRONE,
  // tap while sprinting = SLIDE. Presses arrive two ways into one queue:
  // desktop keydown edges of Ctrl/C (detected below from CBZ.keys), and the
  // touch layer's L3 stick-press via CBZ.playerCrouchPress() — touch can't
  // hold a key across a double-tap (its latch would collapse two taps into
  // one edge), so the machine consumes press EVENTS, not key levels.
  //
  // The machine only ever runs on-foot in city/survival (driving, door arcs,
  // aircraft, swimming, knockdowns and death all reset it), and with both
  // flags off it is never stepped — desktop behaviour is byte-identical.
  const SLIDE_DUR = 0.8;         // s the slide carries
  const SLIDE_BOOST = 1.12;      // entry speed = carried sprint speed × this
  const SLIDE_END = 1.4;         // m/s remaining when it runs out (≈ crouch walk)
  const SLIDE_CD = 1.0;          // s after a slide before the next can start
  const SLIDE_STEER = 1.5;       // rad/s max heading change mid-slide (heavy damp)
  const SLIDE_GRACE = 0.45;      // s of "was just sprinting" that still slides —
                                 // the touch thumb must LIFT the stick to tap L3,
                                 // which drops sprint a beat before the press lands
  const PRONE_WINDOW = 0.4;      // s after entering crouch in which a 2nd press = prone
  const PRONE_SPEED = 0.35;      // × walkSpeed crawl (0.7 m/s)
  /* THE GAIT LADDER (Gang City). The city used to have two speeds: the
     2 m/s walk that every WASD press and every non-rim stick push produced,
     and a 6.4 m/s sprint that only Shift / a rammed stick reached, that
     drained the tank in ~8 s and was switched OFF outright whenever hunger
     sat under 30 (systems/hunger.js zeroes stamina) or the bag was carried.
     So the default way to cross the city was a 2 m/s stroll ("walking super
     slow instead of being able to run"). Now a full push RUNS (TUNE.runSpeed,
     no stamina), Shift / the stick rim SPRINTS (walkSpeed x CITY.sprintMul,
     stamina-limited), and a gentle stick push still WALKS. Running out of
     wind or being hungry drops a sprint to the run, never to a walk.
     THE DISASTER ISLAND rides the same ladder on its own numbers (owner:
     "the player feels slow": every WASD press there was the jail's 2 m/s
     stroll and the 6.4 sprint was the only way to cover ground, until
     stamina or hunger took it away). A gentle stick walks (SURV.walkSpeed
     1.7), a full push JOGS (SURV.runSpeed 4.0, no stamina), Shift sprints
     (SURV.sprintSpeed 6.8, stamina-limited). The jail keeps walk-by-default. */
  const RUN_STICK = 0.55;        // touch stick deflection at/above which you run
  function gaitMode() {
    const m = CBZ.game && CBZ.game.mode;
    return m === "city" ? "city" : m === "survival" ? "survival" : "";
  }
  // the full-sprint speed in m/s before wounds (predator.js reads it as the quarry speed)
  function footSpeed() {
    return gaitMode() === "city" && !player._mountedAnimal && CBZ.careerBuild ? CBZ.careerBuild.stats().speed : 1;
  }
  function baseSprintSpeed() {
    const gm = gaitMode(), SV = CBZ.SURV;
    if (gm === "survival" && SV && SV.sprintSpeed > 0) return SV.sprintSpeed;
    const S = gm === "city" ? CBZ.CITY : SV;
    return T.walkSpeed * ((S && S.sprintMul) || (SV && SV.sprintMul) || 1.7);
  }
  function sprintSpeedNow() { return baseSprintSpeed() * footSpeed(); }
  CBZ.playerSprintSpeed = sprintSpeedNow;
  // the speed a held direction produces without Shift
  function cruiseSpeed() {
    const gm = gaitMode();
    if (!gm) return T.walkSpeed;
    const SV = CBZ.SURV;
    const walk = gm === "survival" && SV && SV.walkSpeed > 0 ? SV.walkSpeed : T.walkSpeed;
    const ax = CBZ.touchStickAxis && CBZ.touchStickAxis();
    if (ax && Math.hypot(ax.x, ax.y) < RUN_STICK) return walk;
    const run = gm === "survival" ? (SV && SV.runSpeed) : T.runSpeed;
    return run || walk;
  }
  const CROUCH_BODY_H = 1.2;     // stance-crouch/slide collision height (standing BODY_H 1.7)
  const PRONE_BODY_H = 0.5;      // prone collision height — crawl under height-gated walls
  const PRONE_SINK = 0.62;       // rig group drop so the hip-hinged plank lies ON the ground
  const PRONE_LMG_STEADY = 0.45; // recoil × while prone with the LMG (the bipod-class bonus)
  const st = {
    mode: "stand",               // "stand" | "crouch" | "prone"
    slideT: -1,                  // ≥0 = sliding (seconds elapsed)
    slideV0: 0, dirX: 0, dirZ: -1,
    cd: 0,                       // slide cooldown remaining
    clock: 0,                    // machine's own accumulated time
    crouchT: -9,                 // when crouch was ENTERED (opens the prone window)
    pressT: -9,                  // last unconsumed crouch-press (0.3s shelf life)
    prevSneak: false,            // desktop keydown edge detector
    lastSprintT: -9, lastSprintV: 0,   // sprint memory for the slide grace
    lastMoveX: 0, lastMoveZ: 0,  // last normalized move dir (slide heading fallback)
    spaceLatch: false,           // swallows the jump that stood us up from prone
  };
  function stanceReset() {
    st.mode = "stand"; st.slideT = -1; st.pressT = -9; st.crouchT = -9; st.spaceLatch = false;
    player.prone = false;
    if (playerChar) { playerChar.slidePose = false; playerChar.pronePose = false; }
  }
  // Crouch INPUT edge from the touch layer (the L3 stick-press). Queued, not
  // acted on: the machine consumes it inside updatePlayer with full frame
  // context (sprint state, ground, mode) so touch and keyboard share one brain.
  CBZ.playerCrouchPress = function () { st.pressT = st.clock; };
  // PRONE LMG STEADY — feature-detected by fpsmode.js at its recoil kick site.
  // Scoped to the LMG class (weapon-data key "lmg"): prone braces the belt-fed
  // gun bipod-style; other weapons keep their normal kick (fpsmode's crouch
  // bipod already rewards the deliberate ADS-and-still setup, and it still
  // outranks this while engaged). Returns a multiplier on the whole kick.
  CBZ.playerProneSteady = function (w) {
    if (!player.prone) return 1;
    return (w && w.key === "lmg") ? PRONE_LMG_STEADY : 1;
  };
  // One stance step per frame. Returns true while a slide owns the run vector.
  function updateStance(dt, c) {
    st.clock += dt;
    if (st.cd > 0) st.cd = Math.max(0, st.cd - dt);
    if (player._swim || player._aircraft) { stanceReset(); return false; }
    if (c.overlay || c.stunned) {           // map/stun: drop presses, kill a live slide
      st.pressT = -9;
      if (st.slideT >= 0) { st.slideT = -1; st.cd = SLIDE_CD; }
      return false;
    }
    // desktop crouch-key rising edge → the same press queue touch feeds
    if (c.sneakHeld && !st.prevSneak) st.pressT = st.clock;
    st.prevSneak = c.sneakHeld;

    // sprint input breaks a crouch back to standing (console grammar: ram the
    // stick / hold shift+direction and you pop up and go). Prone is deliberate
    // ground game — it needs an explicit crouch press or jump to leave.
    if (st.mode === "crouch" && st.slideT < 0 && keys["shift"] && c.len > 0 && c.staminaReady) st.mode = "stand";

    const press = st.pressT >= 0 && (st.clock - st.pressT) < 0.3;
    if (press) {
      st.pressT = -9;                        // consumed (airborne presses just drop)
      if (player.grounded && st.slideT < 0) {
        const slideOK = CBZ.CONFIG.PLAYER_SLIDE !== false && st.cd <= 0 && st.mode !== "prone" &&
          (player.sprint || (st.clock - st.lastSprintT) < SLIDE_GRACE);
        if (slideOK) {
          // SLIDE: carry the sprint you brought in, slightly hotter, along the
          // direction you're pushing (else the one you were moving on, else facing).
          st.slideT = 0;
          // floor = the wound-scaled sprint speed, for the same-frame desktop
          // press where the memory hasn't sampled yet — a limping player must
          // slide at a limping burst, not the healthy 6.4.
          st.slideV0 = Math.max(st.lastSprintV, sprintSpeedNow() * (c.wound || 1)) * SLIDE_BOOST;
          if (c.len > 0) { st.dirX = c.mx / c.len; st.dirZ = c.mz / c.len; }
          else if (st.lastMoveX || st.lastMoveZ) { st.dirX = st.lastMoveX; st.dirZ = st.lastMoveZ; }
          else { st.dirX = -Math.sin(CBZ.cam.yaw); st.dirZ = -Math.cos(CBZ.cam.yaw); }
          st.mode = "stand";                 // exit stance resolves at slide end
          if (CBZ.sfx) CBZ.sfx("whoosh");
        } else if (st.mode === "prone") { st.mode = "crouch"; st.crouchT = -9; }  // window closed: next press stands
        else if (st.mode === "crouch") {
          if (CBZ.CONFIG.PLAYER_PRONE !== false && (st.clock - st.crouchT) < PRONE_WINDOW) st.mode = "prone";
          else st.mode = "stand";
        } else if (CBZ.CONFIG.PLAYER_PRONE !== false || CBZ.CONFIG.PLAYER_SLIDE !== false) {
          st.mode = "crouch"; st.crouchT = st.clock;   // crouch is the shared substrate stance
        }
      }
    }

    if (st.slideT >= 0) {
      st.slideT += dt;
      if (st.slideT >= SLIDE_DUR || !player.grounded || player._swim) {
        st.cd = SLIDE_CD; st.slideT = -1;
        // hold sprint+direction through the end → pop straight back up running;
        // otherwise settle into crouch (whose fresh window lets slide→tap = prone).
        if (player.grounded && keys["shift"] && c.len > 0 && c.staminaReady) st.mode = "stand";
        else if (player.grounded) { st.mode = "crouch"; st.crouchT = st.clock; }
        else st.mode = "stand";              // slid off a ledge — fall standing
      } else if (c.len > 0) {
        // steering is heavily damped: ease the locked heading toward the stick,
        // capped at SLIDE_STEER rad/s — a drift, never a pivot.
        const cur = Math.atan2(st.dirX, st.dirZ);
        const want = Math.atan2(c.mx / c.len, c.mz / c.len);
        let d = want - cur;
        if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
        const m = SLIDE_STEER * dt;
        if (d > m) d = m; else if (d < -m) d = -m;
        const a = cur + d;
        st.dirX = Math.sin(a); st.dirZ = Math.cos(a);
      }
    }
    return st.slideT >= 0;
  }

  let _deadMe = null;            // your body while it lies in the shared collapse (bodyfall.js)
  function updatePlayer(dt) {
    // ---- driving: a city vehicle owns the player's transform this frame.
    //      The city vehicle controller (city/vehicles.js) moves player.pos and
    //      the (hidden) character rig, so we bail out of on-foot physics. ----
    if (player.driving) {
      if (player._rideCar || _carRide.car) clearCarRide(false);
      if (player._traversal || player._traverseSurface) cancelTraversal(player, playerChar, false);
      if (st.mode !== "stand" || st.slideT >= 0 || player.prone) stanceReset();
      return;
    }

    // A live aircraft boarding-door arc (city/aircraft_doors.js) guides the
    // player through the opening exactly like a vehicle controller — on-foot
    // input must not fight the guided walk for the ~1-2s beat. A live slide is
    // surrendered to the guided walk (a held crouch/prone stance survives it).
    if (player._doorArc) {
      if (player._rideCar || _carRide.car) clearCarRide(false);
      if (player._traversal || player._traverseSurface) cancelTraversal(player, playerChar, false);
      if (st.slideT >= 0) { st.slideT = -1; st.cd = SLIDE_CD; }
      return;
    }

    // ON A HORSE SOMEBODY ELSE MOVES (city/tack.js CBZ.cityRide.carry: a race): he is where the horse is.
    if (player._carried) {
      if (player._rideCar || _carRide.car) clearCarRide(false);
      if (player._traversal || player._traverseSurface) cancelTraversal(player, playerChar, false);
      if (st.mode !== "stand" || st.slideT >= 0 || player.prone) stanceReset();
      return;
    }

    // STANDING AT A GUN ON A CAR (city/cargun.js, player._atGun = that car): the
    // mount holds him where its grips are. Carrying him along as a man on a roof,
    // or pushing him out of the car's own box, would each move him a second time.
    if (player._atGun) {
      if (player._rideCar || _carRide.car) clearCarRide(false);
      if (player._traversal || player._traverseSurface) cancelTraversal(player, playerChar, false);
      if (st.mode !== "stand" || st.slideT >= 0 || player.prone) stanceReset();
      return;
    }

    // ON A LADDER (systems/climb.js): the climb owns the transform and the pose.
    if (CBZ.climb && CBZ.climb.playerStep(dt)) {
      if (player._rideCar || _carRide.car) clearCarRide(false);
      if (player._traversal || player._traverseSurface) cancelTraversal(player, playerChar, false);
      if (st.mode !== "stand" || st.slideT >= 0 || player.prone) stanceReset();
      return;
    }

    // A strapped-in snowboard owns the player transform just like a vehicle.
    // The controller is installed by city/snowboard.js after this module.
    if (CBZ.citySnowboardStep && CBZ.citySnowboardStep(dt)) {
      if (player._rideCar || _carRide.car) clearCarRide(false);
      return;
    }

    // An aquatic animal is another physical vehicle, except its hull is a live
    // creature and its road is the water column. wildlife_tame.js integrates
    // the shared player/animal root through waterField; on-foot gravity and the
    // ocean's phantom y=0 floor must not move that root a second time.
    if (CBZ.cityAquaticMountStep && CBZ.cityAquaticMountStep(dt)) {
      if (player._rideCar || _carRide.car) clearCarRide(false);
      if (st.mode !== "stand" || st.slideT >= 0 || player.prone) stanceReset();
      return;
    }

    /* YOUR BODY, WITH NOBODY HOLDING IT UP. Thrown (alive or dead) you are in
       the one body solver like anybody else (city/ragdoll.js, order 25): it
       poses the rig and carries player.pos along; the controller waits. Alive,
       it lays you down where you stop and the knockdown clock gets you up. */
    if (player._ragOn) {
      if (player._traversal || player._traverseSurface) cancelTraversal(player, playerChar, false);
      if (player._rideCar || _carRide.car) clearCarRide(false);
      playerChar.airPose = null; playerChar.landPose = null; player._airT = 0;
      player.speed = 0; player.vy = 0; player.crouch = false; player.grounded = true; stanceReset();
      return;
    }

    // ---- physical reactions: thrown / knocked down by a disaster, throw,
    //      push or blast. Reads the shared body state (grapple.js / body). ----
    const ph = player._phys;
    if (ph && !player.dead && (ph.air || ph.down > 0) && CBZ.cityJump) CBZ.cityJump.shoved(ph.air ? ph : null);
    if (ph && !player.dead) {
      if (ph.fl > 0) ph.fl = Math.max(0, ph.fl - dt);
      if (ph.air) {
        if (player._traversal || player._traverseSurface) cancelTraversal(player, playerChar, false);
        if (!ph.cheap && CBZ.playerThrow && CBZ.playerThrow(ph)) return;
        ph.cheap = true;                                     // (a page without the solver: the plain arc below)
        ph.vy -= T.gravity * dt;
        player.pos.x += ph.vx * dt; player.pos.z += ph.vz * dt; player.pos.y += ph.vy * dt;
        const fl = walkGroundAt(player.pos.x, player.pos.z, player.pos.y);
        if (player.pos.y <= fl && ph.vy <= 0) { player.pos.y = fl; ph.air = false; ph.cheap = false; ph.vx = ph.vz = 0; ph.vy = 0; ph.down = Math.max(ph.down, 1.3); if (CBZ.shake) CBZ.shake(0.5); }
        resolveCollisions();
        playerChar.group.position.copy(player.pos);
        player.speed = 0; player.crouch = false; stanceReset();
        animChar(playerChar, 0, dt);
        return;
      }
      if (ph.down > 0) {
        if (player._traversal || player._traverseSurface) cancelTraversal(player, playerChar, false);
        // KNOCKED OFF YOUR FEET, you go down like anybody: the legs first, along
        // the blow (bodyfall.js). (Your rig tipped over on its heels like a plank.)
        if (!(ph._downEl > 0) && ph.down > 0.25 && !(playerChar.fall && playerChar.fall.on) && CBZ.bodyFall && CBZ.bodyFall.floorOnly) {
          CBZ.bodyFall.floorOnly(playerChar, { dirX: Math.sin(ph.ddir || 0), dirZ: Math.cos(ph.ddir || 0), ko: false });
        }
        ph._downEl = (ph._downEl || 0) + dt;
        const pushUp = !!(keys[" "] || keys["w"] || keys["a"] || keys["s"] || keys["d"]);
        const downRate = (pushUp && ph._downEl > 0.35) ? 2.4 : 1.0;
        ph.down -= dt * downRate;
        if (pushUp && ph._downEl > 0.45 && CBZ.vitals && CBZ.vitals.nudgeUp) CBZ.vitals.nudgeUp(player, dt * 1.4);
        player.speed = 0; player.crouch = false; stanceReset();
        player.vy -= T.gravity * dt; player.pos.y += player.vy * dt; clampCeiling(player);
        const fl = walkGroundAt(player.pos.x, player.pos.z, player.pos.y);
        if (player.pos.y <= fl) { player.pos.y = fl; player.vy = 0; }
        if (Math.abs(ph.kx) > 0.02 || Math.abs(ph.kz) > 0.02) { player.pos.x += ph.kx * dt; player.pos.z += ph.kz * dt; const d = Math.pow(0.0009, dt); ph.kx *= d; ph.kz *= d; }
        resolveCollisions();
        const rigFall = !!(playerChar.fall && playerChar.fall.on);
        if (rigFall) {
          playerChar.group.position.copy(player.pos);
          if (playerChar.group.rotation.x) playerChar.group.rotation.x = CBZ.damp(playerChar.group.rotation.x, 0, 10, dt);
          if (playerChar.group.rotation.z) playerChar.group.rotation.z = CBZ.damp(playerChar.group.rotation.z, 0, 10, dt);
        } else {
          playerChar.group.rotation.x = CBZ.damp(playerChar.group.rotation.x, -Math.PI / 2, 10, dt); // on your back
          if (playerChar.group.rotation.z) playerChar.group.rotation.z = CBZ.damp(playerChar.group.rotation.z, 0, 10, dt);
          const flat = Math.min(1, Math.abs(playerChar.group.rotation.x) / (Math.PI / 2));
          playerChar.group.position.set(player.pos.x, player.pos.y + 0.12 * flat, player.pos.z);
        }
        if (ph.down <= 0) {
          ph.down = 0; ph._downEl = 0;
          player._kdGrace = Math.max(player._kdGrace || 0, 1.8);
          if (rigFall && !playerChar.fall.dead && CBZ.meleePoses && CBZ.meleePoses.getUp) CBZ.meleePoses.getUp(playerChar);
        }
        animChar(playerChar, 0, dt);
        return;
      }
      ph._downEl = 0;
    }

    /* DEAD, IN ANY MODE BUT THE PRISON (systems/capture.js is its own): a throw
       goes to the one body solver, a fall to the one collapse. player._death =
       { vx, vy, vz (a speed = thrown), dir {x, z} (the blow), force, run {x, z}
       (the way you were going), fall (bodyfall's style / variant / rate /
       round), cause, wash (the water has him) }.
       It is the death everybody else has: on your own legs for as long as they
       last (bodyfall.js dies), or the keyed collapse where that is refused. */
    const D = player._death;
    if (!D && _deadMe) { if (CBZ.bodyFall) CBZ.bodyFall.clear(_deadMe); _deadMe = null; }
    if (D && CBZ.game.mode !== "escape") {
      if (player._traversal || player._traverseSurface) cancelTraversal(player, playerChar, false);
      player.speed = 0; player.vy = 0; player.crouch = false; player.prone = false; stanceReset();
      playerChar.airPose = null; playerChar.landPose = null; player._airT = 0;
      if (!D.begun) {
        D.begun = true;
        const thrown = !D.landed && Math.hypot(D.vx || 0, D.vy || 0, D.vz || 0) > 2;
        if (thrown) D.vy = Math.min(D.vy || 0, 5.5);
        const off = player.pos.y - walkGroundAt(player.pos.x, player.pos.z, player.pos.y) > 0.35;      // dead in the air: he comes down as a body
        if ((thrown || D.wash || off) && CBZ.playerThrow && CBZ.playerThrow(D)) return;
        const yw = playerChar.group.rotation.y, d = D.dir || (Math.hypot(D.vx || 0, D.vz || 0) > 0.3 ? { x: D.vx, z: D.vz } : { x: -Math.sin(yw), z: -Math.cos(yw) });
        const A = CBZ.verbs && CBZ.verbs.playerActor ? CBZ.verbs.playerActor() : null;
        if (A && CBZ.bodyFall) {
          A._deathSeed = null;                                 // (you die more than once: no two the same)
          playerChar.group.position.copy(player.pos);
          const f = Object.assign({ dirX: d.x, dirZ: d.z, force: D.force != null ? D.force : 2, vx: D.run ? D.run.x : 0, vz: D.run ? D.run.z : 0,
            dead: true, hold: true, cause: D.cause }, D.fall);
          if (CBZ.bodyFall.dies(A, f)) return;
          if (CBZ.bodyFall.start(A, f)) _deadMe = A;
        }
      }
      playerChar.group.scale.y += (1 - playerChar.group.scale.y) * (1 - Math.pow(0.001, dt));
      if (_deadMe) { CBZ.bodyFall.tick(_deadMe, dt); player.pos.copy(playerChar.group.position); }
      return;
    }

    if (player.dead || player.ko > 0) {
      if (player._traversal || player._traverseSurface) cancelTraversal(player, playerChar, false);
      // This branch owns the rig and returns, so the air/landing flags would
      // otherwise stay set at whatever value the frame before the knockdown
      // left them and fight the KO pose for the whole ragdoll.
      playerChar.airPose = null; playerChar.landPose = null; player._airT = 0;
      // cuffed: no hands to push off the floor with, so it takes longer to get up;
      // pressing Space or movement actively helps a conscious player recover
      const CPk = CBZ.cuffedPlayer;
      const pushUpKo = !!(keys[" "] || keys["w"] || keys["a"] || keys["s"] || keys["d"]);
      if (!player.dead) {
        player.ko = Math.max(0, (player.ko || 0) - dt * (CPk ? CPk.getUpMul(CPk.on()) : 1) * (pushUpKo ? 1.8 : 1));
        if (player.ko <= 0) player._kdGrace = Math.max(player._kdGrace || 0, 1.8);
      }
      player.speed = 0;
      player.crouch = false; stanceReset();
      player.vy -= T.gravity * dt;
      player.pos.y += player.vy * dt; clampCeiling(player, 0.6);
      // the old side roll lay its plank about the feet and needed the root
      // lifted 0.3; the rig's own fall drops the hips to the floor from a
      // root ON it (lifted, the dead and the knocked-down floated a hand up)
      const floorD = walkGroundAt(player.pos.x, player.pos.z, player.pos.y) + (playerChar.fall && playerChar.fall.on ? 0 : 0.3);
      if (player.pos.y <= floorD) { player.pos.y = floorD; player.vy = 0; player.grounded = true; }
      playerChar.group.position.set(player.pos.x, player.pos.y, player.pos.z);
      // a body already lying in the rig's own fall (meleeposes.js) is not
      // rolled onto its side as well: that laid him down twice
      if (!(playerChar.fall && playerChar.fall.on)) playerChar.group.rotation.z = CBZ.damp(playerChar.group.rotation.z, Math.PI / 2, 11, dt);
      playerChar.group.scale.y += (1 - playerChar.group.scale.y) * (1 - Math.pow(0.001, dt));
      animChar(playerChar, 0, dt);
      return;
    }

    // A vault/mantle is a short authored trajectory, not another velocity added
    // to ordinary walking. While active it is the sole player-transform writer;
    // camera/animation still consume the same wall-clock feel dt as normal play.
    if (player._traversal) {
      const tdt = (CBZ.feelDt != null ? CBZ.feelDt : dt);
      player.crouch = false; player.prone = false;
      if (stepTraversal(player, playerChar, tdt, true)) return;
    }

    const cam = CBZ.cam;
    const sinY = Math.sin(cam.yaw), cosY = Math.cos(cam.yaw);
    const fx = -sinY, fz = -cosY;   // forward (W)
    const rx = cosY, rz = -sinY;    // right (D)
    let mx = 0, mz = 0;
    if (keys["w"]) { mx += fx; mz += fz; }
    if (keys["s"]) { mx -= fx; mz -= fz; }
    if (keys["d"]) { mx += rx; mz += rz; }
    if (keys["a"]) { mx -= rx; mz -= rz; }
    const mapOpen = !!(CBZ.fullMap && CBZ.fullMap.active);
    const cine = !!(CBZ.cineActive && CBZ.cineActive());  // scripted scene owns the body
    const chute = CBZ.cityChuteState ? CBZ.cityChuteState() : null;
    if (mapOpen || cine || chute) { mx = 0; mz = 0; } // WASD belongs to the active overlay/chute instead

    // stunned (baton / taser): no input this frame, gravity still applies
    if (player.stun > 0) { player.stun -= dt; mx = mz = 0; }
    if (player._cityArrested) mx = mz = 0;
    // HANDS ON YOU (CBZ.verbs: a grab, the cuffs, an escort): the verb places
    // your body and your keys are the struggle (systems/arrest.js), not a walk
    const heldNow = !!(CBZ.verbs && CBZ.verbs.playerHeld && CBZ.verbs.playerHeld());
    // (and he bears your weight: a minute on his shoulder was a minute's fall, and being set down killed you)
    if (heldNow) { mx = mz = 0; player.vy = 0; player._fallPeak = 0; }
    // OFF HIS FEET (the rig's fall: tased, tackled, knocked down, and the
    // get-up after it): the body goes nowhere until the legs are under it.
    // The stun clock used to run out mid get-up and the stick walked a man
    // who was still rising off the floor: the crouched slide across the room.
    // Active input (Space/WASD) lets a free, conscious player scramble up, and
    // any orphaned `hold` without an active arrest/capture/vitals-down releases
    // immediately so the player can never get stuck flat on the floor.
    const pcf = playerChar.fall;
    const inCapture = !!(player.captureState && player.captureState !== "normal") || !!player._cityArrested || heldNow;
    const vDownNow = !!(CBZ.vitals && CBZ.vitals.state && CBZ.vitals.state(player) !== "ok");
    if (pcf && pcf.on && !player.dead && !inCapture && !vDownNow) {
      if (pcf.hold && !pcf.dead && !playerChar.koPose && !(playerChar.koT > 0)) pcf.hold = false;
      const pushUpFall = !!(keys[" "] || keys["w"] || keys["a"] || keys["s"] || keys["d"]);
      if (pcf.phase === "down" && !pcf.hold && pushUpFall && (pcf.t || 0) > 0.35) {
        if (CBZ.meleePoses && CBZ.meleePoses.getUp) CBZ.meleePoses.getUp(playerChar);
        else pcf.t += dt * 2;
      }
    }
    const wasOffFeet = (player._offFeetT || 0) > 0;
    player._offFeetT = pcf && pcf.on ? (player._offFeetT || 0) + dt : 0;
    if (pcf && pcf.on && !player.dead && !inCapture && !vDownNow) {
      if (player._offFeetT > 4.5 && pcf.phase !== "getup") {
        pcf.hold = false;
        if (CBZ.meleePoses && CBZ.meleePoses.getUp) CBZ.meleePoses.getUp(playerChar);
        else { pcf.on = false; pcf.phase = ""; }
      } else if (player._offFeetT > 7.5) {
        pcf.on = false; pcf.phase = ""; pcf.hold = false;
        playerChar._mMy = playerChar._mMz = playerChar._mMx = playerChar._mMr = 0;
        player._offFeetT = 0;
      }
    }
    if (wasOffFeet && !(pcf && pcf.on)) player._kdGrace = Math.max(player._kdGrace || 0, 1.8);
    const offFeet = !!(pcf && pcf.on) && (player._offFeetT < 8 || inCapture || vDownNow);
    if (offFeet) mx = mz = 0;
    else if (player._kdGrace > 0) player._kdGrace = Math.max(0, player._kdGrace - dt);
    const stunned = player.stun > 0 || !!player._cityArrested || heldNow || offFeet;
    // the melee hit reaction (systems/combat.js playerHitReact): a beat of
    // slow, not a lock — you keep the controls while a fist rocks you
    if (player.hitLock > 0) player.hitLock -= dt;
    if (player.poiseT > 0) player.poiseT -= dt;
    let hitSlow = 1;
    if (player.hitT > 0) { player.hitT -= dt; hitSlow = 0.45; }

    const len = Math.hypot(mx, mz);
    // One movement language in every mode: Shift runs. Jail used to steal
    // Shift for crouch, so the 2m/s human-scale walk was the fastest possible
    // movement there while city/survival could reach 6.4m/s. Keep jail stealth
    // on Ctrl (or C) instead, which also matches standard PC controls.
    const escape = CBZ.game.mode === "escape";
    const sneakHeld = !!(keys["control"] || keys["c"]);
    player.crouch = !mapOpen && escape && !stunned && (sneakHeld || !!player._kneel);   // (_kneel: down to look under something, entities/officerbody.js)
    // Jail has no stamina drain/regeneration loop, so a zero carried over from
    // city/survival (or written by the hunger system) must never turn Shift
    // back into a 2m/s walk. Stamina remains authoritative in modes that own it.
    const staminaReady = escape || player.stamina === undefined || player.stamina > 0;
    // ---- stance machine (PLAYER_SLIDE / PLAYER_PRONE, city+survival only):
    // crouch becomes a press-toggled stance, a press mid-sprint slides, a
    // double press prones. It OWNS player.crouch/prone in these modes; escape
    // above keeps its hold-to-sneak, and with both flags off nothing here runs.
    const mountedAnimal = player._mountedAnimal || null;
    const stanceOn = !escape && !mountedAnimal &&
      (CBZ.CONFIG.PLAYER_SLIDE !== false || CBZ.CONFIG.PLAYER_PRONE !== false);
    let sliding = false;
    if (stanceOn) {
      sliding = updateStance(dt, {
        len, mx, mz, sneakHeld, stunned, staminaReady,
        overlay: mapOpen || cine || !!chute,   // scripted scenes & chute freeze stance input too
        wound: (player._moveScale != null ? player._moveScale : 1) * (player._rideScale || 1),
      });
      player.crouch = sliding || st.mode !== "stand";
      player.prone = st.mode === "prone" && !sliding;
    } else if (st.mode !== "stand" || st.slideT >= 0 || player.prone) stanceReset();
    /* A LOW CEILING MAKES YOU DUCK. The drawn person is ~1.82 m (the rig's
       characterMetric), and up on a teller counter under a 2.8 m bank ceiling
       there is 1.71 m left: a man up there has to bend, and under less than a
       crouch he goes down on his belly. Stance input is untouched; this only
       adds the duck while the ceiling is there. */
    ceilDuck();
    // A BODY IN YOUR HANDS (systems/handverbs.js loadScale): dragging is a
    // slow walk and never a run; a man over the shoulder is a heavy walk
    const loadScale = CBZ.handVerbs && CBZ.handVerbs.loadScale ? CBZ.handVerbs.loadScale() : 1;
    player.sprint = !mapOpen && !stunned && !player.crouch && hitSlow === 1 &&
      !!keys["shift"] && len > 0 && staminaReady && loadScale > 0.5 &&
      !(CBZ.vitals && CBZ.vitals.weak(player) > 0.5) &&          // too much blood gone to run
      !(playerChar.legHurt && playerChar.legHurt.sev > 0.45);    // ..and nobody runs on that leg
    // a leg wound (city/death.js injury model) publishes player._moveScale (&lt;1)
    // so a shot-up player can't run away — the limp you SEE is also the limp you FEEL.
    // _rideScale (>1) = mounted on an animal (city/wildlife_tame.js publishes
    // the mount's gait). It COMPOSES with the limp — a wounded rider still rides.
    // CUFFED (systems/cuffedplayer.js, CBZ.arrest.playerCuffed): hands behind
    // you, no arms to drive a stride — a shuffle at 0.65 and a run that tops
    // out at 0.75 of a free sprint, with a stagger in it (below)
    const CPm = CBZ.cuffedPlayer;
    const cuffedMove = CPm ? CPm.on() : !!playerChar.cuffed;
    const cuffScale = CPm ? CPm.moveScale(cuffedMove, player.sprint) : (cuffedMove ? 0.7 : 1);
    const woundScale = (player._moveScale != null ? player._moveScale : 1) * (player._rideScale || 1) * cuffScale * loadScale *
      (CBZ.vitals ? CBZ.vitals.speedMul(player) : 1) * (CBZ.gait && CBZ.playerChar ? CBZ.gait.loadMul(CBZ.playerChar) : 1) * (player._smoke > 0.1 ? 1 - 0.38 * Math.min(1, player._smoke) : 1) * (player._snowDrag || 1);            // (_snowDrag: over the knees in a drift, systems/blizzard.js) groggy, bled, a shot leg, wrapping a wound (systems/vitals.js)
    const moveSpeed = (player.prone ? T.walkSpeed * PRONE_SPEED
      : player.crouch ? T.crouchSpeed
      : (player.sprint ? baseSprintSpeed() : cruiseSpeed())) * footSpeed() * woundScale * hitSlow * (CBZ.bodyDoors ? CBZ.bodyDoors.drag() : 1);      // (his hand is on a door: systems/bodydoors.js push)
    let desX = 0, desZ = 0;
    if (len > 0) { mx /= len; mz /= len; }
    if (sliding) {
      // slide velocity: hold the burst early, bleed late — quadratic ease from
      // the boosted entry speed down to a crouch-walk remainder over SLIDE_DUR.
      // (slideV0 already carries the wound/limp scale via the captured speed.)
      const u = Math.min(1, st.slideT / SLIDE_DUR);
      const v = SLIDE_END + (st.slideV0 - SLIDE_END) * (1 - u * u);
      desX = st.dirX * v; desZ = st.dirZ * v;
    } else if (len > 0) {
      desX = mx * moveSpeed; desZ = mz * moveSpeed;
      // the cuffed stagger: a sideways weave across the line of travel, no
      // arms to balance with (bigger at a run). Same speed, wobblier path.
      if (cuffedMove && CPm) {
        const sw = CPm.sway(true, player.sprint, (CBZ.game && CBZ.game.elapsed) || 0);
        desX += -mz * moveSpeed * sw; desZ += mx * moveSpeed * sw;
      }
    }
    // on a mount's back his body goes the way he can go (city/riding.js)
    const ridden = mountedAnimal && CBZ.riding && !stunned ? CBZ.riding.step(dt, mountedAnimal, { mx: mx, mz: mz, len: player._mounting ? 0 : len, run: !!keys["shift"], walk: sneakHeld }) : null;
    if (ridden) { desX = ridden.x; desZ = ridden.z; }
    player.speed = Math.hypot(desX, desZ);
    // ...and the DIRECTION that speed is aimed in. `player.speed` has always
    // been the DESIRED speed — what the body is trying to do, before a wall
    // has an opinion — and that is exactly the right quantity for anything
    // asking "is this body pressing into something": the realized frame delta
    // of a blocked body is zero, so it can never answer. Published in the same
    // shape and the same breath (systems/pushprops.js is the first reader:
    // furniture moves by the component of your drive that points at it).
    player.moveX = desX; player.moveZ = desZ;
    /* A BODY HAS MASS. The stick WAS the velocity: a stand to a 6.4 m/s
       sprint inside one frame, and a dead stop inside one frame, with the
       legs left to catch up to a root that had already gone. The root now
       closes on what the stick asks at a rate (about 0.2 s to a walk or a
       sprint, 0.16 s to stop: 14 cm of give from a walk, half a metre from a
       flat sprint), so a start leans in and a stop is taken on the feet. A
       slide keeps its own curve. velX/velZ is what moves the body and what
       the legs are told; player.speed / moveX stay what the stick WANTS. */
    /* ON ONE LEG NOBODY WALKS. A kick thrown with the stick held kept the
       root walking under it: the standing foot (the only thing on the floor)
       was dragged along the ground for the whole kick. While the kicking
       foot is up the stick is not obeyed; what speed the body already had
       runs out on the ordinary stop below, over the planted foot (meleeposes holds
       that foot where it stands), and the walk resumes when the foot is down. */
    if (!sliding && playerChar && playerChar.kickT > 0) { desX = 0; desZ = 0; }
    let velX = desX, velZ = desZ;
    if (chute) {
      player._velX = 0; player._velZ = 0;
      player.speed = 0; player.moveX = 0; player.moveZ = 0;
      velX = 0; velZ = 0;
    } else {
      const nowMs = CBZ.now || 0;
      // not stepped lately, or put somewhere else (a cell, a respawn): from rest
      const jumped = player._velPx != null && Math.hypot(player.pos.x - player._velPx, player.pos.z - player._velPz) > 1.5;
      if (!(Math.abs(nowMs - (player._velAt || 0)) < 250) || jumped) { player._velX = 0; player._velZ = 0; }
      player._velAt = nowMs;
      if (sliding || ridden) { player._velX = desX; player._velZ = desZ; }
      else {
        const vdt = (CBZ.feelDt != null ? CBZ.feelDt : dt);
        const want = Math.hypot(desX, desZ), have = Math.hypot(player._velX || 0, player._velZ || 0);
        /* NOTHING TO PUSH ON IN THE AIR. The legs change the body's velocity
           by pushing on the ground; off it, the stick used to keep the same
           authority it has on foot (a full sprint gained or killed in ~0.2 s),
           so a man who walked out of a window 160 m up could stop his drift,
           turn round in mid-air and steer back into the facade onto a lower
           sill. Airborne, the body keeps the momentum it left with; the stick
           only twists it a little (AIR_STEER), the way a diver's arms do. */
        const airborne = !player.grounded && !player._traversal && !mountedAnimal && !player._swim;
        // Brief jump-takeoff steer lets a standing jump next to a car bumper/crate
        // lean onto the surface, while real falls keep tight AIR_STEER (0.7).
        const takeoffSteer = airborne && (player._airT || 0) < 0.45 && have < 2.4 && (player.vy || 0) > -3.5;
        const kv = airborne ? 1 - Math.exp(-(takeoffSteer ? 4.8 : AIR_STEER) * vdt)
          : 1 - Math.exp(-(want >= have ? 11 : 14) * (player._grip || 1) * vdt);      // _grip: glare ice under the soles (systems/blizzard.js)
        player._velX = (player._velX || 0) + (desX - (player._velX || 0)) * kv;
        player._velZ = (player._velZ || 0) + (desZ - (player._velZ || 0)) * kv;
        if (want === 0 && Math.hypot(player._velX, player._velZ) < 0.06) { player._velX = 0; player._velZ = 0; }
      }
      velX = player._velX; velZ = player._velZ;
    }
    if (stanceOn) {
      // sprint memory: the slide's entry speed + the grace window that lets the
      // touch thumb lift off the stick to tap L3 without losing the sprint.
      if (len > 0) { st.lastMoveX = mx; st.lastMoveZ = mz; }
      if (player.sprint && player.speed > T.walkSpeed * 1.5) { st.lastSprintT = st.clock; st.lastSprintV = player.speed; }
    }

    // jump is an EDGE event (impulse), not integrated — fire it once per frame
    // before the substep loop so a held key can't double-jump across slices.
    // Stance: jump from PRONE only stands you up (no hop off your belly; the
    // held key is latched so standing doesn't chain into a jump); jump from a
    // crouch or mid-slide clears the stance and jumps normally.
    // (bent under a ceiling there is no room to straighten the legs: no jump)
    if (!mapOpen && !stunned && !chute && keys[" "] && player.grounded && !player._ceilDuck) {
      if (stanceOn && player.prone) {
        if (!st.spaceLatch) { st.spaceLatch = true; st.mode = "stand"; player.prone = false; player.crouch = false; }
      } else if (!stanceOn || !st.spaceLatch) {
        const jumpWasSliding = sliding;
        const jumpDirX = sliding ? st.dirX : mx;
        const jumpDirZ = sliding ? st.dirZ : mz;
        if (stanceOn) {
          if (st.slideT >= 0) { st.slideT = -1; st.cd = SLIDE_CD; sliding = false; }
          st.mode = "stand"; player.crouch = false;
        }
        // Running into registered solid geometry turns the SAME jump press into
        // traversal. A clear run line keeps the original ballistic jump exactly.
        // The capability replaces the mode enum here too, so the mess-hall
        // table, the disaster island's abandoned cars and the Gun Game map's
        // cover are all vaultable with the SAME press that already worked in
        // the city (systems/modecaps.js).
        const traverse = !mountedAnimal && (jumpWasSliding || len > 0.15) &&
          (CBZ.modeHas ? CBZ.modeHas("traverse") : CBZ.game.mode === "city")
          ? startTraversal(player, playerChar, jumpDirX, jumpDirZ, {
              speed: Math.max(player.speed, moveSpeed),
              radius: player.radius,
              height: (playerChar.metric && playerChar.metric.height) || BODY_H,
              allowTop: true,
              cars: true,
              // Shift never gates traversal itself. It only authorizes the
              // acrobatic style; ordinary forward+Jump still clears the prop.
              sprinting: !!(player.sprint || jumpWasSliding),
            })
          : null;
        if (traverse) {
          st.spaceLatch = true;
          player.crouch = false; player.prone = false;
          stepTraversal(player, playerChar, (CBZ.feelDt != null ? CBZ.feelDt : dt), true);
          return;
        }
        // A mounted jump is still integrated by the canonical collision/
        // gravity path, but its impulse belongs to the animal. tame.js
        // publishes a species-scaled value and carries animal+rider on this
        // same physical root; the avatar never performs a human vault.
        if (player._rideCar && _carRide.car === player._rideCar) {
          _carRide.launchVx = clampN(_carRide.vx, -25, 25);
          _carRide.launchVz = clampN(_carRide.vz, -25, 25);
          _carRide.launchT = (Math.hypot(_carRide.launchVx, _carRide.launchVz) > 0.25) ? 2.0 : 0;
          clearCarRide(true);
        }
        player.vy = mountedAnimal && player._rideJump > 0 ? player._rideJump : T.jumpVel;
        player.grounded = false; CBZ.sfx("jump");
      }
    }
    if (stanceOn && !keys[" "]) st.spaceLatch = false;
    // (again after the jump press, which stands a crouch up: under a ceiling
    // with no room to stand you stay bent, and the jump meets the ceiling)
    ceilDuck();

    // FEEL: integrate the LOCAL player on the real wall-clock delta so it moves
    // at correct speed under load (kills the slow-mo wade). fdt falls back to dt
    // exactly when loop.js hasn't provided feelDt OR the flag is off — identical
    // to today in that case. We split fdt into collision-safe slices (see above)
    // so a bigger step can never tunnel a wall or overshoot a landing.
    const fdt = (CBZ.feelDt != null ? CBZ.feelDt : dt);
    const nSub = (fdt !== dt) ? feelSubsteps(fdt, player.speed, player.vy) : 1;
    const subDt = fdt / nSub;
    let supportedCar = null;
    let _pgHit = false, _pgCanCache = false;
    const _pgColsLen = CBZ.colliders ? CBZ.colliders.length : 0;
    const _pgPlatsLen = CBZ.platforms ? CBZ.platforms.length : 0;
    const _pgStampNow = CBZ._matrixOwnStamp != null ? CBZ._matrixOwnStamp : -1;
    const _pgPreX = player.pos.x, _pgPreY = player.pos.y, _pgPreZ = player.pos.z;
    const _pgMountNow = player._mountedAnimal || null;
    if (velX === 0 && velZ === 0 && player.grounded && !player._rideCar && !chute &&
        !keys[" "] && !(_carRide.launchT > 0) && !platDirty && !colDirty && !carStale &&
        !player._traversal && !player._swim && !mapOpen && !cine &&
        colCount === _pgColsLen && platCount === _pgPlatsLen) {
      _pgCanCache = true;
      if (_pgAge < 15 &&
          _pgPreX === _pgX && _pgPreY === _pgY && _pgPreZ === _pgZ &&
          !!player.crouch === _pgCrouch && !!player.prone === _pgProne &&
          _pgMountNow === _pgMount &&
          colCount === _pgColN && platCount === _pgPlatN &&
          _pgStampNow === _pgStamp && _carGridGen === _pgCarGen) {
        _pgHit = true;
        _pgAge++;
        player.vy = 0; player._fallPeak = 0;
      }
    }
    for (let s = 0; s < nSub && !_pgHit; s++) {
      const px0 = player.pos.x, pz0 = player.pos.z, prevY = player.pos.y;
      let lvx = 0, lvz = 0;
      if (_carRide.launchT > 0) {
        if (player.grounded || player._swim || player.driving || player.dead) {
          _carRide.launchT = 0; _carRide.launchVx = _carRide.launchVz = 0;
        } else {
          lvx = _carRide.launchVx; lvz = _carRide.launchVz;
          _carRide.launchT -= subDt;
          if (_carRide.launchT <= 0) { _carRide.launchT = 0; _carRide.launchVx = _carRide.launchVz = 0; }
        }
      }
      player.pos.x += (velX + lvx) * subDt;
      player.pos.z += (velZ + lvz) * subDt;

      // Airborne knee-tuck clearance near jump apex/descent lets a real jump
      // land cleanly onto car hoods/trunks, pickup beds, crates, tables & ledges
      // while walking into furniture/cars on foot still blocks at shin height.
      let airTuck = 0;
      if (!player.grounded) {
        if (player.vy <= 1.2) airTuck = AIR_TUCK_MAX;
        else if (player.vy < 3.0) airTuck = AIR_TUCK_MAX * (3.0 - player.vy) / 1.8;
      }
      const footPad = player.grounded ? FOOT_PAD_WALK : FOOT_PAD_AIR;
      const ridingNow = player.grounded ? player._rideCar : null;

      // gravity + ground following (terrain, stairs, floors, roofs, colliders, cars)
      let support = groundAt(player.pos.x, player.pos.z, prevY);
      let winCar = null;
      /* A GAP NARROWER THAN A STEP IS STEPPED OVER: between a pier's last plank and a boat's sill there is a hand's breadth to half a
         metre of water, and the ground there was the phantom at y 0: he sank to it in one frame, and a deck 0.54 up was too high to
         step onto from there. A foot reaches a third of a metre to either side; only over the sea, only for somebody who was standing. */
      if (player.grounded && support < prevY - 0.12 && seaFloor(player.pos.x, player.pos.z)) {
        const x = player.pos.x, z = player.pos.z, r = 0.34;
        const b = Math.max(builtOver(x + r, z, prevY, -Infinity), builtOver(x - r, z, prevY, -Infinity), builtOver(x, z + r, prevY, -Infinity), builtOver(x, z - r, prevY, -Infinity));
        if (b > support) support = b;
      }
      const stepY = stepTopAt(player.pos.x, player.pos.z, prevY, airTuck, footPad);
      if (stepY > support) support = stepY;
      const carY = carGroundAt(player.pos.x, player.pos.z, prevY, footPad, airTuck, ridingNow);
      if (carY > support) { support = carY; winCar = _lastGroundCar; }
      const travY = traversalSurfaceY(player, player.pos.x, player.pos.z, support);
      if (travY > support) { support = travY; winCar = null; }
      // Never knee-tuck UP into a low ceiling or overhang (allow crouch-height duckable counters)
      if (!player.grounded && airTuck > 0 && support > prevY + 0.04 &&
          !hasHeadroomAt(player.pos.x, player.pos.z, support, player.radius * 0.65, Math.min(playerBodyH(), CROUCH_BODY_H * playerScale()))) {
        support = groundAt(player.pos.x, player.pos.z, prevY);
        winCar = null;
        const s0 = stepTopAt(player.pos.x, player.pos.z, prevY, 0, footPad);
        if (s0 > support) support = s0;
        const c0 = carGroundAt(player.pos.x, player.pos.z, prevY, footPad, 0, null);
        if (c0 > support) { support = c0; winCar = _lastGroundCar; }
      }

      // ANTI-FALL-THROUGH (belt-and-braces): keep stair seam bridging on city stairs.
      if (player.grounded && support < prevY - WALK_SNAP_DOWN) {
        const bridged = stairSupport(support, px0, pz0, player.pos.x, player.pos.z, prevY);
        if (bridged > support) { support = bridged; winCar = null; }
      }
      if (player.grounded) {
        if (support <= prevY + STEP_UP && support >= prevY - WALK_SNAP_DOWN) {
          const dUp = support - prevY;
          const stepGate = Math.hypot(velX, velZ) * subDt * 1.2;
          if (dUp > 0) {
            if (player._stepLag < 0) player._stepLag = Math.min(0, player._stepLag + dUp);
          } else if (dUp < -0.06 && -dUp > stepGate && dUp >= -SNAP_DOWN) {
            player._stepLag = Math.max(-0.5, (player._stepLag || 0) + dUp);
          }
          player.pos.y = support; player.vy = 0; player._fallPeak = 0;
          supportedCar = winCar;
        } else {
          // walked off an edge taller than a stair (a table, hood, pickup bed, roof rim) —
          // hand off to gravity so you drop naturally instead of snapping down in 1 frame.
          if (player._rideCar && _carRide.car === player._rideCar) {
            _carRide.launchVx = clampN(_carRide.vx, -25, 25);
            _carRide.launchVz = clampN(_carRide.vz, -25, 25);
            _carRide.launchT = (Math.hypot(_carRide.launchVx, _carRide.launchVz) > 0.25) ? 2.0 : 0;
            clearCarRide(true);
          }
          supportedCar = null;
          player.grounded = false;
          if (!chute) airFall(player, subDt);      // (falling with a parachute on: city/bailout.js has his speed)
          player.pos.y += player.vy * subDt; clampCeiling(player);
          if (player.vy < 0 && -player.vy > (player._fallPeak || 0)) player._fallPeak = -player.vy;
          if (player.pos.y <= support) {
            player.pos.y = support; const ims = -player.vy; player.vy = 0; player.grounded = true;
            supportedCar = winCar; player._impVx = velX + lvx; player._impVz = velZ + lvz;
            if (chute) player._chuteTouchVy = Math.max(player._chuteTouchVy || 0, ims, player._fallPeak || 0);
            else cityFallLand(ims);
          }
        }
      } else {
        if (!chute) airFall(player, subDt);      // (falling with a parachute on: city/bailout.js has his speed)
        player.pos.y += player.vy * subDt; clampCeiling(player);
        if (player.vy < 0 && -player.vy > (player._fallPeak || 0)) player._fallPeak = -player.vy;
        // Land when descending onto support, OR cresting with tucked feet cleanly onto a surface
        const crestTuck = airTuck > 0 && player.vy <= 0.9 && support > prevY + 0.02 && player.pos.y < support;
        if ((player.pos.y <= support && player.vy <= 0) || crestTuck) {
          const tuckLift = Math.max(0, support - prevY);
          player.pos.y = support;
          const ims = Math.max(0, -player.vy);
          player.vy = 0; player.grounded = true;
          supportedCar = winCar;
          player._impVx = velX + lvx; player._impVz = velZ + lvz;
          if (chute) {
            player._chuteTouchVy = Math.max(player._chuteTouchVy || 0, ims, player._fallPeak || 0);
          } else {
            cityFallLand(ims);
            // Knee-tuck touchdown: fold knees cleanly to absorb the lift so the head never pops
            if (tuckLift > 0.04 && (!playerChar.landPose || playerChar.landPose.hard < tuckLift * 1.5)) {
              armLanding(playerChar, Math.max(ims, LAND_SOFT + tuckLift * 14), player.speed, { noRoll: true, force: true });
            }
          }
        } else {
          supportedCar = null;
        }
      }

      resolveCollisions(player.grounded ? 0 : airTuck);
    }
    if (!_pgHit) {
      if (_pgCanCache && player.grounded && !supportedCar &&
          player.pos.x === _pgPreX && player.pos.y === _pgPreY && player.pos.z === _pgPreZ &&
          !platDirty && !colDirty && !carStale) {
        _pgX = _pgPreX; _pgY = _pgPreY; _pgZ = _pgPreZ;
        _pgCrouch = !!player.crouch; _pgProne = !!player.prone;
        _pgMount = _pgMountNow;
        _pgColN = colCount; _pgPlatN = platCount;
        _pgStamp = _pgStampNow; _pgCarGen = _carGridGen;
        _pgAge = 0;
      } else {
        _pgAge = 99;
      }
    }
    if (player.grounded && supportedCar) {
      player._rideCar = supportedCar;
      snapCarRide(supportedCar);
    } else if (player._rideCar) {
      clearCarRide(!player.grounded);
    }

    /* ---- CATCHING YOURSELF --------------------------------------------------
       OWNER: "real parkour jumping, CATCHING SELF, landing, CATCHING EDGE".

       One frame per airborne frame, after the fall has already been integrated
       — so the body has genuinely missed before anything tries to save it, and
       a jump that clears the gap outright never enters this path at all.

       Three gates keep it honest rather than sticky:
       • it must be FALLING (catchLedge itself refuses a rising body), so the
         lip you are jumping UP past is not grabbed on the way through;
       • you must be HOLDING a direction into the wall, which is what makes it
         an intent to catch and not a magnet;
       • a short cooldown after any traversal or deliberate drop, so releasing
         a ledge does not immediately re-grab the same ledge.
       The move it produces is the ordinary landOnTop mantle, so the surface
       you arrive on is one the collider resolver already understands. */
    if (!chute && !player.grounded && !player._traversal && !player.prone && !mountedAnimal &&
        !player._swim && !mapOpen && !cine &&
        (player._noGrabT || 0) <= 0 && len > 0.15) {
      catchLedge(player, playerChar, mx, mz, {
        speed: Math.max(player.speed, moveSpeed),
        radius: player.radius,
        height: (playerChar.metric && playerChar.metric.height) || BODY_H,
      });
      if (player._traversal) {
        // The catch owns the transform from here; step it this same frame so
        // the hands are already on the lip in the frame the player sees.
        stepTraversal(player, playerChar, fdt, true);
        return;
      }
    }
    if (player._noGrabT > 0) player._noGrabT -= fdt;

    /* ---- WHAT YOU LOOK LIKE IN THE AIR -------------------------------------
       OWNER: "…what I look like in air, etc etc."

       And the answer, for the whole life of the game, was "exactly like
       walking". animChar had no airborne branch at all: leave the ground and
       the leg cycle keeps striding on nothing, arms swinging, until you land.
       Every other full-body state in entities/character.js is driven by a
       flag on the rig (slidePose, pronePose, traversePose), so this is the
       fourth of the same kind and reads through the same door.

       Physics publishes the FACTS — how fast up or down, how long since the
       feet left, whether this was a jump or a step off an edge — and the
       animator decides what a body does with them. `rise`/`fall` are
       normalized against the jump this game actually has (jumpVel 8.2) so the
       pose does not depend on the tune staying put. */
    if (player.grounded || player._traversal || !parkourV2()) {
      if (playerChar.airPose) playerChar.airPose = null;
      player._airT = 0;
    } else {
      player._airT = (player._airT || 0) + fdt;
      const jv = T.jumpVel || 8.2;
      const ap = playerChar.airPose || (playerChar.airPose = { t: 0, rise: 0, fall: 0, vy: 0 });
      ap.t = player._airT;
      ap.vy = player.vy;
      ap.rise = Math.max(0, Math.min(1, player.vy / jv));
      ap.fall = Math.max(0, Math.min(1, -player.vy / (jv * 1.35)));
      ap.moving = player.speed > 1.2;
    }

    // sync model. The PRESENTATION that should track the (now wall-clock) motion
    // runs on fdt so the body doesn't turn / animate in slow-mo while it slides
    // fast — body-yaw turn and the leg-cycle phase advance with the real move.
    // These are exponential damps / a phase clock, so a larger fdt just reaches
    // the target a touch sooner; with the flag off fdt===dt = today exactly.
    // prone sinks the whole rig group so the hip-hinged plank (character.js
    // pronePose) lies ON the ground instead of planking at hip height; the
    // blend `_proneB` is the pose's own ease, so sink and pose move together.
    // Zero for every non-prone frame (and every NPC) — position is written
    // absolutely each frame, so there is nothing to restore.
    const proneB = playerChar._proneB || 0;
    // SOLVED, NOT TYPED: PRONE_SINK was a single number tuned against the adult
    // male's hip line, and the plank's lowest surface is half a torso DEPTH
    // below that — measured 0.115 m of chest under the floor (owner: "the
    // player [goes] a tiny bit [under ground], bad physics"). character.js owns
    // the pose angles AND the body's box sizes, so it answers with the drop
    // that puts the lowest surface exactly ON the floor, per body. The literal
    // stays as the degrade path for a rig that cannot be measured.
    const sink = (CBZ.charProneSink && CBZ.charProneSink(playerChar)) || PRONE_SINK;
    // the step-down glide (see the ground snap): pay the lag out over ~0.1 s.
    // Never positive: a rig drawn under the floor is the bug it replaced.
    let stepLag = Math.min(0, player._stepLag || 0);
    if (stepLag !== 0) {
      stepLag *= Math.exp(-fdt * 18);
      if (Math.abs(stepLag) < 0.004 || !player.grounded) stepLag = 0;
      player._stepLag = stepLag;
    }
    const flatLift = (playerChar.fall && playerChar.fall.on) ? 0
      : 0.12 * Math.min(1, Math.max(Math.abs(playerChar.group.rotation.x), Math.abs(playerChar.group.rotation.z)) / (Math.PI / 2));
    playerChar.group.position.set(player.pos.x, player.pos.y - sink * proneB - stepLag + flatLift, player.pos.z);
    // (not while a blow is in flight: the strike is turning him to face the
    // man it is thrown at, systems/verbs_strike.js; the stick has him back
    // when the hand or the foot is home)
    if ((len > 0 && !(playerChar.punchT > 0 || playerChar.kickT > 0)) || sliding) {
      // mid-slide the body faces the LOCKED slide heading, not the stick — the
      // feet-first pose must travel feet-first even while you pre-steer the exit.
      const tYaw = sliding ? Math.atan2(st.dirX, st.dirZ) : Math.atan2(mx, mz);
      // CAM_FACING_BLEND: after a draw/holster the body-yaw owner changes; the
      // turn RATE ramps in over ~0.25s (camera.js camFacingEase) so the body
      // sweeps to its new target instead of whipping.
      const faceEase = CBZ.camFacingEase ? CBZ.camFacingEase() : 1;
      const y0 = playerChar.group.rotation.y; let y1 = lerpAngle(y0, tYaw, 1 - Math.pow(0.0006, fdt * faceEase));
      // (eighty kilos by the collar do not come round with a flick of the thumb: he swung after you like a flag, his
      // hips seventy centimetres in a frame)
      if (loadScale < 1) { const d = Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0)), most = (loadScale < 0.6 ? 2.0 : 4.2) * fdt; if (Math.abs(d) > most) y1 = y0 + Math.sign(d) * most; }
      playerChar.group.rotation.y = y1;
    }
    // crouch: a real pose (knees/hips fold — entities/character.js) instead of
    // the old scale.y accordion squash; ease any legacy squash back out.
    // slide/prone hand the rig to their own animChar branches (lean-back
    // feet-first power slide / flat weapon-forward crawl) the same way.
    playerChar.crouch = !!player.crouch && !player._gnpOn;   // the mount (verbs_strike) poses the legs itself; crouch only lowers the eye
    playerChar.slidePose = sliding;
    playerChar.pronePose = !!player.prone;
    playerChar.group.scale.y += (1 - playerChar.group.scale.y) * (1 - Math.pow(0.001, fdt));
    // get back up after a knockdown or KO (ease both pitch and side-roll back to upright)
    if (playerChar.group.rotation.x) {
      playerChar.group.rotation.x = CBZ.damp(playerChar.group.rotation.x, 0, 10, fdt);
      if (Math.abs(playerChar.group.rotation.x) < 0.005) playerChar.group.rotation.x = 0;
    }
    if (playerChar.group.rotation.z) {
      playerChar.group.rotation.z = CBZ.damp(playerChar.group.rotation.z, 0, 10, fdt);
      if (Math.abs(playerChar.group.rotation.z) < 0.005) playerChar.group.rotation.z = 0;
    }
    // (the speed the root is really making: told the stick's, the legs of a
    // body easing to a stop were "carried" and slid, gait.js pre)
    player._velPx = player.pos.x; player._velPz = player.pos.z;
    animChar(playerChar, Math.hypot(velX, velZ), fdt);
  }

  CBZ.updatePlayer = updatePlayer;
  CBZ.onUpdate(10, updatePlayer);
})();
