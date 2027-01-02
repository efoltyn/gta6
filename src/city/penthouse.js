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

  /* A GRAND PIANO (city/rec_kit.js), the keyboard at its front (+z), and the
     bench drawn up to it. 1.55 wide, 2.3 long. */
  function grandPiano(B, x, z, yaw) {
    const f = AT(B, x, z, yaw);
    B.kit("piano", x, f.fy, z, yaw);
    f.solid(0.78, 1.2, 1.02, -0.15);
    // Share the usable bench with the room. Its seat and the contact
    // surface turn with the piano, including on diagonally aligned lots.
    const p = f.P(0, 1.5);
    B.furn("bench",p.x,p.z,yaw+PI,{ len:.86, back:false, loose:false, tone:{ wood:BLACK } });
  }

  /* A POOL TABLE (city/rec_kit.js), 9 ft, long axis along its x. */
  function poolTable(B, x, z, yaw, cloth) {
    const f = AT(B, x, z, yaw), L = 2.84, W = 1.57;
    B.kit("pooltable", x, f.fy, z, yaw, { len: L, wide: W, cloth: cloth == null ? 0x1f6b4a : cloth, wood: WALNUT });
    f.solid(L / 2, W / 2, 0.84);
  }
  /* A CUE RACK on the wall. */
  function cueRack(B, x, z, yaw) { B.kit("cuerack", x, B.fy, z, yaw, { wood: WALNUT }); }
  /* A PENDANT BAR LIGHT over a table: three green glass shades on one brass bar. */
  function barLight(B, x, z, yaw, len) {
    const f = AT(B, x, z, yaw), top = B.ceil - B.fy;
    B.kit("barlight", x, f.fy + top, z, yaw, { drop: 1.15, len: len, shade: 0x1f5a3e });
    for (let i = -1; i <= 1; i++) {
      const p = f.P(i * len * 0.36, 0);
      B.lamp(p.x, p.z, f.fy + top - 1.2, { r: 3.4, i: 0.5 });
    }
  }

  // the pieces below are made of the homes' own parts (city/fitout_parts.js), in its pen: +z out of the wall
  const G = { mat: "grain" }, STONE = { mat: "stone" };
  function kit() { return CBZ.fitoutProps; }
  function PEN(B, x, z, yaw, o) { return kit().pen(B, x, z, yaw, o); }

  function bathtub(B, x, z, yaw) { kit().tub(PEN(B, x, z, yaw), 0, 1.75, 0.8, { free: true, tap: -1, metal: CHROME, z: 0 }); }
  /* n basins in a run on the wall behind it, a glass over each and a light over that */
  function vanityRun(B, x, z, yaw, len, n) {
    const K = kit(), f = PEN(B, x, z, yaw).at(0, 0.012), w = len / n;
    for (let i = 0; i < n; i++) {
      const dx = -len / 2 + (i + 0.5) * w; K.basin(f, dx, w, "rich", { kind: "cabinet", seed: 5, col: WALNUT });
      K.mirror(f, dx, 1.6, Math.min(w - 0.12, 0.95), 0.95, { frame: "gilt" }); K.barLight(f, dx, 2.2, 0.5, BRASS);
    }
    f.lamp(0, 2.0, 0.5, { r: 3.6, i: 0.55 });
  }
  // a walk-in shower: (x, z) the corner, +x and +z its walls' runs (mx -1: the +x wall is on the other hand)
  function showerCorner(B, x, z, yaw, w, d, mx) { kit().shower(PEN(B, x, z, yaw, { m: mx < 0 ? -1 : 1 }).at(0.012, 0.012), w, d, { open: "z", tile: 0xe9e6de, metal: BRASS }); }
  function wc(B, x, z, yaw) { const f = PEN(B, x, z, yaw), p = f.P(0, 0.012); kit().wc(B, p.x, p.z, yaw, { seat: 0x5a3a24 }); }
  function towelRail(B, x, z, yaw, col) { kit().towelRail(PEN(B, x, z, yaw).at(0, 0.012), 0, 1.16, 0.52, col == null ? 0xe9e4d8 : col, "ladder", CHROME); }

  /* THE KITCHEN'S TALL WALL: units to the ceiling. A larder, the fridge and
     the freezer behind panelled doors, two ovens in a tower over a warming
     drawer, and a niche with the coffee machine. */
  function kitchenTall(B, x, z, yaw, len) {
    const K = kit(), T = K.things, f = PEN(B, x, z, yaw).at(0, 0.012), H = Math.min(2.4, B.ceil - B.fy - 0.25), col = 0x33404a, M = { mat: "paint" }, D = 0.6, n = Math.max(4, Math.round(len / 0.68)), w = len / n, FR = { style: "shaker", pull: "long", metal: BRASS, mat: "paint" };
    f(0, 0.05, D / 2 - 0.02, len - 0.02, 0.1, D - 0.08, 0x1c1f22);
    f.put({ round: 0.012 }, 0, H + 0.03, D / 2 + 0.01, len + 0.05, 0.06, D + 0.06, col, M);
    for (let i = 0; i < n; i++) {
      const dx = -len / 2 + (i + 0.5) * w, oven = i === n - 2, niche = i === 1 && n >= 5;
      if (!niche) f(dx, (H + 0.1) / 2, D / 2, w, H - 0.1, D, K.shadeHex(col, 0.9), M);
      if (oven) {
        K.front(f, dx, 0.23, D, w, 0.24, col, Object.assign({}, FR, { style: "slab", pull: "bar" })); K.front(f, dx, H - 0.24, D, w, 0.46, col, Object.assign({}, FR, { side: 1, hy: -0.12, pull: "knob" }));
        for (let k = 0; k < 2; k++) {
          const y = 0.68 + k * 0.62; f.put({ round: 0.006 }, dx, y, D + 0.01, w - 0.02, 0.59, 0.022, 0x1a1c1e); f(dx, y - 0.05, D + 0.0225, w - 0.16, 0.34, 0.003, 0x2b3237); f.bar(dx, y + 0.17, D + 0.06, w - 0.16, 0.018, CHROME);
          for (const e of [-1, 1]) f(dx + e * (w / 2 - 0.11), y + 0.17, D + 0.035, 0.012, 0.012, 0.05, CHROME); f(dx, y + 0.245, D + 0.0225, 0.14, 0.036, 0.003, 0x0a0c0d); if (k) f.hang(dx, y + 0.245, D + 0.0255, { face: CBZ.clock.digits(0x9fe6b8), w: 0.09 });
          for (const e of [-1, 1]) f.disc(dx + e * 0.17, y + 0.245, D + 0.032, 0.036, 0.024, CHROME);
        }
      } else if (niche) {
        f(dx, 0.5, D / 2, w, 0.8, D, K.shadeHex(col, 0.9), M); f(dx, (1.52 + H) / 2, D / 2, w, H - 1.52, D, K.shadeHex(col, 0.9), M); f(dx, 1.2, 0.03, w, 0.66, 0.06, 0x8f8a80, STONE); for (const e of [-1, 1]) f(dx + e * (w / 2 - 0.008), 1.2, D / 2, 0.016, 0.66, D, col, M);
        K.front(f, dx, 0.5, D, w, 0.8, col, Object.assign({}, FR, { pull: "knob", side: 1, hy: 0.25 })); K.front(f, dx, (1.52 + H) / 2, D, w, H - 1.54, col, Object.assign({}, FR, { side: 1, hy: -0.2 }));
        f.put({ round: 0.006 }, dx, 0.9, D / 2 + 0.01, w, 0.03, D + 0.02, MARBLE, STONE); f(dx, 1.514, D - 0.1, w - 0.1, 0.008, 0.03, 0xfff0d0, { glow: true });
        const g = f.at(dx - w * 0.14, 0.34, 0, 0.915); g.put({ round: 0.02 }, 0, 0.17, -0.05, 0.26, 0.34, 0.24, 0xb9bec4); g.put({ round: 0.012 }, 0, 0.03, 0.12, 0.25, 0.05, 0.16, 0x2a2c2f); g.put({ round: 0.01 }, 0, 0.27, 0.09, 0.22, 0.09, 0.08, 0xb9bec4); g.post(0, 0.205, 0.1, 0.05, 0.045, 0x23262b); g.tube([[0, 0.2, 0.12], [0.02, 0.195, 0.2], [0.02, 0.19, 0.24]], 0.012, 0x23262b, { seg: 6 });
        for (let q = 0; q < 2; q++) T.mug(f, dx + w * 0.3, 0.915, 0.24 + q * 0.13, q, { col: 0xf2efe6 });
      } else {
        K.front(f, dx, 0.1 + (H - 0.1) * 0.36, D, w, (H - 0.1) * 0.72, col, Object.assign({}, FR, { side: i % 2 ? -1 : 1, hy: 0.3 })); K.front(f, dx, H - (H - 0.1) * 0.14, D, w, (H - 0.1) * 0.28, col, Object.assign({}, FR, { side: i % 2 ? -1 : 1, hy: -0.16, pull: "knob" }));
      }
    }
    f.solid(-len / 2, len / 2, 0, D + 0.03, H);
  }
  /* THE ISLAND, long axis x: drawers and a sink on the cook's side (-z), a
     hob, slab ends to the floor, and the top run out over the stools. */
  function kitchenIsland(B, x, z, yaw, len) {
    const K = kit(), T = K.things, f = PEN(B, x, z, yaw), g = f.at(0, 0, PI), body = 0x33404a, M = { mat: "paint" }, n = Math.round((len - 0.1) / 0.6), w = (len - 0.1) / n, top = 0.93, FR = { style: "shaker", pull: "bar", metal: BRASS, mat: "paint" };
    f(0, 0.05, -0.18, len - 0.16, 0.1, 0.6, 0x1c1f22); f(0, 0.485, -0.18, len - 0.1, 0.77, 0.7, K.shadeHex(body, 0.9), M);
    const sinkI = Math.round(n * 0.72), hobX = -len * 0.2;
    for (let i = 0; i < n; i++) { const X = -len / 2 + 0.05 + (i + 0.5) * w; if (i === sinkI) { K.front(g, X, 0.485, 0.53, w, 0.77, body, Object.assign({}, FR, { side: 1, hy: 0.25, pull: "knob" })); continue; } let y = 0.1; for (const h of [0.29, 0.27, 0.21]) { K.front(g, X, y + h / 2, 0.53, w, h, body, FR); y += h; } }
    for (let i = 0; i < 4; i++) f.form(CBZ.forms.panel((len - 0.12) / 4 - 0.01, 0.76, 0.016, { rail: 0.07, deep: 0.009, bev: 0.004 }), -len / 2 + 0.06 + (i + 0.5) * (len - 0.12) / 4, 0.49, 0.17, body, M);
    // (g looks at the cook: its x runs the other way)
    const sx = -len / 2 + 0.05 + (sinkI + 0.5) * w, hole = { x0: sx - 0.28, x1: sx + 0.28, z0: 0.08, z1: 0.5 };
    K.cutTop(g, -len / 2, len / 2, -0.6, 0.6, top - 0.05, top, hole, MARBLE, "stone"); g.form(K.bowlForm(0.5, 0.36, 0.2, 8, 0.026), sx, top, 0.29, 0xb3b9bd); K.tap(g, sx, top, 0.03, "swan", BRASS);
    for (const e of [-1, 1]) f(e * (len / 2 - 0.025), (top - 0.05) / 2, 0, 0.05, top - 0.05, 1.18, MARBLE, STONE);
    g.put({ round: 0.004 }, hobX, top + 0.004, 0.27, 0.78, 0.008, 0.5, 0x15171a); for (const a of [[-0.25, -0.1, 0.2], [0.02, 0.11, 0.15], [0.25, -0.1, 0.22], [-0.22, 0.13, 0.14]]) { g.post(hobX + a[0], top + 0.0088, 0.27 + a[1], a[2], 0.0016, 0x4a4f55, { faces: 4 }); g.post(hobX + a[0], top + 0.0096, 0.27 + a[1], a[2] - 0.02, 0.0016, 0x1b1d20, { faces: 4 }); }
    T.board(f, len * 0.02, top, 0.25, 0x9c7248); T.bowl(f, len * 0.36, top, 0.2, 9); T.vase(f, -len * 0.4, top, 0.28, 4, { h: 0.26 });
    f.solid(-len / 2, len / 2, -0.6, 0.6, top);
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
  /* THE BAR: cupboards on the wall with a glass over them and three shelves
     of bottles, and the counter 1.35 m out, a brass rail at its foot. The
     stools are the caller's. */
  function homeBar(B, x, z, yaw, len, o) {
    const K = kit(), T = K.things, f = PEN(B, x, z, yaw, o).at(0, 0.012), n = Math.max(2, Math.round(len / 0.55)), w = len / n, FR = { style: "raised", pull: "knob", metal: BRASS, mat: "grain" };
    f(0, 0.04, 0.22, len - 0.03, 0.08, 0.4, 0x2a1e15, G); f(0, 0.48, 0.23, len, 0.8, 0.46, K.shadeHex(WALNUT, 0.9), G);
    for (let i = 0; i < n; i++) K.front(f, -len / 2 + (i + 0.5) * w, 0.48, 0.46, w, 0.79, WALNUT, Object.assign({}, FR, { side: i % 2 ? -1 : 1, hy: 0.24 }));
    f.put({ round: 0.01 }, 0, 0.9, 0.25, len + 0.04, 0.04, 0.54, DARKM, STONE);
    f(0, 1.67, 0.012, len, 1.5, 0.024, WALNUT, G); f(0, 1.68, 0.0275, len - 0.16, 1.36, 0.007, 0xa9b6bc); for (const e of [-1, 1]) f.put({ round: 0.01 }, e * (len / 2 - 0.045), 1.67, 0.15, 0.09, 1.5, 0.3, WALNUT, G);
    f.put({ round: 0.014 }, 0, 2.45, 0.17, len + 0.08, 0.07, 0.38, WALNUT, G);
    const BOT = [0x3f6a3a, 0x7a3a1a, 0xc9a23a, 0x26303a, 0xb8c4c8, 0x5a1a22];
    for (let r = 0; r < 3; r++) {
      const y = 1.14 + r * 0.42, m = Math.floor((len - 0.3) / 0.12);
      f(0, y, 0.15, len - 0.18, 0.016, 0.24, WALNUT, G); f(0, y - 0.011, 0.05, len - 0.24, 0.006, 0.014, 0xffe9bf, { glow: true });
      for (let i = 0; i < m; i++) { if (B.h(i + r * 31, 2, 0xBA7) < 0.16) continue; const X = -len / 2 + 0.17 + i * 0.12; if (r === 2 && i % 2) T.glass(f, X, y + 0.008, 0.15); else T.bottle(f, X, y + 0.008, 0.15, BOT[(i * 5 + r * 3) % BOT.length], 0.27 + B.h(i, r, 0xBA8) * 0.06, i % 3 ? { label: 0xe9e0c8 } : null); }
    }
    f.lamp(0, 1.6, 0.5, { r: 3.4, i: 0.4, color: 0xffe0b0 }); f.solid(-len / 2, len / 2, 0, 0.5, 2.4);
    const g = f.at(0, 1.6), L = len - 0.2, m = Math.max(2, Math.round(L / 0.7)), c = CBZ.forms;
    g(0, 0.06, -0.02, L - 0.06, 0.12, 0.42, 0x2a1e15, G); g(0, 0.56, 0, L, 0.92, 0.46, K.shadeHex(WALNUT, 0.9), G);
    for (let i = 0; i < m; i++) g.form(c.panel(L / m - 0.012, 0.88, 0.022, { rail: 0.085, deep: 0.011, bev: 0.014, raise: true }), -L / 2 + (i + 0.5) * L / m, 0.57, 0.23, WALNUT, G);
    for (const e of [-1, 1]) g.at(e * L / 2, 0, e * PI / 2).form(c.panel(0.44, 0.88, 0.022, { rail: 0.085, deep: 0.011, bev: 0.014, raise: true }), 0, 0.57, 0, WALNUT, G);
    g.put({ round: 0.016 }, 0, 1.055, 0.07, L + 0.12, 0.05, 0.72, WALNUT, G); g.bar(0, 0.2, 0.36, L - 0.1, 0.038, BRASS); for (let i = 0; i < 3; i++) g.tube([[(i - 1) * (L / 2 - 0.25), 0.012, 0.24], [(i - 1) * (L / 2 - 0.25), 0.1, 0.33], [(i - 1) * (L / 2 - 0.25), 0.19, 0.36]], 0.012, BRASS, { seg: 6 });
    T.glass(g, -0.5, 1.08, 0.05); T.glass(g, -0.38, 1.08, 0.12); g.stand({ lathe: "bottle", seg: 10 }, 0.05, 1.08, -0.1, 0.09, 0.23, 0.09, 0xc9cdd1); T.bowl(g, L * 0.32, 1.08, 0.02, 3);
    g.solid(-L / 2, L / 2, -0.24, 0.42, 1.08);
  }
  /* A MEDIA WALL: a stone breast with a long fire in it under the screen (the
     screen is the caller's), and a low cabinet either side to the floor. */
  function mediaWall(B, x, z, yaw, len, o) {
    const K = kit(), f = PEN(B, x, z, yaw, o).at(0, 0.012), top = B.ceil - B.fy - 0.012, y0 = 0.46, y1 = 0.9, w = Math.min(1.7, len - 0.6), S = 0xb9b2a4, L = len + 1.6, n = 6;
    f(0, (y1 + top) / 2, 0.08, len, top - y1, 0.16, S, STONE); for (const e of [-1, 1]) f(e * (len + w) / 4, (y0 + y1) / 2, 0.08, (len - w) / 2, y1 - y0, 0.16, S, STONE);
    f(0, (y0 + y1) / 2, 0.012, w, y1 - y0, 0.024, 0x17181a); f.put({ round: 0.004 }, 0, y1 + 0.008, 0.166, w + 0.05, 0.03, 0.016, 0x2a2b2d); for (const e of [-1, 1]) f(e * (w / 2 + 0.01), (y0 + y1) / 2, 0.166, 0.03, y1 - y0, 0.016, 0x2a2b2d);
    for (let i = 0; i < 11; i++) { const X = (i - 5) * w * 0.082, h = 0.1 + B.h(i, 3, 0xF1A) * 0.13; f.put({ form: CBZ.forms.sheet("flame" + (i % 3), 2, 3, function (u, v) { const q = Math.sin(v * PI * 0.86 + 0.35); return [(u - 0.5) * 0.09 * q + Math.sin(v * 5 + i % 3) * 0.012, v, (0.5 - Math.abs(u - 0.5)) * 0.03 * q]; }, { two: true }) }, X, y0 + 0.05 + h / 2, 0.085, 1, h, 1, i % 2 ? 0xff9a3a : 0xffc24a, { glow: true }); }
    for (let i = 0; i < 9; i++) f.put({ round: 0.02 }, (i - 4) * w * 0.1, y0 + 0.035, 0.09, 0.12, 0.05, 0.08, i % 2 ? 0x3a3632 : 0x55504a, { turn: i * 0.7 });
    f.lamp(0, 0.8, 0.4, { r: 3.0, i: 0.35, color: 0xffa860 });
    f(0, 0.035, 0.24, L - 0.06, 0.07, 0.4, 0x2a1e15, G); f(0, 0.24, 0.25, L, 0.36, 0.48, K.shadeHex(WALNUT, 0.9), G); f.put({ round: 0.008 }, 0, 0.44, 0.26, L + 0.03, 0.04, 0.54, DARKM, STONE);
    for (let i = 0; i < n; i++) K.front(f, -L / 2 + (i + 0.5) * L / n, 0.24, 0.49, L / n, 0.35, WALNUT, { style: "slab", pull: "none", mat: "grain" });
    K.things.books(f, L / 2 - 0.35, 0.46, 0.27, 4, { n: 4 }); K.things.vase(f, -L / 2 + 0.3, 0.46, 0.27, 6, { h: 0.34 }); f.solid(-L / 2, L / 2, 0, 0.53, 0.5); f.solid(-len / 2, len / 2, 0, 0.17, top);
  }
  /* A LIBRARY WALL: cupboards to the hip, shelves of books to a cornice. */
  function bookWall(B, x, z, yaw, len, H, wood, o) {
    const K = kit(), FK = CBZ.forms, f = PEN(B, x, z, yaw, o).at(0, 0.012), n = Math.max(1, Math.round(len / 0.92)), w = len / n, top = Math.min(H || 2.5, B.ceil - B.fy - 0.05), WD = wood || WALNUT, D = 0.31, base = 0.78, rows = Math.max(3, Math.round((top - base - 0.12) / 0.35)), gap = (top - base - 0.1) / rows;
    f(0, 0.04, D / 2 + 0.03, len - 0.02, 0.08, D + 0.04, K.shadeHex(WD, 0.6), G); f(0, 0.41, D / 2 + 0.04, len, 0.68, D + 0.08, K.shadeHex(WD, 0.9), G); f(0, (base + top) / 2, 0.008, len, top - base, 0.016, K.shadeHex(WD, 0.75), G);
    for (let i = 0; i < n * 2; i++) K.front(f, -len / 2 + (i + 0.5) * w / 2, 0.42, D + 0.08, w / 2, 0.66, WD, { style: "raised", pull: "knob", metal: BRASS, mat: "grain", side: i % 2 ? -1 : 1, hy: 0.2 });
    f.put({ round: 0.008 }, 0, base - 0.012, D / 2 + 0.06, len + 0.02, 0.035, D + 0.14, WD, G);
    for (let i = 0; i <= n; i++) f(Math.max(-len / 2 + 0.02, Math.min(len / 2 - 0.02, -len / 2 + i * w)), (base + top) / 2, D / 2, 0.04, top - base, D, WD, G);
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
      const X = -len / 2 + (i + 0.5) * w, y = base + r * gap, q = (r * 31 + i * 17 + (B.h(x, z, 0xB00) * 90 | 0)) % 97; if (r) f(X, y, D / 2 - 0.005, w - 0.04, 0.024, D - 0.02, WD, G);
      if (q % 9 === 4) { f.form(FK.books(w * 0.5, gap - 0.05, D - 0.06, q % 5, 0), X - w * 0.2, y + 0.012, D / 2, 0xffffff); (q % 2 ? K.things.vase : K.things.photo)(f, X + w * 0.28, y + 0.012, D / 2, q, { h: 0.2, empty: true }); }
      else f.form(FK.books(w - 0.05, gap - 0.05, D - 0.06, q % 7, q % 4 ? 1 : 0), X, y + 0.012, D / 2, 0xffffff);
    }
    f.put({ round: 0.012 }, 0, top - 0.06, D / 2 + 0.012, len + 0.02, 0.09, D + 0.03, WD, G); f.put({ round: 0.018 }, 0, top - 0.012, D / 2 + 0.03, len + 0.07, 0.045, D + 0.08, WD, G);
    f.solid(-len / 2, len / 2, 0, D + 0.12, top);
  }
  /* A DRESSING ISLAND: drawers both sides, a stone top, a tray of what is worn last. */
  function dressIsland(B, x, z, yaw, len) {
    const K = kit(), f = PEN(B, x, z, yaw), C = 0xe4ddcf, M = { mat: "paint" }, n = 3, w = len / n, top = 0.94;
    f(0, 0.045, 0, len - 0.1, 0.09, 0.66, 0x3a332b); f(0, 0.5, 0, len, 0.81, 0.74, K.shadeHex(C, 0.92), M);
    for (const e of [0, PI]) { const g = f.at(0, 0, e); for (let i = 0; i < n; i++) { let y = 0.1; for (const h of [0.3, 0.28, 0.22]) { K.front(g, -len / 2 + (i + 0.5) * w, y + h / 2, 0.37, w, h, C, { style: "shaker", pull: "cup", metal: BRASS, mat: "paint" }); y += h; } } }
    for (const e of [-1, 1]) f.at(e * len / 2, 0, e * PI / 2).form(CBZ.forms.panel(0.72, 0.79, 0.016, { rail: 0.08, deep: 0.009, bev: 0.004 }), 0, 0.5, 0, C, M);
    f.put({ round: 0.01 }, 0, top - 0.02, 0, len + 0.05, 0.04, 0.84, MARBLE, STONE);
    const t = f.at(-len * 0.22, 0, 0.1, top); t.put({ round: 0.006 }, 0, 0.008, 0, 0.42, 0.016, 0.26, 0x5a3a24, G); for (const e of [-1, 1]) t.put({ round: 0.004 }, 0, 0.02, e * 0.125, 0.42, 0.03, 0.012, 0x5a3a24, G); t.stand({ round: 0.01 }, -0.12, 0.016, 0, 0.05, 0.09, 0.035, 0xd8c890); t.stand({ lathe: "disc", seg: 8 }, -0.12, 0.106, 0, 0.026, 0.03, 0.026, BRASS); t.put({ lathe: "disc", seg: 12 }, 0.06, 0.024, 0.03, 0.044, 0.012, 0.044, BRASS); t.put({ round: 0.002 }, 0.06, 0.02, 0.03, 0.022, 0.005, 0.2, 0x2a1e15);
    for (let i = 0; i < 3; i++) f.put({ soft: 0.02, crown: 0.008 }, len * 0.24, top + 0.025 + i * 0.046, 0, 0.36 - i * 0.012, 0.046, 0.27, [0x3f5064, 0xc9b99a, 0x7a3a34][i], { mat: "uph", turn: i * 0.05 });
    f.solid(-len / 2, len / 2, -0.4, 0.4, top);
  }
  /* OPEN WARDROBE BAYS against the wall behind it: clothes on a rail over
     drawers in one bay, two rails or shelves of shoes in the next. */
  function wardrobeBays(B, x, z, yaw, len) {
    const K = kit(), f = PEN(B, x, z, yaw).at(0, 0.012), H = Math.min(2.4, B.ceil - B.fy - 0.12), n = Math.max(2, Math.round(len / 0.95)), w = len / n, D = 0.58, C = 0xe4ddcf, M = { mat: "paint" }, s = Math.sin(yaw), c = Math.cos(yaw), low = !!CBZ.isMobileDevice;
    f(0, 0.045, D / 2 - 0.02, len, 0.09, D - 0.06, 0x3a332b); f(0, H / 2, 0.008, len, H, 0.016, K.shadeHex(C, 0.92), M); f.put({ round: 0.012 }, 0, H - 0.02, D / 2 + 0.015, len + 0.05, 0.08, D + 0.05, C, M);
    for (let i = 0; i <= n; i++) f(Math.max(-len / 2 + 0.014, Math.min(len / 2 - 0.014, -len / 2 + i * w)), H / 2, D / 2, 0.028, H - 0.06, D, C, M);
    const CL = [0x23262b, 0x3b4636, 0x7a6a50, 0x2c3440, 0xe6e0d4, 0x5a2e2e, 0x4a5a6b, 0x8a8076];
    for (let i = 0; i < n; i++) {
      const X = -len / 2 + (i + 0.5) * w, W = w - 0.03, two = i % 3 === 1; f(X, 0.1, D / 2 - 0.005, W, 0.02, D - 0.02, C, M);
      const hang = function (y, lo, hi) { f.bar(X, y, 0.3, W, 0.026, BRASS); const m = Math.floor((W - 0.08) / (low ? 0.13 : 0.085)); for (let q = 0; q < m; q++) { if (B.h(i * 9 + q, y, 0xC107) < 0.16) continue; const p = f.P(X - W / 2 + 0.06 + q * (W - 0.1) / Math.max(1, m - 1), 0.3); K.garment(B, p.x, B.fy + y - 0.012, p.z, s, c, CL[(q * 3 + i * 5) % CL.length], { len: lo + B.h(q, i + y, 0xC108) * (hi - lo) }); } };
      if (two) { hang(H - 0.2, 0.62, 0.8); f(X, 1.2, D / 2 - 0.005, W, 0.02, D - 0.02, C, M); hang(1.14, 0.62, 0.78); }
      else { hang(H - 0.2, 0.8, 1.05); let y = 0.11; for (const h of [0.24, 0.24]) { K.front(f, X, y + h / 2, D - 0.03, W, h, C, { style: "shaker", pull: "cup", metal: BRASS, mat: "paint" }); y += h; } f(X, y + 0.01, D / 2 - 0.005, W, 0.02, D - 0.02, C, M); f(X, 0.35, D / 2 - 0.03, W, 0.47, D - 0.06, K.shadeHex(C, 0.92), M); const m = Math.floor(W / 0.27); for (let q = 0; q < m; q++) { const p = f.P(X + (q - (m - 1) / 2) * 0.27, 0.32); K.shoes(B, p.x, B.fy + y + 0.02, p.z, s, c, [0x1f1c1a, 0x6a4a2a, 0xe2ddd0, 0x2f3a4a][(q + i) % 4]); } }
      f(X, H - 0.065, D - 0.06, W - 0.06, 0.008, 0.02, 0xfff0d0, { glow: true });
    }
    f.lamp(0, H - 0.2, 0.8, { r: 2.6, i: 0.35 }); f.solid(-len / 2, len / 2, 0, D + 0.02, H);
  }
  /* A CONSOLE against a wall: two drawers on turned legs, a lamp and a bowl on it. */
  function console_(B, x, z, yaw, len) {
    const K = kit(), f = PEN(B, x, z, yaw).at(0, 0.012), D = 0.36, H = 0.82;
    for (const e of [-1, 1]) for (const q of [0.035, D - 0.035]) f.stand({ lathe: "leg", seg: 10 }, e * (len / 2 - 0.05), 0, q, 0.055, H - 0.16, 0.055, WALNUT, G);
    f(0, H - 0.1, D / 2, len - 0.04, 0.13, D - 0.03, K.shadeHex(WALNUT, 0.92), G); for (const e of [-1, 1]) K.front(f, e * len / 4, H - 0.1, D - 0.015, len / 2 - 0.04, 0.115, WALNUT, { style: "slab", pull: "knob", metal: BRASS, mat: "grain" });
    f.put({ round: 0.01 }, 0, H - 0.015, D / 2 + 0.005, len, 0.032, D + 0.02, MARBLE, STONE); f.put({ round: 0.006 }, 0, 0.16, D / 2, len - 0.08, 0.022, D - 0.05, WALNUT, G); K.things.basket(f, len * 0.2, 0.172, D / 2, 0.28, 0.22);
    const p = f.P(-len * 0.32, D / 2); K.tableLamp(B, p.x, p.z, B.fy + H + 0.001, { r: 3.0 }); K.things.bowl(f, len * 0.16, H + 0.001, D / 2, 2, { empty: true }); K.things.photo(f, len * 0.38, H + 0.001, D / 2 - 0.05, 3); f.solid(-len / 2, len / 2, 0, D, H);
  }
  function mirror(B, x, z, yaw, w, h, yc) { kit().mirror(PEN(B, x, z, yaw).at(0, 0.012), 0, yc, w, h, { frame: "gilt" }); }
  // a round rug: a bound edge and a deeper pile inside it
  function roundRug(B, x, z, dia, col) {
    const f = PEN(B, x, z, 0), K = kit(), R = { mat: "rug", faces: 4 };
    f.put({ cyl: 0.99, seg: 32 }, 0, 0.006, 0, dia, 0.012, dia, K.shadeHex(col, 0.55), { mat: "rug" }); f.post(0, 0.0125, 0, dia - 0.16, 0.015, col, Object.assign({ seg: 32 }, R)); f.post(0, 0.0155, 0, dia * 0.62, 0.0246, K.shadeHex(col, 0.8), Object.assign({ seg: 32 }, R)); f.post(0, 0.0205, 0, dia * 0.58, 0.03, K.shadeHex(col, 1.18), Object.assign({ seg: 32 }, R));
  }
  // a bronze on a stone plinth: two forms leaning on each other
  function plinth(B, x, z) {
    const f = PEN(B, x, z, 0.3); f.put({ round: 0.008 }, 0, 0.06, 0, 0.46, 0.12, 0.46, 0xcfcabd, STONE); f(0, 0.55, 0, 0.38, 0.86, 0.38, 0xd9d5cb, STONE); f.put({ round: 0.01 }, 0, 1.0, 0, 0.44, 0.05, 0.44, 0xcfcabd, STONE);
    f.tube([[-0.1, 1.02, 0], [-0.13, 1.18, 0.02], [-0.02, 1.36, 0.05], [0.08, 1.52, 0.02], [0.02, 1.7, -0.03], [-0.07, 1.62, -0.05]], 0.05, 0x4a3a2a, { seg: 9 }); f.tube([[0.12, 1.02, 0.02], [0.13, 1.16, 0], [0.05, 1.28, -0.05], [-0.06, 1.4, -0.06]], 0.036, BRASS, { seg: 8 });
    f.solid(-0.23, 0.23, -0.23, 0.23, 1.7);
  }

  /* ========================================================================
     THE FIT-OUT
     ======================================================================== */
  CBZ.fitoutPlan && CBZ.fitoutPlan("penthouse", function (B) {
    const P = (B.info && B.info.pent) || null;
    if (!P || !CBZ.homeProps) return; B.home(4);
    const F = P.F, fy = B.fy, R = P.rooms, K = CBZ.fitoutProps || {}, HP = CBZ.homeProps;
    const rr = function (name) { return R[name] ? roomRect(P, R[name]) : null; };
    const U = function (u, v) { return F.pt(u, v); };
    const Y = F.yaw;
    const furn = function (name, u, v, du, dv, o) { const p = U(u, v); return B.furn(name, p.x, p.z, Y(du, dv), o || null); };
    const plant = function (u, v, big, s) { if (K.plant) { const p = U(u, v); K.plant(B, p.x, p.z, fy, big !== false, s || 1); } };
    const rug = function (u, v, lu, lv, col, kind) { const p = U(u, v); K.rug(B, p.x, p.z, F.uAlongX ? lu : lv, F.uAlongX ? lv : lu, kind || "bordered", col); };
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
      const q = U(u, v), y = K.nightstand(B, { P: function () { return q; }, yaw: function () { return Y(du, dv); } }, 0, 0, WALNUT);
      K.tableLamp(B, q.x, q.z, y, { rect: rr(name) }); K.things.books(PEN(B, q.x, q.z, Y(du, dv)), -0.13, 0.521, 0.09, u + v, { n: 2 });
    };
    // linen at both ends of a wall of glass and the rail it runs on: the wall from (ua, va) to (ub, vb), its room the way (du, dv)
    const drapes = function (ua, va, ub, vb, du, dv, col) {
      const m = U((ua + ub) / 2, (va + vb) / 2), len = Math.abs(ub - ua) + Math.abs(vb - va), f = K.pen(B, m.x, m.z, Y(du, dv), { y: fy, free: true }), h = Math.min(2.72, B.ceil - fy - 0.2), w = Math.min(0.75, len * 0.14);
      f.tube([[-len / 2 + 0.06, h + 0.05, 0.13], [len / 2 - 0.06, h + 0.05, 0.13]], 0.013, BRASS, { seg: 6 });
      for (const e of [-1, 1]) f.put({ form: CBZ.forms.pleat(w, h, 0.13, { v: e + 1 }) }, e * (len / 2 - 0.1 - w / 2), 0.02 + h / 2, 0.13, w, h, 0.13, col, { mat: "uph" });
    };
    // paint: every partition face, by the room it faces
    const PAINT = { foyer: 0xe9e3d6, cloak: 0xdfe3df, study: 0x3f4a44, gallery: 0xefeae0, games: 0x2f3a36, guestBath: 0xe6e8e6,
      guest: 0xe4ddd0, dressing: 0xe9e2d4, bath: 0xe8e6e0, master: 0xe6dfd2, kitchen: 0xeeeae2, great: 0xeeeae2,
      hall: 0xefeae0, stairHall: 0xe9e3d6 };
    const FLOOR = { foyer: ["marble", 0xb9b0a0], cloak: ["tile", 0xb4aea0], study: ["parquet", 0xffffff], gallery: ["parquet", 0xffffff],
      games: ["wood", 0xc9b8a0], guestBath: ["tile", 0xb9b4a8], guest: ["parquet", 0xf2ead8], dressing: ["parquet", 0xf2ead8],
      bath: ["marble", 0xaba597], master: ["parquet", 0xf2ead8], kitchen: ["marble", 0xb0a898], great: ["parquet", 0xffffff],
      hall: ["parquet", 0xffffff], stairHall: ["marble", 0xb9b0a0] };
    // where two rooms meet with no wall between them, and under every doorway,
    // the floor and the ceiling carry across (each room's own stop at the wall line)
    const seam = function (ua, ub, va, vb, mat, tint, lid) {
      const q = F.rect(ua, ub, va, vb);
      K.slab(B, q, fy, mat, tint); if (lid) K.slab(B, q, B.ceil - 0.01, "plaster", 0xf6f4ef, { down: true });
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
    /* EVERY ROOM'S OWN FINISH, by the same hand as a house's (fitout_parts.js shell): d is v, t is u. A side is
       finished where a partition stands on it, with a cased opening at each door; the glass sides are the tower's. */
    const FD = { P: function (d, t) { return F.pt(t, d); }, yaw: function (dd, dt) { return F.yaw(dt, dd); } }, WET = { bath: 1.25, guestBath: 1.25, cloak: 1.1 }, TRIMS = { study: 0x343d38, games: 0x27302c };
    for (const name in R) {
      const q = R[name]; if (!q) continue;
      const e = [q[0] <= F.u0 + 0.01 ? q[0] : q[0] + PW / 2, q[1] >= F.u1 - 0.01 ? q[1] : q[1] - PW / 2, q[2] <= 0.01 ? q[2] : q[2] + PW / 2, q[3] >= F.V - 0.01 ? q[3] : q[3] - PW / 2], walls = {};
      [["front", "v", q[2], e[0], e[1]], ["back", "v", q[3], e[0], e[1]], ["lo", "u", q[0], e[2], e[3]], ["hi", "u", q[1], e[2], e[3]]].forEach(function (g) {
        const on = P.walls.filter(function (w) { return w.on === g[1] && Math.abs(w.at - g[2]) < 0.02 && w.b > g[3] + 0.2 && w.a < g[4] - 0.2; }).sort(function (x, y) { return x.a - y.a; }); if (!on.length) return;
        const W = { a0: Math.max(g[3], on[0].a - PW / 2), a1: g[3], holes: [] };
        for (const w of on) { if (W.a1 > g[3] && w.a - W.a1 > 0.05) W.holes.push({ a0: W.a1, a1: w.a, y0: fy - 1, y1: B.ceil + 1, bare: true }); W.a1 = Math.min(g[4], w.b + PW / 2); for (const d of w.doors) if (d.c > g[3] && d.c < g[4]) W.holes.push({ a0: d.c - d.w / 2, a1: d.c + d.w / 2, y0: fy - 1, y1: B.y0 + (d.front ? 2.3 : DOOR_H + 0.06), door: true }); }
        walls[g[0]] = W;
      });
      K.shell(B, FD, { d0: e[2], d1: e[3], t0: e[0], t1: e[1] }, { cls: 2, paint: PAINT[name], trim: TRIMS[name] || 0xf4f1ea, floor: FLOOR[name], ceil: 0xf6f4ef, walls: walls, crown: WET[name] ? null : "crown", tile: WET[name] ? { mat: "subway", tint: 0xe9e6de, h: WET[name] } : null });
    }
    for (const w of P.walls) for (const d of w.doors) {
      const c = w.on === "v" ? U(d.c, w.at) : U(w.at, d.c); K.lining(K.pen(B, c.x, c.z, w.on === "v" ? Y(0, 1) : Y(1, 0)), -d.w / 2, d.w / 2, B.y0 + (d.front ? 2.3 : DOOR_H + 0.06) - fy, PW, 0xf4f1ea);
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
      { const p = U(cu, v1 - PW / 2), f = PEN(B, p.x, p.z, Y(0, -1)).at(0, 0.012), L = Math.min(1.9, -u0 - fo - 0.7), nx = Math.sin(Y(0, -1)), nz = Math.cos(Y(0, -1)), q0 = f.P(0, 0);
        const pegs = K.hookRail(B, q0.x, fy + 1.72, q0.z, nx, nz, L, 6, WALNUT); [0x2c3440, 0x4a3b2c, null, 0x7a6a50, 0x23262b].forEach(function (c, i) { const g = pegs[i]; if (g && c) K.coat(B, g.x, g.y, g.z, nx, nz, c); });
        for (let i = 0; i < 3; i++) { const g = f.P(-L / 2 + 0.2 + i * 0.34, 0.2); K.shoes(B, g.x, fy, g.z, nx, nz, [0x2a2420, 0x6a3a22, 0x23303a][i], i === 1 ? { boots: true } : null); } }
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
      { const q = U(gu, P.vG1 - PW / 2 - 0.16); const f = PEN(B, q.x, q.z, Y(0, -1)); f.put({ round: 0.01 }, 0, 1.05, 0.012, 2.2, 0.045, 0.32, WALNUT, G); for (const sx of [-1, 1]) f.tube([[sx * 0.9, 0.78, -0.14], [sx * 0.9, 0.82, -0.06], [sx * 0.9, 0.96, 0.06], [sx * 0.9, 1.025, 0.1]], 0.012, BRASS, { seg: 6 }); K.things.glass(f, -0.5, 1.0725, 0); K.things.bottle(f, 0.62, 1.0725, -0.02, 0x3f6a3a, 0.24);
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
      drapes(u0, V, uM - PW / 2, V, 0, -1, 0xbdb09a); drapes(u0, vB + PW / 2, u0, V, 1, 0, 0xbdb09a);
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
      { const q = U(gu + 0.6, V - 0.55); B.furn("desk", q.x, q.z, Y(0, 1), { len: 1.3, deep: 0.6, style: "home", tone: { wood: WALNUT } }); const g = PEN(B, q.x, q.z, Y(0, 1), { y: fy + 0.74 }), p = g.P(0.46, 0.08); K.tableLamp(B, p.x, p.z, fy + 0.74, { rect: rr("guest") }); K.things.books(g, -0.45, 0, 0.05, 5); K.things.vase(g, -0.15, 0, 0.12, 3, { h: 0.16 }); }
      art(uM + PW / 2, gv, 1, 0, 1.2, 0.6, 2); drapes(uM + PW / 2, V, uG - PW / 2, V, 0, -1, 0x9aa28e);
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
        { const g = PEN(B, q.x, q.z, Y(1, 0), { y: fy + 0.74 }), T = K.things; T.bowl(g, 0.05, 0, 0, 7); T.vase(g, -0.3, 0, 0.12, 4, { h: 0.18 }); T.mug(g, 0.36, 0, 0.28, 2); T.mug(g, -0.2, 0, -0.38, 5); T.mags(g, 0.34, 0, -0.26, 3); }
        lite(bu2, 2.6, "kitchen", { kind: "pendant", drop: 0.7, r: 4.5, i: 0.55 }); }
      for (const e of [0.3, 0.7]) lite(uS + (u1 - uS) * e, kv, "kitchen", { kind: "can", r: 5, i: 0.5 }); }
    // ---- GREAT ROOM (with a stair hall it runs from the hall's wall `ga` to
    //      the stair hall's wall `gb`; without one, from the suite to the far glass)
    const HL = P.hall, ga = HL ? HL.uH : uG, gb = HL ? HL.vL : V;
    { const gW = u1 - ga;
      // dining: a table for ten, the sideboard on the wall behind it
      { const du = ga + gW * 0.52, dv = v2 + 2.9;
        rug(du, dv, 5.2, 3.4, 0x5a4a44);
        furn("table", du, dv, 0, 1, { len: 3.4, deep: 1.15, seats: 10 }); drapes(u1, 0, u1, gb - (HL ? PW / 2 : 0), -1, 0, 0xc6bba6);
        { const p = U(du, dv), g = PEN(B, p.x, p.z, Y(0, 1), { y: fy + 0.74 }), T = K.things; pendantRow(B, p.x, p.z, Y(0, 1), 2.4, 3);
          g.put({ round: 0.002 }, 0, 0.004, 0, 2.5, 0.008, 0.32, 0xd9cfb8, { mat: "uph" }); T.vase(g, 0, 0.008, 0, 9, { h: 0.24 }); for (const e of [-1, 1]) { T.candle(g, e * 0.42, 0.008, 0, 0.32); T.bowl(g, e * 0.95, 0.008, 0, 3 + e, { d: 0.24, empty: e > 0 }); for (let i = 0; i < 5; i++) T.place(g.at(-1.7 + 0.68 * (i + 0.5), e * 0.385, e > 0 ? PI : 0), 0, 0, 0, true); } }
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
      wardrobeBays: wardrobeBays, dressIsland: dressIsland, cueRack: cueRack, barLight: barLight, plinth: plinth, roundRug: roundRug } };
})();
