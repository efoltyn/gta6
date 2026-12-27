/* ============================================================
   city/apronkit.js: THE MACHINES OF AN AIRFIELD. What stands on an apron and in a cargo hall, each a real type:
     tug       a conventional pushback tractor: ballast hull, open cockpit under a canopy, tow jaws at both ends
     tractor   the small baggage tractor and cart(...)  the covered trolley behind it, loaded
     catering  a cab-over whose box climbs on a scissor        bowser   an oval tank with its pump cabinet and reels
     stairs    an airstairs truck                              forklift a counterbalanced truck (never drives: no live wheels)
     followMe  the yellow SUV with the board on its roof       crashTender  the city's engine, folded into few meshes
   and, off the same bench, a farm's: CBZ.farmBodies.tractor(tone) / trailer() / harrow() / waterTruck(tone) -> a group of
   three or four meshes, its nose +z, the tractor's back axle at z -0.75 and what it draws in that same frame.
   And a port's and a yard's: CBZ.yardBodies.reachStacker(len, lift) / boxTruck() / logLoader().

   CBZ.airsideBodies.<name>(tone) -> { grp, wheels, beacon, mast, dims }; city/airside.js routes, crews and drives them.
   SEATS there names where each driver's feet and cushion are; the cockpits here are built round those numbers.
   Nothing that drives stands over 2.2 m (the jet bridges clear 2.3), so the catering box only climbs at a stand.
   Hard parts are one mesh a machine (city/machinekit.js) and every body is made once and shared.            */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, M = CBZ && CBZ.machine;
  if (!THREE || !M) return;
  const PI = Math.PI, h01 = CBZ.hash01;
  const W = [0xe4e5e2, "gloss"], DK = [0x33373c, "satin"], GREY = [0x5a6067, "satin"];
  const shade = (c, k) => [16, 8, 0].reduce((v, s) => v | Math.min(255, Math.round(((c >> s) & 255) * k)) << s, 0);

  // ---- WHAT IS LIVE ------------------------------------------------------
  let mats = null;
  function matsOf() {
    if (mats) return mats; const K = CBZ.cityCarKit, v = CBZ.vehicleMat;
    return mats = { glass: K ? K.glassMat() : v("glass", 0x1d3a4a), front: K ? K.lightFrontMat() : CBZ.cmat(0xfff2cc), tail: K ? K.lightTailMat() : CBZ.cmat(0xa01818) };
  }
  const made = new Map();
  // a body's meshes, drawn once: whoever asks again gets new meshes on the same geometry
  function parts(root, key, draw) {
    let L = made.get(key);
    if (!L) { const b = M.bag(), h = new THREE.Group(); draw(b); b.build(h, matsOf(), { name: "apron" }); L = h.children.slice(); for (const o of L) { o.geometry._shared = true; o.userData.airsidePart = true; if (o.material === mats.glass) o.renderOrder = 1; } made.set(key, L); }
    for (const o of L) root.add(o.clone());
    return root;
  }
  function wheel(rig, x, z, r, w, o) {
    const m = new THREE.Mesh(M.wheelGeo(r, w, o), M.hardMat()); m.position.set(x, r, z); m.rotation.z = x > 0 ? -PI / 2 : PI / 2; m.castShadow = false;
    m.userData.airsidePart = m.userData.playerWheel = true; rig.grp.add(m); rig.wheels.push(m);
  }
  // each beacon flashes its own material (airside.js writes its emissive)
  let dome = null;
  function beacon(rig, x, y, z) {
    if (!dome) { const b = M.bag(); b.lathe("white", [[0.075, 0], [0.075, 0.05], [0.066, 0.095], [0.035, 0.115], [0, 0.118]], 0, 0, 0, "y", { seg: 14 }); dome = b.geometry(""); dome.deleteAttribute("color"); dome._shared = true; }
    const m = CBZ.mat(0xffb648, { emissive: 0xffb648, ei: 0.9 }), q = new THREE.Mesh(dome, m); q.position.set(x, y, z); q.castShadow = false; q.userData.airsidePart = true; q.userData.beaconMat = m; rig.grp.add(q); rig.beacon = m;
  }
  const rigOf = (width, length, height, wheelbase) => ({ grp: new THREE.Group(), wheels: [], beacon: null, dims: { width: width, length: length, height: height, wheelbase: wheelbase } });

  // ---- SHARED PARTS ------------------------------------------------------
  function seat(b, x, y, z, w) {                                          // y: the top of the cushion
    w = w || 0.5; b.box("seat", w, 0.11, 0.48, x, y - 0.055, z, { r: 0.04 }); b.box("seat", w * 0.96, 0.52, 0.1, x, y + 0.27, z - 0.255, { r: 0.04, rx: -0.12 }); for (const s of [-1, 1]) b.box("matte", 0.07, 0.4, 0.05, x + s * w * 0.4, y + 0.25, z - 0.2, { r: 0.02, rx: -0.12 });
    b.box("castDk", w * 0.7, 0.05, 0.4, x, y - 0.13, z, { r: 0.01 });
  }
  function steering(b, x, y, z, from, r) { r = r || 0.18; b.rod("black", from, [x, y, z], 0.03, 0.022, 8); b.push(x, y, z, 0.62); b.torus("black", r, 0.014, 0, 0.01, 0, "y", { seg: 20 }); for (let i = 0; i < 3; i++) b.bar("black", [0, 0.004, 0], [r * Math.sin(i * 2.094 + PI), 0.01, r * Math.cos(i * 2.094 + PI)], 0.03, 0.012, 0.003); b.cyl("castDk", 0.04, 0.03, 0, 0.012, 0, "y", { seg: 10 }); b.pop(); }
  const gauge = (b, x, y, z, r, rx) => { b.push(x, y, z, rx); b.torus("chrome", r, 0.004, 0, 0, 0.004, "z", { seg: 14, tube: 4 }); b.cyl([0xd8d9d4, "satin"], r, 0.006, 0, 0, 0, "z", { seg: 14 }); b.box("red", 0.003, r * 0.8, 0.002, r * 0.2, r * 0.2, 0.004, { r: 0, rz: -0.6 }); b.pop(); };
  // a lamp let into a face; ry turns it (0 faces +z, PI faces -z)
  function lamp(b, F, x, y, z, r, ry) { b.push(x, y, z, 0, ry || 0); b.lathe("black", [[r * 1.02, 0], [r * 1.22, 0.004], [r * 1.22, 0.022], [r * 1.02, 0.026]], 0, 0, 0, "z", { seg: 18, rx: 0 }); b.lathe(F, [[r * 1.04, 0.018], [r * 0.6, 0.03], [0, 0.034]], 0, 0, 0, "z", { seg: 16 }); b.pop(); }
  const block = (b, F, x, y, z, w, h, ry) => { b.push(x, y, z, 0, ry || 0); b.box("black", w + 0.03, h + 0.03, 0.022, 0, 0, 0.004, { r: 0.006 }); b.box(F, w, h, 0.02, 0, 0, 0.014, { r: 0.006 }); b.pop(); };
  function jaws(b, y, z, s) {                                             // a towing jaw: two plates, the pin dropped through them, its ring and chain
    for (const q of [-0.062, 0.062]) b.box("cast", 0.3, 0.036, 0.36, 0, y + q, z + s * 0.02, { r: 0.012 }); b.box("cast", 0.36, 0.2, 0.05, 0, y, z - s * 0.14, { r: 0.012 }); b.cyl("chrome", 0.022, 0.24, 0, y + 0.02, z + s * 0.12, "y", { seg: 10 }); b.torus("steel", 0.035, 0.007, 0, y + 0.17, z + s * 0.12, "x", { seg: 12 }); for (const q of [-1, 1]) b.cyl("steel", 0.014, 0.016, q * 0.14, y, z - s * 0.11, "z", { seg: 6 });
  }
  function louvres(b, x, y, z, w, h, n, s) { b.box("hole", 0.008, h, w, x, y, z, { r: 0 }); for (let i = 0; i < n; i++) b.box("black", 0.02, h / n * 0.45, w, x + s * 0.004, y - h / 2 + h * (i + 0.5) / n, z, { r: 0, rz: s * 0.5 }); }
  function extinguisher(b, x, y, z) { b.lathe("red", [[0, 0], [0.055, 0.005], [0.06, 0.03], [0.06, 0.3], [0.045, 0.35], [0.018, 0.37], [0.018, 0.4], [0, 0.4]], x, y, z, "y", { seg: 14 }); b.box("black", 0.03, 0.04, 0.1, x, y + 0.415, z + 0.02, { r: 0.008 }); b.torus("steel", 0.062, 0.006, x, y + 0.2, z, "y", { seg: 14, tube: 4 }); b.tube("rubber", [[x, y + 0.4, z + 0.03], [x + 0.03, y + 0.34, z + 0.085], [x + 0.02, y + 0.14, z + 0.075]], 0.009, { n: 7, seg: 6 }); }
  const chock = (b, x, y, z, ry) => { b.push(x, y, z, 0, ry); b.plate("yellow", [[-0.11, 0], [0.11, 0], [0.1, 0.03], [-0.06, 0.13], [-0.11, 0.13]], 0, 0.12, { bevel: 0.006 }); b.pop(); };
  function truckMirror(b, s, x, y, z) { b.tube("black", [[x, y + 0.16, z], [x + s * 0.13, y + 0.16, z + 0.05], [x + s * 0.14, y - 0.12, z + 0.05], [x, y - 0.12, z]], 0.011, { n: 9, seg: 6 }); b.box("black", 0.15, 0.27, 0.05, x + s * 0.17, y + 0.02, z + 0.045, { r: 0.02, ry: s * -0.12 }); b.box("chrome", 0.128, 0.24, 0.004, x + s * 0.17, y + 0.02, z + 0.018, { r: 0, ry: s * -0.12 }); }

  /* A TRUCK'S CAB you can see into: two pressed sides with their door windows, a raked screen, a grille and lamps, a
     back wall with its own window, a dash, a wheel and two seats. o: x, w, z0, z1, y0 floor, y1 roof, tone, arch [z, r, y],
     seat [x, z] the driver's, cushion (above the floor), y (the bottom of the skin) */
  function cab(b, o) {
    const T = [o.tone, "gloss"], hw = o.w / 2, z0 = o.z0, z1 = o.z1, y1 = o.y1, y0 = o.y0, yb = o.y == null ? y0 - 0.02 : o.y, belt = y0 + (y1 - y0) * 0.46, L = z1 - z0, two = o.w > 1.6;
    b.push(o.x || 0, 0, 0);
    const side = M.outline(yb, [[z0, yb], [z0, y1 - 0.06], [z0 + 0.06, y1], [z1 - 0.26, y1], [z1 - 0.19, y1 - 0.05], [z1 - 0.035, belt], [z1, belt - 0.07], [z1, yb]].slice(1, -1), o.arch ? [o.arch] : []);
    const win = [[z0 + 0.17, belt + 0.05], [z0 + 0.17, y1 - 0.15], [z0 + 0.2, y1 - 0.12], [z1 - 0.37, y1 - 0.12], [z1 - 0.32, y1 - 0.16], [z1 - 0.21, belt + 0.05]], grow = (k) => { const cz = (win[0][0] + win[5][0]) / 2, cy = (win[0][1] + win[2][1]) / 2; return win.map((q) => [q[0] + Math.sign(q[0] - cz) * k, q[1] + Math.sign(q[1] - cy) * k]); };
    for (const s of [-1, 1]) {
      b.plate(T, side, s * (hw - 0.03), 0.06, { holes: [win], bevel: 0.014 }); b.plate("black", grow(0.02), s * (hw - 0.03), 0.07, { holes: [grow(-0.012)], bevel: 0.004 }); b.plate("glass", grow(-0.006), s * (hw - 0.03), 0.008, { bevel: 0 });
      const X = s * (hw + 0.0005), dz0 = z0 + 0.1, dz1 = z1 - 0.15, dy = yb + 0.05, sill = o.arch ? Math.max(dy, 0) : dy, up = o.arch ? o.arch[2] + o.arch[1] + 0.05 : dy;
      for (const q of [[[X, sill, dz0], [X, y1 - 0.07, dz0]], [[X, y1 - 0.07, dz0], [X, y1 - 0.07, dz1 - 0.12]], [[X, y1 - 0.07, dz1 - 0.12], [X, belt, dz1]], [[X, belt, dz1], [X, up, dz1]]]) b.bar("hole", q[0], q[1], 0.005, 0.009, 0);     // the door's shut line
      b.bar("black", [X, belt - 0.035, z0 + 0.04], [X, belt - 0.035, z1 - 0.05], 0.022, 0.03, 0.006); b.box("black", 0.03, 0.035, 0.14, X + s * 0.012, belt - 0.1, dz0 + 0.13, { r: 0.01 });
      b.rod("alloy", [X + s * 0.028, belt - 0.02, z0 + 0.045], [X + s * 0.028, y1 - 0.2, z0 + 0.045], 0.011, 0.011, 8); truckMirror(b, s, s * hw, y1 - 0.42, z1 - 0.13);
      if (o.arch) { b.push(X, 0, 0); b.guard("black", s * 0.006, o.arch[2], o.arch[0], o.arch[1] - 0.004, 0.06, 0.05, PI - 0.05, 0.035); b.pop(); }
      b.box("amber", 0.016, 0.035, 0.08, X + s * 0.004, belt - 0.14, z1 - 0.07, { r: 0.006 });
    }
    b.box(T, o.w - 0.1, 0.07, L - 0.24, 0, y1 - 0.029, z0 + (L - 0.24) / 2 + 0.02, { r: 0.024 }); b.box(T, o.w - 0.1, 0.1, 0.09, 0, y1 - 0.052, z1 - 0.25, { r: 0.03 });      // roof, header
    // the front: panel, grille, lamps, screen
    b.box(T, o.w - 0.1, belt - yb - 0.02, 0.06, 0, (belt + yb) / 2, z1 - 0.032, { r: 0.014 }); const gw = o.w * 0.5, gh = (belt - yb) * 0.42, gy = yb + (belt - yb) * 0.55; b.box("hole", gw, gh, 0.012, 0, gy, z1, { r: 0 }); for (let i = 0; i < 4; i++) b.box("black", gw + 0.01, gh * 0.12, 0.028, 0, gy - gh / 2 + gh * (i + 0.5) / 4, z1 + 0.006, { r: 0.004 }); b.box("chrome", 0.13, 0.035, 0.01, 0, gy + gh / 2 + 0.05, z1 + 0.002, { r: 0.004 });
    for (const s of [-1, 1]) { lamp(b, "front", s * (hw - 0.19), gy, z1 - 0.004, 0.075); block(b, "amber", s * (hw - 0.19), gy - 0.14, z1 - 0.004, 0.11, 0.035); }
    const s0 = [0, belt + 0.005, z1 - 0.04], s1 = [0, y1 - 0.085, z1 - 0.19]; b.bar("glass", s0, s1, o.w - 0.12, 0.012, 0); b.bar("black", [-hw + 0.06, s0[1], s0[2]], [hw - 0.06, s0[1], s0[2]], 0.03, 0.035, 0.008); b.bar("black", [-hw + 0.06, s1[1], s1[2]], [hw - 0.06, s1[1], s1[2]], 0.03, 0.03, 0.008); for (const s of [-1, 1]) b.bar("black", [s * (hw - 0.065), s0[1], s0[2]], [s * (hw - 0.065), s1[1], s1[2]], 0.02, 0.03, 0);
    for (const x of two ? [-0.42, 0.28] : [-0.2]) { const p = [x, belt + 0.02, z1 - 0.012], q = [x + 0.34, belt + 0.09, z1 - 0.022]; b.rod("black", p, q, 0.007, 0.006, 6); b.bar("black", [q[0] - 0.24, q[1] - 0.035, q[2] + 0.002], [q[0] + 0.08, q[1] + 0.03, q[2] - 0.004], 0.012, 0.01, 0); }
    // the back wall round its window
    const ww = o.w * 0.5, wy0 = belt + 0.06, wy1 = y1 - 0.16; b.box(T, o.w - 0.1, wy0 - yb, 0.05, 0, (wy0 + yb) / 2, z0 + 0.03, { r: 0.012 }); b.box(T, o.w - 0.1, y1 - wy1 - 0.02, 0.05, 0, (y1 + wy1) / 2 - 0.01, z0 + 0.03, { r: 0.012 }); for (const s of [-1, 1]) b.box(T, (o.w - 0.1 - ww) / 2, wy1 - wy0 + 0.02, 0.05, s * (ww / 2 + (o.w - 0.1 - ww) / 4), (wy0 + wy1) / 2, z0 + 0.03, { r: 0 }); b.box("glass", ww + 0.02, wy1 - wy0 + 0.02, 0.008, 0, (wy0 + wy1) / 2, z0 + 0.03, { r: 0 });
    // inside
    b.box("matte", o.w - 0.12, 0.03, L - 0.1, 0, y0 - 0.005, (z0 + z1) / 2, { r: 0 }); b.box("black", o.w - 0.13, 0.2, 0.3, 0, belt - 0.08, z1 - 0.21, { r: 0.05 }); const sx = o.seat[0] - (o.x || 0), sy = y0 + o.cushion, sz = o.seat[1];
    b.box("castDk", 0.36, 0.09, 0.14, sx, belt + 0.03, z1 - 0.27, { r: 0.03 }); for (const q of [-0.07, 0.07]) gauge(b, sx + q, belt + 0.045, z1 - 0.342, 0.042, PI + 0.35); steering(b, sx, sy + 0.28, sz + 0.5, [sx, y0 + 0.12, sz + 0.72], 0.2);
    seat(b, sx, sy, sz); b.box("black", 0.4, o.cushion - 0.15, 0.4, sx, y0 + (o.cushion - 0.15) / 2, sz, { r: 0.02 }); if (two) { seat(b, -sx, sy, sz, 0.56); b.box("black", 0.46, o.cushion - 0.15, 0.4, -sx, y0 + (o.cushion - 0.15) / 2, sz, { r: 0.02 }); b.box("black", 0.2, 0.34, 0.5, 0, y0 + 0.17, sz + 0.1, { r: 0.03 }); b.rod("black", [0.02, y0 + 0.34, sz + 0.22], [0.02, y0 + 0.52, sz + 0.26], 0.008, 0.008, 6); b.ball("black", 0.024, 0.02, y0 + 0.53, sz + 0.262, { seg: 8, rows: 6 }); }
    b.pop();
  }
  // a truck's frame: two rails and their cross members, z0 to z1, its top at y
  function chassis(b, z0, z1, y, x) { for (const s of [-1, 1]) { b.box("black", 0.03, 0.2, z1 - z0, s * x, y - 0.1, (z0 + z1) / 2, { r: 0.004 }); for (const q of [-0.014, -0.186]) b.box("black", 0.09, 0.02, z1 - z0, s * (x - 0.04), y + q, (z0 + z1) / 2, { r: 0 }); } for (let z = z0 + 0.12; z < z1; z += 0.72) b.box("black", x * 2, 0.12, 0.05, 0, y - 0.1, z, { r: 0.004 }); }
  function axle(b, z, r, x) { b.rod("castDk", [-x, r, z], [x, r, z], 0.05, 0.05, 10); b.ball("castDk", 0.15, 0, r, z, { s: [1.05, 1, 1.1] }); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.box("steel", 0.07, 0.014, 0.72 - i * 0.2, s * 0.44, r + 0.1 - i * 0.017, z, { r: 0 }); }
  function bumperRear(b, w, y, z) { b.box("black", w, 0.13, 0.09, 0, y, z, { r: 0.012 }); b.hazard(w * 0.52, 0.09, 0, y, z - 0.048, { ry: PI }); for (const s of [-1, 1]) { block(b, "tail", s * (w / 2 - 0.14), y, z - 0.044, 0.13, 0.075, PI); block(b, "amber", s * (w / 2 - 0.26), y, z - 0.044, 0.06, 0.075, PI); b.box("black", 0.012, 0.22, 0.34, s * (w / 2 - 0.12), y - 0.17, z + 0.12, { r: 0, ry: PI / 2 }); } }
  function tankAlong(b, F, x, y, z0, z1, r) { b.push(x, y, z0); b.lathe(F, [[0, -0.03], [r * 0.7, -0.018], [r * 0.95, 0.015], [r, 0.05], [r, z1 - z0 - 0.05], [r * 0.95, z1 - z0 - 0.015], [r * 0.7, z1 - z0 + 0.018], [0, z1 - z0 + 0.03]], 0, 0, 0, "z", { seg: 18 }); for (const t of [0.22, 0.78]) b.torus("steel", r + 0.004, 0.008, 0, 0, (z1 - z0) * t, "z", { seg: 18, tube: 4 }); b.pop(); }

  // ---- THE TUG -----------------------------------------------------------
  function tug(tone) {
    const rig = rigOf(2.0, 3.6, 2.1, 2.2);
    parts(rig.grp, "tug|" + tone, function (b) {
      const T = [tone, "gloss"], arches = [[1.06, 0.44, 0.36], [-1.1, 0.44, 0.36]];
      b.plate(T, M.outline(0.27, [[-1.8, 0.8], [-1.74, 0.9], [-1.06, 0.93], [-1.0, 0.8], [0.36, 0.8], [0.42, 1.17], [0.6, 1.2], [1.62, 0.99], [1.76, 0.9], [1.8, 0.78]], arches), 0, 1.9, { bevel: 0.03 }); b.box("black", 1.28, 0.36, 3.46, 0, 0.47, 0, { r: 0.02 });
      for (const a of arches) for (const s of [-1, 1]) b.guard("black", s * 0.945, a[2], a[0], a[1] - 0.006, 0.07, -0.05, PI + 0.05, 0.03);
      b.box("matte", 1.78, 0.02, 1.32, 0, 0.806, -0.32, { r: 0 }); for (let i = 0; i < 6; i++) b.box("black", 1.7, 0.008, 0.02, 0, 0.819, -0.02 + i * 0.06, { r: 0 });       // the ribbed mat
      // bonnet: its lid's cut, the louvres, a stripe down the hull
      for (const s of [-1, 1]) { b.bar("hole", [s * 0.62, 1.203, 0.6], [s * 0.62, 0.993, 1.62], 0.01, 0.006, 0); louvres(b, s * 0.952, 0.96, 0.86, 0.5, 0.2, 5, s); b.box("black", 0.006, 0.07, 0.56, s * 0.952, 0.7, -0.02, { r: 0 }); b.box("alloy", 0.13, 0.02, 0.44, s * 0.99, 0.47, -0.02, { r: 0.006 }); for (const q of [-0.2, 0.16]) b.box("black", 0.1, 0.03, 0.03, s * 0.98, 0.45, q, { r: 0 }); b.box("amber", 0.012, 0.035, 0.09, s * 0.953, 0.62, 1.64, { r: 0.004 }); b.box("red", 0.012, 0.035, 0.09, s * 0.953, 0.62, -1.68, { r: 0.004 }); }
      b.bar("hole", [-0.62, 1.205, 0.6], [0.62, 1.205, 0.6], 0.006, 0.01, 0); b.bar("hole", [-0.62, 0.994, 1.62], [0.62, 0.994, 1.62], 0.006, 0.01, 0); for (const s of [-1, 1]) b.box("black", 0.09, 0.02, 0.05, s * 0.45, 1.035, 1.47, { r: 0.006, rx: 0.2 });
      // nose: lamps in their guards, the rubber buffer, the jaws; the same behind
      b.box("hole", 0.9, 0.12, 0.01, 0, 0.74, 1.802, { r: 0 }); for (let i = 0; i < 7; i++) b.box("black", 0.03, 0.13, 0.02, -0.39 + i * 0.13, 0.74, 1.808, { r: 0 });
      for (const s of [-1, 1]) { lamp(b, "front", s * 0.68, 0.74, 1.796, 0.08); b.tube("black", [[s * 0.68 - 0.12, 0.72, 1.8], [s * 0.68 - 0.1, 0.74, 1.87], [s * 0.68 + 0.1, 0.74, 1.87], [s * 0.68 + 0.12, 0.72, 1.8]], 0.008, { n: 8, seg: 6 }); block(b, "tail", s * 0.72, 0.72, -1.796, 0.16, 0.06, PI); }
      for (const s of [1, -1]) { b.box("rubber", 1.94, 0.17, 0.12, 0, 0.5, s * 1.83, { r: 0.03 }); b.hazard(0.66, 0.1, 0.6, 0.5, s * 1.892, { ry: s > 0 ? 0 : PI }); b.hazard(0.66, 0.1, -0.6, 0.5, s * 1.892, { ry: s > 0 ? 0 : PI }); jaws(b, 0.5, s * 1.93, s); }
      // the cockpit
      b.box("black", 1.72, 0.1, 0.18, 0, 1.16, 0.33, { r: 0.03, rx: 0.5 }); for (const x of [-0.12, 0, 0.12]) gauge(b, x, 1.215, 0.278, 0.045, PI + 0.95); for (let i = 0; i < 4; i++) b.box([[0xa3201b, "gloss"], [0xe08a1c, "gloss"], [0x2f7d3a, "gloss"], W][i], 0.022, 0.03, 0.022, 0.28 + i * 0.07, 1.205, 0.28, { r: 0.004, rx: 0.5 });
      steering(b, 0, 1.37, 0.12, [0, 1.12, 0.32], 0.17); seat(b, 0, 1.11, -0.3, 0.54); b.box("black", 0.6, 0.18, 0.5, 0, 0.9, -0.32, { r: 0.02 }); b.box(DK, 0.18, 0.2, 0.4, -0.45, 0.9, -0.2, { r: 0.02 }); for (const q of [-0.28, -0.14]) { b.rod("steel", [-0.45, 1.0, q], [-0.45, 1.2, q + 0.03], 0.008, 0.008, 6); b.ball("black", 0.024, -0.45, 1.21, q + 0.032, { seg: 8, rows: 6 }); }
      // the canopy on its four posts, the screen between the front pair
      for (const s of [-1, 1]) { b.tube("black", [[s * 0.76, 1.12, 0.46], [s * 0.75, 1.3, 0.4], [s * 0.69, 1.94, 0.2], [s * 0.67, 1.985, 0.1]], 0.024, { n: 9, seg: 8 }); b.tube("black", [[s * 0.76, 0.9, -1.03], [s * 0.75, 1.3, -1.02], [s * 0.69, 1.94, -0.98], [s * 0.67, 1.985, -0.9]], 0.024, { n: 9, seg: 8 }); b.rod("black", [s * 0.67, 1.985, 0.1], [s * 0.67, 1.985, -0.9], 0.024, 0.024, 8); truckMirror(b, s, s * 0.75, 1.55, 0.33); }
      for (const y of [1.18, 1.34, 1.5]) b.rod("black", [-0.75, y, -1.02], [0.75, y, -1.02], 0.012, 0.012, 6); b.bar("glass", [0, 1.21, 0.43], [0, 1.94, 0.21], 1.4, 0.01, 0); b.rod("black", [-0.74, 1.21, 0.43], [0.74, 1.21, 0.43], 0.012, 0.012, 6); b.rod("black", [-0.7, 1.95, 0.205], [0.7, 1.95, 0.205], 0.014, 0.014, 6);
      const roof = M.hoops([[0.36, [[0, 2.03], [0.5, 2.025], [0.74, 2.0], [0.77, 1.965]]], [0.1, [[0, 2.07], [0.5, 2.062], [0.76, 2.03], [0.79, 1.985]]], [-0.9, [[0, 2.07], [0.5, 2.062], [0.76, 2.03], [0.79, 1.985]]], [-1.1, [[0, 2.045], [0.5, 2.038], [0.74, 2.01], [0.77, 1.97]]]]); b.shell(T, roof, 8, 12, 0.02, { inner: "white" }); for (const v of [0.24, 0.5, 0.76]) b.line(DK, roof, [[0.2, v], [0.95, v]], 0.018, 0.003, 6); b.cyl("black", 0.085, 0.02, 0, 2.072, -0.62, "y", { seg: 14 });
      // the ballast deck behind: chequer plate, a fire bottle, chocks, the hitch lever
      b.box("alloy", 1.7, 0.012, 0.56, 0, 0.925, -1.4, { r: 0 }); for (let i = 0; i < 7; i++) b.box("steel", 1.62, 0.006, 0.014, 0, 0.934, -1.62 + i * 0.075, { r: 0 }); extinguisher(b, 0.7, 0.93, -1.22); chock(b, -0.6, 0.93, -1.3, 0.2); chock(b, -0.4, 0.93, -1.34, -0.15); b.rod("red", [0.1, 0.92, -1.68], [0.1, 1.16, -1.6], 0.011, 0.011, 6);
    });
    beacon(rig, 0, 2.08, -0.62);
    for (const s of [-1, 1]) for (const z of [1.06, -1.1]) wheel(rig, s * 0.84, z, 0.36, 0.32);
    return rig;
  }

  // ---- THE BAGGAGE TRACTOR AND ITS CARTS ---------------------------------
  function tractor(tone) {
    const rig = rigOf(1.7, 2.9, 2.15, 1.8);
    parts(rig.grp, "tractor|" + tone, function (b) {
      const T = [tone, "gloss"], A = [0xd2661c, "gloss"], arches = [[0.86, 0.39, 0.32], [-0.94, 0.39, 0.32]];
      b.plate(T, M.outline(0.3, [[-1.26, 0.74], [-1.2, 0.82], [-0.8, 0.84], [-0.74, 0.71], [0.3, 0.71], [0.36, 1.1], [0.5, 1.13], [1.16, 1.0], [1.27, 0.9], [1.3, 0.7]], arches), 0, 1.2, { bevel: 0.035 }); b.box("black", 0.98, 0.3, 2.4, 0, 0.48, 0, { r: 0.02 });
      for (const a of arches) for (const s of [-1, 1]) b.guard("black", s * 0.66, a[2], a[0], a[1] - 0.012, 0.3, 0.1, PI - 0.1, 0.024);
      b.box("matte", 1.12, 0.02, 1.0, 0, 0.716, -0.2, { r: 0 }); for (const s of [-1, 1]) { b.box(A, 0.008, 0.07, 1.5, s * 0.602, 0.62, 0, { r: 0 }); louvres(b, s * 0.602, 0.92, 0.72, 0.42, 0.18, 5, s); b.box("alloy", 0.14, 0.02, 0.4, s * 0.66, 0.42, -0.06, { r: 0.006 }); b.bar("hole", [s * 0.42, 1.128, 0.5], [s * 0.42, 1.002, 1.16], 0.008, 0.006, 0); b.box("amber", 0.012, 0.03, 0.07, s * 0.604, 0.8, 1.14, { r: 0.004 }); }
      b.box("hole", 0.5, 0.2, 0.012, 0, 0.72, 1.302, { r: 0 }); for (let i = 0; i < 5; i++) b.box("black", 0.52, 0.016, 0.022, 0, 0.64 + i * 0.04, 1.308, { r: 0 }); for (const s of [-1, 1]) { lamp(b, "front", s * 0.42, 0.74, 1.298, 0.07); block(b, "tail", s * 0.46, 0.68, -1.256, 0.1, 0.05, PI); } b.box("rubber", 1.24, 0.13, 0.1, 0, 0.46, 1.33, { r: 0.025 }); jaws(b, 0.52, -1.4, -1); b.hazard(0.8, 0.08, 0, 0.62, -1.29, { ry: PI });
      b.box("black", 1.08, 0.09, 0.15, 0, 1.09, 0.28, { r: 0.025, rx: 0.5 }); for (const x of [-0.06, 0.06]) gauge(b, x, 1.14, 0.235, 0.042, PI + 0.95); steering(b, 0, 1.36, 0.1, [0, 1.06, 0.3], 0.165); seat(b, 0, 1.18, -0.3, 0.54); b.box(DK, 0.56, 0.32, 0.48, 0, 0.88, -0.32, { r: 0.02 }); b.rod("steel", [0.36, 0.72, -0.1], [0.36, 1.12, -0.04], 0.009, 0.009, 6); b.ball("red", 0.024, 0.36, 1.13, -0.038, { seg: 8, rows: 6 });
      for (const s of [-1, 1]) { for (const z of [0.34, -0.9]) b.rod([0x9aa0a6, "satin"], [s * 0.56, z > 0 ? 1.08 : 0.82, z], [s * 0.6, 2.0, z > 0 ? 0.24 : -0.86], 0.02, 0.02, 8); b.rod([0x9aa0a6, "satin"], [s * 0.6, 2.0, 0.28], [s * 0.6, 2.0, -0.9], 0.02, 0.02, 8); b.rod([0x9aa0a6, "satin"], [s * 0.59, 1.32, -0.88], [-s * 0.59, 1.5, -0.88], 0.01, 0.01, 6); }
      const roof = M.hoops([[0.42, [[0, 2.03], [0.42, 2.026], [0.68, 2.005], [0.71, 1.97]]], [0.3, [[0, 2.07], [0.42, 2.064], [0.7, 2.035], [0.735, 1.99]]], [-0.84, [[0, 2.07], [0.42, 2.064], [0.7, 2.035], [0.735, 1.99]]], [-0.98, [[0, 2.04], [0.42, 2.036], [0.68, 2.01], [0.71, 1.975]]]]); b.shell(W, roof, 7, 10, 0.018, { inner: "white" }); for (const v of [0.3, 0.5, 0.7]) b.line(GREY, roof, [[0.12, v], [0.9, v]], 0.014, 0.003, 5); b.cyl("black", 0.085, 0.02, 0, 2.072, -0.28, "y", { seg: 14 });
    });
    beacon(rig, 0, 2.08, -0.28);
    for (const s of [-1, 1]) for (const z of [0.86, -0.94]) wheel(rig, s * 0.66, z, 0.32, 0.26);
    return rig;
  }

  // luggage: a ribbed shell, a soft case with its pocket, a holdall
  function bagOf(b, kind, w, h, d, x, y, z, ry, F) {
    b.push(x, y + h / 2, z, 0, ry);
    if (kind === 2) { b.lathe(F, [[0, -w / 2], [h * 0.4, -w / 2 + 0.012], [h * 0.5, -w / 2 + 0.06], [h * 0.5, w / 2 - 0.06], [h * 0.4, w / 2 - 0.012], [0, w / 2]], 0, 0, 0, "x", { seg: 14 }); for (const s of [-1, 1]) b.torus("matte", h * 0.505, 0.01, s * w * 0.22, 0, 0, "x", { seg: 14, tube: 4 }); b.tube("matte", [[-w * 0.22, h * 0.5, 0], [0, h * 0.68, 0.02], [w * 0.22, h * 0.5, 0]], 0.011, { n: 6, seg: 5 }); }
    else {
      b.box(F, w, h, d, 0, 0, 0, { r: 0.035 }); b.box("matte", w + 0.004, 0.009, d + 0.004, 0, h * (kind ? 0.18 : 0), 0, { r: 0 });
      if (kind) { b.box(F, w * 0.76, h * 0.42, 0.03, 0, -h * 0.14, d / 2 + 0.008, { r: 0.012 }); b.box("white", 0.05, 0.004, 0.09, w * 0.2, h / 2 + 0.004, 0, { r: 0, ry: 0.5 }); } else for (let i = 0; i < 4; i++) b.box(F, 0.022, h + 0.012, d + 0.012, -w * 0.33 + i * w * 0.22, 0, 0, { r: 0.004 });
      b.tube("black", [[-0.07, h / 2, d * 0.1], [-0.05, h / 2 + 0.035, d * 0.1], [0.05, h / 2 + 0.035, d * 0.1], [0.07, h / 2, d * 0.1]], 0.008, { n: 6, seg: 5 }); for (const s of [-1, 1]) b.cyl("black", 0.026, 0.03, s * w * 0.36, -h / 2 + 0.03, -d / 2 - 0.008, "x", { seg: 8 });
    }
    b.pop();
  }
  const TONES = [0x8c3b3b, 0x2f4d78, 0x3f6b4a, 0x2b2e33, 0x9a7f3c, 0x5d3f6b, 0x8f959c, 0x2d6f78];
  function cart(sx, sz, idx) {                                            // the cases are picked by where it stands: the same bags on the same cart every time
    const rig = rigOf(1.7, 2.4, 1.6, 1.5), H = (i, s) => h01(sx + idx * 7.3, sz + i * 3.1, s);
    parts(rig.grp, "cart|" + [sx, sz, idx], function (b) {
      const fr = [0x7f868d, "satin"], cloth = [[0x2f5f8f, "side"], [0x3a7a55, "side"], [0x8a3a33, "side"]][idx % 3];
      b.box(fr, 1.48, 0.08, 2.12, 0, 0.55, 0, { r: 0.012 }); b.box("alloy", 1.42, 0.03, 2.06, 0, 0.605, 0, { r: 0.004 }); for (let i = 0; i < 8; i++) b.box("steel", 1.4, 0.005, 0.02, 0, 0.622, -0.9 + i * 0.257, { r: 0 });
      for (const z of [0.74, -0.74]) { b.rod("castDk", [-0.52, 0.26, z], [0.52, 0.26, z], 0.028, 0.028, 8); for (const s of [-1, 1]) { for (let i = 0; i < 2; i++) b.box("steel", 0.05, 0.012, 0.5 - i * 0.16, s * 0.4, 0.33 + i * 0.014, z, { r: 0 }); for (const q of [-0.22, 0.22]) b.box("black", 0.05, 0.16, 0.05, s * 0.4, 0.43, z + q, { r: 0.006 }); b.guard("black", s * 0.6, 0.26, z, 0.285, 0.24, 0.25, PI - 0.25, 0.012); } }
      for (const s of [-1, 1]) {
        for (const z of [1.02, -1.02]) b.rod(fr, [s * 0.71, 0.55, z], [s * 0.71, 1.48, z], 0.022, 0.022, 8);
        if (s < 0) { for (const y of [0.74, 0.86]) b.rod(fr, [s * 0.71, y, -1.02], [s * 0.71, y, 1.02], 0.014, 0.014, 6); for (const z of [-0.34, 0.34]) b.rod(fr, [s * 0.71, 0.6, z], [s * 0.71, 0.86, z], 0.012, 0.012, 6); b.cyl(cloth, 0.045, 2.04, s * 0.745, 1.44, 0, "z", { seg: 10 }); for (const z of [-0.7, 0, 0.7]) b.torus("black", 0.05, 0.007, s * 0.745, 1.44, z, "z", { seg: 10, tube: 4 }); }                          // that side's curtain is rolled up
        else b.shell(cloth, M.surf([1.5, 1.2, 0.9, 0.64].map((y, i) => { const L = []; for (let k = 0; k <= 12; k++) L.push([0.725 + (k % 2 ? 0.022 : -0.004) * (0.4 + i * 0.25), y, 1.0 - k / 12 * 2.0]); return L; }), false), 3, M.few() ? 18 : 24, 0.006, { inner: cloth });
      }
      for (const z of [1.02, -1.02]) { b.box(fr, 1.4, 0.42, 0.02, 0, 0.84, z, { r: 0.004 }); b.box(cloth, 1.2, 0.2, 0.026, 0, 0.88, z, { r: 0.004 }); b.rod(fr, [-0.71, 1.48, z], [0.71, 1.48, z], 0.018, 0.018, 6); }
      const roof = M.hoops([[1.14, [[0, 1.55], [0.4, 1.54], [0.74, 1.505], [0.79, 1.44]]], [0.5, [[0, 1.575], [0.4, 1.56], [0.75, 1.515], [0.8, 1.44]]], [0, [[0, 1.56], [0.4, 1.548], [0.75, 1.51], [0.8, 1.44]]], [-0.5, [[0, 1.575], [0.4, 1.56], [0.75, 1.515], [0.8, 1.44]]], [-1.14, [[0, 1.55], [0.4, 1.54], [0.74, 1.505], [0.79, 1.44]]]]); b.shell([0xd0d4d8, "side"], roof, 8, 10, 0.008, { inner: [0x9aa0a6, "side"] });
      for (const s of [-1, 1]) b.rod(fr, [s * 0.5, 0.52, 1.02], [0.03 * s, 0.48, 1.46], 0.024, 0.022, 8); b.torus("steel", 0.045, 0.014, 0, 0.48, 1.52, "y", { seg: 14 }); b.box("cast", 0.14, 0.09, 0.12, 0, 0.5, -1.1, { r: 0.012 }); b.cyl("chrome", 0.013, 0.16, 0, 0.52, -1.12, "y", { seg: 8 }); for (const s of [-1, 1]) { block(b, "red", s * 0.62, 0.55, -1.06, 0.07, 0.04, PI); b.box("amber", 0.008, 0.035, 0.07, s * 0.742, 0.55, 0.9, { r: 0 }); }
      // six cases on the bed, up to five more on top of them
      const n = 7 + (H(0, 5101) * 5 | 0), top = [];
      for (let i = 0; i < n; i++) { const lay = i > 5 ? 1 : 0, c = i % 6, k = H(i, 5104), w = 0.5 + H(i, 5102) * 0.12, d = 0.42 + H(i, 5103) * 0.14, h = lay ? 0.22 + k * 0.08 : 0.24 + k * 0.1, kind = (H(i, 5105) * 3) | 0; if (!lay) top[c] = h; bagOf(b, kind, w, h, d, (c % 2 ? 0.33 : -0.33) + (k - 0.5) * 0.04, 0.622 + (lay ? Math.max(top[c], 0.27) : 0), -0.64 + (c >> 1) * 0.64, (H(i, 5106) - 0.5) * 0.24, [TONES[(H(i, 5107) * TONES.length) | 0], kind === 0 ? "satin" : "side"]); }
    });
    for (const s of [-1, 1]) for (const z of [0.74, -0.74]) wheel(rig, s * 0.6, z, 0.26, 0.18);
    return rig;
  }

  // ---- THE CATERING LIFT -------------------------------------------------
  function catering(tone) {
    const rig = rigOf(2.3, 5.4, 2.1, 3.2), ARM = 3.6, py = 0.7, pz = -0.95, A = [0x2d7a5f, "gloss"];
    parts(rig.grp, "catering|" + tone, function (b) {
      chassis(b, -2.55, 2.5, 0.66, 0.42); axle(b, 1.7, 0.42, 0.8); for (const z of [-1.3, -2.06]) axle(b, z, 0.33, 0.8);
      cab(b, { w: 1.94, z0: 0.79, z1: 2.46, y0: 0.69, y1: 2.05, y: 0.56, tone: tone, arch: [1.7, 0.5, 0.42], seat: [-0.42, 1.62], cushion: 0.45 }); for (const s of [-1, 1]) b.box(A, 0.008, 0.09, 1.3, s * 0.972, 1.04, 1.62, { r: 0 });
      b.box("black", 2.0, 0.24, 0.16, 0, 0.5, 2.52, { r: 0.04 }); b.hazard(0.9, 0.1, 0, 0.5, 2.602, {}); bumperRear(b, 1.96, 0.5, -2.62);
      b.box(DK, 1.7, 0.03, 0.12, 0, 0.67, 0.7, { r: 0 }); tankAlong(b, "alloy", -0.74, 0.42, -0.42, 0.42, 0.19); b.box("black", 0.36, 0.34, 0.5, 0.74, 0.44, 0.3, { r: 0.02 }); b.box("cast", 0.34, 0.3, 0.42, 0.74, 0.44, -0.24, { r: 0.02 }); b.tube("rubber", [[0.6, 0.5, -0.2], [0.4, 0.66, -0.4], [0.34, 0.6, -0.9]], 0.02, { n: 7, seg: 6 });
      for (const z of [0.62, -2.4]) for (const s of [-1, 1]) { b.box("yellow", 0.12, 0.42, 0.12, s * 0.98, 0.5, z, { r: 0.01 }); b.cyl("chrome", 0.03, 0.12, s * 0.98, 0.25, z, "y", { seg: 10 }); b.lathe("steel", [[0, 0.17], [0.05, 0.18], [0.1, 0.15], [0.1, 0.13], [0, 0.13]], s * 0.98, 0, z, "y", { seg: 14 }); b.box("black", 0.6, 0.12, 0.13, s * 0.66, 0.56, z, { r: 0.008 }); }                                                                                 // the four legs, up
      for (const s of [-1, 1]) { b.box("steel", 0.05, 0.05, 3.3, s * 0.78, 0.69, pz, { r: 0 }); b.guard("black", s * 0.94, 0.33, -1.3, 0.36, 0.32, 0.4, PI - 0.4, 0.012); b.guard("black", s * 0.94, 0.33, -2.06, 0.36, 0.32, 0.4, PI - 0.4, 0.012); } b.rod("black", [0, 0.6, -1.9], [0, 0.62, -0.9], 0.055, 0.055, 12); b.rod("chrome", [0, 0.62, -0.9], [0, 0.65, -0.3], 0.03, 0.03, 10); b.cyl("black", 0.09, 0.02, 0, 2.07, 1.62, "y", { seg: 14 });
    });
    // the crossed arms: a pair each way, tied across; airside.js turns them and lifts the box by their sine
    const arms = [[1, 0.86], [-1, 0.74]].map(function (q) {
      const g = parts(new THREE.Group(), "arm" + q[0], function (b) { for (const s of [-1, 1]) { b.plate(GREY, [[-ARM / 2 - 0.05, -0.045], [-0.2, -0.085], [0.2, -0.085], [ARM / 2 + 0.05, -0.045], [ARM / 2 + 0.05, 0.045], [0.2, 0.085], [-0.2, 0.085], [-ARM / 2 - 0.05, 0.045]], s * q[1], 0.05, { bevel: 0.006 }); for (const z of [-ARM / 2, 0, ARM / 2]) b.cyl("steel", z ? 0.05 : 0.07, 0.09, s * q[1], 0, z, "x", { seg: 12 }); } for (const z of [-ARM * 0.34, ARM * 0.34]) b.rod("steel", [-q[1], 0, z], [q[1], 0, z], 0.022, 0.022, 8); }).children[0];
      g.position.set(0, py, pz); g.userData.airsidePart = true; rig.grp.add(g); return { mesh: g, sign: q[0] };
    });
    const lift = new THREE.Group(); lift.position.set(0, 0.72, pz); lift.userData.airsidePart = true; rig.grp.add(lift);
    parts(lift, "lift|" + tone, function (b) {
      const T = [tone, "gloss"], w = 2.14, d = 2.9; b.box("alloy", w, 0.1, d, 0, 0.05, 0, { r: 0.012 }); b.box(T, w - 0.06, 1.2, d - 0.06, 0, 0.7, 0, { r: 0.02 }); b.box(W, w + 0.02, 0.05, d + 0.02, 0, 1.325, 0, { r: 0.02 }); for (const y of [0.13, 1.28]) for (const s of [-1, 1]) b.box("alloy", 0.05, 0.05, d, s * (w / 2 - 0.02), y, 0, { r: 0.008 });
      for (const s of [-1, 1]) { for (const z of [-1, 1]) b.box("alloy", 0.06, 1.24, 0.06, s * (w / 2 - 0.02), 0.68, z * (d / 2 - 0.02), { r: 0.014 }); for (let i = 0; i < 11; i++) b.box(T, 0.012, 1.1, 0.05, s * (w / 2 - 0.026), 0.7, -1.2 + i * 0.24, { r: 0.004 }); b.box(A, 0.01, 0.2, d - 0.14, s * (w / 2 - 0.016), 0.94, 0, { r: 0 }); b.box(W, 0.012, 0.05, d - 0.14, s * (w / 2 - 0.014), 0.8, 0, { r: 0 }); for (let i = 0; i < 4; i++) b.box("amber", 0.012, 0.03, 0.07, s * (w / 2 + 0.002), 0.09, -1.1 + i * 0.73, { r: 0 }); }
      b.box("hole", 1.86, 1.04, 0.02, 0, 0.66, -d / 2 + 0.028, { r: 0 }); for (let i = 0; i < 12; i++) b.box("brushed", 1.84, 0.07, 0.022, 0, 0.19 + i * 0.084, -d / 2 + 0.012, { r: 0.008 }); for (const s of [-1, 1]) b.box("alloy", 0.05, 1.1, 0.05, s * 0.95, 0.68, -d / 2 + 0.005, { r: 0.008 }); b.box("black", 0.3, 0.03, 0.03, 0, 0.21, -d / 2 - 0.014, { r: 0.008 });                                 // the shutter in its guides
      b.box("alloy", 1.72, 0.05, 0.9, 0, 0.03, -1.9, { r: 0.008 }); for (let i = 0; i < 6; i++) b.box("steel", 1.66, 0.006, 0.018, 0, 0.058, -2.24 + i * 0.14, { r: 0 }); b.hazard(1.7, 0.05, 0, 0.03, -2.353, { ry: PI }); for (const s of [-1, 1]) { b.tube("yellow", [[s * 0.83, 0.05, -1.52], [s * 0.83, 0.95, -1.52], [s * 0.83, 1.0, -1.58], [s * 0.83, 1.0, -2.26], [s * 0.83, 0.95, -2.32], [s * 0.83, 0.05, -2.32]], 0.018, { n: 16, seg: 7 }); b.rod("yellow", [s * 0.83, 0.52, -1.52], [s * 0.83, 0.52, -2.32], 0.014, 0.014, 6); }
      b.box("black", 1.9, 0.05, 0.12, 0, 0.98, d / 2 - 0.02, { r: 0 });
    });
    beacon(rig, 0, 2.08, 1.62);
    for (const s of [-1, 1]) { wheel(rig, s * 0.94, 1.7, 0.42, 0.3); for (const z of [-1.3, -2.06]) wheel(rig, s * 0.94, z, 0.33, 0.3); }
    rig.mast = { lift: lift, arms: arms, armLen: ARM, baseY: 0.72, th0: 0.16, th1: 1.25, t: 0, target: 0 };
    return rig;
  }

  // ---- THE FUEL BOWSER ---------------------------------------------------
  function bowser(tone) {
    const rig = rigOf(2.4, 6.0, 2.1, 3.6);
    parts(rig.grp, "bowser|" + tone, function (b) {
      const T = [tone, "gloss"], S2 = "alloy"; chassis(b, -2.95, 2.75, 0.66, 0.42); axle(b, 1.98, 0.44, 0.84); for (const z of [-1.2, -1.99]) axle(b, z, 0.44, 0.84);
      cab(b, { w: 2.0, z0: 1.0, z1: 2.82, y0: 0.69, y1: 2.08, y: 0.56, tone: tone, arch: [1.98, 0.52, 0.44], seat: [-0.44, 1.9], cushion: 0.45 }); for (const s of [-1, 1]) b.box(W, 0.008, 0.07, 1.5, s * 1.002, 1.06, 1.88, { r: 0 }); b.box("black", 2.06, 0.24, 0.16, 0, 0.5, 2.88, { r: 0.04 }); b.hazard(0.9, 0.1, 0, 0.5, 2.962, {});
      // an oval barrel lying along the frame: rings are [along, half width, half height]
      b.push(0, 1.32, 0, PI / 2); b.loft(W, [[-2.66, 0.5, 0.34, 0, 2.3], [-2.62, 0.78, 0.55, 0, 2.3], [-2.54, 0.94, 0.655, 0, 2.3], [-2.42, 0.98, 0.69, 0, 2.3], [0.66, 0.98, 0.69, 0, 2.3], [0.78, 0.94, 0.655, 0, 2.3], [0.86, 0.78, 0.55, 0, 2.3], [0.9, 0.5, 0.34, 0, 2.3]], { seg: 32 });
      for (const y of [-2.42, -1.4, -0.38, 0.66]) b.loft("alloy", [[y - 0.03, 0.986, 0.696, 0, 2.3], [y - 0.03, 0.992, 0.702, 0, 2.3], [y + 0.03, 0.992, 0.702, 0, 2.3], [y + 0.03, 0.986, 0.696, 0, 2.3]], { seg: 32, open: true }); b.loft(T, [[-2.38, 0.984, 0.694, 0, 2.3], [-2.2, 0.984, 0.694, 0, 2.3]], { seg: 32, open: true }); b.pop();
      for (const s of [-1, 1]) { b.push(s * 0.9835, 1.32, -0.88); b.box(T, 0.012, 0.16, 2.9, 0, 0, 0, { r: 0.002 }); b.push(s * 0.006, 0, 0.86, 0, 0, 0); b.box("red", 0.01, 0.2, 0.2, 0, 0.0, 0, { r: 0, rx: PI / 4 }); b.box(W, 0.012, 0.15, 0.15, 0, 0, 0, { r: 0, rx: PI / 4 }); b.box("red", 0.014, 0.08, 0.03, 0, 0, 0, { r: 0 }); b.pop(); b.pop(); for (let i = 0; i < 4; i++) b.box("black", 0.24, 0.1, 0.1, s * 0.5, 0.71, -2.3 + i * 0.9, { r: 0.01 }); b.box(DK, 0.2, 0.36, 0.7, s * 0.86, 0.46, 0.22, { r: 0.02 }); b.box("black", 0.02, 0.03, 0.12, s * 0.965, 0.5, 0.22, { r: 0.006 }); b.box("hole", 0.004, 0.3, 0.008, s * 0.962, 0.46, 0.22, { r: 0 }); }
      // the walkway on top: grating, a manhole, two vents, the rail folded flat
      b.box(S2, 0.62, 0.03, 2.9, 0, 2.02, -0.88, { r: 0.004 }); for (let i = 0; i < 12; i++) b.box("steel", 0.58, 0.006, 0.02, 0, 2.037, -2.2 + i * 0.24, { r: 0 }); for (const z of [-0.4, -1.5]) { b.lathe("alloy", [[0.23, 0], [0.23, 0.05], [0.21, 0.06], [0.16, 0.075], [0, 0.085]], 0, 2.03, z, "y", { seg: 18 }); b.bolts("steel", 8, 0.2, 0.012, 0, 2.095, z, "y"); } for (const s of [-1, 1]) b.rod("yellow", [s * 0.34, 2.05, 0.4], [s * 0.34, 2.05, -2.2], 0.016, 0.016, 6);
      // the back: pump cabinet with its meter and dials, the reel beside it, the ladder up
      b.box(GREY, 1.14, 0.86, 0.62, -0.22, 0.95, -2.86, { r: 0.02 }); b.box("hole", 0.98, 0.6, 0.02, -0.22, 0.98, -3.17, { r: 0 }); b.box("alloy", 0.94, 0.56, 0.02, -0.22, 0.98, -3.172, { r: 0.004 }); for (const q of [-0.5, -0.32, -0.14]) gauge(b, q, 1.12, -3.186, 0.055, PI); b.box("black", 0.2, 0.12, 0.05, 0.1, 1.1, -3.19, { r: 0.012 }); b.box([0x9fc4a4, "satin"], 0.15, 0.06, 0.004, 0.1, 1.11, -3.217, { r: 0 }); b.rod("chrome", [-0.6, 0.84, -3.2], [-0.2, 0.84, -3.2], 0.03, 0.03, 10); b.torus("red", 0.07, 0.012, 0.0, 0.84, -3.22, "z", { seg: 14 }); b.rod("chrome", [0, 0.84, -3.17], [0, 0.84, -3.22], 0.016, 0.016, 8);
      b.push(0.66, 1.0, -2.86); for (const s of [-1, 1]) b.lathe("steel", [[0, s * 0.17], [0.32, s * 0.17], [0.34, s * 0.185], [0.34, s * 0.19]], 0, 0, 0, "x", { seg: 20 }); for (let i = 0; i < 5; i++) b.torus("rubber", i % 2 ? 0.255 : 0.265, 0.034, -0.13 + i * 0.065, 0, 0, "x", { seg: 20 }); b.cyl("red", 0.06, 0.42, 0, 0, 0, "x", { seg: 12 }); b.pop(); b.tube("rubber", [[0.66, 0.74, -2.94], [0.6, 0.66, -3.1], [0.42, 0.68, -3.2]], 0.034, { n: 7, seg: 8 }); b.lathe("chrome", [[0.03, 0], [0.045, 0.02], [0.045, 0.1], [0.03, 0.12]], 0.4, 0.69, -3.2, "x", { rx: PI, seg: 12 });
      for (const s of [-1, 1]) b.rod(S2, [s * 0.2 - 0.62, 0.62, -3.2], [s * 0.2 - 0.62, 2.06, -2.62], 0.016, 0.016, 7); for (let i = 0; i < 5; i++) { const t = 0.3 + i * 0.15; b.rod(S2, [-0.82, 0.62 + 1.44 * t, -3.2 + 0.58 * t], [-0.42, 0.62 + 1.44 * t, -3.2 + 0.58 * t], 0.013, 0.013, 6); }
      bumperRear(b, 2.06, 0.46, -3.04); extinguisher(b, 1.0, 0.72, 0.72); extinguisher(b, -1.0, 0.72, 0.72); for (const z of [-1.2, -1.99]) for (const s of [-1, 1]) b.guard("black", s * 0.95, 0.44, z, 0.475, 0.34, 0.35, PI - 0.35, 0.014); b.cyl("black", 0.09, 0.02, 0, 2.1, 1.9, "y", { seg: 14 });
    });
    beacon(rig, 0, 2.11, 1.9);
    for (const s of [-1, 1]) for (const z of [1.98, -1.2, -1.99]) wheel(rig, s * 0.94, z, 0.44, 0.32);
    return rig;
  }

  // ---- THE AIRSTAIRS -----------------------------------------------------
  function stairs(tone) {
    const rig = rigOf(2.3, 7.2, 4.2, 4.7);
    parts(rig.grp, "stairs|" + tone, function (b) {
      const T = [tone, "gloss"], A = [0x2a5a92, "gloss"], run = 5.2, rise = 2.7, y0 = 0.9, z0 = -3.3, n = 14, at = (z, up) => y0 + rise * (z - z0) / run + (up || 0), py = y0 + rise, pz = z0 + run + 0.6, arches = [[2.3, 0.42, 0.35], [-2.4, 0.42, 0.35]];
      b.plate(T, M.outline(0.36, [[-3.5, 0.74], [-3.44, 0.8], [3.42, 0.8], [3.5, 0.72]], arches), 0, 2.08, { bevel: 0.025 }); b.box("black", 1.5, 0.34, 6.8, 0, 0.56, 0, { r: 0.02 }); for (const z of [2.3, -2.4]) axle(b, z, 0.35, 0.84); for (const s of [-1, 1]) { b.box(A, 0.008, 0.1, 3.6, s * 1.042, 0.62, 0, { r: 0 }); for (const a of arches) b.guard("black", s * 1.035, a[2], a[0], a[1] - 0.006, 0.06, 0.0, PI, 0.028); }
      b.box("alloy", 1.9, 0.014, 4.4, 0, 0.803, -1.1, { r: 0 });
      cab(b, { x: -0.5, w: 1.2, z0: 1.35, z1: 3.3, y0: 0.8, y1: 2.12, y: 0.78, tone: tone, seat: [-0.5, 2.2], cushion: 0.43 }); b.box("black", 2.14, 0.22, 0.14, 0, 0.5, 3.54, { r: 0.04 }); b.hazard(0.9, 0.1, 0, 0.5, 3.612, {}); bumperRear(b, 2.06, 0.5, -3.54); lamp(b, "front", 0.78, 0.68, 3.5, 0.075);
      b.box(T, 0.86, 0.44, 1.7, 0.56, 1.02, 2.4, { r: 0.05 }); louvres(b, 0.992, 1.04, 2.4, 1.0, 0.24, 6, 1); b.rod("castDk", [0.86, 1.2, 1.7], [0.86, 1.6, 1.62], 0.034, 0.034, 10);
      // the flight
      for (const s of [-1, 1]) {
        const x = s * 0.64; b.bar(T, [x, at(z0 - 0.05), z0 - 0.05], [x, at(z0 + run + 0.05), z0 + run + 0.05], 0.06, 0.3, 0.012); b.bar(A, [x + s * 0.032, at(z0), z0], [x + s * 0.032, at(z0 + run), z0 + run], 0.008, 0.09, 0);
        b.tube("alloy", [[x, at(z0, 0.1), z0 - 0.06], [x, at(z0, 0.92), z0 - 0.08], [x, at(z0, 1.02), z0 + 0.02], [x, at(z0 + run, 1.02), z0 + run], [x, py + 1.05, pz - 0.45], [x, py + 1.05, pz + 0.6]], 0.022, { n: 26, seg: 8 }); b.rod("alloy", [x, at(z0, 0.55), z0], [x, at(z0 + run, 0.55), z0 + run], 0.014, 0.014, 6);
        for (let i = 0; i <= 5; i++) { const z = z0 + run * i / 5; b.rod("alloy", [x, at(z, 0.08), z], [x, at(z, 1.02), z], 0.016, 0.016, 7); } b.bar("glass", [x, at(z0 + 0.1, 0.58), z0 + 0.1], [x, at(z0 + run, 0.58), z0 + run], 0.008, 0.68, 0);
      }
      for (let i = 0; i < n; i++) { const z = z0 + run * (i + 0.5) / n, y = y0 + rise * (i + 0.5) / n; b.box("alloy", 1.22, 0.035, 0.29, 0, y, z, { r: 0.004 }); b.box("yellow", 1.22, 0.012, 0.035, 0, y + 0.018, z - 0.125, { r: 0 }); for (const q of [-0.05, 0.02, 0.09]) b.box("black", 1.16, 0.006, 0.014, 0, y + 0.019, z + q, { r: 0 }); }
      // the landing: floor, sides, the buffer that meets the hull, the canopy on its bows
      b.box(T, 1.5, 0.14, 1.36, 0, py - 0.01, pz, { r: 0.02 }); b.box("matte", 1.4, 0.012, 1.24, 0, py + 0.064, pz, { r: 0 }); for (const s of [-1, 1]) { const x = s * 0.72; b.box(T, 0.03, 0.4, 1.3, x, py + 0.27, pz, { r: 0.008 }); b.box(A, 0.034, 0.08, 1.28, x, py + 0.34, pz, { r: 0 }); b.box("glass", 0.008, 0.52, 1.26, x, py + 0.74, pz, { r: 0 }); b.rod("alloy", [x, py + 1.02, pz - 0.64], [x, py + 1.02, pz + 0.64], 0.02, 0.02, 7); for (const z of [-0.62, 0.62]) b.rod("alloy", [x, py, pz + z], [x, py + 1.98, pz + z], 0.024, 0.024, 8); }
      for (let i = 0; i < 3; i++) b.box("rubber", 1.54 - i * 0.03, 0.2, 0.07, 0, py + 0.0, pz + 0.71 + i * 0.055, { r: 0.028 });
      const roof = M.hoops([[pz + 0.86, [[0, py + 2.12], [0.4, py + 2.1], [0.76, py + 2.02], [0.82, py + 1.9]]], [pz, [[0, py + 2.16], [0.4, py + 2.14], [0.78, py + 2.05], [0.84, py + 1.92]]], [pz - 0.86, [[0, py + 2.12], [0.4, py + 2.1], [0.76, py + 2.02], [0.82, py + 1.9]]]]); b.shell(W, roof, 6, 12, 0.016, { inner: "white" }); for (const u of [0.14, 0.5, 0.86]) b.line(GREY, roof, [[u, 0.02], [u, 0.98]], 0.03, 0.004, 10); b.box("front", 0.5, 0.03, 0.08, 0, py + 2.09, pz, { r: 0.008 });
      // what holds it up: two columns behind the cab, one past it, a ram each side, braces
      for (const s of [-1, 1]) { b.box(GREY, 0.11, at(1.2) - 0.8 - 0.1, 0.11, s * 0.62, 0.8 + (at(1.2) - 0.9) / 2, 1.2, { r: 0.01 }); b.rod("black", [s * 0.36, 0.86, -0.9], [s * 0.36, 1.62, 0.02], 0.055, 0.055, 12); b.rod("chrome", [s * 0.36, 1.62, 0.02], [s * 0.36, at(0.72) - 0.12, 0.72], 0.034, 0.034, 10); b.box(GREY, 0.09, at(-1.1) - 0.88, 0.09, s * 0.62, 0.8 + (at(-1.1) - 0.88) / 2, -1.1, { r: 0.008 }); }
      b.rod(GREY, [-0.62, 0.95, 1.2], [0.62, 2.6, 1.2], 0.022, 0.022, 7); b.rod(GREY, [0.62, 0.95, 1.2], [-0.62, 2.6, 1.2], 0.022, 0.022, 7); b.box(GREY, 0.11, py - 0.9, 0.11, 0.66, 0.82 + (py - 0.9) / 2, 3.06, { r: 0.01 }); b.bar(GREY, [0.66, 2.5, 3.06], [0.62, py - 0.1, 2.1], 0.06, 0.06, 0.008); b.cyl("black", 0.09, 0.02, -0.5, 2.14, 2.3, "y", { seg: 14 });
      for (const z of [0.9, -3.1]) for (const s of [-1, 1]) { b.box("yellow", 0.12, 0.4, 0.12, s * 0.98, 0.52, z, { r: 0.01 }); b.lathe("steel", [[0, 0.21], [0.045, 0.21], [0.1, 0.17], [0.1, 0.15], [0, 0.15]], s * 0.98, 0, z, "y", { seg: 14 }); b.cyl("chrome", 0.028, 0.14, s * 0.98, 0.27, z, "y", { seg: 10 }); }
    });
    beacon(rig, -0.5, 2.15, 2.3);
    for (const s of [-1, 1]) for (const z of [2.3, -2.4]) wheel(rig, s * 0.94, z, 0.35, 0.3);
    return rig;
  }

  // ---- THE FORKLIFT ------------------------------------------------------
  function forklift(tone) {
    const rig = rigOf(1.2, 3.4, 2.4, 1.4);
    parts(rig.grp, "forklift|" + tone, function (b) {
      const T = [tone, "gloss"], wh = (x, z, r, w) => { b.push(x, r, z, 0, 0, x > 0 ? -PI / 2 : PI / 2); b.lathe("rubber", [[r * 0.62, -w / 2], [r * 0.94, -w / 2], [r, -w * 0.4], [r, w * 0.4], [r * 0.94, w / 2], [r * 0.62, w / 2]], 0, 0, 0, "y", { seg: 20 }); b.lathe(W, [[r * 0.62, w / 2], [r * 0.56, w * 0.36], [r * 0.3, w * 0.3], [r * 0.24, w * 0.44], [0, w * 0.44]], 0, 0, 0, "y", { seg: 16 }); b.bolts("steel", 5, r * 0.42, 0.014, 0, w * 0.36, 0, "y"); b.pop(); };
      for (const s of [-1, 1]) { wh(s * 0.49, 0.56, 0.32, 0.22); wh(s * 0.46, -0.86, 0.26, 0.18); }
      b.plate(T, M.outline(0.22, [[-1.0, 1.0], [-0.92, 1.06], [-0.12, 1.06], [-0.06, 0.98], [-0.02, 0.58], [0.4, 0.58], [0.46, 1.08], [0.6, 1.1], [0.68, 0.98]], [[0.56, 0.36, 0.32]]), 0, 0.74, { bevel: 0.02 });
      for (const s of [-1, 1]) { b.plate(T, M.outline(0.3, [[-0.66, 1.0], [-0.6, 1.04], [-0.2, 1.04], [-0.12, 0.98], [-0.08, 0.5], [0.16, 0.42]], []), s * 0.47, 0.2, { bevel: 0.02 }); b.guard(T, s * 0.49, 0.32, 0.56, 0.35, 0.26, 0.2, PI - 0.1, 0.022); b.box("alloy", 0.22, 0.02, 0.3, s * 0.47, 0.43, 0.04, { r: 0.004 }); }
      b.loft([0x3a3e44, "satin"], [[0.2, 0.46, 0.2, -1.12, 5], [0.34, 0.52, 0.27, -1.13, 5], [0.86, 0.54, 0.28, -1.13, 5], [1.02, 0.5, 0.25, -1.1, 5], [1.08, 0.42, 0.18, -1.08, 5]], { seg: 28 }); b.box("hole", 0.5, 0.18, 0.02, 0, 0.6, -1.41, { r: 0 }); for (let i = 0; i < 6; i++) b.box("black", 0.03, 0.2, 0.024, -0.2 + i * 0.08, 0.6, -1.414, { r: 0 }); b.hazard(0.8, 0.08, 0, 0.92, -1.412, { ry: PI }); b.cyl("chrome", 0.02, 0.24, 0, 0.36, -1.42, "y", { seg: 8 });      // counterweight
      b.push(0, 1.27, -1.06); b.lathe([0xc9cfd3, "satin"], [[0, -0.42], [0.09, -0.415], [0.14, -0.37], [0.15, -0.32], [0.15, 0.32], [0.14, 0.37], [0.09, 0.415], [0, 0.42]], 0, 0, 0, "x", { seg: 18 }); for (const s of [-1, 1]) { b.torus("black", 0.153, 0.012, s * 0.2, 0, 0, "x", { seg: 18, tube: 4 }); b.box("black", 0.05, 0.1, 0.24, s * 0.2, -0.15, 0, { r: 0.01 }); } b.cyl("bronze", 0.03, 0.06, 0.44, 0, 0, "x", { seg: 10 }); b.pop();                                    // its gas
      seat(b, 0, 1.2, -0.42, 0.5); b.box("matte", 0.7, 0.014, 0.44, 0, 0.587, 0.19, { r: 0 }); steering(b, 0, 1.38, 0.14, [0, 1.02, 0.46], 0.16); for (let i = 0; i < 3; i++) { b.rod("steel", [0.2 + i * 0.05, 1.06, 0.46], [0.2 + i * 0.05, 1.28, 0.4], 0.007, 0.007, 6); b.ball("black", 0.02, 0.2 + i * 0.05, 1.29, 0.398, { seg: 8, rows: 6 }); } b.box("black", 0.5, 0.08, 0.12, 0, 1.11, 0.52, { r: 0.02 });
      for (const s of [-1, 1]) { b.tube("black", [[s * 0.44, 1.0, 0.58], [s * 0.45, 1.5, 0.48], [s * 0.46, 2.3, 0.24], [s * 0.46, 2.4, 0.12], [s * 0.46, 2.4, -0.84], [s * 0.46, 2.3, -0.94], [s * 0.45, 1.0, -0.94]], 0.026, { n: 26, seg: 8 }); lamp(b, "front", s * 0.4, 2.2, 0.32, 0.055); block(b, "tail", s * 0.42, 1.94, -0.972, 0.06, 0.1, PI); } for (let i = 0; i < 7; i++) b.bar("black", [-0.46, 2.4, 0.08 - i * 0.145], [0.46, 2.4, 0.08 - i * 0.145], 0.018, 0.04, 0.004); b.lathe("amber", [[0.05, 0], [0.05, 0.05], [0.03, 0.08], [0, 0.085]], 0.3, 2.42, -0.8, "y", { seg: 12 });
      // the mast: two channels in two channels, rams, chains; the carriage with its grille and forks an inch off the floor
      for (const s of [-1, 1]) { b.box("castDk", 0.06, 2.12, 0.11, s * 0.36, 1.14, 0.96, { r: 0.006 }); b.box("cast", 0.05, 2.06, 0.08, s * 0.3, 1.16, 0.975, { r: 0.006 }); b.rod("chrome", [s * 0.215, 0.2, 0.9], [s * 0.215, 2.1, 0.9], 0.018, 0.018, 8); b.rod("black", [s * 0.215, 0.12, 0.9], [s * 0.215, 1.16, 0.9], 0.032, 0.032, 10); b.box("steel", 0.016, 1.8, 0.024, s * 0.12, 1.24, 0.98, { r: 0 }); b.rod("black", [s * 0.36, 0.5, 0.66], [s * 0.36, 1.0, 0.92], 0.03, 0.03, 8); b.cyl("castDk", 0.05, 0.03, s * 0.12, 2.12, 0.97, "x", { seg: 12 }); }
      for (const y of [0.2, 1.3, 2.18]) b.box("castDk", 0.78, 0.09, 0.06, 0, y, 0.93, { r: 0.006 }); for (const y of [0.3, 0.62]) b.box("cast", 0.98, 0.09, 0.045, 0, y, 1.06, { r: 0.006 }); for (const s of [-1, 1]) b.box("cast", 0.06, 0.42, 0.05, s * 0.22, 0.46, 1.04, { r: 0.004 });
      for (let i = 0; i < 7; i++) b.box("black", 0.022, 0.72, 0.022, -0.45 + i * 0.15, 1.0, 1.07, { r: 0 }); b.box("black", 0.94, 0.03, 0.03, 0, 1.36, 1.07, { r: 0 }); for (const s of [-1, 1]) { b.plate("castDk", [[1.085, 0.09], [1.085, 0.7], [1.125, 0.7], [1.13, 0.13], [1.2, 0.115], [2.14, 0.078], [2.14, 0.066], [1.16, 0.06]], s * 0.3, 0.11, { bevel: 0.004 }); }
    });
    return rig;
  }

  // ---- TWO BODIES OF THE CITY'S OWN --------------------------------------
  // a street body's loose meshes folded together, its wheels left live
  function fold(root) {
    const wheels = [], by = new Map(); root.traverse((o) => { if (o.userData && o.userData.playerWheel) wheels.push(o); });
    for (const o of root.children.slice()) { if (!o.isMesh || o.children.length || !o.visible || Array.isArray(o.material) || wheels.indexOf(o) >= 0) continue; const k = o.material.id + "|" + (o.castShadow ? 1 : 0) + "|" + o.renderOrder + "|" + Object.keys(o.geometry.attributes).sort(); (by.get(k) || by.set(k, []).get(k)).push(o); }
    const U = THREE.BufferGeometryUtils; for (const L of by.values()) {
      if (L.length < 2 || !U) continue; const g = U.mergeBufferGeometries(L.map((o) => { o.updateMatrix(); const q = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); return q.applyMatrix4(o.matrix); })); if (!g) continue; g._shared = true;
      const m = new THREE.Mesh(g, L[0].material); m.castShadow = L[0].castShadow; m.renderOrder = L[0].renderOrder; m.userData.airsidePart = true; for (const o of L) root.remove(o); root.add(m);
    }
    return wheels;
  }
  function followMe() {
    const rig = rigOf(1.95, 4.5, 2.2, 2.75); if (!CBZ.cityBuildPlayerCarVisual) return rig;
    const car = CBZ.cityBuildPlayerCarVisual("suv", 0xf2c010); rig.wheels = fold(car); rig.grp = car; const box = new THREE.Box3().setFromObject(car), y = box.max.y;
    parts(car, "followme|" + y.toFixed(2), function (b) {
      for (const s of [-1, 1]) for (const z of [-0.02, -0.34]) b.box("black", 0.05, 0.1, 0.05, s * 0.48, y - 0.03, z, { r: 0.01 }); b.box("black", 1.2, 0.05, 0.4, 0, y + 0.025, -0.18, { r: 0.012 }); b.box("black", 1.16, 0.29, 0.07, 0, y + 0.19, -0.18, { r: 0.012 });
      for (const s of [1, -1]) { b.push(0, y + 0.19, -0.18 + s * 0.036, 0, s > 0 ? 0 : PI); for (let i = 0; i < 14; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2) b.box("yellow", 0.078, 0.082, 0.006, -0.507 + i * 0.078, -0.082 + j * 0.082, 0.002, { r: 0 }); b.pop(); }
      for (const s of [-1, 1]) b.lathe("amber", [[0.05, 0], [0.05, 0.05], [0.03, 0.08], [0, 0.085]], s * 0.5, y + 0.335, -0.18, "y", { seg: 12 });
    });
    beacon(rig, 0, y + 0.335, -0.18); rig.dims.height = y + 0.45; return rig;
  }
  function crashTender() {
    const rig = rigOf(2.5, 9.0, 3.1, 4.9), make = CBZ.carStyleBuilders && CBZ.carStyleBuilders.firetruck; if (!make) return rig; rig.grp = make(); rig.wheels = fold(rig.grp); return rig;
  }

  // ---- A FARM'S ----------------------------------------------------------
  // a tyre on a dished rim. n lugs a side, tall, in two rows leaning to the middle; 0 a road tread; -1 the inner tyre of a pair, whose rim nobody sees
  const lugged = new Map();
  function lugWheel(r, w, rim, n) {
    const key = [r, w, rim, n, M.few()].join(); let g = lugged.get(key); if (g) return g;
    const b = M.bag(), h = w / 2, q = r * 0.62, R = [rim, "gloss"], f = -h * 0.1, t0 = r * (n > 0 ? 0.955 : 0.985), seg = n > 0 ? 30 : n ? 16 : 24, done = () => { g = b.geometry(""); g._shared = true; lugged.set(key, g); return g; };
    const tread = n ? [[t0, h * 0.72]] : [-0.36, 0, 0.36].reduce((L, y) => { L.push([t0, h * (y - 0.05)], [r * 0.955, h * (y - 0.03)], [r * 0.955, h * (y + 0.03)], [t0, h * (y + 0.05)]); return L; }, []).concat([[t0, h * 0.72]]);
    b.lathe("rubber", [[q, -h * 0.84], [r * 0.8, -h], [r * 0.92, -h * 0.9], [t0, -h * 0.72], [t0, -h * 0.72]].concat(n < 0 ? [[t0, h * 0.72], [r * 0.8, h], [q, h * 0.84]] : tread.concat([[t0, h * 0.72], [r * 0.92, h * 0.9], [r * 0.8, h], [q, h * 0.84]])), 0, 0, 0, "y", { seg: seg }); if (n < 0) return done();
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const t = (i + (s > 0 ? 0.5 : 0)) * PI * 2 / n; b.push(Math.cos(t) * r * 0.965, s * h * 0.48, Math.sin(t) * r * 0.965, 0, -t, 0); b.box("rubber", r * 0.075, h * 1.06, r * 0.085, 0, 0, 0, { r: 0, rx: s * 0.72 }); b.pop(); }
    b.lathe(R, [[q, h * 0.84], [q * 0.95, h * 0.88], [q * 0.9, h * 0.7], [q * 0.88, f + 0.02], [q * 0.8, f], [q * 0.42, f + h * 0.12], [q * 0.4, f + h * 0.3], [0, f + h * 0.3]], 0, 0, 0, "y", { seg: 20 }); b.cyl(R, q * 0.98, 0.012, 0, -h * 0.75, 0, "y", { seg: 16 });
    b.lathe("castDk", [[q * 0.24, f + h * 0.3], [q * 0.22, f + h * 0.55], [q * 0.12, f + h * 0.62], [0, f + h * 0.62]], 0, 0, 0, "y", { seg: 10 }); b.bolts("steel", n > 0 ? 8 : 6, q * 0.32, r * 0.024, 0, f + h * 0.31, 0, "y", 0.02);
    return done();
  }
  // parked or drawn along whole: its wheels go into the one mesh with the rest of its hard parts
  function still(key, draw, wheels) {
    const g = new THREE.Group(); g.name = key.split("|")[0];
    return parts(g, key + (M.few() ? "|p" : ""), function (b) { draw(b); for (const q of wheels) { b.push(q[0], q[1], q[2], 0, 0, q[0] > 0 ? -PI / 2 : PI / 2); b.own(q[4]); b.pop(); } });
  }
  function farmTractor(tone) {
    return still("farm-tractor|" + tone, function (b) {
      const T = [tone, "gloss"], lite = [0xf0e6bf, "gloss"];
      // the cast spine that is its frame: engine, bell housing, gearbox and the back axle's trumpets
      b.box("castDk", 0.36, 0.42, 1.25, 0, 0.86, 1.05, { r: 0.03 }); b.box("castDk", 0.5, 0.52, 1.0, 0, 0.84, -0.05, { r: 0.05 }); b.box("castDk", 0.46, 0.5, 0.6, 0, 0.88, -0.78, { r: 0.05 }); for (const s of [-1, 1]) { b.rod("castDk", [s * 0.2, 0.83, -0.75], [s * 0.72, 0.83, -0.75], 0.15, 0.1, 12); for (let i = 0; i < 4; i++) b.box("cast", 0.06, 0.09, 0.09, s * 0.2, 1.0, 0.62 + i * 0.22, { r: 0.012 }); }
      b.lathe("cast", [[0, 0], [0.055, 0], [0.055, 0.16], [0, 0.17]], -0.23, 0.72, 0.9, "y", { seg: 12 }); b.box("cast", 0.12, 0.16, 0.3, 0.24, 0.78, 1.2, { r: 0.02 });
      b.box("castDk", 0.3, 0.22, 0.34, 0, 0.62, 1.42, { r: 0.03 }); b.rod("castDk", [-0.62, 0.5, 1.4], [0.62, 0.5, 1.4], 0.07, 0.07, 10); for (const s of [-1, 1]) { b.box("castDk", 0.12, 0.26, 0.14, s * 0.56, 0.5, 1.4, { r: 0.02 }); b.rod("chrome", [s * 0.08, 0.52, 1.24], [s * 0.36, 0.5, 1.24], 0.018, 0.018, 8); b.rod("steel", [s * 0.36, 0.5, 1.24], [s * 0.56, 0.5, 1.26], 0.014, 0.014, 6); }
      // the hood falls to its nose; under the nose the grille, the lamps in it, and the weights hung in front
      const S = M.hoops([[0.36, [[0, 1.66], [0.18, 1.655], [0.29, 1.6], [0.335, 1.47], [0.335, 1.12]]], [0.9, [[0, 1.63], [0.18, 1.625], [0.285, 1.565], [0.325, 1.44], [0.325, 1.1]]], [1.55, [[0, 1.55], [0.17, 1.54], [0.265, 1.48], [0.3, 1.37], [0.3, 1.07]]], [1.88, [[0, 1.45], [0.15, 1.44], [0.235, 1.38], [0.265, 1.28], [0.27, 1.05]]], [1.98, [[0, 1.33], [0.13, 1.32], [0.2, 1.27], [0.225, 1.2], [0.24, 1.03]]]]);
      b.shell(T, S, 14, 12, 0.012); b.line("black", S, [[0.02, 0.5], [0.98, 0.5]], 0.012, 0.004, 12); b.patch(lite, S, [[0.05, 0.12], [0.86, 0.12], [0.82, 0.17], [0.05, 0.17]], 10, 1, 0.005); b.patch(lite, S, [[0.05, 0.83], [0.82, 0.83], [0.86, 0.88], [0.05, 0.88]], 10, 1, 0.005);
      for (const s of [-1, 1]) { b.push(0, 0, 0, 0, s * 0.02); for (let i = 0; i < 6; i++) b.box("hole", 0.01, 0.16, 0.035, s * 0.322, 1.28, 0.86 + i * 0.075, { r: 0, rx: 0.2 }); b.pop(); }
      b.box("black", 0.42, 0.5, 0.05, 0, 1.08, 1.965, { r: 0.02 }); for (let i = 0; i < 6; i++) b.box("castDk", 0.36, 0.012, 0.02, 0, 0.9 + i * 0.05, 1.995, { r: 0 }); for (const s of [-1, 1]) { b.box("black", 0.17, 0.1, 0.03, s * 0.105, 1.24, 1.985, { r: 0.012 }); b.box("front", 0.145, 0.075, 0.012, s * 0.105, 1.24, 2.0, { r: 0.004 }); } b.box("chrome", 0.09, 0.04, 0.008, 0, 1.37, 1.975, { r: 0.003, rx: -0.6 });
      b.box("castDk", 0.4, 0.14, 0.34, 0, 0.76, 1.82, { r: 0.02 }); for (let i = 0; i < 6; i++) b.plate(T, [[1.96, 0.62], [2.2, 0.62], [2.24, 0.68], [2.24, 0.94], [2.16, 0.98], [1.98, 0.92]], -0.2 + i * 0.08, 0.072, { bevel: 0.008 });
      // the exhaust up the screen post, the air stack on the other side
      b.lathe("castDk", [[0.03, 0], [0.03, 0.12], [0.07, 0.15], [0.07, 0.72], [0.032, 0.76], [0.032, 1.25], [0.026, 1.25]], 0.41, 1.45, 0.42, "y", { seg: 14 }); b.rod("castDk", [0.41, 1.47, 0.42], [0.28, 1.35, 0.52], 0.03, 0.03, 8); for (let i = 0; i < 7; i++) b.box("steel", 0.012, 0.5, 0.012, 0.41 + 0.078 * Math.cos(i * 0.5 - 0.1), 1.88, 0.42 + 0.078 * Math.sin(i * 0.5 - 0.1), { r: 0 });
      // THE CAB: a floor between the wheels, four posts, glass to the floor, a roof with its lamps
      b.box("matte", 1.02, 0.05, 1.3, 0, 1.0, -0.36, { r: 0 }); const A = [0.5, 1.02, 0.28], A1 = [0.55, 2.46, 0.1], C1 = [0.56, 2.46, -1.1], C0 = [0.5, 1.5, -1.12], D0 = [0.51, 1.02, -0.42], D1 = [0.555, 2.46, -0.5]; for (const s of [-1, 1]) {
        const at = (p) => [s * p[0], p[1], p[2]]; b.bar("black", at(A), at(A1), 0.05, 0.06, 0.012); b.bar("black", at(C0), at(C1), 0.06, 0.07, 0.012); b.bar("black", at(D0), at(D1), 0.035, 0.05, 0.008); b.bar("black", at(A1), at(C1), 0.05, 0.05, 0.01); b.bar("black", at(A), at([0.51, 1.02, -0.45]), 0.04, 0.05, 0.008);
        const pane = (p, q, r, t) => { const n = [], o = []; for (const v of [p, q, r, p, r, t]) { o.push(v[0], v[1], v[2]); n.push(s, 0, 0); } if (s < 0) for (let i = 0; i < 18; i += 9) for (let k = 0; k < 3; k++) { const w = o[i + 3 + k]; o[i + 3 + k] = o[i + 6 + k]; o[i + 6 + k] = w; } b.raw("glass", o, n); };
        pane(at(A), at(D0), at(D1), at(A1)); pane(at([0.505, 1.42, -0.44]), at(C0), at(C1), at(D1)); b.rod("black", [s * 0.545, 1.45, -0.36], [s * 0.55, 1.7, -0.375], 0.012, 0.012, 6); truckMirror(b, s, s * 0.56, 2.05, 0.18);
        // the wing over the wheel, lipped, with its lamps on the back
        b.guard(T, s * 0.8, 0.83, -0.75, 0.9, 0.5, 0.18, 2.75, 0.02); b.guard("black", s * 1.05, 0.83, -0.75, 0.895, 0.03, 0.18, 2.75, 0.035); b.plate(T, [[0.12, 1.0], [0.05, 1.36], [-0.25, 1.62], [-0.62, 1.72], [-1.0, 1.68], [-1.35, 1.45], [-1.55, 1.05], [-1.2, 1.12], [-0.75, 1.24], [-0.3, 1.12]], s * 0.555, 0.02, { bevel: 0 }); block(b, "tail", s * 0.92, 1.36, -1.485, 0.14, 0.07, PI); block(b, "amber", s * 0.76, 1.36, -1.485, 0.07, 0.07, PI); block(b, "amber", s * 0.96, 1.62, -0.28, 0.09, 0.05, 0);
        // steps up on the left, the tank on both
        b.box(T, 0.24, 0.34, 0.78, s * 0.47, 0.72, 0.42, { r: 0.05 }); for (let i = 0; i < 2; i++) { b.box("black", 0.24, 0.025, 0.26, s * 0.68, 0.42 + i * 0.27, 0.34, { r: 0.004 }); } for (const z of [0.215, 0.465]) b.bar("black", [s * 0.69, 0.4, z], [s * 0.6, 1.0, z], 0.012, 0.03, 0);
      }
      const F0 = [0, 1.62, 0.23], F1 = [0, 2.46, 0.11]; b.bar("glass", F0, F1, 1.04, 0.01, 0); b.bar("black", [-0.52, 1.02, 0.28], [0.52, 1.02, 0.28], 0.05, 0.05, 0.01); b.bar("black", [-0.55, 2.46, 0.1], [0.55, 2.46, 0.1], 0.06, 0.05, 0.01); b.bar("glass", [0, 1.52, -1.13], [0, 2.44, -1.12], 1.06, 0.01, 0); b.box(T, 1.02, 0.5, 0.05, 0, 1.27, -1.12, { r: 0.012 }); b.bar("black", [-0.56, 2.46, -1.1], [0.56, 2.46, -1.1], 0.06, 0.05, 0.01); b.rod("black", [0.1, 1.64, 0.25], [-0.2, 2.1, 0.185], 0.006, 0.006, 6);
      b.loft(T, [[2.45, 0.6, 0.72, -0.5, 7], [2.48, 0.66, 0.8, -0.5, 7], [2.56, 0.665, 0.805, -0.5, 7], [2.62, 0.6, 0.73, -0.5, 6], [2.645, 0.42, 0.52, -0.5, 5]], { seg: 26 }); for (const s of [-1, 1]) { lamp(b, "front", s * 0.44, 2.53, 0.285, 0.055, 0); lamp(b, W, s * 0.44, 2.53, -1.285, 0.055, PI); } b.lathe("amber", [[0.06, 0], [0.06, 0.03], [0.055, 0.1], [0.03, 0.13], [0, 0.135]], -0.46, 2.6, -0.95, "y", { seg: 12 });
      seat(b, 0, 1.52, -0.62, 0.48); b.lathe("black", [[0.17, 1.02], [0.14, 1.2], [0.17, 1.36]], 0, 0, -0.62, "y", { seg: 12 }); b.box("black", 0.09, 0.05, 0.34, 0.31, 1.66, -0.56, { r: 0.018 }); b.box("castDk", 0.2, 0.44, 0.7, 0.36, 1.24, -0.6, { r: 0.03 }); for (let i = 0; i < 3; i++) { b.rod("black", [0.33 + i * 0.03, 1.46, -0.36 + i * 0.07], [0.33 + i * 0.03, 1.58, -0.33 + i * 0.07], 0.006, 0.006, 5); b.ball(i ? "red" : "yellow", 0.018, 0.33 + i * 0.03, 1.59, -0.33 + i * 0.07, { seg: 8, rows: 6 }); }
      b.box("castDk", 0.34, 0.62, 0.24, 0, 1.33, 0.1, { r: 0.05 }); b.push(0, 1.66, 0.03, -0.5); b.box("black", 0.36, 0.18, 0.06, 0, 0, 0, { r: 0.02 }); for (const x of [-0.1, 0, 0.1]) gauge(b, x, 0, -0.034, x ? 0.034 : 0.045, PI); b.pop(); steering(b, 0, 1.74, -0.2, [0, 1.5, 0.02], 0.2); for (const x of [-0.2, 0.14, 0.24]) b.box("black", 0.08, 0.02, 0.12, x, 1.13, 0.02, { r: 0.004, rx: 0.6 });
      // behind: the link arms, the lift rods, the drawbar, its shaft in a guard, hoses
      for (const s of [-1, 1]) { b.bar("castDk", [s * 0.26, 0.6, -0.95], [s * 0.4, 0.5, -1.75], 0.035, 0.075, 0.01); b.torus("steel", 0.035, 0.014, s * 0.4, 0.5, -1.78, "x", { seg: 10, tube: 5 }); b.rod("steel", [s * 0.34, 0.54, -1.42], [s * 0.3, 1.16, -1.22], 0.022, 0.022, 8); b.bar("castDk", [s * 0.22, 1.18, -1.05], [s * 0.3, 1.17, -1.24], 0.05, 0.06, 0.012); for (let i = 0; i < 2; i++) b.cyl(i ? "red" : "black", 0.022, 0.05, s * (0.16 + i * 0.07), 1.3, -1.165, "z", { seg: 8 }); }
      b.rod("castDk", [0, 0.98, -1.05], [0, 0.96, -1.5], 0.022, 0.028, 8); b.bar("castDk", [0, 0.42, -0.6], [0, 0.4, -1.7], 0.09, 0.045, 0.008); b.cyl("steel", 0.02, 0.16, 0, 0.44, -1.62, "y", { seg: 8 }); b.box("yellow", 0.24, 0.02, 0.2, 0, 0.82, -1.18, { r: 0.004 }); b.cyl("steel", 0.022, 0.12, 0, 0.7, -1.14, "z", { seg: 8 });
      const tri = [], tn = []; for (const k of [[0, 0.17], [0.15, -0.09], [-0.15, -0.09]]) tri.push(k[0], 1.32 + k[1], -1.152), tn.push(0, 0, -1); b.raw([0xe8641c, "gloss"], tri, tn);
    }, [[0.8, 0.83, -0.75, 0, lugWheel(0.83, 0.46, 0xe3b52c, 18)], [-0.8, 0.83, -0.75, 0, lugWheel(0.83, 0.46, 0xe3b52c, 18)], [0.76, 0.48, 1.4, 0, lugWheel(0.48, 0.28, 0xe3b52c, 14)], [-0.76, 0.48, 1.4, 0, lugWheel(0.48, 0.28, 0xe3b52c, 14)]]);
  }
  // a bale trailer, its deck's top at 1.06 m, 5.2 by 2.3 about z 0: rails, boards, a ladder rack at each end, one axle
  function farmTrailer() {
    return still("farm-trailer", function (b) {
      const R = [0x8f3b2a, "satin"], N = 9; for (const s of [-1, 1]) { b.box(R, 0.08, 0.18, 5.1, s * 0.5, 0.9, 0, { r: 0.006 }); b.box(R, 0.05, 0.12, 5.2, s * 1.14, 0.98, 0, { r: 0.006 }); b.bar(R, [s * 0.5, 0.84, 2.5], [s * 0.06, 0.56, 3.62], 0.08, 0.1, 0.008); block(b, "tail", s * 0.98, 0.84, -2.6, 0.16, 0.08, PI); b.box("amber", 0.012, 0.05, 0.1, s * 1.17, 0.98, 1.2, { r: 0 }); }
      for (let i = 0; i < 8; i++) b.box(R, 2.26, 0.1, 0.06, 0, 0.95, -2.5 + i * 0.714, { r: 0 }); for (let i = 0; i < N; i++) b.box([[0x7d6748, 0x86704e, 0x72603f][i % 3], "side"], 2.24 / N - 0.012, 0.04, 5.18, -1.12 + (i + 0.5) * 2.24 / N, 1.04, 0, { r: 0 });
      for (const z of [2.56, -2.56]) { for (const x of [-1.02, -0.34, 0.34, 1.02]) b.box(R, 0.05, 1.1, 0.05, x, 1.6, z, { r: 0.004 }); for (const y of [1.45, 1.8, 2.13]) b.box(R, 2.16, 0.05, 0.04, 0, y, z, { r: 0.004 }); }
      b.rod("castDk", [-1.0, 0.48, 0], [1.0, 0.48, 0], 0.055, 0.055, 10); for (const s of [-1, 1]) { b.box("castDk", 0.1, 0.34, 0.16, s * 0.5, 0.65, 0, { r: 0.01 }); b.guard("black", s * 1.0, 0.48, 0, 0.53, 0.26, 0.5, PI - 0.5, 0.012); } b.box(R, 0.24, 0.1, 0.16, 0, 0.555, 3.6, { r: 0.01 }); b.torus("steel", 0.05, 0.02, 0, 0.55, 3.72, "y", { seg: 12, tube: 5 });
      b.rod("steel", [0.2, 0.9, 3.1], [0.2, 0.3, 3.1], 0.035, 0.03, 8); b.cyl("steel", 0.1, 0.02, 0.2, 0.29, 3.1, "y", { seg: 12 }); b.rod("steel", [0.2, 0.86, 3.1], [0.36, 0.86, 3.1], 0.01, 0.01, 6); b.box("white", 0.42, 0.11, 0.01, 0.5, 0.84, -2.592, { r: 0 });
    }, [[1.0, 0.48, 0, 0, lugWheel(0.48, 0.28, 0xd8d6cc, 0)], [-1.0, 0.48, 0, 0, lugWheel(0.48, 0.28, 0xd8d6cc, 0)]]);
  }
  // a track harrow 5.6 m across on the tractor's links: two bars of spring tines, a planed board behind them
  function harrow() {
    return still("harrow", function (b) {
      const R = [0xb8472a, "gloss"]; for (const s of [-1, 1]) { b.bar(R, [s * 0.4, 0.5, -1.78], [s * 0.72, 0.56, -2.94], 0.08, 0.09, 0.008); b.bar(R, [s * 0.72, 0.56, -2.94], [s * 0.05, 1.02, -2.5], 0.05, 0.06, 0.006); }
      b.rod("castDk", [0, 0.96, -1.5], [0, 1.0, -2.5], 0.024, 0.024, 8); b.bar(R, [0, 1.02, -2.5], [0, 0.56, -3.68], 0.06, 0.07, 0.006);
      for (const z of [-3, -4.4]) { b.box(R, 5.6, 0.11, 0.11, 0, 0.54, z, { r: 0.012 }); for (const s of [-1, 1]) b.box("yellow", 0.03, 0.14, 0.14, s * 2.81, 0.54, z, { r: 0.004 }); } for (const x of [-2.7, -0.9, 0.9, 2.7]) b.box(R, 0.09, 0.09, 1.4, x, 0.54, -3.7, { r: 0.008 }); for (const s of [-1, 1]) { b.rod("black", [s * 0.5, 0.66, -3.4], [s * 1.0, 0.68, -3.4], 0.035, 0.035, 8); b.rod("chrome", [s * 1.0, 0.68, -3.4], [s * 1.5, 0.66, -3.4], 0.018, 0.018, 8); b.tube("rubber", [[s * 0.18, 1.3, -1.19], [s * 0.3, 1.1, -1.9], [s * 0.42, 0.85, -2.8], [s * 0.52, 0.7, -3.36]], 0.014, { n: 8, seg: 5 }); }
      for (let i = 0; i < 22; i++) for (const z of [-3, -4.4]) { const x = -2.7 + i * 0.257 + (z < -4 ? 0.12 : 0); if (x > 2.78) continue; b.tube("steel", [[x, 0.52, z], [x, 0.47, z - 0.14], [x, 0.3, z - 0.16], [x, 0.1, z - 0.06], [x, 0.015, z + 0.02]], [0.013, 0.009], { n: 7, seg: 5 }); b.box("castDk", 0.05, 0.05, 0.13, x, 0.485, z, { r: 0 }); }
      b.box([0x8a6b44, "side"], 5.8, 0.2, 0.06, 0, 0.14, -4.95, { r: 0.006 }); b.box("steel", 5.8, 0.05, 0.075, 0, 0.055, -4.95, { r: 0 }); for (const x of [-2.4, -0.8, 0.8, 2.4]) b.bar("castDk", [x, 0.5, -4.42], [x, 0.18, -4.93], 0.05, 0.014, 0);
    }, []);
  }
  function waterTruck(tone) {
    const t = lugWheel(0.5, 0.28, 0xd8d8d2, 0), t2 = lugWheel(0.5, 0.26, 0xd8d8d2, -1), L = []; for (const s of [-1, 1]) { L.push([s * 0.98, 0.5, 2.45, 0, t]); for (const z of [-1.55, -2.65]) L.push([s * 0.98, 0.5, z, 0, t], [s * 0.66, 0.5, z, 0, t2]); }
    return still("water-truck|" + tone, function (b) {
      const T = [tone, "gloss"]; chassis(b, -3.45, 3.1, 0.86, 0.42); axle(b, 2.45, 0.5, 0.88); for (const z of [-1.55, -2.65]) axle(b, z, 0.5, 0.6);
      cab(b, { w: 2.2, z0: 1.52, z1: 3.44, y0: 0.98, y1: 2.72, y: 0.66, tone: 0xf1ece0, arch: [2.45, 0.6, 0.5], seat: [0.5, 2.36], cushion: 0.48 }); for (const s of [-1, 1]) b.box(T, 0.008, 0.09, 1.7, s * 1.102, 1.3, 2.46, { r: 0 }); b.box("black", 2.26, 0.28, 0.18, 0, 0.6, 3.5, { r: 0.04 }); b.box("white", 0.4, 0.11, 0.01, 0, 0.6, 3.594, { r: 0 });
      // the barrel lying along the frame, its hoops and its saddle; on top the walkway, the manhole, the filler
      const e = (y, k, F) => b.loft(F, [[y - 0.03, 0.998 + k, 0.818 + k, 0, 2.3], [y - 0.03, 1.006 + k, 0.826 + k, 0, 2.3], [y + 0.03, 1.006 + k, 0.826 + k, 0, 2.3], [y + 0.03, 0.998 + k, 0.818 + k, 0, 2.3]], { seg: 32, open: true });
      b.push(0, 1.78, 0, PI / 2); b.loft(T, [[-3.32, 0.55, 0.42, 0, 2.3], [-3.28, 0.82, 0.66, 0, 2.3], [-3.2, 0.96, 0.785, 0, 2.3], [-3.06, 1.0, 0.82, 0, 2.3], [1.08, 1.0, 0.82, 0, 2.3], [1.22, 0.96, 0.785, 0, 2.3], [1.3, 0.82, 0.66, 0, 2.3], [1.34, 0.55, 0.42, 0, 2.3]], { seg: 32 }); for (const y of [-3.03, -1.66, -0.29, 1.05]) e(y, 0, "alloy"); b.pop();
      for (const s of [-1, 1]) { b.box("white", 0.012, 0.2, 3.2, s * 1.003, 1.8, -0.98, { r: 0.002 }); for (let i = 0; i < 5; i++) b.box("black", 0.24, 0.12, 0.12, s * 0.5, 0.93, -2.9 + i * 0.95, { r: 0.01 }); b.box(DK, 0.24, 0.42, 0.8, s * 0.92, 0.66, 0.35, { r: 0.03 }); for (const z of [-1.55, -2.65]) b.guard("black", s * 0.84, 0.5, z, 0.545, 0.64, 0.4, PI - 0.4, 0.014); }
      b.box("alloy", 0.6, 0.03, 3.0, 0, 2.63, -1.0, { r: 0.004 }); for (let i = 0; i < 12; i++) b.box("steel", 0.56, 0.006, 0.02, 0, 2.647, -2.4 + i * 0.25, { r: 0 }); b.lathe("alloy", [[0.24, 0], [0.24, 0.07], [0.2, 0.09], [0, 0.1]], 0, 2.64, -0.4, "y", { seg: 18 }); for (const s of [-1, 1]) b.tube("yellow", [[s * 0.34, 2.62, 0.45], [s * 0.34, 2.9, 0.4], [s * 0.34, 2.9, -2.4], [s * 0.34, 2.62, -2.45]], 0.016, { n: 12, seg: 6 });
      // astern: the pump, its hose, the ladder, and the bar with its fan nozzles
      b.box(GREY, 0.7, 0.42, 0.42, -0.4, 1.04, -3.4, { r: 0.03 }); b.lathe("cast", [[0.13, 0], [0.13, 0.12], [0.07, 0.15], [0.05, 0.24]], 0.18, 1.0, -3.36, "x", { seg: 14 }); gauge(b, -0.52, 1.14, -3.616, 0.05, PI); b.tube("rubber", [[0.4, 1.0, -3.36], [0.62, 0.98, -3.5], [0.58, 0.82, -3.66], [0.3, 0.74, -3.7]], 0.04, { n: 8, seg: 8 });
      b.rod("alloy", [-2.4, 0.72, -3.7], [2.4, 0.72, -3.7], 0.045, 0.045, 10, true); for (let i = 0; i < 9; i++) { const x = -2.24 + i * 0.56; b.cyl("steel", 0.028, 0.08, x, 0.66, -3.72, "y", { seg: 8 }); b.box("red", 0.1, 0.03, 0.04, x, 0.612, -3.735, { r: 0 }); } for (const s of [-1, 1]) { b.bar("castDk", [s * 0.42, 0.8, -3.4], [s * 0.42, 0.74, -3.7], 0.05, 0.05); b.bar("castDk", [s * 0.5, 1.0, -3.42], [s * 1.7, 0.76, -3.7], 0.03, 0.03); }
      for (const x of [0.62, 0.96]) b.rod("alloy", [x, 0.86, -3.42], [x, 2.4, -3.36], 0.016, 0.016, 7); for (let i = 0; i < 6; i++) b.rod("alloy", [0.62, 0.98 + i * 0.27, -3.415 + i * 0.01], [0.96, 0.98 + i * 0.27, -3.415 + i * 0.01], 0.013, 0.013, 6); bumperRear(b, 2.1, 0.86, -3.5);
      b.lathe("amber", [[0.07, 0], [0.07, 0.03], [0.062, 0.1], [0.03, 0.13], [0, 0.135]], 0, 2.72, 2.3, "y", { seg: 14 });
    }, L);
  }

  CBZ.farmBodies = { tractor: farmTractor, trailer: farmTrailer, harrow: harrow, waterTruck: waterTruck };
  // ---- A PORT'S AND A TIMBER YARD'S --------------------------------------
  // a box of glass on four posts: o.w wide about o.x, z0 to z1, floor y0, roof y1; the front leans back by o.lean; a man's seat in it
  function glassCab(b, o) {
    const hw = o.w / 2, T = [o.tone, "gloss"], l = o.lean == null ? 0.18 : o.lean, up = o.door || 0.42, P = (s, y, z) => [s * hw, y, z], zf = (y) => o.z1 - l * (y - o.y0) / (o.y1 - o.y0); b.push(o.x, 0, 0);
    b.box("matte", o.w, 0.05, o.z1 - o.z0, 0, o.y0 - 0.02, (o.z0 + o.z1) / 2, { r: 0 }); const waist = o.y0 + up, my = (waist + o.y1) / 2, mz = o.z0 + (o.z1 - o.z0) * 0.42; for (const s of [-1, 1]) {
      for (const q of [[P(s, o.y0, o.z0), P(s, o.y1, o.z0)], [P(s, o.y0, o.z1), P(s, o.y1, o.z1 - l)], [P(s, o.y0, mz), P(s, o.y1, mz)], [P(s, o.y1, o.z0), P(s, o.y1, o.z1 - l)], [P(s, waist, o.z0), P(s, waist, zf(waist))]]) b.bar(T, q[0], q[1], 0.055, 0.06, 0.01);
      b.plate("glass", [[o.z0, waist], [zf(waist), waist], [o.z1 - l, o.y1], [o.z0, o.y1]], s * hw, 0.008, { bevel: 0 }); b.plate(T, [[o.z0, o.y0], [o.z1, o.y0], [zf(waist), waist], [o.z0, waist]], s * hw, 0.04, { bevel: 0.006 }); b.box("black", 0.03, 0.03, 0.13, s * (hw + 0.035), waist + 0.07, mz + 0.12, { r: 0.008 }); truckMirror(b, s, s * hw, my + 0.1, o.z1 - l * 0.5);
    }
    for (const f of [0, 1]) { const a = [0, waist, f ? zf(waist) : o.z0], c = [0, o.y1, f ? o.z1 - l : o.z0]; b.bar("glass", a, c, o.w - 0.04, 0.01, 0); b.bar(T, [0, o.y0, f ? o.z1 : o.z0], a, o.w - 0.03, 0.04, 0.006); for (const q of [a, c]) b.bar(T, [-hw, q[1], q[2]], [hw, q[1], q[2]], 0.055, 0.05, 0.01); }
    b.rod("black", [-0.12, waist + 0.03, zf(waist) + 0.02], [0.2, my + 0.12, zf(my + 0.12) + 0.018], 0.008, 0.006, 6);
    const rc = (o.z0 + o.z1 - l) / 2, rl = (o.z1 - l - o.z0) / 2; b.loft(T, [[o.y1, hw + 0.04, rl + 0.06, rc, 8], [o.y1 + 0.05, hw + 0.06, rl + 0.08, rc, 8], [o.y1 + 0.1, hw, rl + 0.02, rc, 7], [o.y1 + 0.115, hw * 0.7, rl * 0.7, rc, 6]], { seg: 24 }); for (const s of [-1, 1]) lamp(b, "front", s * hw * 0.72, o.y1 + 0.05, o.z1 - l + 0.075, 0.055); b.lathe("amber", [[0.06, 0], [0.06, 0.03], [0.055, 0.1], [0.03, 0.13], [0, 0.135]], -hw * 0.5, o.y1 + 0.1, o.z0 + 0.25, "y", { seg: 12 });
    const sz = o.z0 + 0.42; seat(b, 0, o.y0 + 0.5, sz, 0.48); b.box("black", 0.36, 0.36, 0.38, 0, o.y0 + 0.19, sz, { r: 0.03 }); b.box("castDk", o.w * 0.62, 0.16, 0.14, 0, o.y0 + 0.66, o.z1 - l * 0.3 - 0.2, { r: 0.03 }); b.box("black", 0.16, 0.6, 0.12, 0, o.y0 + 0.32, o.z1 - l * 0.3 - 0.18, { r: 0.03 }); steering(b, 0, o.y0 + 0.78, sz + 0.44, [0, o.y0 + 0.6, sz + 0.6], 0.18); for (const s of [-1, 1]) { b.box("black", 0.09, 0.05, 0.3, s * 0.3, o.y0 + 0.66, sz + 0.05, { r: 0.015 }); b.rod("black", [s * 0.3, o.y0 + 0.68, sz + 0.17], [s * 0.3, o.y0 + 0.84, sz + 0.19], 0.014, 0.018, 7); }
    b.pop();
  }
  // a run of box section between two points, its edges welded over; and a ram: barrel, then its bright rod
  function girder(b, F, p, q, w, h) { const n = Math.hypot(q[1] - p[1], q[2] - p[2]), a = Math.atan2(q[1] - p[1], q[2] - p[2]); b.push(p[0], p[1], p[2], -a); b.box(F, w, h, n, 0, 0, n / 2, { r: 0.012 }); for (const y of [-1, 1]) b.box(F, w + 0.07, 0.03, n, 0, y * h / 2, n / 2, { r: 0 }); return () => b.pop(); }
  function ram(b, p, q, r, k) { const m = p.map((v, i) => v + (q[i] - v) * (k || 0.6)); b.rod("black", p, m, r, r, 12); b.rod("chrome", m, q, r * 0.55, r * 0.55, 10); for (const v of [p, q]) b.cyl("castDk", r * 1.15, r * 3, v[0], v[1], v[2], "x", { seg: 10 }); }
  const YEL = 0xd9a017;
  // its front axle at z 2.6 between the big tyres; the boom's pin at (0.6, 3.4, -2.4), len to its head, raised by lift; the spreader hangs level there
  function reachStacker(len, lift) {
    const big = lugWheel(0.95, 0.72, YEL, 0), sm = lugWheel(0.8, 0.6, YEL, 0);
    return still("reach-stacker|" + len + "|" + lift, function (b) {
      const T = [YEL, "gloss"], px = 0.6, py = 3.4, pz = -2.4, S = Math.sin(lift), C = Math.cos(lift), on = (u, v) => [px, py + S * u + C * v, pz + C * u - S * v];
      for (const s of [-1, 1]) { b.plate(T, [[-4.2, 1.0], [-3.9, 0.7], [3.3, 0.7], [3.7, 1.0], [3.7, 1.5], [2.0, 1.75], [-4.2, 1.75]], s * 1.05, 0.14, { bevel: 0.012 }); b.box("black", 0.9, 0.03, 4.3, s * 1.58, 1.74, -0.5, { r: 0 }); b.guard(T, s * 1.74, 0.95, 2.6, 1.06, 0.78, 0.5, PI - 0.4, 0.05); for (let i = 0; i < 3; i++) b.box("black", 0.34, 0.03, 0.42, s * 1.92, 0.55 + i * 0.4, 0.75, { r: 0.004 }); for (const z of [0.55, 0.95]) b.box("black", 0.05, 1.3, 0.03, s * 2.06, 1.0, z, { r: 0 }); for (const z of [-2.6, -1.2, 0.3]) b.rod("yellow", [s * 2.0, 1.75, z], [s * 2.0, 2.75, z], 0.018, 0.018, 7); for (const y of [2.3, 2.75]) b.rod("yellow", [s * 2.0, y, -2.6], [s * 2.0, y, 0.3], 0.018, 0.018, 7); }
      b.box("castDk", 2.0, 0.5, 6.6, 0, 1.15, -0.3, { r: 0.02 }); b.box("black", 2.2, 0.04, 5.6, 0, 1.76, -0.7, { r: 0 }); for (const q of [[2.6, 0.95, 0.24], [-3.2, 0.8, 0.17]]) { b.rod("castDk", [-1.5, q[1], q[0]], [1.5, q[1], q[0]], q[2], q[2], 12); b.box("castDk", 0.5, 0.5, 0.55, 0, q[1], q[0], { r: 0.08 }); }
      // the counterweight, the engine under its cover ahead of it
      b.loft(T, [[0.85, 1.6, 0.5, -4.2, 7], [1.0, 1.9, 0.62, -4.25, 7], [2.7, 1.98, 0.66, -4.25, 7], [2.95, 1.9, 0.58, -4.2, 7], [3.0, 1.7, 0.45, -4.2, 6]], { seg: 30 }); b.hazard(3.2, 0.26, 0, 1.2, -4.915, { ry: PI }); for (const s of [-1, 1]) { block(b, "tail", s * 1.5, 1.62, -4.9, 0.24, 0.12, PI); block(b, "amber", s * 1.2, 1.62, -4.9, 0.14, 0.12, PI); } b.box("white", 0.9, 0.3, 0.012, 0, 2.2, -4.92, { r: 0 });
      b.box(T, 1.7, 0.95, 1.9, -0.85, 2.25, -2.55, { r: 0.06 }); louvres(b, -1.705, 2.3, -2.55, 1.4, 0.6, 9, -1); b.lathe("castDk", [[0.1, 0], [0.1, 0.7], [0.06, 0.74], [0.06, 1.1], [0.05, 1.1]], -1.35, 2.7, -3.1, "y", { seg: 14 });
      // the boom: its cheeks at the pin, the outer section, the inner run out of it, rams from the front of the frame
      for (const s of [-1, 1]) { b.plate(T, [[-3.4, 1.7], [-1.5, 1.7], [-2.05, 3.65], [-2.4, 3.8], [-2.75, 3.65]], px + s * 0.6, 0.09, { bevel: 0.01 }); ram(b, [px + s * 0.62, 1.7, 0.75], [px + s * 0.62, on(len * 0.4, -0.45)[1], on(len * 0.4, -0.45)[2]], 0.15, 0.62); } b.cyl("steel", 0.13, 1.42, px, py, pz, "x", { seg: 14 });
      const L1 = len * 0.62; girder(b, T, on(-0.35, 0), on(L1, 0), 0.8, 0.98)(); girder(b, [0xb8860f, "gloss"], on(L1 - 0.4, 0), on(len, 0), 0.6, 0.74)(); let off = girder(b, T, on(L1 - 0.5, 0), on(L1, 0), 0.92, 1.1); off(); b.push(px, py, pz, -lift); for (const s of [-1, 1]) { b.box("black", 0.012, 0.3, L1 * 0.42, s * 0.408, 0, L1 * 0.5, { r: 0.004 }); b.tube("rubber", [[s * 0.2, 0.54, -0.2], [s * 0.2, 0.57, L1 * 0.5], [s * 0.2, 0.57, L1 - 0.6]], 0.025, { n: 5, seg: 6 }); } b.box("castDk", 0.22, 0.09, L1 - 1.2, 0, 0.56, L1 / 2, { r: 0.01 }); b.hazard(0.62, 0.3, 0, -0.1, len + 0.007, {}); b.pop();
      // the head: a hanger, the slew ring, the spreader run out to forty feet, a lock at each corner
      const e = on(len, 0), hy = e[1] - 0.3, hz = e[2] + 0.1; for (const s of [-1, 1]) b.plate(T, [[hz - 0.5, hy + 0.5], [hz + 0.26, hy + 0.62], [hz + 0.3, hy - 0.35], [hz - 0.3, hy - 0.35]], px + s * 0.36, 0.07, { bevel: 0.008 }); b.cyl("steel", 0.09, 0.9, px, hy + 0.2, hz, "x", { seg: 12 }); b.cyl("castDk", 0.42, 0.22, px, hy - 0.44, hz, "y", { seg: 20 }); b.box(T, 2.6, 0.42, 1.1, px, hy - 0.76, hz, { r: 0.03 });
      const sy = hy - 0.8; for (const q of [-1, 1]) { b.box(T, 5.4, 0.3, 0.26, px, sy, hz + q * 0.36, { r: 0.012 }); b.box([0xb8860f, "gloss"], 11.6, 0.2, 0.18, px, sy, hz + q * 0.36, { r: 0 }); b.box(T, 0.3, 0.32, 2.44, px + q * 5.95, sy, hz, { r: 0.02 }); b.hazard(0.3, 0.24, px + q * 5.95, sy, hz + 1.226, {}); ram(b, [px + q * 1.4, sy + 0.05, hz], [px + q * 5.7, sy + 0.05, hz], 0.06, 0.4); for (const k of [-1, 1]) { b.box("castDk", 0.24, 0.3, 0.22, px + q * 5.95, sy - 0.28, hz + k * 1.1, { r: 0.01 }); b.cyl("steel", 0.05, 0.12, px + q * 5.95, sy - 0.48, hz + k * 1.1, "y", { seg: 8 }); lamp(b, "front", px + q * 1.0, sy + 0.05, hz + k * 0.555, 0.08, k > 0 ? 0 : PI); } }
      glassCab(b, { x: -1.0, w: 1.4, z0: -0.9, z1: 0.95, y0: 1.82, y1: 3.75, tone: YEL, lean: 0.22, door: 0.36 }); for (const s of [-1, 1]) { lamp(b, "front", s * 1.75, 2.12, 3.05, 0.11); b.rod("black", [s * 1.75, 1.86, 3.0], [s * 1.75, 2.05, 3.0], 0.03, 0.03, 6); b.box("amber", 0.12, 0.06, 0.04, s * 1.95, 2.08, 3.06, { r: 0.008 }); } b.hazard(2.0, 0.24, 0, 1.24, 3.71, {}); b.box("black", 2.24, 0.5, 0.05, 0, 1.24, 3.68, { r: 0 });
    }, [[1.74, 0.95, 2.6, 0, big], [-1.74, 0.95, 2.6, 0, big], [1.72, 0.8, -3.2, 0, sm], [-1.72, 0.8, -3.2, 0, sm]]);
  }
  // a terminal tractor with its skeleton trailer: the box's locks at y 1.2, z -4.5 to 7.7; the tractor's bumper at 10.5
  function boxTruck() {
    const t = lugWheel(0.5, 0.28, 0xd8d8d2, 0), t2 = lugWheel(0.5, 0.26, 0xd8d8d2, -1), L = []; for (const s of [-1, 1]) { L.push([s * 0.98, 0.5, 9.55, 0, t]); for (const z of [-3.2, -1.9, 6.5]) L.push([s * 1.0, 0.5, z, 0, t], [s * 0.68, 0.5, z, 0, t2]); }
    return still("box-truck", function (b) {
      const R = [0x9c2f24, "satin"], Wt = [0xe6e6e0, "gloss"]; for (const s of [-1, 1]) { b.box(R, 0.03, 0.36, 9.6, s * 0.48, 0.9, 0.35, { r: 0 }); for (const y of [1.08, 0.72]) b.box(R, 0.16, 0.022, 9.6, s * 0.48, y, 0.35, { r: 0 }); b.box(R, 0.16, 0.18, 2.7, s * 0.48, 1.02, 6.4, { r: 0.006 }); for (const z of [-4.38, 7.58]) { b.box("castDk", 0.2, 0.06, 0.2, s * 1.13, 1.17, z, { r: 0.006 }); b.box("steel", 0.06, 0.05, 0.1, s * 1.13, 1.2, z, { r: 0.004 }); } for (const z of [-3.2, -1.9]) { b.guard("black", s * 0.84, 0.5, z, 0.545, 0.64, 0.5, PI - 0.5, 0.012); } for (const z of [0.6, 4.2]) b.box("amber", 0.012, 0.05, 0.1, s * 1.225, 1.06, z, { r: 0 });
        b.rod("castDk", [s * 0.72, 0.9, 4.2], [s * 0.72, 0.24, 4.2], 0.06, 0.05, 8); b.cyl("castDk", 0.13, 0.03, s * 0.72, 0.22, 4.2, "y", { seg: 12 }); }
      for (const z of [-4.38, -2.55, 0.6, 2.4, 4.2, 7.58]) b.box(R, z < -4 || z > 7 ? 2.44 : 2.3, 0.14, 0.14, 0, 1.06, z, { r: 0.008 }); for (const z of [-3.2, -1.9, 6.5]) axle(b, z, 0.5, 0.62); b.bar("castDk", [-0.72, 0.5, 4.2], [0.72, 0.5, 4.2], 0.04, 0.04, 0); b.rod("steel", [0.72, 0.6, 4.2], [0.96, 0.6, 4.2], 0.014, 0.014, 6); b.box("black", 2.3, 0.12, 0.06, 0, 0.62, -4.4, { r: 0.01 }); for (const s of [-1, 1]) b.box("black", 0.06, 0.4, 0.06, s * 0.6, 0.82, -4.4, { r: 0 }); b.hazard(1.1, 0.1, 0, 0.62, -4.435, { ry: PI }); for (const s of [-1, 1]) { block(b, "tail", s * 0.98, 0.62, -4.435, 0.2, 0.09, PI); block(b, "amber", s * 0.74, 0.62, -4.435, 0.1, 0.09, PI); }
      // the tractor: a frame, the fifth wheel, a cab for one on the left of the engine
      chassis(b, 5.4, 10.2, 0.72, 0.42); b.lathe("castDk", [[0, 0], [0.46, 0], [0.46, 0.05], [0, 0.06]], 0, 0.86, 6.6, "y", { seg: 20 }); for (const s of [-1, 1]) { b.box("castDk", 0.08, 0.16, 0.5, s * 0.34, 0.79, 6.6, { r: 0.01 }); b.guard("black", s * 0.99, 0.5, 9.55, 0.56, 0.32, 0.35, PI - 0.35, 0.014); b.box("black", 0.012, 0.32, 0.5, s * 0.84, 0.44, 5.75, { r: 0, ry: PI / 2 }); lamp(b, "front", s * 0.86, 0.72, 10.42, 0.085); block(b, "amber", s * 1.04, 0.72, 10.42, 0.07, 0.1); } axle(b, 9.55, 0.5, 0.9);
      b.box("black", 2.34, 0.34, 0.2, 0, 0.7, 10.32, { r: 0.05 }); b.hazard(1.1, 0.13, 0, 0.72, 10.424, {}); b.box("black", 2.2, 0.03, 1.5, 0, 0.94, 8.62, { r: 0 }); b.box(DK, 0.36, 0.42, 0.9, 0.9, 0.62, 8.35, { r: 0.04 }); tankAlong(b, "alloy", -0.9, 0.66, 7.85, 8.8, 0.22);
      glassCab(b, { x: -0.5, w: 1.24, z0: 8.35, z1: 10.2, y0: 1.02, y1: 2.72, tone: 0xe6e6e0, lean: 0.16, door: 0.55 }); b.loft(Wt, [[0.95, 0.5, 0.9, 9.28, 9], [1.5, 0.5, 0.9, 9.28, 9], [1.72, 0.48, 0.86, 9.24, 8], [1.78, 0.42, 0.76, 9.2, 7]], { x: 0.68, seg: 24 }); b.box("hole", 0.7, 0.44, 0.02, 0.68, 1.3, 10.18, { r: 0 }); for (let i = 0; i < 6; i++) b.box("black", 0.72, 0.03, 0.03, 0.68, 1.12 + i * 0.07, 10.19, { r: 0.004 }); louvres(b, 1.182, 1.35, 9.2, 0.9, 0.3, 6, 1);
      b.lathe("castDk", [[0.05, 0], [0.05, 0.3], [0.1, 0.34], [0.1, 1.0], [0.05, 1.05], [0.05, 1.5], [0.04, 1.5]], 0.9, 1.2, 8.22, "y", { seg: 12 }); b.rod("castDk", [0.9, 0.94, 8.22], [0.9, 1.25, 8.22], 0.05, 0.05, 8); for (const x of [-0.2, 0.0, 0.2]) b.tube(x ? "red" : "black", [[x + 0.2, 1.5, 8.3], [x + 0.25, 1.25, 8.0], [x * 0.6, 1.3, 7.85], [x * 0.5, 1.02, 7.72]], 0.014, { n: 8, seg: 5 }); b.box("alloy", 0.5, 0.03, 0.26, -0.5, 0.62, 8.62, { r: 0.004 });
    }, L);
  }
  // a tracked loader: its house at z 0 on two crawlers, the jib up ahead and its grapple hung at z 5.8
  function logLoader() {
    return still("log-loader", function (b) {
      const T = [YEL, "gloss"], n = M.few() ? 22 : 34; for (const s of [-1, 1]) {
        const x = s * 1.05, r = 0.4, h = 1.4, P = 4 * h + 2 * PI * r; b.box("castDk", 0.26, 0.34, 2.8, x, 0.46, 0, { r: 0.03 }); for (const z of [-h, h]) { b.cyl("castDk", 0.34, 0.2, x, 0.46, z, "x", { seg: 16 }); b.cyl("steel", 0.12, 0.3, x, 0.46, z, "x", { seg: 12 }); } for (let i = 0; i < 6; i++) b.cyl("castDk", 0.12, 0.34, x, 0.2, -1.1 + i * 0.44, "x", { seg: 10 });
        for (let i = 0; i < n; i++) { let u = i / n * P, y, z, a; if (u < 2 * h) { z = -h + u; y = 0.46 - r; a = 0; } else if (u < 2 * h + PI * r) { const q = (u - 2 * h) / r; z = h + Math.sin(q) * r; y = 0.46 - Math.cos(q) * r; a = -q; } else if (u < 4 * h + PI * r) { z = h - (u - 2 * h - PI * r); y = 0.46 + r; a = 0; } else { const q = (u - 4 * h - PI * r) / r; z = -h - Math.sin(q) * r; y = 0.46 + Math.cos(q) * r; a = -q; } b.push(x, y, z, a); b.box("cast", 0.5, 0.05, P / n * 0.9, 0, 0, 0, { r: 0 }); b.box("castDk", 0.5, 0.09, 0.025, 0, 0, 0, { r: 0 }); b.pop(); }
      }
      b.box("castDk", 1.6, 0.4, 1.7, 0, 0.62, 0, { r: 0.05 }); b.cyl("castDk", 0.62, 0.22, 0, 0.92, 0, "y", { seg: 24 }); b.box("black", 2.3, 0.1, 3.0, 0, 1.06, -0.3, { r: 0.02 });
      b.box(T, 2.3, 0.95, 1.0, 0, 1.6, -1.2, { r: 0.06 }); b.loft(T, [[1.12, 1.1, 0.24, -1.78, 5], [1.25, 1.16, 0.3, -1.78, 5], [1.95, 1.16, 0.3, -1.78, 5], [2.1, 1.08, 0.24, -1.76, 5]], { seg: 24 }); b.hazard(1.7, 0.16, 0, 1.35, -2.09, { ry: PI }); for (const s of [-1, 1]) { louvres(b, s * 1.152, 1.6, -1.2, 0.7, 0.5, 7, s); block(b, "tail", s * 0.98, 1.75, -2.07, 0.12, 0.07, PI); b.rod("yellow", [s * 1.1, 2.1, -1.6], [s * 1.1, 2.55, -1.6], 0.016, 0.016, 6); } b.rod("yellow", [-1.1, 2.55, -1.6], [1.1, 2.55, -1.6], 0.016, 0.016, 6); b.lathe("castDk", [[0.06, 0], [0.06, 0.5], [0.05, 0.5]], 0.7, 2.05, -1.1, "y", { seg: 10 }); b.box(T, 0.8, 0.8, 1.5, 0.72, 1.5, 0.1, { r: 0.05 });
      glassCab(b, { x: -0.68, w: 1.0, z0: -0.62, z1: 1.05, y0: 1.14, y1: 2.85, tone: YEL, lean: 0.14, door: 0.3 });
      // jib, stick, grapple
      const A = [0.18, 1.7, 0.75], K = [0.18, 4.6, 3.3], E = [0.18, 2.95, 5.7]; for (const s of [-1, 1]) b.plate(T, [[0.3, 1.15], [1.15, 1.15], [0.95, 1.85], [0.6, 1.85]], A[0] + s * 0.24, 0.05, { bevel: 0.006 }); girder(b, T, A, K, 0.34, 0.46)(); girder(b, T, [0.18, 5.0, 2.72], E, 0.28, 0.36)(); for (const p of [A, K, E]) b.cyl("steel", 0.07, 0.5, p[0], p[1], p[2], "x", { seg: 10 });
      for (const s of [-1, 1]) ram(b, [0.18 + s * 0.25, 1.28, 1.05], [0.18 + s * 0.25, 3.05, 2.12], 0.075, 0.62); ram(b, [0.18, 3.55, 1.95], [0.18, 5.02, 2.72], 0.07, 0.55); b.tube("rubber", [[0.38, 1.9, 0.9], [0.4, 4.2, 2.75], [0.4, 4.95, 3.25], [0.36, 4.3, 4.1], [0.33, 3.0, 5.6]], 0.02, { n: 12, seg: 5 });
      b.bar("castDk", E, [0.18, 2.45, 5.72], 0.12, 0.12, 0.01); b.cyl("castDk", 0.2, 0.2, 0.18, 2.36, 5.72, "y", { seg: 14 }); b.box(T, 0.6, 0.18, 0.4, 0.18, 2.2, 5.72, { r: 0.02 }); for (const s of [-1, 1]) for (const z of [-0.13, 0.13]) { const q = [[0.22, 2.15], [0.62, 1.9], [0.7, 1.5], [0.44, 1.12], [0.12, 1.02]]; for (let i = 0; i < 4; i++) b.bar("castDk", [0.18 + s * q[i][0], q[i][1], 5.72 + z], [0.18 + s * q[i + 1][0], q[i + 1][1], 5.72 + z], 0.05, 0.13 - i * 0.02, 0.006); }
    }, []);
  }
  // several of them standing in one yard as one group, a mesh a material: list of [body, x, z, ry]
  function yard(name, list) { const g = new THREE.Group(); g.name = name; for (const q of list) for (const m of q[0].children.slice()) { m.position.set(q[1], 0, q[2]); m.rotation.y = q[3]; g.add(m); } fold(g); return g; }
  CBZ.yardBodies = { reachStacker: reachStacker, boxTruck: boxTruck, logLoader: logLoader, yard: yard };

  CBZ.airsideBodies = { tug: tug, tractor: tractor, cart: cart, catering: catering, bowser: bowser, stairs: stairs, forklift: forklift, followMe: followMe, crashTender: crashTender };
})();
