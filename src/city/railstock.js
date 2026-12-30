/* ============================================================
   city/railstock.js — THE RAIL VEHICLES, built from the parts real ones have.

   WHAT WAS WRONG. The two rail vehicles in the world were stacks of boxes:
     - Kingsport's Downtown Loop train (metro_structs.js) was two cars, each a
       white brick with a dark brick through it for the windows and a grey
       slab on the roof. No ends, no doors, no wheels, no lamps: from the
       street it read as a shoebox sliding along the guideway.
     - the grain hoppers at the Harlan and Coyle Siding elevators
       (minicities.js) were a 15 m brown crate on a narrower crate, standing
       on two blocks, with three bricks under the floor.

   WHAT THIS IS. Two geometry builders, each one merged vertex-coloured
   BufferGeometry (one draw call for a whole train or a whole string of cars):

     CBZ.railStock.moverTrain(opts)  a two-car automated people mover (ICTS
       class: 12 m cars, 2.6 m wide, 3.1 m over the running surface). A
       lofted body with tumblehome and a crowned roof, a raked cab end with a
       wrap windscreen and a destination sign, flush side glazing split by
       pillars, a double sliding door each side, a belt stripe, skirts, two
       bogies with wheels under each car, roof air-conditioning pods, head and
       tail lamps, the gangway between the cars. Local frame: +z along the
       track, y = 0 on the deck the cars run on.

     CBZ.railStock.coveredHopper(opts)  a three-bay covered grain hopper:
       slab sides with external posts and a top chord, sloped end sheets, an
       arched roof with a continuous hatch, three hopper bays with their
       discharge gates under the floor, a centre sill, two three-piece trucks
       (side frames, bolster, springs, two wheelsets each) on standard gauge,
       end platforms, a ladder and a hand-brake wheel, couplers. Local frame:
       +z along the track, y = 0 on top of the rail.

   Colours are passed in as [r, g, b] already in the space the caller's
   material reads (metro_structs.js hands sRGB-decoded values to a vertex-
   colour Lambert, minicities.js the hex as typed), so each one sits in its
   own world's palette. Everything is double-sided-safe: the callers' material
   is DoubleSide, so winding does not decide what is lit.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  // ---------------------------------------------------------------- mesher
  // flat-shaded quads and triangles into growable arrays (one normal per face)
  function Mesher() { this.p = []; this.n = []; this.c = []; this.i = []; this.v = 0; this.R = []; this.of = -1; }
  // the pieces, for apart: a box or a drum is one, and any face laid by itself ([first corner, one past the last, its colour])
  Mesher.prototype.piece = function (draw, col) { const v0 = this.of < 0 ? this.of = this.v : -1; draw.call(this); if (v0 >= 0) { this.of = -1; this.R.push(v0, this.v, col.join()); } };
  Mesher.prototype.face = function (pts, col) {
    // a convex polygon (3+ points), fanned from its first point
    const a = pts[0], b = pts[1], c = pts[pts.length - 1];
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    let vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let l = Math.hypot(nx, ny, nz);
    if (l < 1e-9 && pts.length > 3) {
      // a degenerate first corner: take the normal off the next one
      const d = pts[2];
      ux = d[0] - b[0]; uy = d[1] - b[1]; uz = d[2] - b[2]; vx = a[0] - b[0]; vy = a[1] - b[1]; vz = a[2] - b[2];
      nx = -(uy * vz - uz * vy); ny = -(uz * vx - ux * vz); nz = -(ux * vy - uy * vx); l = Math.hypot(nx, ny, nz);
    }
    l = l || 1; nx /= l; ny /= l; nz /= l;
    const o = this.v;
    for (const q of pts) { this.p.push(q[0], q[1], q[2]); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]); }
    for (let k = 1; k < pts.length - 1; k++) this.i.push(o, o + k, o + k + 1);
    this.v += pts.length;
    if (this.of < 0) this.R.push(o, this.v, col.join());
  };
  Mesher.prototype.quad = function (a, b, c, d, col) { this.face([a, b, c, d], col); };
  // an axis-aligned box (x0..x1, y0..y1, z0..z1); `skip` names faces left out
  Mesher.prototype.box = function (x0, x1, y0, y1, z0, z1, col, skip) {
    const s = skip || "";
    this.piece(function () {
    if (s.indexOf("b") < 0) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
    if (s.indexOf("t") < 0) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
    }, col);
  };
  // a cylinder whose axis runs along x (a wheel, an axle) or z (a hand-brake wheel)
  Mesher.prototype.cyl = function (axis, cx, cy, cz, r, half, n, col, capCol) {
    const ring = [];
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n * Math.PI * 2, a = Math.cos(t) * r, b = Math.sin(t) * r;
      ring.push(axis === "x" ? [[cx - half, cy + a, cz + b], [cx + half, cy + a, cz + b]] : [[cx + a, cy + b, cz - half], [cx + a, cy + b, cz + half]]);
    }
    this.piece(function () {
    for (let k = 0; k < n; k++) {
      const p = ring[k], q = ring[(k + 1) % n];
      this.quad(p[0], q[0], q[1], p[1], col);
    }
    this.face(ring.map(function (e) { return e[1]; }), capCol || col);
    this.face(ring.map(function (e) { return e[0]; }).reverse(), capCol || col);
    }, col);
  };
  // the band between two rings of points (same count), one quad per gap
  Mesher.prototype.band = function (ra, rb, colOf) {
    for (let k = 0; k < ra.length - 1; k++) {
      const col = colOf(k);
      if (col) this.quad(ra[k], ra[k + 1], rb[k + 1], rb[k], col);
    }
  };
  Mesher.prototype.geometry = function () {
    // no face of one piece in the plane of another's (city/facade_openings.js)
    if (CBZ.facadeOpenings) { const L = []; for (let i = 0; i < this.R.length; i += 3) L.push(this.p, this.n, this.R[i], this.R[i + 1], this.R[i + 2]); CBZ.facadeOpenings.apart(L); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.v > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  };
  const mix = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };

  // ================================================================
  //  THE PEOPLE MOVER
  // ================================================================
  /* The cross-section, one side (x >= 0), bottom to top, metres over the
     deck. Each gap between two points is a BAND with a job:
       0 floor pan  1 skirt  2 lower body  3 belt stripe  4 sill
       5 SIDE GLASS / pillar / door  6 cant rail  7 roof shoulder  8, 9 roof */
  const MV_SEC = [[0, 0.52], [1.2, 0.52], [1.27, 0.74], [1.3, 1.0], [1.3, 1.18], [1.3, 1.32], [1.24, 2.5], [1.15, 2.78], [0.97, 3.0], [0.55, 3.1], [0, 3.13]];
  const MV_GLASS = 5;
  function moverTrain(o) {
    o = o || {};
    const C = Object.assign({
      body: [0.78, 0.79, 0.76], stripe: [0.05, 0.16, 0.36], door: [0.7, 0.71, 0.68], glass: [0.035, 0.05, 0.065],
      seal: [0.02, 0.022, 0.025], skirt: [0.25, 0.26, 0.27], under: [0.05, 0.05, 0.055], roof: [0.6, 0.61, 0.6],
      pod: [0.66, 0.67, 0.66], lamp: [1, 0.95, 0.82], tail: [0.55, 0.03, 0.02], sign: [0.02, 0.02, 0.02], signLit: [0.9, 0.55, 0.08],
      bogie: [0.09, 0.09, 0.1], wheel: [0.16, 0.16, 0.17], bellows: [0.06, 0.06, 0.065],
    }, o.colors || {});
    const M = new Mesher();
    const HL = o.halfLen || 5.5;          // half a car's length
    const GAP = o.gap != null ? o.gap : 1.0;   // between the two cars' ends
    const nCars = o.cars || 2;
    const span = nCars * 2 * HL + (nCars - 1) * GAP;
    for (let ci = 0; ci < nCars; ci++) {
      const zc = -span / 2 + HL + ci * (2 * HL + GAP);
      // which ends are cabs: the train's two outer ends
      const cabLo = ci === 0, cabHi = ci === nCars - 1;
      moverCar(M, C, zc, HL, cabLo, cabHi);
      if (ci < nCars - 1) {
        // the gangway bellows between this car and the next
        const z0 = zc + HL - 0.15, z1 = zc + HL + GAP + 0.15;
        M.box(-0.82, 0.82, 0.62, 2.62, z0, z1, C.bellows, "b");
        for (let k = 1; k < 6; k++) { const z = z0 + (z1 - z0) * k / 6; M.box(-0.86, 0.86, 0.6, 2.66, z - 0.02, z + 0.02, C.seal, "b"); }
        // the coupler under it
        M.box(-0.14, 0.14, 0.58, 0.78, z0 - 0.2, z1 + 0.2, C.bogie, "b");
      }
    }
    return M.geometry();
  }
  // one car, centred on z = zc, nose of the "Lo" end toward -z
  function moverCar(M, C, zc, HL, cabLo, cabHi) {
    const sec = MV_SEC, NS = sec.length;
    // the side panels along the car: [z0, z1, kind] from the -z end to the +z end
    // kinds: w window, p pillar, d door leaf, s door seal / seam
    const E = 0.75;               // the end region (cab nose or plain end) taken out of the loft
    const zA = -HL + E, zB = HL - E;
    const segs = [];
    const plan = [[0.18, "p"], [1.75, "w"], [0.18, "p"], [1.3, "w"], [0.06, "s"], [0.92, "d"], [0.04, "s"], [0.92, "d"], [0.06, "s"], [1.3, "w"], [0.18, "p"], [1.75, "w"], [0.18, "p"]];
    let tot = 0; for (const q of plan) tot += q[0];
    const k = (zB - zA) / tot;
    let z = zA;
    for (const q of plan) { segs.push([z, z + q[0] * k, q[1]]); z += q[0] * k; }
    const ring = function (zz, side, sx, dz) {
      // one side's section at zz; sx scales x (the end taper), dz(y) pulls the point along z
      const r = [];
      for (let i = 0; i < NS; i++) {
        const s = sec[i];
        r.push([side * s[0] * (sx ? sx(s[1]) : 1), s[1], zc + zz + (dz ? dz(s[1]) : 0)]);
      }
      return r;
    };
    const colAt = function (kind) {
      return function (b) {
        if (b === 0) return C.under;
        if (b === 1) return C.skirt;
        if (b === 3) return C.stripe;
        if (b === MV_GLASS) return kind === "w" || kind === "d" ? C.glass : kind === "s" ? C.seal : C.body;
        if (b === 2 || b === 4) return kind === "d" ? C.door : kind === "s" ? C.seal : C.body;
        if (b === 6) return C.body;
        return C.roof;
      };
    };
    // ---- the loft through the middle of the car
    for (const side of [-1, 1]) {
      for (const sg of segs) M.band(ring(sg[0], side), ring(sg[1], side), colAt(sg[2]));
    }
    // ---- the ends
    endOf(M, C, zc, HL, E, -1, cabLo, ring);
    endOf(M, C, zc, HL, E, 1, cabHi, ring);
    // ---- the bogies: side frames outside the wheels, a transom over the
    // guideway's centre beam (0.32 m), four wheels on the deck under the skirt
    for (const bz of [-HL + 2.3, HL - 2.3]) {
      const z0 = zc + bz;
      for (const s of [-1, 1]) M.box(s > 0 ? 0.9 : -1.0, s > 0 ? 1.0 : -0.9, 0.16, 0.48, z0 - 1.15, z0 + 1.15, C.bogie, "t");
      M.box(-0.9, 0.9, 0.36, 0.5, z0 - 0.25, z0 + 0.25, C.bogie, "t");
      M.box(-0.3, 0.3, 0.34, 0.52, z0 - 1.5, z0 + 1.5, C.bogie, "t");
      for (const wz of [-0.72, 0.72]) for (const wx of [-0.8, 0.8]) M.cyl("x", wx, 0.3, z0 + wz, 0.3, 0.07, 10, C.wheel, C.bogie);
    }
    // ---- the roof: an air-conditioning pod over each half
    for (const pz of [-HL * 0.45, HL * 0.45]) {
      const z0 = zc + pz - 1.3, z1 = zc + pz + 1.3;
      const P = [[0.72, 3.06], [0.74, 3.24], [0.62, 3.36], [0, 3.39]];
      const r = function (zz, side) { return P.map(function (q) { return [side * q[0], q[1], zz]; }); };
      for (const side of [-1, 1]) M.band(r(z0, side), r(z1, side), function () { return C.pod; });
      for (const zz of [z0, z1]) for (const side of [-1, 1]) M.face([[0, 3.06, zz]].concat(r(zz, side)), C.pod);
      // the grille slots on its flanks
      for (let g = 0; g < 4; g++) { const gz = z0 + 0.35 + g * 0.55; for (const side of [-1, 1]) M.quad([side * 0.745, 3.1, gz], [side * 0.745, 3.1, gz + 0.35], [side * 0.745, 3.2, gz + 0.35], [side * 0.745, 3.2, gz], C.seal); }
    }
  }
  // one end of a car: dir -1 the -z end, +1 the +z end; cab = a driving end
  function endOf(M, C, zc, HL, E, dir, cab, ring) {
    const NS = MV_SEC.length;
    const zIn = dir * (HL - E);
    // the cab end rakes back over the windscreen and tapers in plan; a plain end barely
    const rake = cab ? 0.5 : 0.12, taper = cab ? 0.85 : 0.95;
    const dz = function (frac) {
      return function (y) {
        const up = y <= 1.25 ? 0 : (y - 1.25) / (3.13 - 1.25);
        return -dir * rake * up * up * frac;
      };
    };
    const sx = function (frac) { return function (y) { return 1 - (1 - taper) * frac * (0.6 + 0.4 * Math.min(1, Math.abs(y - 1.8) / 1.3)); }; };
    const stations = [[zIn, 0], [dir * (HL - E * 0.45), 0.55], [dir * (HL - E * 0.12), 0.88], [dir * HL, 1]];
    const colEnd = function (b) {
      if (b === 0) return C.under;
      if (b === 1) return C.skirt;
      if (b === 3) return C.stripe;
      if (b === MV_GLASS) return cab ? C.glass : C.body;
      if (b === 6 || b === 2 || b === 4) return C.body;
      return C.roof;
    };
    for (const side of [-1, 1]) {
      for (let s = 0; s < stations.length - 1; s++) {
        const a = stations[s], b = stations[s + 1];
        const ra = ring(a[0], side, sx(a[1]), dz(a[1])), rb = ring(b[0], side, sx(b[1]), dz(b[1]));
        // the wrap windscreen: glass round the corner over the last two stations of a cab;
        // the side glass stops at the first
        M.band(dir < 0 ? rb : ra, dir < 0 ? ra : rb, function (k) {
          if (k === MV_GLASS) return cab ? (s >= 1 ? C.glass : C.body) : C.body;
          return colEnd(k);
        });
      }
    }
    // the end face: a ladder of quads across the last ring, band by band
    const last = stations[stations.length - 1];
    const L = ring(last[0], -1, sx(last[1]), dz(last[1])), R = ring(last[0], 1, sx(last[1]), dz(last[1]));
    for (let k = 0; k < NS - 1; k++) {
      let col = colEnd(k);
      if (k === 6 && cab) col = C.sign;
      M.face([L[k], R[k], R[k + 1], L[k + 1]], col);
    }
    if (cab) {
      // the destination sign's lit line, a centre post in the screen, the lamps
      const zf = function (y) { return zc + dir * HL + dz(1)(y) + dir * 0.012; };
      const w = function (y) { return 1.15 * sx(1)(y); };
      M.quad([-w(2.64) * 0.55, 2.58, zf(2.58)], [w(2.64) * 0.55, 2.58, zf(2.58)], [w(2.7) * 0.55, 2.7, zf(2.7)], [-w(2.7) * 0.55, 2.7, zf(2.7)], C.signLit);
      M.quad([-0.04, 1.32, zf(1.32)], [0.04, 1.32, zf(1.32)], [0.04, 2.5, zf(2.5)], [-0.04, 2.5, zf(2.5)], C.seal);
      // a white head lamp outboard and a red tail lamp inboard of it, both ends
      for (const side of [-1, 1]) {
        const x0 = side * 0.62, x1 = side * 0.95;
        M.quad([x0, 0.92, zf(0.92)], [x1, 0.92, zf(0.92)], [x1, 1.08, zf(1.08)], [x0, 1.08, zf(1.08)], C.lamp);
        M.quad([side * 0.42, 0.92, zf(0.92)], [side * 0.56, 0.92, zf(0.92)], [side * 0.56, 1.08, zf(1.08)], [side * 0.42, 1.08, zf(1.08)], C.tail);
      }
      // the anticlimber / bumper under the nose
      const zb = zc + dir * (HL + 0.06);
      M.box(-1.05, 1.05, 0.55, 0.72, Math.min(zb, zc + dir * (HL - 0.1)), Math.max(zb, zc + dir * (HL - 0.1)), C.skirt);
    }
  }

  // ================================================================
  //  THE COVERED HOPPER
  // ================================================================
  function coveredHopper(o) {
    o = o || {};
    const body = o.body || [0.58, 0.59, 0.57];
    const C = Object.assign({
      body: body, post: mix(body, [0, 0, 0], 0.18), roof: mix(body, [1, 1, 1], 0.12), dark: [0.07, 0.065, 0.06],
      truck: [0.11, 0.1, 0.09], wheel: [0.2, 0.185, 0.17], tread: [0.45, 0.44, 0.42], steel: [0.3, 0.3, 0.3], hatch: mix(body, [0, 0, 0], 0.3),
      stencil: [0.92, 0.92, 0.88],
    }, o.colors || {});
    const M = new Mesher();
    const XW = 1.55;          // half the body's width
    const ZT = 7.2;           // half the body's length at the top chord
    const ZB = 5.55;          // half the length of the side sheet's bottom edge
    const YB = 1.3, YS = 3.0, YT = 3.95, YR = 4.32;
    // ---- the side sheets: a long hexagon each side, the end slopes cut off its bottom corners
    for (const s of [-1, 1]) {
      const x = s * XW, xi = x - s * 0.01;      // (what stands on a sheet begins inside it)
      M.face([[x, YT, -ZT], [x, YS, -ZT], [x, YB, -ZB], [x, YB, ZB], [x, YS, ZT], [x, YT, ZT]], C.body);
      // the external posts, a top chord and a bottom side sill
      for (let k = -5; k <= 5; k++) {
        const z = k * 1.04;
        M.box(Math.min(xi, x + s * 0.06), Math.max(xi, x + s * 0.06), YB, YT - 0.05, z - 0.05, z + 0.05, C.post, "tb");
      }
      M.box(Math.min(xi, x + s * 0.08), Math.max(xi, x + s * 0.08), YT - 0.14, YT + 0.02, -ZT, ZT, C.post);
      M.box(Math.min(xi, x + s * 0.07), Math.max(xi, x + s * 0.07), YB - 0.06, YB + 0.1, -ZB, ZB, C.post);
      // the reporting marks: a light panel low on the side, toward one end
      M.quad([x + s * 0.012, 1.75, 2.0 * s], [x + s * 0.012, 1.75, 4.2 * s], [x + s * 0.012, 2.3, 4.2 * s], [x + s * 0.012, 2.3, 2.0 * s], C.stencil);
    }
    // ---- the end slope sheets and the short vertical ends
    for (const e of [-1, 1]) {
      M.quad([-XW, YB, e * ZB], [XW, YB, e * ZB], [XW, YS, e * ZT], [-XW, YS, e * ZT], C.body);
      M.quad([-XW, YS, e * ZT], [XW, YS, e * ZT], [XW, YT, e * ZT], [-XW, YT, e * ZT], C.body);
    }
    // ---- the roof: an arch from chord to chord, the arch closed at each end
    const ARCH = [[XW, YT], [1.32, 4.14], [0.92, 4.26], [0.46, 4.31], [0, YR]];
    for (const s of [-1, 1]) {
      const r = function (z) { return ARCH.map(function (q) { return [s * q[0], q[1], z]; }); };
      M.band(r(-ZT), r(ZT), function () { return C.roof; });
      for (const e of [-1, 1]) M.face([[0, YT, e * ZT]].concat(r(e * ZT)), C.body);
    }
    // the continuous trough hatch along the crown, its covers' hinges
    M.box(-0.36, 0.36, YR - 0.03, YR + 0.12, -6.7, 6.7, C.hatch, "b");
    for (let k = -3; k <= 3; k++) M.box(-0.4, 0.4, YR + 0.12, YR + 0.15, k * 1.9 - 0.04, k * 1.9 + 0.04, C.dark, "b");
    // ---- under the floor: three hopper bays and their discharge gates, the centre sill
    for (const bz of [-3.7, 0, 3.7]) {
      const T = [[-XW + 0.05, YB, bz - 1.8], [XW - 0.05, YB, bz - 1.8], [XW - 0.05, YB, bz + 1.8], [-XW + 0.05, YB, bz + 1.8]];
      const B = [[-0.42, 0.66, bz - 0.36], [0.42, 0.66, bz - 0.36], [0.42, 0.66, bz + 0.36], [-0.42, 0.66, bz + 0.36]];
      for (let q = 0; q < 4; q++) { const n = (q + 1) % 4; M.quad(T[q], T[n], B[n], B[q], C.body); }
      M.box(-0.5, 0.5, 0.48, 0.68, bz - 0.44, bz + 0.44, C.dark);
      M.box(-0.6, 0.6, 0.53, 0.6, bz - 0.06, bz + 0.06, C.steel);      // the gate's operating shaft
    }
    M.box(-0.32, 0.32, 0.98, YB, -ZT - 0.45, ZT + 0.45, C.dark);
    freightRunning(M, C, ZT, YT, o);
    return M.geometry();
  }

  // ---- what every freight car stands and couples on: two three-piece trucks
  // (side frames, bolster, spring nests, two wheelsets each on standard
  // gauge), crossover platforms, a ladder each end, a hand-brake wheel,
  // couplers reaching +-reach. ZT: half the body length; YT: its top.
  function freightRunning(M, C, ZT, YT, o) {
    const nW = o.wheelSides || 14;
    for (const tz of [-6.05, 6.05]) {
      for (const wz of [-0.87, 0.87]) {
        for (const s of [-1, 1]) M.cyl("x", s * 0.735, 0.46, tz + wz, 0.46, 0.07, nW, C.wheel, C.wheel);
        M.cyl("x", 0, 0.46, tz + wz, 0.08, 0.98, 6, C.steel);
      }
      for (const s of [-1, 1]) {
        const x0 = s * 0.92, x1 = s * 1.04;
        M.box(Math.min(x0, x1), Math.max(x0, x1), 0.34, 0.58, tz - 1.25, tz + 1.25, C.truck);   // the side frame
        M.box(Math.min(x0, x1), Math.max(x0, x1), 0.58, 0.8, tz - 0.42, tz + 0.42, C.truck);    // its column
        for (const sz of [-0.22, 0, 0.22]) M.cyl("x", (x0 + x1) / 2, 0.66, tz + sz, 0.08, 0.06, 6, C.steel);   // spring nest
      }
      M.box(-1.0, 1.0, 0.72, 0.92, tz - 0.32, tz + 0.32, C.truck);                               // bolster
    }
    for (const e of [-1, 1]) {
      const zO = e * (ZT + 0.42), z0 = Math.min(e * (ZT + 0.05), e * (ZT + 0.1)), z1 = Math.max(e * (ZT + 0.05), e * (ZT + 0.1));
      M.box(-1.3, 1.3, 1.02, 1.1, Math.min(e * ZT, zO), Math.max(e * ZT, zO), C.steel);
      for (const lx of [1.0, 1.4]) M.box(lx - 0.025, lx + 0.025, 1.1, YT - 0.05, z0, z1, C.steel);
      for (let y = 1.4; y < YT - 0.1; y += 0.42) M.box(1.0, 1.4, y - 0.02, y + 0.02, z0, z1, C.steel);
      if (e > 0) M.cyl("z", -0.7, YT - 0.7, ZT + 0.12, 0.28, 0.03, 10, C.dark);
      const zc = e * (ZT + 0.45), zt = e * (o.couplerReach || 8.1);
      M.box(-0.12, 0.12, 0.8, 1.0, Math.min(zc, zt), Math.max(zc, zt), C.dark);
      M.box(-0.22, 0.22, 0.74, 1.06, Math.min(zt, zt - e * 0.25), Math.max(zt, zt - e * 0.25), C.dark);
    }
  }
  const freightColors = function (body, o) {
    return Object.assign({
      body: body, post: mix(body, [0, 0, 0], 0.18), roof: mix(body, [1, 1, 1], 0.12), dark: [0.07, 0.065, 0.06],
      truck: [0.11, 0.1, 0.09], wheel: [0.2, 0.185, 0.17], steel: [0.3, 0.3, 0.3], hatch: mix(body, [0, 0, 0], 0.3),
      stencil: [0.92, 0.92, 0.88],
    }, (o && o.colors) || {});
  };

  // ================================================================
  //  THE BOXCAR: a 50 ft exterior-post car with a sliding door each side
  // ================================================================
  function boxcar(o) {
    o = o || {};
    const C = freightColors(o.body || [0.33, 0.13, 0.08], o);
    const M = new Mesher();
    const XW = 1.6, ZT = 7.45, YB = 1.12, YT = 4.05;
    // the body: sides, ends, a low-crowned roof, the floor
    for (const s of [-1, 1]) M.quad([s * XW, YB, -ZT], [s * XW, YB, ZT], [s * XW, YT, ZT], [s * XW, YT, -ZT], C.body);
    for (const e of [-1, 1]) M.quad([-XW, YB, e * ZT], [XW, YB, e * ZT], [XW, YT, e * ZT], [-XW, YT, e * ZT], C.body);
    const RF = [[XW, YT], [1.1, YT + 0.12], [0.5, YT + 0.17], [0, YT + 0.18]];
    for (const s of [-1, 1]) {
      const r = function (z) { return RF.map(function (q) { return [s * q[0], q[1], z]; }); };
      M.band(r(-ZT - 0.04), r(ZT + 0.04), function () { return C.roof; });
      for (const e of [-1, 1]) M.face([[0, YT, e * (ZT + 0.04)]].concat(r(e * (ZT + 0.04))), C.roof);
    }
    M.quad([-XW, YB, -ZT], [XW, YB, -ZT], [XW, YB, ZT], [-XW, YB, ZT], C.dark);
    // the posts (not where the door runs), the side sill, the roof's panel seams
    for (const s of [-1, 1]) {
      const x = s * XW, xi = x - s * 0.01, xo = x + s * 0.06;      // (what stands on a sheet begins inside it)
      for (let k = -7; k <= 7; k++) {
        const z = k * 0.98;
        if (z > -2.3 && z < 2.3) continue;
        M.box(Math.min(xi, xo), Math.max(xi, xo), YB + 0.1, YT - 0.06, z - 0.05, z + 0.05, C.post, "tb");
      }
      M.box(Math.min(xi, x + s * 0.08), Math.max(xi, x + s * 0.08), YB - 0.06, YB + 0.12, -ZT, ZT, C.post);
      // the sliding door (shut, a hair proud), its top track and bottom guide, two lock bars
      const xd = x + s * 0.09;
      M.box(Math.min(xi, xd), Math.max(xi, xd), YB + 0.15, YT - 0.2, -1.55, 1.55, mix(C.body, [0, 0, 0], 0.08));
      M.box(Math.min(xi, x + s * 0.13), Math.max(xi, x + s * 0.13), YT - 0.22, YT - 0.12, -3.3, 1.7, C.post);
      M.box(Math.min(xi, x + s * 0.12), Math.max(xi, x + s * 0.12), YB + 0.08, YB + 0.18, -3.3, 1.7, C.post);
      for (const lz of [-0.7, 0.7]) M.box(Math.min(xd, xd + s * 0.04), Math.max(xd, xd + s * 0.04), YB + 0.3, YT - 0.35, lz - 0.03, lz + 0.03, C.steel);
      M.quad([x + s * 0.012, 2.4, 3.0 * s], [x + s * 0.012, 2.4, 6.0 * s], [x + s * 0.012, 2.9, 6.0 * s], [x + s * 0.012, 2.9, 3.0 * s], C.stencil);
    }
    for (let k = -6; k <= 6; k++) M.box(-1.12, 1.12, YT + 0.12, YT + 0.19, k * 1.15 - 0.03, k * 1.15 + 0.03, C.post, "b");
    M.box(-0.32, 0.32, 0.92, YB, -ZT - 0.45, ZT + 0.45, C.dark);       // the centre sill
    freightRunning(M, C, ZT, YT, o);
    return M.geometry();
  }

  // ================================================================
  //  THE TANK CAR: a general-service tank on stub sills
  // ================================================================
  function tankCar(o) {
    o = o || {};
    const C = freightColors(o.body || [0.045, 0.045, 0.05], o);
    const M = new Mesher();
    const R = 1.42, YC = 2.62, ZT = 6.9, N = 16;
    // the barrel, and the two heads as shallow domes (two rings each)
    const ring = function (z, r, y) { const o2 = []; for (let k = 0; k <= N; k++) { const t = k / N * Math.PI * 2; o2.push([Math.cos(t) * r, (y || YC) + Math.sin(t) * r, z]); } return o2; };
    M.band(ring(-ZT, R), ring(ZT, R), function () { return C.body; });
    for (const e of [-1, 1]) {
      const r1 = ring(e * (ZT + 0.28), R * 0.8), r2 = ring(e * (ZT + 0.42), R * 0.42);
      M.band(ring(e * ZT, R), r1, function () { return C.body; });
      M.band(r1, r2, function () { return C.body; });
      M.face(e > 0 ? r2.slice(0, N) : r2.slice(0, N).reverse(), C.body);
    }
    // the manway on top with its walkway, the bottom outlet, the saddles on the stub sills
    const top = YC + R;
    M.box(-0.42, 0.42, top - 0.05, top + 0.28, -0.42, 0.42, C.body);
    M.box(-0.5, 0.5, top + 0.28, top + 0.36, -0.5, 0.5, C.dark);
    M.box(-0.55, 0.55, top + 0.02, top + 0.06, -1.9, 1.9, C.steel);
    for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) M.box(s * 0.53, s * 0.57, top + 0.06, top + 0.95, k * 0.6 - 0.02, k * 0.6 + 0.02, C.steel);
    for (const s of [-1, 1]) M.box(Math.min(s * 0.53, s * 0.57), Math.max(s * 0.53, s * 0.57), top + 0.9, top + 0.95, -1.9, 1.9, C.steel);
    M.box(-0.25, 0.25, YC - R - 0.45, YC - R + 0.1, -0.25, 0.25, C.dark);
    for (const e of [-1, 1]) {
      M.box(-0.34, 0.34, 0.92, YC - R + 0.35, Math.min(e * 5.2, e * (ZT + 0.45)), Math.max(e * 5.2, e * (ZT + 0.45)), C.dark);
      M.box(-1.1, 1.1, YC - R - 0.1, YC - R + 0.3, Math.min(e * 5.6, e * 6.4), Math.max(e * 5.6, e * 6.4), C.dark);
    }
    // the band of the reporting marks and the hazmat placard
    for (const s of [-1, 1]) M.quad([s * (R + 0.012), YC - 0.15, 1.8 * s], [s * (R + 0.012), YC - 0.15, 4.4 * s], [s * (R + 0.012), YC + 0.35, 4.4 * s], [s * (R + 0.012), YC + 0.35, 1.8 * s], C.stencil);
    freightRunning(M, C, ZT + 0.42, YC + 0.6, o);
    return M.geometry();
  }

  /* THE FAR CARS. Past a couple of hundred metres a freight car is a few
     pixels: the same silhouette (body, roof, the dark band of trucks and
     wheels under it) in ~50 triangles, so a yard of them costs nothing. */
  function freightFar(kind, body) {
    const M = new Mesher(), dark = [0.08, 0.075, 0.07], roof = mix(body, [1, 1, 1], 0.12);
    if (kind === "flat") {
      M.box(-1.3, 1.3, 1.08, FLAT_DECK_Y, -6.75, 6.75, body);
    } else if (kind === "tank") {
      const R = 1.42, YC = 2.62, ZT = 7.3, N = 8;
      const ring = function (z) { const r = []; for (let k = 0; k <= N; k++) { const t = k / N * Math.PI * 2; r.push([Math.cos(t) * R, YC + Math.sin(t) * R, z]); } return r; };
      M.band(ring(-ZT), ring(ZT), function () { return body; });
      M.face(ring(ZT).slice(0, N), body); M.face(ring(-ZT).slice(0, N).reverse(), body);
    } else {
      const XW = kind === "box" ? 1.6 : 1.55, ZT = kind === "box" ? 7.45 : 7.2, YB = kind === "box" ? 1.12 : 1.3, YT = kind === "box" ? 4.05 : 3.95;
      M.box(-XW, XW, YB, YT, -ZT, ZT, body, "t");
      M.quad([-XW, YT, ZT], [XW, YT, ZT], [XW, YT, -ZT], [-XW, YT, -ZT], roof);
      if (kind === "hopper") for (const bz of [-3.7, 0, 3.7]) M.box(-1.0, 1.0, 0.6, YB, bz - 1.2, bz + 1.2, body, "t");
    }
    for (const tz of [-6.05, 6.05]) M.box(-1.04, 1.04, 0.0, 0.95, tz - 1.35, tz + 1.35, dark, "b");
    M.box(-0.3, 0.3, 0.8, 1.1, -8.1, 8.1, dark);
    return M.geometry();
  }

  // ================================================================
  //  THE ISO CONTAINER: one geometry for the yard, the ship and the wagons
  // ================================================================
  /* A 40 ft (12.19 x 2.44 x 2.59 m) or 20 ft (6.06 m) dry box, local frame:
     x across, y up from the floor, z along, the DOOR END at +z. Vertex
     colours are shades (white for paint); the caller's instanceColor is the
     paint, so a whole stack block is one InstancedMesh per level.
       near  the corrugated side and end walls as real trapezoid profiles,
             the corner posts and castings, top and bottom rails, the door
             end with its two leaves, four lock rods, handles and hinges
             (~700 triangles a 40 ft box; `lean` drops the pitches to ~500)
       mid   the same box with the corrugation as light and shade bands and
             the frame and door rods drawn on (~110)
       far   a box with a darker door end (12)
     (It was two kinds of plain box: the yard's flat cuboids and the ship's
     banded one. The ship's banded box is `mid` now.) */
  const CONT = { W: 2.438, H: 2.591, L40: 12.192, L20: 6.058 };
  const _contGeo = {};
  function container(lv, o) {
    o = o || {};
    const L = o.len === 20 ? CONT.L20 : CONT.L40, key = lv + ":" + (o.len === 20 ? 20 : 40) + (o.lean ? ":lean" : "");
    if (_contGeo[key]) return _contGeo[key];
    const M = new Mesher(), W = CONT.W, H = CONT.H, hw = W / 2, hl = L / 2;
    const P = [1, 1, 1], S = [0.82, 0.82, 0.82], F = [0.9, 0.9, 0.9], D = [0.28, 0.28, 0.28], G = [0.62, 0.62, 0.62], R = [0.12, 0.12, 0.12];
    // a quad turned to face `n` (the Mesher fans from the first point)
    const qn = function (a, b, c, d, col, n) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      if (cx * n[0] + cy * n[1] + cz * n[2] < 0) M.quad(a, d, c, b, col); else M.quad(a, b, c, d, col);
    };
    const bx = function (x0, x1, y0, y1, z0, z1, col, skip) { M.box(x0, x1, y0, y1, z0, z1, col, skip); };
    const yb = 0.16, yt = H - 0.12;                     // the bottom and top side rails
    if (lv === "far") {
      bx(-hw, hw, 0, H, -hl, hl, P);
      qn([-hw, 0, hl + 0.005], [hw, 0, hl + 0.005], [hw, H, hl + 0.005], [-hw, H, hl + 0.005], S, [0, 0, 1]);
    } else if (lv === "mid") {
      const n = Math.max(8, Math.round(L / 0.6));
      for (const s of [-1, 1]) {
        const x = s * hw;
        for (let k = 0; k < n; k++) {
          const za = -hl + 0.15 + (L - 0.3) * k / n, zb = -hl + 0.15 + (L - 0.3) * (k + 1) / n;
          qn([x, yb, za], [x, yb, zb], [x, yt, zb], [x, yt, za], k % 2 ? S : P, [s, 0, 0]);
        }
        qn([x, 0, -hl], [x, 0, hl], [x, yb, hl], [x, yb, -hl], G, [s, 0, 0]);
        qn([x, yt, -hl], [x, yt, hl], [x, H, hl], [x, H, -hl], G, [s, 0, 0]);
        for (const e of [-1, 1]) qn([x, 0, e * (hl - 0.15)], [x, 0, e * hl], [x, H, e * hl], [x, H, e * (hl - 0.15)], G, [s, 0, 0]);
      }
      qn([-hw, 0, hl], [hw, 0, hl], [hw, H, hl], [-hw, H, hl], F, [0, 0, 1]);
      for (const lx of [-0.8, -0.38, 0.38, 0.8]) qn([lx - 0.03, 0.15, hl + 0.01], [lx + 0.03, 0.15, hl + 0.01], [lx + 0.03, H - 0.15, hl + 0.01], [lx - 0.03, H - 0.15, hl + 0.01], D, [0, 0, 1]);
      qn([-0.012, 0.12, hl + 0.012], [0.012, 0.12, hl + 0.012], [0.012, H - 0.12, hl + 0.012], [-0.012, H - 0.12, hl + 0.012], R, [0, 0, 1]);
      qn([-hw, 0, -hl], [hw, 0, -hl], [hw, H, -hl], [-hw, H, -hl], S, [0, 0, -1]);
      qn([-hw, H, -hl], [hw, H, -hl], [hw, H, hl], [-hw, H, hl], P, [0, 1, 0]);
      qn([-hw, 0, -hl], [hw, 0, -hl], [hw, 0, hl], [-hw, 0, hl], R, [0, -1, 0]);
    } else {
      const dep = 0.036, post = 0.15, lo = 0.01;            // (lo: a box stands on its castings and carries the next one on them; its rails keep a finger back)
      // THE SIDE WALLS: trapezoid corrugation between the corner posts
      const n = Math.max(6, Math.round((L - 2 * post) / (o.lean ? 0.9 : 0.56)));
      const za0 = -hl + post, za1 = hl - post, pz = (za1 - za0) / n;
      for (const s of [-1, 1]) {
        const xo = s * (hw - 0.002), xi = s * (hw - dep), N = [s, 0, 0];
        for (let k = 0; k < n; k++) {
          const z0 = za0 + k * pz, z1 = z0 + pz * 0.15, z2 = z0 + pz * 0.5, z3 = z0 + pz * 0.65, z4 = z0 + pz;
          qn([xo, yb, z0], [xo, yb, z1], [xo, yt, z1], [xo, yt, z0], P, N);          // outer flat
          qn([xo, yb, z1], [xi, yb, z2], [xi, yt, z2], [xo, yt, z1], F, N);          // the slope in
          qn([xi, yb, z2], [xi, yb, z3], [xi, yt, z3], [xi, yt, z2], S, N);          // inner flat
          qn([xi, yb, z3], [xo, yb, z4], [xo, yt, z4], [xi, yt, z3], F, N);          // the slope out
        }
        // the side rails, a hair proud of the wall
        bx(Math.min(s * hw, s * (hw + 0.012)), Math.max(s * hw, s * (hw + 0.012)), lo, yb, -hl, hl, G);
        bx(Math.min(s * hw, s * (hw + 0.01)), Math.max(s * hw, s * (hw + 0.01)), yt, H - lo, -hl, hl, G);
      }
      // THE FRONT END (-z): corrugated across between the posts
      {
        const m = 5, xa = -hw + post, px = (W - 2 * post) / m, zo = -hl + 0.002, zi = -hl + dep;
        for (let k = 0; k < m; k++) {
          const x0 = xa + k * px, x1 = x0 + px * 0.15, x2 = x0 + px * 0.5, x3 = x0 + px * 0.65, x4 = x0 + px;
          qn([x0, yb, zo], [x1, yb, zo], [x1, yt, zo], [x0, yt, zo], P, [0, 0, -1]);
          qn([x1, yb, zo], [x2, yb, zi], [x2, yt, zi], [x1, yt, zo], F, [0, 0, -1]);
          qn([x2, yb, zi], [x3, yb, zi], [x3, yt, zi], [x2, yt, zi], S, [0, 0, -1]);
          qn([x3, yb, zi], [x4, yb, zo], [x4, yt, zo], [x3, yt, zo], F, [0, 0, -1]);
        }
        bx(-hw, hw, lo, yb, -hl - 0.01, -hl + 0.12, G, "t");                        // bottom end rail
        bx(-hw, hw, yt, H - lo, -hl - 0.01, -hl + 0.12, G, "b");                        // top end rail
      }
      // THE DOOR END (+z): two leaves in the door frame, each with two lock
      // rods (cam keepers top and bottom), a handle, and hinges on its edge
      {
        const z = hl - 0.06, lw = (W - 2 * post) / 2;
        bx(-hw, hw, lo, 0.2, hl - 0.14, hl + 0.005, G);                             // the door sill
        bx(-hw, hw, H - 0.22, H - lo, hl - 0.14, hl + 0.005, G);                        // the header
        for (const s of [-1, 1]) {
          const xa = s > 0 ? 0.004 : -hw + post, xb = s > 0 ? hw - post : -0.004;
          qn([xa, 0.2, z], [xb, 0.2, z], [xb, H - 0.22, z], [xa, H - 0.22, z], F, [0, 0, 1]);
          for (let r = 1; r <= 3; r++) {                                              // the leaf's pressed ribs
            const y = 0.2 + r * (H - 0.42) / 4;
            bx(xa + 0.06, xb - 0.06, y - 0.045, y + 0.045, z - 0.01, z + 0.022, P);
          }
          for (const f of [0.28, 0.72]) {
            const rx = xa + (xb - xa) * f;
            bx(rx - 0.022, rx + 0.022, 0.12, H - 0.12, z + 0.03, z + 0.075, G);        // the lock rod
            bx(rx - 0.03, rx + 0.03, 1.06, 1.14, z + 0.075, z + 0.13, D, "b");        // the handle
          }
          const ex = s * (hw - post - 0.015);
          for (const y of [0.45, 1.3, 2.15]) bx(ex - 0.03, ex + 0.03, y - 0.06, y + 0.06, z - 0.01, z + 0.05, D);   // hinges
        }
        qn([-0.006, 0.2, z + 0.002], [0.006, 0.2, z + 0.002], [0.006, H - 0.22, z + 0.002], [-0.006, H - 0.22, z + 0.002], R, [0, 0, 1]);
      }
      // THE CORNER POSTS AND CASTINGS
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const x0 = sx > 0 ? hw - post : -hw, x1 = sx > 0 ? hw : -hw + post, z0 = sz > 0 ? hl - post : -hl, z1 = sz > 0 ? hl : -hl + post;
        bx(x0, x1, 0.118, H - 0.118, z0, z1, P, "tb");
        for (const y of [0, H - 0.118]) bx(x0 - 0.004, x1 + 0.004, y, y + 0.118, z0 - 0.004, z1 + 0.004, D, y ? "" : "b");
      }
      // the roof (slightly dished: a shallow crown would never be seen) and the floor
      qn([-hw + 0.04, H - 0.02, -hl + 0.04], [hw - 0.04, H - 0.02, -hl + 0.04], [hw - 0.04, H - 0.02, hl - 0.04], [-hw + 0.04, H - 0.02, hl - 0.04], S, [0, 1, 0]);
      qn([-hw, 0, -hl], [hw, 0, -hl], [hw, 0, hl], [-hw, 0, hl], R, [0, -1, 0]);
    }
    return (_contGeo[key] = M.geometry());
  }
  /* A 40 ft INTERMODAL FLAT CAR: the deck a box rides on. A fishbelly centre
     sill, side sills, the deck plate with its four container pedestals (twist
     locks), end platforms with the hand-brake wheel, and the same trucks and
     couplers the other freight cars stand on. DECK_Y is the deck top over
     the rail head: a container's floor sits there. */
  const FLAT_DECK_Y = 1.32;
  function containerFlat(o) {
    o = o || {};
    const C = freightColors(o.body || lin(0x5b5f63), o);
    const M = new Mesher();
    const XW = 1.3, ZT = 6.75, Y0 = 1.08, Y1 = FLAT_DECK_Y;
    M.box(-XW, XW, Y1 - 0.06, Y1, -ZT, ZT, C.body);                                  // the deck plate
    for (const s of [-1, 1]) M.box(Math.min(s * XW, s * (XW - 0.18)), Math.max(s * XW, s * (XW - 0.18)), Y0, Y1 - 0.06, -ZT, ZT, C.post);   // side sills
    // the fishbelly centre sill: deep at mid-car, shallow over the trucks
    const sill = [[-ZT, Y0 - 0.05], [-4.6, Y0 - 0.05], [-2.6, 0.62], [2.6, 0.62], [4.6, Y0 - 0.05], [ZT, Y0 - 0.05]];
    for (const s of [-1, 1]) {
      for (let k = 0; k < sill.length - 1; k++) {
        const a = sill[k], b = sill[k + 1], x = s * 0.24;
        M.quad([x, a[1], a[0]], [x, b[1], b[0]], [x, Y1 - 0.06, b[0]], [x, Y1 - 0.06, a[0]], C.dark);
      }
    }
    for (let k = 0; k < sill.length - 1; k++) { const a = sill[k], b = sill[k + 1]; M.quad([-0.24, a[1], a[0]], [0.24, a[1], a[0]], [0.24, b[1], b[0]], [-0.24, b[1], b[0]], C.dark); }
    // cross bearers under the deck
    for (let z = -5.4; z <= 5.41; z += 1.8) M.box(-XW + 0.18, XW - 0.18, Y0 + 0.02, Y1 - 0.06, z - 0.07, z + 0.07, C.dark, "t");
    // the pedestals and twist locks at a 40 ft box's corners
    const hz = CONT.L40 / 2 - 0.09, hx = CONT.W / 2 - 0.09;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      M.box(sx * hx - 0.1, sx * hx + 0.1, Y1, Y1 + 0.03, sz * hz - 0.12, sz * hz + 0.12, C.steel);
      M.box(sx * hx - 0.035, sx * hx + 0.035, Y1 + 0.03, Y1 + 0.06, sz * hz - 0.05, sz * hz + 0.05, C.wheel);
    }
    freightRunning(M, C, ZT, Y1 + 0.9, o);
    return M.geometry();
  }

  /* container paint: the colours of the big lines' boxes and the leasing
     pools', as typed (sRGB), with a weight each */
  const CONT_PAINT = [
    [0x2f6fa8, 6], [0x8a8d8f, 5], [0xb0412a, 5], [0x1c3f6e, 4], [0xd8d8d2, 4], [0x2e5a3a, 3], [0xc9762b, 3],
    [0x6b3e26, 3], [0xc4a12a, 2], [0x3a7f8a, 2], [0x7c1f2c, 2], [0x55595f, 2], [0xe2b33a, 1], [0x9a2e1e, 2],
  ];
  const CONT_W = CONT_PAINT.reduce(function (s, p) { return s + p[1]; }, 0);
  function containerPaint(u, fade) {
    let t = u * CONT_W, hex = CONT_PAINT[0][0];
    for (const p of CONT_PAINT) { if (t < p[1]) { hex = p[0]; break; } t -= p[1]; }
    const c = lin(hex), k = 1 - (fade || 0) * 0.22;
    return [c[0] * k + 0.02 * (fade || 0), c[1] * k + 0.012 * (fade || 0), c[2] * k];
  }

  // ================================================================
  //  THE FREIGHT YARDS: cuts of cars standing on the yard tracks
  // ================================================================
  /* Kingsport's freight yard (metroplan.js: a rail record with `yard`, six
     tracks beside the main line for over a kilometre) was laid with ballast,
     sleepers and rails and not one wagon: a yard sized for traffic nobody
     runs. Now each yard track holds cuts of cars the way a yard does: a unit
     string of grain hoppers or of tank cars, a mixed manifest of boxcars,
     hoppers and tanks, then open track; never across a level crossing, never
     on a viaduct ramp or over water. All by position hash.

     Cost: every car type is one geometry shared by every car of it, drawn as
     instances; the yard is cut into ~120 m chunks along the line, each a
     THREE.LOD of the detailed cars (~1.6k triangles a car) near and the far
     silhouettes (~70) past FAR_D, so only the chunks you stand beside are
     detailed and frustum culling works chunk by chunk. */
  const RAIL_TOP = 0.31;     // HARNESS TRAP: metro_ground.js RAIL.top (rail head over the bed), not exported
  const TRACK_SP = 4.5;      // HARNESS TRAP: metro_ground.js RAIL.sp (track centres), not exported
  function lin(hex) {
    const f = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
  }
  const h01 = function (a, b, s) {
    if (CBZ.hash01) return CBZ.hash01(a, b, s);
    const v = Math.sin(a * 12.9898 + b * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v);
  };
  let _yardKit = null;
  function yardKit() {
    if (_yardKit) return _yardKit;
    const grey = lin(0xa4a7a6), brown = lin(0x6e4632), rust = lin(0x7a3524), black = lin(0x2a2b2e);
    const lean = { wheelSides: 10 };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(mat, 0.10);
    _yardKit = {
      mat: mat,
      types: [
        { id: "hopperGrey", near: coveredHopper(Object.assign({ body: grey }, lean)), far: freightFar("hopper", grey) },
        { id: "hopperBrown", near: coveredHopper(Object.assign({ body: brown }, lean)), far: freightFar("hopper", brown) },
        { id: "box", near: boxcar(Object.assign({ body: rust }, lean)), far: freightFar("box", rust) },
        { id: "tank", near: tankCar(Object.assign({ body: black }, lean)), far: freightFar("tank", black) },
      ],
    };
    return _yardKit;
  }
  const CAR_PITCH = 16.2, CHUNK = 120;
  function fillYard(M, R) {
    const S = M.solve, r = R.r, K = yardKit();
    const offs = []; for (let t = 0; t < R.tracks; t++) offs.push(-(R.tracks - 1) * TRACK_SP / 2 + t * TRACK_SP);
    const clear = function (a) {
      for (const x of R.xings || []) if (Math.abs(a - x.pos) < x.h + 10) return false;
      for (const e of R.elev || []) if (a > e.lo - 9 && a < e.hi + 9) return false;
      for (const w of R.wetR || []) if (a > w[0] - 9 && a < w[1] + 9) return false;
      return true;
    };
    const cars = [];                          // { a, l, type }
    for (let t = 0; t < offs.length; t++) {
      let a = R.a0 + 12 + h01(R.at + t, R.a0, 0x9a1) * 40;
      let k = 0;
      while (a < R.a1 - 12 && k++ < 400) {
        const u = h01(a, R.at + t * 7, 0x9a2);
        if (u < 0.66) {
          const n = 3 + ((h01(a, R.at + t * 7, 0x9a3) * 13) | 0);
          const mode = h01(a, R.at + t * 7, 0x9a4);         // < 0.35 grain unit train, < 0.55 tanks, else manifest
          let placed = 0;
          for (let i = 0; i < n; i++) {
            const ac = a + CAR_PITCH / 2 + i * CAR_PITCH;
            if (ac + CAR_PITCH / 2 > R.a1 - 12) break;
            if (!clear(ac)) break;
            const v = h01(ac, R.at + t, 0x9a5);
            const type = mode < 0.35 ? (v < 0.75 ? 0 : 1) : mode < 0.55 ? 3 : (v < 0.45 ? 2 : v < 0.7 ? 0 : v < 0.85 ? 1 : 3);
            cars.push({ a: ac, l: offs[t], type: type });
            placed++;
          }
          a += Math.max(1, placed) * CAR_PITCH + 14 + h01(a, t, 0x9a6) * 70;
        } else {
          a += 25 + h01(a, t, 0x9a7) * 90;
        }
      }
    }
    if (!cars.length) return 0;
    // chunk along the line; one LOD per chunk, one InstancedMesh per type per level
    const chunks = new Map();
    for (const c of cars) {
      const key = Math.floor((c.a - R.a0) / CHUNK);
      let ch = chunks.get(key); if (!ch) { ch = []; chunks.set(key, ch); }
      ch.push(c);
    }
    const yawCar = r.axis === "x" ? Math.PI / 2 : 0;       // a car's +z along the track
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawCar), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
    const FAR_D = CBZ.isMobileDevice ? 140 : 240;
    const root = new THREE.Group(); root.name = "metro-" + M.id + "-freightyard";
    for (const [key, list] of chunks) {
      const aMid = R.a0 + (key + 0.5) * CHUNK;
      const lod = new THREE.LOD();
      lod.position.set(r.axis === "x" ? aMid : R.at, 0, r.axis === "x" ? R.at : aMid);
      const levels = [new THREE.Group(), new THREE.Group()];
      for (let ti = 0; ti < K.types.length; ti++) {
        const mine = list.filter(function (c) { return c.type === ti; });
        if (!mine.length) continue;
        for (let lv = 0; lv < 2; lv++) {
          const im = new THREE.InstancedMesh(lv ? K.types[ti].far : K.types[ti].near, K.mat, mine.length);
          im.name = "freight-" + K.types[ti].id + (lv ? "-far" : "");
          mine.forEach(function (c, i) {
            const y = (S.railBed ? S.railBed(R, c.a) : 0.2) + RAIL_TOP;
            const wx = r.axis === "x" ? c.a : R.at + c.l, wz = r.axis === "x" ? R.at + c.l : c.a;
            pos.set(wx - lod.position.x, y, wz - lod.position.z);
            m4.compose(pos, q, one); im.setMatrixAt(i, m4);
          });
          im.instanceMatrix.needsUpdate = true;
          im.computeBoundingSphere();
          im.castShadow = lv === 0; im.receiveShadow = true;
          levels[lv].add(im);
        }
      }
      lod.addLevel(levels[0], 0);
      lod.addLevel(levels[1], FAR_D);
      root.add(lod);
    }
    M.group.add(root);
    // the cars are solid: one oriented box per cut of cars on a track
    if (CBZ.colliders) {
      const runs = cars.slice().sort(function (p, q2) { return p.l - q2.l || p.a - q2.a; });
      let s0 = null, prev = null;
      const flush = function () {
        if (!s0) return;
        const a0 = s0.a - CAR_PITCH / 2 + 0.2, a1 = prev.a + CAR_PITCH / 2 - 0.2, l = s0.l;
        CBZ.colliders.push(r.axis === "x"
          ? { minX: a0, maxX: a1, minZ: R.at + l - 1.6, maxZ: R.at + l + 1.6, y0: 0, y1: 4.9 }
          : { minX: R.at + l - 1.6, maxX: R.at + l + 1.6, minZ: a0, maxZ: a1, y0: 0, y1: 4.9 });
      };
      for (const c of runs) {
        if (prev && c.l === prev.l && Math.abs(c.a - prev.a - CAR_PITCH) < 0.5) { prev = c; continue; }
        flush(); s0 = c; prev = c;
      }
      flush();
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    return cars.length;
  }
  const _yards = [];
  function buildYards() {
    _yards.length = 0;
    for (const M of CBZ.metroCities || []) {
      if (!M.solve || !M.solve.rails || !M.group) continue;
      for (const R of M.solve.rails) {
        if (!R.r || !R.r.yard) continue;
        let n = 0;
        try { n = fillYard(M, R); } catch (e) { console.error("[railstock] yard", M.id, e); }
        _yards.push({ city: M.id, cars: n });
      }
    }
  }
  if (CBZ.addLandmass) CBZ.addLandmass(function () { buildYards(); }, 46);
  CBZ.railYardAudit = function () { return _yards.slice(); };

  CBZ.railStock = {
    moverTrain: moverTrain, coveredHopper: coveredHopper, boxcar: boxcar, tankCar: tankCar, freightFar: freightFar, Mesher: Mesher,
    container: container, containerPaint: containerPaint, containerFlat: containerFlat, CONT: CONT, FLAT_DECK_Y: FLAT_DECK_Y,
    RAIL_TOP: RAIL_TOP, TRACK_SP: TRACK_SP, lin: lin,
  };
})();
