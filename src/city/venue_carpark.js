/* ============================================================
   city/venue_carpark.js: EAST QUAY PARKING, a multi-storey you can drive up.

   Four levels, three of them decks, the top one open to the sky. One straight
   ramp a storey up the middle, 22.5 m long and 1 in 7.5, always climbing north:
   off the ramp, right, down the east aisle, right and right again onto the
   next one. Down is the same the other way round. A stair in a glazed tower at
   the street corner climbs to every level; a booth with a man in it stands
   beside the exit lane; the arms lift for a car, and going out
   costs the ticket.

   Its own frame: +x is the street (East Quay), the ramp strip runs along z.
   Stands where downtown's plan has a ground of the role "decks"
   (city/downtown_blocks.js raises it).
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, V = CBZ && CBZ.cityVenues;
  if (!V || !V.ground || !window.THREE) return;
  const THREE = window.THREE, PI = Math.PI, min = Math.min, max = Math.max;
  const phone = function () { return CBZ.deviceClass === "phone"; };
  const CONC = 0xb9b6ae, CONC2 = 0xa7a49b, SOFFIT = 0xcfccc4, WHITE = 0xf1f1ec, YELLOW = 0xe8b52c, INK = 0x23272c, STEEL = 0x9aa2a8, BLUE = 0x1f4f86, TEAL = 0x2f7f86;
  const LEVEL = [0x3f78b5, 0xd9772e, 0x4d9a57, 0xb4447a];                 // the ground, one, two, the roof
  // half width and half length of the deck; the ramp strip; a storey; decks over the ground
  const WX = 14.6, WZ = 19.3, RX = 3.4, RZ = 11.25, FH = 3.0, N = 3, SLAB = 0.24, GRID = [-18.95, -11.25, -3.75, 3.75, 11.25, 18.95];
  const TX0 = 9.5, TZ0 = 13.4, ST0 = 15.0, ST1 = 17.7;                     // the stair tower: its deck-side corner, the flights' ends
  const FARE = 4, SHOWN = [["Water", 0], ["Soda", 0.16], ["Energy Drink", 0.34], ["Chips", 0.56]];

  function sheet() {
    return V.sheet("carpark", 1024, 512, function (c) {
      c.fillStyle = "#16406f"; c.fillRect(0, 0, 640, 96); V.words(c, "EAST QUAY PARKING", 16, 10, 608, 76, "#ffffff", "Arial Black, Arial");
      c.fillStyle = "#1a5fae"; c.fillRect(768, 0, 256, 256); c.strokeStyle = "#ffffff"; c.lineWidth = 10; c.strokeRect(14 + 768, 14, 228, 228); V.words(c, "P", 790, 20, 212, 226, "#ffffff", "Arial Black, Arial");
      const NUM = ["G", "1", "2", "3"]; for (let i = 0; i < 4; i++) { c.fillStyle = "#" + LEVEL[i].toString(16).padStart(6, "0"); c.fillRect(i * 132, 102, 128, 160); V.words(c, NUM[i], i * 132 + 8, 106, 112, 152, "#ffffff", "Arial Black, Arial"); }
      c.fillStyle = "#f2f1ea"; c.fillRect(0, 268, 304, 244); V.words(c, "TARIFF", 10, 274, 284, 44, "#16406f", "Arial Black, Arial");
      const T = [["Any stay", "$" + FARE], ["Lost ticket", "$" + FARE], ["Sundays", "$" + FARE]]; for (let i = 0; i < 3; i++) { V.words(c, T[i][0], 18, 326 + i * 42, 180, 36, "#23272c", "Arial", { align: "left" }); V.words(c, T[i][1], 200, 326 + i * 42, 90, 36, "#23272c", "Arial Black, Arial"); }
      V.words(c, "Pay the man or the machine", 14, 462, 276, 34, "#5a5f66", "Arial", { weight: "normal" });
      V.cell(c, 310, 268, 330, 62, function () { c.fillStyle = "#f0c02c"; c.fillRect(310, 268, 330, 62); c.fillStyle = "#1c1d20"; for (const x of [310, 596]) for (let i = -1; i < 4; i++) { c.beginPath(); c.moveTo(x + i * 22, 330); c.lineTo(x + i * 22 + 11, 330); c.lineTo(x + i * 22 + 33, 268); c.lineTo(x + i * 22 + 22, 268); c.fill(); } c.fillStyle = "#f0c02c"; c.fillRect(358, 268, 234, 62); V.words(c, "MAX 2.2 m", 362, 272, 226, 54, "#1c1d20", "Arial Black, Arial"); });
      c.fillStyle = "#1c7d47"; c.fillRect(310, 336, 160, 66); V.words(c, "IN", 318, 340, 144, 58, "#ffffff", "Arial Black, Arial"); c.fillStyle = "#b02a30"; c.fillRect(476, 336, 164, 66); V.words(c, "OUT", 484, 340, 148, 58, "#ffffff", "Arial Black, Arial");
      c.fillStyle = "#1c7d47"; c.fillRect(310, 408, 330, 60); V.words(c, "WAY OUT", 396, 411, 236, 54, "#ffffff", "Arial Black, Arial"); c.beginPath(); c.moveTo(322, 438); c.lineTo(350, 416); c.lineTo(350, 430); c.lineTo(384, 430); c.lineTo(384, 446); c.lineTo(350, 446); c.lineTo(350, 460); c.fill();
      c.fillStyle = "#16406f"; c.fillRect(646, 268, 378, 62); V.words(c, "STAIRS TO THE QUAY", 656, 272, 358, 54, "#ffffff", "Arial Black, Arial");
      c.fillStyle = "#0c1412"; c.fillRect(646, 336, 378, 66); V.words(c, "SPACES", 656, 340, 230, 58, "#ffffff", "Arial Black, Arial"); V.words(c, "OPEN", 890, 340, 126, 58, "#5dff9a", "Arial Black, Arial");
      c.fillStyle = "#e9ecee"; c.fillRect(646, 408, 378, 60); V.words(c, "PAY HERE BEFORE YOU DRIVE", 656, 411, 358, 54, "#16406f", "Arial Black, Arial");
    }, { lit: true });
  }
  // cast concrete: the fit-out's own slab picture, laid in metres on whatever way a face looks
  let CONCRETE = null;
  function concrete() {
    if (CONCRETE) return CONCRETE;
    const t = CBZ.fitoutTex ? CBZ.fitoutTex("concrete") : null; CONCRETE = new THREE.MeshLambertMaterial({ vertexColors: true, map: t || null });
    if (t) CONCRETE.color.setScalar(1.55);                               // (the picture is a mid grey; the tint is the paint)
    CONCRETE._shared = true; return CONCRETE;
  }
  function metres(m, s) {
    if (!m) return m; const g = m.geometry, P = g.attributes.position, Q = g.attributes.normal, uv = new Float32Array(P.count * 2);
    for (let i = 0; i < P.count; i++) { const nx = Math.abs(Q.getX(i)), ny = Math.abs(Q.getY(i)), nz = Math.abs(Q.getZ(i)), x = P.getX(i), y = P.getY(i), z = P.getZ(i); uv[i * 2] = (ny >= nx && ny >= nz ? x : nx > nz ? z : x) / s; uv[i * 2 + 1] = (ny >= nx && ny >= nz ? z : y) / s; }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); return m;
  }
  let GATE = null;

  function* raise(env, r, D) {
    const b = V.ground(env, r, D, "carpark"), G = env.y != null ? env.y : 0.125, ph = phone(), SH = sheet(), C = [], L = [], E = [], B = [], Gl = [];
    const Y = function (k) { return G + k * FH; }, RUN = 2 * RZ, up = function (k, z) { return Y(k) + FH * (RZ - z) / RUN; }, LEN = Math.hypot(RUN, FH), ANG = Math.atan2(FH, RUN);
    // conc: cast concrete; box: painted things; glow: lamps. A box given by its edges.
    const span = function (list, x0, x1, y0, y1, z0, z1, c) { list.push([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, c]); };
    const conc = function (x0, x1, y0, y1, z0, z1, c) { span(C, x0, x1, y0, y1, z0, z1, c == null ? CONC : c); }, box = function (x0, x1, y0, y1, z0, z1, c) { span(L, x0, x1, y0, y1, z0, z1, c); }, glow = function (x0, x1, y0, y1, z0, z1, c) { span(E, x0, x1, y0, y1, z0, z1, c); };
    // a thing lying on ramp k: w across, h thick, l along it, its underside `off` over the running surface at z
    const tilt = function (list, k, x, z, off, w, h, l, c) { const g = new THREE.BoxGeometry(w, h, l); g.rotateX(ANG); list.push({ geo: g, color: c, x: x, y: up(k, z) + (off + h / 2) / Math.cos(ANG), z: z }); };
    const sign = function (px, x, y, z, w, h, yaw) { if (SH) B.push({ px: px, x: x, y: y, z: z, w: w, h: h, yaw: yaw || 0 }); };
    const num = function (k) { return [k * 132, 102, 128, 160]; };

    // ---- the decks, and what you stand on
    for (let k = 1; k <= N; k++) {
      const y = Y(k);
      for (const q of [[-WX, -RX, -WZ, WZ], [RX, TX0, -WZ, WZ], [TX0, WX, -WZ, TZ0], [-RX, RX, -WZ, -RZ], [-RX, RX, RZ, WZ]]) { conc(q[0], q[1], y - SLAB, y, q[2], q[3], CONC2); b.deck(q[0], q[1], q[2], q[3], y); }
      // the beams under it, a bay apart, and the lamps between them
      for (const z of GRID) { if (Math.abs(z) > 18) continue; conc(-WX + 0.1, -RX, y - SLAB - 0.36, y - SLAB, z - 0.2, z + 0.2, SOFFIT); conc(RX, WX - 0.1, y - SLAB - 0.36, y - SLAB, z - 0.2, z + 0.2, SOFFIT); }
      conc(-RX, RX, y - SLAB - 0.3, y - SLAB, RZ, RZ + 0.3, SOFFIT);
      for (const x of [-11.6, -6.5, 6.5, 11.6]) for (let i = 0; i < 5; i++) { const z = -15 + i * 7.5; if (x > 10 && z > 12) continue; box(x - 0.08, x + 0.08, y - SLAB - 0.1, y - SLAB, z - 0.75, z + 0.75, 0xe2e4e2); glow(x - 0.05, x + 0.05, y - SLAB - 0.125, y - SLAB - 0.1, z - 0.7, z + 0.7, 0xfdf6e2); }
      // a sprinkler main and a cable tray down the west aisle
      box(-9.0, -8.92, y - SLAB - 0.3, y - SLAB - 0.22, -WZ + 0.3, WZ - 0.3, 0xa8322c); box(-8.6, -8.3, y - SLAB - 0.2, y - SLAB - 0.15, -WZ + 0.3, WZ - 0.3, STEEL);
    }
    yield;
    // the spandrels: a precast panel over each deck's edge, a rail on it, solid to a car and to you
    const edge = function (x0, x1, z0, z1, k) { const y = Y(k), ax = x1 - x0 > z1 - z0; conc(x0, x1, y - SLAB - 0.3, y + 0.92, z0, z1, k === N ? 0xc6c3ba : CONC); b.block(x0, x1, z0, z1, y - SLAB, y + 0.95); if (ax) box(x0, x1, y + 1.08, y + 1.14, (z0 + z1) / 2 - 0.03, (z0 + z1) / 2 + 0.03, STEEL); else box((x0 + x1) / 2 - 0.03, (x0 + x1) / 2 + 0.03, y + 1.08, y + 1.14, z0, z1, STEEL); const n = Math.round((ax ? x1 - x0 : z1 - z0) / 2.4); for (let i = 0; i <= n; i++) { const u = i / n, x = ax ? x0 + 0.05 + u * (x1 - x0 - 0.1) : (x0 + x1) / 2, z = ax ? (z0 + z1) / 2 : z0 + 0.05 + u * (z1 - z0 - 0.1); box(x - 0.025, x + 0.025, y + 0.92, y + 1.08, z - 0.025, z + 0.025, STEEL); } };
    for (let k = 1; k <= N; k++) { edge(-WX, -WX + 0.18, -WZ, WZ, k); edge(-WX + 0.18, WX, -WZ, -WZ + 0.18, k); edge(-WX + 0.18, TX0, WZ - 0.18, WZ, k); edge(WX - 0.18, WX, -WZ + 0.18, TZ0, k); }
    // the wells: a guard down both sides of the strip on every deck, across its south end on the roof
    for (let k = 1; k <= N; k++) for (const e of [-1, 1]) { const x0 = e > 0 ? RX - 0.1 : -RX - 0.1; conc(x0, x0 + 0.2, Y(k) - SLAB, Y(k) + 0.92, -RZ, RZ); b.block(x0, x0 + 0.2, -RZ, RZ, Y(k) - SLAB, Y(k) + 0.95); }
    conc(-RX + 0.1, RX - 0.1, Y(N) - SLAB, Y(N) + 0.92, RZ - 0.2, RZ); b.block(-RX, RX, RZ - 0.2, RZ, Y(N) - SLAB, Y(N) + 0.95);
    // ---- the ramps: a slab, a sloped guard each side, a ribbed face, the lanes
    for (let k = 0; k < N; k++) {
      tilt(C, k, 0, 0, -SLAB, 2 * RX - 0.2, SLAB, LEN, CONC2); V.deck(b, r.x - RX + 0.1, r.x + RX - 0.1, r.z - RZ, r.z + RZ, Y(k + 1), { z0: r.z + RZ, z1: r.z - RZ, y0: Y(k), y1: Y(k + 1) });
      const m = 9; for (const e of [-1, 1]) { tilt(C, k, e * (RX - 0.01), 0, -SLAB, 0.15, SLAB + 0.8, LEN, CONC); for (let i = 0; i < m; i++) { const z0 = RZ - (i + 1) * RUN / m, z1 = RZ - i * RUN / m; b.block(e * RX - 0.09, e * RX + 0.09, z0, z1, k ? up(k, z1) - 0.15 : G, up(k, z1) + 0.8); } }
      const nr = ph ? 18 : 36; for (let i = 0; i < nr; i++) { const z = -RZ + (i + 0.5) * RUN / nr; for (const e of [-1, 1]) tilt(L, k, e * 1.68, z, 0, 2.7, 0.012, 0.07, 0x8f8c84); } for (let i = 0; i < 7; i++) tilt(L, k, 0, -9.3 + i * 3.1, 0.001, 0.12, 0.014, 1.7, YELLOW);
      arrow(L, 1.68, up(k, 4) + 0.02, 4, 0, ANG); arrow(L, -1.68, up(k, -4) + 0.02, -4, PI, -ANG);
    }
    // under the first one it is solid: a store at its high end
    { const s = new THREE.Shape(); s.moveTo(-RZ + 0.02, G); s.lineTo(RZ, G); s.lineTo(-RZ + 0.02, Y(1) - 0.03); s.lineTo(-RZ + 0.02, G); const g = new THREE.ExtrudeGeometry(s, { depth: 2 * RX - 0.3, bevelEnabled: false }); g.rotateY(-PI / 2); C.push({ geo: g, color: CONC, x: RX - 0.15, y: -0.01, z: 0 }); b.block(-RX, RX, -RZ, -RZ + 0.3, G, Y(1) - 0.3);
      box(-1.9, -0.9, G, G + 2.05, -RZ - 0.04, -RZ + 0.03, TEAL); box(-1.05, -1.0, G + 0.98, G + 1.1, -RZ - 0.1, -RZ - 0.04, STEEL); sign([310, 408, 330, 60], 1.1, G + 2.0, -RZ - 0.02, 2.4, 0.44, PI); }
    // ---- the columns: at the edge and at the strip, a yellow foot, the level's colour and number at eye height
    for (const z of GRID) for (const x of [-WX + 0.38, -RX - 0.28, RX + 0.28, WX - 0.38]) {
      const strip = Math.abs(x) < 5; if (strip && Math.abs(z) > 12 || x > TX0 && z > TZ0) continue;
      conc(x - 0.2, x + 0.2, G, Y(N) - SLAB, z - 0.25, z + 0.25); b.block(x - 0.2, x + 0.2, z - 0.25, z + 0.25, G, Y(N) - SLAB);
      for (let k = 0; k < N; k++) { box(x - 0.212, x + 0.212, Y(k), Y(k) + 0.8, z - 0.262, z + 0.262, YELLOW); for (const y of [0.14, 0.46]) box(x - 0.215, x + 0.215, Y(k) + y, Y(k) + y + 0.16, z - 0.265, z + 0.265, INK); box(x - 0.212, x + 0.212, Y(k) + 1.35, Y(k) + 2.05, z - 0.262, z + 0.262, LEVEL[k]); if (strip) { const e = x > 0 ? 1 : -1; sign(num(k), x + e * 0.224, Y(k) + 1.7, z, 0.44, 0.55, e * PI / 2); } }
    }
    yield;
    // ---- the bays: the lines, a stop at each head, and the list the cars are parked from
    const stalls = [], fits = function (k, e, z) { return e < 0 || (z < TZ0 - 2.2 && (k > 0 || z < -3.8 || z > 6.6)); };
    for (let k = 0; k <= N; k++) for (const e of [-1, 1]) for (let i = 0; i < 15; i++) {
      const z = -17.5 + i * 2.5, y = Y(k); if (!fits(k, e, z)) continue; const x0 = e > 0 ? 9.5 : -14.35, x1 = x0 + 4.85, blue = k === 0 && e > 0 && z > 0;
      for (const s of [-1, 1]) if (s < 0 || !fits(k, e, z + 2.5) || i === 14) box(x0, x1, y, y + 0.01, z + s * 1.25 - 0.05, z + s * 1.25 + 0.05, WHITE);
      if (blue) box(x0 + 1.0, x1 - 1.0, y, y + 0.009, z - 1.0, z + 1.0, 0x2a62a8);
      const h = e > 0 ? x1 - 0.75 : x0 + 0.75; conc(h - 0.08, h + 0.08, y, y + 0.11, z - 0.85, z + 0.85, 0xd2cfc5); stalls.push({ x: r.x + e * 11.75, z: r.z + z, h: e * PI / 2, y: k ? y : 0 });
    }
    for (let k = 0; k <= N; k++) for (const z of [-7, 7]) { arrow(L, 6.5, Y(k) + 0.012, z, PI, 0); arrow(L, -6.5, Y(k) + 0.012, z, 0, 0); }
    // hatching where nobody parks: the way to the stair
    for (let k = 0; k <= N; k++) for (let i = 0; i < 4; i++) { const g = new THREE.BoxGeometry(0.14, 0.01, 2.3); g.rotateY(0.9); L.push({ geo: g, color: YELLOW, x: 10.6 + i * 1.05, y: Y(k) + 0.005, z: 12.35 }); }

    // ---- the ground's own wall: low, with bars over it, open at the gate
    const bars = function (x0, x1, z0, z1, gap) { const ax = x1 - x0 > z1 - z0, len = ax ? x1 - x0 : z1 - z0, n = Math.round(len / (gap * (ph ? 2 : 1))), top = Y(1) - SLAB - 0.3; conc(x0, x1, G - 0.1, G + 0.7, z0, z1); b.block(x0, x1, z0, z1, G - 0.1, Y(1) - 0.3); for (let i = 1; i < n; i++) { const u = i / n, x = ax ? x0 + u * len : (x0 + x1) / 2, z = ax ? (z0 + z1) / 2 : z0 + u * len; box(x - 0.015, x + 0.015, G + 0.7, top, z - 0.015, z + 0.015, 0x6c757b); } };
    bars(WX - 0.18, WX, -WZ, -3.75, 0.22); bars(WX - 0.18, WX, 3.75, TZ0, 0.22); bars(-WX, -WX + 0.18, -WZ, WZ, 0.4); bars(-WX + 0.18, WX - 0.18, -WZ, -WZ + 0.18, 0.4); bars(-WX + 0.18, TX0, WZ - 0.18, WZ, 0.4);
    // the street face: fins hung off the spandrels, every one a shade on from the last
    { const n = ph ? 40 : 76, c0 = new THREE.Color(0x1d4f7c), c1 = new THREE.Color(0xe9c98a), q = new THREE.Color(); for (let i = 0; i < n; i++) { const z = -WZ + 0.2 + i * (TZ0 + WZ - 0.4) / (n - 1), u = i / (n - 1), w = 0.5 + 0.5 * Math.sin(u * 9 + 0.6); q.copy(c0).lerp(c1, min(1, max(0, u * 0.75 + w * 0.3))); box(WX + 0.08, WX + 0.3, Y(1) - 0.42 + (Math.abs(z) < 4.6 ? 0.98 : 0), Y(N) + 1.25 + w * 0.9, z - 0.025, z + 0.025, q.getHex()); } for (const y of [Y(1) + 0.75, Y(2) + 0.3, Y(3) + 0.3]) box(WX, WX + 0.1, y, y + 0.07, -WZ + 0.1, TZ0 - 0.1, STEEL); }

    // ---- the way in: the name over it, the height bar, the island, the machines, the arms
    box(WX, WX + 0.14, Y(1) - 0.42, Y(1) + 0.5, -4.3, 4.3, BLUE); sign([0, 0, 640, 96], WX + 0.155, Y(1) + 0.04, 0, 5.7, 0.8, PI / 2);
    box(WX + 0.1, WX + 0.16, G + 2.24, G + 2.4, -3.6, 3.6, YELLOW); for (const z of [-3.2, 3.2]) box(WX + 0.12, WX + 0.14, G + 2.4, Y(1) - 0.42, z - 0.01, z + 0.01, STEEL); sign([310, 268, 330, 62], WX + 0.175, G + 2.32, 0, 1.3, 0.22, PI / 2);
    for (const e of [-1, 1]) sign(e < 0 ? [310, 336, 160, 66] : [476, 336, 164, 66], WX + 0.175, G + 2.32, e * 2.3, 0.6, 0.24, PI / 2);
    conc(10.2, 14.0, G, G + 0.15, -0.32, 0.32); for (const x of [10.195, 13.885]) box(x, x + 0.12, G, G + 0.156, -0.325, 0.325, YELLOW); b.block(10.2, 14.0, -0.32, 0.32, G, G + 0.9);
    for (const q of [[13.1, -1], [11.9, 1]]) { box(q[0] - 0.17, q[0] + 0.17, G + 0.15, G + 1.35, -0.16, 0.16, q[1] < 0 ? 0x1c7d47 : 0xb02a30); const z = q[1] * 0.165; box(q[0] - 0.11, q[0] + 0.11, G + 0.98, G + 1.2, min(z, z + q[1] * 0.01), max(z, z + q[1] * 0.01), INK); box(q[0] - 0.05, q[0] + 0.05, G + 0.82, G + 0.86, min(z, z + q[1] * 0.02), max(z, z + q[1] * 0.02), WHITE); box(q[0] - 0.2, q[0] + 0.2, G + 1.35, G + 1.41, -0.19, 0.19, INK); }
    const arm = function (x, e) { box(x - 0.14, x + 0.14, G + 0.15, G + 1.05, e * 0.02 - 0.13, e * 0.02 + 0.13, YELLOW); const g = [[0, 0, e * 1.62, 0.05, 0.09, 3.24, WHITE]]; for (let i = 0; i < 4; i++) g.push([0, 0, e * (0.6 + i * 0.8), 0.054, 0.094, 0.34, 0xc22f2f]); const m = V.boxes(b.group, g, { name: "carpark-arm" }); m.position.set(x + 0.17, G + 0.95, 0); m.userData.mover = true; return { m: m, e: e, x: x, u: 0, off: 0 }; };
    const arms = [arm(12.3, -1), arm(11.1, 1)];
    { // ---- the booth: panels, glass, a flat roof run out over the hatch; the man, his till, what he sells, a stool and a heater
      const x0 = 10.4, x1 = 13.5, z0 = 4.05, z1 = 6.4, y = G; box(x0, x1, y, y + 0.06, z0, z1, 0x3a4046); b.deck(x0, x1, z0, z1, y + 0.06);
      const wall = function (a0, a1, c0, c1, sill) { box(a0, a1, y + 0.06, y + sill, c0, c1, TEAL); box(a0 - 0.02, a1 + 0.02, y + sill, y + sill + 0.05, c0 - 0.02, c1 + 0.02, WHITE); box(a0, a1, y + 2.1, y + 2.32, c0, c1, TEAL); b.block(a0, a1, c0, c1, y, y + 2.3); if (sill < 2) { const w = a1 - a0, d = c1 - c0; Gl.push([(a0 + a1) / 2, y + (sill + 0.05 + 2.1) / 2, (c0 + c1) / 2, max(0.02, w > d ? w - 0.016 : 0.02), 2.06 - sill, w > d ? 0.02 : d - 0.016, 0xcfe4ea]); } };
      wall(x0, 11.1, z0, z0 + 0.08, 1.05); wall(12.7, x1, z0, z0 + 0.08, 1.05); box(11.1, 12.7, y + 0.06, y + 1.0, z0, z0 + 0.08, TEAL); box(11.1, 12.7, y + 2.1, y + 2.32, z0, z0 + 0.08, TEAL); b.block(11.1, 12.7, z0, z0 + 0.08, y, y + 1.1); box(11.0, 12.8, y + 1.0, y + 1.05, z0 - 0.26, z0 + 0.5, STEEL);
      wall(x0, x0 + 0.08, z0 + 0.08, z1, 1.05); wall(x1 - 0.08, x1, z0 + 0.08, z1, 1.05); wall(x0 + 0.08, 11.3, z1 - 0.08, z1, 2.0); wall(12.2, x1 - 0.08, z1 - 0.08, z1, 2.0); box(11.3, 12.2, y + 2.1, y + 2.32, z1 - 0.08, z1, TEAL);
      for (const q of [[x0, z0], [x1 - 0.08, z0], [11.06, z0], [12.66, z0]]) box(q[0], q[0] + 0.08, y + 1.05, y + 2.1, q[1], q[1] + 0.081, WHITE);
      box(x0 - 0.15, x1 + 0.15, y + 2.32, y + 2.44, z0 - 0.55, z1 + 0.15, WHITE); box(x0 - 0.15, x1 + 0.15, y + 2.32, y + 2.442, z0 - 0.57, z0 - 0.55, BLUE);
      box(12.25, 12.6, y + 1.05, y + 1.16, z0 + 0.12, z0 + 0.42, INK); box(12.28, 12.57, y + 1.16, y + 1.36, z0 + 0.34, z0 + 0.38, INK); if (CBZ.cityRegisterPoint) CBZ.cityRegisterPoint(r.x + 12.42, y + 1.1, r.z + z0 + 0.27, 0, -1, { width: 0.35, height: 0.1, depth: 0.3 });
      box(x0 + 0.1, x0 + 0.45, y + 1.0, y + 1.03, z0 + 0.7, z1 - 0.2, WHITE); box(x1 - 0.45, x1 - 0.1, y + 0.06, y + 0.8, z1 - 0.9, z1 - 0.2, 0xe2e4e6); box(x1 - 0.47, x1 - 0.45, y + 0.14, y + 0.74, z1 - 0.84, z1 - 0.26, 0xbfc5c9);
      L.push({ geo: new THREE.CylinderGeometry(0.17, 0.17, 0.06, 14), color: 0x7a2f2a, x: 11.1, y: y + 0.68, z: 5.9 }); L.push({ geo: new THREE.CylinderGeometry(0.03, 0.03, 0.56, 8), color: STEEL, x: 11.1, y: y + 0.37, z: 5.9 }); L.push({ geo: new THREE.CylinderGeometry(0.19, 0.19, 0.03, 14), color: STEEL, x: 11.1, y: y + 0.075, z: 5.9 });
      glow(11.4, 12.4, y + 2.28, y + 2.31, 5.0, 5.1, 0xfff4d8); const w = V.wares && V.wares(SHOWN.map(function (q) { return [q[0], 11.2 + q[1], y + 1.05, z0 + 0.3, PI]; }), "carpark-kiosk"); if (w) b.group.add(w);
      sign([0, 268, 304, 244], 10.75, y + 1.55, z0 - 0.012, 0.56, 0.45, PI); }

    // ---- the stair tower: a street door, a lobby on every level, two flights round a wall, glass to the quay
    const TX1 = WX, TZ1 = WZ, top = Y(N) + 2.95, w = 0.2; const wall = function (x0, x1, y0, y1, z0, z1) { conc(x0, x1, y0, y1, z0, z1, 0xc9c6bd); b.block(x0, x1, z0, z1, y0, y1); };
    wall(TX0, TX1, G - 0.1, top, TZ0, TZ0 + w); wall(TX0, TX1, G - 0.1, top, TZ1 - w, TZ1); wall(TX0, TX0 + w, G - 0.1, top, TZ0 + w, 15.6); wall(TX0, TX0 + w, G - 0.1, top, 16.9, TZ1 - w);
    for (let k = 0; k <= N; k++) { wall(TX0, TX0 + w, Y(k) + 2.12, k < N ? Y(k + 1) : top, 15.6, 16.9); for (const z of [15.56, 16.86]) box(TX0 - 0.02, TX0 + w + 0.02, Y(k), Y(k) + 2.16, z, z + 0.08, LEVEL[k]); box(TX0 - 0.02, TX0 + w + 0.02, Y(k) + 2.08, Y(k) + 2.16, 15.56, 16.94, LEVEL[k]); box(TX0 + w + 0.02, TX0 + w + 0.07, Y(k) + 0.03, Y(k) + 2.06, 16.96, 18.16, 0x51606b); sign([646, 268, 378, 62], TX0 - 0.015, Y(k) + 2.42, 16.25, 2.1, 0.34, -PI / 2); sign(num(k), TX0 - 0.015, Y(k) + 1.6, 14.5, 1.1, 1.37, -PI / 2); sign(num(k), 10.7, Y(k) + 1.75, TZ0 + w + 0.015, 0.62, 0.78, 0); }
    const dz = 14.3; wall(TX1 - w, TX1, G - 0.1, top, TZ0 + w, dz - 0.6); wall(TX1 - w, TX1, G + 2.42, top, dz - 0.6, dz + 0.6); wall(TX1 - w, TX1, G - 0.1, G + 2.42, dz + 0.6, TZ1 - w); conc(TX1 - w, TX1, G + 2.42, top, dz + 0.6, 15.3, 0xc9c6bd); conc(TX1 - w, TX1, top - 0.3, top, 15.3, TZ1 - w, 0xc9c6bd); b.block(TX1 - w, TX1, dz + 0.6, TZ1 - w, G + 2.42, top);
    { const y0 = G + 2.42, y1 = top - 0.3, z0 = 15.3, z1 = TZ1 - w, x = TX1 - 0.09; Gl.push([x, (y0 + y1) / 2, (z0 + z1) / 2, 0.02, y1 - y0, z1 - z0, 0xcfe4ea]); for (let i = 0; i <= 4; i++) { const z = z0 + 0.03 + (z1 - z0 - 0.06) * i / 4; box(x - 0.05, x + 0.05, y0, y1, z - 0.03, z + 0.03, INK); } for (let i = 0; i <= 6; i++) { const y = y0 + 0.03 + (y1 - y0 - 0.06) * i / 6; box(x - 0.045, x + 0.045, y - 0.03, y + 0.03, z0, z1, INK); } }
    if (CBZ.cityMakeDoor) CBZ.cityMakeDoor(b.group, r.x, r.z, { x: TX1 - w / 2, z: dz, nx: -1, nz: 0 }, 1.2, { glazed: true, y0: G + 0.03, y1: G + 2.34 });
    conc(TX0 + w, TX1 - w, G - 0.05, G + 0.02, TZ0 + w, TZ1 - w, 0x8f8c84); b.deck(TX0 + w, TX1 - w, TZ0 + w, TZ1 - w, G + 0.02);
    const XA = 13.8, XB = 12.55, FW = 1.15, xw = 11.92, half = FH / 2; wall(13.125, 13.225, G, Y(N) + 1.0, ST0, ST1);
    for (let k = 0; k <= N; k++) {
      const y = Y(k); if (k) { conc(TX0 + w, TX1 - w, y - 0.2, y, TZ0 + w, ST0); b.deck(TX0, TX1 - w, TZ0 + w, ST0, y); conc(TX0 + w, xw, y - 0.2, y, ST0, TZ1 - w); b.deck(TX0, xw, ST0, TZ1 - w, y); }
      // the balustrade between lobby and stair
      for (const q of [0.5, 1.0]) box(xw - 0.05, xw, y + q, y + q + 0.045, ST0, TZ1 - w, LEVEL[k]); for (let i = 0; i <= 8; i++) { const z = ST0 + 0.03 + i * (TZ1 - w - ST0 - 0.06) / 8; box(xw - 0.04, xw - 0.01, y, y + 1.0, z - 0.015, z + 0.015, INK); } b.block(xw - 0.05, xw, ST0, TZ1 - w, y, y + 1.05);
      if (k === N) { for (const q of [0.5, 1.0]) box(13.225, TX1 - w, y + q, y + q + 0.045, ST0 - 0.05, ST0, LEVEL[k]); for (let i = 0; i < 4; i++) box(13.4 + i * 0.3, 13.43 + i * 0.3, y, y + 1.0, ST0 - 0.04, ST0 - 0.01, INK); b.block(13.225, TX1 - w, ST0 - 0.05, ST0, y, y + 1.05); continue; }
      conc(xw, TX1 - w, y + half - 0.2, y + half, ST1, TZ1 - w); b.deck(xw, TX1 - w, ST1, TZ1 - w, y + half);
      for (let i = 0; i < 9; i++) { const t = (i + 1) * half / 9, zA = ST0 + i * (ST1 - ST0) / 9, d = (ST1 - ST0) / 9; const tread = function (x, y0, z0) { conc(x - FW / 2, x + FW / 2, y0 + t - half / 9 - 0.12, y0 + t, z0, z0 + d, 0xc2bfb5); }; tread(XA, y, zA); box(XA - FW / 2, XA + FW / 2, y + t, y + t + 0.008, zA, zA + 0.05, YELLOW); tread(XB, y + half, ST1 - (i + 1) * d); box(XB - FW / 2, XB + FW / 2, y + half + t, y + half + t + 0.008, ST1 - i * d - 0.05, ST1 - i * d, YELLOW); }
      if (CBZ.stairs) { const f = function (x, y0, z0, z1) { CBZ.stairs.flight({ bottom: { x: r.x + x, y: y0, z: r.z + z0 }, top: { x: r.x + x, y: y0 + half, z: r.z + z1 }, width: FW, overlap: 0.3, steps: 9, plats: b.platforms, cols: b.colliders, underside: !k, owner: b }); }; f(XA, k ? y : y + 0.02, ST0, ST1); f(XB, y + half, ST1, ST0); }
      for (const q of [[XA + FW / 2 - 0.04, y, 1], [XB - FW / 2 + 0.02, y + half, -1]]) { const p0 = [q[0], q[1] + 0.95, q[2] > 0 ? ST0 : ST1], p1 = [q[0], q[1] + half + 0.95, q[2] > 0 ? ST1 : ST0]; V.limb(L, STEEL, p0, 0.022, p1, 0.022, 6); }
      glow(12.8, 13.5, y + FH - 0.23, y + FH - 0.2, 14.1, 14.3, 0xfdf6e2); glow(10.4, 11.2, y + FH - 0.23, y + FH - 0.2, 16.8, 17.0, 0xfdf6e2);
    }
    wall(xw, xw + 0.08, G, G + half - 0.2, ST1, TZ1 - w);
    glow(12.2, 13.2, top - 0.03, top, 16.2, 16.4, 0xfdf6e2); conc(TX0 - 0.15, TX1 + 0.15, top, top + 0.22, TZ0 - 0.15, TZ1 + 0.15, INK); b.deck(TX0, TX1, TZ0, TZ1, top + 0.22);
    // the machine you pay on foot, and a bin
    box(9.95, 10.6, G + 0.02, G + 1.75, TZ1 - w - 0.4, TZ1 - w - 0.02, BLUE); box(10.05, 10.5, G + 1.1, G + 1.45, TZ1 - w - 0.42, TZ1 - w - 0.4, 0x0f1c22); for (const y of [0.75, 0.92]) box(10.12, 10.42, G + y, G + y + 0.03, TZ1 - w - 0.42, TZ1 - w - 0.4, INK); sign([646, 408, 378, 60], 10.75, G + 2.05, TZ1 - w - 0.015, 1.9, 0.3, PI); b.block(9.95, 10.6, TZ1 - w - 0.4, TZ1 - w, G, G + 1.8);
    L.push({ geo: new THREE.CylinderGeometry(0.2, 0.18, 0.75, 14), color: 0x3b4248, x: 11.5, y: G + 0.4, z: TZ1 - w - 0.3 });
    // the blue P on its roof, turned to the street and the avenue
    { const x = 12.05, z = 16.35, y = top + 1.65, s = 1.1; for (const e of [-1, 1]) box(x + e * 0.5 - 0.05, x + e * 0.5 + 0.05, top + 0.22, y - s, z - 0.05, z + 0.05, INK); box(x - s, x + s, y - s, y + s, z - s, z + s, 0x1a5fae); for (let i = 0; i < 4; i++) { const a = i * PI / 2; sign([768, 0, 256, 256], x + Math.sin(a) * (s + 0.015), y, z + Math.cos(a) * (s + 0.015), 2 * s, 2 * s, a); } }
    sign([646, 336, 378, 66], WX + 0.02, G + 2.62, 14.3, 1.5, 0.26, PI / 2);
    yield;
    // ---- the roof: four lamp posts on the well's guards, a planter of grass by the tower
    const heads = []; const at = function (x, y, z, s, rr, gy) { heads.push({ x: r.x + x, y: y, z: r.z + z, s: s, gy: gy, r: rr }); };
    for (const e of [-1, 1]) for (const z of [-7.5, 7.5]) { const y = Y(N) + 0.92, x = e * RX; L.push({ geo: new THREE.CylinderGeometry(0.05, 0.075, 4.2, 8), color: INK, x: x, y: y + 2.1, z: z }); box(min(x, x + e * 1.1), max(x, x + e * 1.1), y + 4.16, y + 4.22, z - 0.03, z + 0.03, INK); box(x + e * 1.15 - 0.28, x + e * 1.15 + 0.28, y + 4.13, y + 4.2, z - 0.12, z + 0.12, INK); glow(x + e * 1.15 - 0.24, x + e * 1.15 + 0.24, y + 4.115, y + 4.13, z - 0.09, z + 0.09, 0xfff4dc); at(x + e * 1.15, y + 4.08, z, 1.3, 7, Y(N) + 0.02); }
    for (const z of [-9, 0, 9]) for (const e of [-1, 1]) at(e * 6.5, Y(1) - 0.4, z, 0.8, 5, G + 0.02); at(12, G + 2.3, 3.2, 0.9, 3.5, G + 0.02);

    metres(V.boxes(b.group, C, { name: "carpark-concrete", mat: concrete() }), 4.5); V.boxes(b.group, L, { name: "carpark" }); V.boxes(b.group, E, { glow: true, name: "carpark-lamps" }); V.panes(b, Gl, V.clear(), "carpark-glass"); if (SH) V.boards(b.group, SH, B, "carpark-signs"); V.lamps(env.root, heads);
    // the cars: full on the ground and thin on the roof
    if (CBZ.carParks) CBZ.carParks.register({ id: "east-quay:decks", stalls: stalls, door: { x: r.x + 9, z: r.z + 13 }, cap: ph ? 16 : 40, fill: function (dn, s) { const k = Math.round(((s.y || G) - G) / FH); return [0.8, 0.62, 0.36, 0.12][k] * (0.5 + 0.5 * (1 - dn)); } });
    const q = V.record(env, r, D, b, [WX, 2.6, -1, 0], [11.9, 4.98, PI], top); GATE = { x: r.x, z: r.z, y: G, arms: arms, car: null, paid: false, told: 0, lot: q.lot }; return q;
  }
  // an arrow painted on the floor, pointing -z turned by yaw, tilted with the ramp it is on
  function arrow(list, x, y, z, yaw, ang) {
    const s = new THREE.Shape(); s.moveTo(-0.09, -1.0); s.lineTo(0.09, -1.0); s.lineTo(0.09, 0.2); s.lineTo(0.36, 0.2); s.lineTo(0, 1.0); s.lineTo(-0.36, 0.2); s.lineTo(-0.09, 0.2); s.lineTo(-0.09, -1.0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: false }); g.rotateX(-PI / 2 + ang); if (yaw) g.rotateY(yaw); list.push({ geo: g, color: WHITE, x: x, y: y, z: z });
  }

  /* THE ARMS. Each lifts for a car in its lane. In is free; out, the ticket: with no money the arm stays down, and a car
     that goes on anyway takes it off its post for two minutes. */
  function carOf() { const P = CBZ.player; return P && P.driving && P._vehicle && P._vehicle.pos ? P._vehicle : null; }
  if (CBZ.onUpdate) CBZ.onUpdate(46.5, function (dt) {
    const W = GATE; if (!W || !CBZ.game || CBZ.game.mode !== "city") return;
    const c = carOf(), lx = c ? c.pos.x - W.x : 99, lz = c ? c.pos.z - W.z : 99, near = c && lx > 5 && lx < 21 && Math.abs(lz) < 5 && Math.abs((c.group ? c.group.position.y : c.pos.y || 0) - W.y) < 1.2;
    if (!near) { W.car = null; W.paid = false; } else if (!W.car) { W.car = c; W.out = lx < 11; }
    if (near && W.out && !W.paid && lz > -0.6 && lx > 6.4 && lx < 11.2) {
      const E = CBZ.city; W.paid = !!(E && E.spend && E.spend(FARE)); if (W.paid) { if (CBZ.sfx) CBZ.sfx("coin"); if (E.note) E.note("Parking $" + FARE + ".", 1.4); } else if ((W.told -= dt) <= 0) { W.told = 4; if (E && E.note) E.note("The way out is $" + FARE + ".", 1.6); }
    }
    for (const a of W.arms) {
      const mine = near && (a.e < 0 ? !W.out && lz < 0.4 && lx > a.x - 3.5 && lx < a.x + 7 : W.out && W.paid && lx > a.x - 6 && lx < a.x + 4);
      if (a.off > 0) { a.off -= dt; if (a.off <= 0) { a.m.position.y = W.y + 0.95; a.m.rotation.set(0, 0, 0); a.u = 0; } continue; }
      const u = a.u; a.u += ((mine ? 1 : 0) - a.u) * min(1, dt * 3.2); if (Math.abs(a.u - u) > 1e-5) a.m.rotation.x = -a.e * a.u * 1.45;
      if (near && a.u < 0.3 && Math.abs(lx - a.x) < 1.6 && lz * a.e > 0.3 && lz * a.e < 3.4) { a.off = 120; a.m.position.y = W.y + 0.06; a.m.rotation.set(0, 0.5, 0); if (CBZ.sfx) CBZ.sfx("crash"); }
    }
  });
  // the best thing standing on the decks tonight
  function best() {
    let q = null; for (const c of CBZ.cityCars || []) if (c && !c.dead && c._carPark === "east-quay:decks" && c.pos && GATE && Math.abs(c.pos.x - GATE.x) < WX && Math.abs(c.pos.z - GATE.z) < WZ && c.model && (!q || (c.model.value || 0) > (q.model.value || 0))) q = c;
    return q;
  }
  V.add("multistorey", {
    name: "East Quay Parking", sign: BLUE, w: 30, d: 39, storeys: 1, color: CONC, keeper: "Attendant", wear: TEAL,
    hours: null, till: 160, trade: { cat: "service", cls: "flow" }, stock: SHOWN.map(function (q) { return q[0]; }),
    icon: { c: "#1a5fae", r: 48, n: "Car park", g: function (g) { g.fillRect(-4.6, -7.5, 3.2, 15); g.beginPath(); g.arc(0.2, -3, 4.5, -PI / 2, PI / 2); g.lineTo(-2, 1.5); g.lineTo(-2, -1.4); g.lineTo(0.2, -1.4); g.arc(0.2, -3, 1.6, PI / 2, -PI / 2, true); g.lineTo(-2, -4.6); g.lineTo(-2, -7.5); g.fill(); } },
    raise: raise,
    ask: function (v, lot, add) {
      add("tip", "Anything good in tonight? $20", function (vv) {
        const c = best(); if (!c) return V.say(vv, "Hatchbacks. Come back later."); if (!V.pay(vv, 20, "Then I saw nothing.")) return;
        const k = max(0, Math.round(((c.group ? c.group.position.y : c.pos.y || 0) - GATE.y) / FH)), s = c.pos.x > GATE.x ? "street side" : "back wall"; V.say(vv, (c.model.name || "One") + ". " + (k === 0 ? "This floor" : k === N ? "On the roof" : "Level " + k) + ", " + s + ". I'm on my break.");
      });
    },
  });
})();
