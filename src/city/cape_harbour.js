/* ============================================================
   city/cape_harbour.js — CAPE HARBOR HAS A HARBOUR.

   WHAT WAS WRONG. Cape Harbor is the world plan's "port town down the gulf's
   west shore". Its main street has a Port Authority, Harbor Customs, a
   chandlery and a sailors' tavern, and nothing in town ever touched the
   water: the avenue at the head of Main Street ran east for 700 m and stopped
   in the grass a hundred metres short of the sea.

   WHAT THIS IS. The avenue carries on, as Harbour Street, to the Old Quay:
     - 230 m of quay on the coast's own line, dredged to its face, the road
       coming down on to it between two transit sheds (one brick and shut with
       its loading doors, one open: cargo under a roof one walks into);
     - two level-luffing portal cranes on rails along its edge. One is
       working: down into the ship's hold, up with a sling of sacks, round,
       down on the quay, and back empty. The other stands with its jib up;
     - a tramp steamer alongside, 108 m of her, not another container ship:
       three islands, four hatches, two masts with their derricks, two hatches
       off;
     - dockers, 5 in the morning till 7 at night (a work anchor of kind
       "dock", city/aigoals.js "docker");
     - a board at the head of Main Street that says where the harbour is.

   Everything along the shore is laid out in the coast's own frame, as in
   city/lowport_harbour.js and from the same kit (CBZ.harbourKit): u along the
   shore, v out to sea, the origin where the avenue's line meets the face.
   The coast is read off the plan (worldPlan.landAt), the avenue off the road
   records, never typed. Landmass order 45.6: after the metro ring (43) whose
   avenue it continues, before the continent (97), which gives way to it.
   Standing pieces are one mesh a colour; the ship and each crane's upper half
   one vertex-coloured mesh each. What moves is one crane, only while somebody
   is near enough to see it.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.addLandmass) return;

  const WATER = -0.48, D = 46, RAIL = [-3, -13.5], PORTAL = 11.5;
  function lin(hex) {
    const f = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
  }
  // (cmat takes a hex as it is, linear: the colour one means, for that)
  function flat(hex) { const c = lin(hex); return (Math.round(c[0] * 255) << 16) | (Math.round(c[1] * 255) << 8) | Math.round(c[2] * 255); }
  const S = { brick: flat(0x8a5140), brickDk: flat(0x6f4034), slate: flat(0x59636b), green: flat(0x2f5d50), greenDk: flat(0x22443b), iron: flat(0x3b4045), cream: flat(0xd9d0b8), door: flat(0x355a6e),
    timber: flat(0x8b6b46), sack: flat(0xc4ad84), drum: flat(0x9c3f2c), drumB: flat(0x2f5f86), rail: flat(0x4a4744), lamp: flat(0xf4ead0), glass: flat(0x2a3b46) };

  // a square bar from a to b in a Mesher (city/railstock.js), t thick
  function strut(M, a, b, t, col) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let px = dz, py = 0, pz = -dx; const pl = Math.hypot(px, pz); if (pl < 0.05) { px = 1; pz = 0; } else { px /= pl; pz /= pl; }
    const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px, h = t / 2;
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], R = function (o) { return c.map(function (k) { return [o[0] + (px * k[0] + qx * k[1]) * h, o[1] + (py * k[0] + qy * k[1]) * h, o[2] + (pz * k[0] + qz * k[1]) * h]; }); };
    const A = R(a), B = R(b);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; M.quad(A[j], A[i], B[i], B[j], col); }
    M.face([A[0], A[1], A[2], A[3]], col); M.face([B[3], B[2], B[1], B[0]], col);
  }
  function solidMat() { const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); if (CBZ.terrainFogScale) CBZ.terrainFogScale(m, 0.25); return m; }

  /* ---- THE CRANE'S UPPER HALF: what turns on the portal. The jib points
     along +z, its foot over the ring, y 0 at the portal's top. */
  const JIB = [0, 25.5, 21.5];            // the jib's head
  function upperworks() {
    const M = new CBZ.railStock.Mesher(), G = lin(0x3f7566), GD = lin(0x2c5347), C = lin(0xd9d0b8), K = lin(0x2b2f33), W = lin(0x263742), X = lin(0x8f8b82), Y = lin(0xd2a02c);
    M.box(-2.4, 2.4, 0, 0.55, -2.4, 2.4, K); M.box(-2.0, 2.0, 0.55, 0.9, -6.2, 2.6, GD);           // the ring, the bed
    M.box(-2.2, 2.2, 0.9, 4.7, -7.0, 0.6, G, "b");                                                // the winch house and its roof
    M.box(-2.45, 2.45, 4.7, 4.9, -7.25, 0.85, GD); M.box(-1.9, 1.9, 1.0, 4.0, -8.6, -7.0, X);       // the counterweight behind it
    for (const s of [-1, 1]) for (const z of [-5.6, -3.6, -1.6]) M.box(s * 2.2 - 0.03, s * 2.2 + 0.03, 2.5, 3.7, z - 0.55, z + 0.55, W);
    M.box(-0.55, 0.55, 1.0, 3.1, -7.03, -7.0, C);
    M.box(2.3, 4.0, 1.0, 1.9, -0.2, 2.6, C); M.box(2.34, 3.96, 1.9, 3.2, -0.16, 2.56, W); M.box(2.2, 4.1, 3.2, 3.4, -0.3, 2.75, GD);      // the driver's cab, glass all round
    const apex = [0, 16.5, -2.6];
    for (const s of [-1, 1]) {
      strut(M, [s * 1.9, 4.8, 0.4], [s * 0.5, apex[1], apex[2]], 0.42, G); strut(M, [s * 1.9, 4.8, -6.4], [s * 0.5, apex[1], apex[2]], 0.34, G);
      strut(M, [s * 1.35, 9.4, -0.65], [s * 1.3, 9.4, -4.9], 0.2, G); strut(M, [s * 0.45, apex[1], apex[2]], [s * 0.34, JIB[1] + 0.6, JIB[2] - 0.2], 0.12, K);      // the luffing rope
      strut(M, [s * 0.45, apex[1] - 0.4, apex[2]], [s * 0.7, 17.4, 13.6], 0.1, K);
    }
    strut(M, [-0.9, apex[1], apex[2]], [0.9, apex[1], apex[2]], 0.5, GD);
    // the jib: four chords from a wide foot to a narrow head, laced on all four sides
    const N = 9, foot = [0, 1.6, 2.3], up = [0, 0.67, -0.74], cs = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, w = 1.35 - 0.95 * t, h = 0.5 + 0.55 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05)), y = foot[1] + (JIB[1] - foot[1]) * t, z = foot[2] + (JIB[2] - foot[2]) * t;
      cs.push([[-w, y - up[1] * h, z - up[2] * h], [w, y - up[1] * h, z - up[2] * h], [w, y + up[1] * h, z + up[2] * h], [-w, y + up[1] * h, z + up[2] * h]]);
    }
    for (let k = 0; k < 4; k++) for (let i = 0; i < N; i += 3) strut(M, cs[i][k], cs[i + 3][k], 0.2, G);
    for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; strut(M, cs[i][(i & 1) ? k : n], cs[i + 1][(i & 1) ? n : k], 0.1, G); }
    M.box(-0.6, 0.6, JIB[1] - 0.45, JIB[1] + 0.45, JIB[2] - 0.5, JIB[2] + 0.5, Y);                                              // the head's sheaves
    return M.geometry();
  }

  /* ---- THE STEAMER. z along her, +z the bow, y 0 the waterline. Three islands
     (forecastle, bridge deck and house, poop), hatches between, a mast in each
     well with derricks on it. */
  const L = 108, B = 16, DK = 4.6, KEEL = -5, HATCH = [-29.5, -15.5, 16.5, 31.5], OPEN = 2;    // (HATCH[OPEN] is the one the crane works)
  const YS = [KEEL, -2.4, -0.4, 0.7, DK, DK + 2.6];
  function half(y, z) {          // half her width, at height y and station z
    const f = Math.max(0, Math.min(1, (y - KEEL) / (DK - KEEL))), m = B / 2 - (1 - Math.min(1, f * 3.5)) * 1.3;
    if (z > 26) { const t = Math.min(1, (z - 26) / (tip(y, 1) - 26)); return Math.max(0.004, m * (1 - Math.pow(t, 2.3 - 0.75 * (1 - f)))); }
    if (z < -30) { const t = Math.min(1, (-30 - z) / (-30 - tip(y, -1))); return Math.max(0.004, m * (1 - Math.pow(t, 1.5 + 2.4 * f))); }          // (a counter stern: full and round at the deck, fine under water)
    return m;
  }
  function tip(y, s) { const f = Math.max(0, Math.min(1, (y - KEEL) / (DK - KEEL))); return s > 0 ? L / 2 - 5.5 * (1 - f) + Math.max(0, y - DK) * 0.5 : -L / 2 + 7 * Math.pow(1 - f, 1.4); }
  function ship() {
    const M = new CBZ.railStock.Mesher(), hull = lin(0x23292e), boot = lin(0x8a2a20), deck = lin(0x7d6a55), white = lin(0xe6e3d6), buff = lin(0xc99a4e), K = lin(0x1c1f22), red = lin(0xa5342a), W = lin(0x22323c), hold = lin(0x15171a), rust = lin(0x6e4632), tarp = lin(0x4c5f50), rail = lin(0xc9c7bd), wood = lin(0x9a7a50), cargo = lin(0xc2ab80);
    const st = []; for (let i = 0; i <= 14; i++) st.push([-1, i / 14]); for (const z of [-30, -10, 10, 26]) st.push([0, z]); for (let i = 1; i <= 9; i++) st.push([1, i / 9]);
    const at = function (q, y) { return q[0] < 0 ? tip(y, -1) + (-30 - tip(y, -1)) * Math.pow(q[1], 1.7) : q[0] > 0 ? 26 + (tip(y, 1) - 26) * q[1] : q[1]; };
    const high = function (q) { return q[0] < 0 ? q[1] < 0.65 : q[0] > 0 && q[1] > 0.42; };                                       // forecastle and poop stand a deck higher
    for (const s of [-1, 1]) for (let i = 0; i + 1 < st.length; i++) for (let k = 0; k + 1 < YS.length; k++) {
      if (k === YS.length - 2 && !(high(st[i]) && high(st[i + 1]))) continue;
      const p = function (q, y) { const z = at(q, y); return [s * half(Math.min(y, DK), z) * (y > DK && q[0] > 0 ? 1.03 : 1), y, z]; }, a = p(st[i], YS[k]), b = p(st[i + 1], YS[k]), c = p(st[i + 1], YS[k + 1]), d = p(st[i], YS[k + 1]);
      s > 0 ? M.quad(b, a, d, c, k < 2 ? boot : k === 2 ? K : hull) : M.quad(a, b, c, d, k < 2 ? boot : k === 2 ? K : hull);
    }
    const plate = function (z0, z1, y, col, n) { for (let i = 0; i < n; i++) { const a = z0 + (z1 - z0) * i / n, b = z0 + (z1 - z0) * (i + 1) / n, wa = half(DK, a), wb = half(DK, b); M.quad([-wa, y, a], [-wb, y, b], [wb, y, b], [wa, y, a], col); } };
    // the main deck round its hatches, the raised decks and the bulkheads under their edges
    const zF = at([1, 4 / 9], DK), zP = at([-1, 9 / 14], DK); let z = zP;
    for (const h of HATCH) { plate(z, h - 5, DK, deck, 3); for (const s of [-1, 1]) M.quad([s * 3.6, DK, h - 5], [s * 3.6, DK, h + 5], [s * half(DK, h + 5), DK, h + 5], [s * half(DK, h - 5), DK, h - 5], deck); z = h + 5; }
    plate(z, zF, DK, deck, 3); plate(zF, tip(DK, 1), DK + 2.6, deck, 9); plate(tip(DK, -1), zP, DK + 2.6, deck, 12);
    for (const q of [zF, zP]) { const w = half(DK, q); M.quad([-w, DK, q], [w, DK, q], [w, DK + 2.6, q], [-w, DK + 2.6, q], white); for (const s of [-1, 1]) M.box(s * w * 0.5 - 0.45, s * w * 0.5 + 0.45, DK + 0.15, DK + 2.05, q - 0.05, q + 0.05, wood); }
    HATCH.forEach(function (h, i) {                                                                                              // the coaming; a tarpaulin over boards, or the hold
      for (const s of [-1, 1]) { M.box(s * 3.6 - 0.1, s * 3.6 + 0.1, DK, DK + 1.1, h - 5.1, h + 5.1, rust); M.box(-3.6, 3.6, DK, DK + 1.1, h + s * 5 - 0.1, h + s * 5 + 0.1, rust); }
      if (i !== OPEN && i !== 0) { M.box(-3.7, 3.7, DK + 1.1, DK + 1.28, h - 5.2, h + 5.2, tarp, "b"); for (const o of [-3, 0, 3]) M.box(-3.75, 3.75, DK + 1.28, DK + 1.33, h + o - 0.06, h + o + 0.06, wood); return; }
      for (const s of [-1, 1]) { M.quad([s * 3.6, DK, h - 5], [s * 3.6, DK, h + 5], [s * 3.6, -3, h + 5], [s * 3.6, -3, h - 5], hold); M.quad([-3.6, DK, h + s * 5], [3.6, DK, h + s * 5], [3.6, -3, h + s * 5], [-3.6, -3, h + s * 5], hold); }
      M.quad([-3.6, -3, h - 5], [-3.6, -3, h + 5], [3.6, -3, h + 5], [3.6, -3, h - 5], hold);
      for (let k = 0; k < 10; k++) { const x = -2.7 + (k % 4) * 1.75, zz = h - 3.6 + ((k * 7) % 5) * 1.75; M.box(x - 0.75, x + 0.75, -3, -1.6 + (k % 3) * 0.8, zz - 0.75, zz + 0.75, cargo, "b"); }
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) M.box(s * 5.4 - 1.1, s * 5.4 + 1.1, DK + k * 0.13, DK + k * 0.13 + 0.1, h - 3 + k * 0.2, h + 3, wood, "b");        // its boards, stacked at the side
    });
    // the bridge amidships: three decks, the wheelhouse, wings; the funnel behind
    const H0 = -7, H1 = 8; M.box(-B / 2 + 0.1, B / 2 - 0.1, DK, DK + 2.6, H0, H1, white, "b");
    for (let i = 0; i < 2; i++) { const y = DK + 2.6 + i * 2.5, w = 6.4 - i * 0.7; M.box(-w, w, y, y + 2.5, H0 + 1 + i, H1 - 1 - i * 0.8, white, "b"); M.box(-w - 1.2, w + 1.2, y + 2.4, y + 2.55, H0 + 0.6 + i, H1 - 0.4 - i * 0.8, rail); }
    const yB = DK + 7.6; M.box(-4.2, 4.2, yB, yB + 2.7, 2.2, 6.6, white, "b"); M.box(-4.24, 4.24, yB + 1.15, yB + 2.15, 2.6, 6.64, W, "tb"); M.box(-4.7, 4.7, yB + 2.7, yB + 2.85, 1.8, 7.2, rail);
    for (const s of [-1, 1]) { M.box(Math.min(s * 4.2, s * 7.9), Math.max(s * 4.2, s * 7.9), yB, yB + 1.1, 5.6, 6.6, white); M.box(Math.min(s * 4.2, s * 7.9), Math.max(s * 4.2, s * 7.9), yB, yB + 0.12, 3.4, 6.6, rail); }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let k = 0; k < 5; k++) { const y = DK + 1.3 + i * 2.5, w = i ? 6.4 - (i - 1) * 0.7 : B / 2 - 0.1, zz = -4.2 + k * 2.3; M.box(s * w - 0.03, s * w + 0.03, y, y + 0.75, zz - 0.32, zz + 0.32, W); }
    for (let i = 1; i < 3; i++) for (let k = -2; k <= 2; k++) M.box(k * 2.1 - 0.35, k * 2.1 + 0.35, DK + 1.2 + i * 2.5, DK + 2.05 + i * 2.5, H1 - 1 - (i - 1) * 0.8 - 0.03, H1 - 1 - (i - 1) * 0.8 + 0.03, W);
    { const R = function (y, r, o) { const p = []; for (let i = 0; i <= 12; i++) { const a = i * Math.PI / 6; p.push([Math.cos(a) * r, y, -2.6 - o + Math.sin(a) * r * 1.35]); } return p; }, y0 = DK + 7.2, rings = [[y0, red], [y0 + 5.2, red], [y0 + 5.2, white], [y0 + 6.3, white], [y0 + 6.3, K], [y0 + 8, K]]; for (let i = 0; i < 6; i += 2) M.band(R(rings[i][0], 1.7, (rings[i][0] - y0) * 0.12), R(rings[i + 1][0], 1.7, (rings[i + 1][0] - y0) * 0.12), function () { return rings[i][1]; }); M.face(R(y0 + 7.7, 1.65, 0.93).slice(0, 12), K); }
    for (const s of [-1, 1]) { M.box(s * 5.3 - 0.95, s * 5.3 + 0.95, DK + 8.1, DK + 9.0, -5.6, 0.6, white); M.box(s * 5.3 - 0.8, s * 5.3 + 0.8, DK + 9.0, DK + 9.25, -5.3, 0.3, tarp); for (const q of [-4.6, -0.4]) { strut(M, [s * 4.1, DK + 7.6, q], [s * 4.3, DK + 10.4, q], 0.16, white); strut(M, [s * 4.3, DK + 10.4, q], [s * 5.4, DK + 10.6, q], 0.16, white); } }     // the boats in their davits
    for (const m of [-22.5, 24]) {                                                                                               // a mast in each well, a derrick over every hatch it serves
      strut(M, [0, DK, m], [0, DK + 17, m], 0.62, buff); strut(M, [0, DK + 17, m], [0, DK + 21, m], 0.28, buff); strut(M, [-3.6, DK + 13.5, m], [3.6, DK + 13.5, m], 0.32, buff); M.box(-1.9, 1.9, DK, DK + 2.3, m - 1.3, m + 1.3, white, "b");
      for (const s of [-1, 1]) for (const e of [-1, 1]) { const tip2 = [s * 2.3, DK + 5.2, m + e * 13]; strut(M, [s * 1.1, DK + 2.6, m + e * 0.7], tip2, 0.26, buff); strut(M, tip2, [s * 3.3, DK + 13.4, m], 0.06, K); }
      for (const s of [-1, 1]) for (const e of [-3.4, 3.4]) strut(M, [s * (B / 2 - 0.3), DK + 0.6, m + e], [0, DK + 16.6, m], 0.05, K);
    }
    // rails: the wells' bulwark, the high decks', and the anchor in its hawse
    for (const s of [-1, 1]) for (const r of [[zP, H0, DK, 1.1], [H1, zF, DK, 1.1]]) for (let i = 0; i < 5; i++) { const a = r[0] + (r[1] - r[0]) * i / 5, b = r[0] + (r[1] - r[0]) * (i + 1) / 5; M.quad([s * half(DK, a), DK, a], [s * half(DK, b), DK, b], [s * half(DK, b), DK + r[3], b], [s * half(DK, a), DK + r[3], a], hull); }
    for (const s of [-1, 1]) for (const r of [[zF, tip(DK, 1) - 1], [tip(DK, -1) + 1, zP]]) for (let i = 0; i < 6; i++) { const a = r[0] + (r[1] - r[0]) * i / 6, b = r[0] + (r[1] - r[0]) * (i + 1) / 6; for (const y of [0.55, 1.05]) strut(M, [s * half(DK, a) * 0.97, DK + 2.6 + y, a], [s * half(DK, b) * 0.97, DK + 2.6 + y, b], 0.05, rail); strut(M, [s * half(DK, a) * 0.97, DK + 2.6, a], [s * half(DK, a) * 0.97, DK + 3.7, a], 0.06, rail); }
    for (const s of [-1, 1]) { const zz = L / 2 - 8; strut(M, [s * (half(2.6, zz) + 0.12), 3.4, zz], [s * (half(1, zz) + 0.16), 1.2, zz - 0.2], 0.34, K); strut(M, [s * (half(1.2, zz + 1) + 0.12), 1.4, zz + 1], [s * (half(1.2, zz - 1.2) + 0.12), 1.4, zz - 1.2], 0.3, K); }
    strut(M, [0, DK + 2.6, L / 2 - 1.5], [0, DK + 5.4, L / 2 - 1.2], 0.09, rail); strut(M, [0, DK + 2.6, -L / 2 + 1.2], [0, DK + 5.6, -L / 2 + 0.6], 0.09, rail);
    return M.geometry();
  }

  // ---- the one that works. t: seconds of its round
  const W = { g: null, rope: null, hook: null, load: null, lamp: null, x: 0, z: 0, ship: 0, quay: 0, t: 0, deep: 0, low: 0 };
  const ROUND = 52, ease = function (p) { p = Math.max(0, Math.min(1, p)); return p * p * (3 - 2 * p); };
  // where it is at t: how far round to the quay (0 the hold, 1 the quay), how low the hook, and whether it carries
  function state(t) {
    const u = t % ROUND, s = function (a, b) { return ease((u - a) / (b - a)); };
    const turn = u < 40 ? s(18, 27) : 1 - s(42, 51), down = u < 18 ? s(0, 7) * (1 - s(10, 18)) : s(27, 33) * (1 - s(36, 42));
    return { turn: turn, down: down, full: u > 9 && u < 34.5, atShip: u < 22 || u > 46 };
  }
  if (CBZ.onUpdate) CBZ.onUpdate(48, function (dt) {
    const P = CBZ.player;
    if (!W.g || !P || !P.pos) return;
    const dx = P.pos.x - W.x, dz = P.pos.z - W.z;
    if (dx * dx + dz * dz > 420 * 420) return;
    for (let o = W.g; o !== CBZ.scene; o = o.parent) if (!o || !o.visible) return;
    W.t += dt || 0;
    const q = state(W.t), y0 = PORTAL + JIB[1] - 0.5, top = 6, bottom = q.atShip ? y0 - W.deep : y0 - W.low, len = top + (bottom - top) * q.down;
    W.g.rotation.y = W.ship + (W.quay - W.ship) * q.turn; W.g.updateMatrix();
    W.rope.scale.y = len; W.rope.position.y = JIB[1] - 0.5 - len / 2; W.rope.updateMatrix();
    W.hook.position.y = JIB[1] - 0.5 - len; W.hook.updateMatrix();
    W.load.visible = q.full;
    if (W.lamp) W.lamp.emissiveIntensity = Math.max(0, Math.min(1, CBZ.nightAmount || 0)) * 1.1;
  });

  CBZ.addLandmass(function (city) {
    W.g = null;
    const K = CBZ.harbourKit, P = CBZ.worldPlan, at0 = P && P.places && P.places.capeharbor && P.places.capeharbor.at;
    if (!city || !city.root || !K || !P || !P.landAt || !at0 || !CBZ.railStock || !CBZ.railStock.Mesher) return;
    // the avenue at the head of Main Street: the ring's one that crosses it just north of the town
    let av = null;
    for (const r of city.roads || []) {
      if (!r || r.vertical || r.elevated || r.metro !== "capeharbor-ring" || r.len < 600) continue;
      if (Math.abs(r.x - at0[0]) > r.len / 2 || r.z > at0[1] - 100 || r.z < at0[1] - 220) continue;
      if (!av || r.z > av.z) av = r;
    }
    if (!av) return;
    const RZ = av.z, X0 = av.x + av.len / 2 + 7.6;                 // the far kerb of the avenue it ends on
    const line = []; for (let z = RZ - 90; z <= RZ + 150.1; z += 10) { const p = K.shore(X0, z, 1, 0, 400); if (p) line.push(p); }
    if (line.length < 20) return;
    const face = K.shore(X0, RZ, 1, 0, 400); if (!face || face.x - X0 < 55) return;
    let tx = line[line.length - 1].x - line[0].x, tz = line[line.length - 1].z - line[0].z; { const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; }
    const nx = tz, nz = -tx, ROT = Math.atan2(-nz, nx), at = function (u, v) { return { x: face.x + tx * u + nx * v, z: face.z + tz * u + nz * v }; };
    const root = city.root, H = K.begin(root), LITE = H.lite, Y = K.QUAY_Y;
    const box = function (col, u, y, v, sv, h, su) { const p = at(u, v); H.box(col, p.x, y, p.z, sv, h, su, ROT); };
    const solid = function (u, v, sv, su, y1, y0) {
      const p = at(u, v);
      if (CBZ.orientedCollider && CBZ.colliders) { const c = CBZ.orientedCollider(p.x, p.z, sv / 2, su / 2, ROT, y0 == null ? 0 : y0, y1); CBZ.colliders.push(c); return; }
      const ex = Math.abs(nx) * sv / 2 + Math.abs(tx) * su / 2, ez = Math.abs(nz) * sv / 2 + Math.abs(tz) * su / 2; H.solid(p.x - ex, p.z - ez, p.x + ex, p.z + ez, y1, y0);
    };
    /* EVERY WORD ON ONE SHEET: the boards' and the ship's name share one
       picture and one mesh (one draw, lit by the day like the wood they are
       painted on; a label apiece was two draws each, and glowed at night). */
    const words = [], letter = function (text, x, y, z, yaw, w, h, bg) { words.push({ t: text, x: x, y: y, z: z, r: yaw, w: w, h: h, bg: bg }); };
    const board = function (text, x, y, z, fx, fz, w, h) { const r = Math.atan2(fx, fz); H.box(S.greenDk, x - Math.sin(r) * 0.05, y, z - Math.cos(r) * 0.05, w + 0.12, h + 0.1, 0.07, r); letter(text, x, y, z, r, w, h, "#22443b"); };

    // ---- the quay, and deep water to its face
    const segs = K.quay(H, line, function (p) { return { x: p.x - nx * D, z: p.z - nz * D }; }, { x: nx, z: nz }, { bollard: 14, minDepth: 8 });
    if (!segs.length) return;
    K.berth(city, segs, { x: nx, z: nz }, { name: "Cape Harbor Berth" });
    let lo = Infinity, hi = -Infinity; for (const p of line) { lo = Math.min(lo, p.x - nx * D); hi = Math.max(hi, p.x); }
    if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder({ minX: X0 - 4, maxX: hi, minZ: line[0].z - 6, maxZ: line[line.length - 1].z + nz * -D + 6, pad: 8, name: "cape harbour" });

    // ---- Harbour Street, the avenue run on to the deck
    const back = at(0, -D), bx = back.x + (tx / (tz || 1)) * (RZ - back.z) + 1.5, RW = av.w || 16;
    if (CBZ.buildHighway) CBZ.buildHighway(root, { path: [{ x: X0 - 0.4, z: RZ }, { x: bx, z: RZ }], width: RW, lanesPerDir: av.lanesPerDir || 2, median: false, laneW: av.laneW || 3.6, theme: "asphalt", registerRoads: false, owner: "capeharbour", guardrail: false });
    if (city.roads) city.roads.push({ x: (X0 + bx) / 2, z: RZ, vertical: false, len: bx - X0, district: "capeharbor", w: RW, lanesPerDir: av.lanesPerDir || 2, laneW: av.laneW || 3.6, owner: "capeharbour", name: "Harbour Street", trafficWeight: 0.2, speedLimit: 40 });
    CBZ.registerCityRegion(city, { name: "Harbour Street", subtitle: "Cape Harbor", kind: "rect", road: true, minX: X0, maxX: bx + 1, minZ: RZ - RW / 2 - 1, maxZ: RZ + RW / 2 + 1, pad: 1 });
    {   // across from the head of Main Street, for who comes up it and who comes down off the causeway; and where the avenue used to stop
      const x = at0[0] + 17, z = RZ - RW / 2 - 3.4, x2 = X0 + 6, z2 = RZ + RW / 2 + 3.4;
      for (const s of [-1, 1]) { H.box(S.iron, x + s * 1.35, 1.6, z, 0.14, 3.2, 0.14, 0); H.box(S.iron, x2, 1.6, z2 + s * 1.35, 0.14, 3.2, 0.14, 0); }
      H.solid(x - 1.5, z - 0.12, x + 1.5, z + 0.12, 3.2, 0); H.solid(x2 - 0.12, z2 - 1.5, x2 + 0.12, z2 + 1.5, 3.2, 0);
      board("HARBOUR \u2192", x, 2.8, z + 0.14, 0, 1, 3.0, 0.72); board("\u2190 HARBOUR", x, 2.8, z - 0.14, 0, -1, 3.0, 0.72); board("OLD QUAY", x2 - 0.14, 2.8, z2, -1, 0, 3.0, 0.72);
    }

    // ---- the rails, and the two portals on them
    const CR = [{ u: -12, works: true }, { u: 50 }];
    for (const v of RAIL) { box(S.rail, 22, Y + 0.04, v, 0.36, 0.1, 150); }
    for (const c of CR) {
      for (const du of [-4.6, 4.6]) for (const v of RAIL) {
        const o = (RAIL[0] + RAIL[1]) / 2, p = at(c.u + du, v), q = at(c.u + du * 0.62, o + (v - o) * 0.5);
        const g = new THREE.BoxGeometry(0.75, 0.75, Math.hypot(q.x - p.x, PORTAL - 1.6, q.z - p.z)), dir = new THREE.Vector3(q.x - p.x, PORTAL - 1.6, q.z - p.z).normalize();
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir)); g.translate((p.x + q.x) / 2, Y + 1.4 + (PORTAL - 1.6) / 2, (p.z + q.z) / 2); H.put(S.green, g);
        box(S.iron, c.u + du, Y + 0.75, v, 0.9, 1.1, 2.6); solid(c.u + du, v, 1.0, 2.7, 9);                                     // the bogie on its rail
      }
      for (const v of RAIL) box(S.green, c.u, Y + 1.75, v, 0.6, 0.6, 9.2);
      for (const du of [-1, 1]) box(S.green, c.u + du * 3.9, Y + 6.3, (RAIL[0] + RAIL[1]) / 2, 8.0, 0.45, 0.45);
      box(S.greenDk, c.u, PORTAL - 0.35, (RAIL[0] + RAIL[1]) / 2, 6.6, 0.8, 6.9);                                              // the table it turns on
      box(S.iron, c.u + 4.4, PORTAL / 2 + 0.6, (RAIL[0] + RAIL[1]) / 2 - 2.8, 0.7, PORTAL - 1, 0.1);                             // the ladder up one side
    }
    const upG = upperworks(), upM = solidMat(), arm = [];
    for (const c of CR) {
      const p = at(c.u, (RAIL[0] + RAIL[1]) / 2), g = new THREE.Group(), m = new THREE.Mesh(upG, upM);
      m.castShadow = true; m.receiveShadow = true; m.name = "cape-crane"; m.userData.moves = true; g.name = "cape-crane-top"; g.add(m); g.position.set(p.x, PORTAL + 0.05, p.z); root.add(g); arm.push({ g: g, p: p, c: c });
    }

    // ---- the ship: her open hatch under the working crane's hook
    const reach = JIB[2], cy = (RAIL[0] + RAIL[1]) / 2, vS = 2.6 + B / 2, off = vS - cy;
    let push = 0; for (const p of line) { const du = (p.x - face.x) * tx + (p.z - face.z) * tz; if (du > -45 && du < 85) push = Math.max(push, (p.x - face.x) * nx + (p.z - face.z) * nz); }      // stood off the furthest point of the face
    const uHatch = CR[0].u + Math.sqrt(Math.max(0, reach * reach - (off + push) * (off + push))), uC = uHatch + HATCH[OPEN], sp = at(uC, vS + push);
    // (bow to the north: the hatches forward of her bridge lie towards -u)
    const yaw = Math.atan2(-tx, -tz), sm = new THREE.Mesh(ship(), solidMat());
    sm.name = "cape-steamer"; sm.castShadow = sm.receiveShadow = true; sm.position.set(sp.x, WATER, sp.z); sm.rotation.y = yaw; sm.updateMatrix(); sm.matrixAutoUpdate = false; root.add(sm);
    solid(uC, vS + push, B - 0.4, L - 14, DK + 1.6, -4);
    // her name on the quarter, both sides, painted on the plate and turned with it as it runs in to the stern
    for (const e of [1, -1]) {
      const z = -L / 2 + 13, q = at(uC - z, vS + push + e * (half(3.4, z) + 0.06)), dz = half(3.4, z + 3) - half(3.4, z - 3);
      letter("MERIDIAN STAR", q.x, WATER + 3.5, q.z, Math.atan2(nx * e, nz * e) - e * Math.atan2(dz, 6), 6.4, 0.9, null);
    }
    for (const q of [[-46, -6], [44, 5], [50, 8], [-50, -9]]) {       // her lines, from the bollards
      const a = at(uC - q[0], vS + push - half(DK, q[0]) + 0.2), b = at(uC - q[0] - q[1] * 1.4, -0.9), v0 = new THREE.Vector3(a.x, WATER + DK + (Math.abs(q[0]) > 38 ? 2.7 : 0.4), a.z), v1 = new THREE.Vector3(b.x, Y + 0.6, b.z), g = new THREE.BoxGeometry(0.08, 0.08, v0.distanceTo(v1));
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), v1.clone().sub(v0).normalize())); g.translate((v0.x + v1.x) / 2, (v0.y + v1.y) / 2, (v0.z + v1.z) / 2); H.put(S.sack, g);
    }

    // the hook, its rope and its load on the working crane; both jibs set
    const toward = function (p, u, v) { const q = at(u, v); return Math.atan2(q.x - p.x, q.z - p.z); };
    for (const a of arm) {
      const rm = CBZ.cmat ? CBZ.cmat(S.iron) : new THREE.MeshLambertMaterial({ color: S.iron });
      const rope = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1, 0.09), rm), hook = new THREE.Group(), hk = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.1, 0.55), rm);
      rope.name = hook.name = "cape-crane-hook"; rope.userData.moves = hk.userData.moves = true; hook.add(hk); a.g.add(rope); a.g.add(hook); rope.position.set(0, JIB[1] - 5, JIB[2]); rope.scale.y = 9; hook.position.set(0, JIB[1] - 9.5, JIB[2]);
      if (!a.c.works) { a.g.rotation.y = toward(a.p, a.c.u + 30, cy - 6); continue; }
      const lm = new CBZ.railStock.Mesher(), sk = lin(0xc4ad84), wd = lin(0x8b6b46), kk = lin(0x2b2f33); lm.box(-1.2, 1.2, -3.0, -2.85, -1.0, 1.0, wd);
      for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) lm.box(-1.12 + j * 0.76, -0.4 + j * 0.76, -2.85 + k * 0.3, -2.58 + k * 0.3, -0.9 + (k & 1) * 0.08, 0.86 + (k & 1) * 0.04, sk);
      for (const s of [-1, 1]) for (const z of [-0.95, 0.95]) strut(lm, [s * 1.15, -2.85, z], [0, -0.5, 0], 0.05, kk);
      const load = new THREE.Mesh(lm.geometry(), upM); load.castShadow = true; load.userData.moves = true; hook.add(load);
      W.g = a.g; W.rope = rope; W.hook = hook; W.load = load; W.x = a.p.x; W.z = a.p.z; W.t = 3;
      W.ship = toward(a.p, uHatch, vS + push); W.quay = toward(a.p, a.c.u - 17, cy - 13);
      while (W.quay - W.ship > Math.PI) W.quay -= 2 * Math.PI; while (W.quay - W.ship < -Math.PI) W.quay += 2 * Math.PI;      // (round by the short way, over the quay's end)
      W.deep = WATER - 1.0 + 3.0; W.low = Y + 3.05; a.g.rotation.y = W.ship;
    }

    // ---- the brick shed, shut: piers between its doors, a loading platform, slates
    {
      const u0 = 14, u1 = 70, v0 = -41, v1 = -23, uc = (u0 + u1) / 2, vc = (v0 + v1) / 2, LU = u1 - u0, LV = v1 - v0, HT = 6.2, n = 7;
      box(S.brick, uc, Y + HT / 2, vc, LV, HT, LU); box(S.cream, uc, Y + HT + 0.12, vc, LV + 0.5, 0.24, LU + 0.5); solid(uc, vc, LV, LU, Y + 9);
      for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(LV / 2 / Math.cos(0.42) + 0.5, 0.2, LU + 0.8); g.rotateZ(-s * 0.42); g.translate(s * (LV / 4 + 0.1), Y + HT + 0.2 + Math.tan(0.42) * LV / 4, 0); g.rotateY(ROT); const p = at(uc, vc); g.translate(p.x, 0, p.z); H.put(S.slate, g); }
      for (const e of [-1, 1]) {                                                                                             // the gable ends
        const sh = new THREE.Shape(); sh.moveTo(-LV / 2, 0); sh.lineTo(LV / 2, 0); sh.lineTo(0, Math.tan(0.42) * LV / 2); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false }), ix = []; for (let i = 0; i < g.attributes.position.count; i++) ix.push(i); if (!g.index) g.setIndex(ix);
        g.translate(0, Y + HT + 0.2, e > 0 ? LU / 2 - 0.3 : -LU / 2); g.rotateY(ROT); const p = at(uc, vc); g.translate(p.x, 0, p.z); H.put(S.brick, g);
      }
      for (const s of [-1, 1]) {
        const vf = s > 0 ? v1 : v0;
        for (let i = 0; i <= n; i++) box(S.brickDk, u0 + 0.5 + i * (LU - 1) / n, Y + HT / 2, vf + s * 0.14, 0.3, HT, 1.0);
        for (let i = 0; i < n; i++) { const u = u0 + 0.5 + (i + 0.5) * (LU - 1) / n; box(S.cream, u, Y + 4.35, vf + s * 0.1, 0.3, 0.35, 4.6); box(S.door, u, Y + 2.35, vf + s * 0.06, 0.2, 3.7, 4.2); for (const o of [-1.4, 0, 1.4]) box(S.iron, u + o, Y + 2.35, vf + s * 0.18, 0.05, 3.7, 0.07); box(S.glass, u, Y + 5.3, vf + s * 0.05, 0.14, 0.9, 3.4); }
        box(S.cream, uc, Y + 0.25, vf + s * 0.9, 1.6, 0.5, LU - 2); solid(uc, vf + s * 0.9, 1.6, LU - 2, Y + 0.5);
      }
      { const p = at(u0 - 0.2, vc); board("HARBOR CUSTOMS SHED 1", p.x, Y + 5.2, p.z, -tx, -tz, 9, 1.3); const q = at(uc, v1 + 0.35); board("CAPE HARBOR", q.x, Y + HT - 0.05, q.z, nx, nz, 10, 0.9); }
    }
    // ---- the open shed: posts, a roof, and what came off the last ship under it
    {
      const u0 = -74, u1 = -36, v0 = -41, v1 = -24, uc = (u0 + u1) / 2, vc = (v0 + v1) / 2, LU = u1 - u0, LV = v1 - v0, HT = 5.6;
      for (let i = 0; i <= 5; i++) for (const v of [v0 + 0.4, v1 - 0.4]) { const u = u0 + 0.4 + i * (LU - 0.8) / 5; box(S.green, u, Y + HT / 2, v, 0.36, HT, 0.36); solid(u, v, 0.4, 0.4, Y + HT); }
      for (const v of [v0 + 0.4, v1 - 0.4]) box(S.green, uc, Y + HT, v, 0.4, 0.5, LU);
      for (let i = 0; i <= 5; i++) box(S.green, u0 + 0.4 + i * (LU - 0.8) / 5, Y + HT + 0.1, vc, LV - 0.6, 0.3, 0.24);
      for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(LV / 2 / Math.cos(0.3) + 0.8, 0.16, LU + 1.6); g.rotateZ(-s * 0.3); g.translate(s * (LV / 4 + 0.2), Y + HT + 0.35 + Math.tan(0.3) * LV / 4, 0); g.rotateY(ROT); const p = at(uc, vc); g.translate(p.x, 0, p.z); H.put(S.slate, g); }
      box(S.brick, uc, Y + 1.3, v0 + 0.3, 0.3, 2.6, LU - 1); solid(uc, v0 + 0.3, 0.4, LU - 1, Y + 2.6);
      { const p = at(u1 + 0.1, vc); board("SHED 2", p.x, Y + HT + 0.65, p.z, tx, tz, 4.4, 1.0); }
      const pile = function (u, v, k) {
        if (k === 0) { for (let i = 0; i < 3; i++) for (let j = 0; j < (LITE ? 2 : 4); j++) box(S.timber, u, Y + 0.25 + i * 0.42, v - 0.9 + j * (LITE ? 1.2 : 0.6), LITE ? 1.1 : 0.5, 0.34, 5.2); solid(u, v, 2.6, 5.2, Y + 1.5); }
        else if (k === 1) { for (let i = 0; i < (LITE ? 4 : 10); i++) box(i % 3 ? S.drum : S.drumB, u - 1.6 + (i % 5) * 0.8, Y + 0.48 + (i > 7 ? 0.92 : 0), v - 0.4 + (i > 4 && i < 8 ? 0.8 : 0), 0.62, 0.9, 0.62); solid(u, v, 1.8, 4.2, Y + 1.4); }
        else { box(S.timber, u, Y + 0.08, v, 2.2, 0.16, 2.6); for (let i = 0; i < 4; i++) box(S.sack, u + (i & 1) * 0.1, Y + 0.32 + i * 0.32, v + (i & 1) * 0.06, 2.0 - i * 0.12, 0.29, 2.4 - i * 0.12); solid(u, v, 2.2, 2.6, Y + 1.5); }
      };
      for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) if ((i * 5 + j * 3) % 7 !== 4) pile(u0 + 4 + i * 6, v0 + 4.5 + j * 6.5, (i + j * 2) % 3);
      pile(CR[0].u - 24, cy - 13, 2); pile(CR[0].u - 27.5, cy - 12.6, 2); pile(20, -18, 0); pile(27, -17.6, 0); pile(60, -18, 1); pile(-60, -16, 1);
    }
    // ---- the lamps along the back of the crane lane, and what lights at dusk
    {
      const lm = new THREE.MeshLambertMaterial({ color: S.lamp, emissive: 0xffd79a, emissiveIntensity: 0 }), gs = []; W.lamp = lm;
      for (const u of [-66, -30, 8, 40, 76, 108]) { box(S.iron, u, Y + 4.5, -19.4, 0.22, 9, 0.22); box(S.iron, u, Y + 8.9, -18.2, 2.6, 0.14, 0.14); solid(u, -19.4, 0.3, 0.3, Y + 9); const p = at(u, -17.1), g = new THREE.BoxGeometry(0.7, 0.16, 0.36); g.rotateY(ROT); g.translate(p.x, Y + 8.76, p.z); gs.push(g); }
      const BGU = THREE.BufferGeometryUtils, mg = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries), one = mg ? mg(gs) : null;
      for (const g of one ? [one] : gs) { const m = new THREE.Mesh(g, lm); m.name = "cape-quay-lamps"; m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m); }
    }
    H.flush("cape-harbour");
    {
      const W0 = 512, RH = W0 / words.length | 0, pos = [], uv = [], nor = [], ix = [];
      const px = words.map(function (q) { const k = Math.min(RH - 4, (W0 - 4) * q.h / q.w); return [k * q.w / q.h, k]; });
      const paint = function (c) {
        c.clearRect(0, 0, W0, W0); c.textAlign = "center"; c.textBaseline = "middle";
        words.forEach(function (q, i) {
          const w = px[i][0], h = px[i][1], y = i * RH + 2;
          if (q.bg) { c.fillStyle = q.bg; c.fillRect(0, y - 2, w + 4, h + 4); }
          let fs = Math.round(h * 0.72); c.font = "bold " + fs + "px Georgia, serif"; const tw = c.measureText(q.t).width || 1; if (tw > w * 0.92) c.font = "bold " + Math.floor(fs * w * 0.92 / tw) + "px Georgia, serif";
          c.fillStyle = "#f0ecdc"; c.fillText(q.t, 2 + w / 2, y + h * 0.53);
        });
      };
      words.forEach(function (q, i) {
        const c = Math.cos(q.r), n = Math.sin(q.r), o = pos.length / 3, u1 = (px[i][0] + 2) / W0, v0 = 1 - (i * RH + 2 + px[i][1]) / W0, v1 = 1 - (i * RH + 2) / W0;
        for (const k of [[-1, -1, 2 / W0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, 2 / W0, v1]]) { pos.push(q.x + c * k[0] * q.w / 2, q.y + k[1] * q.h / 2, q.z - n * k[0] * q.w / 2); nor.push(n, 0, c); uv.push(k[2], k[3]); }
        ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
      });
      let t = null; if (CBZ.lazyCanvasTexture) t = CBZ.lazyCanvasTexture(W0, W0, paint, { name: "cape-harbour-words" }); else { const cv = document.createElement("canvas"); cv.width = cv.height = W0; paint(cv.getContext("2d")); t = new THREE.CanvasTexture(cv); }
      t.anisotropy = 4;
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
      m.name = "cape-harbour-words"; m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m);
    }

    // ---- the ground behind the wall held as land, from 14 m in (see city/lowport_harbour.js), and who works on it
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, sx = (b.z - a.z) / l, sz = -(b.x - a.x) / l, px = (a.x + b.x) / 2, pz = (a.z + b.z) / 2;
      CBZ.registerCityRegion(city, { name: "Old Quay", subtitle: "Cape Harbor", kind: "circle", biome: "capeharbor", cx: px - sx * 34, cz: pz - sz * 34, r: 12, pad: 0 });
    }
    if (CBZ.registerWorkAnchor) {
      const o = at(-20, -21), sheds = at(-40, -32);
      CBZ.registerWorkAnchor({ biome: "capeharbor", kind: "dock", role: "docker", hires: true, x: o.x, z: o.z, cap: 6, home: { x: sheds.x, z: sheds.z }, spots: [at(-34, cy - 10), at(-46, -30), at(4, -19), at(-58, -20), at(34, -19), at(-28, -20)] });
    }
    { const e = at(46, -20.5), q = at(-4, 1); (CBZ.harbourViews = CBZ.harbourViews || {}).capeharbor = [e.x, Y + 2.0, e.z, q.x, 12, q.z]; }      // (seen best from here: tools/towns-page.js)
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    CBZ._capeHarbour = { quay: segs.length, street: [X0, bx, RZ], ship: [sp.x, sp.z, yaw], crane: [W.x, W.z] };
  }, 45.6);

  CBZ.capeHarbour = { upperworks: upperworks, ship: ship, state: state };        // (for whoever wants one of them alone)
})();
