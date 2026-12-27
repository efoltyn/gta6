/* ============================================================
   city/gang_kit.js: WHAT STANDS IN A GANG'S HOUSE, on city/office_kit.js's shelf: B.kit(name, x, y, z, yaw, o).
   The floor is y 0. A table is worked from +z.

     thing        one finished object out of the city's own: o.prop (world/propkit.js) or o.kind (city/itemassets.js), o.o its options
     foldseat     a steel folding chair
     counttable   1.8 x 0.9: the counting machine, straps of notes, scales, ledger, pistol. o.out: the money is gone
     sealtable    1.5 x 0.7: a vacuum sealer and what it has sealed
     bagtable     1.5 x 0.7: a tray of powder, an opened kilo, scales, bags filled and empty
     gunbench     1.5 x 0.7: a rifle on a mat, magazines, rods, oil, rounds
     cookbench    2.4 x 0.8: gas ring, hot plate, a still, glass, solvent, scales; its gas bottle past -x, pails behind
     wireshelf    0.98 x 0.36 x 1.8, o.load: jugs product cash ammo tools count boxes; o.v 0 to 2
     trapcounter  o.len x o.deep, 1.1 high: the dealer's side of a hatch. Its -x bay is open to the floor (a shop's safe is built into it)
     palletload   a 1.2 x 1.0 pallet and what is stacked on it, o.load: tvs bales sacks boxes; o.v 0 to 1
     gasbottles   o.n cylinders chained to the wall behind (-z)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.officeKit) return;
  const O = CBZ.officeKit, PI = Math.PI, HP = PI / 2, few = function () { return !!CBZ.isMobileDevice; }, lamp = function (hex) { return CBZ.screens ? CBZ.screens.lamp(hex) : hex; };
  const ST = 0xb9bfc4, SD = 0x868d93, DK = 0x17191c, CARD = 0xb08a5a, HDPE = 0xeceee8, POWDER = 0xf6f5f0;
  function kitOf(key, make, solids) { return function (box, x, y, z, fx, fz, o) { o = o || {}; return !!O.stand(box, typeof key === "function" ? key(o) : key, function (k) { make(k, o); }, x, y, z, Math.atan2(fx, fz), typeof solids === "function" ? solids(o) : solids); }; }
  // the dice of a table: the same ones every time
  const dice = function (s) { return function (i) { const q = Math.sin(i * 127.1 + s * 311.7 + 4.3) * 43758.5453; return q - Math.floor(q); }; };

  // ---- PARTS ------------------------------------------------------------------
  // a whole model out of another file laid into a kit, its foot at y
  function item(k, kind, o, x, y, z, ry, rx, rz) {
    let g = null; try { g = CBZ.itemAsset && CBZ.itemAsset(o && o.name || "", null, Object.assign({ kind: kind }, o)); } catch (e) { g = null; }
    if (g) k.absorb(g, x, y, z, rx || 0, ry || 0, rz || 0); return !!g;
  }
  function gun(k, id, x, y, z, ry) {
    const seat = CBZ.storeFixtureKit.seat; let g = null; try { g = CBZ.buildActorWeapon && CBZ.buildActorWeapon(id); } catch (e) { g = null; } if (!g || !seat) return;
    g.rotation.set(0, 0, 0); g.position.set(0, 0, 0); g.scale.setScalar((CBZ.weaponWorldScale && CBZ.weaponWorldScale(g.userData.weaponId || id)) || 0.95);
    k.absorb(seat(g, function (t, m) { m.rotation.set(0, 0, HP); }, "min"), x, y, z, 0, ry || 0, 0);
  }
  // a folding table, its top at 0.744: a moulded top on a steel edge, two bent legs that fold up under it, their stays
  function trestle(k, L, W, top) {
    const m = few(), S = 0x565c63, q = m ? 6 : 8; k.pill(0, 0.728, 0, L, W, 0.032, top, "gloss", -HP, m ? 2 : 4, 0.03, 0, 0, m ? 0 : 0.006); k.pill(0, 0.705, 0, L - 0.05, W - 0.05, 0.022, S, "gloss", -HP, 2, 0.02);
    for (const e of [-1, 1]) { const u = e * (L / 2 - 0.2), w = W / 2 - 0.07; k.tube([[u, 0.7, -w], [u, 0.05, -w], [u, 0.014, -w + 0.04], [u, 0.014, w - 0.04], [u, 0.05, w], [u, 0.7, w]], 0.0135, S, "gloss", m ? 14 : 30, q); k.cyl(u, 0.36, 0, 0.01, 0.01, W - 0.14, S, "gloss", HP, 0, 0, q); k.tube([[u, 0.4, 0], [u - e * 0.3, 0.7, 0]], 0.009, S, "gloss", 2, 6); }
    return 0.744;
  }
  // seven-segment figures, `h` tall, in the plane of a display leant back by `rx`: read from +z
  const SEG = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg", " ": "" };
  function figures(k, s, x, y, z, h, rx, hex) {
    const w = h * 0.5, t = h * 0.13, step = w * 1.45, c = Math.cos(rx), d = Math.sin(rx), n = s.replace(/\./g, "").length; let u = x - (n - 1) * step / 2;
    const put = function (a, b, sw, sh) { k.box(a, y + b * c, z + b * d, sw, sh, 0.001, lamp(hex), "glow", rx); };
    for (const ch of s) {
      if (ch === ".") { put(u - step * 0.52, -h / 2, t, t); continue; }
      for (const g of SEG[ch] || "") put(u + (g === "b" || g === "c" ? w / 2 : g === "e" || g === "f" ? -w / 2 : 0), g === "a" ? h / 2 : g === "d" ? -h / 2 : g === "g" ? 0 : g === "b" || g === "f" ? h / 4 : -h / 4, "adg".indexOf(g) >= 0 ? w - t : t, "adg".indexOf(g) >= 0 ? t : h / 2 - t);
      u += step;
    }
  }
  // bench scales, 0.2 square: a steel pan on a black foot, the reading and the keys on the slope before it. (0, 0) its middle
  function scales(k, x, y, z, read) {
    const e = few() ? 0 : 0.004; k.pill(x, y + 0.014, z - 0.02, 0.21, 0.2, 0.024, DK, "gloss", -HP, 3, 0.018, 0, 0, e); k.prof([[z + 0.07, y + 0.002], [z + 0.125, y + 0.002], [z + 0.125, y + 0.008], [z + 0.07, y + 0.03]], x - 0.1, x + 0.1, 0x24272b, "gloss", e / 2);
    k.cyl(x, y + 0.03, z - 0.025, 0.03, 0.03, 0.01, 0x2f3338, "gloss", 0, 0, 0, 12); k.pill(x, y + 0.038, z - 0.025, 0.175, 0.165, 0.007, ST, "metal", -HP, 4, 0.016, 0, 0, e / 2);
    const rx = -HP + 0.38, s = Math.sin(0.38), c = Math.cos(0.38); k.box(x - 0.022, y + 0.0205, z + 0.0985, 0.098, 0.034, 0.002, 0x0c1a12, "gloss", rx); if (!few()) figures(k, read || "28.00", x - 0.022, y + 0.0216, z + 0.099, 0.019, rx, 0x66f0a0); else k.box(x - 0.022, y + 0.022, z + 0.099, 0.06, 0.012, 0.001, lamp(0x66f0a0), "glow", rx);
    for (let i = 0; i < 2; i++) k.box(x + 0.05 + i * 0.026, y + 0.0205, z + 0.0985, 0.018, 0.014, 0.004, i ? 0xb83a30 : 0x9aa0a6, "gloss", rx); return [s, c];
  }
  // straps of a hundred notes: nx by nz columns, n high, long side along z
  function cash(k, x, y, z, nx, nz, n, ry, loose) {
    const c = Math.cos(ry || 0), s = Math.sin(ry || 0);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = (i - (nx - 1) / 2) * 0.069, b = (j - (nz - 1) / 2) * 0.159; item(k, "cashstack", { n: Math.max(1, n - ((i * 3 + j * 5) % 4 === 3 ? 1 : 0)), loose: loose }, x + a * c + b * s, y, z - a * s + b * c, (ry || 0) + ((i + j) % 2 ? 0.015 : -0.01)); }
  }
  // a heap that was poured: low, uneven, its edge run out thin
  function heap(k, x, y, z, r, h, hex, seed) {
    const n = few() ? 9 : 18, R = dice(seed || 1), P = [], I = []; P.push(0, h, 0); [0.25, 0.5, 0.76, 1].forEach(function (t, a) { for (let j = 0; j < n; j++) { const q = j / n * PI * 2, f = 1 + 0.16 * Math.sin(q * 2 + (seed || 0)) + 0.1 * (R(j + a * 31) - 0.5); P.push(Math.cos(q) * r * t * f, Math.max(0, h * Math.pow(1 - t, 0.8) * (0.86 + 0.28 * R(j * 3 + a))), Math.sin(q) * r * t * f); } });
    for (let j = 0; j < n; j++) { const b = (j + 1) % n; I.push(0, 1 + b, 1 + j); for (let a = 0; a < 3; a++) { const p = 1 + a * n; I.push(p + j, p + b, p + n + j, p + b, p + n + b, p + n + j); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); k.push(g, hex, "solid", x, y, z);
  }
  // a gallon jug of blow-moulded plastic: shouldered, a grip let through its corner, a printed band, a screw cap
  function jug(k, x, y, z, ry, col, cap, band) {
    const c = Math.cos(ry || 0), s = Math.sin(ry || 0), at = function (a, b) { return [x + a * c + b * s, z - a * s + b * c]; }, m = few(), e = m ? 0 : 0.008, sg = m ? 8 : 16;
    k.pill(x, y + 0.095, z, 0.15, 0.115, 0.19, col, "gloss", -HP, m ? 2 : 4, 0.026, 0, ry || 0, e); { const g = new THREE.CylinderGeometry(0.026, 0.083, 0.062, 4, 1); g.rotateY(PI / 4); g.scale(1.15, 1, 0.86); g.rotateY(ry || 0); k.push(g, col, "gloss", x, y + 0.218, z); }
    k.cyl(x, y + 0.252, z, 0.021, 0.023, 0.02, col, "gloss", 0, 0, 0, sg); k.cyl(x, y + 0.27, z, 0.026, 0.026, 0.024, cap, "gloss", 0, 0, 0, sg);
    const h = [[0.026, 0.243], [0.066, 0.24], [0.078, 0.21], [0.074, 0.165]].map(function (p) { const q = at(p[0], 0); return [q[0], y + p[1], q[1]]; }); k.tube(h, 0.0095, col, "gloss", m ? 6 : 12, m ? 5 : 7);
    for (const f of [-1, 1]) { const p = at(-0.004, f * 0.0581); k.box(p[0], y + 0.1, p[1], 0.112, 0.095, 0.0012, band, "solid", 0, ry || 0); const q = at(-0.004, f * 0.0588); k.box(q[0], y + 0.118, q[1], 0.09, 0.022, 0.0012, 0xf4f3ee, "solid", 0, ry || 0); k.box(q[0], y + 0.078, q[1], 0.07, 0.006, 0.0012, 0xf4f3ee, "solid", 0, ry || 0); }
  }
  // a rectangular solvent tin: seamed edges, a printed face, a spout
  function tin(k, x, y, z, ry, w, h, d, col, band) {
    k.pill(x, y + h / 2, z, w, d, h, col, "gloss", -HP, 2, 0.012, 0, ry || 0); for (const u of [0.004, h - 0.004]) k.pill(x, y + u, z, w + 0.006, d + 0.006, 0.008, ST, "metal", -HP, 2, 0.013, 0, ry || 0);
    k.pill(x, y + h * 0.52, z, w + 0.0014, d + 0.0014, h * 0.42, band, "solid", -HP, 2, 0.0125, 0, ry || 0); const c = Math.cos(ry || 0), s = Math.sin(ry || 0); k.cyl(x + w * 0.28 * c, y + h + 0.012, z - w * 0.28 * s, 0.014, 0.014, 0.026, DK, "gloss", 0, 0, 0, 10); k.tube([[x - w * 0.3 * c, y + h, z + w * 0.3 * s], [x - w * 0.24 * c, y + h + 0.026, z + w * 0.24 * s], [x + w * 0.02 * c, y + h + 0.026, z - w * 0.02 * s], [x + w * 0.08 * c, y + h, z - w * 0.08 * s]], 0.0035, ST, "metal", 8, 5);
  }
  // a five-gallon pail with its bail let down; lid: shut
  function pail(k, x, y, z, col, lid, ry) {
    const sg = few() ? 10 : 20; k.lathe(x, y, z, [[0, 0.004], [0.128, 0.004], [0.13, 0], [0.146, 0.315], [0.158, 0.318], [0.158, 0.33], [0.147, 0.332], [0.147, 0.362], [0.153, 0.365], [0.153, 0.372], [0.143, 0.37]].concat(lid ? [] : [[0.128, 0.02], [0, 0.02]]), col, "gloss", sg);
    if (lid) k.lathe(x, y, z, [[0.16, 0.352], [0.161, 0.38], [0.15, 0.384], [0.144, 0.374], [0, 0.374]], 0xe9eae6, "gloss", sg); else k.cyl(x, y + 0.2, z, 0.137, 0.137, 0.002, 0xa9a48e, "gloss", 0, 0, 0, sg);
    const a = ry || 0, P = []; for (let i = 0; i <= 8; i++) { const t = i / 8 * PI, u = Math.cos(t) * 0.158, w = Math.sin(t) * 0.158; P.push([x + u * Math.cos(a) + w * Math.sin(a), y + 0.322 - Math.sin(t) * 0.07, z - u * Math.sin(a) + w * Math.cos(a)]); } k.tube(P, 0.0028, ST, "metal", few() ? 10 : 22, 5);
  }
  // a corrugated carton, taped shut
  function carton(k, x, y, z, w, h, d, ry, tone) {
    const c = Math.cos(ry || 0), s = Math.sin(ry || 0); k.box(x, y + h / 2, z, w, h, d, tone || CARD, "solid", 0, ry || 0); k.box(x, y + h + 0.0006, z, w + 0.001, 0.0012, 0.05, 0xd9bd8a, "gloss", 0, ry || 0);
    for (const e of [-1, 1]) k.box(x + e * (w / 2 + 0.0006) * c, y + h - 0.04, z - e * (w / 2 + 0.0006) * s, 0.0012, 0.08, 0.05, 0xd9bd8a, "gloss", 0, ry || 0); k.box(x + (d / 2 + 0.0008) * s + w * 0.2 * c, y + h * 0.5, z + (d / 2 + 0.0008) * c - w * 0.2 * s, w * 0.3, h * 0.3, 0.0016, 0xf0eee6, "solid", 0, ry || 0); k.box(x + (d / 2 + 0.0006) * s, y + h - 0.0006, z + (d / 2 + 0.0006) * c, w, 0.0012, 0.0012, 0x7d5f39, "solid", 0, ry || 0);
  }
  // laboratory glass: an outline turned, what is in it standing inside to `fill`
  function glass(k, x, y, z, pts, liquid, hex) { const sg = few() ? 8 : 16; k.lathe(x, y, z, pts, 0xdcebe8, "glass", sg); if (liquid) k.lathe(x, y, z, liquid, hex, "gloss", sg); }
  const cone = function (k, x, y, z, s, hex) { glass(k, x, y, z, [[0, 0], [0.05 * s, 0], [0.053 * s, 0.006 * s], [0.018 * s, 0.1 * s], [0.017 * s, 0.128 * s], [0.021 * s, 0.132 * s]], [[0, 0.003], [0.047 * s, 0.004], [0.036 * s, 0.04 * s], [0, 0.04 * s]], hex); };
  const beaker = function (k, x, y, z, r, h, f, hex) { glass(k, x, y, z, [[0, 0], [r - 0.004, 0], [r, 0.005], [r, h - 0.004], [r + 0.004, h]], [[0, 0.003], [r - 0.004, 0.004], [r - 0.004, h * f], [0, h * f]], hex); };

  // ---- PIECES -----------------------------------------------------------------
  // (a model that cannot be had yet is not baked as nothing)
  const thing = kitOf(function (o) { return "thing|" + JSON.stringify(o); }, function (k, o) {
    if (o.prop) { const g = CBZ.propModel && CBZ.propModel(o.prop, o.o); if (g) k.absorb(new THREE.Mesh(g, CBZ.propMaterial()), 0, 0, 0); } else item(k, o.kind, o.o, 0, 0, 0);
  });
  const foldseat = kitOf("foldseat", function (k) {
    const m = few(), S = 0x565c63, P = 0x6a7077, sg = m ? 12 : 26, q = m ? 6 : 8, e = m ? 0 : 0.004;
    for (const s of [-1, 1]) { const x = s * 0.205; k.tube([[x, 0.012, 0.2], [x, 0.43, -0.09], [x, 0.76, -0.215], [x * 0.94, 0.83, -0.235], [x * 0.7, 0.845, -0.24]], 0.011, S, "gloss", sg, q); k.tube([[x * 0.9, 0.012, -0.24], [x * 0.9, 0.24, -0.04], [x * 0.9, 0.42, 0.13]], 0.0105, S, "gloss", m ? 8 : 14, q); for (const z of [0.2, -0.24]) k.cyl(x * (z > 0 ? 1 : 0.9), 0.012, z, 0.015, 0.016, 0.024, DK, "solid", 0, 0, 0, q + 2); }
    k.cyl(0, 0.845, -0.24, 0.011, 0.011, 0.29, S, "gloss", 0, 0, HP, q); k.cyl(0, 0.13, 0.12, 0.007, 0.007, 0.41, S, "gloss", 0, 0, HP, 6); k.cyl(0, 0.13, -0.14, 0.007, 0.007, 0.37, S, "gloss", 0, 0, HP, 6);
    k.pill(0, 0.437, 0.0, 0.39, 0.39, 0.022, P, "gloss", -HP, 4, 0.05, 0, 0, e * 2); k.pill(0, 0.7, -0.196, 0.4, 0.2, 0.014, P, "gloss", -0.36, 4, 0.03, 0, 0, e);
  }, [[0, 0, 0, 0.42, 0.86, 0.42]]);

  // the machine: notes lie on edge in the hopper on top, are thrown forward by the rollers and stood in the pocket below
  function counter(k, x, y, z, full) {
    const m = few(), e = m ? 0 : 0.004, B = 0xd4d7d9, D = 0x23262b, side = [[-0.13, 0.012], [0.13, 0.012], [0.138, 0.03], [0.125, 0.075], [0.085, 0.095], [0.066, 0.168], [0.02, 0.19], [-0.05, 0.245], [-0.115, 0.245], [-0.13, 0.225]];
    const S = side.map(function (p) { return [z + p[0], y + p[1]]; }); for (const s of [-1, 1]) k.prof(S, x + s * 0.126 - 0.011, x + s * 0.126 + 0.011, B, "gloss", e);
    k.prof([[z - 0.122, y + 0.014], [z + 0.03, y + 0.014], [z + 0.03, y + 0.088], [z + 0.08, y + 0.093], [z + 0.06, y + 0.163], [z + 0.01, y + 0.17], [z - 0.05, y + 0.135], [z - 0.108, y + 0.235], [z - 0.122, y + 0.235]], x - 0.1155, x + 0.1155, D, "gloss"); k.prof([[z - 0.02, y + 0.006], [z + 0.128, y + 0.006], [z + 0.132, y + 0.018], [z - 0.02, y + 0.018]], x - 0.1155, x + 0.1155, 0x34383e, "gloss");
    for (const s of [-1, 1]) { k.cyl(x + s * 0.045, y + 0.058, z + 0.04, 0.034, 0.034, 0.012, 0xc9a13b, "gloss", 0, 0, HP, m ? 10 : 18); k.box(x + s * 0.06, y + 0.045, z + 0.118, 0.012, 0.055, 0.004, 0x9aa0a6, "metal", -0.25); for (const q of [-1, 1]) k.cyl(x + s * 0.11, y + 0.006, z + q * 0.11, 0.012, 0.012, 0.012, DK, "solid", 0, 0, 0, 8); }
    // the face: its window and keys on the slope over the pocket
    const rx = -0.28; k.box(x - 0.035, y + 0.129, z + 0.0725, 0.125, 0.045, 0.004, 0x0a1410, "gloss", rx); figures(k, full ? "1000" : "0", x - 0.03, y + 0.1295, z + 0.0752, 0.026, rx, 0x66f0a0); for (let i = 0; i < 6; i++) k.pill(x + 0.052 + (i % 3) * 0.02, y + 0.138 - ((i / 3) | 0) * 0.02, z + 0.0705 + ((i / 3) | 0) * 0.0056, 0.015, 0.011, 0.006, i === 5 ? 0x2f9a55 : i === 3 ? 0xb83a30 : 0xaab0b5, "gloss", rx, 2, 0.003);
    if (!full) return; for (let i = 0; i < 5; i++) item(k, "cashstack", { n: 1, loose: true }, x, y + 0.158 + i * 0.0125, z - 0.03 - i * 0.0078, HP, 0.55); item(k, "cashstack", { n: 2, loose: true }, x, y + 0.02, z + 0.082, HP, -1.32);
  }
  const counttable = kitOf(function (o) { return "counttable" + (o.out ? 1 : 0); }, function (k, o) {
    const T = trestle(k, 1.8, 0.9, 0xd9d4c6), R = dice(5), full = !o.out, band = [0xb8864f, 0x9c3a2e, 0x3f6fa8]; counter(k, -0.46, T, 0.06, full); scales(k, -0.76, T, -0.26, full ? "0.00" : "0.00"); gun(k, "pistol", 0.74, T, 0.16, 0.5);
    if (full) {
      cash(k, -0.12, T, -0.24, 4, 2, 6); cash(k, 0.24, T, -0.24, 3, 2, 5); cash(k, 0.53, T, -0.27, 2, 2, 3, 0.05); item(k, "cashstack", { n: 3 }, -0.1, T, 0.17, 0.5); item(k, "cashstack", { n: 2 }, -0.02, T, 0.23, -0.3); item(k, "cashpile", { amount: 5000 }, 0.16, T, 0.22, 0.8); item(k, "cash", null, 0.1, T, 0.08, 1.2);
      k.pill(-0.78, T + 0.035, 0.26, 0.11, 0.14, 0.07, CARD, "solid", -HP, 1, 0.003); for (let i = 0; i < 7; i++) k.box(-0.78 + (R(i) - 0.5) * 0.01, T + 0.068 + i * 0.0012, 0.26, 0.09, 0.0008, 0.034, 0xc9a13b, "solid", 0, (R(i + 9) - 0.5) * 0.5);
    } else for (let i = 0; i < 9; i++) k.box(-0.2 + R(i) * 0.8, T + 0.001 + i * 0.0004, -0.3 + R(i + 20) * 0.26, 0.034, 0.0008, 0.1, 0xc9a13b, "solid", 0, R(i + 40) * 3);
    for (let i = 0; i < 9; i++) k.torus(-0.3 + R(i + 60) * 0.72, T + 0.0025, 0.02 + R(i + 70) * 0.09, 0.017 + R(i) * 0.008, 0.0015, band[i % 3], "solid", HP, 0, R(i + 80) * 3, null, few() ? 8 : 14);
    // the book: its two pages, the day's figures, a pen across it
    k.pill(0.43, T + 0.004, 0.22, 0.31, 0.22, 0.007, 0x23344f, "gloss", -HP + 0.0, 2, 0.006, 0, 0); for (const s of [-1, 1]) { k.box(0.43 + s * 0.074, T + 0.0115, 0.22, 0.144, 0.008, 0.206, 0xf1ede0, "solid", 0, 0, -s * 0.03); for (let i = 0; i < 9; i++) k.box(0.43 + s * 0.074 - 0.01 + R(i) * 0.01, T + 0.0163, 0.135 + i * 0.02, 0.07 + R(i + s) * 0.03, 0.0006, 0.004, 0x3a4152, "solid", 0, 0, -s * 0.03); } k.cyl(0.47, T + 0.021, 0.21, 0.004, 0.004, 0.14, 0x1f3f8f, "gloss", HP, 0, 0.5, 8);
  }, [[0, 0, 0, 1.8, 0.75, 0.9]]);

  // the sealer of the cash room, 0.4 wide, its lid down
  function sealer(k, x, y, z) {
    const e = few() ? 0 : 0.004; k.prof([[z - 0.09, y + 0.004], [z + 0.09, y + 0.004], [z + 0.09, y + 0.03], [z + 0.075, y + 0.04], [z - 0.09, y + 0.06]], x - 0.2, x + 0.2, ST, "metal", e); k.prof([[z - 0.09, y + 0.064], [z + 0.03, y + 0.052], [z + 0.03, y + 0.074], [z + 0.01, y + 0.092], [z - 0.08, y + 0.096], [z - 0.09, y + 0.088]], x - 0.195, x + 0.195, DK, "gloss", e);
    k.box(x, y + 0.05, z + 0.0275, 0.33, 0.008, 0.012, 0xc64a35, "solid"); k.pill(x, y + 0.095, z - 0.0, 0.16, 0.03, 0.02, 0x2c3035, "gloss", -HP, 3); for (let i = 0; i < 4; i++) { k.pill(x - 0.06 + i * 0.04, y + 0.0385, z + 0.07, 0.026, 0.014, 0.004, 0x2a2e33, "gloss", -HP - 0.3, 3); } k.cyl(x + 0.13, y + 0.04, z + 0.07, 0.004, 0.004, 0.004, lamp(0x4be07a), "glow", 0, 0, 0, 8);
  }
  // a block of notes in film pulled tight, its welded ends out flat
  function sealed(k, x, y, z, n, ry) { cash(k, x, y + 0.002, z, 3, 1, n, ry); k.pill(x, y + n * 0.0063 + 0.002, z, 0.222, 0.172, n * 0.0126 + 0.006, 0xdfe8ea, "glass", -HP, 3, 0.012, 0, ry || 0, few() ? 0 : 0.004); k.box(x, y + n * 0.0063, z, 0.216, 0.0015, 0.235, 0xdfe8ea, "glass", 0, ry || 0); }
  const sealtable = kitOf("sealtable", function (k) {
    const T = trestle(k, 1.5, 0.7, 0xd9d4c6), sg = few() ? 12 : 24; sealer(k, -0.42, T, 0.04); k.cyl(-0.42, T + 0.062, -0.2, 0.06, 0.06, 0.28, 0xdfe6e6, "gloss", 0, 0, HP, sg); k.cyl(-0.42, T + 0.062, -0.2, 0.021, 0.021, 0.284, CARD, "solid", 0, 0, HP, 12); k.box(-0.42, T + 0.002, -0.07, 0.28, 0.0012, 0.2, 0xe6eeee, "glass");
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2 + (i & 1); j++) sealed(k, 0.08 + i * 0.25, T + j * 0.071, -0.12, 5, j * 0.03 - 0.02); cash(k, 0.02, T, 0.2, 3, 1, 5); cash(k, 0.28, T, 0.21, 2, 1, 3, 0.2);
    k.lathe(0.63, T, 0.2, [[0, 0], [0.036, 0], [0.038, 0.095], [0.034, 0.095], [0.032, 0.006], [0, 0.006]], 0x2f5f8a, "gloss", sg); for (let i = 0; i < 3; i++) k.cyl(0.625 + i * 0.012, T + 0.085, 0.2 - i * 0.006, 0.0065, 0.0065, 0.14, [DK, 0x9c2f28, 0x1f3f8f][i], "gloss", 0.12 * (i - 1), 0, 0.14 * (1 - i), 8); item(k, "ducttape", null, 0.52, T, 0.24, 0);
  }, [[0, 0, 0, 1.5, 0.75, 0.7]]);

  // a small zip bag lying down, what is in it lifting the film
  function baggie(k, x, y, z, ry, hex) { const sg = few() ? 7 : 10, c = Math.cos(ry), s = Math.sin(ry); k.push(new THREE.SphereGeometry(1, sg, 5, 0, PI * 2, 0, HP), hex, "solid", x - 0.01 * s, y, z - 0.01 * c, 0, ry, 0, 0.026, 0.011, 0.031); k.push(new THREE.SphereGeometry(1, sg, 5, 0, PI * 2, 0, HP), 0xe4eef0, "glass", x, y + 0.0005, z, 0, ry, 0, 0.037, 0.0135, 0.052); k.box(x, y + 0.001, z, 0.072, 0.0012, 0.1, 0xe4eef0, "glass", 0, ry); k.box(x + 0.044 * s, y + 0.003, z + 0.044 * c, 0.072, 0.0025, 0.005, 0x2f6fc0, "gloss", 0, ry); }
  // a kilo in brown tape, cut open at one end
  function kilo(k, x, y, z, ry, cut) { if (!cut) { item(k, "drug", { name: "Kilo" }, x, y, z, ry); return; } const c = Math.cos(ry), s = Math.sin(ry); k.pill(x, y + 0.0225, z, 0.12, 0.14, 0.045, 0xb99a62, "gloss", -HP, 2, 0.008, 0, ry); k.box(x + 0.075 * s, y + 0.021, z + 0.075 * c, 0.108, 0.036, 0.03, POWDER, "solid", 0.12, ry + 0.06); k.box(x + 0.1 * s + 0.02 * c, y + 0.001, z + 0.1 * c - 0.02 * s, 0.13, 0.0015, 0.08, 0xcdb483, "gloss", 0, ry + 0.3); heap(k, x + 0.1 * s, y, z + 0.1 * c, 0.05, 0.016, POWDER, 3); }
  const bagtable = kitOf("bagtable", function (k) {
    const T = trestle(k, 1.5, 0.7, 0xd9d4c6), m = few(), e = m ? 0 : 0.003, R = dice(8);
    // the tray: rolled steel, the powder tipped out in it, a scoop in the powder
    k.pill(-0.42, T + 0.004, 0.02, 0.42, 0.3, 0.004, ST, "metal", -HP, 4, 0.03); { const r = [[-0.21, -0.15], [0.21, -0.15], [0.21, 0.15], [-0.21, 0.15]]; for (let i = 0; i < 4; i++) { const a = r[i], b = r[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.box(-0.42 + (a[0] + b[0]) / 2, T + 0.014, 0.02 + (a[1] + b[1]) / 2, a[1] === b[1] ? L : 0.004, 0.024, a[1] === b[1] ? 0.004 : L, ST, "metal"); } }
    heap(k, -0.45, T + 0.006, 0.0, 0.115, 0.05, POWDER, 2); k.lathe(-0.33, T + 0.03, 0.06, [[0, 0], [0.02, 0.004], [0.026, 0.02], [0.0245, 0.02], [0.018, 0.007], [0, 0.004]], ST, "metal", m ? 8 : 14); k.tube([[-0.31, T + 0.045, 0.07], [-0.27, T + 0.055, 0.09], [-0.2, T + 0.04, 0.13]], 0.004, ST, "metal", 6, 6); k.box(-0.52, T + 0.0125, 0.11, 0.086, 0.0012, 0.054, 0x2f5fa8, "gloss", 0, 0.4);
    kilo(k, -0.42, T, -0.25, 1.35, true); kilo(k, -0.14, T, -0.26, 1.5); kilo(k, -0.15, T + 0.047, -0.255, 1.62); scales(k, 0.06, T, -0.02, "3.50"); heap(k, 0.055, T + 0.042, -0.045, 0.034, 0.013, POWDER, 5);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i + j < 6) baggie(k, 0.27 + i * 0.088, T, 0.24 - j * 0.115, (R(i * 5 + j) - 0.5) * 0.22, POWDER); for (let i = 0; i < 5; i++) baggie(k, 0.65 + (R(i) - 0.5) * 0.05, T + i * 0.011, 0.2 + (R(i + 7) - 0.5) * 0.05, R(i + 3) * 3, POWDER);
    // the box of empties, one pulled half out; gloves; a roll of tape
    k.box(0.5, T + 0.035, -0.255, 0.17, 0.07, 0.11, 0xe9e6dc); k.box(0.5, T + 0.036, -0.1994, 0.17, 0.034, 0.0012, 0x2f6fc0); k.box(0.5, T + 0.0705, -0.255, 0.12, 0.0012, 0.04, 0x55585c); k.box(0.5, T + 0.09, -0.255, 0.075, 0.05, 0.002, 0xe4eef0, "glass", 0.3); k.box(0.26, T + 0.04, -0.27, 0.22, 0.08, 0.1, 0x2a5f9a, "gloss"); k.pill(0.26, T + 0.0803, -0.27, 0.11, 0.04, 0.0014, 0x101214, "solid", -HP, 3); k.push(new THREE.SphereGeometry(0.03, 8, 6), 0x3f7fc0, "solid", 0.26, T + 0.082, -0.27, 0, 0, 0, 1.3, 0.6, 0.55); item(k, "ducttape", null, 0.66, T, -0.25, 0); void e;
  }, [[0, 0, 0, 1.5, 0.75, 0.7]]);

  const gunbench = kitOf("gunbench", function (k) {
    const T = trestle(k, 1.5, 0.7, 0x8f8a7c), m = few(), sg = m ? 8 : 14; k.pill(-0.12, T + 0.002, 0.03, 1.12, 0.5, 0.003, 0x3a4438, "solid", -HP, 3, 0.02); gun(k, "ak47", -0.16, T + 0.004, -0.06, 0.05); gun(k, "pistol", 0.24, T + 0.004, 0.17, -0.4);
    k.cyl(-0.2, T + 0.008, 0.2, 0.003, 0.003, 0.62, 0xb08d3c, "metal", 0, 0, HP, 6); k.cyl(-0.55, T + 0.01, 0.2, 0.006, 0.006, 0.1, 0x7a2f24, "gloss", 0, 0, HP, 8); k.cyl(0.12, T + 0.009, 0.2, 0.0055, 0.0055, 0.03, 0xc9a24a, "metal", 0, 0, HP, 8);
    // oil, a tin of solvent, patches, a parts tray, rounds stood in their box
    k.lathe(0.52, T, -0.22, [[0, 0], [0.024, 0], [0.026, 0.006], [0.026, 0.085], [0.009, 0.105], [0.009, 0.115], [0.004, 0.15], [0, 0.15]], 0x2f4a6d, "gloss", sg); tin(k, 0.62, T, -0.24, 0.2, 0.1, 0.15, 0.06, 0xd8d4c4, 0xb83a30); k.box(0.52, T + 0.012, -0.08, 0.06, 0.022, 0.06, 0xf2f1ec); k.lathe(0.42, T, -0.22, [[0, 0.003], [0.045, 0.003], [0.052, 0.022], [0.05, 0.022], [0.043, 0.006]], ST, "metal", sg); for (let i = 0; i < 5; i++) k.cyl(0.4 + (i % 3) * 0.018, T + 0.01, -0.235 + ((i / 3) | 0) * 0.02, 0.004, 0.004, 0.014, SD, "metal", HP, i, 0, 6);
    k.box(0.6, T + 0.02, 0.1, 0.15, 0.04, 0.1, 0xb8392e); k.box(0.6, T + 0.0405, 0.1, 0.138, 0.001, 0.088, 0x2a2420); for (let i = 0; i < (m ? 12 : 40); i++) { const u = m ? i % 4 : i % 8, v = m ? (i / 4) | 0 : (i / 8) | 0, a = 0.6 + (u - (m ? 1.5 : 3.5)) * (m ? 0.033 : 0.0165), b = 0.1 + (v - (m ? 1 : 2)) * (m ? 0.028 : 0.0165); k.lathe(a, T + 0.036, b, [[0.0056, 0], [0.0056, 0.018], [0.0035, 0.022], [0, 0.03]], 0xc9a24a, "metal", m ? 5 : 7); }
    for (let i = 0; i < 4; i++) k.cyl(0.44 + i * 0.022, T + 0.0055, 0.24 - (i % 2) * 0.02, 0.0055, 0.0055, 0.036, 0xc9a24a, "metal", HP, 0, 0.6 + i, 8); for (let i = 0; i < 2; i++) item(k, "ammo", null, 0.3 + i * 0.1, T, -0.24, 0.2 * i);
  }, [[0, 0, 0, 1.5, 0.75, 0.7]]);

  // twenty pounds of propane: dished ends, a foot ring, the collar cut away in front, a brass valve under a black wheel
  function propane(k, x, y, z, ry) {
    const sg = few() ? 14 : 28, C = 0xdcdcd4; k.lathe(x, y, z, [[0.104, 0], [0.104, 0.03], [0.1, 0.034]], 0xb9b9b1, "gloss", sg); k.lathe(x, y, z, [[0, 0.028], [0.06, 0.03], [0.12, 0.056], [0.15, 0.1], [0.155, 0.13], [0.155, 0.3], [0.15, 0.33], [0.12, 0.374], [0.06, 0.4], [0, 0.404]], C, "gloss", sg); k.lathe(x, y, z, [[0.1565, 0.212], [0.1565, 0.218]], 0xb9b9b1, "gloss", sg);
    const g = new THREE.CylinderGeometry(0.108, 0.108, 0.11, sg, 1, true, 0.9, PI * 2 - 1.8), h = new THREE.CylinderGeometry(0.104, 0.104, 0.11, sg, 1, true, 0.9, PI * 2 - 1.8); h.scale(-1, 1, 1); h.index.array.reverse(); k.push(g, C, "gloss", x, y + 0.435, z, 0, ry, 0); k.push(h, 0xc3c3bb, "gloss", x, y + 0.435, z, 0, ry, 0); k.torus(x, y + 0.49, z, 0.106, 0.005, C, "gloss", HP, 0, HP + ry - 0.9 - 0.0, null, sg);
    k.cyl(x, y + 0.42, z, 0.016, 0.018, 0.05, 0xb9973f, "metal", 0, 0, 0, 10); k.cyl(x + 0.03 * Math.sin(ry), y + 0.43, z + 0.03 * Math.cos(ry), 0.012, 0.012, 0.05, 0xb9973f, "metal", HP, ry, 0, 10); k.cyl(x, y + 0.46, z, 0.03, 0.032, 0.02, DK, "gloss", 0, 0, 0, few() ? 8 : 12); k.box(x + 0.0 , y + 0.23, z, 0.09, 0.06, 0.313, 0xc23a2e, "gloss", 0, ry);
  }
  const cookbench = kitOf("cookbench", function (k) {
    const m = few(), e = m ? 0 : 0.004, sg = m ? 12 : 24, T = 0.9, R = dice(4);
    // the bench: a steel prep table, its edges turned down, a shelf under it, bullet feet
    k.pill(0, 0.882, 0, 2.4, 0.8, 0.036, ST, "metal", -HP, 2, 0.012, 0, 0, e); k.pill(0, 0.2, 0, 2.34, 0.72, 0.024, SD, "metal", -HP, 2, 0.03, 0, 0, e); for (const a of [-1, 1]) for (const b of [-1, 1]) { k.cyl(a * 1.14, 0.455, b * 0.34, 0.02, 0.02, 0.83, ST, "metal", 0, 0, 0, m ? 8 : 14); k.lathe(a * 1.14, 0, b * 0.34, [[0, 0], [0.012, 0], [0.024, 0.03], [0.024, 0.05]], 0x55595e, "metal", m ? 8 : 12); k.cyl(a * 1.14, 0.2, b * 0.34, 0.027, 0.027, 0.045, SD, "metal", 0, 0, 0, 10); }
    // the gas ring: a cast frame on feet, two rings of jets, blue flame, the regulator's hose off to the bottle
    const X1 = -0.88, X2 = -0.4, I = 0x202326; for (let i = 0; i < 4; i++) { const a = i * HP + PI / 4, c = Math.cos(a), s = Math.sin(a); k.tube([[X1 + c * 0.045, T + 0.085, s * 0.045], [X1 + c * 0.16, T + 0.094, s * 0.16], [X1 + c * 0.175, T + 0.07, s * 0.175], [X1 + c * 0.18, T + 0.006, s * 0.18]], 0.0085, I, "gloss", m ? 8 : 14, 6); }
    k.torus(X1, T + 0.05, 0, 0.17, 0.007, I, "gloss", HP, 0, 0, null, sg); k.lathe(X1, T + 0.036, 0, [[0.03, 0], [0.09, 0], [0.094, 0.01], [0.09, 0.02], [0.03, 0.022]], 0x2c3034, "gloss", sg); for (let i = 0; i < (m ? 8 : 18); i++) { const a = i / (m ? 8 : 18) * PI * 2; k.cyl(X1 + Math.cos(a) * 0.092, T + 0.066, Math.sin(a) * 0.092, 0.001, 0.0065, 0.026, lamp(0x3f8cff), "glow", 0, 0, 0, 5); }
    k.tube([[X1, T + 0.045, 0.08], [X1, T + 0.045, 0.2], [X1 - 0.02, T + 0.045, 0.225]], 0.009, 0xb9973f, "metal", 8, 8); k.cyl(X1, T + 0.045, 0.235, 0.017, 0.017, 0.022, 0xb83a30, "gloss", HP, 0, 0, 12);
    // a dented stockpot on the ring, half full, a thermometer clipped to it
    k.lathe(X1, T + 0.102, 0, [[0, 0], [0.135, 0], [0.145, 0.01], [0.147, 0.235], [0.153, 0.238], [0.153, 0.244], [0.143, 0.244], [0.14, 0.012], [0, 0.012]], 0xc3c8cc, "metal", sg); k.cyl(X1, T + 0.27, 0, 0.141, 0.141, 0.003, 0xb98a3a, "gloss", 0, 0, 0, sg); for (let i = 0; i < (m ? 3 : 8); i++) { const a = R(i) * 6.3, r = R(i + 9) * 0.11; k.push(new THREE.SphereGeometry(0.006 + R(i + 4) * 0.012, 7, 4, 0, PI * 2, 0, HP), 0xdcb868, "gloss", X1 + Math.cos(a) * r, T + 0.271, Math.sin(a) * r); }
    for (const s of [-1, 1]) k.tube([[X1 + s * 0.146, T + 0.3, -0.045], [X1 + s * 0.18, T + 0.302, -0.03], [X1 + s * 0.18, T + 0.302, 0.03], [X1 + s * 0.146, T + 0.3, 0.045]], 0.006, 0x9aa0a4, "metal", m ? 8 : 14, 6); k.cyl(X1 + 0.09, T + 0.33, 0.1, 0.0025, 0.0025, 0.2, ST, "metal", 0.2, 0, 0, 6); k.cyl(X1 + 0.09, T + 0.43, 0.12, 0.022, 0.022, 0.01, 0xe9ebe6, "gloss", HP - 0.3, 0, 0, 14);
    // the hot plate, a saucepan on it
    k.pill(X2, T + 0.04, 0.02, 0.27, 0.27, 0.05, 0x2b2e33, "gloss", -HP, 3, 0.02, 0, 0, e * 2); for (const s of [-1, 1]) for (const t of [-1, 1]) k.cyl(X2 + s * 0.1, T + 0.008, 0.02 + t * 0.1, 0.012, 0.012, 0.016, DK, "solid", 0, 0, 0, 8); k.lathe(X2, T + 0.065, 0.0, [[0.095, 0], [0.095, 0.008], [0.088, 0.012], [0.012, 0.011], [0, 0.007]], 0x35393e, "gloss", sg); k.cyl(X2, T + 0.04, 0.16, 0.017, 0.019, 0.018, 0xd9dadb, "gloss", HP, 0, 0, 14); k.cyl(X2 + 0.07, T + 0.045, 0.156, 0.004, 0.004, 0.003, lamp(0xff4030), "glow", HP, 0, 0, 8);
    k.lathe(X2, T + 0.077, 0, [[0, 0], [0.082, 0], [0.09, 0.008], [0.094, 0.115], [0.099, 0.118], [0.097, 0.122], [0.0905, 0.117], [0.086, 0.01], [0, 0.01]], 0x9ea4a9, "metal", sg); k.cyl(X2, T + 0.15, 0, 0.088, 0.088, 0.003, 0xe6dcc0, "gloss", 0, 0, 0, sg); k.tube([[X2 + 0.07, T + 0.175, 0.06], [X2 + 0.14, T + 0.187, 0.12], [X2 + 0.25, T + 0.192, 0.2]], 0.0095, DK, "gloss", 8, 8);
    // the still: a round flask in its mantle, the condenser sloping off a clamp stand into a cone
    const X3 = 0.02; k.lathe(X3, T, -0.2, [[0.078, 0], [0.086, 0.008], [0.09, 0.075], [0.076, 0.088], [0.06, 0.06]], 0x6a7178, "gloss", sg); glass(k, X3, T + 0.055, -0.2, [[0, 0], [0.04, 0.012], [0.064, 0.05], [0.06, 0.085], [0.03, 0.118], [0.016, 0.13], [0.015, 0.19], [0.019, 0.194]], [[0, 0.004], [0.038, 0.014], [0.059, 0.05], [0.058, 0.06], [0, 0.06]], 0xc98f34); k.cyl(X3, T + 0.25, -0.2, 0.017, 0.014, 0.03, 0xb5653a, "solid", 0, 0, 0, 12);
    k.tube([[X3, T + 0.26, -0.2], [X3, T + 0.315, -0.2], [X3 + 0.03, T + 0.33, -0.2], [X3 + 0.09, T + 0.3, -0.2]], 0.008, 0xdcebe8, "glass", m ? 8 : 16, 8); k.cyl(X3 + 0.2, T + 0.235, -0.2, 0.019, 0.019, 0.24, 0xdcebe8, "glass", 0, 0, 1.03, m ? 8 : 14); k.cyl(X3 + 0.2, T + 0.235, -0.2, 0.0065, 0.0065, 0.3, 0xbfe0ea, "gloss", 0, 0, 1.03, 8); k.tube([[X3 + 0.315, T + 0.165, -0.2], [X3 + 0.35, T + 0.145, -0.2], [X3 + 0.355, T + 0.11, -0.2]], 0.006, 0xdcebe8, "glass", 8, 7); cone(k, X3 + 0.355, T, -0.2, 1.05, 0xf0ead2);
    for (const q of [[0.11, 0.3, 0.02], [0.29, 0.2, 0.0]]) k.tube([[X3 + q[0], T + q[1], -0.2], [X3 + q[0] + 0.01, T + q[1] - 0.02, -0.26], [X3 + q[0] + 0.03, T + 0.08, -0.33], [X3 + q[0] + 0.12, T + 0.006, -0.35], [X3 + q[0] + 0.2, T - 0.02, -0.402], [X3 + q[0] + 0.2, 0.55, -0.41]], 0.0045, 0x9c4a3a, "solid", m ? 12 : 24, 5);
    k.pill(X3 + 0.2, T + 0.006, -0.28, 0.13, 0.2, 0.012, 0x3a4046, "gloss", -HP, 3, 0.01); k.cyl(X3 + 0.2, T + 0.25, -0.33, 0.006, 0.006, 0.49, ST, "metal", 0, 0, 0, 8); k.cyl(X3 + 0.2, T + 0.25, -0.28, 0.005, 0.005, 0.11, ST, "metal", HP, 0, 0, 8); k.cyl(X3 + 0.2, T + 0.25, -0.33, 0.012, 0.012, 0.03, 0x55595e, "metal", 0, 0, 0, 8);
    // scales, beakers, a cylinder, a dish of crystal broken up, a carafe funnel with a filter
    scales(k, -0.1, T, 0.2, "14.20"); beaker(k, 0.12, T, 0.12, 0.042, 0.11, 0.5, 0xe8e2c8); beaker(k, 0.24, T, 0.05, 0.05, 0.13, 0.3, 0xa8c8b0); beaker(k, 0.1, T, 0.27, 0.032, 0.08, 0.6, 0xc9a45a); glass(k, 0.52, T, -0.2, [[0.034, 0], [0.034, 0.008], [0.012, 0.012], [0.0155, 0.014], [0.0155, 0.27], [0.019, 0.274]], [[0, 0.016], [0.0135, 0.016], [0.0135, 0.11], [0, 0.11]], 0xc9a45a);
    k.pill(0.42, T + 0.004, 0.18, 0.31, 0.21, 0.005, 0xdcebe8, "glass", -HP, 4, 0.03); { const w = [[0, 0.103, 0.31, 0.005], [0, -0.103, 0.31, 0.005], [0.153, 0, 0.005, 0.21], [-0.153, 0, 0.005, 0.21]]; for (const q of w) k.box(0.42 + q[0], T + 0.024, 0.18 + q[1], q[2], 0.044, q[3], 0xdcebe8, "glass"); } for (let i = 0; i < (m ? 14 : 34); i++) k.push(new THREE.IcosahedronGeometry(0.014 + R(i) * 0.016, 0), i % 3 ? 0xe9f1f4 : 0xd3e4ec, "gloss", 0.42 + (R(i + 40) - 0.5) * 0.26, T + 0.01 + R(i + 80) * 0.012, 0.18 + (R(i + 60) - 0.5) * 0.16, R(i) * 3, R(i + 5) * 3, 0, 1.2, 0.45, 0.8);
    // solvent
    jug(k, 0.72, T, -0.2, 0.1, HDPE, 0xc23a2e, 0x2f5f9a); if (!m) jug(k, 0.9, T, -0.22, -0.2, 0x3d6fa8, 0xe9eae6, 0x1f3f6d); jug(k, 1.08, T, -0.19, 0.3, HDPE, 0xc23a2e, 0x9c2f28); tin(k, 0.78, T, 0.02, 0.25, 0.16, 0.24, 0.1, 0xd9dbd8, 0xc23a2e); tin(k, 1.0, T, 0.04, -0.15, 0.16, 0.24, 0.1, 0xd9dbd8, 0x2f7d4a); k.box(0.98, T + 0.04, 0.26, 0.22, 0.08, 0.1, 0x2a5f9a, "gloss", 0, 0.15); k.push(new THREE.SphereGeometry(0.03, 8, 6), 0x3f7fc0, "solid", 0.98, T + 0.085, 0.26, 0, 0, 0, 1.3, 0.6, 0.55);
    k.lathe(0.72, T, 0.25, [[0, 0], [0.03, 0], [0.032, 0.05], [0.03, 0.052], [0.028, 0.004], [0, 0.004]], 0xe9e6dc, "solid", m ? 9 : 16);
    // under it: a carton, foil pans, a sack
    carton(k, 0.72, 0.212, 0.02, 0.44, 0.3, 0.34, 0.08); for (let i = 0; i < 5; i++) k.pill(0.12, 0.222 + i * 0.012, 0, 0.36, 0.26, 0.01, i % 2 ? 0xcfd4d8 : 0xbfc5ca, "metal", -HP, 3, 0.03); tin(k, -0.3, 0.212, 0.05, 0.3, 0.19, 0.3, 0.12, 0xd9dbd8, 0xd9a520); tin(k, -0.52, 0.212, -0.05, -0.1, 0.19, 0.3, 0.12, 0xd9dbd8, 0xd9a520);
    // the bottle past the end, its hose up over the edge, pails behind
    propane(k, -1.5, 0, 0, HP); k.tube([[-1.445, 0.43, 0], [-1.38, 0.42, 0.0], [-1.27, 0.5, 0.05], [-1.235, 0.75, 0.1], [-1.2, 0.93, 0.13], [-1.12, T + 0.01, 0.17], [-0.98, T + 0.012, 0.23], [X1 - 0.02, T + 0.043, 0.232]], 0.008, 0xb8602a, "solid", m ? 18 : 40, m ? 6 : 8);
    pail(k, 0.26, 0, -0.62, 0xe6e6e0, true, 0.4); pail(k, -0.12, 0, -0.6, 0x2f6fbf, false, -0.3);
  }, [[0, 0, 0, 2.4, 0.9, 0.8], [-1.5, 0, 0, 0.32, 0.5, 0.32]]);

  // chromed wire: grooved posts on levelling feet, a deck of wires on two trussed rails
  function rack(k) {
    const m = few(), lv = [0.14, 0.62, 1.1, 1.58]; for (const a of [-1, 1]) for (const b of [-1, 1]) { k.cyl(a * 0.476, 0.91, b * 0.166, 0.0125, 0.0125, 1.78, ST, "metal", 0, 0, 0, m ? 7 : 12); k.cyl(a * 0.476, 0.012, b * 0.166, 0.017, 0.02, 0.024, DK, "gloss", 0, 0, 0, 10); k.cyl(a * 0.476, 1.804, b * 0.166, 0.0135, 0.0135, 0.01, DK, "gloss", 0, 0, 0, 8); if (!m) for (const y of lv) k.cyl(a * 0.476, y - 0.012, b * 0.166, 0.0175, 0.0195, 0.036, ST, "metal", 0, 0, 0, 10); }
    for (const y of lv) { const n = m ? 7 : 15; for (let i = 0; i < n; i++) k.box(0, y - 0.002, -0.165 + i * 0.33 / (n - 1), 0.95, 0.004, 0.004, ST, "metal"); for (const b of [-1, 1]) { k.cyl(0, y - 0.028, b * 0.172, 0.003, 0.003, 0.95, ST, "metal", 0, 0, HP, 5); const P = []; for (let i = 0; i <= 16; i++) P.push([-0.46 + i * 0.0575, y - (i % 2 ? 0.028 : 0.004), b * 0.172]); if (!m) k.tube(P, 0.0022, ST, "metal", 32, 4); } for (const a of [-1, 0, 1]) k.box(a * 0.465, y - 0.006, 0, 0.005, 0.005, 0.34, ST, "metal"); }
    return lv;
  }
  const wireshelf = kitOf(function (o) { return ["wireshelf", o.load || "boxes", (o.v || 0) % 3].join("|"); }, function (k, o) {
    const L = rack(k), v = (o.v || 0) % 3, R = dice(v * 7 + 3), load = o.load || "boxes", m = few(), sg = m ? 12 : 22;
    if (load === "jugs") { for (let l = 1; l <= 2; l++) for (let i = 0; i < 5; i++) { if (l === 2 && i === (v + 2) % 5) { tin(k, -0.37 + i * 0.185, L[l], 0, 0.1, 0.14, 0.25, 0.1, 0xd9dbd8, 0xd9a520); continue; } const blue = (i + l + v) % 3 === 0; jug(k, -0.37 + i * 0.185, L[l], (R(i + l * 9) - 0.5) * 0.06, (R(i + l * 5) - 0.5) * 0.4 + HP * 0, blue ? 0x3d6fa8 : HDPE, blue ? 0xe9eae6 : 0xc23a2e, blue ? 0x1f3f6d : 0x9c2f28); } carton(k, -0.22, L[0], 0, 0.42, 0.28, 0.3, 0.04); pail(k, 0.24, L[0], 0, 0xe6e6e0, true, 0.6); for (let i = 0; i < 6; i++) k.pill(0.08, L[3] + 0.006 + i * 0.012, 0, 0.44, 0.28, 0.01, i % 2 ? 0xcfd4d8 : 0xbfc5ca, "metal", -HP, 3, 0.03); }
    else if (load === "product" || load === "cash") {
      for (let l = 1; l <= 2; l++) { if (load === "cash" && l === 2) { for (let i = 0; i < 3; i++) for (let j = 0; j < 1 + ((R(i + v) * 3) | 0); j++) sealed(k, -0.3 + i * 0.29, L[l] + j * 0.071, 0, 5, (R(i + j) - 0.5) * 0.1); continue; } for (let i = 0; i < 6; i++) { const n = 1 + ((R(i + l * 11) * 4) | 0); for (let j = 0; j < n; j++) kilo(k, -0.37 + i * 0.147, L[l] + j * 0.0475, (R(i + j * 3) - 0.5) * 0.04, (R(i * 3 + j) - 0.5) * 0.14 + (j % 2) * PI); } }
      carton(k, -0.22, L[0], 0, 0.42, 0.3, 0.3, 0); k.push(new THREE.BoxGeometry(0.36, 0.2, 0.26, 3, 3, 3), 0x2d3128, "solid", 0.26, L[0] + 0.1, 0); k.torus(0.26, L[0] + 0.2, 0.05, 0.07, 0.008, 0x15160f, "solid", 0.5, 0, 0, PI, 12); k.box(0.05, L[3] + 0.06, 0, 0.34, 0.12, 0.13, 0xe9e6dc); k.box(0.05, L[3] + 0.06, 0.0656, 0.34, 0.05, 0.0014, 0x2f6fc0); k.cyl(-0.3, L[3] + 0.06, 0, 0.06, 0.06, 0.28, 0xdfe6e6, "gloss", HP, 0, 0, sg);
    } else if (load === "ammo") {
      const can = function (x, y) { k.pill(x, y + 0.085, 0, 0.15, 0.29, 0.165, 0x4d5a3a, "gloss", -HP, 2, 0.01); k.pill(x, y + 0.176, 0, 0.162, 0.302, 0.022, 0x4d5a3a, "gloss", -HP, 2, 0.01); k.tube([[x, y + 0.188, -0.055], [x, y + 0.21, -0.045], [x, y + 0.21, 0.045], [x, y + 0.188, 0.055]], 0.0045, DK, "gloss", 8, 6); k.box(x, y + 0.13, 0.149, 0.05, 0.075, 0.008, 0x3a4530, "gloss"); k.box(x, y + 0.075, 0.1462, 0.1, 0.012, 0.0014, 0xd9c23a); k.box(x, y + 0.052, 0.1462, 0.07, 0.008, 0.0014, 0xd9c23a); };
      for (let i = 0; i < 5; i++) can(-0.37 + i * 0.185, L[0]); for (let i = 0; i < 4; i++) can(-0.34 + i * 0.2, L[1]); for (let i = 0; i < 6; i++) for (let j = 0; j < 1 + ((R(i + v) * 3) | 0); j++) { const c = [0xb8392e, 0xd9a520, 0x2e6fbf][(i + v) % 3], y = L[2] + j * 0.058; k.box(-0.39 + i * 0.156, y + 0.028, 0, 0.13, 0.056, 0.2, c, "gloss"); k.box(-0.39 + i * 0.156, y + 0.028, 0.1008, 0.1, 0.022, 0.0014, 0xf2efe6); k.box(-0.39 + i * 0.156, y + 0.012, 0.1008, 0.06, 0.006, 0.0014, DK); } for (let i = 0; i < 2; i++) item(k, "armor", null, -0.22 + i * 0.44, L[3], 0, 0);
    } else if (load === "tools") {
      item(k, "toolbox", null, -0.24, L[1], 0, 0); k.pill(0.26, L[1] + 0.09, 0, 0.24, 0.17, 0.17, 0x23262a, "gloss", -HP, 2, 0.01); for (const s of [-1, 1]) { k.cyl(0.26 + s * 0.08, L[1] + 0.184, -0.04, 0.01, 0.01, 0.022, s < 0 ? 0xb8322a : 0x9aa0a4, "metal", 0, 0, 0, 10); } k.box(0.26, L[1] + 0.1, 0.086, 0.18, 0.07, 0.0014, 0xd9a520);
      for (const s of [-1, 1]) k.lathe(-0.22, L[0] + 0.15, s * 0.075, [[0.034, 0], [0.145, 0], [0.148, 0.006], [0.145, 0.012], [0.034, 0.012]], 0x23262a, "gloss", sg, s * HP); for (let i = 0; i < 5; i++) k.torus(-0.22, L[0] + 0.15, -0.055 + i * 0.027, 0.1, 0.0135, 0xd9722a, "gloss", 0, 0, 0, null, sg); item(k, "motoroil", null, 0.18, L[0], 0, 0.2); item(k, "motoroil", null, 0.32, L[0], 0, -0.1);
      for (let i = 0; i < 5; i++) { const x = -0.38 + i * 0.185, c = [0xb8bdc2, 0xc23a36, 0x2f5f9a, 0xd8d8d0, 0x3f7d4a][(i + v) % 5]; k.cyl(x, L[2] + 0.088, 0, 0.066, 0.066, 0.17, c, "gloss", 0, 0, 0, sg); for (const y of [0.004, 0.172]) k.torus(x, L[2] + y, 0, 0.066, 0.0035, ST, "metal", HP, 0, 0, null, sg); k.cyl(x, L[2] + 0.17, 0, 0.055, 0.055, 0.004, ST, "metal", 0, 0, 0, sg); k.cyl(x, L[2] + 0.085, 0, 0.0668, 0.0668, 0.06, 0xf0eee6, "solid", 0, 0, 0, sg); } carton(k, -0.1, L[3], 0, 0.5, 0.14, 0.3, 0.05); item(k, "ducttape", null, 0.3, L[3], 0, 0);
    } else if (load === "count") {
      // the cash room's: a money box, spare film, receipts, water, shoes nobody bought for the shoes
      cashbox(k, -0.24, L[1], 0); cash(k, 0.12, L[1], 0, 2, 1, 4); sealer(k, 0.0, L[2], 0); k.cyl(0.33, L[2] + 0.06, 0, 0.06, 0.06, 0.26, 0xdfe6e6, "gloss", HP, 0, 0, sg);
      k.box(-0.22, L[0] + 0.13, 0, 0.4, 0.26, 0.3, 0xd9d3c4); k.box(-0.22, L[0] + 0.24, 0, 0.412, 0.05, 0.312, 0xc9c2b0); k.pill(-0.22, L[0] + 0.17, 0.151, 0.09, 0.026, 0.002, DK, "solid", 0, 3); for (let i = 0; i < 12; i++) { const x = 0.09 + (i % 4) * 0.068, z = -0.07 + ((i / 4) | 0) * 0.07; k.lathe(x, L[0], z, [[0, 0], [0.029, 0], [0.031, 0.01], [0.031, 0.13], [0.013, 0.175], [0.013, 0.185]], 0xbfdbe8, "gloss", m ? 6 : 10); k.cyl(x, L[0] + 0.19, z, 0.0145, 0.0145, 0.016, 0xf2f4f5, "gloss", 0, 0, 0, 8); k.cyl(x, L[0] + 0.085, z, 0.0316, 0.0316, 0.05, 0x2a6fb5, "gloss", 0, 0, 0, m ? 6 : 10); }
      for (let i = 0; i < 2; i++) { k.box(-0.2 + i * 0.4, L[3] + 0.055, 0, 0.32, 0.11, 0.2, i ? 0xc8662a : 0x23262a); k.box(-0.2 + i * 0.4, L[3] + 0.1, 0, 0.326, 0.03, 0.206, i ? 0xb8581f : 0x32363b); k.box(-0.2 + i * 0.4 + 0.08, L[3] + 0.05, 0.1008, 0.09, 0.04, 0.0014, 0xf0eee6); }
    } else {
      for (let l = 0; l <= 2; l++) { const a = 0.36 + R(l + v) * 0.08, b = 0.88 - a - 0.03; carton(k, -0.44 + a / 2, L[l], 0, a, 0.2 + R(l + 4) * 0.14, 0.3, (R(l) - 0.5) * 0.04); carton(k, 0.44 - b / 2, L[l], 0.005, b, 0.2 + R(l + 8 + v) * 0.16, 0.28, (R(l + 6) - 0.5) * 0.04, 0xa57f50); } carton(k, -0.15, L[3], 0, 0.46, 0.18, 0.3, 0.05);
    }
  }, [[0, 0, 0, 1.0, 1.8, 0.4]]);

  const gasbottles = kitOf(function (o) { return "gasbottles" + (o.n || 4); }, function (k, o) {
    const n = o.n || 4, sg = few() ? 14 : 26, cols = [0x8a9096, 0x7a2f2a, 0x2f5f8a, 0x2f5f4a], P = []; for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.32, c = cols[i % 4]; k.lathe(x, 0, 0, [[0, 0.004], [0.1, 0.004], [0.114, 0.02], [0.115, 1.12], [0.108, 1.2], [0.08, 1.26], [0.045, 1.29], [0.04, 1.3], [0.04, 1.32]], c, "gloss", sg); k.lathe(x, 0, 0, [[0.1155, 1.0], [0.1155, 1.11]], 0xe9e8e0, "gloss", sg);
      k.lathe(x, 1.315, 0, [[0.041, 0], [0.041, 0.09], [0.034, 0.12], [0.014, 0.135], [0, 0.136]], i % 4 === 1 ? 0xb08d3c : 0x6a7076, "gloss", sg); k.box(x + 0.02, 0.8, 0.1125, 0.075, 0.1, 0.006, [0x2f7d4a, 0xc23a2e, 0xe9e8e0, 0xd9a520][i % 4], "gloss", 0, 0.17); P.push([x - 0.09, 0.86 + 0.0, 0.085], [x, 0.84, 0.122], [x + 0.09, 0.86, 0.085]);
    }
    const w = (n * 0.32) / 2 + 0.03; P.unshift([-w, 0.9, -0.14]); P.push([w, 0.9, -0.14]); k.tube(P, 0.0055, 0x9aa0a4, "metal", few() ? n * 8 : n * 18, 5); for (const s of [-1, 1]) { k.box(s * w, 0.9, -0.146, 0.06, 0.09, 0.008, 0x55595e, "metal"); }
  }, function (o) { return [[0, 0, 0, (o.n || 4) * 0.32, 1.4, 0.28]]; });

  function cashbox(k, x, y, z) { k.pill(x, y + 0.045, z, 0.32, 0.24, 0.09, 0x4d5a63, "gloss", -HP, 3, 0.014, 0, 0, few() ? 0 : 0.004); k.box(x, y + 0.068, z, 0.323, 0.0025, 0.243, 0x23282c); k.tube([[x - 0.06, y + 0.09, z + 0.01], [x - 0.05, y + 0.112, z + 0.01], [x + 0.05, y + 0.112, z + 0.01], [x + 0.06, y + 0.09, z + 0.01]], 0.0045, ST, "metal", 8, 6); k.cyl(x, y + 0.045, z + 0.121, 0.01, 0.01, 0.006, ST, "metal", HP, 0, 0, 10); }
  const trapcounter = kitOf(function (o) { return ["trapcounter", o.len, o.deep].join("|"); }, function (k, o) {
    const L = o.len, D = o.deep, W = 0x5d5750, S = 0x3a3632, e = few() ? 0 : 0.003, R = dice(6);
    k.box(0, 0.53, -D / 2 + 0.02, L, 1.06, 0.036, W); for (const x of [-L / 2 + 0.02, 0, L / 2 - 0.02]) k.box(x, 0.53, 0, 0.036, 1.06, D - 0.004, W); for (const y of [0.095, 0.575]) k.box(L / 4, y, 0.01, L / 2 - 0.04, 0.028, D - 0.05, 0x6a6258); k.box(L / 4, 0.04, D / 2 - 0.05, L / 2 - 0.04, 0.08, 0.02, S);
    k.pill(0, 1.08, 0.02, L + 0.04, D + 0.08, 0.04, 0x3d4146, "gloss", -HP, 2, 0.012, 0, 0, e); k.box(0, 1.08, D / 2 + 0.061, L + 0.02, 0.026, 0.004, ST, "metal"); const T = 1.1; cashbox(k, -L / 2 + 0.3, T, 0.1); scales(k, L / 2 - 0.35, T, 0.04, "1.00"); gun(k, "pistol", -0.5, T, 0.14, 0.3);
    for (let i = 0; i < 8; i++) baggie(k, 0.36 + (i % 4) * 0.085, T, 0.16 - ((i / 4) | 0) * 0.115, (R(i) - 0.5) * 0.2, POWDER); item(k, "cash", null, -0.2, T, 0.12, 0.9);
    // his shelves: a tub of bags, a shoebox with the takings, a carton, a bat
    k.pill(L / 4 - 0.27, 0.59 + 0.08, 0.02, 0.44, 0.32, 0.16, 0x2f6fbf, "gloss", -HP, 3, 0.04); k.pill(L / 4 - 0.27, 0.59 + 0.155, 0.02, 0.47, 0.35, 0.014, 0x2860a8, "gloss", -HP, 3, 0.05); k.pill(L / 4 - 0.27, 0.59 + 0.1605, 0.02, 0.41, 0.29, 0.006, 0x1a3f73, "solid", -HP, 3, 0.035); for (let i = 0; i < 9; i++) baggie(k, L / 4 - 0.27 + (R(i) - 0.5) * 0.28, 0.59 + 0.165 + i * 0.002, 0.02 + (R(i + 9) - 0.5) * 0.17, R(i + 3) * 3, POWDER);
    k.box(L / 4 + 0.24, 0.59 + 0.004, 0.02, 0.32, 0.008, 0.2, 0x7a2f2f); for (const q of [-1, 1]) { k.box(L / 4 + 0.24 + q * 0.158, 0.59 + 0.055, 0.02, 0.004, 0.11, 0.2, 0x8a3535); k.box(L / 4 + 0.24, 0.59 + 0.055, 0.02 + q * 0.098, 0.32, 0.11, 0.004, 0x8a3535); } for (let i = 0; i < 4; i++) item(k, "cashstack", { n: 5 + (i % 2) * 2 }, L / 4 + 0.13 + i * 0.073, 0.6, 0.02);
    carton(k, L / 4 - 0.22, 0.11, 0.02, 0.46, 0.3, 0.36, 0.05); item(k, "melee", { name: "Bat" }, L / 4 + 0.24, 0.11, 0.05, HP);
  }, null);

  // a paper sack lying down: full in the middle, its sewn ends flat
  let SACK = null;
  function sack(k, x, y, z, ry, hex, band) {
    if (!SACK) { const g = new THREE.BoxGeometry(0.8, 0.13, 0.44, few() ? 5 : 9, 2, few() ? 4 : 7), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 0.4, w = p.getZ(i) / 0.22, f = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 5)), 0.6) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(w), 4)), 0.45); p.setY(i, p.getY(i) * (0.38 + 0.62 * f) + 0.002 * Math.sin(u * 9 + w * 5) * f); p.setZ(i, p.getZ(i) * (1 - 0.05 * Math.pow(Math.abs(u), 6))); } g.computeVertexNormals(); SACK = g; }
    k.push(SACK.clone(), hex, "solid", x, y + 0.062, z, 0, ry, 0); const c = Math.cos(ry), s = Math.sin(ry); k.box(x, y + 0.1295, z, 0.34, 0.0024, 0.16, band, "solid", 0, ry); k.box(x, y + 0.1312, z, 0.22, 0.0024, 0.035, 0xf0ead8, "solid", 0, ry); for (const e of [-1, 1]) k.box(x + e * 0.392 * c, y + 0.062, z - e * 0.392 * s, 0.005, 0.018, 0.4, 0xe9e2cf, "solid", 0, ry);
  }
  const palletload = kitOf(function (o) { return ["pallet", o.load || "boxes", (o.v || 0) & 1].join("|"); }, function (k, o) {
    const load = o.load || "boxes", v = (o.v || 0) & 1, R = dice(v + 11), g = CBZ.propModel && CBZ.propModel("pallet", { n: v }), T = 0.134; if (g) k.absorb(new THREE.Mesh(g, CBZ.propMaterial()), 0, 0, 0);
    if (load === "tvs") for (let i = 0; i < 4; i++) { const z = -0.33 + i * 0.2, x = (R(i) - 0.5) * 0.03, C = 0xe6e1d5, F = z + 0.0775; k.box(x, T + 0.36, z, 1.14, 0.72, 0.153, C); k.box(x, T + 0.42, F, 0.86, 0.48, 0.0016, 0x14181e, "gloss"); k.box(x - 0.15, T + 0.4, F + 0.001, 0.5, 0.4, 0.0016, 0x1f4f8c, "gloss"); k.box(x + 0.2, T + 0.46, F + 0.001, 0.38, 0.28, 0.0016, 0xd8803a, "gloss"); k.box(x - 0.4, T + 0.09, F, 0.2, 0.05, 0.0016, 0xc23a36); for (let j = 0; j < 3; j++) k.box(x + 0.2, T + 0.12 - j * 0.03, F, 0.36 - j * 0.07, 0.01, 0.0016, 0x3a3f46); k.box(x, T + 0.7205, z, 1.1, 0.0014, 0.05, 0xd9bd8a, "gloss"); for (const e of [-1, 1]) k.pill(x + e * 0.5706, T + 0.5, z, 0.09, 0.03, 0.0016, DK, "solid", 0, 3, 9, HP); }
    else if (load === "bales") { for (let l = 0; l < 6; l++) for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) { const edge = l === 5 || i === 0 || i === 6 || j === 0 || j === 3; if (!edge || (l === 5 && R(i * 4 + j) < 0.4)) continue; const x = -0.39 + i * 0.13, y = T + l * 0.0475, z = -0.3 + j * 0.2; if (l === 5 || few()) kilo(k, x, y, z, (R(i + j * 7 + l) - 0.5) * 0.04); else { k.box(x, y + 0.0225, z, 0.122, 0.045, 0.192, (i + j + l) % 3 ? 0xb99a62 : 0xcdb483, "gloss", 0, (R(i + j * 7 + l) - 0.5) * 0.04); } } k.box(0, T + 0.12, 0, 0.93, 0.238, 0.81, 0xdfe8ea, "glass"); for (const e of [-1, 1]) { k.box(e * 0.28, T + 0.145, 0, 0.016, 0.292, 0.824, DK, "gloss"); } }
    else if (load === "sacks") { for (let l = 0; l < 5; l++) for (let i = 0; i < 2; i++) { const cross = l & 1, a = (i - 0.5) * (cross ? 0.52 : 0.46); if (l === 4 && i && v) continue; if (cross) { for (const e of [-1, 1]) if (i === (e > 0 ? 1 : 0)) sack(k, a * 0.9, T + l * 0.118, (R(l + i) - 0.5) * 0.03, HP + (R(l * 3 + i) - 0.5) * 0.06, 0xc9b48a, 0x2f6f4a); } else sack(k, (R(l + i) - 0.5) * 0.04, T + l * 0.118, a, (R(l * 3 + i) - 0.5) * 0.06, 0xbfa97c, 0x2f6f4a); } }
    else { for (let l = 0; l < 2; l++) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { if (l && i && j && v) continue; carton(k, (i - 0.5) * 0.58 + (R(i + j * 2 + l * 4) - 0.5) * 0.02, T + l * 0.402, (j - 0.5) * 0.47 + (R(i + j + l * 5) - 0.5) * 0.015, 0.56, 0.4, 0.45, (R(i * 3 + j + l) - 0.5) * 0.03, [CARD, 0xa8834f, 0xb8925f][(i + j + l) % 3]); } if (v) carton(k, -0.2, T + 0.804, -0.1, 0.4, 0.26, 0.32, 0.3, 0xa8834f); }
  }, function (o) { return [[0, 0, 0, 1.2, { tvs: 0.86, bales: 0.42, sacks: 0.72 }[o.load] || 0.94, 1.0]]; });

  Object.assign(O, { thing: thing, palletload: palletload, trapcounter: trapcounter, foldseat: foldseat, counttable: counttable, sealtable: sealtable, bagtable: bagtable, gunbench: gunbench, cookbench: cookbench, wireshelf: wireshelf, gasbottles: gasbottles });
})();
