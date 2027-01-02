/* ============================================================
   world/detail_kit.js — THE WORLD-DRESSING TOOLKIT (layer 1 of 5).

   WHY THIS EXISTS
   ---------------
   This file is the shared machinery for four legacy dressing passes
   (utility_lines, street_furniture, world_grime, building_dress). Bare
   surfaces are now intentional by default: repeated poles, litter, crates
   and facade fittings are available only as an explicit opt-in layer.

   THE PERFORMANCE CONTRACT (read before adding anything)
   ------------------------------------------------------
   The engine is DRAW-CALL bound, not triangle bound (core/batch.js:6 —
   ~60k tris but ~2200 calls pre-batching). These passes add ~10k props.
   That is only survivable because EVERY repeated prop goes through one
   of exactly two primitives here:

     • Batch      — one THREE.InstancedMesh per PROP TYPE for the whole
                    world. core/batch.js:411 skips InstancedMesh, so it
                    stays exactly ONE draw call no matter the count.
                    A prop's sub-parts (pole + crossarm + insulators…)
                    are merged into ONE prototype geometry with baked
                    VERTEX COLOURS, so a multi-coloured prop is still a
                    single instanced draw.
     • Sheet      — one merged non-indexed triangle soup per SURFACE
                    CLASS (ground decals, wires, wall grime). Also one
                    draw call, and because it is built non-indexed with
                    a per-item vertex ledger we can scale it live with
                    geometry.setDrawRange().

   Both primitives are QUALITY-TIERED at runtime: every batch/sheet
   registers a density class and CBZ.onQualityChange shrinks
   InstancedMesh.count / geometry.drawRange. Tier 0 renders none of the
   decorative classes at all.

   THE DETERMINISM CONTRACT
   ------------------------
   Placement is WORLD GENERATION: byte-identical per seed across clients
   (multiplayer). Nothing here ever calls Math.random, and nothing draws
   on city.rng (order-fragile — an extra draw would reflow every sibling
   module's content). All variation comes from CBZ.hash01(x, z, salt),
   the order-independent position hash.

   Quality tier is a per-CLIENT value, so it may NEVER change what gets
   generated — only what gets DRAWN. That is why colliders are attached
   exclusively to the "solid" density class, which is always built at
   full count on every tier. Two players on different GPUs collide with
   exactly the same world.

   THE HOOK
   --------
   city/world.js calls CBZ.cityProps(city) at the end of buildCity()
   (world.js:934), after buildings, after the island/biome landmasses,
   with city.lots / city.roads / city.streetProps all populated. We WRAP
   that function (never edit it) and run every registered pass right
   after the original returns — so we can see, and avoid, every prop
   props.js already placed. Wrapper markers are copied forward per the
   house rule in CLAUDE.md.

   Flags (all one-line reverts, all URL-overridable as ?cfg_NAME=0):
     DETAIL_WORLD_V1        master switch for the whole dressing layer
     DETAIL_DENSITY         global density multiplier (1 = authored)
     DETAIL_UTILITY_LINES   poles / transformers / catenary wires
     DETAIL_STREET_FURNITURE signs / bollards / bins / alley junk
     DETAIL_GROUND_GRIME    kerb paint / cracks / puddles / tyre marks
     DETAIL_BUILDING_DRESS  rooftop plant / AC / awnings / wall stains
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const CFG = CBZ.CONFIG || (CBZ.CONFIG = {});

  // The dressing layer is opt-in. Empty space is intentional; thousands of
  // utility poles, bins, crates, bollards, litter and facade fittings do not
  // become detail just because they are batched cheaply.
  if (CFG.DETAIL_WORLD_V1 == null) CFG.DETAIL_WORLD_V1 = false;
  // DETAIL_DENSITY — global multiplier on every authored count. 0.5 halves
  // the whole layer without touching a single pass. Revert = 1.
  if (CFG.DETAIL_DENSITY == null) CFG.DETAIL_DENSITY = 1;
  // Per-pass switches so a single bad layer can be killed without losing the
  // other four. Each defaults ON; ?cfg_DETAIL_<PASS>=0 disables just that one.
  if (CFG.DETAIL_UTILITY_LINES == null) CFG.DETAIL_UTILITY_LINES = true;
  if (CFG.DETAIL_STREET_FURNITURE == null) CFG.DETAIL_STREET_FURNITURE = true;
  if (CFG.DETAIL_GROUND_GRIME == null) CFG.DETAIL_GROUND_GRIME = true;
  if (CFG.DETAIL_BUILDING_DRESS == null) CFG.DETAIL_BUILDING_DRESS = true;
  // DETAIL_AIR_LOD — see AERIAL LOD below. One-line revert to always-drawn.
  if (CFG.DETAIL_AIR_LOD == null) CFG.DETAIL_AIR_LOD = true;

  const DK = CBZ.detailKit = CBZ.detailKit || {};

  // =====================================================================
  //  DETERMINISM PRIMITIVES
  // =====================================================================
  // Everything positional derives from CBZ.hash01 (order-independent, quantised
  // to decimetres, folded with WORLD_SEED). The tiny fallbacks keep the module
  // usable if seed.js ever fails to load — they are still pure functions of
  // position, never Math.random.
  DK.h01 = function (x, z, salt) {
    if (CBZ.hash01) return CBZ.hash01(x, z, salt);
    const n = Math.sin(x * 127.1 + z * 311.7 + (salt || 0) * 0.017) * 43758.5453;
    return n - Math.floor(n);
  };
  // signed [-1,1]
  DK.h11 = function (x, z, salt) { return DK.h01(x, z, salt) * 2 - 1; };
  // deterministic pick from a list AT a place
  DK.hpick = function (list, x, z, salt) {
    if (!list || !list.length) return null;
    return list[Math.min(list.length - 1, (DK.h01(x, z, salt) * list.length) | 0)];
  };
  // gate: true with probability p, keyed to a place
  DK.hgate = function (x, z, salt, p) { return DK.h01(x, z, salt) < p; };

  // =====================================================================
  //  QUALITY TIERS — what gets DRAWN, never what gets BUILT
  // =====================================================================
  // Three density classes:
  //   solid — carries colliders. ALWAYS full count on every tier, or two
  //           clients on different GPUs would disagree about physics.
  //   decor — mid-size visual mass (rooftop plant, wires, dumpsters, signs).
  //   fine  — small grain (litter, stains, small decals). First to go.
  // Tier 0 is the emergency tier (it even kills the sun's shadow pass,
  // core/quality.js:235) so it gets none of the decorative layer at all.
  const TIER_DENSITY = [
    { decor: 0.00, fine: 0.00 },   // 0 Fastest
    { decor: 0.34, fine: 0.14 },   // 1 Fast
    { decor: 0.66, fine: 0.44 },   // 2 Balanced
    { decor: 0.90, fine: 0.78 },   // 3 High
    { decor: 1.00, fine: 1.00 },   // 4 Best
  ];
  const scalables = [];            // {apply(density)} — batches + sheets
  let tierApplied = -1;

  /* ------------------------------------------------------------------
     AERIAL LOD — THE FITTINGS MUST NOT OUTLIVE THE WALLS THEY ARE BOLTED TO.

     Every batch and sheet in this file is ONE InstancedMesh (or one merged
     soup) per prop type FOR THE WHOLE WORLD, `frustumCulled = false`,
     `userData.dynamic = true` — deliberately, because a world-spanning pool
     cannot be dropped wholesale and one always-submitted draw is the right
     trade. The consequence nobody had priced: core/farcull.js culls a distant
     building's SHELL (its group, and core/batch.js's merged walls) and
     replaces it with a solid box proxy, but it cannot cull one building's
     share of a world pool. So past the cull radius the walls go and the
     FITTINGS STAY — fire escapes, downpipes, roof plant, aerials, window AC
     units, wall grime — standing proud of a box that is 4% narrower than the
     facade they were bolted to. That is the owner's ghost: "the EXACT metal
     frames from those TWO CITIES TOGETHER". It reads as both cities at once
     because these pools span both cities (and everything else) BY DESIGN —
     one mesh, one draw, the whole world in it.

     THE GATE IS ALTITUDE, and the two numbers are derived, not tasted:
       • it must sit ABOVE every rotorcraft posture, because this file's own
         header promises roof plant "from every window and every helicopter"
         and city/aircraft.js flies SEARCH at 150 m AGL / ENGAGED at 85 m.
       • it must sit BELOW aeroplane cruise, which is where the ghost is seen.
       • and by then the fittings are speckle anyway: a 2 m fire escape at
         320 m subtends 2/320 rad, about 6 px on a 1080-line 60° view, and
         4 px at the 563 m the owner was flying. Speckle with no wall behind
         it is a ghost; speckle with a wall behind it was never worth a draw.
     80 m of hysteresis (engage 320, release 240) so a climb or a descent
     cannot flap the layer — the flicker half of the same bug.

     ONLY `decor` and `fine` are gated. `solid` carries this file's colliders
     and is full count on every tier by contract: two clients on different
     GPUs — or one client at two altitudes — must collide with the same world.
  ------------------------------------------------------------------ */
  const AIR_ON = 320, AIR_OFF = 240;
  let aloft = false;
  function airFactor() { return (CFG.DETAIL_AIR_LOD === false || !aloft) ? 1 : 0; }

  function densityFor(cls, q) {
    if (cls === "solid") return 1;
    const row = TIER_DENSITY[Math.max(0, Math.min(TIER_DENSITY.length - 1, q | 0))];
    return (cls === "fine" ? row.fine : row.decor) * airFactor();
  }
  function applyTier(q) {
    tierApplied = q | 0;
    for (let i = 0; i < scalables.length; i++) {
      try { scalables[i].apply(densityFor(scalables[i].cls, tierApplied)); } catch (e) { /* one bad batch never kills the rest */ }
    }
  }
  if (CBZ.onQualityChange) CBZ.onQualityChange(function (q) { applyTier(q); });
  else tierApplied = 4;

  // 4 Hz on the WALL clock (core/farcull.js's reasoning: game dt is clamped,
  // so a dt-accumulated poll degrades on exactly the machines that need it).
  // Costs one height query per quarter-second and re-writes instance COUNTS
  // only on a state change — never per frame.
  let _airAt = 0;
  if (CBZ.onAlways) CBZ.onAlways(3.7, function () {
    if (CFG.DETAIL_AIR_LOD === false) { if (aloft) { aloft = false; applyTier(DK.currentTier()); } return; }
    const now = (typeof performance !== "undefined" ? performance.now() : Date.now());
    if (now - _airAt < 250) return;
    _airAt = now;
    const P = CBZ.player && CBZ.player.pos;
    if (!P || !Number.isFinite(P.y)) return;
    let gy = 0;
    try { gy = DK.groundY(P.x, P.z) || 0; } catch (e) { gy = 0; }
    const agl = P.y - gy;
    const next = aloft ? (agl > AIR_OFF) : (agl > AIR_ON);
    if (next === aloft) return;
    aloft = next;
    applyTier(DK.currentTier());
  });

  // Pure read for the gate: is the decorative layer currently suppressed, and
  // at what height did it decide that.
  DK.airLOD = function () { return { aloft: aloft, on: AIR_ON, off: AIR_OFF, enabled: CFG.DETAIL_AIR_LOD !== false }; };
  DK.currentTier = function () { return tierApplied < 0 ? (CBZ.qualityLevel != null ? CBZ.qualityLevel : 2) : tierApplied; };

  // The AUTHORED count multiplier. Note this is NOT the tier scale — it is a
  // build-time knob the owner can turn, and it is identical on every client.
  DK.densityMul = function () {
    const v = +CFG.DETAIL_DENSITY;
    return Number.isFinite(v) && v >= 0 ? v : 1;
  };
  DK.count = function (n) { return Math.max(0, Math.round(n * DK.densityMul())); };

  // =====================================================================
  //  GEOMETRY: PROTOTYPE BUILDER (many parts → one vertex-coloured geometry)
  // =====================================================================
  const _m4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _v3 = new THREE.Vector3();
  const _s3 = new THREE.Vector3();
  const _col = new THREE.Color();

  function prepPart(geo, color, x, y, z, rx, ry, rz) {
    // Non-indexed + a uniform attribute set (position/normal/color) is what
    // mergeBufferGeometries demands; uv is dropped because none of these
    // prototypes are textured (textured materials would also opt the mesh out
    // of every merge path in core/batch.js:171).
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (g.attributes.uv) g.deleteAttribute("uv");
    if (g.attributes.uv2) g.deleteAttribute("uv2");
    _e.set(rx || 0, ry || 0, rz || 0);
    _q.setFromEuler(_e);
    _v3.set(x || 0, y || 0, z || 0);
    _s3.set(1, 1, 1);
    _m4.compose(_v3, _q, _s3);
    g.applyMatrix4(_m4);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    _col.setHex(color == null ? 0xffffff : color);
    for (let i = 0; i < n; i++) { arr[i * 3] = _col.r; arr[i * 3 + 1] = _col.g; arr[i * 3 + 2] = _col.b; }
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return g;
  }

  function Proto() { this.parts = []; }
  Proto.prototype.add = function (geo, color, x, y, z, rx, ry, rz) {
    this.parts.push(prepPart(geo, color, x, y, z, rx, ry, rz));
    return this;
  };
  Proto.prototype.box = function (w, h, d, color, x, y, z, rx, ry, rz) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  };
  Proto.prototype.cyl = function (rt, rb, h, seg, color, x, y, z, rx, ry, rz) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg || 8), color, x, y, z, rx, ry, rz);
  };
  Proto.prototype.cone = function (r, h, seg, color, x, y, z, rx, ry, rz) {
    return this.add(new THREE.ConeGeometry(r, h, seg || 8), color, x, y, z, rx, ry, rz);
  };
  Proto.prototype.sphere = function (r, wseg, hseg, color, x, y, z) {
    return this.add(new THREE.SphereGeometry(r, wseg || 8, hseg || 6), color, x, y, z);
  };
  // CHAMFERED BOX: a box whose twelve edges carry a flat bevel `b` wide. The
  // bevel is what catches light on a real cabinet/housing edge and is most of
  // the difference between "a steel box" and "a box primitive" at street range.
  // 44 tris (a plain box is 12). Centred like BoxGeometry.
  Proto.prototype.cbox = function (w, h, d, b, color, x, y, z, rx, ry, rz) {
    b = Math.max(0.001, Math.min(b, w * 0.45, h * 0.45, d * 0.45));
    const s = new THREE.Shape();
    const hw = w / 2 - b, hh = h / 2 - b;
    s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.lineTo(-hw, -hh);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, steps: 1, curveSegments: 1 });
    g.translate(0, 0, -(d - 2 * b) / 2);
    return this.add(g, color, x, y, z, rx, ry, rz);
  };
  // LATHE: a turned profile [[r, y], ...] bottom to top, about local Y. The
  // insulator skirt, the bollard dome, the transformer lid.
  Proto.prototype.lathe = function (pts, seg, color, x, y, z, rx, ry, rz) {
    const v = pts.map(function (p) { return new THREE.Vector2(Math.max(0, p[0]), p[1]); });
    return this.add(new THREE.LatheGeometry(v, seg || 8), color, x, y, z, rx, ry, rz);
  };
  // ROD: a cylinder from point A to point B (a brace, a tube, a spoke), so a
  // frame is authored by its joints rather than by hand-solved Euler angles.
  const _ra = new THREE.Vector3(), _rb = new THREE.Vector3(), _ry = new THREE.Vector3(0, 1, 0), _rq = new THREE.Quaternion(), _re = new THREE.Euler();
  Proto.prototype.rod = function (ax, ay, az, bx, by, bz, r, seg, color, r2) {
    _ra.set(bx - ax, by - ay, bz - az);
    const L = _ra.length() || 1e-4;
    _rq.setFromUnitVectors(_ry, _rb.copy(_ra).divideScalar(L));
    _re.setFromQuaternion(_rq, "XYZ");
    const g = new THREE.CylinderGeometry(r2 != null ? r2 : r, r, L, seg || 6, 1, false);
    return this.add(g, color, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, _re.x, _re.y, _re.z);
  };
  Proto.prototype.torus = function (R, t, rs, ts, arc, color, x, y, z, rx, ry, rz) {
    return this.add(new THREE.TorusGeometry(R, t, rs || 4, ts || 12, arc || Math.PI * 2), color, x, y, z, rx, ry, rz);
  };
  Proto.prototype.plate = function (w, d, color, x, y, z, rx, ry, rz) {
    // a zero-thickness quad lying in the XZ plane (rx = -PI/2 baked in)
    return this.add(new THREE.PlaneGeometry(w, d), color, x, y, z, (rx == null ? -Math.PI / 2 : rx), ry, rz);
  };
  Proto.prototype.done = function () {
    if (!this.parts.length) return null;
    if (this.parts.length === 1) return this.parts[0];
    const U = THREE.BufferGeometryUtils;
    if (!U || !U.mergeBufferGeometries) return this.parts[0];
    if (CBZ.facadeOpenings) CBZ.facadeOpenings.apartGeos([this.parts], false);      // (no part's face in the plane of another's)
    const merged = U.mergeBufferGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts.length = 0;
    return merged || null;
  };
  DK.proto = function () { return new Proto(); };

  // =====================================================================
  //  BATCH — one InstancedMesh per prop type, for the entire world
  // =====================================================================
  // Shared vertex-colour materials. Two variants only: lit (Lambert, the
  // house default) and unlit (Basic, for things that should read the same
  // day or night, e.g. painted markings carried as geometry).
  let _litMat = null, _unlitMat = null;
  DK.litMaterial = function () {
    if (!_litMat) { _litMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }); _litMat._shared = true; }
    return _litMat;
  };
  DK.unlitMaterial = function () {
    if (!_unlitMat) { _unlitMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }); _unlitMat._shared = true; }
    return _unlitMat;
  };

  function Batch(name, geo, opts) {
    opts = opts || {};
    this.name = name;
    this.geo = geo;
    this.opts = opts;
    this.cls = opts.cls || "decor";
    this.items = [];               // {x,y,z,ry,sx,sy,sz,tint,key}
    this.mesh = null;
  }
  // Add one instance. `tint` is a gentle per-instance multiplier (weathering
  // variety) — the prototype already carries real per-part vertex colours, so
  // keep tints near 1.0 or you will wash the colour scheme out.
  Batch.prototype.add = function (x, y, z, o) {
    o = o || {};
    this.items.push({
      x: x, y: y, z: z,
      ry: o.ry || 0, rx: o.rx || 0, rz: o.rz || 0,
      sx: o.sx == null ? 1 : o.sx, sy: o.sy == null ? 1 : o.sy, sz: o.sz == null ? 1 : o.sz,
      tint: o.tint == null ? 1 : o.tint,
      // shuffle key: a tier downgrade trims a PREFIX of the list, so the list
      // must be in deterministic pseudo-random order or the layer would thin
      // out geographically instead of evenly.
      key: DK.h01(x, z, 0x9e37 + this.items.length % 7),
    });
    return this;
  };
  const _dkChunks = [];
  let _dkCullArmed = false;
  function armDetailChunkCull() {
    if (_dkCullArmed || !CBZ.onAlways) return;
    _dkCullArmed = true;
    let _dkT = 0;
    CBZ.onAlways(7.65, function () {
      if (!_dkChunks.length || !CBZ.camera) return;
      const now = performance.now();
      if (now - _dkT < 240) return;
      _dkT = now;
      const cp = CBZ.camera.position;
      for (let i = _dkChunks.length - 1; i >= 0; i--) {
        const c = _dkChunks[i];
        if (!c.im.parent) { _dkChunks.splice(i, 1); continue; }
        if (!c.enabled) { if (c.im.visible) c.im.visible = false; continue; }
        const dx = c.cx - cp.x, dy = c.cy - cp.y, dz = c.cz - cp.z;
        const end = c.dist && CBZ.drawEnd ? CBZ.drawEnd(c.im) : c.dist, lim = end ? end + c.r : Infinity;
        const vis = (dx * dx + dy * dy + dz * dz) <= lim * lim;
        if (c.im.visible !== vis) c.im.visible = vis;
      }
    });
  }
  Batch.prototype.build = function (root) {
    const n = this.items.length;
    if (!n || !this.geo || !THREE.InstancedMesh) return null;
    this.items.sort(function (a, b) { return a.key - b.key; });
    const mat = this.opts.unlit ? DK.unlitMaterial() : (this.opts.material || DK.litMaterial());
    // The regulatory face sheet spans the whole city. A 240 m cut on
    // its posts left the plates in mid-air. Bound the entire assembly
    // (including crossing street blades) for drawpack's thin-part test.
    const sign = this.name === "sign-post";
    // (a line's poles stand as far off as its wires hang)
    this.geo.computeBoundingBox();
    const tall = this.geo.boundingBox.max.y - this.geo.boundingBox.min.y, drawDist = sign ? 0 : Math.max(CBZ.isMobileDevice ? 240 : 380, CBZ.sightTo ? CBZ.sightTo(tall) : 0);
    if (sign) {
      const box = this.geo.boundingBox;
      box.min.x = box.min.z = -1.25;
      box.max.x = box.max.z = 1.25;
    }
    const cls = this.cls;
    if (CBZ.softEdge) CBZ.softEdge(mat);              // (each dissolves before its distance ends: core/sight.js)
    // Spatially chunk large city-wide batches (>100 instances) into 340 m cells
    // with exact world bounding spheres + frustumCulled=true + 4 Hz distance
    // culling so sub-pixel behind-camera/distant street clutter (e.g. 84k tris
    // of street signs) doesn't submit across the whole city every frame.
    if (n > 100) {
      const CELL = 340;
      const cells = new Map();
      const map = new Int32Array(n).fill(-1), local = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        const it = this.items[i];
        const k = Math.floor(it.x / CELL) + "," + Math.floor(it.z / CELL);
        let a = cells.get(k); if (!a) { a = []; cells.set(k, a); }
        a.push(i);
      }
      if (!this.geo.boundingBox) this.geo.computeBoundingBox();
      const bb = this.geo.boundingBox;
      const protoR = bb ? Math.hypot(Math.max(Math.abs(bb.max.x),Math.abs(bb.min.x)),
        Math.max(Math.abs(bb.max.y),Math.abs(bb.min.y)),Math.max(Math.abs(bb.max.z),Math.abs(bb.min.z))) : 2;
      const meshes = [], recs = [];
      const self = this;
      cells.forEach(function (idxs) {
        const cn = idxs.length;
        const g = self.geo.clone();
        let nx = 1e9, xx = -1e9, ny = 1e9, xy = -1e9, nz = 1e9, xz = -1e9, maxS = 1;
        const im = new THREE.InstancedMesh(g, mat, cn);
        im.name = "detail-" + self.name;
        im.castShadow = !!self.opts.cast;
        im.receiveShadow = self.opts.receive !== false;
        im.frustumCulled = true;
        im.userData.worldDetail = self.name;
        im.userData.dynamic = true;
        im.userData.drawDist = drawDist;
        let hasTint = false;
        const mi = meshes.length;
        for (let j = 0; j < cn; j++) {
          const idx = idxs[j], it = self.items[idx];
          map[idx] = mi; local[idx] = j;
          _e.set(it.rx, it.ry, it.rz);
          _q.setFromEuler(_e);
          _v3.set(it.x, it.y, it.z);
          _s3.set(it.sx, it.sy, it.sz);
          _m4.compose(_v3, _q, _s3);
          im.setMatrixAt(j, _m4);
          if (it.tint !== 1) { _col.setScalar(it.tint); im.setColorAt(j, _col); hasTint = true; }
          if (it.x < nx) nx = it.x; if (it.x > xx) xx = it.x;
          if (it.y < ny) ny = it.y; if (it.y > xy) xy = it.y;
          if (it.z < nz) nz = it.z; if (it.z > xz) xz = it.z;
          const sm = Math.max(it.sx, it.sy, it.sz); if (sm > maxS) maxS = sm;
        }
        if (hasTint && im.instanceColor) {
          for (let j = 0; j < cn; j++) if (self.items[idxs[j]].tint === 1) { _col.setScalar(1); im.setColorAt(j, _col); }
          im.instanceColor.needsUpdate = true;
        }
        im.instanceMatrix.needsUpdate = true;
        const cx = (nx + xx) * 0.5, cy = (ny + xy) * 0.5, cz = (nz + xz) * 0.5;
        const r = Math.hypot(xx - nx, xy - ny, xz - nz) * 0.5 + protoR * maxS + 1;
        im._cbzCellSphere = im.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r);
        root.add(im);
        if (self.opts.plain && CBZ.plainForms) CBZ.plainForms.add(im, self.opts.plain);
        meshes.push(im);
        const rec = { im: im, full: cn, cx: cx, cy: cy, cz: cz, r: r, dist: im.userData.drawDist, enabled: true };
        recs.push(rec);
        _dkChunks.push(rec);
      });
      this.meshes = meshes;
      this.mesh = meshes[0] || null;
      this._map = map;
      this._local = local;
      built.push(this);
      const applyDensity = function (d) {
        for (let k = 0; k < recs.length; k++) {
          const r = recs[k];
          const c = cls === "solid" ? r.full : Math.round(r.full * d);
          r.im.count = Math.max(0, Math.min(r.full, c));
          r.enabled = r.im.count > 0;
          if (!r.enabled) r.im.visible = false;
        }
      };
      scalables.push({ cls: cls, apply: applyDensity });
      if (tierApplied >= 0) applyDensity(densityFor(cls, tierApplied));
      armDetailChunkCull();
      DK.stats.batches++;
      DK.stats.instances += n;
      DK.stats.drawCalls += meshes.length * (1 + (this.opts.cast ? 1 : 0));
      return this.mesh;
    }
    const im = new THREE.InstancedMesh(this.geo, mat, n);
    im.name = "detail-" + this.name;
    im.castShadow = !!this.opts.cast;
    im.receiveShadow = this.opts.receive !== false;
    // r128 frustum-culls an InstancedMesh by the PROTOTYPE's bounds, which do
    // not span the instances — a city-wide batch would pop out the moment the
    // origin left the frustum. One always-submitted draw is the correct trade.
    im.frustumCulled = false;
    // Non-empty userData spares it from core/batch.js's merge passes (which it
    // would skip anyway at batch.js:411) and from core/farcull.js's group
    // sweep — these batches span the whole map, so per-group culling is
    // meaningless for them.
    im.userData.worldDetail = this.name;
    im.userData.dynamic = true;
    im.userData.drawDist = drawDist;
    for (let i = 0; i < n; i++) {
      const it = this.items[i];
      _e.set(it.rx, it.ry, it.rz);
      _q.setFromEuler(_e);
      _v3.set(it.x, it.y, it.z);
      _s3.set(it.sx, it.sy, it.sz);
      _m4.compose(_v3, _q, _s3);
      im.setMatrixAt(i, _m4);
      if (it.tint !== 1) { _col.setScalar(it.tint); im.setColorAt(i, _col); }
    }
    // r128 defines USE_COLOR whenever instanceColor exists, and the prototype
    // always carries a real `color` attribute, so vertex colour × instance
    // tint is fully-defined here (a tint-less geometry would render black).
    if (im.instanceColor) {
      for (let i = 0; i < n; i++) if (this.items[i].tint === 1) { _col.setScalar(1); im.setColorAt(i, _col); }
      im.instanceColor.needsUpdate = true;
    }
    im.instanceMatrix.needsUpdate = true;
    root.add(im);
    if (this.opts.plain && CBZ.plainForms) CBZ.plainForms.add(im, this.opts.plain);
    this.mesh = im;
    built.push(this);
    const full = n;
    scalables.push({
      cls: cls,
      apply: function (d) {
        const c = cls === "solid" ? full : Math.round(full * d);
        im.count = Math.max(0, Math.min(full, c));
        im.visible = im.count > 0;
      },
    });
    if (tierApplied >= 0) {
      const d = densityFor(cls, tierApplied);
      im.count = cls === "solid" ? full : Math.max(0, Math.min(full, Math.round(full * d)));
      im.visible = im.count > 0;
    }
    DK.stats.batches++;
    DK.stats.instances += n;
    DK.stats.drawCalls += 1 + (im.castShadow ? 1 : 0);
    return im;
  };
  DK.batch = function (name, geo, opts) { return new Batch(name, geo, opts); };

  // =====================================================================
  //  BREAKING ONE INSTANCE (REAL DEBRIS)
  // =====================================================================
  // An instance cannot be shattered in place: there is no Object3D to hand
  // CBZ.debris. These three calls let city/props.js's blast pass break a
  // pallet, a crate or a barrier out of its batch for real — the debris is
  // cut from the batch's OWN prototype geometry (with its baked vertex
  // colours) at the instance's own matrix, and the instance is zero-scaled.
  // The policy (what breaks, at what force) lives with the blast, not here.
  const built = [];                 // every Batch built this world, for instancesNear
  const _bm = new THREE.Matrix4();
  // [{batch, i, item, d}] of live, drawn instances of the named batches within R
  DK.instancesNear = function (x, z, R, names) {
    const out = [];
    for (let b = 0; b < built.length; b++) {
      const B = built[b];
      if (!B.mesh || (names && !names[B.name])) continue;
      if (B.meshes) {
        for (let i = 0; i < B.items.length; i++) {
          const it = B.items[i];
          if (it.gone) continue;
          const mi = B._map[i], li = B._local[i];
          if (mi < 0) continue;
          const im = B.meshes[mi];
          if (!im || !im.visible || li >= im.count) continue;
          const dx = it.x - x, dz = it.z - z;
          const d2 = dx * dx + dz * dz;
          if (d2 <= R * R) out.push({ batch: B, i: i, item: it, d: Math.sqrt(d2), name: B.name });
        }
        continue;
      }
      const im = B.mesh;
      if (!im.visible) continue;
      const n = Math.min(B.items.length, im.count);
      for (let i = 0; i < n; i++) {
        const it = B.items[i];
        if (it.gone) continue;
        const dx = it.x - x, dz = it.z - z;
        const d2 = dx * dx + dz * dz;
        if (d2 <= R * R) out.push({ batch: B, i: i, item: it, d: Math.sqrt(d2), name: B.name });
      }
    }
    return out;
  };
  // a stand-alone Mesh of one instance (world matrix baked, not in the scene)
  DK.instanceMesh = function (B, i) {
    if (!B || !B.mesh || !B.geo) return null;
    const im = B.meshes ? (B._map[i] >= 0 ? B.meshes[B._map[i]] : null) : B.mesh;
    const li = B.meshes ? B._local[i] : i;
    if (!im) return null;
    const m = new THREE.Mesh(B.geo, im.material);
    im.getMatrixAt(li, _bm);
    m.matrixAutoUpdate = false;
    m.matrix.copy(_bm);
    m.matrixWorld.copy(_bm);
    return m;
  };
  // one instance out of the picture and back into it (a lid that is up): nothing else about it changes
  DK.showInstance = function (B, i, on) {
    const it = B && B.mesh && B.items[i]; if (!it || it.gone) return false;
    const im = B.meshes ? (B._map[i] >= 0 ? B.meshes[B._map[i]] : null) : B.mesh, li = B.meshes ? B._local[i] : i; if (!im) return false;
    if (!on && !it._m) { it._m = new THREE.Matrix4(); im.getMatrixAt(li, it._m); im.setMatrixAt(li, _bm.makeScale(0, 0, 0)); }
    else if (on && it._m) { im.setMatrixAt(li, it._m); it._m = null; }
    im.instanceMatrix.needsUpdate = true;
    return true;
  };
  // zero-scale one instance and drop the collider DK.solid gave it (matched by
  // its centre: DK.solid is called with the same x,z as the batch add)
  DK.hideInstance = function (B, i) {
    if (!B || !B.mesh) return false;
    const it = B.items[i];
    if (!it || it.gone) return false;
    const im = B.meshes ? (B._map[i] >= 0 ? B.meshes[B._map[i]] : null) : B.mesh;
    const li = B.meshes ? B._local[i] : i;
    if (!im) return false;
    it.gone = true;
    _bm.makeScale(0, 0, 0);
    im.setMatrixAt(li, _bm);
    im.instanceMatrix.needsUpdate = true;
    if (CBZ.queryCollidersNear && CBZ.colliderRemoveMany) {
      const out = CBZ.queryCollidersNear(it.x, it.z, 0.5, []).filter((c) => c.noBreach && !c.ref && c.maxX - c.minX <= 2 && c.maxZ - c.minZ <= 2 && Math.abs((c.minX + c.maxX) / 2 - it.x) < 0.08 && Math.abs((c.minZ + c.maxZ) / 2 - it.z) < 0.08);
      if (out.length) CBZ.colliderRemoveMany(out);
    }
    return true;
  };

  // =====================================================================
  //  SHEET — one merged triangle soup per surface class
  // =====================================================================
  // For things that cannot be instanced because every item has a different
  // SHAPE: catenary wire spans, ground decals of varying size, wall stains.
  // Built non-indexed so a per-item vertex ledger makes setDrawRange() an
  // exact "draw the first K items" control for the tier scaler.
  function Sheet(name, opts) {
    opts = opts || {};
    this.name = name;
    this.opts = opts;
    this.cls = opts.cls || "fine";
    this.items = [];      // {pos:[...], nrm:[...], col:[...], uv:[...]|null, key}
    this.textured = !!opts.map;
  }
  // Add one item: flat arrays of triangle vertices (multiples of 3 verts).
  Sheet.prototype.push = function (pos, nrm, col, uv, key) {
    this.items.push({ pos: pos, nrm: nrm, col: col, uv: uv || null, key: key });
  };
  // Convenience: a horizontal quad (ground decal) with an optional yaw.
  Sheet.prototype.quadXZ = function (cx, y, cz, w, d, yaw, color, uvRect) {
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    const hw = w / 2, hd = d / 2;
    const P = [];
    const corner = function (ox, oz) { P.push(cx + ox * c - oz * s, y, cz + ox * s + oz * c); };
    // Winding matters: this order makes the triangle normal +Y, so a decal is
    // FRONT-facing seen from above. (The mirrored order renders back-faces and
    // the whole sheet silently vanishes under default face culling.)
    corner(-hw, -hd); corner(hw, hd); corner(hw, -hd);
    corner(-hw, -hd); corner(-hw, hd); corner(hw, hd);
    const N = [];
    for (let i = 0; i < 6; i++) N.push(0, 1, 0);
    this.push(P, N, colArray(color, 6), uvRect ? uvQuad(uvRect) : null, DK.h01(cx, cz, 0x5171));
    return this;
  };
  // Convenience: a vertical quad glued to a wall. (nx,nz) is the OUTWARD wall
  // normal; the quad is centred at (cx,y,cz) and spans `w` along the wall and
  // `h` vertically.
  Sheet.prototype.quadWall = function (cx, y, cz, w, h, nx, nz, color, uvRect) {
    // Tangent along the wall = reader's RIGHT when facing the sign (looking
    // along -n): up (0,1,0) x n (nx,0,nz) = (nz, 0, -nx). That puts u0 on the
    // viewer's left and u1 on the viewer's right on all four cardinal faces.
    const tx = nz, tz = -nx;
    const hw = w / 2, hh = h / 2;
    const P = [];
    const corner = function (ot, oy) { P.push(cx + tx * ot, y + oy, cz + tz * ot); };
    // CCW winding in (right, up) plane gives outward normal (+tx) x (+up) = (nx, 0, nz).
    corner(-hw, -hh); corner(hw, -hh); corner(hw, hh);
    corner(-hw, -hh); corner(hw, hh); corner(-hw, hh);
    const N = [];
    for (let i = 0; i < 6; i++) N.push(nx, 0, nz);
    const uv = uvRect
      ? [uvRect.u0, uvRect.v0, uvRect.u1, uvRect.v0, uvRect.u1, uvRect.v1,
         uvRect.u0, uvRect.v0, uvRect.u1, uvRect.v1, uvRect.u0, uvRect.v1]
      : null;
    this.push(P, N, colArray(color, 6), uv, DK.h01(cx, cz, 0x77a1));
    return this;
  };
  Sheet.prototype.build = function (root) {
    const n = this.items.length;
    if (!n) return null;
    this.items.sort(function (a, b) { return a.key - b.key; });
    let total = 0;
    for (let i = 0; i < n; i++) total += this.items[i].pos.length / 3;
    const pos = new Float32Array(total * 3);
    const nrm = new Int8Array(total * 3);
    const col = new Uint8Array(total * 3);
    const uvs = this.textured ? new Float32Array(total * 2) : null;
    const ledger = new Int32Array(n);   // cumulative vertex count per item
    let p = 0;
    for (let i = 0; i < n; i++) {
      const it = this.items[i], vc = it.pos.length / 3, o3 = p * 3;
      pos.set(it.pos, o3);
      for (let k = 0; k < vc * 3; k++) {
        const qn = Math.round(it.nrm[k] * 127);
        nrm[o3 + k] = qn < -127 ? -127 : qn > 127 ? 127 : qn;
        const qc = Math.round(it.col[k] * 255);
        col[o3 + k] = qc < 0 ? 0 : qc > 255 ? 255 : qc;
      }
      if (uvs) { if (it.uv) uvs.set(it.uv, p * 2); else for (let k = 0; k < vc * 2; k++) uvs[p * 2 + k] = 0; }
      p += vc;
      ledger[i] = p;
    }
    this.items.length = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3, true));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
    if (uvs) geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.computeBoundingSphere();
    if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["normal", "color"]);
    const o = this.opts;
    const matOpts = { color: 0xffffff, vertexColors: true };
    if (o.map) {
      const phone = !!(CBZ.deviceClass === "phone" || CBZ.isMobileDevice);
      if (phone && !o.map._cbzDetailDownsized && !o.map._cbzLazy) {
        const img = o.map.image;
        if (img && typeof img.getContext === "function" && (img.width > 512 || img.height > 512)) {
          try {
            const sc = 512 / Math.max(img.width, img.height);
            const dw = Math.max(1, Math.round(img.width * sc));
            const dh = Math.max(1, Math.round(img.height * sc));
            const out = document.createElement("canvas");
            out.width = dw; out.height = dh;
            const octx = out.getContext("2d");
            if (octx) {
              octx.drawImage(img, 0, 0, img.width, img.height, 0, 0, dw, dh);
              img.width = 1; img.height = 1;
              o.map.image = out;
              o.map.needsUpdate = true;
              o.map._cbzDetailDownsized = true;
            }
          } catch (e) {}
        }
      }
      if (CBZ.freeCanvasAfterUpload && !o.map._cbzLazy) CBZ.freeCanvasAfterUpload(o.map);
      matOpts.map = o.map;
      if (o.alphaTest) {
        // CUTOUT, not blend: an alpha-tested sign still writes depth, so a
        // stop octagon sorts correctly against everything instead of ghosting
        // through the pole it is bolted to.
        matOpts.alphaTest = o.alphaTest;
      } else {
        matOpts.transparent = true; matOpts.depthWrite = false;
      }
    }
    if (o.transparent) { matOpts.transparent = true; matOpts.opacity = o.opacity == null ? 1 : o.opacity; matOpts.depthWrite = false; }
    if (o.decal) {
      // painted marking → polygonOffset so it hugs the surface instead of
      // hovering (the exact fix city/world.js:paintMesh documents for lane paint)
      matOpts.polygonOffset = true; matOpts.polygonOffsetFactor = -3; matOpts.polygonOffsetUnits = -3;
    }
    if (o.side) matOpts.side = o.side;
    const mat = o.unlit ? new THREE.MeshBasicMaterial(matOpts) : new THREE.MeshLambertMaterial(matOpts);
    mat._shared = true;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = "detail-sheet-" + this.name;
    mesh.castShadow = false;
    mesh.receiveShadow = !o.unlit && !o.map;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    if (o.renderOrder != null) mesh.renderOrder = o.renderOrder;
    // Spare it from core/batch.js: it is ALREADY merged, and the V2 merge
    // re-materials its buckets with a shared plain material — which silently
    // drops polygonOffset and makes painted decals z-fight (world.js:paintMesh
    // documents this exact regression).
    mesh.userData.worldDetail = this.name;
    mesh.userData.roadPaint = !!o.decal;
    root.add(mesh);
    this.mesh = mesh;
    const cls = this.cls;
    scalables.push({
      cls: cls,
      apply: function (d) {
        if (cls === "solid" || d >= 1) { geo.setDrawRange(0, total); mesh.visible = true; return; }
        const k = Math.max(0, Math.min(n, Math.round(n * d)));
        const verts = k ? ledger[k - 1] : 0;
        geo.setDrawRange(0, verts);
        mesh.visible = verts > 0;
      },
    });
    if (tierApplied >= 0) {
      const d = densityFor(cls, tierApplied);
      if (d >= 1) geo.setDrawRange(0, total);
      else {
        const k = Math.max(0, Math.min(n, Math.round(n * d)));
        const verts = k ? ledger[k - 1] : 0;
        geo.setDrawRange(0, verts);
        mesh.visible = verts > 0;
      }
    }
    DK.stats.sheets++;
    DK.stats.drawCalls += 1;
    return mesh;
  };
  DK.sheet = function (name, opts) { return new Sheet(name, opts); };

  function colArray(hex, count) {
    _col.setHex(hex == null ? 0xffffff : hex);
    const a = new Array(count * 3);
    for (let i = 0; i < count; i++) { a[i * 3] = _col.r; a[i * 3 + 1] = _col.g; a[i * 3 + 2] = _col.b; }
    return a;
  }
  function uvQuad(r) {
    // r = {u0,v0,u1,v1}; vertex-for-vertex against quadXZ/quadWall's winding
    // above (v0, v1v1, v1v0 / v0, v0v1, v1v1).
    return [r.u0, r.v0, r.u1, r.v1, r.u1, r.v0, r.u0, r.v0, r.u0, r.v1, r.u1, r.v1];
  }
  // Atlas cell → uv rect, for an N×N grid indexed left-to-right, top-to-bottom.
  DK.atlasCell = function (index, grid) {
    const g = grid || 8, col = index % g, row = (index / g) | 0;
    return { u0: col / g, u1: (col + 1) / g, v0: 1 - (row + 1) / g, v1: 1 - row / g };
  };
  DK.colArray = colArray;
  DK.uvQuad = uvQuad;

  // =====================================================================
  //  PLACEMENT ORACLES — "is this spot legal?"
  // =====================================================================
  // Built fresh per world in DK.begin(city). Everything here is pure geometry
  // against live world records; no rng draws are taken, ever.
  const OR = DK.oracle = {
    city: null, roads: [], doors: [], props: null, rects: [],
    grid: null, rgrid: null, dgrid: null, cell: 24, bcell: 48,
  };

  function gridKey(ix, iz) { return ix * 8192 + iz; }
  // Insert a record into a bucket map under every cell its padded AABB touches.
  // The kerb walkers ask "is this legal?" tens of thousands of times; a linear
  // scan over every road and every door in the world would dominate buildCity.
  function bucket(map, rec, minX, maxX, minZ, maxZ, cell) {
    const i0 = Math.floor(minX / cell), i1 = Math.floor(maxX / cell);
    const j0 = Math.floor(minZ / cell), j1 = Math.floor(maxZ / cell);
    for (let ix = i0; ix <= i1; ix++) for (let iz = j0; iz <= j1; iz++) {
      const k = gridKey(ix, iz);
      let a = map.get(k); if (!a) { a = []; map.set(k, a); }
      a.push(rec);
    }
  }
  function lookup(map, x, z, cell) {
    return map ? map.get(gridKey(Math.floor(x / cell), Math.floor(z / cell))) : null;
  }

  DK.begin = function (city) {
    built.length = 0;               // a fresh world: the old batches are gone with it
    OR.city = city;
    OR.roads = [];
    OR.rgrid = new Map();
    const roads = city.roads || [], defW = (city.ROAD || 18);
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (!r || !Number.isFinite(r.x) || !Number.isFinite(r.z) || !Number.isFinite(r.len)) continue;
      OR.roads.push(r);
      // PAD 3 covers every margin any caller passes to onRoad(), so a hit can
      // never be missed by falling into a neighbouring bucket.
      const half = (r.w != null ? r.w : defW) / 2 + 3;
      const hx = r.vertical ? half : r.len / 2 + 2;
      const hz = r.vertical ? r.len / 2 + 2 : half;
      bucket(OR.rgrid, r, r.x - hx, r.x + hx, r.z - hz, r.z + hz, OR.bcell);
    }
    // door approach segments — the math gate asserts every shop door sits
    // within 45u of a road (tools/math-gate.mjs:136), and a prop parked in the
    // threshold would be the fastest way to make a shop feel broken. Reserve
    // the doorway AND its outward approach, exactly like props.js:nearDoor.
    OR.doors = [];
    OR.dgrid = new Map();
    const lotSets = [city.lots || []];
    if (city.annex && city.annex.lots) lotSets.push(city.annex.lots);
    for (const set of lotSets) {
      for (let i = 0; i < set.length; i++) {
        const b = set[i] && set[i].building, d = b && b.door;
        if (!d || !Number.isFinite(d.x)) continue;
        const nx = Number.isFinite(d.nx) ? d.nx : 0, nz = Number.isFinite(d.nz) ? d.nz : 0;
        const rec = { ax: d.x, az: d.z, bx: d.x - nx * 5.0, bz: d.z - nz * 5.0 };
        OR.doors.push(rec);
        // PAD 7 > the largest doorR any caller asks for (4.2)
        bucket(OR.dgrid, rec,
          Math.min(rec.ax, rec.bx) - 7, Math.max(rec.ax, rec.bx) + 7,
          Math.min(rec.az, rec.bz) - 7, Math.max(rec.az, rec.bz) + 7, OR.bcell);
      }
    }
    // building footprints (so nothing is buried inside a wall), bucketed
    OR.rects = [];
    for (const set of lotSets) {
      for (let i = 0; i < set.length; i++) {
        const lot = set[i], b = lot && lot.building;
        if (!b || b.park || !(b.w > 0) || !(b.d > 0)) continue;
        const ox = Number.isFinite(b.ox) ? b.ox : lot.cx, oz = Number.isFinite(b.oz) ? b.oz : lot.cz;
        if (!Number.isFinite(ox) || !Number.isFinite(oz)) continue;
        OR.rects.push({ minX: ox - b.w / 2, maxX: ox + b.w / 2, minZ: oz - b.d / 2, maxZ: oz + b.d / 2 });
      }
    }
    OR.grid = new Map();
    for (let i = 0; i < OR.rects.length; i++) {
      const r = OR.rects[i];
      // PAD 2 > the largest `pad` insideBuilding() is ever asked for, so a
      // point just outside a wall still finds that wall's bucket.
      bucket(OR.grid, r, r.minX - 2, r.maxX + 2, r.minZ - 2, r.maxZ + 2, OR.cell);
    }
    // (the three are whole: nothing is filed after this)
    if (CBZ.packMap) { OR.rgrid = CBZ.packMap(OR.rgrid); OR.dgrid = CBZ.packMap(OR.dgrid); OR.grid = CBZ.packMap(OR.grid); }
    // everything props.js already placed + everything WE place, so two passes
    // never stack two props on one square metre
    OR.props = new Map();
    const sp = city.streetProps || [];
    for (let i = 0; i < sp.length; i++) DK.claim(sp[i].x, sp[i].z);
    DK.stats = { batches: 0, sheets: 0, instances: 0, drawCalls: 0, colliders: 0 };
    _pendingColliders = 0;
  };

  // ---- occupancy: a coarse 2m claim grid --------------------------------
  DK.claim = function (x, z) {
    const k = gridKey(Math.round(x / 2), Math.round(z / 2));
    OR.props.set(k, (OR.props.get(k) || 0) + 1);
  };
  DK.occupied = function (x, z, ring) {
    const ix = Math.round(x / 2), iz = Math.round(z / 2), r = ring == null ? 1 : ring;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      if (OR.props.get(gridKey(ix + a, iz + b))) return true;
    }
    return false;
  };

  // ---- roads: is this point on a carriageway? ---------------------------
  // Same math city/props.js:clearOfRoadSurface uses, including the per-road
  // stamped width (a 24m highway deck is not the 18m city grid default).
  DK.onRoad = function (x, z, margin) {
    const m = margin == null ? 0.4 : margin;
    const roads = lookup(OR.rgrid, x, z, OR.bcell), def = (OR.city && OR.city.ROAD) || 18;
    if (!roads) return false;
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      const half = (r.w != null ? r.w : def) / 2 + m;
      if (r.vertical) {
        if (Math.abs(z - r.z) > r.len / 2 + 1) continue;
        if (Math.abs(x - r.x) < half) return true;
      } else {
        if (Math.abs(x - r.x) > r.len / 2 + 1) continue;
        if (Math.abs(z - r.z) < half) return true;
      }
    }
    return false;
  };

  function segD2(px, pz, ax, az, bx, bz) {
    const vx = bx - ax, vz = bz - az, wx = px - ax, wz = pz - az;
    const den = vx * vx + vz * vz || 1;
    const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / den));
    const dx = px - (ax + vx * t), dz = pz - (az + vz * t);
    return dx * dx + dz * dz;
  }
  DK.nearDoor = function (x, z, radius) {
    const rr = radius == null ? 3.2 : radius, r2 = rr * rr;
    const d = lookup(OR.dgrid, x, z, OR.bcell);
    if (!d) return false;
    for (let i = 0; i < d.length; i++) {
      if (segD2(x, z, d[i].ax, d[i].az, d[i].bx, d[i].bz) < r2) return true;
    }
    return false;
  };
  DK.insideBuilding = function (x, z, pad) {
    const p = pad == null ? 0.3 : pad;
    const a = OR.grid && OR.grid.get(gridKey(Math.floor(x / OR.cell), Math.floor(z / OR.cell)));
    if (!a) return false;
    for (let i = 0; i < a.length; i++) {
      const r = a[i];
      if (x > r.minX - p && x < r.maxX + p && z > r.minZ - p && z < r.maxZ + p) return true;
    }
    return false;
  };
  // The one call every placement site should make.
  DK.free = function (x, z, o) {
    o = o || {};
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    // NOTHING GENERIC STANDS ON RESTRICTED GROUND. Every dressing pass funnels
    // through this oracle, and three of them (utility_lines, street_furniture,
    // world_grime) walk DK.streetRoads with their OWN loops rather than
    // eachKerb — which is how a line of utility poles ended up marching down
    // the airport's east perimeter INSIDE the airside keep-out. One call here
    // and all of them inherit the law (city/roadrules.js) instead of each
    // growing its own test. `o.keepOut = false` opts a pass out; no caller
    // does today. Degrade-safe: no roadrules.js, original behaviour.
    // NOTE the null: `o.road` here is an existing BOOLEAN switch for the
    // carriageway test, not a road record. The road-aware half of the law
    // (a place this road is merely passing) runs in eachKerb above, which is
    // the only walker that knows which road a point belongs to.
    if (o.keepOut !== false && CBZ.roadPropClear && !CBZ.roadPropClear(x, z, null)) return false;
    if (o.road !== false && DK.onRoad(x, z, o.roadMargin)) return false;
    if (o.door !== false && DK.nearDoor(x, z, o.doorR)) return false;
    if (o.build !== false && DK.insideBuilding(x, z, o.buildPad)) return false;
    if (o.props !== false && DK.occupied(x, z, o.ring)) return false;
    // A GAP BETWEEN TWO BUILDINGS IS A ROUTE, NOT A SHELF (city/props.js's
    // ALLEY LAW). Every dressing pass funnels through this oracle, and THREE of
    // them filled the back of a block — the dumpster/crate/barrier walk, the
    // bollard triples, the weeds (since deleted) — with no idea whether the metre they were
    // filling was a pavement or the only way through. One call here and all of
    // them inherit it, exactly like the roadPropClear adoption above.
    //   o.alley = {solid, r}  declare a collider and its half-width
    //   o.alley = false       opt out (nothing does today)
    // LAST on purpose: alleyOk CLAIMS the slot on success, so it must not be
    // spent on a point some cheaper test above was going to refuse anyway.
    // Degrade-safe: no props.js, original behaviour.
    if (o.alley !== false && CBZ.alleyOk && !CBZ.alleyOk(x, z, o.alley || null)) return false;
    return true;
  };

  // ---- ground height ----------------------------------------------------
  // The gameplay-facing oracle. CBZ.terrainHeight is the DECORATIVE backdrop
  // (config.js:627 — exactly 0 across the whole walkable world) and is the
  // wrong function here; landmasses publish their real floor through
  // registerCityGroundHeight, which is what cityGroundHeightAt sums.
  DK.groundY = function (x, z) {
    if (CBZ.cityGroundHeightAt) { const h = +CBZ.cityGroundHeightAt(x, z); return Number.isFinite(h) && h > 0 ? h : 0; }
    return 0;
  };

  // ---- colliders --------------------------------------------------------
  let _pendingColliders = 0;
  // Only genuinely solid things get one: poles, bollards, dumpsters, cabinets,
  // barriers. Flat decals, litter and wall/roof dressing never do — a collider
  // on a crisp packet is how a city becomes unwalkable.
  DK.solid = function (x, z, rx, rz, ref, y0, y1) {
    if (!CBZ.colliders) return;
    // noCam: the chase camera must never snap in on a bollard or a pole
    // (city/props.js:solidCollider sets the same flag for the same reason).
    // noBreach: same source, same reason — nothing this function registers is
    // architecture, so nothing it registers may be carved open by a blast or
    // swept away as a neighbour of one. A tall thin band-less collider with a
    // mesh on it is indistinguishable from a wall panel to buildings.js's
    // carve primitive, which is how an RPG turned a street lamp into a lit
    // apartment (see city/props.js:solidCollider for the filmed case).
    const c = { minX: x - rx, maxX: x + rx, minZ: z - rz, maxZ: z + rz, ref: ref || null, noCam: true, noBreach: true };
    // Only ATTACH the height gate when there is one — core/batch.js:376 keys
    // its carveable-wall test on `c.y1 == null`, so an explicit undefined is
    // equivalent but a missing key is what every other producer writes.
    if (y0 != null) c.y0 = y0;
    if (y1 != null) c.y1 = y1;
    CBZ.colliders.push(c);
    _pendingColliders++;
    DK.stats.colliders++;
    return c;
  };
  // the same, and what it is for who drives into it (city/standing.js)
  DK.stand = function (kind, how, x, z, rx, rz, ref, y0, y1) {
    const c = DK.solid(x, z, rx, rz, ref, y0, y1); if (c && CBZ.standing) CBZ.standing.mark(c, kind, how); return c;
  };
  DK.flushColliders = function () {
    if (_pendingColliders && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    _pendingColliders = 0;
  };

  // =====================================================================
  //  WORLD WALKERS — the two iterators every pass is built on
  // =====================================================================
  // Streets worth dressing: the city grid, the island annex, town lanes.
  // NOT highways/bridges/causeways: those are elevated 24m decks whose kerb
  // line is nowhere near the ground plane, and a pole at ground level beside
  // an elevated deck reads as a bug.
  DK.streetRoads = function (city) {
    const out = [];
    const roads = city.roads || [];
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (!r || !Number.isFinite(r.len) || r.len < 8) continue;
      const d = r.district;
      if (d === "highway" || d === "bridge" || d === "link" || d === "ramp" || d === "goldspire") continue;
      if (r.w != null && r.w > 20) continue;
      if (r.elevated || (r.y != null && r.y > 0.6)) continue;
      // NOT restricted ground either (city/roadrules.js). A road reserved to a
      // vehicle class — the airport apron's service lanes, a compound's gate
      // spur — is not a street, and this walker is what strung city kerb
      // furniture down the middle of a live airfield. One call, shared law,
      // and it fixes utility_lines / street_furniture / world_grime at once
      // because all three iterate THIS list. Degrade-safe.
      if (CBZ.roadPropRoadOk && !CBZ.roadPropRoadOk(r)) continue;
      out.push(r);
    }
    return out;
  };
  // Walk both kerbs of every street at `spacing`, calling cb with a legal,
  // unclaimed point. Returns how many points were yielded.
  //   cb({x, z, y, nx, nz, yaw, road, t, side})
  //     nx/nz = outward normal (away from the carriageway)
  //     yaw   = rotation for a prop whose FRONT is local +z, facing the street
  DK.eachKerb = function (city, spacing, salt, cb, opts) {
    opts = opts || {};
    const roads = opts.roads || DK.streetRoads(city);
    const def = city.ROAD || 18;
    const band = opts.band == null ? 1.15 : opts.band;
    let placed = 0;
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      const off = (r.w != null ? r.w : def) / 2 + band;
      const n = Math.floor(r.len / spacing);
      if (n < 1) continue;
      for (let k = 0; k <= n; k++) {
        const t = -r.len / 2 + (k + 0.5) * (r.len / (n + 1));
        for (let s = -1; s <= 1; s += 2) {
          const x = r.vertical ? r.x + s * off : r.x + t;
          const z = r.vertical ? r.z + t : r.z + s * off;
          const nx = r.vertical ? s : 0, nz = r.vertical ? 0 : s;
          // ROADS CONNECT PLACES, THEY DO NOT OVERLAP THEM — and neither does
          // their furniture. A kerb point inside a place this road is merely
          // passing, or inside any declared keep-out, is refused before any
          // pass ever sees it (city/roadrules.js). Every DK dressing pass
          // inherits it here; none of them changed a line. Degrade-safe.
          if (CBZ.roadPropClear && !CBZ.roadPropClear(x, z, r)) continue;
          if (!DK.free(x, z, opts.free)) continue;
          const yaw = Math.atan2(-nx, -nz);
          const res = cb({
            x: x, z: z, y: DK.groundY(x, z), nx: nx, nz: nz, yaw: yaw,
            road: r, t: t, side: s, index: placed,
            h: DK.h01(x, z, salt),
          });
          if (res !== false) { DK.claim(x, z); placed++; }
        }
      }
    }
    return placed;
  };
  // Every real building in the world, mainland + annex + towns, with its
  // footprint, height and door already resolved. Skips parks and anything
  // without the standard makeBuilding record (buildings.js:3295).
  let _buildCache = null, _buildCacheFor = null;
  function buildingList(city) {
    if (_buildCacheFor === city && _buildCache) return _buildCache;
    const sets = [city.lots || []];
    if (city.annex && city.annex.lots) sets.push(city.annex.lots);
    const seen = new Set(), out = [];
    for (const set of sets) {
      for (let i = 0; i < set.length; i++) {
        const lot = set[i], b = lot && lot.building;
        if (!b || b.park || !b.group || seen.has(b.group)) continue;
        const w = +b.w, d = +b.d, h = +b.h;
        if (!(w > 2 && d > 2 && h > 2)) continue;
        seen.add(b.group);
        const ox = Number.isFinite(b.ox) ? b.ox : lot.cx;
        const oz = Number.isFinite(b.oz) ? b.oz : lot.cz;
        if (!Number.isFinite(ox) || !Number.isFinite(oz)) continue;
        const gy = DK.groundY(ox, oz);
        out.push({
          lot: lot, b: b, x: ox, z: oz, w: w, d: d, h: h,
          y0: gy, roofY: gy + h,
          storeys: b.storeys || Math.max(1, Math.round(h / (b.FH || 3.2))),
          door: b.door || null, shop: !!(b.shop || (lot.kind && lot.kind !== "home")),
          key: DK.h01(ox, oz, 0xb17e),
        });
      }
    }
    // SHUFFLED, deterministically. Every dressing pass carries a hard cap, and
    // a cap applied in array order would dress the first N buildings fully and
    // leave the rest of the map bare — a visible, geographic bias. Iterating
    // in hash order makes a cap remove a spatially UNIFORM subset instead.
    out.sort(function (a, b2) { return a.key - b2.key; });
    for (let i = 0; i < out.length; i++) out[i].index = i;
    _buildCache = out; _buildCacheFor = city;
    return out;
  }
  DK.buildingCount = function (city) { return buildingList(city).length; };
  DK.eachBuilding = function (city, cb) {
    const list = buildingList(city);
    for (let i = 0; i < list.length; i++) cb(list[i]);
    return list.length;
  };
  // The four wall faces of an axis-aligned building shell.
  //   returns [{nx,nz, cx,cz, span}] — span = face width along the wall
  DK.buildingFaces = function (bi) {
    return [
      { nx: 0, nz: -1, cx: bi.x, cz: bi.z - bi.d / 2, span: bi.w },
      { nx: 0, nz: 1, cx: bi.x, cz: bi.z + bi.d / 2, span: bi.w },
      { nx: -1, nz: 0, cx: bi.x - bi.w / 2, cz: bi.z, span: bi.d },
      { nx: 1, nz: 0, cx: bi.x + bi.w / 2, cz: bi.z, span: bi.d },
    ];
  };
  // Is this face the one with the front door? (Doors get awnings and signage,
  // never a fire escape or a dumpster.)
  DK.isDoorFace = function (bi, face) {
    const d = bi.door;
    if (!d) return false;
    const px = d.x - face.cx, pz = d.z - face.cz;
    return Math.abs(px * face.nx + pz * face.nz) < 2.5;
  };
  // Does this building's fire escape hang on this face (city/buildings.js
  // plans it with the shell, b.fePlan.m: +1 the +x face, -1 the -x)? Its
  // flights come down to the ground along it: nothing solid stands there.
  DK.isEscapeFace = function (bi, face) {
    const P = bi.b && bi.b.fePlan;
    return !!(P && face.nz === 0 && face.nx === P.m);
  };

  // =====================================================================
  //  PASS REGISTRY + THE POST-BUILD HOOK
  // =====================================================================
  const passes = [];
  DK.register = function (order, name, fn, opts) { passes.push({ order: order, name: name, fn: fn, always: !!(opts && opts.always) }); };

  DK.stats = { batches: 0, sheets: 0, instances: 0, drawCalls: 0, colliders: 0 };

  function runPasses(city) {
    if (!city || !city.root) return;
    const allOn = !!CFG.DETAIL_WORLD_V1;
    let anyPass = allOn;
    if (!anyPass) {
      for (let i = 0; i < passes.length; i++) if (passes[i].always) { anyPass = true; break; }
    }
    if (!anyPass) return;
    if (city._worldDetailDone) return;      // buildCity is once-only, but be idempotent anyway
    city._worldDetailDone = true;
    const t0 = (typeof performance !== "undefined" ? performance.now() : Date.now());
    try { DK.begin(city); } catch (e) { console.error("[world-detail begin]", e); return; }
    passes.sort(function (a, b) { return a.order - b.order; });
    for (let i = 0; i < passes.length; i++) {
      if (!allOn && !passes[i].always) continue;
      try { passes[i].fn(city, DK); } catch (e) { console.error("[world-detail " + passes[i].name + "]", e); }
    }
    DK.flushColliders();
    if (tierApplied >= 0) applyTier(tierApplied);
    else if (CBZ.qualityLevel != null) applyTier(CBZ.qualityLevel);
    const ms = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    CBZ.worldDetailStats = {
      batches: DK.stats.batches, sheets: DK.stats.sheets,
      instances: DK.stats.instances, drawCalls: DK.stats.drawCalls,
      colliders: DK.stats.colliders, ms: Math.round(ms),
    };
  }
  DK.run = runPasses;

  // ---- WRAP city/world.js's furnish hook --------------------------------
  // world.js:934 calls CBZ.cityProps(city) as the last "let sibling modules
  // furnish the city" step. Wrapping it (rather than editing world.js, which
  // several agents share) gives us the fully-generated world INCLUDING every
  // prop props.js placed, so the occupancy oracle can avoid all of them.
  // House rule (CLAUDE.md): copy every *Wrapped marker forward so a chain of
  // wrappers never loses a sibling's flag.
  function installHook() {
    const prev = CBZ.cityProps;
    if (typeof prev === "function") {
      if (prev._worldDetailWrapped) return true;
      const wrapped = CBZ.steps(function* (city) {
        let out;
        try { out = yield* CBZ.stepped(prev, this, arguments); yield; } finally { runPasses(city); }
        return out;
      });
      for (const k in prev) { if (/Wrapped$/.test(k)) wrapped[k] = prev[k]; }
      wrapped._worldDetailWrapped = true;
      CBZ.cityProps = wrapped;
      return true;
    }
    return false;
  }
  if (!installHook()) {
    // Fallback only: props.js somehow absent. A landmass builder at a very
    // high order still runs inside buildCity, after every other landmass —
    // just without props.js's furniture in the occupancy map.
    if (CBZ.addLandmass) CBZ.addLandmass(function (city) { runPasses(city); }, 99);
  }
})();
