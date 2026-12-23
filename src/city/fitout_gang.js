/* ============================================================
   city/fitout_gang.js — THE GANG HIDEOUT, FITTED OUT.

   OWNER: "the LOGIC of Gang Life: interiors are places you DO things ... a
   back room where the gang counts money ... a drug kitchen ... NPCs live and
   work inside ... gang members in their spot ... layouts serve gameplay
   (entrances, cover, sightlines, escape routes)."

   A hideout (buildings.js "GANG-RUN HIDEOUT") is a 1-4 storey walk-up whose
   every floor is declared prog "hideout". This file is that planner, and the
   crew that works in it.

   ONE PLAN, THREE READERS. planFloor (section 1) is a PURE function of the
   building record (its size, its door, the stair core the shell reserved at
   its birth, a position hash). The lazy fit-out calls it to DRAW the storey
   when you walk up; the crew declaration (section 5) and city/occupy.js
   (CBZ.fitoutOwnAnchors) call the very same plan at world build to know where
   the lookout's chair, the count table, the cook's burners, the guards' and
   the boss's posts ARE, so a body is seated in a chair that will be drawn
   exactly there, and the gang's stash point (lot.building.stash.x/z) is the
   count table the fit-out will stand.

   EVERY STOREY IS ROOMS round one skeleton (the walls of a real building
   stack): a spine hall from the street door, a cross hall in front of the
   stair core, two rooms either side of the spine, a back band of rooms.
     GROUND   the street door opens on a lobby where the lookout sits, a steel
              mesh gate, the hall; a front room, a store with the generator,
              the kitchen where product is cut, a room of floor mattresses;
              across the back the armoury, the stash (concrete walls, a vault
              door, no way in but through the count room) and the COUNT ROOM
              beside the stairs behind a plated door. The count table IS the
              stash (interior_programs.js "countroom").
     LAB      the cook room (steel bench, burners, glassware, poly sheeting,
              a box fan in the window), packing, the chemical store, a stock
              room, a rest room, one room left as the last tenant left it.
     CRASH    bunk rooms off the corridor, a day room, lockers and WCs.
     TOP      the shot-caller's floor: a man on the stair door, his men's
              room, his family's rooms and kitchen, and his own office at the
              far end of the corridor behind a steel door: desk, safe, sofa.
   A plate too small for the halls is two rooms (planSmall).
   THE TRAP HOUSE (section 6) is the same skeleton with a front room, a
   barred hatch, the dealer's room and a stash. THE STREET FACE (section 7):
   the ground-floor glass boarded over.

   THE CREW. While a gang holds the lot (lot.building.stash.gang), 2-4 of its
   own members are DECLARED through citystaff.js (bodies minted only when you
   are near, never re-minted once shot). They are real gangs.js members: same
   kind/gang/faction/rank fields, pushed onto gang.members as garrison (the war
   director skips _occupyGarrison), so turf defence counts them, killfeed and
   provocation treat them as the set's own. They are armed; when one of them
   is woken (lootConsequence's witness, a shot, the count vanishing) the whole
   house gets up. When the lot changes hands their `alive` check fails, the
   old crew is given back, and the new holder's crew is declared.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const PI = Math.PI, HP = Math.PI / 2;
  const DOORW = 1.6;                      // buildings.js DOORW (the street door)

  /* ========================================================================
     0. PURE HELPERS — nothing here touches the scene.
     ======================================================================== */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  // identical to fitout.js's B.h, so the planner and the declaration agree
  function hsh(b, k, a, c, s) {
    return CBZ.hash01 ? CBZ.hash01((b.ox || 0) + a * 1.37 + k * 3.1, (b.oz || 0) + c * 2.11, s | 0) : 0.5;
  }
  function floorsOf(b) {
    return Array.isArray(b.floorTops) && b.floorTops.length >= 2 ? b.floorTops.length - 1 : Math.max(1, b.storeys | 0);
  }
  function topOf(b, k) {
    const t = b.floorTops;
    if (Array.isArray(t) && t[k] != null) return t[k];
    return k <= 0 ? 0.14 : k * (b.FH || 3.2);
  }
  function fyOf(b, k) { return topOf(b, k) + (k === 0 ? 0.06 : 0.05); }   // fitout.js's finished floor
  function roomOf(b, k) { return CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b, k) : null; }
  function doorOf(b) {
    const d = b.localDoor;
    return (d && d.nx != null) ? d : { x: 0, z: -b.d / 2, nx: 0, nz: 1 };
  }
  function wtOf(b) { return b.wt != null ? b.wt : 0.4; }

  // THE STAIR CORE (elevators.js CBZ.cityStairCore): stamped on the building
  // record AND its group, because the lot carries a shallow copy of the record
  // buildings.js made and the fit-out planner is handed the original. Both
  // share the group, so both readers find the same core.
  function coreOf(b) {
    if (!b) return null;
    return b._stairCore || (b.group && b.group.userData && b.group.userData.stairCore) || null;
  }

  /* ========================================================================
     1. THE PLAN (pure).

     A storey is planned in the building's DOOR FRAME:
       u = metres in from the street wall's inside face,
       v = metres across, 0 on the street door's axis, turned so the stair
           core (a back corner, its door facing the street) is on the +v side.
     The same skeleton stands on every storey, because the walls of a real
     building stack:

         u = U  +--------+--------+----------+--------+
                |   E    |   G    |    H     | STAIR  |    the back band
         cu0    +--[]----+--------+---[]-----+--mouth-+
                |            cross hall                |
         xh0    +-----------+      +------------------+
                |     C     | hall |        D         |    the middle band
         uf     +-----------+      +------------------+
                |     A     |      |        B         |    the street band
         u = 0  +-----------+-door-+------------------+
                VL        -HW      HW                VR

     What each room IS depends on the storey (see the four programs below).
     A plan is rooms (with a ledger of what stands where), partitions with
     their doors, a display list of pieces, the light fittings, and the POSTS:
     where the lookout sits, where the count is, where the cook stands, where
     a guard belongs, where the boss sits. Nothing here touches the scene.
     ======================================================================== */
  const HW = 1.5;          // half the spine hall's width
  const XH = 2.2;          // depth of the cross hall in front of the stair door
  const PT = 0.1;          // a partition's half thickness plus a finger
  const LG = 3.8;          // the lobby gate's depth in from the street wall
  const BACKW = 1.6;       // the back passage's width (ground floor, to the back door)

  function frameOf(b, r) {
    const X0 = r.x0 - 0.4, X1 = r.x1 + 0.4, Z0 = r.z0 - 0.4, Z1 = r.z1 + 0.4;    // the walls' inside faces
    const d = doorOf(b), onZ = Math.abs(d.nz) > 0.5;
    const nx = onZ ? 0 : (d.nx > 0 ? 1 : -1), nz = onZ ? (d.nz > 0 ? 1 : -1) : 0;
    const ox = onZ ? clamp(d.x, X0, X1) : (nx > 0 ? X0 : X1), oz = onZ ? (nz > 0 ? Z0 : Z1) : clamp(d.z, Z0, Z1);
    let tx = -nz, tz = nx;
    // the stair core: the plan the shell reserved at its birth (the stair
    // itself may not be built yet), else the built one
    const sp = b.stairPlan || null, core = coreOf(b), cr = (sp && sp.hole) || (core && core.rect) || null;
    let s;
    if (cr) s = (((cr.x0 + cr.x1) / 2 - ox) * tx + ((cr.z0 + cr.z1) / 2 - oz) * tz) >= 0 ? 1 : -1;
    else s = hsh(b, 0, 4, 9, 0x5c) < 0.5 ? -1 : 1;
    tx *= s; tz *= s;
    const F = { X0: X0, X1: X1, Z0: Z0, Z1: Z1, onZ: onZ, nx: nx, nz: nz, tx: tx, tz: tz, ox: ox, oz: oz };
    F.U = onZ ? Z1 - Z0 : X1 - X0;
    const a = (X0 - ox) * tx + (Z0 - oz) * tz, c = (X1 - ox) * tx + (Z1 - oz) * tz;
    F.VL = Math.min(a, c); F.VR = Math.max(a, c);
    F.pt = function (u, v) { return { x: ox + nx * u + tx * v, z: oz + nz * u + tz * v }; };
    F.uv = function (x, z) { return { u: (x - ox) * nx + (z - oz) * nz, v: (x - ox) * tx + (z - oz) * tz }; };
    F.rect = function (u0, u1, v0, v1) {
      const p = F.pt(u0, v0), q = F.pt(u1, v1);
      return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), z0: Math.min(p.z, q.z), z1: Math.max(p.z, q.z) };
    };
    // the yaw of a thing that faces (du, dv)
    F.yaw = function (du, dv) { return Math.atan2(nx * du + tx * dv, nz * du + tz * dv); };
    F.core = null;
    if (cr) {
      const p = F.uv(cr.x0, cr.z0), q = F.uv(cr.x1, cr.z1);
      F.core = { u0: Math.min(p.u, q.u), u1: Math.max(p.u, q.u), v0: Math.min(p.v, q.v), v1: Math.max(p.v, q.v) };
      const h = (sp && sp.pt && sp.D0 != null) ? sp.pt(sp.D0, sp.latMid) : (core && core.head);
      F.mouth = h ? F.uv(h.x, h.z) : { u: F.core.u0, v: (F.core.v0 + F.core.v1) / 2 };
    }
    return F;
  }

  function newPlan(b, r, k, n, kind) {
    return { b: b, k: k, n: n, kind: kind, F: frameOf(b, r), rooms: [], room: Object.create(null), walls: [],
             items: [], lights: [], post: Object.create(null), guards: [], family: [],
             res: (b.shaftRects || []).concat(b.keepRects || []), cuts: { u: [], v: [] } };
  }
  // a room between four lines (partition centre lines or the shell's inside
  // faces); its usable inside stops a partition's half thickness short
  function addRoom(P, id, use, u0, u1, v0, v1, fin) {
    const F = P.F, e = 0.011;
    const R = { id: id, use: use, cu0: u0, cu1: u1, cv0: v0, cv1: v1,
      u0: u0 < e ? u0 : u0 + PT, u1: u1 > F.U - e ? u1 : u1 - PT,
      v0: v0 < F.VL + e ? v0 : v0 + PT, v1: v1 > F.VR - e ? v1 : v1 - PT,
      taken: [], fin: fin || null };
    const q = F.rect(u0, u1, v0, v1);
    R.x0 = q.x0; R.x1 = q.x1; R.z0 = q.z0; R.z1 = q.z1;
    R.rect = { x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1 };
    P.rooms.push(R); P.room[id] = R;
    return R;
  }
  // a partition: along "u" it runs in from the street at a fixed v, along "v"
  // it runs across at a fixed u
  function addWall(P, along, at, from, to, o) {
    const w = { along: along, at: at, from: Math.min(from, to), to: Math.max(from, to), gaps: [], o: o || {} };
    P.walls.push(w);
    (along === "u" ? P.cuts.v : P.cuts.u).push(w);
    return w;
  }
  // a doorway in wall w at running coordinate c. The floor each side of it
  // stays clear in every room it opens into.
  // (A LIFT IS NOT WHERE THE PLAN SUPPOSES IT: in the trap house by the river
  // it stood at the cross hall's end, its portal half a metre before the back
  // room's door, and nobody got into ninety square metres. A door with a shaft
  // in its landing moves along its wall, no farther than the rooms it joins.)
  function doorSpot(P, w, c, wd) {
    const F = P.F, R0 = P.b.shaftRects || [], half = wd / 2, deep = 0.85, off = 0.25;
    let lo = w.from + half + 0.15, hi = w.to - half - 0.15;
    for (let i = 0; i < P.rooms.length; i++) {
      const R = P.rooms[i], u = w.along === "u", a = u ? R.cv0 : R.cu0, b = u ? R.cv1 : R.cu1, r0 = u ? R.cu0 : R.cv0, r1 = u ? R.cu1 : R.cv1;
      if ((Math.abs(a - w.at) > 0.02 && Math.abs(b - w.at) > 0.02) || c < r0 - 0.01 || c > r1 + 0.01) continue;
      lo = Math.max(lo, r0 + half + 0.15); hi = Math.min(hi, r1 - half - 0.15);
    }
    const shut = function (x) {
      const q = w.along === "u" ? F.rect(x - half, x + half, w.at - deep, w.at + deep) : F.rect(w.at - deep, w.at + deep, x - half, x + half);
      for (let i = 0; i < R0.length; i++) { const s = R0[i]; if (q.x1 > s.x0 - off && q.x0 < s.x1 + off && q.z1 > s.z0 - off && q.z0 < s.z1 + off) return true; }
      return false;
    };
    if (!shut(c)) return c;
    for (let d = 0.2; d < hi - lo; d += 0.2) for (let k = -1; k <= 1; k += 2) { const x = c + k * d; if (x >= lo && x <= hi && !shut(x)) return x; }
    return c;
  }
  function addDoor(P, w, c, wd, type, o) {
    const g = Object.assign({ c: c, w: wd || 1.0, type: type || "open" }, o || {});
    w.gaps.push(g);
    const half = g.w / 2 + 0.25, reach = 1.35;
    for (let i = 0; i < P.rooms.length; i++) {
      const R = P.rooms[i];
      if (w.along === "u") {
        if (c < R.cu0 - 0.01 || c > R.cu1 + 0.01) continue;
        if (Math.abs(R.cv0 - w.at) < 0.02) rFloor(R, c - half, c + half, w.at, w.at + reach, true);
        if (Math.abs(R.cv1 - w.at) < 0.02) rFloor(R, c - half, c + half, w.at - reach, w.at, true);
      } else {
        if (c < R.cv0 - 0.01 || c > R.cv1 + 0.01) continue;
        if (Math.abs(R.cu0 - w.at) < 0.02) rFloor(R, w.at, w.at + reach, c - half, c + half, true);
        if (Math.abs(R.cu1 - w.at) < 0.02) rFloor(R, w.at - reach, w.at, c - half, c + half, true);
      }
    }
    return g;
  }
  function rTake(R, u0, u1, v0, v1) { R.taken.push([Math.min(u0, u1), Math.max(u0, u1), Math.min(v0, v1), Math.max(v0, v1)]); }
  // floor nothing may stand on, but a body may: a door's (door), what is kept before a piece
  function rFloor(R, u0, u1, v0, v1, door) { rTake(R, u0, u1, v0, v1); const t = R.taken[R.taken.length - 1]; t.way = true; t.door = !!door; }
  /* THE WAY THROUGH A ROOM. The sofa's crate, an armchair and the card table
     each stood on free floor, and between them they left 0.77 m on the only
     way to the back door of the front room: in eight of Frontier's fifteen
     crew houses the back half, 66 m2 with the crew's money in it, could not
     be walked into. How much of the floor a body's middle can stand on
     (0.41 off everything) is cut off from the doors by a piece on q. */
  const GC = 0.17, GB = 0.41;
  function cutOff(P, R, q) {
    let S = R._sg;
    if (!S || S.n !== R.taken.length) {
      const nu = Math.floor((R.u1 - R.u0 - 2 * GB) / GC) + 1, nv = Math.floor((R.v1 - R.v0 - 2 * GB) / GC) + 1;
      S = R._sg = { n: R.taken.length, nu: nu, nv: nv, G: nu > 1 && nv > 1 ? new Uint8Array(nu * nv) : null, seeds: [] };
      if (S.G) {
        for (const t of R.taken) if (!t.way) gLay(R, S, t, 1);
        if (P.F.core) gLay(R, S, [P.F.core.u0, P.F.core.u1, P.F.core.v0, P.F.core.v1], 1);
        const seed = function (u, v) { const i = clamp(Math.round((u - R.u0 - GB) / GC), 0, nu - 1), j = clamp(Math.round((v - R.v0 - GB) / GC), 0, nv - 1); if (!S.G[i * nv + j]) S.seeds.push(i * nv + j); };
        if (P.k === 0 && R.u0 < 0.5 && R.v0 < 0 && R.v1 > 0) seed(0.9, 0);
        for (const t of R.taken) if (t.door) seed((t[0] + t[1]) / 2, (t[2] + t[3]) / 2);
        if (S.seeds.length) gWalk(S, S.seeds, 1, 4);
      }
    }
    const G = S.G;
    if (!G || !S.seeds.length) return 0;
    for (let c = 0; c < G.length; c++) G[c] &= 5;
    gLay(R, S, q, 2);
    const from = S.seeds.find(function (c) { return !(G[c] & 2); });
    if (from != null) gWalk(S, [from], 3, 16);
    let lost = 0;
    for (let c = 0; c < G.length; c++) if ((G[c] & 4) && !(G[c] & 18)) lost++;
    return lost * GC * GC;
  }
  function gLay(R, S, q, v) {
    const i0 = Math.max(0, Math.ceil((q[0] - R.u0 - 2 * GB) / GC)), i1 = Math.min(S.nu - 1, Math.floor((q[1] - R.u0) / GC));
    const j0 = Math.max(0, Math.ceil((q[2] - R.v0 - 2 * GB) / GC)), j1 = Math.min(S.nv - 1, Math.floor((q[3] - R.v0) / GC));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) S.G[i * S.nv + j] |= v;
  }
  function gWalk(S, from, bar, mark) {
    const G = S.G, nv = S.nv, nu = S.nu, no = bar | mark, Q = [];
    for (const c of from) if (!(G[c] & no)) { G[c] |= mark; Q.push(c); }
    while (Q.length) {
      const c = Q.pop(), i = (c / nv) | 0, j = c - i * nv;
      if (i > 0 && !(G[c - nv] & no)) { G[c - nv] |= mark; Q.push(c - nv); }
      if (i < nu - 1 && !(G[c + nv] & no)) { G[c + nv] |= mark; Q.push(c + nv); }
      if (j > 0 && !(G[c - 1] & no)) { G[c - 1] |= mark; Q.push(c - 1); }
      if (j < nv - 1 && !(G[c + 1] & no)) { G[c + 1] |= mark; Q.push(c + 1); }
    }
  }
  function rFree(P, R, u0, u1, v0, v1) {
    if (u0 < R.u0 - 0.001 || u1 > R.u1 + 0.001 || v0 < R.v0 - 0.001 || v1 > R.v1 + 0.001) return false;
    for (let i = 0; i < R.taken.length; i++) {
      const t = R.taken[i];
      if (u1 > t[0] + 0.02 && u0 < t[1] - 0.02 && v1 > t[2] + 0.02 && v0 < t[3] - 0.02) return false;
    }
    // the street door's walk-in lane (nobody parks a sofa 3 m in from the door)
    if (P.k === 0 && u0 < 5.3 && v1 > -(DOORW / 2 + 0.25) && v0 < DOORW / 2 + 0.25) return false;
    // the stair core, its landing, a lift chase
    const q = P.F.rect(u0, u1, v0, v1);
    for (let i = 0; i < P.res.length; i++) {
      const s = P.res[i];
      if (q.x1 > s.x0 - 0.12 && q.x0 < s.x1 + 0.12 && q.z1 > s.z0 - 0.12 && q.z0 < s.z1 + 0.12) return false;
    }
    return true;
  }
  // where a piece ended up: its centre in both frames, the way it faces
  // (fx, fz building-local, axis-aligned), `ax` = its long side runs along
  // local x
  function placed(P, u, v, du, dv, len, deep) {
    const F = P.F, p = F.pt(u, v);
    const fx = Math.round(F.nx * du + F.tx * dv), fz = Math.round(F.nz * du + F.tz * dv);
    return { u: u, v: v, x: p.x, z: p.z, du: du, dv: dv, fx: fx, fz: fz, yaw: Math.atan2(fx, fz), ax: fx === 0, len: len, deep: deep };
  }
  // A PIECE AGAINST A WALL of room R. side: "u0" the wall nearest the street,
  // "u1" the far one, "v0" / "v1" the two across. len runs along the wall,
  // deep comes off it. o.at = where along the wall you would like it, o.front
  // = floor kept clear in front (o.keep: nothing else may use that floor
  // either), o.gap = stand-off from the wall. The first free spot outward
  // from o.at wins; it is ledgered and returned facing into the room.
  function rWall(P, R, side, len, deep, o) {
    o = o || {};
    const onU = side === "u0" || side === "u1";           // wall at a fixed u: the piece runs along v
    const lo = onU ? R.v0 : R.u0, hi = onU ? R.v1 : R.u1;
    const at = R[side], dir = (side === "u0" || side === "v0") ? 1 : -1;
    const gap = o.gap == null ? 0.03 : o.gap, front = o.front || 0;
    if (hi - lo < len + 0.1) return null;
    const pref = clamp(o.at == null ? (lo + hi) / 2 : o.at, lo + len / 2 + 0.05, hi - len / 2 - 0.05);
    const step = 0.35, n = Math.ceil((hi - lo) / step);
    // the first free place that cuts no floor off, else the one that cuts least
    let least = null, leastA = 1e9;
    const stand = function (c) {
      const a0 = at + dir * gap, a1 = at + dir * (gap + deep), a2 = at + dir * (gap + deep + front);
      if (onU) rTake(R, a0, a1, c - len / 2, c + len / 2); else rTake(R, c - len / 2, c + len / 2, a0, a1);
      if (o.keep && front > 0) { if (onU) rFloor(R, a1, a2, c - len / 2, c + len / 2); else rFloor(R, c - len / 2, c + len / 2, a1, a2); }
      const mid = at + dir * (gap + deep / 2);
      return placed(P, onU ? mid : c, onU ? c : mid, onU ? dir : 0, onU ? 0 : dir, len, deep);
    };
    for (let i = 0; i <= 2 * n; i++) {
      const c = pref + (i === 0 ? 0 : ((i & 1) ? 1 : -1) * Math.ceil(i / 2) * step);
      if (c < lo + len / 2 + 0.04 || c > hi - len / 2 - 0.04) continue;
      const a0 = at + dir * gap, a1 = at + dir * (gap + deep), a2 = at + dir * (gap + deep + front);
      const q = onU ? [Math.min(a0, a2), Math.max(a0, a2), c - len / 2, c + len / 2] : [c - len / 2, c + len / 2, Math.min(a0, a2), Math.max(a0, a2)];
      if (!rFree(P, R, q[0], q[1], q[2], q[3])) continue;
      const off = cutOff(P, R, onU ? [Math.min(a0, a1), Math.max(a0, a1), c - len / 2, c + len / 2] : [c - len / 2, c + len / 2, Math.min(a0, a1), Math.max(a0, a1)]);
      if (off <= 0.5) return stand(c);
      if (off < leastA) { leastA = off; least = c; }
    }
    return least == null || o.whole ? null : stand(least);
  }
  function rAny(P, R, sides, len, deep, o) {
    const w = Object.assign({}, o, { whole: true });
    for (let i = 0; i < sides.length; i++) { const g = rWall(P, R, sides[i], len, deep, w); if (g) return g; }
    for (let i = 0; i < sides.length; i++) { const g = rWall(P, R, sides[i], len, deep, o); if (g) return g; }
    return null;
  }
  // A FREE-STANDING PIECE su (along u) by sv (along v), as near o.at as it
  // fits with o.pad of floor round it
  const MID_OFFS = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6],
    [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2], [1.2, 1.2], [-1.2, 1.2], [1.2, -1.2], [-1.2, -1.2], [1.8, 0], [-1.8, 0], [0, 1.8], [0, -1.8],
    [2.4, 0], [-2.4, 0], [0, 2.4], [0, -2.4]];
  function rMid(P, R, su, sv, o) {
    o = o || {};
    const pad = o.pad || 0;
    const pu = o.at ? o.at[0] : (R.u0 + R.u1) / 2, pv = o.at ? o.at[1] : (R.v0 + R.v1) / 2;
    if (R.u1 - R.u0 < su + 2 * pad + 0.1 || R.v1 - R.v0 < sv + 2 * pad + 0.1) return null;
    let least = null, leastA = 1e9;
    const stand = function (u, v) {
      rTake(R, u - su / 2, u + su / 2, v - sv / 2, v + sv / 2);
      const p = P.F.pt(u, v);
      // `ax`: the piece's u side runs along local x
      return { u: u, v: v, x: p.x, z: p.z, ax: !P.F.onZ, su: su, sv: sv };
    };
    for (let i = 0; i < MID_OFFS.length; i++) {
      const u = clamp(pu + MID_OFFS[i][0], R.u0 + su / 2 + pad + 0.02, R.u1 - su / 2 - pad - 0.02);
      const v = clamp(pv + MID_OFFS[i][1], R.v0 + sv / 2 + pad + 0.02, R.v1 - sv / 2 - pad - 0.02);
      if (!rFree(P, R, u - su / 2 - pad, u + su / 2 + pad, v - sv / 2 - pad, v + sv / 2 + pad)) continue;
      const off = cutOff(P, R, [u - su / 2, u + su / 2, v - sv / 2, v + sv / 2]);
      if (off <= 0.5) return stand(u, v);
      if (off < leastA) { leastA = off; least = [u, v]; }
    }
    return least ? stand(least[0], least[1]) : null;
  }
  function it(P, t, g, extra) {
    if (!g) return null;
    const o = Object.assign({ t: t }, g, extra || {});
    P.items.push(o);
    return o;
  }
  function lit(P, R, u, v, o) {
    const p = P.F.pt(u, v);
    P.lights.push(Object.assign({ x: p.x, z: p.z, rect: R ? R.rect : null }, o || {}));
  }
  function guard(P, u, v, du, dv) {
    const p = P.F.pt(u, v);
    P.guards.push({ x: p.x, z: p.z, face: P.F.yaw(du, dv) });
  }
  // the kit sofa's first seat, exactly where furniture.js files it
  function sofaSeat(s, len) {
    const lat = -len / 3, fwd = 0.03, c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    return { x: s.x + lat * c + fwd * sn, z: s.z - lat * sn + fwd * c, face: s.yaw, seat: "sofa", cushion: 0.40 };
  }

  /* ---- THE ROOMS, one function each. hs = the side its hall door is on. ---- */

  // WHERE PEOPLE HANG ABOUT: a sofa facing a TV on a crate, a card table,
  // the fridge and the water against the wall
  function dressLounge(P, R, hs, o) {
    o = o || {};
    const fs = hs === "v1" ? "v0" : "v1";
    const s = rWall(P, R, "u1", 2.3, 0.95, { front: 3.1, keep: true }) || rWall(P, R, fs, 2.3, 0.95, { front: 3.1, keep: true });
    if (s) {
      const tv = P.F.pt(s.u + s.du * 2.7, s.v + s.dv * 2.7);
      it(P, "lounge", s, { len: 2.2, tone: o.tone == null ? 0x5b4d3e : o.tone, tv: { x: tv.x, z: tv.z, yaw: P.F.yaw(-s.du, -s.dv) }, rect: R.rect, clean: !!o.clean });
      if (!P.post.sofa) P.post.sofa = sofaSeat(s, 2.2);
    }
    const ct = rMid(P, R, 2.5, 2.5, { at: [R.u0 + 2.1, hs === "v1" ? R.v0 + 2.4 : R.v1 - 2.4], pad: 0.15 });
    if (ct) { it(P, "cardtable", ct, { yaw: P.F.yaw(1, 0) }); lit(P, R, ct.u, ct.v, { kind: "bulb", r: 3.6, i: 0.5, color: 0xffdca0 }); }
    // a pool table where the room is big enough to walk round one, weights
    // in a corner, an armchair or two
    const big = (R.u1 - R.u0) >= 6.4 && (R.v1 - R.v0) >= 8.0;
    if (big && !o.clean) {
      const longU = !!o.poolU;
      const pt2 = rMid(P, R, longU ? 2.6 : 1.5, longU ? 1.5 : 2.6, { at: [R.u0 + 2.4, hs === "v1" ? R.v1 - 3.0 : R.v0 + 3.0], pad: 0.75 });
      it(P, "pool", pt2, { ax: pt2 ? (longU ? pt2.ax : !pt2.ax) : false, rect: R.rect });
      it(P, "weights", rAny(P, R, ["u0", fs], 2.1, 1.6, { front: 0.4 }));
    }
    if (s) for (const k of [1, -1]) {      // (at either end of the sofa, where it is not in the way)
      const au = s.u + s.du * 1.4 + (s.du ? 0 : 1.9 * k), av = s.v + s.dv * 1.4 + (s.dv ? 0 : 1.9 * k);
      if (!rFree(P, R, au - 0.5, au + 0.5, av - 0.5, av + 0.5) || cutOff(P, R, [au - 0.5, au + 0.5, av - 0.5, av + 0.5]) > 0.5) continue;
      rTake(R, au - 0.5, au + 0.5, av - 0.5, av + 0.5);
      const q = P.F.pt(au, av);
      it(P, "kit", { x: q.x, z: q.z, yaw: P.F.yaw(s.du ? 0 : -k, s.dv ? 0 : -k) }, { name: "armchair", o: { tone: o.tone == null ? 0x4a4038 : o.tone } });
      break;
    }
    it(P, "fridge", rAny(P, R, [fs, "u0", "u1"], 0.5, 0.52, { front: 0.6 }));
    it(P, "water", rAny(P, R, [fs, "u1", "u0"], 0.6, 0.86, { front: 0.4 }));
    it(P, "crates", rAny(P, R, [fs, "u0", "u1"], 1.6, 0.7, {}), { n: 2 });
    it(P, "trash", rAny(P, R, [hs, "u0"], 1.1, 0.5, {}), { n: 3 });
    if (o.guard !== false) {
      const g = rMid(P, R, 0.6, 0.6, { at: [R.u1 - 2.2, hs === "v1" ? R.v1 - 1.9 : R.v0 + 1.9] });
      if (g) guard(P, g.u, g.v, 0, hs === "v1" ? 1 : -1);
    }
  }

  // THE STORE: the building's power is a generator, so it and its fuel live
  // here with whatever came off the back of a truck
  function dressStore(P, R, hs) {
    const fs = hs === "v1" ? "v0" : "v1";
    const g = rWall(P, R, fs, 1.5, 0.75, { front: 0.9, at: R.u0 + 2.4 });
    if (g) {
      it(P, "generator", g);
      it(P, "jerry", rWall(P, R, fs, 1.0, 0.4, { at: g.u + 1.7 }), { n: 3 });
    }
    it(P, "drums", rAny(P, R, ["u1", fs], 2.0, 0.66, { at: fs === "v0" ? R.v0 + 1.2 : R.v1 - 1.2 }), { n: 3 });
    const p1 = rMid(P, R, 1.3, 1.1, { at: [(R.u0 + R.u1) / 2 + 0.6, (R.v0 + R.v1) / 2], pad: 0.5 });
    it(P, "pallet", p1, { load: "boxes" });
    const p2 = rMid(P, R, 1.3, 1.1, { at: [(R.u0 + R.u1) / 2 + 0.6, (R.v0 + R.v1) / 2 + (hs === "v1" ? -2.2 : 2.2)], pad: 0.45 });
    it(P, "pallet", p2, { load: "tvs" });
    it(P, "pallet", rMid(P, R, 1.3, 1.1, { at: [(R.u0 + R.u1) / 2 - 1.6, (R.v0 + R.v1) / 2 + (hs === "v1" ? -1.1 : 1.1)], pad: 0.45 }), { load: "sacks" });
    it(P, "drums", rAny(P, R, ["u0", fs, "u1"], 1.4, 0.66, {}), { n: 2 });
    const c = rAny(P, R, ["u1", "u0"], 2.2, 0.8, { front: 0.5 });
    it(P, "crates", c, { n: 3, loot: "crate" });
    it(P, "shelf", rAny(P, R, ["u0", "u1", fs], 1.05, 0.42, { front: 0.6 }), { load: "tools" });
    lit(P, R, (R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2, { kind: "strip", len: 1.2, axis: P.F.onZ ? "x" : "z", r: 5.2, i: 0.55, color: 0xf2f4ff });
  }

  // THE KITCHEN where the product is cut and bagged: a kitchen run with a
  // sink, two cutting tables, the fridge
  function dressCut(P, R, hs) {
    const fs = hs === "v1" ? "v0" : "v1";
    const k = rWall(P, R, fs, 3.0, 0.66, { front: 0.9 }) || rWall(P, R, "u1", 3.0, 0.66, { front: 0.9 });
    it(P, "kitchenrun", k, { len: 3.0 });
    const t1 = rWall(P, R, "u1", 1.6, 0.74, { front: 1.0, keep: true, at: (R.v0 + R.v1) / 2 });
    if (t1) { it(P, "bagtable", t1, { loot: "lab", seat: true }); lit(P, R, t1.u, t1.v, { kind: "bulb", r: 3.4, i: 0.55, color: 0xffe8c0, drop: 0.5 }); }
    const t2 = rWall(P, R, "u0", 1.6, 0.74, { front: 1.0, keep: true, at: (R.v0 + R.v1) / 2 });
    if (t2) { it(P, "bagtable", t2, { seat: true }); lit(P, R, t2.u, t2.v, { kind: "bulb", r: 3.4, i: 0.5, color: 0xffe8c0, drop: 0.5 }); }
    it(P, "fridge", rAny(P, R, [fs, "u0", "u1"], 0.5, 0.52, { front: 0.6 }), { tall: true });
    it(P, "shelf", rAny(P, R, ["u0", "u1", fs], 1.05, 0.42, { front: 0.6 }), { load: "boxes" });
    it(P, "shelf", rAny(P, R, ["u1", "u0", fs], 1.05, 0.42, { front: 0.6 }), { load: "product" });
    it(P, "trash", rAny(P, R, [hs, "u0", "u1"], 1.1, 0.5, {}), { n: 2 });
    // the table they eat at, in the middle of the floor
    const et = rMid(P, R, 2.5, 2.6, { pad: 0.3 });
    if (et) { it(P, "dining", et, { yaw: P.F.yaw(1, 0), rough: true }); lit(P, R, et.u, et.v, { kind: "strip", len: 1.2, axis: P.F.onZ ? "x" : "z", r: 4.8, i: 0.5, color: 0xf2f4ff }); }
    const m = rMid(P, R, 0.6, 0.6, { at: [(R.u0 + R.u1) / 2, hs === "v1" ? R.v1 - 1.8 : R.v0 + 1.8] });
    if (m) guard(P, m.u, m.v, 0, hs === "v1" ? 1 : -1);
  }

  // WHERE THE CREW SLEEPS. beds: "floor" mattresses or steel "bunk"s, heads
  // to the walls; a rail of clothes, a TV on a crate, somebody's footlocker
  function dressBunks(P, R, hs, o) {
    o = o || {};
    const fs = hs === "v1" ? "v0" : "v1";
    const bunk = o.beds === "bunk";
    const want = o.n || 4, sides = [fs, "u1", "u0"];
    let got = 0, first = null;
    for (let q = 0; q < sides.length && got < want; q++) {
      for (let j = 0; j < 4 && got < want; j++) {
        const lo = sides[q] === fs ? R.u0 : R.v0, hi = sides[q] === fs ? R.u1 : R.v1;
        const m = rWall(P, R, sides[q], 1.0, bunk ? 2.02 : 1.95, { front: 0.5, at: lo + 0.8 + j * 1.9, gap: 0.04 });
        if (!m) continue;
        // a bed's head is at the wall: hd = out of the room
        it(P, bunk ? "bunk" : "mattress", m, { hdx: -m.fx, hdz: -m.fz, i: got, loot: got < 2 ? "mattress" : null });
        if (!first) first = m;
        got++;
      }
    }
    if (first) {
      const f = P.F.pt(first.u + first.du * 1.3, first.v + first.dv * 1.3);
      const fr = [first.u + first.du * 1.3, first.v + first.dv * 1.3];
      const hu = first.du ? 0.24 : 0.44, hv = first.du ? 0.44 : 0.24;
      if (rFree(P, R, fr[0] - hu, fr[0] + hu, fr[1] - hv, fr[1] + hv)) {
        rTake(R, fr[0] - hu, fr[0] + hu, fr[1] - hv, fr[1] + hv);
        it(P, "footlocker", { x: f.x, z: f.z, alongX: first.fx !== 0 ? false : true }, { loot: "footlocker" });
      }
    }
    it(P, "locker", rAny(P, R, [hs, "u1", "u0"], 1.3, 0.52, { front: 0.7 }), { n: 3 });
    if (o.lockers) it(P, "locker", rAny(P, R, [hs, "u0", "u1"], 1.3, 0.52, { front: 0.7 }), { n: 3 });
    const ct = rMid(P, R, 2.4, 2.4, { at: [(R.u0 + R.u1) / 2, hs === "v1" ? R.v1 - 3.4 : R.v0 + 3.4], pad: 0.2 });
    if (ct) { it(P, "cardtable", ct, { yaw: P.F.yaw(1, 0) }); lit(P, R, ct.u, ct.v, { kind: "bulb", r: 3.6, i: 0.45, color: 0xffdca0 }); }
    it(P, "rail", rAny(P, R, [hs, "u0", "u1"], 1.55, 0.5, { front: 0.5 }));
    const tv = rAny(P, R, [hs, "u0", "u1"], 0.9, 0.5, { front: 0.8 });
    it(P, "tvcrate", tv);
    it(P, "clothes", { x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1 }, { R: R });
    lit(P, R, (R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2, { kind: "bulb", r: 4.8, i: 0.5, color: 0xffe0b0, drop: 0.4 });
  }

  // THE COUNT ROOM: the folding table under a caged bulb, the man counting
  // with his back to the far wall and his eyes on the door, the duffel, the
  // shelf with the lockbox. The table IS the gang's stash (gangs.js).
  function dressCount(P, R, doorV) {
    const F = P.F;
    // the table stands across the room, well in from the door
    const tu = clamp(R.cu0 + 2.9, R.u0 + 1.6, R.u1 - 1.5), tv = clamp((R.v0 + R.v1) / 2, R.v0 + 1.2, R.v1 - 1.2);
    rTake(R, tu - 0.55, tu + 1.2, tv - 1.0, tv + 1.0);
    const tp = F.pt(tu, tv), cp = F.pt(tu + 0.83, tv);
    const table = { x: tp.x, z: tp.z, ax: F.onZ, sgn: F.onZ ? F.nz : F.nx };
    it(P, "counttable", table);
    P.post.table = { x: tp.x, z: tp.z };
    P.post.counter = { x: cp.x, z: cp.z, face: F.yaw(-1, 0), seat: "chair", cushion: 0.45 };
    it(P, "foldchair", { x: cp.x, z: cp.z, yaw: F.yaw(-1, 0), seat: true, post: true });
    // the gang's duffel on the floor beside the table
    const dv = tv + (doorV > tv ? -1.45 : 1.45);
    if (rFree(P, R, tu - 0.3, tu + 0.3, dv - 0.5, dv + 0.5)) {
      rTake(R, tu - 0.3, tu + 0.3, dv - 0.5, dv + 0.5);
      const dp = F.pt(tu, dv);
      it(P, "duffel", { x: dp.x, z: dp.z, ax: F.onZ });
    }
    it(P, "countshelf", rAny(P, R, ["u1", "v1", "v0"], 1.05, 0.42, { front: 0.5 }));
    it(P, "sealer", rAny(P, R, ["u1", "v1"], 1.55, 0.74, { front: 0.6 }));
    lit(P, R, tu, tv, { kind: "cage", drop: 0.7, r: 3.8, i: 0.95 });
  }

  // THE STASH: one way in, through the count room and a plated door.
  // Product on steel shelving, bales on a pallet, the bags it leaves in.
  function dressStash(P, R) {
    const sides = ["u1", "v0", "u0", "v1"];
    let n = 0;
    for (let i = 0; i < sides.length && n < 3; i++) {
      for (let j = 0; j < 2 && n < 3; j++) {
        const g = rWall(P, R, sides[i], 1.05, 0.42, { front: 0.6 });
        if (g) { it(P, "shelf", g, { load: n === 1 ? "cash" : "product" }); n++; }
      }
    }
    const p = rMid(P, R, 1.3, 1.1, { pad: 0.45 });
    it(P, "pallet", p, { load: "bales" });
    const d = rMid(P, R, 0.9, 0.5, { at: [R.u0 + 1.0, (R.v0 + R.v1) / 2], pad: 0.1 });
    if (d) it(P, "duffel", { x: d.x, z: d.z, ax: !d.ax, open: false });
    it(P, "crates", rAny(P, R, ["v0", "u1", "u0"], 1.5, 0.7, {}), { n: 2, loot: "crate" });
    lit(P, R, (R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2, { kind: "cage", drop: 0.5, r: 3.6, i: 0.7 });
  }

  // THE ARMOURY, behind a mesh gate: long guns on racks, crates, ammunition
  function dressArmoury(P, R) {
    it(P, "gunrack", rAny(P, R, ["u1", "v0"], 1.45, 0.34, { front: 0.7 }));
    it(P, "gunrack", rAny(P, R, ["u1", "v0", "v1"], 1.45, 0.34, { front: 0.7 }));
    const c = rAny(P, R, ["v0", "u1", "v1"], 1.3, 0.56, { front: 0.6 });
    it(P, "wcrate", c, { loot: "weapons" });
    it(P, "shelf", rAny(P, R, ["v1", "u1", "v0"], 1.05, 0.42, { front: 0.6 }), { load: "ammo" });
    const b = rAny(P, R, ["v1", "v0", "u1"], 1.6, 0.74, { front: 0.9 });
    it(P, "bench", b);
    lit(P, R, (R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2, { kind: "strip", len: 1.2, axis: P.F.onZ ? "x" : "z", r: 4.6, i: 0.6, color: 0xf2f4ff });
  }

  // THE LAB: the long steel bench in the middle of the floor, the cook at its
  // burners, the gas bottle at its end, the room sheeted in poly
  function dressLab(P, R, hs) {
    const F = P.F;
    // the bench runs with the room's long side
    const longU = (R.u1 - R.u0) >= (R.v1 - R.v0);
    const su = longU ? 3.4 : 2.2, sv = longU ? 2.2 : 3.4;
    const m = rMid(P, R, su, sv, { pad: 0.3 });
    if (m) {
      // drawn bench: its long side on local x when (longU != onZ)
      const alongX = longU ? !F.onZ : F.onZ;
      it(P, "cookbench", { x: m.x, z: m.z, alongX: alongX }, { rect: R.rect });
      const W = 0.8;
      P.post.cook = alongX ? { x: m.x + 0.55, z: m.z - (W / 2 + 0.42), face: 0 } : { x: m.x - (W / 2 + 0.42), z: m.z + 0.55, face: HP };
      lit(P, R, m.u, m.v, { kind: "shop", ax: alongX, r: 4.6, i: 0.72 });
    }
    const fs = hs === "v1" ? "v0" : "v1";
    it(P, "shelf", rAny(P, R, ["u1", "u0", hs], 1.05, 0.42, { front: 0.6 }), { load: "jugs" });
    it(P, "shelf", rAny(P, R, ["u0", "u1", hs], 1.05, 0.42, { front: 0.6 }), { load: "jugs" });
    it(P, "hooks", rAny(P, R, [hs, "u1", "u0"], 0.9, 0.12, { front: 0.5, gap: 0 }));
    it(P, "drums", rAny(P, R, ["u1", "u0", fs], 1.4, 0.66, {}), { n: 2, blue: true });
    it(P, "trash", rAny(P, R, [hs, "u0", "u1"], 1.1, 0.5, {}), { n: 2 });
    P.sheet = R;
  }

  // PACKING: the product weighed and bagged at folding tables, boxed, shelved
  function dressPack(P, R, hs) {
    const fs = hs === "v1" ? "v0" : "v1";
    let n = 0;
    for (const sd of [fs, "u1", "u0"]) {
      const t = rWall(P, R, sd, 1.6, 0.74, { front: 1.0, keep: true });
      if (!t) continue;
      it(P, "bagtable", t, { loot: n === 0 ? "lab" : null, seat: true });
      lit(P, R, t.u, t.v, { kind: "bulb", r: 3.2, i: 0.5, color: 0xffe8c0, drop: 0.45 });
      if (++n >= 3) break;
    }
    it(P, "shelf", rAny(P, R, ["u1", "u0", fs], 1.05, 0.42, { front: 0.6 }), { load: "product" });
    it(P, "shelf", rAny(P, R, ["u0", "u1", fs], 1.05, 0.42, { front: 0.6 }), { load: "boxes" });
    it(P, "pallet", rMid(P, R, 1.3, 1.1, { pad: 0.5 }), { load: "boxes" });
    it(P, "pallet", rMid(P, R, 1.3, 1.1, { at: [(R.u0 + R.u1) / 2 + 1.9, (R.v0 + R.v1) / 2], pad: 0.4 }), { load: "bales" });
    const g = rMid(P, R, 0.6, 0.6, { at: [(R.u0 + R.u1) / 2, hs === "v1" ? R.v1 - 1.8 : R.v0 + 1.8] });
    if (g) guard(P, g.u, g.v, 0, hs === "v1" ? 1 : -1);
  }

  // THE CHEMICAL STORE: drums, jugs, gas bottles, sacks on a pallet
  function dressChem(P, R, hs) {
    const fs = hs === "v1" ? "v0" : "v1";
    it(P, "drums", rAny(P, R, [fs, "u1"], 2.7, 0.66, {}), { n: 4, blue: true });
    it(P, "drums", rAny(P, R, ["u1", "u0", fs], 2.0, 0.66, {}), { n: 3 });
    it(P, "bottles", rAny(P, R, ["u0", "u1", fs], 1.5, 0.4, { front: 0.4 }), { n: 4 });
    it(P, "shelf", rAny(P, R, ["u1", "u0", hs], 1.05, 0.42, { front: 0.6 }), { load: "jugs" });
    it(P, "shelf", rAny(P, R, ["u0", "u1", hs], 1.05, 0.42, { front: 0.6 }), { load: "jugs" });
    it(P, "pallet", rMid(P, R, 1.3, 1.1, { pad: 0.5 }), { load: "sacks" });
    it(P, "pallet", rMid(P, R, 1.3, 1.1, { at: [(R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2 + 2.4], pad: 0.4 }), { load: "boxes" });
    lit(P, R, (R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2, { kind: "strip", len: 1.2, axis: P.F.onZ ? "x" : "z", r: 5.0, i: 0.5, color: 0xf2f4ff });
  }

  // A ROOM NOBODY USES: what the last tenant left, pushed into a heap
  function dressDead(P, R, hs) {
    const fs = hs === "v1" ? "v0" : "v1";
    it(P, "junk", rAny(P, R, [fs, "u1", "u0"], 3.2, 1.5, {}), { salt: 1 });
    it(P, "junk", rAny(P, R, ["u1", "u0", fs], 3.2, 1.5, {}), { salt: 2 });
    it(P, "cabinets", rAny(P, R, ["u0", "u1", hs], 1.6, 0.62, {}), { n: 3 });
    it(P, "trash", rAny(P, R, [hs, "u0", "u1"], 1.1, 0.5, {}), { n: 3 });
    const m = rMid(P, R, 1.9, 0.95, { pad: 0.3 });
    if (m) it(P, "mattress", m, { hdx: P.F.nx, hdz: P.F.nz, i: 2, bare: true });
    lit(P, R, (R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2, { kind: "bulb", r: 4.4, i: 0.32, color: 0xffe0b0, drop: 0.4 });
  }

  // A DAY ROOM: the lounge again, with the house's guns in a crate
  function dressDay(P, R, hs) {
    dressLounge(P, R, hs, { guard: true });
    it(P, "wcrate", rAny(P, R, [hs, "u0", "u1"], 1.3, 0.56, { front: 0.5 }), { loot: "weapons" });
  }

  // LOCKERS AND WASHING: steel lockers, a bench, a rail, the sinks
  function dressLockers(P, R) {
    it(P, "locker", rAny(P, R, ["u1", "v0"], 2.2, 0.52, { front: 0.9 }), { n: 5 });
    it(P, "locker", rAny(P, R, ["v0", "u1", "v1"], 1.3, 0.52, { front: 0.9 }), { n: 3 });
    it(P, "wc", rAny(P, R, ["v1", "u1", "v0"], 2.2, 1.5, { front: 0.5 }));
    const b = rMid(P, R, 0.5, 1.8, { pad: 0.35 });
    if (b) it(P, "kit", b, { name: "bench", yaw: P.F.yaw(1, 0), o: { len: 1.7, back: false } });
    it(P, "rail", rAny(P, R, ["u0", "v1", "v0"], 1.55, 0.5, { front: 0.5 }));
    lit(P, R, (R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2, { kind: "strip", len: 1.2, axis: P.F.onZ ? "x" : "z", r: 4.8, i: 0.55, color: 0xf2f4ff });
  }

  // THE SHOT-CALLER'S OWN ROOM, as far from the stairs as the floor goes:
  // his desk across the far corner of it, the safe behind him, a sofa, the
  // screen, the rack
  function dressBoss(P, R, hs) {
    const F = P.F;
    const fs = hs === "v1" ? "v0" : "v1";
    // the desk stands off the far side wall, him behind it watching the door
    const d = rWall(P, R, fs, 2.7, 2.75, { at: (R.u0 + R.u1) / 2, gap: 0.2 }) || rWall(P, R, "u0", 2.7, 2.75, { gap: 0.2 });
    if (d) {
      // the kit's desk stands at the middle of that floor: his throne 1.07 m
      // behind it against the wall, the two guest chairs in front
      const ch = F.pt(d.u - d.du * 1.07, d.v - d.dv * 1.07);
      it(P, "bossdesk", { x: d.x, z: d.z, yaw: d.yaw });
      P.post.boss = { x: ch.x, z: ch.z, face: d.yaw };
      // the men who never leave the room: either end of the desk
      const g1 = F.pt(d.u + d.du * 0.2 + (d.du ? 0 : 2.1), d.v + d.dv * 0.2 + (d.dv ? 0 : 2.1));
      const g2 = F.pt(d.u + d.du * 0.2 - (d.du ? 0 : 2.1), d.v + d.dv * 0.2 - (d.dv ? 0 : 2.1));
      P.guards.unshift({ x: g1.x, z: g1.z, face: d.yaw }, { x: g2.x, z: g2.z, face: d.yaw });
      const sf = rWall(P, R, fs, 0.7, 0.64, { at: d.dv ? d.u + 3.3 : d.v + 3.3 }) || rAny(P, R, [fs, "u0", "u1"], 0.7, 0.64, {});
      it(P, "safe", sf, { loot: "safe" });
      lit(P, R, d.u, d.v, { kind: "pendant", r: 4.2, i: 0.6, color: 0xffd9a0, drop: 0.6 });
    }
    const s = rAny(P, R, ["u1", "u0"], 2.1, 0.95, { front: 1.5, keep: true });
    if (s) it(P, "bosssofa", s, { rect: R.rect });
    // the table his people sit round, between his desk and the door
    const mt = rMid(P, R, 2.5, 2.6, { at: [(R.u0 + R.u1) / 2 + (s && s.du < 0 ? -1.2 : 1.2), hs === "v1" ? R.v1 - 2.6 : R.v0 + 2.6], pad: 0.3 });
    if (mt) { it(P, "cardtable", mt, { yaw: F.yaw(1, 0) }); lit(P, R, mt.u, mt.v, { kind: "pendant", r: 3.6, i: 0.5, color: 0xffd9a0, drop: 0.7 }); }
    it(P, "bosstv", rAny(P, R, [hs, "u0", "u1"], 1.6, 0.44, { front: 0.6 }));
    it(P, "gunrack", rAny(P, R, [hs, "u1", "u0"], 1.45, 0.34, { front: 0.6 }));
    it(P, "kit", rAny(P, R, ["u1", "u0", hs], 1.7, 0.5, { front: 0.5 }), { name: "credenza", o: { len: 1.6, h: 0.9, deep: 0.48 }, bottles: true });
    lit(P, R, (R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2, { kind: "dome", r: 4.8, i: 0.4, color: 0xffe0b0 });
  }

  // HIS MEN'S ROOM, the one you pass on the way to him
  function dressGuards(P, R, hs) {
    const fs = hs === "v1" ? "v0" : "v1";
    const ct = rMid(P, R, 2.5, 2.5, { pad: 0.2 });
    if (ct) { it(P, "cardtable", ct, { yaw: P.F.yaw(1, 0) }); lit(P, R, ct.u, ct.v, { kind: "pendant", r: 3.8, i: 0.55, color: 0xffd9a0, drop: 0.7 }); }
    const s = rAny(P, R, [fs, "u1", "u0"], 2.3, 0.95, { front: 0.9 });
    if (s) it(P, "kit", s, { name: "sofa", o: { len: 2.2, tone: 0x2b2b30 } });
    it(P, "gunrack", rAny(P, R, ["u1", "u0", fs], 1.45, 0.34, { front: 0.6 }));
    it(P, "fridge", rAny(P, R, ["u0", "u1", fs], 0.5, 0.52, { front: 0.6 }));
    it(P, "locker", rAny(P, R, ["u0", "u1", fs], 1.3, 0.52, { front: 0.7 }), { n: 3 });
  }

  // HIS FAMILY'S ROOM: a sofa and the big screen, the table they eat at
  function dressFamily(P, R, hs) {
    const F = P.F, fs = hs === "v1" ? "v0" : "v1";
    const s = rWall(P, R, fs, 2.5, 0.95, { front: 3.0, keep: true }) || rWall(P, R, "u1", 2.5, 0.95, { front: 3.0, keep: true });
    if (s) {
      const tv = F.pt(s.u + s.du * 2.9, s.v + s.dv * 2.9);
      it(P, "famsofa", s, { tv: { x: tv.x, z: tv.z, yaw: F.yaw(-s.du, -s.dv) }, rect: R.rect });
      const st = F.pt(s.u + s.du * 0.9 + (s.du ? 0 : 1.7), s.v + s.dv * 0.9 + (s.dv ? 0 : 1.7));
      P.family.push({ x: st.x, z: st.z, face: F.yaw(-s.du, -s.dv) });
    }
    const t = rMid(P, R, 2.6, 2.9, { at: [R.u1 - 2.2, hs === "v1" ? R.v1 - 2.6 : R.v0 + 2.6], pad: 0.15 });
    if (t) {
      it(P, "dining", t, { yaw: F.yaw(1, 0) });
      const a = F.pt(t.u - 1.55, t.v - 0.4), c = F.pt(t.u + 1.55, t.v + 0.4);
      P.family.push({ x: a.x, z: a.z, face: F.yaw(1, 0) }, { x: c.x, z: c.z, face: F.yaw(-1, 0) });
      lit(P, R, t.u, t.v, { kind: "pendant", r: 3.8, i: 0.55, color: 0xffd9a0, drop: 0.7 });
    }
    it(P, "kit", rAny(P, R, ["u0", "u1", hs], 1.7, 0.5, { front: 0.5 }), { name: "credenza", o: { len: 1.6, h: 0.78, deep: 0.48 } });
    it(P, "kit", rAny(P, R, [hs, "u0"], 0.6, 0.6, {}), { name: "planter", o: { kind: "tree", s: 0.82 } });
    lit(P, R, (R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2, { kind: "dome", r: 4.8, i: 0.45, color: 0xffe0b0 });
  }

  // A BEDROOM: a real bed, a wardrobe, a rug
  function dressBed(P, R, hs, o) {
    o = o || {};
    const F = P.F, fs = hs === "v1" ? "v0" : "v1";
    const wide = o.kids ? 0.95 : 1.6;
    const n = o.kids ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const b = rWall(P, R, fs, wide + 0.2, 2.25, { front: 0.6, at: (R.u0 + R.u1) / 2 + (n > 1 ? (i ? 1.5 : -1.5) : 0) }) || rWall(P, R, "u1", wide + 0.2, 2.25, { front: 0.6 });
      if (!b) continue;
      it(P, "kit", b, { name: "bed", yaw: Math.atan2(-b.fx, -b.fz), o: { wide: wide, len: 2.05, tone: o.kids ? "cool" : "warm" } });
      const ns = F.pt(b.u + (b.du ? -b.du * 0.85 : (wide / 2 + 0.45)), b.v + (b.dv ? -b.dv * 0.85 : (wide / 2 + 0.45)));
      const nu = b.u + (b.du ? -b.du * 0.85 : (wide / 2 + 0.45)), nv = b.v + (b.dv ? -b.dv * 0.85 : (wide / 2 + 0.45));
      if (rFree(P, R, nu - 0.25, nu + 0.25, nv - 0.25, nv + 0.25)) { rTake(R, nu - 0.25, nu + 0.25, nv - 0.25, nv + 0.25); it(P, "nightstand", { x: ns.x, z: ns.z, fx: b.fx, fz: b.fz }); }
    }
    it(P, "kit", rAny(P, R, ["u1", "u0", hs], 1.9, 0.62, { front: 0.7 }), { name: "wardrobe", o: { len: 1.8, h: 2.0 } });
    it(P, "rugmat", rMid(P, R, 2.4, 3.0, { at: [(R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2] }), { col: o.kids ? 0x6a8aa0 : 0x7a4a3a });
    it(P, "kit", rAny(P, R, [hs, "u0", "u1"], 1.0, 0.95, { front: 0.6 }), { name: "armchair", o: {} });
    if (o.kids) it(P, "toys", rMid(P, R, 1.6, 1.6, { pad: 0.2 }));
    else it(P, "kit", rAny(P, R, [hs, "u0", "u1"], 1.3, 0.5, { front: 0.6 }), { name: "credenza", o: { len: 1.2, h: 0.8, deep: 0.45 }, tv: true });
    lit(P, R, (R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2, { kind: "dome", r: 4.6, i: 0.42, color: 0xffe0b0 });
  }

  // THE KITCHEN-DINER of the people who live up here
  function dressDiner(P, R) {
    const F = P.F;
    it(P, "kitchenrun", rAny(P, R, ["u1", "v0"], 3.4, 0.66, { front: 0.9 }), { len: 3.4, clean: true });
    it(P, "fridge", rAny(P, R, ["u1", "v0", "v1"], 0.5, 0.52, { front: 0.6 }), { tall: true });
    const t = rMid(P, R, 2.4, 2.8, { pad: 0.15 });
    if (t) { it(P, "dining", t, { yaw: F.yaw(1, 0) }); lit(P, R, t.u, t.v, { kind: "pendant", r: 3.8, i: 0.55, color: 0xffd9a0, drop: 0.7 }); }
  }

  /* ---- THE STOREYS ---------------------------------------------------- */
  // what each storey of an n-storey hideout is. The top of any building of
  // two storeys or more is the shot-caller's.
  function floorKind(b, k, n) {
    if (k <= 0) return "ground";
    if (n >= 2 && k === n - 1) return "boss";
    const ph = hsh(b, 0, 0.5, 0.5, 0x61) < 0.5 ? 0 : 1;
    return ((k + ph) & 1) ? "kitchen" : "crash";
  }

  function planFloor(b, r, k, n) {
    const kind = floorKind(b, k, n);
    const P = newPlan(b, r, k, n, kind), F = P.F;
    const U = F.U, VL = F.VL, VR = F.VR;
    P.full = U >= 17.5 && VR - VL >= 16 && VL < -(HW + 5) && VR > HW + 5;
    if (!P.full) return planSmall(P);
    const cu0 = F.core ? F.core.u0 : U - 5.6;            // the back band's front line
    const cv0 = F.core ? F.core.v0 : VR;                 // where the back rooms stop (the core's open side)
    const xh0 = cu0 - XH;                                 // the cross hall's front line
    const uf = Math.round(xh0 * 5) / 10;                  // street band | middle band
    P.g = { cu0: cu0, cv0: cv0, xh0: xh0, uf: uf };
    const ground = kind === "ground";
    // ---- rooms
    const hall = addRoom(P, "hall", "hall", ground ? LG : 0, xh0, -HW, HW);
    const lobby = ground ? addRoom(P, "lobby", "lobby", 0, LG, -HW, HW) : null;
    const cross = addRoom(P, "cross", "hall", xh0, cu0, VL, VR);
    const A = addRoom(P, "A", "", 0, uf, VL, -HW), Bm = addRoom(P, "B", "", 0, uf, HW, VR);
    const C = addRoom(P, "C", "", uf, xh0, VL, -HW), D = addRoom(P, "D", "", uf, xh0, HW, VR);
    // the back band: the count room beside the stairs and the stash beyond
    // it on the ground floor, two rooms upstairs
    const hW = Math.min(6.0, (cv0 - VL) * 0.36), gW = Math.min(4.4, (cv0 - VL) * 0.26);
    const split = ground ? cv0 - hW - gW : Math.round((VL + cv0) * 5) / 10;
    // THE WAY OUT THE BACK (ground floor): a passage off the cross hall,
    // between the armoury and the stash's concrete wall, to a door in the
    // back wall. It runs where the shell hung that door (b.backDoor); a
    // stand-in record asking before the shell exists (hideoutBackDoorSpan)
    // gets the span it may run in and the place it would like.
    let back = null;
    if (ground) {
      const lo = VL + 3.4 + BACKW / 2, hi = split - BACKW / 2;
      if (hi >= lo) {
        let v = hi;
        // HARNESS TRAP: a door outside the span (a shell built by other
        // numbers) still gets its passage, the armoury giving way to it
        if (b.backDoor) v = clamp(F.uv(b.backDoor.x, b.backDoor.z).v, VL + 1.2 + BACKW / 2, hi);
        back = { v: v, v0: v - BACKW / 2, v1: v + BACKW / 2, lo: lo, hi: hi };
      }
    }
    P.back = back;
    const eEnd = back ? back.v0 : split;
    const E = addRoom(P, "E", "", cu0, U, VL, eEnd);
    const BK = back ? addRoom(P, "back", "hall", cu0, U, back.v0, back.v1) : null;
    const G = ground ? addRoom(P, "G", "", cu0, U, split, cv0 - hW) : null;
    const H = addRoom(P, "H", "", cu0, U, ground ? cv0 - hW : split, cv0);
    // ---- partitions and their doors
    const wl = addWall(P, "u", -HW, 0, xh0), wr = addWall(P, "u", HW, 0, xh0);
    addWall(P, "v", uf, VL, -HW); addWall(P, "v", uf, HW, VR);
    addWall(P, "v", xh0, VL, -HW); addWall(P, "v", xh0, HW, VR);
    const wb = addWall(P, "v", cu0, VL, cv0);
    const dA = clamp(LG + 1.7, 1.2, uf - 1.0), dC = (uf + xh0) / 2;
    const dE = clamp(VL + 2.4, VL + 1.0, eEnd - 1.0), dH = clamp(cv0 - 1.9, H.cv0 + 1.0, cv0 - 1.0);
    P.doors = { A: dA, C: dC, E: dE, H: dH };
    if (ground) {
      const wg = addWall(P, "v", LG, -HW, HW, { tint: 0x8d8a82, mat: "concrete" });
      addDoor(P, wg, 0, 1.5, "mesh", { hinge: 1, into: 1 });
      addDoor(P, wl, dA, 1.1, "open"); addDoor(P, wr, dA + 0.5, 1.1, "wood", { hinge: -1, into: 1 });
      addDoor(P, wl, dC, 1.1, "wood", { hinge: 1, into: -1 }); addDoor(P, wr, dC, 1.1, "wood", { hinge: 1, into: 1 });
      addDoor(P, wb, dE, 1.2, "mesh", { hinge: -1, into: 1 });
      addDoor(P, wb, dH, 1.0, "steel", { hinge: 1, into: 1 });
      if (BK) {
        // the passage's own wall on the armoury side, and a steel door off
        // the cross hall standing open on it
        addWall(P, "u", back.v0, cu0, U, { tint: 0x9a968c, mat: "concrete", t: 0.2 });
        addDoor(P, wb, back.v, 1.2, "steel", { hinge: -1, into: 1 });
      }
      const ws = addWall(P, "u", cv0 - hW, cu0, U, { tint: 0x9a968c, mat: "concrete", t: 0.2 });
      addDoor(P, ws, cu0 + 1.5, 1.0, "vault", { hinge: -1, into: 1 });
      addWall(P, "u", split, cu0, U, { tint: 0x9a968c, mat: "concrete", t: 0.2 });
      planGround(P, lobby, hall, cross, A, Bm, C, D, E, G, H);
    } else {
      addWall(P, "u", split, cu0, U);
      const boss = kind === "boss";
      addDoor(P, wl, boss ? clamp(2.4, 1.2, uf - 1.0) : dA, 1.1, boss ? "steel" : "wood", { hinge: 1, into: -1 });
      addDoor(P, wr, dA + 0.5, 1.1, "wood", { hinge: -1, into: 1 });
      addDoor(P, wl, dC, 1.1, kind === "kitchen" ? "strips" : "wood", { hinge: 1, into: -1 });
      addDoor(P, wr, dC, 1.1, "wood", { hinge: 1, into: 1 });
      addDoor(P, wb, dE, 1.1, "wood", { hinge: -1, into: 1 });
      addDoor(P, wb, clamp(cv0 - 1.9, split + 1.0, cv0 - 1.0), 1.1, "wood", { hinge: 1, into: 1 });
      if (kind === "kitchen") planLab(P, hall, cross, A, Bm, C, D, E, H);
      else if (boss) planBoss(P, hall, cross, A, Bm, C, D, E, H);
      else planCrash(P, hall, cross, A, Bm, C, D, E, H);
    }
    return P;
  }

  // ---- GROUND: a watched door, a hall, and the money at the back ----------
  function planGround(P, lobby, hall, cross, A, Bm, C, D, E, G, H) {
    const F = P.F, g = P.g;
    A.use = "lounge"; Bm.use = "store"; C.use = "cut"; D.use = "bunks"; E.use = "armoury"; G.use = "stash"; H.use = "count";
    A.fin = ["wood", 0xa89a88]; C.fin = ["vinyl", 0xb9b2a0]; D.fin = ["wood", 0x9a8a78];
    // THE LOOKOUT on a folding chair beside the street door, watching it;
    // his milk crate with the ashtray and his phone further in
    const s = hsh(P.b, 0, 3, 1, 0x52) < 0.5 ? 1 : -1;
    const lp = F.pt(1.35, s * 1.12), lc = F.pt(2.0, s * 1.18);
    P.post.lookout = { x: lp.x, z: lp.z, face: F.yaw(0, -s), seat: "chair", cushion: 0.45 };
    it(P, "foldchair", { x: lp.x, z: lp.z, yaw: F.yaw(0, -s), seat: true, post: true });
    it(P, "lookcrate", { x: lc.x, z: lc.z });
    const tb = F.pt(LG - 0.5, -s * 1.1);
    it(P, "trash", { x: tb.x, z: tb.z, fx: 0, fz: 0 }, { n: 1 });
    lit(P, lobby, 2.0, 0, { kind: "strip", len: 1.2, axis: F.onZ ? "x" : "z", r: 4.2, i: 0.6, color: 0xf2f4ff });
    // THE HALL: the man inside the gate, a tipped table to fight from where
    // the hall meets the cross hall, the water by the wall
    guard(P, LG + 1.1, -s * 0.85, -1, 0);
    const cu = g.xh0 - 1.2;
    const cp = F.pt(cu, s * 0.72);
    it(P, "tipped", { x: cp.x, z: cp.z, longX: F.onZ, lx: F.nx, lz: F.nz });
    rTake(hall, cu - 0.5, cu + 0.5, s * 0.72 - 0.75, s * 0.72 + 0.75);
    it(P, "water", rWall(P, hall, s > 0 ? "v0" : "v1", 0.6, 0.86, { at: (g.uf + g.xh0) / 2 + 2.2 }));
    for (let u = LG + 2.6; u < g.xh0 - 1.0; u += 4.6) lit(P, hall, u, 0, { kind: "strip", len: 1.2, axis: F.onZ ? "z" : "x", r: 4.4, i: 0.5, color: 0xf2f4ff });
    // THE CROSS HALL: the second man stands at the count room's door
    guard(P, g.cu0 - 1.0, clamp(P.doors.H - 1.5, H.cv0 + 0.2, g.cv0 - 1.4), 0, -1);
    it(P, "crates", rWall(P, cross, "u0", 1.6, 0.7, { at: F.VL + 2.2 }), { n: 2 });
    lit(P, cross, g.cu0 - XH / 2, (F.VL - HW) / 2, { kind: "bulb", r: 4.4, i: 0.45, color: 0xffe0b0, drop: 0.4 });
    lit(P, cross, g.cu0 - XH / 2, (HW + g.cv0) / 2, { kind: "bulb", r: 4.4, i: 0.5, color: 0xffe0b0, drop: 0.4 });
    P.tags = [{ along: "v", at: g.cu0, c: 0, side: -1 }];        // the wall at the end of the hall
    dressLounge(P, A, "v1");
    dressStore(P, Bm, "v0");
    dressCut(P, C, "v1");
    dressBunks(P, D, "v0", { beds: "floor", n: 6 });
    dressArmoury(P, E);
    dressStash(P, G);
    dressCount(P, H, P.doors.H);
    // two more places a body belongs, for a bigger garrison
    guard(P, g.cu0 - 1.0, clamp(P.doors.E + 1.4, F.VL + 1.0, -HW - 0.5), -1, 0);
    guard(P, (g.uf + g.xh0) / 2, s * 0.9, -1, 0);
    // THE BACK PASSAGE: bare concrete and a bulb, the rubbish bagged by the
    // door waiting to go out, nothing in the way of the door itself
    const BK = P.room.back;
    if (BK) {
      const bv = P.back.v;
      rTake(BK, F.U - 1.7, F.U, bv - BACKW / 2, bv + BACKW / 2);
      const tb = F.pt(F.U - 2.2, bv - 0.38);
      it(P, "trash", { x: tb.x, z: tb.z, fx: 0, fz: 0 }, { n: 2, ax: !F.onZ });
      rTake(BK, F.U - 2.9, F.U - 1.7, bv - BACKW / 2, bv);
      lit(P, BK, (g.cu0 + F.U) / 2, bv, { kind: "bulb", r: 3.8, i: 0.45, color: 0xffe0b0, drop: 0.4 });
      // and when the house is held, a man on it (the last post: a small
      // garrison keeps its men at the front door and the count first)
      guard(P, F.U - 2.9, bv + 0.25, 1, 0);
    }
  }

  // ---- THE LAB FLOOR ---------------------------------------------------------
  function planLab(P, hall, cross, A, Bm, C, D, E, H) {
    const F = P.F, g = P.g;
    A.use = "chem"; Bm.use = "dead"; C.use = "lab"; D.use = "pack"; E.use = "rest"; H.use = "stock";
    A.fin = ["concrete", 0xb8b2a6]; C.fin = ["vinyl", 0xc2bcaa]; D.fin = ["vinyl", 0xc2bcaa]; E.fin = ["wood", 0x9a8a78];
    upperHalls(P, hall, cross);
    dressLab(P, C, "v1");
    dressPack(P, D, "v0");
    dressChem(P, A, "v1");
    dressDead(P, Bm, "v0");
    dressLounge(P, E, "u0", { guard: false });
    // the stock room: what is ready to go out
    it(P, "shelf", rAny(P, H, ["u1", "v0"], 1.05, 0.42, { front: 0.6 }), { load: "product" });
    it(P, "shelf", rAny(P, H, ["u1", "v0", "v1"], 1.05, 0.42, { front: 0.6 }), { load: "boxes" });
    it(P, "crates", rAny(P, H, ["v0", "u1", "v1"], 2.2, 0.8, { front: 0.5 }), { n: 3, loot: "crate" });
    it(P, "pallet", rMid(P, H, 1.3, 1.1, { pad: 0.5 }), { load: "boxes" });
    lit(P, H, (H.u0 + H.u1) / 2, (H.v0 + H.v1) / 2, { kind: "strip", len: 1.2, axis: F.onZ ? "x" : "z", r: 4.8, i: 0.5, color: 0xf2f4ff });
    void g;
  }

  // ---- THE CRASH FLOOR -------------------------------------------------------
  function planCrash(P, hall, cross, A, Bm, C, D, E, H) {
    A.use = "bunks"; Bm.use = "bunks"; C.use = "bunks"; D.use = "day"; E.use = "lockers"; H.use = "dead";
    A.fin = ["wood", 0x9a8a78]; Bm.fin = ["wood", 0x9a8a78]; C.fin = ["wood", 0x9a8a78]; D.fin = ["wood", 0xa89a88]; E.fin = ["tile", 0xd8d4c8];
    upperHalls(P, hall, cross);
    dressBunks(P, A, "v1", { beds: "bunk", n: 6, lockers: true });
    dressBunks(P, C, "v1", { beds: "bunk", n: 6, lockers: true });
    dressBunks(P, Bm, "v0", { beds: "floor", n: 6 });
    dressDay(P, D, "v0");
    dressLockers(P, E);
    dressDead(P, H, "u0");
  }

  // ---- THE TOP FLOOR: his men, his family, and him at the far end -------------
  function planBoss(P, hall, cross, A, Bm, C, D, E, H) {
    A.use = "boss"; Bm.use = "bed"; C.use = "family"; D.use = "guards"; E.use = "diner"; H.use = "kids";
    A.fin = ["wood", 0x7e6450]; Bm.fin = ["wood", 0x94785e]; C.fin = ["wood", 0x8a705a]; D.fin = ["wood", 0x8a7a68];
    E.fin = ["tile", 0xe2ddd0]; H.fin = ["wood", 0x9c8468];
    P.homely = true;
    upperHalls(P, hall, cross);
    dressBoss(P, A, "v1");
    dressGuards(P, D, "v0");
    dressFamily(P, C, "v1");
    dressBed(P, Bm, "v0");
    dressDiner(P, E);
    dressBed(P, H, "u0", { kids: true });
    // a man on his door
    const F = P.F;
    const dA = clamp(2.4, 1.2, P.g.uf - 1.0);
    guard(P, dA + 1.3, -HW + 0.55, 0, 1);
    // whoever garrisons the floor takes posts in this order (city/occupy.js
    // posts two men up here on a gang HQ): the stair door first, then his desk
    const sg = P.guards.indexOf(P.stairGuard);
    if (sg > 0) P.guards.unshift(P.guards.splice(sg, 1)[0]);
    while (P.family.length < 3) { const c = F.pt(P.g.uf + 2.0 + P.family.length, -HW - 2.0); P.family.push({ x: c.x, z: c.z, face: F.yaw(0, 1) }); }
  }

  // the halls of an upper floor: a man facing the stair door, another down
  // the spine, the lights
  function upperHalls(P, hall, cross) {
    const F = P.F, g = P.g;
    const mv = F.mouth ? F.mouth.v : g.cv0 + 2.2;
    guard(P, g.cu0 - 1.1, clamp(mv - 2.6, HW + 0.4, F.VR - 1.0), 0, 1);     // beside the stair door, watching it
    P.stairGuard = P.guards[P.guards.length - 1];
    guard(P, g.xh0 - 3.6, -0.7, 1, 0);                                       // down the spine, behind its table
    guard(P, g.cu0 - 1.0, clamp(P.doors.E + 1.5, F.VL + 1.0, -HW - 0.5), 0, 1);
    guard(P, g.uf * 0.6, -0.8, 1, 0);
    for (let u = 2.2; u < g.xh0 - 1.0; u += 4.8) lit(P, hall, u, 0, { kind: P.homely ? "dome" : "bulb", r: 4.4, i: 0.5, color: 0xffe0b0, drop: 0.4 });
    lit(P, cross, g.cu0 - XH / 2, (F.VL - HW) / 2, { kind: P.homely ? "dome" : "bulb", r: 4.4, i: 0.45, color: 0xffe0b0, drop: 0.4 });
    lit(P, cross, g.cu0 - XH / 2, (HW + g.cv0) / 2, { kind: P.homely ? "dome" : "bulb", r: 4.4, i: 0.5, color: 0xffe0b0, drop: 0.4 });
    if (!P.homely) {
      const cp = F.pt(g.xh0 - 2.6, -0.72);
      it(P, "tipped", { x: cp.x, z: cp.z, longX: F.onZ, lx: -F.nx, lz: -F.nz });
      rTake(hall, g.xh0 - 3.1, g.xh0 - 2.1, -1.47, 0.03);
    }
    if (!P.homely) P.tags = [{ along: "v", at: g.xh0, c: clamp(mv, HW + 2.0, F.VR - 2.0), side: 1 }];
  }

  // ---- A PLATE TOO SMALL FOR A HALL: two rooms. The street room is the
  // lounge (or the floor's own use upstairs); the back one, behind a wall
  // whose door is at the far end, holds the count on the ground floor. ------
  function planSmall(P) {
    const F = P.F, U = F.U, VL = F.VL, VR = F.VR, kind = P.kind;
    const back = clamp(U * 0.32, 3.0, 4.6);
    const two = U - back >= 5.2 && VR - VL >= 5.5;
    const us = two ? U - back : U;
    const front = addRoom(P, "A", kind === "ground" ? "lounge" : kind, 0, us, VL, VR);
    const rear = two ? addRoom(P, "H", kind === "ground" ? "count" : "", us, U, VL, VR) : null;
    P.g = { cu0: us, cv0: VR, xh0: us, uf: us };
    if (two) {
      const w = addWall(P, "v", us, VL, VR);
      // the doorway is pushed to the end away from the stair core
      const dv = F.core ? VL + 1.0 : (hsh(P.b, 0, 1, 2, 0x51) < 0.5 ? VL + 1.0 : VR - 1.0);
      addDoor(P, w, dv, 1.0, kind === "ground" ? "steel" : "wood", { hinge: dv < 0 ? -1 : 1, into: 1 });
      P.doors = { H: dv };
    } else P.doors = {};
    if (kind === "ground") {
      front.fin = ["wood", 0xa89a88];
      const s = hsh(P.b, 0, 3, 1, 0x52) < 0.5 ? 1 : -1;
      for (const q of [s, -s]) {
        if (P.post.lookout) break;
        const u = 1.35, v = q * 1.6;
        if (v - 0.3 < front.v0 || v + 0.3 > front.v1) continue;
        const lp = F.pt(u, v);
        rTake(front, u - 0.3, u + 0.3, v - 0.3, v + 0.3);
        P.post.lookout = { x: lp.x, z: lp.z, face: F.yaw(0, -q), seat: "chair", cushion: 0.45 };
        it(P, "foldchair", { x: lp.x, z: lp.z, yaw: F.yaw(0, -q), seat: true, post: true });
      }
      dressLounge(P, front, "u0", { guard: true });
      if (rear) dressCount(P, rear, P.doors.H);
      else {
        // one room: the count table at the back of it
        const tu = U - 2.0, tv = clamp(0, VL + 1.3, VR - 1.3), tp = F.pt(tu, tv), cp = F.pt(tu + 0.83, tv);
        it(P, "counttable", { x: tp.x, z: tp.z, ax: F.onZ, sgn: F.onZ ? F.nz : F.nx });
        P.post.table = { x: tp.x, z: tp.z };
        P.post.counter = { x: cp.x, z: cp.z, face: F.yaw(-1, 0), seat: "chair", cushion: 0.45 };
        it(P, "foldchair", { x: cp.x, z: cp.z, yaw: F.yaw(-1, 0), seat: true, post: true });
        lit(P, front, tu, tv, { kind: "cage", drop: 0.7, r: 3.8, i: 0.95 });
      }
      guard(P, Math.min(us - 1.0, 4.4), 1.3, -1, 0); guard(P, us - 1.2, -1.2, -1, 0);
    } else if (kind === "kitchen") {
      front.fin = ["vinyl", 0xc2bcaa];
      dressLab(P, front, "u1");
      if (rear) dressPack(P, rear, "u0");
    } else if (kind === "boss") {
      front.fin = ["wood", 0x7e6450];
      P.homely = true;
      dressBoss(P, front, "u1");
      if (rear) dressBed(P, rear, "u0");
    } else {
      front.fin = ["wood", 0x9a8a78];
      dressBunks(P, front, "u1", { beds: "floor", n: 4 });
      if (rear) dressDay(P, rear, "u0");
    }
    for (let i = P.guards.length; i < 4; i++) {
      const m = rMid(P, front, 0.6, 0.6, { at: [front.u0 + 1.5 + i * 1.1, (i & 1) ? front.v0 + 1.2 : front.v1 - 1.2] });
      if (m) guard(P, m.u, m.v, 1, 0);
    }
    while (kind === "boss" && P.family.length < 3) {
      const m = rMid(P, front, 0.6, 0.6, { at: [front.u0 + 2.0, front.v0 + 1.5 + P.family.length * 1.2] });
      if (!m) break;
      P.family.push({ x: m.x, z: m.z, face: F.yaw(1, 0) });
    }
    return P;
  }

  // one plan per storey, kept on the building record (the stair core is fixed
  // from the shell's birth, so the plan never changes)
  function planOf(b, r, k, n) {
    const key = k + ":" + n + ":" + ((b.stairPlan || coreOf(b)) ? 1 : 0);
    const cache = b._hidePlans || (b._hidePlans = Object.create(null));
    if (cache[key]) return cache[key];
    let P = null;
    try { P = planFloor(b, r, k, n); } catch (e) { P = null; if (window.console) console.warn("[hideout plan]", e); }
    if (P) cache[key] = P;
    return P;
  }

  // WHERE THE BACK DOOR GOES, asked by the shell before it is built
  // (buildings.js "GANG-RUN HIDEOUT"): the ground floor is planned on a
  // stand-in record with the same size, street door, origin and stair core
  // (CBZ.cityStairPlan is pure, so the core lands where the real one will),
  // and the answer is where its back passage meets the back wall: { lat,
  // lat0, lat1 } in metres along the street door's tangent (-nz, nx), the
  // frame the shell cuts its holes in. null: a plate too small for halls.
  CBZ.hideoutBackDoorSpan = function (w, d, side, ox, oz, storeys) {
    if (!CBZ.interiorFloorRoom || !(w > 0) || !(d > 0)) return null;
    const ld = side === 0 ? { x: 0, z: -d / 2, nx: 0, nz: 1 } : side === 1 ? { x: 0, z: d / 2, nx: 0, nz: -1 }
      : side === 2 ? { x: -w / 2, z: 0, nx: 1, nz: 0 } : { x: w / 2, z: 0, nx: -1, nz: 0 };
    const n = Math.max(1, storeys | 0);
    const b = { w: w, d: d, ox: ox || 0, oz: oz || 0, wt: 0.4, FH: 3.2, storeys: n, localDoor: ld, shaftRects: [], keepRects: [] };
    if (n >= 2 && CBZ.cityStairPlan) b.stairPlan = CBZ.cityStairPlan(b) || null;
    const r = CBZ.interiorFloorRoom(b, 0);
    if (!r) return null;
    let P = null;
    try { P = planFloor(b, r, 0, n); } catch (e) { P = null; }
    if (!P || !P.back) return null;
    // the plan's v runs along +-(the street door's tangent): s says which
    const s = P.F.tx * -ld.nz + P.F.tz * ld.nx >= 0 ? 1 : -1;
    return { lat: P.back.v * s, lat0: P.back.lo * s, lat1: P.back.hi * s };
  };

  /* ========================================================================
     2. DRAWING — pieces in building-local metres, standing on B.fy.
     Everything is several parts at its real size, merged into the fit-out's
     buckets (one draw per material per floor); no real lights, the fixtures
     are baked (B.light kind "none" behind a fitting drawn here).
     ======================================================================== */
  const COL = {
    metal: 0x3c4046, steel: 0xaeb3b7, steelD: 0x7d8387, black: 0x17181a,
    crate: 0x8a6a45, crateD: 0x6b5236,
    // a US note, seen as a strapped bundle: the face note is a dark green-grey,
    // the cut edges of a hundred notes read a shade lighter
    billFace: 0x5d6b56, billEdge: 0x86907a,
    rubber: 0xb8864f, glass: 0xcfe3e0, jug: 0xe8ece6, tarp: 0x3f6784, sheet: 0xdfe6e8,
    card: 0xa9875a, cardD: 0x8c6d45, web: 0x151613,
  };
  // currency straps: mustard ($100s), violet ($20s), brown ($50s)
  const STRAPS = [0xc9a13b, 0x8a5aa0, 0x9a6b45];
  const CAN = [0xc0392b, 0x2e6fbf, 0xd8d8d0, 0x2f7d3a, 0xd9a520, 0x1f1f22];
  const SHEETS = [0xc9b8a0, 0x8fa3b8, 0xb89a9a, 0xd8d2c0, 0x7f8f78, 0x9d8ab0];
  const BLANKETS = [0x3f4d6b, 0x6e3434, 0x55613f, 0x5c5c63, 0x7a6248];
  const GARMENTS = [0x2b2d33, 0x6d2c2c, 0x2f4a6d, 0xc9c4b8, 0x3d5a3a, 0x8a6d3b, 0x1c1c1c];

  function mulHex(hex, f) {
    const r = Math.min(255, ((hex >> 16) & 255) * f) | 0, g = Math.min(255, ((hex >> 8) & 255) * f) | 0, b = Math.min(255, (hex & 255) * f) | 0;
    return (r << 16) | (g << 8) | b;
  }
  // A PIECE FRAME. forward = (fx, fz) (axis-aligned), lateral = (fz, -fx);
  // p(lat, up, fwd, across, h, deep, col, o) draws a box whose BOTTOM is at
  // y0 + up; `across` runs along lateral, `deep` along forward.
  function frame(B, x, z, fx, fz, y0) {
    fx = Math.round(fx); fz = Math.round(fz);
    const lx = fz, lz = -fx, fwdX = fx !== 0;
    return function (lat, up, fwd, across, h, deep, col, o) {
      return B.box(x + lat * lx + fwd * fx, y0 + up + h / 2, z + lat * lz + fwd * fz,
        fwdX ? deep : across, h, fwdX ? across : deep, col, o);
    };
  }
  function piece(B, x, z, yaw) { return frame(B, x, z, Math.sin(yaw), Math.cos(yaw), B.fy); }
  // ROUND THINGS from two crossed boxes: an octagon at room scale. Upright
  // (y0 = bottom) and lying (yc = axis height). The twin is a hair shorter so
  // the two caps never share a plane.
  function cyl(B, x, y0, z, r, h, col, o) {
    const a = 2 * r, b2 = a * 0.72;
    B.box(x, y0 + h / 2, z, a, h, b2, col, o);
    B.box(x, y0 + h / 2 - 0.0005, z, b2, h - 0.001, a, col, o);
  }
  function cylH(B, x, yc, z, r, len, ax, col, o) {
    const a = 2 * r, b2 = a * 0.72;
    B.box(x, yc, z, ax ? len : b2, a, ax ? b2 : len, col, o);
    B.box(x, yc, z, ax ? len - 0.001 : a, b2, ax ? a : len - 0.001, col, o);
  }
  // a thin square ring (lamp cages, pot rims, tank collars)
  function ring(B, x, y, z, r, t, col) {
    B.box(x, y, z - r, 2 * r, t, t, col); B.box(x, y, z + r, 2 * r, t, t, col);
    B.box(x - r, y, z, t, t, 2 * r - t, col); B.box(x + r, y, z, t, t, 2 * r - t, col);
  }
  function seatAt(wx, y, wz, face, kind, cushion, lot) {
    if (!CBZ.propRegisterSeat) return null;
    const near = CBZ.propNearestSeat ? CBZ.propNearestSeat(wx, wz, 0.2, y) : null;
    if (near) return near;
    return CBZ.propRegisterSeat(wx, y, wz, face, kind, lot || null, { cushion: cushion, floorBelow: 0 });
  }

  // ---- FIXTURES (the fitting is drawn here; the light is baked) -------------
  // a bare bulb in a wire cage on a cord: the count table, the crash floor
  function cageLight(B, x, z, o) {
    o = o || {};
    const drop = o.drop || 0.55, yb = B.ceil - drop, wire = 0x2a2a2a;
    B.box(x, B.ceil - 0.012, z, 0.1, 0.024, 0.1, 0xd6d2c8);                       // ceiling rose
    B.box(x, B.ceil - drop / 2, z, 0.009, drop, 0.009, 0x151515);                 // cord
    B.box(x, yb - 0.035, z, 0.042, 0.07, 0.042, 0x1c1c1e);                         // lampholder
    B.box(x, yb - 0.105, z, 0.058, 0.075, 0.058, 0xfff2cc, { glow: true });        // the bulb
    if (o.cage !== false) {
      const r = 0.05;
      B.box(x - r, yb - 0.105, z, 0.005, 0.13, 0.005, wire); B.box(x + r, yb - 0.105, z, 0.005, 0.13, 0.005, wire);
      B.box(x, yb - 0.105, z - r, 0.005, 0.13, 0.005, wire); B.box(x, yb - 0.105, z + r, 0.005, 0.13, 0.005, wire);
      ring(B, x, yb - 0.04, z, r, 0.005, wire);
      ring(B, x, yb - 0.17, z, r * 0.6, 0.005, wire);
    }
    return B.light(x, z, { kind: "none", y: yb - 0.005, r: o.r || 4.2, i: o.i == null ? 0.7 : o.i,
      color: o.color == null ? 0xffdca0 : o.color, rect: o.rect || null });
  }
  // a twin-tube shop light on two chains: the cook's bench
  function shopLight(B, x, z, ax, o) {
    o = o || {};
    const L = 1.22, drop = o.drop || 0.5, yb = B.ceil - drop;
    for (let s = -1; s <= 1; s += 2) {
      const px = x + (ax ? s * 0.45 : 0), pz = z + (ax ? 0 : s * 0.45);
      B.box(px, B.ceil - drop / 2, pz, 0.012, drop, 0.012, 0x4a4a4a);             // chain
      B.box(px, B.ceil - 0.006, pz, 0.05, 0.012, 0.05, 0x4a4a4a);                  // hook plate
    }
    B.box(x, yb - 0.03, z, ax ? L : 0.21, 0.05, ax ? 0.21 : L, 0xe6e6e0);          // reflector
    B.box(x, yb - 0.005, z, ax ? L - 0.1 : 0.08, 0.02, ax ? 0.08 : L - 0.1, 0xb8bab8);   // ballast box
    for (let s = -1; s <= 1; s += 2)
      B.box(x + (ax ? 0 : s * 0.05), yb - 0.07, z + (ax ? s * 0.05 : 0), ax ? L - 0.06 : 0.028, 0.028, ax ? 0.028 : L - 0.06, 0xfdfcf4, { glow: true });
    return B.light(x, z, { kind: "none", y: yb - 0.07 + 0.1, r: o.r || 4.8, i: o.i == null ? 0.7 : o.i,
      color: o.color == null ? 0xf4f6ff : o.color, rect: o.rect || null });
  }

  // ---- CEILINGS --------------------------------------------------------------
  // a drywall ceiling on the slab's underside, grubby, a leak's tide mark or two
  function drywallCeiling(B, x0, z0, x1, z1, tint, salt) {
    const y = B.ceil - 0.01;
    B.plane(x0, z0, x1, z1, y, "plaster", tint, { down: true, cell: 0.9 });
    const stain = mulHex(tint, 0.86);
    for (let i = 0; i < 2; i++) {
      if (B.h(i, 3, salt) < 0.35) continue;
      const cx = x0 + 1 + B.h(i, 1, salt) * Math.max(0.1, x1 - x0 - 2), cz = z0 + 1 + B.h(i, 2, salt) * Math.max(0.1, z1 - z0 - 2);
      if (!B.clear(cx, cz, 0.6)) continue;
      // three offset blotches, each a millimetre lower than the last: a
      // ragged tide mark, not concentric squares
      const w = 0.5 + B.h(i, 4, salt) * 0.5;
      B.box(cx, y - 0.002, cz, w, 0.002, w * 0.7, stain, { mat: "plaster", faces: 8 });
      B.box(cx + w * 0.3, y - 0.003, cz + w * 0.15, w * 0.6, 0.002, w * 0.55, stain, { mat: "plaster", faces: 8 });
      B.box(cx - w * 0.2, y - 0.004, cz - w * 0.25, w * 0.45, 0.002, w * 0.4, mulHex(stain, 0.9), { mat: "plaster", faces: 8 });
    }
  }
  // a gutted ceiling: the floorboards of the storey above on exposed joists
  // (16" centres, spanning the short way), clipped round the stair well
  function joistCeiling(B, x0, z0, x1, z1) {
    const top = B.ceil - 0.01, jh = 0.2;
    B.plane(x0, z0, x1, z1, top, "wood", 0xa8977e, { down: true, cell: 0.9 });
    const alongX = (x1 - x0) <= (z1 - z0);          // joists span the short way
    const holes = B.holes ? B.holes("ceil") : [];
    const span0 = alongX ? x0 : z0, span1 = alongX ? x1 : z1;
    const run0 = alongX ? z0 : x0, run1 = alongX ? z1 : x1;
    for (let u = run0 + 0.2; u <= run1 - 0.1; u += 0.406) {
      // the clear runs of this joist
      let segs = [[span0, span1]];
      for (let h = 0; h < holes.length; h++) {
        const R = holes[h];
        const hu0 = alongX ? R.z0 : R.x0, hu1 = alongX ? R.z1 : R.x1;
        if (u + 0.03 < hu0 || u - 0.03 > hu1) continue;
        const hs0 = alongX ? R.x0 : R.z0, hs1 = alongX ? R.x1 : R.z1;
        const nx = [];
        for (let s = 0; s < segs.length; s++) {
          const a = segs[s][0], c = segs[s][1];
          if (hs1 <= a || hs0 >= c) { nx.push(segs[s]); continue; }
          if (hs0 > a) nx.push([a, hs0]);
          if (hs1 < c) nx.push([hs1, c]);
        }
        segs = nx;
      }
      for (let s = 0; s < segs.length; s++) {
        const a = segs[s][0], c = segs[s][1];
        if (c - a < 0.3) continue;
        if (alongX) B.box((a + c) / 2, top - jh / 2, u, c - a, jh, 0.045, 0x9a8466, { mat: "wood", uv: 1.2 });
        else B.box(u, top - jh / 2, (a + c) / 2, 0.045, jh, c - a, 0x9a8466, { mat: "wood", uv: 1.2 });
      }
    }
  }

  // ---- WALLS -------------------------------------------------------------------
  // the four facade faces, cut round the windows and the street door into the
  // rects of wall actually there: [{W, a0, a1, y0, y1}]
  function facadeWalls(B) {
    const b = B.b, wt = wtOf(b), hw = b.w / 2 - wt, hd = b.d / 2 - wt;
    return [
      { axis: "x", at: -hd, side: 1, lo: -hw, hi: hw }, { axis: "x", at: hd, side: -1, lo: -hw, hi: hw },
      { axis: "z", at: -hw, side: 1, lo: -hd, hi: hd }, { axis: "z", at: hw, side: -1, lo: -hd, hi: hd },
    ];
  }
  function wallRects(B, withDoor) {
    const d = doorOf(B.b), wins = B.windows(), walls = facadeWalls(B);
    const top = B.ceil, bot = B.fy, out = [];
    for (let wi = 0; wi < walls.length; wi++) {
      const W = walls[wi], ops = [];
      W.face = W.axis === "x" ? (W.side > 0 ? 16 : 32) : (W.side > 0 ? 1 : 2);
      W.door = null;
      for (let i = 0; i < wins.length; i++) {
        const w = wins[i];
        if (w.axis !== W.axis || w.side !== -W.side) continue;
        const c = W.axis === "x" ? w.x : w.z;
        ops.push({ a0: c - w.hw - 0.02, a1: c + w.hw + 0.02, v0: Math.max(bot, w.y - w.hh - 0.02), v1: Math.min(top, w.y + w.hh + 0.02) });
      }
      if (withDoor) {
        // the street door, and the back door when the shell has one
        const ds = [d, B.b.backDoor || null];
        for (let q = 0; q < ds.length; q++) {
          const dd = ds[q];
          if (!dd) continue;
          const on = W.axis === "x" ? Math.abs(dd.nz - W.side) < 0.01 : Math.abs(dd.nx - W.side) < 0.01;
          if (!on) continue;
          const c = W.axis === "x" ? dd.x : dd.z;
          W.door = [c - DOORW / 2 - 0.08, c + DOORW / 2 + 0.08];
          ops.push({ a0: W.door[0], a1: W.door[1], v0: bot, v1: Math.min(top, B.y0 + (q ? 2.3 : 2.6)) });
        }
      }
      ops.sort(function (p, q) { return p.a0 - q.a0; });
      const put = function (a, c, ya, yb) { if (c - a >= 0.02 && yb - ya >= 0.02) out.push({ W: W, a0: a, a1: c, y0: ya, y1: yb }); };
      let cur = W.lo;
      for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        const a0 = Math.max(cur, o.a0), a1 = Math.min(W.hi, o.a1);
        put(cur, a0, bot, top);
        if (a1 > a0) { put(a0, a1, bot, o.v0); put(a0, a1, o.v1, top); }
        cur = Math.max(cur, a1);
      }
      put(cur, W.hi, bot, top);
    }
    return out;
  }
  function wallBox(B, W, a0, a1, y0, y1, off, th, col, o) {
    const at = W.at + W.side * (off + th / 2);
    if (W.axis === "x") return B.box((a0 + a1) / 2, (y0 + y1) / 2, at, a1 - a0, y1 - y0, th, col, o);
    return B.box(at, (y0 + y1) / 2, (a0 + a1) / 2, th, y1 - y0, a1 - a0, col, o);
  }
  // THE FINISH over the facade's inside: real brick at real coursing (fitout.js
  // draws it 20 x 7.6 cm) or painted plaster, full height, a painted skirting broken at
  // the street door, and a leak's streak down a stretch of blank wall.
  function skinWalls(B, mat, tint, withDoor, o) {
    o = o || {};
    const rects = wallRects(B, withDoor);
    const stain = mulHex(tint, mat === "brick" ? 0.72 : 0.84);
    const salt = o.salt || 0x5e;
    let streaks = 0;
    for (let i = 0; i < rects.length; i++) {
      const R = rects[i];
      wallBox(B, R.W, R.a0, R.a1, R.y0, R.y1, 0.007, 0.01, tint, { mat: mat, faces: R.W.face });
      // a tapered leak streak from the ceiling on a full-height blank stretch
      if (streaks < 3 && R.y0 <= B.fy + 0.01 && R.y1 >= B.ceil - 0.01 && R.a1 - R.a0 > 1.3 && B.h(i, 1, salt) < 0.45) {
        const c = R.a0 + 0.5 + B.h(i, 2, salt) * (R.a1 - R.a0 - 1.0), top = B.ceil;
        const tiers = [[0.46, 0.0, 0.42], [0.3, 0.42, 0.95], [0.16, 0.95, 1.5]];
        for (let t = 0; t < tiers.length; t++)
          wallBox(B, R.W, c - tiers[t][0] / 2, c + tiers[t][0] / 2, top - tiers[t][2], top - tiers[t][1], 0.017, 0.009, stain, { mat: mat, faces: R.W.face });
        streaks++;
      }
    }
    // skirting: painted timber, 12 cm, a proud top edge; broken at the door
    const walls = [];
    for (let i = 0; i < rects.length; i++) if (walls.indexOf(rects[i].W) < 0) walls.push(rects[i].W);
    const sk = o.skirt == null ? 0x4a443e : o.skirt;
    for (let wi = 0; wi < walls.length; wi++) {
      const W = walls[wi];
      const runs = W.door ? [[W.lo, W.door[0]], [W.door[1], W.hi]] : [[W.lo, W.hi]];
      for (let r = 0; r < runs.length; r++) {
        if (runs[r][1] - runs[r][0] < 0.05) continue;
        wallBox(B, W, runs[r][0], runs[r][1], B.fy, B.fy + 0.11, 0.012, 0.018, sk, { faces: W.face | 4 });
        wallBox(B, W, runs[r][0], runs[r][1], B.fy + 0.11, B.fy + 0.125, 0.012, 0.01, mulHex(sk, 1.15), { faces: W.face | 4 });
      }
    }
    return rects;
  }
  // ---- WINDOWS: panes merged into the openings they are, then covered --------
  function winRuns(B, cuts) {
    const all = B.windows(), W = [];
    for (let i = 0; i < all.length; i++) {
      const w = all[i];
      if (w.y < B.fy + 0.3 || w.y > B.ceil) continue;
      W.push({ axis: w.axis, side: w.side, y: w.y, hh: w.hh, c: w.axis === "x" ? w.x : w.z, hw: w.hw });
    }
    W.sort(function (p, q) {
      return (p.axis < q.axis ? -1 : p.axis > q.axis ? 1 : 0) || (p.side - q.side) || (Math.round(p.y * 10) - Math.round(q.y * 10)) || (p.c - q.c);
    });
    const runs = [];
    for (let i = 0; i < W.length; i++) {
      const w = W[i], r = runs[runs.length - 1];
      if (r && r.axis === w.axis && r.side === w.side && Math.abs(r.y - w.y) < 0.1 && Math.abs(r.hh - w.hh) < 0.1 && w.c - w.hw <= r.a1 + 0.35) {
        r.a1 = Math.max(r.a1, w.c + w.hw); r.n++;
      } else runs.push({ axis: w.axis, side: w.side, y: w.y, hh: w.hh, a0: w.c - w.hw, a1: w.c + w.hw, n: 1, first: w });
    }
    // an opening that runs past a partition is dressed as two, one per room
    // (cuts: [{axis, side, at}], one per place a partition meets a facade)
    if (cuts) for (let q = 0; q < cuts.length; q++) {
      const cut = cuts[q];
      for (let i = runs.length - 1; i >= 0; i--) {
        const r = runs[i];
        if (r.axis !== cut.axis || (cut.side != null && r.side !== cut.side) || !(cut.at > r.a0 + 0.1 && cut.at < r.a1 - 0.1)) continue;
        const r2 = Object.assign({}, r, { a0: cut.at + 0.09, first: null });
        r.a1 = cut.at - 0.09;
        runs.splice(i + 1, 0, r2);
      }
    }
    return runs;
  }
  // is there an opening on the facade wall at x = wx (axis "z" runs) or
  // z = wz (axis "x" runs) between a0..a1 and heights y0..y1? (wall-hung things
  // never hang in front of glass)
  function windowAt(B, onX, wallAt, a0, a1, y0, y1) {
    const runs = winRuns(B);
    for (let i = 0; i < runs.length; i++) {
      const r = runs[i];
      if ((r.axis === "z") !== onX) continue;                 // "z" runs sit on the ±x walls
      if (Math.sign(wallAt) !== r.side) continue;
      if (r.a1 + 0.05 < a0 || r.a0 - 0.05 > a1) continue;
      if (r.y + r.hh < y0 || r.y - r.hh > y1) continue;
      return true;
    }
    return false;
  }
  // what covers each opening on the inside: pick(run, i) -> "curtain"|"board"|"brick"|"foil"|"fan"|null
  function dressWindows(B, pick, cuts) {
    const b = B.b, wt = wtOf(b), runs = winRuns(B, cuts);
    for (let i = 0; i < runs.length; i++) {
      const w = runs[i];
      const kind = pick(w, i);
      if (!kind) continue;
      const alongX = w.axis === "x";
      const face = alongX ? w.side * (b.d / 2 - wt) : w.side * (b.w / 2 - wt);
      const at = function (off) { return face - w.side * off; };
      const bx = function (a, y, off, len, h, th, col, o) {
        if (alongX) B.box(a, y, at(off), len, h, th, col, o);
        else B.box(at(off), y, a, th, h, len, col, o);
      };
      const c = (w.a0 + w.a1) / 2, W2 = w.a1 - w.a0, yb = w.y - w.hh, yt = Math.min(B.ceil - 0.04, w.y + w.hh);
      const board = function (a0, a1, y0, y1) {
        if (a1 - a0 < 0.05 || y1 - y0 < 0.05) return;
        // PLYWOOD, the way a window is actually boarded: 1.22 m sheets screwed
        // over the opening, a dark 4 mm gap at every joint, weathered tone
        // varying sheet to sheet, a line of screw heads round each edge. (It
        // was the oak FLOOR texture stood on end: 20 cm "planks" across the
        // whole wall, reading as panelling.)
        const L = a1 - a0, n = Math.max(1, Math.ceil(L / 1.22)), sw = L / n, H = y1 - y0;
        bx((a0 + a1) / 2, (y0 + y1) / 2, 0.022, L, H, 0.006, 0x2a2622);                    // shadow behind the joints
        for (let q = 0; q < n; q++) {
          const s0 = a0 + q * sw, sc = s0 + sw / 2;
          const tone = mulHex(0xb89c74, 0.84 + 0.18 * B.h(sc, y0, 0x91 + q));
          bx(sc, (y0 + y1) / 2, 0.036, sw - 0.004, H - 0.004, 0.018, tone, { mat: "plaster", uv: 0.9 });
          const nS = Math.max(2, Math.round(H / 0.35));
          for (let r = 0; r <= nS; r++) for (const e of [-1, 1]) bx(sc + e * (sw / 2 - 0.03), y0 + 0.03 + r * (H - 0.06) / nS, 0.046, 0.012, 0.012, 0.004, 0x3a3632);
          for (const yy of [y0 + 0.03, y1 - 0.03]) for (let r = 1; r < 3; r++) bx(s0 + r * sw / 3, yy, 0.046, 0.012, 0.012, 0.004, 0x3a3632);
        }
      };
      if (kind === "curtain") {
        const ytop = Math.min(B.ceil - 0.05, yt + 0.14), ybot = Math.max(B.fy + 0.02, yb - 0.12);
        bx(c, ytop + 0.02, 0.07, W2 + 0.34, 0.022, 0.022, 0x3a3a3a);                    // rod
        for (let s = -1; s <= 1; s += 2) bx(c + s * (W2 / 2 + 0.14), ytop + 0.02, 0.035, 0.03, 0.05, 0.05, 0x3a3a3a);   // brackets
        const col = SHEETS[Math.floor(B.h(c, w.y, 0xa1 + i) * SHEETS.length) % SHEETS.length];
        const pulled = B.h(c, w.y, 0xa2 + i) < 0.5;
        // two panels, each pleated: strips alternating depth and shade
        const full = W2 + 0.26, panel = pulled ? Math.min(full * 0.28, 0.9) : full / 2;
        for (let s = -1; s <= 1; s += 2) {
          const pa0 = s < 0 ? c - full / 2 : c + full / 2 - panel;
          const n = Math.max(2, Math.round(panel / 0.12));
          const pw = panel / n;
          for (let q = 0; q < n; q++)
            bx(pa0 + (q + 0.5) * pw, (ytop + ybot) / 2, (q & 1) ? 0.1 : 0.085, pw + 0.004, ytop - ybot, 0.012, (q & 1) ? col : mulHex(col, 0.86));
        }
      } else if (kind === "board") {
        board(w.a0 - 0.06, w.a1 + 0.06, yb - 0.06, yt + 0.06);
      } else if (kind === "brick") {
        // BRICKED UP: the opening filled with the wall's own brick, a touch
        // cleaner than the old wall around it, a concrete lintel and sill
        // marking where the window was. A count room has no windows.
        const t = B.brickTint || 0xc9bdb2;
        bx(c, (yb + yt) / 2, 0.012, W2 + 0.02, yt - yb + 0.02, 0.012, mulHex(t, 1.05), { mat: "brick" });
        bx(c, yt + 0.05, 0.02, W2 + 0.2, 0.1, 0.02, 0xa8a49c, { mat: "concrete" });
        bx(c, yb - 0.03, 0.03, W2 + 0.2, 0.06, 0.04, 0xa8a49c, { mat: "concrete" });
      } else if (kind === "foil") {
        bx(c, (yb + yt) / 2, 0.02, W2 + 0.06, yt - yb + 0.06, 0.004, 0xc9ced2);
        bx(c, yt + 0.02, 0.024, W2 + 0.1, 0.045, 0.004, 0xb49a62);                     // tape
        bx(c, yb - 0.02, 0.024, W2 + 0.1, 0.045, 0.004, 0xb49a62);
      } else if (kind === "fan") {
        // a box fan standing on the sill of the first pane, blowing out;
        // the rest of the opening boarded round it
        // (a run cut at a partition has lost its first pane: the fan stands at its near end)
        const f = w.first || { c: w.a0 + Math.min(0.4, W2 / 2), hw: Math.min(0.3, W2 / 2) };
        const fs = Math.min(0.52, f.hw * 2 - 0.04, w.hh * 2 - 0.04);
        const fc = f.c, fy0 = yb + 0.01;
        // (it stands IN the reveal, on the sill, its grille flush with the room face)
        bx(fc, fy0 + fs / 2, -0.06, fs, fs, 0.11, 0xd9d9d3);                             // housing
        bx(fc, fy0 + fs / 2, 0.0, fs - 0.05, fs - 0.05, 0.004, 0x2b2b2b);               // grille
        for (let q = -2; q <= 2; q++) bx(fc + q * (fs - 0.05) / 5, fy0 + fs / 2, 0.004, 0.006, fs - 0.06, 0.004, 0xbdbdb6);   // grille bars
        bx(fc, fy0 + fs / 2, 0.008, 0.07, 0.07, 0.006, 0x9a9a94);                        // hub
        bx(fc + fs * 0.34, fy0 + fs + 0.012, -0.06, 0.05, 0.024, 0.04, 0x4a4a4a);        // speed knob
        bx(fc, fy0 + fs + 0.01, -0.06, 0.12, 0.02, 0.03, 0xbdbdb6);                       // carry handle
        board(w.a0 - 0.06, fc - fs / 2 - 0.01, yb - 0.06, yt + 0.06);
        board(fc + fs / 2 + 0.01, w.a1 + 0.06, yb - 0.06, yt + 0.06);
        board(fc - fs / 2 - 0.01, fc + fs / 2 + 0.01, fy0 + fs + 0.05, yt + 0.06);
      }
    }
  }

  // ---- LOOSE FURNITURE ---------------------------------------------------------
  // A FOLDING CHAIR is the lightest thing in the room: loose (B.loose, an
  // instance you shove and bowl over, its seat riding along), and only drawn
  // static when the fit-out has no loose pieces.
  function foldChairParts(p) {
    const m = COL.metal, s = 0x5d6166;
    for (let a = -1; a <= 1; a += 2) {
      p(a * 0.19, 0, 0.17, 0.025, 0.42, 0.025, m);             // front legs
      p(a * 0.19, 0, -0.19, 0.025, 0.86, 0.025, m);            // rear legs, up into the back
      p(a * 0.19, 0.4, -0.01, 0.022, 0.022, 0.36, m);           // seat rails
    }
    p(0, 0.18, 0.17, 0.36, 0.02, 0.02, m);                     // stretchers
    p(0, 0.18, -0.19, 0.36, 0.02, 0.02, m);
    p(0, 0.42, 0, 0.42, 0.03, 0.42, s);                        // seat -> 0.45
    p(0, 0.6, -0.195, 0.4, 0.22, 0.022, s);                    // back panel
  }
  // `post`: a chair somebody is posted in (the lookout's, the counter's). It
  // is fixed and has no collider: a body posted on a loose chair shoved it
  // off across the floor and was left sitting on air.
  function foldChair(B, x, z, yaw, seat, post) {
    const rec = seat ? seatAt(B.ox + x, B.fy, B.oz + z, yaw, "chair", 0.45, B.lot) : null;
    if (post) { foldChairParts(piece(B, x, z, yaw)); return; }
    if (B.loose && B.loose("foldchair", x, z, yaw, function (box) {
      foldChairParts(function (lat, up, fwd, across, h, deep, col) { box(lat, up + h / 2, fwd, across, h, deep, col); });
    }, { mass: 4, seatRec: rec })) return;
    foldChairParts(piece(B, x, z, yaw));
    B.solid(x - 0.23, x + 0.23, z - 0.23, z + 0.23, B.fy, B.fy + 0.86);
  }
  function crateBox(B, x, y0, z, w, h, d, col, o) {
    B.box(x, y0 + h / 2, z, w, h, d, col, o);
    // proud slats round it and a lid rim: reads as a crate
    B.box(x, y0 + h * 0.25, z, w + 0.02, 0.07, d + 0.02, COL.crateD);
    B.box(x, y0 + h * 0.75, z, w + 0.02, 0.07, d + 0.02, COL.crateD);
    for (let a = -1; a <= 1; a += 2) for (let c = -1; c <= 1; c += 2)
      B.box(x + a * (w / 2 - 0.02), y0 + h / 2, z + c * (d / 2 - 0.02), 0.05, h - 0.004, 0.05, COL.crateD);   // corner posts
    B.box(x, y0 + h + 0.01, z, w * 0.96, 0.02, d * 0.96, col);
    return y0 + h + 0.02;
  }
  function milkCrate(B, x, y0, z, col) {
    const s = 0.33, t = 0.02, dk = mulHex(col, 0.75);
    B.box(x, y0 + 0.01, z, s, 0.02, s, col);
    for (let q = 0; q < 2; q++) {                             // walls: a top rail, a base rail, a grid of bars
      const yy = q ? y0 + s - 0.02 : y0 + 0.04;
      B.box(x, yy, z - s / 2 + 0.01, s, 0.04, t, col); B.box(x, yy, z + s / 2 - 0.01, s, 0.04, t, col);
      B.box(x - s / 2 + 0.01, yy, z, t, 0.04, s - 0.04, col); B.box(x + s / 2 - 0.01, yy, z, t, 0.04, s - 0.04, col);
    }
    for (let i = -1; i <= 1; i++) {
      B.box(x + i * 0.1, y0 + s / 2, z - s / 2 + 0.01, 0.02, s - 0.08, t, dk); B.box(x + i * 0.1, y0 + s / 2, z + s / 2 - 0.01, 0.02, s - 0.08, t, dk);
      B.box(x - s / 2 + 0.01, y0 + s / 2, z + i * 0.1, t, s - 0.08, 0.02, dk); B.box(x + s / 2 - 0.01, y0 + s / 2, z + i * 0.1, t, s - 0.08, 0.02, dk);
    }
    return y0 + s;
  }
  function can(B, x, y, z, col, lying, alongX) {
    if (lying) cylH(B, x, y + 0.033, z, 0.033, 0.123, alongX, col);
    else { cyl(B, x, y, z, 0.033, 0.118, col); cyl(B, x, y + 0.118, z, 0.027, 0.004, 0xc8c8c8); }
  }
  function ashtray(B, x, y, z) {
    cyl(B, x, y, z, 0.06, 0.028, 0x55595e);
    B.box(x, y + 0.029, z, 0.09, 0.002, 0.09, 0x2a2b2c);                            // ash
    B.box(x + 0.02, y + 0.034, z, 0.05, 0.008, 0.009, 0xe8e2d0);                     // butts
    B.box(x - 0.02, y + 0.034, z + 0.02, 0.009, 0.008, 0.045, 0xe8e2d0);
    B.box(x + 0.035, y + 0.034, z + 0.035, 0.012, 0.008, 0.009, 0xc98a4a);           // filter tips
  }
  function pizzaBox(B, x, y, z, n) {
    for (let i = 0; i < n; i++) {
      const yy = y + i * 0.046, xx = x + i * 0.03, zz = z - i * 0.02, c = i & 1 ? 0xc9a46b : 0xd3b27a;
      B.box(xx, yy + 0.021, zz, 0.4, 0.042, 0.4, c);
      B.box(xx, yy + 0.043, zz, 0.36, 0.002, 0.36, mulHex(c, 0.93));               // the lid's printed panel
      if (i === 0) B.box(xx + 0.12, yy + 0.044, zz - 0.1, 0.1, 0.002, 0.08, 0x8a5a38);   // grease spot
    }
    return y + n * 0.046;
  }
  // a full black bin bag, knotted: a sagging lump, not a cube
  function trashBag(B, x, z, s) {
    // (round, smooth-shaded sections: it was four stacked boxes, a crate
    // with a handle on it)
    const y = B.fy, k = 0x141518, o = { shape: "cyl", seg: 10 };
    B.box(x, y + 0.1 * s, z, 0.52 * s, 0.2 * s, 0.46 * s, k, Object.assign({ taper: 0.85 }, o));                // the belly, slumped on the floor
    B.box(x + 0.02 * s, y + 0.3 * s, z - 0.01 * s, 0.24 * s, 0.2 * s, 0.2 * s, k, Object.assign({ taper: 2.17 }, o));   // the shoulder, gathering in
    B.box(x + 0.02 * s, y + 0.435 * s, z - 0.01 * s, 0.08 * s, 0.07 * s, 0.07 * s, k, Object.assign({ taper: 2.8 }, o)); // the twisted neck
    B.box(x + 0.02 * s, y + 0.485 * s, z - 0.01 * s, 0.1 * s, 0.04 * s, 0.08 * s, k, { shape: "oct" });              // the knot
    B.box(x + 0.07 * s, y + 0.5 * s, z, 0.09 * s, 0.025 * s, 0.035 * s, k, { yaw: 0.5 });                          // its ears
    B.box(x - 0.03 * s, y + 0.5 * s, z - 0.02 * s, 0.09 * s, 0.025 * s, 0.035 * s, k, { yaw: -0.4 });
  }
  // a TV on a crate: the screen faces `yaw`
  function tvOnCrate(B, x, z, yaw, on) {
    const alongX = (Math.round(yaw / HP) & 1) === 0;
    const w = alongX ? 0.86 : 0.46, d = alongX ? 0.46 : 0.86;
    const ct = crateBox(B, x, B.fy, z, w, 0.46, d, COL.crate, { solid: true });
    flatTV(B, x, z, yaw, ct - B.fy, on, 0.98);
  }
  // a flat screen on its foot, `up` above the floor; `W` the body width.
  // The game's one set (B.tv, city/newsroom.js); when it is on it is on
  // NEWS ONE, the real news of this city.
  function flatTV(B, x, z, yaw, up, on, W) {
    if (B.tv) B.tv(x, z, yaw, { w: W - 0.03, mount: "stand", base: B.fy + up, on: on });
  }
  // a folding table (top at 0.74); returns the top y
  function foldTable(B, x, z, alongX, L, W, topCol) {
    const lx = alongX ? L : W, lz = alongX ? W : L;
    B.box(x, B.fy + 0.722, z, lx, 0.036, lz, topCol || 0xcfc8b6);
    B.box(x, B.fy + 0.742, z, lx - 0.004, 0.004, lz - 0.004, mulHex(topCol || 0xcfc8b6, 0.94));   // the worn top sheet
    B.box(x, B.fy + 0.69, z, lx - 0.06, 0.028, lz - 0.06, COL.metal);                   // apron
    for (let a = -1; a <= 1; a += 2) for (let c = -1; c <= 1; c += 2)
      B.box(x + a * (lx / 2 - 0.06), B.fy + 0.345, z + c * (lz / 2 - 0.06), 0.03, 0.69, 0.03, COL.metal);
    for (let a = -1; a <= 1; a += 2)                                                  // leg braces
      if (alongX) B.box(x + a * (lx / 2 - 0.06), B.fy + 0.12, z, 0.02, 0.02, lz - 0.12, COL.metal);
      else B.box(x, B.fy + 0.12, z + a * (lz / 2 - 0.06), lx - 0.12, 0.02, 0.02, COL.metal);
    B.solid(x - lx / 2, x + lx / 2, z - lz / 2, z + lz / 2, B.fy, B.fy + 0.76);
    return B.fy + 0.744;
  }

  // ---- MONEY -----------------------------------------------------------------
  // ONE STRAPPED BUNDLE: 100 notes, 15.6 x 6.6 x 1.5 cm, a paper strap round
  // the middle. p is a frame; rot turns the long side onto the fwd axis.
  function bundle(p, a, up, c, strap, rot) {
    const L = rot ? 0.066 : 0.156, D = rot ? 0.156 : 0.066;
    p(a, up, c, L, 0.0128, D, COL.billEdge);
    p(a, up + 0.0128, c, L - 0.003, 0.0018, D - 0.003, COL.billFace);
    p(a, up, c, rot ? L + 0.003 : 0.034, 0.0154, rot ? 0.034 : D + 0.003, strap);
  }
  // a brick of bundles: nx along lat, nz along fwd, n high
  function brick(p, a, up, c, nx, nz, n, strap) {
    for (let k = 0; k < n; k++) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++)
      bundle(p, a + (i - (nx - 1) / 2) * 0.158, up + k * 0.0152, c + (j - (nz - 1) / 2) * 0.068, strap, false);
    return up + n * 0.0152;
  }
  // loose counted notes, rubber-banded, in an untidy pile
  function loosePile(p, a, up, c, n, h) {
    for (let k = 0; k < n; k++) {
      const rot = h(k, 21) < 0.3;
      const da = (h(k, 22) - 0.5) * 0.05, dc = (h(k, 23) - 0.5) * 0.04;
      const L = rot ? 0.066 : 0.156, D = rot ? 0.156 : 0.066, yy = up + k * 0.011;
      p(a + da, yy, c + dc, L, 0.009, D, COL.billEdge);
      p(a + da, yy + 0.009, c + dc, L - 0.003, 0.0016, D - 0.003, COL.billFace);
      p(a + da + (rot ? 0 : 0.03), yy, c + dc + (rot ? 0.03 : 0), rot ? L + 0.002 : 0.004, 0.0112, rot ? 0.004 : D + 0.002, COL.rubber);   // the band
    }
  }
  function pistol(p, a, up, c) {
    // a compact pistol lying on its side, muzzle along -lat, grip toward +fwd
    p(a, up, c, 0.186, 0.028, 0.03, 0x1b1c1e);                  // slide
    p(a - 0.075, up + 0.028, c, 0.03, 0.002, 0.028, 0x2a2b2e);  // rear serrations
    p(a + 0.01, up, c + 0.026, 0.15, 0.024, 0.024, 0x222326);   // frame
    p(a - 0.015, up, c + 0.052, 0.046, 0.006, 0.03, 0x222326);  // trigger guard
    p(a - 0.02, up, c + 0.046, 0.006, 0.02, 0.012, 0x0f0f10);   // trigger
    p(a - 0.062, up, c + 0.082, 0.052, 0.026, 0.07, 0x202124);  // grip
    p(a - 0.066, up, c + 0.12, 0.056, 0.022, 0.008, 0x151516);  // magazine base
  }
  function digitalScale(p, a, up, c) {
    p(a, up, c, 0.2, 0.024, 0.2, 0x2b2e32);                     // body
    p(a, up + 0.024, c - 0.015, 0.17, 0.006, 0.15, 0xb9bec2);   // platter
    p(a, up + 0.006, c + 0.1, 0.075, 0.014, 0.003, 0x9fe8a8, { glow: true });   // LCD
    p(a + 0.06, up + 0.01, c + 0.1, 0.02, 0.008, 0.003, 0x8a8e92);
  }

  // THE COUNT TABLE: a bill counter, strapped bricks, a banded pile in front
  // of the counter, a ledger, a scale, a pistol. `full` false = the count is
  // gone (torn straps and rubber bands). `sgn` is the side the counter sits on.
  function countTable(B, x, z, alongX, full, h, sgn) {
    const T = foldTable(B, x, z, alongX, 1.8, 0.9, 0xd2cbb8);
    const sg = sgn < 0 ? -1 : 1;
    // lat = along the table, fwd = across it toward the counter's chair
    const p = alongX ? frame(B, x, z, 0, sg, T) : frame(B, x, z, sg, 0, T);
    // THE BILL COUNTER (~28 x 26 x 22 cm): notes go in the sloped hopper at
    // the back, drop counted into the stacker pocket at the front, the count
    // shows on the LCD facing him.
    // Two-tone like the real machines: a light grey body, a dark top deck.
    // The hopper is an open V of bright guide wings rising at the BACK with a
    // fan of notes leaning in it; the stacker pocket is a dark mouth at the
    // FRONT with the counted stack in it; the display and keys sit on the top
    // deck, angled to the man counting. (It read as a grey box with a slot.)
    const mA = -0.48, mk = 0xc4c7c9, mkD = 0x1d1f22, TOPC = 0x2e3236, WING = 0xb9bec4;
    p(mA, 0, 0.06, 0.28, 0.13, 0.26, mk);                          // body
    p(mA, 0, 0.06, 0.29, 0.012, 0.27, 0x2a2d31);                   // rubber feet line
    p(mA, 0.13, 0.1, 0.28, 0.025, 0.18, TOPC);                     // top deck
    p(mA - 0.05, 0.155, 0.13, 0.12, 0.006, 0.07, 0x1a1c1e);        // display bezel
    p(mA - 0.05, 0.161, 0.13, 0.1, 0.002, 0.05, 0x9fe8a0, { glow: true });   // display
    for (let q = 0; q < 4; q++) p(mA + 0.04 + q * 0.024, 0.157, 0.14, 0.018, 0.008, 0.018, q ? 0x8a8e92 : 0xb8453a);   // keys
    p(mA, 0.13, -0.04, 0.24, 0.012, 0.1, mkD);                     // hopper bed
    for (let s = -1; s <= 1; s += 2) {
      p(mA + s * 0.118, 0.13, -0.03, 0.01, 0.1, 0.12, WING);        // hopper guide wings
      p(mA + s * 0.118, 0.23, -0.075, 0.01, 0.05, 0.05, WING);      //   ...their raised backs
    }
    p(mA, 0.13, -0.095, 0.25, 0.16, 0.012, 0x2a2d31);              // hopper back plate
    p(mA, 0.0, 0.2, 0.2, 0.012, 0.08, mkD);                        // stacker pocket floor
    p(mA, 0.012, 0.2, 0.2, 0.07, 0.004, mkD);                      // pocket mouth (dark)
    for (let s = -1; s <= 1; s += 2) p(mA + s * 0.1, 0.0, 0.2, 0.012, 0.08, 0.08, 0x3a3e42);   // pocket cheeks
    if (full) {
      // a fan of notes leaning back in the hopper: offset slabs, each a note
      for (let q = 0; q < 6; q++) {
        p(mA, 0.145 + q * 0.012, -0.04 - q * 0.006, 0.156, 0.004, 0.066, q & 1 ? COL.billEdge : COL.billFace);
      }
      p(mA, 0.012, 0.2, 0.156, 0.03, 0.066, COL.billEdge);         // counted notes in the pocket
      p(mA, 0.042, 0.2, 0.153, 0.0016, 0.063, COL.billFace);
      // strapped bricks along the far side, the day's count
      brick(p, -0.12, 0, -0.27, 2, 3, 3 + Math.floor(h(1, 1) * 3), STRAPS[0]);
      brick(p, 0.2, 0, -0.27, 2, 3, 3 + Math.floor(h(2, 1) * 2), STRAPS[1]);
      if (h(3, 1) < 0.7) brick(p, 0.53, 0, -0.3, 2, 2, 2 + Math.floor(h(3, 2) * 3), STRAPS[2]);
      // the banded pile in front of him, waiting for straps
      loosePile(p, -0.08, 0, 0.19, 4 + Math.floor(h(4, 1) * 3), h);
      loosePile(p, 0.14, 0, 0.23, 2 + Math.floor(h(5, 1) * 3), function (a, c) { return h(a + 9, c); });
      // a box of fresh straps
      p(-0.8, 0, 0.26, 0.1, 0.07, 0.13, COL.card);
      p(-0.8, 0.07, 0.26, 0.09, 0.004, 0.12, STRAPS[0]);
    } else {
      // torn straps where the bricks were
      for (let i = 0; i < 5; i++) p(-0.15 + h(i, 31) * 0.7, 0, -0.3 + h(i, 32) * 0.2, 0.034, 0.002, 0.07, STRAPS[i % 3]);
    }
    // rubber bands
    for (let i = 0; i < 7; i++) p(-0.25 + h(i, 7) * 0.6, 0, 0.0 + h(i, 8) * 0.09, 0.045, 0.004, 0.006 + h(i, 9) * 0.012, COL.rubber);
    // the ledger and a pen
    p(0.42, 0, 0.2, 0.21, 0.012, 0.15, 0x2a3a5a);
    p(0.42, 0.012, 0.2, 0.2, 0.001, 0.14, 0xe8e4d8);
    p(0.545, 0.012, 0.2, 0.01, 0.009, 0.14, 0x1a1a1a);
    digitalScale(p, -0.78, 0, -0.26);
    pistol(p, 0.74, 0, 0.19);
    return T;
  }
  // A DUFFEL: a soft 85 cm holdall, webbing bands, two carry handles, a zip;
  // `open` shows the bricks inside
  function duffelBag(B, x, z, alongX, open) {
    const p = alongX ? frame(B, x, z, 0, 1, B.fy) : frame(B, x, z, 1, 0, B.fy);
    const L = 0.84, body = 0x2d3128, end = 0x22251f, web = COL.web;
    p(0, 0, 0, L, 0.28, 0.3, body);                               // core
    p(0, 0.02, 0, L - 0.002, 0.2, 0.345, body);                   // belly, slumped wide
    p(0, 0.28, 0, L - 0.05, 0.03, 0.2, body);                     // crown
    for (let s = -1; s <= 1; s += 2) {
      p(s * (L / 2 + 0.005), 0.02, 0, 0.01, 0.25, 0.26, end);     // end panels
      p(s * (L / 2 + 0.012), 0.08, 0, 0.012, 0.12, 0.15, 0x191b17);   // end pockets
      // webbing bands round the bag, the handles sewn to them
      p(s * 0.2, 0, 0, 0.04, 0.285, 0.305, web);
      p(s * 0.2, 0.02, 0, 0.04, 0.205, 0.35, web);
      p(s * 0.2, 0.28, 0, 0.04, 0.034, 0.205, web);
      for (let q = -1; q <= 1; q += 2) p(s * 0.2, 0.31, q * 0.07, 0.03, 0.08, 0.018, web);   // handle roots
    }
    for (let q = -1; q <= 1; q += 2) p(0, 0.37, q * 0.07, 0.43, 0.018, 0.028, web);        // the handles
    p(0, 0.385, 0, 0.12, 0.025, 0.17, 0x2a2a28);                   // the grip wrap holding them together
    if (open) {
      p(0, 0.3095, 0, 0.62, 0.002, 0.075, 0x0b0b0b);               // the zip gaping
      for (let i = -1; i <= 1; i++) bundle(p, i * 0.17, 0.3, 0, STRAPS[(i + 3) % 3], false);
    } else {
      p(0, 0.31, 0, 0.72, 0.004, 0.012, 0x6a6d68);                 // zip
      p(0.34, 0.31, 0.014, 0.02, 0.005, 0.032, 0x9a9d98);          // pull
    }
  }
  // a steel wire shelving unit; put(level, lat, fwd, w, h, d, col, o)
  function steelShelf(B, x, z, yaw) {
    const p = piece(B, x, z, yaw);
    for (let a = -1; a <= 1; a += 2) for (let c = -1; c <= 1; c += 2) p(a * 0.48, 0, c * 0.17, 0.025, 1.8, 0.025, COL.steelD);
    const lv = [0.12, 0.6, 1.08, 1.56];
    for (let i = 0; i < lv.length; i++) {
      p(0, lv[i], 0, 0.98, 0.012, 0.36, COL.steel);                              // the deck
      p(0, lv[i] - 0.03, 0.18, 0.98, 0.03, 0.012, COL.steelD);                   // front rail
      p(0, lv[i] - 0.03, -0.18, 0.98, 0.03, 0.012, COL.steelD);                  // back rail
    }
    B.solid(x - 0.5, x + 0.5, z - 0.2, z + 0.2, B.fy, B.fy + 1.8);
    return function (lvl, lat, fwd, w, h, d, col, up) { p(lat, lv[lvl] + 0.012 + (up || 0), fwd, w, h, d, col); };
  }
  function dressCountShelf(B, t) {
    const put = steelShelf(B, t.x, t.z, t.yaw);
    const cb = COL.card, cbD = COL.cardD;
    // the cash box: a grey steel box, lid seam, fold-down handle
    put(1, -0.22, 0, 0.33, 0.09, 0.25, 0x55615a);
    put(1, -0.22, 0, 0.335, 0.012, 0.255, 0x46504a, 0.07);
    put(1, -0.22, 0.02, 0.1, 0.012, 0.02, 0x2a2a2a, 0.09);
    // the vacuum sealer and a roll of bags beside it
    put(1, 0.22, 0, 0.38, 0.08, 0.16, 0x2a2b2d);
    put(1, 0.22, 0.02, 0.3, 0.004, 0.06, 0x6c7074, 0.08);
    // a banker's box of receipts: lid overhang, hand hole
    put(0, -0.2, 0, 0.4, 0.26, 0.3, cb);
    put(0, -0.2, 0, 0.41, 0.05, 0.31, cbD, 0.21);
    put(0, -0.2, 0.156, 0.1, 0.03, 0.004, 0x2a2016, 0.15);
    // a slab of bottled water under it
    put(0, 0.25, 0, 0.4, 0.21, 0.27, 0xd9e3e8);
    put(0, 0.25, 0, 0.405, 0.06, 0.275, 0x2a6fb5, 0.07);
    // a shoebox and a carton on the next shelf up
    put(2, -0.25, 0, 0.28, 0.12, 0.2, 0x7a2f2f);
    put(2, -0.25, 0, 0.29, 0.03, 0.21, 0x5c2323, 0.09);
    put(2, 0.2, 0, 0.3, 0.1, 0.3, cb);
    put(2, 0.2, 0, 0.31, 0.02, 0.31, cbD, 0.08);
    // the roll: lying across the top shelf
    B.box(t.x, B.fy + 1.56 + 0.012 + 0.07, t.z, 0.34, 0.14, 0.14, 0xdadfda, { shape: "hcyl", yaw: t.ax ? 0 : HP });
  }
  // A TIPPED TABLE: the top stands on edge toward the door; legs point away.
  function tippedTable(B, c) {
    const up = B.fy;
    if (c.longX) {
      const zt = c.z - c.lz * 0.36;
      B.box(c.x, up + 0.375, zt, 1.4, 0.75, 0.04, 0x6b513a, { solid: true });
      B.box(c.x, up + 0.375, zt + c.lz * 0.05, 1.3, 0.65, 0.06, 0x4a3828);      // apron
      for (let a = -1; a <= 1; a += 2) for (let v = 0; v < 2; v++)
        B.box(c.x + a * 0.62, up + 0.06 + v * 0.63, zt + c.lz * 0.37, 0.04, 0.04, 0.7, 0x3a2c20);
    } else {
      const xt = c.x - c.lx * 0.36;
      B.box(xt, up + 0.375, c.z, 0.04, 0.75, 1.4, 0x6b513a, { solid: true });
      B.box(xt + c.lx * 0.05, up + 0.375, c.z, 0.06, 0.65, 1.3, 0x4a3828);
      for (let a = -1; a <= 1; a += 2) for (let v = 0; v < 2; v++)
        B.box(xt + c.lx * 0.37, up + 0.06 + v * 0.63, c.z + a * 0.62, 0.7, 0.04, 0.04, 0x3a2c20);
    }
  }
  // a dorm fridge against the wall, a microwave on it: (fx,fz) = the way it faces
  function miniFridge(B, x, z, fx, fz) {
    const p = frame(B, x, z, fx, fz, B.fy);
    p(0, 0, 0, 0.48, 0.84, 0.5, 0xd6d5cf);                         // cabinet
    p(0, 0.03, 0.252, 0.46, 0.78, 0.012, 0xe2e1db);                // door
    p(0.19, 0.46, 0.264, 0.024, 0.24, 0.022, 0x9a9a96);            // handle
    p(0, 0, 0.245, 0.46, 0.03, 0.01, 0x2a2a2a);                    // kick grille
    p(0, 0.84, -0.03, 0.46, 0.27, 0.36, 0x2c2e31);                 // microwave
    p(-0.05, 0.87, 0.151, 0.3, 0.2, 0.004, 0x111316);              //   door glass, dark
    p(0.15, 0.87, 0.151, 0.08, 0.2, 0.004, 0x3a3d41);              //   keypad
    B.solid(x - (fx ? 0.25 : 0.24), x + (fx ? 0.25 : 0.24), z - (fx ? 0.24 : 0.25), z + (fx ? 0.24 : 0.25), B.fy, B.fy + 1.11);
  }
  // cases of bottled water, shrink-wrapped, stacked by the wall
  function waterCases(B, x, z, fx, fz, h) {
    const p = frame(B, x, z, fx, fz, B.fy);
    const n = [3, 3, 2, 2];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const hi = n[(i * 2 + j + Math.floor(h(i, j) * 4)) % 4];
      for (let k = 0; k < hi; k++) {
        const da = (h(i + k, 41) - 0.5) * 0.03, dc = (h(j + k, 42) - 0.5) * 0.03;
        p((i - 0.5) * 0.28 + da, k * 0.21, (j - 0.5) * 0.41 + dc, 0.27, 0.205, 0.4, 0xd9e3e8);
        p((i - 0.5) * 0.28 + da, k * 0.21 + 0.07, (j - 0.5) * 0.41 + dc, 0.274, 0.06, 0.404, 0x2a6fb5);   // the label band
      }
    }
    B.solid(x - (fx ? 0.42 : 0.29), x + (fx ? 0.42 : 0.29), z - (fx ? 0.29 : 0.42), z + (fx ? 0.29 : 0.42), B.fy, B.fy + 0.63);
  }
  function clothesRail(B, s, h) {
    const len = 1.5, p = piece(B, s.x, s.z, Math.atan2(s.fx, s.fz));
    for (let a = -1; a <= 1; a += 2) { p(a * len / 2, 0, 0, 0.03, 1.6, 0.03, COL.steelD); p(a * len / 2, 0, 0, 0.05, 0.03, 0.45, COL.steelD); }
    p(0, 1.58, 0, len, 0.025, 0.025, COL.steel);
    for (let i = 0; i < 7; i++) {
      const hl = 0.6 + h(i, 1) * 0.35, lat = -len / 2 + 0.15 + i * 0.2, col = GARMENTS[(i + Math.floor(h(i, 2) * 7)) % GARMENTS.length];
      p(lat, 1.53, 0, 0.012, 0.05, 0.02, 0x9a9a9a);                  // hanger hook
      p(lat, 1.51, 0, 0.014, 0.025, 0.42, 0x3a3a3a);                 // hanger
      p(lat, 1.51 - hl, 0, 0.045, hl, 0.4, col);                      // the garment
      p(lat, 1.51 - hl * 0.45, 0, 0.05, 0.06, 0.44, mulHex(col, 0.9));   // its fold/pocket line
    }
    // sneakers under it, in pairs
    for (let i = 0; i < 3; i++) {
      const col = [0x1c1c1c, 0xd8d8d0, 0x8a2c2c][(i + Math.floor(h(i, 3) * 3)) % 3];
      for (let q = -1; q <= 1; q += 2) sneaker(p, -0.45 + i * 0.42 + q * 0.065, 0.1, col);
    }
  }
  function sneaker(p, lat, fwd, col) {
    p(lat, 0, fwd, 0.1, 0.03, 0.28, 0xe8e6e0);                      // sole
    p(lat, 0.03, fwd - 0.03, 0.094, 0.06, 0.2, col);                // upper
    p(lat, 0.03, fwd + 0.09, 0.09, 0.04, 0.08, col);                // toe box
    p(lat, 0.09, fwd - 0.07, 0.07, 0.02, 0.1, 0x2a2a2a);            // collar opening
  }
  function footlocker(B, f) {
    const ax = f.alongX, p = ax ? frame(B, f.x, f.z, 0, 1, B.fy) : frame(B, f.x, f.z, 1, 0, B.fy);
    const g = 0x4d5a3a, gD = 0x3d4a2e, m = 0x8a8a80;
    p(0, 0, 0, 0.8, 0.36, 0.4, g, { solid: true });
    p(0, 0.36, 0, 0.82, 0.05, 0.42, gD);                            // lid
    for (let a = -1; a <= 1; a += 2) {
      for (let c = -1; c <= 1; c += 2) p(a * 0.39, 0, c * 0.19, 0.04, 0.41, 0.04, m);   // corner guards
      p(a * 0.415, 0.2, 0, 0.012, 0.03, 0.14, 0x222222);            // end handles
      p(a * 0.2, 0.3, 0.205, 0.05, 0.08, 0.012, m);                 // latches
    }
    p(0, 0.28, 0.205, 0.06, 0.06, 0.012, m);                        // hasp
  }
  function floorSafe(B, x, z, yaw) {
    const p = piece(B, x, z, yaw), bd = 0x2e3236, dr = 0x3a3f44, br = 0xb8b8b0;
    for (let a = -1; a <= 1; a += 2) for (let c = -1; c <= 1; c += 2) p(a * 0.26, 0, c * 0.24, 0.06, 0.03, 0.06, 0x1a1a1a);   // feet
    p(0, 0.03, 0, 0.62, 0.72, 0.58, bd);
    p(0, 0.09, 0.292, 0.52, 0.6, 0.02, dr);                         // the door, inset in its frame
    p(-0.27, 0.15, 0.3, 0.03, 0.08, 0.03, 0x1a1a1a); p(-0.27, 0.55, 0.3, 0.03, 0.08, 0.03, 0x1a1a1a);   // hinges
    p(0.06, 0.46, 0.306, 0.11, 0.11, 0.014, 0x1f2124);              // dial ring
    p(0.06, 0.475, 0.314, 0.08, 0.08, 0.012, br);                   // dial
    p(0.06, 0.52, 0.322, 0.008, 0.012, 0.006, 0xd23c2c);            // index mark
    p(0.12, 0.28, 0.312, 0.018, 0.018, 0.02, br);                   // handle hub
    p(0.12, 0.27, 0.33, 0.13, 0.016, 0.016, br);                    // spoke
    p(0.12, 0.215, 0.33, 0.016, 0.13, 0.016, br);                   // spoke
    B.solid(x - 0.31, x + 0.31, z - 0.31, z + 0.31, B.fy, B.fy + 0.75);
  }
  function gunRack(B, x, z, yaw) {
    const p = piece(B, x, z, yaw);
    p(0, 0, -0.12, 1.4, 1.5, 0.04, 0x5a4030);                   // back board on the wall
    p(0, 0, 0.02, 1.4, 0.12, 0.3, 0x4a3426);                    // butt rest
    p(0, 1.2, -0.02, 1.4, 0.06, 0.16, 0x4a3426);                // barrel rail
    for (let i = 0; i < 4; i++) {
      const lat = -0.5 + i * 0.33;
      p(lat, 0.12, 0.02, 0.05, 0.3, 0.12, 0x3a2a1c);             // stock
      p(lat, 0.42, 0.0, 0.045, 0.3, 0.07, COL.black);            // receiver
      p(lat, 0.52, 0.04, 0.03, 0.12, 0.06, 0x202124);            // magazine
      p(lat, 0.72, -0.02, 0.025, 0.56, 0.025, 0x2a2b2e);         // barrel
      p(lat, 0.72, 0.0, 0.035, 0.22, 0.04, 0x3a2a1c);            // handguard
    }
    const sx = Math.abs(Math.sin(yaw)) > 0.5;
    B.solid(x - (sx ? 0.18 : 0.7), x + (sx ? 0.18 : 0.7), z - (sx ? 0.7 : 0.18), z + (sx ? 0.7 : 0.18), B.fy, B.fy + 1.5);
  }
  // flat clothes on the floor: a hoodie with its arms out, a pair of jeans
  function floorClothes(B, x, z, kind, col, rot) {
    const p = rot ? frame(B, x, z, 1, 0, B.fy) : frame(B, x, z, 0, 1, B.fy);
    if (kind === 0) {
      p(0, 0, 0, 0.5, 0.03, 0.58, col);                                   // body
      for (let q = -1; q <= 1; q += 2) p(q * 0.4, 0, 0.06, 0.32, 0.022, 0.14, mulHex(col, 0.92));   // sleeves
      p(0, 0.012, 0.33, 0.28, 0.025, 0.14, mulHex(col, 0.85));            // hood
      p(0, 0.03, -0.12, 0.26, 0.004, 0.14, mulHex(col, 0.8));             // pocket
    } else {
      for (let q = -1; q <= 1; q += 2) p(q * 0.1, 0, -0.05, 0.19, 0.022, 0.8, col);   // legs
      p(0, 0, 0.4, 0.4, 0.026, 0.12, mulHex(col, 0.9));                   // waist
    }
  }

  /* ========================================================================
     2b. THE REST OF THE HOUSE: what stands in the rooms the plan makes.
     Round things are real cylinders here (B.box o.shape "cyl" / "hcyl").
     ======================================================================== */
  // a piece frame for round parts: lat along the piece, fwd the way it faces
  function rnd(B, x, z, fx, fz, y0) {
    fx = Math.round(fx); fz = Math.round(fz);
    const lx = fz, lz = -fx;
    const at = function (lat, fwd) { return [x + lat * lx + fwd * fx, z + lat * lz + fwd * fz]; };
    return {
      at: at,
      // upright, standing at `up`
      cyl: function (lat, up, fwd, dia, h, col, o) {
        const q = at(lat, fwd);
        return B.box(q[0], y0 + up + h / 2, q[1], dia, h, dia, col, Object.assign({ shape: "cyl" }, o || {}));
      },
      // lying, its axis at height `up`, along "lat" or "fwd"
      hcyl: function (lat, up, fwd, len, dia, along, col, o) {
        const q = at(lat, fwd);
        const onX = along === "lat" ? lx !== 0 : fx !== 0;
        return B.box(q[0], y0 + up, q[1], len, dia, dia, col, Object.assign({ shape: "hcyl", yaw: onX ? 0 : HP }, o || {}));
      },
    };
  }
  function solidAt(B, t, len, deep, h) {
    const hx = t.fx ? deep / 2 : len / 2, hz = t.fx ? len / 2 : deep / 2;
    B.solid(t.x - hx, t.x + hx, t.z - hz, t.z + hz, B.fy, B.fy + h);
  }

  // A 200 L STEEL DRUM: the barrel, its two rolling hoops, the chime round
  // the head, the lid set down inside it, the two bungs
  function drum(B, x, z, col, open) {
    const y = B.fy, r = rnd(B, x, z, 0, 1, y), dk = mulHex(col, 0.72);
    r.cyl(0, 0, 0, 0.57, 0.88, col);
    r.cyl(0, 0.27, 0, 0.6, 0.03, dk); r.cyl(0, 0.58, 0, 0.6, 0.03, dk);       // rolling hoops
    r.cyl(0, 0, 0, 0.59, 0.025, dk); r.cyl(0, 0.862, 0, 0.59, 0.025, dk);     // chimes
    if (open) {
      r.cyl(0, 0.8, 0, 0.53, 0.07, 0x16130f);                                  // the black inside
      B.box(x + 0.06, y + 0.875, z - 0.04, 0.3, 0.012, 0.05, 0x3a3128);        // a charred board end
      B.box(x - 0.08, y + 0.88, z + 0.07, 0.05, 0.012, 0.26, 0x2a231c);
      for (let i = 0; i < 4; i++) {                                            // draught holes punched round the foot
        const a = i * HP + 0.4;
        B.box(x + Math.cos(a) * 0.286, y + 0.16, z + Math.sin(a) * 0.286, 0.05, 0.05, 0.05, 0x0d0b09);
      }
    } else {
      r.cyl(0, 0.862, 0, 0.53, 0.006, mulHex(col, 0.86));                      // the head, set down in the chime
      r.cyl(0.17, 0.866, 0.05, 0.07, 0.022, 0xb9b4a6);                         // 2" bung
      r.cyl(-0.18, 0.866, -0.1, 0.035, 0.018, 0xb9b4a6);                       // vent bung
    }
    B.solid(x - 0.27, x + 0.27, z - 0.27, z + 0.27, y, y + 0.88);
  }
  function drawDrums(B, t) {
    const cols = t.blue ? [0x2f5f9a, 0x2f5f9a, 0x24507f, 0x356aa8] : [0x4a4d4f, 0x7a3326, 0x3d5a3a, 0x2c2e31];
    const n = t.n || 3, step = t.len / n;
    for (let i = 0; i < n; i++) {
      const a = -t.len / 2 + step * (i + 0.5);
      const x = t.x + (t.ax ? a : 0), z = t.z + (t.ax ? 0 : a);
      drum(B, x, z, cols[(i + Math.floor(B.h(t.x, t.z, 0x31) * 4)) % cols.length], false);
    }
    // a hand pump standing in one of them
    const a0 = -t.len / 2 + step * 0.5, px = t.x + (t.ax ? a0 : 0) + 0.17, pz = t.z + (t.ax ? 0 : a0) + 0.05;
    B.box(px, B.fy + 1.1, pz, 0.035, 0.44, 0.035, 0x9aa0a4, { shape: "cyl" });
    B.box(px + 0.09, B.fy + 1.28, pz, 0.2, 0.03, 0.03, 0x9aa0a4);
    B.box(px, B.fy + 1.34, pz, 0.05, 0.05, 0.05, 0xc23a36);
  }
  // A JERRYCAN: the pressed body with its cross ribs, the three-bar handle,
  // the cam spout
  function jerry(B, x, z, ax, col) {
    const p = ax ? frame(B, x, z, 0, 1, B.fy) : frame(B, x, z, 1, 0, B.fy), dk = mulHex(col, 0.8);
    p(0, 0, 0, 0.165, 0.4, 0.34, col);
    p(0, 0.4, -0.03, 0.15, 0.05, 0.26, col);                              // shoulder
    for (let s = -1; s <= 1; s += 2) {                                    // the pressed X on each face
      p(s * 0.084, 0.08, 0, 0.004, 0.26, 0.05, dk); p(s * 0.084, 0.19, 0, 0.004, 0.05, 0.24, dk);
    }
    for (let i = -1; i <= 1; i++) p(i * 0.05, 0.45, -0.04, 0.02, 0.025, 0.2, dk);    // three-bar handle
    p(0, 0.45, 0.13, 0.05, 0.05, 0.05, 0x2a2a2a);                         // spout neck
    p(0, 0.5, 0.13, 0.06, 0.015, 0.07, 0x9a9a94);                         // cam lever
  }
  function drawJerry(B, t) {
    const cols = [0xa8322a, 0x3d5a3a, 0xa8322a, 0xc9b23a];
    for (let i = 0; i < (t.n || 3); i++) {
      const a = -0.34 + i * 0.3 + (B.h(i, 3, 0x32) - 0.5) * 0.04;
      jerry(B, t.x + (t.ax ? a : 0), t.z + (t.ax ? 0 : a), t.ax, cols[i % cols.length]);
    }
    solidAt(B, t, t.len, 0.38, 0.5);
  }
  // A SITE GENERATOR in its tube frame: engine with its fins and recoil
  // starter, the alternator, the tank across the top, the outlet panel, the
  // silencer, two wheels and the barrow handles; a lead run to a power strip
  function drawGenerator(B, t) {
    const y = B.fy, p = frame(B, t.x, t.z, t.fx, t.fz, y), r = rnd(B, t.x, t.z, t.fx, t.fz, y);
    const tube = 0x1d1f22, yel = 0xd8a520, eng = 0x34383c, al = 0x9aa0a6;
    const L = 1.05, D = 0.6;
    for (let a = -1; a <= 1; a += 2) for (let c = -1; c <= 1; c += 2) p(a * (L / 2 - 0.02), 0.1, c * (D / 2 - 0.02), 0.035, 0.6, 0.035, tube);   // the frame's posts
    for (let c = -1; c <= 1; c += 2) { p(0, 0.68, c * (D / 2 - 0.02), L, 0.035, 0.035, tube); p(0, 0.1, c * (D / 2 - 0.02), L, 0.035, 0.035, tube); }
    for (let a = -1; a <= 1; a += 2) { p(a * (L / 2 - 0.02), 0.68, 0, 0.035, 0.035, D, tube); p(a * (L / 2 - 0.02), 0.1, 0, 0.035, 0.035, D, tube); }
    p(0, 0.5, 0, L - 0.2, 0.16, D - 0.1, yel);                              // the fuel tank
    p(0, 0.66, 0, L - 0.3, 0.02, D - 0.2, mulHex(yel, 0.9));
    r.cyl(-0.25, 0.68, 0.05, 0.09, 0.035, 0x1a1a1a);                         // filler cap
    p(0.12, 0.135, 0, 0.36, 0.34, 0.34, eng);                                // the engine block
    for (let i = 0; i < 6; i++) p(0.12, 0.3 + i * 0.03, 0, 0.4, 0.008, 0.38, 0x4a4f54);   // cooling fins
    r.hcyl(0.12, 0.3, 0.215, 0.07, 0.3, "fwd", 0x23262a);                   // recoil starter housing
    p(0.22, 0.4, 0.26, 0.05, 0.03, 0.02, 0x111111);                          //   its pull handle
    r.hcyl(-0.26, 0.29, 0, 0.36, 0.3, "lat", al);                            // the alternator
    r.hcyl(-0.26, 0.29, 0, 0.02, 0.33, "lat", 0x6a7076);                     //   its end bell joint
    p(-0.46, 0.2, 0.0, 0.05, 0.28, 0.4, 0x2a2d31);                           // the outlet panel
    for (let i = 0; i < 3; i++) p(-0.49, 0.3 + (i === 2 ? 0.1 : 0), -0.1 + (i % 2) * 0.16, 0.012, 0.07, 0.07, i === 2 ? 0xc23a36 : 0x0f1012);
    p(-0.49, 0.42, -0.12, 0.012, 0.02, 0.02, 0x7fe08a, { glow: true });      // running lamp
    r.hcyl(0.38, 0.5, -0.2, 0.34, 0.12, "fwd", 0x5a5f64);                    // silencer
    p(0.38, 0.5, -0.4, 0.035, 0.035, 0.07, 0x3a3d40);                        // tail pipe
    for (let c = -1; c <= 1; c += 2) {
      r.hcyl(0.4, 0.11, c * (D / 2 + 0.04), 0.06, 0.22, "fwd", 0x151515);    // wheels
      r.hcyl(0.4, 0.11, c * (D / 2 + 0.075), 0.012, 0.09, "fwd", 0xb8b8b0);  //   hubs
      p(-0.42, 0, c * (D / 2 - 0.04), 0.06, 0.1, 0.06, 0x151515);            // rubber feet
      p(-0.66, 0.66, c * (D / 2 - 0.02), 0.3, 0.03, 0.03, tube);             // barrow handles
      p(-0.8, 0.655, c * (D / 2 - 0.02), 0.1, 0.04, 0.04, 0x111111);         //   grips
    }
    // the lead: out of the panel, along the floor to a power strip
    p(-0.62, 0.006, 0.36, 0.3, 0.012, 0.012, 0xd9722a); p(-0.47, 0.006, 0.2, 0.012, 0.012, 0.33, 0xd9722a);
    p(-0.47, 0.12, 0.04, 0.012, 0.24, 0.012, 0xd9722a);
    p(-0.86, 0, 0.36, 0.26, 0.04, 0.06, 0xe8e6e0); for (let i = 0; i < 4; i++) p(-0.94 + i * 0.055, 0.04, 0.36, 0.03, 0.004, 0.03, 0x2a2a2a);
    solidAt(B, t, 1.1, 0.66, 0.72);
    B.lamp(t.x, t.z, y + 1.0, { color: 0xfff0d0, r: 2.6, i: 0.18 });
  }
  // GAS BOTTLES chained to the wall: the cylinder, its domed shoulder, the
  // valve guard cap
  function drawBottles(B, t) {
    const y = B.fy, r = rnd(B, t.x, t.z, t.fx, t.fz, y), p = frame(B, t.x, t.z, t.fx, t.fz, y);
    const n = t.n || 4, cols = [0x8a8f93, 0x7a2f2a, 0x8a8f93, 0x2f5f4a];
    for (let i = 0; i < n; i++) {
      const lat = -t.len / 2 + (i + 0.5) * (t.len / n);
      r.cyl(lat, 0, 0, 0.23, 1.15, cols[i % 4]);
      r.cyl(lat, 1.15, 0, 0.19, 0.07, mulHex(cols[i % 4], 1.1));
      r.cyl(lat, 1.22, 0, 0.12, 0.05, mulHex(cols[i % 4], 1.15));
      r.cyl(lat, 1.27, 0, 0.1, 0.13, 0x2a2c2e);                              // valve guard
      r.cyl(lat, 0, 0, 0.245, 0.03, 0x2a2c2e);                               // foot ring
    }
    p(0, 0.86, 0.13, t.len + 0.1, 0.02, 0.012, 0x6a6e72);                    // the chain across them
    for (let s = -1; s <= 1; s += 2) p(s * (t.len / 2 + 0.05), 0.84, -0.02, 0.03, 0.06, 0.3, 0x4a4d50);   // its wall eyes
    solidAt(B, t, t.len, 0.3, 1.4);
  }
  // A CARTON: the box, its flaps' seam, the tape down it, a label
  function carton(B, x, y, z, w, h, d, tone, ax) {
    const c = mulHex(COL.card, tone);
    B.box(x, y + h / 2, z, w, h, d, c);
    B.box(x, y + h + 0.001, z, ax ? w - 0.01 : 0.055, 0.002, ax ? 0.055 : d - 0.01, 0xcdb98a);       // tape
    B.box(x + (ax ? 0 : w / 2 + 0.001), y + h * 0.55, z + (ax ? d / 2 + 0.001 : 0), ax ? w * 0.4 : 0.002, h * 0.3, ax ? 0.002 : d * 0.4, 0xe8e6de);   // label
    return y + h;
  }
  // A PALLET (1200 x 1000): three runners, the deck boards, the foot boards;
  // and what is stacked on it
  function drawPallet(B, t) {
    const y = B.fy, ax = t.ax;                     // ax: its 1.2 m side runs along local x
    const W = ax ? 1.2 : 1.0, Dp = ax ? 1.0 : 1.2, wood = 0xb39a6c, woodD = 0x9a8258;
    for (let i = -1; i <= 1; i++) {
      if (ax) B.box(t.x, y + 0.072, t.z + i * 0.45, 1.2, 0.1, 0.1, woodD, { mat: "wood", uv: 1.2 });
      else B.box(t.x + i * 0.45, y + 0.072, t.z, 0.1, 0.1, 1.2, woodD, { mat: "wood", uv: 1.2 });
      if (ax) B.box(t.x + i * 0.55, y + 0.011, t.z, 0.1, 0.022, 1.0, wood, { mat: "wood", uv: 1.2 });
      else B.box(t.x, y + 0.011, t.z + i * 0.55, 1.0, 0.022, 0.1, wood, { mat: "wood", uv: 1.2 });
    }
    for (let i = 0; i < 5; i++) {
      const a = -0.55 + i * 0.275;
      if (ax) B.box(t.x + a, y + 0.133, t.z, 0.1, 0.022, 1.0, wood, { mat: "wood", uv: 1.2 });
      else B.box(t.x, y + 0.133, t.z + a, 1.0, 0.022, 0.1, wood, { mat: "wood", uv: 1.2 });
    }
    const T = y + 0.144, h = function (a, c) { return B.h(t.x + a, t.z + c, 0x41); };
    let top = T;
    if (t.load === "tvs") {
      // flat-screen cartons stood on edge, the picture of the set printed on each
      for (let i = 0; i < 4; i++) {
        const a = -0.3 + i * 0.2;
        const bx = t.x + (ax ? 0 : a), bz = t.z + (ax ? a : 0);
        B.box(bx, T + 0.36, bz, ax ? 1.12 : 0.15, 0.72, ax ? 0.15 : 0.95, 0xe6e2d8);
        B.box(bx + (ax ? 0 : 0.076), T + 0.38, bz + (ax ? 0.076 : 0), ax ? 0.8 : 0.002, 0.44, ax ? 0.002 : 0.68, 0x1b2a3c);
        B.box(bx + (ax ? -0.42 : 0.076), T + 0.1, bz + (ax ? 0.076 : -0.34), ax ? 0.2 : 0.002, 0.06, ax ? 0.002 : 0.2, 0xc23a36);
      }
      top = T + 0.72;
    } else if (t.load === "bales") {
      // bricks of product taped in tan, stacked square and wrapped in film
      for (let k = 0; k < 4; k++) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        if (k === 3 && (i + j) % 3 === 0) continue;
        const a = -0.36 + i * 0.24, c = -0.26 + j * 0.26;
        B.box(t.x + (ax ? a : c), T + 0.035 + k * 0.072, t.z + (ax ? c : a), ax ? 0.225 : 0.245, 0.068, ax ? 0.245 : 0.225, (i + j + k) & 1 ? 0xc9b48a : 0xbfa97c);
      }
      B.box(t.x, T + 0.15, t.z, ax ? 1.0 : 0.82, 0.3, ax ? 0.82 : 1.0, 0xdfe6e8, { glass: true });
      for (let s = -1; s <= 1; s += 2) B.box(t.x + (ax ? s * 0.3 : 0), T + 0.15, t.z + (ax ? 0 : s * 0.3), ax ? 0.03 : 0.83, 0.302, ax ? 0.83 : 0.03, 0x151515);
      top = T + 0.3;
    } else if (t.load === "sacks") {
      // 25 kg paper sacks, each course laid across the one under it
      for (let k = 0; k < 5; k++) for (let i = 0; i < 2; i++) {
        const cross = (k & 1) === 0, a = (i - 0.5) * 0.5;
        const sx = (cross === ax) ? 0.46 : 0.86, sz = (cross === ax) ? 0.86 : 0.46;
        B.box(t.x + ((cross === ax) ? a : 0), T + 0.065 + k * 0.125, t.z + ((cross === ax) ? 0 : a), sx, 0.12, sz, k & 1 ? 0xc2ad84 : 0xb8a274);
        B.box(t.x + ((cross === ax) ? a : 0), T + 0.127 + k * 0.125, t.z + ((cross === ax) ? 0 : a), sx * 0.5, 0.002, sz * 0.5, 0x7d6a48);
      }
      top = T + 0.63;
    } else {
      // cartons, two courses and an odd one on top
      for (let k = 0; k < 2; k++) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        if (k === 1 && i === 1 && j === 1 && h(1, 1) < 0.6) continue;
        carton(B, t.x + (i - 0.5) * (W / 2 - 0.02), T + k * 0.42, t.z + (j - 0.5) * (Dp / 2 - 0.02), W / 2 - 0.05, 0.4, Dp / 2 - 0.05, 0.9 + 0.14 * h(i + k, j), ax);
      }
      top = T + 0.84;
    }
    B.solid(t.x - W / 2, t.x + W / 2, t.z - Dp / 2, t.z + Dp / 2, y, top);
  }
  // CRATES by a wall: a row of them, one stacked on two
  function drawCrates(B, t) {
    const n = t.n || 2, y = B.fy, step = t.len / n;
    for (let i = 0; i < n; i++) {
      const a = -t.len / 2 + step * (i + 0.5), x = t.x + (t.ax ? a : 0), z = t.z + (t.ax ? 0 : a);
      const w = t.ax ? step - 0.06 : t.deep - 0.1, d = t.ax ? t.deep - 0.1 : step - 0.06;
      const top = crateBox(B, x, y, z, w, 0.52, d, i & 1 ? COL.crate : mulHex(COL.crate, 0.9));
      if (i === 0 && n > 1) crateBox(B, x + (t.ax ? step * 0.45 : 0), top, z + (t.ax ? 0 : step * 0.45), w * 0.9, 0.44, d * 0.9, mulHex(COL.crate, 1.06));
    }
    solidAt(B, t, t.len, t.deep, 0.54);
    if (t.loot) B.loot(t.x, t.z, t.loot, { lot: B.lot || null });
  }
  // THE GUNS' CRATE: olive, rope handles, a stencil strip on the lid
  function drawWCrate(B, t) {
    const fy = B.fy, ax = t.ax;
    const top = crateBox(B, t.x, fy, t.z, ax ? 1.2 : 0.48, 0.44, ax ? 0.48 : 1.2, 0x55603f, { solid: true });
    B.box(t.x + (ax ? 0 : t.fx * 0.05), top + 0.001, t.z + (ax ? t.fz * 0.05 : 0), ax ? 0.5 : 0.1, 0.002, ax ? 0.1 : 0.5, 0xd8d0b0);
    for (let q = -1; q <= 1; q += 2)
      B.box(t.x + (ax ? q * 0.615 : 0), fy + 0.3, t.z + (ax ? 0 : q * 0.615), ax ? 0.02 : 0.16, 0.03, ax ? 0.16 : 0.02, 0x8a7a5a);
    if (t.loot) B.loot(t.x, t.z, t.loot, { lot: B.lot || null });
  }
  // what a steel shelf carries
  function ammoCan(put, lvl, lat, fwd) {
    put(lvl, lat, fwd, 0.15, 0.18, 0.28, 0x4d5a3a);
    put(lvl, lat, fwd, 0.16, 0.02, 0.29, 0x3d4a2e, 0.18);                     // lid
    put(lvl, lat, fwd, 0.03, 0.02, 0.12, 0x2a2a2a, 0.2);                      // carry handle
    put(lvl, lat, fwd + 0.146, 0.06, 0.05, 0.008, 0x2a2a2a, 0.12);            // latch
  }
  function drawShelf(B, t) {
    const put = steelShelf(B, t.x, t.z, t.yaw);
    const h = function (a, c) { return B.h(t.x + a, t.z + c, 0x51); };
    const load = t.load || "boxes";
    if (load === "product" || load === "cash") {
      // kilo bricks wrapped in tan tape, a stamp on each; or cash in vacuum bags
      for (let lvl = 1; lvl <= 2; lvl++) for (let i = 0; i < 4; i++) {
        const nk = 1 + Math.floor(h(i, lvl) * 3);
        for (let k = 0; k < nk; k++) {
          if (load === "cash" && lvl === 2) {
            put(lvl, -0.36 + i * 0.24, 0, 0.2, 0.07, 0.3, COL.billEdge, k * 0.075);
            put(lvl, -0.36 + i * 0.24, 0, 0.205, 0.073, 0.305, 0xdfe6e8, k * 0.075);
          } else {
            put(lvl, -0.36 + i * 0.24, 0, 0.2, 0.062, 0.13, k & 1 ? 0xc9b48a : 0xbfa97c, k * 0.064);
            put(lvl, -0.36 + i * 0.24, 0.02, 0.06, 0.002, 0.06, 0x8a2f24, k * 0.064 + 0.062);
          }
        }
      }
      put(0, -0.2, 0, 0.42, 0.3, 0.3, COL.card); put(0, -0.2, 0, 0.43, 0.02, 0.31, COL.cardD, 0.28);
      put(0, 0.26, 0, 0.36, 0.22, 0.3, 0x2d3128);                                // a holdall
      put(3, 0, 0, 0.5, 0.16, 0.26, 0x9aa0a4);                                   // a roll of film, boxed
    } else if (load === "jugs") {
      for (let lvl = 1; lvl <= 2; lvl++) for (let i = 0; i < 5; i++) {
        const col = (i + lvl) % 3 === 0 ? 0x3d6fa8 : COL.jug;
        put(lvl, -0.38 + i * 0.19, 0, 0.16, 0.27, 0.14, col);
        put(lvl, -0.38 + i * 0.19, 0, 0.12, 0.03, 0.1, col, 0.27);
        put(lvl, -0.38 + i * 0.19 + 0.04, 0, 0.04, 0.035, 0.04, 0xd0452f, 0.3);
      }
      put(0, -0.2, 0, 0.42, 0.28, 0.3, COL.card); put(0, 0.25, 0, 0.36, 0.3, 0.28, 0xe0e0da);
      put(3, 0.1, 0, 0.5, 0.14, 0.28, 0xb9bec2);                                 // foil trays
    } else if (load === "ammo") {
      for (let i = 0; i < 4; i++) ammoCan(put, 0, -0.33 + i * 0.22, 0);
      for (let i = 0; i < 3; i++) ammoCan(put, 1, -0.3 + i * 0.3, 0);
      for (let i = 0; i < 6; i++) put(2, -0.4 + i * 0.16, 0, 0.13, 0.05 + (i % 3) * 0.05, 0.11, [0xb8392e, 0xd9a520, 0x2e6fbf][i % 3]);   // boxed shells
      put(3, -0.2, 0, 0.44, 0.08, 0.3, 0x23262a); put(3, -0.2, 0, 0.4, 0.08, 0.28, 0x2d3034, 0.08);   // folded vests
      put(3, 0.3, 0, 0.3, 0.14, 0.24, 0x23262a);
    } else if (load === "tools") {
      put(1, -0.2, 0, 0.46, 0.2, 0.22, 0xb8322a); put(1, -0.2, 0, 0.2, 0.03, 0.03, 0x1a1a1a, 0.21);   // a toolbox
      put(1, 0.28, 0, 0.26, 0.2, 0.18, 0x23262a); put(1, 0.28, -0.05, 0.03, 0.02, 0.03, 0xb8322a, 0.2); put(1, 0.36, -0.05, 0.03, 0.02, 0.03, 0x2a2a2a, 0.2);   // a battery
      put(0, -0.22, 0, 0.3, 0.3, 0.3, 0xd9722a); put(0, -0.22, 0, 0.32, 0.03, 0.32, 0x23262a, 0.13);    // a cable reel
      put(0, 0.25, 0, 0.2, 0.26, 0.14, 0x2f4a6d); put(0, 0.25, 0, 0.06, 0.04, 0.06, 0x1a1a1a, 0.26);     // oil
      for (let i = 0; i < 4; i++) put(2, -0.36 + i * 0.22, 0, 0.1, 0.16, 0.1, [0x8a8f93, 0xc23a36, 0x2f5f9a, 0xd8d8d0][i]);   // tins
      put(3, 0, 0, 0.6, 0.1, 0.3, COL.card);
    } else {
      for (let lvl = 0; lvl <= 2; lvl++) for (let i = 0; i < 2; i++) {
        const w = 0.34 + h(i, lvl) * 0.1, hh = 0.22 + h(lvl, i + 3) * 0.14;
        put(lvl, -0.24 + i * 0.47, 0, w, hh, 0.3, mulHex(COL.card, 0.9 + 0.15 * h(i + 5, lvl)));
        put(lvl, -0.24 + i * 0.47, 0, 0.05, 0.002, 0.3, 0xcdb98a, hh);
      }
      put(3, -0.15, 0, 0.46, 0.2, 0.3, COL.card);
    }
  }
  // the vacuum sealer's table in the count room: the machine, a roll of bags,
  // blocks of cash already sealed
  function drawSealer(B, t) {
    const T = foldTable(B, t.x, t.z, t.ax, 1.5, 0.7, 0xcfc8b6);
    const p = frame(B, t.x, t.z, t.fx, t.fz, T), r = rnd(B, t.x, t.z, t.fx, t.fz, T);
    p(-0.4, 0, 0, 0.42, 0.1, 0.2, 0x2a2b2d);                                 // the sealer
    p(-0.4, 0.1, -0.04, 0.42, 0.02, 0.1, 0x3a3d41); p(-0.4, 0.1, 0.07, 0.36, 0.006, 0.02, 0xb8453a);
    p(-0.54, 0.105, 0.02, 0.03, 0.006, 0.03, 0x7fe08a, { glow: true });
    r.hcyl(-0.4, 0.07, -0.24, 0.3, 0.13, "lat", 0xdadfda);                    // the roll of bag film
    for (let i = 0; i < 3; i++) for (let k = 0; k < 2 + (i & 1); k++) {
      p(0.1 + i * 0.24, k * 0.058, 0.02, 0.2, 0.055, 0.3, COL.billEdge);     // sealed blocks of notes
      p(0.1 + i * 0.24, k * 0.058, 0.02, 0.205, 0.058, 0.305, 0xdfe6e8, { glass: true });
    }
    p(0.6, 0, -0.2, 0.1, 0.1, 0.06, 0x23262a); p(0.6, 0.1, -0.2, 0.012, 0.03, 0.012, 0x9aa0a4);   // a marker pot
  }
  // THE ARMOURER'S BENCH: a rifle stripped on a rag, rods, oil, loaded mags
  function drawBench(B, t) {
    const T = foldTable(B, t.x, t.z, t.ax, 1.5, 0.7, 0x8f8a7c);
    const p = frame(B, t.x, t.z, t.fx, t.fz, T), r = rnd(B, t.x, t.z, t.fx, t.fz, T);
    p(-0.1, 0, 0, 1.0, 0.004, 0.44, 0x6d6a5c);                               // the rag
    p(-0.3, 0.004, -0.08, 0.5, 0.05, 0.05, 0x1b1c1e);                        // receiver
    p(-0.72, 0.004, -0.08, 0.34, 0.03, 0.03, 0x2a2b2e);                      // barrel
    p(0.1, 0.004, -0.09, 0.3, 0.05, 0.1, 0x3a2a1c);                          // stock
    p(-0.32, 0.004, 0.02, 0.05, 0.03, 0.14, 0x202124);                       // grip
    p(-0.1, 0.004, 0.12, 0.36, 0.022, 0.03, 0x2a2b2e);                       // the bolt carrier, out
    r.hcyl(-0.2, 0.012, 0.2, 0.6, 0.008, "lat", 0xb9b4a6);                   // cleaning rod
    for (let i = 0; i < 3; i++) p(0.42 + i * 0.07, 0.004, 0.12, 0.05, 0.022, 0.16, 0x202124);    // magazines
    r.cyl(0.62, 0, -0.2, 0.05, 0.13, 0x2f4a6d); r.cyl(0.62, 0.13, -0.2, 0.02, 0.04, 0xd0452f);   // oil
    p(0.45, 0, -0.2, 0.14, 0.05, 0.1, 0xb8392e);                              // a box of rounds
    const sx = t.x + t.fx * 0.62, sz = t.z + t.fz * 0.62;
    foldChair(B, sx, sz, Math.atan2(-t.fx, -t.fz), true);
  }
  // A STEEL BUNK: four posts, two sprung frames, the top one railed, a ladder
  // at the foot; each with a thin mattress, a pillow and a blanket
  function bedding(p, up, i, wid, len, H, bare) {
    const tick = [0xd9d4c4, 0xc8c2b0, 0xb9b3a0][i % 3];
    p(0, up, 0, wid, H, len, tick);
    p(0, up + 0.002, 0, wid + 0.006, 0.02, len + 0.006, mulHex(tick, 0.78));
    if (bare) {                                                               // a stained tick and nothing else
      p(0.12, up + H, -0.2, 0.36, 0.002, 0.5, mulHex(tick, 0.82)); p(-0.18, up + H, 0.4, 0.26, 0.002, 0.3, mulHex(tick, 0.86));
      return;
    }
    const sheet = SHEETS[i % SHEETS.length];
    if (i % 3 !== 2) p(0, up + H - 0.05, 0, wid + 0.008, 0.052, len + 0.008, sheet);
    p(0, up + H, len / 2 - 0.24, 0.56, 0.09, 0.34, 0xe6e2d8);
    p(0, up + H, len / 2 - 0.24, 0.6, 0.06, 0.37, 0xe6e2d8);
    const bl = BLANKETS[(i * 3 + 1) % BLANKETS.length];
    const bLen = len * (0.55 + 0.12 * ((i * 7) % 3) / 2), f0 = -len / 2 - 0.02, f1 = f0 + bLen;
    p(0, up + H + 0.004, (f0 + f1) / 2, wid + 0.04, 0.028, bLen, bl);
    for (let q = -1; q <= 1; q += 2) p(q * (wid / 2 + 0.022), up + 0.03, (f0 + f1) / 2, 0.014, H - 0.02, bLen - 0.04, mulHex(bl, 0.88));
    p(0, up + 0.02, f0 - 0.007, wid + 0.04, H - 0.01, 0.014, mulHex(bl, 0.88));
    p(0, up + H + 0.03, f1 - 0.07, wid + 0.03, 0.05, 0.16, mulHex(bl, 1.08));
  }
  function drawBunk(B, t) {
    const p = frame(B, t.x, t.z, t.hdx, t.hdz, B.fy), st = 0x4a4f55, stD = 0x3a3e43;
    const W = 0.92, L = 1.96;
    for (let a = -1; a <= 1; a += 2) for (let c = -1; c <= 1; c += 2) p(a * (W / 2), 0, c * (L / 2), 0.04, 1.72, 0.04, st);   // posts
    for (let lv = 0; lv < 2; lv++) {
      const yb = lv ? 1.2 : 0.3;
      for (let a = -1; a <= 1; a += 2) p(a * (W / 2), yb, 0, 0.03, 0.06, L, stD);                     // side rails
      for (let c = -1; c <= 1; c += 2) { p(0, yb, c * (L / 2), W, 0.06, 0.03, stD); p(0, yb + 0.3, c * (L / 2), W, 0.03, 0.03, st); }   // end rails, head and foot bars
      for (let i = 0; i < 7; i++) p(0, yb + 0.03, -L / 2 + 0.16 + i * 0.275, W - 0.04, 0.012, 0.05, 0x6a6f75);    // the sprung slats
      bedding(p, yb + 0.06, t.i + lv, W - 0.08, L - 0.08, 0.13, false);
    }
    p(-W / 2, 1.5, 0.1, 0.03, 0.03, L - 0.5, st);                              // the top bunk's guard rail
    for (let c = -1; c <= 1; c += 2) p(-W / 2, 1.3, 0.1 + c * (L / 2 - 0.26), 0.03, 0.22, 0.03, st);
    for (let a = -1; a <= 1; a += 2) p(W / 2 + 0.03 + (a > 0 ? 0 : 0), 0.3, -L / 2 + 0.12 + (a > 0 ? 0.36 : 0), 0.03, 1.3, 0.03, st);   // ladder stiles
    for (let i = 0; i < 4; i++) p(W / 2 + 0.03, 0.5 + i * 0.28, -L / 2 + 0.3, 0.025, 0.025, 0.36, st);                  // rungs
    const hx = t.hdx ? L / 2 : W / 2 + 0.04, hz = t.hdx ? W / 2 + 0.04 : L / 2;
    B.solid(t.x - hx, t.x + hx, t.z - hz, t.z + hz, B.fy, B.fy + 0.5);
    if (t.loot) B.loot(t.x, t.z, t.loot, { lot: B.lot || null });
  }
  // A KITCHEN RUN: base units on a recessed kick, door fronts with pulls, a
  // worktop, an inset steel sink with its tap, a two-ring hob, cupboards over
  function drawKitchenRun(B, t) {
    const y = B.fy, p = frame(B, t.x, t.z, t.fx, t.fz, y), r = rnd(B, t.x, t.z, t.fx, t.fz, y);
    const L = t.len, cab = t.clean ? 0xd8d4cb : 0x8f8672, front = t.clean ? 0xe6e2d8 : 0xa39a84, top = t.clean ? 0x3a3d41 : 0x55524a;
    p(0, 0, -0.03, L - 0.04, 0.1, 0.5, 0x2a2d31);                             // kick
    p(0, 0.1, 0, L, 0.76, 0.6, cab);                                          // carcasses
    const n = Math.max(2, Math.round(L / 0.5)), dw = L / n;
    for (let i = 0; i < n; i++) {
      const lat = -L / 2 + dw * (i + 0.5);
      p(lat, 0.12, 0.302, dw - 0.012, 0.72, 0.016, front);                    // door
      p(lat + (i & 1 ? -1 : 1) * (dw / 2 - 0.06), 0.62, 0.314, 0.014, 0.14, 0.02, 0x9aa0a6);   // pull
    }
    p(0, 0.86, 0.01, L + 0.02, 0.04, 0.64, top);                              // worktop -> 0.90
    p(0, 0.9, -0.31, L + 0.02, 0.1, 0.02, top);                               // upstand
    // the sink: a steel rim, the bowl in shadow, the tap over it
    const sl = -L / 2 + 0.55;
    p(sl, 0.9, 0.02, 0.56, 0.006, 0.44, 0xb9bec4);
    p(sl, 0.9, 0.03, 0.46, 0.008, 0.34, 0x5a5f64);
    r.cyl(sl, 0.9, -0.2, 0.04, 0.2, 0xc9cdd1); p(sl, 1.08, -0.12, 0.03, 0.025, 0.18, 0xc9cdd1);
    if (!t.clean) { r.cyl(sl - 0.08, 0.908, 0.05, 0.2, 0.05, 0xd8d6cc); r.cyl(sl + 0.1, 0.908, 0.0, 0.11, 0.1, 0x7f8589); }   // what is left in it
    // the hob: two rings on a black glass plate, a pan on one
    const hl = L / 2 - 0.5;
    p(hl, 0.9, 0.02, 0.58, 0.012, 0.36, 0x121314);
    for (let s = -1; s <= 1; s += 2) r.cyl(hl + s * 0.14, 0.912, 0.02, 0.17, 0.004, 0x3a1f1a);
    r.cyl(hl - 0.14, 0.916, 0.02, 0.2, 0.1, 0x7f8589); p(hl - 0.14, 0.99, 0.2, 0.03, 0.02, 0.18, 0x1c1c1c);
    for (let s = -1; s <= 1; s += 2) p(hl + s * 0.14, 0.9, 0.26, 0.04, 0.02, 0.02, 0xb8b8b0);
    // cupboards over it, unless that wall has a window there
    const wallX = t.fx !== 0, wallAt = wallX ? t.x - t.fx * 0.34 : t.z - t.fz * 0.34;
    const run = wallX ? t.z : t.x;
    if (!windowAt(B, wallX, wallAt, run - L / 2, run + L / 2, y + 1.4, y + 2.1)) {
      p(0, 1.45, -0.14, L, 0.68, 0.32, cab);
      for (let i = 0; i < n; i++) {
        const lat = -L / 2 + dw * (i + 0.5);
        p(lat, 1.47, 0.022, dw - 0.012, 0.64, 0.014, front);
        p(lat + (i & 1 ? -1 : 1) * (dw / 2 - 0.06), 1.52, 0.034, 0.014, 0.12, 0.018, 0x9aa0a6);
      }
    }
    // a microwave on the worktop, and what the place eats
    p(0.1, 0.9, -0.08, 0.46, 0.27, 0.36, 0x2c2e31); p(0.05, 0.93, 0.101, 0.3, 0.2, 0.004, 0x111316); p(0.25, 0.93, 0.101, 0.08, 0.2, 0.004, 0x3a3d41);
    if (!t.clean) { const q = r.at(-0.35, 0.1); pizzaBox(B, q[0], y + 0.9, q[1], 2); }
    solidAt(B, t, L, 0.64, 0.92);
  }
  // A CARD TABLE: the kit's table and chairs, a hand of cards dealt, the pot
  function drawCardTable(B, t) {
    B.furn("table", t.x, t.z, t.yaw, { len: 1.3, deep: 0.9, seats: 4, tone: 0x5a4a3a });
    const T = B.fy + 0.75, h = function (a, c) { return B.h(t.x + a, t.z + c, 0x61); };
    for (let i = 0; i < 4; i++) {                                             // four hands, fanned
      const a = i * HP, cx = t.x + Math.cos(a) * 0.3, cz = t.z + Math.sin(a) * 0.26;
      for (let k = 0; k < 3; k++) B.box(cx + (h(i, k) - 0.5) * 0.08, T + 0.001 + k * 0.0012, cz + (h(k, i) - 0.5) * 0.08, 0.063, 0.001, 0.088, 0xf0ede4);
    }
    B.box(t.x, T + 0.006, t.z, 0.063, 0.012, 0.088, 0x2f4a8a);                 // the deck
    const q = frame(B, t.x, t.z, 0, 1, T);
    loosePile(q, 0.14, 0, 0.05, 3, h);                                        // the pot
    cyl(B, t.x - 0.36, T, t.z + 0.24, 0.035, 0.22, 0x3a5a2a, { glass: true }); cyl(B, t.x - 0.36, T + 0.22, t.z + 0.24, 0.014, 0.07, 0x3a5a2a, { glass: true });
    ashtray(B, t.x + 0.38, T, t.z - 0.22);
    can(B, t.x - 0.2, T, t.z - 0.28, CAN[1], false, false); can(B, t.x + 0.3, T, t.z + 0.3, CAN[4], false, false);
  }
  // A POOL TABLE: four square legs, the cabinet, the slate under green
  // cloth, six pockets, cushioned rails with their sights, a rack of balls
  // and a cue left on it
  function drawPool(B, t) {
    const y = B.fy, ax = t.ax;                     // ax: its long side runs along local x
    const p = ax ? frame(B, t.x, t.z, 0, 1, y) : frame(B, t.x, t.z, 1, 0, y);
    const r = ax ? rnd(B, t.x, t.z, 0, 1, y) : rnd(B, t.x, t.z, 1, 0, y);
    const wood = 0x5a3a26, woodD = 0x3f2819, felt = 0x2f7a4a;
    const L = 2.54, W = 1.4;
    for (const a of [-1, 1]) for (const c of [-1, 1]) { p(a * (L / 2 - 0.2), 0, c * (W / 2 - 0.18), 0.14, 0.52, 0.14, woodD); p(a * (L / 2 - 0.2), 0, c * (W / 2 - 0.18), 0.17, 0.05, 0.17, 0x1d1f22); }
    p(0, 0.5, 0, L - 0.08, 0.24, W - 0.08, wood);                              // the cabinet
    p(0, 0.56, 0, L - 0.06, 0.03, W - 0.06, woodD);                            //   its moulding
    p(0, 0.74, 0, L - 0.16, 0.03, W - 0.16, felt);                             // the bed -> 0.77
    for (const c of [-1, 1]) {
      p(0, 0.74, c * (W / 2 - 0.05), L, 0.07, 0.1, wood);                      // long rails
      p(0, 0.77, c * (W / 2 - 0.115), L - 0.3, 0.035, 0.04, mulHex(felt, 0.86));   //   their cushions
      for (let i = -3; i <= 3; i++) if (i) p(i * 0.3, 0.811, c * (W / 2 - 0.05), 0.018, 0.001, 0.018, 0xe8e2d0);   // sights
    }
    for (const a of [-1, 1]) {
      p(a * (L / 2 - 0.05), 0.74, 0, 0.1, 0.07, W, wood);                      // end rails
      p(a * (L / 2 - 0.115), 0.77, 0, 0.04, 0.035, W - 0.3, mulHex(felt, 0.86));
    }
    for (const a of [-1, 0, 1]) for (const c of [-1, 1]) r.cyl(a * (L / 2 - 0.12), 0.771, c * (W / 2 - 0.12), 0.115, 0.004, 0x0c0c0d);   // pockets
    // the rack, still set, and the cue ball
    const BALL = [0xd9a520, 0x2e6fbf, 0xc23a36, 0x5a2a7a, 0xd9722a, 0x2f7d3a, 0x7a2f2f, 0x151515];
    let bi = 0;
    for (let row = 0; row < 4; row++) for (let k = 0; k <= row; k++) {
      r.cyl(0.5 + row * 0.052, 0.77, (k - row / 2) * 0.06, 0.057, 0.05, BALL[bi++ % BALL.length], { seg: 10 });
    }
    r.cyl(-0.62, 0.77, 0.08, 0.057, 0.05, 0xf0ede4, { seg: 10 });
    r.hcyl(-0.2, 0.83, -0.42, 1.45, 0.022, "lat", 0xc9a46b);                    // the cue, on the rail
    r.hcyl(-0.86, 0.83, -0.42, 0.14, 0.026, "lat", 0x1d1f22);
    B.solid(t.x - (ax ? L / 2 : W / 2), t.x + (ax ? L / 2 : W / 2), t.z - (ax ? W / 2 : L / 2), t.z + (ax ? W / 2 : L / 2), y, y + 0.8);
    B.light(t.x, t.z, { kind: "pendant", r: 3.6, i: 0.55, color: 0xffe8c0, drop: 0.9, shade: 0x2f5a3a, rect: t.rect || null });
  }
  // A WEIGHTS BENCH: the pad on its frame, two uprights with the bar racked
  // on them, plates on the bar, a pair of dumbbells on the floor
  function drawWeights(B, t) {
    const y = B.fy, p = frame(B, t.x, t.z, t.fx, t.fz, y), r = rnd(B, t.x, t.z, t.fx, t.fz, y);
    const st = 0x2b2e32;
    p(0, 0.4, 0.2, 0.28, 0.07, 1.2, 0x1d1f22);                                 // the pad
    p(0, 0.36, 0.2, 0.08, 0.04, 1.1, st);                                      // its spine
    for (const f of [-0.3, 0.7]) { p(0, 0, f, 0.5, 0.04, 0.05, st); p(0, 0.04, f, 0.05, 0.34, 0.05, st); }   // feet and posts
    for (const a of [-1, 1]) {
      p(a * 0.55, 0, -0.32, 0.05, 1.05, 0.05, st);                             // uprights
      p(a * 0.55, 0, -0.32, 0.4, 0.04, 0.05, st);
      p(a * 0.55, 0.92, -0.27, 0.05, 0.1, 0.06, st);                           // the hooks
      r.hcyl(a * 0.82, 0.985, -0.26, 0.04, 0.44, "lat", 0x1a1a1b);             // 20 kg plates
      r.hcyl(a * 0.87, 0.985, -0.26, 0.035, 0.34, "lat", 0x2a2b2e);
      r.hcyl(a * 0.92, 0.985, -0.26, 0.03, 0.06, "lat", 0xb8b8b0);             // collars
    }
    r.hcyl(0, 0.985, -0.26, 2.0, 0.03, "lat", 0xb9bec4);                       // the bar
    for (const a of [-1, 1]) {                                                  // dumbbells
      r.hcyl(a * 0.3, 0.08, 1.05, 0.34, 0.03, "lat", 0xb9bec4);
      for (const e of [-1, 1]) r.hcyl(a * 0.3 + e * 0.14, 0.08, 1.05, 0.07, 0.16, "lat", 0x1a1a1b);
    }
    solidAt(B, { x: t.x, z: t.z, fx: t.fx }, 1.2, 1.5, 0.5);
  }
  // what the last tenant left: desks stacked, a carpet rolled up, ceiling
  // tiles, a partition screen leaning on the wall
  function drawJunk(B, t) {
    const y = B.fy, p = frame(B, t.x, t.z, t.fx, t.fz, y), r = rnd(B, t.x, t.z, t.fx, t.fz, y);
    const grey = 0x8f9499, lam = 0xb9ad98;
    const s = t.salt === 2 ? -1 : 1;
    // a desk the right way up, another upside down on it
    p(s * 0.7, 0.7, -0.2, 1.5, 0.03, 0.75, lam);
    for (let a = -1; a <= 1; a += 2) { p(s * 0.7 + a * 0.7, 0, -0.2, 0.04, 0.7, 0.7, grey); }
    p(s * 0.7, 0.3, -0.52, 1.36, 0.36, 0.02, grey);                            // modesty panel
    p(s * 0.7, 0.73, -0.2, 1.4, 0.03, 0.7, mulHex(lam, 0.92));
    for (let a = -1; a <= 1; a += 2) p(s * 0.7 + a * 0.62, 0.76, -0.2, 0.04, 0.66, 0.64, mulHex(grey, 0.92));
    p(s * 0.7, 1.0, 0.1, 1.2, 0.34, 0.02, mulHex(grey, 0.92));
    // a rolled carpet along the wall, its end out past the desks
    r.hcyl(-s * 0.55, 0.16, -0.5, 1.9, 0.32, "lat", 0x5a4f6a);
    r.hcyl(-s * 0.55, 0.16, -0.5, 1.905, 0.2, "lat", 0x3d3548);
    // a partition screen leaning: a fabric panel in an aluminium frame
    p(-s * 0.9, 0, -0.02, 1.2, 1.5, 0.04, 0x6a7a8a); p(-s * 0.9, 1.5, -0.02, 1.24, 0.03, 0.06, 0xb9bec4); p(-s * 0.9, 0, -0.02, 1.24, 0.03, 0.06, 0xb9bec4);
    // ceiling tiles in a slipped stack, a few broken on the floor
    for (let k = 0; k < 6; k++) p(-s * 0.2 + (B.h(k, 1, 0x71) - 0.5) * 0.08, k * 0.017, 0.5 + (B.h(k, 2, 0x71) - 0.5) * 0.08, 0.6, 0.016, 0.6, k & 1 ? 0xdcd9d0 : 0xd0ccc2);
    p(s * 0.4, 0, 0.62, 0.34, 0.016, 0.28, 0xd6d2c8); p(s * 0.75, 0, 0.5, 0.2, 0.016, 0.3, 0xdcd9d0);
    // an office chair's star base and column, its seat gone
    for (let k = 0; k < 2; k++) p(s * 1.35, 0.03, 0.45, k ? 0.5 : 0.05, 0.04, k ? 0.05 : 0.5, 0x23262a);
    r.cyl(s * 1.35, 0.05, 0.45, 0.05, 0.36, 0x9aa0a4);
    const dq = r.at(s * 0.7, -0.2);
    B.solid(dq[0] - (t.fx ? 0.38 : 0.75), dq[0] + (t.fx ? 0.38 : 0.75), dq[1] - (t.fx ? 0.75 : 0.38), dq[1] + (t.fx ? 0.75 : 0.38), y, y + 1.4);
  }
  // FILING CABINETS: four drawers each, a pull and a label holder on every one,
  // one drawer left open
  function drawCabinets(B, t) {
    const p = frame(B, t.x, t.z, t.fx, t.fz, B.fy), n = t.n || 3;
    for (let i = 0; i < n; i++) {
      const lat = -(n - 1) * 0.25 + i * 0.5, col = i & 1 ? 0x7f858a : 0x8f9499;
      p(lat, 0, 0, 0.47, 1.32, 0.6, col);
      for (let k = 0; k < 4; k++) {
        const open = i === 1 && k === 2;
        p(lat, 0.04 + k * 0.32, 0.302 + (open ? 0.17 : 0), 0.44, 0.3, 0.012 + (open ? 0.34 : 0), mulHex(col, 1.08));
        p(lat, 0.2 + k * 0.32, 0.316 + (open ? 0.34 : 0), 0.16, 0.02, 0.02, 0x2a2d31);
        p(lat, 0.27 + k * 0.32, 0.31 + (open ? 0.34 : 0), 0.1, 0.035, 0.004, 0xe8e6de);
      }
    }
    solidAt(B, t, n * 0.5, 0.62, 1.32);
  }
  // A BEDSIDE TABLE with a lamp on it
  function drawNightstand(B, t) {
    const p = frame(B, t.x, t.z, t.fx, t.fz, B.fy), col = 0x5a4636;
    for (let a = -1; a <= 1; a += 2) for (let c = -1; c <= 1; c += 2) p(a * 0.17, 0, c * 0.15, 0.035, 0.08, 0.035, col);
    p(0, 0.08, 0, 0.4, 0.42, 0.36, col); p(0, 0.5, 0, 0.44, 0.02, 0.4, mulHex(col, 1.1));
    p(0, 0.36, 0.186, 0.36, 0.13, 0.012, mulHex(col, 1.08)); p(0, 0.41, 0.198, 0.1, 0.018, 0.012, 0xb9b4aa);
    const FP = CBZ.fitoutProps;
    if (FP && FP.tableLamp) FP.tableLamp(B, t.x, t.z, B.fy + 0.52, { r: 2.4, i: 0.4 });
    B.solid(t.x - 0.22, t.x + 0.22, t.z - 0.2, t.z + 0.2, B.fy, B.fy + 0.52);
  }
  // A CHILD'S CORNER: a play mat, wooden blocks, a truck, the toy box
  function drawToys(B, t) {
    const y = B.fy;
    B.box(t.x, y + 0.006, t.z, 1.5, 0.012, 1.5, 0x5f8f6a);
    B.box(t.x, y + 0.0125, t.z, 1.3, 0.001, 1.3, 0x7fae86);
    const cols = [0xc23a36, 0x2e6fbf, 0xd9a520, 0x2f7d3a];
    for (let i = 0; i < 7; i++) {
      const bx = t.x - 0.5 + B.h(i, 1, 0x81) * 0.7, bz = t.z - 0.5 + B.h(i, 2, 0x81) * 0.9;
      B.box(bx, y + 0.045, bz, 0.07, 0.07, 0.07, cols[i % 4]);
      if (i < 2) B.box(bx, y + 0.115, bz, 0.07, 0.07, 0.07, cols[(i + 2) % 4]);
    }
    const r = rnd(B, t.x + 0.35, t.z - 0.2, 0, 1, y);
    B.box(t.x + 0.35, y + 0.09, t.z - 0.2, 0.14, 0.1, 0.3, 0xd9a520); B.box(t.x + 0.35, y + 0.14, t.z - 0.09, 0.13, 0.1, 0.1, 0x2e6fbf);   // a truck
    for (let a = -1; a <= 1; a += 2) for (let c = -1; c <= 1; c += 2) r.hcyl(a * 0.08, 0.035, c * 0.1, 0.03, 0.07, "lat", 0x151515);
    crateBox(B, t.x - 0.4, y, t.z + 0.55, 0.6, 0.34, 0.4, 0x7a9ac0);
  }
  // TWO WC STALLS and a basin (the WC and the vanity are the flats' own:
  // city/fitout_plans.js CBZ.fitoutProps)
  function drawWC(B, t) {
    const FP = CBZ.fitoutProps;
    if (!FP || !FP.toilet || !FP.vanity) return;
    const y = B.fy, p = frame(B, t.x, t.z, t.fx, t.fz, y);
    // their frame: d = off the wall, t = along it
    const lx = t.fz, lz = -t.fx, bx = t.x - t.fx * (t.deep / 2), bz = t.z - t.fz * (t.deep / 2);
    const F = { P: function (d, tt) { return { x: bx + t.fx * d + lx * tt, z: bz + t.fz * d + lz * tt }; },
      wx: function (sd, st) { return t.fx ? sd : st; }, wz: function (sd, st) { return t.fx ? st : sd; } };
    for (let i = 0; i < 2; i++) {
      const lat = -0.65 + i * 0.9;
      FP.toilet(B, F, lat, i === 0);
      p(lat + 0.45, 0.15, 0, 0.03, 1.85, t.deep - 0.2, 0xb9b4a6);              // the stall's side
      p(lat, 0.15, t.deep / 2 - 0.12, 0.86, 1.85, 0.03, 0xa39a84);             // its door, shut
      p(lat + 0.3, 1.0, t.deep / 2 - 0.1, 0.04, 0.04, 0.03, 0x9aa0a6);
    }
    p(-1.1, 0.15, 0, 0.03, 1.85, t.deep - 0.2, 0xb9b4a6);
    solidAt(B, t, t.len, t.deep, 2.0);
  }
  // a half-face respirator: rubber body, nose, two pink filter cartridges
  function respirator(B, q, y, ax, hanging) {
    const x = q[0], z = q[1];
    B.box(x, y + 0.045, z, 0.1, 0.09, 0.08, 0x3a3d40);
    B.box(x, y + 0.075, z, ax ? 0.05 : 0.06, 0.06, ax ? 0.06 : 0.05, 0x2e3033);
    for (let s = -1; s <= 1; s += 2) {
      const cx = x + (ax ? s * 0.075 : 0), cz = z + (ax ? 0 : s * 0.075);
      if (hanging) B.box(cx, y + 0.04, cz + (ax ? 0.01 : 0), ax ? 0.04 : 0.07, 0.07, ax ? 0.07 : 0.04, 0xc86f8a);
      else B.box(cx, y + 0.02, cz, 0.07, 0.04, 0.07, 0xc86f8a, { shape: "cyl" });
    }
  }
  // the respirators' hook rail on a wall
  function drawHooks(B, t) {
    const fy = B.fy, ax = t.ax;
    const wx = t.x - t.fx * 0.02, wz = t.z - t.fz * 0.02;
    if (windowAt(B, !ax, ax ? wz : wx, (ax ? wx : wz) - 0.45, (ax ? wx : wz) + 0.45, fy + 1.3, fy + 1.75)) return;
    B.box(wx, fy + 1.66, wz, ax ? 0.8 : 0.025, 0.07, ax ? 0.025 : 0.8, 0x4a3a2a, { mat: "wood", uv: 1.2 });
    for (let i = 0; i < 2; i++) {
      const a = -0.18 + i * 0.36;
      const hx = wx + (ax ? a : t.fx * 0.02), hz = wz + (ax ? t.fz * 0.02 : a);
      const x = wx + (ax ? a : t.fx * 0.055), z = wz + (ax ? t.fz * 0.055 : a);
      B.box(hx, fy + 1.66, hz, 0.015, 0.015, 0.015, 0x9a9a9a);
      B.box(hx, fy + 1.57, hz, 0.012, 0.17, 0.012, 0x1c1c1c);
      respirator(B, [x, z], fy + 1.4, ax, true);
    }
  }

  /* ---- DOORS: the leaf of each doorway, standing open against its room ---- */
  function drawDoor(B, P, w, g) {
    if (g.type === "open") return;
    if (g.type === "hatch") { drawHatch(B, P, w, g); return; }
    const F = P.F, y = B.y0 + 0.012, th = w.o.t || 0.12;
    // the running axis (along the wall) and the way across it, building-local
    const rx = w.along === "u" ? F.nx : F.tx, rz = w.along === "u" ? F.nz : F.tz;
    const ax = w.along === "u" ? F.tx : F.nx, az = w.along === "u" ? F.tz : F.nz;
    const mid = w.along === "u" ? F.pt(g.c, w.at) : F.pt(w.at, g.c);
    if (g.type === "strips") {
      // a PVC strip curtain hanging in the opening
      const n = Math.round(g.w / 0.19);
      B.box(mid.x, y + 2.03, mid.z, Math.abs(rx) * g.w + 0.04, 0.05, Math.abs(rz) * g.w + 0.04, 0x9aa0a6);
      for (let i = 0; i < n; i++) {
        const a = -g.w / 2 + (i + 0.5) * (g.w / n), o = (i & 1) ? 0.012 : -0.012;
        B.box(mid.x + rx * a + ax * o, y + 1.0, mid.z + rz * a + az * o, Math.abs(rx) * (g.w / n + 0.03) + Math.abs(ax) * 0.004, 2.0,
          Math.abs(rz) * (g.w / n + 0.03) + Math.abs(az) * 0.004, 0xd9e6e2, { glass: true });
      }
      return;
    }
    const hinge = g.hinge || 1, into = g.into || 1;
    const lw = g.w - 0.08;
    const hc = g.c + hinge * (g.w / 2 - 0.035);
    const off = into * (th / 2 + lw / 2 + 0.012);
    const c = w.along === "u" ? F.pt(hc, w.at + off) : F.pt(w.at + off, hc);
    // the leaf faces back across the doorway; its width runs away from the wall
    const fx = Math.round(-hinge * rx), fz = Math.round(-hinge * rz);
    const p = frame(B, c.x, c.z, fx, fz, y);
    const lx = fz, lz = -fx;
    const e = (lx * ax * into + lz * az * into) >= 0 ? 1 : -1;           // lat sign of the leaf's free edge
    const H = 2.02;
    if (g.type === "mesh") {
      // a gate: a tube frame, a mid rail, expanded mesh, a lock box
      const tb = 0x2b2e32, ms = 0x4a4f55;
      for (let s = -1; s <= 1; s += 2) p(s * (lw / 2 - 0.02), 0, 0, 0.04, H, 0.04, tb);
      for (const yy of [0, 0.98, H - 0.04]) p(0, yy, 0, lw, 0.04, 0.04, tb);
      for (let a = -lw / 2 + 0.1; a < lw / 2 - 0.05; a += 0.085) p(a, 0.04, 0, 0.008, H - 0.08, 0.008, ms);
      for (let yy = 0.12; yy < H - 0.06; yy += 0.085) p(0, yy, 0, lw - 0.06, 0.008, 0.008, ms);
      p(e * (lw / 2 - 0.1), 0.92, 0, 0.14, 0.2, 0.06, 0x1d1f22);           // lock box
      p(e * (lw / 2 - 0.1), 1.0, 0.04, 0.03, 0.03, 0.05, 0xb8b8b0);
      p(-e * (lw / 2 - 0.02), 0.3, 0, 0.05, 0.12, 0.05, tb); p(-e * (lw / 2 - 0.02), 1.6, 0, 0.05, 0.12, 0.05, tb);   // hinge barrels
      const hx = Math.abs(fx) ? 0.03 : lw / 2, hz = Math.abs(fx) ? lw / 2 : 0.03;
      B.solid(c.x - hx, c.x + hx, c.z - hz, c.z + hz, y, y + H);
      return;
    }
    if (g.type === "wood") {
      const col = P.homely ? 0x6b4a34 : 0x8a7a66, dk = mulHex(col, 0.85);
      p(0, 0, 0, lw, H, 0.04, col);
      for (const s of [-1, 1]) {
        p(0, 0.16, s * 0.021, lw - 0.22, 0.7, 0.004, dk); p(0, 1.02, s * 0.021, lw - 0.22, 0.82, 0.004, dk);   // the two panels
        p(e * (lw / 2 - 0.09), 0.98, s * 0.03, 0.05, 0.12, 0.012, 0xb9b4aa); p(e * (lw / 2 - 0.13), 1.03, s * 0.05, 0.12, 0.02, 0.02, 0xb9b4aa);   // rose and lever
      }
      if (!P.homely) p(-e * 0.1, 0.02, 0.021, lw * 0.5, 0.26, 0.003, mulHex(col, 0.7));    // the boot marks
      return;
    }
    // STEEL: a plate leaf in an angle frame; "vault" is the stash door, twice
    // the plate, strapped, with a drop bar and three bolts
    const heavy = g.type === "vault";
    const t = heavy ? 0.07 : 0.045, st = heavy ? 0x4d535a : 0x59606a, dk = 0x3a3f45, br = 0xb8b8b0;
    p(0, 0, 0, lw, H, t, st);
    for (const s of [-1, 1]) {
      const f = s * (t / 2 + 0.004);
      p(0, 0, f, lw, 0.05, 0.008, dk); p(0, H - 0.05, f, lw, 0.05, 0.008, dk);
      for (const a of [-1, 1]) p(a * (lw / 2 - 0.025), 0, f, 0.05, H, 0.008, dk);
      p(0, 1.0, f, lw, 0.05, 0.008, dk);
      if (heavy) { p(0, 0.5, f, lw, 0.09, 0.012, dk); p(0, 1.5, f, lw, 0.09, 0.012, dk); }
      // rivets down the frame
      for (let k = 0; k < 6; k++) for (const a of [-1, 1]) p(a * (lw / 2 - 0.025), 0.12 + k * 0.34, f + s * 0.006, 0.016, 0.016, 0.006, 0x70777e);
    }
    p(0, 0.02, t / 2 + 0.01, lw - 0.1, 0.2, 0.004, 0x4a5058);              // kick plate
    // the spy slot: a dark slit and its sliding cover
    p(0, 1.52, t / 2 + 0.009, 0.24, 0.07, 0.004, 0x0d0e10); p(0.08, 1.515, t / 2 + 0.014, 0.16, 0.08, 0.006, dk);
    // bolts on the free edge, shot back
    const nb = heavy ? 3 : 2;
    for (let k = 0; k < nb; k++) {
      const yy = heavy ? 0.4 + k * 0.6 : 0.7 + k * 0.7;
      p(e * (lw / 2 - 0.16), yy, t / 2 + 0.02, 0.2, 0.06, 0.03, dk);
      p(e * (lw / 2 - 0.2), yy + 0.02, t / 2 + 0.04, 0.24, 0.022, 0.022, br);
      p(e * (lw / 2 - 0.26), yy + 0.02, t / 2 + 0.06, 0.02, 0.022, 0.05, br);
    }
    p(e * (lw / 2 - 0.1), 1.02, t / 2 + 0.03, 0.03, 0.05, 0.12, br);       // lever
    if (heavy) {                                                           // the drop bar's brackets, the bar standing in one
      for (const a of [-1, 1]) p(a * (lw / 2 - 0.12), 0.95, -(t / 2 + 0.03), 0.06, 0.12, 0.05, dk);
      p(-e * (lw / 2 - 0.12), 0.98, -(t / 2 + 0.035), 0.05, 0.9, 0.035, 0x6a7078);
    }
    for (const yy of [0.25, 1.0, 1.75]) p(-e * (lw / 2 + 0.005), yy, 0, 0.04, 0.14, t + 0.03, 0x2a2d31);   // hinge barrels
    const hx = Math.abs(fx) ? t / 2 : lw / 2, hz = Math.abs(fx) ? lw / 2 : t / 2;
    B.solid(c.x - hx, c.x + hx, c.z - hz, c.z + hz, y, y + H);
  }

  /* ========================================================================
     3. THE FLOORS: a plan, drawn.
     ======================================================================== */
  // is the wall behind piece t a facade wall with a window in it between
  // heights y0..y1 (wall-hung things never hang in front of glass)
  function facadeWin(B, t, half, y0, y1) {
    const wallX = t.fx !== 0, b = B.b;
    const pos = wallX ? t.x - t.fx * ((t.deep || 0) / 2 + 0.05) : t.z - t.fz * ((t.deep || 0) / 2 + 0.05);
    const lim = (wallX ? b.w : b.d) / 2 - wtOf(b);
    if (Math.abs(Math.abs(pos) - lim) > 0.35) return false;
    const run = wallX ? t.z : t.x;
    return windowAt(B, wallX, pos, run - half, run + half, y0, y1);
  }

  // the lounge set: the sofa, the TV on its crate, the rug between them, the
  // milk-crate table with the pizza boxes, the cans on the floor
  function drawLoungeSet(B, s, h) {
    const fy = B.fy, t = s.tv;
    const mx = (s.x + t.x) / 2, mz = (s.z + t.z) / 2;
    const ax = Math.abs(t.x - s.x) > Math.abs(t.z - s.z);     // sofa-to-TV runs along x
    B.box(mx, fy + 0.005, mz, ax ? 2.3 : 2.0, 0.01, ax ? 2.0 : 2.3, 0x4f3a2e);       // the rug: border
    B.box(mx, fy + 0.0105, mz, ax ? 2.1 : 1.8, 0.001, ax ? 1.8 : 2.1, 0x6b4a3a);     //   field
    if (!s.clean) B.box(mx + 0.3, fy + 0.0118, mz - 0.2, 0.42, 0.001, 0.3, 0x523a2c); //   a stain on it
    B.furn("sofa", s.x, s.z, s.yaw, { len: s.len, tone: s.tone });
    tvOnCrate(B, t.x, t.z, t.yaw, true);
    // the "coffee table": two milk crates and a board
    const cx = s.x + (t.x - s.x) * 0.42, cz = s.z + (t.z - s.z) * 0.42;
    const px = ax ? 0 : 0.35, pz = ax ? 0.35 : 0;
    milkCrate(B, cx - px, fy, cz - pz, 0x2c4a8a);
    milkCrate(B, cx + px, fy, cz + pz, 0x8a2c2c);
    const bt = fy + 0.33;
    B.box(cx, bt + 0.009, cz, ax ? 0.45 : 1.05, 0.018, ax ? 1.05 : 0.45, 0x8e7048, { mat: "wood", uv: 1.2 });
    const T = bt + 0.018;
    pizzaBox(B, cx - px * 0.8, T, cz - pz * 0.8, 2);
    ashtray(B, cx + px * 0.5, T, cz + pz * 0.5);
    for (let i = 0; i < 3; i++) can(B, cx + px * (0.12 + i * 0.1) + pz * 0.12, T, cz + pz * (0.12 + i * 0.1) + px * 0.12, CAN[i % CAN.length], false, false);
    // cans on the floor in the gap between the sofa and the TV, never under
    // either: u runs sofa -> TV, v across
    const ux = (t.x - s.x) / 2.7, uz = (t.z - s.z) / 2.7, vx = -uz, vz = ux;
    for (let i = 0; i < 6; i++) {
      const u = 0.62 + h(i, 3) * 1.6, v = (h(i, 4) - 0.5) * 2.0;
      if (Math.abs(u - 1.13) < 0.42 && Math.abs(v) < 0.72) continue;   // the crate table
      can(B, s.x + ux * u + vx * v, fy, s.z + uz * u + vz * v, CAN[i % CAN.length], h(i, 5) < 0.6, h(i, 6) < 0.5);
    }
    cageLight(B, mx, mz, { cage: false, drop: 0.5, r: 4.6, i: 0.55, color: 0xffe0b0, rect: s.rect || null });
  }

  // THE COOK'S BENCH (top 0.9): two hotplates and their pots, the glassware,
  // solvent jugs, a scale, the gas bottle at its end and the hose from it,
  // buckets, the work lamp; a tarp under all of it
  function drawCookBench(B, k) {
    const fy = B.fy, L = 2.4, W = 0.8;
    const t = { x: k.x, z: k.z, alongX: k.alongX, L: L, W: W };
    const h = function (a, c) { return B.h(a, c, 0xc1); };
    const tw = t.alongX ? 3.2 : 1.9, td = t.alongX ? 1.9 : 3.2;
    B.box(t.x, fy + 0.002, t.z, tw, 0.004, td, COL.tarp);
    for (let a = -1; a <= 1; a += 2) for (let c = -1; c <= 1; c += 2) B.box(t.x + a * (tw / 2 - 0.05), fy + 0.0045, t.z + c * (td / 2 - 0.05), 0.03, 0.001, 0.03, 0xb8b8b0);
    const lx = t.alongX ? t.L : t.W, lz = t.alongX ? t.W : t.L;
    B.box(t.x, fy + 0.885, t.z, lx, 0.03, lz, COL.steel);
    B.box(t.x, fy + 0.855, t.z, lx - 0.04, 0.03, lz - 0.04, COL.steelD);           // the top's turned-down edge
    B.box(t.x, fy + 0.2, t.z, lx - 0.1, 0.02, lz - 0.1, COL.steelD);               // under-shelf
    for (let a = -1; a <= 1; a += 2) for (let c = -1; c <= 1; c += 2) {
      B.box(t.x + a * (lx / 2 - 0.04), fy + 0.435, t.z + c * (lz / 2 - 0.04), 0.035, 0.87, 0.035, COL.steelD);
      B.box(t.x + a * (lx / 2 - 0.04), fy + 0.015, t.z + c * (lz / 2 - 0.04), 0.045, 0.03, 0.045, 0x2a2a2a);   // feet
    }
    B.solid(t.x - lx / 2, t.x + lx / 2, t.z - lz / 2, t.z + lz / 2, fy, fy + 0.9);
    const T = fy + 0.9;
    // a runs along the table toward the gas bottle's end, c across it toward
    // the cook; p(a, up, c, sizeA, h, sizeC, col, o) stands on the top
    const at = function (a, c) { return t.alongX ? [t.x + a, t.z - c] : [t.x - c, t.z + a]; };
    const p = function (a, up, c, sa, hh, sc, col, o) {
      const q = at(a, c);
      return B.box(q[0], T + up + hh / 2, q[1], t.alongX ? sa : sc, hh, t.alongX ? sc : sa, col, o);
    };
    const rc = function (q, y, dia, hh, col, o) { return B.box(q[0], y + hh / 2, q[1], dia, hh, dia, col, Object.assign({ shape: "cyl" }, o || {})); };
    // two single hotplates (one a propane ring off the bottle), pots on them
    for (let i = 0; i < 2; i++) {
      const a = 0.85 - i * 0.5;
      p(a, 0, 0.05, 0.3, 0.07, 0.3, 0x2a2b2d);                                  // hotplate body
      p(a, 0.03, 0.2, 0.05, 0.03, 0.012, 0xb8b8b0);                              // knob
      const q = at(a, 0.03);
      rc(q, T + 0.07, 0.2, 0.008, 0x151515);                                     // the cast-iron plate
      const pr = i ? 0.14 : 0.12, ph = i ? 0.24 : 0.14, pc = i ? 0x9aa0a4 : 0x7f8589;
      rc(q, T + 0.078, pr * 2, ph, pc);                                          // the pot
      rc(q, T + 0.078 + ph - 0.012, pr * 2 + 0.014, 0.012, mulHex(pc, 1.1));     // its rolled rim
      rc(q, T + 0.078 + ph - 0.03, pr * 2 - 0.02, 0.031, 0xd8d2bc);              // what is in it
      if (i) {                                                                    // a stockpot's side handles
        B.box(q[0] + pr + 0.03, T + 0.078 + ph - 0.05, q[1], 0.05, 0.02, 0.07, 0x55595e);
        B.box(q[0] - pr - 0.03, T + 0.078 + ph - 0.05, q[1], 0.05, 0.02, 0.07, 0x55595e);
      } else {                                                                    // a saucepan's handle
        const hq = at(a, 0.03 + pr + 0.1);
        B.box(hq[0], T + 0.078 + ph - 0.03, hq[1], t.alongX ? 0.03 : 0.18, 0.02, t.alongX ? 0.18 : 0.03, 0x1c1c1c);
      }
    }
    // glassware: two conical flasks, three beakers, a measuring cylinder;
    // the liquid is a body of its own inside the glass
    const LIQ = [0xc9a45a, 0xe8e2c8, 0xa8c8b0];
    for (let i = 0; i < 2; i++) {
      const q = at(-0.1 - i * 0.16, -0.2);
      B.box(q[0], T + 0.045, q[1], 0.06, 0.09, 0.06, COL.glass, { shape: "cyl", taper: 2.0, glass: true });
      rc(q, T + 0.09, 0.036, 0.07, COL.glass, { glass: true });
      rc(q, T + 0.002, 0.1, 0.03, LIQ[i]);
    }
    for (let i = 0; i < 3; i++) {
      const q = at(-0.12 - i * 0.13, 0.05), bh = 0.1 + h(i, 1) * 0.04;
      rc(q, T, 0.09, bh, COL.glass, { glass: true });
      rc(q, T + 0.002, 0.076, bh * (0.3 + h(i, 2) * 0.4), LIQ[(i + 1) % 3]);
    }
    { const q = at(-0.52, -0.22); rc(q, T, 0.07, 0.012, 0x2a2a2a); rc(q, T + 0.012, 0.04, 0.26, COL.glass, { glass: true }); }
    // solvent jugs with handles and caps
    for (let i = 0; i < 3; i++) {
      const a = -0.66 - i * 0.2, col = i === 1 ? 0x3d6fa8 : COL.jug;
      p(a, 0, 0.22, 0.16, 0.27, 0.12, col);
      p(a, 0.27, 0.22, 0.12, 0.03, 0.09, col);
      p(a + 0.04, 0.3, 0.22, 0.04, 0.035, 0.04, 0xd0452f);                       // cap
      p(a - 0.05, 0.22, 0.22, 0.03, 0.08, 0.03, col);                             // the handle
    }
    digitalScale(p, 0.35, 0, -0.26);
    // the cook's respirator, put down on the bench by the burners
    respirator(B, at(0.6, 0.3), T, t.alongX);
    // on the under-shelf: a case of jugs, a carton of foil pans
    p(-0.5, -0.69, 0, 0.4, 0.26, 0.3, COL.card);
    p(-0.5, -0.43, 0, 0.41, 0.01, 0.31, COL.cardD);
    p(0.3, -0.69, 0, 0.36, 0.12, 0.26, 0xb9bec2);
    // the gas bottle at the end: a 20 lb cylinder, its collar and valve, the
    // hose up to the burner
    const tk = t.alongX ? { x: t.x + L / 2 + 0.3, z: t.z } : { x: t.x, z: t.z + L / 2 + 0.3 };
    const tq = [tk.x, tk.z];
    rc(tq, fy + 0.03, 0.31, 0.4, 0xd8d8d0);
    rc(tq, fy, 0.26, 0.03, 0x8a8a84);                                           // foot ring
    rc(tq, fy + 0.43, 0.22, 0.03, 0xd8d8d0);                                    // shoulder
    B.box(tk.x, fy + 0.5, tk.z, 0.2, 0.08, 0.2, 0xc8c8c0, { shape: "cyl", faces: 0 });    // collar
    B.box(tk.x, fy + 0.49, tk.z, 0.04, 0.06, 0.04, 0xb89a3a);                    // valve
    B.box(tk.x, fy + 0.53, tk.z, 0.06, 0.012, 0.012, 0x2a2a2a);                  // handwheel
    const e0 = t.L / 2 + 0.3, e1 = t.L / 2 - 0.03;
    const hose = function (a0, a1, y0, y1, c) {
      const q = at((a0 + a1) / 2, c), la = Math.abs(a1 - a0) + 0.014;
      B.box(q[0], (y0 + y1) / 2, q[1], t.alongX ? la : 0.014, Math.abs(y1 - y0) + 0.014, t.alongX ? 0.014 : la, 0x151515);
    };
    hose(e0 - 0.02, e1, fy + 0.52, fy + 0.52, 0.0);
    hose(e1, e1, fy + 0.52, T - 0.04, 0.0);
    hose(e1, 1.0, T + 0.007, T + 0.007, 0.0);
    B.solid(tk.x - 0.16, tk.x + 0.16, tk.z - 0.16, tk.z + 0.16, fy, fy + 0.55);
    // buckets on the floor along the table's back side
    for (let i = 0; i < 2; i++) {
      const q = at(-0.3 + i * 0.38, -(t.W / 2 + 0.2)), col = i ? 0xe0e0da : 0x2f6fbf;
      B.box(q[0], fy + 0.18, q[1], 0.3, 0.36, 0.3, col, { shape: "cyl", taper: 0.8 });
      rc(q, fy + 0.34, 0.31, 0.02, mulHex(col, 0.85));
    }
    // the work lamp on a stand, beside the cook
    const lp = at(-t.L / 2 + 0.02, 0.75);
    B.box(lp[0], fy + 0.02, lp[1], 0.4, 0.04, 0.4, COL.black);
    B.box(lp[0], fy + 0.8, lp[1], 0.03, 1.56, 0.03, 0xd8b43a);
    B.box(lp[0], fy + 1.63, lp[1], 0.24, 0.16, 0.14, 0xd8b43a);
    B.box(lp[0], fy + 1.63, lp[1] + (t.alongX ? 0.072 : 0), t.alongX ? 0.2 : 0.004, 0.12, t.alongX ? 0.004 : 0.12, 0xfff4e0, { glow: true });
    B.lamp(t.x, t.z, fy + 1.6, { color: 0xfff4e0, r: 3.4, i: 0.5, rect: k.rect || null });
  }
  // A BAGGING TABLE against a wall, a chair at it: a tray of product, rows of
  // filled baggies, the scale, the box of empties
  function drawBagTable(B, g) {
    const ax = g.ax;
    const T2 = foldTable(B, g.x, g.z, ax, 1.5, 0.7, 0xcfc8b6);
    const inx = g.fx, inz = g.fz;
    const q = frame(B, g.x, g.z, inx, inz, T2);
    q(-0.45, 0, 0, 0.36, 0.02, 0.26, 0x9aa0a4);
    q(-0.45, 0.02, 0, 0.2, 0.02, 0.14, 0xefefe8); q(-0.45, 0.04, 0, 0.12, 0.018, 0.08, 0xefefe8);
    q(-0.3, 0.02, 0.07, 0.1, 0.006, 0.02, 0xb8b8b0);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const a = -0.08 + i * 0.1, c = -0.12 + j * 0.1;
      q(a, 0, c, 0.07, 0.008, 0.085, 0xf4f4ee);
      q(a, 0, c, 0.08, 0.012, 0.1, 0xe6eef0, { glass: true });
      q(a, 0.012, c + 0.04, 0.078, 0.002, 0.006, 0x3a78c8);                   // the zip strip
    }
    digitalScale(q, 0.45, 0, -0.1);
    q(0.5, 0, 0.18, 0.14, 0.07, 0.1, 0xe8e2d4);
    q(0.5, 0.07, 0.18, 0.12, 0.002, 0.08, 0x3a78c8);
    q(0.34, 0, 0.2, 0.08, 0.004, 0.1, 0xe6eef0, { glass: true });
    if (g.seat) foldChair(B, g.x + inx * 0.62, g.z + inz * 0.62, Math.atan2(-inx, -inz), true);
    if (g.loot) B.loot(g.x, g.z, g.loot, { lot: B.lot || null });
  }

  const DRAW = {
    lounge: function (B, t, P, h) { drawLoungeSet(B, t, h); },
    cardtable: function (B, t) { drawCardTable(B, t); },
    pool: function (B, t) { drawPool(B, t); },
    weights: function (B, t) { drawWeights(B, t); },
    fridge: function (B, t) {
      if (t.tall) {
        const p = frame(B, t.x, t.z, t.fx, t.fz, B.fy);
        p(0, 0.04, 0, 0.6, 1.76, 0.5, 0xd6d5cf); p(0, 0, 0, 0.56, 0.04, 0.44, 0x2a2a2a);
        p(0, 0.06, 0.252, 0.58, 1.1, 0.012, 0xe2e1db); p(0, 1.18, 0.252, 0.58, 0.6, 0.012, 0xe2e1db);
        p(0.24, 0.7, 0.266, 0.024, 0.34, 0.024, 0x9a9a96); p(0.24, 1.3, 0.266, 0.024, 0.3, 0.024, 0x9a9a96);
        solidAt(B, t, 0.6, 0.52, 1.8);
      } else miniFridge(B, t.x - t.fx * 0.01, t.z - t.fz * 0.01, t.fx, t.fz);
    },
    water: function (B, t, P, h) { waterCases(B, t.x, t.z, t.fx, t.fz, h); },
    trash: function (B, t) {
      const ax = t.ax !== false;
      trashBag(B, t.x, t.z, 1);
      if (t.n > 1) trashBag(B, t.x + (ax ? 0.5 : 0.08), t.z + (ax ? 0.06 : 0.5), 0.85);
      if (t.n > 2) pizzaBox(B, t.x + (ax ? -0.5 : 0), B.fy, t.z + (ax ? 0 : -0.5), 3);
    },
    foldchair: function (B, t) { foldChair(B, t.x, t.z, t.yaw, t.seat !== false, !!t.post); },
    lookcrate: function (B, t, P, h) {
      const fy = B.fy, T = milkCrate(B, t.x, fy, t.z, 0x2d6b3a);
      B.box(t.x, T + 0.005, t.z, 0.36, 0.01, 0.36, 0x7a6048, { mat: "wood", uv: 1.2 });
      ashtray(B, t.x - 0.07, T + 0.01, t.z - 0.07);
      can(B, t.x + 0.09, T + 0.01, t.z + 0.08, CAN[Math.floor(h(9, 9) * CAN.length) % CAN.length], false, false);
      B.box(t.x + 0.06, T + 0.015, t.z - 0.1, 0.072, 0.009, 0.15, 0x111111);           // a phone
      B.box(t.x + 0.06, T + 0.0195, t.z - 0.1, 0.064, 0.001, 0.138, 0x1c2430);
    },
    tipped: function (B, t) { tippedTable(B, t); },
    crates: function (B, t) { drawCrates(B, t); },
    counttable: function (B, t, P, h, S) {
      countTable(B, t.x, t.z, t.ax, !S.looted, h, t.sgn);
      if (!S.looted && !S.ours) B.loot(t.x, t.z, "countroom", { lot: B.lot || null });
    },
    duffel: function (B, t, P, h, S) { duffelBag(B, t.x, t.z, t.ax, t.open === false ? false : !S.looted); },
    countshelf: function (B, t) { dressCountShelf(B, t); },
    sealer: function (B, t) { drawSealer(B, t); },
    shelf: function (B, t) { drawShelf(B, t); },
    pallet: function (B, t) { drawPallet(B, t); },
    generator: function (B, t) { drawGenerator(B, t); },
    jerry: function (B, t) { drawJerry(B, t); },
    drums: function (B, t) { drawDrums(B, t); },
    bottles: function (B, t) { drawBottles(B, t); },
    mattress: function (B, t) {
      bedding(frame(B, t.x, t.z, t.hdx, t.hdz, B.fy), 0, t.i | 0, 0.9, 1.9, 0.2, !!t.bare);
      if (t.loot) B.loot(t.x, t.z, t.loot, { lot: B.lot || null });
    },
    bunk: function (B, t) { drawBunk(B, t); },
    footlocker: function (B, t) { footlocker(B, t); if (t.loot) B.loot(t.x, t.z, t.loot, { lot: B.lot || null }); },
    locker: function (B, t) { B.furn("locker", t.x, t.z, t.yaw, { n: t.n || 3 }); },
    rail: function (B, t, P, h) { clothesRail(B, t, h); },
    tvcrate: function (B, t) { tvOnCrate(B, t.x, t.z, t.yaw, true); },
    clothes: function (B, t, P, h) {
      const R = t.R;
      for (let i = 0, n = 0; i < 8 && n < 3; i++) {
        const u = R.u0 + 0.7 + h(i, 7) * (R.u1 - R.u0 - 1.4), v = R.v0 + 0.7 + h(i, 8) * (R.v1 - R.v0 - 1.4);
        if (!rFree(P, R, u - 0.5, u + 0.5, v - 0.5, v + 0.5)) continue;
        const q = P.F.pt(u, v);
        floorClothes(B, q.x, q.z, i & 1, GARMENTS[(i + 2) % GARMENTS.length], h(i, 9) < 0.5);
        n++;
      }
    },
    kitchenrun: function (B, t) { drawKitchenRun(B, t); },
    bagtable: function (B, t) { drawBagTable(B, t); },
    cookbench: function (B, t) { drawCookBench(B, t); },
    hooks: function (B, t) { drawHooks(B, t); },
    junk: function (B, t) { drawJunk(B, t); },
    cabinets: function (B, t) { drawCabinets(B, t); },
    gunrack: function (B, t) { gunRack(B, t.x - t.fx * 0.02, t.z - t.fz * 0.02, t.yaw); },
    wcrate: function (B, t) { drawWCrate(B, t); },
    bench: function (B, t) { drawBench(B, t); },
    safe: function (B, t) {
      floorSafe(B, t.x, t.z, t.yaw);
      if (t.loot) B.loot(t.x, t.z, t.loot, { lot: B.lot || null, wealth: 1 });
    },
    kit: function (B, t) {
      const yaw = t.yaw != null ? t.yaw : 0;
      if (t.name === "planter") { B.furn("planter", t.x, t.z, 0, t.o || {}); return; }
      B.furn(t.name, t.x, t.z, yaw, t.o || {});
      const fy = B.fy;
      if (t.bottles) {
        // a decanter, three bottles and two glasses on the cabinet
        const top = fy + ((t.o && t.o.h) || 0.72), q = rnd(B, t.x, t.z, t.fx, t.fz, top);
        const bt = [[-0.55, 0.3, 0x5a2a14], [-0.38, 0.3, 0x2f4a2a], [-0.22, 0.26, 0x6a4a1a], [0.0, 0.2, 0xc9b88a]];
        for (let i = 0; i < bt.length; i++) { q.cyl(bt[i][0], 0, -0.05, 0.08, bt[i][1], bt[i][2], { glass: i === 3 }); q.cyl(bt[i][0], bt[i][1], -0.05, 0.03, 0.08, bt[i][2]); }
        for (const g of [0.25, 0.38]) q.cyl(g, 0, -0.1, 0.065, 0.09, COL.glass, { glass: true });
      }
      if (t.tv && B.tv) flatTV(B, t.x, t.z, t.yaw, (t.o && t.o.h) || 0.72, true, 1.0);
    },
    bossdesk: function (B, t) {
      const fy = B.fy, d = t;
      const fx = Math.round(Math.sin(d.yaw)), fz = Math.round(Math.cos(d.yaw));
      const rx = fx ? 2.6 : 3.2, rz = fx ? 3.2 : 2.6;
      B.box(d.x, fy + 0.005, d.z, rx, 0.01, rz, 0x4a2622);                     // his rug: border
      B.box(d.x, fy + 0.0105, d.z, rx - 0.3, 0.001, rz - 0.3, 0x6e3a33);       //   field
      B.box(d.x, fy + 0.0112, d.z, fx ? 0.9 : 1.2, 0.001, fx ? 1.2 : 0.9, 0x8a5a3a);   //   medallion
      B.furn("bossDesk", d.x, d.z, d.yaw, { tone: 0x3a2c22 });
      // on the desk (the kit's monitor stands at lat +0.55): a brick of cash,
      // the phone, a bottle and a glass, an ashtray
      const q = frame(B, d.x, d.z, fx, fz, fy + 0.74), r = rnd(B, d.x, d.z, fx, fz, fy + 0.74);
      brick(q, -0.72, 0, 0.12, 2, 2, 3, STRAPS[0]);
      q(-0.3, 0, 0.25, 0.075, 0.009, 0.15, 0x111111);                          // phone
      q(-0.3, 0.009, 0.25, 0.067, 0.001, 0.138, 0x1c2430);
      r.cyl(1.05, 0, 0.25, 0.08, 0.2, 0x6b3a1a, { glass: true });              // the bottle
      r.cyl(1.05, 0.2, 0.25, 0.03, 0.08, 0x6b3a1a, { glass: true });           //   its neck
      r.cyl(1.05, 0.28, 0.25, 0.034, 0.02, 0x1a1a1a);                          //   cap
      r.cyl(1.05, 0.002, 0.25, 0.068, 0.12, 0xb07030);                         // the whiskey in it
      r.cyl(0.9, 0, 0.32, 0.07, 0.09, COL.glass, { glass: true });             // a glass
      r.cyl(0.9, 0.002, 0.32, 0.06, 0.025, 0xb07030);
      const as = r.at(0.2, 0.3);
      ashtray(B, as[0], fy + 0.74, as[1]);
    },
    bosssofa: function (B, t) {
      const fy = B.fy, s = t, fx = t.fx, fz = t.fz;
      B.furn("sofa", s.x, s.z, s.yaw, { len: 2.0, tone: 0x2b2b30 });
      const tx = s.x + fx * 0.95, tz = s.z + fz * 0.95;
      B.furn("coffee", tx, tz, s.yaw, { len: 1.1, deep: 0.55, tone: 0x3a2c22 });
      ashtray(B, tx + (fx ? 0 : 0.3), fy + 0.42, tz + (fx ? 0.3 : 0));
      B.box(tx - (fx ? 0 : 0.25), fy + 0.425, tz - (fx ? 0.25 : 0), fx ? 0.05 : 0.16, 0.01, fx ? 0.16 : 0.05, 0x111111);     // a remote
      const lx = s.x + (fx ? 0 : 1.3), lz = s.z + (fx ? 1.3 : 0);
      B.furn("lamp", lx, lz);
      B.lamp(lx, lz, fy + 1.4, { r: 3.0, i: 0.4, rect: t.rect || null });
    },
    bosstv: function (B, t) {
      const fy = B.fy, q = piece(B, t.x, t.z, t.yaw);
      q(0, 0, 0, 1.5, 0.44, 0.4, 0x2a2420, { solid: true });
      for (let a = -1; a <= 1; a += 2) q(a * 0.37, 0.05, 0.201, 0.7, 0.34, 0.004, 0x352d27);   // doors
      q(0, 0.44, 0, 1.52, 0.02, 0.42, 0x3a312a);                                // top
      if (!facadeWin(B, t, 0.7, fy + 0.9, fy + 1.9) && B.tv) {
        // hung on the wall behind the unit, screen centre 1.38 m up
        B.tv(t.x - t.fx * 0.2, t.z - t.fz * 0.2, t.yaw, { w: 1.26, mount: "wall", atWall: true, y: fy + 1.38, on: true });
      } else flatTV(B, t.x, t.z, t.yaw, 0.46, true, 1.1);                      // a window behind: it stands on the unit
      q(0.52, 0.46, 0.06, 0.34, 0.07, 0.24, 0x151515);                          // a games console
    },
    famsofa: function (B, t) {
      const fy = B.fy, s = t, v = t.tv;
      const mx = (s.x + v.x) / 2, mz = (s.z + v.z) / 2, ax = Math.abs(v.x - s.x) > Math.abs(v.z - s.z);
      B.box(mx, fy + 0.005, mz, ax ? 2.6 : 3.2, 0.01, ax ? 3.2 : 2.6, 0x3d4a5a);
      B.box(mx, fy + 0.0105, mz, ax ? 2.3 : 2.9, 0.001, ax ? 2.9 : 2.3, 0x5a6a7c);
      B.furn("sofa", s.x, s.z, s.yaw, { len: 2.4, tone: 0x6a5a4a });
      B.furn("coffee", s.x + t.fx * 1.3, s.z + t.fz * 1.3, s.yaw, { len: 1.2, deep: 0.6 });
      // the screen on a low unit across from it
      const q = piece(B, v.x, v.z, v.yaw);
      q(0, 0, 0, 1.6, 0.44, 0.4, 0x4a3a2c, { solid: true }); q(0, 0.44, 0, 1.62, 0.02, 0.42, 0x5a4636);
      flatTV(B, v.x, v.z, v.yaw, 0.46, true, 1.3);
      B.light(mx, mz, { kind: "dome", r: 4.4, i: 0.4, color: 0xffe0b0, rect: t.rect || null });
    },
    dining: function (B, t) {
      B.furn("table", t.x, t.z, t.yaw, { len: 1.8, deep: 0.95, seats: 4, tone: t.rough ? 0x8a7a66 : 0x6b4a34 });
      const fx = Math.round(Math.sin(t.yaw)), fz = Math.round(Math.cos(t.yaw));
      const r = rnd(B, t.x, t.z, fx, fz, B.fy + 0.75);
      if (t.rough) { pizzaBox(B, t.x, B.fy + 0.75, t.z, 2); for (let i = 0; i < 4; i++) { const q = r.at(-0.6 + i * 0.4, (i & 1) ? 0.25 : -0.28); can(B, q[0], B.fy + 0.75, q[1], CAN[i % CAN.length], false, false); } return; }
      for (let i = -1; i <= 1; i += 2) for (let s = -1; s <= 1; s += 2) r.cyl(i * 0.45, 0, s * 0.26, 0.24, 0.016, 0xf0ede4);   // plates
      r.cyl(0, 0, 0, 0.26, 0.07, 0x7a5a3a); r.cyl(0, 0.07, 0, 0.22, 0.02, 0xc9a45a);                                            // a bowl of something
    },
    nightstand: function (B, t) { drawNightstand(B, t); },
    rugmat: function (B, t) {
      const sx = t.ax ? t.su : t.sv, sz = t.ax ? t.sv : t.su;
      B.box(t.x, B.fy + 0.005, t.z, sx, 0.01, sz, mulHex(t.col, 0.7));
      B.box(t.x, B.fy + 0.0105, t.z, sx - 0.24, 0.001, sz - 0.24, t.col);
    },
    toys: function (B, t) { drawToys(B, t); },
    wc: function (B, t) { drawWC(B, t); },
  };

  // which room a point of the plan is in (partition centre lines)
  function roomAt(P, u, v) {
    for (let i = 0; i < P.rooms.length; i++) {
      const R = P.rooms[i];
      if (u >= R.cu0 - 0.001 && u <= R.cu1 + 0.001 && v >= R.cv0 - 0.001 && v <= R.cv1 + 0.001) return R;
    }
    return null;
  }
  // where the partitions (and the stair core's own walls) meet the facade:
  // an opening that runs past one is dressed as two, one per room
  function facadeCuts(P) {
    const F = P.F, out = [];
    const add = function (p) {
      const onX = Math.abs(Math.abs(p.x) - Math.max(Math.abs(F.X0), Math.abs(F.X1))) < 0.05 && (Math.abs(p.x - F.X0) < 0.05 || Math.abs(p.x - F.X1) < 0.05);
      if (onX) out.push({ axis: "z", side: p.x < 0 ? -1 : 1, at: p.z });
      else out.push({ axis: "x", side: p.z < 0 ? -1 : 1, at: p.x });
    };
    const walls = P.walls.slice();
    if (F.core) {
      walls.push({ along: "u", at: F.core.v0, from: F.core.u0, to: F.U });
      walls.push({ along: "v", at: F.core.u0, from: F.core.v0, to: F.VR });
    }
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (w.along === "u") {
        if (w.from < 0.02) add(F.pt(0, w.at));
        if (w.to > F.U - 0.02) add(F.pt(F.U, w.at));
      } else {
        if (w.from < F.VL + 0.02) add(F.pt(w.at, F.VL));
        if (w.to > F.VR - 0.02) add(F.pt(w.at, F.VR));
      }
    }
    return out;
  }
  // what covers a room's windows on the inside
  const WIN = {
    count: "brick", stash: "brick", armoury: "brick",
    lounge: "board", store: "board", cut: "board", lobby: "board", hall: "board", bunks: "curtain",
    lab: "foil", pack: "foil", chem: "board", stock: "board", rest: "curtain", dead: "bare",
    day: "curtain", lockers: "foil",
    boss: "curtain", bed: "curtain", family: "curtain", guards: "curtain", diner: "curtain", kids: "curtain",
  };

  function drawFloor(B, P) {
    const F = P.F, fy = B.fy, kind = P.kind;
    const lot = B.lot || null;
    const st = lot && lot.building && lot.building.stash;
    const S = { looted: !!(st && st.looted), ours: !!(lot && lot.building && lot.building.playerTurf) };
    const h = function (a, c) { return B.h(a, c, 0xb1 + P.k * 16); };
    // the gang's stash IS the count table
    if (kind === "ground" && st && P.post.table) { st.x = B.ox + P.post.table.x; st.z = B.oz + P.post.table.z; }
    // ---- FLOORS, room by room; the halls are the bare slab
    const trap = kind === "trap";
    const hallFin = P.homely ? ["wood", 0x8a705a] : (kind === "kitchen" ? ["vinyl", 0xb3ad9c] : trap ? ["tile", 0xb5ae9e] : ["concrete", 0xb8b2a6]);
    for (let i = 0; i < P.rooms.length; i++) {
      const R = P.rooms[i], f = R.fin || (R.use === "hall" || R.use === "lobby" ? hallFin : ["concrete", 0xb8b2a6]);
      B.plane(R.x0, R.z0, R.x1, R.z1, fy, f[0], f[1], { cell: 0.6 });
    }
    // ---- CEILING and the facade's inside finish
    if (kind === "kitchen") joistCeiling(B, F.X0, F.Z0, F.X1, F.Z1);
    else drywallCeiling(B, F.X0, F.Z0, F.X1, F.Z1, P.homely ? 0xdcd6ca : (trap ? 0xc4bca9 : 0xd4cec2), 0xb3 + P.k);
    const brickTint = 0xc9bdb2;
    const rects = kind === "ground" ? skinWalls(B, "brick", brickTint, true, { salt: 0xb4 })
      : skinWalls(B, "plaster", P.homely ? 0xb9ad94 : (kind === "kitchen" ? 0xb0a894 : trap ? 0xa8a08c : 0xb8ae98), P.k === 0, { salt: 0xc4 + P.k, skirt: P.homely ? 0x3a2c22 : undefined });
    B.brickTint = brickTint;
    // ---- WINDOWS, by the room each one lights
    let fanDone = false;
    dressWindows(B, function (w) {
      const half = (w.axis === "x" ? B.b.d : B.b.w) / 2 - wtOf(B.b) - 0.3;
      const mid = (w.a0 + w.a1) / 2;
      const q = w.axis === "x" ? F.uv(mid, w.side * half) : F.uv(w.side * half, mid);
      const R = roomAt(P, clamp(q.u, 0.2, F.U - 0.2), clamp(q.v, F.VL + 0.2, F.VR - 0.2));
      const use = R ? R.use : "hall";
      let k = WIN[use] || (P.k === 0 ? "board" : "curtain");
      if (P.k === 0 && k === "curtain") k = "board";
      if (use === "hall" && P.k > 0) k = P.homely ? "curtain" : (kind === "kitchen" ? "board" : "bare");
      if (use === "lab" && !fanDone) { fanDone = true; return "fan"; }
      return k === "bare" ? null : k;
    }, facadeCuts(P));
    // ---- THE PARTITIONS, and a door in each doorway
    for (let i = 0; i < P.walls.length; i++) {
      const w = P.walls[i];
      const alongV = w.along === "v";
      const axis = (alongV === F.onZ) ? "x" : "z";
      const fix = alongV ? (F.onZ ? F.oz + F.nz * w.at : F.ox + F.nx * w.at) : (F.onZ ? F.ox + F.tx * w.at : F.oz + F.tz * w.at);
      const run = function (q) { return alongV ? (F.onZ ? F.ox + F.tx * q : F.oz + F.tz * q) : (F.onZ ? F.oz + F.nz * q : F.ox + F.nx * q); };
      const gaps = [];
      // (the plan is made when the house is; its lift comes later and picks its own place)
      for (let j = 0; j < w.gaps.length; j++) if (w.gaps[j].type !== "hatch") w.gaps[j].c = doorSpot(P, w, w.gaps[j].c, w.gaps[j].w);
      for (let j = 0; j < w.gaps.length; j++) gaps.push({ c: run(w.gaps[j].c), w: w.gaps[j].w, h: 2.06 });
      const steel = w.gaps.some(function (g) { return g.type === "steel" || g.type === "vault" || g.type === "mesh" || g.type === "hatch"; });
      B.wall(axis, fix, run(w.from), run(w.to), {
        gaps: gaps, mat: w.o.mat || "plaster", t: w.o.t || 0.12,
        tint: w.o.tint != null ? w.o.tint : (P.homely ? 0xd2c8b4 : (kind === "kitchen" ? 0xa39b86 : trap ? 0x9e9682 : 0xa8a08e)),
        casing: steel ? 0x3a3f45 : (P.homely ? 0x4a3628 : 0x6b5a48), skirt: P.homely ? 0x3a2c22 : 0x4a443e,
      });
      for (let j = 0; j < w.gaps.length; j++) drawDoor(B, P, w, w.gaps[j]);
    }
    // ---- the lab's poly sheeting: over the facade walls of the cook room
    if (P.sheet) {
      const R = P.sheet;
      for (let i = 0; i < rects.length; i++) {
        const q = rects[i], W = q.W;
        if (q.y1 - q.y0 < 0.5) continue;
        const lo = W.axis === "x" ? R.x0 : R.z0, hi = W.axis === "x" ? R.x1 : R.z1;
        const c0 = W.axis === "x" ? R.z0 : R.x0, c1 = W.axis === "x" ? R.z1 : R.x1;
        if (W.at < c0 - 0.5 || W.at > c1 + 0.5) continue;
        const a0 = Math.max(q.a0, lo + 0.08), a1 = Math.min(q.a1, hi - 0.08);
        if (a1 - a0 < 0.2) continue;
        wallBox(B, W, a0 + 0.02, a1 - 0.02, Math.max(q.y0, fy + 0.02), q.y1 - 0.03, 0.05, 0.004, COL.sheet, { glass: true });
      }
    }
    // ---- everything that stands in the rooms
    for (let i = 0; i < P.items.length; i++) {
      const t = P.items[i], fn = DRAW[t.t];
      if (fn) fn(B, t, P, h, S);
    }
    // ---- the fittings
    for (let i = 0; i < P.lights.length; i++) {
      const L = P.lights[i];
      if (L.kind === "cage") cageLight(B, L.x, L.z, { drop: L.drop, r: L.r, i: L.i, rect: L.rect });
      else if (L.kind === "shop") shopLight(B, L.x, L.z, L.ax, { r: L.r, i: L.i, rect: L.rect });
      else B.light(L.x, L.z, L);
    }
    // ---- the mark on the wall you face when you come in
    if (P.tags) for (let i = 0; i < P.tags.length; i++) drawTag(B, P, P.tags[i], lot);
  }

  // THE SET'S NAME sprayed on a wall: paint, so it is a picture on the wall's
  // face (B.decalWall), in the colours of whoever holds the house today
  function tagTex(gang) {
    const id = "hidetag:" + (gang ? gang.id : "none");
    if (!CBZ.fitoutDecalTex || !window.THREE || typeof document === "undefined") return null;
    if (CBZ.fitoutDecalTex(id)) return id;
    // drawn in a 1024 x 512 frame onto half that: the name is now on every
    // house's outside from the world's build, five of them, and a phone
    // keeps each one's mipmapped texture (0.7 MB here instead of 2.8)
    const c = document.createElement("canvas");
    c.width = 512; c.height = 256;
    const x = c.getContext("2d");
    x.scale(0.5, 0.5);
    const hex = function (n) { return "#" + ("000000" + ((n >>> 0) & 0xffffff).toString(16)).slice(-6); };
    const col = hex(gang && gang.color != null ? gang.color : 0xb8322a);
    const words = String((gang && gang.name) || "NO ENTRY").toUpperCase().split(/\s+/).slice(0, 2);
    const seed = (gang && gang.id ? String(gang.id).length * 7 + String(gang.id).charCodeAt(0) : 3);
    const rnd01 = function (i) { const v = Math.sin((seed + i) * 127.1) * 43758.5453; return v - Math.floor(v); };
    x.lineJoin = "round"; x.lineCap = "round";
    // the throw-up: fat slanted letters, black outline, a white inner line
    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      let size = words.length > 1 ? 196 : 250;
      x.font = "italic 900 " + size + "px Impact, 'Arial Black', sans-serif";
      const mw = x.measureText(word).width;
      if (mw > 900) { size = Math.floor(size * 900 / mw); x.font = "italic 900 " + size + "px Impact, 'Arial Black', sans-serif"; }
      const cy = words.length > 1 ? (wi ? 372 : 178) : 290;
      x.save();
      x.translate(512 + (wi ? 34 : -22), cy);
      x.rotate(-0.045 + wi * 0.02);
      x.textAlign = "center"; x.textBaseline = "middle";
      x.strokeStyle = "#0c0c0d"; x.lineWidth = 34; x.strokeText(word, 0, 0);
      x.fillStyle = col; x.fillText(word, 0, 0);
      x.strokeStyle = "rgba(255,255,255,0.92)"; x.lineWidth = 5; x.strokeText(word, -5, -6);
      x.restore();
      // runs where the paint was laid on thick
      const w2 = Math.min(900, x.measureText(word).width);
      for (let d = 0; d < 6; d++) {
        const dx = 512 - w2 / 2 + 40 + rnd01(d + wi * 9) * (w2 - 80), len = 26 + rnd01(d + 20 + wi) * 78;
        x.fillStyle = d & 1 ? col : "#0c0c0d";
        x.fillRect(dx, cy + size * 0.36, 9, len);
        x.beginPath(); x.arc(dx + 4.5, cy + size * 0.36 + len, 7, 0, Math.PI * 2); x.fill();
      }
    }
    // a crown over it and a line under it, one pass of the can each
    x.strokeStyle = col; x.lineWidth = 15;
    x.beginPath(); x.moveTo(110, 82); x.lineTo(132, 26); x.lineTo(162, 68); x.lineTo(192, 20); x.lineTo(222, 68); x.lineTo(252, 26); x.lineTo(274, 82); x.closePath(); x.stroke();
    x.strokeStyle = "#0c0c0d"; x.lineWidth = 13;
    x.beginPath(); x.moveTo(130, 470); x.bezierCurveTo(360, 500, 640, 440, 900, 474); x.stroke();
    x.font = "italic 900 74px Impact, 'Arial Black', sans-serif"; x.fillStyle = "#0c0c0d"; x.textAlign = "left";
    x.fillText("187", 820, 78);
    const t = new window.THREE.CanvasTexture(c);
    t.colorSpace = window.THREE.SRGBColorSpace;
    t.generateMipmaps = true;
    if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
    CBZ.fitoutDecalTex(id, t);
    return id;
  }
  CBZ.hideoutTagTex = function (gang) { const id = tagTex(gang); return id ? CBZ.fitoutDecalTex(id) : null; };
  function drawTag(B, P, tag, lot) {
    if (!B.decalWall) return;
    // a hideout's holder; the trap house is sprayed by whoever holds the
    // ground it stands on (turf.js's zones)
    let gid = lot && lot.building ? lot.building.gang : null;
    if (gid == null && lot && CBZ.cityZoneOwner) { try { gid = CBZ.cityZoneOwner(lot.cx, lot.cz); } catch (e) { gid = null; } }
    const id = tagTex(gangOf(gid));
    if (!id) return;
    const F = P.F, face = tag.at + tag.side * (tag.off == null ? 0.062 : tag.off), w = tag.w || 3.6;
    const p = tag.along === "u" ? F.pt(tag.c, face) : F.pt(face, tag.c);
    if (tag.along === "u") B.decalWall(id, p.x, B.fy + 1.32, p.z, w, w / 2, F.tx * tag.side, F.tz * tag.side);
    else B.decalWall(id, p.x, B.fy + 1.32, p.z, w, w / 2, F.nx * tag.side, F.nz * tag.side);
  }

  // an owner who cleared this floor keeps the shell, the light and the finish
  function drawCleared(B, P) {
    const F = P.F, r = B.rect;
    B.plane(F.X0, F.Z0, F.X1, F.Z1, B.fy, P.kind === "crash" || P.kind === "boss" ? "wood" : "vinyl", 0xb3ae9f, { cell: 0.6 });
    drywallCeiling(B, F.X0, F.Z0, F.X1, F.Z1, 0xd8d2c6, 0xf1);
    skinWalls(B, P.kind === "ground" ? "brick" : "plaster", P.kind === "ground" ? 0xc9bdb2 : 0xc2b9a6, P.kind === "ground", { salt: 0xf2 });
    cageLight(B, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, { cage: false, drop: 0.45, r: 5.5, i: 0.6 });
  }

  if (CBZ.fitoutPlan) CBZ.fitoutPlan("hideout", function (B) {
    const b = B.b, k = B.k, r = B.rect;
    if (!r) return;
    const n = (B.info && B.info.floors) || floorsOf(b);
    const P = planOf(b, r, k, n);
    if (!P) return;
    if (CBZ.fitoutRoomCleared && CBZ.fitoutRoomCleared(B, "f:" + k)) { drawCleared(B, P); return; }
    drawFloor(B, P);
  });

  /* ========================================================================
     6. THE TRAP HOUSE (shop kind "drugs").

     It was a glass-fronted shop floor the size of the building with a shop
     counter at the far wall. It is a house a crew sells out of: the same
     walls as a hideout (the plan above), and on the side away from the lift

         the FRONT ROOM  you are let into: bare, boarded, a bench, a couch
         the HATCH       a barred opening in its back wall, a steel-faced
                         counter under it: money goes in, product comes out
         the DEALER'S    room behind that wall (the counter, the scales, the
                         safe in the counter's back), reached by a plated
                         door off the hall
         the STASH       behind the dealer's room and a second, heavier door

     The rest of the floor is the building's own: the hall the tenants of the
     flats upstairs use, their lift lobby, the plant room, a store, and a
     derelict unit people sleep in. buildings.js asks CBZ.trapPlan(b) where
     the counter and the dealer stand (the shop code keeps its vendor, its
     till and the safe it builds into the counter's back); the fit-out
     program "traphouse" draws the plan.
     ======================================================================== */
  function planTrap(b, r) {
    const n = floorsOf(b);
    const P = newPlan(b, r, 0, n, "trap"), F = P.F;
    const U = F.U, VL = F.VL, VR = F.VR;
    P.full = U >= 17.5 && VR - VL >= 16 && VL < -(HW + 5) && VR > HW + 5;
    if (!P.full) return trapSmall(P);
    const cu0 = F.core ? F.core.u0 : U - 5.6, cv0 = F.core ? F.core.v0 : VR;
    const xh0 = cu0 - XH, uf = Math.round(xh0 * 5) / 10;
    P.g = { cu0: cu0, cv0: cv0, xh0: xh0, uf: uf };
    // the lift, if the shell has one: the trap takes the other side of the hall
    let lift = null;
    for (let i = 0; i < (b.shaftRects || []).length; i++) {
      const s = b.shaftRects[i], a = F.uv(s.x0, s.z0), c = F.uv(s.x1, s.z1);
      const q = { u0: Math.min(a.u, c.u), u1: Math.max(a.u, c.u), v0: Math.min(a.v, c.v), v1: Math.max(a.v, c.v) };
      if (F.core && q.u0 >= F.core.u0 - 0.5 && q.v0 >= F.core.v0 - 0.5) continue;      // the stair core itself
      lift = q;
    }
    const ts = lift && (lift.v0 + lift.v1) / 2 < 0 ? 1 : -1;        // the trap's side of the hall
    const side = function (a, c) { return ts < 0 ? [-c, -a] : [a, c]; };   // |v| range -> v range on the trap's side
    const far = ts < 0 ? -VL : VR, ofar = ts < 0 ? VR : -VL;
    const t1 = clamp(5.6, 4.4, xh0 - 8.0), t2 = clamp(t1 + 4.8, t1 + 3.6, xh0 - 3.4);
    P.trap = { ts: ts, t1: t1, t2: t2 };
    // ---- rooms
    const hall = addRoom(P, "hall", "hall", 0, xh0, -HW, HW);
    const cross = addRoom(P, "cross", "hall", xh0, cu0, VL, VR);
    let q = side(HW, far);
    const front = addRoom(P, "A", "front", 0, t1, q[0], q[1], ["concrete", 0xa89f90]);
    const deal = addRoom(P, "C", "deal", t1, t2, q[0], q[1], ["vinyl", 0x9d968a]);
    const stash = addRoom(P, "G", "stash", t2, xh0, q[0], q[1], ["concrete", 0xb0aa9c]);
    q = ts < 0 ? [HW, VR] : [VL, -HW];
    const squat = addRoom(P, "B", "squat", 0, uf, q[0], q[1], ["concrete", 0xa89f90]);
    const lobby = addRoom(P, "D", lift ? "lifts" : "dead", uf, xh0, q[0], q[1], lift ? ["tile", 0xcfc8b8] : null);
    const split = Math.round((VL + cv0) * 5) / 10;
    const plant = addRoom(P, "E", "plant", cu0, U, VL, split), store = addRoom(P, "H", "store2", cu0, U, split, cv0);
    // ---- partitions
    const wt = addWall(P, "u", ts * HW, 0, xh0), wo = addWall(P, "u", -ts * HW, 0, xh0);
    q = side(HW, far);
    const wh = addWall(P, "v", t1, q[0], q[1], { tint: 0x8d8a82, mat: "concrete", t: 0.2 });       // the hatch wall
    const wv = addWall(P, "v", t2, q[0], q[1], { tint: 0x9a968c, mat: "concrete", t: 0.2 });       // the stash wall
    addWall(P, "v", xh0, q[0], q[1]);
    q = ts < 0 ? [HW, VR] : [VL, -HW];
    addWall(P, "v", uf, q[0], q[1]); addWall(P, "v", xh0, q[0], q[1]);
    const wb = addWall(P, "v", cu0, VL, cv0);
    addWall(P, "u", split, cu0, U);
    // ---- doors
    const vm = ts * (HW + far) / 2;                                   // the middle of the trap's side
    addDoor(P, wt, clamp(2.6, 1.2, t1 - 1.2), 1.5, "mesh", { hinge: -1, into: ts });      // the gate into the front room
    addDoor(P, wt, (t1 + t2) / 2 + 0.9, 1.0, "steel", { hinge: 1, into: ts });            // the dealer's door
    const hatchW = Math.min(2.6, far - HW - 3.0);
    addDoor(P, wh, vm, hatchW, "hatch");
    addDoor(P, wv, vm + ts * Math.min(2.6, (far - HW) / 2 - 1.2), 1.0, "vault", { hinge: ts, into: -1 });
    addDoor(P, wo, clamp(3.4, 1.2, uf - 1.0), 1.1, "open");
    addDoor(P, wo, lift ? clamp((lift.u0 + lift.u1) / 2, uf + 1.4, xh0 - 1.4) : (uf + xh0) / 2, lift ? 2.4 : 1.1, "open");
    addDoor(P, wb, clamp(VL + 2.4, VL + 1.0, split - 1.0), 1.1, "wood", { hinge: -1, into: 1 });
    addDoor(P, wb, clamp(cv0 - 1.9, split + 1.0, cv0 - 1.0), 1.1, "wood", { hinge: 1, into: 1 });
    P.doors = {};
    // ---- THE COUNTER under the hatch, on the dealer's side of the wall
    const cL = hatchW + 0.5, cD = 0.62, cu = t1 + 0.1 + cD / 2;
    const cb = F.rect(cu - cD / 2, cu + cD / 2, vm - cL / 2, vm + cL / 2);
    P.counter = { u: cu, v: vm, L: cL, D: cD, hatchW: hatchW, x: (cb.x0 + cb.x1) / 2, z: (cb.z0 + cb.z1) / 2, w: cb.x1 - cb.x0, d: cb.z1 - cb.z0 };
    rTake(deal, t1, cu + cD / 2 + 1.5, vm - cL / 2 - 0.2, vm + cL / 2 + 0.2);        // the counter and the floor the dealer works
    rTake(front, t1 - 1.5, t1, vm - cL / 2, vm + cL / 2);                             // where you stand to be served
    // ---- the front room: nothing in it worth taking
    const fs = ts < 0 ? "v0" : "v1", hs = ts < 0 ? "v1" : "v0";
    const bn = rWall(P, front, fs, 2.0, 0.5, { front: 0.6, at: t1 / 2 });
    it(P, "kit", bn, { name: "bench", o: { len: 1.9 } });
    const sf = rWall(P, front, "u0", 2.3, 0.95, { front: 0.8, at: vm + ts * 1.5 });
    if (sf) it(P, "kit", sf, { name: "sofa", o: { len: 2.2, tone: { cloth: 0x4a423a, frame: 0x3a352e } } });
    it(P, "trash", rAny(P, front, [hs, "u0"], 1.1, 0.5, {}), { n: 3 });
    it(P, "litter", { x0: front.x0, x1: front.x1, z0: front.z0, z1: front.z1 }, { R: front });
    lit(P, front, t1 - 1.6, vm, { kind: "bulb", r: 4.6, i: 0.6, color: 0xffe0a0, drop: 0.5 });
    lit(P, front, 1.6, vm, { kind: "bulb", r: 4.2, i: 0.35, color: 0xffe0a0, drop: 0.5 });
    // the set's name on the hatch wall, beside the hatch
    P.tags = [{ along: "v", at: t1, c: vm + ts * (hatchW / 2 + 0.25 + 1.5), side: -1, off: 0.104, w: 3.0 }];
    // ---- the dealer's room
    it(P, "trapcounter", { x: P.counter.x, z: P.counter.z, fx: Math.round(F.nx), fz: Math.round(F.nz), ax: F.onZ, len: cL, deep: cD });
    const sp = F.pt(cu + cD / 2 + 0.55, vm + ts * 0.9);
    it(P, "foldchair", { x: sp.x, z: sp.z, yaw: F.yaw(-1, 0), seat: true });
    it(P, "shelf", rAny(P, deal, [fs, "u1"], 1.05, 0.42, { front: 0.6 }), { load: "product" });
    it(P, "shelf", rAny(P, deal, ["u1", fs], 1.05, 0.42, { front: 0.6 }), { load: "boxes" });
    const bt = rWall(P, deal, "u1", 1.6, 0.74, { front: 1.0, keep: true, at: vm - ts * 2.0 });
    if (bt) it(P, "bagtable", bt, { seat: true });
    it(P, "fridge", rAny(P, deal, [fs, "u1", hs], 0.5, 0.52, { front: 0.6 }));
    it(P, "tvcrate", rAny(P, deal, [fs, hs, "u1"], 0.9, 0.5, { front: 0.8 }));
    lit(P, deal, (t1 + t2) / 2 + 0.3, vm, { kind: "strip", len: 1.2, axis: F.onZ ? "x" : "z", r: 4.8, i: 0.6, color: 0xf2f4ff });
    // ---- the stash
    let ns = 0;
    for (const sd of ["u1", fs, hs]) for (let j = 0; j < 2 && ns < 4; j++) {
      const g = rWall(P, stash, sd, 1.05, 0.42, { front: 0.6 });
      if (g) { it(P, "shelf", g, { load: ns === 2 ? "cash" : "product" }); ns++; }
    }
    it(P, "pallet", rMid(P, stash, 1.3, 1.1, { pad: 0.45 }), { load: "bales" });
    it(P, "crates", rAny(P, stash, [fs, "u1", hs], 1.6, 0.7, {}), { n: 2, loot: "stockroom" });
    lit(P, stash, (t2 + xh0) / 2, vm, { kind: "cage", drop: 0.5, r: 3.8, i: 0.7 });
    // ---- the derelict unit across the hall: people sleep in it
    const os = ts < 0 ? "v1" : "v0", oh = ts < 0 ? "v0" : "v1";
    for (let i = 0; i < 3; i++) {
      const m = rWall(P, squat, i < 2 ? os : "u1", 1.0, 1.95, { front: 0.4, at: 1.4 + i * 2.6, gap: 0.2 });
      if (m) it(P, "mattress", m, { hdx: -m.fx, hdz: -m.fz, i: i + 1, bare: i !== 1 });
    }
    it(P, "burnbarrel", rMid(P, squat, 0.7, 0.7, { pad: 0.6 }));
    it(P, "junk", rAny(P, squat, ["u1", os], 3.2, 1.5, {}), { salt: 1 });
    it(P, "trash", rAny(P, squat, [oh, "u0"], 1.1, 0.5, {}), { n: 3 });
    it(P, "litter", { x0: squat.x0, x1: squat.x1, z0: squat.z0, z1: squat.z1 }, { R: squat });
    lit(P, squat, uf / 2, -ts * (HW + ofar) / 2, { kind: "bulb", r: 4.6, i: 0.3, color: 0xffe0a0, drop: 0.5 });
    // ---- the flats' lift lobby (or one more dead room)
    if (lift) {
      it(P, "mailboxes", rAny(P, lobby, ["u0", "u1"], 1.9, 0.2, { front: 0.9, gap: 0 }));
      it(P, "kit", rAny(P, lobby, ["u1", "u0"], 1.9, 0.5, { front: 0.5 }), { name: "bench", o: { len: 1.8 } });
      it(P, "kit", rAny(P, lobby, ["u0", "u1"], 0.6, 0.6, {}), { name: "planter", o: { kind: "snake", s: 0.7 } });
      lit(P, lobby, (uf + xh0) / 2, -ts * (HW + 3.2), { kind: "dome", r: 5.0, i: 0.5, color: 0xfff1d6 });
      lit(P, lobby, (uf + xh0) / 2, -ts * (HW + ofar - 2.4), { kind: "dome", r: 4.6, i: 0.45, color: 0xfff1d6 });
    } else dressDead(P, lobby, oh);
    // ---- the building's back rooms
    it(P, "boiler", rAny(P, plant, ["u1", "v0"], 2.4, 1.0, { front: 0.9 }));
    it(P, "meters", rAny(P, plant, ["v0", "u1", "v1"], 1.6, 0.16, { front: 0.9, gap: 0 }));
    it(P, "shelf", rAny(P, plant, ["v1", "u1", "v0"], 1.05, 0.42, { front: 0.6 }), { load: "tools" });
    lit(P, plant, (plant.u0 + plant.u1) / 2, (plant.v0 + plant.v1) / 2, { kind: "strip", len: 1.2, axis: F.onZ ? "x" : "z", r: 4.6, i: 0.5, color: 0xf2f4ff });
    it(P, "junk", rAny(P, store, ["u1", "v0"], 3.2, 1.5, {}), { salt: 2 });
    it(P, "cabinets", rAny(P, store, ["v0", "u1", "v1"], 1.6, 0.62, {}), { n: 3 });
    it(P, "pallet", rMid(P, store, 1.3, 1.1, { pad: 0.4 }), { load: "boxes" });
    lit(P, store, (store.u0 + store.u1) / 2, (store.v0 + store.v1) / 2, { kind: "bulb", r: 4.4, i: 0.35, color: 0xffe0b0, drop: 0.4 });
    // ---- the halls
    for (let u = 2.2; u < xh0 - 1.0; u += 4.6) lit(P, hall, u, 0, { kind: "bulb", r: 4.4, i: 0.5, color: 0xffe0a0, drop: 0.4 });
    lit(P, cross, cu0 - XH / 2, (VL - HW) / 2, { kind: "bulb", r: 4.4, i: 0.4, color: 0xffe0a0, drop: 0.4 });
    lit(P, cross, cu0 - XH / 2, (HW + cv0) / 2, { kind: "bulb", r: 4.4, i: 0.45, color: 0xffe0a0, drop: 0.4 });
    it(P, "trash", rWall(P, hall, ts < 0 ? "v1" : "v0", 1.1, 0.5, { at: xh0 - 2.0 }), { n: 2 });
    void wo; void hall; void cross;
    return P;
  }
  // a shell too small for the hall: one front room, the hatch wall across it,
  // the dealer behind
  function trapSmall(P) {
    const F = P.F, U = F.U, VL = F.VL, VR = F.VR;
    const t1 = clamp(U * 0.55, 3.6, U - 3.2);
    P.g = { cu0: t1, cv0: VR, xh0: t1, uf: t1 };
    P.trap = { ts: -1, t1: t1, t2: U };
    const front = addRoom(P, "A", "front", 0, t1, VL, VR, ["concrete", 0xa89f90]);
    const deal = addRoom(P, "C", "deal", t1, U, VL, VR, ["vinyl", 0x9d968a]);
    const wh = addWall(P, "v", t1, VL, VR, { tint: 0x8d8a82, mat: "concrete", t: 0.2 });
    const hatchW = clamp(VR - VL - 4.4, 1.2, 2.6);
    const vm = clamp(0, VL + hatchW / 2 + 0.8, VR - hatchW / 2 - 2.2);
    addDoor(P, wh, vm, hatchW, "hatch");
    addDoor(P, wh, VR - 1.0, 1.0, "steel", { hinge: 1, into: 1 });
    P.doors = {};
    const cL = hatchW + 0.4, cD = 0.62, cu = t1 + 0.1 + cD / 2;
    const cb = F.rect(cu - cD / 2, cu + cD / 2, vm - cL / 2, vm + cL / 2);
    P.counter = { u: cu, v: vm, L: cL, D: cD, hatchW: hatchW, x: (cb.x0 + cb.x1) / 2, z: (cb.z0 + cb.z1) / 2, w: cb.x1 - cb.x0, d: cb.z1 - cb.z0 };
    rTake(deal, t1, cu + cD / 2 + 1.5, vm - cL / 2 - 0.2, vm + cL / 2 + 0.2);
    it(P, "trapcounter", { x: P.counter.x, z: P.counter.z, fx: Math.round(F.nx), fz: Math.round(F.nz), ax: F.onZ, len: cL, deep: cD });
    const sp = F.pt(cu + cD / 2 + 0.55, vm - 0.7);
    it(P, "foldchair", { x: sp.x, z: sp.z, yaw: F.yaw(-1, 0), seat: true });
    it(P, "shelf", rAny(P, deal, ["u1", "v0"], 1.05, 0.42, { front: 0.6 }), { load: "product" });
    it(P, "crates", rAny(P, deal, ["v0", "u1"], 1.6, 0.7, {}), { n: 2, loot: "stockroom" });
    it(P, "kit", rAny(P, front, ["v0", "v1"], 2.0, 0.5, { front: 0.6 }), { name: "bench", o: { len: 1.9 } });
    lit(P, front, t1 - 1.4, vm, { kind: "bulb", r: 4.6, i: 0.6, color: 0xffe0a0, drop: 0.5 });
    lit(P, deal, (t1 + U) / 2, vm, { kind: "strip", len: 1.2, axis: F.onZ ? "x" : "z", r: 4.8, i: 0.6, color: 0xf2f4ff });
    void front;
    return P;
  }
  function trapPlanOf(b) {
    if (b._trapPlan) return b._trapPlan;
    const r = roomOf(b, 0);
    if (!r) return null;
    let P = null;
    try { P = planTrap(b, r); } catch (e) { P = null; if (window.console) console.warn("[trap plan]", e); }
    if (P && P.counter) b._trapPlan = P;
    return b._trapPlan || null;
  }
  // buildings.js: where this shop's counter and its dealer stand
  CBZ.trapPlan = function (b) {
    const P = trapPlanOf(b);
    if (!P) return null;
    const c = P.counter, F = P.F, v = F.pt(c.u + c.D / 2 + 0.6, c.v);
    return { prog: "traphouse", counterBox: { ccx: c.x, ccz: c.z, cw: c.w, cd: c.d },
             vendor: { x: v.x, z: v.z, face: F.yaw(-1, 0) } };
  };

  // THE HATCH: the wall under the opening, a steel-faced counter across it
  // with a pass tray, and bars from the counter to the head
  function drawHatch(B, P, w, g) {
    const F = P.F, y = B.y0 + 0.012, th = w.o.t || 0.12;
    const mid = F.pt(w.at, g.c);
    const rx = Math.abs(F.tx), rz = Math.abs(F.tz);             // the wall's running axis
    const nx = Math.round(F.nx), nz = Math.round(F.nz);         // from the front room toward the dealer
    const W = g.w, sill = 1.08, head = 2.06;
    // the wall below the opening
    B.box(mid.x, y + sill / 2, mid.z, rx * W + Math.abs(nx) * th, sill, rz * W + Math.abs(nz) * th, w.o.tint || 0x8d8a82, { mat: w.o.mat || "plaster", solid: true });
    // a steel plate on the customers' face of it, kicked and scuffed
    const fo = th / 2 + 0.006;
    B.box(mid.x - nx * fo, y + sill / 2, mid.z - nz * fo, rx * (W - 0.04) + Math.abs(nx) * 0.008, sill - 0.04, rz * (W - 0.04) + Math.abs(nz) * 0.008, 0x4a5058);
    for (let i = 0; i < 3; i++) {
      const a = -W / 2 + (i + 0.5) * (W / 3);
      B.box(mid.x + F.tx * a - nx * (fo + 0.006), y + 0.3, mid.z + F.tz * a - nz * (fo + 0.006), rx * 0.5 + Math.abs(nx) * 0.004, 0.34, rz * 0.5 + Math.abs(nz) * 0.004, 0x3a3f45);
    }
    // the sill: a steel ledge on the customers' side with the pass tray sunk in it
    B.box(mid.x - nx * (th / 2 + 0.1), y + sill + 0.02, mid.z - nz * (th / 2 + 0.1), rx * (W + 0.06) + Math.abs(nx) * 0.24, 0.04, rz * (W + 0.06) + Math.abs(nz) * 0.24, 0x6a7078);
    B.box(mid.x, y + sill + 0.012, mid.z, rx * 0.5 + Math.abs(nx) * (th + 0.3), 0.024, rz * 0.5 + Math.abs(nz) * (th + 0.3), 0x2a2d31);     // the tray
    B.box(mid.x, y + sill + 0.026, mid.z, rx * 0.44 + Math.abs(nx) * (th + 0.24), 0.004, rz * 0.44 + Math.abs(nz) * (th + 0.24), 0x9aa0a6);
    // the bars: round steel from the sill to the head, two flats across them;
    // the gap over the tray is where a hand goes through
    const n = Math.round(W / 0.13);
    for (let i = 0; i <= n; i++) {
      const a = -W / 2 + i * (W / n);
      const low = Math.abs(a) < 0.26 ? sill + 0.2 : sill + 0.04;
      B.box(mid.x + F.tx * a, y + (low + head) / 2, mid.z + F.tz * a, 0.022, head - low, 0.022, 0x2b2e32, { shape: "cyl", seg: 6 });
    }
    for (const yy of [sill + 0.2, sill + 0.62, head - 0.05])
      B.box(mid.x, y + yy, mid.z, rx * W + Math.abs(nx) * 0.012, 0.045, rz * W + Math.abs(nz) * 0.012, 0x2b2e32);
    // the bars stop a body, not a look or a bullet's sound: a thin solid in the opening
    B.solid(mid.x - (rx * W / 2 + Math.abs(nx) * 0.03), mid.x + (rx * W / 2 + Math.abs(nx) * 0.03),
      mid.z - (rz * W / 2 + Math.abs(nz) * 0.03), mid.z + (rz * W / 2 + Math.abs(nz) * 0.03), y + sill, y + head);
  }
  // THE DEALER'S COUNTER behind the hatch: a carcass with open shelves on his
  // side, the cash box, the scale, the product bagged and ready, a pistol
  function drawTrapCounter(B, t) {
    const y = B.fy, p = frame(B, t.x, t.z, t.fx, t.fz, y), L = t.len, D = t.deep;
    // forward = toward the dealer
    p(0, 0, -D / 2 + 0.02, L, 1.06, 0.04, 0x55504a);                    // the back panel (against the hatch wall)
    for (const s of [-1, 1]) p(s * (L / 2 - 0.02), 0, 0, 0.04, 1.06, D, 0x55504a);
    p(0, 0, 0, 0.04, 1.06, D, 0x55504a);                                // a divider
    // (the -lat bay is left open: the shop's floor safe is built into it,
    //  buildings.js storeSafeBehindCounter, its door to the dealer)
    p(L / 4, 0.08, 0, L / 2 - 0.08, 0.03, D - 0.04, 0x4a4540); p(L / 4, 0.56, 0, L / 2 - 0.08, 0.03, D - 0.04, 0x4a4540);   // his shelves
    p(0, 1.06, 0.02, L + 0.04, 0.04, D + 0.08, 0x3a3d41);              // the top -> 1.10
    B.solid(t.x - (t.ax ? L / 2 : D / 2), t.x + (t.ax ? L / 2 : D / 2), t.z - (t.ax ? D / 2 : L / 2), t.z + (t.ax ? D / 2 : L / 2), y, y + 1.1);
    const q = frame(B, t.x, t.z, t.fx, t.fz, y + 1.1);
    // on the top, his side of the bars: the cash box, the scale, bags ready
    q(-L / 2 + 0.3, 0, 0.1, 0.3, 0.09, 0.22, 0x55615a); q(-L / 2 + 0.3, 0.09, 0.1, 0.305, 0.012, 0.225, 0x46504a); q(-L / 2 + 0.3, 0.102, 0.12, 0.1, 0.012, 0.02, 0x2a2a2a);
    digitalScale(q, L / 2 - 0.35, 0, 0.08);
    for (let i = 0; i < 5; i++) {
      q(0.5 + (i % 3) * 0.1, 0, -0.02 + Math.floor(i / 3) * 0.12, 0.07, 0.008, 0.085, 0xf4f4ee);
      q(0.5 + (i % 3) * 0.1, 0, -0.02 + Math.floor(i / 3) * 0.12, 0.08, 0.012, 0.1, 0xe6eef0, { glass: true });
    }
    pistol(q, -0.5, 0, 0.14);
    // on the shelves: bagged product in a tub, a shoebox of notes, a bat
    const s2 = frame(B, t.x, t.z, t.fx, t.fz, y + 0.59);
    s2(L / 4 - 0.3, 0, 0.02, 0.5, 0.16, 0.36, 0x2f6fbf); s2(L / 4 - 0.3, 0.14, 0.02, 0.44, 0.03, 0.3, 0xe6eef0);
    s2(L / 4 + 0.3, 0, 0.02, 0.32, 0.12, 0.2, 0x7a2f2f); s2(L / 4 + 0.32, 0.12, 0.02, 0.156, 0.02, 0.066, COL.billFace);
    const s1 = frame(B, t.x, t.z, t.fx, t.fz, y + 0.11);
    s1(L / 4 - 0.2, 0, 0.02, 0.5, 0.3, 0.4, COL.card); s1(L / 4 + 0.1, 0.3, 0.04, 0.7, 0.06, 0.06, 0x8a6a45);
  }
  // a fire in a drum, out: the squat's stove
  function drawBurnBarrel(B, t) { drum(B, t.x, t.z, 0x4a3a30, true); }
  // what collects on the floor of a room like this: cans, bottles, wrappers,
  // a needle cap or two
  function drawLitter(B, t, P, h) {
    const R = t.R, fy = B.fy;
    for (let i = 0, n = 0; i < 26 && n < 14; i++) {
      const u = R.u0 + 0.4 + h(i, 51) * (R.u1 - R.u0 - 0.8), v = R.v0 + 0.4 + h(i, 52) * (R.v1 - R.v0 - 0.8);
      if (!rFree(P, R, u - 0.12, u + 0.12, v - 0.12, v + 0.12)) continue;
      const q = P.F.pt(u, v), k = Math.floor(h(i, 53) * 5);
      if (k < 2) can(B, q.x, fy, q.z, CAN[i % CAN.length], true, h(i, 54) < 0.5);
      else if (k === 2) { B.box(q.x, fy + 0.03, q.z, 0.2, 0.06, 0.06, 0x3a5a2a, { shape: "hcyl", yaw: h(i, 55) * PI, glass: true }); }
      else if (k === 3) B.box(q.x, fy + 0.004, q.z, 0.16 + h(i, 56) * 0.14, 0.006, 0.12, [0xe8e2d0, 0xc23a36, 0xd9a520][i % 3], { yaw: h(i, 57) * PI });
      else B.box(q.x, fy + 0.02, q.z, 0.3, 0.04, 0.22, 0xb89c74, { yaw: h(i, 58) * PI });
      n++;
    }
  }
  // the tenants' post boxes: a bank of small steel doors, a slot and a
  // number plate on each
  function drawMailboxes(B, t) {
    const p = frame(B, t.x, t.z, t.fx, t.fz, B.fy);
    p(0, 0.75, 0.0, 1.8, 0.92, 0.16, 0x7f858a);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
      const lat = -0.75 + c * 0.3, up = 0.78 + r * 0.3;
      p(lat, up, 0.085, 0.27, 0.27, 0.01, 0x9aa0a6);
      p(lat, up + 0.17, 0.092, 0.16, 0.02, 0.004, 0x1d1f22);            // the slot
      p(lat, up + 0.06, 0.092, 0.07, 0.035, 0.004, 0xe8e6de);           // the number
      p(lat + 0.1, up + 0.11, 0.094, 0.02, 0.03, 0.01, 0x3a3d40);       // the lock
    }
    p(-0.4, 1.78, 0.0, 0.9, 0.6, 0.02, 0x8a6a45); p(-0.5, 1.9, 0.012, 0.21, 0.3, 0.002, 0xf0ede4); p(-0.2, 1.84, 0.012, 0.21, 0.3, 0.002, 0xf4e8a0);   // the notice board
  }
  // THE BOILER: a lagged cylinder on a plinth, the burner box at its foot,
  // flow and return pipes up the wall, a flue
  function drawBoiler(B, t) {
    const y = B.fy, p = frame(B, t.x, t.z, t.fx, t.fz, y), r = rnd(B, t.x, t.z, t.fx, t.fz, y);
    p(-0.5, 0, 0, 1.0, 0.1, 0.9, 0x8a8a84);                             // plinth
    r.cyl(-0.5, 0.1, 0, 0.78, 1.5, 0xb8322a);
    r.cyl(-0.5, 1.6, 0, 0.7, 0.08, 0x9a2a24);
    for (const yy of [0.45, 1.25]) r.cyl(-0.5, yy, 0, 0.8, 0.04, 0x8a8f94);          // the lagging's bands
    p(-0.5, 0.12, 0.44, 0.4, 0.34, 0.2, 0x2a2d31); p(-0.5, 0.3, 0.545, 0.1, 0.06, 0.01, 0xe8a030, { glow: true });   // burner, its sight glass
    r.cyl(-0.5, 1.68, 0, 0.18, 0.9, 0x9aa0a6);                          // flue
    for (let i = 0; i < 2; i++) {
      r.cyl(0.25 + i * 0.22, 0, -0.3, 0.06, 2.3, i ? 0xb85a2a : 0x2f5f9a);
      r.hcyl(-0.05 + i * 0.11, 1.1 + i * 0.2, -0.3, 0.6 + i * 0.22, 0.06, "lat", i ? 0xb85a2a : 0x2f5f9a);
      p(0.25 + i * 0.22, 1.5, -0.3, 0.1, 0.06, 0.1, 0xc23a36);          // valve wheels
    }
    r.cyl(0.9, 0, 0.1, 0.36, 0.5, 0x8a8f94); r.cyl(0.9, 0.5, 0.1, 0.3, 0.06, 0x70777e);   // an expansion vessel
    solidAt(B, t, t.len, t.deep, 1.7);
  }
  // THE METERS: a board on the wall, six of them and the fuse boxes under
  function drawMeters(B, t) {
    const p = frame(B, t.x, t.z, t.fx, t.fz, B.fy);
    p(0, 0.9, 0, 1.5, 1.1, 0.03, 0x6b5a48);
    for (let i = 0; i < 6; i++) {
      const lat = -0.6 + (i % 3) * 0.6, up = 1.5 - Math.floor(i / 3) * 0.02 + (i >= 3 ? -0.0 : 0);
      const yy = i < 3 ? 1.55 : 1.55;
      void up;
      p(lat + (i >= 3 ? 0.28 : 0), yy, 0.05, 0.2, 0.3, 0.1, 0x2a2d31);
      p(lat + (i >= 3 ? 0.28 : 0), yy + 0.14, 0.102, 0.14, 0.09, 0.004, 0xd8dcd0);
    }
    for (let i = 0; i < 3; i++) { p(-0.5 + i * 0.5, 1.0, 0.045, 0.36, 0.3, 0.09, 0xd8d6cc); p(-0.5 + i * 0.5, 1.1, 0.092, 0.26, 0.05, 0.004, 0x1d1f22); }
    p(0.72, 0.5, 0.02, 0.03, 0.5, 0.03, 0x9aa0a6);
  }
  DRAW.trapcounter = function (B, t) { drawTrapCounter(B, t); };
  DRAW.burnbarrel = function (B, t) { drawBurnBarrel(B, t); };
  DRAW.litter = function (B, t, P, h) { drawLitter(B, t, P, h); };
  DRAW.mailboxes = function (B, t) { drawMailboxes(B, t); };
  DRAW.boiler = function (B, t) { drawBoiler(B, t); };
  DRAW.meters = function (B, t) { drawMeters(B, t); };
  Object.assign(WIN, { front: "board", deal: "brick", squat: "board", lifts: "bare", plant: "board", store2: "board" });

  if (CBZ.fitoutPlan) CBZ.fitoutPlan("traphouse", function (B) {
    const P = trapPlanOf(B.b);
    if (!P || !B.rect) return;
    drawFloor(B, P);
  });

  /* ========================================================================
     7. THE STREET FACE.
     A crew's building keeps the walls and windows of its street, but nobody
     is to see in: the ground-floor glass is boarded over (a sheet of plywood
     over every light, two battens across it, screwed through), and so are
     some of the windows of the storeys they work on. One merged mesh a
     building, in its own group, built with the world. (The walk-in fit-out
     draws the room side: ply on the inside of the same windows.)
     ======================================================================== */
  let BOARD_MAT = null;
  function boardUp(b, o) {
    const THREE = window.THREE;
    if (!THREE || !b || !b.group || !b.group.isObject3D || b.group.userData.hideBoards || !Array.isArray(b.windows)) return 0;
    o = o || {};
    const gp = b.group.position, FH = b.FH || 3.2, n = floorsOf(b);
    const pos = [], nor = [], col = [], idx = [];
    const C = new THREE.Color();
    const box = function (cx, cy, cz, sx, sy, sz, hex) {
      C.setHex(hex);
      const hx = sx / 2, hy = sy / 2, hz = sz / 2;
      const F6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      for (let f = 0; f < 6; f++) {
        const nn = F6[f], base = pos.length / 3;
        // the two axes across this face
        const ua = nn[0] ? [0, 0, 1] : (nn[1] ? [1, 0, 0] : [1, 0, 0]), va = nn[1] ? [0, 0, 1] : [0, 1, 0];
        for (let q = 0; q < 4; q++) {
          const su = (q === 0 || q === 3) ? -1 : 1, sv = q < 2 ? -1 : 1;
          pos.push(cx + nn[0] * hx + ua[0] * su * hx + va[0] * sv * hx,
                   cy + nn[1] * hy + ua[1] * su * hy + va[1] * sv * hy,
                   cz + nn[2] * hz + ua[2] * su * hz + va[2] * sv * hz);
          nor.push(nn[0], nn[1], nn[2]);
          col.push(C.r, C.g, C.b);
        }
        // wound to face along the normal
        const ax = ua[1] * va[2] - ua[2] * va[1], ay = ua[2] * va[0] - ua[0] * va[2], az = ua[0] * va[1] - ua[1] * va[0];
        if (ax * nn[0] + ay * nn[1] + az * nn[2] >= 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      }
    };
    let made = 0;
    // what the paint outside may be laid on (THE PAINT OUTSIDE): every sheet
    // and batten, building-local [x0, x1, y0, y1, z0, z1], and per board its
    // face, middle and size
    const rects = [], boards = [];
    const rect = function (cx, cy, cz, sx, sy, sz) { rects.push([cx - sx / 2, cx + sx / 2, cy - sy / 2, cy + sy / 2, cz - sz / 2, cz + sz / 2]); };
    for (let i = 0; i < b.windows.length; i++) {
      const w = b.windows[i];
      if (!w || w.shattered || w.y == null || w.yaw) continue;
      const k = Math.max(0, Math.floor((w.y - gp.y) / FH));
      if (k > 0) {
        // upstairs: some windows of the working storeys, never his own floor
        if (o.groundOnly || k >= n - 1) continue;
        const key = w.win ? (w.win.u0 * 3.1 + w.win.fy0 * 7.7 + w.win.fixed) : (w.x * 1.3 + w.z * 2.1 + k * 5.5);
        if (CBZ.hash01(key, k, 0x6b) > 0.3) continue;
      }
      const thinX = (w.hw || 0) < (w.hd || 0);                       // a pane on a ±x wall
      const lx = w.x - gp.x, lz = w.z - gp.z, ly = w.y - gp.y;
      const inx = thinX ? (lx > 0 ? -1 : 1) : 0, inz = thinX ? 0 : (lz > 0 ? -1 : 1);
      const half = thinX ? w.hd : w.hw, hh = w.hh || 0.8;
      if (!(half > 0.15 && hh > 0.2)) continue;
      // weathered ply, grey-brown; sheet to sheet the tone wanders (dark on
      // purpose: in full sun a vertex colour reads half again as light)
      const tone = mulHex(0x6a5942, 0.86 + 0.24 * CBZ.hash01(w.x, w.z + w.y, 0x91));
      // ON THE STREET SIDE of the pane, clear of its frame (which stands up to
      // 2.5 cm proud of the glass). Behind the glass the boards could not be
      // seen: the shell's glass is a pale, 60 % opaque sheet, and a board
      // behind it read as frosted glass.
      const off = (thinX ? w.hw : w.hd) + 0.05;
      const bx = lx - inx * off, bz = lz - inz * off;
      // the sheet (two when the light is wider than a sheet), a hair's gap at the joint
      const ns = half * 2 > 1.5 ? 2 : 1, sw = (half * 2 + 0.06) / ns;
      for (let q = 0; q < ns; q++) {
        const a = -half - 0.03 + sw * (q + 0.5), t2 = mulHex(tone, q ? 0.93 : 1);
        box(bx + (thinX ? 0 : a), ly, bz + (thinX ? a : 0), thinX ? 0.018 : sw - 0.008, hh * 2 + 0.06, thinX ? sw - 0.008 : 0.018, t2);
      }
      // one sheet's worth of surface across the joint (the paint does not see a 8 mm gap)
      rect(bx, ly, bz, thinX ? 0.018 : half * 2 + 0.06, hh * 2 + 0.06, thinX ? half * 2 + 0.06 : 0.018);
      boards.push({ s: thinX ? (lx > 0 ? 3 : 2) : (lz > 0 ? 1 : 0), t: thinX ? lz : lx, y: ly, w: half * 2 + 0.06, h: hh * 2 + 0.06, k: k });
      // two battens across the face the street sees, a screw at each end
      for (const f of [-0.5, 0.5]) {
        const yy = ly + f * hh;
        rect(bx - inx * 0.024, yy, bz - inz * 0.024, thinX ? 0.03 : half * 2 + 0.02, 0.1, thinX ? half * 2 + 0.02 : 0.03);
        box(bx - inx * 0.024, yy, bz - inz * 0.024, thinX ? 0.03 : half * 2 + 0.02, 0.1, thinX ? half * 2 + 0.02 : 0.03, mulHex(tone, 0.6));
        for (const e of [-1, 1])
          box(bx - inx * 0.041 + (thinX ? 0 : e * (half - 0.08)), yy, bz - inz * 0.041 + (thinX ? e * (half - 0.08) : 0), thinX ? 0.004 : 0.022, 0.022, thinX ? 0.022 : 0.004, 0x3a3632);
      }
      made++;
    }
    if (!made) return 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(col), 3));
    geo.setIndex(pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1));
    geo.computeBoundingSphere();
    if (!BOARD_MAT) { BOARD_MAT = new THREE.MeshLambertMaterial({ vertexColors: true }); BOARD_MAT.name = "hideout:boards"; BOARD_MAT._shared = true; }
    const m = new THREE.Mesh(geo, BOARD_MAT);
    m.name = "hideout:boards"; m.castShadow = false; m.receiveShadow = false;
    m.matrixAutoUpdate = false; m.updateMatrix();
    b.group.add(m);
    b.group.userData.hideBoards = m;
    b.group.userData.hideBoardRects = rects;
    b.group.userData.hideBoardList = boards;
    return made;
  }
  CBZ.hideoutBoardUp = boardUp;

  /* ========================================================================
     7b. THE PAINT OUTSIDE.
     A crew marks the house it holds: its name thrown up big on the boards
     over the shop glass and on a blank stretch of each side wall, again by
     the back door, and round them the street's own handstyles (other
     writers, other years). When the house changes hands the new holder
     sprays its name in those places and the old name is left where it was
     with a line through it, the cross-out every crew reads.
     Paint goes only where one flat surface is: the shell's own (b.fixedPlanes,
     which buildings.js keeps for this) or a board and its battens, 6 mm proud
     of whatever is outermost there, row by row (a batten is painted on its
     face, the sheet between). A stretch that is not flat across its width (a
     pier's edge, a sill, an opening, a lamp) is never painted. One mesh per
     picture per building, built with the world, and again only when the
     holder changes.
     ======================================================================== */
  const PAINT = { mats: Object.create(null), atlas: null };
  // the street's handstyles: one canvas, 4 x 2 cells; the last cell is the
  // cross-out laid over a name that lost its house
  const HAND = [
    { w: "KAZE", c: "#121214", o: "#d8d8d0" }, { w: "SNO", c: "#c8ccd2", o: "#111" },
    { w: "RIP DRE", c: "#a82222", o: "#f0ece0" }, { w: "MOSK", c: "#1b3f8a", o: "#e8e4d8" },
    { w: "187", c: "#121214", o: "#c9c3b0" }, { w: "TKO", c: "#2a6a32", o: "#ece6d4" },
    { w: "ONE LUV", c: "#d4d0c4", o: "#1a1a1c" },
  ];
  const XCELL = 7;
  function handAtlas() {
    if (PAINT.atlas) return PAINT.atlas;
    if (!window.THREE || typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 512; c.height = 256;                       // a 1024 x 512 drawing at half size (see tagTex)
    const x = c.getContext("2d");
    x.scale(0.5, 0.5);
    const font = function (px) { return "italic 700 " + px + "px 'Marker Felt', 'Bradley Hand', 'Chalkduster', 'Brush Script MT', 'Comic Sans MS', cursive"; };
    const r01 = function (i) { const v = Math.sin(i * 91.7 + 3.1) * 43758.5453; return v - Math.floor(v); };
    x.lineJoin = "round"; x.lineCap = "round";
    for (let i = 0; i < 8; i++) {
      const cx = (i % 4) * 256 + 128, cy = ((i / 4) | 0) * 256 + 128;
      x.save();
      x.translate(cx, cy);
      if (i === XCELL) {
        // the cross-out: two strokes of black, one pass of red over the first
        x.strokeStyle = "#0d0d0f"; x.lineWidth = 22;
        x.beginPath(); x.moveTo(-112, -84); x.quadraticCurveTo(-10, -8, 116, 90); x.stroke();
        x.beginPath(); x.moveTo(-104, 92); x.quadraticCurveTo(4, 2, 108, -88); x.stroke();
        x.strokeStyle = "#b01c1c"; x.lineWidth = 9;
        x.beginPath(); x.moveTo(-108, -80); x.quadraticCurveTo(-6, -6, 112, 86); x.stroke();
        x.restore();
        continue;
      }
      const H0 = HAND[i];
      x.rotate(-0.16 + r01(i) * 0.12);
      x.transform(1, 0, -0.28, 1, 0, 0);                        // the lean of a fast hand
      let size = H0.w.length > 4 ? 70 : 96;
      x.font = font(size);
      const mw = x.measureText(H0.w).width;
      if (mw > 220) { size = Math.floor(size * 220 / mw); x.font = font(size); }
      x.textAlign = "center"; x.textBaseline = "middle";
      x.strokeStyle = H0.o; x.lineWidth = Math.max(6, size * 0.13); x.strokeText(H0.w, 0, 0);
      x.fillStyle = H0.c; x.fillText(H0.w, 0, 0);
      // the underline swoosh and a drip or two where the can sat
      x.strokeStyle = H0.c; x.lineWidth = 6;
      x.beginPath(); x.moveTo(-96, size * 0.55); x.bezierCurveTo(-30, size * 0.75, 40, size * 0.42, 104, size * 0.62); x.stroke();
      x.fillStyle = H0.c;
      for (let d = 0; d < 2; d++) { const dx = -60 + r01(i * 7 + d) * 120, len = 14 + r01(i * 5 + d) * 30; x.fillRect(dx, size * 0.3, 4, len); }
      x.restore();
    }
    const t = new window.THREE.CanvasTexture(c);
    t.colorSpace = window.THREE.SRGBColorSpace;
    t.generateMipmaps = true;
    if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
    PAINT.atlas = t;
    return t;
  }
  function paintMat(key, tex) {
    let m = PAINT.mats[key];
    if (!m) {
      const THREE = window.THREE;
      m = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      m.name = "hideout:paint:" + key; m._shared = true;
      PAINT.mats[key] = m;
    }
    return m;
  }
  // the shell's faces: s 0 = -z, 1 = +z, 2 = -x, 3 = +x (buildings.js FACES)
  function faceOf(b, s) {
    const horiz = s < 2, out = (s === 0 || s === 2) ? -1 : 1;
    return { s: s, horiz: horiz, out: out, halfN: (horiz ? b.d : b.w) / 2 };
  }
  function doorFaceOf(b) {
    const d = doorOf(b);
    return Math.abs(d.nz) > 0.5 ? (d.nz > 0 ? 0 : 1) : (d.nx > 0 ? 2 : 3);
  }
  // the boxes standing on face f, as [t0, t1, y0, y1, proud]: their outer
  // side no deeper in than a window's reveal (a board sits in one, behind
  // the wall plane), and not a thing standing off the wall
  function faceBoxes(S, f) {
    const o = [];
    for (let i = 0; i < S.length; i++) {
      const q = S[i];
      const n0 = f.horiz ? q[4] : q[0], n1 = f.horiz ? q[5] : q[1];
      const outer = f.out > 0 ? n1 - f.halfN : -f.halfN - n0;
      const inner = f.out > 0 ? n0 - f.halfN : -f.halfN - n1;
      if (outer < -0.25 || inner > 1.0) continue;
      o.push([f.horiz ? q[0] : q[4], f.horiz ? q[1] : q[5], q[2], q[3], outer]);
    }
    return o;
  }
  // how far the outermost surface at (t, y) stands out of the wall plane
  // (negative: set back in a reveal); -9 = nothing there (an opening)
  function proudAt(B, t, y) {
    let best = -9;
    for (let i = 0; i < B.length; i++) { const q = B[i]; if (t > q[0] && t < q[1] && y > q[2] && y < q[3] && q[4] > best) best = q[4]; }
    return best;
  }
  // rows [y0, y1, proud] if the rect is one flat surface across its width in
  // every row, else null
  function flatRows(B, t0, t1, y0, y1) {
    const ys = [y0, y1];
    for (let i = 0; i < B.length; i++) {
      const q = B[i];
      if (q[2] > y0 + 0.004 && q[2] < y1 - 0.004) ys.push(q[2]);
      if (q[3] > y0 + 0.004 && q[3] < y1 - 0.004) ys.push(q[3]);
    }
    ys.sort(function (a, c) { return a - c; });
    const rows = [], dt = Math.min(0.1, (t1 - t0) / 6);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1];
      if (yb - ya < 0.004) continue;
      let lo = Infinity, hi = -Infinity;
      for (const yy of [ya + 0.002, (ya + yb) / 2, yb - 0.002]) {
        for (let t = t0 + 0.01; t < t1; t += dt) {
          const p = proudAt(B, Math.min(t, t1 - 0.01), yy);
          if (p < -1) return null;
          if (p < lo) lo = p;
          if (p > hi) hi = p;
        }
      }
      if (hi - lo > 0.006) return null;
      if (rows.length && Math.abs(rows[rows.length - 1][2] - hi) < 0.001) rows[rows.length - 1][1] = yb;
      else rows.push([ya, yb, hi]);
    }
    return rows.length ? rows : null;
  }

  function paintOutside(lot, b) {
    const THREE = window.THREE;
    if (!THREE || !b || !b.group || !b.group.isObject3D) return 0;
    const ud = b.group.userData;
    if (ud.hideTags) {
      for (let i = 0; i < ud.hideTags.length; i++) {
        const m = ud.hideTags[i];
        if (m.parent) m.parent.remove(m);
        if (m.geometry) m.geometry.dispose();
      }
      ud.hideTags = null;
    }
    const S = (Array.isArray(b.fixedPlanes) ? b.fixedPlanes : []).concat(ud.hideBoardRects || []);
    if (!S.length) return 0;
    const holder = gangOf(lot && lot.building ? lot.building.gang : null);
    const past = (ud.hidePast || []).length ? gangOf(ud.hidePast[ud.hidePast.length - 1]) : null;
    const ds = doorFaceOf(b), bs = b.backDoor ? b.backDoor.s : (ds ^ 1);
    const F = [0, 1, 2, 3].map(function (s) { return faceOf(b, s); });
    const FB = F.map(function (f) { return faceBoxes(S, f); });
    const used = [[], [], [], []];
    const h = function (a, c) { return hsh(b, 0, a, c, 0x7a); };
    const picks = { holder: [], past: [], hand: [] };
    // one rect on face s centred (tc, yc): flat, free, inside the face
    const tryAt = function (s, tc, yc, w, hh) {
      const f = F[s], span = f.horiz ? b.w : b.d;
      const t0 = tc - w / 2, t1 = tc + w / 2, y0 = yc - hh / 2, y1 = yc + hh / 2;
      if (t0 < -span / 2 + 0.3 || t1 > span / 2 - 0.3 || y0 < 0.25) return null;
      const U = used[s];
      for (let i = 0; i < U.length; i++) if (t1 > U[i][0] - 0.3 && t0 < U[i][1] + 0.3 && y1 > U[i][2] - 0.15 && y0 < U[i][3] + 0.15) return null;
      const sub = [];
      const B = FB[s];
      for (let i = 0; i < B.length; i++) { const q = B[i]; if (q[1] > t0 && q[0] < t1 && q[3] > y0 && q[2] < y1) sub.push(q); }
      const rows = flatRows(sub, t0, t1, y0, y1);
      if (!rows) return null;
      U.push([t0, t1, y0, y1]);
      return { s: s, t0: t0, t1: t1, y0: y0, y1: y1, rows: rows };
    };
    // the first flat place along face s from t = a toward t = c
    const scan = function (s, w, hh, yc, a, c) {
      const st = a < c ? 0.35 : -0.35;
      for (let t = a; st > 0 ? t <= c : t >= c; t += st) {
        for (const dy of [0, 0.3, -0.3]) { const r = tryAt(s, t, yc + dy, w, hh); if (r) return r; }
      }
      return null;
    };
    const cell = function (i) { const cx = i % 4, cy = (i / 4) | 0; return { u0: cx / 4, u1: (cx + 1) / 4, v0: 1 - (cy + 1) / 2, v1: 1 - cy / 2 }; };
    const put = function (list, r, uvr, lift) { if (r) { r.uv = uvr; r.lift = lift || 0; list.push(r); } return r; };
    const WHOLE = { u0: 0, u1: 1, v0: 0, v1: 1 };
    const boardsOn = function (s) {
      return (ud.hideBoardList || []).filter(function (q) { return q.s === s && q.k === 0; })
        .sort(function (p, q) { return Math.abs(p.t) - Math.abs(q.t); });
    };
    // ---- THE STREET FACE: the name across the boards nearest the door, a
    // handstyle on the boards beyond and one on the wall by the door
    const sb = boardsOn(ds);
    let named = 0;
    for (let i = 0; i < sb.length && named < 2; i++) {
      const q = sb[i];
      if (named === 1 && Math.sign(q.t) === Math.sign(picks.holder[0] ? (picks.holder[0].t0 + picks.holder[0].t1) / 2 : 0)) continue;
      const w = Math.min(q.w - 0.3, 2.6);                 // clear of the reveal's liners
      if (w < 1.0) continue;
      if (put(picks.holder, tryAt(ds, q.t, q.y, w, w / 2), WHOLE)) named++;
    }
    for (let i = 0; i < sb.length && picks.hand.length < 2; i++) {
      const q = sb[i], w = Math.min(q.w - 0.35, 1.05);
      if (w < 0.6) continue;
      put(picks.hand, tryAt(ds, q.t + (h(i, 1) - 0.5) * 0.3, q.y + (h(i, 2) - 0.5) * 0.2, w, w), cell((h(i, 3) * 7) | 0));
    }
    {
      const sg = h(4, 4) < 0.5 ? -1 : 1, span = F[ds].horiz ? b.w : b.d;
      put(picks.hand, scan(ds, 0.7, 0.7, 1.45, sg * (DOORW / 2 + 0.75), sg * (span / 2 - 0.8)), cell((h(5, 5) * 7) | 0)) ||
      put(picks.hand, scan(ds, 0.7, 0.7, 1.45, -sg * (DOORW / 2 + 0.75), -sg * (span / 2 - 0.8)), cell((h(6, 5) * 7) | 0));
    }
    // ---- THE SIDE WALLS: the name big on a blank stretch near the street
    // end, where the street sees it; a handstyle further along
    for (let k = 0; k < 4; k++) {
      if (k === ds || k === bs) continue;
      const f = F[k], span = f.horiz ? b.w : b.d;
      // which end of this face is the street's: toward the street door's face
      const frontSign = F[ds].out;                                    // +-1 along this face's t
      const a = frontSign * (span / 2 - 1.8), c = -frontSign * (span / 2 - 1.8);
      let r = null;
      for (const sz of [[2.8, 1.4], [2.2, 1.1], [1.6, 0.8]]) { r = scan(k, sz[0], sz[1], 1.75, a, c); if (r) break; }
      if (r) {
        put(picks.holder, r, WHOLE);
        // a crew that took the house left the old name on this wall, crossed out
        if (past) {
          let q = null;
          for (const sz of [[2.2, 1.1], [1.6, 0.8]]) { q = scan(k, sz[0], sz[1], 1.6, (r.t1 + r.t0) / 2 - frontSign * (sz[0] + 1.0), c); if (q) break; }
          if (q) { put(picks.past, q, WHOLE); picks.hand.push({ s: q.s, t0: q.t0, t1: q.t1, y0: q.y0, y1: q.y1, rows: q.rows, uv: cell(XCELL), lift: 0.004 }); }
        }
      }
      put(picks.hand, scan(k, 0.95, 0.95, 1.3, c, a), cell((h(k, 7) * 7) | 0));
    }
    // ---- THE BACK: the name beside the back door, where the crew comes and goes
    if (b.backDoor) {
      const t = b.backDoor.t, span = F[bs].horiz ? b.w : b.d;
      for (const sg of [1, -1]) {
        const r = scan(bs, 1.7, 0.85, 1.55, t + sg * (DOORW / 2 + 1.25), sg * (span / 2 - 1.0));
        if (r) { put(picks.holder, r, WHOLE); break; }
      }
      put(picks.hand, scan(bs, 0.8, 0.8, 1.3, t - (DOORW / 2 + 1.0), -(span / 2 - 1.0)) || scan(bs, 0.8, 0.8, 1.3, t + (DOORW / 2 + 1.0), span / 2 - 1.0), cell((h(9, 9) * 7) | 0));
    }
    // ---- the meshes: one per picture
    const out = [];
    const build = function (list, mat, name) {
      if (!list.length || !mat) return;
      const pos = [], nor = [], uv = [], idx = [];
      for (let i = 0; i < list.length; i++) {
        const q = list[i], f = F[q.s], R = q.uv;
        for (let j = 0; j < q.rows.length; j++) {
          const r = q.rows[j], n = f.out * (f.halfN + r[2] + 0.006 + (q.lift || 0)), base = pos.length / 3;
          const cs = [[q.t0, r[0]], [q.t1, r[0]], [q.t1, r[1]], [q.t0, r[1]]];
          for (let c = 0; c < 4; c++) {
            const t = cs[c][0], y = cs[c][1];
            if (f.horiz) { pos.push(t, y, n); nor.push(0, 0, f.out); } else { pos.push(n, y, t); nor.push(f.out, 0, 0); }
            let u = (t - q.t0) / (q.t1 - q.t0);
            if (f.s === 0 || f.s === 3) u = 1 - u;                  // reads left to right from outside
            const v = (y - q.y0) / (q.y1 - q.y0);
            uv.push(R.u0 + u * (R.u1 - R.u0), R.v0 + v * (R.v1 - R.v0));
          }
          idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uv), 2));
      geo.setIndex(idx);
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, mat);
      m.name = name; m.castShadow = false; m.receiveShadow = false;
      m.matrixAutoUpdate = false; m.updateMatrix();
      b.group.add(m);
      out.push(m);
    };
    const tex = function (g) { const id = tagTex(g); return id && CBZ.fitoutDecalTex ? CBZ.fitoutDecalTex(id) : null; };
    const th = tex(holder);
    if (th) build(picks.holder, paintMat("tag:" + (holder ? holder.id : "none"), th), "hideout:tags");
    if (past) { const tp = tex(past); if (tp) build(picks.past, paintMat("tag:" + past.id, tp), "hideout:tags-old"); }
    const ta = handAtlas();
    if (ta) build(picks.hand, paintMat("hand", ta), "hideout:handstyles");
    ud.hideTags = out;
    // where it went, for the tools (face, t0, t1, y0, y1 per piece)
    const where = function (L) { return L.map(function (q) { return [q.s, +q.t0.toFixed(2), +q.t1.toFixed(2), +q.y0.toFixed(2), +q.y1.toFixed(2)]; }); };
    ud.hidePaintAt = { holder: where(picks.holder), past: where(picks.past), hand: where(picks.hand) };
    return picks.holder.length + picks.hand.length + picks.past.length;
  }
  CBZ.hideoutPaintOutside = paintOutside;
  CBZ._hidePaintFns = { faceOf: faceOf, faceBoxes: faceBoxes, flatRows: flatRows, proudAt: proudAt };

  /* ========================================================================
     4. CATALOGUE VERBS — pieces an OWNER places (fitout.js interiorFurnish).
     The owned safe is a safe you look at, not a loot container: a container
     that pays cash nobody put in would turn the 2500 price tag into a faucet
     (buy, crack, move it a metre, crack it again).
     ======================================================================== */
  if (CBZ.fitoutDraw) {
    CBZ.fitoutDraw("safe", function (B, x, z, yaw) { floorSafe(B, x, z, yaw || 0); });
    CBZ.fitoutDraw("gunrack", function (B, x, z, yaw) { gunRack(B, x, z, yaw || 0); });
    CBZ.fitoutDraw("counttable", function (B, x, z, yaw) {
      const alongX = (Math.round((yaw || 0) / HP) & 1) === 0;
      const fx = Math.sin(yaw || 0), fz = Math.cos(yaw || 0);
      countTable(B, x, z, alongX, true, function (a, c) { return B.h(x + a, z + c, 0xe1); }, alongX ? fz : fx);
      // his chair on the forward side, facing back over the table
      foldChair(B, x + fx * 0.83, z + fz * 0.83, (yaw || 0) + PI, true);
    });
  }

  /* ========================================================================
     5. THE CREW — declared per held hideout, real members of the holder.
     ======================================================================== */
  const HIDE = { list: [], lots: null, declared: 0, open: false, acc: 0, wacc: 0 };
  const RANK_HP = { lookout: 110, runner: 120, soldier: 140 };

  function gangOf(id) { return (id != null && CBZ.cityGangById) ? CBZ.cityGangById(id) : null; }
  function held(rec, gid) {
    const lot = rec.lot, bd = lot && lot.building, st = bd && bd.stash;
    if (!st || gid == null || st.gang !== gid || lot.demolished) return false;
    if (lot._occupancy) return false;                 // the HQ: occupy.js garrisons it already
    if (bd.playerTurf) return false;                  // your crew's block: no rival sits in it
    if (bd.sealedT != null && RAIDS.clock < bd.sealedT) return false;   // taped by the police (THE POLICE RAID)
    const G = gangOf(gid);
    return !!(G && !G.isPlayer && !G.absorbed && G.id !== "player");
  }

  function index(A) {
    const lots = (A && A.abandonedLots) || (CBZ.city && CBZ.city.arena && CBZ.city.arena.abandonedLots) || null;
    HIDE.list = []; HIDE.lots = lots; HIDE.declared = 0;
    if (CBZ.cityStaffVenue) { CBZ.cityStaffVenue("hideouts", { stations: 0, note: "gang hideouts" }); HIDE.open = true; }
    // the trap house's shopfront is boarded too (its plan: section 6)
    const shops = (A && A.shopLots) || [];
    for (let i = 0; i < shops.length; i++) {
      const sb = shops[i] && shops[i].building;
      if (sb && sb._trapPlan && !shops[i].demolished) { try { boardUp(sb, { groundOnly: true }); } catch (e) {} }
    }
    if (!lots) return;
    for (let i = 0; i < lots.length; i++) {
      const lot = lots[i], b = lot && lot.building;
      if (!b || b.w == null || b.d == null || b.park || lot.demolished) continue;
      const n = floorsOf(b);
      // THE STAIRS, before anything is planned: the core is carved out of
      // every floor it rises through, and every plan below (and the fit-out
      // that draws the same plans later) furnishes round it.
      stairsFor(lot, b, n);
      try { boardUp(b); } catch (e) { if (window.console) console.warn("[hideout boards]", e); }
      try { paintOutside(lot, b); } catch (e) { if (window.console) console.warn("[hideout paint]", e); }
      const r0 = roomOf(b, 0);
      if (!r0) continue;
      const g = planOf(b, r0, 0, n);
      if (!g || !g.post.table || !g.post.counter) continue;
      // the gang's stash point moves onto the count table the fit-out stands,
      // and the table's own take (interior_programs.js "countroom") is the one
      // verb for it: interact.js's bare stash grab stands down for this lot
      if (b.stash) { b.stash.x = (b.ox || 0) + g.post.table.x; b.stash.z = (b.oz || 0) + g.post.table.z; b.stash.countRoom = true; }
      let cook = null, cookK = -1;
      for (let k = 1; k < n; k++) {
        if (floorKind(b, k, n) !== "kitchen") continue;
        const rk = roomOf(b, k);
        if (!rk) continue;
        const pk = planOf(b, rk, k, n);
        cook = (pk && pk.post.cook) || null; cookK = k;
        break;
      }
      HIDE.list.push({ lot: lot, i: i, b: b, g: g, cook: cook, cookK: cookK, decl: Object.create(null),
                       looted: !!(b.stash && b.stash.looted), awake: false, holder: b.gang != null ? b.gang : null });
    }
  }
  if (CBZ.addLandmass) CBZ.addLandmass(function (city) { index(city || (CBZ.city && CBZ.city.arena)); }, 90.6);

  // A walk-up of two or more floors gets a real stair core (the switchback
  // rig elevators.js builds for occupied buildings: treads, handrails, a
  // landing per half-storey, ramp platforms you and the AI walk on, the slabs
  // carved where it rises). It stands in a back corner; with the street door
  // on a side wall it takes the corner away from the count room's wall.
  function stairsFor(lot, b, n) {
    if (n < 2 || !CBZ.cityStairCore) return null;
    let core = coreOf(b);
    if (!core) {
      const d = doorOf(b);
      const side = Math.abs(d.nx) > 0.5 ? (d.nx > 0 ? -1 : 1) : (hsh(b, 0, 4, 9, 0x5c) < 0.5 ? -1 : 1);
      try { core = CBZ.cityStairCore(lot, { side: side }); } catch (e) { core = null; }
    }
    if (core) {
      b._stairCore = core;
      if (b.group) b.group.userData.stairCore = core;
    }
    return core;
  }

  function jobsFor(rec, gid) {
    const b = rec.b, q = rec.g.post, ox = b.ox || 0, oz = b.oz || 0, fy0 = fyOf(b, 0);
    const out = [];
    const job = function (role, rank, weapon, s) {
      out.push({ role: role, rank: rank, weapon: weapon, x: ox + s.x, z: oz + s.z, face: s.face,
        seat: [ox + s.x, fy0, oz + s.z, s.face, s.seat, s.cushion] });
    };
    if (q.lookout) job("lookout", "lookout", "Pistol", q.lookout);
    job("counter", "soldier", "Pistol", q.counter);
    if (q.sofa && hsh(b, 0, 7, 7, 0x5a) > 0.3) job("sofa", "runner", hsh(b, 0, 8, 8, 0x5b) < 0.35 ? "SMG" : "Pistol", q.sofa);
    if (rec.cook) out.push({ role: "cook", rank: "soldier", weapon: "Pistol",
      x: ox + rec.cook.x, z: oz + rec.cook.z, face: rec.cook.face, floorY: topOf(b, rec.cookK) + 0.05 });
    return out;
  }

  function declare(rec, gid) {
    if (!CBZ.cityStaffPost) return 0;
    const G = gangOf(gid);
    if (!G) return 0;
    const jobs = jobsFor(rec, gid);
    const posts = [];
    for (let j = 0; j < jobs.length; j++) {
      const J = jobs[j];
      const hp = RANK_HP[J.rank] || 120;
      const opts = { kind: "gang", gang: gid, faction: gid, outfit: G.color, armed: true, weapon: J.weapon,
                     hp: hp, aggr: 0.82, wealth: 0.4 };
      if (J.floorY != null) opts.floorY = J.floorY;
      const seatArgs = J.seat;
      const seatFn = seatArgs ? function () { return seatAt(seatArgs[0], seatArgs[1], seatArgs[2], seatArgs[3], seatArgs[4], seatArgs[5], rec.lot); } : null;
      const p = CBZ.cityStaffPost({
        venue: "hideouts", id: "hide:" + rec.i + ":" + gid + ":" + J.role,
        x: J.x, z: J.z, face: J.face,
        job: "gang " + J.rank, archetype: "gangster", opts: opts,
        seat: seatFn,
        alive: function () { return held(rec, gid); },
        after: function (ped) {
          ped.kind = "gang"; ped.gang = gid; ped.faction = gid;
          ped.rank = J.rank; ped.ammo = J.weapon === "SMG" ? 40 : 30;
          ped.hp = hp; ped.maxHp = hp;
          // garrison: the war director and the roster review leave a posted
          // body at its post (gangs.js skips _occupyGarrison)
          ped._occupyGarrison = true;
          ped._hideout = rec;
          ped._occupyPost = { x: J.x, z: J.z, face: J.face };
          ped._hideJob = J; ped._hideSeat = seatFn;     // where he goes back to (see THE WAY BACK)
          const GG = gangOf(gid);
          if (GG && GG.members && GG.members.indexOf(ped) < 0) GG.members.push(ped);
          if (CBZ.cityMemberStats) { try { CBZ.cityMemberStats(ped); } catch (e) {} }
          // a house that is already up does not sit back down for a new body
          if (rec.awake && rec.threat) wake(ped, rec.threat);
        },
        release: function (ped) {
          const GG = gangOf(gid);
          if (GG && GG.members) { const i = GG.members.indexOf(ped); if (i >= 0) GG.members.splice(i, 1); }
          return false;
        },
        near: 95, far: 140,
      });
      if (p) posts.push(p);
    }
    rec.decl[gid] = posts;
    HIDE.declared += posts.length;
    if (CBZ.cityStaffStations) CBZ.cityStaffStations("hideouts", HIDE.declared);
    return posts.length;
  }

  // the same field trio occupy.js's wake() and lootConsequence write
  function wake(p, threat) {
    if (!p || p.dead) return;
    notePost(p);                                       // before the chair is left
    stopHoming(p);
    if ((p._propSeat || p.state === "sit") && CBZ.propStand) { try { CBZ.propStand(p, { instant: true }); } catch (e) {} }
    p._deskAnchor = null;
    p.mem = threat; p.alarmed = Math.max(p.alarmed || 0, 4);
    if (p.staffPost) { p._occupyPost = p._occupyPost || { x: p.staffPost.x, z: p.staffPost.z, face: p.staffPost.face }; p.staffPost = null; }
    if (p._occupyPost) { p.guard = { x: p._occupyPost.x, z: p._occupyPost.z }; p.homeGuard = p.guard; }
    if (threat) { p.rage = threat; p.state = "fight"; }
  }

  function bodiesOf(rec) {
    const out = [];
    for (const gid in rec.decl) {
      const L = rec.decl[gid];
      for (let i = 0; i < L.length; i++) { const p = L[i].ped; if (p && !p.dead) out.push(p); }
    }
    return out;
  }

  /* ---- THE WAY BACK ------------------------------------------------------
     A house that got up for a robbery sits back down once it is over. Each
     body's post (the chair, the sofa seat, the cook's spot at the burners,
     its facing and its floor) is noted the moment it is woken. When the threat
     is gone (the robber dead, or out of the building and nobody on him for a
     while, longer while he is still wanted) every body walks home through the
     shared move-order seam (peds.js move() -> CBZ.moves): round the count-room
     partition by its doorway, up or down the stair core by its flights, then
     back into the chair (propSit walks the last step in) or back onto the
     post. If the house wakes again on the way, the walk is dropped and the
     fight brain has him. */
  const HOMING = [];
  function floorAt(b, y) {
    const n = floorsOf(b);
    let k = 0;
    for (let i = 1; i < n; i++) if (y >= topOf(b, i) - 0.6) k = i;
    return k;
  }
  function notePost(p) {
    if (!p || p._hideHome || !p._hideJob || !p._hideout) return;
    const J = p._hideJob, b = p._hideout.b;
    const up = J.floorY != null && J.floorY > 0.2;
    p._hideHome = {
      x: J.x, z: J.z, face: J.face,
      y: up ? J.floorY : 0, k: up ? floorAt(b, J.floorY) : 0,
      seat: p._hideSeat || null,
      pose: (p.char && p.char.pose) || null,
    };
  }
  function homeOrder(p, x, z, stop, leg) {
    let o = p.moveOrder;
    if (!o || !o._hide) o = p.moveOrder = { _hide: true, x: 0, z: 0, speed: 0, stop: 0.3, face: null, strafe: false, vffX: 0, vffZ: 0, leg: false, t: 0 };
    o.x = x; o.z = z; o.speed = p.baseSpeed || 1.5; o.stop = stop; o.leg = !!leg; o.t = CBZ.now || 0;
    if (p.state !== "walk") p.state = "walk";
    p.pause = 0;
  }
  function stopHoming(p) {
    if (!p) return;
    if (p.moveOrder && p.moveOrder._hide) p.moveOrder = null;
    for (let i = HOMING.length - 1; i >= 0; i--) if (HOMING[i].p === p) HOMING.splice(i, 1);
  }
  // the walk home, as world waypoints: the stair core's flights when he is on
  // another floor, the count-room doorway when the partition is between him
  // and his post, then the post itself
  function routeHome(rec, p) {
    const b = rec.b, H = p._hideHome, ox = b.ox || 0, oz = b.oz || 0;
    const pts = [];
    const kNow = floorAt(b, p.pos.y || 0), core = coreOf(b);
    if (kNow !== H.k) {
      // THE ONE STAIR GRAPH (systems/stairs.js): every flight is a link, so
      // the way between his floor and his post's is whatever stairs the
      // building really has. The core's own walk is the fallback for a core
      // that predates the links.
      let r = null;
      if (CBZ.stairs && CBZ.stairs.route) {
        try {
          r = CBZ.stairs.route({ x: p.pos.x, y: p.pos.y || 0, z: p.pos.z },
            { x: H.x, y: H.y > 0.2 ? H.y : 0, z: H.z });
        } catch (e) { r = null; }
      }
      if (r && r.length) {
        // its last point is the post itself, which the walk below appends
        for (let i = 0; i < r.length - 1; i++) pts.push({ x: r[i].x, z: r[i].z, stair: true });
      } else if (core && core.route) {
        const c = core.route(kNow, H.k);
        for (let i = 0; i < c.length; i++) pts.push({ x: c[i].x, z: c[i].z, stair: true });
      }
    }
    // then through the doorways of his own floor, room to room
    const rk = roomOf(b, H.k), pk = rk ? planOf(b, rk, H.k, floorsOf(b)) : null;
    if (pk) {
      const from = pts.length ? pts[pts.length - 1] : p.pos;
      const via = doorRoute(pk, from.x - ox, from.z - oz, H.x - ox, H.z - oz);
      for (let i = 0; i < via.length; i++) pts.push({ x: ox + via[i].x, z: oz + via[i].z });
    }
    pts.push({ x: H.x, z: H.z });
    return pts;
  }
  // THE WAY THROUGH A FLOOR: from one point of a plan to another by its
  // doorways (and the open junction of the two halls). Building-local points
  // either side of every doorway crossed; empty when both are in one room.
  function portalsOf(P) {
    if (P.portals) return P.portals;
    const out = [], F = P.F;
    const link = function (u0, v0, u1, v1) {
      const a = roomAt(P, u0, v0), c = roomAt(P, u1, v1);
      if (a && c && a !== c) out.push({ a: a.id, b: c.id, pa: F.pt(u0, v0), pb: F.pt(u1, v1) });
    };
    for (let i = 0; i < P.walls.length; i++) {
      const w = P.walls[i];
      for (let j = 0; j < w.gaps.length; j++) {
        const c = w.gaps[j].c;
        if (w.along === "u") link(c, w.at - 0.8, c, w.at + 0.8); else link(w.at - 0.8, c, w.at + 0.8, c);
      }
    }
    if (P.room.hall && P.room.cross) link(P.room.hall.cu1 - 0.8, 0, P.room.hall.cu1 + 0.8, 0);
    P.portals = out;
    return out;
  }
  function doorRoute(P, x0, z0, x1, z1) {
    const F = P.F, a = F.uv(x0, z0), c = F.uv(x1, z1);
    const ra = roomAt(P, clamp(a.u, 0.05, F.U - 0.05), clamp(a.v, F.VL + 0.05, F.VR - 0.05));
    const rb = roomAt(P, clamp(c.u, 0.05, F.U - 0.05), clamp(c.v, F.VL + 0.05, F.VR - 0.05));
    if (!ra || !rb || ra === rb) return [];
    const ports = portalsOf(P), prev = Object.create(null), q = [ra.id];
    prev[ra.id] = { from: null };
    while (q.length && !prev[rb.id]) {
      const id = q.shift();
      for (let i = 0; i < ports.length; i++) {
        const pt = ports[i];
        const to = pt.a === id ? pt.b : (pt.b === id ? pt.a : null);
        if (to == null || prev[to]) continue;
        prev[to] = { from: id, near: pt.a === id ? pt.pa : pt.pb, far: pt.a === id ? pt.pb : pt.pa };
        q.push(to);
      }
    }
    if (!prev[rb.id]) return [];
    const out = [];
    for (let id = rb.id; prev[id] && prev[id].from != null; id = prev[id].from) out.unshift(prev[id].near, prev[id].far);
    return out;
  }

  function sendHome(rec, p) {
    if (!p || p.dead || !p.pos || p.controlled || p.companion || p.recruited || p.restraint || p.driving || p.inCar) return;
    notePost(p);
    const H = p._hideHome;
    if (!H) return;
    p.rage = null; p.mem = null; p.alarmed = 0; p._combatFace = null;
    if (p.state === "fight" || p.state === "confront") p.state = "walk";
    // the loiter anchor is the post (should the order lapse, he idles THERE)
    p.guard = { x: H.x, z: H.z }; p.homeGuard = p.guard;
    stopHoming(p);
    const pts = routeHome(rec, p);
    // a body held at storey height by occupy.js's floor lift is let go for a
    // climb, so the flights' ramps carry his feet
    if (pts.length && pts[0].stair && p._occupyY > 0.2 && CBZ.cityFloorPed) CBZ.cityFloorPed(p, 0);
    HOMING.push({ p: p, rec: rec, pts: pts, i: 0, t: 0 });
  }
  function settleHome(h, snap) {
    const p = h.p, H = p._hideHome;
    stopHoming(p);
    if (!H || p.dead) return;
    if (snap) {
      p.pos.x = H.x; p.pos.z = H.z;
      if (p.target && p.target.set) p.target.set(H.x, 0, H.z);
      if (!(H.y > 0.2)) p.pos.y = fyOf(h.rec.b, 0) - 0.06;
      if (CBZ.moves && CBZ.moves.reset && CBZ.moves.motor) CBZ.moves.reset(CBZ.moves.motor(p), p.pos);
    }
    if (H.y > 0.2 && CBZ.cityFloorPed) CBZ.cityFloorPed(p, H.y);
    p.guard = null; p.homeGuard = null; p.path = null; p.finalGoal = null;
    let seated = false;
    if (H.seat && CBZ.propSit) {
      let s = null;
      try { s = H.seat(); } catch (e) { s = null; }
      if (s) { try { seated = !!CBZ.propSit(p, s, snap ? { instant: true } : null); } catch (e) { seated = false; } }
    }
    if (!seated) {
      // back on the post: peds.js's posted brain roots him, facing his way
      p.staffPost = { x: H.x, z: H.z, face: H.face };
      p.state = "idle"; p.speed = 0;
      if (H.pose && CBZ.setCharPose && p.char) { try { CBZ.setCharPose(p.char, H.pose); } catch (e) {} }
    }
  }
  function driveHoming(dt, P) {
    for (let i = HOMING.length - 1; i >= 0; i--) {
      const h = HOMING[i], p = h.p;
      if (!p || p.dead || !p.pos || (CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0)) { HOMING.splice(i, 1); continue; }
      // woken again, cuffed, held up, knocked down, taken over: not ours
      if (p.rage || p.state === "fight" || p.surrender || p.surrenderT > 0 || (p.ko | 0) > 0
          || p.controlled || p.restraint || p.driving || p.inCar) {
        if (p.moveOrder && p.moveOrder._hide) p.moveOrder = null;
        HOMING.splice(i, 1);
        continue;
      }
      h.t += dt;
      const q = h.pts[h.i], last = h.i === h.pts.length - 1;
      const dx = q.x - p.pos.x, dz = q.z - p.pos.z;
      // a chair is walked up to, not into: propSit takes the last step
      const rad = last ? (p._hideHome && p._hideHome.seat ? 1.0 : 0.5) : 0.65;
      if (dx * dx + dz * dz < rad * rad) {
        h.i++;
        if (h.i >= h.pts.length) settleHome(h, false);
        continue;
      }
      // nobody walks forever: out of your sight a stuck or overlong walk is
      // finished for him, in view he keeps trying a good while longer
      const pdx = p.pos.x - P.pos.x, pdz = p.pos.z - P.pos.z, far = pdx * pdx + pdz * pdz > 35 * 35;
      const stuck = !!(p._mv && p._mv.stuckN > 5);
      if ((far && (h.t > 30 || stuck)) || h.t > 120) { settleHome(h, true); continue; }
      homeOrder(p, q.x, q.z, last ? (rad > 0.6 ? 0.8 : 0.3) : 0.2, !last);
    }
  }
  // is whatever woke the house still a threat to it
  function isPlayerish(T, P) { return !!T && (T === P || T === (CBZ.city && CBZ.city.playerActor) || T.isPlayer); }
  function threatNear(rec, T, P) {
    if (!T) return false;
    const isP = isPlayerish(T, P);
    if (isP ? P.dead : T.dead) return false;
    const tp = isP ? P.pos : T.pos;
    if (!tp) return false;
    const lot = rec.lot, b = rec.b;
    const hw = (b.w || 20) / 2 + 12, hd = (b.d || 20) / 2 + 12;
    if (Math.abs(tp.x - lot.cx) < hw && Math.abs(tp.z - lot.cz) < hd) return true;
    // outside, but somebody is still on him close up
    const bodies = bodiesOf(rec);
    for (let j = 0; j < bodies.length; j++) {
      const q = bodies[j];
      if (!q.rage || !q.pos) continue;
      const dx = q.pos.x - tp.x, dz = q.pos.z - tp.z;
      if (dx * dx + dz * dz < 22 * 22) return true;
    }
    return false;
  }
  function standDown(rec) {
    rec.awake = false; rec.threat = null; rec.calmT = 0;
    const bodies = bodiesOf(rec);
    for (let j = 0; j < bodies.length; j++) sendHome(rec, bodies[j]);
  }

  CBZ.onUpdate && CBZ.onUpdate(41.9, function (dt) {
    const game = CBZ.game;
    if (!game || game.mode !== "city") return;
    const A = CBZ.city && CBZ.city.arena;
    if (A && A.abandonedLots && A.abandonedLots !== HIDE.lots) index(A);
    if (!HIDE.list.length) return;
    const P = CBZ.player;
    if (!P || !P.pos) return;
    const px = P.pos.x, pz = P.pos.z;
    const threat0 = (CBZ.city && CBZ.city.playerActor) || P;
    if (HOMING.length) driveHoming(dt || 0, P);
    tickRaids(dt || 0);

    // ---- the house wakes together (2 Hz, only hideouts you are close to)
    HIDE.wacc += dt || 0;
    if (HIDE.wacc >= 0.5) {
      HIDE.wacc = 0;
      for (let i = 0; i < HIDE.list.length; i++) {
        const rec = HIDE.list[i], lot = rec.lot;
        // A HOUSE THAT CHANGED HANDS (gangs.js captureLot, a takeover, the
        // ledger restoring a saved board): the new holder's name goes up
        // outside over the old one's places, the old name is crossed out, and
        // the rooms are drawn again with the new crew's mark on the wall
        const hold = lot.building && lot.building.gang != null ? lot.building.gang : null;
        if (hold !== rec.holder) {
          const ud = rec.b.group && rec.b.group.userData;
          if (ud && rec.holder != null) { ud.hidePast = ud.hidePast || []; if (ud.hidePast[ud.hidePast.length - 1] !== rec.holder) ud.hidePast.push(rec.holder); }
          rec.holder = hold;
          try { paintOutside(lot, rec.b); } catch (e) { if (window.console) console.warn("[hideout paint]", e); }
          if (CBZ.fitoutRebuild && !lot.demolished) CBZ.fitoutRebuild(lot.building);
        }
        const dx = lot.cx - px, dz = lot.cz - pz, d2 = dx * dx + dz * dz;
        const st = lot.building && lot.building.stash;
        // THE AFTERMATH: a turf war at a house you are near enough to see
        // draws the police after it (one raid at a time, a long cool-down)
        if (d2 < 200 * 200) {
          if (warAtLot(lot)) rec.warSeenT = RAIDS.clock;
          else if (rec.warSeenT != null && RAIDS.clock - rec.warSeenT < 20 && RAIDS.coolT <= 0 && !RAIDS.list.length) {
            rec.warSeenT = null;
            if (startRaid(lot, "war")) RAIDS.coolT = RAID_COOL;
          }
        }
        // walked well away: whatever was up is over, they go back to work
        // (not while the police are in the house: that is still going on)
        if (d2 > 60 * 60) {
          if (st) rec.looted = !!st.looted;
          let raided = false;
          for (let k = 0; k < RAIDS.list.length; k++) if (RAIDS.list[k].lot === lot) raided = true;
          if (rec.awake && !raided) standDown(rec);
          continue;
        }
        const bodies = bodiesOf(rec);
        let trig = null;
        if (st && st.looted && !rec.looted) {
          rec.looted = true;
          // the stacks leave the table the moment the count is gone
          if (CBZ.fitoutRebuild) CBZ.fitoutRebuild(lot.building, 0);
          if (d2 < 30 * 30) trig = threat0;
        } else if (st && !st.looted && rec.looted) {
          // restocked: the count is back on the table (and takeable again)
          rec.looted = false;
          if (CBZ.fitoutRebuild) CBZ.fitoutRebuild(lot.building, 0);
        }
        if (!rec.awake) {
          for (let j = 0; j < bodies.length && !trig; j++) {
            const p = bodies[j];
            if (p.rage || p.state === "fight" || (p.alarmed > 0 && p.mem)) trig = p.rage || p.mem || threat0;
          }
        } else if (!trig) {
          // up already: one that is newly on somebody else re-aims the house
          for (let j = 0; j < bodies.length && !trig; j++) {
            const p = bodies[j];
            if (p.rage && p.rage !== rec.threat && !(isPlayerish(p.rage, P) && isPlayerish(rec.threat, P))
                && threatNear(rec, p.rage, P)) trig = p.rage;
          }
        }
        if (trig) {
          rec.awake = true; rec.threat = trig; rec.calmT = 0;
          for (let j = 0; j < bodies.length; j++) {
            const p = bodies[j];
            if (p.rage && p.state === "fight") { notePost(p); stopHoming(p); continue; }
            wake(p, trig);
          }
          continue;
        }
        if (!rec.awake) continue;
        // ---- the threat passing: out of the building and nobody on him for a
        // while (twice as long while the robber is still wanted), or dead
        const T = rec.threat, TP = isPlayerish(T, P);
        const tDead = !T || (TP ? !!P.dead : !!T.dead);
        if (tDead || !threatNear(rec, T, P)) rec.calmT = (rec.calmT || 0) + 0.5; else rec.calmT = 0;
        const hot = !tDead && TP && ((game.wanted | 0) > 0);
        if (rec.calmT >= (tDead ? 4 : hot ? 24 : 12)) standDown(rec);
      }
    }

    // ---- declare the holder's crew in hideouts you are approaching (1 Hz)
    HIDE.acc += dt || 0;
    if (HIDE.acc < 1.0) return;
    HIDE.acc = 0;
    // a citystaff reset wiped every post: forget what we declared
    if (HIDE.declared && CBZ.cityStaffPosts) {
      const all = CBZ.cityStaffPosts();
      let any = false;
      for (let i = 0; i < all.length && !any; i++) if (all[i].venue === "hideouts") any = true;
      if (!any) {
        HIDE.declared = 0;
        for (let i = 0; i < HIDE.list.length; i++) HIDE.list[i].decl = Object.create(null);
      }
    }
    for (let i = 0; i < HIDE.list.length; i++) {
      const rec = HIDE.list[i], lot = rec.lot;
      const dx = lot.cx - px, dz = lot.cz - pz;
      if (dx * dx + dz * dz > 160 * 160) continue;
      const st = lot.building && lot.building.stash;
      const gid = st && st.gang;
      if (gid == null || rec.decl[gid] || !held(rec, gid)) continue;
      declare(rec, gid);
    }
  });

  /* ========================================================================
     8. THE POLICE RAID.
     The department hits a gang's house. Every man in it goes on the law's
     books (city/law.js radio + police.js's offender registry: a warrant), so
     the force's own brain hunts them; an entry team of SWAT stacks either
     side of the street door and two more officers take the back door; the
     house wakes to them (the HQ garrison's alarm, city/occupy.js; a declared
     crew's own wake). It ends when the ground floor is clear: the count is
     seized, both doors are taped and the house stands sealed a while, nobody
     posted in it. Or the team is down, or the commander calls it off.
     It comes after a turf war at a house you are near enough to see (THE
     AFTERMATH, in the crew's 2 Hz beat), or on CBZ.cityPoliceRaid(lot).
     ======================================================================== */
  const RAIDS = { list: [], clock: 0, coolT: 0, sealed: [], last: null, tex: null, mat: null };
  const RAID_SEAL = 240, RAID_MAX = 150, RAID_COOL = 360;
  function recOf(lot) { for (let i = 0; i < HIDE.list.length; i++) if (HIDE.list[i].lot === lot) return HIDE.list[i]; return null; }
  // everyone in the house who would fight for it: the HQ's garrison (not the
  // boss's family) and a declared crew
  function houseMen(lot) {
    const out = [], occ = lot && lot._occupancy;
    if (occ) for (let i = 0; i < occ.peds.length; i++) {
      const p = occ.peds[i];
      if (p && !p.dead && !p.isFamily && !p._occupyNoFight) out.push(p);
    }
    const rec = recOf(lot);
    if (rec) { const B = bodiesOf(rec); for (let i = 0; i < B.length; i++) if (out.indexOf(B[i]) < 0) out.push(B[i]); }
    return out;
  }
  // the ones still standing on the ground floor (the floor the team takes)
  function groundMen(lot, b) {
    const y0 = (b.group && b.group.position ? b.group.position.y : 0) || 0;
    return houseMen(lot).filter(function (p) {
      return p.pos && !p.restraint && !p.surrender && (p.ko | 0) <= 0 && (p.pos.y || 0) - y0 < 2.4 &&
        Math.abs(p.pos.x - b.ox) < b.w / 2 + 2 && Math.abs(p.pos.z - b.oz) < b.d / 2 + 2;
    });
  }
  function warrant(p) {
    if (!p || p.dead) return;
    if (CBZ.cityNpcOffense && (p.npcWanted | 0) < 2) CBZ.cityNpcOffense(p, 70, "warrant");
    if (CBZ.cityLaw && CBZ.cityLaw.radio) CBZ.cityLaw.radio(p);
  }
  function raidNote(lot, text, secs) {
    const P = CBZ.player;
    if (P && P.pos && Math.hypot(P.pos.x - lot.cx, P.pos.z - lot.cz) < 220 && CBZ.city && CBZ.city.note) CBZ.city.note(text, secs || 2.6);
  }
  function startRaid(lot, why) {
    if (!lot || !lot.building || lot.demolished || !CBZ.citySpawnCop) return null;
    const b = lot.building, d = b.door;
    if (!d || d.nx == null) return null;
    for (let i = 0; i < RAIDS.list.length; i++) if (RAIDS.list[i].lot === lot) return null;
    if (b.sealedT != null && RAIDS.clock < b.sealedT) return null;
    const men = houseMen(lot);
    if (!men.length) return null;
    const gy = (b.group && b.group.position ? b.group.position.y : 0) || 0;
    const team = [];
    const spawn = function (x, z, back) {
      const c = CBZ.citySpawnCop(x, z, true);
      if (!c) return;
      if (c.pos && c.pos.set) c.pos.set(x, gy, z);                // where we put him, not +-2.5 m off it
      c._raid = lot; c._raidBack = !!back; c.state = "fight"; c.pause = 0; c.retarget = 0;
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(c);
      team.push(c);
    };
    // the entry team: two either side of the street door, 6 and 8 m out
    const nx = d.nx, nz = d.nz, tx = -nz, tz = nx;
    const ex = d.x - nx * 7.4, ez = d.z - nz * 7.4;                  // b.door is 1.6 m in from the wall
    for (let i = 0; i < 4; i++) {
      const s = (i & 1) ? 1 : -1, back = (i >> 1) * 1.8;
      spawn(ex + tx * s * 2.0 - nx * back, ez + tz * s * 2.0 - nz * back, false);
    }
    // two on the back door, in the yard behind it
    const bd = b.backDoor;
    if (bd) {
      const bx = b.ox + bd.x - bd.nx * 2.6, bz = b.oz + bd.z - bd.nz * 2.6, btx = -bd.nz, btz = bd.nx;
      for (const s of [-1, 1]) spawn(bx + btx * s * 1.7, bz + btz * s * 1.7, true);
    }
    if (!team.length) return null;
    for (let i = 0; i < men.length; i++) warrant(men[i]);
    // the house hears the door go in
    if (lot._occupancy && CBZ.cityOccupyAlarm) CBZ.cityOccupyAlarm(lot, team[0], 0, { secs: 45 });
    const rec = recOf(lot);
    if (rec) { rec.awake = true; rec.threat = team[0]; const B = bodiesOf(rec); for (let i = 0; i < B.length; i++) wake(B[i], team[0]); }
    const G = gangOf(b.gang);
    const R = { lot: lot, b: b, team: team, t: 0, beat: 0, why: why || "", men: men.length, end: null };
    RAIDS.list.push(R);
    raidNote(lot, "POLICE RAID: SWAT is hitting the " + (G ? G.name : "gang") + " house.", 3.0);
    return R;
  }
  function finishRaid(R, how) {
    const lot = R.lot, b = R.b, st = b.stash;
    R.end = how;
    if (how === "won") {
      // the count is evidence now, the house is the department's for a while
      if (st && !st.looted) { st.looted = true; st.seized = true; }
      // (the house's own watch must not read the empty table as a robbery by
      // whoever is standing near: the police took it, and the table is cleared)
      const rec = recOf(lot);
      if (rec && st) { rec.looted = true; if (CBZ.fitoutRebuild) CBZ.fitoutRebuild(b, 0); }
      b.sealedT = RAIDS.clock + RAID_SEAL;
      if (RAIDS.sealed.indexOf(b) < 0) RAIDS.sealed.push(b);
      try { tapeDoors(b, true); } catch (e) {}
      raidNote(lot, "The police took the house: the count is seized, the doors are taped.", 3.0);
    } else if (how === "lost") raidNote(lot, "The raid was beaten back.", 2.6);
    else raidNote(lot, "The police pulled back from the house.", 2.4);
    for (let i = 0; i < R.team.length; i++) { const c = R.team[i]; if (c) c._raid = null; }
    RAIDS.last = { at: [Math.round(lot.cx), Math.round(lot.cz)], end: how, t: Math.round(R.t), men: R.men, left: groundMen(lot, b).length,
      team: R.team.length, teamLeft: R.team.filter(function (c) { return c && !c.dead; }).length };
  }
  function tickRaids(dt) {
    RAIDS.clock += dt;
    if (RAIDS.coolT > 0) RAIDS.coolT -= dt;
    for (let i = RAIDS.list.length - 1; i >= 0; i--) {
      const R = RAIDS.list[i];
      R.t += dt; R.beat -= dt;
      if (R.beat > 0) continue;
      R.beat = 1.0;
      // the books are read again every beat (a warrant does not lapse mid-raid)
      const all = houseMen(R.lot);
      for (let k = 0; k < all.length; k++) warrant(all[k]);
      const left = groundMen(R.lot, R.b).length;
      const team = R.team.filter(function (c) { return c && !c.dead; }).length;
      let how = null;
      if (!left) how = "won";
      else if (!team) how = "lost";
      else if (R.t > RAID_MAX) how = "off";
      if (how) { finishRaid(R, how); RAIDS.list.splice(i, 1); }
    }
    // a seal runs out: the tape comes down, the crew may come back
    for (let i = RAIDS.sealed.length - 1; i >= 0; i--) {
      const b = RAIDS.sealed[i];
      if (RAIDS.clock < b.sealedT) continue;
      RAIDS.sealed.splice(i, 1);
      b.sealedT = null;
      try { tapeDoors(b, false); } catch (e) {}
    }
  }
  function warAtLot(lot) {
    const G = CBZ.cityGangs || [];
    for (let i = 0; i < G.length; i++) if (G[i]._raidTarget === lot && G[i].warRemain > 0) return true;
    return false;
  }
  // POLICE LINE across both doors: two bands of tape crossed over each one
  function tapeTex() {
    if (RAIDS.tex || typeof document === "undefined" || !window.THREE) return RAIDS.tex;
    const c = document.createElement("canvas");
    c.width = 512; c.height = 64;
    const x = c.getContext("2d");
    x.fillStyle = "#f1c40f"; x.fillRect(0, 0, 512, 64);
    x.fillStyle = "#141414"; x.fillRect(0, 0, 512, 5); x.fillRect(0, 59, 512, 5);
    x.font = "900 34px 'Arial Black', Impact, sans-serif"; x.textBaseline = "middle";
    x.fillText("POLICE LINE  DO NOT CROSS", 14, 33);
    const t = new window.THREE.CanvasTexture(c);
    t.colorSpace = window.THREE.SRGBColorSpace;
    t.wrapS = window.THREE.RepeatWrapping;
    RAIDS.tex = t;
    return t;
  }
  function tapeDoors(b, on) {
    const THREE = window.THREE;
    if (!THREE || !b || !b.group) return;
    const ud = b.group.userData;
    if (ud.hideTape) { if (ud.hideTape.parent) ud.hideTape.parent.remove(ud.hideTape); ud.hideTape.geometry.dispose(); ud.hideTape = null; }
    if (!on) return;
    const tex = tapeTex();
    if (!tex) return;
    if (!RAIDS.mat) { RAIDS.mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }); RAIDS.mat.name = "hideout:tape"; RAIDS.mat._shared = true; }
    const pos = [], nor = [], uv = [], idx = [];
    const doors = [doorOf(b)];
    if (b.backDoor) doors.push(b.backDoor);
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i], ox = -d.nx, oz = -d.nz, tx = -d.nz, tz = d.nx;    // out of the wall, along it
      const cx = d.x + ox * 0.16, cz = d.z + oz * 0.16;
      const bands = [[-0.95, 0.55, 0.95, 1.75], [-0.95, 1.8, 0.95, 0.62], [-1.0, 1.15, 1.0, 1.22]];
      for (let k = 0; k < bands.length; k++) {
        const q = bands[k], dl = q[2] - q[0], dy = q[3] - q[1], L = Math.hypot(dl, dy), W = 0.075;
        const px = -dy / L * W / 2, py = dl / L * W / 2;                    // across the band, in the wall's plane
        const base = pos.length / 3, sag = k * 0.004;
        const P = [[q[0] - px, q[1] - py], [q[2] - px, q[3] - py], [q[2] + px, q[3] + py], [q[0] + px, q[1] + py]];
        for (let c = 0; c < 4; c++) {
          pos.push(cx + tx * P[c][0] + ox * sag, 0.14 + P[c][1], cz + tz * P[c][0] + oz * sag);
          nor.push(ox, 0, oz);
          uv.push((c === 1 || c === 2) ? L / 0.75 : 0, (c >= 2) ? 1 : 0);
        }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uv), 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, RAIDS.mat);
    m.name = "hideout:tape"; m.castShadow = false; m.receiveShadow = false;
    m.matrixAutoUpdate = false; m.updateMatrix();
    b.group.add(m);
    ud.hideTape = m;
  }
  CBZ.cityPoliceRaid = function (lot, why) { return startRaid(lot, why || "order"); };
  // for tools: step the raids' clock by hand, tape or untape a house
  CBZ._hideRaidTools = { tick: tickRaids, tape: tapeDoors };
  CBZ.cityPoliceRaids = function () {
    return { active: RAIDS.list.map(function (R) {
      return { at: [Math.round(R.lot.cx), Math.round(R.lot.cz)], why: R.why, t: Math.round(R.t), men: R.men, left: groundMen(R.lot, R.b).length,
        team: R.team.filter(function (c) { return c && !c.dead; }).length };
    }), last: RAIDS.last, cool: Math.round(RAIDS.coolT) };
  };

  CBZ.fitoutGangAudit = function () {
    let live = 0, posts = 0, lost = 0;
    for (let i = 0; i < HIDE.list.length; i++) for (const gid in HIDE.list[i].decl) {
      const L = HIDE.list[i].decl[gid];
      for (let j = 0; j < L.length; j++) { posts++; if (L[j].ped && !L[j].ped.dead) live++; if (L[j].lost) lost++; }
    }
    return { hideouts: HIDE.list.length, posts: posts, live: live, lost: lost };
  };
  // pure plans, for tools and presets
  CBZ.fitoutGangPlan = function (b, k) {
    const r = roomOf(b, k | 0);
    return r ? planOf(b, r, k | 0, floorsOf(b)) : null;
  };
  // THE POSTS OF A STOREY, for whoever garrisons the building (city/occupy.js
  // asks before it stands a generic program in a floor): role-tagged anchors
  // in occupy's own shape. On the ground floor the first two are the
  // lookout's chair and the counter's, so the door is watched and the count
  // is being counted whoever holds the house. null = not a hideout floor.
  CBZ.fitoutOwnAnchors = function (b, k) {
    k = k | 0;
    const site = CBZ.fitoutSiteOf ? CBZ.fitoutSiteOf(b) : null;
    const f = site && site.floors ? site.floors[k] : null;
    if (!f || f.prog !== "hideout") return null;
    const r = roomOf(b, k);
    const P = r ? planOf(b, r, k, floorsOf(b)) : null;
    if (!P) return null;
    const ox = b.ox || 0, oz = b.oz || 0, y = topOf(b, k);
    const out = [];
    const add = function (q, kind, pose, cushion) {
      const a = { x: ox + q.x, y: y, z: oz + q.z, face: q.face, lx: q.x, lz: q.z, kind: kind, pose: pose };
      if (cushion != null) { a.cushionH = cushion; a.floorBelow = 0; }
      out.push(a);
    };
    if (P.post.boss) add(P.post.boss, "boss", "sit", 0.5);
    if (P.post.lookout) add(P.post.lookout, "guard", "sit", 0.45);
    if (P.post.counter) add(P.post.counter, "guard", "sit", 0.45);
    for (let i = 0; i < P.guards.length; i++) add(P.guards[i], "guard", "foldarms");
    for (let i = 0; i < P.family.length; i++) add(P.family[i], "family", "stand");
    return out;
  };
})();
