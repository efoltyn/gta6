/* ============================================================
   systems/surfacehit.js — WHERE A ROUND ACTUALLY STOPS, VISUALLY.

   WHY THIS EXISTS. Every shot resolver in the game (fpsmode.js resolveShot,
   gunfx.js backstop) tests CBZ.losBlockers: walls as axis-aligned boxes and,
   in Gang City, the whole ground as ONE invisible flat plane at y = 0.085.
   Nothing you can see on the ground is in that list. The drawn street
   (mainland-city-surface), the footways (~0.19 m), kerbs, tree pits, lot
   ground, quay paving, park paths, benches, bins, hydrants, lamp posts: a
   round went straight through all of them, landed on the hidden plane, and
   the hole was painted UNDER the pavement you were looking at. What showed
   was only the dust (a 1.5 m brown cloud per pistol round) and white grit
   the colour of the invisible plane. Owner, 2026-12-08: "every surface in
   gang city should be shootable and leave a gun mark".

   WHAT IT IS. One query:

       CBZ.surfaceHit(ox, oy, oz, dx, dy, dz, far)   -> hit | null

   the first VISIBLE, STATIC, OPAQUE surface along the ray, as
   { distance, point, normal (world, facing the shooter), object, material,
     instanceId, face }. The returned object is pooled: read it before the
   next call.

   HOW IT STAYS CHEAP. The city has ~90k meshes, some of them single merged
   meshes of 75k triangles. Two levels:
     1. a 16 m XZ grid of world AABBs of every candidate mesh (and of every
        instance of an InstancedMesh) within REACH metres of you, built
        TIME-SLICED (SLICE_MS a frame) and rebuilt the same way when it is
        older than REFRESH seconds, or you have gone half its reach, and
        somebody is shooting. ONLY ROUND YOU: it used to be the whole world,
        one object for every tree, rock and fence post of it (Frontier has
        hundreds of thousands), twice over while it was rebuilt, and the clock
        was looked at every 65,000 of them. It began with the first shot of a
        session, and an iPhone closed the page (Eli, 22 Dec: "shooting someone
        in frontier made the game crash").
        Things that moved since they were indexed are skipped (a car, a door,
        a ped is not "the world"; their own hit paths own them).
     2. per mesh with more than BIG_TRIS triangles, a lazily built triangle
        grid in the mesh's local space, so a 75k-triangle footway costs a
        handful of triangle tests, not 75k.
   Small meshes use three's own Mesh.raycast.

   WHAT IS NOT A SURFACE HERE: glass (the shatter rays own it), water,
   foliage / alpha-cut cards, additive or see-through FX, decals, anything
   flagged dynamic/transient/fx, and anything that moved since indexing.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || CBZ.surfaceHit) return;
  const THREE = window.THREE;

  const CELL = 16;              // broadphase cell (m)
  const REACH = CBZ.deviceClass === "phone" ? 160 : 400;           // m round you: a mark farther off is under a pixel
  const BIG_CELLS = 64;         // an entry over more cells than this goes to the always-tested list
  const BIG_TRIS = 48;          // meshes above this get a triangle grid (cached per geometry)
  const INST_STEP = 1024;       // instances looked at between two looks at the clock
  const SLICE_MS = CBZ.deviceClass === "phone" ? 0.4 : 1.0;         // ms of index building per frame (never a hitch)
  const REFRESH = CBZ.deviceClass === "phone" ? 45 : 15;           // s: an index older than this rebuilds when shots are fired (streamed cells, new props)

  // ---- the index (double-buffered: queries read `cur` while `next` builds) ----
  function newIndex(x, z) { return { cells: new Map(), big: [], n: 0, t: 0, x: x, z: z, x0: x - REACH, x1: x + REACH, z0: z - REACH, z1: z + REACH }; }
  let cur = null, next = null, stack = null, building = false, lastShotT = -1e9;
  let skipRoots = null;

  const _m4 = new THREE.Matrix4(), _box = new THREE.Box3();

  function key(cx, cz) { return cx * 73856093 ^ cz * 19349663; }

  function matOf(o, idx) {
    let m = o.material;
    if (Array.isArray(m)) m = m[idx || 0] || m[0];
    return m;
  }
  // Is this material a surface a round leaves a mark in?
  function solidMat(m) {
    if (!m || m.visible === false || m.colorWrite === false) return false;
    if (m.blending !== undefined && m.blending !== THREE.NormalBlending) return false;
    if (m.transparent && (m.opacity < 0.9 || m.depthWrite === false)) return false;   // glass, glows, decals
    if (m.transmission > 0) return false;
    if (m.alphaTest > 0) return false;                                                 // leaf / grass / chain-link cards
    if (m.isSpriteMaterial || m.isPointsMaterial || m.isLineBasicMaterial || m.isShaderMaterial && m.transparent) return false;
    return true;
  }
  const SKIP_NAME = /glass|window|pane|glow|light-pool|lightpool|lens|beam|halo|shaft|crown|canopy|foliage|leaf|leaves|hedge|bush|water|sea\b|ocean|wake|spray|smoke|fog|cloud|sky|shadow|decal|screen-crack/i;
  function skipObj(o) {
    const u = o.userData;
    if (u && (u.fx || u.transient || u.decal || u.goreDecal || u.noHit || u.charRig || u.occupant ||
      u.pilot || u.waterSurface || u.glassPool || u.carGlass || u.hijackable || u.craft || u.aircraftDims || u.mover)) return true;
    if (o._bulletHole) return true;
    // (the packer's own: a sheet, a list, a plain form. What is on them stands in the scene itself and is hit there; their corners are on the card alone)
    if (u && (u.packLets || u.packPlain) || o.name === "what stands still" || o.name === "many shapes") return true;
    if (o.name && SKIP_NAME.test(o.name)) return true;
    return false;
  }
  function isActorRoot(o) {
    // A player or ped can join while this time-sliced walk is in
    // progress. Never bake their clothes into the scenery as cover.
    // First-person weapons and their attachments live under the camera.
    return o.isCamera || o.userData?._pedOwned || (skipRoots && skipRoots.has(o));
  }
  function collectSkipRoots() {
    const s = new Set();
    const add = function (L) { if (L) for (let i = 0; i < L.length; i++) { const a = L[i]; if (a && a.group) s.add(a.group); } };
    add(CBZ.cityPeds); add(CBZ.cityCops); add(CBZ.cityMedics); add(CBZ.npcs); add(CBZ.guards); add(CBZ.cityCars);
    add(CBZ.cityArmy); add(CBZ.cityWildlife);
    if (CBZ.net?.active && CBZ.net.targetList) add(CBZ.net.targetList());
    if (CBZ.corpses && CBZ.corpses.list) add(CBZ.corpses.list);
    if (CBZ.playerChar && CBZ.playerChar.group) s.add(CBZ.playerChar.group);
    return s;
  }

  function insert(ix, ent) {
    if (ent.maxX < ix.x0 || ent.minX > ix.x1 || ent.maxZ < ix.z0 || ent.minZ > ix.z1) return;
    const cx0 = Math.floor(Math.max(ent.minX, ix.x0) / CELL), cx1 = Math.floor(Math.min(ent.maxX, ix.x1) / CELL);
    const cz0 = Math.floor(Math.max(ent.minZ, ix.z0) / CELL), cz1 = Math.floor(Math.min(ent.maxZ, ix.z1) / CELL);
    ix.n++;
    if ((cx1 - cx0 + 1) * (cz1 - cz0 + 1) > BIG_CELLS) { ix.big.push(ent); return; }
    for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
      const k = key(cx, cz);
      let a = ix.cells.get(k);
      if (!a) { a = []; ix.cells.set(k, a); }
      a.push(ent);
    }
  }
  // instances [i, end) of a pool: whoever is not near is passed by on six numbers, and leaves nothing behind
  function pendStep(ix, P) {
    const o = P.o, a = o.instanceMatrix.array, w = o.matrixWorld.elements, end = Math.min(P.n, P.i + INST_STEP), g = o.geometry;
    if (P.r == null) { if (!g.boundingSphere && !away(g)) g.computeBoundingSphere(); const b = g.boundingSphere; P.r = b ? b.center.length() + b.radius : 0; P.k = Math.max(Math.hypot(w[0], w[1], w[2]), Math.hypot(w[4], w[5], w[6]), Math.hypot(w[8], w[9], w[10])); }
    for (let i = P.i; i < end; i++) {
      const q = i * 16, x = a[q + 12], y = a[q + 13], z = a[q + 14], X = w[0] * x + w[4] * y + w[8] * z + w[12], Z = w[2] * x + w[6] * y + w[10] * z + w[14];
      if (X < ix.x0 - 60 || X > ix.x1 + 60 || Z < ix.z0 - 60 || Z > ix.z1 + 60) {
        // (a long one may still reach in: only then its size is worked out)
        const s2 = Math.max(a[q] * a[q] + a[q + 1] * a[q + 1] + a[q + 2] * a[q + 2], a[q + 4] * a[q + 4] + a[q + 5] * a[q + 5] + a[q + 6] * a[q + 6], a[q + 8] * a[q + 8] + a[q + 9] * a[q + 9] + a[q + 10] * a[q + 10]);
        const r = P.r * P.k * Math.sqrt(s2); if (r < 60 || X < ix.x0 - r || X > ix.x1 + r || Z < ix.z0 - r || Z > ix.z1 + r) continue;
      }
      const e = entryFor(o, i); if (e) insert(ix, e);
    }
    P.i = end;
    return end >= P.n;
  }
  // (its corners are on the card alone, core/batch.js: asking for them waits for the card; packed ones, core/heldpack.js, are here)
  const onCard = function (a) { return !!(a && a._cbzGO && !a._cbzArr && !a._cbzZ); };
  const away = function (g) { const p = g.attributes && g.attributes.position; return !p || onCard(p); };
  function entryFor(o, inst) {
    const g = o.geometry;
    if (!g.boundingBox) { if (away(g)) return null; g.computeBoundingBox(); }
    if (!g.boundingBox || !isFinite(g.boundingBox.min.x)) return null;
    _box.copy(g.boundingBox);
    if (inst >= 0) { o.getMatrixAt(inst, _m4); _m4.premultiply(o.matrixWorld); _box.applyMatrix4(_m4); }
    else _box.applyMatrix4(o.matrixWorld);
    const e = o.matrixWorld.elements;
    return {
      o: o, inst: inst,
      minX: _box.min.x, minY: _box.min.y, minZ: _box.min.z, maxX: _box.max.x, maxY: _box.max.y, maxZ: _box.max.z,
      tx: e[12], ty: e[13], tz: e[14], stamp: 0,
    };
  }
  function visitNode(ix, o) {
    if (!o.isMesh || o.isSkinnedMesh) return;
    if (!o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
    if (skipObj(o)) return;
    const m = matOf(o, 0);
    if (!solidMat(m)) return;
    o.updateWorldMatrix(false, false);
    if (o.isInstancedMesh) {
      if ((o.count | 0) > 0 && o.instanceMatrix && o.instanceMatrix.array) pendInst = { o: o, i: 0, n: o.count | 0, r: null, k: 1 };   // drained a slice at a time by stepBuild
      return;
    }
    const e = entryFor(o, -1);
    if (e) insert(ix, e);
  }
  function startBuild() {
    if (building || !CBZ.scene) return;
    const P = CBZ.player && CBZ.player.pos, C = CBZ.camera && CBZ.camera.position, at = P || C;
    next = newIndex(at ? at.x : 0, at ? at.z : 0);
    stack = [CBZ.scene]; pendInst = null;
    skipRoots = collectSkipRoots();
    building = true;
  }
  // depth-first, skipping invisible subtrees and actor/car roots. Time-boxed:
  // `ms` of work per call, a big instanced mesh drained across frames.
  let pendInst = null;
  function stepBuild(ms) {
    const t0 = performance.now();
    let n = 0;
    for (;;) {
      if (pendInst) {
        if (pendStep(next, pendInst)) pendInst = null;
        n += 32;
      } else {
        if (!stack.length) break;
        const o = stack.pop();
        if (o && o.visible !== false && !isActorRoot(o) && !(o.userData && (o.userData.fx || o.userData.charRig))) {
          visitNode(next, o);
          const ch = o.children;
          if (ch) for (let i = ch.length - 1; i >= 0; i--) stack.push(ch[i]);
        }
        n++;
      }
      if (n >= 32) { n = 0; if (performance.now() - t0 > ms) return; }
    }
    next.t = nowS();
    cur = next; next = null; stack = null; skipRoots = null; building = false;
    // Build per-geometry triangle grids lazily on first shot (same as mobile):
    // eager desktop queueing burned 6-11 ms/frame right after boot and while driving.
    if (!CBZ.isMobileDevice && lastShotT > 0) queueGrids(cur);
  }
  function nowS() { return (CBZ.now != null ? CBZ.now : performance.now()) / 1000; }
  // keep it fresh while shots are being fired; idle otherwise
  const tickFn = function () {
    const t = nowS();
    const hot = (t - lastShotT) < 20;
    const P = CBZ.player;
    if (CBZ.deviceClass === "phone" && cur && P && (P.driving || P._aircraft)) return;
    const drivingFast = !hot && P && (((CBZ.sight && CBZ.sight().speed) || 0) > 6 || (P.veh && Math.abs(P.veh.speed || P.veh.v || 0) > 6));
    if (drivingFast) return;
    // (the grids first: somebody waits for them, and until the new index is done the old one answers)
    if (wanted.length && stepGrids(hot ? SLICE_MS : 0.6)) return;
    if (building) { stepBuild(hot ? SLICE_MS : 0.6); return; }
    // (two minutes without a shot, half a minute when memory is short: the list lets go of what it names, and the grids go with it)
    if (cur && t - lastShotT > (CBZ.memory && CBZ.memory.tight ? 30 : 120) && !building) { cur = null; wanted = []; triGrids = new WeakMap(); STAMPS = new Uint32Array(0); return; }
    if (!cur) { if (hot && CBZ.scene && CBZ.game && CBZ.game.state === "playing") startBuild(); return; }
    if (hot && (t - cur.t > REFRESH || (P && P.pos && Math.max(Math.abs(P.pos.x - cur.x), Math.abs(P.pos.z - cur.z)) > REACH * 0.5))) startBuild();
  };
  if (CBZ.onAlways) CBZ.onAlways(54, tickFn);
  CBZ.surfaceIndexReset = function () { cur = null; next = null; stack = null; skipRoots = null; building = false; pendInst = null; };
  // tools / tests: build the whole index now
  CBZ.surfaceIndexBuildNow = function () { startBuild(); while (building) stepBuild(1e9); while (wanted.length) stepGrids(1e9); return cur ? cur.n : 0; };

  // ---- narrowphase ------------------------------------------------------
  // per-geometry triangle grid in LOCAL space over the two widest axes
  let triGrids = new WeakMap();
  // which triangles this query has tried (one that lies in several cells is met several times): one row for all the grids
  let STAMPS = new Uint32Array(0), stampN = 0;
  /* A triangle grid is built as a RESUMABLE job (count pass, then fill pass,
     a slice of triangles at a time), so the background tick can make the
     grids of the big meshes ahead of the first shot (a 338k-triangle range
     is ~50 ms in one go: never on the trigger). A query that meets a mesh
     whose grid is not finished finishes it there: small meshes, rarely. */
  function gridJob(g) {
    const pos = g.attributes.position;
    const idx = g.index ? g.index.array : null;
    const nt = idx ? (idx.length / 3) | 0 : (pos.count / 3) | 0;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox;
    const ext = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z];
    // the grid's two axes: the two widest
    let drop = 0; if (ext[1] < ext[drop]) drop = 1; if (ext[2] < ext[drop]) drop = 2;
    const a0 = drop === 0 ? 1 : 0, a1 = drop === 2 ? 1 : 2;
    const mins = [bb.min.x, bb.min.y, bb.min.z];
    const side = Math.max(1, Math.min(512, Math.ceil(Math.sqrt(nt / 3))));
    return {
      g: g, ver: pos.version, ready: false, phase: 0, cur: 0, nt: nt, side: side, a0: a0, a1: a1,
      m0: mins[a0], m1: mins[a1], c0: Math.max(1e-3, ext[a0] / side), c1: Math.max(1e-3, ext[a1] / side),
      counts: new Uint32Array(side * side + 1), ranges: new Int32Array(nt * 4), fill: null,
      start: null, list: null,
    };
  }
  // advance a job by up to `n` triangles; true when the grid is usable
  function stepJob(J, n) {
    const g = J.g, pos = g.attributes.position;
    const idx = g.index ? g.index.array : null;
    const isI = !!pos.isInterleavedBufferAttribute, arr = isI ? null : pos.array, st = pos.itemSize || 3;
    const P = function (v, ax) { return isI ? (ax === 0 ? pos.getX(v) : ax === 1 ? pos.getY(v) : pos.getZ(v)) : arr[v * st + ax]; };
    const side = J.side, a0 = J.a0, a1 = J.a1, ranges = J.ranges, counts = J.counts;
    const end = Math.min(J.nt, J.cur + n);
    if (J.phase === 0) {
      for (let t = J.cur; t < end; t++) {
        const va = idx ? idx[t * 3] : t * 3, vb = idx ? idx[t * 3 + 1] : t * 3 + 1, vc = idx ? idx[t * 3 + 2] : t * 3 + 2;
        const u0 = Math.min(P(va, a0), P(vb, a0), P(vc, a0)), u1 = Math.max(P(va, a0), P(vb, a0), P(vc, a0));
        const w0 = Math.min(P(va, a1), P(vb, a1), P(vc, a1)), w1 = Math.max(P(va, a1), P(vb, a1), P(vc, a1));
        const i0 = Math.max(0, Math.min(side - 1, Math.floor((u0 - J.m0) / J.c0))), i1 = Math.max(0, Math.min(side - 1, Math.floor((u1 - J.m0) / J.c0)));
        const j0 = Math.max(0, Math.min(side - 1, Math.floor((w0 - J.m1) / J.c1))), j1 = Math.max(0, Math.min(side - 1, Math.floor((w1 - J.m1) / J.c1)));
        ranges[t * 4] = i0; ranges[t * 4 + 1] = i1; ranges[t * 4 + 2] = j0; ranges[t * 4 + 3] = j1;
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) counts[i * side + j + 1]++;
      }
      J.cur = end;
      if (J.cur >= J.nt) {
        for (let i = 1; i < counts.length; i++) counts[i] += counts[i - 1];
        J.fill = counts.slice(0, side * side);
        J.list = new (J.nt > 65536 ? Uint32Array : Uint16Array)(counts[side * side]);
        J.phase = 1; J.cur = 0;
      }
      return false;
    }
    const fill = J.fill, list = J.list;
    for (let t = J.cur; t < end; t++) {
      for (let i = ranges[t * 4]; i <= ranges[t * 4 + 1]; i++) for (let j = ranges[t * 4 + 2]; j <= ranges[t * 4 + 3]; j++) list[fill[i * side + j]++] = t;
    }
    J.cur = end;
    if (J.cur < J.nt) return false;
    J.start = list.length > 65535 ? counts : new Uint16Array(counts); J.ranges = J.counts = J.fill = null; J.ready = true;
    return true;
  }
  function jobOf(g) {
    let J = triGrids.get(g);
    if (!J || J.ver !== g.attributes.position.version) { J = gridJob(g); triGrids.set(g, J); prof.grids++; }
    return J;
  }
  function triGridOf(g) {
    const J = jobOf(g);
    while (!J.ready) stepJob(J, 1e9);
    return J;
  }
  // the background: grids made ahead of any shot, for what the eye rests on (surfaceAhead), for what a patient query met,
  // and off the phone for every big mesh in the index
  let wanted = [];
  function queueGrids(ix) {
    const seen = new Set(), q = [];
    const add = function (e) {
      const g = e.o.geometry; if (!g || seen.has(g)) return; seen.add(g);
      // a disposed or attribute-less geometry (a mesh emptied after it was
      // indexed) has no triangles to grid; it threw here every frame
      if (!g.attributes || !g.attributes.position) return;
      // (a geometry emptied or disposed since it was indexed has no position:
      // it threw here and every grid of the rebuild went unqueued)
      const pos = g.attributes && g.attributes.position;
      if (!pos || onCard(pos) || onCard(g.index)) return;
      const nt = g.index ? (g.index.count / 3) | 0 : (pos.count / 3) | 0;
      if (nt > 4000) q.push(g);
    };
    for (let i = 0; i < ix.big.length; i++) add(ix.big[i]);
    ix.cells.forEach(function (a) { for (let i = 0; i < a.length; i++) add(a[i]); });
    wanted = q;
  }
  const trisOf = (g) => ((g.index ? g.index.count : g.attributes.position.count) / 3) | 0;
  // true: it worked at one
  function stepGrids(ms) {
    const t0 = performance.now(); let did = false;
    for (let n = wanted.length; n > 0; n--) {
      const g = wanted[0], here = g.attributes && g.attributes.position;
      // (its corners are being opened on the other thread: the next one meanwhile)
      if (here && folded(g) && (g._gridWait = (g._gridWait | 0) + 1) <= 90) { wanted.push(wanted.shift()); continue; }
      if (here && bindGeo(g) && trisOf(g) > BIG_TRIS) {
        const J = jobOf(g); did = true;
        while (!J.ready) { stepJob(J, CBZ.isMobileDevice ? 3000 : 20000); if (performance.now() - t0 > ms) return true; }
      }
      g._gridWait = 0; wanted.shift();
      if (performance.now() - t0 > ms) return true;
    }
    return did;
  }

  const _inv = new THREE.Matrix4(), _lo = new THREE.Vector3(), _ld = new THREE.Vector3();
  const _tp = new THREE.Vector3();
  const _mw = new THREE.Matrix4();
  // ray (local) vs one triangle; returns t along the LOCAL direction or -1
  // ray (local: _lo + t*_ld) vs triangle t of g, Moller-Trumbore on the raw
  // arrays (no Vector3 traffic: this is the hot loop). Returns t or -1 and
  // writes the (unnormalized) face normal into `out`.
  let RX = null, RS = 3, RI = null, RIL = 0, TA = 0, TB = 0, TC = 0;
  let LOX = 0, LOY = 0, LOZ = 0, LDX = 0, LDY = 0, LDZ = 0;
  let WOX = 0, WOY = 0, WOZ = 0, WDX = 0, WDY = 0, WDZ = 0;
  let _maxLocalT = 0;
  // (its corners lie packed small, core/heldpack.js: asked for from the other thread, open within a few pictures. Opened here at once
  // the wall of a street was 44 ms for a stray round)
  const lies = function (a) { const h = a && (a.isInterleavedBufferAttribute ? a.data : a); return !!(h && h._cbzZ && CBZ.held && !CBZ.held.want(h)); };
  const folded = function (g) { const a = lies(g.attributes.position), b = lies(g.index); return a || b; };
  function bindGeo(g) {
    const pos = g.attributes.position;
    if (!pos || onCard(pos) || onCard(g.index)) return false;
    if (pos.isInterleavedBufferAttribute) { RX = pos.data.array; RS = pos.data.stride; RIL = pos.offset | 0; }
    else { RX = pos.array; RS = pos.itemSize || 3; RIL = 0; }
    RI = g.index ? g.index.array : null;
    return !!(RX && RX.length);
  }
  function triT(g, t, side, out) {
    prof.tri++;
    let ia, ib, ic;
    const t3 = t * 3;
    if (RI) { ia = RI[t3]; ib = RI[t3 + 1]; ic = RI[t3 + 2]; } else { ia = t3; ib = t3 + 1; ic = t3 + 2; }
    TA = ia; TB = ib; TC = ic;
    ia = ia * RS + RIL; ib = ib * RS + RIL; ic = ic * RS + RIL;
    const ax = RX[ia], ay = RX[ia + 1], az = RX[ia + 2];
    const e1x = RX[ib] - ax, e1y = RX[ib + 1] - ay, e1z = RX[ib + 2] - az;
    const e2x = RX[ic] - ax, e2y = RX[ic + 1] - ay, e2z = RX[ic + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    let DdN = LDX * nx + LDY * ny + LDZ * nz, sign;
    if (DdN > 0) { if (side === THREE.FrontSide) return -1; sign = 1; }
    else if (DdN < 0) { if (side === THREE.BackSide) return -1; sign = -1; DdN = -DdN; }
    else return -1;
    const qx = LOX - ax, qy = LOY - ay, qz = LOZ - az;
    const QdN = -sign * (qx * nx + qy * ny + qz * nz);
    if (QdN < 0 || QdN > DdN * _maxLocalT) return -1;
    // d . (q x e2)
    const DdQxE2 = sign * (LDX * (qy * e2z - qz * e2y) + LDY * (qz * e2x - qx * e2z) + LDZ * (qx * e2y - qy * e2x));
    if (DdQxE2 < 0 || DdQxE2 > DdN) return -1;
    // d . (e1 x q)
    const DdE1xQ = sign * (LDX * (e1y * qz - e1z * qy) + LDY * (e1z * qx - e1x * qz) + LDZ * (e1x * qy - e1y * qx));
    if (DdE1xQ < 0 || DdQxE2 + DdE1xQ > DdN) return -1;
    out.set(nx, ny, nz);
    return QdN / DdN;
  }
  const _tmpC = new THREE.Vector3();

  // best-so-far, in WORLD distance along the normalized world ray
  const best = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), object: null, material: null, instanceId: -1, face: { a: 0, b: 0, c: 0, materialIndex: 0, normal: new THREE.Vector3() } };
  let haveBest = false;
  const _O = new THREE.Vector3(), _D = new THREE.Vector3(), _wp = new THREE.Vector3(), _ln = new THREE.Vector3();

  function groupMatAt(g, t) {
    const gs = g.groups;
    if (!gs || !gs.length) return 0;
    const i3 = t * 3;
    for (let i = 0; i < gs.length; i++) if (i3 >= gs[i].start && i3 < gs[i].start + gs[i].count) return gs[i].materialIndex || 0;
    return 0;
  }
  function accept(o, inst, mw, tLocalHitPoint, localN, matIdx, far, fa, fb, fc) {
    _wp.copy(tLocalHitPoint).applyMatrix4(mw);
    const d = _wp.distanceTo(_O);
    if (d < 0.02 || d > far || (haveBest && d >= best.distance)) return false;
    const m = matOf(o, matIdx);
    if (!solidMat(m)) return false;
    haveBest = true;
    best.distance = d; best.point.copy(_wp); best.object = o; best.material = m; best.instanceId = inst;
    _m3.getNormalMatrix(mw);
    best.normal.copy(localN).applyMatrix3(_m3).normalize();
    if (best.normal.dot(_D) > 0) best.normal.negate();
    best.face.materialIndex = matIdx; best.face.normal.copy(best.normal);
    best.face.a = fa | 0; best.face.b = fb | 0; best.face.c = fc | 0;
    return true;
  }
  const _m3 = new THREE.Matrix3();

  /* SOMEBODY ELSE'S ROUND CAN WAIT. A mesh nobody has shot at yet has no grid, and the
     round that met it made the whole of it: 42 ms in one step for a stray bullet down the
     street, on a phone (2026-12-22). A `soft` query looks past such a mesh for now (the
     caller has the plain wall behind it) and leaves it on the list; the grid is made a
     slice a frame, and from then on every round finds it. Your own shot never waits. */
  let soft = false;
  function wantGrid(g) { if (wanted.indexOf(g) < 0) wanted.push(g); }
  function testEntry(ent, far) {
    const o = ent.o;
    const g = o.geometry;
    if (!g || !g.attributes || !g.attributes.position) return;
    if (soft && folded(g)) { wantGrid(g); CBZ.surfaceHit.passed = true; return; }
    if (ent.inst >= 0) { if (ent.inst >= o.count) return; o.getMatrixAt(ent.inst, _mw); _mw.premultiply(o.matrixWorld); }
    else _mw.copy(o.matrixWorld);
    if (!bindGeo(g)) return;
    _inv.copy(_mw).invert();
    _lo.copy(_O).applyMatrix4(_inv);
    _ld.copy(_D).transformDirection(_inv);   // normalized local dir
    LOX = _lo.x; LOY = _lo.y; LOZ = _lo.z;
    LDX = _ld.x; LDY = _ld.y; LDZ = _ld.z;
    const me = _mw.elements;
    const sc = Math.hypot(
      me[0] * LDX + me[4] * LDY + me[8] * LDZ,
      me[1] * LDX + me[5] * LDY + me[9] * LDZ,
      me[2] * LDX + me[6] * LDY + me[10] * LDZ
    );
    const invSc = sc > 1e-9 ? 1 / sc : 0;
    const m0 = matOf(o, 0);
    const side = (m0 && m0.side) || THREE.FrontSide;
    const nt = g.index ? (g.index.count / 3) | 0 : (g.attributes.position.count / 3) | 0;
    const farL = invSc > 0 ? ((haveBest ? best.distance : far) * invSc * 1.0001 + 1e-4) : (far * 4 + 10);
    _maxLocalT = farL;
    if (nt <= BIG_TRIS) {
      for (let t = 0; t < nt; t++) {
        const tl = triT(g, t, side, _ln);
        if (tl < 0 || tl > _maxLocalT) continue;
        _tp.set(LOX + LDX * tl, LOY + LDY * tl, LOZ + LDZ * tl);
        if (accept(o, ent.inst, _mw, _tp, _ln, groupMatAt(g, t), far, TA, TB, TC) && invSc > 0) {
          _maxLocalT = best.distance * invSc * 1.0001 + 1e-4;
        }
      }
      return;
    }
    if (soft && !jobOf(g).ready) { wantGrid(g); CBZ.surfaceHit.passed = true; return; }          // (passed: there was something here nobody can speak for yet)
    const tg = triGridOf(g);
    if (STAMPS.length < tg.nt) STAMPS = new Uint32Array(tg.nt);
    stampN = (stampN + 1) >>> 0;
    if (stampN === 0) { STAMPS.fill(0); stampN = 1; }
    // 2D DDA in the grid's (a0, a1) plane over the local segment [0, farL]
    const ou = tg.a0 === 0 ? LOX : tg.a0 === 1 ? LOY : LOZ;
    const ow = tg.a1 === 0 ? LOX : tg.a1 === 1 ? LOY : LOZ;
    const du = tg.a0 === 0 ? LDX : tg.a0 === 1 ? LDY : LDZ;
    const dw = tg.a1 === 0 ? LDX : tg.a1 === 1 ? LDY : LDZ;
    const side2 = tg.side;
    // clip the segment to the grid rect
    let t0 = 0, t1 = farL;
    const u0 = tg.m0, u1 = tg.m0 + tg.c0 * side2, w0 = tg.m1, w1 = tg.m1 + tg.c1 * side2;
    const adu = du < 0 ? -du : du, adw = dw < 0 ? -dw : dw;
    if (adu < 1e-12) { if (ou < u0 || ou > u1) return; }
    else { let a = (u0 - ou) / du, b = (u1 - ou) / du; if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
    if (adw < 1e-12) { if (ow < w0 || ow > w1) return; }
    else { let a = (w0 - ow) / dw, b = (w1 - ow) / dw; if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
    if (t0 > t1) return;
    let ci = Math.max(0, Math.min(side2 - 1, Math.floor((ou + du * t0 - u0) / tg.c0)));
    let cj = Math.max(0, Math.min(side2 - 1, Math.floor((ow + dw * t0 - w0) / tg.c1)));
    const si = du > 0 ? 1 : -1, sj = dw > 0 ? 1 : -1;
    const tdI = adu > 1e-12 ? tg.c0 / adu : Infinity;
    const tdJ = adw > 1e-12 ? tg.c1 / adw : Infinity;
    let tmI = adu > 1e-12 ? ((u0 + (ci + (du > 0 ? 1 : 0)) * tg.c0) - ou) / du : Infinity;
    let tmJ = adw > 1e-12 ? ((w0 + (cj + (dw > 0 ? 1 : 0)) * tg.c1) - ow) / dw : Infinity;
    const tgStart = tg.start, tgList = tg.list, tgStamps = STAMPS, tgStamp = stampN;
    let guard = 0;
    for (;;) {
      const c = ci * side2 + cj;
      const cEnd = tgStart[c + 1];
      for (let k = tgStart[c]; k < cEnd; k++) {
        const t = tgList[k];
        if (tgStamps[t] === tgStamp) continue;
        tgStamps[t] = tgStamp;
        const tl = triT(g, t, side, _ln);
        if (tl < 0 || tl > _maxLocalT) continue;
        _tp.set(LOX + LDX * tl, LOY + LDY * tl, LOZ + LDZ * tl);
        if (accept(o, ent.inst, _mw, _tp, _ln, groupMatAt(g, t), far, TA, TB, TC) && invSc > 0) {
          _maxLocalT = best.distance * invSc * 1.0001 + 1e-4;
        }
      }
      // a hit inside this cell ends the walk (cells further along are further away)
      const tExit = tmI < tmJ ? tmI : tmJ;
      if (haveBest && (invSc > 0 ? tExit * sc >= best.distance : (best.object === o && (_tp.set(LOX + LDX * tExit, LOY + LDY * tExit, LOZ + LDZ * tExit), _wp.copy(_tp).applyMatrix4(_mw), _wp.distanceTo(_O) >= best.distance)))) return;
      if (tExit > t1 || ++guard > 4 * side2 + 4) return;
      if (tmI < tmJ) { tmI += tdI; ci += si; if (ci < 0 || ci >= side2) return; }
      else { tmJ += tdJ; cj += sj; if (cj < 0 || cj >= side2) return; }
    }
  }

  function stillThere(ent) {
    const o = ent.o;
    if (!o.parent) return false;
    const e = o.matrixWorld.elements;
    if (Math.abs(e[12] - ent.tx) > 0.01 || Math.abs(e[13] - ent.ty) > 0.01 || Math.abs(e[14] - ent.tz) > 0.01) return false;
    // still visible & attached to the scene
    let p = o;
    for (let d = 0; p && d < 64; d++) { if (p.visible === false) return false; if (p === CBZ.scene) return true; p = p.parent; }
    return false;
  }
  function slabHit(ent, ox, oy, oz, dx, dy, dz, far, pad) {
    let tmin = 0, tmax = far, t1, t2, s;
    if (Math.abs(dx) < 1e-12) { if (ox < ent.minX - pad || ox > ent.maxX + pad) return false; }
    else { t1 = (ent.minX - pad - ox) / dx; t2 = (ent.maxX + pad - ox) / dx; if (t1 > t2) { s = t1; t1 = t2; t2 = s; } if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return false; }
    if (Math.abs(dy) < 1e-12) { if (oy < ent.minY - pad || oy > ent.maxY + pad) return false; }
    else { t1 = (ent.minY - pad - oy) / dy; t2 = (ent.maxY + pad - oy) / dy; if (t1 > t2) { s = t1; t1 = t2; t2 = s; } if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return false; }
    if (Math.abs(dz) < 1e-12) { if (oz < ent.minZ - pad || oz > ent.maxZ + pad) return false; }
    else { t1 = (ent.minZ - pad - oz) / dz; t2 = (ent.maxZ + pad - oz) / dz; if (t1 > t2) { s = t1; t1 = t2; t2 = s; } if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return false; }
    return true;
  }
  let qStamp = 0;
  const prof = { ent: 0, slab: 0, tri: 0, grids: 0 };
  CBZ.surfaceHitProf = function (reset) { const r = Object.assign({}, prof); if (reset) for (const k in prof) prof[k] = 0; return r; };
  function consider(ent, far) {
    if (ent.stamp === qStamp) return;
    ent.stamp = qStamp; prof.ent++;
    if (!slabHit(ent, WOX, WOY, WOZ, WDX, WDY, WDZ, haveBest ? best.distance : far, 0.02)) return;
    prof.slab++;
    if (!stillThere(ent)) return;
    testEntry(ent, far);
  }

  // the line from now on: to everybody it may meet in turn, the nearest cells first
  function along(ox, oy, oz, dx, dy, dz, far, each) {
    const l = Math.hypot(dx, dy, dz);
    WOX = ox; WOY = oy; WOZ = oz;
    WDX = dx / l; WDY = dy / l; WDZ = dz / l;
    _O.set(WOX, WOY, WOZ); _D.set(WDX, WDY, WDZ);
    haveBest = false;
    qStamp = (qStamp + 1) >>> 0;
    const big = cur.big;
    for (let i = 0; i < big.length; i++) each(big[i], far);
    // DDA over the XZ cells the segment crosses (cells nearest first)
    const adx = Math.abs(WDX), adz = Math.abs(WDZ);
    let cx = Math.floor(ox / CELL), cz = Math.floor(oz / CELL);
    const sx = WDX > 0 ? 1 : -1, sz = WDZ > 0 ? 1 : -1;
    const tdx = adx > 1e-9 ? CELL / adx : Infinity, tdz = adz > 1e-9 ? CELL / adz : Infinity;
    let tmx = adx > 1e-9 ? ((WDX > 0 ? (cx + 1) * CELL - ox : ox - cx * CELL) / adx) : Infinity;
    let tmz = adz > 1e-9 ? ((WDZ > 0 ? (cz + 1) * CELL - oz : oz - cz * CELL) / adz) : Infinity;
    let t = 0, guard = 0;
    while (t <= far && guard++ < 512) {
      const a = cur.cells.get(key(cx, cz));
      if (a) for (let i = 0; i < a.length; i++) each(a[i], far);
      const tn = Math.min(tmx, tmz);
      if (haveBest && best.distance <= tn) break;     // nothing in a later cell can be nearer
      if (tmx < tmz) { t = tmx; tmx += tdx; cx += sx; } else { t = tmz; tmz += tdz; cz += sz; }
    }
  }

  /* THE QUERY. Returns the pooled `best` or null. */
  // (patient: a mesh without a grid is passed over, and gets one: see SOMEBODY ELSE'S ROUND)
  CBZ.surfaceHit = function (ox, oy, oz, dx, dy, dz, far, patient) {
    soft = !!patient; CBZ.surfaceHit.passed = false;
    lastShotT = nowS();
    if (!cur) { CBZ.surfaceHit.passed = true; if (!building) startBuild(); return null; }   // first shot of a session: the index is on its way
    if (!(Math.hypot(dx, dy, dz) > 1e-9) || !(far > 0)) return null;
    along(ox, oy, oz, dx, dy, dz, far, consider);
    return haveBest ? best : null;
  };

  /* THE EYE GOES BEFORE THE ROUND. Your own shot never waits, so it made every grid that was not there: up to 6 ms at
     the trigger. With a gun out, whatever lies on the line of sight (within a step of it) is asked for now, and made a
     slice a frame. Only boxes are looked at here. */
  const AHEAD = 0.6;
  function askFor(ent, far) {
    if (ent.stamp === qStamp) return;
    ent.stamp = qStamp;
    const g = ent.o.geometry;
    if (!g || !g.attributes || !g.attributes.position || !slabHit(ent, WOX, WOY, WOZ, WDX, WDY, WDZ, far, AHEAD)) return;
    if (onCard(g.attributes.position) || onCard(g.index) || !stillThere(ent)) return;
    if (folded(g)) { wantGrid(g); return; }
    const J = trisOf(g) > BIG_TRIS ? triGrids.get(g) : null;
    if (trisOf(g) > BIG_TRIS && !(J && J.ready && J.ver === g.attributes.position.version)) wantGrid(g);
  }
  CBZ.surfaceAhead = function (o, d, far) {
    lastShotT = nowS();
    if (!cur) { if (!building) startBuild(); return; }
    along(o.x, o.y, o.z, d.x, d.y, d.z, Math.min(far, REACH), askFor);
  };
  /* ---- what the struck surface IS ------------------------------------------
     surfaceHitColor: the real colour at the hit (material x vertex colour x
     instance colour; undefined when a texture carries it). surfaceHitKind: for
     GROUND (a floor-facing face, or a terrain / street mesh) the debris.js kind a
     round kicks out of it - asphalt, concrete, dirt (grass is planted in dirt),
     sand; null for everything else, which debris.js classifies by material. */
  const _hc = new THREE.Color(), _hsl = { h: 0, s: 0, l: 0 };
  CBZ.surfaceHitColor = function (h) {
    const o = h && h.object, m = h && h.material;
    if (!o || !m || !m.color) return undefined;
    _hc.copy(m.color);
    const ca = o.geometry && o.geometry.attributes && o.geometry.attributes.color;
    const f = h.face;
    // (its colours are on the card alone, core/batch.js: reading three of them brings the whole
    // street's back and waits for the card, in the frame of the shot. Then nobody knows: the kind
    // of ground and the material say what flies)
    if (m.vertexColors && onCard(ca)) return undefined;
    if (m.vertexColors && ca && f && ca.array && ca.array.length && Math.max(f.a, f.b, f.c) < ca.count) {
      _hc.r *= (ca.getX(f.a) + ca.getX(f.b) + ca.getX(f.c)) / 3;
      _hc.g *= (ca.getY(f.a) + ca.getY(f.b) + ca.getY(f.c)) / 3;
      _hc.b *= (ca.getZ(f.a) + ca.getZ(f.b) + ca.getZ(f.c)) / 3;
    }
    if (o.isInstancedMesh && o.instanceColor && o.instanceColor.array && h.instanceId != null && h.instanceId >= 0 && h.instanceId < o.instanceColor.count) {
      const ic = o.instanceColor;
      _hc.r *= ic.getX(h.instanceId); _hc.g *= ic.getY(h.instanceId); _hc.b *= ic.getZ(h.instanceId);
    }
    if (m.map && !(m.vertexColors && ca)) return undefined;
    return _hc.getHex();
  };
  const GROUND_NAME = /surface|ground|road|street|asphalt|lot|footway|kerb|curb|paving|pavement|tactile|paint|grime|junction|quay|trail|deck|shoulder|plaza|path|terrain|earth|field|lawn|grass|sand|beach|dirt/i;
  CBZ.surfaceHitKind = function (h, color) {
    const o = h && h.object, m = h && h.material;
    if (!o) return null;
    const up = h.normal ? h.normal.y > 0.65 : false;
    const u = o.userData || {};
    // street furniture rides the terrain flag too: a trunk, a mast, a grate is
    // what its material says, never "ground"
    if (u.streetHardware || u.worldDetail || /street-hw-|hydrant|grate|mast|pole|trunk|bench|bin\b/i.test(o.name || "")) return null;
    if (!(u.terrain || GROUND_NAME.test(o.name || ""))) return null;
    const nm = (o.name || "") + " " + ((m && m.name) || "");
    // the road shader's own lane attribute, or lane paint lying on it: asphalt
    if (o.geometry && o.geometry.attributes && o.geometry.attributes.asphaltLane) return "asphalt";
    if (o.userData && o.userData.roadPaint) return "asphalt";
    // the lot ground is a painted splat (city/cityground.js): ask what is there
    if (/lot-ground/.test(o.name || "") && CBZ.cityGround && CBZ.cityGround.surfaceAt && h.point) {
      let w = null;
      try { w = CBZ.cityGround.surfaceAt(h.point.x, h.point.z); } catch (e) { w = null; }
      if (w) {
        const soil = w.grass + w.earth, conc = Math.max(0, 1 - soil - w.asphalt - w.pavers);
        if (soil >= w.asphalt && soil >= w.pavers && soil >= conc) return "dirt";
        if (w.asphalt >= w.pavers && w.asphalt >= conc) return "asphalt";
        return "concrete";                                  // pavers and poured slabs
      }
    }
    if (/sand|beach/i.test(nm)) return "sand";
    if (/grass|lawn|field|earth|dirt|trail|forest|farmland/i.test(nm)) return "dirt";
    if (color === undefined) color = CBZ.surfaceHitColor(h);
    if (color != null) {
      _hc.setHex(color); _hc.getHSL(_hsl);
      if (_hsl.s > 0.14 && _hsl.h > 0.16 && _hsl.h < 0.45) return "dirt";              // planted / grass ground
      if (_hsl.s > 0.22 && _hsl.h >= 0.06 && _hsl.h <= 0.16 && _hsl.l > 0.42) return "sand";
      if (_hsl.s > 0.22 && _hsl.h >= 0.03 && _hsl.h < 0.16) return "dirt";
      if (_hsl.l < 0.32) return "asphalt";
      return "concrete";
    }
    if (/footway|kerb|curb|paving|pavement|tactile|quay|granite|plaza|deck/i.test(nm)) return "concrete";
    if (/road|street|asphalt|junction|shoulder|surface/i.test(nm)) return "asphalt";
    return up ? "concrete" : null;
  };
  CBZ.surfaceIndexStats = function () { return cur ? { entries: cur.n, cells: cur.cells.size, big: cur.big.length, age: nowS() - cur.t, building } : { entries: 0, building }; };
})();
