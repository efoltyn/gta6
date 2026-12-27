/* ============================================================
   city/civic_upper.js — THE STOREYS OVER A PUBLIC BUILDING.

   Over the courthouse's courtroom, the federal building's counter hall, the
   records office, the post office and City Hall stood the same thing: a desk
   farm, a store of racks or one meeting table on a 27 m plate, whatever the
   office mix dealt. City Hall's top floor was a gang boss's flat laid over a
   full desk farm, with desks through the living room, and its first floor
   had a partition running through the desks. A courthouse has more than one
   courtroom, a jury room, chambers, a law library and its records; a federal
   building has agencies with their own counters, interview rooms, an
   evidence store, a director; a post office sorts its mail upstairs.

   Every upper storey is now ONE plan with that building's rooms on it:

     a corridor across the building on the lift's line, a spur to the stair,
     a row of rooms on the street side, the floor's big room and (on the
     first floor of the guarded buildings) the security office on the far
     side. Each room has a wall, a door on the corridor and what the room is
     for inside it. Tall storage stands on partitions, never across a window.

   The plan is city/civic_rooms.js's frame (`a` along the door wall, `v` in
   from it, the stair core on the +a side) and its drawing kit; the rooms are
   built by the walk-in fit-out when you are in the building, like the
   hospital ward. Two things stand at world build, through
   CBZ.civicUpperEager: the security control room (interior_programs.js's own
   program, given its room instead of the plate, so the CCTV console keeps
   working) and where City Hall's guards and the mayor stand
   (city/occupy.js reads them instead of laying its own desk farm and suite).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const CR = CBZ && CBZ.civicRooms;
  if (!CR || !CR.kit) return;
  const K = CR.kit, T = K.T, C = K.C, finish = K.finish, shade = K.shade;
  const min = Math.min, max = Math.max, PI = Math.PI;
  const SEC_W = 7.2;                         // the security office's width beside the stair

  /* ---- WHAT IS ON EACH STOREY ------------------------------------------------
     front: the street side's rooms, from the far wall to the stair's side;
     back: the far side's. [kind, weight] or [kind, weight, { opts }]. */
  const LOOK = {
    court:  { mat: "terrazzo", tint: 0xf0ece4, wall: 0xe6dfd0, leaf: C.oak, room: "wood", rtint: 0xffffff },
    fed:    { mat: "terrazzo", tint: 0xe8e8ea, wall: 0xe4e2dc, leaf: 0x8a8f96, room: "carpet", rtint: 0x8f9aa8 },
    plain:  { mat: "vinyl", tint: 0xe2e6dc, wall: 0xe0e2d8, leaf: 0xd8d2c4, room: "vinyl", rtint: 0xded9cc },
    post:   { mat: "vinyl", tint: 0xe6ebf0, wall: 0xe6e2d6, leaf: 0xd8d2c4, room: "vinyl", rtint: 0xded9cc },
    hall:   { mat: "terrazzo", tint: 0xf0ece4, wall: 0xe9e4da, leaf: C.oak, room: "carpet", rtint: 0xa8b4c8 },
  };
  const FLOORS = {
    courthouse: { look: "court", floors: [
      { front: [["jury", 1.3], ["consult", 0.75], ["consult", 0.75], ["wc", 0.55]], back: [["court", 1], ["security"]] },
      { front: [["office", 1, { tone: "judge" }], ["office", 1, { tone: "judge" }], ["office", 1, { tone: "judge" }]], back: [["lawlib", 1]] },
      { front: [["clerks", 1.3], ["office", 0.8], ["staff", 0.9]], back: [["records", 1]] },
    ] },
    federal: { look: "fed", floors: [
      { front: [["consult", 0.7, { mirror: 1 }], ["consult", 0.7, { mirror: 1 }], ["office", 0.9], ["wc", 0.55]], back: [["agency", 1], ["security"]] },
      { front: [["consult", 0.7, { mirror: 1 }], ["evidence", 0.9], ["meeting", 1.1]], back: [["bullpen", 1]] },
      { front: [["office", 1.1, { tone: "exec" }], ["meeting", 1], ["comms", 0.8]], back: [["records", 0.9], ["clerks", 1.1]] },
    ] },
    dmv: { look: "plain", floors: [
      { front: [["clerks", 1.1], ["office", 0.8], ["staff", 0.9]], back: [["testhall", 1]] },
      { front: [["clerks", 1.3], ["office", 0.8], ["wc", 0.5]], back: [["records", 1]] },
    ] },
    postoffice: { look: "post", floors: [
      { front: [["parcels", 1.2], ["office", 0.85], ["staff", 0.9]], back: [["sorting", 1]] },
      { front: [["clerks", 1.3], ["meeting", 1], ["wc", 0.5]], back: [["records", 1, { kind: "mail" }]] },
    ] },
    library: { look: "court", floors: [
      { front: [["meeting", 1], ["meeting", 1], ["office", 0.9], ["wc", 0.5]], back: [["lawlib", 1]] },
    ] },
    // (the council sits on City Hall's ground floor, in the public hall
    //  games/government.js furnishes: no second chamber is stamped over it)
    cityhall: { look: "hall", floors: [
      { front: [["meeting", 1.2], ["office", 0.9], ["wc", 0.5]], back: [["planning", 1], ["security"]] },
      { front: [["clerks", 1.3], ["office", 0.8], ["staff", 0.8]], back: [["agency", 1]] },
      { front: [["secretary", 1.1, { open: 1 }], ["office", 0.9, { tone: "exec" }], ["meeting", 1]], back: [["mayor", 1]] },
    ] },
    // the storey over the bus station: its control room (dispatch at the
    // screens, the radio racks), the depot office, the drivers' mess
    transit: { look: "plain", floors: [
      { front: [["office", 0.9], ["staff", 1.1], ["wc", 0.55]], back: [["comms", 0.8], ["clerks", 1.2]] },
    ] },
    // the storey over the Speedway's betting hall: the promoter's office, the
    // race office, the boardroom (it was an empty plate with one glass box)
    raceway: { look: "fed", floors: [
      { front: [["office", 1.1, { tone: "exec" }], ["meeting", 1], ["wc", 0.55]], back: [["clerks", 1.2], ["records", 0.8]] },
    ] },
    // the fire house's floor over the bay: the bunk room the pole drops from, the officers' office, the locker room
    firestation: { look: "plain", floors: [
      { front: [["office", 1], ["staff", 1], ["wc", 0.55]], back: [["bunks", 1]] },
    ] },
    cityannex: { look: "hall", floors: [
      { front: [["meeting", 1.1], ["office", 0.9], ["wc", 0.5]], back: [["agency", 1], ["security"]] },
      { front: [["clerks", 1.3], ["office", 0.8], ["staff", 0.8]], back: [["planning", 1]] },
    ] },
  };
  function floorOf(kind, k, n) {
    const def = FLOORS[kind];
    if (!def || k < 1) return null;
    // the top storey of a taller shell is the last floor in the list; the ones between repeat the middle
    // (a two-storey shell keeps the first floor's rooms: the security office is on it)
    const L = def.floors, i = (n > 2 && k === n - 1) ? L.length - 1 : min(k - 1, L.length - 1);
    return { def: def, fl: L[max(0, i)], look: LOOK[def.look] || LOOK.plain };
  }
  // a fire house's pole: the back corner of the bay on the far side from the
  // stair, the same spot on every storey (city/downtown_rooms.js stands the
  // bay under it)
  function firePole(Q) {
    const RD = min(7.6, max(6.2, Q.Bi * 0.32)), VB = Q.Bi - RD;
    return { a: -Q.Ti + 1.5, v: VB - 1.4, VB: VB };
  }
  // the corridor: on the lift's line, as the hospital ward's is
  function lines(Q) {
    const L = Q.L, lc = L ? (L.v0 + L.v1) / 2 : 11.5;
    return { c0: lc - 1.2, c1: lc + 1.2, w0: Q.F.wt };
  }
  // a band's rooms, each with its span along a
  function spansOf(rooms, a0, a1) {
    let fixed = 0, ws = 0;
    for (const r of rooms) { if (r[0] === "security") fixed += SEC_W; else ws += (r[1] || 1); }
    const out = [];
    let a = a0;
    for (const r of rooms) {
      const wd = r[0] === "security" ? SEC_W : (a1 - a0 - fixed) * (r[1] || 1) / ws;
      out.push({ kind: r[0], o: r[2] || {}, a0: a, a1: a + wd });
      a += wd;
    }
    return out;
  }
  function ok(b, kind, k, n, Q) {
    if (!FLOORS[kind] || k < 1 || !Q || !Q.S || !Q.M) return false;
    const ln = lines(Q);
    return (Q.colR + Q.Ti) >= 16 && (Q.Bi - ln.c1) >= 9 && (ln.c0 - ln.w0) >= 6;
  }

  /* ==========================================================================
     SMALL PIECES — built from their parts. `L` is a room's or a piece's frame.
     ========================================================================== */
  // a whiteboard on the wall at f = 0: the frame, the board, the pen tray, three pens, something written
  function whiteboard(L, len) {
    L = K.backed(L);
    L.box(0, 0.015, 0.95, len, 1.15, 0.03, 0xb9bec4); L.box(0, 0.032, 0.98, len - 0.06, 1.09, 0.004, 0xf6f6f2);
    L.box(0, 0.06, 0.93, len * 0.6, 0.02, 0.07, 0xb9bec4);
    for (let i = 0; i < 3; i++) L.box(-0.2 + i * 0.16, 0.06, 0.95, 0.12, 0.018, 0.018, [0x1c1d20, 0xb3342e, 0x2f5fa8][i]);
    for (let i = 0; i < 4; i++) L.box(-len * 0.2, 0.036, 1.75 - i * 0.16, len * (0.42 - i * 0.06), 0.012, 0.002, i === 0 ? 0xb3342e : 0x2a3a5a);
  }
  // a pin board: a frame, cork, papers pinned to it
  function pinboard(L, len, seed) {
    L = K.backed(L);
    L.box(0, 0.012, 1.0, len, 1.0, 0.024, 0x6a5a44); L.box(0, 0.026, 1.03, len - 0.06, 0.94, 0.004, 0xb08a5a);
    let sd = ((seed | 0) * 2654435761 >>> 0) || 5;
    const rnd = function () { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    const n = max(3, Math.round(len / 0.34));
    for (let i = 0; i < n; i++) {
      const r = -len / 2 + 0.2 + (i + rnd() * 0.5) * (len - 0.4) / n, y = 1.15 + rnd() * 0.5;
      L.box(r, 0.03, y, 0.2, 0.28, 0.002, rnd() < 0.3 ? 0xf0d878 : C.paper); L.cyl(r, 0.03, y + 0.26, 0.016, 0.006, C.red, { seg: 6 });
    }
  }
  // a coat stand: a foot, a pole, four arms, a coat on one
  function coatStand(L) {
    L.cyl(0, 0, 0, 0.44, 0.04, C.walnut, { seg: 8 }); L.cyl(0, 0, 0.04, 0.04, 1.7, C.walnut, { seg: 8 });
    for (let i = 0; i < 4; i++) L.rot(0, 0, 1.62, 0.3, 0.025, 0.025, i * PI / 4, C.walnut);
    L.box(0.02, 0.1, 0.62, 0.42, 1.0, 0.1, 0x3a3f4a);
  }
  // a kitchenette along a wall (back at f = 0): base units, a worktop, a sink, cupboards over, a microwave, a kettle, the fridge at its end
  function kitchenette(L, len) {
    L = K.backed(L);
    const bl = len - 0.7;                                                           // the run of units; the fridge takes the rest
    L.box(-0.35, 0.3, 0.1, bl, 0.78, 0.58, 0xe4e0d6); L.box(-0.35, 0.32, 0, bl - 0.04, 0.1, 0.5, 0x2a2d31);
    L.box(-0.35, 0.31, 0.88, bl + 0.02, 0.04, 0.62, 0x4a4640); L.box(-0.35, 0.015, 0.92, bl, 0.5, 0.02, 0xdfe6e2);   // worktop, splashback
    const n = max(2, Math.round(bl / 0.55));
    for (let i = 0; i < n; i++) {
      const r = -0.35 - bl / 2 + (i + 0.5) * bl / n;
      L.box(r, 0.595, 0.14, bl / n - 0.02, 0.7, 0.012, 0xeeeae0); L.box(r, 0.607, 0.76, 0.14, 0.02, 0.02, C.chrome);
      L.box(r, 0.17, 1.5, bl / n - 0.02, 0.62, 0.34, 0xe4e0d6); L.box(r, 0.345, 1.52, bl / n - 0.04, 0.58, 0.012, 0xeeeae0); L.box(r, 0.357, 1.56, 0.02, 0.12, 0.02, C.chrome);
    }
    const sr = -0.35 - bl / 2 + 0.5;
    L.box(sr, 0.32, 0.905, 0.46, 0.012, 0.38, 0x8f959b); L.cyl(sr, 0.1, 0.92, 0.03, 0.22, C.chrome, { seg: 8 }); L.box(sr, 0.19, 1.13, 0.025, 0.025, 0.2, C.chrome);
    const mr = -0.35 + bl / 2 - 0.4;
    L.box(mr, 0.26, 0.92, 0.5, 0.28, 0.36, 0x2a2d31); L.box(mr - 0.06, 0.442, 0.95, 0.32, 0.22, 0.004, 0x14161a); L.box(mr + 0.19, 0.442, 0.95, 0.08, 0.22, 0.004, 0x55606e);   // microwave
    L.cyl(mr - 0.6, 0.3, 0.92, 0.15, 0.2, 0xd8dadc, { seg: 10 }); L.box(mr - 0.6, 0.39, 1.0, 0.03, 0.1, 0.06, 0x2a2d31);                                            // kettle
    for (let i = 0; i < 3; i++) L.cyl(mr - 1.0 - i * 0.11, 0.42, 0.92, 0.08, 0.095, [0xf2f2ee, 0x2f5fa8, 0xb3342e][i], { seg: 8 });                                // mugs
    const fr = len / 2 - 0.33;
    L.box(fr, 0.32, 0, 0.62, 1.8, 0.64, 0xdfe2e4); L.box(fr, 0.645, 0.02, 0.6, 1.12, 0.012, 0xe9ecee); L.box(fr, 0.645, 1.18, 0.6, 0.6, 0.012, 0xe9ecee);
    L.box(fr - 0.24, 0.66, 0.7, 0.025, 0.4, 0.03, C.chrome); L.box(fr - 0.24, 0.66, 1.3, 0.025, 0.3, 0.03, C.chrome);
    L.solid(-len / 2, 0, len / 2, 0.64, 0, 0.94);
  }
  // a double-sided run of steel shelving standing free: its length along the frame's f, centred on (r, fc)
  function stackRow(L, r, fc, len, kind, seed) {
    K.shelving(L.at(r, fc, 1, 0), len, kind, seed); K.shelving(L.at(r, fc, -1, 0), len, kind, seed + 7);
  }
  /* A LIBRARY STACK (back at f = 0): a carcass, five shelves, and on each a
     run of bound volumes in blocks of one binding with a gap here and there.
     (The chambers' bookcase draws every spine; a room of forty stacks cannot.) */
  function bookStack(L, len, seed) {
    L = K.backed(L);
    const Hh = 2.1, D = 0.3;
    L.box(0, D / 2, 0, len, 0.1, D, C.walnut); L.box(0, D / 2, Hh - 0.05, len + 0.04, 0.05, D + 0.02, C.walnut);
    for (const sr of [-1, 1]) L.box(sr * (len / 2 - 0.02), D / 2, 0.1, 0.04, Hh - 0.15, D, C.walnut);
    L.box(0, 0.008, 0.1, len - 0.08, Hh - 0.15, 0.016, 0x4a3324);
    let sd = ((seed | 0) * 7919 + 13) >>> 0;
    const rnd = function () { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    const BIND = [0x6b1f24, 0x1f3a2a, 0x1b2a44, 0x4a2e22, 0x8a6a2a, 0x2a2d33];
    for (let i = 0; i < 5; i++) {
      const y0 = 0.1 + i * 0.39;
      if (i) L.box(0, D / 2, y0 - 0.03, len - 0.08, 0.03, D - 0.02, C.walnut);
      let u = -len / 2 + 0.06;
      while (u < len / 2 - 0.2) {
        const run = min(0.3 + rnd() * 0.6, len / 2 - 0.06 - u), col = BIND[(rnd() * BIND.length) | 0], hh = 0.26 + rnd() * 0.07;
        L.box(u + run / 2, D / 2 + 0.01, y0, run - 0.012, hh, 0.21, col);
        L.box(u + run / 2, D / 2 + 0.117, y0 + hh * 0.68, run - 0.03, 0.02, 0.004, C.brass);            // the gilt band along the run
        u += run + (rnd() < 0.3 ? 0.1 + rnd() * 0.15 : 0);
      }
    }
    L.solid(-len / 2, 0, len / 2, D, 0, Hh);
  }
  // a toilet pan with its cistern and seat (back at f = 0)
  function wcPan(L) {
    L = K.backed(L);
    L.box(0, 0.1, 0.4, 0.4, 0.42, 0.18, 0xf4f4f0); L.box(0, 0.1, 0.82, 0.42, 0.03, 0.2, 0xe8e8e4);
    L.cyl(0, 0.42, 0, 0.3, 0.38, 0xf4f4f0, { seg: 12 }); L.cyl(0, 0.42, 0.38, 0.4, 0.04, 0xf8f8f4, { seg: 14 }); L.box(0, 0.22, 0.4, 0.38, 0.4, 0.03, 0xf8f8f4);
    L.box(0.12, 0.2, 0.86, 0.06, 0.02, 0.03, C.chrome);
  }
  // a wash basin on the wall (back at f = 0) with its tap, the waste under it and a mirror over
  function basin(L) {
    L = K.backed(L);
    L.box(0, 0.22, 0.74, 0.5, 0.14, 0.42, 0xf4f4f0); L.box(0, 0.24, 0.865, 0.36, 0.012, 0.26, 0xdfe2e4);
    L.cyl(0, 0.07, 0.88, 0.03, 0.14, C.chrome, { seg: 8 }); L.box(0, 0.13, 1.01, 0.025, 0.025, 0.14, C.chrome);
    L.cyl(0, 0.2, 0.36, 0.045, 0.38, C.chrome, { seg: 8 });
    L.box(0, 0.012, 1.2, 0.5, 0.7, 0.02, 0xb9bec4); L.box(0, 0.024, 1.22, 0.46, 0.66, 0.004, 0xbcd4e0);
  }
  // a computer rack: a cabinet on a plinth, a perforated door, rows of equipment with their lamps
  function rack(L, seed) {
    L.box(0, 0, 0, 0.62, 0.06, 1.0, 0x16181b); L.box(0, 0, 0.06, 0.6, 2.0, 0.98, 0x24272c);
    L.box(0, 0.495, 0.1, 0.54, 1.92, 0.012, 0x14161a);
    for (let i = 0; i < 14; i++) {
      const y = 0.16 + i * 0.13;
      L.box(0, 0.503, y, 0.5, 0.1, 0.006, i % 4 === 3 ? 0x3a3f46 : 0x2a2e34);
      for (let k = 0; k < 3; k++) if ((i * 3 + k + seed) % 4) L.box(-0.18 + k * 0.05, 0.508, y + 0.04, 0.02, 0.02, 0.004, (i + k + seed) % 5 ? C.green : 0xe8a23a, { glow: true });
    }
    L.solid(-0.31, -0.5, 0.31, 0.5, 0, 2.06);
  }
  // a mail hamper on a wheeled frame
  function hamper(L, seed) {
    for (const sr of [-1, 1]) for (const sf of [-1, 1]) K.castor(L, sr * 0.36, sf * 0.26, 0.09);
    L.box(0, 0, 0.12, 0.84, 0.06, 0.62, 0x6a6e76); L.box(0, 0, 0.18, 0.8, 0.6, 0.58, 0x9aa68a); L.box(0, 0, 0.76, 0.84, 0.04, 0.62, 0x6a6e76);
    for (let k = 0; k < 4; k++) L.box(-0.24 + k * 0.16, 0.02, 0.72, 0.13, 0.1 + ((k + seed) % 2) * 0.05, 0.4, (k + seed) % 2 ? C.carton : C.paper);
    L.solid(-0.42, -0.31, 0.42, 0.31, 0, 0.8);
  }
  // a flag on a floor stand: the weighted foot, the pole with its finial, the cloth hanging in folds
  function flagStand(L, col, stripe) {
    L.cyl(0, 0, 0, 0.4, 0.05, C.brass, { seg: 12 }); L.cyl(0, 0, 0.05, 0.035, 2.25, C.walnut, { seg: 8 }); L.cyl(0, 0, 2.3, 0.07, 0.09, C.brass, { seg: 8 });
    for (let i = 0; i < 4; i++) L.box(0.05 + i * 0.045, 0.02 * (i % 2 ? 1 : -1), 1.0 + i * 0.05, 0.05, 1.22 - i * 0.07, 0.1, i === 1 && stripe != null ? stripe : col);
  }
  // a door plate on the corridor wall beside a door (the wall's face at f = 0)
  function plate(L, col) { L.box(0, 0.012, 1.5, 0.34, 0.12, 0.02, col || 0x2a2f37); L.box(0, 0.024, 1.52, 0.26, 0.05, 0.004, 0xe8e4d8); }

  /* ==========================================================================
     THE ROOMS. R = { L (r along the corridor wall, f into the room), W (its
     depth), D (its width), dr (the door's r), xl / xr (the r = -D/2 / +D/2
     wall is an outside wall with windows), lk (the building's look), o, seed,
     part / partF (inner partitions), person }.
     ========================================================================== */
  function floorIn(R, mat, tint, o) {
    const L = R.L;
    finish(L.P, L.a(-R.D / 2, 0), L.v(-R.D / 2, 0), L.a(R.D / 2, R.W), L.v(R.D / 2, R.W), mat || R.lk.room, tint == null ? R.lk.rtint : tint, o || { mod: 3.6, i: 0.55 });
  }
  // the inside wall to stand tall things on: -1 the r = -D/2 wall, +1 the other, 0 neither
  function inner(R, far) {
    const cand = [];
    if (!R.xl) cand.push(-1);
    if (!R.xr) cand.push(1);
    if (!cand.length) return 0;
    if (cand.length === 1) return cand[0];
    return (R.dr <= 0) === !!far ? 1 : -1;                    // far: the wall away from the door
  }
  const ROOMS = {};

  /* A PRIVATE OFFICE. In a deep room the front third is the secretary's
     (a desk, chairs to wait on, the files) and the office is behind a door.
     tone "judge": chambers (a robe stand, a wall of law books); "exec". */
  ROOMS.office = function (R) {
    const L = R.L, W = R.W, D = R.D, o = R.o, judge = o.tone === "judge", exec = o.tone === "exec" || judge;
    let f0 = 0;
    const si = inner(R, true) || 1;
    if (W > 7.4 && D > 3.6) {
      f0 = min(3.5, W * 0.36);
      floorIn(R, R.lk.room, R.lk.rtint);
      R.part(f0, -D / 2, D / 2, [{ c: -R.dr * 0.4, w: 0.95, leaf: { hinge: R.dr > 0 ? -1 : 1, side: 1, color: R.lk.leaf } }]);
      const sd = L.furn("desk", -si * (D / 2 - 1.3), f0 - 1.55, 0, -1, { len: 1.4, deep: 0.7 });
      if (sd && sd.seats && sd.seats[0]) R.person({ r: -si * (D / 2 - 1.3), f: f0 - 0.78, da: 0, df: -1, job: "secretary", seat: sd.seats[0].rec });
      for (let i = 0; i < 2; i++) K.fileCab(L.at(si * (D / 2 - 0.01), 0.7 + i * 0.5, -si, 0), 0);
      L.furn("chair", si * (D / 2 - 0.5), f0 - 0.9, -si, 0, {});
      f0 += T;
    } else floorIn(R, exec ? "wood" : R.lk.room, exec ? 0xffffff : R.lk.rtint);
    const Wd = W - f0, fd = W - 1.75;
    if (exec) {
      L.box(0, f0 + Wd * 0.55, 0.002, min(D - 1.2, 3.4), 0.012, min(Wd - 1.6, 4.2), judge ? 0x5a2a2e : 0x2f3f5a);     // the rug
      L.furn("bossDesk", 0, fd, 0, -1, { len: min(2.4, D - 1.6) });
      for (const e of [-0.75, 0.75]) L.furn("armchair", e, fd - 1.75, 0, 1, { tone: "exec" });
    } else {
      L.furn("desk", 0.1, fd, 0, -1, { len: 1.6, deep: 0.8 });
      for (const e of [-0.5, 0.6]) L.furn("chair", e, fd - 1.45, 0, 1, {});
    }
    // the tall things on the inside wall: books, then files
    const wl = min(Wd - 1.4, 3.4);
    if (wl > 1.2) {
      const Lw = L.at(si * (D / 2 - 0.01), f0 + Wd / 2 + 0.2, -si, 0);
      if (exec) K.bookcase(Lw, wl, R.seed); else { for (let i = 0; i < min(4, Math.floor(wl / 0.5)); i++) K.fileCab(Lw, -wl / 2 + 0.3 + i * 0.5); }
    }
    // a low credenza under the window, a plant, the coat stand by the door
    L.furn("credenza", -si * (D / 2 - 1.3), W - 0.32, 0, -1, { len: 1.6 });
    L.furn("planter", -si * (D / 2 - 0.45), f0 + 0.5, 0, 1, { kind: "tree", s: 0.85 });
    if (judge) { const Rb = L.at(si * (D / 2 - 0.45), f0 + 0.5, 0, 1); coatStand(Rb); Rb.box(0.02, 0.1, 1.56, 0.36, 0.08, 0.14, 0x16161a); }
    else coatStand(L.at(si * (D / 2 - 0.45), f0 + 0.5, 0, 1));
  };

  /* A MEETING ROOM: one long table with its chairs, a board on the inside
     wall, a sideboard with water and cups. var "jury": twelve chairs, coats. */
  ROOMS.meeting = function (R) {
    const L = R.L, W = R.W, D = R.D, jury = R.o.jury;
    floorIn(R, "carpet", jury ? 0x8a94a4 : R.lk.rtint === 0xffffff ? 0x8f9aa8 : R.lk.rtint);
    const len = max(2.4, min(W - 3.4, jury ? 4.6 : 5.6)), deep = min(1.3, D - 3.0);
    const per = max(2, Math.floor(len / 0.78)), fc = W / 2 + 0.3;
    L.furn("table", 0, fc, 1, 0, { len: len, deep: max(0.9, deep), seats: jury ? min(12, per * 2 + 2) : per * 2 + 2 });
    // on the table: a jug and glasses, papers
    L.cyl(0, fc, 0.745, 0.11, 0.22, 0xdfe9ee, { seg: 10 }); for (let i = 0; i < 4; i++) L.cyl(0.14 * (i % 2 ? 1 : -1), fc + (i < 2 ? 0.2 : -0.2), 0.745, 0.06, 0.09, 0xeef4f6, { seg: 8 });
    for (let i = 0; i < per; i++) for (const e of [-1, 1]) L.box(e * max(0.2, deep * 0.28), fc - len / 2 + (i + 0.5) * len / per, 0.745, 0.21, 0.006, 0.3, C.paper);
    const si = inner(R, true);
    if (si) whiteboard(L.at(si * (D / 2 - 0.01), fc, -si, 0), min(2.4, W - 3));
    else whiteboard(L.at(-R.dr > 0 ? D / 4 : -D / 4, 0.01, 0, 1), min(2.0, D / 2 - 0.6));
    L.furn("credenza", R.dr > 0 ? -D / 4 : D / 4, W - 0.32, 0, -1, { len: 1.8 });
    if (jury) { coatStand(L.at((R.dr > 0 ? -1 : 1) * (D / 2 - 0.5), 0.5, 0, 1)); K.wallClock(L.at(R.dr > 0 ? -D / 4 : D / 4, 0.01, 0, 1), 0, 2.3); }
    K.bin(L.P, L.a((R.dr > 0 ? 1 : -1) * (D / 2 - 0.4), W - 0.5), L.v((R.dr > 0 ? 1 : -1) * (D / 2 - 0.4), W - 0.5));
  };
  ROOMS.jury = function (R) { R.o = Object.assign({ jury: 1 }, R.o); ROOMS.meeting(R); };

  /* A CONSULTING ROOM: a table and four chairs, a phone on the wall. With a
     mirror (the federal building's interview room): a bolted table, the
     suspect's chair, the dark glass in the inside wall, the recorder, a camera. */
  ROOMS.consult = function (R) {
    const L = R.L, W = R.W, D = R.D, mir = R.o.mirror;
    let f0 = 0;
    if (W > 7.4) {                                               // a deep room: an observation room behind the glass / a waiting space in front
      f0 = W - min(5.2, W * 0.58);
      floorIn(R, mir ? "vinyl" : R.lk.room, mir ? 0xcfd2d6 : R.lk.rtint);
      R.part(f0, -D / 2, D / 2, [{ c: -R.dr * 0.4, w: 0.9, leaf: { hinge: R.dr > 0 ? -1 : 1, side: 1, color: mir ? 0x55606e : R.lk.leaf } }]);
      if (mir) {                                                 // the watchers' side: a desk at the glass, the recording deck
        const Ob = L.at(R.dr * 0.4 + (R.dr > 0 ? 0.6 : -0.6), f0 - 0.36, 0, 1);
        Ob.box(0, 0, 0.72, 1.5, 0.04, 0.6, 0x3a3e46); for (const e of [-0.7, 0.7]) Ob.box(e, 0, 0, 0.05, 0.72, 0.54, 0x2a2d31);
        Ob.box(-0.3, 0.1, 0.76, 0.44, 0.1, 0.3, 0x16181b); Ob.box(-0.3, -0.052, 0.79, 0.3, 0.04, 0.004, C.green, { glow: true }); Ob.box(0.4, 0.05, 0.76, 0.2, 0.26, 0.2, 0x1c1d20);
        Ob.furn("taskChair", 0, -0.8, 0, 1, {});
        const g = L.at(R.dr * 0.4 + (R.dr > 0 ? 0.6 : -0.6) + 0.2, f0 + T / 2 + 0.005, 0, 1);                   // the dark glass, room side
        g.box(0, 0.006, 1.05, 1.5, 0.9, 0.012, 0x2a2d31); g.box(0, 0.014, 1.09, 1.4, 0.82, 0.004, 0x10181e);
      } else {
        K.seatRow(L.at((R.dr > 0 ? -1 : 1) * (D / 2 - 0.36), f0 / 2, R.dr > 0 ? 1 : -1, 0), max(2, min(4, Math.floor((f0 - 0.6) / 0.56))), 0x5a4a3a);
      }
      f0 += T;
    } else floorIn(R, mir ? "vinyl" : R.lk.room, mir ? 0xcfd2d6 : R.lk.rtint);
    const fc = f0 + (W - f0) / 2 + 0.1;
    if (mir) {
      const Tb = L.at(0, fc, 0, 1);
      Tb.box(0, 0, 0.7, 1.5, 0.05, 0.8, 0x8f959c); for (const e of [-0.6, 0.6]) Tb.box(e, 0, 0, 0.08, 0.7, 0.6, 0x5a6066); Tb.box(0, 0, 0, 1.3, 0.04, 0.1, 0x5a6066);
      Tb.box(0.5, 0.2, 0.75, 0.2, 0.012, 0.12, 0x5a6066); Tb.hcylR(0.5, 0.2, 0.775, 0.12, 0.03, C.chrome, { seg: 8 });       // the cuff bar
      Tb.box(-0.4, -0.1, 0.75, 0.22, 0.05, 0.16, 0x16181b); Tb.box(-0.4, -0.1, 0.8, 0.03, 0.02, 0.03, C.red, { glow: true });
      Tb.box(0, -0.15, 0.75, 0.24, 0.02, 0.32, 0xd9c08a);                                                                // the file
      Tb.solid(-0.75, -0.4, 0.75, 0.4, 0, 0.75);
      L.furn("chair", 0, fc + 0.85, 0, -1, { loose: false }); L.furn("chair", -0.4, fc - 0.85, 0, 1, {}); L.furn("chair", 0.45, fc - 0.85, 0, 1, {});
      L.box((R.dr > 0 ? -1 : 1) * (D / 2 - 0.25), W - 0.3, L.P.H - 0.14, 0.14, 0.12, 0.14, 0xe8e8e4); L.box((R.dr > 0 ? -1 : 1) * (D / 2 - 0.25), W - 0.38, L.P.H - 0.2, 0.08, 0.08, 0.14, 0x16181b);   // the camera
    } else {
      L.furn("table", 0, fc, 1, 0, { len: min(2.0, W - f0 - 2.2), deep: 0.9, seats: 4 });
      const si = inner(R, true) || 1;
      L.box(si * (D / 2 - 0.05), fc, 1.2, 0.08, 0.22, 0.2, 0x2a2d31); L.box(si * (D / 2 - 0.1), fc, 1.26, 0.03, 0.05, 0.16, 0x16181b);   // the wall phone
      L.furn("planter", -si * (D / 2 - 0.45), W - 0.5, 0, 1, { kind: "tree", s: 0.8 });
    }
  };

  /* THE TOILETS: a row of cubicles down one wall (partitions, doors, a pan
     in each), basins and mirrors down the other, a hand dryer, a bin. */
  ROOMS.wc = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "tile", 0xe9eef0, { mod: 3.2, i: 0.55 });
    const cs = R.dr > 0 ? -1 : 1, bs = -cs;                      // cubicles on the wall away from the door
    const cd = min(1.55, D - 1.7), n = max(2, min(5, Math.floor((W - 1.4) / 0.95))), f1 = W - 0.05, f00 = f1 - n * 0.95;
    const rf = cs * (D / 2 - cd);                                 // the cubicles' front line
    for (let i = 0; i < n; i++) {
      const f = f00 + i * 0.95;
      L.box(cs * (D / 2 - cd / 2), f, 0.15, cd, 1.85, 0.03, 0xcfd6dc);                                              // dividers (the last is the wall)
      {
        const fm = f + 0.475;
        L.box(rf, fm + 0.05, 0.15, 0.03, 1.85, 0.62, 0xb9c4cc); L.box(rf, f + 0.08, 0.15, 0.03, 1.85, 0.14, 0xcfd6dc);   // the door, its post
        L.box(rf - cs * 0.02, fm + 0.3, 1.0, 0.03, 0.06, 0.03, C.chrome);
        wcPan(L.at(cs * (D / 2 - 0.01), fm, -cs, 0));
        L.box(cs * (D / 2 - 0.3), f + 0.08, 0.7, 0.14, 0.12, 0.12, 0xf4f4f0);                                        // paper
      }
    }
    L.box(cs * (D / 2 - cd / 2), f00 + n * 0.475, 2.0, cd, 0.04, n * 0.95, 0x8a9098);                                // the head rail
    L.solid(min(rf, cs * D / 2), f00, max(rf, cs * D / 2), f1, 0, 2.0);
    const nb = max(1, min(3, Math.floor((W - 2.2) / 0.9)));
    for (let i = 0; i < nb; i++) basin(L.at(bs * (D / 2 - 0.01), W - 0.9 - i * 0.9, -bs, 0));
    L.box(bs * (D / 2 - 0.08), W - 0.9 - nb * 0.9, 1.1, 0.14, 0.3, 0.26, 0xe8eaec); L.box(bs * (D / 2 - 0.16), W - 0.9 - nb * 0.9, 1.1, 0.02, 0.05, 0.14, 0x2a2d31);   // dryer
    K.bin(L.P, L.a(bs * (D / 2 - 0.3), 0.6), L.v(bs * (D / 2 - 0.3), 0.6));
  };

  /* THE STAFF ROOM: a kitchenette on the inside wall, a table to eat at,
     lockers beside the door, a notice board, a sofa under the window. */
  ROOMS.staff = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "vinyl", 0xe4e2d6);
    const si = inner(R, true) || 1;
    kitchenette(L.at(si * (D / 2 - 0.01), min(W - 2.2, 3.6), -si, 0), min(3.4, W - 2.4));
    L.furn("table", -si * 0.4, W - 3.7, 1, 0, { len: 2.0, deep: 0.9, seats: 6 });
    // lockers with their backs to the corridor wall, clear of the door
    const lr = (R.dr > 0 ? -1 : 1) * (D / 4 + 0.2), ln = max(2, min(5, Math.floor((D / 2 - 0.9) / 0.42)));
    L.furn("locker", lr, 0.27, 0, 1, { n: ln });
    pinboard(L.at(-si * (D / 2 - 0.01), 2.2, si, 0), 1.4, R.seed);
    L.furn("sofa", -si * (D / 2 - 1.5), W - 0.55, 0, -1, { len: 2.0 });
    K.bin(L.P, L.a(si * (D / 2 - 0.4), 0.5), L.v(si * (D / 2 - 0.4), 0.5));
  };

  /* AN OPEN OFFICE: desks in rows with their backs to the windows, the files
     and a copier on the inside wall, a board. */
  ROOMS.clerks = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "carpet", R.lk.rtint === 0xffffff ? 0x9aa4ae : R.lk.rtint);
    const cols = max(1, min(4, Math.floor((D - 1.2) / 2.3))), rows = max(1, min(5, Math.floor((W - 3.6) / 2.2) + 1));
    let first = null;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const r = (i - (cols - 1) / 2) * min(2.6, (D - 1.2) / cols), f = 2.3 + j * 2.2;
      if (Math.abs(r - R.dr) < 1.0 && f < 2.6) continue;        // the way in stays clear
      const d = L.furn("desk", r, f, 0, -1, { len: 1.5, deep: 0.75 });
      if (!first && d && d.seats && d.seats[0] && j > 0) first = { r: r, f: f + 0.8, seat: d.seats[0].rec };
      L.box(r + 0.5, f + 0.1, 0.745, 0.24, 0.06 + ((i + j) % 3) * 0.03, 0.32, C.paper);                              // the in-tray
    }
    if (first) R.person({ r: first.r, f: first.f, da: 0, df: -1, job: "clerk", seat: first.seat });
    const si = inner(R, false);
    if (si) {
      const Lw = L.at(si * (D / 2 - 0.01), W / 2, -si, 0), n = max(2, min(6, Math.floor((W - 3) / 0.5)));
      for (let i = 0; i < n; i++) K.fileCab(Lw, -n * 0.25 + 0.25 + i * 0.5);
    }
    // the copier by the door: a cabinet, the scanner lid, the paper trays, its panel
    const Cp = L.at((R.dr > 0 ? -1 : 1) * (D / 2 - 1.2), 0.36, 0, 1);
    Cp.box(0, 0, 0, 0.62, 0.9, 0.6, 0xdfe2e4); Cp.box(0, 0, 0.9, 0.66, 0.12, 0.62, 0xcfd3d6); Cp.box(0, 0.02, 1.02, 0.6, 0.03, 0.5, 0x2a2d31);
    for (let i = 0; i < 2; i++) Cp.box(0, 0.305, 0.14 + i * 0.3, 0.56, 0.22, 0.012, 0xe9ecee);
    Cp.box(0.22, 0.26, 1.02, 0.16, 0.05, 0.1, 0x16181b); Cp.box(0.22, 0.262, 1.07, 0.12, 0.004, 0.06, 0x6fc3e8, { glow: true }); Cp.solid(-0.33, -0.3, 0.33, 0.32, 0, 1.05);
    L.furn("planter", (R.dr > 0 ? 1 : -1) * (D / 2 - 0.5), W - 0.5, 0, 1, { kind: "tree", s: 0.9 });
  };

  /* THE RECORDS: steel shelving in rows end-on to the windows, an aisle
     between each pair, the archivist's desk and a reading table inside the
     door, a trolley of boxes. o.kind "mail": undelivered post instead. */
  ROOMS.records = function (R) {
    const L = R.L, W = R.W, D = R.D, kind = R.o.kind || "file";
    floorIn(R, "concrete", 0xcfcfc8, { mod: 3.6, i: 0.5, kind: "strip" });
    const f0 = min(4.2, W * 0.32), len = min(W - f0 - 1.3, 6.6), pitch = 2.1;
    const n = max(1, min(7, Math.floor((D - 1.0) / pitch)));
    for (let i = 0; i < n; i++) stackRow(L, (i - (n - 1) / 2) * pitch, f0 + len / 2, len, kind, R.seed + i * 3);
    // inside the door: the desk the files are signed out at, the reading table, the trolley
    const dsk = L.furn("desk", R.dr + (R.dr > 0 ? -2.4 : 2.4), 1.9, 0, -1, { len: 1.6, deep: 0.75 });
    if (dsk && dsk.seats && dsk.seats[0]) R.person({ r: R.dr + (R.dr > 0 ? -2.4 : 2.4), f: 2.7, da: 0, df: -1, job: "clerk", seat: dsk.seats[0].rec });
    if (D > 9) L.furn("table", R.dr + (R.dr > 0 ? -6.2 : 6.2), 1.9, 0, 1, { len: 2.2, deep: 0.9, seats: 4 });
    const Tr = L.at(R.dr + (R.dr > 0 ? 1.4 : -1.4) * (Math.abs(R.dr) < D / 2 - 2.2 ? 1 : -1), 2.4, 0, 1);
    for (const sr of [-1, 1]) for (const sf of [-1, 1]) K.castor(Tr, sr * 0.34, sf * 0.2, 0.08);
    Tr.box(0, 0, 0.1, 0.8, 0.03, 0.5, C.steel); Tr.box(0, 0, 0.55, 0.8, 0.03, 0.5, C.steel);
    for (const e of [-0.38, 0.38]) Tr.box(e, 0.22, 0.1, 0.03, 0.85, 0.03, C.steel);
    for (let i = 0; i < 2; i++) { Tr.box(-0.18 + i * 0.38, 0, 0.13, 0.32, 0.26, 0.4, C.carton); Tr.box(-0.18 + i * 0.38, 0, 0.58, 0.32, 0.26, 0.4, C.carton); }
    Tr.solid(-0.4, -0.25, 0.4, 0.25, 0, 0.9);
  };

  /* THE LAW LIBRARY: stacks in rows end-on to the windows through the middle
     of the room, reading tables with lamps by the windows, the librarian's
     desk inside the door, the reporters shelved along the inside walls. */
  ROOMS.lawlib = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "carpet", 0x7a8a7a, { mod: 3.4, i: 0.55, color: 0xffe9c8 });
    const tf = W - 1.7, f0 = 3.3, len = max(1.6, min(4.6, tf - 1.5 - f0)), pitch = 2.3, n = max(1, min(7, Math.floor((D - 1.6) / pitch)));
    for (let i = 0; i < n; i++) {
      const r = (i - (n - 1) / 2) * pitch;
      bookStack(L.at(r, f0 + len / 2, 1, 0), len, R.seed + i); bookStack(L.at(r, f0 + len / 2, -1, 0), len, R.seed + i + 31);
      L.box(r, f0 - 0.02, 1.9, 0.5, 0.16, 0.02, C.brass);                                                           // the range plate on the end
    }
    // the reading tables by the windows, each with two shaded lamps
    const nt = max(1, min(4, Math.floor((D - 1.0) / 3.6)));
    for (let i = 0; i < nt; i++) {
      const r = (i - (nt - 1) / 2) * (D - 1.0) / nt;
      L.furn("table", r, tf, 0, 1, { len: 2.4, deep: 1.0, seats: 6 });
      for (const e of [-0.6, 0.6]) { L.cyl(r + e, tf, 0.745, 0.12, 0.02, C.brass, { seg: 10 }); L.cyl(r + e, tf, 0.765, 0.02, 0.26, C.brass, { seg: 6 }); L.box(r + e, tf, 1.02, 0.34, 0.08, 0.14, 0x1f6b43); L.box(r + e, tf, 1.015, 0.28, 0.008, 0.09, 0xfff0c0, { glow: true }); }
      L.box(r - 0.2, tf + 0.2, 0.745, 0.3, 0.05, 0.22, 0x4a2e22); L.box(r + 0.3, tf - 0.2, 0.745, 0.42, 0.012, 0.3, C.paper);
    }
    // the librarian inside the door, and shelves down both inside walls
    const ds = R.dr > 0 ? -1 : 1;
    K.serviceDesk(L.at(R.dr + ds * 2.6, 1.9, 0, -1), 2.2, { body: 0x5d4330, top: C.oak, band: C.brass });
    L.furn("taskChair", R.dr + ds * 2.6, 2.75, 0, -1, {});
    R.person({ r: R.dr + ds * 2.6, f: 2.75, da: 0, df: -1, job: "librarian" });
    for (const s of [-1, 1]) if (!(s < 0 ? R.xl : R.xr)) bookStack(L.at(s * (D / 2 - 0.01), f0 + len / 2, -s, 0), len, R.seed + 60 + s);
    // along the corridor wall, either side of the door
    for (const s of [-1, 1]) { const r0 = R.dr + s * 0.9, r1 = s * (D / 2 - 0.3), ll = Math.abs(r1 - r0) - (s === ds ? 4.4 : 0.2); if (ll > 1.4) bookStack(L.at(s === ds ? r1 - s * ll / 2 : (r0 + r1) / 2, 0.01, 0, 1), min(ll, 4.4), R.seed + 80 + s); }
    K.wallClock(L.at(R.dr, 0.01, 0, 1), 0, 2.45);
  };

  /* A COURTROOM, turned so its bench stands on the inside wall and the
     windows are down the jury's side: the gallery inside the doors, the bar
     and its gate, counsel, the witness, the bench on its dais under the seal. */
  ROOMS.court = function (R) {
    const L = R.L, W = R.W, D = R.D, P = L.P;
    floorIn(R, "carpet", 0xffa2a8, { mod: 3.2, color: 0xffe9c8, i: 0.6 });
    const bs = inner(R, true) || 1;                               // the bench's wall
    // G: f runs from the gallery's wall to the bench's, r across (the corridor wall at r = +W/2 * bs... see flip)
    const G = L.at(-bs * D / 2, W / 2, bs, 0);                    // origin on the wall behind the gallery
    const fl = bs > 0 ? 1 : -1;                                   // G's r = -fl * (f - W/2): the corridor side is r = +fl * W/2
    const cs = fl;                                                // sign of r toward the corridor wall
    const barF = D * 0.4, benchF = D - 2.3, hw = W / 2;
    // panelling to a dado on the bench wall and the corridor wall
    G.box(0, D - 0.02, 0, W - 0.1, 1.1, 0.04, C.mahog); G.box(0, D - 0.03, 1.1, W - 0.1, 0.05, 0.06, C.walnut);
    // the gallery: pews either side of an aisle that runs from the doors' side
    const pl = min(3.4, hw - 1.9);
    for (let i = 0; i < max(2, min(4, Math.floor((barF - 1.8) / 1.15))); i++) for (const e of [-1, 1]) K.pew(G.at(e * (0.75 + pl / 2), 1.7 + i * 1.15, 0, 1), pl);
    // the bar across the room, a gate on the aisle
    const B0 = G.at(0, barF, 0, 1);
    for (const e of [-1, 1]) {
      const r0 = e < 0 ? -hw + 0.15 : 0.6, r1 = e < 0 ? -0.6 : hw - 0.15, len = r1 - r0, rc = (r0 + r1) / 2;
      B0.box(rc, 0, 0, len, 0.1, 0.12, C.mahog); B0.box(rc, 0, 0.9, len + 0.04, 0.06, 0.14, C.walnut);
      const nb = max(1, Math.round(len / 0.22));
      for (let i = 0; i <= nb; i++) { const r = r0 + len * i / nb; if (i === 0 || i === nb) B0.box(r, 0, 0, 0.13, 1.0, 0.13, C.mahog); else B0.cyl(r, 0, 0.1, 0.05, 0.8, C.mahog, { seg: 8 }); }
      B0.solid(r0, -0.07, r1, 0.07, 0, 0.96);
      B0.box(e * 0.57, 0.3, 0.14, 0.035, 0.66, 0.56, C.mahog);                                                    // the gate, open
    }
    // the well
    K.counselTable(G.at(-2.3, barF + 1.9, 0, 1), 0x3a2a22); K.counselTable(G.at(2.3, barF + 1.9, 0, 1), 0x1b2a44);
    const bl = min(4.4, W - 6.5);
    K.judgeBench(G.at(0, benchF, 0, -1), bl);
    K.seal(G.at(0, D - 0.05, 0, -1), 0, 2.15, 0.9);
    K.witnessStand(G.at(cs * min(hw - 0.9, bl / 2 + 1.5), benchF - 0.2, 0, -1));
    // the jury on the window side, facing the well (a low box: the glass stays clear)
    if (benchF - barF > 5.2) K.juryBox(G.at(-cs * (hw - 1.4), (barF + benchF) / 2 + 0.3, cs, 0));
    for (const e of [-1, 1]) flagStand(G.at(e * min(3.2, hw - 1.0), D - 0.5, 0, -1), e < 0 ? 0x1b2a44 : 0x6b1f24, 0xe8e4d8);
    K.wallClock(G.at(cs * (hw - 0.01), barF - 1.0, -cs, 0), 0, 2.4);
    void P;
  };

  /* THE BUNK ROOM: beds head to the walls with a locker between each pair,
     a reading light over each, and (in the plan, by build) the pole's rail. */
  ROOMS.bunks = function (R) {
    const L = R.L, W = R.W, D = R.D, P = L.P, pole = R.o.pole;
    floorIn(R, "vinyl", 0xcfd2c8, { mod: 3.4, i: 0.5 });
    const near = function (r, f, pad) { if (!pole) return false; return Math.hypot(L.a(r, f) - pole.a, L.v(r, f) - pole.v) < pad; };
    // a row along the far wall, heads to it, and one down each side wall that is not a window wall
    let n = 0;
    for (let r = -D / 2 + 1.0; r <= D / 2 - 1.0 + 1e-6; r += 1.7) {
      if (near(r, W - 1.1, 1.9) || Math.abs(r - R.dr) < 1.2 && W < 3.4) continue;
      L.furn("bed", r, W - 1.1, 0, 1, { len: 2.0, wide: 0.95 });                 // (a bed's head is its front)
      // a bedside cabinet between each pair (low: the far wall is the building's, glazed)
      if (r + 0.85 < D / 2 - 0.4 && !near(r + 0.85, W - 0.3, 1.3)) {
        const Bc = L.at(r + 0.85, W - 0.01, 0, -1);
        Bc.box(0, 0.24, 0, 0.44, 0.56, 0.46, 0xcfcac0); Bc.box(0, 0.472, 0.36, 0.38, 0.14, 0.008, 0xbab4a8); Bc.box(0, 0.476, 0.42, 0.1, 0.02, 0.012, 0x8a8f96);
        Bc.box(0, 0.24, 0.56, 0.46, 0.02, 0.48, 0xb8b0a2); Bc.solid(-0.22, 0, 0.22, 0.47, 0, 0.58);
      }
      L.box(r, W - 0.04, 1.3, 0.2, 0.08, 0.08, 0x2a2d31); L.box(r, W - 0.09, 1.27, 0.14, 0.02, 0.06, 0xfff0c0, { glow: true });
      n++;
    }
    for (const s of [-1, 1]) {
      if (s < 0 ? R.xl : R.xr) continue;
      for (let f = 2.2; f < W - 3.0; f += 1.7) { if (near(s * (D / 2 - 1.1), f, 1.9)) continue; L.furn("bed", s * (D / 2 - 1.1), f, s, 0, { len: 2.0, wide: 0.95 }); }
    }
    // their lockers on the corridor wall, either side of the door
    for (const s of [-1, 1]) { const r0 = R.dr + s * 1.0, r1 = s * (D / 2 - 0.4), nl = max(0, min(6, Math.floor((Math.abs(r1 - r0)) / 0.42))); if (nl >= 2 && !near((r0 + r1) / 2, 0.3, 1.4)) L.furn("locker", (r0 + r1) / 2, 0.27, 0, 1, { n: nl }); }
    K.wallClock(L.at(R.dr > 0 ? -D / 4 : D / 4, 0.01, 0, 1), 0, 2.3);
    void P; void n;
  };

  /* A PUBLIC OFFICE UPSTAIRS (passports, benefits): seats to wait on, a
     counter wall with windows across the room and the clerks behind it, a
     staff door at its end, the number called. */
  ROOMS.agency = function (R) {
    const L = R.L, W = R.W, D = R.D, P = L.P, lk = R.lk;
    const fc = min(W - 5.0, W * 0.56);
    floorIn(R, lk.mat, lk.tint, { mod: 3.4 });
    // (the counter wall is drawn in plan terms: it is a wall of the floor)
    const a0 = L.a(-D / 2, fc), a1 = L.a(D / 2, fc), v = L.v(0, fc), lo = min(a0, a1), hi = max(a0, a1);
    const nw = max(2, min(4, Math.floor((D - 3.2) / 3.0))), sp = (D - 3.0) / nw, wins = [];
    for (let i = 0; i < nw; i++) wins.push({ c: lo + 1.9 + (i + 0.5) * sp, w: 2.0, shut: i === nw - 1 });
    K.counterWall(P, v, lo, hi, wins, { tint: lk.wall, pub: -R.dir, band: 0x1b2a44, top: 0x3a3e46, body: 0xcfd2d6,
      doors: [{ c: lo + 0.75, w: 0.9, leaf: { hinge: -1, side: R.dir, color: 0x8a8f96 } }] });
    for (let i = 0; i < nw - 1; i++) {
      const r = (wins[i].c - (lo + hi) / 2) * R.dir;
      L.furn("taskChair", r, fc + 1.3, 0, -1, {});
      if (i === 0) R.person({ r: r, f: fc + 1.15, da: 0, df: -1, job: "clerk" });
    }
    K.numberBoard(L.at((wins[0].c - (lo + hi) / 2) * R.dir, fc - 0.6, 0, -1), 31);
    // the waiting side
    const ns = max(3, min(6, Math.floor((D / 2 - 2.0) / 0.56)));
    for (let i = 0; i < 3 && fc - 2.2 - i * 1.2 >= 2.6; i++) for (const e of [-1, 1]) K.seatRow(L.at(e * (1.0 + ns * 0.28), fc - 2.2 - i * 1.2, 0, 1), ns, 0x33415a);
    K.writingDesk(L.at((R.dr > 0 ? -1 : 1) * (D / 2 - 1.2), 0.9, 0, 1), 1.8);
    K.bin(P, L.a(-D / 2 + 0.4, fc - 0.5), L.v(-D / 2 + 0.4, fc - 0.5));
    // behind the counter: desks, the files on the inside wall
    const si = inner(R, true) || 1;
    for (let i = 0; i < max(1, min(3, Math.floor((D - 3) / 4.2))); i++) L.furn("desk", (i - 1) * 4.0 * (D > 12 ? 1 : 0.6), W - 1.6, 0, -1, { len: 1.5, deep: 0.75 });
    const Lw = L.at(si * (D / 2 - 0.01), (fc + W) / 2, -si, 0);
    for (let i = 0; i < max(2, min(5, Math.floor((W - fc - 1.2) / 0.5))); i++) K.fileCab(Lw, -1.0 + i * 0.5);
  };

  /* THE FIELD OFFICE: desks in pods of four, the case board and the map on
     the inside wall, the files, a bench with a rail for whoever was brought in. */
  ROOMS.bullpen = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "carpet", 0x8f9aa8);
    const pods = max(1, min(4, Math.floor((D - 2.4) / 4.2))), rowsP = max(1, min(2, Math.floor((W - 4.4) / 4.4)));
    let seat = null;
    for (let i = 0; i < pods; i++) for (let j = 0; j < rowsP; j++) {
      const rc = (i - (pods - 1) / 2) * min(4.6, (D - 2.0) / pods), fcn = 4.4 + j * ((W - 6.6) / max(1, rowsP - 1 || 1)) * (rowsP > 1 ? 1 : 0);
      for (const e of [-0.8, 0.8]) {
        const a = L.furn("desk", rc + e, fcn - 0.42, 0, 1, { len: 1.5, deep: 0.75 }); L.furn("desk", rc + e, fcn + 0.42, 0, -1, { len: 1.5, deep: 0.75 });
        if (!seat && a && a.seats && a.seats[0]) seat = { r: rc + e, f: fcn - 1.2, seat: a.seats[0].rec };
      }
      L.box(rc, fcn, 0.74, 3.1, 0.42, 0.03, 0x55606e);                                                             // the screen down the middle of the pod
    }
    if (seat) R.person({ r: seat.r, f: seat.f, da: 0, df: 1, job: "agent", seat: seat.seat });
    const si = inner(R, true) || 1, Lw = L.at(si * (D / 2 - 0.01), W / 2, -si, 0);
    pinboard(L.at(si * (D / 2 - 0.01), W / 2 - 1.6, -si, 0), 2.6, R.seed);
    // the map: a board, the blocks of a city on it, pins
    { const M = L.at(si * (D / 2 - 0.01), W / 2 + 1.8, -si, 0);
      M.box(0, 0.012, 0.9, 2.2, 1.4, 0.024, 0x2a2d31); M.box(0, 0.026, 0.94, 2.1, 1.32, 0.004, 0xcfd8cc);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) M.box(-0.88 + i * 0.35, 0.03, 1.05 + j * 0.3, 0.26, 0.2, 0.002, (i + j) % 3 ? 0xb9c2b4 : 0xa9b4c4);
      for (let i = 0; i < 5; i++) M.cyl(-0.7 + i * 0.36, 0.034, 1.2 + (i * 7 % 4) * 0.25, 0.03, 0.01, C.red, { seg: 6 }); }
    void Lw;
    // the files along the corridor wall away from the door, the bench by the door
    const cs = R.dr > 0 ? -1 : 1;
    for (let i = 0; i < 5; i++) K.fileCab(L.at(cs * (D / 4 + 0.8), 0.01, 0, 1), -1.0 + i * 0.5);
    L.furn("bench", R.dr - cs * 2.0, 0.42, 0, 1, { len: 1.8 });
    L.box(R.dr - cs * 2.0, 0.06, 1.0, 1.6, 0.04, 0.04, C.chrome);                                                   // the rail over it
    L.furn("planter", -si * (D / 2 - 0.5), W - 0.5, 0, 1, { kind: "tree", s: 0.9 });
  };

  /* THE TEST HALL: rows of screened desks, back to back, a screen at each;
     the invigilator's desk inside the door where every row is in view. */
  ROOMS.testhall = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "vinyl", 0xe2e6dc);
    const f0 = 4.0, ns = max(3, min(6, Math.floor((W - f0 - 1.4) / 0.95))), len = ns * 0.95, pitch = 3.2;
    const n = max(1, min(5, Math.floor((D - 1.6) / pitch)));
    for (let i = 0; i < n; i++) {
      const r = (i - (n - 1) / 2) * pitch;
      for (const s of [-1, 1]) {
        const Tn = L.at(r, f0 + len / 2, s, 0);                   // back at the row's spine, the candidate faces the spine
        Tn.box(0, 0.3, 0.72, len, 0.04, 0.6, C.lam); Tn.box(0, 0.02, 0, len, 1.3, 0.03, 0x8a9098);
        for (let k = 0; k <= ns; k++) Tn.box(-len / 2 + k * 0.95, 0.32, 0, 0.03, 1.3, 0.64, 0x8a9098);
        for (let k = 0; k < ns; k++) {
          const q = -len / 2 + (k + 0.5) * 0.95;
          Tn.box(q, 0.16, 0.76, 0.5, 0.34, 0.04, C.dark); Tn.box(q, 0.183, 0.775, 0.46, 0.3, 0.004, C.screen, { glow: true }); Tn.box(q, 0.42, 0.76, 0.3, 0.016, 0.12, 0x2a2d31);
          Tn.cyl(q, 0.95, 0, 0.36, 0.03, C.chrome, { seg: 5 }); Tn.cyl(q, 0.95, 0.03, 0.04, 0.44, C.chrome, { seg: 8 }); Tn.cyl(q, 0.95, 0.47, 0.34, 0.06, 0x2a2d31, { seg: 12 });
        }
        Tn.solid(-len / 2, 0, len / 2, 0.62, 0, 1.3);
      }
    }
    const ds = R.dr > 0 ? -1 : 1;
    const dk = L.furn("desk", R.dr + ds * 2.6, 2.0, 0, 1, { len: 1.6, deep: 0.75 });
    if (dk && dk.seats && dk.seats[0]) R.person({ r: R.dr + ds * 2.6, f: 1.2, da: 0, df: 1, job: "examiner", seat: dk.seats[0].rec });
    K.seatRow(L.at(R.dr - ds * 2.4, 0.36, 0, 1), 4, 0x5f7f6f);
    K.wallClock(L.at(R.dr + ds * 5.0, 0.01, 0, 1), 0, 2.4);
    K.numberBoard(L.at(0, 3.2, 0, -1), 12);
  };

  /* THE SORTING FLOOR: frames of pigeon-holes back to back in rows, a facing
     table with trays, hampers of mail, sacks hung open on their frames. */
  ROOMS.sorting = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "vinyl", 0xd9d6cc, { mod: 3.4, i: 0.55, kind: "strip" });
    const f0 = 4.4, len = min(3.2, (W - f0 - 1.6)), pitch = 3.4, n = max(1, min(5, Math.floor((D - 1.4) / pitch)));
    const rk = max(1, min(2, Math.floor((W - f0 - 1.2) / (len + 1.6))));
    for (let i = 0; i < n; i++) for (let j = 0; j < rk; j++) {
      const r = (i - (n - 1) / 2) * pitch, f = f0 + len / 2 + j * (len + 1.6);
      K.sortingFrame(L.at(r, f, 1, 0), len); K.sortingFrame(L.at(r, f, -1, 0), len);
      if (i < n - 1) hamper(L.at(r + pitch / 2, f + (j ? -0.6 : 0.6), 0, 1), i + j);
    }
    // the facing table inside the door: where the bags are tipped out
    const ds = R.dr > 0 ? -1 : 1, Ft = L.at(R.dr + ds * 3.4, 2.0, 0, 1);
    Ft.box(0, 0, 0.86, 3.2, 0.04, 1.0, C.oak); for (const e of [-1.5, 1.5]) for (const g of [-0.42, 0.42]) Ft.box(e, g, 0, 0.06, 0.86, 0.06, 0x6a6e76);
    Ft.box(0, 0, 0.3, 3.0, 0.03, 0.9, 0x8a8f96);
    for (let i = 0; i < 4; i++) { Ft.box(-1.1 + i * 0.75, 0.1, 0.9, 0.5, 0.1, 0.34, 0x8fb4d8); Ft.box(-1.1 + i * 0.75, 0.1, 1.0, 0.46, 0.02 + (i % 2) * 0.03, 0.3, C.paper); }
    for (let i = 0; i < 5; i++) Ft.box(-1.2 + i * 0.55, -0.26, 0.9, 0.3 + (i % 2) * 0.1, 0.14 + (i % 3) * 0.05, 0.24, i % 2 ? C.carton : 0xa57a4c);
    Ft.solid(-1.6, -0.5, 1.6, 0.5, 0, 0.9);
    // sacks on a frame along the corridor wall
    const Sk = L.at(R.dr - ds * 3.0, 0.5, 0, 1);
    Sk.box(0, 0, 0.9, 2.6, 0.03, 0.03, C.steel); for (const e of [-1.3, 1.3]) { Sk.box(e, 0, 0, 0.04, 0.9, 0.04, C.steel); Sk.box(e, 0, 0, 0.06, 0.03, 0.6, C.steel); }
    for (let i = 0; i < 4; i++) { Sk.cyl(-0.95 + i * 0.63, 0, 0.06, 0.5, 0.8, i % 2 ? 0x8a8f76 : 0x9aa68a, { seg: 8 }); Sk.box(-0.95 + i * 0.63, 0.26, 0.5, 0.22, 0.16, 0.004, C.paper); }
    Sk.solid(-1.35, -0.3, 1.35, 0.3, 0, 0.9);
    R.person({ r: R.dr + ds * 3.4, f: 2.9, da: 0, df: -1, job: "sorter" });
    K.wallClock(L.at(0, 0.01, 0, 1), 0, 2.5);
  };

  /* THE PARCEL STORE: shelving end-on to the windows, parcels on it, a
     weighing table and a sack truck inside the door. */
  ROOMS.parcels = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "concrete", 0xcfcfc8, { mod: 3.6, i: 0.5, kind: "strip" });
    const f0 = 3.2, len = min(W - f0 - 1.2, 5.0), n = max(1, min(4, Math.floor((D - 0.8) / 2.1)));
    for (let i = 0; i < n; i++) stackRow(L, (i - (n - 1) / 2) * 2.1, f0 + len / 2, len, "mail", R.seed + i * 5);
    const ds = R.dr > 0 ? -1 : 1, Tb = L.at(R.dr + ds * 2.0, 1.2, 0, 1);
    Tb.box(0, 0, 0.86, 1.6, 0.04, 0.7, C.oak); for (const e of [-0.72, 0.72]) Tb.box(e, 0, 0, 0.05, 0.86, 0.64, 0x6a6e76);
    Tb.box(-0.3, 0, 0.9, 0.42, 0.06, 0.42, 0x2a2d31); Tb.box(-0.3, 0, 0.96, 0.38, 0.012, 0.38, C.steel); Tb.box(0.4, 0, 0.9, 0.4, 0.22, 0.3, C.carton);
    Tb.solid(-0.8, -0.35, 0.8, 0.35, 0, 0.9);
    const St = L.at(R.dr - ds * 1.2, 0.5, 0, 1);                  // the sack truck: a toe plate, two rails, wheels, the handle
    St.box(0, 0.12, 0.02, 0.4, 0.02, 0.26, C.steel); for (const e of [-0.17, 0.17]) St.beam(e, 0, 0.03, e, -0.2, 1.2, 0.03, 0.03, 0xb3342e);
    St.hcylR(0, -0.22, 1.2, 0.4, 0.03, 0xb3342e, { seg: 8 }); for (const e of [-0.22, 0.22]) St.hcylR(e, -0.03, 0.11, 0.05, 0.22, C.rubber, { seg: 10 });
  };

  /* THE EVIDENCE ROOM: a hatch inside the door where things are signed in,
     and behind its wall the shelves, a gun cabinet, a fridge for samples. */
  ROOMS.evidence = function (R) {
    const L = R.L, W = R.W, D = R.D, P = L.P;
    floorIn(R, "concrete", 0xcfcfc8, { mod: 3.6, i: 0.5 });
    const fh = min(2.6, W * 0.3);
    const a0 = L.a(-D / 2, fh), a1 = L.a(D / 2, fh), v = L.v(0, fh), lo = min(a0, a1), hi = max(a0, a1);
    K.counterWall(P, v, lo, hi, [{ c: (lo + hi) / 2 + 0.5, w: 1.3 }],                 // the staff door at the far end from the way in
      { tint: R.lk.wall, pub: -R.dir, band: 0x1b2a44, top: 0x3a3e46, body: 0xcfd2d6, doors: [{ c: lo + 0.62, w: 0.85, leaf: { hinge: -1, side: R.dir, color: 0x55606e } }] });
    const si = inner(R, true);
    const len = min(W - fh - 1.6, 5.2), n = max(1, min(3, Math.floor((D - 1.4) / 2.1)));
    for (let i = 0; i < n; i++) stackRow(L, (i - (n - 1) / 2) * 2.1 - si * 0.4, fh + 1.2 + len / 2, len, "file", R.seed + i * 3);
    if (si) {                                                      // the gun cabinet on the inside wall: a steel carcass, two doors, their locks
      const Gc = L.at(si * (D / 2 - 0.01), fh + 1.0, -si, 0);
      Gc.box(0, 0.25, 0, 1.2, 1.9, 0.5, 0x3a424e); for (const e of [-0.3, 0.3]) { Gc.box(e, 0.506, 0.06, 0.56, 1.78, 0.012, 0x4a525e); Gc.box(e + (e < 0 ? 0.2 : -0.2), 0.515, 0.95, 0.03, 0.14, 0.02, C.chrome); }
      Gc.solid(-0.6, 0, 0.6, 0.5, 0, 1.9);
    }
  };

  /* THE COMMUNICATIONS ROOM: racks in a row with their lamps, a cooling
     unit on the inside wall, the operator's desk with three screens. */
  ROOMS.comms = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "vinyl", 0xc8ccd2, { mod: 3.4, i: 0.5, color: 0xdfe8ff });
    const n = max(2, min(6, Math.floor((W - 4.2) / 0.64)));
    for (let i = 0; i < n; i++) rack(L.at(0.3, W - 1.6 - i * 0.64, R.dr > 0 ? 1 : -1, 0), i + R.seed);
    L.box(0.3, W - 1.6 - (n - 1) * 0.32, L.P.H - 0.5, 0.3, 0.05, n * 0.64, 0x8a9098);                                // the cable tray over them
    const si = inner(R, true);
    if (si) { const Ac = L.at(si * (D / 2 - 0.01), W - 2.0, -si, 0); Ac.box(0, 0.3, 0, 1.0, 1.9, 0.6, 0xdfe2e4); for (let i = 0; i < 9; i++) Ac.box(0, 0.605, 1.0 + i * 0.09, 0.84, 0.05, 0.01, 0x9aa0a6); Ac.box(0.3, 0.605, 0.7, 0.2, 0.1, 0.01, C.green, { glow: true }); Ac.solid(-0.5, 0, 0.5, 0.6, 0, 1.9); }
    const Dk = L.at(R.dr > 0 ? -D / 4 : D / 4, 1.3, 0, -1);
    Dk.box(0, 0, 0.72, 2.2, 0.04, 0.8, 0x3a3e46); for (const e of [-1.05, 1.05]) Dk.box(e, 0, 0, 0.05, 0.72, 0.74, 0x2a2d31);
    for (let i = -1; i <= 1; i++) { Dk.box(i * 0.66, 0.2, 0.76, 0.2, 0.015, 0.16, C.dark); Dk.box(i * 0.66, 0.2, 0.775, 0.03, 0.1, 0.03, C.dark); Dk.box(i * 0.66, 0.22, 0.86, 0.6, 0.36, 0.03, C.dark); Dk.box(i * 0.66, 0.203, 0.875, 0.56, 0.32, 0.004, i ? C.screen : 0x3f8f6f, { glow: true }); }
    Dk.box(0, -0.15, 0.76, 0.44, 0.016, 0.14, 0x2a2d31); Dk.solid(-1.1, -0.4, 1.1, 0.4, 0, 0.76);
    Dk.furn("taskChair", 0, -0.85, 0, 1, {});
  };

  /* PLANNING AND PERMITS: a public counter inside the door with seats to
     wait on, and behind it drawing tables with plans on them, plan chests on
     the inside wall under the city's map, a model of a block on a table. */
  ROOMS.planning = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "carpet", 0x9aa4ae);
    const fcn = 3.6, ds = R.dr > 0 ? -1 : 1;
    K.serviceDesk(L.at(R.dr + ds * 2.8, fcn, 0, -1), min(5.0, D - 5), { band: C.brass, top: C.oak, body: 0xd9d4c8 });
    L.furn("taskChair", R.dr + ds * 2.0, fcn + 0.85, 0, -1, {});
    R.person({ r: R.dr + ds * 2.0, f: fcn + 0.85, da: 0, df: -1, job: "clerk" });
    K.seatRow(L.at(R.dr + ds * 2.8, 0.36, 0, 1), 5, 0x5a4a3a);
    // drawing tables: a tilted board on a frame, a sheet on it, a rule, a stool
    const cols = max(1, min(4, Math.floor((D - 2.4) / 3.2))), rows = max(1, min(2, Math.floor((W - fcn - 3.0) / 2.8)));
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const Dt = L.at((i - (cols - 1) / 2) * 3.2, fcn + 2.6 + j * 2.8, 0, -1);
      for (const e of [-0.7, 0.7]) { Dt.box(e, 0, 0, 0.05, 0.9, 0.7, 0x55606e); Dt.box(e, 0, 0, 0.07, 0.03, 0.8, 0x55606e); }
      Dt.box(0, 0, 0.5, 1.4, 0.04, 0.04, 0x55606e);
      Dt.beam(0, -0.42, 0.9, 0, 0.42, 1.12, 0.03, 1.6, C.lam); Dt.beam(0, -0.36, 0.925, 0, 0.36, 1.115, 0.004, 1.3, 0xf4f6f8);
      Dt.beam(-0.3, -0.2, 0.975, 0.3, -0.2, 0.975, 0.004, 0.02, 0x2f5fa8); Dt.box(0, -0.44, 0.9, 1.6, 0.03, 0.04, 0x8a9098);
      Dt.cyl(0, 0.85, 0, 0.36, 0.03, C.chrome, { seg: 5 }); Dt.cyl(0, 0.85, 0.03, 0.04, 0.55, C.chrome, { seg: 8 }); Dt.cyl(0, 0.85, 0.58, 0.34, 0.06, 0x2a2d31, { seg: 12 });
      Dt.solid(-0.8, -0.45, 0.8, 0.45, 0, 1.0);
    }
    const si = inner(R, true) || 1, Lw = L.at(si * (D / 2 - 0.01), (fcn + W) / 2 + 0.6, -si, 0);
    // plan chests: wide shallow drawers, rolled plans on top
    for (let i = 0; i < 2; i++) {
      const q = -1.0 + i * 1.5;
      Lw.box(q, 0.48, 0, 1.4, 0.95, 0.95, 0x8a8f96); for (let k = 0; k < 8; k++) { Lw.box(q, 0.962, 0.06 + k * 0.11, 1.34, 0.095, 0.01, 0x9aa0a6); Lw.box(q, 0.972, 0.1 + k * 0.11, 0.3, 0.02, 0.012, C.chrome); }
      for (let k = 0; k < 3; k++) Lw.hcylR(q, 0.25 + k * 0.2, 1.0, 1.1, 0.08, k % 2 ? 0xf4f6f8 : 0xdfe8ee, { seg: 8 });
      Lw.solid(q - 0.7, 0, q + 0.7, 0.95, 0, 0.96);
    }
    { const M = Lw; M.box(-0.25, 0.012, 1.25, 2.6, 1.3, 0.024, 0x2a2d31); M.box(-0.25, 0.026, 1.28, 2.5, 1.24, 0.004, 0xd9dfd2);
      for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) M.box(-1.3 + i * 0.35, 0.03, 1.38 + j * 0.28, 0.27, 0.2, 0.002, (i * 3 + j) % 4 === 0 ? 0x9fc07e : (i + j) % 2 ? 0xc4c9c0 : 0xb4bcc8); }
    // the model on its table: a baseboard, streets, blocks of different heights, under a clear cover
    const Md = L.at(-si * (D / 2 - 1.6), W - 1.3, 0, -1);
    Md.box(0, 0, 0, 1.9, 0.8, 1.3, 0x4a3324); Md.box(0, 0, 0.8, 2.0, 0.04, 1.4, C.walnut); Md.box(0, 0, 0.84, 1.8, 0.012, 1.2, 0x9aa890);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) Md.box(-0.72 + i * 0.36, -0.4 + j * 0.4, 0.852, 0.26, 0.06 + ((i * 5 + j * 3) % 5) * 0.05, 0.28, (i + j) % 3 ? 0xe8e4d8 : 0xcfd6dc);
    Md.box(0, 0, 0.85, 1.84, 0.4, 1.24, 0xcfe4ec, { glass: true }); Md.solid(-1.0, -0.7, 1.0, 0.7, 0, 0.9);
  };

  /* THE MAYOR'S OFFICE: the desk on the inside wall under the seal between
     two flags, a sitting group on a rug in the middle of the room, a table
     for ten at the far end, books either side of the door. */
  ROOMS.mayor = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "wood", 0xffffff, { mod: 3.4, color: 0xffe2b0, i: 0.55 });
    const bs = inner(R, true) || 1, G = L.at(-bs * D / 2, W / 2, bs, 0), hw = W / 2, cs = bs > 0 ? 1 : -1;
    // the desk end
    G.box(0, D - 3.4, 0.002, min(5.2, W - 3), 0.012, 4.0, 0x5a2a2e);
    G.furn("bossDesk", 0, D - 2.2, 0, -1, { len: 2.6 });
    for (const e of [-0.8, 0.8]) G.furn("armchair", e, D - 4.2, 0, 1, { tone: "exec" });
    K.seal(G.at(0, D - 0.05, 0, -1), 0, 2.2, 0.8);
    for (const e of [-1, 1]) flagStand(G.at(e * 1.9, D - 0.5, 0, -1), e < 0 ? 0x1b2a44 : 0x2f6b4a, 0xe8e4d8);
    for (const e of [-1, 1]) if (hw - 2.6 > 1.6) K.bookcase(G.at(e * (2.6 + (hw - 2.9) / 2), D - 0.01, 0, -1), min(2.6, hw - 3.0), R.seed + e);
    // the sitting group in the middle
    const sf = D * 0.5;
    G.box(0, sf, 0.002, 4.4, 0.012, 3.4, 0x2f3f5a);
    G.furn("sofa", 0, sf + 1.2, 0, -1, { len: 2.4, tone: "exec" }); G.furn("coffee", 0, sf, 0, 1, { len: 1.3, deep: 0.7 });
    for (const e of [-1.7, 1.7]) G.furn("armchair", e, sf - 0.3, e < 0 ? 1 : -1, 0, { tone: "exec" });
    // the conference table at the gallery end
    if (D > 13) G.furn("table", 0, 2.6, 0, 1, { len: min(4.2, W - 4), deep: 1.2, seats: 10 });
    // the windows' side: a credenza with the city's model on it
    G.furn("credenza", -cs * (hw - 0.34), sf, cs, 0, { len: 2.2 });
    G.furn("planter", -cs * (hw - 0.6), D - 0.7, 0, 1, { kind: "tree", s: 1.0 }); G.furn("planter", cs * (hw - 0.6), 0.7, 0, 1, { kind: "tree", s: 1.0 });
    K.wallClock(G.at(cs * (hw - 0.01), sf, -cs, 0), 0, 2.4);
  };

  /* THE MAYOR'S OUTER OFFICE, open to the corridor: the secretary's desk
     across the way to his door, sofas to wait on, the files, the day's papers. */
  ROOMS.secretary = function (R) {
    const L = R.L, W = R.W, D = R.D;
    floorIn(R, "carpet", 0xa8b4c8);
    const si = inner(R, true) || 1;
    K.serviceDesk(L.at(-si * 1.0, 3.2, 0, -1), min(3.2, D - 3.0), { body: 0x5d4330, top: C.oak, band: C.brass });
    L.furn("taskChair", -si * 1.0, 4.05, 0, -1, {});
    R.person({ r: -si * 1.0, f: 4.05, da: 0, df: -1, job: "secretary" });
    L.furn("sofa", si * (D / 2 - 0.6), W / 2 + 0.6, -si, 0, { len: 2.2 }); L.furn("coffee", si * (D / 2 - 1.8), W / 2 + 0.6, -si, 0, { len: 1.1, deep: 0.6 });
    for (let i = 0; i < 4; i++) K.fileCab(L.at(si * (D / 2 - 0.01), W - 1.6 + (i - 1.5) * 0.5 - 0.6, -si, 0), 0);
    L.furn("credenza", -si * (D / 2 - 1.4), W - 0.32, 0, -1, { len: 2.0 });
    L.furn("planter", -si * (D / 2 - 0.5), 0.6, 0, 1, { kind: "tree", s: 0.95 });
    L.box(0, W / 2, 0.002, min(D - 1.6, 4.2), 0.012, min(W - 2.4, 5.0), 0x5a2a2e);
  };

  /* A ROOM'S CONTEXT, for a furnisher above. q: { ac (its centre on a), vWall
     (the wall its door is in), dir (+1: the room runs deeper from that wall,
     -1: toward the street), W, D, doorA, xl, xr, lk, o, kind, seed }. */
  function roomCtx(P, F, B, q) {
    const dir = q.dir, L = P.at(q.ac, q.vWall + dir * T / 2, 0, dir), WT = { tint: q.lk.wall };
    return {
      L: L, W: q.W, D: q.D, dir: dir, o: q.o || {}, lk: q.lk, kind: q.kind, seed: q.seed | 0,
      dr: dir > 0 ? q.doorA - q.ac : q.ac - q.doorA, xl: !!q.xl, xr: !!q.xr,
      // an inner wall across the room at depth f, from r0 to r1 (gaps in r; leaf.side +1 = deeper)
      part: function (f, r0, r1, gs) {
        const v = q.vWall + dir * (T / 2 + f), aa = q.ac + dir * r0, ab = q.ac + dir * r1;
        P.wallA(v, min(aa, ab), max(aa, ab), (gs || []).map(function (g) {
          const o = { c: q.ac + dir * g.c, w: g.w, h: g.h };
          if (g.leaf) o.leaf = { hinge: (g.leaf.hinge || 1) * dir, side: (g.leaf.side || 1) * dir, color: g.leaf.color };
          return o;
        }), WT);
      },
      // somebody in the room: (r, f) where, (da, df) which way he faces in the room's frame
      person: function (sp) {
        if (!B || !B.person) return;
        const a = L.a(sp.r, sp.f), v = L.v(sp.r, sp.f);
        B.person({ x: F.X(a, v), z: F.Z(a, v), face: P.yaw((sp.da || 0) * dir, (sp.df || 0) * dir), job: sp.job || "clerk", seat: sp.seat || null });
      },
    };
  }

  /* ==========================================================================
     ONE BAND OF ROOMS along the corridor. dir +1: the far side (rooms run
     from vWall deeper to vOut); -1: the street side.
     ========================================================================== */
  function band(P, Q, rooms, dir, vWall, vOut, a0, a1, lk, B, k, salt) {
    const F = Q.F, Ti = Q.Ti, list = spansOf(rooms, a0, a1), WT = { tint: lk.wall };
    const gaps = [];
    for (let i = 0; i < list.length; i++) {
      const R = list[i], wd = R.a1 - R.a0, big = wd > 9 && !R.o.single;                     // (o.single: a classroom has one door, however wide)
      R.ac = (R.a0 + R.a1) / 2;
      // the door: near the stair's end of a small room, a pair in the middle of a big one
      R.doorA = big ? R.ac : (R.kind === "security" ? R.a0 + 1.3 : R.a1 - 0.95);
      if (R.kind === "court" || R.kind === "agency") R.doorA = R.kind === "agency" ? R.ac : R.a0 + 2.6;   // the public come in behind the gallery
      R.doorW = R.kind === "court" ? 1.8 : (R.kind === "agency" || R.o.open) ? min(4.2, wd - 2.4) : 0.95;
      if (R.kind === "agency" || R.o.open) gaps.push({ c: R.doorA, w: R.doorW, h: 2.4 });
      else if (R.doorW > 1.5) gaps.push({ c: R.doorA, w: R.doorW, h: 2.2 });
      else gaps.push({ c: R.doorA, w: R.doorW, leaf: { hinge: 1, side: dir, color: R.kind === "security" || R.kind === "evidence" || R.kind === "comms" ? 0x55606e : lk.leaf } });
    }
    P.wallA(vWall, a0, a1, gaps, WT);
    const v0 = min(vWall, vOut), v1 = max(vWall, vOut);
    for (let i = 1; i < list.length; i++) P.wallV(list[i].a0, v0, v1, null, WT);
    for (let i = 0; i < list.length; i++) {
      const R = list[i], D = R.a1 - R.a0 - T, W = (v1 - v0) - T / 2;
      // the plate beside the door, on the corridor's face
      plate(P.at(R.doorA - (R.doorW / 2 + 0.3), vWall - dir * (T / 2), 0, -dir), R.kind === "security" ? 0x6b1f24 : 0x2a2f37);
      if (R.doorW > 1.5 && !(R.kind === "agency" || R.o.open)) K.doubleDoors(P, R.doorA, vWall, R.doorW, dir, lk.leaf);
      if (R.kind === "security") continue;                         // interior_programs.js's own room, stood at world build
      const ctx = roomCtx(P, F, B, { ac: R.ac, vWall: vWall, dir: dir, W: W, D: D, doorA: R.doorA, lk: lk, o: R.o, kind: R.kind,
        seed: (salt * 17 + i * 5 + k * 3) | 0,
        xl: dir > 0 ? R.a0 <= -Ti + 0.3 : R.a1 >= Ti - 0.3, xr: dir > 0 ? R.a1 >= Ti - 0.3 : R.a0 <= -Ti + 0.3 });
      const fn = ROOMS[R.kind] || ROOMS.office;
      try { fn(ctx); } catch (e) { if (window.console) console.warn("[civic upper] room " + R.kind, e); }
    }
    return list;
  }

  /* ==========================================================================
     THE FLOOR
     ========================================================================== */
  function build(P, Q, B) {
    const info = B.info || {}, k = info.floor | 0, n = info.floors | 0;
    const X = floorOf(info.kind, k, n);
    if (!X) return;
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, cR = Q.colR, ln = lines(Q), c0 = ln.c0, c1 = ln.c1, lk = X.look, WT = { tint: lk.wall };
    // the corridor and the spur to the stair's landing
    finish(P, -Ti, c0 + T / 2, Ti, c1 - T / 2, lk.mat, lk.tint, { mod: 3.4 });
    finish(P, cR + T / 2, c1 - T / 2, Ti, Q.S.v0, lk.mat, lk.tint, { mod: 4 });
    band(P, Q, X.fl.front, -1, c0, ln.w0, -Ti, Ti, lk, B, k, 1);
    const pole = info.kind === "firestation" ? firePole(Q) : null;
    band(P, Q, pole ? X.fl.back.map(function (r) { return [r[0], r[1], Object.assign({ pole: pole }, r[2] || {})]; }) : X.fl.back, 1, c1, Bi, -Ti, cR, lk, B, k, 2);
    if (pole) {                                                    // the pole, and the rail round its hole on three sides
      P.cyl(pole.a, pole.v, 0, 0.1, P.H, 0xc9a24a, { seg: 12 });
      const G = P.at(pole.a, pole.v, 1, 0);
      for (const c of [[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]]) G.cyl(c[0], c[1], 0, 0.05, 1.05, 0xc9a24a, { seg: 8 });
      for (const y of [0.5, 1.02]) { G.box(0, -0.6, y, 1.2, 0.04, 0.04, 0xc9a24a); G.box(0, 0.6, y, 1.2, 0.04, 0.04, 0xc9a24a); G.box(-0.6, 0, y, 0.04, 0.04, 1.2, 0xc9a24a); }
      G.solid(-0.62, -0.62, 0.62, 0.62, 0, 1.05);
    }
    P.wallV(cR, c1, Bi, null, WT);
    // in the corridor: a bench at the far end, a plant, the floor's directory by the stair, a bin, an extinguisher
    const fe = Q.liftSide < 0 ? Ti - 0.9 : -Ti + 0.9;             // the end with no lift in it
    P.furn("bench", fe, (c0 + c1) / 2, fe > 0 ? -1 : 1, 0, { len: 1.6 });
    P.furn("planter", fe, c1 - 0.45, 0, -1, { kind: "tree", s: 0.9 });
    { const Dn = P.at(cR + T / 2 + 0.01, c1 + min(1.2, (Q.S.v0 - c1) * 0.5), 1, 0);
      Dn.box(0, 0.02, 1.15, 0.9, 0.9, 0.04, 0x2a2f37); Dn.box(0, 0.045, 1.93, 0.8, 0.08, 0.006, C.brass);
      for (let i = 0; i < 5; i++) { Dn.box(-0.1, 0.045, 1.25 + i * 0.13, 0.5, 0.07, 0.006, 0xe8e4d8); Dn.box(0.3, 0.045, 1.25 + i * 0.13, 0.14, 0.07, 0.006, 0xc9c4b6); } }
    K.bin(P, cR + 0.5, c1 - 0.4);
    { const Ex = P.at(cR - 0.6, c1 - T / 2 - 0.01, 0, -1); Ex.cyl(0, 0.09, 0.55, 0.15, 0.46, C.red, { seg: 10 }); Ex.cyl(0, 0.09, 1.01, 0.05, 0.08, 0x1c1d20, { seg: 8 }); Ex.box(0, 0.02, 0.5, 0.2, 0.62, 0.02, 0xe8e4d8); }
    void F;
  }
  for (const kind in FLOORS) CR.upper[kind] = { ok: ok, build: build };
  // the rooms and the pieces, for the ground plans in city/downtown_rooms.js
  CR.upperKit = { ROOMS: ROOMS, roomCtx: roomCtx, LOOK: LOOK, lines: lines, whiteboard: whiteboard, pinboard: pinboard, coatStand: coatStand,
    kitchenette: kitchenette, stackRow: stackRow, bookStack: bookStack, wcPan: wcPan, basin: basin, rack: rack, hamper: hamper,
    flagStand: flagStand, plate: plate, floorIn: floorIn, inner: inner, firePole: firePole,
    FLOORS: FLOORS, band: band, floor: { ok: ok, build: build } };                      // (a venue adds its rows to FLOORS: city/venue_college.js)

  /* ==========================================================================
     WHAT STANDS AT WORLD BUILD (city/buildings.js, as it declares the storey)
     ========================================================================== */
  CBZ.civicUpperEager = function (b, lot, kind, k, n) {
    const Q = CR.shell(b, kind), X = floorOf(kind, k, n);
    if (!Q || !X || !ok(b, kind, k, n, Q)) return false;
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, cR = Q.colR, ln = lines(Q);
    const y = (b.floorTops && b.floorTops[k] != null) ? b.floorTops[k] : k * (b.FH || 3.2);
    const local = function (a, v) { return { x: F.X(a, v), z: F.Z(a, v) }; };
    // the security office: interior_programs.js's control room in its own room
    const back = spansOf(X.fl.back, -Ti, cR);
    for (const R of back) {
      if (R.kind !== "security" || !CBZ.interiorProgram) continue;
      const p = local(R.a0 + T, ln.c1 + T), q = local(R.a1 - T, Bi - 0.05), d = local(R.a0 + 1.3, ln.c1);
      try {
        CBZ.interiorProgram("securityroom", { x0: min(p.x, q.x), x1: max(p.x, q.x), z0: min(p.z, q.z), z1: max(p.z, q.z), y: y },
          { b: b, opts: { door: { x: d.x, z: d.z, nx: F.inx, nz: F.inz } } });
      } catch (e) { if (window.console) console.warn("[civic upper] security room", e); }
    }
    // City Hall is held by the government (city/occupy.js): its agents stand
    // in the corridor and the mayor in his office, and occupy lays no desk
    // farm or boss's flat over these rooms
    if (kind === "cityhall" && lot && lot.building) {
      const lb = lot.building, ox = b.ox || 0, oz = b.oz || 0;
      lb._occupyProgrammed = lb._occupyProgrammed || Object.create(null);
      lb._occupyAnchors = lb._occupyAnchors || Object.create(null);
      const A = [], cm = (ln.c0 + ln.c1) / 2;
      const add = function (a, v, fa, fv, kd) {
        const p = local(a, v);
        A.push({ x: ox + p.x, y: y, z: oz + p.z, lx: p.x, lz: p.z, face: Math.atan2(F.tx * F.s * fa + F.inx * fv, F.tz * F.s * fa + F.inz * fv), kind: kd, pose: kd === "guard" ? "foldarms" : "stand", floorBelow: 0 });
      };
      add(cR - 1.2, cm, -1, 0, "guard"); add(-Ti + 3.0, cm, 1, 0, "guard"); add(0, cm - 0.6, 0, 1, "guard"); add(cR + 1.2, ln.c1 + 0.8, 0, -1, "guard");
      if (k === n - 1) add(cR - 4.2, ln.c1 + (Bi - ln.c1) / 2 + 1.6, -1, 0, "boss");       // beside his desk
      lb._occupyProgrammed[k] = "civicupper";
      lb._occupyAnchors[k] = A;
    }
    return true;
  };
})();
