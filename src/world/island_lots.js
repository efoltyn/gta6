/* ============================================================
   world/island_lots.js — THE MOTEL AND THE USED CAR LOT, BUILT.

   Two places an archipelago island has that are not a building on a shop
   lot (world/island_plan.js lays them as places: kind "motel", "carlot";
   world/disaster_arena.js hands the lot here and keeps the record as a
   venue site, island.sites).

   THE MOTEL. Long and low on the ring road, the way a motel is: its own car
   park across the front, a bay nose-in to every room; behind it a row of six
   rooms on two storeys, every room's door and window off an open gallery,
   the upper gallery a deck on posts with a rail, a straight steel-and-
   concrete stair up at the far end, a flat roof over the lot; the office at
   the near end, single storey, glass to the car park, OFFICE lit over its
   door. Every room is a room: a double bed (the isles' bed registry: you can
   lie in it), a nightstand and its lamp, the TV on its cabinet, a table and
   chair by the window, a bathroom behind its own partition. Every door is
   shut and locked; the one the office lets is a real door on its hinge
   (world/island_lodging.js opens it for the guest who paid).
     b.motel = { rooms: [{ n, k, i, local {x0,x1,z0,z1}, y, box {minX..maxZ,
       y0, y1}, bed {x, z}, door (the let room: { pivot, col, y0, y1, open,
       t, at, inside }) | null, at {x, y, z} (outside it) }], rent (index),
       office { local {x0..z1}, door {x, y, z} } }
     b.interior is the office (the front desk goes in it).

   THE USED CAR LOT. An asphalt forecourt with painted bays and a kerb round
   it, dropped at the gate off the street: the display row along the front
   nose to the street, the aisle behind it to the gate, the back row nose to
   the aisle (the cars' windscreen cards are world/island_dealers.js's), the
   sales cabin in the back corner on its paved step with two customer bays
   beside it, the name on a pole sign at the gate, flags along the kerb with
   bunting strung between them and back to the posts at the rear.
     b.carlot = { spots [the car spots], cabin { local, door {x, y, z} },
       rows { display, back, customer }, aisle { z0, z1 }, gate { x0, x1 } }
     b.interior is the cabin.

   API: CBZ.islandLots.build(l, ctx) -> site record (or null)
     ctx: { root, makeCar(x, z, yaw, color) -> spot, furnish(name, host, x,
            y, z, yaw, o) (the arena's: building-local, beds kept),
            addGlass(group, lx, ly, lz, w, h, d, ox, oz, gy) }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  if (!window.THREE) return;
  const THREE = window.THREE;

  function h01(x, z, s) {
    if (CBZ.hash01) return CBZ.hash01(x, z, s);
    const v = Math.sin(x * 12.9898 + z * 78.233 + s * 0.123) * 43758.5453;
    return v - Math.floor(v);
  }
  function pick(a, x, z, s) { return a[(h01(x, z, s) * a.length) | 0]; }

  function siteOf(l, ctx, kind, h, storeys, color, roofHex) {
    const gy = l.gy != null ? l.gy : (l.gyHint || 0);
    const grp = new THREE.Group();
    grp.position.set(l.x, gy, l.z);
    grp.rotation.y = l.yaw || 0;
    grp.name = "island-" + kind;
    ctx.root.add(grp);
    const quarter = Math.abs(Math.round(Math.sin(l.yaw || 0))) === 1;
    return {
      group: grp, ox: l.x, oz: l.z, gy: gy, x: l.x, z: l.z,
      w: quarter ? l.d : l.w, d: quarter ? l.w : l.d, lw: l.w, ld: l.d, rotY: l.yaw || 0,
      h: h, storeys: storeys, kind: kind, colliders: [], fallen: false, color: color, roofHex: roofHex,
      roofY: gy + h,
    };
  }
  // what of a site stands up, for the island's far form (world/archipelago.js)
  function farBox(K, b, x0, x1, z0, z1, top) {
    const a = K.lw(x0, z0), c = K.lw(x1, z1);
    return { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z), y1: b.gy + top };
  }
  // a pane of the island's glass (the arena's addGlass) at a building-local
  // spot: placed in world axes on the root, so a quarter turn swaps its size
  function pane(ctx, b, K, lx, ly, lz, w, h, d) {
    if (!ctx.addGlass) { K.lbox(lx, ly, lz, w, h, d, 0x9fb4bf, { glass: true }); return; }
    const c = K.lw(lx, lz);
    const q = Math.abs(Math.round(Math.sin(b.rotY || 0))) === 1;
    ctx.addGlass(ctx.root, c.x, b.gy + ly, c.z, q ? d : w, h, q ? w : d, 0, 0, 0, null);
  }
  // a wall along local x at z (thickness t), from x0 to x1 and y0 to y1,
  // with rectangular holes [{x0, x1, y0, y1}] cut through it
  function wallX(K, x0, x1, z, t, y0, y1, holes, col, o) {
    const xs = [x0, x1];
    for (const hl of holes) { xs.push(Math.max(x0, hl.x0), Math.min(x1, hl.x1)); }
    xs.sort(function (a, b) { return a - b; });
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i], c = xs[i + 1];
      if (c - a < 0.005) continue;
      const mid = (a + c) / 2;
      // the spans of y that are solid over this column
      let ys = [[y0, y1]];
      for (const hl of holes) {
        if (mid <= hl.x0 || mid >= hl.x1) continue;
        const next = [];
        for (const s of ys) {
          if (hl.y1 <= s[0] || hl.y0 >= s[1]) { next.push(s); continue; }
          if (hl.y0 > s[0]) next.push([s[0], hl.y0]);
          if (hl.y1 < s[1]) next.push([hl.y1, s[1]]);
        }
        ys = next;
      }
      for (const s of ys) if (s[1] - s[0] > 0.005) K.lbox(mid, (s[0] + s[1]) / 2, z, c - a, s[1] - s[0], t, col, o);
    }
  }

  /* ======================================================================
     THE MOTEL
     ====================================================================== */
  const WALLS = [0xeadfc6, 0xe9d2ad, 0xd8e1dc, 0xf1e6d2, 0xe6cfc1];
  const TRIMS = [0x2f6f73, 0x8a2f2f, 0x2c4a6e, 0x5d7f35, 0x9a6a2a];
  function* motel(l, ctx) {
    const m = l.motel;
    if (!m || !CBZ.islandFit) return null;
    const W = l.w, D = l.d;
    const T = 0.2, FY0 = 0.15, FH = 3.0, f1 = FY0 + FH, roofY = FY0 + 2 * FH, OH = 3.5;
    const zf = -D / 2, zb0 = zf + m.parkD, zr0 = zb0 + m.galleryD, zb1 = D / 2;
    const xo0 = -W / 2, xr0 = xo0 + m.officeW, xr1 = xr0 + m.rooms * m.roomW, xe = W / 2;
    const WALL = pick(WALLS, l.x, l.z, 0x3e1), TRIM = pick(TRIMS, l.x, l.z, 0x3e2);
    const SLAB = 0xa19d95, ROOF = 0x5f5b55, RAIL = 0xf0efea, CARPET = pick([0x5b4a43, 0x3f4b57, 0x6a5440], l.x, l.z, 0x3e3), TILE = 0xd7d3ca;
    const b = siteOf(l, ctx, "motel", roofY + 0.3, 2, WALL, ROOF);
    const K = CBZ.islandFit.kit(b, { parent: ctx.root, rooms: false, raw: true, los: true, cast: true, name: "motel" });
    const S = { solid: true };
    const WS = { solid: true, noBreach: false };

    // ---- the slab the whole block stands on (the gallery's ground walk too)
    K.lbox((xo0 + xe) / 2, (FY0 - 0.5) / 2, (zb0 + zb1) / 2, xe - xo0, FY0 + 0.5, zb1 - zb0, SLAB, { plat: true });
    // the kerb of the walk along the car park
    K.lbox((xo0 + xe) / 2, FY0 - 0.06, zb0 + 0.06, xe - xo0, 0.14, 0.14, 0xc9c5bb);

    if (late()) yield 0;
    // ---- THE OFFICE (single storey, glass to the car park) --------------
    K.lbox(xo0 + T / 2, OH / 2, (zb0 + zb1) / 2, T, OH, zb1 - zb0, WALL, WS);
    K.lbox((xo0 + xr0) / 2, OH / 2, zb1 - T / 2, xr0 - xo0, OH, T, WALL, WS);
    // its east wall: under the gallery, and the rooms' end wall behind
    K.lbox(xr0, OH / 2, (zb0 + zr0) / 2, T, OH, zr0 - zb0, WALL, WS);
    const dx0 = xr0 - 1.65, dx1 = xr0 - 0.65, gx0 = xo0 + 0.3, gx1 = xr0 - 1.85;
    wallX(K, xo0, xr0 - T / 2, zb0 + T / 2, T, 0, OH,
      [{ x0: gx0, x1: gx1, y0: FY0 + 0.45, y1: FY0 + 2.45 }, { x0: dx0, x1: dx1, y0: 0, y1: FY0 + 2.15 }], WALL, WS);
    pane(ctx, b, K, (gx0 + gx1) / 2, FY0 + 1.45, zb0 + T / 2, gx1 - gx0, 2.0, 0.04);
    // the office door, glass in a dark frame, standing open into the office
    K.lbox(dx0 + 0.03, FY0 + 1.05, zb0 + T + 0.48, 0.05, 2.1, 0.92, 0x2a2e33);
    // its roof, overhanging the walk, a fascia in the trim colour
    K.lbox((xo0 + xr0) / 2, OH + 0.12, (zb0 + zb1) / 2 - 0.3, xr0 - xo0 + 0.3, 0.24, zb1 - zb0 + 0.6, ROOF, S);
    K.lbox((xo0 + xr0) / 2, OH + 0.12, zb0 - 0.62, xr0 - xo0 + 0.32, 0.36, 0.06, TRIM);
    // inside: a tiled floor, a ceiling light
    K.lbox((xo0 + xr0) / 2, FY0 + 0.006, (zb0 + zb1) / 2, xr0 - xo0 - 2 * T, 0.012, zb1 - zb0 - 2 * T, TILE);
    K.lbox((xo0 + xr0) / 2, OH - 0.04, (zb0 + zb1) / 2, 0.6, 0.04, 0.6, 0xf6efe0, { glow: true });

    if (late()) yield 0;
    // ---- THE ROOMS BLOCK -------------------------------------------------
    K.lbox((xr0 + xr1) / 2, roofY / 2, zb1 - T / 2, xr1 - xr0, roofY, T, WALL, WS);
    K.lbox(xr0, roofY / 2, (zr0 + zb1) / 2, T, roofY, zb1 - zr0, WALL, WS);
    K.lbox(xr1, roofY / 2, (zr0 + zb1) / 2, T, roofY, zb1 - zr0, WALL, WS);
    for (let i = 1; i < m.rooms; i++) K.lbox(xr0 + i * m.roomW, roofY / 2, (zr0 + zb1 - T) / 2, 0.15, roofY, zb1 - T - zr0, WALL, WS);
    // the first floor over the rooms and the gallery (the stair's landing beside it)
    K.lbox((xr0 + xr1) / 2, f1 - 0.125, (zb0 + zb1) / 2, xr1 - xr0, 0.25, zb1 - zb0, SLAB, { plat: true });
    K.lbox(xr1 + 0.75, f1 - 0.125, zb0 + 1.4, 1.5, 0.25, 2.8, SLAB, { plat: true });
    // the roof over the whole row, the stair and the landing
    K.lbox((xr0 + xe) / 2, roofY + 0.12, (zb0 + zb1) / 2 - 0.15, xe - xr0 + 0.3, 0.24, zb1 - zb0 + 0.7, ROOF, S);
    K.lbox((xr0 + xe) / 2, roofY + 0.1, zb0 - 0.52, xe - xr0 + 0.32, 0.4, 0.06, TRIM);

    // the fronts, a room at a time: a door and a window, both storeys
    const rooms = [];
    const rentI = 1 * m.rooms + ((h01(l.x, l.z, 0x3e4) * m.rooms) | 0);
    const DW = 0.95, DH = 2.1;
    for (let k = 0; k < 2; k++) {
      const fk = k ? f1 : FY0, ya = k ? f1 - 0.25 : 0, yb = k ? roofY : f1 - 0.25;
      for (let i = 0; i < m.rooms; i++) {
        if (late()) yield 0;
        const rx0 = xr0 + i * m.roomW, rx1 = rx0 + m.roomW;
        const d0 = rx0 + 0.35, d1 = d0 + DW, w0 = rx0 + 1.85, w1 = rx1 - 0.45;
        wallX(K, rx0 + (i === 0 ? T / 2 : 0.075), rx1 - (i === m.rooms - 1 ? T / 2 : 0.075), zr0 + T / 2, T, ya, yb,
          [{ x0: d0, x1: d1, y0: ya - 1, y1: fk + DH }, { x0: w0, x1: w1, y0: fk + 0.9, y1: fk + 2.15 }], WALL, WS);
        pane(ctx, b, K, (w0 + w1) / 2, fk + 1.525, zr0 + T / 2, w1 - w0, 1.25, 0.04);
        // the window's sill and the door's frame, in the trim colour
        K.lbox((w0 + w1) / 2, fk + 0.87, zr0 - 0.04, w1 - w0 + 0.12, 0.06, 0.1, TRIM);
        K.lbox(d0 - 0.04, fk + DH / 2, zr0 - 0.02, 0.08, DH, 0.06, TRIM);
        K.lbox(d1 + 0.04, fk + DH / 2, zr0 - 0.02, 0.08, DH, 0.06, TRIM);
        K.lbox((d0 + d1) / 2, fk + DH + 0.04, zr0 - 0.02, DW + 0.16, 0.08, 0.06, TRIM);
        const n = (k + 1) * 100 + i + 1, idx = k * m.rooms + i;
        const rz0 = zr0 + T, rz1 = zb1 - T, ix0 = rx0 + 0.075, ix1 = rx1 - 0.075;
        const at = K.lw((d0 + d1) / 2, zr0 - 0.6), inside = K.lw((d0 + d1) / 2, zr0 + T + 0.6);
        const rec = { n: n, k: k, i: i, local: { x0: ix0, x1: ix1, z0: rz0, z1: rz1 }, y: b.gy + fk, door: null,
          at: { x: at.x, y: b.gy + fk + 1.2, z: at.z } };
        const a0 = K.lw(ix0, rz0), a1 = K.lw(ix1, rz1);
        rec.box = { minX: Math.min(a0.x, a1.x), maxX: Math.max(a0.x, a1.x), minZ: Math.min(a0.z, a1.z), maxZ: Math.max(a0.z, a1.z),
          y0: b.gy + fk - 0.2, y1: b.gy + fk + FH - 0.3 };
        if (idx === rentI) {
          // THE LET ROOM'S DOOR: a leaf on its hinge, shut and solid until the
          // office lets you the room (world/island_lodging.js doorSet)
          const mat = new THREE.MeshLambertMaterial({ color: TRIM });
          mat.name = "island-motel-door";
          if (CBZ.islandRoomLight) CBZ.islandRoomLight(mat, false);
          const pivot = new THREE.Group();
          pivot.position.set(d0, fk, zr0 + T / 2);
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(DW - 0.02, DH - 0.02, 0.05), mat);
          leaf.position.set((DW - 0.02) / 2, (DH - 0.02) / 2, 0);
          leaf.castShadow = true; leaf.receiveShadow = true;
          pivot.add(leaf);
          const knob = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.12), new THREE.MeshLambertMaterial({ color: 0xb08d4a }));
          knob.position.set(DW - 0.14, 1.0, 0);
          pivot.add(knob);
          b.group.add(pivot);
          const col = K.lbox((d0 + d1) / 2, fk + DH / 2, zr0 + T / 2, DW, DH, T + 0.04, 0, { solid: true, noVis: true });
          rec.door = { pivot: pivot, col: col, y0: col.y0, y1: col.y1, open: false, t: 0,
            at: rec.at, inside: { x: inside.x, y: b.gy + fk + 1.2, z: inside.z } };
        } else {
          // every other door: shut and locked
          K.lbox((d0 + d1) / 2, fk + DH / 2, zr0 + T / 2, DW - 0.02, DH - 0.02, 0.05, TRIM, { solid: true, y0: b.gy + fk, y1: b.gy + fk + DH });
          K.lbox(d1 - 0.14, fk + 1.0, zr0 + T / 2 - 0.05, 0.08, 0.04, 0.1, 0xb08d4a);
        }
        // the room's number over its door
        K.lbox((d0 + d1) / 2, fk + DH + 0.22, zr0 - 0.015, 0.34, 0.14, 0.02, 0xb08d4a);
        rooms.push(rec);
        roomInside(ctx, K, rec, fk, ix0, ix1, rz0, rz1, d0, d1, CARPET, WALL);
      }
    }

    if (late()) yield 0;
    // ---- THE GALLERY: posts, the upper deck's rail --------------------
    for (let i = 0; i <= m.rooms; i++) K.lbox(xr0 + i * m.roomW, roofY / 2, zb0 + 0.12, 0.18, roofY, 0.18, RAIL, S);
    K.lbox(xr1 + 1.45, roofY / 2, zb0 + 0.12, 0.18, roofY, 0.18, RAIL, S);
    const rl0 = xr0 + 0.1, rl1 = xr1 + 1.5;
    K.lbox((rl0 + rl1) / 2, f1 + 1.0, zb0 + 0.08, rl1 - rl0, 0.06, 0.08, RAIL);
    K.lbox((rl0 + rl1) / 2, f1 + 0.5, zb0 + 0.08, rl1 - rl0, 0.04, 0.05, RAIL);
    for (let x = rl0 + 0.25; x < rl1 - 0.1; x += 0.5) K.lbox(x, f1 + 0.5, zb0 + 0.08, 0.035, 1.0, 0.035, RAIL);
    K.lbox((rl0 + rl1) / 2, f1 + 0.55, zb0 + 0.08, rl1 - rl0, 1.1, 0.1, 0, { solid: true, noVis: true });
    // the landing's open side
    K.lbox(xr1 + 1.52, f1 + 1.0, zb0 + 1.4, 0.06, 0.06, 2.8, RAIL);
    K.lbox(xr1 + 1.52, f1 + 0.55, zb0 + 1.4, 0.1, 1.1, 2.8, 0, { solid: true, noVis: true });
    for (let z = zb0 + 0.4; z < zb0 + 2.8; z += 0.5) K.lbox(xr1 + 1.52, f1 + 0.5, z, 0.035, 1.0, 0.035, RAIL);

    if (late()) yield 0;
    // ---- THE STAIR: a straight flight down the end, up to the landing ----
    const n = 17, rise = (f1 - FY0) / n, go = 0.27;
    const xL = xr1 + 0.78, zt = zb0 + 2.8, zB = zt + n * go;
    if (CBZ.stairs && CBZ.stairs.flight) {
      const bw = K.lw(xL, zB), tw = K.lw(xL, zt);
      CBZ.stairs.flight({ bottom: { x: bw.x, y: b.gy + FY0, z: bw.z }, top: { x: tw.x, y: b.gy + f1, z: tw.z },
        // (no AI link: the stairs registry keeps links past an island's
        // life unless their owner is one of its buildings)
        width: 1.1, overlap: 0.3, steps: n, underside: true, plats: [], cols: b.colliders, owner: b.group, link: false });
    }
    for (let i = 0; i < n; i++) {
      const yt = FY0 + (i + 1) * rise, zc = zB - (i + 0.5) * go;
      K.lbox(xL, yt - 0.03, zc, 1.16, 0.06, go + 0.02, 0x8f8b84);
      K.lbox(xL, yt - rise / 2 - 0.03, zB - i * go - 0.02, 1.16, rise - 0.06, 0.03, 0x6d6a65);
    }
    // the stringers (stepped), the rail on the open side
    for (let i = 0; i < n; i += 3) {
      const y0 = FY0 + i * rise, z1 = zB - i * go, z0 = Math.max(zt, z1 - 3 * go);
      K.lbox(xL + 0.62, y0 + 0.5 + 1.5 * rise, (z0 + z1) / 2, 0.06, 1.0 + 3 * rise, z1 - z0, 0, { solid: true, noVis: true });
      K.lbox(xL + 0.62, y0 + 1.0 + 1.5 * rise, (z0 + z1) / 2, 0.05, 0.05, z1 - z0, RAIL);
      K.lbox(xL + 0.62, y0 + 0.5 + rise, z1 - 0.05, 0.04, 1.0, 0.04, RAIL);
      K.lbox(xL + 0.6, y0 + 0.12, (z0 + z1) / 2, 0.06, 0.24 + 3 * rise, z1 - z0, 0x6d6a65);
    }

    if (late()) yield 0;
    // ---- THE OFFICE'S SIGN, lit over its door ----------------------------
    const T0 = CBZ.islandFit.text(["OFFICE"], { bg: "#1d2a36", fg: "#ffe6a8", w: 256, h: 64 });
    if (T0) CBZ.islandFit.panel(b, ctx.root, (dx0 + dx1) / 2, FY0 + 2.75, zb0 - 0.66, 1.5, 0.38, Math.PI, T0, true);

    yield* K.flushSteps();
    b.colliders.push.apply(b.colliders, K.cols);
    b.floorTop = b.gy + FY0;
    b.interior = {
      kind: "motel", x0: xo0 + T, x1: xr0 - T / 2, z0: zb0 + T, z1: zb1 - T,
      keepOut: [{ x0: dx0 - 0.4, x1: xr0 - T / 2, z0: zb0 + T, z1: zb0 + T + 1.7, why: "door" }],
      covers: [], furn: [], fyOf: [FY0, FH, FY0],
    };
    b.far = [farBox(K, b, xr0, xe, zb0, zb1, roofY + 0.24), farBox(K, b, xo0, xr0, zb0, zb1, OH + 0.24)];
    const od = K.lw((dx0 + dx1) / 2, zb0 - 0.6);
    b.motel = { rooms: rooms, rent: rentI,
      office: { local: { x0: xo0 + T, x1: xr0 - T / 2, z0: zb0 + T, z1: zb1 - T }, door: { x: od.x, y: b.gy + FY0, z: od.z } } };
    return b;
  }
  // one room's furniture (the arena's furnish: its bed is kept for the isles'
  // bed registry and turned through the building with the rest)
  function roomInside(ctx, K, rec, fk, x0, x1, z0, z1, d0, d1, CARPET, WALL) {
    const host = function (x, y, z, w, h, d, col, o) { return K.lbox(x, y, z, w, h, d, col, o); };
    const F = ctx.furnish;
    K.lbox((x0 + x1) / 2, fk + 0.006, (z0 + z1) / 2, x1 - x0, 0.012, z1 - z0, CARPET);
    // the bathroom across the back, its door open
    const bz = z1 - 2.0, bdx0 = x0 + 0.25, bdx1 = bdx0 + 0.75;
    const H = 2.75;
    K.lbox((bdx1 + x1) / 2, fk + H / 2, bz, x1 - bdx1, H, 0.1, 0xe2e0da, { solid: true });
    K.lbox((x0 + bdx0) / 2, fk + H / 2, bz, bdx0 - x0, H, 0.1, 0xe2e0da, { solid: true });
    K.lbox((bdx0 + bdx1) / 2, fk + 2.1 + (H - 2.1) / 2, bz, 0.75, H - 2.1, 0.1, 0xe2e0da);
    K.lbox(bdx1 - 0.02, fk + 1.02, bz + 0.38, 0.04, 2.0, 0.72, 0xd9d4ca);
    K.lbox((x0 + x1) / 2, fk + 0.008, (bz + z1) / 2, x1 - x0, 0.014, z1 - bz - 0.06, 0xd9dcd8);
    K.lbox(x1 - 0.35, fk + 0.2, z1 - 0.32, 0.38, 0.4, 0.5, 0xf2f2ef, { solid: true });
    K.lbox(x1 - 0.35, fk + 0.62, z1 - 0.1, 0.42, 0.42, 0.16, 0xf2f2ef);
    K.lbox(x0 + 1.6, fk + 0.84, z1 - 0.26, 0.5, 0.1, 0.42, 0xf2f2ef);
    K.lbox(x0 + 1.6, fk + 0.4, z1 - 0.28, 0.16, 0.8, 0.16, 0xf2f2ef);
    K.lbox(x0 + 1.6, fk + 1.45, z1 - 0.02, 0.55, 0.7, 0.02, 0xb9c4c9);
    K.lbox(x0 + 0.55, fk + 0.05, z1 - 0.5, 0.9, 0.1, 0.9, 0xeeeeea);
    // the bed, its head to the side wall, in the middle of the room
    const bzc = (z0 + bz) / 2 + 0.25, BL = 2.0;
    if (F) F("bed", host, x1 - BL / 2 - 0.06, fk, bzc, Math.PI / 2, { len: BL, wide: 1.5, tone: { cloth: 0x3b4a5c, wood: 0x3a2b1e, frame: 0x2e2620 } });
    rec.bed = K.lw(x1 - BL / 2 - 0.06, bzc);
    // the nightstand and its lamp, toward the window
    const nz = bzc - 0.75 - 0.3;
    K.lbox(x1 - 0.26, fk + 0.27, nz, 0.44, 0.54, 0.4, 0x4a3324, { solid: true, noStep: true });
    K.lbox(x1 - 0.26, fk + 0.72, nz, 0.03, 0.3, 0.03, 0x3a3a3a);
    K.lbox(x1 - 0.26, fk + 0.92, nz, 0.24, 0.2, 0.24, 0xf3dcae, { glow: true });
    // the TV on its cabinet against the other wall, facing the bed
    K.lbox(x0 + 0.24, fk + 0.25, bzc, 0.45, 0.5, 1.2, 0x3b2c22, { solid: true, noStep: true });
    K.lbox(x0 + 0.08, fk + 1.15, bzc, 0.05, 0.6, 1.0, 0x0e1013);
    K.tv(x0 + 0.106, fk + 1.15, bzc, Math.PI / 2, 0.97, 0.57, "motel");
    // a table and a chair by the window
    if (F) {
      F("table", host, x1 - 0.65, fk, z0 + 0.85, 0, { len: 0.8, deep: 0.7, seats: 0, tone: { wood: 0x6f5139 } });
      F("chair", host, x1 - 1.45, fk, z0 + 0.85, Math.PI / 2, { tone: { cloth: 0x7a3b2e, wood: 0x4a3324 } });
    }
    // the light in the room
    K.lbox((x0 + x1) / 2, fk + H - 0.03, (z0 + bz) / 2, 0.4, 0.04, 0.4, 0xf6efe0, { glow: true });
  }

  /* ======================================================================
     THE USED CAR LOT
     Laid out the way a used car lot is (building-local: the street on -z,
     the way in off the street at one end, the plan's l.entry, where the
     footway drops to a crossing; u below runs along the street from that end):
       the display row  along the front, every car nose to the street on the
                        painted display line, a wheel stop at the head of
                        its bay
       the aisle        6.5 m of asphalt behind it, from the way in to the far
                        side: a car backs out of its bay into it and drives
                        out along it to the gate
       the back row     the same bays, nose to the aisle
       the cabin        the sales office in the back corner on its own paved
                        step (the salesman's post is in front of its door),
                        two customer bays marked beside it
     The surface is the island's car-park asphalt (its texture and tone:
     world/island_dressing.js), white bay lines, a concrete kerb round it
     dropped at the gate, a concrete apron over the verge to the footway.
     The name on a pole sign at the gate; flags along the kerb with bunting
     between them and back over the stock to the rear posts.
     ====================================================================== */
  const USED = ["Kotori Sprout", "Kotori Pip", "Bison Vista", "Bison Hauler", "Bison Rampart", "Bison Frontier", "Kotori Kaze", "Metro Cab"];
  const FADED = [0xb9b2a6, 0x8c8f8a, 0x6f7f8c, 0x9b6b5a, 0x7d8a6c, 0xc8c2ad, 0x5f6670, 0xa89a7e, 0x7b6d8a, 0xd2cbbb];
  // linear colours (colour management is off: these go to the shader as typed)
  const ASPH = [0.055, 0.055, 0.058], LINE = [0.55, 0.55, 0.52], LINE_Y = [0.62, 0.48, 0.09];
  // the island's asphalt: the car parks' texture, its mean taken out so the
  // vertex colour is the tone (world/island_dressing.js lam)
  function asphaltMat() {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    const maps = CBZ.surfaceMaps ? CBZ.surfaceMaps("asphalt", { repeat: 1 }) : null;
    if (maps && maps.map) {
      m.map = maps.map;
      const mn = CBZ.surfaceMapMean ? CBZ.surfaceMapMean(maps.map) : [1, 1, 1];
      m.color.setRGB(1 / Math.max(0.02, mn[0]), 1 / Math.max(0.02, mn[1]), 1 / Math.max(0.02, mn[2]));
    }
    m.name = "island-carlot-asphalt";
    return m;
  }
  // the asphalt and its paint as one mesh: flat quads over the slab, world
  // uv at 4 m a tile (as the car parks), paint 8 mm proud of the asphalt
  function lotSurface(K, b) {
    const p = [], n = [], c = [], uv = [], ix = [];
    return {
      quad: function (x0, x1, z0, z1, y, rgb) {
        if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
        const q = [K.lw(x0, z0), K.lw(x1, z0), K.lw(x1, z1), K.lw(x0, z1)];
        // wound to face the sky whichever way the lot is turned
        const ax = q[1].x - q[0].x, az = q[1].z - q[0].z, bx = q[2].x - q[0].x, bz = q[2].z - q[0].z;
        if (az * bx - ax * bz < 0) { const t = q[1]; q[1] = q[3]; q[3] = t; }
        const base = p.length / 3;
        for (const v of q) { p.push(v.x - b.ox, y, v.z - b.oz); n.push(0, 1, 0); c.push(rgb[0], rgb[1], rgb[2]); uv.push(v.x / 4, v.z / 4); }
        ix.push(base, base + 1, base + 2, base, base + 2, base + 3);
      },
      flush: function (parent) {
        if (!ix.length) return null;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
        g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(ix);
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, asphaltMat());
        m.position.set(b.ox, b.gy, b.oz);
        m.receiveShadow = true;
        m.name = "island-carlot-asphalt";
        m.matrixAutoUpdate = false; m.updateMatrix();
        parent.add(m);
        return m;
      },
    };
  }
  // a rect minus some rects: the solid pieces (columns between the hole
  // edges, each cut by the holes over it)
  function rectMinus(x0, x1, z0, z1, holes) {
    const xs = [x0, x1];
    for (const h of holes) { if (h.x0 > x0 && h.x0 < x1) xs.push(h.x0); if (h.x1 > x0 && h.x1 < x1) xs.push(h.x1); }
    xs.sort(function (a, b) { return a - b; });
    const out = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i], e = xs[i + 1], mid = (a + e) / 2;
      if (e - a < 0.01) continue;
      let zs = [[z0, z1]];
      for (const h of holes) {
        if (mid <= h.x0 || mid >= h.x1) continue;
        const next = [];
        for (const s of zs) {
          if (h.z1 <= s[0] || h.z0 >= s[1]) { next.push(s); continue; }
          if (h.z0 > s[0]) next.push([s[0], h.z0]);
          if (h.z1 < s[1]) next.push([h.z1, s[1]]);
        }
        zs = next;
      }
      for (const s of zs) if (s[1] - s[0] > 0.01) out.push([a, e, s[0], s[1]]);
    }
    return out;
  }
  function* carlot(l, ctx) {
    if (!CBZ.islandFit) return null;
    const FIT = CBZ.islandFit;
    const W = l.w, D = l.d, zf = -D / 2, zb = D / 2, TOP = 0.08;
    const EDGE = 0x8f8b83, KERB = 0xb3afa5, PAVE = 0xa29f97;
    const b = siteOf(l, ctx, "carlot", 3.1, 1, 0xf1efe8, 0x55585c);
    const K = FIT.kit(b, { parent: ctx.root, rooms: false, raw: true, los: true, cast: true, name: "carlot" });
    const SF = lotSurface(K, b);
    // THE GATE: the plan's way in (l.entry, world) in the lot's own frame; the
    // layout runs from that end (mir turns u, along the street, into local x)
    let g0 = -W / 2 + 1, g1 = -W / 2 + 8;
    if (l.entry) {
      const a = K.F.l(l.entry.x0, l.entry.z0), e = K.F.l(l.entry.x1, l.entry.z1);
      g0 = Math.max(-W / 2, Math.min(a.x, e.x)); g1 = Math.min(W / 2, Math.max(a.x, e.x));
    }
    const mir = (g0 + g1) / 2 > 0 ? -1 : 1;
    const ex0 = Math.min(mir * g0, mir * g1), ex1 = Math.max(mir * g0, mir * g1);
    const X = function (u) { return mir * u; };
    // a box given in (u, z): centred, so only its centre turns
    const ubox = function (u, y, z, w, h, d, col, o) { return K.lbox(X(u), y, z, w, h, d, col, o); };
    // the lot line (the back of the footway) in front of the slab
    let zLine = zf - 0.5;
    if (l.lot) { const a = K.F.l(l.lot.x0, l.lot.z0), e = K.F.l(l.lot.x1, l.lot.z1); zLine = Math.min(zf, Math.min(a.z, e.z)); }

    // ---- THE SLAB, THE KERB, THE GATE -----------------------------------
    // (the walk surface is the slab's top; the asphalt mesh lies on it)
    K.lbox(0, (TOP - 0.35) / 2, 0, W, TOP + 0.35, D, 0, { plat: true, noVis: true });
    K.lbox(0, (TOP - 0.02 - 0.35) / 2, 0, W, TOP - 0.02 + 0.35, D, EDGE, { nb: true });
    const KB = 0.2, KH = 0.12;
    const kerbU = function (u0, u1, z) { if (u1 - u0 > 0.02) ubox((u0 + u1) / 2, TOP + KH / 2, z, u1 - u0, KH, KB, KERB, { nb: true }); };
    kerbU(-W / 2, ex0 - 0.45, zf + KB / 2);
    kerbU(ex1 + 0.45, W / 2, zf + KB / 2);
    kerbU(-W / 2, W / 2, zb - KB / 2);
    for (const s of [-1, 1]) ubox(s * (W / 2 - KB / 2), TOP + KH / 2, 0, KB, KH, D - 2 * KB, KERB, { nb: true });
    // the kerb dropped at the gate: its ends ramp down to the apron
    for (const e of [ex0 - 0.225, ex1 + 0.225]) ubox(e, TOP + 0.04, zf + KB / 2, 0.45, 0.05, KB, KERB, { nb: true });
    // the apron: concrete from the footway over the verge into the lot
    const apZ1 = zf + 0.9;
    ubox((ex0 + ex1) / 2, (TOP + 0.015 - 0.25) / 2, (zLine + apZ1) / 2, ex1 - ex0 + 0.9, TOP + 0.015 + 0.25, apZ1 - zLine, PAVE, { plat: true, nb: true });

    // ---- THE PLAN OF IT ----------------------------------------------------
    const BW = 2.75, BD = 5.8, AISLE = 6.5, GAP = 0.6;
    const zF0 = zf + KB + GAP, zF1 = zF0 + BD;               // the display row
    const zA0 = zF1, zA1 = zA0 + AISLE;                       // the aisle
    const zB0 = zA1, zB1 = Math.min(zB0 + BD, zb - KB - 0.6); // the back row
    const backRow = zB1 - zB0 >= 5.0;
    // the cabin, in the back corner away from the gate
    const CW = 4.6, CD = 3.4;
    const cu1 = W / 2 - KB - 0.4, cu0 = cu1 - CW, cz1 = zb - KB - 0.4, cz0 = cz1 - CD;
    // its paved step, from the aisle to the back kerb
    const padU0 = cu0 - 0.35, padU1 = W / 2 - KB, padZ0 = backRow ? zB0 : Math.min(cz0 - 2.0, zb - KB - CD - 2.0);
    // the customer bays beside it, then the back row's stock to the far side
    const cust1 = padU0 - 0.15, cust0 = cust1 - 2 * BW;
    const fu0 = ex1 + 0.2, fu1 = W / 2 - KB - 0.1;
    const nF = Math.max(0, Math.floor((fu1 - fu0) / BW));
    const fStart = (fu0 + fu1) / 2 - nF * BW / 2;
    const bu0 = -W / 2 + KB + 0.1;
    const nB = backRow ? Math.max(0, Math.min(14 - nF, Math.floor((cust0 - bu0) / BW))) : 0;
    const bStart = cust0 - nB * BW;

    // ---- THE ASPHALT AND ITS PAINT ----------------------------------------
    const holes = [
      { x0: ex0 - 0.45, x1: ex1 + 0.45, z0: zf - 1, z1: apZ1 },                // the apron
      { x0: padU0, x1: padU1 + 0.01, z0: padZ0, z1: zb },                       // the cabin's step
    ];
    for (const r of rectMinus(-W / 2 + KB, W / 2 - KB, zf + KB, zb - KB, holes)) {
      // in cells of about 2 m, a shade apart (as the car parks)
      const nx = Math.max(1, Math.round((r[1] - r[0]) / 2)), nz = Math.max(1, Math.round((r[3] - r[2]) / 2));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const u0 = r[0] + (r[1] - r[0]) * i / nx, u1 = r[0] + (r[1] - r[0]) * (i + 1) / nx;
        const z0 = r[2] + (r[3] - r[2]) * j / nz, z1 = r[2] + (r[3] - r[2]) * (j + 1) / nz;
        const v = 1 + (h01(b.ox + u0, b.oz + z0, 0x5b1) - 0.5) * 0.12;
        SF.quad(Math.min(X(u0), X(u1)), Math.max(X(u0), X(u1)), z0, z1, TOP, [ASPH[0] * v, ASPH[1] * v, ASPH[2] * v]);
      }
    }
    if (late()) yield 0;
    const PY = TOP + 0.016, LW = 0.1;
    const lineU = function (u, z0, z1, rgb) { SF.quad(Math.min(X(u - LW / 2), X(u + LW / 2)), Math.max(X(u - LW / 2), X(u + LW / 2)), z0, z1, PY, rgb || LINE); };
    const lineZ = function (u0, u1, z, rgb) { SF.quad(Math.min(X(u0), X(u1)), Math.max(X(u0), X(u1)), z - LW / 2, z + LW / 2, PY, rgb || LINE); };
    const stops = [];
    // the display row: the display line along its head, a line between bays
    if (nF) {
      lineZ(fStart, fStart + nF * BW, zF0);
      for (let i = 0; i <= nF; i++) lineU(fStart + i * BW, zF0 + LW / 2, zF1 - 0.5);
      for (let i = 0; i < nF; i++) stops.push([fStart + (i + 0.5) * BW, zF0 + 0.35]);
    }
    if (backRow) {
      if (nB) {
        lineZ(bStart, bStart + nB * BW, zB1);
        for (let i = 0; i <= nB; i++) lineU(bStart + i * BW, zB0 + 0.5, zB1 - LW / 2);
        for (let i = 0; i < nB; i++) stops.push([bStart + (i + 0.5) * BW, zB1 - 0.35]);
      }
      // the customer bays, in yellow
      lineZ(cust0, cust1, zB1, LINE_Y);
      for (let i = 0; i <= 2; i++) lineU(cust0 + i * BW, zB0 + 0.5, zB1 - LW / 2, LINE_Y);
      for (let i = 0; i < 2; i++) stops.push([cust0 + (i + 0.5) * BW, zB1 - 0.35]);
    }
    // the way in: two arrows down the gate lane, in and out
    const gu = (ex0 + ex1) / 2;
    for (const s of [-1, 1]) {
      const uc = gu + s * (ex1 - ex0) / 4, z0 = zf + 1.6, z1 = zf + 3.6;
      const tip = s > 0 ? z1 : z0;
      lineU(uc, s > 0 ? z0 : z0 + 0.12, s > 0 ? z1 - 0.12 : z1);
      SF.quad(Math.min(X(uc - 0.35), X(uc + 0.35)), Math.max(X(uc - 0.35), X(uc + 0.35)), tip - (s > 0 ? 0.12 : 0), tip + (s > 0 ? 0 : 0.12), PY, LINE);
    }
    for (const st of stops) ubox(st[0], TOP + 0.06, st[1], 1.7, 0.12, 0.15, KERB, { nb: true });
    if (late()) yield 0;

    // ---- THE CABIN, back corner ------------------------------------------
    const cx0 = Math.min(X(cu0), X(cu1)), cx1 = Math.max(X(cu0), X(cu1));
    const T = 0.15, PL = 0.22, CH = 2.8;
    const WHITE = 0xf1efe8, BLUE = 0x2c4a6e;
    // the paved step it stands on, the salesman's post in front of the door
    ubox((padU0 + padU1) / 2, (TOP + 0.06 - 0.1) / 2, (padZ0 + zb - KB) / 2, padU1 - padU0, TOP + 0.06 + 0.1, zb - KB - padZ0, PAVE, { plat: true, nb: true });
    K.lbox((cx0 + cx1) / 2, PL / 2, (cz0 + cz1) / 2, cx1 - cx0 + 0.3, PL, cz1 - cz0 + 0.3, 0x9c978d, { plat: true });
    K.lbox(cx0 + T / 2, PL + CH / 2, (cz0 + cz1) / 2, T, CH, cz1 - cz0, WHITE, { solid: true });
    K.lbox(cx1 - T / 2, PL + CH / 2, (cz0 + cz1) / 2, T, CH, cz1 - cz0, WHITE, { solid: true });
    K.lbox((cx0 + cx1) / 2, PL + CH / 2, cz1 - T / 2, cx1 - cx0, CH, T, WHITE, { solid: true });
    const dd0 = cx0 + 0.45, dd1 = dd0 + 0.9, ww0 = dd1 + 0.5, ww1 = cx1 - 0.35;
    wallX(K, cx0, cx1, cz0 + T / 2, T, PL, PL + CH, [{ x0: dd0, x1: dd1, y0: 0, y1: PL + 2.05 }, { x0: ww0, x1: ww1, y0: PL + 0.95, y1: PL + 2.05 }], WHITE, { solid: true });
    pane(ctx, b, K, (ww0 + ww1) / 2, PL + 1.5, cz0 + T / 2, ww1 - ww0, 1.1, 0.04);
    K.lbox(dd0 + 0.03, PL + 1.0, cz0 + T + 0.44, 0.05, 2.0, 0.86, BLUE);
    K.lbox((cx0 + cx1) / 2, PL + CH + 0.08, (cz0 + cz1) / 2 - 0.2, cx1 - cx0 + 0.5, 0.16, cz1 - cz0 + 0.7, 0x55585c, { solid: true });
    K.lbox((cx0 + cx1) / 2, PL + CH + 0.08, cz0 - 0.56, cx1 - cx0 + 0.52, 0.3, 0.05, BLUE);
    K.lbox((cx0 + cx1) / 2, PL + 0.006, (cz0 + cz1) / 2, cx1 - cx0 - 2 * T, 0.012, cz1 - cz0 - 2 * T, 0x7a6a58);
    K.lbox((cx0 + cx1) / 2, PL + CH - 0.04, (cz0 + cz1) / 2, 0.5, 0.04, 0.5, 0xf6efe0, { glow: true });
    const host = function (x, y, z, w, h, d, col, o) { return K.lbox(x, y, z, w, h, d, col, o); };
    if (ctx.furnish) {
      ctx.furnish("desk", host, (cx0 + cx1) / 2 + 0.6, PL, cz1 - 1.0, Math.PI, { len: 1.4, deep: 0.7 });
      ctx.furnish("chair", host, cx0 + 0.6, PL, cz1 - 0.6, Math.PI / 2, {});
    }
    const tSales = FIT.text(["SALES OFFICE"], { bg: "#2c4a6e", fg: "#ffffff", w: 256, h: 40, border: false });
    if (tSales) FIT.panel(b, ctx.root, (cx0 + cx1) / 2, PL + CH + 0.08, cz0 - 0.59, Math.min(2.6, cx1 - cx0 - 0.4), 0.26, Math.PI, tSales, false);
    if (backRow) {
      // the customer bays' sign on its post at their head
      const su = (cust0 + cust1) / 2, sz = zb - KB - 0.3;
      ubox(su, TOP + 0.95, sz, 0.06, 1.9, 0.06, 0x6f757b, { solid: true });
      const tCust = FIT.text(["CUSTOMER", "PARKING"], { bg: "#1d4f91", fg: "#ffffff", w: 128, h: 96, border: false });
      if (tCust) FIT.panel(b, ctx.root, X(su), TOP + 1.75, sz - 0.04, 0.6, 0.45, Math.PI, tCust, false);
    }

    if (late()) yield 0;
    // ---- THE NAME, on a pole sign at the gate -------------------------------
    const pu = ex1 + 0.35, pz = zf + KB / 2, PH = 4.6;
    ubox(pu, TOP + PH / 2, pz, 0.22, PH, 0.22, 0x5d646b, { solid: true });
    ubox(pu, TOP + PH + 0.55, pz, 3.7, 1.2, 0.16, 0x1b2d45);
    const nm = String(l.name || "Used Cars").toUpperCase();
    const tName = FIT.text([nm, /USED/.test(nm) ? "BUY - SELL - TRADE" : "QUALITY USED CARS"], { bg: "#123d6b", fg: "#ffffff", w: 512, h: 160, border: true });
    if (tName) {
      FIT.panel(b, ctx.root, X(pu), TOP + PH + 0.55, pz - 0.085, 3.55, 1.08, Math.PI, tName, false);
      FIT.panel(b, ctx.root, X(pu), TOP + PH + 0.55, pz + 0.085, 3.55, 1.08, 0, tName, false);
    }

    // ---- THE FLAGS AND THE BUNTING -----------------------------------------
    const poles = [];
    const pa = ex1 + 2.4, pb = W / 2 - 0.3;
    for (let i = 0; i < 5; i++) poles.push({ u: pa + i * (pb - pa) / 4, z: zf + KB / 2, h: 5.0 });
    poles.push({ u: -W / 2 + 0.3, z: zb - KB / 2, h: 3.6 }, { u: padU0 - 0.05, z: zb - KB / 2, h: 3.6 });
    for (const p of poles) {
      ubox(p.u, TOP + p.h / 2, p.z, 0.08, p.h, 0.08, 0xc9ccd0, { solid: true });
      ubox(p.u, TOP + p.h + 0.04, p.z, 0.14, 0.08, 0.14, 0xd8b34a);
    }
    const PEN = [0xd62828, 0xf7c548, 0x1d70b8, 0xf2f2f2, 0x2a9d4b];
    let pc = 0;
    function string(a, e) {
      const ya = b.gy + TOP + a.h - 0.15, ye = b.gy + TOP + e.h - 0.15;
      const A = K.lw(X(a.u), a.z), C = K.lw(X(e.u), e.z);
      const L = Math.hypot(C.x - A.x, C.z - A.z), n = Math.max(2, Math.floor(L / 0.42));
      const sag = Math.min(0.9, L * 0.06);
      const P = function (t) { return [A.x + (C.x - A.x) * t, ya + (ye - ya) * t - sag * 4 * t * (1 - t), A.z + (C.z - A.z) * t]; };
      for (let i = 0; i < n; i++) {
        const p0 = P(i / n), p1 = P((i + 0.7) / n), mid = P((i + 0.35) / n);
        const tip = [mid[0], mid[1] - 0.3, mid[2]];
        K.quad(p0, p1, tip, tip, PEN[pc++ % PEN.length]);
      }
      // the line itself
      for (let i = 0; i < n; i++) {
        const p0 = P(i / n), p1 = P((i + 1) / n);
        K.quad(p0, p1, [p1[0], p1[1] - 0.015, p1[2]], [p0[0], p0[1] - 0.015, p0[2]], 0x3a3a3a);
      }
    }
    for (let i = 0; i + 1 < 5; i++) string(poles[i], poles[i + 1]);
    string(poles[0], poles[5]); string(poles[4], poles[6]); string(poles[2], poles[5]); string(poles[2], poles[6]);

    if (late()) yield 0;
    // ---- THE STOCK: real cars, nose to the street ---------------------------
    const spots = [];
    if (ctx.makeCar) {
      const stand = function (u, z, r) {
        const c = K.lw(X(u), z);
        const spot = ctx.makeCar(c.x, c.z, l.yaw || 0, pick(FADED, c.x, c.z, 0x5a2));
        if (!spot) return;
        spot.y = b.gy + TOP + 0.045; spot.floor = true;
        spot.model = pick(USED, c.x, c.z, 0x5a1 + r);
        spot.sale = { use: "usedcars", used: true, wear: 0.55 + h01(c.x, c.z, 0x5a3) * 0.25 };
        spots.push(spot);
      };
      for (let i = 0; i < nF; i++) stand(fStart + (i + 0.5) * BW, (zF0 + zF1) / 2, 0);
      for (let i = 0; i < nB; i++) stand(bStart + (i + 0.5) * BW, (zB0 + zB1) / 2, 1);
    }

    SF.flush(ctx.root);
    yield* K.flushSteps();
    b.colliders.push.apply(b.colliders, K.cols);
    b.floorTop = b.gy + PL;
    b.interior = { kind: "carlot", x0: cx0 + T, x1: cx1 - T, z0: cz0 + T, z1: cz1 - T,
      keepOut: [{ x0: dd0 - 0.2, x1: dd1 + 0.2, z0: cz0 + T, z1: cz0 + T + 1.2, why: "door" }],
      covers: [], furn: [], fyOf: [PL] };
    b.far = [farBox(K, b, cx0, cx1, cz0, cz1, PL + CH + 0.16)];
    const cd = K.lw((dd0 + dd1) / 2, cz0 - 0.6);
    b.carlot = { spots: spots, cabin: { local: { x0: cx0, x1: cx1, z0: cz0, z1: cz1 }, door: { x: cd.x, y: b.gy + TOP, z: cd.z } },
      rows: { display: nF, back: nB, customer: backRow ? 2 : 0 }, aisle: { z0: zA0, z1: zA1 }, gate: { x0: Math.min(X(ex0), X(ex1)), x1: Math.max(X(ex0), X(ex1)) } };
    return b;
  }

  // (steps: the same build as a generator on the island build's slice clock,
  // world/disaster_arena.js; build runs it to the end)
  function late() { return !!(CBZ.sliceLate && CBZ.sliceLate()); }
  function* steps(l, ctx) {
    if (!l || !ctx || !ctx.root) return null;
    try {
      if (l.kind === "motel") return yield* motel(l, ctx);
      if (l.kind === "carlot") return yield* carlot(l, ctx);
    } catch (e) { console.error("[island lots " + l.kind + "]", e); }
    return null;
  }
  function build(l, ctx) {
    const it = steps(l, ctx);
    let r = it.next();
    while (!r.done) r = it.next();
    return r.value;
  }
  CBZ.islandLots = { build: build, steps: steps };
})();
