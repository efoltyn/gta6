/* ============================================================
   city/park_kit.js — WHAT A TOWN PARK HAS: A PAVILION, TOILETS, A PLAYGROUND.

   The Civic Square park (city/buildings.js makePark) was a fountain, four
   benches, hedges and four trees: a lawn to walk across and nothing to do
   on it. A real town park has a shelter to sit out the rain in, public
   toilets and somewhere for children. This file stands the three, each
   from the parts the real thing has, at real sizes:

     the pavilion   an octagonal shelter on a stone plinth with two steps:
                    eight cast-iron columns, a railing between them, a beam
                    ring, a roof with real thickness and a ceiling under it,
                    a finial; two picnic tables inside you can sit at
     the toilets    a block building with a pitched roof, MEN and WOMEN
                    entrances that are openings, a privacy screen inside
                    each, the cubicles with their pans and doors, basins, a
                    urinal trough; a drinking fountain outside
     the playground a fenced rubber-surfaced play area with a self-closing
                    gate: a swing set (A-frames, beam, chains, seats), a
                    slide on a roofed platform tower with its ladder, two
                    spring riders, a bench for parents, a bin

   Placed by quadrant, clear of the paths, the plaza round the fountain,
   the benches and the hedges; each has a paved spur off a path to its way
   in. Everything is one merged mesh (vertex colours, the street hardware's
   material), solid where it is solid, walkable where you walk.

   CBZ.parkFacilities(root, lot, L) — L: { cx, cz, Y, w, d } from makePark.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const PI = Math.PI;
  const C = {
    iron: 0x2b4a36, ironD: 0x1f3427, stone: 0xb9b2a3, stoneD: 0x9d968a, timber: 0x8a6a48, timberD: 0x6b5238,
    roof: 0x55423a, roofD: 0x3f322c, ceil: 0xe6e0d2, wall: 0xc9b79a, wallD: 0xa8977c, coping: 0xd9d3c6,
    rubber: 0x9a4b3a, rubberE: 0x4f5a4a, steel: 0x8a9096, red: 0xb8412f, yellow: 0xe0b83a, blue: 0x2f5fa8,
    white: 0xf2f2ee, porcelain: 0xf4f4f0, dark: 0x24272a, glass: 0x5d7180, sign: 0x2a5aa8, chain: 0x7a7f84,
  };

  CBZ.parkFacilities = function (root, lot, L) {
    if (!CBZ.kerbBake || !root || !L) return null;
    const B = CBZ.kerbBake();
    const cx = L.cx, cz = L.cz, Y = L.Y;
    const cols = CBZ.colliders || (CBZ.colliders = []);
    const plats = CBZ.platforms || (CBZ.platforms = []);
    const seatReg = CBZ.propRegisterSeat || CBZ.roomSeatAnchor || null;
    const out = { colliders: 0, seats: 0, platforms: 0 };
    // ---- primitives, in metres from the park's centre (x, z) and its ground (y)
    function bx(x0, x1, y0, y1, z0, z1, hex, o) {
      const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
      if (w < 0.003 || h < 0.003 || d < 0.003) return;
      B.box(w, h, d, hex, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, o || { clean: true });
    }
    function rbox(w, h, d, hex, x, y, z, rx, ry, rz) { B.box(w, h, d, hex, x, y, z, rx || 0, ry || 0, rz || 0, { clean: true }); }
    function cyl(rt, rb, h, seg, hex, x, y, z, rx, ry, rz, o) { B.cyl(rt, rb, h, seg, hex, x, y, z, rx || 0, ry || 0, rz || 0, Object.assign({ clean: true }, o || {})); }
    // a rod from a to b (a cylinder laid along the segment)
    const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _up = new THREE.Vector3(0, 1, 0);
    function rod(ax, ay, az, bx2, by, bz, r, hex, seg) {
      _a.set(ax, ay, az); _b.set(bx2, by, bz); _d.subVectors(_b, _a);
      const len = _d.length(); if (len < 0.005) return;
      _d.normalize(); _q.setFromUnitVectors(_up, _d); _e.setFromQuaternion(_q, "XYZ");
      cyl(r, r, len, seg || 8, hex, (ax + bx2) / 2, (ay + by) / 2, (az + bz) / 2, _e.x, _e.y, _e.z);
    }
    // one flat triangle, both faces (a gable end)
    function tri(p, q, r, hex) {
      const nx = (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]);
      const ny = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
      const nz = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      const nl = Math.hypot(nx, ny, nz) || 1;
      const R = ((hex >> 16) & 255) / 255, G = ((hex >> 8) & 255) / 255, Bc = (hex & 255) / 255;
      for (const side of [1, -1]) {
        const pts = side > 0 ? [p, q, r] : [p, r, q];
        for (const v of pts) { B.P.push(v[0], v[1], v[2]); B.N.push(side * nx / nl, side * ny / nl, side * nz / nl); B.C.push(R, G, Bc); }
      }
    }
    function col(x0, x1, z0, z1, y0, y1) {
      cols.push({ minX: cx + Math.min(x0, x1), maxX: cx + Math.max(x0, x1), minZ: cz + Math.min(z0, z1), maxZ: cz + Math.max(z0, z1),
        ref: null, noCam: true, noBreach: true, y0: Y + y0, y1: Y + y1 });
      out.colliders++;
    }
    // a solid run from a to b that is not on an axis: short boxes along it,
    // never one box over the whole diagonal (that would wall off the corner)
    function segCol(ax, az, bx2, bz, y0, y1) {
      const len = Math.hypot(bx2 - ax, bz - az), n = Math.max(1, Math.ceil(len / 0.45));
      for (let i = 0; i < n; i++) {
        const x = ax + (bx2 - ax) * (i + 0.5) / n, z = az + (bz - az) * (i + 0.5) / n;
        col(x - 0.16, x + 0.16, z - 0.16, z + 0.16, y0, y1);
      }
    }
    function plat(x0, x1, z0, z1, top) {
      plats.push({ minX: cx + Math.min(x0, x1), maxX: cx + Math.max(x0, x1), minZ: cz + Math.min(z0, z1), maxZ: cz + Math.max(z0, z1), top: Y + top });
      out.platforms++;
    }
    function seat(x, y, z, face, kind) {
      if (!seatReg) return;
      try { seatReg(cx + x, Y + y, cz + z, face, kind || "bench", lot, { cushion: 0.45, floorBelow: 0 }); out.seats++; } catch (e) {}
    }
    // a paved spur off a path (pavers, 3 cm proud of the lawn)
    function spur(x0, x1, z0, z1) {
      bx(x0, x1, 0, 0.03, z0, z1, 0xcfc8b8);
      bx(Math.min(x0, x1) - 0.04, Math.max(x0, x1) + 0.04, 0, 0.045, Math.min(z0, z1) - 0.04, Math.min(z0, z1), 0x8f8a80);
      bx(Math.min(x0, x1) - 0.04, Math.max(x0, x1) + 0.04, 0, 0.045, Math.max(z0, z1), Math.max(z0, z1) + 0.04, 0x8f8a80);
    }
    // a park bench (the kerb kit's, the same as the park's own), with its seats
    const KK = CBZ.kerbKit ? (function () { try { return CBZ.kerbKit(); } catch (e) { return null; } })() : null;
    const benchGeos = [];
    function bench(x, z, face, floor) {
      if (!KK || !KK.bench) return;
      const fy = (floor || 0) + 0.012;
      benchGeos.push({ x: x, z: z, face: face, y: fy });
      const tx = Math.cos(face), tz = -Math.sin(face);
      for (const l of [-0.6, 0, 0.6]) seat(x + tx * l, fy, z + tz * l, face, "bench");
      col(x - Math.abs(tx) * 0.9 - 0.3, x + Math.abs(tx) * 0.9 + 0.3, z - Math.abs(tz) * 0.9 - 0.3, z + Math.abs(tz) * 0.9 + 0.3, 0, 0.45);
    }

    /* ==================== THE PAVILION (NE quadrant) ==================== */
    {
      const pcx = 11.3, pcz = -13.0;               // its centre
      const RP = 4.2, TOP = 0.45, RC = 3.75, CH = 2.7, EAVE = 4.95;
      const sd = -PI / 2;                           // the steps face -x: toward the path down the middle
      // the plinth: dressed stone, a darker plinth course at its foot
      cyl(RP, RP + 0.08, TOP - 0.1, 8, C.stone, pcx, (TOP - 0.1) / 2 + 0.1, pcz, 0, PI / 8, 0);
      cyl(RP + 0.12, RP + 0.12, 0.12, 8, C.stoneD, pcx, 0.06, pcz, 0, PI / 8, 0);
      cyl(RP + 0.06, RP + 0.06, 0.05, 8, 0xd8d1c2, pcx, TOP - 0.02, pcz, 0, PI / 8, 0);    // the coping
      const ap = RP * Math.cos(PI / 8);             // the apothem: the flat face's distance
      // walk surface: a cross of two rectangles inside the octagon
      plat(pcx - ap, pcx + ap, pcz - ap * 0.41, pcz + ap * 0.41, TOP);
      plat(pcx - ap * 0.41, pcx + ap * 0.41, pcz - ap, pcz + ap, TOP);
      plat(pcx - ap * 0.68, pcx + ap * 0.68, pcz - ap * 0.68, pcz + ap * 0.68, TOP);
      // two steps up on the path side
      const ux = Math.sin(sd), uz = Math.cos(sd);   // the steps' outward direction (-x)
      for (let i = 0; i < 2; i++) {
        const dd = ap + 0.15 + i * 0.3, top = TOP - (i + 1) * 0.15;
        rbox(0.3, top, 2.4, i ? C.stoneD : C.stone, pcx + ux * dd, top / 2, pcz + uz * dd, 0, 0, 0);
        plat(pcx + ux * dd - 0.15, pcx + ux * dd + 0.15, pcz - 1.2, pcz + 1.2, top);
      }
      // the columns: cast iron, a base, a fluted shaft, a capital; on the octagon's corners
      const cAng = [];
      for (let k = 0; k < 8; k++) cAng.push(PI / 8 + k * PI / 4);
      const pos = cAng.map(function (a) { return [pcx + Math.sin(a) * RC, pcz + Math.cos(a) * RC]; });
      for (const p of pos) {
        cyl(0.17, 0.19, 0.22, 10, C.ironD, p[0], TOP + 0.11, p[1]);
        cyl(0.085, 0.095, CH - 0.5, 10, C.iron, p[0], TOP + 0.22 + (CH - 0.5) / 2, p[1]);
        cyl(0.16, 0.1, 0.18, 10, C.ironD, p[0], TOP + CH - 0.19, p[1]);
        rbox(0.32, 0.08, 0.32, C.ironD, p[0], TOP + CH - 0.06, p[1]);
        col(p[0] - 0.14, p[0] + 0.14, p[1] - 0.14, p[1] + 0.14, TOP, TOP + CH);
      }
      // which bay is the way in: the one whose middle faces the steps
      let gate = 0, best = -9;
      for (let k = 0; k < 8; k++) {
        const m = cAng[k] + PI / 8, dot = Math.sin(m) * ux + Math.cos(m) * uz;
        if (dot > best) { best = dot; gate = k; }
      }
      // the beam ring over the columns, a frieze under it, the railing between them
      for (let k = 0; k < 8; k++) {
        const a = pos[k], b = pos[(k + 1) % 8];
        const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = Math.atan2(b[0] - a[0], b[1] - a[1]) - PI / 2;
        rbox(len + 0.2, 0.26, 0.16, C.timberD, mx, TOP + CH + 0.13, mz, 0, ry, 0);
        rbox(len, 0.14, 0.05, C.ceil, mx, TOP + CH - 0.13, mz, 0, ry, 0);
        if (k === gate) continue;
        // the railing: a top rail, a bottom rail, balusters
        rbox(len - 0.2, 0.06, 0.09, C.iron, mx, TOP + 0.92, mz, 0, ry, 0);
        rbox(len - 0.2, 0.04, 0.05, C.iron, mx, TOP + 0.12, mz, 0, ry, 0);
        const n = Math.floor((len - 0.3) / 0.14);
        for (let i = 1; i < n; i++) {
          const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
          cyl(0.014, 0.014, 0.78, 6, C.iron, x, TOP + 0.53, z);
        }
        segCol(a[0], a[1], b[0], b[1], TOP, TOP + 0.95);
      }
      // the roof: slate on rafters, its eaves out past the beam, a ceiling of
      // boards under it, a ridge roll on every hip, the finial at the top
      const Y0 = TOP + CH + 0.26, RISE = 1.85;
      cyl(0.18, EAVE, RISE, 8, C.roof, pcx, Y0 + RISE / 2 + 0.07, pcz, 0, PI / 8, 0, { open: true });
      cyl(EAVE + 0.02, EAVE + 0.02, 0.1, 8, C.timberD, pcx, Y0 + 0.06, pcz, 0, PI / 8, 0, { open: true });         // the fascia
      cyl(EAVE - 0.03, EAVE - 0.03, 0.04, 8, C.ceil, pcx, Y0 + 0.03, pcz, 0, PI / 8, 0);                           // the boarded soffit, eave to eave
      for (let k = 0; k < 8; k++) {
        const a = cAng[k];
        rod(pcx + Math.sin(a) * EAVE, Y0 + 0.115, pcz + Math.cos(a) * EAVE, pcx, Y0 + RISE + 0.095, pcz, 0.05, C.roofD, 6);
      }
      cyl(0.04, 0.2, 0.3, 8, C.ironD, pcx, Y0 + RISE + 0.2, pcz);
      B.sph(0.13, 10, 6, C.ironD, pcx, Y0 + RISE + 0.46, pcz, 1, 1, 1, { clean: true });
      cyl(0.012, 0.03, 0.5, 6, C.ironD, pcx, Y0 + RISE + 0.82, pcz);
      // two picnic tables inside, along the way in
      for (const s of [-1, 1]) {
        const lat = s * 1.15;
        const tcx = pcx + (-uz) * lat, tcz = pcz + ux * lat;   // across the axis
        const ry = Math.atan2(ux, uz);                          // the table's length along the axis
        const ax = Math.sin(ry), az = Math.cos(ry), px2 = Math.cos(ry), pz2 = -Math.sin(ry);
        rbox(0.72, 0.05, 1.8, C.timber, tcx, TOP + 0.75, tcz, 0, ry, 0);
        for (const e of [-0.7, 0.7]) {
          // an A-frame of legs at each end and a foot rail
          rbox(1.5, 0.06, 0.08, C.timberD, tcx + ax * e, TOP + 0.38, tcz + az * e, 0, ry, 0);
          for (const g2 of [-1, 1]) rbox(0.07, 0.8, 0.07, C.timberD, tcx + ax * e + px2 * g2 * 0.22, TOP + 0.38, tcz + az * e + pz2 * g2 * 0.22, 0, ry, 0);
        }
        for (const g2 of [-1, 1]) {
          const bxw = tcx + px2 * g2 * 0.6, bzw = tcz + pz2 * g2 * 0.6;
          rbox(0.28, 0.045, 1.8, C.timber, bxw, TOP + 0.45, bzw, 0, ry, 0);
          const face = Math.atan2(-px2 * g2, -pz2 * g2);
          for (const e of [-0.45, 0.45]) seat(bxw + ax * e, TOP, bzw + az * e, face, "bench");
        }
        col(tcx - Math.abs(ax) * 0.9 - Math.abs(px2) * 0.36, tcx + Math.abs(ax) * 0.9 + Math.abs(px2) * 0.36,
            tcz - Math.abs(az) * 0.9 - Math.abs(pz2) * 0.36, tcz + Math.abs(az) * 0.9 + Math.abs(pz2) * 0.36, TOP, TOP + 0.78);
      }
      // the way in: pavers from the path to the steps
      const stepOut = ap + 0.6;
      spur(1.1, pcx + ux * stepOut, pcz - 1.0, pcz + 1.0);
    }

    /* ==================== THE TOILETS (SW quadrant) ==================== */
    {
      const X0 = -8.0, X1 = -3.6, Z0 = 8.6, Z1 = 15.0, T = 0.2, H = 2.7;
      const EN = [10.2, 13.4], EW = 1.0, ZD = 11.8;   // the two entrances, the dividing wall
      // a concrete floor slab inside, the walls (block, a darker plinth band)
      bx(X0, X1, 0, 0.06, Z0, Z1, 0xb8b4ac);
      plat(X0 + T, X1 - T, Z0 + T, Z1 - T, 0.06);
      const wallRun = function (x0, x1, z0, z1, gaps) {
        // a wall from (x0..x1, z0..z1), along z with openings [{z0, z1}]
        let a = z0;
        const pieces = [];
        for (const g of (gaps || []).slice().sort(function (p, q) { return p.z0 - q.z0; })) { pieces.push([a, g.z0]); a = g.z1; }
        pieces.push([a, z1]);
        for (const p of pieces) {
          if (p[1] - p[0] < 0.02) continue;
          bx(x0, x1, 0.06, H, p[0], p[1], C.wall);
          bx(x0 - 0.01, x1 + 0.01, 0, 0.45, p[0], p[1], C.wallD);
          col(x0, x1, p[0], p[1], 0, H);
        }
      };
      // the front (to the path), with its two entrances; lintels over them
      wallRun(X1 - T, X1, Z0, Z1, EN.map(function (z) { return { z0: z - EW / 2, z1: z + EW / 2 }; }));
      for (const z of EN) { bx(X1 - T, X1, 2.15, H, z - EW / 2, z + EW / 2, C.wall); bx(X1, X1 + 0.03, 2.1, 2.2, z - EW / 2 - 0.1, z + EW / 2 + 0.1, C.coping); }
      wallRun(X0, X0 + T, Z0, Z1, null);                                     // the back
      bx(X0, X1, 0.06, H, Z0, Z0 + T, C.wall); col(X0, X1, Z0, Z0 + T, 0, H);   // the ends
      bx(X0, X1, 0.06, H, Z1 - T, Z1, C.wall); col(X0, X1, Z1 - T, Z1, 0, H);
      bx(X0, X1, 0, 0.45, Z0 - 0.01, Z0 + T, C.wallD); bx(X0, X1, 0, 0.45, Z1 - T, Z1 + 0.01, C.wallD);
      bx(X0 + T, X1 - T, 0.06, H, ZD - 0.1, ZD + 0.1, C.wall); col(X0 + T, X1 - T, ZD - 0.1, ZD + 0.1, 0, H);   // between them
      // high vent windows on the ends, frosted, in a frame
      for (const zz of [Z0 - 0.005, Z1 + 0.005]) for (const xm of [-6.9, -4.8]) {
        bx(xm - 0.45, xm + 0.45, 2.0, 2.45, zz - 0.02, zz + 0.02, C.dark);
        bx(xm - 0.4, xm + 0.4, 2.04, 2.41, zz - 0.03, zz + 0.03, C.glass);
      }
      // inside each entrance: a privacy screen, so the door is an opening you
      // walk round, not a view in
      for (const z of EN) {
        bx(X1 - T - 1.15, X1 - T - 1.0, 0.06, 2.1, z - 0.62, z + 0.62, C.wall);
        col(X1 - T - 1.15, X1 - T - 1.0, z - 0.62, z + 0.62, 0, 2.1);
      }
      // the cubicles along the back wall: partitions off the floor, a door in
      // each front (closed: somebody's in there, or ajar), a pan inside
      const cubicle = function (z0, z1, ajar) {
        const fx = X0 + T + 1.5;
        for (const zz of [z0, z1]) bx(X0 + T, fx, 0.2, 2.0, zz - 0.02, zz + 0.02, 0x8a9aa0);
        bx(fx - 0.02, fx + 0.02, 0.2, 2.0, z0, z0 + 0.12, 0x8a9aa0); bx(fx - 0.02, fx + 0.02, 0.2, 2.0, z1 - 0.12, z1, 0x8a9aa0);
        const dw = (z1 - z0) - 0.24;
        if (ajar) rbox(0.035, 1.8, dw, 0x6f8a94, fx + Math.sin(0.6) * dw / 2, 1.1, z0 + 0.12 + Math.cos(0.6) * dw / 2, 0, 0.6, 0);
        else bx(fx - 0.018, fx + 0.018, 0.2, 2.0, z0 + 0.12, z1 - 0.12, 0x6f8a94);
        bx(fx + 0.02, fx + 0.05, 1.0, 1.08, z0 + 0.16, z0 + 0.2, C.steel);                       // the latch
        // the pan: a pedestal, the bowl, the seat, the cistern on the wall
        const pz = (z0 + z1) / 2, px = X0 + T + 0.38;
        cyl(0.17, 0.13, 0.36, 12, C.porcelain, px + 0.05, 0.24, pz);
        cyl(0.2, 0.18, 0.06, 12, C.dark, px + 0.08, 0.45, pz);
        bx(X0 + T, X0 + T + 0.2, 0.75, 1.15, pz - 0.2, pz + 0.2, C.porcelain);
        col(X0 + T, fx, z0, z0 + 0.04, 0, 2.0); col(X0 + T, fx, z1 - 0.04, z1, 0, 2.0);
        if (!ajar) col(fx - 0.03, fx + 0.03, z0, z1, 0, 2.0);
      };
      // the men's: one cubicle, the urinal trough on the end wall; the women's: two cubicles
      cubicle(Z0 + T, Z0 + T + 1.1, true);
      bx(X0 + T + 1.7, X0 + T + 3.0, 0.55, 0.62, Z0 + T, Z0 + T + 0.32, C.steel);                 // the trough
      bx(X0 + T + 1.7, X0 + T + 3.0, 0.62, 1.55, Z0 + T, Z0 + T + 0.04, C.steel);                 // its back plate
      cubicle(ZD + 0.1, ZD + 0.1 + 1.1, false);
      cubicle(ZD + 0.1 + 1.1, ZD + 0.1 + 2.2, true);
      // a basin on the dividing wall in each, a mirror over it, a dryer
      for (const s of [-1, 1]) {
        const zf = ZD + s * 0.1, zs = zf + s * 0.22;
        bx(X1 - T - 2.5, X1 - T - 1.9, 0.82, 0.88, Math.min(zf, zs), Math.max(zf, zs), C.porcelain);
        bx(X1 - T - 2.32, X1 - T - 2.08, 0.88, 1.0, Math.min(zf, zf + s * 0.05), Math.max(zf, zf + s * 0.05), C.steel);
        bx(X1 - T - 2.55, X1 - T - 1.85, 1.25, 1.75, Math.min(zf, zf + s * 0.02), Math.max(zf, zf + s * 0.02), 0xbcd0da);
        bx(X1 - T - 1.6, X1 - T - 1.3, 1.2, 1.5, Math.min(zf, zf + s * 0.14), Math.max(zf, zf + s * 0.14), C.white);
      }
      // the roof: a pitched roof along the block, its eaves out over the walls,
      // gable ends filled, a ridge, the fascia
      const RX0 = X0 - 0.35, RX1 = X1 + 0.35, RZ0 = Z0 - 0.35, RZ1 = Z1 + 0.35, mid = (X0 + X1) / 2, pitch = 0.42;
      const run = (RX1 - RX0) / 2, rise = run * Math.tan(pitch), slope = run / Math.cos(pitch);
      for (const s of [-1, 1]) {
        rbox(slope + 0.04, 0.09, RZ1 - RZ0, C.roof, mid + s * run / 2, H + rise / 2 + 0.04, (RZ0 + RZ1) / 2, 0, 0, -s * pitch);
        rbox(slope, 0.03, RZ1 - RZ0 - 0.1, C.ceil, mid + s * run / 2, H + rise / 2 - 0.04, (RZ0 + RZ1) / 2, 0, 0, -s * pitch);
        bx(mid + s * run - 0.04, mid + s * run + 0.04, H - 0.18, H + 0.02, RZ0, RZ1, C.timberD);          // the fascia board
      }
      rbox(0.18, 0.1, RZ1 - RZ0 + 0.02, C.roofD, mid, H + rise + 0.07, (RZ0 + RZ1) / 2, 0, 0, 0);           // the ridge
      for (const zz of [Z0 - 0.002, Z1 + 0.002]) tri([X0, H, zz], [X1, H, zz], [mid, H + rise - 0.06, zz], C.wall);
      // the signs: a blue plate by each entrance with a figure on it
      for (let i = 0; i < 2; i++) {
        const z = EN[i] + (i ? 0.95 : -0.95), x = X1 + 0.012;
        bx(x, x + 0.02, 1.45, 1.85, z - 0.2, z + 0.2, C.sign);
        B.sph(0.04, 8, 6, C.white, x + 0.03, 1.77, z, 1, 1, 1, { clean: true });
        if (i) cyl(0.012, 0.1, 0.17, 8, C.white, x + 0.03, 1.62, z, 0, 0, 0);             // a skirt
        else bx(x + 0.02, x + 0.04, 1.52, 1.71, z - 0.045, z + 0.045, C.white);
        bx(x + 0.02, x + 0.04, 1.47, 1.55, z - 0.04, z - 0.015, C.white); bx(x + 0.02, x + 0.04, 1.47, 1.55, z + 0.015, z + 0.04, C.white);
        // a bulkhead lamp over the entrance
        cyl(0.125, 0.125, 0.04, 18, C.dark, X1 + 0.02, 2.4, EN[i], 0, 0, Math.PI / 2);
        cyl(0.062, 0.1, 0.07, 18, 0xfff3d6, X1 + 0.073, 2.4, EN[i], 0, 0, -Math.PI / 2);
        bx(X1 + 0.03, X1 + 0.118, 2.391, 2.409, EN[i] - 0.108, EN[i] + 0.108, C.dark); bx(X1 + 0.03, X1 + 0.118, 2.292, 2.508, EN[i] - 0.009, EN[i] + 0.009, C.dark);
      }
      // a drinking fountain on the path side of the far corner
      { const fx = X1 + 0.7, fz = Z1 + 0.6;
        cyl(0.17, 0.2, 0.82, 12, C.stone, fx, 0.41, fz); cyl(0.24, 0.2, 0.1, 14, C.stoneD, fx, 0.87, fz);
        cyl(0.2, 0.2, 0.02, 14, C.steel, fx, 0.925, fz); rod(fx, 0.92, fz, fx - 0.08, 1.0, fz, 0.012, C.steel, 6);
        col(fx - 0.22, fx + 0.22, fz - 0.22, fz + 0.22, 0, 0.9); }
      // the way in: pavers from the path to the front
      spur(-1.1, X1, EN[0] - 0.9, EN[1] + 0.9);
    }

    /* ==================== THE PLAYGROUND (NW quadrant) ==================== */
    {
      const PX0 = -17.0, PX1 = -6.0, PZ0 = -16.0, PZ1 = -6.0, FH2 = 1.0;
      const GZ = -11.0, GW = 1.2;                       // the gate: on the side facing the path
      // the rubber surface inside a timber edging
      bx(PX0, PX1, 0, 0.05, PZ0, PZ1, C.rubber);
      for (const e of [[PX0, PX0 + 0.12, PZ0, PZ1], [PX1 - 0.12, PX1, PZ0, PZ1], [PX0, PX1, PZ0, PZ0 + 0.12], [PX0, PX1, PZ1 - 0.12, PZ1]])
        bx(e[0], e[1], 0, 0.1, e[2], e[3], C.timberD);
      plat(PX0, PX1, PZ0, PZ1, 0.05);
      // the fence: posts every 2 m, two rails, bars between, the gate
      const fence = function (ax, az, bx2, bz) {
        const len = Math.hypot(bx2 - ax, bz - az); if (len < 0.3) return;
        const n = Math.max(1, Math.round(len / 2.0));
        for (let k = 0; k <= n; k++) { const x = ax + (bx2 - ax) * k / n, z = az + (bz - az) * k / n; bx(x - 0.04, x + 0.04, 0.05, FH2 + 0.08, z - 0.04, z + 0.04, C.iron); }
        const along = Math.abs(bx2 - ax) > Math.abs(bz - az);
        const r = function (y, t) { if (along) bx(Math.min(ax, bx2), Math.max(ax, bx2), y, y + t, az - 0.02, az + 0.02, C.iron); else bx(ax - 0.02, ax + 0.02, y, y + t, Math.min(az, bz), Math.max(az, bz), C.iron); };
        r(FH2 - 0.04, 0.04); r(0.12, 0.04);
        const m = Math.floor(len / 0.12);
        for (let k = 1; k < m; k++) { const t = k / m, x = ax + (bx2 - ax) * t, z = az + (bz - az) * t; bx(x - 0.01, x + 0.01, 0.16, FH2 - 0.04, z - 0.01, z + 0.01, C.iron); }
        col(Math.min(ax, bx2) - 0.05, Math.max(ax, bx2) + 0.05, Math.min(az, bz) - 0.05, Math.max(az, bz) + 0.05, 0, FH2 + 0.08);
      };
      fence(PX0, PZ0, PX1, PZ0); fence(PX0, PZ1, PX1, PZ1); fence(PX0, PZ0, PX0, PZ1);
      fence(PX1, PZ0, PX1, GZ - GW / 2); fence(PX1, GZ + GW / 2, PX1, PZ1);
      // the gate posts, the leaf standing open into the play area on its spring hinge
      for (const z of [GZ - GW / 2, GZ + GW / 2]) bx(PX1 - 0.05, PX1 + 0.05, 0.05, FH2 + 0.2, z - 0.05, z + 0.05, C.ironD);
      { const lw = GW - 0.1, hz = GZ - GW / 2 + 0.05;
        bx(PX1 - lw, PX1 - 0.02, FH2 - 0.06, FH2 - 0.02, hz - 0.02, hz + 0.02, C.iron); bx(PX1 - lw, PX1 - 0.02, 0.14, 0.18, hz - 0.02, hz + 0.02, C.iron);
        for (let k = 0; k <= 8; k++) { const x = PX1 - 0.04 - k * (lw - 0.04) / 8; bx(x - 0.01, x + 0.01, 0.14, FH2 - 0.02, hz - 0.01, hz + 0.01, C.iron); }
        bx(PX1 - 0.1, PX1 - 0.02, 0.4, 0.9, hz - 0.05, hz + 0.05, C.yellow); }          // the closer
      // THE SWINGS: two A-frames, the beam, two seats on chains
      { const sz = -13.6, x0 = -12.8, x1 = -9.0, TOPY = 2.4, spl = 0.9;
        for (const x of [x0, x1]) for (const s of [-1, 1]) rod(x, 0.05, sz + s * spl, x, TOPY, sz, 0.045, C.iron, 10);
        for (const x of [x0, x1]) for (const s of [-1, 1]) col(x - 0.1, x + 0.1, sz + s * spl - 0.1, sz + s * spl + 0.1, 0, 1.6);
        rod(x0 - 0.15, TOPY, sz, x1 + 0.15, TOPY, sz, 0.055, C.iron, 10);
        for (const x of [x0, x1]) cyl(0.075, 0.075, 0.16, 10, C.yellow, x, TOPY, sz, 0, 0, PI / 2);
        for (const sx of [-11.8, -10.0]) {
          for (const e of [-0.2, 0.2]) { rod(sx + e, TOPY - 0.05, sz, sx + e, 0.62, sz, 0.008, C.chain, 4); bx(sx + e - 0.02, sx + e + 0.02, 2.3, 2.37, sz - 0.03, sz + 0.03, C.steel); }
          bx(sx - 0.24, sx + 0.24, 0.55, 0.6, sz - 0.1, sz + 0.1, 0x1f2124);
        } }
      // THE SLIDE: a platform tower on four posts, a roof, the ladder, the chute
      { const tx = -14.8, tz = -8.5, PH = 1.5, hw = 0.6;
        for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) bx(tx + sx * hw - 0.05, tx + sx * hw + 0.05, 0.05, PH + 1.35, tz + sz2 * hw - 0.05, tz + sz2 * hw + 0.05, C.timber);
        bx(tx - hw, tx + hw, PH - 0.05, PH + 0.03, tz - hw, tz + hw, C.timberD);
        cyl(0.02, 0.98, 0.7, 4, C.red, tx, PH + 1.35 + 0.35, tz, 0, PI / 4, 0);
        bx(tx - hw - 0.05, tx + hw + 0.05, PH + 1.3, PH + 1.37, tz - hw - 0.05, tz + hw + 0.05, C.timberD);
        // guard panels on the two sides with no way on or off
        for (const sz2 of [-1, 1]) { bx(tx - hw, tx + hw, PH + 0.08, PH + 0.75, tz + sz2 * hw - 0.02, tz + sz2 * hw + 0.02, C.yellow); }
        // the ladder on the far side, rungs every 0.25
        const lx = tx - hw - 0.02;
        for (const s of [-0.25, 0.25]) rod(lx - 0.55, 0.05, tz + s, lx, PH + 0.6, tz + s, 0.03, C.iron, 8);
        for (let k = 1; k < 6; k++) { const t = k / 6; rod(lx - 0.55 * (1 - t), PH * t + 0.05, tz - 0.25, lx - 0.55 * (1 - t), PH * t + 0.05, tz + 0.25, 0.018, C.iron, 6); }
        // the chute: a bed and two side walls, down toward the path side, a run-out at its foot
        const len = 3.1, ang = Math.asin((PH - 0.35) / len), run = len * Math.cos(ang);
        const cxm = tx + hw + run / 2, cym = (PH + 0.35) / 2;
        rbox(len, 0.05, 0.56, C.yellow, cxm, cym, tz, 0, 0, -ang);
        for (const s of [-0.3, 0.3]) rbox(len, 0.22, 0.05, C.yellow, cxm, cym + 0.1, tz + s, 0, 0, -ang);
        rbox(0.6, 0.05, 0.56, C.yellow, tx + hw + run + 0.3, 0.33, tz, 0, 0, 0);                         // the run-out at the foot
        for (const s of [-0.24, 0.24]) bx(tx + hw + run + 0.5, tx + hw + run + 0.56, 0.05, 0.31, tz + s - 0.03, tz + s + 0.03, C.iron);
        for (const s of [-0.24, 0.24]) bx(tx + hw + run * 0.5 - 0.03, tx + hw + run * 0.5 + 0.03, 0.05, cym - 0.03, tz + s - 0.03, tz + s + 0.03, C.iron);   // a leg under its middle
        col(tx - hw - 0.1, tx + hw + 0.1, tz - hw - 0.1, tz + hw + 0.1, 0, PH + 1.4);
        plat(tx - hw, tx + hw, tz - hw, tz + hw, PH + 0.03);
      }
      // two spring riders: a base plate, the coil, the body, its handles and footrests
      for (const r of [[-8.2, -8.2, 0x2f8a5a], [-9.8, -9.6, C.blue]]) {
        const x = r[0], z = r[1];
        cyl(0.22, 0.22, 0.03, 12, C.dark, x, 0.065, z);
        for (let k = 0; k < 6; k++) B.tor(0.09, 0.018, 6, 12, PI * 2, C.steel, x, 0.12 + k * 0.06, z, PI / 2, 0, 0, { clean: true });
        rbox(0.32, 0.26, 0.7, r[2], x, 0.6, z, 0, 0, 0);
        B.sph(0.16, 10, 8, r[2], x, 0.86, z - 0.32, 1, 0.9, 1.1, { clean: true });
        rod(x - 0.2, 0.9, z - 0.18, x + 0.2, 0.9, z - 0.18, 0.018, C.yellow, 6);
        rod(x - 0.24, 0.5, z + 0.05, x + 0.24, 0.5, z + 0.05, 0.018, C.yellow, 6);
        col(x - 0.2, x + 0.2, z - 0.4, z + 0.4, 0, 0.9);
      }
      // a bench for the parents inside, facing the swings; a bin by the gate outside
      bench(-6.8, -14.8, -PI / 2, 0.05);
      { const x = -5.3, z = -12.6;
        cyl(0.24, 0.22, 0.85, 12, C.iron, x, 0.475, z, 0, 0, 0, { open: true }); cyl(0.26, 0.26, 0.06, 12, C.ironD, x, 0.9, z);
        cyl(0.04, 0.04, 0.05, 6, C.ironD, x, 0.06, z); col(x - 0.26, x + 0.26, z - 0.26, z + 0.26, 0, 0.92); }
      // the way in: pavers from the path to the gate
      spur(-1.1, PX1, GZ - 0.8, GZ + 0.8);
    }

    // ---- one mesh for all of it
    const VCM = CBZ.streetHW && CBZ.streetHW.hardwareMaterial ? CBZ.streetHW.hardwareMaterial(false) : new THREE.MeshLambertMaterial({ vertexColors: true });
    const g = B.geo();
    const m = new THREE.Mesh(g, VCM);
    m.name = "park-facilities"; m.position.set(cx, Y, cz); m.castShadow = true; m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix();
    root.add(m);
    if (KK && KK.bench) for (const bb of benchGeos) for (const p of KK.bench.parts) {
      const bm = new THREE.Mesh(p.geo, VCM);
      bm.position.set(cx + bb.x, Y + bb.y, cz + bb.z); bm.rotation.y = bb.face; bm.castShadow = true; bm.receiveShadow = true;
      bm.matrixAutoUpdate = false; bm.updateMatrix(); root.add(bm);
    }
    if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
    out.tris = (g.attributes.position.count / 3) | 0;
    lot.parkFacilities = out;
    return out;
  };
})();
