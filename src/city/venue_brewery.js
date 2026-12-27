/* ============================================================
   city/venue_brewery.js: TIDEWATER BREWING, a working brewery with a bar.

   Outside: an 1890s brick works: segmental-arched windows between piers, a
   corbelled parapet, the name painted on the brick, a steam vent, a grain
   silo with its auger beside it, a loading door with kegs by it.
   Inside: the taproom on the street side of a steel and glass screen, a bar
   of twenty taps, long tables; behind the screen the copper kettles on their
   platform, six conical fermenters, the pipes between them, the keg washer
   and the cold stack. A pint is a pint (city/drinking.js counts it).
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, V = CBZ && CBZ.cityVenues, CR = CBZ && CBZ.civicRooms;
  if (!V || !CR || !CBZ.registerFacade) return;
  const THREE = window.THREE, K = CR.kit, T = K.T, C = K.C, min = Math.min, max = Math.max, PI = Math.PI;
  const BRICK = 0x8f4f3a, BR2 = 0x7c4433, STONE = 0xc9bba0, INK = 0x23262c, STEEL = 0xb4bbc1, COPPER = 0xb8693a, WOOD = 0x9a6b42;

  function sheet() {
    return V.sheet("brewery", 1024, 384, function (c) {
      c.clearRect(0, 0, 1024, 384);
      // the ghost sign: white lead on brick, worn through
      c.fillStyle = "#1f2a36"; c.fillRect(0, 0, 1024, 170); V.words(c, "TIDEWATER", 20, 4, 984, 108, "#efe6d2", "Georgia, serif"); V.words(c, "BREWING COMPANY   EST 1894", 20, 114, 984, 46, "#e0a93a", "Georgia, serif");
      let S = 5; const r = function () { S = (S * 1103515245 + 12345) & 0x7fffffff; return S / 0x7fffffff; }; c.globalAlpha = 0.22; for (let i = 0; i < 420; i++) { c.fillStyle = "#8f4f3a"; c.fillRect(r() * 1024, r() * 170, 6 + r() * 30, 2 + r() * 4); } c.globalAlpha = 0.16; c.fillStyle = "#000"; for (let y = 0; y < 170; y += 8) c.fillRect(0, y, 1024, 1); c.globalAlpha = 1;
      // the tap board
      c.fillStyle = "#20231f"; c.fillRect(0, 176, 420, 204); V.words(c, "ON TAP", 10, 180, 400, 34, "#f0dfb0", "Georgia, serif"); const B = [["Ebb Pale", "7"], ["Low Water Stout", "8"], ["Pilot Lager", "6"], ["Saltgrass Sour", "8"], ["Foghorn Porter", "8"], ["Harvest Wheat", "7"]]; for (let i = 0; i < 6; i++) { V.words(c, B[i][0], 20, 216 + i * 26, 300, 25, "#f4efe0", "Georgia, serif", { weight: "normal", align: "left" }); V.words(c, B[i][1], 340, 216 + i * 26, 60, 25, "#e0a93a", "Georgia, serif"); }
      // the round sign: a gull over a wave
      c.fillStyle = "#1f2a36"; c.beginPath(); c.arc(530, 278, 98, 0, 7); c.fill(); c.strokeStyle = "#e0a93a"; c.lineWidth = 7; c.beginPath(); c.arc(530, 278, 90, 0, 7); c.stroke(); c.strokeStyle = "#efe6d2"; c.lineWidth = 8; for (let k = 0; k < 2; k++) { c.beginPath(); for (let x = 458; x <= 602; x += 4) c.lineTo(x, 304 + k * 22 + Math.sin((x - 458) * 0.087 + k) * 8); c.stroke(); } c.beginPath(); c.moveTo(478, 262); c.quadraticCurveTo(506, 226, 530, 254); c.quadraticCurveTo(554, 226, 582, 262); c.stroke();
      c.fillStyle = "#f4efe0"; c.fillRect(640, 176, 380, 90); V.words(c, "TAPROOM  NOON TO ONE", 650, 180, 360, 44, "#7c2f22", "Georgia, serif"); V.words(c, "Deliveries at the side door", 650, 226, 360, 34, "#33383c", "Georgia, serif", { weight: "normal" });
    }, { cut: true });
  }
  /* A SEGMENTAL ARCH over an opening w wide whose flat head is at y1: brick on edge on the curve, a stone key, boards in
     the segment under it. In the face's own frame (t along, y up, n out); `put` is V.pile's. */
  function archOver(U, a) {
    const hw = a.w / 2, rise = a.rise, R = (hw * hw + rise * rise) / (2 * rise), cy = a.y + rise - R, D = a.ring, A = Math.asin(min(1, hw / R)), n = Math.max(9, Math.round(2 * A * R / 0.17) | 1), n0 = 0.09;
    for (let i = 0; i < n; i++) {
      const key = i === (n >> 1), h = key ? D + 0.08 : D, u = (i + 0.5) / n * 2 * A - A, bw = 2 * R * Math.sin(A / n), g = new THREE.BoxGeometry(bw - 0.012, h, key ? 0.12 : 0.08), p = g.attributes.position, c = Math.cos(u), q = Math.sin(u);
      for (let k = 0; k < p.count; k++) { const y = p.getY(k) + h / 2, x = p.getX(k) * (1 + y / R), r = R + y; p.setXYZ(k, x * c + r * q, r * c - x * q, p.getZ(k)); }
      g.computeVertexNormals(); U.put(g, key ? STONE : i % 2 ? BR2 : 0x9c5a44, a.t, cy, n0 + (key ? 0.02 : 0));
    }
    const sh = new THREE.Shape(); sh.moveTo(-hw, 0); sh.lineTo(hw, 0); for (let i = 1; i < 12; i++) { const u = A - i / 12 * 2 * A; sh.lineTo(R * Math.sin(u), R * Math.cos(u) - R + rise); } sh.lineTo(-hw, 0);
    const e = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }); U.put(e, 0x2c3a36, a.t, a.y, S0 - 0.005);
    for (let i = 1; i < 6; i++) { const x = -hw + i * a.w / 6, h = Math.sqrt(R * R - x * x) - R + rise - 0.03; if (h > 0.05) U.box(a.t + x, a.y + h / 2, S0 + 0.03, 0.03, h, 0.02, 0x3d4f49); }
  }
  const S0 = 0.07; let ARCHES = [];                                       // (what the front laid out, for after() below: the facade kit lays boxes only)
  CBZ.registerFacade("brickworks", {
    label: "Brick Works", structure: "masonry", crownsRoof: true, minStoreys: 99, window: "industrial", ownDoor: true,
    build: function (ctx, F) {
      const top = ctx.rTop, par = top + 1.1, S = S0, GL = F.glass(ctx, 0x3a464c); F.windowFrame(ctx, 0x2c3a36); ARCHES = [];
      for (const f of F.faces(ctx)) {
        const door = f.s === ctx.doorSide, back = (f.s ^ 1) === ctx.doorSide, n = door ? Math.round(f.span / 5) | 1 : max(3, Math.round(f.span / 4.2)), B = F.bays(f, n, 0.35), holes = [], arch = [], low = [];
        for (const b of B) { const w = min(2.5, b.w - 1.0), y0 = 1.05, y1 = 4.1; if (door && Math.abs(b.t) < 2.4) { holes.push({ t0: -1.6, t1: 1.6, y0: 0, y1: 3.3 }); low.push({ t0: -1.6, t1: 1.6, y0: -1, y1: 3.3 }); arch.push([0, 3.3, 3.2, 0.26, 0.26]); continue; } if (back && b === B[1]) { low.push({ t0: b.t - 1.55, t1: b.t + 1.55, y0: -1, y1: 3.4 }); F.box(ctx, f, b.t, 1.7, 3.0, 3.4, S + 0.1, 0x4a4f55); for (let i = 1; i < 12; i++) F.box(ctx, f, b.t, i * 0.28, 2.8, 0.03, S + 0.13, 0x6c727a); arch.push([b.t, 3.4, 3.0]); continue; } holes.push({ t0: b.t - w / 2, t1: b.t + w / 2, y0: y0, y1: y1 }); arch.push([b.t, y1, w]); F.box(ctx, f, b.t, (y0 + y1) / 2, w, y1 - y0, 0.02, GL, -0.06); F.box(ctx, f, b.t, y0 - 0.08, w + 0.3, 0.16, S + 0.12, STONE); }
        F.cladAround(ctx, f, 0, par, holes, S, BRICK);
        for (const a of arch) ARCHES.push({ s: f.s, t: a[0] * (f.horiz ? f.out : -f.out), y: a[1], w: a[2], rise: a[3] || 0.3, ring: a[4] || 0.32 });
        if (door) {
          // the doorcase: boarded in the works' green from the leaves out to the brick, battens over the joints; the fascia the name is painted on
          for (const e of [-1, 1]) { F.box(ctx, f, e * 1.225, 1.65, 0.75, 3.3, 0.05, 0x2c3a36); for (let i = 1; i < 4; i++) F.box(ctx, f, e * (0.9 + i * 0.22), 1.75, 0.035, 2.9, 0.075, 0x3d4f49); F.box(ctx, f, e * 1.225, 1.1, 0.75, 0.1, 0.085, 0x3d4f49); }
          F.box(ctx, f, 0, 3.02, 1.72, 0.56, 0.05, 0x2c3a36); F.box(ctx, f, 0, 5.75, 7.6, 1.36, S + 0.17, BRICK); for (const e of [-1, 1]) F.box(ctx, f, 0, 5.75 + e * 0.7, 7.76, 0.09, S + 0.21, STONE);
        }
        F.cladAround(ctx, f, 0, 0.7, low, S + 0.08, 0x6a655c); F.cladAround(ctx, f, 0.685, 0.775, low, S + 0.12, STONE);
        for (const t of F.bayLines(f, n, 0.35)) { F.rib(ctx, f, t, 0.75, par - 0.9, 0.62, S + 0.16, BR2); F.box(ctx, f, t, par - 0.86, 0.74, 0.12, S + 0.2, STONE); }
        // the corbel table and the coping
        const m = Math.floor(f.span / 0.5); for (let i = 0; i < m; i++) { const t = -f.span / 2 + (i + 0.5) * f.span / m; F.box(ctx, f, t, par - 0.62, 0.24, 0.22, S + 0.13, BR2); } F.box(ctx, f, 0, par - 0.4, f.span + 0.2, 0.24, S + 0.18, BRICK); F.box(ctx, f, 0, par - 0.02, f.span + 0.36, 0.16, S + 0.28, STONE); F.box(ctx, f, 0, 5.0, f.span + 0.02, 0.1, S + 0.05, BR2);
      }
      F.corners(ctx, par / 2, par - 0.3, 0.6, S + 0.04, BR2);
      const s = ctx.doorSide === 1 || ctx.doorSide === 3 ? -1 : 1, z = ctx.doorSide < 2; const at = function (a, n, y, w, h, d, c) { if (z) ctx.dbox(a, y, s * n, w, h, d, c); else ctx.dbox(s * n, y, a, d, h, w, c); };
      at(0, 0, top + 0.7, 8.4, 1.4, 3.4, 0x6c7a74); at(0, 0, top + 1.5, 8.9, 0.2, 3.9, 0x3a4048); for (let i = 0; i < 8; i++) for (const e of [-1, 1]) at(-3.7 + i * 1.05, e * 1.72, top + 0.8, 0.8, 0.8, 0.06, 0x9fb9c4);
    },
  });

  function make(b, kind, F) {
    if (F.Ti < 11 || F.Bi < 12.5 || F.stair) return null;
    const Q = { Ti: F.Ti, Bi: F.Bi, w0: F.wt, floors: [], m: 0.6 };                 // (a = m: the screen between the bar and the works)
    Q.counter = { a: -6.4, v: 9.6, len: 8.6, deep: 0.8 }; Q.clerk = { a: -5.2, v: 10.7 };
    Q.floors.push({ a0: 1.4, a1: 7.4, v0: 9.4, v1: F.Bi, y: 1.05, wall: true }, { a0: 7.4, a1: 7.75, v0: 10.2, v1: 11.4, y: 0.7, wall: true }, { a0: 7.75, a1: 8.1, v0: 10.2, v1: 11.4, y: 0.35 });
    return Q;
  }
  function build(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, w0 = Q.w0, H = P.H, SH = sheet(), m = Q.m, wd = [], W = function (a, y, v) { return [F.X(a, v), B.fy + y, F.Z(a, v)]; }, L = [];
    const bd = function (px, a, v, y, w, h, da, dv) { wd.push({ px: px, x: F.X(a, v), y: B.fy + y, z: F.Z(a, v), w: w, h: h, yaw: P.yaw(da, dv) }); };
    P.plane(-Ti, w0, m, Bi, "wood", 0x8a6440); P.plane(m, w0, Ti, Bi, "concrete", 0x9a9a94); P.ceiling(-Ti, w0, Ti, Bi, 0x6a5a4a); for (let i = 0; i < 7; i++) P.box(0, w0 + 1 + i * (Bi - 1.6) / 6, H - 0.34, 2 * Ti, 0.32, 0.22, 0x5a4030);
    // ---- the screen: a brick dado, steel bars, glass, a sliding door left open
    P.wallV(m, w0, 6.4, null, { h: 1.0, tint: 0xa8644c }); P.wallV(m, 7.9, Bi, null, { h: 1.0, tint: 0xa8644c }); const pane = function (v0, v1) { P.box(m, (v0 + v1) / 2, 1.0, 0.012, H - 1.4, v1 - v0, 0xcfe0e6, { glass: true }); const n = Math.round((v1 - v0) / 0.8); for (let i = 0; i <= n; i++) P.box(m, v0 + (v1 - v0) * i / n, 1.0, 0.05, H - 1.4, 0.05, INK); for (const y of [1.0, 2.2, 3.4, H - 0.42]) P.box(m, (v0 + v1) / 2, y, 0.05, 0.05, v1 - v0, INK); P.solid(m - 0.03, v0, m + 0.03, v1, 1.0, H); }; pane(w0, 6.4); pane(7.9, Bi); P.box(m, 7.15, 2.6, 0.05, H - 3.0, 1.5, INK); P.box(m + 0.1, 8.65, 0.02, 0.05, 2.5, 1.5, 0x3a4a44); P.box(m + 0.14, 7.9, 2.56, 0.04, 0.08, 3.1, INK);
    // ---- the bar: a zinc top on boards, a brass rail, the tower of taps, the back bar with glasses, the board of beers
    const c0 = Q.counter, N = P.at(c0.a, c0.v, 0, -1), hl = c0.len / 2; N.box(0, 0, 0, c0.len, 1.04, 0.62, WOOD); for (let i = 0; i < 14; i++) N.box(-hl + (i + 0.5) * c0.len / 14, 0.32, 0.12, c0.len / 14 - 0.03, 0.86, 0.025, i % 2 ? 0x8a5d38 : 0xa77649); N.box(0, 0.02, 1.04, c0.len + 0.1, 0.05, 0.82, STEEL); N.hcylR(0, 0.5, 0.16, c0.len, 0.045, C.brass); for (let i = 0; i < 5; i++) N.box(-hl + 0.4 + i * (c0.len - 0.8) / 4, 0.42, 0.14, 0.04, 0.06, 0.16, C.brass); N.solid(-hl, -0.36, hl, 0.42, 0, 1.1);
    for (const x of [-2.4, 1.0]) { N.box(x, -0.1, 1.09, 0.16, 0.32, 0.12, COPPER); N.box(x + 1.1, -0.1, 1.09, 0.16, 0.32, 0.12, COPPER); N.box(x + 0.55, -0.1, 1.41, 1.9, 0.14, 0.14, COPPER); for (let i = 0; i < 10; i++) { const r = x - 0.3 + i * 0.19; N.box(r, 0.0, 1.38, 0.03, 0.05, 0.1, C.brass); N.box(r, -0.1, 1.55, 0.05, 0.2, 0.035, [0x1f2a36, 0xe0a93a, 0x7c2f22, 0x3f6b4a, 0xefe6d2][i % 5]); } N.box(x + 0.55, 0.08, 1.09, 1.7, 0.02, 0.22, 0x8a9097); }
    N.box(-3.5, -0.06, 1.09, 0.36, 0.1, 0.34, INK); N.box(-3.5, -0.1, 1.22, 0.32, 0.22, 0.04, INK); if (CBZ.cityRegisterPoint) { const A = N.a(-3.5, -0.1), v = N.v(-3.5, -0.1), v1 = N.v(-3.5, -1.1); CBZ.cityRegisterPoint(B.ox + F.X(A, v), B.fy + 1.14, B.oz + F.Z(A, v), F.X(A, v1) - F.X(A, v), F.Z(A, v1) - F.Z(A, v), { width: 0.36, height: 0.1, depth: 0.34 }); }
    for (let i = 0; i < 9; i++) P.furn("stool", c0.a - hl + 0.5 + i * 0.95, c0.v - 0.98, 0, 1, {});
    { const R = P.at(c0.a, Bi - 0.02, 0, -1); R.box(0, 0.24, 0, c0.len, 0.9, 0.46, WOOD); R.box(0, 0.24, 0.9, c0.len + 0.04, 0.04, 0.5, STEEL); R.solid(-hl, 0, hl, 0.48, 0, 0.95); for (const y of [1.4, 1.78, 2.16]) { R.box(0, 0.14, y, c0.len - 3.2, 0.03, 0.26, WOOD); for (let i = 0; i < 24; i++) R.cyl(-2.55 + i * 0.222, 0.1 + (i % 2) * 0.09, y + 0.03, 0.075, 0.14 + (y > 2 ? 0.06 : 0), y > 2 ? [0x7a3a1a, 0x3a5a3a, 0xc9a24a][i % 3] : 0xdfeaf0, { seg: 8 }); } R.box(0, 0.02, 1.3, c0.len - 3.0, 1.3, 0.03, 0x5a3c28); if (SH) { bd([0, 176, 420, 204], c0.a, Bi - 0.075, 3.3, 3.2, 1.55, 0, -1); R.box(0, 0.012, 2.48, 3.4, 1.66, 0.02, WOOD); } }
    // ---- the floor of the taproom: three long tables with benches, barrels to stand at, the lamps
    for (const q of [[-10.0, 4.6], [-6.8, 4.6], [-3.6, 4.6]]) { const t = P.at(q[0], q[1], 1, 0); t.box(0, 0, 0.72, 3.8, 0.06, 0.8, WOOD); for (const e of [-1.5, 1.5]) { t.box(e, 0, 0, 0.1, 0.72, 0.6, INK); t.box(e, 0, 0, 0.14, 0.05, 0.76, INK); } t.solid(-1.9, -0.4, 1.9, 0.4, 0, 0.78); for (const e of [-1, 1]) { t.box(0, e * 0.72, 0.42, 3.7, 0.05, 0.3, 0x8a5d38); for (const k of [-1.4, 1.4]) t.box(k, e * 0.72, 0, 0.07, 0.42, 0.24, INK); t.solid(-1.85, e * 0.72 - 0.15, 1.85, e * 0.72 + 0.15, 0, 0.46); for (const k of [-1.2, -0.4, 0.4, 1.2]) t.at(k, e * 0.72, 0, -e).seat(0, 0, 0, 1, "bench", 0.47); } for (const k of [-0.9, 0.3, 1.1]) { t.cyl(k, 0.16, 0.78, 0.08, 0.15, k > 0 ? 0xc98a2a : 0x3a1c10, { seg: 10 }); t.cyl(k, 0.16, 0.93, 0.082, 0.02, 0xf6efdc, { seg: 10 }); } t.cyl(-0.2, -0.05, 0.78, 0.13, 0.05, STEEL, { seg: 10 });
      P.light(q[0], q[1], { kind: "none", y: B.fy + 2.4, r: 5, i: 0.55, color: 0xffc98a }); for (const e of [-1.1, 1.1]) { P.cyl(q[0], q[1] + e, 2.3, 0.36, 0.2, INK, { seg: 14 }); P.cyl(q[0], q[1] + e, 2.28, 0.3, 0.03, 0xffdf9e, { seg: 12, glow: true }); P.box(q[0], q[1] + e, 2.5, 0.015, H - 2.8, 0.015, INK); } }
    for (const q of [[-1.2, 1.8], [-1.2, 7.4]]) { barrel(P, q[0], q[1]); P.cyl(q[0], q[1], 0.9, 0.86, 0.05, WOOD, { seg: 18 }); P.cyl(q[0] + 0.15, q[1], 0.95, 0.08, 0.15, 0xc98a2a, { seg: 10 }); } P.light(c0.a, c0.v - 0.3, { kind: "none", y: B.fy + 2.8, r: 6, i: 0.6, color: 0xffc98a }); for (let i = 0; i < 6; i++) { P.cyl(c0.a - 3.6 + i * 1.44, c0.v, 2.5, 0.2, 0.24, COPPER, { seg: 10 }); P.cyl(c0.a - 3.6 + i * 1.44, c0.v, 2.48, 0.15, 0.03, 0xffdf9e, { seg: 10, glow: true }); P.box(c0.a - 3.6 + i * 1.44, c0.v, 2.74, 0.015, H - 3.0, 0.015, INK); }
    P.box(-3.0, w0 + 0.9, 0.003, 2.0, 0.012, 1.3, INK); P.furn("planter", -Ti + 0.6, 0.9, 1, 0, {});
    // ---- the works: two coppers on a platform with a rail, their domes and flues
    const kv = 11.7, pr = [[0.02, 0], [0.82, 0], [0.98, 0.1], [1.02, 0.35], [1.02, 1.5], [0.98, 1.62]], dm = [[1.04, 0], [1.02, 0.1], [0.86, 0.42], [0.56, 0.68], [0.26, 0.84], [0.17, 0.92], [0.17, 1.6]], lathe = function (p, a, y, v, col, seg) { L.push({ geo: new THREE.LatheGeometry(p.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), seg || 22), color: col, x: F.X(a, v), y: B.fy + y, z: F.Z(a, v) }); };
    P.box(4.4, (9.4 + Bi) / 2, 0.99, 6.0, 0.06, Bi - 9.4, 0x6c727a); for (const a of [1.6, 4.4, 7.2]) for (const v of [9.6, Bi - 0.2]) P.box(a, v, 0, 0.12, 0.99, 0.12, 0x3f6b5c); for (const v of [9.45]) { for (let i = 0; i < 7; i++) P.box(1.5 + i * 0.97, v, 1.05, 0.05, 1.0, 0.05, 0xe0a93a); for (const y of [1.55, 2.02]) P.box(4.4, v, y, 5.9, 0.045, 0.045, 0xe0a93a); P.solid(1.4, v - 0.04, 7.4, v + 0.04, 1.05, 2.1); }
    for (const q of [[2.9, 0.35], [1.1, 0]]) void q; for (const s of [[7.55, 0.7], [7.92, 0.35]]) P.box(s[0] + 0.02, 10.8, 0, 0.36, s[1], 1.2, 0x7a8188);
    for (const a of [2.9, 5.7]) { lathe(pr, a, 1.06, kv, COPPER); lathe(dm, a, 2.66, kv, 0xc77a48); V.limb(L, 0xc77a48, W(a, 4.2, kv), 0.17, W(a, H + 0.05, kv), 0.17, 12); lathe([[1.05, 0], [1.08, 0.04], [1.05, 0.08]], a, 2.6, kv, C.brass); P.solid(a - 1.0, kv - 1.0, a + 1.0, kv + 1.0, 1.0, 3.4); { const h = new THREE.CylinderGeometry(0.24, 0.24, 0.06, 16); h.rotateX(PI / 2 - 0.9); if (F.along) h.rotateY(PI / 2); const p = W(a, 3.02, kv - 0.76); L.push({ geo: h, color: C.brass, x: p[0], y: p[1], z: p[2] }); } V.limb(L, STEEL, W(a, 1.0, kv), 0.05, W(a, 0.35, kv), 0.05, 8); }
    V.limb(L, STEEL, W(2.9, 0.35, kv), 0.05, W(9.4, 0.35, kv), 0.05, 8); V.limb(L, STEEL, W(9.4, 0.35, kv), 0.05, W(9.4, 0.35, 2.0), 0.05, 8);
    // ---- the fermenters: six cones on legs down the wall, a manway, a thermometer, a pipe over them
    const nf = CBZ.deviceClass === "phone" ? 14 : 20; for (let i = 0; i < 6; i++) { const a = i % 2 ? 11.3 : 11.3, v = 1.7 + i * 1.9; if (v > Bi - 1.0) continue; lathe([[0.07, 0], [0.8, 1.0], [0.82, 1.06], [0.82, 3.0], [0.8, 3.06], [0.5, 3.28], [0.1, 3.36], [0.1, 3.5]], a, 0.35, v, i % 2 ? 0xc4cacf : 0xb9c0c6, nf); for (let k = 0; k < 4; k++) { const t = k * PI / 2 + PI / 4; V.limb(L, 0x8f979d, W(a + Math.cos(t) * 0.66, 1.5, v + Math.sin(t) * 0.66), 0.045, W(a + Math.cos(t) * 0.7, 0, v + Math.sin(t) * 0.7), 0.045, 6); } for (const y of [1.5, 2.5, 3.3]) lathe([[0.825, 0], [0.84, 0.03], [0.825, 0.06]], a, y, v, 0x98a0a6, nf); V.limb(L, 0x98a0a6, W(a, 3.8, v), 0.045, W(a, 4.4, v), 0.045, 6); P.box(a - 0.84, v, 2.1, 0.04, 0.5, 0.42, 0xa8b0b6); P.box(a - 0.87, v, 2.2, 0.03, 0.3, 0.3, 0x8f979d); P.cyl(a - 0.86, v + 0.4, 1.7, 0.1, 0.02, 0xf4f4f0); V.limb(L, STEEL, W(a, 0.4, v), 0.04, W(9.4, 0.35, v), 0.04, 6); P.solid(a - 0.8, v - 0.8, a + 0.8, v + 0.8, 0, 3.8); }
    V.limb(L, STEEL, W(11.3, 4.4, 1.0), 0.05, W(11.3, 4.4, Bi - 0.4), 0.05, 8);
    // the keg stacks, the sacks of malt, a hand pallet, the bench with the hydrometers
    for (let i = 0; i < 9; i++) for (let k = 0; k < (i % 3 ? 2 : 3); k++) keg(P, 2.0 + (i % 3) * 0.44, 1.2 + ((i / 3) | 0) * 0.44, k * 0.6); P.solid(1.78, 0.98, 3.1, 2.3, 0, 1.75); for (let k = 0; k < 4; k++) for (let i = 0; i < 2; i++) P.box(4.6 + (k % 2) * 0.06, 1.3 + i * 0.66, 0.12 + k * 0.17, 0.95, 0.16, 0.6, k % 2 ? 0xd9c9a0 : 0xcdbb8e); P.box(4.6, 1.6, 0, 1.1, 0.12, 1.4, WOOD); P.solid(4.05, 0.9, 5.15, 2.35, 0, 0.8);
    { const R = P.at(m + 0.06, 4.6, 1, 0); R.box(0, 0.34, 0.86, 1.8, 0.05, 0.6, STEEL); for (const e of [-0.8, 0.8]) R.box(e, 0.34, 0, 0.06, 0.86, 0.5, STEEL); for (let i = 0; i < 6; i++) R.cyl(-0.7 + i * 0.22, 0.3, 0.91, 0.06, 0.2 + (i % 3) * 0.05, [0xc98a2a, 0x7a3a1a, 0xdfc070][i % 3], { seg: 8 }); R.solid(-0.9, 0, 0.9, 0.64, 0, 0.92); }
    for (const v of [3, 7.5, 12]) for (const a of [4, 9]) P.light(a, v, { kind: "dome", y: B.fy + H - 0.4, r: 6.5, i: 0.55, color: 0xfff0d8 });
    B.own(V.boxes(null, L, { name: "brewhouse", shadow: false })); if (SH) B.own(V.boards(null, SH, wd, "brewery-boards"));
    if (B.person) { B.person({ x: F.X(4.4, 10.1), z: F.Z(4.4, 10.1), face: P.yaw(-0.5, 1), job: "brewer", when: "day", opts: { floorY: B.fy + 1.05, outfit: 0x3a5a6a } }); B.person({ x: F.X(9.6, 6.4), z: F.Z(9.6, 6.4), face: P.yaw(1, 0), job: "brewer", when: "day", opts: { outfit: 0x3a5a6a } });
      B.person({ x: F.X(-9.6, 10.6), z: F.Z(-9.6, 10.6), face: P.yaw(0, -1), job: "bartender", when: evening });
      [[-10.72, 3.4, 1], [-9.28, 4.2, -1], [-7.52, 5.8, 1], [-6.08, 4.2, -1], [-4.32, 5.0, 1]].forEach(function (q, i) { const x = F.X(q[0], q[1]), z = F.Z(q[0], q[1]), f = P.yaw(q[2], 0); B.person({ x: x, z: z, face: f, job: "visitor", when: i ? evening : null, seat: CBZ.propRegisterSeat ? CBZ.propRegisterSeat(B.ox + x, B.fy, B.oz + z, f, "bench", null, { cushion: 0.47, floorBelow: 0 }) : null }); }); }
  }
  const evening = function () { const h = CBZ.citySunHour ? +CBZ.citySunHour() : 12; return h >= 16 || h < 1; };
  function barrel(P, a, v) { const s = [[0.5, 0.14], [0.58, 0.2], [0.62, 0.22], [0.58, 0.2], [0.5, 0.14]]; let y = 0; for (const q of s) { P.cyl(a, v, y, q[0], q[1], 0x8a5d38, { seg: 16 }); y += q[1]; } for (const q of [[0.1, 0.55], [0.32, 0.615], [0.56, 0.615], [0.78, 0.55]]) P.cyl(a, v, q[0], q[1], 0.04, INK, { seg: 16 }); P.solid(a - 0.3, v - 0.3, a + 0.3, v + 0.3, 0, 0.95); }
  function keg(P, a, v, y) { P.cyl(a, v, y, 0.36, 0.06, 0x8f979d, { seg: 12 }); P.cyl(a, v, y + 0.06, 0.4, 0.44, STEEL, { seg: 12 }); P.cyl(a, v, y + 0.5, 0.36, 0.09, 0x8f979d, { seg: 12 }); P.cyl(a, v, y + 0.26, 0.41, 0.05, 0x9aa2a8, { seg: 12 }); }

  function after(lot, b, r, env) {
    const U = V.pile(b, r.side), SH = sheet(), L = [], par = b.h + 1.1, hz = r.side < 2, W = hz ? b.w : b.d, D = hz ? b.d : b.w;
    if (SH) { L.push(U.board([0, 0, 1024, 170], 0, 5.75, 0.26, 7.2, 1.18)); L.push(U.board([432, 180, 196, 196], 3.2, 3.0, 0.68, 1.1, 1.1, PI / 2), U.board([432, 180, 196, 196], 3.2, 3.0, 0.68, 1.1, 1.1, -PI / 2)); U.box(3.2, 3.62, 0.62, 0.05, 0.05, 1.2, INK); L.push(U.board([640, 176, 380, 90], -3.15, 1.75, 0.27, 0.6, 0.15)); }
    U.box(0, 3.95, 0.9, 4.2, 0.12, 1.7, 0x2c3a36); for (const e of [-1.9, 1.9]) { U.box(e, 4.55, 0.9, 0.04, 1.3, 0.04, INK); }
    { const by = {}; for (const a of ARCHES) { if (!by[a.s]) by[a.s] = V.pile(b, a.s, {}); archOver(by[a.s], a); } for (const k in by) by[k].done("brewery-arches"); }
    // goose-neck lamps over the painted name
    const heads = []; for (const t of [-2.8, 0, 2.8]) { U.box(t, 6.62, 0.46, 0.04, 0.04, 0.8, INK); U.put(new THREE.CylinderGeometry(0.08, 0.2, 0.18, 12), INK, t, 6.54, 0.88); U.put(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 12), 0xffe2ac, t, 6.44, 0.88, true); heads.push(U.lamp(t, 6.4, 0.9, 0.9, 4)); } heads.push(U.lamp(0, 3.8, 1.2, 1, 4));
    // two picnic tables and a stack of barrels by the wall; the steam vent on the roof
    U.put(new THREE.CylinderGeometry(0.22, 0.22, 3.4, 12), STEEL, W * 0.22, par + 1.0, -D + 2.2); U.put(new THREE.ConeGeometry(0.42, 0.3, 12), 0x8f979d, W * 0.22, par + 2.95, -D + 2.2); U.put(new THREE.CylinderGeometry(0.22, 0.22, 3.4, 12), STEEL, W * 0.33, par + 1.0, -D + 2.2); U.put(new THREE.ConeGeometry(0.42, 0.3, 12), 0x8f979d, W * 0.33, par + 2.95, -D + 2.2);
    // ---- the silo at the end of the works: legs, cone, ribbed drum, cap, ladder, the auger through the wall
    if (r.silo) { const t = r.silo * (W / 2 + 2.2), n = -D / 2, cy = function (r0, r1, h, y, c, s) { U.put(new THREE.CylinderGeometry(r1, r0, h, s || 18), c, t, y + h / 2, n); };
      cy(0.22, 1.55, 1.5, 1.5, 0x9aa2a8); cy(1.55, 1.55, 6.4, 3.0, 0xb4bbc1); cy(1.55, 0.25, 0.9, 9.4, 0x9aa2a8); cy(0.25, 0.25, 0.3, 10.3, 0x8f979d); for (let i = 0; i < 9; i++) cy(1.58, 1.58, 0.05, 3.2 + i * 0.72, 0x98a0a6); for (const e of [-1, 1]) for (const k of [-1, 1]) { U.box(t + e * 1.1, 1.6, n + k * 1.1, 0.16, 3.2, 0.16, 0x6c727a); } for (const k of [-1, 1]) { U.box(t, 1.1, n + k * 1.1, 2.3, 0.08, 0.08, 0x6c727a); U.box(t + k * 1.1, 1.1, n, 0.08, 0.08, 2.3, 0x6c727a); } U.box(t, 0.08, n, 3.2, 0.16, 3.2, 0x9a9a94);
      for (const e of [-0.2, 0.2]) U.box(t + e, 5.8, n + 1.68, 0.04, 8.0, 0.04, INK); for (let i = 0; i < 20; i++) U.box(t, 2.0 + i * 0.4, n + 1.68, 0.4, 0.03, 0.03, INK); { const g = new THREE.CylinderGeometry(0.11, 0.11, 3.4, 10); g.rotateZ(r.silo * 0.85); U.put(g, 0x8f979d, t - r.silo * 1.2, 2.5, n); } U.solid(t - 1.2, t + 1.2, n - 1.2, n + 1.2, 0, 9); }
    // kegs at the loading door
    for (let i = 0; i < 6; i++) { const t = W / 2 - 1.2 - (i % 3) * 0.46, n = -D - 0.55 - ((i / 3) | 0) * 0.46; for (let k = 0; k < (i < 3 ? 2 : 1); k++) { U.put(new THREE.CylinderGeometry(0.2, 0.2, 0.58, 12), STEEL, t, 0.32 + k * 0.6, n); U.put(new THREE.CylinderGeometry(0.21, 0.21, 0.05, 12), 0x8f979d, t, 0.32 + k * 0.6, n); } } U.solid(W / 2 - 2.4, W / 2 - 0.95, -D - 1.25, -D - 0.3, 0, 1.2);
    U.done("brewery-parts"); if (SH) V.boards(b.group, SH, L, "brewery-signs"); V.lamps(env.root, heads);
  }
  V.add("brewery", {
    name: "Tidewater Brewing", sign: 0x1f2a36, w: 26, d: 15, storeys: 1, color: 0xa8674f, keeper: "Bartender",
    hours: [12, 1], till: 380, trade: { cat: "goods", cls: "night" }, stock: ["Beer", "Six-Pack", "Hotdog", "Burger", "Fries", "Chips", "Soda", "Water"],
    icon: { c: "#d99a3a", r: 56, n: "Brewery", g: function (g) { g.fillRect(-7, -4.6, 10, 13); g.beginPath(); g.arc(3.6, 2, 4.6, -1.5, 1.5); g.arc(3.6, 2, 2.4, 1.5, -1.5, true); g.fill(); g.beginPath(); g.arc(-5, -5.4, 2.8, 0, 7); g.arc(-1.6, -6.6, 3, 0, 7); g.arc(1.6, -5.4, 2.6, 0, 7); g.fill(); } },
    shell: function () { return { fh: 6.2, dress: { style: "brickworks" }, stairs: false }; },
    make: make, build: build, after: after,
    ask: function (v, lot, add) {
      add("pint", "Pint $7", function (vv) { if (!V.pay(vv, 7, "Seven a pint.")) return; const g = CBZ.game, P = CBZ.player; g.hunger = min(100, (g.hunger || 0) + 8); if (P.hp != null && P.maxHp) P.hp = min(P.maxHp, P.hp + 5); if (CBZ.cityDrink) CBZ.cityDrink(1); V.say(vv, ["That's the pale. Brewed Tuesday.", "Low Water. Mind the head.", "On the lees, that one."][(v.cash | 0) % 3]); });
    },
  });
})();
