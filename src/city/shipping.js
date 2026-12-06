/* ============================================================
   city/shipping.js — A CONTAINER TERMINAL HAS A SHIP AT IT.

   WHAT WAS WRONG. Kingsport's container terminal (kingsport_docks.js) has a
   450 m quay, four ship-to-shore gantry cranes with their booms out over the
   water and a yard of stacked boxes, and nothing alongside: four cranes
   reaching out over open harbour water, working nothing.

   WHAT THIS IS. A container ship moored under the cranes, square to the
   quay line the docks are built on (read off the same coast, harbourKit.shore),
   fenders off the face:
     - the hull lofted from sections: a parallel midbody with a bilge, a
       flared bow raked forward over a stem, a transom stern with its
       overhang, a red boot-top at the waterline and the dark topsides above,
       the forecastle and its breakwater, the hatch coamings on deck;
     - the deckhouse aft: eight decks of cabins with their window bands, the
       bridge across the full beam with its wings and wheelhouse windows, a
       mast on top, the funnel with its band, the free-fall lifeboat on its
       ramp at the stern;
     - the cargo: forty-foot boxes in bays down the deck, thirteen rows
       across, stacked to uneven heights the way a part-loaded ship sits, each
       a ribbed box (the corrugation, the door end) in container colours.
   The hull and the deckhouse are one vertex-coloured mesh, the boxes one
   InstancedMesh (near: ribbed; far, past FAR_D: a plain box), a THREE.LOD,
   so the whole ship is three draw calls. Solid: the hull's footprint is a
   collider. Landmass order 45, after the docks (44).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.addLandmass) return;

  function lin(hex) {
    const f = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
  }
  const h01 = function (a, b, s) {
    if (CBZ.hash01) return CBZ.hash01(a, b, s);
    const v = Math.sin(a * 12.9898 + b * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v);
  };

  const L = 232, B = 32.2, DECK = 8.6, DRAFT = 6;   // drawn below the waterline only this far
  const ZB = 70, ZS = -75, ZF = L / 2, ZA = -L / 2;  // bow and stern blocks start; ends
  const C = {
    top: lin(0x1d2b3d), boot: lin(0x7a1d18), deck: lin(0x5f6560), coam: lin(0x6f7570), white: lin(0xdfe1de),
    glass: lin(0x1a2430), dark: lin(0x202326), funnel: lin(0x2a3a52), band: lin(0xd8d2c4), orange: lin(0xe0631c),
    rail: lin(0xc9cbc7),
  };
  // half-width of the hull at height y (from -DRAFT to DECK) and station z
  function hw(y, z) {
    const f = Math.max(0, Math.min(1, (y + DRAFT) / (DECK + DRAFT)));     // 0 at the cut, 1 at the deck
    const mid = B / 2 - (1 - Math.min(1, f * 4)) * 1.4;                   // the bilge
    if (z > ZB) {
      const t = Math.min(1, (z - ZB) / (ZF - ZB));
      const flare = 0.6 + 0.4 * f;                                        // the bow flares out toward the deck
      return Math.max(0.25, mid * (1 - Math.pow(t, 1.6 + (1 - f) * 0.9)) * (flare + (1 - flare) * (1 - t)));
    }
    if (z < ZS) {
      const t = Math.min(1, (ZS - z) / (ZS - ZA));
      return Math.max(0.5, mid * (1 - t * (0.12 + (1 - f) * 0.6)));
    }
    return mid;
  }
  // where the hull ends at height y: the stem rakes forward, the stern overhangs
  function zEnd(y, sgn) {
    const f = Math.max(0, Math.min(1, (y + DRAFT) / (DECK + DRAFT)));
    return sgn > 0 ? ZF - 9 + 9 * f : ZA + 11 * Math.max(0, 1 - f * 1.6);
  }
  const YS = [-DRAFT, -3, -0.6, 1.0, 4.5, DECK];       // section heights (the boot-top ends at 1.0)
  function hullMesh(M) {
    // stations along the length: dense in the bow and stern blocks
    const zs = [];
    for (let i = 0; i <= 8; i++) zs.push({ k: -1, t: i / 8 });                 // stern block, t 1 -> 0 (end -> ZS)
    zs.push({ z: -40 }, { z: 0 }, { z: 40 });
    for (let i = 0; i <= 10; i++) zs.push({ k: 1, t: i / 10 });                // bow block, ZB -> end
    const ring = function (st, side) {
      return YS.map(function (y) {
        let z;
        if (st.k === -1) z = zEnd(y, -1) + (ZS - zEnd(y, -1)) * st.t;
        else if (st.k === 1) z = ZB + (zEnd(y, 1) - ZB) * st.t;
        else z = st.z;
        return [side * hw(y, z), y, z];
      });
    };
    const order = zs;                                                        // stern end -> ... -> bow end
    const colOf = function (k) { return YS[k + 1] <= 1.0 ? C.boot : C.top; };
    for (const side of [-1, 1]) for (let i = 0; i + 1 < order.length; i++) M.band(ring(order[i], side), ring(order[i + 1], side), colOf);
    // (the boot-top: the bands under 1.0 m are red, the topsides above dark)
    // the deck, strip by strip across the deck-edge outline; the transom face above the water
    const edge = [];
    for (const st of order) edge.push(ring(st, 1)[YS.length - 1]);
    for (let i = 0; i + 1 < edge.length; i++) {
      const a = edge[i], b = edge[i + 1];
      M.quad([-a[0], DECK, a[2]], [a[0], DECK, a[2]], [b[0], DECK, b[2]], [-b[0], DECK, b[2]], C.deck);
    }
    const sR = ring(order[0], 1), sL = ring(order[0], -1);
    for (let k = 2; k < YS.length - 1; k++) M.face([sL[k], sR[k], sR[k + 1], sL[k + 1]], C.top);
    // the forecastle: a raised deck over the bow with its breakwater, a bulwark round it
    const fz0 = ZF - 26;
    const fwd = function (z) { return hw(DECK, z) - 0.2; };
    for (let z = fz0; z < ZF - 2; z += 4) {
      const z1 = Math.min(z + 4, ZF - 2), w0 = fwd(z), w1 = fwd(z1);
      M.quad([-w0, DECK + 2.6, z], [w0, DECK + 2.6, z], [w1, DECK + 2.6, z1], [-w1, DECK + 2.6, z1], C.deck);
      for (const s of [-1, 1]) M.quad([s * w0, DECK, z], [s * w1, DECK, z1], [s * w1, DECK + 3.6, z1], [s * w0, DECK + 3.6, z], C.top);
    }
    M.quad([-fwd(fz0), DECK, fz0], [fwd(fz0), DECK, fz0], [fwd(fz0), DECK + 2.6, fz0], [-fwd(fz0), DECK + 2.6, fz0], C.white);
    // the breakwater: a V of plate forward of the first bay
    for (const s of [-1, 1]) M.quad([0, DECK, fz0 - 4], [s * (B / 2 - 2), DECK, fz0 - 9], [s * (B / 2 - 2), DECK + 4.2, fz0 - 9], [0, DECK + 4.2, fz0 - 4], C.white);
    // the hatch coamings under the bays
    for (const bz of BAYS) M.box(-B / 2 + 1.6, B / 2 - 1.6, DECK, DECK + 1.3, bz - 6.3, bz + 6.3, C.coam);
  }
  // the deckhouse, the bridge, the funnel, the lifeboat
  const HZ0 = -86, HZ1 = -72;
  function houseMesh(M) {
    const W = 11, TIER = 2.9, N = 8, y0 = DECK;
    for (let i = 0; i < N; i++) {
      const ya = y0 + i * TIER, yb = ya + TIER;
      M.box(-W, W, ya, ya + 1.5, HZ0, HZ1, C.white, i ? "b" : "");
      M.box(-W - 0.02, W + 0.02, ya + 1.5, ya + 2.5, HZ0 + 0.3, HZ1 - 0.0, C.glass, "tb");
      M.box(-W, W, ya + 2.5, yb, HZ0, HZ1, C.white, "b");
      // the deck's edge, a hair proud
      M.box(-W - 0.25, W + 0.25, yb - 0.12, yb, HZ0 - 0.25, HZ1 + 0.25, C.rail);
    }
    const yB = y0 + N * TIER;
    // the bridge: across the full beam with its wings, the wheelhouse windows facing forward
    M.box(-B / 2, B / 2, yB, yB + 0.3, HZ0 + 2, HZ1 + 1.2, C.white);
    M.box(-W, W, yB + 0.3, yB + 1.3, HZ0 + 2, HZ1, C.white, "b");
    M.box(-W - 0.02, W + 0.02, yB + 1.3, yB + 2.6, HZ0 + 2.3, HZ1 + 0.05, C.glass, "b");
    M.box(-W, W, yB + 2.6, yB + 3.1, HZ0 + 2, HZ1 + 0.6, C.white);
    for (const s of [-1, 1]) {
      M.box(Math.min(s * W, s * (B / 2)), Math.max(s * W, s * (B / 2)), yB + 0.3, yB + 1.35, HZ1 - 3, HZ1 + 1.2, C.white, "b");
      M.box(Math.min(s * (B / 2 - 3), s * (B / 2 - 0.4)), Math.max(s * (B / 2 - 3), s * (B / 2 - 0.4)), yB + 1.35, yB + 2.6, HZ1 - 2.6, HZ1 + 0.9, C.glass, "b");
      M.box(Math.min(s * W, s * (B / 2)), Math.max(s * W, s * (B / 2)), yB + 2.6, yB + 2.9, HZ1 - 3, HZ1 + 1.2, C.white);
    }
    // the mast with its radar platform
    M.box(-0.3, 0.3, yB + 3.1, yB + 9.5, HZ0 + 6, HZ0 + 6.6, C.white);
    M.box(-2.4, 2.4, yB + 7.4, yB + 7.6, HZ0 + 5.6, HZ0 + 7, C.white);
    M.box(-1.6, 1.6, yB + 7.6, yB + 7.75, HZ0 + 6.1, HZ0 + 6.5, C.dark);
    // the engine casing abaft the house (house white, four decks), the
    // funnel on it: the company colour, its band, the soot-dark top, two uptakes
    const fz0 = HZ0 - 10, fz1 = HZ0 - 1, cy = DECK + 4 * TIER, fy1 = yB + 5;
    M.box(-6.5, 6.5, DECK, cy, fz0, HZ0, C.white, "b");
    M.box(-3.6, 3.6, cy, fy1 - 3.0, fz0 + 1.2, fz1 - 1.6, C.funnel, "b");
    M.box(-3.65, 3.65, fy1 - 3.0, fy1 - 1.5, fz0 + 1.15, fz1 - 1.55, C.band);
    M.box(-3.6, 3.6, fy1 - 1.5, fy1, fz0 + 1.2, fz1 - 1.6, C.dark);
    for (const s of [-1, 1]) M.box(s * 1.3 - 0.55, s * 1.3 + 0.55, fy1, fy1 + 1.3, fz0 + 2.6, fz0 + 3.7, C.dark);
    // the free-fall lifeboat on its ramp over the stern
    M.box(-1.6, 1.6, DECK + 1.2, DECK + 3.8, ZA + 4, ZA + 12, C.orange);
    M.box(-1.8, 1.8, DECK, DECK + 1.2, ZA + 3.5, ZA + 12.5, C.rail);
    // the deck rail along both sides
    for (const s of [-1, 1]) M.box(s * (B / 2 - 0.25), s * (B / 2 - 0.15), DECK, DECK + 1.1, ZS + 2, ZB - 2, C.rail, "b");
  }

  // ---- the cargo: bays of forty-foot boxes
  const BAYS = [];
  for (let z = -59; z < ZF - 34; z += 13.6) BAYS.push(z);
  const CW = 2.44, CH = 2.59, CL = 12.19;
  function boxGeo(ribbed) {
    const M = new CBZ.railStock.Mesher(), wht = [1, 1, 1], shd = [0.78, 0.78, 0.78], doorC = [0.86, 0.86, 0.86], dk = [0.35, 0.35, 0.35];
    const x0 = -CW / 2, x1 = CW / 2, y0 = 0, y1 = CH, z0 = -CL / 2, z1 = CL / 2;
    M.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], wht);
    if (ribbed) {
      // the corrugated sides: light and shade bands, the corner posts and rails dark
      const n = 20;
      for (const s of [-1, 1]) {
        const x = s * CW / 2;
        for (let k = 0; k < n; k++) {
          const za = z0 + 0.15 + (CL - 0.3) * k / n, zb = z0 + 0.15 + (CL - 0.3) * (k + 1) / n;
          M.quad([x, y0 + 0.12, za], [x, y0 + 0.12, zb], [x, y1 - 0.1, zb], [x, y1 - 0.1, za], k % 2 ? shd : wht);
        }
        M.quad([x, y0, z0], [x, y0, z1], [x, y0 + 0.12, z1], [x, y0 + 0.12, z0], dk);
        M.quad([x, y1 - 0.1, z0], [x, y1 - 0.1, z1], [x, y1, z1], [x, y1, z0], dk);
      }
      // the door end: two leaves, their lock rods; the front end plain
      M.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], doorC);
      for (const lx of [-0.75, -0.35, 0.35, 0.75]) M.quad([lx - 0.025, y0 + 0.15, z1 + 0.01], [lx + 0.025, y0 + 0.15, z1 + 0.01], [lx + 0.025, y1 - 0.15, z1 + 0.01], [lx - 0.025, y1 - 0.15, z1 + 0.01], dk);
      M.quad([-0.01, y0 + 0.1, z1 + 0.012], [0.01, y0 + 0.1, z1 + 0.012], [0.01, y1 - 0.1, z1 + 0.012], [-0.01, y1 - 0.1, z1 + 0.012], dk);
      M.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], shd);
    } else {
      for (const s of [-1, 1]) M.quad([s * CW / 2, y0, z0], [s * CW / 2, y0, z1], [s * CW / 2, y1, z1], [s * CW / 2, y1, z0], shd);
      M.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], doorC);
      M.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], shd);
    }
    return M.geometry();
  }
  const BOXC = [0x1d3f72, 0x9b2a1f, 0x2d5a3a, 0x8a8d8f, 0xc4621d, 0xd6d6d2, 0x6b3e26, 0x2a6e74, 0xc9a227, 0x3a3f46, 0x7c1f2c, 0x2b5d8c];

  let _ships = [];
  function buildShip(root, cx, cz, yaw, seed) {
    if (!CBZ.railStock || !CBZ.railStock.Mesher) return null;
    const M = new CBZ.railStock.Mesher();
    hullMesh(M); houseMesh(M);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(mat, 0.10);
    const hull = new THREE.Mesh(M.geometry(), mat);
    hull.name = "container-ship"; hull.castShadow = true; hull.receiveShadow = true;
    const g = new THREE.Group();
    g.name = "container-ship-group";
    g.position.set(cx, -0.12, cz); g.rotation.y = yaw;
    g.add(hull);
    // the boxes: stacked to a height per row that falls off toward the sides,
    // a part-loaded bay here and there; never above the bridge's sight line
    const spots = [];
    const rows = 13;
    BAYS.forEach(function (bz, bi) {
      const bayFull = h01(seed + bi, 3, 0x51) < 0.85;
      for (let r = 0; r < rows; r++) {
        const x = (r - (rows - 1) / 2) * (CW + 0.03);
        const centre = 1 - Math.abs(r - (rows - 1) / 2) / ((rows - 1) / 2);
        let tiers = bayFull ? 3 + Math.round(centre * 2 + h01(seed + bi, r, 0x52) * 1.6) : (h01(seed + bi, r, 0x53) < 0.55 ? 1 + ((h01(seed + bi, r, 0x54) * 3) | 0) : 0);
        if (bz > ZF - 46) tiers = Math.min(tiers, 3);                          // the bow bays carry fewer (the line of sight)
        for (let t = 0; t < tiers; t++) spots.push({ x: x, y: DECK + 1.3 + t * (CH + 0.02), z: bz, c: BOXC[(h01(seed + bi * 13 + r, t, 0x55) * BOXC.length) | 0] });
      }
    });
    const boxMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(boxMat, 0.10);
    const lod = new THREE.LOD();
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    for (const lv of [0, 1]) {
      const im = new THREE.InstancedMesh(boxGeo(lv === 0), boxMat, spots.length);
      im.name = lv ? "ship-boxes-far" : "ship-boxes";
      spots.forEach(function (s, i) {
        m4.makeTranslation(s.x, s.y, s.z); im.setMatrixAt(i, m4);
        const c = lin(s.c); col.setRGB(c[0], c[1], c[2]); im.setColorAt(i, col);
      });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = lv === 0; im.receiveShadow = true;
      lod.addLevel(im, lv ? (CBZ.isMobileDevice ? 160 : 320) : 0);
    }
    g.add(lod);
    root.add(g);
    // solid: the hull's footprint (an oriented box: the ship lies along the quay)
    if (CBZ.colliders) {
      const c = CBZ.orientedCollider ? CBZ.orientedCollider(cx, cz, B / 2, L / 2, yaw, -3, DECK + 2)
        : (function () { const ac = Math.abs(Math.cos(yaw)), as = Math.abs(Math.sin(yaw)); const ex = (L / 2) * as + (B / 2) * ac, ez = (L / 2) * ac + (B / 2) * as; return { minX: cx - ex, maxX: cx + ex, minZ: cz - ez, maxZ: cz + ez, y0: -3, y1: DECK + 2 }; })();
      c.ref = hull;
      CBZ.colliders.push(c);
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    const rec = { x: cx, z: cz, yaw: yaw, boxes: spots.length, tris: hull.geometry.index.count / 3 };
    _ships.push(rec);
    return rec;
  }

  /* KINGSPORT: the berth under the cranes (kingsport_docks.js: the quay from
     x -3190 to -2740 along the coast south of the dock road at z 4600, the
     cranes at x -3120 .. -2850, the water on +z). The quay line is walked off
     the same coast with the same harbourKit, a straight berth line fitted
     through it, and the hull stood off the furthest point of the face by the
     fenders. */
  const QX0 = -3140, QX1 = -2830, ROAD_Z = 4600;
  CBZ.addLandmass(function (city) {
    _ships = [];
    if (!city || !city.root || !CBZ.harbourKit || !CBZ.harbourKit.shore || !CBZ.worldPlan || !CBZ.worldPlan.landAt) return;
    if (CBZ.worldPlan.landAt(QX0, ROAD_Z) < 20) return;                     // the docks did not build here either
    const pts = [];
    for (let x = QX0; x <= QX1 + 0.1; x += 10) { const p = CBZ.harbourKit.shore(x, ROAD_Z, 0, 1, 600); if (p) pts.push(p); }
    if (pts.length < 6) return;
    const a = pts[0], b = pts[pts.length - 1];
    const ux = (b.x - a.x), uz = (b.z - a.z), ul = Math.hypot(ux, uz) || 1;
    const tx = ux / ul, tz = uz / ul, nx = -tz, nz = tx;                    // n: out over the water (+z)
    let off = -1e9;
    for (const p of pts) off = Math.max(off, (p.x - a.x) * nx + (p.z - a.z) * nz);
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    const d = off + 2.2 + B / 2;                                           // the face, the fenders, half the beam
    const cx = mx + nx * d, cz = mz + nz * d;
    // the ship lies along the quay, its bow toward the river mouth (-x)
    const yaw = Math.atan2(-tx, -tz);
    try { buildShip(city.root, cx, cz, yaw, 7); } catch (e) { console.error("[shipping] kingsport", e); }
  }, 45);

  CBZ.shippingAudit = function () { return _ships.slice(); };
})();
