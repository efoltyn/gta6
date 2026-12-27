/* ============================================================
   city/penthouse.js: THE APEX PENTHOUSE IS A HOME WITH ROOMS (CBZ.cityPenthouse).

   What it replaced: one 27 m square white floor with a bed on a plinth in a
   corner, a block for a kitchen, a block for a bar, three boxes for a piano,
   a freestanding door in a metre of wall, and no bathroom.

   The plan is drawn from where the lift arrives (the lift's own pick,
   city/elevators.js), in the lift's frame: u = metres along the lift wall,
   v = metres in from it.

     lift -> FOYER (cloakroom and WC off it) -> the FRONT DOOR -> GALLERY
     off the gallery: the STUDY, the GAMES ROOM, the MASTER SUITE
       (dressing room, bathroom, bedroom in the glass corner)
     the gallery ends in the GREAT ROOM: kitchen and island, breakfast
       table, dining table, bar, living room and the piano in the far corner;
       the GUEST ROOM and its bathroom open off it

   furnish(b, y)   EAGER, with the shell: the partitions and the room doors
                   (solid, merged like any wall), the master bed (the owner
                   sleeps in it), and the storey declared to the fit-out.
   "penthouse"     LAZY (city/fitout.js), while you are up there: floors,
                   ceilings, paint, every room's furniture, light.

   Pure geometry and position hashes: no rng.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const PI = Math.PI;
  const PW = 0.16, DOOR_W = 0.95, DOOR_H = 2.1, FRONT_W = 1.9;
  const WALLC = 0xe9e4da, LEAFC = 0xf1eee7;

  /* THE LIFT'S FRAME. O is the middle of the cab on the inside face of its
     wall; +v is into the floor; +u is along the wall toward the longer side. */
  function frameOf(b) {
    if (!b || b.w == null) return null;
    const wt = b.wt != null ? b.wt : 0.4;
    let f = null, lat = 0;
    if (CBZ.cityLiftPick) {
      const ask = Object.create(b);
      const dn = b.localDoor || { nx: 0, nz: 1 };
      ask.side = Math.abs(dn.nx) > 0.5 ? (dn.nx > 0 ? 2 : 3) : (dn.nz > 0 ? 0 : 1);
      if (b.megaDeck && !b.hangar) ask.hangar = {};
      let pk = null;
      try { pk = CBZ.cityLiftPick(ask, null); } catch (e) { pk = null; }
      if (pk && pk.f) { f = pk.f; lat = pk.lat; }
    }
    if (!f) f = { nx: -1, nz: 0, px: -b.w / 2, pz: 0, tx: 0, tz: 1, span: b.d };
    const half = f.span / 2 - wt;
    const sgn = (half - lat) >= (lat + half) ? 1 : -1;       // +u toward the longer run of wall
    const ux = f.tx * sgn, uz = f.tz * sgn, vx = -f.nx, vz = -f.nz;
    const O = { x: f.px - f.nx * wt + f.tx * lat, z: f.pz - f.nz * wt + f.tz * lat };
    const uPos = sgn > 0 ? half - lat : lat + half, uNeg = sgn > 0 ? lat + half : half - lat;
    const V = (Math.abs(f.nx) > 0.5 ? b.w : b.d) - 2 * wt;
    const F = {
      O: O, ux: ux, uz: uz, vx: vx, vz: vz, u0: -uNeg, u1: uPos, V: V,
      pt: function (u, v) { return { x: O.x + ux * u + vx * v, z: O.z + uz * u + vz * v }; },
      uv: function (x, z) { const dx = x - O.x, dz = z - O.z; return { u: dx * ux + dz * uz, v: dx * vx + dz * vz }; },
      yaw: function (du, dv) { return Math.atan2(ux * du + vx * dv, uz * du + vz * dv); },
      rect: function (ua, ub, va, vb) {
        const p = F.pt(ua, va), q = F.pt(ub, vb);
        return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), z0: Math.min(p.z, q.z), z1: Math.max(p.z, q.z) };
      },
      uAlongX: Math.abs(ux) > 0.5,
    };
    return F;
  }

  /* THE FIRE STAIR, in the plan's frame. The tower's stair core (reserved
     for every storey by city/buildings.js makeMegaTower, built by
     city/elevators.js) comes up through this floor in a back corner, with
     its door on the face toward the lift. Returns its rect [u0, u1, v0, v1]
     and the landing outside its door, or null. */
  function stairIn(b, F) {
    const sp = b && b.stairPlan;
    if (!sp || !sp.rect || !sp.mouth) return null;
    const uv = function (r) {
      const a = F.uv(r.x0, r.z0), c = F.uv(r.x1, r.z1);
      return [Math.min(a.u, c.u), Math.max(a.u, c.u), Math.min(a.v, c.v), Math.max(a.v, c.v)];
    };
    return { core: uv(sp.rect), mouth: uv(sp.mouth) };
  }

  /* THE PLAN. Walls on centre lines: { on: "v" (at fixed v, runs along u) |
     "u", at, a, b, doors: [{ c, w, label, front }] }. Rooms: name -> [u0, u1,
     v0, v1] between those lines (or the shell's inside face).

     THE STAIR LANDS IN A HALL, NOT IN THE LIVING ROOM. The fire stair stands
     in the far corner of the great room's side of the plate. It used to come
     up through the great room itself: the fire door opened by the reading
     chairs, and the chairs stood inside the core. A hall now runs from the
     kitchen end of the gallery down between the guest wing and the living
     room to a stair hall at the far wall, and the stair's door opens there:
     front door, gallery, hall, stair, the way a flat's corridor reaches its
     exit. The guest room opens off the hall; the great room keeps its glass
     on two sides. */
  function plan(b) {
    const F = frameOf(b);
    if (!F || F.u1 < 16 || F.V < 22 || -F.u0 < 2.4) return null;
    if (b._pentPlan && b._pentPlan.O === F.O.x * 1000 + F.O.z) return b._pentPlan.P;
    const u0 = F.u0, u1 = F.u1, V = F.V;
    const hasCloak = -u0 >= 4.6;
    const fo = 2.6;                                  // half the foyer
    const v1 = 5.6, v2 = 7.6;                        // the gallery lies between
    const uG = Math.min(10.5, u1 - 9.5);             // suite | great room
    const uS = uG - 1.5;                             // study | kitchen
    const uM = Math.min(4.0, uG - 5.6);              // master | games, guest
    const vB = Math.min(16.5, V - 9.5);              // dressing, bath | master bedroom
    const vG1 = Math.min(15.0, V - 11), vG2 = vG1 + 3.5;   // games | guest bath | guest room
    const uDress = (uM - 0.4 + uM) / 2 - 1.8;        // the dressing room's door, on the gallery
    const walls = [
      { on: "v", at: v1, a: u0, b: uS, doors: [{ c: 0, w: FRONT_W, front: true }, { c: (fo + uS) / 2, w: DOOR_W, label: "the study" }] },
      { on: "u", at: fo, a: 0, b: v1, doors: [] },
      { on: "u", at: uS, a: 0, b: v1, doors: [] },
      { on: "v", at: v2, a: u0, b: uG, doors: [{ c: uM - 2.2, w: DOOR_W, label: "the dressing room" }, { c: (uM + uG) / 2, w: 1.5, label: "the games room", open: true }] },
      { on: "u", at: uG, a: v2, b: V, doors: [{ c: vG2 + 0.9, w: DOOR_W, label: "the guest room" }] },
      { on: "u", at: uM, a: v2, b: V, doors: [] },
      { on: "v", at: vB, a: u0, b: uM, doors: [{ c: uM - 2.2, w: 1.3, label: "the bedroom", open: true }] },
      { on: "u", at: uM - 4.4, a: v2, b: vB, doors: [{ c: (v2 + vB) / 2 + 0.4, w: 0.86, label: "the bathroom" }] },
      { on: "v", at: vG1, a: uM, b: uG, doors: [] },
      { on: "v", at: vG2, a: uM, b: uG, doors: [{ c: uM + 1.5, w: 0.86, label: "the bathroom" }] },
    ];
    if (hasCloak) walls.push({ on: "u", at: -fo, a: 0, b: v1, doors: [{ c: 4.25, w: 0.86, label: "the cloakroom" }] });
    // the fire stair's hall: a stair in the far corner of the great room's side
    let hall = null;
    const st = stairIn(b, F);
    if (st && st.core[1] > u1 - 0.6 && st.core[3] > V - 0.6 && st.core[0] > uG + 3.4 && st.core[2] > v2 + 9) {
      hall = { uH: uG + 1.8, vL: st.core[2], uC: st.core[0], mouth: st.mouth };
      walls.push({ on: "u", at: hall.uH, a: v2, b: hall.vL, doors: [] });                 // hall | great room
      walls.push({ on: "v", at: hall.vL, a: hall.uH, b: hall.uC, doors: [] });            // stair hall | great room
    }
    const rooms = {
      foyer: [hasCloak ? -fo : u0, fo, 0, v1],
      cloak: hasCloak ? [u0, -fo, 0, v1] : null,
      study: [fo, uS, 0, v1],
      gallery: [u0, uS, v1, v2],
      games: [uM, uG, v2, vG1],
      guestBath: [uM, uG, vG1, vG2],
      guest: [uM, uG, vG2, V],
      dressing: [uM - 4.4, uM, v2, vB],
      bath: [u0, uM - 4.4, v2, vB],
      master: [u0, uM, vB, V],
      kitchen: [uS, u1, 0, v2],
      great: hall ? [hall.uH, u1, v2, hall.vL] : [uG, u1, v2, V],
      hall: hall ? [uG, hall.uH, v2, hall.vL] : null,
      stairHall: hall ? [uG, hall.uC, hall.vL, V] : null,
    };
    const fd = F.pt(0, v1);
    const P = { F: F, walls: walls, rooms: rooms, v1: v1, v2: v2, uG: uG, uS: uS, uM: uM, vB: vB, vG1: vG1, vG2: vG2, fo: fo, hall: hall,
      // the front door: in the foyer's inner wall, opening into the gallery
      door: { x: fd.x, z: fd.z, nx: Math.round(F.vx), nz: Math.round(F.vz) },
      // the master bed: head on the dressing-room wall, looking at the glass
      bed: { u: (u0 + uM - 2.2 - 0.9) / 2 - 0.3, v: vB + PW / 2 + 1.33, len: 2.2, wide: 2.1 },
    };
    b._pentPlan = { O: F.O.x * 1000 + F.O.z, P: P };
    return P;
  }
  // a room's rect to the wall faces, building-local
  function roomRect(P, r) {
    const F = P.F;
    const a = r[0] <= F.u0 + 0.01 ? r[0] : r[0] + PW / 2, c = r[1] >= F.u1 - 0.01 ? r[1] : r[1] - PW / 2;
    const d = r[2] <= 0.01 ? r[2] : r[2] + PW / 2, e = r[3] >= F.V - 0.01 ? r[3] : r[3] - PW / 2;
    return F.rect(a, c, d, e);
  }

  /* ---- EAGER: walls, room doors, the bed --------------------------------- */
  function furnish(b, baseY) {
    const P = plan(b);
    if (!P || typeof b.lbox !== "function") return null;
    const F = P.F, y = baseY || 0, FH = b.FH || 3.2, wallH = FH - 0.1;
    const D = CBZ.cityUnitDoors;
    const SOLID = { cast: false, solid: true };
    const run = function (w, a, c, y0, y1) {
      if (c - a < 0.04 || y1 - y0 < 0.04) return;
      const p = w.on === "v" ? F.pt(a, w.at) : F.pt(w.at, a), q = w.on === "v" ? F.pt(c, w.at) : F.pt(w.at, c);
      const ax = Math.abs(p.x - q.x) > Math.abs(p.z - q.z);
      b.lbox((p.x + q.x) / 2, y + (y0 + y1) / 2, (p.z + q.z) / 2, ax ? Math.abs(p.x - q.x) : PW, y1 - y0, ax ? PW : Math.abs(p.z - q.z), WALLC, SOLID);
    };
    for (let i = 0; i < P.walls.length; i++) {
      const w = P.walls[i];
      const ds = w.doors.slice().sort(function (p, q) { return p.c - q.c; });
      let cur = w.a - PW / 2;
      for (let k = 0; k < ds.length; k++) {
        const d = ds[k];
        run(w, cur, d.c - d.w / 2, 0, wallH);
        run(w, d.c - d.w / 2, d.c + d.w / 2, d.front ? 2.3 : DOOR_H + 0.06, wallH);        // over the doorway
        cur = d.c + d.w / 2;
        if (d.front || d.open || !D || !D.freeDoor) continue;
        const p = w.on === "v" ? F.pt(d.c, w.at) : F.pt(w.at, d.c);
        const runX = w.on === "v" ? F.uAlongX : !F.uAlongX;
        try { D.freeDoor(b, y, p.x, p.z, runX, d.w - 0.04, DOOR_H, LEAFC, -1, 1, d.label || "the door", "ph" + i + "_" + k, { style: "state", house: true }); } catch (e) {}
      }
      run(w, cur, w.b + PW / 2, 0, wallH);
    }
    // the bed the owner sleeps in (the fit-out dresses round it)
    if (CBZ.furnish && CBZ.furnish.bed) {
      const p = F.pt(P.bed.u, P.bed.v);
      try {
        CBZ.furnish.bed(p.x, y, p.z, F.yaw(0, -1), { box: b.lbox, ox: b.ox || 0, oz: b.oz || 0, len: P.bed.len, wide: P.bed.wide,
          tone: { linen: 0xf1eee6, duvet: 0x8a93a3, frame: 0x3a2b1e } });
      } catch (e) {}
    }
    if (CBZ.fitoutDeclare) {
      const SH = CBZ.interiorShellRect ? CBZ.interiorShellRect(b) : null;
      try { CBZ.fitoutDeclare(b, y, "penthouse", SH ? { x0: SH.x0, x1: SH.x1, z0: SH.z0, z1: SH.z1, y: y } : null, { pent: P }); } catch (e) {}
    }
    b._penthouse = P;
    return P;
  }

  /* ========================================================================
     THE PIECES. Each in its own frame through CBZ.homeProps.at: +z out of
     its front, +x to its right, y up from the floor.
     ======================================================================== */
  const BLACK = 0x121314, BRASS = 0xb99347, CHROME = 0xc9cdd1, WALNUT = 0x4a3524, OAK = 0x9a7a52, MARBLE = 0xe6e3dc, DARKM = 0x2c2d30;
  function AT(B, x, z, yaw, y0) { return CBZ.homeProps.at(B, x, z, yaw, y0); }

  /* A GRAND PIANO, the keyboard at its front (+z). The case is the wing
     shape (straight down the bass side, stepping in down the treble side to
     the tail), its lid propped open on the stick, the iron plate and strings
     under it, three legs on casters, the pedal lyre, 52 white keys with the
     black ones over them, a music desk and a bench. 1.55 wide, 2.3 long. */
  function grandPiano(B, x, z, yaw) {
    const f = AT(B, x, z, yaw);
    // the wing, as four slices from the keyboard back to the tail: [z centre, depth, width]
    const S = [[0.55, 0.6, 1.5], [-0.02, 0.56, 1.42], [-0.56, 0.52, 1.14], [-1.05, 0.46, 0.78]];
    const bx = function (w) { return -0.75 + w / 2; };            // the bass side stays straight
    for (const s of S) {
      f(bx(s[2]), 0.86, s[0], s[2], 0.3, s[1], BLACK);                                        // case 0.71..1.01
      f(bx(s[2]), 0.985, s[0], s[2] - 0.08, 0.012, s[1], 0xa98a4a, { faces: 4 });            // the plate under the lid
    }
    for (let i = 0; i < 9; i++) f(-0.62 + i * 0.1, 0.993, -0.3, 0.004, 0.003, 1.3 - i * 0.07, 0xd8d0b8, { faces: 4 });   // strings
    f(-0.1, 0.995, 0.3, 1.2, 0.02, 0.05, 0x7a6a3a);                                           // the pin block's bar
    // the lid: hinged on the bass side, up on its prop
    for (const s of S) {
      const a = f.P(-0.75, s[0]), e = f.P(-0.75 + s[2] * 0.84, s[0]);
      B.beam(a.x, f.fy + 1.02, a.z, e.x, f.fy + 1.02 + s[2] * 0.55, e.z, 0.025, s[1], BLACK);
    }
    { const a = f.P(0.5, 0.2), e = f.P(0.42, 0.2); B.beam(a.x, f.fy + 1.0, a.z, e.x, f.fy + 1.72, e.z, 0.02, 0.02, BLACK); }   // the prop
    // keyboard: key bed, cheeks, the fall board, the keys
    f(0, 0.74, 0.93, 1.5, 0.06, 0.2, BLACK);
    for (const sx of [-1, 1]) f(sx * 0.72, 0.82, 0.92, 0.06, 0.14, 0.22, BLACK);
    f(0, 0.9, 0.845, 1.38, 0.14, 0.03, BLACK);
    f(0, 0.785, 0.945, 1.36, 0.022, 0.15, 0xf4f1e8);                                          // the white keys
    for (let i = 0; i < 52; i += 4) f(-0.68 + i * 0.0262, 0.797, 0.945, 0.002, 0.002, 0.15, 0x8a8a84, { faces: 4 });
    for (let o = 0; o < 7; o++) for (const k of [0.5, 1.5, 3.5, 4.5, 5.5]) {
      const kx = -0.66 + (o * 7 + k + 0.5) * 0.0262;
      if (kx < 0.66) f(kx, 0.806, 0.915, 0.014, 0.018, 0.09, 0x0c0c0d);
    }
    f(0, 1.11, 0.74, 0.7, 0.2, 0.016, BLACK);                                                 // music desk
    f(0, 1.02, 0.76, 0.74, 0.02, 0.06, BLACK);
    f(0.02, 1.12, 0.752, 0.42, 0.16, 0.004, 0xf2eee0);                                        // a score on it
    // legs, casters, the lyre and its pedals
    for (const L of [[-0.6, 0.62], [0.6, 0.62], [-0.3, -1.1]]) {
      f.post(L[0], 0.4, L[1], 0.11, 0.62, BLACK, { taper: 0.7 });
      f.post(L[0], 0.74, L[1], 0.15, 0.06, BLACK);
      f.post(L[0], 0.045, L[1], 0.07, 0.09, BRASS);
    }
    for (const sx of [-1, 1]) f.post(sx * 0.11, 0.42, 0.72, 0.035, 0.56, BLACK);
    f(0, 0.14, 0.72, 0.3, 0.07, 0.1, BLACK);
    for (let i = -1; i <= 1; i++) f(i * 0.09, 0.09, 0.82, 0.04, 0.014, 0.12, BRASS);
    f.solid(0.78, 1.2, 1.02, -0.15);
    // Share the usable bench with the room. Its seat and the contact
    // surface turn with the piano, including on diagonally aligned lots.
    const p = f.P(0, 1.5);
    B.furn("bench",p.x,p.z,yaw+PI,{ len:.86, back:false, loose:false, tone:{ wood:BLACK } });
  }

  /* A POOL TABLE (9 ft: 2.84 x 1.57, bed at 0.80), long axis along its x.
     Six turned legs, a deep frame, the slate under green cloth, cushions and
     wooden rails with sight dots, six pockets, the balls racked, the cue
     ball, two cues, the chalk. */
  function poolTable(B, x, z, yaw, cloth) {
    cloth = cloth == null ? 0x1f6b4a : cloth;
    const f = AT(B, x, z, yaw), L = 2.84, W = 1.57;
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) {
      f.post(sx * (L / 2 - 0.2), 0.3, sz * (W / 2 - 0.16), 0.15, 0.5, WALNUT, { taper: 0.62 });
      f.post(sx * (L / 2 - 0.2), 0.03, sz * (W / 2 - 0.16), 0.11, 0.06, BRASS);
    }
    f(0, 0.63, 0, L - 0.1, 0.22, W - 0.1, WALNUT);                                            // frame 0.52..0.74
    f(0, 0.76, 0, L, 0.05, W, 0x3a2a1c);                                                      // slate edge
    f(0, 0.79, 0, L - 0.3, 0.012, W - 0.3, cloth, { faces: 4 });                              // the bed (0.796)
    // rails: wood outside, a cloth cushion inside, cut at the six pockets
    const railY = 0.815;
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
      f(sx * (L / 4 - 0.02), railY, sz * (W / 2 - 0.065), L / 2 - 0.26, 0.05, 0.13, WALNUT);
      f(sx * (L / 4 - 0.02), railY - 0.004, sz * (W / 2 - 0.15), L / 2 - 0.3, 0.036, 0.05, cloth);
      for (let i = 0; i < 3; i++) f.post(sx * (0.3 + i * 0.36), railY + 0.026, sz * (W / 2 - 0.06), 0.016, 0.003, 0xe9e2c8);
    }
    for (const sx of [-1, 1]) {
      f(sx * (L / 2 - 0.065), railY, 0, 0.13, 0.05, W - 0.36, WALNUT);
      f(sx * (L / 2 - 0.15), railY - 0.004, 0, 0.05, 0.036, W - 0.4, cloth);
      for (let i = -1; i <= 1; i++) f.post(sx * (L / 2 - 0.06), railY + 0.026, i * 0.36, 0.016, 0.003, 0xe9e2c8);
    }
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) {
      const px = sx * (L / 2 - 0.1), pz = sz * (W / 2 - (sx ? 0.1 : 0.07));
      f.post(px, 0.77, pz, 0.13, 0.1, 0x0a0a0a);                                              // pocket
      f.post(px, 0.7, pz, 0.15, 0.1, 0x3a2418);                                               // its leather
      f.post(px, railY + 0.027, pz, 0.17, 0.006, BRASS);                                      // its trim ring...
      f.post(px, railY + 0.029, pz, 0.125, 0.006, 0x0a0a0a);                                  // ...and the hole in it
    }
    // the rack at the foot, the cue ball at the head
    const BALL = [0xe8c020, 0x2a4fb0, 0xc22a2a, 0x5a2a8a, 0xe07a20, 0x1f7a4a, 0x7a1a1a, 0x111111, 0xe8c020, 0x2a4fb0, 0xc22a2a, 0x5a2a8a, 0xe07a20, 0x1f7a4a, 0x7a1a1a];
    let n = 0;
    for (let r = 0; r < 5; r++) for (let c = 0; c <= r; c++)
      f(0.55 + r * 0.05, 0.826, (c - r / 2) * 0.058, 0.057, 0.057, 0.057, BALL[n++ % 15], { shape: "oct" });
    f(-0.7, 0.826, 0.04, 0.057, 0.057, 0.057, 0xf4f1e6, { shape: "oct" });
    // a cue across the cloth, another leaning on the rail; chalk on the rail
    { const a = f.P(-1.1, -0.3), e = f.P(0.25, 0.22); B.beam(a.x, f.fy + 0.812, a.z, e.x, f.fy + 0.806, e.z, 0.026, 0.026, 0xc9a56a); }
    { const a = f.P(-1.25, -0.34), e = f.P(-1.1, -0.3); B.beam(a.x, f.fy + 0.815, a.z, e.x, f.fy + 0.812, e.z, 0.03, 0.03, 0x1a1a1a); }
    f(0.9, railY + 0.04, W / 2 - 0.065, 0.03, 0.03, 0.03, 0x2a6fb8);
    f.solid(L / 2, W / 2, 0.84);
  }
  /* A CUE RACK on the wall: a top and a bottom rail, six cues stood in it. */
  function cueRack(B, x, z, yaw) {
    const f = AT(B, x, z, yaw);
    f(0, 1.7, 0.04, 0.8, 0.08, 0.08, WALNUT); f(0, 0.5, 0.06, 0.8, 0.08, 0.12, WALNUT);
    f(0, 1.1, 0.012, 0.8, 1.3, 0.024, 0x3a2a1c);
    for (let i = 0; i < 6; i++) {
      f.post(-0.3 + i * 0.12, 0.85, 0.07, 0.03, 0.66, 0x1a1a1a);
      f.post(-0.3 + i * 0.12, 1.6, 0.07, 0.022, 0.86, 0xc9a56a);
    }
  }
  /* A PENDANT BAR LIGHT over a table: three green glass shades on one brass bar. */
  function barLight(B, x, z, yaw, len) {
    const f = AT(B, x, z, yaw), top = B.ceil - B.fy;
    f(0, top - 0.02, 0, 0.3, 0.04, 0.12, BRASS);
    for (const sx of [-1, 1]) f.post(sx * len * 0.3, top - 0.5, 0, 0.016, 0.96, BRASS);
    f.bar(0, top - 0.98, 0, len, 0.03, BRASS);
    for (let i = -1; i <= 1; i++) {
      f.post(i * len * 0.36, top - 1.06, 0, 0.12, 0.14, 0x1f5a3e, { taper: 2.4 });
      f.post(i * len * 0.36, top - 1.135, 0, 0.26, 0.006, 0xfff0c8, { glow: true });
      const p = f.P(i * len * 0.36, 0);
      B.lamp(p.x, p.z, f.fy + top - 1.2, { r: 3.4, i: 0.5 });
    }
  }

  /* A FREESTANDING BATH: an oval tub on a plinth (a rounded shell, the rim,
     the water line), a floor-standing mixer with its hand shower. */
  function bathtub(B, x, z, yaw) {
    const f = AT(B, x, z, yaw);
    f.post(0, 0.03, 0, 0.6, 0.06, 0xdedbd4);
    // the shell: an ellipse 1.75 x 0.8, wider at the rim than the foot
    const p = f.P(0, 0);
    B.box(p.x, f.fy + 0.3, p.z, 1.75, 0.5, 0.8, 0xf4f3ef, { shape: "cyl", yaw: yaw, seg: 20, taper: 0.8 });
    B.box(p.x, f.fy + 0.565, p.z, 1.81, 0.03, 0.86, 0xfafaf7, { shape: "cyl", yaw: yaw, seg: 20 });       // rim
    B.box(p.x, f.fy + 0.582, p.z, 1.63, 0.004, 0.68, 0x8fb8c4, { shape: "cyl", yaw: yaw, seg: 20, faces: 4 });   // water
    f.post(0.62, 0.587, 0, 0.05, 0.006, CHROME);                                              // waste
    // the mixer at one end
    f.post(-1.05, 0.5, 0.1, 0.045, 1.0, CHROME);
    f(-0.93, 0.98, 0.1, 0.26, 0.03, 0.035, CHROME);
    f.post(-0.82, 0.94, 0.1, 0.03, 0.06, CHROME);
    f(-1.05, 0.8, 0.16, 0.03, 0.03, 0.1, CHROME);
    f.post(-1.05, 0.7, 0.03, 0.03, 0.2, CHROME);
    f.solid(0.9, 0.44, 0.6);
  }
  /* A VANITY RUN: a floating drawer unit, a stone top, n basins with a tap
     each, a mirror the width of it with a lit strip over it. Against the
     wall behind it (its back at z = 0). */
  function vanityRun(B, x, z, yaw, len, n) {
    const f = AT(B, x, z, yaw);
    f(0, 0.55, 0.27, len, 0.42, 0.52, WALNUT);
    for (let i = 0; i < n * 2; i++) {
      const dx = -len / 2 + (i + 0.5) * len / (n * 2);
      f(dx, 0.55, 0.533, len / (n * 2) - 0.012, 0.4, 0.008, 0x57402c);
      f(dx, 0.7, 0.542, len / (n * 2) * 0.5, 0.014, 0.012, BRASS);
    }
    f(0, 0.785, 0.28, len + 0.02, 0.05, 0.56, MARBLE);
    for (let i = 0; i < n; i++) {
      const dx = -len / 2 + (i + 0.5) * len / n;
      f.post(dx, 0.86, 0.3, 0.42, 0.1, 0xf6f5f1, { taper: 0.8 });                             // a vessel basin
      f.post(dx, 0.908, 0.3, 0.36, 0.006, 0xbfc6c8);
      f.post(dx, 0.93, 0.07, 0.03, 0.24, BRASS);
      f(dx, 1.04, 0.14, 0.022, 0.022, 0.16, BRASS);
    }
    f(0, 1.62, 0.015, len - 0.1, 0.9, 0.03, 0x2a2a2a);
    f(0, 1.62, 0.032, len - 0.16, 0.84, 0.004, 0xaebbc2);                                     // the mirror
    f(0, 2.12, 0.05, len - 0.3, 0.05, 0.06, BRASS);
    f(0, 2.092, 0.05, len - 0.36, 0.006, 0.04, 0xfff3dc, { glow: true, faces: 8 });
    const p = f.P(0, 0.5); B.lamp(p.x, p.z, f.fy + 2.0, { r: 3.6, i: 0.55 });
    f.solid(len / 2, 0.28, 0.84, 0.27);
  }
  /* A WALK-IN SHOWER in a corner: (x, z) the corner, +x and +z its two tiled
     walls' runs. A stone tray, a glass screen and door on brass rails, a rain
     head on an arm, a mixer, a niche with bottles. */
  function showerCorner(B, x, z, yaw, w, d, mx) {
    const g = AT(B, x, z, yaw), m = mx < 0 ? -1 : 1;
    // (mx -1: the +x wall is on the other hand)
    const f = function (lx, y, lz, bw, bh, bd, col, o) { return g(lx * m, y, lz, bw, bh, bd, col, o); };
    f.post = function (lx, y, lz, dia, h, col, o) { return g.post(lx * m, y, lz, dia, h, col, o); };
    f(w / 2, 0.02, d / 2, w, 0.04, d, 0xcfcac0);
    f(w / 2, 0.041, d / 2, 0.12, 0.002, 0.12, 0x8d9398);
    f(w, 1.05, d * 0.5, 0.012, 2.06, d, 0xcfe3ea, { glass: true });                           // the fixed screen
    f(w * 0.3, 1.05, d, w * 0.6, 2.06, 0.012, 0xcfe3ea, { glass: true });
    f(w, 2.09, d / 2, 0.03, 0.03, d + 0.02, BRASS); f(w / 2, 2.09, d, w, 0.03, 0.03, BRASS);
    f.post(w, 1.04, d, 0.03, 2.08, BRASS);
    f(w * 0.72, 1.05, d + 0.03, 0.02, 0.3, 0.03, BRASS);                                      // the door's pull
    f(w / 2, 2.2, 0.2, 0.025, 0.025, 0.4, BRASS);                                             // the arm
    f.post(w / 2, 2.16, 0.37, 0.3, 0.02, BRASS);                                              // rain head
    f(w / 2, 1.1, 0.012, 0.16, 0.16, 0.024, BRASS); f(w / 2, 1.1, 0.06, 0.03, 0.03, 0.08, BRASS);   // mixer
    f(0.03, 1.25, d * 0.5, 0.06, 0.34, 0.5, 0xb9b3a6);                                        // niche
    for (let i = 0; i < 3; i++) f.post(0.07, 1.2, d * 0.5 - 0.14 + i * 0.14, 0.06, 0.2, [0xe9e2d2, 0x3a5a4a, 0xb86a4a][i]);
    // tile both walls of it to the head
    f(w / 2, 1.1, 0.006, w, 2.2, 0.012, 0xe9e6de, { mat: "subway" });
    f(0.006, 1.1, d / 2, 0.012, 2.2, d, 0xe9e6de, { mat: "subway" });
  }
  /* A WALL-HUNG WC against the wall behind it: the pan, the seat, the flush plate. */
  function wc(B, x, z, yaw) {
    const f = AT(B, x, z, yaw);
    f(0, 0.6, 0.05, 0.5, 1.2, 0.1, 0xdad6cc);                                                 // the boxed cistern
    f(0, 1.05, 0.105, 0.24, 0.16, 0.012, CHROME);
    f(0, 0.32, 0.3, 0.36, 0.26, 0.4, 0xf6f5f1);
    f.post(0, 0.32, 0.5, 0.36, 0.26, 0xf6f5f1);
    f(0, 0.46, 0.34, 0.37, 0.02, 0.46, 0xfbfaf7);
    f(0.34, 0.75, 0.11, 0.14, 0.02, 0.05, CHROME); f.bar(0.34, 0.7, 0.16, 0.11, 0.1, 0xf6f3ea);   // paper
    f.solid(0.25, 0.3, 0.5, 0.3);
  }
  /* A TOWEL LADDER on the wall, two towels on it. */
  function towelRail(B, x, z, yaw, col) {
    const f = AT(B, x, z, yaw);
    for (const sx of [-1, 1]) f.post(sx * 0.26, 1.0, 0.05, 0.025, 1.3, CHROME);
    for (let i = 0; i < 6; i++) f.bar(0, 0.45 + i * 0.22, 0.05, 0.52, 0.02, CHROME);
    f(0, 1.36, 0.075, 0.44, 0.4, 0.04, col == null ? 0xe9e4d8 : col);
    f(0, 0.9, 0.075, 0.44, 0.3, 0.04, 0xb9c4c8);
  }

  /* THE KITCHEN'S TALL WALL: floor-to-ceiling units against the wall behind
     it. A pantry, a fridge and a freezer behind panelled doors with long
     pulls, a tower of two ovens and a warming drawer, a coffee niche. */
  function kitchenTall(B, x, z, yaw, len) {
    const f = AT(B, x, z, yaw), H = 2.4, col = 0x33373c, dz = 0.31;
    f(0, 0.05, 0.27, len, 0.1, 0.54, 0x1a1b1d);
    f(0, 0.1 + (H - 0.1) / 2, dz, len, H - 0.1, 0.62, col);
    f(0, H + 0.05, dz, len, 0.1, 0.62, 0x26292d);                                             // the bulkhead over
    const n = Math.max(4, Math.round(len / 0.75)), w = len / n;
    for (let i = 0; i < n; i++) {
      const dx = -len / 2 + (i + 0.5) * w;
      const oven = i === n - 2, niche = i === 1 && n >= 5;
      if (oven) {
        for (let k = 0; k < 2; k++) {
          f(dx, 0.95 + k * 0.62, 0.624, w - 0.06, 0.56, 0.01, 0x101112);
          f(dx, 0.98 + k * 0.62, 0.631, w - 0.2, 0.36, 0.004, 0x23282c);                      // the glass
          f.bar(dx, 1.19 + k * 0.62, 0.66, w - 0.16, 0.022, CHROME);
          f(dx, 1.205 + k * 0.62, 0.631, w - 0.3, 0.03, 0.003, 0x9fe6b8, { glow: true });
        }
        f(dx, 0.48, 0.624, w - 0.06, 0.24, 0.01, 0x3a3e43); f.bar(dx, 0.55, 0.65, w - 0.2, 0.02, CHROME);
        f(dx, 0.22, 0.624, w - 0.03, 0.22, 0.01, 0x3d4146);
      } else if (niche) {
        f(dx, 1.25, 0.55, w - 0.04, 0.5, 0.16, 0x16181a);                                     // the recess
        f(dx, 1.02, 0.45, w - 0.04, 0.03, 0.36, MARBLE);
        f(dx - 0.05, 1.19, 0.44, 0.24, 0.32, 0.3, 0xb9bec4);                                  // the coffee machine
        f(dx - 0.05, 1.12, 0.6, 0.1, 0.04, 0.03, 0x1a1a1a);
        f.post(dx + 0.17, 1.08, 0.5, 0.07, 0.09, 0xf4f1e8); f.post(dx + 0.17, 1.17, 0.5, 0.07, 0.09, 0xf4f1e8);
        f(dx, 0.55, 0.624, w - 0.03, 0.88, 0.01, 0x3d4146); f(dx, 1.95, 0.624, w - 0.03, 0.86, 0.01, 0x3d4146);
      } else {
        f(dx, 0.1 + (H - 0.1) / 2, 0.624, w - 0.03, H - 0.14, 0.01, 0x3d4146);
        f.post(dx + (i % 2 ? -1 : 1) * (w / 2 - 0.07), 1.25, 0.65, 0.022, 0.7, BRASS);         // long pull
      }
    }
    f.solid(len / 2, 0.32, H, 0.31);
  }
  /* THE ISLAND: a stone block with a waterfall end, drawers on the cook's
     side, a sink and tap, a flush hob, an overhang for stools. Long axis x;
     the cook stands on its -z side. */
  function kitchenIsland(B, x, z, yaw, len) {
    const f = AT(B, x, z, yaw), dp = 1.2;
    f(0, 0.05, -0.1, len - 0.16, 0.1, dp - 0.5, 0x1a1b1d);
    f(0, 0.5, -0.12, len - 0.1, 0.8, dp - 0.36, 0x33373c);
    const n = Math.round(len / 0.7);
    for (let i = 0; i < n; i++) {
      const dx = -len / 2 + 0.05 + (i + 0.5) * (len - 0.1) / n;
      for (let k = 0; k < 3; k++) {
        f(dx, 0.24 + k * 0.26, -0.545, (len - 0.1) / n - 0.016, 0.24, 0.01, 0x3d4146);
        f(dx, 0.33 + k * 0.26, -0.556, (len - 0.1) / n * 0.5, 0.012, 0.012, BRASS);
      }
    }
    f(0, 0.93, 0, len, 0.06, dp, MARBLE);                                                     // the top
    for (const sx of [-1, 1]) f(sx * (len / 2 - 0.03), 0.45, 0, 0.06, 0.9, dp, MARBLE);       // the waterfall ends
    // sink, tap, hob
    // The sink interior was hidden underneath the steel surround.
    const cx = -len*.24;
    f(cx, .966, -.2, .74, .012, .42, 0x9aa0a5);
    f(cx, .974, -.2, .65, .006, .33, 0x4a5056, { faces:4 });
    f.post(cx,.978,-.2,.07,.004,0x23272c);
    f.post(-len * 0.24, 1.14, -0.46, 0.03, 0.36, BRASS); f(-len * 0.24, 1.32, -0.36, 0.024, 0.024, 0.22, BRASS);
    f.post(-len * 0.24, 1.28, -0.26, 0.022, 0.08, BRASS);
    f(len * 0.2, 0.962, -0.18, 0.86, 0.006, 0.5, 0x0d0e10, { faces: 4 });
    for (const a of [[-0.24, -0.1, 0.2], [0.02, -0.1, 0.16], [0.26, -0.1, 0.2], [-0.12, 0.12, 0.14], [0.16, 0.12, 0.14]])
      f.post(len * 0.2 + a[0], 0.9665, -0.18 + a[1], a[2], 0.002, 0x3a3d42);
    // what is out on it
    f(-len * 0.02, 0.975, 0.22, 0.42, 0.03, 0.3, OAK);                                        // a board
    f.post(len * 0.36, 1.03, 0.25, 0.3, 0.14, 0xe8e4da, { taper: 0.5 });                      // a bowl of fruit
    for (const a of [[-0.05, 0.02, 0xd9a520], [0.06, -0.03, 0xc23b3b], [0.01, 0.07, 0x7fae3a]]) f(len * 0.36 + a[0], 1.1, 0.25 + a[1], 0.08, 0.08, 0.08, a[2], { shape: "oct" });
    f.solid(len / 2, dp / 2, 0.96);
  }
  /* A THREE-SHADE PENDANT RUN over an island: glass globes on brass rods. */
  function pendantRow(B, x, z, yaw, len, n) {
    const f = AT(B, x, z, yaw), top = B.ceil - B.fy;
    for (let i = 0; i < n; i++) {
      const dx = -len / 2 + (i + 0.5) * len / n;
      f.post(dx, top - 0.01, 0, 0.12, 0.02, BRASS);
      f.post(dx, top - 0.45, 0, 0.012, 0.88, BRASS);
      f(dx, top - 1.02, 0, 0.26, 0.26, 0.26, 0xfff1d0, { shape: "oct", glow: true });
      f.post(dx, top - 0.9, 0, 0.07, 0.05, BRASS);
      const p = f.P(dx, 0); B.lamp(p.x, p.z, f.fy + top - 1.1, { r: 3.6, i: 0.5 });
    }
  }
  /* THE BAR: a back-bar against the wall behind it (cabinets, a mirror, three
     glass shelves of bottles, lit) and a counter in front with a brass foot
     rail. The stools are the caller's. */
  function homeBar(B, x, z, yaw, len) {
    const f = AT(B, x, z, yaw);
    f(0, 0.46, 0.25, len, 0.92, 0.5, WALNUT);
    for (let i = 0; i < 4; i++) { const dx = -len / 2 + (i + 0.5) * len / 4; f(dx, 0.48, 0.505, len / 4 - 0.014, 0.8, 0.008, 0x57402c); f.post(dx + len / 8 - 0.06, 0.62, 0.52, 0.016, 0.2, BRASS); }
    f(0, 0.94, 0.26, len + 0.02, 0.04, 0.54, DARKM);
    f(0, 1.7, 0.015, len, 1.4, 0.03, 0x2a2420); f(0, 1.7, 0.032, len - 0.1, 1.3, 0.004, 0x9fb0b8);       // mirror back
    const BOT = [0x3f6a3a, 0x7a3a1a, 0xc9a23a, 0x26303a, 0xb8c4c8, 0x5a1a22];
    for (let r = 0; r < 3; r++) {
      const sy = 1.2 + r * 0.42;
      f(0, sy, 0.15, len - 0.08, 0.014, 0.22, 0xcfe3ea, { glass: true });
      f(0, sy - 0.012, 0.045, len - 0.1, 0.008, 0.012, 0xffe9bf, { glow: true });
      const nb = Math.floor((len - 0.3) / 0.13);
      for (let i = 0; i < nb; i++) {
        if (B.h(i + r * 31, 2, 0xBA7) < 0.14) continue;
        const dx = -len / 2 + 0.2 + i * 0.13, c = BOT[(i * 5 + r * 3) % BOT.length], bh = 0.2 + B.h(i, r, 0xBA8) * 0.08;
        // A 7 cm bottle needs no hidden bottom cap under the shelf.
        f.post(dx, sy + 0.008 + bh / 2, 0.15, 0.07, bh, c, {seg:7,faces:55});
        f.post(dx, sy + 0.008 + bh + 0.045, 0.15, 0.026, 0.09, c, {seg:6,faces:55});
      }
    }
    const p = f.P(0, 0.5); B.lamp(p.x, p.z, f.fy + 1.6, { r: 3.4, i: 0.4, color: 0xffe0b0 });
    f.solid(len / 2, 0.27, 2.4, 0.26);
    // the counter, 1.35 m in front
    f(0, 0.53, 1.6, len - 0.3, 1.06, 0.5, WALNUT);
    for (let i = 0; i < 5; i++) f(-len / 2 + 0.3 + i * (len - 0.6) / 4, 0.53, 1.853, 0.02, 0.96, 0.006, 0x3a2a1c);
    f(0, 1.09, 1.66, len - 0.1, 0.05, 0.72, DARKM);
    f.bar(0, 0.2, 1.93, len - 0.4, 0.04, BRASS);
    for (const sx of [-1, 1]) f(sx * (len / 2 - 0.4), 0.2, 1.89, 0.03, 0.03, 0.08, BRASS);
    for (const a of [[-0.5, 0], [0.4, 0.1]]) { f.post(a[0], 1.16, 1.6 + a[1], 0.07, 0.1, 0xdfe9ec, { taper: 0.7 }); }
    f.post(0, 1.2, 1.5, 0.09, 0.2, 0xc9cdd1);                                                 // a shaker
    { const q = f.P(0, 1.66); const sw = Math.abs(Math.sin(yaw)) > 0.7; B.solid(q.x - (sw ? 0.36 : len / 2 - 0.05), q.x + (sw ? 0.36 : len / 2 - 0.05), q.z - (sw ? len / 2 - 0.05 : 0.36), q.z + (sw ? len / 2 - 0.05 : 0.36), f.fy, f.fy + 1.12); }
  }
  /* A MEDIA WALL: a long low cabinet, a fire in a stone surround under the
     screen (the screen is the caller's), firewood in a niche. */
  function mediaWall(B, x, z, yaw, len) {
    const f = AT(B, x, z, yaw);
    f(0, 1.45, 0.06, len, 2.9, 0.12, 0x3b3a38);                                               // the stone chimney breast
    f(0, 0.25, 0.3, len + 1.6, 0.4, 0.5, WALNUT);                                             // the hearth cabinet
    f(0, 0.47, 0.31, len + 1.64, 0.04, 0.54, DARKM);
    f(0, 0.28, 0.124, 1.5, 0.3, 0.02, 0x0c0c0c);                                              // the fire's opening is in the cabinet face
    f(0, 0.78, 0.13, 1.7, 0.42, 0.03, 0x0d0d0e);                                              // a linear fire in the breast
    f(0, 0.66, 0.15, 1.5, 0.06, 0.04, 0x2a2a2a);
    for (let i = 0; i < 9; i++) f(-0.64 + i * 0.16, 0.72 + (i % 3) * 0.02, 0.15, 0.09, 0.1 + (i % 2) * 0.05, 0.02, i % 2 ? 0xff9a3a : 0xffc24a, { glow: true });
    { const p = f.P(0, 0.8); B.lamp(p.x, p.z, f.fy + 0.8, { r: 3.0, i: 0.35, color: 0xffa860 }); }
    for (const sx of [-1, 1]) {                                                               // log niches in the cabinet ends
      f(sx * (len / 2 + 0.45), 0.25, 0.552, 0.6, 0.3, 0.006, 0x16110d);
      for (let i = 0; i < 6; i++) f.disc(sx * (len / 2 + 0.45) - 0.2 + (i % 3) * 0.2, 0.18 + ((i / 3) | 0) * 0.13, 0.5, 0.12, 0.1, 0x9a7650);
    }
    f.solid(len / 2 + 0.8, 0.28, 0.5, 0.3);
  }
  // a row of books on a shelf board at (lx, y, lz), `len` along x
  function books(f, B, lx, y, lz, len, salt) {
    const C = [0x7a2e2e, 0x2e4a7a, 0xc8b88a, 0x2f5a44, 0x3a3a3a, 0xa8642a, 0x5a3a6a, 0xd8d2c0];
    let x = lx - len / 2;
    for (let i = 0; i < 60 && x < lx + len / 2 - 0.05; i++) {
      const h1 = B.h(i * 1.3 + salt, 2, 0xB001), h2 = B.h(i * 0.7 + salt, 4, 0xB002);
      const w = 0.025 + h1 * 0.035, h = 0.2 + h2 * 0.1;
      if (h1 > 0.9) { x += 0.12; continue; }                                                  // a gap, a leaning end
      f(x + w / 2, y + h / 2, lz, w, h, 0.17, C[(i * 3 + (salt | 0)) % C.length]);
      x += w + 0.003;
    }
  }
  /* A LIBRARY WALL: full-height shelving with books on every board. */
  function bookWall(B, x, z, yaw, len) {
    const f = AT(B, x, z, yaw), H = 2.5, n = Math.max(2, Math.round(len / 1.0));
    f(0, H / 2, 0.012, len, H, 0.024, 0x3a2b1e);
    for (let i = 0; i <= n; i++) f(-len / 2 + i * len / n, H / 2, 0.16, 0.04, H, 0.3, WALNUT);
    f(0, 0.06, 0.16, len, 0.12, 0.3, WALNUT); f(0, H, 0.17, len + 0.06, 0.06, 0.34, WALNUT);
    for (let r = 1; r <= 5; r++) {
      const sy = 0.12 + r * 0.4 - 0.4 + 0.4;
      f(0, sy - 0.39, 0.16, len - 0.04, 0.03, 0.28, WALNUT);
      for (let i = 0; i < n; i++) books(f, B, -len / 2 + (i + 0.5) * len / n, sy - 0.375, 0.15, len / n - 0.1, r * 7 + i * 13);
    }
    f.solid(len / 2, 0.17, H, 0.16);
  }
  /* A DRESSING ISLAND: a chest of drawers you walk round, a stone top, a tray. */
  function dressIsland(B, x, z, yaw, len) {
    const f = AT(B, x, z, yaw);
    f(0, 0.04, 0, len - 0.1, 0.08, 0.7, 0x1a1b1d);
    f(0, 0.5, 0, len, 0.84, 0.8, 0xd9d2c4);
    for (const sz of [-1, 1]) for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) {
      f(-len / 2 + (i + 0.5) * len / 3, 0.22 + k * 0.27, sz * 0.403, len / 3 - 0.014, 0.25, 0.008, 0xe6e0d4);
      f(-len / 2 + (i + 0.5) * len / 3, 0.3 + k * 0.27, sz * 0.412, 0.14, 0.012, 0.012, BRASS);
    }
    f(0, 0.94, 0, len + 0.04, 0.04, 0.84, MARBLE);
    f(-len * 0.2, 0.975, 0, 0.4, 0.03, 0.26, 0x3a2b1e);                                        // a tray: watch, cologne
    f.post(-len * 0.25, 1.03, 0.04, 0.06, 0.1, 0xd8c890); f.post(-len * 0.15, 1.0, -0.05, 0.05, 0.02, BRASS);
    f(len * 0.25, 1.0, 0, 0.3, 0.08, 0.22, 0x2a2420);                                          // folded knitwear
    f.solid(len / 2, 0.42, 0.96);
  }
  /* OPEN WARDROBE BAYS: a carcass with a hanging rail of clothes over a
     shelf of shoes, a lit head. Against the wall behind it. */
  function wardrobeBays(B, x, z, yaw, len) {
    const f = AT(B, x, z, yaw), H = 2.4, n = Math.max(2, Math.round(len / 1.1));
    f(0, H / 2, 0.012, len, H, 0.024, 0xcfc7b8);
    for (let i = 0; i <= n; i++) f(-len / 2 + i * len / n, H / 2, 0.3, 0.03, H, 0.58, 0xd9d2c4);
    f(0, 0.06, 0.3, len, 0.12, 0.58, 0xd9d2c4); f(0, H, 0.3, len + 0.04, 0.05, 0.6, 0xd9d2c4);
    const CL = [0x23262b, 0x3b4636, 0x7a6a50, 0x2c3440, 0xe6e0d4, 0x5a2e2e, 0x4a5a6b, 0x8a8076];
    for (let i = 0; i < n; i++) {
      const cx = -len / 2 + (i + 0.5) * len / n, w = len / n - 0.06;
      f.bar(cx, 1.95, 0.3, w, 0.03, BRASS);
      const k = Math.floor(w / 0.1);
      for (let q = 0; q < k; q++) {
        if (B.h(i * 9 + q, 3, 0xC107) < 0.18) continue;
        const hh = 0.7 + B.h(q, i, 0xC108) * 0.45;
        f(cx - w / 2 + 0.06 + q * 0.1, 1.92 - hh / 2, 0.3, 0.05, hh, 0.44, CL[(q + i * 3) % CL.length]);
      }
      f(cx, 0.5, 0.3, w, 0.024, 0.5, 0xd9d2c4); f(cx, 0.28, 0.3, w, 0.024, 0.5, 0xd9d2c4);
      for (let q = 0; q < Math.floor(w / 0.26); q++) for (let r = 0; r < 2; r++)
        f(cx - w / 2 + 0.15 + q * 0.26, (r ? 0.56 : 0.34), 0.34, 0.2, 0.09, 0.28, [0x1a1a1a, 0x6a4a2a, 0xe9e4d8, 0x2a3a5a][(q + r + i) % 4]);
      f(cx, H - 0.06, 0.5, w - 0.1, 0.012, 0.03, 0xfff0d0, { glow: true });
    }
    f.solid(len / 2, 0.3, H, 0.3);
  }
  /* A CONSOLE TABLE against a wall: two legs frames, a stone top, a lamp, a bowl. */
  function console_(B, x, z, yaw, len) {
    const f = AT(B, x, z, yaw);
    for (const sx of [-1, 1]) { f(sx * (len / 2 - 0.06), 0.4, 0.2, 0.04, 0.8, 0.04, BRASS); f(sx * (len / 2 - 0.06), 0.4, 0.04, 0.04, 0.8, 0.04, BRASS); f(sx * (len / 2 - 0.06), 0.06, 0.12, 0.04, 0.04, 0.2, BRASS); }
    f(0, 0.83, 0.13, len, 0.05, 0.36, DARKM);
    f.post(len * 0.3, 0.89, 0.13, 0.26, 0.07, 0xe8e4da, { taper: 0.5 });
    if (CBZ.fitoutProps && CBZ.fitoutProps.tableLamp) { const p = f.P(-len * 0.3, 0.13); CBZ.fitoutProps.tableLamp(B, p.x, p.z, f.fy + 0.855, { r: 3.0 }); }
    f.solid(len / 2, 0.18, 0.86, 0.13);
  }
  // a tall wall mirror in a brass frame
  function mirror(B, x, z, yaw, w, h, yc) {
    const f = AT(B, x, z, yaw);
    f(0, yc, 0.014, w, h, 0.028, BRASS); f(0, yc, 0.03, w - 0.08, h - 0.08, 0.004, 0xaebbc2);
  }
  // a round rug: a disc and its border
  function roundRug(B, x, z, dia, col) {
    B.box(x, B.fy + 0.005, z, dia, 0.01, dia, 0x2a2622, { shape: "cyl", seg: 28, faces: 4 });
    B.box(x, B.fy + 0.008, z, dia - 0.3, 0.01, dia - 0.3, col, { shape: "cyl", seg: 28, faces: 4 });
  }
  // a sculpture on a plinth
  function plinth(B, x, z) {
    const f = AT(B, x, z, 0);
    f(0, 0.5, 0, 0.42, 1.0, 0.42, 0xd9d5cb);
    f.post(0, 1.22, 0, 0.14, 0.44, 0x2a2622, { taper: 1.7 }); f(0, 1.56, 0, 0.26, 0.26, 0.26, BRASS, { shape: "oct" });
    f.solid(0.22, 0.22, 1.0);
  }

  /* ========================================================================
     THE FIT-OUT
     ======================================================================== */
  CBZ.fitoutPlan && CBZ.fitoutPlan("penthouse", function (B) {
    const P = (B.info && B.info.pent) || null;
    if (!P || !CBZ.homeProps) return;
    const F = P.F, fy = B.fy, R = P.rooms, K = CBZ.fitoutProps || {}, HP = CBZ.homeProps;
    const rr = function (name) { return R[name] ? roomRect(P, R[name]) : null; };
    const U = function (u, v) { return F.pt(u, v); };
    const Y = F.yaw;
    const furn = function (name, u, v, du, dv, o) { const p = U(u, v); return B.furn(name, p.x, p.z, Y(du, dv), o || null); };
    const plant = function (u, v, big, s) { if (K.plant) { const p = U(u, v); K.plant(B, p.x, p.z, fy, big !== false, s || 1); } };
    const rug = function (u, v, lu, lv, col) { const p = U(u, v); B.box(p.x, fy + 0.006, p.z, F.uAlongX ? lu : lv, 0.012, F.uAlongX ? lv : lu, col, { faces: 4, mat: "rug" }); };
    const art = function (u, v, du, dv, w, h, s) { const p = U(u, v); if (K.picture) K.picture(K.pen(B, p.x, p.z, Y(du, dv)), 0, 1.6, w, h, { cell: (w > h ? ["sea", "peaks", "blocks", "strokes"] : ["strokes", "fern", "blocks"])[(s | 0) % (w > h ? 4 : 3)], frame: "thin" }); };
    const lite = function (u, v, name, o) { const p = U(u, v); B.light(p.x, p.z, Object.assign({ rect: rr(name) }, o || {})); };
    // a prop facing (du, dv): is its own +x toward +u (or, facing along u, toward +v)?
    const hand = function (du, dv) {
      const fx = F.ux * du + F.vx * dv, fz = F.uz * du + F.vz * dv;           // its front, world
      const rx = fz, rz = -fx;                                                  // its right, world
      return dv ? (rx * F.ux + rz * F.uz > 0 ? 1 : -1) : (rx * F.vx + rz * F.vz > 0 ? 1 : -1);
    };
    // a bedside table at (u, v), its drawer facing (du, dv), a lamp on it
    const bedside = function (u, v, du, dv, name) {
      const q = U(u, v), f = HP.at(B, q.x, q.z, Y(du, dv));
      f(0, 0.28, 0, 0.56, 0.4, 0.42, WALNUT); f(0, 0.5, 0, 0.6, 0.03, 0.46, DARKM); f(0, 0.3, 0.214, 0.5, 0.14, 0.008, 0x57402c); f(0, 0.3, 0.224, 0.12, 0.012, 0.012, BRASS);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) f(sx * 0.24, 0.04, sz * 0.17, 0.03, 0.08, 0.03, BRASS);
      if (K.tableLamp) K.tableLamp(B, q.x, q.z, fy + 0.515, { rect: rr(name) });
    };
    // paint: every partition face, by the room it faces
    const PAINT = { foyer: 0xe9e3d6, cloak: 0xdfe3df, study: 0x3f4a44, gallery: 0xefeae0, games: 0x2f3a36, guestBath: 0xe6e8e6,
      guest: 0xe4ddd0, dressing: 0xe9e2d4, bath: 0xe8e6e0, master: 0xe6dfd2, kitchen: 0xeeeae2, great: 0xeeeae2,
      hall: 0xefeae0, stairHall: 0xe9e3d6 };
    const FLOOR = { foyer: ["marble", 0xffffff], cloak: ["tile", 0xe8e4dc], study: ["parquet", 0xffffff], gallery: ["parquet", 0xffffff],
      games: ["wood", 0xc9b8a0], guestBath: ["tile", 0xf0eeea], guest: ["parquet", 0xf2ead8], dressing: ["parquet", 0xf2ead8],
      bath: ["marble", 0xf4f2ee], master: ["parquet", 0xf2ead8], kitchen: ["marble", 0xeceae4], great: ["parquet", 0xffffff],
      hall: ["parquet", 0xffffff], stairHall: ["marble", 0xffffff] };
    // the cab's own floor stays the lift's
    const holes = B.holes();
    for (const name in R) {
      const q = rr(name); if (!q) continue;
      // (the kitchen and the great room are one room: the great room's rect stops at the gallery line)
      B.plane(q.x0, q.z0, q.x1, q.z1, fy, FLOOR[name][0], FLOOR[name][1], { cell: 1.2, holes: holes });
      B.plane(q.x0, q.z0, q.x1, q.z1, B.ceil - 0.01, "plaster", 0xf6f4ef, { down: true, cell: 1.4, holes: B.holes("ceil") });
    }
    // where two rooms meet with no wall between them, and under every doorway,
    // the floor and the ceiling carry across (each room's own stop at the wall line)
    const seam = function (ua, ub, va, vb, mat, tint, lid) {
      const q = F.rect(ua, ub, va, vb);
      B.plane(q.x0, q.z0, q.x1, q.z1, fy, mat, tint, { cell: 1.2 });
      if (lid) B.plane(q.x0, q.z0, q.x1, q.z1, B.ceil - 0.01, "plaster", 0xf6f4ef, { down: true, cell: 1.4 });
    };
    seam(P.uG - PW / 2, F.u1, P.v2 - PW / 2, P.v2 + PW / 2, "parquet", 0xffffff, true);        // kitchen | great room (and the hall)
    seam(P.uS - PW / 2, P.uS + PW / 2, P.v1 + PW / 2, P.v2 - PW / 2, "parquet", 0xffffff, true);   // gallery | kitchen
    if (P.hall) seam(P.uG + PW / 2, P.hall.uH - PW / 2, P.hall.vL - PW / 2, P.hall.vL + PW / 2, "parquet", 0xffffff, true);   // hall | stair hall
    for (let i = 0; i < P.walls.length; i++) {
      const w = P.walls[i];
      for (const d of w.doors) {
        if (w.on === "v") seam(d.c - d.w / 2, d.c + d.w / 2, w.at - PW / 2, w.at + PW / 2, "wood", 0xb9a58a, false);
        else seam(w.at - PW / 2, w.at + PW / 2, d.c - d.w / 2, d.c + d.w / 2, "wood", 0xb9a58a, false);
      }
    }
    for (let i = 0; i < P.walls.length; i++) {
      const w = P.walls[i];
      for (const sd of [-1, 1]) {
        // each room on this side of the wall paints the stretch it touches
        for (const name in R) {
          const q = R[name]; if (!q) continue;
          const lo = w.on === "v" ? q[0] : q[2], hi = w.on === "v" ? q[1] : q[3];
          const edge = w.on === "v" ? (sd > 0 ? q[2] : q[3]) : (sd > 0 ? q[0] : q[1]);
          if (Math.abs(edge - w.at) > 0.02) continue;
          const s0 = Math.max(w.a - PW / 2, lo), s1 = Math.min(w.b + PW / 2, hi);
          if (s1 - s0 < 0.2) continue;
          const a = w.on === "v" ? U(s0, w.at + sd * PW / 2) : U(w.at + sd * PW / 2, s0), e = w.on === "v" ? U(s1, w.at + sd * PW / 2) : U(w.at + sd * PW / 2, s1);
          const ax = Math.abs(a.x - e.x) > Math.abs(a.z - e.z);
          const nrm = w.on === "v" ? { x: F.vx * sd, z: F.vz * sd } : { x: F.ux * sd, z: F.uz * sd };
          const gaps = w.doors.filter(function (d) { return d.c > s0 && d.c < s1; })
            .map(function (d) { const p = w.on === "v" ? U(d.c, w.at) : U(w.at, d.c); return { c: ax ? p.x : p.z, w: d.w + 0.02, h: d.front ? 2.3 : DOOR_H + 0.06 }; })
            .sort(function (p, q2) { return p.c - q2.c; });
          B.skin(ax ? "x" : "z", ax ? a.z : a.x, ax ? a.x : a.z, ax ? e.x : e.z, ax ? Math.round(nrm.z) : Math.round(nrm.x), { tint: PAINT[name], gaps: gaps });
        }
      }
      // a painted casing round every room doorway
      for (const d of w.doors) {
        if (d.front) continue;
        for (const sd of [-1, 1]) {
          const off = PW / 2 + 0.012;
          for (const e of [-1, 1]) { const p = w.on === "v" ? U(d.c + e * (d.w / 2 + 0.04), w.at + sd * off) : U(w.at + sd * off, d.c + e * (d.w / 2 + 0.04)); B.box(p.x, B.y0 + (DOOR_H + 0.1) / 2, p.z, 0.09, DOOR_H + 0.1, 0.09, 0xf4f1ea); }
          const p = w.on === "v" ? U(d.c, w.at + sd * off) : U(w.at + sd * off, d.c);
          const ax = w.on === "v" ? F.uAlongX : !F.uAlongX;
          B.box(p.x, B.y0 + DOOR_H + 0.1, p.z, ax ? d.w + 0.17 : 0.03, 0.09, ax ? 0.03 : d.w + 0.17, 0xf4f1ea);
        }
      }
    }

    const u0 = F.u0, u1 = F.u1, V = F.V, v1 = P.v1, v2 = P.v2, uG = P.uG, uS = P.uS, uM = P.uM, vB = P.vB, fo = P.fo;

    // ---- FOYER: off the lift. A round rug, a console and mirror, the way in ahead
    { const p = U(0, 3.9); roundRug(B, p.x, p.z, 2.6, 0x7a6a5a);
      const c = U(fo - PW / 2, 3.6); console_(B, c.x, c.z, Y(-1, 0), 1.5); mirror(B, c.x, c.z, Y(-1, 0), 1.0, 1.3, 1.7);
      plant(fo - 0.5, 0.6, true, 2); plant(-(R.cloak ? fo : -u0) + 0.5, 0.6, true, 3);
      lite(0, 3.9, "foyer", { kind: "pendant", drop: 0.5, r: 5.5, i: 0.7 });
      if (R.cloak) art(-fo + PW / 2, 3.05, 1, 0, 0.8, 1.0, 2); }
    // ---- CLOAKROOM: coats on a rail by the door, a WC and a basin behind
    if (R.cloak) {
      const cu = (u0 - fo) / 2;
      { const p = U(-fo - PW / 2, 1.3); wc(B, p.x, p.z, Y(-1, 0)); }
      { const p = U(-fo - PW / 2, 2.7); vanityRun(B, p.x, p.z, Y(-1, 0), 0.9, 1); }
      { const p = U(cu, v1 - PW / 2 - 0.02); const f = HP.at(B, p.x, p.z, Y(0, -1));
        f.bar(0, 1.8, 0.3, -u0 - fo - 0.5, 0.03, BRASS);
        const CO = [0x2c3440, 0x4a3b2c, 0x7a6a50, 0x23262b, 0x5a2e2e];
        for (let i = 0; i < 5; i++) f(-0.7 + i * 0.32, 1.25, 0.3, 0.07, 1.05, 0.46, CO[i]); }
      lite(cu, 2.6, "cloak", { kind: "can", r: 4, i: 0.6 });
    }
    // ---- GALLERY: a runner, pictures both sides, a sculpture at the glass end
    { rug((u0 + uS) / 2 + 0.5, (v1 + v2) / 2, uS - u0 - 3, 1.0, 0x5a3f38);
      for (let i = 0; i < 4; i++) { const uu = u0 + 1.6 + i * 2.1; if (Math.abs(uu) < 1.4 || Math.abs(uu - (uM - 2.2)) < 0.9) continue; art(uu, v2 - PW / 2, 0, -1, 0.9, 1.1, i + 1); }
      art(-2.0, v1 + PW / 2, 0, 1, 1.2, 0.8, 6); art(2.2, v1 + PW / 2, 0, 1, 1.2, 0.8, 7);
      { const p = U(u0 + 0.6, (v1 + v2) / 2); plinth(B, p.x, p.z); }
      const n = Math.max(3, Math.round((uS - u0) / 3.2));
      for (let i = 0; i < n; i++) lite(u0 + (i + 0.5) * (uS - u0) / n, (v1 + v2) / 2, "gallery", { kind: "can", r: 4.2, i: 0.55 }); }
    // ---- STUDY: the desk with its back to the glass, books on the foyer wall
    { const su = (fo + uS) / 2;
      rug(su, 2.6, 3.6, 2.8, 0x6a3a34);
      furn("bossDesk", su, 2.2, 0, 1, null);
      { const p = U(fo + PW / 2, 2.6); bookWall(B, p.x, p.z, Y(1, 0), Math.min(4.2, v1 - 1.2)); }
      { const p = U(uS - PW / 2 - 0.5, 4.3); B.furn("armchair", p.x, p.z, Y(-1, -0.5)); }
      { const p = U(uS - PW / 2 - 0.45, 3.2); B.furn("lamp", p.x, p.z, 0); }
      art(uS - PW / 2, 2.0, -1, 0, 1.2, 0.9, 3);
      lite(su, 2.4, "study", { kind: "pendant", drop: 0.5, r: 5.5, i: 0.6 }); }
    // ---- GAMES ROOM: the pool table under its light, the cues on the wall
    { const gu = (uM + uG) / 2, gv = (v2 + P.vG1) / 2 + 0.3;
      const p = U(gu, gv); poolTable(B, p.x, p.z, Y(0, 1) + PI / 2);
      barLight(B, p.x, p.z, Y(0, 1) + PI / 2, 1.9);
      { const q = U(uM + PW / 2, gv + 1.0); cueRack(B, q.x, q.z, Y(1, 0)); }
      { const q = U(uG - PW / 2, gv - 0.4); art(uG - PW / 2, gv - 0.4, -1, 0, 1.3, 0.9, 4); }
      // two high stools and a ledge on the far wall to put a drink on
      { const q = U(gu, P.vG1 - PW / 2 - 0.16); const f = HP.at(B, q.x, q.z, Y(0, -1)); f(0, 1.05, 0, 2.2, 0.05, 0.32, WALNUT); for (const sx of [-1, 1]) f(sx * 0.9, 0.9, -0.06, 0.04, 0.26, 0.2, BRASS);
        for (const sx of [-1, 1]) { const s = U(gu + sx * 0.6, P.vG1 - 0.75); B.furn("stool", s.x, s.z, Y(0, 1)); } }
      lite(gu, v2 + 0.9, "games", { kind: "can", r: 3.6, i: 0.4 }); }
    // ---- DRESSING ROOM: wardrobes down the long wall, an island to lay out on
    { const d0 = uM - 4.4, dv = (v2 + vB) / 2;
      { const p = U(uM - PW / 2, dv + 0.3); wardrobeBays(B, p.x, p.z, Y(-1, 0), vB - v2 - 1.6); }
      { const p = U((d0 + uM) / 2 - 0.5, dv + 0.4); dressIsland(B, p.x, p.z, Y(0, 1) + PI / 2, 2.0); }
      { const p = U(d0 + PW / 2, v2 + 1.6); mirror(B, p.x, p.z, Y(1, 0), 0.8, 1.9, 1.1); }
      for (const e of [-1, 1]) lite((d0 + uM) / 2 - 0.3, dv + e * 2.2, "dressing", { kind: "can", r: 4, i: 0.55 }); }
    // ---- MASTER BATHROOM: the bath at the glass, two basins, a shower, the WC
    { const b1 = uM - 4.4, bv = (v2 + vB) / 2;
      { const p = U(u0 + 1.3, bv + 1.4); bathtub(B, p.x, p.z, Y(0, 1) + PI / 2); }
      { const p = U(b1 - PW / 2, bv - 2.0); vanityRun(B, p.x, p.z, Y(-1, 0), 2.4, 2); }
      { const p = U(b1 - PW / 2, vB - PW / 2); showerCorner(B, p.x, p.z, Y(0, -1), 1.6, 1.3, -hand(0, -1)); }
      { const p = U((u0 + b1) / 2 - 0.2, v2 + PW / 2); wc(B, p.x, p.z, Y(0, 1)); }
      { const p = U((u0 + b1) / 2 + 1.1, v2 + PW / 2); towelRail(B, p.x, p.z, Y(0, 1)); }
      rug(u0 + 2.5, bv + 1.4, 0.7, 1.4, 0xd9d2c4);
      plant(u0 + 0.5, vB - 0.6, true, 5);
      for (const e of [-1, 1]) lite((u0 + b1) / 2, bv + e * 2.0, "bath", { kind: "can", r: 4.2, i: 0.6 }); }
    // ---- MASTER BEDROOM: the bed looks at the glass corner; chairs in the corner
    { const bu = P.bed.u, bv = P.bed.v;
      rug(bu, bv + 1.2, 4.2, 3.6, 0x8a8076);
      for (const e of [-1, 1]) bedside(bu + e * (P.bed.wide / 2 + 0.38), vB + PW / 2 + 0.3, 0, 1, "master");
      { const q = U(bu, bv + P.bed.len / 2 + 0.45); B.furn("bench", q.x, q.z, Y(0, 1), { len: 1.7, back: false, loose: false }); }
      // the corner by the glass: two armchairs and a table
      { const cu = u0 + 2.2, cv = V - 2.3; const q = U(cu, cv); roundRug(B, q.x, q.z, 2.8, 0xb9ad9c);
        const a = U(cu - 0.75, cv + 0.2), c = U(cu + 0.75, cv + 0.2);
        B.furn("armchair", a.x, a.z, Y(1, -0.3)); B.furn("armchair", c.x, c.z, Y(-1, -0.3));
        B.furn("coffee", q.x, q.z + 0.0, Y(0, 1), { len: 0.7, deep: 0.7 }); }
      // a low chest and the screen on the games-room wall
      { const q = U(uM - PW / 2 - 0.26, bv + 1.6); B.furn("credenza", q.x, q.z, Y(-1, 0), { len: 2.2 });
        if (B.tv) B.tv(U(uM - PW / 2, bv + 1.6).x, U(uM - PW / 2, bv + 1.6).z, Y(-1, 0), { w: 1.5, mount: "wall", atWall: true, y: fy + 1.55 }); }
      plant(u0 + 0.6, vB + 0.9, true, 7);
      art(bu, vB + PW / 2, 0, 1, 1.6, 0.7, 5);
      lite(bu, bv + 1.5, "master", { kind: "pendant", drop: 0.45, r: 6, i: 0.55 });
      lite(u0 + 2.2, V - 2.3, "master", { kind: "can", r: 4, i: 0.4 }); }
    // ---- GUEST BATHROOM
    { const gv = (P.vG1 + P.vG2) / 2;
      { const p = U(uG - PW / 2, P.vG1 + PW / 2); showerCorner(B, p.x, p.z, Y(0, 1), 1.2, 1.5, -hand(0, 1)); }
      { const p = U(uM + 2.9, P.vG1 + PW / 2); vanityRun(B, p.x, p.z, Y(0, 1), 1.3, 1); }
      { const p = U(uM + PW / 2, gv + 0.5); wc(B, p.x, p.z, Y(1, 0)); }
      { const p = U(uM + 4.1, P.vG1 + PW / 2); towelRail(B, p.x, p.z, Y(0, 1), 0xd8c9b0); }
      lite((uM + uG) / 2, gv, "guestBath", { kind: "can", r: 4.5, i: 0.65 }); }
    // ---- GUEST ROOM: bed on the master wall, a wardrobe, a desk at the glass
    { const gu = (uM + uG) / 2, g0 = P.vG2, gv = (g0 + V) / 2 + 0.6;
      { const q = U(uM + PW / 2 + 1.18, gv); B.furn("bed", q.x, q.z, Y(-1, 0), { len: 2.1, wide: 1.6, tone: { linen: 0xf1eee6, duvet: 0x7d8a72, frame: OAK } }); }
      for (const e of [-1, 1]) bedside(uM + PW / 2 + 0.3, gv + e * 1.15, 1, 0, "guest");
      rug(uM + 2.4, gv, 2.6, 3.0, 0x9a8a6a);
      { const q = U(uG - PW / 2 - 0.31, V - 2.2); B.furn("wardrobe", q.x, q.z, Y(-1, 0), { len: 1.8, h: 2.2 }); }
      { const q = U(gu + 0.6, V - 0.55); B.furn("desk", q.x, q.z, Y(0, 1), { len: 1.3, deep: 0.6 }); }
      art(uM + PW / 2, gv, 1, 0, 1.2, 0.6, 2);
      lite(gu, gv, "guest", { kind: "dome", r: 5.5, i: 0.6 }); }
    // ---- KITCHEN: the tall wall on the study side, the island, stools, breakfast at the glass
    { const kv = v1 / 2 + 0.1, ku = uS + PW / 2;
      { const p = U(ku, kv); kitchenTall(B, p.x, p.z, Y(1, 0), v1 - 0.6); }
      const iu = uS + 2.6;
      { const p = U(iu, kv); kitchenIsland(B, p.x, p.z, Y(1, 0), 3.6); pendantRow(B, p.x, p.z, Y(1, 0), 3.0, 3); }
      for (let i = -1; i <= 1; i++) { const s = U(iu + 0.95, kv + i * 0.9); B.furn("stool", s.x, s.z, Y(-1, 0)); }
      // breakfast: a round table by the glass
      { const bu2 = Math.min(u1 - 2.6, uS + 8.2), q = U(bu2, 2.6); roundRug(B, q.x, q.z, 3.0, 0x9aa892);
        B.furn("table", q.x, q.z, Y(1, 0), { len: 1.2, deep: 1.2, seats: 4 });
        lite(bu2, 2.6, "kitchen", { kind: "pendant", drop: 0.7, r: 4.5, i: 0.55 }); }
      for (const e of [0.3, 0.7]) lite(uS + (u1 - uS) * e, kv, "kitchen", { kind: "can", r: 5, i: 0.5 }); }
    // ---- GREAT ROOM (with a stair hall it runs from the hall's wall `ga` to
    //      the stair hall's wall `gb`; without one, from the suite to the far glass)
    const HL = P.hall, ga = HL ? HL.uH : uG, gb = HL ? HL.vL : V;
    { const gW = u1 - ga;
      // dining: a table for ten, the sideboard on the wall behind it
      { const du = ga + gW * 0.52, dv = v2 + 2.9;
        rug(du, dv, 5.2, 3.4, 0x5a4a44);
        furn("table", du, dv, 0, 1, { len: 3.4, deep: 1.15, seats: 10 });
        { const p = U(du, dv); pendantRow(B, p.x, p.z, Y(0, 1), 2.4, 3); }
        { const q = U(ga + PW / 2 + 0.26, v2 + 2.2); B.furn("credenza", q.x, q.z, Y(1, 0), { len: 2.4 }); art(ga + PW / 2, v2 + 2.2, 1, 0, 1.6, 0.9, 1); } }
      // the bar on the same wall, three stools at its counter
      { const bv = Math.min(P.vG1 - 0.2, v2 + 6.4);
        const p = U(ga + PW / 2, bv); homeBar(B, p.x, p.z, Y(1, 0), 2.8);
        for (let i = -1; i <= 1; i++) { const s = U(ga + PW / 2 + 2.45, bv + i * 0.8); B.furn("stool", s.x, s.z, Y(-1, 0)); } }
      // living: a media wall on that wall, sofas round a table, facing it
      { const lv = Math.min(gb - 3.6, P.vG2 + 5.2), lu = ga + PW / 2;
        const p = U(lu, lv); mediaWall(B, p.x, p.z, Y(1, 0), 3.2);
        if (B.tv) B.tv(U(lu + 0.12, lv).x, U(lu + 0.12, lv).z, Y(1, 0), { w: 2.1, mount: "wall", atWall: true, y: fy + 1.75 });
        rug(lu + 3.9, lv, 5.0, 5.4, 0x8a8076);
        furn("sofa", lu + 5.6, lv, -1, 0, { len: 3.2, tone: { cloth: 0x6b6f76 } });
        furn("sofa", lu + 3.7, lv - 2.35, 0, 1, { len: 2.4, tone: { cloth: 0x6b6f76 } });
        furn("sofa", lu + 3.7, lv + 2.35, 0, -1, { len: 2.4, tone: { cloth: 0x6b6f76 } });
        furn("coffee", lu + 3.7, lv, 0, 1, { len: 1.5, deep: 1.0 });
        { const q = U(lu + 5.9, lv - 2.3); B.furn("lamp", q.x, q.z, 0); }
        plant(lu + 0.5, lv + 3.0, true, 8); plant(u1 - 0.7, gb - 0.7, true, 9);
        lite(lu + 3.7, lv, "great", { kind: "can", r: 6, i: 0.5 }); }
      // the piano by the glass past the dining table (between it and the sofas when the room is shorter)
      { const pu = u1 - 2.6, pv = HL ? v2 + 6.4 : Math.min(V - 9.5, v2 + 8.4); const p = U(pu, pv); roundRug(B, p.x, p.z, HL ? 3.6 : 4.2, 0x3a2f3a); grandPiano(B, p.x, p.z, Y(-1, 0.25)); lite(pu, pv, "great", { kind: "can", r: 5, i: 0.45 }); }
      // reading chairs at the far glass (the far corner is the stair's when there is a stair hall)
      if (!HL) { const q = U(u1 - 2.4, V - 2.4); const a = U(u1 - 3.2, V - 2.0), c = U(u1 - 1.8, V - 3.2);
        B.furn("armchair", a.x, a.z, Y(1, 0.4)); B.furn("armchair", c.x, c.z, Y(-0.3, 1)); B.furn("coffee", q.x, q.z, Y(1, 1), { len: 0.6, deep: 0.6 }); }
      for (const e of [[0.3, 0.2], [0.75, 0.2], [0.3, 0.8], [0.75, 0.8], [0.52, 0.5]]) lite(ga + gW * e[0], v2 + (gb - v2) * e[1], "great", { kind: "can", r: 6, i: 0.42 }); }
    // ---- THE HALL AND THE STAIR HALL: a runner and pictures down the hall;
    //      at its end a console and mirror, a bench, a plant, and the fire
    //      door's lit sign over the stair's door. The landing stays clear.
    if (HL) {
      const hu = (uG + HL.uH) / 2, hL = HL.vL - v2;
      rug(hu, (v2 + HL.vL) / 2, 1.0, Math.max(2, hL - 2.2), 0x5a3f38);
      for (let i = 0; i < 4; i++) {
        const vv = v2 + 2.0 + i * (hL - 3.0) / 3;
        if (Math.abs(vv - (P.vG2 + 0.9)) < 1.3) continue;                       // the guest room's door
        art(uG + PW / 2, vv, 1, 0, 0.8, 1.0, i + 2);
      }
      const n = Math.max(2, Math.round(hL / 3.4));
      for (let i = 0; i < n; i++) lite(hu, v2 + (i + 0.5) * hL / n, "hall", { kind: "can", r: 3.6, i: 0.5 });
      const sv = (HL.vL + V) / 2;
      { const c = U(uG + PW / 2, sv); console_(B, c.x, c.z, Y(1, 0), 1.6); mirror(B, c.x, c.z, Y(1, 0), 1.0, 1.3, 1.7); }
      { const q = U(HL.uH + 0.9, V - 0.45); B.furn("bench", q.x, q.z, Y(0, -1), { len: 1.5, back: false, loose: false }); }
      plant(uG + 0.55, V - 0.55, true, 10);
      if (HL.mouth) {
        const dv = (HL.mouth[2] + HL.mouth[3]) / 2, f = HP.at(B, U(HL.uC - 0.02, dv).x, U(HL.uC - 0.02, dv).z, Y(-1, 0));
        f(0, 2.42, 0.04, 0.36, 0.16, 0.05, 0xf2f2ee);                            // the exit sign's box
        f(0, 2.42, 0.068, 0.3, 0.11, 0.006, 0x1d9a4e, { glow: true });           // its lit face
      }
      lite((uG + HL.uC) / 2, sv, "stairHall", { kind: "pendant", drop: 0.5, r: 5, i: 0.6 });
    }
  });

  CBZ.cityPenthouse = { plan: plan, furnish: furnish, frame: frameOf,
    props: { grandPiano: grandPiano, poolTable: poolTable, bathtub: bathtub, vanityRun: vanityRun, showerCorner: showerCorner,
      wc: wc, kitchenTall: kitchenTall, kitchenIsland: kitchenIsland, homeBar: homeBar, mediaWall: mediaWall, bookWall: bookWall,
      wardrobeBays: wardrobeBays, dressIsland: dressIsland, cueRack: cueRack } };
})();
