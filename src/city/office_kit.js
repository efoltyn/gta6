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
     .filing .lockers .deskwork .rackbay .toilet .vanity .stall .pantry .chiller .switchgear .airhandler
     .fumehood .microscope .glassware .crate .settle .stanchion .traytable .cubbies .guncabinet .worklight
     .footlocker .ammocans .radioset .messtable .wallclock .boardtable .mediaunit .downdesk
     .redphone .pendant .badgecam .cardpost .packtable .foldtable .labbench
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
  // plates where a unit was pulled. o.solid: it stands in the way.
  function serverRack(box, x, y, z, fx, fz, o) {
    o = o || {}; const W = o.w || 0.6, D = o.d || 1.0, H = o.h || 2.0;
    return !!stand(box, ["rack", W, D, H, o.seed].join("|"), function (k) {
      rackParts(function (px, py, pz, w, h, d, c, q) { k.box(px, py, pz, w, h, d, q && q.emissive ? glowOf(c) : c, q && q.emissive ? "glow" : "gloss"); return null; }, 0, 0, 0, 0, 1, o);
    }, x, y, z, face(fx, fz), o.solid ? [[0, 0, 0, W, H, D]] : null);
  }
  function rackParts(box, x, y, z, fx, fz, o) {
    const F = frame(box, x, y, z, fx, fz);
    const W = o.w || 0.6, D = o.d || 1.0, H = o.h || 2.0;
    const hw = W / 2, hd = D / 2;
    const s = o.seed != null ? o.seed : 0.37;
    const lo = { cast: false };
    // plinth and four feet
    for (const a of [-1, 1]) for (const e of [-1, 1]) F.b(a * (hw - 0.05), e * (hd - 0.06), 0, 0.05, 0.03, 0.05, K.rail, lo);
    F.b(0, 0, 0.03, W - 0.02, 0.07, D - 0.04, K.rackSteel, lo);
    // corner posts
    for (const a of [-1, 1]) for (const e of [-1, 1]) F.b(a * (hw - 0.02), e * (hd - 0.02), 0.1, 0.04, H - 0.14, 0.04, K.rackSteel, lo);
    // top, with a brush-strip cable entry at the back
    F.b(0, 0, H - 0.04, W, 0.04, D, K.rackSteel, lo);
    F.b(0, -hd + 0.16, H, 0.3, 0.012, 0.12, K.blank, lo);
    // side panels, recessed between the posts, and the rear panel
    for (const a of [-1, 1]) F.b(a * (hw - 0.012), 0, 0.1, 0.012, H - 0.14, D - 0.08, K.rackSide, lo);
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
  let WANT = null;
  function baked(name, make, seen) {
    const key = seen ? name + "|seen" : name; if (MADE[key]) return MADE[key];
    if (WANT) { WANT.f = WANT.f || { key: key, make: make, seen: seen }; return null; }
    const THREE = window.THREE, KIT = CBZ.storeFixtureKit;
    if (!THREE || !KIT) return null;
    const k = KIT.create({ seen: seen }).frame(0, 0, 0, 0), g = new THREE.Group();
    make(k); k.build(g);
    return (MADE[key] = g.children.filter(function (m) { return m.isMesh; }).map(function (m) { m.geometry._shared = true; return m; }));
  }
  function stand(box, key, make, x, y, z, yaw, solids) {
    const M = baked(key, make, !!box.seen); if (!M || !M.length) return null;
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
      q.position.set(x, y, z); q.rotation.y = yaw || 0; q._piece = true; host.add(q);
    }
    return host;
  }
  /* MADE BEFORE IT STANDS. A pallet of televisions or a bench of glass is up to a hundred parts, and a gang's floor has a dozen such
     pieces: whoever came near its house had them all drawn in one step, a second and a half on a phone. want() is put() for whoever
     builds in steps: a piece that is not on the shelf yet is not stood but told, and madeSteps goes through its making a part at a time.
     (make() draws into a list first, and what models it takes from elsewhere are asked for one by one: character.js charParts.) */
  function want(parent, name, x, y, z, yaw, o) {
    if (!CBZ.storeFixtureKit) return put(parent, name, x, y, z, yaw, o);
    const n = parent.children.length, W = WANT = { f: null }; let ok = false;
    try { ok = put(parent, name, x, y, z, yaw, o); } finally { WANT = null; }
    if (!W.f) return ok;
    while (parent.children.length > n) parent.remove(parent.children[parent.children.length - 1]);
    return W.f;
  }
  function* madeSteps(f) {
    const KIT = CBZ.storeFixtureKit; if (MADE[f.key] || !KIT) return;
    const k = KIT.create({ seen: f.seen }).frame(0, 0, 0, 0), g = new window.THREE.Group(); let calls = [];
    const list = new Proxy(k, { get: function (t, p) { return typeof t[p] !== "function" ? t[p] : p === "world" ? t[p].bind(t) : function () { if (p === "frame") t.frame.apply(t, arguments); calls.push([p, arguments]); return list; }; } });
    const draw = function () { calls = []; k.frame(0, 0, 0, 0); f.make(list); };
    if (CBZ.charParts) yield* CBZ.charParts(draw); else draw();
    k.frame(0, 0, 0, 0);
    for (const c of calls) { yield; k[c[0]].apply(k, c[1]); }
    yield; yield* k.buildSteps(g);
    if (!MADE[f.key]) MADE[f.key] = g.children.filter(function (m) { return m.isMesh; }).map(function (m) { m.geometry._shared = true; return m; });
  }
  // the pieces standing in a finished group: three or more alike become one instanced draw, and none of them moves again
  function gather(group) {
    const THREE = window.THREE, by = new Map();
    for (const m of group.children) if (m._piece && !m.isInstancedMesh) { const q = m.geometry.uuid + m.material.uuid; if (by.has(q)) by.get(q).push(m); else by.set(q, [m]); }
    by.forEach(function (L) {
      for (const m of L) { m.updateMatrix(); m.matrixAutoUpdate = false; }
      if (L.length < 3) return;
      const a = L[0], I = new THREE.InstancedMesh(a.geometry, a.material, L.length); I._piece = true;
      I.castShadow = false; I.receiveShadow = a.receiveShadow; I.renderOrder = a.renderOrder; I.matrixAutoUpdate = false;
      for (let i = 0; i < L.length; i++) { I.setMatrixAt(i, L[i].matrix); group.remove(L[i]); }
      I.computeBoundingSphere(); group.add(I);
    });
  }
  // the same piece stood straight in a group: no box host and no collider (the caller owns those)
  function put(parent, name, x, y, z, yaw, o) {
    const P = CBZ.officeKit[name], host = function () { return { parent: parent, isPiece: true }; };
    host.seen = !!(o && o.seen);                                                  // (a room whose colours are the ones meant: gunstore.js Kit.ink)
    return !!(P && parent && P(host, x, y, z, Math.sin(yaw || 0), Math.cos(yaw || 0), o || {}));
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
            if (few()) { k.cyl(u, h0 + (can ? 0.06 : 0.055), zz, 0.031, 0.031, can ? 0.12 : 0.11, c[0], "gloss", 0, 0, 0, 5); if (!can) k.cyl(u, h0 + 0.14, zz, 0.012, 0.027, 0.06, c[0], "gloss", 0, 0, 0, 5); continue; }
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
      k.prof([[-0.17, 0.09], [0.17, 0.09], [0.19, 1.055], [-0.17, 0.93]], -0.24, 0.24, W, "gloss", few() ? 0 : 0.006);       // seen from the hall it leans in as it rises
      for (const e of [-1, 1]) { k.prof([[-0.2, 0.09], [0.2, 0.09], [0.225, 1.065], [-0.21, 0.92]], e > 0 ? 0.235 : -0.275, e > 0 ? 0.275 : -0.235, W, "gloss", few() ? 0 : 0.006); k.box(e * 0.255, 0.1, 0.205, 0.05, 0.02, 0.012, G, "metal"); }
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
      k.box(0, 0.014, 0, 0.84, 0.028, 0.74, 0x23262a);      // (over a stone floor's fields, 12 mm, and a runner on them, 20)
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
    const v = ((o.v || 0) % PAIRS.length + PAIRS.length) % PAIRS.length, W = o.w || 1.6, set = o.set || 0;   // set: 0 the pair (live feeds sit on it), 1 three, 2 one wide, 3 one on end, 4 nobody's desk
    return !!stand(box, ["console", v, W, set].join("|"), function (k) {
      const TOP = 0x3b4048, PAN = 0x5d6670, DK = 0x15181c, MET = 0x8d959c, sg = few() ? 6 : 10;
      k.box(0, 0.05, 0.12, W, 0.1, 0.5, DK); k.box(0, 0.4, 0.33, W, 0.6, 0.12, PAN); for (let i = 0; i < 3; i++) k.box(-W / 3 + i * W / 3, 0.4, 0.393, W / 3 - 0.012, 0.56, 0.01, PAN, "gloss");
      for (const e of [-1, 1]) k.prof([[-0.3, 0.02], [0.4, 0.02], [0.4, 0.98], [0.28, 1.02], [0.16, 0.76], [-0.4, 0.76], [-0.4, 0.7]], e > 0 ? W / 2 - 0.02 : -W / 2, e > 0 ? W / 2 : -W / 2 + 0.02, PAN, "gloss");
      k.box(0, 0.735, -0.1, W, 0.03, 0.66, TOP, "gloss"); k.cyl(0, 0.735, -0.43, 0.016, 0.016, W, 0x15181c, "solid", 0, 0, Math.PI / 2, sg);
      k.box(0, 0.88, 0.27, W, 0.3, 0.03, DK, "gloss", -0.42); k.box(0, 0.4, 0.2, W - 0.3, 0.5, 0.02, 0x2a2e34);          // the slat rail and the back of the knee hole
      for (let i = 0; i < 2; i++) k.box(0, 0.83 + i * 0.09, 0.235 + i * 0.04, W - 0.06, 0.012, 0.012, MET, "metal", -0.42);
      const LIVE = [[[-0.34, 0.2, 0.62, 0.37], [0.34, -0.2, 0.62, 0.37]], [[-0.5, 0.42, 0.5, 0.31], [0, 0, 0.52, 0.31], [0.5, -0.42, 0.5, 0.31]], [[-0.12, 0.06, 0.98, 0.4]], [[-0.26, 0.26, 0.62, 0.37], [0.3, -0.12, 0.35, 0.58]], []][set];
      LIVE.forEach(function (S, i) {
        const u = S[0], a = S[1], w = S[2], h = S[3], yc = 0.995 + h / 2;
        k.cyl(u, 1.0, 0.24, 0.016, 0.016, 0.34, MET, "metal", 0, 0, 0, sg); k.box(u, 1.17, 0.21, 0.09, 0.09, 0.03, DK, "metal", 0, a);
        k.pill(u, yc, 0.175, w, h, 0.026, DK, "gloss", 0, 2, 0.008, a); k.pill(u + Math.sin(a) * 0.02, 1.16, 0.2, Math.min(0.36, w * 0.7), 0.2, 0.03, 0x23272c, "gloss", 0, 2, 0.02, a);
        k.box(u - Math.sin(a) * 0.0145, yc + 0.002, 0.175 - Math.cos(a) * 0.0145, w - 0.02, h - 0.025, 0.003, h > w ? "doc" : w > 0.9 ? "world" : PAIRS[(v + (i > 1 ? 2 : 0)) % PAIRS.length][i & 1], CBZ.screens ? "screen" : "glow", 0, a);
      });
      if (set === 4) { k.pill(-0.05, 0.764, -0.12, 0.34, 0.24, 0.02, 0x9aa1a8, "metal", -Math.PI / 2, 2, 0.015); k.box(0.42, 0.89, 0.02, 0.08, 0.28, 0.24, 0x23402e, "gloss"); k.box(0.42, 0.9, -0.1015, 0.05, 0.12, 0.002, 0xf2efe6); k.box(0.51, 0.88, 0.02, 0.08, 0.26, 0.24, 0x6e1f22, "gloss"); k.box(0.51, 0.89, -0.1015, 0.05, 0.12, 0.002, 0xf2efe6); return; }
      if (set === 1) { k.torus(0.62, 0.79, -0.08, 0.075, 0.009, DK, "gloss", -Math.PI / 2 + 0.3, 0, 0, Math.PI * 1.2, 16); for (const e of [-1, 1]) k.cyl(0.62 + e * 0.072, 0.785, -0.06, 0.032, 0.032, 0.022, 0x24282d, "gloss", 0, 0, Math.PI / 2, sg); }
      if (set === 2) { k.cyl(0.36, 0.757, 0.06, 0.06, 0.07, 0.014, DK, "gloss", 0, 0, 0, sg); k.tube([[0.36, 0.76, 0.06], [0.37, 0.92, 0.1], [0.36, 1.0, 0.0], [0.33, 0.985, -0.1]], 0.008, DK, "gloss", 14, 6); k.lathe(0.32, 0.95, -0.125, [[0.05, 0], [0.03, 0.045], [0.012, 0.055], [0, 0.055]], DK, "gloss", sg, -0.35); }
      if (set === 3) for (let i = 0; i < 5; i++) k.box(-0.62 + i * 0.006, 0.757 + i * 0.005, 0.02 - i * 0.004, 0.22, 0.005, 0.3, [0xf2f0e8, 0xe8d9a8, 0xf2f0e8, 0xf2f0e8, 0xc9d8e6][i], "solid", 0, 0.1 + i * 0.05);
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

  /* ---- OFFICE STEEL, THE WASHROOM, THE STAFF KITCHEN, THE BENCH -------------
     Every one of these stands with its back at z = 0 unless it says otherwise. */
  // a four-drawer filing cabinet, 0.47 x 0.62
  function filing(box, x, y, z, fx, fz) {
    return !!stand(box, "filing", function (k) {
      const C = 0x8d959c, F2 = 0x9ea6ad;
      k.box(0, 0.03, 0.3, 0.45, 0.06, 0.56, 0x1b1e22); k.box(0, 0.69, 0.3, 0.47, 1.26, 0.6, C, "gloss");
      for (let i = 0; i < 4; i++) { const h = 0.21 + i * 0.31; k.pill(0, h, 0.608, 0.45, 0.3, 0.02, F2, "gloss", 0, 1, 0.006, 0, 0, 0.003); k.box(0, h + 0.075, 0.619, 0.13, 0.034, 0.004, 0x2a2e33); k.box(0, h + 0.093, 0.626, 0.14, 0.008, 0.014, 0xc8cdd2, "metal"); k.box(0, h + 0.022, 0.62, 0.09, 0.04, 0.003, 0xc8cdd2, "metal"); k.box(0, h + 0.022, 0.622, 0.076, 0.028, 0.002, 0xf2efe4); }
      k.cyl(0.19, 1.27, 0.62, 0.01, 0.01, 0.008, 0xc8cdd2, "metal", Math.PI / 2, 0, 0, 10);
    }, x, y, z, face(fx, fz), [[0, 0.3, 0, 0.47, 1.32, 0.6]]);
  }
  // steel lockers, n doors: louvres, a number card, a latch and a padlock on some
  function lockers(box, x, y, z, fx, fz, o) {
    o = o || {}; const n = o.n || 5, C = o.color != null ? o.color : 0x5f7080, w = 0.38, H = 1.85;
    return !!stand(box, "lockers" + n + "|" + C, function (k) {
      const W = n * w, D2 = 0x23282d;
      k.box(0, 0.05, 0.24, W - 0.02, 0.1, 0.42, 0x1b1e22); k.box(0, 0.1 + H / 2 - 0.02, 0.24, W, H - 0.04, 0.47, C, "gloss"); k.prof([[0, H + 0.06], [0.48, H + 0.06], [0.48, H + 0.075], [0, H + 0.22]], -W / 2, W / 2, C, "gloss");
      for (let i = 0; i < n; i++) {
        const u = -W / 2 + (i + 0.5) * w; k.pill(u, 0.1 + (H - 0.04) / 2, 0.482, w - 0.016, H - 0.08, 0.018, C, "gloss", 0, 1, 0.006, 0, 0, 0.003);
        for (const h of [0.26, 1.68]) for (let j = 0; j < 5; j++) { k.box(u, h + j * 0.028, 0.4915, 0.17, 0.007, 0.002, D2); k.box(u, h + 0.008 + j * 0.028, 0.494, 0.18, 0.009, 0.007, C, "gloss", 0.5); }
        k.box(u, 1.58, 0.4925, 0.07, 0.034, 0.003, 0xf0ede2); k.box(u, 1.58, 0.4945, 0.02, 0.018, 0.001, 0x23282d); k.box(u + 0.125, 1.02, 0.494, 0.042, 0.13, 0.006, 0xaab1b7, "metal"); k.box(u + 0.125, 1.035, 0.503, 0.018, 0.06, 0.016, 0x2a2e33, "metal");
        if ((i * 7 + n) % 3) { k.torus(u + 0.125, 0.952, 0.508, 0.013, 0.003, 0xc8cdd2, "metal", 0, 0, 0, null, 10); k.box(u + 0.125, 0.925, 0.508, 0.036, 0.034, 0.014, i % 2 ? 0xc9a24a : 0x2f343a, "metal"); }
        for (const h of [0.4, 1.0, 1.6]) k.cyl(u - w / 2 + 0.012, h, 0.494, 0.005, 0.005, 0.07, 0x9aa1a7, "metal", 0, 0, 0, 6);
      }
    }, x, y, z, face(fx, fz), [[0, 0.24, 0, n * w, H + 0.05, 0.48]]);
  }
  // an office desk seen from both sides (origin its middle, the sitter at +z): a
  // screen on its foot, the keyboard, a phone, papers, a drawer pedestal, a bin
  const WORK = [["mail"], ["sheet"], ["desk"], ["doc"], ["chart"]];
  function deskwork(box, x, y, z, fx, fz, o) {
    o = o || {}; const L = Math.round((o.len || 1.6) * 10) / 10, v = ((o.v || 0) % WORK.length + WORK.length) % WORK.length;
    return !!stand(box, "desk" + L + "|" + v, function (k) {
      const TOP = 0xb9a88c, EDGE = 0x6f6350, STL = 0x3a3f45, PED = 0xc6cbd0, DK = 0x15181c, sg = few() ? 6 : 10;
      k.pill(0, 0.727, 0, L, 0.8, 0.028, TOP, "gloss", -Math.PI / 2, 2, 0.03); k.pill(0, 0.71, 0, L - 0.01, 0.79, 0.008, EDGE, "solid", -Math.PI / 2, 2, 0.03);
      for (const e of [-1, 1]) { k.box(e * (L / 2 - 0.05), 0.355, 0, 0.05, 0.7, 0.05, STL, "metal"); k.box(e * (L / 2 - 0.05), 0.02, 0, 0.055, 0.04, 0.72, STL, "metal"); k.box(e * (L / 2 - 0.05), 0.69, 0, 0.05, 0.03, 0.7, STL, "metal"); }
      k.box(0, 0.5, -0.3, L - 0.14, 0.36, 0.018, 0x9aa1a8); k.box(L / 2 - 0.3, 0.3, 0.03, 0.4, 0.54, 0.54, PED, "gloss"); for (let i = 0; i < 3; i++) { k.pill(L / 2 - 0.3, 0.13 + i * 0.17 + (i === 2 ? 0.01 : 0), 0.304, 0.385, 0.16, 0.014, PED, "gloss", 0, 1, 0.005, 0, 0, 0.002); k.box(L / 2 - 0.3, 0.195 + i * 0.17, 0.313, 0.12, 0.01, 0.012, 0x7d858c, "metal"); }
      for (const e of [-1, 1]) for (const q of [-1, 1]) k.cyl(L / 2 - 0.3 + e * 0.16, 0.018, 0.03 + q * 0.22, 0.018, 0.018, 0.025, DK, "solid", 0, 0, Math.PI / 2, 8);
      const u = -0.12; k.pill(u, 0.748, -0.17, 0.24, 0.17, 0.01, DK, "gloss", -Math.PI / 2, 3, 0.05); k.box(u, 0.86, -0.2, 0.05, 0.22, 0.018, 0x8d959c, "metal"); k.pill(u, 1.02, -0.165, 0.58, 0.355, 0.022, DK, "gloss", 0, 2, 0.008); k.pill(u, 1.0, -0.185, 0.3, 0.18, 0.025, DK, "gloss", 0, 2, 0.02);
      k.box(u, 1.027, -0.1525, 0.562, 0.325, 0.003, WORK[v][0], CBZ.screens ? "screen" : "glow");
      k.pill(u, 0.751, 0.1, 0.43, 0.135, 0.014, 0x1c1f23, "gloss", -Math.PI / 2, 2, 0.012); for (let r = 0; r < 4; r++) k.box(u, 0.76, 0.053 + r * 0.03, 0.4, 0.006, 0.023, 0x3a4047); k.push(new window.THREE.SphereGeometry(0.028, sg, 6), 0x1c1f23, "gloss", u + 0.31, 0.748, 0.11, 0, 0, 0, 1, 0.6, 1.6);
      if (v % 2) { k.cyl(-L / 2 + 0.2, 0.788, 0.12, 0.036, 0.031, 0.09, 0x2f5f8a, "gloss", 0, 0, 0, sg); k.torus(-L / 2 + 0.16, 0.79, 0.12, 0.022, 0.005, 0x2f5f8a, "gloss", 0, 0, 0, null, 10); k.cyl(-L / 2 + 0.2, 0.832, 0.12, 0.032, 0.032, 0.002, 0x2a1a10, "solid", 0, 0, 0, sg); }
      else { for (const e of [0, 1]) k.box(-L / 2 + 0.24 + e * 0.01, 0.748 + e * 0.012, -0.04, 0.22, 0.01, 0.3, e ? 0xf4f2ea : 0xc9a96a, "solid", 0, 0.1 + e * 0.12); for (let i = 0; i < 6; i++) k.box(-L / 2 + 0.25, 0.7655, 0.05 - i * 0.032, 0.14, 0.001, 0.006, 0x55585c, "solid", 0, 0.22); }
      k.prof([[-0.12, 0.742], [0.08, 0.742], [0.08, 0.765], [-0.12, 0.81]], L / 2 - 0.36, L / 2 - 0.16, 0x1c1f23, "gloss"); k.pill(L / 2 - 0.32, 0.808, -0.01, 0.045, 0.2, 0.028, 0x0f1113, "gloss", -Math.PI / 2 + 0.22, 3); for (let i = 0; i < 9; i++) k.box(L / 2 - 0.25 + (i % 3) * 0.024, 0.799 - ((i / 3) | 0) * 0.0055, -0.03 + ((i / 3) | 0) * 0.025, 0.016, 0.006, 0.016, 0xc3c9ce, "solid", 0.22);
      k.lathe(-L / 2 + 0.3, 0, 0.12, [[0, 0.006], [0.1, 0], [0.13, 0.3], [0.124, 0.3], [0.096, 0.012], [0, 0.012]], 0x2a2e33, "gloss", few() ? 10 : 16); k.push(new window.THREE.IcosahedronGeometry(0.05, 0), 0xf0ede4, "solid", -L / 2 + 0.31, 0.1, 0.12, 0.4, 0.3, 0);
    }, x, y, z, face(fx, fz), [[0, 0, 0, L, 0.74, 0.8]]);
  }
  // a corrugated carton: its tape, its label, flaps by a seam. (k: a kit)
  function carton(k, u, yb, v, w, h, d, ry, tone) {
    const c = tone || 0xb58a5a, T = 0xd9bd8a, s = Math.sin(ry || 0), q = Math.cos(ry || 0), at = function (a, b) { return [u + a * q + b * s, v - a * s + b * q]; };
    k.box(u, yb + h / 2, v, w, h, d, c, "solid", 0, ry); k.box(u, yb + h + 0.0008, v, 0.05, 0.0016, d + 0.003, T, "solid", 0, ry);
    for (const e of [-1, 1]) { const p = at(0, e * (d / 2 + 0.0008)); k.box(p[0], yb + h - 0.045, p[1], 0.05, 0.09, 0.0016, T, "solid", 0, ry); } { const p = at(w * 0.2, d / 2 + 0.001); k.box(p[0], yb + h * 0.45, p[1], Math.min(0.12, w * 0.35), Math.min(0.08, h * 0.35), 0.002, 0xf2efe6, "solid", 0, ry); } { const p = at(-w * 0.26, d / 2 + 0.001); k.box(p[0], yb + h * 0.3, p[1], w * 0.16, 0.012, 0.002, 0x5a3f26, "solid", 0, ry); k.box(p[0], yb + h * 0.3 + 0.03, p[1], w * 0.1, 0.02, 0.002, 0x5a3f26, "solid", 0, ry); }
  }
  // a bay of boltless steel shelving 1.8 x 0.56 (origin its middle), stocked: archive
  // boxes, cartons and lever files. v: 0 to 3
  function rackOf(o) {
    o = o || {}; const v = (o.v || 0) & 3, W = o.w || 1.8, D = o.d || 0.56, load = o.load !== false;
    return { W: W, D: D, key: ["rackbay", v, W, D, load].join("|"), make: function (k) {
      const S = 0x7c858d; let q = 53 + v * 977; const r = function () { q = (q * 16807) % 2147483647; return q / 2147483647; }; for (let i = 0; i < 5; i++) r();
      for (const e of [-1, 1]) for (const g of [-1, 1]) { k.box(e * (W / 2 - 0.018), 1.0, g * (D / 2 - 0.002), 0.036, 2.0, 0.004, S, "metal"); k.box(e * (W / 2 - 0.002), 1.0, g * (D / 2 - 0.018), 0.004, 2.0, 0.036, S, "metal"); if (!few()) k.box(e * (W / 2 - 0.018), 1.0, g * (D / 2 + 0.0005), 0.007, 1.86, 0.001, 0x3a4047); }
      for (const e of [-1, 1]) for (const g of [-1, 1]) k.box(e * (W / 2 - 0.004), 1.0, 0, 0.003, 0.024, Math.hypot(D, 1.4), S, "metal", g * Math.atan2(1.4, D)); 
      for (let i = 0; i < 5; i++) { const yy = 0.12 + i * 0.46; k.box(0, yy, 0, W - 0.01, 0.012, D - 0.01, 0xb9a27a); for (const g of [-1, 1]) k.box(0, yy - 0.018, g * (D / 2 - 0.004), W - 0.02, 0.045, 0.008, S, "metal");
        if (!load || i === 4 && v % 2) continue;
        let u = -W / 2 + 0.06; const top = i === 4 ? 0.3 : 0.4;
        while (u < W / 2 - 0.2) { const t = r(); if (t < 0.12) { u += 0.18; continue; }
          if (t < 0.6) { const w = 0.33; if (u + w > W / 2 - 0.05) break; const ac = r() < 0.8 ? 0xe2dccb : 0xb58a5a; r(); k.box(u + w / 2, yy + 0.137, 0.03, w, 0.262, 0.4, ac); k.box(u + w / 2, yy + 0.235, 0.03, w + 0.008, 0.066, 0.412, ac); k.box(u + w / 2, yy + 0.12, 0.234, 0.13, 0.08, 0.002, 0xffffff); k.box(u + w / 2, yy + 0.13, 0.2355, 0.09, 0.008, 0.001, 0x44474b); k.box(u + w / 2, yy + 0.11, 0.2355, 0.07, 0.006, 0.001, 0x44474b); k.box(u + w / 2, yy + 0.192, 0.2345, 0.08, 0.022, 0.002, 0x2a2622); u += w + 0.02 + r() * 0.03; }
          else { const n = 4 + (r() * 4 | 0), c = [0x1f2a3a, 0x6e1f22, 0x23402e, 0x2a2c30][(r() * 4) | 0]; for (let j = 0; j < n && u < W / 2 - 0.12; j++) { k.box(u + 0.036, yy + 0.166, 0.04, 0.07, 0.318, 0.285, c); k.box(u + 0.036, yy + 0.2, 0.1835, 0.05, 0.13, 0.002, 0xf2efe6); k.box(u + 0.036, yy + 0.07, 0.1835, 0.02, 0.02, 0.002, 0x0d0e10); u += 0.074; } u += 0.04; } } }
    } };
  }
  function rackbay(box, x, y, z, fx, fz, o) { const R = rackOf(o); return !!stand(box, R.key, R.make, x, y, z, face(fx, fz), [[0, 0, 0, R.W, 2.0, R.D]]); }
  rackbay.steps = function* (seen, o) { const R = rackOf(o); yield* madeSteps({ key: seen ? R.key + "|seen" : R.key, make: R.make, seen: seen }); };
  // a smooth skin over rounded-square rings standing one on another: [y, half width, back z, front z], capped at the top
  function loft(k, L, color, kind) {
    const T = window.THREE, n = few() ? 14 : 28, P = [], U = [], I = [], sq = function (v) { return Math.sign(v) * Math.pow(Math.abs(v), 0.62); };
    for (const r of L) for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; P.push(sq(Math.cos(a)) * r[1], r[0], (r[2] + r[3]) / 2 + sq(Math.sin(a)) * (r[3] - r[2]) / 2); U.push(0, 0); }
    for (let j = 0; j + 1 < L.length; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    const t = L[L.length - 1], c = P.length / 3, o = (L.length - 1) * (n + 1); P.push(0, t[0], (t[2] + t[3]) / 2); U.push(0, 0); for (let i = 0; i < n; i++) I.push(o + i, c, o + i + 1);
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(P, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    k.push(g, color, kind);
  }
  // a close-coupled lavatory pan and cistern
  function toilet(box, x, y, z, fx, fz) {
    return !!stand(box, "toilet", function (k) {
      const T = window.THREE, W = 0xf1f2ef, sg = few() ? 14 : 26, oval = function (pts, sx, sz, zz, yy, c, kind) { const g = new T.LatheGeometry(pts.map(function (p) { return new T.Vector2(Math.max(0.0004, p[0]), p[1]); }), sg); k.push(g, c, kind || "gloss", 0, yy, zz, 0, 0, 0, sx, 1, sz); };
      oval([[0.0, 0.0], [0.115, 0], [0.12, 0.03], [0.1, 0.1], [0.11, 0.2], [0.165, 0.32], [0.18, 0.38], [0.178, 0.4], [0.148, 0.4], [0.13, 0.36], [0.085, 0.26], [0.04, 0.22], [0, 0.215]], 1, 1.28, 0.42, 0, W);
      loft(k, [[0, 0.1, 0.02, 0.3], [0.03, 0.1, 0.02, 0.305], [0.12, 0.088, 0.02, 0.315], [0.2, 0.092, 0.015, 0.3], [0.28, 0.125, 0.01, 0.255], [0.34, 0.16, 0.006, 0.225], [0.385, 0.178, 0.004, 0.205], [0.405, 0.18, 0.004, 0.2]], W, "gloss");
      oval([[0.0, 0], [0.075, 0]], 1, 1.3, 0.42, 0.262, 0xa9c6d0); oval([[0.125, 0], [0.188, 0], [0.192, 0.008], [0.186, 0.018], [0.13, 0.018], [0.125, 0.008]], 1, 1.27, 0.42, 0.402, 0xfafaf7);
      k.push((function () { const s = new T.Shape(); s.absellipse(0, 0, 0.188, 0.235, 0, Math.PI * 2); return new T.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: sg / 2 }); })(), 0xfafaf7, "gloss", 0, 0.655, 0.2, -0.1, 0, 0);
      k.pill(0, 0.58, 0.09, 0.38, 0.36, 0.165, W, "gloss", 0, 4, 0.03, 0, 0, few() ? 0 : 0.012); k.pill(0, 0.775, 0.092, 0.4, 0.19, 0.035, W, "gloss", -Math.PI / 2, 4, 0.03, 0, 0, few() ? 0 : 0.01); k.cyl(0, 0.797, 0.092, 0.024, 0.024, 0.01, 0xc8cdd2, "metal", 0, 0, 0, 14); for (const e of [-1, 1]) k.cyl(e * 0.075, 0.42, 0.21, 0.011, 0.011, 0.03, 0xc8cdd2, "metal", 0, 0, Math.PI / 2, 8);
      k.cyl(0.26, 0.62, 0.05, 0.055, 0.055, 0.1, 0xffffff, "solid", 0, 0, Math.PI / 2, sg / 2 | 0); k.cyl(0.26, 0.62, 0.05, 0.02, 0.02, 0.102, 0x9a8c72, "solid", 0, 0, Math.PI / 2, 10); k.box(0.315, 0.64, 0.03, 0.004, 0.05, 0.06, 0xc8cdd2, "metal");
    }, x, y, z, face(fx, fz), [[0, 0.33, 0, 0.4, 0.42, 0.66]]);
  }
  // a washroom counter with basins let into it, taps, a mirror in a thin frame, soap
  function vanity(box, x, y, z, fx, fz, o) {
    o = o || {}; const L = Math.round((o.len || 2.0) * 5) / 5, n = Math.max(1, Math.round(L / 0.95));
    return !!stand(box, "vanity" + L, function (k) {
      const T = window.THREE, ST = 0x3a3d42, CH = 0xd2d7db, W = 0xf4f5f2, sg = few() ? 14 : 26;
      // the top has holes where the basins are
      const s = new T.Shape(); s.moveTo(-L / 2, 0); s.lineTo(L / 2, 0); s.lineTo(L / 2, 0.55); s.lineTo(-L / 2, 0.55); for (let i = 0; i < n; i++) { const p = new T.Path(); p.absellipse(-L / 2 + (i + 0.5) * L / n, 0.3, 0.21, 0.155, 0, Math.PI * 2, true); s.holes.push(p); }
      const g = new T.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false, curveSegments: sg / 2 }); g.rotateX(Math.PI / 2); k.push(g, ST, "gloss", 0, 0.86, 0);
      k.box(0, 0.78, 0.535, L, 0.14, 0.02, ST, "gloss"); k.box(0, 0.94, 0.01, L, 0.14, 0.02, ST, "gloss"); for (const e of [-1, 1]) k.box(e * (L / 2 - 0.02), 0.6, 0.26, 0.03, 0.5, 0.5, 0x23262a);
      for (let i = 0; i < n; i++) { const u = -L / 2 + (i + 0.5) * L / n;
        const b = new T.LatheGeometry([[0, -0.13], [0.06, -0.128], [0.15, -0.09], [0.2, -0.02], [0.214, 0], [0.224, 0.006], [0.228, 0]].map(function (p) { return new T.Vector2(Math.max(p[0], 0.0004), p[1]); }), sg); k.push(b, W, "gloss", u, 0.861, 0.3, 0, 0, 0, 1, 1, 0.74); const b2 = new T.LatheGeometry([[0.208, 0], [0.16, -0.09], [0.07, -0.145], [0.0004, -0.15]].map(function (p) { return new T.Vector2(p[0], p[1]); }), sg); k.push(b2, 0xdfe1dd, "gloss", u, 0.85, 0.3, 0, 0, 0, 1, 1, 0.74);
        k.cyl(u, 0.734, 0.3, 0.02, 0.02, 0.004, CH, "metal", 0, 0, 0, 12); k.cyl(u, 0.62, 0.3, 0.018, 0.018, 0.2, CH, "metal", 0, 0, 0, 10); k.tube([[u, 0.52, 0.3], [u, 0.47, 0.27], [u, 0.5, 0.2], [u, 0.52, 0.02]], 0.016, CH, "metal", 10, 8);
        k.cyl(u, 0.92, 0.09, 0.016, 0.02, 0.12, CH, "metal", 0, 0, 0, 12); k.tube([[u, 0.96, 0.09], [u, 1.0, 0.11], [u, 1.0, 0.17], [u, 0.965, 0.205]], 0.011, CH, "metal", 10, 8); k.box(u, 0.992, 0.07, 0.018, 0.008, 0.07, CH, "metal", -0.35);
        k.cyl(u + 0.3, 0.915, 0.12, 0.028, 0.032, 0.11, 0xe8efe8, "gloss", 0, 0, 0, 12); k.cyl(u + 0.3, 0.985, 0.12, 0.006, 0.006, 0.035, CH, "metal", 0, 0, 0, 8); k.box(u + 0.3, 1.004, 0.135, 0.014, 0.008, 0.05, CH, "metal"); }
      k.box(0, 1.55, 0.008, L - 0.02, 0.92, 0.012, 0x2a2e33); { const M = new T.PlaneGeometry(L - 0.05, 0.89, 1, 10), Y = M.attributes.position, c = [], lo = new T.Color(0x8a999f), hi = new T.Color(0xe6edf0), q = new T.Color(); for (let i = 0; i < Y.count; i++) { const v = Y.getY(i) / 0.89 + 0.5; q.lerpColors(lo, hi, v * v * (3 - 2 * v)); c.push(q.r, q.g, q.b); } M.setAttribute("color", new T.Float32BufferAttribute(c, 3)); k.push(M, 0xffffff, "metal", 0, 1.55, 0.0155); }
      for (const e of [-1, 1]) { k.box(0, 1.55 + e * 0.452, 0.014, L - 0.01, 0.018, 0.026, CH, "metal"); k.box(e * (L / 2 - 0.014), 1.55, 0.014, 0.018, 0.92, 0.026, CH, "metal"); }
      k.box(0, 2.06, 0.05, L * 0.7, 0.05, 0.07, 0xf2f3f0, "gloss"); k.box(0, 2.033, 0.05, L * 0.68, 0.004, 0.05, 0xfffaf0, "glow");
    }, x, y, z, face(fx, fz), [[0, 0.28, 0, L, 0.88, 0.56]]);
  }
  // a stall front in a washroom: the pilasters, the door on its hinges, the lock
  // that reads green, a coat of laminate; origin the middle of the opening
  function stall(box, x, y, z, fx, fz, o) {
    o = o || {}; const W = Math.round((o.w || 1.0) * 20) / 20, C = o.color != null ? o.color : 0x7e96a3;
    return !!stand(box, "stall" + W + "|" + C, function (k) {
      const dw = Math.min(0.68, W - 0.2), pw = (W - dw) / 2 - 0.004, CH = 0xc8cdd2;
      for (const e of [-1, 1]) { k.box(e * (dw / 2 + 0.004 + pw / 2), 1.08, 0, pw, 1.86, 0.024, C, "gloss"); k.cyl(e * (dw / 2 + 0.004 + pw / 2), 0.075, 0, 0.014, 0.014, 0.15, CH, "metal", 0, 0, 0, 8); k.cyl(e * (dw / 2 + 0.004 + pw / 2), 0.008, 0, 0.03, 0.03, 0.016, CH, "metal", 0, 0, 0, 12); }
      k.box(0, 1.08, 0.002, dw, 1.82, 0.022, C, "gloss"); k.box(0, 2.03, 0, W, 0.045, 0.034, CH, "metal"); for (const h of [0.4, 1.76]) k.cyl(-dw / 2 - 0.002, h, 0.016, 0.009, 0.009, 0.11, CH, "metal", 0, 0, 0, 10);
      k.cyl(dw / 2 - 0.06, 1.02, 0.018, 0.026, 0.026, 0.012, CH, "metal", Math.PI / 2, 0, 0, 16); k.box(dw / 2 - 0.06, 1.02, 0.0245, 0.032, 0.012, 0.002, 0x2f9a55); k.tube([[dw / 2 - 0.06, 0.9, 0.012], [dw / 2 - 0.06, 0.9, 0.045], [dw / 2 - 0.06, 0.76, 0.045], [dw / 2 - 0.06, 0.76, 0.012]], 0.006, CH, "metal", 10, 6);
    }, x, y, z, face(fx, fz), [[0, 0, 0.1, W, 1.9, 0.04]]);
  }
  /* a staff kitchen `len` long: base units with their doors, a worktop with a
     sink let in and a swan-neck tap, wall units with a light under them, a kettle,
     a coffee machine, a microwave, mugs; a tall fridge at its left end */
  function pantry(box, x, y, z, fx, fz, o) {
    o = o || {}; const L = Math.max(1.6, Math.round((o.len || 3) * 5) / 5), C = o.color != null ? o.color : 0xdfe2df;
    return !!stand(box, "pantry" + L + "|" + C, function (k) {
      const T = window.THREE, TOP = 0x4a4d50, CH = 0xc8cdd2, DK = 0x15181c, sg = few() ? 10 : 18, fr = -L / 2 + 0.35, x0 = -L / 2 + 0.72, run = L / 2 - x0, xm = (x0 + L / 2) / 2, n = Math.max(1, Math.round(run / 0.55)), w = run / n, soft = few() ? 0 : 0.003;
      k.box(xm, 0.05, 0.26, run, 0.1, 0.5, DK); k.box(xm, 0.47, 0.28, run, 0.76, 0.56, C);
      for (let i = 0; i < n; i++) { const u = x0 + (i + 0.5) * w; if (i === n - 1) for (let j = 0; j < 3; j++) { k.pill(u, 0.23 + j * 0.25, 0.572, w - 0.008, 0.24, 0.02, C, "gloss", 0, 1, 0.004, 0, 0, soft); k.cyl(u, 0.31 + j * 0.25, 0.6, 0.006, 0.006, 0.18, CH, "metal", 0, 0, Math.PI / 2, 8); } else { k.pill(u, 0.48, 0.572, w - 0.008, 0.74, 0.02, C, "gloss", 0, 1, 0.004, 0, 0, soft); k.cyl(u + (i % 2 ? -1 : 1) * (w / 2 - 0.05), 0.72, 0.6, 0.006, 0.006, 0.16, CH, "metal", 0, 0, 0, 8); } }
      const su = x0 + run * 0.32, s = new T.Shape(); s.moveTo(x0 - 0.0, 0); s.lineTo(L / 2, 0); s.lineTo(L / 2, 0.61); s.lineTo(x0, 0.61); const hole = new T.Path(); hole.moveTo(su - 0.2, 0.14); hole.lineTo(su - 0.2, 0.48); hole.lineTo(su + 0.2, 0.48); hole.lineTo(su + 0.2, 0.14); hole.closePath(); s.holes.push(hole); const g = new T.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }); g.rotateX(Math.PI / 2); k.push(g, TOP, "gloss", 0, 0.9, 0);
      k.box(su, 0.72, 0.31, 0.4, 0.006, 0.34, 0xaab1b7, "metal"); for (const e of [-1, 1]) { k.box(su + e * 0.2, 0.81, 0.31, 0.005, 0.19, 0.34, 0xb8bfc4, "metal"); k.box(su, 0.81, 0.31 + e * 0.17, 0.4, 0.19, 0.005, 0xb8bfc4, "metal"); } k.cyl(su, 0.7245, 0.31, 0.03, 0.03, 0.004, 0x6a7076, "metal", 0, 0, 0, 14);
      for (const e of [-1, 1]) { k.box(su + e * 0.21, 0.902, 0.31, 0.024, 0.005, 0.39, 0xc4cacf, "metal"); k.box(su, 0.902, 0.31 + e * 0.183, 0.44, 0.005, 0.024, 0xc4cacf, "metal"); } k.box(su + 0.42, 0.902, 0.31, 0.38, 0.005, 0.39, 0xc4cacf, "metal"); for (let i = 0; i < 6; i++) k.box(su + 0.27 + i * 0.06, 0.906, 0.31, 0.008, 0.005, 0.33, 0xdde2e5, "metal");
      k.cyl(su, 0.93, 0.09, 0.018, 0.022, 0.06, CH, "metal", 0, 0, 0, 12); k.tube([[su, 0.95, 0.09], [su, 1.15, 0.09], [su, 1.22, 0.15], [su, 1.18, 0.23], [su, 1.1, 0.245]], 0.011, CH, "metal", few() ? 10 : 18, 8); k.box(su + 0.05, 0.965, 0.09, 0.07, 0.01, 0.012, CH, "metal", 0, 0, 0.3);
      // the wall behind, the wall units, the light under them
      k.box(xm, 1.17, 0.006, run, 0.54, 0.012, 0xf4f4ef, "gloss"); for (let r = 1; r < 4; r++) k.box(xm, 0.9 + r * 0.135, 0.0125, run, 0.004, 0.002, 0xc6c8c2); for (let i = 1; i < run / 0.2; i++) k.box(x0 + i * 0.2, 1.17, 0.0125, 0.004, 0.54, 0.002, 0xc6c8c2);
      k.box(xm, 1.78, 0.165, run, 0.68, 0.33, C); for (let i = 0; i < n; i++) { const u = x0 + (i + 0.5) * w; k.pill(u, 1.78, 0.34, w - 0.008, 0.67, 0.02, C, "gloss", 0, 1, 0.004, 0, 0, soft); k.cyl(u + (i % 2 ? -1 : 1) * (w / 2 - 0.05), 1.56, 0.366, 0.006, 0.006, 0.12, CH, "metal", 0, 0, 0, 8); } k.box(xm, 1.434, 0.25, run - 0.2, 0.008, 0.03, 0xfff3dc, "glow");
      // the microwave at the drawers' end, the coffee machine, the kettle, mugs
      const mu = L / 2 - 0.33; if (run > 1.4) { k.pill(mu, 1.045, 0.22, 0.48, 0.28, 0.36, 0x23272b, "gloss", 0, 2, 0.012); k.box(mu - 0.06, 1.05, 0.402, 0.32, 0.22, 0.004, 0x07090b, "gloss"); k.box(mu + 0.105, 1.05, 0.412, 0.014, 0.2, 0.02, CH, "metal"); k.box(mu + 0.18, 1.12, 0.403, 0.08, 0.03, 0.003, glowOf(0x46e08a), "glow"); for (let i = 0; i < 9; i++) k.box(mu + 0.155 + (i % 3) * 0.025, 1.07 - ((i / 3) | 0) * 0.026, 0.403, 0.018, 0.018, 0.004, 0x8d959c, "metal"); }
      const cu = su + 0.85; if (cu < mu - 0.42) { k.box(cu, 0.92, 0.2, 0.2, 0.04, 0.3, DK, "gloss"); k.box(cu, 1.06, 0.1, 0.2, 0.3, 0.1, DK, "gloss"); k.box(cu, 1.2, 0.2, 0.2, 0.09, 0.28, DK, "gloss"); k.lathe(cu, 0.942, 0.23, [[0, 0], [0.06, 0], [0.072, 0.05], [0.066, 0.11], [0.05, 0.135], [0.052, 0.145]], 0x2a1710, "gloss", sg); k.torus(cu + 0.075, 1.01, 0.23, 0.035, 0.006, DK, "gloss", 0, 0, 0, null, 12); k.box(cu, 1.21, 0.342, 0.05, 0.016, 0.003, glowOf(0xff7a2a), "glow"); }
      const ku = x0 + 0.13; k.lathe(ku, 0.9, 0.3, [[0, 0], [0.075, 0], [0.078, 0.02], [0.066, 0.17], [0.05, 0.2], [0.012, 0.212], [0.012, 0.226], [0, 0.23]], CH, "metal", sg); k.tube([[ku - 0.06, 1.08, 0.3], [ku - 0.125, 1.06, 0.3], [ku - 0.125, 0.95, 0.3], [ku - 0.07, 0.93, 0.3]], 0.009, DK, "gloss", 10, 7); k.box(ku + 0.07, 1.06, 0.3, 0.04, 0.014, 0.025, CH, "metal", 0, 0, 0.6);
      for (let i = 0; i < 3; i++) { const u = su + 0.32 + i * 0.1; k.cyl(u, 0.955, 0.36, 0.034, 0.03, 0.085, [0xe8e4da, 0x2f5f8a, 0xb0392c][i], "gloss", 0, 0, 0, sg); k.torus(u + 0.03, 0.955, 0.385, 0.02, 0.005, [0xe8e4da, 0x2f5f8a, 0xb0392c][i], "gloss", 0, -0.7, 0, null, 10); }
      // the fridge: two doors, long handles, a note under a magnet
      const S = 0xc4cacf; k.box(fr, 0.93, 0.31, 0.68, 1.82, 0.62, S, "metal"); for (const q of [[1.33, 0.99], [0.42, 0.79]]) { k.pill(fr, q[0], 0.64, 0.675, q[1], 0.05, S, "metal", 0, 3, 0.02, 0, 0, few() ? 0 : 0.008); } k.cyl(fr + 0.27, 1.16, 0.695, 0.009, 0.009, 0.5, 0x9aa1a7, "metal", 0, 0, 0, 10); k.cyl(fr + 0.27, 0.62, 0.695, 0.009, 0.009, 0.3, 0x9aa1a7, "metal", 0, 0, 0, 10); for (const h of [0.94, 1.38, 0.49, 0.75]) k.cyl(fr + 0.27, h, 0.68, 0.006, 0.006, 0.035, 0x9aa1a7, "metal", Math.PI / 2, 0, 0, 8);
      k.box(fr - 0.1, 1.45, 0.667, 0.15, 0.2, 0.002, 0xf6f3e8, "solid", 0, 0, 0.04); for (let i = 0; i < 5; i++) k.box(fr - 0.1, 1.51 - i * 0.026, 0.6685, 0.1, 0.005, 0.001, 0x4a4d52); k.cyl(fr - 0.1, 1.54, 0.67, 0.013, 0.013, 0.008, 0xc22f24, "gloss", Math.PI / 2, 0, 0, 12);
    }, x, y, z, face(fx, fz), [[0.36, 0.3, 0, L - 0.72, 0.9, 0.6], [-L / 2 + 0.35, 0.33, 0, 0.7, 1.84, 0.66]]);
  }
  // the server room's cooling unit: grille over, filter door under, its panel
  function chiller(box, x, y, z, fx, fz) {
    return !!stand(box, "chiller", function (k) {
      const C = 0xc9ced2, DK = 0x1b1e22; k.box(0, 0.05, 0.4, 1.36, 0.1, 0.74, DK); k.box(0, 1.02, 0.4, 1.4, 1.84, 0.78, C, "gloss");
      for (const e of [-1, 1]) { k.pill(e * 0.35, 0.66, 0.795, 0.68, 1.08, 0.02, C, "gloss", 0, 1, 0.006, 0, 0, 0.003); for (let i = 0; i < 16; i++) k.box(e * 0.35, 0.24 + i * 0.045, 0.808, 0.5, 0.02, 0.012, 0x7f878e, "metal", 0.6); k.box(e * 0.06, 0.98, 0.812, 0.02, 0.12, 0.02, DK, "gloss"); }
      k.box(0, 1.57, 0.795, 1.28, 0.62, 0.012, 0x15181c); for (let i = 0; i < 22; i++) k.box(-0.6 + i * 0.0571, 1.57, 0.806, 0.012, 0.6, 0.02, 0x9aa1a7, "metal", 0, 0.5); k.box(0.46, 1.26, 0.809, 0.3, 0.0, 0.01, DK);
      k.pill(0.42, 1.6, 0.822, 0.3, 0.2, 0.02, DK, "gloss", 0, 2, 0.012); k.box(0.42, 1.62, 0.834, 0.25, 0.125, 0.003, "net", CBZ.screens ? "screen" : "glow"); for (let i = 0; i < 4; i++) k.cyl(0.33 + i * 0.06, 1.525, 0.834, 0.01, 0.01, 0.006, i === 3 ? 0xc22f24 : 0x9aa1a7, "metal", Math.PI / 2, 0, 0, 10);
    }, x, y, z, face(fx, fz), [[0, 0.4, 0, 1.4, 1.94, 0.8]]);
  }
  // one cubicle of switchgear 0.8 wide: a gasketed door, its handle, meters, lamps, the warning
  function switchgear(box, x, y, z, fx, fz, o) {
    o = o || {}; const v = (o.v || 0) % 3;
    return !!stand(box, "switchgear" + v, function (k) {
      const C = 0x9aa39f, DK = 0x1b1e22, sg = few() ? 12 : 20; k.box(0, 0.05, 0.2, 0.78, 0.1, 0.38, DK); k.box(0, 1.05, 0.2, 0.8, 1.9, 0.4, C, "gloss"); k.pill(0, 1.05, 0.408, 0.74, 1.82, 0.018, C, "gloss", 0, 2, 0.012, 0, 0, 0.003); for (const h of [0.35, 1.75]) k.cyl(-0.375, h, 0.412, 0.01, 0.01, 0.1, 0x5a6066, "metal", 0, 0, 0, 8);
      for (let i = 0; i < (v ? 2 : 3); i++) { const u = v ? -0.14 + i * 0.28 : -0.22 + i * 0.22; k.pill(u, 1.62, 0.424, 0.18, 0.18, 0.02, DK, "gloss", 0, 2, 0.012); k.box(u, 1.625, 0.4355, 0.15, 0.13, 0.002, 0xf6f5ee); k.box(u + 0.018, 1.62, 0.4375, 0.004, 0.085, 0.001, 0xb0261c, "solid", 0, 0, -0.5 + i * 0.35); for (let j = 0; j < 5; j++) k.box(u - 0.05 + j * 0.025, 1.665 - Math.abs(j - 2) * 0.006, 0.437, 0.003, 0.014, 0.001, 0x23262a); }
      for (let i = 0; i < 4; i++) { const u = -0.21 + i * 0.14, c = [0x3ae06a, 0xff5038, 0xffb63a, 0x3ae06a][i]; k.cyl(u, 1.38, 0.424, 0.02, 0.02, 0.016, 0xc8cdd2, "metal", Math.PI / 2, 0, 0, sg); k.push(new window.THREE.SphereGeometry(0.015, 10, 6), i === 1 ? 0x5a1a14 : glowOf(c), i === 1 ? "gloss" : "glow", u, 1.38, 0.432); }
      if (v === 1) { k.cyl(0, 1.08, 0.424, 0.05, 0.055, 0.02, 0xe8c22a, "gloss", Math.PI / 2, 0, 0, sg); k.lathe(0, 1.08, 0.434, [[0, 0.03], [0.034, 0.028], [0.038, 0.016], [0.02, 0]], 0xc8261c, "gloss", sg, Math.PI / 2); } else { k.cyl(0, 1.08, 0.426, 0.045, 0.045, 0.024, DK, "gloss", Math.PI / 2, 0, 0, sg); k.box(0, 1.08, 0.446, 0.024, 0.11, 0.024, 0xc8261c, "gloss", 0, 0, v ? 0.8 : 0); }
      k.push((function () { const T = window.THREE, s = new T.Shape(); s.moveTo(-0.085, -0.05); s.lineTo(0.085, -0.05); s.lineTo(0, 0.098); return new T.ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: false }); })(), 0xf0c020, "solid", 0, 0.72, 0.418); k.push((function () { const T = window.THREE, s = new T.Shape(); [[0.012, 0.062], [-0.022, 0.0], [0.002, 0.004], [-0.012, -0.038], [0.024, 0.018], [0.0, 0.014]].forEach(function (p, i) { if (i) s.lineTo(p[0], p[1]); else s.moveTo(p[0], p[1]); }); return new T.ExtrudeGeometry(s, { depth: 0.001, bevelEnabled: false }); })(), 0x141414, "solid", 0, 0.72, 0.4205);
      k.box(0.31, 1.05, 0.424, 0.05, 0.2, 0.012, 0x5a6066, "metal"); k.box(0.31, 1.06, 0.444, 0.026, 0.14, 0.02, DK, "gloss"); for (let i = 0; i < 6; i++) k.box(0, 0.25 + i * 0.03, 0.419, 0.36, 0.01, 0.004, 0x4a5056);
    }, x, y, z, face(fx, fz), [[0, 0.2, 0, 0.8, 2.0, 0.4]]);
  }
  // an air handler `len` along z, its middle at the origin: insulated panels in an
  // aluminium frame, door handles, a motor cowl, a gauge, the drain, lagged pipes
  function airhandler(box, x, y, z, fx, fz, o) {
    o = o || {}; const L = Math.round((o.len || 2.4) * 5) / 5;
    return !!stand(box, "ahu" + L, function (k) {
      const C = 0xbcc3c7, AL = 0xdadfe2, DK = 0x1b1e22, n = Math.max(2, Math.round(L / 0.8)), w = L / n, sg = few() ? 10 : 18;
      for (const e of [-1, 1]) k.box(e * 0.52, 0.07, 0, 0.12, 0.14, L, 0x5a6066, "metal"); k.box(0, 1.0, 0, 1.24, 1.68, L - 0.04, C);
      for (const e of [-1, 1]) { for (let i = 0; i <= n; i++) k.box(e * 0.625, 1.0, -L / 2 + i * w, 0.05, 1.78, 0.05, AL, "metal"); for (const h of [0.15, 1.86]) k.box(e * 0.625, h, 0, 0.05, 0.05, L, AL, "metal");
        for (let i = 0; i < n; i++) { const v = -L / 2 + (i + 0.5) * w; k.box(e * 0.628, 1.0, v, 0.02, 1.64, w - 0.07, C, "gloss"); for (const h of [0.6, 1.4]) { k.cyl(e * 0.645, h, v + w / 2 - 0.1, 0.024, 0.024, 0.02, DK, "gloss", 0, 0, Math.PI / 2, 12); k.box(e * 0.66, h - 0.03, v + w / 2 - 0.1, 0.012, 0.1, 0.022, DK, "gloss"); } if (i === 1) { k.box(e * 0.642, 1.35, v, 0.008, 0.2, 0.28, 0xf0ede2); k.box(e * 0.647, 1.4, v, 0.002, 0.03, 0.2, 0x1f4f8f); } } }
      k.cyl(0.67, 0.95, -L / 2 + 0.3, 0.05, 0.05, 0.03, AL, "metal", 0, 0, Math.PI / 2, sg); k.cyl(0.687, 0.95, -L / 2 + 0.3, 0.043, 0.043, 0.004, 0xffffff, "solid", 0, 0, Math.PI / 2, sg); k.box(0.69, 0.96, -L / 2 + 0.3, 0.002, 0.035, 0.004, 0xb0261c, "solid", 0.6);
      // flow and return come up out of the floor into the blank end, a flange on the casing, a collar on the floor, a valve on each
      for (const e of [-1, 1]) {
        const u = e * 0.24, h = e > 0 ? 1.05 : 0.62, z0 = -L / 2 + 0.02, zp = z0 - 0.24, PC = e > 0 ? 0xb0392c : 0x2f5f9a;
        k.cyl(u, h, z0 - 0.012, 0.095, 0.095, 0.024, AL, "metal", Math.PI / 2, 0, 0, sg); for (let i = 0; i < 6; i++) k.cyl(u + Math.cos(i * 1.047) * 0.078, h + Math.sin(i * 1.047) * 0.078, z0 - 0.028, 0.009, 0.009, 0.01, 0x5a6066, "metal", Math.PI / 2, 0, 0, 6);
        k.tube([[u, h, z0], [u, h, z0 - 0.1], [u, h - 0.02, z0 - 0.18], [u, h - 0.09, zp], [u, h - 0.2, zp], [u, 0, zp]], 0.052, PC, "gloss", few() ? 14 : 26, sg);
        k.lathe(u, 0, zp, [[0.1, 0], [0.1, 0.012], [0.075, 0.03], [0.055, 0.032]], AL, "metal", sg);
        k.cyl(u, 0.32, zp, 0.07, 0.07, 0.1, 0xc9a24a, "metal", 0, 0, 0, sg); k.cyl(u, 0.32, zp - 0.09, 0.012, 0.012, 0.1, 0xc9a24a, "metal", Math.PI / 2, 0, 0, 8); k.torus(u, 0.32, zp - 0.14, 0.06, 0.009, 0x1b1e22, "gloss", 0, 0, 0, null, sg); for (const q of [0, 1]) k.box(u, 0.32, zp - 0.14, 0.12, 0.012, 0.01, 0x1b1e22, "gloss", 0, 0, q * Math.PI / 2);
      }
      k.box(0, 1.95, 0, 0.7, 0.18, 0.6, AL, "metal"); k.box(0, 2.05, 0, 0.8, 0.03, 0.7, AL, "metal"); k.box(0, 1.0, L / 2 + 0.0, 0.9, 1.2, 0.02, DK); for (let i = 0; i < 14; i++) k.box(0, 0.45 + i * 0.085, L / 2 + 0.02, 0.88, 0.05, 0.012, AL, "metal", 0.6);
    }, x, y, z, face(fx, fz), [[0, 0, 0, 1.3, 1.9, L]]);
  }
  // a fume cupboard 1.2 wide standing on the bench at `y`: its glass sash half up, a flask on a stand in it
  function fumehood(box, x, y, z, fx, fz) {
    return !!stand(box, "fume", function (k) {
      const C = 0xe4e7e6, DK = 0x1b1e22, CH = 0xc8cdd2, sg = few() ? 10 : 18; k.box(0, 0.02, 0.36, 1.2, 0.04, 0.7, 0x3a3d42, "gloss"); k.box(0, 0.7, 0.02, 1.2, 1.36, 0.03, C, "gloss"); for (const e of [-1, 1]) k.box(e * 0.575, 0.7, 0.36, 0.05, 1.36, 0.7, C, "gloss"); k.box(0, 1.18, 0.36, 1.2, 0.4, 0.7, C, "gloss"); k.box(0, 0.7, 0.045, 1.1, 1.2, 0.01, 0xbfd0d4);
      k.box(0, 0.78, 0.69, 1.08, 0.46, 0.008, 0, "glass"); k.box(0, 0.545, 0.7, 1.1, 0.026, 0.03, CH, "metal"); for (const e of [-1, 1]) k.box(e * 0.54, 0.78, 0.7, 0.02, 0.48, 0.02, CH, "metal"); k.box(0, 0.972, 0.3, 0.8, 0.01, 0.08, 0xf6fbff, "glow");
      k.pill(0.36, 1.18, 0.716, 0.3, 0.16, 0.012, DK, "gloss", 0, 2, 0.01); k.box(0.31, 1.2, 0.724, 0.12, 0.05, 0.003, glowOf(0x46e08a), "glow"); for (let i = 0; i < 3; i++) k.cyl(0.42 + i * 0.03, 1.2, 0.724, 0.009, 0.009, 0.006, [0x2f9a55, 0xc22f24, 0xe8c22a][i], "gloss", Math.PI / 2, 0, 0, 10); for (const e of [-1, 1]) k.cyl(e * 0.58, 0.3, 0.725, 0.016, 0.016, 0.03, e > 0 ? 0xe8c22a : 0x2f8f4f, "gloss", Math.PI / 2, 0, 0, 10);
      k.box(-0.2, 0.05, 0.34, 0.2, 0.02, 0.14, 0x5a6066, "metal"); k.cyl(-0.27, 0.34, 0.34, 0.006, 0.006, 0.58, CH, "metal", 0, 0, 0, 8); k.box(-0.23, 0.42, 0.34, 0.1, 0.01, 0.01, CH, "metal"); k.lathe(-0.17, 0.2, 0.34, [[0, 0], [0.04, 0.008], [0.062, 0.045], [0.055, 0.085], [0.02, 0.12], [0.016, 0.2], [0.02, 0.205]], 0x9fcf5a, "gloss", sg); k.lathe(0.15, 0.04, 0.3, [[0, 0], [0.07, 0], [0.072, 0.01], [0.02, 0.12], [0.018, 0.17], [0.022, 0.175]], 0x4a9ad0, "gloss", sg); k.cyl(0.32, 0.09, 0.4, 0.04, 0.04, 0.1, 0xe8a03a, "gloss", 0, 0, 0, sg); k.box(-0.17, 0.12, 0.34, 0.1, 0.1, 0.1, DK, "gloss");
      k.cyl(0, 1.48, 0.36, 0.13, 0.13, 0.22, CH, "metal", 0, 0, 0, sg);
    }, x, y, z, face(fx, fz), [[0, 0.36, 0, 1.2, 1.38, 0.7]]);
  }
  // a stereo microscope, the eyepieces toward +z, standing on the bench at `y`
  function microscope(box, x, y, z, fx, fz) {
    return !!stand(box, "microscope", function (k) {
      const W = 0xe8eae8, DK = 0x1b1e22, CH = 0xc8cdd2, sg = few() ? 10 : 18; k.pill(0, 0.02, 0, 0.19, 0.27, 0.04, W, "gloss", -Math.PI / 2, 3, 0.04, 0, 0, 0.006); k.prof([[-0.12, 0.04], [-0.05, 0.04], [-0.065, 0.2], [-0.02, 0.3], [0.03, 0.33], [0.03, 0.37], [-0.07, 0.36], [-0.12, 0.24]], -0.032, 0.032, W, "gloss", 0.005);
      k.box(0, 0.145, 0.02, 0.15, 0.014, 0.14, DK, "gloss"); k.box(0, 0.1545, 0.02, 0.075, 0.003, 0.025, 0xcfe6f0, "gloss"); k.cyl(0, 0.115, 0.02, 0.022, 0.03, 0.045, DK, "gloss", 0, 0, 0, sg); k.cyl(0, 0.055, 0.02, 0.028, 0.034, 0.03, DK, "gloss", 0, 0, 0, sg); k.cyl(0, 0.0725, 0.02, 0.018, 0.018, 0.004, 0xfff6d8, "glow", 0, 0, 0, sg);
      k.cyl(0, 0.285, 0.025, 0.036, 0.03, 0.03, DK, "metal", 0.2, 0, 0, sg); for (const e of [-1, 0, 1]) k.cyl(e * 0.018, 0.235, 0.028 + (e ? -0.004 : 0.012), 0.009, 0.007, 0.06, CH, "metal", 0.1, 0, e * 0.25, 10); k.pill(0, 0.375, 0.02, 0.1, 0.1, 0.07, W, "gloss", -Math.PI / 2 + 0.5, 3, 0.02);
      for (const e of [-1, 1]) { k.cyl(e * 0.031, 0.428, 0.07, 0.015, 0.015, 0.08, W, "gloss", 0.75, 0, 0, sg); k.cyl(e * 0.031, 0.462, 0.102, 0.019, 0.016, 0.025, DK, "gloss", 0.75, 0, 0, sg); k.cyl(e * 0.055, 0.11, -0.07, 0.026, 0.026, 0.022, DK, "gloss", 0, 0, Math.PI / 2, sg); k.cyl(e * 0.068, 0.11, -0.07, 0.012, 0.012, 0.016, CH, "metal", 0, 0, Math.PI / 2, 12); }
    }, x, y, z, face(fx, fz), null);
  }
  // what stands on a laboratory island: a rack of tubes, flasks, a centrifuge, a burette
  function glassware(box, x, y, z, fx, fz) {
    return !!stand(box, "glassware", function (k) {
      const DK = 0x1b1e22, CH = 0xc8cdd2, sg = few() ? 10 : 18; k.box(-0.32, 0.03, 0, 0.26, 0.012, 0.09, 0xe8eae8, "gloss"); k.box(-0.32, 0.09, 0, 0.26, 0.012, 0.09, 0xe8eae8, "gloss"); for (const e of [-1, 1]) k.box(-0.32 + e * 0.125, 0.055, 0, 0.012, 0.11, 0.09, 0xe8eae8, "gloss"); for (let i = 0; i < 10; i++) { const u = -0.43 + (i % 5) * 0.055, v = i < 5 ? -0.02 : 0.02; k.cyl(u, 0.09, v, 0.009, 0.009, 0.13, 0xd6e8ee, "gloss", 0, 0, 0, 8); k.cyl(u, 0.06, v, 0.0093, 0.0093, 0.06, [0xc22f24, 0x4a9ad0, 0xe8a03a, 0x6aaf4a][i % 4], "gloss", 0, 0, 0, 8); }
      k.lathe(-0.02, 0, 0.03, [[0, 0], [0.062, 0], [0.066, 0.01], [0.02, 0.12], [0.017, 0.16], [0.021, 0.166]], 0x4a9ad0, "gloss", sg); k.lathe(0.1, 0, -0.06, [[0, 0], [0.05, 0], [0.052, 0.09], [0.054, 0.1], [0.049, 0.1], [0.047, 0.05], [0, 0.05]], 0xe8c85a, "gloss", sg); k.lathe(0.12, 0, 0.09, [[0, 0], [0.036, 0], [0.038, 0.075], [0.04, 0.08], [0.035, 0.08], [0.034, 0.03], [0, 0.03]], 0xd6e8ee, "gloss", sg);
      k.pill(0.36, 0.09, 0, 0.27, 0.3, 0.18, 0xe4e7e6, "gloss", -Math.PI / 2, 4, 0.05, 0, 0, 0.012); k.cyl(0.36, 0.19, -0.025, 0.1, 0.11, 0.03, 0x9fb4be, "gloss", 0, 0, 0, sg); k.cyl(0.36, 0.208, -0.025, 0.02, 0.02, 0.01, DK, "gloss", 0, 0, 0, 12); k.box(0.36, 0.1, 0.1525, 0.12, 0.05, 0.004, 0x07090b, "gloss"); k.box(0.35, 0.1, 0.155, 0.07, 0.02, 0.002, glowOf(0x46e08a), "glow"); k.cyl(0.445, 0.1, 0.156, 0.014, 0.014, 0.012, DK, "gloss", Math.PI / 2, 0, 0, 12);
      k.box(-0.12, 0.006, -0.14, 0.13, 0.012, 0.1, 0x5a6066, "metal"); k.cyl(-0.16, 0.28, -0.14, 0.005, 0.005, 0.55, CH, "metal", 0, 0, 0, 8); k.cyl(-0.1, 0.36, -0.14, 0.007, 0.007, 0.36, 0xd6e8ee, "gloss", 0, 0, 0, 10); k.box(-0.13, 0.42, -0.14, 0.07, 0.01, 0.014, CH, "metal"); k.cyl(-0.1, 0.175, -0.14, 0.003, 0.002, 0.03, 0xd6e8ee, "gloss", 0, 0, 0, 6);
    }, x, y, z, face(fx, fz), null);
  }
  // a shipping crate `s` on a side: boards, battens, a diagonal, nails, a stencil
  function crate(box, x, y, z, fx, fz, o) {
    const s = Math.round(((o && o.size) || 0.8) * 10) / 10;
    return !!stand(box, "crate" + s, function (k) {
      const W = [0xa47c4c, 0x9a7244, 0xad8656], B = 0x8a6436, n = 5, h = s / n, t = 0.02; k.box(0, s / 2, 0, s - 0.06, s - 0.03, s - 0.06, 0x3a2a1a);
      for (let i = 0; i < n; i++) { const yy = (i + 0.5) * h; for (const e of [-1, 1]) { k.box(0, yy, e * (s / 2 - 0.03), s - 0.02, h - 0.008, t, W[(i + (e > 0 ? 1 : 0)) % 3]); k.box(e * (s / 2 - 0.03), yy, 0, t, h - 0.008, s - 0.02, W[(i + 1 + (e > 0 ? 1 : 0)) % 3]); } k.box(-s / 2 + (i + 0.5) * h, s - 0.01, 0, h - 0.008, t, s - 0.02, W[(i * 2) % 3]); }
      const D = Math.hypot(s - 0.16, s - 0.16), a = Math.PI / 4; for (const e of [-1, 1]) { for (const q of [-1, 1]) { k.box(q * (s / 2 - 0.045), s / 2, e * (s / 2 - 0.01), 0.07, s, t, B); k.box(0, s / 2 + q * (s / 2 - 0.035), e * (s / 2 - 0.01), s - 0.16, 0.07, t, B); k.box(e * (s / 2 - 0.01), s / 2, q * (s / 2 - 0.045), t, s, 0.07, B); k.box(e * (s / 2 - 0.01), s / 2 + q * (s / 2 - 0.035), 0, t, 0.07, s - 0.16, B); for (const p of [-1, 1]) k.cyl(q * (s / 2 - 0.045), s / 2 + p * (s / 2 - 0.035), e * (s / 2 + 0.001), 0.006, 0.006, 0.003, 0x5a5a5a, "metal", Math.PI / 2, 0, 0, 6); } k.box(0, s / 2, e * (s / 2 - 0.013), D - 0.06, 0.06, t * 0.8, B, "solid", 0, 0, a); }
    }, x, y, z, face(fx, fz), [[0, 0, 0, s, s, s]]);
  }
  // a hard hall bench: slats on cast legs... an upholstered one 1.6 along x, its frame steel
  function settle(box, x, y, z, fx, fz, o) {
    o = o || {}; const L = o.len || 1.6, C = o.pad != null ? o.pad : 0x39424c;
    return !!stand(box, "settle" + L + "|" + C, function (k) {
      const S = 0xaab1b7; k.pill(0, 0.415, 0, L, 0.46, 0.09, C, "gloss", -Math.PI / 2, 3, 0.04, 0, 0, few() ? 0 : 0.02); for (const e of [-1, 0, 1]) k.box(e * L / 3.02, 0.4615, 0, 0.004, 0.002, 0.42, 0x20262c); k.box(0, 0.355, 0, L - 0.12, 0.03, 0.36, S, "metal");
      for (const e of [-1, 1]) { const u = e * (L / 2 - 0.16); k.tube([[u, 0.34, -0.19], [u, 0.05, -0.2], [u, 0.018, -0.17], [u, 0.018, 0.17], [u, 0.05, 0.2], [u, 0.34, 0.19]], 0.014, S, "metal", few() ? 14 : 24, few() ? 6 : 8); }
    }, x, y, z, face(fx, fz), [[0, 0, 0, L, 0.46, 0.46]]);
  }

  /* ---- GUARD ROOMS, HALLS AND BARRACKS --------------------------------------- */
  // a queue post, its weighted foot and cassette; `belt` metres of tape to +x
  function stanchion(box, x, y, z, fx, fz, o) {
    const b = Math.round(((o && o.belt) || 0) * 20) / 20;
    return !!stand(box, "stanchion" + b, function (k) {
      const S = 0x23262a, sg = few() ? 12 : 22; k.lathe(0, 0, 0, [[0.17, 0], [0.172, 0.012], [0.165, 0.022], [0.06, 0.04], [0.032, 0.055], [0.03, 0.09]], S, "gloss", sg); k.cyl(0, 0.48, 0, 0.03, 0.03, 0.82, 0xc4c9ce, "metal", 0, 0, 0, sg); k.cyl(0, 0.93, 0, 0.034, 0.034, 0.1, S, "gloss", 0, 0, 0, sg); k.sphere(0, 0.978, 0, 0.034, S, "gloss", 1, 0.35, 1);
      if (b) { k.box(b / 2, 0.93, 0, b, 0.05, 0.003, 0x1f3f7a); for (const e of [0.04, b - 0.04]) k.box(e, 0.93, 0, 0.02, 0.066, 0.02, S, "gloss"); }
    }, x, y, z, face(fx, fz), [[0, 0, 0, 0.1, 0.96, 0.1]]);
  }
  // the bag table after the detector: a roller top on steel legs, stacked trays, one with things in it
  function traytable(box, x, y, z, fx, fz) {
    return !!stand(box, "traytable", function (k) {
      const S = 0x596169, sg = few() ? 7 : 12, tray = function (u, yb, v, ry) { const c = 0x2c4a6b; k.box(u, yb + 0.004, v, 0.54, 0.006, 0.38, 0x3a5878, "solid", 0, ry); for (let i = 0; i < 3; i++) k.box(u - 0.14 + i * 0.13, yb + 0.0075, v - 0.08 + (i * 37 % 5) * 0.035, 0.11, 0.0008, 0.004, 0x7d93a8, "solid", 0, ry + 0.4 + i); for (const e of [-1, 1]) { k.box(u + e * 0.272 * Math.cos(ry), yb + 0.045, v - e * 0.272 * Math.sin(ry), 0.008, 0.09, 0.39, c, "solid", 0, ry, e * -0.12); k.box(u + e * 0.192 * Math.sin(ry), yb + 0.045, v + e * 0.192 * Math.cos(ry), 0.54, 0.09, 0.008, c, "solid", e * 0.12, ry); } };
      for (const e of [-1, 1]) for (const q of [-1, 1]) k.box(e * 0.82, 0.38, q * 0.32, 0.045, 0.76, 0.045, S, "metal"); for (const q of [-1, 1]) { k.box(0, 0.77, q * 0.34, 1.8, 0.08, 0.03, S, "metal"); k.box(0, 0.25, q * 0.32, 1.64, 0.03, 0.03, S, "metal"); } for (const e of [-1, 1]) k.box(e * 0.885, 0.77, 0, 0.03, 0.08, 0.68, S, "metal"); k.box(0, 0.27, 0, 1.6, 0.012, 0.6, 0x6b737b, "metal");
      for (let i = 0; i < 22; i++) k.cyl(-0.84 + i * 0.08, 0.785, 0, 0.022, 0.022, 0.64, 0xe2e6e9, "metal", Math.PI / 2, 0, 0, sg);
      for (let i = 0; i < 4; i++) tray(-0.52, 0.81 + i * 0.022, 0, 0.02 * (i - 1)); tray(0.42, 0.81, 0.02, -0.06); k.pill(0.32, 0.84, 0.03, 0.09, 0.13, 0.02, 0x3a2418, "gloss", -Math.PI / 2, 2, 0.01); k.pill(0.47, 0.832, -0.04, 0.075, 0.15, 0.009, 0x0c0d0f, "gloss", -Math.PI / 2, 2, 0.012, 0, 0.3); k.torus(0.55, 0.832, 0.09, 0.024, 0.004, 0xc8cdd2, "metal", Math.PI / 2, 0, 0, null, 14); for (let i = 0; i < 3; i++) tray(-0.5, 0.28 + i * 0.022, 0, 0);
    }, x, y, z, face(fx, fz), [[0, 0, 0, 1.8, 0.82, 0.7]]);
  }
  // a bank of phone lockers, c across and r down on a stand
  function cubbies(box, x, y, z, fx, fz) {
    return !!stand(box, "cubbies", function (k) {
      const C = 0x7d868e, W = 2.4, D = 0x23282d; for (const e of [-1, 1]) for (const v of [0.06, 0.3]) k.box(e * 1.12, 0.2, v, 0.04, 0.4, 0.04, D, "metal"); k.box(0, 0.4, 0.18, W, 0.03, 0.36, D, "metal"); k.box(0, 0.86, 0.17, W, 0.9, 0.34, C, "gloss");
      for (let i = 0; i < 10; i++) for (let j = 0; j < 4; j++) { const u = -W / 2 + (i + 0.5) * 0.24, h = 0.42 + (j + 0.5) * 0.222; k.pill(u, h, 0.344, 0.228, 0.21, 0.012, C, "gloss", 0, 1, 0.005, 0, 0, few() ? 0 : 0.002); k.box(u, h + 0.06, 0.352, 0.05, 0.022, 0.002, 0xf0ede2); k.cyl(u + 0.08, h - 0.01, 0.355, 0.009, 0.009, 0.008, 0xc8cdd2, "metal", Math.PI / 2, 0, 0, 10); if ((i * 3 + j * 5) % 4) { k.box(u + 0.08, h - 0.012, 0.366, 0.004, 0.026, 0.014, 0xc9a24a, "metal"); k.torus(u + 0.08, h - 0.045, 0.366, 0.016, 0.0025, 0xc22f24, "gloss", 0, 0, 0, null, 8); } }
    }, x, y, z, face(fx, fz), [[0, 0.18, 0, 2.4, 1.31, 0.36]]);
  }
  // a guard's steel gun cabinet 0.9 x 1.9: two doors, a wire window, a dial, long guns behind it
  function guncabinet(box, x, y, z, fx, fz) {
    return !!stand(box, "guncabinet", function (k) {
      const C = 0x3f4a42, D = 0x121416, S = 0xaab1b7, sg = few() ? 10 : 18; k.box(0, 0.04, 0.25, 0.86, 0.08, 0.42, D); for (const e of [-1, 1]) k.box(e * 0.435, 0.99, 0.25, 0.03, 1.82, 0.48, C, "gloss"); k.box(0, 1.885, 0.25, 0.9, 0.03, 0.48, C, "gloss"); k.box(0, 0.095, 0.25, 0.9, 0.03, 0.48, C, "gloss"); k.box(0, 0.99, 0.02, 0.86, 1.8, 0.02, 0x272d29);
      for (const e of [-1, 1]) { const u = e * 0.222; k.box(u, 0.42, 0.485, 0.432, 0.64, 0.022, C, "gloss"); k.box(u, 1.8, 0.485, 0.432, 0.16, 0.022, C, "gloss"); for (const q of [-1, 1]) k.box(u + q * 0.186, 1.23, 0.485, 0.06, 1.0, 0.022, C, "gloss"); for (let i = 0; i < 6; i++) k.box(u - 0.13 + i * 0.052, 1.23, 0.485, 0.004, 0.98, 0.004, S, "metal"); for (let i = 0; i < 15; i++) k.box(u, 0.78 + i * 0.064, 0.488, 0.31, 0.004, 0.004, S, "metal"); }
      k.cyl(0.06, 0.62, 0.505, 0.035, 0.038, 0.02, D, "gloss", Math.PI / 2, 0, 0, sg); for (let i = 0; i < 10; i++) k.box(0.06 + Math.sin(i * 0.628) * 0.03, 0.62 + Math.cos(i * 0.628) * 0.03, 0.516, 0.002, 0.008, 0.001, 0xf2f2f2, "solid", 0, 0, -i * 0.628); k.cyl(0.06, 0.62, 0.522, 0.016, 0.02, 0.02, S, "metal", Math.PI / 2, 0, 0, sg); k.box(-0.06, 0.62, 0.52, 0.02, 0.14, 0.02, S, "metal"); k.box(-0.06, 0.66, 0.505, 0.03, 0.03, 0.02, S, "metal");
      for (let i = 0; i < 5; i++) { const u = -0.3 + i * 0.15; k.box(u, 0.36, 0.2, 0.04, 0.3, 0.09, D, "solid", 0.08); k.box(u, 0.66, 0.2, 0.045, 0.32, 0.06, 0x1d2023, "gloss"); k.box(u, 0.62, 0.25, 0.026, 0.05, 0.12, D, "solid", 0.4); k.cyl(u, 1.06, 0.2, 0.024, 0.024, 0.5, D, "solid", 0, 0, 0, 8); k.cyl(u, 1.42, 0.2, 0.009, 0.009, 0.28, 0x2a2d31, "metal", 0, 0, 0, 8); k.cyl(u, 1.58, 0.2, 0.013, 0.013, 0.06, D, "metal", 0, 0, 0, 8); k.box(u, 0.86, 0.235, 0.02, 0.18, 0.012, 0x2a2d31, "metal"); } k.box(0, 0.2, 0.2, 0.84, 0.02, 0.26, 0x272d29); k.box(0, 1.46, 0.17, 0.84, 0.05, 0.04, 0x272d29);
    }, x, y, z, face(fx, fz), [[0, 0.25, 0, 0.9, 1.9, 0.5]]);
  }
  // a site light: a tripod with two flood heads, lit, their guards and the cable
  function worklight(box, x, y, z, fx, fz) {
    return !!stand(box, "worklight", function (k) {
      const Y2 = 0xe0a81c, D = 0x16181b, S = 0xaab1b7, sg = few() ? 7 : 12; for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + 0.5; k.tube([[0, 0.95, 0], [Math.sin(a) * 0.55, 0.03, Math.cos(a) * 0.55]], 0.014, S, "metal", 3, 7); k.tube([[0, 0.42, 0], [Math.sin(a) * 0.31, 0.44, Math.cos(a) * 0.31]], 0.009, S, "metal", 3, 6); k.sphere(Math.sin(a) * 0.55, 0.025, Math.cos(a) * 0.55, 0.024, D, "solid"); }
      k.cyl(0, 1.0, 0, 0.024, 0.024, 1.2, S, "metal", 0, 0, 0, sg); k.cyl(0, 1.75, 0, 0.017, 0.017, 0.5, S, "metal", 0, 0, 0, sg); k.cyl(0, 1.6, 0, 0.03, 0.03, 0.05, D, "gloss", 0, 0, 0, sg); k.cyl(0, 0.95, 0, 0.036, 0.036, 0.08, D, "gloss", 0, 0, 0, sg); k.box(0, 1.98, 0, 0.74, 0.035, 0.035, S, "metal");
      for (const e of [-1, 1]) { const u = e * 0.24, a = 0.16; k.pill(u, 2.08, 0.03, 0.36, 0.26, 0.07, Y2, "gloss", a, 2, 0.02); for (let i = 0; i < 7; i++) k.box(u - 0.14 + i * 0.047, 2.075, -0.02, 0.008, 0.2, 0.05, D, "metal", a); k.box(u, 2.08, 0.069, 0.31, 0.21, 0.004, 0xfff4d6, "glow", a); for (const q of [-1, 1]) { k.cyl(u, 2.08 + q * 0.055, 0.1 - q * 0.009, 0.004, 0.004, 0.36, S, "metal", 0, 0, Math.PI / 2, 5); k.cyl(u + q * 0.09, 2.08, 0.1, 0.004, 0.004, 0.25, S, "metal", a, 0, 0, 5); } }
      k.tube([[0.03, 1.9, -0.03], [0.05, 1.3, -0.05], [0.05, 0.5, -0.06], [0.2, 0.02, -0.2], [0.5, 0.012, -0.3], [0.62, 0.012, -0.05]], 0.007, D, "solid", few() ? 14 : 26, 6);
    }, x, y, z, face(fx, fz), [[0, 0, 0, 0.12, 2.2, 0.12]]);
  }
  // a soldier's trunk: ply sides, steel corners and edges, a hasp, end handles
  function footlocker(box, x, y, z, fx, fz) {
    return !!stand(box, "footlocker", function (k) {
      const C = 0x4d5539, E1 = 0x23271c, S = 0xb0a36a, W = 0.78, D = 0.42; k.box(0, 0.14, 0, W, 0.26, D, C, "gloss"); k.pill(0, 0.325, 0, W + 0.008, 0.1, D + 0.008, C, "gloss", 0, 2, 0.02); k.box(0, 0.2735, 0, W + 0.004, 0.006, D + 0.004, 0x0f110d);
      for (const e of [-1, 1]) { k.box(e * W / 2, 0.15, D / 2, 0.02, 0.27, 0.02, E1, "metal"); k.box(e * W / 2, 0.15, -D / 2, 0.02, 0.27, 0.02, E1, "metal"); k.box(0, 0.02, e * D / 2, W, 0.03, 0.02, E1, "metal"); k.box(0, 0.258, e * D / 2, W, 0.02, 0.012, E1, "metal"); k.box(0, 0.29, e * D / 2, W, 0.02, 0.016, E1, "metal"); for (const q of [-1, 1]) k.pill(e * (W / 2 - 0.03), 0.345, q * (D / 2 - 0.03), 0.075, 0.07, 0.075, S, "metal", 0, 2, 0.014); k.torus(e * (W / 2 + 0.012), 0.19, 0, 0.05, 0.008, 0x2a2119, "gloss", 0, Math.PI / 2, 0, null, 12); k.box(e * 0.26, 0.275, D / 2 + 0.01, 0.045, 0.08, 0.014, S, "metal"); }
      k.box(0, 0.28, D / 2 + 0.01, 0.06, 0.1, 0.012, S, "metal"); k.torus(0, 0.225, D / 2 + 0.018, 0.014, 0.003, 0xc8cdd2, "metal", 0, 0, 0, null, 10); k.box(0, 0.196, D / 2 + 0.018, 0.038, 0.036, 0.016, 0x8d7a3a, "metal"); k.box(-0.16, 0.18, D / 2 + 0.0015, 0.16, 0.05, 0.002, 0xd8d3bd); k.box(-0.16, 0.18, D / 2 + 0.003, 0.11, 0.012, 0.001, 0x23271c);
    }, x, y, z, face(fx, fz), [[0, 0, 0, 0.78, 0.38, 0.42]]);
  }
  // two steel ammunition cans, one on the other
  function ammocans(box, x, y, z, fx, fz) {
    return !!stand(box, "ammocans", function (k) {
      const C = 0x4d5a3a, D = 0x1b1f17, can = function (yb, ry) { const s = Math.sin(ry), c = Math.cos(ry); k.pill(0, yb + 0.085, 0, 0.29, 0.165, 0.15, C, "gloss", 0, 2, 0.01, ry); k.box(0, yb + 0.176, 0, 0.302, 0.022, 0.162, C, "gloss", 0, ry); k.tube([[-0.06 * c, yb + 0.186, 0.06 * s], [-0.045 * c, yb + 0.205, 0.045 * s], [0.045 * c, yb + 0.205, -0.045 * s], [0.06 * c, yb + 0.186, -0.06 * s]], 0.005, D, "metal", 8, 6); k.box(0.152 * c, yb + 0.12, -0.152 * s, 0.01, 0.11, 0.04, D, "metal", 0, ry); k.box(-0.02 * c + 0.0766 * s, yb + 0.1, 0.02 * s + 0.0766 * c, 0.15, 0.012, 0.001, 0xe8d23a, "solid", 0, ry); k.box(-0.04 * c + 0.0766 * s, yb + 0.075, 0.04 * s + 0.0766 * c, 0.1, 0.012, 0.001, 0xe8d23a, "solid", 0, ry); }; can(0, 0.06); can(0.188, -0.14);
    }, x, y, z, face(fx, fz), [[0, 0, 0, 0.3, 0.38, 0.17]]);
  }
  // a base-station radio on whatever `y` is: tuning dial, meters, handset on its hook, whip aerial
  function radioset(box, x, y, z, fx, fz) {
    return !!stand(box, "radioset", function (k) {
      const C = 0x4a5140, D = 0x131512, S = 0xc4c9ce, sg = few() ? 12 : 20; k.pill(0, 0.12, 0, 0.42, 0.22, 0.26, C, "gloss", 0, 2, 0.014); k.box(0, 0.12, 0.131, 0.39, 0.19, 0.006, 0x23271f, "gloss"); for (const e of [-1, 1]) k.box(e * 0.17, 0.006, 0, 0.03, 0.014, 0.22, D);
      k.box(-0.08, 0.175, 0.1355, 0.19, 0.04, 0.003, 0xffc24a, "glow"); for (let i = 0; i < 9; i++) k.box(-0.165 + i * 0.021, 0.183, 0.1375, 0.002, i % 2 ? 0.008 : 0.014, 0.001, D); k.box(-0.05, 0.175, 0.1378, 0.003, 0.038, 0.001, 0xc22f24);
      k.cyl(-0.08, 0.09, 0.147, 0.034, 0.038, 0.028, D, "gloss", Math.PI / 2, 0, 0, sg); k.torus(-0.08, 0.09, 0.16, 0.03, 0.003, S, "metal", 0, 0, 0, null, sg); for (const q of [[-0.165, 0.09], [-0.165, 0.045], [0.0, 0.045], [0.0, 0.09]]) { k.cyl(q[0], q[1], 0.142, 0.013, 0.015, 0.018, D, "gloss", Math.PI / 2, 0, 0, 12); k.box(q[0], q[1] + 0.006, 0.152, 0.003, 0.01, 0.001, 0xf2f2f2); }
      for (let i = 0; i < 6; i++) k.box(0.115, 0.06 + i * 0.013, 0.1355, 0.1, 0.005, 0.003, 0x0c0d0b); k.cyl(0.075, 0.18, 0.137, 0.007, 0.007, 0.006, glowOf(0x46e07a), "glow", Math.PI / 2, 0, 0, 10); k.box(0.135, 0.18, 0.137, 0.06, 0.03, 0.003, 0xf4f1e2); k.box(0.142, 0.18, 0.139, 0.002, 0.022, 0.001, 0xb0261c, "solid", 0, 0, 0.4);
      k.pill(0.275, 0.13, 0.03, 0.045, 0.19, 0.03, D, "gloss", 0.1, 3); for (const e of [-1, 1]) k.cyl(0.275, 0.13 + e * 0.075, 0.05 + e * 0.004, 0.026, 0.024, 0.028, D, "gloss", Math.PI / 2, 0, 0, 14); k.box(0.225, 0.17, 0.03, 0.03, 0.02, 0.04, S, "metal"); k.tube([[0.275, 0.03, 0.03], [0.28, 0.01, 0.1], [0.2, 0.01, 0.17], [0.1, 0.02, 0.15], [0.06, 0.04, 0.135]], 0.006, D, "solid", 16, 6); k.cyl(-0.18, 0.5, -0.1, 0.0015, 0.004, 0.56, S, "metal", 0, 0, 0.06, 6); k.cyl(-0.18, 0.235, -0.1, 0.009, 0.011, 0.03, D, "gloss", 0, 0, 0, 10);
    }, x, y, z, face(fx, fz), null);
  }
  // a mess table `len` along x with its benches on the same frame; plates, mugs, a jug
  function messtable(box, x, y, z, fx, fz, o) {
    const L = Math.round(((o && o.len) || 2.4) * 5) / 5;
    return !!stand(box, "messtable" + L, function (k) {
      const T = 0xc4b592, S = 0x5b636b, sg = few() ? 10 : 18; k.pill(0, 0.745, 0, L, 0.76, 0.028, T, "gloss", -Math.PI / 2, 2, 0.03); k.pill(0, 0.728, 0, L - 0.006, 0.754, 0.01, 0x3a3d40, "solid", -Math.PI / 2, 2, 0.03); for (const v of [-1, 1]) { k.pill(0, 0.44, v * 0.66, L, 0.28, 0.026, T, "gloss", -Math.PI / 2, 2, 0.03); k.pill(0, 0.424, v * 0.66, L - 0.006, 0.274, 0.01, 0x3a3d40, "solid", -Math.PI / 2, 2, 0.03); }
      for (const e of [-1, 1]) { const u = e * (L / 2 - 0.35); k.tube([[u, 0.42, -0.72], [u, 0.05, -0.74], [u, 0.022, -0.7], [u, 0.022, 0.7], [u, 0.05, 0.74], [u, 0.42, 0.72]], 0.019, S, "metal", few() ? 16 : 28, 8); for (const v of [-1, 1]) k.tube([[u, 0.022, v * 0.5], [u, 0.4, v * 0.34], [u, 0.71, v * 0.3]], 0.017, S, "metal", 6, 8); } k.cyl(0, 0.022, 0, 0.016, 0.016, L - 0.7, S, "metal", 0, 0, Math.PI / 2, 8);
      for (let i = 0; i < 3; i++) { const u = -L / 2 + 0.45 + i * 0.7, v = i % 2 ? -0.2 : 0.2; if (u > L / 2 - 0.3) break; k.lathe(u, 0.76, v, [[0, 0.002], [0.07, 0.002], [0.12, 0.016], [0.124, 0.022], [0.118, 0.022], [0.07, 0.008], [0, 0.008]], 0xf0eee6, "gloss", sg); k.cyl(u + 0.18, 0.8, v * 0.8, 0.036, 0.032, 0.085, 0x3a5a7a, "gloss", 0, 0, 0, 12); k.box(u - 0.15, 0.763, v, 0.012, 0.004, 0.17, 0xc4c9ce, "metal"); } k.lathe(0.12, 0.76, 0, [[0, 0], [0.055, 0], [0.066, 0.05], [0.05, 0.16], [0.055, 0.21], [0.05, 0.21], [0.045, 0.16], [0, 0.15]], 0xa8c6d2, "gloss", sg);
    }, x, y, z, face(fx, fz), [[0, 0, 0, L, 0.76, 0.76], [0, 0.66, 0, L, 0.45, 0.28], [0, -0.66, 0, L, 0.45, 0.28]]);
  }
  // a wall clock's case and face, 0.36 across, its centre at `y`; its hands are hung by whoever places it (CBZ.clock.hang, r 0.16, d1 0.027)
  function wallclock(box, x, y, z, fx, fz, o) {
    return !!stand(box, "clock", function (k) {
      const sg = few() ? 18 : 32, D = 0x15171a; k.lathe(0, 0, 0, [[0.18, 0], [0.182, 0.03], [0.176, 0.04], [0.166, 0.038], [0.164, 0.024]], D, "gloss", sg, Math.PI / 2); k.cyl(0, 0, 0.022, 0.166, 0.166, 0.004, 0xffffff, "gloss", Math.PI / 2, 0, 0, sg);
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r = 0.143, l = i % 3 ? 0.018 : 0.03; k.box(Math.sin(a) * r, Math.cos(a) * r, 0.0248, i % 3 ? 0.005 : 0.009, l, 0.001, D, "solid", 0, 0, -a); } k.cyl(0, 0, 0.03, 0.008, 0.008, 0.008, D, "gloss", Math.PI / 2, 0, 0, 12);
    }, x, y, z, face(fx, fz), null);
  }
  // a board table `len` along x: a boat-shaped veneered top with a dark edge,
  // drum feet, a leather pad and a pen at each place, water, cable lids
  function boardtable(box, x, y, z, fx, fz, o) {
    o = o || {}; const L = Math.round((o.len || 4) * 5) / 5, W = o.w || 1.5, n = Math.max(2, Math.floor(L / 1.0));
    return !!stand(box, "boardtable" + L + "|" + W, function (k) {
      const T = window.THREE, WD = 0x5a3520, DK = 0x1e130c, sg = few() ? 10 : 20; const top = function (i, d) { const s = new T.Shape(), a = L / 2 - i, b = W / 2 - i, e = b * 0.74; s.moveTo(-a, -e); s.quadraticCurveTo(0, -b * 1.26, a, -e); s.quadraticCurveTo(a + 0.06, 0, a, e); s.quadraticCurveTo(0, b * 1.26, -a, e); s.quadraticCurveTo(-a - 0.06, 0, -a, -e); const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: !few(), bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: sg }); g.rotateX(-Math.PI / 2); return g; };
      k.push(top(0, 0.022), WD, "gloss", 0, 0.728, 0); k.push(top(0.05, 0.03), DK, "gloss", 0, 0.694, 0); k.box(0, 0.7545, 0, L - 0.7, 0.002, 0.2, 0x7a4a2c, "gloss");
      const m = L > 3 ? 3 : 2; for (let i = 0; i < m; i++) { const u = (i - (m - 1) / 2) * (L - 1.3) / Math.max(1, m - 1); k.cyl(u, 0.38, 0, 0.17, 0.2, 0.66, DK, "gloss", 0, 0, 0, sg); k.cyl(u, 0.02, 0, 0.36, 0.38, 0.04, DK, "gloss", 0, 0, 0, sg); k.torus(u, 0.06, 0, 0.2, 0.008, 0xb99a4a, "metal", Math.PI / 2, 0, 0, null, sg); }
      for (let i = 0; i < n; i++) { const u = -L / 2 + L * (i + 0.5) / n; for (const v of [-1, 1]) { k.box(u, 0.758, v * (W / 2 - 0.24), 0.3, 0.006, 0.23, 0x14181f, "gloss"); k.box(u, 0.763, v * (W / 2 - 0.24), 0.21, 0.004, 0.2, 0xf6f4ec); k.cyl(u + 0.13, 0.765, v * (W / 2 - 0.24), 0.0035, 0.0035, 0.14, 0xb99a4a, "metal", Math.PI / 2, 0, 0, 6); if (i % 2 === 0) k.lathe(u - 0.24, 0.755, v * (W / 2 - 0.32), [[0, 0], [0.028, 0], [0.033, 0.1], [0.031, 0.1], [0.027, 0.008], [0, 0.008]], 0xcfe0e6, "gloss", 12); } if (i % 2) { k.box(u, 0.757, 0, 0.24, 0.006, 0.11, 0x9aa1a7, "metal"); k.box(u, 0.7605, 0, 0.2, 0.003, 0.004, DK); } else k.lathe(u, 0.755, 0, [[0, 0], [0.05, 0], [0.056, 0.1], [0.026, 0.19], [0.028, 0.23], [0, 0.23]], 0xa8c6d2, "gloss", sg); }
    }, x, y, z, face(fx, fz), [[0, 0, 0, L, 0.75, W * 0.84]]);
  }
  // a low media unit `len` along x, back at z = 0: slatted doors, a plinth, the equipment on it
  function mediaunit(box, x, y, z, fx, fz, o) {
    o = o || {}; const L = Math.round((o.len || 3) * 5) / 5, W = o.wood != null ? o.wood : 0x4a3222;
    return !!stand(box, "mediaunit" + L + "|" + W, function (k) {
      const n = Math.max(2, Math.round(L / 0.8)), w = L / n, D = 0x121416; k.box(0, 0.04, 0.2, L - 0.1, 0.08, 0.36, D); k.box(0, 0.4, 0.215, L, 0.64, 0.43, W, "gloss"); k.box(0, 0.735, 0.22, L + 0.03, 0.03, 0.46, 0x26282c, "gloss");
      for (let i = 0; i < n; i++) { const u = -L / 2 + (i + 0.5) * w; k.pill(u, 0.4, 0.44, w - 0.01, 0.62, 0.018, W, "gloss", 0, 1, 0.004, 0, 0, few() ? 0 : 0.002); if (i % 2) for (let j = 0; j < 12; j++) k.box(u, 0.15 + j * 0.046, 0.452, w - 0.12, 0.016, 0.01, ((W >> 1) & 0x7f7f7f), "gloss"); k.box(u + (i % 2 ? -1 : 1) * (w / 2 - 0.05), 0.6, 0.458, 0.012, 0.12, 0.016, 0xb8bfc4, "metal"); }
      k.pill(-L * 0.28, 0.79, 0.2, 0.44, 0.07, 0.3, D, "gloss", 0, 2, 0.008); k.box(-L * 0.28, 0.79, 0.352, 0.3, 0.02, 0.003, 0x060708, "gloss"); k.cyl(-L * 0.28 + 0.18, 0.79, 0.356, 0.014, 0.014, 0.012, 0xaab1b7, "metal", Math.PI / 2, 0, 0, 14); k.box(-L * 0.28 - 0.18, 0.79, 0.353, 0.008, 0.008, 0.003, glowOf(0x46e07a), "glow"); k.pill(L * 0.25, 0.785, 0.2, 0.3, 0.05, 0.22, 0xc8cdd2, "gloss", 0, 2, 0.01); k.box(L * 0.25, 0.785, 0.311, 0.2, 0.012, 0.003, D); for (const e of [-1, 1]) { k.box(e * (L / 2 - 0.14), 0.9, 0.18, 0.15, 0.29, 0.17, D, "gloss"); k.cyl(e * (L / 2 - 0.14), 0.86, 0.266, 0.055, 0.055, 0.006, 0x2a2d31, "solid", Math.PI / 2, 0, 0, 18); k.torus(e * (L / 2 - 0.14), 0.86, 0.268, 0.056, 0.004, 0x5a6066, "metal", 0, 0, 0, null, 18); k.cyl(e * (L / 2 - 0.14), 0.985, 0.266, 0.018, 0.018, 0.006, 0x9aa1a7, "metal", Math.PI / 2, 0, 0, 14); }
    }, x, y, z, face(fx, fz), [[0, 0.215, 0, L, 0.75, 0.43]]);
  }
  // a steel desk thrown on its side for cover, its top standing toward +z
  function downdesk(box, x, y, z, fx, fz) {
    return !!stand(box, "downdesk", function (k) {
      const C = 0x6b7680, T = 0xa89a80, S = 0xaab1b7; k.pill(0, 0.39, 0, 1.5, 0.76, 0.03, T, "gloss", 0, 2, 0.025); k.pill(0, 0.39, -0.02, 1.5, 0.76, 0.012, 0x3a3d42, "gloss", 0, 2, 0.025);
      k.box(-0.5, 0.36, -0.4, 0.42, 0.62, 0.72, C, "gloss"); for (let i = 0; i < 3; i++) { k.pill(-0.285, 0.36, -0.17 - i * 0.24, 0.22, 0.58, 0.016, C, "gloss", 0, 1, 0.005, Math.PI / 2); k.box(-0.27, 0.36, -0.11 - i * 0.24, 0.02, 0.14, 0.012, S, "metal"); } k.box(0.05, 0.6, -0.36, 1.3, 0.016, 0.62, C, "gloss"); for (const v of [0.08, 0.68]) k.box(0.68, v, -0.38, 0.04, 0.04, 0.72, S, "metal"); k.box(0.68, 0.38, -0.72, 0.04, 0.64, 0.04, S, "metal"); k.box(0.15, 0.004, -0.95, 0.21, 0.004, 0.3, 0xf2efe6, "solid", 0, 0.5); k.box(-0.1, 0.004, -0.98, 0.21, 0.004, 0.3, 0xf2efe6, "solid", 0, -0.3);
    }, x, y, z, face(fx, fz), [[0, 0, 0, 1.5, 0.78, 0.06], [-0.5, -0.4, 0, 0.42, 0.68, 0.72]]);
  }

  // a red telephone standing on whatever `y` is
  function redphone(box, x, y, z, fx, fz) {
    return !!stand(box, "redphone", function (k) {
      const R = 0xb01f1c, sg = few() ? 12 : 22; k.prof([[-0.1, 0.004], [0.11, 0.004], [0.11, 0.03], [0.0, 0.085], [-0.1, 0.095]], -0.1, 0.1, R, "gloss", 0.006); k.cyl(0, 0.066, 0.05, 0.058, 0.062, 0.012, 0xf0ece0, "gloss", 0.46, 0, 0, sg); k.cyl(0, 0.0745, 0.0535, 0.026, 0.028, 0.008, R, "gloss", 0.46, 0, 0, sg);
      for (let i = 0; i < 10; i++) { const a = 0.5 + i * 0.5; k.cyl(Math.sin(a) * 0.043, 0.0725 - Math.cos(a) * 0.019, 0.053 + Math.cos(a) * 0.0385, 0.0062, 0.0062, 0.003, 0x3a1210, "solid", 0.46, 0, 0, 8); }
      for (const e of [-1, 1]) { k.box(e * 0.05, 0.106, -0.055, 0.02, 0.03, 0.05, R, "gloss"); k.cyl(e * 0.098, 0.118, -0.055, 0.034, 0.03, 0.034, R, "gloss", 0, 0, 0, sg); } k.tube([[-0.1, 0.135, -0.055], [-0.05, 0.152, -0.055], [0.05, 0.152, -0.055], [0.1, 0.135, -0.055]], 0.015, R, "gloss", 10, 8);
      const P = []; for (let i = 0; i <= 26; i++) { const a = i * 1.7, t = i / 26; P.push([-0.115 - 0.05 * Math.sin(t * Math.PI) + Math.cos(a) * 0.008, 0.1 * (1 - t) + 0.012 + Math.sin(a) * 0.008, -0.05 + 0.02 * t + 0.0]); } k.tube(P, 0.003, 0x7a1512, "gloss", few() ? 40 : 78, 5);
    }, x, y, z, face(fx, fz), null);
  }
  /* a light hung from the ceiling at `y`, its rim `drop` below it: a spun metal
     shade on a cord, or (o.bar metres) a slim line of light on two wires */
  function pendant(box, x, y, z, fx, fz, o) {
    o = o || {}; const drop = Math.round((o.drop || 0.9) * 20) / 20, bar = o.bar || 0;
    return !!stand(box, "pendant" + drop + "|" + bar, function (k) {
      const D = 0x17191c, B = 0xb99a4a, sg = few() ? 16 : 32; if (bar) { for (const e of [-1, 1]) { k.cyl(e * bar * 0.38, -drop / 2 + 0.03, 0, 0.0025, 0.0025, drop - 0.06, D, "metal", 0, 0, 0, 5); k.cyl(e * bar * 0.38, -0.008, 0, 0.03, 0.03, 0.016, D, "metal", 0, 0, 0, 14); } k.pill(0, -drop + 0.03, 0, bar, 0.07, 0.06, D, "gloss", 0, 2, 0.012); k.box(0, -drop - 0.006, 0, bar - 0.04, 0.003, 0.045, 0xfff2d8, "glow"); return; }
      k.cyl(0, -0.012, 0, 0.055, 0.055, 0.024, D, "metal", 0, 0, 0, sg); k.cyl(0, -(drop - 0.3) / 2, 0, 0.004, 0.004, drop - 0.3, D, "solid", 0, 0, 0, 6); k.lathe(0, -drop, 0, [[0.236, 0.002], [0.23, 0.05], [0.18, 0.13], [0.09, 0.2], [0.04, 0.225], [0.032, 0.27], [0.026, 0.31], [0, 0.312]], D, "gloss", sg); k.lathe(0, -drop, 0, [[0.03, 0.215], [0.085, 0.19], [0.174, 0.122], [0.224, 0.048], [0.23, 0.002]], 0xe6c878, "solid", sg); k.torus(0, -drop + 0.002, 0, 0.233, 0.004, B, "metal", Math.PI / 2, 0, 0, null, sg);
      k.push(new window.THREE.SphereGeometry(0.05, 14, 10), 0xffeec8, "glow", 0, -drop + 0.12, 0); k.cyl(0, -drop + 0.185, 0, 0.022, 0.022, 0.05, B, "metal", 0, 0, 0, 12);
    }, x, y, z, face(fx, fz), null);
  }
  // the camera that takes the badge picture, on its floor stand
  function badgecam(box, x, y, z, fx, fz) {
    return !!stand(box, "badgecam", function (k) {
      const D = 0x17191c, S = 0xaab1b7, sg = few() ? 12 : 20; k.lathe(0, 0, 0, [[0.17, 0], [0.17, 0.012], [0.05, 0.024], [0.022, 0.04]], D, "gloss", sg); k.cyl(0, 0.7, 0, 0.014, 0.014, 1.34, S, "metal", 0, 0, 0, 10); k.pill(0, 1.45, 0, 0.15, 0.13, 0.09, D, "gloss", 0, 3, 0.02); k.cyl(0, 1.45, 0.06, 0.036, 0.04, 0.05, D, "gloss", Math.PI / 2, 0, 0, sg); k.cyl(0, 1.45, 0.0855, 0.027, 0.027, 0.003, 0x24304a, "gloss", Math.PI / 2, 0, 0, sg); k.torus(0, 1.45, 0.086, 0.032, 0.004, S, "metal", 0, 0, 0, null, sg); k.cyl(0.055, 1.495, 0.046, 0.005, 0.005, 0.004, glowOf(0xff4a2a), "glow", Math.PI / 2, 0, 0, 8); k.lathe(0, 1.45, 0.02, [[0.118, 0], [0.168, 0], [0.172, 0.004], [0.172, 0.026], [0.168, 0.03], [0.118, 0.03], [0.114, 0.026], [0.114, 0.004], [0.118, 0]], D, "gloss", sg * 2, Math.PI / 2); k.lathe(0, 1.45, 0.0515, [[0.161, 0], [0.125, 0.0]], 0xfdf8ea, "glow", sg * 2, Math.PI / 2);
      k.box(0, 1.45, -0.052, 0.36, 0.022, 0.012, S, "metal"); for (const e of [-1, 1]) k.box(e * 0.17, 1.45, -0.015, 0.012, 0.022, 0.08, S, "metal"); k.box(0, 1.405, -0.046, 0.03, 0.09, 0.012, S, "metal");
    }, x, y, z, face(fx, fz), [[0, 0, 0, 0.1, 1.55, 0.1]]);
  }
  // a waist-high card reader post
  function cardpost(box, x, y, z, fx, fz) {
    return !!stand(box, "cardpost", function (k) {
      const S = 0xaab1b7, D = 0x101214; k.box(0, 0.01, 0, 0.24, 0.02, 0.24, S, "metal"); k.prof([[-0.06, 0.018], [0.06, 0.012], [0.06, 0.94], [-0.06, 1.04]], -0.07, 0.07, S, "metal", 0.004); k.box(0, 0.998, 0.004, 0.12, 0.006, 0.12, D, "gloss", 0.695); k.box(0, 1.0055, 0.007, 0.05, 0.002, 0.05, glowOf(0x3f9cff), "glow", 0.695); k.box(0, 0.78, 0.0615, 0.09, 0.14, 0.004, D, "gloss"); k.box(0, 0.82, 0.0645, 0.05, 0.02, 0.002, glowOf(0x46e07a), "glow"); for (let i = 0; i < 12; i++) k.box(-0.024 + (i % 3) * 0.024, 0.792 - ((i / 3) | 0) * 0.02, 0.0645, 0.016, 0.013, 0.003, 0x8d959c, "metal");
    }, x, y, z, face(fx, fz), [[0, 0, 0, 0.14, 1.03, 0.14]]);
  }
  // the parcel room's bench `len` along x: a ply top on a steel frame, parcels, scales, a tape gun, string
  function packtable(box, x, y, z, fx, fz, o) {
    const L = Math.round(((o && o.len) || 2.4) * 5) / 5;
    return !!stand(box, "packtable" + L, function (k) {
      const S = 0x5b636b, T = 0xb9966a, D = 0x17191c, sg = few() ? 10 : 18; k.box(0, 0.755, 0, L, 0.035, 1.0, T); for (const e of [-1, 1]) { for (const q of [-1, 1]) k.box(e * (L / 2 - 0.06), 0.37, q * 0.44, 0.05, 0.74, 0.05, S, "metal"); k.box(e * (L / 2 - 0.06), 0.71, 0, 0.04, 0.05, 0.86, S, "metal"); } for (const q of [-1, 1]) k.box(0, 0.71, q * 0.44, L - 0.1, 0.05, 0.03, S, "metal"); k.box(0, 0.2, 0, L - 0.1, 0.02, 0.86, 0x8a93a0, "metal"); carton(k, -L * 0.3, 0.21, 0, 0.5, 0.34, 0.4, 0.05); carton(k, L * 0.2, 0.21, 0.05, 0.42, 0.28, 0.5, -0.1, 0xa87d4e);
      carton(k, -L * 0.36, 0.773, -0.18, 0.42, 0.26, 0.34, 0.1, 0xc29a68); carton(k, -L * 0.34, 1.033, -0.2, 0.3, 0.16, 0.26, -0.12); carton(k, -L * 0.1, 0.773, 0.16, 0.34, 0.2, 0.26, 0.3, 0xa87d4e);
      k.pill(L * 0.14, 0.79, -0.18, 0.32, 0.34, 0.034, D, "gloss", -Math.PI / 2, 3, 0.03); k.box(L * 0.14, 0.812, -0.2, 0.29, 0.008, 0.27, 0xc8cdd2, "metal"); k.prof([[-0.06, 0.775], [0.0, 0.775], [0.0, 0.8], [-0.06, 0.87]], L * 0.14 - 0.12, L * 0.14 + 0.12, D, "gloss"); k.torus(L * 0.3, 0.83, 0.2, 0.045, 0.014, 0xd9bd8a, "gloss", 0, 0.5, 0, null, sg); k.box(L * 0.3 + 0.04, 0.8, 0.18, 0.14, 0.05, 0.03, 0xb0261c, "gloss", 0, 0.5); for (let i = 0; i < 3; i++) k.box(L * 0.4, 0.777 + i * 0.008, -0.05 + i * 0.012, 0.24, 0.006, 0.33, [0xd9b877, 0xf4f1e6, 0xd9b877][i], "solid", 0, 0.1 * i); k.lathe(L * 0.42, 0.773, 0.33, [[0, 0], [0.05, 0], [0.04, 0.02], [0.045, 0.09], [0.02, 0.1], [0, 0.1]], 0xc9b88a, "solid", sg);
    }, x, y, z, face(fx, fz), [[0, 0, 0, L, 0.77, 1.0]]);
  }
  // a folding training table `len` along x: laminate top, T feet on castors, a modesty screen at -z
  function foldtable(box, x, y, z, fx, fz, o) {
    const L = Math.round(((o && o.len) || 1.8) * 10) / 10;
    return !!stand(box, "foldtable" + L, function (k) {
      const T = 0xd8d2c4, S = 0x8d959c, D = 0x17191c; k.pill(0, 0.727, 0, L, 0.6, 0.026, T, "gloss", -Math.PI / 2, 2, 0.02); k.pill(0, 0.711, 0, L - 0.006, 0.594, 0.008, D, "solid", -Math.PI / 2, 2, 0.02); for (const e of [-1, 1]) { const u = e * (L / 2 - 0.2); k.box(u, 0.38, -0.02, 0.06, 0.64, 0.035, S, "metal"); k.pill(u, 0.075, 0, 0.05, 0.56, 0.035, S, "metal", -Math.PI / 2, 2, 0.02); k.box(u, 0.695, 0, 0.05, 0.02, 0.5, S, "metal"); for (const q of [-1, 1]) k.cyl(u, 0.03, q * 0.24, 0.03, 0.03, 0.024, D, "solid", 0, 0, Math.PI / 2, 12); } k.box(0, 0.5, -0.22, L - 0.3, 0.32, 0.01, 0x5d6670); k.cyl(0, 0.62, 0.0, 0.012, 0.012, L - 0.42, S, "metal", 0, 0, Math.PI / 2, 8);
      for (const e of [-0.45, 0.45]) { k.box(e, 0.744, 0.08, 0.21, 0.007, 0.29, 0xf4f2ea, "solid", 0, e * 0.2); k.cyl(e + 0.14, 0.745, 0.1, 0.004, 0.004, 0.14, 0x1f4f8f, "gloss", Math.PI / 2, 0, 0.2, 6); }
    }, x, y, z, face(fx, fz), [[0, 0, 0, L, 0.74, 0.6]]);
  }
  /* laboratory casework `len` along x: steel units with their pulls, a black resin
     top with an upstand, gas taps, a sink and swan neck at one end. A wall run is
     0.66 deep with its back at z = 0; o.island is 1.1 deep, worked from both
     sides, its origin its middle, a reagent shelf of bottles down it */
  function labbench(box, x, y, z, fx, fz, o) {
    o = o || {}; const L = Math.round((o.len || 3) * 5) / 5, isl = !!o.island;
    return !!stand(box, "labbench" + L + (isl ? "i" : ""), function (k) {
      const C = 0xd3d8d8, TOP = 0x1f2225, S = 0xaab1b7, D = 0x15181b, sg = few() ? 9 : 16, n = Math.max(2, Math.round(L / 0.6)), w = L / n, zc = isl ? 0 : 0.31, dp = isl ? 1.0 : 0.58; k.box(0, 0.05, zc, L - 0.06, 0.1, dp - 0.1, D); k.box(0, 0.48, zc, L, 0.78, dp, C, "gloss"); k.pill(0, 0.885, isl ? 0 : 0.33, L + 0.03, isl ? 1.1 : 0.66, 0.03, TOP, "gloss", -Math.PI / 2, 2, 0.012);
      for (const e of isl ? [-1, 1] : [1]) for (let i = 0; i < n; i++) { const u = -L / 2 + (i + 0.5) * w, v = zc + e * (dp / 2 + 0.009); k.pill(u, 0.77, v, w - 0.01, 0.17, 0.018, C, "gloss", 0, 1, 0.004, 0, 0, few() ? 0 : 0.002); k.pill(u, 0.39, v, w - 0.01, 0.56, 0.018, C, "gloss", 0, 1, 0.004, 0, 0, few() ? 0 : 0.002); k.box(u, 0.79, v + e * 0.018, 0.12, 0.014, 0.018, S, "metal"); k.box(u + (i % 2 ? -1 : 1) * (w / 2 - 0.06), 0.58, v + e * 0.018, 0.014, 0.12, 0.018, S, "metal"); }
      const su = L / 2 - 0.4, sv = isl ? 0.2 : 0.34; k.box(su, 0.902, sv, 0.44, 0.005, 0.36, 0x0b0c0d, "gloss"); k.cyl(su, 0.906, sv, 0.025, 0.025, 0.003, S, "metal", 0, 0, 0, 12); const fv = sv - 0.24; k.tube([[su, 0.9, fv], [su, 1.16, fv], [su, 1.24, fv + 0.07], [su, 1.19, fv + 0.16], [su, 1.12, fv + 0.17]], 0.011, S, "metal", few() ? 10 : 18, 8); for (const e of [-1, 1]) { k.box(su + e * 0.06, 0.96, fv, 0.05, 0.012, 0.02, e > 0 ? 0x2f5f9a : 0xb0261c, "gloss"); k.cyl(su + e * 0.05, 0.93, fv, 0.008, 0.008, 0.06, S, "metal", 0, 0, 0, 8); }
      if (!isl) k.box(0, 0.95, 0.012, L, 0.1, 0.022, TOP, "gloss"); for (let i = 0; i < n - 1; i += 2) { const u = -L / 2 + (i + 1) * w; k.cyl(u, 0.945, isl ? 0.0 : 0.07, 0.012, 0.016, 0.09, S, "metal", 0, 0, 0, 10); k.cyl(u, 0.98, isl ? 0.03 : 0.1, 0.006, 0.009, 0.07, S, "metal", Math.PI / 2, 0, 0, 8); k.box(u, 1.0, isl ? 0 : 0.07, 0.04, 0.012, 0.014, 0xe8c22a, "gloss"); }
      const bottles = function (y0, v, a, b) { let i = 0; for (let u = a; u < b; u += 0.1, i++) { const c = [0x5a2a10, 0x3b5a8a, 0xe6e2d4, 0x5a2a10, 0x2f7a5a, 0xc9c4b4][(i * 5 + 2) % 6], h = 0.13 + ((i * 7) % 4) * 0.02; if (i % 7 === 5) continue; k.lathe(u, y0, v, [[0, 0], [0.036, 0], [0.037, h * 0.68], [0.014, h * 0.86], [0.014, h]], c, "gloss", few() ? 8 : 12); k.cyl(u, y0 + h + 0.008, v, 0.017, 0.017, 0.022, i % 2 ? D : 0xb0261c, "solid", 0, 0, 0, 10); k.box(u, y0 + h * 0.36, v + 0.036, 0.04, 0.045, 0.004, 0xf4f2ea); } };
      if (isl) { for (const e of [-1, 0, 1]) k.box(e * (L / 2 - 0.5) - 0.1, 1.2, 0, 0.03, 0.6, 0.03, S, "metal"); for (const h of [1.2, 1.48]) { k.box(-0.1, h, 0, L - 0.9, 0.016, 0.22, 0xe9eceb, "gloss"); bottles(h + 0.008, 0, -L / 2 + 0.5, L / 2 - 0.7); } }
      else { k.box(0.6 * (L > 3 ? 1 : 0.5), 1.45, 0.1, L * 0.45, 0.018, 0.2, 0xe9eceb, "gloss"); for (const e of [-1, 1]) k.box(0.6 * (L > 3 ? 1 : 0.5) + e * L * 0.2, 1.4, 0.05, 0.02, 0.09, 0.1, S, "metal"); bottles(1.459, 0.1, 0.6 * (L > 3 ? 1 : 0.5) - L * 0.2, 0.6 * (L > 3 ? 1 : 0.5) + L * 0.2); }
    }, x, y, z, face(fx, fz), [[0, isl ? 0 : 0.33, 0, L, 0.9, isl ? 1.1 : 0.66]]);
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

  // a board on a wall behind it, y its middle: a picture off the sheet in a thin frame (o.pic, o.w, o.h, o.frame), its tray or its card
  function board(box, x, y, z, fx, fz, o) {
    o = o || {}; const p = o.pic || "pins", w = o.w || 1.6, h = o.h || 1.0, F = o.frame == null ? (p === "wboard" ? 0xb4bac0 : 0x6e4c2e) : o.frame;
    return !!stand(box, ["board", p, w, h, F].join("|"), function (k) {
      k.box(0, 0, 0.008, w, h, 0.016, 0x4a4d50); k.box(0, 0, 0.0175, w - 0.05, h - 0.05, 0.003, p, "print");
      for (const e of [-1, 1]) { k.box(0, e * (h / 2 - 0.012), 0.014, w, 0.03, 0.028, F, "gloss"); k.box(e * (w / 2 - 0.012), 0, 0.014, 0.03, h, 0.028, F, "gloss"); }
      if (p === "wboard") { k.box(0, -h / 2 - 0.004, 0.05, w * 0.5, 0.008, 0.07, F, "metal"); for (let i = 0; i < 3; i++) k.cyl(-0.12 + i * 0.13, -h / 2 + 0.008, 0.055, 0.008, 0.008, 0.11, [0x1f4fae, 0xc42a22, 0x17181a][i], "gloss", 0, 0, Math.PI / 2, 8); }
    }, x, y, z, face(fx, fz));
  }
  // a bottled water cooler, 0.33 m square and 1.42 m to the top of its bottle, back to -z
  function watercooler(box, x, y, z, fx, fz) {
    return !!stand(box, "watercooler", function (k) {
      const W = 0xe9ecec, D = 0x2a2e33, sg = few() ? 14 : 26, Z = 0.19, sf = few() ? 0 : 0.012;
      k.pill(0, 0.5, Z, 0.32, 0.98, 0.32, W, "gloss", 0, 3, 0.03, 0, 0, sf); k.box(0, 0.02, Z, 0.29, 0.04, 0.29, D); k.box(0, 0.775, Z + 0.163, 0.24, 0.25, 0.006, D, "gloss");
      for (const e of [-1, 1]) { const c = e < 0 ? 0x2b6fc4 : 0xc7342b, u = e * 0.062; k.cyl(u, 0.86, Z + 0.185, 0.014, 0.014, 0.05, 0xd8dcde, "gloss", Math.PI / 2, 0, 0, 12); k.cyl(u, 0.838, Z + 0.2, 0.009, 0.011, 0.04, 0xd8dcde, "gloss", 0, 0, 0, 10); k.pill(u, 0.885, Z + 0.2, 0.024, 0.014, 0.05, c, "gloss", -0.25, 2, 0.005); }
      k.pill(0, 0.672, Z + 0.2, 0.2, 0.02, 0.08, D, "gloss", 0, 2, 0.006); for (let i = 0; i < 7; i++) k.box(-0.075 + i * 0.025, 0.684, Z + 0.205, 0.006, 0.003, 0.058, 0x9aa1a7, "metal");
      k.box(0, 0.36, Z + 0.1605, 0.27, 0.52, 0.004, 0xdde1e2, "gloss"); k.cyl(0.105, 0.6, Z + 0.166, 0.006, 0.006, 0.01, glowOf(0x37d67a), "glow", Math.PI / 2, 0, 0, 8);
      k.lathe(0, 0.985, Z, [[0.13, 0], [0.125, 0.018], [0.08, 0.026], [0.066, 0.026]], W, "gloss", sg);
      const B = [[0.03, 0], [0.034, 0.03], [0.07, 0.06], [0.118, 0.085], [0.132, 0.11], [0.132, 0.16], [0.126, 0.17], [0.126, 0.18], [0.132, 0.19], [0.132, 0.25], [0.126, 0.26], [0.126, 0.27], [0.132, 0.28], [0.132, 0.36], [0.122, 0.395], [0.09, 0.41], [0, 0.402]];
      k.lathe(0, 1.0, Z, B, 0x9cc9e4, "glass", sg); k.lathe(0, 1.004, Z, B.slice(0, 11).map(function (p) { return [p[0] * 0.965, p[1]]; }).concat([[0, 0.26]]), 0xb4d6ea, "gloss", sg);
      k.cyl(0.187, 0.62, Z - 0.02, 0.041, 0.041, 0.36, 0xd8dcde, "glass", 0, 0, 0, 14); k.lathe(0.187, 0.42, Z - 0.02, [[0.026, 0], [0.036, 0.085], [0.038, 0.088], [0.038, 0.3]], 0xf4f4f0, "solid", 14); k.box(0.166, 0.62, Z - 0.02, 0.012, 0.3, 0.05, W, "gloss");
    }, x, y, z, face(fx, fz), [[0, 0.19, 0, 0.32, 1.0, 0.32]]);
  }
  // a janitor's bucket on castors with its press and a mop standing in it
  function mopbucket(box, x, y, z, fx, fz) {
    return !!stand(box, "mopbucket", function (k) {
      const Y = 0xe0b21c, G = 0x8a9097, sg = few() ? 12 : 22, D = 0x1c1e21;
      const tub = function (pts, c, kind) { const g = new window.THREE.LatheGeometry(pts.map(function (p) { return new window.THREE.Vector2(p[0], p[1]); }), sg); k.push(g, c, kind || "gloss", 0, 0.075, 0, 0, 0, 0, 1.32, 1, 1); };
      tub([[0.0005, 0], [0.115, 0], [0.125, 0.012], [0.15, 0.27], [0.162, 0.275], [0.162, 0.287], [0.146, 0.287], [0.128, 0.14], [0.0005, 0.14]], Y); tub([[0.0005, 0.2], [0.139, 0.2]], 0x6d7a78, "gloss");
      for (const a of [-1, 1]) for (const b of [-1, 1]) { k.cyl(a * 0.115, 0.03, b * 0.075, 0.028, 0.028, 0.018, D, "solid", 0, 0, Math.PI / 2, 12); k.box(a * 0.115, 0.065, b * 0.075, 0.03, 0.02, 0.03, G, "metal"); }
      k.box(0.115, 0.4, 0, 0.13, 0.1, 0.25, Y, "gloss"); k.box(0.115, 0.452, 0, 0.1, 0.006, 0.21, D); for (const e of [-1, 1]) k.box(0.115, 0.33, e * 0.128, 0.05, 0.14, 0.01, G, "metal"); k.tube([[0.16, 0.4, 0.14], [0.2, 0.6, 0.14], [0.22, 0.75, 0.13], [0.225, 0.76, 0.02]], 0.009, G, "metal", 10, 6); k.cyl(0.225, 0.76, -0.02, 0.014, 0.014, 0.09, D, "solid", Math.PI / 2, 0, 0, 10);
      k.cyl(-0.075, 0.92, 0, 0.012, 0.012, 1.3, 0xb68b52, "solid", 0, 0, 0.09, 10); k.box(-0.013, 0.29, 0, 0.05, 0.05, 0.12, 0x2b5a8c, "gloss", 0, 0, 0.09);
      for (let i = 0; i < (few() ? 7 : 14); i++) { const a = i * 2.4, r = 0.03 + (i % 4) * 0.012; k.tube([[-0.01, 0.275, (i % 5 - 2) * 0.02], [-0.01 + Math.cos(a) * r, 0.22, Math.sin(a) * r * 1.4], [-0.01 + Math.cos(a) * (r + 0.045), 0.212, Math.sin(a) * (r + 0.05)]], 0.008, i % 3 ? 0xd9d3c2 : 0xc4bda8, "solid", 5, 4); }
    }, x, y, z, face(fx, fz), [[0, 0, 0, 0.4, 0.45, 0.32]]);
  }
  CBZ.officeKit = { put: put, want: want, madeSteps: madeSteps, gather: gather, board: board, watercooler: watercooler, mopbucket: mopbucket, frame: frame, stand: stand, lectern: lectern, scanner: scanner, arch: arch, gate: gate, console: console1,
    extinguisher: extinguisher, snake: snake, filing: filing, lockers: lockers, deskwork: deskwork, carton: carton, rackbay: rackbay,
    toilet: toilet, vanity: vanity, stall: stall, pantry: pantry, chiller: chiller, switchgear: switchgear, airhandler: airhandler,
    fumehood: fumehood, microscope: microscope, glassware: glassware, crate: crate, settle: settle,
    stanchion: stanchion, traytable: traytable, cubbies: cubbies, guncabinet: guncabinet, worklight: worklight, footlocker: footlocker,
    ammocans: ammocans, radioset: radioset, messtable: messtable, wallclock: wallclock, boardtable: boardtable, mediaunit: mediaunit, downdesk: downdesk,
    redphone: redphone, pendant: pendant, badgecam: badgecam, cardpost: cardpost, packtable: packtable, foldtable: foldtable, labbench: labbench, bunk: bunk, sandbags: sandbags, serverRack: serverRack, vending: vending, aquarium: aquarium, safe: safe, picture: picture,
    glassPartition: glassPartition, glassMats: glassMats, colors: K };
})();
