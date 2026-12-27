/* ============================================================
   city/venue_college.js: MARKET STREET COLLEGE, classes for grown people.

   Outside: three storeys of red brick with stone bands, wide windows in
   threes, a gable with a clock over the way in and a bell in a cupola on
   the ridge. Inside, off one corridor a floor: the entrance hall with its
   cups and the office hatch, a common room, a computing room and the
   assembly hall; classrooms and a laboratory; a classroom, the art studio
   and the library. Take the first aid class at the hatch and every kit you
   open afterwards does half as much again (city/itemicons.js healOf).

   The corridor plan, the library and the washroom are city/civic_upper.js's;
   the rooms a school has of its own are added to its list here.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, V = CBZ && CBZ.cityVenues, CR = CBZ && CBZ.civicRooms;
  if (!V || !CR || !CR.shell || !CR.upperKit || !CR.upperKit.band || !CBZ.registerFacade) return;
  const THREE = window.THREE, K = CR.kit, U = CR.upperKit, T = K.T, C = K.C, min = Math.min, max = Math.max, PI = Math.PI, SET = { mat: "set" }, LIT = { glow: true };
  const BRICK = 0x8a4030, STONE = 0xd8cfba, STONE2 = 0xc4b99f, SLATE = 0x4a545c, WHITE = 0xf2efe6, GREEN = 0x2f4f3f, WOOD = 0x8a5a34, OAK = 0xb98d58, STEEL = 0x9aa2a8, INK = 0x23272c, NAVY = 0x24364f, RED = 0x8c2f2c, BRASS = 0xb8934a, POLY = [0x2f6f8f, 0xc7672f, 0x4f7f4a, 0x9a3f3a];
  const CLASS = 80, SERIF = "Georgia, serif", CHALK = "'Comic Sans MS', 'Segoe Print', cursive";

  function sheet() {
    return V.sheet("college", 1024, 1024, function (c) {
      c.fillStyle = "#d8cfba"; c.fillRect(0, 0, 1024, 90); V.words(c, "MARKET STREET COLLEGE", 20, 10, 984, 72, "#3a322a", SERIF);
      const plate = ["OFFICE", "COMMON ROOM", "COMPUTING", "ASSEMBLY HALL"]; for (let i = 0; i < 4; i++) { c.fillStyle = "#24364f"; c.fillRect(i * 256, 96, 252, 46); V.words(c, plate[i], i * 256 + 10, 100, 232, 38, "#f2efe6", "Arial"); }
      const at = function (i) { return [(i % 2) * 512, 150 + ((i / 2) | 0) * 256]; }, line = function (t, x, y, w, h, col) { V.words(c, t, x, y, w, h, col || "#eef2ea", CHALK, { align: "left", weight: "normal" }); };
      for (let i = 0; i < 4; i++) { const q = at(i); c.fillStyle = "#2f4f3f"; c.fillRect(q[0], q[1], 510, 254); c.fillStyle = "rgba(230,240,232,0.05)"; for (let k = 0; k < 5; k++) c.fillRect(q[0] + 20 + k * 96, q[1] + 20 + (k * 37) % 60, 90, 130); }
      let q = at(0); line("First aid", q[0] + 24, q[1] + 8, 300, 46, "#ffe9a0"); ["Danger", "Response", "Airway", "Breathing", "Circulation"].forEach(function (t, i) { line(t, q[0] + 40, q[1] + 60 + i * 36, 260, 34); }); c.strokeStyle = "#eef2ea"; c.lineWidth = 3; c.beginPath(); c.arc(q[0] + 400, q[1] + 96, 22, 0, 7); c.moveTo(q[0] + 400, q[1] + 118); c.lineTo(q[0] + 400, q[1] + 184); c.moveTo(q[0] + 356, q[1] + 144); c.lineTo(q[0] + 444, q[1] + 144); c.moveTo(q[0] + 370, q[1] + 236); c.lineTo(q[0] + 400, q[1] + 184); c.lineTo(q[0] + 430, q[1] + 236); c.stroke();
      q = at(1); line("Solve for x", q[0] + 24, q[1] + 8, 300, 46, "#ffe9a0"); line("ax² + bx + c = 0", q[0] + 40, q[1] + 66, 420, 44); line("x = (-b ± √(b² - 4ac)) / 2a", q[0] + 40, q[1] + 118, 450, 44); line("Try 2x² - 7x + 3", q[0] + 40, q[1] + 186, 380, 40, "#bfe4ff");
      q = at(2); line("Bookkeeping", q[0] + 24, q[1] + 8, 300, 46, "#ffe9a0"); c.strokeStyle = "#eef2ea"; c.lineWidth = 3; c.beginPath(); c.moveTo(q[0] + 30, q[1] + 104); c.lineTo(q[0] + 480, q[1] + 104); c.moveTo(q[0] + 256, q[1] + 62); c.lineTo(q[0] + 256, q[1] + 240); c.stroke(); line("In", q[0] + 50, q[1] + 60, 160, 40); line("Out", q[0] + 280, q[1] + 60, 160, 40); [["Sales 940", "Rent 400"], ["Hire 120", "Wages 310"], ["1060", "710"]].forEach(function (r, i) { line(r[0], q[0] + 50, q[1] + 112 + i * 42, 190, 38, i === 2 ? "#bfe4ff" : null); line(r[1], q[0] + 280, q[1] + 112 + i * 42, 190, 38, i === 2 ? "#bfe4ff" : null); });
      q = at(3); line("V = I × R", q[0] + 24, q[1] + 8, 300, 50, "#ffe9a0"); c.strokeStyle = "#eef2ea"; c.lineWidth = 4; c.strokeRect(q[0] + 90, q[1] + 86, 320, 130); c.fillStyle = "#2f4f3f"; c.fillRect(q[0] + 190, q[1] + 74, 110, 26); c.strokeRect(q[0] + 190, q[1] + 74, 110, 26); c.fillRect(q[0] + 236, q[1] + 200, 22, 32); c.beginPath(); c.moveTo(q[0] + 236, q[1] + 196); c.lineTo(q[0] + 236, q[1] + 236); c.moveTo(q[0] + 258, q[1] + 206); c.lineTo(q[0] + 258, q[1] + 226); c.stroke(); line("12 V", q[0] + 270, q[1] + 170, 100, 36); line("4 Ω", q[0] + 206, q[1] + 104, 100, 36); line("I = ?", q[0] + 424, q[1] + 130, 80, 36, "#bfe4ff");
      // the table of the elements, by its blocks
      c.fillStyle = "#f4f2ea"; c.fillRect(0, 668, 512, 254); V.words(c, "THE ELEMENTS", 20, 672, 472, 34, "#24364f", "Arial"); const EL = ["H", "He", "Li", "Be", "B", "C", "N", "O", "F", "Ne", "Na", "Mg", "Al", "Si", "P", "S", "Cl", "Ar", "K", "Ca", "Sc", "Ti", "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Zn", "Ga", "Ge", "As", "Se", "Br", "Kr"], cell = function (col, row, s, f) { const x = 14 + col * 27, y = 712 + row * 29; c.fillStyle = f; c.fillRect(x, y, 25, 27); if (s) V.words(c, s, x + 2, y + 4, 21, 19, "#1c1d20", "Arial"); }, tone = function (col) { return col < 2 ? "#f0a890" : col < 12 ? "#f0d58a" : col < 17 ? "#a8d4b0" : "#a9c8ea"; };
      let e = 0; for (let row = 0; row < 7; row++) for (let col = 0; col < 18; col++) { if (row === 0 && col > 0 && col < 17 || (row === 1 || row === 2) && col > 1 && col < 12) continue; cell(col, row, row < 4 ? EL[e] : null, tone(col)); e++; }
      c.fillStyle = "#f4f2ea"; c.fillRect(516, 668, 250, 254); V.words(c, "EVENING CLASSES", 526, 674, 230, 34, "#8c2f2c", "Arial Black, Arial"); [["First aid", "$" + CLASS], ["Accounts", "Full"], ["Life drawing", "Full"], ["Electrics", "Full"]].forEach(function (r, i) { V.words(c, r[0], 530, 716 + i * 40, 150, 32, "#23272c", "Arial", { align: "left", weight: "normal" }); V.words(c, r[1], 690, 716 + i * 40, 66, 32, i ? "#8a8f96" : "#8c2f2c", "Arial"); }); V.words(c, "Ask at the office", 530, 882, 220, 30, "#24364f", "Arial");
      c.fillStyle = "#ffffff"; c.fillRect(770, 668, 254, 254); c.fillStyle = "#2f8f5a"; c.fillRect(770, 668, 254, 70); V.words(c, "FIRST AID", 780, 674, 234, 58, "#ffffff", "Arial Black, Arial"); c.fillStyle = "#2f8f5a"; c.fillRect(872, 756, 50, 140); c.fillRect(827, 801, 140, 50);
      const pic = [["#d9c9a4", "#7a4a34", "#b8463a"], ["#b9cfd9", "#2f5a6e", "#e6c04a"], ["#e6d3c4", "#6a4a5a", "#c98a4a"], ["#cfd9c4", "#3f6a44", "#d9763a"], ["#23272c", "#8c2f2c", "#e6dcc4"]];
      for (let i = 0; i < 5; i++) { const x = i * 128, p = pic[i]; V.cell(c, x, 926, 126, 98, function () { c.fillStyle = p[0]; c.fillRect(x, 926, 126, 98); c.fillStyle = p[1]; c.fillRect(x, 994, 126, 30); c.beginPath(); if (i % 2) { c.moveTo(x + 40, 996); c.quadraticCurveTo(x + 30, 950, x + 54, 940); c.lineTo(x + 70, 940); c.quadraticCurveTo(x + 94, 952, x + 84, 996); } else { c.arc(x + 50, 976, 24, 0, 7); } c.fill(); c.fillStyle = p[2]; c.beginPath(); c.arc(x + 88, 984, 13, 0, 7); c.arc(x + 104, 990, 10, 0, 7); c.fill(); }); }
      c.fillStyle = "#d8cfba"; c.fillRect(644, 926, 124, 98); V.words(c, "1911", 650, 932, 112, 86, "#3a322a", SERIF); c.fillStyle = "#f6f4ec"; c.fillRect(772, 926, 252, 98); V.words(c, "Library upstairs", 782, 932, 232, 40, "#24364f", "Arial"); V.words(c, "Quiet on the stairs", 782, 974, 232, 40, "#23272c", "Arial", { weight: "normal" });
    });
  }
  const PX = { name: [0, 0, 1024, 90], plate: function (i) { return [i * 256, 96, 252, 46]; }, chalk: function (i) { return [(i % 2) * 512, 150 + ((i / 2) | 0) * 256, 510, 254]; }, elements: [0, 668, 512, 254], classes: [516, 668, 250, 254], aid: [770, 668, 254, 254], pic: function (i) { return [(i % 5) * 128, 926, 126, 98]; }, date: [644, 926, 124, 98], quiet: [772, 926, 252, 98] };
  // a sign on a piece's frame: r across it, f out of it, y the centre
  const bd = function (L, px, r, f, y, w, h) { const P = L.P; return { px: px, x: P.X(L.a(r, f), L.v(r, f)), y: P.fy + y, z: P.Z(L.a(r, f), L.v(r, f)), w: w, h: h, yaw: P.yaw(L.fa, L.fv) }; };
  const hang = function (P, list, name) { const SH = sheet(); if (SH && list.length) P.B.own(V.boards(null, SH, list, name)); };

  /* ---- THE FRONT ---- */
  CBZ.registerFacade("schoolhouse", {
    label: "Brick School", structure: "masonry", crownsRoof: true, minStoreys: 99, window: "sash", ownDoor: true,
    build: function (ctx, F) {
      const FH = ctx.FH, top = ctx.rTop, ST = ctx.storeys | 0, S = 0.08; F.windowFrame(ctx, WHITE);
      for (const f of F.faces(ctx)) {
        const door = f.s === ctx.doorSide, n = f.span > 17 ? 5 : 3, B = F.bays(f, n, 1.0), L = F.bayLines(f, n, 1.0), ww = min(3.3, B[0].w - 1.3), holes = [];
        for (const b of B) for (let k = 0; k < ST; k++) { const mid = door && Math.abs(b.t) < 1, q = F.storey(ctx, k); if (mid && !k) holes.push({ t0: -1.7, t1: 1.7, y0: 0, y1: 3.0, t: 0, k: 0, door: true }); else holes.push({ t0: b.t - ww / 2, t1: b.t + ww / 2, y0: q.sill, y1: q.head, t: b.t, k: k }); }
        F.cladAround(ctx, f, 0, top, holes, S, BRICK); F.cladAround(ctx, f, 0, 0.62, holes.filter(function (h) { return h.door; }), S + 0.07, STONE2);
        for (const h of holes) {
          if (h.door) continue; const m = (h.y0 + h.y1) / 2, hh = h.y1 - h.y0;
          F.box(ctx, f, h.t, h.y0 - 0.08, ww + 0.3, 0.16, S + 0.12, STONE); F.box(ctx, f, h.t, h.y1 + 0.14, ww + 0.5, 0.28, S + 0.05, STONE); F.box(ctx, f, h.t, h.y1 + 0.17, 0.34, 0.42, S + 0.1, WHITE);
          for (const e of [-1, 1]) F.box(ctx, f, h.t + e * ww / 6, m, 0.12, hh, 0.13, WHITE, -0.04);
        }
        // piers between the bays, a stone band at each floor, the cornice
        for (let i = 0; i <= n; i++) { const t = i === 0 ? L[0] - 0.4 : i === n ? L[n] + 0.4 : L[i]; F.box(ctx, f, t, (top - 0.5 + 0.62) / 2, 0.62, top - 0.5 - 0.62, S + 0.1, BRICK); F.box(ctx, f, t, top - 0.62, 0.78, 0.24, S + 0.16, STONE); }
        for (let k = 1; k < ST; k++) F.box(ctx, f, 0, k * FH + 0.12, f.span + 0.2, 0.2, S + 0.13, STONE);
        F.box(ctx, f, 0, top - 0.32, f.span + 0.5, 0.36, S + 0.3, STONE); F.box(ctx, f, 0, top - 0.08, f.span + 0.8, 0.14, S + 0.44, WHITE);
        if (door) {
          // the way in: stone piers, a deep lintel for the name
          for (const e of [-1, 1]) { F.box(ctx, f, e * 2.02, 1.6, 0.62, 3.2, 0.42, STONE); F.box(ctx, f, e * 2.02, 0.32, 0.76, 0.64, 0.5, STONE2); F.box(ctx, f, e * 2.02, 3.06, 0.78, 0.22, 0.52, WHITE); }
          F.box(ctx, f, 0, FH + 0.06, 5.6, 0.8, 0.36, STONE); F.box(ctx, f, 0, FH + 0.51, 5.84, 0.12, 0.5, WHITE); F.box(ctx, f, 0, FH - 0.39, 5.74, 0.1, 0.44, WHITE); F.box(ctx, f, 0, 3.2, 3.5, 0.1, 0.2, STONE);
        }
      }
      F.parapet(ctx, 0.75, 0.26, BRICK, STONE);
    },
  });

  /* ---- THE GROUND FLOOR'S PLAN: the front rooms and the hall between them, the corridor, the assembly hall and the office ---- */
  function make(b) {
    const Q0 = CR.shell(b, "college shell"); if (!Q0) return null;
    const Q = Object.assign({}, Q0, { floors: [], hh: 3.9 }), ln = U.lines(Q); Q.ln = ln; Q.aO = Q.colR - 5.6; Q.hc = Q.aO + 2.1; Q.stage = Q.Bi - 2.8;
    Q.counter = { a: Q.hc, v: ln.c1, len: 3.2, deep: 0.8 }; Q.clerk = { a: Q.hc, v: ln.c1 + 0.95 };
    Q.floors.push({ a0: -Q.Ti, a1: Q.aO - T / 2, v0: Q.stage, v1: Q.Bi, y: 0.48, wall: true }, { a0: -Q.Ti, a1: -Q.Ti + 1.2, v0: Q.stage - 0.36, v1: Q.stage, y: 0.24 }); return Q;
  }
  const LK = U.LOOK.college = { mat: "vinyl", tint: 0xcdbf9f, wall: 0xe9e2cc, leaf: 0x7a4a2c, room: "vinyl", rtint: 0xcfc4a8 };
  // somebody on a chair or on his feet, in a frame; at class in the day
  function who(L, r, f, dr, df, job, seat, outfit) { const P = L.P, B = P.B; if (B.person) B.person({ x: P.X(L.a(r, f), L.v(r, f)), z: P.Z(L.a(r, f), L.v(r, f)), face: P.yaw(dr * L.fv + df * L.fa, -dr * L.fa + df * L.fv), job: job, seat: seat || null, when: "day", opts: outfit ? { outfit: outfit } : undefined }); }
  function sitAt(L, r, f, dr, df, kind, h) { const P = L.P, B = P.B; return CBZ.propRegisterSeat ? CBZ.propRegisterSeat(B.ox + P.X(L.a(r, f), L.v(r, f)), B.fy, B.oz + P.Z(L.a(r, f), L.v(r, f)), P.yaw(dr * L.fv + df * L.fa, -dr * L.fa + df * L.fv), kind || "chair", null, { cushion: h || 0.45, floorBelow: 0 }) : null; }
  // a stacking chair looking at -f: a moulded shell on two steel hoops
  function chair(L, r, f, col) {
    for (const e of [-1, 1]) { L.beam(r + e * 0.2, f - 0.17, 0.42, r + e * 0.23, f - 0.22, 0, 0.022, 0.022, STEEL); L.beam(r + e * 0.2, f + 0.17, 0.42, r + e * 0.23, f + 0.24, 0, 0.022, 0.022, STEEL); }
    L.box(r, f, 0.42, 0.42, 0.03, 0.4, col); L.beam(r, f + 0.2, 0.44, r, f + 0.27, 0.82, 0.03, 0.42, col); L.solid(r - 0.21, f - 0.18, r + 0.21, f + 0.26, 0, 0.45); return sitAt(L, r, f, 0, -1, "chair");
  }
  // a desk for two, looking at -f
  function desk(L, r, f, w, seed) {
    L.box(r, f, 0.71, w, 0.03, 0.55, OAK); L.box(r, f, 0.6, w - 0.12, 0.015, 0.42, STEEL); for (const e of [-1, 1]) { for (const g of [-0.22, 0.22]) L.box(r + e * (w / 2 - 0.06), f + g, 0, 0.03, 0.71, 0.03, STEEL); L.box(r + e * (w / 2 - 0.06), f, 0.05, 0.03, 0.03, 0.44, STEEL); }
    L.solid(r - w / 2, f - 0.27, r + w / 2, f + 0.27, 0, 0.75); if (seed % 3) { const x = r + (seed % 2 ? 0.32 : -0.34); L.box(x, f + 0.04, 0.74, 0.42, 0.012, 0.3, C.paper); L.box(x + 0.05, f - 0.16, 0.74, 0.2, 0.035, 0.14, POLY[seed % 4]); L.box(x + 0.16, f + 0.02, 0.752, 0.012, 0.01, 0.15, INK); }
  }
  // the wall a class looks at, as a frame (r across it, f toward the class); ws the sign of r at the windows
  function front(R) { const si = U.inner(R) || 1; return { L: R.L.at(si * (R.D / 2 - 0.01), R.W / 2, -si, 0), ws: si, w: R.W, d: R.D }; }

  U.ROOMS.classroom = function (R) {
    const A = front(R), L = A.L, W = A.w, D = A.d, ws = A.ws, G = [], k = R.o.board | 0;
    U.floorIn(R, "wood", 0xcaa678, { mod: 3.4, i: 0.55 });
    L.box(0, 0.02, 0.86, 4.5, 1.36, 0.04, WOOD, SET); L.box(0, 0.045, 0.93, 4.36, 1.22, 0.01, GREEN, SET); L.box(0, 0.09, 0.86, 4.4, 0.03, 0.1, WOOD, SET); for (let i = 0; i < 4; i++) L.box(-0.7 + i * 0.3, 0.1, 0.89, 0.09, 0.015, 0.015, [WHITE, WHITE, 0xf0d27a, 0xa9c8ea][i]); L.box(1.3, 0.1, 0.89, 0.16, 0.04, 0.06, 0x4a4f56);
    G.push(bd(L, PX.chalk(k), 0, 0.062, 1.54, 2.4, 1.19)); K.wallClock(L, 0, 2.62);
    const t = L.furn("desk", ws * (W / 2 - 1.5), 1.5, 0, 1, { len: 1.5, deep: 0.75 }); void t; L.box(ws * (W / 2 - 1.1), 1.5, 0.745, 0.24, 0.12, 0.3, C.paper); L.cyl(ws * (W / 2 - 1.9), 1.62, 0.745, 0.08, 0.1, RED, { seg: 10 }); who(L, -ws * 0.8, 1.0, 0, 1, "teacher", null, [NAVY, 0x5a4a3a, 0x3f5a4a, 0x6a3a44][k % 4]);
    // the desks in pairs, the way in kept clear down the corridor's wall
    const r0 = -W / 2 + 1.5, nc = max(1, Math.floor((W - 1.9) / 1.75)), pc = (W - 1.9) / nc, nr = min(5, Math.floor((D - 4.2) / 1.5) + 1); let sat = 0;
    for (let i = 0; i < nc; i++) for (let j = 0; j < nr; j++) { const r = ws * (r0 + (i + 0.5) * pc), f = 3.1 + j * 1.5, s = i * 5 + j * 3 + k; desk(L, r, f, 1.3, s); for (const e of [-0.32, 0.32]) { const q = chair(L, r + e, f + 0.55, POLY[(k + (i + j) % 2) % 4]); if (q && sat < 5 && (s + (e > 0 ? 2 : 0)) % 5 === 1) { sat++; who(L, r + e, f + 0.55, 0, -1, "visitor", q); } } }
    // the corridor's wall: a notice board, the classes, a bookcase under them
    const cs = R.dr > 0 ? -1 : 1, Wl = R.L.at(cs * (D * 0.16), 0.01, 0, 1); U.pinboard(Wl, 1.8, R.seed); G.push(bd(Wl, k ? PX.elements : PX.aid, 2.0, 0.014, 1.6, k ? 1.5 : 0.9, k ? 0.75 : 0.9)); U.bookStack && Wl.box(-1.9, 0.16, 0, 1.4, 0.9, 0.3, WOOD, SET); for (let i = 0; i < 2; i++) { Wl.box(-1.9, 0.318, 0.08 + i * 0.42, 1.3, 0.36, 0.004, 0x3a2a1e, SET); for (let q = 0; q < 9; q++) Wl.box(-2.46 + q * 0.135, 0.24, 0.09 + i * 0.42, 0.05 + (q * 3 + i) % 4 * 0.018, 0.24 + (q * 5 + i) % 3 * 0.03, 0.17, [RED, NAVY, GREEN, 0xc9b48a, 0x6a4a5a][(q * 2 + i) % 5], SET); } Wl.solid(-2.6, 0, -1.2, 0.33, 0, 0.9);
    K.bin(L.P, L.a(-ws * (W / 2 - 0.4), 0.5), L.v(-ws * (W / 2 - 0.4), 0.5)); hang(L.P, G, "college-room");
  };

  // a laboratory bench, len along r, worked from both sides
  function bench(L, len, seed) {
    L.box(0, 0, 0.08, len, 0.78, 1.0, 0xe6e8e4); L.box(0, 0, 0, len - 0.08, 0.08, 0.9, INK); L.box(0, 0, 0.86, len + 0.08, 0.04, 1.3, 0x2c3034); const n = Math.round(len / 0.6); for (const e of [-1, 1]) for (let i = 0; i < n; i++) { L.box(-len / 2 + (i + 0.5) * len / n, e * 0.505, 0.14, len / n - 0.03, 0.66, 0.012, 0xf4f5f2); L.box(-len / 2 + (i + 0.82) * len / n, e * 0.52, 0.6, 0.02, 0.12, 0.02, STEEL); }
    // a sink at one end, the gas taps down the middle, a rail of bottles over them
    L.box(len / 2 - 0.34, 0, 0.895, 0.44, 0.012, 0.36, 0x8a9096); L.cyl(len / 2 - 0.34, 0.24, 0.9, 0.03, 0.34, STEEL, { seg: 8 }); L.box(len / 2 - 0.34, 0.15, 1.22, 0.025, 0.025, 0.2, STEEL);
    for (const e of [-1, 1]) L.box(e * (len / 2 - 0.8), 0, 0.9, 0.04, 0.5, 0.04, STEEL); L.box(0, 0, 1.4, len - 1.4, 0.025, 0.2, 0xe6e8e4); L.box(0, 0, 1.16, len - 1.4, 0.02, 0.2, 0xe6e8e4);
    const m = Math.floor((len - 1.8) / 0.16); for (let i = 0; i < m; i++) { const r = -(len - 1.8) / 2 + (i + 0.5) * 0.16; if ((i * 7 + seed) % 4 === 0) continue; const h = 0.12 + ((i * 3 + seed) % 3) * 0.02; L.cyl(r, 0, i % 2 ? 1.425 : 1.18, 0.075, h, [0x7a4a22, 0xe8ecec, 0x3f6f8f, 0xe8ecec, 0x5a7a4a][(i + seed) % 5], { seg: 10 }); L.cyl(r, 0, (i % 2 ? 1.425 : 1.18) + h, 0.034, 0.04, 0x23272c, { seg: 8 }); }
    for (let i = 0; i < 2; i++) for (const e of [-1, 1]) { const r = -len / 4 + i * len / 2 - 0.1; L.cyl(r, e * 0.18, 0.9, 0.05, 0.09, BRASS, { seg: 8 }); L.box(r, e * 0.22, 0.98, 0.02, 0.02, 0.09, BRASS); }
    { const r = -len / 4, f = 0.4; L.cyl(r, f, 0.9, 0.1, 0.02, INK, { seg: 12 }); L.cyl(r, f, 0.92, 0.022, 0.13, BRASS, { seg: 8 }); L.cyl(r, f, 1.05, 0.02, 0.07, 0x6fb0f0, { seg: 8, glow: true }); for (let i = 0; i < 3; i++) { const t = i * 2.1; L.box(r + Math.cos(t) * 0.09, f + Math.sin(t) * 0.09, 0.9, 0.01, 0.23, 0.01, STEEL); } L.cyl(r, f, 1.13, 0.2, 0.01, STEEL, { seg: 14 }); L.cyl(r, f, 1.14, 0.12, 0.13, 0xcfe4ea, { seg: 12, glass: true }); L.cyl(r, f, 1.145, 0.105, 0.06, 0x3f9f6a, { seg: 12 }); }
    { const r = len / 4 - 0.1, f = -0.38; L.box(r, f, 0.9, 0.18, 0.03, 0.24, INK); L.box(r, f + 0.08, 0.93, 0.05, 0.26, 0.05, WHITE); L.box(r, f - 0.02, 1.02, 0.13, 0.015, 0.13, INK); L.beam(r, f + 0.08, 1.17, r, f - 0.05, 1.3, 0.05, 0.05, WHITE); L.cyl(r, f - 0.02, 1.05, 0.03, 0.1, STEEL, { seg: 8 }); }
    L.solid(-len / 2, -0.62, len / 2, 0.62, 0, 0.92);
  }
  U.ROOMS.lab = function (R) {
    const A = front(R), L = A.L, W = A.w, D = A.d, ws = A.ws, G = [], P = L.P;
    U.floorIn(R, "vinyl", 0xb9c2c0, { mod: 3.4, i: 0.6 });
    U.whiteboard(L, 3.4); K.wallClock(L, 0, 2.62); G.push(bd(L, PX.elements, ws * 3.4, 0.014, 1.65, 2.4, 1.2), bd(L, PX.aid, -ws * 3.0, 0.014, 1.6, 0.9, 0.9));
    { const T0 = L.at(0, 1.9, 0, 1); T0.box(0, 0, 0, 3.0, 0.86, 0.7, 0xe6e8e4); T0.box(0, 0, 0.86, 3.1, 0.04, 0.8, 0x2c3034); T0.solid(-1.5, -0.38, 1.5, 0.38, 0, 0.9); for (let i = 0; i < 6; i++) T0.cyl(0.6 + (i % 3) * 0.05, -0.05 + ((i / 3) | 0) * 0.06, 0.9, 0.024, 0.17, [0x3f9f6a, 0xd9763a, 0x6fa8d8][i % 3], { seg: 8 }); T0.box(0.65, -0.02, 0.92, 0.2, 0.02, 0.12, OAK); T0.cyl(-0.7, 0, 0.9, 0.16, 0.16, 0xcfe4ea, { seg: 12, glass: true }); T0.cyl(-0.7, 0, 1.06, 0.05, 0.12, 0xcfe4ea, { seg: 8, glass: true }); T0.cyl(-0.7, 0, 0.905, 0.15, 0.05, 0xb8463a, { seg: 12 }); who(L, 0.3, 1.0, 0, 1, "teacher", null, 0xe9ecec); }
    const nr = min(4, Math.floor((D - 5.6) / 2.7) + 1), len = min(4.4, (W - 3.6) / 2); let sat = 0;
    for (let j = 0; j < nr; j++) for (const e of [-1, 1]) { const r = e * (len / 2 + 0.75) + ws * 0.15, f = 4.7 + j * 2.7; bench(L.at(r, f, 0, 1), len, j * 3 + (e > 0 ? 1 : 0)); for (const g of [-1, 1]) for (let i = 0; i < 2; i++) { const x = r + (i - 0.5) * len * 0.48, y = f + g * 0.95; L.furn("stool", x, y, 0, -g, {}); if (sat < 4 && (i + j + (g > 0 ? 1 : 0) + (e > 0 ? 1 : 0)) % 4 === 0) { sat++; who(L, x, f + g * 1.0, 0, -g, "visitor", null, 0xe9ecec); } } }
    // the far wall: the fume cupboard with its sash half up, the chemicals on their shelves (locked away from the windows)
    const far = R.xl && R.xr ? 0 : -1; if (far) { const Fw = L.at(0, D - 0.02, 0, -1), out = ws > 0 ? R.xl : R.xr; if (!out) { fume(Fw.at(-2.6, 0, 0, 1)); K.shelving(Fw.at(1.6, 0, 0, 1), 3.4, "med", R.seed); } }
    { const s = R.dr > 0 ? -1 : 1, cw = D / 2 - 2.0; if (cw > 2) { fume(R.L.at(s * (D / 2 - 1.3), 0.01, 0, 1)); const S = R.L.at(s * (D / 2 - 3.6), 0.01, 0, 1); S.box(0, 0.2, 0, 1.8, 2.0, 0.4, WOOD, SET); for (const e of [-0.45, 0.45]) { S.box(e, 0.405, 0.1, 0.84, 1.8, 0.012, 0x2a333a, SET); for (let y = 0; y < 4; y++) { S.box(e, 0.413, 0.5 + y * 0.42, 0.8, 0.02, 0.006, OAK, SET); for (let q = 0; q < 5; q++) S.box(e - 0.3 + q * 0.15, 0.415, 0.52 + y * 0.42, 0.07, 0.13 + (q + y) % 3 * 0.03, 0.006, [0x7a4a22, WHITE, 0x3f6f8f][(q + y) % 3], SET); } S.box(e * 0.12, 0.42, 1.0, 0.02, 0.14, 0.02, BRASS, SET); } S.solid(-0.9, 0, 0.9, 0.42, 0, 2.0); } }
    void P; hang(P, G, "college-lab");
  };
  function fume(L) {
    L.box(0, 0.42, 0, 1.5, 0.86, 0.8, 0xe6e8e4, SET); L.box(0, 0.42, 0.86, 1.56, 0.04, 0.84, 0x2c3034, SET); L.box(0, 0.04, 0.9, 1.5, 1.3, 0.06, 0xd4d8d6, SET); for (const e of [-1, 1]) L.box(e * 0.72, 0.42, 0.9, 0.06, 1.3, 0.8, 0xe6e8e4, SET); L.box(0, 0.42, 2.2, 1.5, 0.36, 0.84, 0xe6e8e4, SET); L.box(0, 0.8, 1.45, 1.38, 0.75, 0.012, 0xcfe4ea, { glass: true }); L.box(0, 0.81, 1.43, 1.38, 0.05, 0.03, STEEL); L.box(0, 0.4, 2.17, 1.0, 0.02, 0.12, 0xf4f8ff, LIT); L.cyl(0.3, 0.4, 0.9, 0.14, 0.2, 0xcfe4ea, { seg: 12, glass: true }); L.cyl(0.3, 0.4, 0.905, 0.13, 0.07, 0xd9a03a, { seg: 12 }); L.cyl(0, 0.42, 2.56, 0.26, max(0.1, L.P.H - 2.56), STEEL, { seg: 14 }); L.solid(-0.75, 0, 0.75, 0.84, 0, 2.5);
  }

  U.ROOMS.artroom = function (R) {
    const L = R.L, W = R.W, D = R.D, P = L.P, G = [], si = U.inner(R) || 1, o = 0.4;
    U.floorIn(R, "concrete", 0xd8d2c4, { mod: 3.2, i: 0.65 });
    // the still life on its plinth, the easels round it
    const cx = -si * o, cy = W * 0.54; L.box(cx, cy, 0, 0.9, 0.8, 0.9, WHITE); L.box(cx, cy, 0.8, 1.0, 0.03, 1.0, NAVY); L.box(cx, cy + 0.5, 0.5, 1.0, 0.32, 0.02, NAVY); L.cyl(cx - 0.15, cy + 0.1, 0.83, 0.2, 0.32, 0x7a4a34, { seg: 14 }); L.cyl(cx - 0.15, cy + 0.1, 1.15, 0.1, 0.1, 0x7a4a34, { seg: 12 }); for (let i = 0; i < 3; i++) L.cyl(cx + 0.16 + (i % 2) * 0.12, cy - 0.12 + i * 0.09, 0.83, 0.09, 0.085, [0xb8463a, 0xd9a03a, 0x8a9a3a][i], { seg: 10 }); L.solid(cx - 0.48, cy - 0.48, cx + 0.48, cy + 0.48, 0, 0.85); L.light(cx, cy, { kind: "none", y: P.B.fy + 2.4, r: 4, i: 0.5, color: 0xfff0d2 });
    const n = 7; for (let i = 0; i < n; i++) { const t = -0.5 + i * (PI + 1.0) / (n - 1), rad = min(2.5, W / 2 - 1.1), x = cx + Math.cos(t) * rad * 1.15, y = cy - Math.sin(t) * rad; easel(L, x, y, cx, cy, i, G); if (i % 3 === 1) who(L, x + Math.cos(t) * 0.75, y - Math.sin(t) * 0.75, -Math.cos(t), Math.sin(t), i === 1 ? "teacher" : "visitor", null, i === 1 ? 0x5a4a6a : null); }
    // the wall with nothing behind it: the sinks, the racks of pots, last term's work over them
    const S = L.at(si * (D / 2 - 0.01), W / 2, -si, 0); S.box(0, 0.32, 0, 3.6, 0.84, 0.6, OAK, SET); S.box(0, 0.33, 0.84, 3.66, 0.04, 0.64, 0xb9bec0, SET); for (const e of [-1.0, 0.2]) { S.box(e, 0.33, 0.885, 0.7, 0.01, 0.42, 0x7f868a, SET); S.cyl(e, 0.08, 0.88, 0.03, 0.3, STEEL, { seg: 8 }); S.box(e, 0.17, 1.16, 0.025, 0.025, 0.2, STEEL); } S.solid(-1.8, 0, 1.8, 0.64, 0, 0.88); for (let i = 0; i < 4; i++) { S.cyl(1.0 + i * 0.2, 0.3, 0.88, 0.1, 0.13, [WHITE, 0xc9b48a, WHITE, 0x6fa8d8][i], { seg: 10 }); for (let q = 0; q < 3; q++) S.beam(1.0 + i * 0.2, 0.3, 0.98, 1.0 + i * 0.2 + (q - 1) * 0.05, 0.3 + (q - 1) * 0.02, 1.24, 0.012, 0.012, [OAK, RED, NAVY][q]); }
    for (let i = 0; i < 5; i++) { const r = -2.2 + i * 1.1; S.box(r, 0.012, 1.5 + (i % 2) * 0.12, 0.96, 0.76, 0.02, WHITE, SET); G.push(bd(S, PX.pic(i), r, 0.032, 1.88 + (i % 2) * 0.12, 0.84, 0.65)); }
    // the kiln in the corner by the corridor, the clay on its table
    const cs = R.dr > 0 ? -1 : 1, Kn = L.at(cs * (D / 2 - 1.1), 0.02, 0, 1); if (cs !== si || W > 6) { Kn.box(0, 0.45, 0.2, 0.9, 1.1, 0.84, STEEL, SET); Kn.box(0, 0.875, 0.32, 0.76, 0.86, 0.03, 0x7c848a, SET); Kn.box(0.3, 0.9, 0.7, 0.05, 0.2, 0.04, INK); Kn.box(0, 0.45, 0, 0.8, 0.2, 0.7, INK); Kn.solid(-0.45, 0, 0.45, 0.9, 0, 1.3); const Tb = L.at(cs * (D / 2 - 3.0), 0.55, 0, 1); Tb.box(0, 0, 0.72, 1.7, 0.05, 0.8, OAK); for (const e of [-1, 1]) for (const g of [-1, 1]) Tb.box(e * 0.78, g * 0.33, 0, 0.07, 0.72, 0.07, OAK); Tb.solid(-0.85, -0.4, 0.85, 0.4, 0, 0.77); for (let i = 0; i < 4; i++) { const h = 0.1 + (i % 3) * 0.07; Tb.cyl(-0.6 + i * 0.4, 0, 0.77, 0.16 + (i % 2) * 0.06, h, [0xa86a4a, 0xc9c0b0, 0x8a7a6a, 0xa86a4a][i], { seg: 14 }); Tb.cyl(-0.6 + i * 0.4, 0, 0.77 + h, 0.1, 0.05, [0xa86a4a, 0xc9c0b0, 0x8a7a6a, 0xa86a4a][i], { seg: 12 }); } }
    hang(P, G, "college-art");
  };
  // an easel at (x, y) with its canvas to the painter, the painter's back to the room and the plinth beyond it
  function easel(L, x, y, cx, cy, i, G) {
    const d = Math.hypot(x - cx, y - cy), ux = (x - cx) / d, uy = (y - cy) / d, rx = -uy, ry = ux;                 // u: from the plinth to the painter
    for (const e of [-1, 1]) L.beam(x + rx * e * 0.32 + ux * 0.12, y + ry * e * 0.32 + uy * 0.12, 0, x + rx * e * 0.05 - ux * 0.06, y + ry * e * 0.05 - uy * 0.06, 1.75, 0.035, 0.035, OAK);
    L.beam(x - ux * 0.5, y - uy * 0.5, 0, x - ux * 0.07, y - uy * 0.07, 1.6, 0.035, 0.035, OAK); const ang = Math.atan2(ry, rx); L.rot(x + ux * 0.07, y + uy * 0.07, 0.86, 0.7, 0.04, 0.09, ang, OAK); L.rot(x + ux * 0.05, y + uy * 0.05, 0.9, 0.62, 0.5, 0.025, ang, WHITE);
    const P = L.P, q = bd(L, PX.pic(i), x + ux * 0.07, y + uy * 0.07, 1.15, 0.58, 0.46); q.yaw = P.yaw(ux * L.fv + uy * L.fa, -ux * L.fa + uy * L.fv); G.push(q);
  }

  U.ROOMS.computing = function (R) {
    const A = front(R), L = A.L, W = A.w, D = A.d, ws = A.ws, G = [];
    U.floorIn(R, "carpet", 0x5f7280, { mod: 3.2, i: 0.55 }); U.whiteboard(L, min(3.2, W - 3)); K.wallClock(L, 0, 2.62);
    const T0 = L.furn("desk", ws * (W / 2 - 1.5), 1.45, 0, 1, { len: 1.4, deep: 0.7 }); void T0; who(L, -ws * 0.6, 0.95, 0, 1, "teacher", null, 0x3a4a5a);
    const len = W - 2.5, n = max(2, Math.floor(len / 0.95)), nr = max(1, min(3, Math.floor((D - 3.9) / 1.75) + 1)), rc = ws * 0.75; let sat = 0;
    for (let j = 0; j < nr; j++) { const f = 3.0 + j * 1.75; L.box(rc, f, 0.7, len, 0.035, 0.75, 0xe6e2d8); L.box(rc, f - 0.34, 0.2, len - 0.1, 0.5, 0.02, 0xb9bec4); for (let i = 0; i <= 2; i++) L.box(rc + (i - 1) * (len / 2 - 0.05), f, 0, 0.05, 0.7, 0.66, 0xb9bec4); L.solid(rc - len / 2, f - 0.37, rc + len / 2, f + 0.37, 0, 0.74);
      for (let i = 0; i < n; i++) { const r = rc + (i - (n - 1) / 2) * len / n; L.box(r, f - 0.16, 0.735, 0.2, 0.015, 0.16, INK); L.box(r, f - 0.18, 0.75, 0.03, 0.14, 0.03, INK); L.box(r, f - 0.16, 0.86, 0.52, 0.32, 0.03, INK); L.box(r, f - 0.142, 0.88, 0.48, 0.28, 0.004, [0x3a6ea5, 0x2f7f86, 0x3a6ea5, 0x23303a][(i * 3 + j) % 4], LIT); for (let q = 0; q < 3; q++) L.box(r - 0.08 + (q % 2) * 0.05, f - 0.139, 1.1 - q * 0.06, 0.24 - q * 0.05, 0.02, 0.003, 0xdfeaf2, LIT); L.box(r, f + 0.14, 0.735, 0.42, 0.018, 0.14, INK); L.box(r + 0.3, f + 0.14, 0.735, 0.06, 0.022, 0.1, INK);
        const c = L.furn("taskChair", r, f + 0.72, 0, -1, {}); if (sat < 4 && (i * 3 + j * 2) % 5 === 1) { sat++; who(L, r, f + 0.72, 0, -1, "visitor", c && c.seats && c.seats[0] ? c.seats[0].rec : null); } } }
    G.push(bd(R.L.at((R.dr > 0 ? -1 : 1) * D * 0.2, 0.01, 0, 1), PX.classes, 0, 0.014, 1.65, 0.9, 0.91)); hang(L.P, G, "college-computing");
  };

  U.ROOMS.common = function (R) {
    const L = R.L, W = R.W, D = R.D, si = U.inner(R) || 1, P = L.P, G = [];
    U.floorIn(R, "wood", 0xb98d5e, { mod: 3.2, i: 0.55, color: 0xffeccc });
    U.kitchenette(L.at(si * (D / 2 - 0.01), W - 2.4, -si, 0), 3.4);
    for (let i = 0; i < 2; i++) { const t = L.furn("table", si * 0.6, 2.2 + i * (W - 4.0), 1, 0, { len: 1.6, deep: 0.9, seats: 4 }), s = t && t.seats && t.seats[i]; if (s && s.rec) who(L, si * 0.6, 2.2 + i * (W - 4.0), i ? -1 : 1, 0, "visitor", s.rec); }
    // table tennis by the windows' end
    const x = -si * (D / 2 - 1.75), y = W * 0.5; L.box(x, y, 0.735, 1.525, 0.025, 2.74, 0x1f5a6a); L.box(x, y, 0.761, 0.02, 0.002, 2.74, WHITE); for (const e of [-1, 1]) { L.box(x + e * 0.752, y, 0.761, 0.02, 0.002, 2.74, WHITE); L.box(x, y + e * 1.36, 0.761, 1.525, 0.002, 0.02, WHITE); for (const g of [-1, 1]) L.box(x + g * 0.6, y + e * 0.95, 0, 0.05, 0.735, 0.05, INK); L.cyl(x + e * 0.4, y + e * 0.9, 0.762, 0.15, 0.012, RED, { seg: 14 }); L.box(x + e * 0.4, y + e * 1.02, 0.762, 0.03, 0.02, 0.1, OAK); } L.box(x, y, 0.76, 1.83, 0.15, 0.008, 0x3a4a52); L.box(x, y, 0.905, 1.83, 0.012, 0.012, WHITE); L.solid(x - 0.76, y - 1.37, x + 0.76, y + 1.37, 0, 0.76);
    const Wl = R.L.at((R.dr > 0 ? -1 : 1) * D * 0.12, 0.01, 0, 1); U.pinboard(Wl, 2.0, 7); G.push(bd(Wl, PX.classes, (R.dr > 0 ? -1 : 1) * 1.7, 0.014, 1.6, 0.9, 0.91)); K.bin(P, L.a(si * (D / 2 - 0.4), 0.6), L.v(si * (D / 2 - 0.4), 0.6)); hang(P, G, "college-common");
  };

  // the assembly hall: seats in two blocks to a stage under the end windows, its curtain, the piano
  U.ROOMS.assembly = function (R) {
    const L = R.L, W = R.W, D = R.D, P = L.P, y = 0.48, s0 = W - 2.8, G = [], RC = 0x4f141b;
    U.floorIn(R, "wood", 0xb98348, { mod: 3.6, i: 0.6, color: 0xfff0d8 });
    L.box(0, W - 1.4, 0, D, y - 0.03, 2.8, WOOD); L.box(0, W - 1.4, y - 0.03, D, 0.03, 2.84, OAK); L.box((R.xl ? -1 : 1) * (D / 2 - 0.6), s0 - 0.18, 0, 1.2, 0.24, 0.36, OAK);
    for (const e of [-1, 1]) for (let i = 0; i < 6; i++) L.box(e * (D / 2 - 0.12 - i * 0.2), s0 + 0.3 + (i % 2) * 0.06, y, 0.2, P.H - y - 0.35, 0.1, i % 2 ? RC : 0x5e1a22); L.box(0, s0 + 0.32, P.H - 0.62, D, 0.5, 0.16, 0x5e1a22); L.box(0, s0 + 0.235, P.H - 0.64, D, 0.04, 0.012, BRASS);
    { const S = L.at(-D * 0.18, s0 + 0.9, 0, -1); S.box(0, 0, y, 0.5, 0.06, 0.4, WOOD); S.box(0, 0, y + 0.06, 0.4, 0.95, 0.3, WOOD); S.beam(0, -0.22, y + 1.06, 0, 0.2, y + 1.2, 0.03, 0.56, OAK); S.box(0, 0.155, y + 0.4, 0.26, 0.3, 0.01, BRASS); S.solid(-0.28, -0.22, 0.28, 0.22, y, y + 1.2); }
    { const S = L.at(D * 0.26, W - 0.9, 0, -1); S.box(0, 0, y, 1.45, 1.2, 0.36, 0x2a1c14); S.box(0, 0.3, y + 0.62, 1.45, 0.12, 0.3, 0x2a1c14); S.box(0, 0.33, y + 0.74, 1.24, 0.02, 0.15, WHITE); for (let i = 0; i < 17; i++) if (i % 7 !== 2 && i % 7 !== 6) S.box(-0.58 + i * 0.073, 0.29, y + 0.76, 0.03, 0.015, 0.09, INK); for (const e of [-0.68, 0.68]) S.box(e, 0.4, y, 0.07, 0.62, 0.07, 0x2a1c14); S.solid(-0.73, -0.18, 0.73, 0.45, y, y + 1.2); }
    const n = max(2, Math.floor((D / 2 - 1.5) / 0.56)), nr = max(2, Math.floor((s0 - 4.6) / 0.95) + 1); for (let j = 0; j < nr; j++) for (const e of [-1, 1]) K.seatRow(L.at(e * (0.75 + n * 0.28), 2.6 + j * 0.95, 0, 1), n, 0x34465c);
    for (let i = 0; i < 3; i++) who(L, -(0.75 + 0.28 + i * 1.12), 2.6 + (i % 2) * 0.95 + 0.03, 0, 1, "visitor", sitAt(L, -(0.75 + 0.28 + i * 1.12), 2.63 + (i % 2) * 0.95, 0, 1, "bench")); hang(P, G, "college-hall");
  };

  function build(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, w0 = F.wt, cR = Q.colR, c0 = Q.ln.c0, c1 = Q.ln.c1, hh = Q.hh, aO = Q.aO, WT = { tint: LK.wall }, G = [], ls = Q.liftSide;
    K.finish(P, -Ti, c0 - T / 2, Ti, c1 - T / 2, "terrazzo", 0xe6dfd0, { mod: 3.6 }); K.finish(P, -hh, w0, hh, c0 - T / 2, "terrazzo", 0xe6dfd0, { mod: 3.4 }); K.finish(P, cR + T / 2, c1 - T / 2, Ti, Q.S.v0, "terrazzo", 0xe6dfd0, { mod: 4 });
    U.band(P, Q, [["common", 1]], -1, c0, w0, -Ti, -hh, LK, B, 0, 1); U.band(P, Q, [["computing", 1]], -1, c0, w0, hh, Ti, LK, B, 0, 2); for (const e of [-1, 1]) P.wallV(e * hh, w0, c0 + T / 2, null, WT);
    U.band(P, Q, [["assembly", 1]], 1, c1, Bi, -Ti, aO, LK, B, 0, 3); P.wallV(aO, c1, Bi, null, WT); P.wallV(cR, c1, Bi, null, WT); P.wallA(c1, aO, cR, [{ c: Q.hc, w: 3.2, h: 2.3 }, { c: cR - 0.8, w: 0.95, leaf: { hinge: 1, side: 1, color: LK.leaf } }], WT);
    // the names over the doors, on the corridor's side
    { const over = function (a, v, dv, i) { G.push(bd(P.at(a, v + dv * (T / 2 + 0.012), 0, dv), PX.plate(i), 0, 0, 2.55, 1.5, 0.27)); }; over(Q.hc, c1, -1, 0); over(-hh - 0.95 - 0.3, c0, 1, 1); over(Ti - 0.95 - (ls > 0 ? 2.4 : 0.3), c0, 1, 2); over((-Ti + aO) / 2, c1, -1, 3); }
    // ---- the office: the hatch, the files and the pigeonholes behind it, the principal's room at the back
    const vp = c1 + 4.6, W0 = cR - aO; K.finish(P, aO, c1, cR, vp, "carpet", 0x6a7a72, { mod: 3 }); K.finish(P, aO, vp, cR, Bi, "carpet", 0x5a3f3a, { mod: 3.2, color: 0xffe9c8 }); K.serviceDesk(P.at(Q.hc, c1, 0, -1), 3.1, { body: 0x7a4a2c, top: OAK, band: BRASS }); P.wallA(vp, aO, cR, [{ c: cR - 0.8, w: 0.9, leaf: { hinge: 1, side: 1, color: LK.leaf } }], WT);
    { const S = P.at(aO + T / 2 + 0.01, c1 + 2.5, 1, 0); for (let i = 0; i < 4; i++) K.fileCab(S, -0.9 + i * 0.5); const N = P.at(aO + 1.9, vp - T / 2 - 0.01, 0, -1); N.box(0, 0.15, 0.9, 2.4, 1.2, 0.3, OAK, SET); for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) { N.box(-1.05 + i * 0.3, 0.302, 0.94 + k * 0.29, 0.27, 0.25, 0.006, 0x4a3524, SET); if ((i * 3 + k * 5) % 4) N.box(-1.05 + i * 0.3, 0.306, 0.95 + k * 0.29, 0.22, 0.04 + (i + k) % 3 * 0.03, 0.006, C.paper, SET); } N.box(0, 0.25, 0, 2.4, 0.84, 0.5, 0xb9b2a0, SET); N.box(0, 0.25, 0.84, 2.44, 0.04, 0.54, OAK, SET); N.solid(-1.2, 0, 1.2, 0.5, 0, 0.9);
      const d = P.furn("bossDesk", (aO + cR) / 2 - 0.3, vp + (Bi - vp) * 0.52, 0, -1, {}), s = d && d.seats && d.seats[0]; P.B.person && P.B.person({ x: F.X((aO + cR) / 2 - 0.3, vp + (Bi - vp) * 0.52 + 1.0), z: F.Z((aO + cR) / 2 - 0.3, vp + (Bi - vp) * 0.52 + 1.0), face: P.yaw(0, -1), job: "clerk", seat: s ? s.rec : null, when: "day", opts: { outfit: 0x2a2f3a } }); for (const e of [-0.6, 0.6]) P.furn("chair", (aO + cR) / 2 - 0.3 + e, vp + 1.5, 0, 1, {}); U.bookStack(P.at(aO + T / 2 + 0.01, (vp + Bi) / 2 + 0.6, 1, 0), min(3.2, Bi - vp - 1.6), 5); void W0; }
    // ---- the entrance: a mat, the cups in their case, the roll of honour, a bench, the classes and the way to the library
    P.box(0, w0 + 1.1, 0.002, 2.6, 0.014, 1.6, 0x3a3f42); { const v = (w0 + c0) / 2 + 0.4, S = P.at(-hh + T / 2 + 0.01, v, 1, 0); S.box(0, 0.22, 0, 2.6, 0.7, 0.44, WOOD, SET); S.box(0, 0.02, 0.7, 2.6, 1.3, 0.04, 0x6a2a2a, SET); S.box(0, 0.22, 2.0, 2.64, 0.1, 0.46, WOOD, SET); for (const e of [-1.28, 0, 1.28]) S.box(e, 0.43, 0.7, 0.04, 1.3, 0.03, WOOD, SET); S.box(0, 0.22, 1.33, 2.5, 0.015, 0.36, 0xcfe4ea, { glass: true }); S.box(0, 0.44, 0.7, 2.5, 1.3, 0.008, 0xcfe4ea, { glass: true }); S.box(0, 0.22, 1.985, 2.4, 0.012, 0.05, 0xfff0cc, LIT); S.solid(-1.3, 0, 1.3, 0.46, 0, 2.1);
      for (let i = 0; i < 9; i++) { const r = -1.05 + (i % 5) * 0.52 + (i > 4 ? 0.26 : 0), y = i > 4 ? 1.345 : 0.7, s = 0.7 + (i * 5 % 4) * 0.12, col = i % 3 ? BRASS : 0xc9ced2; S.cyl(r, 0.22, y, 0.14 * s, 0.05 * s, INK, { seg: 10 }); S.cyl(r, 0.22, y + 0.05 * s, 0.035 * s, 0.12 * s, col, { seg: 8 }); S.cyl(r, 0.22, y + 0.17 * s, 0.17 * s, 0.2 * s, col, { seg: 14 }); S.cyl(r, 0.22, y + 0.37 * s, 0.19 * s, 0.015, col, { seg: 14 }); for (const e of [-1, 1]) S.box(r + e * 0.115 * s, 0.22, y + 0.22 * s, 0.05 * s, 0.1 * s, 0.02 * s, col); }
      const N = P.at(hh - T / 2 - 0.01, v, -1, 0); U.pinboard(N.at(-0.3, 0, 0, 1), 2.2, 3); G.push(bd(N, PX.classes, 1.5, 0.014, 1.62, 1.0, 1.02), bd(N, PX.quiet, -1.9, 0.014, 1.75, 0.8, 0.31)); N.furn("bench", 0, 0.45, 0, 1, { len: 2.2 }); P.furn("planter", hh - 0.55, w0 + 0.6, 0, 1, { kind: "tree", s: 1.0 }); P.furn("planter", -hh + 0.55, w0 + 0.6, 0, 1, { kind: "tree", s: 1.0 }); const M = P.at(-0.6, c1 - T / 2 - 0.01, 0, -1); K.wallClock(M, 0, 2.7); M.box(0, 0.012, 1.98, 3.3, 0.36, 0.024, WOOD, SET); G.push(bd(M, PX.name, 0, 0.034, 2.16, 3.2, 0.28)); for (let i = 0; i < 3; i++) { M.box((i - 1) * 1.1, 0.012, 1.0, 0.98, 0.78, 0.024, BRASS, SET); G.push(bd(M, PX.pic(i + 2), (i - 1) * 1.1, 0.034, 1.39, 0.9, 0.7)); } }
    lockers(P, Q, [[-Ti, -hh - 1.6], [hh + 0.2, Ti - 1.7]]);
    if (B.person) B.person({ x: F.X(-1.4, (c0 + c1) / 2), z: F.Z(-1.4, (c0 + c1) / 2), face: P.yaw(1, 0.2), job: "cleaner", when: "day" }); { const D0 = P.at(cR + T / 2 + 0.01, c1 + 0.9, 1, 0); D0.cyl(0, 0.09, 0.55, 0.15, 0.46, RED, { seg: 10 }); D0.cyl(0, 0.09, 1.01, 0.05, 0.08, INK, { seg: 8 }); } hang(P, G, "college-signs");
  }
  // a bank of lockers on the corridor's street wall, over the spans [a0, a1] clear of the lift
  function lockers(P, Q, spans) { const c0 = Q.ln ? Q.ln.c0 : U.lines(Q).c0, ls = Q.liftSide, lim = Q.L ? Q.Ti - 3.5 : Q.Ti - 0.3; for (const s of spans) { const a0 = ls < 0 ? max(s[0], -lim) : s[0] + 0.3, a1 = ls > 0 ? min(s[1], lim) : s[1], n = min(12, Math.floor((a1 - a0) / 0.42)); if (n > 2) bank(P.at((a0 + a1) / 2, c0 + T / 2 + 0.005, 0, 1), n); } }
  // (it backs onto a partition: "set", or its edges are drawn through the wall)
  function bank(L, n) { const w = n * 0.42; L.box(0, 0.24, 0.1, w, 1.76, 0.46, 0x2f4a63, SET); L.box(0, 0.23, 0, w - 0.04, 0.1, 0.42, INK, SET); L.box(0, 0.24, 1.86, w + 0.02, 0.05, 0.5, 0x263c50, SET); for (let i = 0; i < n; i++) { const r = -w / 2 + (i + 0.5) * 0.42; L.box(r, 0.476, 0.13, 0.395, 1.7, 0.014, i % 5 === 3 ? 0x3f6280 : 0x3a5a78, SET); for (let k = 0; k < 4; k++) L.box(r, 0.4845, 1.56 + k * 0.05, 0.2, 0.014, 0.005, INK, SET); L.box(r + 0.14, 0.495, 0.98, 0.025, 0.13, 0.025, STEEL, SET); L.box(r, 0.4845, 1.42, 0.09, 0.045, 0.005, WHITE, SET); } L.solid(-w / 2, 0, w / 2, 0.5, 0, 1.91); }

  U.FLOORS.college = { look: "college", floors: [
    { front: [["classroom", 1, { single: 1, board: 0 }], ["classroom", 1, { single: 1, board: 1 }]], back: [["lab", 1]] },
    { front: [["classroom", 1, { single: 1, board: 2 }], ["artroom", 1, { single: 1 }]], back: [["lawlib", 1.8], ["wc", 0.5]] },
  ] };

  /* ---- ON AND OVER THE SHELL: the name, the gable and its clock, the bell in its cupola, lamps, the bicycles ---- */
  function after(lot, b, r, env) {
    const O = V.pile(b, r.side), SH = sheet(), L = [], top = b.h, hz = r.side < 2, gw = 4.6, gy = top + 0.75; lot.building.storeys = r.storeys;
    // the gable: a brick pediment standing on the parapet, its stone coping, the dial
    { const s = new THREE.Shape(); s.moveTo(-gw, 0); s.lineTo(gw, 0); s.lineTo(gw, 0.5); s.lineTo(0, 3.5); s.lineTo(-gw, 0.5); s.lineTo(-gw, 0); const g = new THREE.ExtrudeGeometry(s, { depth: 0.36, bevelEnabled: false }); O.put(g, BRICK, 0, gy, -0.28); const len = Math.hypot(gw, 3.0), a = Math.atan2(3.0, gw); for (const e of [-1, 1]) { const q = new THREE.BoxGeometry(len + 0.3, 0.2, 0.6); q.rotateZ(-e * a); O.put(q, STONE, e * gw / 2, gy + 2.08, -0.1); O.box(e * (gw + 0.05), gy + 0.42, -0.1, 0.5, 0.84, 0.6, STONE); } O.box(0, gy + 3.62, -0.1, 0.5, 0.5, 0.62, STONE); O.box(0, gy + 0.05, 0.02, 2 * gw, 0.14, 0.4, STONE);
      const f = function (rad, d, col, n) { const q = new THREE.CylinderGeometry(rad, rad, d, 28); q.rotateX(PI / 2); O.put(q, col, 0, gy + 1.65, n); }; f(0.86, 0.12, STONE, 0.1); f(0.74, 0.1, 0xf6f2e6, 0.13); for (let i = 0; i < 12; i++) { const t = i * PI / 6, q = new THREE.BoxGeometry(i % 3 ? 0.04 : 0.07, i % 3 ? 0.1 : 0.16, 0.01); q.rotateZ(-t); O.put(q, INK, Math.sin(t) * 0.62, gy + 1.65 + Math.cos(t) * 0.62, 0.185); }
      if (CBZ.clock && CBZ.clock.hang) { const q = O.f.at(0, gy + 1.65, 0.18); CBZ.clock.hang({ group: b.group, x: q.x, y: gy + 1.65, z: q.z, yaw: O.f.yaw, r: 0.7, d1: 0.02, d2: 0.035, range: 70, col: INK, lh: 0.4, lm: 0.58, wh: 0.06, wm: 0.04, th: 0.01 }); } V.solid(b, b.ox + (hz ? -gw : r.side === 3 ? b.w / 2 - 0.3 : -b.w / 2 - 0.1), b.ox + (hz ? gw : r.side === 3 ? b.w / 2 + 0.1 : -b.w / 2 + 0.3), b.oz + (hz ? (r.side === 1 ? b.d / 2 - 0.3 : -b.d / 2 - 0.1) : -gw), b.oz + (hz ? (r.side === 1 ? b.d / 2 + 0.1 : -b.d / 2 + 0.3) : gw), gy, gy + 2.4); }
    // the cupola, back from the gable: a square base, four posts, the bell, a lead cap
    { const n = -5.2, y = top + 1.9; O.box(0, y - 0.2, n, 2.2, 3.4, 2.2, WHITE); for (const e of [-1, 1]) { O.box(e * 1.1, y + 0.2, n, 0.03, 1.5, 1.2, STONE2); O.box(0, y + 0.2, n + e * 1.1, 1.2, 1.5, 0.03, STONE2); } O.box(0, y + 1.55, n, 2.5, 0.12, 2.5, STONE); for (const e of [-1, 1]) for (const g of [-1, 1]) O.box(e * 0.85, y + 2.5, n + g * 0.85, 0.2, 1.8, 0.2, WHITE); O.box(0, y + 3.45, n, 2.4, 0.14, 2.4, WHITE); const c = new THREE.ConeGeometry(1.6, 1.7, 8); O.put(c, SLATE, 0, y + 4.36, n); O.put(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), BRASS, 0, y + 5.6, n); O.put(new THREE.SphereGeometry(0.1, 8, 6), BRASS, 0, y + 5.2, n);
      const p = []; for (const q of [[0.02, 0.62], [0.2, 0.58], [0.27, 0.4], [0.32, 0.18], [0.46, 0]]) p.push(new THREE.Vector2(q[0], q[1])); O.put(new THREE.LatheGeometry(p, 18), BRASS, 0, y + 2.3, n); O.box(0, y + 3.02, n, 1.7, 0.1, 0.1, 0x5a3c28); O.put(new THREE.SphereGeometry(0.08, 8, 6), INK, 0, y + 2.3, n); O.solid(-1.1, 1.1, n - 1.1, n + 1.1, top, y + 3.5); }
    if (SH) { L.push(O.board(PX.name, 0, b.FH + 0.06, 0.375, 5.4, 0.475)); L.push(O.board(PX.date, 0, gy + 0.42, 0.095, 0.7, 0.5)); }
    // a lamp on each pier, two bicycles on their hoops
    const heads = []; for (const e of [-1, 1]) { O.box(e * 2.02, 2.42, 0.47, 0.12, 0.1, 0.12, INK); O.box(e * 2.02, 2.2, 0.5, 0.2, 0.34, 0.16, 0xffe6b0, true); O.box(e * 2.02, 2.4, 0.5, 0.26, 0.05, 0.22, INK); heads.push(O.lamp(e * 2.02, 2.2, 0.8, 1.1, 5)); }
    const rk = min(1.1, (r.reach || 2) * 0.5); for (let i = 0; i < 3; i++) { const g = new THREE.TorusGeometry(0.38, 0.025, 8, 14, PI); O.put(g, STEEL, -6.4 + i * 0.95, 0.52, rk); for (const e of [-0.38, 0.38]) O.box(-6.4 + i * 0.95 + e, 0.33, rk, 0.05, 0.4, 0.05, STEEL); O.solid(-6.8 + i * 0.95, -6.0 + i * 0.95, rk - 0.05, rk + 0.05, 0, 0.9); }
    O.done("college-front"); if (SH) V.boards(b.group, SH, L, "college-front-signs"); V.lamps(env.root, heads);
  }

  V.add("college", {
    name: "Market Street College", sign: NAVY, w: 26, d: 26, storeys: 3, color: 0xe4dcc6, keeper: "Registrar", wear: NAVY,
    hours: [8, 21], lift: 11.5, trade: { cat: "service", cls: "flow" }, stock: null, civic: true,
    icon: { c: "#4a6fa8", r: 50, n: "College", g: function (g) { g.beginPath(); g.moveTo(0, -6.5); g.lineTo(9, -2.2); g.lineTo(0, 2.1); g.lineTo(-9, -2.2); g.closePath(); g.fill(); g.beginPath(); g.moveTo(-5, 1.2); g.lineTo(-5, 4.6); g.quadraticCurveTo(0, 7.6, 5, 4.6); g.lineTo(5, 1.2); g.lineTo(0, 3.6); g.closePath(); g.fill(); g.fillRect(7.4, -2, 1.2, 6.4); } },
    shell: function () { return { fh: 3.7, dress: { style: "schoolhouse" }, storefront: false, masonry: true }; },
    make: make, build: build, after: after,
    upper: { ok: U.floor.ok, build: function (P, Q, B) { const Ti = Q.Ti; U.floor.build(P, Q, B); lockers(P, Q, [[-Ti + 0.4, -1.9], [0.4, Ti - 1.9]]); } },
    ask: function (v, lot, add) {
      if (CBZ.game.firstAider) { add("aid", "How did I do?", function (vv) { V.say(vv, "You passed. Kits go half as far again in your hands."); }); return; }
      add("aid", "First aid class $" + CLASS, function (vv) { if (!V.pay(vv, CLASS, "It's $" + CLASS + ", paid up front.")) return; CBZ.game.firstAider = true; const P = CBZ.player; if (P && P.maxHp) P.hp = min(P.maxHp, (P.hp || 0) + 10); V.say(vv, "That's you certified. A first aid kit will do half as much again."); });
    },
  });
})();
