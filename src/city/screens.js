/* city/screens.js: WHAT IS ON THE SCREENS. One sheet of pictures for every
   monitor, till, cash machine, slot machine, scanner and framed print that
   stands indoors, and the unit geometry that carries one of them.

     CBZ.screens.box(name)         unit box, the picture upright on every face
     CBZ.screens.uv(name)          [u0, v0, u1, v1] on the sheet
     CBZ.screens.mat()             lit from inside (a display)
     CBZ.screens.plain()           the same, for a mesh with no corner colours
     CBZ.screens.print()           lit by the room (a print, a painting)
     CBZ.screens.pick(x, z, set)   the picture for the desk at x, z

   Drawing calls that take a colour take a picture as well:
     b.lbox(..., { screen: name })  and  { print: name }
     storeFixtureKit  k.box(x, y, z, w, h, d, name, "screen" | "print")
     the fit-out      B.box(..., { screen: name }) */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const CW = 384, CH = 240, COLS = 4, ROWS = 13, MH = 96, W = CW * COLS, H = CH * ROWS + MH;
  const CELLS = ["desk", "sheet", "mail", "doc", "chart", "map", "cctv", "net", "cam1", "cam2", "radar", "vitals", "bag", "film", "till", "atm",
    "slot0", "slot1", "slot2", "slot3", "art0", "art1", "art2", "art3", "pays", "login", "plan", "world", "slide", "depart", "wboard", "pins"];
  const TOPS = ["top0", "top1", "top2", "top3"];
  // name: [column, row, columns, rows]. "rlfelt" is a roulette layout, drawn for the 1.52 x 1.04 m of cloth it covers
  const MORE = { rlfelt: [0, 8, 2, 2], ticket: [2, 8, 1, 1], panel: [3, 8, 1, 1], scope: [2, 9, 1, 1], pump: [3, 9, 1, 1],
    routes: [0, 10, 1, 1], eyechart: [1, 10, 1, 1], titles: [2, 10, 1, 1], decks: [3, 10, 1, 1], tote: [0, 11, 1, 1], circuit: [1, 11, 1, 1], dart: [2, 11, 0.625, 1], refract: [2.625, 11, 0.375, 1], news: [3, 11, 1, 1],
    pfd: [0, 12, 0.5, 1], nd: [0.5, 12, 0.5, 1], eicas: [1, 12, 0.5, 1], plotter: [1.5, 12, 1, 1], match: [2.5, 12, 1, 1], radio: [3.5, 12, 0.5, 0.5], sounder: [3.5, 12.5, 0.5, 0.5] };
  const SETS = {
    office: ["desk", "sheet", "mail", "doc", "sheet", "chart"],
    ops: ["map", "net", "chart", "cam1", "world", "sheet", "cam2"],
    guard: ["cctv", "cam1", "cam2", "cctv"],
    police: ["desk", "map", "doc", "mail"],
    art: ["art0", "art1", "art2", "art3"],
  };

  function rng(seed) { let s = seed >>> 0; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
  function box(g, c, x, y, w, h) { g.fillStyle = c; g.fillRect(x, y, w, h); }
  function text(g, s, x, y, c, f, al) { g.fillStyle = c; g.font = f || "12px sans-serif"; g.textAlign = al || "left"; g.textBaseline = "alphabetic"; g.fillText(s, x, y); }
  function line(g, c, w, pts) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke(); }
  function disc(g, c, x, y, r) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  // lines of type: bars the height of a word
  function para(g, r, x, y, w, n, step, c, h) {
    for (let i = 0; i < n; i++) {
      let u = 0; const end = i === n - 1 ? w * 0.55 : w * (0.9 + r() * 0.1);
      while (u < end - 6) { const l = Math.min(end - u, 8 + r() * 26); box(g, c, x + u, y + i * step, l, h || 3); u += l + 4; }
    }
  }
  function bar(g, title, dark) {
    box(g, dark ? "#1b2430" : "#2b579a", 0, 0, CW, 20); text(g, title, 10, 14, "#ffffff", "600 11px sans-serif");
    for (let i = 0; i < 3; i++) box(g, "rgba(255,255,255,0.75)", CW - 46 + i * 15, 8, 7, 4);
  }
  function taskbar(g) {
    box(g, "#1d2733", 0, CH - 16, CW, 16); box(g, "#3f86d8", 4, CH - 13, 10, 10);
    for (let i = 0; i < 5; i++) box(g, ["#e0a030", "#4aa46a", "#c2584a", "#5a8ad0", "#9aa4b0"][i], 24 + i * 16, CH - 12, 9, 8);
    text(g, "10:42", CW - 8, CH - 5, "#dfe7ef", "10px sans-serif", "right");
  }
  // a room seen from the corner of its ceiling: floor, two walls, what stands in it
  function camView(g, x, y, w, h, kind, r) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.scale(w / 192, h / 120);
    const gr = g.createLinearGradient(0, 0, 0, 120); gr.addColorStop(0, "#39403f"); gr.addColorStop(1, "#6d7674"); g.fillStyle = gr; g.fillRect(0, 0, 192, 120);
    const poly = function (c, p) { g.fillStyle = c; g.beginPath(); p.forEach(function (q, i) { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.fill(); };
    const man = function (px, py, s, c) { disc(g, "#2a2f2e", px, py - 15 * s, 2.3 * s); poly(c, [[px - 3 * s, py - 12 * s], [px + 3 * s, py - 12 * s], [px + 2.4 * s, py - 5 * s], [px + 1.8 * s, py], [px - 1.8 * s, py], [px - 2.4 * s, py - 5 * s]]); };
    if (kind === 0) {                                   // a corridor with doors
      poly("#8b9391", [[0, 120], [192, 120], [112, 38], [80, 38]]); poly("#5a6260", [[0, 0], [0, 120], [80, 38], [80, 18]]); poly("#4d5553", [[192, 0], [192, 120], [112, 38], [112, 18]]);
      poly("#767e7c", [[80, 18], [112, 18], [112, 38], [80, 38]]); poly("#a9b0ae", [[84, 0], [108, 0], [100, 18], [92, 18]]);
      poly("#39403e", [[20, 24], [36, 23], [36, 82], [20, 99]]); poly("#39403e", [[54, 21], [62, 20], [62, 56], [54, 64]]); poly("#343b39", [[172, 24], [156, 23], [156, 82], [172, 99]]);
      man(104, 66, 1.5, "#202524");
    } else if (kind === 1) {                            // a car park
      poly("#777f7d", [[0, 120], [192, 120], [192, 46], [0, 30]]);
      for (let i = 0; i < 7; i++) poly("#c8cecb", [[8 + i * 30, 62], [10 + i * 30, 62], [-6 + i * 38, 104], [-9 + i * 38, 104]]);
      const car = function (u, v, s, c) { poly("#252b2a", [[u, v], [u + 26 * s, v], [u + 28 * s, v + 10 * s], [u - 2 * s, v + 10 * s]]); poly(c, [[u + 1, v - 5 * s], [u + 25 * s, v - 5 * s], [u + 27 * s, v + 7 * s], [u - 1, v + 7 * s]]); poly("#2f3634", [[u + 5 * s, v - 10 * s], [u + 21 * s, v - 10 * s], [u + 24 * s, v - 4 * s], [u + 2 * s, v - 4 * s]]); };
      car(14, 66, 1, "#b4bbb8"); car(76, 70, 1, "#444c4a"); car(138, 76, 1.1, "#8e9693"); man(122, 104, 1.6, "#1f2423");
    } else if (kind === 2) {                            // a counter with a queue
      poly("#858d8b", [[0, 120], [192, 120], [192, 60], [70, 34], [0, 52]]); poly("#525a58", [[0, 0], [0, 52], [70, 34], [70, 0]]); poly("#616967", [[70, 0], [70, 34], [192, 60], [192, 0]]);
      poly("#b9bfbd", [[92, 50], [176, 70], [160, 84], [80, 60]]); poly("#454c4a", [[80, 60], [160, 84], [160, 108], [80, 78]]);
      man(60, 74, 1.4, "#232827"); man(42, 86, 1.6, "#3a4140"); man(20, 101, 1.8, "#2b3130"); man(130, 58, 1.2, "#d2d7d5");
    } else {                                            // the vault's landing
      poly("#7c8482", [[0, 120], [192, 120], [170, 56], [24, 56]]); poly("#4b5351", [[0, 0], [0, 120], [24, 56], [24, 12]]); poly("#4b5351", [[192, 0], [192, 120], [170, 56], [170, 12]]); poly("#646c6a", [[24, 12], [170, 12], [170, 56], [24, 56]]);
      disc(g, "#aab1af", 97, 36, 19); disc(g, "#5b6361", 97, 36, 15); disc(g, "#c6ccca", 97, 36, 5); line(g, "#c6ccca", 1.4, [[87, 36], [107, 36]]); line(g, "#c6ccca", 1.4, [[97, 26], [97, 46]]);
    }
    for (let i = 0; i < 120; i += 3) box(g, "rgba(0,0,0,0.10)", 0, i, 192, 1);
    for (let i = 0; i < 160; i++) box(g, "rgba(255,255,255," + (r() * 0.07).toFixed(3) + ")", r() * 192, r() * 120, 2, 1);
    g.restore();
    text(g, "CAM " + (kind + 1), x + 6, y + 13, "#f2f6f4", "600 10px monospace"); text(g, "22:41:0" + (3 + kind), x + w - 6, y + h - 6, "#f2f6f4", "600 10px monospace", "right");
    disc(g, "#e0453a", x + w - 10, y + 9, 3);
  }
  function reel(g, x, y, w, h, syms) {
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, "#b9ab8c"); gr.addColorStop(0.5, "#fffaf0"); gr.addColorStop(1, "#b9ab8c"); g.fillStyle = gr; g.fillRect(x, y, w, h);
    syms.forEach(function (s, i) { symbol(g, s, x + w / 2, y + h * (i + 0.5) / syms.length, h / syms.length * 0.42); });
    g.strokeStyle = "#5a4a20"; g.lineWidth = 2; g.strokeRect(x, y, w, h);
  }
  function symbol(g, s, x, y, r) {
    g.save(); g.translate(x, y); g.lineJoin = "round";
    if (s === "7") { g.font = "italic 900 " + Math.round(r * 2.3) + "px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = r * 0.22; g.strokeStyle = "#5a0a08"; g.strokeText("7", 0, r * 0.08); g.fillStyle = "#e02418"; g.fillText("7", 0, r * 0.08); }
    else if (s === "B") { box(g, "#15171c", -r * 1.25, -r * 0.48, r * 2.5, r * 0.96); g.strokeStyle = "#d9b04a"; g.lineWidth = r * 0.1; g.strokeRect(-r * 1.16, -r * 0.4, r * 2.32, r * 0.8); text(g, "BAR", 0, r * 0.29, "#f4d98a", "900 " + Math.round(r * 0.82) + "px sans-serif", "center"); }
    else if (s === "C") { line(g, "#3a7a2e", r * 0.13, [[-r * 0.4, r * 0.3], [r * 0.15, -r * 0.85], [r * 0.5, r * 0.4]]); disc(g, "#8e0f18", -r * 0.42, r * 0.42, r * 0.46); disc(g, "#8e0f18", r * 0.48, r * 0.5, r * 0.46); disc(g, "#d8202c", -r * 0.46, r * 0.36, r * 0.38); disc(g, "#d8202c", r * 0.44, r * 0.44, r * 0.38); disc(g, "#ffb0a8", -r * 0.58, r * 0.22, r * 0.1); disc(g, "#ffb0a8", r * 0.32, r * 0.3, r * 0.1); g.fillStyle = "#4e9a3a"; g.beginPath(); g.ellipse(r * 0.52, -r * 0.8, r * 0.44, r * 0.18, 0.35, 0, 7); g.fill(); }
    else if (s === "L") { g.fillStyle = "#b8860b"; g.beginPath(); g.moveTo(-r * 0.85, r * 0.5); g.quadraticCurveTo(-r * 0.55, r * 0.3, -r * 0.5, -r * 0.25); g.arc(0, -r * 0.28, r * 0.5, Math.PI, 0); g.quadraticCurveTo(r * 0.55, r * 0.3, r * 0.85, r * 0.5); g.closePath(); g.fill(); g.fillStyle = "#ffd24a"; g.beginPath(); g.ellipse(-r * 0.1, -r * 0.15, r * 0.3, r * 0.5, 0, 0, 7); g.fill(); disc(g, "#8a5f08", 0, r * 0.62, r * 0.17); }
    else if (s === "D") { const p = function (c, q) { g.fillStyle = c; g.beginPath(); q.forEach(function (a, i) { if (i) g.lineTo(a[0] * r, a[1] * r); else g.moveTo(a[0] * r, a[1] * r); }); g.fill(); }; p("#2b8fc8", [[-0.95, -0.2], [-0.5, -0.7], [0.5, -0.7], [0.95, -0.2], [0, 0.85]]); p("#8fdcff", [[-0.5, -0.7], [0.5, -0.7], [0.35, -0.2], [-0.35, -0.2]]); p("#5cc0ee", [[-0.35, -0.2], [0.35, -0.2], [0, 0.85]]); p("#d6f4ff", [[-0.5, -0.7], [-0.35, -0.2], [-0.95, -0.2]]); }
    else { const c = { A: "#c8322a", K: "#2a62b8", Q: "#7a3aa8", J: "#2f8a4a" }[s] || "#333"; text(g, s, 0, r * 0.62, c, "900 " + Math.round(r * 1.8) + "px Georgia, serif", "center"); }
    g.restore();
  }
  // a video machine's face: 5 reels of 3, the name across the top, the meters under them
  function slotFace(g, name, c0, c1, gold, grid) {
    const gr = g.createLinearGradient(0, 0, 0, CH); gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr; g.fillRect(0, 0, CW, CH);
    g.save(); g.globalAlpha = 0.22; g.translate(CW / 2, 20); for (let i = 0; i < 18; i++) { g.rotate(Math.PI / 9); g.fillStyle = gold; g.beginPath(); g.moveTo(0, 0); g.lineTo(-13, 420); g.lineTo(13, 420); g.fill(); } g.restore();
    g.lineWidth = 5; g.strokeStyle = "rgba(0,0,0,0.6)"; g.font = "italic 900 25px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.strokeText(name, CW / 2, 29); g.fillStyle = gold; g.fillText(name, CW / 2, 29);
    box(g, gold, 21, 39, CW - 42, 154); box(g, "#120a08", 25, 43, CW - 50, 146);
    for (let c = 0; c < 5; c++) reel(g, 29 + c * 65.6, 46, 62, 140, grid[c].split(""));
    line(g, "rgba(255,60,40,0.85)", 2.5, [[21, 116], [CW - 21, 116]]);
    [["CREDIT", "1,240"], ["BET", "25"], ["WIN", "0"]].forEach(function (q, i) { const x = 25 + i * 114; box(g, "#0a0706", x, 201, 106, 31); g.strokeStyle = gold; g.lineWidth = 1.5; g.strokeRect(x, 201, 106, 31); text(g, q[0], x + 6, 211, "#d9c9a0", "700 8px sans-serif"); text(g, q[1], x + 100, 227, "#ff8a4a", "700 17px monospace", "right"); });
  }

  const PAINT = {
    desk: function (g, r) {
      const gr = g.createLinearGradient(0, 0, CW, CH); gr.addColorStop(0, "#1c4a78"); gr.addColorStop(0.6, "#2f7aa8"); gr.addColorStop(1, "#7ab8c8"); g.fillStyle = gr; g.fillRect(0, 0, CW, CH);
      for (let i = 0; i < 5; i++) { box(g, ["#e8c15a", "#e8edf2", "#d8685a", "#8ac07a", "#e8edf2"][i], 12, 12 + i * 36, 16, 15); box(g, "rgba(255,255,255,0.8)", 9, 31 + i * 36, 22, 2.5); }
      box(g, "rgba(0,0,0,0.25)", 73, 33, 286, 176); box(g, "#f6f7f9", 68, 28, 286, 176); box(g, "#dfe4ea", 68, 28, 286, 15); text(g, "Accounts", 76, 39, "#3a4450", "600 9px sans-serif"); box(g, "#d85a4a", 341, 32, 8, 7);
      box(g, "#eaedf1", 68, 43, 66, 161); for (let i = 0; i < 7; i++) box(g, i === 2 ? "#3f86d8" : "#a8b2bd", 76, 52 + i * 14, 34 + r() * 16, 3.5);
      for (let i = 0; i < 10; i++) { if (i & 1) box(g, "#eff2f5", 136, 49 + i * 15, 218, 15); box(g, "#5a6572", 142, 55 + i * 15, 60 + r() * 40, 3); box(g, "#9aa5b1", 256, 55 + i * 15, 34, 3); box(g, i % 3 ? "#4a9a62" : "#c86a3a", 310, 54 + i * 15, 26, 5); }
      taskbar(g);
    },
    sheet: function (g, r) {
      box(g, "#ffffff", 0, 0, CW, CH); box(g, "#1f7246", 0, 0, CW, 20); text(g, "Quarter summary", 10, 14, "#ffffff", "600 11px sans-serif"); box(g, "#f0f2f1", 0, 20, CW, 26); for (let i = 0; i < 12; i++) box(g, "#a8b0ac", 10 + i * 20, 28, 11, 9);
      box(g, "#e6e9e7", 0, 46, CW, 12); for (let c = 0; c < 8; c++) text(g, "ABCDEFGH"[c], 47 + c * 45, 55, "#5a6460", "9px sans-serif", "center");
      for (let i = 0; i < 12; i++) { const y = 58 + i * 14; box(g, "#e6e9e7", 0, y, 24, 14); text(g, String(i + 1), 12, y + 10, "#5a6460", "8px sans-serif", "center"); box(g, "#dfe3e1", 0, y + 13, CW, 1); }
      box(g, "#cfe6d8", 24, 58, CW - 24, 13);
      for (let c = 0; c < 9; c++) box(g, "#dfe3e1", 24 + c * 45, 46, 1, 168);
      for (let i = 0; i < 11; i++) { box(g, "#3d4744", 29, 63 + i * 14, 20 + r() * 18, 3.5); for (let c = 1; c < 4; c++) text(g, String(((r() * 900) | 0) + 100), 24 + (c + 1) * 45 - 5, 68 + i * 14, i ? "#3d4744" : "#1f5a3a", (i ? "" : "700 ") + "9px sans-serif", "right"); }
      box(g, "#ffffff", 208, 84, 164, 112); g.strokeStyle = "#c0c8c4"; g.lineWidth = 1; g.strokeRect(208.5, 84.5, 164, 112); for (let i = 0; i < 7; i++) { const h = 20 + r() * 62; box(g, "#3a9a68", 222 + i * 20, 184 - h, 11, h); } line(g, "#8a9490", 1, [[216, 184], [364, 184]]);
      box(g, "#217346", 0, CH - 12, CW, 12);
    },
    mail: function (g, r) {
      box(g, "#ffffff", 0, 0, CW, CH); bar(g, "Inbox"); box(g, "#eef1f5", 0, 20, 74, CH); ["Inbox 14", "Sent", "Drafts", "Archive", "Junk"].forEach(function (s, i) { if (!i) box(g, "#cfe0f5", 0, 30, 74, 18); text(g, s, 10, 43 + i * 19, "#33404e", "10px sans-serif"); });
      for (let i = 0; i < 6; i++) { const y = 20 + i * 34; box(g, i === 1 ? "#dcebfb" : "#ffffff", 75, y, 116, 34); box(g, "#dfe5ec", 75, y + 33, 116, 1); disc(g, ["#c86a4a", "#4a8ac8", "#5aa06a", "#8a6ac0", "#c8a04a", "#5a7a8a"][i], 87, y + 14, 7); box(g, "#2b3744", 99, y + 8, 40 + r() * 22, 4); box(g, "#8a95a2", 99, y + 17, 76, 3); box(g, "#b4bdc8", 99, y + 24, 56, 3); }
      box(g, "#dfe5ec", 191, 20, 1, CH); text(g, "Thursday's delivery", 202, 42, "#1f2a36", "700 13px sans-serif"); disc(g, "#4a8ac8", 210, 60, 8); box(g, "#3a4654", 224, 55, 66, 4); box(g, "#9aa5b1", 224, 63, 48, 3); para(g, r, 202, 82, 168, 11, 10, "#5a6673", 3); box(g, "#2b6fc0", 202, 204, 52, 16); text(g, "Reply", 228, 215, "#ffffff", "600 9px sans-serif", "center"); taskbar(g);
    },
    doc: function (g, r) {
      box(g, "#c9cfd6", 0, 0, CW, CH); bar(g, "Report"); box(g, "#f2f4f7", 0, 20, CW, 24); for (let i = 0; i < 14; i++) box(g, "#a3adb8", 10 + i * 19, 27, 10, 9);
      box(g, "rgba(0,0,0,0.18)", 99, 55, 192, 190); box(g, "#ffffff", 96, 52, 192, 190); text(g, "INCIDENT REPORT", 114, 76, "#202a36", "700 12px Georgia, serif"); line(g, "#2b579a", 1.5, [[114, 83], [270, 83]]); para(g, r, 114, 93, 156, 6, 8, "#5a6470", 2.6);
      box(g, "#e6eaee", 114, 146, 70, 46); box(g, "#93a4b4", 119, 151, 60, 36); para(g, r, 192, 148, 78, 6, 8, "#5a6470", 2.6); para(g, r, 114, 202, 156, 3, 8, "#5a6470", 2.6); taskbar(g);
    },
    chart: function (g, r) {
      box(g, "#0c131c", 0, 0, CW, CH); text(g, "PORT AUTH 41.20", 12, 20, "#e8eef5", "700 13px monospace"); text(g, "+1.86%", 142, 20, "#3fd08a", "700 13px monospace");
      for (let i = 0; i < 6; i++) box(g, "#1b2735", 12, 34 + i * 27, 256, 1); for (let i = 0; i < 8; i++) box(g, "#16202c", 12 + i * 36, 32, 1, 140);
      let v = 130; const ma = []; for (let i = 0; i < 40; i++) { const o = v; v = Math.max(44, Math.min(160, v + (r() - 0.56) * 17)); const up = v < o, x = 15 + i * 6.3, c = up ? "#3fd08a" : "#e8596a"; box(g, c, x + 1.6, Math.min(o, v) - 4 - r() * 5, 1, Math.abs(v - o) + 9 + r() * 6); box(g, c, x, Math.min(o, v), 4.2, Math.max(1.5, Math.abs(v - o))); ma.push([x + 2, (o + v) / 2 + 7]); box(g, up ? "#1f6a4a" : "#72303c", x, 218 - r() * 32, 4.2, 40); }
      box(g, "#0c131c", 0, 218, CW, 30); line(g, "#e8b84a", 1.5, ma); for (let i = 0; i < 11; i++) { const y = 42 + i * 17, dn = r() < 0.45; text(g, ["HRB", "KEEL", "VLT", "MRDN", "ORE", "FTHM", "CAP", "SND", "DWN", "RIG", "TAR"][i], 282, y, "#b8c6d4", "10px monospace"); text(g, (dn ? "-" : "+") + (r() * 4).toFixed(2), 374, y, dn ? "#e8596a" : "#3fd08a", "10px monospace", "right"); }
    },
    map: function (g, r) {
      box(g, "#101a24", 0, 0, CW, CH); g.fillStyle = "#16324a"; g.beginPath(); g.moveTo(0, 170); g.bezierCurveTo(90, 150, 120, 215, 210, 196); g.bezierCurveTo(300, 176, 330, 130, 384, 140); g.lineTo(384, 240); g.lineTo(0, 240); g.fill();
      for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { const x = 14 + i * 32, y = 34 + j * 28; if (y > 150 && x > 230 || r() < 0.08) continue; box(g, "#223241", x, y, 26, 22); if (r() < 0.6) box(g, "#2b3f50", x + 3, y + 3, 9, 7); if (r() < 0.6) box(g, "#2b3f50", x + 14, y + 8, 9, 11); }
      line(g, "#c8a24a", 3, [[0, 88], [120, 88], [170, 118], [292, 118]]); line(g, "#c8a24a", 3, [[140, 26], [140, 180]]);
      [[70, 60, "#4ab0ff"], [186, 88, "#4ab0ff"], [240, 60, "#4ab0ff"], [140, 145, "#ff5a4a"]].forEach(function (q) { g.globalAlpha = 0.3; disc(g, q[2], q[0], q[1], 10); g.globalAlpha = 1; disc(g, q[2], q[0], q[1], 4.5); disc(g, "#ffffff", q[0], q[1], 1.6); });
      box(g, "#0b1118", 0, 0, CW, 22); text(g, "DISPATCH", 10, 15, "#dfe9f3", "700 11px sans-serif"); text(g, "3 UNITS  1 OPEN", 296, 15, "#ffb04a", "700 10px monospace", "right"); box(g, "#0d151d", 306, 22, 78, 218); for (let i = 0; i < 8; i++) { box(g, i === 1 ? "#4a1f1f" : "#16212c", 310, 28 + i * 25, 70, 21); disc(g, i === 1 ? "#ff5a4a" : i % 3 ? "#4ab0ff" : "#4ad08a", 317, 38 + i * 25, 3); box(g, "#a9b8c6", 325, 33 + i * 25, 34 + r() * 14, 3.5); box(g, "#5f707f", 325, 41 + i * 25, 26 + r() * 20, 3); }
    },
    cctv: function (g, r) { box(g, "#050606", 0, 0, CW, CH); for (let i = 0; i < 4; i++) camView(g, (i & 1) * 193, (i >> 1) * 121, 191, 119, i, r); },
    cam1: function (g, r) { camView(g, 0, 0, CW, CH, 0, r); },
    cam2: function (g, r) { camView(g, 0, 0, CW, CH, 1, r); },
    net: function (g, r) {
      box(g, "#0b1016", 0, 0, CW, CH); text(g, "SYSTEM STATUS", 12, 18, "#dfe9f3", "700 11px sans-serif"); text(g, "ALL SERVICES UP", 372, 18, "#4ad08a", "700 10px monospace", "right");
      for (let k = 0; k < 2; k++) { const y = 28 + k * 78; box(g, "#121b25", 12, y, 224, 70); for (let i = 1; i < 4; i++) box(g, "#1e2b39", 12, y + i * 17, 224, 1); const p = [[12, y + 70]]; for (let i = 0; i <= 44; i++) p.push([12 + i * 5.09, y + 44 - Math.sin(i * 0.4 + k) * 12 - r() * 16]); p.push([236, y + 70]); g.fillStyle = k ? "rgba(224,150,60,0.28)" : "rgba(70,170,240,0.28)"; g.beginPath(); p.forEach(function (q, i) { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.fill(); line(g, k ? "#e8a04a" : "#4ab0f0", 1.8, p.slice(1, -1)); }
      for (let i = 0; i < 48; i++) box(g, r() < 0.06 ? "#e8a04a" : r() < 0.03 ? "#e8596a" : "#2f9a62", 248 + (i % 8) * 16, 28 + ((i / 8) | 0) * 13, 13, 10);
      for (let i = 0; i < 6; i++) { box(g, "#1a2532", 248, 114 + i * 15, 124, 8); box(g, "#4ab0f0", 248, 114 + i * 15, 124 * (0.2 + r() * 0.7), 8); }
      for (let i = 0; i < 5; i++) { text(g, "22:4" + i, 12, 206 - 14 + i * 11, "#5f7488", "9px monospace"); box(g, "#7f94a8", 44, 187 + i * 11, 90 + r() * 160, 3); }
    },
    radar: function (g, r) {
      box(g, "#04120c", 0, 0, CW, CH); for (let i = 1; i < 6; i++) { g.strokeStyle = "rgba(70,220,140,0.35)"; g.lineWidth = 1; g.beginPath(); g.arc(150, 120, i * 22, 0, 7); g.stroke(); } line(g, "rgba(70,220,140,0.3)", 1, [[40, 120], [260, 120]]); line(g, "rgba(70,220,140,0.3)", 1, [[150, 10], [150, 230]]);
      for (let i = 0; i < 22; i++) { g.fillStyle = "rgba(70,230,140," + (0.02 + i * 0.012).toFixed(3) + ")"; g.beginPath(); g.moveTo(150, 120); g.arc(150, 120, 110, -1.5 + i * 0.03, -1.44 + i * 0.03); g.fill(); }
      [[196, 78, "HA 214"], [104, 92, "CG 07"], [168, 170, "FD 903"], [84, 152, "N41K"], [226, 132, "HA 88"]].forEach(function (q) { box(g, "#b8ffd8", q[0] - 2.5, q[1] - 2.5, 5, 5); line(g, "#5ad89a", 1, [[q[0], q[1]], [q[0] + 12, q[1] - 9]]); text(g, q[2], q[0] + 14, q[1] - 8, "#8af0ba", "9px monospace"); text(g, String(100 + ((r() * 240) | 0)), q[0] + 14, q[1] + 2, "#5ab88a", "9px monospace"); });
      for (let i = 0; i < 9; i++) { box(g, "#0b2418", 286, 18 + i * 24, 88, 19); text(g, ["HA 214", "CG 07", "FD 903", "N41K", "HA 88", "TR 510", "HA 12", "FD 66", "N7GM"][i], 291, 31 + i * 24, "#8af0ba", "10px monospace"); }
    },
    vitals: function (g) {
      box(g, "#05080b", 0, 0, CW, CH); const w = 288;
      const tr = function (y, c, f) { const p = []; for (let x = 0; x <= w; x += 2) p.push([x, y - f((x % 72) / 72)]); line(g, c, 2, p); };
      tr(52, "#4ae06a", function (t) { return t < 0.1 ? Math.sin(t * 31) * 5 : t > 0.2 && t < 0.24 ? -7 : t >= 0.24 && t < 0.3 ? 34 * (1 - Math.abs(t - 0.27) / 0.03) : t >= 0.3 && t < 0.35 ? -9 : t > 0.5 && t < 0.68 ? Math.sin((t - 0.5) * 17.4) * 8 : 0; });
      tr(118, "#4ab8ff", function (t) { return 26 * Math.exp(-Math.pow((t - 0.25) / 0.12, 2)) + 11 * Math.exp(-Math.pow((t - 0.52) / 0.1, 2)); });
      tr(178, "#ffd84a", function (t) { return 12 * Math.sin(t * 6.283); });
      [["HR", "72", "#4ae06a"], ["SpO2", "98", "#4ab8ff"], ["RESP", "16", "#ffd84a"]].forEach(function (q, i) { text(g, q[0], 300, 22 + i * 64, q[2], "700 11px sans-serif"); text(g, q[1], 374, 58 + i * 64, q[2], "700 40px sans-serif", "right"); });
      text(g, "NIBP 118/76", 12, 222, "#f0f0f0", "700 18px sans-serif"); text(g, "36.8 C", 374, 222, "#f0a0c0", "700 18px sans-serif", "right");
    },
    bag: function (g) {
      box(g, "#f4f6f8", 0, 0, CW, CH); g.globalAlpha = 0.85; box(g, "#e8a860", 26, 60, 150, 116); box(g, "#f6cf9a", 36, 72, 130, 92); g.globalAlpha = 0.6; box(g, "#3a78c0", 52, 84, 54, 34); box(g, "#4a9a5a", 116, 90, 34, 58); g.globalAlpha = 0.9; g.strokeStyle = "#2a4a7a"; g.lineWidth = 3; g.strokeRect(60, 128, 42, 24); disc(g, "#2a4a7a", 76, 140, 6); g.globalAlpha = 0.8; box(g, "#e89a50", 214, 96, 140, 88); box(g, "#f4c890", 222, 104, 124, 72); g.globalAlpha = 0.95;
      g.fillStyle = "#1a3a6a"; g.beginPath(); g.moveTo(244, 124); g.lineTo(308, 124); g.lineTo(308, 137); g.lineTo(272, 137); g.lineTo(266, 163); g.lineTo(248, 163); g.lineTo(253, 137); g.lineTo(244, 137); g.fill(); g.globalAlpha = 1; g.strokeStyle = "#e02a20"; g.lineWidth = 3; g.strokeRect(236, 114, 84, 58); box(g, "#22303e", 0, 0, CW, 22); text(g, "LANE 1", 10, 15, "#ffffff", "700 11px sans-serif"); text(g, "CHECK BAG", 374, 15, "#ff7a6a", "700 11px sans-serif", "right"); box(g, "#dfe4e9", 0, 214, CW, 26); for (let i = 0; i < 9; i++) box(g, "#8a97a4", 12 + i * 40, 221, 26, 12);
    },
    film: function (g) {
      box(g, "#0a1016", 0, 0, CW, CH); const gr = g.createRadialGradient(192, 120, 20, 192, 120, 150); gr.addColorStop(0, "#3d5566"); gr.addColorStop(1, "#070b10"); g.fillStyle = gr; g.fillRect(60, 6, 264, 228); g.globalAlpha = 0.9; disc(g, "#0b1218", 148, 118, 44); disc(g, "#0b1218", 236, 118, 44); box(g, "#0b1218", 112, 110, 64, 70); box(g, "#0b1218", 208, 110, 64, 70); g.globalAlpha = 0.6; g.fillStyle = "#c8dbe6"; g.beginPath(); g.ellipse(206, 150, 26, 34, 0.5, 0, 7); g.fill();
      g.strokeStyle = "rgba(214,232,242,0.65)"; g.lineWidth = 5; for (let i = 0; i < 8; i++) { g.beginPath(); g.ellipse(150, 72 + i * 17, 52, 12, 0.25, Math.PI * 0.95, Math.PI * 1.95); g.stroke(); g.beginPath(); g.ellipse(234, 72 + i * 17, 52, 12, -0.25, Math.PI * 1.05, Math.PI * 2.05); g.stroke(); } for (let i = 0; i < 13; i++) box(g, "rgba(226,240,248,0.8)", 184, 18 + i * 17, 16, 12); line(g, "rgba(226,240,248,0.85)", 7, [[186, 48], [136, 38], [96, 52]]); line(g, "rgba(226,240,248,0.85)", 7, [[198, 48], [248, 38], [288, 52]]); g.globalAlpha = 1; text(g, "L", 300, 30, "#ffffff", "700 18px sans-serif");
    },
    till: function (g, r) {
      box(g, "#e9edf1", 0, 0, CW, CH); box(g, "#23364a", 0, 0, CW, 24); text(g, "Sale 0417", 10, 16, "#ffffff", "700 12px sans-serif"); box(g, "#ffffff", 8, 32, 150, 160); for (let i = 0; i < 7; i++) { box(g, "#3b4753", 16, 42 + i * 19, 50 + r() * 34, 4); text(g, (2 + r() * 30).toFixed(2), 150, 48 + i * 19, "#25303b", "10px monospace", "right"); } box(g, "#23364a", 8, 198, 150, 32); text(g, "TOTAL", 16, 219, "#ffffff", "700 12px sans-serif"); text(g, "$ 64.80", 150, 219, "#8af0ba", "700 16px monospace", "right");
      for (let i = 0; i < 16; i++) { const x = 168 + (i % 4) * 53, y = 32 + ((i / 4) | 0) * 42; box(g, ["#d9785a", "#5a9ad0", "#6ab07a", "#d0a84a"][(i * 7 + ((i / 4) | 0)) % 4], x, y, 48, 37); box(g, "rgba(255,255,255,0.9)", x + 6, y + 24, 30, 4); } box(g, "#2f9a5a", 168, 202, 154, 28); text(g, "PAY", 245, 222, "#ffffff", "700 15px sans-serif", "center"); box(g, "#c04a3a", 327, 202, 48, 28);
    },
    atm: function (g) {
      const gr = g.createLinearGradient(0, 0, 0, CH); gr.addColorStop(0, "#0f3f86"); gr.addColorStop(1, "#1f6fc8"); g.fillStyle = gr; g.fillRect(0, 0, CW, CH); text(g, "Choose a service", CW / 2, 44, "#ffffff", "700 23px sans-serif", "center"); line(g, "rgba(255,255,255,0.35)", 1, [[40, 58], [344, 58]]);
      ["Withdraw", "Deposit", "Balance", "Transfer", "Statement", "Cancel"].forEach(function (s, i) { const x = i % 2 ? 202 : 12, y = 72 + ((i / 2) | 0) * 50; box(g, i === 5 ? "#b8402e" : "#e8f0fa", x, y, 170, 38); text(g, s, x + 85, y + 25, i === 5 ? "#ffffff" : "#123a72", "700 17px sans-serif", "center"); }); text(g, "Shield the keypad with your hand", CW / 2, 231, "#cfe0f6", "11px sans-serif", "center");
    },
    slot0: function (g) { slotFace(g, "DIAMOND SEVENS", "#7a0f1c", "#22040a", "#ffd76a", ["7BC", "D7L", "B7D", "C7B", "LDC"]); },
    slot1: function (g) { slotFace(g, "RIVER QUEEN", "#0f4a8a", "#061226", "#ffe08a", ["AKD", "QDJ", "KDA", "JDQ", "DAK"]); },
    slot2: function (g) { slotFace(g, "MIDNIGHT GOLD", "#4a1a72", "#12041f", "#ffcf5a", ["LQ7", "K7A", "LBL", "AL7", "7KL"]); },
    slot3: function (g) { slotFace(g, "LUCKY ORCHARD", "#16663a", "#052012", "#fff08a", ["CLB", "LCC", "CBL", "BCL", "C7C"]); },
    // four framed prints: a coast, a colour field, a street at dusk, a black and white bridge
    art0: function (g, r) {
      const s = g.createLinearGradient(0, 0, 0, 130); s.addColorStop(0, "#7fa3b8"); s.addColorStop(1, "#ecd9b8"); g.fillStyle = s; g.fillRect(0, 0, CW, 130); disc(g, "#f7ecd0", 282, 92, 16); box(g, "#3f7486", 0, 128, CW, 112); for (let i = 0; i < 70; i++) box(g, "rgba(236,226,196," + (0.12 + r() * 0.35).toFixed(2) + ")", 210 + (r() - 0.5) * (60 + i * 3), 130 + r() * 56, 8 + r() * 22, 1.6);
      g.fillStyle = "#4b6a52"; g.beginPath(); g.moveTo(0, 96); g.quadraticCurveTo(70, 66, 132, 118); g.lineTo(178, 132); g.lineTo(0, 150); g.fill(); g.fillStyle = "#d8c69c"; g.beginPath(); g.moveTo(0, 176); g.quadraticCurveTo(140, 168, 384, 206); g.lineTo(384, 240); g.lineTo(0, 240); g.fill(); for (let i = 0; i < 90; i++) { const x = r() * 200; line(g, r() < 0.5 ? "#6d7f4a" : "#8d9a5c", 1.6, [[x, 240], [x + (r() - 0.4) * 18, 206 - r() * 24]]); } g.fillStyle = "#f8f5ec"; g.beginPath(); g.moveTo(318, 134); g.lineTo(318, 100); g.lineTo(338, 131); g.fill(); box(g, "#5a3a2a", 310, 134, 30, 4);
    },
    art1: function (g, r) { box(g, "#e9dfcc", 0, 0, CW, CH); [["#b7472a", 24, 22, 336, 92], ["#1f2d3d", 24, 122, 336, 62], ["#d9a13b", 24, 192, 336, 28]].forEach(function (q) { for (let i = 0; i < 260; i++) { g.globalAlpha = 0.16; box(g, i % 5 ? q[0] : "#ffffff", q[1] + r() * 10 - 5, q[2] + r() * (q[4] - 4), q[3] - r() * 14, 2 + r() * 5); } }); g.globalAlpha = 1; },
    art2: function (g, r) {
      const s = g.createLinearGradient(0, 0, 0, CH); s.addColorStop(0, "#27304f"); s.addColorStop(0.55, "#b86a58"); s.addColorStop(1, "#3a2a33"); g.fillStyle = s; g.fillRect(0, 0, CW, CH); let x = 0; while (x < CW) { const w = 22 + r() * 34, h = 60 + r() * 110, c = 20 + ((r() * 22) | 0); box(g, "rgb(" + c + "," + (c + 3) + "," + (c + 14) + ")", x, 196 - h, w, h + 4); for (let a = x + 4; a < x + w - 5; a += 7) for (let b = 200 - h; b < 186; b += 10) if (r() < 0.42) box(g, r() < 0.8 ? "#f2c878" : "#cfe4f2", a, b, 3, 5); x += w + 1; } box(g, "#1c1a22", 0, 196, CW, 44); for (let i = 0; i < 46; i++) box(g, ["rgba(242,190,110,0.35)", "rgba(224,80,60,0.35)", "rgba(200,224,240,0.3)"][i % 3], r() * CW, 198 + r() * 34, 3, 6 + r() * 16);
    },
    art3: function (g) {
      const s = g.createLinearGradient(0, 0, 0, CH); s.addColorStop(0, "#dcdcda"); s.addColorStop(1, "#8b8b89"); g.fillStyle = s; g.fillRect(0, 0, CW, CH); box(g, "#6f6f6d", 0, 178, CW, 62); [104, 288].forEach(function (x) { box(g, "#1d1d1c", x - 7, 34, 5, 150); box(g, "#1d1d1c", x + 3, 34, 5, 150); for (let i = 0; i < 4; i++) box(g, "#1d1d1c", x - 7, 46 + i * 34, 15, 4); }); box(g, "#232322", 0, 154, CW, 6);
      const cab = function (x0, y0, x1, y1, dip) { const p = []; for (let i = 0; i <= 30; i++) { const t = i / 30, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + dip * 4 * t * (1 - t); p.push([x, y]); if (i % 2) line(g, "#3c3c3b", 1, [[x, y], [x, 154]]); } line(g, "#1a1a19", 2.6, p); }; cab(104, 38, 288, 38, 100); cab(-40, 150, 104, 38, 22); cab(288, 38, 430, 150, 22); for (let i = 0; i < 30; i++) box(g, "rgba(255,255,255,0.14)", (i * 73) % CW, 186 + (i * 29) % 50, 40, 1.5);
    },
  };
  Object.assign(PAINT, {
    pays: function (g) {
      const gr = g.createLinearGradient(0, 0, 0, CH); gr.addColorStop(0, "#1a1430"); gr.addColorStop(1, "#4a1526"); g.fillStyle = gr; g.fillRect(0, 0, CW, CH); text(g, "GRAND", 96, 34, "#ffd76a", "italic 900 19px Georgia, serif", "center"); text(g, "MAJOR", 288, 34, "#ffb0a0", "italic 900 19px Georgia, serif", "center");
      [[10, "$ 48,216.07"], [202, "$ 3,940.55"]].forEach(function (q) { box(g, "#0a0608", q[0], 42, 172, 40); g.strokeStyle = "#d9b04a"; g.lineWidth = 2; g.strokeRect(q[0], 42, 172, 40); text(g, q[1], q[0] + 86, 71, "#ff9a4a", "700 23px monospace", "center"); });
      [["7", "500"], ["D", "250"], ["B", "100"], ["L", "50"], ["C", "25"], ["A", "10"]].forEach(function (q, i) { const x = 14 + (i % 2) * 192, y = 94 + ((i / 2) | 0) * 48; box(g, "rgba(255,255,255,0.07)", x - 4, y, 172, 43); for (let k = 0; k < 3; k++) symbol(g, q[0], x + 16 + k * 33, y + 22, 13); text(g, q[1], x + 160, y + 29, "#ffe9a8", "900 21px Georgia, serif", "right"); });
    },
    login: function (g) { const gr = g.createLinearGradient(0, 0, CW, CH); gr.addColorStop(0, "#10202e"); gr.addColorStop(1, "#274a5e"); g.fillStyle = gr; g.fillRect(0, 0, CW, CH); text(g, "10:42", CW / 2, 74, "#ffffff", "300 46px sans-serif", "center"); text(g, "Tuesday", CW / 2, 96, "#cfdde6", "14px sans-serif", "center"); disc(g, "#8aa4b4", CW / 2, 136, 20); disc(g, "#dfe9ef", CW / 2, 131, 7); g.fillStyle = "#dfe9ef"; g.beginPath(); g.arc(CW / 2, 152, 12, Math.PI, 0); g.fill(); box(g, "rgba(255,255,255,0.92)", 122, 168, 140, 20); for (let i = 0; i < 7; i++) disc(g, "#33475a", 134 + i * 10, 178, 2.6); box(g, "#3f86d8", 242, 168, 20, 20); },
    plan: function (g) {
      box(g, "#e9edf0", 0, 0, CW, CH); for (let i = 0; i < 40; i++) { box(g, "#d5dde2", i * 10, 0, 1, CH); if (i < 24) box(g, "#d5dde2", 0, i * 10, CW, 1); } const w = function (p) { line(g, "#23384c", 4, p); }; w([[30, 26], [300, 26], [300, 214], [30, 214], [30, 26]]); w([[30, 90], [96, 90]]); w([[122, 90], [190, 90], [190, 26]]); w([[190, 90], [190, 122]]); w([[190, 148], [190, 214]]); w([[190, 150], [236, 150]]); w([[260, 150], [300, 150]]); w([[96, 150], [30, 150]]); w([[96, 214], [96, 176]]);
      g.strokeStyle = "#23384c"; g.lineWidth = 1.2; [[96, 90, 26, 0, 1.57], [190, 122, 26, 0, 1.57], [236, 150, 24, -1.57, 0]].forEach(function (q) { g.beginPath(); g.arc(q[0], q[1], q[2], q[3], q[4]); g.stroke(); }); disc(g, "#23384c", 246, 58, 15); disc(g, "#e9edf0", 246, 58, 11); line(g, "#c22f24", 2.6, [[64, 236], [64, 184], [142, 184], [142, 120], [212, 120], [212, 62], [226, 60]]); g.strokeStyle = "#c22f24"; g.lineWidth = 3; g.beginPath(); g.arc(246, 58, 25, 0, 7); g.stroke();
      [["LOBBY", 112, 200], ["OFFICE", 78, 62], ["VAULT", 246, 100], ["STAIR", 60, 130], ["GUARD", 246, 186]].forEach(function (q) { text(g, q[0], q[1], q[2], "#23384c", "700 9px sans-serif", "center"); }); text(g, "GROUND", 314, 40, "#23384c", "700 11px sans-serif"); text(g, "1 : 200", 314, 56, "#5a6c7c", "10px sans-serif"); for (let i = 0; i < 6; i++) { disc(g, "#c22f24", 320, 84 + i * 21, 6); text(g, String(i + 1), 320, 87.5 + i * 21, "#ffffff", "700 9px sans-serif", "center"); box(g, "#7f8f9d", 332, 81 + i * 21, 42 - (i * 11) % 17, 4); }
    },
    world: function (g, r) {
      box(g, "#07131f", 0, 0, CW, CH); for (let i = 1; i < 12; i++) box(g, "#0f2333", i * 32, 0, 1, CH); for (let i = 1; i < 7; i++) box(g, "#0f2333", 0, i * 32, CW, 1);
      // land as a halftone: longitude, latitude, half width, half height
      const L = [[62, 68, 44, 26], [84, 96, 20, 18], [48, 50, 40, 14], [104, 146, 19, 40], [100, 126, 22, 16], [130, 38, 16, 14], [196, 70, 26, 18], [200, 126, 24, 38], [190, 106, 28, 16], [264, 62, 62, 26], [250, 92, 26, 18], [286, 98, 26, 20], [330, 60, 26, 18], [332, 166, 26, 17], [308, 128, 18, 8]];
      for (let y = 22; y < 206; y += 6) for (let x = 8; x < 378; x += 6) if (L.some(function (q) { return Math.pow((x - q[0]) / q[2], 2) + Math.pow((y - q[1]) / q[3], 2) < 0.9 + r() * 0.22; })) box(g, "#2f7a9a", x, y, 4, 4);
      [[74, 80, 196, 66], [196, 66, 266, 88], [266, 88, 328, 162], [74, 80, 106, 150]].forEach(function (q) { g.strokeStyle = "#ffb84a"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(q[0], q[1]); g.quadraticCurveTo((q[0] + q[2]) / 2, Math.min(q[1], q[3]) - 34, q[2], q[3]); g.stroke(); }); [[74, 80], [196, 66], [266, 88], [328, 162], [106, 150]].forEach(function (q, i) { disc(g, i === 2 ? "#ff5a4a" : "#ffd98a", q[0], q[1], 4); g.strokeStyle = i === 2 ? "#ff5a4a" : "#ffb84a"; g.lineWidth = 1.2; g.beginPath(); g.arc(q[0], q[1], 9, 0, 7); g.stroke(); });
      box(g, "#0c1c2a", 0, 0, CW, 18); text(g, "WATCH", 8, 13, "#dfeaf3", "700 11px sans-serif"); text(g, "14:41 Z", 376, 13, "#ffb84a", "700 11px monospace", "right"); box(g, "#0c1c2a", 0, 214, CW, 26); for (let i = 0; i < 5; i++) { disc(g, i === 2 ? "#ff5a4a" : "#4ad08a", 14 + i * 76, 227, 4); box(g, "#7f9ab0", 24 + i * 76, 225, 44, 4); }
    },
    // a briefing slide, a departures board, a whiteboard somebody has been at, a board of an investigation
    slide: function (g, r) {
      box(g, "#0e2238", 0, 0, CW, CH); box(g, "#c9a24a", 0, 36, CW, 2); text(g, "OPERATION NORTH QUAY", 16, 25, "#ffffff", "700 16px sans-serif"); text(g, "2 / 9", 368, 25, "#8fa8bd", "11px sans-serif", "right");
      box(g, "#1b3a55", 16, 52, 168, 150); for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) if (r() < 0.8) box(g, "#28506f", 20 + i * 27, 57 + j * 29, 19 + r() * 4, 20 + r() * 4);
      line(g, "#ff6a4a", 3, [[30, 190], [86, 190], [86, 130], [140, 130], [140, 84]]); disc(g, "#ff6a4a", 140, 82, 7); g.strokeStyle = "#ff6a4a"; g.lineWidth = 2; g.beginPath(); g.arc(140, 82, 14, 0, 7); g.stroke();
      ["Entry at the loading dock", "Two teams, one vehicle", "Hold the east stairwell", "Channel 6 throughout"].forEach(function (t, i) { box(g, "#c9a24a", 200, 66 + i * 34, 6, 6); text(g, t, 214, 74 + i * 34, "#e6eef5", "13px sans-serif"); }); text(g, "06:30", 200, 206, "#ffb84a", "700 22px monospace");
    },
    depart: function (g) {
      box(g, "#0a0d14", 0, 0, CW, CH); box(g, "#e8b820", 0, 0, CW, 26); text(g, "Departures", 10, 19, "#0a0d14", "700 16px sans-serif"); text(g, "10:42", 374, 19, "#0a0d14", "700 15px monospace", "right");
      [["10:55", "PORT HAVEN", "HA 214", "B4", "BOARDING"], ["11:05", "CAPE ORLO", "CG 07", "A2", "GO TO GATE"], ["11:20", "NEW ALDER", "FD 903", "C1", "ON TIME"], ["11:35", "SANTA RUIZ", "HA 88", "B1", "ON TIME"], ["11:50", "NORTHMERE", "TR 510", "A6", "DELAYED"], ["12:10", "KEEL ISLAND", "HA 12", "C3", "ON TIME"], ["12:25", "PORT HAVEN", "FD 66", "B2", "ON TIME"], ["12:40", "VALE CITY", "CG 41", "A1", "ON TIME"]].forEach(function (q, i) {
        const y = 32 + i * 26; if (i % 2 === 0) box(g, "#141a26", 0, y - 4, CW, 26); text(g, q[0], 10, y + 13, "#ffd95a", "700 13px monospace"); text(g, q[1], 64, y + 13, "#ffffff", "700 12px sans-serif"); text(g, q[2], 186, y + 13, "#b8c4d2", "12px monospace"); text(g, q[3], 250, y + 13, "#ffd95a", "700 13px monospace"); text(g, q[4], 374, y + 13, i < 2 ? "#58e08a" : i === 4 ? "#ff6a5a" : "#b8c4d2", "700 11px sans-serif", "right"); });
    },
    wboard: function (g, r) {
      box(g, "#f7f8f6", 0, 0, CW, CH); g.globalAlpha = 0.05; for (let i = 0; i < 14; i++) { g.strokeStyle = "#2a4a8a"; g.lineWidth = 16; g.beginPath(); g.moveTo(r() * CW, r() * CH); g.lineTo(r() * CW, r() * CH); g.stroke(); } g.globalAlpha = 1;
      const H = "'Comic Sans MS', 'Bradley Hand', cursive"; text(g, "WEEK 14", 22, 36, "#1f3f9a", "700 20px " + H); line(g, "#1f3f9a", 2, [[20, 43], [118, 45]]); ["Rota - swap Thu / Fri", "Radios back to desk", "Order toner!", "Fire drill 10:30", "Keys: ask Dana"].forEach(function (t, i) { g.strokeStyle = "#222"; g.lineWidth = 1.6; g.strokeRect(24, 62 + i * 30, 12, 12); if (i < 3) line(g, "#c22f24", 2.4, [[25, 67 + i * 30], [30, 74 + i * 30], [41, 58 + i * 30]]); text(g, t, 46, 73 + i * 30, "#23272c", "15px " + H); });
      line(g, "#1f3f9a", 2.2, [[246, 34], [246, 128], [368, 130]]); line(g, "#c22f24", 2.6, [[250, 116], [272, 104], [292, 108], [314, 76], [336, 66], [362, 40]]); g.strokeStyle = "#1a7a44"; g.lineWidth = 2.4; g.beginPath(); g.ellipse(306, 176, 50, 24, -0.05, 0, 7); g.stroke(); text(g, "Fri 17:00", 306, 182, "#1a7a44", "700 17px " + H, "center"); line(g, "#1a7a44", 2.2, [[306, 150], [318, 138], [316, 146]]);
    },
    pins: function (g, r) {
      box(g, "#b98a56", 0, 0, CW, CH); for (let i = 0; i < 900; i++) box(g, i % 2 ? "rgba(90,60,30,0.25)" : "rgba(240,210,160,0.25)", r() * CW, r() * CH, 2, 2);
      const P = [[60, 56, 0], [156, 44, 0], [252, 60, 0], [330, 48, 1], [88, 154, 1], [186, 142, 0], [286, 152, 1], [346, 178, 2], [36, 200, 2]], at = [];
      P.forEach(function (q, i) { g.save(); g.translate(q[0], q[1]); g.rotate((r() - 0.5) * 0.16); if (q[2] === 0) { box(g, "#f4f2ea", -27, -32, 54, 66); box(g, ["#7f8c96", "#8a7f74", "#6f7a72"][i % 3], -23, -28, 46, 46); disc(g, "#2f2a28", 0, -9, 10); g.fillStyle = "#2f2a28"; g.beginPath(); g.ellipse(0, 18, 18, 14, 0, Math.PI, 0); g.fill(); box(g, "#555", -16, 24, 32, 3); } else if (q[2] === 1) { box(g, "#fbfaf4", -36, -26, 72, 54); text(g, "CASE 41-B", -30, -13, "#b0261c", "700 9px sans-serif"); for (let k = 0; k < 5; k++) box(g, "#767676", -30, -6 + k * 7, 40 + r() * 20, 2); } else { box(g, "#ffe15a", -20, -20, 40, 40); for (let k = 0; k < 3; k++) box(g, "#4a4430", -14, -10 + k * 8, 16 + r() * 12, 2); } g.restore(); at.push([q[0], q[1] - 28 + (q[2] === 2 ? 12 : 0)]); });
      line(g, "#c21f1a", 1.8, [at[0], at[5], at[1]]); line(g, "#c21f1a", 1.8, [at[5], at[2], at[6]]); line(g, "#c21f1a", 1.8, [at[4], at[5]]); at.forEach(function (q) { disc(g, "#d8241c", q[0], q[1], 3.6); disc(g, "#ff8a7a", q[0] - 1, q[1] - 1, 1.2); });
    },
  });
  const RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  Object.assign(PAINT, {
    rlfelt: function (g) {
      const X = function (x) { return (x + 0.32) / 1.52 * 768; }, Y = function (z) { return (z + 0.52) / 1.04 * 480; }, cw = 1.4 / 12, ch = 0.22, LN = "#e9dfae", F = "Georgia, serif";
      box(g, "#1d5e3a", 0, 0, 768, 480); for (let i = 0; i < 2600; i++) box(g, i % 2 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.05)", (i * 97.3) % 768, (i * 53.9) % 480, 2, 2);
      const cell = function (x0, z0, x1, z1) { g.strokeStyle = LN; g.lineWidth = 2.6; g.strokeRect(X(x0), Y(z0), X(x1) - X(x0), Y(z1) - Y(z0)); };
      g.textBaseline = "middle"; g.textAlign = "center";
      for (let n = 1; n <= 36; n++) { const c = Math.floor((n - 1) / 3), r = 3 - (n - c * 3), x = -0.2 + c * cw, z = -0.33 + r * ch, mx = X(x + cw / 2), my = Y(z + ch / 2); cell(x, z, x + cw, z + ch); g.fillStyle = RED.indexOf(n) >= 0 ? "#a51c1c" : "#131315"; g.beginPath(); g.ellipse(mx, my, 24, 41, 0, 0, 7); g.fill(); g.fillStyle = "#fbf6e2"; g.font = "700 31px " + F; g.fillText(String(n), mx, my + 1); }
      g.strokeStyle = LN; g.beginPath(); g.moveTo(X(-0.2), Y(-0.33)); g.lineTo(X(-0.25), Y(-0.33)); g.quadraticCurveTo(X(-0.315), Y(-0.2), X(-0.315), Y(0)); g.quadraticCurveTo(X(-0.315), Y(0.2), X(-0.25), Y(0.33)); g.lineTo(X(-0.2), Y(0.33)); g.closePath(); g.fillStyle = "#17794a"; g.fill(); g.stroke(); g.fillStyle = "#fbf6e2"; g.font = "700 38px " + F; g.fillText("0", X(-0.257), Y(0));
      ["1st 12", "2nd 12", "3rd 12"].forEach(function (t, i) { cell(-0.2 + i * cw * 4, -0.51, -0.2 + (i + 1) * cw * 4, -0.33); g.fillStyle = LN; g.font = "italic 700 34px " + F; g.fillText(t, X(-0.2 + (i + 0.5) * cw * 4), Y(-0.42)); });
      ["1-18", "EVEN", "", "", "ODD", "19-36"].forEach(function (t, i) { const x = -0.2 + i * cw * 2, mx = X(x + cw), my = Y(0.42); cell(x, 0.33, x + cw * 2, 0.51); if (t) { g.fillStyle = LN; g.font = "700 28px " + F; g.fillText(t, mx, my); } else { g.fillStyle = i === 2 ? "#a51c1c" : "#131315"; g.beginPath(); g.moveTo(mx - 44, my); g.lineTo(mx, my - 30); g.lineTo(mx + 44, my); g.lineTo(mx, my + 30); g.closePath(); g.fill(); g.strokeStyle = LN; g.lineWidth = 2; g.stroke(); } });
    },
    ticket: function (g) {
      box(g, "#0f3a66", 0, 0, CW, CH); box(g, "#ffffff", 0, 0, CW, 34); disc(g, "#0f6fc0", 22, 17, 11); text(g, "M", 22, 22, "#ffffff", "800 14px sans-serif", "center"); text(g, "Tickets", 42, 23, "#123a66", "700 17px sans-serif"); text(g, "14:20", CW - 10, 23, "#123a66", "600 14px sans-serif", "right");
      [["Single ride", "$2.75", "#1f8a4c"], ["Day pass", "$8.00", "#c2571a"], ["Week pass", "$29.00", "#7a2f9a"], ["Top up card", "", "#1f6fb0"]].forEach(function (t, i) { const x = 14 + (i % 2) * 182, y = 48 + ((i / 2) | 0) * 78; box(g, "rgba(0,0,0,0.3)", x + 3, y + 3, 172, 66); box(g, t[2], x, y, 172, 66); text(g, t[0], x + 12, y + 28, "#ffffff", "700 17px sans-serif"); text(g, t[1] || "Touch to add", x + 12, y + 52, "rgba(255,255,255,0.9)", "600 15px sans-serif"); });
      box(g, "#0a2746", 0, CH - 30, CW, 30); text(g, "Cards and notes taken. Change is given in coins.", 14, CH - 11, "#cfe2f4", "12px sans-serif");
    },
    panel: function (g) {
      box(g, "#0c1418", 0, 0, CW, CH); box(g, "#123024", 14, 14, CW - 28, 62); text(g, "SYSTEM READY", 28, 42, "#7dffb0", "700 22px monospace"); text(g, "ALL ZONES CLOSED   21C", 28, 64, "#4fc987", "13px monospace");
      ["1 Front door", "2 Back door", "3 Safe room", "4 Glass", "5 Motion", "6 Smoke"].forEach(function (t, i) { const x = 18 + (i % 2) * 178, y = 100 + ((i / 2) | 0) * 32; disc(g, i === 4 ? "#ffb03a" : "#46e07a", x + 6, y - 4, 5); text(g, t, x + 20, y, "#cfe0e6", "14px sans-serif"); });
      [["ARM", "#a5281f"], ["STAY", "#7a5a14"], ["OFF", "#1f6a3f"]].forEach(function (b, i) { box(g, b[1], 14 + i * 122, 196, 112, 32); text(g, b[0], 70 + i * 122, 217, "#ffffff", "700 15px sans-serif", "center"); });
    },
    scope: function (g) {
      box(g, "#04120c", 0, 0, CW, CH); g.strokeStyle = "rgba(90,200,140,0.28)"; g.lineWidth = 1; for (let i = 0; i <= 10; i++) { g.beginPath(); g.moveTo(10 + i * 30, 10); g.lineTo(10 + i * 30, 230); g.stroke(); } for (let j = 0; j <= 8; j++) { g.beginPath(); g.moveTo(10, 10 + j * 27.5); g.lineTo(310, 10 + j * 27.5); g.stroke(); }
      const A = [], B = []; for (let x = 0; x <= 300; x += 2) { A.push([10 + x, 78 - 42 * Math.sin(x * 0.063) * (0.7 + 0.3 * Math.sin(x * 0.011))]); B.push([10 + x, 176 - ((x / 50 | 0) % 2 ? 26 : -18) + 1.5 * Math.sin(x)]); } line(g, "#ffe25a", 2.4, A); line(g, "#5ad8ff", 2, B);
      [["CH1", "2.0V", "#ffe25a"], ["CH2", "5.0V", "#5ad8ff"], ["TIME", "1ms", "#d8e6df"], ["FREQ", "412Hz", "#d8e6df"]].forEach(function (t, i) { box(g, "#0d2219", 318, 12 + i * 56, 58, 48); text(g, t[0], 324, 30 + i * 56, t[2], "700 11px monospace"); text(g, t[1], 324, 50 + i * 56, "#e8f4ee", "12px monospace"); });
    },
    pump: function (g) {
      box(g, "#0b1722", 0, 0, CW, CH); text(g, "INFUSION", 16, 28, "#8fb6d6", "700 14px sans-serif"); text(g, "A", CW - 16, 28, "#46e07a", "800 18px sans-serif", "right"); text(g, "125", 20, 112, "#ffffff", "700 76px sans-serif"); text(g, "mL/h", 178, 112, "#9fc0d8", "22px sans-serif"); text(g, "VTBI 480 mL", 20, 150, "#cfe0ee", "18px sans-serif"); text(g, "3 h 50 min left", 20, 176, "#cfe0ee", "18px sans-serif");
      box(g, "#1c3448", 20, 196, CW - 40, 16); box(g, "#46b0e0", 20, 196, (CW - 40) * 0.42, 16); for (let i = 0; i < 3; i++) { g.fillStyle = "#46e07a"; g.beginPath(); g.moveTo(272 + i * 28, 62); g.lineTo(290 + i * 28, 76); g.lineTo(272 + i * 28, 90); g.fill(); }
    },
    // the city's lines on a board 1.5 x 1.15 m
    routes: function (g) {
      box(g, "#f6f5f0", 0, 0, CW, CH); box(g, "#1b2b45", 0, 0, CW, 24); text(g, "Lines and stops", 10, 17, "#ffffff", "700 14px sans-serif");
      g.lineCap = "round"; g.lineJoin = "round";
      const L = [["#b3342e", [[20, 60], [120, 60], [160, 100], [364, 100]]], ["#2f5fa8", [[20, 128], [150, 128], [200, 178], [364, 178]]], ["#2fa85f", [[20, 200], [110, 200], [230, 80], [364, 60]]], ["#e8a23a", [[196, 40], [196, 228]]]];
      L.forEach(function (q) { line(g, q[0], 7, q[1]); });
      [[50, 60, "Harbour"], [104, 60, "Fish Market"], [196, 100, ""], [262, 100, "City Hall"], [336, 100, "Airport"], [50, 128, "Eastgate"], [120, 128, "Foundry"], [196, 174, "Speedway"], [270, 178, "The Docks"], [340, 178, "Lowport"], [50, 200, "Stadium"], [140, 170, "Library"], [300, 71, "Northmere"], [196, 214, "South End"]].forEach(function (q) {
        disc(g, "#1d2126", q[0], q[1], 5.5); disc(g, "#ffffff", q[0], q[1], 3.2); text(g, q[2], q[0] + 6, q[1] - 7, "#1d2126", "600 9px sans-serif"); });
      g.strokeStyle = "#c22a22"; g.lineWidth = 3; g.beginPath(); g.arc(196, 100, 12, 0, 7); g.stroke(); text(g, "Central", 212, 130, "#1d2126", "800 12px sans-serif"); text(g, "YOU ARE HERE", 212, 118, "#c22a22", "800 9px sans-serif");
    },
    // a letter chart, squeezed: it hangs 0.44 wide and 0.8 high
    eyechart: function (g) {
      box(g, "#fdfcf4", 0, 0, CW, CH); g.save(); g.scale(CW / 440, CH / 800); let y = 40;
      ["E", "FP", "TOZ", "LPED", "PECFD", "EDFCZP", "FELOPZD", "DEFPOTEC"].forEach(function (t, i) { const z = [150, 112, 84, 64, 50, 40, 31, 24][i]; y += z; for (let k = 0; k < t.length; k++) text(g, t[k], 220 + (k - (t.length - 1) / 2) * z * 1.12, y, "#101214", "700 " + z + "px 'Courier New', monospace", "center"); text(g, String(i + 1), 418, y - z * 0.2, "#8a8d90", "14px sans-serif", "right"); y += 20 - i; if (i === 5) { box(g, "#2f9a4a", 60, y - 6, 320, 5); } });
      g.restore();
    },
    // a jukebox's title strips behind glass: 0.6 x 0.24
    titles: function (g, r) {
      box(g, "#2a0c08", 0, 0, CW, CH); const A = ["Low Tide", "Red Door", "Mile Marker", "Ruby Ann", "Slow Train", "Harbour Lights", "Paper Moon", "One More Dime", "Night Shift", "Dust and Chrome", "Sweet Louise", "Last Call", "Blue Diesel", "County Line", "Velvet Rain"];
      for (let i = 0; i < 15; i++) { const x = 6 + (i % 3) * 126, y = 6 + ((i / 3) | 0) * 47; box(g, "#fff1cf", x, y, 120, 41); box(g, "#b8352f", x, y + 18, 120, 5); text(g, A[i], x + 60, y + 14, "#241612", "700 12px sans-serif", "center"); text(g, A[(i * 7 + 4) % 15], x + 60, y + 36, "#241612", "700 12px sans-serif", "center"); text(g, "ABCDE"[(i / 3) | 0] + (i % 3 + 1), x + 4, y + 22.5, "#ffffff", "700 7px sans-serif"); }
    },
    // two records on a mixing program
    decks: function (g, r) {
      box(g, "#0b0d11", 0, 0, CW, CH);
      [["#ff4a5a", 16], ["#3aa0ff", 74]].forEach(function (q, k) { box(g, "#12161d", 4, q[1], CW - 8, 52); for (let x = 6; x < CW - 6; x += 2) { const h = 6 + 18 * Math.abs(Math.sin(x * 0.21 + k)) * (0.55 + 0.45 * r()) * (x % 46 < 8 ? 1.3 : 0.8); box(g, q[0], x, q[1] + 26 - h, 1.6, h * 2); } });
      box(g, "#ffffff", CW / 2 - 1, 12, 2, 118);
      [["Midnight Ferry", "128.00", "#ff4a5a"], ["Glasshouse", "127.98", "#3aa0ff"]].forEach(function (q, k) { const x = 8 + k * 190; box(g, "#171c25", x, 138, 178, 40); text(g, q[0], x + 8, 154, "#ffffff", "700 13px sans-serif"); text(g, k ? "-01:12.4" : "-00:38.0", x + 8, 171, "#9fb0c4", "11px monospace"); text(g, q[1], x + 170, 162, q[2], "700 18px monospace", "right"); });
      for (let i = 0; i < 4; i++) { box(g, i === 1 ? "#2b3a52" : "#141920", 8, 184 + i * 13, CW - 16, 12); para(g, r, 14, 188 + i * 13, 150, 1, 1, "#aeb9c6", 4); text(g, 122 + i * 2 + ".0", 366, 194 + i * 13, "#aeb9c6", "9px monospace", "right"); }
    },
    // the runners, their numbers and what they pay
    tote: function (g) {
      box(g, "#07090c", 0, 0, CW, CH); text(g, "RACE 4", 10, 20, "#ffffff", "800 16px sans-serif"); text(g, "WIN", 292, 20, "#8fa0b2", "700 12px sans-serif", "right"); text(g, "PLACE", 370, 20, "#8fa0b2", "700 12px sans-serif", "right");
      [["7", "HALE", "5/2", "4/5", "#c0392b"], ["22", "ORTEGA", "3/1", "1/1", "#1b6ec8"], ["4", "BRANDT", "7/2", "6/5", "#2ba24a"], ["11", "KOVAC", "6/1", "2/1", "#d66a2e"], ["48", "DUFRESNE", "10/1", "3/1", "#6a2bd6"], ["31", "MARSH", "14/1", "4/1", "#e0a92e"], ["9", "TILLEY", "33/1", "8/1", "#7a838c"]].forEach(function (q, i) {
        const y = 30 + i * 30; if (i % 2 === 0) box(g, "#10151c", 0, y, CW, 30); box(g, q[4], 8, y + 4, 34, 22); text(g, q[0], 25, y + 21, "#ffffff", "800 16px sans-serif", "center"); text(g, q[1], 54, y + 21, "#f2f4f6", "700 16px sans-serif"); text(g, q[2], 292, y + 21, "#ffb43c", "800 17px monospace", "right"); text(g, q[3], 370, y + 21, "#ffb43c", "800 17px monospace", "right"); });
    },
    // the speedway from above
    circuit: function (g) {
      box(g, "#24502f", 0, 0, CW, CH); for (let i = 0; i < 16; i += 2) box(g, "#285836", i * 24, 0, 24, CH);
      const P = []; for (let i = 0; i <= 90; i++) { const t = i / 90 * Math.PI * 2, q = 1 + 0.13 * Math.cos(3 * t); P.push([192 + Math.cos(t) * 142 * q * 0.92, 122 + Math.sin(t) * 78 * q]); }
      line(g, "#e9e6da", 33, P); line(g, "#3c4046", 29, P); g.setLineDash([9, 9]); line(g, "rgba(255,255,255,0.55)", 1.2, P); g.setLineDash([]);
      line(g, "#5a6068", 9, [[128, 164], [150, 172], [234, 172], [256, 164]]); for (let i = 0; i < 6; i++) box(g, i % 2 ? "#b3342e" : "#2f5fa8", 148 + i * 15, 150, 13, 12);
      box(g, "#ffffff", 190, 184, 5, 30); text(g, "START / FINISH", 192, 232, "#ffffff", "700 11px sans-serif", "center");
      [["1", 296, 206], ["2", 346, 116], ["3", 290, 40], ["4", 60, 92]].forEach(function (q) { disc(g, "#e0b53a", q[1], q[2], 9); text(g, q[0], q[1], q[2] + 4, "#17181a", "800 12px sans-serif", "center"); });
      text(g, "SPEEDWAY", 192, 112, "#ffffff", "800 24px sans-serif", "center"); text(g, "1.5 mile tri-oval", 192, 130, "#d8e6d8", "12px sans-serif", "center");
    },
    dart: function (g) {
      const N = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5], K = 116 / 225.5, a0 = -Math.PI / 2 - Math.PI / 20;
      box(g, "#141414", 0, 0, 240, CH);
      const ring = function (r0, r1, a, b) { for (let i = 0; i < 20; i++) { g.fillStyle = i % 2 ? b : a; g.beginPath(); g.arc(120, 120, r1 * K, a0 + i * Math.PI / 10, a0 + (i + 1) * Math.PI / 10); g.arc(120, 120, r0 * K, a0 + (i + 1) * Math.PI / 10, a0 + i * Math.PI / 10, true); g.fill(); } };
      ring(15.9, 170, "#17181a", "#eadfbf"); ring(99, 107, "#c02a22", "#1f7a3c"); ring(162, 170, "#c02a22", "#1f7a3c"); disc(g, "#1f7a3c", 120, 120, 15.9 * K); disc(g, "#c02a22", 120, 120, 6.4 * K);
      g.strokeStyle = "#b9bec3"; g.lineWidth = 0.9; for (const q of [6.4, 15.9, 99, 107, 162, 170]) { g.beginPath(); g.arc(120, 120, q * K, 0, 7); g.stroke(); }
      for (let i = 0; i < 20; i++) { const a = a0 + i * Math.PI / 10, m = a + Math.PI / 20; line(g, "#b9bec3", 0.9, [[120 + Math.cos(a) * 15.9 * K, 120 + Math.sin(a) * 15.9 * K], [120 + Math.cos(a) * 170 * K, 120 + Math.sin(a) * 170 * K]]); text(g, String(N[i]), 120 + Math.cos(m) * 197 * K, 120 + Math.sin(m) * 197 * K + 6, "#e8e6e0", "700 17px sans-serif", "center"); }
    },
    // an eye and what it needs, squeezed into what the board leaves of its cell
    refract: function (g) {
      g.save(); g.scale(0.375, 1); box(g, "#07141c", 0, 0, CW, CH); disc(g, "#12303e", 96, 92, 70); g.lineWidth = 3; g.strokeStyle = "#5ad8ff"; for (const q of [70, 44, 22]) { g.beginPath(); g.arc(96, 92, q, 0, 7); g.stroke(); } disc(g, "#02080c", 96, 92, 20); disc(g, "#e8f6ff", 104, 84, 5); line(g, "#5ad8ff", 2, [[14, 92], [178, 92]]); line(g, "#5ad8ff", 2, [[96, 10], [96, 174]]);
      text(g, "SPH", 200, 34, "#7fa4b8", "700 20px sans-serif"); text(g, "CYL", 270, 34, "#7fa4b8", "700 20px sans-serif"); text(g, "AX", 340, 34, "#7fa4b8", "700 20px sans-serif"); [["-2.25", "-0.50", "180"], ["-2.00", "-0.75", "175"]].forEach(function (q, i) { box(g, i ? "#143a2a" : "#3a1a1e", 192, 48 + i * 60, 184, 48); q.forEach(function (t, j) { text(g, t, 198 + j * 68, 81 + i * 60, "#f2fbff", "700 23px sans-serif"); }); });
      box(g, "#0d2a38", 10, 192, 364, 38); text(g, "PD 63    READY", 192, 218, "#7dffb0", "700 22px sans-serif", "center"); g.restore();
    },
    // a front page, folded once
    news: function (g, r) {
      box(g, "#efece2", 0, 0, CW, CH); text(g, "THE CITY POST", 192, 34, "#141414", "900 34px Georgia, serif", "center"); box(g, "#141414", 10, 42, 364, 2); text(g, "MORNING EDITION", 12, 54, "#333333", "9px sans-serif"); text(g, "ONE DOLLAR", 372, 54, "#333333", "9px sans-serif", "right"); box(g, "#141414", 10, 58, 364, 1);
      text(g, "HARBOUR BRIDGE TO", 192, 84, "#141414", "800 24px Georgia, serif", "center"); text(g, "CLOSE FOR REPAIRS", 192, 108, "#141414", "800 24px Georgia, serif", "center");
      camView(g, 134, 118, 116, 84, 0, r); for (const x of [12, 260]) para(g, r, x, 122, 112, 14, 8, "#55534c", 3); para(g, r, 134, 210, 116, 3, 8, "#55534c", 3);
    },
    // an aircraft's three displays are square: drawn 240 x 240 and squeezed into half a cell
    pfd: function (g) {
      g.scale(0.8, 1); box(g, "#050608", 0, 0, 240, 240); box(g, "#2f8ae0", 48, 34, 126, 74); box(g, "#8c5a28", 48, 108, 126, 72); box(g, "#ffffff", 48, 107, 126, 2);
      for (let i = -3; i <= 3; i++) if (i) { const w = i % 2 ? 14 : 27, y = 108 - i * 19; box(g, "#ffffff", 111 - w, y - 1, w * 2, 2); if (!(i % 2)) { text(g, "10", 111 - w - 4, y + 4, "#ffffff", "700 11px sans-serif", "right"); text(g, "10", 111 + w + 4, y + 4, "#ffffff", "700 11px sans-serif"); } }
      g.strokeStyle = "#ffffff"; g.lineWidth = 2; g.beginPath(); g.arc(111, 112, 72, -2.5, -0.64); g.stroke(); g.fillStyle = "#ffd020"; g.beginPath(); g.moveTo(111, 42); g.lineTo(105, 52); g.lineTo(117, 52); g.fill();
      for (const s of [-1, 1]) { box(g, "#ffd020", s < 0 ? 60 : 130, 105, 32, 6); box(g, "#ffd020", s < 0 ? 86 : 130, 105, 6, 13); } box(g, "#ffd020", 108, 105, 6, 6);
      box(g, "#3c444c", 6, 34, 38, 146); box(g, "#3c444c", 178, 34, 42, 146); for (let i = 0; i < 7; i++) { const y = 48 + i * 20; text(g, String(180 - i * 10), 34, y + 4, "#ffffff", "11px sans-serif", "right"); box(g, "#ffffff", 37, y, 7, 1.5); text(g, String(2300 - i * 100), 216, y + 4, "#ffffff", "11px sans-serif", "right"); box(g, "#ffffff", 178, y, 6, 1.5); }
      box(g, "#050608", 4, 97, 38, 22); text(g, "152", 38, 114, "#ffffff", "700 17px sans-serif", "right"); box(g, "#050608", 180, 97, 44, 22); text(g, "2000", 222, 114, "#ffffff", "700 17px sans-serif", "right"); text(g, "160", 24, 28, "#ff5ae0", "700 12px sans-serif", "center"); text(g, "3000", 200, 28, "#ff5ae0", "700 12px sans-serif", "center");
      ["SPD", "LNAV", "VNAV"].forEach(function (t, i) { text(g, t, 70 + i * 41, 20, "#4af07a", "700 12px sans-serif", "center"); }); text(g, "29.92 IN", 200, 196, "#4af07a", "11px sans-serif", "center");
      g.strokeStyle = "#ffffff"; g.lineWidth = 1.5; g.beginPath(); g.arc(111, 276, 82, -2.3, -0.84); g.stroke(); for (let i = -4; i <= 4; i++) { const a = -1.571 + i * 0.17; line(g, "#ffffff", 1.5, [[111 + Math.cos(a) * 82, 276 + Math.sin(a) * 82], [111 + Math.cos(a) * 74, 276 + Math.sin(a) * 74]]); if (i % 2 === 0) text(g, String(9 + i / 2), 111 + Math.cos(a) * 63, 280 + Math.sin(a) * 63, "#ffffff", "700 11px sans-serif", "center"); }
      g.fillStyle = "#ffffff"; g.beginPath(); g.moveTo(111, 194); g.lineTo(106, 185); g.lineTo(116, 185); g.fill();
    },
    nd: function (g) {
      g.scale(0.8, 1); box(g, "#050608", 0, 0, 240, 240); const cx = 120, cy = 196; g.strokeStyle = "#ffffff"; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, 146, -2.5, -0.64); g.stroke();
      for (let i = -10; i <= 10; i++) { const a = -1.571 + i * 0.0873, l = i % 2 ? 5 : 10; line(g, "#ffffff", 1.5, [[cx + Math.cos(a) * 146, cy + Math.sin(a) * 146], [cx + Math.cos(a) * (146 - l), cy + Math.sin(a) * (146 - l)]]); if (i % 4 === 0) text(g, String(9 + i / 2), cx + Math.cos(a) * 127, cy + 4 + Math.sin(a) * 127, "#ffffff", "700 11px sans-serif", "center"); }
      g.setLineDash([4, 5]); g.strokeStyle = "#8a949e"; g.beginPath(); g.arc(cx, cy, 73, -2.6, -0.54); g.stroke(); g.setLineDash([]); text(g, "20", cx + 60, cy - 50, "#8a949e", "10px sans-serif");
      [[62, 116, 13, "#1f8a3a"], [76, 104, 10, "#d8b020"], [182, 150, 15, "#1f8a3a"]].forEach(function (q) { g.globalAlpha = 0.75; disc(g, q[3], q[0], q[1], q[2]); disc(g, q[3], q[0] + q[2] * 0.9, q[1] + 6, q[2] * 0.7); g.globalAlpha = 1; });
      line(g, "#ff5ae0", 2.5, [[cx, cy], [cx, 128], [146, 92], [138, 60]]); [[cx, 128, "HARBR"], [146, 92, "LOWPT"]].forEach(function (q) { g.fillStyle = "#ffffff"; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * 0.785, d = i % 2 ? 2.4 : 7; g.lineTo(q[0] + Math.cos(a) * d, q[1] + Math.sin(a) * d); } g.fill(); text(g, q[2], q[0] + 10, q[1] + 4, "#ffffff", "11px sans-serif"); });
      g.strokeStyle = "#ffffff"; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy - 10); g.lineTo(cx - 8, cy + 10); g.lineTo(cx + 8, cy + 10); g.closePath(); g.stroke();
      text(g, "GS 158", 8, 18, "#ffffff", "12px sans-serif"); text(g, "TAS 164", 8, 33, "#ffffff", "12px sans-serif"); text(g, "HARBR", 232, 18, "#ff5ae0", "700 12px sans-serif", "right"); text(g, "12.4 NM", 232, 33, "#ffffff", "12px sans-serif", "right"); text(g, "VOR L", 8, 230, "#4af07a", "11px sans-serif"); text(g, "VOR R", 232, 230, "#4af07a", "11px sans-serif", "right");
    },
    eicas: function (g) {
      g.scale(0.8, 1); box(g, "#050608", 0, 0, 240, 240);
      [[0, 0.82, "86.4"], [1, 0.82, "86.2"], [2, 0.6, "612"], [3, 0.6, "608"]].forEach(function (q) {
        const x = 42 + (q[0] % 2) * 76, y = 48 + (q[0] >> 1) * 76; g.fillStyle = "#39424b"; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 28, 0, q[1] * 4.4); g.fill(); g.strokeStyle = "#ffffff"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 28, 0, 3.9); g.stroke(); g.strokeStyle = "#ff3a2a"; g.beginPath(); g.arc(x, y, 28, 3.9, 4.1); g.stroke();
        line(g, "#ffffff", 2.5, [[x, y], [x + Math.cos(q[1] * 4.4) * 28, y + Math.sin(q[1] * 4.4) * 28]]); box(g, "#050608", x + 1, y - 25, 34, 16); g.strokeStyle = "#ffffff"; g.lineWidth = 1; g.strokeRect(x + 1, y - 25, 34, 16); text(g, q[2], x + 32, y - 12, "#ffffff", "700 13px sans-serif", "right");
      });
      text(g, "N1", 80, 15, "#5ad0ff", "11px sans-serif", "center"); text(g, "EGT", 80, 91, "#5ad0ff", "11px sans-serif", "center"); ["N2", "FF", "OIL P", "OIL T"].forEach(function (t, i) { const y = 172 + i * 18; text(g, t, 80, y, "#5ad0ff", "11px sans-serif", "center"); const v = [["92.1", "91.8"], ["2.41", "2.40"], ["48", "47"], ["96", "97"]][i]; text(g, v[0], 44, y, "#ffffff", "700 13px sans-serif", "center"); text(g, v[1], 118, y, "#ffffff", "700 13px sans-serif", "center"); });
      box(g, "#39424b", 158, 10, 1, 220); [["GEAR", "DOWN", "#4af07a"], ["FLAP", "5", "#4af07a"], ["CABIN ALT", "1200", "#ffffff"], ["FUEL", "14.6", "#ffffff"], ["TAT", "+18c", "#ffffff"]].forEach(function (q, i) { text(g, q[0], 198, 26 + i * 44, "#5ad0ff", "11px sans-serif", "center"); text(g, q[1], 198, 44 + i * 44, q[2], "700 15px sans-serif", "center"); });
    },
    // two radios, one over the other: in use, standing by
    radio: function (g) {
      box(g, "#07090b", 0, 0, 192, 120); [["COM 1", "118.70", "121.50"], ["NAV 1", "110.30", "113.90"]].forEach(function (q, i) { const y = 10 + i * 56; text(g, q[0], 8, y + 10, "#8a949e", "10px sans-serif"); text(g, "STBY", 184, y + 10, "#8a949e", "10px sans-serif", "right"); text(g, q[1], 8, y + 37, "#4af07a", "700 25px monospace"); text(g, q[2], 184, y + 35, "#e8eef2", "700 20px monospace", "right"); }); box(g, "#2a3138", 0, 59, 192, 1.5);
    },
    // a boat's echo sounder: the bottom coming up, fish over it
    sounder: function (g, r) {
      box(g, "#0a2a66", 0, 0, 192, 120); const y = function (x) { return 88 - 20 * Math.sin(x / 58) - 6 * Math.sin(x / 17); }; for (let x = 0; x < 164; x += 2) { const b = y(x); box(g, "#c8281e", x, b, 2, 7); box(g, "#e8a020", x, b + 7, 2, 6); box(g, "#7a4a14", x, b + 13, 2, 120); if (r() < 0.6) box(g, "rgba(120,200,255,0.35)", x, r() * b, 2, 2); }
      for (const p of [[40, 40], [92, 58], [120, 34]]) { g.strokeStyle = "#ffd84a"; g.lineWidth = 3; g.beginPath(); g.arc(p[0], p[1] + 14, 14, -2.4, -0.74); g.stroke(); } box(g, "#04122e", 164, 0, 28, 120); for (let i = 0; i < 5; i++) text(g, String(i * 5), 187, 13 + i * 25, "#dfe9f2", "10px sans-serif", "right"); text(g, "14.2", 6, 24, "#ffffff", "700 24px sans-serif"); text(g, "m", 60, 24, "#ffffff", "12px sans-serif");
    },
    // a chart plotter at the helm: the coast, the soundings, own boat and her track
    plotter: function (g, r) {
      box(g, "#cfe6f2", 0, 0, CW, CH); const land = function (c, k) { g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); [[0, 128], [34, 118], [58, 92], [96, 84], [112, 52], [150, 40], [168, 0]].forEach(function (p) { g.lineTo(p[0] * k, p[1] * k); }); g.fill(); g.beginPath(); g.ellipse(212, 58, 24 * k * k, 15 * k * k, 0.5, 0, 7); g.fill(); g.beginPath(); [[288, 240], [262, 214], [232, 210], [206, 240]].forEach(function (p) { g.lineTo(p[0] + (p[0] - 247) * (k - 1), 240 - (240 - p[1]) * k); }); g.fill(); };
      land("#a6cfe4", 1.42); land("#84b8d4", 1.2); land("#e6cf8c", 1); for (let i = 0; i < 26; i++) { const x = 20 + r() * 260, y = 100 + r() * 126; text(g, String((4 + r() * 26) | 0), x, y, "#4a6678", "8px sans-serif"); }
      g.setLineDash([3, 4]); line(g, "#6a4a8a", 1.5, [[60, 236], [128, 172], [190, 128], [270, 84], [288, 20]]); g.setLineDash([]); for (const q of [["#c8281e", 118, 150], ["#1f8a3a", 150, 172], ["#c8281e", 178, 104], ["#1f8a3a", 212, 128]]) disc(g, q[0], q[1], q[2], 3.6);
      line(g, "#d82a8a", 2, [[128, 172], [190, 128]]); g.save(); g.translate(128, 172); g.rotate(0.956); g.fillStyle = "#141c24"; g.beginPath(); g.moveTo(0, -11); g.lineTo(6, 8); g.lineTo(-6, 8); g.fill(); g.restore();
      box(g, "#0d1722", 290, 0, 94, CH); [["DEPTH", "14.2", "m"], ["HEADING", "055", "deg"], ["TO MARK", "0.8", "nm"], ["WIND", "11", "kn"]].forEach(function (q, i) { const y = i * 60; text(g, q[0], 300, y + 17, "#7f94a8", "700 9px sans-serif"); text(g, q[1], 300, y + 47, "#ffffff", "700 27px sans-serif"); text(g, q[2], 376, y + 47, "#7f94a8", "10px sans-serif", "right"); if (i) box(g, "#24323f", 290, y, 94, 1); });
    },
    // the match on the television
    match: function (g, r) {
      box(g, "#26303c", 0, 0, CW, 78); for (let i = 0; i < 520; i++) box(g, ["#c8462e", "#e8e4da", "#2f4f8a", "#d8b04a", "#3a3f48", "#9a6a4a"][(r() * 6) | 0], r() * CW, 4 + r() * 56, 3, 3.5); box(g, "#101820", 0, 62, CW, 15); ["CITY POST", "HARBOUR ALE", "LOWPORT TYRES"].forEach(function (t, i) { text(g, t, 64 + i * 128, 74, ["#ffd84a", "#ffffff", "#7ad0ff"][i], "800 11px sans-serif", "center"); });
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#3f8f3a" : "#4a9e43"; g.beginPath(); const a = function (k) { return 192 + (k - 4) * 58; }, b = function (k) { return 192 + (k - 4) * 104; }; g.moveTo(a(i), 77); g.lineTo(a(i + 1), 77); g.lineTo(b(i + 1), CH); g.lineTo(b(i), CH); g.fill(); }
      line(g, "#eef4ea", 2, [[0, 84], [CW, 84]]); line(g, "#eef4ea", 2.5, [[250, 84], [312, 240]]); g.strokeStyle = "#eef4ea"; g.lineWidth = 2; g.beginPath(); g.ellipse(281, 152, 76, 27, 0, 0, 7); g.stroke();
      [[60, 118, 0], [104, 146, 1], [150, 128, 0], [172, 178, 1], [196, 170, 0], [236, 110, 1], [262, 196, 0], [306, 134, 1], [340, 176, 0], [92, 206, 1], [30, 172, 0]].forEach(function (p, i) { const s = p[1] / 150, c = p[2] ? "#f2f2ee" : "#c8202a", l = i % 2 ? 4 : -3; g.fillStyle = "rgba(0,20,0,0.35)"; g.beginPath(); g.ellipse(p[0] + 7 * s, p[1], 10 * s, 2.4 * s, 0, 0, 7); g.fill(); line(g, "#5a3a28", 2.6 * s, [[p[0] - 1 * s, p[1] - 11 * s], [p[0] - l * s, p[1]]]); line(g, "#5a3a28", 2.6 * s, [[p[0] + 1 * s, p[1] - 11 * s], [p[0] + (l + 1) * s, p[1] - 1]]); box(g, p[2] ? "#1f2f6a" : "#f2f2ee", p[0] - 3.5 * s, p[1] - 14 * s, 7 * s, 5 * s); box(g, c, p[0] - 4 * s, p[1] - 24 * s, 8 * s, 11 * s); disc(g, "#8a5a3c", p[0], p[1] - 27 * s, 2.9 * s); }); disc(g, "#ffffff", 184, 181, 3.4);
      box(g, "#0d1a2e", 14, 12, 150, 21); box(g, "#c8202a", 14, 12, 4, 21); text(g, "HAR", 24, 27, "#ffffff", "800 13px sans-serif"); box(g, "#ffffff", 58, 12, 44, 21); text(g, "2 - 1", 80, 27, "#0d1a2e", "800 13px sans-serif", "center"); text(g, "LOW", 107, 27, "#ffffff", "800 13px sans-serif"); text(g, "67", 157, 27, "#ffd84a", "800 13px sans-serif", "right");
    },
  });
  const MARQ = [["DIAMOND SEVENS", "#8a0f1c", "#ffd76a"], ["RIVER QUEEN", "#0f4a8a", "#ffe9a8"], ["MIDNIGHT GOLD", "#4a1a72", "#ffcf5a"], ["LUCKY ORCHARD", "#16663a", "#fff08a"]];

  function* paint(g) {
    for (let i = 0; i < CELLS.length; i++) {
      g.save(); g.translate((i % COLS) * CW, ((i / COLS) | 0) * CH); g.beginPath(); g.rect(0, 0, CW, CH); g.clip();
      PAINT[CELLS[i]](g, rng(71 + i * 37)); g.restore(); yield;
    }
    for (const n in MORE) { const q = MORE[n]; g.save(); g.translate(q[0] * CW, q[1] * CH); g.beginPath(); g.rect(0, 0, q[2] * CW, q[3] * CH); g.clip(); PAINT[n](g, rng(977)); g.restore(); yield; }
    MARQ.forEach(function (m, i) {
      g.save(); g.translate(i * CW, CH * ROWS); g.beginPath(); g.rect(0, 0, CW, MH); g.clip();
      const gr = g.createRadialGradient(CW / 2, MH / 2, 8, CW / 2, MH / 2, 210); gr.addColorStop(0, m[1]); gr.addColorStop(1, "#0a0508"); g.fillStyle = gr; g.fillRect(0, 0, CW, MH);
      for (let k = 0; k < 24; k++) { const c = k % 2 ? "#fff6d8" : m[2]; disc(g, c, 8 + k * 16, 8, 3.4); disc(g, c, 8 + k * 16, MH - 8, 3.4); }
      g.font = "italic 900 37px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 7; g.lineJoin = "round"; g.strokeStyle = "rgba(0,0,0,0.7)"; g.strokeText(m[0], CW / 2, MH / 2 + 1, CW - 34); g.fillStyle = m[2]; g.fillText(m[0], CW / 2, MH / 2 + 1, CW - 34); g.restore();
    });
  }

  let _tex = null, _mat = null, _plain = null, _print = null;
  function tex() {
    if (_tex) return _tex;
    if (CBZ.lazyCanvasTexture) _tex = CBZ.lazyCanvasTexture(W, H, paint, { name: "screens" });
    else { const c = document.createElement("canvas"); c.width = W; c.height = H; const it = paint(c.getContext("2d")); while (!it.next().done); _tex = new THREE.CanvasTexture(c); }      // (a page of its own, without core/texfree.js)
    _tex.colorSpace = THREE.SRGBColorSpace; _tex.generateMipmaps = true; _tex.minFilter = THREE.LinearMipmapLinearFilter; _tex.magFilter = THREE.LinearFilter;
    try { const R = CBZ.renderer; if (R && R.capabilities) _tex.anisotropy = Math.min(8, R.capabilities.getMaxAnisotropy()); } catch (e) {}
    return _tex;
  }
  // (vertexColors on: a fixture kit's corners carry a tint; a plain mesh's box carries white)
  function mat() { if (!_mat) { _mat = new THREE.MeshBasicMaterial({ map: tex(), vertexColors: true }); _mat.name = "screens"; _mat._shared = true; } return _mat; }
  // the same for a mesh that carries no corner colours
  function plain() { if (!_plain) { _plain = new THREE.MeshBasicMaterial({ map: tex() }); _plain.name = "screens:plain"; _plain._shared = true; } return _plain; }
  function print() { if (!_print) { _print = new THREE.MeshLambertMaterial({ map: tex(), vertexColors: true }); _print.name = "screens:print"; _print._shared = true; } return _print; }
  function uv(name) {
    let i = CELLS.indexOf(name), y0, y1, x0, w = CW; const p = 1.5, q = MORE[name];
    if (q) { x0 = q[0] * CW; y0 = q[1] * CH; w = q[2] * CW; y1 = y0 + q[3] * CH; }
    else if (i >= 0) { x0 = (i % COLS) * CW; y0 = ((i / COLS) | 0) * CH; y1 = y0 + CH; }
    else { i = Math.max(0, TOPS.indexOf(name)); x0 = i * CW; y0 = CH * ROWS; y1 = H; }
    return [(x0 + p) / W, 1 - (y1 - p) / H, (x0 + w - p) / W, 1 - (y0 + p) / H];
  }
  // a part's corners moved from the unit square into its picture
  function map(arr, name) { const q = uv(name); for (let i = 0; i < arr.length; i += 2) { arr[i] = q[0] + (q[2] - q[0]) * arr[i]; arr[i + 1] = q[1] + (q[3] - q[1]) * arr[i + 1]; } return arr; }
  const BOX = Object.create(null);
  function boxOf(name) {
    if (BOX[name]) return BOX[name];
    const g = new THREE.BoxGeometry(1, 1, 1); g.clearGroups(); map(g.attributes.uv.array, name);
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); g._shared = true;
    return (BOX[name] = g);
  }
  function pick(x, z, set) {
    const L = Array.isArray(set) ? set : SETS[set] || SETS.office, h = CBZ.hash01 ? CBZ.hash01(x * 1.7, z * 1.3, 0x5c4e) : 0.4;
    return L[Math.min(L.length - 1, (h * L.length) | 0)];
  }
  // a lamp's colour as it should look: an unlit vertex colour is brightened on its way to the glass, and a red LED came out pink
  function lamp(hex) { const f = function (v) { return Math.round(255 * Math.pow(v / 255, 2.2)); }; return (f(hex >> 16 & 255) << 16) | (f(hex >> 8 & 255) << 8) | f(hex & 255); }
  CBZ.screens = { lamp: lamp, mat: mat, plain: plain, print: print, uv: uv, map: map, box: boxOf, pick: pick, SETS: SETS, names: CELLS.concat(TOPS, Object.keys(MORE)) };
})();
