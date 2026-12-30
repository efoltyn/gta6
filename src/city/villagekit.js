/* ============================================================
   city/villagekit.js — Stage X, step X5: THE VILLAGE HUT/SHACK KIT.

   WHY THIS EXISTS (owner's why-first law): countries.js (X3) shipped
   kesh/mbeya's "village" settlements as small low-rise clones of the
   farm-county template (harvestmarket) — every comment in that file
   flags the spot with "X5 upgrades this to the real village/hut kit".
   A poor rural settlement built from the SAME glass-office box shells
   as a finance district reads wrong: a village needs mud-brick
   rondavels, adobe huts, corrugated lean-tos, a well, a market stall —
   NOT a shrunken downtown. This file is that kit.

   ── FINDING (read towngen.js/assets.js/placement.js before editing
   anything downstream of this comment) ──────────────────────────────
   towngen.js's per-lot FILL step supports two prefab shapes:
     { name, storeys, color, shopKind, lotKind, opts }  → cityMakeBuilding
       (the "isBuilding" path: a real, ENTERABLE glass/office shell —
       every existing citytemplates.js recipe uses ONLY this path, and
       cityMakeBuilding always normalizes facade to "retail"/"office"
       (buildings.js:1896 exterminates "residential"/"fortified"), so
       there is NO way to make this shell look like a hut. It is,
       however, the ONLY path that registers a lot into the arena
       (A.lots/shopLots) and stamps shop.kind/vendorSpot — i.e. the
       ONLY path an economy/vendor can attach to.
     { asset, scale }                                    → CBZ.assets
       a NON-standard structure: any CBZ.assets.define()'d prefab (see
       assets.js's contract) gets built via its own build(ctx) — this
       is the hut path. It is NEVER used by an existing recipe today
       (grep citytemplates.js: zero `asset:` prefab entries), and it
       turned out to be BROKEN for exactly this use: towngen's step 3
       (LOTS) reserves every subdivided lot's full rect with
       CBZ.placement BEFORE step 4 (FILL) ever runs, so an asset
       prefab routed through P.placeAsset() self-conflicts with its
       OWN lot's reservation (every candidate point, including the lot
       centre, reads as already-occupied) and silently places nothing,
       every time. Fixed in towngen.js (see the comment there, same
       X5 pass): the asset branch now builds directly (real geometry +
       a real collider), mirroring what placeAsset would have done
       minus the redundant occupancy re-check — the lot is, by
       construction (non-overlapping recursive subdivision), already
       this prop's exclusive ground.
   Consequence for this file's design: huts/well/market-stall are
   `asset` prefabs (real non-standard geometry, real colliders, NO
   economy attach — decoration); the one prefab that must carry the
   village's economy (a food vendor) stays a `name/shopKind` BUILDING
   entry so shops.js/vendor-staffing/Zillow see it — it just LOOKS
   like every other small shop shell in the game (earthy-tinted), the
   same tradeoff every existing citytemplates.js recipe already makes.

   ── ZONE FINDING (small grids) ───────────────────────────────────────
   towngen's zoneForRing() buckets a lot's ring into civic/commercial/
   residential — but a 2x2 grid (today's kesh_north/kesh_east/mbeya_*
   village footprint) produces ONE constant ring value for every
   buildable lot (the square eats the true centre), which always
   resolves to "commercial" by the DEFAULT rule. A `cfg.zoning` override
   array can't fix this either: zoneForRing indexes it by the RAW
   (often fractional, for even grids) ring number, so anything but a
   1-length override silently falls through to the same default. Rather
   than depend on grid dimensions lining up with towngen's ring math
   (fragile, and NOT ours to retune — countries.js pins cols/rows per
   settlement), every zone key below carries the SAME full village mix.
   Whichever zone a given grid's ring math actually selects, the result
   reads as the same village: mostly huts, a well/stall here and there,
   an occasional food stall keeping the lights on.

   API: CBZ.CITY_TEMPLATES.village (consumed via CBZ.cityTemplate/
   countrySettlementTemplate, same as every other recipe) and the
   convenience CBZ.villageTemplate(overrides).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };
  if (!CBZ.assets || typeof CBZ.assets.define !== "function") return;   // needs assets.js
  if (CBZ.assets.has("hut_round")) return;                              // idempotent (re-load safety)

  // ---- earth-tone palettes (rng-picked per placement for variety; the
  //      shared instanceable geom()/material() pair below bakes ONE flat
  //      tone per part — see the "INSTANCING" note further down). --------
  const MUD    = [0xab7f4e, 0x9c7245, 0xb98c58, 0x8f6a42];
  const ADOBE  = [0xc9a97a, 0xbd9a6c, 0xd1ab7e];
  const THATCH = [0xcaa956, 0xb08a45, 0xc2984e];
  const CORR   = [0x8a8a86, 0x9c6b4a, 0x7a4f34, 0x8f8f89];   // rusted/corrugated roof tones
  const WOODW  = [0x6b5d4a, 0x5f5340, 0x77664e];             // weathered shack timber
  const STONE  = 0x9a8d72;
  const WELLWOOD = 0x6e5132;
  const CANOPY = [0xc23b3b, 0xb5542a, 0xcf6a2e, 0xd8a23a];   // bright market-stall fabric

  function pick(arr, r) { return arr[(r() * arr.length) | 0]; }

  // ---- ENTERABLE HUT (SETTLEMENTS_V2) ---------------------------------------
  // A real village hut is a place you can walk INTO and sleep — not a solid
  // decorative lump. towngen's asset path would otherwise drop ONE full-
  // footprint collider (the hut header FINDING) making the hut a sealed block.
  // These defs set noCollide:true to suppress that, and build() calls
  // hutInterior(): a ring of thin wall colliders with a DOORWAY GAP (rotation-
  // aware — the gap follows the hut's 90°-quantized facing so it lines up with
  // the visual doorway), plus a sleepable bedroll (CBZ.propRegisterBed →
  // "Crash on the bedroll"). With SETTLEMENTS_V2 off, it reproduces the exact
  // legacy single full-footprint collider so the world is byte-identical.
  function v2On() { return !CBZ.CONFIG || CBZ.CONFIG.SETTLEMENTS_V2 !== false; }
  function hutInterior(ctx, fhx, fhz, y1) {
    const g = ctx.group, wx = ctx.x, wz = ctx.z;
    const ring = [];
    const push = function (minX, maxX, minZ, maxZ) {
      const c = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, y0: 0, y1: y1, ref: g }; ring.push(c);
      if (CBZ.colliders) CBZ.colliders.push(c);
    };
    if (!v2On()) { push(wx - fhx, wx + fhx, wz - fhz, wz + fhz); return; }  // legacy solid
    const tw = 0.35, gap = HUT_DOOR_W / 2;
    const k = (((Math.round((ctx.rot || 0) / (Math.PI / 2)) % 4) + 4) % 4);  // 0..3
    const gapSide = ["S", "W", "N", "E"][k];   // local -Z door, rotated into world
    function wallZ(sign, split) {               // N(+Z)/S(-Z) wall spanning X
      const z0 = sign > 0 ? wz + fhz - tw : wz - fhz, z1 = sign > 0 ? wz + fhz : wz - fhz + tw;
      if (!split) { push(wx - fhx, wx + fhx, z0, z1); return; }
      push(wx - fhx, wx - gap, z0, z1); push(wx + gap, wx + fhx, z0, z1);
    }
    function wallX(sign, split) {               // E(+X)/W(-X) wall spanning Z
      const x0 = sign > 0 ? wx + fhx - tw : wx - fhx, x1 = sign > 0 ? wx + fhx : wx - fhx + tw;
      if (!split) { push(x0, x1, wz - fhz, wz + fhz); return; }
      push(x0, x1, wz - fhz, wz - gap); push(x0, x1, wz + gap, wz + fhz);
    }
    wallZ(1, gapSide === "N"); wallZ(-1, gapSide === "S");
    wallX(1, gapSide === "E"); wallX(-1, gapSide === "W");
    if (CBZ.losWalls) CBZ.losWalls(g, ring);                 // (mud and boards: nobody is seen through them)
    // A MADE BEDROLL at the hut centre — the reason a hut is a HOME, not a box.
    // Same three colours the hut already uses (no new material), same 1.9 lie
    // axis, same 0.20 top, plus the two lines that make bedding read as
    // bedding: a straw pallet UNDER it and a blanket with a turned-down fold
    // pulled up over the legs. Drawn into the hut's own rotating group, which
    // is why this cannot go through CBZ.furnish (that kit draws world-axis
    // boxes; a hut is placed at a 90-degree-quantised rotation).
    //
    // THE HEAD END IS THE -X END. The roll is 1.9 long on the group's LOCAL X
    // and 0.74 across, so the body lies along X — but the pillow was parked at
    // local -Z 0.62, i.e. off the side of the mat, and the anchor declared the
    // head at WORLD +Z regardless of how the hut was turned. The old comment
    // claimed the anchor was "rotation-invariant"; a 1.9 by 0.74 mat is not.
    // Pillow and head direction both come off the same local -X below.
    const detail = !CBZ.CONFIG || CBZ.CONFIG.FURNISH_DETAIL !== false;
    if (detail) {
      const pallet = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.08, 0.88), cmat(0x8a7550));
      pallet.position.set(0, 0.04, 0); pallet.receiveShadow = true; g.add(pallet);
    }
    const roll = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 0.74), cmat(0x6a5236));
    roll.position.set(0, 0.12, 0); roll.receiveShadow = true; g.add(roll);
    if (detail) {
      // blanket over the foot half (the head half stays bare linen), then the
      // fold where it is turned back on itself just below the pillow.
      const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.07, 0.78), cmat(0x8a7550));
      blanket.position.set(0.42, 0.235, 0); g.add(blanket);
      const fold = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.78), cmat(0x6a5236));
      fold.position.set(-0.11, 0.245, 0); g.add(fold);
    }
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.66), cmat(0xd8c8a8));
    pillow.position.set(-0.68, 0.2, 0); g.add(pillow);
    // head direction = the group's LOCAL -X turned into world. A Y-rotation by
    // `rot` sends local (1,0,0) to world (cos rot, 0, -sin rot), so local -X is
    // (-cos rot, 0, +sin rot). Rounded to the same 90-degree quantisation the
    // doorway gap already uses, so hx/hz are exactly one of the four cardinals
    // and a sleeper never lands at an angle to a mat that has none.
    // k = 0/1/2/3 → rot = 0/90/180/270 → local -X = (-1,0) / (0,1) / (1,0) / (0,-1).
    const HD = [[-1, 0], [0, 1], [1, 0], [0, -1]][k];
    if (CBZ.propRegisterBed) CBZ.propRegisterBed(wx, 0, wz, HD[0], HD[1], 1.9, 0.2, "bedroll", null);
  }

  /* ---- A HUT IS A ROOM WITH A DOOR ------------------------------------
     The huts were SOLID: a box or a cylinder you walked into through a
     collider gap, with a dark slab floating 20-30 cm in front of the wall as
     "the door". Now each one is built as walls round real openings (the
     same solid-minus-holes rects every city wall is built from,
     city/facade_openings.js): a doorway on local -Z with a timber frame and a
     plank door hooked open inside, and a window on local +X with a frame and
     a shutter hung open beside it. Parts are {geo, color} so build() (per
     instance, varied colours) and geom() (the one-mesh pool path) share it. */
  const HUT_DOOR_W = 1.0, HUT_T = 0.2;
  const TIMBER = 0x4f3b28, PLANK = 0x6b5034;
  function hutBox(parts, x0, x1, y0, y1, z0, z1, color) {
    if (x1 - x0 < 0.01 || y1 - y0 < 0.01 || z1 - z0 < 0.01) return;
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    parts.push({ geo: g, color: color });
  }
  function rectsMinus(a0, a1, y0, y1, holes) {
    const FO = CBZ.facadeOpenings;
    if (FO) return FO.solidRects(a0, a1, y0, y1, holes);
    return [[a0, a1, y0, y1]];
  }
  function boxHutParts(W, D, H, wall) {
    const parts = [], T = HUT_T;
    const DW = HUT_DOOR_W, DH = Math.min(1.85, H - 0.2);
    const WW = 0.7, WY0 = 0.95, WY1 = Math.min(1.5, H - 0.35);
    // front (-Z): the doorway
    for (const r of rectsMinus(-W / 2, W / 2, 0, H, [{ a0: -DW / 2, a1: DW / 2, y0: -1, y1: DH }]))
      hutBox(parts, r[0], r[1], r[2], r[3], -D / 2, -D / 2 + T, wall);
    // back (+Z): solid
    hutBox(parts, -W / 2, W / 2, 0, H, D / 2 - T, D / 2, wall);
    // left (-X): solid, between the front and back walls
    hutBox(parts, -W / 2, -W / 2 + T, 0, H, -D / 2 + T, D / 2 - T, wall);
    // right (+X): the window
    for (const r of rectsMinus(-D / 2 + T, D / 2 - T, 0, H, [{ a0: -WW / 2, a1: WW / 2, y0: WY0, y1: WY1 }]))
      hutBox(parts, W / 2 - T, W / 2, r[2], r[3], r[0], r[1], wall);
    // the door frame (inside the opening, 1 cm in from both wall faces) and lintel
    const zi0 = -D / 2 + 0.01, zi1 = -D / 2 + T - 0.01;
    hutBox(parts, -DW / 2, -DW / 2 + 0.07, 0, DH, zi0, zi1, TIMBER);
    hutBox(parts, DW / 2 - 0.07, DW / 2, 0, DH, zi0, zi1, TIMBER);
    hutBox(parts, -DW / 2, DW / 2, DH - 0.09, DH, zi0, zi1, TIMBER);
    // the plank door, hooked open against the inside of the wall beside the opening
    const lw = DW - 0.14;
    hutBox(parts, -DW / 2 - lw - 0.02, -DW / 2 - 0.02, 0.04, DH - 0.12, -D / 2 + T + 0.01, -D / 2 + T + 0.06, PLANK);
    hutBox(parts, -DW / 2 - lw + 0.08, -DW / 2 - 0.12, DH * 0.62, DH * 0.62 + 0.1, -D / 2 + T + 0.06, -D / 2 + T + 0.085, TIMBER);
    // the window frame and its shutter, hung open on the wall beside it
    const xi0 = W / 2 - T + 0.01, xi1 = W / 2 - 0.01;
    hutBox(parts, xi0, xi1, WY0, WY0 + 0.06, -WW / 2, WW / 2, TIMBER);
    hutBox(parts, xi0, xi1, WY1 - 0.06, WY1, -WW / 2, WW / 2, TIMBER);
    hutBox(parts, xi0, xi1, WY0 + 0.06, WY1 - 0.06, -WW / 2, -WW / 2 + 0.06, TIMBER);
    hutBox(parts, xi0, xi1, WY0 + 0.06, WY1 - 0.06, WW / 2 - 0.06, WW / 2, TIMBER);
    hutBox(parts, W / 2, W / 2 + 0.04, WY0 + 0.02, WY1 - 0.02, WW / 2 + 0.04, WW / 2 + 0.04 + WW * 0.55, PLANK);
    // a stone step at the door
    hutBox(parts, -DW / 2 - 0.15, DW / 2 + 0.15, -0.2, 0.08, -D / 2 - 0.4, -D / 2, 0x8f8a80);
    return parts;
  }
  // the rondavel: an outer and an inner wall surface with the door's arc left
  // out, jambs closing the gap, a timber lintel and the wall carried over it
  function roundHutParts(R0, R1, H, wall) {
    const parts = [];
    const r = (R0 + R1) / 2, DW = HUT_DOOR_W, DH = Math.min(1.85, H - 0.25);
    const gap = 2 * Math.asin(Math.min(0.95, (DW / 2) / r));
    const t0 = Math.PI + gap / 2, tl = Math.PI * 2 - gap;
    const outer = new THREE.CylinderGeometry(R0, R1, H, 16, 1, true, t0, tl); outer.translate(0, H / 2, 0);
    parts.push({ geo: outer, color: wall });
    const inner = new THREE.CylinderGeometry(R0 - HUT_T, R1 - HUT_T, H, 16, 1, true, t0, tl); inner.translate(0, H / 2, 0);
    // the inner surface faces into the room: flip its winding and normals
    const idx = inner.index.array;
    for (let i = 0; i < idx.length; i += 3) { const k = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = k; }
    const nr = inner.attributes.normal.array;
    for (let i = 0; i < nr.length; i++) nr[i] = -nr[i];
    parts.push({ geo: inner, color: wall });
    // the jambs: wall-thick returns at each edge of the gap, as boxes on the chord
    const zc = -Math.cos(gap / 2) * r;
    for (const sg of [-1, 1]) {
      const xc = sg * Math.sin(gap / 2) * r;
      hutBox(parts, xc - 0.11, xc + 0.11, 0, H, zc - HUT_T / 2 - 0.02, zc + HUT_T / 2 + 0.02, wall);
      hutBox(parts, xc - sg * 0.17 - 0.035, xc - sg * 0.17 + 0.035, 0, DH, zc - HUT_T / 2 + 0.01, zc + HUT_T / 2 - 0.01, TIMBER);
    }
    // over the door: the lintel, and the wall carried up to the eave
    const cw = 2 * Math.sin(gap / 2) * r;
    hutBox(parts, -cw / 2, cw / 2, DH - 0.09, DH, zc - HUT_T / 2 + 0.01, zc + HUT_T / 2 - 0.01, TIMBER);
    hutBox(parts, -cw / 2 - 0.05, cw / 2 + 0.05, DH, H, zc - HUT_T / 2 - 0.02, zc + HUT_T / 2 + 0.02, wall);
    // the plank door hooked open inside
    const lw = DW - 0.2;
    hutBox(parts, -cw / 2 + 0.1, -cw / 2 + 0.15, 0.04, DH - 0.12, zc + HUT_T / 2 + 0.03, zc + HUT_T / 2 + 0.03 + lw, PLANK);
    hutBox(parts, -DW / 2 - 0.15, DW / 2 + 0.15, -0.2, 0.08, zc - HUT_T / 2 - 0.42, zc - HUT_T / 2 - 0.02, 0x8f8a80);
    return parts;
  }
  // one mesh per colour (a corrugated roof is thirty ribs; a mesh each was a
  // draw call each until core/batch.js got to it)
  function addParts(g, parts) {
    const by = new Map();
    for (const p of parts) { let a = by.get(p.color); if (!a) { a = []; by.set(p.color, a); } a.push(p.geo); }
    by.forEach(function (geos, col) {
      let geo = null;
      if (geos.length === 1) geo = geos[0];
      else if (BGU && BGU.mergeBufferGeometries) { try { geo = BGU.mergeBufferGeometries(geos); } catch (e) { geo = null; } }
      const list = geo ? [geo] : geos;
      for (const q of list) { const m = new THREE.Mesh(q, cmat(col)); m.castShadow = true; m.receiveShadow = true; g.add(m); }
    });
  }
  function shadeC(hex, f) {
    return (Math.min(255, (((hex >> 16) & 255) * f) | 0) << 16) | (Math.min(255, (((hex >> 8) & 255) * f) | 0) << 8) | Math.min(255, ((hex & 255) * f) | 0);
  }
  function mixC(a, b, t) {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255, br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return ((((ar + (br - ar) * t) | 0) << 16) | (((ag + (bg - ag) * t) | 0) << 8) | ((ab + (bb - ab) * t) | 0));
  }

  /* ---- THE ROOFS ------------------------------------------------------
     A rondavel's thatch is a steep cone laid in courses and tied down: a
     thick eave lip where the bundles end, three binding rings round it and a
     bound top-knot. A shack's corrugated roof is a SHEET of galvanised iron
     with its corrugations running down the fall, nailed to purlins and
     oversailing the walls at the eaves; it was a 22 cm slab (and a 16 cm
     tilted slab on the lean-to). */
  function thatchParts(R, H, wallH, col) {
    const parts = [];
    const roof = new THREE.ConeGeometry(R, H, 14); roof.translate(0, wallH + H / 2 - 0.05, 0);
    parts.push({ geo: roof, color: col });
    // the eave lip: a short drum of bundle ends, a shade darker
    const lip = new THREE.CylinderGeometry(R * 0.97, R + 0.06, 0.2, 14, 1, true); lip.translate(0, wallH + 0.04, 0);
    parts.push({ geo: lip, color: shadeC(col, 0.78) });
    // binding rings, each on the cone's surface at its height
    for (const f of [0.3, 0.55, 0.78]) {
      const r = R * (1 - f) + 0.02;
      const ring = new THREE.CylinderGeometry(r, r + 0.02, 0.06, 14, 1, true); ring.translate(0, wallH - 0.05 + H * f, 0);
      parts.push({ geo: ring, color: shadeC(col, 0.62) });
    }
    // the top-knot
    const knot = new THREE.CylinderGeometry(0.05, 0.13, 0.42, 8); knot.translate(0, wallH - 0.05 + H + 0.12, 0);
    parts.push({ geo: knot, color: shadeC(col, 0.7) });
    return parts;
  }
  // a corrugated sheet roof W x D, its centre at height y, falling toward +z
  // (the back, away from the door) by `fall` radians
  function tinRoofParts(W, D, y, fall, col) {
    const parts = [];
    const put = function (g) { g.rotateX(fall); g.translate(0, y, 0); return g; };
    // purlins under the sheet, across the fall
    for (const z of [-D * 0.38, 0, D * 0.38]) {
      const pg = new THREE.BoxGeometry(W - 0.1, 0.07, 0.07); pg.translate(0, -0.045, z);
      parts.push({ geo: put(pg), color: TIMBER });
    }
    // the sheet and its corrugations, running with the fall
    parts.push({ geo: put(new THREE.BoxGeometry(W, 0.012, D)), color: col });
    const n = Math.max(6, Math.round(W / 0.13));
    for (let i = 0; i <= n; i++) {
      const rg = new THREE.BoxGeometry(0.035, 0.022, D); rg.translate(-W / 2 + W * i / n, 0.016, 0);
      parts.push({ geo: put(rg), color: i % 7 === 3 ? shadeC(col, 0.86) : col });   // a lapped seam every few
    }
    // rust bloom along the low edge where the water runs off
    const ru = new THREE.BoxGeometry(W + 0.01, 0.014, 0.35); ru.translate(0, 0.004, -D / 2 + 0.17);
    parts.push({ geo: put(ru), color: mixC(col, 0x6a3a22, 0.5) });
    return parts;
  }

  /* ---- THE MARKET STALL --------------------------------------------------
     Four poles, a plank counter on trestles across the front at 0.9 m, a
     shelf under it, a gabled canvas awning on a ridge pole with a striped
     valance hanging off the front and sides, and the day's stock on the
     counter in slatted crates. It was four poles and a 14 cm coloured slab. */
  function stallParts(canvas, s) {
    s = s || 1;
    const parts = [];
    const B = function (w, h, d, x, y, z, col, rx) {
      const g = new THREE.BoxGeometry(w * s, h * s, d * s);
      if (rx) g.rotateX(rx);
      g.translate(x * s, y * s, z * s); parts.push({ geo: g, color: col });
    };
    const P = 1.35, PH = 2.25;
    for (const px of [-P, P]) for (const pz of [-P, P]) B(0.1, PH, 0.1, px, PH / 2, pz, WELLWOOD);
    // the ridge pole on two king posts standing on the side rails
    for (const px of [-P, P]) { B(0.08, 0.5, 0.08, px, PH + 0.25, 0, WELLWOOD); B(0.07, 0.07, 2 * P, px, PH - 0.03, 0, WELLWOOD); }
    B(2 * P + 0.3, 0.08, 0.08, 0, PH + 0.5, 0, WELLWOOD);
    // the canvas: two slopes ridge to eave
    const slope = Math.atan2(0.5, P), SL = Math.hypot(0.5, P) + 0.22;
    for (const sg of [-1, 1]) B(2 * P + 0.5, 0.025, SL, 0, PH + 0.27, sg * (P / 2 + 0.06), sg > 0 ? canvas : shadeC(canvas, 0.9), sg * slope);
    // the valance: alternating canvas and cream drops along the front, plain sides
    const VAL = shadeC(canvas, 0.82), STRIPE = 0xe9e1cf, nv = 9, VW = 2 * P + 0.5;
    for (let i = 0; i < nv; i++) B(VW / nv - 0.02, 0.22, 0.02, -VW / 2 + VW * (i + 0.5) / nv, PH - 0.08, -P - 0.22, i % 2 ? STRIPE : VAL);
    for (const sx of [-1, 1]) B(0.02, 0.22, 2 * P + 0.4, sx * (P + 0.25), PH - 0.08, 0, VAL);
    // the counter (front, -z) on two trestles, its apron, the shelf under it
    const cz = -P + 0.45;
    B(2 * P - 0.1, 0.06, 0.8, 0, 0.9, cz, 0x8a6a46);
    B(2 * P - 0.1, 0.12, 0.04, 0, 0.82, cz - 0.4, 0x6e5236);
    for (const tx of [-P * 0.7, P * 0.7]) {
      B(0.06, 0.9, 0.06, tx, 0.44, cz - 0.28, WELLWOOD, 0.14);
      B(0.06, 0.9, 0.06, tx, 0.44, cz + 0.28, WELLWOOD, -0.14);
    }
    B(2 * P - 0.3, 0.04, 0.6, 0, 0.3, cz, 0x7a5c3c);
    // crates of stock on the counter: slatted sides, the produce heaped in
    const STOCK = [0xb8382a, 0xd88a2a, 0x6a9a3a, 0xd8c04a, 0x7a3a5a];
    const nc = 4;
    for (let i = 0; i < nc; i++) {
      const x = -P + 0.5 + i * (2 * P - 1.0) / (nc - 1);
      B(0.5, 0.2, 0.36, x, 1.03, cz, 0x9a7a52);
      for (const sy of [0.97, 1.07]) B(0.52, 0.03, 0.38, x, sy, cz, 0x6e5236);
      B(0.44, 0.07, 0.3, x, 1.15, cz, STOCK[(i * 3 + 1) % STOCK.length]);
    }
    // two sacks on the shelf
    for (const x of [-0.6, 0.5]) B(0.42, 0.36, 0.34, x, 0.5, cz + 0.05, 0xb59a6a);
    return parts;
  }
  // the village well: the town square's well (city/towngen.js wellParts) at
  // village scale; on a page without towngen (warlord), a coursed ring and a
  // windlass frame from the same numbers
  function villageWellParts(s) {
    s = s || 1;
    if (CBZ.wellParts) return CBZ.wellParts(0.85 * s, STONE, WELLWOOD);
    const parts = [];
    const ring = new THREE.CylinderGeometry(0.95 * s, 1.0 * s, 0.75 * s, 16); ring.translate(0, 0.375 * s, 0);
    parts.push({ geo: ring, color: STONE });
    const cap = new THREE.CylinderGeometry(1.04 * s, 1.04 * s, 0.11 * s, 16); cap.translate(0, 0.8 * s, 0);
    parts.push({ geo: cap, color: shadeC(STONE, 1.12) });
    const hole = new THREE.CylinderGeometry(0.76 * s, 0.76 * s, 0.01 * s, 14); hole.translate(0, 0.86 * s, 0);
    parts.push({ geo: hole, color: 0x14171a });
    for (const sg of [-1, 1]) { const p = new THREE.BoxGeometry(0.13 * s, 1.8 * s, 0.13 * s); p.translate(sg * 0.9 * s, 1.75 * s, 0); parts.push({ geo: p, color: WELLWOOD }); }
    const drum = new THREE.CylinderGeometry(0.09 * s, 0.09 * s, 1.7 * s, 10); drum.rotateZ(Math.PI / 2); drum.translate(0, 1.9 * s, 0);
    parts.push({ geo: drum, color: shadeC(WELLWOOD, 0.75) });
    return parts;
  }

  // ============================================================
  //  ASSETS — real geometry, real colliders, modest poly counts, all
  //  build(ctx) deterministic off ctx.rng (owner rule #5 — no
  //  Math.random in a build path). Footprints sized 3-5m, matching a
  //  real rural hut/shack/stall — not a full building lot.
  // ============================================================

  // hut_round — the classic rondavel: cylinder mud-brick wall + cone
  // thatch roof. ~4m footprint.
  CBZ.assets.define("hut_round", {
    footprint: { hx: 2.1, hz: 2.1 }, clearance: 0.4, y1: 4.3, zone: "village",
    instanceable: true, noCollide: true,
    geom: function () {
      const wallH = 2.3, roofH = 1.7;
      return paintMerge(roundHutParts(1.55, 1.8, wallH, MUD[0]).concat(thatchParts(2.15, roofH, wallH, THATCH[0])));
    },
    material: function () { return vcMat(); },
    build: function (ctx) {
      const r = ctx.rng || Math.random, s = ctx.scale || 1, g = ctx.group;
      const wallH = 2.3 * s;
      const roofH = 1.7 * s;
      addParts(g, roundHutParts(1.55 * s, 1.8 * s, wallH, pick(MUD, r)).concat(thatchParts(2.15 * s, roofH, wallH, pick(THATCH, r))));
      hutInterior(ctx, 2.1, 2.1, 4.3);
    },
  });

  // hut_square — small adobe box + a slight-overhang flat/corrugated
  // slab roof (rusted tint). ~3.8m footprint.
  CBZ.assets.define("hut_square", {
    footprint: { hx: 2.0, hz: 2.0 }, clearance: 0.4, y1: 2.6, zone: "village",
    instanceable: true, noCollide: true,
    geom: function () {
      return paintMerge(boxHutParts(3.3, 3.3, 2.1, ADOBE[0]).concat(tinRoofParts(3.7, 3.7, 2.1 + 0.16, 0.06, CORR[0])));
    },
    material: function () { return vcMat(); },
    build: function (ctx) {
      const r = ctx.rng || Math.random, s = ctx.scale || 1, g = ctx.group;
      const wallH = 2.1 * s;
      addParts(g, boxHutParts(3.3 * s, 3.3 * s, wallH, pick(ADOBE, r)).concat(tinRoofParts(3.7 * s, 3.7 * s, wallH + 0.16 * s, 0.06, pick(CORR, r))));
      hutInterior(ctx, 2.0, 2.0, 2.6);
    },
  });

  // shack_lean — a lean-to shack: box + single-slope corrugated roof.
  // ~3.4m footprint.
  CBZ.assets.define("shack_lean", {
    footprint: { hx: 1.8, hz: 1.8 }, clearance: 0.35, y1: 2.5, zone: "village",
    instanceable: true, noCollide: true,
    geom: function () {
      const lp = boxHutParts(3.0, 3.0, 2.0, WOODW[0]);
      hutBox(lp, -1.5, 1.5, 2.0, 2.44, -1.5, -1.5 + HUT_T, WOODW[0]);
      return paintMerge(lp.concat(tinRoofParts(3.4, 3.5, 2.0 + 0.26, 0.16, CORR[1])));
    },
    material: function () { return vcMat(); },
    build: function (ctx) {
      const r = ctx.rng || Math.random, s = ctx.scale || 1, g = ctx.group;
      const wallH = 2.0 * s;
      // single-slope (lean-to) roof: the sheet falls to the back wall; the
      // door wall is carried up under its high edge
      const wc = pick(WOODW, r), lp = boxHutParts(3.0 * s, 3.0 * s, wallH, wc);
      hutBox(lp, -1.5 * s, 1.5 * s, wallH, wallH + 0.44 * s, -1.5 * s, -1.5 * s + HUT_T, wc);
      addParts(g, lp.concat(tinRoofParts(3.4 * s, 3.5 * s, wallH + 0.26 * s, 0.16, pick(CORR, r))));
      hutInterior(ctx, 1.8, 1.8, 2.5);
    },
  });

  // well — a coursed stone well with a windlass under a little roof (the
  // town square's well, city/towngen.js wellParts, at village scale).
  CBZ.assets.define("well", {
    footprint: { hx: 1.1, hz: 1.1 }, clearance: 0.3, y1: 2.9, zone: "village",
    instanceable: true,
    geom: function () { return paintMerge(villageWellParts(1)); },
    material: function () { return vcMat(); },
    build: function (ctx) { addParts(ctx.group, villageWellParts(ctx.scale || 1)); },
  });

  // stall_market — a market stall: poles, a counter of crated stock, a
  // gabled canvas awning with a valance. ~3.4m footprint.
  CBZ.assets.define("stall_market", {
    footprint: { hx: 1.7, hz: 1.7 }, clearance: 0.35, y1: 2.8, zone: "village",
    instanceable: true,
    geom: function () { return paintMerge(stallParts(CANOPY[0], 1)); },
    material: function () { return vcMat(); },
    build: function (ctx) {
      const r = ctx.rng || Math.random;
      addParts(ctx.group, stallParts(pick(CANOPY, r), ctx.scale || 1));
    },
  });

  // ---- INSTANCING NOTE ------------------------------------------------
  // "instanceable where possible": CBZ.assets.pool()'s FAST path (a single
  // shared InstancedMesh — the real draw-call win) requires ONE geometry +
  // ONE material per def; every hut/well/stall here is naturally 2+ parts
  // (wall+roof, ring+posts+bar, posts+canopy) in 2+ tones. geom()/material()
  // above satisfy the fast path by MERGING those parts into one
  // vertex-coloured BufferGeometry (paintMerge, below) behind ONE shared
  // MeshLambertMaterial({vertexColors:true}) — a real single mesh, single
  // draw call, eligible for CBZ.assets.pool()/scatter() if a future biome
  // pass wants to Poisson-scatter these (uniform baked tone, no per-instance
  // rng variety — that trade only applies to the pool path).
  // build(ctx) — what towngen's village prefab fill (and any direct
  // placeAsset caller) ACTUALLY uses today — stays per-instance groups so
  // each hut still rolls its own colour off ctx.rng (the variety a real
  // village reads with). Neither path is dead: pool()/scatter() readers get
  // the fast geometry; per-lot village fill gets the varied one.
  const BGU = THREE.BufferGeometryUtils;
  function paintGeo(geo, hex) {
    const col = new THREE.Color(hex);
    const n = (geo.attributes && geo.attributes.position && geo.attributes.position.count) || 0;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return geo;
  }
  function paintMerge(parts) {
    const geoms = parts.map(function (p) { return paintGeo(p.geo, p.color); });
    if (BGU && typeof BGU.mergeBufferGeometries === "function") {
      try { return BGU.mergeBufferGeometries(geoms); } catch (e) { /* fall through */ }
    }
    return geoms[0];   // defensive fallback — BGU is always vendored (index.html), never hit live
  }
  function vcMat() { return new THREE.MeshLambertMaterial({ vertexColors: true }); }

  // ============================================================
  //  VILLAGE TEMPLATE — a CBZ.CITY_TEMPLATES entry, same shape every
  //  other citytemplates.js recipe uses (id/name/pattern/density/cols/
  //  rows/block*/roadW/palette/skyline/squarePrefab/prefabs), so
  //  countries.js's existing countrySettlementTemplate() clone-and-
  //  wealth-scale pipeline (CBZ.cityTemplate(id)) picks it up with ZERO
  //  new plumbing — a village settlement just points baseTemplate at
  //  "village" instead of "harvestmarket".
  // ============================================================
  // the village shop is mud brick (city/facades/adobe.js), not the towns'
  // brick and plate glass
  const RET = { retail: true, dress: { style: "adobe" } };

  // civic: the well + a market stall (decorative asset props — real
  // colliders, no economy attach; see the file-header FINDING).
  const CIVIC_ITEMS = [
    { asset: "well", w: 2 },
    { asset: "stall_market", w: 2 },
  ];
  // commercial: another market stall (decor) + the ONE building prefab
  // that carries real economy — a small food vendor shopfront (shop.kind
  // 'food' so shops.js/vendor-staffing/Zillow attach exactly like every
  // other citytemplates.js shop entry).
  const COMMERCIAL_ITEMS = [
    { asset: "stall_market", w: 3 },
    { name: "VILLAGE MARKET", storeys: 1, color: 0xa3653a, shopKind: "store", opts: RET, lotKind: "shop", w: 2 },
  ];
  // residential: mostly huts — hut_round the common home (double weight),
  // hut_square and shack_lean filling the rest.
  const RESIDENTIAL_ITEMS = [
    { asset: "hut_round", w: 6 },
    { asset: "hut_square", w: 3 },
    { asset: "shack_lean", w: 3 },
  ];
  // VILLAGE_MIX — see the file-header ZONE FINDING: a small (2x2-ish)
  // village grid's ring math resolves every buildable lot to ONE zone
  // key (usually "commercial"), so every key below carries the SAME full
  // mix rather than betting on ring math lining up with grid dimensions.
  const VILLAGE_MIX = CIVIC_ITEMS.concat(COMMERCIAL_ITEMS, RESIDENTIAL_ITEMS);

  CBZ.CITY_TEMPLATES = CBZ.CITY_TEMPLATES || {};
  CBZ.CITY_TEMPLATES.village = {
    id: "village", name: "Village", subtitle: "Rural Settlement", biome: "village",
    pattern: "organic", density: 0.8, cols: 2, rows: 2, blockW: 34, blockD: 30, roadW: 10,
    minFrontage: 9, minLotArea: 90, squarePrefab: "well",
    // RURAL streets: towngen lays swept-dirt lanes flush with the ground —
    // no kerb, no footway, no lane paint (the kerbed street kit is for towns)
    streetStyle: "rural",
    palette: {
      ground: 0x8a6b45, sidewalk: 0x8a6b45, road: 0x6b5236, line: 0x8a6b45,
      wood: 0x6b5d4a, accent: 0x8a5a3a, stone: 0x9a8d72, sign: "#f4e7c2",
      signBoard: 0x2a2015, plaza: 0x8a6b45, lamp: 0xd9b46a,
    },
    skyline: { minStoreys: 1, maxStoreys: 1, towerFrac: 0, megaChance: false, townMax: 1 },
    prefabs: { civic: VILLAGE_MIX, commercial: VILLAGE_MIX, residential: VILLAGE_MIX, default: VILLAGE_MIX },
  };

  // convenience mirroring CBZ.cityTemplate's clone-with-overrides contract.
  CBZ.villageTemplate = function (over) {
    return CBZ.cityTemplate ? CBZ.cityTemplate("village", over) : null;
  };
})();
