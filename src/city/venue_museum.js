/* ============================================================
   city/venue_museum.js: THE STRAIT MUSEUM OF ART, 1911.

   Outside: a limestone box without windows (paintings want no sun), niches
   with statues where a house would have them, a portico of six fluted Ionic
   columns under a pediment, a glazed lantern on the roof, two banners.
   Inside: the sculpture hall under the lantern with the ticket desk; the
   picture gallery on one side, the antiquities on the other; the last room
   hangs one picture by itself, with a rope before it and a guard beside it.
   It pays to rob: the picture, the torc in its case, the jade figure. The
   bell goes, the guards are armed, and the frame stays empty some days.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, V = CBZ && CBZ.cityVenues, CR = CBZ && CBZ.civicRooms;
  if (!V || !CR || !CBZ.registerFacade) return;
  const THREE = window.THREE, K = CR.kit, T = K.T, C = K.C, min = Math.min, max = Math.max, PI = Math.PI;
  const LIME = 0xd2c9b6, LIME2 = 0xc0b69f, LIME3 = 0xe4dccb, BRONZE = 0x4f6b5c, GILT = 0xb98d3e, WAL = 0x4a3222;

  // ---- the pictures: twelve to a sheet, each painted by a small seeded hand ----------
  function pictures() {
    return V.sheet("museum-art", 1024, 1024, function (c) {
      let S = 7; const r = function () { S = (S * 1103515245 + 12345) & 0x7fffffff; return S / 0x7fffffff; };
      const cell = function (i, f) { const x = (i % 4) * 256, y = ((i / 4) | 0) * 256; c.save(); c.beginPath(); c.rect(x, y, 256, 256); c.clip(); c.translate(x, y); f(); // the varnish and the weave
        c.globalAlpha = 0.05; c.fillStyle = "#000"; for (let k = 0; k < 256; k += 3) { c.fillRect(k, 0, 1, 256); c.fillRect(0, k, 256, 1); } c.restore(); };
      const wash = function (a, b, y0, y1) { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, y0, 256, y1 - y0); };
      const dab = function (n, x0, x1, y0, y1, w, h, cols, al) { for (let i = 0; i < n; i++) { c.globalAlpha = al * (0.5 + r() * 0.5); c.fillStyle = cols[(r() * cols.length) | 0]; c.beginPath(); c.ellipse(x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), w * (0.5 + r()), h * (0.5 + r()), r() * 0.5 - 0.25, 0, 7); c.fill(); } c.globalAlpha = 1; };
      const portrait = function (bg, coat, hair, skin, ruff) { wash(bg, "#0c0a09", 0, 256); dab(60, 0, 256, 0, 256, 40, 26, [bg, "#1a1411"], 0.18); c.fillStyle = coat; c.beginPath(); c.moveTo(20, 256); c.quadraticCurveTo(40, 150, 104, 142); c.lineTo(152, 142); c.quadraticCurveTo(220, 150, 238, 256); c.fill(); dab(50, 50, 210, 160, 256, 14, 26, [coat, "#000", "#8a7a5a"], 0.16); if (ruff) { c.fillStyle = "#e8e2d2"; c.beginPath(); c.ellipse(128, 146, 48, 14, 0, 0, 7); c.fill(); c.strokeStyle = "rgba(90,80,70,.5)"; for (let k = -44; k < 46; k += 7) { c.beginPath(); c.moveTo(128 + k * 0.5, 138); c.lineTo(128 + k, 154); c.stroke(); } }
        c.fillStyle = skin; c.fillRect(112, 118, 32, 28); c.beginPath(); c.ellipse(128, 94, 31, 40, 0, 0, 7); c.fill(); const g = c.createRadialGradient(116, 84, 6, 130, 96, 44); g.addColorStop(0, "rgba(255,235,205,.45)"); g.addColorStop(1, "rgba(40,18,8,.55)"); c.fillStyle = g; c.beginPath(); c.ellipse(128, 94, 31, 40, 0, 0, 7); c.fill(); c.fillStyle = hair; c.beginPath(); c.ellipse(128, 66, 36, 24, 0, PI, 0); c.fill(); c.fillRect(92, 64, 11, 40); c.fillRect(153, 64, 11, 40);
        c.fillStyle = "#1c120c"; for (const e of [-12, 12]) { c.beginPath(); c.ellipse(128 + e, 90, 4.4, 2.6, 0, 0, 7); c.fill(); c.fillRect(122 + e, 81, 12, 1.8); } c.fillStyle = "rgba(90,40,24,.6)"; c.fillRect(126, 92, 3, 14); c.fillStyle = "#8a3a30"; c.fillRect(119, 114, 18, 3.4); };
      // 0 a harbour at dusk · 1, 2 portraits · 3 a still life · 4 mountains · 5 a storm · 6 a portrait · 7 an interior
      cell(0, function () { wash("#30406a", "#e8a45a", 0, 140); c.fillStyle = "#ffe2a0"; c.beginPath(); c.arc(168, 122, 17, 0, 7); c.fill(); wash("#9a6a52", "#1c2438", 140, 256); dab(160, 0, 256, 142, 256, 17, 2, ["#ffcf8a", "#23304c", "#c47c50"], 0.5); for (const q of [[52, 150, 1], [106, 144, 0.7], [204, 156, 1.2]]) { c.fillStyle = "#14141c"; c.fillRect(q[0] - 24 * q[2], q[1], 48 * q[2], 7 * q[2]); c.fillRect(q[0] - 1, q[1] - 70 * q[2], 2.4, 70 * q[2]); c.fillStyle = "#d9b98a"; c.beginPath(); c.moveTo(q[0] + 3, q[1] - 66 * q[2]); c.lineTo(q[0] + 28 * q[2], q[1] - 6); c.lineTo(q[0] + 3, q[1] - 6); c.fill(); } });
      cell(1, function () { portrait("#3a2c1e", "#1a1a22", "#3a2416", "#d9a884", true); }); cell(2, function () { portrait("#22342e", "#6a1f24", "#8a6a3a", "#e2b896", false); });
      cell(3, function () { wash("#2a2018", "#120d0a", 0, 170); wash("#5a3c26", "#3a2618", 170, 256); c.fillStyle = "#e6dccb"; c.beginPath(); c.moveTo(70, 180); c.lineTo(210, 172); c.lineTo(236, 256); c.lineTo(110, 256); c.fill(); for (const q of [[96, 168, 24, "#b8451e"], [138, 162, 27, "#c98a2a"], [178, 172, 22, "#7f9a34"], [118, 190, 20, "#a82a2a"]]) { const g = c.createRadialGradient(q[0] - 8, q[1] - 9, 2, q[0], q[1], q[2]); g.addColorStop(0, "#ffe6b0"); g.addColorStop(0.3, q[3]); g.addColorStop(1, "#1c0c06"); c.fillStyle = g; c.beginPath(); c.arc(q[0], q[1], q[2], 0, 7); c.fill(); } c.fillStyle = "#3d5a52"; c.beginPath(); c.ellipse(44, 150, 22, 44, 0, 0, 7); c.fill(); c.fillRect(36, 70, 16, 50); c.fillStyle = "rgba(255,255,255,.4)"; c.fillRect(33, 128, 4, 40); });
      cell(4, function () { wash("#a9c0d8", "#f0dcc0", 0, 130); for (let j = 0; j < 4; j++) { c.fillStyle = ["#8f9fb8", "#66788f", "#46594e", "#2f3f2a"][j]; c.beginPath(); c.moveTo(0, 256); let y = 90 + j * 30; for (let x = 0; x <= 256; x += 16) { c.lineTo(x, y + Math.sin(x * 0.04 + j * 2) * 26 + r() * 10); } c.lineTo(256, 256); c.fill(); } dab(120, 0, 256, 190, 256, 8, 12, ["#2a3a22", "#54683a", "#8a8a4a"], 0.6); });
      cell(5, function () { wash("#1d2630", "#6b7a80", 0, 130); dab(90, 0, 256, 0, 120, 46, 14, ["#3a4852", "#8a979a", "#12181e"], 0.3); wash("#33505a", "#0e1c22", 130, 256); for (let j = 0; j < 7; j++) { c.strokeStyle = "rgba(226,236,232,.6)"; c.lineWidth = 3; c.beginPath(); for (let x = 0; x <= 256; x += 8) c.lineTo(x, 142 + j * 17 + Math.sin(x * 0.06 + j * 1.7) * 9); c.stroke(); } c.save(); c.translate(140, 140); c.rotate(-0.3); c.fillStyle = "#1a120c"; c.fillRect(-34, 0, 68, 12); c.fillRect(-2, -64, 4, 64); c.fillStyle = "#d8d0bc"; c.fillRect(2, -56, 28, 34); c.restore(); });
      cell(6, function () { portrait("#4a3a4a", "#23385a", "#d8d2c4", "#dcb090", true); });
      cell(7, function () { wash("#b9ab8c", "#8f7f60", 0, 180); wash("#6a4a30", "#3c2818", 180, 256); c.fillStyle = "#e8eef0"; c.fillRect(24, 34, 70, 100); c.strokeStyle = "#5a4630"; c.lineWidth = 5; c.strokeRect(24, 34, 70, 100); c.beginPath(); c.moveTo(59, 34); c.lineTo(59, 134); c.moveTo(24, 84); c.lineTo(94, 84); c.stroke(); c.fillStyle = "rgba(255,246,214,.3)"; c.beginPath(); c.moveTo(94, 40); c.lineTo(230, 200); c.lineTo(120, 230); c.lineTo(94, 134); c.fill(); c.fillStyle = "#29436a"; c.beginPath(); c.moveTo(150, 230); c.lineTo(164, 130); c.lineTo(196, 130); c.lineTo(216, 230); c.fill(); c.fillStyle = "#e2b896"; c.beginPath(); c.arc(180, 112, 15, 0, 7); c.fill(); c.fillStyle = "#e8d9a4"; c.beginPath(); c.arc(181, 106, 17, PI, 0); c.fill(); });
      // 8..10 the moderns, 11 the one with the rope: a gold field, a dark sun
      cell(8, function () { c.fillStyle = "#e9e2d0"; c.fillRect(0, 0, 256, 256); const q = [[0, 0, 90, 110, "#c5301f"], [96, 0, 160, 50, "#ece6d6"], [96, 56, 98, 120, "#e6b422"], [200, 56, 56, 200, "#1f3f8a"], [0, 116, 90, 60, "#ece6d6"], [0, 182, 194, 74, "#d9d2c0"]]; for (const b of q) { c.fillStyle = b[4]; c.fillRect(b[0], b[1], b[2], b[3]); } c.fillStyle = "#14120f"; for (const b of [[90, 0, 6, 256], [0, 110, 90, 6], [90, 50, 166, 6], [194, 50, 6, 206], [0, 176, 194, 6]]) c.fillRect(b[0], b[1], b[2], b[3]); });
      cell(9, function () { wash("#7a1f1a", "#5a1412", 0, 124); wash("#2a1210", "#2a1210", 124, 134); wash("#c9541f", "#a83a16", 134, 256); dab(80, 0, 256, 0, 256, 40, 8, ["#e87a3a", "#4a0f0c"], 0.12); });
      cell(10, function () { c.fillStyle = "#ece7da"; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 90; i++) { c.strokeStyle = ["#16161a", "#16161a", "#a8a294", "#c5301f", "#2a5f8a"][(r() * 5) | 0]; c.lineWidth = 0.8 + r() * 4; c.globalAlpha = 0.8; let x = r() * 256, y = r() * 256; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 4; k++) { const a = r() * 260, b = r() * 260; c.quadraticCurveTo(a, b, (x + a) / 2, (y + b) / 2); } c.stroke(); } c.globalAlpha = 1; });
      cell(11, function () { wash("#c99a3a", "#8f6420", 0, 256); dab(420, 0, 256, 0, 256, 5, 5, ["#f2cf6a", "#a8782a", "#ffe9a8", "#7a5216"], 0.55); const g = c.createRadialGradient(128, 104, 8, 128, 104, 70); g.addColorStop(0, "#0a1430"); g.addColorStop(0.7, "#1a2c5a"); g.addColorStop(1, "#5a2a1c"); c.fillStyle = g; c.beginPath(); c.arc(128, 104, 66, 0, 7); c.fill(); for (let i = 0; i < 24; i++) { const a = i * PI / 12; c.strokeStyle = i % 2 ? "#7a1f1a" : "#f6e2a0"; c.lineWidth = 3; c.beginPath(); c.moveTo(128 + Math.cos(a) * 72, 104 + Math.sin(a) * 72); c.lineTo(128 + Math.cos(a) * (92 + (i % 3) * 10), 104 + Math.sin(a) * (92 + (i % 3) * 10)); c.stroke(); } c.fillStyle = "#14203e"; c.beginPath(); c.moveTo(70, 256); c.lineTo(112, 176); c.lineTo(144, 176); c.lineTo(186, 256); c.fill(); dab(60, 80, 176, 190, 256, 6, 6, ["#c5301f", "#f2cf6a", "#2a5f8a"], 0.8); });
    });
  }
  /* THE CITY'S PICTURES, for whoever hangs one (the state rooms, city/interior_programs.js statePainting): the sheet as a
     decal, and of picture i the part that fits a frame w by h without squeezing anybody's face */
  CBZ.cityPictures = {
    faces: [1, 2, 6], views: [0, 4, 5],
    id: function () { const p = pictures(); return p && CBZ.fitoutDecalTex && CBZ.fitoutDecalTex("pictures", p.tex) ? "pictures" : null; },
    uv: function (i, w, h) { const a = w / h, x = (i % 4) / 4, y = 1 - ((i / 4) | 0) / 4, u = 0.25 * min(1, a), v = 0.25 * min(1, 1 / a), top = i === 1 || i === 2 || i === 6 ? 0.1 : 0.5; return [x + (0.25 - u) / 2, y - v - (0.25 - v) * top, x + (0.25 + u) / 2, y - (0.25 - v) * top]; },
  };
  function words2() {
    return V.sheet("museum-words", 512, 512, function (c) {
      c.fillStyle = "#cfc6b2"; c.fillRect(0, 0, 512, 64); V.words(c, "STRAIT MUSEUM OF ART", 10, 4, 492, 56, "#3a3428", "Georgia, serif");
      for (let i = 0; i < 2; i++) { c.fillStyle = i ? "#17304a" : "#8a2430"; c.fillRect(i * 100, 64, 96, 320); const t = i ? ["LINE", "AND", "FIRE"] : ["THE", "DARK", "SUN"]; for (let k = 0; k < 3; k++) V.words(c, t[k], i * 100 + 6, 84 + k * 46, 84, 42, "#f6e8c0", "Georgia, serif"); c.fillStyle = "#e0a93a"; c.beginPath(); c.arc(i * 100 + 48, 280, 34, 0, 7); c.fill(); c.fillStyle = i ? "#17304a" : "#1a2c5a"; c.beginPath(); c.arc(i * 100 + 48, 280, 24, 0, 7); c.fill(); V.words(c, i ? "to spring" : "one room", i * 100 + 6, 336, 84, 24, "#f6e8c0", "Arial", { weight: "normal" }); }
      c.fillStyle = "#22262c"; c.fillRect(210, 70, 300, 130); V.words(c, "ADMISSION $12", 220, 78, 280, 44, "#f4efe0", "Georgia, serif"); V.words(c, "Pictures  left    Antiquities  right", 220, 124, 280, 28, "#cfc6b2", "Georgia, serif", { weight: "normal" }); V.words(c, "The Dark Sun  straight on", 220, 158, 280, 28, "#e0a93a", "Georgia, serif", { weight: "normal" });
      c.fillStyle = "#f4f1e8"; c.fillRect(210, 210, 90, 60); c.fillStyle = "#55524a"; for (let i = 0; i < 5; i++) c.fillRect(218, 220 + i * 9, i === 0 ? 50 : 72 - (i % 2) * 14, i === 0 ? 4 : 2);
    });
  }

  CBZ.registerFacade("beauxmuseum", {
    label: "Beaux-Arts Museum", structure: "masonry", crownsRoof: true, minStoreys: 99, window: "sash", ownDoor: true,
    build: function (ctx, F) {
      const top = ctx.rTop, par = top + max(1.1, (ctx.pp || 0.8) + 0.3), s = ctx.doorSide, S = 0.08; ctx.__blind = { 0: 1, 1: 1, 2: 1, 3: 1 };
      const hole = [{ t0: -1.6, t1: 1.6, y0: 0, y1: 3.3 }];
      for (const f of F.faces(ctx)) {
        const way = V.backHoles(ctx, f); F.cladAround(ctx, f, 0, par, f.s === s ? hole : way, S, LIME);
        // rusticated base: courses with sunk joints; the wall above in one plane with pilasters
        const runs = f.s === s ? [[-f.span / 2, -1.75], [1.75, f.span / 2]] : way.length ? [[-f.span / 2, way[0].t0 - 0.05], [way[0].t1 + 0.05, f.span / 2]] : [[-f.span / 2, f.span / 2]];
        for (const q of runs) { const c = (q[0] + q[1]) / 2, l = q[1] - q[0]; F.box(ctx, f, c, 0.3, l + 0.1, 0.6, S + 0.2, LIME2); for (let i = 0; i < 3; i++) F.box(ctx, f, c, 0.86 + i * 0.5, l + 0.02, 0.44, S + 0.09, i % 2 ? LIME : LIME3); F.box(ctx, f, c, 2.18, l + 0.08, 0.16, S + 0.18, LIME3); }
        const n = max(4, Math.round(f.span / 3.7)), L = F.bayLines(f, n, 0.55), y1 = top - 1.25;
        for (const t of L) { if (f.s === s && Math.abs(t) < 8.4) continue; F.rib(ctx, f, t, 2.26, y1, 0.72, S + 0.16, LIME3); F.box(ctx, f, t, 2.4, 0.9, 0.28, S + 0.24, LIME3); F.box(ctx, f, t, y1 - 0.16, 0.94, 0.32, S + 0.26, LIME3); }
        for (const b of F.bays(f, n, 0.55)) { if (f.s === s && Math.abs(b.t) < 8.4) continue; const w = min(1.7, b.w - 1.3); F.box(ctx, f, b.t, 4.0, w, 2.7, S + 0.02, 0x9a917c); F.surround(ctx, f, b.t, 2.65, 5.35, w, 0.2, S + 0.12, LIME3); F.box(ctx, f, b.t, 5.72, w + 0.7, 0.2, S + 0.3, LIME3); F.box(ctx, f, b.t, 2.55, w + 0.5, 0.16, S + 0.26, LIME3);
          F.box(ctx, f, b.t, 2.8, 0.7, 0.34, S + 0.2, LIME2); }
        // the order's entablature round the whole box: architrave, frieze, dentils, cornice, blocking course
        F.box(ctx, f, 0, y1 + 0.2, f.span + 0.3, 0.4, S + 0.2, LIME3); F.box(ctx, f, 0, y1 + 0.62, f.span + 0.24, 0.44, S + 0.14, LIME); const m = Math.floor(f.span / 0.42); for (let i = 0; i < m; i++) F.box(ctx, f, -f.span / 2 + (i + 0.5) * f.span / m, y1 + 0.93, 0.2, 0.18, S + 0.34, LIME3); F.box(ctx, f, 0, y1 + 1.12, f.span + 0.8, 0.2, S + 0.5, LIME3); F.box(ctx, f, 0, y1 + 1.28, f.span + 0.9, 0.12, S + 0.58, LIME3);
        F.box(ctx, f, 0, par + 0.02, f.span + 0.3, 0.18, S + 0.14, LIME3);
      }
      F.corners(ctx, par / 2, par, 0.5, S + 0.02, LIME);
      V.backHood(ctx, F, F.face(ctx, s ^ 1), S + 0.1, LIME3);
    },
  });

  // ---- the plan: a = along the front, v = in from the door
  const WAY = 6.7;                                                               // the way out at the back of the antiquities, across from the street door
  function make(b, kind, F) {
    if (F.Ti < 13 || F.Bi < 15 || F.stair) return null;
    const Q = { Ti: F.Ti, Bi: F.Bi, w0: F.wt, floors: [], hall: 4.8, back: 8.6 };
    Q.counter = { a: 2.75, v: 1.9, len: 0.7, deep: 2.4 }; Q.clerk = { a: 3.7, v: 1.7, da: -1, dv: 0 }; return Q;
  }
  function own(B, geo, color, x, y, z, yaw, glow) { const m = new THREE.Mesh(geo, tone(color, glow)); m.position.set(x, y, z); m.rotation.y = yaw || 0; m.castShadow = false; return m; }
  const TONES = {}; function tone(c, glow) { return TONES[c] || (TONES[c] = Object.assign(new THREE.MeshLambertMaterial({ color: c }), { _shared: true })); }
  function build(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, w0 = Q.w0, H = P.H, ART = pictures(), WD = words2(), hl = Q.hall, bv = Q.back, art = [], wd = [];
    const RED = 0x7a3236, GRN = 0x4f6354, BLU = 0x2f3d52, PALE = 0xe9e4d8;
    // ---- floors, ceilings, the walls between the rooms with their cased openings
    P.plane(-hl, w0, hl, bv, "tile", 0xe6e0d2); for (const e of [-1, 1]) P.plane(e < 0 ? -Ti : hl, w0, e < 0 ? -hl : Ti, Bi, "wood", 0xb98d5c); P.plane(-hl, bv, hl, Bi, "wood", 0x8a6440);
    P.ceiling(-Ti, w0, Ti, Bi, 0xf2efe6); const HI = { h: H, tint: PALE };
    P.wallV(-hl, w0, Bi, [{ c: 5.2, w: 2.4, h: 3.2 }, { c: 13.0, w: 1.8, h: 2.8 }], HI); P.wallV(hl, w0, Bi, [{ c: 5.2, w: 2.4, h: 3.2 }, { c: 13.0, w: 1.8, h: 2.8 }], HI); P.wallA(bv, -hl, hl, [{ c: 0, w: 2.6, h: 3.4 }], HI);
    // the gallery walls' cloth, a skirting and a picture rail
    const cloth = function (a, v, len, da, dv, col, gaps) { const L = P.at(a, v, da, dv); let x = -len / 2; for (const g of (gaps || []).concat([[len / 2, 0]])) { const x1 = g[0] - g[1] / 2; if (x1 - x > 0.05) { L.box((x + x1) / 2, 0.012, 0.18, x1 - x, 4.6, 0.02, col); L.box((x + x1) / 2, 0.03, 0, x1 - x, 0.18, 0.05, WAL); L.box((x + x1) / 2, 0.03, 4.78, x1 - x, 0.08, 0.05, GILT); } x = g[0] + g[1] / 2; } };
    const wl = Ti - hl - T / 2, wc = (Ti + hl + T / 2) / 2, vm = (w0 + Bi) / 2, D = Bi - w0;
    for (const e of [-1, 1]) { const col = e < 0 ? RED : GRN; cloth(e * Ti, vm, D, -e, 0, col); cloth(e * wc, w0, wl, 0, 1, col); cloth(e * wc, Bi, wl, 0, -1, col, e > 0 ? [[wc - WAY, 1.96]] : null); const s = e; cloth(e * (hl + T / 2), vm, D, e, 0, col, e > 0 ? [[-(5.2 - vm), 2.7], [-(13 - vm), 2.1]].map(function (q) { return [q[0], q[1]]; }).sort(function (x, y) { return x[0] - y[0]; }) : [[5.2 - vm, 2.7], [13 - vm, 2.1]]); void s; }
    cloth(0, Bi, 2 * hl - T, 0, -1, BLU); cloth(-hl + T / 2, (bv + Bi) / 2, Bi - bv - T, 1, 0, BLU, [[-(13 - (bv + Bi) / 2), 2.1]]); cloth(hl - T / 2, (bv + Bi) / 2, Bi - bv - T, -1, 0, BLU, [[13 - (bv + Bi) / 2, 2.1]]);
    { const L = P.at(WAY, Bi, 0, -1); L.box(0, 0.012, 2.5, 1.96, 2.28, 0.02, GRN); L.box(0, 0.03, 4.78, 1.96, 0.08, 0.05, GILT); L.box(0, 0.03, 2.15, 2.0, 0.35, 0.06, WAL); for (const e of [-1, 1]) L.box(e * 0.91, 0.03, 0, 0.18, 2.15, 0.06, WAL); }
    // laylights: a glazed panel over each room, its bars, the light under it
    const lay = function (a0, a1, v0, v1) { const a = (a0 + a1) / 2, v = (v0 + v1) / 2; P.box(a, v, H - 0.06, a1 - a0, 0.05, v1 - v0, 0xfaf6ea, { glow: true }); for (const q of [[a0, 0], [a1, 0]]) P.box(q[0], v, H - 0.16, 0.16, 0.16, v1 - v0 + 0.16, 0xe4dccb); for (const q of [v0, v1]) P.box(a, q, H - 0.16, a1 - a0, 0.16, 0.16, 0xe4dccb); const n = Math.round((a1 - a0) / 0.9), m = Math.round((v1 - v0) / 0.9); for (let i = 1; i < n; i++) P.box(a0 + (a1 - a0) * i / n, v, H - 0.1, 0.05, 0.05, v1 - v0, 0x8a8578); for (let i = 1; i < m; i++) P.box(a, v0 + (v1 - v0) * i / m, H - 0.1, a1 - a0, 0.05, 0.05, 0x8a8578); };
    for (const e of [-1, 1]) { lay(e * wc - 2.7, e * wc + 2.7, 2.2, Bi - 2.2); for (const v of [3.6, 8.4, 13.2]) P.light(e * wc, v, { kind: "none", y: B.fy + H - 0.6, r: 8, i: 0.62, color: 0xfff6e4 }); }
    lay(-2.4, 2.4, 1.6, bv - 1.2); P.light(0, 4.4, { kind: "none", y: B.fy + H - 0.6, r: 8, i: 0.7, color: 0xfff6e4 }); lay(-1.8, 1.8, bv + 1.6, Bi - 2.4); P.light(0, 12.4, { kind: "none", y: B.fy + H - 0.8, r: 6, i: 0.5, color: 0xfff0d0 });
    // ---- the hall: engaged columns, the bronze on its drum, the desk, a bench
    for (const e of [-1, 1]) for (const v of [2.4, bv - 0.55]) { P.box(e * (hl - 0.36), v, 0, 0.72, 0.3, 0.72, 0xcfc6b2); P.cyl(e * (hl - 0.36), v, 0.3, 0.5, 4.2, 0xe0d8c6, { seg: 14 }); P.box(e * (hl - 0.36), v, 4.5, 0.74, 0.22, 0.74, 0xe9e2d2); P.box(e * (hl - 0.36), v, 4.72, 0.6, H - 4.72, 0.6, PALE); P.solid(e * (hl - 0.36) - 0.33, v - 0.33, e * (hl - 0.36) + 0.33, v + 0.33, 0, 4.5); }
    P.cyl(0, 5.2, 0, 1.7, 0.16, 0xa79d88, { seg: 24 }); P.cyl(0, 5.2, 0.16, 1.3, 0.8, 0xcfc6b2, { seg: 24 }); P.cyl(0, 5.2, 0.96, 1.44, 0.1, 0xe0d8c6, { seg: 24 }); P.solid(-0.7, 4.5, 0.7, 5.9, 0, 3.4); runner(P, F, B, 0, 5.2, 1.08); const HEADS = [];
    { const L = P.at(2.75, 1.9, -1, 0); L.box(0, 0, 0, 2.4, 1.02, 0.6, 0x6b4a2e); L.box(0, 0.05, 1.02, 2.5, 0.05, 0.74, 0xe4dccb); for (let i = 0; i < 4; i++) L.box(-0.9 + i * 0.6, 0.31, 0.14, 0.5, 0.74, 0.02, 0x7d5836); L.box(0.7, -0.05, 1.07, 0.34, 0.1, 0.3, 0x23262c); L.box(0.7, -0.1, 1.2, 0.34, 0.22, 0.04, 0x23262c); for (let i = 0; i < 3; i++) L.box(-0.8 + i * 0.24, 0.12, 1.07, 0.2, 0.05, 0.14, [0x8a2430, 0x17304a, 0xe0a93a][i]); L.solid(-1.2, -0.3, 1.2, 0.36, 0, 1.08); }
    if (CBZ.cityRegisterPoint) { const x = F.X(2.7, 1.2), z = F.Z(2.7, 1.2); CBZ.cityRegisterPoint(B.ox + x, B.fy + 1.12, B.oz + z, F.X(4, 1.2) - x, F.Z(4, 1.2) - z, { width: 0.34, height: 0.1, depth: 0.3 }); }
    if (WD) wd.push(bd(P, B, F, [210, 70, 300, 130], -hl + T / 2 + 0.03, 2.9 - 1.0, 2.2, 1.9, 0.82, 1, 0)); P.box(-hl + T / 2 + 0.012, 1.9, 1.74, 0.02, 0.92, 2.0, WAL);
    P.furn("bench", -3.9, 7.0, 1, 0, { len: 1.8 });
    // ---- the picture gallery: a frame a picture, its lamp, its label
    const hang = function (i, a, v, y, w, h, da, dv, plain) { const L = P.at(a, v, da, dv), f = plain ? 0.05 : 0.13, col = plain ? 0x2a2622 : GILT; for (const q of [[0, y + h / 2 + f / 2, w + 2 * f, f], [0, y - h / 2 - f / 2, w + 2 * f, f]]) L.box(q[0], 0.06, q[1] - q[3] / 2, q[2], q[3], 0.1, col); for (const e of [-1, 1]) L.box(e * (w / 2 + f / 2), 0.06, y - h / 2, f, h, 0.1, col); if (!plain) { for (const e of [-1, 1]) for (const g of [-1, 1]) L.box(e * (w / 2 + f / 2), 0.075, y + g * (h / 2 + f / 2) - 0.1, 0.2, 0.2, 0.13, 0xd2a94e); L.box(0, 0.2, y + h / 2 + 0.26, min(0.8, w * 0.6), 0.05, 0.07, 0x8a6a2e); L.box(0, 0.1, y + h / 2 + 0.24, 0.03, 0.03, 0.2, 0x8a6a2e); }
      L.box(0, 0.03, y - h / 2, w, h, 0.03, 0x1c1a18); art.push(bd(P, B, F, [(i % 4) * 256, ((i / 4) | 0) * 256, 256, 256], L.a(0, 0.08), L.v(0, 0.08), y, w, h, da, dv)); wd.push(bd(P, B, F, [210, 210, 90, 60], L.a(w / 2 + 0.34, 0.03), L.v(w / 2 + 0.34, 0.03), 1.35, 0.18, 0.12, da, dv)); };
    const xw = -Ti + 0.035; [[0, 2.9, 2.2, 1.5], [1, 5.9, 1.05, 1.3], [4, 8.6, 2.3, 1.6], [2, 11.3, 1.05, 1.3], [5, 14.2, 2.1, 1.5]].forEach(function (q) { hang(q[0], xw, q[1], 1.95, q[2], q[3], 1, 0); });
    hang(3, -wc - 1.4, w0 + 0.035, 1.9, 1.3, 1.1, 0, 1); hang(7, -wc + 1.6, w0 + 0.035, 1.9, 1.3, 1.2, 0, 1); hang(9, -wc - 1.9, Bi - 0.035, 2.05, 1.9, 2.2, 0, -1, true); hang(8, -wc + 1.7, Bi - 0.035, 1.95, 1.7, 1.7, 0, -1, true); hang(10, -hl - T / 2 - 0.035, 9.1, 2.0, 2.7, 1.9, -1, 0, true); hang(6, -hl - T / 2 - 0.035, 2.2, 1.9, 1.0, 1.25, -1, 0);
    for (const v of [5.6, 11.0]) { P.box(-wc, v, 0.38, 1.9, 0.12, 0.62, 0x3a2622); P.box(-wc, v, 0, 1.6, 0.38, 0.1, WAL); P.box(-wc, v, 0.02, 0.1, 0.3, 0.5, WAL); P.solid(-wc - 0.95, v - 0.31, -wc + 0.95, v + 0.31, 0, 0.5); for (const e of [-0.5, 0.5]) P.at(-wc + e, v, -1, 0).seat(0, 0, 0, 1, "bench", 0.5); }
    // ---- the antiquities: vases and heads on plinths, the armour, the cases down the middle
    const plinth = function (a, v, h, w) { P.box(a, v, 0, w, h, w, 0xe9e4d8); P.box(a, v, 0, w + 0.08, 0.1, w + 0.08, 0xd2cabb); P.solid(a - w / 2, v - w / 2, a + w / 2, v + w / 2, 0, h + 0.7); };
    const ex = Ti - 0.62; [2.2, 5.0, 11.0, 14.2].forEach(function (v, i) { plinth(ex, v, 1.05, 0.56); vase(HEADS, F, B, ex, v, 1.05, i); }); for (const v of [3.6, 9.4]) { plinth(ex, v, 1.25, 0.46); bust(HEADS, F, B, ex, v, 1.25, -1, 0, v > 5); } armour(HEADS, P, F, B, ex, 7.2, 0); armour(HEADS, P, F, B, ex, 12.6, 1); B.own(V.boxes(null, HEADS, { name: "museum-heads", shadow: false }));
    [[wc - 0.4, 4.0], [wc - 0.4, 8.2], [wc - 0.4, 12.4]].forEach(function (q, i) { const a = q[0], v = q[1]; P.box(a, v, 0, 1.0, 0.92, 1.7, WAL); P.box(a, v, 0.92, 0.94, 0.03, 1.64, i === 1 ? 0x23262c : 0x6a2430); for (const x of [-0.49, 0.49]) for (const z of [-0.84, 0.84]) P.box(a + x, v + z, 0.92, 0.03, 0.62, 0.03, C.brass); P.box(a, v, 1.54, 1.02, 0.03, 1.72, C.brass); for (const x of [-0.49, 0.49]) P.box(a + x, v, 0.95, 0.008, 0.59, 1.64, 0xcfe0e6, { glass: true }); P.solid(a - 0.5, v - 0.85, a + 0.5, v + 0.85, 0, 1.55);
      if (i !== 1) for (let k = 0; k < 9; k++) { const z = -0.62 + (k % 5) * 0.31, x = k < 5 ? -0.2 : 0.2; if (i) P.cyl(a + x, v + z, 0.95, 0.09, 0.02 + (k % 3) * 0.03, [0xc9a24a, 0x8a5a2e, 0xb9bec4][k % 3], { seg: 10 }); else { P.box(a + x, v + z, 0.95, 0.12, 0.05, 0.16, 0xe9e4d8); P.cyl(a + x, v + z, 1.0, 0.07, 0.1 + (k % 3) * 0.05, [0x9c5a34, 0x3f6b5c, 0xc9b48a][k % 3], { seg: 8 }); } } });
    { const a = wc - 0.4, v = 8.2; P.cyl(a, v, 0.95, 0.26, 0.16, 0x1c1a18, { seg: 16 }); const g = new THREE.TorusGeometry(0.1, 0.014, 8, 26, PI * 1.7); g.rotateX(PI / 2 - 0.5); V.prize(B, P, F, { id: "torc", item: "Gold Torc", word: "Smash", glass: true, a: a, v: v, y: 1.16, sev: 260, days: 5, mesh: own(B, g, 0xe0ae3c, B.b ? F.X(a, v) : 0, B.fy + 1.2, F.Z(a, v), 0) }); }
    { const a = wc + 1.4, v = Bi - 1.0; plinth(a, v, 1.1, 0.5); const g = new THREE.LatheGeometry([[0.001, 0], [0.09, 0], [0.1, 0.03], [0.07, 0.09], [0.1, 0.16], [0.08, 0.25], [0.035, 0.285], [0.055, 0.33], [0.05, 0.38], [0.02, 0.41], [0.001, 0.42]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 14); V.prize(B, P, F, { id: "jade", item: "Jade Figure", a: a, v: v, y: 1.1, sev: 200, days: 5, mesh: own(B, g, 0x5fa37a, F.X(a, v), B.fy + 1.1, F.Z(a, v), 0) }); }
    hang(0, wc - 1.4, w0 + 0.035, 2.0, 1.7, 1.2, 0, 1); { const L = P.at(hl + T / 2 + 0.03, 9.1, 1, 0); L.box(0, 0.05, 1.0, 2.6, 1.7, 0.06, 0xc9b48a); for (let i = 0; i < 7; i++) { L.box(-1.05 + i * 0.35, 0.09, 1.15, 0.2, 0.7, 0.03, 0xa8906a); L.box(-1.05 + i * 0.35, 0.095, 1.86, 0.14, 0.14, 0.035, 0xa8906a); L.box(-1.05 + i * 0.35 + 0.1, 0.1, 1.4, 0.1, 0.05, 0.03, 0x8f7852); } L.box(0, 0.08, 2.2, 2.4, 0.3, 0.02, 0xa8906a); }
    // ---- the last room: one picture, two spots, the rope, the guard
    { const v = Bi - 0.035, w = 2.5, h = 2.5, y = 2.25, L = P.at(0, v, 0, -1); for (const e of [-1, 1]) { L.box(0, 0.08, y + e * (h / 2 + 0.11) - 0.11, w + 0.44, 0.22, 0.14, GILT); L.box(e * (w / 2 + 0.11), 0.08, y - h / 2, 0.22, h, 0.14, GILT); L.box(e * 1.5, 2.2, H - 0.5, 0.12, 0.2, 0.2, 0x23262c); L.box(e * 1.5, 2.12, H - 0.52, 0.09, 0.03, 0.09, 0xfff2cf, { glow: true }); } L.box(0, 0.02, y - h / 2, w, h, 0.02, 0x5a5348);
      if (ART) { const m = V.boards(null, ART, [bd(P, B, F, [768, 512, 256, 256], 0, v - 0.05, y, w, h, 0, -1)], "dark-sun"); if (m) V.prize(B, P, F, { id: "darksun", item: "Art Piece", a: 0, v: v - 0.8, y: 1.2, sev: 400, days: 7, mesh: m }); }
      P.light(0, v - 1.6, { kind: "none", y: B.fy + 4.0, r: 4.5, i: 0.75, color: 0xffe9c4 }); for (const a of [-1.6, 0, 1.6]) { P.cyl(a, v - 1.5, 0, 0.3, 0.03, C.brass); P.cyl(a, v - 1.5, 0.03, 0.045, 0.92, C.brass); P.cyl(a, v - 1.5, 0.95, 0.08, 0.06, C.brass); } for (const a of [-1.6, 0]) { P.beam(a, v - 1.5, 0.9, a + 0.8, v - 1.5, 0.66, 0.04, 0.04, 0x7a2330); P.beam(a + 0.8, v - 1.5, 0.66, a + 1.6, v - 1.5, 0.9, 0.04, 0.04, 0x7a2330); }
      P.box(0, 11.4, 0.38, 2.0, 0.12, 0.62, 0x23262c); P.box(0, 11.4, 0, 1.7, 0.38, 0.1, WAL); P.solid(-1.0, 11.1, 1.0, 11.7, 0, 0.5); for (const e of [-0.5, 0.5]) P.at(e, 11.4, 0, 1).seat(0, 0, 0, 1, "bench", 0.5); }
    for (const m of [[ART, art, "museum-pictures"], [WD, wd, "museum-words"]]) if (m[0]) B.own(V.boards(null, m[0], m[1], m[2]));
    // ---- the people: two armed guards, visitors by day
    if (B.person) {
      const G = { armed: true, weapon: "Pistol", archetype: "security", kind: "security" };
      B.person({ x: F.X(3.4, Bi - 1.2), z: F.Z(3.4, Bi - 1.2), face: P.yaw(-0.6, -1), job: "museum guard", opts: Object.assign({}, G) }); B.person({ x: F.X(hl + 0.9, 2.0), z: F.Z(hl + 0.9, 2.0), face: P.yaw(1, 0.6), job: "museum guard", opts: Object.assign({}, G) });
      for (const q of [[-Ti + 2.0, 8.6, -1, 0], [-wc + 1.7, Bi - 1.9, 0, 1], [wc + 1.0, 8.4, -1, 0], [-0.9, 13.6, 0, 1], [1.7, 5.9, -1, -0.5]]) B.person({ x: F.X(q[0], q[1]), z: F.Z(q[0], q[1]), face: P.yaw(q[2], q[3]), job: "visitor", when: open });
    }
  }
  const open = function () { const h = CBZ.citySunHour ? +CBZ.citySunHour() : 12; return h >= 10 && h < 18; };
  function bd(P, B, F, px, a, v, y, w, h, da, dv) { return { px: px, x: F.X(a, v), y: B.fy + y, z: F.Z(a, v), w: w, h: h, yaw: P.yaw(da, dv) }; }
  // the bronze in the hall: a runner, 1.9 m, one foot on the plinth
  function runner(P, F, B, a, v, y) {
    const L = [], W = function (x, h, z) { return [F.X(a + x, v + z), B.fy + y + h, F.Z(a + x, v + z)]; }, b = function (p, r0, q, r1) { V.limb(L, BRONZE, W(p[0], p[1], p[2]), r0, W(q[0], q[1], q[2]), r1, 10); };
    const o = function (p, x, h, z) { const q = W(p[0], p[1], p[2]); V.orb(L, BRONZE, q[0], q[1], q[2], x, h, z || x, 12); };
    b([0.02, 0.05, 0.02], 0.045, [0.06, 0.48, 0.05], 0.062); b([0.06, 0.48, 0.05], 0.066, [-0.02, 0.95, 0.07], 0.095); o([0.06, 0.48, 0.05], 0.066, 0.07); o([0.07, 0.035, 0.02], 0.14, 0.04, 0.055);
    b([-0.02, 0.95, -0.07], 0.095, [0.36, 0.86, -0.08], 0.066); o([0.36, 0.86, -0.08], 0.068, 0.07); b([0.36, 0.86, -0.08], 0.062, [0.16, 0.46, -0.09], 0.042); o([0.2, 0.42, -0.09], 0.12, 0.04, 0.05);
    o([-0.02, 0.98, 0], 0.15, 0.14, 0.17); b([-0.01, 1.0, 0], 0.13, [0.1, 1.38, 0], 0.17); o([0.1, 1.4, 0], 0.17, 0.15, 0.22); b([0.12, 1.5, 0], 0.058, [0.17, 1.62, 0], 0.052); o([0.19, 1.73, 0], 0.105, 0.13, 0.09); o([0.15, 1.78, 0], 0.11, 0.1, 0.098);
    b([0.1, 1.45, -0.2], 0.062, [0.38, 1.3, -0.26], 0.048); b([0.38, 1.3, -0.26], 0.05, [0.58, 1.56, -0.2], 0.034); o([0.6, 1.6, -0.2], 0.045, 0.06); b([0.1, 1.45, 0.2], 0.062, [-0.2, 1.3, 0.27], 0.048); b([-0.2, 1.3, 0.27], 0.05, [-0.34, 1.02, 0.22], 0.034); o([-0.35, 0.98, 0.22], 0.045, 0.06);
    const s = W(0, 0.0, 0), g = new THREE.CylinderGeometry(0.3, 0.34, 0.06, 16); L.push({ geo: g, color: BRONZE, x: s[0], y: s[1] - 0.0, z: s[2] }); const m = V.boxes(null, L, { name: "museum-runner", shadow: false }); B.own(m);
  }
  // four pots thrown on a wheel, each its own shape, two painted bands and a pair of handles: [height, radius]
  const POTS = [[[0, 0.09], [0.02, 0.095], [0.04, 0.06], [0.12, 0.12], [0.26, 0.19], [0.38, 0.2], [0.48, 0.14], [0.54, 0.075], [0.68, 0.07], [0.72, 0.1], [0.74, 0.1]],
    [[0, 0.11], [0.03, 0.11], [0.05, 0.05], [0.1, 0.05], [0.16, 0.14], [0.26, 0.2], [0.36, 0.2], [0.46, 0.18], [0.52, 0.21], [0.54, 0.22]],
    [[0, 0.1], [0.02, 0.1], [0.1, 0.16], [0.2, 0.215], [0.3, 0.21], [0.4, 0.14], [0.46, 0.09], [0.5, 0.09], [0.52, 0.12]],
    [[0, 0.07], [0.03, 0.075], [0.14, 0.15], [0.3, 0.19], [0.42, 0.18], [0.5, 0.12], [0.56, 0.055], [0.7, 0.05], [0.74, 0.085], [0.75, 0.085]]];
  function vase(L, F, B, a, v, y, i) {
    const c = [0xa8532c, 0x26292f, 0x2f5f7a, 0xc9b48a][i % 4], d = [0x1f1a17, 0xb8683a, 0xe6dcc4, 0x7a3a24][i % 4], Q = POTS[i % 4], H = hand(L, F, B, a, v, y, -1, 0), top = Q[Q.length - 1][0];
    const at = function (h) { for (let k = 1; k < Q.length; k++) if (h <= Q[k][0]) { const u = (h - Q[k - 1][0]) / (Q[k][0] - Q[k - 1][0]); return Q[k - 1][1] + (Q[k][1] - Q[k - 1][1]) * u; } return Q[Q.length - 1][1]; };
    H.skin(c, Q.map(function (q) { return [0, q[0], 0, q[1], q[1]]; }).concat([[0, top - 0.03, 0, Q[Q.length - 1][1] * 0.8, Q[Q.length - 1][1] * 0.8]]));
    for (const u of [0.3, 0.62]) { const h0 = top * u, h1 = h0 + (u < 0.5 ? 0.025 : 0.05); H.skin(d, [[0, h0, 0, at(h0) + 0.003, at(h0) + 0.003], [0, h1, 0, at(h1) + 0.003, at(h1) + 0.003]]); }
    for (const e of [-1, 1]) { const h0 = top * 0.62, h1 = top * 0.94, r0 = at(h0), r1 = at(h1), m = Math.max(r0, r1) + 0.05; H.bar(c, [e * r0, h0, 0], 0.013, [e * m, (h0 + h1) / 2, 0], 0.012, 6); H.bar(c, [e * m, (h0 + h1) / 2, 0], 0.012, [e * (m - 0.03), h1, 0], 0.012, 6); H.bar(c, [e * (m - 0.03), h1, 0], 0.012, [e * r1, h1, 0], 0.013, 6); }
  }
  // the hand a figure is made with: r to its right, h up, f out of its front, in the building's space
  function hand(L, F, B, a, v, y, da, dv) {
    const fine = CBZ.deviceClass !== "phone", W = function (r, h, f) { const x = a + dv * r + da * f, z = v - da * r + dv * f; return [F.X(x, z), B.fy + y + h, F.Z(x, z)]; };
    return {
      bar: function (c, p, r0, q, r1, n) { V.limb(L, c, W(p[0], p[1], p[2]), r0, W(q[0], q[1], q[2]), r1, n || (fine ? 12 : 7)); },
      ball: function (c, r, h, f, x, yy, z, n) { const q = W(r, h, f), t = (F.along ? 1 : 0) !== (da ? 1 : 0); V.orb(L, c, q[0], q[1], q[2], t ? z : x, yy, t ? x : z, n || (fine ? 10 : 6)); },
      skin: function (c, rings) { V.loft(L, c, W, rings, fine ? 16 : 9); },
    };
  }
  /* A HEAD IN MARBLE, two-thirds of a metre with its socle. k 0 a young man, curled and crowned; 1 a bearded old one in a toga. */
  function bust(L, F, B, a, v, y, da, dv, k) {
    const M = 0xeae5d8, H = hand(L, F, B, a, v, y, da, dv);
    H.skin(M, [[0, 0, 0, 0.115, 0.115], [0, 0.03, 0, 0.115, 0.115], [0, 0.04, 0, 0.085, 0.085], [0, 0.09, 0, 0.06, 0.06], [0, 0.13, 0, 0.085, 0.07]]);
    H.skin(M, [[0, 0.13, 0, 0.08, 0.05], [0, 0.18, 0.005, 0.165, 0.095], [0, 0.26, 0.005, 0.225, 0.122, 0.06], [0, 0.32, 0, 0.23, 0.115, 0.04], [0, 0.365, -0.004, 0.17, 0.092], [0, 0.4, -0.006, 0.085, 0.07], [0, 0.44, 0, 0.06, 0.062], [0, 0.51, 0.008, 0.056, 0.06]]);
    H.skin(M, [[0, 0.478, 0.052, 0.022, 0.026], [0, 0.492, 0.045, 0.04, 0.045, 0.1], [0, 0.52, 0.03, 0.057, 0.066, 0.08], [0, 0.555, 0.018, 0.067, 0.083, 0.06], [0, 0.595, 0.01, 0.073, 0.09, 0.03], [0, 0.625, 0.006, 0.076, 0.098, 0.04], [0, 0.665, 0, 0.074, 0.096], [0, 0.7, -0.006, 0.058, 0.076], [0, 0.72, -0.01, 0.03, 0.04]]);
    H.skin(M, [[0, 0.555, 0.108, 0.013, 0.02], [0, 0.565, 0.11, 0.012, 0.021], [0, 0.59, 0.1, 0.008, 0.014], [0, 0.612, 0.092, 0.007, 0.01]]);
    for (const e of [-1, 1]) { H.bar(M, [e * 0.008, 0.612, 0.1], 0.008, [e * 0.05, 0.614, 0.076], 0.006, 6); H.ball(M, e * 0.029, 0.596, 0.082, 0.014, 0.008, 0.012, 7); H.ball(M, e * 0.076, 0.585, 0.004, 0.009, 0.026, 0.016, 7); H.ball(M, e * 0.04, 0.565, 0.066, 0.022, 0.018, 0.02, 7); }
    H.bar(M, [-0.021, 0.532, 0.09], 0.005, [0, 0.534, 0.1], 0.007, 6); H.bar(M, [0, 0.534, 0.1], 0.007, [0.021, 0.532, 0.09], 0.005, 6); H.bar(M, [-0.016, 0.523, 0.09], 0.006, [0.016, 0.523, 0.09], 0.006, 6);
    // the curls, row over row from the nape to the brow
    for (let j = 0; j < 4; j++) for (let i = 0, n = [14, 13, 10, 6][j]; i < n; i++) { const t = (i + (j % 2) * 0.5) / n * PI * 2, c = Math.cos(t), low = j === 0; if (low && c > 0.45) continue; const R = [0.078, 0.079, 0.066, 0.036][j], h = [0.618, 0.655, 0.69, 0.717][j] + (c > 0.3 && j < 2 ? 0.012 : 0); H.ball(M, Math.sin(t) * R, h, c * R * 1.26 - 0.004, 0.021, 0.018 + (i % 3) * 0.003, 0.021, 6); }
    if (k) {
      for (let j = 0; j < 3; j++) for (let i = -3; i <= 3; i++) { const t = i * 0.36, R = 0.062 - j * 0.012; H.ball(M, Math.sin(t) * R, 0.522 - j * 0.026 - Math.abs(i) * -0.006, 0.03 + Math.cos(t) * R * 1.05, 0.017, 0.02, 0.016, 6); }
      for (let i = 0; i < 6; i++) { H.bar(M, [-0.13 - i * 0.012, 0.375 - i * 0.022, 0.04], 0.016, [0.02 + i * 0.012, 0.285 - i * 0.018, 0.128], 0.015, 6); H.bar(M, [0.02 + i * 0.012, 0.285 - i * 0.018, 0.128], 0.015, [0.1 + i * 0.008, 0.25 - i * 0.011, 0.098 - i * 0.004], 0.012, 6); }
    } else for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const t = e * (0.35 + i * 0.36); H.ball(M, Math.sin(t) * 0.094, 0.668 - i * 0.006, Math.cos(t) * 0.116, 0.012, 0.026, 0.02, 6); }
  }
  /* A SUIT OF PLATE ON ITS STAND, 1.9 m to the crest. k 0 bright, a halberd in the hand; 1 blued and gilt, both hands on a sword. */
  function armour(L, P, F, B, a, v, k) {
    const M = k ? 0x4a5563 : 0xb4bbc1, D = k ? 0x353e4a : 0x838b93, G = k ? 0xb98d3e : 0x9aa1a7, X = 0x14161a, FE = k ? 0x2a4a8a : 0xa8242e, H = hand(L, F, B, a, v, 0.14, -1, 0), bar = H.bar, ball = H.ball, skin = H.skin;
    P.box(a, v, 0, 0.72, 0.14, 0.82, WAL); P.box(a, v, 0.13, 0.66, 0.015, 0.76, 0x5e4230); P.solid(a - 0.36, v - 0.41, a + 0.36, v + 0.41, 0, 1.95);
    for (const e of [-1, 1]) {
      const x = e * 0.115, y = e * 0.135;
      skin(D, [[y, 0.015, 0.05, 0.05, 0.13, 0.25], [y, 0.045, 0.045, 0.05, 0.12, 0.15], [y, 0.085, 0.02, 0.042, 0.075], [y, 0.11, 0, 0.042, 0.05]]); for (let i = 0; i < 3; i++) bar(M, [y - 0.045, 0.05 + i * 0.012, 0.12 - i * 0.034], 0.007, [y + 0.045, 0.05 + i * 0.012, 0.12 - i * 0.034], 0.007, 5);
      skin(M, [[y, 0.1, 0, 0.044, 0.05], [y, 0.2, -0.005, 0.05, 0.058, 0.08], [y, 0.33, -0.012, 0.064, 0.074, 0.08], [y, 0.43, -0.004, 0.058, 0.064, 0.08], [x, 0.47, 0, 0.06, 0.068]]);
      skin(D, [[x, 0.455, 0.012, 0.062, 0.066, 0.1], [x, 0.49, 0.014, 0.07, 0.076, 0.28], [x, 0.53, 0.014, 0.072, 0.078, 0.3], [x, 0.575, 0.01, 0.07, 0.072, 0.1]]); ball(D, x + e * 0.075, 0.515, -0.005, 0.014, 0.055, 0.06);
      skin(M, [[x, 0.55, 0.005, 0.068, 0.072], [x, 0.66, 0.006, 0.08, 0.084, 0.06], [x, 0.8, 0, 0.09, 0.096, 0.06], [x, 0.9, 0, 0.092, 0.1]]);
      // the tasset over the thigh
      skin(M, [[x * 1.08, 0.75, 0.035, 0.05, 0.075], [x * 1.08, 0.8, 0.03, 0.075, 0.088], [x * 1.05, 0.9, 0.02, 0.082, 0.098]]); bar(G, [x * 1.08 - 0.045, 0.762, 0.09], 0.005, [x * 1.08 + 0.045, 0.762, 0.09], 0.005, 5);
      // the shoulder: a cap and three lames down the arm
      const sh = [e * 0.225, 1.415, 0]; ball(M, sh[0], sh[1], 0, 0.1, 0.085, 0.115); ball(D, e * 0.14, 1.41, 0.07, 0.07, 0.075, 0.05); for (let i = 0; i < 3; i++) bar(i % 2 ? M : D, [e * (0.245 + i * 0.016), 1.4 - i * 0.036, 0], 0.088 - i * 0.006, [e * (0.262 + i * 0.016), 1.345 - i * 0.036, 0], 0.092 - i * 0.007); bar(G, [e * 0.293, 1.277, 0], 0.079, [e * 0.296, 1.266, 0], 0.079);
      const el = [e * 0.325, 1.1, 0.0], w = k ? [e * 0.07, 0.99 + (e > 0 ? 0.05 : 0), 0.3] : e > 0 ? [0.31, 1.0, 0.27] : [-0.3, 0.86, 0.13];
      bar(M, [e * 0.275, 1.32, 0], 0.056, el, 0.052); ball(D, el[0], el[1], el[2] - 0.005, 0.06, 0.062, 0.066); ball(D, el[0] + e * 0.05, el[1], el[2], 0.014, 0.055, 0.055);
      const mid = [(el[0] + w[0]) / 2, (el[1] + w[1]) / 2, (el[2] + w[2]) / 2]; bar(M, el, 0.05, mid, 0.056); bar(M, mid, 0.056, w, 0.042); const c0 = [mid[0] * 0.35 + w[0] * 0.65, mid[1] * 0.35 + w[1] * 0.65, mid[2] * 0.35 + w[2] * 0.65]; bar(D, c0, 0.064, w, 0.046);
      ball(D, w[0], w[1], w[2] + 0.02, 0.042, 0.045, 0.05); for (let i = 0; i < 4; i++) bar(M, [w[0] - 0.03, w[1] + 0.024 - i * 0.018, w[2] + 0.055], 0.011, [w[0] + 0.03, w[1] + 0.024 - i * 0.018, w[2] + 0.055], 0.011, 5);
    }
    // the skirt of lames, the waist, the breastplate with its ridge, the collar
    for (let i = 0; i < 4; i++) skin(i % 2 ? D : M, [[0, 0.87 + i * 0.038, 0, 0.198 - i * 0.012, 0.158 - i * 0.009, 0.04], [0, 0.925 + i * 0.038, 0, 0.182 - i * 0.012, 0.144 - i * 0.009, 0.04]]);
    skin(M, [[0, 1.01, 0, 0.14, 0.112, 0.05], [0, 1.045, 0, 0.142, 0.118, 0.1], [0, 1.1, 0.004, 0.166, 0.14, 0.2], [0, 1.18, 0.006, 0.186, 0.158, 0.26], [0, 1.28, 0.004, 0.195, 0.158, 0.2], [0, 1.38, 0, 0.182, 0.135, 0.08], [0, 1.45, -0.004, 0.12, 0.098], [0, 1.47, -0.004, 0.09, 0.08]]);
    skin(G, [[0, 1.0, 0, 0.146, 0.118, 0.05], [0, 1.022, 0, 0.146, 0.118, 0.05]]); skin(D, [[0, 1.44, 0, 0.125, 0.11, 0.05], [0, 1.47, 0, 0.1, 0.094], [0, 1.53, 0, 0.082, 0.086], [0, 1.55, 0, 0.088, 0.094]]);
    if (k) for (const e of [-1, 1]) bar(G, [e * 0.02, 1.08, 0.172], 0.005, [e * 0.11, 1.35, 0.128], 0.005, 5);
    // the helmet: skull and comb, the visor drawn to a point, its sights and breaths, the plume
    skin(M, [[0, 1.535, 0.005, 0.082, 0.092], [0, 1.58, 0, 0.098, 0.116], [0, 1.66, -0.004, 0.105, 0.128], [0, 1.73, -0.008, 0.098, 0.122], [0, 1.785, -0.012, 0.07, 0.092], [0, 1.815, -0.014, 0.032, 0.05]]); ball(D, 0, 1.765, -0.012, 0.01, 0.075, 0.128);
    skin(D, [[0, 1.56, 0.022, 0.088, 0.088, 0.15], [0, 1.59, 0.022, 0.1, 0.1, 0.5], [0, 1.622, 0.022, 0.106, 0.106, 0.78], [0, 1.655, 0.018, 0.11, 0.112, 0.42], [0, 1.69, 0.012, 0.11, 0.12, 0.12], [0, 1.708, 0.008, 0.106, 0.12, 0.06]]);
    for (const e of [-1, 1]) { bar(X, [e * 0.012, 1.684, 0.143], 0.0055, [e * 0.075, 1.684, 0.103], 0.0055, 5); ball(G, e * 0.112, 1.67, 0, 0.012, 0.022, 0.022, 8); for (let i = 0; i < 4; i++) ball(X, e * (0.03 + i * 0.013), 1.612 + (i % 2) * 0.014, 0.176 - i * 0.022, 0.004, 0.004, 0.006, 5); }
    bar(G, [0, 1.8, -0.09], 0.012, [0, 1.87, -0.1], 0.01, 6); for (let i = 0; i < 7; i++) { const t = i / 6; ball(i % 2 ? FE : k ? 0xe8e2d2 : 0xc8404a, (i % 3 - 1) * 0.012, 1.9 + Math.sin(t * 2.6) * 0.085 - t * 0.2, -0.1 - t * 0.19, 0.03 + Math.sin(t * PI) * 0.018, 0.045, 0.05, 7); }
    if (k) { // the great sword, its point on the plinth
      bar(0xc3c9ce, [0, 0.02, 0.36], 0.012, [0, 0.9, 0.36], 0.024, 4); bar(G, [-0.13, 0.91, 0.36], 0.011, [0.13, 0.91, 0.36], 0.011, 6); bar(0x3a2418, [0, 0.91, 0.36], 0.016, [0, 1.13, 0.36], 0.014, 8); ball(G, 0, 1.15, 0.36, 0.028, 0.028, 0.028);
    } else { const px = 0.31, pf = 0.325; bar(0x6b4a2e, [px, 0, pf], 0.017, [px, 1.8, pf], 0.015, 8); bar(M, [px, 1.78, pf], 0.022, [px, 1.86, pf], 0.02, 6); bar(M, [px, 1.86, pf], 0.022, [px, 2.16, pf], 0.002, 4); skin(M, [[px, 1.7, pf + 0.07, 0.004, 0.05], [px, 1.76, pf + 0.07, 0.007, 0.085], [px, 1.82, pf + 0.07, 0.007, 0.09], [px, 1.88, pf + 0.08, 0.004, 0.06]]); bar(M, [px, 1.8, pf - 0.02], 0.02, [px, 1.77, pf - 0.13], 0.003, 4); }
  }

  // ---- the portico, the pediment, the lantern, the banners, the lamps
  function after(lot, b, r, env) {
    const U = V.pile(b, r.side), WD = words2(), Y = b.h - 1.25, N = 2.35, L = [];
    U.box(0, 0.07, 1.6, 17.6, 0.14, 3.2, LIME2); U.deck(-8.8, 8.8, 0, 3.2, 0.14);
    const cap = function (g, c, t, y) { U.put(g, c, t, y, N); };
    for (const t of [-7.5, -4.6, -1.75, 1.75, 4.6, 7.5]) {
      U.box(t, 0.26, N, 1.1, 0.24, 1.1, LIME3); cap(new THREE.CylinderGeometry(0.46, 0.54, 0.24, 18), LIME3, t, 0.5);
      const pr = [[0.42, 0], [0.425, 1.4], [0.41, 2.8], [0.375, 4.2], [0.355, Y - 1.1]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), g = new THREE.LatheGeometry(pr, 20); cap(g, LIME3, t, 0.6);
      for (let i = 0; i < 10; i++) { const a = i * PI / 5 + 0.15, h = Y - 1.5; const f = new THREE.CylinderGeometry(0.375, 0.43, h, 1, 1, true, a, 0.16); U.put(f, LIME2, t, 0.75 + h / 2, N); }
      U.box(t, Y - 0.32, N, 0.8, 0.12, 0.76, LIME3); for (const e of [-1, 1]) { const g2 = new THREE.CylinderGeometry(0.2, 0.2, 0.8, 14); g2.rotateX(PI / 2); U.put(g2, LIME3, t + e * 0.38, Y - 0.38, N); } U.box(t, Y - 0.14, N, 1.0, 0.22, 0.96, LIME3); U.solid(t - 0.5, t + 0.5, N - 0.5, N + 0.5, 0, Y);
    }
    // the entablature across, the ceiling behind it, the gable and its figures
    const w = 16.7, d = N + 0.5; U.box(0, Y + 0.24, d / 2, w, 0.48, d, LIME3); U.box(0, Y + 0.72, d / 2, w - 0.12, 0.5, d - 0.06, LIME); U.box(0, Y + 1.06, d / 2, w + 0.4, 0.2, d + 0.2, LIME3); U.box(0, Y + 1.26, d / 2, w + 0.7, 0.2, d + 0.36, LIME3); for (let i = 0; i < 38; i++) U.box(-w / 2 + (i + 0.5) * w / 38, Y + 0.93, d + 0.04, 0.2, 0.12, 0.2, LIME3);
    const R = 2.5, y0 = Y + 1.36, tri = new THREE.Shape(); tri.moveTo(-w / 2 - 0.1, 0); tri.lineTo(w / 2 + 0.1, 0); tri.lineTo(0, R); tri.closePath(); const g3 = new THREE.ExtrudeGeometry(tri, { depth: d - 0.25, bevelEnabled: false }); U.put(g3, LIME, 0, y0, 0.0);
    for (const e of [-1, 1]) { const len = Math.hypot(w / 2 + 0.4, R), an = Math.atan2(R, w / 2 + 0.4), g4 = new THREE.BoxGeometry(len + 0.1, 0.26, d + 0.5); g4.rotateZ(-e * an); U.put(g4, LIME3, e * (w / 4 + 0.2), y0 + R / 2 + 0.12, d / 2 + 0.1); }
    const figs = [], stand = function (side, t, y, n, h, k, col, dy) { const f = V.faceOf(b, side), q = f.at(t, y, n); V.statue(figs, col, q.x, y, q.z, h, f.yaw + (dy || 0), k, 7); };
    [[-4.9, 0.8], [-3.5, 1.15], [-2.0, 1.55], [0, 2.0], [2.0, 1.55], [3.5, 1.15], [4.9, 0.8]].forEach(function (q, i) { stand(r.side, q[0], y0 + 0.02, d - 0.1, q[1], i, LIME3, q[0] < 0 ? 0.5 : q[0] > 0 ? -0.5 : 0); });
    // a figure in each niche but the back's
    for (let s = 0; s < 4; s++) { if ((s ^ 1) === r.side) continue; const sp = s < 2 ? b.w : b.d, n = max(4, Math.round(sp / 3.7)), st = (sp - 1.1) / n; for (let i = 0; i < n; i++) { const t = -(sp - 1.1) / 2 + (i + 0.5) * st; if (s === r.side && Math.abs(t) < 8.4) continue; stand(s, t, 2.97, 0.32, 2.0, i + s, BRONZE); } }
    V.boxes(b.group, figs, { name: "museum-figures" });
    if (WD) L.push(U.board([0, 0, 512, 64], 0, Y + 0.72, d + 0.0, 9.6, 0.46)); 
    // the banners between the columns, against the wall
    for (const e of [-1, 1]) { U.box(e * 3.2, 5.95, 0.42, 1.36, 0.07, 0.07, 0x3a3f45); U.box(e * 3.2 - 0.6, 5.95, 0.26, 0.05, 0.05, 0.34, 0x3a3f45); U.box(e * 3.2 + 0.6, 5.95, 0.26, 0.05, 0.05, 0.34, 0x3a3f45); if (WD) { L.push(U.board([e < 0 ? 0 : 100, 64, 96, 320], e * 3.2, 4.1, 0.42, 1.1, 3.66)); } }
    // the lantern: a glazed hip on a curb over the hall, two long ones over the wings
    const lan = function (t, n, w2, d2, h) { const y = b.h + 0.02; U.box(t, y + 0.25, n, w2 + 0.3, 0.5, d2 + 0.3, 0x8f948f); const g = new THREE.CylinderGeometry(0.42, 1, h, 4, 1); g.rotateY(PI / 4); g.scale((w2 / 2) / 0.7071, 1, (d2 / 2) / 0.7071); U.put(g, 0x9fb9c4, t, y + 0.5 + h / 2, n); for (let i = -2; i <= 2; i++) { U.box(t + i * w2 * 0.1, y + 0.5 + h + 0.02, n, 0.06, 0.06, d2 * 0.44, 0x6c7370); } U.box(t, y + 0.5 + h + 0.03, n, w2 * 0.46, 0.08, 0.1, 0x6c7370); };
    const mid = -(r.side < 2 ? b.d : b.w) / 2; lan(0, mid + 3.0, 5.4, 6.0, 1.7); for (const e of [-1, 1]) lan(e * 9.6, mid, 5.0, 11.0, 1.1);
    // two bronze lamp standards on the step, the lights in the portico's ceiling
    const heads = []; for (const e of [-1, 1]) { U.box(e * 8.35, 0.4, 2.7, 0.5, 0.52, 0.5, LIME3); U.put(new THREE.CylinderGeometry(0.05, 0.09, 2.3, 10), BRONZE, e * 8.35, 1.8, 2.7); U.put(new THREE.SphereGeometry(0.2, 12, 9), 0xfff0cc, e * 8.35, 3.1, 2.7, true); U.solid(e * 8.35 - 0.25, e * 8.35 + 0.25, 2.45, 2.95, 0, 3.2); heads.push(U.lamp(e * 8.35, 3.1, 2.7, 1.2, 5)); } for (const t of [-3.1, 0, 3.1]) { U.box(t, Y - 0.02, 1.3, 0.4, 0.05, 0.4, 0xfff0cc, true); heads.push(U.lamp(t, Y - 0.1, 1.3, 1, 4)); }
    U.done("museum-portico"); if (WD) V.boards(b.group, WD, L, "museum-words"); V.lamps(env.root, heads);
  }

  V.add("museum", {
    back: WAY,
    name: "Strait Museum of Art", sign: 0x8a2430, w: 30, d: 17, storeys: 1, color: LIME, keeper: "Museum clerk", civic: true, wear: 0x23262c,
    hours: [10, 18], till: 240, trade: { cat: "service", cls: "civic" },
    items: { "Gold Torc": { value: 45000, tag: "valuable" }, "Jade Figure": { value: 28000, tag: "valuable" } },
    icon: { c: "#c7b48c", r: 57, n: "Museum", g: function (g) { g.beginPath(); g.moveTo(-9, -3.4); g.lineTo(0, -8.6); g.lineTo(9, -3.4); g.fill(); for (const x of [-6.6, -2.4, 1.8, 6]) g.fillRect(x - 0.9 + 0.3, -2, 1.9, 7); g.fillRect(-8.6, 6, 17.2, 2.4); } },
    shell: function () { return { fh: 7.2, dress: { style: "beauxmuseum" }, stairs: false }; },
    make: make, build: build, after: after,
    ask: function (v, lot, add) { const g = CBZ.game, d = CBZ.dayTime ? Math.floor(CBZ.dayTime()) : 0; if (g._museumDay === d) return; add("ticket", "Ticket $12", function (vv) { if (V.pay(vv, 12, "Twelve, and free on the first of the month.")) { g._museumDay = d; V.say(vv, "Pictures to the left. No flash, please."); } }); },
  });
})();
