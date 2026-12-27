/* ============================================================
   city/venue_church.js: ST BRENDAN'S, a parish church of 1874.

   Outside: buttressed bays of limestone with traceried lancets of stained
   glass, a steep slate roof between coped gables, a tower on the front with
   the door in its foot, louvred belfry openings and a broach spire.
   Inside: the narthex under the organ loft (the font, the candle table, the
   bell rope), the nave between two arcades of piers, twelve rows of pews
   under a timber roof, two steps up to the choir and the altar under the
   great window. You sit through a service, light a candle, ring the bell;
   the poor box and the plate on the altar can be stolen.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, V = CBZ && CBZ.cityVenues, CR = CBZ && CBZ.civicRooms;
  if (!V || !CR || !CBZ.registerFacade) return;
  const THREE = window.THREE, K = CR.kit, T = K.T, C = K.C, min = Math.min, max = Math.max, PI = Math.PI;
  const STONE = 0xb9ae98, ST2 = 0xa89d86, ST3 = 0xcfc6b2, SLATE = 0x4d535c, OAK = 0x6b4a2e, DARK = 0x2a2320;

  // ---- the glass: eight windows, each in a tall cut and a short one, and the rose -------------------------------
  const JEW = ["#1f4fa8", "#a81f2e", "#d99a22", "#1f7a4a", "#5a2f8f", "#2a86b8", "#c9502a"], LEAD = "#0b0d12", SKIN = "#e8c9a4", GOLD = "#e8b63a", PALE = "#efe8cf";
  // ground, robe, cloak, hair, beard, what it carries, its name
  const SAINTS = [["#173a86", "#efe8cf", "#1f7a4a", "#6a3f22", 1, "ship", "S BRENDAN"], ["#8a1a28", "#efe8cf", "#1f4fa8", "#5a3a20", 0, "lily", "S MARY"], ["#1a5a40", "#2a86b8", "#d99a22", "#d8d4c8", 1, "keys", "S PETER"],
    ["#173a86", "#c9502a", "#efe8cf", "#7a4a26", 1, "lamb", "THE SHEPHERD"], ["#5a2f8f", "#efe8cf", "#d99a22", "#c98f3a", 0, "wings", "S MICHAEL"], ["#1f6f96", "#7a5232", "#5e3d24", "#3a2a1c", 1, "birds", "S FRANCIS"],
    ["#8a1a28", "#1f7a4a", "#5a2f8f", "#b8b2a4", 1, "book", "S COLUMBA"], ["#1a5a40", "#a81f2e", "#e9dfb8", "#8a5a2a", 0, "harp", "S CECILIA"]];
  // one lancet of leaded glass in the cell (x, y0, w, h)
  function lancet(c, x, y0, w, h, k) {
    const m = x + w / 2, S = SAINTS[k], tall = h > 400;
    const edge = function () { c.beginPath(); c.moveTo(x, y0 + h); c.lineTo(x, y0 + w * 0.86); c.quadraticCurveTo(x, y0 + w * 0.32, m, y0); c.quadraticCurveTo(x + w, y0 + w * 0.32, x + w, y0 + w * 0.86); c.lineTo(x + w, y0 + h); c.closePath(); };
    const cut = function (col, pts, lw) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 4) c.quadraticCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]); c.closePath(); c.fillStyle = col; c.fill(); if (lw !== 0) { c.strokeStyle = LEAD; c.lineWidth = lw || 2.6; c.stroke(); } };
    const oval = function (col, X, Y, a, b, r, lw) { c.beginPath(); c.ellipse(X, Y, a, b, r || 0, 0, 7); c.fillStyle = col; c.fill(); if (lw !== 0) { c.strokeStyle = LEAD; c.lineWidth = lw || 2.2; c.stroke(); } };
    const line = function (col, lw, pts) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.strokeStyle = col; c.lineWidth = lw; c.stroke(); };
    c.save(); edge(); c.clip(); c.fillStyle = S[0]; c.fillRect(x, y0, w, h);
    // the ground: small lozenges, no two of one tint
    const dx = 15, dy = 22; for (let j = 0; j * dy / 2 < h + dy; j++) for (let i = 0; i <= w / dx + 1; i++) { const X = x + i * dx + (j % 2) * dx / 2, Y = y0 + j * dy / 2, q = (i * 7 + j * 13 + i * j) % 9; c.beginPath(); c.moveTo(X, Y - dy / 2); c.lineTo(X + dx / 2, Y); c.lineTo(X, Y + dy / 2); c.lineTo(X - dx / 2, Y); c.closePath(); c.fillStyle = q === 4 ? "rgba(240,200,90,0.55)" : q < 4 ? "rgba(0,0,0," + q * 0.07 + ")" : "rgba(255,255,255," + (q - 4) * 0.05 + ")"; c.fill(); c.strokeStyle = LEAD; c.lineWidth = 1.1; c.stroke(); }
    // the border: a ribbon of two colours with white beads
    for (const q of [[LEAD, 22, []], [JEW[(k + 1) % 7], 17, [17, 23]], [JEW[(k + 3) % 7], 17, [0, 20, 17, 3]], [PALE, 15, [0, 17.6, 1.8, 0.6]]]) { edge(); c.setLineDash(q[2]); c.strokeStyle = q[0]; c.lineWidth = q[1]; c.stroke(); } c.setLineDash([]);
    // the scene at the foot, the scroll with the name
    const by = y0 + h - 12, fy = tall ? y0 + h - 92 : y0 + h - 34, z = tall ? 1 : 0.76;
    if (tall) {
      cut(JEW[(k + 5) % 7], [m - 48, by, m - 48, by - 30, m - 44, by - 58, m, by - 66, m + 44, by - 58, m + 48, by - 30, m + 48, by]);
      if (S[5] === "ship") { cut("#2a86b8", [m - 46, by, m - 46, by - 10, m - 46, by - 16, m - 22, by - 22, m, by - 15, m + 24, by - 9, m + 46, by - 17, m + 46, by - 8, m + 46, by]); cut("#7a4a26", [m - 26, by - 26, m, by - 16, m + 28, by - 28, m + 20, by - 8, m, by - 7, m - 20, by - 8, m - 26, by - 26]); cut(PALE, [m + 1, by - 58, m + 26, by - 44, m + 18, by - 28, m + 8, by - 30, m + 1, by - 28]); line(LEAD, 2.4, [m, by - 60, m, by - 16]); }
      else if (k % 2) { for (let i = 0; i < 3; i++) { const X = m - 26 + i * 26; for (let p = 0; p < 6; p++) oval(i === 1 ? GOLD : PALE, X + 7 * Math.cos(p * 1.047), by - 30 + 7 * Math.sin(p * 1.047), 5, 5, 0, 1.4); oval(JEW[1], X, by - 30, 4, 4, 0, 1.4); line("#1f7a4a", 3, [X, by - 18, X, by - 3]); } }
      else { cut(PALE, [m - 30, by - 34, m, by - 46, m + 30, by - 34, m, by - 10, m, by - 8, m, by - 10, m - 30, by - 34]); line(LEAD, 1.8, [m, by - 40, m, by - 10]); oval(GOLD, m, by - 52, 5, 5); }
      // the canopy over the head on its two shafts
      for (const e of [-1, 1]) { cut("#e9dfb8", [m + e * 38, fy, m + e * 38, fy - 120, m + e * 38, fy - 232, m + e * 42, fy - 236, m + e * 46, fy - 232, m + e * 46, fy - 120, m + e * 46, fy], 2); cut("#e9dfb8", [m + e * 42, fy - 292, m + e * 47, fy - 262, m + e * 47, fy - 232, m + e * 42, fy - 230, m + e * 37, fy - 232, m + e * 37, fy - 262, m + e * 42, fy - 292], 2); }
      cut("#e9dfb8", [m - 38, fy - 232, m - 22, fy - 282, m, fy - 330, m + 22, fy - 282, m + 38, fy - 232, m + 30, fy - 268, m, fy - 280, m - 30, fy - 268, m - 38, fy - 232]); oval(JEW[(k + 1) % 7], m, fy - 294, 7, 7); oval(GOLD, m, fy - 334, 5, 7);
    }
    // ---- the saint, feet at the origin, 232 to the crown
    c.save(); c.translate(m, fy); c.scale(z, z);
    if (S[5] === "wings") for (const e of [-1, 1]) { cut("#d8e2ea", [e * 12, -176, e * 34, -236, e * 47, -200, e * 50, -140, e * 40, -64, e * 24, -110, e * 12, -150]); for (let i = 0; i < 5; i++) line(LEAD, 1.4, [e * (18 + i * 5), -182 + i * 6, e * (26 + i * 3.4), -100 + i * 8]); cut(JEW[1], [e * 12, -176, e * 34, -234, e * 46, -204, e * 30, -190, e * 14, -160], 2); }
    oval(GOLD, 0, -207, 23, 23); oval(JEW[(k + 1) % 7], 0, -207, 17.5, 17.5, 0, 1.4);
    for (const e of [-11, 11]) cut(SKIN, [e - 6, 0, e - 6, -8, e, -8, e + 6, -8, e + 7, 0], 1.8);                       // feet
    cut(S[1], [-15, -180, -24, -176, -24, -150, -20, -90, -29, -6, 0, 3, 29, -6, 20, -90, 24, -150, 24, -176, 15, -180, 0, -172, -15, -180]);
    for (const q of [-13, -4, 6, 14]) line("rgba(20,20,30,0.55)", 1.5, [q * 0.55, -118, q, -60, q * 1.35, -4]);
    line(GOLD, 3.4, [-19, -118, 0, -112, 19, -118]);
    // the cloak: over both shoulders, longer on one side, its fold turned back
    cut(S[2], [-8, -184, -30, -178, -36, -140, -44, -70, -37, -10, -28, -4, -19, -12, -27, -80, -13, -130, -10, -160, -8, -184]); cut(S[2], [8, -184, 30, -178, 36, -138, 42, -80, 31, -34, 24, -30, 16, -40, 25, -90, 12, -130, 9, -160, 8, -184]);
    line("rgba(255,255,255,0.5)", 1.8, [-31, -140, -33, -70, -30, -18]); line("rgba(255,255,255,0.5)", 1.8, [31, -138, 33, -84, 27, -42]); line(LEAD, 1.4, [-36, -110, -24, -60, -28, -10]); oval(GOLD, 0, -177, 5, 4.4, 0, 1.6);
    // sleeves and hands
    for (const e of [-1, 1]) { cut(S[2], [e * 26, -168, e * 40, -140, e * 32, -118, e * 18, -112, e * 8, -122, e * 12, -134, e * 20, -140, e * 20, -156, e * 26, -168], 2); oval(SKIN, e * 7, -126, 5.4, 7, e * 0.6, 1.6); }
    // the head
    cut(S[3], [-13, -204, -15, -224, 0, -226, 15, -224, 13, -204, 15, -190, 9, -186, 0, -196, -9, -186, -15, -190, -13, -204], 2); oval(SKIN, 0, -205, 9.6, 12.6, 0, 1.6);
    if (S[4]) cut(S[3], [-9, -202, -10, -184, 0, -180, 10, -184, 9, -202, 0, -192, -9, -202], 1.4); else cut(k === 1 ? "#1f4fa8" : S[3], [-12, -200, -14, -222, 0, -223, 14, -222, 12, -200, 9, -216, 0, -215, -9, -216, -12, -200], 1.4);
    for (const e of [-1, 1]) line("#33241a", 1.6, [e * 6, -207, e * 2.4, -207]); line("#7a4a34", 1.4, [0, -206, 1, -200]); line("#8a2f28", 1.4, [-3, -196.5, 3, -196.5]);
    // what it carries
    const T2 = S[5];
    if (T2 === "ship" || T2 === "lamb") { line(LEAD, 6, [27, -4, 27, -196]); line(GOLD, 3.2, [27, -4, 27, -196]); c.beginPath(); c.arc(20, -198, 7, -2.6, 0.2); c.strokeStyle = LEAD; c.lineWidth = 6; c.stroke(); c.strokeStyle = GOLD; c.lineWidth = 3.2; c.stroke(); }
    if (T2 === "lamb") { cut(PALE, [-20, -120, -22, -138, -4, -138, 14, -140, 16, -124, 12, -110, -2, -112, -18, -108, -20, -120], 2); oval(PALE, -22, -136, 7, 6, 0.5, 1.8); for (const q of [-12, -4, 6]) line(LEAD, 1.8, [q, -112, q - 1, -102]); }
    if (T2 === "lily") { line("#1f7a4a", 3.4, [6, -112, 18, -190]); for (const q of [[18, -192], [11, -178], [24, -176]]) { oval(PALE, q[0], q[1], 6, 7.5, 0.3, 1.6); oval(GOLD, q[0], q[1], 2, 2.4, 0, 0); } }
    if (T2 === "keys") for (const e of [-1, 1]) { line(LEAD, 6.4, [e * 3, -126, e * 13, -168]); line(e > 0 ? GOLD : PALE, 3.6, [e * 3, -126, e * 13, -168]); oval(e > 0 ? GOLD : PALE, e * 1.5, -118, 5.5, 5.5, 0, 2); line(e > 0 ? GOLD : PALE, 5, [e * 13, -167, e * 20, -164]); }
    if (T2 === "wings") { line(LEAD, 6, [0, -30, 0, -168]); line("#dfe6ec", 3.4, [0, -30, 0, -138]); line(GOLD, 5, [-12, -138, 12, -138]); line(GOLD, 4, [0, -138, 0, -160]); }
    if (T2 === "birds") for (const q of [[-34, -190, 1], [32, -176, -1], [-8, -140, 1], [30, -60, -1]]) { cut(PALE, [q[0] - 9 * q[2], q[1], q[0], q[1] - 11, q[0] + 8 * q[2], q[1] - 4, q[0] + 2 * q[2], q[1] + 6, q[0] - 9 * q[2], q[1]], 1.8); line(LEAD, 1.4, [q[0] - 2 * q[2], q[1] - 3, q[0] - 12 * q[2], q[1] - 12]); }
    if (T2 === "book") { cut(JEW[1], [-14, -142, -14, -126, -13, -110, 0, -106, 13, -110, 14, -126, 14, -142, 0, -137, -14, -142]); line(GOLD, 2.4, [0, -134, 0, -112]); line(GOLD, 2.4, [-7, -126, 7, -126]); }
    if (T2 === "harp") { cut("rgba(0,0,0,0)", [-14, -104, -22, -140, -12, -160, 4, -152, 16, -164, 14, -130, -14, -104], 7); c.strokeStyle = GOLD; c.lineWidth = 3.8; c.stroke(); for (let i = 0; i < 5; i++) line(PALE, 1.2, [-11 + i * 5, -152 + i * 2, -11 + i * 4.6, -110 - i * 5]); }
    c.restore();
    c.fillStyle = LEAD; c.fillRect(m - 47, fy + 3, 94, 17); c.fillStyle = PALE; c.fillRect(m - 45, fy + 5, 90, 13); V.words(c, S[6], m - 43, fy + 5, 86, 14, "#2a1a14", "Georgia, serif");
    edge(); c.strokeStyle = LEAD; c.lineWidth = 5; c.stroke(); c.restore();
  }
  let G2 = null;
  function glass() {
    if (G2) return G2;
    const sh = V.sheet("church", 1536, 768, function (c) {
      c.clearRect(0, 0, 1536, 768);
      for (let k = 0; k < 8; k++) { V.cell(c, k * 128, 0, 128, 512, function () { lancet(c, k * 128 + 2, 1, 124, 510, k); }); V.cell(c, k * 128, 512, 128, 256, function () { lancet(c, k * 128 + 2, 513, 124, 254, k); }); }
      // the rose: twelve petals round an eye
      const jew = JEW; c.save(); c.translate(1280, 256); c.beginPath(); c.arc(0, 0, 252, 0, 7); c.clip(); c.fillStyle = "#10131c"; c.fillRect(-256, -256, 512, 512);
      for (let i = 0; i < 12; i++) { c.save(); c.rotate(i * PI / 6); c.fillStyle = jew[i % 2 ? 0 : 1]; c.beginPath(); c.ellipse(0, -128, 36, 66, 0, 0, 7); c.fill(); c.fillStyle = jew[2]; c.beginPath(); c.arc(0, -128, 17, 0, 7); c.fill(); c.rotate(PI / 12); c.fillStyle = jew[i % 3 + 3]; c.beginPath(); c.arc(0, -212, 32, 0, 7); c.fill(); c.fillStyle = PALE; c.beginPath(); c.arc(0, -212, 11, 0, 7); c.fill(); c.restore(); }
      c.fillStyle = jew[2]; c.beginPath(); c.arc(0, 0, 52, 0, 7); c.fill(); c.fillStyle = jew[1]; c.beginPath(); c.arc(0, 0, 30, 0, 7); c.fill(); c.strokeStyle = LEAD; c.lineWidth = 6; for (const r of [54, 196, 248]) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); } c.restore();
    }, { cut: true });
    return (G2 = V.daylit(sh));
  }
  const LAN = function (k, low) { return low ? [(k & 7) * 128, 512, 128, 256] : [(k & 7) * 128, 0, 128, 512]; }, ROSE = [1024, 0, 512, 512];

  const EAST = function (a) { return a < 0 ? 1 : a > 0 ? 4 : 0; };          // the great window: Mary, Brendan, Michael

  // a pointed ring in stone: opening w × h (h to the apex), t wide, dep deep, its foot at y 0
  function ogive(w, h, t) {
    const s = new THREE.Shape(), r = w * 0.86, W = w / 2;
    s.moveTo(-W, 0); s.lineTo(-W, h - r); s.quadraticCurveTo(-W, h - r * 0.38, 0, h); s.quadraticCurveTo(W, h - r * 0.38, W, h - r); s.lineTo(W, 0);
    s.lineTo(W + t, 0); s.lineTo(W + t, h - r); s.quadraticCurveTo(W + t, h - r * 0.34 + t, 0, h + t * 1.5); s.quadraticCurveTo(-W - t, h - r * 0.34 + t, -W - t, h - r); s.lineTo(-W - t, 0); s.closePath(); return s;
  }
  function extr(s, d) { const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 5 }); g.translate(0, 0, -d / 2); return g; }
  // where the bays fall along a flank (fractions of the depth from the door), and the lancet's size
  const BAYS = [0.245, 0.375, 0.505, 0.635], LW = 1.5, LH = 4.9, LY = 2.3;

  CBZ.registerFacade("parishchurch", {
    label: "Parish Church", structure: "masonry", crownsRoof: true, minStoreys: 99, window: "lancet", ownDoor: true,
    build: function (ctx, F) {
      const df = F.face(ctx, ctx.doorSide), s = ctx.doorSide, eave = ctx.rTop + 0.1, S = 0.08, o = V.side[s], hz = s < 2, D = hz ? ctx.d : ctx.w;
      ctx.__blind = { 0: 1, 1: 1, 2: 1, 3: 1 };
      // ---- walls: ashlar on all four sides, a battered plinth, string courses
      const hole = [{ t0: -1.6, t1: 1.6, y0: 0, y1: 3.4 }];
      for (const f of F.faces(ctx)) {
        if (f.s === s) F.cladAround(ctx, f, 0, eave, hole, S, STONE); else F.box(ctx, f, 0, eave / 2, f.span + 0.16, eave, S, STONE);
        if (f.s !== s) { F.box(ctx, f, 0, 0.35, f.span + 0.36, 0.7, S + 0.16, ST2); F.box(ctx, f, 0, 0.76, f.span + 0.28, 0.12, S + 0.1, ST3); F.box(ctx, f, 0, 1.95, f.span + 0.2, 0.14, S + 0.07, ST3); }
        else for (const e of [-1, 1]) { const c = e * (2.9 + f.span / 2) / 2, l = f.span / 2 - 2.9; F.box(ctx, f, c, 0.35, l, 0.7, S + 0.16, ST2); F.box(ctx, f, c, 0.76, l, 0.12, S + 0.1, ST3); F.box(ctx, f, c, 1.95, l, 0.14, S + 0.07, ST3); }
        for (let y = 2.6; y < eave - 0.3; y += 0.52) if (f.s !== s) F.box(ctx, f, 0, y, f.span + 0.02, 0.02, S + 0.006, ST2);
      }
      F.corners(ctx, eave / 2, eave, 0.6, S + 0.02, STONE);
      // ---- the flanks: a buttress in three stages between each bay, a lancet in each
      for (const f of F.flanks(ctx)) {
        if ((f.s ^ 1) === s) continue;
        const sg = hz ? (o[1] * 1) : (o[0] * 1), lines = [0.18, 0.31, 0.44, 0.57, 0.70, 0.83, 0.975, 0.03];
        for (const u of lines) { const t = sg * (0.5 - u) * D;
          F.box(ctx, f, t, 1.6, 0.72, 3.2, 0.95, ST2); F.box(ctx, f, t, 4.7, 0.64, 3.0, 0.66, STONE); F.box(ctx, f, t, 7.1, 0.56, 1.8, 0.4, STONE);
          for (const q of [[3.2, 0.95, 0.66], [6.2, 0.66, 0.4], [8.0, 0.4, 0.1]]) for (let i = 0; i < 3; i++) F.box(ctx, f, t, q[0] + 0.05 + i * 0.12, 0.74 - i * 0.02, 0.13, q[1] - (q[1] - q[2]) * (i + 0.5) / 3 + 0.04, ST3);
        }
        for (const u of BAYS.concat([0.765, 0.905])) {
          const t = sg * (0.5 - u) * D;
          F.box(ctx, f, t, LY - 0.08, LW + 0.6, 0.2, S + 0.24, ST3);
        }
        for (let t = -D / 2 + 0.5; t < D / 2; t += 0.62) F.box(ctx, f, t, eave - 0.18, 0.2, 0.22, S + 0.2, ST3);
        F.box(ctx, f, 0, eave - 0.02, f.span + 0.2, 0.14, S + 0.3, ST3);
      }
    },
  });

  /* WHAT STANDS ON THE WALLS: the roof, the tower, the spire, the window rings. One mesh, laid once the shell is up. */
  function masonry(b, s) {
    const o = V.side[s], hz = s < 2, yaw = Math.atan2(o[0], o[1]), eave = b.h + 0.1, S = 0.08, W = hz ? b.w : b.d, D = hz ? b.d : b.w, rise = W * 0.52, list = [];
    // (t across the front, n out of the building's middle toward the door)
    const put = function (g, col, t, y, n, turn) { g.rotateY(yaw + (turn || 0)); list.push({ geo: g, color: col, x: hz ? t * o[1] : o[0] * n, y: y, z: hz ? o[1] * n : -t * o[0] }); };
    const box = function (t, y, n, w, h, d, col) { put(new THREE.BoxGeometry(w, h, d), col, t, y, n); };
    for (const e of [-1, 1]) for (const u of BAYS.concat([0.765, 0.905])) put(extr(ogive(LW, LH, 0.2), 0.3), ST3, e * (W / 2 + S + 0.06), LY, (0.5 - u) * D, PI / 2);
    // ---- the roof: two slopes of slate with their courses, a ridge of cresting, coped gables
    const pitch = Math.atan2(rise, W / 2), sl = Math.hypot(rise, W / 2) + 0.55, L = D + 0.1;
    for (const e of [-1, 1]) {
      const slab = function (th, w2, off, up, col) { const g = new THREE.BoxGeometry(w2, th, L - 0.6); g.rotateZ(-e * pitch); const m = off; put(g, col, e * (Math.cos(pitch) * m + Math.sin(pitch) * up), eave + rise - Math.sin(pitch) * m + Math.cos(pitch) * up, 0); };
      slab(0.2, sl, sl / 2 - 0.02, 0, SLATE); for (let i = 1; i < 17; i++) slab(0.03, 0.05, i * sl / 17, 0.11, i % 2 ? 0x3f454d : 0x5a616b);
      for (const n of [-1, 1]) { const g = new THREE.BoxGeometry(sl + 0.1, 0.24, 0.62); g.rotateZ(-e * pitch); const m = sl / 2 - 0.1; put(g, ST3, e * (Math.cos(pitch) * m + Math.sin(pitch) * 0.12), eave + rise - Math.sin(pitch) * m + Math.cos(pitch) * 0.12, n * (D / 2 - 0.12)); }
    }
    for (const n of [-1, 1]) { const g = new THREE.Shape(); g.moveTo(-W / 2 - 0.05, 0); g.lineTo(W / 2 + 0.05, 0); g.lineTo(0, rise + 0.02); g.closePath(); put(extr(g, 0.5), STONE, 0, eave, n * (D / 2 - 0.17)); }
    box(0, eave + rise + 0.12, 0, 0.2, 0.2, L - 0.8, 0x3a4048); for (let i = 0; i < Math.floor(L / 0.7); i++) box(0, eave + rise + 0.32, -L / 2 + 0.7 + i * 0.7, 0.06, 0.26, 0.28, 0x3a4048);
    { const y = eave + rise + 0.35; box(0, y + 0.6, -(D / 2 - 0.15), 0.18, 1.5, 0.18, ST3); box(0, y + 0.85, -(D / 2 - 0.15), 0.8, 0.18, 0.18, ST3); }
    // ---- the east end: three lancets in one frame; the front: a lancet beside the tower on each side
    const bn = -(D / 2 + S + 0.06); for (const q of [[-1.9, 4.6], [0, 5.6], [1.9, 4.6]]) { put(extr(ogive(1.5, q[1], 0.2), 0.3), ST3, q[0], 2.6, bn); box(q[0], 2.52, bn, 2.0, 0.18, 0.4, ST3); }
    for (const e of [-1, 1]) { put(extr(ogive(1.2, 3.9, 0.18), 0.3), ST3, e * 4.75, 2.7, D / 2 + S + 0.06); box(e * 4.75, 2.62, D / 2 + S + 0.08, 1.7, 0.18, 0.4, ST3); box(e * (W / 2 - 0.45), 3.4, D / 2 + 0.35, 0.9, 6.8, 0.7, ST2); box(e * (W / 2 - 0.45), 6.95, D / 2 + 0.25, 0.94, 0.26, 0.5, ST3); box(e * (W / 2 - 0.45), 8.0, D / 2 + 0.18, 0.7, 2.0, 0.36, STONE); box(e * (W / 2 - 0.45), eave + 0.9, D / 2 - 0.3, 0.7, 1.8, 0.7, ST3); const g = new THREE.ConeGeometry(0.5, 1.7, 4); g.rotateY(PI / 4); put(g, ST2, e * (W / 2 - 0.45), eave + 2.6, D / 2 - 0.3); }
    // ---- the tower: 5.4 m square, 0.95 m proud, the porch in its foot
    const tw = 5.4, tn = D / 2 + 0.95 - tw / 2, front = D / 2 + 0.95, th = eave + rise + 3.4;
    for (const e of [-1, 1]) { box(e * 2.2, 2.2, D / 2 + 0.5, 1.0, 4.4, 0.92, STONE); box(e * 2.2, 0.35, D / 2 + 0.56, 1.16, 0.7, 1.0, ST2); }
    box(0, (4.4 + eave) / 2, D / 2 + 0.5, tw, eave - 4.4, 0.9, STONE); box(0, 3.98, D / 2 + 0.3, 3.4, 0.9, 0.5, STONE);
    box(0, (eave + th) / 2, tn, tw, th - eave, tw, STONE);
    for (let i = 0; i < 3; i++) put(extr(ogive(3.3 - i * 0.42, 4.15 - i * 0.22, 0.2), 0.26), i % 2 ? ST2 : ST3, 0, 0, front + 0.08 - i * 0.28);
    box(0, 3.62, D / 2 + 0.14, 2.6, 0.5, 0.1, OAK); { const g = new THREE.CylinderGeometry(0.34, 0.34, 0.1, 6); g.rotateX(PI / 2); put(g, ST3, 0, 3.72, D / 2 + 0.24); }
    // corner buttresses that climb the tower and step back, string courses round it
    for (const e of [-1, 1]) { const q = function (y0, y1, w, d) { box(e * (tw / 2 - 0.3), (y0 + y1) / 2, front + d / 2 - 0.02, w, y1 - y0, d, ST2); }; q(0, 5.2, 0.8, 0.55); q(5.2, 10.4, 0.7, 0.4); q(10.4, 15.6, 0.6, 0.26); for (const y of [[5.2, 0.55], [10.4, 0.4], [15.6, 0.26]]) box(e * (tw / 2 - 0.3), y[0] + 0.06, front + y[1] / 2 - 0.05, 0.84, 0.14, y[1], ST3); }
    const ring = function (y, h, pr, col) { box(0, y, tn, tw + pr * 2, h, tw + pr * 2, col); };
    box(0, 9.3, front + 0.02, tw + 0.24, 0.22, 0.3, ST3); ring(eave + rise * 0.62, 0.22, 0.14, ST3); ring(th - 4.7, 0.22, 0.16, ST3); ring(th, 0.34, 0.24, ST3);
    // the rose over the porch, the clock's place taken by a pair of slit lights
    { const g = new THREE.TorusGeometry(1.32, 0.2, 6, 24); put(g, ST3, 0, 7.0, front + 0.04); for (let i = 0; i < 6; i++) { const b2 = new THREE.BoxGeometry(0.07, 2.5, 0.1); b2.rotateZ(i * PI / 6); put(b2, ST3, 0, 7.0, front + 0.09); } }
    for (const e of [-0.55, 0.55]) { box(e, 11.6, front + 0.02, 0.36, 1.9, 0.08, DARK); put(extr(ogive(0.36, 2.0, 0.12), 0.16), ST3, e, 10.6, front + 0.06); }
    // the belfry: paired openings on each side with their louvres
    const by = th - 4.3; for (let k = 0; k < 4; k++) { const a = k * PI / 2; for (const e of [-1, 1]) {
      const at = function (g, col, t, y, n) { g.rotateY(a); const x = t * Math.cos(a) + n * Math.sin(a), z = -t * Math.sin(a) + n * Math.cos(a); put(g, col, x, y, tn + z); };
      at(new THREE.BoxGeometry(1.15, 2.9, 0.05), DARK, e * 1.05, by + 1.5, tw / 2 + 0.03); at(extr(ogive(1.2, 3.6, 0.16), 0.2), ST3, e * 1.05, by, tw / 2 + 0.08);
      for (let i = 0; i < 7; i++) { const g = new THREE.BoxGeometry(1.1, 0.05, 0.26); g.rotateX(0.7); at(g, 0x5c564c, e * 1.05, by + 0.35 + i * 0.4, tw / 2 + 0.1); } } }
    // the parapet with a pinnacle on each corner, the broach spire, the cross
    for (let k = 0; k < 4; k++) { const a = k * PI / 2, x = Math.sin(a) * (tw / 2 - 0.12), z = Math.cos(a) * (tw / 2 - 0.12); box(x, th + 0.55, tn + z, k % 2 ? 0.26 : tw, 0.8, k % 2 ? tw : 0.26, STONE); for (let i = -2; i <= 2; i++) box(k % 2 ? x : i * 1.15, th + 1.12, tn + (k % 2 ? i * 1.15 : z), k % 2 ? 0.28 : 0.55, 0.4, k % 2 ? 0.55 : 0.28, ST3); }
    for (const a of [-1, 1]) for (const e of [-1, 1]) { box(a * (tw / 2 - 0.25), th + 1.0, tn + e * (tw / 2 - 0.25), 0.66, 1.9, 0.66, ST3); const g = new THREE.ConeGeometry(0.44, 1.7, 4); g.rotateY(PI / 4); put(g, ST2, a * (tw / 2 - 0.25), th + 2.8, tn + e * (tw / 2 - 0.25)); }
    { const g = new THREE.CylinderGeometry(0.06, 2.45, 13, 8); g.rotateY(PI / 8); put(g, 0x596069, 0, th + 0.3 + 6.5, tn); for (let i = 1; i < 6; i++) { const y = i * 2.1, r = 2.45 - (2.39 * y) / 13; const h = new THREE.CylinderGeometry(r - 0.01, r + 0.06, 0.16, 8); h.rotateY(PI / 8); put(h, i % 2 ? 0x6b737d : ST2, 0, th + 0.3 + y, tn); }
      const c = th + 13.3; put(new THREE.SphereGeometry(0.2, 10, 8), 0xc9a24a, 0, c + 0.1, tn); box(0, c + 1.0, tn, 0.12, 1.7, 0.12, 0xc9a24a); box(0, c + 1.3, tn, 0.9, 0.12, 0.12, 0xc9a24a); }
    V.boxes(b.group, list, { name: "church-stone" });
  }

  // ---- the plan ------------------------------------------------------------------
  function make(b, kind, F) {
    if (F.Ti < 6.6 || F.Bi < 25 || F.stair) return null;
    const Q = { Ti: F.Ti, Bi: F.Bi, w0: F.wt, floors: [] };
    Q.nar = 4.4; Q.ch = F.Bi - 7.2; Q.col = 4.5;
    Q.floors.push({ a0: -F.Ti, a1: F.Ti, v0: Q.ch, v1: F.Bi, y: 0.3 }, { a0: -2.9, a1: 2.9, v0: Q.ch + 3.6, v1: F.Bi, y: 0.46 });
    Q.counter = { a: -5.4, v: 2.7, len: 1.7, deep: 0.6 }; Q.clerk = { a: -6.3, v: 2.4, da: 1, dv: 0.3 };
    return Q;
  }
  const LIT = { mesh: null, n: 11 };
  function build(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, w0 = Q.w0, H = P.H, G = glass(), WALL = 0xe4dccb, YS = 5.6, YR = H - 0.12, COL = Q.col;
    P.plane(-Ti, w0, Ti, Bi, "tile", 0xb9b2a2); P.box(0, (Q.nar + Q.ch) / 2, 0.004, 1.5, 0.012, Q.ch - Q.nar, 0x7a2330);
    const depth = F.along ? B.b.w : B.b.d, vOf = function (u) { return u * depth - (depth - F.Bi) / 2; };
    // ---- the timber roof: boarded slopes, a truss on each pair of piers, purlins
    P.ceiling(-Ti, w0, Ti, Bi, 0x3c2c20);
    for (const e of [-1, 1]) { P.beam(e * (Ti + 0.1), Bi / 2, YS, 0, Bi / 2, YR, 0.06, Bi - w0 - 0.02, 0x7a583a); for (const u of [0.3, 0.6]) P.beam(e * Ti * (1 - u), w0, YS + (YR - YS) * u - 0.14, e * Ti * (1 - u), Bi, YS + (YR - YS) * u - 0.14, 0.2, 0.16, OAK); }
    P.box(0, Bi / 2, YR - 0.3, 0.2, 0.3, Bi - w0, OAK);
    const piers = []; for (let i = 0; i < 6; i++) piers.push(Q.nar + 0.2 + i * (Q.ch - Q.nar - 0.2) / 5);
    for (const v of piers) {
      for (const e of [-1, 1]) { P.beam(e * Ti, v, YS - 0.12, 0, v, YR - 0.18, 0.26, 0.24, OAK); P.beam(e * (COL - 0.1), v, 5.2, e * 1.3, v, 6.9, 0.2, 0.2, OAK); if (!BAYS.concat([0.765, 0.905]).some(function (u) { return Math.abs(vOf(u) - v) < 1.15; })) P.box(e * (Ti - 0.12), v, 4.2, 0.24, 1.5, 0.24, OAK); }
      P.box(0, v, 6.85, 2 * COL - 3.4, 0.24, 0.24, OAK); P.box(0, v, 7.05, 0.2, YR - 7.2, 0.2, OAK);
    }
    // ---- the arcades: octagonal piers with moulded caps, a pointed arch from each to the next
    for (const e of [-1, 1]) for (let i = 0; i < piers.length; i++) {
      const v = piers[i], a = e * COL; P.cyl(a, v, 0, 0.86, 0.36, 0xa79d88, { seg: 8 }); P.cyl(a, v, 0.36, 0.62, 0.14, 0xc9c0ac, { seg: 8 }); P.cyl(a, v, 0.5, 0.5, 2.7, 0xc2b9a5, { seg: 8 }); P.cyl(a, v, 3.2, 0.72, 0.26, 0xd6cdb9, { seg: 8 }); P.solid(a - 0.3, v - 0.3, a + 0.3, v + 0.3, 0, 3.4);
      if (i === piers.length - 1) continue; const v1 = piers[i + 1], L = v1 - v, N = 7;
      for (const s of [0, 1]) for (let k = 0; k < N; k++) { const f = function (u) { return [Math.sin(u * PI / 3) / Math.sin(PI / 3) * L / 2, 1.9 * u * (1.35 - 0.35 * u)]; }, p = f(k / N), q = f((k + 1) / N), X = function (d) { return s ? v1 - d * 1 : v + d; }; P.beam(a, X(0.18 + p[0] * (1 - 0.36 / L)), 3.42 + p[1], a, X(0.18 + q[0] * (1 - 0.36 / L)), 3.42 + q[1], 0.24, 0.44, 0xcdc4b0); }
      P.box(a, v, 3.44, 0.3, 1.9, 0.36, 0xc2b9a5); 
    }
    for (const e of [-1, 1]) P.box(e * COL, (piers[0] + piers[5]) / 2, 5.34, 0.34, 1.7, piers[5] - piers[0], WALL);
    // ---- the glass, seen from the room, in its splays; the way of the cross between
    const list = [], D = F.b ? 0 : 0; void D;
    
    for (const e of [-1, 1]) BAYS.concat([0.765, 0.905]).forEach(function (u, i) { const v = vOf(u); frame(P, e * (Ti - 0.02), v, LY, LW, min(LH, 3.0), -e, 0); list.push(pane(P, B, F, LAN(i + (e > 0 ? 3 : 0), true), e * (Ti - 0.03), v, LY, LW, min(LH, 3.0), -e, 0)); if (i < 5) { const m = v + depth * 0.065; P.box(e * (Ti - 0.03), m, 1.7, 0.05, 0.62, 0.44, OAK); P.box(e * (Ti - 0.06), m, 1.75, 0.02, 0.52, 0.34, 0xd9c9a2); P.box(e * (Ti - 0.075), m, 1.84, 0.015, 0.34, 0.06, 0x6a3a2c); P.box(e * (Ti - 0.075), m, 2.04, 0.015, 0.05, 0.2, 0x6a3a2c); } });
    for (const q of [[-1.9, 4.6], [0, 5.6], [1.9, 4.6]]) { frame(P, q[0], Bi - 0.02, 2.75, 1.5, q[1], 0, -1); list.push(pane(P, B, F, LAN(EAST(q[0])), q[0], Bi - 0.03, 2.75, 1.5, q[1], 0, -1)); }
    for (const e of [-1, 1]) { frame(P, e * 4.75, w0 + 0.02, 4.3, 1.2, 1.9, 0, 1); list.push(pane(P, B, F, LAN(e > 0 ? 6 : 5, true), e * 4.75, w0 + 0.03, 4.3, 1.2, 1.9, 0, 1)); }
    if (G) B.own(V.boards(null, G.inside, list, "church-glass"));
    // ---- the narthex and the loft over it: the gallery front, the organ
    const LO = 3.5; P.box(0, (w0 + Q.nar) / 2, LO, 2 * Ti, 0.24, Q.nar - w0, 0x5a4030); P.box(0, Q.nar - 0.02, LO - 0.2, 2 * Ti, 0.42, 0.24, OAK);
    for (let i = 0; i < 13; i++) { const a = -Ti + 0.56 + i * (2 * Ti - 1.1) / 12; P.box(a, Q.nar - 0.05, LO + 0.24, 0.95, 0.82, 0.08, 0x7a5636); P.box(a, Q.nar + 0.005, LO + 0.36, 0.7, 0.56, 0.03, OAK); } P.box(0, Q.nar - 0.02, LO + 1.06, 2 * Ti, 0.08, 0.2, OAK);
    P.solid(-Ti, w0, Ti, Q.nar, LO - 0.2, LO + 0.24);
    P.box(0, 2.2, LO + 0.24, 4.6, 1.5, 1.3, 0x5f4028); P.box(0, 1.9, LO + 1.74, 5.0, 0.12, 1.5, OAK);
    for (let i = 0; i < 21; i++) { const a = -2.2 + i * 0.22, h = 1.5 + Math.abs(i - 10) * 0.085; P.cyl(a, 2.45, LO + 1.86, 0.17, min(h, H - LO - 2.1), 0xd3c08c, { seg: 10 }); P.box(a, 2.55, LO + 2.0, 0.08, 0.1, 0.03, DARK); }
    P.box(0, 3.1, LO + 0.24, 1.7, 1.1, 0.5, 0x4a3020); for (const y of [0.78, 0.9]) P.box(0, 3.42, LO + 0.24 + y, 1.3, 0.04, 0.24, 0xf2eedf);
    for (const e of [-1, 1]) { P.box(e * 2.6, Q.nar - 0.1, 0, 0.3, LO - 0.2, 0.3, OAK); P.solid(e * 2.6 - 0.15, Q.nar - 0.25, e * 2.6 + 0.15, Q.nar + 0.05, 0, LO); }
    P.light(0, 2.3, { kind: "bulb", y: B.fy + LO - 0.25, r: 5, i: 0.5, color: 0xffdca8 });
    // the font, the notice board, the rope
    P.cyl(5.4, 2.4, 0, 1.1, 0.14, 0xb5ab95, { seg: 8 }); P.cyl(5.4, 2.4, 0.14, 0.42, 0.62, 0xc9c0ac, { seg: 8 }); P.cyl(5.4, 2.4, 0.76, 0.82, 0.32, 0xd6cdb9, { seg: 8 }); P.cyl(5.4, 2.4, 1.085, 0.62, 0.012, 0x8fb4c0, { seg: 12 }); P.solid(5.0, 2.0, 5.8, 2.8, 0, 1.08);
    { const L = P.at(Ti - 0.02, 3.6, -1, 0); L.box(0, 0.03, 1.2, 1.0, 0.9, 0.05, OAK); L.box(0, 0.065, 1.26, 0.88, 0.78, 0.015, 0x3f6b4a); for (let i = 0; i < 5; i++) L.box(-0.28 + (i % 3) * 0.28, 0.078, 1.34 + ((i / 3) | 0) * 0.36, 0.2, 0.28, 0.006, [0xf4efe0, 0xe9d9a4, 0xd9e4ea][i % 3]); }
    P.cyl(2.0, 1.1, 1.0, 0.035, LO - 1.0, 0xc9b48a, { seg: 6 }); P.cyl(2.0, 1.1, 1.15, 0.06, 0.7, 0xa8323a, { seg: 8 }); P.box(2.0, w0 + 0.05, 1.1, 0.16, 0.06, 0.1, C.brass);
    // ---- the candle table and the stand of lights beside it
    const N = P.at(Q.counter.a, Q.counter.v, 0, 1); N.box(0, 0, 0.74, 1.7, 0.05, 0.6, OAK); for (const r of [-0.76, 0.76]) for (const f of [-0.24, 0.24]) N.box(r, f, 0, 0.07, 0.74, 0.07, OAK); N.box(0, 0, 0.79, 1.5, 0.01, 0.62, 0xf2eee2); N.solid(-0.85, -0.3, 0.85, 0.3, 0, 0.8);
    for (let i = 0; i < 10; i++) N.cyl(-0.6 + (i % 5) * 0.09, -0.1 + ((i / 5) | 0) * 0.1, 0.8, 0.06, 0.16, 0xf4efe0, { seg: 8 }); N.box(0.4, 0.05, 0.8, 0.3, 0.2, 0.22, C.brass); N.box(0.4, 0.05, 1.0, 0.12, 0.006, 0.02, DARK); for (let i = 0; i < 3; i++) N.box(-0.02, -0.1 + i * 0.012, 0.8 + i * 0.03, 0.18, 0.03, 0.24, [0x7a2330, 0x23386a, 0x2f5a3a][i]);
    B.loot(F.X(N.a(0.4, 0.05), N.v(0.4, 0.05)), F.Z(N.a(0.4, 0.05), N.v(0.4, 0.05)), "register", { cash: 60 });
    const sv = Q.nar + 1.0, sa = -Ti + 0.42; for (let r = 0; r < 3; r++) { P.box(sa - 0.14 + r * 0.17, sv + 0.6, 0.78 + (2 - r) * 0.13, 0.16, 0.025, 1.5, C.grey); } for (const v of [sv - 0.1, sv + 1.3]) for (const a of [sa - 0.2, sa + 0.2]) P.box(a, v, 0, 0.04, 0.8, 0.04, 0x33302c); P.solid(-Ti, sv - 0.15, sa + 0.3, sv + 1.35, 0, 0.95);
    candles(P, B, F, sa, sv);
    // ---- the pews
    const v0 = Q.nar + 1.4, rows = Math.floor((Q.ch - 1.9 - v0) / 0.98), seats = [];
    for (let i = 0; i < rows; i++) for (const e of [-1, 1]) { K.pew(P.at(e * 2.45, v0 + i * 0.98, 0, 1), 3.1); seats.push([e, v0 + i * 0.98]); }
    // ---- the choir: a step of stone right across, the rail, the stalls, the pulpit and the lectern
    P.box(0, (Q.ch + Bi) / 2, 0, 2 * Ti, 0.3, Bi - Q.ch, 0xcfc6b2); P.box(0, Q.ch - 0.17, 0, 4.4, 0.15, 0.34, 0xc2b9a5); P.box(0, Q.ch + 0.03, 0.275, 2 * Ti, 0.035, 0.1, 0xe2dac6);
    P.box(0, Q.ch + 1.9, 0.3, 1.5, 0.012, 3.4, 0x7a2330); P.box(0, (Q.ch + 3.6 + Bi) / 2, 0.3, 5.8, 0.16, Bi - Q.ch - 3.6, 0xddd5c1); P.solid(-Ti, Q.ch - 0.0, Ti, Bi, 0, 0.02);
    for (const e of [-1, 1]) { rail(P, e * 1.0, e * (Ti - 0.1), Q.ch + 0.3, 0.3); const L = P.at(e * 3.6, Q.ch + 2.2, -e, 0); L.y = (L.y || 0); stall(P, e * 3.7, Q.ch + 2.1, -e); }
    pulpit(P, -3.4, Q.ch - 0.85); lectern(P, 3.3, Q.ch + 0.95);
    // ---- the altar: a stone table under its cloth, the cross, six candles, the reredos behind
    const ay = 0.46, av = Bi - 1.75; P.box(0, av, ay, 2.5, 0.92, 0.8, 0xe2dac6); for (let i = -2; i <= 2; i++) P.box(i * 0.5, av - 0.405, ay + 0.14, 0.34, 0.62, 0.02, 0xc2b9a5); P.box(0, av, ay + 0.92, 2.66, 0.05, 0.9, 0xf6f3ea); P.box(0, av - 0.46, ay + 0.52, 1.0, 0.44, 0.02, 0x7a2330); P.box(0, av - 0.473, ay + 0.6, 0.06, 0.28, 0.01, C.brass); P.box(0, av - 0.473, ay + 0.74, 0.2, 0.06, 0.01, C.brass); P.solid(-1.3, av - 0.45, 1.3, av + 0.45, ay, ay + 1);
    const rv = Bi - 0.45; P.box(0, rv, ay, 5.2, 1.7, 0.4, 0xc9bfa8); P.box(0, rv, ay + 1.7, 5.4, 0.14, 0.5, 0xe2dac6); for (let i = -4; i <= 4; i++) { P.box(i * 0.56, rv - 0.21, ay + 0.35, 0.4, 1.1, 0.02, i % 2 ? 0x24406e : 0x7a2330); P.box(i * 0.56, rv - 0.225, ay + 0.5, 0.14, 0.62, 0.02, 0xd9b45a); P.box(i * 0.56, rv - 0.23, ay + 1.12, 0.13, 0.13, 0.02, 0xe8c9a4); } P.solid(-2.6, rv - 0.25, 2.6, rv + 0.2, ay, ay + 1.8);
    P.box(0, rv - 0.05, ay + 1.84, 0.09, 1.0, 0.09, C.brass); P.box(0, rv - 0.05, ay + 2.4, 0.56, 0.09, 0.09, C.brass); for (const a of [-1.0, -0.75, -0.5, 0.5, 0.75, 1.0]) { P.cyl(a, av + 0.12, ay + 0.97, 0.1, 0.24, C.brass, { seg: 8 }); P.cyl(a, av + 0.12, ay + 1.21, 0.05, 0.3, 0xf6f0dc, { seg: 6 }); P.box(a, av + 0.12, ay + 1.51, 0.022, 0.06, 0.022, 0xffd88a, { glow: true }); }
    { const g = new THREE.LatheGeometry([[0.001, 0], [0.062, 0], [0.058, 0.012], [0.014, 0.03], [0.013, 0.07], [0.022, 0.082], [0.013, 0.094], [0.03, 0.115], [0.05, 0.14], [0.054, 0.2], [0.048, 0.2], [0.001, 0.13]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 14), m = new THREE.Mesh(g, silver());
      m.position.set(F.X(0.15, av - 0.1), B.fy + ay + 0.97, F.Z(0.15, av - 0.1)); V.prize(B, P, F, { id: "chalice", item: "Silver Chalice", a: 0.15, v: av - 0.1, y: ay + 0.97, mesh: m, sev: 110, days: 6 }); }
    for (const e of [-1, 1]) { P.beam(e * 1.9, Q.ch + 3.9, ay, e * 1.9, Q.ch + 3.9, ay + 1.5, 0.06, 0.06, C.brass); P.box(e * 1.9, Q.ch + 3.9, ay + 1.5, 0.09, 0.4, 0.09, 0xf6f0dc); P.box(e * 1.9, Q.ch + 3.9, ay + 1.9, 0.03, 0.08, 0.03, 0xffd88a, { glow: true }); }
    // ---- light: iron coronas in the nave, a warm wash on the altar
    for (let i = 0; i < 3; i++) { const v = piers[0] + (i + 0.75) * (Q.ch - Q.nar) / 3.4; P.cyl(0, v, 5.0, 1.5, 0.07, 0x33302c, { seg: 16 }); P.box(0, v, 5.07, 0.03, 2.0, 0.03, 0x33302c); for (let k = 0; k < 8; k++) { const t = k * PI / 4; P.cyl(Math.cos(t) * 0.68, v + Math.sin(t) * 0.68, 5.07, 0.05, 0.16, 0xf6f0dc, { seg: 6 }); P.box(Math.cos(t) * 0.68, v + Math.sin(t) * 0.68, 5.23, 0.03, 0.07, 0.03, 0xffd88a, { glow: true }); } P.light(0, v, { kind: "none", y: B.fy + 4.8, r: 8.5, i: 0.6, color: 0xffd9a0 }); }
    P.light(0, Bi - 3.0, { kind: "none", y: B.fy + 4.4, r: 7, i: 0.62, color: 0xffe2b4 }); for (const e of [-1, 1]) P.light(e * 5.9, 12, { kind: "none", y: B.fy + 3.6, r: 7, i: 0.3, color: 0xffe2b4 });
    // ---- the people: the rector at the lectern, some in the pews, more on Sunday mornings
    if (B.person) {
      B.person({ x: F.X(3.3, Q.ch + 1.55), z: F.Z(3.3, Q.ch + 1.55), face: P.yaw(0, -1), job: "rector", when: "day", opts: { outfit: 0x1b1b1e, floorY: B.fy + 0.3 } });
      const n = [[1, 1], [2, 3], [5, 2], [8, 0], [11, 4], [13, 1], [14, 3], [17, 2]];
      n.forEach(function (q, i) { const s = seats[q[0]]; if (!s) return; const a = s[0] * 2.45 + (q[1] - 2) * 0.6, x = F.X(a, s[1] + 0.02), z = F.Z(a, s[1] + 0.02); B.person({ x: x, z: z, face: P.yaw(0, 1), job: "visitor", seat: CBZ.propRegisterSeat ? CBZ.propRegisterSeat(B.ox + x, B.fy, B.oz + z, P.yaw(0, 1), "pew", null, { cushion: 0.45, floorBelow: 0 }) : null, when: i < 3 ? "day" : service }); });
    }
  }
  let SILVER = null; const silver = function () { return SILVER || (SILVER = Object.assign(new THREE.MeshLambertMaterial({ color: 0xd9d2b8 }), { _shared: true })); };
  // morning and evening prayer
  const service = function () { const h = CBZ.citySunHour ? +CBZ.citySunHour() : 12; return h >= 9.5 && h < 11.5 || h >= 17.5 && h < 19; };
  function frame(P, a, v, y, w, h, da, dv) { const L = P.at(a, v, da, dv), r = w * 0.86, N = 5; L.box(0, 0.08, y - 0.14, w + 0.5, 0.14, 0.2, 0xd6cdb9); for (const e of [-1, 1]) { L.box(e * (w / 2 + 0.09), 0.05, y, 0.18, h - r, 0.12, 0xcdc4b0); for (let k = 0; k < N; k++) { const f = function (u) { const m = 1 - u, X = w / 2 + 0.09; return [m * m * X + 2 * m * u * X, h - r + 2 * m * u * r * 0.64 + u * u * (r + 0.1)]; }, p = f(k / N), q = f((k + 1) / N); L.beam(e * p[0], 0.05, y + p[1], e * q[0], 0.05, y + q[1], 0.18, 0.12, 0xcdc4b0); } } }
  function pane(P, B, F, px, a, v, y, w, h, da, dv) { return { px: px, x: F.X(a, v) + (F.X(da, dv) - F.X(0, 0)) * 0.012, y: B.fy + y + h / 2, z: F.Z(a, v) + (F.Z(da, dv) - F.Z(0, 0)) * 0.012, w: w, h: h, yaw: P.yaw(da, dv) }; }
  function rail(P, a0, a1, v, y) { const lo = min(a0, a1), hi = max(a0, a1), n = Math.round((hi - lo) / 0.42); P.box((lo + hi) / 2, v, y + 0.72, hi - lo, 0.07, 0.16, OAK); for (let i = 0; i <= n; i++) P.cyl(lo + (hi - lo) * i / n, v, y, 0.07, 0.72, OAK, { seg: 8 }); P.solid(lo, v - 0.08, hi, v + 0.08, y, y + 0.8); }
  function stall(P, a, v, da) { const y = 0.3; for (const q of [0, 1]) { const x = a - da * q * 0.95; P.box(x, v, y + q * 0.12, 0.44, 0.42, 2.8, 0x7a5636); P.box(x - da * 0.24, v, y + q * 0.12, 0.07, 1.05, 2.8, OAK); P.box(x + da * 0.48, v, y + q * 0.12, 0.05, 0.86, 2.8, OAK); P.beam(x + da * 0.44, v - 1.4, y + q * 0.12 + 0.88, x + da * 0.44, v + 1.4, y + q * 0.12 + 0.88, 0.04, 0.28, 0x7a5636); } P.solid(a - da * 1.3 - 0.0, v - 1.4, a + da * 0.55, v + 1.4, y, y + 0.9); }
  function pulpit(P, a, v) { P.cyl(a, v, 0, 0.5, 0.7, 0xc2b9a5, { seg: 8 }); P.cyl(a, v, 0.7, 1.16, 0.14, 0xd6cdb9, { seg: 8 }); for (let i = 0; i < 6; i++) { const t = -PI / 2 + (i - 2.5) * PI / 4 ; const x = a + Math.cos(t) * 0.52, z = v + Math.sin(t) * 0.52; P.cyl(x, z, 0.84, 0.1, 0.98, OAK, { seg: 6 }); } P.cyl(a, v - 0.06, 0.84, 1.02, 0.9, 0x7a5636, { seg: 8 }); P.cyl(a, v, 1.74, 1.18, 0.07, OAK, { seg: 8 }); P.beam(a - 0.2, v - 0.42, 1.98, a + 0.2, v - 0.42, 1.98, 0.03, 0.34, 0x7a2330); P.solid(a - 0.55, v - 0.55, a + 0.55, v + 0.55, 0, 1.85); }
  function lectern(P, a, v) { const L = P.at(a, v, 0, -1); L.cyl(0, 0, 0.3, 0.5, 0.06, C.brass, { seg: 12 }); L.cyl(0, 0, 0.36, 0.09, 0.74, C.brass, { seg: 10 }); L.cyl(0, 0, 1.0, 0.2, 0.18, C.brass, { seg: 10 }); L.beam(0, 0.14, 1.12, 0, -0.2, 1.3, 0.04, 0.56, C.brass); L.beam(0, 0.12, 1.16, 0, -0.17, 1.32, 0.04, 0.44, 0xf4efe0); L.solid(-0.25, -0.25, 0.25, 0.25, 0.3, 1.3); }
  function candles(P, B, F, sa, sv) {
    const n = 24, wax = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.026, 0.03, 0.14, 8), Object.assign(new THREE.MeshLambertMaterial({ color: 0xf6f0dc }), { _shared: true }), n), fl = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 6, 5), Object.assign(new THREE.MeshBasicMaterial({ color: 0xffcf7a }), { _shared: true }), n), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const k = (i * 7) % n, r = k % 3, a = sa - 0.14 + r * 0.17, v = sv + ((k / 3) | 0) * 0.18, y = B.fy + 0.875 + (2 - r) * 0.13; m.makeTranslation(F.X(a, v), y, F.Z(a, v)); wax.setMatrixAt(i, m); m.makeScale(1, 2.0, 1); m.setPosition(F.X(a, v), y + 0.1, F.Z(a, v)); fl.setMatrixAt(i, m); }
    wax.frustumCulled = fl.frustumCulled = false; fl.count = LIT.n; LIT.mesh = fl; B.own(wax); B.own(fl);
  }

  // ---- outside, what the shell's grammar cannot draw: the painted glass, the step, the lamps, the boards
  function after(lot, b, r, env) {
    masonry(b, r.side);
    const s = r.side, f = V.faceOf(b, s), G = glass(), depth = s < 2 ? b.d : b.w, list = [], out = [];
    if (G) {
      for (const q of [2, 3, 0, 1]) {
        if (q === s) { for (const e of [-1, 1]) out.push(V.boardOn(b, s, LAN(e > 0 ? 6 : 5), e * 4.75, 2.7 + 1.95, 0.17, 1.2, 3.9)); out.push(V.boardOn(b, s, ROSE, 0, 7.0, 1.0, 2.6, 2.6)); continue; }
        if ((q ^ 1) === s) { for (const e of [[-1.9, 4.6], [0, 5.6], [1.9, 4.6]]) out.push(V.boardOn(b, q, LAN(EAST(-e[0])), e[0], 2.6 + e[1] / 2, 0.17, 1.5, e[1])); continue; }
        const fl = V.faceOf(b, q), o = V.side[s]; BAYS.concat([0.765, 0.905]).forEach(function (u, i) { const c = (0.5 - u) * depth; const p = fl.at(0, LY + LH / 2, 0.17); if (s < 2) p.z = o[1] * c; else p.x = o[0] * c; out.push({ px: LAN(i + (q === 3 ? 3 : 0)), x: p.x, y: p.y, z: p.z, w: LW, h: LH, yaw: fl.yaw }); });
      }
      V.boards(b.group, G.outside, out, "church-glass");
    }
    const hz = s < 2, ax = function (t, y, n, w, h, d, col, arr) { const q = f.at(t, y, n); (arr || list).push([q.x, y, q.z, hz ? w : d, h, hz ? d : w, col]); };
    ax(0, 0.05, 1.7, 5.2, 0.1, 1.5, 0xa89d86);
    for (const e of [-1, 1]) { const c0 = f.at(e * 1.75, 0, 0), c1 = f.at(e * 2.7, 0, 0.97); V.solid(b, b.ox + c0.x, b.ox + c1.x, b.oz + c0.z, b.oz + c1.z, 0, 4.4); }
    // two lanterns on the porch piers, the parish board on the wall
    const glow = []; for (const e of [-1, 1]) { ax(e * 2.2, 3.0, 1.12, 0.06, 0.1, 0.34, DARK); ax(e * 2.2, 2.85, 1.28, 0.24, 0.36, 0.24, DARK); ax(e * 2.2, 2.85, 1.28, 0.18, 0.26, 0.26, 0xffd9a0, glow); }
    ax(-6.1, 1.5, 0.2, 1.1, 1.3, 0.1, OAK); V.boxes(b.group, list); V.boxes(b.group, glow, { glow: true });
    const S2 = V.sheet("church-board", 256, 320, function (c) { c.fillStyle = "#1f3a2c"; c.fillRect(0, 0, 256, 320); V.words(c, "ST BRENDAN", 14, 12, 228, 50, "#f0dfa8", "Georgia, serif"); V.words(c, "PARISH CHURCH", 14, 62, 228, 28, "#f0dfa8", "Georgia, serif"); c.fillStyle = "#f4efe0"; c.fillRect(20, 104, 216, 196); const L = ["Morning prayer 9.30", "Evensong 5.30", "Sunday mass 10.00", "Food bank  Thursday 2-4", "All welcome"]; for (let i = 0; i < 5; i++) V.words(c, L[i], 28, 112 + i * 36, 200, 30, "#22261f", "Georgia, serif", { weight: "normal" }); });
    V.boards(b.group, S2, [V.boardOn(b, s, [0, 0, 256, 320], -6.1, 1.5, 0.262, 1.0, 1.2)], "church-board");
    const heads = []; for (const e of [-1, 1]) { const q = f.at(e * 2.2, 2.85, 1.45); heads.push({ x: b.ox + q.x, y: 2.85, z: b.oz + q.z, s: 0.8, gy: 0.12, r: 3 }); } V.lamps(env.root, heads);
    lot.building.rope = { x: b.ox, z: b.oz };
  }
  // the bell: a strike with the partials of a cast bell (hum, prime, minor third, fifth, octave)
  let tolls = 0, gap = 0;
  function strike() {
    const X = CBZ.getAudioCtx && CBZ.getAudioCtx(), bus = CBZ.audioSfxBus && CBZ.audioSfxBus(); if (!X || !bus || X.state !== "running") return;
    const l = V.lotOf("church"), p = CBZ.player && CBZ.player.pos, d = l && p ? Math.hypot(p.x - l.cx, p.z - l.cz) : 0, vol = 0.16 / (1 + d / 40), t0 = X.currentTime;
    for (const q of [[0.5, 0.7, 5], [1, 1, 3.6], [1.19, 0.6, 2.6], [1.5, 0.35, 2], [2, 0.6, 1.8], [2.74, 0.2, 0.9], [4.1, 0.12, 0.4]]) { const o = X.createOscillator(), g = X.createGain(); o.frequency.value = 262 * q[0]; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol * q[1], t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t0 + q[2]); o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + q[2] + 0.05); }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(99.66, function (dt) { if (tolls <= 0) return; gap -= dt; if (gap <= 0) { gap = 2.2; tolls--; strike(); } });
  V.zone({ id: "zone-bellrope", kind: "bellrope", label: "Bell rope", prio: 12,
    find: function (px, pz, py) { const l = V.lotOf("church"), pl = l && l.building._civicRoom; if (!pl || tolls > 0 || py > 1.4) return null; const F = pl.F, x = l.cx + F.X(2.0, 1.1), z = l.cz + F.Z(2.0, 1.1); return Math.hypot(px - x, pz - z) < 1.3 ? { x: x, z: z } : null; },
    options: [{ id: "bell-ring", slot: "e", label: "Ring", onSelect: function () { tolls = 6; gap = 0.5; if (CBZ.sfx) CBZ.sfx("cloth"); } }] });

  V.add("church", {
    name: "St Brendan's Church", sign: 0x7a2330, w: 15, d: 28, storeys: 1, color: STONE, keeper: "Verger", civic: true, wear: 0x23262c,
    items: { "Silver Chalice": { value: 1800, tag: "valuable" } }, hours: [7, 21], till: 0, trade: { cat: "service", cls: "civic" },
    icon: { c: "#cdbb8a", r: 58, n: "Church", g: function (g) { g.fillRect(-1.1, -9, 2.2, 7); g.fillRect(-3.4, -7, 6.8, 2); g.beginPath(); g.moveTo(-7, 8); g.lineTo(-7, 1); g.lineTo(0, -3.4); g.lineTo(7, 1); g.lineTo(7, 8); g.lineTo(1.6, 8); g.lineTo(1.6, 4); g.lineTo(-1.6, 4); g.lineTo(-1.6, 8); g.fill(); } },
    shell: function () { return { fh: 9.0, dress: { style: "parishchurch" }, stairs: false }; },
    make: make, build: build, after: after,
    ask: function (v, lot, add) {
      add("candle", "Light a candle $1", function (vv) { if (!V.pay(vv, 1, "A dollar, if you have it.")) return; LIT.n = min(24, LIT.n + 1); if (LIT.mesh) LIT.mesh.count = LIT.n; V.say(vv, ["On the stand by the wall.", "I'll light it with you.", "Say their name if you like."][LIT.n % 3]); });
      add("alms", "Give $100", function (vv) { if (!V.pay(vv, 100, "Keep it. You need it more.")) return; const g = CBZ.game, d = CBZ.dayTime ? Math.floor(CBZ.dayTime()) : 0; if (g._almsDay !== d) { g._almsDay = d; if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(1); } V.say(vv, "That's Thursday's food bank paid for. Bless you."); });
    },
  });
})();
