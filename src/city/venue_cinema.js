/* ============================================================
   city/venue_cinema.js: THE MAJESTIC, a 1936 picture house.

   Outside: a cream faience front in seven bays, a stepped tower over the
   doors with a blade sign on it, a canopy with letter boards on three
   edges and bulbs in its soffit, still cases either side of the glass.
   Inside: a foyer with the candy counter and the ticket till, two pairs of
   doors to one auditorium that runs the length of the building: eleven
   raked rows, the screen with its tabs on the west wall, the toilets, and
   a stair up to the projection booth behind the last row.
   The screen is the game's own television (city/television.js) on the film
   channel, so whoever sits down watches the picture.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, V = CBZ && CBZ.cityVenues, CR = CBZ && CBZ.civicRooms;
  if (!V || !CR || !CBZ.registerFacade) return;
  const K = CR.kit, T = K.T, C = K.C, min = Math.min, max = Math.max;
  const CREAM = 0xe6dcc4, CREAM_D = 0xcdbf9f, WINE = 0x7a2230, GOLD = 0xc79a45, INK = 0x23262c;

  // ---- the boards: one sheet, lit from inside -------------------------------
  function sheet() {
    return V.sheet("cinema", 1024, 512, function (c) {
      c.fillStyle = "#0b0b0e"; c.fillRect(0, 0, 1024, 512);
      // the letter board: rails, black letters on opal glass
      const board = function (y, l1, l2) {
        c.fillStyle = "#f6efdc"; c.fillRect(0, y, 768, 92);
        c.fillStyle = "rgba(60,50,40,.35)"; for (let i = 0; i <= 3; i++) c.fillRect(0, y + 2 + i * 29, 768, 2);
        V.words(c, l1, 20, y + 6, 728, 40, "#16161a", "Arial Narrow, Arial"); V.words(c, l2, 20, y + 48, 728, 36, "#a01f2c", "Arial Narrow, Arial");
      };
      board(0, "THE LAST FERRY", "ALL SEATS $14   LATE SHOW 11"); board(96, "NOW SHOWING", "THE LAST FERRY");
      // the name along the canopy's top edge
      c.fillStyle = "#5c1722"; c.fillRect(0, 192, 768, 80); V.words(c, "MAJESTIC", 20, 196, 728, 74, "#ffe7a8", "Georgia, serif");
      c.fillStyle = "#0f7a4a"; c.fillRect(772, 128, 120, 60); V.words(c, "EXIT", 780, 132, 104, 54, "#f4fff4", "Arial Black, Arial");
      // the blade: one letter over the other
      c.fillStyle = "#6d1a27"; c.fillRect(896, 0, 128, 512);
      c.strokeStyle = "#ffd27a"; c.lineWidth = 6; c.strokeRect(903, 7, 114, 498);
      const L = "MAJESTIC"; for (let i = 0; i < 8; i++) V.words(c, L[i], 912, 20 + i * 59, 96, 58, "#ffeab8", "Georgia, serif");
      // four sheets for the still cases
      const P = [["#17304a", "#e8b14a", "THE LAST", "FERRY"], ["#43201c", "#f0e2c0", "NIGHT", "FREIGHT"], ["#1f3a2c", "#e9d9a4", "SALT", "ROAD"], ["#3a2a4c", "#f2c9b0", "TWO FOR", "THE COAST"]];
      for (let i = 0; i < 4; i++) {
        const x = i * 152, y = 280, w = 148, h = 226;
        const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, P[i][0]); g.addColorStop(1, "#0d0f14"); c.fillStyle = g; c.fillRect(x, y, w, h);
        c.fillStyle = P[i][1];
        if (i === 0) { c.beginPath(); c.arc(x + 74, y + 70, 30, 0, 7); c.fill(); c.fillStyle = "#0b1420"; c.fillRect(x + 14, y + 96, 120, 14); c.fillRect(x + 40, y + 76, 60, 20); c.fillRect(x + 64, y + 56, 10, 20); }
        if (i === 1) { for (let k = 0; k < 6; k++) c.fillRect(x + 10 + k * 22, y + 40 + k * 14, 18, 60 - k * 6); }
        if (i === 2) { c.beginPath(); c.moveTo(x + 60, y + 30); c.lineTo(x + 88, y + 30); c.lineTo(x + 140, y + 126); c.lineTo(x + 8, y + 126); c.fill(); c.fillStyle = "#1f3a2c"; c.fillRect(x + 71, y + 40, 6, 80); }
        if (i === 3) { c.beginPath(); c.arc(x + 52, y + 80, 24, 0, 7); c.arc(x + 98, y + 80, 24, 0, 7); c.fill(); }
        V.words(c, P[i][2], x + 8, y + 138, w - 16, 30, P[i][1], "Georgia, serif"); V.words(c, P[i][3], x + 8, y + 168, w - 16, 34, P[i][1], "Georgia, serif");
        c.fillStyle = "rgba(255,255,255,.5)"; c.fillRect(x + 20, y + 208, w - 40, 3); c.fillRect(x + 34, y + 215, w - 68, 3);
      }
      // the price board and the way in, for the foyer
      c.fillStyle = "#1a1216"; c.fillRect(616, 280, 272, 226); V.words(c, "CANDY & TICKETS", 624, 286, 256, 34, "#ffd98a", "Georgia, serif");
      const R = ["Seat  14", "Soda  3", "Candy  2", "Chips  2", "Coffee  4"]; for (let i = 0; i < R.length; i++) V.words(c, R[i], 640, 326 + i * 35, 224, 30, "#f4ead2", "Arial", { weight: "normal" });
      c.fillStyle = "#5c1722"; c.fillRect(772, 0, 120, 60); V.words(c, "SCREEN", 776, 6, 112, 48, "#ffe7a8", "Georgia, serif");
      c.fillStyle = "#5c1722"; c.fillRect(772, 64, 120, 60); V.words(c, "TOILETS", 776, 70, 112, 48, "#ffe7a8", "Georgia, serif");
    }, { lit: true });
  }

  // ---- the front ------------------------------------------------------------
  CBZ.registerFacade("picturehouse", {
    label: "Picture House", structure: "masonry", crownsRoof: true, minStoreys: 99, window: "storefront", ownDoor: true,
    build: function (ctx, F) {
      const top = ctx.rTop, df = F.face(ctx, ctx.doorSide), par = top + max(1.1, (ctx.pp || 0.8) + 0.3), S = 0.09;
      const GL = F.glass(ctx, 0x2c343c); F.windowFrame(ctx, 0xb08a44);
      ctx.__blind = {}; for (const f of F.flanks(ctx)) ctx.__blind[f.s] = 1;
      // the glass either side of the doors, still cases beyond
      const holes = [{ t0: -4.5, t1: -1.75, y0: 0.56, y1: 3.0 }, { t0: 1.75, t1: 4.5, y0: 0.56, y1: 3.0 }, { t0: -1.6, t1: 1.6, y0: 0, y1: 3.0 }];
      F.cladAround(ctx, df, 0, par, holes, S, CREAM);
      for (const h of holes.slice(0, 2)) { F.box(ctx, df, (h.t0 + h.t1) / 2, 1.78, 2.75, 2.44, 0.02, GL, -0.06); F.box(ctx, df, (h.t0 + h.t1) / 2, 0.28, 2.9, 0.56, S + 0.04, 0x2a1518); }
      F.box(ctx, df, 0, 0.3, df.span + 0.2, 0.02, S + 0.02, 0x2a1518);
      for (const e of [-1, 1]) { const x0 = 4.7, x1 = df.span / 2; F.box(ctx, df, e * (x0 + x1) / 2, 0.28, x1 - x0, 0.56, S + 0.05, 0x2a1518); }
      // seven bays: flat piers with a fluted face, a wine band between them at two heights
      const n = 7, lines = F.bayLines(df, n, 0.35);
      for (const t of lines) {
        const y0 = Math.abs(t) < 6.2 ? 4.9 : 0.56;
        F.rib(ctx, df, t, y0, par - 0.1, 0.62, S + 0.12, CREAM); for (const q of [-0.17, 0, 0.17]) F.rib(ctx, df, t + q, y0 + 0.4, par - 0.5, 0.07, S + 0.155, CREAM_D);
      }
      for (const b of F.bays(df, n, 0.35)) {
        if (Math.abs(b.t) < 2.4) continue;
        for (const y of [6.0, 6.35, 6.7]) F.box(ctx, df, b.t, y, b.w - 0.62, 0.12, S + 0.05, WINE);
        F.box(ctx, df, b.t, 7.55, 1.0, 0.7, S + 0.05, CREAM_D); F.box(ctx, df, b.t, 7.55, 0.62, 0.36, S + 0.09, GOLD);
      }
      F.box(ctx, df, 0, par - 0.02, df.span + 0.3, 0.26, S + 0.2, CREAM_D); F.box(ctx, df, 0, par - 0.32, df.span + 0.24, 0.08, S + 0.13, WINE);
      // the stepped tower over the doors: it stands on the roof line, back to front in one mass
      const H = top + 4.6;
      F.box(ctx, df, 0, (4.9 + H - 1.0) / 2, 5.0, H - 1.0 - 4.9, 0.42, CREAM, 0); F.box(ctx, df, 0, (par + H - 1.0) / 2 + 0.05, 5.0, H - 1.0 - par - 0.05, 1.2, CREAM, -1.2);
      F.box(ctx, df, 0, (4.9 + H) / 2, 3.5, H - 4.9, 0.6, CREAM, 0); F.box(ctx, df, 0, (par + H) / 2, 3.5, H - par, 0.9, CREAM, -0.9);
      for (const q of [-1.45, -1.15, 1.15, 1.45]) F.rib(ctx, df, q, 5.0, H + 0.45, 0.14, 0.72, q * q > 1.6 ? WINE : GOLD);
      F.box(ctx, df, 0, H + 0.06, 3.7, 0.16, 1.6, CREAM_D, -0.95); F.box(ctx, df, 0, H - 0.92, 5.2, 0.16, 1.7, CREAM_D, -1.24);
      // flanks and back: brick, piers, a stone base, the exits, the rainwater pipes
      const BR = 0x8a5a45, BRD = F.shade(BR, 0.86);
      for (const f of F.flanks(ctx)) {
        const back = (f.s ^ 1) === ctx.doorSide;
        F.box(ctx, f, 0, (0.7 + par) / 2, f.span + 0.1, par - 0.7, 0.05, BR); F.box(ctx, f, 0, 0.35, f.span + 0.12, 0.7, 0.09, 0x9a9184);
        const m = max(3, Math.round(f.span / 4.4)), ls = F.bayLines(f, m, 0.35);
        for (const t of ls) F.rib(ctx, f, t, 0.7, par - 0.35, 0.55, 0.17, BRD);
        for (let y = 1.5; y < par - 0.6; y += 1.6) F.box(ctx, f, 0, y, f.span, 0.035, 0.062, BRD);
        F.box(ctx, f, 0, par - 0.12, f.span + 0.3, 0.24, 0.26, CREAM_D); F.box(ctx, f, 0, 6.6, f.span, 0.18, 0.08, CREAM_D);
        const ds = back ? [-f.span * 0.32, f.span * 0.32] : [f.s === 3 || f.s === 1 ? f.span * 0.26 : -f.span * 0.26];
        for (const t0 of ds) {                                      // an exit: two leaves in a steel frame under a hood, its lamp
          let t = t0; for (const l of ls) if (Math.abs(l - t) < 1.3) t = l + (t >= l ? 1.35 : -1.35);
          F.box(ctx, f, t, 1.12, 1.9, 2.24, 0.1, INK); for (const e of [-0.45, 0.45]) { F.box(ctx, f, t + e, 1.08, 0.84, 2.08, 0.13, 0x6b2730); F.box(ctx, f, t + e, 1.0, 0.7, 0.05, 0.17, 0xb9bec4); }
          F.box(ctx, f, t, 2.5, 2.3, 0.1, 0.62, 0x4a4f55); F.box(ctx, f, t, 2.75, 0.34, 0.16, 0.2, 0xd8d2c0);
        }
        for (const e of [-1, 1]) { const t = e * (f.span / 2 - 0.75); F.rib(ctx, f, t, 0.1, par - 0.5, 0.11, 0.22, 0x4c5156, 0.06); F.box(ctx, f, t, par - 0.55, 0.32, 0.34, 0.28, 0x4c5156, 0.02); }
      }
      F.corners(ctx, (0.7 + par) / 2 - 0.2, par - 1.1, 0.6, 0.18, BRD);
      // the roof: two air handlers on a dunnage frame and their duct, over the back
      const s = ctx.doorSide === 1 || ctx.doorSide === 3 ? -1 : 1, hz = ctx.doorSide < 2;
      const put = function (t, n2, y, a, h, dd, col) { if (hz) ctx.dbox(t, y, s * n2, a, h, dd, col); else ctx.dbox(s * n2, y, t, dd, h, a, col); };
      for (const e of [-1, 1]) {
        put(e * 5.6, 3.6, top + 0.16, 3.6, 0.32, 1.9, 0x5a5e63); put(e * 5.6, 3.6, top + 0.98, 3.3, 1.32, 1.6, 0xb4b8bb); put(e * 5.6, 3.6, top + 1.68, 1.1, 0.1, 1.1, 0x2b2e33);
        put(e * 3.4, 3.6, top + 0.86, 1.1, 0.62, 0.7, 0x9da2a6);
      }
      put(0, 3.6, top + 0.7, 5.8, 0.72, 0.8, 0xa6abaf);
    },
  });

  // ---- the plan ---------------------------------------------------------------
  const ROWS = 11, PITCH = 1.18, RISE = 0.27, FOY = 5.7;
  function make(b, kind, F) {
    if (F.Ti < 11 || F.Bi < 17 || F.stair) return null;
    const Q = { Ti: F.Ti, Bi: F.Bi, w0: F.wt, floors: [] };
    Q.v0 = FOY + T / 2; Q.v1 = F.Bi; Q.r0 = -F.Ti + 5.1;                         // the auditorium, its first row
    Q.end = Q.r0 + ROWS * PITCH + 1.0;                                          // the wall behind the last row
    for (let j = 1; j < ROWS; j++) Q.floors.push({ a0: Q.r0 + j * PITCH - PITCH / 2, a1: j === ROWS - 1 ? Q.end - T / 2 : Q.r0 + j * PITCH + PITCH / 2, v0: Q.v0, v1: Q.v1, y: j * RISE, wall: true });
    // the booth: a flight along the back wall of its lobby and the floor at its head
    Q.by = 3.3; Q.s0 = 11.4; Q.s1 = Q.s0 + 4.0;
    Q.floors.push({ a0: Q.end + T / 2, a1: F.Ti, v0: Q.s1, v1: Q.v1, y: Q.by });
    Q.counter = { a: 5.4, v: 3.9, len: 6.4, deep: 0.8 };
    Q.clerk = { a: 4.2, v: 4.95 };
    return Q;
  }
  function seat(L, y, col) {
    L.box(0, 0.04, y + 0.36, 0.48, 0.12, 0.46, col); L.beam(0, -0.2, y + 0.44, 0, -0.32, y + 0.98, 0.1, 0.48, col);
    L.box(0, -0.12, y, 0.08, 0.36, 0.3, INK); L.box(0.28, -0.06, y + 0.56, 0.07, 0.05, 0.42, 0x3a2620); L.box(0.28, -0.1, y, 0.05, 0.56, 0.12, INK);
  }
  function build(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, w0 = Q.w0, H = P.H, SH = sheet();
    // (a wall with a lining before it is laid in the finish that is not pulled toward the eye, or its joints show through as hairlines)
    const WALL = { tint: 0xe7d9bd, h: H, mat: "set" }, SET = { mat: "set" }, DARK = { tint: 0x4a2a30, h: H }, fc = 4.4;
    // ---- THE FOYER
    P.plane(-Ti, w0, Ti, FOY, "carpet", 0x8a3340); P.ceiling(-Ti, w0, Ti, FOY - T / 2, 0xf1e6cd, fc);
    P.box(0, (w0 + FOY) / 2 - T / 2, fc + 0.02, 2 * Ti, 0.1, FOY - w0 - T, 0xd9caa8, SET);
    P.box(0, w0 + 1.0, 0.002, 3.0, 0.012, 1.6, 0x2b1a1c);
    for (const a of [-7.6, -2.6, 2.6, 7.6]) { P.box(a, 3.1, fc - 0.16, 3.4, 0.14, 3.4, 0xe0cfa6); P.box(a, 3.1, fc - 0.2, 3.0, 0.05, 3.0, 0xf6ead0); P.light(a, 3.1, { kind: "dome", y: B.fy + fc - 0.16, r: 6.5, i: 0.62, color: 0xffdca8 }); }
    for (const v of [w0 + 0.03, FOY - T / 2 - 0.03]) { P.box(0, v, 3.5, 2 * Ti, 0.16, 0.05, GOLD, SET); P.box(0, v, 3.25, 2 * Ti, 0.05, 0.04, WINE, SET); }
    const da = -8.0;                                                            // the doors to the picture
    P.wallA(FOY, -Ti, Ti, [{ c: da - 0.92, w: 1.7, h: 2.3, leaf: { hinge: -1, side: 1, color: 0x6b2730 } }, { c: da + 0.92, w: 1.7, h: 2.3, leaf: { hinge: 1, side: 1, color: 0x6b2730 } }, { c: Q.end + 1.6, w: 0.95, h: 2.1, leaf: { hinge: 1, side: 1, color: 0x6b2730 } }], WALL);
    for (const a of [da - 2.1, da + 2.1]) { P.box(a, FOY - 0.12, 0, 0.34, 3.1, 0.12, GOLD, SET); P.box(a, FOY - 0.2, 0.3, 0.16, 2.5, 0.06, WINE, SET); }
    P.box(da, FOY - 0.13, 2.56, 4.5, 0.5, 0.14, 0x5c1722, SET);
    // the candy counter: a glass front with the boxes in it, the ticket till, the popper on the back bar
    const c0 = Q.counter, N = P.at(c0.a, c0.v, 0, -1), hl = c0.len / 2;
    N.box(0, 0, 0, c0.len, 0.32, 0.8, 0x5c1722); N.box(0, -0.12, 0.32, c0.len, 0.68, 0.5, 0x3a1b20); N.box(0, 0, 1.0, c0.len + 0.06, 0.05, 0.86, 0xe9dfc8);
    N.box(0, 0.385, 0.34, c0.len - 0.08, 0.64, 0.012, 0xbfd6de, { glass: true }); for (let i = 0; i <= 5; i++) N.box(-hl + i * c0.len / 5, 0.39, 0.32, 0.035, 0.68, 0.03, GOLD);
    N.box(0, 0.24, 0.64, c0.len - 0.1, 0.012, 0.24, 0xd6e4ea);
    // what he sells, behind the glass: cans and water below, sweets and crisps on the shelf
    { const L = [], yaw = P.yaw(0, -1), put = function (n, r, y) { L.push([n, F.X(N.a(r, 0.24), N.v(r, 0.24)), P.fy + y, F.Z(N.a(r, 0.24), N.v(r, 0.24)), yaw]); }; for (let i = 0; i < 24; i++) put(i % 8 < 5 ? "Soda" : "Water", -hl + 0.24 + i * (c0.len - 0.48) / 23, 0.325); for (let i = 0; i < 20; i++) put(i % 5 < 3 ? "Candy Bar" : "Chips", -hl + 0.28 + i * (c0.len - 0.56) / 19, 0.655); const m = V.wares(L, "cinema-sweets"); if (m) B.own(m); }
    N.solid(-hl, -0.4, hl, 0.4, 0, 1.06);
    for (const r of [1.2, -2.2]) { N.box(r, -0.06, 1.05, 0.36, 0.1, 0.36, INK); N.box(r, -0.1, 1.2, 0.34, 0.24, 0.05, INK); N.box(r, -0.128, 1.22, 0.3, 0.19, 0.006, 0x9ec3d4, { glow: true }); }
    if (CBZ.cityRegisterPoint) { const a = N.a(1.2, -0.2), v = N.v(1.2, -0.2), a1 = N.a(1.2, -1.2), v1 = N.v(1.2, -1.2); CBZ.cityRegisterPoint(B.ox + F.X(a, v), B.fy + 1.1, B.oz + F.Z(a, v), F.X(a1, v1) - F.X(a, v), F.Z(a1, v1) - F.Z(a, v), { width: 0.36, height: 0.1, depth: 0.36 }); }
    const G = P.at(c0.a, FOY - T / 2, 0, -1);                                  // the back bar
    G.box(0, 0.25, 0, c0.len - 0.6, 0.9, 0.5, 0x3a1b20); G.box(0, 0.25, 0.9, c0.len - 0.56, 0.04, 0.54, 0xe9dfc8); G.solid(-hl + 0.3, 0, hl - 0.3, 0.5, 0, 0.94);
    { const r = -1.7; for (const x of [-0.32, 0.32]) for (const f of [0.05, 0.45]) G.box(r + x, f, 0.94, 0.04, 1.0, 0.04, GOLD); G.box(r, 0.25, 0.94, 0.7, 0.12, 0.46, 0xb3342e); G.box(r, 0.25, 1.9, 0.76, 0.16, 0.52, 0xb3342e);
      G.box(r, 0.25, 1.06, 0.62, 0.34, 0.38, 0xf3e2a0); for (let i = 0; i < 14; i++) G.box(r - 0.26 + (i % 7) * 0.085, 0.14 + ((i * 3) % 5) * 0.06, 1.39 + (i % 3) * 0.012, 0.07, 0.05, 0.07, i % 2 ? 0xfaf0c4 : 0xeed98a); G.cyl(r, 0.25, 1.56, 0.26, 0.2, 0xc8ccd0, { seg: 12 }); G.box(r, 0.46, 1.06, 0.62, 0.84, 0.01, 0xdfeaf0, { glass: true }); }
    for (let i = 0; i < 4; i++) { G.box(0.1 + i * 0.24, 0.22, 0.94, 0.2, 0.5, 0.3, [0xb3342e, 0xe8862a, 0x2f8f4f, 0x5a3a2a][i]); G.box(0.1 + i * 0.24, 0.4, 1.06, 0.05, 0.1, 0.08, INK); }
    for (let i = 0; i < 6; i++) G.cyl(1.3 + (i % 3) * 0.13, 0.16 + ((i / 3) | 0) * 0.14, 0.94, 0.1, 0.26 + (i % 2) * 0.08, 0xf2f2ee, { seg: 10 });
    board(P, B, F, SH, [616, 280, 272, 226], c0.a - 0.4, FOY - T / 2 - 0.02, 2.55, 2.0, 1.4, 0, -1);
    board(P, B, F, SH, [772, 0, 120, 60], da, FOY - 0.21, 2.81, 0.96, 0.44, 0, -1); board(P, B, F, SH, [772, 64, 120, 60], Q.end + 1.6, FOY - T / 2 - 0.02, 2.45, 0.9, 0.42, 0, -1);
    // the still cases on the end walls, a settee under each, a pair of brass posts and a rope before the doors
    for (const e of [-1, 1]) for (let i = 0; i < 2; i++) board(P, B, F, SH, [((e + 1) + i) * 152, 280, 148, 226], e * (Ti - 0.03), 1.9 + i * 1.7, 1.9, 1.0, 1.5, -e, 0);
    P.furn("sofa", -Ti + 0.6, 2.8, 1, 0, { len: 2.0, color: 0x6b2730 }); P.furn("planter", -Ti + 0.6, 0.95, 1, 0, {}); P.furn("planter", Ti - 0.6, 0.95, -1, 0, {});
    for (const a of [da - 1.95, da + 1.95]) { P.cyl(a, FOY - 1.5, 0, 0.32, 0.03, GOLD); P.cyl(a, FOY - 1.5, 0.03, 0.05, 0.92, GOLD); P.cyl(a, FOY - 1.5, 0.95, 0.09, 0.07, GOLD); P.beam(a, FOY - 1.5, 0.82, a, FOY - 0.2, 0.82, 0.045, 0.045, WINE); }
    K.bin(P, da + 2.7, FOY - 0.5); K.bin(P, -Ti + 0.6, FOY - 0.5);
    // ---- THE AUDITORIUM
    const x0 = -Ti, x1 = Q.end - T / 2, v0 = Q.v0, v1 = Q.v1, vc = (v0 + v1) / 2, W = v1 - v0;
    P.plane(x0, v0, Q.r0 + PITCH / 2, v1, "carpet", 0x5a2630);
    P.wallV(Q.end, FOY, v1, null, DARK);
    P.ceiling(x0, v0, x1, v1, 0x5a4148); 
    for (let i = 0; i < 6; i++) { const a = x0 + 1.4 + i * (x1 - x0 - 2.0) / 5; P.box(a, vc, H - 0.45, 0.5, 0.43, W, 0x6a4b45); P.box(a, vc, H - 0.5, 0.16, 0.05, W - 0.6, GOLD); }
    const px = function (a, v, y, w, h, d, c, o) { P.box(a, v, y, w, h, d, c, Object.assign({ mat: "set" }, o)); };
    // side walls: a padded dado, fluted pilasters with a shaded lamp on each
    for (const e of [0, 1]) {
      const v = e ? v1 - 0.03 : v0 + 0.03, dv = e ? -1 : 1;
      const ex = -7.4, FR = 0x8a6a34;                                             // the way out by the stage, where the street wall has its doors
      const l = da - 1.86, m = da + 1.86; px((x0 + x1) / 2, v, 2.38, x1 - x0, H - 2.38, 0.03, 0x6d2f38);
      if (e) px((x0 + x1) / 2, v, 0, x1 - x0, 2.38, 0.03, 0x5a2630); else { px((x0 + l) / 2, v, 0, l - x0, 2.38, 0.03, 0x5a2630); px((m + x1) / 2, v, 0, x1 - m, 2.38, 0.03, 0x5a2630); }
      for (const q of e ? [[x0, ex - 1.0], [ex + 1.0, x1]] : [[x0, l], [m, x1]]) px((q[0] + q[1]) / 2, v + dv * 0.03, 2.34, q[1] - q[0], 0.09, 0.05, GOLD);
      { const L = K.backed(P.at(e ? ex : da, v + dv * 0.015, 0, dv)), w = e ? 1.8 : 3.72, h = e ? 2.2 : 2.38;
        for (const s of [-1, 1]) L.box(s * (w / 2 + 0.05), 0.04, 0, 0.12, h + 0.1, 0.1, FR); L.box(0, 0.04, h, w + 0.22, 0.12, 0.1, FR); if (!e) L.box(0, 0.03, 0, 0.18, h, 0.08, FR);
        if (e) { L.box(0, 0.012, 0, w, h, 0.02, 0x15100f); for (const s of [-1, 1]) { L.box(s * 0.45, 0.035, 0.01, 0.86, h - 0.03, 0.045, 0x4c1a24); L.box(s * 0.45, 0.06, 1.35, 0.6, 0.6, 0.006, 0x3a141c); L.box(s * 0.45, 0.06, 0.2, 0.6, 0.62, 0.006, 0x3a141c); L.box(s * 0.45, 0.09, 0.98, 0.72, 0.05, 0.05, 0xb9bec4); } }
        L.box(0, 0.08, h + 0.2, 0.68, 0.34, 0.12, 0x24282c); const q = L.a(0, 0.145), z = L.v(0, 0.145); board(P, B, F, SH, [772, 128, 120, 60], q, z, h + 0.37, 0.6, 0.28, 0, dv); }
      for (let i = 0; i < 6; i++) {
        const a = x0 + 1.4 + i * (x1 - x0 - 2.0) / 5; if (Math.abs(a - (e ? -7.4 : da)) < (e ? 1.35 : 2.3)) continue;
        const y = max(0, (a - Q.r0) / PITCH) * RISE;
        px(a, v + dv * 0.07, y, 0.7, H - y - 0.45, 0.1, 0x8a5a48); for (const q of [-0.2, 0, 0.2]) px(a + q, v + dv * 0.13, y + 0.5, 0.08, H - y - 1.4, 0.03, GOLD);
        px(a, v + dv * 0.2, y + 2.2, 0.36, 0.3, 0.12, 0xffd9a0, { glow: true }); px(a, v + dv * 0.2, y + 2.16, 0.42, 0.04, 0.16, GOLD);
        if (i % 2 === (e ? 0 : 1)) P.light(a, v + dv * 1.2, { kind: "none", y: B.fy + y + 2.6, r: 5.0, i: 0.32, color: 0xffb878 });
      }
    }
    // the screen: masking, the pleated tabs drawn back to either side, a pelmet, a low stage
    const sw = min(W - 2.6, 9.6), sh = sw / 2.2, sy = 1.25 + sh / 2, sa = x0 + 0.62;
    P.box(x0 + 0.02, vc, 0, 0.03, H, W, 0x1b1214); P.box(sa - 0.06, vc, 1.0, 0.08, sh + 0.5, sw + 0.5, 0x0c0c0e);
    P.box(x0 + 0.75, vc, 0, 1.5, 0.55, W - 0.08, 0x2a1a1c); P.box(x0 + 0.75, vc, 0.55, 1.54, 0.05, W - 0.08, 0x4a3024); P.solid(x0, v0, x0 + 1.5, v1, 0, 0.6);
    for (const e of [-1, 1]) for (let i = 0; i < 12; i++) { const v = vc + e * (sw / 2 + 0.12 + i * 0.13); if (Math.abs(v - vc) < W / 2 - 0.05) P.box(sa + 0.12 + (i % 2) * 0.07, v, 0.62, 0.1, sh + 1.6, 0.15, i % 2 ? 0x8f2434 : 0xa82c3e); }
    for (let i = 0; i < 40; i++) P.box(sa + 0.2 + (i % 2) * 0.05, vc - W / 2 + (i + 0.5) * W / 40, 1.25 + sh + 0.35, 0.1, 0.8, W / 40, i % 2 ? 0x8f2434 : 0xa82c3e);
    P.box(sa + 0.24, vc, 1.25 + sh + 0.3, 0.06, 0.08, W, GOLD);
    picture(B, F, sa + 0.02, vc, sy, sw, sh);
    P.light(sa + 3.2, vc, { kind: "none", y: B.fy + 3.6, r: 9, i: 0.35, color: 0xa8c0e0 });
    // the rake: a tier a row, a half step in each aisle, a lamp in the riser, and the seats
    const per = Math.floor((W - 2.5) / 0.56), recs = [];
    for (let j = 0; j < ROWS; j++) {
      const a = Q.r0 + j * PITCH, y = j * RISE, a0 = a - PITCH / 2, a1 = j === ROWS - 1 ? Q.end - T / 2 : a + PITCH / 2;
      if (j) {
        px((a0 + a1) / 2, vc, 0, a1 - a0, y, W, 0x5a2630); px(a0 + 0.02, vc, y - 0.015, 0.05, 0.025, W, GOLD);
        for (const e of [v0 + 0.55, v1 - 0.55]) { px(a0 - 0.15, e, y - RISE, 0.3, RISE / 2, 1.05, 0x6d3340); P.box(a0 - 0.012, e, y - 0.11, 0.02, 0.05, 0.5, 0xffc27a, { glow: true }); P.solid(a0 - 0.3, e - 0.52, a0, e + 0.52, y - RISE, y - RISE / 2); }
      }
      const s0 = vc - per * 0.56 / 2;
      for (let i = 0; i < per; i++) {
        const v = s0 + (i + 0.5) * 0.56; seat(P.at(a, v, -1, 0), y, (i + j) % 9 === 4 ? 0x8f2a3a : 0x9c2f40);
        if (CBZ.propRegisterSeat && (j % 2 === 0 ? i % 2 === 0 : i % 2 === 1)) recs.push({ a: a, v: v, r: CBZ.propRegisterSeat(B.ox + F.X(a, v), B.fy + y, B.oz + F.Z(a, v), P.yaw(-1, 0), "bench", null, { cushion: 0.5, floorBelow: 0 }) });
      }
      { const L = P.at(a, s0 - 0.02, -1, 0); L.box(0, -0.06, y + 0.56, 0.07, 0.05, 0.42, 0x3a2620); L.box(0, -0.1, y, 0.05, 0.56, 0.12, INK); }
      P.solid(a - 0.24, s0, a + 0.34, s0 + per * 0.56, y, y + 0.5);
    }
    // the house: a few people at the afternoon show, more at night
    let k = 0; for (const q of recs) { if (!q.r || k >= 11 || ((q.a * 7.3 + q.v * 3.1) | 0) % 5 !== 1) continue; k++; const night = k > 4;
      B.person({ x: F.X(q.a, q.v), z: F.Z(q.a, q.v), face: P.yaw(-1, 0), job: "visitor", seat: q.r, when: night ? function () { const h = CBZ.citySunHour ? +CBZ.citySunHour() : 12; return h >= 18 || h < 1; } : null }); }
    // ---- BEHIND THE LAST ROW: a lobby, the toilets, the flight to the booth
    const s0a = Q.end + T / 2, sw0 = Ti - s0a, wc1 = 9.2;
    P.plane(s0a, Q.v0, Ti, v1, "tile", 0xd9d4c6); P.ceiling(s0a, Q.v0, Ti, Q.s0, 0xefe8d8, 2.7); P.box((s0a + Ti) / 2, (Q.v0 + Q.s0) / 2, 2.72, sw0, 0.08, Q.s0 - Q.v0, 0x6a5a50);
    P.light((s0a + Ti) / 2, 7.0, { kind: "dome", y: B.fy + 2.66, r: 4, i: 0.6 }); 
    if (sw0 > 2.4) {
      P.wallV(s0a + 1.15, 7.0, wc1, [{ c: 7.55, w: 0.8, h: 2.05, leaf: { hinge: 1, side: 1, color: 0x6b2730 } }], { h: 2.7, tint: 0xe7dcc6 }); P.wallA(7.0, s0a + 1.15, Ti, null, { h: 2.7, tint: 0xe7dcc6 }); P.wallA(wc1, s0a + 1.15, Ti, null, { h: 2.7, tint: 0xe7dcc6 });
      const mid = s0a + 1.15 + T / 2, U = CR.upperKit;
      if (U && U.wcPan) { U.wcPan(P.at(Ti - 0.01, 8.7, -1, 0)); U.basin(P.at(Ti - 0.01, 7.55, -1, 0)); }
      else { P.box(Ti - 0.35, 8.7, 0, 0.6, 0.42, 0.4, 0xf4f4f0); P.box(Ti - 0.1, 8.7, 0.42, 0.18, 0.4, 0.42, 0xf4f4f0); P.box(Ti - 0.22, 7.55, 0.74, 0.42, 0.14, 0.5, 0xf4f4f0); }
      P.light((mid + Ti) / 2, 8.1, { kind: "dome", y: B.fy + 2.66, r: 2.6, i: 0.6 });
    }
    // the flight: closed treads against the outer wall, a rail; then the booth
    const n = 15, rs = Q.by / n, tr = (Q.s1 - Q.s0) / n;
    for (let i = 0; i < n; i++) P.box((s0a + Ti) / 2, Q.s0 + (i + 0.5) * tr, 0, sw0, (i + 1) * rs, tr + 0.002, i % 2 ? 0x7d766c : 0x86806f);
    P.wallA(Q.s0 - 0.75, s0a, Ti, [{ c: (s0a + Ti) / 2, w: 0.9, h: 2.05, leaf: { hinge: 1, side: -1, color: 0x55606e } }], { h: 2.7, tint: 0xe7dcc6 });
    ramp(Q, F, s0a, Ti, B);
    const y2 = Q.by; P.box((s0a + Ti) / 2, (Q.s1 + v1) / 2, 0, sw0, y2, v1 - Q.s1, 0x5a5048);
    P.box((s0a + Ti) / 2, (Q.s1 + v1) / 2, y2, sw0 - 0.02, 0.012, v1 - Q.s1 - 0.02, 0x3c4148);
    // the projector: a lamphouse on a pedestal, the reels on arms before and behind, its lens at the port
    const L = P.at(s0a + 1.05, vc + 1.2 > Q.s1 + 0.7 ? vc + 1.2 : Q.s1 + 0.9, -1, 0);
    L.cyl(0, 0, y2, 0.6, 0.05, INK); L.cyl(0, 0, y2 + 0.05, 0.22, 0.85, 0x4a5058); L.box(0, -0.1, y2 + 0.9, 0.4, 0.5, 0.95, 0x5b6a62); L.box(0, 0.42, y2 + 1.02, 0.2, 0.34, 0.3, 0x3a4640); L.hcylF(0, 0.68, y2 + 1.18, 0.3, 0.13, 0x9aa0a6);
    L.hcylR(0.02, 0.35, y2 + 1.82, 0.05, 0.62, 0x9aa0a6, { seg: 18 }); L.hcylR(0.02, 0.4, y2 + 0.68, 0.05, 0.62, 0x9aa0a6, { seg: 18 }); L.hcylR(0.02, 0.35, y2 + 1.82, 0.08, 0.5, 0x1c1a18, { seg: 18 }); L.cyl(-0.05, -0.3, y2 + 1.4, 0.2, 1.4, 0x8a9098, { seg: 10 });
    P.box(Q.end - T / 2 - 0.02, L.v(0, 0), y2 + 0.85, 0.02, 0.62, 0.9, 0x9ec3d4, { glow: true }); L.solid(-0.4, -0.6, 0.4, 0.7, y2, y2 + 1.9);
    K.shelving(P.at(Ti - 0.01, v1 - 1.0, -1, 0), min(1.5, v1 - Q.s1 - 0.6), "file", 7);
    P.light((s0a + Ti) / 2, (Q.s1 + v1) / 2, { kind: "bulb", r: 4, i: 0.55, color: 0xffd9a0 });
  }
  function ramp(Q, F, a0, a1, B) {
    const b = B.b; if (b._boothRamp) return; b._boothRamp = true;
    const X0 = B.ox + F.X(a0, Q.s0), X1 = B.ox + F.X(a1, Q.s1), Z0 = B.oz + F.Z(a0, Q.s0), Z1 = B.oz + F.Z(a1, Q.s1), y0 = B.fy, y1 = B.fy + Q.by;
    V.deck(b, X0, X1, Z0, Z1, y1, F.along ? { axis: "x", x0: X0, x1: X1, y0: y0, y1: y1 } : { z0: Z0, z1: Z1, y0: y0, y1: y1 });
  }
  // the picture: a television's glass the size of the screen (city/television.js), watched from every row
  function picture(B, F, a, v, y, w, h) { B.screen({ x: F.X(a, v), y: B.fy + y, z: F.Z(a, v), yaw: Math.atan2(F.X(a + 1, v) - F.X(a, v), F.Z(a + 1, v) - F.Z(a, v)), w: w, h: h, ch: "film", big: 24 }); }
  // a board from the venue's sheet at (a, v), facing the plan direction (da, dv)
  function board(P, B, F, SH, px, a, v, y, w, h, da, dv) { if (SH) B.own(V.boards(null, SH, [{ px: px, x: F.X(a, v), y: B.fy + y, z: F.Z(a, v), w: w, h: h, yaw: P.yaw(da, dv) }])); }

  // ---- what hangs on the front: the canopy, its bulbs, the blade ----------------
  function after(lot, b, r, env) {
    const S = sheet(), s = r.side, f = V.faceOf(b, s), g = b.group, list = [], glow = [], L = [];
    const cw = 13.2, cd = 2.7, y0 = 3.35, h = 1.05;
    const at = f.at, ax = function (t, y, n, w, hh, d, col, arr) { const q = at(t, y, n), hz = s < 2; (arr || list).push([q.x, y, q.z, hz ? w : d, hh, hz ? d : w, col]); };
    ax(0, y0 + h / 2, 0.1 + cd / 2, cw, h, cd - 0.2, 0x3a1c22); ax(0, y0 - 0.03, 0.12 + cd / 2, cw - 0.1, 0.06, cd - 0.16, 0xd9caa8); ax(0, y0 + h + 0.04, 0.12 + cd / 2, cw + 0.1, 0.08, cd + 0.02, 0x8a6a34);
    for (const e of [-1, 1]) { ax(e * (cw / 2 - 0.9), y0 + h + 0.9, 0.2, 0.1, 0.1, 0.1, 0x4a4f55); }
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) { const q = at(-cw / 2 + 0.9 + i * (cw - 1.8) / 8, y0 - 0.09, 0.6 + j * 0.85); glow.push({ geo: new THREE.CylinderGeometry(0.09, 0.07, 0.07, 8), x: q.x, y: q.y, z: q.z, color: 0xffe9b8 }); }
    for (const yy of [y0 + 0.03, y0 + h - 0.03]) { ax(0, yy, cd + 0.03, cw, 0.05, 0.05, 0xff5a6a, glow); for (const e of [-1, 1]) ax(e * (cw / 2 + 0.02), yy, 0.1 + cd / 2, 0.05, 0.05, cd - 0.1, 0xff5a6a, glow); }
    L.push(V.boardOn(b, s, [0, 0, 768, 92], 0, y0 + h / 2, cd + 0.03, cw - 0.3, h - 0.18));
    for (const e of [-1, 1]) { const q = at(e * (cw / 2 + 0.03), y0 + h / 2, 0.1 + cd / 2); L.push({ px: [0, 96, 768, 92], x: q.x, y: q.y, z: q.z, w: cd - 0.4, h: 0.62, yaw: f.yaw + e * Math.PI / 2 }); }
    // the name over the canopy, standing on it
    ax(0, y0 + h + 0.62, cd - 0.25, 7.0, 0.98, 0.14, 0x5c1722); L.push(V.boardOn(b, s, [0, 192, 768, 80], 0, y0 + h + 0.62, cd - 0.17, 6.9, 0.86));
    // the blade on the tower, both sides
    const by = 9.1, bh = 6.2; ax(0, by, 1.5, 0.34, bh, 1.5, 0x6d1a27); for (const yy of [6.6, 11.4]) ax(0, yy, 0.65, 0.12, 0.12, 0.5, 0x4a4f55);
    for (const e of [-1, 1]) { const q = at(e * 0.18, by, 1.5); L.push({ px: [896, 0, 128, 512], x: q.x, y: q.y, z: q.z, w: 1.42, h: bh - 0.12, yaw: f.yaw + e * Math.PI / 2 }); }
    ax(0, by, 2.27, 0.1, bh + 0.1, 0.06, 0xffc95a, glow); ax(0, by + bh / 2 + 0.07, 1.5, 0.1, 0.06, 1.55, 0xffc95a, glow);
    // the still cases either side of the glass
    for (const e of [-1, 1]) for (let i = 0; i < 2; i++) { const t = e * (i + 2) * (24 - 0.7) / 7; ax(t, 1.85, 0.14, 1.5, 2.2, 0.12, 0x8a6a34); L.push(V.boardOn(b, s, [((e + 1) + i) * 152, 280, 148, 226], t, 1.85, 0.215, 1.3, 2.0)); }
    V.boxes(g, list); V.boxes(g, glow, { glow: true }); V.boards(g, S, L, "cinema-boards");
    const heads = []; for (const t of [-4.6, 0, 4.6]) { const q = at(t, 3.2, 1.6); heads.push({ x: b.ox + q.x, y: q.y, z: b.oz + q.z, s: 1.2, gy: 0.16, r: 4.2 }); }
    V.lamps(env.root, heads);
  }

  // ---- the box office ---------------------------------------------------------
  const TK = { until: -1 }, day = function () { return CBZ.dayTime ? CBZ.dayTime() : 0; };
  V.add("cinema", {
    name: "The Majestic", sign: WINE, w: 24, d: 19, storeys: 1, color: CREAM, keeper: "Box office clerk",
    hours: [11, 2], till: 420, trade: { cat: "goods", cls: "night" }, stock: ["Soda", "Candy Bar", "Chips", "Water", "Coffee"],
    icon: { c: "#d8475a", r: 60, n: "Cinema", g: function (g) { g.beginPath(); g.arc(-3.2, -4.4, 3.4, 0, 7); g.arc(4, -4.4, 2.6, 0, 7); g.fill(); g.fillRect(-7, -0.6, 10.6, 8); g.beginPath(); g.moveTo(4.4, 2.2); g.lineTo(8.6, -0.4); g.lineTo(8.6, 7); g.lineTo(4.4, 4.6); g.fill(); } },
    shell: function () { return { fh: 8.2, dress: { style: "picturehouse" }, stairs: false }; },
    make: make, build: build, after: after,
    ask: function (v, lot, add) {
      if (day() < TK.until) return;
      add("ticket", "Ticket $14", function (vv) { if (V.pay(vv, 14, "Fourteen a seat.")) { TK.until = day() + 0.3; V.say(vv, "Through the double doors. Sit where you like."); } });
    },
  });
})();
