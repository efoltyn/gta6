/* ============================================================
   city/biome_farmland.js — THE MASSIVE FARMLAND BIOME.

   WHY this exists (owner's WHY-first law): the archipelago is a string
   of dense, hard-edged islands (speedway, airport, military, desert).
   A wide-open agricultural valley is the breathing-room counterpoint —
   it answers "where does the city's FOOD come from?" with a felt place:
   patchwork crop parcels you can walk/drive through, a working family
   farmstead worth entering, livestock that read at distance, and a
   country road causeway that physically links it to the desert biome
   to its south. Nothing here is a stat or a menu — it is all geometry
   that pays off the moment you arrive over the bridge.

   DRAW-CALL DISCIPLINE (owner rule #4 — crop fields = HUGE counts):
   the BULK of every field is ONE striped quad (a single mesh per parcel
   carrying a generated row-striped CanvasTexture), so a 120x120 cornfield
   that would be tens of thousands of plants costs exactly one draw call
   for its ground. CLOSE-UP density (the plants that read when you stand
   in the field) is one InstancedMesh per parcel — a few hundred matrices,
   one draw call. Fences (posts+rails), hay bales and livestock are each a
   single InstancedMesh too. Result: the whole 800x800 biome is a few
   dozen draw calls, not tens of thousands of meshes.

   Registers via the archipelago contract (CBZ.addLandmass), order 33 so
   it builds before late cosmetic passes. Footprint rect center
   (1180,-880) half-extents (400,400). A country-road causeway rect runs
   south from the farm edge to the desert biome's north edge.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const mat = CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };
  // Shared module-scoped crop chunk list & single 4 Hz culler (safe across
  // stream park/free/rebuild cycles without accumulating duplicate callbacks).
  const _cropChunks = [];
  let _cropCullArmed = false;
  function armCropCull() {
    if (_cropCullArmed || !CBZ.onAlways) return;
    _cropCullArmed = true;
    let _cropT = 0;
    CBZ.onAlways(7.7, function () {
      if (!_cropChunks.length || !CBZ.camera) return;
      const now = performance.now();
      if (now - _cropT < 240) return;
      _cropT = now;
      const cp = CBZ.camera.position;
      for (let i = _cropChunks.length - 1; i >= 0; i--) {
        const c = _cropChunks[i];
        if (!c.im.parent) { _cropChunks.splice(i, 1); continue; }
        const dx = c.cx - cp.x, dy = c.cy - cp.y, dz = c.cz - cp.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        const lim = c.d + c.r;
        const vis = d2 <= lim * lim;
        if (c.im.visible !== vis) c.im.visible = vis;
        if (c.cast) {
          const shLim = 95 + c.r;
          const sh = vis && d2 <= shLim * shLim;
          if (c.im.castShadow !== sh) c.im.castShadow = sh;
        }
      }
    });
  }

  // local seeded rng (owner rule #5 — deterministic, no Math.random in layout)
  // seeded from CBZ.WORLD_SEED via the named-stream registry (core/seed.js)
  // — one world-seed knob instead of a per-file magic literal. rng() is
  // re-armed at build entry so a rebuild replays the identical stream.
  let rng = null;
  function armRng() { rng = CBZ.seedStream ? CBZ.seedStream('farmland') : (function () { let s = 0x5eed1180; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })(); }
  armRng();
  function rr(a, b) { return a + rng() * (b - a); }
  function ri(a, b) { return a + ((rng() * (b - a + 1)) | 0); }
  function pick(arr) { return arr[(rng() * arr.length) | 0]; }

  // ---- footprint -----------------------------------------------------------
  // The rect is the world plan's (world/worldplan.js, CBZ.worldFoot): where
  // the county stands and how big its ground is. The authored literals below
  // are the fallback for a build without the plan and
  // nothing else reads them. WHY THE COUNTY CAN SCALE FOR FREE: its parcels
  // are a fixed 4x4 grid with a fixed plant density per parcel, so a county
  // 1.6x across is bigger FIELDS, not 2.56x the geometry.
  const _WOFF = (CBZ.worldOff && CBZ.worldOff("farmland")) || { dx: 0, dz: 0 };   // world-layout dial
  const _FOOT = (CBZ.worldFoot && CBZ.worldFoot("farmland")) || {
    minX: 780 + _WOFF.dx, maxX: 1580 + _WOFF.dx,
    minZ: -1280 + _WOFF.dz, maxZ: -480 + _WOFF.dz,
  };
  const MINX = _FOOT.minX, MAXX = _FOOT.maxX, MINZ = _FOOT.minZ, MAXZ = _FOOT.maxZ;
  const CX = (MINX + MAXX) / 2, CZ = (MINZ + MAXZ) / 2;
  const FSC = (CBZ.worldFootScale && CBZ.worldFootScale("farmland")) || 1;   // linear footprint scale

  // THE COUNTY ROAD: south from the farm's own crossroads to the Saltlands
  // Highway, the world plan's road along the head of the gulf (it used to run
  // on as a causeway to the desert's spine; the desert is no longer the
  // county's neighbour, the gulf is). The deck stops flush at that road's
  // edge (half 5.5); the drivable record runs on to its centreline.
  const ROAD_X = CX, ROAD_HW = 7;          // half-width 7 → 14u drivable deck
  const _SALT_Z = CBZ.worldPlan && CBZ.worldPlan.saltlandsHighwayZ;
  const ROAD_MINZ = MAXZ;
  const ROAD_MAXZ = Number.isFinite(_SALT_Z) ? _SALT_Z - 5.5 : MAXZ + 600;
  const ROAD_REC_MAXZ = Number.isFinite(_SALT_Z) ? _SALT_Z : ROAD_MAXZ;

  // shared materials (one instance each → no per-mesh material churn)
  const M = {
    soil: mat(0x6b4f33),
    road: mat(0x8d8472),
    roadLine: mat(0xcdb98a),
    barnRed: mat(0xa33327),
    barnTrim: mat(0xf2ece0),
    barnRoof: mat(0x39312b),
    silo: mat(0xc9cdd2),
    siloCap: mat(0x9aa0a6),
    house: mat(0xe7ddc9),
    houseRoof: mat(0x5a4536),
    wood: mat(0x6e5132),
    woodLt: mat(0x9b7b4e),
    metal: mat(0x7c8288),
    cornGreen: mat(0x4e7d2c),
    cornTassel: mat(0xc8b24a),
    wheat: mat(0xc9a93f),
    hay: mat(0xcda84a),
    leafGreen: mat(0x3f6e2a),
    cow: mat(0x2b2622),
    cowSpot: mat(0xe9e4da),
    sheep: mat(0xe6e1d6),
    dog: mat(0x8a6034),
    water: mat(0x3a6f9e),
    tractorGreen: mat(0x3a6b2e),
    tractorYellow: mat(0xe0b321),
    tire: mat(0x1c1c1c),
    scareShirt: mat(0xb53d3d),
    scareHead: mat(0xd9b46a),
    chick: mat(0xcf4633),
  };


  /* ======================================================================
     THE FARM KIT — the crops, the fence, the bale and the scarecrow as
     real plants and real carpentry, in metres. Until 2026-10-31 a corn
     plant was a 0.18 m green box, a wheat clump a five-sided golden cone,
     a fence post a square stick and a scarecrow four boxes. (The pasture
     tuft, a fountain of loose blades scattered over the grazing, was
     deleted with every other loose blade in the game: the owner, 2026-12,
     "I don't think we need any of those blades of grass". A pasture is its
     painted sward.) Every piece below keeps the OLD piece's pivot
     and size (the instance matrices that place them are unchanged — a
     plant is still centred on its own mid-height, a post on its 1.1 m
     middle, a bale on its axis), so only the vertices changed.
     Each geometry is ONE non-indexed buffer with flat normals and a vertex
     colour around 1.0, worn by a vertex-colour copy of the old material's
     hue: a stalk, its blades and its tassel are one draw per crop, as the
     box was.
  ====================================================================== */
  function Acc() { this.p = []; this.c = []; }
  Acc.prototype.tri = function (a, b, c, k) {
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) this.c.push(k[0], k[1], k[2]);
  };
  Acc.prototype.quad = function (a, b, c, d, k) { this.tri(a, b, c, k); this.tri(a, c, d, k); };
  // any r128 geometry, transformed, one colour (or a per-vertex fn)
  Acc.prototype.geo = function (g, m4, k) {
    const n = g.index ? g.toNonIndexed() : g;
    if (m4) n.applyMatrix4(m4);
    const P = n.attributes.position;
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i));
      const kk = typeof k === "function" ? k(P.getX(i), P.getY(i), P.getZ(i)) : k;
      this.c.push(kk[0], kk[1], kk[2]);
    }
    if (n !== g) n.dispose();
    g.dispose();
  };
  Acc.prototype.build = function (name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.name = name;
    // Every kit geometry is built once and cached (farmGeoCache): the five
    // scarecrows, every bale, post and hedge of every farm share it, across
    // streamed jobs and rebuilds. SHARED, so the streamer never disposes or
    // packs it (core/citystream.js): it used to pack the scarecrow's when one
    // farm job parked while another farm's scarecrows were still standing,
    // and the shadow pass then read a null array (the farm render crash).
    g.userData._shared = true;
    return g;
  };
  function m4(x, y, z, rx, ry, rz) {
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(1, 1, 1));
  }
  function frng(seed) { let s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  // A grass-family BLADE: a strap that rises, arches and droops, tapering to
  // a point; `segs` quads along a parabola. Shared by corn and wheat.
  function blade(A, base, az, len, wid, rise, droop, segs, kBase, kTip) {
    const dx = Math.cos(az), dz = Math.sin(az), sx = -dz, sz = dx;
    let prevL = null, prevR = null;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const out = len * t, up = len * (rise * t - droop * t * t);
      const w = wid * (1 - t * 0.85) * (t < 0.12 ? 0.6 + t * 3.3 : 1);
      const cx = base[0] + dx * out, cy = base[1] + up, cz = base[2] + dz * out;
      const L = [cx + sx * w / 2, cy, cz + sz * w / 2], R = [cx - sx * w / 2, cy, cz - sz * w / 2];
      if (prevL) {
        const k = [kBase[0] + (kTip[0] - kBase[0]) * t, kBase[1] + (kTip[1] - kBase[1]) * t, kBase[2] + (kTip[2] - kBase[2]) * t];
        if (i === segs) A.tri(prevL, prevR, [cx, cy, cz], k); else A.quad(prevL, prevR, R, L, k);
      }
      prevL = L; prevR = R;
    }
  }

  const farmGeoCache = Object.create(null);
  const farmKit = {
    // CORN — 2.1 m, centred on its mid-height (the old box's pivot): a
    // tapering stalk with nodes, eight arching leaves alternating up the
    // stem, one husked ear in a leaf axil, and the tassel's spreading
    // branches on top.
    corn: function () {
      if (farmGeoCache.corn) return farmGeoCache.corn;
      const A = new Acc(), r = frng(0xc0a1), H = 2.1, y0 = -H / 2;
      A.geo(new THREE.CylinderGeometry(0.016, 0.028, H * 0.9, 5, 1, true), m4(0, y0 + H * 0.45, 0), [0.92, 1.0, 0.80]);
      let az = r() * Math.PI * 2;
      for (let i = 0; i < 8; i++) {
        az += Math.PI + (r() - 0.5) * 0.7;
        const h = y0 + 0.34 + i * 0.17;
        const len = 0.62 + 0.32 * Math.sin(Math.PI * (0.25 + i / 10));
        blade(A, [0, h, 0], az, len, 0.085, 1.15 - i * 0.04, 1.35 + r() * 0.3, 5, [0.82, 0.95, 0.78], [1.05, 1.08, 0.70]);
      }
      // the ear, in the axil of the fourth leaf, leaning out
      A.geo(new THREE.CylinderGeometry(0.022, 0.038, 0.24, 6), m4(Math.cos(az) * 0.06, y0 + 1.05, Math.sin(az) * 0.06, 0.35, az, 0), [1.30, 1.22, 0.62]);
      A.geo(new THREE.ConeGeometry(0.022, 0.08, 5), m4(Math.cos(az) * 0.10, y0 + 1.20, Math.sin(az) * 0.10, 0.35, az, 0), [1.45, 1.20, 0.70]);
      // the tassel
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + r();
        blade(A, [0, y0 + H * 0.9, 0], a, 0.22, 0.012, 1.9, 1.6, 2, [1.45, 1.30, 0.62], [1.60, 1.35, 0.58]);
      }
      blade(A, [0, y0 + H * 0.9, 0], 0, 0.12, 0.014, 2.2, 0.3, 2, [1.45, 1.30, 0.62], [1.55, 1.35, 0.6]);
      return (farmGeoCache.corn = A.build("farm-corn-plant"));
    },
    // WHEAT / SOY CLUMP — 0.95 m, centred: a tiller of stems, each ending in
    // a bearded ear (wheat) on a golden stalk, with a few flag leaves.
    wheat: function () {
      if (farmGeoCache.wheat) return farmGeoCache.wheat;
      const A = new Acc(), r = frng(0x3ea7), H = 0.95, y0 = -H / 2;
      for (let i = 0; i < 13; i++) {
        const a = r() * Math.PI * 2, lean = 0.05 + r() * 0.16, h = H * (0.76 + r() * 0.2);
        const bx = Math.cos(a) * 0.05, bz = Math.sin(a) * 0.05;
        const tx = bx + Math.cos(a) * lean * h, tz = bz + Math.sin(a) * lean * h, ty = y0 + h;
        const sx = -Math.sin(a) * 0.006, sz = Math.cos(a) * 0.006;
        A.tri([bx - sx, y0, bz - sz], [bx + sx, y0, bz + sz], [tx, ty, tz], [0.92, 0.95, 0.80]);
        // the ear: a slim spindle (two crossed diamonds) nodding off the tip
        const ex = Math.cos(a) * 0.035, ez = Math.sin(a) * 0.035, el = 0.10;
        const e0 = [tx, ty, tz], e1 = [tx + ex, ty + el, tz + ez];
        const mid = [(e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2, (e0[2] + e1[2]) / 2];
        const k = [1.12, 1.05, 0.90];
        A.tri(e0, [mid[0] + 0.016, mid[1], mid[2]], e1, k); A.tri(e0, e1, [mid[0] - 0.016, mid[1], mid[2]], k);
        A.tri(e0, [mid[0], mid[1], mid[2] + 0.016], e1, k); A.tri(e0, e1, [mid[0], mid[1], mid[2] - 0.016], k);
        // the awns: one bristle up off the ear
        A.tri([e1[0] - 0.003, e1[1], e1[2]], [e1[0] + 0.003, e1[1], e1[2]], [e1[0] + ex * 0.6, e1[1] + 0.07, e1[2] + ez * 0.6], [1.2, 1.1, 0.9]);
      }
      for (let i = 0; i < 5; i++) blade(A, [0, y0 + 0.05, 0], r() * Math.PI * 2, 0.36, 0.022, 1.1, 1.0, 3, [0.80, 0.92, 0.70], [1.0, 1.0, 0.82]);
      return (farmGeoCache.wheat = A.build("farm-wheat-tiller"));
    },
    // FENCE POST — 1.1 m, centred (the old box's pivot): a round treated
    // post with a weathered cut top, bark-dark at the foot.
    post: function () {
      if (farmGeoCache.post) return farmGeoCache.post;
      const A = new Acc();
      A.geo(new THREE.CylinderGeometry(0.068, 0.075, 1.06, 7, 1, false), m4(0, -0.02, 0), function (x, y) {
        const t = (y + 0.55) / 1.1; const v = 0.72 + 0.32 * t; return [v, v * 0.97, v * 0.92];
      });
      A.geo(new THREE.ConeGeometry(0.07, 0.06, 7), m4(0, 0.54, 0), [1.05, 1.0, 0.92]);
      return (farmGeoCache.post = A.build("farm-fence-post"));
    },
    // FENCE BOARD — 1 m long on z (scaled along the run), a sawn plank
    // 0.14 m deep, 35 mm thick, standing on edge.
    board: function () {
      if (farmGeoCache.board) return farmGeoCache.board;
      const A = new Acc();
      A.geo(new THREE.BoxGeometry(0.035, 0.14, 1), null, function (x, y) { return y > 0 ? [1.04, 1.02, 0.98] : [0.88, 0.86, 0.82]; });
      return (farmGeoCache.board = A.build("farm-fence-board"));
    },
    // ROUND BALE — r 0.7, 1.6 long on Y, centred (the instance lays it on
    // its side): rounded shoulders, and end faces in concentric rings, the
    // spiral a round baler rolls.
    bale: function () {
      if (farmGeoCache.bale) return farmGeoCache.bale;
      const pts = [];
      const ends = [0, 0.12, 0.24, 0.36, 0.48, 0.58];
      for (const e of ends) pts.push(new THREE.Vector2(e, -0.8));
      pts.push(new THREE.Vector2(0.65, -0.77), new THREE.Vector2(0.69, -0.70), new THREE.Vector2(0.70, -0.4), new THREE.Vector2(0.70, 0),
        new THREE.Vector2(0.70, 0.4), new THREE.Vector2(0.69, 0.70), new THREE.Vector2(0.65, 0.77));
      for (let i = ends.length - 1; i >= 0; i--) pts.push(new THREE.Vector2(ends[i], 0.8));
      const A = new Acc();
      A.geo(new THREE.LatheGeometry(pts, 16), null, function (x, y, z) {
        const rad = Math.hypot(x, z);
        if (Math.abs(y) > 0.79) { const ring = Math.round(rad / 0.12) & 1; return ring ? [0.86, 0.82, 0.70] : [1.04, 1.0, 0.92]; }
        const band = Math.abs(y) < 0.05 || Math.abs(Math.abs(y) - 0.4) < 0.05 ? 0.86 : 1;   // the twine wraps
        return [band, band * 0.98, band * 0.94];
      });
      return (farmGeoCache.bale = A.build("farm-round-bale"));
    },
    // SCARECROW — 2.6 m on its post, origin at the foot: a cross of rough
    // poles, a plaid-red shirt stuffed over the crossbar with sleeves to the
    // ends, straw at the cuffs and the collar, a burlap head and a hat.
    scarecrow: function (shirtHex, headHex) {
      const key = "scare" + shirtHex + "_" + headHex;
      if (farmGeoCache[key]) return farmGeoCache[key];
      const A = new Acc();
      const c = function (hex, mul) { const k = new THREE.Color(hex); return [k.r * (mul || 1), k.g * (mul || 1), k.b * (mul || 1)]; };
      const wood = c(0x6e5132), shirt = c(shirtHex), shirtD = c(shirtHex, 0.7), straw = c(0xd9c27a), head = c(headHex), hat = c(0x5a4630);
      A.geo(new THREE.CylinderGeometry(0.05, 0.06, 2.3, 6), m4(0, 1.15, 0), wood);
      A.geo(new THREE.CylinderGeometry(0.035, 0.035, 1.7, 6), m4(0, 1.75, 0, 0, 0, Math.PI / 2), wood);
      A.geo(new THREE.CylinderGeometry(0.22, 0.26, 0.72, 8), m4(0, 1.45, 0), function (x, y) {
        return (Math.floor((y + 3) / 0.12) & 1) ? shirt : shirtD;                              // plaid bands
      });
      for (let s = -1; s <= 1; s += 2) {
        A.geo(new THREE.CylinderGeometry(0.075, 0.10, 0.62, 7), m4(s * 0.47, 1.73, 0, 0, 0, s * (Math.PI / 2 + 0.06)), shirt);
        for (let k = 0; k < 4; k++) A.geo(new THREE.ConeGeometry(0.03, 0.18, 4), m4(s * (0.82 + k * 0.01), 1.70 - k * 0.03, (k - 1.5) * 0.04, 0, 0, s * (Math.PI / 2 + 0.5 + k * 0.15)), straw);
      }
      for (let k = 0; k < 6; k++) A.geo(new THREE.ConeGeometry(0.03, 0.2, 4), m4(Math.cos(k) * 0.1, 1.08, Math.sin(k) * 0.1, Math.PI + Math.cos(k) * 0.3, 0, Math.sin(k) * 0.3), straw);
      A.geo(new THREE.SphereGeometry(0.2, 8, 6), m4(0, 2.02, 0), head);
      A.geo(new THREE.CylinderGeometry(0.34, 0.34, 0.025, 12), m4(0, 2.17, 0), hat);
      A.geo(new THREE.CylinderGeometry(0.15, 0.18, 0.2, 10), m4(0, 2.27, 0), hat);
      for (let k = 0; k < 7; k++) A.geo(new THREE.ConeGeometry(0.025, 0.16, 4), m4(Math.cos(k * 0.9) * 0.2, 2.10, Math.sin(k * 0.9) * 0.2, Math.sin(k * 0.9) * 1.2, 0, -Math.cos(k * 0.9) * 1.2), straw);
      return (farmGeoCache[key] = A.build("farm-scarecrow"));
    },
    // HEDGE CLUMP — one 2.4 m length of field hedge, origin at the foot,
    // run along z: three lumpy leaf masses of uneven height over a woody
    // base, darker inside and low down. Instanced along every hedge line.
    hedge: function () {
      if (farmGeoCache.hedge) return farmGeoCache.hedge;
      const A = new Acc(), r = frng(0x4ed6e);
      for (let k = 0; k < 3; k++) {
        const g = new THREE.IcosahedronGeometry(1, 1);
        const P = g.attributes.position;
        for (let i = 0; i < P.count; i++) {
          const j = 0.82 + r() * 0.3;
          P.setXYZ(i, P.getX(i) * j, P.getY(i) * j, P.getZ(i) * j);
        }
        const h = 1.25 + r() * 0.5;
        g.scale(0.85 + r() * 0.2, h * 0.62, 0.62);
        A.geo(g, m4((r() - 0.5) * 0.3, h * 0.55, -0.8 + k * 0.8, 0, r() * 3, 0), function (x, y) {
          const v = 0.62 + Math.min(0.5, y * 0.28); return [v * 0.92, v, v * 0.84];
        });
      }
      A.geo(new THREE.BoxGeometry(0.9, 0.35, 2.4), m4(0, 0.17, 0), [0.45, 0.42, 0.36]);
      return (farmGeoCache.hedge = A.build("farm-hedge-clump"));
    },
    // HEDGEROW TREE — an oak left standing in the hedge: a trunk that forks
    // into three limbs under a broad, broken crown. ~11 m, origin at the foot.
    hedgeTree: function () {
      if (farmGeoCache.hedgeTree) return farmGeoCache.hedgeTree;
      const A = new Acc(), r = frng(0x0a4e), bark = [0.26, 0.21, 0.16];
      A.geo(new THREE.CylinderGeometry(0.32, 0.45, 4.2, 8), m4(0, 2.1, 0), bark);
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + r() * 0.5;
        A.geo(new THREE.CylinderGeometry(0.14, 0.24, 3.2, 6), m4(Math.cos(a) * 0.7, 5.3, Math.sin(a) * 0.7, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5), bark);
      }
      for (let k = 0; k < 6; k++) {
        const a = k * 1.05 + r() * 0.4, d = k ? 2.2 + r() * 1.2 : 0;
        const g = new THREE.IcosahedronGeometry(2.2 + r() * 0.9, 1);
        g.scale(1, 0.78, 1);
        A.geo(g, m4(Math.cos(a) * d, 7.6 + r() * 1.6 + (k ? 0 : 1.2), Math.sin(a) * d), function (x, y) {
          const v = 0.6 + Math.min(0.45, (y - 6) * 0.08); return [v * 0.30, v * 0.42, v * 0.20];
        });
      }
      return (farmGeoCache.hedgeTree = A.build("farm-hedgerow-tree"));
    },
    material: function (hex, double) {
      const key = "m" + hex + (double ? "d" : "");
      if (farmGeoCache[key]) return farmGeoCache[key];
      const m = new THREE.MeshLambertMaterial({ color: hex, vertexColors: true, side: double ? THREE.DoubleSide : THREE.FrontSide });
      m._shared = true;
      return (farmGeoCache[key] = m);
    },
  };
  CBZ.farmKit = farmKit;

  function hexOf(m, d) { return m && m.color ? m.color.getHex() : d; }

  CBZ.addLandmass(function (city) {
    const root = city.root;
    if (!root) return;
    armRng();

    const cols = CBZ.colliders || (CBZ.colliders = []);

    // ---- HARVEST MARKET town (T7) -----------------------------------------
    // A real farm-county market grown from the reusable CBZ.buildTown generator
    // using the farmland-tied recipe (citytemplates.js: grocer/feed&seed/co-op
    // bank/diner/dry-goods). Placed on the farm-road spine (ROAD_X=1180) near the
    // south edge, on open ground that clears the homestead (SE cell, x≈1454) and
    // the farm stand. The field/scatter loops below SKIP this rect via inTown so
    // crops/hay/scarecrows don't grow in the streets — but ONLY when the
    // generator + recipe are present (HAS_TOWN), so the biome is byte-identical
    // if towngen is absent (zero regression).
    const HAS_TOWN = typeof CBZ.buildTown === "function" && !!(CBZ.CITY_TEMPLATES && CBZ.CITY_TEMPLATES.harvestmarket);
    const TOWN_CX = CX, TOWN_CZ = MAXZ - 80, TOWN_HX = 130, TOWN_HZ = 70;
    const TOWN = { minX: TOWN_CX - TOWN_HX, maxX: TOWN_CX + TOWN_HX, minZ: TOWN_CZ - TOWN_HZ, maxZ: TOWN_CZ + TOWN_HZ };
    function inTown(x, z) {
      // (the market town runs on up to 37 m past its last street, city/townplan.js)
      return HAS_TOWN && x > TOWN.minX - 30 && x < TOWN.maxX + 30 && z > TOWN.minZ - 38 && z < TOWN.maxZ + 38;
    }
    // A parcel is an area, not a point. The old centre-point check let a field
    // straddle the market boundary, so crops/fences could visibly continue
    // underneath buildings. Reject any parcel whose actual footprint meets the
    // protected town rectangle.
    function parcelTouchesTown(x, z, w, d) {
      if (!HAS_TOWN) return false;
      return x - w / 2 < TOWN.maxX + 30 && x + w / 2 > TOWN.minX - 30 &&
             z - d / 2 < TOWN.maxZ + 38 && z + d / 2 > TOWN.minZ - 38;
    }
    if (CBZ.worldLayout && HAS_TOWN) CBZ.worldLayout.reserve("farm:harvest-market", TOWN, { pad: 12 });

    // ---- helpers (mirror expansion.js idioms) ----------------------------
    function plane(x, z, w, d, material, y, rotY) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
      m.rotation.x = -Math.PI / 2;
      if (rotY) m.rotation.z = rotY;
      m.position.set(x, y == null ? 0.02 : y, z);
      m.receiveShadow = true;
      root.add(m);
      return m;
    }
    function box(x, y, z, w, h, d, material, solid) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      root.add(m);
      if (solid) cols.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, ref: m });
      return m;
    }
    function cyl(x, y, z, rTop, rBot, h, material, solid) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 12), material);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      root.add(m);
      if (solid) {
        const rad = Math.max(rTop, rBot);
        cols.push({ minX: x - rad, maxX: x + rad, minZ: z - rad, maxZ: z + rad, ref: m });
      }
      return m;
    }

    // =====================================================================
    // 1) GROUND OWNERSHIP — the actual skin is built after parcel selection
    //    below, so soil, grass, crop rows, lanes and irrigation can all live in
    //    ONE texture on ONE mesh. No hidden full-size substrate remains.
    // =====================================================================

    // A true exterior feather replaces the old larger full rectangle, so the
    // valley no longer reads as an overlapping square layer from the air.
    if (CBZ.makeBiomeEdgeRing) {
      CBZ.makeBiomeEdgeRing(root, {
        cx: CX, cz: CZ, hx: (MAXX - MINX) / 2 + 8, hz: (MAXZ - MINZ) / 2 + 8,
        feather: 104, segments: 20,
        feathers: (CBZ.CONFIG && CBZ.CONFIG.MAP_RESERVE_V1) ? { west: 0, north: 0 } : { west: 0 },
        // The working parcels remain deliberately rectilinear, but the farm
        // COUNTY around them now extends for kilometres as rolling pasture.
        // Rides the footprint scale — with BIOME_ORGANIC_EDGES on, this field
        // is the county's real edge outside the rect, not a paint job.
        spread: { west: 70 * FSC, east: 560 * FSC, north: 440 * FSC, south: 150 * FSC },
        // farm country's real extent is the world plan's valleys (Mercy
        // Valley, the Coyle Plain); this county is the authored heart of it
        sources: (CBZ.worldPlan && CBZ.worldPlan.lobes && CBZ.worldPlan.lobes.farmland) || null,
        inner: 0x647847, outer: 0x567048, featherNorm: 0.22,
        owner: "farmland",
        y: 0.006, seed: 0xfa411,
      });
    }

    // =====================================================================
    // 2) FIELD PARCELS — patchwork of big rectangular fields. Each parcel:
    //    a single striped bulk quad (ONE draw call) + ONE InstancedMesh of
    //    close-up plants. Lanes between parcels stay bare soil.
    // =====================================================================
    // sRGB display colours, decoded with the canvas (CBZ.groundLinear below)
    // to real reflectance: a green canopy ~0.04/0.10/0.03, ripe wheat
    // ~0.30/0.24/0.10, bare soil ~0.10-0.15, the same family as the continent
    // plate's crops round the county. (The rows used to be 0xc9a93f / 0x6f8a32
    // lime, taken as linear: pastel yellow and mint from the air.)
    const CROPS = [
      { name: "corn", base: 0x57483a, row: 0x42592e, period: 16, gap: 0.45, h: 2.1, plant: "corn", green: M.cornGreen },
      { name: "wheat", base: 0x7a6746, row: 0x9a8a55, period: 22, gap: 0.55, h: 0.95, plant: "wheat", green: M.wheat },
      { name: "plowed", base: 0x5b4331, row: 0x4a3526, period: 14, gap: 0.4, h: 0, plant: null, green: null },
      { name: "pasture", base: 0x4e6239, row: 0x566a3f, period: 10, gap: 0.5, h: 0, plant: null, draws: 160, green: M.leafGreen },
      { name: "soy", base: 0x514f33, row: 0x55682f, period: 18, gap: 0.5, h: 0.7, plant: "wheat", green: M.leafGreen },
    ];

    /* THE FIELD PLAN. It was a 4 by 4 chessboard of equal 290 m squares with
       a 10 m lane between every one, inside a square soil frame: from the air
       a quilt in a picture frame, and no farm is laid out like that. A farm
       is a few TRACKS off the county road, each block between them cut into
       fields of whatever size the land was bought and hedged in, a farmyard
       at the end of its own drive, and an edge that is whatever the last
       field happens to be. So:
         - the county road runs on north as the farm's spine track;
         - east-west tracks branch off it, staggered either side (T junctions,
           not one crossroads grid);
         - every block between tracks is split, again and again at uneven
           places, into fields 110 to 330 m across; the line between two
           fields is a HEDGE (with oaks left standing in it), the side of a
           field on a track is a post-and-rail fence with a field gate;
         - the outer side of every edge field stops short by an uneven
           amount, so the county ends in meadow, not a ruled line;
         - the farmstead keeps its place (the old south-east cell's centre:
           the barn, house, silos and everyone's work spots hang on it) in a
           gravel yard on its own drive off the track. */
    const fieldArea = { minX: MINX + 40, maxX: MAXX - 40, minZ: MINZ + 40, maxZ: MAXZ - 40 };
    const COLS = 4, ROWS = 4, LANE = 10;
    // (the old cell size: only the farmstead's place and the work-anchor
    // fallback still read it)
    const cellW = (fieldArea.maxX - fieldArea.minX - LANE * (COLS - 1)) / COLS;
    const cellD = (fieldArea.maxZ - fieldArea.minZ - LANE * (ROWS - 1)) / ROWS;
    const HS_X = fieldArea.minX + cellW / 2 + (COLS - 1) * (cellW + LANE);
    const HS_Z = fieldArea.minZ + cellD / 2 + (ROWS - 1) * (cellD + LANE);
    const parcels = [];

    // build all plant instances per crop type into ONE InstancedMesh each
    // (matrices gathered across every parcel of that crop → one draw call).
    const plantMatrices = {};        // cropName -> [Matrix4...]

    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(),
      _p = new THREE.Vector3(), _scl = new THREE.Vector3();
    function pushPlant(name, x, y, z, sx, sy, sz, ry) {
      (plantMatrices[name] || (plantMatrices[name] = []));
      _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry || 0);
      _p.set(x, y, z); _scl.set(sx, sy, sz);
      _m.compose(_p, _q, _scl);
      plantMatrices[name].push(_m.clone());
    }

    const FA_W = fieldArea.maxX - fieldArea.minX, FA_D = fieldArea.maxZ - fieldArea.minZ;
    const TRACK = 7;                                  // a farm track: one tractor wide, passing places aside
    const SPINE_X = ROAD_X;
    const YARD = { minX: HS_X - 78, maxX: Math.min(fieldArea.maxX + 20, HS_X + 92), minZ: HS_Z - 52, maxZ: Math.min(fieldArea.maxZ + 10, HS_Z + 62) };
    const westTracks = [fieldArea.minZ + FA_D * 0.37, fieldArea.minZ + FA_D * 0.66];
    const eastTracks = [fieldArea.minZ + FA_D * 0.26, YARD.minZ - TRACK / 2 - 2];
    // tracks as segments {x0,z0,x1,z1} (centre lines), for paint and gates
    const tracks = [];
    tracks.push({ x0: SPINE_X, z0: fieldArea.minZ - 10, x1: SPINE_X, z1: HAS_TOWN ? TOWN.minZ : fieldArea.maxZ + 40 });
    for (const z of westTracks) tracks.push({ x0: fieldArea.minX + 18, z0: z, x1: SPINE_X, z1: z });
    for (const z of eastTracks) tracks.push({ x0: SPINE_X, z0: z, x1: fieldArea.maxX - 14, z1: z });
    // the farmyard drive: off the lower east track, down into the yard
    const DRIVE_X = YARD.minX + 30;
    const SPUR_Z = HS_Z - 2;
    tracks.push({ x0: DRIVE_X, z0: eastTracks[1], x1: DRIVE_X, z1: YARD.minZ + 6 });

    // blocks between tracks; side flags say what bounds each side ("t" track, "e" county edge)
    const HT = TRACK / 2 + 2.5;                       // track half-width + verge
    const blocks = [];
    {
      const wz = [fieldArea.minZ].concat(westTracks, [fieldArea.maxZ]);
      for (let i = 0; i < wz.length - 1; i++) blocks.push({
        minX: fieldArea.minX, maxX: SPINE_X - HT, minZ: wz[i] + (i ? HT : 0), maxZ: wz[i + 1] - (i < wz.length - 2 ? HT : 0),
        w: "e", e: "t", n: i ? "t" : "e", s: i < wz.length - 2 ? "t" : "e" });
      const ez = [fieldArea.minZ].concat(eastTracks, [fieldArea.maxZ]);
      for (let i = 0; i < ez.length - 1; i++) blocks.push({
        minX: SPINE_X + HT, maxX: fieldArea.maxX, minZ: ez[i] + (i ? HT : 0), maxZ: ez[i + 1] - (i < ez.length - 2 ? HT : 0),
        w: "t", e: "e", n: i ? "t" : "e", s: i < ez.length - 2 ? "t" : "e" });
    }
    // the hedges between fields (centre lines), laid where a block is split
    const hedges = [];
    const fields = [];
    function split(b, depth) {
      const bw = b.maxX - b.minX, bd = b.maxZ - b.minZ;
      if (bw < 40 || bd < 40) return;
      // the farmyard takes its corner of the block it stands in
      if (b.minX < YARD.minX && b.maxX > YARD.minX && b.minZ < YARD.maxZ && b.maxZ > YARD.minZ && !b.yardDone) {
        const cut = YARD.minX - 3;
        hedges.push({ x0: cut + 1.5, z0: b.minZ, x1: cut + 1.5, z1: b.maxZ });
        split(Object.assign({}, b, { maxX: cut, e: "h", yardDone: true }), depth);
        return;                                       // east of the cut is the yard
      }
      const big = Math.max(bw, bd);
      if (depth > 4 || (big < 330 && (depth > 1 || big < 200)) || big < 150) { fields.push(b); return; }
      const t = rr(0.36, 0.64);
      if (bw >= bd) {
        const x = b.minX + bw * t;
        hedges.push({ x0: x, z0: b.minZ, x1: x, z1: b.maxZ });
        split(Object.assign({}, b, { maxX: x - 2, e: "h" }), depth + 1);
        split(Object.assign({}, b, { minX: x + 2, w: "h" }), depth + 1);
      } else {
        const z = b.minZ + bd * t;
        hedges.push({ x0: b.minX, z0: z, x1: b.maxX, z1: z });
        split(Object.assign({}, b, { maxZ: z - 2, s: "h" }), depth + 1);
        split(Object.assign({}, b, { minZ: z + 2, n: "h" }), depth + 1);
      }
    }
    for (const b of blocks) split(b, 0);
    // the county's edge: each edge field stops short by its own amount
    for (const f of fields) {
      if (f.w === "e") f.minX += rr(0, 60);
      if (f.e === "e") f.maxX -= rr(0, 60);
      if (f.n === "e") f.minZ += rr(0, 60);
      if (f.s === "e") f.maxZ -= rr(0, 60);
    }
    // a hedge that now runs past the field ends it divides is trimmed to them
    for (const h of hedges) {
      let lo = Infinity, hi = -Infinity;
      const vert = h.x0 === h.x1;
      for (const f of fields) {
        if (vert ? (Math.abs(f.maxX + 2 - h.x0) < 3 || Math.abs(f.minX - 2 - h.x0) < 3) : (Math.abs(f.maxZ + 2 - h.z0) < 3 || Math.abs(f.minZ - 2 - h.z0) < 3)) {
          const a = vert ? f.minZ : f.minX, c = vert ? f.maxZ : f.maxX;
          const ha = vert ? Math.min(h.z0, h.z1) : Math.min(h.x0, h.x1), hb = vert ? Math.max(h.z0, h.z1) : Math.max(h.x0, h.x1);
          if (c > ha && a < hb) { lo = Math.min(lo, Math.max(a, ha)); hi = Math.max(hi, Math.min(c, hb)); }
        }
      }
      if (vert) { h.z0 = lo; h.z1 = hi; } else { h.x0 = lo; h.x1 = hi; }
      h.ok = hi - lo > 8;
    }
    // the market town gets clean ground: a field that reaches it is cut back
    // (whichever way loses less), or dropped if too little is left
    function clipTown(f) {
      if (!HAS_TOWN) return f;
      const P = 10;
      if (!(f.minX < TOWN.maxX + P && f.maxX > TOWN.minX - P && f.minZ < TOWN.maxZ + P && f.maxZ > TOWN.minZ - P)) return f;
      const opts = [
        Object.assign({}, f, { maxZ: TOWN.minZ - P, s: "t" }),
        Object.assign({}, f, { maxX: TOWN.minX - P, e: "t" }),
        Object.assign({}, f, { minX: TOWN.maxX + P, w: "t" }),
      ].filter((o) => o.maxX - o.minX >= 50 && o.maxZ - o.minZ >= 50);
      if (!opts.length) return null;
      opts.sort((a, b) => (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ));
      return opts[0];
    }
    parcels.push({ px: HS_X, pz: HS_Z, crop: null, homestead: true });
    for (let fi = 0; fi < fields.length; fi++) {
      const f = clipTown(fields[fi]);
      if (!f || f.maxX - f.minX < 50 || f.maxZ - f.minZ < 50) continue;
      const w = f.maxX - f.minX, d = f.maxZ - f.minZ, px = (f.minX + f.maxX) / 2, pz = (f.minZ + f.maxZ) / 2;
      const crop = pick(CROPS);
      // rows run the long way of the field, as a drill does
      const rotY = w >= d ? Math.PI / 2 : 0;
      parcels.push({ px, pz, crop, w, d, rotY, sides: { n: f.n, s: f.s, e: f.e, w: f.w } });
    }
    // the stock fields: the two fields nearest the yard and the south-west
    // corner are grazing (the herds are put there below)
    {
      const near = (x, z) => parcels.filter((p) => p.crop).sort((a, b) => Math.hypot(a.px - x, a.pz - z) - Math.hypot(b.px - x, b.pz - z))[0];
      const pa = near(HS_X - 160, HS_Z - 40), pb = near(MINX + 130, MAXZ - 140);
      const pasture = CROPS.find((c) => c.name === "pasture");
      if (pa) pa.crop = pasture;
      if (pb) { pb.crop = pasture; pb.sheep = true; }
    }
    // the grazing, for a probe or a camera to find (the herds are live wildlife)
    CBZ.farmPastures = parcels.filter(function (p) { return p.crop && p.crop.name === "pasture"; })
      .map(function (p) { return { x: p.px, z: p.pz, w: p.w, d: p.d, sheep: !!p.sheep }; });
    for (const p of parcels) {
      // a pasture grows nothing loose (its sward is painted), but it still
      // takes the draws its tufts took, so every hedge, tree, herd and the
      // coop below keep their places in this shared stream
      if (!p.crop || !(p.crop.plant || p.crop.draws)) continue;
      // close-up density: scatter plant instances inside it, by area
      const per = p.crop.plant === "corn" ? 240 : p.crop.draws || 200;
      const dens = Math.round(per * Math.min(1.6, Math.max(0.35, (p.w * p.d) / (292 * 292))));
      for (let i = 0; i < dens; i++) {
        const x = p.px + rr(-p.w / 2 + 2, p.w / 2 - 2);
        const z = p.pz + rr(-p.d / 2 + 2, p.d / 2 - 2);
        const sy = rr(0.8, 1.2);
        const sx = rr(0.8, 1.15), sz = rr(0.8, 1.15), ry = rr(0, Math.PI);
        if (p.crop.plant) pushPlant(p.crop.plant, x, (p.crop.h || 0.6) * sy / 2 + 0.04, z, sx, sy, sz, ry);
      }
    }

    // One physical/rendered farm surface. Parcel colours and row direction are
    // still deterministic, but they are texels rather than coplanar quads.
    (function buildUnifiedFarmSurface() {
      const x0 = MINX - 8, z0 = MINZ - 8;
      const W = (MAXX - MINX) + 16, D = (MAXZ - MINZ) + 16;
      const canvas = document.createElement("canvas"); canvas.width = canvas.height = 2048;
      const ctx = canvas.getContext("2d");
      function css(c) { return "#" + (c >>> 0).toString(16).padStart(6, "0"); }
      function rx(x) { return (x - x0) / W * canvas.width; }
      function rz(z) { return (z - z0) / D * canvas.height; }
      function rect(x, z, w, d, color) {
        ctx.fillStyle = css(color);
        ctx.fillRect(rx(x - w / 2), rz(z - d / 2), w / W * canvas.width, d / D * canvas.height);
      }
      function seg(a, color, wid) {
        const x = (a.x0 + a.x1) / 2, z = (a.z0 + a.z1) / 2;
        if (a.x0 === a.x1) rect(x, z, wid, Math.abs(a.z1 - a.z0) + wid, color);
        else rect(x, z, Math.abs(a.x1 - a.x0) + wid, wid, color);
      }
      // THE SURFACE IS ONLY THE FARM. It used to be one opaque square of
      // meadow under the whole county, so however the fields were laid the
      // county read from the air as a green square with a ruled edge. Now the
      // canvas is clear wherever there is no field, track or yard, the mesh
      // cuts those texels out (alphaTest), and the country plate shows
      // between: the county ends where its last field ends.
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // the headland round each field, out to the hedge line or the track verge
      for (const p of parcels) if (p.crop) rect(p.px, p.pz, p.w + 4.4, p.d + 4.4, 0x5a6c3e);
      // crop bodies + rows, with a 3 m headland of rough grass inside the fence
      for (const p of parcels) {
        if (!p.crop) continue;
        const iw = p.w - 6, id = p.d - 6;
        rect(p.px, p.pz, iw, id, p.crop.base);
        const spacing = 6, band = Math.max(1.2, spacing * p.crop.gap);
        if (p.rotY) {
          for (let z = p.pz - id / 2 + spacing / 2; z < p.pz + id / 2; z += spacing) rect(p.px, z, iw, band, p.crop.row);
        } else {
          for (let x = p.px - iw / 2 + spacing / 2; x < p.px + iw / 2; x += spacing) rect(x, p.pz, band, id, p.crop.row);
        }
      }
      // the farmyard: rolled gravel round the buildings
      rect((YARD.minX + YARD.maxX) / 2, (YARD.minZ + YARD.maxZ) / 2, YARD.maxX - YARD.minX - 8, YARD.maxZ - YARD.minZ - 8, 0x7d7564);
      rect((YARD.minX + YARD.maxX) / 2, (YARD.minZ + YARD.maxZ) / 2, YARD.maxX - YARD.minX - 14, YARD.maxZ - YARD.minZ - 14, 0x8a8170);
      // gravel yard drive spur connecting DRIVE_X safely past the barn & silos to the farmhouse north door
      const yardSpur = [
        { x0: DRIVE_X, z0: YARD.minZ + 6, x1: DRIVE_X, z1: SPUR_Z },
        { x0: DRIVE_X, z0: SPUR_Z, x1: HS_X + 33, z1: SPUR_Z },
        { x0: HS_X + 29, z0: SPUR_Z, x1: HS_X + 29, z1: HS_Z + 2.5 },
      ];
      for (const s of yardSpur) seg(s, 0x756c5b, 5.4);
      for (const s of yardSpur) seg(s, 0x9c927e, 4.0);
      // the tracks: packed earth, a grass crown between the wheel ruts
      for (const t of tracks) seg(t, 0x6f604a, TRACK + 1.5);
      for (const t of tracks) seg(t, 0x7c6b52, TRACK);
      for (const t of tracks) seg(t, 0x5f6a40, 1.1);
      // the drainage ditch: along the spine's east verge and one east-west track
      seg({ x0: SPINE_X + TRACK / 2 + 3, z0: fieldArea.minZ, x1: SPINE_X + TRACK / 2 + 3, z1: HAS_TOWN ? TOWN.minZ - 12 : fieldArea.maxZ }, 0x3a5a5e, 1.4);
      seg({ x0: fieldArea.minX + 30, z0: westTracks[0] + TRACK / 2 + 3, x1: SPINE_X - TRACK / 2 - 3, z1: westTracks[0] + TRACK / 2 + 3 }, 0x3a5a5e, 1.4);
      const tex = new THREE.CanvasTexture(canvas);
      tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = Math.min(8, CBZ.renderer && CBZ.renderer.capabilities ? CBZ.renderer.capabilities.getMaxAnisotropy() : 1);
      // painted in sRGB display colours: decoded, a wheat field is wheat and
      // soil is soil (undecoded the valley read pastel yellow and mint)
      if (CBZ.groundLinear) CBZ.groundLinear(tex);
      // THE FIELDS WEAR THE COUNTRY'S OWN SKIN (world/textures_surface.js
      // groundSkin). The painted plan stays the albedo, but a texel of it is
      // ~0.6 m, so from where you stand a pasture was one flat green sheet
      // with a tuft dropped on it every twenty metres (the tufts went with
      // every other loose blade). Now the pasture, the headlands and the
      // grass crown of each track carry the same turf and grass as the
      // meadow round the county, and the crop bodies their soil between the
      // rows. (No sand on a farm; it is flat, so no rock either.)
      const fmP = { vertexColors: false, color: 0xffffff, map: tex, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
      const fm = CBZ.groundSkin
        ? CBZ.groundSkin({ name: "farmland-ground", far: 420, sandY: [-9, -8], extra: fmP })
        : new THREE.MeshLambertMaterial(fmP);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, D), fm);
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(CX, 0.012, CZ);
      mesh.receiveShadow = true;
      mesh.userData.terrain = true; mesh.userData.worldSurface = true;
      // not a filled rectangle any more: continent.js must not carve the
      // country out of its bounding box (it would leave clear-colour holes
      // between the fields); the ground under the county is flattened instead
      mesh.userData.nonRectSurface = true;
      if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder({ name: "Coyle Valley farms", minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ });
      mesh.userData.surfaceOwner = "farmland"; mesh.userData.unifiedSurface = true;
      mesh.name = "farmland-unified-surface";
      root.add(mesh);
      CBZ.farmlandSurface = mesh;
    })();

    // ---- instanced plant prototypes -------------------------------------
    function buildInstanced(geo, material, mats, castShadow) {
      if (!mats || !mats.length) return null;
      const im = new THREE.InstancedMesh(geo, material, mats.length);
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = !!castShadow;
      im.receiveShadow = true;
      root.add(im);
      return im;
    }
    // Chunk high-tri crop stalks (corn/wheat) into 220 m world cells with
    // exact bounding spheres + 4 Hz distance culling so 1.08M tris of distant
    // valley stalks don't draw from downtown or high-altitude aircraft while
    // farmland-unified-surface already paints every field row to the horizon.
    function buildInstancedCrops(geo, material, mats, castShadow, cellSize, drawDist) {
      if (!mats || !mats.length) return;
      const cells = new Map();
      for (let i = 0; i < mats.length; i++) {
        const e = mats[i].elements;
        const k = Math.floor(e[12] / cellSize) + "," + Math.floor(e[14] / cellSize);
        let a = cells.get(k);
        if (!a) { a = []; cells.set(k, a); }
        a.push(mats[i]);
      }
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const protoR = bb ? Math.hypot(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) * 0.5 : 2;
      cells.forEach(function (list) {
        let nx = 1e9, xx = -1e9, ny = 1e9, xy = -1e9, nz = 1e9, xz = -1e9;
        for (let i = 0; i < list.length; i++) {
          const e = list[i].elements;
          const x = e[12], y = e[13], z = e[14];
          if (x < nx) nx = x; if (x > xx) xx = x;
          if (y < ny) ny = y; if (y > xy) xy = y;
          if (z < nz) nz = z; if (z > xz) xz = z;
        }
        const cx = (nx + xx) * 0.5, cy = (ny + xy) * 0.5, cz = (nz + xz) * 0.5;
        const r = Math.hypot(xx - nx, xy - ny, xz - nz) * 0.5 + protoR + 1;
        const g = geo.clone();
        // the cell's copy is this farm's own: a clone shares the kit
        // geometry's userData object, and its _shared flag (farmKit: the
        // cached prototype is never packed or disposed) would keep the
        // streamer from ever freeing these copies with the farm's job
        g.userData = {};
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r);
        const im = new THREE.InstancedMesh(g, material, list.length);
        for (let i = 0; i < list.length; i++) im.setMatrixAt(i, list[i]);
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = false;
        im.receiveShadow = true;
        im.frustumCulled = true;
        im.userData.drawDist = drawDist; if (CBZ.softEdge) CBZ.softEdge(material);
        root.add(im);
        _cropChunks.push({ im: im, cx: cx, cy: cy, cz: cz, r: r, d: drawDist, cast: !!castShadow });
      });
      armCropCull();
    }
    // the plants: real stalks, blades and ears (farmKit above), same pivots
    // (no pasture tufts: they went with every other loose blade, THE FARM KIT)
    buildInstancedCrops(farmKit.corn(), farmKit.material(hexOf(M.cornGreen, 0x4e7d2c), true), plantMatrices.corn, true, 220, 260);
    buildInstancedCrops(farmKit.wheat(), farmKit.material(hexOf(M.wheat, 0xc9a93f), true), plantMatrices.wheat, false, 220, 260);

    // =====================================================================
    // 3) FENCES — one InstancedMesh of posts + one thin box rail per field
    //    perimeter. We gather post matrices across all fields → one draw call.
    // =====================================================================
    const postMats = [], railMats = [];
    // A FENCE THAT DOES NOT FENCE IS A DRAWING OF A FENCE. Every field in this
    // biome was ringed with ~2,400 posts and ~110 rails through
    // `buildInstanced`, which pushes NO collider — so the one thing that tells
    // you where a farm ends stopped nothing, and you drove through every
    // boundary in the county. The collider goes on the RUN, not on the posts:
    // one thin AABB the length of the whole side (~110 boxes for the entire
    // network instead of ~2,400), which is also what actually blocks — a
    // per-post collider would leave 4 m gaps you could walk through anyway.
    // y-gated to the rail top (0.94), so it is a fence, not a wall: it is under
    // the 1.0 m NPC step ledge, and a chase can still put a car through it as
    // an obstacle rather than a cliff. Flag: BIOME_SOLID_TRUNKS (one revert
    // for every collider this solidity pass added to the biomes).
    let fenceCols = 0;
    function fenceSolid(x0, z0, x1, z1) {
      if (CBZ.CONFIG && CBZ.CONFIG.BIOME_SOLID_TRUNKS === false) return;
      const T = 0.18;                             // half-thickness of the rail run
      CBZ.colliders.push({
        minX: Math.min(x0, x1) - T, maxX: Math.max(x0, x1) + T,
        minZ: Math.min(z0, z1) - T, maxZ: Math.max(z0, z1) + T,
        y0: 0, y1: 0.94, noCam: true,
      });
      fenceCols++;
    }
    /* A FIELD BOUNDARY STOPS AT THE ROAD. Each side of a parcel is ~170 m of
       continuous rail and continuous collider, and this file has never asked
       whether anything drives across one — it survives today only because the
       inter-parcel dirt lanes happen to sit outside each parcel's own footprint
       and the county road is south of the farm. That is luck, not a rule, and
       the moment a route is laid through the grid it is 170 m of invisible
       fence across it. city/roadrules.js's shared law splits the run for us
       (mesh AND collider from the same pieces, so the rails can never disagree
       with what blocks). Synchronous: this biome builds at order 33, and any
       road it would need to open for either exists by then or is caught by the
       98.6 collider sweep. */
    function fenceLine(x0, z0, x1, z1) {
      const pieces = CBZ.roadGapRun
        ? CBZ.roadGapRun(x0, z0, x1, z1, { id: "farm:fence", thick: 0.36, min: 1.2 })
        : [{ x0: x0, z0: z0, x1: x1, z1: z1 }];
      for (let k = 0; k < pieces.length; k++) fenceRun(pieces[k].x0, pieces[k].z0, pieces[k].x1, pieces[k].z1);
    }
    function fenceRun(x0, z0, x1, z1) {
      const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
      if (!(len > 0.5)) return;
      const segs = Math.max(1, Math.round(len / 4));
      const ang = Math.atan2(dx, dz);
      fenceSolid(x0, z0, x1, z1);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs, x = x0 + dx * t, z = z0 + dz * t;
        _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
        _p.set(x, 0.55, z); _scl.set(1, 1, 1);
        _m.compose(_p, _q, _scl); postMats.push(_m.clone());
      }
      // two rails along the run
      for (let railY = 0.4; railY <= 0.9; railY += 0.5) {
        _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang);
        _p.set((x0 + x1) / 2, railY, (z0 + z1) / 2); _scl.set(1, 1, len);
        _m.compose(_p, _q, _scl); railMats.push(_m.clone());
      }
    }
    // fence each cropped parcel on the sides that face a track or the open
    // county; a side shared with the next field is the hedge (below). A side
    // on a track has a 5 m field gate in it, a third of the way along.
    const GATE = 5;
    function fenceSide(x0, z0, x1, z1, gate) {
      if (!gate) { fenceLine(x0, z0, x1, z1); return; }
      const L = Math.hypot(x1 - x0, z1 - z0); if (L < GATE * 3) { fenceLine(x0, z0, x1, z1); return; }
      const t0 = 0.3 - GATE / 2 / L, t1 = 0.3 + GATE / 2 / L;
      fenceLine(x0, z0, x0 + (x1 - x0) * t0, z0 + (z1 - z0) * t0);
      fenceLine(x0 + (x1 - x0) * t1, z0 + (z1 - z0) * t1, x1, z1);
    }
    for (const p of parcels) {
      if (!p.crop) continue;
      const hw = p.w / 2 - 1, hd = p.d / 2 - 1, sd = p.sides || {};
      if (sd.n !== "h") fenceSide(p.px - hw, p.pz - hd, p.px + hw, p.pz - hd, sd.n === "t");
      if (sd.e !== "h") fenceSide(p.px + hw, p.pz - hd, p.px + hw, p.pz + hd, sd.e === "t");
      if (sd.s !== "h") fenceSide(p.px + hw, p.pz + hd, p.px - hw, p.pz + hd, sd.s === "t");
      if (sd.w !== "h") fenceSide(p.px - hw, p.pz + hd, p.px - hw, p.pz - hd, sd.w === "t");
    }
    buildInstanced(farmKit.post(), farmKit.material(hexOf(M.wood, 0x6e5132)), postMats, false);
    buildInstanced(farmKit.board(), farmKit.material(hexOf(M.woodLt, 0x9b7b4e)), railMats, false);

    // THE HEDGES between fields: clumps every 2.2 m, an oak left standing
    // every so often, a gateway gap in the middle of each so stock and a
    // tractor can pass field to field. One collider per run, waist high.
    {
      const clumpMats = [], treeMats = [];
      const up = new THREE.Vector3(0, 1, 0);
      function hedgeRun(x0, z0, x1, z1) {
        const L = Math.hypot(x1 - x0, z1 - z0); if (L < 3) return;
        const ang = Math.atan2(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.round(L / 2.2));
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
          _q.setFromAxisAngle(up, ang + rr(-0.12, 0.12));
          _p.set(x + rr(-0.3, 0.3), 0, z + rr(-0.3, 0.3)); _scl.set(rr(0.85, 1.25), rr(0.8, 1.3), rr(0.9, 1.05));
          _m.compose(_p, _q, _scl); clumpMats.push(_m.clone());
        }
        if (!(CBZ.CONFIG && CBZ.CONFIG.BIOME_SOLID_TRUNKS === false)) {
          const T = 0.6;
          CBZ.colliders.push({ minX: Math.min(x0, x1) - T, maxX: Math.max(x0, x1) + T, minZ: Math.min(z0, z1) - T, maxZ: Math.max(z0, z1) + T, y0: 0, y1: 1.5, noCam: true });
          fenceCols++;
        }
      }
      for (const h of hedges) {
        if (!h.ok) continue;
        const L = Math.hypot(h.x1 - h.x0, h.z1 - h.z0), mx = (h.x0 + h.x1) / 2, mz = (h.z0 + h.z1) / 2;
        const ux = (h.x1 - h.x0) / L, uz = (h.z1 - h.z0) / L, g = 3.5;
        for (const [a, b] of [[[h.x0, h.z0], [mx - ux * g, mz - uz * g]], [[mx + ux * g, mz + uz * g], [h.x1, h.z1]]]) {
          const pieces = CBZ.roadGapRun ? CBZ.roadGapRun(a[0], a[1], b[0], b[1], { id: "farm:hedge", thick: 1.2, min: 1.2 }) : [{ x0: a[0], z0: a[1], x1: b[0], z1: b[1] }];
          for (const pc of pieces) hedgeRun(pc.x0, pc.z0, pc.x1, pc.z1);
        }
        for (let d = rr(20, 50); d < L - 10; d += rr(45, 110)) {
          if (Math.abs(d - L / 2) < 12) continue;
          const s = rr(0.8, 1.15);
          _q.setFromAxisAngle(up, rr(0, 6.28));
          _p.set(h.x0 + ux * d, 0, h.z0 + uz * d); _scl.set(s, s * rr(0.9, 1.1), s);
          _m.compose(_p, _q, _scl); treeMats.push(_m.clone());
          const R = 0.45 * s;
          if (!(CBZ.CONFIG && CBZ.CONFIG.BIOME_SOLID_TRUNKS === false)) CBZ.colliders.push({ minX: h.x0 + ux * d - R, maxX: h.x0 + ux * d + R, minZ: h.z0 + uz * d - R, maxZ: h.z0 + uz * d + R, noCam: true });
        }
      }
      buildInstanced(farmKit.hedge(), farmKit.material(0x4f6a34), clumpMats, true);
      buildInstanced(farmKit.hedgeTree(), farmKit.material(0xffffff), treeMats, true);
    }
    CBZ.farmFenceSolids = fenceCols;

    // Irrigation channels are painted into the unified surface above.

    // =====================================================================
    // 5) THE FARMSTEAD — enterable barn + farmhouse, silos, windmill/water
    //    tower, chicken coop, farm stand. Lives in the reserved homestead cell.
    // =====================================================================
    const hs = parcels.find((p) => p.homestead) || { px: MAXX - 120, pz: MAXZ - 120 };
    const HX = hs.px, HZ = hs.pz;
    const build = CBZ.cityMakeBuilding;
    const lots = (city.lots = city.lots || []);

    // -- BIG RED BARN (enterable: registered as a building lot) --
    // A real gambrel barn (city/outskirts_kit.js): sliding doors on a track,
    // a hayloft door under its hay hood, box stalls down a centre aisle, a
    // tack room, stacked hay, a machinery lean-to. It used to be the town's
    // glass/Tudor shop shell with a four-sided grey pyramid stuck through
    // it for a "roof" and a white bar on the wall for a door.
    let barnLot = null;
    {
      const bx = HX - 31, bz = HZ - 16, bw = 38, bd = 24;
      let b = null, rec = null;
      if (CBZ.outskirts && CBZ.outskirts.barn && CBZ.airfieldParts) {
        try { rec = CBZ.outskirts.barn({ root: root, x: bx - 4, y: 0, z: bz, ry: 0 }); }
        catch (e) { console.error("[farm barn]", e); rec = null; }
      }
      if (rec && CBZ.metroBuiltEvict) CBZ.metroBuiltEvict(bx - 4, bz, bw, bd);
      if (!rec && build) b = build(root, bx, bz, bw, bd, 1, 0xa33327, 0);
      if (rec || b) {
        const door = rec ? { x: rec.door.x, z: rec.door.z, nx: 0, nz: 1 } : { x: bx, z: bz - bd / 2 + 1.6, nx: 0, nz: 1 };
        barnLot = { cx: bx, cz: bz, w: bw, d: bd, kind: "barn", district: "farmland",
          // (as the snow cabin: the kit's barn carries where it stands and its size)
          building: Object.assign({}, b || { w: rec.w, d: rec.d, group: rec.group, ox: bx - 4, oz: bz, storeys: 1, FH: 3.2, wt: 0.3,
            floorTops: [0.14], localDoor: { x: door.x - (bx - 4), z: door.z - bz, nx: 0, nz: 1 } }, { name: "Red Barn", door }) };
        lots.push(barnLot);
      }
    }

    // -- SILOS (cylinders, solid colliders) --
    // A real grain silo has a caged ladder up its side to a railed landing
    // at the eave. That is what each one gets: world/ladderkit.js draws the
    // ladder off the same numbers systems/climb.js climbs, and the landing is
    // a platform with rails you cannot walk off. (It used to be a 0.4 m
    // "ramp" record rising 21 m — a vertical slope nobody could walk — plus a
    // "cap platform" INSIDE the silo's own collider and under its cone roof:
    // unreachable, and nothing to stand on if you had.)
    const siloH = 21, siloR = 3.7;
    const LK = CBZ.ladderKit;
    for (let i = 0; i < 4; i++) {
      const sx = HX - 4 + i * 9.5, sz = HZ - 34, sr = siloR;
      cyl(sx, siloH / 2, sz, sr, sr, siloH, M.silo, true);
      cyl(sx, siloH + 1.7, sz, 0.2, sr + 0.1, 3.4, M.siloCap, false);
      if (!LK) continue;
      // the ladder up the +z face, 0.25 m off the wall (clear of the silo's
      // AABB at sz + sr), and the landing beside its head on the +x side
      const lz = sz + sr + 0.25;
      LK.build(root, {
        x: sx, z: lz, nx: 0, nz: 1, y0: 0, y1: siloH, standoff: 0.25,
        top: { x: sx + 1.0, z: lz + 0.4 }, name: "silo", tag: "farm:silo", mode: "city",
      }, M.metal);
      LK.deck({
        minX: sx + 0.3, maxX: sx + 1.75, minZ: sz + sr + 0.05, maxZ: lz + 1.0, top: siloH,
        skip: ["minZ"], gaps: [{ x: sx + 0.3, z: lz + 0.42, w: 0.45 }],
        floor: true, root: root, mat: M.metal,
      });
    }
    if (CBZ.registerWorkAnchor) {
      CBZ.registerWorkAnchor({
        biome: "farmland", kind: "silo", role: "farmhand",
        x: HX + 10, z: HZ - 34, cap: 2, home: { x: HX + 27, z: HZ + 8 },
        spots: [
          { x: HX - 4, z: HZ - 34 }, { x: HX + 5.5, z: HZ - 34 },
          { x: HX + 15, z: HZ - 34 }, { x: HX + 24.5, z: HZ - 34 },
        ],
      });
    }

    // -- FARMHOUSE (enterable, where the farm family lives) --
    if (build) {
      const fx = HX + 29, fz = HZ + 11, fw = 22, fd = 17;
      // A farmhouse wears a house grammar with its own pitched roof (the
      // facade kit's Queen Anne: clapboard, a wrap porch, a crowned roof). It
      // used to take the town's default shell and a grey four-sided pyramid
      // that stood through the house's own roof.
      const fb = build(root, fx, fz, fw, fd, 2, 0xe7ddc9, 0, { stairs: true, dress: { style: "queenanne" } });
      const door = { x: fx, z: fz - fd / 2 + 1.6, nx: 0, nz: 1 };
      const farmLot = {
        cx: fx, cz: fz, w: fw, d: fd, kind: "house", district: "farmland",
        street: { footway: 0, yLot: 0.03, rural: true },
        building: {
          ...(fb || {}), name: "Farmhouse", door,
          home: { id: "farmland-farmhouse", name: "Farmhouse", floorY: 0, beds: 3, sqft: Math.round(fw * fd * 2 * 10.76), door },
        },
      };
      lots.push(farmLot);
      const homeLots = city.homeLots;
      if (homeLots) homeLots.push(farmLot);
      // A FARMHOUSE IS A HOUSE (city/house_plan.js: the hall and its stair,
      // the living room, the kitchen, the dining room and the study, the
      // bedrooms and the bathroom upstairs). Both storeys used to be dressed
      // as a hall of flats: five bare rooms a floor with a bed each, no
      // kitchen and no bathroom anywhere in the house.
      if (fb && CBZ.cityHouse && CBZ.cityHouse.furnish) {
        fb.name = "Farmhouse";
        try { CBZ.cityHouse.furnish(fb, farmLot); } catch (e) { console.warn("[farmhouse]", e); }
      }
    }

    // -- WATER TOWER / WINDMILL (tank on legs + spinning blades) --
    // A railed catwalk round the foot of the tank and a caged ladder up the
    // +z face to it (world/ladderkit.js + systems/climb.js). The old one was a
    // 0.4 m "ramp" rising 9.5 m with seven rungs 1.25 m apart, to a catwalk
    // that sat INSIDE the tank's own full-height collider — nobody ever stood
    // on it. The tank collider now starts at the catwalk, so the ground under
    // the tower is ground again, and the catwalk round it is real.
    const wtx = HX + 5, wtz = HZ + 38, catY = 9.5;
    for (const lx of [-3, 3]) for (const lz of [-3, 3]) {
      // VEH_COLLIDE_FIX: legs are solid steel — the tank above was already a
      // collider but a car could drive clean through its supports.
      const legSolid = !CBZ.CONFIG || CBZ.CONFIG.VEH_COLLIDE_FIX !== false;
      const leg = box(wtx + lx, 5, wtz + lz, 0.4, 10, 0.4, M.metal, legSolid);
      // splayed OUT at the foot, in under the tank at the head (the signs
      // were the other way round: the legs flared up and out past the tank)
      leg.rotation.z = lx * 0.04; leg.rotation.x = -lz * 0.04;
    }
    cyl(wtx, 11.5, wtz, 3, 3, 4, M.metal, false);
    cyl(wtx, 14.5, wtz, 0.1, 3, 2, M.metal, false);
    cols.push({ minX: wtx - 3, maxX: wtx + 3, minZ: wtz - 3, maxZ: wtz + 3, y0: catY, y1: 15.5 });
    if (LK) {
      LK.deck({
        minX: wtx - 3.9, maxX: wtx + 3.9, minZ: wtz - 3.9, maxZ: wtz + 3.9, top: catY,
        gaps: [{ x: wtx, z: wtz + 3.9, w: 0.42 }],
        floor: true, hole: { minX: wtx - 3, maxX: wtx + 3, minZ: wtz - 3, maxZ: wtz + 3 },
        root: root, mat: M.metal,
      });
      LK.build(root, {
        x: wtx, z: wtz + 3.95, nx: 0, nz: 1, y0: 0, y1: catY,
        name: "water tower", tag: "farm:watertower", mode: "city",
      }, M.metal);
    }
    // windmill blades (animated)
    const millHub = new THREE.Group();
    millHub.position.set(wtx, 15.5, wtz - 3.2);
    root.add(millHub);
    for (let i = 0; i < 6; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 0.5), M.woodLt);
      blade.position.y = 1.3;
      const holder = new THREE.Group();
      holder.rotation.z = (i / 6) * Math.PI * 2;
      holder.add(blade);
      millHub.add(holder);
    }

    // -- CHICKEN COOP (small box + run) --
    // NO-DECOY FIX: too small to fit cityMakeBuilding's real-room shell
    // proportionately (a 5x4 coop would be a comically tiny "building"), so
    // per the task's own sanctioned fallback this gets a simple WORK-ANCHOR +
    // a lightweight "collect eggs" interaction instead of a full interior —
    // proportionate to what a coop actually is.
    const coopX = HX + 30, coopZ = HZ - 24;
    // Timber chicken coop with pitched gable roof, nesting-box bump-out, and framed run
    box(coopX, 1.05, coopZ, 5.0, 2.1, 3.8, M.woodLt, true);
    box(coopX, 0.85, coopZ + 2.15, 3.4, 0.9, 0.65, M.wood, false);                // side nesting box
    box(coopX, 1.38, coopZ + 2.18, 3.6, 0.12, 0.85, M.houseRoof, false);          // nesting lid
    {
      // pitched gable roof (two sloped panels + ridge beam)
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 2.55), M.houseRoof);
      r1.position.set(coopX, 2.55, coopZ - 1.05); r1.rotation.x = -0.42; r1.castShadow = true; root.add(r1);
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 2.55), M.houseRoof);
      r2.position.set(coopX, 2.55, coopZ + 1.05); r2.rotation.x = 0.42; r2.castShadow = true; root.add(r2);
      box(coopX, 3.05, coopZ, 5.7, 0.16, 0.18, M.wood, false);
    }
    for (const px of [-2.45, 2.45]) for (const pz of [-1.85, 1.85]) box(coopX + px, 1.05, coopZ + pz, 0.16, 2.15, 0.16, M.wood, false);
    // LIVESTOCK HANDOFF (ANIMALS_ALL_CONTROLLABLE): the wildlife engine stocks
    // farmland with REAL chickens/cows/sheep — live records you can hunt, feed,
    // tame (and ride, for the big ones) — so the old static instanced
    // lookalikes stay OFF: no dumb prop animal ships next to a living twin.
    // The rng draws below are kept EITHER WAY so this file's seeded stream
    // stays byte-identical per seed (never add/remove draws). The statics
    // return only as a fallback when the live system/species are absent
    // (or the flag is off) — same pattern as biome_forest's fallback deer.
    const liveStock = !!(CBZ.WILDLIFE !== false && CBZ.cityWildlife && CBZ.WILDLIFE_SPECIES &&
      CBZ.WILDLIFE_SPECIES.cow && CBZ.WILDLIFE_SPECIES.chicken &&
      !(CBZ.CONFIG && CBZ.CONFIG.ANIMALS_ALL_CONTROLLABLE === false));
    // a handful of chickens (instanced) — fallback-only, see liveStock above
    const chickMats = [];
    for (let i = 0; i < 8; i++) {
      _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
      _p.set(coopX + rr(-3, 3), 0.3, coopZ + rr(-3, 3)); _scl.set(1, 1, 1);
      _m.compose(_p, _q, _scl); chickMats.push(_m.clone());
    }
    if (!liveStock) {
      buildInstanced(new THREE.BoxGeometry(0.4, 0.4, 0.6), M.chick, chickMats, false);
      CBZ.cityDecorAnimals = (CBZ.cityDecorAnimals || 0) + 8;   // audit: decorative animal count
    }
    if (CBZ.registerWorkAnchor) {
      CBZ.registerWorkAnchor({
        biome: "farmland", kind: "coop", role: "farmhand",
        x: coopX, z: coopZ, cap: 1, home: { x: HX + 29, z: HZ + 11 },
        spots: [{ x: coopX - 2, z: coopZ + 3 }, { x: coopX + 2, z: coopZ + 3 }],
      });
    }
    if (CBZ.interactions && CBZ.interactions.registerZone) {
      const coopSpot = { x: coopX, z: coopZ + 3.2, kind: "coop-eggs" };
      let nextEggT = 0;
      CBZ.interactions.registerZone({
        id: "farm-coop-eggs", thumb: true, near: 2.4, kind: "coop-eggs", radius: 3.0,
        find: function (px, pz) {
          const dx = coopSpot.x - px, dz = coopSpot.z - pz;
          return (dx * dx + dz * dz) < 3.0 * 3.0 ? coopSpot : null;
        },
        options: [{
          id: "coop-collect-eggs", slot: "e",
          label: "Collect",
          canShow: function () { return (CBZ.now || 0) >= nextEggT; },
          onSelect: function () {
            nextEggT = (CBZ.now || 0) + 180000;        // ~3 min — a real coop refills slowly
            if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(12);
            if (CBZ.sfx) CBZ.sfx("coin");
            if (CBZ.city && CBZ.city.note) CBZ.city.note("Collected a basket of eggs, sold for $12.", 2.0);
          },
        }],
      });
    }

    // -- ROADSIDE FARM STAND (next to the causeway) --
    // NO-DECOY FIX: had a "FRESH PRODUCE" sign but zero vendor wiring, unlike
    // every other shop in the game. Mirrors the exact owner+counter+vendorSpot
    // contract city/buildings.js stamps on every hand-placed shop lot (see the
    // barn/farmhouse above for the cityMakeBuilding half of that contract) and
    // pushes into city.shopLots the same way city/towngen.js exposes its town
    // shops to the arena (A.shopLots) — that's the ONE list peds.js's finishSpawn
    // walks to actually staff a counter with a vendor ped, and shops.js's
    // generic ped:vendor registry (interact.js) opens the buy menu off it. No
    // new vendor system invented — this is the existing one, reused.
    const standX = ROAD_X + 14, standZ = MAXZ - 16, standW = 6, standD = 4;
    // A real roadside stand (city/outskirts_kit.js) the farmer stands INSIDE,
    // behind the counter, with the produce tipped toward the road. It used
    // to be a solid cream box with three pastel slabs on it and the vendor
    // posted OUTSIDE on the customer's side of his own counter.
    let standRec = null;
    if (CBZ.outskirts && CBZ.outskirts.farmStand && CBZ.airfieldParts) {
      try { standRec = CBZ.outskirts.farmStand({ root: root, x: standX, y: 0, z: standZ, ry: Math.PI / 2, w: 4.4, d: 4.0 }); }
      catch (e) { console.error("[farm stand]", e); standRec = null; }
    }
    if (standRec && CBZ.metroBuiltEvict) CBZ.metroBuiltEvict(standX, standZ, standW, standD);
    if (standRec && CBZ.makeLabelSprite) {
      const sl = CBZ.makeLabelSprite("FARM STAND", { color: "#f4e7c2", board: "#7a2a22" });
      if (sl) { sl.position.set(standRec.sign.x - 0.03, standRec.sign.y, standRec.sign.z); sl.rotation.y = -Math.PI / 2; sl.scale.set(2.9, 0.48, 1); root.add(sl); }
    }
    if (!standRec) {
    box(standX, 0.55, standZ, standW, 1.1, standD, M.woodLt, true);                 // lower counter body + collider
    box(standX + standW / 2 - 0.12, 1.95, standZ, 0.24, 2.5, standD, M.woodLt, false);      // back wall
    }
    (function farmStandVendor() {
      // the road (ROAD_X=1180) sits WEST of the stand (standX=ROAD_X+14), so
      // the customer-facing counter/door is the -x face; door/vendorSpot both
      // sit just OUTSIDE the solid stand box (half-width standW/2=3) so the
      // vendor ped never spawns overlapping its own collider.
      const standDoor = standRec ? { x: standRec.front.x, z: standRec.front.z, nx: -1, nz: 0 } : { x: standX - standW / 2 - 1.2, z: standZ, nx: -1, nz: 0 };
      // behind the counter, facing the road (atan2 of the door normal)
      const vendorSpot = standRec ? { x: standRec.vendor.x, z: standRec.vendor.z, face: Math.atan2(-1, 0) } : { x: standX - standW / 2 - 0.9, z: standZ, face: Math.PI / 2 };
      const standLot = {
        cx: standX, cz: standZ, w: standW, d: standD, kind: "store", district: "farmland",
        building: {
          name: "Farm Stand", sign: 0xa33327, shop: { kind: "store", name: "Farm Stand", sign: 0xa33327 },
          door: standDoor, vendorSpot,
          owner: { type: "business", id: null, name: "Farmer Dale", buyable: true, _acct: { cash: 700 } },
        },
      };
      // lots IS city.lots (aliased above) — one push covers both. Then mirror
      // towngen.js's T1 exposure: also push into city.shopLots (== A.shopLots,
      // the arena), the ONE list peds.js's finishSpawn walks to actually spawn
      // a vendor ped at vendorSpot, and every generic vendor interaction reads.
      lots.push(standLot);
      (city.shopLots = city.shopLots || []).push(standLot);
    })();

    // =====================================================================
    // 6) HAY BALES + SCARECROWS (instanced / cheap)
    // =====================================================================
    const baleMats = [];
    if (CBZ.cityScatterInRegion) {
      const reg = { kind: "rect", minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ, pad: 0 };
      const pts = CBZ.cityScatterInRegion(reg, 26, rng, 20);
      for (const pt of pts) {
        if (inTown(pt.x, pt.z)) continue;   // T7 — no hay bales in the market streets
        _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);   // lay cylinder on side
        _p.set(pt.x, 0.7, pt.z); _scl.set(1, 1, 1);
        _m.compose(_p, _q, _scl); baleMats.push(_m.clone());
        // VEH_COLLIDE_FIX: a 1.4m round bale is a half-ton of packed hay — it
        // looked solid but was pure InstancedMesh decoration a car ghosted
        // through. AABB matches the side-lying cylinder's footprint.
        if (!CBZ.CONFIG || CBZ.CONFIG.VEH_COLLIDE_FIX !== false) {
          cols.push({ minX: pt.x - 0.85, maxX: pt.x + 0.85, minZ: pt.z - 0.85, maxZ: pt.z + 0.85 });
        }
      }
    }
    buildInstanced(farmKit.bale(), farmKit.material(hexOf(M.hay, 0xcda84a)), baleMats, true);

    // scarecrows: cross post + straw head, in a few cropped parcels
    let scareCount = 0;
    for (const p of parcels) {
      if (!p.crop || scareCount >= 5) continue;
      if (rng() < 0.55) {
        const sx = p.px + rr(-p.w / 4, p.w / 4), sz = p.pz + rr(-p.d / 4, p.d / 4);
        const sc = new THREE.Mesh(farmKit.scarecrow(hexOf(M.scareShirt, 0xb53d3d), hexOf(M.scareHead, 0xd9b46a)), farmKit.material(0xffffff));
        sc.position.set(sx, 0, sz); sc.rotation.y = (sx * 0.37 + sz * 0.11) % (Math.PI * 2);   // no rng draw: the stream stays order-stable
        sc.castShadow = true; sc.receiveShadow = true; sc.name = "farm-scarecrow";
        root.add(sc);
        scareCount++;
      }
    }

    // =====================================================================
    // 7) LIVESTOCK — instanced cows (in pasture) + sheep flock. Low-poly,
    //    each species ONE InstancedMesh (body) → reads at distance cheaply.
    // =====================================================================
    function placeHerd(material, count, cx, cz, spread, sx, sy, sz) {
      const mats = [];
      for (let i = 0; i < count; i++) {
        _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
        _p.set(cx + rr(-spread, spread), sy / 2 + 0.05, cz + rr(-spread, spread));
        _scl.set(1, 1, 1); _m.compose(_p, _q, _scl); mats.push(_m.clone());
      }
      // fallback-only (see liveStock): the LIVE wildlife herds own the pasture
      // when the engine is present — rng draws above always run regardless.
      if (!liveStock) {
        buildInstanced(new THREE.BoxGeometry(sx, sy, sz), material, mats, true);
        CBZ.cityDecorAnimals = (CBZ.cityDecorAnimals || 0) + count;
      }
      return mats;
    }
    // cows graze a pasture parcel (find one tagged pasture, else use a corner)
    const pastureParcel = parcels.find((p) => p.crop && p.crop.name === "pasture") ||
      { px: MINX + 120, pz: MINZ + 120 };
    placeHerd(M.cow, 12, pastureParcel.px, pastureParcel.pz, 26, 1.8, 1.1, 0.9);
    // sheep flock tighter, lighter
    const sheepField = parcels.find((p) => p.sheep) || { px: MINX + 130, pz: MAXZ - 140 };
    placeHerd(M.sheep, 16, sheepField.px, sheepField.pz, 16, 1.0, 0.8, 0.6);

    // =====================================================================
    // 8) THE FARM TRUCK: the real official 3MF Farm Truck (official_assets.js
    //    spawnOfficialFarmTruck), a first-class parked vehicle. (The two-box
    //    tractor and combine and the static-box fallback that stood here are
    //    gone; nothing called them.)
    // =====================================================================
    if (CBZ.spawnOfficialFarmTruck) {
      const tx = HX + 11, tz = HZ - 8, spawnTruck = function () { CBZ.spawnOfficialFarmTruck(root, tx, tz, Math.PI * 0.08); };
      if (CBZ.sliceAt) CBZ.sliceAt({ minX: tx - 6, maxX: tx + 6, minZ: tz - 6, maxZ: tz + 6 }, spawnTruck, { name: "farm truck" }); else spawnTruck();
    }

    // =====================================================================
    // 8b) HARVEST MARKET — the farm county's market town, grown from the
    //     reusable generator on the road spine (T7). Now that the keystone (T1)
    //     wired the arena, the grocer/feed-store/co-op-bank become REAL buyable,
    //     walk-in, staffed businesses serving the county. FALLBACK: if towngen /
    //     the recipe is absent this whole block no-ops and the fields above stand
    //     as the farm (the inTown skips were HAS_TOWN-gated → zero regression).
    // =====================================================================
    // THE CAUSEWAY REACHES THE TOWN (layout wave 2). It used to start at the
    // county's south shore (MAXZ), 16 m of grass short of Harvest Market's
    // south street: tools/layout-audit.mjs found the market a road island and
    // the whole causeway cut off from it. The deck now starts flush at the
    // edge of the town street it meets, and its record runs on to that
    // street's centreline (the HWY-4 dock doctrine), read off the grid
    // buildTown returns, never typed.
    let causewayDeckZ = ROAD_MINZ, causewayRecZ = ROAD_MINZ;
    if (HAS_TOWN) {
      if (CBZ.placement && CBZ.placement.seedFromColliders) { try { CBZ.placement.seedFromColliders(); } catch (e) {} }
      const town = CBZ.buildTown(root, Object.assign({}, CBZ.CITY_TEMPLATES.harvestmarket, {
        cx: TOWN_CX, cz: TOWN_CZ, region: TOWN, rng: rng,
        name: "Harvest Market", district: "farmland", integratedSkyline: true,
        // the causeway (below) comes up to the town's south street and the
        // farm spine track meets its north edge
        gates: [
          { x: ROAD_X, z: TOWN.maxZ, horiz: false, half: 12 },
          { x: SPINE_X, z: TOWN.minZ, horiz: false, half: 3.5 },
        ],
        keepClear: [{ minX: ROAD_X - 18, maxX: ROAD_X + 18, minZ: TOWN.maxZ - 2, maxZ: TOWN.maxZ + 48 }],
      }));
      // (a planned town: Main Street runs out of its south edge on the
      // causeway's line, and the causeway meets it end on)
      const endOn = town && CBZ.townStreetEndOn ? CBZ.townStreetEndOn(town, false, ROAD_X, 1) : null;
      if (endOn && ROAD_MINZ - endOn.c < 80 && ROAD_MINZ - endOn.c > -1) { causewayRecZ = endOn.c; causewayDeckZ = endOn.c; }
      else if (town && town.roads) {
        let best = null;
        for (const r of town.roads) {
          if (r.vertical || !isFinite(r.z) || r.z > ROAD_MINZ) continue;
          if (ROAD_X < r.x - r.len / 2 || ROAD_X > r.x + r.len / 2) continue;
          if (!best || r.z > best.z) best = r;
        }
        if (best && ROAD_MINZ - best.z < 80) { causewayRecZ = best.z; causewayDeckZ = best.z + (best.w || 12) / 2; }
      }
      // WORK-ANCHORS at the grocer + co-op bank so county NPCs commute to the
      // market (the same schedule/goal brain the mainland uses). Feature-detected.
      if (town && CBZ.registerWorkAnchor) {
        const findLot = function (kw) {
          return (town.lots || []).find(function (l) {
            return l.building && l.building.shop && l.building.name &&
              l.building.name.toUpperCase().indexOf(kw) >= 0;
          });
        };
        const grocer = findLot("GROCER") || (town.lots || []).find(function (l) { return l.building && l.building.shop; });
        const coop = findLot("CO-OP") || findLot("BANK");
        for (const a of [grocer, coop]) {
          if (!a || !a.building || !a.building.vendorSpot) continue;
          try {
            CBZ.registerWorkAnchor({
              biome: "farmland", kind: "shop", role: "shopkeeper",
              x: a.cx, z: a.cz, cap: 1,
              spots: [{ x: a.building.vendorSpot.x, z: a.building.vendorSpot.z }],
              home: { x: a.cx, z: a.cz },
            });
          } catch (e) {}
        }
      }
    }

    // =====================================================================
    // 9) THE CAUSEWAY — drivable country-road deck south to the desert.
    // =====================================================================
    if (CBZ.buildHighway) {
      // REAL wide dirt country-road highway over the water to the desert.
      // heightAt: grade-follow world/terrain.js relief (0 over this rect's
      // flat playable footprint — a free, safe hook for the backdrop rim).
      CBZ.buildHighway(root, {
        path: [{ x: ROAD_X, z: causewayDeckZ }, { x: ROAD_X, z: ROAD_MAXZ }],
        width: 24, lanesPerDir: 2, laneW: 3.6, theme: "dirt",
        guardrail: false, elevated: false, rng: rng,
        heightAt: CBZ.terrainHeight,
      });
      // soft soil shoulder so the deck reads as raised land over the sea
      plane(ROAD_X, (ROAD_MINZ + ROAD_MAXZ) / 2, 24 + 8, ROAD_MAXZ - ROAD_MINZ, M.soil, 0.025);
    } else {
      // ---- fallback: bespoke narrow deck (only if buildHighway absent) ----
      plane(ROAD_X, (ROAD_MINZ + ROAD_MAXZ) / 2, ROAD_HW * 2, ROAD_MAXZ - ROAD_MINZ, M.road, 0.04);
      // dashed centre line
      for (let z = ROAD_MINZ + 4; z < ROAD_MAXZ; z += 12) plane(ROAD_X, z, 0.4, 5, M.roadLine, 0.06);
      // soft soil shoulders so the deck reads as raised land over the sea
      plane(ROAD_X, (ROAD_MINZ + ROAD_MAXZ) / 2, ROAD_HW * 2 + 8, ROAD_MAXZ - ROAD_MINZ, M.soil, 0.025);
    }
    // Country roads are intentionally open: no guard posts or hidden edge
    // blocks.  Drivers, horses and wildlife can leave the road anywhere.

    // =====================================================================
    // 10) LIVE PEDS — a small cast: farmer + farmhands + a farm dog. Kept
    //     LOW count (owner rule) so the open valley stays cheap.
    // =====================================================================
    if (CBZ.cityMakePed && CBZ.cityPeds) {
      function farmHand(x, z, name, job) {
        const ped = CBZ.cityMakePed(x, z, rng, {
          name: name, kind: "civilian", job: job, wealth: 0.25,
          archetype: "resident", aggr: 0.2,
        });
        if (!ped) return null;
        ped.group.position.set(x, 0, z);
        root.add(ped.group);
        CBZ.cityPeds.push(ped);
        if (ped.target) ped.target.set(x, 0, z);
        return ped;
      }
      farmHand(HX + 10, HZ + 2, "Farmer Dale", "farmer");
      farmHand(HX - 16, HZ - 6, "Farmhand", "farmhand");
      farmHand(pastureParcel.px, pastureParcel.pz, "Rancher", "rancher");
    }
    // =====================================================================
    //  WORK-ANCHORS — publish where the farm's people actually WORK, reusing
    //  the geometry already built (field parcels, the barn, the pasture). The
    //  aigoals job/schedule brain routes farmers/ranchers to these and works
    //  them through the day. The farmhouse is everyone's home. (NO new geometry.)
    // =====================================================================
    if (CBZ.registerWorkAnchor) {
      const farmHome = { x: HX + 29, z: HZ + 11 };          // the farmhouse door area
      // each cropped parcel is a FIELD a farmer tends (3 task points inside it)
      for (const p of parcels) {
        if (!p.crop) continue;
        const hw = (p.w || cellW) / 2 - 6, hd = (p.d || cellD) / 2 - 6;
        CBZ.registerWorkAnchor({
          biome: "farmland", kind: "field", role: "farmer",
          x: p.px, z: p.pz, cap: 2, home: farmHome,
          spots: [
            { x: p.px - hw, z: p.pz - hd },
            { x: p.px + hw, z: p.pz + hd },
            { x: p.px, z: p.pz },
          ],
        });
      }
      // the barn is a RANCH a rancher works: barn door, the pasture, the hay/coop
      const bDoor = (barnLot && barnLot.building && barnLot.building.door) || { x: HX - 28, z: HZ - 26 };
      CBZ.registerWorkAnchor({
        biome: "farmland", kind: "ranch", role: "rancher",
        x: bDoor.x, z: bDoor.z, cap: 2, home: farmHome,
        spots: [
          { x: bDoor.x, z: bDoor.z },                       // barn door
          { x: pastureParcel.px, z: pastureParcel.pz },     // out with the herd
          { x: HX + 30, z: HZ - 24 },                       // the chicken coop / hay
        ],
      });
    }

    // Request a normal dogs.js actor at the homestead. The old two-box prop
    // slid around a circle with frozen legs and could not be hurt, fed or
    // tamed; this anchor is consumed after the shared dog system owns its root.
    (CBZ.cityDogSpawnRequests || (CBZ.cityDogSpawnRequests = [])).push({
      x: HX + 6, z: HZ + 8, name: "Farm Dog", homeRadius: 12,
    });

    // =====================================================================
  // 11) ANIMATION — windmill spin. The real farm dog animates in dogs.js.
    // =====================================================================
    if (CBZ.onUpdate) {
      let t = 0;
      CBZ.onUpdate(33.3, function (dt) {
        if (CBZ.game && CBZ.game.mode !== "city") return;
        t += dt || 0.016;
        millHub.rotation.z = t * 0.6;
      });
    }

    // =====================================================================
    // 12) REGISTER REGIONS (archipelago contract) — biome + causeway.
    // =====================================================================
    CBZ.registerCityRegion(city, { name: "Coyle Valley", subtitle: "Farm County", biome: "farmland", kind: "rect", minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ, pad: 8 });
    // causeway widened to the 24m highway deck (x-span ±12 about the centreline)
    CBZ.registerCityRegion(city, { name: "Coyle Road Link", subtitle: "Farm County", kind: "rect", road: true, minX: ROAD_X - 12, maxX: ROAD_X + 12, minZ: causewayDeckZ, maxZ: ROAD_MAXZ, pad: 1 });
    // give traffic a road down the causeway (runs along Z → vertical) and
    // register the internal farm tracks for approach/navigation continuity
    if (city.roads) {
      city.roads.push({ x: ROAD_X, z: (causewayRecZ + ROAD_REC_MAXZ) / 2, vertical: true, len: ROAD_REC_MAXZ - causewayRecZ, district: "highway", w: 24, lanesPerDir: 2, laneW: 3.6, rural: true, owner: "farmland" });
      const trkBase = { district: "farmland", rural: true, track: true, lane: true, noTraffic: true, owner: "farmland" };
      const spineZ0 = tracks[0].z0, spineZ1 = tracks[0].z1;
      city.roads.push(Object.assign({ x: SPINE_X, z: (spineZ0 + spineZ1) / 2, vertical: true, len: Math.abs(spineZ1 - spineZ0), w: TRACK, lanesPerDir: 1, laneW: 3.5 }, trkBase));
      const etX0 = SPINE_X, etX1 = fieldArea.maxX - 14;
      city.roads.push(Object.assign({ x: (etX0 + etX1) / 2, z: eastTracks[1], vertical: false, len: Math.abs(etX1 - etX0), w: TRACK, lanesPerDir: 1, laneW: 3.5 }, trkBase));
      city.roads.push(Object.assign({ x: DRIVE_X, z: (eastTracks[1] + SPUR_Z) / 2, vertical: true, len: Math.abs(SPUR_Z - eastTracks[1]), w: 5.0, lanesPerDir: 1, laneW: 2.5 }, trkBase));
      city.roads.push(Object.assign({ x: (DRIVE_X + HS_X + 35) / 2, z: SPUR_Z, vertical: false, len: Math.abs(HS_X + 35 - DRIVE_X), w: 4.0, lanesPerDir: 1, laneW: 2.0 }, trkBase));
    }
  }, 33);
})();
