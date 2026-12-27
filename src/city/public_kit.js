/* ============================================================
   city/public_kit.js — what stands in the rooms the public goes into.

   One of each, added to CBZ.officeKit and stood the same way (stand / put in
   city/office_kit.js; B.kit in the fit-out; L.piece in city/civic_rooms.js):
   (box, x, y, z, fx, fz, o), the front to +z, y the floor unless it says so.

     nights out   djbooth (the DJ works at -z), pastack, headyoke / headlamp
                  (a moving light's two turning halves, hung from their pivots),
                  jukebox, dartboard (y its bull's eye)
     the optician examchair, lenshead, slitlamp, refractor, eyechart, lensbench,
                  fittingtable
     race day     trophycase, slicks, circuit, tote (y its foot)
     the station  departures (y its foot), routemap, newsrack
     the firehouse turnoutgear, hoserack, breathingsets
     offices      coatstand, bookstack, hamper, plant
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.officeKit) return;
  const O = CBZ.officeKit, stand = O.stand, PI = Math.PI;
  const few = function () { return !!CBZ.isMobileDevice; };
  const face = function (fx, fz) { return Math.atan2(fx, fz); };
  const lamp = function (hex) { return CBZ.screens ? CBZ.screens.lamp(hex) : hex; };
  const CH = 0xc8cdd2, DK = 0x15171a, BR = 0xb99a56;

  // a round picture off city/screens.js, facing +z before it is turned
  function disc(k, name, kind, r, x, y, z, rx, ry, rz) {
    const g = new THREE.CircleGeometry(r, few() ? 20 : 40); if (CBZ.screens) CBZ.screens.map(g.attributes.uv.array, name);
    k.push(g, 0xffffff, kind, x, y, z, rx, ry, rz);
  }
  // a loudspeaker's cone in its rubber ring, facing +z, flush at z
  function cone(k, x, y, z, r, sg) {
    k.lathe(x, y, z, [[0, -r * 0.18], [r * 0.24, -r * 0.2], [r * 0.3, -r * 0.34], [r * 0.8, -r * 0.02], [r * 0.86, r * 0.05], [r * 0.95, r * 0.03], [r, 0], [r * 1.08, 0.004], [r * 1.1, 0]].reverse(), 0x1d1f22, "gloss", sg, PI / 2);
    k.lathe(x, y, z, [[0, -r * 0.1], [r * 0.18, -r * 0.13], [r * 0.26, -r * 0.24]].reverse(), 0x3a3d42, "gloss", sg, PI / 2);
  }
  // n castors under a w x d base
  function castors(k, w, d, r) {
    for (const a of [-1, 1]) for (const b of [-1, 1]) { k.cyl(a * w, r, b * d, r, r, r * 0.7, 0x1a1b1d, "solid", 0, 0, PI / 2, few() ? 8 : 14); k.cyl(a * w, r, b * d, r * 0.45, r * 0.45, r * 0.74, 0x9aa0a6, "metal", 0, 0, PI / 2, 8); k.box(a * w, r * 1.9, b * d, r * 0.95, r * 0.35, r * 1.5, 0x9aa0a6, "metal"); }
  }
  function kitOf(key, make, solids) { return function (box, x, y, z, fx, fz, o) { o = o || {}; return !!stand(box, typeof key === "function" ? key(o) : key, function (k) { make(k, o); }, x, y, z, face(fx, fz), typeof solids === "function" ? solids(o) : solids || null); }; }

  // ---- NIGHTS OUT -----------------------------------------------------------
  const djbooth = kitOf("djbooth", function (k) {
    const m = few(), B = 0x141519, sg = m ? 16 : 32, e = m ? 0 : 0.006, T = 1.28;
    // the riser: carpet in an aluminium edge, a skirt, the step at its end
    k.box(0, 0.14, 0, 1.98, 0.28, 1.38, 0x0f1012); k.box(0, 0.29, 0, 1.95, 0.02, 1.35, 0x24262b); for (const s of [-1, 1]) { k.box(s * 0.99, 0.285, 0, 0.03, 0.035, 1.4, CH, "metal"); k.box(0, 0.285, s * 0.69, 2.0, 0.035, 0.03, CH, "metal"); }
    // the front: slats over a lit back, returned at the ends, under a thick top
    k.box(0, 0.78, 0.36, 1.9, 0.96, 0.05, B, "gloss"); for (const s of [-1, 1]) k.box(s * 0.94, 0.78, 0.16, 0.05, 0.96, 0.44, B, "gloss");
    const n = m ? 15 : 27; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, c = new THREE.Color(0x6a2bff).lerp(new THREE.Color(0x18c8ff), u); k.box(-0.93 + u * 1.86, 0.78, 0.388, 1.86 / n * 0.34, 0.9, 0.006, lamp(c.getHex()), "glow"); k.pill(-0.93 + u * 1.86 + 0.93 / n, 0.78, 0.406, 0.03, 0.94, 0.04, 0x202228, "gloss", 0, 2, 0.006); }
    k.pill(0, T - 0.02, 0.2, 1.98, 0.5, 0.045, 0x202227, "gloss", -PI / 2, 4, 0.04, 0, 0, e); k.box(0, T - 0.05, 0.452, 1.9, 0.008, 0.004, lamp(0x18c8ff), "glow");
    // from here on as the DJ sees it: +z toward him, +x his right
    k.frame(0, 0, 0.2, PI);
    for (const s of [-1, 1]) {
      const x = s * 0.36, z = 0.0;
      k.pill(x, T + 0.045, z, 0.33, 0.42, 0.08, 0x1b1d21, "gloss", -PI / 2, 3, 0.012, 0, 0, e); k.box(x, T + 0.0855, 0.0, 0.31, 0.002, 0.4, 0x26292e, "metal");
      k.lathe(x, T + 0.086, 0.03, [[0.112, 0], [0.112, 0.016], [0.106, 0.022], [0.086, 0.022], [0.082, 0.026], [0, 0.026]], 0x33373d, "metal", sg); k.torus(x, T + 0.09, 0.03, 0.115, 0.0035, lamp(s < 0 ? 0xff4a5a : 0x3aa0ff), "glow", PI / 2, 0, 0, null, sg);
      k.cyl(x, T + 0.113, 0.03, 0.034, 0.034, 0.003, lamp(0xdfe8f2), "glow", 0, 0, 0, m ? 12 : 20); k.cyl(x, T + 0.1135, 0.03, 0.028, 0.028, 0.004, 0x101216, "gloss", 0, 0, 0, m ? 12 : 20);
      k.pill(x, T + 0.115, -0.155, 0.27, 0.13, 0.016, 0x101216, "gloss", -0.95, 2, 0.008); k.box(x, T + 0.12, -0.148, 0.25, 0.112, 0.004, "decks", "screen", -0.95);
      for (const q of [[0.18, 0x2fd070], [0.135, 0xffa030]]) { k.cyl(x - 0.135, T + 0.09, q[0], 0.019, 0.019, 0.012, 0x0c0d0f, "gloss", 0, 0, 0, m ? 10 : 18); k.torus(x - 0.135, T + 0.095, q[0], 0.018, 0.0022, lamp(q[1]), "glow", PI / 2, 0, 0, null, m ? 10 : 18); }
      k.box(x + 0.142, T + 0.088, 0.1, 0.008, 0.003, 0.16, 0x0a0b0c); k.pill(x + 0.142, T + 0.097, 0.09 + s * 0.02, 0.022, 0.03, 0.014, CH, "metal", -PI / 2, 2, 0.004);
      for (let i = 0; i < (m ? 0 : 8); i++) k.box(x - 0.1 + i * 0.028, T + 0.088, -0.085, 0.018, 0.005, 0.01, i === 2 ? lamp(0xff5a3a) : 0x555b63, i === 2 ? "glow" : "gloss");
    }
    // the mixer between them: four channels of knobs, faders, meters, the crossfader
    k.pill(0, T + 0.045, 0.0, 0.33, 0.42, 0.08, 0x1b1d21, "gloss", -PI / 2, 3, 0.012, 0, 0, e);
    for (let i = 0; i < 4; i++) { const x = -0.105 + i * 0.07; for (let j = 0; j < 4; j++) { k.cyl(x, T + 0.096, -0.165 + j * 0.045, 0.009, 0.011, 0.02, 0x2c3036, "gloss", 0, 0, 0, m ? 6 : 10); if (!m) k.box(x, T + 0.1065, -0.17 + j * 0.045, 0.002, 0.001, 0.009, 0xf0f2f4); }
      k.box(x, T + 0.086, 0.085, 0.006, 0.003, 0.1, 0x08090a); k.pill(x, T + 0.095, 0.06 + ((i * 5) % 4) * 0.018, 0.02, 0.012, 0.016, 0xe6e9ec, "gloss", -PI / 2, 1, 0.003); for (let j = 0; j < (m ? 3 : 7); j++) k.box(x + 0.022, T + 0.087, 0.12 - j * 0.014, 0.006, 0.002, 0.009, lamp(j > 5 ? 0xff4030 : j > 4 ? 0xffc030 : 0x30d060), "glow"); }
    k.box(0, T + 0.086, 0.175, 0.1, 0.003, 0.006, 0x08090a); k.pill(-0.02, T + 0.095, 0.175, 0.012, 0.026, 0.016, 0xe6e9ec, "gloss", -PI / 2, 1, 0.003);
    // the laptop on its stand behind the mixer, headphones over a deck's corner, the two monitors on their stands
    for (const s of [-1, 1]) k.tube([[s * 0.11, T, -0.2], [s * 0.11, T + 0.2, -0.16], [s * 0.11, T + 0.215, 0.0]], 0.007, CH, "metal", 8, 6);
    k.pill(0, T + 0.226, -0.09, 0.31, 0.21, 0.014, 0xaeb3b9, "metal", -PI / 2 + 0.12, 3, 0.01); k.box(0, T + 0.2345, -0.1, 0.27, 0.002, 0.1, 0x2a2d32, "solid", 0.12); k.pill(0, T + 0.335, -0.232, 0.31, 0.205, 0.008, 0xaeb3b9, "metal", -0.3, 3, 0.01); k.box(0, T + 0.336, -0.2265, 0.295, 0.185, 0.002, "decks", "screen", -0.3);
    k.tube([[0.44, T + 0.1, 0.2], [0.4, T + 0.13, 0.12], [0.44, T + 0.12, 0.06], [0.52, T + 0.13, 0.06], [0.56, T + 0.13, 0.12], [0.55, T + 0.03, 0.2]], 0.009, 0x222429, "gloss", 16, 6); for (const q of [[0.44, 0.085], [0.55, 0.03]]) k.lathe(q[0], T + q[1], 0.2, [[0, 0], [0.04, 0.002], [0.044, 0.014], [0.036, 0.034], [0, 0.036]], 0x222429, "gloss", m ? 10 : 18, 0.3);
    for (const s of [-1, 1]) { k.pill(s * 0.8, T + 0.2, 0.0, 0.2, 0.32, 0.22, 0x17181b, "gloss", 0, 3, 0.012, -s * 0.35, 0, e); k.frame(-s * 0.8, 0, 0.2, PI - s * 0.35); cone(k, 0, T + 0.14, 0.112, 0.068, m ? 12 : 24); cone(k, 0, T + 0.285, 0.112, 0.026, m ? 10 : 16); k.box(0.07, T + 0.06, 0.1115, 0.008, 0.008, 0.002, lamp(0x3aa0ff), "glow"); k.frame(0, 0, 0.2, PI); }
    k.frame(0, 0, 0, 0);
  });
  const pastack = kitOf("pastack", function (k) {
    const m = few(), B = 0x17181b, sg = m ? 16 : 30, e = m ? 0 : 0.01;
    k.pill(0, 0.31, 0, 0.6, 0.56, 0.6, B, "gloss", 0, 3, 0.02, 0, 0, e); cone(k, 0, 0.31, 0.302, 0.22, sg); for (const s of [-1, 1]) for (const t of [-1, 1]) { k.box(s * 0.25, t < 0 ? 0.015 : 0.31 + t * 0.24, t < 0 ? 0.2 : 0.303, 0.05, t < 0 ? 0.03 : 0.012, t < 0 ? 0.05 : 0.006, t < 0 ? 0x0b0c0d : CH, t < 0 ? "solid" : "metal"); if (t < 0) k.box(s * 0.25, 0.015, -0.2, 0.05, 0.03, 0.05, 0x0b0c0d); }
    // the top box is narrower behind, like every one of its kind: two twelves and the horn
    k.box(0, 0.6, 0, 0.36, 0.02, 0.36, 0x0b0c0d); k.push(new THREE.CylinderGeometry(0.3, 0.3, 0.86, 4, 1), 0x0e0f11, "solid", 0, 1.04, -0.06, 0, PI / 4, 0, 0.92, 1, 0.7);
    k.pill(0, 1.04, 0.05, 0.44, 0.88, 0.3, B, "gloss", 0, 3, 0.02, 0, 0, e); cone(k, 0, 0.8, 0.202, 0.135, sg); cone(k, 0, 1.12, 0.202, 0.135, sg);
    k.pill(0, 1.36, 0.202, 0.3, 0.17, 0.01, 0x0b0c0d, "gloss", 0, 3, 0.02); k.push(new THREE.CylinderGeometry(0.12, 0.03, 0.09, 4, 1, true), 0x2a2d32, "gloss", 0, 1.36, 0.16, PI / 2, 0, 0, 1, 1, 0.6); k.box(0, 1.36, 0.205, 0.012, 0.07, 0.004, 0x3a3e44, "gloss");
    for (const s of [-1, 1]) k.tube([[s * 0.222, 1.0, 0.0], [s * 0.245, 1.02, 0.0], [s * 0.245, 1.12, 0.0], [s * 0.222, 1.14, 0.0]], 0.009, 0x2f3338, "gloss", 8, 6); k.box(0.15, 0.67, 0.2025, 0.07, 0.02, 0.003, CH, "metal");
  }, [[0, 0, 0, 0.6, 1.5, 0.6]]);

  /* A MOVING LIGHT hangs from its base: the yoke turns about y (o.h its drop
     to the tilt pivot), the lamp head about x in the yoke. The lens and the
     beam are the caller's: they change colour. */
  const headyoke = kitOf(function (o) { return "headyoke" + (o.h || 0.175); }, function (k, o) {
    const h = o.h || 0.175, B = 0x1b1d21, m = few(), sg = m ? 12 : 22;
    k.lathe(0, 0, 0, [[0.075, 0.0], [0.085, -0.008], [0.085, -0.022], [0.07, -0.03]].reverse(), B, "gloss", sg); k.pill(0, -0.034, 0, 0.27, 0.09, 0.024, B, "gloss", -PI / 2, 5, 0.04);
    for (const s of [-1, 1]) { k.pill(s * 0.125, -h / 2 - 0.022, 0, 0.09, h + 0.07, 0.024, B, "gloss", 0, 5, 0.04, PI / 2, 0, m ? 0 : 0.004); k.cyl(s * 0.139, -h, 0, 0.026, 0.026, 0.006, 0x3a3e44, "metal", 0, 0, PI / 2, sg); }
  });
  const headlamp = kitOf(function (o) { return "headlamp" + (o.h || 0.24); }, function (k, o) {
    const h = o.h || 0.24, B = 0x1b1d21, m = few(), sg = m ? 12 : 24;
    k.lathe(0, 0, 0, [[0, h * 0.5], [0.05, h * 0.49], [0.075, h * 0.42], [0.086, h * 0.2], [0.09, -h * 0.3], [0.094, -h * 0.34], [0.094, -h * 0.5], [0.08, -h * 0.5], [0.07, -h * 0.44]].reverse(), B, "gloss", sg);
    for (let i = 0; i < (m ? 2 : 4); i++) k.lathe(0, h * (0.34 - i * 0.07), 0, [[0.08, 0], [0.0885, 0.002], [0.0885, 0.006], [0.08, 0.008]].reverse(), 0x0a0b0c, "gloss", sg); k.box(0, h * 0.02, 0.0885, 0.05, 0.03, 0.004, 0x8a9098, "metal");
  });

  const jukebox = kitOf("jukebox", function (k) {
    const m = few(), WD = 0x5a2c1a, sg = m ? 8 : 16, e = m ? 0 : 0.008, HW = 0.41, SP = 1.06;
    const arch = function (r, y0, z) { const p = [[-r, y0, z], [-r, SP - 0.2, z]]; for (let i = 0; i <= sg; i++) { const a = PI - i / sg * PI; p.push([Math.cos(a) * r, SP + Math.sin(a) * r, z]); } p.push([r, SP - 0.2, z], [r, y0, z]); return p; };
    // the cabinet: a round-headed box, deeper at its foot
    k.pill(0, 0.05, 0.3, 0.84, 0.56, 0.1, 0x20140e, "gloss", -PI / 2, 4, 0.04); k.pill(0, 0.785, 0.28, HW * 2, 1.38, 0.5, WD, "gloss", 0, sg, HW, 0, 0, e); k.box(0, 0.35, 0.28, HW * 2, 0.5, 0.5, WD, "gloss");
    // lit tubes round the arch between chrome, amber into red into green
    for (const q of [[0.365, 0.12, 0xffb040, 0.03], [0.3, 0.7, 0xff5a3a, 0.022]]) { k.tube(arch(q[0], q[1], 0.545), q[3], lamp(q[2]), "glow", m ? 26 : 56, m ? 6 : 10); }
    for (const q of [[0.402, 0.1, 0.008], [0.328, 0.12, 0.007], [0.272, 0.7, 0.006]]) k.tube(arch(q[0], q[1], 0.545), q[2], CH, "metal", m ? 26 : 56, 6);
    for (const s of [-1, 1]) for (const y of [0.3, 0.62, 0.95]) k.pill(s * 0.365, y, 0.56, 0.085, 0.035, 0.05, CH, "metal", 0, 3, 0.012);
    // the window: a row of records behind it, one on the turntable, the arm
    k.push((function () { const q = new THREE.CircleGeometry(0.262, m ? 12 : 24, 0, PI); return q; })(), lamp(0x5a1626), "glow", 0, SP, 0.533); k.box(0, 0.965, 0.533, 0.524, 0.19, 0.002, lamp(0x5a1626), "glow");
    for (let i = 0; i < (m ? 5 : 11); i++) k.cyl(-0.2 + i * (m ? 0.1 : 0.04), SP - 0.03, 0.5, 0.082, 0.082, 0.006, i % 3 ? 0x101012 : 0x1c1c20, "gloss", 0, 0, PI / 2 + 0.05, m ? 14 : 24);
    k.push(new THREE.CylinderGeometry(0.095, 0.095, 0.004, m ? 16 : 32), 0x0d0d0f, "gloss", 0, SP + 0.135, 0.545, 1.25); k.push(new THREE.CylinderGeometry(0.032, 0.032, 0.005, 16), 0xd8b02a, "gloss", 0, SP + 0.1355, 0.546, 1.25); k.tube([[0.15, SP + 0.06, 0.55], [0.15, SP + 0.16, 0.56], [0.06, SP + 0.15, 0.565]], 0.005, CH, "metal", 10, 6);
    // the title strips on their slope, a row of keys, the coin slot
    k.box(0, 0.79, 0.565, 0.62, 0.17, 0.05, 0x241612, "gloss", -0.35); k.box(0, 0.794, 0.595, 0.58, 0.145, 0.006, "titles", "screen", -0.35); k.box(0, 0.703, 0.62, 0.62, 0.018, 0.02, CH, "metal"); for (let i = 0; i < (m ? 8 : 16); i++) k.pill(-0.27 + i * 0.54 / (m ? 7 : 15), 0.68, 0.607, m ? 0.05 : 0.026, 0.022, 0.02, i % 8 === 7 ? 0xc22a22 : 0xf2ead2, "gloss", -0.2, 2, 0.005);
    // the grille below: cloth, a chrome sunburst, the kick plate
    k.pill(0, 0.4, 0.533, 0.56, 0.48, 0.012, 0x6a1f1c, "solid", 0, 4, 0.05); const n = m ? 7 : 13; for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * 1.9, L = Math.min(0.42, 0.25 / Math.max(0.2, Math.abs(Math.sin(a)))); k.box(Math.sin(a) * L / 2, 0.185 + Math.cos(a) * L / 2, 0.547, 0.01, L, 0.01, CH, "metal", 0, 0, -a); }
    k.lathe(0, 0.185, 0.54, [[0.075, 0], [0.07, 0.014], [0.04, 0.02], [0.034, 0.03], [0, 0.034]], CH, "metal", m ? 14 : 28, PI / 2); k.tube([[-0.29, 0.15, 0.545], [-0.29, 0.63, 0.545], [0.29, 0.63, 0.545], [0.29, 0.15, 0.545]], 0.007, CH, "metal", 4 * 7, 6); k.box(0.245, 0.655, 0.552, 0.05, 0.02, 0.012, CH, "metal");
  }, [[0, 0.3, 0, 0.84, 1.45, 0.6]]);
  const dartboard = kitOf("dartboard", function (k) {
    const m = few(), sg = m ? 20 : 40;
    k.lathe(0, 0, 0, [[0.345, 0], [0.345, 0.026], [0.335, 0.036], [0.242, 0.036], [0.238, 0.03], [0.238, 0]], 0x1c1d1f, "solid", sg, PI / 2);      // the rubber surround
    k.push(new THREE.CircleGeometry(0.3, sg), 0x0e0f10, "solid", 0, 0, 0.006); k.cyl(0, 0, 0.022, 0.2285, 0.2285, 0.04, 0x141414, "solid", PI / 2, 0, 0, sg); disc(k, "dart", "print", 0.2285, 0, 0, 0.0425); k.torus(0, 0, 0.045, 0.2265, 0.0022, CH, "metal", 0, 0, 0, null, sg); k.torus(0, 0, 0.0445, 0.17, 0.0012, CH, "metal", 0, 0, 0, null, sg);
    // three darts: one in the twenty, one just out of the bull, one in the wire of the five
    for (const q of [[0.008, 0.103, 0.06, 0.02], [0.02, -0.014, -0.08, 0.05], [-0.052, 0.128, 0.03, -0.12]]) {
      const g = function (r0, r1, a, b, c, kind) { const y = new THREE.CylinderGeometry(r1, r0, b - a, 8); y.translate(0, (a + b) / 2, 0); k.push(y, c, kind, q[0], q[1], 0.043, PI / 2 + q[2], 0, q[3]); };
      g(0.0008, 0.0012, 0, 0.026, CH, "metal"); g(0.0028, 0.0036, 0.026, 0.05, 0xb99a56, "metal"); g(0.0036, 0.003, 0.05, 0.078, 0xb99a56, "metal"); g(0.002, 0.002, 0.078, 0.112, 0x17181a, "gloss");
      for (const t of [0, PI / 2]) { const f = new THREE.BoxGeometry(0.034, 0.036, 0.0008); f.rotateY(t); f.translate(0, 0.125, 0); k.push(f, 0xc22a22, "gloss", q[0], q[1], 0.043, PI / 2 + q[2], 0, q[3]); }
    }
  });

  // ---- THE OPTICIAN -----------------------------------------------------------
  const examchair = kitOf("examchair", function (k) {
    const m = few(), P = 0x2c3a4d, W = 0xe6e9eb, sg = m ? 16 : 30, e = m ? 0 : 0.014;
    k.lathe(0, 0, 0, [[0.31, 0], [0.31, 0.03], [0.29, 0.045], [0.14, 0.06], [0.1, 0.075], [0.095, 0.24], [0.075, 0.245], [0.075, 0.42], [0, 0.42]], W, "gloss", sg); k.box(0, 0.4, 0, 0.4, 0.04, 0.44, W, "gloss");
    const f = m ? 0 : 0.026, pad = function (y, z, w, h, d, rx) { k.pill(0, y, z, w, h, d, P, "gloss", rx, 6, 0.09, 0, 0, f); k.pill(0, y, z, w - 0.1, h - 0.1, d + 0.012, P, "gloss", rx, 5, 0.06, 0, 0, m ? 0 : 0.006); };
    pad(0.49, 0.02, 0.55, 0.56, 0.12, -PI / 2 - 0.03); pad(0.855, -0.335, 0.5, 0.66, 0.11, -0.27);
    k.pill(0, 1.24, -0.4, 0.27, 0.17, 0.09, P, "gloss", -0.25, 5, 0.05, 0, 0, e); for (const s of [-1, 1]) k.cyl(s * 0.06, 1.14, -0.43, 0.007, 0.007, 0.12, CH, "metal", -0.25, 0, 0, 8); k.prof([[-0.29, 0.5], [-0.33, 0.5], [-0.5, 1.12], [-0.46, 1.13]], -0.2, 0.2, W, "gloss", 0);
    for (const s of [-1, 1]) { k.tube([[s * 0.285, 0.46, -0.2], [s * 0.32, 0.56, -0.2], [s * 0.32, 0.68, -0.16], [s * 0.32, 0.7, -0.08], [s * 0.32, 0.7, 0.16]], 0.016, W, "gloss", 14, 8); k.pill(s * 0.32, 0.722, 0.02, 0.07, 0.36, 0.035, P, "gloss", -PI / 2, 4, 0.03, 0, 0, m ? 0 : 0.008); }
    k.prof([[0.24, 0.42], [0.31, 0.42], [0.46, 0.16], [0.42, 0.14]], -0.16, 0.16, W, "gloss", 0); k.pill(0, 0.15, 0.52, 0.36, 0.26, 0.03, 0x34383e, "gloss", -PI / 2 - 0.12, 4, 0.03); for (let i = 0; i < 5; i++) k.box(0, 0.168 + (i - 2) * 0.0055, 0.52 - (i - 2) * 0.045, 0.3, 0.006, 0.012, 0x17191c, "solid", -0.12);
  }, [[0, -0.05, 0, 0.62, 0.6, 0.72]]);
  // the refracting unit: a column with its console, the lens head on a sprung arm out over the chair (o.reach to its right)
  const lenshead = kitOf(function (o) { return "lenshead" + (o.reach || 0.9); }, function (k, o) {
    const m = few(), W = 0xe6e9eb, D = 0x24272b, sg = m ? 14 : 26, R = o.reach || 0.9, e = m ? 0 : 0.01;
    k.pill(0, 0.035, 0, 0.5, 0.5, 0.07, W, "gloss", -PI / 2, 5, 0.08, 0, 0, e); k.pill(0, 0.62, -0.06, 0.24, 1.14, 0.22, W, "gloss", 0, 4, 0.05, 0, 0, e); k.pill(0, 0.97, 0.13, 0.34, 0.3, 0.05, W, "gloss", -PI / 2 + 0.3, 4, 0.04, 0, 0, e); k.box(0, 1.004, 0.14, 0.26, 0.17, 0.004, "refract", "screen", -PI / 2 + 0.3);
    for (let i = 0; i < 3; i++) { k.cyl(-0.08 + i * 0.08, 0.72, 0.058, 0.018, 0.016, 0.06, D, "gloss", PI / 2, 0, 0, 12); k.cyl(-0.08 + i * 0.08, 0.72, 0.105, 0.022, 0.014, 0.05, 0x3a3e44, "gloss", PI / 2, 0, 0, 12); }
    k.cyl(0, 1.42, -0.06, 0.035, 0.04, 0.5, W, "gloss", 0, 0, 0, sg); k.lathe(0, 1.62, -0.06, [[0.05, 0], [0.056, 0.02], [0.056, 0.08], [0.04, 0.1], [0, 0.1]], W, "gloss", sg);
    k.tube([[0, 1.66, -0.06], [R * 0.3, 1.7, -0.04], [R * 0.75, 1.68, -0.01], [R, 1.6, 0], [R, 1.44, 0]], 0.024, W, "gloss", 24, m ? 8 : 14); k.cyl(R, 1.42, 0, 0.03, 0.03, 0.05, D, "gloss", 0, 0, 0, sg); k.pill(R, 1.385, 0, 0.3, 0.028, 0.045, W, "gloss", 0, 3, 0.012);
    // the two lens turrets: a pear each, dials at the temple, an eyepiece, the cross cylinder folded out
    for (const s of [-1, 1]) {
      const x = R + s * 0.075;
      k.lathe(x, 1.27, -0.025, [[0.086, 0], [0.09, 0.008], [0.09, 0.044], [0.084, 0.052], [0.02, 0.052], [0.018, 0.046]], D, "gloss", sg, PI / 2); k.lathe(x + s * 0.045, 1.33, -0.02, [[0.062, 0], [0.066, 0.006], [0.066, 0.036], [0.06, 0.042], [0, 0.042]], D, "gloss", sg, PI / 2);
      k.lathe(x, 1.27, -0.028, [[0.026, -0.012], [0.026, 0.0]], 0x0a0b0c, "gloss", sg, PI / 2); k.push(new THREE.CircleGeometry(0.018, 16), 0x8fc4d8, "gloss", x, 1.27, 0.023); k.torus(x, 1.27, 0.028, 0.02, 0.0035, CH, "metal", 0, 0, 0, null, sg);
      k.cyl(x + s * 0.1, 1.31, 0.0, 0.026, 0.026, 0.03, 0x3a3e44, "gloss", 0, 0, PI / 2, sg); k.cyl(x + s * 0.045, 1.345, 0.028, 0.02, 0.02, 0.014, 0x3a3e44, "gloss", PI / 2, 0, 0, sg); for (let i = 0; i < (m ? 0 : 12); i++) { const a = i * PI / 6; k.box(x + Math.cos(a) * 0.074, 1.27 + Math.sin(a) * 0.074, 0.0282, 0.003, 0.009, 0.001, 0xe8eaec, "solid", 0, 0, a + PI / 2); }
      k.tube([[x, 1.19, 0.02], [x + s * 0.02, 1.155, 0.03], [x + s * 0.02, 1.135, 0.03]], 0.004, CH, "metal", 6, 6); k.torus(x + s * 0.02, 1.115, 0.03, 0.02, 0.003, CH, "metal", 0, 0, 0, null, 16);
    }
    k.pill(R, 1.35, -0.035, 0.09, 0.03, 0.02, 0x3a3e44, "gloss", 0, 3, 0.012);
  }, [[0, 0, 0, 0.5, 1.7, 0.4]]);
  // an instrument's table: a T foot, a lifting column, the top; the patient at +z puts his chin on the rest
  function eyetable(k, sg, m) {
    k.pill(0, 0.03, -0.12, 0.1, 0.52, 0.05, 0xd4d8db, "gloss", -PI / 2, 4, 0.04); k.pill(0, 0.03, 0.02, 0.56, 0.1, 0.05, 0xd4d8db, "gloss", -PI / 2, 4, 0.04); k.cyl(0, 0.25, 0, 0.04, 0.045, 0.42, 0xd4d8db, "gloss", 0, 0, 0, sg); k.cyl(0, 0.56, 0, 0.03, 0.03, 0.24, CH, "metal", 0, 0, 0, sg); k.pill(0, 0.71, 0, 0.88, 0.48, 0.03, 0xeceeee, "gloss", -PI / 2, 5, 0.06, 0, 0, m ? 0 : 0.006);
    for (const s of [-1, 1]) k.tube([[s * 0.15, 0.725, 0.17], [s * 0.15, 1.17, 0.17]], 0.008, CH, "metal", 1, 10); k.box(0, 0.74, 0.17, 0.34, 0.016, 0.03, D0, "gloss"); k.pill(0, 0.885, 0.175, 0.1, 0.055, 0.02, 0xf2f3f3, "gloss", -PI / 2, 5, 0.025); k.box(0, 0.868, 0.17, 0.3, 0.014, 0.014, CH, "metal"); k.tube([[-0.15, 1.13, 0.17], [-0.08, 1.135, 0.14], [0.08, 1.135, 0.14], [0.15, 1.13, 0.17]], 0.011, D0, "gloss", 12, 8);
  }
  const D0 = 0x24272b;
  const slitlamp = kitOf("slitlamp", function (k) {
    const m = few(), sg = m ? 12 : 22, W = 0xe6e9eb; eyetable(k, sg, m);
    k.box(0, 0.738, -0.06, 0.36, 0.022, 0.26, D0, "gloss"); for (const s of [-1, 1]) k.cyl(s * 0.15, 0.752, -0.06, 0.008, 0.008, 0.26, CH, "metal", PI / 2, 0, 0, 8); k.pill(0, 0.768, -0.07, 0.24, 0.17, 0.034, W, "gloss", -PI / 2, 4, 0.03); k.lathe(0.02, 0.78, -0.18, [[0.02, 0], [0.012, 0.02], [0.012, 0.07], [0.018, 0.085], [0.018, 0.12], [0, 0.125]], D0, "gloss", sg);
    k.cyl(0, 0.83, -0.05, 0.022, 0.026, 0.1, CH, "metal", 0, 0, 0, sg);
    // the lamp's arm rising at one side, its mirror before the eye; the microscope at the other
    k.pill(0.03, 0.88, -0.05, 0.12, 0.05, 0.03, W, "gloss", 0, 3, 0.012); k.cyl(0.085, 0.98, -0.0, 0.019, 0.022, 0.24, W, "gloss", 0, 0, 0, sg); k.lathe(0.085, 1.1, 0, [[0.019, 0], [0.036, 0.01], [0.038, 0.085], [0.03, 0.1], [0.018, 0.105], [0, 0.105]], D0, "gloss", sg); k.box(0.085, 1.0, 0.028, 0.026, 0.05, 0.016, 0xbcd6e0, "metal", -0.6); k.cyl(0.085, 0.93, 0, 0.034, 0.034, 0.016, D0, "gloss", 0, 0, 0, sg);
    k.tube([[0, 0.88, -0.06], [0, 0.88, -0.12], [0, 0.94, -0.14]], 0.018, W, "gloss", 8, 10); k.pill(0, 1.0, -0.135, 0.09, 0.1, 0.13, W, "gloss", 0, 4, 0.025, 0, 0, m ? 0 : 0.008); k.cyl(0, 1.0, -0.055, 0.026, 0.03, 0.05, D0, "gloss", PI / 2, 0, 0, sg); k.cyl(0, 1.0, -0.028, 0.02, 0.02, 0.004, 0x7fb0c4, "gloss", PI / 2, 0, 0, sg); k.cyl(0.055, 1.0, -0.135, 0.022, 0.022, 0.03, D0, "gloss", 0, 0, PI / 2, sg);
    for (const s of [-1, 1]) k.lathe(s * 0.031, 1.01, -0.195, [[0.015, 0], [0.015, 0.05], [0.021, 0.055], [0.021, 0.085], [0.015, 0.09], [0, 0.088]], D0, "gloss", sg, -PI / 2 - 0.1);
  }, [[0, 0, 0, 0.86, 0.74, 0.5]]);
  const refractor = kitOf("refractor", function (k) {
    const m = few(), sg = m ? 14 : 24, W = 0xe6e9eb, e = m ? 0 : 0.012; eyetable(k, sg, m);
    k.pill(0, 0.755, -0.08, 0.3, 0.3, 0.05, D0, "gloss", -PI / 2, 4, 0.03, 0, 0, e); k.prof([[-0.2, 0.79], [0.04, 0.79], [0.06, 0.84], [0.06, 1.08], [0.03, 1.13], [-0.1, 1.15], [-0.2, 1.06]], -0.13, 0.13, W, "gloss", e);
    k.lathe(0, 1.0, 0.055, [[0.05, 0], [0.05, 0.012], [0.042, 0.018], [0.03, 0.008], [0, 0.006]], D0, "gloss", sg, PI / 2); k.push(new THREE.CircleGeometry(0.02, 16), lamp(0x2a6a8a), "glow", 0, 1.0, 0.0665);
    k.pill(0, 1.1, -0.21, 0.24, 0.17, 0.02, D0, "gloss", 0.25, 3, 0.012, PI); k.box(0, 1.1028, -0.2212, 0.21, 0.14, 0.004, "refract", "screen", 0.25, PI); k.lathe(0, 0.78, -0.24, [[0.018, 0], [0.011, 0.02], [0.011, 0.06], [0.017, 0.075], [0.017, 0.1], [0, 0.105]], D0, "gloss", sg);
  }, [[0, 0, 0, 0.86, 0.74, 0.5]]);
  // y the chart's middle, its back on the wall
  const eyechart = kitOf("eyechart", function (k) { k.pill(0, 0, 0.03, 0.5, 0.86, 0.06, 0x2a2d31, "gloss", 0, 4, 0.03, 0, 0, few() ? 0 : 0.006); k.box(0, 0, 0.0625, 0.44, 0.8, 0.004, "eyechart", "screen"); });
  const fittingtable = kitOf("fittingtable", function (k) {
    const m = few(), WD = 0xb98a5a, sg = m ? 16 : 30, e = m ? 0 : 0.006;
    k.pill(0, 0.735, 0, 1.1, 0.6, 0.032, WD, "gloss", -PI / 2, 5, 0.06, 0, 0, e); k.box(0, 0.7, 0, 0.96, 0.04, 0.44, 0x4a4f55, "metal"); for (const s of [-1, 1]) for (const t of [-1, 1]) k.tube([[s * 0.42, 0.71, t * 0.18], [s * 0.49, 0.01, t * 0.25]], 0.016, 0x4a4f55, "metal", 1, 10);
    k.lathe(0.32, 0.752, 0, [[0.085, 0], [0.085, 0.008], [0.03, 0.014], [0.008, 0.022], [0.008, 0.12]], CH, "metal", sg); k.torus(0.32, 1.0, 0, 0.13, 0.008, CH, "metal", -0.12, 0, 0, null, sg); for (const s of [0, 1]) k.push(new THREE.CircleGeometry(0.126, sg), 0xc6d6dc, "metal", 0.32, 1.0, s ? -0.004 : 0.004, s ? 0.12 : -0.12, s * PI);
    // a lined tray of frames
    k.pill(-0.24, 0.758, 0.02, 0.44, 0.28, 0.014, 0x2a2d31, "gloss", -PI / 2, 4, 0.02); k.box(-0.24, 0.766, 0.02, 0.41, 0.003, 0.25, 0x5a2a34); for (let i = 0; i < 4; i++) spectacles(k, -0.34 + (i % 2) * 0.2, 0.774, -0.03 + ((i / 2) | 0) * 0.11, [0x17181a, 0x6b3f2a, 0x1b2a44, 0xb99a56][i], m);
  }, [[0, 0, 0, 1.1, 0.75, 0.6]]);
  function spectacles(k, x, y, z, c, m) {
    for (const s of [-1, 1]) { k.push(new THREE.TorusGeometry(0.023, 0.0022, m ? 4 : 6, m ? 10 : 18), c, "gloss", x + s * 0.032, y + 0.012, z, -0.5, 0, 0, 1.12, 0.86, 1); k.tube([[x + s * 0.06, y + 0.018, z - 0.004], [x + s * 0.062, y + 0.006, z - 0.05], [x + s * 0.058, y, z - 0.075]], 0.0018, c, "gloss", 6, 4); }
    k.tube([[x - 0.008, y + 0.016, z - 0.002], [x, y + 0.02, z - 0.003], [x + 0.008, y + 0.016, z - 0.002]], 0.002, c, "gloss", 4, 5);
  }
  // the lens workshop's machines on a worktop `y`: the edger with its lid, the lens meter (o.at apart), its back to the wall
  const lensbench = kitOf("lensbench", function (k) {
    const m = few(), sg = m ? 12 : 22, W = 0xe6e9eb, e = m ? 0 : 0.012;
    k.prof([[0.02, 0.01], [0.5, 0.01], [0.52, 0.06], [0.5, 0.16], [0.34, 0.34], [0.28, 0.4], [0.06, 0.42], [0.02, 0.38]], -0.3, 0.3, W, "gloss", e); k.pill(-0.09, 0.27, 0.432, 0.32, 0.2, 0.012, 0x1a2a32, "gloss", -0.72, 4, 0.03); k.box(-0.09, 0.2, 0.505, 0.14, 0.014, 0.016, D0, "gloss"); k.box(0.19, 0.27, 0.425, 0.13, 0.1, 0.006, "refract", "screen", -0.72); for (let i = 0; i < 4; i++) k.cyl(0.14 + i * 0.034, 0.095, 0.514, 0.011, 0.011, 0.01, [0x2fae5a, 0x8a9098, 0x8a9098, 0xc22a22][i], "gloss", PI / 2, 0, 0, 12);
    k.prof([[0.08, 0], [0.42, 0], [0.42, 0.03], [0.2, 0.05], [0.18, 0.34], [0.08, 0.34]], 0.72, 0.88, W, "gloss", e); k.pill(0.8, 0.3, 0.27, 0.1, 0.09, 0.26, W, "gloss", 0, 4, 0.03, 0, 0, e); k.lathe(0.8, 0.31, 0.12, [[0.02, 0], [0.02, 0.06], [0.03, 0.065], [0.03, 0.1], [0, 0.1]], D0, "gloss", sg, -PI / 2 - 0.4); k.cyl(0.8, 0.24, 0.38, 0.012, 0.018, 0.05, D0, "gloss", 0, 0, 0, sg); k.cyl(0.8, 0.13, 0.36, 0.035, 0.035, 0.012, D0, "gloss", 0, 0, 0, sg); k.cyl(0.87, 0.26, 0.24, 0.032, 0.032, 0.03, D0, "gloss", 0, 0, PI / 2, sg);
  });

  // ---- RACE DAY ---------------------------------------------------------------
  // a loving cup `s` high on a dark plinth
  function cup(k, x, y, z, s, c, sg) {
    k.lathe(x, y, z, [[0.2, 0], [0.2, 0.05], [0.17, 0.07], [0.16, 0.2], [0.17, 0.22], [0, 0.22]].map(function (p) { return [p[0] * s, p[1] * s]; }), 0x15120f, "gloss", sg); k.box(x, y + 0.13 * s, z + 0.165 * s, 0.14 * s, 0.06 * s, 0.004, c, "metal");
    k.lathe(x, y, z, [[0.12, 0.22], [0.12, 0.24], [0.05, 0.28], [0.035, 0.36], [0.055, 0.39], [0.035, 0.42], [0.06, 0.45], [0.17, 0.56], [0.2, 0.72], [0.19, 0.84], [0.215, 0.88], [0.205, 0.88], [0.18, 0.84], [0.17, 0.6], [0, 0.5]].map(function (p) { return [p[0] * s, p[1] * s]; }), c, "metal", sg);
    for (const e of [-1, 1]) k.tube([[0.185, 0.8], [0.27, 0.86], [0.31, 0.76], [0.26, 0.62], [0.15, 0.55]].map(function (p) { return [x + e * p[0] * s, y + p[1] * s, z]; }), 0.014 * s, c, "metal", few() ? 7 : 14, few() ? 4 : 7);
  }
  const trophycase = kitOf("trophycase", function (k) {
    const m = few(), sg = m ? 12 : 26, D = 0x1c1e22, e = m ? 0 : 0.006, G = 0xe0b53a, S = 0xd4d8dc, B = 0xb87a3a;
    k.box(0, 0.04, 0, 1.62, 0.08, 0.56, 0x0c0d0f); k.pill(0, 0.37, 0, 1.72, 0.58, 0.62, D, "gloss", 0, 2, 0.01, 0, 0, e); k.box(0, 0.665, 0, 1.68, 0.012, 0.58, 0x5a1f28); for (const s of [-1, 1]) k.pill(s * 0.42, 0.37, 0.312, 0.78, 0.5, 0.014, 0x2a2d32, "gloss", 0, 2, 0.008); k.cyl(0, 0.4, 0.324, 0.012, 0.012, 0.02, BR, "metal", PI / 2, 0, 0, 12);
    k.pill(0, 2.07, 0, 1.72, 0.1, 0.62, D, "gloss", 0, 2, 0.01, 0, 0, e); for (const s of [-1, 1]) for (const t of [-1, 1]) k.box(s * 0.845, 1.35, t * 0.295, 0.018, 1.36, 0.018, BR, "metal"); for (const t of [-1, 1]) k.box(0, 2.005, t * 0.2, 1.5, 0.012, 0.03, lamp(0xfff0c8), "glow");
    for (const y of [1.2, 1.63]) k.box(0, y, 0, 1.64, 0.01, 0.5, 0xdceef0, "glass"); for (const t of [-1, 1]) k.box(0, 1.34, t * 0.297, 1.67, 1.32, 0.006, 0xdceef0, "glass"); for (const s of [-1, 1]) k.box(s * 0.847, 1.34, 0, 0.006, 1.32, 0.57, 0xdceef0, "glass");
    for (const q of [[0, 0.672, 0.52, G], [-0.52, 0.672, 0.36, S], [0.52, 0.672, 0.36, B], [-0.42, 1.206, 0.36, G], [0.42, 1.206, 0.36, G], [0, 1.206, 0.32, S], [-0.3, 1.636, 0.28, S], [0.3, 1.636, 0.3, G]]) cup(k, q[0], q[1], 0, q[2], q[3], sg);
    k.box(0, 0.72, 0.24, 0.24, 0.08, 0.006, BR, "metal", -0.4);
  }, [[0, 0, 0, 1.74, 2.1, 0.64]]);
  // four slicks on a dolly and the wheel gun
  const slicks = kitOf("slicks", function (k) {
    const m = few(), sg = m ? 18 : 36, D = 0x141517; castors(k, 0.26, 0.26, 0.045); k.pill(0, 0.105, 0, 0.7, 0.7, 0.03, 0x8a9098, "metal", -PI / 2, 5, 0.12);
    for (let i = 0; i < 4; i++) { const y = 0.12 + i * 0.29; k.lathe(0, y, 0, [[0.2, 0.012], [0.3, 0], [0.332, 0.02], [0.34, 0.06], [0.34, 0.23], [0.332, 0.27], [0.3, 0.29], [0.2, 0.278]], D, "solid", sg); k.lathe(0, y, 0, [[0.225, 0.0025], [0.29, 0.0005], [0.297, 0.001]].reverse(), i % 2 ? 0xe8c23a : 0xc9302a, "solid", sg); if (i < 3) continue;
      k.lathe(0, y, 0, [[0.262, 0.2855], [0.29, 0.292], [0.297, 0.2905]].reverse(), 0xe8c23a, "solid", sg); k.lathe(0, y, 0, [[0.21, 0.282], [0.2, 0.27], [0.19, 0.16], [0.08, 0.18], [0.075, 0.24], [0.045, 0.245], [0.03, 0.2], [0, 0.2]].reverse(), 0xa7adb3, "metal", sg); for (let j = 0; j < 10; j++) { const a = j * PI / 5; k.box(Math.cos(a) * 0.13, y + 0.2, Math.sin(a) * 0.13, 0.13, 0.03, 0.022, 0xa7adb3, "metal", 0, -a, -0.12); } }
    const Y = 1.29; k.lathe(-0.06, Y + 0.055, 0.17, [[0.028, 0], [0.036, 0.02], [0.044, 0.06], [0.044, 0.15], [0.034, 0.17], [0, 0.17]], 0xc9302a, "gloss", m ? 12 : 20, 0, 0, -PI / 2); k.cyl(-0.1, Y + 0.055, 0.17, 0.02, 0.024, 0.08, CH, "metal", 0, 0, PI / 2, 12); k.prof([[-0.022, -0.02], [0.022, -0.02], [0.022, 0.05], [-0.022, 0.05]], 0, 0.001, D, "gloss"); k.pill(0.06, Y + 0.02, 0.24, 0.05, 0.16, 0.04, D, "gloss", PI / 2, 4, 0.018); k.tube([[0.06, Y + 0.015, 0.32], [0.08, Y + 0.01, 0.38], [0.2, 0.8, 0.42], [0.24, 0.3, 0.38], [0.3, 0.13, 0.3]], 0.011, 0x2f6fae, "gloss", 20, 7);
  }, [[0, 0, 0, 0.7, 1.32, 0.7]]);
  // pictures on a wall in a plain frame, y their foot: a circuit map, the runners, the lines out of town
  const framed = function (name, pic, glow, bezel) { return kitOf(function (o) { return [name, o.w || 2, o.h || 1].join("|"); }, function (k, o) { const w = o.w || 2, h = o.h || 1, e = few() ? 0 : 0.006; k.pill(0, h / 2, 0.022, w, h, 0.044, 0x1a1c20, "gloss", 0, 3, bezel, 0, 0, e); k.box(0, h / 2, 0.045, w - bezel * 2.4, h - bezel * 2.4, 0.004, pic, glow ? "screen" : "print"); }); };
  const circuit = framed("circuit", "circuit", false, 0.02);
  // a row of displays along a rail: len across, each 16:10. y the foot
  const display = function (name, pic, hung) { return kitOf(function (o) { return [name, o.len || 4, o.h || 0.75].join("|"); }, function (k, o) {
    const L = o.len || 4, h = o.h || 0.75, n = Math.max(1, Math.round(L / (h * 1.6))), w = L / n, e = few() ? 0 : 0.005;
    k.box(0, h + 0.03, hung ? 0 : -0.03, L, 0.05, 0.06, 0x3a3e44, "metal"); for (let i = 0; i < n; i++) { const u = -L / 2 + (i + 0.5) * w; k.pill(u, h / 2, 0, w - 0.02, h, 0.05, 0x101215, "gloss", 0, 2, 0.012, 0, 0, e); k.box(u, h / 2 + 0.004, 0.0265, w - 0.05, h - 0.036, 0.003, pic, "screen"); if (hung) for (const s of [-1, 1]) k.box(u + s * w * 0.3, h * 0.6, -0.03, 0.05, h * 0.8, 0.016, 0x3a3e44, "metal"); }
  }); };
  const tote = display("tote", "tote", false), departures = display("departures", "depart", true);

  // ---- THE STATION ------------------------------------------------------------
  const routemap = kitOf("routemap", function (k) {
    const S = 0x3a3f46, e = few() ? 0 : 0.008; for (const s of [-1, 1]) { k.cyl(s * 0.78, 1.0, 0, 0.032, 0.032, 2.0, S, "gloss", 0, 0, 0, few() ? 10 : 20); k.sphere(s * 0.78, 2.0, 0, 0.032, S, "gloss"); k.lathe(s * 0.78, 0, 0, [[0.13, 0], [0.13, 0.008], [0.06, 0.02], [0.034, 0.03]], S, "gloss", few() ? 12 : 24); }
    k.pill(0, 1.36, 0, 1.52, 1.18, 0.09, S, "gloss", 0, 3, 0.03, 0, 0, e); for (const f of [0, 1]) k.box(0, 1.36, f ? -0.046 : 0.046, 1.42, 1.08, 0.003, "routes", "screen", 0, f * PI);
  }, [[0, 0, 0, 1.62, 2.0, 0.16]]);
  const newsrack = kitOf("newsrack", function (k) {
    const S = 0x2f3338, m = few(); for (const s of [-1, 1]) k.tube([[s * 0.42, 0.012, 0.3], [s * 0.42, 0.012, -0.08], [s * 0.42, 0.06, -0.1], [s * 0.42, 1.32, -0.02], [s * 0.42, 1.34, 0.02]], 0.011, S, "gloss", 16, 6); k.box(0, 1.35, 0, 0.86, 0.12, 0.016, 0xb3342e, "gloss"); k.box(0, 1.35, 0.009, 0.5, 0.05, 0.002, 0xf6f1e2);
    for (let i = 0; i < 4; i++) { const y = 0.2 + i * 0.29, z = 0.13 - i * 0.02; for (let j = 0; j < (m ? 3 : 6); j++) k.box(0, y - 0.005 + j * (m ? 0.05 : 0.025) , z - 0.13 + (m ? 0.03 : 0.0) , 0.84, 0.004, 0.004, S, "gloss"); k.tube([[-0.42, y, z - 0.12], [-0.42, y, z + 0.05], [-0.42, y + 0.06, z + 0.06], [0.42, y + 0.06, z + 0.06], [0.42, y, z + 0.05], [0.42, y, z - 0.12]], 0.004, S, "gloss", 20, 4);
      k.box(0, y + 0.002, z - 0.035, 0.84, 0.004, 0.17, S, "gloss"); for (const s of [-1, 1]) { const t = 0.02 + ((i * 3 + s + 1) % 3) * 0.012; k.box(s * 0.21, y + 0.125, z - 0.0, 0.36, 0.24, t, 0xe4e0d2, "solid", -0.32); k.box(s * 0.21, y + 0.125 + 0.16 * t, z + t / 2 + 0.0015, 0.35, 0.235, 0.002, (i + s) % 3 ? "news" : ["art0", "art2", "art3", "news"][i], "print", -0.32); } }
  }, [[0, 0.08, 0, 0.88, 1.3, 0.4]]);

  // ---- THE FIREHOUSE ------------------------------------------------------------
  function helmet(k, x, y, z, c, sg) {
    k.push(new THREE.SphereGeometry(0.125, sg, sg >> 1, 0, PI * 2, 0, PI / 2), c, "gloss", x, y + 0.03, z, 0, 0, 0, 0.94, 1.0, 1.16); for (let i = 0; i < 3; i++) k.push(new THREE.TorusGeometry(0.125, 0.006, 4, sg, PI), c, "gloss", x, y + 0.032, z, 0, i * PI / 3 + PI / 2, 0, i ? 1.02 : 1.17, 1.02, 1);
    const b = new THREE.RingGeometry(0.115, 0.18, sg, 1); b.rotateX(-PI / 2); const p = b.attributes.position; for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)), q = r > 0.15 ? 1 : 0; p.setXYZ(i, p.getX(i) * 0.95, q * (p.getZ(i) < 0 ? -0.03 : -0.012), p.getZ(i) * (p.getZ(i) < 0 ? 1.45 : 1.1)); } b.computeVertexNormals(); k.push(b, c, "gloss", x, y + 0.034, z); const u = b.clone(); u.index.array.reverse(); k.push(u, 0x15171a, "gloss", x, y + 0.031, z);
    k.prof([[0, 0], [0.012, 0], [0.004, 0.11], [-0.01, 0.1]], x - 0.045, x + 0.045, c === 0x1c1d20 ? 0xc22a22 : 0x1c1d20, "gloss"); 
  }
  function boot(k, x, y, z, m) {
    k.prof([[-0.12, 0], [0.16, 0], [0.175, 0.02], [-0.125, 0.02]], x - 0.048, x + 0.048, 0x26282b, "solid"); k.push(new THREE.CylinderGeometry(0.062, 0.05, 0.3, m ? 8 : 14, 1, true), 0x1a1b1d, "gloss", x, y + 0.19, z - 0.06, 0, 0, 0, 0.86, 1, 1.15); k.push(new THREE.SphereGeometry(0.06, m ? 8 : 14, 6, 0, PI * 2, 0, PI / 2), 0x1a1b1d, "gloss", x, y + 0.02, z + 0.06, 0, 0, 0, 0.84, 1.15, 1.85); k.torus(x, y + 0.34, z - 0.06, 0.06, 0.007, 0xd8b02a, "gloss", PI / 2, 0, 0, null, m ? 8 : 14);
  }
  // n bays of a gear rack: the helmet on its shelf, the coat on a hanger, the trousers round the boots so a man steps straight in
  const turnoutgear = kitOf(function (o) { return "turnout" + (o.n || 4) + "|" + ((o.seed || 0) % 3); }, function (k, o) {
    const n = o.n || 4, W = n * 0.62, m = few(), sg = m ? 10 : 20, S = 0xc33a2e, TAN = 0xb99a5e, REF = 0xe6ead2, YEL = 0xd6d23a;
    for (let i = 0; i <= n; i++) { const x = -W / 2 + i * 0.62; for (const t of [0.03, 0.49]) k.box(x, 1.05, t, 0.035, 2.1, 0.035, S, "gloss"); for (const y of [0.1, 1.0, 1.78, 2.08]) k.box(x, y, 0.26, 0.02, 0.02, 0.46, S, "gloss"); for (let j = 0; j < (m ? 3 : 7); j++) k.cyl(x, 0.25 + j * (m ? 0.6 : 0.24), 0.26, 0.004, 0.004, 0.46, S, "gloss", PI / 2, 0, 0, 5); }
    for (const t of [0.03, 0.49]) { k.box(0, 2.08, t, W, 0.03, 0.03, S, "gloss"); k.box(0, 1.78, t, W, 0.03, 0.03, S, "gloss"); } for (let j = 0; j < 7; j++) k.box(0, 1.79, 0.08 + j * 0.06, W, 0.006, 0.006, S, "gloss"); k.box(0, 1.66, 0.26, W, 0.025, 0.025, S, "gloss"); k.box(0, 0.08, 0.26, W, 0.012, 0.44, 0x3a3e44, "metal");
    const cloth = function (x, rings, c) {              // a hung garment: ovals down a slack line, [y, half width, half depth, z]
      const Pp = [], ix = [], q = m ? 10 : 18; rings.forEach(function (r, i) { for (let j = 0; j <= q; j++) { const a = j / q * PI * 2, f = 1 + 0.07 * Math.sin(a * 5 + i * 0.6) * (i / rings.length); Pp.push(x + Math.cos(a) * r[1] * f, r[0], r[3] + Math.sin(a) * r[2] * f); } }); for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < q; j++) { const a = i * (q + 1) + j, b = a + q + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(Pp, 3)); g.setIndex(ix); g.computeVertexNormals(); k.push(g, c, "solid"); };
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + (i + 0.5) * 0.62, H = (i + (o.seed || 0)) % 3 ? 0x1c1d20 : 0xd8b02a; helmet(k, x, 1.8, 0.27, H, sg);
      k.tube([[x, 1.655, 0.26], [x + 0.012, 1.68, 0.26], [x + 0.02, 1.64, 0.26], [x, 1.6, 0.26]], 0.004, CH, "metal", 8, 5); const z = 0.27;
      cloth(x, [[1.6, 0.06, 0.05, z], [1.575, 0.12, 0.075, z], [1.53, 0.215, 0.1, z], [1.42, 0.23, 0.115, z], [1.1, 0.225, 0.12, z], [0.84, 0.25, 0.13, z]], TAN); k.torus(x, 1.595, z, 0.06, 0.02, 0x4a3a26, "solid", PI / 2, 0, 0, null, sg);
      for (const h of [1.36, 0.92]) { const r = h > 1 ? [0.2335, 0.1185] : [0.246, 0.1305]; for (const q of [[0.03, YEL, 0], [0.016, REF, 0.002]]) { const g = new THREE.CylinderGeometry(1, 1, q[0] * 1.8, m ? 10 : 18, 1, true); k.push(g, q[1], "solid", x, h, z, 0, 0, 0, r[0] + 0.004 + q[2], 1, r[1] + 0.004 + q[2]); } }
      for (const s of [-1, 1]) { k.tube([[x + s * 0.07, 1.555, z], [x + s * 0.17, 1.515, z], [x + s * 0.222, 1.43, z + 0.005], [x + s * 0.25, 1.2, z + 0.01], [x + s * 0.262, 0.9, z + 0.02]], 0.062, TAN, "solid", m ? 8 : 16, m ? 7 : 12); for (const h of [1.0, 0.915]) k.push(new THREE.CylinderGeometry(0.065, 0.065, 0.03, m ? 8 : 14), h > 0.95 ? YEL : 0x4a3a26, "solid", x + s * (h > 0.95 ? 0.258 : 0.261), h, z + 0.018, 0, 0, s * 0.05); }
      k.box(x, 1.24, z + 0.1285, 0.05, 0.62, 0.006, 0x8f7544); for (let j = 0; j < (m ? 0 : 4); j++) k.box(x, 1.5 - j * 0.15, z + 0.133, 0.045, 0.02, 0.006, CH, "metal"); for (const s of [-1, 1]) k.box(x + s * 0.12, 0.98, z + 0.123, 0.13, 0.15, 0.012, 0xa88a50);
      for (const s of [-1, 1]) boot(k, x + s * 0.085, 0.088, 0.3, m); cloth(x, [[0.47, 0.17, 0.12, 0.28], [0.42, 0.19, 0.14, 0.28], [0.36, 0.18, 0.13, 0.28], [0.3, 0.2, 0.15, 0.28], [0.24, 0.185, 0.14, 0.28]], TAN); k.push(new THREE.CylinderGeometry(1, 1, 0.035, m ? 10 : 18, 1, true), YEL, "solid", x, 0.33, 0.28, 0, 0, 0, 0.2, 1, 0.147);
    }
  }, function (o) { return [[0, 0.26, 0, (o.n || 4) * 0.62, 2.1, 0.52]]; });
  const hoserack = kitOf(function (o) { return "hoserack" + Math.max(2, Math.floor((o.len || 2.4) / 0.62)); }, function (k, o) {
    const n = Math.max(2, Math.floor((o.len || 2.4) / 0.62)), W = n * 0.62, m = few(), S = 0x8a9098;
    for (const s of [-1, 1]) for (const t of [0.03, 0.43]) k.box(s * (W / 2 - 0.02), 0.65, t, 0.04, 1.3, 0.04, S, "metal"); for (const y of [0.1, 0.72]) for (const t of [0.1, 0.36]) k.cyl(0, y, t, 0.016, 0.016, W, S, "metal", 0, 0, PI / 2, 8); for (const s of [-1, 1]) k.box(s * (W / 2 - 0.02), 1.28, 0.23, 0.03, 0.03, 0.42, S, "metal");
    // each length rolled flat from its middle: a spiral, both couplings at the outside
    for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
      const x = -W / 2 + (i + 0.5) * 0.62, y = 0.355 + j * 0.62, c = (i + j) % 2 ? 0xc0402e : 0xe2dcc6, R = 0.245, w = 0.075; k.lathe(x, y, 0.23 - w / 2, [[0.03, w], [0.03, 0], [R, 0], [R + 0.004, 0.006], [R + 0.004, w - 0.006], [R, w], [0.03, w]], c, "solid", m ? 18 : 34, PI / 2);
      for (let q = 0; q < (m ? 4 : 9); q++) { const a = 0.05 + q * (m ? 0.05 : 0.0225); k.push(new THREE.RingGeometry(a, a + 0.004, m ? 14 : 28), 0x5a3a30, "solid", x, y, 0.23 + w / 2 + 0.0015); }
      for (const s of [0, 1]) { const a = 0.9 + s * 0.42; k.cyl(x + Math.cos(a) * (R + 0.035), y + Math.sin(a) * (R + 0.02), 0.23, 0.034, 0.034, 0.07, 0xc9a24a, "metal", 0, 0, a, m ? 10 : 18); if (!m) for (const q of [-1, 1]) k.box(x + Math.cos(a) * (R + 0.035), y + Math.sin(a) * (R + 0.02), 0.23 + q * 0.036, 0.018, 0.02, 0.012, 0xc9a24a, "metal", 0, 0, a); }
    }
  }, function (o) { return [[0, 0.23, 0, Math.max(2, Math.floor((o.len || 2.4) / 0.62)) * 0.62, 1.3, 0.46]]; });
  const breathingsets = kitOf(function (o) { return "scba" + (o.n || 4); }, function (k, o) {
    const n = o.n || 4, W = n * 0.5, m = few(), sg = m ? 12 : 24, S = 0x5a6068; for (const s of [-1, 1]) { k.box(s * (W / 2 + 0.01), 0.62, 0.05, 0.04, 1.24, 0.04, S, "gloss"); k.box(s * (W / 2 + 0.01), 0.02, 0.2, 0.04, 0.04, 0.36, S, "gloss"); } for (const y of [0.32, 1.02]) k.box(0, y, 0.04, W, 0.06, 0.03, S, "gloss"); k.box(0, 0.12, 0.2, W, 0.016, 0.3, S, "metal"); k.box(0, 0.14, 0.35, W, 0.05, 0.012, S, "metal");
    for (let i = 0; i < n; i++) { const x = -W / 2 + (i + 0.5) * 0.5;
      k.pill(x, 0.68, 0.095, 0.27, 0.66, 0.03, 0x1c1d20, "gloss", 0, 5, 0.07, 0, 0, m ? 0 : 0.006); k.lathe(x, 0.42, 0.2, [[0, 0], [0.05, 0.004], [0.082, 0.04], [0.086, 0.08], [0.086, 0.44], [0.078, 0.49], [0.04, 0.53], [0.022, 0.54], [0.022, 0.57], [0, 0.57]], 0xd8b02a, "gloss", sg); k.lathe(x, 0.42, 0.2, [[0.0865, 0.2], [0.0875, 0.2], [0.0875, 0.3], [0.0865, 0.3]], 0x1c1d20, "gloss", sg); for (const y of [0.56, 0.8]) k.torus(x, y, 0.2, 0.088, 0.006, 0x1c1d20, "gloss", PI / 2, 0, 0, null, sg);
      k.cyl(x, 0.385, 0.2, 0.02, 0.02, 0.07, BR, "metal", 0, 0, 0, 12); k.cyl(x + 0.05, 0.37, 0.2, 0.024, 0.024, 0.04, 0x1c1d20, "gloss", 0, 0, PI / 2, 12); for (const s of [-1, 1]) k.tube([[x + s * 0.09, 0.98, 0.1], [x + s * 0.12, 1.02, 0.16], [x + s * 0.13, 0.85, 0.21], [x + s * 0.13, 0.55, 0.2], [x + s * 0.11, 0.42, 0.11]], 0.016, 0x2b2d31, "solid", 14, 5);
      k.tube([[x + 0.04, 0.4, 0.22], [x + 0.17, 0.42, 0.26], [x + 0.18, 0.7, 0.26], [x + 0.13, 0.95, 0.22], [x + 0.1, 1.1, 0.14]], 0.009, 0x1c1d20, "gloss", 18, 6);
      // the facepiece hung over the rail
      k.push(new THREE.SphereGeometry(0.085, sg, sg >> 1, 0, PI * 2, 0, PI * 0.62), 0x9fbfca, "gloss", x, 1.14, 0.09, PI / 2, 0, 0, 0.95, 1, 1.15); k.torus(x, 1.14, 0.08, 0.088, 0.012, 0x1c1d20, "gloss", 0, 0, 0, null, sg); k.lathe(x, 1.09, 0.155, [[0.032, 0], [0.034, 0.02], [0.026, 0.035], [0, 0.035]], 0x1c1d20, "gloss", 14, PI / 2 + 0.3); }
  }, function (o) { return [[0, 0.2, 0, (o.n || 4) * 0.5 + 0.06, 1.24, 0.4]]; });

  // ---- OFFICES --------------------------------------------------------------
  // a bentwood stand; o.coat leaves a coat on it, o.hat a hat
  const coatstand = kitOf(function (o) { return ["coatstand", o.coat === false ? 0 : 1, o.hat ? 1 : 0].join("|"); }, function (k, o) {
    const m = few(), WD = 0x3c2415, sg = m ? 8 : 14; k.lathe(0, 0.3, 0, [[0.026, 0], [0.026, 1.3], [0.034, 1.32], [0.03, 1.36], [0.036, 1.4], [0.014, 1.45], [0, 1.455]], WD, "gloss", sg); k.torus(0, 0.2, 0, 0.17, 0.011, WD, "gloss", PI / 2, 0, 0, null, m ? 16 : 32);
    for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4, c = Math.cos(a), s = Math.sin(a), P = function (r, y) { return [c * r, y, s * r]; }; k.tube([P(0.02, 0.42), P(0.05, 0.3), P(0.16, 0.2), P(0.23, 0.06), P(0.25, 0.012)], 0.013, WD, "gloss", m ? 8 : 16, m ? 5 : 8); k.tube([P(0.02, 1.52), P(0.1, 1.5), P(0.17, 1.58), P(0.16, 1.68), P(0.19, 1.74)], 0.011, WD, "gloss", m ? 8 : 16, m ? 5 : 8); k.sphere(c * 0.19, 1.745, s * 0.19, 0.016, WD, "gloss"); k.tube([P(0.03, 1.42), P(0.1, 1.38), P(0.14, 1.42)], 0.009, WD, "gloss", 8, 6); }
    if (o.coat !== false) {
      const q = m ? 10 : 20, P = [], ix = [], R = [[1.6, 0.05, 0.035], [1.55, 0.12, 0.06], [1.44, 0.19, 0.1], [1.2, 0.18, 0.11], [0.9, 0.2, 0.13], [0.62, 0.23, 0.15]]; R.forEach(function (r, i) { for (let j = 0; j <= q; j++) { const a = j / q * PI * 2, f = 1 + 0.12 * Math.sin(a * 5 + 1) * i / 5; P.push(0.1 + Math.cos(a) * r[1] * f, r[0], 0.12 + Math.sin(a) * r[2] * f); } }); for (let i = 0; i < 5; i++) for (let j = 0; j < q; j++) { const a = i * (q + 1) + j, b = a + q + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(ix); g.computeVertexNormals(); k.push(g, 0x2f3540, "solid"); k.torus(0.1, 1.585, 0.12, 0.055, 0.018, 0x262b35, "solid", PI / 2, 0, 0, null, q); for (const s of [-1, 1]) k.tube([[0.1 + s * 0.05, 1.555, 0.12], [0.1 + s * 0.14, 1.51, 0.12], [0.1 + s * 0.19, 1.41, 0.125], [0.1 + s * 0.215, 1.15, 0.13], [0.1 + s * 0.225, 0.86, 0.14]], 0.05, 0x2f3540, "solid", m ? 8 : 16, m ? 7 : 12); for (let i = 0; i < 3; i++) k.cyl(0.12, 1.3 - i * 0.2, 0.232 + i * 0.012, 0.011, 0.011, 0.006, 0x14161a, "gloss", PI / 2, 0, 0, 8);
    }
    if (o.hat) { k.lathe(-0.135, 1.72, 0.135, [[0.15, 0.012], [0.155, 0], [0.1, 0.0], [0.092, 0.01], [0.086, 0.09], [0.07, 0.11], [0, 0.095]], 0x1d1e22, "solid", m ? 14 : 26); k.lathe(-0.135, 1.72, 0.135, [[0.094, 0.012], [0.091, 0.035]], 0x0d0e10, "gloss", m ? 14 : 26); }
  }, [[0, 0, 0, 0.36, 1.7, 0.36]]);
  // a bay of library shelving, back at z = 0, books on every shelf
  const bookstack = kitOf(function (o) { return ["bookstack", o.len || 1.8, (o.seed || 0) & 3].join("|"); }, function (k, o) {
    const L = o.len || 1.8, H = 2.1, D = 0.3, WD = 0x4a2e1c, m = few(), e = m ? 0 : 0.004; let sd = ((o.seed || 0) & 3) * 7919 + 13; const r = function () { sd = (sd * 16807 + 11) % 2147483647; return sd / 2147483647; }; for (let i = 0; i < 4; i++) r();
    for (const s of [-1, 1]) k.pill(s * (L / 2 - 0.014), H / 2, D / 2, 0.028, H, D, WD, "gloss", 0, 1, 0.004, 0, 0, 0); k.box(0, H / 2, 0.006, L - 0.04, H - 0.04, 0.01, 0x36210f); k.box(0, 0.05, D / 2 - 0.01, L - 0.05, 0.1, D - 0.03, 0x2a180c, "gloss"); k.prof([[0, H], [D + 0.02, H], [D + 0.03, H + 0.02], [D + 0.02, H + 0.05], [0, H + 0.05]], -L / 2 - 0.02, L / 2 + 0.02, WD, "gloss", e);
    const C = [0x6b1f24, 0x1f3a2a, 0x1b2a44, 0x4a2e22, 0x8a6a2a, 0x2a2d33, 0x7a4a2a, 0x3a4a52, 0x8c2f24]; const bays = Math.max(1, Math.round(L / 0.95));
    for (let i = 1; i < bays; i++) k.box(-L / 2 + i * L / bays, H / 2 + 0.04, D / 2, 0.02, H - 0.1, D - 0.01, WD, "gloss");
    for (let i = 0; i < 6; i++) { const y = 0.1 + i * 0.335; k.box(0, y + 0.009, D / 2, L - 0.05, 0.018, D - 0.01, WD, "gloss"); if (y > 1.95) continue;
      for (let b = 0; b < bays; b++) { let u = -L / 2 + b * L / bays + 0.024; const end = -L / 2 + (b + 1) * L / bays - 0.024 - (r() < 0.4 ? 0.06 + r() * 0.16 : 0); let run = 0, c = 0, h = 0.24, d = 0.2, lean = 0;
        while (u < end - 0.02) { if (run-- <= 0) { run = 2 + (r() * 7) | 0; c = C[(r() * C.length) | 0]; h = 0.2 + r() * 0.09; d = 0.16 + r() * 0.07; } const w = m ? 0.09 : 0.032 + r() * 0.034; if (u + w > end) break; const hh = h - (m ? 0 : r() * 0.008); k.box(u + w / 2, y + 0.018 + hh / 2, 0.03 + d / 2, w - 0.0025, hh, d, c, "solid"); if (w > 0.046) k.box(u + w / 2, y + 0.018 + hh * 0.78, 0.0305 + d, w - 0.008, 0.012, 0.001, BR, "metal"); u += w; }
        if (end + 0.05 < -L / 2 + (b + 1) * L / bays - 0.05 && !m) k.box(u + 0.035, y + 0.018 + 0.108, 0.12, 0.026, 0.22, 0.16, C[(r() * C.length) | 0], "solid", 0, 0, 0.24); } }
  }, function (o) { return [[0, 0.15, 0, o.len || 1.8, 2.12, 0.3]]; });
  // a canvas basket on a tube frame, post in it
  const hamper = kitOf(function (o) { return "hamper" + ((o.seed || 0) & 1); }, function (k, o) {
    const m = few(), S = 0x8a9098, CV = 0xb9b08e; castors(k, 0.34, 0.24, 0.04); for (const y of [0.13, 0.78]) k.tube([[-0.4, y, -0.29], [0.4, y, -0.29], [0.4, y, 0.29], [-0.4, y, 0.29], [-0.4, y, -0.29]].reduce(function (a, p, i, q) { if (i) { const b = q[i - 1]; for (let j = 1; j <= 6; j++) a.push([b[0] + (p[0] - b[0]) * j / 6, y, b[2] + (p[2] - b[2]) * j / 6]); } return a; }, [[-0.4, y, -0.29]]), 0.012, S, "metal", 48, 6);
    for (const s of [-1, 1]) for (const t of [-1, 1]) k.cyl(s * 0.4, 0.455, t * 0.29, 0.011, 0.011, 0.65, S, "metal", 0, 0, 0, 8);
    // the canvas hangs from the rail and bellies a little
    const g = new THREE.BoxGeometry(0.77, 0.6, 0.55, 6, 5, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = p.getY(i) / 0.6 + 0.5, b = Math.sin(v * PI) * 0.02, x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x * (0.93 + v * 0.07) + Math.sign(x) * b * (1 - Math.pow(z / 0.275, 2)), p.getY(i), z * (0.93 + v * 0.07) + Math.sign(z) * b * (1 - Math.pow(x / 0.385, 2))); } g.computeVertexNormals(); k.push(g, CV, "solid", 0, 0.47, 0); k.box(0, 0.768, 0, 0.7, 0.008, 0.5, 0x6f6950); for (const t of [-1, 1]) k.box(0, 0.76, t * 0.283, 0.8, 0.05, 0.014, 0x8f8766);
    let sd = 91 + ((o.seed || 0) & 1) * 57; const r = function () { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }; r(); for (let i = 0; i < 12; i++) { const b = i % 3 === 0, w = b ? 0.2 : 0.16; k.box(-0.24 + r() * 0.48, 0.785 + i * 0.004, -0.14 + r() * 0.28, w, b ? 0.09 : 0.008, w * 0.7, b ? 0xb58a5a : r() < 0.5 ? 0xf2efe6 : 0xd9c08a, "solid", (r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.5); }
  }, [[0, 0, 0, 0.84, 0.8, 0.6]]);

  Object.assign(O, { djbooth: djbooth, pastack: pastack, headyoke: headyoke, headlamp: headlamp, jukebox: jukebox, dartboard: dartboard,
    examchair: examchair, lenshead: lenshead, slitlamp: slitlamp, refractor: refractor, eyechart: eyechart, fittingtable: fittingtable, lensbench: lensbench,
    trophycase: trophycase, slicks: slicks, circuit: circuit, tote: tote, departures: departures, routemap: routemap, newsrack: newsrack,
    turnoutgear: turnoutgear, hoserack: hoserack, breathingsets: breathingsets, coatstand: coatstand, bookstack: bookstack, hamper: hamper });
})();
