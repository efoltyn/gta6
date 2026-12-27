/* ============================================================
   city/worldmap.js — THE ARCHIPELAGO REGISTRY.

   The mainland (world.js) + the one east commerce island
   (expansion.js) used to be the whole world. This file turns the
   game into an ARCHIPELAGO: it owns a single registry of extra
   walkable landmasses — three purpose-built islands (speedway,
   airport, military) and four open biomes (desert, forest,
   farmland, snowy mountains) — plus the bridges that connect them.

   WHY a registry instead of editing world.js per island: world.js's
   clampToCity, swim.js's waterAt/climbSpot and fullmap's bounds all
   now consult `city.regions`. Each island/biome module just builds
   its geometry and calls CBZ.registerCityRegion(...) — no shared
   file is touched twice, so the whole world fans out cleanly across
   independent modules.

   CONTRACT for an island/biome module:
     CBZ.addLandmass(function (city) {
        ... build meshes onto city.root ...
        CBZ.registerCityRegion(city, { name, biome,
           kind:'circle', cx, cz, r           // or
           kind:'rect',   minX, maxX, minZ, maxZ
        });
        // bridges/causeways are just rect regions too:
        CBZ.registerCityRegion(city, { name:'...-bridge', kind:'rect', ... });
     }, order);          // lower order builds first (default 50)

   world.js calls CBZ.cityWorldGeo(city) once, right after the
   original expansion island, which runs every registered builder.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  CBZ._landmassBuilders = CBZ._landmassBuilders || [];
  CBZ._cityGroundHeightProviders = CBZ._cityGroundHeightProviders || [];

  // Real, reachable landmasses publish their analytic ground here. This keeps
  // elevation tied to actual map geometry instead of a decorative backdrop:
  // player physics, wildlife, projectiles and aircraft all read the same floor.
  /* TWO KINDS OF PROVIDER. One registered by a landmass builder belongs to
     that world build (cityWorldGeo starts every build by dropping them, and
     the builder registers again). One registered when its file LOADED (the
     Bullring's banking and stands, the highway superelevation) belongs to the
     page: it reads its own numbers, not a build's, so it is kept. It used to
     be dropped too — the first world build wiped it and every body on the
     banking stood at the infield grade, sunk to the chest in the asphalt. */
  CBZ.registerCityGroundHeight = function (fn, meta) {
    if (typeof fn !== "function") return null;
    const b = meta && meta.bounds &&
      Number.isFinite(meta.bounds.minX) && Number.isFinite(meta.bounds.maxX) &&
      Number.isFinite(meta.bounds.minZ) && Number.isFinite(meta.bounds.maxZ)
      ? meta.bounds
      : (meta && Number.isFinite(meta.minX) && Number.isFinite(meta.maxX) &&
          Number.isFinite(meta.minZ) && Number.isFinite(meta.maxZ) ? meta : null);
    const rec = { fn, meta: meta || null, bounds: b, build: !!CBZ._worldGeoRan };
    CBZ._cityGroundHeightProviders.push(rec);
    return rec;
  };
  /* A PAVED THING IS WALKED AND DRIVEN WHERE IT IS DRAWN. A quay, a river walk, a car
     park, an apron laid a few centimetres up over ground whose height is nought: whoever
     was on it stood in it to the ankles. The builder hands over the pieces it draws,
     four corners round and a top each: { p: [x, z, x, z, x, z, x, z], y }
     (or a level rectangle: { x0, x1, z0, z1, y }).
     Kept by 32 m squares, so asking costs the few pieces under the point.
     meta.name is the thing's own: built again, it takes the old one's place. */
  CBZ.registerDrawnGround = function (pieces, meta) {
    const S = 32, cells = new Map(), all = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const q of pieces || []) {
      const p = q.p || [q.x0, q.z0, q.x1, q.z0, q.x1, q.z1, q.x0, q.z1];
      const a0 = Math.min(p[0], p[2], p[4], p[6]), a1 = Math.max(p[0], p[2], p[4], p[6]), b0 = Math.min(p[1], p[3], p[5], p[7]), b1 = Math.max(p[1], p[3], p[5], p[7]);
      if (!(a1 > a0 && b1 > b0) || !Number.isFinite(a1 - a0 + b1 - b0 + q.y)) continue;
      all.minX = Math.min(all.minX, a0); all.maxX = Math.max(all.maxX, a1); all.minZ = Math.min(all.minZ, b0); all.maxZ = Math.max(all.maxZ, b1);
      const rec = { p: p, y: q.y };
      for (let i = Math.floor(a0 / S); i <= Math.floor(a1 / S); i++) for (let j = Math.floor(b0 / S); j <= Math.floor(b1 / S); j++) {
        const k = i * 65536 + j, L = cells.get(k); if (L) L.push(rec); else cells.set(k, [rec]);
      }
    }
    if (!cells.size) return null;
    const fn = function (x, z) {
      const L = cells.get(Math.floor(x / S) * 65536 + Math.floor(z / S)); let best = 0;
      if (L) for (let i = 0; i < L.length; i++) {
        const p = L[i].p; if (L[i].y <= best) continue;
        let neg = false, pos = false;
        for (let k = 0; k < 8; k += 2) { const n = (k + 2) % 8, c = (p[n] - p[k]) * (z - p[k + 1]) - (p[n + 1] - p[k + 1]) * (x - p[k]); if (c < 0) neg = true; else if (c > 0) pos = true; }
        if (!(neg && pos)) best = L[i].y;
      }
      return best;
    };
    const list = CBZ._cityGroundHeightProviders, M = Object.assign({}, meta, all, { bounds: null, drawn: true });
    for (let i = list.length - 1; i >= 0; i--) if (M.name && list[i].meta && list[i].meta.drawn && list[i].meta.name === M.name) list.splice(i, 1);
    return CBZ.registerCityGroundHeight(fn, M);
  };
  // is that on one of them: paving somebody laid over the country (city/groundgrip.js)
  CBZ.drawnGroundAt = function (x, z) {
    const L = CBZ._cityGroundHeightProviders;
    for (let i = 0; i < L.length; i++) { const M = L[i].meta; if (M && M.drawn && x >= M.minX && x <= M.maxX && z >= M.minZ && z <= M.maxZ && L[i].fn(x, z) > 0) return true; }
    return false;
  };
  CBZ.cityGroundHeightAt = function (x, z) {
    let best = 0;
    const list = CBZ._cityGroundHeightProviders || [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      const b = rec.bounds;
      if (b && (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ)) continue;
      let h = 0;
      try { h = +rec.fn(x, z) || 0; } catch (e) { h = 0; }
      if (h > best) best = h;
    }
    return best;
  };

  // Inland lakes use the same rendered ocean, shoreline oracle and movement
  // rules as the coast. Biomes register only their basin footprint here; the
  // late continent pass folds every record into its signed water field. This
  // prevents a biome from inventing a second flat blue material that looks and
  // behaves differently from the rest of the world's water.
  CBZ.registerCityWaterBody = function (city, rec) {
    if (!city || !rec) return null;
    if (rec.kind === "circle") {
      if (![rec.cx, rec.cz, rec.r].every(Number.isFinite) || rec.r <= 0) return null;
    } else if (![rec.minX, rec.maxX, rec.minZ, rec.maxZ].every(Number.isFinite)) return null;
    city.waterBodies = city.waterBodies || [];
    city.waterBodies.push(rec);
    return rec;
  };

  // island/biome modules register a builder here at load time.
  //
  // bootKey: the loading meter (systems/bootprogress.js) reports one
  // checkpoint per builder and weights each one by what it cost on this
  // machine last run — so it needs a STABLE NAME per builder. Registration
  // happens during the module's own top-level execution, so
  // document.currentScript is that module's tag: the key is literally the
  // file that owns the builder ("lm:biome_snow.js"), and a file that
  // registers more than one gets a #2, #3 suffix.
  const bootKeyCount = Object.create(null);
  CBZ.addLandmass = function (fn, order) {
    if (typeof fn !== "function") return;
    let file = "";
    try {
      const cs = document.currentScript;
      if (cs && cs.src) file = cs.src.replace(/[?#].*$/, "").split("/").pop();
    } catch (e) { file = ""; }
    if (!file) file = fn.name || ("builder" + CBZ._landmassBuilders.length);
    const n = (bootKeyCount[file] = (bootKeyCount[file] || 0) + 1);
    CBZ._landmassBuilders.push({
      fn, order: order == null ? 50 : order,
      bootKey: "lm:" + file + (n > 1 ? "#" + n : ""),
    });
  };

  // -----------------------------------------------------------------------
  // VISUAL LAND EDGE — a real ring, not another full rectangular plane.
  // -----------------------------------------------------------------------
  // In the continuous-continent build a separate feather mesh is the wrong
  // primitive: even a well-shaped skirt can fight the one true ground plate.
  // Biomes instead register broad ORGANIC land-cover influences here. The
  // late continent pass bakes those colours into its existing vertices, and
  // cityBiomeAt uses the same field for grip/weather/wildlife. One surface,
  // one shape oracle, no square zoning pad and no coplanar overlay.
  CBZ._biomeBlendSpecs = CBZ._biomeBlendSpecs || [];

  function blendSmooth01(v) {
    v = v < 0 ? 0 : (v > 1 ? 1 : v);
    return v * v * (3 - 2 * v);
  }
  function blendNoise2(x, z, cell, salt) {
    const gx = x / cell, gz = z / cell;
    const ix = Math.floor(gx), iz = Math.floor(gz);
    const fx = blendSmooth01(gx - ix), fz = blendSmooth01(gz - iz);
    function h(px, pz) {
      if (CBZ.hash01) return CBZ.hash01(px, pz, salt);
      const n = Math.sin(px * 127.1 + pz * 311.7 + salt * 0.017) * 43758.5453;
      return n - Math.floor(n);
    }
    const a = h(ix, iz), b = h(ix + 1, iz), c = h(ix, iz + 1), d = h(ix + 1, iz + 1);
    const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
    return ab + (cd - ab) * fz;
  }

  CBZ.registerBiomeBlend = function (opts) {
    if (!opts || !opts.owner) return null;
    const spec = Object.assign({}, opts);
    spec.biome = spec.biome || spec.owner;
    spec.seed = Number.isFinite(+spec.seed) ? +spec.seed : 1;
    spec.inner = spec.inner == null ? 0x65724c : spec.inner;
    spec.outer = spec.outer == null ? 0x58704c : spec.outer;
    spec.roundness = Math.max(2, Math.min(6, +spec.roundness || 3.35));
    spec.featherNorm = Math.max(0.08, Math.min(0.38, +spec.featherNorm || 0.20));

    if (Array.isArray(spec.sources) && spec.sources.length) {
      spec.sources = spec.sources.map(function (s) {
        return { x: +s.x || 0, z: +s.z || 0, rx: Math.max(20, +s.rx || 80), rz: Math.max(20, +s.rz || 80) };
      });
      spec.minX = Math.min.apply(null, spec.sources.map(function (s) { return s.x - s.rx * 1.28; }));
      spec.maxX = Math.max.apply(null, spec.sources.map(function (s) { return s.x + s.rx * 1.28; }));
      spec.minZ = Math.min.apply(null, spec.sources.map(function (s) { return s.z - s.rz * 1.28; }));
      spec.maxZ = Math.max.apply(null, spec.sources.map(function (s) { return s.z + s.rz * 1.28; }));
      spec.cx = (spec.minX + spec.maxX) * 0.5; spec.cz = (spec.minZ + spec.maxZ) * 0.5;
      spec.hx = (spec.maxX - spec.minX) * 0.5; spec.hz = (spec.maxZ - spec.minZ) * 0.5;
    } else {
      const cx = +spec.cx || 0, cz = +spec.cz || 0;
      const hx = Math.max(1, +spec.hx || 1), hz = Math.max(1, +spec.hz || 1);
      const spread = spec.spread || {};
      // north is negative-Z on this map; south is positive-Z.
      spec.coreArea = hx * 2 * hz * 2;
      spec.minX = cx - hx - Math.max(0, +spread.west || 0);
      spec.maxX = cx + hx + Math.max(0, +spread.east || 0);
      spec.minZ = cz - hz - Math.max(0, +spread.north || 0);
      spec.maxZ = cz + hz + Math.max(0, +spread.south || 0);
      spec.cx = (spec.minX + spec.maxX) * 0.5; spec.cz = (spec.minZ + spec.maxZ) * 0.5;
      spec.hx = (spec.maxX - spec.minX) * 0.5; spec.hz = (spec.maxZ - spec.minZ) * 0.5;
      spec.expandedArea = (spec.maxX - spec.minX) * (spec.maxZ - spec.minZ);
      spec.areaScale = spec.coreArea > 0 ? spec.expandedArea / spec.coreArea : 1;
    }
    CBZ._biomeBlendSpecs.push(spec);
    return spec;
  };

  CBZ.biomeBlendWeightAt = function (spec, x, z) {
    if (!spec) return 0;
    // Fast reject includes the feather/noise allowance.
    const margin = Math.max(spec.hx || 0, spec.hz || 0) * 0.34 + 24;
    if (x < spec.minX - margin || x > spec.maxX + margin || z < spec.minZ - margin || z > spec.maxZ + margin) return 0;
    const seed = spec.seed || 1;
    const cell = Math.max(110, Math.min(spec.hx || 300, spec.hz || 300) * 0.48);
    const warp = Math.max(18, Math.min(spec.hx || 200, spec.hz || 200) * 0.13);
    const edge = (blendNoise2(x, z, Math.max(56, cell * 0.38), seed ^ 0x27d4) - 0.5) * 0.22;
    const p = spec.roundness || 3.35;
    const multi = Array.isArray(spec.sources) && spec.sources.length;
    // (a point further than the warp's reach past every lobe's 1.16 extent
    // gets no lobe whatever the warp says: the two warp noises are skipped,
    // the answer is the same number. Asked for every continent plate vertex.)
    let anyLobe = !multi;
    if (multi) for (let i = 0; i < spec.sources.length; i++) {
      const s = spec.sources[i];
      if (Math.abs(x - s.x) < 1.16 * s.rx + warp && Math.abs(z - s.z) < 1.16 * s.rz + warp) { anyLobe = true; break; }
    }
    if (!anyLobe) return blendSmooth01((-0.16 + edge + (spec.featherNorm || 0.20)) / ((spec.featherNorm || 0.20) * 2));
    const wx = (blendNoise2(x, z, cell, seed ^ 0x51f2) - 0.5) * warp * 2;
    const wz = (blendNoise2(x, z, cell, seed ^ 0x9e37) - 0.5) * warp * 2;
    let signed = -Infinity;
    if (multi) {
      // Smooth union of mountain/forest lobes: their feet merge organically,
      // but empty corners between distant peaks stay ordinary country.
      let sum = 0;
      for (let i = 0; i < spec.sources.length; i++) {
        const s = spec.sources[i];
        const dx = Math.abs((x + wx - s.x) / s.rx), dz = Math.abs((z + wz - s.z) / s.rz);
        // q >= max(dx, dz): past 1.16 on either axis this lobe adds nothing
        // (the same answer without three Math.pow; a cover of many lobes,
        // the plan's forest country, is asked for every plate vertex)
        if (dx >= 1.16 || dz >= 1.16) continue;
        const q = Math.pow(Math.pow(dx, p) + Math.pow(dz, p), 1 / p);
        const v = Math.max(0, 1.16 - q);
        sum += v * v * v;
      }
      signed = Math.pow(sum, 1 / 3) - 0.16 + edge;
    } else {
      const dx = Math.abs((x + wx - spec.cx) / Math.max(1, spec.hx));
      const dz = Math.abs((z + wz - spec.cz) / Math.max(1, spec.hz));
      const q = Math.pow(Math.pow(dx, p) + Math.pow(dz, p), 1 / p);
      signed = 1 - q + edge;
    }
    const f = spec.featherNorm || 0.20;
    return blendSmooth01((signed + f) / (f * 2));
  };

  CBZ.biomeBlendDominantAt = function (specs, x, z) {
    specs = specs || CBZ._biomeBlendSpecs;
    let best = null, weight = 0;
    for (let i = 0; i < specs.length; i++) {
      const w = CBZ.biomeBlendWeightAt(specs[i], x, z);
      if (w > weight) { weight = w; best = specs[i]; }
    }
    return best ? { spec: best, biome: best.biome, weight: weight } : null;
  };

  // Each biome used to lay a larger, vertex-coloured *rectangle* under its
  // main floor as an "edge blend". From an aircraft that reads as exactly
  // what it is: a stack of overlapping map sections. This helper emits only
  // the feather outside the playable pad. The inner edge is covered by the
  // biome floor, the outer edge breaks into varied wild ground, and no part
  // of the core is double-rendered or z-fights.
  CBZ.makeBiomeEdgeRing = function (root, opts) {
    if (!root || !opts) return null;
    // The continuous continent already owns the terrain between biome pads.
    // Keeping the old decorative feather rings as well left broad, perfectly
    // flat green shelves above the sea and under neighboring ground; from an
    // aircraft those shelves flickered as a checkerboard. They remain useful
    // only for the legacy separated-archipelago mode.
    if (!CBZ.CONFIG || CBZ.CONFIG.CITY_CONTINENT !== false) {
      CBZ.registerBiomeBlend(opts);
      return null;
    }
    const cx = +opts.cx || 0, cz = +opts.cz || 0;
    const hx = Math.max(1, +opts.hx || 1), hz = Math.max(1, +opts.hz || 1);
    const feather = Math.max(8, +opts.feather || 72);
    const seg = Math.max(8, (opts.segments == null ? 18 : opts.segments) | 0);
    const y = opts.y == null ? 0 : +opts.y;
    const seed = +opts.seed || 1;
    const inner = new THREE.Color(opts.inner == null ? 0x6d7850 : opts.inner);
    const outer = new THREE.Color(opts.outer == null ? 0x7c7654 : opts.outer);
    const pos = [], col = [];

    function noise(side, t) {
      // Smooth, deterministic low-frequency variation. It breaks the ruler
      // edge without turning the coast into random spikes or consuming RNG.
      const a = Math.sin((t * 2.0 + side * 0.71 + seed * 0.0019) * Math.PI * 2);
      const b = Math.sin((t * 5.0 - side * 0.29 + seed * 0.0047) * Math.PI * 2);
      return a * 0.58 + b * 0.24;
    }
    function vert(x, z, c) {
      pos.push(x, y, z);
      col.push(c.r, c.g, c.b);
    }
    function tint(t, side) {
      const c = new THREE.Color();
      const wobble = (noise(side, t) + 1) * 0.07;
      c.copy(inner).lerp(outer, 0.12 + wobble);
      return c;
    }
    function outerTint(t, side) {
      const c = new THREE.Color();
      const wobble = (noise(side, t) + 1) * 0.06;
      c.copy(inner).lerp(outer, 0.86 + wobble);
      return c;
    }
    // A shared edge (for example desert -> speedway) must not throw a 100 m
    // decorative skirt underneath its neighbour. `opts.feathers` lets a biome
    // collapse just that side to its coastline while retaining the broad blend
    // on its exposed edges. Zero is deliberate and is not clamped to the global
    // eight-metre minimum.
    const sideFeathers = opts.feathers || {};
    function sideFeather(name) {
      return Object.prototype.hasOwnProperty.call(sideFeathers, name)
        ? Math.max(0, +sideFeathers[name] || 0) : feather;
    }
    function band(x0, z0, x1, z1, ox, oz, side, distance) {
      const innerPts = [], outerPts = [];
      for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        const x = x0 + (x1 - x0) * t;
        const z = z0 + (z1 - z0) * t;
        const n = noise(side, t);
        innerPts.push({ x: x + ox * n * 4, z: z + oz * n * 4, c: tint(t, side) });
        outerPts.push({ x: x + ox * (distance + n * distance * 0.28), z: z + oz * (distance + n * distance * 0.28), c: outerTint(t, side) });
      }
      for (let i = 0; i < seg; i++) {
        const a = innerPts[i], b = innerPts[i + 1], c = outerPts[i + 1], d = outerPts[i];
        vert(a.x, a.z, a.c); vert(b.x, b.z, b.c); vert(c.x, c.z, c.c);
        vert(a.x, a.z, a.c); vert(c.x, c.z, c.c); vert(d.x, d.z, d.c);
      }
      return { first: { inner: innerPts[0], outer: outerPts[0] }, last: { inner: innerPts[seg], outer: outerPts[seg] } };
    }
    const north = band(cx - hx, cz - hz, cx + hx, cz - hz, 0, -1, 0, sideFeather("north"));
    const east = band(cx + hx, cz - hz, cx + hx, cz + hz, 1, 0, 1, sideFeather("east"));
    const south = band(cx + hx, cz + hz, cx - hx, cz + hz, 0, 1, 2, sideFeather("south"));
    const west = band(cx - hx, cz + hz, cx - hx, cz - hz, -1, 0, 3, sideFeather("west"));
    function corner(a, b) {
      // Close the small diagonal corner wedge between the two orthogonal bands.
      vert(a.inner.x, a.inner.z, a.inner.c);
      vert(a.outer.x, a.outer.z, a.outer.c);
      vert(b.outer.x, b.outer.z, b.outer.c);
    }
    corner(north.first, west.last);
    corner(north.last, east.first);
    corner(east.last, south.first);
    corner(south.last, west.first);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const material = new THREE.MeshLambertMaterial({
      color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, flatShading: true,
    });
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.userData.worldSurface = true;
    mesh.updateMatrix();
    root.add(mesh);
    // MAP_RESERVE_V1: reserve the feather skirt's TRUE extent (per-side, so a
    // collapsed edge like feathers:{west:0} is respected — no phantom keep-out
    // toward a neighbour). Owner = the biome key, shared with its region entry.
    if (CBZ.CONFIG && CBZ.CONFIG.MAP_RESERVE_V1 && opts.owner &&
        CBZ.worldLayout && CBZ.worldLayout.mapReserve) {
      CBZ.worldLayout.mapReserve('terrain:' + opts.owner, {
        minX: cx - hx - sideFeather('west'), maxX: cx + hx + sideFeather('east'),
        minZ: cz - hz - sideFeather('north'), maxZ: cz + hz + sideFeather('south'),
      }, { owner: opts.owner, kind: 'terrain' });
    }
    return mesh;
  };

  // normalize + register a walkable region onto the live city descriptor.
  //   kind 'circle': {cx,cz,r}      kind 'rect': {minX,maxX,minZ,maxZ}
  // pad = how far past the visual edge still reads as land (beach/quay).
  CBZ.registerCityRegion = function (city, reg) {
    if (!city) city = CBZ.city && CBZ.city.arena;
    if (!city || !reg) return reg;
    city.regions = city.regions || [];
    if (reg.pad == null) reg.pad = 2;
    // `road: true` = a strip of road filed as land (a highway leg, an access
    // road, an airport link), not a place. It is never lettered on any map;
    // the road's name is drawn once along the road by the map instead.
    if (reg.road) reg.mapLabel = false;
    if (reg.kind === "circle") {
      reg.minX = reg.cx - reg.r; reg.maxX = reg.cx + reg.r;
      reg.minZ = reg.cz - reg.r; reg.maxZ = reg.cz + reg.r;
    }
    city.regions.push(reg);
    // MAP_RESERVE_V1: record this landmass footprint in the map-level ledger so
    // the post-build audit can see peer landmasses interpenetrate. Grouped by
    // biome (a POI + its causeway share a biome → never flag each other); the
    // continent "wilds" underlay is tagged so it is skipped. Pure bookkeeping —
    // does not touch the placement hash, so worldgen stays byte-identical.
    if (CBZ.CONFIG && CBZ.CONFIG.MAP_RESERVE_V1 && CBZ.worldLayout && CBZ.worldLayout.mapReserve && reg.biome) {
      CBZ.worldLayout.mapReserve('region:' + (reg.name || reg.biome), reg, {
        owner: reg.biome, kind: 'region', underlay: reg.underlay === true,
      });
    }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return reg;
  };

  // point-in-region (r shrinks for an actor's radius so it can't clip the edge)
  CBZ.cityRegionHit = function (reg, x, z, r) {
    r = r || 0;
    if (reg.kind === "circle") return Math.hypot(x - reg.cx, z - reg.cz) <= reg.r + reg.pad - r;
    return x >= reg.minX - reg.pad + r && x <= reg.maxX + reg.pad - r &&
           z >= reg.minZ - reg.pad + r && z <= reg.maxZ + reg.pad - r;
  };

  // nearest point that is ON the region (used by clampToCity + swim climb-out)
  CBZ.cityRegionClamp = function (reg, x, z, r) {
    r = r || 0;
    if (reg.kind === "circle") {
      const dx = x - reg.cx, dz = z - reg.cz, d = Math.hypot(dx, dz) || 1;
      const rad = Math.max(0, reg.r + reg.pad - r);
      if (d <= rad) return { x, z };
      return { x: reg.cx + dx / d * rad, z: reg.cz + dz / d * rad };
    }
    return {
      x: Math.max(reg.minX - reg.pad + r, Math.min(reg.maxX + reg.pad - r, x)),
      z: Math.max(reg.minZ - reg.pad + r, Math.min(reg.maxZ + reg.pad - r, z)),
    };
  };

  // is (x,z) on ANY registered landmass? (mainland/annex handled by callers)
  CBZ.cityAnyRegion = function (city, x, z, r) {
    const regs = city && city.regions; if (!regs) return null;
    for (let i = 0; i < regs.length; i++) if (CBZ.cityRegionHit(regs[i], x, z, r)) return regs[i];
    return null;
  };

  // nearest registered region whose edge is within `rad` of (x,z), else null.
  // SHARED (regionlife.js + crowd.js call this) — pure math, no rng, headless-safe.
  // Returns the region with the smallest squared distance from (x,z) to its edge
  // (0 when the point is inside it). Mirrors cityRegionHit's circle/rect split.
  CBZ.cityNearestRegion = function (city, x, z, rad) {
    const regs = city && city.regions; if (!regs || !regs.length) return null;
    let best = null, bestD = rad * rad;
    for (let i = 0; i < regs.length; i++) {
      const reg = regs[i];
      let d2;
      if (reg.kind === "circle") {
        const cd = Math.hypot(x - reg.cx, z - reg.cz) - reg.r;
        d2 = cd <= 0 ? 0 : cd * cd;
      } else {
        const ex = Math.max(reg.minX - x, 0, x - reg.maxX);
        const ez = Math.max(reg.minZ - z, 0, z - reg.maxZ);
        d2 = ex * ex + ez * ez;
      }
      if (d2 < bestD) { bestD = d2; best = reg; }
    }
    return best;
  };

  /* ==================================================================
     BIOME_ORGANIC_EDGES — "i want to make them more intentional"

     OWNER: "right now we have these square biomes basically."

     He is describing something exact. The ORGANIC field has existed for a
     long time (registerBiomeBlend / biomeBlendWeightAt above): a
     domain-warped superellipse per biome, deterministic off CBZ.hash01,
     and it already decides the LAND COVER COLOUR baked into the continent
     plate and the fill on the full map. But the FUNCTIONAL edge — the
     answer this function gives to traction, weather, wildlife, snowfall,
     spawn homes and every audit — came off `cityAnyRegion`, a rectangle
     test. So the world was painted with an irregular coastline of biomes
     and then simulated as four rectangles, and where those two disagreed
     the rectangle won. That disagreement IS the complaint.

     THE LAW, and both halves matter:

       OUTSIDE a rect, the blend claims land out to its own reach. This is
       what makes a biome big and irregular, and it is where nearly all the
       visible change is: every biome is surrounded by wilds, so its outer
       boundary becomes the warp's contour instead of a ruler line.

       INSIDE a rect, the blend may hand the point to a NEIGHBOURING biome
       that genuinely dominates it — that is what makes a shared seam warp
       BOTH ways — but it may never hand it to nothing. A biome's rect is a
       real, authored, painted floor mesh; a hole punched in it by a noise
       field would be a lie about ground the player can see, and it would
       let a cell carrying that biome's own terrain (Mount Mercy's massif
       is the live example) report as unclassified. So the rect answer is
       the FLOOR, never the ceiling.

     Cost is one blend evaluation on points that already fell through to
     one, plus one on points inside a biome rect — the same call the land
     cover makes per plate vertex, so it is a known price. Degrade-safe:
     no blend registry, or the flag off, and this is the old function.
     Revert: CBZ.CONFIG.BIOME_ORGANIC_EDGES = false.
  ================================================================== */
  const CFGW = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFGW.BIOME_ORGANIC_EDGES == null) CFGW.BIOME_ORGANIC_EDGES = true;
  // A "natural" biome is one that owns ground rather than a facility: only
  // those register a blend, so the test is simply "did this biome declare an
  // organic footprint" — no name list, and a new biome is covered for free.
  function blendFor(specs, biome) {
    if (!biome || !specs) return null;
    for (let i = 0; i < specs.length; i++) if (specs[i] && specs[i].biome === biome) return specs[i];
    return null;
  }
  // How far INSIDE its own rect is this point? (0 on the boundary.) The
  // neighbour test only runs inside a band of the edge — deep interior keeps
  // the single-compare rect answer, which is what keeps this affordable in a
  // function every ped, weather tick and audit sweep calls.
  function insideDepth(reg, x, z) {
    if (reg.kind === "circle") return (reg.r + (reg.pad || 0)) - Math.hypot(x - reg.cx, z - reg.cz);
    const p = reg.pad || 0;
    return Math.min(x - (reg.minX - p), (reg.maxX + p) - x,
                    z - (reg.minZ - p), (reg.maxZ + p) - z);
  }
  // The band is the warp's own reach — biomeBlendWeightAt displaces the query
  // point by up to `min(hx,hz)*0.13` and jitters the contour by another ~0.11
  // of it, so a seam can only wander that far. Clamped to 90..260 u: below the
  // floor a small biome would get a hard edge again, above the ceiling we
  // would be paying for interior samples no neighbour can ever reach (the
  // closest two biomes in this world are 600 u apart).
  function seamBand(spec) {
    if (!spec) return 0;
    const s = Math.min(spec.hx || 300, spec.hz || 300);
    return Math.max(90, Math.min(260, s * 0.24 + 40));
  }

  // which biome is a point in? (peds/weather/ambient can flavour by terrain)
  CBZ.cityBiomeAt = function (x, z) {
    const A = CBZ.city && CBZ.city.arena; if (!A) return "city";
    const reg = CBZ.cityAnyRegion(A, x, z, 0);
    const specs = A.biomeBlends || CBZ._biomeBlendSpecs;
    // Authored facilities/biome cores keep priority. The late continent's
    // "wilds" bands are only ownership underlay, so allow the organic biome
    // influence to extend through them. This makes the enlarged land cover
    // real to traction, weather, wildlife and snowfall—not merely a paint job.
    if (reg && reg.biome && reg.biome !== "wilds") {
      // INSIDE A RECT: only a NEIGHBOUR may take it, and only if it genuinely
      // dominates here. A facility with no organic footprint of its own (an
      // airport, a speedway, a town) is never overruled — those are buildings,
      // not ground cover, and the warp has no business inside them.
      if (CFGW.BIOME_ORGANIC_EDGES === false || !CBZ.biomeBlendDominantAt) return reg.biome;
      const own = blendFor(specs, reg.biome);
      if (!own) return reg.biome;
      // A SHAPED biome (the desert: its floor is a rectangle because a mesh
      // is, its basin is the world plan's lobes inside it) is its shape, not
      // its rect: ground in the rectangle's corners is whatever the country
      // round it is. Its floor is painted and flattened to match there, so
      // this is the truth about ground the player can see.
      if (own.shaped && CBZ.biomeBlendWeightAt(own, x, z) < 0.42) {
        const o = CBZ.biomeBlendDominantAt(specs, x, z);
        return o && o.weight >= 0.42 ? o.biome : "wilds";
      }
      if (insideDepth(reg, x, z) > seamBand(own)) return reg.biome;   // deep interior: fast path
      const near = CBZ.biomeBlendDominantAt(specs, x, z);
      if (near && near.biome !== reg.biome && near.weight >= 0.42) return near.biome;
      return reg.biome;
    }
    const hit = CBZ.biomeBlendDominantAt(specs, x, z);
    if (hit && hit.weight >= 0.42) return hit.biome;
    return reg && reg.biome ? reg.biome : "city";
  };

  // ============================================================
  //  NO-SPAWN ZONES — places a person must never spawn or idle (owner:
  //  "NPCs spawning all over the runway and inside the airport").
  //  Pure data on the live city descriptor (rebuild-safe, like regions):
  //  each zone is a rect {minX,maxX,minZ,maxZ} or circle {cx,cz,r}, plus an
  //  optional `civ: true` for zones that only bar CIVILIAN placement
  //  (restricted areas where posted staff/patrols still belong). Builders
  //  register their own hazards (island_airport's airside, the military
  //  runway); every scatter/relocation path tests citySpawnBlocked.
  // ============================================================
  CBZ.noSpawnTests = CBZ.noSpawnTests || Object.create(null);
  CBZ.registerNoSpawnZone = function (city, zone) {
    if (!city) city = CBZ.city && CBZ.city.arena;
    if (!city || !zone) return zone;
    (city.noSpawn = city.noSpawn || []).push(zone);
    return zone;
  };
  // is (x,z) inside any keep-out? `civilian` also honors civ-only zones.
  // Additionally rejects MID-ROAD points (within the driving lanes of any
  // road centreline segment): sidewalk draws sit ~6.4u off a 16u road's
  // centre, so the 5.5u half-width bars the lanes without touching them.
  const _blockNear = [];
  /* the declared keep-outs alone (no road lanes): "is this ground closed to
     people who do not belong here" — the spawners below, and the street's
     own approaches (a dealer's pitch is a street thing, not a racetrack one) */
  CBZ.cityKeepOutAt = function (x, z, pad, civilian) {
    const A = CBZ.city && CBZ.city.arena; if (!A) return false;
    pad = pad || 0;
    const zs = A.noSpawn;
    if (zs) for (let i = 0; i < zs.length; i++) {
      const s = zs[i];
      if (s.civ && !civilian) continue;
      // a SHAPED zone: its rect is the broadphase, a named test (data, so the
      // zone survives the JSON replay) says what inside it is closed. Unknown
      // test = the rect itself.
      if (s.test) {
        if (x < s.minX - pad || x > s.maxX + pad || z < s.minZ - pad || z > s.maxZ + pad) continue;
        const f = CBZ.noSpawnTests && CBZ.noSpawnTests[s.test];
        if (!f || f(x, z, pad)) return true;
        continue;
      }
      if (s.r != null) {
        const dx = x - s.cx, dz = z - s.cz, rr = s.r + pad;
        if (dx * dx + dz * dz <= rr * rr) return true;
      } else if (x >= s.minX - pad && x <= s.maxX + pad && z >= s.minZ - pad && z <= s.maxZ + pad) return true;
    }
    return false;
  };
  CBZ.citySpawnBlocked = function (x, z, pad, civilian) {
    const A = CBZ.city && CBZ.city.arena; if (!A) return false;
    pad = pad || 0;
    if (CBZ.cityKeepOutAt(x, z, pad, civilian)) return true;
    // Only the roads that can reach this point: roadrules.js's bucket grid
    // (the same one roadSegmentAt uses) instead of every road in the world
    // per call — this runs per scatter draw, per crowd relocation, per stroll
    // goal. Same exact test below, so the answer is unchanged.
    const roads = CBZ.roadsNear ? CBZ.roadsNear(x, z, 6, _blockNear) : A.roads;
    if (roads) for (let i = 0; i < roads.length; i++) {
      const r = roads[i], half = (r.len || 0) / 2;
      const along = r.vertical ? z - r.z : x - r.x;
      const perp = r.vertical ? x - r.x : z - r.z;
      if (along > -half && along < half && perp > -5.5 && perp < 5.5) return true;
    }
    return false;
  };

  // a deterministic scatter helper every biome module can share — returns
  // n {x,z} points inside a region, avoiding the keep-out zones above (the
  // promise this comment always made is now real: up to 8 redraws per point
  // steer around runways/pads/roads; if every redraw lands blocked the last
  // draw is kept, so callers always get exactly n points). Deterministic:
  // the zones are build data, so a seeded rng consumes the same draw count
  // on every client.
  CBZ.cityScatterInRegion = function (reg, n, rng, margin) {
    margin = margin || 6;
    const out = [];
    for (let i = 0; i < n; i++) {
      let x, z;
      for (let t = 0; t < 8; t++) {
        if (reg.kind === "circle") {
          const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * (reg.r - margin);
          x = reg.cx + Math.cos(a) * rr; z = reg.cz + Math.sin(a) * rr;
        } else {
          x = reg.minX + margin + rng() * (reg.maxX - reg.minX - margin * 2);
          z = reg.minZ + margin + rng() * (reg.maxZ - reg.minZ - margin * 2);
        }
        if (!CBZ.citySpawnBlocked(x, z, 0.6)) break;
      }
      out.push({ x, z });
    }
    return out;
  };

  // ============================================================
  //  METRO CITY INDEX — the planned cities (city/metro.js publishes
  //  CBZ.metroCities = [{ id, name, tier, biome, plan, group }]).
  //
  //  A metro plan is thousands of buildings and hundreds of streets over
  //  kilometres, and it is NOT in A.lots / A.roads (only its arterials are
  //  road records). Everything that has to ask "what is here" about one —
  //  the minimap drawing only what is in view, the crowd seating a walker on
  //  a pavement instead of inside a house — goes through ONE lazy 200 m
  //  bucket index per plan, built the first time it is asked for. Pure data
  //  over the plan; cached in a WeakMap so a rebuilt world starts clean.
  // ============================================================
  const METRO_CELL = 200;
  const _metroIdx = new WeakMap();
  function mKey(ix, iz) { return ix * 65536 + iz; }
  function mFile(map, x0, x1, z0, z1, item) {
    const ix0 = Math.floor(x0 / METRO_CELL), ix1 = Math.floor(x1 / METRO_CELL);
    const iz0 = Math.floor(z0 / METRO_CELL), iz1 = Math.floor(z1 / METRO_CELL);
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      const k = mKey(ix, iz); let l = map.get(k); if (!l) map.set(k, l = []); l.push(item);
    }
  }
  function ptsOk(pts) { return pts && pts.length >= 2 && pts.every(function (q) { return q && Number.isFinite(q.x) && Number.isFinite(q.z); }); }
  // { cell, streets: Map<cell, street[]>, bldgs: Map<cell, bldg[]>, parks: Map<cell, park[]> }
  // A street spanning several cells is filed in each (a query that visits
  // more than one cell can see it twice; every consumer tolerates that).
  CBZ.metroIndex = function (mc) {
    const P = mc && mc.plan; if (!P) return null;
    let I = _metroIdx.get(P);
    if (I) return I;
    I = { cell: METRO_CELL, streets: new Map(), bldgs: new Map(), parks: new Map() };
    for (const st of P.streets || []) {
      if (!ptsOk(st.pts)) continue;
      let x0 = 1e18, x1 = -1e18, z0 = 1e18, z1 = -1e18;
      for (const q of st.pts) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.z < z0) z0 = q.z; if (q.z > z1) z1 = q.z; }
      const h = (st.w || 10) / 2;
      mFile(I.streets, x0 - h, x1 + h, z0 - h, z1 + h, st);
    }
    for (const b of P.bldgs || []) {
      if (!Number.isFinite(b.x) || !Number.isFinite(b.z)) continue;
      const r = Math.hypot(b.w || 0, b.d || 0) / 2;          // bounding circle of the rotated box
      mFile(I.bldgs, b.x - r, b.x + r, b.z - r, b.z + r, b);
    }
    for (const k of P.parks || []) {
      if (![k.x0, k.x1, k.z0, k.z1].every(Number.isFinite)) continue;
      mFile(I.parks, k.x0, k.x1, k.z0, k.z1, k);
    }
    _metroIdx.set(P, I);
    return I;
  };
  // visit every item of `kind` ('streets'|'bldgs'|'parks') filed in a cell
  // the box [x0..x1]x[z0..z1] touches; fn(item) may be called twice for one
  // item that spans cells.
  CBZ.metroEach = function (mc, kind, x0, x1, z0, z1, fn) {
    const I = CBZ.metroIndex(mc); if (!I) return;
    const map = I[kind]; if (!map) return;
    const ix0 = Math.floor(x0 / METRO_CELL), ix1 = Math.floor(x1 / METRO_CELL);
    const iz0 = Math.floor(z0 / METRO_CELL), iz1 = Math.floor(z1 / METRO_CELL);
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      const l = map.get(mKey(ix, iz)); if (!l) continue;
      for (let i = 0; i < l.length; i++) fn(l[i]);
    }
  };
  // which metro city's plan bounds hold (x,z) (+pad)? null when none.
  CBZ.metroCityAt = function (x, z, pad) {
    const L = CBZ.metroCities; if (!L || !L.length) return null;
    const p = pad || 0;
    for (let i = 0; i < L.length; i++) {
      const B = L[i] && L[i].plan && L[i].plan.bounds; if (!B) continue;
      if (x >= B.minX - p && x <= B.maxX + p && z >= B.minZ - p && z <= B.maxZ + p) return L[i];
    }
    return null;
  };
  function segD(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0;
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
  }
  function polyD(pts, x, z) {
    let d = 1e18;
    for (let i = 0; i + 1 < pts.length; i++) { const e = segD(x, z, pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z); if (e < d) d = e; }
    return d;
  }
  // is (x,z) open ground in this metro — not inside a building footprint
  // (oriented box, same convention as metroplan's obbCorners), not on a
  // street's carriageway, not in the river? `pad` grows every footprint.
  CBZ.metroPointOpen = function (mc, x, z, pad) {
    const P = mc && mc.plan; if (!P) return true;
    const p = pad || 0;
    let hit = false;
    CBZ.metroEach(mc, "bldgs", x - p - 1, x + p + 1, z - p - 1, z + p + 1, function (b) {
      if (hit) return;
      const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), dx = x - b.x, dz = z - b.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) <= b.w / 2 + p && Math.abs(lz) <= b.d / 2 + p) hit = true;
    });
    if (hit) return false;
    CBZ.metroEach(mc, "streets", x - p - 1, x + p + 1, z - p - 1, z + p + 1, function (st) {
      if (hit || !ptsOk(st.pts)) return;
      if (polyD(st.pts, x, z) < (st.w || 10) / 2 - 0.3 + p) hit = true;
    });
    if (hit) return false;
    const R = P.river;
    // (the plan's own riverDist knows an island river's arms; the centreline does not)
    if (R && ptsOk(R.pts) && (P.riverDist ? P.riverDist(x, z) : polyD(R.pts, x, z)) < (R.half || 0) + 4 + p) return false;
    return true;
  };
  // A PAVEMENT point in a ring [rMin, rMax] around (x,z): a nearby street,
  // a random spot along it, stepped out past its kerb onto the footway, and
  // only kept if that footway is open ground. This is where a person in a
  // metro stands — never mid-block inside a house, never on a local street
  // (locals are geometry, not road records, so citySpawnBlocked cannot see
  // them). null when no try lands. rnd defaults to Math.random.
  const _mStreets = [];
  CBZ.metroSidewalkPoint = function (mc, x, z, rMin, rMax, rnd, tries) {
    if (!mc || !mc.plan) return null;
    rnd = rnd || Math.random;
    _mStreets.length = 0;
    CBZ.metroEach(mc, "streets", x - rMax, x + rMax, z - rMax, z + rMax, function (st) {
      if (st.k !== "rural" && ptsOk(st.pts)) _mStreets.push(st);
    });
    if (!_mStreets.length) return null;
    const lo2 = rMin * rMin, hi2 = rMax * rMax;
    for (let t = 0; t < (tries || 10); t++) {
      const st = _mStreets[(rnd() * _mStreets.length) | 0];
      const pts = st.pts, si = (rnd() * (pts.length - 1)) | 0;
      const a = pts[si], b = pts[si + 1];
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
      if (!(L > 0.5)) continue;
      // bias the spot toward the ring: project the centre onto the segment,
      // then scatter within the ring's reach of that foot
      const u0 = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (L * L)));
      const u = Math.max(0, Math.min(1, u0 + (rnd() * 2 - 1) * (rMax / L)));
      const side = rnd() < 0.5 ? -1 : 1, off = (st.w || 10) / 2 + 1.6;
      const px = a.x + dx * u + (-dz / L) * off * side, pz = a.z + dz * u + (dx / L) * off * side;
      const d2 = (px - x) * (px - x) + (pz - z) * (pz - z);
      if (d2 < lo2 || d2 > hi2) continue;
      if (!CBZ.metroPointOpen(mc, px, pz, 0.4)) continue;
      return { x: px, z: pz };
    }
    return null;
  };

  // ============================================================
  //  BIOME WORK-ANCHORS — where a biome NPC actually WORKS.
  //
  //  WHY: the city has a full utility/schedule job brain (aigoals.js) but a
  //  farmer/rancher/ranger/soldier on a biome has a job LABEL that resolves to
  //  NOTHING — there is no shopLot out in the open valley. A work-anchor is the
  //  biome's answer: a small data record published from the geometry a biome
  //  already built (a field parcel, the barn, the gate, the trailhead, the
  //  slope, the apron) that the SAME schedule/goal/nav routes a worker to. The
  //  farmer grows food in his field, the soldier guards the gate, the ranger
  //  walks the trail — a real WHY, on the same brain the mainland uses.
  //
  //  Pure DATA (no geometry, no THREE) — registered by the biome builders,
  //  reset with the world so a fresh run starts clean. officejobs.js owns the
  //  claim/release (the desk-claim pattern); aigoals.js owns the routing +
  //  the 'fieldwork'/patrol resolver.
  //
  //  Record shape:
  //    { biome, kind, x, z, role,
  //      spots:[{x,z}...],   // 2-3 task points the worker cycles
  //      home:{x,z}|null,    // where the worker sleeps (optional)
  //      cap,                // max simultaneous workers
  //      occupants:[] }      // live peds holding a slot (never serialized)
  // ============================================================
  CBZ.cityWorkAnchors = CBZ.cityWorkAnchors || [];

  CBZ.registerWorkAnchor = function (a) {
    if (!a || typeof a.x !== "number" || typeof a.z !== "number") return null;
    // normalize: a kind is required to route to it; default a single task spot
    // at the anchor itself so a fieldwork goal always has somewhere to stand.
    if (!a.kind) a.kind = "work";
    if (!a.spots || !a.spots.length) a.spots = [{ x: a.x, z: a.z }];
    a.cap = a.cap == null ? 3 : a.cap;
    a.occupants = [];                 // live, never serialized
    a.patrol = !!a.patrol;
    CBZ.cityWorkAnchors.push(a);
    return a;
  };

  // wipe for a fresh city (called from cityWorldGeo below before builders run,
  // so the new run's anchors are the only ones in the list).
  CBZ.cityWorkAnchorsReset = function () {
    if (!CBZ.cityWorkAnchors) { CBZ.cityWorkAnchors = []; return; }
    CBZ.cityWorkAnchors.length = 0;
  };

  /* =====================================================================
     CITY SLICES — the landmass half (core/slice.js has the whole story).

     A slice boot skips every landmass builder whose drawn footprint misses
     the slice's keep circle. Two things make that safe:
       1. TERRAIN ALWAYS RUNS. A builder that registers a ground-height
          oracle or draws a far-fogged surface shapes the horizon (the
          continent plate reads every oracle), so it is never skipped.
       2. DATA IS REPLAYED. A skipped builder's registrations (regions,
          roads, water bodies, no-spawn zones, biome blends, frontier
          records) are replayed from the manifest, so the continent's plate,
          coast and relief, the map and the road graph are the full city's.
     The footprint and the data are MEASURED by tools/city-slice-trace.mjs
     (a full boot with ?sliceTrace=1 runs the recorder below) and written to
     src/city/slice_manifest.js. A manifest for another seed is ignored and
     every builder runs: slow, never wrong.
     ===================================================================== */
  const SLICE_CELL = 400;                         // footprint grid, metres
  // three terrain builders push onto the list without addLandmass (no bootKey)
  const bkey = function (b) { return b.bootKey || ("order:" + b.order); };
  // passes that run OTHER builders' deferred work (roadrules' gap pass draws
  // the queued kerb/rail runs of whoever queued them): never skipped.
  // WOODS ARE HORIZON (core/sight.js): Redhollow and the backdrop hills'
  // forest are seen from the air kilometres past any keep circle, so they are
  // built at boot like terrain; their tree pools are never pruned (slice.js
  // isHorizon) while their cabins and props still park with the stream.
  // Skipped, a whole wood planted itself in view the moment the streamer
  // reached it ("you see the bare ground, and then the trees spawn in").
  // On phone, do NOT force lm:biome_forest.js (3.2 km away, well past 380 m
  // phone fog) into SLICE_ALWAYS; its data replays from the manifest and it
  // streams in smoothly as the player drives northwest.
  const SLICE_ALWAYS = new Set(CBZ.deviceClass === "phone"
    ? ["lm:roadrules.js#2", "lm:wildnature.js"]
    : ["lm:roadrules.js#2", "lm:biome_forest.js", "lm:wildnature.js"]);
  const REPLAY_ARRAYS = ["regions", "roads", "waterBodies", "noSpawn", "frontierRoads", "frontierLandmarks"];

  // A JSON-safe copy: plain numbers/strings/arrays/objects only. Drops
  // functions, THREE objects and cycles. Depth-limited (road point lists sit
  // at depth 2-3).
  function sliceClone(v, depth, seen) {
    if (v == null || typeof v === "number" || typeof v === "string" || typeof v === "boolean") {
      return (typeof v === "number" && !Number.isFinite(v)) ? null : v;
    }
    if (typeof v !== "object" || depth > 5) return undefined;
    if (v.isObject3D || v.isMaterial || v.isBufferGeometry || v.isTexture || v.isGeometry) return undefined;
    if (seen.has(v)) return undefined;
    seen.add(v);
    if (Array.isArray(v) || ArrayBuffer.isView(v)) {
      const out = [];
      for (let i = 0; i < v.length; i++) { const c = sliceClone(v[i], depth + 1, seen); out.push(c === undefined ? null : c); }
      seen.delete(v);
      return out;
    }
    if (v.isVector3) { seen.delete(v); return { x: v.x, y: v.y, z: v.z }; }
    if (v.isVector2) { seen.delete(v); return { x: v.x, y: v.y }; }
    const o = {};
    for (const k of Object.keys(v)) {
      if (k === "_openCache" || k === "_qSeen") continue;       // live caches, not data
      const c = sliceClone(v[k], depth + 1, seen); if (c !== undefined) o[k] = c;
    }
    seen.delete(v);
    return o;
  }

  function slicePlan(list) {
    const M = CBZ.SLICE_MANIFEST;
    const seedOk = M && (M.seed == null || M.seed === (CBZ.WORLD_SEED != null ? CBZ.WORLD_SEED : (CBZ.CONFIG && CBZ.CONFIG.WORLD_SEED)));
    const plan = { skip: new Set(), recs: {}, always: [], manifest: !!(M && seedOk) };
    if (!plan.manifest) { console.warn("[slice] no manifest for this seed — every landmass builder runs (node tools/city-slice-trace.mjs)"); return plan; }
    for (const b of list) {
      const rec = M.builders[bkey(b)];
      if (!rec) continue;                           // unknown builder: run it
      if (rec.terrain || SLICE_ALWAYS.has(bkey(b))) { plan.always.push(bkey(b)); continue; }
      // no drawn footprint = a logic/data pass (road rules, the water field,
      // the store shelves): cheap, and other systems need it. Always runs.
      if (!rec.cells.length && !rec.wide) continue;
      let hit = false;
      for (const c of rec.cells) {
        const minX = c[0] * SLICE_CELL, minZ = c[1] * SLICE_CELL;
        if (CBZ.sliceKeepsRect(minX, minX + SLICE_CELL, minZ, minZ + SLICE_CELL)) { hit = true; break; }
      }
      if (!hit) for (const r of (rec.data.regions || [])) {
        if (r && CBZ.sliceKeepsRect(r.minX, r.maxX, r.minZ, r.maxZ)) { hit = true; break; }
      }
      if (!hit && rec.wide) hit = true;             // spans the map: run it, prune later
      if (!hit) { plan.skip.add(bkey(b)); plan.recs[bkey(b)] = rec; }
    }
    return plan;
  }

  // returns the records it pushed, by array, so a streamed late build can
  // swap them for the real ones (core/citystream.js)
  function sliceReplay(city, rec) {
    const d = rec && rec.data, out = {}; if (!d) return out;
    const note = function (k, x) { (out[k] = out[k] || []).push(x); };
    for (const r of (d.regions || [])) { const x = CBZ.registerCityRegion(city, Object.assign({}, r)); if (x) note("regions", x); }
    for (const w of (d.waterBodies || [])) { const x = CBZ.registerCityWaterBody(city, Object.assign({}, w)); if (x) note("waterBodies", x); }
    for (const k of ["roads", "noSpawn", "frontierRoads", "frontierLandmarks"]) {
      if (!d[k] || !d[k].length) continue;
      const arr = (city[k] = city[k] || []);
      for (const x of d[k]) { const c = Object.assign({}, x); arr.push(c); note(k, c); }
    }
    for (const bl of (d.biomeBlends || [])) { const c = Object.assign({}, bl); CBZ._biomeBlendSpecs.push(c); note("biomeBlends", c); }
    // THE BUILDINGS IT WOULD RAISE (measured by the trace): their far copies
    // stand on the horizon before the builder runs (city/metro.js BUILT)
    if (d.farBldgs && d.farBldgs.length) { CBZ.farReplay = CBZ.farReplay || []; for (const f of d.farBldgs) CBZ.farReplay.push(f); }
    return out;
  }

  /* THE RECORDER (?sliceTrace=1, tools/city-slice-trace.mjs only). After
     every builder: which objects are new under city.root and the scene,
     where they are (400 m cells), whether any of it is terrain, and the
     plain data it registered. Costs a full tree walk per builder — a trace
     boot is slow on purpose; a normal boot never runs this. */
  function sliceTraceBegin(city) {
    const THREE = window.THREE;
    const seen = new WeakSet();
    const out = (CBZ.SLICE_TRACE_OUT = { seed: CBZ.WORLD_SEED != null ? CBZ.WORLD_SEED : (CBZ.CONFIG && CBZ.CONFIG.WORLD_SEED), cell: SLICE_CELL, builders: {} });
    const box = new THREE.Box3(), v = new THREE.Vector3(), m4 = new THREE.Matrix4();
    function mark(root) { if (root) root.traverse(function (o) { seen.add(o); }); }
    mark(CBZ.scene);
    let lens = null, provN = 0, blendN = 0, colN = 0, platN = 0, shellN = 0;
    const shellsOf = function () { return (city.root && city.root.userData && city.root.userData.shells) || []; };
    function isTerrain(o) {
      const u = o.userData || {};
      if (u.worldSurface || u.terrain || u.terrainFar || u.horizon || u.metroFar || u.farLod != null) return true;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      return !!(m && m.userData && m.userData._cbzFogScaled);
    }
    return {
      before: function () {
        lens = {};
        for (const k of REPLAY_ARRAYS) lens[k] = city[k] ? city[k].length : 0;
        provN = CBZ._cityGroundHeightProviders.length; blendN = CBZ._biomeBlendSpecs.length;
        colN = (CBZ.colliders || []).length; platN = (CBZ.platforms || []).length;
        shellN = shellsOf().length;
      },
      after: function (b, ms) {
        const cells = new Set(); let wide = false, surface = false, meshes = 0, tris = 0;
        const addRect = function (minX, maxX, minZ, maxZ) {
          if (!(maxX >= minX) || !(maxZ >= minZ)) return;
          const x0 = Math.floor(minX / SLICE_CELL), x1 = Math.floor(maxX / SLICE_CELL);
          const z0 = Math.floor(minZ / SLICE_CELL), z1 = Math.floor(maxZ / SLICE_CELL);
          if ((x1 - x0 + 1) * (z1 - z0 + 1) > 400) { wide = true; return; }
          for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) cells.add(x + "," + z);
        };
        CBZ.scene.updateWorldMatrix(true, true);   // not updateMatrixWorld: matrixskip.js skips the hidden city root (cells would be LOCAL coordinates)
        CBZ.scene.traverse(function (o) {
          if (seen.has(o)) return;
          seen.add(o);
          if (!o.isMesh && !o.isInstancedMesh && !o.isPoints && !o.isLine) return;
          meshes++;
          const g = o.geometry; if (!g) return;
          if (!g.boundingBox) { try { g.computeBoundingBox(); } catch (e) { return; } }
          if (!g.boundingBox) return;
          const pos = g.attributes && g.attributes.position;
          if (pos) tris += (g.index ? g.index.count : pos.count) / 3;
          if (isTerrain(o)) { surface = true; return; }
          if (o.isInstancedMesh) {
            const r = g.boundingBox.min.distanceTo(g.boundingBox.max) / 2;
            for (let i = 0; i < o.count; i++) {
              o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld);
              addRect(v.x - r, v.x + r, v.z - r, v.z + r);
            }
            return;
          }
          box.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
          addRect(box.min.x, box.max.x, box.min.z, box.max.z);
        });
        const cols = CBZ.colliders || [];
        for (let i = colN; i < cols.length; i++) { const c = cols[i]; if (c) addRect(c.minX, c.maxX, c.minZ, c.maxZ); }
        const pl = CBZ.platforms || [];
        for (let i = platN; i < pl.length; i++) { const p = pl[i]; if (p) addRect(p.minX, p.maxX, p.minZ, p.maxZ); }
        // TERRAIN = never skipped. A ground-height oracle shapes the horizon
        // (the continent plate samples every oracle), and a builder that
        // draws ONLY far-fogged surface is pure horizon. A builder that draws
        // a pad under its town is not terrain: skipped, the continent plate
        // and the replayed biome blends paint that ground from afar.
        const oracle = CBZ._cityGroundHeightProviders.length > provN;
        const terrain = oracle || (surface && cells.size === 0);
        const data = {};
        for (const k of REPLAY_ARRAYS) {
          const arr = city[k] || [];
          if (arr.length > lens[k]) data[k] = arr.slice(lens[k]).map(function (x) { return sliceClone(x, 0, new WeakSet()); });
        }
        if (CBZ._biomeBlendSpecs.length > blendN) data.biomeBlends = CBZ._biomeBlendSpecs.slice(blendN).map(function (x) { return sliceClone(x, 0, new WeakSet()); });
        // every shell it raised, as its far copy needs it (city/metro.js BUILT)
        const sh = shellsOf();
        if (sh.length > shellN) {
          data.farBldgs = [];
          for (let i = shellN; i < sh.length; i++) {
            const q = sh[i];
            if (!q || q.park || !(q.w > 1 && q.d > 1 && q.h > 1)) continue;
            data.farBldgs.push({ x: Math.round(q.ox * 100) / 100, z: Math.round(q.oz * 100) / 100, y: q.group && q.group.position ? q.group.position.y : 0,
              w: q.w, d: q.d, h: q.h, storeys: q.storeys, fh: q.FH, color: q.wallColor, facade: q.facade, masonry: !!q.masonry });
          }
        }
        out.builders[bkey(b)] = {
          order: b.order, ms: Math.round(ms), terrain: terrain, oracle: oracle, surface: surface, wide: wide, meshes: meshes, tris: Math.round(tris),
          colliders: cols.length - colN, cells: [...cells].map(function (s) { return s.split(",").map(Number); }), data: data,
        };
      },
    };
  }

  // (also run on content a streamed city builds late: core/citystream.js)
  CBZ.cityWorldFogSweep = function (rootObj) {
    const city = { root: rootObj };
    if (CBZ.CONFIG && CBZ.CONFIG.WORLD_SURFACE_FOG == null) CBZ.CONFIG.WORLD_SURFACE_FOG = true;
    if ((!CBZ.CONFIG || CBZ.CONFIG.WORLD_SURFACE_FOG !== false) && CBZ.terrainFogScale && city.root) {
      city.root.traverse(function (o) {
        if (!o.isMesh || !o.userData || !o.userData.worldSurface) return;
        const m = o.material;
        if (!m || m.isShaderMaterial) return;
        // the tag doubles as the dedupe: terrainFogScale sets it, so a shared
        // material is wrapped exactly once (and a small mesh that fails the
        // size gate below never blocks a big sibling from adopting later)
        if (m.userData && m.userData._cbzFogScaled) return;
        const g = o.geometry;
        if (!g) return;
        if (!g.boundingSphere) { try { g.computeBoundingSphere(); } catch (e) { return; } }
        if (!g.boundingSphere || !(g.boundingSphere.radius * Math.max(o.scale.x, o.scale.z) >= 60)) return;
        CBZ.terrainFogScale(m, 0.10);
        m.needsUpdate = true;
      });
    }
  };

  // world.js calls this once, after the original expansion island. Runs every
  // registered landmass builder in order; each is independently try/caught so
  // one bad biome can never take down the rest of the world.
  // (a build that can stop, config.js CBZ.steps: after every builder, and inside one
  // that publishes its own steps)
  CBZ.cityWorldGeo = CBZ.steps(function* (city) {
    city.regions = city.regions || [];
    CBZ._biomeBlendSpecs.length = 0;
    city.biomeBlends = CBZ._biomeBlendSpecs;
    {
      const L = CBZ._cityGroundHeightProviders;
      let k = 0;
      for (let i = 0; i < L.length; i++) if (L[i] && !L[i].build) L[k++] = L[i];
      L.length = k;
    }
    CBZ._worldGeoRan = true;
    CBZ.farReplay = [];               // the skipped builders' buildings, replayed below
    CBZ.cityWorkAnchorsReset();       // anchors are rebuilt by the biome builders
    // World geometry is assembled by several modules. Start every pass with
    // one shared, idempotent occupancy view seeded from the already-built
    // mainland/annex colliders, so later biomes cannot unknowingly decorate
    // an earlier road, lot, or landmark.
    if (CBZ.placement) {
      CBZ.placement.reset();
      if (CBZ.worldLayout && CBZ.worldLayout.reset) CBZ.worldLayout.reset();
      if (CBZ.placement.seedFromColliders) CBZ.placement.seedFromColliders();
    }
    // Reserve City Beach + Pier/Dock and the Downtown Harbour Moat in the
    // map ledger up front so no landmass/govcomplex can ever claim them.
    if (CBZ.worldLayout && CBZ.worldLayout.mapReserve && isFinite(city.minX)) {
      CBZ.worldLayout.mapReserve("beach:city", { minX: -162, maxX: 22, minZ: -935, maxZ: -865 }, { owner: "beach", kind: "beach" });
      CBZ.worldLayout.mapReserve("moat:north", { minX: city.minX - 95, maxX: city.maxX + 95, minZ: city.minZ - 95, maxZ: city.minZ - 28 }, { owner: "moat", kind: "moat" });
      CBZ.worldLayout.mapReserve("moat:south", { minX: city.minX - 95, maxX: city.maxX + 95, minZ: city.maxZ + 28, maxZ: city.maxZ + 95 }, { owner: "moat", kind: "moat" });
      CBZ.worldLayout.mapReserve("moat:west",  { minX: city.minX - 95, maxX: city.minX - 28, minZ: city.minZ - 95, maxZ: city.maxZ + 95 }, { owner: "moat", kind: "moat" });
      CBZ.worldLayout.mapReserve("moat:east",  { minX: city.maxX + 28, maxX: city.maxX + 95, minZ: city.minZ - 95, maxZ: city.maxZ + 95 }, { owner: "moat", kind: "moat" });
    }
    const list = CBZ._landmassBuilders.slice().sort((a, b) => a.order - b.order);
    const boot = CBZ.bootStep;
    // queue each builder's new programs for the GPU while the next builder
    // runs (core/fxwarm.js). Ground slabs wait: the fog sweep below rewrites
    // their shaders, and mode.js queues the finished world after the batch.
    const deferSurface = function (o) { return !!(o.userData && o.userData.worldSurface); };
    // CITY SLICES (core/slice.js): which builders this boot runs. With no
    // slice, sliceDecide says "run" for every one and nothing below changes.
    const trace = CBZ.SLICE_TRACE ? sliceTraceBegin(city) : null;
    const plan = !CBZ.frontier && CBZ.slice ? slicePlan(list) : null;
    for (const b of list) {
      if (boot) boot(b.bootKey);          // the loading meter's per-builder tick
      if (plan && plan.skip.has(bkey(b))) {
        const replayed = sliceReplay(city, plan.recs[bkey(b)]);
        if (CBZ.streamQueueBuilder) CBZ.streamQueueBuilder(bkey(b), plan.recs[bkey(b)], b.fn, replayed);
        continue;
      }
      const t0 = trace ? performance.now() : 0;
      if (trace) trace.before(b);
      const k0 = city.root ? city.root.children.length : 0;
      try { yield* CBZ.stepped(b.fn, null, [city, true]); } catch (e) { console.error("[landmass]", e); }
      // who drew it (memory census, core/citystream.js parked-job reports)
      if (city.root) for (let i = k0; i < city.root.children.length; i++) { const o = city.root.children[i]; if (o.userData && !o.userData._builder) o.userData._builder = bkey(b); }
      if (trace) trace.after(b, performance.now() - t0);
      if (CBZ.shaderQueue && city.root) CBZ.shaderQueue(city.root, { skip: deferSurface });
      yield;
    }
    if (plan) CBZ.slicePlanResult = { ran: list.length - plan.skip.size, skipped: [...plan.skip], always: plan.always, manifest: !!plan.manifest };
    // ---- FOG-RATE HARMONY SWEEP (owner, from the air: "city areas look
    // bright and rendered while the ground around them is grayer… the same
    // with mountains — computer generated and dumb") ------------------------
    // The continent plate fogs at 0.08x and the mountain landmarks at 0.12x,
    // but every OTHER authored ground slab — settlement pads, mini-city pads,
    // island aprons, biome floors — fogged at the full 1.0x rate, so from any
    // altitude each one washed toward the fog colour ~10x faster than the
    // country it sits in and read as a differently-lit sticker. Every slab
    // already self-identifies (userData.worldSurface), so ONE sweep gives the
    // whole map a single atmospheric family instead of editing a dozen
    // builders: big worldSurface meshes adopt the shared terrainFogScale.
    // Hand-dialled materials are tagged and skipped; ShaderMaterials (the
    // sea) own their fog; small meshes (< 60m radius) are props, not ground.
    CBZ.cityWorldFogSweep(city.root);
    // MAP_RESERVE_V1: regression alarm. After every landmass is placed, report
    // any two PEER landmasses (biome floors, skirts, massifs, island POIs) that
    // interpenetrate — the owner's "terrain overlaps terrain" complaint. This
    // catches overlaps the pixel world-audit misses (e.g. a mountain massif that
    // isn't a tagged worldSurface). A clean world logs nothing.
    if (CBZ.CONFIG && CBZ.CONFIG.MAP_RESERVE_V1 && CBZ.worldLayout && CBZ.worldLayout.mapAudit) {
      try {
        const hits = CBZ.worldLayout.mapAudit();
        for (const h of hits) {
          console.warn("[map-reserve] " + h.tier + " overlap: " + h.a + " (" + h.aKind + ") x " +
            h.b + " (" + h.bKind + ") · " + h.area + " m2, " + h.contain + "% of smaller @ (" +
            h.at.x + "," + h.at.z + ")");
        }
      } catch (e) { console.error("[map-reserve]", e); }
    }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  });
})();
