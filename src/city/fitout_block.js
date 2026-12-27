/* ============================================================
   city/fitout_block.js: A BLOCK OF FLATS' OWN ROOMS, FITTED OUT.

   city/res_plan.js plans a storey of flats; interior_programs.js raises its
   walls. This is the lazy fit-out (city/fitout.js) of everything on that
   storey that is the building's and not a tenant's:
     the halls        floor, ceiling, paint, lights, a frame and a mat at
                      every front door
     the lobby        a mailbox bank, a notice board, a bench, an entry mat,
                      the door-entry panel
     the laundry      washers, stacked dryers, a sink, a folding table,
                      baskets, a soap machine
     the manager's    a desk, visitors' chairs, filing cabinets, the key
     office           cabinet, a wall planner
     the hall's end   a plant; a bench and a picture on a storey the lift
                      does not stop at

   The flats themselves stay with city/fitout_plans.js (drawUnit) and the
   listed home's with city/fitout_house.js. A storey with no plan (a small
   plate: one rank down a corridor) is fitted out by the planner this wraps.

   CBZ.homeProps: the props built here, for the other planners of homes.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.fitoutPlan || !CBZ.fitoutPlanOf) return;
  const PI = Math.PI;

  /* A PROP'S OWN FRAME. at(B, x, z, yaw) -> f: boxes in metres from the
     prop's origin, +z out of its front, +x to its right (looking at its
     front from behind it), y up from the finished floor.
       f(lx, y, lz, w, h, d, col, o)     a box, centre (lx, y, lz)
       f.disc(lx, y, lz, dia, len, col)  a round, its axis out of the front
       f.post(lx, y, lz, dia, h, col)    a round, upright
       f.P(lx, lz)                       that point, building-local */
  function at(B, x, z, yaw, y0) {
    const s = Math.sin(yaw), c = Math.cos(yaw), fy = y0 == null ? B.fy : y0;
    const P = function (lx, lz) { return { x: x + lx * c + lz * s, z: z - lx * s + lz * c }; };
    const f = function (lx, y, lz, w, h, d, col, o) {
      const p = P(lx, lz);
      o = o ? Object.assign({}, o) : {};
      o.yaw = (o.yaw || 0) + yaw;
      return B.box(p.x, fy + y, p.z, w, h, d, col, o);
    };
    f.P = P; f.yaw = yaw; f.fy = fy;
    f.disc = function (lx, y, lz, dia, len, col, o) {
      const p = P(lx, lz);
      return B.box(p.x, fy + y, p.z, len, dia, dia, col, Object.assign({ shape: "hcyl", yaw: yaw - PI / 2, seg: 14 }, o || {}));
    };
    f.post = function (lx, y, lz, dia, h, col, o) {
      const p = P(lx, lz);
      return B.box(p.x, fy + y, p.z, dia, h, dia, col, Object.assign({ shape: "cyl", seg: 12 }, o || {}));
    };
    // a round lying across the front (a rail, a handle)
    f.bar = function (lx, y, lz, len, dia, col, o) {
      const p = P(lx, lz);
      return B.box(p.x, fy + y, p.z, len, dia, dia, col, Object.assign({ shape: "hcyl", yaw: yaw, seg: 10 }, o || {}));
    };
    // a clock's hands or a lit face, looking out of the front (o as CBZ.clock.hang)
    f.hang = function (lx, y, lz, o) { const p = P(lx, lz); return B.hang ? B.hang(p.x, fy + y, p.z, yaw, o) : null; };
    f.solid = function (hw, hd, h, lz) {
      const p = P(0, lz || 0), sw = Math.abs(s) > 0.7;
      B.solid(p.x - (sw ? hd : hw), p.x + (sw ? hd : hw), p.z - (sw ? hw : hd), p.z + (sw ? hw : hd), fy, fy + h);
    };
    return f;
  }
  function yawOf(dx, dz) { return Math.atan2(dx, dz); }

  const STEEL = 0xb9bec4, DARK = 0x2a2d31, CHROME = 0xd0d4d8, WHITE = 0xf1f1ee, GLASS = 0x8fa6b4;

  /* ---- THE MAILBOX BANK: a recessed aluminium cabinet on the wall. A door
     per flat (lock, name card), an outgoing-mail slot in the header, two
     parcel lockers under them, a ledge for what does not fit. (x, z) is the
     middle of it on the wall's face; it faces `yaw`. */
  function mailboxes(B, x, z, yaw, cols, rows) {
    cols = Math.max(3, cols | 0 || 4); rows = Math.max(2, rows | 0 || 4);
    const f = at(B, x, z, yaw);
    const PW = 0.3, PH = 0.15, W = cols * PW + 0.1, top = 1.78, y1 = top - 0.14, bodyH = rows * PH + 0.5;
    const yb = top - bodyH - 0.14;
    f(0, top - (bodyH + 0.14) / 2, 0.075, W, bodyH + 0.14, 0.15, 0x565c62);                  // the cabinet
    for (const sx of [-1, 1]) f(sx * (W / 2 + 0.02), top - (bodyH + 0.14) / 2, 0.085, 0.04, bodyH + 0.2, 0.17, 0x9da3a8);   // trim
    f(0, top + 0.02, 0.085, W + 0.08, 0.04, 0.17, 0x9da3a8);
    f(0, yb - 0.02, 0.085, W + 0.08, 0.04, 0.17, 0x9da3a8);
    // header: the outgoing slot and its plate
    f(0, top - 0.07, 0.155, W - 0.04, 0.11, 0.012, 0xa9afb4);
    f(-W * 0.2, top - 0.07, 0.163, 0.3, 0.024, 0.006, 0x101214);
    f(-W * 0.2, top - 0.045, 0.168, 0.32, 0.02, 0.016, 0xc4c9cd);                            // the slot's hood
    f(W * 0.22, top - 0.07, 0.163, 0.22, 0.05, 0.004, 0xe9e6dc);
    // a door per flat
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const dx = (c - (cols - 1) / 2) * PW, dy = y1 - (r + 0.5) * PH;
      f(dx, dy, 0.156, PW - 0.018, PH - 0.018, 0.012, 0xb6bbc0);
      f.disc(dx + PW * 0.3, dy, 0.166, 0.03, 0.012, 0x53575b);                               // lock
      f(dx + PW * 0.3, dy, 0.1725, 0.004, 0.014, 0.002, 0x15171a);                           // its keyway
      f(dx - PW * 0.12, dy + 0.012, 0.163, PW * 0.44, 0.034, 0.003, 0xf0ece0);               // name card
      f(dx - PW * 0.12, dy - 0.03, 0.163, PW * 0.44, 0.01, 0.003, 0x7d8388);                 // vent slot
    }
    // parcel lockers
    const py = y1 - rows * PH - 0.18;
    for (const sx of [-1, 1]) {
      const dx = sx * W / 4;
      f(dx, py, 0.156, W / 2 - 0.03, 0.31, 0.012, 0xb0b5ba);
      f.disc(dx + sx * -0.02 + W * 0.17, py, 0.166, 0.034, 0.012, 0x53575b);
      f(dx - W * 0.12, py, 0.172, 0.022, 0.12, 0.02, 0x8b9095);                              // pull
    }
    // the ledge, and the post that missed its box
    f(0, yb - 0.16, 0.12, W + 0.04, 0.03, 0.24, 0x7a5a3c);
    for (const sx of [-1, 1]) f(sx * (W / 2 - 0.12), yb - 0.25, 0.07, 0.03, 0.16, 0.14, 0x4a4d50);
    f(-W * 0.22, yb - 0.135, 0.12, 0.24, 0.02, 0.16, 0xf3f0e6, { yaw: 0.2 });
    f(-W * 0.2, yb - 0.115, 0.13, 0.22, 0.012, 0.11, 0xd8c9a0, { yaw: -0.15 });
    f(W * 0.2, yb - 0.1, 0.12, 0.3, 0.09, 0.2, 0xb8946a);                                    // a parcel
    f(W * 0.2, yb - 0.054, 0.12, 0.05, 0.002, 0.2, 0xd8cfb8);                                // its tape
  }

  /* ---- A NOTICE BOARD: cork in an aluminium frame, papers pinned to it. */
  function noticeBoard(B, x, z, yaw, w, salt) {
    w = w || 1.2;
    const f = at(B, x, z, yaw), h = 0.85, yc = 1.5;
    f(0, yc, 0.012, w, h, 0.024, 0xb48a58);
    for (const sy of [-1, 1]) f(0, yc + sy * (h / 2 + 0.012), 0.02, w + 0.05, 0.026, 0.04, 0xa7adb2);
    for (const sx of [-1, 1]) f(sx * (w / 2 + 0.012), yc, 0.02, 0.026, h + 0.05, 0.04, 0xa7adb2);
    const PAPER = [0xf4f1e8, 0xf6e58a, 0xf0b9c6, 0xbfe0c2, 0xf4f1e8, 0xc9dcf2, 0xf4f1e8];
    const PIN = [0xc23b3b, 0x2e63b8, 0xe0b23a, 0x2f8f4f];
    const n = Math.max(4, Math.round(w / 0.19));
    for (let i = 0; i < n; i++) {
      const h1 = B.h(i * 3.1 + (salt || 0), 7, 0xB0A1), h2 = B.h(i * 1.7 + (salt || 0), 3, 0xB0A2);
      const pw = 0.15 + h1 * 0.08, ph = 0.2 + h2 * 0.1;
      const px = -w / 2 + 0.14 + (w - 0.28) * (i + 0.5) / n + (h2 - 0.5) * 0.04, py = yc + (h1 - 0.5) * (h - ph - 0.12);
      f(px, py, 0.026, pw, ph, 0.003, PAPER[i % PAPER.length], { yaw: (h1 - 0.5) * 0.1 });
      for (let q = 0; q < 3; q++) f(px, py + ph * 0.25 - q * 0.05, 0.028, pw * 0.7, 0.008, 0.001, 0x6a6a6a);   // lines of type
      f.disc(px, py + ph / 2 - 0.02, 0.033, 0.016, 0.012, PIN[i % PIN.length]);
    }
  }

  /* ---- THE DOOR-ENTRY PANEL beside the street door: speaker, camera, a
     button and a name strip per flat, a keypad. */
  function entryPanel(B, x, z, yaw) {
    const f = at(B, x, z, yaw), yc = 1.38;
    f(0, yc, 0.012, 0.24, 0.46, 0.024, 0x9aa0a5);
    f(0, yc, 0.026, 0.22, 0.44, 0.004, 0xc3c8cc);
    f.disc(0, yc + 0.18, 0.03, 0.03, 0.008, 0x121416);                                       // camera
    for (let i = 0; i < 5; i++) f(0, yc + 0.135 - i * 0.012, 0.03, 0.12, 0.004, 0.003, 0x33373b);   // speaker
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) {
      const bx = (c - 0.5) * 0.105, by = yc + 0.04 - r * 0.045;
      f(bx - 0.018, by, 0.03, 0.06, 0.026, 0.003, 0xf0ede2);
      f.disc(bx + 0.032, by, 0.032, 0.02, 0.008, 0x6f757a);
    }
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
      f((c - 1) * 0.04, yc - 0.16 - r * 0.03, 0.03, 0.028, 0.02, 0.005, 0x2c3034);
  }

  /* ---- A FRONT-LOADING WASHER (0.60 x 0.85 x 0.62): plinth, cabinet, the
     porthole (ring, glass, the drum behind it), a soap drawer, a fascia with
     a dial, a display and buttons, a coin slide on the top. */
  function washer(B, x, z, yaw, o) {
    o = o || {};
    const f = at(B, x, z, yaw), body = o.body == null ? WHITE : o.body;
    f(0, 0.04, -0.02, 0.56, 0.08, 0.5, DARK);                                                // plinth, set back
    f(0, 0.465, 0, 0.6, 0.77, 0.6, body);                                                    // cabinet 0.08..0.85
    f(0, 0.86, 0, 0.61, 0.02, 0.62, 0xdcdcd8);                                               // top
    f(0, 0.77, 0.303, 0.58, 0.13, 0.008, 0xd4d6d6);                                          // fascia
    f(-0.19, 0.77, 0.308, 0.17, 0.1, 0.006, 0xe9e9e6);                                       // soap drawer
    f(-0.19, 0.735, 0.313, 0.1, 0.012, 0.008, 0x9aa0a4);                                     // its pull
    f.disc(0.03, 0.77, 0.315, 0.075, 0.03, 0xc9cdd0);                                        // dial
    f(0.03, 0.795, 0.331, 0.008, 0.02, 0.002, DARK);                                         // its pointer
    f(0.17, 0.785, 0.309, 0.11, 0.035, 0.004, 0x10262e);                                     // display
    f(0.17, 0.785, 0.3115, 0.07, 0.016, 0.002, 0x8fe3d0, { glow: true });
    for (let i = 0; i < 3; i++) f(0.135 + i * 0.035, 0.74, 0.31, 0.022, 0.014, 0.006, 0xaeb3b7);
    f.disc(0, 0.42, 0.305, 0.44, 0.02, 0xc5cacd);                                            // porthole ring
    f.disc(0, 0.42, 0.312, 0.34, 0.018, 0x23292e);                                           // door glass
    f.disc(0, 0.42, 0.322, 0.26, 0.004, o.load == null ? 0x39434b : o.load);                 // the wash behind it
    f(0.19, 0.42, 0.325, 0.03, 0.12, 0.03, 0xdadada);                                        // door handle
    f(0.2, 0.12, 0.303, 0.12, 0.06, 0.006, 0xcfd2d2);                                        // filter flap
    f(0.2, 0.9, -0.08, 0.14, 0.06, 0.2, 0x8d9398);                                           // coin slide
    f(0.2, 0.91, 0.03, 0.1, 0.02, 0.05, 0x3a3d40);
    f.solid(0.3, 0.31, 0.87);
  }
  /* ---- TWO DRYERS, ONE ON THE OTHER, in a steel frame: a big square door
     with a round window each, a lint drawer, one control strip between. */
  function dryerStack(B, x, z, yaw) {
    const f = at(B, x, z, yaw);
    f(0, 0.05, -0.02, 0.66, 0.1, 0.56, DARK);
    f(0, 0.99, 0, 0.7, 1.78, 0.66, 0xc9cdd0);                                                // casing 0.10..1.88
    for (let k = 0; k < 2; k++) {
      const yc = 0.5 + k * 0.94;
      f(0, yc, 0.332, 0.56, 0.56, 0.012, 0xe6e7e5);                                          // door
      f.disc(0, yc, 0.34, 0.42, 0.016, 0xb9bec2);
      f.disc(0, yc, 0.346, 0.34, 0.012, 0x1f2428);
      f.disc(0, yc, 0.353, 0.24, 0.003, 0x3a4047);
      f(0.245, yc, 0.345, 0.03, 0.2, 0.03, 0x8b9095);                                        // handle
      for (const sy of [-1, 1]) f(-0.275, yc + sy * 0.2, 0.34, 0.03, 0.06, 0.02, 0x8b9095);  // hinges
      f(0, yc - 0.33, 0.333, 0.5, 0.05, 0.008, 0xaeb3b7);                                    // lint drawer
    }
    f(0, 0.97, 0.334, 0.66, 0.1, 0.01, 0x2c3034);                                            // controls
    for (let k = 0; k < 2; k++) {
      const cx = -0.17 + k * 0.34;
      f.disc(cx - 0.06, 0.97, 0.344, 0.06, 0.02, 0xc9cdd0);
      f(cx + 0.05, 0.97, 0.341, 0.09, 0.03, 0.003, 0x9fe6b8, { glow: true });
    }
    f(0, 1.9, 0.1, 0.5, 0.04, 0.3, 0x9aa0a5);                                                // exhaust collar
    f.post(0, 2.05, -0.1, 0.16, 0.34, 0xb4b9bd);
    f.solid(0.35, 0.34, 1.9);
  }
  /* ---- A LAUNDRY SINK: a deep steel tub on four legs, an upstand, a swan tap. */
  function tubSink(B, x, z, yaw) {
    const f = at(B, x, z, yaw);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) f(sx * 0.3, 0.26, sz * 0.22, 0.035, 0.52, 0.035, 0x9aa0a5);
    f(0, 0.16, 0, 0.6, 0.02, 0.44, 0xa4a9ae);                                                // undershelf
    f(0, 0.7, 0, 0.7, 0.36, 0.52, STEEL);                                                    // the tub 0.52..0.88
    f(0, 0.875, 0, 0.6, 0.012, 0.42, 0x596067, { faces: 4 });                                // its inside, in shadow
    f(0, 1.0, -0.245, 0.7, 0.24, 0.02, STEEL);                                               // upstand
    f.post(0, 1.02, -0.18, 0.03, 0.28, CHROME);
    f(0, 1.16, -0.08, 0.025, 0.025, 0.22, CHROME);
    f.post(0, 1.13, 0.02, 0.025, 0.06, CHROME);
    for (const sx of [-1, 1]) f(sx * 0.1, 0.93, -0.18, 0.05, 0.03, 0.03, CHROME);            // taps
    f(0.22, 0.2, 0, 0.14, 0.26, 0.14, 0x2e63b8);                                             // a bottle of soap under it
    f.post(0.22, 0.36, 0, 0.05, 0.06, 0xe9e9e6);
    f.solid(0.35, 0.26, 0.9);
  }
  /* ---- THE FOLDING TABLE: a laminate top on a steel frame, a shelf under
     it, washing folded on it. */
  function foldTable(B, x, z, yaw, len) {
    len = len || 2.0;
    const f = at(B, x, z, yaw);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) f(sx * (len / 2 - 0.06), 0.43, sz * 0.3, 0.04, 0.86, 0.04, 0x8d9398);
    for (const sx of [-1, 1]) f(sx * (len / 2 - 0.06), 0.22, 0, 0.03, 0.03, 0.6, 0x8d9398);
    f(0, 0.24, 0, len - 0.12, 0.02, 0.56, 0x9aa0a5);
    f(0, 0.88, 0, len, 0.04, 0.72, 0xe6e2d6);
    f(0, 0.865, 0, len + 0.01, 0.012, 0.73, 0x8d9398);                                       // edge band
    const PILE = [0xdad6cf, 0x8fa3b5, 0xc98b7a, 0xe8e2d2, 0x6f8a6f];
    for (let i = 0; i < 3; i++) {
      const px = -len / 2 + 0.35 + i * 0.5;
      const n = 2 + (B.h(i, len, 0x1A0D) * 4 | 0);
      for (let q = 0; q < n; q++) f(px, 0.92 + q * 0.035, 0.05 * (i - 1), 0.34 - q * 0.01, 0.034, 0.26, PILE[(i + q) % PILE.length]);
    }
    f.solid(len / 2, 0.36, 0.9);
  }
  /* ---- A LAUNDRY BASKET: slatted sides, a rim with hand holes, a heap in it. */
  function basket(B, x, z, yaw, y0, heap) {
    const f = at(B, x, z, yaw, y0);
    const c = 0xe2dccb;
    f(0, 0.015, 0, 0.5, 0.03, 0.36, c);
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) f(sx * 0.26, 0.16, -0.12 + i * 0.12, 0.02, 0.26, 0.08, c);
    for (const sz of [-1, 1]) for (let i = 0; i < 4; i++) f(-0.18 + i * 0.12, 0.16, sz * 0.19, 0.08, 0.26, 0.02, c);
    f(0, 0.3, 0.19, 0.56, 0.04, 0.03, 0xcfc8b4); f(0, 0.3, -0.19, 0.56, 0.04, 0.03, 0xcfc8b4);
    for (const sx of [-1, 1]) f(sx * 0.27, 0.3, 0, 0.03, 0.04, 0.4, 0xcfc8b4);
    if (heap !== false) {
      f(-0.06, 0.24, 0.02, 0.34, 0.16, 0.26, 0x8fa3b5, { yaw: 0.2 });
      f(0.08, 0.31, -0.03, 0.26, 0.1, 0.2, 0xd9c7b0, { yaw: -0.3 });
      f(-0.1, 0.36, 0.04, 0.16, 0.06, 0.14, 0xb85c5c, { yaw: 0.5 });
    }
  }
  /* ---- THE SOAP MACHINE on the wall: a steel case, a window of boxes on
     shelves, a coin slot, a drop tray. */
  function soapVendor(B, x, z, yaw) {
    const f = at(B, x, z, yaw);
    f(0, 1.35, 0.11, 0.62, 0.9, 0.22, 0x3b6ea8);
    f(0, 1.5, 0.224, 0.5, 0.52, 0.006, 0x16202a);
    const BOX = [0xe0503a, 0xf2c230, 0x3aa56a, 0xf1f1ee];
    for (let r = 0; r < 2; r++) {
      f(0, 1.31 + r * 0.26, 0.2, 0.5, 0.012, 0.04, 0x9aa0a5);
      for (let c = 0; c < 4; c++) f(-0.18 + c * 0.12, 1.4 + r * 0.26, 0.2, 0.09, 0.16, 0.04, BOX[(r + c) % 4]);
    }
    f(0, 1.5, 0.229, 0.5, 0.52, 0.002, 0xbfd6e2, { glass: true });
    f(0.2, 1.13, 0.224, 0.08, 0.12, 0.008, 0xc9cdd0);                                        // coin slot plate
    f(0.2, 1.15, 0.229, 0.006, 0.04, 0.003, 0x101214);
    f(-0.08, 1.0, 0.2, 0.34, 0.1, 0.06, 0x23292e);                                           // tray
    f(-0.08, 1.14, 0.224, 0.3, 0.07, 0.004, 0xf1ead2);                                       // price card
  }
  /* ---- A ROUND WALL CLOCK: case, face, two hands. */
  function wallClock(B, x, z, yaw, y) {
    const f = at(B, x, z, yaw);
    f.disc(0, y, 0.02, 0.34, 0.04, 0x2a2d31);
    f.disc(0, y, 0.042, 0.3, 0.006, 0xf4f2ea);
    f.hang(0, y, 0, { r: 0.15, d1: 0.047, d2: 0.049, lh: 0.075, lm: 0.115, wh: 0.014, wm: 0.01, th: 0.002 });   // hands: core/clockface.js
    f.disc(0, y, 0.05, 0.02, 0.006, 0x8a2020);
  }
  /* ---- A FOUR-DRAWER FILING CABINET: carcass, drawer fronts with a pull
     and a label holder each, a lock, a box file on top. */
  function fileCabinet(B, x, z, yaw, col) {
    const f = at(B, x, z, yaw);
    col = col == null ? 0x7f868c : col;
    f(0, 0.03, 0, 0.44, 0.06, 0.58, DARK);
    f(0, 0.7, 0, 0.47, 1.28, 0.62, col);
    for (let i = 0; i < 4; i++) {
      const yc = 0.22 + i * 0.31;
      f(0, yc, 0.313, 0.43, 0.285, 0.008, 0x8b9298);
      f(0, yc + 0.07, 0.324, 0.16, 0.02, 0.016, 0xc9cdd0);
      f(0, yc - 0.02, 0.319, 0.1, 0.04, 0.003, 0xf0ece0);
    }
    f.disc(0.17, 1.26, 0.318, 0.022, 0.008, 0xc9cdd0);
    f(-0.06, 1.5, 0, 0.09, 0.32, 0.28, 0x2e4a7a); f(0.05, 1.5, 0, 0.09, 0.32, 0.28, 0x7a2e2e);
    f.solid(0.24, 0.31, 1.36);
  }
  /* ---- THE KEY CABINET on the wall: a shallow steel box, its door open
     against the wall, rows of hooks with a tagged key on most of them. */
  function keyCabinet(B, x, z, yaw) {
    const f = at(B, x, z, yaw), yc = 1.5;
    f(0, yc, 0.04, 0.5, 0.62, 0.08, 0x8b9298);
    f(0, yc, 0.078, 0.46, 0.58, 0.004, 0xd9dcdc);
    f(0.5, yc, 0.012, 0.5, 0.62, 0.024, 0x7f868c);                                           // the door, swung open
    f(0.74, yc, 0.03, 0.03, 0.06, 0.012, 0xc9cdd0);
    const TAG = [0xe0503a, 0xf2c230, 0x3aa56a, 0x3b6ea8, 0xf1f1ee];
    for (let r = 0; r < 4; r++) {
      f(0, yc + 0.21 - r * 0.14, 0.082, 0.42, 0.012, 0.006, 0x5d6368);
      for (let c = 0; c < 6; c++) {
        if (B.h(r * 6 + c, 5, 0x4E71) < 0.25) continue;                                      // a key that is out
        const kx = -0.175 + c * 0.07, ky = yc + 0.2 - r * 0.14;
        f(kx, ky - 0.03, 0.088, 0.008, 0.05, 0.004, 0xb9a36a);
        f(kx, ky - 0.075, 0.09, 0.03, 0.04, 0.004, TAG[(r + c) % TAG.length]);
      }
    }
  }
  /* ---- A YEAR PLANNER on the wall: a white sheet ruled in months, marked. */
  function wallPlanner(B, x, z, yaw, w) {
    w = w || 1.3;
    const f = at(B, x, z, yaw), h = 0.8, yc = 1.55;
    f(0, yc, 0.008, w, h, 0.016, 0xf6f4ee);
    f(0, yc + h / 2 - 0.05, 0.018, w, 0.1, 0.004, 0x3b6ea8);
    for (let i = 1; i < 12; i++) f(-w / 2 + i * w / 12, yc - 0.05, 0.018, 0.004, h - 0.12, 0.002, 0xb9bcbc);
    for (let j = 1; j < 6; j++) f(0, yc + h / 2 - 0.1 - j * (h - 0.12) / 6, 0.018, w - 0.02, 0.003, 0.002, 0xc9cccc);
    const MARK = [0xe0503a, 0xf2c230, 0x3aa56a];
    for (let i = 0; i < 14; i++) {
      const c = (B.h(i, 2, 0x91A1) * 12) | 0, r = (B.h(i, 4, 0x91A2) * 6) | 0;
      f(-w / 2 + (c + 0.5) * w / 12, yc + h / 2 - 0.1 - (r + 0.5) * (h - 0.12) / 6, 0.019, w / 12 - 0.02, 0.05, 0.002, MARK[i % 3]);
    }
  }
  /* ---- A COAT STAND: a weighted foot, a pole, four pegs, a coat and a hat. */
  function coatStand(B, x, z) {
    const f = at(B, x, z, 0);
    f.post(0, 0.02, 0, 0.42, 0.04, 0x3a2e24);
    f.post(0, 0.9, 0, 0.045, 1.74, 0x3a2e24);
    for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.4; f(Math.cos(a) * 0.1, 1.68, Math.sin(a) * 0.1, 0.2, 0.025, 0.025, 0x3a2e24, { yaw: -a }); }
    f(0.13, 1.3, 0.05, 0.12, 0.74, 0.34, 0x2c3440);                                          // a coat
    f.post(-0.02, 1.8, 0, 0.3, 0.02, 0x5a4a3a); f.post(-0.02, 1.86, 0, 0.17, 0.1, 0x5a4a3a); // a hat on top
  }
  /* ========================================================================
     THE STOREY
     ======================================================================== */
  const prev = CBZ.fitoutPlanOf("residential");
  function hallGaps(units, axis, at) {
    const g = [];
    for (let i = 0; i < units.length; i++) {
      const w = units[i].wall;
      if (w && w.axis === axis && Math.abs(w.at - at) < 0.03) g.push({ c: w.c, w: 1.24, h: 2.2 });
    }
    g.sort(function (p, q) { return p.c - q.c; });
    return g;
  }
  // the wall a unit's front door is in, from the unit record (the plan's `wall`)
  function wallOf(U) {
    const ax = U.alongX, cx = U.door.x - U.inX * 0.08, cz = U.door.z - U.inZ * 0.08;
    return { axis: ax ? "x" : "z", at: ax ? cz : cx, c: ax ? cx : cz };
  }

  CBZ.fitoutPlan("residential", function (B) {
    const info = B.info || {}, P = info.plan;
    if (!P || !P.halls) return prev ? prev(B) : undefined;
    const props = CBZ.fitoutProps || {};
    const fy = B.fy, ground = B.k === 0;
    const units = info.units || [], rooms = info.rooms || [];
    const doors = units.concat(rooms);
    for (let i = 0; i < doors.length; i++) doors[i].wall = wallOf(doors[i]);
    const paint = [0xd8d2c4, 0xc9cfc8, 0xd4ccbf][(B.h(1, 2, 0x4A11) * 3) | 0];
    const PWH = 0.08;                                    // half a partition

    // ---- the halls ---------------------------------------------------------
    for (let i = 0; i < P.halls.length; i++) {
      const R = P.halls[i], lob = R.kind === "lobby";
      if (ground) B.plane(R.x0, R.z0, R.x1, R.z1, fy, "terrazzo", lob ? 0xffffff : 0xf1eee6, { cell: 1.2 });
      else B.plane(R.x0, R.z0, R.x1, R.z1, fy, "carpet", R.kind === "landing" ? 0xa89a94 : 0xb8a8a0, { cell: 1.2 });
      B.plane(R.x0, R.z0, R.x1, R.z1, B.ceil - 0.01, "plaster", 0xf2f0ea, { down: true, cell: 1.2 });
      const lx = R.x1 - R.x0, lz = R.z1 - R.z0, along = lx >= lz;
      const n = Math.max(1, Math.round((along ? lx : lz) / 4.2));
      for (let q = 0; q < n; q++) {
        const t = (q + 0.5) / n;
        B.light(along ? R.x0 + lx * t : (R.x0 + R.x1) / 2, along ? (R.z0 + R.z1) / 2 : R.z0 + lz * t,
          { kind: lob ? "can" : "dome", r: lob ? 5.6 : 4.6, i: lob ? 0.62 : 0.5, rect: R });
      }
      if (lob) for (const e of [-1, 1]) B.light((R.x0 + R.x1) / 2 + (along ? 0 : e * lx * 0.3), (R.z0 + R.z1) / 2 + (along ? e * lz * 0.3 : 0), { kind: "can", r: 4.5, i: 0.5, rect: R });
      // paint every partition that faces this hall
      for (let w = 0; w < P.walls.length; w++) {
        const W = P.walls[w];
        if (W.axis === "x") {
          for (const e of [[R.z0, 1], [R.z1, -1]]) {
            if (Math.abs(W.at - e[0]) > 0.03) continue;
            const a = Math.max(W.a - PWH, R.x0), b2 = Math.min(W.b + PWH, R.x1);
            if (b2 - a < 0.1) continue;
            const gaps = hallGaps(doors, "x", W.at).filter(function (g) { return g.c > a && g.c < b2; });
            B.skin("x", W.at + e[1] * PWH, a, b2, e[1], { tint: paint, gaps: gaps });
          }
        } else {
          for (const e of [[R.x0, 1], [R.x1, -1]]) {
            if (Math.abs(W.at - e[0]) > 0.03) continue;
            const a = Math.max(W.a - PWH, R.z0), b2 = Math.min(W.b + PWH, R.z1);
            if (b2 - a < 0.1) continue;
            const gaps = hallGaps(doors, "z", W.at).filter(function (g) { return g.c > a && g.c < b2; });
            B.skin("z", W.at + e[1] * PWH, a, b2, e[1], { tint: paint, gaps: gaps });
          }
        }
      }
    }
    // ---- every front door: a frame on the hall side, a mat ------------------
    for (let i = 0; i < doors.length; i++) {
      const U = doors[i], ax = U.alongX, w = U.wall;
      const out = -(ax ? U.inZ : U.inX);                  // toward the hall
      const off = w.at + out * (PWH + 0.03), fc = 0x6a5a48;
      for (const s2 of [-1, 1]) B.box(ax ? w.c + s2 * 0.62 : off, B.y0 + 1.1, ax ? off : w.c + s2 * 0.62, ax ? 0.07 : 0.06, 2.2, ax ? 0.06 : 0.07, fc);
      B.box(ax ? w.c : off, B.y0 + 2.23, ax ? off : w.c, ax ? 1.32 : 0.06, 0.07, ax ? 0.06 : 1.32, fc);
      const mo = w.at + out * (PWH + 0.35);
      if (U.id && B.h(w.c, i, 0x4A12) < 0.7)
        B.box(ax ? w.c : mo, fy + 0.006, ax ? mo : w.c, ax ? 0.8 : 0.5, 0.012, ax ? 0.5 : 0.8, [0x4a3a2a, 0x3a4a5a, 0x5a2a2a][i % 3], { faces: 4 });
      // a brass number plate beside a flat's door
      if (U.id) B.box(ax ? w.c + 0.80 : off - out * 0.02, B.y0 + 1.55, ax ? off - out * 0.02 : w.c + 0.80, ax ? 0.12 : 0.012, 0.08, ax ? 0.012 : 0.12, 0xb99347);
    }
    // ---- the flats -----------------------------------------------------------
    for (let i = 0; i < units.length; i++) {
      const U = units[i];
      try { if (U.house) props.drawHomeUnit(B, U); else if (!U.home) props.drawUnit(B, U); }
      catch (e) { if (window.console) console.warn("[flat fit-out]", e); }
    }
    // ---- the building's own rooms --------------------------------------------
    const F = CBZ.resPlanFrame ? CBZ.resPlanFrame(B.b) : null;
    if (ground && P.lobby && F) { try { lobby(B, P, F, units.length); } catch (e) { if (window.console) console.warn("[lobby]", e); } }
    for (let i = 0; i < rooms.length; i++) {
      try { if (rooms[i].kind === "laundry") laundry(B, rooms[i], F); else office(B, rooms[i], F); }
      catch (e) { if (window.console) console.warn("[block room]", e); }
    }
    if (P.landing && F) { try { landing(B, P, F); } catch (e) { if (window.console) console.warn("[landing]", e); } }
  });

  // A mixed-use tower declares its extra floors without running the
  // eager residential pass. Build the same floor plan when it is visited.
  // The record lives on this declaration. Door IDs, leases, occupant
  // identities and seat references consequently survive a floor rebuild.
  const singleFlat = CBZ.fitoutPlanOf("flat");
  CBZ.fitoutPlan("flat", function (B) {
    const info = B.info;
    if (!info || info.floor !== B.k || !info.floors || B.k === 0 ||
        info.vacant || info.zones || !CBZ.resPlan || !CBZ.fitoutUnitPlan) return singleFlat(B);
    if (!info.plan) {
      // Four larger units limit per-visit work and leave the same layout
      // on phones and desktops. Keep stair and lift access in resPlan.
      const P = CBZ.resPlan(B.b, B.k, { cap: 4 });
      if (!P || !P.units.length) return singleFlat(B);
      const units = P.units;
      for (let i = 0; i < units.length; i++) {
        const U = units[i];
        U.n = i; U.floor = B.k; U.y = B.y0;
        U.id = "apt:" + Math.round(B.ox) + "_" + Math.round(B.oz) + ":" + B.k + ":" + i;
        U.label = "Unit " + (B.k + 1) + String.fromCharCode(65 + i);
        U.hotel = !!B.b.hotelRooms;
        U.plan = CBZ.fitoutUnitPlan(U, i);
      }
      info.plan = P;
      info.units = units;
    }
    // Physical walls with full-height lintels. The block pass below
    // supplies the paint, casings, lights, furniture and resident posts.
    for (const W of info.plan.walls) {
      const gaps = hallGaps(info.units, W.axis, W.at).filter(g => g.c > W.a && g.c < W.b);
      for (const g of gaps) { g.w = 1.12; g.h = 2.15; }
      B.wall(W.axis, W.at, W.a - 0.08, W.b + 0.08, { t: 0.16, gaps, noCasing: true, noSkirt: true });
    }
    for (const U of info.units) {
      const W = U.wall, ax = U.alongX;
      const x = ax ? W.c : W.at, z = ax ? W.at : W.c;
      const hw = ax ? 0.56 : 0.08, hd = ax ? 0.08 : 0.56;
      const col = B.solid(x - hw, x + hw, z - hd, z + hd, B.y0, B.y0 + 2.15);
      if (col) {
        col.door = true;
        B.unitDoor({ id: U.id, label: U.label, b: B.b, x: B.ox + x, z: B.oz + z,
          floorY: B.y0, col, runX: ax, w: 1.12, h: 2.15, kit: true,
          hex: 0x6a4834, hinge: -1, side: ax ? U.inZ : U.inX });
      }
      const bed = U.plan && U.plan.bed;
      if (bed) {
        const r = B.furn("bed", bed.x, bed.z, bed.yaw, { len: bed.len, wide: bed.wide,
          tone: bed.tone, two: !U.hotel && U.plan.tenant !== "vacant" && CBZ.residents && CBZ.residents.unit(B.ox, B.oz, U).n > 1 });
        U.bedRecs = r && r.beds || [];
        U.bedRec = U.bedRecs[0];
      }
      const kitchen = U.plan && U.plan.kitchen;
      if (kitchen) B.loot(kitchen.x, kitchen.z, "kitchen");
    }
    return CBZ.fitoutPlanOf("residential")(B);
  });

  /* THE LOBBY. In (dep, lat): the street door at dep 0; the mailboxes on one
     side wall by the door, the notice board and a bench on the other; the
     way on is the hall in the middle of the back wall, a plant either side. */
  function lobby(B, P, F, nFlats) {
    const R = P.lobby, fy = B.fy;
    const l0 = Math.min(F.lat(R.x0, R.z0), F.lat(R.x1, R.z1)), l1 = Math.max(F.lat(R.x0, R.z0), F.lat(R.x1, R.z1));
    const d1 = Math.max(F.dep(R.x0, R.z0), F.dep(R.x1, R.z1));
    const s0 = F.s0;
    const face = function (dd, dl) { return yawOf(F.nx * dd + F.tx * dl, F.nz * dd + F.tz * dl); };
    // the entry mat, let into the floor inside the door
    { const p = F.pt(Math.min(1.0, d1 * 0.32), s0); B.box(p.x, fy + 0.005, p.z, F.along ? 1.5 : 2.2, 0.01, F.along ? 2.2 : 1.5, 0x3a3630, { faces: 4 });
      B.box(p.x, fy + 0.003, p.z, F.along ? 1.6 : 2.3, 0.006, F.along ? 2.3 : 1.6, 0x8d9398, { faces: 4 }); }
    // the mailboxes on one side wall, clear of any room door near the back of the lobby
    const sideDep = Math.max(1.05, Math.min(1.6, (d1 - 1.6) * 0.55));
    const mbCols = d1 < 4.2 ? 3 : 5;
    { const p = F.pt(sideDep, l1 - 0.08); mailboxes(B, p.x, p.z, face(0, -1), mbCols, nFlats > 14 ? 5 : 4);
      const q = F.pt(0.36, l1 - 0.08); entryPanel(B, q.x, q.z, face(0, -1)); }
    // the notice board, and a bench under it, on the other
    const nbW = d1 < 4.2 ? 0.95 : 1.3;
    { const p = F.pt(sideDep, l0 + 0.08); noticeBoard(B, p.x, p.z, face(0, 1), nbW, 3);
      if (l1 - l0 >= 3.8) { const q = F.pt(sideDep, l0 + 0.36); B.furn("bench", q.x, q.z, face(0, 1), { len: d1 < 4.2 ? 1.2 : 1.6, loose: false }); } }
    // a plant each side of the way on
    if (props().plant && Math.min(s0 - l0, l1 - s0) >= 1.5) for (const e of [-1, 1]) {
      const p = F.pt(d1 - 0.5, s0 + e * (Math.min(s0 - l0, l1 - s0) - 0.5));
      props().plant(B, p.x, p.z, fy, true, e + 2);
    }
    // the building directory on the back wall, by the hall (only when wide enough)
    if (s0 - l0 >= 2.15) { const p = F.pt(d1 - 0.08, s0 - 1.75); directory(B, p.x, p.z, face(-1, 0)); }
  }
  function props() { return CBZ.fitoutProps || {}; }
  /* a directory board: a black felt panel in a brass frame, rows of white letters */
  function directory(B, x, z, yaw) {
    const f = at(B, x, z, yaw), yc = 1.55;
    f(0, yc, 0.014, 0.62, 0.86, 0.028, 0xb99347);
    f(0, yc, 0.03, 0.54, 0.78, 0.004, 0x15171a);
    f(0, yc + 0.32, 0.034, 0.3, 0.035, 0.002, 0xe9e6dc);
    for (let r = 0; r < 9; r++) {
      f(-0.17, yc + 0.22 - r * 0.065, 0.034, 0.1, 0.02, 0.002, 0xe9e6dc);
      f(0.08, yc + 0.22 - r * 0.065, 0.034, 0.16 + B.h(r, 3, 0xD1A) * 0.12, 0.02, 0.002, 0xcfccc2);
    }
  }

  // a room's (d, t) frame and which of its side walls is the building's front
  function roomFrame(R, F) {
    const f = props().frame(R);
    const a = f.P(1, f.tLo + 0.5), b2 = f.P(1, f.tHi - 0.5);
    const frontLo = F ? F.dep(a.x, a.z) < F.dep(b2.x, b2.z) : true;      // the tLo wall is the street wall
    return { f: f, D: f.D, tLo: f.tLo, tHi: f.tHi,
      tFront: frontLo ? f.tLo : f.tHi, tBack: frontLo ? f.tHi : f.tLo, sgn: frontLo ? 1 : -1 };
  }
  function roomFinish(B, R, floorMat, tint, wallTint) {
    const P = props();
    B.plane(R.x0, R.z0, R.x1, R.z1, B.fy, floorMat, tint, { cell: floorMat === "tile" ? 0.6 : 1.0 });
    B.plane(R.x0, R.z0, R.x1, R.z1, B.ceil - 0.01, "plaster", 0xf4f2ec, { down: true, cell: 1.2 });
    const f = P.frame(R);
    P.skinAt(B, R, f, "d", 0, f.tLo, f.tHi, { side: 1, tint: wallTint, gaps: [{ c: 0, w: 1.24, h: 2.2 }] });
    if (R.partyLo) P.skinAt(B, R, f, "t", f.tLo, 0, f.D, { side: 1, tint: wallTint });
    if (R.partyHi) P.skinAt(B, R, f, "t", f.tHi, 0, f.D, { side: -1, tint: wallTint });
  }

  /* THE LAUNDRY. The machines stand along the wall it shares with the flats
     (where the plumbing is), washers first, the stacked dryers, the sink at
     the far end. The folding table is under the street windows. */
  function laundry(B, R, F) {
    const Q = roomFrame(R, F), f = Q.f, D = Q.D, sg = Q.sgn;
    roomFinish(B, R, "tile", 0xe6ecee, 0xdfe6e4);
    const P = props();
    // tile behind the machines to 1.5 m
    P.skinAt(B, R, f, "t", Q.tBack - sg * 0.008, 0.6, D - 0.1, { side: -sg, mat: "subway", tint: 0xffffff, h: 1.5, noSkirt: true });
    const yM = f.yaw(0, -sg);                              // the machines face the street side
    const tM = Q.tBack - sg * 0.37;
    let d = Math.min(1.5, Math.max(0.8, D * 0.25));
    const nW = Math.max(1, Math.min(4, Math.floor((D - 2.6) / 0.66)));
    const LOAD = [0x39434b, 0x5a6f8a, 0x8a5a5a, 0x39434b];
    for (let i = 0; i < nW && d + 0.64 < D - 0.15; i++) { const p = f.P(d + 0.32, tM); washer(B, p.x, p.z, yM, { load: LOAD[i % 4] }); d += 0.66; }
    d += 0.25;
    for (let i = 0; i < 2 && d + 0.74 < D - 0.9; i++) { const p = f.P(d + 0.36, Q.tBack - sg * 0.4); dryerStack(B, p.x, p.z, yM); d += 0.74; }
    d += 0.25;
    if (d + 0.8 < D - 0.15) { const p = f.P(d + 0.38, Q.tBack - sg * 0.32); tubSink(B, p.x, p.z, yM); }
    // the folding table under the windows, a basket on it and two on the floor
    const tT = Q.tFront + sg * 0.5, tl = Math.min(2.4, D - 2.4);
    if (tl >= 1.1) { const p = f.P(D * 0.55, tT); foldTable(B, p.x, p.z, f.yaw(0, sg), tl);
      const q = f.P(D * 0.55 + tl / 2 - 0.4, tT); basket(B, q.x, q.z, f.yaw(0, sg), B.fy + 0.9); }
    if (tl >= 1.4 && D >= 4.2) { const p = f.P(D * 0.55 - tl / 2 - 0.6, tT + sg * 0.05); basket(B, p.x, p.z, f.yaw(1, 0)); }
    if (D >= 3.8) { const p = f.P(2.4, (Q.tBack + Q.tFront) / 2 + sg * 0.4); basket(B, p.x, p.z, f.yaw(0, 1), null, false); }
    // a bench in the middle to wait on
    if (D >= 4.0 && Math.abs(Q.tBack - Q.tFront) >= 3.2) { const p = f.P(D * 0.5, (Q.tBack + Q.tFront) / 2); B.furn("bench", p.x, p.z, f.yaw(0, sg), { len: 1.6, back: false, loose: false }); }
    // on the door wall, street side of the door: the rules, then the soap
    // machine; the clock over the door
    const room = Math.abs(Q.tFront);
    if (room > 1.9) { const p = f.P(0.012, -sg * Math.min(2.5, room - 0.5)); soapVendor(B, p.x, p.z, f.yaw(1, 0)); }
    if (room > 3.1) { const p = f.P(0.012, -sg * 1.35); noticeBoard(B, p.x, p.z, f.yaw(1, 0), 0.8, 9); }
    { const p = f.P(0.012, 0); wallClock(B, p.x, p.z, f.yaw(1, 0), 2.45); }
    const mid = f.P(D / 2, (f.tLo + f.tHi) / 2);
    for (const e of [-1, 1]) { const p = f.P(D / 2 + e * D * 0.25, (f.tLo + f.tHi) / 2); B.light(p.x, p.z, { kind: "strip", len: 1.5, axis: R.alongX ? "z" : "x", r: 6, i: 0.7, color: 0xf4f8ff, rect: R }); }
    B.light(mid.x, mid.z, { kind: "none", r: 5, i: 0.3, rect: R });
  }

  /* THE MANAGER'S OFFICE. His desk faces the door across the room, two
     chairs in front of it; filing cabinets and the key cabinet on the wall
     behind him, the year planner beside it. */
  function office(B, R, F) {
    const Q = roomFrame(R, F), f = Q.f, D = Q.D, sg = Q.sgn;
    roomFinish(B, R, "carpet", 0x8f958c, 0xe6e0d2);
    const P = props();
    // A SMALL ONE (a narrow block's is two and a half metres deep): the desk against the far
    // wall, clear of the door. Laid out like the big one it stood thirty centimetres in from
    // the door wall, across the doorway, and the manager's office of seven blocks had no way in.
    if (D < 4.3) {
      const wide = Math.abs(Q.tBack - Q.tFront), td = Q.tFront + sg * 0.97;
      { const p = f.P(D - 0.44, td); B.furn("desk", p.x, p.z, f.yaw(1, 0), { len: 1.7, deep: 0.8 }); }
      if (wide > 2.6) { const p = f.P(D - 0.33, Q.tBack - sg * 0.3); fileCabinet(B, p.x, p.z, f.yaw(-1, 0), 0x6f767c); }
      { const p = f.P(D - 0.9, Q.tBack - sg * 0.008); if (D > 1.9) keyCabinet(B, p.x, p.z, f.yaw(0, -sg)); }
      { const p = f.P(D * 0.55, (f.tLo + f.tHi) / 2); B.light(p.x, p.z, { kind: "dome", r: 4.4, i: 0.6, rect: R }); }
      return;
    }
    // (a hand's breadth off the middle, towards the cabinets: one proper way round the desk, not two tight ones)
    const tMid = (f.tLo + f.tHi) / 2 + sg * 0.14;
    const dDesk = Math.min(D - 2.2, Math.max(3.0, D * 0.5));
    // a rug under the desk group
    { const p = f.P(dDesk - 0.4, tMid); B.box(p.x, B.fy + 0.006, p.z, R.alongX ? 2.6 : 3.4, 0.012, R.alongX ? 3.4 : 2.6, 0x6d5148, { faces: 4 }); }
    { const p = f.P(dDesk, tMid); B.furn("desk", p.x, p.z, f.yaw(-1, 0), { len: 1.7, deep: 0.8 }); }
    for (const e of [-1, 1]) { const p = f.P(dDesk - 1.35, tMid + e * 0.5); B.furn("chair", p.x, p.z, f.yaw(1, 0)); }
    // behind him, against the party wall at the back of the room
    const tW = Q.tBack - sg * 0.33;
    for (let i = 0; i < 2; i++) { const p = f.P(dDesk + 0.9 + i * 0.5, tW); fileCabinet(B, p.x, p.z, f.yaw(0, -sg), i ? 0x6f767c : 0x7f868c); }
    { const p = f.P(dDesk - 0.6, Q.tBack - sg * 0.008); keyCabinet(B, p.x, p.z, f.yaw(0, -sg)); }
    { const p = f.P(dDesk - 2.4, Q.tBack - sg * 0.008); if (dDesk - 2.4 > 0.9) wallPlanner(B, p.x, p.z, f.yaw(0, -sg), 1.3); }
    // by the door: a coat stand, a shelf of box files on the door wall
    { const p = f.P(0.5, sg * 0.95 * (Math.abs(Q.tBack) > 1.5 ? 1 : -1)); coatStand(B, p.x, p.z); }
    { const t = -sg * 1.9; if (Math.abs(Q.tFront) > 2.6) { const p = f.P(0.27, t); B.furn("shelf", p.x, p.z, f.yaw(1, 0), { len: 1.2, deep: 0.4, h: 1.9 }); } }
    if (P.plant) { const p = f.P(D - 0.5, Q.tBack - sg * 0.5); P.plant(B, p.x, p.z, B.fy, true, 4); }
    { const p = f.P(dDesk - 0.3, tMid); B.light(p.x, p.z, { kind: "pendant", drop: 0.55, r: 5.5, i: 0.65, rect: R }); }
    { const p = f.P(D * 0.2, tMid); B.light(p.x, p.z, { kind: "dome", r: 4, i: 0.45, rect: R }); }
  }

  /* THE END OF THE HALL. Where the lift stops on this storey its doors are
     the far wall and the floor in front of them is kept clear. On a storey
     it passes (the lift serves the lobby, the listed home's floor and the
     roof) or in a building with none, the end of the hall is a place to
     sit: a bench, a picture over it, a plant. */
  function landing(B, P, F) {
    const R = P.landing, fy = B.fy;
    const l0 = Math.min(F.lat(R.x0, R.z0), F.lat(R.x1, R.z1)), l1 = Math.max(F.lat(R.x0, R.z0), F.lat(R.x1, R.z1));
    const d1 = Math.max(F.dep(R.x0, R.z0), F.dep(R.x1, R.z1));
    const face = function (dd, dl) { return yawOf(F.nx * dd + F.tx * dl, F.nz * dd + F.tz * dl); };
    const ss = P.stair ? P.stair.side : 1;
    let lift = null;
    const els = CBZ.cityElevators ? CBZ.cityElevators() : [];
    for (let i = 0; i < els.length; i++) if (els[i].b && els[i].b.group === B.b.group) lift = els[i];
    let stopHere = false;
    if (lift && P.liftEnd) for (const s of lift.stops) if (Math.abs(s.base - (B.y0 < 0.5 ? 0 : B.y0)) < 0.6) stopHere = true;
    if (props().plant && l1 - l0 > 2.4) { const p = F.pt(d1 - 0.45, F.s0 - ss * ((l1 - l0) / 2 - 0.42)); props().plant(B, p.x, p.z, fy, true, 6); }
    if (stopHere) return;
    // the wall at the end: where the lift passes it is the shaft's own steel,
    // so it gets a painted lining (o.free: it stands in the chase's margin on
    // purpose); with no lift the recess is the seat's
    const passes = !!(lift && P.liftEnd);
    const back = passes ? d1 : F.D;
    const H = B.ceil - fy, w = l1 - l0 - 0.16;
    if (passes) {
      const p = F.pt(d1 - 0.02, F.s0), f = at(B, p.x, p.z, face(-1, 0));
      f(0, H / 2, 0, w, H, 0.04, 0xd9d3c6, { free: true, mat: "plaster" });
      f(0, 0.05, 0.03, w, 0.1, 0.02, 0xf2efe8, { free: true });
    }
    // (the seat stands clear of the chase: the fit-out draws nothing inside it)
    const seat = back - (passes ? 0.72 : 0.34);
    { const p = F.pt(seat, F.s0 + ss * 0.2); B.furn("bench", p.x, p.z, face(-1, 0), { len: 1.5, loose: false, back: !passes });
      const q = F.pt(back - (passes ? 0.045 : 0.02), F.s0 + ss * 0.2); picture(B, q.x, q.z, face(-1, 0), 0.9, 0.62, 1.62, 5 + B.k, passes); }
  }
  /* a framed print: a moulded frame, a mount, a picture in three bands */
  function picture(B, x, z, yaw, w, h, yc, salt, free) {
    const f = at(B, x, z, yaw), o = free ? { free: true } : null;
    const TONE = [[0x8fa9bd, 0x5f7f6a, 0xcbb994], [0xd6a777, 0x8b5e4a, 0x3f4f63], [0xbfc8cf, 0x7d8a72, 0x4a5a48], [0xe1c9a0, 0xb0705a, 0x5a4a5a]][(salt | 0) % 4];
    f(0, yc, 0.014, w, h, 0.028, 0x2b2622, o);
    f(0, yc, 0.03, w - 0.07, h - 0.07, 0.004, 0xf3efe6, o);
    const iw = w - 0.2, ih = h - 0.2;
    f(0, yc + ih * 0.27, 0.033, iw, ih * 0.46, 0.002, TONE[0], o);
    f(0, yc - ih * 0.1, 0.033, iw, ih * 0.28, 0.002, TONE[1], o);
    f(0, yc - ih * 0.37, 0.033, iw, ih * 0.26, 0.002, TONE[2], o);
    f(-iw * 0.2, yc + ih * 0.02, 0.0345, iw * 0.3, ih * 0.16, 0.002, TONE[2], o);
  }

  CBZ.homeProps = { at: at, mailboxes: mailboxes, noticeBoard: noticeBoard, entryPanel: entryPanel, washer: washer,
    dryerStack: dryerStack, tubSink: tubSink, foldTable: foldTable, basket: basket, soapVendor: soapVendor,
    wallClock: wallClock, fileCabinet: fileCabinet, keyCabinet: keyCabinet, wallPlanner: wallPlanner,
    coatStand: coatStand, directory: directory, picture: picture };
})();
