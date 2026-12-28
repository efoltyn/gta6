/* ============================================================
   world/boatparts.js: WHAT IS BOLTED TO A SMALL BOAT. Motors, seats, consoles, screens, cleats, drawn into a bag of
   city/machinekit.js so a boat's fittings are one mesh (plus its glass, its displays and the wheel that turns).

   Everything is placed in hull metres, bow +z, y 0 the waterline, port +x.
     const f = CBZ.boatParts.fit(root, M);     // M: world/water_hulls.js's materials
     f.outboard(x, y, z, hp) -> { propAt, top, scale }     y is the anti-ventilation plate
     f.sterndrive(x, y, z, hp) -> the same
     f.bucket(x, y, z, floor)   a helm chair, y the top of its cushion       f.cushion(w, h, d, x, y, z, o)
     f.wheel(x, y, z, r, rx, from)   f.levers(x, y, z, n)   f.cleat(x, y, z, ry)
     f.display(x, y, z, w, h, rx)   f.dial(x, y, z, r, rx, kind)   f.compass(x, y, z, r)   dark glass, a needle on its stop: what they read comes
                                on when somebody takes the helm (world/water_dash.js, off the lists the root keeps)
     f.helm({ x, y, z, w, d, h, wheels, n, mon, F, levers })   a whole console stood on floor y, its aft face at z, a wheel at each x in wheels
     f.windscreen(half, h, lean)   half: its foot from the middle to its port end, [[x, y, z], ...]
     f.well(z0, z1, x, floor, topAt)   the moulded lining of an open cockpit
     f.hatch(x, y, z, r)   f.planks(w, d, x, y, z)   f.b is the bag      f.done() puts the meshes into root
   CBZ.boatParts.of(root, M) hands out one fit a root; water_hulls' batching calls flush(root).      */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, MK = CBZ && CBZ.machine;
  if (!THREE || !MK) return;
  const PI = Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const GEL = [0xeceeef, "gloss"], VINYL = [0xdcd8ce, "side"], PIPE = [0x2b3a4d, "side"], TEAK = [0x9a7148, "side"], CAULK = [0x1c1a18, "side"];

  function fit(root, M) {
    const b = MK.bag({ lean: MK.few() });
    const f = { b: b, GEL: GEL, VINYL: VINYL, PIPE: PIPE, TEAK: TEAK };

    /* A MOTOR THAT HANGS ON THE TRANSOM. Its powerhead grows with its horsepower, its leg does not: 0.72 m from the
       plate to the bracket, on every one. */
    f.outboard = function (x, y, z, hp, o) {
      const s = clamp(Math.pow(Math.max(2, hp || 90) / 90, 1 / 3), 0.6, 1.5), SH = 0.72, tone = (o && o.tone) || "gloss", band = (o && o.band) || [0x9fb0bd, "silver"], big = hp >= 100;
      b.push(x || 0, y || 0, z || 0);
      // gearcase, skeg, the plate, a leg shaped to the water
      b.lathe("cast", [[0, 0.2 * s], [0.035 * s, 0.185 * s], [0.062 * s, 0.12 * s], [0.074 * s, 0.02 * s], [0.074 * s, -0.16 * s], [0.06 * s, -0.27 * s], [0.052 * s, -0.31 * s], [0, -0.31 * s]].reverse(), 0, -0.12 * s, 0, "z", { seg: 16 });
      b.plate("cast", [[0.1 * s, -0.16 * s], [-0.16 * s, -0.16 * s], [-0.15 * s, -0.33 * s], [-0.06 * s, -0.35 * s], [0.04 * s, -0.27 * s]], 0, 0.02 * s, { bevel: 0.004 });
      b.push(0, 0, 0, 0, 0, PI / 2); b.plate("cast", [[0.13 * s, 0.03 * s], [0.1 * s, 0.085 * s], [-0.14 * s, 0.13 * s], [-0.27 * s, 0.12 * s], [-0.27 * s, -0.12 * s], [-0.14 * s, -0.13 * s], [0.1 * s, -0.085 * s], [0.13 * s, -0.03 * s]], 0, 0.02 * s, { bevel: 0.004 }); b.pop(); b.box("alloy", 0.02 * s, 0.05 * s, 0.07 * s, 0, -0.035 * s, -0.2 * s, { r: 0.004 });
      b.loft("cast", [[-0.14 * s, 0.032 * s, 0.13 * s, -0.01 * s, 2.2], [0.03, 0.036 * s, 0.13 * s, -0.01 * s, 2.2], [0.2, 0.058 * s, 0.125 * s, -0.02 * s, 2.4], [SH - 0.12, 0.075 * s, 0.13 * s, -0.03 * s, 2.6], [SH - 0.02, 0.1 * s, 0.16 * s, -0.05 * s, 3], [SH + 0.03, 0.13 * s, 0.2 * s, -0.06 * s, 3]], { seg: 16, open: true });
      for (const q of [-1, 1]) for (let i = 0; i < 4; i++) b.box("hole", 0.004, 0.008, 0.07 * s, q * 0.036 * s, 0.05 + i * 0.022, 0.01 * s, { r: 0 });       // the water it drinks
      // the clamp on the transom, its tilt tube, the ram between
      for (const q of [-1, 1]) { b.plate("castDk", [[0.09 * s, SH + 0.05], [0.2 * s, SH + 0.07], [0.215 * s, SH - 0.02], [0.2 * s, SH - 0.32], [0.16 * s, SH - 0.32], [0.13 * s, SH - 0.1]], q * 0.125 * s, 0.026, { bevel: 0.005 }); b.cyl("steel", 0.018, 0.03, q * 0.13 * s, SH - 0.24, 0.205 * s, "z", { seg: 6 }); b.cyl("steel", 0.018, 0.03, q * 0.13 * s, SH - 0.06, 0.21 * s, "z", { seg: 6 }); }
      b.cyl("chrome", 0.019, 0.33 * s, 0, SH + 0.02, 0.13 * s, "x", { seg: 10 }); b.box("castDk", 0.16 * s, 0.3, 0.07, 0, SH - 0.14, 0.1 * s, { r: 0.016 }); b.rod("chrome", [0, SH - 0.3, 0.17 * s], [0, SH - 0.1, 0.07 * s], 0.018 * s, 0.018 * s, 8); b.rod("black", [0, SH - 0.32, 0.18 * s], [0, SH - 0.2, 0.12 * s], 0.032 * s, 0.032 * s, 8);
      // the cowl: a pan, a bright line, the lid that comes to a rounded crown and leans back
      const h0 = SH + 0.02, H = 0.14 + 0.42 * s; b.loft("castDk", [[h0, 0.12 * s, 0.19 * s, -0.05 * s, 3], [h0 + 0.05, 0.185 * s, 0.255 * s, -0.06 * s, 3.2], [h0 + 0.1, 0.2 * s, 0.275 * s, -0.062 * s, 3.4], [h0 + 0.115, 0.2 * s, 0.275 * s, -0.062 * s, 3.4]], { seg: 22 });
      b.loft(band, [[h0 + 0.115, 0.205 * s, 0.281 * s, -0.062 * s, 3.4], [h0 + 0.132, 0.205 * s, 0.281 * s, -0.062 * s, 3.4]], { seg: 22, open: true });
      b.loft(tone, [[h0 + 0.132, 0.2 * s, 0.276 * s, -0.062 * s, 3.4], [h0 + 0.35 * H, 0.206 * s, 0.284 * s, -0.066 * s, 3.4], [h0 + 0.66 * H, 0.2 * s, 0.276 * s, -0.074 * s, 3.1], [h0 + 0.84 * H, 0.176 * s, 0.248 * s, -0.082 * s, 2.8], [h0 + 0.95 * H, 0.128 * s, 0.188 * s, -0.09 * s, 2.5], [h0 + H, 0.05 * s, 0.09 * s, -0.095 * s, 2.2]], { seg: 22 });
      b.loft(band, [[h0 + 0.5 * H, 0.2075 * s, 0.2855 * s, -0.07 * s, 3.25], [h0 + 0.57 * H, 0.2065 * s, 0.2845 * s, -0.072 * s, 3.2]], { seg: 22, open: true }); if (big) b.loft([0xa3201b, "gloss"], [[h0 + 0.585 * H, 0.206 * s, 0.284 * s, -0.072 * s, 3.2], [h0 + 0.605 * H, 0.2055 * s, 0.283 * s, -0.073 * s, 3.2]], { seg: 22, open: true });
      for (let i = 0; i < 3; i++) b.box("matte", 0.2 * s, 0.016, 0.02, 0, h0 + (0.7 + i * 0.055) * H, (-0.346 + i * 0.012) * s, { r: 0 }); b.box("black", 0.11 * s, 0.03, 0.03, 0, h0 + 0.13, 0.212 * s, { r: 0.008 });
      b.tube("rubber", [[0.05 * s, h0 + 0.09, 0.2 * s], [0.07 * s, h0 + 0.16, 0.3 * s], [0.05 * s, h0 + 0.02, 0.42 * s]], 0.017 * s, { n: 7, seg: 6 });
      b.pop();
      return { scale: s, propAt: [x || 0, (y || 0) - 0.12 * s, (z || 0) - 0.36 * s], top: (y || 0) + h0 + H };
    };
    // the engine is under the sun pad: what hangs outside is a shield, a leg and its two rams
    f.sterndrive = function (x, y, z, hp) {
      const s = clamp(Math.pow(Math.max(40, hp || 260) / 260, 1 / 3), 0.7, 1.6); b.push(x || 0, y || 0, z || 0);
      b.box("cast", 0.44 * s, 0.56 * s, 0.05, 0, 0.32 * s, 0.13 * s, { r: 0.02 }); b.torus("castDk", 0.15 * s, 0.03 * s, 0, 0.34 * s, 0.1 * s, "z", { seg: 18 }); for (let i = 0; i < 4; i++) b.lathe("rubber", [[0.1 * s, -0.012], [0.125 * s, 0], [0.1 * s, 0.012]], 0, 0.34 * s, (0.085 - i * 0.026) * s, "z", { seg: 16 }); for (const q of [-1, 1]) for (const w of [0.1, 0.54]) b.cyl("steel", 0.016, 0.02, q * 0.18 * s, w * s, 0.1 * s, "z", { seg: 6 });
      b.loft("cast", [[-0.15 * s, 0.04 * s, 0.15 * s, -0.02 * s, 2.2], [0.04 * s, 0.045 * s, 0.15 * s, -0.02 * s, 2.2], [0.14 * s, 0.085 * s, 0.14 * s, -0.03 * s, 2.6], [0.26 * s, 0.12 * s, 0.15 * s, -0.05 * s, 3], [0.44 * s, 0.125 * s, 0.155 * s, -0.07 * s, 3], [0.54 * s, 0.1 * s, 0.13 * s, -0.08 * s, 2.8], [0.6 * s, 0.045 * s, 0.07 * s, -0.09 * s, 2.4]], { seg: 18 }); b.box("alloy", 0.09 * s, 0.05 * s, 0.006, 0, 0.42 * s, -0.226 * s, { r: 0 });
      b.push(0, 0, 0, 0, 0, PI / 2); b.plate("cast", [[0.16 * s, 0.05 * s], [0.1 * s, 0.14 * s], [-0.16 * s, 0.2 * s], [-0.32 * s, 0.18 * s], [-0.32 * s, -0.18 * s], [-0.16 * s, -0.2 * s], [0.1 * s, -0.14 * s], [0.16 * s, -0.05 * s]], 0, 0.022 * s, { bevel: 0.005 }); b.pop();
      b.lathe("cast", [[0, -0.36 * s], [0.06 * s, -0.36 * s], [0.072 * s, -0.3 * s], [0.088 * s, -0.16 * s], [0.088 * s, 0.04 * s], [0.07 * s, 0.15 * s], [0.04 * s, 0.225 * s], [0, 0.245 * s]], 0, -0.13 * s, 0, "z", { seg: 16 }); b.plate("cast", [[0.1 * s, -0.18 * s], [-0.16 * s, -0.18 * s], [-0.15 * s, -0.36 * s], [-0.05 * s, -0.38 * s], [0.05 * s, -0.3 * s]], 0, 0.024 * s, { bevel: 0.004 });
      for (const q of [-1, 1]) { b.rod("black", [q * 0.17 * s, 0.16 * s, 0.1 * s], [q * 0.15 * s, 0.2 * s, -0.08 * s], 0.03 * s, 0.03 * s, 10); b.rod("chrome", [q * 0.15 * s, 0.2 * s, -0.08 * s], [q * 0.13 * s, 0.23 * s, -0.2 * s], 0.015 * s, 0.015 * s, 8); }
      b.pop(); return { scale: s, propAt: [x || 0, (y || 0) - 0.13 * s, (z || 0) - 0.4 * s], top: (y || 0) + 0.6 * s };
    };

    // ---- UPHOLSTERY ------------------------------------------------------
    // a pad, its piping round the seam, its pleats across (o.n) along x or z (o.along)
    f.cushion = function (w, h, d, x, y, z, o) {                          // y: its middle
      o = o || {}; b.push(x, y, z, o.rx, o.ry, o.rz); const F = o.F || VINYL, r = Math.min(0.045, h * 0.42); b.box(F, w, h, d, 0, 0, 0, { r: r }); b.box(o.pipe || PIPE, w + 0.008, 0.012, d + 0.008, 0, h / 2 - r, 0, { r: r > 0.02 ? 0.004 : 0 });
      if (o.panel) b.box(o.panel, w - 0.1, h * 0.5, d - 0.1, 0, h * 0.25 + 0.004, 0, { r: 0.004 });
      const n = o.n || 0, y1 = h / 2 + (o.panel ? 0.0052 : 0.0015); for (let i = 1; i < n; i++) { const t = -0.5 + i / n; if (o.along === "z") b.box(o.pipe || PIPE, w - 2 * r, 0.004, 0.007, 0, y1, t * d, { r: 0 }); else b.box(o.pipe || PIPE, 0.007, 0.004, d - 2 * r, t * w, y1, 0, { r: 0 }); } b.pop();
    };
    // a helm chair: a pan with raised sides, a wrapped back, a pedestal on its flange
    f.bucket = function (x, y, z, floor, o) {
      o = o || {}; const w = o.w || 0.48, F = o.F || VINYL; b.push(x, 0, z, 0, o.yaw || 0);
      f.cushion(w - 0.1, 0.11, 0.46, 0, y - 0.055, 0.01, { F: F, n: 4, panel: o.panel }); for (const s of [-1, 1]) { b.box(F, 0.085, 0.15, 0.46, s * (w / 2 - 0.02), y - 0.035, 0, { r: 0.036 }); b.box(PIPE, 0.09, 0.012, 0.4, s * (w / 2 - 0.02), y - 0.03, 0, { r: 0 }); b.box(F, 0.075, 0.42, 0.13, s * (w / 2 - 0.025), y + 0.2, -0.235, { r: 0.032, rx: -0.16 }); }
      b.push(0, y + 0.22, -0.26, -0.16); b.box(F, w - 0.1, 0.5, 0.1, 0, 0, 0, { r: 0.04 }); if (o.panel) b.box(o.panel, w - 0.2, 0.36, 0.1, 0, -0.01, 0.004, { r: 0.004 }); for (let i = 1; i < 4; i++) b.box(PIPE, w - 0.17, 0.006, 0.006, 0, -0.2 + i * 0.1, 0.0535, { r: 0 }); b.box(GEL, w - 0.04, 0.5, 0.03, 0, 0.0, -0.05, { r: 0.012 }); b.pop();
      b.box(GEL, w, 0.05, 0.46, 0, y - 0.13, 0, { r: 0.02 }); b.lathe("alloy", [[0.15, floor], [0.15, floor + 0.012], [0.06, floor + 0.03], [0.045, floor + 0.05], [0.045, y - 0.15]], 0, 0, 0, "y", { seg: 16 }); b.bolts("steel", 6, 0.12, 0.009, 0, floor + 0.016, 0, "y"); b.pop();
    };

    // ---- WHAT THE HELM REACHES -------------------------------------------
    f.wheel = function (x, y, z, r, rx, from) {                          // rx: 0 lies flat like a bus's, -PI/2 stands it up facing astern. It turns, so it is a mesh of its own
      if (from) b.rod("alloy", from, [x, y, z], 0.03, 0.024, 10); const w = MK.bag({ lean: MK.few() }), at = new THREE.Group(), g = new THREE.Group();
      w.torus("black", r, 0.013, 0, 0, 0, "y", { seg: 24 }); for (let i = 0; i < 3; i++) { const t = i * 2.0944 + PI / 2; w.bar("chrome", [0, 0, 0], [r * Math.cos(t), 0, r * Math.sin(t)], 0.022, 0.008, 0.002); } w.lathe("black", [[0.045, -0.02], [0.045, 0.004], [0.03, 0.014], [0, 0.016]], 0, 0, 0, "y", { seg: 14 });
      w.build(g, {}, { name: "helm_rim", cast: false }); g.name = "helm_wheel"; g.traverse((o) => { o.userData.noMerge = true; if (o.isMesh) o.geometry._cbzFar = { out: 70, in: 60 }; });
      b.M[b.M.length - 1].decompose(at.position, at.quaternion, at.scale); at.position.copy(new THREE.Vector3(x, y, z).applyMatrix4(b.M[b.M.length - 1])); at.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rx)); at.name = "helm_column"; at.userData.noMerge = true; at.add(g); root.add(at);
    };
    // where the bag is drawing now, in the root's metres, for whoever lights it: the way a face looks is -z, turned by yaw and leaning back by pitch
    const spot = function (list, x, y, z, rx, more) { const m = b.M[b.M.length - 1], p = new THREE.Vector3(x, y, z).applyMatrix4(m), n = new THREE.Vector3(0, Math.sin(rx || 0), -Math.cos(rx || 0)).transformDirection(m), D = root.userData; (D[list] || (D[list] = [])).push(Object.assign({ x: p.x, y: p.y, z: p.z, yaw: Math.atan2(-n.x, -n.z) || 0, pitch: Math.asin(clamp(n.y, -1, 1)) }, more)); };
    f.levers = function (x, y, z, n) { b.box("black", 0.075 + 0.03 * (n || 1), 0.08, 0.13, x, y, z, { r: 0.018 }); for (let i = 0; i < (n || 1); i++) { const q = x + (i - ((n || 1) - 1) / 2) * 0.05; b.bar("chrome", [q, y + 0.03, z], [q, y + 0.16, z + 0.05], 0.014, 0.022, 0.004); b.limb("black", [q - 0.016, y + 0.165, z + 0.052], [q + 0.016, y + 0.165, z + 0.052], 0.019, 0.019, 8); } };
    f.display = function (x, y, z, w, h, rx) { spot("helmGlass", x, y, z, rx, { w: w, h: h }); b.push(x, y, z, rx); b.box("black", w + 0.036, h + 0.036, 0.03, 0, 0, 0, { r: 0.01 }); b.box("screen", w, h, 0.004, 0, 0, -0.0155, { r: 0 }); b.box("black", w * 0.5, 0.006, 0.006, 0, -h / 2 - 0.009, -0.016, { r: 0 }); b.pop(); };        // it is read from astern
    f.dial = function (x, y, z, r, rx, kind) {
      spot("helmDials", x, y, z, rx, { r: r, kind: kind }); b.push(x, y, z, rx); b.torus("chrome", r, 0.0045, 0, 0, -0.003, "z", { seg: 16, tube: 4 }); b.cyl([0xe6e7e2, "satin"], r, 0.006, 0, 0, 0, "z", { seg: 16 });
      if (!b.lean) for (let i = 0; i < 7; i++) { const a = PI * (1.25 - i * 0.25); b.box("black", 0.002, r * 0.16, 0.0012, -Math.cos(a) * r * 0.80, Math.sin(a) * r * 0.80, -0.0034, { r: 0, rz: PI / 2 - a + PI }); } b.box([0xa3201b, "gloss"], 0.0026, r * 0.72, 0.0016, r * 0.25, -r * 0.25, -0.0042, { r: 0, rz: -PI * 0.75 }); b.pop();
    };
    // a compass in a bowl: its card is laid in when somebody steers by it, and stands still in the world
    f.compass = function (x, y, z, r) { b.lathe("black", [[r * 1.16, 0], [r * 1.16, 0.026], [r * 1.02, 0.032], [r, 0.024], [0, 0.024]], x, y, z, "y", { seg: 18 }); b.torus("chrome", r * 1.09, 0.004, x, y + 0.031, z, "y", { seg: 18, tube: 4 }); const p = new THREE.Vector3(x, y + 0.0275, z).applyMatrix4(b.M[b.M.length - 1]); (root.userData.helmCards || (root.userData.helmCards = [])).push({ x: p.x, y: p.y, z: p.z, r: r * 0.98, tilt: 0 }); };
    f.switches = function (x, y, z, n, rx) { b.push(x, y, z, rx); b.box("black", n * 0.036 + 0.02, 0.05, 0.012, 0, 0, 0, { r: 0.004 }); for (let i = 0; i < n; i++) b.box(i % 3 ? "steel" : "red", 0.016, 0.026, 0.012, (i - (n - 1) / 2) * 0.036, 0, -0.006, { r: 0 }); b.pop(); };

    // one bent pane with its frame; lean: how far it falls back a metre of height
    /* A CONSOLE YOU STAND OR SIT ABAFT OF: lockers under, a dash leaning to whoever steers, a padded brow. n displays share
       it with the wheels; mon stands them on the brow instead, at a ship's size. */
    f.helm = function (o) {
      const h = o.h || 0.95, w = o.w, F = o.F || GEL, D = o.dash || [0x1b1d21, "side"], a = Math.atan2(0.22, 0.27), sa = Math.sin(a), ca = Math.cos(a), at = (t, out) => [h - 0.27 + 0.27 * t + out * sa, -0.05 + 0.22 * t - out * ca], wheels = o.wheels || [0], n = o.n || 0;
      b.push(o.x || 0, o.y, o.z); b.plate(F, [[0.09, 0], [0.09, 0.1], [0, 0.13], [0, h - 0.31], [-0.05, h - 0.27], [0.17, h], [o.d, h], [o.d, 0]], 0, w, { bevel: 0.012 }); b.box("black", w - 0.06, 0.09, 0.012, 0, 0.05, 0.088, { r: 0 });
      { const q = at(0.5, 0.002); b.push(0, q[0], q[1], a); b.box(D, w - 0.07, 0.31, 0.014, 0, 0, 0, { r: 0.006 }); b.pop(); } b.box(D, w - 0.03, 0.045, o.d - 0.2, 0, h + 0.018, 0.18 + (o.d - 0.2) / 2, { r: 0.018 }); b.limb(D, [-w / 2 + 0.05, h + 0.025, 0.17], [w / 2 - 0.05, h + 0.025, 0.17], 0.036, 0.036, 10);
      const m = Math.max(1, Math.round(w / 0.62)), pw = (w - 0.1) / m; for (let i = 0; i < m; i++) { const x = -w / 2 + 0.05 + pw * (i + 0.5), ph = h - 0.31 - 0.13 - 0.07, py = 0.165 + ph / 2; b.box("hole", pw - 0.05, ph, 0.005, x, py, -0.001, { r: 0 }); b.box(F, pw - 0.064, ph - 0.014, 0.014, x, py, -0.004, { r: 0.004 }); b.cyl("chrome", 0.017, 0.012, x + (i % 2 ? -1 : 1) * (pw / 2 - 0.075), py + ph * 0.3, -0.014, "z", { seg: 12 }); }
      for (const x of wheels) {
        const c = at(0.3, 0.17); f.wheel(x, c[0], c[1], o.r || 0.185, a - PI / 2, [x, at(0.3, 0)[0], at(0.3, 0)[1]]); for (const s of [-1, 1]) f.dial(x + s * ((o.r || 0.185) + 0.062), at(0.85, 0.014)[0], at(0.85, 0.014)[1], 0.038, a, s < 0 ? "fuel" : "rpm");      // (beside the rim: over it the wheel hid them)
        const q = at(0.2, 0.014); if (w > 1.2) f.switches(x - 0.36, q[0], q[1], 5, a); if (o.levers !== 0) f.levers(x + 0.31, h + 0.075, 0.25, o.levers || 2); b.rod("chrome", [x - 0.24, 0.24, -0.1], [x + 0.24, 0.24, -0.1], 0.014, 0.014, 8); for (const s of [-1, 1]) b.rod("chrome", [x + s * 0.2, 0.24, -0.1], [x + s * 0.2, 0.24, 0], 0.01, 0.01, 6);
        f.compass(x, h + 0.036, 0.27, 0.05);
      }
      const slot = (w - 0.12) / Math.max(1, n); for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.06 + slot * (i + 0.5), near = wheels.some((q) => Math.abs(q - x) < 0.14 + Math.min(0.42, slot * 0.8) / 2); if (o.mon) { const mw = Math.min(0.8, slot * 0.82), mh = Math.min(0.36, mw * 0.56); b.box("castDk", 0.07, 0.12, 0.05, x, h + 0.07, 0.34, { r: 0.006 }); f.display(x, h + 0.12 + mh / 2, 0.31, mw, mh, 0.12); }
        if (!near) { const q = at(o.mon ? 0.62 : 0.55, 0.018); if (o.mon) f.switches(x, q[0], q[1], Math.max(3, Math.min(9, Math.floor(slot / 0.055))), a); else f.display(x, q[0], q[1], Math.min(0.42, slot * 0.8), 0.2, a); }
      }
      b.pop();
    };

    f.windscreen = function (half, h, lean, o) {
      o = o || {}; const L = []; for (let i = half.length - 1; i > 0; i--) L.push([-half[i][0], half[i][1], half[i][2], i]); for (let i = 0; i < half.length; i++) L.push([half[i][0], half[i][1], half[i][2], i]);
      const rows = L.map(function (p, i) { const a = L[Math.max(0, i - 1)], c = L[Math.min(L.length - 1, i + 1)], tx = c[0] - a[0], tz = c[2] - a[2], l = Math.hypot(tx, tz) || 1, H = h.length ? h[p[3]] : h, at = (k, out) => [p[0] - (-tz / l) * (lean * H * k - out), p[1] + H * k, p[2] - (tx / l) * (lean * H * k - out)]; return [at(0, 0), at(0.5, H * 0.03), at(1, 0)]; });
      const S = MK.surf(rows), n = (L.length - 1) * 3; b.shell("glass", S, n, 2, 0); b.tube(o.foot || "black", rows.map((r) => r[0]), 0.016, { n: n, seg: 6 }); b.tube(o.rim || "chrome", rows.map((r) => r[2]), 0.013, { n: n, seg: 6 });
      const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(); for (const u of (o.posts || [0, 1])) { S(u, 0, p0); S(u, 1, p1); b.rod(o.rim || "chrome", p0.toArray(), p1.toArray(), 0.012, 0.012, 6); } return S;
    };
    // the moulded lining of an open cockpit: sides, after wall, and the coaming's soft edge
    f.well = function (z0, z1, x, floor, topAt, o) {
      o = o || {}; const F = o.F || GEL, n = 5, top = []; for (let i = 0; i <= n; i++) { const z = z0 + (z1 - z0) * i / n; top.push([z, topAt(z) - 0.006]); }
      for (const s of [-1, 1]) { b.plate(F, [[z1, floor]].concat([[z0, floor]], top), s * (x - 0.012), 0.024, { bevel: 0 }); b.tube(o.pad || VINYL, top.map((p) => [s * (x - 0.045), p[1] - 0.03, p[0]]), 0.036, { n: 12, seg: 8 }); b.tube("chrome", top.map((p) => [s * x, p[1] + 0.012, p[0]]), 0.01, { n: 10, seg: 5 }); for (const t of o.cups || []) b.torus("chrome", 0.042, 0.006, s * (x + 0.075), topAt(t) + 0.004, t, "y", { seg: 14 }); }
      b.box(F, 2 * x, topAt(z0) - floor, 0.024, 0, (topAt(z0) + floor) / 2 - 0.004, z0 + 0.012, { r: 0 });
    };
    // a cabin chair, turned any way: pad and frame are the finishes of its boat
    f.chair = function (x, y, z, yaw, F, G) {
      b.push(x, y, z, 0, yaw || 0); F = F || VINYL; G = G || "alloy"; b.box(F, 0.5, 0.13, 0.52, 0, 0.475, 0.015, { r: 0.045 }); b.box(F, 0.46, 0.5, 0.11, 0, 0.79, -0.25, { r: 0.045, rx: -0.14 }); for (const s of [-1, 1]) { b.box(F, 0.07, 0.06, 0.4, s * 0.275, 0.66, -0.02, { r: 0.025 }); b.box(G, 0.03, 0.24, 0.05, s * 0.275, 0.52, 0.02, { r: 0 }); }
      b.box(G, 0.5, 0.04, 0.48, 0, 0.395, 0, { r: 0.012 }); b.lathe(G, [[0.17, 0], [0.17, 0.014], [0.05, 0.034], [0.04, 0.05], [0.04, 0.38]], 0, 0, 0, "y", { seg: 12 }); b.pop();
    };

    // ---- DECK HARDWARE ---------------------------------------------------
    f.cleat = function (x, y, z, ry, k) { k = k || 1; b.push(x, y, z, 0, ry || 0); if (b.lean) { b.box("chrome", 0.03 * k, 0.03 * k, 0.17 * k, 0, 0.032 * k, 0, { r: 0 }); b.pop(); return; } b.box("chrome", 0.045 * k, 0.008, 0.12 * k, 0, 0.004, 0, { r: 0.003 }); for (const s of [-1, 1]) b.rod("chrome", [0, 0, s * 0.03 * k], [0, 0.036 * k, s * 0.026 * k], 0.012 * k, 0.009 * k, 8); b.limb("chrome", [0, 0.04 * k, 0], [0, 0.05 * k, 0.088 * k], 0.012 * k, 0.006 * k, 8); b.limb("chrome", [0, 0.04 * k, 0], [0, 0.05 * k, -0.088 * k], 0.012 * k, 0.006 * k, 8); b.pop(); };
    f.hatch = function (x, y, z, r, F) { b.lathe("black", [[r + 0.02, 0], [r + 0.02, 0.008], [r + 0.004, 0.014], [r, 0.01]], x, y, z, "y", { seg: 22 }); b.lathe(F || GEL, [[r, 0.006], [r * 0.94, 0.016], [r * 0.5, 0.02], [0, 0.021]], x, y, z, "y", { seg: 22 }); b.box("black", 0.03, 0.014, r * 0.7, x, y + 0.022, z, { r: 0.004 }); };
    // teak laid fore and aft with its black seams
    f.planks = function (w, d, x, y, z, o) { o = o || {}; b.box(o.F || TEAK, w, 0.026, d, x, y - 0.013, z, { r: 0.006 }); const n = Math.max(2, Math.round(w / (MK.few() ? 0.24 : 0.12))); for (let i = 0; i <= n; i++) b.box(CAULK, 0.008, 0.005, d - 0.05, x - w / 2 + 0.025 + (w - 0.05) * i / n, y, z, { r: 0 }); for (const s of [-1, 1]) b.box(CAULK, w - 0.05, 0.005, 0.008, x, y, z + s * (d / 2 - 0.025), { r: 0 }); };
    f.handrail = function (pts, r, stands) { b.tube("chrome", pts, r || 0.014, { n: Math.max(6, pts.length * 4), seg: 7 }); for (const p of stands || []) b.rod("chrome", p[0], p[1], (r || 0.014) * 0.9, (r || 0.014) * 0.9, 7); };
    f.anchor = function (x, y, z, k) { k = k || 1; b.push(x, y, z, 0.12); b.box("steel", 0.06 * k, 0.016, 0.34 * k, 0, 0, 0, { r: 0.003 }); b.cyl("black", 0.03 * k, 0.05 * k, 0, 0.012, 0.16 * k, "x", { seg: 10 }); for (const s of [-1, 1]) b.box("steel", 0.006, 0.07 * k, 0.12 * k, s * 0.032 * k, 0.03 * k, 0.13 * k, { r: 0 }); b.bar("chrome", [0, 0.05 * k, -0.26 * k], [0, 0.052 * k, 0.2 * k], 0.02 * k, 0.032 * k, 0.005); b.plate("chrome", [[0.16 * k, 0.05 * k], [0.24 * k, 0.03 * k], [0.12 * k, -0.17 * k], [0.05 * k, -0.1 * k]], 0, 0.016 * k); for (const s of [-1, 1]) b.bar("chrome", [0, 0.0, 0.17 * k], [s * 0.1 * k, -0.1 * k, 0.08 * k], 0.1 * k, 0.01, 0.002); b.pop(); };
    // a paddle's blade, its neck at the frame's origin, running out along +z
    f.blade = function (F) { b.plate(F, [[-0.03, 0.017], [0.06, 0.03], [0.16, 0.075], [0.34, 0.088], [0.43, 0.066], [0.455, 0.02], [0.44, -0.04], [0.36, -0.078], [0.18, -0.07], [0.06, -0.03], [-0.03, -0.017]], 0, 0.01, { bevel: 0.003 }); b.limb(F, [0, 0, -0.03], [0, 0, 0.3], 0.017, 0.005, 6); };
    f.done = function () { if (!b.B.size) return; const at = root.children.length; b.build(root, { glass: M.glass(), screen: M.screen() }, { name: "fittings", cast: false }); for (let i = at; i < root.children.length; i++) root.children[i].userData.noMerge = true; };
    return f;
  }
  const fits = new WeakMap();
  CBZ.boatParts = {
    GEL: GEL, VINYL: VINYL, PIPE: PIPE,
    of: function (root, M) { let f = fits.get(root); if (!f) fits.set(root, f = fit(root, M)); return f; },
    flush: function (root) { const f = fits.get(root); if (f) f.done(); },
  };
})();
