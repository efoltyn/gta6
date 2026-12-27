/* ============================================================
   city/towngen.js — a REUSABLE per-biome TOWN generator.

   WHY THIS EXISTS (owner's why-first law):
   A biome that just SCATTERS a few landmarks reads as a theme-park
   diorama — props with no street between them. A real place has a
   SPINE (a main street), LOTS that line it (non-overlapping, each
   facing the road), a SQUARE where people gather, and a falloff from
   a dense civic core to sparse frontier edges. This file builds that
   skeleton ONCE, deterministically, from a recipe — so every biome
   (desert Old-West, future forest logging camp, snow ski village…)
   can grow a believable town from the same code by passing prefabs +
   a palette + a pattern, instead of hand-placing every box.

   THE CONTRACT — CBZ.buildTown(root, cfg) → townDescriptor | null
     cfg = {
       cx, cz,                 // town centre (world)
       cols, rows,             // block grid extent
       blockW, blockD,         // block size (m)
       roadW,                  // street width (m)
       pattern,                // 'grid' | 'mainstreet' | 'organic'
       zoning,                 // optional override of the concentric ring kinds
       prefabs,                // per-zone weighted asset/building recipes
       density,                // 0..1 build probability scalar (denser centre)
       palette,                // { ground, sidewalk, wood, accent, sign }
       rng,                    // REQUIRED seeded rng() — determinism
       name,                   // town name (square sign + region label)
       region,                 // optional {minX,maxX,minZ,maxZ} hard clamp
     }
   Returns { name, cx, cz, rect, lots, square, roads } or null if it
   can't build (missing THREE / no rng).

   FOUNDATION API (assets.js / placement.js) is OPTIONAL — every call
   is feature-detected. When CBZ.placement exists we RESERVE the lots
   and SCATTER street dressing through it (so it respects existing
   colliders + other towns); when it's absent we still build the whole
   town from our own non-overlapping lot math + cityMakeBuilding, so a
   biome that calls buildTown works either way.

   STREETS: the town's grid is laid by city/streetkit.js, the SAME kit as
   the downtown (kerbs, footways, corners, crosswalks, lane paint, lot pads
   painted by city/cityground.js); see section 1. Rural recipes
   (streetStyle "rural") get swept-dirt lanes instead.

   DRAW-CALL DISCIPLINE (owner rule #4): the ground/road decks are
   merged BufferGeometry; lamps / hitching-rails / parked dressing are
   InstancedMesh; buildings are the only individually-placed solids
   (they need colliders + enterable interiors). A town adds on the
   order of a few dozen draw calls, not thousands.
============================================================ */
(function () {
  "use strict";
  // the town trades whose ground floor gets the walk-in fit-out (the
  // everyday shops; the flagship trades and the civic halls are dressed
  // by their own files)
  const TOWN_FIT = { food: 1, bar: 1, gym: 1, hardware: 1, store: 1, electronics: 1, barber: 1, eyewear: 1, transit: 1, liquor: 1, casino: 1, security: 1, carlot: 1 };
  // the trades whose town shop is the downtown flagship's room (CBZ.shopRoomPlan),
  // and the security trade's front office: a firm that sells its kit or an
  // authority's office (city/shopplans.js)
  const PLANNED_TRADES = { guns: 1, pawn: 1, clothing: 1, jewelry: 1, security: 1 };
  function secVariant(name) { return /security/i.test(String(name || "")) ? "firm" : "office"; }
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const cmat = CBZ.cmat || CBZ.mat;
  const BGU = THREE.BufferGeometryUtils;

  // ---- small helpers -------------------------------------------------------
  function lerp(a, b, t) { return a + (b - a) * t; }
  // merge many transformed geometries → ONE mesh (fallback: per-geo meshes,
  // still one shared material so it batch-folds).
  function mergeAdd(root, geoms, material, opts) {
    opts = opts || {};
    if (!geoms.length) return null;
    if (BGU && BGU.mergeBufferGeometries) {
      const merged = BGU.mergeBufferGeometries(geoms);
      const m = new THREE.Mesh(merged, material);
      m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false;
      m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m);
      return m;
    }
    for (const gm of geoms) {
      const m = new THREE.Mesh(gm, material);
      m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false;
      m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m);
    }
    return null;
  }
  /* THE TOWN FLOOR IS FOUR SHEETS A CENTIMETRE APART: ground pad 0.03,
     sidewalk 0.04 (running 1 m under every street), road 0.05, square 0.06.
     A centimetre is below the depth buffer's resolution past ~50 m, so the
     dark street shimmered through the sidewalk band in stair-steps. Each
     sheet above the pad is pulled FORWARD one more step (the pad stays put:
     it is the one sitting on terrain), so an upper sheet always wins its
     overlap. A private clone, never the shared cmat: that material is used
     by walls and props of the same colour. Paint (PY 0.075) sits one step
     beyond the road. core/batch.js never merges a polygonOffset material. */
  // (a village's worn earth is skins on the land one walks on: at 4, 5 and 6 cm everybody stood in it. layerMat orders them in depth)
  const SHEET = [0.006, 0.010, 0.014];
  const _layerMats = new Map();
  function layerMat(hex, step) {
    const k = hex + "|" + step;
    let m = _layerMats.get(k);
    if (!m) {
      m = cmat(hex).clone();
      m.polygonOffset = true; m.polygonOffsetFactor = -step; m.polygonOffsetUnits = -2 * step;
      _layerMats.set(k, m);
    }
    return m;
  }
  function planeGeo(x, z, w, d, y, rotY) {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y == null ? 0.02 : y, z);
    return g;
  }
  function solid(x, z, w, d, y1) {
    if (!CBZ.colliders) return;
    CBZ.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y0: 0, y1: y1 == null ? 30 : y1 });
  }
  /* A VILLAGE'S GROUND IS WORN INTO THE LAND (ruralGround, in buildTown).
     Two flat shapes, both with edges that wander so nothing reads as a
     ruled plate: a BLOB (a rounded patch, a superellipse whose radius is
     nudged per vertex by a position hash) for a yard or a square, and a
     TRACK (a ribbon down a lane, its half width nudged every few metres and
     eased in at its ends). Position + normal + uv, like PlaneGeometry, so
     either merges with anything else the town lays. Pure geometry. */
  function h01(x, z, s) { return CBZ.hash01 ? CBZ.hash01(x, z, s) : 0.5; }
  function mixHex(a, b, t) {
    const m = function (sh) { const p = (a >> sh) & 255, q = (b >> sh) & 255; return Math.round(p + (q - p) * t) << sh; };
    return m(16) | m(8) | m(0);
  }
  function flatGeo(pos, idx) {
    const n = pos.length / 3, nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { nor[i * 3 + 1] = 1; uv[i * 2] = pos[i * 3] * 0.1; uv[i * 2 + 1] = pos[i * 3 + 2] * 0.1; }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
  function blobGeo(cx, cz, rx, rz, y, salt, n) {
    n = n || 16;
    const pos = [cx, y, cz], idx = [], P = 3.2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const r = Math.pow(Math.pow(Math.abs(c), P) + Math.pow(Math.abs(s), P), -1 / P) * (0.84 + 0.16 * h01(cx + i * 7.3, cz - i * 3.1, salt));
      pos.push(cx + rx * r * c, y, cz + rz * r * s);
      idx.push(0, 1 + ((i + 1) % n), 1 + i);
    }
    return flatGeo(pos, idx);
  }
  function trackGeo(seg, half, y, salt, step) {
    const L = seg.len, n = Math.max(2, Math.round(L / step)), pos = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const t = -L / 2 + (L * i) / n;
      const ax = seg.vertical ? seg.x : seg.x + t, az = seg.vertical ? seg.z + t : seg.z;
      const ease = Math.min(1, 0.55 + 0.45 * Math.min(i, n - i) / 2);
      for (const sg of [-1, 1]) {
        const hw = half * ease * (0.86 + 0.14 * h01(ax + sg * 11, az - sg * 5, salt));
        pos.push(seg.vertical ? ax + sg * hw : ax, y, seg.vertical ? az : az + sg * hw);
      }
      if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    // wind every quad up (+y) whichever way the lane runs
    if (seg.vertical) for (let i = 0; i < idx.length; i += 3) { const k = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = k; }
    return flatGeo(pos, idx);
  }
  /* A TRACK THAT WINDS: the same worn ribbon along a polyline [[x, z]...]
     (a village's tracks, city/townplan.js villagePlan), its half width
     nudged every point and eased in at its ends. */
  function polyTrackGeo(pts, half, y, salt) {
    const n = pts.length, pos = [], idx = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const ease = Math.min(1, 0.6 + 0.4 * Math.min(i, n - 1 - i) / 2);
      for (const sg of [-1, 1]) {
        const hw = half * ease * (0.86 + 0.14 * h01(pts[i][0] + sg * 11, pts[i][1] - sg * 5, salt));
        pos.push(pts[i][0] - tz * sg * hw, y, pts[i][1] + tx * sg * hw);
      }
    }
    for (let i = 0; i + 1 < n; i++) {
      const k = i * 2;
      for (const t of [[k, k + 1, k + 2], [k + 1, k + 3, k + 2]]) {
        const ax = pos[t[0] * 3], az = pos[t[0] * 3 + 2];
        const ux = pos[t[1] * 3] - ax, uz = pos[t[1] * 3 + 2] - az, vx = pos[t[2] * 3] - ax, vz = pos[t[2] * 3 + 2] - az;
        if (uz * vx - ux * vz >= 0) idx.push(t[0], t[1], t[2]); else idx.push(t[0], t[2], t[1]);   // facing up
      }
    }
    return flatGeo(pos, idx);
  }
  /* THE TOWN WELL — the square's landmark when the recipe names no flagpole.
     A draw well as a mason and a carpenter build one: a coursed stone drum
     2.3 m across and 0.85 m high (sitting height, so nobody falls in), a
     dressed coping ring oversailing it, the dark shaft inside the coping;
     two squared oak posts standing on the coping carry a windlass drum with
     an iron crank, a rope down to a hooped bucket, and a little gabled
     shingle roof on purlins. It was a 1.1 m stone cylinder with two 0.12 m
     poles and a plank across them. One merged mesh per material. */
  /* the parts, at scale s (1 = the 2.4 m town well; a village well is ~0.85),
     building-local with the drum's foot at the origin: [{geo, color}] */
  function wellParts(s, stone, wood) {
    s = s || 1;
    const out = [];
    const shade = function (hex, f) {
      return (Math.min(255, (((hex >> 16) & 255) * f) | 0) << 16) | (Math.min(255, (((hex >> 8) & 255) * f) | 0) << 8) | Math.min(255, ((hex & 255) * f) | 0);
    };
    const STN = stone, STD = shade(stone, 0.8), STL = shade(stone, 1.12), WD = wood, WDD = shade(wood, 0.72), RF = 0x4e4136, IR = 0x2c2a28;
    const C = function (rt, rb, h, seg, px, py, pz, col, rx, rz, open) {
      const g = new THREE.CylinderGeometry(rt * s, rb * s, h * s, seg, 1, !!open);
      if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz);
      g.translate(px * s, py * s, pz * s); out.push({ geo: g, color: col });
    };
    const B = function (w, h, d, px, py, pz, col, rx) {
      const g = new THREE.BoxGeometry(w * s, h * s, d * s);
      if (rx) g.rotateX(rx);
      g.translate(px * s, py * s, pz * s); out.push({ geo: g, color: col });
    };
    const R = 1.12, DH = 0.85;
    // the drum, a plinth course a shade darker, and two bed joints
    C(R, R + 0.04, DH, 20, 0, DH / 2, 0, STN);
    C(R + 0.07, R + 0.09, 0.16, 20, 0, 0.08, 0, STD);
    for (const jy of [0.32, 0.58]) C(R + 0.012, R + 0.012, 0.025, 20, 0, jy, 0, STD, 0, 0, true);
    // the coping ring and the shaft inside it (a dark disc a hair above, so it
    // reads as the hole going down)
    C(R + 0.1, R + 0.1, 0.13, 20, 0, DH + 0.065, 0, STL);
    C(R - 0.22, R - 0.22, 0.012, 18, 0, DH + 0.137, 0, 0x14171a);
    // the frame: two posts, a brace each way at the foot, the windlass
    const PX = R - 0.06, PH = 2.15, P = 0.15;
    for (const sg of [-1, 1]) {
      B(P, PH, P, sg * PX, DH + 0.13 + PH / 2, 0, WD);
      B(0.08, 0.6, 0.08, sg * (PX - 0.18), DH + 0.4, 0.16, WDD, -0.5);
      B(0.08, 0.6, 0.08, sg * (PX - 0.18), DH + 0.4, -0.16, WDD, 0.5);
    }
    const wy = DH + 1.25;
    C(0.11, 0.11, 2 * PX - P, 12, 0, wy, 0, WDD, 0, Math.PI / 2);
    for (const sg of [-1, 1]) C(0.03, 0.03, P + 0.1, 8, sg * PX, wy, 0, IR, 0, Math.PI / 2);   // the axle through each post
    // the crank: an arm off the +x end and its handle
    B(0.05, 0.42, 0.05, PX + 0.14, wy - 0.18, 0, IR);
    C(0.025, 0.025, 0.22, 6, PX + 0.14, wy - 0.38, 0.1, IR, Math.PI / 2);
    // the rope, the bucket hanging at the coping, its iron hoops
    C(0.016, 0.016, wy - (DH + 0.62), 5, 0.12, (wy + DH + 0.62) / 2, 0, WDD);
    C(0.16, 0.13, 0.28, 12, 0.12, DH + 0.48, 0, WD);
    for (const hy of [0.39, 0.57]) C(0.165, 0.165, 0.025, 12, 0.12, DH + hy, 0, IR, 0, 0, true);
    // the roof: a ridge beam on the post heads, a purlin under each of the two
    // shingle slopes at 35 degrees, and a ridge cap
    const ry = DH + 0.13 + PH, slope = 0.62, half = 1.0, SL = half / Math.cos(slope);
    B(2 * PX + 0.5, 0.12, 0.12, 0, ry + 0.06, 0, WD);
    for (const sg of [-1, 1]) {
      B(2 * PX + 0.5, 0.08, 0.08, 0, ry + 0.1 + Math.tan(slope) * (half - 0.6) - 0.07, sg * 0.6, WDD);
      B(2 * PX + 0.7, 0.07, SL, 0, ry + 0.1 + Math.tan(slope) * half / 2 - 0.02, sg * half / 2, RF, sg * slope);
    }
    B(2 * PX + 0.74, 0.08, 0.16, 0, ry + 0.1 + Math.tan(slope) * half + 0.02, 0, WDD);
    return out;
  }
  CBZ.wellParts = wellParts;        // city/villagekit.js's village well is this one, smaller
  function townWell(root, x, y, z, stone, wood) {
    const by = new Map();
    for (const p of wellParts(1, stone, wood)) {
      p.geo.translate(x, y, z);
      let a = by.get(p.color); if (!a) { a = []; by.set(p.color, a); } a.push(p.geo);
    }
    by.forEach(function (geos, col) { mergeAdd(root, geos, cmat(col), { cast: col !== 0x14171a }); });
  }
  CBZ.townWell = townWell;          // (the lab's asset kit shoots it alone)
  /* A HARBOUR TOWN'S SQUARE HAS A SHIP'S ANCHOR ON IT, the old kind: a timber
     stock across the top, an iron shank, two curved arms with their flukes,
     the ring, set upright in two courses of stone with a few links of its
     chain left lying round the foot. */
  function townAnchor(root, x, y, z, stone, wood) {
    const by = new Map(), IRON = 0x23282b, put = function (g, col) { g.translate(x, y, z); let a = by.get(col); if (!a) by.set(col, a = []); a.push(g); };
    const B = function (w, h, d, px, py, pz, col, rx, rz) { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.translate(px, py, pz); put(g, col); };
    const low = (((stone >> 16 & 255) * 0.8) << 16) | (((stone >> 8 & 255) * 0.8) << 8) | ((stone & 255) * 0.8);
    B(2.3, 0.34, 2.3, 0, 0.17, 0, low); B(1.6, 0.36, 1.6, 0, 0.52, 0, stone);
    B(0.2, 2.5, 0.2, 0, 1.95, 0, IRON);                                              // the shank, into the stone
    { const g = new THREE.TorusGeometry(0.98, 0.1, 6, 16, 2.0); g.rotateZ(-Math.PI / 2 - 1.0); g.translate(0, 1.82, 0); put(g, IRON); }      // the arms, in one curve
    for (const s of [-1, 1]) { B(0.5, 0.07, 0.5, s * 0.8, 1.32, 0, IRON, 0, s * 0.95); B(0.12, 0.34, 0.12, s * 0.93, 1.5, 0, IRON, 0, s * -0.5); }         // a fluke and its bill
    B(0.28, 0.26, 2.3, 0, 3.0, 0, wood); for (const s of [-0.75, -0.35, 0.35, 0.75]) B(0.32, 0.3, 0.06, 0, 3.0, s, IRON);      // the stock, square to the arms, and its bands
    { const g = new THREE.TorusGeometry(0.2, 0.035, 6, 14); g.translate(0, 3.38, 0); put(g, IRON); }
    for (let i = 0; i < 9; i++) { const a = 0.5 + i * 0.3, g = new THREE.TorusGeometry(0.13, 0.035, 5, 10); if (i & 1) g.rotateX(1.1); else g.rotateX(Math.PI / 2); g.rotateY(-a); g.translate(Math.cos(a) * 0.62, 0.74, Math.sin(a) * 0.62); put(g, IRON); }
    by.forEach(function (geos, col) { mergeAdd(root, geos, cmat(col), { cast: true }); });
  }
  CBZ.townAnchor = townAnchor;
  /* A ROYAL TOWN'S SQUARE HAS A FOUNTAIN: a star of two squares in stone, an
     eight-sided basin banded in blue tile with a gilt line, a bowl on a pillar
     in it and the water standing up out of the bowl and falling back. */
  function townFountain(root, x, y, z, stone) {
    const by = new Map(), TILE = 0x14566b, GILT = 0xb88a2a, WATER = 0x4f9fb0, SPRAY = 0xcfe6ea, put = function (g, col) { g.translate(x, y, z); let a = by.get(col); if (!a) by.set(col, a = []); a.push(g); };
    const cyl = function (r0, r1, h, n, py, col, turn) { const g = new THREE.CylinderGeometry(r1, r0, h, n); if (turn) g.rotateY(turn); g.translate(0, py + h / 2, 0); put(g, col); };
    for (const t of [0, Math.PI / 4]) { const g = new THREE.BoxGeometry(4.3, t ? 0.13 : 0.12, 4.3); g.rotateY(t); g.translate(0, 0.06, 0); put(g, stone); }
    cyl(1.96, 1.96, 0.48, 8, 0.12, TILE, Math.PI / 8); cyl(1.99, 1.99, 0.06, 8, 0.32, GILT, Math.PI / 8); cyl(1.62, 1.62, 0.02, 8, 0.625, WATER, Math.PI / 8);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, g = new THREE.BoxGeometry(0.34, 0.14, 1.58); g.translate(1.86 * Math.cos(Math.PI / 8) + 0.02, 0.66, 0); g.rotateY(a); put(g, stone); }
    cyl(0.3, 0.22, 0.86, 8, 0.58, stone); cyl(0.2, 0.82, 0.26, 12, 1.4, TILE); cyl(0.85, 0.85, 0.05, 12, 1.64, GILT); cyl(0.74, 0.74, 0.02, 12, 1.68, WATER);
    cyl(0.07, 0.03, 0.75, 6, 1.68, SPRAY);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + 0.39; for (const q of [[0.3, 0.16, 2.3, 0.9], [0.32, 0.42, 2.2, -0.7], [0.62, 0.66, 1.82, -0.5], [0.9, 0.95, 1.12, -0.16]]) { const g = new THREE.BoxGeometry(0.035, q[0], 0.035); g.rotateZ(-q[3]); g.translate(q[1], q[2], 0); g.rotateY(-a); put(g, SPRAY); } }
    by.forEach(function (geos, col) { mergeAdd(root, geos, cmat(col), { cast: col !== WATER && col !== SPRAY }); });
  }
  CBZ.townFountain = townFountain;
  // a guarded step of the plan failed: say so, and keep it where a check can read it
  function twarn(tag, e) {
    (CBZ._townWarn = CBZ._townWarn || []).push(tag + ": " + ((e && e.stack) || e));
    if (window.console) console.warn("[town]", tag, e);
  }
  // weighted pick from [{key, w}] using rng
  function wpick(list, rng) {
    if (!list || !list.length) return null;
    let t = 0; for (const e of list) t += (e.w || 1);
    let x = rng() * t;
    for (const e of list) { x -= (e.w || 1); if (x <= 0) return e; }
    return list[list.length - 1];
  }
  // doorSide string from a unit direction toward the nearest road
  function sideFromNormal(nx, nz) {
    if (Math.abs(nx) > Math.abs(nz)) return nx > 0 ? "east" : "west";
    return nz > 0 ? "south" : "north";
  }
  // SETTLEMENTS_V2 FINDING: cityMakeBuilding's doorInfo() takes a NUMERIC side
  // (0=-z,1=+z,2=-x,3=+x — buildings.js:3075) but towngen always passed the
  // STRING ("north"/"south"/...), which matches none of 0/1/2 and falls through
  // to the +x branch — so every town building's REAL door gap sat on the +x
  // face while the sign/vendor/door-record used the computed side. Map it.
  const SIDE_IDX = { north: 0, south: 1, west: 2, east: 3 };

  // =========================================================================
  //  THE GENERATOR
  // =========================================================================
  // the buildings a town would raise, without raising anything (see PLAN ONLY)
  CBZ.planTown = function (cfg) {
    if (!cfg || typeof cfg.rng !== "function") return [];
    try { return CBZ.buildTown(null, Object.assign({}, cfg, { planOnly: true })) || []; }
    catch (e) { console.error("[planTown] " + (cfg.name || ""), e); return []; }
  };
  CBZ.buildTown = function (root, cfg) {
    if (!cfg || typeof cfg.rng !== "function" || (!root && !cfg.planOnly)) return null;
    const rng = cfg.rng;
    /* PLAN ONLY (CBZ.planTown): the same street plan, lots, picks and
       storeys, drawn from the same rng in the same order, and NOTHING built
       or registered: no ground, no street, no reservation, no arena record,
       no shell job. It returns the buildings the town would raise, so a
       town whose builder has not run (a streamed boot skips every town the
       player cannot see) still has its far copy on the horizon (city/metro.js
       BUILT). One code path: the plan IS the town's own. */
    const PLAN = !!cfg.planOnly;
    const planned = PLAN ? [] : null;
    // KEYSTONE (T1): the lots/roads/shopLots a town builds must reach the SAME
    // arena arrays the mainland writes to (world.js:511 — lots/roads live on the
    // built `city` object, which mode.js stores as CBZ.city.arena). The old code
    // wrote to CBZ.city.lots / .roads (CBZ.city is the *mode* shell — those keys
    // are undefined there), so Dry Gulch's shops never reached Zillow/shops/jobs/
    // vendor staffing. `A` is the real arena; every later push targets A. The
    // `if (A)` guard keeps a headless / no-arena call building geometry + returning
    // the descriptor (zero regression for the desert fallback path).
    // SETTLEMENTS_V2 KEYSTONE FIX: mode.js only assigns CBZ.city.arena AFTER
    // buildCity() RETURNS (mode.js:213), but every town builds DURING buildCity
    // (world.js:865 cityWorldGeo) — so the old chain below resolved to null for
    // every town ever built and ALL town lots/shops/roads were silently dropped
    // (towns were economically dead: no vendors, no Zillow, no map POIs, no
    // traffic on their streets). settlements.js wraps cityWorldGeo and stashes
    // the LIVE under-construction city object here; cfg.arena is a per-call
    // override for direct callers.
    const A = PLAN ? null : cfg.arena || CBZ._settlementArena
      || (CBZ.city && CBZ.city.arena) || (CBZ.cityState && CBZ.cityState.arena) || null;
    const V2 = !CBZ.CONFIG || CBZ.CONFIG.SETTLEMENTS_V2 !== false;
    const cx = cfg.cx, cz = cfg.cz;
    // SETTLEMENT COMPOSITION (V2). A per-SITE rng (CBZ.lcgFromHash folds
    // WORLD_SEED + position — NEVER the shared cfg.rng determinism depends on)
    // composes a flavored ANCHOR PLAN: guaranteed purposeful shops (food +
    // general store, then rolled bar/bank/clinic/gunsmith/pawn/clothing/casino)
    // on the most-central lots. Pure — it does not draw a single cfg.rng value,
    // so the 2-draws-per-lot fill cadence below is untouched and the world stays
    // byte-identical per seed. The caller's authored prefabs/palette WIN; comp
    // only fills gaps (so Dry Gulch still reads Old-West) and supplies the
    // anchors' flavored names + sign tints. anchorPlan (built once lots[] exist)
    // is consulted by the fill loop to FORCE those lots to build the plan.
    let comp = null, siteRng = null, anchorPlan = null;
    if (V2 && CBZ.settlementsCompose && CBZ.lcgFromHash) {
      try {
        siteRng = CBZ.lcgFromHash(cx, cz, "settlement");
        comp = CBZ.settlementsCompose(cfg, siteRng);
        if (comp) {
          if (!cfg.prefabs && comp.prefabs) cfg = Object.assign({}, cfg, { prefabs: comp.prefabs });
          if (!cfg.palette && comp.palette) cfg = Object.assign({}, cfg, { palette: comp.palette });
        }
      } catch (e) { comp = null; }
    }
    const cols = Math.max(1, (cfg.cols || 3) | 0);
    const rows = Math.max(1, (cfg.rows || 3) | 0);
    const BW = cfg.blockW || 36, BD = cfg.blockD || 36;
    const ROAD = cfg.roadW || 12;
    const pattern = cfg.pattern || "grid";
    const density = cfg.density != null ? cfg.density : 0.7;
    const pal = cfg.palette || {};
    const GROUND = pal.ground != null ? pal.ground : 0xcdb98a;
    const SIDEWALK = pal.sidewalk != null ? pal.sidewalk : 0xb8a884;
    const WOOD = pal.wood != null ? pal.wood : 0x9c7b4e;
    const ACCENT = pal.accent != null ? pal.accent : 0x7a5a36;
    const region = cfg.region || null;

    /* =====================================================================
       1) THE STREET PLAN — centrelines and widths from the town's OWN road
          spec, then ONE street surface laid by city/streetkit.js, the same
          kit the downtown grid is built with.

       WHY (owner, from a respawn in a small town: "our road system and city
       building code don't generalize"): towns used to be four flat sheets a
       centimetre apart — a ground pad the colour of the recipe (Veridia's
       and Neon Reef's are asphalt grey/purple, so every empty lot read as a
       void of road), road planes, sidewalk slabs 1 m wider than each block,
       and decal paint — while the mainland stood on a real cross-section.
       city/props.js then dropped the mainland's raised kerb returns onto the
       town's flat corners and approach.js laid a grey "dropped kerb" slab on
       the carriageway at every door, which is the loose floating kerb pieces
       the owner saw. Two more faults were in the plan itself:
         · "mainstreet" laid its wide spine at cz whatever the row count, so
           on any odd-row town (Kesh, Mbeya) it ran THROUGH the middle blocks'
           lots, with block sidewalks and crosswalks painted across it and no
           cross-streets between the back lanes and the spine;
         · "organic" jittered the streets but framed the blocks and lots from
           the UN-jittered lines, so kerbs and frontages missed each other by
           up to 2.6 m.
       Now the plan is solved once: every street is a real centreline with its
       own width (the spine is one of the grid lines, 1.6x wide), blocks keep
       their authored size between road EDGES, and lots are cut from the
       blocks the kit actually drew. The kit gives every block a continuous
       granite kerb and footway with rounded corners, ramps and crosswalks at
       the real interior junctions, lane paint only on carriageway, and a lot
       pad that city/cityground.js paints lawn / slab / pavers per parcel.
       Rural settlements (villagekit's dirt villages) keep swept-dirt lanes:
       no kerb, no paint — a hut village has neither.
       ===================================================================== */
    const FOOTWAY = 2.4;                               // kerb face to lot line
    /* A PLAN SOMEBODY DREW (cfg.layout: src/frontier/towns.js): lanes that bend,
       lots cut along them, each with the building that stands on it (lt.pick).
       It is laid like a village's plan, on the land, with no kerbed grid; its
       houses and shops are a town's. */
    const LAY = cfg.layout || null;
    const RURAL = !!LAY || cfg.streetStyle === "rural" || !(CBZ.streetKit && CBZ.streetKit.build);
    /* A SMALL TOWN IS PLANNED AS ONE (city/townplan.js, the layout sweep):
       a Main Street the road into town becomes, narrow streets behind it,
       shops in a row, houses in rows, and an edge of houses, lanes, a church
       and fields. It was a table of blocks on a rectangle of asphalt: every
       street the same 12 m road, one more round the outside, the middle
       block a green, each other block halved by a coin toss and half its
       lots left empty. A capital laid out round its buildings of state and
       a city of towers keep the grid. */
    const TP = CBZ.townPlan || null;
    const STREET = !!(TP && V2 && TP.qualifies(cfg, { civic: Array.isArray(cfg.civicCentre) && cfg.civicCentre.length > 0, rural: RURAL }));
    // a hut village is planned too: lanes only where people go (section 1b)
    const VILLAGE = !!(TP && V2 && RURAL && cfg.streetStyle === "rural" && cfg.plan !== "grid" && cols >= 2 && rows >= 2);
    let xW = [], zW = [], xLines, zLines, spineJ = -1, SP = null;
    // centrelines on the authored pitch (block + street), so the town keeps
    // the footprint every placer reserved for it (biome TOWN rects, minicity
    // links docking on the perimeter street)
    function lay(n, B, c) {
      const p = [];
      for (let k = 0; k <= n; k++) p.push(c - (n * (B + ROAD)) / 2 + k * (B + ROAD));
      return p;
    }
    const authoredRect = function () {
      const xa = lay(cols, BW, cx), za = lay(rows, BD, cz);
      return { minX: xa[0] - ROAD / 2, maxX: xa[cols] + ROAD / 2, minZ: za[0] - ROAD / 2, maxZ: za[rows] + ROAD / 2 };
    };
    if (STREET) {
      SP = TP.streets({ cols: cols, rows: rows, BW: BW, BD: BD, ROAD: ROAD, cx: cx, cz: cz, pattern: pattern, gates: TP.gates(cfg, authoredRect()) });
      xLines = SP.xLines; zLines = SP.zLines; xW = SP.xW; zW = SP.zW;
    } else {
      for (let k = 0; k <= cols; k++) xW.push(ROAD);
      for (let k = 0; k <= rows; k++) zW.push(ROAD);
      // the main street is a GRID LINE (the middle one), never a strip laid
      // through the middle of a row of blocks; the wide spine takes its extra
      // width out of the two rows of blocks it runs between
      spineJ = pattern === "mainstreet" ? ((rows / 2) | 0) : -1;
      if (spineJ >= 0) zW[spineJ] = Math.round(ROAD * 1.6 * 10) / 10;
      xLines = lay(cols, BW, cx); zLines = lay(rows, BD, cz);
      if (pattern === "organic") {
        // unplanned streets: each line wanders a little (same draws, same order
        // as ever: every vertical, then every horizontal), and EVERYTHING below
        // — kerbs, blocks, lots, doors — is framed from the wandered lines
        for (let k = 0; k <= cols; k++) xLines[k] += (rng() - 0.5) * ROAD * 0.4;
        for (let k = 0; k <= rows; k++) zLines[k] += (rng() - 0.5) * ROAD * 0.4;
      }
    }
    // a village's plan: tracks from where the road arrives, its meeting
    // ground, its compounds (city/townplan.js villagePlan)
    const VP = LAY ? LAY : VILLAGE ? TP.villagePlan({ R: authoredRect(), gates: TP.gates(cfg, authoredRect()), salt: 0x7a1 }) : null;
    const isMainLine = function (vertical, k) { return SP ? SP.isMain(vertical, k) : (!vertical && k === spineJ); };
    // (a planned town lays its own lines: not cols + 1 of them)
    const NXL = xLines.length - 1, NZL = zLines.length - 1;
    const minX = LAY ? LAY.rect.minX : xLines[0] - xW[0] / 2, maxX = LAY ? LAY.rect.maxX : xLines[NXL] + xW[NXL] / 2;
    const minZ = LAY ? LAY.rect.minZ : zLines[0] - zW[0] / 2, maxZ = LAY ? LAY.rect.maxZ : zLines[NZL] + zW[NZL] / 2;
    const rect = { minX, maxX, minZ, maxZ };
    const townRoads = [];   // {x,z,vertical,len,w,...}
    // the block (i,j): the rectangle between its four road edges
    function blockOf(i, j) {
      const x0 = xLines[i] + xW[i] / 2, x1 = xLines[i + 1] - xW[i + 1] / 2;
      const z0 = zLines[j] + zW[j] / 2, z1 = zLines[j + 1] - zW[j + 1] / 2;
      return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, minX: x0, maxX: x1, minZ: z0, maxZ: z1 };
    }

    // ----- placement-API feature detect -----
    const P = PLAN ? null : (CBZ.placement || null);
    if (P && P.seedFromColliders) { try { P.seedFromColliders(); } catch (e) {} }
    function reserveRect(r) { if (P && P.reserve) { try { P.reserve(r); } catch (e) {} } }

    /* NO PLATE. This was a sheet 3 m past the town on every side, under the
       caller's own pad: on a kerbed town every square metre inside the grid
       is the street kit's (carriageway, footway, lot pads), so all it ever
       showed was a 3 m band of verge colour framing the town on the grass
       (cream at Mbeya, snow white at Lowport); on a dirt village it was the
       village, a flat sand plate with huts on it. The caller's pad carves the
       country under a kerbed town; a village stands on the land itself, on
       its lanes, yards and square (ruralGround below). */

    // ----- the street RECORDS: exactly the cross-section that is drawn, so
    // traffic, lamps, approaches and the junction solver read the real street
    function lanesFor(w) { return w >= 13 ? 2 : 1; }
    // (lo, hi: a stretch of the line; the whole line when left out)
    function roadRec(vertical, k, lo, hi) {
      const w = vertical ? xW[k] : zW[k];
      const lanesPerDir = lanesFor(w);
      const laneW = Math.min(3.6, w / (lanesPerDir * 2));
      // litByTown: section 6 lights this street with the town's own lamps;
      // city/props.js's lamp walk skips it instead of lighting it twice.
      // kit: the corners, kerbs and crossings are drawn with the surface, so
      // props.js's junction pass leaves them alone (as for the downtown grid).
      const a0 = lo != null ? lo : (vertical ? minZ : minX), a1 = hi != null ? hi : (vertical ? maxZ : maxX);
      const seg = vertical
        ? { x: xLines[k], z: (a0 + a1) / 2, vertical: true, len: a1 - a0 }
        : { x: (a0 + a1) / 2, z: zLines[k], vertical: false, len: a1 - a0 };
      Object.assign(seg, { district: cfg.district || "town", w, lanesPerDir, laneW, litByTown: true,
        kit: true, footway: RURAL ? 0 : FOOTWAY, rural: RURAL || undefined, main: isMainLine(vertical, k) || undefined,
        // a village lane is a dirt track worn into the land (section 2): the
        // country's ground skin lays no gravel shoulder or road bed along it
        track: RURAL || undefined });
      townRoads.push(seg);
      // T1: town streets go on the REAL arena road list (traffic/citynav)
      if (cfg.pushCityRoads !== false && A && A.roads) A.roads.push(seg);
      return seg;
    }
    /* 1b) A VILLAGE'S TRACKS. A hut village was the town's table drawn in
       dirt, then a plus of two straight lanes with a yard in each quarter.
       Its tracks now wind in from the road to the meeting ground and on out
       to the fields (city/townplan.js villagePlan). The world keeps them as
       straight stretches where each mostly runs; nobody drives a car down
       them. HARNESS TRAP: the records are the tracks' straight stand-ins,
       up to a couple of metres off a bend. */
    if (VP) {
      for (const r0 of VP.records) {
        const seg = Object.assign({}, r0, { district: cfg.district || "town", lanesPerDir: 1, laneW: Math.min(3.4, r0.w / 2), litByTown: true,
          kit: true, footway: 0, rural: true, track: true, village: true, noTraffic: true, main: r0.main || undefined });
        townRoads.push(seg);
        if (cfg.pushCityRoads !== false && A && A.roads) A.roads.push(seg);
      }
    } else if (SP) {
      /* A PLANNED TOWN'S STREETS STOP: one record per stretch a street is
         laid, junction centre to junction centre, or out to the town's edge
         where the street runs on out of town (the road in docks there). */
      for (let i = 0; i <= NXL; i++) for (let j = 0; j < NZL; j++) {
        if (!SP.segX(i, j) || SP.segX(i, j - 1)) continue;
        let j1 = j; while (SP.segX(i, j1 + 1)) j1++;
        roadRec(true, i, j === 0 ? minZ : zLines[j], j1 + 1 === NZL ? maxZ : zLines[j1 + 1]);
      }
      for (let j = 0; j <= NZL; j++) for (let i = 0; i < NXL; i++) {
        if (!SP.segZ(j, i) || SP.segZ(j, i - 1)) continue;
        let i1 = i; while (SP.segZ(j, i1 + 1)) i1++;
        roadRec(false, j, i === 0 ? minX : xLines[i], i1 + 1 === NXL ? maxX : xLines[i1 + 1]);
      }
    } else {
      for (let k = 0; k <= cols; k++) roadRec(true, k);
      for (let k = 0; k <= rows; k++) roadRec(false, k);
    }

    // =====================================================================
    //  2) THE STREET SURFACE (prepared before lots; built right after Phase 1
    //     so every kerbed town house registers its dropped-kerb driveway)
    // =====================================================================
    const HAS_KIT = !RURAL && !PLAN;
    let kit = null;
    // the ground under a point of this town: the kit's surface (road 0.05,
    // footway 0.18, lot pad 0.125), else the dirt floor
    function gy(x, z) {
      if (kit) { const y = kit.heightAt(x, z); if (y != null) return y; }
      return 0;
    }
    let LOT_Y = HAS_KIT && CBZ.streetKit && CBZ.streetKit.profile ? CBZ.streetKit.profile.yLot : 0.03;
    const townDriveways = [];
    const plannedLots = [];

    // =====================================================================
    //  3) LOTS — subdivide each block (inside its footway) into non-overlapping
    //     lots by recursively splitting across the LONG axis until min
    //     frontage / min area. Each lot's door faces the nearest road edge of
    //     its block. Lots NEVER overlap by construction.
    // =====================================================================
    const MIN_FRONT = cfg.minFrontage || 12;
    const MIN_AREA = cfg.minLotArea || 150;
    const lots = [];           // {cx,cz,w,d,ring,zone,doorSide,door:{x,z,nx,nz}}
    const centerRow = (rows - 1) / 2, centerCol = (cols - 1) / 2;
    let squareCell = null;
    let bestSq = 1e9;
    // pick the most-central block as the SQUARE
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const d = Math.abs(i - centerCol) + Math.abs(j - centerRow);
      if (d < bestSq) { bestSq = d; squareCell = { i, j }; }
    }
    if (STREET) squareCell = null;      // a planned town's green is a lot on Main Street (section 4)
    // (a village's meeting ground is its plan's: the well stands in it)
    if (LAY) squareCell = null;
    else if (VP) squareCell = { bx: VP.square.x, bz: VP.square.z, w: VP.square.r * 2 + 3, d: VP.square.r * 2 + 3 };

    function ringOf(i, j) {
      return Math.max(Math.abs(i - centerCol), Math.abs(j - centerRow));
    }
    function zoneForRing(ring) {
      if (cfg.zoning && cfg.zoning[Math.min(ring, cfg.zoning.length - 1)]) return cfg.zoning[Math.min(ring, cfg.zoning.length - 1)];
      if (ring <= 0) return "civic";
      if (ring <= 1) return "commercial";
      return "residential";
    }

    function subdivide(bx, bz, bw, bd, ring, out, minF, minA) {
      // recursive split across the long axis until frontage/area bottoms out
      const MF = minF || MIN_FRONT, MA = minA || MIN_AREA;
      const area = bw * bd;
      const longAxisX = bw >= bd;
      const longLen = longAxisX ? bw : bd;
      if (longLen / 2 < MF || area / 2 < MA) {
        out.push({ cx: bx, cz: bz, w: bw, d: bd, ring });
        return;
      }
      // jittered split point (deterministic) so lots vary in width
      const t = lerp(0.4, 0.6, rng());
      if (longAxisX) {
        const w0 = bw * t, w1 = bw - w0;
        subdivide(bx - bw / 2 + w0 / 2, bz, w0, bd, ring, out, minF, minA);
        subdivide(bx + bw / 2 - w1 / 2, bz, w1, bd, ring, out, minF, minA);
      } else {
        const d0 = bd * t, d1 = bd - d0;
        subdivide(bx, bz - bd / 2 + d0 / 2, bw, d0, ring, out, minF, minA);
        subdivide(bx, bz + bd / 2 - d1 / 2, bw, d1, ring, out, minF, minA);
      }
    }

    /* A CAPITAL'S CIVIC CENTRE (cfg.civicCentre: the buildings of state, in
       order of rank). A capital was its town grid round a park, the same as
       a farm town: houses and one-storey shops facing the seat of government.
       Each of the four blocks across the street from the square is one
       parcel (40-odd metres of frontage, where a town lot is 11-25) that
       opens onto the square, and the buildings of state take them, then the
       nearest lots beyond, square-facing first: their
       one shell is built 4-8 storeys high in its own grammar (Greek Revival,
       ashlar, deco, beton brut), with a real ground floor and a door on the
       square. No tower skyline. Pure geometry: no rng draw is added. */
    const CIVIC = Array.isArray(cfg.civicCentre) && cfg.civicCentre.length && squareCell ? cfg.civicCentre : null;
    const civicBlock = function (i, j) { return CIVIC && Math.abs(i - squareCell.i) + Math.abs(j - squareCell.j) === 1; };

    // (a village's compounds are its plan's, along its tracks)
    if (VP) for (const lt of VP.lots) {
      lots.push(lt);
      reserveRect({ minX: lt.cx - lt.w / 2, maxX: lt.cx + lt.w / 2, minZ: lt.cz - lt.d / 2, maxZ: lt.cz + lt.d / 2 });
    }
    for (let i = 0; i < cols && !STREET && !VP; i++) for (let j = 0; j < rows; j++) {
      const B = blockOf(i, j);
      const ring = ringOf(i, j);
      if (squareCell && i === squareCell.i && j === squareCell.j) {
        squareCell.bx = B.cx; squareCell.bz = B.cz; squareCell.w = B.w; squareCell.d = B.d;
        continue;   // square block holds NO building lots
      }
      const inner = [];
      const civ = civicBlock(i, j);
      if (civ) inner.push({ cx: B.cx, cz: B.cz, w: B.w - FOOTWAY * 2, d: B.d - FOOTWAY * 2, ring: ring });   // one parcel: the whole block
      else subdivide(B.cx, B.cz, B.w - FOOTWAY * 2, B.d - FOOTWAY * 2, ring, inner);
      // (a civic block's side toward the square, as an outward normal)
      const sqx = civ ? Math.sign(squareCell.i - i) : 0, sqz = civ ? Math.sign(squareCell.j - j) : 0;
      for (const lt of inner) {
        // door faces the nearest road edge of the parent BLOCK
        const dxE = B.maxX - lt.cx, dxW = lt.cx - B.minX;
        const dzS = B.maxZ - lt.cz, dzN = lt.cz - B.minZ;
        let m = Math.min(dxE, dxW, dzS, dzN);
        let nx = 0, nz = 0;
        if (m === dxE) nx = 1; else if (m === dxW) nx = -1; else if (m === dzS) nz = 1; else nz = -1;
        // a village hut's door faces a lane, and only the inner lines are lanes
        if (VILLAGE) {
          const c = [[i + 1 < cols, dxE, 1, 0], [i > 0, dxW, -1, 0], [j + 1 < rows, dzS, 0, 1], [j > 0, dzN, 0, -1]].filter(function (q) { return q[0]; });
          if (c.length) { c.sort(function (a, b) { return a[1] - b[1]; }); m = c[0][1]; nx = c[0][2]; nz = c[0][3]; }
        }
        // ...unless it is a civic parcel on the square's side: that is its front
        if (civ) {
          const edge = sqx > 0 ? B.maxX - (lt.cx + lt.w / 2) : sqx < 0 ? (lt.cx - lt.w / 2) - B.minX : sqz > 0 ? B.maxZ - (lt.cz + lt.d / 2) : (lt.cz - lt.d / 2) - B.minZ;
          if (edge < FOOTWAY + 0.5) { nx = sqx; nz = sqz; lt.onSquare = true; }
          lt.civicBlock = true;
        }
        lt.zone = zoneForRing(ring);
        lt.doorSide = sideFromNormal(nx, nz);
        lt.door = { x: lt.cx + nx * (lt.w / 2), z: lt.cz + nz * (lt.d / 2), nx, nz };
        lots.push(lt);
        reserveRect({ minX: lt.cx - lt.w / 2, maxX: lt.cx + lt.w / 2, minZ: lt.cz - lt.d / 2, maxZ: lt.cz + lt.d / 2 });
      }
    }

    /* 3b) A PLANNED TOWN'S LOTS (city/townplan.js): the shop rows on Main
       Street, the house rows behind, then the edge of town: house lots
       facing in along the outer streets, lanes that run out and stop, the
       church, the school, the water tower. Nothing at the edge is planned
       where something already is (fringeFree), and none of it is planned for
       a town's far copy: the edge is not there until the town is built. */
    const WPL = CBZ.worldPlan || null;
    let netLegs = null;
    const fringeNo = { road: 0, net: 0, place: 0, taken: 0, water: 0, slope: 0, ok: 0 };   // why the edge was refused ground (CBZ._townEdge)
    /* WHAT ALREADY STANDS ROUND THE TOWN, read once: every reservation in the
       placement hash near it (colliders, other builders' footprints, the
       world's features), less the ground reserved FOR this town (a biome
       reserves the town's rect, padded, so no tree or rock lands there: that
       rect holds the town's own centre). Asking the hash rect by rect
       answered "taken" for every edge lot of Dry Gulch and Pinecrest: the
       ground kept for the town was refusing the town. */
    let nearTaken = null;
    const PR = CBZ.placement || null;            // (a plan reserves nothing, but it reads: its edge is the edge that will be built)
    function takenNear() {
      if (nearTaken) return nearTaken;
      nearTaken = [];
      const bx0 = minX - 60, bx1 = maxX + 60, bz0 = minZ - 60, bz1 = maxZ + 60;
      let snap = null;
      try { snap = PR && PR.snapshot ? PR.snapshot() : null; } catch (e) { snap = null; }
      if (!snap) return (nearTaken = null);
      for (const r of snap) {
        if (!r || r.stackable || !(r.maxX > bx0 && r.minX < bx1 && r.maxZ > bz0 && r.minZ < bz1)) continue;
        if (r.minX <= cx && r.maxX >= cx && r.minZ <= cz && r.maxZ >= cz) continue;      // the town's own ground
        nearTaken.push(r);
      }
      return nearTaken;
    }
    // a road record this town laid itself, on an earlier build (a streamed
    // town is built again when the player comes back; its old records stay)
    const ownDistrict = cfg.district || "town", ownLane = cfg.district || cfg.name;
    function ownRoad(r) { return (r.litByTown && r.kit && r.district === ownDistrict) || (r.lane && r.owner === ownLane); }
    const A_RO = A || cfg.arena || CBZ._settlementArena
      || (CBZ.city && CBZ.city.arena) || (CBZ.cityState && CBZ.cityState.arena) || null;
    // the suburb round this town, laid yet or not (city/metro.js RINGS): the
    // edge stays on the town's side of the line between them, and asks nothing
    // of the ring's own streets and land, which may or may not be there yet
    const ringLand = CBZ.metroRingLand ? CBZ.metroRingLand(cfg.id, cfg.region) : null;
    function fringeFree(x0, x1, z0, z1) {
      if (ringLand && (x0 < ringLand.minX || x1 > ringLand.maxX || z0 < ringLand.minZ || z1 > ringLand.maxZ)) { fringeNo.place++; return false; }
      // ground the caller says is spoken for (cfg.keepClear: a motel's car park, a quay)
      for (const c of cfg.keepClear || []) if (x1 > c.minX && x0 < c.maxX && z1 > c.minZ && z0 < c.maxZ) { fringeNo.place++; return false; }
      // other roads (the town's own streets are inside its rect)
      const rds = (A_RO && A_RO.roads) || [];
      for (let q = 0; q < rds.length; q++) {
        const r = rds[q];
        if (!r || townRoads.indexOf(r) >= 0 || ownRoad(r) || !isFinite(r.x) || !isFinite(r.len) || (ringLand && r.owner === ringLand.ring)) continue;
        const hw = (r.w || 10) / 2 + 3.5, hl = r.len / 2 + 2;
        const rx0 = r.vertical ? r.x - hw : r.x - hl, rx1 = r.vertical ? r.x + hw : r.x + hl;
        const rz0 = r.vertical ? r.z - hl : r.z - hw, rz1 = r.vertical ? r.z + hl : r.z + hw;
        if (x1 > rx0 && x0 < rx1 && z1 > rz0 && z0 < rz1) { fringeNo.road++; return false; }
      }
      // the planned network, built or not yet (city/highwaynet.js lays it
      // after every town: its table is the plan, read before the roads exist)
      if (netLegs === null) {
        netLegs = [];
        try {
          for (const route of (CBZ.highwayNetTable ? CBZ.highwayNetTable() : [])) {
            const h = (route.width || 11) / 2 + (route.rural ? 3.0 : 8), pts = route.pts || [], F = (route.fillet || 0) + h;
            for (let q = 0; q + 1 < pts.length; q++) netLegs.push({ minX: Math.min(pts[q].x, pts[q + 1].x) - h, maxX: Math.max(pts[q].x, pts[q + 1].x) + h, minZ: Math.min(pts[q].z, pts[q + 1].z) - h, maxZ: Math.max(pts[q].z, pts[q + 1].z) + h });
            for (let q = 1; q + 1 < pts.length; q++) netLegs.push({ minX: pts[q].x - F, maxX: pts[q].x + F, minZ: pts[q].z - F, maxZ: pts[q].z + F });   // a corner's sweep
          }
        } catch (e) { netLegs = []; }
      }
      for (let q = 0; q < netLegs.length; q++) { const c = netLegs[q]; if (x1 > c.minX && x0 < c.maxX && z1 > c.minZ && z0 < c.maxZ) { fringeNo.net++; return false; } }
      // other places (not the country this town stands in)
      const regs = (A_RO && A_RO.regions) || [];
      for (let q = 0; q < regs.length; q++) {
        const g = regs[q];
        if (!g || g.underlay || (ringLand && g.metro === ringLand.ring)) continue;
        if (g.kind === "circle") { if (isFinite(g.cx) && Math.hypot(Math.max(x0 - g.cx, 0, g.cx - x1), Math.max(z0 - g.cz, 0, g.cz - z1)) < g.r + 4 && Math.hypot(cx - g.cx, cz - g.cz) > g.r) { fringeNo.place++; return false; } continue; }
        if (!isFinite(g.minX)) continue;
        if (cx > g.minX && cx < g.maxX && cz > g.minZ && cz < g.maxZ) continue;
        if (x1 > g.minX - 4 && x0 < g.maxX + 4 && z1 > g.minZ - 4 && z0 < g.maxZ + 4) { fringeNo.place++; return false; }
      }
      // what already stands there
      const tk = takenNear();
      if (tk) { for (let q = 0; q < tk.length; q++) { const t = tk[q]; if (x1 > t.minX && x0 < t.maxX && z1 > t.minZ && z0 < t.maxZ) { fringeNo.taken++; return false; } } }
      else if (PR && PR.isFree) { try { if (!PR.isFree({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 })) { fringeNo.taken++; return false; } } catch (e) {} }
      // water, and ground that is not level
      const pts = [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) / 2, (z0 + z1) / 2]];
      for (const pt of pts) {
        if (WPL && WPL.landAt && WPL.landAt(pt[0], pt[1]) < 14) { fringeNo.water++; return false; }
        if (WPL && WPL.riverDist && WPL.riverDist(pt[0], pt[1]) < 12) { fringeNo.water++; return false; }
        if (CBZ.cityGroundHeightAt && Math.abs(+CBZ.cityGroundHeightAt(pt[0], pt[1]) || 0) > 0.12) { fringeNo.slope++; return false; }
      }
      fringeNo.ok++;
      return true;
    }
    let FR = null;
    // the town's businesses, known before a lot is cut: Main Street's shop
    // rows are as long as they need to be (city/townplan.js deckOf)
    // (a count: the trade table below is not read yet, so a prefab's own
    // shopKind only; the deal decides each branch's trade itself)
    const DECK = STREET ? TP.deckOf({ comp: comp, prefabs: cfg.prefabs, cx: cx, cz: cz, n: 40,
      kindOf: function (p) { return p.shopKind || null; } }) : null;
    if (STREET) {
      for (const lt of TP.lots({ S: SP, footway: FOOTWAY, cx: cx, cz: cz, shopsWanted: DECK.want })) {
        lots.push(lt);
        reserveRect({ minX: lt.cx - lt.w / 2, maxX: lt.cx + lt.w / 2, minZ: lt.cz - lt.d / 2, maxZ: lt.cz + lt.d / 2 });
      }
      if (cfg.fringe !== false) {
        const fl = String((comp && comp.flavor) || "");
        /* A TOWN BUILT AGAIN KEEPS ITS EDGE. A streamed town is freed when
           the player leaves and built again when he comes back; on the
           second build its own edge (the houses, lanes and church the first
           build placed and reserved) answered "taken" to every lot, and
           Brandt Crossing came back with no edge at all. The edge is planned
           once per world and kept with the world's arena. */
        const fkey = (cfg.name || "town") + "@" + Math.round(cx) + "," + Math.round(cz);
        const fcache = A ? (A._townFringe = A._townFringe || {}) : (A_RO && A_RO._townFringe ? A_RO._townFringe : null);
        if (fcache && fcache[fkey]) FR = fcache[fkey];
        else {
          try {
            FR = TP.fringe({ S: SP, cx: cx, cz: cz, free: fringeFree, salt: 7,
              gap: fl === "desert" ? 0.45 : 0.28,
              sites: Object.assign({ church: true, school: cols * rows >= 4, tower: fl !== "snow" && fl !== "port" && fl !== "fishing" && cfg.shopDress !== "adobe" }, cfg.sites || null) });
          } catch (e) { FR = null; twarn("fringe " + cfg.name, e); }
          if (fcache && FR) fcache[fkey] = FR;           // (a plan's too: what stands far off is what will be built)
        }
        if (!PLAN) {
          (CBZ._townEdge = CBZ._townEdge || {})[cfg.name || "town"] = Object.assign({ lots: FR ? FR.lots.length : -1, sites: FR ? FR.sites.map(function (q) { return q.kind + "@" + Math.round(q.x) + "," + Math.round(q.z); }) : [], stubs: FR ? FR.stubs.length : 0 }, fringeNo);
          (CBZ._townWarn = CBZ._townWarn || []).push("edge " + (cfg.name || "town") + " " + JSON.stringify(CBZ._townEdge[cfg.name || "town"]));
        }
        if (FR) for (const lt of FR.lots) {
          lots.push(lt);
          reserveRect({ minX: lt.cx - lt.w / 2, maxX: lt.cx + lt.w / 2, minZ: lt.cz - lt.d / 2, maxZ: lt.cz + lt.d / 2 });
        }
      }
    }

    /* (ONE LIST for the trees a town plants and for the far ones that stand there before it: a phone plans every town when
       the world is made and builds it when somebody comes. Kept with the edge, so a town built a second time has the same
       trees, and does not find its own first houses in their way.) */
    const edgeKey = "town@" + Math.round(cx) + "," + Math.round(cz);
    function edgeTrees(fl) {
      /* THE TREES AT THE EDGE: behind the last gardens, down one side of
         each lane, in the churchyard and the school yard. Few in the
         desert, conifers in the mountains. Only on ground nobody has. */
      if (FR.treeAt) return FR.treeAt;
      const treeAt = FR.treeAt = [], sparse = fl === "desert" ? 0.25 : 1;
      const tree = function (x, z, sc, sure) {
        if (!sure && h01(x, z, 0x7ea) > 0.62 * sparse) return;
        if (!sure && !fringeFree(x - 1.2, x + 1.2, z - 1.2, z + 1.2)) return;
        for (const sh of FR.sheds) if (Math.hypot(sh.x - x, sh.z - z) < 3.5) return;
        treeAt.push({ x: x, z: z, s: sc });
      };
      for (const lt of FR.lots) {
        const n = lt.door, tx = -n.nz, tz = n.nx, back = (n.nx ? lt.w : lt.d) / 2 + 2.6, half = (n.nx ? lt.d : lt.w) / 2;
        for (const q of [-0.55, 0.5]) tree(lt.cx - n.nx * back + tx * half * q, lt.cz - n.nz * back + tz * half * q, 1.7 + 0.7 * h01(lt.cx + q, lt.cz, 0x7eb));
      }
      for (const st of FR.stubs) {
        const ux = Math.sign(st.x1 - st.x0), uz = Math.sign(st.z1 - st.z0), len = Math.abs(st.x1 - st.x0) + Math.abs(st.z1 - st.z0);
        const sd = h01(st.x0, st.z0, 0x7ec) < 0.5 ? -1 : 1;
        for (let a = 7; a < len - 2; a += 10) tree(st.x0 + ux * a - uz * sd * (st.w / 2 + 2.4), st.z0 + uz * a + ux * sd * (st.w / 2 + 2.4), 1.8);
      }
      for (const si of FR.sites) {
        if (si.kind === "tower") continue;
        // its back corners (the church's and the school's yards are clear there)
        const ox = -si.nx, oz = -si.nz, bk = (si.nx ? si.w : si.d) / 2 - 2.6, sdw = (si.nx ? si.d : si.w) / 2 - 2.6;
        for (const q of [-1, 1]) tree(si.x + ox * bk + (-oz) * sdw * q, si.z + oz * bk + ox * sdw * q, 2.2, true);
      }
      return treeAt;
    }

    // ANCHOR PLAN — now that lots[] exist, ask the composer which central lots
    // must become which purposeful shop. Deterministic (siteRng only). The fill
    // loop below FORCES these; every one is furnished into a real trade so no
    // anchor is ever a hollow box.
    // THE CIVIC PLAN: the buildings of state on the civic parcels, square-
    // facing first, then nearest the square; each has its final storeys
    const civicPlan = new Map();
    if (CIVIC) {
      const sq = blockOf(squareCell.i, squareCell.j);
      const cand = lots.filter(function (lt) { return lt.civicBlock && Math.min(lt.w, lt.d) >= 14; })
        .sort(function (a, b) {
          return (b.onSquare ? 1 : 0) - (a.onSquare ? 1 : 0) || Math.hypot(a.cx - sq.cx, a.cz - sq.cz) - Math.hypot(b.cx - sq.cx, b.cz - sq.cz) || a.cx - b.cx || a.cz - b.cz;
        });
      for (let k = 0; k < CIVIC.length && k < cand.length; k++) {
        const c = CIVIC[k];
        civicPlan.set(cand[k], {
          name: c.name, shopKind: c.shopKind, storeys: c.storeys || 5, color: c.color != null ? c.color : 0xcfc6b4, lotKind: "shop", civic: true,
          opts: { office: true, fh: c.fh || 3.6, dress: c.dress ? { style: c.dress } : false },
        });
      }
    }
    // (a planned town deals its anchors itself: section 4, TP.deal)
    if (!STREET && comp && comp.planAnchors) { try { anchorPlan = comp.planAnchors(civicPlan.size ? lots.filter(function (lt) { return !civicPlan.has(lt); }) : lots, cx, cz); } catch (e) { anchorPlan = null; } }

    // =====================================================================
    //  4) FILL LOTS — density falls off from the centre; each lot rolls a
    //     buildProb, then places a prefab from its zone's weighted recipe.
    //     Building prefabs (enterable shells) go through cityMakeBuilding and
    //     are pushed to the ARENA lots/shopLots/homeLots (T1) so jobs/minimap/
    //     zillow/vendor-staffing see them — each shop carries a vendorSpot+owner+
    //     trade (T2). Solid props go through placement.placeAsset when present.
    // =====================================================================
    const mk = CBZ.cityMakeBuilding;
    const mkSteps = mk && (mk.steps || function* () { return mk.apply(null, arguments); });
    const district = cfg.district || cfg.name || "town";
    const filled = [];
    /* WHERE STREET FURNITURE MAY NOT STAND: in front of a way in. Every lot
       says where its ways in are as it is decided (a shop's door, a house's
       door and its drive, a filling station's whole forecourt), as a strip
       from the lot's front edge out across the footway to the kerb; the lamp
       and rail walks below test against it. It was the door point alone, and
       only for the rails: a lamp and a rail stood across the Pinecrest
       station's forecourt. Each: { x0, x1, z0, z1, kind }. */
    const frontKeep = [];
    function keepFront(lt, tOff, halfT, kind, reach) {
      const nx = lt.door.nx, nz = lt.door.nz, tx = -nz, tz = nx;
      const hd = (nz ? lt.d : lt.w) / 2;
      const a0 = hd - 1.0, a1 = hd + (reach || 9.0);                 // the lot's front strip out past the kerb
      const xs = [], zs = [];
      for (const a of [a0, a1]) for (const t of [tOff - halfT, tOff + halfT]) { xs.push(lt.cx + nx * a + tx * t); zs.push(lt.cz + nz * a + tz * t); }
      frontKeep.push({ x0: Math.min.apply(null, xs), x1: Math.max.apply(null, xs), z0: Math.min.apply(null, zs), z1: Math.max.apply(null, zs), kind: kind });
    }
    function keptFront(x, z, pad, kinds) {
      for (const k of frontKeep) {
        if (kinds && !kinds[k.kind]) continue;
        if (x > k.x0 - pad && x < k.x1 + pad && z > k.z0 - pad && z < k.z1 + pad) return k;
      }
      return null;
    }
    function buildProbFor(ring) {
      // denser centre: ring0 ~density, falling ~25% per ring out
      const p = density * Math.pow(0.72, ring);
      return Math.max(0.18, Math.min(1, p));
    }

    // ---- OWNER STAMP (T2) ----------------------------------------------------
    // Mirror buildings.js stampOwner so a town's shops/homes carry the SAME
    // canonical owner shape Zillow/gangs/realestate consume. Shops are a buyable
    // 'business'; homes use a LIVE getter off home.owned so the per-life
    // realestate reset flips them back to 'landlord' with no parallel state;
    // anything else is a buyable 'landlord' lot — never a typeless one.
    const PROPRIETORS = ["Marcus Webb", "Lena Cho", "Tony Russo", "Dev Patel", "Rosa Vega",
      "Grant Okafor", "Mei Lin", "Sal Bianchi", "Nadia Haq", "Cole Brennan", "Yuki Tanaka",
      "Priya Rao", "Omar Said", "Greta Voss", "Hank Doyle", "Ivy Nguyen"];
    const LANDLORDS = ["Crestview Holdings", "B. Falcone", "Sunset Property Co", "M. Delgado",
      "Harborline LLC", "K. Sorensen", "Pinnacle Residential", "T. Okonkwo", "Ridgeway Estates",
      "V. Castellano", "Northgate Rentals", "A. Lindqvist"];
    // pre-company wallet float by trade, so a clerk can be paid on day one
    // (wallet.js lazily makes _acct; this is the fallback float, same as
    // buildings.js ACCT_SEED keys). Unknown trade → modest default.
    const ACCT_SEED = { bank: 9000, casino: 8000, jewelry: 6500, security: 5000, carlot: 4000, chop: 3000, gym: 2200, clothing: 2000, guns: 2400, pawn: 2600, bar: 2800, gas: 1600, hospital: 3500, hardware: 1700, food: 900, lodging: 1400 };
    let _ownerSeed = ((cx | 0) * 31 + (cz | 0) * 17) >>> 0;
    function ownerName(pool) { _ownerSeed = (_ownerSeed * 1103515245 + 12345) >>> 0; return pool[_ownerSeed % pool.length]; }
    // infer a real TRADE from a prefab name when the recipe gives no explicit
    // shopKind (so an existing caller — e.g. the desert's Dry Gulch, named
    // SHERIFF/BANK/SALOON but with no shopKind — still maps to a real shops.js
    // trade instead of all collapsing to 'food'). Pure string match; the
    // explicit pick.shopKind always wins.
    const TRADE_WORDS = [
      // (rooms to let first: a boarding house is not a bar, a diner or a store)
      ["boarding", "lodging"], ["rooming house", "lodging"], ["lodging house", "lodging"],
      ["bank", "bank"], ["saloon", "bar"], ["bar", "bar"], ["tavern", "bar"], ["pub", "bar"],
      ["casino", "casino"], ["club", "bar"], ["lodge", "bar"], ["jewel", "jewelry"],
      ["pawn", "pawn"], ["gun", "guns"], ["clothing", "clothing"], ["outfitter", "clothing"],
      ["dry goods", "clothing"], ["apothecary", "hospital"], ["clinic", "hospital"], ["hospital", "hospital"],
      ["gym", "gym"], ["spa", "gym"], ["hardware", "hardware"], ["feed", "hardware"], ["seed", "hardware"],
      ["chandler", "pawn"], ["assay", "bank"], ["general", "hardware"], ["store", "hardware"],
      ["market", "store"], ["grocer", "store"], ["diner", "food"], ["seafood", "food"], ["food", "food"],
      ["car", "carlot"], ["motors", "carlot"], ["chop", "chop"], ["fuel", "gas"], ["gas", "gas"],
      ["security", "security"], ["sheriff", "security"], ["customs", "bank"], ["realty", "realtor"], ["realtor", "realtor"],
    ];
    // does this lot take a filling station (world/fuel_station.js's smallest)?
    function stationFits(lt) {
      if (!CBZ.buildFuelStation || !CBZ.FUEL_STATION_MIN) return false;
      const fr = lt.door.nz ? lt.w : lt.d, dp = lt.door.nz ? lt.d : lt.w;
      return fr - 0.4 >= CBZ.FUEL_STATION_MIN.frontage && dp - 0.4 >= CBZ.FUEL_STATION_MIN.depth;
    }
    function inferShopKind(name) {
      if (!name) return null;
      const n = String(name).toLowerCase();
      for (const [w, k] of TRADE_WORDS) if (n.indexOf(w) >= 0) return k;
      return null;
    }
    function stampShopOwner(b, sk, storeys) {
      const seed = (ACCT_SEED[sk] != null ? ACCT_SEED[sk] : 1500) + (((storeys || 1) - 1) * 250);
      b.owner = { type: "business", id: null, name: ownerName(PROPRIETORS), buyable: true, _acct: { cash: seed } };
    }
    function stampHomeOwner(b, storeys) {
      const home = b.home, landlord = ownerName(LANDLORDS);
      const rentSeed = Math.round(400 + (home.rent || 0) * 6 + (storeys || 1) * 80);
      b.owner = {
        id: null, buyable: home.listed !== false,
        _acct: { cash: rentSeed },
        get type() { return home.owned ? "player" : "landlord"; },
        get name() { return home.owned ? "You" : landlord; },
      };
    }

    // CH6 — TOWN HEIGHT HIERARCHY. A town is a MINI-city, never a rival downtown:
    // scale a prefab's storeys DOWN by ring (civic core tallest, edges low) and
    // CLAMP to a hard town max well under the main-city core range (Midtown towers
    // 20+ floors). Derived purely from lt.ring + the prefab — no new rng draw, so
    // the deterministic world build / MP stay byte-identical.
    const TOWN_MAX_STOREYS = Math.max(1, (cfg.skyline && cfg.skyline.townMax) || cfg.townMaxStoreys || 4);

    // Some placed towns need a visible centre skyline. That decision must happen
    // BEFORE geometry is built: the old mini-city placer built a normal shell,
    // then called cityMakeBuilding again on the same lot to make it taller. Both
    // shells, stairs, floors, doors and colliders survived at identical bounds.
    // An opt-in skyline plan selects central non-residential lots here and gives
    // their one-and-only shell its final height. No extra RNG draws are involved.
    const skylinePlan = new Map();
    if (cfg.integratedSkyline && cfg.skyline) {
      const sky = cfg.skyline;
      const candidates = lots.filter(function (lt) { return lt.zone !== "residential"; })
        .slice().sort(function (a, b) {
          const da = Math.hypot(a.cx - cx, a.cz - cz), db = Math.hypot(b.cx - cx, b.cz - cz);
          return da - db || a.cx - b.cx || a.cz - b.cz;
        });
      const frac = sky.towerFrac == null ? 0.2 : sky.towerFrac;
      const minSky = Math.max(1, sky.minStoreys || 3);
      const maxSky = Math.max(minSky, Math.min(20, (sky.maxStoreys || 8) + (sky.megaChance ? 2 : 0)));
      // A real skyline is a CLUSTER, never one absurd needle dropped into a
      // little town. Only recipes that are actually urban opt in; ports get at
      // least eight related towers and major finance/casino cores get ten. Farm,
      // factory and alpine settlements keep their authored low-rise scale.
      const wantsTall = (sky.landmarkStoreys || 0) >= 12 && (sky.maxStoreys || 0) >= 7 && frac >= 0.16;
      const requested = wantsTall
        ? Math.max(sky.megaChance ? 10 : 8, Math.round(lots.length * frac))
        : 0;
      const count = Math.min(candidates.length, requested);
      const landmark = Math.max(maxSky, Math.min(48, sky.landmarkStoreys || maxSky));
      for (let i = 0; i < count; i++) {
        // Dense crown: the second/third towers remain substantial, then the
        // cluster tapers into its surrounding mid-rise fabric. This removes the
        // lonely-super-tall silhouette without making every roof identical.
        const t = i / Math.max(1, count - 1);
        const crown = Math.round(landmark * (0.96 - 0.54 * Math.pow(t, 0.82)));
        skylinePlan.set(candidates[i], Math.max(minSky, Math.max(maxSky, crown)));
      }
    }
    function storeysFor(base, ring, lot, isShop) {
      if (civicPlan.has(lot)) return civicPlan.get(lot).storeys;
      if (skylinePlan.has(lot)) return skylinePlan.get(lot);
      const fall = ring <= 0 ? 1 : ring === 1 ? 0.7 : 0.5;
      return Math.min(TOWN_MAX_STOREYS, Math.max(1, Math.round((base || 1) * fall)));
    }

    // THE SHOP FRONT is the mainland's (buildings.js CBZ.cityShopFront: the
    // fascia in the trade colour with the name painted on it, the canvas
    // awning over the glazing). Towns used to mount their own: a glowing board
    // at a fixed 3.4 m with a name plate pressed on it and a slab canopy under
    // it, a second design of the same thing. What stays here is the clinic's
    // deep entrance canopy on two posts (the door a fallen player wakes
    // outside), measured off the shell like everything on the front.
    // (five metres deep and right under the plate it hid the hospital's whole name from anybody on the pavement: owner,
    // 2026-12-23, "signs are blocked by things right in front of the sign". From behind him, 2.2 m up, all of it shows now)
    const CANOPY_TOP = 2.4;
    function frontOf(lt, bw, bd) {
      const nx = lt.door.nx, nz = lt.door.nz, alongZ = Math.abs(nx) > 0.5;
      const half = alongZ ? bw / 2 : bd / 2, span = alongZ ? bd : bw;
      return { nx: nx, nz: nz, tx: -nz, tz: nx, alongZ: alongZ, span: span, x: lt.cx + nx * half, z: lt.cz + nz * half };
    }
    // canopies are collected here and merged after the lot loop: every canopy
    // in a town is one draw, every lit soffit another, every post a third.
    const canopyGeo = [], soffitGeo = [], postGeo = [];
    // merge what the shop canopies queued (the town's end-of-fill merge, and
    // a streamed parcel's own when it is built later)
    function flushCanopies() {
      const CANOPY = cfg.canopyColor != null ? cfg.canopyColor : (kit ? 0x3a3d42 : WOOD);
      if (canopyGeo.length) mergeAdd(root, canopyGeo.splice(0), cmat(CANOPY), { cast: true });
      if (postGeo.length) mergeAdd(root, postGeo.splice(0), cmat(CANOPY), { cast: true });
      if (soffitGeo.length) mergeAdd(root, soffitGeo.splice(0), cmat(0xfff0d2, { emissive: 0xfff0d2, ei: 0.5 }), {});
    }
    function frontBox(list, x, y, z, w, h, d) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); list.push(g); }
    function shopCanopy(lt, bw, bd, trade, b) {
      const f = frontOf(lt, bw, bd), er = trade === "hospital";
      if (!er) return;
      const W = Math.min(f.span - 1.0, 7.0);
      if (W < 1.8) return;
      // never past the kerb: the shell stands `setback` inside its lot line and
      // the footway runs FOOTWAY beyond that (a rural lane has no footway)
      const setback = ((f.alongZ ? lt.w - bw : lt.d - bd) / 2) || 0;
      const D = Math.min(er ? 2.6 : 1.3, setback + (kit ? FOOTWAY : 1.2) - 0.45), th = er ? 0.2 : 0.14;
      if (D < 0.8) return;
      const y0 = CANOPY_TOP - th;
      const cx0 = f.x + f.nx * D / 2, cz0 = f.z + f.nz * D / 2;
      const sx = f.alongZ ? D : W, sz = f.alongZ ? W : D;
      const grp = b && b.group;
      const gx = grp ? grp.position.x : 0, gy = grp ? grp.position.y : 0, gz = grp ? grp.position.z : 0;
      const yaw = grp ? (b.yaw || (grp.rotation ? grp.rotation.y : 0) || 0) : 0;
      const co = yaw ? Math.cos(yaw) : 1, si = yaw ? Math.sin(yaw) : 0;
      const addPart = function (list, wx, wy, wz, w, h, d) {
        if (!grp) { frontBox(list, wx, wy, wz, w, h, d); return; }
        const g = new THREE.BoxGeometry(w, h, d);
        if (yaw) g.rotateY(-yaw);
        const dx = wx - gx, dz = wz - gz;
        const lx = yaw ? (dx * co - dz * si) : dx;
        const lz = yaw ? (dx * si + dz * co) : dz;
        g.translate(lx, wy - gy, lz);
        list.push(g);
      };
      /* THE NAME STANDS ON THE PORCH. The porch roof is as high as the wall's name plate is low and two and a half metres before it:
         from the street it covered the letters from below. The plate comes out over its front edge, on a board of its own; the blade
         beside it, which one saw through the porch's posts, goes. */
      const pList0 = [], plate = b && b._namePlate;
      if (plate && plate.parent === grp && !yaw) {
        const pw = plate.userData.cutTo(Math.min(W - 0.24, plate.userData.textWidth + 0.7)), ph = 0.61, W1 = Math.min(W, pw + 0.24), y = CANOPY_TOP + 0.06 + ph / 2;
        if (W1 > pw) {
          frontBox(pList0, f.x + f.nx * (D - 0.09) - gx, y - gy, f.z + f.nz * (D - 0.09) - gz, f.alongZ ? 0.1 : W1, ph + 0.12, f.alongZ ? W1 : 0.1);
          plate.position.set(f.x + f.nx * (D - 0.015) - gx, y - gy, f.z + f.nz * (D - 0.015) - gz);
          for (const m of b._nameBlade || []) { if (m.parent) m.parent.remove(m); }
        }
      }
      const cList = grp ? [] : canopyGeo, sList = grp ? [] : soffitGeo, pList = grp ? pList0 : postGeo;
      addPart(cList, cx0, y0 + th / 2, cz0, sx, th, sz);
      addPart(sList, cx0, y0 - 0.012, cz0, sx - 0.3, 0.02, sz - 0.3);
      if (er) {
        // the entrance canopy stands on two posts at its outer corners (solid)
        for (const sg of [-1, 1]) {
          const px = f.x + f.nx * (D - 0.3) + f.tx * sg * (W / 2 - 0.3), pz = f.z + f.nz * (D - 0.3) + f.tz * sg * (W / 2 - 0.3);
          addPart(pList, px, y0 / 2, pz, 0.26, y0, 0.26);
          const col = { minX: px - 0.16, maxX: px + 0.16, minZ: pz - 0.16, maxZ: pz + 0.16, y0: 0, y1: y0 };
          if (CBZ.colliders) CBZ.colliders.push(col);
          if (b && b.colliders) b.colliders.push(col);
        }
      }
      if (grp) {
        const CANOPY = cfg.canopyColor != null ? cfg.canopyColor : (kit ? 0x3a3d42 : WOOD);
        const childStart = grp.children.length;
        if (cList.length) mergeAdd(grp, cList, cmat(CANOPY), { cast: true });
        if (pList.length) mergeAdd(grp, pList, cmat(CANOPY), { cast: true });
        if (sList.length) mergeAdd(grp, sList, cmat(0xfff0d2, { emissive: 0xfff0d2, ei: 0.5 }), {});
        if (!b._roofExtras) b._roofExtras = [];
        for (let ci = childStart; ci < grp.children.length; ci++) b._roofExtras.push(grp.children[ci]);
      }
    }
    let pendingBank = null;                                 // a bank whose shell could not hold a vault, waiting for one that can
    /* A PLANNED TOWN DEALS ITS BUILDINGS ONCE (city/townplan.js deal): every
       business the town has goes on Main Street, one lot each, the rest of
       the lots are houses, and one lot is the green. The grid plan below
       rolls each lot on its own. */
    let deal = null;
    if (STREET) {
      try {
        deal = TP.deal({ lots: lots, comp: comp, deck: DECK, prefabs: cfg.prefabs, rng: rng, cx: cx, cz: cz, S: SP, density: density, wpick: wpick,
          town: cfg.name, flavor: comp ? comp.flavor : (CBZ.settlementFlavorOf ? CBZ.settlementFlavorOf(cfg) : "generic"),
          kindOf: function (p) { return p.shopKind || inferShopKind(p.name) || "food"; } });
      } catch (e) { deal = { assign: new Map(), green: null }; twarn("deal " + cfg.name, e); }
    }
    const fringeDrives = [];                                // the drives of the houses at the edge (section 7)
    const shopNames = {};                                   // every shop's name in this town, lower case -> how many asked for it
    const shopFlavor0 = comp ? comp.flavor : (CBZ.settlementFlavorOf ? CBZ.settlementFlavorOf(cfg) : "generic");
    for (const lt of lots) {
      let pick = null;
      if (LAY) pick = lt.pick || null;
      else if (deal) pick = deal.assign.get(lt) || null;
      else {
        // DETERMINISM-SACRED: exactly the same two cfg.rng() draws per lot as the
        // baseline — draw #1 (density roll) then, if not skipped, draw #2 (wpick).
        // An anchor lot is FORCED to build (skips the density-skip) and then has
        // its pick OVERRIDDEN by the plan AFTER wpick has drawn, so a forced lot
        // consumes the identical draw count. With no anchorPlan (V2 off) this is
        // byte-identical to the original loop.
        const roll = rng();                                   // draw #1
        const forced = (anchorPlan && anchorPlan.has(lt)) || skylinePlan.has(lt) || civicPlan.has(lt);
        if (roll > buildProbFor(lt.ring) && !forced) continue;
        const recipe = (cfg.prefabs && cfg.prefabs[lt.zone]) || (cfg.prefabs && cfg.prefabs.default) || null;
        pick = wpick(recipe, rng);                            // draw #2
        if (anchorPlan && anchorPlan.has(lt)) pick = anchorPlan.get(lt) || pick;
        if (civicPlan.has(lt)) pick = civicPlan.get(lt);
      }
      if (!pick) continue;
      /* THE DESERT TOWN'S TRAILERS. There was no trailer home anywhere: some
         of a desert town's homesteads and shacks are double-wides now
         (city/facades/trailer.js, sized below), chosen by the lot's own place
         (a hash, no draw: the rest of the town is where it was). */
      if (!pick.asset && (pick.name === "SHACK" || pick.name === "HOMESTEAD") && CBZ.hash01 && CBZ.hash01(lt.cx, lt.cz, 0x7a1e) < 0.4)
        pick = Object.assign({}, pick, { name: "Trailer", color: 0xd8d2c0, rent: 45 });
      // the ground this lot stands on: the kit's lot pad, or the land itself
      // (a village, a lot at the edge of town past the last kerb)
      // building shell?  (kind:'building' or no explicit asset key)
      const isBuilding = !pick.asset || pick.building || pick.kind === "building";
      if (isBuilding && mk) {
        // Decide the program before construction. Integrated skyline lots are
        // still the same shop/home records; only their final shell height differs.
        const isShop = (pick.lotKind || (lt.zone === "residential" ? "home" : "shop")) === "shop";
        const storeysBase = lt.front ? lt.front.st : storeysFor(pick.storeys, lt.ring, lt, isShop); // one shell, final height
        /* WHO LIVES ON THIS STREET (city/house_plan.js wealth: the town's own
           level, nudged by what the home rents for). A street with money
           builds two storeys where a poor one builds a bungalow, and each
           wears a house grammar of its own kind. Pure geometry: no rng draw. */
        const HK = !isShop && CBZ.cityHouse ? CBZ.cityHouse : null, HUTS = RURAL && !LAY;
        const hWealth = HK && !HUTS ? HK.wealth({ cx: lt.cx, cz: lt.cz, town: cfg.name, district: district, wealth: lt.wealth != null ? lt.wealth : cfg.wealth,
          building: { home: { rent: pick.rent != null ? pick.rent : 90 } } }) : 0.5;
        const hTier = HK && !HUTS ? HK.tierOf(hWealth) : "mid";
        /* WHAT KIND OF HOME (city/house_plan.js plans it inside): a SHACK is a
           one-room shack on its lot (it was a ten-metre two-bedroom house
           with a hall), a Trailer a double-wide manufactured home
           (city/facades/trailer.js); every other home a house. */
        const homeNm = !isShop ? String(pick.name || "") : "";
        const SHACK = /^shack$/i.test(homeNm), TRAILER = /trailer/i.test(homeNm);
        const storeys = (SHACK || TRAILER) ? 1 : (!HUTS && HK && hTier === "rich" && storeysBase === 1) ? 2 : storeysBase;
        const color = pick.color != null ? pick.color : WOOD;
        // V2: numeric door side (see SIDE_IDX finding). Homes use the shared
        // clean glass shell; buildings.js deliberately normalizes the removed
        // residential/fortified punched-window archetypes to office glass.
        const sideArg = V2 && SIDE_IDX[lt.doorSide] != null ? SIDE_IDX[lt.doorSide] : lt.doorSide;
        // (a boarding house's street floor is rooms: they keep their back windows, buildings.js opts.backWindows)
        const baseOpts0 = isShop ? (/lodging|motel|hotel|casino/.test(pick.shopKind || inferShopKind(pick.name) || "") ? Object.assign({ backWindows: true }, pick.opts || { retail: true }) : pick.opts || { retail: true })
          /* A HOME HAS NO SHOP FRONT: a recipe's `retail` (the desert town's
             homesteads and shacks carried it) made every home on its street a
             shop, plate glass and a shop door under a brown fascia. A trailer
             is lower than a house (city/facades/trailer.js). */
          : Object.assign({}, pick.opts || (V2 ? { stairs: true } : { retail: true }), { retail: false, storefront: false, showroom: false }, TRAILER ? { fh: 2.8 } : null);
        // A TOWN THAT BUILDS IN ITS OWN MATERIAL (cfg.shopDress, a facade kit
        // style: Kesh builds in mud brick): its shops wear it wherever the
        // prefab named none. Every other town's one- and two-storey shops are
        // main street buildings (facades/mainstreet.js) in the town's own
        // flavour: a desert town's false fronts, a farm town's brick.
        const shopFlavor = comp ? comp.flavor : (CBZ.settlementFlavorOf ? CBZ.settlementFlavorOf(cfg) : "generic");
        const townStyle = cfg.shopDress && storeysBase <= 4 ? { style: cfg.shopDress }
          : storeys <= 2 && !baseOpts0.showroom && !baseOpts0.garageGround && CBZ.facadeDef && CBZ.facadeDef("mainstreet")
            ? { style: "mainstreet", flavor: shopFlavor } : null;
        /* A BLOCK OF FLATS IS NOT A HOUSE. Every home went through the house
           lot below, and the hotels on the resort's front, the tenements and
           the flats at Rivergate's gate, four to seven storeys on lots of
           22 x 20 to 30 x 24 m, were raised as towers of 12.5 x 11.5 m with a
           hedge round them: one room deep, a hotel's sign and its lights
           hanging in the air eleven metres beside it. From four storeys up
           it fills its lot like any other block, in brick where its recipe
           names nothing, with a hall and flats on every floor. */
        const BLOCK = !isShop && !HUTS && !TRAILER && !SHACK && storeys >= 4;
        const baseOpts = townStyle && isShop && baseOpts0.dress === undefined
          ? Object.assign({}, baseOpts0, { dress: townStyle })
          : BLOCK && baseOpts0.dress === undefined && CBZ.facadeDef && CBZ.facadeDef("brick")
            ? Object.assign({}, baseOpts0, { dress: { style: "brick" } }) : baseOpts0;
        // a law office stands by itself on its ground (city/lawoffice.js)
        const LAW = !!(isShop && baseOpts.dress && baseOpts.dress.style === "lawoffice");
        // its shell is painted in what that grammar builds this lot of (the
        // shop front's piers are the shell's own wall); the trade's colour
        // stays on the sign
        // (a drawn town has dealt its fronts already, sizes, colours and all: src/frontier/towns.js fronts())
        const FRONT = isShop && lt.front && baseOpts.dress === lt.front.dress ? lt.front : null;
        const shellColor = FRONT ? FRONT.wall : baseOpts.dress && baseOpts.dress.style === "mainstreet" && CBZ.mainstreetWall
          ? CBZ.mainstreetWall(lt.cx, lt.cz, shopFlavor) : LAW && baseOpts.dress && baseOpts.dress.body != null ? baseOpts.dress.body : color;
        /* THE SHELL FITS ITS FACADE ON ITS OWN LOT. A town lot is its parcel
           (the footway runs round the block outside it, the next lot abuts
           it), and the shell used to be the lot less 0.75 m a side whatever
           it wore: the facade kit's porches, terraces and flights (up to
           4-6 m deep) then ran out over the footway and into the street.
           buildings.js fitShell sizes the shell from the grammar's own depth
           (never under 8 m), and the parcel line is handed to makeBuilding as
           opts.reach, the fence that keeps any remainder on the lot. */
        /* A HOME IS A HOUSE ON A LOT (city/house_yard.js). It used to be the
           lot less 75 cm a side: a 14 x 14 m box shouldered against the next
           one, its front door on the footway. Now it stands back behind a
           front yard with side yards, beside a garage on the lot's centreline
           (where city/approach.js lays the driveway), and the land round it is
           dressed after the shell is built. Pure geometry: no rng draw. */
        const mansion = !isShop && !BLOCK && !SHACK && !TRAILER && storeys>=2 && CBZ.cityEstate?.lot(lt);
        const HLOT = !isShop && !BLOCK && CBZ.houseLot && !HUTS ? CBZ.houseLot.plan({
          cx: lt.cx, cz: lt.cz, w: lt.w, d: lt.d, nx: lt.door.nx, nz: lt.door.nz,
          want: mansion || (TRAILER ? { w: Math.min(16.0, (lt.door.nx ? lt.d : lt.w) - 2 * CBZ.houseLot.SIDE), d: 8.6 }
            : SHACK ? { w: 6.6, d: 5.6 }
            : { w: Math.min(hTier === "poor" ? 10.4 : hTier === "rich" ? 13.5 : 12.5, (lt.door.nx ? lt.d : lt.w) - 2 * CBZ.houseLot.SIDE),
              d: Math.min(hTier === "poor" ? 9.2 : 11.5, (lt.door.nx ? lt.w : lt.d) * (storeys >= 2 ? 0.6 : 0.55)) }),
          minW: TRAILER ? 11 : SHACK ? 6 : undefined,
          minD: TRAILER ? 8.4 : SHACK ? 5.2 : storeys >= 2 ? 9 : 8,
          // a poor street mostly parks on a bare drive; one with money builds a
          // double garage and keeps a garden behind the house
          garage: !SHACK && !TRAILER && storeys <= 3 && (hTier !== "poor" || (CBZ.hash01 ? CBZ.hash01(lt.cx, lt.cz, 0x9a8) : 0) < 0.4),
          garageW: hTier === "rich" ? CBZ.houseLot.GARAGE2 : undefined, tier: hTier,
          rear: hTier === "rich" && (lt.door.nx ? lt.w : lt.d) >= 24 ? 6.5 : undefined,
        }) : null;
        // a house (not a block that happens to stand on a house lot): its own
        // stair instead of a service core, a house grammar by who lives there.
        // Rural village homes (<= 2 storeys) ALSO get a real house floor plan
        // instead of falling into an apartment dresser on floor 0.
        const isHouse = !!((HLOT || (HUTS && storeys <= 2)) && HK && storeys <= 4);
        // Low-rise houses on the coast used the office curtain wall designed for ten floors.
        const estateStyle = mansion && isHouse && baseOpts.dress?.style;
        const hStyle = estateStyle ? (estateStyle==="intl" ? "terracevilla" : estateStyle)
          : !HUTS && isHouse && TRAILER && CBZ.facadeDef && CBZ.facadeDef("trailer") ? "trailer"
          : !HUTS && isHouse && HK.styleFor && !(pick.opts && pick.opts.dress !== undefined)
          ? HK.styleFor({ cx: lt.cx, cz: lt.cz, town: cfg.name, district: district, nx: lt.door.nx, nz: lt.door.nz, d: lt.door.nx ? lt.w : lt.d, hw: HLOT ? HLOT.hw : 0 }, storeys, hWealth) : null;
        /* SHOP FRONTS STAND SIDE BY SIDE. A shop in the row on Main Street
           runs from lot line to lot line less 15 cm a side, so the next
           shop's wall is 30 cm away: a street front, not boxes with alleys
           between them. Its depth is still fitted to its facade (the front
           and back setbacks its own grammar needs). */
        const ROW = isShop && lt.role === "shop" && !LAW;
        const fit = FRONT || (!HLOT && CBZ.cityFitShell ? CBZ.cityFitShell(lt.cx, lt.cz, lt.w, lt.d, 0.75, storeys,
          typeof sideArg === "number" ? sideArg : null, baseOpts) : null);
        let w = HLOT ? HLOT.w : Math.max(8, fit ? fit.w : lt.w - 1.5), d = HLOT ? HLOT.d : Math.max(8, fit ? fit.d : lt.d - 1.5);
        if (ROW) { if (lt.door.nz) w = lt.w - 0.3; else d = lt.d - 0.3; }
        const bx = HLOT ? HLOT.x : lt.cx, bz = HLOT ? HLOT.z : lt.cz;
        // the lot fence: a house's yards are its own margins (the plan keeps
        // them clear), so only a shell filling its parcel is fenced (a row
        // shop: by its front and back)
        const lotReach = HLOT ? -1 : FRONT ? FRONT.reach : ROW ? (lt.door.nz ? lt.d - d : lt.w - w) / 2 : Math.min(lt.w - w, lt.d - d) / 2;
        // (a boarding house's stair is its plan's, beside its corridor, as a
        //  house's is: no service core, whose slab hole the plan would not use)
        const lodgingPick = isShop && (pick.shopKind || inferShopKind(pick.name)) === "lodging";
        const shellOpts = (isHouse || lodgingPick) ? Object.assign({}, baseOpts, { stairs: false }, hStyle ? { dress: LAY && LAY.def && LAY.def.dying && hStyle === "trailer" ? { style: hStyle, worn: true } : { style: hStyle } } : null, !isHouse && lotReach > 0.05 ? { reach: lotReach } : null)
          : (lotReach > 0.05 ? Object.assign({}, baseOpts, { reach: lotReach }) : baseOpts);
        // a house of two storeys has a way out the back (city/house_plan.js says into which room)
        if (isHouse && HLOT && HK.backDoor && shellOpts.backDoor === undefined) {
          const bdr = HK.backDoor(w, d, storeys, typeof sideArg === "number" ? sideArg : lt.doorSide, bx, bz, shellOpts.fh, { cx: lt.cx, cz: lt.cz, town: cfg.name, wealth: hWealth, building: { name: pick.name } });
          if (bdr) shellOpts.backDoor = bdr;
        }
        // the door point: 1.6 m out from the door, wherever the house stands
        const doorPt = HLOT
          ? { x: bx + lt.door.nx * (HLOT.hd / 2 + 1.6), z: bz + lt.door.nz * (HLOT.hd / 2 + 1.6), nx: lt.door.nx, nz: lt.door.nz }
          : { x: lt.door.x + lt.door.nx * 1.6, z: lt.door.z + lt.door.nz * 1.6, nx: lt.door.nx, nz: lt.door.nz };
        // the shell this lot will raise, as cityMakeBuilding will raise it, for its far copy (city/metro.js BUILT): the wall's
        // own colour (buildings.js shellColorway), the roof its grammar has, its storeys
        const farOf = function () {
          const cw = CBZ.cityShellColorway ? CBZ.cityShellColorway(bx, bz, shellColor, shellOpts) : null;
          const rawCol = cw ? cw.color : shellColor;
          return { storeys: storeys, color: CBZ.cityGradeHex ? CBZ.cityGradeHex(rawCol) : rawCol,
            facade: cw ? cw.facade : "office", masonry: !!(cw && cw.masonry), isHouse: !!isHouse,
            roof: isHouse ? (HK.roofOf ? HK.roofOf(hStyle, bx, bz) : "gable") : FRONT ? FRONT.roof : "flat",
            style: hStyle || null, fh: (shellOpts && shellOpts.fh > 2.4 && shellOpts.fh < 8) ? +shellOpts.fh : 3.2,
            look: CBZ.cityShellSkin ? function () { return CBZ.cityShellSkin(bx, bz, w, d, storeys, typeof sideArg === "number" ? sideArg : lt.doorSide, shellColor, shellOpts); } : null };
        };
        if (PLAN) {
          // a fuel lot raises a filling station, not a shell (buildShell
          // below): no shell is planned, or its far copy would stand on the
          // forecourt for good, a painted box in front of the pumps
          // (it is still SAID: a `station` record holds the spot, so no
          // other far source can fill it either; city/metro.js BUILT)
          if (isShop && (pick.shopKind || inferShopKind(pick.name) || "food") === "gas" && stationFits(lt)) { planned.push({ x: lt.cx, z: lt.cz, station: true }); continue; }
          // the shell this lot will raise, as cityMakeBuilding will raise it
          // (its colour: buildings.js shellColorway, the shell's own answer)
          planned.push(Object.assign({ x: bx, z: bz, w: w, d: d, shop: isShop }, farOf()));
          continue;
        }
        // is this a commercial lot or a home? (zone default, prefab override)
        // CONTRACT: shops.js reads lot.kind DIRECTLY (no b.shop.kind fallback) and
        // the mainland sets lot.kind = the TRADE (buildings.js:4788). So a town
        // shop's lot.kind must be the real trade key (food/bank/bar/...), or its
        // counter menu won't open. Homes stay kind:"home". Without a shopKind a
        // shop defaults to a buyable 'food' diner — never a typeless lot.
        let sk = isShop ? (pick.shopKind || inferShopKind(pick.name) || "food") : null;
        /* A BANK HAS A VAULT. A shell too small for a strongroom (city/bank.js
           CBZ.cityVaultFits, the numbers cityVaultRoom refuses on) is not the
           bank: it trades as the general store, and the bank goes to the next
           shop shell down the street that can hold one. No rng draw. */
        if (isShop && CBZ.cityVaultFits) {
          const vaultOk = CBZ.cityVaultFits(w, d, 0.4, !!lt.door.nz);
          if (sk === "bank" && !vaultOk) { pendingBank = pendingBank || pick; pick = Object.assign({}, pick, { name: "General Store", shopKind: "hardware" }); sk = "hardware"; }
          else if (!deal && sk !== "bank" && pendingBank && vaultOk && !(anchorPlan && anchorPlan.has(lt)) && sk !== "casino") { pick = pendingBank; pendingBank = null; sk = "bank"; }
        }
        /* A FILLING STATION NEEDS ITS FORECOURT. A fuel pick on a lot too
           small for world/fuel_station.js's smallest was a shop shell with
           "Basin Filling Station" on the fascia and no pump anywhere. It
           trades as the general store. No rng draw. */
        if (isShop && sk === "gas" && CBZ.buildFuelStation && CBZ.FUEL_STATION_MIN && !stationFits(lt)) { pick = Object.assign({}, pick, { name: "General Store", shopKind: "hardware" }); sk = "hardware"; }
        /* EVERY SHOP IN A TOWN HAS ITS OWN NAME. A recipe dealt the same name
           onto several lots (six "TICKER ELECTRONICS" in Goldspire, two
           "General Store" where a bank or a pump would not fit): a repeat
           takes a name of its own (city/townplan.js variantName). No rng. */
        if (isShop && pick.name && TP && TP.variantName) {
          const key = String(pick.name).toLowerCase();
          if (shopNames[key]) {
            const nm = TP.variantName(String(pick.name), sk, cfg.name, shopFlavor0, shopNames, shopNames[key]);
            shopNames[key]++;
            pick = Object.assign({}, pick, { name: nm });
          }
          shopNames[String(pick.name).toLowerCase()] = shopNames[String(pick.name).toLowerCase()] || 1;
        }
        const kind = isShop ? sk : "home";
        /* THE LOT IS DATA NOW, THE BUILDING WHEN IT CAN BE SEEN. Everything a
           system asks of a town lot (its kind, door, shop, owner, home, where the
           vendor stands) is decided here, in the same order with the same draws
           as always (the shell never drew from the town rng). The shell, its
           counter, its furnished floors, its sign and canopy are one
           CBZ.sliceAt job over the parcel: with no streaming it runs right here
           exactly as before; in the streamed city a far parcel of a big town
           is built only when the player comes within sight of it (and goes
           with the town when the town is freed). */
        lt._foot = isShop && (pick.shopKind || inferShopKind(pick.name) || "food") === "gas" && stationFits(lt) ? null : [bx, bz, w, d];      // (a filling station takes its whole parcel)
        const lotRec = {
          cx: lt.cx, cz: lt.cz, w, d, kind, district,
          ring: lt.ring, zone: lt.zone, town: cfg.name,
          skylineStoreys: skylinePlan.get(lt) || null,
          building: { name: pick.name || "Building", sign: color, side: lt.doorSide, door: doorPt, shop: isShop, storeys: storeys },
          // the street this parcel fronts, as drawn: approach.js reads it to
          // stop its crossing at the footway (the kit owns the kerb) and to
          // leave the driveway to the painted lot ground
          street: HAS_KIT && !lt.fringe ? { footway: FOOTWAY, yLot: LOT_Y, ground: true } : { footway: 0, yLot: 0.03, rural: true },
        };
        if (HAS_KIT && !lt.fringe && HLOT && lt.door) {
          let bi = 0;
          while (bi + 1 < NXL && lt.cx > xLines[bi + 1]) bi++;
          let bj = 0;
          while (bj + 1 < NZL && lt.cz > zLines[bj + 1]) bj++;
          const tx = -lt.door.nz, tz = lt.door.nx;
          const dAt = isFinite(HLOT.driveAt) ? HLOT.driveAt : 0;
          const face = lt.door.nx ? (lt.door.nx > 0 ? "x+" : "x-") : (lt.door.nz > 0 ? "z+" : "z-");
          const at = lt.door.nx ? (lt.cz + tz * dAt) : (lt.cx + tx * dAt);
          const key = bi * NZL + bj;
          (townDriveways[key] || (townDriveways[key] = [])).push({
            face: face, at: at, half: HLOT.driveHalf || 1.6, flare: 1.1,
          });
        }
        // (a town whose shells wait for the player says what they will look like: without it a far shop stood in the colour of its
        //  sign and a house as a flat-roofed box, and both changed when one came near)
        lotRec.building.far = farOf();
        // (what its own grammar paints over that is known only once it is built, and is written down: src/frontier/far_walls.js)
        const seenAs = CBZ.farWalls && CBZ.farWalls[Math.round(bx) + "," + Math.round(bz)];
        if (seenAs && seenAs[0] === lotRec.building.far.color) { lotRec.building.far.color = seenAs[1]; lotRec.building.far.roof = seenAs[2]; lotRec.building.far.isHouse = seenAs[2] !== "flat" || lotRec.building.far.isHouse; }
        if (lt.fringe) lotRec.fringe = true;
        // the parcel the house stands on (the record's w, d are the shell's),
        // and who lives there
        if (HLOT) { lotRec.parcel = { w: lt.w, d: lt.d }; lotRec.wealth = hWealth; }
        if (HLOT && lt.fringe) fringeDrives.push({ lt: lt, at: isFinite(HLOT.driveAt) ? HLOT.driveAt : 0, half: HLOT.driveHalf || 1.6, front: HLOT.front || 6.5, garage: !!HLOT.garage });
        const bb = lotRec.building;
        // a fuel lot raises a filling station, not a shell: no far copy of a
        // shell may stand for it (city/metro.js BUILT reads this)
        if (isShop && sk === "gas" && stationFits(lt)) bb.fuelStation = true;
        if (lt.door) {
          const tx = -lt.door.nz, tz = lt.door.nx;
          const doorT = (lt.door.x - lt.cx) * tx + (lt.door.z - lt.cz) * tz;
          if (bb.fuelStation) keepFront(lt, 0, (lt.door.nz ? lt.w : lt.d) / 2, "forecourt");
          else keepFront(lt, doorT, 1.9, "door");
          // a shop's whole front is its sign's: no lamp stands across the face of it (a mast stood 2.4 m off a door, in every picture)
          if (isShop && !bb.fuelStation) keepFront(lt, doorT, Math.max(1.9, (lt.door.nz ? lt.w : lt.d) / 2 - 0.8), "front", 16);
          // and a side wall on a side street may be lettered (a garage's board, a painted advertisement): no mast before that either
          if (isShop && !bb.fuelStation && CBZ.cityWallAir) {
            const air = CBZ.cityWallAir(lots, lt, bx, bz, w, d), nz = lt.door.nz, deep = sk === "chop" ? 1e9 : 8;
            for (const s of nz ? [2, 3] : [0, 1]) {
              if (air(s) < 8) continue;
              const o = s % 2 ? 1 : -1, L = nz ? d : w, wall = (nz ? bx : bz) + o * (nz ? w : d) / 2, fr = (nz ? bz : bx) + (nz || lt.door.nx) * L / 2, bk = fr - (nz || lt.door.nx) * Math.min(deep, L);
              const n0 = Math.min(wall, wall + o * 7), n1 = Math.max(wall, wall + o * 7), t0 = Math.min(fr, bk), t1 = Math.max(fr, bk);
              frontKeep.push(nz ? { x0: n0, x1: n1, z0: t0, z1: t1, kind: "flank" } : { x0: t0, x1: t1, z0: n0, z1: n1, kind: "flank" });
            }
          }
          if (HLOT && isFinite(HLOT.driveAt)) keepFront(lt, HLOT.driveAt, (HLOT.driveHalf || 1.6) + 0.6, "drive");
        }
        // a house on a lot: where it stands and where its own drive runs
        // (city/approach.js lays the drive there instead of on the centreline)
        if (HLOT) { bb.x = bx; bb.z = bz; bb.w = w; bb.d = d; bb.driveAt = HLOT.driveAt; bb.driveHalf = HLOT.driveHalf; }
        if (isShop) {
          // T2 — a vendor STANDS at a counter just inside the door (mirror
          // buildings.js vsx/vsz: a couple metres in from the door face) and the
          // lot carries a REAL shop record Zillow/shops/peds-staffing consume.
          // (behind where the plain counter will stand, below: 2.8 m off the back wall and he 1.2 behind it. It said 2.6 off the
          // shorter side: the middle of the counter)
          const ins = (lt.door.nx ? w : d) / 2 - 1.6;
          bb.vendorSpot = { x: lt.cx - lt.door.nx * ins, z: lt.cz - lt.door.nz * ins, face: Math.atan2(lt.door.nx, lt.door.nz) };
          bb.shop = { kind: sk, name: pick.name || "Shop", sign: color };
          // (nobody buys a sheriff's office or the port authority: city/zillow.js)
          const office = CBZ.shopTradeOf && CBZ.shopTradeOf(sk, pick.name); if (office && office.desk) lotRec.private = true;
          // trade-specific flags shops.js / careers feature-detect on the building
          if (sk === "gas") bb.gas = true;
          if (sk === "carlot") bb.carlot = true;
          if (sk === "hospital") bb.hospital = true;
          if (sk === "realtor") bb.realtor = true;
          stampShopOwner(bb, sk, storeys);
        } else {
          // cheap MICRO-unit home so a town resident can actually afford one;
          // listed:false → off the buy-ladder by default, but still a real home
          // with a landlord float whose owner getter flips on home.owned (T2).
          bb.home = { tier: 0, name: pick.name || "Home", price: 0, rent: pick.rent != null ? pick.rent : 90, listed: false, owned: false, floorY: 0, door: doorPt };
          if (mansion && HLOT) {
            const area = Math.round(w * d * storeys), address = CBZ.facadeOpenings?.houseNumber?.(bx, bz, sideArg);
            lotRec.streetAddress = (address ? address + " " : "") + lt.street + ", " + cfg.name;
            Object.assign(bb.home, { tier: 5, listed: true, price: 500 * Math.round((32000 + 110 * area) / 500),
              sqft: Math.round(area * 10.76), blurb: "Private estate on " + lt.street + " in " + cfg.name + "." });
          }
          stampHomeOwner(bb, storeys);
        }
        const buildShell = function* (late) {
          if (lotRec.demolished || (CBZ.isBuildingDown && CBZ.isBuildingDown(lotRec, bb))) return;
          const ltY = lt.fringe ? 0.03 : LOT_Y;
          let b = null;
          // A TOWN'S FUEL SHOP IS A FILLING STATION (world/fuel_station.js, the
          // one builder every forecourt in the game comes from, laid out to this
          // lot): the canopy and the pumps in front, the store across the back,
          // the price sign at the corner. It was a shop shell with a glass
          // front and no pump anywhere. The shop keeps its counter and clerk
          // (the station's), and city/fuel.js finds the pumps by its door.
          if (sk === "gas" && stationFits(lt)) {
            const fr = lt.door.nz ? lt.w : lt.d, dp = lt.door.nz ? lt.d : lt.w;
            {
              let st = null;
              try {
                st = CBZ.buildFuelStation({ parent: root, x: lt.cx, z: lt.cz, y: LOT_Y, rotY: Math.atan2(-lt.door.nx, -lt.door.nz),
                  frontage: fr - 0.4, depth: dp - 0.4, deck: 0.05, walkRise: 0.15, apron: 0, realGoods: true });
              } catch (e) { st = null; if (window.console) console.warn("[town fuel]", e); }
              if (st) {
                bb.door = st.door; bb.vendorSpot = st.vendor; bb.gas = true; bb.station = st.group; bb.stationRec = st.stationRec; if (st.stationRec) st.stationRec.lot = lotRec;
                // its shelves are real goods, its safe a real safe (city/buildings.js)
                if (CBZ.cityStationShopFloor) CBZ.cityStationShopFloor(lotRec, st);
                // (its shelves, whenever the station stands: see the shop's below)
                if (CBZ.storeGoodsPlan) CBZ.storeGoodsPlan(lotRec);
                return;
              }
            }
          }
          // a one-storey car dealer or chop shop wears what it is (city/facades/
          // commercial.js); the automatic pick cannot tell them from a fuel depot
          const tradeDress = isShop && storeys < 2 && shellOpts && shellOpts.showroom && !shellOpts.dress && (sk === "carlot" || sk === "chop")
            ? Object.assign({}, shellOpts, { dress: { style: sk === "chop" ? "garage" : "showroom", accent: color } }) : shellOpts;
          // a way out the back where the shop's floor leads to one (city/shopplans.js); a law office has its own
          const rear = V2 && isShop && !LAW && !pick.civic && (TOWN_FIT[sk] || PLANNED_TRADES[sk]) && CBZ.shopPlans && shellOpts.backDoor === undefined
            ? { backDoor: function (q) {
                // (behind most shops lies 0.75 m of their own ground: enough where the next thing is a lane or another shop's back,
                // not where it is the fence of somebody's garden, which stands on the line: 14 doors opened onto a fence)
                const D = lt.door, own = (D.nx ? lt.w - w : lt.d - d) / 2;
                if (own < 1.2 && lots.some(function (o) {
                  if (o === lt) return false;
                  const pk = LAY ? o.pick : deal && deal.assign ? deal.assign.get(o) : null;
                  if ((pk && pk.lotKind || (o.zone === "residential" ? "home" : "shop")) !== "home") return false;
                  const back = D.nx ? (lt.cx - o.cx) * D.nx - (lt.w + o.w) / 2 : (lt.cz - o.cz) * D.nz - (lt.d + o.d) / 2, side = D.nx ? Math.abs(lt.cz - o.cz) - (lt.d + o.d) / 2 : Math.abs(lt.cx - o.cx) - (lt.w + o.w) / 2;
                  return Math.abs(back) < 1.5 && side < -0.5;
                })) return null;
                return CBZ.shopPlans.rear(sk, q, true);
              } } : null;
          // (what the shell is told of its neighbours, and that its name goes over its door)
          try { b = yield* mkSteps(root, bx, bz, w, d, storeys, shellColor, sideArg, Object.assign({}, tradeDress, rear, { nameOver: !!(isShop && pick.name && !pick.civic), watched: isShop && !!CBZ.cctvGuards && CBZ.cctvGuards(sk), wallAir: CBZ.cityWallAir ? CBZ.cityWallAir(lots, lt, bx, bz, w, d) : undefined })); } catch (e) { b = null; }
          if (!b) return;
          // the shell's record under the data decided above (which wins, as the
          // object spread used to make it).
          // A PARCEL THE STREAMER FREED AND BUILT AGAIN is a new shell on the
          // same record: only the data decided above (and what other systems
          // wrote that the shell does not carry) wins over it. Keeping every
          // key kept the FIRST shell's group, lbox and colliders, so the house
          // plan drew its walls, doors and stair into the shell that had gone,
          // and a house you came back to was an empty box.
          if (!bb._lotKeys) Object.defineProperty(bb, "_lotKeys", { value: Object.keys(bb), enumerable: false });
          const keep = {};
          for (const k in bb) if (bb._lotKeys.indexOf(k) >= 0 || !(k in b)) keep[k] = bb[k];
          Object.assign(bb, b, keep);
          bb.storeys = b.storeys != null ? b.storeys : storeys;
          /* A BOARDING HOUSE IS ROOMS TO LET (city/lodging.js): planned the
             way city/house_plan.js plans an inn, every floor (a corridor from
             the street door, the office by the door with its counter in a
             hatch, rooms off both sides with their own shower rooms, a stair),
             furnished by the house fit-out, the landlady behind the hatch. A
             shell too narrow for that keeps the plain counter below. */
          let lodged = false;
          if (isShop && sk === "lodging" && CBZ.cityHouse && CBZ.cityLodgingDesk && bb.lbox) {
            let probe = null;
            try { probe = CBZ.cityHouse.plan(bb, lotRec); } catch (e) { probe = null; }
            if (probe && probe.use === "inn") {
              try { CBZ.cityHouse.furnish(bb, lotRec); } catch (e) { if (window.console) console.warn("[boarding house]", e); }
              const desk = CBZ.cityLodgingDesk(bb);
              if (desk) { bb.vendorSpot = desk; lodged = true; }
            }
          }
          // a law office's rooms are its own (city/lawoffice.js), not a shop's
          if (LAW && CBZ.lawOffice) { try { lodged = CBZ.lawOffice.install(b, bb, lotRec, pick.name); } catch (e) { if (window.console) console.warn("[law office]", e); } }
          if (isShop && !lodged) {
            // V2 — NO HOLLOW SHELLS: a real sales counter just inside the back
            // wall (buildings.js's mainland counter math, slid clear of the stair
            // core the shell reserved) + the full trade-specific interior dresser + dressed
            // upper floors. Town shops were bare boxes before this.
            if (V2 && b.lbox && sk !== "bank") {
              const inx = -lt.door.nx, inz = -lt.door.nz;              // inward unit
              let ccx = inx * (w / 2 - 2.8), ccz = inz * (d / 2 - 2.8);
              let cw = inx ? 0.8 : Math.min(w - 2, 4.5);
              const cdp = inz ? 0.8 : Math.min(d - 2, 4.5);
              let cdp2 = cdp;
              /* THE VALUABLES TRADES ARE THE SAME SHOP AS GANG CITY'S. A town's
                 gun shop, pawnbroker, outfitter and jeweller were a brown
                 counter box in an empty shell: the real fittings were built for
                 the one downtown shop of each trade. They take the same room
                 plan now (city/gunstore.js CBZ.shopRoomPlan, b.townShop: sized
                 to this shell), the partitions and back of house city/
                 shopplans.js stands, and their trade's own file fits the room
                 (gunstore.js, pawnshop.js, clothingstore.js, jewelry.js make a
                 store for every lot of the trade). A shell too small for the
                 room keeps the plain counter. */
              let roomPlan = null;
              // (a hatter's or a bootmaker's goods are not the outfitter's racks: city/trades.js `shelved`)
              const trade = CBZ.shopTradeOf ? CBZ.shopTradeOf(sk, pick.name) : null;
              const sellsNothing = !!(trade && trade.stock && !trade.stock.length);      // (a bail bondsman is an office, not a pawn shop)
              if (PLANNED_TRADES[sk] && !(trade && (trade.shelved || sellsNothing)) && CBZ.shopRoomPlan && CBZ.shopPlans) {
                b.townShop = true;
                if (sk === "security") { b.secVariant = secVariant(pick.name); bb.secVariant = b.secVariant; }
                try { roomPlan = CBZ.shopRoomPlan(b, sk); } catch (e) { roomPlan = null; }
              }
              if (roomPlan) ({ ccx, ccz, cw, cd: cdp2 } = roomPlan.counterBox);
              else if (CBZ.cityFitCounter) ({ ccx, ccz, cw, cd: cdp2 } = CBZ.cityFitCounter(b, inx, ccx, ccz, cw, cdp));
              /* A CASINO'S CAGE STANDS BESIDE ITS COUNT ROOM, NOT IN IT.
                 city/casino.js builds the count room against the back wall
                 2 m off the middle (on the side its hash picks) and dresses
                 this counter as the cashier's cage: the back-wall counter in
                 the middle stood half inside that strongroom. It goes on the
                 other side of the room's door, a metre clear of its wall. */
              if (sk === "casino") {
                const along = Math.abs(inx) > 0.5, tx = -inz, tz = inx;
                const hTan = (along ? d : w) / 2 - (b.wt != null ? b.wt : 0.3);
                const s = h01(lt.cx, lt.cz, "cntlat") < 0.5 ? -1 : 1;
                const L = Math.min(4.5, hTan - 2.2 - 0.6);
                if (L >= 2.2) {
                  const lat = -s * (2.2 + L / 2), dep = (along ? w : d) / 2 - 2.8;
                  ccx = inx * dep + tx * lat; ccz = inz * dep + tz * lat;
                  cw = along ? 0.8 : L; cdp2 = along ? L : 0.8;
                }
              }
              const drawCounter = function () {
                return b.lbox(ccx, 0.6, ccz, cw, 1.2, cdp2, 0x6b4a2a, { solid: true });
              };
              // (the gun shop's glass display counter is gunstore.js's)
              if (!(roomPlan && sk === "guns")) {
                if (CBZ.interiorBounded) CBZ.interiorBounded(b, drawCounter, "town-counter");
                else drawCounter();
              }
              const sox = b.ox != null ? b.ox : lt.cx, soz = b.oz != null ? b.oz : lt.cz;
              if (roomPlan) {
                b.shopPlan = roomPlan; bb.shopPlan = roomPlan; bb.townShop = true;
                try {
                  if (sk !== "guns") CBZ.shopPlans.walls(b, roomPlan);
                  CBZ.shopPlans.backOfHouse(b, roomPlan);
                } catch (e) { if (window.console) console.warn("[town shop plan]", e); }
                // what the trade's file stands the shop on, as buildings.js stamps Gang City's
                if (sk === "guns") bb.gunstore = roomPlan.descriptor(sox, soz, pick.name || "Gun Store");
                if (sk === "jewelry") bb.jewelry = CBZ.shopPlans.jewelry(roomPlan, sox, soz, pick.name || "Jeweler");
              }
              // vendor stands BEHIND the real counter (replaces the estimate above)
              bb.vendorSpot = { x: lt.cx + ccx + inx * 1.2, z: lt.cz + ccz + inz * 1.2, face: Math.atan2(lt.door.nx, lt.door.nz) };
              // some trades keep a real safe behind it (city/buildings.js)
              if (CBZ.cityStoreSafeBehindCounter) { try { CBZ.cityStoreSafeBehindCounter(b, lotRec, sk, { nx: inx, nz: inz }, ccx, ccz, cw, cdp2); } catch (e) {} }
              // the jeweller's, the pawnbroker's and the security firm's safe: in
              // the back room, in the corner away from its door, facing the room
              // (the gun shop stands its own)
              if (roomPlan && (sk === "jewelry" || sk === "pawn" || sk === "security") && CBZ.cityStoreSafeSite && b.group) {
                const sU = roomPlan.ua + 0.5, sV = roomPlan.SD + roomPlan.T + roomPlan.BD - 0.55;
                const gy0 = (Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
                try { CBZ.cityStoreSafeSite(lotRec, { parent: b.group, lx: roomPlan.lx(sU, sV), ly: gy0 + 0.06, lz: roomPlan.lz(sU, sV), yaw: roomPlan.yaw(1, 0), grade: "office" }); } catch (e) {}
              }
              yield;
              if (CBZ.cityFurnishInterior) { try { CBZ.cityFurnishInterior(b, sk, { nx: inx, nz: inz }); } catch (e) {} }
              // THE FIT-OUT learns what this ground floor is, as the mainland's
              // shops tell it (buildings.js): the counter clad, the floor and
              // ceiling finished, the stockroom, and for the everyday trades
              // their working rooms (city/fitout_trades.js). Town shops were a
              // brown box on a bare slab under a raw ceiling without it.
              if ((TOWN_FIT[sk] || roomPlan || (trade && (trade.shelved || sellsNothing))) && CBZ.fitoutDeclare && b.localDoor) {
                try {
                  CBZ.fitoutDeclare(b, 0, "shop", CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b, 0) : null,
                    { kind: sk, name: pick.name, town: true, counter: { x: ccx, z: ccz, w: cw, d: cdp2 }, door: b.localDoor, flags: { retail: true } });
                } catch (e) {}
              }
              yield;
              // a tower over a shop has a lift (city/elevators.js raises it when
              // somebody comes near): its place is fixed now, counter known, so
              // the flats below are planned round its landing, not over it
              if (CBZ.cityLiftPick && (b.storeys || storeys) >= 5) { try { CBZ.cityLiftPick(bb); } catch (e) {} }
              if (CBZ.cityFurnishApartment) {
                const fh = b.FH || 3.2;
                for (let k = 1; k < (b.storeys || storeys); k++) {
                  yield; try { CBZ.cityFurnishApartment(b, k * fh, (((lt.cx | 0) * 7 + (lt.cz | 0)) ^ k) & 0x7fffffff); } catch (e) {}
                }
              }
            }
          } else if (isHouse && bb.lbox) {
            // A HOUSE: its own floor plan (hall, living room, kitchen,
            // bedrooms, bathroom, a stair where it has an upstairs), room
            // doors, and the "house" fit-out on every floor
            // (city/house_plan.js + city/fitout_house.js)
            yield;
            try { HK.furnish(bb, lotRec); } catch (e) { if (window.console) console.warn("[town house]", e); }
          } else if (!isShop && V2 && CBZ.cityFurnishApartment) {
            // V2 — a LIVED-IN home: every storey dressed as a real flat, which
            // auto-registers sleepable beds/sittable seats (propRegisterBed/Seat
            // → the generic "Sleep til morning"/sit prompts). Minecraft-village
            // rule: a house is a place with a bed, not a decorated box.
            const fh = b.FH || 3.2;
            for (let k = 0; k < (b.storeys || storeys); k++) {
              yield; try { CBZ.cityFurnishApartment(b, k * fh, (((lt.cx | 0) + (lt.cz | 0) * 3) ^ (k * 7)) & 0x7fffffff); } catch (e) {}
            }
          }
          // the house's land: garage wing, walk, front hedge or fence, back
          // fence, shrubs, mailbox (city/house_yard.js)
          yield;
          if (HLOT) { try { const yr = CBZ.houseLot.dress(root, Object.assign({}, HLOT, { y: ltY, storeys: bb.storeys, tier: hTier, wealth: hWealth, lot: lotRec })); if (yr) { lotRec._yard = yr; bb._yard = yr; } } catch (e) { if (window.console) console.warn("[house lot]", e); } }
          // the shop's front: fascia, painted name, awning (one maker, the mainland's)
          // (a building of state wears its own grammar's entrance: no shop
          // fascia, no canvas awning on a parliament)
          yield;
          if (isShop && pick.name && CBZ.cityShopFront && !pick.civic) CBZ.cityShopFront(b, sideArg, w, d, color, pick.name, sk);
          if (isShop && !pick.civic && !LAW) shopCanopy(lt, w, d, sk, b);
          // a late parcel's canopy is merged with it (the town's merge ran long
          // ago). A shop's shelves are planned when its shell stands
          // (city/storegoods.js): a late one, and one that stood after the
          // store pass at once, in a town made with the player already in it
          // (a spawn, a fast travel). That one was never planned, and its
          // trade's stock went over the counter: FEED & SEED, Brandt Crossing.
          // (Before the pass has run for this city, the pass plans it.)
          yield;
          if (late) flushCanopies();
          if (isShop && CBZ.storeGoodsPlan) CBZ.storeGoodsPlan(lotRec);
          // a casino shell that landed after the order-90 dress pass (a town
          // built when you came near it lands its shells after the pass too,
          // without being "late": city/casino.js tells which)
          yield;
          if (late && kind === "casino" && CBZ.dressCasino) CBZ.dressCasino(root, lotRec);
          else if (kind === "casino" && CBZ.dressCasinoLanded) CBZ.dressCasinoLanded(root, lotRec);
          // a bank shell that landed after the order-90 pass: its strongroom, teller line and staff (city/bank.js)
          yield;
          if (late && kind === "bank" && CBZ.cityBankDress) CBZ.cityBankDress(lotRec);
        };
        plannedLots.push({ lt: lt, lotRec: lotRec, w: w, d: d, buildShell: buildShell });
        // T1 — expose to the REAL arena arrays so Zillow/shops/careers/vendor
        // staffing/minimap all see the town's lots (guarded; A may be null in a
        // headless build, in which case the descriptor still returns the lot).
        if (A) {
          (A.lots = A.lots || []).push(lotRec);
          if (isShop) (A.shopLots = A.shopLots || []).push(lotRec);
          else (A.homeLots = A.homeLots || []).push(lotRec);
        }
        filled.push(lotRec);
        lt._rec = lotRec;
      } else if (pick.asset && CBZ.assets && CBZ.assets.has && CBZ.assets.has(pick.asset)) {
        if (PLAN) {
          // Consume the exact same rng() draws as live build so subsequent
          // mud-brick shops/houses in villages stay stream-aligned.
          if (pick.rot == null) rng();
          const assetDraws = (pick.asset === "hut_round" || pick.asset === "hut_square" || pick.asset === "shack_lean") ? 2
            : pick.asset === "stall_market" ? 1 : 0;
          for (let d = 0; d < assetDraws; d++) rng();
          continue;
        }
        // X5 FINDING: this used to route through P.placeAsset (respects
        // occupancy) — but step 3 above ALREADY reserved this exact lot's
        // full rect via reserveRect(), so placeAsset's own isFree() check
        // (scanning the SAME reservation hash) sees every candidate point,
        // including the lot centre, as already occupied and silently places
        // nothing — every time, for any asset prefab. No existing recipe
        // ever used the asset-prefab path (grep citytemplates.js), so this
        // never surfaced until city/villagekit.js (X5) became its first
        // caller. The lot is, by construction (non-overlapping recursive
        // subdivision — see step 3), already this prop's EXCLUSIVE ground:
        // no second occupancy check is needed. Build it directly — the same
        // geometry + collider math placeAsset uses, minus the redundant,
        // self-conflicting reserve/isFree dance.
        const def = CBZ.assets.get(pick.asset);
        if (def) {
          try {
            // V2: QUANTIZE prop facing to 90° multiples (one rng() draw either
            // way — draw count unchanged, so determinism holds). This keeps
            // enterable-hut wall AABBs axis-aligned with the hut mesh (their
            // doorway gap follows this quantized facing). V2 off → the original
            // free rotation, byte-identical.
            const rot0 = pick.rot != null ? pick.rot
              : (V2 ? (Math.floor(rng() * 4) * Math.PI / 2) : rng() * Math.PI * 2);
            // A VILLAGE HUT'S DOOR FACES THE LANE (a stall's counter, the
            // well's windlass with them): their front is local -Z, and the
            // dealt quarter turn stood half of them with their doors to the
            // neighbour's back wall. The draw above is still taken.
            const rot = (def.zone === "village" && pick.rot == null && lt.door) ? Math.atan2(-lt.door.nx, -lt.door.nz) : rot0;
            const scale = pick.scale || 1;
            const grp = new THREE.Group();
            def.build({ group: grp, x: lt.cx, z: lt.cz, rot, rng, scale });
            grp.position.set(lt.cx, def.y0 || 0, lt.cz);
            grp.rotation.y = rot;
            grp.scale.set(scale, scale, scale);
            grp.updateMatrix(); grp.matrixAutoUpdate = false;
            root.add(grp);
            lt._yard = true;                                 // a swept yard round it (ruralGround)
            lt._asset = pick.asset;
            if (!def.noCollide && CBZ.colliders) {
              const fp = CBZ.assets.rotatedFootprint(def, rot);
              CBZ.colliders.push({ minX: lt.cx - fp.hx, maxX: lt.cx + fp.hx, minZ: lt.cz - fp.hz, maxZ: lt.cz + fp.hz, y0: def.y0 || 0, y1: def.y1 == null ? 30 : def.y1, ref: grp });
            }
          } catch (e) {}
        }
      }
    }
    /* A PLAN SAYS WHERE NOTHING STANDS, too: the green and the plots nobody
       was dealt. The recorded world (city/slice_manifest.js) remembers the
       town as it was when it was recorded, and where the new plan had no
       building to say "mine" it stood the old one up: a house nobody built on
       Lowport's green, that one walks through. (city/metro.js BUILT) */
    if (PLAN) {
      if (deal) for (const lt of lots) if (lt === deal.green || (deal.assign && !deal.assign.has(lt))) planned.push({ x: lt.cx, z: lt.cz, w: lt.w - 1, d: lt.d - 1, empty: true });
      if (FR && CBZ.townKit) { const fl = String((comp && comp.flavor) || ""); planned.trees = { key: edgeKey, y: 0.03, list: edgeTrees(fl), conifer: fl === "snow" }; }
      return planned;
    }
    if (HAS_KIT) {
      const baseV = townRoads.find(function (r) { return r.vertical && !r.main; }) || townRoads.find(function (r) { return r.vertical; }) || townRoads[0];
      const baseH = townRoads.find(function (r) { return !r.vertical && !r.main; }) || townRoads.find(function (r) { return !r.vertical; }) || townRoads[0];
      try {
        kit = CBZ.streetKit.build({
          root, name: "town", surfaceName: "town-street-surface",
          xLines, zLines, ROAD: SP ? SP.SIDE_W : ROAD, xWidths: xW, zWidths: zW,
          xSeg: SP ? SP.xSeg : undefined, zSeg: SP ? SP.zSeg : undefined,
          xLanes: xW.map(lanesFor), zLanes: zW.map(lanesFor),
          laneW: 3.6, lanesPerDir: lanesFor(SP ? SP.SIDE_W : ROAD), footway: FOOTWAY,
          cornerR: CBZ.roadCornerRadius ? CBZ.roadCornerRadius(baseV, baseH, FOOTWAY) : 4.5,
          apron: 0,
          sharedMaterial: true, driveways: townDriveways,
        });
      } catch (e) { try { console.error("[towngen] street kit", cfg.name, e); } catch (e2) {} kit = null; }
      if (kit && CBZ.roadJoins) CBZ.roadJoins.late();          // (built long after the highways, on a phone: they meet it now)
    }
    if (!kit && !PLAN) {
      const LITE = CBZ.facadeLite ? CBZ.facadeLite() : false, STEP = LITE ? 5 : 2.5;
      const DIRT = mixHex(pal.road != null ? pal.road : 0x5a4f3e, 0, 0.45);
      const trackG = [], fringeG = [];
      if (LAY && LAY.ground) { /* its own (cfg.layout.ground: src/frontier/land.js townGround) */ }
      else if (VP) for (const L of VP.lanes) {
        trackG.push(polyTrackGeo(L.pts, L.half, SHEET[1], 0x71a));
        fringeG.push(polyTrackGeo(L.pts, L.half + 1.3, SHEET[0], 0x71b));
      }
      else for (const s of townRoads) {
        const half = Math.min(s.w / 2, 3.75);
        trackG.push(trackGeo(s, half, SHEET[1], 0x71a, STEP));
        fringeG.push(trackGeo(s, half + 1.3, SHEET[0], 0x71b, STEP));
      }
      mergeAdd(root, fringeG, layerMat(pal.edge != null ? pal.edge : mixHex(DIRT, 0x3d4622, 0.55), 1), { receive: true });
      mergeAdd(root, trackG, layerMat(DIRT, 2), { receive: true });
      for (const s of townRoads) { s.footway = 0; s.rural = true; }
    }
    LOT_Y = kit ? kit.profile.yLot : 0.03;
    for (const pl of plannedLots) {
      if (kit && !pl.lt.fringe) pl.lotRec.street = { footway: FOOTWAY, yLot: LOT_Y, ground: true };
      else if (!kit) pl.lotRec.street = { footway: 0, yLot: 0.03, rural: true };
    }
    /* A PARCEL IS A SHOP, OR IN A DRAWN TOWN (cfg.layout) UP TO FOUR NEIGHBOURS.
       What a parcel leaves over after its merge (the window trim, the panes, the
       house numbers, the loose dressing) is one set of draws a parcel, whatever is
       in it: at Rivergate's exchange 130 of a phone's 591 draws, one set a shop.
       Shops side by side on one street are raised as one job in steps
       (core/citystream.js: a shop a frame, all of them in the scene at once). */
    const parcels = [];
    for (const pl of plannedLots) {
      const hw = pl.w / 2 + 6, hd = pl.d / 2 + 6, r = { minX: pl.lt.cx - hw, maxX: pl.lt.cx + hw, minZ: pl.lt.cz - hd, maxZ: pl.lt.cz + hd };
      pl.lateShell = false;
      let put = null;
      if (LAY && pl.lt.street) for (const q of parcels) {
        if (q.lots.length > 3 || q.street !== pl.lt.street || q.side !== pl.lt.doorSide) continue;
        const u = { minX: Math.min(q.rect.minX, r.minX), maxX: Math.max(q.rect.maxX, r.maxX), minZ: Math.min(q.rect.minZ, r.minZ), maxZ: Math.max(q.rect.maxZ, r.maxZ) };
        if (u.maxX - u.minX > 104 || u.maxZ - u.minZ > 104 || Math.min(u.maxX - u.minX, u.maxZ - u.minZ) > 52) continue;      // (a row, not a quarter of the town)
        q.rect = u; q.lots.push(pl); put = q; break;
      }
      if (!put) parcels.push({ rect: r, lots: [pl], street: pl.lt.street, side: pl.lt.doorSide });
    }
    for (const q of parcels) {
      // (a shell a few milliseconds at a time, and what stands in it a room at a time: a bank was 66 ms in one frame, a shop 31)
      const steps = function* () {
        for (const pl of q.lots) {
          const it = pl.buildShell(pl.lateShell);
          for (let t0 = performance.now(); !it.next().done;) if (performance.now() - t0 > 3) { yield; t0 = performance.now(); }
          yield;
        }
      };
      const fns = [function () { const it = steps(); while (!it.next().done) {} }];
      if (CBZ.sliceAt) CBZ.sliceAt(q.rect, fns[0], { name: "town lot " + (cfg.name || ""), gen: steps, see: q.lots.some(function (pl) { return pl.lotRec.building && pl.lotRec.building.fuelStation; }) });      // (a filling station has no far copy: it stands out to the haze)
      else for (const f of fns) f();
      for (const pl of q.lots) pl.lateShell = true;
    }
    flushCanopies();

    // =====================================================================
    //  5) THE TOWN SQUARE — the nav anchor. A paved/sand pad + a central
    //     landmark (fountain/well/flagpole) + benches + the town-name sign.
    // =====================================================================
    let square = null;
    // (a planned town's green is the lot the deal kept for it on Main Street:
    // a lot is already inside the footway)
    if (deal && deal.green) { const g = deal.green; squareCell = { bx: g.cx, bz: g.cz, w: g.w, d: g.d, lot: g }; }
    if (squareCell && squareCell.bx != null) {
      const sx = squareCell.bx, sz = squareCell.bz, sw = squareCell.w, sd = squareCell.d;
      const SQI = squareCell.lot ? 0 : FOOTWAY * 2;
      // On a kerbed town the square is the block's own lot pad inside its
      // footway, painted as a small park (lawn quarters, gravel paths, a paved
      // round at the landmark) by city/cityground.js; a dirt village keeps a
      // swept plaza sheet.
      const Y0 = kit ? LOT_Y : SHEET[2];
      const inW = kit ? sw - SQI : sw - 3, inD = kit ? sd - SQI : sd - 3;
      // (a village's: beaten earth, its edge worn round, not a ruled sheet)
      if (!kit) mergeAdd(root, [blobGeo(sx, sz, inW / 2 + 1, inD / 2 + 1, SHEET[2], 0x71c, 22)], layerMat(mixHex(pal.plaza != null ? pal.plaza : SIDEWALK, 0, 0.4), 3), { receive: true });
      reserveRect({ minX: sx - sw / 2, maxX: sx + sw / 2, minZ: sz - sd / 2, maxZ: sz + sd / 2 });
      // central landmark — a stone WELL (cylinder base + low ring) by default,
      // or a flagpole if the recipe asks. Decor with a thin collider.
      if (cfg.squarePrefab === "flagpole") {
        // a real pole with the nation's flag on it (city/flags.js), not a bare post
        if (CBZ.flags) CBZ.flags.pole(root, { x: sx, y: Y0, z: sz, height: 9, base: true });
        solid(sx, sz, 0.6, 0.6, 9);
      } else if (cfg.squarePrefab === "fountain") {
        townFountain(root, sx, Y0, sz, pal.stone != null ? pal.stone : 0xc2a97c);
        solid(sx, sz, 4.0, 4.0, Y0 + 0.62);
      } else if (cfg.squarePrefab === "anchor") {
        townAnchor(root, sx, Y0, sz, pal.stone != null ? pal.stone : 0x8b8f92, WOOD);
        solid(sx, sz, 2.4, 2.4, Y0 + 3.4);
      } else {
        townWell(root, sx, Y0, sz, pal.stone != null ? pal.stone : 0x9a8d72, WOOD);
        solid(sx, sz, 2.4, 2.4, Y0 + 1.0);              // the drum (posts and roof stand over it)
      }
      // benches around the square, facing the landmark. On the park square
      // they sit beside the four paths, where cityground wears the turf bald
      // at a bench (its own bench spots), not floating over a lawn. The bench
      // is the street kit's (city/props.js kerbKit: cast-iron standards, four
      // seat slats, three back slats), the same one Gang City's parks seat
      // people on; the old one was a 2.2 x 0.4 x 0.6 plank.
      const bo = Math.min(inW, inD) * 0.23, off = Math.min(sw, sd) / 2 - 4;
      const benchAt = kit
        ? [[1, 0], [-1, 0], [0, 1], [0, -1]].map(function (q) { return [q[0] * bo + (q[0] === 0 ? 2 : 0), q[1] * bo + (q[1] === 0 ? 2 : 0), q]; })
        : [[0, -off, [0, -1]], [0, off, [0, 1]], [-off, 0, [-1, 0]], [off, 0, [1, 0]]];
      const KK = CBZ.kerbKit ? (function () { try { return CBZ.kerbKit(); } catch (e) { return null; } })() : null;
      const VCM = CBZ.streetHW && CBZ.streetHW.hardwareMaterial ? CBZ.streetHW.hardwareMaterial(false) : null;
      const benchGeos = [];
      const oldIM = (KK && KK.bench && VCM) ? null : new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 0.4, 0.6), cmat(WOOD), 4);
      const dummy = new THREE.Object3D();
      benchAt.forEach(function (c, i) {
        const bx = sx + c[0], bz = sz + c[1];
        const q = c[2];
        const face = Math.atan2(-q[0], -q[1]);          // bench +z (the sitter's front) toward the landmark
        const across = q[0] !== 0;                       // the bench's length runs along z
        if (!oldIM) {
          for (const pt of KK.bench.parts) {
            const g = pt.geo.clone();
            g.rotateY(face); g.translate(bx, Y0 + 0.012, bz);
            benchGeos.push(g);
          }
          const seatReg = CBZ.propRegisterSeat || CBZ.roomSeatAnchor;
          if (seatReg) {
            const tx = Math.cos(face), tz = -Math.sin(face);
            for (const l of [-0.6, 0, 0.6]) { try { seatReg(bx + tx * l, Y0 + 0.012, bz + tz * l, face, "bench", null, { cushion: 0.46, floorBelow: 0 }); } catch (e) {} }
          }
        } else {
          dummy.position.set(bx, Y0 + 0.45, bz);
          dummy.rotation.set(0, across ? Math.PI / 2 : 0, 0); dummy.scale.set(1, 1, 1);
          dummy.updateMatrix(); oldIM.setMatrixAt(i, dummy.matrix);
        }
        // SOLID: the seat top is 0.46 and the back 0.86, over physics.js's
        // 0.45 STEP_UP: a bench is something you walk round, not through. An
        // instanced or merged bench has no per-piece collider, so the AABB
        // is pushed here, from the same facing the geometry used.
        const L = oldIM ? 2.2 : 1.85, D = oldIM ? 0.6 : 0.55;
        solid(bx, bz, across ? D : L, across ? L : D, Y0 + 0.65);
      });
      if (benchGeos.length) mergeAdd(root, benchGeos, VCM, { cast: true });
      if (oldIM) { oldIM.instanceMatrix.needsUpdate = true; oldIM.matrixAutoUpdate = false; oldIM.castShadow = true; root.add(oldIM); }
      // the town-name sign: a PHYSICAL welcome board on two posts at the
      // square's edge (owner rule: no floating word labels), inside the lot
      // line on a kerbed town so it stands on the square, not the footway.
      if (CBZ.makeLabelSprite && cfg.name) {
        // the board stands along the green's front (a lot's: the street
        // side), the name readable from the street and from the green
        const gn = squareCell.lot ? squareCell.lot.door : null, alongZ = !!(gn && gn.nx);
        const bw2 = Math.min(Math.max(4, (alongZ ? inD : inW) - 1.5), Math.min(11, cfg.name.length * 0.72 + 3.2));
        const bx = alongZ ? sx + gn.nx * (inW / 2 - 1.2) : sx;
        const bz = alongZ ? sz : sz + (gn ? gn.nz : 1) * (kit ? inD / 2 - 1.2 : sd / 2 - 2.0);
        const part = function (len, h, t, at, y) {
          const g = new THREE.BoxGeometry(alongZ ? t : len, h, alongZ ? len : t);
          g.translate(bx + (alongZ ? 0 : at), y, bz + (alongZ ? at : 0));
          return g;
        };
        mergeAdd(root, [part(0.22, 3.2, 0.22, -bw2 / 2 + 0.3, Y0 + 1.6), part(0.22, 3.2, 0.22, bw2 / 2 - 0.3, Y0 + 1.6), part(bw2, 1.5, 0.18, 0, Y0 + 2.7)], cmat(ACCENT), { cast: true });
        // only the two POSTS are solid: the board spans y 1.95-3.45, over a
        // standing head, and the gap between the posts is walkable
        for (const ps of [-1, 1]) solid(bx + (alongZ ? 0 : ps * (bw2 / 2 - 0.3)), bz + (alongZ ? ps * (bw2 / 2 - 0.3) : 0), 0.4, 0.4, Y0 + 3.2);
        const sw2 = Math.min(bw2 - 0.6, cfg.name.length * 0.6 + 1.6);
        for (const fs of [1, -1]) {
          const sp = CBZ.makeLabelSprite(cfg.name, { color: pal.sign || "#f4e7c2" });
          if (!sp) continue;
          sp.position.set(bx + (alongZ ? fs * 0.14 : 0), Y0 + 2.7, bz + (alongZ ? 0 : fs * 0.14));
          sp.rotation.y = alongZ ? fs * Math.PI / 2 : (fs > 0 ? 0 : Math.PI);
          sp.scale.set(sw2, 1.1, 1); root.add(sp);
        }
      }
      square = { x: sx, z: sz, w: sw, d: sd };
      if (A) (A._townSquares = A._townSquares || {})[cfg.name || "town"] = square;      // (which plot is the town's green)
    }

    // =====================================================================
    //  5a) A VILLAGE'S YARDS. Round every hut and shop a swept-earth yard
    //      to the edge of its plot (its rim wandering), and a trodden path
    //      from the plot's front to the lane. An empty plot stays grass. One
    //      merged mesh for the village. (A kerbed town's lots are 5b's.)
    // =====================================================================
    if (!kit && !(LAY && LAY.ground)) {
      const yardG = [];
      const n = (CBZ.facadeLite && CBZ.facadeLite()) ? 10 : 16;
      for (const lt of lots) {
        if (!lt._rec && !lt._yard) continue;
        yardG.push(blobGeo(lt.cx, lt.cz, lt.w / 2 - 0.3, lt.d / 2 - 0.3, SHEET[0], 0x71d, n));
        const dr = lt.door;
        if (!dr) continue;
        if (lt.laneTarget) {
          const dx = lt.laneTarget.x - dr.x, dz = lt.laneTarget.z - dr.z;
          const dist = Math.hypot(dx, dz);
          const ux = dist > 1e-4 ? dx / dist : dr.nx, uz = dist > 1e-4 ? dz / dist : dr.nz;
          const sx = dr.x - ux * 0.6, sz = dr.z - uz * 0.6;
          const ex = lt.laneTarget.x + ux * 0.8, ez = lt.laneTarget.z + uz * 0.8;
          const hw = 0.7, px = -uz * hw, pz = ux * hw;
          yardG.push(flatGeo([
            sx - px, SHEET[0], sz - pz,
            sx + px, SHEET[0], sz + pz,
            ex - px, SHEET[0], ez - pz,
            ex + px, SHEET[0], ez + pz,
          ], [0, 1, 2, 1, 3, 2]));
        } else {
          // the lane's worn band starts (ROAD/2 - 3.75) past the plot line
          // (to the track: a village compound knows how far its track is)
          const run = (lt.laneGap != null ? lt.laneGap : Math.max(1, ROAD / 2 - 3.75)) + 1.6, mx = dr.x + dr.nx * (run / 2 - 0.8), mz = dr.z + dr.nz * (run / 2 - 0.8);
          yardG.push(planeGeo(mx, mz, dr.nx ? run : 1.4, dr.nx ? 1.4 : run, SHEET[0]));
        }
      }
      if (yardG.length) mergeAdd(root, yardG, layerMat(mixHex(GROUND, 0, 0.4), 1), { receive: true });
    }

    // =====================================================================
    //  5b) THE LOT GROUND — one pad per block inside its footway, wearing
    //      city/cityground.js: built parcels get their lawn/beds/slab/pavers
    //      from what stands on them, empty ones are grass or a poured slab
    //      by zone, the square is a park. One draw call for the whole town.
    // =====================================================================
    if (kit) {
      const flavor = comp ? comp.flavor : null;
      const yard = flavor === "factory" || flavor === "port";
      const groundLots = [];
      // (a desert town's yards are bare ground, not lawn: city/cityground.js "arid")
      const ARID = flavor === "desert";
      /* A PLANNED TOWN'S BLOCKS ARE NOT ALL LOTS: past the rows are gardens,
         and a block open to the fields runs out to the town's edge. The
         ground nobody's lot covers is rough grass (bare earth in the desert),
         laid first so every lot is painted over it; unpainted it was the
         splat's bare concrete. */
      if (SP) for (const Bk of SP.blocks) {
        const sd = Bk.sides;
        const x0 = Bk.minX + (sd.xm ? FOOTWAY : 0), x1 = Bk.maxX - (sd.xp ? FOOTWAY : 0), z0 = Bk.minZ + (sd.zm ? FOOTWAY : 0), z1 = Bk.maxZ - (sd.zp ? FOOTWAY : 0);
        if (x1 - x0 > 1 && z1 - z0 > 1) groundLots.push({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, groundKind: ARID ? "arid" : "vacant", groundWealth: 0.45, building: null });
      }
      for (const lt of lots) {
        if (lt.fringe || (squareCell && squareCell.lot === lt)) continue;   // the land past the last kerb is the country's; the green is added below
        const rec = lt._rec || null;
        // what stands on the parcel decides it, not the ring it is in: a
        // house in the commercial ring has a lawn, not a paved forecourt to
        // its walls, and a plot nobody built on is rough grass, not a poured
        // slab or an empty asphalt yard (Mbeya's and Lowport's pebble pads,
        // the Foundry's acres of tarmac with nothing on them)
        const kind0 = !rec ? "vacant" : rec.kind === "home" || lt.zone === "residential" ? "residential" : (yard ? "industrial" : (lt.zone === "civic" ? "core" : "commercial"));
        const kind = ARID && (kind0 === "vacant" || kind0 === "residential") ? "arid" : kind0;
        groundLots.push({ cx: lt.cx, cz: lt.cz, w: lt.w, d: lt.d, groundKind: kind,
          groundWealth: lt.zone === "civic" ? 0.7 : (lt.zone === "commercial" ? 0.55 : 0.45),
          building: rec ? rec.building : null });
      }
      if (square) {
        const sqi = squareCell && squareCell.lot ? 0 : FOOTWAY * 2;
        groundLots.push({ cx: square.x, cz: square.z, w: square.w - sqi, d: square.d - sqi,
          groundKind: "core", groundWealth: 0.7, building: { park: true } });
      }
      const gmat = CBZ.cityGround
        // (a planned town's lots run out to its edge, past its outer lines)
        ? CBZ.cityGround.material({ lots: groundLots, xLines: SP ? [minX, maxX] : xLines, zLines: SP ? [minZ, maxZ] : zLines, splat: 512, main: false,
            // inside a world build the order-68 pass paints it once, driveways included
            paintNow: !(CBZ._settlementArena && A === CBZ._settlementArena) })
        : new THREE.MeshLambertMaterial({ color: GROUND });
      kit.lotMesh("town-lot-ground", null, gmat, 1 / 8);
    }

    // =====================================================================
    //  6) STREET DRESSING — instanced lamps + hitching rails along the
    //     spine, and a couple of parked cars at the kerb. Bounded count.
    // =====================================================================
    const dummy2 = new THREE.Object3D();
    // ---- STREET LAMPS -----------------------------------------------------
    // OWNER, with a screenshot: "street lamps stand as bare cylinders."
    // They did, and it was worse than that. This was a 4.6 m cylinder with a
    // 0.5 m CUBE balanced on top of it — no arm, no luminaire, the "head"
    // directly over the pole so it lit the PAVEMENT and left the lane dark,
    // NO COLLIDER at all (you walked through every one), and marched down
    // `cz` — which for any town with an odd row count is not a street at all,
    // so a whole row of them stood in the middle of a block.
    //
    // All four are fixed by using what the file already has: the town's own
    // road records, and city/props.js's shared CBZ.lampMast solve — the same
    // one the mainland's lamps and utility_lines.js's cobra heads run on, so a
    // town lamp is now the same object as a city lamp at a village's scale.
    // Determinism: positional only. No cfg.rng draw is taken here, so the
    // shared stream stays byte-identical whatever this does.
    // 6 m shaft, 2 m arm: a small-town street light. (The old 4.6 m stub was
    // shorter than the buildings' ground floor and its "head" never left the
    // pavement.) The offset below is the kerb + 1 m, so head = kerb - 1 m,
    // i.e. genuinely over the near travel lane on a 7 m lane or a 12 m street.
    const LM = CBZ.lampMast ? CBZ.lampMast({ poleH: 6.0, reach: 2.0, rise: 0.32, poleR: 0.12 })
      : { poleH: 6.0, poleCY: 3.0, armLen: 2.01, armRotX: Math.PI / 2, armCY: 6.10,
          armCZ: 1.03, headY: 6.22, headZ: 2.0, reach: 2.0 };
    // POLE + ARM AS ONE PROTOTYPE, so a real fixture still costs the two
    // InstancedMesh this town always spent — the arm is free.
    const lampGeoms = [];
    {
      const gp = new THREE.CylinderGeometry(0.12, 0.16, LM.poleH, 6);
      gp.translate(0, LM.poleCY, 0); lampGeoms.push(gp);
      const ga = new THREE.CylinderGeometry(0.06, 0.06, LM.armLen, 5);
      ga.rotateX(LM.armRotX); ga.translate(0, LM.armCY, LM.armCZ); lampGeoms.push(ga);
    }
    const lampProto = (BGU && BGU.mergeBufferGeometries) ? BGU.mergeBufferGeometries(lampGeoms) : lampGeoms[0];
    // The head gets its OWN material (not the shared cmat cache) because it is
    // pushed into the city's dusk driver, which writes emissiveIntensity — on a
    // cached material that would light every other prop sharing that colour.
    const headMat = new THREE.MeshLambertMaterial({
      color: pal.lamp != null ? pal.lamp : 0xf3e3a6,
      emissive: pal.lamp != null ? pal.lamp : 0xffd9a0, emissiveIntensity: 0,
    });
    // WHERE: on the kerb of a real town street, alternating sides, never inside
    // a junction box, and never where the ground is already claimed.
    const lampSpots = [];
    // The town OWNS its streets' light now (city/props.js skips roads tagged
    // litByTown), so the cap must not leave the last streets dark: 24 ran out
    // on a 4x3 grid (~27 stations). The spacing already bounds the count; 64
    // is a sanity ceiling, and any street the cap still cuts off is handed
    // back to the city lamp walk below.
    // (a hut village has no street lighting: nobody ran a cable to a mast
    // arm over a dirt lane. Its lanes stay the village's, so the city's lamp
    // walk does not light them either.)
    const LAMP_MAX = VILLAGE ? 0 : 64;
    let si = 0;
    // a street that bends (cfg.layout) is lit along its own line: a mast every
    // 30 m, one side then the other, clear of its lots and the side streets
    // (its straight records are too short for the walk below)
    if (LAY) {
      si = townRoads.length;
      for (const L of LAY.lanes) {
        const gap = L.lamps == null ? 30 : L.lamps; if (!gap) continue;
        let left = gap * 0.6, sgn = 1;
        for (let i = 0; i + 1 < L.pts.length && lampSpots.length < LAMP_MAX; i++) {
          const ax = L.pts[i][0], az = L.pts[i][1], dx = L.pts[i + 1][0] - ax, dz = L.pts[i + 1][1] - az, len = Math.hypot(dx, dz) || 1;
          left -= len; if (left > 0) continue; left += gap; sgn = -sgn;
          // (slid along the street to the seam between two fronts when the first place is across one)
          lampTry: for (const side of [sgn, -sgn]) for (const slide of [0, 2.2, -2.2, 4.4, -4.4, 6.6, -6.6]) {
            const fx = side * dz / len, fz = -side * dx / len, off = L.half + 0.9, lx = ax + dx / 2 + dx / len * slide - fx * off, lz = az + dz / 2 + dz / len * slide - fz * off;
            if (keptFront(lx, lz, 0.5, null) || LAY.lots.concat(LAY.dead).some(function (q) { return Math.abs(lx - q.cx) < q.w / 2 + 0.4 && Math.abs(lz - q.cz) < q.d / 2 + 0.4; })
              || LAY.lanes.some(function (o) { return o !== L && o.pts.some(function (p) { return Math.hypot(p[0] - lx, p[1] - lz) < o.half + 1.8; }); })) continue;
            lampSpots.push({ x: lx, z: lz, ang: Math.atan2(fx, fz), fx: fx, fz: fz, half: L.half, off: off }); sgn = side; break lampTry;
          }
        }
      }
    }
    for (; si < townRoads.length && lampSpots.length < LAMP_MAX; si++) {
      const seg = townRoads[si];
      const half = seg.w / 2;
      const n = Math.max(1, Math.floor(seg.len / 26));
      for (let k = 1; k < n && lampSpots.length < LAMP_MAX; k++) {
        const t = -seg.len / 2 + k * (seg.len / n);
        let sgn = (k % 2 === 0 ? 1 : -1);
        // a perimeter street has footway on its town side only: light it from there
        const edgeLo = seg.vertical ? seg.x <= xLines[0] + 0.01 : seg.z <= zLines[0] + 0.01;
        const edgeHi = seg.vertical ? seg.x >= xLines[NXL] - 0.01 : seg.z >= zLines[NZL] - 0.01;
        if (!RURAL && edgeLo) sgn = 1; else if (!RURAL && edgeHi) sgn = -1;
        const off = half + 1.0;                  // on the kerb, arm out over the lane
        const lx = seg.vertical ? seg.x + sgn * off : seg.x + t;
        const lz = seg.vertical ? seg.z + t : seg.z + sgn * off;
        // never in the mouth of a cross street (one that reaches this side)
        let clash = false;
        for (let q = 0; q < townRoads.length; q++) {
          const o = townRoads[q];
          if (o === seg || o.vertical === seg.vertical) continue;
          const oh = o.w / 2 + 2.0 + (kit ? kit.solve.R : 0);   // clear of the kerb return too
          if (o.vertical ? Math.abs(lx - o.x) < oh && Math.abs(lz - o.z) < o.len / 2 + oh : Math.abs(lz - o.z) < oh && Math.abs(lx - o.x) < o.len / 2 + oh) { clash = true; break; }
        }
        if (clash) continue;
        // the arm reaches toward the carriageway; +Z is the road in lampMast's
        // frame, so the yaw is just the bearing from the lamp to the centreline
        const fx = seg.vertical ? -sgn : 0, fz = seg.vertical ? 0 : -sgn;
        // never in front of a way in: a forecourt, a drive, a shop or house door
        if (keptFront(lx, lz, 0.5, null)) continue;
        lampSpots.push({ x: lx, z: lz, ang: Math.atan2(fx, fz), fx: fx, fz: fz, half: half, off: off });
      }
    }
    for (; si < townRoads.length && !VILLAGE; si++) townRoads[si].litByTown = false;   // cap cut these off: the city walk lights them
    const lampN = lampSpots.length;
    const lampIM = lampN ? new THREE.InstancedMesh(lampProto, cmat(ACCENT), lampN) : null;
    const headIM = lampN ? new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.16, 0.56), headMat, lampN) : null;
    const townLampCensus = A ? (A._lampCensus = A._lampCensus || { lamps: 0, noCollider: 0, overRoad: 0 }) : null;
    for (let i = 0; i < lampN; i++) {
      const sp = lampSpots[i];
      const gy0 = gy(sp.x, sp.z);                  // the pole stands ON the footway
      dummy2.position.set(sp.x, gy0, sp.z); dummy2.scale.set(1, 1, 1);
      dummy2.rotation.set(0, sp.ang, 0);
      dummy2.updateMatrix(); lampIM.setMatrixAt(i, dummy2.matrix);
      // the head sits on the arm's TIP, out over the lane — derived, never
      // authored beside it
      dummy2.position.set(sp.x + sp.fx * LM.headZ, gy0 + LM.headY, sp.z + sp.fz * LM.headZ);
      dummy2.updateMatrix(); headIM.setMatrixAt(i, dummy2.matrix);
      // the head's light on the road: city/props.js builds one ground pool per
      // entry with the city's lamp pools (these streets are skipped by its walk)
      if (A) (A._townLampHeads = A._townLampHeads || []).push({ im: headIM, i: i, x: sp.x + sp.fx * LM.headZ, z: sp.z + sp.fz * LM.headZ, y: gy0 + LM.headY - 0.08, h: gy0 + LM.headY, ang: sp.ang, px: sp.x, pz: sp.z });       // (px, pz: its post; city/missed.js hangs a sheet on it)
      // A POLE YOU CAN WALK THROUGH IS SCENERY. Slim, matched to the 0.16 butt.
      if (CBZ.colliders) {
        CBZ.colliders.push({ minX: sp.x - 0.18, maxX: sp.x + 0.18, minZ: sp.z - 0.18, maxZ: sp.z + 0.18, y0: 0, y1: 4.5, ref: null, noCam: true, noAircraft: true });
      } else if (townLampCensus) townLampCensus.noCollider++;
      if (townLampCensus) {
        townLampCensus.lamps++;
        // measured, not asserted: where the head landed relative to the kerb
        if (sp.off - LM.headZ < sp.half) townLampCensus.overRoad++;
      }
    }
    if (lampIM) {
      lampIM.instanceMatrix.needsUpdate = true; lampIM.matrixAutoUpdate = false; lampIM.castShadow = true; root.add(lampIM);
      headIM.instanceMatrix.needsUpdate = true; headIM.matrixAutoUpdate = false; root.add(headIM);
      // Join the city's EXISTING dusk driver instead of inventing a second one
      // (props.js walks city._nightLamps every frame writing emissiveIntensity).
      // Town lamps have never lit at night; this is one push.
      if (A) { (A._nightLamps = A._nightLamps || []).push(headIM); }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    // hitching rails (frontier flavour) — two posts + a top bar, instanced.
    // THE COMMENT ABOVE HAS ALWAYS SAID "two posts"; the code drew ONE BAR and
    // nothing else, so every town had up to eight 3.2 m sticks floating at
    // waist height on nothing, one metre in front of a shop door — and with no
    // collider, so you walked through the float as well as looking at it.
    // Both halves are fixed here: the posts are drawn (a second InstancedMesh,
    // one extra draw call for the whole town) and the rail gets an AABB from
    // the SAME yaw its matrix was built with.
    // FRONTIER ONLY: a hitching rail belongs to a Western main street or a
    // farm town, not to a finance district's glass towers or a casino strip.
    const FRONTIER = { desert: 1, farmland: 1, forest: 1, village: 1, snow: 1 };
    const frontier = !comp || !comp.flavor || FRONTIER[comp.flavor] === 1;
    const railN = frontier && !LAY ? Math.min(8, lots.length) : 0;      // (a drawn town's kerb: src/frontier/kerbside.js)
    if (railN > 0) {
      const railIM = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 0.18, 0.18), cmat(WOOD), railN);
      const postIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 1.1, 0.18), cmat(WOOD), railN * 2);
      let pi = 0;
      /* A RAIL STANDS BESIDE A SHOP'S DOOR, NOT ACROSS IT, AND NOT AT A HOUSE.
         It was laid one metre out from the door point of any eight lots, 3.2 m
         wide and solid: across the way into the shop, and at a house lot
         across the front walk and its gate (nobody ties a horse to a
         bungalow's gate). So: shops only, 2.6 m along the frontage from the
         door. */
      const homeAt = new Set();
      for (const l of filled) if (l && l.kind === "home") homeAt.add(Math.round(l.cx * 2) + "," + Math.round(l.cz * 2));
      let placed = 0;
      for (let i = 0; i < railN; i++) {
        const lt = lots[(i * 7) % lots.length];
        if (!lt || !lt.door || homeAt.has(Math.round(lt.cx * 2) + "," + Math.round(lt.cz * 2))) continue;
        if (deal && !(lt._rec && lt._rec.building && lt._rec.building.shop)) continue;   // a planned town: at a shop that was built
        const side = (i & 1) ? 1 : -1;
        const rx = lt.door.x + lt.door.nx * 1.0 - lt.door.nz * 2.6 * side, rz = lt.door.z + lt.door.nz * 1.0 + lt.door.nx * 2.6 * side;
        const yaw90 = lt.door.nx !== 0;                 // rail runs along Z
        // beside a shop's own door by design, but never across a forecourt or
        // a drive, nor in front of the neighbour's door
        const RK = { forecourt: 1, drive: 1 };
        if (keptFront(rx + (yaw90 ? 0 : -1.6), rz + (yaw90 ? -1.6 : 0), 0.2, RK) || keptFront(rx + (yaw90 ? 0 : 1.6), rz + (yaw90 ? 1.6 : 0), 0.2, RK)) continue;
        const ry = gy(rx, rz);
        dummy2.position.set(rx, ry + 1.0, rz);
        dummy2.rotation.set(0, yaw90 ? Math.PI / 2 : 0, 0); dummy2.scale.set(1, 1, 1);
        dummy2.updateMatrix(); railIM.setMatrixAt(placed++, dummy2.matrix);
        // the two posts the rail was always described as resting on: at the bar
        // ends, base on the ground, top just under the 1.09 bar underside.
        for (const ps of [-1.45, 1.45]) {
          dummy2.position.set(rx + (yaw90 ? 0 : ps), ry + 0.55, rz + (yaw90 ? ps : 0));
          dummy2.rotation.set(0, 0, 0);
          dummy2.updateMatrix(); postIM.setMatrixAt(pi++, dummy2.matrix);
        }
        // ONE AABB for the whole rail (not one per post): it is a single
        // waist-high fence, and y1 = 1.09 is the bar's real top.
        solid(rx, rz, yaw90 ? 0.36 : 3.2, yaw90 ? 3.2 : 0.36, ry + 1.09);
        (CBZ.townRails || (CBZ.townRails = new Map())).set(Math.round(rx) + "," + Math.round(rz), { x0: rx - (yaw90 ? 0.3 : 1.7), x1: rx + (yaw90 ? 0.3 : 1.7), z0: rz - (yaw90 ? 1.7 : 0.3), z1: rz + (yaw90 ? 1.7 : 0.3) });      // (frontier/dress.js sets nothing down on it)
      }
      railIM.count = placed;
      railIM.instanceMatrix.needsUpdate = true; railIM.matrixAutoUpdate = false; railIM.castShadow = true; root.add(railIM);
      postIM.count = pi;
      postIM.instanceMatrix.needsUpdate = true; postIM.matrixAutoUpdate = false; postIM.castShadow = true; root.add(postIM);
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }

    // =====================================================================
    //  7) THE EDGE OF TOWN (a planned town): the lanes that run out and stop
    //     at a field gate, the gravel drives of the outer houses, the church,
    //     the school, the water tower, the garden sheds (city/townkit.js).
    //     The lanes are real road records (closed to through traffic), so the
    //     country's ground lays their shoulders and the map draws them.
    // =====================================================================
    if (FR && CBZ.townKit) {
      const TK = CBZ.townKit, fl = String((comp && comp.flavor) || "");
      /* A LANE IS A TRACK IN THE EARTH, not a slab: two wheel ruts of bare
         ground with grass down the crown between them, a ragged band of
         trodden grass either side. It was one flat grey ribbon, lit pale by
         the whole sky, a white stick laid on the field. The earth is the
         country's: sand in the desert, dark gravel in the snow, brown loam
         elsewhere, taken well down (flat ground takes the whole sun). */
      // (tones as laid: the sun and sky lift flat ground about two and a half
      // times, so a mid brown here was a pale beige slab on the field)
      const DESERT = fl === "desert", SNOW = fl === "snow";
      const LANE = DESERT ? 0x413626 : SNOW ? 0x23211f : 0x2e2518;
      const VERGE_G = DESERT ? 0x3a3224 : 0x212513;
      const CROWN = DESERT ? 0x36301f : 0x1f2711;
      const laneG = [], laneV = [], laneC = [], ends = [];
      // lay a flat sheet on the land under it (out here the ground is the
      // country's, graded within 12 cm of level: fringeFree)
      const drape = function (g) {
        const P0 = g.attributes.position;
        if (CBZ.cityGroundHeightAt) for (let i = 0; i < P0.count; i++) P0.setY(i, P0.getY(i) + Math.max(0, +CBZ.cityGroundHeightAt(P0.getX(i), P0.getZ(i)) || 0));
        return g;
      };
      for (const st of FR.stubs) {
        const vertical = st.x0 === st.x1;
        const len = vertical ? Math.abs(st.z1 - st.z0) : Math.abs(st.x1 - st.x0);
        if (!(len > 6)) continue;
        const seg = { x: (st.x0 + st.x1) / 2, z: (st.z0 + st.z1) / 2, vertical: vertical, len: len };
        laneV.push(drape(trackGeo(seg, st.w / 2 + 0.9, SHEET[0], 0x72b, 2.5)));
        laneG.push(drape(trackGeo(seg, st.w / 2 - 0.6, SHEET[1], 0x72a, 2.5)));
        laneC.push(drape(trackGeo(Object.assign({}, seg, { len: len - 3 }), 0.45, SHEET[2], 0x72c, 2.0)));
        // (track: the country's ground lays no gravel bed along it; that bed
        // was the pale slab the lane read as from the air)
        if (cfg.pushCityRoads !== false && A && A.roads) {
          A.roads.push(Object.assign({}, seg, { district: cfg.district || "town", w: st.w, lanesPerDir: 1, laneW: st.w / 2,
            rural: true, track: true, lane: true, noTraffic: true, litByTown: true, owner: cfg.district || cfg.name, name: (cfg.name || "Town") + " Lane" }));
        }
        ends.push({ x: st.x1, z: st.z1, nx: Math.sign(st.x1 - st.x0), nz: Math.sign(st.z1 - st.z0), w: st.w });
      }
      if (laneV.length) mergeAdd(root, laneV, layerMat(VERGE_G, 1), { receive: true });
      if (laneG.length) mergeAdd(root, laneG, layerMat(LANE, 2), { receive: true });
      if (laneC.length) mergeAdd(root, laneC, layerMat(CROWN, 3), { receive: true });
      // a gravel drive from the street to each outer house (the lot pads
      // inside the kerbs are painted; out here the ground is the country's)
      const driveG = [];
      for (const dr of fringeDrives) {
        const n = dr.lt.door, tx = -n.nz, tz = n.nx;
        const reach = dr.lt.onRoad ? (TP.VERGE + 1.4) : (TP.VERGE + 1.0), len = reach + dr.front + (dr.garage ? 0.5 : 2.5);
        const mx = n.x + tx * dr.at + n.nx * (reach - len / 2), mz = n.z + tz * dr.at + n.nz * (reach - len / 2);
        driveG.push(drape(planeGeo(mx, mz, n.nx ? len : dr.half * 2, n.nx ? dr.half * 2 : len, SHEET[0])));
      }
      // (a drive is gravel laid on the earth: a shade lighter than the lane)
      if (driveG.length) mergeAdd(root, driveG, layerMat(DESERT ? 0x3d3528 : 0x322e28, 1), { receive: true });
      for (const si of FR.sites) {
        const alongX = !!si.nz;                             // its front faces north or south: its width runs along x
        const o = { root: root, x: si.x, z: si.z, y: 0.03, nx: si.nx, nz: si.nz, w: alongX ? si.w : si.d, d: alongX ? si.d : si.w, name: cfg.name };
        const sr = { minX: si.x - si.w / 2, maxX: si.x + si.w / 2, minZ: si.z - si.d / 2, maxZ: si.z + si.d / 2 };
        if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder(Object.assign({ pad: 3, name: (cfg.name || "town") + " " + si.kind }, sr));
        reserveRect(sr);
        try {
          if (si.kind === "church") TK.church(Object.assign(o, { style: cfg.churchStyle || (cfg.shopDress === "adobe" ? "mosque" : fl === "desert" ? "mission" : fl === "snow" ? "chapel" : "spire") }));
          else if (si.kind === "school") TK.school(Object.assign(o, fl === "desert" || fl === "hillkingdom" ? { wall: 0xb8946a, roof: 0x7a4a34 } : fl === "snow" ? { wall: 0x7a5a40 } : null));
          else if (si.kind === "tower") TK.waterTower(o);
        } catch (e) { twarn("edge " + cfg.name + " " + si.kind, e); }
      }
      const treeAt = edgeTrees(fl);
      try {
        TK.sheds({ root: root, x: cx, z: cz, y: 0.03, wood: fl === "desert" ? 0x8f7146 : undefined, list: FR.sheds.filter(function (sh) { return sh.lot && sh.lot._rec; }) });
        TK.laneEnds({ root: root, x: cx, z: cz, y: 0.03, list: ends });
        TK.trees({ root: root, y: 0.03, list: treeAt, conifer: fl === "snow", key: edgeKey });
      } catch (e) { twarn("edge " + cfg.name, e); }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }

    // =====================================================================
    //  7b) A VILLAGE'S COMPOUNDS AND ITS GATE. Every hut that was built
    //      stands in its own yard behind a fence of cut poles, open on the
    //      side its door faces; where a road comes in there is the village's
    //      gateway with its name on it. From the air it was huts on a pad;
    //      it is compounds along two lanes.
    // =====================================================================
    if (VILLAGE && CBZ.townKit) {
      const runs = [];
      for (const lt of lots) {
        if (!lt._yard || !/hut|shack/.test(String(lt._asset || ""))) continue;   // a home's yard: not a shop's, a stall's or the well's
        const x0 = lt.cx - lt.w / 2 + 0.5, x1 = lt.cx + lt.w / 2 - 0.5, z0 = lt.cz - lt.d / 2 + 0.5, z1 = lt.cz + lt.d / 2 - 0.5;
        const dn = lt.door || { nx: 0, nz: 1 };
        // the four sides; the one the door faces keeps a 3 m way in at its middle
        const side = function (ax0, az0, ax1, az1, open) {
          if (!open) { runs.push({ x0: ax0, z0: az0, x1: ax1, z1: az1 }); return; }
          const mx = (ax0 + ax1) / 2, mz = (az0 + az1) / 2, ux = Math.sign(ax1 - ax0), uz = Math.sign(az1 - az0);
          runs.push({ x0: ax0, z0: az0, x1: mx - ux * 1.5, z1: mz - uz * 1.5 });
          runs.push({ x0: mx + ux * 1.5, z0: mz + uz * 1.5, x1: ax1, z1: az1 });
        };
        side(x0, z0, x1, z0, dn.nz < 0); side(x0, z1, x1, z1, dn.nz > 0);
        side(x0, z0, x0, z1, dn.nx < 0); side(x1, z0, x1, z1, dn.nx > 0);
      }
      try {
        CBZ.townKit.boma({ root: root, x: cx, z: cz, y: 0.03, runs: runs });
        // on the village's own edge, where each road hands over to a track
        for (const g of VP.entries || [VP.entry]) {
          const nx = g.nx, nz = g.nz;
          CBZ.townKit.villageGate({ root: root, x: g.x - nx * 1.2, z: g.z - nz * 1.2, y: 0.03, nx: nx, nz: nz, w: Math.max(7.5, g.half * 2 + 1), name: cfg.name });
        }
      } catch (e) { twarn("village " + cfg.name, e); }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }

    // SETTLEMENT REGISTRY — record this place so the world knows every
    // settlement, its flavor/tier, and that it carries PURPOSE (shops with
    // vendors, homes with beds, an optional casino). Reset per rebuild by
    // settlements.js's cityWorldGeo wrapper.
    if (V2) {
      let shopsN = 0, homesN = 0, casinoN = false;
      for (const l of filled) {
        if (l.kind === "home") homesN++; else shopsN++;
        if (l.kind === "casino") casinoN = true;
      }
      let bedsN = 0;
      if (CBZ.propBeds) for (const bd of CBZ.propBeds) {
        if (bd.x >= rect.minX && bd.x <= rect.maxX && bd.z >= rect.minZ && bd.z <= rect.maxZ) bedsN++;
      }
      (CBZ.settlements = CBZ.settlements || []).push({
        name: cfg.name || "Town", cx: cx, cz: cz, rect: rect,
        biome: cfg.biome || cfg.district || null,
        flavor: comp ? comp.flavor : null,
        tier: comp ? comp.tier : (CBZ.settlementTier ? CBZ.settlementTier(cfg) : null),
        lots: filled, square: square,
        counts: { shops: shopsN, homes: homesN, vendors: shopsN, beds: bedsN },
        casino: casinoN,
      });
    }

    return { name: cfg.name || "Town", cx, cz, rect, lots: filled, square, roads: townRoads };
  };
})();
