/* ============================================================
   city/venue_grounds.js: PLACES THAT ARE NOT A BOX WITH A DOOR.

   BUBBLE LANE CAR WASH: a drive-through tunnel under white fins, an office
   beside it, two vacuum bays. Drive in off South Street with $15 on you: the
   light goes green, the foam, the brushes, the rinse and the blowers run as
   the car passes them, and what was on the paint is off it (systems/gore.js
   CBZ.goreWashCar). Out the far end onto Quay Road.
   THE PALM HOUSE: an iron and glass conservatory, a barrel vault with a dome
   at its crossing, palms and ferns under it, benches, a gardener with cut
   flowers. It glows at night.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, V = CBZ && CBZ.cityVenues;
  if (!V || !window.THREE) return;
  const THREE = window.THREE, PI = Math.PI, min = Math.min, max = Math.max;
  const INK = 0x23262c, WHITE = 0xf2f3f0, STEEL = 0xaab0b5, TEAL = 0x2aa3a0, PINK = 0xe2568a, IRON = 0xe6ebe4, BRICK = 0x9a5a45, STONE = 0xcfc6b2;
  const phone = function () { return CBZ.deviceClass === "phone"; };

  /* a group on the lot, and what a lot with no shell carries */
  function ground(env, r, D, name) {
    const g = new THREE.Group(); g.name = name; g.position.set(r.x, 0, r.z); env.root.add(g);
    const b = { group: g, ox: r.x, oz: r.z, w: r.w, d: r.d, colliders: [], platforms: [] };
    b.block = function (x0, x1, z0, z1, y0, y1, o) { return V.solid(b, r.x + x0, r.x + x1, r.z + z0, r.z + z1, y0, y1, o); };
    b.deck = function (x0, x1, z0, z1, top) { return V.deck(b, r.x + x0, r.x + x1, r.z + z0, r.z + z1, top); };
    return b;
  }
  function record(env, r, D, b, door, vendor, h) {
    const lot = r.lot || { cx: r.x, cz: r.z, w: r.w, d: r.d, district: env.district || "island" }, shop = V.shopOf(r.kind);
    lot.kind = shop.kind; lot.noBoard = true; if (D.civic) lot.private = true;
    lot.building = { shop: shop, name: D.name, sign: D.sign, side: door[2] > 0 ? 2 : door[2] < 0 ? 3 : door[3] > 0 ? 0 : 1, venue: r.kind, trade: "venue-" + r.kind, group: b.group, ox: r.x, oz: r.z, w: r.w, d: r.d, h: h, storeys: 1, FH: h, keeperWear: D.wear || null, lone: true,
      door: { x: r.x + door[0], z: r.z + door[1], nx: door[2], nz: door[3] }, vendorSpot: { x: r.x + vendor[0], z: r.z + vendor[1], face: vendor[2] }, colliders: b.colliders, platforms: b.platforms };
    V.file(env, r, lot); return { b: lot.building, lot: lot };
  }
  function mat(o) { const m = new THREE.MeshLambertMaterial(o); m._shared = true; return m; }
  let CLEAR = null; function clear() { return CLEAR || (CLEAR = mat({ color: 0xbfd6dc, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide })); }
  function panes(b, list, m, name) { const q = V.boxes(b.group, list, { mat: m, shadow: false, name: name }); if (q) { q.renderOrder = 2; q.receiveShadow = false; } return q; }

  V.ground = ground; V.record = record; V.clear = clear; V.panes = panes;            // (venue_carpark.js, venue_school.js)

  /* ==========================================================================
     THE CAR WASH. Its own frame: +z to South Street, -x to Quay Road; the
     tunnel runs in from +z.
     ========================================================================== */
  const TX = 3.9, TW = 2.3, Z0 = 9.4, Z1 = -4.4, FARE = 15;
  let WASH = null;
  function washSheet() {
    return V.sheet("carwash", 1024, 512, function (c) {
      c.fillStyle = "#e2568a"; c.fillRect(0, 0, 1024, 150); V.words(c, "Bubble Lane", 20, 4, 620, 140, "#ffffff", "Georgia, serif", { weight: "italic bold" }); V.words(c, "CAR WASH", 660, 36, 344, 84, "#fff3a8", "Arial Black, Arial");
      c.fillStyle = "#f6f4ea"; c.fillRect(0, 156, 300, 224); V.words(c, "WASH $15", 10, 164, 280, 60, "#c22f63", "Arial Black, Arial"); const R = ["Foam, brush, rinse, dry", "Neutral. Foot off the brake.", "Windows up", "No trucks over 3 m"]; for (let i = 0; i < 4; i++) V.words(c, R[i], 10, 232 + i * 34, 280, 30, "#23262c", "Arial", { weight: i ? "normal" : "bold" });
      c.fillStyle = "#2aa3a0"; c.fillRect(306, 156, 330, 70); V.words(c, "OFFICE", 316, 162, 310, 58, "#ffffff", "Arial Black, Arial"); c.fillStyle = "#23262c"; c.fillRect(306, 232, 330, 70); V.words(c, "EXIT", 316, 238, 310, 58, "#9ff0c4", "Arial Black, Arial"); c.fillStyle = "#2aa3a0"; c.fillRect(642, 156, 378, 146); V.words(c, "VACUUM", 652, 160, 358, 80, "#ffffff", "Arial Black, Arial"); V.words(c, "free with a wash", 652, 244, 358, 50, "#fff3a8", "Georgia, serif", { weight: "italic" });
      // the board over the counter, and the picture on the end wall
      c.fillStyle = "#1c3a3a"; c.fillRect(0, 386, 620, 126); c.fillStyle = "#e2568a"; c.fillRect(0, 386, 620, 8); V.words(c, "WASH", 16, 402, 170, 62, "#ffffff", "Arial Black, Arial"); V.words(c, "$15", 190, 398, 120, 70, "#fff3a8", "Arial Black, Arial"); V.words(c, "Vacuum free after", 16, 468, 294, 34, "#9ff0e4", "Georgia, serif", { weight: "italic" });
      const W2 = ["Pay here, drive in on green", "Aerials down, windows up", "Mirrors in. No trucks over 3 m"]; for (let i = 0; i < 3; i++) V.words(c, W2[i], 330, 402 + i * 35, 280, 30, "#f4f2ea", "Arial", { weight: "normal", align: "left" });
      V.cell(c, 624, 386, 400, 126, function () {
        const g = c.createLinearGradient(0, 386, 0, 512); g.addColorStop(0, "#f7c4d8"); g.addColorStop(1, "#fdf1dc"); c.fillStyle = g; c.fillRect(624, 386, 400, 126); c.fillStyle = "#2aa3a0"; c.fillRect(624, 490, 400, 22);
        c.fillStyle = "#c22f63"; c.beginPath(); c.moveTo(706, 486); c.lineTo(704, 456); c.quadraticCurveTo(730, 446, 762, 444); c.quadraticCurveTo(790, 412, 830, 412); c.quadraticCurveTo(872, 412, 892, 442); c.quadraticCurveTo(934, 444, 942, 462); c.lineTo(942, 486); c.fill(); c.fillStyle = "#dff2f6"; c.beginPath(); c.moveTo(778, 443); c.quadraticCurveTo(796, 420, 822, 420); c.lineTo(822, 443); c.fill(); c.beginPath(); c.moveTo(830, 420); c.quadraticCurveTo(858, 420, 876, 443); c.lineTo(830, 443); c.fill();
        for (const x of [748, 898]) { c.fillStyle = "#1c1d20"; c.beginPath(); c.arc(x, 488, 19, 0, 7); c.fill(); c.fillStyle = "#e8e4d8"; c.beginPath(); c.arc(x, 488, 9, 0, 7); c.fill(); }
        for (let i = 0; i < 26; i++) { const x = 660 + (i * 53) % 330, y = 398 + (i * 37) % 66, r = 4 + (i * 7) % 9; c.fillStyle = "rgba(255,255,255,0.75)"; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.strokeStyle = "rgba(90,170,190,0.7)"; c.lineWidth = 1.5; c.stroke(); }
      });
    }, { lit: true });
  }
  function* wash(env, r, D) {
    const b = ground(env, r, D, "carwash"), L = [], G = [], Gl = [], box = function (x, y, z, w, h, d, c, lit) { (lit ? G : L).push([x, y, z, w, h, d, c]); }, hw = r.w / 2, hd = r.d / 2, H = 3.5, SH = washSheet(), B = [], tone = function (i) { return i % 2 ? TEAL : PINK; };
    // ---- the yard: tarmac, the lane's lines, kerbs, the drives over the footways
    box(0, 0.06, 0, r.w, 0.03, r.d, 0x44474b); for (const q of r.drives || []) L.push([(q.v ? q.a0 + q.a1 : q.b0 + q.b1) / 2 - r.x, 0.036, (q.v ? q.b0 + q.b1 : q.a0 + q.a1) / 2 - r.z, q.v ? q.a1 - q.a0 + 0.12 : q.b1 - q.b0, 0.075, q.v ? q.b1 - q.b0 : q.a1 - q.a0 + 0.12, 0x4a4d50]);
    for (const e of [-1, 1]) box(TX + e * (TW + 0.05), 0.082, (Z0 + hd) / 2, 0.1, 0.014, hd - Z0, 0xf2d24a); box(TX, 0.082, hd - 0.9, 0.14, 0.014, 1.4, WHITE); for (const e of [-1, 1]) L.push([TX + e * 0.24, 0.083, hd - 1.45, 0.14, 0.014, 0.8, WHITE, e * 0.6]);
    // ---- the tunnel: a dado of glazed tile, windows over it, a flat roof, a drain down the middle, the conveyor's rail
    const zc = (Z0 + Z1) / 2, zl = Z0 - Z1; box(TX, 0.08, zc, 2 * TW, 0.02, zl, 0x6f7578); box(TX, 0.092, zc, 0.5, 0.02, zl, 0x3a3f43); for (let i = 0; i < 28; i++) box(TX, 0.104, Z1 + (i + 0.5) * zl / 28, 0.5, 0.01, 0.06, 0x8a9094); box(TX - 1.35, 0.13, zc, 0.12, 0.1, zl - 0.6, 0xd9b43a);
    for (const e of [-1, 1]) {
      const x = TX + e * (TW + 0.1); box(x, 0.65, zc, 0.2, 1.3, zl, WHITE); for (let i = 0; i < 14; i++) box(x - e * 0.105, 0.95, Z1 + (i + 0.5) * zl / 14, 0.02, 0.34, 0.42, tone(i)); box(x, 1.33, zc, 0.26, 0.08, zl, STEEL); box(x, 3.0, zc, 0.2, 1.0, zl, WHITE); b.block(x - 0.1, x + 0.1, Z1, Z0, 0, H);
      const n = 6; for (let i = 0; i <= n; i++) box(x, 1.93, Z1 + i * zl / n + (i ? i === n ? -0.08 : 0 : 0.08), 0.2, 1.14, 0.16, WHITE); Gl.push([x, 1.93, zc, 0.03, 1.15, zl - 0.2, 0xcfe8ee]);
    }
    box(TX, H + 0.12, zc, 2 * TW + 0.5, 0.24, zl + 0.2, WHITE); for (let i = 0; i < 5; i++) { const z = Z1 + (i + 0.5) * zl / 5; box(TX, H - 0.03, z, 0.18, 0.04, 1.6, 0xeafcff, true); box(TX - 1.4, H - 0.03, z, 0.1, 0.03, 1.6, i % 2 ? 0xff8ab4 : 0x7ff0ea, true); box(TX + 1.4, H - 0.03, z, 0.1, 0.03, 1.6, i % 2 ? 0x7ff0ea : 0xff8ab4, true); }
    // the fins: pairs of white blades that cross over the roof, taller toward the street
    for (let i = 0; i < 6; i++) { const z = Z1 + 0.6 + i * (zl - 1.2) / 5, h = 5.0 + i * 0.42; for (const e of [-1, 1]) { V.limb(L, WHITE, [TX + e * (TW + 0.62), 0.05, z], 0.17, [TX + e * (TW + 0.3), H + 0.2, z], 0.15, 4); V.limb(L, WHITE, [TX + e * (TW + 0.3), H + 0.2, z], 0.15, [TX - e * 0.5, h, z], 0.06, 4); b.block(TX + e * (TW + 0.62) - 0.18, TX + e * (TW + 0.62) + 0.18, z - 0.16, z + 0.16, 0, 2.6); } }
    // the machines: a foam arch, two pairs of side brushes, an overhead brush, a curtain of cloth, a rinse arch, the blowers
    const arch = function (z, c) { for (const e of [-1, 1]) box(TX + e * (TW - 0.12), 1.55, z, 0.12, 2.9, 0.14, c); box(TX, 2.98, z, 2 * TW - 0.2, 0.12, 0.14, c); for (let i = 0; i < 5; i++) { box(TX - 1.6 + i * 0.8, 2.9, z, 0.07, 0.08, 0.07, INK); for (const e of [-1, 1]) box(TX + e * (TW - 0.2), 0.6 + i * 0.5, z, 0.06, 0.07, 0.07, INK); } }; arch(6.6, PINK); arch(-1.1, TEAL);
    for (const z of [3.9, 0.6]) for (const e of [-1, 1]) { box(TX + e * (TW - 0.1), 3.0, z, 0.18, 0.2, 0.2, STEEL); box(TX + e * (TW - 0.1), 0.24, z, 0.18, 0.24, 0.2, STEEL); } for (let i = 0; i < 9; i++) box(TX - 1.6 + i * 0.4, 2.55, 5.3 + (i % 2) * 0.16, 0.3, 1.1, 0.02, tone(i)); box(TX, 3.14, 5.38, 3.8, 0.08, 0.3, STEEL);
    for (const z of [-2.4, -3.6]) { box(TX, 2.95, z, 2.6, 0.5, 0.62, 0xd9dde0); for (const u of [-0.8, 0, 0.8]) box(TX + u, 2.66, z, 0.5, 0.1, 0.36, INK); for (const e of [-1, 1]) box(TX + e * (TW - 0.24), 1.3, z, 0.4, 0.7, 0.56, 0xd9dde0); }
    // ---- the office: brick to the sill, glass over, a flat roof run out as a canopy; the plant room behind
    const X0 = -2.6, X1 = TX - TW - 0.2, OZ = 1.2, wt = 0.16, oh = 3.0, dz = 5.6; box((X0 + X1) / 2, 0.1, (OZ + Z0) / 2, X1 - X0, 0.08, Z0 - OZ, 0xcfd6d4); b.deck(X0, X1, OZ, Z0, 0.14);
    const wall = function (x0, x1, z0, z1) { const w = x1 - x0, d = z1 - z0; box((x0 + x1) / 2, 0.5, (z0 + z1) / 2, w, 1.0, d, TEAL); box((x0 + x1) / 2, 1.03, (z0 + z1) / 2, w + 0.06, 0.07, d + 0.06, WHITE); box((x0 + x1) / 2, 2.85, (z0 + z1) / 2, w, 0.4, d, WHITE); Gl.push([(x0 + x1) / 2, 1.86, (z0 + z1) / 2, w > d ? w - 0.1 : 0.03, 1.6, w > d ? 0.03 : d - 0.1, 0xcfe8ee]); const n = Math.max(1, Math.round(max(w, d) / 1.3)); for (let i = 0; i <= n; i++) { const u = i / n; box(w > d ? x0 + 0.05 + u * (w - 0.1) : (x0 + x1) / 2, 1.86, w > d ? (z0 + z1) / 2 : z0 + 0.05 + u * (d - 0.1), 0.08, 1.62, 0.08, WHITE); } b.block(x0, x1, z0, z1, 0, oh); };
    wall(X0, X1, Z0 - wt, Z0); wall(X0, X0 + wt, OZ, dz - 0.62); wall(X0, X0 + wt, dz + 0.62, Z0 - wt); box(X0 + wt / 2, 2.72, dz, wt, 0.66, 1.24, WHITE); box((X0 + X1) / 2, oh / 2 + 0.1, OZ + 0.06, X1 - X0, oh, 0.12, WHITE); b.block(X0, X1, OZ, OZ + 0.12, 0, oh); box((X0 + X1) / 2 - 0.35, oh + 0.14, (OZ + Z0) / 2 + 0.3, X1 - X0 + 1.1, 0.22, Z0 - OZ + 1.0, WHITE); box((X0 + X1) / 2 - 0.35, oh + 0.14, Z0 + 0.82, X1 - X0 + 1.14, 0.12, 0.06, PINK, true);
    if (CBZ.cityMakeDoor) CBZ.cityMakeDoor(b.group, r.x, r.z, { x: X0 + wt / 2, z: dz, nx: 1, nz: 0 }, 1.24, { glazed: true, y0: 0.14, y1: 2.36 });
    { // inside: the counter by the tunnel's window, the till, chairs, a rack of air fresheners and cloths, a drinks machine
      const cz = 6.9; box(-0.2, 0.55, cz, 2.0, 0.9, 0.5, WHITE); box(-0.2, 0.55, cz - 0.26, 1.9, 0.5, 0.02, PINK); box(-0.2, 1.02, cz, 2.1, 0.05, 0.62, 0x3a4048); b.block(-1.2, 0.8, cz - 0.27, cz + 0.27, 0, 1.05); box(0.3, 1.1, cz + 0.02, 0.36, 0.1, 0.34, INK); box(0.3, 1.27, cz + 0.08, 0.32, 0.22, 0.04, INK); if (CBZ.cityRegisterPoint) CBZ.cityRegisterPoint(r.x + 0.3, 1.1, r.z + cz, 0, 1, { width: 0.36, height: 0.1, depth: 0.34 });
      box(0.6, 1.05, OZ + 0.5, 0.86, 1.85, 0.7, 0x2a5f8a); box(0.52, 1.3, OZ + 0.86, 0.6, 1.0, 0.02, 0xbfe6f4, true); box(0.88, 1.1, OZ + 0.86, 0.12, 0.4, 0.03, INK); b.block(0.17, 1.03, OZ, OZ + 0.86, 0, 2.0); for (let i = 0; i < 12; i++) box(0.31 + (i % 4) * 0.14, 0.98 + ((i / 4) | 0) * 0.32, OZ + 0.875, 0.08, 0.2, 0.02, [PINK, 0xe8b53a, TEAL][i % 3]);
      for (let i = 0; i < 2; i++) { const z = 2.4 + i * 0.7; box(X0 + 0.55, 0.52, z, 0.5, 0.06, 0.5, PINK); box(X0 + 0.32, 0.8, z, 0.05, 0.5, 0.5, PINK); box(X0 + 0.55, 0.32, z, 0.08, 0.36, 0.08, STEEL); box(X0 + 0.55, 0.16, z, 0.4, 0.04, 0.4, STEEL); if (CBZ.propRegisterSeat) CBZ.propRegisterSeat(r.x + X0 + 0.55, 0.14, r.z + z, PI / 2, "chair", null, { cushion: 0.42, floorBelow: 0 }); }
      const rx = X1 - 0.2; for (const y of [0.6, 1.0]) box(rx, y, 4.4, 0.3, 0.04, 1.4, STEEL); // sprays and wax tins over, folded cloths and sponges under
      for (let i = 0; i < 6; i++) { const z = 3.85 + i * 0.22, c = [TEAL, PINK, 0xe8b53a][i % 3]; if (i % 2) { L.push({ geo: new THREE.CylinderGeometry(0.055, 0.055, 0.06, 12), color: 0xb8433a, x: rx, y: 1.05, z: z }); L.push({ geo: new THREE.CylinderGeometry(0.055, 0.055, 0.06, 12), color: 0x2a4a6a, x: rx, y: 1.112, z: z }); } else { L.push({ geo: new THREE.CylinderGeometry(0.03, 0.036, 0.17, 10), color: c, x: rx, y: 1.105, z: z }); box(rx, 1.215, z, 0.03, 0.05, 0.03, WHITE); box(rx - 0.025, 1.245, z, 0.08, 0.025, 0.028, INK); } for (let k = 0; k < 3; k++) box(rx + (k % 2) * 0.008, 0.64 + k * 0.034, z, 0.2, 0.03, 0.16, i % 2 ? 0xe8d36a : k % 2 ? c : F2(c)); }
      for (let i = 0; i < 6; i++) for (let k = 0; k < 11; k++) if ((i + k) % 2) box(X0 + 0.5 + i * 0.6, 0.145, OZ + 0.42 + k * 0.6, 0.6, 0.012, 0.6, 0x8fc9c6); b.block(rx - 0.16, X1, 3.7, 5.1, 0, 1.2); box((X0 + X1) / 2, oh - 0.01, 4.6, 1.2, 0.04, 0.3, 0xf6fbff, true); }
    { const z0 = Z1 + 0.1; box((X0 + X1) / 2, 1.5, (z0 + OZ) / 2, X1 - X0, 3.0, OZ - z0, WHITE); box((X0 + X1) / 2, 3.06, (z0 + OZ) / 2, X1 - X0 + 0.2, 0.14, OZ - z0 + 0.1, STEEL); b.block(X0, X1, z0, OZ, 0, 3.1); box(X0 - 0.02, 0.45, (z0 + OZ) / 2, 0.04, 0.9, OZ - z0, TEAL); for (let k = 0; k < 2; k++) { const z = z0 + 1.4 + k * 2.6; box(X0 - 0.02, 1.9, z, 0.05, 1.3, 2.0, 0x9aa1a7); for (let i = 0; i < 8; i++) box(X0 - 0.05, 1.36 + i * 0.155, z, 0.05, 0.04, 1.9, 0x7a8188); } for (let i = 0; i < 3; i++) L.push({ geo: new THREE.CylinderGeometry(0.5, 0.5, 1.5, 14), color: i === 1 ? 0x3a6a9a : 0xe6e9ea, x: -1.7 + i * 1.15, y: 3.9, z: z0 + 1.0 }); }
    // ---- the vacuum bays: two posts under shade sails, hoses, a bin; lines on the tarmac
    for (const z of [-2.6, 0.6]) { box(-3.3, 1.2, z, 0.5, 2.1, 0.5, TEAL); box(-3.3, 2.32, z, 0.56, 0.16, 0.56, WHITE); box(-3.57, 1.5, z, 0.03, 0.5, 0.36, WHITE); for (let i = 0; i < 6; i++) { const a = i * 0.6, a1 = a + 0.6; V.limb(L, INK, [-3.62, 1.1 - Math.sin(a) * 0.5, z - 0.5 + a * 0.28], 0.035, [-3.62, 1.1 - Math.sin(a1) * 0.5, z - 0.5 + a1 * 0.28], 0.035, 5); } b.block(-3.56, -3.04, z - 0.26, z + 0.26, 0, 2.4); L.push({ geo: new THREE.CylinderGeometry(0.26, 0.24, 0.8, 12), color: 0x3a4048, x: -3.3, y: 0.48, z: z + 0.75 }); }
    for (const z of [-4.2, -1.0, 2.2]) box(-5.2, 0.083, z, 3.4, 0.014, 0.1, WHITE); if (r.cars) r.cars.push({ x: r.x - 5.3, z: r.z - 2.6, vertical: false, rare: false, heading: PI / 2 });
    // ---- the names: a band over the mouth, the menu on its post, a pylon at the corner
    box(TX, H + 1.0, Z0 + 0.14, 6.2, 1.1, 0.14, 0xb83a6a); for (const e of [-2.2, -0.7, 0.7, 2.2]) { box(TX + e, H + 0.75, Z0 + 0.02, 0.1, 1.1, 0.1, STEEL); V.limb(L, STEEL, [TX + e, H + 1.3, Z0 - 0.02], 0.03, [TX + e, H + 0.24, Z0 - 0.9], 0.03, 5); } if (SH) { const q = function (px, x, y, z, w, h, yaw) { B.push({ px: px, x: x, y: y, z: z, w: w, h: h, yaw: yaw || 0 }); }; q([0, 0, 1024, 150], TX, H + 1.0, Z0 + 0.225, 6.0, 0.9); q([0, 156, 300, 224], 0.7, 1.65, Z0 + 1.35, 1.2, 0.9); box(0.7, 1.65, Z0 + 1.3, 1.3, 1.0, 0.07, WHITE); box(0.7, 0.6, Z0 + 1.3, 0.12, 1.1, 0.1, STEEL); b.block(0.05, 1.35, Z0 + 1.2, Z0 + 1.4, 0, 2.2); q([306, 156, 330, 70], X0 - 0.03, 2.78, dz, 1.1, 0.23, -PI / 2);
      q([0, 386, 620, 126], -0.2, 2.42, 6.955, 2.3, 0.467, PI); box(-0.2, 2.42, 7.0, 2.4, 0.56, 0.06, INK); for (const e of [-1, 1]) box(-0.2 + e * 0.9, 2.84, 7.0, 0.03, 0.32, 0.03, STEEL);
      q([624, 386, 400, 126], -1.35, 1.9, OZ + 0.17, 1.9, 0.6); box(-1.35, 1.9, OZ + 0.14, 1.98, 0.68, 0.04, WHITE); box((X0 + X1) / 2, 0.62, OZ + 0.13, X1 - X0 - 0.2, 0.96, 0.03, TEAL); box((X0 + X1) / 2, 1.12, OZ + 0.135, X1 - X0 - 0.2, 0.05, 0.05, PINK); q([306, 232, 330, 70], TX, H + 0.5, Z1 - 0.12, 1.8, 0.38, PI); box(TX, H + 0.5, Z1 - 0.06, 1.9, 0.46, 0.08, INK); for (const e of [-1, 1]) { box(-3.3, 2.75, -1, 0.08, 0.6, 1.5, TEAL); q([642, 156, 378, 146], -3.3 + e * 0.05, 2.75, -1, 1.44, 0.55, e * PI / 2); }
      const px = -hw + 0.9, pz = hd - 0.9; for (const e of [-1, 1]) box(px + e * 0.6, 3.0, pz, 0.16, 6.0, 0.16, WHITE); box(px, 5.2, pz, 3.4, 0.62, 0.2, 0xb83a6a); for (const e of [-1, 1]) q([0, 0, 1024, 150], px, 5.2, pz + e * 0.115, 3.3, 0.5, e > 0 ? 0 : PI); for (let i = 0; i < 7; i++) V.orb(G, i % 3 ? 0xbff4f2 : 0xffc4da, px - 1.2 + i * 0.4, 5.9 + ((i * 3) % 4) * 0.24, pz, 0.12 + (i % 3) * 0.07, 0, 0, 8); b.block(px - 0.7, px + 0.7, pz - 0.1, pz + 0.1, 0, 6); V.boards(b.group, SH, B, "carwash-signs"); }
    yield;
    // ---- what moves: the brushes; what flies: foam and water
    const RIG = [], spin = function (x, y, z, len, rad, c, flat) { const n = phone() ? 10 : 16, g0 = []; for (let i = 0; i < n; i++) { const a = i * 2 * PI / n; g0.push([Math.cos(a) * rad * 0.55, 0, Math.sin(a) * rad * 0.55, rad * 0.95, len, 0.05, i % 2 ? c : F2(c), -a]); } g0.push({ geo: new THREE.CylinderGeometry(0.07, 0.07, len + 0.4, 8), color: STEEL, x: 0, y: 0, z: 0 }); const m = V.boxes(null, g0, { name: "wash-brush", shadow: false }); m.userData.mover = true; const p = new THREE.Group(); p.userData.mover = true; p.position.set(x, y, z); if (flat) p.rotation.z = PI / 2; p.add(m); b.group.add(p); RIG.push(m); };
    for (const z of [3.9, 0.6]) for (const e of [-1, 1]) spin(TX + e * (TW - 0.62), 1.6, z, 2.3, 0.46, z > 2 ? PINK : TEAL); spin(TX, 2.42, 2.3, 3.4, 0.4, 0x3a6a9a, true); box(TX, 2.42, 2.3, 4.5, 0.08, 0.08, STEEL);
    const N = phone() ? 40 : 90, drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 5, 4), mat({ color: 0xffffff, transparent: true, opacity: 0.8 }), N); drops.userData.mover = true; drops.frustumCulled = false; drops.visible = false; drops.castShadow = false; b.group.add(drops);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3b30 })); lamp.userData.mover = true; lamp.position.set(TX + TW + 0.1, 2.72, Z0 + 0.12); b.group.add(lamp); box(TX + TW + 0.1, 2.72, Z0 + 0.03, 0.4, 0.4, 0.1, INK);
    V.boxes(b.group, L, { name: "carwash" }); V.boxes(b.group, G, { glow: true, name: "carwash-lit" }); panes(b, Gl, clear(), "carwash-glass");
    const at = function (x, y, z, s, rr) { return { x: r.x + x, y: y, z: r.z + z, s: s, gy: 0.09, r: rr }; }; V.lamps(env.root, [at(TX, 3.3, 6, 1.2, 5), at(TX, 3.3, 0, 1.2, 5), at(-0.8, 2.8, 4.6, 1.0, 4), at(-1.4, 2.9, Z0 + 1.0, 1.0, 4), at(-3.3, 2.5, -1, 0.9, 4)]);
    const q = record(env, r, D, b, [X0 + 1.4, dz, 1, 0], [-0.3, 7.65, PI], 5); WASH = { x: r.x, z: r.z, rig: RIG, drops: drops, lamp: lamp, car: null, paid: false, spin: 0, clean: false, wait: 0, lot: q.lot }; return q;
  }
  const F2 = function (c) { return c === PINK ? 0xf2a0bd : c === TEAL ? 0x7fd0cc : 0x7fa6c9; };
  const M4 = new THREE.Matrix4();
  function carOf() { const P = CBZ.player; return P && P.driving && P._vehicle && P._vehicle.pos ? P._vehicle : null; }
  if (CBZ.onUpdate) CBZ.onUpdate(46.4, function (dt) {
    const W = WASH; if (!W || !CBZ.game || CBZ.game.mode !== "city") return;
    const c = carOf(), lx = c ? c.pos.x - W.x : 99, lz = c ? c.pos.z - W.z : 99, inx = Math.abs(lx - TX) < TW, inside = inx && lz < Z0 + 0.4 && lz > Z1 - 1.5;
    if (inside && W.car !== c && lz > Z0 - 3) {                  // the nose is in: the fare, or a red light
      W.car = c; W.clean = false; W.paid = !!(CBZ.city && CBZ.city.spend && CBZ.city.spend(FARE)); if (W.paid) { if (CBZ.sfx) CBZ.sfx("coin"); } else if (CBZ.city && CBZ.city.note) CBZ.city.note("The wash is $" + FARE + ".", 1.6);
      W.lamp.material.color.setHex(W.paid ? 0x35e07a : 0xff3b30);
    } else if (!inside && W.car) { W.car = null; W.paid = false; W.lamp.material.color.setHex(0xff3b30); W.drops.visible = false; }
    const run = !!(W.car && W.paid); W.spin += ((run ? 1 : 0) - W.spin) * min(1, dt * 1.6); if (W.spin < 0.01) return;
    for (let i = 0; i < W.rig.length; i++) W.rig[i].rotation.y += dt * 7 * W.spin * (i % 2 ? -1 : 1);
    if (!run) return;
    const foam = lz > 2.6, wet = lz > -1.7, t = performance.now() / 1000; W.drops.visible = wet;
    if (wet) { const n = W.drops.count, zA = foam ? 6.6 : lz > 0 ? 1.2 : -1.1; for (let i = 0; i < n; i++) { const u = (t * (foam ? 0.6 : 1.3) + i * 0.618) % 1, a = ((i * 0.381) % 1) * 2 - 1, side = i % 3, x = side === 0 ? TX + a * 1.7 : TX + (side === 1 ? -1 : 1) * (TW - 0.25 - u * 1.2), y = side === 0 ? 2.85 - u * u * 1.6 : 0.6 + ((i * 0.27) % 1) * 2 - u * u * 0.5, s = foam ? 0.05 + (i % 4) * 0.02 : 0.018 + (i % 3) * 0.008; M4.makeScale(s, foam ? s : s * 2.6, s); M4.setPosition(x, max(0.12, y), zA + Math.sin(i * 2.4) * 0.35); W.drops.setMatrixAt(i, M4); } W.drops.instanceMatrix.needsUpdate = true; W.drops.material.opacity = foam ? 0.85 : 0.5; }
    if ((W.wait -= dt) <= 0) { W.wait = wet ? 0.7 : 0.9; if (CBZ.sfx) CBZ.sfx(wet ? "water" : "steam"); }
    if (!W.clean && lz < 0) { W.clean = true; const n = CBZ.goreWashCar ? CBZ.goreWashCar(W.car) : 0; if (CBZ.city && CBZ.city.note) CBZ.city.note(n ? "The blood is off it." : "Clean.", 1.6); }
  });
  V.add("carwash", {
    name: "Bubble Lane Car Wash", sign: PINK, w: 14, d: 23, storeys: 1, color: WHITE, keeper: "Attendant", retail: true, wear: TEAL,
    hours: [7, 22], till: 190, trade: { cat: "service", cls: "flow" }, stock: ["Water", "Soda", "Energy Drink", "Chips"],
    icon: { c: "#e2568a", r: 42, n: "Car wash", g: function (g) { g.beginPath(); g.moveTo(-8.4, 6); g.lineTo(-8.4, 1.6); g.lineTo(-5.4, 0.6); g.lineTo(-3.4, -2.8); g.lineTo(3.4, -2.8); g.lineTo(5.6, 0.6); g.lineTo(8.4, 1.6); g.lineTo(8.4, 6); g.closePath(); g.fill(); for (const x of [-5, 0, 5]) { g.beginPath(); g.arc(x, -6.4 - (x ? 0 : 1.2), 1.3, 0, 7); g.fill(); } } },
    raise: wash,
    ask: function (v, lot, add) { add("wash", "Wash $" + FARE, function (vv) { V.say(vv, "Drive in off South Street. The light goes green, you go through."); }); },
  });

  /* ==========================================================================
     THE PALM HOUSE. Its own frame: the long axis is z, the door on +x
     (Quay Road). HW half the hall's width, HL half its length.
     ========================================================================== */
  const HW = 5.6, HL = 13.2, EAVE = 3.0, RISE = 3.6, DR = 4.4, DRUM = 7.5;
  let GLASS = null, LEAF = null, glowAt = 0;
  function palmSheet() { return V.sheet("palmhouse", 512, 192, function (c) { c.fillStyle = "#21402f"; c.fillRect(0, 0, 512, 90); V.words(c, "THE PALM HOUSE", 12, 6, 488, 78, "#f0e6c6", "Georgia, serif"); c.fillStyle = "#f0ead8"; c.fillRect(0, 96, 250, 94); V.words(c, "Cut flowers $14", 10, 102, 230, 40, "#7a2f4a", "Georgia, serif"); V.words(c, "Open to all, 8 to 8", 10, 144, 230, 36, "#33463a", "Georgia, serif", { weight: "normal" }); const N = ["Kentia palm", "Bird of paradise", "Tree fern"]; for (let i = 0; i < 3; i++) { c.fillStyle = "#1c2a22"; c.fillRect(256, 96 + i * 32, 250, 30); V.words(c, N[i], 262, 98 + i * 32, 238, 26, "#f0ead8", "Georgia, serif", { weight: "italic" }); } }); }
  function* palms(env, r, D) {
    const b = ground(env, r, D, "palmhouse"), L = [], G = [], box = function (x, y, z, w, h, d, c, lit) { (lit ? G : L).push([x, y, z, w, h, d, c]); }, ph = phone(), SH = palmSheet(), B = [], bar = function (a, c, w) { V.limb(L, IRON, a, w || 0.045, c, w || 0.045, 4); };
    const arc = function (i, n, R, ry, y0) { const t = PI * i / n; return [Math.cos(t) * R, y0 + Math.sin(t) * ry]; }, SEG = ph ? 8 : 10, NB = 14, bay = 2 * HL / NB;
    // ---- the ground it stands on: a stone plinth, gravel in, a walk of flags, brick curb walls, a coping
    box(0, 0.07, 0, 2 * HW + 1.4, 0.14, 2 * HL + 1.4, STONE); b.deck(-HW - 0.7, HW + 0.7, -HL - 0.7, HL + 0.7, 0.14); const pave = 0xd9d0ba; box(0, 0.145, 0, 2.0, 0.03, 2 * HL - 0.6, pave); box(HW / 2 + 1.2, 0.145, 0, HW - 0.8, 0.03, 2.4, pave); L.push({ geo: new THREE.CylinderGeometry(3.7, 3.7, 0.03, 28), color: pave, x: 0, y: 0.147, z: 0 });
    const curb = function (x0, x1, z0, z1) { box((x0 + x1) / 2, 0.52, (z0 + z1) / 2, x1 - x0, 0.78, z1 - z0, BRICK); box((x0 + x1) / 2, 0.94, (z0 + z1) / 2, x1 - x0 + 0.12, 0.08, z1 - z0 + 0.12, STONE); b.block(x0, x1, z0, z1, 0, EAVE); };
    const c = 0.15; curb(-HW - c, -HW + c, -HL, HL); curb(HW - c, HW + c, -HL, -1.5); curb(HW - c, HW + c, 1.5, HL); curb(-HW, HW, -HL - c, -HL + c); curb(-HW, HW, HL - c, HL + c);
    // ---- the hall: iron ribs in hoops, purlins along them, glass between; at the crossing they run up to the dome's drum
    const inner = function (x) { return Math.sqrt(max(0, DR * DR - x * x)); }, vaultY = function (x) { return EAVE + RISE * Math.sqrt(max(0, 1 - x * x / HW / HW)); };
    const hoop = function (z, t0, t1, n) { let p = null; for (let k = 0; k <= n; k++) { const t = t0 + (t1 - t0) * k / n, q = [Math.cos(t) * HW, EAVE + Math.sin(t) * RISE, z]; if (p) bar(p, q, 0.055); p = q; } };
    for (let i = 0; i <= NB; i++) {
      const z = -HL + i * bay; for (const e of [-1, 1]) if (e < 0 || Math.abs(z) > 1.6) bar([e * HW, 0.95, z], [e * HW, EAVE, z], 0.06);
      if (Math.abs(z) >= DR) hoop(z, 0, PI, SEG); else { const t = Math.acos(inner(z) / HW); hoop(z, 0, t, 3); hoop(z, PI, PI - t, 3); }
    }
    for (const e of [-1, 1]) hoop(e * DR, 0, PI, SEG);
    for (let k = 0; k <= SEG; k++) { const q = arc(k, SEG, HW, RISE, EAVE), mid = k > 0 && k < SEG; for (const e of [-1, 1]) bar([q[0], q[1], e * inner(q[0])], [q[0], q[1], e * HL], mid ? 0.03 : 0.07); }
    bar([-HW, 1.95, -HL], [-HW, 1.95, HL], 0.025); for (const e of [-1, 1]) bar([HW, 1.95, e * 1.5], [HW, 1.95, e * HL], 0.025);
    const pos = [], nor = [], quad = function (a, q, c2, d, n) { for (const v of [a, q, c2, a, c2, d]) { pos.push(v[0], v[1], v[2]); nor.push(n[0], n[1], n[2]); } };
    for (let k = 0; k < SEG; k++) { const p = arc(k, SEG, HW, RISE, EAVE), q = arc(k + 1, SEG, HW, RISE, EAVE), t = PI * (k + 0.5) / SEG, n = [Math.cos(t), Math.sin(t), 0]; for (const e of [-1, 1]) quad([p[0], p[1], e * DR], [q[0], q[1], e * DR], [q[0], q[1], e * HL], [p[0], p[1], e * HL], n); }
    { // (the glass over the crossing runs a hand inside the drum's sixteen-sided foot)
      const R = DR * 0.97, e0 = Math.acos(R / HW), inR = function (x) { return Math.sqrt(max(0, R * R - x * x)); }, ts = [e0, PI - e0]; for (let k = 0; k <= 32; k++) ts.push(PI * k / 32); ts.sort(function (p, q) { return p - q; });
      for (let k = 0; k + 1 < ts.length; k++) { const x0 = Math.cos(ts[k]) * HW, x1 = Math.cos(ts[k + 1]) * HW, y0 = vaultY(x0), y1 = vaultY(x1), t = (ts[k] + ts[k + 1]) / 2; for (const e of [-1, 1]) quad([x0, y0, e * inR(x0)], [x1, y1, e * inR(x1)], [x1, y1, e * DR], [x0, y0, e * DR], [Math.cos(t), Math.sin(t), 0]); }
    }
    for (const e of [-1, 1]) for (const s of e > 0 ? [[-HL, -1.5], [1.5, HL]] : [[-HL, HL]]) quad([e * HW, 0.98, s[0]], [e * HW, 0.98, s[1]], [e * HW, EAVE, s[1]], [e * HW, EAVE, s[0]], [e, 0, 0]);
    // the ends: a fan of bars over a transom
    for (const e of [-1, 1]) { const z = e * HL; for (let i = -4; i <= 4; i++) { const x = i * HW / 5; bar([x, 0.95, z], [x, EAVE + RISE * Math.sqrt(max(0, 1 - x * x / HW / HW)), z], 0.035); } bar([-HW, EAVE, z], [HW, EAVE, z], 0.06); bar([-HW, 1.95, z], [HW, 1.95, z], 0.025); quad([-HW, 0.98, z], [HW, 0.98, z], [HW, EAVE, z], [-HW, EAVE, z], [0, 0, e]); for (let k = 0; k < SEG; k++) { const p = arc(k, SEG, HW, RISE, EAVE), q = arc(k + 1, SEG, HW, RISE, EAVE); quad([p[0], EAVE, z], [p[0], p[1], z], [q[0], q[1], z], [q[0], EAVE, z], [0, 0, e]); } }
    yield;
    // ---- the crossing: an octagon of posts, a drum, the dome, its lantern and finial
    const O = 16, rim = function (i, R, y) { const t = (i + 0.5) * 2 * PI / O; return [Math.cos(t) * R, y, Math.sin(t) * R]; }, dome = [[DR, DRUM], [DR * 0.96, DRUM + 1.1], [DR * 0.84, DRUM + 2.1], [DR * 0.64, DRUM + 2.95], [DR * 0.38, DRUM + 3.5], [0.62, DRUM + 3.72]];
    for (let i = 0; i < O; i++) { const l0 = vaultY(rim(i, DR, 0)[0]), l1 = vaultY(rim(i + 1, DR, 0)[0]); bar(rim(i, DR, l0), rim(i, DR, DRUM), 0.06); bar(rim(i, DR, l0), rim(i + 1, DR, l1), 0.09); bar(rim(i, DR, DRUM), rim(i + 1, DR, DRUM), 0.1); { const t = (i + 1) * 2 * PI / O, n = [Math.cos(t), 0, Math.sin(t)]; quad(rim(i, DR, l0), rim(i + 1, DR, l1), rim(i + 1, DR, DRUM), rim(i, DR, DRUM), n); for (let k = 0; k + 1 < dome.length; k++) { bar(rim(i, dome[k][0], dome[k][1]), rim(i, dome[k + 1][0], dome[k + 1][1]), 0.045); bar(rim(i, dome[k + 1][0], dome[k + 1][1]), rim(i + 1, dome[k + 1][0], dome[k + 1][1]), 0.028); quad(rim(i, dome[k][0], dome[k][1]), rim(i + 1, dome[k][0], dome[k][1]), rim(i + 1, dome[k + 1][0], dome[k + 1][1]), rim(i, dome[k + 1][0], dome[k + 1][1]), [n[0] * 0.7, 0.7, n[2] * 0.7]); } } }
    for (let i = 0; i < 8; i++) { const t = i * PI / 4 + PI / 8, x = Math.cos(t) * (DR - 0.1), z = Math.sin(t) * (DR - 0.1); V.limb(L, IRON, [x, 0.16, z], 0.09, [x, vaultY(x), z], 0.07, 8); L.push({ geo: new THREE.CylinderGeometry(0.16, 0.2, 0.3, 8), color: IRON, x: x, y: 0.3, z: z }); b.block(x - 0.1, x + 0.1, z - 0.1, z + 0.1, 0, 4); }
    { const top = DRUM + 3.72; L.push({ geo: new THREE.CylinderGeometry(0.62, 0.68, 0.14, 12), color: IRON, x: 0, y: top, z: 0 }); for (let i = 0; i < 8; i++) { const t = i * PI / 4; bar([Math.cos(t) * 0.52, top, Math.sin(t) * 0.52], [Math.cos(t) * 0.52, top + 0.9, Math.sin(t) * 0.52], 0.035); } L.push({ geo: new THREE.CylinderGeometry(0.1, 0.74, 0.62, 12), color: 0x7f9a8c, x: 0, y: top + 1.2, z: 0 }); V.limb(L, 0xc9a24a, [0, top + 1.4, 0], 0.05, [0, top + 2.5, 0], 0.012, 6); V.orb(L, 0xc9a24a, 0, top + 1.72, 0, 0.13, 0, 0, 8); }
    // ---- the porch on the road: a gabled bay with double doors, the name over it, urns
    { const x = HW, w = 1.5, px = HW + 1.7; for (const e of [-1, 1]) { box(x + 0.85, 0.52, e * w, 1.7, 0.78, 0.24, BRICK); box(x + 0.85, 0.94, e * w, 1.74, 0.08, 0.34, STONE); b.block(x, px, e * w - 0.12, e * w + 0.12, 0, EAVE); for (const q of [x + 0.05, px - 0.05]) box(q, 1.95, e * w, 0.1, 2.1, 0.12, IRON); quad([x, 0.98, e * w], [px, 0.98, e * w], [px, EAVE, e * w], [x, EAVE, e * w], [0, 0, e]); box(x + 0.85, EAVE + 0.02, e * w, 1.8, 0.1, 0.12, IRON); quad([x - 0.4, EAVE, e * w], [px, EAVE, e * w], [px, EAVE + 1.1, 0], [x - 0.4, EAVE + 1.1, 0], [0, 0.8, e * 0.6]); for (const q of [x + 0.05, px]) bar([q, EAVE, e * w], [q, EAVE + 1.1, 0], 0.05); box(px, 1.95, e * (w - 0.36), 0.12, 2.1, 0.08, IRON); quad([px, 0.98, e * (w - 0.36)], [px, 0.98, e * w], [px, 2.6, e * w], [px, 2.6, e * (w - 0.36)], [1, 0, 0]); box(px, 0.55, e * (w - 0.18), 0.14, 0.84, 0.36, IRON); b.block(px - 0.08, px + 0.08, e > 0 ? w - 0.36 : -w, e > 0 ? w : -w + 0.36, 0, EAVE);
        L.push({ geo: new THREE.CylinderGeometry(0.36, 0.2, 0.5, 12), color: STONE, x: px + 0.35, y: 0.75, z: e * 2.0 }); L.push({ geo: new THREE.CylinderGeometry(0.24, 0.3, 0.36, 12), color: STONE, x: px + 0.35, y: 0.32, z: e * 2.0 }); V.orb(L, 0x4a7a3f, px + 0.35, 1.2, e * 2.0, 0.38, 0.34, 0.38, 8); }
      bar([px, EAVE + 1.1, 0], [x - 0.4, EAVE + 1.1, 0], 0.05); box(px, 2.72, 0, 0.14, 0.24, 2 * w, IRON); box(px + 0.04, EAVE + 0.02, 0, 0.12, 0.46, 2 * w + 0.2, 0x21402f); box(x + 0.9, 0.13, 0, 2.0, 0.06, 2.6, pave); if (SH) B.push({ px: [0, 0, 512, 90], x: px + 0.11, y: EAVE + 0.02, z: 0, w: 2.4, h: 0.42, yaw: PI / 2 }); quad([px, EAVE + 0.2, -w], [px, EAVE + 0.2, w], [px, EAVE + 1.1, 0], [px, EAVE + 1.1, 0], [1, 0, 0]);
      if (CBZ.cityMakeDoor) CBZ.cityMakeDoor(b.group, r.x, r.z, { x: px, z: 0, nx: -1, nz: 0 }, 2 * (w - 0.38), { glazed: true, double: true, y0: 0.18, y1: 2.6 }); b.deck(x, px + 0.8, -2.3, 2.3, 0.16); }
    { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); if (!GLASS) GLASS = mat({ color: 0xc4dcd6, emissive: 0x000000, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }); const m = new THREE.Mesh(g, GLASS); m.name = "palmhouse-glass"; m.renderOrder = 3; m.userData.mover = true; b.group.add(m); }
    yield;
    // ---- what grows: beds with stone edges, palms, bananas, ferns, flowers; a pool with lilies round the tall palm
    const S = (function () { let q = 7; return function () { q = (q * 1103515245 + 12345) & 0x7fffffff; return q / 0x7fffffff; }; })(), fp = new CBZ.Row(Float32Array), fn = new CBZ.Row(Float32Array), fc = new CBZ.Row(Float32Array), C3 = new THREE.Color();
    const blade = function (x, y, z, yaw, len, up, droop, wid, col, seg) { C3.setHex(CBZ.cityGradeHex ? CBZ.cityGradeHex(col) : col); const cx = Math.cos(yaw), cz = Math.sin(yaw), n = seg || 4, P = []; for (let i = 0; i <= n; i++) { const u = i / n, l = u * len, yy = y + up * u - droop * u * u, w = wid * Math.sin(PI * min(0.97, 0.12 + u * 0.86)); P.push([x + cx * l - cz * w, yy - w * 0.35, z + cz * l + cx * w], [x + cx * l, yy, z + cz * l], [x + cx * l + cz * w, yy - w * 0.35, z + cz * l - cx * w]); } for (let i = 0; i < n; i++) for (const s of [0, 1]) { const a = P[i * 3 + s], q = P[i * 3 + s + 1], c2 = P[i * 3 + s + 4], d = P[i * 3 + s + 3], sh = 0.72 + 0.28 * (i / n) + s * 0.08; for (const v of [a, q, c2, a, c2, d]) { fp.push(v[0], v[1], v[2]); fn.push(0, 1, 0); fc.push(C3.r * sh, C3.g * sh, C3.b * sh); } } };
    // one leaf of a plant, lit from above: a triangle or two in the foliage mesh
    const leaf = function (a, q, c2, col, sh) { C3.setHex(CBZ.cityGradeHex ? CBZ.cityGradeHex(col) : col); for (const v of [a, q, c2]) { fp.push(v[0], v[1], v[2]); fn.push(0, 1, 0); fc.push(C3.r * sh, C3.g * sh, C3.b * sh); } };
    /* A FEATHERED FROND: a rib that arches out and hangs, and along it n pairs of thin leaflets, longest at a third,
       each turned forward and falling to its tip. up lifts it, droop brings the end down. */
    const frond = function (x, y, z, yaw, len, up, droop, col, n, lf) {
      const cx = Math.cos(yaw), cz = Math.sin(yaw), at = function (u) { return [x + cx * u * len, y + up * u - droop * u * u, z + cz * u * len]; }, N = 5, w = 0.014 * lf / 0.4;
      for (let i = 0; i < N; i++) { const a = at(i / N), q = at((i + 1) / N), g = w * (1 - i / N * 0.8), g1 = w * (1 - (i + 1) / N * 0.8); leaf([a[0] - cz * g, a[1], a[2] + cx * g], [a[0] + cz * g, a[1], a[2] - cx * g], [q[0], q[1], q[2]], 0x8a9a4c, 0.95); leaf([q[0] - cz * g1, q[1], q[2] + cx * g1], [q[0] + cz * g1, q[1], q[2] - cx * g1], [a[0], a[1], a[2]], 0x8a9a4c, 0.95); }
      for (let i = 0; i < n; i++) {
        const u = 0.1 + 0.9 * (i + 0.5) / n, o = at(u), sl = (up - 2 * droop * u) / len, l = lf * Math.pow(Math.sin(PI * min(0.96, 0.2 + u * 0.74)), 0.7) * (0.92 + S() * 0.16), hw = l * 0.055 + 0.006;
        for (const e of [-1, 1]) {
          const dx = cx * 0.55 - e * cz * 0.83, dz = cz * 0.55 + e * cx * 0.83, dy = sl * 0.5 - 0.12, sh = 0.7 + 0.3 * u + (e > 0 ? 0.08 : 0), m = [o[0] + dx * l * 0.45, o[1] + dy * l * 0.45 + l * 0.05, o[2] + dz * l * 0.45], t = [o[0] + dx * l, o[1] + dy * l - l * 0.28, o[2] + dz * l], a = [m[0] + cx * hw, m[1] + sl * hw, m[2] + cz * hw], q = [m[0] - cx * hw, m[1] - sl * hw, m[2] - cz * hw];
          if (n > 9 && !ph) { leaf(o, a, q, col, sh); leaf(a, t, q, col, sh * 0.93); } else leaf([o[0] + cx * hw, o[1], o[2] + cz * hw], t, [o[0] - cx * hw, o[1], o[2] - cz * hw], col, sh);
        }
      }
    };
    const palm = function (x, z, h, k, y0) {
      const lean = (S() - 0.5) * 0.5, tx = x + lean, tz = z + (S() - 0.5) * 0.4, y = y0 || 0.5, mid = [(x + tx) / 2 + lean * 0.2, y + h * 0.5, (z + tz) / 2]; V.limb(L, 0x7a6248, [x, y, z], 0.17, mid, 0.13, 8); V.limb(L, 0x85694c, mid, 0.13, [tx, y + h, tz], 0.1, 8);
      for (let i = 1; i < h * 4; i++) { const u = i / (h * 4), v = u < 0.5 ? u * 2 : u * 2 - 1, a = u < 0.5 ? [x, y, z] : mid, q = u < 0.5 ? mid : [tx, y + h, tz], R = 0.176 - u * 0.07; L.push({ geo: new THREE.CylinderGeometry(R + 0.012, R - 0.004, 0.05, 8, 1, true), color: 0x5e4a34, x: a[0] + (q[0] - a[0]) * v, y: a[1] + (q[1] - a[1]) * v, z: a[2] + (q[2] - a[2]) * v }); }
      V.limb(L, 0x6f8a45, [tx, y + h - 0.05, tz], 0.1, [tx, y + h + 0.35, tz], 0.06, 7);
      const n = ph ? 10 : 16, big = min(1.25, 0.7 + h * 0.12); for (let i = 0; i < n; i++) { const u = i / (n - 1); frond(tx, y + h + 0.22 - u * 0.12, tz, i * 2.4 + k, (1.35 + S() * 0.35) * big * (0.75 + 0.4 * Math.sin(PI * u)), (1.5 - u * 1.25) * big, (0.95 + u * 0.75) * big, [0x4a7a34, 0x5a8a3c, 0x3f6e33][i % 3], ph ? 8 : 15, 0.52 * big); }
    };
    const fern = function (x, z, y, s) { const n = ph ? 6 : 9; for (let i = 0; i < n; i++) frond(x, y, z, i * 2.4 + S(), s * (0.6 + S() * 0.3), s * (0.75 - i * 0.05), s * 0.85, i % 2 ? 0x5a8f3f : 0x47803a, ph ? 5 : 9, s * 0.2); };
    // broad leaves on their stalks, each with its pale rib
    const banana = function (x, z, h) { V.limb(L, 0x7f8f4a, [x, 0.5, z], 0.12, [x, 0.5 + h, z], 0.08, 7); for (let i = 0; i < 8; i++) { const yaw = i * 2.4 + S(), len = 1.3 + S() * 0.5, up = 1.45 - i * 0.12, dr = 1.35, y = 0.5 + h - i * 0.05; blade(x, y, z, yaw, len, up, dr, 0.27, i % 2 ? 0x6a9f44 : 0x5a9038, 6); const c = Math.cos(yaw), q = Math.sin(yaw), P = function (u, g) { return [x + c * len * u - q * g, y + up * u - dr * u * u + 0.012, z + q * len * u + c * g]; }; for (let j = 0; j < 4; j++) { leaf(P(j / 4, 0.016), P(j / 4, -0.016), P((j + 1) / 4, 0), 0xb8c878, 1); leaf(P((j + 1) / 4, 0.012), P((j + 1) / 4, -0.012), P(j / 4, 0), 0xb8c878, 1); } } };
    /* A FLOWER on its stalk with a leaf: `kind` 0 a daisy, 1 a lily of six long petals curling back, 2 a full double head. */
    const flower = function (x, y, z, h, R, col, kind) {
      const ta = S() * 6.28, tl = 0.25 + S() * 0.35, hx = x + Math.cos(ta) * h * 0.25, hy = y + h, hz = z + Math.sin(ta) * h * 0.25, ux = Math.cos(ta) * tl, uz = Math.sin(ta) * tl;
      leaf([x - 0.008, y, z], [x + 0.008, y, z], [hx, hy, hz], 0x4a7a3f, 0.9); leaf([x, y, z - 0.008], [x, y, z + 0.008], [hx, hy, hz], 0x4a7a3f, 0.8); for (const e of [0, 2.6]) { const c = Math.cos(ta + e), q = Math.sin(ta + e); leaf([x - q * 0.02, y + h * 0.25, z + c * 0.02], [x + q * 0.02, y + h * 0.2, z - c * 0.02], [x + c * h * 0.42, y + h * 0.5, z + q * h * 0.42], 0x5a8f3f, 0.9); }
      for (let ring = 0; ring < (kind === 2 ? 2 : 1); ring++) { const n = kind === 1 ? 6 : 7, rr = R * (ring ? 0.6 : 1); for (let i = 0; i < n; i++) { const t = (i + ring * 0.5) / n * 2 * PI, c = Math.cos(t), q = Math.sin(t), hh = function (f, o) { const X = c * f - q * o, Z = q * f + c * o; return [hx + X, hy + (kind === 1 ? f * 0.9 - f * f / rr * 0.9 : f * (ring ? 0.7 : 0.18)) - X * ux - Z * uz + ring * 0.006, hz + Z]; }, m = rr * 0.6, w = rr * (kind === 1 ? 0.2 : 0.42), sh = 0.86 + (i % 3) * 0.07; leaf(hh(0, 0), hh(m, w), hh(m, -w), col, sh * 0.85); leaf(hh(m, w), hh(rr, 0), hh(m, -w), col, sh); } }
      V.orb(L, kind === 1 ? 0xe8b53a : kind === 2 ? col : 0xe2a62c, hx, hy + R * 0.1, hz, R * 0.2, R * 0.13, 0, 5);
    };
    const blooms = function (x, z, c2, n) { const kind = (n + Math.round(x * 3 + z)) % 3; for (let i = 0; i < n; i++) { const a = S() * 6.28, q = 0.08 + S() * 0.36; flower(x + Math.cos(a) * q, 0.5, z + Math.sin(a) * q, 0.2 + S() * 0.22, 0.075 + S() * 0.03, c2, Math.abs(kind)); } };
    const bed = function (x0, x1, z0, z1) { box((x0 + x1) / 2, 0.3, (z0 + z1) / 2, x1 - x0, 0.34, z1 - z0, 0x4a382a); for (const q of [[x0, (z0 + z1) / 2, 0.14, z1 - z0], [x1, (z0 + z1) / 2, 0.14, z1 - z0]]) box(q[0], 0.33, q[1], q[2], 0.4, q[3] + 0.14, STONE); for (const z of [z0, z1]) box((x0 + x1) / 2, 0.33, z, x1 - x0, 0.4, 0.14, STONE); b.block(x0, x1, z0, z1, 0, 0.56); b.deck(x0, x1, z0, z1, 0.5); };
    const COL = [0xd94a5a, 0xf2c03a, 0xe88ab0, 0xf4f0e6, 0xb05ac0]; let k = 0; for (const e of [-1, 1]) for (const s of [-1, 1]) for (const q of [[4.6, 8.0], [8.8, 12.4]]) { const z0 = min(s * q[0], s * q[1]), z1 = max(s * q[0], s * q[1]), x0 = e > 0 ? 1.7 : -4.7, x1 = e > 0 ? 4.7 : -1.7, xc = e * 3.3, zc = (z0 + z1) / 2; bed(x0, x1, z0, z1); if (k % 2) banana(xc + e * 0.5, zc + 0.6, 1.5 + S() * 0.6); else palm(xc + e * 0.5, zc, 2.3 + S() * 0.8, k); if (k % 3 === 0) palm(xc - 0.2, z0 + 0.7, 1.5, k + 2); for (let i = 0; i < 6; i++) fern(x0 + 0.4 + ((i * 0.618 + 0.55) % 1) * (x1 - x0 - 0.8), z0 + 0.4 + (i + 0.5) / 6 * (z1 - z0 - 0.8), 0.5, 0.8 + S() * 0.5); for (let i = 0; i < (ph ? 5 : 11); i++) { const X = x0 + 0.4 + ((i * 0.618 + 0.2) % 1) * (x1 - x0 - 0.8), Z = z0 + 0.4 + (i + 0.5) / (ph ? 5 : 11) * (z1 - z0 - 0.8), g = 0.28 + S() * 0.2; for (let h = 0; h < 7; h++) blade(X, 0.5, Z, h * 0.9 + S() * 0.4, g, g * 0.9, g * 1.1, g * 0.24, [0x5f8f52, 0x86a86a, 0x4a7a4a][i % 3], 2); }
      for (let i = 0; i < 3; i++) blooms(e > 0 ? x0 + 0.45 : x1 - 0.45, z0 + 0.6 + i * (z1 - z0 - 1.2) / 2, COL[(k + i) % 5], ph ? 5 : 9); if (SH && k % 3 === 0) { B.push({ px: [256, 96 + (k % 3) * 32, 250, 30], x: e * 1.6, y: 0.72, z: zc, w: 0.5, h: 0.12, yaw: -e * PI / 2 }); box(e * 1.612, 0.72, zc, 0.012, 0.16, 0.54, 0x1c2a22); } k++; }
    { const water = new THREE.CylinderGeometry(1.95, 1.95, 0.04, 28); L.push({ geo: new THREE.CylinderGeometry(2.1, 2.15, 0.5, 28, 1, true), color: STONE, x: 0, y: 0.38, z: 0 }); L.push({ geo: new THREE.TorusGeometry(2.05, 0.12, 6, 32).rotateX(PI / 2), color: 0xddd3bd, x: 0, y: 0.62, z: 0 }); L.push({ geo: water, color: 0x2f5a5c, x: 0, y: 0.5, z: 0 }); L.push({ geo: new THREE.CylinderGeometry(0.62, 0.72, 0.7, 14), color: STONE, x: 0, y: 0.55, z: 0 }); palm(0, 0, 3.9, 1, 0.9); fern(0.2, 0.1, 0.9, 0.9); for (let i = 0; i < 11; i++) { const t = i * 2.4, q = 1.05 + (i % 3) * 0.3; L.push({ geo: new THREE.CylinderGeometry(0.15 + (i % 3) * 0.05, 0.16, 0.012, 9), color: i % 2 ? 0x4f8a45 : 0x5f9a4c, x: Math.cos(t) * q, y: 0.53, z: Math.sin(t) * q }); if (i % 4 === 1) V.orb(L, 0xf2a8c4, Math.cos(t) * q, 0.58, Math.sin(t) * q, 0.07, 0.05, 0, 6); } b.block(-1.55, 1.55, -1.55, 1.55, 0, 0.7); }
    // climbers on the ribs, benches along the walk, the gardener's table with his buckets of flowers
    for (const z of [-HL + 2 * bay, -HL + 4 * bay, HL - 2 * bay, HL - 4 * bay]) for (const e of [-1, 1]) {
      // a vine wound up the rib, a leaf at every turn of it
      let p = null; const X = e * (HW - 0.06); for (let i = 0; i <= 16; i++) { const t = i * 1.25, q = [X - e * (0.05 + 0.05 * Math.cos(t)), 0.98 + i * 0.13, z + Math.sin(t) * 0.075]; if (p) V.limb(L, 0x5a6a34, p, 0.011, q, 0.011, 4); p = q;
        for (let h = 0; h < (ph ? 1 : 2); h++) { const a = (e > 0 ? PI : 0) + (S() - 0.5) * 2.6, c = Math.cos(a), d = Math.sin(a), R = 0.1 + S() * 0.06, o = [q[0] + c * 0.03, q[1] + S() * 0.05, q[2] + d * 0.03], lf = function (f, g, y) { return [o[0] + c * f - d * g, o[1] + y, o[2] + d * f + c * g]; }, col = (i + h) % 3 ? 0x4f8a3f : 0x6fa04a; leaf(lf(0, 0, 0), lf(R * 0.4, R * 0.5, 0.01), lf(R, 0, -R * 0.7), col, 0.95); leaf(lf(0, 0, 0), lf(R, 0, -R * 0.7), lf(R * 0.4, -R * 0.5, 0.01), col, 0.8); } }
    }
    for (const q of [[-4.75, -1.2, PI / 2], [-4.75, 1.2, PI / 2], [0, -HL + 0.65, 0], [0, HL - 0.65, PI]]) { const cs = Math.cos(q[2]), sn = Math.sin(q[2]), pt = function (a, f) { return [q[0] + a * cs + f * sn, q[1] - a * sn + f * cs]; }, W = 1.5, hz = Math.abs(cs) > 0.5; for (let i = 0; i < 4; i++) { const p = pt(0, -0.16 + i * 0.12); box(p[0], 0.58, p[1], hz ? W : 0.09, 0.035, hz ? 0.09 : W, 0x7a5a3a); } for (let i = 0; i < 3; i++) { const p = pt(0, -0.27); box(p[0], 0.74 + i * 0.14, p[1], hz ? W : 0.03, 0.09, hz ? 0.03 : W, 0x7a5a3a); } for (const a of [-0.62, 0.62]) { const p = pt(a, 0), p2 = pt(a, -0.27); box(p[0], 0.36, p[1], hz ? 0.06 : 0.46, 0.42, hz ? 0.46 : 0.06, INK); box(p2[0], 0.84, p2[1], 0.05, 0.6, 0.05, INK); } if (CBZ.propRegisterSeat) for (const a of [-0.36, 0.36]) { const p = pt(a, 0.02); CBZ.propRegisterSeat(r.x + p[0], 0.14, r.z + p[1], q[2], "bench", null, { cushion: 0.46, floorBelow: 0 }); } const p0 = pt(-W / 2, -0.3), p1 = pt(W / 2, 0.25); b.block(min(p0[0], p1[0]), max(p0[0], p1[0]), min(p0[1], p1[1]), max(p0[1], p1[1]), 0, 0.62); }
    { const x = 4.3, z = 2.5; box(x - 0.5, 0.92, z, 1.5, 0.06, 0.7, 0x8a6a44); for (const e of [-0.65, 0.65]) for (const f of [-0.28, 0.28]) box(x - 0.5 + e, 0.52, z + f, 0.07, 0.76, 0.07, 0x6a4c30); b.block(x - 1.25, x + 0.25, z - 0.35, z + 0.35, 0, 0.95); for (let i = 0; i < 4; i++) { const bx = x - 1.05 + i * 0.36; L.push({ geo: new THREE.CylinderGeometry(0.13, 0.1, 0.26, 10), color: STEEL, x: bx, y: 1.08, z: z - 0.05 }); for (let j = 0; j < 7; j++) { const t = j * 0.9, q = 0.1; flower(bx + Math.cos(t) * q * 0.7, 1.16, z - 0.05 + Math.sin(t) * q * 0.7, 0.28 + (j % 3) * 0.04, 0.055, COL[i], i % 3); } } if (CBZ.cityRegisterPoint) CBZ.cityRegisterPoint(r.x + x + 0.1, 0.98, r.z + z, 0, 1, { width: 0.3, height: 0.1, depth: 0.26 }); box(x + 0.1, 1.0, z, 0.3, 0.1, 0.26, 0x2f4a3a); if (SH) B.push({ px: [0, 96, 250, 94], x: x - 0.5, y: 0.7, z: z - 0.36, w: 0.8, h: 0.3, yaw: PI }); box(x - 0.5, 0.7, z - 0.345, 0.84, 0.34, 0.02, 0xf0ead8); L.push({ geo: new THREE.CylinderGeometry(0.16, 0.2, 0.3, 12), color: 0x5f8a7a, x: x + 0.5, y: 0.3, z: z - 0.2 }); V.limb(L, 0x5f8a7a, [x + 0.6, 0.3, z - 0.2], 0.03, [x + 0.9, 0.5, z - 0.2], 0.02, 6); }
    // globes on the posts for the night
    for (let i = 0; i < 8; i++) { const t = i * PI / 4 + PI / 8, x = Math.cos(t) * (DR - 0.1), z = Math.sin(t) * (DR - 0.1); V.orb(G, 0xffe9bc, x - Math.cos(t) * 0.26, 2.7, z - Math.sin(t) * 0.26, 0.13, 0, 0, 8); bar([x, 2.7, z], [x - Math.cos(t) * 0.2, 2.7, z - Math.sin(t) * 0.2], 0.02); } for (const i of [1, 3, NB - 3, NB - 1]) for (const e of [-1, 1]) { const z = -HL + i * bay, x = e * (HW - 0.1); bar([x, 2.55, z], [x - e * 0.32, 2.62, z], 0.018); bar([x, 2.35, z], [x - e * 0.3, 2.6, z], 0.012); V.orb(G, 0xffe9bc, x - e * 0.34, 2.76, z, 0.14, 0, 0, 8); }
    { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(fp.all(), 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(fn.all(), 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(fc.all(), 3)); for (const r of [fp, fn, fc]) r.over(); if (!LEAF) LEAF = mat({ vertexColors: true, side: THREE.DoubleSide }); const m = new THREE.Mesh(g, LEAF); m.name = "palmhouse-leaves"; m.castShadow = false; m.receiveShadow = false; b.group.add(m); }
    V.boxes(b.group, L, { name: "palmhouse" }); V.boxes(b.group, G, { glow: true, name: "palmhouse-lit" }); if (SH) V.boards(b.group, SH, B, "palmhouse-signs");
    const at = function (x, y, z, s, rr) { return { x: r.x + x, y: y, z: r.z + z, s: s, gy: 0.16, r: rr }; }; V.lamps(env.root, [at(0, 4.2, -9, 1.6, 6), at(0, 4.2, 9, 1.6, 6), at(0, 3, 0, 1.8, 6), at(HW + 2, 2.6, 0, 1.0, 4)]);
    return record(env, r, D, b, [HW + 0.2, 0, -1, 0], [3.8, 3.2, PI], DRUM + 5);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(99.66, function (dt) { if (!GLASS || (glowAt -= dt) > 0) return; glowAt = 0.6; const n = min(1, CBZ.lightsOnAmount ? CBZ.lightsOnAmount() : CBZ.nightAmount || 0); GLASS.emissive.setRGB(0.42 * n, 0.33 * n, 0.17 * n); GLASS.opacity = 0.2 + 0.1 * n; if (LEAF) LEAF.emissive.setRGB(0.07 * n, 0.08 * n, 0.03 * n); });
  V.add("palmhouse", {
    name: "The Palm House", sign: 0x2f6b48, w: 16, d: 28, storeys: 1, color: IRON, keeper: "Gardener", civic: true, wear: 0x3f5a3a,
    hours: [8, 20], till: 60, trade: { cat: "goods", cls: "retail" }, stock: ["Flowers"],
    icon: { c: "#4a9a62", r: 58, n: "Palm House", g: function (g) { g.fillRect(-0.9, -1, 1.8, 9); for (const a of [-2.7, -2.1, -1.57, -1.0, -0.4]) { g.beginPath(); g.ellipse(Math.cos(a) * 4, -2 + Math.sin(a) * 3.4, 4.4, 1.4, a, 0, 7); g.fill(); } } },
    raise: palms,
  });
})();
