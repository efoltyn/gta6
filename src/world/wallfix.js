/* ============================================================
   world/wallfix.js: WHAT IS BOLTED TO A WALL, one model of each for both games.

   A facade says what hangs where; this file owns how it looks. Every fitting is a prototype in metres (origin on the face
   of the wall, +z out of it, +y up), drawn as instances: one pool per kind and district on the city root, freed with the
   parcel it was built for and put away with the building it hangs on (city/buildings.js hideBuildingWorldPools).

     CBZ.wallFix.hang(group, kind, x, y, z, nx, nz, o)
         group  the building's group (whose parcel, which root); null: whatever is being built now
         x y z  world place of the fitting's origin; nx nz the way the wall faces
         o      { w, h, d: stretch along x, y, z (a hood's width, a pipe's length), tint: paint, for the kinds that take one }
     CBZ.wallFix.fit(group, kind, x, y, z, nx, nz, o, into, ox, oz)
         the same, and what is made of several kinds:
         "pipe"     a whole downpipe from y up to o.y1: leader box, lengths, brackets, shoe (o.bare: from a gutter, no box)
         "shutter"  a shut roller door standing on y, o.w wide and o.h tall: slats, guides, bottom bar
         into: a list its box [x0,x1,y0,y1,z0,z1] is added to, less ox, oz (what else hangs there keeps clear of it)
     CBZ.wallFix.flush()                                 makes pools of what was hung since
     CBZ.wallFix.proto(kind)                             the geometry (tools/lab, and whoever draws one by himself)
     CBZ.wallFix.kinds()                                 their names

   The lamps' glass is lit by the street's own number (CBZ.litAmount); a prototype marks it by painting it WARM or COOL.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const WARM = 0xf7e6c2, COOL = 0xe9eef2;                  // (glass that lights up: found by its colour in baked())
  const BLACK = 0x1f2124, BLACK_L = 0x303338, BRONZE = 0x3a332c, STEEL = 0x8d9296, STEEL_D = 0x5d6266, RUBBER = 0x17181a, PAINT = 0xffffff, PAINT_D = 0xd2d2d2;

  const DKp = function () { return CBZ.detailKit.proto(); };
  // a bent tube through points
  function bend(p, pts, r, seg, steps, color) {
    const c = new THREE.CatmullRomCurve3(pts.map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]); }), false, "catmullrom", 0.35);
    return p.add(new THREE.TubeGeometry(c, steps, r, seg, false), color);
  }
  // a profile in (z, y) drawn out along x, its edges broken by `b`
  function along(p, prof, len, b, color, x) {
    const s = new THREE.Shape(); prof.forEach(function (q, i) { if (i) s.lineTo(q[0], q[1]); else s.moveTo(q[0], q[1]); }); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, b ? { depth: len - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 1 } : { depth: len, bevelEnabled: false, curveSegments: 1 });
    g.translate(0, 0, b ? b - len / 2 : -len / 2); g.rotateY(-Math.PI / 2);      // (shape x -> z, out along x)
    return p.add(g, color, x || 0, 0, 0);
  }
  // two screw heads on a plate that faces z
  function screws(p, dx, dy, z, color) { for (const s of [-1, 1]) p.cyl(0.006, 0.006, 0.005, 6, color, dx * s, dy * s, z, Math.PI / 2, 0, 0); }

  const PROTO = {
    /* The house lantern: a cast back plate, a scrolled arm, a four-sided glazed body narrowing downwards under a pitched cap.
       360 mm high, 195 mm off the wall. */
    lantern: function () {
      const p = DKp(), Z = 0.115, Q = Math.PI / 4;
      p.cbox(0.112, 0.2, 0.016, 0.006, BLACK, 0, 0, 0.008);
      p.lathe([[0.04, 0], [0.036, 0.012], [0.014, 0.02]], 10, BLACK, 0, 0.012, 0.014, Math.PI / 2, 0, 0);
      screws(p, 0, 0.082, 0.018, BLACK_L);
      bend(p, [[0, 0.012, 0.028], [0, 0.004, 0.06], [0, -0.05, 0.078], [0, -0.102, 0.1], [0, -0.108, Z]], 0.0065, 6, 8, BLACK);
      bend(p, [[0, 0.02, 0.026], [0, 0.045, 0.052], [0, 0.03, 0.068], [0, 0.018, 0.055]], 0.005, 5, 7, BLACK);
      // the body stands on the arm's end
      p.lathe([[0, -0.124], [0.011, -0.118], [0.008, -0.108], [0.03, -0.1], [0.05, -0.094], [0.052, -0.084]], 8, BLACK, 0, 0, Z);
      p.cyl(0.092, 0.062, 0.19, 4, WARM, 0, 0.011, Z, 0, Q, 0);                                  // seeded glass, the lamp behind it
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, u = [Math.sin(a), Math.cos(a)], v = [Math.sin(a + Math.PI / 2), Math.cos(a + Math.PI / 2)];
        const c = function (r, y) { return [(u[0] + v[0]) * r * 0.7071, y, Z + (u[1] + v[1]) * r * 0.7071]; }, A = c(0.0635, -0.086), B = c(0.0945, 0.108);
        p.rod(A[0], A[1], A[2], B[0], B[1], B[2], 0.0052, 4, BLACK);
        const m = function (r, y) { return [u[0] * r * 0.7071, y, Z + u[1] * r * 0.7071]; }, C = m(0.0645, -0.086), D = m(0.0945, 0.108);
        p.rod(C[0], C[1], C[2], D[0], D[1], D[2], 0.0028, 4, BLACK); }
      p.cyl(0.103, 0.1, 0.014, 4, BLACK, 0, 0.11, Z, 0, Q, 0);
      p.cyl(0.028, 0.112, 0.056, 4, BLACK, 0, 0.144, Z, 0, Q, 0);
      p.cyl(0.032, 0.03, 0.022, 4, BLACK, 0, 0.181, Z, 0, Q, 0);
      p.lathe([[0.034, 0.192], [0.02, 0.203], [0.006, 0.21], [0.011, 0.219], [0.008, 0.229], [0, 0.236]], 8, BLACK, 0, 0, Z);
      return p.done();
    },
    /* The up-and-down light of a new house or a shop: a satin cylinder on a square plate, glass at both ends. 110 x 260 mm. */
    sconce: function () {
      const p = DKp(), Z = 0.082;
      p.cbox(0.09, 0.12, 0.014, 0.005, BLACK, 0, 0, 0.007);
      p.cbox(0.05, 0.07, 0.03, 0.006, BLACK, 0, 0, 0.026);
      p.lathe([[0.046, -0.13], [0.052, -0.13], [0.054, -0.126], [0.054, 0.126], [0.052, 0.13], [0.046, 0.13]], 18, BLACK_L, 0, 0, Z);
      for (const s of [-1, 1]) { p.cyl(0.0465, 0.0465, 0.004, 16, WARM, 0, s * 0.121, Z); p.torus(0.054, 0.0022, 4, 18, Math.PI * 2, BLACK, 0, s * 0.095, Z, Math.PI / 2, 0, 0); }
      return p.done();
    },
    /* The security light over a back door: a die-cast full cut-off housing, its lens in the sloping underside, a photocell on
       top, the conduit it is fed by. 310 x 200 mm, 165 mm deep. */
    wallpack: function () {
      const p = DKp();
      along(p, [[0, -0.1], [0.02, -0.1], [0.155, -0.012], [0.165, 0.012], [0.158, 0.05], [0.12, 0.088], [0.03, 0.1], [0, 0.1]], 0.31, 0.008, BRONZE);
      // the frame and the lens in the slope from (z .02, y -.1) to (.155, -.012)
      const a = Math.atan2(0.088, 0.135), cz = 0.09, cy = -0.056;
      p.box(0.262, 0.008, 0.126, BLACK, 0, cy - 0.002, cz, -a, 0, 0);
      p.box(0.236, 0.006, 0.1, COOL, 0, cy - 0.0065, cz + 0.004, -a, 0, 0);
      for (const x of [-0.085, 0, 0.085]) p.box(0.004, 0.006, 0.1, BRONZE, x, cy - 0.0095, cz + 0.006, -a, 0, 0);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.box(0.006, 0.09 - i * 0.012, 0.09 - i * 0.016, BRONZE, s * (0.156 + i * 0.006), 0.035, 0.06);      // cooling fins at the ends
      p.lathe([[0.016, 0], [0.018, 0.006], [0.016, 0.02], [0, 0.026]], 10, 0x7d5a3c, 0.09, 0.094, 0.055);
      p.cyl(0.0135, 0.0135, 0.26, 8, STEEL, 0, 0.23, 0.028); p.cyl(0.019, 0.019, 0.022, 6, STEEL_D, 0, 0.112, 0.028);
      p.box(0.062, 0.02, 0.006, STEEL, 0, 0.29, 0.012);
      return p.done();
    },
    /* The caged bulkhead beside a locker, a lift motor room, a loading bay: a cast base, a ribbed glass jar, a wire guard. */
    bulkhead: function () {
      const p = DKp();
      p.lathe([[0.075, 0], [0.078, 0.008], [0.072, 0.034], [0.056, 0.042], [0.054, 0.052]], 16, STEEL_D, 0, 0, 0, Math.PI / 2, 0, 0);
      p.lathe([[0.049, 0.05], [0.052, 0.09], [0.046, 0.135], [0.028, 0.162], [0, 0.17]], 14, WARM, 0, 0, 0, Math.PI / 2, 0, 0);
      for (const z of [0.082, 0.122]) p.torus(0.0615, 0.0028, 4, 16, Math.PI * 2, STEEL, 0, 0, z);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4 + Math.PI / 8, c = Math.cos(a), s = Math.sin(a);
        bend(p, [[c * 0.062, s * 0.062, 0.044], [c * 0.0635, s * 0.0635, 0.125], [c * 0.04, s * 0.04, 0.172], [0, 0, 0.182], [-c * 0.04, -s * 0.04, 0.172], [-c * 0.0635, -s * 0.0635, 0.125], [-c * 0.062, -s * 0.062, 0.044]], 0.0026, 3, 10, STEEL); }
      p.cyl(0.0135, 0.0135, 0.2, 8, STEEL, 0, 0.17, 0.022); p.cyl(0.019, 0.019, 0.022, 6, STEEL_D, 0, 0.082, 0.022);
      return p.done();
    },
    /* The gooseneck barn light over a shop's board or a bay: a spun steel shade on a swept arm. 360 mm shade, 560 mm out.
       Its paint is the shade's. */
    barn: function () {
      const p = DKp(), Z = 0.53, Y = -0.02;
      p.lathe([[0.062, 0], [0.06, 0.01], [0.03, 0.022], [0.017, 0.03]], 14, PAINT, 0, 0, 0, Math.PI / 2, 0, 0);
      bend(p, [[0, 0, 0.02], [0, 0.03, 0.13], [0, 0.155, 0.29], [0, 0.2, 0.42], [0, 0.155, Z - 0.012], [0, 0.07, Z]], 0.0125, 8, 14, PAINT);
      p.lathe([[0.024, 0.09], [0.04, 0.07], [0.044, 0.015], [0.06, 0.0]], 14, PAINT, 0, Y, Z);
      p.lathe([[0.18, -0.142], [0.183, -0.136], [0.172, -0.108], [0.128, -0.05], [0.086, -0.018], [0.058, 0.0]], 20, PAINT, 0, Y, Z);
      p.lathe([[0.05, -0.004], [0.082, -0.022], [0.124, -0.054], [0.168, -0.11], [0.178, -0.14]], 20, 0xe9e7df, 0, Y, Z);      // white enamel inside
      p.lathe([[0, -0.125], [0.024, -0.115], [0.034, -0.088], [0.026, -0.055], [0.015, -0.03]], 10, WARM, 0, Y, Z);
      return p.done();
    },
    /* The pressed-steel hood over a service door, one metre wide (o.w): flashed into the wall, three standing seams, a drip
       edge turned down in front, two brackets under it. Its paint is the building's. */
    hood: function () {
      const p = DKp(), D = 0.62, H = 0.15, a = Math.atan2(H, D), L = Math.hypot(D, H);
      p.box(1, 0.11, 0.012, PAINT_D, 0, H + 0.045, 0.006);                                       // the flashing up the wall
      p.box(1, 0.012, L, PAINT, 0, H / 2 + 0.006, D / 2, a, 0, 0);
      p.box(1, 0.056, 0.012, PAINT, 0, -0.018, D);
      p.box(1, 0.01, 0.03, PAINT_D, 0, -0.045, D - 0.012);
      for (const x of [-0.4988, -0.166, 0.166, 0.4988]) p.box(0.013, 0.028, L, PAINT_D, x, H / 2 + 0.022, D / 2, a, 0, 0);
      for (const s of [-1, 1]) {
        const x = s * 0.42;
        p.box(0.026, 0.36, 0.008, PAINT_D, x, -0.03, 0.004); p.rod(x, 0.13, 0.012, x, 0.0, D - 0.04, 0.0095, 4, PAINT_D); p.rod(x, -0.18, 0.012, x, 0.015, D - 0.14, 0.0085, 6, PAINT_D);
        for (const y of [-0.15, 0.1]) p.cyl(0.008, 0.008, 0.008, 6, STEEL, x, y, 0.011, Math.PI / 2, 0, 0);
      }
      return p.done();
    },
    /* A downpipe, in its three parts (CBZ.wallFix.pipe puts them together). HEAD: the water comes through the parapet into an open
       leader box. RUN: a length of it, 1 m tall (o.h), swaged at the top into the one above, a strap round it. FOOT: the
       shoe that throws it clear, over a concrete splash block. Its axis is 78 mm off the wall. */
    pipeHead: function () {
      const p = DKp(), Z = 0.125;
      p.box(0.27, 0.19, 0.03, PAINT_D, 0, 0.15, 0.015); p.box(0.21, 0.13, 0.008, RUBBER, 0, 0.15, 0.031);      // the scupper through the wall
      p.box(0.19, 0.012, 0.12, PAINT, 0, 0.088, 0.07, 0.35, 0, 0);
      // the box: a square one with a rolled rim, drawn in to the outlet
      for (const s of [-1, 1]) { p.box(0.012, 0.17, 0.2, PAINT, s * 0.144, -0.02, Z); p.box(0.3, 0.17, 0.012, PAINT, 0, -0.02, Z + s * 0.097); p.cbox(0.02, 0.022, 0.236, 0.006, PAINT_D, s * 0.15, 0.066, Z); p.cbox(0.32, 0.022, 0.02, 0.006, PAINT_D, 0, 0.066, Z + s * 0.106); }
      p.box(0.27, 0.006, 0.18, RUBBER, 0, 0.02, Z);
      p.add(new THREE.CylinderGeometry(0.1414 * 1.02, 0.062, 0.13, 4, 1, true, Math.PI / 4).scale(1.47, 1, 1), PAINT, 0, -0.168, Z);
      p.box(0.306, 0.014, 0.21, PAINT_D, 0, -0.104, Z);
      bend(p, [[0, -0.21, Z], [0, -0.25, Z], [0, -0.31, 0.1], [0, -0.36, 0.078], [0, -0.41, 0.078]], 0.0405, 10, 8, PAINT);
      return p.done();
    },
    pipeRun: function () {
      const p = DKp(), Z = 0.078;
      p.cyl(0.0385, 0.0385, 1, 12, PAINT, 0, 0.5, Z);
      p.lathe([[0.0385, 0.93], [0.043, 0.94], [0.043, 0.995], [0.0385, 1]], 12, PAINT_D, 0, 0, Z);
      // the bracket: a two-part collar bolted at the sides, on a stem that goes back into the wall however far that is
      p.lathe([[0.0385, 0.785], [0.0435, 0.787], [0.0435, 0.813], [0.0385, 0.815]], 12, PAINT_D, 0, 0, Z);
      for (const s of [-1, 1]) { p.box(0.024, 0.026, 0.012, PAINT_D, s * 0.052, 0.8, Z); p.cyl(0.005, 0.005, 0.022, 5, STEEL, s * 0.055, 0.8, Z, Math.PI / 2, 0, 0); }
      p.cyl(0.009, 0.009, 0.26, 6, PAINT_D, 0, 0.8, Z - 0.17, Math.PI / 2, 0, 0); p.cyl(0.024, 0.024, 0.006, 8, PAINT_D, 0, 0.8, 0.003, Math.PI / 2, 0, 0);
      return p.done();
    },
    pipeFoot: function () {
      const p = DKp();
      bend(p, [[0, 0.4, 0.078], [0, 0.25, 0.078], [0, 0.17, 0.1], [0, 0.125, 0.17], [0, 0.112, 0.225]], 0.0405, 12, 9, PAINT);
      p.cyl(0.0385, 0.0385, 0.004, 12, RUBBER, 0, 0.1115, 0.2275, Math.PI / 2 + 0.23, 0, 0);
      // the splash block: a shallow trough falling away from the wall
      p.box(0.32, 0.03, 0.44, 0x8f8b82, 0, 0.012, 0.27); for (const s of [-1, 1]) p.box(0.045, 0.035, 0.44, 0x9a968d, s * 0.1375, 0.042, 0.27); p.box(0.32, 0.035, 0.045, 0x9a968d, 0, 0.042, 0.0725);
      return p.done();
    },
    /* A shop's electric service: the socket box with its glass meter at eye height, a main switch beside it, conduit up the
       wall to a weather head, conduit into the ground. Origin at the middle of the meter, 1.55 m off the ground. */
    meter: function () {
      const p = DKp(), G = 0x9ca1a3, G2 = 0x868b8e;
      p.cbox(0.3, 0.47, 0.115, 0.01, G, 0, -0.03, 0.062); p.cbox(0.27, 0.19, 0.012, 0.004, G2, 0, -0.158, 0.124);
      p.box(0.06, 0.02, 0.016, STEEL_D, 0, -0.245, 0.124); p.box(0.012, 0.03, 0.02, 0xb23a2e, 0.02, -0.262, 0.126);      // the hasp and its seal
      p.lathe([[0.098, 0], [0.1, 0.016], [0.094, 0.022]], 18, STEEL, 0, 0.055, 0.118, Math.PI / 2, 0, 0);
      p.lathe([[0.088, 0.02], [0.087, 0.075], [0.08, 0.092], [0.05, 0.098], [0, 0.099]], 18, 0x2f3639, 0, 0.055, 0.118, Math.PI / 2, 0, 0);
      p.box(0.1, 0.046, 0.003, 0xd7d9d2, 0, 0.075, 0.2185); p.box(0.074, 0.022, 0.003, 0x23282a, 0, 0.076, 0.2202); p.box(0.07, 0.014, 0.003, 0xc9cbc4, 0, 0.022, 0.2178);
      p.cbox(0.2, 0.32, 0.1, 0.01, G2, 0.31, -0.02, 0.054); p.box(0.018, 0.085, 0.035, 0xa3271f, 0.423, 0.02, 0.07); p.cyl(0.012, 0.012, 0.02, 8, STEEL_D, 0.416, 0.0, 0.06, 0, 0, Math.PI / 2);
      p.box(0.1, 0.05, 0.003, 0xd9d2b4, 0.31, 0.07, 0.1055);
      p.cyl(0.0135, 0.0135, 0.07, 8, STEEL, 0.18, -0.08, 0.05, 0, 0, Math.PI / 2);
      // up to the weather head
      p.cyl(0.0265, 0.0265, 1.55, 10, STEEL, 0, 0.98, 0.055); p.cyl(0.036, 0.036, 0.03, 8, STEEL_D, 0, 0.222, 0.055);
      p.lathe([[0.03, 0], [0.048, 0.02], [0.052, 0.06], [0.036, 0.095], [0, 0.105]], 10, STEEL_D, 0, 1.73, 0.055); p.cyl(0.036, 0.026, 0.07, 8, STEEL_D, 0, 1.755, 0.11, Math.PI / 2 + 0.5, 0, 0);
      for (const x of [-0.016, 0, 0.016]) bend(p, [[x, 1.75, 0.13], [x * 1.6, 1.7, 0.17], [x * 1.5, 1.72, 0.215], [x * 1.3, 1.82, 0.2]], 0.0045, 4, 6, RUBBER);
      // and into the ground
      p.cyl(0.0175, 0.0175, 1.32, 8, STEEL, -0.07, -0.905, 0.05); p.cyl(0.0175, 0.0175, 1.4, 8, STEEL, 0.31, -0.86, 0.05);
      for (const q of [[0, 0.62], [0, 1.4], [-0.07, -0.72], [0.31, -0.72]]) { const w = q[0] ? 0.09 : 0.115; p.box(w, 0.022, 0.004, STEEL_D, q[0], q[1], 0.003); p.torus(q[0] ? 0.02 : 0.029, 0.0035, 4, 8, Math.PI, STEEL_D, q[0], q[1], 0.054, Math.PI / 2, 0, 0); }
      return p.done();
    },
    /* The coil box of a roller shutter, one metre wide (o.w): a folded sheet housing with a rounded front and an end plate on
       each side. Its foot is at y = 0; 340 mm tall and deep. */
    rollBox: function () {
      const p = DKp(), pr = [[0, 0], [0.3, 0], [0.335, 0.03]];
      for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; pr.push([0.19 + Math.cos(a) * 0.15, 0.19 + Math.sin(a) * 0.15]); }
      pr.push([0, 0.36]);
      along(p, pr, 1, 0, PAINT); p.box(1, 0.012, 0.02, PAINT_D, 0, 0.004, 0.31); p.box(1, 0.02, 0.006, PAINT_D, 0, 0.352, 0.003);
      const big = pr.map(function (q) { return [q[0] ? q[0] + 0.012 : 0, q[1] ? q[1] + 0.012 : -0.01]; });
      for (const s of [-1, 1]) { along(p, big, 0.014, 0, PAINT_D, s * 0.4965); p.cyl(0.03, 0.03, 0.012, 10, STEEL_D, s * 0.508, 0.19, 0.19, 0, 0, Math.PI / 2); }
      return p.done();
    },
    /* A roller shutter's curtain: interlocking curved slats, 1 x 1 m of it (o.w, o.h), its back on the plane. GUIDE: the channel it
       runs in, a metre of it. FOOT: its bottom bar with the two locks and the rubber under it. */
    slats: function () {
      const p = DKp(), pos = [], n = 10, bow = [[0, 0.004], [0.012, 0.012], [0.05, 0.019], [0.086, 0.012], [0.096, 0.004], [0.1, 0.004]];
      for (let i = 0; i < n; i++) for (let j = 0; j < bow.length - 1; j++) {
        const a = bow[j], b = bow[j + 1], y0 = i / n + a[0], y1 = i / n + b[0];
        pos.push(-0.5, y0, a[1], 0.5, y0, a[1], 0.5, y1, b[1], -0.5, y0, a[1], 0.5, y1, b[1], -0.5, y1, b[1]);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3)); g.computeVertexNormals();
      return p.add(g, PAINT).done();
    },
    guide: function () {
      const p = DKp();
      p.box(0.006, 1, 0.07, PAINT_D, -0.037, 0.5, 0.035); p.box(0.006, 1, 0.07, PAINT_D, 0.037, 0.5, 0.035); p.box(0.08, 1, 0.006, PAINT, 0, 0.5, 0.067);
      for (const y of [0.17, 0.5, 0.83]) p.cyl(0.008, 0.008, 0.006, 6, STEEL, 0, y, 0.073, Math.PI / 2, 0, 0);
      return p.done();
    },
    foot: function () {
      const p = DKp();
      p.box(1, 0.085, 0.034, PAINT_D, 0, 0.066, 0.019); p.box(1, 0.012, 0.05, PAINT, 0, 0.03, 0.026); p.box(1, 0.026, 0.026, RUBBER, 0, 0.013, 0.018);
      for (const s of [-1, 1]) { p.box(0.03, 0.05, 0.016, STEEL, s * 0.36, 0.07, 0.042); p.box(0.018, 0.022, 0.014, STEEL_D, s * 0.36, 0.07, 0.054); }
      return p.done();
    },
    // the pipe bollard beside it: 168 mm steel, filled with concrete and domed, a reflective band
    bollard: function () {
      const p = DKp(), Y = 0xd9ac1c;
      p.lathe([[0.15, 0], [0.145, 0.014], [0.09, 0.022], [0.084, 0.024]], 14, 0x8f8b82, 0, 0, 0);
      p.lathe([[0.084, 0.02], [0.084, 0.985], [0.074, 1.02], [0.045, 1.045], [0, 1.053]], 14, Y, 0, 0, 0);
      p.cyl(0.0855, 0.0855, 0.09, 14, 0xd9dad6, 0, 0.84, 0);
      return p.done();
    },
    /* A projecting sign's iron, one metre long (o.d): a plate with four bolts, a tube with a ball end, a stay down to it from
       higher up the wall, two eyes for the board to hang from. */
    signArm: function () {
      const p = DKp();
      p.cbox(0.075, 0.2, 0.012, 0.004, BLACK, 0, 0.03, 0.006); for (const s of [-1, 1]) for (const y of [-0.045, 0.105]) p.cyl(0.009, 0.009, 0.009, 6, STEEL_D, s * 0.022, y, 0.016, Math.PI / 2, 0, 0);
      p.rod(0, 0, 0.01, 0, 0, 1, 0.0165, 8, BLACK); p.sphere(0.026, 8, 6, BLACK, 0, 0, 1.012);
      p.cbox(0.05, 0.09, 0.01, 0.003, BLACK, 0, 0.42, 0.005); p.rod(0, 0.42, 0.012, 0, 0.012, 0.78, 0.0065, 6, BLACK); p.rod(0, 0.3, 0.241, 0, 0.255, 0.327, 0.012, 6, BLACK_L);
      for (const z of [0.22, 0.86]) p.torus(0.017, 0.004, 4, 8, Math.PI * 2, BLACK, 0, -0.026, z, 0, Math.PI / 2, 0);
      return p.done();
    },
    /* A portico's hanging lantern, its origin on the ceiling: a rose, 0.4 m of rod, six panes in a tapered frame, three candle
       tubes behind them, a domed cap, a finial. 0.98 m from ceiling to tip. */
    pendant: function () {
      const p = DKp(), B = BLACK, Y = -0.72;
      p.lathe([[0.062, 0], [0.06, -0.012], [0.03, -0.026], [0.012, -0.04]].reverse(), 14, B, 0, 0, 0);
      p.cyl(0.0065, 0.0065, 0.4, 6, B, 0, -0.23, 0); p.torus(0.017, 0.0045, 5, 10, 0, B, 0, -0.445, 0, 0, 0, 0);
      p.lathe([[0.158, 0.17], [0.15, 0.186], [0.118, 0.205], [0.07, 0.226], [0.034, 0.244], [0.026, 0.256], [0.03, 0.262], [0, 0.268]], 12, B, 0, Y, 0);
      p.cyl(0.13, 0.102, 0.34, 6, WARM, 0, Y, 0);
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, c = Math.sin(a), d = Math.cos(a); p.rod(c * 0.104, Y - 0.17, d * 0.104, c * 0.133, Y + 0.172, d * 0.133, 0.0062, 4, B); }
      p.cyl(0.139, 0.139, 0.016, 6, B, 0, Y + 0.168, 0); p.cyl(0.112, 0.108, 0.018, 6, B, 0, Y - 0.172, 0);
      p.lathe([[0, -0.262], [0.012, -0.256], [0.016, -0.243], [0.008, -0.232], [0.02, -0.218], [0.06, -0.196], [0.1, -0.18]], 12, B, 0, Y, 0);
      return p.done();
    },
    // a canopy's downlight, its origin on the soffit: a short can, a rim, the lens set up inside it
    downlight: function () {
      const p = DKp();
      p.cyl(0.052, 0.052, 0.085, 18, BLACK_L, 0, -0.0425, 0); p.torus(0.05, 0.0045, 5, 18, 0, BLACK, 0, -0.085, 0, Math.PI / 2, 0, 0); p.cyl(0.04, 0.04, 0.004, 16, WARM, 0, -0.086, 0);
      return p.done();
    },
    /* A workshop's flue: 0.3 m of spun steel on a flashed curb, a storm collar, clamp bands at the joints, two stays and a
       rain cap standing clear of its mouth. */
    flue: function () {
      const p = DKp(), S = 0xb3b8bb, S2 = 0x8f9599;
      p.cbox(0.72, 0.3, 0.72, 0.02, S2, 0, 0.15, 0); p.cbox(0.8, 0.04, 0.8, 0.012, 0x4d5256, 0, 0.32, 0);
      p.cyl(0.16, 0.27, 0.16, 18, S2, 0, 0.42, 0); p.cyl(0.15, 0.15, 2.7, 18, S, 0, 1.75, 0); p.cyl(0.155, 0.21, 0.06, 18, S2, 0, 0.55, 0);
      for (const y of [1.15, 2.1]) p.cyl(0.156, 0.156, 0.045, 18, S2, 0, y, 0);
      p.cyl(0.135, 0.135, 0.012, 16, 0x1c1d1e, 0, 3.1, 0);
      for (let i = 0; i < 3; i++) { const a = i * 2.094; p.box(0.025, 0.26, 0.004, S2, Math.cos(a) * 0.15, 3.16, Math.sin(a) * 0.15, 0, -a + Math.PI / 2, 0); }
      p.cyl(0.02, 0.27, 0.12, 18, S, 0, 3.33, 0); p.cyl(0.27, 0.27, 0.012, 18, S2, 0, 3.266, 0);
      for (const s of [-1, 1]) p.rod(0, 2.1, 0, s * 0.9, 0.02, -0.9, 0.007, 5, S2);
      return p.done();
    },
    /* ROOF PLANT, also stood by world/building_dress.js on every flat roof: a 5-ton packaged unit, a 2.3 x 1.2 m cabinet on a
       0.34 m curb. */
    rtu: function () {
      const p = DKp(), GALV = 0x8f9498, FLASH = 0x4a4843, CAB = 0xc6c3b8, CAB_D = 0xaeaba1, COIL = 0x4f5254, LOUV = 0x9b988f, GRILLE = 0x26292c, GAS = 0xcfa52a, CONDUIT = 0x7b7f83;
      p.box(2.24, 0.1, 1.16, FLASH, 0, 0.05, 0);                    // membrane turned up the curb
      p.box(2.14, 0.34, 1.06, GALV, 0, 0.17, 0);                    // roof curb
      p.box(2.3, 1.05, 1.2, CAB, 0, 0.865, 0);                      // cabinet
      p.box(2.34, 0.04, 1.24, CAB_D, 0, 1.41, 0);                   // top panel lip
      // CONDENSER SECTION (x 0.2..1.15): coil behind louvres on three sides
      for (const s of [-1, 1]) p.box(0.9, 0.78, 0.012, COIL, 0.67, 0.86, s * 0.606);
      p.box(0.012, 0.78, 1.0, COIL, 1.156, 0.86, 0);
      for (let i = 0; i < 5; i++) {
        const y = 0.54 + i * 0.15;
        for (const s of [-1, 1]) p.box(0.9, 0.022, 0.035, LOUV, 0.67, y, s * 0.62, s * 0.5, 0, 0);
        p.box(0.035, 0.022, 1.0, LOUV, 1.17, y, 0, 0, 0, -0.5);
      }
      // condenser fan in the top panel: shroud, dark grille, hub, finger guard
      p.cyl(0.40, 0.40, 0.1, 14, CAB_D, 0.67, 1.46, 0);
      p.cyl(0.37, 0.37, 0.012, 14, GRILLE, 0.67, 1.514, 0);
      p.cyl(0.07, 0.07, 0.03, 10, 0x3a3d40, 0.67, 1.53, 0);
      for (const a of [Math.PI / 4, -Math.PI / 4]) p.box(0.74, 0.014, 0.022, 0x6d7074, 0.67, 1.53, 0, 0, a, 0);
      p.torus(0.25, 0.009, 3, 14, 0, 0x6d7074, 0.67, 1.53, 0, Math.PI / 2, 0, 0);
      // SUPPLY/RETURN SECTION (x -1.15..0.2): screwed service panels + handles
      for (const s of [-1, 1]) {
        for (const x of [-0.5, 0.2]) p.box(0.016, 0.92, 0.008, CAB_D, x, 0.86, s * 0.604);
        p.box(0.12, 0.03, 0.02, 0x55585b, -0.85, 0.9, s * 0.61);
      }
      // outside-air intake under a sloped rain hood on the -x end
      p.box(0.012, 0.36, 0.86, COIL, -1.156, 0.98, 0);
      p.box(0.34, 0.03, 0.96, CAB_D, -1.29, 1.2, 0, 0, 0, 0.62);
      for (const s of [-1, 1]) p.box(0.3, 0.3, 0.02, CAB_D, -1.27, 1.03, s * 0.47);
      // fused disconnect on the +z face with its conduit down to the deck
      p.box(0.26, 0.34, 0.12, 0x8a8e91, -0.95, 0.72, 0.66);
      p.cyl(0.022, 0.022, 0.56, 6, CONDUIT, -0.95, 0.3, 0.68);            // down to the deck
      // yellow GAS LINE: out of the -z face, down, along a pipe stand, into a boot
      p.cyl(0.024, 0.024, 0.36, 6, GAS, -0.5, 0.7, -0.78, Math.PI / 2, 0, 0);
      p.cyl(0.024, 0.024, 0.52, 6, GAS, -0.5, 0.45, -0.96);
      p.cyl(0.024, 0.024, 1.12, 6, GAS, -1.06, 0.2, -0.96, 0, 0, Math.PI / 2);
      p.box(0.1, 0.176, 0.2, 0x2b2b2b, -1.2, 0.088, -0.96);           // rubber pipe block
      p.cyl(0.024, 0.024, 0.2, 6, GAS, -1.62, 0.1, -0.96);
      p.cyl(0.05, 0.08, 0.1, 8, FLASH, -1.62, 0.05, -0.96);          // penetration boot
      return p.done();
    },
    // an upblast exhaust fan (a kitchen's, a toilet's) on its own curb
    fan: function () {
      const p = DKp(), GALV = 0x8f9498, FLASH = 0x4a4843, ALU = 0xb3b7b9, ALU_D = 0x8e9294;
      p.box(0.72, 0.08, 0.72, FLASH, 0, 0.04, 0);
      p.box(0.62, 0.3, 0.62, GALV, 0, 0.15, 0);
      p.box(0.7, 0.03, 0.7, ALU_D, 0, 0.315, 0);                      // curb cap
      p.cyl(0.27, 0.31, 0.14, 16, ALU, 0, 0.4, 0);                   // windband
      p.cyl(0.2, 0.2, 0.2, 16, ALU, 0, 0.57, 0);                     // motor housing
      p.cyl(0.46, 0.46, 0.03, 18, ALU_D, 0, 0.66, 0);                // hood rim
      p.cyl(0.12, 0.46, 0.2, 18, ALU, 0, 0.77, 0);                   // spun hood
      p.cyl(0.09, 0.12, 0.05, 12, ALU_D, 0, 0.895, 0);               // cap
      return p.done();
    },
    // the same for a shop's lit blade 1.1 m long, its middle 1.04 m from the wall: the arm runs over the fascia, two straps take the case's top
    bladeArm: function () {
      const p = DKp();
      p.cbox(0.09, 0.22, 0.012, 0.004, BLACK, 0, 0.02, 0.006); for (const s of [-1, 1]) for (const y of [-0.06, 0.1]) p.cyl(0.01, 0.01, 0.009, 6, STEEL_D, s * 0.028, y, 0.016, Math.PI / 2, 0, 0);
      p.rod(0, 0, 0.01, 0, 0, 1.6, 0.0212, 10, BLACK); p.sphere(0.032, 8, 6, BLACK, 0, 0, 1.615);
      p.cbox(0.06, 0.1, 0.01, 0.003, BLACK, 0, 0.5, 0.005); p.rod(0, 0.5, 0.012, 0, 0.016, 1.3, 0.008, 6, BLACK);
      for (const z of [0.74, 1.34]) { p.cyl(0.029, 0.029, 0.034, 10, BLACK, 0, 0, z, Math.PI / 2, 0, 0); p.box(0.008, 0.15, 0.03, BLACK, 0, -0.08, z); p.box(0.07, 0.008, 0.05, BLACK, 0, -0.142, z); }
      return p.done();
    },
  };

  // from the street (a phone: core/drawpack.js plainForms): the fitting's own bulk
  const L = function (hex, w, h, d, y, z) { return { box: [w, h, d], at: [0, y, z], hex: hex }; };
  const FAR = {
    lantern: { err: 0.03, reach: 0.25, r: 0.25, parts: [{ tube: [0.075, 0.2], at: [0, 0.01, 0.115], hex: 0xb9ab8c }, L(BLACK, 0.15, 0.05, 0.15, 0.14, 0.115), L(BLACK, 0.1, 0.18, 0.05, 0, 0.025)] },
    sconce: { err: 0.02, reach: 0.2, r: 0.2, parts: [{ tube: [0.054, 0.26], at: [0, 0, 0.082], hex: BLACK_L }] },
    wallpack: { err: 0.03, reach: 0.25, r: 0.3, parts: [L(BRONZE, 0.31, 0.15, 0.14, 0.02, 0.07), L(0x9ea3a5, 0.23, 0.01, 0.09, -0.06, 0.09)] },
    bulkhead: { err: 0.02, reach: 0.15, r: 0.2, parts: [L(STEEL_D, 0.13, 0.13, 0.05, 0, 0.025), L(0xb9ab8c, 0.09, 0.09, 0.11, 0, 0.11)] },
    barn: { err: 0.03, reach: 0.4, r: 0.6, parts: [{ tube: [0.15, 0.1], at: [0, -0.1, 0.53] }, L(PAINT, 0.025, 0.025, 0.5, 0.12, 0.25)] },
    hood: { err: 0.03, reach: 0.7, r: 0.8, parts: [{ box: [1, 0.02, 0.64], at: [0, 0.08, 0.31], turn: [0.237, 0, 0] }, L(PAINT, 1, 0.055, 0.02, -0.018, 0.62)] },
    pipeHead: { err: 0.03, reach: 0.3, r: 0.4, parts: [L(PAINT, 0.3, 0.19, 0.21, -0.02, 0.125), L(PAINT, 0.13, 0.12, 0.11, -0.17, 0.12), L(PAINT, 0.07, 0.2, 0.07, -0.31, 0.09)] },
    pipeRun: { err: 0.012, reach: 1, r: 1, y: 0.5, parts: [{ tube: [0.0385, 1], at: [0, 0.5, 0.078] }] },
    pipeFoot: { err: 0.03, reach: 0.3, r: 0.6, parts: [L(PAINT, 0.07, 0.24, 0.07, 0.28, 0.085), L(PAINT, 0.07, 0.07, 0.16, 0.13, 0.15), L(0x8f8b82, 0.32, 0.05, 0.62, 0.025, 0.36)] },
    meter: { err: 0.03, reach: 0.4, r: 1.9, parts: [L(0x9ca1a3, 0.3, 0.47, 0.12, -0.03, 0.06), { box: [0.2, 0.32, 0.1], at: [0.31, -0.02, 0.054], hex: 0x868b8e }, L(0x2f3639, 0.17, 0.17, 0.1, 0.055, 0.17), { tube: [0.0265, 1.55], at: [0, 0.98, 0.055], hex: STEEL }, L(STEEL, 0.035, 1.3, 0.035, -0.9, 0.05)] },
    rollBox: { err: 0.04, reach: 1, r: 0.8, parts: [L(PAINT, 1, 0.34, 0.32, 0.175, 0.16)] },
    slats: { err: 0.02, reach: 1, r: 0.8, y: 0.5, parts: [L(PAINT_D, 1, 1, 0.012, 0.5, 0.006)] },
    guide: { err: 0.02, reach: 0.4, r: 0.6, y: 0.5, parts: [L(PAINT, 0.08, 1, 0.07, 0.5, 0.035)] },
    foot: { err: 0.02, reach: 0.4, r: 0.6, parts: [L(PAINT_D, 1, 0.11, 0.036, 0.055, 0.019)] },
    bollard: { err: 0.02, reach: 0.5, r: 0.7, y: 0.5, parts: [{ tube: [0.084, 1.02], at: [0, 0.53, 0], hex: 0xd9ac1c }, { tube: [0.0855, 0.09], at: [0, 0.84, 0], hex: 0xd9dad6, min: 0.09 }] },
    pendant: { err: 0.02, reach: 0.2, r: 0.6, y: -0.6, parts: [{ tube: [0.012, 0.45], at: [0, -0.22, 0], hex: BLACK, min: 0.06 }, { tube: [0.12, 0.34], at: [0, -0.72, 0], hex: 0xc9b994 }, { tube: [0.12, 0.08], at: [0, -0.51, 0], hex: BLACK }] },
    rtu: { err: 0.06, reach: 1.2, r: 1.9, y: 0.8, parts: [{ box: [2.31, 1.09, 1.21], at: [0, 0.885, 0], hex: 0xc4c1b6 }, { box: [2.18, 0.34, 1.1], at: [0, 0.17, 0], hex: 0x85898b }, { box: [0.98, 0.78, 1.25], at: [0.7, 0.86, 0], hex: 0x65686a, min: 0.3 },
          { tube: [0.4, 0.11], at: [0.67, 1.465, 0], hex: 0x55585a, min: 0.3 }, { box: [0.34, 0.33, 0.96], at: [-1.28, 1.05, 0], hex: 0xa6a399, min: 0.25 }, { box: [0.26, 0.34, 0.12], at: [-0.95, 0.72, 0.66], hex: 0x8a8e91, min: 0.2 }] },
    fan: { err: 0.06, reach: 0.7, r: 0.8, y: 0.45, parts: [{ box: [0.7, 0.33, 0.7], at: [0, 0.165, 0], hex: 0x86898c }, { tube: [0.29, 0.15], at: [0, 0.4, 0], hex: 0xb3b7b9 }, { tube: [0.2, 0.2], at: [0, 0.57, 0], hex: 0xb3b7b9 }, { tube: [0.45, 0.06], at: [0, 0.675, 0], hex: 0xa6aaac }, { tube: [0.34, 0.08], at: [0, 0.74, 0], hex: 0xb3b7b9, min: 0.08 }, { tube: [0.18, 0.13], at: [0, 0.835, 0], hex: 0xb3b7b9, min: 0.1 }] },
    flue: { err: 0.05, reach: 1, r: 2.2, y: 1.7, parts: [L(0x8f9599, 0.72, 0.34, 0.72, 0.17, 0), { tube: [0.15, 2.8], at: [0, 1.75, 0], hex: 0xb3b8bb }, { tube: [0.24, 0.1], at: [0, 3.31, 0], hex: 0xb3b8bb }] },
    signArm: { err: 0.03, reach: 0.6, r: 1.2, parts: [L(BLACK, 0.033, 0.033, 1, 0, 0.5), { box: [0.014, 0.014, 0.88], at: [0, 0.216, 0.395], turn: [0.486, 0, 0], hex: BLACK }] },
  };
  // how far each is worth sending (metres): the long ones make a wall's lines, the rest are a hand's size
  const SEEN = { hood: 130, pipeRun: 150, pipeHead: 130, pipeFoot: 80, meter: 110, rollBox: 170, slats: 90, guide: 130, foot: 90, bollard: 130, signArm: 110, barn: 110, rtu: 220, fan: 130, flue: 220 };

  /* Glass is told from metal by its uv: a strip of three texels, unlit, warm, cool. */
  const geos = {};
  function baked(kind) {
    if (geos[kind]) return geos[kind];
    if (!PROTO[kind]) return null;
    const g = PROTO[kind](), c = g.attributes.color, n = c.count, uv = new Float32Array(n * 2), w = new THREE.Color(WARM), k = new THREE.Color(COOL);
    const is = function (i, q) { return Math.abs(c.getX(i) - q.r) + Math.abs(c.getY(i) - q.g) + Math.abs(c.getZ(i) - q.b) < 0.003; };
    for (let i = 0; i < n; i++) { uv[i * 2] = is(i, w) ? 0.5 : is(i, k) ? 0.833 : 0.167; uv[i * 2 + 1] = 0.5; }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.computeBoundingSphere(); g._shared = true;
    return (geos[kind] = g);
  }
  let mat = null, lit = -1;
  function material() {
    if (mat) return mat;
    const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255, 255, 214, 156, 255, 226, 236, 255, 255]), 3, 1, THREE.RGBAFormat);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
    mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0 });
    mat._shared = true; if (CBZ.softEdge) CBZ.softEdge(mat);
    glow();
    return mat;
  }
  function glow() {
    if (!mat) return;
    const n = Math.max(0, Math.min(1, CBZ.litAmount == null ? 0 : CBZ.litAmount));
    if (Math.abs(n - lit) < 0.02 && (n === lit || (n > 0 && n < 1))) return;
    lit = n; mat.emissiveIntensity = 0.02 + 1.15 * n;
  }
  // what was hung by something that files no pools of its own (a park, a roof hut) goes up two seconds after the last of it
  let pending = [], idle = 0;
  if (CBZ.onAlways) CBZ.onAlways(8.4, function (dt) { glow(); if (pending.length && (idle += dt || 0.016) > 2) flush(); });
  const pools = [];
  if (CBZ.streamBus) CBZ.streamBus(pools, "wallFixPools");
  function hang(group, kind, x, y, z, nx, nz, o) {
    if (!PROTO[kind] || !Number.isFinite(x + y + z)) return;
    o = o || {}; idle = 0;
    pending.push({ k: kind, x: x, y: y, z: z, ry: Math.atan2(nx, nz), sx: o.w || 1, sy: o.h || 1, sz: o.d || 1, tint: o.tint == null ? 0xffffff : o.tint, _grp: group || null, _own: CBZ.poolOwner ? CBZ.poolOwner() : null });
  }
  const HEAD_FOOT = 0.41, FOOT_TOP = 0.4;
  function pipe(group, x, y0, z, nx, nz, o) {
    const t = { tint: o.tint == null ? 0x8d9296 : o.tint }, top = o.bare ? o.y1 : o.y1 - HEAD_FOOT, a = y0 + FOOT_TOP, L = top - a;
    if (!o.bare) hang(group, "pipeHead", x, o.y1, z, nx, nz, t);
    hang(group, "pipeFoot", x, y0, z, nx, nz, t);
    if (L < 0.05) return;
    const n = Math.max(1, Math.round(L / 2.4)), h = L / n;
    for (let i = 0; i < n; i++) hang(group, "pipeRun", x, a + i * h, z, nx, nz, { h: h, tint: t.tint });
  }
  function shutter(group, x, y, z, nx, nz, o) {
    const w = o.w || 3, h = o.h || 2.5, tx = nz, tz = -nx, n = Math.max(1, Math.round(h)), g = w / 2 - 0.03, t = { tint: o.tint };
    for (let i = 0; i < n; i++) hang(group, "slats", x, y + i * h / n, z, nx, nz, { w: w - 0.06, h: h / n, tint: o.tint });
    for (const s of [-1, 1]) hang(group, "guide", x + tx * g * s, y, z + tz * g * s, nx, nz, { h: h, tint: t.tint });
    hang(group, "foot", x + nx * 0.004, y, z + nz * 0.004, nx, nz, { w: w - 0.14, tint: t.tint });
  }
  // what is made of several, and what else hangs there told of it: [half width, down, up, out]
  const ROOM = { lantern: [0.11, 0.14, 0.25, 0.22], sconce: [0.07, 0.14, 0.14, 0.15], wallpack: [0.18, 0.11, 0.3, 0.17], bulkhead: [0.09, 0.09, 0.28, 0.19], barn: [0.2, 0.18, 0.22, 0.72], hood: [0.5, 0.22, 0.2, 0.63], rollBox: [0.52, 0, 0.36, 0.35], meter: [0.44, 1.6, 1.86, 0.24], signArm: [0.05, 0.05, 0.47, 1.04], bollard: [0.16, 0, 1.05, 0.16] };
  function fit(group, kind, x, y, z, nx, nz, o, into, ox, oz) {
    o = o || {};
    if (kind === "pipe") pipe(group, x, y, z, nx, nz, o); else if (kind === "shutter") shutter(group, x, y, z, nx, nz, o); else hang(group, kind, x, y, z, nx, nz, o);
    if (!into) return;
    const r = kind === "pipe" ? [0.17, 0, o.y1 - y + 0.25, 0.24] : kind === "shutter" ? [o.w / 2, 0, o.h, 0.08] : ROOM[kind]; if (!r) return;
    const hw = r[0] * (kind === "shutter" ? 1 : o.w || 1), d = r[3] * (o.d || 1), X = x - (ox || 0), Z = z - (oz || 0), ax = Math.abs(nz) * hw, az = Math.abs(nx) * hw;
    into.push([Math.min(X - ax, X + nx * d - ax), Math.max(X + ax, X + nx * d + ax), y - r[1], y + r[2], Math.min(Z - az, Z + nz * d - az), Math.max(Z + az, Z + nz * d + az)]);
  }

  function flush() {
    if (!pending.length) return;
    const batch = pending; pending = [];
    if (CBZ.poolsByOwner) CBZ.poolsByOwner(batch, poolsOf); else poolsOf(batch, null);
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
  function poolsOf(batch, owner) {
    let root = null;
    for (const r of batch) if (r._grp) { root = CBZ.poolIdentityHost ? CBZ.poolIdentityHost(r._grp) : r._grp.parent; if (root) break; }
    if (!root || root === CBZ.scene) root = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    if (!root) return;
    // (the pack sends fitting by fitting, core/drawpack.js: a small cell only costs draws)
    const phone = CBZ.deviceClass === "phone", C = CBZ.CONFIG && CBZ.CONFIG.DRAW_PACK, cell = phone ? 192 : C && C !== "0" ? 512 : 128, by = new Map();
    for (const r of batch) { const k = r.k + "|" + Math.floor(r.x / cell) + "," + Math.floor(r.z / cell); let a = by.get(k); if (!a) by.set(k, a = []); a.push(r); r._grp = null; }
    by.forEach(function (recs) {
      const kind = recs[0].k, src = baked(kind), g = new THREE.BufferGeometry(), im = new THREE.InstancedMesh(g, material(), recs.length);
      for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);      // (one copy of the corners, bounds of its own)
      const box = new THREE.Box3(); let big = 1;
      recs.forEach(function (r, i) {
        im.setMatrixAt(i, _m.compose(_p.set(r.x, r.y, r.z), _q.setFromAxisAngle(_Y, r.ry), _s.set(r.sx, r.sy, r.sz))); im.setColorAt(i, _c.setHex(r.tint));
        box.expandByPoint(_p); big = Math.max(big, r.sx, r.sy, r.sz);
      });
      g.boundingSphere = src.boundingSphere;
      im._cbzCellSphere = im.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); im.boundingSphere.radius += (src.boundingSphere.radius + src.boundingSphere.center.length()) * big;
      im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
      im.name = "wallfix-" + kind; im.frustumCulled = true; im.castShadow = false; im.receiveShadow = true;
      im.userData.worldSpacePool = "wallFix"; im.userData.packFar = 1; im.userData.drawDist = (SEEN[kind] || 75) * (CBZ.isMobileDevice ? 0.7 : 1);
      root.add(im); pools.push(im);
      if (CBZ.poolGive) CBZ.poolGive(im, owner);
      if (CBZ.plainForms && FAR[kind]) CBZ.plainForms.add(im, FAR[kind]);
    });
  }

  CBZ.wallFix = {
    hang: hang, fit: fit, flush: flush, proto: baked, far: function (kind) { return FAR[kind]; }, kinds: function () { return Object.keys(PROTO); }, material: material,
    stats: function () { const o = { pending: pending.length, pools: pools.length, tris: {} }; for (const p of pools) if (p) o[p.name] = (o[p.name] || 0) + p.count; for (const k in geos) o.tris[k] = geos[k].attributes.position.count / 3; return o; },
  };
})();
