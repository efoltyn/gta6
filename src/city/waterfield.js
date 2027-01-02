/* ============================================================
   city/waterfield.js — ONE WATER TRUTH FOR RENDERING + GAMEPLAY.

   The rendered continent already owns a signed shoreline function, but the
   player swimmer, boats and aquatic wildlife each used unrelated rectangle /
   radius guesses.  Fish consequently crossed whole islands.  This module
   turns the rendered shoreline into a small navigation field:

     shoreAt(x,z)       +land / -water signed coast distance
     depthAt(x,z)       gameplay bathymetry derived from that distance
     surfaceY(x,z,t)    live surface height — see the note below
     surfaceSlope(...)  dY/dx, dY/dz of that same surface (buoyancy/pitch)
     currentAt(x,z,t)   slow deterministic ocean current
     moveInWater(...)   shore feelers + inward/tangent steering
     nearestWater(...)  closest-valid-point recovery for spawns/births

   surfaceY() USED TO BE a hand-typed CPU copy of world.js's GLSL swell math,
   with a comment asking future editors to keep the coefficients "byte-for-byte
   in sync".  It no longer is: world/water_spec.js owns ONE swell table, GENERATES
   the GLSL from it, and exposes CBZ.waterWaveHeight() as the CPU evaluation of
   the very same table.  The render and the query cannot drift apart any more.

   `isSurfaceWater` excludes bridge decks (cars/people stand on them).
   `isNavigableWater` deliberately does not, so sea life can pass underneath.
   That deck rule is now the ONLY difference between the two: both read the
   same coast + rainwater + surge run-up field, so a flooded street is water
   for a shark on exactly the terms it is water for a swimmer.
   No external runtime is needed and every query is allocation-free except the
   high-level helpers used for spawn/recovery.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const QUAY = 28;
  const MEAN_Y = -0.48;
  let boundArena = null;

  function arena() {
    return boundArena || (CBZ.city && CBZ.city.arena) || null;
  }

  function bindArena(A) {
    if (A) boundArena = A;
    return api;
  }

  function regionHit(r, x, z, margin) {
    margin = margin || 0;
    if (!r) return false;
    const p = (r.pad || 0) + margin;
    if (r.kind === "circle") return Math.hypot(x - r.cx, z - r.cz) <= r.r + p;
    return x >= r.minX - p && x <= r.maxX + p && z >= r.minZ - p && z <= r.maxZ + p;
  }

  // Region names never change after build: the regex runs once per region
  // object. The answer lives in a WeakMap, NOT on the region (writing
  // r._isLink added a property to every region object mid-play, a map
  // transition per region that deoptimized every water query compiled
  // against the old maps: --trace-deopt showed overDeck bailing "wrong map" /
  // "dependent prototype chain changed" in a loop).
  const _linkMemo = new WeakMap();
  function isLink(r) {
    if (!r || !r.name) return false;
    let v = _linkMemo.get(r);
    if (v === undefined) { v = /bridge|causeway|link/i.test(r.name); _linkMemo.set(r, v); }
    return v;
  }

  // THE DECK TEST READS NUMBERS, NOT REGIONS. Every water query in the game
  // (hundreds a frame: floats, buoyancy, predators, swim, wakes) asks this
  // first. It used to walk the bridge/causeway region OBJECTS, whose shapes
  // differ per region, so the loop was megamorphic and kept deoptimizing (the
  // drive's "isSurfaceWater" garbage was that code running unoptimized). The
  // link regions are copied once per regions array into one Float64Array
  // (kind, a, b, c, d, pad): the hot loop is monomorphic typed-array reads.
  //   rect:   kind 0, minX, maxX, minZ, maxZ
  //   circle: kind 1, cx, cz, r, 0
  function overDeck(A, x, z, margin) {
    if (!A) return false;
    if (_bandN && inDeckBand(x, z)) return true;
    const B = A.bridge;
    if (B && x >= B.minX - margin && x <= B.maxX + margin && z >= B.minZ - margin && z <= B.maxZ + margin) return true;
    const regs = A.regions || _noRegs;
    if (_linkOf !== regs || _linkN !== regs.length) linkPack(regs);
    const L = _linkF, n = _linkCount;
    for (let i = 0, o = 0; i < n; i++, o += 6) {
      const p = L[o + 5] + margin;
      if (L[o] === 1) {
        const dx = x - L[o + 1], dz = z - L[o + 2], rr = L[o + 3] + p;
        if (dx * dx + dz * dz <= rr * rr) return true;
      } else if (x >= L[o + 1] - p && x <= L[o + 2] + p && z >= L[o + 3] - p && z <= L[o + 4] + p) return true;
    }
    return false;
  }
  /* ---- DECK BANDS: A BUILT QUAY OR EMBANKMENT OVER THE WATER --------------
     A quay wall stands at the water, and the sea's land cut is read off ~28 m
     texels (city/world.js), so a field whose water line sits AT the wall
     leaves a strip of drawn sand in front of it wherever a texel rounds the
     other way (Kingsport's terminal had 15-45 m of it). So a built edge keeps
     the field's water line UNDER its deck, ~14 m behind the face, and the
     deck itself is declared here: a strip of quads between an inner edge (on
     the land) and an outer edge (the face, plus the 0.6 m every deck test
     allows). Over a band isSurfaceWater says "not water", exactly as over a
     bridge's link region: people and road cars stand on it, boats stop at
     its face. Sea life passes under (isNavigableWater ignores decks).
     A band is one record however long it is (a river embankment is a few
     kilometres): a box test rejects it, then a box per quad, then the quad.
       CBZ.waterDeckBand({ name, inner: [{x,z}...], outer: [{x,z}...] })
         inner/outer: matched polylines, outer is the water side.
       CBZ.waterDeckEdge(x, z, reach) -> { ex, ez, lx, lz } or null:
         the nearest point of any band's face within reach (swim.js's
         haul-out) and where a hauled-out body lands, 3 m in from it. */
  const _bands = [];
  let _bandN = 0;
  function bandQuadHit(Q, o, x, z) {
    // crossing number over the quad's four edges (works for a bent quad too)
    let inside = false;
    for (let k = 0, j = 3; k < 4; j = k++) {
      const xi = Q[o + k * 2], zi = Q[o + k * 2 + 1], xj = Q[o + j * 2], zj = Q[o + j * 2 + 1];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  }
  function inDeckBand(x, z) {
    for (let b = 0; b < _bandN; b++) {
      const B = _bands[b];
      if (x < B.minX || x > B.maxX || z < B.minZ || z > B.maxZ) continue;
      const Q = B.q, X = B.box, n = B.n;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        if (x < X[o] || x > X[o + 1] || z < X[o + 2] || z > X[o + 3]) continue;
        if (bandQuadHit(Q, i * 8, x, z)) return true;
      }
    }
    return false;
  }
  CBZ.waterDeckBand = function (rec) {
    const I = rec && rec.inner, O = rec && rec.outer;
    if (!I || !O || I.length !== O.length || I.length < 2) return null;
    const n = I.length - 1, q = new Float64Array(n * 8), box = new Float64Array(n * 4);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const c = [I[i], I[i + 1], O[i + 1], O[i]];
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (let k = 0; k < 4; k++) {
        const px = +c[k].x, pz = +c[k].z;
        q[i * 8 + k * 2] = px; q[i * 8 + k * 2 + 1] = pz;
        if (px < a0) a0 = px; if (px > a1) a1 = px; if (pz < b0) b0 = pz; if (pz > b1) b1 = pz;
      }
      box[i * 4] = a0; box[i * 4 + 1] = a1; box[i * 4 + 2] = b0; box[i * 4 + 3] = b1;
      if (a0 < minX) minX = a0; if (a1 > maxX) maxX = a1; if (b0 < minZ) minZ = b0; if (b1 > maxZ) maxZ = b1;
    }
    const B = { name: rec.name || "deck", n: n, q: q, box: box, minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ,
      outer: O.map(function (p) { return { x: +p.x, z: +p.z }; }), inner: I.map(function (p) { return { x: +p.x, z: +p.z }; }) };
    _bands.push(B); _bandN = _bands.length;
    return B;
  };
  CBZ.waterDeckBands = function () { return _bands; };
  CBZ.waterDeckEdge = function (x, z, reach) {
    let best = null, bd = reach;
    for (let b = 0; b < _bandN; b++) {
      const B = _bands[b];
      if (x < B.minX - reach || x > B.maxX + reach || z < B.minZ - reach || z > B.maxZ + reach) continue;
      const O = B.outer, I = B.inner;
      for (let i = 0; i + 1 < O.length; i++) {
        const ax = O[i].x, az = O[i].z, vx = O[i + 1].x - ax, vz = O[i + 1].z - az, L2 = vx * vx + vz * vz;
        let t = L2 > 0 ? ((x - ax) * vx + (z - az) * vz) / L2 : 0;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        const ex = ax + vx * t, ez = az + vz * t, d = Math.hypot(x - ex, z - ez);
        if (d >= bd) continue;
        // land 3 m in from the face, toward the band's inner edge
        const ix = I[i].x + (I[i + 1].x - I[i].x) * t, iz = I[i].z + (I[i + 1].z - I[i].z) * t;
        const w = Math.hypot(ix - ex, iz - ez) || 1, s = Math.min(1, 3.6 / w);
        bd = d; best = { ex: ex, ez: ez, lx: ex + (ix - ex) * s, lz: ez + (iz - ez) * s };
      }
    }
    return best;
  };
  const _noRegs = [];
  let _linkOf = null, _linkN = -1, _linkF = new Float64Array(0), _linkCount = 0;
  function linkPack(regs) {
    _linkOf = regs; _linkN = regs.length;
    let n = 0;
    for (let i = 0; i < regs.length; i++) if (isLink(regs[i])) n++;
    if (_linkF.length < n * 6) _linkF = new Float64Array(n * 6);
    let o = 0;
    for (let i = 0; i < regs.length; i++) {
      const r = regs[i];
      if (!isLink(r)) continue;
      if (r.kind === "circle") { _linkF[o] = 1; _linkF[o + 1] = +r.cx || 0; _linkF[o + 2] = +r.cz || 0; _linkF[o + 3] = +r.r || 0; _linkF[o + 4] = 0; }
      else { _linkF[o] = 0; _linkF[o + 1] = +r.minX; _linkF[o + 2] = +r.maxX; _linkF[o + 3] = +r.minZ; _linkF[o + 4] = +r.maxZ; }
      _linkF[o + 5] = +r.pad || 0;
      o += 6;
    }
    _linkCount = n;
  }

  // Legacy fallback used only before continent.js publishes the real signed
  // shoreline.  It preserves the old gameplay contract during boot.
  /* BEFORE THE CONTINENT HAS BUILT (every landmass builder that runs ahead of
     it asks here: the marina's berths, a highway deciding where it bridges,
     a yacht looking for a roadstead). The coast is the WORLD PLAN's
     (src/world/worldplan.js landAt), which is what the continent will cut it
     from, plus the harbour ring round the downtown. This used to answer
     "anything outside the city rect and every region is water", which read
     the whole open country as ocean and is how 104 of 112 marina berths were
     once laid on grass. */
  const RING0 = QUAY, RING1 = 95;      // continent.js BAY0 / BAY1
  function fallbackWater(A, x, z, allowUnderDecks) {
    if (!A || A.minX == null) return false;
    if (x >= A.minX - QUAY && x <= A.maxX + QUAY && z >= A.minZ - QUAY && z <= A.maxZ + QUAY) return false;
    if (!allowUnderDecks && overDeck(A, x, z, 0)) return false;
    const I = A.annex;
    if (I && Math.hypot(x - I.cx, z - I.cz) <= I.radius + 1.5) return false;
    const regs = A.regions || [];
    for (let i = 0; i < regs.length; i++) {
      if (allowUnderDecks && isLink(regs[i])) continue;
      if (regionHit(regs[i], x, z, 0)) return false;
    }
    const P = CBZ.worldPlan;
    if (!P || !P.landAt) return true;
    const ring = Math.max(Math.max(A.minX - x, 0, x - A.maxX), Math.max(A.minZ - z, 0, z - A.maxZ));
    if (ring > RING0 && ring < RING1) return true;
    return P.landAt(x, z) < 0;
  }

  /* THE COAST, and only the coast. `coastAt` is the honest signed distance to
     the shoreline: it is what sea life navigates by, what spawns are validated
     against and what a boat's shore feelers read. The EXPORTED `shoreAt`
     (below) adds standing rainwater on top, because everything that asks
     "is there water on me" must see a flooded street — but nothing that asks
     "can a shark swim here" may, or the megalodon takes the freeway. */
  /* terrain.shoreAt is an analytic field over the BUILT continent — pure per
     city build, but each raw call walks several noise/path fields, and every
     water question in the game (cars' overWater, peds, swim, gore, the
     groundwater flood) funnels through here per entity per frame: profiled at
     ~9% of the whole sim tick. Memoize it on a 4m corner grid with bilinear
     blending: corners hold EXACT field values, the blend between them moves
     the effective coastline by well under a metre on this smooth field, and
     the per-call cost collapses to four Map reads once a cell is warm. The
     value is a pure function of (x,z) and the terrain object, so runs (and MP
     clients) stay deterministic; a rebuilt city gets a fresh cache via the
     terrain-identity check. Far-out-of-band queries (|cell| ≥ 8000, i.e.
     ±32km) skip the cache rather than aliasing keys. */
  const MOBILE_COAST = !!CBZ.isMobileDevice;
  const COAST_GRID = MOBILE_COAST ? 8 : 4;
  /* The corner memo is TILED: 8x8 corners per Float32Array on desktop (16x16
     half-metre-quantized Int16Array on mobile to fit ~1.8 MB vs ~19.5 MB).
     The cap is 32768 tiles on desktop and 8192 on mobile (at 128m/tile, 8192
     tiles hold the entire navigable coastline without thrashing). */
  const TILE_SHIFT = MOBILE_COAST ? 4 : 3;
  const COAST_TILE = 1 << TILE_SHIFT;
  const TILE_MASK = COAST_TILE - 1;
  const COAST_TILES_MAX = MOBILE_COAST ? 8192 : 32768;
  function coastCap() { return COAST_TILES_MAX; }
  function coastTrim() {
    const P = CBZ.player && CBZ.player.pos;
    if (!P) { coastTiles.clear(); return; }
    const cx = Math.floor(P.x / COAST_GRID) + 8192, cz = Math.floor(P.z / COAST_GRID) + 8192;
    const R = (700 / COAST_GRID) >> TILE_SHIFT;
    const tx = cx >> TILE_SHIFT, tz = cz >> TILE_SHIFT;
    coastTiles.forEach(function (v, key) {
      const kx = (key / 4096) | 0, kz = key - kx * 4096;
      if (Math.abs(kx - tx) > R || Math.abs(kz - tz) > R) coastTiles.delete(key);
    });
    if (coastTiles.size >= coastCap()) coastTiles.clear();
    _ctKey = -1; _ctArr = null;
  }
  let coastTiles = new Map(), coastCacheTerrain = null;
  let _ctKey = -1, _ctArr = null;
  function coastRaw(terrain, x, z) {
    try {
      const s = +terrain.shoreAt(x, z);
      if (Number.isFinite(s)) return s;
    } catch (e) {}
    return null;
  }
  function coastClear() { coastTiles.clear(); _ctKey = -1; _ctArr = null; }
  function coastCorner(terrain, ix, iz) {
    const ux = ix + 8192, uz = iz + 8192;
    const key = (ux >> TILE_SHIFT) * 4096 + (uz >> TILE_SHIFT);
    let t = _ctArr;
    if (key !== _ctKey) {
      t = coastTiles.get(key);
      if (t === undefined) {
        if (coastTiles.size >= coastCap()) coastTrim();
        t = MOBILE_COAST
          ? new Int16Array(COAST_TILE * COAST_TILE).fill(-32768)
          : new Float32Array(COAST_TILE * COAST_TILE).fill(NaN);
        coastTiles.set(key, t);
      }
      _ctKey = key; _ctArr = t;
    }
    const k = ((ux & TILE_MASK) << TILE_SHIFT) | (uz & TILE_MASK);
    let v = t[k];
    if (MOBILE_COAST) {
      if (v === -32768) {
        const r = coastRaw(terrain, ix * COAST_GRID, iz * COAST_GRID);
        if (r === null) { t[k] = 32767; return null; }
        const q = Math.round(r * 4);
        t[k] = q < -32767 ? -32767 : (q > 32766 ? 32766 : q);
        return r;
      }
      return v === 32767 ? null : v * 0.25;
    }
    if (v !== v) {
      const r = coastRaw(terrain, ix * COAST_GRID, iz * COAST_GRID);
      t[k] = r === null ? Infinity : r;
      return r;
    }
    return v === Infinity ? null : v;
  }
  // (the last cell's corners in a typed array: a double stored into a
  // module-scope `let` is a fresh heap number, four per cell change, and the
  // queries of many entities change cell nearly every call)
  let _lcIx = null, _lcIz = 0;
  const _LCC = new Float64Array(4);
  function coastAt(x, z) {
    if (!(x === x && z === z)) return 24;       // (no place at all is dry ground)
    const A = arena();
    const terrain = A && A.mapTerrain;
    if (terrain && typeof terrain.shoreAt === "function") {
      if (coastCacheTerrain !== terrain) { coastCacheTerrain = terrain; coastClear(); _lcIx = null; }
      const gx = x / COAST_GRID, gz = z / COAST_GRID;
      const ix = Math.floor(gx), iz = Math.floor(gz);
      if (ix > -8000 && ix < 7999 && iz > -8000 && iz < 7999) {
        // Consecutive queries overwhelmingly land in the SAME cell (an
        // entity's feelers probe centimetres apart), so keep the last cell's
        // corners in locals and skip even the Map hits on a repeat.
        if (ix !== _lcIx || iz !== _lcIz) {
          const c00 = coastCorner(terrain, ix, iz), c10 = coastCorner(terrain, ix + 1, iz),
                c01 = coastCorner(terrain, ix, iz + 1), c11 = coastCorner(terrain, ix + 1, iz + 1);
          if (c00 === null || c10 === null || c01 === null || c11 === null) {
            const s0 = coastRaw(terrain, x, z);
            if (s0 !== null) return s0;
            return fallbackWater(A, x, z, true) ? -24 : 24;
          }
          _lcIx = ix; _lcIz = iz; _LCC[0] = c00; _LCC[1] = c10; _LCC[2] = c01; _LCC[3] = c11;
        }
        const fx = gx - ix, fz = gz - iz;
        return (_LCC[0] * (1 - fx) + _LCC[1] * fx) * (1 - fz) + (_LCC[2] * (1 - fx) + _LCC[3] * fx) * fz;
      }
      const s = coastRaw(terrain, x, z);
      if (s !== null) return s;
    }
    return fallbackWater(A, x, z, true) ? -24 : 24;
  }

  /* ---- THE FLOOD IS WATER FOR THE THINGS THAT LIVE IN IT ------------------
     OWNER: "gang city too and nat disaster should all have these sharks" — and
     a flooded Gang City street with a bull shark in it, and a tsunami that
     carries sharks inland, are the two pictures that sentence describes.

     NEITHER COULD HAPPEN, and the reason was inside this file. Two functions
     here answer "is there water at this point", and they were answering off
     DIFFERENT DATA:

       isSurfaceWater()    shoreAt() + floodReach() — the coast, PLUS standing
                           rainwater, PLUS how far a surge has pushed the
                           waterline inland. This is the one the player, the
                           swim/drown clock, buoyancy, the boats, the gore
                           medium and the underwater view all read, which is
                           why a tsunami floods a street for a PERSON.
       isNavigableWater()  coastAt(), and nothing else. The raw STATIC signed
                           shoreline. Surge-blind and rain-blind, by omission.

     city/tsunami.js's own header states the consequence as if it were already
     true — "the sharks read it too, and their reach is a water test, so deep
     water coming inland means what deep water coming inland means". It was not
     true. The sea rose over the seawall, the swimmer drowned in the street, and
     the shark's navigation still believed that street was dry land: wildlife.js
     tests isNavigableWater every frame and PROJECTS a body that fails it back
     to the nearest valid water, so a shark carried inland was actively teleported
     back out to sea. The file whose header promises "ONE WATER TRUTH FOR
     RENDERING + GAMEPLAY" was holding two.

     The fix is the same expression, not a second flood model. Navigable water is
     the surface field minus exactly one thing — the bridge-deck exclusion, which
     is the documented and deliberate difference between these two tests (sea
     life passes UNDER a deck; a person stands ON it).

     A species' own `clearance` still gates it, so nothing here decides which
     animals go inland: a bull shark (24 m of shore clearance) rides a surge up a
     flooded avenue and a megalodon (88 m) never leaves the deep, and neither of
     those is a rule anybody had to type.

     REVERT: CBZ.CONFIG.MARINE_FLOOD_NAV = false (?cfg_MARINE_FLOOD_NAV=0)
     restores the static-coast test verbatim. */
  function isNavigableWater(x, z, clearance) {
    clearance = Math.max(0, +clearance || 0);
    if (CBZ.CONFIG && CBZ.CONFIG.MARINE_FLOOD_NAV === false) return coastAt(x, z) < -clearance;
    return shoreAt(x, z) < -clearance + floodReach(x, z);
  }

  /* ============================================================
     GROUND WATER — THE RAIN THAT HAS NOWHERE TO GO (2026-08-03)

     OWNER: "rain makes flash flood which is gang city water slowly filling
     the ground". A surge moves the SEA, which floods a coast; it can do
     nothing for a street four kilometres inland, and that street is where
     the owner is standing. So this file — which already owns the WATER MASK
     every gameplay system asks — gains a second contribution to the same
     mask: standing water that accumulates on LAND from rainfall.

     It is not a second water system and it is emphatically not a mesh.
     It is one scalar (`gwStage`, metres of standing water measured above the
     LOCAL drainage floor) plus an optional advancing FRONT, folded into the
     three functions the rest of the game already reads:

        cityFloodDepthAt()  → max(sea surge flood, ground water)
        isSurfaceWater()    → true once the street is swim-deep
        surfaceY()          → the pond surface, where it is above the sea

     Everything downstream therefore comes free and unedited: city/swim.js's
     sink-unless-you-swim + 28 s breath + drown-through-the-killfeed, boat
     buoyancy, the gore medium, the underwater view, corpse flotation.

     WHY A *LOCAL* FLOOR. A single world-Y water table would put a hilltop
     under the same metre of water as a hollow. Real standing water is
     governed by depth-to-local-drainage: how far you sit above the lowest
     ground your neighbourhood can shed into. `gwFloor()` measures exactly
     that — the minimum CBZ.floorAt over a ring around the cell — and caches
     it per 12 m cell, so a query is one float compare when it is dry, and a
     Map hit plus one floorAt otherwise. Puddles therefore appear in the low
     spots FIRST and swell outward, which is what rain actually does.

     DETERMINISM: pure terrain arithmetic, no rng, no build-path draws.
     Flag: CBZ.CONFIG.WEATHER_GROUND_WATER (default on) — one-line revert to
     "the sea is the only water there is".
     ============================================================ */
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.WEATHER_GROUND_WATER == null) CFG.WEATHER_GROUND_WATER = true;

  const GW_CELL = 12;        // metres per drainage cell (a street's width)
  const GW_RING = 54;        // metres — the neighbourhood a cell drains into
  const GW_RING_N = 8;       // ring samples per cell (once, then cached)
  const GW_CACHE_MAX = 8000; // cells kept; blown away wholesale when exceeded
  // REPORTED, NOT ENFORCED. city/swim.js owns the swim/stand thresholds
  // (SWIM_DEPTH 1.35 / STAND_DEPTH 1.05) and reads them off the depth this
  // file hands it, so there is exactly one place those numbers live. This
  // constant only exists so the audit can print what they are.
  const GW_SWIM = 1.35;
  const gwCache = new Map();
  let gwStage = 0;           // metres above the local drainage floor
  let gwField = null;        // a routed flood (systems/flashflood.js), when live
  let gwPeak = 0;            // deepest stage this event (audit evidence)

  function gwFloorAt(x, z) {
    const ix = Math.floor(x / GW_CELL), iz = Math.floor(z / GW_CELL);
    const key = ix * 131071 + iz;
    const hit = gwCache.get(key);
    if (hit !== undefined) return hit;
    const F = CBZ.floorAt;
    const cx = (ix + 0.5) * GW_CELL, cz = (iz + 0.5) * GW_CELL;
    let lo = F ? +F(cx, cz) : 0;
    if (!Number.isFinite(lo)) lo = 0;
    if (F) {
      for (let i = 0; i < GW_RING_N; i++) {
        const a = (i / GW_RING_N) * Math.PI * 2;
        const h = +F(cx + Math.cos(a) * GW_RING, cz + Math.sin(a) * GW_RING);
        if (Number.isFinite(h) && h < lo) lo = h;
      }
    }
    if (gwCache.size >= GW_CACHE_MAX) gwCache.clear();
    gwCache.set(key, lo);
    return lo;
  }
  // A rebuilt world is a different terrain: never answer from the old one.
  CBZ.groundWaterForget = function () { gwCache.clear(); };

  /* THE ONE WRITER'S SEAM. systems/weather.js owns the accumulation model
     (rain fills, dry drains) and pushes the result here every frame; a
     disaster asserts a level through CBZ.weatherDrive({pool}). Nothing else
     should call this — the field is a consequence of weather, not a toy. */
  CBZ.groundWaterSet = function (m) {
    gwStage = Number.isFinite(+m) && +m > 0 ? +m : 0;
    if (gwStage > gwPeak) gwPeak = gwStage;
    return gwStage;
  };
  CBZ.groundWater = function () { return gwStage; };

  /* A ROUTED FLOOD (2026-10-14). The scalar stage above is rain standing in
     the low spots; a flash flood is water MOVING down the drainage, and that
     is a 2-D solve (systems/flashflood.js: local-inertial shallow water over
     the terrain). While one is live it IS the ground water: every query in
     this block answers from it, so the swimmer, the knock-down physics, the
     bots, buoyancy and gore all meet the same water the player sees. The
     field object carries depthAt / levelAt / flowAt. It replaced the old
     straight-line "front" term (a plane swept across the island at a fixed
     speed regardless of the ground), which is deleted. */
  CBZ.groundWaterFieldSet = function (f) {
    gwField = f && typeof f.depthAt === "function" ? f : null;
    return gwField;
  };
  CBZ.groundWaterField = function () { return gwField; };

  // metres of standing water at (x,z) — 0 on dry land and 0 at sea.
  function groundWaterAt(x, z) {
    if (CFG.WEATHER_GROUND_WATER === false) return 0;
    if (gwField) { const d = +gwField.depthAt(x, z); if (d > gwPeak) gwPeak = d; return d > 0.002 ? d : 0; }
    if (gwStage <= 0.001) return 0;
    // the sea is the sea; a puddle is what sits ON land
    if (coastAt(x, z) < 0) return 0;
    const stage = gwStage;
    const F = CBZ.floorAt;
    const h = F ? +F(x, z) : 0;
    const rel = h - gwFloorAt(x, z);
    const d = stage - (rel > 0 ? rel : 0);
    return d > 0.002 ? d : 0;
  }
  CBZ.groundWaterAt = groundWaterAt;
  // the water surface AT a point that has water on it (world Y), or -Infinity
  CBZ.groundWaterSurfaceY = function (x, z) {
    const d = groundWaterAt(x, z);
    if (d <= 0) return -Infinity;
    return (CBZ.floorAt ? +CBZ.floorAt(x, z) : 0) + d;
  };
  // The LEVEL of the pond this neighbourhood would hold, whether or not the
  // ground at (x,z) is under it. This is the number the rendered waterline
  // needs: a player standing on a kerb ABOVE the flood still has to see the
  // water climbing the kerb, and asking "how deep is it where I stand" (zero,
  // he is dry) would erase the flood the moment he stepped up out of it.
  CBZ.groundWaterLevelY = function (x, z) {
    // a routed flood has no single pond level: its surface is drawn from the
    // field itself (systems/flashflood.js), so the coat's pond stands down
    if (gwField) return -Infinity;
    if (gwStage <= 0.001 || CFG.WEATHER_GROUND_WATER === false) return -Infinity;
    if (coastAt(x, z) < 0) return -Infinity;
    return gwFloorAt(x, z) + gwStage;
  };

  /* THE CURRENT IN THE STREET. Floodwater runs DOWNHILL — the number that
     knocks a person down at shin depth and floats a car at two feet. A routed
     flood answers with its own solved velocity; standing rain runs off the
     slope of the ground. One allocation-free out-vector; magnitude m/s. */
  const _flow = { x: 0, z: 0, speed: 0 };
  CBZ.groundWaterFlowAt = function (x, z, out) {
    out = out || _flow;
    out.x = 0; out.z = 0; out.speed = 0;
    if (gwField) { if (CFG.WEATHER_GROUND_WATER !== false) gwField.flowAt(x, z, out); return out; }
    const d = groundWaterAt(x, z);
    if (d <= 0) return out;
    let vx = 0, vz = 0;
    // the terrain's own downhill push (the slope of the ground, not of
    // the water — the water surface is level over a drainage cell)
    const F = CBZ.floorAt;
    if (F) {
      const s = 6;
      const gx = (+F(x + s, z) - +F(x - s, z)) / (2 * s);
      const gz = (+F(x, z + s) - +F(x, z - s)) / (2 * s);
      const g = Math.hypot(gx, gz);
      if (g > 1e-4) {
        // shallow-water speed ~ sqrt(2 g h) capped by slope; kept modest so a
        // puddle does not become a river on a 1% grade
        const v = Math.min(6, Math.sqrt(19.6 * d) * Math.min(1, g * 6));
        vx += (-gx / g) * v; vz += (-gz / g) * v;
      }
    }
    out.x = vx; out.z = vz; out.speed = Math.hypot(vx, vz);
    return out;
  };

  // How far inland a surge pushes the WATERLINE. shoreAt() is a signed
  // horizontal distance to the coast in metres, so converting a vertical
  // surge into it needs a shore gradient — INUNDATE_PER_M is that gradient,
  // and 22:1 is an ordinary run-up ratio for a shallow coast. This is the
  // gameplay twin of water_spec.js's uShoreCut: one moves the rendered edge,
  // this moves the edge that swimming, buoyancy, drowning, boats, sharks and
  // the gore medium all actually ask about. They must move together or the
  // sea will look like it is over the road while the road is still dry.
  const INUNDATE_PER_M = 22;
  /* THE SURGE THAT HAS ARRIVED HERE (2026-09-27). A tsunami front has an
     edge: ahead of it the water is still at its pre-wave level, so a street
     the wall has not reached is dry however high the sea behind the wall
     already stands. CBZ.waterFrontDropAt (world/water_spec.js) is that
     difference, the same number the rendered sea is pulled down by
     (uSeaFront), so what you see and what you can swim in agree. With no
     live front it is 0 and every query below is exactly what it was. */
  function frontDrop(x, z) {
    return x != null && CBZ.waterFrontDropAt ? CBZ.waterFrontDropAt(x, z) : 0;
  }
  /* WHERE THE TSUNAMI'S OWN FLOW IS SOLVED (world/tsunami_runup.js), that is
     the answer, and not how high the sea stands at the coast: a street it has
     not come to is dry, one it stands in has that water's level. */
  const _run = {};
  function runAt(x, z) {
    const F = CBZ.tsuRunup && CBZ.tsuRunup.current ? CBZ.tsuRunup.current() : null;
    if (!F || !(F.sample(x, z, _run).in > 0.99)) return null;
    _run.river = !!F.river;
    return _run;
  }
  function floodReach(x, z) {
    const F = runAt(x, z);
    if (F && F.forced < 0.5) return 0;
    const s = (CBZ.waterSurge ? CBZ.waterSurge() : 0) - frontDrop(x, z);
    return s > 0 ? s * INUNDATE_PER_M : 0;
  }
  /* ---- THE EXPORTED SHORE QUERY: coast PLUS standing rainwater -------------
     Once a street carries GW_WET metres of water it IS water, and every system
     that decides "am I in water" from this number has to agree — otherwise the
     player wades through a rendered flood with dry-land physics.

     The conversion is not arbitrary. city/swim.js derives its wading shelf as
     `max(0, -shoreAt) * SHELF_SLOPE` with SHELF_SLOPE = 1.10, so returning
     -(depth / 1.10) makes that shelf come out at EXACTLY the metres of water
     standing on the street — the swimmer therefore enters at its own
     SWIM_DEPTH (1.35 m) and stands up again at STAND_DEPTH (1.05 m) with no
     edit to that file and no second set of thresholds to keep in sync.
     Below GW_WET the number is the honest coast distance, so a puddle you can
     splash through never turns the road into the sea. */
  const GW_WET = 0.35;          // metres — a car stalls, a person wades
  const GW_SHELF_SLOPE = 1.10;  // MUST match city/swim.js's SHELF_SLOPE
  function shoreAt(x, z) {
    const c = coastAt(x, z);
    if ((gwStage > 0.001 || gwField) && c >= 0) {
      const d = groundWaterAt(x, z);
      if (d >= GW_WET) return -d / GW_SHELF_SLOPE;
    }
    return c;
  }

  function isSurfaceWater(x, z, clearance) {
    const A = arena();
    clearance = Math.max(0, +clearance || 0);
    if (overDeck(A, x, z, 0.6)) return false;
    const terrain = A && A.mapTerrain;
    if (terrain && typeof terrain.shoreAt === "function") return shoreAt(x, z) < -clearance + floodReach(x, z);
    return fallbackWater(A, x, z, false) || groundWaterAt(x, z) >= GW_WET;
  }
  // Metres of standing water at a point that is only wet BECAUSE of a surge or
  // because the rain had nowhere to go — 0 on ordinary sea. The one read for
  // "am I in the flood", as opposed to "am I in the sea".
  CBZ.cityFloodDepthAt = function (x, z) {
    const gw = groundWaterAt(x, z);
    const F = runAt(x, z);
    if (F) return F.forced < 0.5 ? gw : 0;
    const reach = floodReach(x, z);
    if (reach <= 0) return gw;
    const A = arena();
    const terrain = A && A.mapTerrain;
    if (!terrain || typeof terrain.shoreAt !== "function") return gw;
    const s = coastAt(x, z);
    if (s >= reach) return gw;                          // beyond the run-up
    if (s <= 0) return gw;                              // ordinary sea, not flood
    return Math.max(gw, (reach - s) / INUNDATE_PER_M);  // back to metres of depth
  };

  // Semantic depth in metres.  The deep sea does not need a dense rendered
  // seabed, but wildlife and camera effects do need stable depth lanes.
  function depthAt(x, z) {
    const gw = groundWaterAt(x, z);
    const s = coastAt(x, z);
    if (s >= 0) return gw;                       // land: only what the rain left
    return Math.max(gw, Math.min(62, 1.1 + (-s) * 0.075));
  }

  /* ---- THE SEABED, AND WHY IT HAS TO LIVE HERE ---------------------------
     THERE IS NO QUERYABLE FLOOR UNDER THIS SEA. `CBZ.floorAt` is the WALKABLE
     floor and city/world.js clamps every provider through `Math.max(0, real)`,
     so over the entire ocean it answers exactly 0 — which is ~0.48 m ABOVE
     mean sea level. (Measured 2026-08-03: floorAt returned 0.00 at all 199
     aquatic actors standing in confirmed water.) city/swim.js has said so in
     prose since it shipped — "the walkable floor is flat 0 over the whole sea,
     which is exactly the phantom floor this module exists to stop you standing
     on" — but it kept the answer PRIVATE, so every other water consumer that
     wanted a bed had nothing to ask and reached for floorAt anyway. A "never
     sink into the bed" clamp written against floorAt cannot hold a body down;
     it can only ever push one INTO THE AIR. That was the flying shark.

     The law is swim.js's, unchanged: the synthesised beach shelf close inshore
     (GW_SHELF_SLOPE metres of depth per metre offshore — deliberately narrow,
     because the same shore field also describes a vertical quay) or
     waterfield's own bathymetry offshore, whichever is SHALLOWER. It reads the
     EXPORTED shoreAt, so a flooded street has a bed too, and it reads it ONCE:
     this runs per visible sea creature per frame, so both terms are derived
     from the single signed distance rather than calling depthAt() for a second
     coast sample. Allocation-free, no rng, no state. */
  function bedDepthAt(x, z) {
    const drawn = CBZ.shoreDepthAt ? CBZ.shoreDepthAt(x, z) : NaN;      // (the sand itself, where the eye is near: world/water_shore.js)
    if (drawn > 0) return drawn;
    const s = shoreAt(x, z);
    if (!(s < 0)) return 0;                      // dry land: no water column
    const shelf = (-s) * GW_SHELF_SLOPE;         // the synthesised beach shelf
    const deep = Math.min(62, 1.1 + (-s) * 0.075);   // depthAt's bathymetry law
    const d = Math.min(shelf, deep);
    return Number.isFinite(d) && d > 0 ? d : 0;
  }
  // World Y of the bed under (x,z) — the live surface minus that column.
  function seaBedY(x, z, t) { return surfaceY(x, z, t) - bedDepthAt(x, z); }

  function clockSeconds() {
    if (CBZ.waterClock) return CBZ.waterClock();
    return ((typeof performance !== "undefined" ? performance.now() : Date.now()) * 0.001) % 3600;
  }

  // THE surface height at (x,z).  Delegates to world/water_spec.js so the CPU
  // answer is literally the same summation the vertex program runs (including
  // its horizon-distance and inland-lake amplitude scaling — a boat therefore
  // sits on the crest you can SEE, not on a phantom one).  The inline fallback
  // below is only reachable if water_spec.js failed to load; it reproduces the
  // three historical swells so a stripped page still floats swimmers.
  function surfaceY(x, z, t) {
    const R = runAt(x, z);
    if (R && (R.forced < 0.5 || R.river)) return R.depth > 0.05 ? R.bed + R.depth + Math.sin(x * 0.34 + z * 0.21 + (Number.isFinite(t) ? t : clockSeconds()) * 2.1) * Math.min(0.08, R.depth * 0.06) : R.bed - 0.3;
    // STANDING RAINWATER SITS ON TOP OF THE WORLD, NOT ON TOP OF THE SEA.
    // Where a street is flooded the honest surface is the local pond, and
    // returning it here is what makes the swimmer's waterline, the underwater
    // camera, the gore medium, corpse flotation and every buoyancy probe agree
    // with the water the player can see standing in the road. One early-out
    // float compare keeps this free on the 99.9% of frames that are dry.
    // GATED AT 5 cm, DELIBERATELY. surfaceY is one of the hottest queries in
    // the game (every wake vertex, every hull probe, the submergence test), so
    // it may not grow a coastline lookup for a puddle nothing can float on.
    // Below 5 cm the shader still paints the sheen; nothing needs to SWIM in it.
    if (gwStage > 0.05) {
      const d = groundWaterAt(x, z);
      if (d > 0) {
        const y = (CBZ.floorAt ? +CBZ.floorAt(x, z) : 0) + d;
        const sea = CBZ.waterWaveHeight ? CBZ.waterWaveHeight(x, z, t)
          : (CBZ.waterSeaY ? CBZ.waterSeaY() : MEAN_Y);
        if (y > sea) {
          // a shallow wind chop so the flood is not a sheet of glass; the
          // amplitude is small enough that a hull never porpoises on it
          const tt = Number.isFinite(t) ? t : clockSeconds();
          return y + Math.sin(x * 0.34 + z * 0.21 + tt * 2.1) * Math.min(0.05, d * 0.06);
        }
      }
    }
    if (CBZ.waterWaveHeight) return CBZ.waterWaveHeight(x, z, t) - frontDrop(x, z);
    if (!Number.isFinite(t)) t = clockSeconds();
    const y0 = CBZ.SEA_Y != null ? CBZ.SEA_Y : MEAN_Y;
    const p1 = x * 0.052 + z * 0.030 + t * 1.1;
    const p2 = x * -0.020 + z * 0.041 + t * 0.7;
    const p3 = (x + z) * 0.011 - t * 0.4;
    return y0 + Math.sin(p1) * 0.145 + Math.sin(p2) * 0.125 + Math.sin(p3) * 0.085;
  }

  // Surface slope (dY/dx, dY/dz) — the analytic derivative of the same swell
  // sum, i.e. exactly what the vertex program tilts its normal by.  Boat pitch
  // and roll ride on this; it is allocation-free with a reused `out`.
  const _slope = { x: 0, z: 0 };
  function surfaceSlope(x, z, t, out) {
    out = out || {};
    if (CBZ.waterWaveSlope) return CBZ.waterWaveSlope(x, z, t, out);
    if (!Number.isFinite(t)) t = clockSeconds();
    const c1 = Math.cos(x * 0.052 + z * 0.030 + t * 1.1) * 0.145;
    const c2 = Math.cos(x * -0.020 + z * 0.041 + t * 0.7) * 0.125;
    const c3 = Math.cos((x + z) * 0.011 - t * 0.4) * 0.085;
    out.x = c1 * 0.052 + c2 * -0.020 + c3 * 0.011;
    out.z = c1 * 0.030 + c2 * 0.041 + c3 * 0.011;
    return out;
  }

  // Upward unit normal of the live surface — handed straight to anything that
  // wants to sit flat on the water (hulls, floating debris, ripple decals).
  function surfaceNormal(x, z, t, out) {
    const s = surfaceSlope(x, z, t, _slope);
    const inv = 1 / Math.sqrt(s.x * s.x + 1 + s.z * s.z);
    out = out || {};
    out.x = -s.x * inv; out.y = inv; out.z = -s.z * inv;
    return out;
  }

  // 1 well inside a registered inland water body (a lake), 0 on open sea.
  // Lets gameplay ask "is this pond water?" with the same answer the shader
  // uses to paint it green and calm.
  function inlandFactorAt(x, z) {
    return CBZ.waterInlandFactorAt ? CBZ.waterInlandFactorAt(x, z) : 0;
  }

  function shoreGradient(x, z, step, out) {
    step = Math.max(2, +step || 8);
    const gx = coastAt(x + step, z) - coastAt(x - step, z);
    const gz = coastAt(x, z + step) - coastAt(x, z - step);
    const d = Math.hypot(gx, gz) || 1;
    out = out || {};
    out.x = gx / d; out.z = gz / d;       // points from water toward land
    return out;
  }

  function currentAt(x, z, t, out) {
    if (!Number.isFinite(t)) t = clockSeconds();
    out = out || {};
    // Two broad curl-like bands: readable drift without conveyor-belt motion.
    let vx = 0.18 + Math.sin(z * 0.0061 + t * 0.035) * 0.16 + Math.sin((x + z) * 0.0027 - t * 0.018) * 0.08;
    let vz = Math.cos(x * 0.0054 - t * 0.031) * 0.14 - Math.cos((x - z) * 0.0031 + t * 0.022) * 0.07;
    // Near shore, remove the component that would push actors onto land.
    const s = coastAt(x, z);
    if (s > -80) {
      const n = shoreGradient(x, z, 7, _grad);
      const towardLand = vx * n.x + vz * n.z;
      if (towardLand > 0) { vx -= n.x * towardLand * 1.15; vz -= n.z * towardLand * 1.15; }
    }
    out.x = vx; out.z = vz;
    return out;
  }

  const _grad = { x: 0, z: 0 }, _cur = { x: 0, z: 0 };

  function nearestWater(x, z, clearance, maxRadius) {
    clearance = Math.max(0, +clearance || 0);
    maxRadius = Math.max(12, +maxRadius || 320);
    if (isNavigableWater(x, z, clearance)) return { x: x, z: z, moved: false };
    // Expanding rings approximate navmesh closest-point projection and are
    // only used for initial spawn/birth/error recovery, never every frame.
    const dirs = 24;
    for (let r = 8; r <= maxRadius; r += Math.max(8, r * 0.22)) {
      let best = null, bestShore = Infinity;
      for (let i = 0; i < dirs; i++) {
        const a = (i / dirs) * Math.PI * 2 + r * 0.0017;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        const s = coastAt(px, pz);
        if (s < -clearance && s < bestShore) { bestShore = s; best = { x: px, z: pz, moved: true }; }
      }
      if (best) return best;
    }
    return null;
  }

  function randomWaterPoint(rng, opts) {
    rng = typeof rng === "function" ? rng : Math.random;
    opts = opts || {};
    const cx = +opts.cx || 0, cz = opts.cz == null ? -700 : +opts.cz;
    const r0 = Math.max(0, +opts.r0 || 560), r1 = Math.max(r0 + 1, +opts.r1 || 1500);
    const clearance = Math.max(0, opts.clearance == null ? 18 : +opts.clearance);
    for (let tries = 0; tries < 96; tries++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(r0 * r0 + rng() * (r1 * r1 - r0 * r0));
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (isNavigableWater(x, z, clearance)) return { x: x, z: z };
    }
    const projected = nearestWater(cx + r0, cz, clearance, r1 - r0 + 900);
    if (projected) return projected;

    // The continent expansion can consume an old radial ocean band entirely.
    // Sample the footprint of the ONE sea mesh rather than returning an
    // unchecked legacy coordinate. This mainly matters for huge animals whose
    // required coast clearance cannot fit through the city harbour ring.
    const sb = CBZ.SEA_WORLD_BOUNDS;
    if (sb && [sb.minX, sb.maxX, sb.minZ, sb.maxZ].every(Number.isFinite)) {
      const edge = Math.max(18, clearance + 8);
      const x0 = sb.minX + edge, x1 = sb.maxX - edge;
      const z0 = sb.minZ + edge, z1 = sb.maxZ - edge;
      for (let tries = 0; tries < 192; tries++) {
        const x = x0 + rng() * Math.max(1, x1 - x0);
        const z = z0 + rng() * Math.max(1, z1 - z0);
        if (isNavigableWater(x, z, clearance)) return { x: x, z: z, seaFallback: true };
      }
      // Deterministic exhaustive fallback: choose the deepest valid sample in
      // a 25x25 grid. It consumes no extra RNG and can never resolve to land.
      let best = null, bestShore = Infinity;
      for (let iz = 0; iz <= 24; iz++) for (let ix = 0; ix <= 24; ix++) {
        const x = x0 + (x1 - x0) * ix / 24;
        const z = z0 + (z1 - z0) * iz / 24;
        const s = coastAt(x, z);
        if (s < -clearance && s < bestShore) {
          bestShore = s; best = { x: x, z: z, seaFallback: true };
        }
      }
      if (best) return best;
    }
    // No validated water means no spawn. Callers explicitly skip it; returning
    // an arbitrary point here was the megalodon-on-land bug.
    return null;
  }

  function angleDelta(a, b) {
    let d = (b - a + Math.PI) % (Math.PI * 2);
    if (d < 0) d += Math.PI * 2;
    return d - Math.PI;
  }

  /* ============================================================
     MARINE_STEER_V2 (default ON, ?cfg_MARINE_STEER_V2=0 reverts)

     OWNER (2026-08-25): "when the shark or orca move fast, first sometimes
     their bodies move glitchy — fast left-right movement."

     THIS FUNCTION WAS THE STROBE, and the bug is one missing `dt`. Every
     correction below was applied PER CALL, not per second and not per metre:
     a flat +/-0.34 rad clamp (20 rad/s at 60fps — 1170 deg/s), and a 0.18
     inward blend re-applied every frame. On top of that the left/right feeler
     branch was BANG-BANG: with the two feelers near a tie it picked `leftA`
     one frame and `rightA` the next, and the front-blocked branch could flip
     its tangent by 180 degrees on a dot-product tie. So a body moving fast
     near ANY shore — which for a ridden shark is nearly always, its nav
     clearance is capped by body size — was handed +/-0.34 rad of alternating
     yaw at frame rate. That is the glitch, and it got worse the faster the
     animal moved because the feeler probe reaches further with distance.

     THE FIX IS THE REPO'S OWN LAW: steering rides DISTANCE ACTUALLY MOVED.
     The clamp is now a turn RADIUS (rad per unit travelled), so the same
     path is steered identically at 30fps, 60fps and 144fps; and both
     branch choices carry hysteresis in the caller's own persistent `out`
     object, so a near-tie holds its last decision instead of chattering.
     ============================================================ */
  if (CFG.MARINE_STEER_V2 == null) CFG.MARINE_STEER_V2 = true;
  // 0.38 rad per unit travelled = a ~2.6u turn radius, and it is a CAP on an
  // emergency dodge, not a cruising rate. Measured over 18 coast-hugging runs
  // at 22 u/s it peaks at 8.4 rad/s at 60fps AND at 120fps (v1: 20.4 and 40.8),
  // never produces a single >0.15 rad frame-to-frame snap (v1: 3.8/s), and
  // still beaches nothing (0% blocked). Tying it to the ANIMAL's own turn law
  // instead was tried and measured worse: at the great white's 1.15 rad/s a
  // committed rush could no longer clear a bar and 5% of steps came back
  // blocked, which is a stuck shark grinding a sandbar.
  const TURN_PER_UNIT = 0.38;
  const TURN_FLOOR = 0.012;     // ..but a drifting body may still steer, slowly
  const FEELER_TIE = 0.06;      // |feeler error| under which last frame's side is held
  const TANGENT_HYST = 0.25;    // dot-product margin before the tangent may flip

  /* ============================================================
     ..AND WHAT v2 STILL GOT WRONG (owner, 2026-08-30: "orcas move way too
     right-to-left, glitchy — it's not the orca MOVING right to left, it's the
     ANIMATION of an orca swimming straight that looks like it's zigzagging").

     MEASURED, tools/orca-swim-check.mjs (in the shark sim, so on the island's
     copy of this body — world/water_survival.js's islandMove, which carried
     the same two faults and is now this same solver): an orca in 400 units of
     open water, with `blocked` false on every frame and no shore anywhere
     near it, turns +0.76 DEGREES PER FRAME — every frame, forever. 23 deg/s,
     a 27 u circle, never once straight. The visible yaw of a marine body is
     -a.heading (nothing in the tail rig touches yaw; that was checked by
     trapping every write to the euler), so a heading that is always turning
     IS the zigzag, and it snaps 5.8 deg in a single frame once a coast is
     within reach.

     TWO FAULTS, and v2 introduced neither — it inherited both and then hid
     them behind a filter that switches itself off exactly when it is needed.

     1. AVOIDANCE HAS FULL AUTHORITY AT ANY RANGE INSIDE `clearance`, and
        `clearance` is a SPAWN standoff, not a steering radius. An orca
        declares 110 (the largest in the bestiary — the megalodon asks for
        88), the hunger lean multiplies it to as much as 165, and the "near
        land, drift inward" band is a further 3.4x on top: 374 units. Inside
        all of that the caller's own heading was simply DISCARDED and replaced
        by a shore-avoidance vector. A whale a quarter-kilometre from the
        nearest sand was being steered as if it were about to run aground, so
        it never swam anywhere straight.

     2. THE LOW-PASS ON `desired` SATURATES, AND THEN IT STEERS. The constant
        was `min(1, distance * 0.9 + 0.02)`: that reaches 1.0 — no filtering
        whatever — at 1.09 u per frame, and a cruising orca covers 1.5 to 4.0.
        Worse, `out._des` persists across frames with nothing that ever resets
        it, so in genuinely open water (where `desired` is just `heading`) the
        stale target and the capped heading chase each other and lock into a
        CONSTANT-RATE TURN. That is the 0.76 deg/frame above, exactly: two
        first-order lags and a rate cap, circling.

     THE FIX KEEPS v2's LAW (steering rides distance actually moved) and gives
     it the two things it was missing:

       URGENCY. Every avoidance term is scaled by how close the shore actually
       is as a FRACTION of the band it is being judged against — 0 at the far
       edge, 1 at the waterline. A shore 400 u off now bends the course by
       nothing; one under the belly still turns the animal hard.

       A FILTER THAT REMEMBERS THE SEA, NOT THE TURN. Nothing about the
       animal's own course survives a frame any more: what is low-passed and
       carried in the nav object is the world-space direction of safe water
       and the lateral feeler error — facts about the shore — and the steering
       target is then rebuilt from the CURRENT heading every frame, so it
       stays self-limiting and can never lag into a fight with the caller. In
       open water nothing is remembered at all. See THE FILTER below for why
       the two obvious alternatives (filtering the target, filtering the
       correction) both fail.
     ============================================================ */
  const DRIFT_LEN = 0.30;       // x clearance — steering filter length, relaxed
  const URGENT_LEN = 1.2;       // u — ..and hard against a shore, where it must react
  const HERE_BAND = 3.4;        // x clearance — outer edge of the "near land" pull

  // 0 where the shore is still a whole band away, 1 where it is on the body.
  function urgency(s, band) {
    const u = (s + band) / band;
    return u <= 0 ? 0 : u >= 1 ? 1 : u;
  }

  /* ============================================================
     THE STEERING SOLVER — ONE COPY, TWO SEAS.

     This logic used to exist TWICE: here, and again in world/water_survival.js
     as `islandMove`, which is a hand port of an older revision of this
     function for the survival island's sea (its shore is derived from flood
     DEPTH, because the city continent is never built out there). That file's
     own comment records the last time the two drifted — "SAME STEERING SHAPE
     WAS A LIE UNTIL NOW" — and they had drifted again by the time the orca
     zigzag was measured, because the fix below landed here and the island
     kept the old body. So there is now one solver and two SHORE ORACLES,
     which is the only thing that ever genuinely differed.

       shoreAt(x, z)        signed distance to land; >= 0 IS land
       inwardAt(x, z, o)    unit vector toward safe water, written into o

     Returns the steered heading. The step itself, the current, and the
     navigability test stay with each caller — those parts really are
     different seas.
     ============================================================ */
  const _inw = { x: 0, z: 0 };

  /* THE FILTER, AND WHAT IT IS ALLOWED TO REMEMBER.

     Capping the turn alone still lets a feeler reading that flips between two
     frames drive the body to the cap in one direction and then the other — the
     square wave you can see on the marine-tail steering page. So something has
     to be low-passed, and WHICH THING decides whether the navigator can fight
     the caller.

     It used to be `desired`, an absolute heading. That is a target the body is
     chasing, so a stale one keeps pulling it back toward a course it has
     already left; with the caller re-steering every frame the two lags locked
     into a constant-rate turn, and an orca in 400 units of open water circled
     at 23 deg/s without one frame of straight swimming. Filtering the CHANGE
     instead is worse still: a correction re-applied every frame integrates
     rather than converging, and the body turns further the longer it is
     applied.

     What is filtered here is the SHORE — the world-space direction of safe
     water, and the lateral feeler error. Those are facts about the sea, not
     about the animal's course, so smoothing them cannot fight anything the
     caller wants; the target is then rebuilt from the CURRENT heading each
     frame and stays self-limiting. In open water nothing is remembered at all.

     `1 - exp(-distance / len)` composes exactly under subdivision, so this is
     the same filter at 30, 60 and 144 fps — the linear ramp it replaces only
     approximated that, and only below 1.09 u/frame, while a cruising orca
     covers 1.5 to 4.0 and so got no filtering whatsoever. `len` is the
     animal's own scale while it is relaxed and collapses to ~1 u when it is
     hard against a beach, so a whale glides and a fish in the surf reacts. */
  function filterK(distance, clearance, urg) {
    const len = Math.max(URGENT_LEN, clearance * DRIFT_LEN * (1 - urg) + URGENT_LEN * urg);
    return 1 - Math.exp(-distance / len);
  }
  function smoothAvoid(out, avoid, distance, clearance, urg) {
    if (!out) return avoid;
    out._avoid = (out._avoid != null && out._avoid === out._avoid)
      ? out._avoid + angleDelta(out._avoid, avoid) * filterK(distance, clearance, urg)
      : avoid;
    return out._avoid;
  }
  // NaN, not null, is "nothing remembered": the field stays a double, so the
  // per-frame write into it is in place (a null in it made every later double
  // store a fresh heap number, per aquatic animal per frame)
  function forget(out) { out._side = 0; out._tan = 0; out._avoid = NaN; out._err = 0; }
  // one result object for every call: both callers (moveInWater, water_survival
  // islandMove) read heading + shore at once and never keep it
  const _steerRes = { heading: 0, shore: 0 };

  function steerHeading(x, z, heading, distance, clearance, out, shoreAt, inwardAt) {
    const v2 = CFG.MARINE_STEER_V2 !== false;
    const probe = Math.max(10, Math.min(44, distance * 6 + clearance * 1.4));
    const hx = Math.cos(heading), hz = Math.sin(heading);
    const frontS = shoreAt(x + hx * probe, z + hz * probe);
    const leftA = heading - 0.72, rightA = heading + 0.72;
    const leftS = shoreAt(x + Math.cos(leftA) * probe * 0.82, z + Math.sin(leftA) * probe * 0.82);
    const rightS = shoreAt(x + Math.cos(rightA) * probe * 0.82, z + Math.sin(rightA) * probe * 0.82);
    // v2's target is always expressed RELATIVE TO THE CALLER'S HEADING and
    // recomputed from scratch each frame, so it is self-limiting: as the body
    // swings onto it the remaining error shrinks to nothing. What persists
    // across frames is the SHORE, never the turn — see the filter below.
    let desired = heading;
    let urg = 0;                  // how close the thing being dodged really is

    if (frontS >= -clearance) {
      urg = v2 ? urgency(frontS, clearance) : 1;
      inwardAt(x + hx * probe * 0.5, z + hz * probe * 0.5, _inw);
      const ax = _inw.x, az = _inw.z;
      // Blend inward with the tangent closest to the current direction. This
      // makes animals follow a bay instead of repeatedly headbutting its edge.
      const tx1 = -az, tz1 = ax, tx2 = az, tz2 = -ax;
      const d1 = tx1 * hx + tz1 * hz, d2 = tx2 * hx + tz2 * hz;
      let useFirst = d1 >= d2;
      if (v2) {
        const prev = out && out._tan ? out._tan : 0;
        if (prev && Math.abs(d1 - d2) < TANGENT_HYST) useFirst = prev > 0;
        if (out) out._tan = useFirst ? 1 : -1;
      }
      const tx = useFirst ? tx1 : tx2, tz = useFirst ? tz1 : tz2;
      const avoid = Math.atan2(az * 0.82 + tz * 0.58, ax * 0.82 + tx * 0.58);
      // BLENDED BY RANGE, not switched on at full strength the moment a coast
      // enters the band. At the outer edge this is nothing; at the waterline
      // it is the whole avoidance vector.
      desired = v2 ? heading + angleDelta(heading, smoothAvoid(out, avoid, distance, clearance, urg)) * urg
                   : avoid;
    } else if (v2 && (leftS >= -clearance || rightS >= -clearance)) {
      urg = Math.max(urgency(leftS, clearance), urgency(rightS, clearance));
      // PROPORTIONAL, NOT BANG-BANG. v1 slammed `desired` a fixed 0.72 rad to
      // one side the instant either feeler touched, so a body running down a
      // channel crossed the centre line and slammed back the other way — every
      // frame, for as long as it was between two banks. The error signal is the
      // DIFFERENCE between the two feelers, which is exactly zero where the
      // animal is centred, so the correction fades out instead of ringing.
      let err = (leftS - rightS) / (clearance * 2);             // + = right is wetter
      if (err > 1) err = 1; else if (err < -1) err = -1;
      // ..and on a dead tie (both banks equally close) keep last frame's side
      // rather than letting a rounding difference pick a new one each frame.
      if (Math.abs(err) < FEELER_TIE) {
        const prev = out && out._side ? out._side : 0;
        err = prev * FEELER_TIE;
      }
      if (out && err !== 0) out._side = err > 0 ? 1 : -1;
      if (out) {
        const k = filterK(distance, clearance, urg);
        out._err = isFinite(out._err) ? out._err + (err - out._err) * k : err;
        err = out._err;
      }
      desired = heading + err * 0.72 * urg;
    } else if (!v2 && leftS >= -clearance && rightS < leftS) {
      desired = rightA;
    } else if (!v2 && rightS >= -clearance && leftS < rightS) {
      desired = leftA;
    } else {
      const here = shoreAt(x, z);
      const band = clearance * HERE_BAND;
      if (here > -band) {
        inwardAt(x, z, _inw);
        const inward = Math.atan2(_inw.z, _inw.x);
        // v1 pulled 18% of the way inward EVERY FRAME (a ~0.09 s time constant
        // at 60fps) and fought whatever the caller was steering toward, which
        // is the other half of the left-right limit cycle. v2 tied it to
        // distance travelled; it is now ALSO tied to range, because for an orca
        // this band is 374 units wide and full strength at its far edge is not
        // a course correction, it is a permanent turn.
        urg = v2 ? urgency(here, band) : 1;
        const pull = v2 ? Math.min(0.18, distance * 0.22) * urg : 0.18;
        const aim = v2 ? smoothAvoid(out, inward, distance, clearance, urg) : inward;
        desired = heading + angleDelta(heading, aim) * pull;
      } else if (v2 && out) { forget(out); }                   // open water: forget
    }

    // Turn rate is capped, preventing instant 180-degree pops at shorelines.
    const cap = v2 ? Math.min(0.34, Math.max(TURN_FLOOR, distance * TURN_PER_UNIT)) : 0.34;
    _steerRes.heading = heading + Math.max(-cap, Math.min(cap, angleDelta(heading, desired)));
    _steerRes.shore = frontS;
    return _steerRes;
  }
  CBZ.waterSteer = steerHeading;

  // The city's inward normal: the sampled shore gradient points AT land, so
  // safe water is the other way.
  function cityInward(x, z, o) {
    const n = shoreGradient(x, z, 7, _grad);
    o.x = -n.x; o.z = -n.z;
    return o;
  }

  function moveInWater(x, z, heading, distance, clearance, t, out) {
    distance = Math.max(0, +distance || 0);
    clearance = Math.max(2, +clearance || 8);
    const st = steerHeading(x, z, heading, distance, clearance, out, coastAt, cityInward);
    heading = st.heading;
    let nx = x + Math.cos(heading) * distance;
    let nz = z + Math.sin(heading) * distance;
    const cur = currentAt(x, z, t, _cur);
    nx += cur.x * Math.min(0.35, distance * 0.055);
    nz += cur.z * Math.min(0.35, distance * 0.055);
    let blocked = !isNavigableWater(nx, nz, clearance * 0.55);
    if (blocked) { nx = x; nz = z; }
    out = out || {};
    out.x = nx; out.z = nz; out.heading = heading; out.blocked = blocked; out.shore = st.shore;
    return out;
  }

  function sample(x, z, t) {
    const s = shoreAt(x, z);
    const c = currentAt(x, z, t, {});
    return {
      water: s < 0,
      surfaceWater: isSurfaceWater(x, z, 0),
      shore: s,
      depth: s < 0 ? Math.min(62, 1.1 + (-s) * 0.075) : 0,
      surfaceY: surfaceY(x, z, t),
      inland: inlandFactorAt(x, z),
      currentX: c.x,
      currentZ: c.z,
    };
  }

  const api = CBZ.waterField = {
    bindArena: bindArena,
    arena: arena,
    shoreAt: shoreAt,
    coastAt: coastAt,
    forgetCoast: coastClear,      // (a builder that asked all over the map hands the corners back)
    groundWaterAt: groundWaterAt,
    deckAt: function (x, z) { return overDeck(arena(), x, z, 0.6); },      // something built stands over the water here
    depthAt: depthAt,
    bedDepthAt: bedDepthAt,
    seaBedY: seaBedY,
    surfaceY: surfaceY,
    surfaceSlope: surfaceSlope,
    surfaceNormal: surfaceNormal,
    inlandFactorAt: inlandFactorAt,
    currentAt: currentAt,
    shoreGradient: shoreGradient,
    isNavigableWater: isNavigableWater,
    isSurfaceWater: isSurfaceWater,
    nearestWater: nearestWater,
    randomWaterPoint: randomWaterPoint,
    moveInWater: moveInWater,
    sample: sample,
  };

  CBZ.cityWaterAt = function (x, z) { return isSurfaceWater(x, z, 0); };
  /* ---- CBZ.cityNavWaterAt — "is there water here FOR A HULL". -----------
     THE SAME POINT IS BOTH, AND WHICH ONE IT IS DEPENDS ON WHO IS ASKING.
     isSurfaceWater answers "not water" over any deck, because with no y in
     the question a deck is the only proxy it has for "whoever is asking is
     standing on the causeway". That is right for a road car — vehicles.js
     floods anything on water — and wrong for the boat passing UNDER the same
     bridge, which is what the bridge is for.

     One oracle cannot answer both, so this is the second one, and the split
     is by ASKER rather than by place: road cars and swimmers keep
     cityWaterAt; marine hulls and anything asking "can a boat get there" ask
     this. It differs from cityWaterAt in exactly one situation — inside a
     registered navigable channel (city/river.js) that passes beneath a deck.
     Feature-detected: no river in the build, and the two are identical. */
  CBZ.cityNavWaterAt = function (x, z) {
    if (isSurfaceWater(x, z, 0)) return true;
    if (!CBZ.cityChannelAt || !CBZ.cityChannelAt(x, z)) return false;
    return shoreAt(x, z) < 0;
  };
  CBZ.citySeaHeightAt = surfaceY;
  CBZ.citySeaSlopeAt = surfaceSlope;
  CBZ.citySeaNormalAt = surfaceNormal;
  CBZ.cityWaterDepthAt = depthAt;
  // THE ONE SEABED. Anything under water that needs a floor asks these two and
  // never CBZ.floorAt (see the note above bedDepthAt).
  CBZ.citySeaBedDepth = bedDepthAt;
  CBZ.citySeaBedY = seaBedY;

  /* GROUND-WATER EVIDENCE. `privateWaterPlanes` is a LIVE scan, not a promise:
     if anybody ever answers the owner's rising water with a mesh of their own
     instead of this field, it counts them. `peak` proves an event actually put
     water on the ground rather than merely declaring a flag. */
  CBZ.groundWaterAudit = function () {
    // The SANCTIONED oceans are exempt: world/waterfx.js's reflector, the
    // shader sea it swaps with (city/world.js) and the survival arena's own
    // plane are ONE surface each, driven by CBZ.waterSurgeSet. Anything else
    // claiming to be water is somebody's private rising flood, which is the
    // thing this counter exists to catch.
    let planes = 0;
    const ok = [CBZ.citySea, CBZ.citySeaFlat,
      CBZ.surv && CBZ.surv.arena && CBZ.surv.arena.ocean];
    const R = CBZ.scene;
    if (R && R.traverse) R.traverse(function (o) {
      const ud = o.userData;
      if (!ud || (!ud.waterSurface && !ud.floodPlane)) return;
      for (let i = 0; i < ok.length; i++) if (ok[i] && o === ok[i]) return;
      if (o.name && /sea|ocean/i.test(o.name)) return;
      planes++;
    });
    const cam = CBZ.camera && CBZ.camera.position;
    return {
      on: CFG.WEATHER_GROUND_WATER !== false,
      stage: +gwStage.toFixed(3),
      peak: +gwPeak.toFixed(3),
      field: gwField ? gwField.owner || "live" : null,
      cells: gwCache.size,
      wetThreshold: GW_WET,
      swimThreshold: GW_SWIM,
      depthUnderCamera: cam ? +groundWaterAt(cam.x, cam.z).toFixed(3) : 0,
      privateWaterPlanes: planes,
    };
  };

  // Bind the live build descriptor before any biome/wildlife builder runs.
  // A rebuilt world is different terrain, so the drainage cache must go with it.
  // (a new world's quays and embankments register their deck bands again)
  if (CBZ.addLandmass) CBZ.addLandmass(function (city) { gwCache.clear(); _bands.length = 0; _bandN = 0; bindArena(city); return null; }, -100);
  // ...and re-read the registered inland water bodies AFTER every biome has
  // registered its lakes (order 900 is past every landmass builder), so the
  // lake look/calm damping in water_spec.js knows where the lakes are.
  if (CBZ.addLandmass) CBZ.addLandmass(function (city) {
    if (CBZ.waterSyncInlandBodies) CBZ.waterSyncInlandBodies(city);
    return null;
  }, 900);
})();
