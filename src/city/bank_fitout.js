/* ============================================================
   city/bank_fitout.js — what a bank is furnished with.

   city/bank.js lays the branch out (CBZ.bankPlan) and owns the money, the
   people and the vault door. This file is only the things that stand in the
   rooms, each built from the parts the real one has and drawn into a
   CBZ.storeFixtureKit frame (city/gunstore.js), so a whole hall of them
   merges into about five draw calls:

     queue posts with belts      the writing stand for slips
     tandem waiting seats        the leaflet rack, the wall clock
     the officers' desk screens  a staff work desk and its chair
     filing cabinets             the cash room's counting table
     the caged cash cart         a wall of safe deposit boxes
     the exchange rate board

   Frame convention (the kit's): local +X runs along the piece, local +Z is
   its front (toward whoever uses it), y is up from the frame's own y.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const CHROME = 0xc4c9cf, STEEL = 0x8f979f, STEELD = 0x4b525a, DARK = 0x1c1e22;
  const WAL = 0x4a2e1c, WALD = 0x35200f, BRASS = 0xc9a24a, INLAY = 0x1e3a2c;
  const NAVY = 0x1b2b52, PAPER = 0xf1ede0;
  const K = {};

  // ---- THE QUEUE: a post on a weighted base with a belt cassette on top ----
  K.stanchion = function (k, x, z) {
    k.cyl(x, 0.012, z, 0.17, 0.18, 0.024, CHROME, "metal", 0, 0, 0, 20);
    k.cyl(x, 0.046, z, 0.06, 0.168, 0.044, CHROME, "metal", 0, 0, 0, 20);
    k.cyl(x, 0.5, z, 0.023, 0.023, 0.87, CHROME, "metal", 0, 0, 0, 10);
    k.cyl(x, 0.96, z, 0.043, 0.043, 0.11, 0x24272b, "gloss", 0, 0, 0, 12);
    k.cyl(x, 1.021, z, 0.03, 0.043, 0.012, CHROME, "metal", 0, 0, 0, 12);
  };
  // the belt pulled from one post's cassette to the next post's catch
  K.belt = function (k, x0, z0, x1, z1, col) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) - 0.07;
    if (len < 0.1) return;
    const yaw = Math.atan2(-dz, dx);
    k.box((x0 + x1) / 2, 0.96, (z0 + z1) / 2, len, 0.05, 0.004, col == null ? NAVY : col, "solid", 0, yaw, 0);
    k.box((x0 + x1) / 2, 0.96, (z0 + z1) / 2, len, 0.012, 0.005, 0xd9dde2, "solid", 0, yaw, 0);
  };
  // a post that carries a framed notice instead of a belt (the head of a queue)
  K.signPost = function (k, x, z, yaw) {
    k.cyl(x, 0.012, z, 0.17, 0.18, 0.024, CHROME, "metal", 0, 0, 0, 20);
    k.cyl(x, 0.046, z, 0.06, 0.168, 0.044, CHROME, "metal", 0, 0, 0, 20);
    k.cyl(x, 0.62, z, 0.02, 0.02, 1.1, CHROME, "metal", 0, 0, 0, 10);
    k.box(x, 1.36, z, 0.34, 0.44, 0.022, DARK, "gloss", 0, yaw || 0, 0);
    k.box(x, 1.36, z, 0.3, 0.4, 0.026, PAPER, "solid", 0, yaw || 0, 0);
    k.box(x, 1.47, z, 0.22, 0.05, 0.028, NAVY, "solid", 0, yaw || 0, 0);
    for (let i = 0; i < 4; i++) k.box(x, 1.4 - i * 0.055, z, 0.22, 0.012, 0.028, 0x6b6f76, "solid", 0, yaw || 0, 0);
  };

  // ---- THE WRITING STAND: where you fill in a slip before you queue --------
  // Two slab ends on feet, a stretcher, a top at standing height with a
  // leather writing pad each side, a spine of pigeonholes holding the slips,
  // a pen on a chain at each place.
  K.checkStand = function (k) {
    for (const sx of [-1, 1]) {
      k.box(sx * 0.62, 0.52, 0, 0.05, 0.98, 0.46, WAL, "gloss");
      k.box(sx * 0.62, 0.03, 0, 0.1, 0.06, 0.62, WALD, "gloss");
    }
    k.box(0, 0.3, 0, 1.2, 0.06, 0.06, WALD);
    k.box(0, 1.035, 0, 1.5, 0.05, 0.68, WAL, "gloss");
    k.box(0, 1.008, 0.335, 1.5, 0.02, 0.012, BRASS, "metal");
    k.box(0, 1.008, -0.335, 1.5, 0.02, 0.012, BRASS, "metal");
    for (const sz of [-1, 1]) k.box(0, 1.062, sz * 0.2, 1.36, 0.004, 0.24, INLAY);
    k.box(0, 1.19, 0, 1.38, 0.26, 0.02, WALD, "gloss");                       // the spine
    k.box(0, 1.325, 0, 1.42, 0.02, 0.12, WAL, "gloss");
    for (let i = 0; i < 6; i++) {
      const x = -0.575 + i * 0.23;
      for (const sz of [-1, 1]) {
        k.box(x, 1.085, sz * 0.045, 0.21, 0.012, 0.07, WAL);
        k.box(x, 1.1 + (i % 3) * 0.006, sz * 0.045, 0.17, 0.02 + (i % 3) * 0.012, 0.055, i % 2 ? PAPER : 0xdfe7ee);
        k.box(x, 1.2, sz * 0.045, 0.21, 0.012, 0.07, WAL);
        k.box(x, 1.215 + (i % 2) * 0.006, sz * 0.045, 0.17, 0.02, 0.055, i % 2 ? 0xe8d9d2 : PAPER);
      }
      k.box(x - 0.115, 1.19, 0, 0.012, 0.24, 0.1, WALD);
    }
    k.box(0.69 - 0.115, 1.19, 0, 0.012, 0.24, 0.1, WALD);
    for (const sz of [-1, 1]) for (const sx of [-0.42, 0.42]) {
      k.cyl(sx, 1.068, sz * 0.29, 0.02, 0.024, 0.014, BRASS, "metal", 0, 0, 0, 10);
      k.cyl(sx + 0.035, 1.105, sz * 0.29, 0.005, 0.005, 0.13, 0x111214, "metal", 0, 0, 0.55, 6);
      k.box(sx - 0.2, 1.066, sz * 0.2, 0.19, 0.003, 0.09, PAPER, "solid", 0, 0.2 * sz, 0);   // a slip left out
    }
  };

  // ---- TANDEM SEATING: n seats on one steel beam, facing +Z ---------------
  // Returns the seats' local x so the caller can register them.
  K.beamSeat = function (k, n) {
    const PITCH = 0.58, L = n * PITCH, xs = [];
    k.box(0, 0.33, -0.02, L - 0.1, 0.07, 0.09, STEELD, "metal");
    for (const sx of [-1, 1]) {
      const x = sx * (L / 2 - 0.34);
      k.box(x, 0.17, -0.02, 0.06, 0.3, 0.07, STEELD, "metal");
      k.box(x, 0.025, 0, 0.07, 0.05, 0.56, STEELD, "metal");
    }
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + (i + 0.5) * PITCH;
      xs.push(x);
      k.box(x, 0.4, 0.02, 0.5, 0.03, 0.46, STEEL, "metal", -0.06);                         // pan
      k.box(x, 0.435, 0.03, 0.46, 0.05, 0.42, NAVY, "solid", -0.06);                        // pad
      k.box(x, 0.68, -0.235, 0.5, 0.46, 0.03, STEEL, "metal", -0.2);                       // back shell
      k.box(x, 0.69, -0.21, 0.46, 0.4, 0.04, NAVY, "solid", -0.2);                         // back pad
      k.box(x, 0.4, -0.2, 0.06, 0.16, 0.05, STEELD, "metal");                              // back bracket
    }
    for (let i = 0; i <= n; i++) {
      const x = -L / 2 + i * PITCH;
      k.box(x, 0.5, -0.02, 0.04, 0.28, 0.04, STEELD, "metal");
      k.box(x, 0.635, 0.03, 0.05, 0.03, 0.34, 0x24272b, "gloss");
    }
    return xs;
  };
  // a low table for the waiting area: a top on a plinth, two magazines
  K.lowTable = function (k) {
    k.box(0, 0.05, 0, 0.74, 0.1, 0.44, DARK, "gloss");
    k.box(0, 0.25, 0, 0.6, 0.3, 0.32, WALD);
    k.box(0, 0.42, 0, 0.96, 0.04, 0.56, WAL, "gloss");
    k.box(-0.2, 0.446, 0.04, 0.22, 0.008, 0.29, 0xb23b3b, "solid", 0, 0.3, 0);
    k.box(0.18, 0.446, -0.05, 0.22, 0.008, 0.29, 0x2c5a86, "solid", 0, -0.2, 0);
    k.box(0.19, 0.454, -0.05, 0.22, 0.008, 0.29, PAPER, "solid", 0, -0.05, 0);
  };
  // a planter box with a clipped shrub in it
  K.planter = function (k) {
    k.box(0, 0.3, 0, 0.5, 0.6, 0.5, 0x2a2d31, "gloss");
    k.box(0, 0.6, 0, 0.44, 0.02, 0.44, 0x3a2a1c);
    k.cyl(0, 0.75, 0, 0.03, 0.04, 0.3, 0x4a3a28, "solid", 0, 0, 0, 6);
    k.sphere(0, 1.12, 0, 0.3, 0x2f6a3a, "solid", 1, 1.15, 1);
    k.sphere(0.14, 1.34, 0.06, 0.2, 0x3a7a44, "solid");
    k.sphere(-0.12, 1.3, -0.08, 0.19, 0x2a5e34, "solid");
  };

  // ---- THE LEAFLET RACK: a floor stand with four tiers of pockets ---------
  K.leafletRack = function (k) {
    k.box(0, 0.02, 0.05, 0.62, 0.04, 0.4, DARK, "gloss");
    for (const sx of [-1, 1]) k.box(sx * 0.29, 0.8, -0.06, 0.03, 1.56, 0.05, STEELD, "metal", -0.14);
    k.box(0, 0.8, -0.085, 0.58, 1.5, 0.012, 0x2b2f36, "solid", -0.14);
    const COL = [0x2f6fd6, 0xd9a441, 0x2f8a5a, 0xb23b3b];
    for (let r = 0; r < 4; r++) {
      const y = 0.34 + r * 0.33, z = 0.1 - r * 0.046;
      k.box(0, y, z, 0.56, 0.012, 0.09, STEEL, "metal");
      k.box(0, y + 0.06, z + 0.045, 0.56, 0.11, 0.006, 0, "glass");
      for (let c = 0; c < 3; c++) {
        const x = -0.19 + c * 0.19;
        k.box(x, y + 0.115, z - 0.01, 0.15, 0.21, 0.02, PAPER, "solid", -0.14);
        k.box(x, y + 0.17, z - 0.004, 0.15, 0.07, 0.022, COL[(r + c) % 4], "solid", -0.14);
      }
    }
  };

  // ---- THE WALL CLOCK: a case, a face, twelve ticks and two hands ----------
  // Hung with its back on a wall: the frame's +Z is out from the wall.
  K.wallClock = function (k, y, r) {
    r = r || 0.3;
    k.cyl(0, y, 0.03, r + 0.035, r + 0.035, 0.06, BRASS, "metal", Math.PI / 2, 0, 0, 28);
    k.cyl(0, y, 0.05, r, r, 0.03, 0xf4f1e6, "solid", Math.PI / 2, 0, 0, 28);
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, big = i % 3 === 0;
      k.box(Math.sin(a) * r * 0.84, y + Math.cos(a) * r * 0.84, 0.067, big ? 0.022 : 0.012, big ? r * 0.2 : r * 0.12, 0.004, DARK, "solid", 0, 0, -a);
    }
    if (k.hang) k.hang(y, { r: r, d1: 0.07, d2: 0.073, lh: r * 0.5, lm: r * 0.8, wh: 0.024, wm: 0.014, th: 0.004, col: DARK });   // hands: core/clockface.js
    k.cyl(0, y, 0.076, 0.018, 0.018, 0.008, BRASS, "metal", Math.PI / 2, 0, 0, 10);
  };

  // ---- THE SCREEN BETWEEN TWO OFFICERS' DESKS: a low panel, glass over it --
  K.deskScreen = function (k, len) {
    k.box(0, 0.03, 0, len, 0.06, 0.1, DARK, "gloss");
    k.box(0, 0.6, 0, len, 1.1, 0.05, WAL, "gloss");
    k.box(0, 1.17, 0, len + 0.02, 0.04, 0.07, BRASS, "metal");
    k.box(0, 1.46, 0, len - 0.1, 0.54, 0.012, 0, "glass");
    for (const sx of [-1, 1]) k.box(sx * (len / 2 - 0.02), 1.46, 0, 0.03, 0.56, 0.03, BRASS, "metal");
    k.box(0, 1.745, 0, len, 0.03, 0.04, BRASS, "metal");
  };

  // ---- A STAFF WORK DESK and its chair (the chair is on the -Z side) ------
  K.workDesk = function (k) {
    const TOP = 0xcbbf9e, LEG = 0x2a2d31;
    k.box(0, 0.735, 0, 1.5, 0.03, 0.76, TOP, "solid");
    k.box(0, 0.715, 0, 1.44, 0.02, 0.7, 0x9a8f72, "solid");
    for (const sx of [-1, 1]) {
      k.box(sx * 0.7, 0.36, 0.33, 0.04, 0.7, 0.04, LEG, "metal");
      k.box(sx * 0.7, 0.36, -0.33, 0.04, 0.7, 0.04, LEG, "metal");
      k.box(sx * 0.7, 0.02, 0, 0.05, 0.04, 0.72, LEG, "metal");
    }
    k.box(0, 0.45, 0.33, 1.36, 0.36, 0.018, 0x8a8f96, "solid");                            // modesty panel
    k.box(0.5, 0.33, -0.02, 0.4, 0.6, 0.56, 0x3b4048, "solid");                            // pedestal
    for (let i = 0; i < 3; i++) {
      k.box(0.5, 0.13 + i * 0.19, -0.305, 0.37, 0.17, 0.012, 0x4b525a, "solid");
      k.box(0.5, 0.18 + i * 0.19, -0.316, 0.12, 0.014, 0.014, CHROME, "metal");
    }
    k.box(-0.2, 0.76, 0.2, 0.22, 0.02, 0.16, DARK, "metal");                               // monitor foot
    k.box(-0.2, 0.88, 0.22, 0.035, 0.22, 0.035, DARK, "metal");
    k.box(-0.2, 1.06, 0.2, 0.56, 0.33, 0.03, DARK, "gloss");
    k.box(-0.2, 1.06, 0.183, 0.52, 0.3, 0.004, "sheet", "screen");
    k.box(-0.2, 0.76, -0.1, 0.44, 0.016, 0.14, 0x2a2d31, "solid");                         // keyboard
    k.box(0.12, 0.76, -0.1, 0.06, 0.02, 0.1, 0x2a2d31, "solid");                           // mouse
    k.box(-0.58, 0.775, 0.16, 0.18, 0.05, 0.2, 0x24272b, "gloss");                         // phone
    k.box(-0.61, 0.81, 0.16, 0.05, 0.03, 0.19, 0x1a1b1e, "gloss");
    k.box(0.42, 0.775, 0.18, 0.26, 0.05, 0.34, 0x30343a, "solid");                         // paper tray
    k.box(0.42, 0.805, 0.18, 0.22, 0.012, 0.3, PAPER, "solid");
    // the task chair
    const cz = -0.82;
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; k.box(Math.sin(a) * 0.15, 0.05, cz + Math.cos(a) * 0.15, 0.04, 0.03, 0.3, DARK, "metal", 0, a, 0); }
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; k.cyl(Math.sin(a) * 0.29, 0.03, cz + Math.cos(a) * 0.29, 0.03, 0.03, 0.03, 0x111214, "solid", 0, 0, Math.PI / 2, 8); }
    k.cyl(0, 0.25, cz, 0.03, 0.03, 0.34, CHROME, "metal", 0, 0, 0, 8);
    k.box(0, 0.45, cz, 0.48, 0.08, 0.46, 0x23262b, "solid");
    k.box(0, 0.78, cz - 0.23, 0.44, 0.5, 0.06, 0x23262b, "solid", -0.12);
    k.box(0, 0.52, cz - 0.22, 0.06, 0.2, 0.04, DARK, "metal");
    for (const sx of [-1, 1]) { k.box(sx * 0.27, 0.56, cz, 0.04, 0.2, 0.04, DARK, "metal"); k.box(sx * 0.27, 0.67, cz, 0.06, 0.03, 0.26, 0x1a1b1e, "gloss"); }
  };

  // ---- A LATERAL FILING CABINET: n drawers, a handle and a card each -------
  K.fileCabinet = function (k, w, n) {
    w = w || 0.9; n = n || 4;
    const H = 0.06 + n * 0.3;
    k.box(0, 0.03, 0, w, 0.06, 0.46, DARK, "solid");
    k.box(0, 0.06 + n * 0.15, -0.01, w, n * 0.3, 0.46, 0x8d939a, "solid");
    for (let i = 0; i < n; i++) {
      const y = 0.06 + (i + 0.5) * 0.3;
      k.box(0, y, 0.225, w - 0.03, 0.27, 0.014, 0xa6acb3, "solid");
      k.box(0, y + 0.06, 0.238, w * 0.3, 0.016, 0.016, CHROME, "metal");
      k.box(-w * 0.3, y + 0.06, 0.234, 0.09, 0.045, 0.004, PAPER, "solid");
    }
    k.box(w / 2 - 0.05, H - 0.07, 0.236, 0.018, 0.018, 0.006, BRASS, "metal");
    return H;
  };

  // ---- THE NOTE COUNTER: hopper, stacker, display and keys ----------------
  // (the notes in the hopper and the stacker are city/itemassets.js's real
  // notes, loose: printed faces and sheet edges, not green slabs)
  function notes(k, n, x, y, z, rx, ry, loose) {
    const a = CBZ.itemAsset ? CBZ.itemAsset(null, null, { kind: "cashstack", n: n, loose: !!loose }) : null;
    if (a) { k.absorb(a, x, y, z, rx || 0, ry || 0, 0); return true; }
    return false;
  }
  K.notes = notes;
  K.noteCounter = function (k, x, y, z) {
    k.box(x, y + 0.11, z, 0.28, 0.22, 0.26, 0xd7dade, "solid");
    k.box(x, y + 0.245, z - 0.06, 0.24, 0.07, 0.12, 0x2a2d31, "solid", -0.5);
    if (!notes(k, 1, x, y + 0.262, z - 0.04, -0.5, Math.PI / 2, true)) k.box(x, y + 0.27, z - 0.04, 0.17, 0.012, 0.075, 0x6f9a62, "solid", -0.5);
    k.box(x, y + 0.05, z + 0.14, 0.24, 0.03, 0.08, 0x2a2d31, "solid");
    if (!notes(k, 1, x, y + 0.065, z + 0.14, 0, Math.PI / 2, true)) k.box(x, y + 0.07, z + 0.14, 0.17, 0.02, 0.07, 0x6f9a62, "solid");
    k.box(x - 0.05, y + 0.17, z + 0.132, 0.12, 0.05, 0.004, 0x3adf6a, "glow");
    for (let i = 0; i < 3; i++) k.box(x + 0.06 + i * 0.03, y + 0.17, z + 0.133, 0.02, 0.02, 0.006, 0x4b525a, "solid");
  };
  // a canvas money bag: it sags where the coin lies, its neck is gathered in
  // pleats under a cord with a lead seal, and it carries a tag and two stripes
  K.moneyBag = function (k, x, y, z, s) {
    s = s || 1;
    const DUCK = 0xc2b394, T = window.THREE, mob = !!CBZ.isMobileDevice, seg = mob ? 14 : 28, ry = (x * 7.3 + z * 3.1) % 3;
    const cloth = function (pts, c, r0) {
      const g = new T.LatheGeometry(pts.map(function (p) { return new T.Vector2(Math.max(0.0005, p[0]), p[1]); }), seg), P = g.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const px = P.getX(i), py = P.getY(i), pz = P.getZ(i), a = Math.atan2(pz, px);
        const neck = Math.max(0, 1 - Math.abs(py - 0.3) / 0.1), low = Math.max(0, 1 - py / 0.2), f = 1 + neck * 0.16 * Math.cos(a * 9) + low * 0.05 * Math.sin(a * 2 + 0.7) + 0.025 * Math.sin(a * 5 + py * 30);
        P.setXYZ(i, px * f, py + (py > 0.33 ? 0.008 * Math.cos(a * 9 + 1) : 0), pz * f * 0.94);
      }
      g.computeVertexNormals(); k.push(g, c, "solid", x, y, z, 0, ry, 0, s, s, s);
    };
    cloth([[0, 0], [0.13, 0], [0.163, 0.018], [0.178, 0.06], [0.176, 0.12], [0.16, 0.18], [0.128, 0.23], [0.088, 0.265], [0.052, 0.29], [0.042, 0.308], [0.05, 0.328], [0.074, 0.36], [0.086, 0.392], [0.078, 0.394], [0.05, 0.35], [0, 0.338]], DUCK);
    cloth([[0.1772, 0.086], [0.1795, 0.092], [0.179, 0.106], [0.1765, 0.112]], NAVY); cloth([[0.1722, 0.142], [0.1738, 0.147], [0.1722, 0.154], [0.169, 0.158]], NAVY);
    k.torus(x, y + 0.302 * s, z, 0.047 * s, 0.006 * s, 0x6b4a2a, "solid", Math.PI / 2, 0, 0, null, 18); k.torus(x, y + 0.314 * s, z, 0.047 * s, 0.006 * s, 0x5c3e22, "solid", Math.PI / 2, 0.08, 0, null, 18);
    k.cyl(x + 0.05 * s, y + 0.272 * s, z + 0.06 * s, 0.013 * s, 0.013 * s, 0.007, 0x7d8188, "metal", Math.PI / 2 - 0.5, 0, 0, 14); k.box(x + 0.005 * s, y + 0.238 * s, z + 0.121 * s, 0.045 * s, 0.072 * s, 0.003, PAPER, "solid", -0.62, 0, 0.08);
  };
  // ---- THE COUNTING TABLE of the cash room --------------------------------
  // A steel table with an undershelf, the note counter, strapped bundles in
  // rows, a coin tray, a scale, and sealed bags waiting underneath.
  // Pass opts.liveBags = true when the caller spawns real pickupable CBZ.cashBags
  // on the lower shelf instead of baking static decoration sacks.
  K.countTable = function (k, L, opts) {
    L = L || 2.0;
    k.box(0, 0.885, 0, L, 0.03, 0.8, 0xb9bfc4, "metal");
    k.box(0, 0.86, 0, L - 0.04, 0.03, 0.76, 0x8e949a, "solid");
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * (L / 2 - 0.05), 0.43, sz * 0.35, 0.045, 0.86, 0.045, 0x9aa0a6, "metal");
    k.box(0, 0.2, 0, L - 0.12, 0.02, 0.7, 0x9aa0a6, "metal");
    K.noteCounter(k, -L / 2 + 0.36, 0.9, -0.08);
    // A branch receives empty trays and the teller's bound reconciliation books.
    if (opts && opts.packing) {
      for (const side of [-1, 1]) {
        const x = side * 0.15;
        k.box(x, 0.922, 0.025, 0.25, 0.044, 0.32, 0xeee7d6, "solid");
        k.box(x, 0.947, 0.025, 0.26, 0.006, 0.327, side > 0 ? 0x6e2422 : 0x273452, "solid");
        k.box(x, 0.951, -0.03, 0.14, 0.002, 0.042, 0xd7bc83, "solid");
      }
      K.cashTray(k, 0, 0.21, 0, 0.76, 0x6383ae);
    } else
    for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) {
      const x = -0.2 + i * 0.19, z = -0.16 + j * 0.2, n = 3 + ((i * 3 + j * 5) % 3) * 3;
      notes(k, n, x, 0.9, z, 0, Math.PI / 2 + ((i + j) % 3 - 1) * 0.06);
    }
    k.box(L / 2 - 0.34, 0.915, 0.05, 0.36, 0.03, 0.26, 0x2a2d31, "solid");               // coin tray
    for (let i = 0; i < 5; i++) k.cyl(L / 2 - 0.47 + i * 0.066, 0.94, 0.05, 0.026, 0.026, 0.06 + (i % 3) * 0.02, i % 2 ? 0xb87333 : 0xc9cdd2, "metal", 0, 0, 0, 10);
    k.box(L / 2 - 0.34, 0.92, -0.26, 0.24, 0.04, 0.2, 0x3a3e44, "solid");                // scale
    k.box(L / 2 - 0.34, 0.946, -0.26, 0.2, 0.01, 0.16, 0xb9bfc4, "metal");
    if (!(opts && (opts.liveBags || opts.packing))) {
      for (let i = 0; i < 3; i++) K.moneyBag(k, -L / 2 + 0.45 + i * 0.42, 0.21, 0.02 * (i - 1), 0.95);
    }
  };

  // Removable steel currency pan with folded sides, recessed grip and a
  // coloured routing tab. Its load is a separate, mutable instance buffer.
  K.cashTray = function (k, x, y, z, w, tab) {
    const steel = 0x555f6a;
    k.box(x, y + 0.009, z, w, 0.018, 0.393, steel, "metal");
    for (const side of [-1, 1]) {
      k.box(x + side * (w / 2 - 0.008), y + 0.052, z, 0.016, 0.085, 0.393, steel, "metal");
      k.box(x, y + 0.029, z + side * 0.19, w, 0.046, 0.013, 0x909aa2, "metal");
    }
    k.box(x, y + 0.033, z + 0.198, 0.155, 0.025, 0.008, 0x202632, "solid");
    k.box(x, y + 0.047, z + 0.21, 0.163, 0.01, 0.032, steel, "metal");
    k.box(x + w * 0.28, y + 0.037, z + 0.2, 0.088, 0.039, 0.007, tab, "solid");
  };

  // ---- THE CASH CART: a trolley on four castors ----------------------------
  // deck at `deckY`, a middle shelf, two wire ends, a push bar on the +X end.
  // The caller loads it (the bricks are city/itemassets.js's).
  K.cashCart = function (k, L, Wd) {
    L = L || 0.9; Wd = Wd || 0.6;
    const y0 = 0.17, H = 1.05;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (L / 2 - 0.07), z = sz * (Wd / 2 - 0.06);
      k.cyl(x, 0.06, z, 0.06, 0.06, 0.035, 0x1a1b1e, "solid", Math.PI / 2, 0, 0, 12);       // the wheel
      k.box(x, 0.105, z, 0.03, 0.09, 0.06, STEEL, "metal");                                  // its fork
      k.cyl(x, 0.155, z, 0.03, 0.03, 0.02, STEEL, "metal", 0, 0, 0, 8);
      k.box(sx * (L / 2 - 0.015), y0 + H / 2, sz * (Wd / 2 - 0.015), 0.03, H, 0.03, STEEL, "metal");   // corner post
    }
    k.box(0, y0, 0, L, 0.035, Wd, 0x6d7681, "metal");                                       // deck
    k.box(0, y0 + 0.5, 0, L - 0.04, 0.025, Wd - 0.04, 0x6d7681, "metal");                  // shelf
    // open along both long sides, which is where it is loaded and emptied from:
    // a lip on each board, and a strap across the top hooked back to its post
    for (const sz of [-1, 1]) {
      k.box(0, y0 + 0.03, sz * (Wd / 2 - 0.006), L - 0.06, 0.03, 0.008, STEEL, "metal");
      k.box(0, y0 + 0.516, sz * (Wd / 2 - 0.022), L - 0.06, 0.022, 0.008, STEEL, "metal");
      k.box(L / 2 - 0.034, y0 + 0.86, sz * (Wd / 2 - 0.006), 0.01, 0.22, 0.03, 0x1a1b1e, "solid");
    }
    k.box(-L / 2 + 0.015, y0 + H, 0, 0.03, 0.03, Wd, STEEL, "metal");
    for (let i = 1; i < 5; i++) k.box(-L / 2 + 0.015, y0 + H / 2, -Wd / 2 + i * Wd / 5, 0.008, H, 0.008, STEEL, "metal");
    k.box(-L / 2 + 0.015, y0 + 0.27, 0, 0.012, 0.012, Wd, STEEL, "metal");
    k.box(-L / 2 + 0.015, y0 + 0.77, 0, 0.012, 0.012, Wd, STEEL, "metal");
    k.box(L / 2 - 0.015, y0 + H, 0, 0.03, 0.03, Wd, STEEL, "metal");
    for (let i = 1; i < 5; i++) k.box(L / 2 - 0.015, y0 + H / 2, -Wd / 2 + i * Wd / 5, 0.008, H, 0.008, STEEL, "metal");
    k.box(L / 2 - 0.015, y0 + 0.27, 0, 0.012, 0.012, Wd, STEEL, "metal");
    k.box(L / 2 - 0.015, y0 + 0.77, 0, 0.012, 0.012, Wd, STEEL, "metal");
    // the push bar
    for (const sz of [-1, 1]) k.box(L / 2 + 0.09, y0 + H - 0.06, sz * (Wd / 2 - 0.05), 0.2, 0.025, 0.025, STEEL, "metal");
    k.cyl(L / 2 + 0.19, y0 + H - 0.06, 0, 0.018, 0.018, Wd - 0.06, 0x1a1b1e, "gloss", Math.PI / 2, 0, 0, 8);
    return { deck: y0 + 0.0175, shelf: y0 + 0.5125 };
  };

  // ---- A WALL OF SAFE DEPOSIT BOXES ---------------------------------------
  // A steel carcass `len` long standing on a plinth with its back on a wall
  // (z = 0, doors facing +Z). Three sizes of box, small at the top: each door
  // has its hinge edge, a number plate and the two keyholes (yours and the
  // bank's). Returns the height it stands to.
  // where each door is, for whoever forces one (city/boxwork.js): its middle, w, h
  K.depositPlan = function (len, maxH) {
    const COLW = 0.27, cols = Math.max(2, Math.floor((len - 0.06) / COLW)), boxes = [];
    let y = 0.1;
    for (const t of [[0.3, 2], [0.2, 2], [0.13, 4], [0.09, 5]]) for (let i = 0; i < t[1]; i++) {
      if (y + t[0] > (maxH || 2.2) - 0.04) break;
      for (let c = 0; c < cols; c++) boxes.push({ x: (c + 0.5 - cols / 2) * COLW, y: y + t[0] / 2, w: COLW, h: t[0] });
      y += t[0];
    }
    return { deep: 0.5, w: cols * COLW, top: y, boxes: boxes };
  };
  K.depositWall = function (k, len, maxH) {
    const P = K.depositPlan(len, maxH), DEEP = P.deep, COLW = 0.27, FACE = 0xb4bac1, EDGE = 0x767d85, W = P.w, top = P.top;
    k.box(0, 0.05, DEEP / 2 - 0.02, W + 0.06, 0.1, DEEP - 0.04, DARK, "gloss");
    k.box(0, (0.1 + top) / 2, DEEP / 2 - 0.006, W + 0.04, top - 0.1, DEEP - 0.012, EDGE, "solid");
    k.box(0, top + 0.02, DEEP / 2, W + 0.08, 0.04, DEEP + 0.02, STEELD, "metal");
    for (const sx of [-1, 1]) k.box(sx * (W / 2 + 0.03), (0.1 + top) / 2, DEEP / 2, 0.03, top - 0.1, DEEP + 0.01, STEELD, "metal");
    for (const b of P.boxes) {
      const x = b.x, cy = b.y, h = b.h;
      k.box(x, cy, DEEP + 0.004, COLW - 0.016, h - 0.014, 0.012, FACE, "metal");
      k.box(x - COLW / 2 + 0.014, cy, DEEP + 0.012, 0.008, h - 0.03, 0.006, EDGE, "solid");          // hinge edge
      k.box(x + 0.01, cy + Math.min(0.03, h * 0.22), DEEP + 0.012, 0.07, Math.min(0.022, h * 0.2), 0.004, 0x23262b, "solid");   // number plate
      k.box(x + COLW / 2 - 0.05, cy - Math.min(0.02, h * 0.16), DEEP + 0.013, 0.016, 0.016, 0.006, BRASS, "metal");
      k.box(x + COLW / 2 - 0.085, cy - Math.min(0.02, h * 0.16), DEEP + 0.013, 0.016, 0.016, 0.006, CHROME, "metal");
    }
    return top + 0.04;
  };
  // the table you take your box to: a small steel table with a privacy hood
  K.viewingTable = function (k) {
    k.box(0, 0.76, 0, 0.9, 0.03, 0.56, 0xb9bfc4, "metal");
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * 0.41, 0.375, sz * 0.24, 0.04, 0.75, 0.04, 0x9aa0a6, "metal");
    k.box(0, 0.25, 0, 0.8, 0.02, 0.44, 0x9aa0a6, "metal");
    for (const sx of [-1, 1]) k.box(sx * 0.44, 1.0, -0.06, 0.02, 0.46, 0.44, STEELD, "solid");
    k.box(0, 1.0, -0.27, 0.9, 0.46, 0.02, STEELD, "solid");
    k.box(0.08, 0.83, 0.02, 0.26, 0.1, 0.5, 0xb4bac1, "metal");                          // a box drawn out
    k.box(0.08, 0.885, 0.02, 0.24, 0.008, 0.48, 0x767d85, "solid");
    k.box(0.08, 0.84, 0.275, 0.07, 0.022, 0.006, 0x23262b, "solid");
  };

  // ---- THE EXCHANGE RATE BOARD --------------------------------------------
  // A dark case hung on a wall (frame +Z out of the wall): a lit header, then
  // a row per currency: its two flag colours, its code and the buy and sell
  // figures as lit segments. `rows` is [[flagA, flagB], ...].
  K.rateBoard = function (k, w, h, y, rows) {
    rows = rows || [[0x2f6fd6, 0xf2ecd8], [0xb23b3b, 0xf2ecd8], [0x2f8a5a, 0xd9a441], [0xd9a441, 0xb23b3b], [0x1b2b52, 0xb23b3b], [0xf2ecd8, 0x2f8a5a]];
    k.box(0, y, 0.035, w, h, 0.07, 0x111214, "gloss");
    k.box(0, y, 0.072, w - 0.06, h - 0.06, 0.004, 0x0b0c0e, "solid");
    k.box(0, y + h / 2 - 0.085, 0.076, w - 0.12, 0.09, 0.004, 0x2f6fd6, "glow");
    k.box(-w * 0.2, y + h / 2 - 0.085, 0.079, w * 0.34, 0.035, 0.002, 0xeaf2ff, "glow");
    const n = rows.length, rh = (h - 0.24) / n;
    for (let i = 0; i < n; i++) {
      const ry = y + h / 2 - 0.17 - (i + 0.5) * rh, c = rows[i];
      k.box(-w / 2 + 0.14, ry + rh * 0.14, 0.076, 0.14, rh * 0.26, 0.004, c[0], "glow");
      k.box(-w / 2 + 0.14, ry - rh * 0.14, 0.076, 0.14, rh * 0.26, 0.004, c[1], "glow");
      for (let q = 0; q < 3; q++) k.box(-w / 2 + 0.3 + q * 0.07, ry, 0.076, 0.05, rh * 0.42, 0.004, 0xe9edf2, "glow");
      for (const off of [0.52, 0.8]) for (let q = 0; q < 5; q++) {
        if (q === 1) { k.box(-w / 2 + w * off + q * 0.055 - 0.012, ry - rh * 0.17, 0.076, 0.014, 0.014, 0.004, 0xffb648, "glow"); continue; }
        k.box(-w / 2 + w * off + q * 0.055, ry, 0.076, 0.036, rh * (0.3 + ((i * 7 + q * 3) % 3) * 0.07), 0.004, 0xffb648, "glow");
      }
      if (i) k.box(0, ry + rh / 2, 0.075, w - 0.12, 0.004, 0.003, 0x2a2d31, "solid");
    }
  };

  CBZ.bankKit = K;
})();
