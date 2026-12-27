/* ============================================================
   city/venue_bowling.js: KINGPIN LANES, a 1961 ten-lane bowling alley.

   Outside: a long low box of painted block under a folded-plate canopy on
   raked steel legs, a glass front under it, and a pin five metres tall on
   the sign pylon. Inside: the shoe counter, the snack tables, the ball
   racks, the settee pits and ten regulation lanes (the foul line, 18.29 m
   of maple, gutters, the pin deck and the machines' masking wall).

   IT IS PLAYED. Pay at the counter, walk to a foul line and bowl: the ball
   leaves along the way you face, the pins are ten bodies of the right
   weight on the right spots that knock each other over, and the monitor
   over the lane keeps the frames. Others bowl while you are in there.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, V = CBZ && CBZ.cityVenues, CR = CBZ && CBZ.civicRooms;
  if (!V || !CR || !CBZ.registerFacade) return;
  const THREE = window.THREE, K = CR.kit, T = K.T, C = K.C, min = Math.min, max = Math.max;
  const TEAL = 0x2a7f86, CORAL = 0xe2603f, WHITE = 0xf1ede2, YEL = 0xf0b83a;
  const LANES = 10, LW = 1.052, GUT = 0.235, PAIR = 3.36, FOUL = 16.1, LANE = 18.29, PINR = 0.0603, BALLR = 0.1085;

  function sheet() {
    return V.sheet("bowling", 1024, 256, function (c) {
      c.fillStyle = "#16343a"; c.fillRect(0, 0, 1024, 256);
      c.fillStyle = "#e2603f"; c.fillRect(0, 0, 700, 128); c.strokeStyle = "#ffe9b0"; c.lineWidth = 5; c.strokeRect(6, 6, 688, 116);
      V.words(c, "KINGPIN", 24, 6, 420, 116, "#fff3d6", "Impact, Arial Black, Arial"); V.words(c, "LANES", 460, 16, 220, 96, "#ffe07a", "Brush Script MT, cursive", { weight: "italic bold" });
      c.fillStyle = "#2a7f86"; c.fillRect(0, 128, 340, 128); V.words(c, "OPEN TILL 2", 10, 134, 320, 56, "#fff3d6", "Arial"); V.words(c, "BOWL  EAT  DRINK", 10, 194, 320, 50, "#ffe07a", "Arial");
      c.fillStyle = "#f4efe2"; c.fillRect(344, 128, 340, 128); V.words(c, "SHOES + 10 FRAMES  $18", 352, 134, 324, 44, "#b03a24", "Arial"); V.words(c, "Soda 3   Fries 5   Burger 8", 352, 178, 324, 34, "#22464c", "Arial", { weight: "normal" }); V.words(c, "Socks are not optional", 352, 214, 324, 30, "#22464c", "Georgia", { weight: "italic" });
      // the masking units over the pins: a sunburst that runs from lane to lane
      const g = c.createLinearGradient(700, 0, 1024, 0); g.addColorStop(0, "#153c44"); g.addColorStop(1, "#1d5b62"); c.fillStyle = g; c.fillRect(700, 0, 324, 256);
      for (let i = 0; i < 13; i++) { c.fillStyle = ["#e2603f", "#f0b83a", "#f1ede2"][i % 3]; c.beginPath(); c.moveTo(862, 256); const a = Math.PI * (1 + i / 13), a2 = a + 0.13; c.lineTo(862 + Math.cos(a) * 400, 256 + Math.sin(a) * 400); c.lineTo(862 + Math.cos(a2) * 400, 256 + Math.sin(a2) * 400); c.fill(); }
      c.fillStyle = "#f1ede2"; c.beginPath(); c.arc(862, 256, 62, Math.PI, 0); c.fill();
    }, { lit: true });
  }
  // a tenpin, 38 cm: the profile of the real one turned on its axis (scale s)
  function pinGeo(s, seg) {
    const pr = [[0.0258, 0], [0.0357, 0.02], [0.0497, 0.057], [0.0605, 0.114], [0.0578, 0.149], [0.0423, 0.185], [0.0247, 0.222], [0.0228, 0.254], [0.0301, 0.298], [0.0323, 0.33], [0.0275, 0.358], [0.0135, 0.377], [0.0001, 0.381]];
    return new THREE.LatheGeometry(pr.map(function (q) { return new THREE.Vector2(q[0] * s, q[1] * s); }), seg);
  }

  CBZ.registerFacade("bowlingalley", {
    label: "Bowling Alley", structure: "masonry", crownsRoof: true, minStoreys: 99, window: "storefront", ownDoor: true,
    build: function (ctx, F) {
      const top = ctx.rTop, df = F.face(ctx, ctx.doorSide), par = top + max(1.0, (ctx.pp || 0.8) + 0.2), S = 0.07;
      const GL = F.glass(ctx, 0x33444a); F.windowFrame(ctx, 0xc9ced0);
      ctx.__blind = {}; for (const f of F.flanks(ctx)) ctx.__blind[f.s] = 1;
      const e0 = df.span / 2 - 0.9, holes = [{ t0: -e0, t1: -1.7, y0: 0.56, y1: 3.3 }, { t0: 1.7, t1: e0, y0: 0.56, y1: 3.3 }, { t0: -1.6, t1: 1.6, y0: 0, y1: 3.3 }];
      F.cladAround(ctx, df, 0, par, holes, S, WHITE);
      for (const h of holes.slice(0, 2)) { F.box(ctx, df, (h.t0 + h.t1) / 2, 1.93, h.t1 - h.t0, 2.74, 0.02, GL, -0.06); F.box(ctx, df, (h.t0 + h.t1) / 2, 0.28, h.t1 - h.t0 + 0.1, 0.56, S + 0.05, TEAL); }
      // the band of coloured squares over the glass
      const n = Math.floor(df.span / 0.8); for (let i = 0; i < n; i++) if ((i * 5) % 7 < 5) F.box(ctx, df, -df.span / 2 + (i + 0.5) * df.span / n, 4.55 + ((i * 3) % 4) * 0.12, 0.62, 0.62, S + 0.05, [TEAL, CORAL, YEL, 0xcfd9d6][(i * 7) % 4]);
      F.box(ctx, df, 0, par - 0.06, df.span + 0.3, 0.2, S + 0.16, TEAL);
      // flanks: painted block, a pilaster every bay, a colour stripe down the length; the back: a dock door and the machine-room door
      const BL = 0xd9d2c0, BD = F.shade(BL, 0.86);
      for (const f of F.flanks(ctx)) {
        const back = (f.s ^ 1) === ctx.doorSide;
        F.box(ctx, f, 0, par / 2, f.span + 0.08, par, 0.04, BL); F.box(ctx, f, 0, 0.3, f.span + 0.1, 0.6, 0.075, 0x5a6a6c);
        for (let y = 0.8; y < par - 0.2; y += 0.8) F.box(ctx, f, 0, y, f.span, 0.022, 0.05, BD);
        const m = max(3, Math.round(f.span / 5.2)), L = F.bayLines(f, m, 0.3); for (const t of L) F.rib(ctx, f, t, 0.6, par - 0.2, 0.5, 0.15, BD);
        F.box(ctx, f, 0, 3.7, f.span, 0.34, 0.09, TEAL); F.box(ctx, f, 0, 4.02, f.span, 0.12, 0.09, CORAL); F.box(ctx, f, 0, par - 0.06, f.span + 0.26, 0.18, 0.22, TEAL);
        const b0 = F.bays(f, m, 0.3);
        if (back) {
          const t = b0[0].t; F.box(ctx, f, t, 1.55, 2.9, 3.0, 0.09, 0x8a9097); for (let i = 1; i < 11; i++) F.box(ctx, f, t, i * 0.28, 2.86, 0.03, 0.11, 0x6c727a); F.box(ctx, f, t, 3.2, 3.2, 0.36, 0.36, 0x5c6168);
          const t2 = b0[b0.length - 1].t; F.box(ctx, f, t2, 1.1, 1.05, 2.2, 0.08, 0x3a3f45); F.box(ctx, f, t2, 1.08, 0.9, 2.08, 0.11, 0x4f7f86); F.box(ctx, f, t2 + 0.34, 1.05, 0.05, 0.16, 0.16, 0xc9ced0);
        } else {
          const t = b0[1].t; F.box(ctx, f, t, 1.12, 1.9, 2.24, 0.08, 0x2a2d31); for (const e of [-0.45, 0.45]) { F.box(ctx, f, t + e, 1.08, 0.84, 2.08, 0.11, CORAL); F.box(ctx, f, t + e, 1.0, 0.7, 0.05, 0.15, 0xc9ced0); } F.box(ctx, f, t, 2.5, 2.3, 0.1, 0.6, 0x4a4f55);
          for (let i = 3; i < b0.length; i += 2) { F.box(ctx, f, b0[i].t, 2.7, 1.1, 0.7, 0.1, 0x6c727a); for (let q = 0; q < 5; q++) F.box(ctx, f, b0[i].t, 2.45 + q * 0.125, 1.0, 0.03, 0.13, 0x8a9097); }
        }
        for (const e of [-1, 1]) F.rib(ctx, f, e * (f.span / 2 - 0.7), 0.1, par - 0.4, 0.1, 0.16, 0x6c727a, 0.05);
      }
      F.corners(ctx, par / 2 + 0.2, par - 0.6, 0.5, 0.14, BD);
      // the roof: a row of packaged units down the ridge
      const z = ctx.doorSide < 2; for (let i = 0; i < 4; i++) { const u = (z ? ctx.d : ctx.w) * (-0.18 + i * 0.17) * (ctx.doorSide === 1 || ctx.doorSide === 3 ? -1 : 1), x = z ? 2.4 : u, zz = z ? u : 2.4; ctx.dbox(x, top + 0.14, zz, 2.6, 0.28, 1.7, 0x5a5e63); ctx.dbox(x, top + 0.86, zz, 2.4, 1.16, 1.5, 0xb9bcbf); ctx.dbox(x, top + 1.48, zz, 0.9, 0.08, 0.9, 0x2b2e33); }
    },
  });

  function make(b, kind, F) {
    if (F.Ti < 9.4 || F.Bi < 35 || F.stair) return null;
    const Q = { Ti: F.Ti, Bi: F.Bi, w0: F.wt, floors: [] };
    Q.lane = []; for (let i = 0; i < LANES; i++) Q.lane.push(-PAIR * LANES / 4 + ((i / 2) | 0) * PAIR + (i % 2 ? 1 : 0) * (LW + 2 * GUT) + GUT + LW / 2);
    Q.counter = { a: 5.7, v: 4.2, len: 5.2, deep: 0.8 }; Q.clerk = { a: 5.0, v: 5.3, da: 0, dv: -1 };
    return Q;
  }
  const LIVE = { rec: null };
  function pit(P, a, vb) {                                                       // a settee ring open to the lane, its console
    const G = P.at(a, vb, 0, 1);
    for (const e of [-1, 1]) for (let i = 0; i < 3; i++) { const L = G.at(e * 1.2, -0.65 + i * 0.6, -e, 0); chair(L); }
    G.box(0, -0.75, 0, 0.12, 0.7, 0.12, C.chrome); G.box(0, -0.75, 0.7, 0.62, 0.06, 0.42, WHITE); G.box(0, -0.78, 0.76, 0.42, 0.3, 0.05, 0x23262c); G.box(0, -0.812, 0.79, 0.36, 0.23, 0.006, 0x7fc4cc, { glow: true });
    G.cyl(0.2, -0.6, 0.76, 0.08, 0.14, CORAL, { seg: 10 }); G.solid(-0.3, -0.95, 0.3, -0.55, 0, 0.8);
  }
  function chair(L) {                                                            // a moulded shell on the row's beam
    L.box(0, 0.02, 0.4, 0.5, 0.05, 0.46, CORAL); L.beam(0, -0.2, 0.42, 0, -0.27, 0.86, 0.05, 0.5, CORAL); L.box(0, 0.22, 0.38, 0.5, 0.05, 0.05, K.shade(CORAL, 0.85));
    L.box(0, 0, 0.05, 0.06, 0.35, 0.3, C.chrome); L.box(0, 0, 0, 0.3, 0.04, 0.4, C.chrome); L.seat(0, 0.03, 0, 1, "bench", 0.45); L.solid(-0.25, -0.28, 0.25, 0.25, 0, 0.45);
  }
  function build(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, w0 = Q.w0, H = P.H, SH = sheet(), WALL = 0xe9e3d2;
    const PIT0 = 8.4, APP = FOUL - 4.6, END = FOUL + LANE;
    // ---- the shell's inside: carpet to the pits, maple from the approach on
    P.plane(-Ti, w0, Ti, APP, "carpet", 0x2f6a72); P.plane(-Ti, APP, Ti, Q.Bi, "vinyl", 0x3a3c40); P.ceiling(-Ti, w0, Ti, Q.Bi, 0xdfe3e0);
    P.box(0, APP - 0.05, 0, 2 * Ti, 0.012, 0.1, C.chrome);
    for (let i = 0; i < 6; i++) for (const a of [-6.2, 0, 6.2]) { const v = 2.2 + i * 2.9; if (v < APP + 3) P.light(a, v, { kind: "panel", r: 6, i: 0.5, color: 0xfff0d8 }); }
    for (let i = 0; i < 4; i++) for (const a of [-5, 5]) P.light(a, FOUL + 2 + i * 4.6, { kind: "strip", along: "a", r: 6.5, i: 0.3, color: 0xffe6c4 });
    // side walls: a teal dado, then a frieze of falling discs
    for (const e of [-1, 1]) { P.box(e * (Ti - 0.02), Q.Bi / 2, 0, 0.03, 1.1, Q.Bi - 0.8, TEAL); P.box(e * (Ti - 0.03), Q.Bi / 2, 1.1, 0.05, 0.06, Q.Bi - 0.8, C.chrome);
      for (let i = 0; i < 16; i++) { const v = 2 + i * (Q.Bi - 4) / 15; P.hcyl(e * (Ti - 0.025), v, 2.3 + ((i * 7) % 5) * 0.4, 0.03, 0.5 + ((i * 3) % 4) * 0.22, 1, 0, [CORAL, YEL, TEAL, WHITE][(i * 5) % 4], { seg: 20 }); } }
    P.box(0, w0 + 1.0, 0.002, 2.8, 0.012, 1.5, 0x23262c);
    // ---- the counter: shoes in their pigeonholes behind it
    const c0 = Q.counter, N = P.at(c0.a, c0.v, 0, -1), hl = c0.len / 2;
    N.box(0, 0, 0, c0.len, 1.04, 0.78, TEAL); N.box(0, 0, 1.04, c0.len + 0.1, 0.05, 0.88, WHITE); N.box(0, 0.4, 0.06, c0.len - 0.1, 0.1, 0.03, C.chrome); for (let i = 0; i < 7; i++) N.box(-hl + 0.4 + i * 0.73, 0.4, 0.3, 0.46, 0.46, 0.03, [CORAL, YEL, WHITE][i % 3]);
    N.box(1.6, -0.06, 1.09, 0.4, 0.1, 0.38, 0x23262c); N.box(1.6, -0.12, 1.24, 0.36, 0.26, 0.05, 0x23262c); N.box(1.6, -0.15, 1.26, 0.31, 0.2, 0.006, 0x9ec3d4, { glow: true }); N.solid(-hl, -0.4, hl, 0.4, 0, 1.1);
    if (CBZ.cityRegisterPoint) { const a = N.a(1.6, -0.2), v = N.v(1.6, -0.2), a1 = N.a(1.6, -1.2), v1 = N.v(1.6, -1.2); CBZ.cityRegisterPoint(B.ox + F.X(a, v), B.fy + 1.14, B.oz + F.Z(a, v), F.X(a1, v1) - F.X(a, v), F.Z(a1, v1) - F.Z(a, v), { width: 0.4, height: 0.1, depth: 0.38 }); }
    P.wallA(6.4, c0.a - hl - 0.4, Ti, null, { tint: WALL, h: 2.9 }); P.wallV(c0.a - hl - 0.4, 6.4, PIT0 + 0.4, null, { tint: WALL, h: 2.9 }); P.wallA(PIT0 + 0.4, c0.a - hl - 0.4, Ti, [{ c: Ti - 1.0, w: 0.9, h: 2.1, leaf: { hinge: 1, side: -1, color: CORAL } }], { tint: WALL, h: 2.9 });
    const R = P.at(c0.a + 0.1, 6.33, 0, -1);
    R.box(0, 0.17, 0.1, 5.2, 2.0, 0.02, 0x3a2f28); for (let r = 0; r <= 8; r++) R.box(0, 0.17, 0.1 + r * 0.25, 5.2, 0.02, 0.32, 0xa77b52); for (let i = 0; i <= 13; i++) R.box(-2.6 + i * 0.4, 0.17, 0.1, 0.02, 2.0, 0.32, 0xa77b52);
    for (let r = 0; r < 8; r++) for (let i = 0; i < 13; i++) if ((i * 5 + r * 3) % 7) for (const q of [-0.08, 0.08]) { const x = -2.4 + i * 0.4 + q, y = 0.12 + r * 0.25; R.box(x, 0.2, y, 0.09, 0.07, 0.24, (i + r) % 2 ? 0xb3342e : 0x2f5fa8); R.box(x, 0.13, y + 0.06, 0.08, 0.06, 0.1, 0xf1ede2); }
    R.solid(-2.6, 0, 2.6, 0.34, 0, 2.1);
    board(P, B, F, SH, [344, 128, 340, 128], c0.a, 6.4 - T / 2 - 0.03, 2.56, 2.5, 0.72, 0, -1);
    // the toilets behind that wall
    if (CR.upperKit && CR.upperKit.wcPan) { const x = c0.a - hl; P.plane(x, 6.5, Ti, PIT0 + 0.3, "tile", 0xe2e6e4); for (let i = 0; i < 3; i++) { CR.upperKit.wcPan(P.at(x + 0.8 + i * 1.2, 6.48, 0, 1)); P.box(x + 1.4 + i * 1.2, 7.05, 0.15, 0.04, 1.85, 1.1, 0x9fb6b4); } CR.upperKit.basin(P.at(Ti - 0.01, 7.0, -1, 0)); P.light(c0.a, 7.4, { kind: "dome", y: B.fy + 2.84, r: 4, i: 0.55 }); }
    // ---- the snack end: a counter with stools, four tables, two arcade cabinets
    { const S = P.at(-Ti + 0.02, 3.6, 1, 0); S.box(0, 0.3, 0, 4.4, 0.9, 0.58, 0x8a9097); S.box(0, 0.3, 0.9, 4.44, 0.04, 0.62, C.chrome); S.box(-1.3, 0.3, 0.94, 0.8, 0.34, 0.5, 0x8a9097); S.box(-1.3, 0.56, 1.0, 0.7, 0.2, 0.01, 0x23262c); S.box(0.1, 0.3, 0.94, 0.6, 0.42, 0.44, CORAL); S.box(0.1, 0.53, 1.12, 0.4, 0.12, 0.02, WHITE);
      for (let i = 0; i < 3; i++) S.cyl(1.0 + i * 0.3, 0.3, 0.94, 0.14, 0.2 + i * 0.05, [0xf1ede2, YEL, CORAL][i], { seg: 10 }); S.solid(-2.2, 0, 2.2, 0.6, 0, 0.95);
      S.box(0, 1.65, 0, 4.4, 1.0, 0.5, WHITE); S.box(0, 1.65, 1.0, 4.5, 0.05, 0.66, TEAL); S.box(0, 1.91, 0.1, 4.3, 0.8, 0.02, CORAL); S.solid(-2.2, 1.4, 2.2, 1.95, 0, 1.05);
      for (let i = 0; i < 4; i++) S.furn("stool", -1.6 + i * 1.07, 2.4, 0, -1, {}); if (B.person) B.person({ x: F.X(S.a(0.6, 1.0), S.v(0.6, 1.0)), z: F.Z(S.a(0.6, 1.0), S.v(0.6, 1.0)), face: P.yaw(1, 0), job: "cook" }); }
    for (const q of [[-3.6, 2.4], [-3.6, 5.0], [-0.6, 6.6], [-4.4, 7.2]]) { P.furn("table", q[0], q[1], 0, 1, { w: 0.9, d: 0.9, round: true, chairs: 3 }); }
    for (let i = 0; i < 2; i++) { const L = P.at(-Ti + 0.02, 6.7 + i * 0.95, 1, 0); L.box(0, 0.4, 0, 0.72, 0.9, 0.78, [0x6a2f8a, 0x23262c][i]); L.box(0, 0.3, 0.9, 0.72, 0.9, 0.58, [0x6a2f8a, 0x23262c][i]); L.box(0, 0.6, 1.05, 0.56, 0.46, 0.02, [0x58e0a0, 0xffb43c][i], { glow: true }); L.box(0, 0.62, 0.92, 0.6, 0.05, 0.3, 0x3a3f45); L.cyl(-0.14, 0.62, 0.97, 0.03, 0.09, CORAL, { seg: 6 }); L.box(0, 0.62, 1.62, 0.66, 0.18, 0.02, YEL, { glow: true }); L.solid(-0.36, 0, 0.36, 0.8, 0, 1.8); }
    // ---- the pits, the ball racks between them, the ball returns
    const BC = [0xb3342e, 0x23262c, 0x2f5fa8, 0x2f8f4f, 0xe2603f, 0x6a2f8a, 0xf0b83a, 0x7a8a90];
    for (let p = 0; p < LANES / 2; p++) {
      const a = (Q.lane[p * 2] + Q.lane[p * 2 + 1]) / 2; pit(P, a, 10.2);
      const L = P.at(a, FOUL - 3.7, 0, 1); L.box(0, 0, 0, 0.4, 0.56, 1.7, 0x2b4a50); L.box(0, 0, 0.56, 0.46, 0.06, 1.8, C.chrome); L.box(0, 0, 0.62, 0.05, 0.1, 1.7, 0x23262c); L.box(0, 0.98, 0.1, 0.44, 0.62, 0.34, CORAL);
      for (let i = 0; i < 6; i++) L.box((i % 2 ? 1 : -1) * 0.115, -0.66 + ((i / 2) | 0) * 0.27 + (i % 2) * 0.1, 0.62, BALLR * 2, BALLR * 2, BALLR * 2, BC[(i * 3 + p) % 8], { shape: "cyl", seg: 14 }); L.solid(-0.24, -0.9, 0.24, 1.15, 0, 0.7);
    }
    for (const e of [-1, 1]) { const L = P.at(e * (Ti - 0.02), 10.0, -e, 0); for (const y of [0.35, 0.75, 1.15]) { L.box(0, 0.2, y, 2.6, 0.03, 0.3, C.chrome); L.box(0, 0.34, y + 0.02, 2.6, 0.04, 0.03, C.chrome); for (let i = 0; i < 10; i++) L.box(-1.17 + i * 0.26, 0.19, y + 0.03, 0.215, 0.215, 0.215, BC[(i * 5 + ((y * 10) | 0)) % 8], { shape: "cyl", seg: 12 }); } for (const x of [-1.3, 1.3]) L.box(x, 0.2, 0, 0.05, 1.5, 0.32, C.chrome); L.solid(-1.3, 0, 1.3, 0.36, 0, 1.4); }
    // ---- THE LANES: maple approach with its dots, gutters, the arrows, the deck; capping between
    const MAP = 0xd9a86a, half = PAIR * LANES / 4;
    P.box(0, (APP + FOUL) / 2, 0, 2 * half + 0.1, 0.03, FOUL - APP, MAP); for (let i = 1; i < 40; i++) P.box(-half + i * 2 * half / 40, (APP + FOUL) / 2, 0.03, 0.006, 0.0015, FOUL - APP, 0xb98850);
    for (let i = 0; i < LANES; i++) {
      const a = Q.lane[i], v1 = FOUL + LANE;
      P.box(a, (FOUL + v1) / 2, 0, LW, 0.03, LANE, i % 2 ? 0xdcb077 : 0xd8a96e); for (let k = 1; k < 7; k++) P.box(a - LW / 2 + k * LW / 7, (FOUL + v1) / 2, 0.03, 0.005, 0.0015, LANE, 0xb98850);
      for (const e of [-1, 1]) { P.box(a + e * (LW + GUT) / 2, (FOUL + v1) / 2, 0.002, GUT - 0.01, 0.008, LANE, 0x4a4f55); P.box(a + e * (LW / 2 + GUT + 0.03), (FOUL + v1) / 2, 0, 0.06, 0.05, LANE, 0x2b4a50); }
      P.box(a, FOUL, 0.03, LW, 0.003, 0.05, 0x1c1d20);
      for (let k = -3; k <= 3; k++) { const L = P.at(a + k * 0.14, FOUL + 4.3 + (3 - Math.abs(k)) * 0.16, 0, 1); L.box(0, 0, 0.03, 0.035, 0.003, 0.13, 0x3a2a20); P.box(a + k * 0.14, FOUL - 0.3, 0.03, 0.025, 0.003, 0.025, 0x3a2a20); P.box(a + k * 0.14, FOUL - 3.6, 0.03, 0.025, 0.003, 0.025, 0x3a2a20); }
      if (i % 2 === 1 && i < LANES - 1) P.box((a + Q.lane[i + 1]) / 2, (FOUL + v1) / 2, 0, PAIR - 2 * (LW + 2 * GUT) - 0.12, 0.09, LANE, 0x35575d);
      // the pit's kickbacks and its dark curtain
      for (const e of [-1, 1]) P.box(a + e * (LW / 2 + GUT + 0.02), v1 - 0.35, 0, 0.04, 0.7, 1.6, 0x23262c); P.box(a, v1 + 0.55, 0, LW + 2 * GUT, 0.8, 0.06, 0x101214);
      // the lane's monitor hangs over the approach end
    }
    for (const e of [-1, 1]) P.solid(e * half, FOUL, e * Ti, END, 0, 0.04);
    // the masking wall over the pin deck, the machines' housing behind it
    P.box(0, END - 0.75, 0.62, 2 * Ti, H - 0.62, 0.1, 0x1d5b62); P.solid(-Ti, END - 0.85, Ti, END - 0.7, 0.0, H); for (const e of [-1, 1]) P.box(e * (half + Ti) / 2, END - 0.75, 0, Ti - half, 0.62, 0.1, 0x1d5b62);
    if (SH) for (let i = 0; i < LANES / 2; i++) { const a = (Q.lane[i * 2] + Q.lane[i * 2 + 1]) / 2; board(P, B, F, SH, [700, 0, 324, 256], a, END - 0.81, 0.62 + 0.75, PAIR - 0.03, 1.45, 0, -1); }
    P.box(0, END - 0.82, 0.6, 2 * half, 0.05, 0.06, YEL); 
    for (let i = 0; i < LANES; i++) P.box(Q.lane[i], END - 0.15, 0.66, LW, 0.05, 0.1, 0xfff2d0, { glow: true });
    // ---- the pins, the balls, the monitors
    game(P, Q, B);
    for (const q of [[0, 1], [3, 0]]) { const a = (Q.lane[q[0] * 2] + Q.lane[q[0] * 2 + 1]) / 2; const g = P.at(a, 10.2, 0, 1); if (B.person) B.person({ x: F.X(g.a(0, 0.9), g.v(0, 0.9)), z: F.Z(g.a(0, 0.9), g.v(0, 0.9)), face: P.yaw(0, 1), job: "visitor", when: evening }); }
    for (const i of [1, 6]) if (B.person) B.person({ x: F.X(Q.lane[i], FOUL - 1.0), z: F.Z(Q.lane[i], FOUL - 1.0), face: P.yaw(0, 1), job: "bowler" });
  }
  const evening = function () { const h = CBZ.citySunHour ? +CBZ.citySunHour() : 12; return h >= 17 || h < 2; };
  function board(P, B, F, SH, px, a, v, y, w, h, da, dv) { if (SH) B.own(V.boards(null, SH, [{ px: px, x: F.X(a, v), y: B.fy + y, z: F.Z(a, v), w: w, h: h, yaw: P.yaw(da, dv) }])); }

  /* ==========================================================================
     THE GAME. Lane space: s along the lane from the foul line, u across it.
     ========================================================================== */
  const ROWV = 0.264, HEAD = LANE - 0.86;
  const SPOTS = []; for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) SPOTS.push([(i - r / 2) * 0.3048, HEAD + r * ROWV]);
  const HOUSE = [1, 6];
  let paint = null, MM = null, QQ = null, VP = null, VS = null, UP = null, AX = null;
  function game(P, Q, B) {
    const F = Q.F, pins = new THREE.InstancedMesh(pinGeo(1, CBZ.deviceClass === "phone" ? 7 : 12), paint || (paint = shared(new THREE.MeshLambertMaterial({ color: 0xf6f2e8 }))), LANES * 10);
    const neck = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0245, 0.0265, 0.02, 10), shared(new THREE.MeshLambertMaterial({ color: 0xc23a2c })), LANES * 10);
    const balls = []; for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(BALLR, 18, 12), shared(new THREE.MeshLambertMaterial({ color: [0x2438a0, 0xb3342e, 0x1f6a4a][i] }))); m.visible = false; balls.push(m); B.own(m); }
    pins.frustumCulled = neck.frustumCulled = false; pins.castShadow = false; B.own(pins); B.own(neck);
    const cv = typeof document !== "undefined" ? document.createElement("canvas") : null; let mon = null;
    if (cv) { cv.width = 512; cv.height = 128; const tex = new THREE.CanvasTexture(cv); mon = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.62), new THREE.MeshBasicMaterial({ map: tex })); mon.userData.cv = cv; mon.userData.tex = tex; B.own(mon); }
    for (let i = 0; i < LANES; i++) { const a = Q.lane[i]; P.box(a, FOUL + 0.4, 2.55, 1.24, 0.66, 0.08, 0x23262c); P.box(a, FOUL + 0.4, 3.2, 0.05, P.H - 3.2, 0.05, C.grey); P.box(a, FOUL + 0.356, 2.62, 1.12, 0.52, 0.006, i % 2 ? 0x1d5b62 : 0x234a6a, { glow: true }); for (let k = 0; k < 10; k++) P.box(a + (k - 4.5) * 0.106, FOUL + 0.35, 2.78, 0.09, 0.2, 0.004, 0xe9e4d4, { glow: true }); }
    const lanes = []; for (let i = 0; i < LANES; i++) lanes.push({ i: i, pins: fresh(), ball: null, live: 0, t: 0, dirty: true });
    const rec = { P: P, Q: Q, F: F, B: B, pins: pins, neck: neck, balls: balls, mon: mon, lanes: lanes, next: 4, x: B.ox, z: B.oz };
    LIVE.rec = rec; if (mon) { mon.visible = !!G.frames.length || G.paid; if (mon.visible) hangMon(rec, G.lane); score(); }
    for (const L of lanes) draw(rec, L);
  }
  function shared(m) { m._shared = true; return m; }
  function fresh() { return SPOTS.map(function (q) { return { u: q[0], s: q[1], vu: 0, vs: 0, down: false, tilt: 0, du: 0, ds: 1, gone: false }; }); }
  function world(rec, lane, u, s, y, out) { const a = rec.Q.lane[lane] + u, v = FOUL + s; out.set(rec.F.X(a, v), rec.B.fy + y, rec.F.Z(a, v)); return out; }
  function draw(rec, L) {
    if (!MM) { MM = new THREE.Matrix4(); QQ = new THREE.Quaternion(); VP = new THREE.Vector3(); VS = new THREE.Vector3(1, 1, 1); AX = new THREE.Vector3(); }
    for (let k = 0; k < 10; k++) {
      const p = L.pins[k], F = rec.F; AX.set(F.X(p.ds, 0) - F.X(0, 0), 0, F.Z(p.ds, 0) - F.Z(0, 0));
      // it tips about the axis square to the way it was sent
      const fx = F.X(p.du, p.ds) - F.X(0, 0), fz = F.Z(p.du, p.ds) - F.Z(0, 0); AX.set(fz, 0, -fx).normalize(); QQ.setFromAxisAngle(AX, p.tilt);
      VS.setScalar(p.gone ? 0.0001 : 1); world(rec, L.i, p.u, p.s, 0.032 + Math.sin(p.tilt) * 0.055, VP); MM.compose(VP, QQ, VS); rec.pins.setMatrixAt(L.i * 10 + k, MM);
      AX.set(0, 0.248, 0).applyQuaternion(QQ); VP.add(AX); MM.compose(VP, QQ, VS); rec.neck.setMatrixAt(L.i * 10 + k, MM);
    }
    rec.pins.instanceMatrix.needsUpdate = true; rec.neck.instanceMatrix.needsUpdate = true; L.dirty = false;
  }
  function launch(rec, lane, u, aim, speed, hook, mine) {
    const L = rec.lanes[lane]; if (L.ball) return false;
    let m = null; for (const b of rec.balls) if (!b.visible) { m = b; break; } if (!m) return false;
    m.visible = true; L.ball = { u: u, s: 0.1, vu: Math.sin(aim) * speed, vs: Math.cos(aim) * speed, hook: hook, roll: 0, m: m, mine: mine, gutter: false }; L.live = 0; if (CBZ.sfx && mine) CBZ.sfx("thud"); return true;
  }
  const knock = function (p, du, ds) { if (!p.down) { p.down = true; const l = Math.hypot(du, ds) || 1; p.du = du / l; p.ds = ds / l; } };
  function step(rec, L, dt) {
    const b = L.ball;
    for (let q = 0; q < 3; q++) {
      const h = dt / 3;
      if (b) {
        b.u += b.vu * h; b.s += b.vs * h; b.roll += Math.hypot(b.vu, b.vs) * h / BALLR; if (!b.gutter && b.s > 11) b.vu += b.hook * h;
        if (!b.gutter && Math.abs(b.u) > LW / 2) { b.gutter = true; b.vu = 0; b.u = Math.sign(b.u) * (LW + GUT) / 2; }
      }
      for (const p of L.pins) {
        if (p.gone) continue;
        if (b && !b.gutter) { const du = p.u - b.u, ds = p.s - b.s, d = Math.hypot(du, ds), R = BALLR + PINR; if (d < R && d > 1e-5) {
          const nu = du / d, ns = ds / d, rv = (b.vu - p.vu) * nu + (b.vs - p.vs) * ns; if (rv > 0) { const j = 1.7 * rv / (1 / 6.8 + 1 / 1.55); b.vu -= j / 6.8 * nu; b.vs -= j / 6.8 * ns; p.vu += j / 1.55 * nu; p.vs += j / 1.55 * ns; knock(p, p.vu, p.vs); if (CBZ.sfx && !L.hit) { L.hit = true; CBZ.sfx("clank"); } } p.u = b.u + nu * R; p.s = b.s + ns * R; } }
        const sp = Math.hypot(p.vu, p.vs); if (sp > 0.01) { p.u += p.vu * h; p.s += p.vs * h; const f = max(0, 1 - 1.5 * h); p.vu *= f; p.vs *= f; }
        if (p.down) p.tilt = min(Math.PI / 2, p.tilt + (2 + sp * 1.6) * h * 3);
        if (Math.abs(p.u) > LW / 2 + GUT - PINR) { p.u = Math.sign(p.u) * (LW / 2 + GUT - PINR); p.vu *= -0.45; } if (p.s > LANE + 0.45) { p.s = LANE + 0.45; p.vs = 0; p.vu *= 0.3; p.gone = p.tilt > 1.5; }
      }
      // a struck pin sweeps the ones beside it: standing they touch at their bellies, falling it reaches its own length
      for (let i = 0; i < 10; i++) for (let k = 0; k < 10; k++) { const p = L.pins[i], o = L.pins[k]; if (i === k || p.gone || o.gone || !p.down || Math.hypot(p.vu, p.vs) < 0.25) continue; const reach = o.down ? 2 * PINR : 2 * PINR + min(0.19, Math.sin(p.tilt) * 0.19), du = o.u - p.u, ds = o.s - p.s, d = Math.hypot(du, ds); if (d >= reach || d < 1e-5) continue; const nu = du / d, ns = ds / d, rv = (p.vu - o.vu) * nu + (p.vs - o.vs) * ns; if (rv > 0.1) { const j = 0.8 * rv; p.vu -= j * nu; p.vs -= j * ns; o.vu += j * nu; o.vs += j * ns; knock(o, o.vu, o.vs); } }
    }
    if (b) {
      if (b.s > LANE + 0.5) { b.m.visible = false; L.ball = null; L.done = b; }
      else { world(rec, L.i, b.u, b.s, b.gutter ? BALLR + 0.002 : BALLR + 0.032, b.m.position); const F = rec.F, x = F.X(0, 1) - F.X(0, 0), z = F.Z(0, 1) - F.Z(0, 0); AX.set(z, 0, -x); b.m.quaternion.setFromAxisAngle(AX, b.roll); }
    }
    L.live += dt; draw(rec, L);
  }
  // ---- your card: frames as thrown, the running score by the rules
  const G = { paid: false, lane: 0, frames: [], throws: [], total: 0 };
  function tally(th) { let s = 0, i = 0; const run = []; for (let f = 0; f < 10; f++) { const a = th[i], b = th[i + 1], c = th[i + 2]; if (a == null) break; if (a === 10) { if (b == null || c == null) break; s += 10 + b + c; i += 1; } else { if (b == null) break; if (a + b === 10) { if (c == null) break; s += 10 + c; } else s += a + b; i += 2; } run.push(s); } return run; }
  function score() {
    const r = LIVE.rec, m = r && r.mon; if (!m) return; const c = m.userData.cv.getContext("2d"), run = tally(G.throws);
    c.fillStyle = "#0f2c33"; c.fillRect(0, 0, 512, 128); c.fillStyle = "#e2603f"; c.fillRect(0, 0, 512, 30); V.words(c, "LANE " + (G.lane + 1), 10, 2, 150, 26, "#fff3d6", "Arial", { align: "left" }); V.words(c, G.over ? "FINAL " + (run[9] || 0) : "FRAME " + min(10, G.frames.length + 1), 340, 2, 160, 26, "#fff3d6", "Arial");
    for (let i = 0; i < 10; i++) { const x = 6 + i * 50; c.fillStyle = i === G.frames.length ? "#2a7f86" : "#e9e4d4"; c.fillRect(x, 38, 47, 82); const f = G.frames[i] || (i === G.frames.length ? G.cur || [] : []); let t = ""; for (let k = 0; k < f.length; k++) t += (f[k] === 10 && (k === 0 || i === 9) ? "X" : k && f[k] + f[k - 1] === 10 && f[k - 1] !== 10 ? "/" : f[k] === 0 ? "-" : f[k]) + " "; V.words(c, t.trim(), x + 2, 42, 43, 32, "#16161a", "Arial"); if (run[i] != null) V.words(c, String(run[i]), x + 2, 80, 43, 34, "#a5321c", "Arial"); }
    m.userData.tex.needsUpdate = true;
  }
  function hangMon(rec, lane) { const v = world(rec, lane, 0, 0.34, 2.88, rec.mon.position); rec.mon.rotation.y = rec.P.yaw(0, -1); rec.mon.visible = true; return v; }
  function result(rec, L) {
    const n = L.pins.filter(function (p) { return p.down; }).length, first = !(G.cur && G.cur.length), last = G.frames.length === 9, before = first ? 0 : L.stood, now = n - before;
    if (!G.cur) G.cur = []; G.cur.push(now); G.throws.push(now); L.stood = n;
    let end = false, rack = false;
    if (!last) { end = n === 10 || G.cur.length === 2; rack = end; }
    else { rack = n === 10 || G.cur.length === 2 && n < 10; end = G.cur.length === 3 || G.cur.length === 2 && G.cur[0] + G.cur[1] < 10; }
    for (const p of L.pins) if (p.down) p.gone = true;
    if (rack || end) { L.pins = fresh(); L.stood = 0; }
    if (end) { G.frames.push(G.cur); G.cur = null; }
    if (now === 10 && CBZ.sfx) CBZ.sfx("win");
    if (G.frames.length === 10) { const r = tally(G.throws), t = r[9] || 0; G.over = true; G.paid = false; const lot = V.lotOf("bowling"), v = lot && lot.building.vendor; V.say(v, t >= 200 ? "Two hundred! Put your name on the wall." : t >= 130 ? t + ". Not bad at all." : t + ". Bumpers are free, you know."); if (t >= 200 && CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(1); }
    score(); draw(rec, L);
  }
  let hS = 11; const rnd = function () { hS = (hS * 1103515245 + 12345) & 0x7fffffff; return hS / 0x7fffffff; };
  if (CBZ.onUpdate) CBZ.onUpdate(58.4, function (dt) {
    const rec = LIVE.rec; if (!rec) return; if (!rec.pins.parent || !rec.pins.parent.parent) { LIVE.rec = null; return; }
    const P = CBZ.player && CBZ.player.pos; if (!P || CBZ.game.mode !== "city" || Math.abs(P.x - rec.x) + Math.abs(P.z - rec.z) > 45) return;
    for (const L of rec.lanes) {
      if (L.ball || L.done) { step(rec, L, min(dt, 0.05)); if (L.done && L.live > (LANE / 5) + 1.6) { const mine = L.done.mine; L.done = null; L.hit = false; if (mine) result(rec, L); else { L.pins = fresh(); draw(rec, L); } } }
    }
    rec.next -= dt; if (rec.next <= 0) { rec.next = 7 + rnd() * 8; const i = HOUSE[(rnd() * 2) | 0], l = V.lotOf("bowling"); if (!(G.paid && G.lane === i) && l && !(CBZ.cityShopOpenNow && !CBZ.cityShopOpenNow(l))) launch(rec, i, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.035, 7 + rnd() * 1.5, (rnd() - 0.5) * 0.5, false); }
  });
  // the foul line you stand at: { lane, u } or null
  function atLine(px, pz, py) {
    const rec = LIVE.rec; if (!rec || Math.abs(py - rec.B.fy) > 1.2) return null; const F = rec.F, lx = px - rec.x, lz = pz - rec.z, v = lx * F.inx + lz * F.inz + F.halfIn, a = F.s * (lx * F.tx + lz * F.tz);
    if (v < FOUL - 2.4 || v > FOUL + 0.4) return null; for (let i = 0; i < LANES; i++) if (Math.abs(a - rec.Q.lane[i]) < LW / 2 + 0.1) return { lane: i, u: max(-0.42, min(0.42, a - rec.Q.lane[i])), x: px, z: pz };
    return null;
  }
  V.zone({ id: "zone-bowl", kind: "bowl", label: "Lane", prio: 13,
    find: function (px, pz, py) { const t = atLine(px, pz, py), rec = LIVE.rec; if (!t || !G.paid || HOUSE.indexOf(t.lane) >= 0) return null; if (G.throws.length && t.lane !== G.lane) return null; const L = rec.lanes[t.lane]; return L.ball || L.done ? null : t; },
    options: [{ id: "bowl-throw", slot: "e", label: function () { return "Bowl"; }, onSelect: function (t) {
      const rec = LIVE.rec; if (!rec || !t) return; if (!G.throws.length) { G.lane = t.lane; if (rec.mon) { hangMon(rec, G.lane); score(); } }
      const yaw = CBZ.cam ? CBZ.cam.yaw : 0, dx = -Math.sin(yaw), dz = -Math.cos(yaw), F = rec.F, along = dx * F.inx + dz * F.inz, across = F.s * (dx * F.tx + dz * F.tz); if (along < 0.3) return;
      launch(rec, t.lane, t.u, max(-0.09, min(0.09, Math.atan2(across, along))) + (rnd() - 0.5) * 0.008, 7.6 + rnd() * 0.8, (rnd() - 0.5) * 0.3, true);
    } }] });

  function after(lot, b, r, env) {
    const S = sheet(), s = r.side, f = V.faceOf(b, s), list = [], glow = [], hz = s < 2;
    const ax = function (t, y, n, w, h, d, col, arr) { const q = f.at(t, y, n); (arr || list).push([q.x, y, q.z, hz ? w : d, h, hz ? d : w, col]); };
    // the folded canopy: seven plates that rise and fall, on raked legs
    const folds = 8, cw = 14.4, cd = 3.4, y0 = 3.55, up = 0.85, st = cw / folds;
    for (let i = 0; i < folds; i++) {
      const g = new THREE.BoxGeometry(Math.hypot(st, up) + 0.04, 0.12, cd), sg = i % 2 ? -1 : 1; g.rotateZ(sg * Math.atan2(up, st)); if (!hz) g.rotateY(Math.PI / 2); const q = f.at(-cw / 2 + (i + 0.5) * st, y0 + up / 2, cd / 2 + 0.1);
      if (s === 0 || s === 3) { /* the fold is symmetric: a mirrored run reads the same */ } list.push({ geo: g, x: q.x, y: q.y, z: q.z, color: WHITE });
      const e = new THREE.BoxGeometry(Math.hypot(st, up) + 0.04, 0.16, 0.07); e.rotateZ(sg * Math.atan2(up, st)); if (!hz) e.rotateY(Math.PI / 2); const q2 = f.at(-cw / 2 + (i + 0.5) * st, y0 + up / 2, cd + 0.12); list.push({ geo: e, x: q2.x, y: q2.y, z: q2.z, color: i % 2 ? TEAL : CORAL });
    }
    for (let i = 0; i <= folds; i += 2) { const t = -cw / 2 + i * st, a = f.at(t, 0, cd - 0.35), c = f.at(t, 0, cd - 0.85); const g = new THREE.CylinderGeometry(0.06, 0.06, y0 + 0.1, 10); g.rotateX(hz ? (s === 1 ? 0.13 : -0.13) : 0); if (!hz) g.rotateZ(s === 3 ? -0.13 : 0.13); list.push({ geo: g, x: (a.x + c.x) / 2, y: y0 / 2 + 0.02, z: (a.z + c.z) / 2, color: 0xd2d6da }); V.solid(b, b.ox + c.x - 0.1, b.ox + c.x + 0.1, b.oz + c.z - 0.1, b.oz + c.z + 0.1, 0, y0); }
    // the pylon: two blades through the canopy, the name board on them, the pin on top
    const pt = f.span / 2 - 4.2, pn = -1.6;
    for (const e of [-1, 1]) ax(pt + e * 3.55, 5.2, pn, 0.34, 10.0, 0.7, e < 0 ? TEAL : CORAL);
    ax(pt, 8.35, pn, 6.6, 1.9, 0.5, 0x7a2f1f); const boardsL = [];
    for (const e of [0, 1]) { const q = f.at(pt, 8.35, pn + (e ? -0.26 : 0.26)); boardsL.push({ px: [0, 0, 700, 128], x: q.x, y: q.y, z: q.z, w: 6.4, h: 1.7, yaw: f.yaw + (e ? Math.PI : 0) }); }
    { const q = f.at(pt, 9.95, pn); list.push({ geo: pinGeo(12, 20), x: q.x, y: 9.4, z: q.z, color: 0xf6f2e8 }); for (const y of [12.2, 12.52]) list.push({ geo: new THREE.CylinderGeometry(0.318, 0.325, 0.14, 20), x: q.x, y: y, z: q.z, color: 0xc23a2c }); ax(pt, 10.1, pn, 7.5, 0.16, 0.8, WHITE); }
    for (const e of [-1, 1]) ax(pt + e * 3.34, 8.35, pn, 0.07, 1.95, 0.56, 0xff8a5a, glow); for (const y of [7.36, 9.34]) ax(pt, y, pn, 6.7, 0.07, 0.56, 0xff8a5a, glow);
    boardsL.push(V.boardOn(b, s, [0, 128, 340, 128], -f.span / 2 + 3.4, 5.3, 0.3, 3.0, 1.12)); ax(-f.span / 2 + 3.4, 5.3, 0.2, 3.1, 1.22, 0.16, 0x23262c);
    V.boxes(b.group, list); V.boxes(b.group, glow, { glow: true }); V.boards(b.group, S, boardsL, "bowling-boards");
    const heads = []; for (const t of [-5.4, 0, 5.4]) { const q = f.at(t, 3.4, 1.8); heads.push({ x: b.ox + q.x, y: 3.45, z: b.oz + q.z, s: 1.1, gy: 0.16, r: 4 }); } V.lamps(env.root, heads);
  }

  V.add("bowling", {
    name: "Kingpin Lanes", sign: CORAL, w: 20, d: 36, storeys: 1, color: WHITE, keeper: "Shoe counter",
    hours: [10, 2], till: 360, trade: { cat: "goods", cls: "night" }, stock: ["Burger", "Fries", "Hotdog", "Soda", "Water", "Chips", "Candy Bar"],
    icon: { c: "#2fa6ae", r: 59, n: "Bowling alley", g: function (g) { g.beginPath(); g.moveTo(-1.4, -8); g.quadraticCurveTo(2.4, -8.6, 1.8, -4); g.quadraticCurveTo(1, -2, 3.2, 1.6); g.quadraticCurveTo(4.2, 5, 2.4, 7.8); g.lineTo(-3.4, 7.8); g.quadraticCurveTo(-5.2, 5, -4, 1.6); g.quadraticCurveTo(-1.8, -2, -2.8, -4); g.quadraticCurveTo(-3.4, -7.6, -1.4, -8); g.fill(); g.beginPath(); g.arc(6, 4.6, 3.2, 0, 7); g.fill(); } },
    shell: function () { return { fh: 5.2, dress: { style: "bowlingalley" }, stairs: false }; },
    make: make, build: build, after: after, game: { state: G, live: LIVE, launch: launch, tally: tally, step: step },
    ask: function (v, lot, add) {
      if (G.paid) return;
      add("lane", "Lane $18", function (vv) { if (!V.pay(vv, 18, "Eighteen, shoes included.")) return; G.paid = true; G.over = false; G.throws = []; G.frames = []; G.cur = null; const r = LIVE.rec; if (r) { G.lane = 4; for (const i of [2, 3, 4, 5]) { const L = r.lanes[i]; if (!L.ball) { L.pins = fresh(); L.stood = 0; draw(r, L); } } if (r.mon) { hangMon(r, G.lane); score(); } } V.say(vv, "Any empty lane. Stand at the line and let it go."); });
    },
  });
})();
