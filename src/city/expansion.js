/* ============================================================
   city/expansion.js - the life-game island district.

   This copies the disaster arena's world language into CITY mode:
   a circular island, beach, street grid, enterable low-rise town,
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
  let rng = null;
  function armRng() { rng = CBZ.seedStream ? CBZ.seedStream('expansion') : (function () { let s = 60601; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })(); }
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
    const R = 120, ROADW = 7, GRID = 40;
    const cx = city.maxX + 215, cz = city.center.z;
    const lots = [], placed = [], roadSegs = [];

    function plane(x, z, w, d, color, y, basic) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d),
        basic ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, y == null ? 0.03 : y, z);
      m.receiveShadow = !basic;
      root.add(m);
      return m;
    }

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

    function clashes(x, z, w, d, pad) {
      pad = pad == null ? 4 : pad;
      for (const p of placed) {
        if (Math.abs(p.x - x) < (p.w + w) / 2 + pad && Math.abs(p.z - z) < (p.d + d) / 2 + pad) return true;
      }
      return false;
    }

    function registerBuilding(x, z, w, d, storeys, color, name, kind) {
      const b = build(root, x, z, w, d, storeys, color, 0);
      const door = { x, z: z - d / 2 + 1.6, nx: 0, nz: 1 };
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
        const dressAnnexFloors = function () {
          for (let k = 0; k < storeys; k++) CBZ.cityFurnishApartment(b, k * fh, (((x | 0) + (z | 0)) >> 2) + k);
        };
        if (CBZ.deviceClass === "phone" && CBZ.cityQueueLazyInterior) {
          CBZ.cityQueueLazyInterior(b, x, z, dressAnnexFloors, { r: 45 });
        } else {
          dressAnnexFloors();
        }
      }
      return { b, lot };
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
    const C_DIRT = new THREE.Color(0x6f5d4a), C_SAND = new THREE.Color(0xc4b08a);
    const C_WETSAND = new THREE.Color(0x9c8a66);
    const skin = function (name, sandY) {
      return CBZ.groundSkin ? CBZ.groundSkin({ name: name, srgb: true, far: 420, sandY: sandY })
        : new THREE.MeshLambertMaterial({ vertexColors: true });
    };

    const bgeo = new THREE.RingGeometry(R, R + 14, 128, 4);
    bgeo.rotateX(-Math.PI / 2);
    const bpos = bgeo.attributes.position, bcol = new Float32Array(bpos.count * 3);
    const bc = new THREE.Color();
    for (let i = 0; i < bpos.count; i++) {
      const lx = bpos.getX(i), lz = bpos.getZ(i);
      const wx = lx + cx, wz = lz + cz;
      const t = Math.min(1, Math.max(0, (Math.hypot(lx, lz) - R) / 14));
      bc.copy(C_SAND).lerp(C_WETSAND, sm01(t * 1.18));
      // drift + wrack line so the annulus is not one flat swatch
      const dr = gnoise(wx, wz, 34, 0x51a1) - 0.5;
      bc.offsetHSL(0, 0, dr * 0.055);
      bc.lerp(C_DIRT, Math.max(0, gnoise(wx, wz, 11, 0x51a2) - 0.72) * 0.5);
      bcol[i * 3] = bc.r; bcol[i * 3 + 1] = bc.g; bcol[i * 3 + 2] = bc.b;
    }
    bgeo.setAttribute("color", new THREE.BufferAttribute(bcol, 3));
    if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(bgeo, ["normal", "color"]);
    // the beach sits at y 0: under the skin's default sand band, so it reads sand
    const beach = new THREE.Mesh(bgeo, skin("annex-beach-ground", [0.6, 2.2]));
    beach.position.set(cx, 0, cz);
    beach.receiveShadow = true;
    beach.userData.terrain = true; beach.userData.worldSurface = true; beach.name = "annex-beach-surface";
    root.add(beach);

    const igeo = new THREE.RingGeometry(0.02, R, 128, 26);
    igeo.rotateX(-Math.PI / 2);
    const ipos = igeo.attributes.position, icol = new Float32Array(ipos.count * 3);
    const ic = new THREE.Color();
    for (let i = 0; i < ipos.count; i++) {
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
      // the last few metres blend into the beach: a shoreline, not a circle
      const rim = Math.min(1, Math.max(0, (Math.hypot(lx, lz) - (R - 9)) / 9));
      if (rim > 0) ic.lerp(C_SAND, sm01(rim) * 0.9);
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

    const bridgeStart = city.xLines[city.xLines.length - 1] - 2;
    const bridgeEnd = cx - R + 12;
    const bridgeLen = bridgeEnd - bridgeStart;
    const bridgeX = (bridgeStart + bridgeEnd) / 2;
    // ---- INTENTIONAL CABLE-STAYED BRIDGE (replaces the old blank gray slab
    //      walls). One coherent style: a structural concrete deck with curbs,
    //      see-through steel railings (posts + twin top rails), two tapered
    //      pylons straddling the deck near the 1/3 / 2/3 spans, and fan cables
    //      sweeping from each pylon top to the deck. The visible railing is
    //      open so you see the water through it; behind it a single thin,
    //      continuous SOLID curb collider per side runs the whole span as the
    //      fall-guard (no gap a car can slip through). All boxes are periodic,
    //      not per-meter, so the draw-call cost stays in the low tens. ----
    const SIDE = 8.7;                 // deck-edge / barrier centre on Z
    // colour buckets reused across all elements (LINEAR Lambert reflectance —
    // sRGB hex 0xb9c0c8 / 0xd9dde2 blew out to blinding white under ACES)
    const C_DECK = 0x454950, C_CURB = 0x353940, C_RAIL = 0x484e56, C_PYLON = 0x565c64, C_CABLE = 0x666c74;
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
    const deckX0 = Math.max(bridgeStart, city.xLines[city.xLines.length - 1] + ((CBZ.CITY && CBZ.CITY.road) || 18) / 2);
    function deckPlane(d, hex, fallbackColor, y, step, kind) {
      const x0 = deckX0, x1 = bridgeEnd, z0 = cz - d / 2, z1 = cz + d / 2;
      const g = new THREE.BufferGeometry();
      const uvScale = kind === "foot" ? 6 : 4;
      let mtl = null;
      if (kind === "road" && _kit && _kit.sharedAsphalt) {
        // Split along centreline (z0..cz, cz..z1) so asphaltLane.y (distance to curb)
        // interpolates 0 -> hw -> 0 instead of 0 everywhere across a single quad!
        const hw = d / 2;
        const pos = new Float32Array([
          x0, y, z0, x0, y, cz, x1, y, cz,  x0, y, z0, x1, y, cz, x1, y, z0,
          x0, y, cz, x0, y, z1, x1, y, z1,  x0, y, cz, x1, y, z1, x1, y, cz,
        ]);
        const nrm = new Float32Array(36);
        for (let i = 1; i < 36; i += 3) nrm[i] = 1;
        const uv = new Float32Array([
          x0 / uvScale, z0 / uvScale, x0 / uvScale, cz / uvScale, x1 / uvScale, cz / uvScale,
          x0 / uvScale, z0 / uvScale, x1 / uvScale, cz / uvScale, x1 / uvScale, z0 / uvScale,
          x0 / uvScale, cz / uvScale, x0 / uvScale, z1 / uvScale, x1 / uvScale, z1 / uvScale,
          x0 / uvScale, cz / uvScale, x1 / uvScale, z1 / uvScale, x1 / uvScale, cz / uvScale,
        ]);
        const lane = new Float32Array([
          -hw, 0, 1,  0, hw, 1,  0, hw, 1,  -hw, 0, 1,  0, hw, 1, -hw, 0, 1,
            0, hw, 1, hw, 0, 1, hw, 0, 1,    0, hw, 1, hw, 0, 1,   0, hw, 1,
        ]);
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
        g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        g.setAttribute("asphaltLane", new THREE.BufferAttribute(lane, 3));
        mtl = _kit.sharedAsphalt(3.5, 1);
      } else {
        const pos = new Float32Array([
          x0, y, z0, x0, y, z1, x1, y, z1,
          x0, y, z0, x1, y, z1, x1, y, z0,
        ]);
        const nrm = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
        const uv = new Float32Array([
          x0 / uvScale, z0 / uvScale, x0 / uvScale, z1 / uvScale, x1 / uvScale, z1 / uvScale,
          x0 / uvScale, z0 / uvScale, x1 / uvScale, z1 / uvScale, x1 / uvScale, z0 / uvScale,
        ]);
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
        g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        if (kind === "foot" && _kitLook && _kitLook.footMat) {
          g.setAttribute("color", new THREE.BufferAttribute(new Float32Array([
            1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
          ]), 3));
          mtl = _kitLook.footMat;
        } else {
          const tex = bakeTarmac(hex);
          if (tex) mtl = new THREE.MeshLambertMaterial({ map: tex });
          else mtl = new THREE.MeshLambertMaterial({ color: fallbackColor });
          if (step) { mtl.polygonOffset = true; mtl.polygonOffsetFactor = -step; mtl.polygonOffsetUnits = -2 * step; }
          if (CBZ.terrainFogScale) CBZ.terrainFogScale(mtl, 0.10);
        }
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
        const x0 = x - 1.4, x1 = x + 1.4;
        dashPos.push(
          x0, dashY, cz - hw, x0, dashY, cz + hw, x1, dashY, cz + hw,
          x0, dashY, cz - hw, x1, dashY, cz + hw, x1, dashY, cz - hw);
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

    // continuous SOLID fall-guard curb, one per side (low + thin, part of the
    // railing base). Start at deckX0 (the eastern edge of Downtown's ring road),
    // NOT bridgeStart, so barriers, railings, and the west portal never jut 11 m
    // across the mainland street carriageway.
    const railX0 = deckX0, railLen = Math.max(10, bridgeEnd - railX0), railX = (railX0 + bridgeEnd) / 2;
    box(railX, 0.45, cz - SIDE, railLen, 0.9, 0.3, C_CURB, { solid: true, noCam: true });
    box(railX, 0.45, cz + SIDE, railLen, 0.9, 0.3, C_CURB, { solid: true, noCam: true });

    // see-through railings: vertical posts every ~5m + twin horizontal top rails.
    for (const sz of [cz - SIDE, cz + SIDE]) {
      for (let x = railX0 + 2.5; x <= bridgeEnd - 2.5; x += 5) {
        box(x, 1.0, sz, 0.16, 1.4, 0.16, C_RAIL, { cast: false });        // post (non-solid; curb holds the line)
      }
      box(railX, 1.55, sz, railLen, 0.1, 0.1, C_RAIL, { cast: false });   // upper rail
      box(railX, 1.1, sz, railLen, 0.08, 0.08, C_RAIL, { cast: false });  // mid rail
    }

    // two cable-stayed pylons + fan cables. Pylons straddle the deck (a leg on
    // each side joined by a cross-beam over the road); cables sweep from the
    // tower top down to deck anchor points fore and aft.
    const PYH = 19;                                   // pylon height above deck
    for (const px of [railX0 + railLen * 0.30, railX0 + railLen * 0.70]) {
      for (const sz of [cz - SIDE, cz + SIDE]) {
        box(px, PYH / 2, sz, 1.1, PYH, 1.1, C_PYLON, { solid: true, noCam: true }); // tapered leg (also a soft pier collider)
      }
      box(px, PYH + 0.4, cz, 1.0, 1.0, SIDE * 2 + 1.2, C_PYLON, { cast: false });    // cross-beam over the road
      // fan cables: from each tower-top corner to staggered deck anchors fore & aft
      for (const sz of [cz - SIDE, cz + SIDE]) {
        for (const dir of [-1, 1]) {
          for (let k = 1; k <= 3; k++) {
            const ax = px + dir * (4 + k * 5);          // deck anchor along the span
            const dx = ax - px, dy = PYH, midx = (px + ax) / 2;
            const len = Math.hypot(dx, dy);
            const cab = box(midx, PYH / 2 + 0.6, sz, 0.07, len, 0.07, C_CABLE, { cast: false });
            cab.rotation.z = Math.atan2(dx, dy);        // tilt the cable from vertical toward the anchor
          }
        }
      }
    }

    // span end portals — slim gateway frames where the bridge meets land, so
    // the entrance reads as a deliberate threshold rather than an open seam.
    for (const ex of [railX0 + 1.5, bridgeEnd - 1.5]) {
      box(ex, 2.6, cz - SIDE, 0.6, 5.2, 0.6, C_PYLON, { cast: false });
      box(ex, 2.6, cz + SIDE, 0.6, 5.2, 0.6, C_PYLON, { cast: false });
      box(ex, 5.0, cz, 0.6, 0.6, SIDE * 2 + 0.6, C_PYLON, { cast: false });
    }

    // the deck barriers run the full span; AABB matches the curb edges (cz±SIDE)
    city.bridge = { minX: railX0 - 1, maxX: bridgeEnd + 5, minZ: cz - (SIDE + 0.5), maxZ: cz + (SIDE + 0.5) };
    city.roads.push({ x: bridgeX, z: cz, vertical: false, len: bridgeLen, district: "bridge", w: ROADW, lanesPerDir: 1, laneW: 3.0 });

    // ---- landmark towers: every former mountain position becomes skyline ----
    const towers = [];
    function tower(x, z, w, d, storeys, color, name) {
      // (A name board used to hover 2 m over each roof — "TWIN TOWER WEST" in
      // the sky — with a glowing red brick standing on the parapet beside it.
      // A tower is read by its facade grammar's crown, not by a caption.)
      const rec = registerBuilding(x, z, w, d, storeys, color, name, "tower");
      towers.push(rec.lot);
      return rec;
    }

    // EVERY LANDMARK STANDS IN A BLOCK, NEVER ON A STREET. They used to be
    // placed at the old disaster-hill positions — the twin towers straddled
    // the centre crossroads, the SE and NE towers each sat ON a junction and
    // the showroom on the NE corner — and the street scan then cut every line
    // they touched, so the island's streets ran into tower walls and stopped.
    // cell(i) is the centre of the i-th block between two grid lines; cell(-3)
    // and cell(2) are the rim band outside the ring avenues. The twin towers
    // flank the centre avenue; the other landmarks face the ring avenue from
    // the rim band, which leaves every inner block to the apartments.
    const cell = function (i) { return (i + 0.5) * GRID; };
    function buildAnnexTowers() {
      tower(cx + cell(-1), cz + cell(-1), 19, 20, 38, 0x667991, "TWIN TOWER WEST");
      tower(cx + cell(0), cz + cell(-1), 19, 20, 32, 0x71849d, "TWIN TOWER EAST");
      tower(cx + cell(-3), cz + cell(-1), 14, 15, 8, 0x596b82, "NORTHWEST TOWER");
      tower(cx + cell(2), cz + cell(0), 15, 15, 9, 0x8f8578, "SOUTHEAST TOWER");
      tower(cx + cell(0), cz + cell(-3), 14, 14, 7, 0x5e7d86, "NORTHEAST TOWER");
    }

    // ---- service station: world/fuel_station.js, the SAME builder the
    //      disaster island uses (canopy, dispensers, lit store you can walk
    //      into, price pylon). It used to straddle the (cx-80, cz+80) junction
    //      and cut both streets; it now holds a proper mid-block frontage on
    //      the cz+80 cross-street, facing it, with aprons out to the shoulder.
    function gasStation(x, z, rotY) {
      const SZ = CBZ.FUEL_STATION_SIZE || { frontage: 24, depth: 26 };
      const odd = Math.abs(Math.round(Math.sin(rotY))) === 1;
      const w = odd ? SZ.depth : SZ.frontage, d = odd ? SZ.frontage : SZ.depth;
      addPlaced(x, z, w, d);
      const st = CBZ.buildFuelStation
        ? CBZ.buildFuelStation({ parent: root, x, z, y: 0, rotY, deck: 0.06, walkRise: 0, apron: 1.2, brand: "Island Gas", realGoods: !!CBZ.storeGoodsStation })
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
    function spawnAnnexCars() {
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
    function showroom(x, z) {
      const W = 18, D = 13;
      addPlaced(x, z, W, D);
      const b = build(root, x, z, W, D, 1, 0x8c9096, 0,
        { showroom: true, retail: true, fh: 5.0, glassKind: "clear", dress: { style: "showroom", accent: 0x12a24c } });
      lots.push({ cx: x, cz: z, w: W, d: D, kind: "carlot", district: "island",
        building: { name: "Island Auto Showroom", group: b && b.group, door: { x: x, z: z - D / 2 - 1.6, nx: 0, nz: -1 } } });
      // the name on the brand wall (the city's one shop-front maker), and a
      // paved forecourt from the glass out to the street
      if (b && CBZ.cityShopFront) CBZ.cityShopFront(b, 0, W, D, 0x12a24c, "Island Auto", "carlot");
      plane(x, z - D / 2 - 5, W + 4, 10, 0xb9bdc0, 0.05);
      // the sales desk by the glass, the feature-car plinths
      box(x - 6.4, 0.5, z - 3.2, 2.0, 1.0, 0.9, 0x44505c, { solid: true });
      box(x - 6.4, 1.06, z - 3.2, 2.1, 0.08, 1.0, 0xe6e8ee, { cast: false });
      const showSpots = [
        { dx: -4.2, dz: 1.8, vert: true,  c: 0xe24b4b },
        { dx:  4.2, dz: 1.8, vert: true,  c: 0x3c6fd6 },
        { dx:  0.0, dz: 3.6, vert: false, c: 0xf2c43d },
        { dx:  4.2, dz: -3.0, vert: true, c: 0xa8afb2 },
      ];
      for (const s of showSpots) {
        box(x + s.dx, 0.08, z + s.dz, s.vert ? 2.6 : 5.0, 0.16, s.vert ? 5.0 : 2.6, 0xc8ccd4, { cast: false });
        parkedCar(x + s.dx, z + s.dz, s.vert, s.c, true);
      }
    }

    function buildAnnexLowRise() {
      gasStation(cx - 60, cz + 80 - ROADW / 2 - 1.2 - 13, Math.PI);   // front edge on the shoulder
      showroom(cx + cell(2), cz + cell(-1));

      // ---- enterable low-rise town around the former terrain peaks ----
      const PALETTE = [0xb9a58a, 0x9c5a44, 0xd8cfbf, 0x8e8a83, 0xa8704f, 0xc9b79a, 0x6f6a63, 0xbfa48a];
      const slots = [];
      for (let gi = -3; gi <= 2; gi++) for (let gj = -3; gj <= 2; gj++) {
        const sx = cx + (gi + 0.5) * GRID, sz = cz + (gj + 0.5) * GRID;
        const dc = Math.hypot(sx - cx, sz - cz);
        if (dc < 40 || dc > R - 28) continue;              // keep the ring read
        slots.push({ x: sx, z: sz });
      }
      for (let i = slots.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; const t = slots[i]; slots[i] = slots[j]; slots[j] = t; }
      let made = 0;
      for (const sl of slots) {
        if (made >= 15) break;
        const w = 8 + rng() * 4.5, d = 8 + rng() * 4.5;
        // jitter inside the cell, clear of the road margins by construction
        const play = Math.max(0, (GRID - ROADW) / 2 - Math.max(w, d) / 2 - 1.4);
        const x = sl.x + (rng() - 0.5) * 2 * play;
        const z = sl.z + (rng() - 0.5) * 2 * play;
        if (clashes(x, z, w, d, 4)) continue;              // hand-placed anchors only
        const storeys = 1 + ((rng() * 3) | 0);
        const rec = registerBuilding(x, z, w, d, storeys, PALETTE[(rng() * PALETTE.length) | 0], "Island Apartments", "tower");
        rng();   // the old floating "ISLAND BLOCK" board's roll (RNG order preserved)
        made++;
      }
    }
    function nearRoad(x, z, w, d) {
      for (let k = -2; k <= 2; k++) {
        if (Math.abs(x - (cx + k * GRID)) < w / 2 + ROADW / 2 + 1.2) return true;
        if (Math.abs(z - (cz + k * GRID)) < d / 2 + ROADW / 2 + 1.2) return true;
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
    function surfQuad(P, N, U, x0, x1, z0, z1, y, C, L, vertical, centerCoord, halfW) {
      const u0 = x0 / SURF_UV, u1 = x1 / SURF_UV, v0 = -z1 / SURF_UV, v1 = -z0 / SURF_UV;
      P.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0);
      for (let i = 0; i < 6; i++) N.push(0, 1, 0);
      U.push(u0, v1, u0, v0, u1, v0, u0, v1, u1, v0, u1, v1);
      if (C) { for (let i = 0; i < 6; i++) C.push(1, 1, 1); }
      if (L) {
        const pts = [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]];
        for (let i = 0; i < 6; i++) {
          const u = vertical ? (pts[i][0] - centerCoord) : (pts[i][1] - centerCoord);
          const e = Math.max(0, halfW - Math.abs(u));
          L.push(u, e, 1);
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
    function blocked(x, z) {
      for (const p of placed) {
        if (Math.abs(p.x - x) < p.w / 2 + ROADW / 2 + 0.8 && Math.abs(p.z - z) < p.d / 2 + ROADW / 2 + 0.8) return true;
      }
      return false;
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
    const HWR = ROADW / 2, KERB = 1.2;       // shoulder clears the closest possible building by 0.2 m
    const REACH = R - 5;                     // a street's centreline stays inside the turf
    const reach = function (off) { return Math.sqrt(Math.max(0, REACH * REACH - off * off)); };
    const KS = [-2, -1, 0, 1, 2];
    // line spans in metres along the line from the island centre: [a, b] plus
    // whether each end is a trimmed junction end (true) or a port (false)
    function planLine(k) {
      const off = k * GRID, R0 = reach(off);
      let lo = Infinity, hi = -Infinity;
      for (const m of KS) {
        const t = m * GRID;
        if (Math.abs(t) > R0 || Math.abs(off) > reach(t)) continue;    // that line never reaches us
        if (t < lo) lo = t; if (t > hi) hi = t;
      }
      if (!isFinite(lo)) return null;
      return { a: lo - HWR, b: hi + HWR, aJ: true, bJ: true };
    }
    const lines = { ave: {}, cross: {} };
    for (const k of KS) { lines.ave[k] = planLine(k); lines.cross[k] = planLine(k); }
    // PORT: the bridge from downtown lands on the centre street's west end
    const bridgeT = bridgeEnd - cx - 4;      // 4 m onto the bridge deck
    if (lines.cross[0] && bridgeT < lines.cross[0].a) { lines.cross[0].a = bridgeT; lines.cross[0].aJ = false; }
    // PORTS from other builders' causeways (parse-time lanes, see header).
    // A lane landing on the north/south shore stretches that edge street
    // sideways until the lane's whole deck width sits on it.
    for (const pt of (CBZ.annexPorts || [])) {
      if (!pt || !isFinite(pt.x) || !(pt.half > 0)) continue;
      const k = pt.side === "north" ? -2 : (pt.side === "south" ? 2 : null);
      const L = k == null ? null : lines.cross[k];
      if (!L) continue;
      const t0 = pt.x - pt.half - cx, t1 = pt.x + pt.half - cx;
      // lane misses the island + beach (+ biome_snow's 8 m landing margin)
      if (Math.max(0, Math.abs(pt.x - cx) - pt.half) >= R + 14 + 8) continue;
      if (t1 > L.b) { L.b = t1; L.bJ = false; }
      if (t0 < L.a) { L.a = t0; L.aJ = false; }
    }

    function layStreet(k, vertical) {
      const L = (vertical ? lines.ave : lines.cross)[k];
      if (!L) return;
      const fixed = (vertical ? cx : cz) + k * GRID;
      const base = vertical ? cz : cx;
      const len = L.b - L.a, mid = (L.a + L.b) / 2;
      const x = vertical ? fixed : base + mid, z = vertical ? base + mid : fixed;
      // THE TWO AXES SIT 2 mm APART, so a crossing is never two coplanar planes.
      const rY = vertical ? 0.050 : 0.052, kY = vertical ? 0.042 : 0.044;
      // the shoulders wrap a junction end (closes the outer corner), never a port
      const s0 = base + L.a - (L.aJ ? KERB : 0), s1 = base + L.b + (L.bJ ? KERB : 0);
      const r0 = base + L.a, r1 = base + L.b;
      // centre dashes, every 6 m, never through a junction box
      const crossT = [];
      for (const m of KS) {
        const O = (vertical ? lines.cross : lines.ave)[m];
        if (O && k * GRID >= O.a && k * GRID <= O.b) crossT.push(m * GRID);
      }
      if (vertical) {
        surfQuad(kbP, kbN, kbU, fixed - HWR - KERB, fixed - HWR, s0, s1, kY, kbC);
        surfQuad(kbP, kbN, kbU, fixed + HWR, fixed + HWR + KERB, s0, s1, kY, kbC);
        // Split road along centreline so asphaltLane.y (kerb distance) interpolates 0 -> HWR -> 0
        surfQuad(rdP, rdN, rdU, fixed - HWR, fixed, r0, r1, rY, null, rdL, true, fixed, HWR);
        surfQuad(rdP, rdN, rdU, fixed, fixed + HWR, r0, r1, rY, null, rdL, true, fixed, HWR);
      } else {
        surfQuad(kbP, kbN, kbU, s0, s1, fixed - HWR - KERB, fixed - HWR, kY, kbC);
        surfQuad(kbP, kbN, kbU, s0, s1, fixed + HWR, fixed + HWR + KERB, kY, kbC);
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
        if (vertical) {
          kerbStrip(fixed - HWR - KW, fixed - HWR, base + a, base + b, KY0, KY1, true, 1);
          kerbStrip(fixed + HWR, fixed + HWR + KW, base + a, base + b, KY0, KY1, true, -1);
        } else {
          kerbStrip(base + a, base + b, fixed - HWR - KW, fixed - HWR, KY0, KY1, false, 1);
          kerbStrip(base + a, base + b, fixed + HWR, fixed + HWR + KW, KY0, KY1, false, -1);
        }
      }
      const dashes = Math.max(1, Math.floor(len / 6));
      const dashY = 0.065;   // paint-thin over the 0.05 road; polygonOffset does the rest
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
      const seg = { x, z, len, vertical, district: "island", w: ROADW, lanesPerDir: 1, laneW: 3.0 };
      roadSegs.push(seg); city.roads.push(seg);
    }
    const islandXLines = [], islandZLines = [];
    for (const k of KS) {
      islandXLines.push(cx + k * GRID); islandZLines.push(cz + k * GRID);
      layStreet(k, true);
      layStreet(k, false);
    }

    // THE FOUR ISLAND SURFACE MESHES. Asphalt + concrete footway + granite kerb + paint.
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
    for (const kx of KS) for (const kz of KS) {
      const V = lines.ave[kx], H = lines.cross[kz];
      if (!V || !H) continue;
      const tz = kz * GRID, tx = kx * GRID;
      if (tz < V.a || tz > V.b || tx < H.a || tx > H.b) continue;
      const legs = (V.a < tz - HWR - 1 ? 1 : 0) + (V.b > tz + HWR + 1 ? 1 : 0) +
                   (H.a < tx - HWR - 1 ? 1 : 0) + (H.b > tx + HWR + 1 ? 1 : 0);
      if (legs < 3) continue;
      city.intersections.push({ x: cx + tx, z: cz + tz, i: -1, j: -1, phase: 0, t: rng() * 6, ns: true, light: null, district: "island" });
    }
    // a causeway deck crosses the beach between its shore street and the
    // water: nothing (trees) may stand in that corridor
    function inPort(x, z) {
      for (const pt of (CBZ.annexPorts || [])) {
        if (!pt || !isFinite(pt.x) || Math.abs(x - pt.x) > pt.half + 2) continue;
        if (pt.side === "north" && z < cz - 2 * GRID + HWR) return true;
        if (pt.side === "south" && z > cz + 2 * GRID - HWR) return true;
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
    function islandTrees() {
      const trees = [];
      for (let i = 0; i < 64; i++) {
        const a = rng() * Math.PI * 2, dist = 20 + rng() * (R - 24);
        const x = cx + Math.cos(a) * dist, z = cz + Math.sin(a) * dist;
        if (blocked(x, z) || nearRoad(x, z, 1, 1) || nearDoor(x, z, 2.7) || inPort(x, z)) continue;
        const broad = rng() < 0.5;                 // mix conifers + round broadleaf
        const h = (broad ? 4.0 : 5.0) + rng() * 3.5;
        trees.push({
          x, z, h, broad,
          tr: 0.7 + rng() * 0.5,                   // trunk radius scale
          rot: rng() * 6.28,
          lean: (rng() - 0.5) * 0.05,
          cR: broad ? h * (0.40 + rng() * 0.16) : 0.85 + rng() * 0.5,
          cH: broad ? h * (0.55 + rng() * 0.2) : h * (0.95 + rng() * 0.2),
          cY: broad ? h * (0.7 + rng() * 0.1) : h * 0.5,
        });
      }
      const N = trees.length;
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
      const crownMat = LEAF ? CBZ.vegetationKit.material("foliage") : (function () { const m = new THREE.MeshLambertMaterial({ color: 0xffffff }); m._shared = true; return m; })();
      const trunkIM = new THREE.InstancedMesh(trunkGeo, trunkMat, N);
      const crownIM = new THREE.InstancedMesh(crownGeo, crownMat, N);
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
        const s = 0.32 + rng() * 0.14; col.setRGB(s, s * 0.62, s * 0.36);    // bark
        tCol[i * 3] = col.r; tCol[i * 3 + 1] = col.g; tCol[i * 3 + 2] = col.b;
        if (t.broad) col.setRGB(0.24 + rng() * 0.16, 0.46 + rng() * 0.16, 0.18 + rng() * 0.08);
        else col.setRGB(0.10 + rng() * 0.08, 0.30 + rng() * 0.14, 0.14 + rng() * 0.07);
        cCol[i * 3] = col.r; cCol[i * 3 + 1] = col.g; cCol[i * 3 + 2] = col.b;
      }
      trunkIM.instanceColor = new THREE.InstancedBufferAttribute(tCol, 3);
      crownIM.instanceColor = new THREE.InstancedBufferAttribute(cCol, 3);
      trunkIM.instanceMatrix.needsUpdate = true;
      crownIM.instanceMatrix.needsUpdate = true;
      root.add(trunkIM); root.add(crownIM);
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
      for (let i = 0; i < roadSegs.length; i += 2) {
        const r = roadSegs[i], side = rng() < 0.5 ? -1 : 1, u = rng();
        const c0 = r.vertical ? cz : cx, a = (r.vertical ? r.z : r.x) - r.len / 2, b = a + r.len;
        const blocks = [];
        for (let k = -3; k < 3; k++) {
          const lo = Math.max(c0 + k * GRID + HWR + 7, a + 3), hi = Math.min(c0 + (k + 1) * GRID - HWR - 7, b - 3);
          if (hi - lo >= 5) blocks.push([lo, hi]);
        }
        if (!blocks.length) continue;
        const q = u * blocks.length, B = blocks[q | 0], along = B[0] + (B[1] - B[0]) * (q - (q | 0));
        const off = side * (HWR - 1.1);                      // the kerb-side tyres in the gutter
        const x = r.vertical ? r.x + off : along, z = r.vertical ? along : r.z + off;
        if (blocked(x, z)) continue;
        const flow = CBZ.roadLaneSideAxis ? CBZ.roadLaneSideAxis(!!r.vertical, side) : side;
        carSpots.push({ x, z, vertical: r.vertical, rare: false,
          heading: r.vertical ? (flow > 0 ? 0 : Math.PI) : (flow > 0 ? Math.PI / 2 : -Math.PI / 2) });
      }
    }
    let _annex3DBuilt = false;
    function buildAnnex3D(isLate) {
      if (_annex3DBuilt) return;
      _annex3DBuilt = true;
      buildAnnexTowers();
      buildAnnexLowRise();
      islandTrees();
      buildAnnexCars();
      if (isLate) {
        if (CBZ.cityFlushPools) try { CBZ.cityFlushPools(); } catch (e) {}
        try { spawnAnnexCars(); } catch (e) {}
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
    }
    const _phoneAnnex = CBZ.deviceClass === "phone";
    const _sAnnex = CBZ.slice;
    const _spX = (_sAnnex && _sAnnex.stream && _sAnnex.x != null) ? _sAnnex.x : ((city.center && city.center.x) || 0);
    const _spZ = (_sAnnex && _sAnnex.stream && _sAnnex.z != null) ? _sAnnex.z : ((city.center && city.center.z) || 0);
    const _annexRect = { minX: cx - R, maxX: cx + R, minZ: cz - R, maxZ: cz + R };
    if (_phoneAnnex && _sAnnex && _sAnnex.stream && CBZ.sliceAt && CBZ.sliceKeepsRect &&
        !CBZ.sliceKeepsRect(_annexRect.minX, _annexRect.maxX, _annexRect.minZ, _annexRect.maxZ)) {
      const aJob = CBZ.sliceAt(_annexRect, function () { buildAnnex3D(true); }, { name: "annex-3d" });
      if (aJob) aJob.noFree = true;
    } else if (_phoneAnnex && Math.hypot(_spX - cx, _spZ - cz) > 350 && CBZ.onUpdate) {
      let _annexWatchDone = false;
      const _watchRoot = root;
      CBZ.onUpdate(38.4, function () {
        if (_annexWatchDone) return;
        const gm = CBZ.game;
        if (gm && gm.mode !== "city") return;
        const curRoot = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
        if (curRoot && curRoot !== _watchRoot) { _annexWatchDone = true; return; }
        const P = CBZ.player, cam = CBZ.camera;
        const px = P && P.pos ? P.pos.x : 1e9, pz = P && P.pos ? P.pos.z : 1e9;
        const ex = cam && cam.position ? cam.position.x : px, ez = cam && cam.position ? cam.position.z : pz;
        if (Math.hypot(px - cx, pz - cz) < 310 || Math.hypot(ex - cx, ez - cz) < 310) {
          _annexWatchDone = true;
          buildAnnex3D(true);
        }
      });
    } else {
      buildAnnex3D(false);
    }

    // The two shore streets a causeway docks onto: centreline z, half width,
    // and the world x-span the asphalt actually covers (after any port
    // stretch). island_speedway.js and biome_snow.js land their decks on
    // these edges instead of guessing where the island's streets are.
    const edgeStreet = function (k) {
      const L = lines.cross[k];
      return L ? { z: cz + k * GRID, hw: HWR, x0: cx + L.a, x1: cx + L.b } : null;
    };
    const annex = {
      cx, cz, radius: R, lots, towers, roads: roadSegs,
      xLines: islandXLines, zLines: islandZLines,
      center: { x: cx, z: cz },
      streets: { GRID: GRID, ROADW: ROADW, north: edgeStreet(-2), south: edgeStreet(2) },
    };
    city.annex = annex;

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
    }
    // Register East Annex lawn with CBZ.groundCover so real 3D grass blades grow
    // across the island's turf (matching downtown/backcountry), excluded cleanly
    // from streets, concrete footways, buildings, fuel aprons and beach sand.
    if (CBZ.groundCover) {
      const _gLin = CBZ.groundLinear ? CBZ.groundLinear(C_TURF) : new THREE.Color(0x142009);
      const _gLush = CBZ.groundLinear ? CBZ.groundLinear(C_LUSH) : new THREE.Color(0x0b1c09);
      const _gDry = CBZ.groundLinear ? CBZ.groundLinear(C_DRY) : new THREE.Color(0x282110);
      CBZ.groundCover.register("annex", function (x, z, out) {
        const dx = x - cx, dz = z - cz;
        const r2 = dx * dx + dz * dz;
        if (r2 > (R + 14) * (R + 14)) return false;
        out.g = 0;
        const r = Math.sqrt(r2);
        if (r > R - 2.5) return true; // beach sand rim
        // Exclude streets + shoulders (+ small kerb buffer)
        const swHalf = HWR + KERB + 0.35;
        for (let ki = 0; ki < KS.length; ki++) {
          const k = KS[ki];
          const lv = lines.ave[k];
          if (lv && Math.abs(dx - k * GRID) < swHalf && dz >= lv.a - KERB - 0.35 && dz <= lv.b + KERB + 0.35) return true;
          const lh = lines.cross[k];
          if (lh && Math.abs(dz - k * GRID) < swHalf && dx >= lh.a - KERB - 0.35 && dx <= lh.b + KERB + 0.35) return true;
        }
        // Exclude buildings, showrooms, fuel stations
        for (let i = 0; i < placed.length; i++) {
          const p = placed[i];
          if (Math.abs(x - p.x) < p.w / 2 + 1.4 && Math.abs(z - p.z) < p.d / 2 + 1.4) return true;
        }
        const dry = Math.max(0, Math.min(1, gnoise(x, z, 37, 0x51a4) * 0.65));
        const lush = Math.max(0, Math.min(1, 1 - gnoise(x, z, 23, 0x51a5)));
        const edgeFade = r > R - 10 ? Math.max(0, (R - 2.5 - r) / 7.5) : 1;
        out.g = 0.95 * edgeFade;
        out.y = 0.02;
        out.dry = dry;
        out.wild = 0.25;
        out.h = 1.25;
        out.flw = 0.025;
        const rr = _gLin.r + (_gLush.r - _gLin.r) * lush * 0.35;
        const gg = _gLin.g + (_gLush.g - _gLin.g) * lush * 0.35;
        const bb = _gLin.b + (_gLush.b - _gLin.b) * lush * 0.35;
        out.r = rr + (_gDry.r - rr) * dry * 0.35;
        out.gr = gg + (_gDry.g - gg) * dry * 0.35;
        out.b = bb + (_gDry.b - bb) * dry * 0.35;
        return true;
      }, 15);
    }
    return annex;
  };
})();
