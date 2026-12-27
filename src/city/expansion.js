/* ============================================================
   city/expansion.js - the life-game island district.

   This copies the disaster arena's world language into CITY mode:
   a district on the far bank of the downtown channel (its own quay,
   no beach: see THE ANNEX IS NOT A DISC below), street grid, enterable low-rise town,
   trees, parked cars, a service station and an auto showroom. The
   disaster hills are replaced with a central pair of massive towers
   and three additional climbable skyline towers. A bridge continues
   the mainland centre street through the east-wall gate.

   ROOMS WORTH ENTERING (why: the island shells were built BARE — the
   bridge ride over should end somewhere worth walking into):
   every storey of every island building is dressed through the shared
   CBZ.cityFurnishApartment dresser (clearFloorPoint-gated, opaque,
   batch-merged), and the gas station / showroom get real interiors
   (kiosk counter + stocked racks; sales desk + tyre wall + plinth).

   Hooked by city/world.js after the original city buildings exist.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const mat = CBZ.mat;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});

  // ---- THE ISLAND GROUND -------------------------------------------------
  // OWNER (twice): "on the island the green checkered ground is retardedly
  // fake", then (2026-09-30) "the green ground that is very unrealistic in
  // Gang City, especially that trees are on it".
  //  1st cause: a literal NearestFilter chessboard of #57b257/#4aa14a,
  //     replaced by smooth land-cover fields in vertex colour (kept below).
  //  2nd cause (this wave): those vertex colours were THREE.Color sRGB hexes
  //     handed to a plain Lambert, and r128 reads a vertex colour as LINEAR
  //     reflectance — the "turf" 0x5b8a48 reflected 54 % green (real turf is
  //     ~12 %), so the island rendered as a glowing mint sheet beside the
  //     continent's decoded meadow. Same bug the continent plate and the
  //     estate pads already had fixed (CBZ.groundSkin srgb / groundLinear);
  //     the annex was missed. Now the island and its beach wear THE one ground
  //     material (world/textures_surface.js groundSkin, srgb: true): decoded
  //     albedo, grass / soil / sand detail per pixel, the 23 / 61 m mottle and
  //     slope rock — the same skin as the country across the water, and the
  //     palette below is the continent's own, digit for digit.
  // ---- THE ISLAND STREETS — "and road looks awful" ------------------------
  // MEASURED CAUSE: the island streets were ~40 separate untextured Lambert
  // planes (flat #33363d, no map at all) plus 25 SEPARATE junction squares in a
  // DIFFERENT tone (0x2e3138) sitting 1 cm proud of them — and those squares
  // existed only to paper over the fact that every crossing laid two COPLANAR
  // road planes at exactly y=0.05, which z-fights. The bridge deck in this same
  // file already got a baked tarmac grain (bakeTarmac) and the island streets
  // never did, so the island read as painted cardboard beside its own bridge.
  // Now: one merged, world-UV'd, tarmac-textured surface for the whole island
  // street network + one merged concrete shoulder + one merged dash mesh (3
  // draws, was ~105), the two axes separated by 2 mm so nothing is coplanar and
  // the mismatched junction patches are gone. (The old per-plane path and its
  // ANNEX_STREETS_V2 switch are deleted; git is the undo.)

  // Deterministic smooth value noise (city/continent.js's noise2, verbatim in
  // shape): hash01 corners, smoothstep interpolation. NEVER Math.random and
  // never the shared rng() stream — this is a build/generation path.
  function sm01(t) { t = t < 0 ? 0 : (t > 1 ? 1 : t); return t * t * (3 - 2 * t); }
  function gnoise(x, z, cell, salt) {
    if (!CBZ.hash01) return 0.5;
    const gx = x / cell, gz = z / cell;
    const x0 = Math.floor(gx), z0 = Math.floor(gz);
    const fx = sm01(gx - x0), fz = sm01(gz - z0);
    const h00 = CBZ.hash01(x0 * cell, z0 * cell, salt);
    const h10 = CBZ.hash01((x0 + 1) * cell, z0 * cell, salt);
    const h01 = CBZ.hash01(x0 * cell, (z0 + 1) * cell, salt);
    const h11 = CBZ.hash01((x0 + 1) * cell, (z0 + 1) * cell, salt);
    const a = h00 + (h10 - h00) * fx, b = h01 + (h11 - h01) * fx;
    return a + (b - a) * fz;
  }

  // seeded from CBZ.WORLD_SEED via the named-stream registry (core/seed.js)
  // — one world-seed knob instead of a per-file magic literal. rng() is
  // re-armed at build entry so a rebuild replays the identical stream.
  // (the draws are counted: the district's buildings can be built again from
  // the very draw they first began at, THE DISTRICT'S BUILDINGS below)
  let rng = null, rngDraws = 0;
  function armRng() {
    const next = CBZ.seedStream ? CBZ.seedStream('expansion') : (function () { let s = 60601; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();
    rngDraws = 0;
    rng = function () { rngDraws++; return next(); };
  }
  armRng();

  let annexCarHook = null, _trafWrapped = false;
  // the island's parking refills right after every traffic respawn —
  // spawnCityTraffic clears cityCars at the start of each run, which used to
  // leave the island carless (and is why it had its own prop cars at all)
  function wrapTraffic() {
    if (_trafWrapped || !CBZ.spawnCityTraffic) return;
    _trafWrapped = true;
    const orig = CBZ.spawnCityTraffic;
    CBZ.spawnCityTraffic = function (n) { const r = orig(n); if (annexCarHook) try { annexCarHook(); } catch (e) {} return r; };
  }
  CBZ.cityExpansion = function (city) {
    wrapTraffic();
    if (city.annex) return city.annex;
    const build = CBZ.cityMakeBuilding;
    if (!build) return null;
    armRng();

    const root = city.root;
    const R = 120, ROADW = 7;
    const ANNEX_QUAY = 73;     // the quay, metres out from the slab: continent.js ANNEX_QUAY
    const cx = city.maxX + 215, cz = city.center.z;
    const lots = [], placed = [], roadSegs = [];


    function box(x, y, z, w, h, d, color, opts) {
      opts = opts || {};
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts.emissive ? { emissive: opts.emissive, ei: opts.ei || 0.4 } : null));
      m.position.set(x, y, z);
      m.castShadow = opts.cast !== false; m.receiveShadow = opts.receive !== false;
      root.add(m);
      if (opts.solid) {
        const col = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, ref: m };
        if (opts.y0 != null) col.y0 = opts.y0;
        if (opts.y1 != null) col.y1 = opts.y1;
        if (opts.noCam) col.noCam = true;
        CBZ.colliders.push(col);
      }
      return m;
    }

    function addPlaced(x, z, w, d) {
      const p = { x, z, w, d };
      placed.push(p);
      return p;
    }


    // a building faces its street: side 0 north, 1 south, 2 west, 3 east
    // (city/buildings.js doorSide); the lot's door is 1.6 m in from that face
    function doorOf(x, z, w, d, side) {
      if (side === 1) return { x, z: z + d / 2 - 1.6, nx: 0, nz: -1 };
      if (side === 2) return { x: x - w / 2 + 1.6, z, nx: 1, nz: 0 };
      if (side === 3) return { x: x + w / 2 - 1.6, z, nx: -1, nz: 0 };
      return { x, z: z - d / 2 + 1.6, nx: 0, nz: 1 };
    }
    // (a few milliseconds at a time for the job below: buildings.js makeBuilding.steps)
    function* registerBuilding(x, z, w, d, storeys, color, name, kind, side) {
      side = side || 0;
      const b = build.steps ? yield* build.steps(root, x, z, w, d, storeys, color, side) : build(root, x, z, w, d, storeys, color, side);
      const door = doorOf(x, z, w, d, side);
      const lot = { cx: x, cz: z, w, d, kind: kind || "tower", district: "island", building: { ...b, name: name || "Island Building", door } };
      lots.push(lot);
      addPlaced(x, z, w, d);
      // ROOMS WORTH ENTERING: the mainland pass dresses every interior, but
      // these shells were registered bare. EVERY storey gets the shared
      // apartment dresser (stair strip + door aisle stay clear via the
      // building's own clearFloorPoint; opaque boxes → batch-merged), so the
      // landmark towers and low-rises are worth climbing, not just facades.
      if (CBZ.cityFurnishApartment) {
        const fh = b.FH || 4;
        const dressAnnexFloors = CBZ.steps(function* () {
          for (let k = 0; k < storeys; k++) { if (k) yield; CBZ.cityFurnishApartment(b, k * fh, (((x | 0) + (z | 0)) >> 2) + k); }
        });
        if (CBZ.deviceClass === "phone" && CBZ.cityQueueLazyInterior) {
          CBZ.cityQueueLazyInterior(b, x, z, dressAnnexFloors, { r: 45 });
        } else {
          dressAnnexFloors();
        }
      }
      return { b, lot };
    }

    // a cinema, a church, a market with its car park (city/venues.js)
    function venue(h) {
      const V = CBZ.cityVenues, o = h.opt || {}, P = o.park;
      addPlaced(cx + h.x, cz + h.z, h.w, h.d);
      if (h.apron) addPlaced(cx + h.apron.x, cz + h.apron.z, h.apron.w, h.apron.d);
      return V.raise({ root: root, city: city, lots: lots, district: "island" }, Object.assign({}, o, {
        kind: h.venue, x: cx + h.x, z: cz + h.z, w: h.w, d: h.d, storeys: h.s, side: h.side, cars: carSpots,
        park: P ? { x0: cx + P.x0, x1: cx + P.x1, z0: cz + P.z0, z1: cz + P.z1 } : null,
        drives: (h.drive || []).map(function (q) { const S = streetNamed(q[0]), k = S.v ? cx : cz, e = S.v ? cz : cx, a = k + S.at + q[1] * HWR, b = k + S.at + q[1] * (HWR + (S.walk || WALK)); return { v: S.v, a0: Math.min(a, b), a1: Math.max(a, b), b0: e + q[2], b1: e + q[3] }; }),
      }));
    }

    // ---- island and the bridge from the original city's east-wall gate ----
    // The world owns one coast-to-horizon ocean mesh. The old island-local flat
    // disk sat above its waves and produced a visibly different second kind of
    // water, so no local ocean geometry is created here.
    // Sand is an annulus, not a larger full disc hidden under the grass. The
    // old pair overlapped across the whole island and depth-flickered from air.
    // ---- THE ISLAND SURFACE ---------------------------------------------
    // Both discs are RingGeometry with REAL radial subdivision (a Circle is a
    // fan: nowhere to put land cover). The ring grid (129 x 27 on the turf)
    // gives ~4.5 m radial / ~5.9 m circumferential vertex spacing, finer than
    // any field below. One draw call each.
    // PALETTE: city/continent.js's cGrass / cScrub / cLush / cDry / cDirt and
    // its sand, as sRGB display colours — the skin decodes them.
    const C_LUSH = new THREE.Color(0x40613a), C_TURF = new THREE.Color(0x56683a);
    const C_DRY = new THREE.Color(0x857a57), C_SCRUB = new THREE.Color(0x565d40);
    const C_DIRT = new THREE.Color(0x6f5d4a);
    const skin = function (name, sandY) {
      return CBZ.groundSkin ? CBZ.groundSkin({ name: name, srgb: true, far: 420, sandY: sandY })
        : new THREE.MeshLambertMaterial({ vertexColors: true });
    };

    /* THE ANNEX IS NOT A DISC (layout sweep, downtown-shore). It was a
       compass circle of lawn with a ring of beach sand round it, standing on
       dry land: sand 300 m from the sea, the edge of a drawing. It is now the
       district on the far bank of the downtown channel: its WEST side is a
       straight built quay facing downtown (city/quayside.js draws the wall;
       continent.js holds the bank on the same line, ANNEX_QUAY), and the rest
       of its edge follows its streets, rounded where a block ends, kerbed
       where the district's ground meets the country. No sand.
       ANNEX_OUTLINE is in metres from the island centre (x east, z south),
       star-shaped from the centre so a ray finds one edge. */
    const QUAY_U = (city.maxX + ANNEX_QUAY) - cx;          // the quay line, local x
    const ANNEX_OUTLINE = [
      [QUAY_U, -108], [-60, -104], [10, -102], [70, -106], [104, -96], [118, -60],
      [114, 0], [118, 50], [104, 92], [60, 104], [0, 102], [-70, 106], [QUAY_U, 108],
    ];
    function edgeR(th) {
      // distance from the centre to the outline along angle th (x = cos, z = sin)
      const dx = Math.cos(th), dz = Math.sin(th);
      let best = 1e9;
      for (let i = 0, n = ANNEX_OUTLINE.length; i < n; i++) {
        const a = ANNEX_OUTLINE[i], b = ANNEX_OUTLINE[(i + 1) % n];
        const ex = b[0] - a[0], ez = b[1] - a[1];
        const den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = (a[0] * ez - a[1] * ex) / den, u = (a[0] * dz - a[1] * dx) / den;
        if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t;
      }
      return best < 1e9 ? best : R;
    }
    const _edgeTab = new Float32Array(721);
    for (let i = 0; i <= 720; i++) _edgeTab[i] = edgeR(i / 720 * Math.PI * 2);
    function edgeAt(lx, lz) {
      let th = Math.atan2(lz, lx); if (th < 0) th += Math.PI * 2;
      const f = th / (Math.PI * 2) * 720, i = Math.min(719, f | 0), t = f - i;
      return _edgeTab[i] + (_edgeTab[i + 1] - _edgeTab[i]) * t;
    }
    CBZ.annexInside = function (x, z, margin) {
      const lx = x - cx, lz = z - cz;
      return Math.hypot(lx, lz) <= edgeAt(lx, lz) - (margin || 0);
    };
    CBZ.annexOutline = function () { return ANNEX_OUTLINE.map(function (p) { return [p[0] + cx, p[1] + cz]; }); };
    const igeo = new THREE.RingGeometry(0.02 / R, 1, 180, 26);
    igeo.rotateX(-Math.PI / 2);
    const ipos = igeo.attributes.position, icol = new Float32Array(ipos.count * 3);
    const ic = new THREE.Color();
    for (let i = 0; i < ipos.count; i++) {
      // unit ring -> the outline: each spoke is stretched to the edge's radius
      const ux = ipos.getX(i), uz = ipos.getZ(i), ur = Math.hypot(ux, uz) || 1e-6;
      const er = edgeAt(ux / ur, uz / ur);
      ipos.setXYZ(i, ux * er, 0, uz * er);
      const lx = ipos.getX(i), lz = ipos.getZ(i);
      const wx = lx + cx, wz = lz + cz;
      // THREE SMOOTH FIELDS, no cell hash: a 74 m land-use mosaic (mown park
      // vs rougher scrub), a 26 m dryness variation and a low-contrast 9 m
      // break, each interpolated between its lattice corners.
      const use = gnoise(wx + 310, wz - 140, 74, 0x51b0);
      const veg = gnoise(wx - 90, wz + 260, 26, 0x51b1);
      const fine = gnoise(wx + 40, wz + 40, 9, 0x51b2);
      ic.copy(C_TURF).lerp(C_SCRUB, sm01((use - 0.36) / 0.34));
      ic.lerp(C_LUSH, sm01((0.44 - use) / 0.30) * 0.75);
      ic.lerp(C_DRY, sm01((veg - 0.62) / 0.30) * 0.72);
      ic.lerp(C_DIRT, sm01((fine - 0.78) / 0.16) * 0.30);   // worn patches
      // island-wide drift so 240 m of turf is not one repeated swatch
      const drift = gnoise(wx, wz, 155, 0x51b3) - 0.5;
      ic.offsetHSL(0, drift * 0.05, drift * 0.045);
      // the last metres are a worn verge along the kerb, not sand
      const rim = Math.min(1, Math.max(0, (Math.hypot(lx, lz) - (edgeAt(lx, lz) - 5)) / 5));
      if (rim > 0) ic.lerp(C_DRY, sm01(rim) * 0.45);
      icol[i * 3] = ic.r; icol[i * 3 + 1] = ic.g; icol[i * 3 + 2] = ic.b;
    }
    igeo.setAttribute("color", new THREE.BufferAttribute(icol, 3));
    if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(igeo, ["normal", "color"]);
    // turf sits at y 0 too: the sand band is moved below it so only the
    // colour (g/r) decides grass vs soil on the island itself
    const island = new THREE.Mesh(igeo, skin("annex-island-ground", [-0.35, -0.1]));
    island.position.set(cx, 0, cz);
    island.receiveShadow = true;
    island.userData.terrain = true; island.userData.worldSurface = true; island.name = "annex-island-surface";
    root.add(island);

    // (11 m inside the east quay road's outer kerb: where the old grid's last
    // street centreline less 2 m was. The quay road is narrower now and its
    // centreline is not 9 m from that kerb, so the kerb itself is asked.)
    const bridgeStart = city.maxX != null ? city.maxX - 11 : city.xLines[city.xLines.length - 1] - 2;
    const bridgeEnd = cx - R + 12;
    /* ---- THE ANNEX BRIDGE (layout sweep, downtown-shore). It was a road
       painted on a plane lying 0.5 m over the water, with two 19 m
       cable-stay pylons and fan cables holding up a deck that needed no
       holding up: a suspension bridge with no clearance, nothing under it,
       no thickness. It is now a small concrete road bridge of the kind that
       crosses a city channel: the deck RISES off each bank on a ramp held by
       retaining walls, spans the water in two spans on a central pier with
       cutwaters, carries a 0.85 m slab with an edge beam you can see from
       the water, a steel railing on a concrete upstand and lamps. The deck
       height is a ground-height provider, so feet, AI wheels and the
       player's car all drive the same hump; the colliders and the road
       record are unchanged. ---- */
    const SIDE = 8.7;                 // deck-edge / barrier centre on Z
    const WQ0 = city.maxX + 28, WQ1 = city.maxX + ANNEX_QUAY;   // the water under it
    const DECK_H = 2.4;               // deck rise over the water
    let BR_X0 = 0, BR_X1 = 0;         // the deck's ends (set once deckX0 is known)
    function deckY(x) {
      if (x <= BR_X0 + 2 || x >= BR_X1 - 4) return 0;
      const up = sm01((x - (BR_X0 + 2)) / (WQ0 + 10 - (BR_X0 + 2)));
      const dn = 1 - sm01((x - (WQ1 - 10)) / ((BR_X1 - 4) - (WQ1 - 10)));
      return DECK_H * Math.min(up, dn);
    }
    // colour buckets reused across all elements (LINEAR Lambert reflectance —
    // sRGB hex 0xb9c0c8 / 0xd9dde2 blew out to blinding white under ACES)
    const C_DECK = 0x454950;
    function bakeTarmac(hex) {
      let cv = null;
      try { cv = document.createElement("canvas"); } catch (e) { return null; }
      if (!cv || !cv.getContext) return null;
      const S = 64; cv.width = S; cv.height = S;
      const g = cv.getContext("2d"); if (!g) return null;
      g.fillStyle = hex; g.fillRect(0, 0, S, S);
      // deterministic string-seeded LCG grain (build-time code — no Math.random)
      let s = 0;
      for (let i = 0; i < hex.length; i++) s = (s * 31 + hex.charCodeAt(i)) | 0;
      s = (s ^ 0x9e3779b9) & 0x7fffffff || 0x2f6e2b1;
      const rnd = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
      for (let i = 0; i < 800; i++) {
        const lvl = (rnd() - 0.5) * 0.12;
        g.fillStyle = (lvl >= 0 ? "rgba(255,255,255," : "rgba(0,0,0,") + Math.abs(lvl).toFixed(3) + ")";
        g.fillRect((rnd() * S) | 0, (rnd() * S) | 0, 1, 1);
      }
      const tex = new THREE.CanvasTexture(cv);
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(tex);
      return tex;
    }
    const _kit = CBZ.streetKit;
    const _kitLook = _kit && _kit.look ? _kit.look() : null;
    // The deck and its road START AT THE MAINLAND CARRIAGEWAY'S EDGE, not at
    // bridgeStart (2 m short of the last street's centreline): laid from
    // there, the dark bridge road sat 5 mm over 11 m of the city street and
    // the concrete deck 2.5 cm under it, two different grains fighting for
    // the same pixels. The railings, pylons and road record keep bridgeStart.
    const deckX0 = Math.max(bridgeStart, city.maxX != null ? city.maxX : city.xLines[city.xLines.length - 1] + ((CBZ.CITY && CBZ.CITY.road) || 18) / 2);
    BR_X0 = deckX0; BR_X1 = bridgeEnd;
    // stations along the deck: 2 m, so the hump is smooth under a car
    const deckXs = [];
    for (let x = deckX0; x < bridgeEnd; x += 2) deckXs.push(x);
    deckXs.push(bridgeEnd);
    function deckPlane(d, hex, fallbackColor, y, step, kind) {
      const z0 = cz - d / 2, z1 = cz + d / 2;
      const g = new THREE.BufferGeometry();
      const uvScale = kind === "foot" ? 6 : 4, vS = kind === "foot" ? 1.5 : 4;
      let mtl = null;
      const P = [], U = [], Ln = [], Cc = [];
      const road = kind === "road" && _kit && _kit.sharedAsphalt;
      // one strip of quads per 2 m station; the road splits on its centreline
      // so asphaltLane.y (distance to kerb) runs 0 -> hw -> 0
      const bands = road ? [[z0, cz, -d / 2, 0], [cz, z1, 0, d / 2]]
        : (kind === "foot" && d > ROADW ? [[z0, cz - ROADW / 2, 0, 0], [cz + ROADW / 2, z1, 0, 0]] : [[z0, z1, 0, 0]]);
      for (let i = 0; i + 1 < deckXs.length; i++) {
        const xa = deckXs[i], xb = deckXs[i + 1], ya = y + deckY(xa), yb = y + deckY(xb);
        for (const bd of bands) {
          const za = bd[0], zb = bd[1];
          P.push(xa, ya, za, xa, ya, zb, xb, yb, zb, xa, ya, za, xb, yb, zb, xb, yb, za);
          U.push(xa / uvScale, za / vS, xa / uvScale, zb / vS, xb / uvScale, zb / vS,
            xa / uvScale, za / vS, xb / uvScale, zb / vS, xb / uvScale, za / vS);
          if (road) {
            const hw = d / 2, la = Math.abs(bd[2]) > 0 ? 0 : hw, lb = Math.abs(bd[3]) > 0 ? 0 : hw;
            // lane attr: (u, metres to the kerb, -1: the deck runs along x)
            const oa = bd[2], ob = bd[3];
            Ln.push(oa, la, -1, ob, lb, -1, ob, lb, -1, oa, la, -1, ob, lb, -1, oa, la, -1);
          }
          for (let k = 0; k < 6; k++) Cc.push(1, 1, 1);
        }
      }
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
      g.computeVertexNormals();
      if (road) {
        g.setAttribute("asphaltLane", new THREE.Float32BufferAttribute(Ln, 3));
        mtl = _kit.sharedAsphalt(3.5, 1);
      } else if (kind === "foot" && _kitLook && _kitLook.footMat) {
        g.setAttribute("color", new THREE.Float32BufferAttribute(Cc, 3));
        mtl = _kitLook.footMat;
      } else {
        const tex = bakeTarmac(hex);
        if (tex) mtl = new THREE.MeshLambertMaterial({ map: tex });
        else mtl = new THREE.MeshLambertMaterial({ color: fallbackColor });
        if (step) { mtl.polygonOffset = true; mtl.polygonOffsetFactor = -step; mtl.polygonOffsetUnits = -2 * step; }
        if (CBZ.terrainFogScale) CBZ.terrainFogScale(mtl, 0.10);
      }
      g.computeBoundingSphere();
      const p = new THREE.Mesh(g, mtl);
      p.name = kind === "road" ? "annex-bridge-road" : "annex-bridge-deck";
      p.receiveShadow = true;
      p.matrixAutoUpdate = false; p.updateMatrix();
      p.userData.terrain = true; p.userData.worldSurface = true; p.userData.islandSurface = true;
      root.add(p);
      return p;
    }
    deckPlane(18, "#8d939c", C_DECK, 0.025, 0, "foot");
    deckPlane(ROADW, "#33363d", 0x16171b, 0.055, 2, "road");
    {
      // same dash cadence/footprint as the old per-plane loop (centres at x,
      // 2.8×0.28), accumulated into one BufferGeometry; y sits paint-thin over
      // the road (0.015) with a polygonOffset decal material doing the real
      // depth separation — paint, not hovering geometry.
      const dashPos = [], dashNrm = [], dashCol = [], dashY = 0.07, hw = 0.14;
      for (let x = deckX0 + 3; x < bridgeEnd; x += 7) {
        const x0 = x - 1.4, x1 = x + 1.4, y0 = dashY + deckY(x0), y1 = dashY + deckY(x1);
        dashPos.push(
          x0, y0, cz - hw, x0, y0, cz + hw, x1, y1, cz + hw,
          x0, y0, cz - hw, x1, y1, cz + hw, x1, y1, cz - hw);
        for (let k = 0; k < 6; k++) { dashNrm.push(0, 1, 0); dashCol.push(1, 1, 1); }
      }
      const dg = new THREE.BufferGeometry();
      dg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(dashPos), 3));
      dg.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(dashNrm), 3));
      dg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(dashCol), 3));
      dg.computeBoundingSphere();
      let dashMat = _kitLook && _kitLook.yellow ? _kitLook.yellow : null;
      if (!dashMat) {
        dashMat = new THREE.MeshLambertMaterial({ color: 0x9e660c, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
        if (CBZ.terrainFogScale) CBZ.terrainFogScale(dashMat, 0.10);
      }
      const dash = new THREE.Mesh(dg, dashMat);
      dash.name = "annex-bridge-paint";
      dash.matrixAutoUpdate = false; dash.updateMatrix(); dash.renderOrder = 1;
      dash.userData.roadPaint = true;   // batch-exempt: keeps its decal material + culls as one full span
      dash.userData.terrain = true;
      root.add(dash);
    }

    // continuous SOLID fall-guard curb, one per side: the COLLIDER is the
    // same full-height box it always was (the deck is between the two, at
    // whatever height); what is DRAWN follows the deck.
    const railX0 = deckX0, railLen = Math.max(10, bridgeEnd - railX0), railX = (railX0 + bridgeEnd) / 2;
    for (const sz of [cz - SIDE, cz + SIDE]) {
      CBZ.colliders.push({ minX: railX - railLen / 2, maxX: railX + railLen / 2, minZ: sz - 0.15, maxZ: sz + 0.15, noCam: true });
    }
    if (CBZ.shoreAcc) {
      const SA = CBZ.shoreAcc();
      const conc = SA.col(0x9c9a93), concDk = SA.col(0x77756f), concWet = SA.col(0x4d4c46),
        steel = SA.col(0x3b4148), lampC = SA.col(0x2c3035), glow = SA.col(0xf3e7c4);
      const SLAB = 0.85, W = 2 * SIDE + 0.6;
      const overWater = function (x) { return x > WQ0 - 0.5 && x < WQ1 + 0.5; };
      for (let i = 0; i + 1 < deckXs.length; i++) {
        const xa = deckXs[i], xb = deckXs[i + 1], xm = (xa + xb) / 2, L = xb - xa;
        const ya = deckY(xa), yb = deckY(xb), ym = (ya + yb) / 2, pitch = Math.atan2(yb - ya, L);
        const len = Math.hypot(L, yb - ya) + 0.02;
        if (overWater(xm)) {
          // the slab: soffit underneath, edge beam each side
          SA.box(xm, ym - SLAB / 2 + 0.02, cz, len, SLAB, W - 1.2, concDk, 0, 0, pitch);
          for (const s2 of [-1, 1]) SA.box(xm, ym - SLAB / 2 + 0.12, cz + s2 * (W / 2 - 0.3), len, SLAB + 0.2, 0.6, conc, 0, 0, pitch);
        } else if (ym > 0.05) {
          // the ramp on land: fill held by two retaining walls
          const h = ym + 0.6;
          for (const s2 of [-1, 1]) SA.box(xm, h / 2 - 0.6 + 0.12, cz + s2 * (W / 2 - 0.3), L + 0.02, h + 0.2, 0.6, conc);
          SA.box(xm, ym / 2 - 0.3, cz, L + 0.02, ym + 0.6 - 0.04, W - 1.2, concDk);
        }
        // the parapet upstand under the railing
        for (const s2 of [-1, 1]) SA.box(xm, ym + 0.32, cz + s2 * SIDE, len, 0.5, 0.42, conc, 0, 0, pitch);
        // the top rail and the mid rail
        for (const s2 of [-1, 1]) {
          SA.box(xm, ym + 1.25, cz + s2 * SIDE, len, 0.07, 0.07, steel, 0, 0, pitch);
          SA.box(xm, ym + 0.88, cz + s2 * SIDE, len, 0.04, 0.04, steel, 0, 0, pitch);
        }
      }
      // posts every 2 m
      for (let x = railX0 + 1; x <= bridgeEnd - 1; x += 2) {
        const y = deckY(x);
        for (const s2 of [-1, 1]) SA.box(x, y + 0.9, cz + s2 * SIDE, 0.08, 0.75, 0.08, steel);
      }
      // the pier in the middle of the channel, with a cutwater at each end
      const PX = (WQ0 + WQ1) / 2, py = deckY(PX) - SLAB, ph = py + 3.2;
      SA.box(PX, py - ph / 2, cz, 1.6, ph, W - 3, concWet);
      SA.box(PX, py - 0.3, cz, 2.2, 0.6, W - 1.6, conc);                  // pier cap
      for (const s2 of [-1, 1]) SA.box(PX, py - ph / 2, cz + s2 * ((W - 3) / 2), 1.13, ph, 1.13, concWet, Math.PI / 4);
      // the abutment walls at each quay line, down into the water
      for (const ax of [WQ0 - 0.3, WQ1 + 0.3]) {
        const ay = deckY(ax) - SLAB;
        SA.box(ax, (ay - 3.2) / 2, cz, 0.9, ay + 3.2, W, conc);
      }
      // lamps: four a side, staggered
      for (let k = 0; k < 4; k++) {
        const x = railX0 + 10 + k * (railLen - 20) / 3;
        const s2 = k % 2 ? 1 : -1, y = deckY(x), zz = cz + s2 * (SIDE + 0.35);
        SA.cyl(x, y + 0.55, zz, 0.07, 0.1, 6.4, 8, lampC);
        SA.box(x, y + 6.9, zz - s2 * 0.6, 0.12, 0.1, 1.3, lampC);
        SA.box(x, y + 6.8, zz - s2 * 1.2, 0.5, 0.14, 0.3, glow);
      }
      const m = SA.build("annex-bridge-structure");
      if (m) { m.castShadow = true; m.receiveShadow = true; root.add(m); }
    }
    // the hump is walked and driven as drawn
    if (CBZ.registerCityGroundHeight) {
      const zA = cz - SIDE, zB = cz + SIDE;
      CBZ.registerCityGroundHeight(function (x, z) {
        if (x <= BR_X0 || x >= BR_X1 || z < zA || z > zB) return 0;
        const y = deckY(x);
        return y > 0 ? y + 0.055 : 0;
      }, { name: "annex-bridge-deck" });
    }

    // the deck barriers run the full span; AABB matches the curb edges (cz±SIDE)
    city.bridge = { minX: railX0 - 1, maxX: bridgeEnd + 5, minZ: cz - (SIDE + 0.5), maxZ: cz + (SIDE + 0.5) };
    /* THE BRIDGE'S ROAD STARTS WHERE MAIN STREET ENDS. Its record began 11 m
       inside downtown, over Main Street's last 11 m, and a car drives on
       from one record to the next only when they meet end to end (within
       6 m: city/roadrules.js findContinuation). So a car reaching the end
       of Main Street turned round instead of crossing, and in 40 s of play
       no car and no person crossed the bridge. The record now runs from
       Main Street's end to the annex, where Bridge Street takes over. */
    {
      const rx0 = isFinite(city.maxX) ? city.maxX : bridgeStart;
      city.roads.push({ x: (rx0 + bridgeEnd) / 2, z: cz, vertical: false, len: bridgeEnd - rx0, district: "bridge", w: ROADW, lanesPerDir: 1, laneW: 3.0, name: "Annex Bridge" });
    }

    // ---- landmark towers: every former mountain position becomes skyline ----
    const towers = [];
    function* tower(x, z, w, d, storeys, color, name, side) {
      // (A name board used to hover 2 m over each roof — "TWIN TOWER WEST" in
      // the sky — with a glowing red brick standing on the parapet beside it.
      // A tower is read by its facade grammar's crown, not by a caption.)
      const rec = yield* registerBuilding(x, z, w, d, storeys, color, name, "tower", side);
      towers.push(rec.lot);
      return rec;
    }

    /* ==================================================================
       THE DISTRICT PLAN (layout sweep 3, shore-water). The annex was a 4 by
       4 table: five streets each way 40 m apart, every block the same 33 m
       square of lawn with one small house standing alone in the middle of
       it, the towers dropped into cells. Nobody builds a business district
       on a channel like that. It is now planned the way a waterfront
       district grows from its bridge:
         · BRIDGE STREET, the high street, runs in from the bridge through
           the middle to East Street; the twin towers stand on it.
         · QUAY ROAD runs behind the waterfront, 36 m back from the quay
           wall: the promenade, a lawn and the waterfront houses between it
           and the water.
         · NORTH STREET and SOUTH STREET carry the two causeways (the Mercy
           causeway lands on North Street, the speedway causeway on South
           Street); EAST STREET closes the district on the land side.
         · ANNEX STREET crosses the district north to south; TOWER LANE and
           MILL LANE are short side streets that end in T junctions.
       Blocks are different sizes and are BUILT UP ALONG THEIR STREETS: every
       building stands at the back of the footway, its door on the street it
       faces, gardens and a square behind. Local metres from the centre (x
       east, z south). Every street ends at a junction or a port. */
    const WALK = 2.4;                                   // footway width
    const SB = ROADW / 2 + WALK;                        // street centre to a building's front: 5.9 m
    // Bridge Street is the high street: 5 m pavements (its walk then lines up
    // with the bridge's footways and downtown's, for the street crowd)
    const WALK_HIGH = 5.0, SBH = ROADW / 2 + WALK_HIGH;  // 8.5 m
    const STREETS = [
      { name: "Quay Road",     v: true,  at: -96, a: -80, b: 80 },
      { name: "Annex Street",  v: true,  at: -42, a: -80, b: 80 },
      { name: "Mill Lane",     v: true,  at: 30,  a: 0,   b: 80 },
      { name: "East Street",   v: true,  at: 92,  a: -80, b: 80 },
      { name: "North Street",  v: false, at: -80, a: -96, b: 92, edge: "north" },
      { name: "Tower Lane",    v: false, at: -40, a: -42, b: 92 },
      { name: "Bridge Street", v: false, at: 0,   a: -96, b: 92, bridge: true, walk: WALK_HIGH },
      { name: "South Street",  v: false, at: 80,  a: -96, b: 92, edge: "south" },
    ];
    // what stands on the blocks. x, z: the footprint's centre; w along x, d
    // along z; side: the face its door is on (0 n, 1 s, 2 w, 3 e). Each one
    // is placed against the footway of the street it faces (SB from that
    // street's centre line).
    const PLAN_TOWERS = [
      // the twin towers front Bridge Street, west of the middle
      { x: -20, z: -SBH - 10, w: 19, d: 20, s: 38, c: 0x667991, name: "TWIN TOWER WEST", side: 1 },
      { x: 8, z: -SBH - 10, w: 19, d: 20, s: 32, c: 0x71849d, name: "TWIN TOWER EAST", side: 1 },
      // the corner of North Street and Quay Road
      { x: -96 + SB + 7, z: -80 + SB + 7.5, w: 14, d: 15, s: 8, c: 0x596b82, name: "NORTHWEST TOWER", side: 0 },
      // the corner of Bridge Street and East Street
      { x: 92 - SB - 7.5, z: SBH + 7.5, w: 15, d: 15, s: 9, c: 0x8f8578, name: "SOUTHEAST TOWER", side: 0 },
      // on North Street, beside the Mercy causeway's landing
      { x: 72, z: -80 + SB + 7, w: 14, d: 14, s: 7, c: 0x5e7d86, name: "NORTHEAST TOWER", side: 0 },
    ];
    // (venue: a place of its own out of city/venue_*.js on that row's lot; the
    // rows keep their count and order, their numbers are the houses' ids.
    // apron: paved ground it needs clear; drive: where its cars cross the
    // footway, [street, side of it, from, to])
    const PLAN_HOUSES = [
      // north-west block: Bridge Street frontage, Annex Street side
      { x: -80.6, z: -SBH - 7, w: 18, d: 14, s: 4, side: 1 },
      { x: -58.4, z: -SBH - 7, w: 20, d: 14, s: 3, side: 1 },
      { x: -68, z: -44, w: 36, d: 20, s: 1, side: 2, venue: "bowling", apron: { x: -88, z: -44, w: 4.2, d: 20 } },
      // south-west block: Bridge Street frontage, Quay Road side (the
      // service station holds its South Street frontage)
      { x: -80.6, z: SBH + 7, w: 18, d: 14, s: 3, side: 0 },
      { x: -57.9, z: SBH + 7, w: 16, d: 14, s: 3, side: 0, venue: "laundry" },
      { x: -96 + SB + 7, z: 40, w: 14, d: 18, s: 3, side: 2 },
      // North Street row, between the towers' block and the street
      { x: -25.1, z: -80 + SB + 7, w: 18, d: 14, s: 4, side: 0 },
      { x: -2, z: -80 + SB + 7, w: 16, d: 14, s: 3, side: 0 },
      { x: 21, z: -80 + SB + 7, w: 18, d: 14, s: 4, side: 0 },
      { x: 47, z: -80 + SB + 7.5, w: 26, d: 15, s: 1, side: 0, venue: "brewery", opt: { silo: -1 }, apron: { x: 62.2, z: -66.6, w: 3.4, d: 3.4 } },
      // the towers' block, east of the showroom
      { x: 64, z: -SBH - 7, w: 18, d: 14, s: 4, side: 1 },
      // south-middle block: Bridge Street frontage, the square behind,
      // one on South Street
      { x: -22, z: SBH + 9.5, w: 24, d: 19, s: 1, side: 0, venue: "cinema" },
      { x: -1, z: SBH + 7, w: 14, d: 14, s: 3, side: 0 },
      { x: 16.1, z: SBH + 7, w: 14, d: 14, s: 3, side: 0 },
      { x: -10, z: 80 - SB - 7, w: 16, d: 14, s: 3, side: 1 },
      // south-east block
      { x: 47, z: SBH + 7, w: 18, d: 14, s: 3, side: 0 },
      { x: 92 - SB - 7, z: 80 - SB - 7, w: 14, d: 14, s: 3, side: 1 },
      // the waterfront, between Quay Road and the promenade lawn
      { x: -113.5, z: -58, w: 17, d: 30, s: 1, side: 3, venue: "museum" },
      { x: -110, z: 58, w: 16, d: 28, s: 1, side: 3, venue: "palmhouse" },
      // the rest of the street fronts: North Street beside the north-west
      // tower, Quay Road below the service station's corner, the backs of
      // the North Street row on Tower Lane, both sides of Mill Lane, South
      // Street, East Street
      { x: -62, z: -80 + SB + 7, w: 18, d: 14, s: 3, side: 0 },
      { x: -96 + SB + 7, z: 62.5, w: 14, d: 23, s: 1, side: 1, venue: "carwash", drive: [["South Street", -1, -81.6, -76.8], ["Quay Road", 1, 51.3, 57.4]] },
      { x: -20, z: -40 - SB - 6, w: 14, d: 12, s: 2, side: 1 },
      { x: 50, z: -40 - SB - 6, w: 14, d: 12, s: 2, side: 1 },
      { x: 30 - SB - 7, z: 34, w: 14, d: 16, s: 3, side: 3 },
      { x: 12, z: 58.8, w: 15, d: 28, s: 1, side: 1, venue: "church" },
      { x: -29, z: 80 - SB - 7, w: 12, d: 14, s: 3, side: 1 },
      { x: 54, z: 36, w: 32, d: 20, s: 1, side: 1, venue: "market", opt: { park: { x0: 38, x1: 70, z0: 47, z1: 74 } }, apron: { x: 54, z: 60, w: 32, d: 28 }, drive: [["South Street", -1, 38, 43.2], ["South Street", -1, 64.8, 70]] },
      { x: 92 - SB - 7, z: 45, w: 14, d: 16, s: 4, side: 3 },
    ];
    const DRIVES = PLAN_HOUSES.reduce(function (L, h) { return h.drive ? L.concat(h.drive) : L; }, []);
    const SHOWROOM_AT = { x: 40, z: -SBH - 6.5, side: 1 };         // on Bridge Street, beside the twin towers
    const GAS_AT = { x: -60, z: 80 - SB - 13, rot: Math.PI };      // its forecourt on South Street
    // the square behind the south-middle block's Bridge Street row
    const SQUARE = { x0: -30, x1: 4, z0: 28, z1: 56 };
    // the showroom's shell (its builder and the far plan read the same numbers)
    const SHOWROOM_W = 18, SHOWROOM_D = 13;
    const showroomOpts = function () { return { showroom: true, retail: true, fh: 5.0, glassKind: "clear", dress: { style: "showroom", accent: 0x12a24c } }; };
    // the houses along the streets: shops and flats, two to four storeys,
    // each at the back of its footway with its door on the street
    const HOUSE_PALETTE = [0xb9a58a, 0x9c5a44, 0xd8cfbf, 0x8e8a83, 0xa8704f, 0xc9b79a, 0x6f6a63, 0xbfa48a];
    const houseColor = function (i) { return HOUSE_PALETTE[(i * 5 + 3) % HOUSE_PALETTE.length]; };
    /* THE DISTRICT'S SHELLS, FOR THE FAR WORLD (city/metro.js BUILT). A phone
       does not hold the district's buildings until it is near them, and never
       builds them in flight; without a plan the far world did not know they
       existed, and the district was bare streets from the air and from across
       the water. Each shell as cityMakeBuilding will raise it, the same record
       a town's plan gives (city/towngen.js planTown). Where the shell already
       stands, the far world has its exact numbers and this one is passed over
       (first wins). It is the annex record's (annex.farPlan, below): a world
       that did not build the annex has no plan of it. */
    const annexPlan = function () {
      const out = [];
      const put = function (x, z, w, d, storeys, color, opts, side) {
        const cw = CBZ.cityShellColorway ? CBZ.cityShellColorway(x, z, color, opts) : null;
        const raw = cw ? cw.color : color;
        out.push({ x: x, z: z, w: w, d: d, storeys: storeys, color: CBZ.cityGradeHex ? CBZ.cityGradeHex(raw) : raw,
          facade: cw ? cw.facade : "office", masonry: !!(cw && cw.masonry), fh: (opts && opts.fh) || 3.2,
          look: CBZ.cityShellSkin ? function () { return CBZ.cityShellSkin(x, z, w, d, storeys, side, color, opts); } : null });
      };
      for (const t of PLAN_TOWERS) put(cx + t.x, cz + t.z, t.w, t.d, t.s, t.c, null, t.side);
      put(cx + SHOWROOM_AT.x, cz + SHOWROOM_AT.z, SHOWROOM_W, SHOWROOM_D, 1, 0x8c9096, showroomOpts(), SHOWROOM_AT.side);
      for (let i = 0; i < PLAN_HOUSES.length; i++) {
        const h = PLAN_HOUSES[i], V = h.venue && CBZ.cityVenues ? CBZ.cityVenues.shell(h.venue, h) : null;
        if (!V || !V.lone) put(cx + h.x, cz + h.z, h.w, h.d, h.s, V ? V.color : houseColor(i), V ? V.opts : null, h.side);
      }
      return out;
    };

    // ---- service station: world/fuel_station.js, the SAME builder the
    //      disaster island uses (canopy, dispensers, lit store you can walk
    //      into, price pylon). It used to straddle the (cx-80, cz+80) junction
    //      and cut both streets; it now holds a proper mid-block frontage on
    //      the cz+80 cross-street, facing it, with aprons out to the shoulder.
    function* gasStation(x, z, rotY) {
      const SZ = CBZ.FUEL_STATION_SIZE || { frontage: 24, depth: 26 };
      const odd = Math.abs(Math.round(Math.sin(rotY))) === 1;
      const w = odd ? SZ.depth : SZ.frontage, d = odd ? SZ.frontage : SZ.depth;
      addPlaced(x, z, w, d);
      let due = performance.now() + 4;
      const late = function () { const t = performance.now(); if (t < due) return false; due = t + 4; return true; };
      const st = CBZ.buildFuelStationSteps
        ? yield* CBZ.buildFuelStationSteps({ parent: root, x, z, y: 0, rotY, deck: 0.06, walkRise: 0, apron: 1.2, brand: "Island Gas", realGoods: !!CBZ.storeGoodsStation }, late)
        : null;
      const shopDef = { kind: "gas", name: "Island Gas", gas: true, retail: true };
      const sd = st && st.door
        ? { x: st.door.x - st.door.nx * 3.2, z: st.door.z - st.door.nz * 3.2, nx: -st.door.nx, nz: -st.door.nz }
        : { x, z, nx: 0, nz: 1 };
      const lotRec = {
        cx: x, cz: z, w, d, kind: "gas", district: "island",
        building: {
          shop: shopDef, name: "Island Gas", gas: true, fuelStation: true,
          door: sd, vendorSpot: st ? st.vendor : null,
          station: st ? st.group : null, stationRec: st ? st.stationRec : null,
          w, d,
        },
      };
      if (st && st.stationRec) st.stationRec.lot = lotRec;
      // real goods on its shelves, a real safe behind its counter
      if (st && CBZ.cityStationShopFloor) CBZ.cityStationShopFloor(lotRec, st);
      lots.push(lotRec);
      if (city.shopLots) city.shopLots.push(lotRec);
    }

    // ISLAND CARS ARE REAL CARS (user-filmed: the old two-box props read as a
    // different, cheaper world — "why would the island have a different car
    // situation?"). Every spot is recorded and filled with a REAL vehicles.js
    // car — same unified visual as mainland traffic, enterable, stealable,
    // choppable. Spawn is deferred: spawnCityTraffic clears cityCars at the
    // start of every run, so the island re-fills right after it (see the wrap
    // below). No static colliders — a real car is solid through the car system
    // and must be free to drive away.
    const carSpots = [];
    function parkedCar(x, z, vertical, color, rare) {
      carSpots.push({ x, z, vertical, rare: !!rare });
    }
    let carFills = 0;
    function spawnAnnexCars() {
      carFills++;
      if (!CBZ.cityMakeCar || !CBZ.city || !CBZ.city.arena) return;
      const econ = CBZ.cityEcon;
      for (const s of carSpots) {
        const heading = s.heading != null ? s.heading : s.vertical ? (Math.random() < 0.5 ? 0 : Math.PI) : (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
        const model = econ && econ.pickCar ? econ.pickCar(s.rare || Math.random() < 0.12) : null;
        const c = CBZ.cityMakeCar(s.x, s.z, heading, s.vertical, model, 0.2);
        c.ai = false; c.v = 0; c.baseV = 0; c.road = null;   // parked until someone takes it
      }
    }
    annexCarHook = spawnAnnexCars;

    /* THE ISLAND AUTO SHOWROOM is a real dealership: the same shell every
       building in the city is (city/buildings.js), a double-height franchise
       showroom (city/facades/commercial.js "showroom": the glazed front, the
       drive-in bay, the canopy, the brand wall in the dealer's green) with
       the cars on plinths on its floor. It was three slabs of blue wall, a
       roof slab, two posts and a green bar, with a name-and-price board
       floating over every car. */
    function showroom(x, z, side) {
      const W = SHOWROOM_W, D = SHOWROOM_D;
      // f: +1 when the glass faces south (side 1), -1 when it faces north
      const f = side === 1 ? 1 : -1;
      addPlaced(x, z, W, D);
      const b = build(root, x, z, W, D, 1, 0x8c9096, side === 1 ? 1 : 0, showroomOpts());
      lots.push({ cx: x, cz: z, w: W, d: D, kind: "carlot", district: "island",
        building: { name: "Island Auto Showroom", group: b && b.group, door: { x: x, z: z + f * (D / 2 + 1.6), nx: 0, nz: f } } });
      // the name on the brand wall (the city's one shop-front maker); the
      // forecourt is the footway it opens onto
      if (b && CBZ.cityShopFront) CBZ.cityShopFront(b, side === 1 ? 1 : 0, W, D, 0x12a24c, "Island Auto", "carlot");
      // the sales desk by the glass, the feature-car plinths
      box(x - 6.4, 0.5, z + f * 3.2, 2.0, 1.0, 0.9, 0x44505c, { solid: true });
      box(x - 6.4, 1.06, z + f * 3.2, 2.1, 0.08, 1.0, 0xe6e8ee, { cast: false });
      const showSpots = [
        { dx: -4.2, dz: -1.8, vert: true,  c: 0xe24b4b },
        { dx:  4.2, dz: -1.8, vert: true,  c: 0x3c6fd6 },
        { dx:  0.0, dz: -3.6, vert: false, c: 0xf2c43d },
        { dx:  4.2, dz: 3.0, vert: true, c: 0xa8afb2 },
      ];
      for (const s of showSpots) {
        box(x + s.dx, 0.08, z + f * s.dz, s.vert ? 2.6 : 5.0, 0.16, s.vert ? 5.0 : 2.6, 0xc8ccd4, { cast: false });
        parkedCar(x + s.dx, z + f * s.dz, s.vert, s.c, true);
      }
    }

    // is a point on a street or its footway (trees, cars and the kerbside
    // must keep off the carriageway)
    function nearRoad(x, z, w, d) {
      const lx = x - cx, lz = z - cz;
      for (const S of STREETS) {
        const L = S.span;
        if (!L) continue;
        const sb = ROADW / 2 + (S.walk || WALK);
        if (S.v) { if (Math.abs(lx - S.at) < w / 2 + sb && lz > L.a - sb && lz < L.b + sb) return true; }
        else if (Math.abs(lz - S.at) < d / 2 + sb && lx > L.a - sb && lx < L.b + sb) return true;
      }
      return false;
    }

    // ---- island street materials: SAME photorealistic streetkit.js look as downtown spawn ----
    // Previously bakeTarmac("#8d939c") / ("#33363d") omitted SRGBColorSpace and
    // asphaltDetail, turning the annex sidewalks blinding pure white and the
    // asphalt fake light-grey clay, while missing terrain/worldSurface flags let
    // farcull/slice pop the road & sidewalk right inside character view.
    let roadMat = _kit && _kit.sharedAsphalt ? _kit.sharedAsphalt(3.5, 1) : null;
    if (!roadMat) {
      const streetTex = bakeTarmac("#33363d");
      if (streetTex) streetTex.repeat.set(1, 1);
      roadMat = CBZ.roadMat
        ? CBZ.roadMat(streetTex ? { color: 0xffffff, map: streetTex, detailRepeat: 1 } : { color: 0x16171b })
        : new THREE.MeshLambertMaterial(streetTex ? { map: streetTex } : { color: 0x16171b });
      roadMat.polygonOffset = true; roadMat.polygonOffsetFactor = -1; roadMat.polygonOffsetUnits = -2;
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(roadMat, 0.10);
    }
    let kerbMat = _kitLook && _kitLook.footMat ? _kitLook.footMat : null;
    if (!kerbMat) {
      const kerbTex = bakeTarmac("#8d939c");
      if (kerbTex) kerbTex.repeat.set(1, 1);
      kerbMat = new THREE.MeshLambertMaterial(kerbTex ? { map: kerbTex } : { color: 0x454950 });
      kerbMat.polygonOffset = true; kerbMat.polygonOffsetFactor = 1; kerbMat.polygonOffsetUnits = 2;
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(kerbMat, 0.10);
    }
    const graniteKerbMat = (_kitLook && _kitLook.kerbMat) || kerbMat;
    // ONE merged surface for the whole island network.
    const SURF_UV = 6;                       // metres per footway slab texture repeat (4 x 1.5 m slabs)
    const rdP = [], rdN = [], rdU = [], rdL = [];      // asphalt (+ asphaltLane)
    const kbP = [], kbN = [], kbU = [], kbC = [];      // concrete sidewalk footway (+ vertex colors)
    const krP = [], krN = [], krU = [], krC = [];      // raised 3D granite curbs along street edges
    const dashAll = [], dashNrm = [], dashCol = [];    // every centre dash, one mesh
    const laid = [];                                   // the same pieces, for whoever walks and drives on them
    function surfQuad(P, N, U, x0, x1, z0, z1, y, C, L, vertical, centerCoord, halfW) {
      laid.push({ x0: x0, x1: x1, z0: z0, z1: z1, y: y });
      const VS = C ? 1.5 : SURF_UV;          // (a footway slab is 1.5 m each way)
      const u0 = x0 / SURF_UV, u1 = x1 / SURF_UV, v0 = -z1 / VS, v1 = -z0 / VS;
      P.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0);
      for (let i = 0; i < 6; i++) N.push(0, 1, 0);
      U.push(u0, v1, u0, v0, u1, v0, u0, v1, u1, v0, u1, v1);
      if (C) { for (let i = 0; i < 6; i++) C.push(1, 1, 1); }
      if (L) {
        const pts = [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]];
        for (let i = 0; i < 6; i++) {
          const u = vertical ? (pts[i][0] - centerCoord) : (pts[i][1] - centerCoord);
          const e = Math.max(0, halfW - Math.abs(u));
          L.push(u, e, vertical ? 1 : -1);
        }
      }
    }
    // Raised 3D granite kerb stone strip (top + vertical road face), using streetkit kerb UV layout
    function kerbStrip(x0, x1, z0, z1, y0, y1, vertical, faceSign) {
      const len = vertical ? Math.abs(z1 - z0) : Math.abs(x1 - x0);
      const u0 = 0, u1 = len / 4;
      // top face (v: 0..0.48)
      krP.push(x0, y1, z0, x0, y1, z1, x1, y1, z1, x0, y1, z0, x1, y1, z1, x1, y1, z0);
      for (let i = 0; i < 6; i++) { krN.push(0, 1, 0); krC.push(1, 1, 1); }
      if (vertical) krU.push(u0, 0.02, u1, 0.02, u1, 0.48, u0, 0.02, u1, 0.48, u0, 0.48);
      else krU.push(u0, 0.02, u0, 0.48, u1, 0.48, u0, 0.02, u1, 0.48, u1, 0.02);
      // vertical kerb face toward carriageway (v: 0.52..0.98)
      if (vertical) {
        const fx = faceSign > 0 ? x1 : x0, nx = faceSign > 0 ? 1 : -1;
        if (nx > 0) krP.push(fx, y0, z0, fx, y1, z0, fx, y1, z1, fx, y0, z0, fx, y1, z1, fx, y0, z1);
        else krP.push(fx, y0, z0, fx, y1, z1, fx, y1, z0, fx, y0, z0, fx, y0, z1, fx, y1, z1);
        for (let i = 0; i < 6; i++) { krN.push(nx, 0, 0); krC.push(1, 1, 1); }
        krU.push(u0, 0.98, u0, 0.52, u1, 0.52, u0, 0.98, u1, 0.52, u1, 0.98);
      } else {
        const fz = faceSign > 0 ? z1 : z0, nz = faceSign > 0 ? 1 : -1;
        if (nz > 0) krP.push(x0, y0, fz, x1, y1, fz, x0, y1, fz, x0, y0, fz, x1, y0, fz, x1, y1, fz);
        else krP.push(x0, y0, fz, x0, y1, fz, x1, y1, fz, x0, y0, fz, x1, y1, fz, x1, y0, fz);
        for (let i = 0; i < 6; i++) { krN.push(0, 0, nz); krC.push(1, 1, 1); }
        krU.push(u0, 0.98, u1, 0.52, u0, 0.52, u0, 0.98, u1, 0.98, u1, 0.52);
      }
    }
    function surfMesh(P, N, U, material, name, C, L) {
      if (!P.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(N), 3));
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(U), 2));
      if (C && C.length) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(C), 3));
      if (L && L.length) g.setAttribute("asphaltLane", new THREE.BufferAttribute(new Float32Array(L), 3));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
      m.name = name;
      m.userData.islandSurface = true;   // non-empty userData: batch.js spares it
      m.userData.terrain = true;         // farcull/slice: permanent ground surface, never pop in view
      m.userData.worldSurface = true;
      root.add(m);
      return m;
    }
    let lineMat = _kitLook && _kitLook.yellow ? _kitLook.yellow : null;
    if (!lineMat) {
      lineMat = new THREE.MeshLambertMaterial({ color: 0x9e660c, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(lineMat, 0.10);
    }
    function nearDoor(x, z, radius) {
      const r2 = radius * radius;
      for (const lot of lots) {
        const d = lot.building && lot.building.door;
        if (!d) continue;
        const ex = d.x - d.nx * 4.8, ez = d.z - d.nz * 4.8;
        const vx = ex - d.x, vz = ez - d.z, wx = x - d.x, wz = z - d.z;
        const den = vx * vx + vz * vz || 1;
        const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / den));
        const dx = x - (d.x + vx * t), dz = z - (d.z + vz * t);
        if (dx * dx + dz * dz < r2) return true;
      }
      return false;
    }
    /* ---- THE ISLAND STREET NETWORK: every street ends in a junction ------
       OWNER: "glitch where roads end abruptly in the gang city game."

       This island is the first place you reach from downtown, and it was
       where the streets stopped. They were a SCAN, copied from the disaster
       island: walk each grid line in 4 m steps, lay asphalt while the point
       is inside the rim and not near a building, cut the run when it is not.
       Nothing ever asked where a street should END, so they ended wherever
       the scan did:
         · at a tower wall — the landmarks stood on the lines (see `cell`),
           so the centre crossroads, two junctions and a corner were each a
           building with four stubs pointing at it;
         · at the rim — every line ran on 25-35 m past the outermost cross
           street and stopped square in the grass above the beach;
         · short of every causeway — the Mercy deck quit over the bay 36 m
           off the north shore, and the speedway deck began 7 m off the end
           of an avenue it only half overlapped.

       Now the network is PLANNED, not scanned. Each line runs between its
       outermost crossings (plus half a road, so the corner box is whole),
       i.e. the grid is closed: every end is a T or a corner. A causeway that
       arrives from outside docks onto a street that reaches it — the bridge
       on the centre street, the speedway causeway T'd onto the south street
       (island_speedway.js reads `annex.streets`), the Mercy causeway T'd onto
       the north street, which runs east to meet its lane (biome_snow.js
       publishes the lane as CBZ.annexPorts and reads `annex.streets` back).
       Pure data + closed-form math; no rng draws. */
    const HWR = ROADW / 2, KERB = WALK;       // the footway: 2.4 m to the back of it, where the buildings stand
    // each street's drawn span along its line (local metres): its end
    // crossings plus half a road, so the corner box is whole; aJ/bJ false
    // where the end is a port (the bridge, a causeway) instead of a junction
    for (const S of STREETS) S.span = { a: S.a - HWR, b: S.b + HWR, aJ: true, bJ: true };
    const streetNamed = function (n) { for (const S of STREETS) if (S.name === n) return S; return null; };
    // PORT: the bridge from downtown lands on Bridge Street's west end (butt cleanly at bridgeEnd)
    const bridgeT = bridgeEnd - cx;
    { const L = streetNamed("Bridge Street").span; if (bridgeT < L.a) { L.a = bridgeT; L.aJ = false; } }
    // PORTS from other builders' causeways (parse-time lanes, see header).
    // A lane landing on the north/south shore stretches that edge street
    // sideways until the lane's whole deck width sits on it.
    for (const pt of (CBZ.annexPorts || [])) {
      if (!pt || !isFinite(pt.x) || !(pt.half > 0)) continue;
      const S = pt.side === "north" ? streetNamed("North Street") : (pt.side === "south" ? streetNamed("South Street") : null);
      if (!S) continue;
      const L = S.span;
      const t0 = pt.x - pt.half - cx, t1 = pt.x + pt.half - cx;
      // lane misses the island + beach (+ biome_snow's 8 m landing margin)
      if (Math.max(0, Math.abs(pt.x - cx) - pt.half) >= R + 14 + 8) continue;
      if (t1 > L.b) { L.b = t1; L.bJ = false; }
      if (t0 < L.a) { L.a = t0; L.aJ = false; }
    }

    function layStreet(S) {
      const vertical = S.v, L = S.span;
      if (!L) return;
      const KERB = S.walk || WALK;            // this street's footway
      const fixed = (vertical ? cx : cz) + S.at;
      const base = vertical ? cz : cx;
      const len = L.b - L.a, mid = (L.a + L.b) / 2;
      const x = vertical ? fixed : base + mid, z = vertical ? base + mid : fixed;
      // THE TWO AXES SIT 15 mm APART, so crossings are never coplanar.
      const rY = vertical ? 0.050 : 0.065, kY = vertical ? 0.042 : 0.057;
      // the shoulders wrap a junction end (closes the outer corner), never a port
      const s0 = base + L.a - (L.aJ ? KERB : 0), s1 = base + L.b + (L.bJ ? KERB : 0);
      const r0 = base + L.a, r1 = base + L.b;
      // centre dashes, every 6 m, never through a junction box
      // the crossings on this street: every street of the other axis whose
      // span reaches this line and whose line lies inside this span
      const crossT = [];
      for (const O of STREETS) {
        if (O.v === vertical || !O.span) continue;
        if (S.at >= O.span.a && S.at <= O.span.b && O.at >= L.a && O.at <= L.b) crossT.push(O.at);
      }
      function footSpans(sg) {
        const lat = S.at + sg * (HWR + KERB * 0.5);
        const cuts = [];
        for (const O of STREETS) {
          if (O.v === vertical || !O.span) continue;
          if (O.span.a < lat && O.span.b > lat) cuts.push([base + O.at - HWR, base + O.at + HWR]);
        }
        cuts.sort(function (a, b) { return a[0] - b[0]; });
        const out = []; let a = s0;
        for (const c of cuts) {
          if (c[1] <= a) continue;
          if (c[0] > a + 0.05) out.push([a, Math.min(c[0], s1)]);
          a = Math.max(a, c[1]);
          if (a >= s1) break;
        }
        if (s1 > a + 0.05) out.push([a, s1]);
        return out;
      }
      if (vertical) {
        for (const sp of footSpans(-1)) surfQuad(kbP, kbN, kbU, fixed - HWR - KERB, fixed - HWR, sp[0], sp[1], kY, kbC);
        for (const sp of footSpans(1)) surfQuad(kbP, kbN, kbU, fixed + HWR, fixed + HWR + KERB, sp[0], sp[1], kY, kbC);
        // Split road along centreline so asphaltLane.y (kerb distance) interpolates 0 -> HWR -> 0
        surfQuad(rdP, rdN, rdU, fixed - HWR, fixed, r0, r1, rY, null, rdL, true, fixed, HWR);
        surfQuad(rdP, rdN, rdU, fixed, fixed + HWR, r0, r1, rY, null, rdL, true, fixed, HWR);
      } else {
        for (const sp of footSpans(-1)) surfQuad(kbP, kbN, kbU, sp[0], sp[1], fixed - HWR - KERB, fixed - HWR, kY, kbC);
        for (const sp of footSpans(1)) surfQuad(kbP, kbN, kbU, sp[0], sp[1], fixed + HWR, fixed + HWR + KERB, kY, kbC);
        surfQuad(rdP, rdN, rdU, r0, r1, fixed - HWR, fixed, rY, null, rdL, false, fixed, HWR);
        surfQuad(rdP, rdN, rdU, r0, r1, fixed, fixed + HWR, rY, null, rdL, false, fixed, HWR);
      }
      // Raised granite curb strips along each straight block span between junctions
      // (stops 6.2 m clear of junction centrelines so props.js rounded returns join cleanly)
      const cutPts = [L.a];
      for (const c of crossT) cutPts.push(c);
      cutPts.push(L.b);
      cutPts.sort(function (a, b) { return a - b; });
      const KB_CLR = HWR + 3.4, KW = 0.24, KY0 = 0.04, KY1 = 0.17;
      for (let si = 0; si + 1 < cutPts.length; si++) {
        const a = cutPts[si] + (si === 0 && !L.aJ ? 0.5 : KB_CLR);
        const b = cutPts[si + 1] - (si + 1 === cutPts.length - 1 && !L.bJ ? 0.5 : KB_CLR);
        if (b - a < 2.0) continue;
        for (const sg of [-1, 1]) {
          // (the kerb is dropped where a car park or a yard opens on the street)
          const e0 = sg < 0 ? fixed - HWR - KW : fixed + HWR, runs = [], open = DRIVES.filter(function (q) { return q[0] === S.name && q[1] === sg && q[3] > a && q[2] < b; }).sort(function (p, q) { return p[2] - q[2]; });
          let at = a;
          for (const q of open) { if (q[2] - at > 0.4) runs.push([at, q[2]]); at = Math.max(at, q[3]); }
          if (b - at > 0.4) runs.push([at, b]);
          for (const q of runs) { if (vertical) kerbStrip(e0, e0 + KW, base + q[0], base + q[1], KY0, KY1, true, -sg); else kerbStrip(base + q[0], base + q[1], e0, e0 + KW, KY0, KY1, false, -sg); }
        }
      }
      const dashes = Math.max(1, Math.floor(len / 6));
      const dashY = rY + 0.015;
      for (let i = 0; i < dashes; i++) {
        const tt = L.a + (i + 0.5) * (len / dashes);
        if (tt < L.a + 2 || tt > L.b - 2) continue;
        let inBox = false;
        for (const c of crossT) if (Math.abs(tt - c) < HWR + 2.4) { inBox = true; break; }
        if (inBox) continue;
        const lx = vertical ? fixed : base + tt, lz = vertical ? base + tt : fixed;
        const hx = vertical ? 0.15 : 1.2, hz = vertical ? 1.2 : 0.15;
        dashAll.push(
          lx - hx, dashY, lz - hz, lx - hx, dashY, lz + hz, lx + hx, dashY, lz + hz,
          lx - hx, dashY, lz - hz, lx + hx, dashY, lz + hz, lx + hx, dashY, lz - hz);
        for (let q = 0; q < 6; q++) { dashNrm.push(0, 1, 0); dashCol.push(1, 1, 1); }
      }
      const seg = { x, z, len, vertical, district: "island", w: ROADW, lanesPerDir: 1, laneW: 3.0, name: S.name };
      roadSegs.push(seg); city.roads.push(seg);
    }
    const islandXLines = [], islandZLines = [];
    for (const S of STREETS) {
      (S.v ? islandXLines : islandZLines).push((S.v ? cx : cz) + S.at);
      layStreet(S);
    }

    // THE FOUR ISLAND SURFACE MESHES. Asphalt + concrete footway + granite kerb + paint.
    if (CBZ.registerDrawnGround) CBZ.registerDrawnGround(laid, { name: "annex streets" });
    surfMesh(kbP, kbN, kbU, kerbMat, "annex-street-shoulder", kbC);
    surfMesh(krP, krN, krU, graniteKerbMat, "annex-street-kerb", krC);
    surfMesh(rdP, rdN, rdU, roadMat, "annex-street-surface", null, rdL);
    if (dashAll.length) {
      const dg = new THREE.BufferGeometry();
      dg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(dashAll), 3));
      dg.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(dashNrm), 3));
      dg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(dashCol), 3));
      dg.computeBoundingSphere();
      const dmesh = new THREE.Mesh(dg, lineMat);
      dmesh.name = "annex-street-paint";
      dmesh.matrixAutoUpdate = false; dmesh.updateMatrix(); dmesh.renderOrder = 1;
      dmesh.userData.roadPaint = true;   // batch-exempt: keeps the decal material
      dmesh.userData.terrain = true;
      root.add(dmesh);
    }

    // Traffic lights and the radar use the same intersection records as
    // downtown: one per crossing with three or four legs (a corner is a bend,
    // not a signalled junction).
    for (const Vs of STREETS) for (const Hs of STREETS) {
      if (!Vs.v || Hs.v) continue;
      const V = Vs.span, H = Hs.span, tz = Hs.at, tx = Vs.at;
      if (tz < V.a || tz > V.b || tx < H.a || tx > H.b) continue;
      const legs = (V.a < tz - HWR - 1 ? 1 : 0) + (V.b > tz + HWR + 1 ? 1 : 0) +
                   (H.a < tx - HWR - 1 ? 1 : 0) + (H.b > tx + HWR + 1 ? 1 : 0);
      if (legs < 3) continue;
      city.intersections.push({ x: cx + tx, z: cz + tz, i: -1, j: -1, phase: 0, t: rng() * 6, ns: true, light: null, district: "island" });
    }
    // a causeway deck crosses the verge between its street and the
    // district's edge: nothing (trees) may stand in that corridor
    const NORTH_Z = streetNamed("North Street").at, SOUTH_Z = streetNamed("South Street").at;
    function inPort(x, z) {
      for (const pt of (CBZ.annexPorts || [])) {
        if (!pt || !isFinite(pt.x) || Math.abs(x - pt.x) > pt.half + 2) continue;
        if (pt.side === "north" && z < cz + NORTH_Z + HWR) return true;
        if (pt.side === "south" && z > cz + SOUTH_Z - HWR) return true;
      }
      return false;
    }
    city.allXLines = city.xLines.concat(islandXLines);
    city.allZLines = city.zLines.concat(islandZLines);

    // ---- trees make the new district feel inhabited. INSTANCED (owner rule
    //      #4): the old island trees were per-tree box pairs (trunk box +
    //      foliage box) — dozens of separate meshes/draw calls and a flat slab
    //      look. They are now ONE tapered-trunk InstancedMesh + ONE stacked-
    //      cone crown InstancedMesh (2 draw calls for every island tree), with
    //      prettier shapes and per-instance scale/colour variation. A SPARSE
    //      set of colliders is kept (only the biggest few trunks) so the island
    //      still feels solid where you'd brush a trunk, without thousands of
    //      AABBs — matching the biome_forest discipline. ----------------------
    /* WHERE THE TREES STAND. They were 64 throws of a dart at the disc. They
       are planted now: street trees in pits along Bridge Street, a ring round
       the square, a few in each block's gardens, a row along the promenade
       lawn and the verges round the district's edge. */
    function treeSites() {
      const out = [];
      const clearOf = function (x, z, m) {
        for (const p of placed) if (Math.abs(p.x - x) < p.w / 2 + m && Math.abs(p.z - z) < p.d / 2 + m) return false;
        return true;
      };
      const ok = function (lx, lz, street) {
        const x = cx + lx, z = cz + lz;
        if (!CBZ.annexInside(x, z, 3) || nearDoor(x, z, 2.7) || inPort(x, z)) return null;
        if (!street && (nearRoad(x, z, 2, 2) || !clearOf(x, z, 2.2))) return null;
        return [x, z];
      };
      const push = function (p) { if (p) out.push(p); };
      // Bridge Street: pits 1 m in from the kerb, clear of every junction box
      const cross = STREETS.filter(function (S) { return S.v; }).map(function (S) { return S.at; });
      for (let lx = -86; lx <= 84; lx += 12) {
        if (cross.some(function (c) { return Math.abs(lx - c) < HWR + 6; })) continue;
        for (const sg of [-1, 1]) push(ok(lx + (sg > 0 ? 6 : 0), sg * (HWR + 1.0), true));
      }
      // the square
      for (let t = 0; t < 1; t += 1 / 14) {
        const per = 2 * ((SQUARE.x1 - SQUARE.x0) + (SQUARE.z1 - SQUARE.z0)), s = t * per, w = SQUARE.x1 - SQUARE.x0, d = SQUARE.z1 - SQUARE.z0;
        const lx = s < w ? SQUARE.x0 + s : s < w + d ? SQUARE.x1 : s < 2 * w + d ? SQUARE.x1 - (s - w - d) : SQUARE.x0;
        const lz = s < w ? SQUARE.z0 : s < w + d ? SQUARE.z0 + (s - w) : s < 2 * w + d ? SQUARE.z1 : SQUARE.z1 - (s - 2 * w - d);
        push(ok(lx, lz, false));
      }
      // the gardens behind the street fronts
      for (const g of [[-72, -36], [-64, -26], [-70, 30], [-60, 40], [50, 34], [62, 46], [44, 50], [-20, -52], [12, -52], [40, -52], [-55, 58]]) push(ok(g[0], g[1], false));
      // the promenade lawn, one row behind the paving
      for (let lz = -96; lz <= 96; lz += 9) push(ok(-124, lz, false));
      // the verges round the land side
      for (let lx = -90; lx <= 100; lx += 11) { push(ok(lx, -95, false)); push(ok(lx + 5, 95, false)); }
      for (let lz = -70; lz <= 70; lz += 12) push(ok(106, lz, false));
      return out;
    }
    /* ONE LIST, KNOWN BEFORE A HOUSE STANDS. The far trees (world/far_stand.js) are planted when the world is made, the near
       ones when a phone comes to the district: both off this list. It is read against the plan's houses and doors, not the
       built ones, and each tree is its own ground's (hash01), whoever was built before it. */
    let treeList = null;
    function treePlan() {
      if (treeList) return treeList;
      const lots0 = lots.length, placed0 = placed.length, hsh = CBZ.hash01 || function () { return 0.5; };
      const stand = function (x, z, w, d, side) { placed.push({ x: x, z: z, w: w, d: d }); if (side != null) lots.push({ building: { door: doorOf(x, z, w, d, side) } }); };
      for (const t of PLAN_TOWERS) stand(cx + t.x, cz + t.z, t.w, t.d, t.side);
      for (const h of PLAN_HOUSES) { stand(cx + h.x, cz + h.z, h.w, h.d, h.side); if (h.apron) stand(cx + h.apron.x, cz + h.apron.z, h.apron.w, h.apron.d, null); }
      stand(cx + SHOWROOM_AT.x, cz + SHOWROOM_AT.z, SHOWROOM_W, SHOWROOM_D, SHOWROOM_AT.side);
      { const SZ = CBZ.FUEL_STATION_SIZE || { frontage: 24, depth: 26 }; stand(cx + GAS_AT.x, cz + GAS_AT.z, SZ.frontage, SZ.depth, null); }
      const trees = [];
      let sites = [];
      try { sites = treeSites(); } finally { lots.length = lots0; placed.length = placed0; }
      for (const site of sites) {
        const x = site[0], z = site[1], u = function (k) { return hsh(x, z, 0x7f0 + k); };
        const broad = u(0) < 0.5;                 // mix conifers + round broadleaf
        const h = (broad ? 4.0 : 5.0) + u(1) * 3.5;
        const bark = 0.32 + u(8) * 0.14;
        trees.push({
          x, z, h, broad,
          tr: 0.7 + u(2) * 0.5,                   // trunk radius scale
          rot: u(3) * 6.28,
          lean: (u(4) - 0.5) * 0.05,
          cR: broad ? h * (0.40 + u(5) * 0.16) : 0.85 + u(5) * 0.5,
          cH: broad ? h * (0.55 + u(6) * 0.2) : h * (0.95 + u(6) * 0.2),
          cY: broad ? h * (0.7 + u(7) * 0.1) : h * 0.5,
          bark: [bark, bark * 0.62, bark * 0.36],
          leaf: broad ? [0.24 + u(9) * 0.16, 0.46 + u(10) * 0.16, 0.18 + u(11) * 0.08] : [0.10 + u(9) * 0.08, 0.30 + u(10) * 0.14, 0.14 + u(11) * 0.07],
        });
      }
      // (the boards of the island's edge, props.js annexSpots, are read past no crown)
      { const A = { cx: cx, cz: cz, radius: R }; if (A.radius > 40) for (let i = trees.length - 1; i >= 0; i--) {
        const x = trees[i].x - A.cx, z = trees[i].z - A.cz, e = A.radius - 14;
        if (Math.abs(x - 24) < 9 && z > e - 34 || Math.abs(x + 24) < 9 && z < 34 - e || x < 34 - e && (Math.abs(z + 32) < 9 || Math.abs(z - 34) < 9)) trees.splice(i, 1);
      } }
      return (treeList = trees);
    }
    // the crown's box is 1.2 high and 0.6 round at scale 1 (the crown geometry below)
    function farTrees() {
      if (!CBZ.farStand || !CBZ.farStand.wanted()) return;
      CBZ.farStand.trees("annex", root, treePlan().map(function (t) {
        return { x: t.x, y: -0.2, z: t.z, h: t.cY + 0.3, top: t.cY + 0.2 + 1.2 * t.cH * (t.broad ? 0.9 : 1), r: 0.6 * t.cR, bole: 0.3 * t.tr, rgb: t.leaf, ry: t.rot };
      }));
    }
    function islandTrees() {
      const trees = treePlan(), N = trees.length;
      if (!N) return;

      // unit geometries (base at y=0 so per-instance Y-scale grows upward)
      // ONE TREE GRAMMAR (world/treeaudit.js §2) + roots baked into the bole.
      const GRAM = !!(CBZ.CONFIG && CBZ.CONFIG.TREES_ONE_GRAMMAR !== false && CBZ.treeCrownGeo);
      const trunkGeo = (CBZ.treeTrunkGeo
        ? CBZ.treeTrunkGeo({ rTop: 0.18, rBase: 0.36, h: 1, seg: 5, roots: 3, spread: 2.3, site: "island" })
        : (function () { const g = new THREE.CylinderGeometry(0.18, 0.36, 1, 5); g.translate(0, 0.5, 0); return g; })());
      // THE OLD COMMENT HERE WAS AN APOLOGY, AND IT IS WORTH KEEPING AS A
      // RECORD: "we render conifers' crowns by reusing the icosahedron
      // stretched tall+narrow (reads as a rounded evergreen) — keeps it at 2
      // draw calls." It did not read as an evergreen; it read as an egg. The
      // real constraint was never the geo, it was the SHARED InstancedMesh —
      // both species ride one crown IM, so they must share one geometry.
      // A two-whorl cone stack solves that honestly: stretched tall and
      // narrow it IS a fir, squashed wide it IS a broadleaf, because a cone
      // stack survives anisotropic scaling and a ball does not. Same 2 draw
      // calls, same unit envelope (y[0,1.2], radius 0.6) so every placement
      // number below and the whole treeaudit chain are untouched.
      const crownGeo = GRAM
        ? CBZ.treeCrownGeo({ tiers: 2, r: 0.6, h: 1.2, seg: 6, taper: 0.68, site: "island", leaf: !!(CBZ.vegetationKit && CBZ.vegetationKit.customCrown) })
        : (function () {
            const g = new THREE.IcosahedronGeometry(0.6, 0);
            g.translate(0, 0.6, 0);
            if (CBZ.treeGrammarLegacy) CBZ.treeGrammarLegacy("island");
            return g;
          })();

      const LEAF = !!(crownGeo.userData && crownGeo.userData.leafCards);
      const trunkMat = LEAF ? CBZ.vegetationKit.material("wood") : (function () { const m = new THREE.MeshLambertMaterial({ color: 0xffffff }); m._shared = true; return m; })();
      const lf = LEAF && CBZ.vegetationKit.leaves ? CBZ.vegetationKit.leaves(crownGeo) : { geometry: crownGeo, material: null };
      const crownMat = lf.material ? lf.material : LEAF ? CBZ.vegetationKit.material("foliage") : (function () { const m = new THREE.MeshLambertMaterial({ color: 0xffffff }); m._shared = true; return m; })();
      const trunkIM = new THREE.InstancedMesh(trunkGeo, trunkMat, N);
      const crownIM = new THREE.InstancedMesh(lf.geometry, crownMat, N);
      trunkIM.castShadow = crownIM.castShadow = true;
      if (LEAF) crownIM.customDepthMaterial = CBZ.vegetationKit.depthMaterial("foliage");
      trunkIM.receiveShadow = crownIM.receiveShadow = true;
      trunkIM.frustumCulled = false; crownIM.frustumCulled = false;   // r128 instanced cull bug

      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      const tCol = new Float32Array(N * 3), cCol = new Float32Array(N * 3);
      // TREES_V2 (config.js): island trunks sat exactly ON y=0 — V2 sinks
      // the base 0.2 under the island floor (top of trunk unchanged) and
      // registers every tree with world/treeaudit.js. Crown math already
      // obeyed the overlap law at every jitter extreme — verified, untouched.
      const TREES2 = !!(CBZ.CONFIG && CBZ.CONFIG.TREES_V2 !== false && CBZ.treeRegisterTree);
      if (TREES2 && CBZ.treeAuditResetSite) CBZ.treeAuditResetSite("island");
      const tbb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(trunkGeo) : null;
      const cbb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(crownGeo) : null;
      for (let i = 0; i < N; i++) {
        const t = trees[i];
        // trunk
        dummy.position.set(t.x, TREES2 ? -0.2 : 0, t.z);
        dummy.rotation.set(t.lean, t.rot, t.lean * 0.5);
        dummy.scale.set(t.tr, TREES2 ? t.h + 0.2 : t.h, t.tr);
        dummy.updateMatrix(); trunkIM.setMatrixAt(i, dummy.matrix);
        let parts = null;
        if (TREES2 && tbb) {
          parts = [];
          CBZ.treeAabbPush(parts, dummy.matrix, tbb.min.x, tbb.min.y, tbb.min.z, tbb.max.x, tbb.max.y, tbb.max.z);
        }
        // crown (broadleaf = round; conifer = stretched tall+narrow)
        dummy.position.set(t.x, t.cY, t.z);
        dummy.rotation.set(t.lean, t.rot, t.lean * 0.5);
        if (t.broad) dummy.scale.set(t.cR, t.cH * 0.9, t.cR);
        else dummy.scale.set(t.cR, t.cH, t.cR * 0.92);
        dummy.updateMatrix(); crownIM.setMatrixAt(i, dummy.matrix);
        if (parts && cbb) {
          CBZ.treeAabbPush(parts, dummy.matrix, cbb.min.x, cbb.min.y, cbb.min.z, cbb.max.x, cbb.max.y, cbb.max.z);
          CBZ.treeRegisterTree("island", 0, parts);
        }
        // colours
        col.setRGB(t.bark[0], t.bark[1], t.bark[2]);
        tCol[i * 3] = col.r; tCol[i * 3 + 1] = col.g; tCol[i * 3 + 2] = col.b;
        col.setRGB(t.leaf[0], t.leaf[1], t.leaf[2]);
        cCol[i * 3] = col.r; cCol[i * 3 + 1] = col.g; cCol[i * 3 + 2] = col.b;
      }
      trunkIM.instanceColor = new THREE.InstancedBufferAttribute(tCol, 3);
      crownIM.instanceColor = new THREE.InstancedBufferAttribute(cCol, 3);
      trunkIM.instanceMatrix.needsUpdate = true;
      crownIM.instanceMatrix.needsUpdate = true;
      root.add(trunkIM); root.add(crownIM);
      if (CBZ.farStand) CBZ.farStand.real("annex", trunkIM);
      // contact: the crown's footprint in shade on the turf (the island
      // surface is flat at y = 0)
      if (CBZ.treeFoot) {
        const feet = [];
        for (const t of trees) feet.push(t.x, 0, t.z, t.broad ? Math.max(1.6, t.cR * 1.05) : Math.max(1.3, t.cR * 1.7), 0);
        CBZ.treeFoot.add(root, feet, { name: "annex-island-trees" });
      }

      // EVERY TRUNK IS SOLID. This used to be "the tallest 14, the rest
      // walk-through" on a perf argument that stopped being true once the
      // collider grid went spatial: 64 more boxes on one island is nothing,
      // and 50 of 64 trees you could run through was the solidityAudit's
      // "annex:island-tree" bare row. The collider is MEASURED off the drawn
      // instance (systems/meshcollider.js, trunkOnly = the bole's real
      // cross-section at 0.8-2.0 m, not the root flare, not a guessed r),
      // so a scaled, leaning trunk is exactly as thick as it looks.
      // ref:null — an InstancedMesh is never batched anyway, and the record
      // keeps `_src` for removal.
      if (CBZ.solidFromMesh) {
        CBZ.solidFromMesh(trunkIM, { trunkOnly: true, noCam: true, ref: null, tag: "annex-tree" });
      } else {
        for (let i = 0; i < N; i++) {
          const t = trees[i];
          const r = t.tr * 0.32 + 0.22;
          CBZ.colliders.push({ minX: t.x - r, maxX: t.x + r, minZ: t.z - r, maxZ: t.z + r, y0: 0, y1: t.h, noCam: true, noBreach: true });
        }
      }
    }
    /* THE ISLAND'S STREET PARKING. The cars used to stand in the middle of a
       travel lane (a quarter of the 7 m road off its centreline is the lane's
       own centre), facing either way at random, anywhere along the whole
       street line, junction boxes and crosswalks included. A car is parked
       now the way one is on a narrow two-way street: against the kerb, facing
       the way its side of the street flows, in the middle stretch of a block,
       clear of both junctions' boxes and crosswalks. (The `expansion` stream
       is this file's own and this is its last reader.) */
    function buildAnnexCars() {
      // one or two cars at the kerb on each stretch of street between two
      // crossings, clear of the junction boxes, the doors and the forecourts
      for (const S of STREETS) {
        const L = S.span;
        if (!L) continue;
        const cuts = [L.a];
        for (const O of STREETS) if (O.v !== S.v && O.span && S.at >= O.span.a && S.at <= O.span.b && O.at > L.a && O.at < L.b) cuts.push(O.at);
        cuts.push(L.b); cuts.sort(function (p, q) { return p - q; });
        for (let k = 0; k + 1 < cuts.length; k++) {
          const lo = cuts[k] + HWR + 7, hi = cuts[k + 1] - HWR - 7;
          if (hi - lo < 6) continue;
          const n = hi - lo > 40 ? 2 : 1;
          for (let j = 0; j < n; j++) {
            const side = rng() < 0.5 ? -1 : 1, along = lo + (hi - lo) * ((j + 0.25 + rng() * 0.5) / n);
            const off = side * (HWR - 1.1);                  // the kerb-side tyres in the gutter
            const x = S.v ? cx + S.at + off : cx + along, z = S.v ? cz + along : cz + S.at + off;
            if (nearDoor(x, z, 3.2)) continue;
            if (DRIVES.some(function (q) { return q[0] === S.name && q[1] === side && along > q[2] - 5 && along < q[3] + 5; })) continue;
            if (Math.abs(x - (cx + GAS_AT.x)) < 15 && Math.abs(z - (cz + GAS_AT.z)) < 18) continue;
            if (Math.abs(x - (cx + SHOWROOM_AT.x)) < 11 && Math.abs(z - (cz + SHOWROOM_AT.z)) < 12) continue;
            const flow = CBZ.roadLaneSideAxis ? CBZ.roadLaneSideAxis(!!S.v, side) : side;
            carSpots.push({ x, z, vertical: S.v, rare: false,
              heading: S.v ? (flow > 0 ? 0 : Math.PI) : (flow > 0 ? Math.PI / 2 : -Math.PI / 2) });
          }
        }
      }
    }
    /* THE DISTRICT'S BUILDINGS, PART BY PART. One shell is one part (the five
       towers, the service station, the showroom, the twenty-eight houses),
       then the trees and the kerbside parking, which read where the shells
       and their doors are. A desktop runs the parts here, inside the world
       build, as it always did.

       A PHONE BUILT THEM ALL IN ONE FRAME OF PLAY. To keep the district out
       of its boot, a phone that started more than 350 m away registered an
       updater (order 38.4) that waited for the player or the camera to come
       within 310 m of the centre, at any height, and then ran the whole
       build at once: 818 ms in the frame a B-2 crossed the district at
       320 m, 958 ms in the first frames of a drive out of downtown (the
       phone profile, 2026-12-20). What it made (some 8,000 meshes, 1.6
       million vertices) arrived after the city's batch pass and was never
       merged: 6,960 draw calls in the next frame against 370, and a draw a
       mesh for the rest of the session. Until then the district was bare
       streets, 350 m from the downtown spawn and inside the view distance.

       On a phone the district is ONE STREAM JOB IN STEPS (core/
       citystream.js), as every other place a phone does not hold whole is,
       and a deferred one (sliceAt opts.defer): never built inside the world
       build. Where it can be seen from the spawn, the load's first stream
       tick builds it before the first frame; anywhere else it arrives a part
       a frame as the player nears, held out of the scene until it is whole,
       and not at all from a craft flying high or fast (the streamer's rules;
       its far copies stand meanwhile, annexPlan above). Either way it
       settles as one batched unit (439 draws) and parks as one. noFree:
       parked, not freed, as it was. tools/annex-stream-check.mjs. */
    const build3D = { parts: 0, ran: 0, runs: 0, streamed: false, ms: 0, maxMs: 0, maxPart: "" };   // annex.build, for the tools
    // where a run starts from: the plan's lists and the stream as the first
    // run found them. A run the streamer threw away half made (a job in steps
    // is freed if the mode changes while it arrives) starts over from here.
    let mark = null;
    function begin3D() {
      if (!mark) mark = { lots: lots.length, placed: placed.length, towers: towers.length, cars: carSpots.length, draws: rngDraws };
      else {
        lots.length = mark.lots; placed.length = mark.placed; towers.length = mark.towers; carSpots.length = mark.cars;
        armRng(); while (rngDraws < mark.draws) rng();
      }
      build3D.runs++; build3D.ran = 0;
    }
    const parts3D = [];
    const part = function (name, fn) {
      const first = !parts3D.length;
      // (maxMs: the longest piece in one go; a house is several)
      parts3D.push(function* () {
        if (first) begin3D();
        let it = null, over = false;
        while (!over) {
          const t0 = performance.now();
          if (!it) { it = fn(); if (!it || !it.next) over = true; }
          if (!over) over = it.next().done;
          const ms = performance.now() - t0;
          build3D.ms += ms;
          if (ms > build3D.maxMs) { build3D.maxMs = ms; build3D.maxPart = name; }
          if (!over) yield;
        }
        build3D.ran++;
      });
    };
    for (const t of PLAN_TOWERS) part(t.name, function () { return tower(cx + t.x, cz + t.z, t.w, t.d, t.s, t.c, t.name, t.side); });
    part("service station", function () { return gasStation(cx + GAS_AT.x, cz + GAS_AT.z, GAS_AT.rot); });
    part("showroom", function () { showroom(cx + SHOWROOM_AT.x, cz + SHOWROOM_AT.z, SHOWROOM_AT.side); });
    for (let i = 0; i < PLAN_HOUSES.length; i++) {
      const h = PLAN_HOUSES[i];
      part((h.venue || "house") + " " + i, function () { return h.venue && CBZ.cityVenues ? venue(h) : registerBuilding(cx + h.x, cz + h.z, h.w, h.d, h.s, houseColor(i), "Island Apartments", "tower", h.side); });
    }
    part("trees", islandTrees);
    part("parking", function () {
      buildAnnexCars();
      /* A district that arrives after the traffic was dealt fills its own
         kerbs, once the job that built it is done. (The fill ran inside the
         job: a car made there is the job's, and left the street with the
         district when it parked, driven away or not.) Not if the traffic was
         dealt meanwhile: that fill is this one. */
      if (!build3D.streamed) return;
      const n = carFills;
      Promise.resolve().then(function () {
        if (carFills !== n) return;
        try { spawnAnnexCars(); } catch (e) { console.error("[annex cars]", e); }
      });
    });
    build3D.parts = parts3D.length;
    const run3D = function* () { for (const f of parts3D) { try { yield* f(); } catch (e) { console.error("[annex]", e); } yield; } };
    const _sAnnex = CBZ.slice;
    if (CBZ.deviceClass === "phone" && _sAnnex && _sAnnex.stream && CBZ.sliceAt) {
      build3D.streamed = true;
      const aJob = CBZ.sliceAt({ minX: cx - R, maxX: cx + R, minZ: cz - R, maxZ: cz + R }, function () { for (const _ of run3D()); }, { name: "annex-3d", defer: true, gen: run3D });
      if (aJob) aJob.noFree = true;
      farTrees();
    } else {
      for (const _ of run3D());
    }

    // The two shore streets a causeway docks onto: centreline z, half width,
    // and the world x-span the asphalt actually covers (after any port
    // stretch). island_speedway.js and biome_snow.js land their decks on
    // these edges instead of guessing where the island's streets are.
    const edgeStreet = function (name) {
      const S = streetNamed(name), L = S && S.span;
      return L ? { z: cz + S.at, hw: HWR, x0: cx + L.a, x1: cx + L.b } : null;
    };
    /* WHERE PEOPLE MAY BE. The district's ground is its outline, not the
       120 m disc it once was: the promenade and the quay corners stood
       outside that disc, so city/world.js clampToCity pushed every person
       and car that walked there 19 m back inland (checked on the old build).
       `inside` and `nearest` answer for the outline; the disc's radius stays
       for the things that only want a bounding size (the map, the terrain). */
    const OUT_W = CBZ.annexOutline();
    function nearestInside(px, pz, r) {
      // the outline's nearest point, moved r in toward the centre
      let bx = px, bz = pz, bd = Infinity;
      for (let i = 0; i < OUT_W.length; i++) {
        const a = OUT_W[i], b = OUT_W[(i + 1) % OUT_W.length];
        const vx = b[0] - a[0], vz = b[1] - a[1], L2 = vx * vx + vz * vz;
        let t = L2 > 0 ? ((px - a[0]) * vx + (pz - a[1]) * vz) / L2 : 0;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        const qx = a[0] + vx * t, qz = a[1] + vz * t, d = (qx - px) * (qx - px) + (qz - pz) * (qz - pz);
        if (d < bd) { bd = d; bx = qx; bz = qz; }
      }
      const dx = cx - bx, dz = cz - bz, L = Math.hypot(dx, dz) || 1;
      return { x: bx + dx / L * (r || 0), z: bz + dz / L * (r || 0) };
    }
    /* WHERE PEOPLE WALK (city/streetlife.js reads annex.walks). The street
       crowd walked a ring round each house's own pad, so on the old lawn
       grid people circled single houses and nobody was on a street, the
       promenade or the bridge. Now: a loop round every block at the middle
       of its footway, a loop down the promenade and back along Quay Road's
       footway each side of the bridge, and a loop along the bridge's two
       footways. Corners line up across each street (streetlife links a
       corner to the one straight across), so a walker crosses from block to
       block, and from the bridge to the district. */
    const WALK_C = HWR + WALK / 2;                // footway centre from a street's centre
    const walks = [];
    const ringOf = function (x0, x1, z0, z1, kind, leisure) {
      if (x1 - x0 > 6 && z1 - z0 > 6) walks.push({ x0: cx + x0, x1: cx + x1, z0: cz + z0, z1: cz + z1, hw: 0.9, kind: kind, leisure: !!leisure });
    };
    // the blocks, each between its four streets
    const BLOCKS = [[-96, -42, -80, 0], [-96, -42, 0, 80], [-42, 92, -80, -40], [-42, 92, -40, 0], [-42, 30, 0, 80], [30, 92, 0, 80]];
    // (a side on Bridge Street walks the middle of its wide pavement)
    const zc = function (z) { return Math.abs(z) < 1e-6 ? HWR + WALK_HIGH / 2 : WALK_C; };
    for (const b of BLOCKS) ringOf(b[0] + WALK_C, b[1] - WALK_C, b[2] + zc(b[2]), b[3] - zc(b[3]), "commercial", false);
    // the waterfront: the promenade out, Quay Road's footway back
    const PROM = QUAY_U + 5;
    ringOf(PROM, -96 - WALK_C, -80 + WALK_C, -12, "residential", true);
    ringOf(PROM, -96 - WALK_C, 12, 80 - WALK_C, "residential", true);
    // the bridge's footways, from the downtown kerb to the district
    // (7.5 m out: on the deck's footways, inside the railing at 8.7; it meets
    // downtown's block walks at 9 m and Bridge Street's at 6 m within the
    // 2 m streetlife.js allows a crossing)
    walks.push({ x0: city.maxX + 3, x1: cx - 100, z0: cz - 7.5, z1: cz + 7.5, hw: 1.0, kind: "residential", leisure: true });
    const annex = {
      cx, cz, radius: R, lots, towers, roads: roadSegs, walks,
      build: build3D, farPlan: annexPlan,
      xLines: islandXLines, zLines: islandZLines,
      center: { x: cx, z: cz },
      streets: { ROADW: ROADW, north: edgeStreet("North Street"), south: edgeStreet("South Street"),
        plan: STREETS.map(function (S) { return { name: S.name, vertical: S.v, at: (S.v ? cx : cz) + S.at, a: (S.v ? cz : cx) + S.span.a, b: (S.v ? cz : cx) + S.span.b }; }) },
      inside: function (x, z, m) { return CBZ.annexInside(x, z, m || 0); },
      nearest: nearestInside,
    };
    city.annex = annex;
    /* THE QUAY'S WATER RUNS UNDER THE PROMENADE. The quay wall stood on the
       water field's own line, and the sea's land cut (~28 m texels) left a
       band of drawn sand between the wall and the water along most of it.
       The water is held 14 m back under the promenade instead (an inland
       water body, which wins over the district's own land), and
       city/quayside.js lays the promenade over it as a deck that is stood
       on (a deck band) with the wall face solid below it. */
    (city.waterBodies = city.waterBodies || []).push({ kind: "rect", name: "Commerce Annex quay basin",
      minX: cx + QUAY_U - 8, maxX: cx + QUAY_U + 14, minZ: cz - 104, maxZ: cz + 104 });

    // ---- THE ANNEX IS A PLACE, AND NOTHING IN THE WORLD KNEW IT -----------
    // The commerce island has existed since the game had two landmasses and it
    // has NEVER been in `city.regions`. Everything that asks "what places are
    // there" reads that list: roadrules.js's clearance law ("roads connect
    // places, they do not overlap them"), continent.js's inSolidRegion (a POI
    // is never carved into water) and its dressing skip, the full map's
    // labels, and worldLayoutAudit — which had to SYNTHESISE the annex by hand
    // precisely because it is missing. So a 240 m city island was invisible to
    // every no-build and clearance rule in the game, and anything routed past
    // it was routed straight THROUGH it. One registration ends that; the disc
    // is its real footprint, and the sand ring is the pad.
    if (CBZ.registerCityRegion && !(city.regions || []).some(function (r) { return r && r.biome === "annex"; })) {
      CBZ.registerCityRegion(city, {
        name: "Commerce Annex", subtitle: "East Island District", biome: "annex",
        kind: "circle", cx: cx, cz: cz, r: R, pad: 14,
      });
    }
    // BUILT GROUND IS FLAT (city/continent.js). continent.js carries a
    // hard-coded `city.annex` special case for exactly this, but it stops at
    // radius + 2 and so leaves the outer sand ring ungated. Declaring the real
    // extent through the shared registry covers the beach too, and it is the
    // path any future island should use instead of another special case.
    if (CBZ.terrainFlattenUnder) {
      CBZ.terrainFlattenUnder({ name: "Commerce Annex", cx: cx, cz: cz, r: R + 14, pad: 2 });
      // the corners of the district's own outline reach past that circle
      CBZ.terrainFlattenUnder({ name: "Commerce Annex quay", minX: cx + QUAY_U, maxX: cx + 120, minZ: cz - 110, maxZ: cz + 110 });
    }
    return annex;
  };
})();
