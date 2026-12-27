/* ============================================================
   city/office_kit.js — office and tower equipment built from its real parts.

   The office programs (city/interior_programs.js) drew a server rack as one
   dark box with four LED strips on it, a vending machine as a grey box with
   a lit card, and so on: things you only knew by where they stood. This file
   holds those pieces built the way the real thing is built, at real sizes,
   so every program that needs one asks for it here instead of stacking two
   boxes again.

   Every piece draws through the HOST's box function (a building's lbox, the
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

  // ---- THE DRINKS MACHINE ---------------------------------------------------
  // A 0.95 x 0.8 m, 1.83 m cabinet on four feet: a lit front graphic panel set
  // into a framed door, a column of selection buttons with a price display,
  // the card reader and coin slot, the recessed delivery flap at knee height,
  // the vent grille at the bottom, the door's hinge and lock.
  function vending(box, x, y, z, fx, fz, o) {
    o = o || {};
    const F = frame(box, x, y, z, fx, fz);
    const W = 0.95, D = 0.8, H = 1.83, hw = W / 2, hd = D / 2;
    const lo = { cast: false };
    const body = o.body || K.vendBody;
    for (const a of [-1, 1]) for (const e of [-1, 1]) F.b(a * (hw - 0.07), e * (hd - 0.07), 0, 0.06, 0.05, 0.06, K.vendDark, lo);
    F.b(0, -0.03, 0.05, W, H - 0.05, D - 0.06, body, { cast: false, solid: !!o.solid });     // the cabinet
    F.b(0, hd - 0.02, 0.05, W, H - 0.05, 0.04, K.vendDark, lo);                              // the door
    // lit graphic panel in its frame (left 2/3 of the door)
    const pl = -0.12, pw = 0.62;
    F.b(pl, hd + 0.003, 0.62, pw + 0.04, 1.1, 0.012, K.vendTrim, lo);
    F.b(pl, hd + 0.011, 0.64, pw, 1.06, 0.006, K.vendPanel, { cast: false, emissive: K.vendPanel, ei: 0.45 });
    F.b(pl, hd + 0.016, 1.0, pw - 0.06, 0.32, 0.004, body, { cast: false, emissive: body, ei: 0.25 });   // the brand band
    // the selection column on the right: price window, 8 buttons, card reader, coin slot
    const cx = 0.33;
    F.b(cx, hd + 0.004, 0.55, 0.2, 1.16, 0.01, K.vendDark, lo);
    F.b(cx, hd + 0.011, 1.56, 0.14, 0.05, 0.006, K.ledG, { cast: false, emissive: K.ledG, ei: 0.6 });
    for (let b = 0; b < 8; b++) F.b(cx, hd + 0.014, 1.44 - b * 0.07, 0.1, 0.045, 0.012, K.vendTrim, lo);
    F.b(cx, hd + 0.016, 0.8, 0.12, 0.1, 0.03, 0x3a3d42, lo);                                // card reader
    F.b(cx, hd + 0.034, 0.86, 0.06, 0.012, 0.004, 0x7cf0a0, { cast: false, emissive: 0x7cf0a0, ei: 0.5 });
    F.b(cx, hd + 0.014, 0.68, 0.06, 0.03, 0.012, 0x6a6f74, lo);                             // coin slot
    // the delivery bay: a dark recess with its push flap
    F.b(pl, hd - 0.02, 0.2, 0.56, 0.26, 0.05, 0x0c0d0f, lo);
    F.b(pl, hd + 0.006, 0.36, 0.56, 0.03, 0.012, K.vendTrim, lo);
    F.b(pl, hd + 0.004, 0.22, 0.52, 0.13, 0.01, 0x3a3d42, lo);
    // vent grille and the lock
    for (let g = 0; g < 3; g++) F.b(0, hd + 0.004, 0.08 + g * 0.03, W - 0.2, 0.01, 0.006, K.vendDark, lo);
    F.b(cx, hd + 0.012, 0.44, 0.04, 0.06, 0.016, K.vendTrim, lo);
    F.b(-hw + 0.02, hd + 0.004, 0.3, 0.02, 1.3, 0.012, K.vendTrim, lo);                      // hinge side
    return true;
  }

  // ---- THE AQUARIUM ---------------------------------------------------------
  // A 2.0 m tank on its cabinet: the cabinet with two doors and a plinth, the
  // tank as four glass edges (black silicone frame) round the lit water, a
  // gravel bed with rocks and weed in it, and the hood with its light on top.
  function aquarium(box, x, y, z, fx, fz, o) {
    o = o || {};
    const F = frame(box, x, y, z, fx, fz);
    const L = o.len || 2.0, D = 0.55, hl = L / 2, hd = D / 2;
    const lo = { cast: false };
    const wood = o.wood != null ? o.wood : 0x4a3524;
    F.b(0, 0, 0, L - 0.06, 0.06, D - 0.06, 0x14181e, lo);                       // plinth
    F.b(0, 0, 0.06, L, 0.74, D, wood, { cast: false, solid: !!o.solid });       // cabinet
    for (let i = -1; i <= 1; i += 2) {
      F.b(i * L / 4, hd + 0.004, 0.1, L / 2 - 0.04, 0.66, 0.008, wood, lo);     // its doors
      F.b(i * 0.06, hd + 0.016, 0.4, 0.02, 0.14, 0.016, 0xb99347, lo);         // pulls
    }
    F.b(0, 0, 0.8, L + 0.02, 0.03, D + 0.02, wood, lo);                         // cabinet top
    // the tank: black corner posts and top/bottom rims, the water inside
    const tb = 0.83, th = 0.82;
    for (const a of [-1, 1]) for (const e of [-1, 1]) F.b(a * (hl - 0.015), e * (hd - 0.015), tb, 0.03, th, 0.03, 0x101317, lo);
    for (const e of [-1, 1]) {
      F.b(0, e * (hd - 0.015), tb, L, 0.03, 0.03, 0x101317, lo);
      F.b(0, e * (hd - 0.015), tb + th - 0.03, L, 0.03, 0.03, 0x101317, lo);
    }
    F.b(0, 0, tb + 0.03, L - 0.06, 0.07, D - 0.06, 0xc9b88a, lo);                // gravel bed
    F.b(0, 0, tb + 0.1, L - 0.06, th - 0.2, D - 0.06, 0x2e6f86, { cast: false, emissive: 0x2e6f86, ei: 0.55 });   // the water
    // rocks and weed standing in the gravel, proud of the front glass by nothing
    F.b(-hl * 0.5, -0.05, tb + 0.1, 0.32, 0.18, 0.2, 0x5a5650, lo);
    F.b(-hl * 0.42, -0.08, tb + 0.28, 0.18, 0.1, 0.14, 0x6a655c, lo);
    F.b(hl * 0.45, -0.1, tb + 0.1, 0.22, 0.12, 0.16, 0x5a5650, lo);
    for (let i = 0; i < 5; i++) F.b(-hl * 0.7 + i * L * 0.32, -0.12 + (i % 2) * 0.06, tb + 0.1, 0.04, 0.28 + (i % 3) * 0.12, 0.04, 0x3f9a4f, lo);
    // the hood and its light bar
    F.b(0, 0, tb + th, L + 0.02, 0.09, D + 0.02, 0x14181e, lo);
    F.b(0, hd + 0.012, tb + th + 0.03, L - 0.3, 0.02, 0.004, 0xeef2ff, { cast: false, emissive: 0xeef2ff, ei: 0.6 });
    return true;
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

  // ---- A FRAMED PICTURE on a wall: moulding, mount, the picture --------------
  function picture(box, x, y, z, fx, fz, o) {
    o = o || {};
    const F = frame(box, x, y, z, fx, fz);
    const W = o.w || 0.62, H = o.h || 0.46, yb = o.yb != null ? o.yb : 1.75;
    const lo = { cast: false };
    const mould = o.frame != null ? o.frame : 0xb99347;
    F.b(0, 0.015, yb, W, H, 0.03, mould, lo);
    F.b(0, 0.032, yb + 0.04, W - 0.08, H - 0.08, 0.006, 0xefe9da, lo);              // the mount
    F.b(0, 0.037, yb + 0.08, W - 0.18, H - 0.16, 0.004, o.art != null ? o.art : 0x3a5a6a, lo);
    F.b(-W * 0.12, 0.04, yb + 0.1, (W - 0.18) * 0.5, (H - 0.16) * 0.45, 0.003, o.art2 != null ? o.art2 : 0x8a6a3a, lo);
    return true;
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

  CBZ.officeKit = { frame: frame, serverRack: serverRack, vending: vending, aquarium: aquarium, safe: safe, picture: picture,
    glassPartition: glassPartition, glassMats: glassMats, colors: K };
})();
