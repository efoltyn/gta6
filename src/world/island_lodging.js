/* ============================================================
   world/island_lodging.js — A BED FOR THE NIGHT ON THE ISLES.

   Owner, 2026-10-22: "I like hotels to have a bed for the night, motels to
   have a cheap bed for the night, which means all beds need to be able to go
   up, and there needs to be an interaction option when you get up to bed so
   you can actually sleep for the night."

   EVERY BED. world/disaster_arena.js keeps every bed its houses and towers
   furnish (in the world, through the building's turn) and registers them
   with city/propuse.js when an island joins the world, so they are the same
   records Gang City's beds are: CBZ.moves walks you in and lays you down on
   the mattress. This file is the isles' verbs on them:
     at a bed        [E] Lie down    (CBZ.propSleep, lieOnly: just get in)
     in the bed      [I] Sleep       the decision: a fade, the clock to the
                                     morning (CBZ.propRestNight -> advanceClock),
                                     the rest it buys
                     [E] Get up      (systems/seat_exit.js's verb, shown here)
   Not every bed is yours. Somebody's bed is somebody's house: a person who
   can SEE you there (CBZ.brain.perception, lit by the night's own dark) runs
   the demand ladder's "trespass" case on you (CBZ.brain.demand: "You lost?"
   ... "Get out. Now." ... a shove), and you do not get to sleep through it.
   An empty house at 3am costs nothing. A rough night in a stranger's bed
   patches you part way (propuse's restPayoff); a room that is yours tonight
   heals you all the way and is where you wake up after a death.

   HOTELS AND MOTELS. An island building whose use is "hotel" or "motel"
   (lot.use from world/island_plan.js, published as b.use; the helipad
   tower, kind "hotel", is a hotel either way) gets, fitted by this file:
     - a front desk in its ground floor, where its clerk stands: one of the
       island's own people (CBZ.islandVenue.staff) posted behind the
       counter, the receptionist by day and the night porter through the
       night: the lobby never shuts;
     - [E] Rent $N on the desk while he is at it (hotel $120..250 a night by
       island, motel $40): the room is yours until noon tomorrow (at least
       six hours out). He hands you its KEY, a real thing in your pockets
       (g.cityInv "Room Keycard" at a hotel, "Motel Key" at a motel): the
       door opens for whoever carries it and nobody else, and it is gone from
       your pockets at checkout (noon, or [E] Check out at the desk);
     - the room: every floor of the hotel tower above the lobby is a floor
       of guest rooms (THE HOTEL'S FLOORS below: a corridor round the lift
       core, ten rooms round the outside walls, each behind its own numbered
       door, the lift lobby at the front); the one you are let is one of
       them, its door opening on your key. A motel's is a room of the motel
       the island built as one (world/island_lots.js): off its gallery, its
       door on its hinge.
   ONE PATH: the fit-out rides world/island_venue.js (CBZ.islandVenue.on
   "hotel" / "motel"): the venue is fitted when its island joins the world
   and given back when the island goes (the polling scan of the
   archipelago that ran beside it, and the venue hook that only handed the
   room back, are gone).

   API: CBZ.islandLodging = { rooms(), rental(), wakeSpot(arena), rent(room),
        checkOut(room), fit(b, arena), state(), planHotel(o) }   and the prompt verbs
        CBZ.islandBedLie, CBZ.islandBedSleep, CBZ.islandLodgeRent,
        CBZ.islandLodgeCheckout, CBZ.islandLodgeDoor.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  const MODE = "archipelago";

  const FH = (CBZ.islandBuilding && CBZ.islandBuilding.FH) || 3.4;
  const PRICE = { hotel: [120, 250], motel: [40, 40] };
  const NOON = 0.25;                   // dayPhase of noon (core/daynight.js: sunrise is 0)
  const BED_REACH = 1.9, DESK_REACH = 2.1, DOOR_REACH = 1.5;
  const SEE = { range: 14 };           // who can see you in a bed

  const S = {
    rooms: [],                 // every fitted venue
    fitted: new WeakSet(),     // buildings already fitted
    rent: null,                // { room, until (CBZ.dayTime), wake }
    keep: null,                // a rental whose building is not standing: { key, until, wake }
    sleeping: false,
    tres: null,                // a trespass case in progress
    scanT: 0,
  };

  function live() { return !!(g && g.mode === MODE && g.state === "playing"); }
  function dayNow() { return CBZ.dayTime ? CBZ.dayTime() : 0; }
  function h01(x, z, s) { return CBZ.hash01 ? CBZ.hash01(x, z, s) : (Math.abs(Math.sin(x * 12.99 + z * 78.23 + s) * 43758.5) % 1); }
  function useOf(b) { return b ? (b.use || (b.lot && b.lot.use) || (b.kind === "hotel" ? "hotel" : null)) : null; }
  function playerActor() { return (CBZ.surv && CBZ.surv.playerActor) || CBZ.player; }

  /* ---- A BUILDING'S OWN FRAME (a quarter turn at a time) ---------------- */
  function frame(b) {
    const yaw = b.rotY || 0;
    return { ox: b.ox, oz: b.oz, gy: b.gy, co: Math.round(Math.cos(yaw)), si: Math.round(Math.sin(yaw)) };
  }
  function toW(F, lx, lz, out) { out = out || {}; out.x = F.ox + lx * F.co + lz * F.si; out.z = F.oz - lx * F.si + lz * F.co; return out; }
  function rectW(F, x0, x1, z0, z1) {
    const a = toW(F, x0, z0), b = toW(F, x1, z1);
    return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
  }
  // a local direction (dx, dz) as a world yaw (bodies look along (sin, cos))
  function yawW(F, dx, dz) { const wx = dx * F.co + dz * F.si, wz = -dx * F.si + dz * F.co; return Math.atan2(wx, wz); }

  /* ---- A MERGED KIT OF BOXES (one draw for the solid, one for the glow) - */
  function Kit() { this.p = []; this.n = []; this.c = []; this.i = []; }
  const FACES = [
    [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1], [1, 0, 0]],
    [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1], [-1, 0, 0]],
    [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1], [0, 1, 0]],
    [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1], [0, -1, 0]],
    [[1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, 1], [0, 0, 1]],
    [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1], [0, 0, -1]],
  ];
  Kit.prototype.box = function (cx, cy, cz, w, h, d, hex) {
    if (!(w > 0.001 && h > 0.001 && d > 0.001)) return;
    const r = ((hex >> 16) & 255) / 255, gg = ((hex >> 8) & 255) / 255, bb = (hex & 255) / 255;
    for (const f of FACES) {
      const base = this.p.length / 3;
      for (let k = 0; k < 4; k++) {
        const v = f[k];
        this.p.push(cx + v[0] * w / 2, cy + v[1] * h / 2, cz + v[2] * d / 2);
        this.n.push(f[4][0], f[4][1], f[4][2]);
        this.c.push(r, gg, bb);
      }
      this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };
  Kit.prototype.mesh = function (glow, name) {
    if (!this.i.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    geo.setIndex(this.i);
    geo.computeBoundingSphere();
    const mat = glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.name = name;
    if (CBZ.islandRoomLight) CBZ.islandRoomLight(mat, !!glow);
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = !glow; m.receiveShadow = !glow;
    m.userData.cbzInterior = true;
    return m;
  };

  /* ---- WHAT A FIT-OUT ADDS, AND TAKES BACK ------------------------------ */
  function Own(group) { this.group = group; this.meshes = []; this.cols = []; this.recs = []; this.done = false; }
  Own.prototype.add = function (m) {
    if (m) {
      this.group.add(m);
      this.meshes.push(m);
      const ud = this.group.userData;
      if (ud) {
        (ud.rooms || (ud.rooms = [])).push(m);
        if (ud.roomsOn !== true) { ud.roomsOn = false; m.visible = false; }
      }
    }
    return m;
  };
  Own.prototype.col = function (minX, maxX, minZ, maxZ, y0, y1, o) {
    const c = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, y0: y0, y1: y1, ref: null, noBreach: true };
    if (o && o.noStep) c.noStep = true;
    this.cols.push(c);
    return c;
  };
  Own.prototype.attach = function () {
    if (CBZ.colliderAddMany) CBZ.colliderAddMany(this.cols); else for (const c of this.cols) CBZ.colliders.push(c);
    // (colliderAddMany keeps the grid: a dirty mark was a full rebuild)
    if (!CBZ.colliderAddMany && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  };
  Own.prototype.dispose = function () {
    if (this.done) return;
    this.done = true;
    // (colliderRemoveMany edits the grid in place: a dirty mark on top of it
    // was a full rebuild of every wall on the sea at teardown)
    if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(this.cols);
    else {
      for (const c of this.cols) { const i = CBZ.colliders.indexOf(c); if (i >= 0) CBZ.colliders.splice(i, 1); }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    if (CBZ.propUnregister) CBZ.propUnregister(this.recs);
    const ud = this.group && this.group.userData;
    if (ud && ud.rooms && this.meshes.length) {
      const rm = new Set(this.meshes);
      let w = 0;
      for (let i = 0; i < ud.rooms.length; i++) if (!rm.has(ud.rooms[i])) ud.rooms[w++] = ud.rooms[i];
      ud.rooms.length = w;
    }
    for (const m of this.meshes) {
      if (m.parent) m.parent.remove(m);
      m.traverse(function (o) {
        if (o.geometry && o.geometry.dispose) o.geometry.dispose();
        if (o.material && o.material.dispose) o.material.dispose();
      });
    }
    this.meshes.length = 0;
  };

  /* ---- THE FRONT DESK ---------------------------------------------------- */
  const WOOD = 0x5a3b26, STONE = 0xcfc8bb, PLASTER = 0xe2e0da, TRIM = 0x6e6a64, BRASS = 0xb08d4a;
  function rectHits(r, list) {
    for (const k of list || []) if (r.x1 > k.x0 + 1e-4 && r.x0 < k.x1 - 1e-4 && r.z1 > k.z0 + 1e-4 && r.z0 < k.z1 - 1e-4) return true;
    return false;
  }
  function colHits(W, cols, y0, y1) {
    for (const c of cols || []) {
      if (c.y1 != null && c.y1 < y0) continue;
      if (c.y0 != null && c.y0 > y1) continue;
      if (W.maxX > c.minX + 0.01 && W.minX < c.maxX - 0.01 && W.maxZ > c.minZ + 0.01 && W.minZ < c.maxZ - 0.01) return true;
    }
    return false;
  }
  // where the counter goes: against a side or back wall of the ground floor,
  // clear of the stair, the door walk, the lift and every piece already there
  function deskSite(b) {
    const In = b.interior;
    if (!In) return null;
    const F = frame(b), fy = b.floorTop != null ? b.floorTop : b.gy + 0.1;
    const keep = In.keepOut || [];
    const L = 2.2, DEEP = 2.7;        // along the wall; wall -> clerk -> counter -> customer
    const walls = [
      { n: [1, 0], w: In.x0, a0: In.z0, a1: In.z1 },
      { n: [-1, 0], w: In.x1, a0: In.z0, a1: In.z1 },
      { n: [0, -1], w: In.z1, a0: In.x0, a1: In.x1 },
    ];
    // a third of the way in first (seen from the door and across the lobby),
    // then out from there
    const TS = [];
    for (let t = 0.12; t <= 0.88 + 1e-6; t += 0.08) TS.push(t);
    TS.sort(function (p, q) { return Math.abs(p - 0.36) - Math.abs(q - 0.36); });
    for (const Wl of walls) {
      const span = Wl.a1 - Wl.a0;
      if (span < L + 0.6) continue;
      for (const t of TS) {
        const a = Wl.a0 + 0.3 + L / 2 + (span - 0.6 - L) * t;
        const along = Wl.n[0] !== 0 ? "z" : "x";
        const w0 = Wl.w + (Wl.n[0] || Wl.n[1]) * 0.03, w1 = Wl.w + (Wl.n[0] || Wl.n[1]) * DEEP;
        const r = along === "z"
          ? { x0: Math.min(w0, w1), x1: Math.max(w0, w1), z0: a - L / 2 - 0.2, z1: a + L / 2 + 0.2 }
          : { x0: a - L / 2 - 0.2, x1: a + L / 2 + 0.2, z0: Math.min(w0, w1), z1: Math.max(w0, w1) };
        if (r.x0 < In.x0 - 0.01 || r.x1 > In.x1 + 0.01 || r.z0 < In.z0 - 0.01 || r.z1 > In.z1 + 0.01) continue;
        if (rectHits(r, keep)) continue;
        const RW = rectW(F, r.x0, r.x1, r.z0, r.z1);
        if (colHits(RW, b.colliders, fy + 0.15, fy + 2.0)) continue;
        return { F: F, fy: fy, n: Wl.n, along: along, a: a, wall: Wl.w, L: L };
      }
    }
    return null;
  }
  function buildDesk(room, own) {
    const site = room.site, F = site.F, n = site.n, L = site.L;
    const ly = site.fy - F.gy;                      // the floor in the building's frame
    const kit = new Kit(), glow = new Kit();
    const P = function (off, a) { return site.along === "z" ? [site.wall + n[0] * off, a] : [a, site.wall + n[1] * off]; };
    const bx = function (off, a, y, sOff, sAlong, h, hex, k) {
      const p = P(off, a);
      const w = site.along === "z" ? sOff : sAlong, d = site.along === "z" ? sAlong : sOff;
      (k || kit).box(p[0], ly + y, p[1], w, h, d, hex);
    };
    // the counter: a panelled front, a stone top, a kick
    bx(1.3, site.a, 0.53, 0.55, L, 1.02, WOOD);
    bx(1.3, site.a, 1.06, 0.68, L + 0.08, 0.04, STONE);
    bx(1.58, site.a, 0.05, 0.02, L - 0.1, 0.1, 0x2e2620);
    for (let k = -1; k <= 1; k++) bx(1.585, site.a + k * L / 3, 0.55, 0.012, L / 3 - 0.12, 0.7, 0x4a311f);
    // on the counter: a bell, the register book, a lamp
    bx(1.4, site.a - L * 0.32, 1.1, 0.12, 0.12, 0.05, BRASS);
    bx(1.3, site.a + L * 0.18, 1.095, 0.28, 0.4, 0.03, 0x203048);
    bx(1.16, site.a + L * 0.4, 1.3, 0.16, 0.16, 0.42, 0x2a2a2a);
    bx(1.16, site.a + L * 0.4, 1.56, 0.24, 0.24, 0.16, 0xf3dcae, glow);
    // the key board on the wall behind him, a hook and a fob a room
    bx(0.04, site.a, 1.55, 0.03, 1.1, 0.7, 0x3f2a1b);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
      bx(0.07, site.a - 0.45 + c * 0.18, 1.78 - r * 0.2, 0.05, 0.02, 0.02, BRASS);
      if (h01(c, r, room.seed) < 0.6) bx(0.08, site.a - 0.45 + c * 0.18, 1.71 - r * 0.2, 0.02, 0.05, 0.09, r === 1 ? 0x8a2b20 : 0x1f4a6e);
    }
    own.add(kit.mesh(false, "island-desk"));
    own.add(glow.mesh(true, "island-desk-lamp"));
    // the counter is solid (a step it is not)
    const c0 = P(1.0, site.a - L / 2 - 0.04), c1 = P(1.64, site.a + L / 2 + 0.04);
    const R = rectW(F, Math.min(c0[0], c1[0]), Math.max(c0[0], c1[0]), Math.min(c0[1], c1[1]), Math.max(c0[1], c1[1]));
    own.col(R.minX, R.maxX, R.minZ, R.maxZ, site.fy, site.fy + 1.1, { noStep: true });
    // where he stands, where you stand
    const post = P(0.55, site.a), front = P(2.2, site.a);
    const pw = toW(F, post[0], post[1]), fw = toW(F, front[0], front[1]);
    room.post = { x: pw.x, y: site.fy, z: pw.z, face: yawW(F, n[0], n[1]) };
    room.postL = { lx: post[0], lz: post[1], face: Math.atan2(n[0], n[1]) };
    room.front = { x: fw.x, y: site.fy, z: fw.z };
    const top = toW(F, P(1.3, site.a)[0], P(1.3, site.a)[1]);
    room.deskTop = { x: top.x, y: site.fy + 1.35, z: top.z };
  }

  /* ---- THE HOTEL'S FLOORS ---------------------------------------------------
     The hotel is an office tower's shell (world/disaster_arena.js makeTower:
     the lift in a walled core in the middle of a carpet-tile plate). It was
     let as ONE room partitioned into a corner of one empty floor, office
     desks on the first two floors, every other floor bare. Now every floor
     above the lobby is the hotel's: a corridor round the lift core, ten
     rooms round the outside walls (four down each side, two across the back)
     each behind its own numbered door, shut and locked (somebody else's
     night), the lift lobby at the front with a sofa at the window. The room
     you are let is one of them: the door opens on your key, the shower room
     by it, the bed with its head on the party wall, a nightstand and its
     lamp, the TV on its cabinet across from the bed, a chair at the window,
     a luggage rack in the entry. All the floors' walls and doors are one
     merged mesh (a phone builds them when you come near, as it did the room).

     The plan is pure (planHotel: node can run it), in the tower's own frame:
     the street door on -z, the lift core square in the middle, its door
     facing the street. A helipad hotel's core stands against the back wall
     instead (world/disaster_arena.js makeTower keeps the roof ahead of its
     penthouse open for the deck): its corridor runs the plate's whole depth
     from the lift lobby at the front windows to the lift door, the rooms
     down both sides of it (four each), none behind the core. */
  const HT = 0.12, COR = 1.35, HDW = 0.9, HDH = 2.1, BDW = 0.72;
  const WOODD = 0x6b4a2e, CARPET = 0x5a2f2f;
  // where the tower's windows are on each face (b.glass: the panes the facade
  // stood): spans along the face, in the building's frame (faces 0 front, 1
  // back, 2 the -x side, 3 the +x side, as the facade kit numbers them)
  function windowSpans(b) {
    const out = { 0: [], 1: [], 2: [], 3: [] };
    for (const p of (b && b.glass) || []) {
      if (!p || !isFinite(p.x) || !isFinite(p.span)) continue;
      const lx = p.x - b.ox, lz = p.z - b.oz;          // (the towers stand square)
      if (p.horiz) out[lz < 0 ? 0 : 1].push([lx - p.span, lx + p.span]);
      else out[lx < 0 ? 2 : 3].push([lz - p.span, lz + p.span]);
    }
    return out;
  }
  // `a` moved (within lo..hi, nearest first) until a wall ending there misses
  // every window on the faces fs
  function snapA(sp, fs, a, lo, hi) {
    const half = HT / 2 + 0.06;
    const ok = function (v) {
      for (const f of fs) for (const s of sp[f] || []) if (v + half > s[0] && v - half < s[1]) return false;
      return true;
    };
    for (let off = 0; off <= 1.2 + 1e-6; off += 0.05) {
      for (const v of off ? [a - off, a + off] : [a]) if (v >= lo - 1e-6 && v <= hi + 1e-6 && ok(v)) return v;
    }
    return Math.max(lo, Math.min(hi, a));
  }
  /* o: { iw, id (the plate's half-sizes inside the walls), so (the lift
     core's half-size outside its walls), cz (its centre's z: 0 in the
     middle, > 0 set back against the back wall), spans (windowSpans) }
     -> { cw (the corridor's outer wall line), rooms: [{ n, side "R" | "L" |
     "B", x0, x1, z0, z1 (inside its walls), D, W, bath "lo" | "hi", deep,
     doorT, P(d, t) -> {x, z}, dir(dd, dt) -> {x, z} }], walls: [{ x0, x1,
     z0, z1, gaps: [{ a, w, door: room | null, bath }] }] } | null */
  function planHotel(o) {
    const iw = o.iw, id = o.id, so = o.so, sp = o.spans || { 0: [], 1: [], 2: [], 3: [] };
    const cz = o.cz || 0, back = cz > 0.05;                    // the core set back against the back wall
    const cw = snapA(sp, [0, 1], so + COR + HT / 2, so + COR + HT / 2 - 0.12, so + COR + HT / 2 + 0.45);
    if (iw - cw < 3.7 || (!back && id - cw < 2.9)) return null;   // no plate for rooms round a corridor
    // the side rooms: the back one starts where the corridor still reaches
    // it (its door must open onto the corridor, not into the back rooms);
    // with the core at the back wall the corridor runs the whole depth and
    // the four rooms a side share it evenly
    const zd3 = back ? snapA(sp, [2, 3], id / 2, id / 2 - 0.45, id / 2 + 0.45) : snapA(sp, [2, 3], cw - 1.5, cw - 1.9, cw - 1.3);
    const L3 = back ? 1.5 * id : zd3 + id;
    const zd1 = snapA(sp, [2, 3], -id + L3 / 3, -id + L3 / 3 - 0.45, -id + L3 / 3 + 0.45);
    const zd2 = snapA(sp, [2, 3], -id + 2 * L3 / 3, -id + 2 * L3 / 3 - 0.45, -id + 2 * L3 / 3 + 0.45);
    const xb = back ? null : snapA(sp, [1], 0, -0.7, 0.7);
    const zs = [[-id, zd1 - HT / 2], [zd1 + HT / 2, zd2 - HT / 2], [zd2 + HT / 2, zd3 - HT / 2], [zd3 + HT / 2, id]];
    const rooms = [];
    // numbered round the floor: the right side front to back, the back right
    // then left, the left side back to front
    zs.forEach(function (z, i) { rooms.push({ side: "R", x0: cw + HT / 2, x1: iw, z0: z[0], z1: z[1], bath: i === 3 ? "hi" : "lo" }); });
    if (!back) {
      rooms.push({ side: "B", x0: xb + HT / 2, x1: cw - HT / 2, z0: cw + HT / 2, z1: id, bath: "lo" });
      rooms.push({ side: "B", x0: -cw + HT / 2, x1: xb - HT / 2, z0: cw + HT / 2, z1: id, bath: "hi" });
    }
    for (let i = 3; i >= 0; i--) rooms.push({ side: "L", x0: -iw, x1: -cw - HT / 2, z0: zs[i][0], z1: zs[i][1], bath: i === 3 ? "hi" : "lo" });
    rooms.forEach(function (r, i) {
      r.n = i + 1;
      // the room's own frame: d from its door wall in, t along that wall
      if (r.side === "R") { r.D = r.x1 - r.x0; r.W = r.z1 - r.z0; r.P = function (d, t) { return { x: r.x0 + d, z: r.z0 + t }; }; r.dir = function (dd, dt) { return { x: dd, z: dt }; }; }
      else if (r.side === "L") { r.D = r.x1 - r.x0; r.W = r.z1 - r.z0; r.P = function (d, t) { return { x: r.x1 - d, z: r.z0 + t }; }; r.dir = function (dd, dt) { return { x: -dd, z: dt }; }; }
      else { r.D = r.z1 - r.z0; r.W = r.x1 - r.x0; r.P = function (d, t) { return { x: r.x0 + t, z: r.z0 + d }; }; r.dir = function (dd, dt) { return { x: dt, z: dd }; }; }
      r.deep = r.D >= 3.9;
      r.bw = 1.6; r.bd = r.deep ? 1.95 : r.D;
      // the door at the end away from the shower room
      r.doorT = r.bath === "lo" ? r.W - 0.16 - HDW / 2 : 0.16 + HDW / 2;
      // the shower room's wall (along d) and its door (the entry side)
      r.tb = r.bath === "lo" ? r.bw + HT / 2 : r.W - r.bw - HT / 2;
      r.bathDoorD = r.deep ? r.bd - 0.18 - BDW / 2 : Math.min(r.D - 0.6, 1.1);
    });
    // the corridor walls: the side lines run the plate's whole depth, the
    // back line between them; the doors in them
    const gapsOf = function (side, wantX) {
      const g = [];
      for (const r of rooms) {
        if (r.side !== side) continue;
        const p = r.P(0, r.doorT);
        g.push({ a: wantX ? p.x : p.z, w: HDW, door: r });
      }
      return g;
    };
    const walls = [
      { x0: cw - HT / 2, x1: cw + HT / 2, z0: -id, z1: id, gaps: gapsOf("R", false), corridor: true },
      { x0: -cw - HT / 2, x1: -cw + HT / 2, z0: -id, z1: id, gaps: gapsOf("L", false), corridor: true },
    ];
    if (!back) walls.push({ x0: -cw + HT / 2, x1: cw - HT / 2, z0: cw - HT / 2, z1: cw + HT / 2, gaps: gapsOf("B", true), corridor: true });
    // the party walls between the rooms
    for (const z of [zd1, zd2, zd3]) {
      walls.push({ x0: cw + HT / 2, x1: iw, z0: z - HT / 2, z1: z + HT / 2, gaps: [] });
      walls.push({ x0: -iw, x1: -cw - HT / 2, z0: z - HT / 2, z1: z + HT / 2, gaps: [] });
    }
    if (!back) walls.push({ x0: xb - HT / 2, x1: xb + HT / 2, z0: cw + HT / 2, z1: id, gaps: [] });
    // each room's shower room: a wall along d at tb (its door in it), and
    // across at bd where the room is deep enough for an entry beside it
    for (const r of rooms) {
      const a = r.P(0, r.tb), b2 = r.P(r.bd + (r.deep ? HT : 0), r.tb);
      const alongX = Math.abs(r.dir(1, 0).x) > 0.5;         // d runs along x
      const dp = r.P(r.bathDoorD, r.tb);
      walls.push(alongX
        ? { x0: Math.min(a.x, b2.x), x1: Math.max(a.x, b2.x), z0: a.z - HT / 2, z1: a.z + HT / 2, gaps: [{ a: dp.x, w: BDW, door: null, bath: r }], room: r }
        : { x0: a.x - HT / 2, x1: a.x + HT / 2, z0: Math.min(a.z, b2.z), z1: Math.max(a.z, b2.z), gaps: [{ a: dp.z, w: BDW, door: null, bath: r }], room: r });
      if (r.deep) {
        const t0 = r.bath === "lo" ? 0 : r.tb - HT / 2, t1 = r.bath === "lo" ? r.tb + HT / 2 : r.W;
        const c = r.P(r.bd + HT / 2, t0), e = r.P(r.bd + HT / 2, t1);
        walls.push(alongX
          ? { x0: c.x - HT / 2, x1: c.x + HT / 2, z0: Math.min(c.z, e.z), z1: Math.max(c.z, e.z), gaps: [], room: r }
          : { x0: Math.min(c.x, e.x), x1: Math.max(c.x, e.x), z0: c.z - HT / 2, z1: c.z + HT / 2, gaps: [], room: r });
      }
    }
    return { cw: cw, so: so, cz: cz, back: back, iw: iw, id: id, xb: xb, rooms: rooms, walls: walls };
  }
  function hotelPlanOf(b) {
    if (b._hotelPlan !== undefined) return b._hotelPlan;
    const In = b.interior;
    let plan = null;
    if (In && In.kind === "tower" && (b.storeys | 0) >= 3 && !(b.rotY && Math.abs(Math.sin(b.rotY)) > 0.01)) {
      // the lift core where the tower stood it (makeTower's b.liftShaft: a
      // helipad hotel's is set back against the back wall); a shell without
      // that record has the old core, centred, read off its keep-out
      const LS = b.liftShaft && b.liftShaft.so > 0 && Math.abs(b.liftShaft.cx || 0) < 0.05 ? b.liftShaft : null;
      const lift = (In.keepOut || []).filter(function (r) { return r.why === "lift"; })[0];
      const s = lift ? -lift.x0 - 1.4 : Math.min(In.x1, In.z1) * 0.42;
      plan = planHotel({ iw: In.x1, id: In.z1, so: LS ? LS.so : s + 0.15, cz: LS ? LS.cz || 0 : 0, spans: windowSpans(b) });
    }
    b._hotelPlan = plan;
    return plan;
  }
  // the floor and the room you are let: by the tower's own hash, as before
  function hotelLet(room) {
    const b = room.b, plan = hotelPlanOf(b);
    if (!plan) return null;
    const st = b.storeys | 0, span = Math.max(1, st - 4);
    const k = Math.min(st - 1, 3 + ((h01(b.ox, b.oz, 0x407e) * span) | 0));
    const sides = plan.rooms.filter(function (r) { return r.side !== "B"; });
    const R = sides[(h01(b.oz, b.ox, 0x5e1) * sides.length) | 0];
    const F = frame(b), fyL = k * FH + 0.1, ceilL = (k + 1) * FH - 0.1, fy = F.gy + fyL;
    room.floor = k;
    room.number = (k + 1) * 100 + R.n;
    room.letRoom = R;
    room.box = { minX: F.ox + R.x0, maxX: F.ox + R.x1, minZ: F.oz + R.z0, maxZ: F.oz + R.z1, y0: fy - 0.2, y1: F.gy + ceilL };
    // where you get up: in the bedroom, beside the bed
    const w = R.P(Math.min(R.D - 0.6, R.bd + HT + 0.45), R.bath === "lo" ? 2.45 : R.W - 2.45);
    room.wake = { x: F.ox + w.x, y: fy, z: F.oz + w.z, face: Math.atan2(R.dir(1, 0).x, R.dir(1, 0).z) };
    return { plan: plan, R: R, k: k, fyL: fyL, ceilL: ceilL, fy: fy };
  }
  /* BUILD every guest floor's walls, doors, lights and lift-lobby seat (one
     merged mesh), the let room's furniture and its door on the hinge, and
     (on a desktop) a made bed in every other room, seen through its window
     from the street. */
  function buildHotelFloors(room, own) { const it = hotelSteps(room, own); let r; do r = it.next(); while (!r.done); return r.value; }
  function* hotelSteps(room, own) {
    const b = room.b, L = hotelLet(room);
    if (!L) return false;
    const plan = L.plan, R = L.R, F = frame(b), st = b.storeys | 0;
    const kit = new Kit(), glow = new Kit();
    const phone = !!CBZ.isMobileDevice;
    const world = function (lx, lz) { return { x: F.ox + lx, z: F.oz + lz }; };
    const solid = function (x0, x1, z0, z1, y0, y1) { own.col(F.ox + x0, F.ox + x1, F.oz + z0, F.oz + z1, F.gy + y0, F.gy + y1); };
    // a box in a room's frame: centre (d, t), sizes along d and t
    const rbox = function (r, K, d, y, t, sd, h, stt, col) {
      const p = r.P(d, t), ax = Math.abs(r.dir(1, 0).x) > 0.5;
      K.box(p.x, y, p.z, ax ? sd : stt, h, ax ? stt : sd, col);
    };
    for (let k = 1; k < st; k++) {
      if (CBZ.sliceLate && CBZ.sliceLate()) yield 0;
      const fyL = k * FH + 0.1, ceilL = (k + 1) * FH - 0.1, H = ceilL - fyL, onLet = k === L.k;
      // ---- the walls, their doorways, the doors shut in them ----------------
      for (const w of plan.walls) {
        if (CBZ.sliceLate && CBZ.sliceLate()) yield 0;
        const alongX = (w.x1 - w.x0) > (w.z1 - w.z0);
        const a0 = alongX ? w.x0 : w.z0, a1 = alongX ? w.x1 : w.z1, nc = alongX ? (w.z0 + w.z1) / 2 : (w.x0 + w.x1) / 2;
        // a room's own shower-room walls: the let room's always; the others'
        // only on a desktop (seen through the windows), and never solid
        // (nobody can get into a room whose door is shut)
        const mine = w.room === R && onLet, needCol = !w.room || mine;
        if (w.room && !mine && phone) continue;
        const gaps = w.gaps.slice().sort(function (p, q) { return p.a - q.a; });
        const B = function (a, y, n, la, h, ln, col, K) { if (alongX) (K || kit).box(a, y, n, la, h, ln, col); else (K || kit).box(n, y, a, ln, h, la, col); };
        let s = a0;
        const seg = [];
        for (const gp of gaps) { if (gp.a - gp.w / 2 > s + 0.01) seg.push([s, gp.a - gp.w / 2]); s = Math.max(s, gp.a + gp.w / 2); }
        if (a1 > s + 0.01) seg.push([s, a1]);
        for (const q of seg) {
          B((q[0] + q[1]) / 2, fyL + H / 2, nc, q[1] - q[0], H, HT, PLASTER);
          if (!needCol) continue;
          if (alongX) solid(q[0], q[1], w.z0, w.z1, fyL - 0.1, ceilL); else solid(w.x0, w.x1, q[0], q[1], fyL - 0.1, ceilL);
        }
        for (const gp of gaps) {
          const gh = HDH, ga0 = gp.a - gp.w / 2, ga1 = gp.a + gp.w / 2;
          B(gp.a, fyL + gh + (H - gh) / 2, nc, gp.w, H - gh, HT, PLASTER);                // the head over it
          // casings round it, both faces
          for (const sd of [-1, 1]) {
            const nn = nc + sd * (HT / 2 + 0.01);
            B(ga0 - 0.035, fyL + gh / 2, nn, 0.07, gh, 0.02, TRIM);
            B(ga1 + 0.035, fyL + gh / 2, nn, 0.07, gh, 0.02, TRIM);
            B(gp.a, fyL + gh + 0.035, nn, gp.w + 0.14, 0.07, 0.02, TRIM);
          }
          if (gp.bath) {
            // the shower room's door, standing open into it against its wall
            const r = gp.bath, inB = r.bath === "lo" ? -1 : 1;     // into the shower room, along t
            const dirT = r.dir(0, inB), lx = (alongX ? ga0 + 0.03 : nc + dirT.x * (BDW / 2 + HT / 2)), lz = (alongX ? nc + dirT.z * (BDW / 2 + HT / 2) : ga0 + 0.03);
            kit.box(lx, fyL + 1.02, lz, alongX ? 0.04 : BDW - 0.04, 2.0, alongX ? BDW - 0.04 : 0.04, 0xd9d4ca);
            continue;
          }
          const r = gp.door;
          if (onLet && r === R) continue;                       // its door hangs on its hinge (below)
          // a door shut in its frame: the leaf, a handle each side, the room
          // number on the corridor side; the doorway is solid
          B(gp.a, fyL + (HDH - 0.02) / 2, nc, HDW - 0.04, HDH - 0.02, 0.045, WOODD);
          for (const sd of [-1, 1]) B(gp.a + HDW * 0.36, fyL + 1.0, nc + sd * 0.04, 0.12, 0.03, 0.03, BRASS);
          if (alongX) solid(ga0, ga1, w.z0, w.z1, fyL - 0.1, ceilL); else solid(w.x0, w.x1, ga0, ga1, fyL - 0.1, ceilL);
          const out = r.dir(-1, 0), pl = r.P(-HT - 0.006, r.bath === "lo" ? r.doorT - HDW / 2 - 0.22 : r.doorT + HDW / 2 + 0.22);
          kit.box(pl.x, fyL + 1.55, pl.z, Math.abs(out.x) > 0.5 ? 0.012 : 0.16, 0.1, Math.abs(out.x) > 0.5 ? 0.16 : 0.012, BRASS);
        }
      }
      // ---- a plain ceiling under the office grid (its light panels stood
      // across the room walls), the corridor's own lights under it ---------
      // (round the lift core, wherever it stands: plan.cz)
      const yc = ceilL - 0.05, so = plan.so, pcz = plan.cz || 0, piw = plan.iw, pid = plan.id, CEIL = 0xf1efe9;
      const cz0 = pcz - so, cz1 = Math.min(pid, pcz + so);
      kit.box(0, yc, (-pid + cz0) / 2, 2 * piw, 0.012, cz0 + pid, CEIL);
      if (pid - cz1 > 0.01) kit.box(0, yc, (cz1 + pid) / 2, 2 * piw, 0.012, pid - cz1, CEIL);
      kit.box((-piw - so) / 2, yc, (cz0 + cz1) / 2, piw - so, 0.012, cz1 - cz0, CEIL);
      kit.box((piw + so) / 2, yc, (cz0 + cz1) / 2, piw - so, 0.012, cz1 - cz0, CEIL);
      // ---- the corridor: a runner, lights down its middle -------------------
      const mid = plan.so + COR / 2, cw = plan.cw;
      if (plan.back) {
        // one hall down the plate from the lobby at the front windows to the
        // lift door: the runner and the lights down its middle
        const zf = -pid + 1.2, zl = cz0 - 0.3;
        kit.box(0, fyL + 0.006, (zf + zl) / 2, 1.2, 0.012, zl - zf, CARPET);
        for (let zz = zf; zz <= zl - 0.4 + 1e-6; zz += Math.max(2.4, (zl - 0.4 - zf) / 4)) glow.box(0, yc - 0.03, zz, 0.5, 0.04, 0.5, 0xf6efe0);
        for (const sx of [-1, 1]) glow.box(sx * mid, yc - 0.03, (cz0 + cz1) / 2, 0.5, 0.04, 0.5, 0xf6efe0);
      } else {
        kit.box(mid, fyL + 0.006, 0, 0.8, 0.012, 2 * cw - 1.0, CARPET);
        kit.box(-mid, fyL + 0.006, 0, 0.8, 0.012, 2 * cw - 1.0, CARPET);
        kit.box(0, fyL + 0.006, mid, 2 * mid - 0.8, 0.012, 0.8, CARPET);
        for (const p of [[mid, -2.6], [mid, 0.8], [mid, 4.0], [-mid, -2.6], [-mid, 0.8], [-mid, 4.0], [0, mid], [0, -plan.id + 1.2]]) {
          glow.box(p[0], yc - 0.03, p[1], 0.5, 0.04, 0.5, 0xf6efe0);
        }
      }
      // ---- the lift lobby: a sofa under the front windows, a plant each side
      const FU = CBZ.furnish;
      if (FU) {
        const host = function (x, y, z, w2, h2, d2, color, o) { ((o && o.emissive != null) ? glow : kit).box(x - F.ox, y - F.gy, z - F.oz, w2, h2, d2, color); return true; };
        const fy = F.gy + fyL, sz = -plan.id + 0.5;
        try { if (FU.sofa) FU.sofa(F.ox, fy, F.oz + sz, 0, { box: host, ox: 0, oz: 0, len: 1.9, tone: { cloth: 0x5a3b2a, wood: 0x2a1a10 } }); } catch (e) {}
        if (!phone) for (const sx of [-1, 1]) { try { if (FU.planter) FU.planter(F.ox + sx * (cw - 0.55), fy, F.oz + sz, 0, { box: host, ox: 0, oz: 0, kind: "tree", s: 1.0 }); } catch (e) {} }
        own.col(F.ox - 1.0, F.ox + 1.0, F.oz + sz - 0.45, F.oz + sz + 0.45, fy, fy + 0.45, { noStep: true });
      }
      // ---- a made bed in every room but yours (a desktop: the windows show them)
      if (!phone) {
        for (const r of plan.rooms) {
          if (onLet && r === R) continue;
          const bc = bedSpot(r);
          rbox(r, kit, bc.d, fyL + 0.2, bc.t, bc.wide, 0.36, 2.0, 0x3a2b1e);                    // the base
          rbox(r, kit, bc.d, fyL + 0.48, bc.t, bc.wide - 0.06, 0.2, 1.9, 0xe8e4dc);             // the mattress
          rbox(r, kit, bc.d, fyL + 0.6, bc.t + bc.foot * 0.3, bc.wide - 0.02, 0.06, 1.3, 0x2d3a4f);   // the cover
          rbox(r, kit, bc.d, fyL + 0.62, bc.t - bc.foot * 0.78, bc.wide - 0.3, 0.12, 0.34, 0xf2f2ef);  // pillows
          rbox(r, kit, bc.d, fyL + 0.55, bc.t - bc.foot * 1.04, bc.wide + 0.1, 1.1, 0.07, 0x3a2b1e);    // headboard
        }
      }
    }
    yield 0;
    own.add(kit.mesh(false, "island-hotel-floors"));
    yield 0;
    own.add(glow.mesh(true, "island-hotel-floors-glow"));
    yield 0;
    furnishLetRoom(room, own, L);
    return true;
  }
  // where a room's bed stands: its head on the party wall at the shower
  // room's end (a deep room) or on the shower room's wall (a shallow one), in
  // the window half of the room. { d, t (its middle), wide, foot (+1/-1: the
  // way from its head to its foot, along t) }
  function bedSpot(r) {
    const wide = 1.4, len = 2.0, foot = r.bath === "lo" ? 1 : -1;
    const tHead = r.deep ? (r.bath === "lo" ? 0.06 : r.W - 0.06) : r.tb + foot * (HT / 2 + 0.06);
    const d = r.deep ? r.bd + HT + (r.D - r.bd - HT) / 2 : r.D / 2 + 0.25;
    return { d: d, t: tHead + foot * len / 2, wide: wide, foot: foot, tHead: tHead, len: len };
  }
  /* THE ROOM YOU ARE LET: its furniture (city/furniture.js's kit through
     this room's host), its shower room, its door on the hinge */
  function furnishLetRoom(room, own, L) {
    const b = room.b, R = L.R, F = frame(b), fyL = L.fyL, ceilL = L.ceilL, fy = L.fy;
    const kit = new Kit(), glow = new Kit();
    const FU = CBZ.furnish;
    const host = function (x, y, z, w, h, d, color, o) {
      ((o && o.emissive != null) ? glow : kit).box(x - F.ox, y - F.gy, z - F.oz, w, h, d, color);
      if (o && o.solid) own.col(x - w / 2, x + w / 2, z - d / 2, z + d / 2, o.y0 != null ? o.y0 : y - h / 2, o.y1 != null ? o.y1 : y + h / 2, { noStep: !!o.noStep });
      return true;
    };
    const ax = Math.abs(R.dir(1, 0).x) > 0.5;
    const rb = function (K, d, y, t, sd, h, stt, col) { const p = R.P(d, t); K.box(p.x, y, p.z, ax ? sd : stt, h, ax ? stt : sd, col); };
    const rc = function (d, t, sd, stt, y0, y1) { const p = R.P(d, t), w = ax ? sd : stt, dd = ax ? stt : sd; own.col(F.ox + p.x - w / 2, F.ox + p.x + w / 2, F.oz + p.z - dd / 2, F.oz + p.z + dd / 2, fy + y0, fy + y1, { noStep: true }); };
    const yawOf = function (dd, dt) { const v = R.dir(dd, dt); return Math.atan2(v.x, v.z); };
    const wp = function (d, t) { const p = R.P(d, t); return { x: F.ox + p.x, z: F.oz + p.z }; };
    // ---- the bed, its head on the wall ----
    const bc = bedSpot(R);
    let bedRec = null, tvAt = null;
    if (FU && FU.bed) {
      const p = wp(bc.d, bc.t);
      const r = FU.bed(p.x, fy, p.z, yawOf(0, -bc.foot), { box: host, ox: 0, oz: 0, solid: true, len: bc.len, wide: bc.wide, tone: { cloth: 0x2d3a4f, wood: 0x3a2b1e, frame: 0x2e2620, duvet: 0xe9e4da, linen: 0xf2f0ea } });
      bedRec = r && r.beds && r.beds[0] ? r.beds[0] : null;
    }
    if (!bedRec && CBZ.propRegisterBed) {
      rb(kit, bc.d, fyL + 0.28, bc.t, bc.wide, 0.55, bc.len, 0xe8e4dc);
      rc(bc.d, bc.t, bc.wide, bc.len, 0, 0.55);
      const p = wp(bc.d, bc.t), hd = R.dir(0, -bc.foot);
      bedRec = CBZ.propRegisterBed(p.x, fy, p.z, hd.x, hd.z, bc.len - 0.1, fy + 0.55, "bed", null);
    }
    // ---- a nightstand and its lamp on the window side of the head ----
    {
      const nd = Math.min(R.D - 0.24, bc.d + bc.wide / 2 + 0.25), nt = bc.tHead + bc.foot * 0.24;
      rb(kit, nd, fyL + 0.27, nt, 0.4, 0.54, 0.4, 0x4a3324);
      rb(kit, nd, fyL + 0.56, nt, 0.42, 0.03, 0.42, 0x6f5139);
      rb(kit, nd, fyL + 0.6, nt, 0.1, 0.05, 0.1, 0x3a3a3a);
      rb(kit, nd, fyL + 0.72, nt, 0.02, 0.2, 0.02, 0x3a3a3a);
      rb(glow, nd, fyL + 0.86, nt, 0.22, 0.18, 0.22, 0xf3dcae);
      rc(nd, nt, 0.4, 0.4, 0, 0.58);
    }
    // ---- the TV on its cabinet on the far wall, facing the bed ----
    {
      const tvT = bc.foot > 0 ? R.W - 0.24 : 0.24, f = -bc.foot;              // (f: the way the screen faces, along t)
      const td = R.deep ? bc.d : Math.min(R.D - 0.75, bc.d);
      rb(kit, td, fyL + 0.25, tvT, 1.3, 0.5, 0.45, 0x3b2c22);
      rb(kit, td, fyL + 0.51, tvT, 1.32, 0.03, 0.47, 0x2a1f18);
      rb(kit, td, fyL + 1.22, tvT - f * 0.17, 1.12, 0.64, 0.05, 0x0e1013);
      rb(kit, td, fyL + 1.22, tvT - f * 0.142, 1.06, 0.58, 0.005, 0x050608);
      { const q = wp(td, tvT - f * 0.139), n = R.dir(0, f); tvAt = { world: true, x: q.x, y: F.gy + fyL + 1.22, z: q.z, nx: n.x, nz: n.z, w: 1.06, h: 0.58, kind: "motel" }; }
      rc(td, tvT, 1.3, 0.45, 0, 0.53);
    }
    // ---- a chair and a small table at the window, past the bed's foot ----
    if (FU && FU.chair) {
      const ct = bc.tHead + bc.foot * (bc.len + 0.55), cd = R.D - 0.42;
      if (R.deep && (bc.foot > 0 ? ct + 0.75 < R.W - 0.5 : ct - 0.75 > 0.5)) {
        rb(kit, cd, fyL + 0.36, ct + bc.foot * 0.45, 0.5, 0.03, 0.5, 0x6f5139);
        rb(kit, cd, fyL + 0.18, ct + bc.foot * 0.45, 0.05, 0.36, 0.05, 0x3a2b1e);
        const p = wp(cd - 0.05, ct);
        try { FU.chair(p.x, fy, p.z, yawOf(-1, 0), { box: host, ox: 0, oz: 0, tone: { cloth: 0x6b3a32, wood: 0x3a2b1e } }); } catch (e) {}
      }
    }
    // ---- a luggage rack in the entry, against the shower room's wall ----
    {
      const lt = R.bath === "lo" ? R.tb + HT / 2 + 0.3 : R.tb - HT / 2 - 0.3, ld = R.deep ? 0.55 : 0.35;
      if (R.deep || R.bathDoorD - BDW / 2 > 0.95) {
        for (const e of [-0.28, 0.28]) rb(kit, ld + e, fyL + 0.22, lt, 0.03, 0.44, 0.5, 0x3a2b1e);
        rb(kit, ld, fyL + 0.45, lt, 0.7, 0.03, 0.5, 0x6f5139);
        rb(kit, ld, fyL + 0.62, lt, 0.55, 0.3, 0.36, 0x1f3a5a);              // a suitcase on it
      }
    }
    // ---- the shower room: tiles, a shower in the window corner of it, the WC, the basin ----
    {
      const t0 = R.bath === "lo" ? 0 : R.tb + HT / 2, t1 = R.bath === "lo" ? R.tb - HT / 2 : R.W, tm = (t0 + t1) / 2, tw = t1 - t0;
      rb(kit, R.bd / 2, fyL + 0.006, tm, R.bd, 0.012, tw, 0xd9dcd8);
      // the shower: a tray and a glass screen at the far end from the door wall
      const sd0 = R.deep ? 0 : R.bd - 0.95;
      const sdC = R.deep ? 0.47 : R.bd - 0.47;
      rb(kit, sdC, fyL + 0.04, tm, 0.9, 0.08, tw - 0.06, 0xf2f2ef);
      rb(kit, R.deep ? 0.95 : sd0, fyL + 1.0, tm + (R.bath === "lo" ? -1 : 1) * tw * 0.2, 0.02, 1.9, tw * 0.55, 0xb9c4c9);
      rb(kit, sdC, fyL + 1.95, R.bath === "lo" ? t0 + 0.08 : t1 - 0.08, 0.06, 0.06, 0.06, 0xc9cdd1);
      // the WC on the outer side wall, the basin by the door with its mirror
      const wcD = R.deep ? R.bd - 0.45 : Math.max(R.bathDoorD + BDW / 2 + 0.4, R.bd * 0.45);
      const wallT = R.bath === "lo" ? t0 : t1, inT = R.bath === "lo" ? 1 : -1;
      rb(kit, wcD, fyL + 0.2, wallT + inT * 0.35, 0.38, 0.4, 0.5, 0xf2f2ef);
      rb(kit, wcD, fyL + 0.62, wallT + inT * 0.08, 0.42, 0.42, 0.16, 0xf2f2ef);
      rc(wcD, wallT + inT * 0.3, 0.42, 0.6, 0, 0.45);
      const bsD = R.deep ? R.bd - 0.04 - 0.25 : 0.3, bsT = R.bath === "lo" ? Math.max(t0 + 0.35, R.tb - HT / 2 - 0.55) : Math.min(t1 - 0.35, R.tb + HT / 2 + 0.55);
      if (R.deep) {
        // the basin on the shower room's back wall (the bedroom side), off the WC
        rb(kit, R.bd - 0.28, fyL + 0.42, wallT + inT * 0.95, 0.42, 0.84, 0.5, 0xf2f2ef);
        rb(kit, R.bd - 0.03, fyL + 1.45, wallT + inT * 0.95, 0.02, 0.6, 0.5, 0xb9c4c9);
        rc(R.bd - 0.28, wallT + inT * 0.95, 0.44, 0.52, 0, 0.86);
      } else {
        rb(kit, bsD, fyL + 0.42, bsT, 0.5, 0.84, 0.42, 0xf2f2ef);
        rb(kit, 0.03, fyL + 1.45, bsT, 0.02, 0.6, 0.5, 0xb9c4c9);
        rc(bsD, bsT, 0.5, 0.44, 0, 0.86);
      }
      const lc = R.P(R.bd / 2, tm);
      glow.box(lc.x, ceilL - 0.08, lc.z, 0.3, 0.04, 0.3, 0xf6efe0);
    }
    // ---- a runner at the foot of the bed, the ceiling light ----
    rb(kit, bc.d, fyL + 0.006, bc.tHead + bc.foot * (bc.len + 0.35), bc.wide + 0.3, 0.012, 0.5, 0x6b3a32);
    { const c = R.P(R.deep ? (R.bd + R.D) / 2 : R.D / 2, R.bath === "lo" ? (R.tb + R.W) / 2 : R.tb / 2); glow.box(c.x, ceilL - 0.08, c.z, 0.4, 0.04, 0.4, 0xf6efe0); }
    const inRoom = kit.mesh(false, "island-hotel-room"); own.add(inRoom);
    if (tvAt && inRoom && CBZ.tv && CBZ.tv.spot) CBZ.tv.spot(Object.assign(tvAt, { host: inRoom }));
    own.add(glow.mesh(true, "island-hotel-room-glow"));

    // ---- THE DOOR: a leaf on its hinge, shut unless you hold the key ----
    const dc = R.P(-HT / 2, R.doorT), into = R.dir(1, 0), along = R.dir(0, 1);
    const yaw = Math.atan2(into.x, into.z);               // the pivot's +z into the room, its +x along the wall
    const ex = Math.cos(yaw), ez = -Math.sin(yaw);        // (the leaf's own +x in the building frame)
    const leafMat = new THREE.MeshLambertMaterial({ color: WOODD });
    leafMat.name = "island-hotel-door";
    if (CBZ.islandRoomLight) CBZ.islandRoomLight(leafMat, false);
    const outer = new THREE.Group();
    outer.position.set(dc.x - ex * (HDW / 2 - 0.01), fyL, dc.z - ez * (HDW / 2 - 0.01));
    outer.rotation.y = yaw;
    const pivot = new THREE.Group();
    outer.add(pivot);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(HDW - 0.02, HDH - 0.02, 0.045), leafMat);
    leaf.position.set((HDW - 0.02) / 2, (HDH - 0.02) / 2, 0);
    leaf.castShadow = true; leaf.receiveShadow = true;
    pivot.add(leaf);
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.1), new THREE.MeshLambertMaterial({ color: BRASS }));
    knob.position.set(HDW - 0.14, 1.0, 0);
    pivot.add(knob);
    own.add(outer);
    // its number plate beside it on the corridor side
    void along;
    const g0 = { x: dc.x - Math.abs(ex) * HDW / 2, z: dc.z - Math.abs(ez) * HDW / 2 }, g1 = { x: dc.x + Math.abs(ex) * HDW / 2, z: dc.z + Math.abs(ez) * HDW / 2 };
    const dcol = own.col(F.ox + Math.min(g0.x, g1.x) - (ax ? HT / 2 + 0.02 : 0), F.ox + Math.max(g0.x, g1.x) + (ax ? HT / 2 + 0.02 : 0),
      F.oz + Math.min(g0.z, g1.z) - (ax ? 0 : HT / 2 + 0.02), F.oz + Math.max(g0.z, g1.z) + (ax ? 0 : HT / 2 + 0.02), fy, fy + HDH);
    const atP = R.P(-HT - 0.3, R.doorT), inP = R.P(0.6, R.doorT);
    room.door = { pivot: pivot, col: dcol, y0: dcol.y0, y1: dcol.y1, open: false, t: 0,
      at: { x: F.ox + atP.x, y: fy + 1.2, z: F.oz + atP.z }, inside: { x: F.ox + inP.x, y: fy + 1.2, z: F.oz + inP.z } };
    if (bedRec) { own.recs.push(bedRec); room.beds = [bedRec]; }
    return true;
  }

  /* ---- A MOTEL'S ROOM ---------------------------------------------------
     Every Isles island's motel is built as one (world/island_lots.js: a row
     of rooms off a gallery): the office lets the room of the row whose door
     is on its hinge; its bed is the bed in that room; the door opens for
     you. (A motel that was a house's bedroom upstairs is gone: the plan
     lays every island's motel as that place, world/island_plan.js.) */
  function motelRoom(room, A) {
    const I = A && A.island;
    const M = room.b && room.b.motel;
    if (!(M && M.rooms && M.rooms[M.rent])) return false;
    const R = M.rooms[M.rent], B = R.box;
    const beds = (I && I.beds || []).filter(function (r) {
      return r.b === room.b && r.rec && r.x > B.minX && r.x < B.maxX && r.z > B.minZ && r.z < B.maxZ && Math.abs(r.y - R.y) < 1;
    });
    if (!beds.length) return false;
    room.beds = beds.map(function (r) { return r.rec; });
    room.floor = R.k; room.number = R.n;
    room.door = R.door || null;
    room.box = B;
    const r0 = beds[0];
    room.wake = { x: r0.x - r0.hz * 1.0, y: r0.y, z: r0.z + r0.hx * 1.0, face: Math.atan2(-r0.hx, -r0.hz) };
    return true;
  }

  function isIslandBldDown(b) {
    if (!b) return false;
    if (b.fallen || b._tornDown) return true;
    if (CBZ.isBuildingDown && CBZ.isBuildingDown(null, b)) return true;
    const g0 = b.group;
    if (g0 && g0.userData && (g0.userData._cbzDown || g0.userData._cbzGroupHidden)) return true;
    return false;
  }
  // (made while he walks up to it: disaster_arena.js CBZ.sliceLater; `now`: he is letting it)
  function ensureHotelRoom(room, now) {
    if (room && room._roomJob && !room._roomJob.over) { if (now) room._roomJob.now(); return true; }
    if (!room || !room._roomPending || !room.b || isIslandBldDown(room.b) || !room.own || room.own.done) return false;
    room._roomPending = false;
    const c0 = room.own.cols.length, m0 = room.own.meshes.length;
    room._roomJob = CBZ.sliceLater(hotelSteps(room, room.own), {
      alive: function () { return !isIslandBldDown(room.b) && !room.own.done; },
      over: function () { hotelStands(room, c0, m0); },
    });
    if (now) room._roomJob.now();
    return true;
  }
  function hotelStands(room, c0, m0) {
    const newCols = room.own.cols.slice(c0);
    if (newCols.length) {
      if (CBZ.colliderAddMany) CBZ.colliderAddMany(newCols);
      else { for (const c of newCols) CBZ.colliders.push(c); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    }
    for (const r of room.beds) { r.isMine = mineFn(room); r.lodging = room; }
    if (CBZ.gpuOnlyAttrs) {
      for (let i = m0; i < room.own.meshes.length; i++) {
        const m = room.own.meshes[i];
        if (!m) continue;
        m.traverse(function (o) {
          if (o.isMesh && o.geometry && !o.geometry._shared && !(o.name && /glass|lit|sign/.test(o.name))) {
            CBZ.gpuOnlyAttrs(o.geometry, ["normal", "color"]);
          }
        });
      }
    }
    return true;
  }

  /* ---- FIT A VENUE ------------------------------------------------------- */
  function fit(b, A) {
    const use = useOf(b);
    if (!b || (use !== "hotel" && use !== "motel") || S.fitted.has(b) || isIslandBldDown(b) || !b.group) return null;
    S.fitted.add(b);
    const room = { b: b, A: A || null, use: use, seed: (h01(b.ox, b.oz, 0x1d9) * 997) | 0, beds: [], door: null,
      post: null, postL: null, posts: null, front: null, own: new Own(b.group), price: 0, site: null, _roomPending: false };
    const pr = PRICE[use];
    room.price = pr[0] === pr[1] ? pr[0] : pr[0] + 5 * Math.round(h01(b.oz, b.ox, 0x9e1) * (pr[1] - pr[0]) / 5);
    try {
      room.site = b._lodgeSite || deskSite(b);
      if (room.site) buildDesk(room, room.own);
      if (use === "hotel") {
        // the office tower's desks on its first floors go: the floors are the hotel's
        const IV = CBZ.islandVenue;
        if (IV && IV.clear) for (let k = 1; k < Math.min(3, b.storeys | 0); k++) { try { IV.clear(b, k); } catch (e) {} }
        if (CBZ.isMobileDevice) { if (hotelLet(room)) room._roomPending = true; }
        else buildHotelFloors(room, room.own);
      } else if (A) motelRoom(room, A);
    } catch (e) { console.error("[island lodging]", e); }
    room.own.attach();
    for (const r of room.beds) { r.isMine = mineFn(room); r.lodging = room; }
    // THE PEOPLE AT THE DESK: the island's own (CBZ.islandVenue.staff, a city
    // ped held on his spot behind the counter): the clerk by day, the night
    // porter through the night. The desk never shuts.
    const IV = CBZ.islandVenue;
    if (room.postL && IV && IV.staff) {
      const look = function (Pp, p) {
        const Pl = CBZ.player && CBZ.player.pos;
        return Pl && Math.hypot(Pl.x - p.pos.x, Pl.z - p.pos.z) < 7 ? { x: Pl.x, z: Pl.z } : null;
      };
      const q = room.postL;
      room.posts = [
        IV.staff(b, q.lx, q.lz, q.face, { job: use === "hotel" ? "receptionist" : "motel clerk", hours: [7, 23], near: 110, look: look }),
        IV.staff(b, q.lx, q.lz, q.face, { job: "night porter", hours: [23, 7], near: 110, look: look }),
      ].filter(Boolean);
    }
    S.rooms.push(room);
    adopt(room);
    // the room you paid for, on an island built again since: still yours
    const R = S.rent;
    if (R && !R.room && R.where === placeKey(room)) { R.room = room; ensureHotelRoom(room, true); }
    return room;
  }
  function placeKey(room) { return roomKey(room); }
  function mineFn(room) { return function () { return rented(room); }; }
  /* THE ROOM IS STILL YOURS WHEN ITS ISLAND IS NOT STANDING. A rental is kept
     as plain data (island id + lot id, the checkout, where you get up) while
     its building is not in the world: an island streamed out behind you, or
     a game loaded from the save (world/isles_save.js), and given back to the
     room when that building is fitted again. */
  function roomKey(room) {
    const b = room && room.b;
    if (!b) return null;
    const A = room.A || (CBZ.islandVenue && CBZ.islandVenue.island && CBZ.islandVenue.island(b) && CBZ.islandVenue.island(b).arena);
    const iid = (A && A.id) || "isle";
    return iid + ":" + (b.planId != null ? b.planId : (Math.round(b.ox) + "," + Math.round(b.oz)));
  }
  function adopt(room) {
    const K = S.keep;
    if (!K) return;
    const rk = roomKey(room);
    if (K.moved && rk && K.key.slice(0, K.key.lastIndexOf(":") + 1) === rk.slice(0, rk.lastIndexOf(":") + 1)) K.key = rk;
    if (K.key !== rk) return;
    S.keep = null;
    if (!(dayNow() < K.until)) return;
    ensureHotelRoom(room, true);
    S.rent = { room: room, until: K.until, key: keyName(room), where: placeKey(room) };
    // (a game loaded from the save: the key comes back with the night)
    if (!hasKey(S.rent)) giveKey(S.rent);
    if (K.wake) S.wake = { room: room, at: K.wake };
  }
  function keepOf() {
    if (S.rent && !S.rent.room && S.rent.where) return { key: S.rent.where, until: S.rent.until, wake: null };
    if (S.rent && S.rent.room) {
      return { key: roomKey(S.rent.room), until: S.rent.until,
        wake: S.wake && S.wake.room === S.rent.room && S.wake.at ? { x: S.wake.at.x, y: S.wake.at.y, z: S.wake.at.z, face: S.wake.at.face || 0 } : null };
    }
    return S.keep && dayNow() < S.keep.until ? S.keep : null;
  }
  function drop(room) {
    const i = S.rooms.indexOf(room);
    if (i >= 0) S.rooms.splice(i, 1);
    room.own.dispose();
    // (the island going does not end your night: the rental waits for the
    // venue to stand again, the key stays in your pocket)
    if (S.rent && S.rent.room === room) S.rent.room = null;
    if (room.clerk) { room.clerk._lodgeClerk = null; room.clerk = null; }
    room.posts = null;          // (their posts go with the venue: island_venue.js unposts them)
  }
  /* THE VENUE SEAM (world/island_venue.js) is the one path: a hotel's lobby
     is dressed and its desk and room fitted while its island joins the
     world, a motel's office and room the same; the dispose gives it back. */
  function hookVenue() {
    const V = CBZ.islandVenue;
    if (!V || typeof V.on !== "function") return;
    for (const use of ["hotel", "motel"]) {
      V.on(use, function (b, lot, job) {
        if (use === "hotel") { try { dressLobby(b); } catch (e) { console.error("[hotel lobby]", e); } }
        let room = null;
        try { room = fit(b, job && job.arena ? job.arena : null); } catch (e) { console.error("[island lodging]", e); }
        return function () {
          b._lodgeSite = null;
          S.fitted.delete(b);
          if (room) drop(room);
          for (const r of S.rooms.slice()) if (r.b === b) drop(r);
        };
      });
    }
  }
  /* ---- THE HOTEL LOBBY ---------------------------------------------------
     The tower's lobby furniture out (CBZ.islandVenue.clear), the desk's
     spot chosen and kept, and the lobby round it (world/island_fitkit.js
     dress): a stone floor, a runner from the street door to the lifts, the
     sitting group on the far side (a sofa, two armchairs, the low table on
     a rug), palms in the corners, the luggage trolley by the desk, the
     hotel's name on the wall over the desk. */
  function dressLobby(b) {
    const IV = CBZ.islandVenue, FIT = CBZ.islandFit;
    if (!IV || !FIT || !FIT.dress || !b.interior || b._lodgeSite) return;
    IV.clear(b, 0);
    const site = deskSite(b);
    b._lodgeSite = site;
    const In = b.interior, F0 = IV.floor(b, 0), y = F0.yLocal;
    const keep = [];
    let signAt = null;
    if (site) {
      const n = site.n, L = site.L;
      const P = function (off, a) { return site.along === "z" ? [site.wall + n[0] * off, a] : [a, site.wall + n[1] * off]; };
      const c0 = P(0, site.a - L / 2 - 0.5), c1 = P(3.2, site.a + L / 2 + 0.9);
      keep.push({ x0: Math.min(c0[0], c1[0]), x1: Math.max(c0[0], c1[0]), z0: Math.min(c0[1], c1[1]), z1: Math.max(c0[1], c1[1]) });
      const sp = P(0.02, site.a);
      signAt = { lx: sp[0], lz: sp[1], ly: FIT.ceil(b, 0) - 0.5, lyaw: Math.atan2(n[0], n[1]), w: 2.0 };
      // the hotel's office safe BEHIND the counter, at its far end from the
      // trolley, its door turned to the clerk. (It stood half a metre past
      // the counter's end where any guest could walk up to it, and its
      // inside test, 0.45 m from a wall it stood 0.42 m off, always failed:
      // the safe then went to the lobby's open back corner instead.)
      if (IV.safe && !b._safeDone) {
        const q = P(0.46, site.a - L / 2 + 0.46);
        const inside = q[0] - 0.4 > In.x0 && q[0] + 0.4 < In.x1 && q[1] - 0.4 > In.z0 && q[1] + 0.4 < In.z1;
        if (inside) try { IV.safe(b, { k: 0, lx: q[0], lz: q[1], yaw: site.along === "z" ? 0 : Math.PI / 2, grade: "office", of: 6000 + 9000 * FIT.hash(b.name || "hotel"), name: "office safe" }); } catch (e) {}
        keep.push({ x0: q[0] - 0.6, x1: q[0] + 0.6, z0: q[1] - 0.6, z1: q[1] + 0.6 });
      }
    }
    const lift = (In.keepOut || []).filter(function (r) { return r.why === "lift"; })[0] || null;
    FIT.dress(b, {
      kind: "hotel-lobby", keep: keep, lights: false,
      floor: { col: 0xd8d0c0, border: 0x6b5a48 },
      sign: b.name || null, signAt: signAt, signBg: "#1a120c", signFg: "#e2c98a", signBack: 0x2a1a10,
      extra: function (D) {
        const K = D.K, R = D.R;
        // the runner from the street door to the lifts
        const zr1 = lift ? lift.z0 : R.z0 + 4;
        K.lbox(0, y + 0.011, (R.z0 + zr1) / 2, 1.4, 0.006, zr1 - R.z0 - 0.2, 0x6b1f28);
        K.lbox(0, y + 0.013, (R.z0 + zr1) / 2, 1.2, 0.006, zr1 - R.z0 - 0.4, 0x8a2a32);
        // the sitting group, on the side away from the desk
        const far = site && site.n[0] > 0 ? 1 : -1;     // desk on the -x wall: sit on the +x side
        const sx = far > 0 ? R.x1 : R.x0;
        for (const zc of [(R.z0 + R.z1) / 2, R.z0 + (R.z1 - R.z0) * 0.3, R.z0 + (R.z1 - R.z0) * 0.7]) {
          const r = { x0: far > 0 ? sx - 3.1 : sx, x1: far > 0 ? sx : sx + 3.1, z0: zc - 1.4, z1: zc + 1.4 };
          if (!D.place(r)) continue;
          const fx = -far;                                   // facing into the lobby
          K.lbox(sx + fx * 1.55, y + 0.012, zc, 2.4, 0.006, 2.4, 0x3a4a5a);
          D.furnish("sofa", sx + fx * 0.48, zc, fx > 0 ? Math.PI / 2 : -Math.PI / 2, { len: 2.1, tone: { cloth: 0x6b4a33, wood: 0x2a1a10 } });
          D.furnish("coffee", sx + fx * 1.55, zc, fx > 0 ? Math.PI / 2 : -Math.PI / 2, { len: 1.0, deep: 0.55, tone: { wood: 0x2a1a10 } });
          for (const dz of [-0.6, 0.6]) D.furnish("armchair", sx + fx * 2.6, zc + dz, fx > 0 ? -Math.PI / 2 : Math.PI / 2, { tone: { cloth: 0x3a4a5a, wood: 0x2a1a10, frame: 0x2a1a10 } });
          break;
        }
        // palms in the corners
        for (const c of [[R.x0 + 0.45, R.z0 + 0.45], [R.x1 - 0.45, R.z0 + 0.45], [R.x0 + 0.45, R.z1 - 0.45], [R.x1 - 0.45, R.z1 - 0.45]]) {
          if (D.place({ x0: c[0] - 0.4, x1: c[0] + 0.4, z0: c[1] - 0.4, z1: c[1] + 0.4 })) D.furnish("planter", c[0], c[1], 0, { kind: "tree", s: 1.3 });
        }
        // the luggage trolley by the desk
        if (site) {
          const n = site.n, a = site.a + site.L / 2 + 0.6;
          const p = site.along === "z" ? [site.wall + n[0] * 0.6, a] : [a, site.wall + n[1] * 0.6];
          if (D.place({ x0: p[0] - 0.45, x1: p[0] + 0.45, z0: p[1] - 0.45, z1: p[1] + 0.45 })) {
            K.lbox(p[0], y + 0.12, p[1], 0.9, 0.04, 0.55, 0x8a6a3a, { solid: true, y1: y + 1.9 });
            for (const sx2 of [-0.42, 0.42]) K.lbox(p[0] + (site.along === "z" ? 0 : sx2), y + 1.0, p[1] + (site.along === "z" ? sx2 : 0), 0.04, 1.8, 0.04, 0xc9a44a);
            K.lbox(p[0], y + 1.88, p[1], site.along === "z" ? 0.05 : 0.9, 0.05, site.along === "z" ? 0.9 : 0.05, 0xc9a44a);
            K.lbox(p[0], y + 0.36, p[1], 0.5, 0.44, 0.3, 0x2a3a5a);
            K.lbox(p[0], y + 0.68, p[1], 0.4, 0.2, 0.26, 0x6b2a2a);
          }
        }
      },
    });
  }

  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (_lot, b, realB) {
    const sameB = function (b1, b2) { return b1 && b2 && (b1 === b2 || (Math.abs((b1.ox || 0) - (b2.ox || 0)) < 0.05 && Math.abs((b1.oz || 0) - (b2.oz || 0)) < 0.05)); };
    for (let i = S.rooms.length - 1; i >= 0; i--) {
      const room = S.rooms[i];
      if (sameB(room.b, b) || sameB(room.b, realB) || isIslandBldDown(room.b)) drop(room);
    }
  });
  // a motel whose beds were not in the registry when it was fitted finds
  // them now; a venue that came down is nobody's room
  function upkeep() {
    const P = CBZ.player && CBZ.player.pos;
    for (let i = S.rooms.length - 1; i >= 0; i--) {
      const room = S.rooms[i];
      if (isIslandBldDown(room.b)) { drop(room); continue; }
      if (room._roomPending && P) {
        const b = room.b;
        const dx = Math.max(0, Math.abs(P.x - b.x) - (b.w || 12) / 2);
        const dz = Math.max(0, Math.abs(P.z - b.z) - (b.d || 12) / 2);
        if (dx * dx + dz * dz <= 25 * 25) ensureHotelRoom(room);
      }
      if (room.use === "motel" && !room.beds.length && room.A && motelRoom(room, room.A)) {
        for (const r of room.beds) { r.isMine = mineFn(room); r.lodging = room; }
      }
    }
  }

  /* ---- THE RENTAL -------------------------------------------------------- */
  // the room is yours tonight AND its key is in your pocket
  function rented(room) {
    const R = S.rent;
    if (!R || R.room !== room) return false;
    if (dayNow() > R.until) { endRental(); return false; }
    return hasKey(R);
  }
  function checkout() {
    // noon tomorrow, or the day after if tomorrow's noon is under six hours off
    const t = dayNow(), d = Math.floor(t), ph = t - d;
    let until = d + NOON + (ph < NOON ? 0 : 1);
    if (until - t < 0.25) until += 1;
    return until;
  }
  /* THE KEY: an inventory item while the night lasts (city/economy.js
     "Room Keycard" / "Motel Key", tagged "key": no shop stocks one) */
  function keyName(room) { return room && room.use === "motel" ? "Motel Key" : "Room Keycard"; }
  function econ() { return CBZ.cityEcon || null; }
  function hasKey(R) { const e = econ(); return !e || !R || !R.key || e.count(R.key) > 0; }
  function giveKey(R) { const e = econ(); if (e && R && R.key) e.add(R.key, 1); }
  function takeKey(R) { const e = econ(); if (e && R && R.key && e.count(R.key) > 0) e.take(R.key, 1); }
  // the night is over (noon, or you handed it in): the key goes back to the desk
  function endRental() {
    const R = S.rent;
    if (!R) return;
    S.rent = null;
    takeKey(R);
    if (R.room && R.room.door && R.room.door.open) {
      const P = CBZ.player, B = R.room.box;
      const inside = P && P.pos && B && P.pos.x > B.minX && P.pos.x < B.maxX && P.pos.z > B.minZ && P.pos.z < B.maxZ;
      if (!inside) doorSet(R.room, false);
    }
    if (CBZ.cityHudDirty) { try { CBZ.cityHudDirty(); } catch (e) {} }
  }
  function checkOut(room) {
    if (!room || !S.rent || S.rent.room !== room) return false;
    endRental();
    say(clerkOf(room), "Thank you.");
    return true;
  }
  function cash() { return (g && g.cash) || 0; }
  function spend(n) {
    if (CBZ.city && CBZ.city.spend) return CBZ.city.spend(n);
    if (cash() < n) return false;
    g.cash -= n;
    return true;
  }
  function say(who, line) { if (who && CBZ.speech && CBZ.speech.say) { try { CBZ.speech.say(who, line); } catch (e) {} } }
  const ORD = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"];
  function rent(room) {
    if (!room || rented(room)) return false;
    const clerk = clerkReady(room) ? clerkOf(room) : null;
    if (!clerk) return false;
    if (room._roomPending || room._roomJob) ensureHotelRoom(room, true);
    if (!room.beds.length) { say(clerk, "We're full tonight."); return false; }
    if (!spend(room.price)) { say(clerk, "It's $" + room.price + " a night."); return false; }
    if (S.rent) endRental();                     // one room at a time: the old key goes back
    S.rent = { room: room, until: checkout(), key: keyName(room), where: placeKey(room) };
    S.keep = null;
    giveKey(S.rent);
    const fl = (room.floor | 0) + 1;            // the street is the first floor
    if (room.use === "hotel") say(clerk, "Room " + room.number + ", " + (ORD[fl] || (fl + "th")) + " floor. Checkout's noon.");
    else say(clerk, "Upstairs. Checkout's noon.");
    if (CBZ.sfx) { try { CBZ.sfx("coin"); } catch (e) {} }
    if (CBZ.cityHudDirty) { try { CBZ.cityHudDirty(); } catch (e) {} }
    return true;
  }

  /* ---- THE CLERK: a person of the island, at his post -------------------- */
  function clerkOf(room) {
    for (const q of room.posts || []) { const p = q && q.body ? q.body() : null; if (p && !p.dead) return p; }
    return null;
  }
  function alive(p) { return !!(p && !p.dead); }
  function clerkReady(room) {
    const c = clerkOf(room);
    if (!c || !room.post || (c.ko || 0) > 0 || c._upT > 0 || c.state === "flee" || c.rage) return false;
    return Math.hypot(c.pos.x - room.post.x, c.pos.z - room.post.z) < 1.2;
  }

  /* ---- THE DOOR ---------------------------------------------------------- */
  function doorSet(room, open) {
    const D = room.door;
    if (!D || D.open === open) return;
    D.open = open;
    if (open) { D.col.y0 = -1e4; D.col.y1 = -1e4 + 0.01; }
    else { D.col.y0 = D.y0; D.col.y1 = D.y1; }
    // (a y-gate edit: the grid files boxes by x/z, nothing to re-index)
    if (CBZ.sfx) { try { CBZ.sfx(open ? "door_open" : "door_close"); } catch (e) {} }
  }
  function tickDoor(room, dt) {
    const D = room.door;
    if (!D) return;
    // a door you are not let in by closes when the night you paid for is over
    if (D.open && !rented(room)) {
      const P = CBZ.player;
      const inside = P && P.pos && room.box && P.pos.x > room.box.minX && P.pos.x < room.box.maxX && P.pos.z > room.box.minZ && P.pos.z < room.box.maxZ && P.pos.y > room.box.y0 && P.pos.y < room.box.y1;
      const near = P && P.pos && Math.hypot(P.pos.x - D.at.x, P.pos.z - D.at.z) < 1.6;
      if (!inside && !near) doorSet(room, false);
    }
    const want = D.open ? 1 : 0;
    if (D.t !== want) {
      D.t = want > D.t ? Math.min(1, D.t + dt * 2.4) : Math.max(0, D.t - dt * 2.4);
      const e = D.t * D.t * (3 - 2 * D.t);
      D.pivot.rotation.y = -e * Math.PI * 0.5;
    }
  }

  /* ---- THE VERBS (the prompt pills' acts) -------------------------------- */
  let armBed = null, armRoom = null, armDoor = null;
  CBZ.islandBedLie = function () {
    const P = CBZ.player, bed = armBed;
    if (!live() || !P || !bed || S.sleeping || P._propBed || P.dead || P.driving) return false;
    return !!(CBZ.propSleep && CBZ.propSleep(P, bed, { lieOnly: true }));
  };
  CBZ.islandBedSleep = function () {
    const P = CBZ.player, bed = P && P._propBed;
    if (!live() || !bed || S.sleeping || (CBZ.propArcActive && CBZ.propArcActive(P))) return false;
    const mine = !!(bed.isMine && bed.isMine());
    if (!mine) {
      const w = witness(bed);
      if (w) {
        if (CBZ.propWake) CBZ.propWake(P);
        trespass(w, homeOf(bed));
        return false;
      }
    }
    sleepNight(bed, mine);
    return true;
  };
  CBZ.islandLodgeRent = function () { return live() && armRoom ? rent(armRoom) : false; };
  CBZ.islandLodgeCheckout = function () { return live() && armRoom ? checkOut(armRoom) : false; };
  CBZ.islandLodgeDoor = function () {
    const room = armDoor;
    if (!live() || !room || !room.door) return false;
    if (room.door.open) { doorSet(room, false); return true; }
    if (!rented(room)) return false;
    doorSet(room, true);
    return true;
  };

  /* ---- THE NIGHT ---------------------------------------------------------- */
  function fadeEl() { return document.getElementById("fade"); }
  function sleepNight(bed, mine) {
    S.sleeping = true;
    const el = fadeEl(), was = el ? el.style.transition : "";
    if (el) { el.style.transition = "opacity .6s"; el.style.opacity = "1"; }
    setTimeout(function () {
      const P = CBZ.player;
      let res = null;
      try { res = CBZ.propRestNight ? CBZ.propRestNight(bed) : null; } catch (e) { res = null; }
      if (res && mine && P) {
        // a room that is yours: all the way back
        P.hp = P.maxHp || 100;
        if (CBZ.SURV) P.stamina = CBZ.SURV.staminaMax;
        if (CBZ.vitals && CBZ.vitals.reset) { try { CBZ.vitals.reset(P); } catch (e) {} }
        if (CBZ.trauma && CBZ.trauma.reset && CBZ.surv) { try { CBZ.trauma.reset(CBZ.surv.playerActor); } catch (e) {} }
        // ...and where you get up after a death while the room is yours
        const room = bed.lodging;
        if (room) {
          const e = CBZ.propEntryPoint ? CBZ.propEntryPoint(bed) : null;
          const at = e && e.ok ? { x: e.x, y: bed.y, z: e.z, face: Math.atan2(bed.x - e.x, bed.z - e.z) } : room.wake;
          if (at) S.wake = { room: room, at: at };
        }
      }
      if (CBZ.requestShadowUpdate) { try { CBZ.requestShadowUpdate(true); } catch (e) {} }
      else if (CBZ.renderer && CBZ.renderer.shadowMap) CBZ.renderer.shadowMap.needsUpdate = true;
      setTimeout(function () {
        if (el) el.style.opacity = "0";
        setTimeout(function () { if (el) el.style.transition = was; S.sleeping = false; }, 650);
      }, 800);
    }, 650);
  }

  /* ---- SOMEBODY'S HOUSE: the trespass ladder ----------------------------- */
  function homeOf(bed) {
    if (bed.home) return bed.home;
    if (bed.lodging) return bed.lodging.b;
    return null;
  }
  function witness(bed) {
    const BR = CBZ.brain, P = CBZ.player, bots = CBZ.bots || [];
    if (!P || !P.pos) return null;
    let best = null, bd = 1e9;
    for (const b of bots) {
      if (!b || b.dead || !b.pos || b._aboard) continue;
      const d = Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z);
      if (d > SEE.range || Math.abs((b.pos.y || 0) - P.pos.y) > 3) continue;
      let sees = true;
      if (BR && BR.perception && BR.perception.seesPoint && b._brain) {
        try { sees = BR.perception.seesPoint(b, P.pos.x, P.pos.y, P.pos.z, SEE); } catch (e) { sees = false; }
      }
      if (sees && d < bd) { bd = d; best = b; }
    }
    // THE ISLANDS' OWN PEOPLE (Gang City's street crowd: the family whose
    // house it is, the hotel's porter, whoever walks in): their eyes are the
    // street's (a forward cone, the room's own walls between)
    for (const p of CBZ.cityPeds || []) {
      if (!p || p.dead || !p.pos || p.inCar || (p.ko || 0) > 0 || p.restraint || p.surrender) continue;
      const dx = P.pos.x - p.pos.x, dz = P.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > SEE.range || d >= bd || Math.abs((p.pos.y || 0) - P.pos.y) > 3) continue;
      if (d > 0.6) {
        const ry = p.group ? p.group.rotation.y : 0;
        if ((dx / d) * Math.sin(ry) + (dz / d) * Math.cos(ry) < 0.25) continue;      // his back to you
      }
      if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(p.pos.x, (p.pos.y || 0) + 1.6, p.pos.z, P.pos.x, P.pos.y + 0.6, P.pos.z)) continue;
      bd = d; best = p;
    }
    return best;
  }
  function insideOf(b) {
    const P = CBZ.player;
    if (!b || !P || !P.pos) return false;
    return Math.abs(P.pos.x - b.x) < b.w / 2 + 0.3 && Math.abs(P.pos.z - b.z) < b.d / 2 + 0.3 &&
      P.pos.y > b.gy - 1 && P.pos.y < b.gy + b.h + 1;
  }
  function trespass(bot, b) {
    const D = CBZ.brain && CBZ.brain.demand;
    if (S.tres) endTrespass();
    // one of the island's people: the city's body for the ladder walks him
    // ("You lost?" ... "Get out." ... the throw), and it ends when you are out
    if (!bot._brain && CBZ.cityPeds && CBZ.cityPeds.indexOf(bot) >= 0 && CBZ.cityLadder && CBZ.cityLadder.begin) {
      let e = null;
      try { e = CBZ.cityLadder.begin(bot, "trespass", { inside: function () { return b ? insideOf(b) : true; } }); } catch (err) { e = null; }
      if (!e) say(bot, "Get out of my house.");
      return;
    }
    if (!D || !bot._brain) { say(bot, "Get out of my house."); return; }
    let c = null;
    try { c = D.begin(bot, playerActor(), "trespass", {}); } catch (e) { c = null; }
    if (!c) { say(bot, "Get out of my house."); return; }
    S.tres = { bot: bot, b: b, t: 0, hitT: 0, said: "", saidT: 0, lastP: null };
  }
  function endTrespass() {
    const T = S.tres;
    S.tres = null;
    if (!T) return;
    const D = CBZ.brain && CBZ.brain.demand;
    if (D && D.cancel) { try { D.cancel(T.bot); } catch (e) {} }
    if (T.bot && T.bot.state === "look") T.bot.state = "wander";
  }
  function tickTrespass(dt) {
    const T = S.tres;
    if (!T) return;
    const D = CBZ.brain && CBZ.brain.demand, b = T.bot, P = CBZ.player;
    if (!D || !alive(b) || !P || !P.pos || P.dead || T.t > 60) { endTrespass(); return; }
    T.t += dt;
    const dist = Math.hypot(P.pos.x - b.pos.x, P.pos.z - b.pos.z);
    let speed = 0;
    if (T.lastP) speed = Math.hypot(P.pos.x - T.lastP.x, P.pos.z - T.lastP.z) / Math.max(1e-3, dt);
    T.lastP = { x: P.pos.x, z: P.pos.z };
    let r = null;
    try {
      r = D.step(b, dt, { dist: dist, speed: speed, armed: false, aiming: false, attacking: false, paid: false,
        inside: T.b ? insideOf(T.b) : dist < 8 });
    } catch (e) { r = null; }
    if (!r) { endTrespass(); return; }
    T.saidT -= dt;
    if (r.say && (r.say !== T.said || T.saidT <= 0)) { say(b, r.say); T.said = r.say; T.saidT = 4; }
    const act = r.act;
    if (act === "approach" || act === "close" || act === "chase") {
      if (b.target) { b.target.set(P.pos.x, 0, P.pos.z); b.pause = 2; b.state = act === "chase" ? "flee" : "move"; b._arrived = false; }
    } else if (act === "hold" || act === "draw" || act === "aim") {
      if (b.target) { b.target.set(b.pos.x, 0, b.pos.z); b.pause = 2; }
      b.state = "look"; b._lookX = P.pos.x; b._lookZ = P.pos.z;
    } else if (act === "beat" || act === "throw" || act === "shove") {
      if (b.target) { b.target.set(P.pos.x, 0, P.pos.z); b.pause = 2; b.state = "move"; }
      T.hitT -= dt;
      if (dist < 1.4 && T.hitT <= 0 && CBZ.verbs && CBZ.verbs.strike) {
        T.hitT = 1.3;
        if (P._propBed && CBZ.propWake) CBZ.propWake(P);
        try { CBZ.verbs.strike(b, playerActor(), {}); } catch (e) {}
      }
    } else if (act === "flee") {
      b._scare = b._scare || { x: 0, z: 0, t: 0, resp: null, hold: 0 };
    }
    if (r.step === "done") endTrespass();
  }

  /* ---- THE FRAME: what is in reach, armed on the thing ------------------- */
  function sameFloor(y, P) { return Math.abs(y - P.pos.y) < 1.4; }
  function arm(dt) {
    armBed = null; armRoom = null; armDoor = null;
    const P = CBZ.player;
    if (!P || !P.pos || P.dead || P.driving || P._aircraft || S.sleeping || !CBZ.prisonPrompt) return;
    if (CBZ.propArcActive && CBZ.propArcActive(P)) return;
    // IN BED: sleep is the decision, getting up the way out
    if (P._propBed) {
      const bd = P._propBed, at = { x: bd.x, y: (bd.top || P.pos.y) + 0.6, z: bd.z };
      CBZ.prisonPrompt("isle-bed-sleep", "@islandBedSleep", "Sleep", { at: at, key: "I", bind: true, d2: -1, group: "isle-bed", row: 0 });
      if (CBZ.seatExit) CBZ.prisonPrompt("isle-bed-up", "@seatExit", "Get up", { at: at, key: "E", bind: true, d2: -1, group: "isle-bed", row: 1 });
      return;
    }
    if (P._propSeat) return;
    const A = CBZ.surv && CBZ.surv.arena;
    // the desk, while its clerk is at it
    for (const room of S.rooms) {
      if (room.A !== A || !room.front) continue;
      if (!sameFloor(room.front.y, P)) continue;
      const d = Math.hypot(P.pos.x - room.front.x, P.pos.z - room.front.z);
      if (d > DESK_REACH || !clerkReady(room)) continue;
      armRoom = room;
      // the key handed back early is the night given up
      if (S.rent && S.rent.room === room) CBZ.prisonPrompt("isle-desk-out", "@islandLodgeCheckout", "Check out", { at: room.deskTop, key: "E", bind: true, d2: d * d });
      else CBZ.prisonPrompt("isle-desk-rent", "@islandLodgeRent", "Rent $" + room.price, { at: room.deskTop, key: "E", bind: true, d2: d * d });
      break;
    }
    // a room's door: yours opens, any open one shuts
    for (const room of S.rooms) {
      const D = room.door;
      if (room.A !== A || !D || !sameFloor(D.at.y - 1.2, P)) continue;
      const d = Math.min(Math.hypot(P.pos.x - D.at.x, P.pos.z - D.at.z), Math.hypot(P.pos.x - D.inside.x, P.pos.z - D.inside.z));
      if (d > DOOR_REACH) continue;
      if (!D.open && !rented(room)) continue;
      armDoor = room;
      const inside = Math.hypot(P.pos.x - D.inside.x, P.pos.z - D.inside.z) < Math.hypot(P.pos.x - D.at.x, P.pos.z - D.at.z);
      CBZ.prisonPrompt("isle-room-door", "@islandLodgeDoor", D.open ? "Close" : "Open", { at: inside ? D.inside : D.at, key: "E", bind: true, d2: d * d });
      break;
    }
    // a bed
    const bed = CBZ.propNearestBed ? CBZ.propNearestBed(P.pos.x, P.pos.z, BED_REACH, P.pos.y) : null;
    if (bed && !bed._gone) {
      const e = CBZ.propEntryPoint ? CBZ.propEntryPoint(bed) : null;
      if (!e || e.ok) {
        armBed = bed;
        const d = Math.hypot(P.pos.x - bed.x, P.pos.z - bed.z);
        CBZ.prisonPrompt("isle-bed-lie", "@islandBedLie", "Lie down", { at: { x: bed.x, y: (bed.top || P.pos.y) + 0.35, z: bed.z }, key: "E", bind: true, d2: d * d });
      }
    }
  }

  hookVenue();
  if (CBZ.onUpdate) CBZ.onUpdate(22.5, function (dt) {
    if (!g || g.mode !== MODE) {
      if (S.tres) endTrespass();
      return;
    }
    dt = Math.min(0.1, Math.max(0, +dt || 0));
    if ((S.scanT -= dt) <= 0) { S.scanT = 0.5; try { upkeep(); } catch (e) { console.error("[island lodging]", e); } }
    const A = CBZ.surv && CBZ.surv.arena;
    for (const room of S.rooms) tickDoor(room, dt);
    if (S.rent && dayNow() > S.rent.until) endRental();
    // lying in somebody's bed where somebody can see you is the ladder
    const P = CBZ.player, bed = P && P._propBed;
    if (bed && !S.tres && !S.sleeping && !(bed.isMine && bed.isMine()) && (S.seeT = (S.seeT || 0) - dt) <= 0) {
      S.seeT = 0.5;
      const w = witness(bed);
      if (w) { if (CBZ.propWake) CBZ.propWake(P); trespass(w, homeOf(bed)); }
    }
    tickTrespass(dt);
    if (g.state === "playing") arm(dt);
  });

  /* ---- THE ISLES' RESPAWN: where you last slept, while it is yours ------- */
  function wakeSpot(A) {
    const W = S.wake;
    if (!W || !W.room || !rented(W.room) || (A && W.room.A !== A)) return null;
    return { x: W.at.x, y: W.at.y, z: W.at.z, face: W.at.face };
  }

  CBZ.islandLodging = {
    rooms: function () { return S.rooms; },
    rental: function () {
      const R = S.rent, r = R && R.room;
      return R ? { use: r ? r.use : null, number: r ? r.number : null, floor: r ? r.floor : null, until: R.until, key: R.key, keyHeld: hasKey(R), where: R.where } : null;
    },
    checkOut: checkOut,
    wakeSpot: wakeSpot,
    // the save (world/isles_save.js): the rental as plain data, and back
    snapshot: function () { const K = keepOf(); return K ? { key: K.key, until: K.until, wake: K.wake || null } : null; },
    // moved: the slice is from before the towns were re-planned (its lot id
    // is something else now): the first room fitted on the same island is it
    restore: function (K, moved) {
      S.rent = null; S.wake = null; S.keep = null;
      if (!K || typeof K.key !== "string" || !isFinite(+K.until)) return;
      S.keep = { key: K.key, until: +K.until, moved: !!moved,
        wake: !moved && K.wake && isFinite(+K.wake.x) ? { x: +K.wake.x, y: +K.wake.y || 0, z: +K.wake.z, face: +K.wake.face || 0 } : null };
      for (const room of S.rooms) adopt(room);
    },
    rent: rent,
    fit: fit,
    planHotel: planHotel,
    state: function () {
      return {
        rooms: S.rooms.map(function (r) {
          return { use: r.use, price: r.price, desk: !!r.site, door: !!r.door, beds: r.beds.length, floor: r.floor,
            number: r.number, clerk: alive(clerkOf(r)), active: !!(CBZ.surv && r.A === CBZ.surv.arena) };
        }),
        rented: !!S.rent, sleeping: S.sleeping, trespass: !!S.tres,
        beds: CBZ.propBeds ? CBZ.propBeds.length : 0,
      };
    },
  };
})();
