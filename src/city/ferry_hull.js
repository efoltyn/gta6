/* THE FERRY: thirty-four metres, white over dark blue, a covered deck with benches between two open sides, a stair to the upper deck
   and the wheelhouse on it. One hull of the registry like every other boat (world/water_hulls.js): it can be walked on while it
   moves, steered from its wheel, and stolen. Who runs it and when: src/frontier/sea_lanes.js. From afar: tools/far-boats.mjs.

   A pier ends at its side: MAIN is as high over the water as a pier's planks and a step, and there is a gate in the bulwark
   amidships on either side (z -2 to 2) with a sill a foot wide outside it.
   LOAD: after world/water_hulls.js                                                                                          */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.marineHulls) return;
  const L = 34, B = 4.5, MAIN = 1.0, UP = 3.62, KEEL = -1.7, GATE = 2;
  // half the beam at z: full to z 8, then in to the stem
  const half = function (z) { const u = Math.max(0, Math.min(1, (z - 7) / 10)); return B * Math.sqrt(Math.max(0, 1 - Math.pow(u, 2.2))); };
  const C = { hull: 0x1d3a5c, red: 0x7c2b25, white: 0xe9ebe8, deck: 0x5f6f66, wood: 0x9a7650, dark: 0x23282c, steel: 0x9aa3a6, orange: 0xe06a1f, glass: 0x4b6672, yellow: 0xd9a531 };

  function build() {
    const pos = [], nor = [], col = [], b = new THREE.Group(), c = new THREE.Color();
    const tri = function (p, q, r, hex) {
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; c.set(hex);
      for (const v of [p, q, r]) { pos.push(v[0], v[1], v[2]); nor.push(x, y, z); col.push(c.r, c.g, c.b); }
    };
    const quad = function (p, q, r, s, hex) { tri(p, q, r, hex); tri(p, r, s, hex); };
    const box = function (hex, x, y, z, w, h, d, rx) {
      const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); if (rx) g.rotateX(rx); g.translate(x, y, z); c.set(hex);
      const P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(c.r, c.g, c.b); } g.dispose();
    };
    // ---- the shell: red under water, blue to the deck, a white line, the bulwark; its inside; the deck
    const Z = []; for (let z = -L / 2; z < 7; z += 4) Z.push(z); for (let i = 0; i <= 12; i++) Z.push(7 + 10 * Math.pow(i / 12, 0.8));
    const T = MAIN + 0.95;
    for (let i = 0; i + 1 < Z.length; i++) {
      const a = Z[i], d = Z[i + 1], p = half(a), q = half(d), k = function (w) { return Math.max(0, w * 0.72 - 0.05); };
      for (const s of [1, -1]) {
        const Q = function (x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3, hex) { const A = [s * x0, y0, z0], E = [s * x1, y1, z1], F = [s * x2, y2, z2], G = [s * x3, y3, z3]; if (s < 0) quad(A, E, F, G, hex); else quad(A, G, F, E, hex); };
        Q(k(p), KEEL, a, k(q), KEEL, d, q, -0.05, d, p, -0.05, a, C.red);
        Q(p, -0.05, a, q, -0.05, d, q, MAIN - 0.16, d, p, MAIN - 0.16, a, C.hull);
        Q(p, MAIN - 0.16, a, q, MAIN - 0.16, d, q, MAIN, d, p, MAIN, a, C.white);
        tri([0, MAIN, a], s > 0 ? [s * q, MAIN, d] : [s * p, MAIN, a], s > 0 ? [s * p, MAIN, a] : [s * q, MAIN, d], C.deck); tri([0, MAIN, a], s > 0 ? [0, MAIN, d] : [s * q, MAIN, d], s > 0 ? [s * q, MAIN, d] : [0, MAIN, d], C.deck);
      }
    }
    // the bulwark, open at the gate
    const run = function (a, d) { const n = Math.max(1, Math.round((d - a) / 2)); for (let i = 0; i < n; i++) { const u = a + (d - a) * i / n, v = a + (d - a) * (i + 1) / n, p = half(u), q = half(v); for (const s of [1, -1]) { const A = [s * p, MAIN, u], E = [s * q, MAIN, v], F = [s * q, T, v], G = [s * p, T, u]; quad(A, E, F, G, s < 0 ? C.hull : C.white); quad(A, G, F, E, s < 0 ? C.white : C.hull); } } };
    run(-L / 2, -GATE); run(GATE, L / 2);
    quad([-B, KEEL + 0.7, -L / 2], [-B, T, -L / 2], [B, T, -L / 2], [B, KEEL + 0.7, -L / 2], C.hull); quad([-B, T, -L / 2 + 0.02], [-B, MAIN, -L / 2 + 0.02], [B, MAIN, -L / 2 + 0.02], [B, T, -L / 2 + 0.02], C.white);
    for (const s of [1, -1]) {
      box(C.steel, s * B, T + 0.04, -9.5, 0.14, 0.08, 15); box(C.steel, s * B, T + 0.04, 4.6, 0.14, 0.08, 5.2);
      box(C.yellow, s * (B + 0.16), MAIN - 0.05, 0, 0.36, 0.1, GATE * 2); for (const z of [-GATE, GATE]) box(C.yellow, s * B, MAIN + 0.5, z, 0.16, 1.0, 0.16);
      for (const z of [-12, -7, 7]) box(C.dark, s * (half(z) + 0.1), 0.35, z, 0.22, 0.9, 0.5);                // fenders
      // the posts that carry the upper deck, a low wall with a rail between them, benches along it
      for (const z of [-11.6, -8, -4.6, 3, 6.6]) box(C.white, s * 3.25, (MAIN + UP) / 2, z, 0.2, UP - MAIN - 0.1, 0.2);
      box(C.wood, s * 2.9, MAIN + 0.45, -8.1, 0.5, 0.07, 6.2); box(C.white, s * 3.18, MAIN + 0.42, -8.1, 0.08, 0.84, 6.8); box(C.wood, s * 3.1, MAIN + 0.8, -8.1, 0.06, 0.42, 6.2); box(C.dark, s * 2.9, MAIN + 0.21, -8.1, 0.36, 0.42, 5.8);
      box(C.wood, s * 2.9, MAIN + 0.45, 4.8, 0.5, 0.07, 3.0); box(C.white, s * 3.18, MAIN + 0.42, 4.8, 0.08, 0.84, 3.4); box(C.dark, s * 2.9, MAIN + 0.21, 4.8, 0.36, 0.42, 2.7);
      // up there: rails, benches, a boat each side
      box(C.steel, s * 3.85, UP + 1.0, -2.6, 0.07, 0.07, 18.8); box(C.steel, s * 3.85, UP + 0.55, -2.6, 0.05, 0.05, 18.8); for (let z = -12; z <= 7; z += 1.9) box(C.steel, s * 3.85, UP + 0.5, z, 0.06, 1.0, 0.06);
      box(C.orange, s * 3.0, UP + 0.75, -8.6, 1.1, 0.75, 3.6); box(C.dark, s * 3.0, UP + 0.2, -8.6, 0.9, 0.4, 2.6);
    }
    // the engine casing with the stair's back to it, and the funnel over it
    box(C.white, 0, (MAIN + UP) / 2, -8.4, 1.9, UP - MAIN, 3.4); box(C.hull, 0, UP + 1.25, -8.4, 1.6, 2.5, 2.4); box(C.yellow, 0, UP + 1.75, -8.4, 1.64, 0.5, 2.44); box(C.dark, 0, UP + 2.55, -8.4, 1.3, 0.2, 2.0);
    // the upper deck: a hole aft for nothing, the stair comes up behind it
    box(C.deck, 0, UP - 0.07, -2.5, 7.8, 0.14, 19); box(C.white, 0, UP - 0.2, -2.5, 7.9, 0.16, 19.1);
    for (const z of [-3.4, -1.6, 0.2]) { box(C.wood, 0, UP + 0.45, z, 3.6, 0.07, 0.5); box(C.wood, 0, UP + 0.78, z - 0.24, 3.6, 0.4, 0.06); for (const x of [-1.5, 0, 1.5]) box(C.dark, x, UP + 0.21, z, 0.08, 0.42, 0.4); }
    // the stair: from the stern deck up, along the starboard side
    const n = 13; for (let i = 0; i < n; i++) box(C.steel, 2.4, MAIN + (UP - MAIN) * (i + 0.9) / n, -16 + 4 * (i + 0.5) / n, 1.3, 0.06, 0.34); for (const s of [-1, 1]) box(C.white, 2.4 + s * 0.7, (MAIN + UP) / 2 + 0.55, -14, 0.06, 0.08, Math.hypot(4, UP - MAIN), -Math.atan2(UP - MAIN, 4));
    // ---- the wheelhouse: glass all round over a low wall, open behind
    const H = UP + 2.35; box(C.white, 0, H, 5.0, 4.9, 0.16, 4.3); box(C.white, 0, UP + 0.5, 6.7, 4.4, 1.0, 0.1); for (const s of [-1, 1]) { box(C.white, s * 2.2, UP + 0.5, 5.0, 0.1, 1.0, 3.5); for (const z of [3.3, 5.0, 6.7]) box(C.white, s * 2.2, UP + 1.65, z, 0.12, 1.4, 0.12); box(C.white, s * 1.6, UP + 1.17, 3.3, 1.2, 2.34, 0.1); box(C.white, s * 0.75, UP + 1.65, 6.7, 0.1, 1.4, 0.1); }
    box(C.dark, 0, UP + 0.55, 6.2, 2.6, 1.1, 0.7); box(C.steel, 0, UP + 1.13, 6.15, 2.4, 0.05, 0.6); box(C.steel, 0, UP + 1.02, 5.78, 0.07, 0.07, 0.2);
    box(C.steel, 0, H + 1.7, 4.2, 0.12, 3.4, 0.12); box(C.steel, 0, H + 1.5, 4.2, 1.6, 0.08, 0.1); box(C.white, 0, H + 0.6, 4.7, 1.7, 0.16, 0.3); box(C.orange, 0, H + 3.4, 4.2, 0.2, 0.2, 0.2);
    // the anchor's windlass on the foredeck, bitts
    box(C.dark, 0, MAIN + 0.35, 12.6, 1.1, 0.7, 0.8); for (const s of [-1, 1]) for (const z of [-15.6, 11]) box(C.dark, s * Math.min(3.4, half(z) - 0.8), MAIN + 0.25, z, 0.25, 0.5, 0.5);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, name: "ferry" })); m.name = "ferry hull"; m.castShadow = m.receiveShadow = true; b.add(m);
    const w = new THREE.Mesh(new THREE.BoxGeometry(4.3, 1.3, 0.03), new THREE.MeshLambertMaterial({ color: C.glass, transparent: true, opacity: 0.32, name: "ferry glass" })); w.position.set(0, UP + 1.65, 6.72); w.name = "ferry glass"; b.add(w);
    // her helm: a wheel that turns, three panes and a compass (world/water_dash.js)
    const kit = CBZ.marineHulls && CBZ.marineHulls.kit;
    if (kit && kit.addScreen) {
      kit.addWheel(b, "helm-wheel", 0.27, 0, UP + 1.02, 5.66, kit.M.dark(), 5).rotation.x = Math.PI / 2 - 0.12;
      for (const x of [-0.74, 0, 0.74]) kit.addScreen(b, x, UP + 1.36, 6.08, 0.58, 0.30, 0, kit.M.screen(), 0.3);
      kit.addCompass(b, 0.42, UP + 1.24, 5.96, 0.07, 0.1); kit.mergeByMaterial(b);
    }
    b.userData.vehicleDims = { width: B * 2, length: L, height: 6 }; b.userData.wheels = [];
    return b;
  }

  const walls = [], wall = function (x, z, w, d, y0, y1) { walls.push({ x: x, z: z, w: w, d: d, y0: y0, y1: y1 }); };
  for (const s of [-1, 1]) {
    wall(s * 4.44, -9.5, 0.14, 15, MAIN, MAIN + 1); wall(s * 4.44, 4.6, 0.14, 5.2, MAIN, MAIN + 1);
    for (let z = 7.4; z < 16.4; z += 1.1) wall(s * (half(z + 0.5) - 0.05), z + 0.5, 0.3, 1.15, MAIN, MAIN + 1);
    wall(s * 3.05, -8.1, 0.62, 6.4, MAIN, MAIN + 0.95); wall(s * 3.05, 4.8, 0.62, 3.2, MAIN, MAIN + 0.9);
    wall(s * 3.85, -2.6, 0.1, 18.8, UP, UP + 1); wall(s * 3.0, -8.6, 1.1, 3.6, UP, UP + 1.2);
    wall(s * 2.2, 5.0, 0.12, 3.5, UP, UP + 2.3); wall(s * 1.6, 3.3, 1.2, 0.12, UP, UP + 2.3); wall(2.4 + s * 0.72, -14, 0.06, 4, MAIN, UP + 0.9);
  }
  wall(0, -16.94, 9, 0.14, MAIN, MAIN + 1); wall(0, -8.4, 1.9, 3.4, MAIN, UP + 2.5); wall(0, 6.7, 4.4, 0.12, UP, UP + 2.3); wall(0, 6.2, 2.6, 0.7, UP, UP + 1.15); wall(0, 12.6, 1.1, 0.8, MAIN, MAIN + 0.7);
  wall(-1.05, -12, 5.6, 0.1, UP, UP + 1); wall(3.5, -12, 0.7, 0.1, UP, UP + 1); wall(0, 7.0, 7.7, 0.1, UP, UP + 1);
  for (const z of [-3.4, -1.6, 0.2]) wall(0, z, 3.6, 0.5, UP, UP + 0.5);
  const decks = [{ x: 0, z: -4.6, w: 8.9, d: 24.8, top: MAIN }, { x: 0, z: 0, w: 9.7, d: GATE * 2, top: MAIN }, { x: 0, z: -2.5, w: 7.8, d: 19, top: UP },
    { x: 2.4, z: -14, w: 1.3, d: 4, top: UP, ramp: { axis: "z", z0: -16, z1: -12, y0: MAIN, y1: UP } }];
  for (let z = 7.8; z < 16.4; z += 1.2) decks.push({ x: 0, z: z + 0.6, w: half(z + 0.6) * 2, d: 1.2, top: MAIN });

  CBZ.marineHulls.register("ferry", {
    label: "Ferry", marque: "Dawn Line", model: "Dawn Line Ferry", scenery: true, build: build,
    deck: { decks: decks, walls: walls, riders: true, yaw: true, camYaw: false, bodyYaw: true, tilt: true, onLeave: "upward", id: "ferry-decks" },
    hull: {
      loa: L, beam: B * 2, draft: 1.7, massT: 190, freeboard: MAIN, topKts: 36, cruiseKts: 32, planeKts: 0, canPlane: false, accel0: 0.55, humpFrac: 0.7,
      steerKind: "rudder", steerLock: 0.4, steerRate: 2.0, yawRate: 0.20, yawAccel: 0.10, yawDamp: 0.7, pivotAft: 9, thrusterYaw: 0.10, swayL: 0.7, swayQ: 0.12,
      trimRestDeg: 0.1, trimHumpDeg: 0.8, trimPlaneDeg: 0.4, heelSign: 1, heelGain: 0.012, maxHeel: 0.05, rideAbove: 0.02, waveGain: 0.12, slamV: 8,
      deckY: MAIN, boardY: MAIN, sternOffset: L / 2, helm: { x: 0, y: UP + 1.62, z: 5.1 }, wakeScale: 4, audio: "truck",
      stab: { gm: 2.2, phiV: 1.4, freeboard: MAIN + 0.9, swampT: 400, crew: 1, seats: [{ x: 0, y: UP, z: 5.0, yaw: 0 }] },
    },
    feel: { accel: 0.2, top: 0.7, turn: 0.2, drift: 0.7, roll: 0.3 },
  });
  // what the makers of vehicles ask for: a record, no catalogue entry (nobody sells one)
  CBZ.ferryModel = { name: "Dawn Line Ferry", value: 900000, rarity: 1, color: 0xe9ebe8, s: 1, body: "boat", detailStyle: "ferry", designStyle: "ferry", marine: true, loa: L, beam: B * 2 };
  CBZ.ferryMain = MAIN; CBZ.ferryUpper = UP;
})();
