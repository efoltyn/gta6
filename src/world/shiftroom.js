/* ============================================================
   world/shiftroom.js — THE THINGS AN OFFICER'S DAY IS MADE OF.

   The prison had a staff room with nothing in it an officer needs. This puts
   them there, and the two things his rounds turn up:

     the GEAR CABINET  on the staff room wall, doors open: keys on numbered
                       hooks, radios in their charger, issue sprays in a rack.
                       One of each is yours and is its own mesh: it is gone
                       from the hook while you carry it.
     the TIME CLOCK    beside it, with the card rack; your card is a mesh.
     the DROP BOX      under the cabinet, steel, slotted and locked: where
                       what you took off a man goes.
     the DOOR CONSOLE  on the wing officer's desk: the lever that racks the
                       ground tier.
     the DUMMY         a made-up bed: a blanket over rolled clothes and a
                       painted papier-mache head on the pillow, face to the
                       wall. One, moved to whichever bunk needs it. Its
                       blanket pulls off, its head rolls.

   CBZ.shiftRoom = {
     at      { keys, radio, spray, card, drop, panel }  where a hand goes
     mesh    { keys, radio, spray, card }               yours
     lever(k)                                           the console's lever, 0 shut .. 1 open
     sergeant, line[], you, stand                       where people stand ({x, z, ry})
     dummy.show(cell) / dummy.pull() / dummy.hide() / dummy.cell
     stash(cell, key) -> {x, y, z, nx, nz}   "mattress" | "toilet" | "shelf" | "pillow"
   }
   A prison builder (core/prisonlazy.js), after world/adminwing.js whose room it
   furnishes: it looks for wall that nothing already stands against. All of it
   is placed by hand or by hash; nothing here is random. No lights.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.definePrison) return;
  CBZ.definePrison("world/shiftroom.js", function () {
    const THREE = window.THREE, PD = CBZ.prisonDress, CB = CBZ.cellblock;
    if (!THREE || !PD || !PD.Paint || !CBZ.WORLD || !CBZ.WORLD.adminWing || !CB || !CB.cells) return;
    const ROOT = CBZ.prisonRoot || CBZ.scene, HALF = Math.PI / 2, FL = 0.06;
    // the staff room's wall faces (world/adminwing.js), and its door
    const R = { x0: -6.8, x1: 5.8, z0: -63.7, z1: -49.6, door: -1.6 };
    const STEEL = 0x6d757e, STEEL_D = 0x4a5159, DARK = 0x1c1e22, BRASS = 0xc9a44a, NICKEL = 0xaab2ba;

    // ---- clear floor ---------------------------------------------------
    function clear(x0, x1, z0, z1) {
      const L = CBZ.colliders || [];
      for (let i = 0; i < L.length; i++) {
        const c = L[i];
        if (!c || (c.y0 != null && c.y0 > 1.9) || (c.y1 != null && c.y1 < 0.12)) continue;
        if (c.maxX > x0 && c.minX < x1 && c.maxZ > z0 && c.minZ < z1) return false;
      }
      return true;
    }
    function spot(x, z, ry, r) {
      r = r || 0.36;
      for (let k = 0; k < 40; k++) {
        const a = k * 2.399963, d = 0.16 * Math.sqrt(k), px = x + Math.cos(a) * d * 1.6, pz = z + Math.sin(a) * d * 1.6;
        if (px > R.x0 + 0.5 && px < R.x1 - 0.5 && pz > R.z0 + 0.5 && pz < R.z1 - 0.5 && clear(px - r, px + r, pz - r, pz + r)) return { x: px, z: pz, ry: ry };
      }
      return { x: x, z: z, ry: ry };
    }

    /* WHERE THE CABINET HANGS. Wall that is free, near the door, 3 m of it.
       c = the middle of the run; n = out of the wall. */
    const W = 2.95, TRY = [];
    for (let i = 0; i < 9; i++) TRY.push({ x: R.x0, z: R.z1 - 1.75 - i * 0.55, nx: 1, nz: 0 });
    for (let i = 0; i < 6; i++) TRY.push({ x: R.door + 2.2 + i * 0.5, z: R.z1, nx: 0, nz: -1 });
    for (let i = 0; i < 4; i++) TRY.push({ x: R.door - 2.2 - i * 0.4, z: R.z1, nx: 0, nz: -1 });
    let at = null;
    for (const t of TRY) {
      const a = t.nx ? [t.x + 0.02, t.x + 1.0, t.z - W / 2, t.z + W / 2] : [t.x - W / 2, t.x + W / 2, t.z - 1.0, t.z - 0.02];
      if (!clear(a[0], a[1], a[2], a[3])) continue;
      at = t; break;
    }
    if (!at) at = TRY[2];
    const ry = Math.atan2(at.nx, at.nz);                    // local +z out of the wall, +x along it
    const c = Math.cos(ry), s = Math.sin(ry);
    const world = (u, y, o) => ({ x: at.x + u * c + o * s, y: y, z: at.z - u * s + o * c });
    function place(P, u, y, o) { const w = world(u, y, o), m = P.mesh(w.x, w.y, w.z, ry); if (m) m.castShadow = false; return m; }
    function own(P, u, y, o) {                              // yours: never merged into the room
      const m = place(P, u, y, o);
      if (m) { m.userData.mover = true; m.userData.noMerge = true; }
      return m;
    }

    // ---- the cabinet: a shallow steel box, its two leaves folded back flat
    const CW = 1.44, CH = 0.98, CD = 0.15, CY = 1.52, U0 = -0.31;
    (function cabinet() {
      const P = new PD.Paint(), z = CD / 2;
      P.box(0, 0, 0.008, CW, CH, 0.016, STEEL);                                          // back
      for (const k of [-1, 1]) {
        P.box(k * (CW / 2 - 0.009), 0, z, 0.018, CH, CD, STEEL);                          // sides
        P.box(0, k * (CH / 2 - 0.009), z, CW, 0.018, CD, STEEL);                          // top, bottom
        // a leaf swung right round, flat to the wall beside it
        P.box(k * (CW / 2 + 0.22), 0, 0.022, 0.40, CH, 0.02, STEEL);
        P.box(k * (CW / 2 + 0.22), 0, 0.034, 0.36, CH - 0.05, 0.004, STEEL_D);
        for (const hy of [-0.36, 0.36]) P.cyl(k * (CW / 2 + 0.004), hy, 0.03, 0.009, 0.009, 0.08, NICKEL, 8);
      }
      P.box(-CW / 2 + 0.64, 0, z - 0.01, 0.012, CH - 0.03, CD - 0.03, STEEL_D);            // the partition
      // KEYS, left: three rails of hooks, a stamped brass chit where a set is out
      P.box(-0.39, 0, 0.02, 0.60, CH - 0.05, 0.006, 0x3b4148);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) {
        const u = -0.63 + i * 0.12, y = 0.34 - r * 0.30, mine = r === 1 && i === 2;
        P.box(u, y + 0.035, 0.026, 0.05, 0.022, 0.003, 0xe6e0ce);
        P.cyl(u, y, 0.05, 0.004, 0.004, 0.056, NICKEL, 6, HALF);
        if (mine) continue;
        if ((r * 5 + i) % 4 === 1) { P.cyl(u, y - 0.028, 0.064, 0.02, 0.02, 0.003, BRASS, 16, HALF); continue; }   // out: his chit
        P.add(new THREE.TorusGeometry(0.026, 0.0028, 5, 16).translate(u, y - 0.028, 0.066), NICKEL);
        for (let k = 0; k < 3; k++) {
          P.box(u - 0.016 + k * 0.016, y - 0.094 - (k % 2) * 0.006, 0.066 + k * 0.004, 0.011, 0.074, 0.0026, k % 2 ? BRASS : NICKEL, 0);
        }
      }
      // RADIOS, right, top: the charger with its wells and a lamp to each
      P.box(0.33, 0.06, 0.075, 0.72, 0.06, 0.12, DARK);
      for (let i = 0; i < 6; i++) {
        const u = 0.045 + i * 0.114;
        P.box(u, 0.095, 0.075, 0.078, 0.02, 0.07, 0x2b2e33);
        P.box(u, 0.062, 0.1365, 0.012, 0.006, 0.002, i === 4 ? 0xc8842c : 0x57b368);
        if (i === 1 || i === 4) continue;                                                 // yours, and one that is out
        radio(P, u, 0.105, 0.075);
      }
      // SPRAYS, right, below: a rack of holes, a can standing in each
      P.box(0.33, -0.33, 0.075, 0.72, 0.02, 0.12, STEEL_D);
      P.box(0.33, -0.24, 0.075, 0.72, 0.012, 0.12, STEEL_D);
      for (let i = 0; i < 6; i++) if (i !== 2 && i !== 5) can(P, 0.045 + i * 0.114, -0.32, 0.075);
      place(P, U0, CY, 0);
    })();
    function radio(P, u, y, z) {
      P.box(u, y + 0.07, z, 0.058, 0.14, 0.036, 0x191b1f);
      P.box(u, y + 0.105, z + 0.0185, 0.04, 0.03, 0.002, 0x3d4a45);                        // its window
      for (let k = 0; k < 4; k++) P.box(u, y + 0.03 + k * 0.011, z + 0.0185, 0.04, 0.004, 0.002, 0x0d0e10);
      P.cyl(u - 0.018, y + 0.15, z, 0.008, 0.009, 0.022, 0x26282d, 10);
      P.cyl(u + 0.018, y + 0.205, z, 0.004, 0.0055, 0.13, 0x0f1012, 8);
    }
    function can(P, u, y, z) {
      P.cyl(u, y + 0.056, z, 0.0185, 0.0185, 0.112, 0x1a1c1f, 16);
      P.cyl(u, y + 0.066, z, 0.0189, 0.0189, 0.034, 0xb8461c, 16);
      P.cyl(u, y + 0.12, z, 0.014, 0.014, 0.018, DARK, 14);
      P.box(u, y + 0.134, z + 0.004, 0.016, 0.012, 0.03, 0x24262a);
    }
    const mesh = {};
    (function yours() {
      let P = new PD.Paint();
      P.add(new THREE.TorusGeometry(0.034, 0.0034, 6, 20), NICKEL);
      for (let k = 0; k < 5; k++) {
        const a = -0.5 + k * 0.25;
        P.add(new THREE.BoxGeometry(0.013, 0.082, 0.003).translate(0, -0.074, 0).rotateZ(a).translate(0, 0, (k - 2) * 0.004), k % 2 ? BRASS : NICKEL);
        P.add(new THREE.CylinderGeometry(0.011, 0.011, 0.003, 12).rotateX(HALF).translate(0, -0.038, 0).rotateZ(a).translate(0, 0, (k - 2) * 0.004), k % 2 ? BRASS : NICKEL);
      }
      mesh.keys = own(P, U0 - 0.39, CY + 0.012, 0.068);
      P = new PD.Paint(); radio(P, 0, 0, 0);
      mesh.radio = own(P, U0 + 0.159, CY + 0.105, 0.075);
      P = new PD.Paint(); can(P, 0, 0, 0);
      mesh.spray = own(P, U0 + 0.273, CY - 0.32, 0.075);
    })();

    // ---- the drop box: steel, bolted under the cabinet, a slot and a hasp
    (function dropBox() {
      const P = new PD.Paint();
      P.box(0, 0, 0.15, 0.46, 0.42, 0.28, STEEL_D);
      P.box(0, 0, 0.292, 0.42, 0.38, 0.006, STEEL);
      P.box(0, 0.12, 0.297, 0.30, 0.035, 0.006, 0x0c0d0f);                                 // slot
      P.box(0, 0.146, 0.31, 0.32, 0.012, 0.03, NICKEL);                                    // its lip
      P.box(0.15, -0.03, 0.302, 0.05, 0.03, 0.014, NICKEL);
      P.box(0.15, -0.065, 0.312, 0.032, 0.036, 0.016, BRASS);                              // padlock
      P.add(new THREE.TorusGeometry(0.012, 0.003, 5, 10, Math.PI).translate(0.15, -0.048, 0.312), NICKEL);
      place(P, U0, 0.74, 0);
    })();

    // ---- the time clock and its card rack
    const CKU = 0.99;
    (function timeClock() {
      const P = new PD.Paint();
      P.box(0, 0, 0.09, 0.27, 0.36, 0.17, 0x7c8379);
      P.box(0, 0.04, 0.178, 0.24, 0.24, 0.006, 0x3a3f3c);
      P.cyl(0, 0.07, 0.183, 0.083, 0.083, 0.008, 0xefebdf, 28, HALF);
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; P.box(Math.sin(a) * 0.07, 0.07 + Math.cos(a) * 0.07, 0.188, 0.004, 0.004 + (i % 3 ? 0 : 0.008), 0.002, 0x15171a); }
      P.box(0, -0.10, 0.20, 0.13, 0.03, 0.06, DARK);                                       // the throat the card drops in
      P.box(0, -0.083, 0.203, 0.095, 0.006, 0.05, 0x07080a);
      P.box(0.09, -0.15, 0.178, 0.04, 0.02, 0.01, NICKEL);
      place(P, CKU, 1.42, 0);
      const Q = new PD.Paint();                                                            // the rack: two columns of pockets
      Q.box(0, 0, 0.014, 0.25, 0.62, 0.028, STEEL_D);
      for (let col = 0; col < 2; col++) for (let r = 0; r < 6; r++) {
        const u = -0.06 + col * 0.12, y = 0.25 - r * 0.1;
        Q.box(u, y - 0.03, 0.036, 0.1, 0.05, 0.012, STEEL);
        if (!(col === 0 && r === 2) && (col * 6 + r) % 5 !== 3) Q.box(u, y + 0.01, 0.03, 0.084, 0.085, 0.002, 0xe8dfc4);
      }
      place(Q, CKU + 0.32, 1.45, 0);
      const C = new PD.Paint();
      C.box(0, 0, 0, 0.084, 0.16, 0.0016, 0xefe6cb);
      C.box(0, 0.062, 0.0012, 0.084, 0.02, 0.0006, 0x9c3a2a);
      for (let i = 0; i < 6; i++) C.box(0, 0.03 - i * 0.016, 0.0012, 0.072, 0.001, 0.0006, 0x8a9aa8);
      mesh.card = own(C, CKU + 0.26, 1.45 + 0.03, 0.031);
    })();
    // hands of the time clock: the one clock (core/daynight.js) moves them
    const hands = [0.046, 0.066].map(function (len, i) {
      const P = new PD.Paint();
      P.box(0, len / 2, 0, i ? 0.0045 : 0.007, len, 0.002, 0x111316);
      return own(P, CKU, 1.49, 0.191 + i * 0.002);
    });
    CBZ.onUpdate(21.46, function () {
      if (!CBZ.clock || !CBZ.game || CBZ.game.mode !== "escape") return;
      const H = CBZ.clock.hands();
      hands[0].rotation.set(0, ry, 0); hands[0].rotateZ(-H.h);
      hands[1].rotation.set(0, ry, 0); hands[1].rotateZ(-H.m);
    });

    /* ---- THE DOOR CONSOLE, on the wing officer's desk (world/cellblock.js
       officerPost: top 0.78, the desk's front edge at z -42.15). A sloped steel
       face, a tag and a lamp to each row, one guarded lever that throws the
       ground tier. */
    const PX = 1.18, PZ = -42.42, PY = 0.785;
    let lever = null, leverK = 0;
    (function consoleBox() {
      const P = new PD.Paint();
      P.box(0, 0.05, 0, 0.42, 0.10, 0.26, STEEL_D);
      P.add(new THREE.BoxGeometry(0.42, 0.012, 0.275).rotateX(0.34).translate(0, 0.142, 0.0), STEEL);
      P.add(new THREE.BoxGeometry(0.42, 0.1, 0.012).translate(0, 0.135, -0.125), STEEL_D);
      for (let i = 0; i < 3; i++) {
        P.add(new THREE.BoxGeometry(0.05, 0.004, 0.018).rotateX(0.34).translate(-0.13 + i * 0.09, 0.158, -0.07), 0xe6e0ce);
        P.add(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 10).rotateX(0.34).translate(-0.13 + i * 0.09, 0.149, -0.035), 0x9c3a2a);
      }
      P.add(new THREE.BoxGeometry(0.055, 0.006, 0.17).rotateX(0.34).translate(0.14, 0.151, 0), 0x0c0d0f);   // the slot
      for (const k of [-1, 1]) P.add(new THREE.BoxGeometry(0.006, 0.03, 0.17).rotateX(0.34).translate(0.14 + k * 0.034, 0.165, 0), NICKEL);
      const b = P.mesh(PX, PY, PZ, 0); if (b) b.castShadow = false;
      const L = new PD.Paint();
      L.cyl(0, 0.055, 0, 0.007, 0.008, 0.11, NICKEL, 10);
      L.add(new THREE.SphereGeometry(0.02, 12, 9).translate(0, 0.118, 0), 0xa8281c);
      lever = L.mesh(PX + 0.14, PY + 0.15, PZ, 0);
      if (lever) { lever.userData.mover = true; lever.userData.noMerge = true; lever.rotation.x = -0.45; }
    })();
    function setLever(k) { leverK = k; if (lever) lever.rotation.x = -0.45 + k * 1.1; }

    // ---- WHERE THEY STAND: the sergeant with his back to the muster board
    // (x 5.75, z -55.5), his officers in a line facing him, a gap for you
    const sergeant = spot(4.55, -55.5, -HALF);
    const line = [spot(2.3, -54.05, HALF), spot(2.3, -56.95, HALF), spot(2.2, -58.2, HALF)];
    const you = spot(2.1, -55.45, HALF);
    const st = world(U0 + 0.3, 0, 0.75), stand = spot(st.x, st.z, Math.atan2(-at.nx, -at.nz), 0.3);

    /* ---- THE DUMMY. The blanket is a grid laid over a man's outline that is
       not a man: shoulders, a dip, hips, two legs gone to one ridge. Rough, on
       purpose: he had socks and a towel to work with. A second set of points is
       the same cloth hauled down to the foot of the bed. */
    const NU = 15, NV = 26, BL = 1.62, BWd = 1.02;
    let DM = null;
    function blanketGeo() {
      const A = new Float32Array(NU * NV * 3), B = new Float32Array(NU * NV * 3), idx = [];
      const g = (x, m, w) => Math.exp(-((x - m) * (x - m)) / (w * w));
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
        const u = i / (NU - 1) * 2 - 1, v = j / (NV - 1), o = (j * NU + i) * 3, z = -BL / 2 + v * BL;
        const body = 0.235 * g(v, 0.09, 0.13) + 0.15 * g(v, 0.27, 0.14) + 0.205 * g(v, 0.47, 0.15) + 0.115 * g(v, 0.72, 0.17) + 0.10 * g(v, 0.92, 0.12);
        const width = 0.36 + 0.10 * g(v, 0.1, 0.16) + 0.04 * g(v, 0.47, 0.18) - 0.05 * v, off = 0.05 * Math.sin(v * 5.2);
        const k = Math.max(0, 1 - Math.pow(Math.abs(u - off) / (width / (BWd / 2)), 2.4));
        const wr = 0.012 * Math.sin(u * 7 + v * 19) + 0.009 * Math.sin(u * 15 - v * 11) + 0.007 * (CBZ.hash01 ? CBZ.hash01(i, j, 5519) - 0.5 : 0);
        let y = body * Math.sqrt(k) + 0.015 + wr * (0.4 + 0.6 * k), x = u * BWd / 2;
        if (Math.abs(u) > 0.93) { x = Math.sign(u) * 0.505; y = -0.13 - 0.02 * Math.sin(v * 23); }          // over the edge
        A[o] = x; A[o + 1] = y; A[o + 2] = z;
        const q = 0.55 + v * 0.42;                                                          // hauled down: bunched, folded on itself
        B[o] = u * BWd * 0.47 + 0.03 * Math.sin(v * 17); B[o + 1] = 0.03 + 0.085 * Math.abs(Math.sin(v * 15 + u * 1.7)) + wr; B[o + 2] = -BL / 2 + q * BL;
      }
      for (let j = 0; j < NV - 1; j++) for (let i = 0; i < NU - 1; i++) { const a = j * NU + i, b = a + 1, d = a + NU, e = d + 1; idx.push(a, d, b, b, d, e); }
      const G = new THREE.BufferGeometry();
      G.setAttribute("position", new THREE.BufferAttribute(A.slice(), 3));
      G.setIndex(idx); G.computeVertexNormals();
      return { g: G, A: A, B: B };
    }
    function buildDummy() {
      const root = new THREE.Group(); root.visible = false; root.userData.mover = true;
      const bg = blanketGeo(), cloth = new THREE.Mesh(bg.g, new THREE.MeshLambertMaterial({ color: 0x5c6470, side: THREE.DoubleSide }));
      cloth.position.set(0, 0.0, 0.28); cloth.castShadow = false; cloth.receiveShadow = true; root.add(cloth);
      // what is under it: rolled orange, a towel, a laundry bag
      const P = new PD.Paint();
      P.cyl(0.02, 0.075, -0.33, 0.085, 0.085, 0.44, 0xc8682a, 14, 0, HALF);
      P.cyl(-0.02, 0.065, -0.10, 0.07, 0.075, 0.36, 0xb9b3a4, 14, 0, HALF);
      P.cyl(0.03, 0.08, 0.14, 0.088, 0.088, 0.42, 0xc8682a, 14, 0, HALF);
      P.cyl(0.0, 0.055, 0.62, 0.058, 0.062, 0.82, 0x8d8f86, 14, HALF, 0);
      root.add(new THREE.Mesh(P.geometry(), PD.vcMat()));
      // the head: paper and flour, a coat of floor paint near enough to skin,
      // hair off the barber's floor glued on in clumps, an ear, no face he
      // thought anyone would see
      const H = new PD.Paint(), sg = new THREE.SphereGeometry(0.098, 18, 14).scale(0.86, 1.12, 1.02);
      const sp = sg.attributes.position;
      for (let i = 0; i < sp.count; i++) { const h = 1 + 0.05 * (CBZ.hash01 ? CBZ.hash01(i * 0.7, sp.getY(i) * 9, 77) - 0.5 : 0); sp.setXYZ(i, sp.getX(i) * h, sp.getY(i) * h, sp.getZ(i) * h); }
      sg.computeVertexNormals(); H.add(sg, 0xc79a78);
      H.add(new THREE.SphereGeometry(0.018, 8, 6).scale(0.5, 1.3, 1).translate(-0.082, 0.0, 0.0), 0xb98a69);
      H.add(new THREE.SphereGeometry(0.018, 8, 6).scale(0.5, 1.3, 1).translate(0.082, 0.0, 0.0), 0xb98a69);
      H.add(new THREE.ConeGeometry(0.016, 0.034, 6).rotateX(HALF).translate(0, -0.01, 0.105), 0xc79a78);
      H.box(-0.032, 0.022, 0.091, 0.026, 0.005, 0.006, 0x3a2a20); H.box(0.032, 0.022, 0.091, 0.026, 0.005, 0.006, 0x3a2a20);
      for (let i = 0; i < 46; i++) {
        const r1 = CBZ.hash01 ? CBZ.hash01(i, 3, 901) : 0.5, r2 = CBZ.hash01 ? CBZ.hash01(i, 7, 902) : 0.5, th = r1 * 6.283, ph = r2 * 1.35;
        const x = Math.sin(ph) * Math.cos(th), y = Math.cos(ph), z = Math.sin(ph) * Math.sin(th);
        if (z > 0.62) continue;
        H.add(new THREE.BoxGeometry(0.036, 0.014, 0.03).rotateY(th * 3).rotateX(ph * 0.8).translate(x * 0.087, 0.004 + y * 0.112, z * 0.1), i % 3 ? 0x2c2119 : 0x37291f);
      }
      const head = new THREE.Mesh(H.geometry(), PD.vcMat()); head.castShadow = true; root.add(head);
      root.traverse(function (o) { o.userData.mover = true; o.userData.noMerge = true; });
      ROOT.add(root);
      return { root: root, cloth: cloth, geo: bg, head: head, k: 0, pulling: false, t: 0, cell: null, v: null };
    }
    const HEAD0 = { x: 0.02, y: 0.205, z: -0.98 };
    function layHead() { const h = DM.head; h.position.set(HEAD0.x, HEAD0.y, HEAD0.z); h.rotation.set(-HALF + 0.12, 0, DM.wall * 1.15); }     // on its side, nose to the wall
    function morph(k) {
      const p = DM.geo.g.attributes.position, A = DM.geo.A, B = DM.geo.B;
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
        const o = (j * NU + i) * 3, lag = Math.max(0, Math.min(1, k * 1.5 - (j / NV) * 0.5)), e = lag * lag * (3 - 2 * lag), lift = 0.16 * Math.sin(Math.PI * lag);
        p.array[o] = A[o] + (B[o] - A[o]) * e; p.array[o + 1] = A[o + 1] + (B[o + 1] - A[o + 1]) * e + lift; p.array[o + 2] = A[o + 2] + (B[o + 2] - A[o + 2]) * e;
      }
      p.needsUpdate = true; DM.geo.g.computeVertexNormals();
    }
    const dummy = {
      cell: null,
      show: function (cell) {
        if (!cell || !cell.bunk) return false;
        if (!DM) DM = buildDummy();
        const b = cell.bunk;
        DM.wall = b.x < cell.x ? -1 : 1;                                       // which side of the bunk is masonry
        DM.root.position.set(b.x, b.top, b.z); DM.root.visible = true;
        if (b.cover && b.cover.color != null) DM.cloth.material.color.setHex(b.cover.color);
        DM.k = 0; DM.pulling = false; DM.t = 0; DM.v = null; morph(0); layHead();
        dummy.cell = cell; dummy.pulled = false;
        return true;
      },
      hide: function () { if (DM) DM.root.visible = false; dummy.cell = null; dummy.pulled = false; },
      pull: function () { if (!DM || !dummy.cell || DM.pulling || dummy.pulled) return false; DM.pulling = true; DM.t = 0; return true; },
      at: function () { return dummy.cell ? { x: dummy.cell.bunk.x - DM.wall * 0.42, y: dummy.cell.bunk.top + 0.14, z: dummy.cell.bunk.z - 0.45 } : null; },
      head: function () { return DM && DM.root.visible ? DM.head : null; },
      pulled: false,
    };
    CBZ.onUpdate(21.47, function (dt) {
      if (!DM || !DM.pulling) return;
      DM.t += dt;
      DM.k = Math.min(1, DM.t / 0.62); morph(DM.k);
      const h = DM.head;
      if (DM.t > 0.2 && !DM.v) DM.v = { x: -DM.wall * 0.75, y: 0.7, z: 0.35, b: 0 };
      if (DM.v) {
        // dragged off the pillow, over the rail, onto the concrete, and it rolls
        const v = DM.v, floor = dummy.cell.fy + 0.098 - DM.root.position.y, edge = Math.abs(h.position.x) < 0.56;
        v.y -= 9.8 * dt;
        h.position.x += v.x * dt; h.position.y += v.y * dt; h.position.z += v.z * dt;
        h.rotation.z -= v.x * 9 * dt; h.rotation.x += v.z * 7 * dt;
        const lo = edge ? 0.1 : floor;
        if (h.position.y < lo) {
          h.position.y = lo;
          if (!edge && v.y < -0.6) { if (CBZ.worldSfx) CBZ.worldSfx("thud", dummy.cell.x, dummy.cell.z, { ref: 7, volume: 0.6 }); }
          v.y = v.y < -0.8 ? -v.y * 0.24 : 0;
          if (!edge) { v.x *= Math.exp(-3.2 * dt - 0.12); v.z *= Math.exp(-3.2 * dt - 0.12); }
        }
        if (DM.t > 2.6) { DM.pulling = false; dummy.pulled = true; }
      }
    });

    // ---- WHERE A MAN HIDES A THING IN A CELL, off the fittings' own places
    // (world/cellblock.js fitOutCell). n = which way a hand comes at it from.
    function stash(cell, key) {
      const b = cell.bunk, side = b.x < cell.x ? 1 : -1, north = cell.dz !== 0;
      const inx = cell.dx !== 0 ? -cell.dx : 0, inz = cell.dz !== 0 ? -cell.dz : 0, IN = 0.32;
      const tx = north ? cell.x + (cell.hx - 0.55) : cell.x + inx * (cell.hx - IN), tz = north ? cell.z + inz * (cell.hz - IN) : cell.z + (cell.hz - 0.55);
      const wx = north ? tx : tx + inx * IN, wz = north ? tz + inz * IN : tz;
      if (key === "mattress") return { x: b.x + side * 0.47, y: b.top - 0.165, z: b.z + 0.25, nx: side, nz: 0 };
      if (key === "pillow") return { x: b.x + side * 0.24, y: b.top + 0.045, z: b.z - 0.80, nx: side, nz: 0 };
      if (key === "toilet") return { x: tx - inx * 0.02 + (north ? -0.27 : 0), y: cell.fy + 0.10, z: tz - inz * 0.02 + (north ? 0 : -0.27), nx: north ? -1 : -inx, nz: north ? 0 : -1 };
      return { x: wx - inx * 0.20, y: cell.fy + 1.67, z: wz - inz * 0.20, nx: -inx, nz: -inz };
    }

    // HE COMES ON IN HERE (entities/player.js COP_SPAWN): inside the staff room's
    // door, not out on the yard with the block's keys already on his belt
    const inn = spot(-0.5, -51.3, 0);
    if (CBZ.COP_SPAWN) CBZ.COP_SPAWN.set(inn.x, 0, inn.z);

    const face = (u, y, o) => { const w = world(u, y, o); w.nx = at.nx; w.nz = at.nz; return w; };
    CBZ.shiftRoom = {
      at: { keys: face(U0 - 0.39, CY - 0.02, 0.09), radio: face(U0 + 0.159, CY + 0.17, 0.10), spray: face(U0 + 0.273, CY - 0.26, 0.10),
        card: face(CKU, 1.34, 0.22), drop: face(U0, 0.86, 0.31), panel: { x: PX + 0.14, y: PY + 0.24, z: PZ, nx: 0, nz: 1 } },
      mesh: mesh, wall: at, stand: stand, sergeant: sergeant, line: line, you: you,
      lever: setLever, leverAt: function () { return leverK; }, dummy: dummy, stash: stash, room: R,
    };
    if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { CBZ.shiftRoom = null; DM = null; });
  });
})();
