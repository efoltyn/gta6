/* ============================================================
   city/office_kit.js — office and tower equipment built from its real parts.

   The office programs (city/interior_programs.js) drew a server rack as one
   dark box with four LED strips on it, a vending machine as a grey box with
   a lit card, and so on: things you only knew by where they stood. This file
   holds those pieces built the way the real thing is built, at real sizes,
   so every program that needs one asks for it here instead of stacking two
   boxes again.

   A machine with round parts (the drinks machine, the tank, the lectern, the
   baggage scanner...) is BUILT ONCE as a fixture kit's few merged meshes and
   stood wherever it is wanted (stand() below): every one of a kind shares
   its geometry, so city/localinst.js draws a district's worth together.
   The rest draws through the HOST's box function (a building's lbox, the
   same `box(x, y, z, w, h, d, color, opts)` contract CBZ.furnish uses: y is
   the box CENTRE, host-local metres), so the pieces land in the host's batch
   buckets and colliders exactly like the program's own boxes. Pieces are
   opaque, cast:false, axis-aligned boxes; repeats share colours so
   core/batch.js folds them.

   Orientation: (fx, fz) is the unit direction the piece's FRONT faces, and
   must be axis-aligned (the programs only ever face a wall, a door or an
   aisle). u runs along the front (to the piece's right when you face it),
   v runs out of the front, y is up from the floor `y`.

   API (all return true when drawn):
     CBZ.officeKit.serverRack(box, x, y, z, fx, fz, o)   a 42U rack, open front
     CBZ.officeKit.vending(box, x, y, z, fx, fz, o)      a drinks machine
     CBZ.officeKit.frame(box, x, y, z, fx, fz)           the u/v/y box helper
     CBZ.officeKit.stand(box, key, make, x, y, z, yaw, solids)   any fixture-kit prop, baked once, pooled
     .aquarium .picture .lectern .scanner .arch .gate .console .extinguisher .snake .bunk .sandbags
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  // colours: existing city buckets where one fits, so nothing new to batch
  const K = {
    rackSteel: 0x14181e,   // powder-coated rack frame (monitor bezel bucket)
    rackSide: 0x1f242b,
    server: 0x2b3038,      // server chassis
    face: 0x59616b,        // server front bezel
    faceLite: 0x8a939c,    // pale drive caddies (rack shelf bucket)
    blank: 0x101317,       // blanking plates
    rail: 0x6a7079,
    ledG: 0x39d98a, ledB: 0x4ca6ff, ledA: 0xe8a838,
    cable: 0x2a4f9a,
    vendBody: 0xb3342e,    // a red drinks machine
    vendDark: 0x24272c,
    vendPanel: 0xf6f3e8,
    vendTrim: 0xb9bec4,
  };

  function frame(box, x, y, z, fx, fz) {
    // right of the front when you face it: front (0,0,1) -> right (-1,0,0)
    const rx = -fz, rz = fx;
    const ax = Math.abs(fx) > 0.5;
    return {
      // centre u along the front, centre v out of the front, bottom yb
      b: function (u, v, yb, du, hh, dv, col, o) {
        return box(x + rx * u + fx * v, y + yb + hh / 2, z + rz * u + fz * v,
          ax ? dv : du, hh, ax ? du : dv, col, o || { cast: false });
      },
    };
  }

  // ---- THE SERVER RACK ------------------------------------------------------
  // A 600 x 1000 mm, 42U (2.0 m) cabinet: plinth on levelling feet, four
  // corner posts, a top with a cable entry, solid side and rear panels, the
  // front left open (a control room's racks are on show) with its two
  // mounting rails, and the equipment in it: servers of 1U and 2U with pale
  // drive caddies and status lights, a patch panel with its cables, blanking
  // plates where a unit was pulled. o.solid draws the side panels solid.
  function serverRack(box, x, y, z, fx, fz, o) {
    o = o || {};
    const F = frame(box, x, y, z, fx, fz);
    const W = o.w || 0.6, D = o.d || 1.0, H = o.h || 2.0;
    const hw = W / 2, hd = D / 2;
    const s = o.seed != null ? o.seed : 0.37;
    const lo = { cast: false }, so = { cast: false, solid: !!o.solid };
    // plinth and four feet
    for (const a of [-1, 1]) for (const e of [-1, 1]) F.b(a * (hw - 0.05), e * (hd - 0.06), 0, 0.05, 0.03, 0.05, K.rail, lo);
    F.b(0, 0, 0.03, W - 0.02, 0.07, D - 0.04, K.rackSteel, lo);
    // corner posts
    for (const a of [-1, 1]) for (const e of [-1, 1]) F.b(a * (hw - 0.02), e * (hd - 0.02), 0.1, 0.04, H - 0.14, 0.04, K.rackSteel, lo);
    // top, with a brush-strip cable entry at the back
    F.b(0, 0, H - 0.04, W, 0.04, D, K.rackSteel, lo);
    F.b(0, -hd + 0.16, H, 0.3, 0.012, 0.12, K.blank, lo);
    // side panels, recessed between the posts, and the rear panel
    for (const a of [-1, 1]) F.b(a * (hw - 0.012), 0, 0.1, 0.012, H - 0.14, D - 0.08, K.rackSide, so);
    F.b(0, -hd + 0.012, 0.1, W - 0.08, H - 0.14, 0.012, K.rackSide, lo);
    // the two front mounting rails, 19 inch apart, a little behind the front
    const railV = hd - 0.09;
    for (const a of [-1, 1]) F.b(a * 0.235, railV, 0.12, 0.025, H - 0.2, 0.02, K.rail, lo);
    // the equipment, bottom up: a UPS (4U), then servers and a patch panel
    const U = 0.0445;
    let yb = 0.14;
    const top = H - 0.12;
    const eqW = 0.445;            // what fits between the rails
    const fv = railV + 0.01;      // equipment front faces stand just proud of the rails
    // UPS
    F.b(0, fv - 0.33, yb, eqW, 4 * U - 0.004, 0.66, K.server, lo);
    F.b(0, fv + 0.004, yb + 0.004, eqW + 0.02, 4 * U - 0.012, 0.008, K.face, lo);
    F.b(-0.12, fv + 0.01, yb + 2.5 * U, 0.08, 0.04, 0.004, 0x9fb0c4, { cast: false, emissive: 0x9fb0c4, ei: 0.35 });
    yb += 4 * U + 0.01;
    let i = 0;
    while (yb < top - U) {
      const h01 = (Math.sin((i + 1) * 12.9898 + s * 78.233) * 43758.5453) % 1;
      const r = h01 < 0 ? h01 + 1 : h01;
      i++;
      if (i === 6 && yb + U < top) {
        // the patch panel, its cables looping to the side
        F.b(0, fv + 0.002, yb, eqW + 0.02, U - 0.004, 0.02, K.blank, lo);
        for (let p = 0; p < 8; p++) F.b(-0.18 + p * 0.052, fv + 0.018, yb + 0.012, 0.012, 0.012, 0.012, K.cable, lo);
        F.b(-hw + 0.06, fv - 0.02, yb - 0.4, 0.03, 0.42, 0.03, K.cable, lo);
        yb += U + 0.004;
        continue;
      }
      if (r < 0.16) {                       // an empty slot behind a blanking plate
        F.b(0, fv + 0.002, yb, eqW + 0.02, U - 0.004, 0.006, K.blank, lo);
        yb += U;
        continue;
      }
      const n = r < 0.62 ? 1 : 2;           // 1U or 2U
      const uh = n * U;
      if (yb + uh > top) break;
      F.b(0, fv - 0.36, yb, eqW, uh - 0.004, 0.72, K.server, lo);         // the chassis
      F.b(0, fv + 0.004, yb + 0.002, eqW + 0.02, uh - 0.008, 0.008, K.face, lo);   // its bezel
      // drive caddies across the left two thirds
      const nd = n === 1 ? 8 : 10;
      const cw = 0.29 / nd;
      for (let c = 0; c < nd; c += 2) F.b(-0.2 + (c + 0.5) * cw, fv + 0.01, yb + 0.006, cw * 1.6, uh - 0.02, 0.006, K.faceLite, lo);
      // status lights on the right
      const lc = r < 0.8 ? K.ledG : (r < 0.93 ? K.ledB : K.ledA);
      F.b(0.17, fv + 0.012, yb + uh / 2 - 0.006, 0.012, 0.012, 0.004, lc, { cast: false, emissive: lc, ei: 0.85 });
      F.b(0.195, fv + 0.012, yb + uh / 2 - 0.006, 0.012, 0.012, 0.004, K.ledG, { cast: false, emissive: K.ledG, ei: 0.7 });
      yb += uh + 0.002;
    }
    return true;
  }

  /* ---- STOOD, NOT BUILT AGAIN ----------------------------------------------
     make(k) draws the prop once into a fixture kit in its own frame (origin on
     the floor, +z its front). `solids` are its colliders in that frame, [u, v,
     yb, du, hh, dv, o]; they go through the host's box as slivers (o.shrink),
     which is also how the prop finds the group it stands in. */
  const MADE = Object.create(null);
  const SLIVER = function (w, h, d) { return [w / 2 - 0.002, w / 2 - 0.002, h / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002, d / 2 - 0.002]; };
  function baked(key, make) {
    if (MADE[key]) return MADE[key];
    const THREE = window.THREE, KIT = CBZ.storeFixtureKit;
    if (!THREE || !KIT) return null;
    const k = KIT.create().frame(0, 0, 0, 0), g = new THREE.Group();
    make(k); k.build(g);
    return (MADE[key] = g.children.filter(function (m) { return m.isMesh; }).map(function (m) { m.geometry._shared = true; return m; }));
  }
  function stand(box, key, make, x, y, z, yaw, solids) {
    const M = baked(key, make); if (!M || !M.length) return null;
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0), turned = Math.abs(s) > 0.7;
    let host = null;
    for (const q of solids || [[0, 0, 0.05, 0.1, 0.1, 0.1, { ghost: true }]]) {
      const w = turned ? q[5] : q[3], d = turned ? q[3] : q[5], o = Object.assign({ cast: false, solid: !(q[6] && q[6].ghost), noStep: true, shrink: SLIVER(w, q[4], d) }, q[6] || {});
      const m = box(x + q[0] * c + q[1] * s, y + q[2] + q[4] / 2, z - q[0] * s + q[1] * c, w, q[4], d, 0x15181c, o);
      if (m && m.scale && !m.isPiece) m.scale.set(0.004, 0.004, 0.004);          // (a host that does not know o.shrink)
      if (m && m.parent && !host) host = m.parent;
    }
    if (!host) return null;
    const THREE = window.THREE;
    for (const m of M) {
      const q = new THREE.Mesh(m.geometry, m.material); q.castShadow = false; q.receiveShadow = m.receiveShadow; q.renderOrder = m.renderOrder;
      q.position.set(x, y, z); q.rotation.y = yaw || 0; host.add(q);
    }
    return host;
  }
  const face = function (fx, fz) { return Math.atan2(fx, fz); };
  const few = function () { return !!CBZ.isMobileDevice; };
  const glowOf = function (hex) { return CBZ.screens ? CBZ.screens.lamp(hex) : hex; };

  // ---- THE DRINKS MACHINE ---------------------------------------------------
  // A 1.0 x 0.85 m, 1.83 m glass-front machine: five lit shelves of bottles and
  // cans behind the glass, a price strip under each, the selection column (its
  // display, keypad, card reader, note and coin slots) and the push flap below.
  function vending(box, x, y, z, fx, fz, o) {
    o = o || {};
    return !!stand(box, "vending", function (k) {
      const RED = 0xb01f24, DK = 0x17191d, CHR = 0xbfc5cb, sg = few() ? 6 : 9;
      for (const a of [-1, 1]) for (const e of [-1, 1]) k.cyl(a * 0.42, 0.03, e * 0.34, 0.025, 0.03, 0.06, 0x3a3d42, "metal", 0, 0, 0, 8);
      // the carcass, open at the front of its display bay
      k.box(0, 0.94, -0.38, 1.0, 1.77, 0.06, RED, "gloss"); k.box(-0.48, 0.94, 0, 0.04, 1.77, 0.76, RED, "gloss"); k.box(0.34, 0.94, 0, 0.32, 1.77, 0.76, RED, "gloss");
      k.box(0, 1.8, 0, 1.0, 0.05, 0.8, RED, "gloss"); k.box(-0.14, 0.31, 0, 0.66, 0.5, 0.76, RED, "gloss");
      // the door: a dark frame with rounded corners round the glass and the column
      const F = 0.385;
      k.box(0, 1.79, F, 1.0, 0.07, 0.05, DK, "gloss"); k.box(0, 0.09, F, 1.0, 0.07, 0.05, DK, "gloss");
      for (const q of [[-0.48, 0.04], [0.17, 0.035], [0.485, 0.03]]) k.box(q[0], 0.94, F, q[1], 1.66, 0.05, DK, "gloss");
      k.box(-0.155, 0.6, F, 0.62, 0.05, 0.05, DK, "gloss");
      k.box(-0.155, 0.35, F - 0.005, 0.62, 0.46, 0.03, RED, "gloss");
      // inside: white lined, lit from the top and both edges
      k.box(-0.155, 1.19, -0.34, 0.6, 1.14, 0.01, 0xdfe6ea); k.box(-0.155, 1.745, 0.3, 0.56, 0.012, 0.03, 0xfaffff, "glow");
      for (const e of [-1, 1]) { k.box(-0.155 + e * 0.302, 1.19, 0, 0.006, 1.14, 0.68, 0xc9d2d8); k.box(-0.155 + e * 0.292, 1.19, 0.345, 0.012, 1.1, 0.012, 0xfaffff, "glow"); }
      const COL = [[0x7a1a14, 0xd8d8d8], [0x1c6b34, 0xe6e6e6], [0xe07a1c, 0xffffff], [0x9fd0e6, 0x2a6fb0], [0xd9c02a, 0x2a2a2a], [0x14306b, 0xe8c23a], [0x3a1a10, 0xc21f1a]];
      for (let r = 0; r < 5; r++) {
        const yb = 0.65 + r * 0.222;
        k.box(-0.155, yb, 0.0, 0.59, 0.012, 0.66, 0xaab4bb, "metal"); k.box(-0.155, yb + 0.004, 0.336, 0.59, 0.03, 0.006, 0x15181c); 
        const can = r === 0 || r === 3, n = can ? 7 : 6;
        for (let i = 0; i < n; i++) {
          const u = -0.155 - 0.27 + 0.54 * (i + 0.5) / n, c = COL[(i + r * 3) % COL.length], h0 = yb + 0.006;
          k.box(u, yb + 0.004, 0.341, 0.032, 0.016, 0.004, 0xf4f4ee, "glow");
          for (let d = 0; d < (few() ? 1 : 2); d++) {
            const zz = 0.28 - d * 0.08;
            if (can) { k.cyl(u, h0 + 0.062, zz, 0.031, 0.031, 0.108, c[0], "gloss", 0, 0, 0, sg); k.cyl(u, h0 + 0.12, zz, 0.026, 0.031, 0.008, 0xcfd4d8, "metal", 0, 0, 0, sg); }
            else { k.lathe(u, h0, zz, [[0, 0], [0.03, 0], [0.032, 0.01], [0.032, 0.115], [0.027, 0.137], [0.013, 0.162], [0.012, 0.172]], c[0], "gloss", sg); k.cyl(u, h0 + 0.075, zz, 0.0328, 0.0328, 0.05, c[1], "solid", 0, 0, 0, sg); k.cyl(u, h0 + 0.18, zz, 0.014, 0.014, 0.018, c[1], "solid", 0, 0, 0, 8); }
          }
        }
      }
      k.box(-0.155, 1.19, F + 0.004, 0.6, 1.13, 0.006, 0, "glass");
      // the push flap: a dark mouth, the flap hung in it
      k.box(-0.155, 0.33, F + 0.012, 0.5, 0.21, 0.012, 0x050506); k.box(-0.155, 0.345, F + 0.02, 0.47, 0.165, 0.008, 0x24282d, "gloss", 0.07); k.box(-0.155, 0.445, F + 0.022, 0.5, 0.014, 0.014, CHR, "metal");
      // the selection column
      const U = 0.33;
      k.box(U, 0.94, F + 0.002, 0.27, 1.62, 0.05, DK, "gloss");
      k.box(U, 1.56, F + 0.029, 0.2, 0.1, 0.004, 0x04150a, "gloss"); k.box(U, 1.56, F + 0.032, 0.15, 0.026, 0.002, glowOf(0x4cf08a), "glow");
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) k.box(U - 0.05 + c * 0.05, 1.44 - r * 0.045, F + 0.031, 0.038, 0.034, 0.01, r === 3 && c !== 1 ? (c ? 0x2f8f4f : 0xb03028) : 0xc4c9ce, "metal");
      k.box(U, 1.14, F + 0.035, 0.13, 0.15, 0.022, 0x2c3036, "gloss"); k.box(U, 1.18, F + 0.047, 0.1, 0.05, 0.003, glowOf(0x4aa8ff), "glow"); k.box(U, 1.1, F + 0.047, 0.09, 0.008, 0.004, 0x000000);
      k.box(U, 0.95, F + 0.033, 0.13, 0.06, 0.016, CHR, "metal"); k.box(U, 0.95, F + 0.042, 0.09, 0.01, 0.003, 0x060606);
      k.box(U - 0.03, 0.84, F + 0.031, 0.012, 0.05, 0.012, 0x060606); k.box(U - 0.03, 0.84, F + 0.029, 0.034, 0.075, 0.006, CHR, "metal"); k.cyl(U + 0.05, 0.84, F + 0.034, 0.016, 0.016, 0.014, CHR, "metal", Math.PI / 2, 0, 0, 12);
      k.box(U, 0.6, F + 0.03, 0.12, 0.09, 0.006, 0x050506); k.box(U, 0.645, F + 0.034, 0.13, 0.01, 0.012, CHR, "metal");
      k.cyl(U + 0.08, 0.3, F + 0.034, 0.02, 0.02, 0.014, CHR, "metal", Math.PI / 2, 0, 0, 12);
      for (let i = 0; i < 6; i++) k.box(0, 0.09 + (i - 2.5) * 0.009, F + 0.027, 0.7, 0.003, 0.004, 0x3a3f45);
    }, x, y, z, face(fx, fz), [[0, 0, 0, 1.0, 1.83, 0.84, { solid: !!o.solid }]]);
  }

  // ---- THE AQUARIUM ---------------------------------------------------------
  // A 2.0 m tank on its cabinet: clear water between real glass sides, sand,
  // stones and drift wood, weed bending in it, a shoal and two big fish, and
  // the hood with its lamp.
  function aquarium(box, x, y, z, fx, fz, o) {
    o = o || {};
    const L = o.len || 2.0, WOOD = o.wood != null ? o.wood : 0x4a3524;
    return !!stand(box, "aquarium" + L + "|" + WOOD, function (k) {
      const D = 0.55, hl = L / 2, hd = D / 2, tb = 0.83, th = 0.62, BLK = 0x0c0e11, sg = few() ? 6 : 10;
      let q = 11; const r = function () { q = (q * 16807) % 2147483647; return q / 2147483647; };
      k.box(0, 0.03, -0.01, L - 0.08, 0.06, D - 0.08, BLK); k.box(0, 0.42, 0, L, 0.72, D - 0.03, WOOD);
      const n = Math.max(2, Math.round(L / 0.5));
      for (let i = 0; i < n; i++) { const w = L / n, u = -hl + w * (i + 0.5); k.pill(u, 0.42, hd - 0.008, w - 0.012, 0.69, 0.018, WOOD, "gloss", 0, 1, 0.004, 0, 0, 0.004); k.cyl(u + (i % 2 ? -1 : 1) * (w / 2 - 0.045), 0.6, hd + 0.018, 0.006, 0.006, 0.14, 0xc4c9ce, "metal", 0, 0, 0, 8); }
      k.box(0, 0.805, 0, L + 0.03, 0.05, D + 0.02, WOOD, "gloss");
      // the tank: a black trim top and bottom, clear corners, the water a shade under the rim
      for (const yy of [tb + 0.015, tb + th - 0.012]) { for (const e of [-1, 1]) { k.box(0, yy, e * (hd - 0.01), L, 0.03, 0.02, BLK, "gloss"); k.box(e * (hl - 0.01), yy, 0, 0.02, 0.03, D - 0.02, BLK, "gloss"); } }
      k.box(0, tb + th / 2, -hd + 0.012, L - 0.03, th - 0.04, 0.004, 0x123a52); k.box(0, tb + 0.35, -hd + 0.015, L - 0.05, 0.3, 0.003, 0x1d5876);
      for (const e of [-1, 1]) { if (e > 0) k.box(0, tb + th / 2, hd - 0.008, L - 0.02, th - 0.03, 0.006, 0, "glass"); k.box(e * (hl - 0.008), tb + th / 2, 0, 0.006, th - 0.03, D - 0.03, 0, "glass"); }
      // sand in a slope, stones, a branch of drift wood
      k.prof([[hd - 0.018, tb + 0.03], [hd - 0.018, tb + 0.065], [0, tb + 0.09], [-hd + 0.02, tb + 0.13], [-hd + 0.02, tb + 0.03]], -hl + 0.02, hl - 0.02, 0xcdb98a);
      for (const s of [[-0.56, -0.05, 0.13, 0x5c5a56], [-0.4, 0.03, 0.08, 0x6d6a64], [-0.68, 0.08, 0.06, 0x77736b], [0.62, -0.06, 0.1, 0x55534f], [0.5, 0.06, 0.055, 0x6d6a64], [0.1, 0.12, 0.04, 0x77736b]]) k.push(new window.THREE.DodecahedronGeometry(s[2], few() ? 0 : 1), s[3], "solid", s[0] * hl, tb + 0.07 + s[2] * 0.45, s[1], 0.3, s[0] * 9, 0.2, 1.25, 0.85, 1);
      k.tube([[0.1 * hl, tb + 0.08, -0.08], [0.24 * hl, tb + 0.2, -0.06], [0.36 * hl, tb + 0.32, -0.1], [0.44 * hl, tb + 0.46, -0.05]], 0.018, 0x4a3422, "solid", 8, 6); k.tube([[0.24 * hl, tb + 0.2, -0.06], [0.2 * hl, tb + 0.33, -0.02], [0.12 * hl, tb + 0.42, 0.02]], 0.011, 0x4a3422, "solid", 6, 5);
      // weed: ribbons that lean
      const weed = function (u, v, h, c, lean) { const T = window.THREE, g = new T.PlaneGeometry(0.03, h, 1, 5), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const t = P.getY(i) / h + 0.5; P.setX(i, P.getX(i) * (1.15 - t * 0.9)); P.setY(i, P.getY(i) + h / 2); P.setZ(i, Math.sin(t * 2.6) * lean); } g.computeVertexNormals(); const a = r() * 3; k.push(g.clone(), c, "solid", u, tb + 0.07, v, 0, a, 0); g.scale(-1, 1, 1); const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 2]; ix[i + 2] = t; } g.scale(-1, 1, 1); g.computeVertexNormals(); k.push(g, c, "solid", u, tb + 0.07, v, 0, a, 0); };
      for (let i = 0; i < (few() ? 16 : 34); i++) { const side = i % 3 === 0 ? 1 : -1; weed(side * hl * (0.72 + 0.2 * r()) - (i % 5 === 0 ? side * hl * 0.5 : 0), -0.18 + 0.3 * r(), 0.2 + 0.3 * r(), [0x2f7a34, 0x4f9a3a, 0x1f5f3a][i % 3], 0.05 + 0.07 * r()); }
      // the fish: a body, a tail and a fin each
      const T = window.THREE, fish = function (u, h, v, L2, c, c2, yaw) {
        const body = new T.SphereGeometry(0.5, sg, few() ? 5 : 7); body.scale(L2, L2 * 0.42, L2 * 0.2);
        const tail = new T.ConeGeometry(L2 * 0.24, L2 * 0.42, 4, 1); tail.rotateZ(-Math.PI / 2); tail.scale(1, 1, 0.12); tail.translate(-L2 * 0.6, 0, 0);
        const fin = new T.ConeGeometry(L2 * 0.2, L2 * 0.26, 3, 1); fin.scale(1, 1, 0.12); fin.translate(-L2 * 0.04, L2 * 0.26, 0);
        k.push(body, c, "gloss", u, h, v, 0, yaw, 0); k.push(tail, c2, "gloss", u, h, v, 0, yaw, 0); k.push(fin, c2, "gloss", u, h, v, 0, yaw, 0); };
      for (let i = 0; i < 11; i++) fish(hl * (-0.35 + 0.065 * i + 0.05 * r()), tb + 0.32 + 0.14 * r(), -0.08 + 0.2 * r(), 0.05, 0x2f9ad0, 0xd83a2a, 0.15 * r());
      fish(-0.55 * hl, tb + 0.42, 0.08, 0.15, 0xe8862a, 0xf6f0e4, 0.25); fish(0.62 * hl, tb + 0.3, 0.1, 0.13, 0xe9c22c, 0x2a2a30, 2.9); fish(0.3 * hl, tb + 0.24, 0.12, 0.09, 0xe8862a, 0xf6f0e4, 3.4);
      // the filter pipe, the hood, its lamp
      k.cyl(hl - 0.08, tb + 0.34, -hd + 0.05, 0.014, 0.014, 0.5, 0x1a1d21, "gloss", 0, 0, 0, 8);
      k.box(0, tb + th + 0.03, 0, L + 0.02, 0.07, D + 0.01, BLK, "gloss"); k.box(0, tb + th - 0.006, 0.05, L - 0.2, 0.01, 0.16, 0xeaf6ff, "glow"); k.box(0, tb + th + 0.068, hd - 0.16, L * 0.5, 0.008, 0.18, 0x1c2025, "gloss");
      for (let i = 0; i < 5; i++) k.box(0, tb + th - 0.02, -hd + 0.03 + i * 0.1, L - 0.04, 0.002, 0.03, 0x9fd6ea, "glass");
    }, x, y, z, face(fx, fz), [[0, 0, 0, L, 1.48, 0.56, { solid: !!o.solid }]]);
  }

  // ---- THE LECTERN: a tapered timber body on a foot, a raked top with a lip
  // for the notes, a crest on its face, a lamp and two goosenecks -------------
  function lectern(box, x, y, z, fx, fz, o) {
    o = o || {};
    const W = o.wood != null ? o.wood : 0x4a2c1a;
    return !!stand(box, "lectern" + W, function (k) {
      const G = 0xc7a24c, sg = few() ? 14 : 28;
      k.box(0, 0.03, 0, 0.62, 0.06, 0.5, 0x2a190f, "gloss"); k.box(0, 0.075, 0, 0.56, 0.03, 0.44, W, "gloss");
      k.prof([[-0.17, 0.09], [0.17, 0.09], [0.19, 1.02], [-0.17, 0.9]], -0.24, 0.24, W, "gloss", few() ? 0 : 0.006);       // seen from the hall it leans in as it rises
      for (const e of [-1, 1]) { k.prof([[-0.2, 0.09], [0.2, 0.09], [0.225, 1.06], [-0.21, 0.92]], e > 0 ? 0.235 : -0.275, e > 0 ? 0.275 : -0.235, W, "gloss", few() ? 0 : 0.006); k.box(e * 0.255, 0.1, 0.205, 0.05, 0.02, 0.012, G, "metal"); }
      // the panel and the crest on the face the room sees
      k.box(0, 0.53, 0.186, 0.4, 0.74, 0.012, 0x3a2113, "gloss", 0.02); k.torus(0, 0.66, 0.196, 0.115, 0.009, G, "metal", 0.02, 0, 0, null, sg); k.cyl(0, 0.66, 0.194, 0.112, 0.112, 0.008, 0x14264a, "gloss", Math.PI / 2 + 0.02, 0, 0, sg);
      for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; k.push(new window.THREE.ConeGeometry(0.018, 0.075, 4), G, "metal", Math.sin(a) * 0.036, 0.66 + Math.cos(a) * 0.036, 0.2, 0, 0, -a, 1, 1, 0.25); }
      // the raked top and its lip (the speaker is behind, at -z)
      const R = -0.33; k.box(0, 1.0, 0, 0.66, 0.035, 0.5, W, "gloss", R); k.box(0, 0.935, -0.246, 0.66, 0.05, 0.02, W, "gloss", R); k.box(0, 1.02, 0.0, 0.42, 0.004, 0.3, 0xf4f1e6, "solid", R); k.box(0.012, 1.0245, 0.0, 0.4, 0.003, 0.28, 0xffffff, "solid", R, 0.03);
      for (let i = 0; i < 7; i++) k.box(-0.03, 1.026 + (3 - i) * 0.0112, (3 - i) * 0.033, 0.28 - (i % 3) * 0.05, 0.001, 0.007, 0x4a4c50, "solid", R);
      for (const e of [-1, 1]) { k.cyl(e * 0.2, 1.085, 0.19, 0.014, 0.02, 0.04, 0x15171a, "metal", 0, 0, 0, 10); k.tube([[e * 0.2, 1.1, 0.19], [e * 0.2, 1.24, 0.2], [e * 0.15, 1.35, 0.13], [e * 0.1, 1.38, 0.03]], 0.005, 0x15171a, "metal", few() ? 8 : 14, 6); k.push(new window.THREE.CapsuleGeometry(0.014, 0.035, 3, 8), 0x0b0c0e, "solid", e * 0.095, 1.38, 0.0, Math.PI / 2, 0, 0); }
    }, x, y, z, face(fx, fz), [[0, 0, 0, 0.62, 1.1, 0.48, { solid: o.solid !== false }]]);
  }

  // ---- THE BAGGAGE SCANNER, 3.9 m along x with its rollers: a rounded hood on
  // a skirted belt, lead curtains in both mouths, the operator's screens at -z --
  function scanner(box, x, y, z, fx, fz, o) {
    o = o || {};
    return !!stand(box, "scanner", function (k) {
      const W = 0xd9dde0, S = 0x9aa2a9, DK = 0x1b1e22, sg = few() ? 8 : 14, BY = 0.72;
      // the belt bed from end to end, on legs, its belt round the end rollers
      k.box(0, BY - 0.07, 0, 2.3, 0.1, 0.78, S, "metal"); k.box(0, BY - 0.005, 0, 2.36, 0.014, 0.66, 0x111214); for (const e of [-1, 1]) k.cyl(e * 1.18, BY - 0.045, 0, 0.045, 0.045, 0.66, 0x111214, "solid", Math.PI / 2, 0, 0, sg);
      for (const e of [-1, 1]) { k.box(e * 0.98, 0.34, 0, 0.06, 0.62, 0.6, S, "metal"); for (const v of [-1, 1]) k.cyl(e * 0.98, 0.02, v * 0.28, 0.03, 0.035, 0.04, DK, "solid", 0, 0, 0, 10); }
      k.box(0, 0.36, 0, 1.36, 0.6, 0.8, W, "gloss"); for (let i = 0; i < 9; i++) k.box(-0.3, 0.18 + i * 0.025, 0.402, 0.5, 0.008, 0.006, 0x5a6066);
      // the hood: a tunnel with a round-shouldered roof
      const T = window.THREE, sh = new T.Shape(), w = 0.46, h0 = BY, h1 = 1.36, r = 0.12; sh.moveTo(-w, h0 - 0.1); sh.lineTo(-w, h1 - r); sh.absarc(-w + r, h1 - r, r, Math.PI, Math.PI / 2, true); sh.absarc(w - r, h1 - r, r, Math.PI / 2, 0, true); sh.lineTo(w, h0 - 0.1); sh.lineTo(0.34, h0 - 0.1); sh.lineTo(0.34, 1.2); sh.lineTo(-0.34, 1.2); sh.lineTo(-0.34, h0 - 0.1);
      const g = new T.ExtrudeGeometry(sh, { depth: 1.36, bevelEnabled: !few(), bevelThickness: 0.012, bevelSize: 0.012, bevelOffset: -0.012, bevelSegments: 1, curveSegments: few() ? 3 : 6 }); g.translate(0, 0, -0.68); g.rotateY(Math.PI / 2); k.push(g, W, "gloss");
      k.box(0, 0.86, 0.468, 1.37, 0.06, 0.006, 0x1f5f9c, "gloss"); k.box(0, 0.86, -0.468, 1.37, 0.06, 0.006, 0x1f5f9c, "gloss");
      for (const e of [-1, 1]) { k.box(e * 0.655, 1.02, 0, 0.02, 0.36, 0.67, 0x030304); for (let i = 0; i < 8; i++) k.box(e * (0.69 + (i % 2) * 0.006), 0.965, -0.294 + i * 0.084, 0.008, 0.47, 0.079, i % 2 ? 0x34383c : 0x2a2d31, "solid", 0, 0, e * 0.03); k.box(e * 0.695, 1.235, 0, 0.03, 0.03, 0.68, DK, "gloss"); k.box(e * 0.5, 1.395, 0.2, 0.05, 0.06, 0.05, DK, "gloss"); k.box(e * 0.5, 1.43, 0.2, 0.045, 0.03, 0.045, glowOf(0xff5a2a), "glow"); }
      for (const e of [-1, 1]) k.cyl(e * 0.5, 1.12, 0.474, 0.028, 0.03, 0.02, 0xd8281e, "gloss", Math.PI / 2, 0, 0, 16);
      // the roller tables before and after, a tray on one of them
      for (const e of [-1, 1]) {
        for (const v of [-1, 1]) { k.box(e * 1.66, BY - 0.05, v * 0.33, 0.8, 0.08, 0.03, S, "metal"); k.cyl(e * 1.98, (BY - 0.08) / 2, v * 0.3, 0.018, 0.018, BY - 0.08, S, "metal", 0, 0, 0, 8); }
        for (let i = 0; i < (few() ? 7 : 11); i++) k.cyl(e * (1.29 + i * (few() ? 0.115 : 0.072)), BY - 0.025, 0, 0.022, 0.022, 0.62, 0xc3c9ce, "metal", Math.PI / 2, 0, 0, few() ? 6 : 10);
      }
      k.box(1.62, BY + 0.008, 0, 0.52, 0.012, 0.38, 0x4a5058, "gloss"); for (const e of [-1, 1]) { k.box(1.62, BY + 0.05, e * 0.19, 0.54, 0.085, 0.01, 0x4a5058, "gloss", e * 0.12); k.box(1.62 + e * 0.26, BY + 0.05, 0, 0.01, 0.085, 0.38, 0x4a5058, "gloss", 0, 0, -e * 0.12); }
      k.box(1.55, BY + 0.03, 0.05, 0.16, 0.03, 0.09, 0x2a1a12, "gloss", 0, 0.4); k.box(1.72, BY + 0.024, -0.06, 0.08, 0.012, 0.15, 0x0d0e10, "gloss", 0, -0.3);
      // the operator's side: a post, two screens looking at him, the keypad
      k.cyl(0.1, 1.05, -0.56, 0.024, 0.03, 0.9, DK, "metal", 0, 0, 0, 10); k.box(0.1, 0.62, -0.52, 0.12, 0.1, 0.14, DK, "metal");
      for (const e of [-1, 1]) { k.box(0.1 + e * 0.27, 1.5, -0.56, 0.5, 0.33, 0.035, DK, "gloss", -0.1, e * -0.16); k.box(0.1 + e * 0.27 - e * 0.003, 1.4985, -0.5795, 0.47, 0.294, 0.004, e > 0 ? "bag" : "cam1", CBZ.screens ? "screen" : "glow", -0.1, e * -0.16); }
      k.box(0.1, 1.08, -0.7, 0.42, 0.03, 0.2, DK, "gloss", -0.2); for (let i = 0; i < 12; i++) k.box(-0.04 + (i % 6) * 0.056, 1.102, -0.665 - ((i / 6) | 0) * 0.06, 0.036, 0.012, 0.036, i === 5 ? 0xb8241c : i === 11 ? 0x2f8f4f : 0xc3c9ce, "metal", -0.2);
    }, x, y, z, face(fx, fz), [[0, 0, 0, 1.4, 1.38, 0.92], [-1.4, 0, 0, 1.3, 0.76, 0.72], [1.4, 0, 0, 1.3, 0.76, 0.72]]);
  }

  // ---- THE WALK-THROUGH DETECTOR: you go through it along z -----------------
  function arch(box, x, y, z, fx, fz) {
    return !!stand(box, "arch", function (k) {
      const W = 0xc9ced2, DK = 0x1b1e22, sg = few() ? 6 : 12;
      for (const e of [-1, 1]) {
        k.push((function () { const T = window.THREE, s = new T.Shape(), a = 0.3, b = 0.045, r = 0.045; s.absarc(a - r, 0, r, -Math.PI / 2, Math.PI / 2); s.absarc(-a + r, 0, r, Math.PI / 2, Math.PI * 1.5); const g = new T.ExtrudeGeometry(s, { depth: 2.0, bevelEnabled: false, curveSegments: sg }); g.rotateX(-Math.PI / 2); g.rotateY(Math.PI / 2); return g; })(), W, "gloss", e * 0.47, 0.05, 0);
        k.pill(e * 0.47, 0.025, 0, 0.16, 0.05, 0.7, DK, "solid", 0, 3, 0.02);
        k.box(e * 0.424, 1.05, 0, 0.004, 1.86, 0.36, 0x9aa2a9, "gloss");
        for (let i = 0; i < 6; i++) k.box(e * 0.47, 0.38 + i * 0.28, 0.3015, 0.026, 0.12, 0.004, i === 3 && e > 0 ? glowOf(0xff4a2a) : glowOf(0x46e07a), "glow");
      }
      k.box(0, 2.16, 0, 1.04, 0.24, 0.52, W, "gloss"); k.box(0, 2.285, 0, 0.98, 0.02, 0.46, W, "gloss");
      k.box(0, 2.17, 0.262, 0.44, 0.13, 0.008, 0x07090b, "gloss"); k.box(-0.1, 2.17, 0.267, 0.12, 0.05, 0.003, glowOf(0x46e07a), "glow"); for (let i = 0; i < 4; i++) k.box(0.04 + i * 0.03, 2.17, 0.267, 0.012, 0.018 + i * 0.014, 0.003, glowOf(i < 2 ? 0x46e07a : 0xffb03a), "glow");
      k.box(0, 0.006, 0, 0.84, 0.012, 0.74, 0x23262a);
    }, x, y, z, face(fx, fz), [[-0.47, 0, 0, 0.1, 2.05, 0.62], [0.47, 0, 0, 0.1, 2.05, 0.62], [0, 0, 2.05, 1.04, 0.24, 0.52]]);
  }

  // ---- A LANE CABINET of a speed-gate line, 1.7 m along z: round nosed, a
  // glass top with the reader lit in it, its wing of glass drawn in ----------
  function gate(box, x, y, z, fx, fz, o) {
    o = o || {};
    return !!stand(box, "gate" + (o.end ? "E" : ""), function (k) {
      const T = window.THREE, S = 0xb6bcc2, sg = few() ? 6 : 12, W = 0.14, L = 0.85;
      const shell = function (h, inset, c, kind, y0) { const s = new T.Shape(), a = L - W; s.absarc(a, 0, W - inset, -Math.PI / 2, Math.PI / 2); s.absarc(-a, 0, W - inset, Math.PI / 2, Math.PI * 1.5); const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: sg }); g.rotateX(-Math.PI / 2); g.rotateY(Math.PI / 2); k.push(g, c, kind, 0, y0, 0); };
      shell(0.05, 0.015, 0x15181c, "solid", 0); shell(0.9, 0, S, "metal", 0.05); shell(0.012, -0.004, 0x15181c, "gloss", 0.95); shell(0.01, 0.006, 0x0a0c0e, "gloss", 0.962);
      for (const e of [-1, 1]) { k.box(0, 0.9735, e * 0.6, 0.12, 0.003, 0.12, glowOf(0x3f9cff), "glow"); k.torus(0, 0.9745, e * 0.6, 0.032, 0.004, 0xffffff, "glow", Math.PI / 2, 0, 0, null, 16); k.box(e * 0.1412, 0.52, 0, 0.002, 0.7, 0.5, 0x6a7178, "metal"); for (let i = 0; i < 5; i++) k.cyl(e * 0.1405, 0.32, -0.3 + i * 0.15, 0.009, 0.009, 0.004, 0x0a0a0a, "gloss", 0, 0, Math.PI / 2, 8); }
      for (const e of [-1, 1]) k.box(0, 0.86, e * 0.8495, 0.05, 0.05, 0.004, glowOf(e > 0 ? 0x46e07a : 0xff4a2a), "glow");
      if (!o.end) { k.box(0.155, 0.62, 0.0, 0.012, 0.6, 0.44, 0, "glass"); k.box(0.155, 0.925, 0, 0.014, 0.01, 0.44, 0xcfeaf4, "gloss"); }
    }, x, y, z, face(fx, fz), [[0, 0, 0, 0.28, 0.97, 1.7]]);
  }

  // ---- ONE PLACE AT A WATCH-FLOOR CONSOLE, 1.6 m along x, the officer at -z:
  // panelled ends, a thick top with a soft edge, a raked back rail that carries
  // two screens on arms, a phone, a keyboard. `v` picks what is on the screens --
  const PAIRS = [["map", "net"], ["cam1", "world"], ["chart", "sheet"], ["cctv", "map"], ["net", "doc"], ["cam2", "chart"]];
  function console1(box, x, y, z, fx, fz, o) {
    o = o || {};
    const v = ((o.v || 0) % PAIRS.length + PAIRS.length) % PAIRS.length, W = o.w || 1.6;
    return !!stand(box, "console" + v + "|" + W + (o.arms ? "a" : ""), function (k) {
      const TOP = 0x3b4048, PAN = 0x5d6670, DK = 0x15181c, MET = 0x8d959c, sg = few() ? 6 : 10;
      k.box(0, 0.05, 0.12, W, 0.1, 0.5, DK); k.box(0, 0.4, 0.33, W, 0.6, 0.12, PAN); for (let i = 0; i < 3; i++) k.box(-W / 3 + i * W / 3, 0.4, 0.393, W / 3 - 0.012, 0.56, 0.01, PAN, "gloss");
      for (const e of [-1, 1]) k.prof([[-0.3, 0.02], [0.4, 0.02], [0.4, 0.98], [0.28, 1.02], [0.16, 0.76], [-0.4, 0.76], [-0.4, 0.7]], e > 0 ? W / 2 - 0.02 : -W / 2, e > 0 ? W / 2 : -W / 2 + 0.02, PAN, "gloss");
      k.box(0, 0.735, -0.1, W, 0.03, 0.66, TOP, "gloss"); k.cyl(0, 0.735, -0.43, 0.016, 0.016, W, 0x15181c, "solid", 0, 0, Math.PI / 2, sg);
      k.box(0, 0.88, 0.27, W, 0.3, 0.03, DK, "gloss", -0.42); k.box(0, 0.4, 0.2, W - 0.3, 0.5, 0.02, 0x2a2e34);          // the slat rail and the back of the knee hole
      for (let i = 0; i < 2; i++) k.box(0, 0.83 + i * 0.09, 0.235 + i * 0.04, W - 0.06, 0.012, 0.012, MET, "metal", -0.42);
      for (const e of [-1, 1]) {
        const u = e * 0.34, a = -e * 0.2;
        k.cyl(u, 1.0, 0.24, 0.016, 0.016, 0.34, MET, "metal", 0, 0, 0, sg); k.box(u, 1.17, 0.21, 0.09, 0.09, 0.03, DK, "metal", 0, a);
        k.pill(u, 1.18, 0.175, 0.62, 0.37, 0.026, DK, "gloss", 0, 2, 0.008, a); k.pill(u + Math.sin(a) * 0.02, 1.16, 0.2, 0.36, 0.2, 0.03, 0x23272c, "gloss", 0, 2, 0.02, a);
        k.box(u - Math.sin(a) * 0.0145, 1.182, 0.175 - Math.cos(a) * 0.0145, 0.6, 0.345, 0.003, PAIRS[v][e > 0 ? 1 : 0], CBZ.screens ? "screen" : "glow", 0, a);
      }
      k.pill(-0.06, 0.757, -0.22, 0.44, 0.14, 0.014, 0x1c1f23, "gloss", -Math.PI / 2, 2, 0.012); for (let r = 0; r < 4; r++) k.box(-0.06, 0.766, -0.17 - r * 0.031, 0.41, 0.006, 0.024, 0x32373d);
      k.push(new window.THREE.SphereGeometry(0.03, sg, 6), 0x1c1f23, "gloss", 0.26, 0.755, -0.22, 0, 0, 0, 1, 0.6, 1.6);
      k.prof([[-0.1, 0.752], [0.1, 0.752], [0.1, 0.82], [-0.1, 0.77]], 0.5, 0.68, 0x1c1f23, "gloss"); k.pill(0.535, 0.812, 0.0, 0.045, 0.2, 0.03, 0x0f1113, "gloss", -Math.PI / 2 + 0.24, 3); for (let i = 0; i < 9; i++) k.box(0.6 + (i % 3) * 0.024, 0.803 - ((i / 3) | 0) * 0.006, 0.02 - ((i / 3) | 0) * 0.026, 0.016, 0.006, 0.016, 0xc3c9ce, "solid", 0.24);
      if (v % 2 === 0) { k.cyl(-0.55, 0.795, -0.16, 0.036, 0.031, 0.09, 0xe8e4da, "gloss", 0, 0, 0, sg); k.torus(-0.59, 0.8, -0.16, 0.022, 0.005, 0xe8e4da, "gloss", 0, 0, 0, null, 10); k.cyl(-0.55, 0.838, -0.16, 0.032, 0.032, 0.002, 0x2a1a10, "solid", 0, 0, 0, sg); }
      else { k.box(-0.56, 0.754, -0.14, 0.21, 0.008, 0.297, 0xf2f0e8, "solid", 0, 0.12); for (let i = 0; i < 6; i++) k.box(-0.565, 0.7585, -0.05 - i * 0.03, 0.14, 0.001, 0.006, 0x55585c, "solid", 0, 0.12); }
    }, x, y, z, face(fx, fz), [[0, 0.05, 0, W, 0.76, 0.76]]);
  }

  // ---- THE FIRE EXTINGUISHER on its wall bracket, its hose clipped to its side,
  // the plate over it. The wall is at -z ---------------------------------------
  function extinguisher(box, x, y, z, fx, fz) {
    return !!stand(box, "extinguisher", function (k) {
      const R = 0xc0201a, DK = 0x15171a, CH = 0xc4c9ce, sg = few() ? 12 : 22, V = 0.105;
      k.box(0, 0.42, 0.012, 0.05, 0.42, 0.014, 0x3a3e43, "metal"); k.torus(0, 0.52, V, 0.084, 0.006, 0x3a3e43, "metal", Math.PI / 2, 0, 0, null, sg);
      k.lathe(0, 0.16, V, [[0.0, 0.006], [0.06, 0], [0.074, 0.006], [0.08, 0.03], [0.08, 0.36], [0.076, 0.39], [0.06, 0.42], [0.035, 0.437], [0.026, 0.445], [0.026, 0.462], [0, 0.462]], R, "gloss", sg);
      k.cyl(0, 0.36, V, 0.0808, 0.0808, 0.15, 0xf0ece0, "solid", 0, 0, 0, sg); k.box(0, 0.4, V + 0.0808, 0.07, 0.03, 0.004, R); for (let i = 0; i < 3; i++) k.box(-0.0, 0.365 - i * 0.017, V + 0.081, 0.06, 0.006, 0.003, 0x33363a);
      k.cyl(0, 0.64, V, 0.02, 0.024, 0.04, CH, "metal", 0, 0, 0, 12); k.box(0, 0.665, V + 0.01, 0.03, 0.02, 0.07, CH, "metal"); k.box(0, 0.683, V + 0.055, 0.022, 0.008, 0.12, DK, "metal", -0.12); k.box(0, 0.71, V + 0.05, 0.022, 0.008, 0.13, DK, "metal", -0.42);
      k.cyl(0.026, 0.645, V + 0.01, 0.017, 0.017, 0.012, CH, "metal", 0, 0, Math.PI / 2, 14); k.cyl(0.0325, 0.645, V + 0.01, 0.014, 0.014, 0.002, 0x3aa35a, "solid", 0, 0, Math.PI / 2, 14); k.torus(-0.02, 0.69, V + 0.075, 0.012, 0.002, 0xe8c23a, "metal", 0, Math.PI / 2, 0, null, 12);
      k.tube([[0, 0.645, V - 0.01], [-0.05, 0.66, V], [-0.093, 0.6, V + 0.012], [-0.098, 0.42, V + 0.01], [-0.096, 0.3, V + 0.012]], 0.009, DK, "solid", few() ? 10 : 18, 7); k.cyl(-0.096, 0.25, V + 0.012, 0.011, 0.017, 0.11, DK, "gloss", 0, 0, 0, 10); k.box(-0.088, 0.43, V + 0.01, 0.018, 0.02, 0.03, DK, "solid");
      k.box(0, 1.0, 0.006, 0.18, 0.18, 0.006, R, "gloss"); k.lathe(-0.022, 0.94, 0.0098, [[0.0, 0], [0.024, 0], [0.024, 0.075], [0.008, 0.095], [0.008, 0.11]], 0xffffff, "solid", 8); k.box(0.028, 0.985, 0.01, 0.008, 0.07, 0.003, 0xffffff); k.box(0.006, 1.05, 0.01, 0.05, 0.008, 0.003, 0xffffff);
    }, x, y, z, face(fx, fz), null);
  }

  /* ---- A SANSEVIERIA in its pot (CBZ.furnish.planter hands its small plant
     here): stiff sword leaves, folded along the middle, that twist and lean out
     from one root, each with its pale edge. Four of them. ----------------------- */
  function snake(box, x, y, z, s, potC, v) {
    s = Math.round(s * 10) / 10;
    return !!stand(box, "snake" + s + "|" + potC + "|" + v, function (k) {
      const T = window.THREE, sg = few() ? 12 : 22, n = few() ? 9 : 15; let q = 37 + v * 101; const r = function () { q = (q * 16807) % 2147483647; return q / 2147483647; }; for (let i = 0; i < 6; i++) r();
      const R = 0.15 * Math.min(1.2, s), H = 0.27 * Math.min(1.2, s);
      k.lathe(0, 0, 0, [[0, 0], [R * 0.72, 0], [R * 0.76, 0.012], [R, H * 0.94], [R * 1.05, H * 0.95], [R * 1.05, H], [R * 0.93, H], [R * 0.9, H * 0.9], [0, H * 0.9]], potC, "gloss", sg); k.cyl(0, H * 0.905, 0, R * 0.91, R * 0.91, 0.01, 0x2c2018, "solid", 0, 0, 0, sg);
      const leaf = function (a, r0, h, w, lean, twist, c, edge) {
        const N = few() ? 5 : 8, P = [], C = [], tri = function (A, B, D, c1) { P.push(A[0], A[1], A[2], B[0], B[1], B[2], D[0], D[1], D[2]); C.push(c1, c1, c1); };
        const row = function (t) { const hw = w * (0.62 + 1.1 * t - 1.72 * t * t * t * t) * (t > 0.999 ? 0 : 1) * 0.5, off = lean * t * t, tw = twist * t + a, cx = Math.cos(a) * (r0 + off), cz = Math.sin(a) * (r0 + off), yy = H * 0.88 + h * t, fold = hw * 0.42; const e = [Math.cos(tw + Math.PI / 2), Math.sin(tw + Math.PI / 2)], f = [Math.cos(tw), Math.sin(tw)]; const at = function (u, g) { return [cx + e[0] * u + f[0] * g, yy, cz + e[1] * u + f[1] * g]; }; return [at(-hw, fold), at(-hw * 0.78, fold * 0.7), at(0, 0), at(hw * 0.78, fold * 0.7), at(hw, fold)]; };
        for (let i = 0; i < N; i++) { const A = row(i / N), B = row((i + 1) / N); for (let j = 0; j < 4; j++) { const c1 = j === 0 || j === 3 ? edge : i % 2 ? c : (((c >> 16 & 255) * 0.82) << 16) | (((c >> 8 & 255) * 0.86) << 8) | ((c & 255) * 0.82); for (const fl of [0, 1]) { if (fl) { tri(A[j], B[j], A[j + 1], c1); tri(A[j + 1], B[j], B[j + 1], c1); } else { tri(A[j], A[j + 1], B[j], c1); tri(A[j + 1], B[j + 1], B[j], c1); } } } }
        const g = new T.BufferGeometry(), col = new Float32Array(P.length), cc = new T.Color(); C.forEach(function (h1, i) { cc.setHex(h1); col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; }); g.setAttribute("position", new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("color", new T.BufferAttribute(col, 3)); g.computeVertexNormals();
        k.put(g, k.F.clone(), 0xffffff, "solid", true, true);
      };
      for (let i = 0; i < n; i++) { const t = i / n; leaf(i * 2.39996 + r() * 0.3, R * (0.08 + 0.55 * t), s * (0.62 - 0.32 * t + 0.16 * r()), s * (0.052 + 0.014 * r()), s * (0.03 + 0.16 * t + 0.05 * r()), (r() - 0.5) * 1.1, [0x2f6b3a, 0x3a7a45, 0x2a5f39][i % 3], 0xb9bf62); }
    }, x, y, z, 0, [[0, 0, 0, 0.26 * Math.min(1.2, s), 0.28 * Math.min(1.2, s), 0.26 * Math.min(1.2, s)]]);
  }

  // ---- A STEEL BUNK, two tiers, 0.95 x 2.02 along z, the pillows at -z ------
  function bunk(box, x, y, z, fx, fz, o) {
    o = o || {}; const BL = o.blanket != null ? o.blanket : 0x4b5a3c, tiers = o.tiers || 2;
    return !!stand(box, "bunk" + BL + "|" + tiers, function (k) {
      const S = 0x5b636b, sg = few() ? 6 : 10, W = 0.46, L = 1.0, soft = function (u, yy, v, w, h, d, r, c) { k.pill(u, yy, v, w, d, h, c, "solid", -Math.PI / 2, few() ? 2 : 4, r, 0, 0, few() ? 0 : Math.min(0.03, h * 0.35)); };
      const top = tiers > 1 ? 1.72 : 0.9;
      for (const e of [-1, 1]) for (const v of [-1, 1]) { k.cyl(e * W, top / 2, v * L, 0.022, 0.022, top, S, "metal", 0, 0, 0, sg); k.sphere(e * W, top, v * L, 0.024, S, "metal"); k.cyl(e * W, 0.012, v * L, 0.03, 0.03, 0.024, 0x111214, "solid", 0, 0, 0, sg); }
      for (let t = 0; t < tiers; t++) {
        const yb = 0.36 + t * 0.98;
        for (const e of [-1, 1]) k.box(e * W, yb, 0, 0.03, 0.06, 2 * L, S, "metal"); for (const v of [-1, 1]) { k.box(0, yb, v * L, 2 * W, 0.06, 0.03, S, "metal"); k.cyl(0, yb + 0.33, v * L, 0.016, 0.016, 2 * W, S, "metal", 0, 0, Math.PI / 2, sg); for (const e of [-0.5, 0, 0.5]) k.cyl(e * W, yb + 0.17, v * L, 0.009, 0.009, 0.3, S, "metal", 0, 0, 0, 6); }
        for (let i = 0; i < (few() ? 5 : 9); i++) k.box(0, yb + 0.005, -L + 0.12 + i * (few() ? 0.44 : 0.22), 2 * W, 0.006, 0.05, 0x767e86, "metal");
        soft(0, yb + 0.08, 0, 2 * W - 0.05, 0.13, 2 * L - 0.06, 0.05, 0xdfdccf); soft(0, yb + 0.105, 0.24, 2 * W - 0.02, 0.1, 1.5, 0.05, BL); soft(0, yb + 0.152, -0.45, 2 * W - 0.03, 0.022, 0.22, 0.02, 0xf0eee4); soft(0, yb + 0.185, -0.77, 0.56, 0.1, 0.34, 0.1, 0xf4f2ea);
        k.box(0, yb + 0.16, 0.86, 0.5, 0.012, 0.2, ((BL >> 1) & 0x7f7f7f)); }
      if (tiers > 1) { for (const e of [0, 0.38]) k.cyl(W + 0.012 - e, 0.72, L + 0.05, 0.013, 0.013, 1.36, S, "metal", 0, 0, 0, sg); for (let i = 0; i < 4; i++) k.cyl(W - 0.178, 0.34 + i * 0.29, L + 0.05, 0.012, 0.012, 0.38, S, "metal", 0, 0, Math.PI / 2, sg); k.cyl(W, 1.62, -0.35, 0.013, 0.013, 1.25, S, "metal", Math.PI / 2, 0, 0, sg); for (const v of [-0.95, 0.27]) k.cyl(W, 1.5, v, 0.011, 0.011, 0.26, S, "metal", 0, 0, 0, 6); }
    }, x, y, z, face(fx, fz), [[0, 0, 0, 0.95, tiers > 1 ? 1.7 : 0.55, 2.02]]);
  }

  // ---- SANDBAGS laid like bricks: a wall `len` along x, `rows` high ----------
  function sandbags(box, x, y, z, fx, fz, o) {
    o = o || {}; const len = Math.max(1, Math.round((o.len || 2.4) / 0.5)) * 0.5, rows = o.rows || 6;
    return !!stand(box, "sandbags" + len + "|" + rows, function (k) {
      const T = window.THREE, n = Math.round(len / 0.5); let q = 91; const r = function () { q = (q * 16807) % 2147483647; return q / 2147483647; }; for (let i = 0; i < 5; i++) r();
      const bag = function (u, yy, v, w, c, ry) { const g = new T.SphereGeometry(0.5, few() ? 7 : 10, few() ? 4 : 6), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const a = P.getX(i) * 2, b = P.getY(i) * 2, d = P.getZ(i) * 2, sq = function (t, p) { return Math.sign(t) * Math.pow(Math.abs(t), p); }; P.setXYZ(i, sq(a, 0.5) * w / 2 * (1 + 0.04 * Math.abs(d)), sq(b, 0.62) * 0.066, sq(d, 0.55) * 0.15); } g.computeVertexNormals(); k.push(g, c, "solid", u, yy, v, 0, ry, (r() - 0.5) * 0.05); k.cyl(u + w / 2 - 0.005, yy, v, 0.018, 0.026, 0.05, c, "solid", 0, ry, Math.PI / 2, 6); };
      for (let j = 0; j < rows; j++) { const off = j % 2 ? 0.25 : 0, m = j % 2 ? n - 1 : n; for (let i = 0; i < m; i++) for (const v of j < rows - 1 ? [-0.13, 0.13] : [0]) bag(-len / 2 + 0.25 + off + i * 0.5 + (r() - 0.5) * 0.03, 0.06 + j * 0.113, v + (r() - 0.5) * 0.02, 0.5, [0xa89770, 0x9c8c66, 0xb3a27a, 0x94845f][(r() * 4) | 0], (r() - 0.5) * 0.12); if (j % 2) for (const e of [-1, 1]) for (const v of j < rows - 1 ? [-0.13, 0.13] : [0]) bag(e * (len / 2 - 0.13), 0.06 + j * 0.113, v, 0.26, 0x9c8c66, 0); }
    }, x, y, z, face(fx, fz), [[0, 0, 0, len, 0.06 + rows * 0.113, 0.52]]);
  }

  // ---- THE SAFE -------------------------------------------------------------
  // A 0.8 x 0.6 m office safe, 0.75 tall: city/itemassets.js's one safe model
  // (CBZ.itemAssetBaked kind "safe": carcass with a real opening, inset door
  // on barrel hinges, bolts, dial, spoked handle, key lock). The host's box
  // stands just inside it as the collider (and the placement: it knows the
  // host's frame and parent); the model goes in beside it.
  function safe(box, x, y, z, fx, fz, o) {
    o = o || {};
    const F = frame(box, x, y, z, fx, fz);
    const W = 0.8, D = 0.6, H = 0.75;
    const m = F.b(0, 0, 0.005, W - 0.02, H - 0.02, D - 0.02, o.color != null ? o.color : 0x15181c, { cast: false, solid: !!o.solid });
    let real = null;
    if (CBZ.itemAssetBaked) { try { real = CBZ.itemAssetBaked(null, null, null, { kind: "safe", w: W, h: H, d: D, grade: "office" }); } catch (e) { real = null; } }
    if (real && m && m.parent) {
      real.position.set(m.position.x, m.position.y - 0.005 - (H - 0.02) / 2, m.position.z);
      real.rotation.y = Math.atan2(fx, fz);
      real.castShadow = false;
      real.userData = {};          // static dressing: batch/localinst may take it
      m.parent.add(real);
    }
    return true;
  }

  // ---- A FRAMED PICTURE on a wall: the moulding, mitred proud of the mount,
  // the print (city/screens.js: o.art its name, else one for the place) --------
  function picture(box, x, y, z, fx, fz, o) {
    o = o || {};
    const W = o.w || 0.62, H = o.h || 0.46, yb = o.yb != null ? o.yb : 1.75, M = o.frame != null ? o.frame : 0x2a1c12, art = o.art || (CBZ.screens ? CBZ.screens.pick(x + y, z, "art") : "art0");
    return !!stand(box, ["picture", W, H, M, art].join("|"), function (k) {
      const m = Math.min(W, H) > 0.7 ? 0.055 : 0.032, mt = Math.min(0.09, Math.min(W, H) * 0.11), T = window.THREE;
      for (const e of [0, 1, 2, 3]) {                                                        // four mitred lengths, a stepped section
        const L = e % 2 ? H : W, s = new T.Shape(); s.moveTo(-L / 2, 0); s.lineTo(L / 2, 0); s.lineTo(L / 2 - m, m); s.lineTo(-L / 2 + m, m);
        for (const q of [[0.026, 0, M], [0.034, 0.3, M]]) { const g = q[1] ? (function () { const t = new T.Shape(), a = m * q[1]; t.moveTo(-L / 2 + a, a); t.lineTo(L / 2 - a, a); t.lineTo(L / 2 - m * 0.75, m * 0.75); t.lineTo(-L / 2 + m * 0.75, m * 0.75); return new T.ExtrudeGeometry(t, { depth: q[0], bevelEnabled: false }); })() : new T.ExtrudeGeometry(s, { depth: q[0], bevelEnabled: false });
          g.translate(0, -(e % 2 ? W : H) / 2, 0); k.push(g, q[2], "gloss", 0, 0, 0, 0, 0, e * Math.PI / 2); }
      }
      k.box(0, 0, 0.012, W - m * 2 + 0.004, H - m * 2 + 0.004, 0.006, 0xf1ede2);
      k.box(0, 0, 0.0165, W - 2 * (m + mt), H - 2 * (m + mt), 0.003, art, CBZ.screens ? "print" : "solid"); k.box(0, 0, 0.02, W - m * 2, H - m * 2, 0.002, 0, "glass");
    }, x, y + yb + H / 2, z, face(fx, fz), null);
  }

  // ---- GLASS PARTITION ------------------------------------------------------
  // A framed, glazed office partition: a floor track and a head track, an
  // aluminium mullion at every pane joint, individual breakable panes of
  // clear glass in a building, and a door opening with its
  // jambs. The panes carry the collider (it is a wall you cannot walk
  // through). axis "x": the run goes along x at z = at; "z": along z at x = at.
  // doors: [{c, w}] centres along the run.
  let _glass = null, _frost = null;
  function glassMats() {
    const THREE = window.THREE;
    if (!_glass && THREE) {
      _glass = new THREE.MeshStandardMaterial({ color: 0xd6e6ec, transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.1, depthWrite: false });
      _frost = new THREE.MeshStandardMaterial({ color: 0xf4f6f7, transparent: true, opacity: 0.62, roughness: 0.6, depthWrite: false });
      _glass._shared = true; _frost._shared = true;
    }
    return { glass: _glass, frost: _frost };
  }
  function glassPartition(box, axis, at, from, to, y, H, doors, o) {
    o = o || {};
    const lo = Math.min(from, to), hi = Math.max(from, to);
    const AL = axis === "x";
    const B = function (c, yb, len, hh, thick, col, oo) {   // c along the run
      return box(AL ? c : at, y + yb + hh / 2, AL ? at : c, AL ? len : thick, hh, AL ? thick : len, col, oo || { cast: false });
    };
    const M = glassMats();
    // Each bay shares the building's glass pool. A single permanent wall
    // along this run used to survive every shot, even in the lift lobby.
    const host = o.building;
    const live = host && host.group && CBZ.addBreakableGlass;
    const pane = function (c, yb, width, height) {
      CBZ.addBreakableGlass(host.group, {
        x: AL ? c : at, y: y + yb + height / 2, z: AL ? at : c,
        ox: host.ox, oz: host.oz, w: AL ? width : 0.03, h: height, d: AL ? 0.03 : width,
        maxBayW: 0, maxBayH: 0, role: "office-partition", tempered: true,
      });
    };
    const alu = o.frame != null ? o.frame : 0x9aa0a6;
    doors = doors || [];
    // the solid runs between door openings
    const runs = [];
    let c0 = lo;
    const ds = doors.slice().sort(function (a, b) { return a.c - b.c; });
    for (const d of ds) { runs.push([c0, d.c - d.w / 2]); c0 = d.c + d.w / 2; }
    runs.push([c0, hi]);
    B((lo + hi) / 2, H - 0.06, hi - lo, 0.06, 0.08, alu);                       // head track, full length
    for (const rn of runs) {
      const a = rn[0], b = rn[1], L = b - a;
      if (L < 0.05) continue;
      B((a + b) / 2, 0, L, 0.06, 0.08, alu);                                     // floor track
      const n = Math.max(1, Math.ceil(L / 1.25)), pw = L / n;
      for (let i = 0; i <= n; i++) B(a + i * pw, 0.06, 0.05, H - 0.12, 0.07, alu, { solid: !!live, cast: false });
      if (live) {
        for (let i = 0; i < n; i++) pane(a + (i + 0.5) * pw, 0.06, pw - 0.04, H - 0.12);
        continue;
      }
      // Standalone furniture previews without a world glass registry.
      if (M.glass) B((a + b) / 2, 0.06, L - 0.02, H - 0.12, 0.012, 0xd6e6ec, { cast: false, mat: M.glass, solid: true });
      else B((a + b) / 2, 0.06, L - 0.02, H - 0.12, 0.012, 0xd6e6ec, { cast: false, solid: true });
      if (M.frost) B((a + b) / 2, 1.05, L - 0.06, 0.14, 0.016, 0xf4f6f7, { cast: false, mat: M.frost });
    }
    // each door: two jambs, a transom over the opening, a glass leaf standing ajar
    for (const d of ds) {
      for (const s of [-1, 1]) B(d.c + s * (d.w / 2 + 0.025), 0, 0.05, H - 0.06, 0.09, alu);
      B(d.c, 2.1, d.w, 0.05, 0.09, alu);
      if (live && H > 2.25) pane(d.c, 2.15, d.w, H - 2.21);
      else if (H - 2.15 > 0.1 && M.glass) B(d.c, 2.15, d.w, H - 2.21, 0.012, 0xd6e6ec, { cast: false, mat: M.glass });
    }
    return true;
  }

  CBZ.officeKit = { frame: frame, stand: stand, lectern: lectern, scanner: scanner, arch: arch, gate: gate, console: console1,
    extinguisher: extinguisher, snake: snake, bunk: bunk, sandbags: sandbags, serverRack: serverRack, vending: vending, aquarium: aquarium, safe: safe, picture: picture,
    glassPartition: glassPartition, glassMats: glassMats, colors: K };
})();
