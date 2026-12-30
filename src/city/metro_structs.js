/* ============================================================
   city/metro_structs.js — WHAT A METRO PLAN BUILDS THAT IS NEITHER A
   BUILDING NOR THE GROUND: the elevated downtown loop, its stations, and
   the furniture of a capital's square.

   city/metroplan.js puts them in the plan as data (P.structs):
     mover      Kingsport's Downtown Loop (style "detroit"): a closed
                guideway polyline over the centre line of the arterials
                round the downtown, 8.2 m deck, columns in the median,
                three stations over the street, a stair tower each on the
                pavement.
     monuments  Karvel's square: the pylon (a stepped plinth and a tapering
                shaft of no one: no figure, no symbol, no text), the
                reviewing stand, the flag masts, the lamp standards.

   THE STATIONS (metro sweep, 2026-12). A station was a dark concrete slab
   round the track, a roof slab on eight posts and two dark glass boxes; a
   stair tower was a solid box with a dark band, reached by nothing. Now a
   station is built from what an elevated people-mover station has:
   hammerhead cross-heads on their own columns carrying two side platforms
   at the cars' floor, a yellow edge strip and a line of platform screen
   doors (posts, header, glass, the door leaves where the cars' doors
   stop), a glazed outer screen of mullions and transoms with a handrail,
   glazed end screens, a canopy roof on steel columns with its fascia and a
   roof light over the track, lamps under it, benches, a hanging name
   board, a ticket machine. The stair tower is a steel-framed glass box on
   the pavement: a scissor stair of four flights and three landings you can
   climb (every tread and landing is a walkable platform), a lift shaft,
   a street door that is an opening, and a glazed bridge from its top
   landing across the traffic lanes to the platform.

   This file draws them. It is not a parallel city system: the plan is the
   metro's, the colliders and platforms go where the metro's go, the meshes
   hang from the metro's group, and the material rides the same haze as
   the metro's ground (terrainFogScale 0.10) so it recedes with the city.
   One opaque mesh and one glass mesh per city, built at load (landmass 44,
   right after the metro registers at 43) and kept. One two-car train runs
   the loop (a single small mesh moved each frame while the camera is
   within 3 km); its body is city/railstock.js's people mover.

   Exposes CBZ.metroStructsAudit().
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;

  // sRGB-authored colours -> linear (a Lambert vertex colour is linear)
  function lin(hex) {
    const f = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
  }
  const C = {
    concrete: lin(0xb3aea4), concreteDark: lin(0x8e8a82), soffit: lin(0x9c988f), trim: lin(0x5b5f63),
    plinth: lin(0x8f8b84), pylon: lin(0xa9a59c), car: lin(0xd4d4cf),
    paving: lin(0xb8b3a8), edge: lin(0xe2b81c), steel: lin(0x3b4045), steelLight: lin(0x737a80),
    roof: lin(0x55595d), fascia: lin(0x9aa2a8), lamp: lin(0xfff3d6), sign: lin(0x1c3b66), signFrame: lin(0xd6d9db),
    wood: lin(0x8a6440), lift: lin(0x6f767c), liftDoor: lin(0xa3aaaf),
    glass: lin(0xa8c2cc), tread: lin(0x8c8880), rail: lin(0x2c3034),
    stone: lin(0xcbbfa6), stoneDark: lin(0xa89c84), flag: lin(0xb0201a), post: lin(0x26292c), globe: lin(0xfff0cc),
  };

  // ---------------------------------------------------------------------
  //  THE WRITER: flat-shaded quads into growable arrays
  // ---------------------------------------------------------------------
  function Writer() { this.p = []; this.n = []; this.c = []; this.i = []; this.v = 0; this.R = []; }
  // (R: the pieces, [first corner, one past the last, what it looks like], for apart)
  Writer.prototype.piece = function (v0, look) { this.R.push(v0, this.v, look); };
  Writer.prototype.quad = function (a, b, c, d, col) {
    // a b c d counter-clockwise seen from outside; the normal from the winding
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const q of [a, b, c, d]) { this.p.push(q[0], q[1], q[2]); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]); }
    const o = this.v; this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); this.v += 4;
  };
  // an oriented box: centre (x, z), half extents along (hw) and across (hd)
  // its yaw (along = (sin yaw, cos yaw)), from y0 to y1
  Writer.prototype.box = function (x, z, hw, hd, yaw, y0, y1, col, colTop, noBottom) {
    const s = Math.sin(yaw), c = Math.cos(yaw), v0 = this.v;
    const P = function (a, b) { return [x + a * s + b * c, 0, z + a * c - b * s]; };
    const A = [P(-hw, -hd), P(hw, -hd), P(hw, hd), P(-hw, hd)];
    const at = function (k, y) { return [A[k][0], y, A[k][2]]; };
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      this.quad(at(k, y0), at(j, y0), at(j, y1), at(k, y1), col);
    }
    this.quad(at(0, y1), at(1, y1), at(2, y1), at(3, y1), colTop || col);
    if (!noBottom) this.quad(at(3, y0), at(2, y0), at(1, y0), at(0, y0), col);
    this.piece(v0, col.join());
  };
  // a beam of w x h section between two points (4 sides, no ends)
  Writer.prototype.beam = function (a, b, w, h, col) {
    const v0 = this.v;
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
    let sx = -dz, sz = dx, sl = Math.hypot(sx, sz);
    if (sl < 1e-4) { sx = 1; sz = 0; sl = 1; }
    sx /= sl; sz /= sl;
    const ux = dy * sz, uy = dz * sx - dx * sz, uz = -dy * sx;
    const P = function (p, s, u) { return [p[0] + sx * s * w / 2 + ux * u * h / 2, p[1] + uy * u * h / 2, p[2] + sz * s * w / 2 + uz * u * h / 2]; };
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) {
      const p = cs[k], q = cs[(k + 1) % 4];
      this.quad(P(a, p[0], p[1]), P(a, q[0], q[1]), P(b, q[0], q[1]), P(b, p[0], p[1]), col);
    }
    this.piece(v0, col.join());
  };
  Writer.prototype.geometry = function () {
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

  let _mat = null, _glass = null;
  function material() {
    if (_mat) return _mat;
    _mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    // the WINDING above is not guaranteed on every box face orientation
    // (yawed boxes flip handedness), so both sides draw
    _mat.side = THREE.DoubleSide;
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(_mat, 0.10);
    return _mat;
  }
  function glassMaterial() {
    if (_glass) return _glass;
    _glass = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false });
    _glass.side = THREE.DoubleSide;
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(_glass, 0.10);
    return _glass;
  }

  // ---------------------------------------------------------------------
  //  A LOCAL FRAME (a station's, a tower's): a along the yaw, b across it
  // ---------------------------------------------------------------------
  function Frame(x, z, yaw) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    return { x: x, z: z, yaw: yaw, s: s, c: c, at: function (a, b) { return [x + a * s + b * c, z + a * c - b * s]; } };
  }
  function lbox(W, f, a0, a1, b0, b1, y0, y1, col, colTop, noBottom) {
    const p = f.at((a0 + a1) / 2, (b0 + b1) / 2);
    W.box(p[0], p[1], Math.abs(a1 - a0) / 2, Math.abs(b1 - b0) / 2, f.yaw, Math.min(y0, y1), Math.max(y0, y1), col, colTop, noBottom);
  }
  function lbeam(W, f, a0, b0, y0, a1, b1, y1, w, h, col) {
    const p = f.at(a0, b0), q = f.at(a1, b1);
    W.beam([p[0], y0, p[1]], [q[0], y1, q[1]], w, h, col);
  }
  function oriented(cx, cz, hw, hd, yaw, y0, y1) {
    // (hw along the yaw, hd across) -> the collider world's oriented record
    if (CBZ.orientedCollider) return CBZ.orientedCollider(cx, cz, hd, hw, yaw, y0, y1);
    const ac = Math.abs(Math.cos(yaw)), as = Math.abs(Math.sin(yaw));
    const ex = hw * as + hd * ac, ez = hw * ac + hd * as;
    return { minX: cx - ex, maxX: cx + ex, minZ: cz - ez, maxZ: cz + ez, y0: y0, y1: y1 };
  }
  function lcol(cols, f, a0, a1, b0, b1, y0, y1) {
    const p = f.at((a0 + a1) / 2, (b0 + b1) / 2);
    const c = oriented(p[0], p[1], Math.abs(a1 - a0) / 2, Math.abs(b1 - b0) / 2, f.yaw, Math.min(y0, y1), Math.max(y0, y1));
    cols.push(c); return c;
  }
  // a walkable floor (the platform list is axis-aligned: exact for the
  // loop's square stations, a hull for anything turned)
  function lplat(plats, f, a0, a1, b0, b1, top) {
    const cs = [f.at(a0, b0), f.at(a1, b0), f.at(a1, b1), f.at(a0, b1)];
    plats.push({ minX: Math.min(cs[0][0], cs[1][0], cs[2][0], cs[3][0]), maxX: Math.max(cs[0][0], cs[1][0], cs[2][0], cs[3][0]),
      minZ: Math.min(cs[0][1], cs[1][1], cs[2][1], cs[3][1]), maxZ: Math.max(cs[0][1], cs[1][1], cs[2][1], cs[3][1]), top: top, metroStructs: true });
  }

  // ---------------------------------------------------------------------
  //  THE GUIDEWAY: a ribbon along the closed polyline (mitred at every
  //  vertex, so the corners are continuous), a box girder with low walls
  // ---------------------------------------------------------------------
  function offsets(pts, closed) {
    const n = pts.length, out = [];
    for (let i = 0; i < n; i++) {
      const pv = pts[(i - 1 + n) % n], p = pts[i], nx_ = pts[(i + 1) % n];
      const a = closed || i > 0 ? pv : p, b = closed || i < n - 1 ? nx_ : p;
      let t1x = p.x - a.x, t1z = p.z - a.z, t2x = b.x - p.x, t2z = b.z - p.z;
      const l1 = Math.hypot(t1x, t1z) || 1, l2 = Math.hypot(t2x, t2z) || 1;
      t1x /= l1; t1z /= l1; t2x /= l2; t2z /= l2;
      let tx = t1x + t2x, tz = t1z + t2z; const lt = Math.hypot(tx, tz) || 1; tx /= lt; tz /= lt;
      // left normal of the mean tangent, scaled for the mitre
      const nx = -tz, nz = tx, cosH = Math.max(0.5, nx * -t1z + nz * t1x);
      out.push({ x: p.x, z: p.z, nx: nx / cosH, nz: nz / cosH, tx: tx, tz: tz });
    }
    return out;
  }
  function ribbon(W, O, closed, u0, u1, y0, y1, col, colTop, colBottom) {
    // the band between lateral offsets u0 < u1, from y0 to y1: top, bottom, both sides
    const n = O.length, segs = closed ? n : n - 1, v0 = W.v;
    const at = function (o, u, y) { return [o.x + o.nx * u, y, o.z + o.nz * u]; };
    for (let i = 0; i < segs; i++) {
      const a = O[i], b = O[(i + 1) % n];
      W.quad(at(a, u0, y1), at(a, u1, y1), at(b, u1, y1), at(b, u0, y1), colTop || col);          // top
      W.quad(at(b, u0, y0), at(b, u1, y0), at(a, u1, y0), at(a, u0, y0), colBottom || col);       // soffit
      W.quad(at(a, u1, y0), at(b, u1, y0), at(b, u1, y1), at(a, u1, y1), col);                    // left face
      W.quad(at(b, u0, y0), at(a, u0, y0), at(a, u0, y1), at(b, u0, y1), col);                    // right face
    }
    W.piece(v0, [col, colTop || col, colBottom || col].join("|"));      // (all of it one: a step from bay to bay would show)
  }
  function nearestYaw(pts, x, z) {
    let best = 1e9, yaw = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz; if (L2 < 1e-6) continue;
      let t = ((x - a.x) * dx + (z - a.z) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
      if (d < best) { best = d; yaw = Math.atan2(dx, dz); }
    }
    return yaw;
  }
  // the loop between arc lengths s0 < s1 (s1 may pass the loop's end), as an open polyline
  function subLoop(T, s0, s1) {
    const out = [], step = 4;
    for (let s = s0; s < s1; s += step) { const p = trackAt(T, s); out.push({ x: p.x, z: p.z }); }
    const e = trackAt(T, s1); out.push({ x: e.x, z: e.z });
    // drop near-duplicates (the corner vertices fall inside a step)
    const clean = [out[0]];
    for (let i = 1; i < out.length; i++) { const q = clean[clean.length - 1]; if (Math.hypot(out[i].x - q.x, out[i].z - q.z) > 0.3) clean.push(out[i]); }
    return clean;
  }

  // the station's numbers (metres): length, the platforms' inner and outer
  // edges off the track's centre, the platform over the deck, the roof
  const STN = { L: 34, e0: 1.45, e1: 6.3, rise: 0.75, roof: 3.7 };

  function buildMover(W, G, M, mv, cols, plats, ground) {
    const D = mv.deckY, H = mv.depth, hw = mv.width / 2;
    const T = loopTrack(mv.pts);
    // the girder (deck D-H .. D) and the running beam the cars straddle: the whole loop
    const O = offsets(mv.pts, true);
    ribbon(W, O, true, -hw, hw, D - H, D, C.concrete, C.concreteDark, C.soffit);
    ribbon(W, O, true, -0.45, 0.45, D, D + 0.32, C.trim);
    // its two parapet walls (1.05 m), broken where a station's platforms stand
    const spans = mv.stations.map(function (st) { const s = trackS(T, st.x, st.z); return [s - STN.L / 2 - 0.4, s + STN.L / 2 + 0.4]; })
      .sort(function (a, b) { return a[0] - b[0]; });
    const runs = [];
    if (!spans.length) runs.push(null);
    else for (let k = 0; k < spans.length; k++) {
      const a = spans[k][1], b = k + 1 < spans.length ? spans[k + 1][0] : spans[0][0] + T.L;
      if (b - a > 2) runs.push([a, b]);
    }
    for (const r of runs) {
      const Q = r ? offsets(subLoop(T, r[0], r[1]), false) : O;
      ribbon(W, Q, !r, -hw, -hw + 0.22, D, D + 1.05, C.concrete);
      ribbon(W, Q, !r, hw - 0.22, hw, D, D + 1.05, C.concrete);
    }
    // columns + caps (the cap reaches from the column to the girder's far side)
    for (const c of mv.cols) {
      const g = ground(c.x, c.z), yaw = nearestYaw(mv.pts, c.x, c.z);
      W.box(c.x, c.z, 0.55, 0.55, yaw, g - 0.2, D - H, C.concreteDark, null, true);
      W.box(c.x, c.z, 0.8, 1.9, yaw, D - H - 0.9, D - H, C.concreteDark);
      cols.push(oriented(c.x, c.z, 0.6, 0.6, yaw, g - 0.2, D - H));
    }
    for (const st of mv.stations) {
      const f = Frame(st.x, st.z, st.yaw);
      const bridge = stairTower(W, G, f, st, mv, cols, plats, ground);
      station(W, G, f, st, mv, cols, plats, ground, bridge);
    }
  }

  /* ONE STATION over the street, in its own frame (a along the track) */
  // a ticket machine, 0.86 m wide, back to -z: the lit header, the touch screen
  // over its card reader and keypad, note and coin slots, the tray it all lands in
  function ticketMachine(k) {
    const few = !!CBZ.isMobileDevice, B = 0x1f5f9a, S = 0xb9c0c6, D = 0x15181c, sg = few ? 8 : 14, F = 0.5;
    k.box(0, 0.05, 0.25, 0.8, 0.1, 0.44, D); k.pill(0, 0.93, 0.25, 0.86, 1.68, 0.5, S, "metal", 0, 3, 0.03, 0, 0, few ? 0 : 0.012);
    k.box(0, 1.64, F + 0.004, 0.8, 0.16, 0.012, B, "gloss"); k.box(0, 1.64, F + 0.012, 0.3, 0.026, 0.003, 0xf4f8fb, "glow"); k.box(0, 1.6, F + 0.012, 0.2, 0.014, 0.003, 0xf4f8fb, "glow");
    k.pill(-0.12, 1.3, F + 0.006, 0.52, 0.38, 0.03, D, "gloss", 0, 2, 0.014); k.box(-0.12, 1.3, F + 0.0225, 0.47, 0.295, 0.003, "ticket", "screen");
    k.pill(0.28, 1.36, F + 0.006, 0.18, 0.24, 0.024, B, "gloss", 0, 2, 0.012); k.box(0.28, 1.42, F + 0.02, 0.1, 0.012, 0.008, D); k.box(0.28, 1.4, F + 0.021, 0.12, 0.006, 0.006, 0x39e07a, "glow"); k.pill(0.28, 1.31, F + 0.02, 0.09, 0.055, 0.012, D, "gloss", 0, 2, 0.006); k.torus(0.28, 1.31, F + 0.027, 0.014, 0.0025, 0xe8eef2, "solid", 0, 0, 0, null, 12);
    k.pill(0.28, 1.05, F + 0.008, 0.16, 0.17, 0.03, S, "metal", -0.2, 2, 0.01); for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) k.box(0.24 + c * 0.04, 1.108 - r * 0.036, F + 0.03 - r * 0.0073 + 0.0085, 0.028, 0.024, 0.008, r === 3 && c !== 1 ? (c ? 0x2f9a4a : 0xc23a2e) : 0x33383d, "gloss", -0.2);
    k.pill(-0.24, 0.98, F + 0.006, 0.22, 0.09, 0.03, 0x2f7d46, "gloss", 0, 2, 0.012); k.box(-0.24, 0.985, F + 0.0225, 0.16, 0.012, 0.004, D); k.cyl(0.04, 0.98, F + 0.01, 0.04, 0.045, 0.02, S, "metal", Math.PI / 2, 0, 0, sg); k.box(0.04, 0.98, F + 0.0215, 0.005, 0.036, 0.003, D);
    k.box(-0.08, 0.66, F - 0.03, 0.5, 0.2, 0.08, 0x0d0f12); for (const e of [-1, 1]) k.box(-0.08 + e * 0.262, 0.66, F + 0.014, 0.024, 0.25, 0.03, S, "metal"); k.box(-0.08, 0.545, F + 0.02, 0.548, 0.03, 0.05, S, "metal", 0.2); k.box(-0.08, 0.7, F + 0.012, 0.49, 0.13, 0.004, 0x2a3138, "gloss", 0.12);
    k.box(0, 0.44, F + 0.0025, 0.78, 0.006, 0.004, D); k.cyl(0.34, 0.6, F + 0.006, 0.016, 0.016, 0.014, D, "metal", Math.PI / 2, 0, 0, 10); k.box(0, 0.27, F + 0.0025, 0.5, 0.05, 0.004, B, "gloss");
  }
  let kit = null;                         // open while a line is being built: its stations' machines, one mesh a finish
  function station(W, G, f, st, mv, cols, plats, ground, bridge) {
    const D = mv.deckY, FL = D + STN.rise, RT = FL + STN.roof, hl = STN.L / 2, e0 = STN.e0, e1 = STN.e1;
    const gC = ground(st.x, st.z);
    // the hammerhead cross-heads, each on its own column in the median
    for (const a of [-hl + 2.2, 0, hl - 2.2]) {
      lbox(W, f, a - 0.7, a + 0.7, -0.75, 0.75, gC - 0.2, D - 1.7, C.concreteDark, null, true);
      lbox(W, f, a - 0.8, a + 0.8, -2.7, 2.7, D - 1.7, FL - 0.32, C.concrete);
      for (const sd of [-1, 1]) {
        lbox(W, f, a - 0.65, a + 0.65, sd * 2.7, sd * (e1 - 0.15), FL - 1.15, FL - 0.32, C.concrete);
        lbeam(W, f, a, sd * 2.7, D - 1.7, a, sd * (e1 - 0.4), FL - 1.15, 1.2, 0.35, C.concrete);
      }
      lcol(cols, f, a - 0.7, a + 0.7, -0.75, 0.75, gC - 0.2, D - 1.7);
    }
    for (const sd of [-1, 1]) {
      const bi = sd * e0, bo = sd * e1;
      // the platform: slab and its outer edge beam; the yellow edge strip
      lbox(W, f, -hl, hl, bi, bo, FL - 0.32, FL, C.concrete, C.paving, false);
      lbox(W, f, -hl + 0.012, hl - 0.012, sd * (e0 + 0.012), sd * (mv.width / 2), D, FL - 0.32, C.concreteDark, null, true);   // down onto the girder
      lbox(W, f, -hl, hl, sd * (e1 - 0.35), sd * (e1 - 0.012), FL - 0.95, FL - 0.32, C.concreteDark);
      lbox(W, f, -hl, hl, bi, sd * (e0 + 0.5), FL, FL + 0.015, C.edge, C.edge, true);
      lplat(plats, f, -hl, hl, bi, bo, FL);
      // the platform screen doors: posts, the header with its display, glass,
      // and the door leaves where the cars' doors stop (the train halts centred)
      const ps = sd * (e0 + 0.08);
      const nP = 16;
      for (let k = 0; k <= nP; k++) {
        const a = -hl + 0.3 + k * (STN.L - 0.6) / nP;
        lbox(W, f, a - 0.06, a + 0.06, ps - 0.07, ps + 0.07, FL, FL + 2.25, C.steel, null, true);
      }
      lbox(W, f, -hl + 0.3, hl - 0.3, ps - 0.1, ps + 0.1, FL + 2.25, FL + 2.55, C.steel, C.steel);
      for (const ad of [-6, 6]) {
        lbox(W, f, ad - 0.04, ad + 0.04, ps - 0.03, ps + 0.03, FL, FL + 2.25, C.steelLight, null, true);   // the leaves' meeting line
        lbox(W, f, ad - 1.0, ad + 1.0, ps - 0.04, ps + 0.04, FL + 1.0, FL + 1.06, C.steelLight, null, true); // their push bars
        lbox(W, f, ad - 0.5, ad + 0.5, ps - 0.11 * sd - 0.01, ps - 0.11 * sd + 0.01, FL + 2.3, FL + 2.5, C.lamp, null, true); // the display
      }
      lbox(G, f, -hl + 0.3, hl - 0.3, ps - 0.015, ps + 0.015, FL + 0.03, FL + 2.25, C.glass, null, true);
      lcol(cols, f, -hl, hl, ps - 0.1, ps + 0.1, FL - 0.4, FL + 2.55);
      // the outer glazed screen (mullions, the rail, the transom, glass), with
      // the bridge's opening on the stair's side
      const os = sd * (e1 - 0.12);
      const gap = bridge && bridge.sd === sd ? bridge.a : null;
      const pieces = gap ? [[-hl, gap[0]], [gap[1], hl]] : [[-hl, hl]];
      for (const pc of pieces) {
        if (pc[1] - pc[0] < 0.3) continue;
        const n = Math.max(1, Math.round((pc[1] - pc[0]) / 1.7));
        for (let k = 0; k <= n; k++) {
          const a = pc[0] + k * (pc[1] - pc[0]) / n;
          lbox(W, f, a - 0.05, a + 0.05, os - 0.08, os + 0.08, FL, RT - 0.3, C.steel, null, true);
        }
        lbox(W, f, pc[0], pc[1], os - 0.09, os + 0.09, FL + 1.0, FL + 1.08, C.steelLight, null, false);
        lbox(W, f, pc[0], pc[1], os - 0.06, os + 0.06, FL + 2.7, FL + 2.78, C.steel, null, false);
        lbox(W, f, pc[0], pc[1], sd * (e1 - 0.38), sd * (e1 - 0.3), FL + 0.92, FL + 0.97, C.steelLight, null, false);   // the handrail inside
        lbox(G, f, pc[0], pc[1], os - 0.015, os + 0.015, FL + 0.05, RT - 0.3, C.glass, null, true);
        lcol(cols, f, pc[0], pc[1], os - 0.12, os + 0.12, FL - 0.4, RT);
      }
      // the end screens: across the platform, from the screen doors to the wall
      for (const ae of [-hl, hl]) {
        const b0 = sd * (e0 + 0.15), b1 = sd * (e1 - 0.12);
        for (const b of [b0, (b0 + b1) / 2, b1]) lbox(W, f, ae - 0.06, ae + 0.06, b - 0.05, b + 0.05, FL, RT - 0.3, C.steel, null, true);
        lbox(W, f, ae - 0.06, ae + 0.06, b0, b1, FL + 1.0, FL + 1.08, C.steelLight, null, false);
        lbox(G, f, ae - 0.015, ae + 0.015, b0, b1, FL + 0.05, RT - 0.3, C.glass, null, true);
        lcol(cols, f, ae - 0.1, ae + 0.1, b0, b1, FL - 0.4, RT);
      }
      // the canopy's columns on the outer edge
      for (let k = 0; k <= 4; k++) {
        const a = -hl + 0.6 + k * (STN.L - 1.2) / 4;
        lbox(W, f, a - 0.13, a + 0.13, sd * (e1 - 0.55), sd * (e1 - 0.29), FL, RT, C.steel, null, true);
      }
      // benches against the outer screen
      for (const a of [-10, 10]) {
        const bb0 = sd * (e1 - 1.25), bb1 = sd * (e1 - 0.7);
        lbox(W, f, a - 1.0, a + 1.0, bb0, bb1, FL + 0.42, FL + 0.48, C.wood);
        lbox(W, f, a - 1.0, a + 1.0, sd * (e1 - 0.76), sd * (e1 - 0.7), FL + 0.48, FL + 0.92, C.wood);
        for (const l of [-0.85, 0.85]) lbox(W, f, a + l - 0.04, a + l + 0.04, bb0, bb1, FL, FL + 0.42, C.steel, null, true);
      }
      // the name board hung from the roof, and the ticket machine
      const nb = sd * (e0 + 1.9);
      lbox(W, f, -1.55, 1.55, nb - 0.09, nb + 0.09, RT - 1.0, RT - 0.42, C.signFrame);
      lbox(W, f, -1.45, 1.45, nb - 0.11, nb + 0.11, RT - 0.95, RT - 0.47, C.sign);
      for (const l of [-1.2, 1.2]) lbox(W, f, l - 0.02, l + 0.02, nb - 0.02, nb + 0.02, RT - 0.42, RT, C.steel, null, true);
      if (kit) {
        const p = f.at(hl - 3.2, sd * (e1 - 0.42));
        kit.frame(p[0], FL, p[1], Math.atan2(-sd * f.c, sd * f.s)); ticketMachine(kit);
      }
      // lamps under the canopy
      for (let a = -hl + 3; a <= hl - 3 + 0.01; a += 4.7) lbox(W, f, a - 0.6, a + 0.6, sd * (e0 + 2.4) - 0.12, sd * (e0 + 2.4) + 0.12, RT - 0.1, RT - 0.02, C.lamp, null, false);
    }
    // the roof over the whole station: soffit under, roofing on top, the
    // fascia all round, a roof light over the track
    lbox(W, f, -hl - 0.9, hl + 0.9, -e1 - 0.6, e1 + 0.6, RT, RT + 0.3, C.soffit, C.roof, false);
    lbox(W, f, -hl - 0.9, hl + 0.9, -e1 - 0.72, -e1 - 0.6, RT - 0.25, RT + 0.5, C.fascia);
    lbox(W, f, -hl - 0.9, hl + 0.9, e1 + 0.6, e1 + 0.72, RT - 0.25, RT + 0.5, C.fascia);
    lbox(W, f, -hl - 1.02, -hl - 0.9, -e1 - 0.72, e1 + 0.72, RT - 0.25, RT + 0.5, C.fascia);
    lbox(W, f, hl + 0.9, hl + 1.02, -e1 - 0.72, e1 + 0.72, RT - 0.25, RT + 0.5, C.fascia);
    lbox(G, f, -hl + 2.02, hl - 2.02, -1.7, 1.7, RT + 0.3, RT + 0.85, C.glass, null, true);
    for (const b of [-1.7, 1.7]) lbox(W, f, -hl + 2, hl - 2, b - 0.06, b + 0.06, RT + 0.3, RT + 0.9, C.steel, null, true);
  }

  /* THE STAIR TOWER on the pavement and its bridge to the platform. Tower
     frame: u along the station, v across it, outward (away from the street)
     positive; mirrored so its top landing is at the end nearer the
     station. Returns the bridge's opening in the station's screen. */
  function stairTower(W, G, f, st, mv, cols, plats, ground) {
    const t = st.stair;
    if (!t) return null;
    const D = mv.deckY, FL = D + STN.rise;
    const dx = t.x - st.x, dz = t.z - st.z;
    const aT = dx * f.s + dz * f.c, bT = dx * f.c - dz * f.s;
    const out = bT >= 0 ? 1 : -1, um = aT >= 0 ? 1 : -1;
    const g = ground(t.x, t.z);
    const TW = (t.w || 4.8) / 2, TD = (t.d || 7.6) / 2;
    // tower (u, v) -> station (a, b)
    const A = function (u) { return aT + um * u; }, B = function (v) { return bT + out * v; };
    const tb = function (u0, u1, v0, v1, y0, y1, col, top, nb) { lbox(W, f, A(u0), A(u1), B(v0), B(v1), y0, y1, col, top, nb); };
    const tg = function (u0, u1, v0, v1, y0, y1) { lbox(G, f, A(u0), A(u1), B(v0), B(v1), y0, y1, C.glass, null, true); };
    const tc = function (u0, u1, v0, v1, y0, y1) { return lcol(cols, f, A(u0), A(u1), B(v0), B(v1), y0, y1); };
    const tp = function (u0, u1, v0, v1, top) { lplat(plats, f, A(u0), A(u1), B(v0), B(v1), top); };
    const top = FL + 3.0, H = FL - g, hR = H / 4;
    // the slab it stands on, its top floor, its roof and fascia
    tb(-TD, TD, -TW, TW, g - 0.1, g + 0.06, C.concrete, C.paving);
    tb(-TD + 0.1, -1.7, -TW + 0.1, 0, FL - 0.25, FL, C.concrete, C.paving);                // the top landing
    tb(-TD + 0.1, 1.35, 0, TW - 0.1, FL - 0.25, FL, C.concrete, C.paving);                 // the lift lobby at the top
    tp(-TD + 0.1, -1.7, -TW + 0.1, 0, FL); tp(-TD + 0.1, 1.35, 0, TW - 0.1, FL);
    tb(-TD - 0.3, TD + 0.3, -TW - 0.3, TW + 0.3, top, top + 0.3, C.soffit, C.roof);
    tb(-TD - 0.4, TD + 0.4, -TW - 0.4, TW + 0.4, top + 0.3, top + 0.55, C.fascia, C.roof);
    // the steel frame: corner and middle columns, a transom at every landing
    for (const u of [-TD + 0.12, 0, TD - 0.12]) for (const v of [-TW + 0.12, TW - 0.12]) tb(u - 0.12, u + 0.12, v - 0.12, v + 0.12, g, top, C.steel, null, true);
    for (const v of [-TW + 0.12, TW - 0.12]) for (let k = 1; k <= 4; k++) tb(-TD, TD, v - 0.1, v + 0.1, g + k * hR - 0.12, g + k * hR + 0.05, C.steel, null, false);
    for (const u of [-TD + 0.12, TD - 0.12]) for (let k = 1; k <= 4; k++) tb(u - 0.1, u + 0.1, -TW, TW, g + k * hR - 0.12, g + k * hR + 0.05, C.steel, null, false);
    // the glass walls, with the street door (the outward face, at the
    // stair's foot) and the bridge (the street face, at the top landing) left open
    const door = [-TD + 0.6, -TD + 2.3], brg = [-TD + 0.2, -TD + 2.0];
    // outward face: split around the street doorway [door[0], door[1]] x [g, g + 2.45]
    tg(-TD + 0.12, door[0] - 0.04, TW - 0.12, TW - 0.08, g + 0.06, top);
    tg(door[1] + 0.04, TD - 0.12, TW - 0.12, TW - 0.08, g + 0.06, top);
    tg(door[0] - 0.04, door[1] + 0.04, TW - 0.12, TW - 0.08, g + 2.52, top);
    // street face: split around the upper bridge portal [brg[0], brg[1]] x [FL, top]
    tg(-TD + 0.12, TD - 0.12, -TW + 0.08, -TW + 0.12, g + 0.06, FL - 0.06);
    tg(-TD + 0.12, brg[0], -TW + 0.08, -TW + 0.12, FL - 0.06, top);
    tg(brg[1], TD - 0.12, -TW + 0.08, -TW + 0.12, FL - 0.06, top);
    tg(-TD + 0.08, -TD + 0.12, -TW + 0.12, TW - 0.12, g + 0.06, top);
    tg(TD - 0.12, TD - 0.08, -TW + 0.12, TW - 0.12, g + 0.06, top);
    // the door frame and its canopy; the bridge's portal
    tb(door[0] - 0.08, door[0], TW - 0.16, TW, g, g + 2.4, C.steel, null, true);
    tb(door[1], door[1] + 0.08, TW - 0.16, TW, g, g + 2.4, C.steel, null, true);
    tb(door[0] - 0.08, door[1] + 0.08, TW - 0.16, TW, g + 2.4, g + 2.55, C.steel);
    tb(door[0] - 0.4, door[1] + 0.4, TW, TW + 1.3, g + 2.7, g + 2.85, C.steel, C.roof);
    // walls as colliders: four sides, the door and the bridge opening cut out
    tc(-TD, TD, TW - 0.15, TW, g + 2.5, top);                     // outward face over the door's head
    tc(-TD, door[0], TW - 0.15, TW, g - 0.2, g + 2.5);
    tc(door[1], TD, TW - 0.15, TW, g - 0.2, g + 2.5);
    tc(-TD, TD, -TW, -TW + 0.15, g - 0.2, FL - 0.1);              // street face under the bridge
    tc(brg[1], TD, -TW, -TW + 0.15, FL - 0.1, top);
    tc(-TD, brg[0], -TW, -TW + 0.15, FL - 0.1, top);
    tc(-TD, -TD + 0.15, -TW, TW, g - 0.2, top);
    tc(TD - 0.15, TD, -TW, TW, g - 0.2, top);
    // the lift shaft (overrun over the roof), its doors at the street and the top
    tb(1.45, TD - 0.15, 0.15, TW - 0.15, g, top + 1.4, C.lift, C.roof);
    tb(1.43, 1.45, 0.75, 1.75, g + 0.06, g + 2.2, C.liftDoor, null, true);
    tb(1.43, 1.45, 0.75, 1.75, FL, FL + 2.2, C.liftDoor, null, true);
    tc(1.45, TD - 0.15, 0.15, TW - 0.15, g - 0.2, top + 1.4);
    // THE SCISSOR STAIR: four flights in two lanes between landings at the
    // tower's ends; every tread and landing is a floor you stand on
    const lanes = [[-TW + 0.15, -1.2], [-1.1, -0.05]];
    const runA = -1.7, runB = 1.3, nT = 11, dU = (runB - runA) / nT;
    for (let k = 0; k < 4; k++) {
      const lane = lanes[k & 1], y0 = g + k * hR, up = (k & 1) === 0;      // lane A runs +u, lane B back -u
      for (let i = 0; i < nT; i++) {
        const yt = y0 + (i + 1) * hR / nT;
        const u0 = up ? runA + i * dU : runB - (i + 1) * dU, u1 = u0 + dU;
        tb(u0, u1, lane[0], lane[1], yt - hR / nT - 0.1, yt, C.tread, C.tread, false);
        tp(u0, u1, lane[0], lane[1], yt);
      }
      // the stringers and the handrails on both sides of the flight
      const ua = up ? runA : runB, ub = up ? runB : runA;
      for (const v of lane) {
        lbeam(W, f, A(ua), B(v), y0 - 0.15, A(ub), B(v), y0 + hR - 0.15, 0.08, 0.3, C.steel);
        lbeam(W, f, A(ua), B(v), y0 + 0.95, A(ub), B(v), y0 + hR + 0.95, 0.05, 0.05, C.rail);
      }
      // the landing it arrives on (the last one is the top floor, above)
      if (k < 3) {
        const yl = y0 + hR, atEnd = up ? [runB, TD - 0.1] : [-TD + 0.1, runA];
        tb(atEnd[0], atEnd[1], -TW + 0.15, -0.05, yl - 0.25, yl, C.concrete, C.tread);
        tp(atEnd[0], atEnd[1], -TW + 0.15, -0.05, yl);
      }
    }
    // the rail between the two lanes, up the flights' middle
    lbeam(W, f, A(runA), B(-1.15), g + 0.95, A(runB), B(-1.15), g + hR + 0.95, 0.06, 0.06, C.rail);
    // THE BRIDGE from the top landing, over the traffic lanes, to the platform
    const bA = [Math.min(A(brg[0]), A(brg[1])), Math.max(A(brg[0]), A(brg[1]))];
    const hl = STN.L / 2;
    if (bA[1] < -hl + 0.5 || bA[0] > hl - 0.5) return null;
    bA[0] = Math.max(bA[0], -hl + 0.3); bA[1] = Math.min(bA[1], hl - 0.3);
    const sd = out, b0 = sd * STN.e1, b1 = B(-TW);
    lbox(W, f, bA[0], bA[1], b0, b1, FL - 0.35, FL, C.concrete, C.paving);
    lbox(W, f, bA[0] - 0.15, bA[1] + 0.15, b0, b1, FL + 2.65, FL + 2.9, C.soffit, C.roof);
    lplat(plats, f, bA[0], bA[1], b0, b1, FL);
    for (const a of bA) {
      const nM = Math.max(1, Math.round(Math.abs(b1 - b0) / 1.5));
      for (let k = 0; k <= nM; k++) { const b = b0 + (b1 - b0) * k / nM; lbox(W, f, a - 0.05, a + 0.05, b - 0.05, b + 0.05, FL, FL + 2.65, C.steel, null, true); }
      lbox(W, f, a - 0.05, a + 0.05, b0, b1, FL + 1.0, FL + 1.08, C.steelLight, null, false);
      lbox(G, f, a - 0.015, a + 0.015, b0, b1, FL + 0.05, FL + 2.65, C.glass, null, true);
      lcol(cols, f, a - 0.1, a + 0.1, b0, b1, FL - 0.4, FL + 2.9);
    }
    return { sd: sd, a: bA };
  }

  // ---------------------------------------------------------------------
  //  THE SQUARE'S FURNITURE (Karvel)
  // ---------------------------------------------------------------------
  // the pylon: three stepped tiers and a tapering square shaft
  function buildPylon(W, m, cols, ground) {
    const g = ground(m.x, m.z);
    const b = m.base || 38, h = m.h || 82;
    const tiers = [[b / 2, 1.2], [b / 2 - 5, 1.2], [b / 2 - 10, 1.4]];
    let y = g;
    for (const t of tiers) { W.box(m.x, m.z, t[0], t[0], 0, y - 0.3, y + t[1], C.plinth, C.plinth, true); y += t[1]; }
    cols.push({ minX: m.x - b / 2, maxX: m.x + b / 2, minZ: m.z - b / 2, maxZ: m.z + b / 2, y0: g - 0.3, y1: g + 1.2 });
    cols.push({ minX: m.x - b / 2 + 5, maxX: m.x + b / 2 - 5, minZ: m.z - b / 2 + 5, maxZ: m.z + b / 2 - 5, y0: g - 0.3, y1: g + 2.4 });
    cols.push({ minX: m.x - b / 2 + 10, maxX: m.x + b / 2 - 10, minZ: m.z - b / 2 + 10, maxZ: m.z + b / 2 - 10, y0: g - 0.3, y1: y });
    const r0 = 3.6, r1 = 1.2, n = 6;
    for (let k = 0; k < n; k++) {
      const ya = y + h * k / n, yb = y + h * (k + 1) / n;
      const ra = r0 + (r1 - r0) * k / n, rb = r0 + (r1 - r0) * (k + 1) / n;
      const P = function (sx, sz, r, yy) { return [m.x + sx * r, yy, m.z + sz * r]; };
      const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let q = 0; q < 4; q++) {
        const a = cs[q], bb = cs[(q + 1) % 4];
        W.quad(P(a[0], a[1], ra, ya), P(bb[0], bb[1], ra, ya), P(bb[0], bb[1], rb, yb), P(a[0], a[1], rb, yb), C.pylon);
      }
    }
    W.box(m.x, m.z, r1 + 0.25, r1 + 0.25, 0, y + h, y + h + 0.6, C.plinth);
    cols.push({ minX: m.x - r0, maxX: m.x + r0, minZ: m.z - r0, maxZ: m.z + r0, y0: y, y1: y + h });
  }
  /* THE REVIEWING STAND under the tower: a granite podium with its front
     wall and the leaders' balcony in the middle, three stepped terraces
     rising to the back wall and its parapet, stairs at both ends, and the
     steps down from the balcony to the square. Facing +z (face 1) or -z. */
  function buildTribune(W, m, cols, plats, ground) {
    const g = ground(m.x, m.z), hw = (m.w || 64) / 2, hd = (m.d || 10) / 2, H = m.h || 6.2;
    const fz = m.face < 0 ? -1 : 1;
    const f = Frame(m.x, m.z, Math.PI / 2);                       // a along x, b along -z
    const Z = function (v) { return -fz * v; };                    // v: toward the square positive
    const bx = function (a0, a1, v0, v1, y0, y1, col, top) { lbox(W, f, a0, a1, Z(v0), Z(v1), y0, y1, col, top); };
    const cl = function (a0, a1, v0, v1, y0, y1) { lcol(cols, f, a0, a1, Z(v0), Z(v1), y0, y1); };
    // the terraces, back to front
    const tiers = [[-hd, -hd + 3.2, H - 1.2], [-hd + 3.2, -hd + 6.0, H - 2.6], [-hd + 6.0, hd, 2.4]];
    for (const t of tiers) {
      bx(-hw, hw, t[0], t[1], g - 0.2, g + t[2], C.stone, C.stoneDark);
      cl(-hw, hw, t[0], t[1], g - 0.2, g + t[2]);
      lplat(plats, f, -hw, hw, Z(t[0]), Z(t[1]), g + t[2]);
    }
    // the back wall's parapet, the front wall's coping, pilasters
    bx(-hw - 0.4, hw + 0.4, -hd - 0.4, -hd, g - 0.2, g + H + 1.0, C.stoneDark, C.stone);
    for (const sa of [-1, 1]) bx(sa * 9.2, sa * hw, hd - 0.5, hd, g + 2.4, g + 3.4, C.stoneDark, C.stone);
    for (let a = -hw + 2; a <= hw - 2 + 0.01; a += (2 * hw - 4) / 8) bx(a - 0.45, a + 0.45, hd, hd + 0.25, g - 0.2, g + 2.4, C.stoneDark);
    // the balcony in the middle, its steps down to the square
    bx(-9, 9, hd, hd + 2.2, g - 0.2, g + 2.4, C.stone, C.stoneDark);
    bx(-9.2, 9.2, hd + 1.9, hd + 2.3, g + 2.4, g + 3.45, C.stoneDark, C.stone);
    lplat(plats, f, -9, 9, Z(hd), Z(hd + 2.2), g + 2.4);
    for (let k = 0; k < 4; k++) {
      const v0 = hd + 2.3 + k * 0.9, y1 = g + 2.4 - (k + 1) * 0.6;
      if (y1 <= g) break;
      bx(-6, 6, v0, v0 + 0.9, g - 0.2, y1, C.stone, C.stoneDark);
      lplat(plats, f, -6, 6, Z(v0), Z(v0 + 0.9), y1);
    }
    cl(-9.2, 9.2, hd, hd + 2.3, g - 0.2, g + 2.4);
    // stairs up at both ends
    for (const sa of [-1, 1]) {
      for (let k = 0; k < 8; k++) {
        const a0 = sa * (hw + 0.2 + k * 0.32), y1 = g + (8 - k) * 0.3;
        bx(Math.min(a0, a0 + sa * 0.32), Math.max(a0, a0 + sa * 0.32), -hd + 6.0, hd, g - 0.2, y1, C.stone, C.stoneDark);
        lplat(plats, f, Math.min(a0, a0 + sa * 0.32), Math.max(a0, a0 + sa * 0.32), Z(-hd + 6.0), Z(hd), y1);
      }
    }
  }
  /* THE FLAG MASTS: n tapered steel masts in a row, a ball on each, a
     plain red flag on its halyard near the top */
  function buildMasts(W, m, cols, ground) {
    const n = m.n || 13, half = m.half || 90, h = m.h || 20;
    for (let k = 0; k < n; k++) {
      const x = m.x - half + (2 * half) * k / Math.max(1, n - 1), z = m.z, g = ground(x, z);
      W.box(x, z, 0.5, 0.5, 0, g - 0.2, g + 0.5, C.stoneDark, C.stone);
      const segs = 4;
      for (let s = 0; s < segs; s++) {
        const r = 0.16 - s * 0.025, y0 = g + 0.5 + (h - 0.5) * s / segs, y1 = g + 0.5 + (h - 0.5) * (s + 1) / segs;
        W.box(x, z, r, r, 0, y0, y1, C.steelLight, null, true);
      }
      W.box(x, z, 0.14, 0.14, 0, g + h, g + h + 0.28, C.globe);
      // the flag: a sheet on the mast's lee side, a little wave in it
      const fy0 = g + h - 2.6, fy1 = g + h - 0.3, fl = 3.6;
      const wv = function (t) { return Math.sin(t * Math.PI * 1.4 + k) * 0.18 * t; };
      for (let s = 0; s < 3; s++) {
        const t0 = s / 3, t1 = (s + 1) / 3;
        W.quad([x + 0.12 + fl * t0, fy0, z + wv(t0)], [x + 0.12 + fl * t1, fy0, z + wv(t1)], [x + 0.12 + fl * t1, fy1, z + wv(t1)], [x + 0.12 + fl * t0, fy1, z + wv(t0)], C.flag);
      }
      cols.push({ minX: x - 0.5, maxX: x + 0.5, minZ: z - 0.5, maxZ: z + 0.5, y0: g - 0.2, y1: g + h });
    }
  }
  /* THE LAMP STANDARDS round the square: a plinth, a fluted shaft, a
     crossbar with three lanterns */
  function buildLamps(W, m, cols, ground) {
    const hw = m.hw || 100, hd = m.hd || 80, step = m.step || 30;
    const pts = [];
    for (let a = -hw; a <= hw + 0.01; a += (2 * hw) / Math.max(1, Math.round(2 * hw / step))) { pts.push([m.x + a, m.z - hd]); pts.push([m.x + a, m.z + hd]); }
    for (let b = -hd + step; b < hd - step / 2; b += (2 * hd) / Math.max(1, Math.round(2 * hd / step))) { pts.push([m.x - hw, m.z + b]); pts.push([m.x + hw, m.z + b]); }
    for (const p of pts) {
      const g = ground(p[0], p[1]);
      W.box(p[0], p[1], 0.42, 0.42, 0, g - 0.2, g + 0.9, C.stoneDark, C.stone);
      W.box(p[0], p[1], 0.16, 0.16, 0, g + 0.9, g + 6.2, C.post, null, true);
      W.box(p[0], p[1], 0.11, 0.11, Math.PI / 4, g + 0.9, g + 6.0, C.post, null, true);
      W.box(p[0], p[1], 1.0, 0.07, 0, g + 6.1, g + 6.25, C.post);
      for (const o of [-0.95, 0, 0.95]) {
        const y = o === 0 ? g + 6.5 : g + 6.0;
        // (along z: a box with no turn has its first half width there, and the
        // crossbar runs that way. The two outer lanterns hung beside it in the air)
        W.box(p[0], p[1] + o, 0.2, 0.2, 0, y, y + 0.42, C.globe);
        W.box(p[0], p[1] + o, 0.24, 0.24, 0, y + 0.42, y + 0.5, C.post);
      }
      W.box(p[0], p[1], 0.06, 0.06, 0, g + 6.2, g + 6.52, C.post, null, true);      // the middle one's neck
      cols.push({ minX: p[0] - 0.42, maxX: p[0] + 0.42, minZ: p[1] - 0.42, maxZ: p[1] + 0.42, y0: g - 0.2, y1: g + 6.2 });
    }
  }

  // ---------------------------------------------------------------------
  //  THE TRAIN: two cars that run the loop, stopping at every station
  // ---------------------------------------------------------------------
  // (city/railstock.js builds it: two real people-mover cars, not two bricks)
  function trainMesh() {
    if (!CBZ.railStock) return new THREE.Group();
    const geo = CBZ.railStock.moverTrain({ halfLen: 5.5, gap: 1.0, colors: {
      body: C.car, stripe: lin(0x1f4f8a), door: lin(0xc6c7c2), glass: lin(0x2a3440), seal: lin(0x1a1c1f),
      skirt: lin(0x5b5f63), under: lin(0x2a2c2e), roof: lin(0xbcbdb9), pod: lin(0xc8c9c5),
      lamp: lin(0xfff4dc), tail: lin(0xb0201a), sign: lin(0x141516), signLit: lin(0xffb030),
      bogie: lin(0x26282a), wheel: lin(0x3a3c3e), bellows: lin(0x2b2d30) } });
    const m = new THREE.Mesh(geo, material());
    m.castShadow = true; m.receiveShadow = true; m.name = "metro-mover-train";
    return m;
  }
  function loopTrack(pts) {
    const segs = []; let L = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l < 1e-6) continue;
      segs.push({ a: a, b: b, l: l, s: L }); L += l;
    }
    return { segs: segs, L: L };
  }
  function trackAt(T, s) {
    s = ((s % T.L) + T.L) % T.L;
    let lo = 0, hi = T.segs.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T.segs[m].s <= s) lo = m; else hi = m - 1; }
    const g = T.segs[lo], t = (s - g.s) / g.l;
    return { x: g.a.x + (g.b.x - g.a.x) * t, z: g.a.z + (g.b.z - g.a.z) * t, yaw: Math.atan2(g.b.x - g.a.x, g.b.z - g.a.z) };
  }
  function trackS(T, x, z) {
    let best = 1e9, bs = 0;
    for (const g of T.segs) {
      const dx = g.b.x - g.a.x, dz = g.b.z - g.a.z;
      let t = ((x - g.a.x) * dx + (z - g.a.z) * dz) / (g.l * g.l); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - g.a.x - dx * t, z - g.a.z - dz * t);
      if (d < best) { best = d; bs = g.s + g.l * t; }
    }
    return bs;
  }

  // ---------------------------------------------------------------------
  //  BUILD — every metro city with structs
  // ---------------------------------------------------------------------
  const _audit = { cities: [], trains: 0 };
  const trains = [];
  function build(city) {
    _audit.cities.length = 0; trains.length = 0;
    for (const M of CBZ.metroCities || []) {
      const S = M.plan && M.plan.structs;
      if (!S || !M.group) continue;
      const T0 = performance.now();
      const ground = function (x, z) {
        const y = M.solve && M.solve.heightAt ? M.solve.heightAt(x, z) : null;
        return y == null ? 0.16 : y;
      };
      const W = new Writer(), G = new Writer(), cols = [], plats = [];
      kit = S.mover && CBZ.storeFixtureKit && CBZ.screens ? CBZ.storeFixtureKit.create() : null;
      if (S.mover) buildMover(W, G, M.plan, S.mover, cols, plats, ground);
      if (kit) { kit.build(M.group); kit = null; }
      for (const m of S.monuments || []) {
        if (m.kind === "tribune") buildTribune(W, m, cols, plats, ground);
        else if (m.kind === "masts") buildMasts(W, m, cols, ground);
        else if (m.kind === "lamps") buildLamps(W, m, cols, ground);
        else buildPylon(W, m, cols, ground);
      }
      if (!W.v) continue;
      const mesh = new THREE.Mesh(W.geometry(), material());
      mesh.name = "metro-" + M.id + "-structs";
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.userData = { metro: M.id, structs: true };
      M.group.add(mesh);
      let glass = null;
      if (G.v) {
        glass = new THREE.Mesh(G.geometry(), glassMaterial());
        glass.name = "metro-" + M.id + "-structs-glass";
        glass.renderOrder = 2;
        glass.matrixAutoUpdate = false; glass.updateMatrix();
        glass.userData = { metro: M.id, structs: true };
        M.group.add(glass);
      }
      for (const c of cols) { c.ref = mesh; CBZ.colliders.push(c); }
      if (cols.length && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      if (plats.length) { CBZ.platforms = CBZ.platforms || []; for (const p of plats) CBZ.platforms.push(p); }
      if (S.mover) {
        const tm = trainMesh(), T = loopTrack(S.mover.pts);
        tm.userData = { metro: M.id };
        M.group.add(tm);
        const stops = S.mover.stations.map(function (st) { return trackS(T, st.x, st.z); }).sort(function (a, b) { return a - b; });
        trains.push({ mesh: tm, T: T, y: S.mover.deckY, stops: stops, s: stops[0] || 0, wait: 12, M: M });
      }
      M.structs = { mesh: mesh, glass: glass, colliders: cols.length, platforms: plats.length, triangles: (W.i.length + G.i.length) / 3 };
      _audit.cities.push({ id: M.id, triangles: W.i.length / 3, glassTriangles: G.i.length / 3, colliders: cols.length, platforms: plats.length, ms: +(performance.now() - T0).toFixed(1),
        mover: S.mover ? { length: S.mover.length, columns: S.mover.cols.length, stations: S.mover.stations.length, stairs: S.mover.stations.filter(function (s) { return s.stair; }).length } : null,
        monuments: (S.monuments || []).length });
    }
    _audit.trains = trains.length;
  }

  // the train: 11 m/s between stations, 16 s at each, eased in and out
  const V = 11, DWELL = 16, EASE = 40;
  const _cam = new THREE.Vector3();
  function tick(dt) {
    if (CBZ.game && CBZ.game.mode !== "city") return;
    if (!trains.length) return;
    const cam = CBZ.camera || (CBZ.game && CBZ.game.camera);
    if (cam && cam.getWorldPosition) cam.getWorldPosition(_cam);
    dt = Math.min(0.1, dt || 0);
    for (const tr of trains) {
      if (!tr.mesh.parent || (tr.M.group && !tr.M.group.visible)) continue;
      const p0 = trackAt(tr.T, tr.s);
      if (cam && Math.hypot(_cam.x - p0.x, _cam.z - p0.z) > 3000) continue;
      if (tr.wait > 0) tr.wait -= dt;
      else {
        // distance to the next stop ahead
        let next = null;
        for (const s of tr.stops) { const d = ((s - tr.s) % tr.T.L + tr.T.L) % tr.T.L; if (d > 0.5 && (next == null || d < next)) next = d; }
        if (next == null) next = tr.T.L;
        const v = Math.max(1.2, V * Math.min(1, next / EASE));
        const step = Math.min(next, v * dt);
        tr.s = (tr.s + step) % tr.T.L;
        if (next - step < 0.05) tr.wait = DWELL;
      }
      const p = trackAt(tr.T, tr.s);
      tr.mesh.position.set(p.x, tr.y, p.z);
      tr.mesh.rotation.set(0, p.yaw, 0);
    }
  }

  CBZ.metroStructs = { build: build, STN: STN };
  CBZ.metroStructsAudit = function () {
    return { cities: _audit.cities.slice(), trains: trains.map(function (t) { return { city: t.M.id, s: Math.round(t.s), loop: Math.round(t.T.L), waiting: t.wait > 0 }; }) };
  };
  if (CBZ.onAlways) CBZ.onAlways(62.4, tick);
  if (CBZ.addLandmass) CBZ.addLandmass(function (city) {
    try { build(city); } catch (e) { console.error("[metro structs]", e); }
  }, 44);
})();
