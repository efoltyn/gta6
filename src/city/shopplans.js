/* ============================================================
   city/shopplans.js — THE ROOMS OF GANG CITY'S COUNTER SHOPS.

   The jeweller, the pawn shop and the outfitter downtown were each one
   counter at the far wall of a 26 m hall with street windows on every side:
   the jeweller's crown case stood under a window, the pawn shelving stood
   across two more, the outfitter's one rail ran twenty metres. The gun shop
   had already been cut down to a shop-sized room (city/gunstore.js
   CBZ.gunShopPlan), but that room stood in an empty hall with a roller door
   painted on the inside of a wall that has windows outside.

   All four now share one plan (CBZ.shopRoomPlan, gunstore.js): a sales room
   inside the door, a back room behind its rear partition, and the rest of
   the ground floor as that shop's back of house. This file is what stands on
   that plan:

     walls(b, P)        the partitions, solid, drawn with the shell so the
                        room is a room from across the street (the gun shop
                        draws its own with its displays)
     backOfHouse(b, P)  what is eager behind them: stock racking in rows, the
                        strongroom's steel lining and door, the cage door,
                        and the gun shop's range (its block walls)
     fit(B, F, P, K)    the walk-in half, called by city/fitout_work.js: the
                        floors of each room, the jeweller's workshop, and the
                        range itself (booths, benches, target carriers, the
                        bullet trap, baffles)
     jewelry(P, ...)    where the jeweller's cases stand in that room
     (the security firm, CBZ.shopRoomPlan "security": the reception desk,
      the monitoring wall behind it on its live camera feeds, the display
      case of what the firm sells, and the equipment cage behind a steel
      door: lockers, a bench, the safe)
     room(P)            the sales room as a world box and frame, for the
                        pawn shop and the outfitter

   Frame, as the plan's: u along the door wall, v into the building from the
   door wall's outer face. Everything eager goes through the shell's own
   b.lbox, so it folds into the city's merged buckets.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const PAINT = { jewelry: 0xc9b99f, pawn: 0xcfc9bb, clothing: 0xe6e0d4, guns: 0xcfc9bb, security: 0xd3d7da };
  const DADO = { jewelry: 0x3a2618, pawn: 0x4a4f55, clothing: 0xb89a6e, security: 0x363b42 };   // the band at the foot of the wall
  const CASING = 0x2a2d31, STEEL = 0x3b4048, BLOCK = 0x8f8f89;

  function levels(b) {
    const ft = b && b.floorTops;
    const y0 = (Array.isArray(ft) && ft[0] != null) ? ft[0] : 0.14;
    const y1 = (Array.isArray(ft) && ft[1] != null && ft[1] > y0 + 2.4) ? ft[1] - 0.2 : y0 + 2.86;
    return { y0: y0, top: y1 };
  }
  // one box by its u/v centre and extents (du along the door wall, dv into the building)
  function ubox(b, P, u, v, du, dv, y0, y1, col, o) {
    if (!(du > 0.004 && dv > 0.004 && y1 - y0 > 0.004)) return null;
    const ax = Math.abs(P.tx) > 0.5;
    return b.lbox(P.lx(u, v), (y0 + y1) / 2, P.lz(u, v), ax ? du : dv, y1 - y0, ax ? dv : du, col, o || { cast: false });
  }
  // stamp a building-local keep-clear rect (from plan u/v bounds) onto
  // b.keepClear (and the shell record if distinct) so elevators.js never seats
  // a cab or boarding apron across shop partitions, BOH rooms, or stock racks.
  function pushKeepClear(b, P, u0, u1, v0, v1, pad) {
    if (!b || !P || typeof P.lx !== "function" || typeof P.lz !== "function") return;
    const ax = P.lx(u0, v0), az = P.lz(u0, v0);
    const bx = P.lx(u1, v1), bz = P.lz(u1, v1);
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx);
    const z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    if (!(x1 - x0 > 0.01 && z1 - z0 > 0.01)) return;
    const entry = { x0: x0, x1: x1, z0: z0, z1: z1, local: true, pad: pad != null ? pad : 0.08 };
    const addTo = function (target) {
      if (!target) return;
      const list = target.keepClear || (target.keepClear = []);
      for (let i = 0; i < list.length; i++) {
        const q = list[i];
        if (q && q.x0 != null && Math.abs(q.x0 - x0) < 0.02 && Math.abs(q.x1 - x1) < 0.02 &&
            Math.abs(q.z0 - z0) < 0.02 && Math.abs(q.z1 - z1) < 0.02) return;
      }
      list.push(entry);
    };
    addTo(b);
    const sh = b.group && b.group.userData && b.group.userData.bld;
    if (sh && sh !== b) addTo(sh);
  }
  // the shell's reserved rects (stair core, lift, their landings) in the plan's frame
  function cores(b, P) {
    const out = [];
    const add = function (r, keep) {
      if (!r || r.x0 == null || r.x1 == null || r.z0 == null || r.z1 == null) return;
      const us = [r.x0 * P.tx + r.z0 * P.tz, r.x1 * P.tx + r.z1 * P.tz];
      const vs = [r.x0 * P.inx + r.z0 * P.inz + P.halfIn, r.x1 * P.inx + r.z1 * P.inz + P.halfIn];
      out.push({ u0: Math.min(us[0], us[1]), u1: Math.max(us[0], us[1]), v0: Math.min(vs[0], vs[1]), v1: Math.max(vs[0], vs[1]), keep: !!keep });
    };
    (b.shaftRects || []).forEach(function (r) { add(r, false); });
    (b.keepRects || []).forEach(function (r) { add(r, true); });
    const pk = (CBZ.cityLiftPeek && CBZ.cityLiftPeek(b)) || null;
    if (pk && pk.f) {
      const f = pk.f, V = pk.V || { half: 1.45, dep: 2.2, gdoor: 2.0, frameLat: 1.02 };
      const wt = b.wt != null ? b.wt : (P.wt != null ? P.wt : 0.4);
      const hl = Math.max(V.half || 1.45, (V.frameLat || 1.02) + 0.30) + 0.15;
      const dep = Math.max((V.dep || 2.2) + 0.85, (V.gdoor || 2.0) + 1.25);
      const ax = f.px - f.nx * wt + f.tx * (pk.lat - hl), az = f.pz - f.nz * wt + f.tz * (pk.lat - hl);
      const cx = f.px - f.nx * (wt + dep) + f.tx * (pk.lat + hl), cz = f.pz - f.nz * (wt + dep) + f.tz * (pk.lat + hl);
      add({ x0: Math.min(ax, cx), x1: Math.max(ax, cx), z0: Math.min(az, cz), z1: Math.max(az, cz) }, false);
    }
    return out;
  }
  function hits(L, u0, u1, v0, v1, pad) {
    for (let i = 0; i < L.length; i++) {
      const r = L[i];
      if (u1 > r.u0 - pad && u0 < r.u1 + pad && v1 > r.v0 - pad && v0 < r.v1 + pad) return true;
    }
    return false;
  }

  /* ---- THE PARTITIONS ----------------------------------------------------
     A run of wall along u at depth v, or along v at lateral u, floor to the
     slab above, with door openings (a casing round each, the wall over it).
     Solid. A painted wall with a darker band at its foot. */
  function wallRun(b, P, L, alongU, at, s0, s1, gaps, paint, dado) {
    const T = P.T;
    const seg = function (a, c, ya, yb) {
      if (c - a < 0.02 || yb - ya < 0.02) return;
      const m = (a + c) / 2, len = c - a;
      // a wall stops a body and a line of sight: nobody sees or shoots through
      // it (CBZ.losBlockers, as the bank's strongroom walls do)
      const solid = ya < L.y0 + 1.8 ? { cast: false, solid: true, los: true } : { cast: false };
      if (alongU) ubox(b, P, m, at, len, T, ya, yb, paint, solid);
      else ubox(b, P, at, m, T, len, ya, yb, paint, solid);
      if (ya < L.y0 + 0.01 && dado != null) {
        if (alongU) ubox(b, P, m, at, len, T + 0.024, L.y0, L.y0 + 0.12, dado);
        else ubox(b, P, at, m, T + 0.024, len, L.y0, L.y0 + 0.12, dado);
      }
    };
    let cur = s0;
    const G = (gaps || []).slice().sort(function (p, q) { return p.c - q.c; });
    for (let i = 0; i < G.length; i++) {
      const g = G[i], g0 = g.c - g.w / 2, g1 = g.c + g.w / 2, h = g.h || 2.1;
      seg(cur, g0, L.y0, L.top);
      seg(g0, g1, L.y0 + h, L.top);
      const cc = g.casing == null ? CASING : g.casing;
      for (const sx of [-1, 1]) {
        const e = (sx < 0 ? g0 : g1) + sx * 0.03;
        if (alongU) ubox(b, P, e, at, 0.06, T + 0.05, L.y0, L.y0 + h, cc);
        else ubox(b, P, at, e, T + 0.05, 0.06, L.y0, L.y0 + h, cc);
      }
      if (alongU) ubox(b, P, g.c, at, g.w + 0.12, T + 0.05, L.y0 + h, L.y0 + h + 0.06, cc);
      else ubox(b, P, at, g.c, T + 0.05, g.w + 0.12, L.y0 + h, L.y0 + h + 0.06, cc);
      cur = g1;
    }
    seg(cur, s1, L.y0, L.top);
    if (s1 - s0 > 0.02) {
      if (alongU) pushKeepClear(b, P, s0, s1, at - T / 2, at + T / 2, 0.22);
      else pushKeepClear(b, P, at - T / 2, at + T / 2, s0, s1, 0.22);
    }
  }

  function walls(b, P) {
    if (!b || !P || typeof b.lbox !== "function") return false;
    const kind = P.kind || "pawn", T = P.T, L = levels(b);
    const paint = PAINT[kind] || PAINT.pawn, dado = DADO[kind];
    const u0 = P.ua - (P.wallA ? T : 0), u1 = P.ub + (P.wallB ? T : 0);
    // the rear partition of the sales room, the back room's door in it
    wallRun(b, P, L, true, P.SD + T / 2, u0, u1, [{ c: P.gateU, w: P.gateW, h: 2.12, casing: kind === "clothing" ? 0xb89a6e : STEEL }], paint, dado);
    if (P.backWall) wallRun(b, P, L, true, P.SD + T + P.BD + T / 2, u0, u1, null, paint, dado);
    if (P.wallA) wallRun(b, P, L, false, P.ua - T / 2, P.wt, P.vEnd, P.staffDoorA ? [{ c: P.staffDoorA.v, w: P.staffDoorA.w, h: 2.1 }] : null, paint, dado);
    if (P.wallB) wallRun(b, P, L, false, P.ub + T / 2, P.wt, P.vEnd, P.staffDoor ? [{ c: P.staffDoor.v, w: P.staffDoor.w, h: 2.1 }] : null, paint, dado);
    // the staff door's leaf, swung open flat against the hall side of its wall
    if (P.wallB && P.staffDoor) {
      const sd = P.staffDoor, uu = P.ub + T + 0.03, vv = sd.v + sd.w;
      ubox(b, P, uu, vv, 0.04, sd.w - 0.04, L.y0 + 0.01, L.y0 + 2.08, 0x6a6e73);
      ubox(b, P, uu + 0.035, vv - sd.w / 2 + 0.34, 0.03, 0.12, L.y0 + 0.98, L.y0 + 1.01, 0xb4b8bd);   // lever
      ubox(b, P, uu + 0.022, vv, 0.004, sd.w - 0.2, L.y0 + 1.45, L.y0 + 1.6, 0xb3342e);               // the STAFF plate
    }
    // (a town shop's second staff door, into the hall on the other side)
    if (P.wallA && P.staffDoorA) {
      const sd = P.staffDoorA, uu = P.ua - T - 0.03, vv = sd.v + sd.w;
      ubox(b, P, uu, vv, 0.04, sd.w - 0.04, L.y0 + 0.01, L.y0 + 2.08, 0x6a6e73);
      ubox(b, P, uu - 0.035, vv - sd.w / 2 + 0.34, 0.03, 0.12, L.y0 + 0.98, L.y0 + 1.01, 0xb4b8bd);
      ubox(b, P, uu - 0.022, vv, 0.004, sd.w - 0.2, L.y0 + 1.45, L.y0 + 1.6, 0xb3342e);
    }
    // reserve the enclosed back-of-house room (strongroom / cage / stockroom)
    pushKeepClear(b, P, u0, u1, P.SD, P.vEnd, 0.22);
    return true;
  }

  /* ---- THE BACK ROOM'S DOOR ------------------------------------------------
     Standing open in trading hours, swung flat against the back room's side
     of the partition, hinged on the jamb away from the side wall.
       jewelry   a strongroom door: a slab of plate with a boltwork wheel,
                 four bolts and two hinge blocks
       pawn      the cage door: a welded frame of bars with a lock case
       clothing  a flush stockroom door with a kick plate */
  function backDoor(b, P, L) {
    const kind = P.kind, T = P.T, W = P.gateW, y = L.y0;
    const uh = P.gateU - W / 2;                    // the hinge jamb
    const uc = uh - W / 2 - 0.02;                  // the open leaf's centre along the wall
    const vf = P.SD + T;                           // the partition's back-room face
    if (kind === "jewelry") {
      const D = 0.11, vc = vf + 0.02 + D / 2, PL = 0x70767d, DK = 0x2c3036, BR = 0xb8963e;
      ubox(b, P, uc, vc, W + 0.06, D, y + 0.02, y + 2.1, PL);                            // the plate
      ubox(b, P, uc, vc + D / 2 + 0.006, W - 0.1, 0.012, y + 0.12, y + 2.0, 0x5d636a);     // the inner pan
      for (const yy of [0.5, 1.6]) ubox(b, P, uh - 0.05, vc, 0.12, D + 0.05, y + yy - 0.12, y + yy + 0.12, DK);   // hinge blocks
      // boltwork: a hub, a three-spoke wheel as crossed bars, the bolts on the lock edge
      const wy = y + 1.1, wv = vc + D / 2 + 0.03;
      ubox(b, P, uc, wv, 0.5, 0.03, wy - 0.02, wy + 0.02, BR);
      ubox(b, P, uc, wv, 0.04, 0.03, wy - 0.25, wy + 0.25, BR);
      ubox(b, P, uc, wv + 0.012, 0.14, 0.05, wy - 0.07, wy + 0.07, DK);
      for (const s of [-1, 1]) { ubox(b, P, uc + s * 0.25, wv, 0.06, 0.05, wy - 0.03, wy + 0.03, BR); ubox(b, P, uc, wv, 0.06, 0.05, wy + s * 0.25 - 0.03, wy + s * 0.25 + 0.03, BR); }
      for (const yy of [0.45, 0.85, 1.35, 1.75]) ubox(b, P, uc - W / 2 - 0.05, vc, 0.08, 0.05, y + yy - 0.025, y + yy + 0.025, 0xc4c8cc);   // the bolts, thrown
      ubox(b, P, uc + 0.28, wv, 0.1, 0.03, y + 1.45, y + 1.6, DK);                         // the combination lock
      ubox(b, P, uc + 0.28, wv + 0.02, 0.06, 0.012, y + 1.49, y + 1.56, BR);
      // the frame it shuts into: a steel architrave on the back-room face
      for (const s of [-1, 1]) ubox(b, P, P.gateU + s * (W / 2 + 0.07), vf + 0.03, 0.14, 0.06, y, y + 2.2, DK);
      ubox(b, P, P.gateU, vf + 0.03, W + 0.28, 0.06, y + 2.12, y + 2.26, DK);
    } else if (kind === "pawn") {
      const vc = vf + 0.04;
      for (const yy of [0.07, 1.05, 2.05]) ubox(b, P, uc, vc, W, 0.04, y + yy - 0.025, y + yy + 0.025, STEEL);
      for (const s of [-1, 1]) ubox(b, P, uc + s * (W / 2 - 0.025), vc, 0.05, 0.04, y + 0.05, y + 2.08, STEEL);
      for (let x = -W / 2 + 0.13; x < W / 2 - 0.08; x += 0.105) ubox(b, P, uc + x, vc, 0.022, 0.022, y + 0.09, y + 2.03, 0x4a4f55);
      ubox(b, P, uc - W / 2 + 0.1, vc + 0.02, 0.14, 0.07, y + 0.94, y + 1.16, 0x1c1e22);     // the lock case
      ubox(b, P, uc - W / 2 + 0.1, vc + 0.06, 0.03, 0.012, y + 1.03, y + 1.07, 0xb8963e);
    } else if (kind === "security") {
      // a steel door, its wired-glass vision panel, a closer arm and a lever;
      // on the shop side of the latch jamb the card reader that lets the staff in
      const vc = vf + 0.035, LEAF = 0x5c636b;
      ubox(b, P, uc, vc, W - 0.04, 0.05, y + 0.01, y + 2.08, LEAF);
      ubox(b, P, uc + 0.12, vc + 0.028, 0.2, 0.006, y + 1.3, y + 1.84, 0x26323a);           // vision panel
      ubox(b, P, uc + 0.12, vc + 0.03, 0.22, 0.008, y + 1.28, y + 1.3, 0x8a9096);
      ubox(b, P, uc + 0.12, vc + 0.03, 0.22, 0.008, y + 1.84, y + 1.86, 0x8a9096);
      ubox(b, P, uc - W / 2 + 0.12, vc + 0.04, 0.13, 0.03, y + 0.99, y + 1.02, 0xb4b8bd);    // lever
      ubox(b, P, uc + W / 2 - 0.2, vc + 0.05, 0.36, 0.04, y + 2.0, y + 2.05, 0x2a2d31);     // closer arm
      const ur = P.gateU + W / 2 + 0.17, vr = P.SD - 0.014;
      ubox(b, P, ur, vr, 0.085, 0.024, y + 1.16, y + 1.32, 0x1c1e22);                       // card reader
      ubox(b, P, ur, vr - 0.014, 0.05, 0.004, y + 1.26, y + 1.3, 0x2a2d31);
      ubox(b, P, ur, vr - 0.015, 0.014, 0.004, y + 1.19, y + 1.205, 0x3ad06a, { emissive: 0x3ad06a, ei: 0.8, cast: false });
    } else {
      const vc = vf + 0.035;
      ubox(b, P, uc, vc, W - 0.04, 0.04, y + 0.01, y + 2.08, 0xd8cfbe);
      ubox(b, P, uc, vc + 0.022, W - 0.1, 0.004, y + 0.02, y + 0.26, 0x9aa0a6);              // kick plate
      ubox(b, P, uc - W / 2 + 0.12, vc + 0.03, 0.12, 0.03, y + 0.98, y + 1.01, 0xb4b8bd);    // lever
    }
  }

  /* ---- STOCK RACKING ----------------------------------------------------------
     Rows of the furniture kit's steel shelving, two units back to back, on a
     fixed pitch (a store room is the same rack over and over). Bare boards:
     what a shop holds in stock is not drawn as painted cartons. Each unit
     keeps the kit's own collider. Rect in the plan's frame; rows run along v. */
  function rackRows(b, P, R, L, C, o) {
    const F = CBZ.furnish;
    if (!F || typeof F.shelf !== "function") return 0;
    o = o || {};
    const LEN = 2.2, GAP = 0.9, DEEP = 0.5, PITCH = 3.1;        // a 2.1 m aisle between double rows
    const W = R.u1 - R.u0, D = R.v1 - R.v0;
    const rows = Math.max(0, Math.floor((W - 1.0 + (PITCH - 1.0)) / PITCH));
    const bays = Math.max(0, Math.floor((D + GAP) / (LEN + GAP)));
    if (!rows || !bays) return 0;
    const uS = (R.u0 + R.u1) / 2 - ((rows - 1) * PITCH) / 2, vS = (R.v0 + R.v1) / 2 - ((bays - 1) * (LEN + GAP)) / 2;
    const ox = b.ox || 0, oz = b.oz || 0;
    let n = 0;
    const cap = o.cap || 30;
    for (let i = 0; i < rows && n < cap; i++) for (let j = 0; j < bays && n < cap; j++) {
      const u = uS + i * PITCH, v = vS + j * (LEN + GAP);
      if (hits(C, u - DEEP - 0.1, u + DEEP + 0.1, v - LEN / 2, v + LEN / 2, 1.3)) continue;
      const lx = P.lx(u, v), lz = P.lz(u, v);
      if (b.clearFloorPoint && !b.clearFloorPoint(lx, lz, 0.9)) continue;
      let placed = 0;
      for (const s of [-1, 1]) {
        const us = u + s * (DEEP / 2 + 0.01);
        try { F.shelf(P.lx(us, v), L.y0 + 0.012, P.lz(us, v), P.yaw(s, 0), { box: b.lbox, ox: ox, oz: oz, len: LEN, deep: DEEP, h: 2.0 }); placed++; } catch (e) {
          if (placed) pushKeepClear(b, P, u - DEEP - 0.01, u + DEEP + 0.01, v - LEN / 2, v + LEN / 2, 0.22);
          return n;
        }
      }
      if (placed) pushKeepClear(b, P, u - DEEP - 0.01, u + DEEP + 0.01, v - LEN / 2, v + LEN / 2, 0.22);
      n++;
    }
    return n;
  }

  // a run of the same shelving against a wall: along u from u0 to u1 at depth
  // v (the units' centre line), their fronts toward dv (+1 or -1)
  function shelfRun(b, P, L, u0, u1, v, dv, C) {
    const F = CBZ.furnish;
    if (!F || typeof F.shelf !== "function") return 0;
    const LEN = 2.2, DEEP = 0.5, n = Math.floor((u1 - u0 + 0.15) / (LEN + 0.15));
    if (n < 1) return 0;
    const step = (u1 - u0 - n * LEN) / n + LEN, ox = b.ox || 0, oz = b.oz || 0;
    let placed = 0;
    for (let i = 0; i < n; i++) {
      const u = u0 + (i + 0.5) * step;
      if (C && hits(C, u - LEN / 2, u + LEN / 2, v - DEEP / 2, v + DEEP / 2, 0.2)) continue;
      try { F.shelf(P.lx(u, v), L.y0 + 0.012, P.lz(u, v), P.yaw(0, dv), { box: b.lbox, ox: ox, oz: oz, len: LEN, deep: DEEP, h: 2.0 }); } catch (e) { return placed; }
      pushKeepClear(b, P, u - LEN / 2, u + LEN / 2, v - DEEP / 2, v + DEEP / 2, 0.22);
      placed++;
    }
    return placed;
  }

  /* ---- THE RANGE'S BOX --------------------------------------------------------
     The gun shop's rear band is its shooting range: a block wall across the
     hall in line with the back room's rear wall, a block wall with the range
     door at the firing end, and block linings inside the shell's own back and
     side walls (a range has no windows: from the street the glass shows the
     blockwork behind it). The geometry of it, for both halves. */
  function rangeBox(b, P) {
    if (!P || P.kind !== "guns" || !P.backWall || !P.wallA || !P.wallB) return null;
    const C = cores(b, P), T = P.T;
    // the firing end stops at the stair core when it stands in the band, else a passage short of the side wall
    let uE = P.Ti - 3.2;
    for (const r of C) if (!r.keep && r.v1 > P.vEnd + 0.5 && r.u0 > P.ub) uE = Math.min(uE, r.u0 - T);
    for (const r of C) if (r.v1 > P.vEnd + 0.3 && r.u0 < uE && r.u1 > -P.Ti + 0.3 && r.v0 < P.Bi) {
      // a core standing inside the band on the target side: no range in this shell
      if (r.u1 < uE - 0.5) return null;
    }
    // a corridor is left between the back room's rear wall and the range, so
    // the hall on the far side of the shop (and the lift in it) is still reached
    const LIN = 0.2, COR = 1.6;
    const R = { u0: -P.Ti + LIN, u1: uE, v0: P.vEnd + COR + T, v1: P.Bi - LIN, LIN: LIN, uE: uE, COR: COR };
    if (R.u1 - R.u0 < 14 || R.v1 - R.v0 < 5) return null;
    R.doorV = Math.min(R.v0 + 1.2, R.v1 - 1.0);            // the range door, in the firing-end wall
    R.uF = uE - 2.7;                                        // the firing line (the bench's shooter edge)
    R.n = Math.max(2, Math.floor((R.v1 - R.v0 - 0.3) / 1.5));
    R.pitch = (R.v1 - R.v0 - 0.3) / R.n;
    R.vL = function (i) { return R.v0 + 0.15 + (i + 0.5) * R.pitch; };      // lane i's centre
    R.uTrap = R.u0 + 2.4;                                   // the foot of the bullet trap
    return R;
  }
  function rangeWalls(b, P, L) {
    const R = rangeBox(b, P);
    if (!R) return null;
    const T = P.T;
    // across the hall, a corridor's width behind the back room's rear wall
    wallRun(b, P, L, true, R.v0 - T / 2, -P.Ti, R.uE + T, null, BLOCK, 0x6f6f6a);
    // the firing-end wall and its door (it runs on past the stair core's own wall to the back of the building)
    wallRun(b, P, L, false, R.uE + T / 2, R.v0 - T, P.Bi, [{ c: R.doorV, w: 1.0, h: 2.1, casing: STEEL }], BLOCK, 0x6f6f6a);
    // the door's leaf, open against the passage side of that wall
    ubox(b, P, R.uE + T + 0.03, R.doorV + 1.0, 0.045, 0.96, L.y0 + 0.01, L.y0 + 2.08, 0x4f5a52);
    ubox(b, P, R.uE + T + 0.056, R.doorV + 1.0, 0.006, 0.4, L.y0 + 1.3, L.y0 + 1.75, 0x9fb3b8);       // its vision panel
    ubox(b, P, R.uE + T + 0.07, R.doorV + 0.62, 0.03, 0.12, L.y0 + 0.98, L.y0 + 1.01, 0xb4b8bd);
    // linings inside the shell's side and back walls
    ubox(b, P, -P.Ti + R.LIN / 2, (R.v0 + P.Bi) / 2, R.LIN, P.Bi - R.v0, L.y0, L.top, BLOCK);
    ubox(b, P, (-P.Ti + R.uE) / 2, P.Bi - R.LIN / 2, R.uE + P.Ti, R.LIN, L.y0, L.top, BLOCK);
    pushKeepClear(b, P, -P.Ti, R.uE + T, R.v0 - T, P.Bi, 0.22);
    return R;
  }

  /* ---- EVERYTHING EAGER BEHIND THE WALLS -------------------------------------
     Called once per shop by city/buildings.js. Returns what it stood. */
  function backOfHouse(b, P) {
    if (!b || !P || typeof b.lbox !== "function") return null;
    const kind = P.kind, T = P.T, L = levels(b), C = cores(b, P);
    const out = { racks: 0, range: false };
    const u0 = P.ua - (P.wallA ? T : 0), u1 = P.ub + (P.wallB ? T : 0);
    // reserve the enclosed back-of-house room (and gun shop partitions built lazily)
    pushKeepClear(b, P, u0, u1, P.SD, P.vEnd, 0.22);
    if (kind === "guns") {
      if (P.wallA) pushKeepClear(b, P, P.ua - T, P.ua, P.wt, P.vEnd, 0.22);
      if (P.wallB) pushKeepClear(b, P, P.ub, P.ub + T, P.wt, P.vEnd, 0.22);
    }
    const A = P.wallA ? { u0: -P.Ti + 0.5, u1: P.ua - T - 0.5, v0: P.wt + 1.6, v1: P.vEnd - 0.9 } : null;
    const rearV0 = P.vEnd + 1.5, rearV1 = P.Bi - 0.7;
    if (kind !== "guns") backDoor(b, P, L);
    if (kind === "guns") {
      out.range = !!rangeWalls(b, P, L);
      if (A) out.racks += rackRows(b, P, A, L, C, { cap: 12 });
    } else if (kind === "jewelry") {
      // the strongroom: plate lining on the three walls without the door in them
      const v0 = P.SD + T, v1 = v0 + P.BD, PL = 0x5d646c;
      ubox(b, P, (P.ua + P.ub) / 2, v1 - 0.012, P.ub - P.ua, 0.024, L.y0, L.top, PL);
      for (const s of [-1, 1]) ubox(b, P, s < 0 ? P.ua + 0.012 : P.ub - 0.012, (v0 + v1) / 2, 0.024, P.BD, L.y0, L.top, PL);
      for (let i = 1; i < 6; i++) ubox(b, P, P.ua + (P.ub - P.ua) * i / 6, v1 - 0.028, 0.03, 0.012, L.y0, L.top, 0x3d4249);   // the plates' seams
      // a jeweller holds little stock: one double row of racking behind the strongroom
      if (P.backWall) out.racks += rackRows(b, P, { u0: P.ua, u1: P.ub, v0: rearV0, v1: Math.min(rearV1, rearV0 + 5.6) }, L, C, { cap: 6 });
    } else if (kind === "security") {
      // what the building is (city/towngen.js b.secVariant): a firm that sells
      // its kit, a sheriff's office with its cells, or an authority's front office
      const vt = b.secVariant || "firm";
      if (vt === "sheriff") { cells(b, P, L); noticeBoard(b, P, L); gunCabinet(b, P, L); frontDesk(b, P, L); }
      else { out.monitors = monitorWall(b, P, L); cage(b, P, L); if (vt === "firm") displayCase(b, P, L); }
      // the firm's stores: racking down the hall beside the office and across the back
      if (A) out.racks += rackRows(b, P, A, L, C, { cap: 8 });
      if (P.backWall) out.racks += rackRows(b, P, { u0: -P.Ti + 0.5, u1: P.ub, v0: rearV0, v1: rearV1 }, L, C, { cap: 12 });
    } else {
      // the pawnbroker's pledges and the outfitter's stock: racking down the
      // hall beside the shop and across the back of the building
      if (A) out.racks += rackRows(b, P, A, L, C, { cap: 12 });
      if (P.backWall) out.racks += rackRows(b, P, { u0: -P.Ti + 0.5, u1: P.ub, v0: rearV0, v1: rearV1 }, L, C, { cap: 21 });
      // inside the back room (the pawnbroker's cage, the outfitter's stockroom):
      // shelving down the rear wall, clear of the safe's corner, and on the
      // partition's own back, clear of the door and its open leaf
      const v0 = P.SD + T, v1 = v0 + P.BD;
      out.racks += shelfRun(b, P, L, P.ua + (kind === "pawn" ? 1.5 : 0.3), P.ub - 0.3, v1 - 0.27, -1, C);
      out.racks += shelfRun(b, P, L, P.ua + 0.3, P.gateU - P.gateW / 2 - 1.3, v0 + 0.27, 1, C);
    }
    return out;
  }

  /* ---- THE SECURITY FIRM ------------------------------------------------------
     A firm that guards banks and sells its guards' kit has a front office,
     not a shop floor: the reception desk across the room (the clerk who takes
     on guards and sells over the desk, city/shops.js), and on the partition
     behind him the monitoring wall: six screens on the firm's live camera
     feeds (city/cctv.js). Through the steel door at the staff end, the
     equipment cage: lockers down its rear wall, the safe in the corner away
     from the door (city/towngen.js stands it), a bench. In the room, by the
     wall away from the waiting chairs, a glass display case of what the firm
     sells, each piece its own catalogue model (CBZ.itemAssetBaked) lying on
     the felt: plate carriers, pistols, boxes of rounds, a field dressing. */
  const _sv = new THREE.Vector3();
  // the world point of a plan point (u, v) at building-local height y
  function worldOf(b, P, u, v, y) {
    _sv.set(P.lx(u, v), y, P.lz(u, v));
    if (b.group) {
      try { if (b.group.updateWorldMatrix) b.group.updateWorldMatrix(true, false); else b.group.updateMatrixWorld(true); } catch (e) {}
      _sv.applyMatrix4(b.group.matrixWorld);
    } else { _sv.x += b.ox || 0; _sv.z += b.oz || 0; }
    return { x: _sv.x, y: _sv.y, z: _sv.z };
  }
  function monitorWall(b, P, L) {
    const um = (P.cu0 + P.cu1) / 2, vw = P.SD;               // the partition's shop face, behind the desk
    const W = Math.min(3.3, P.cu1 - P.cu0 + 0.3), cw = W / 3;
    ubox(b, P, um, vw - 0.02, W + 0.12, 0.04, L.y0 + 1.16, L.y0 + 2.5, 0x22252a);             // the backing board
    ubox(b, P, um, vw - 0.02, W + 0.2, 0.05, L.y0 + 1.12, L.y0 + 1.16, 0x3b4048);             // its rail
    let n = 0;
    for (let r = 0; r < 2; r++) for (let i = -1; i <= 1; i++) {
      const u = um + i * cw, yc = L.y0 + 1.5 + r * 0.62;
      ubox(b, P, u, vw - 0.06, cw - 0.06, 0.04, yc - 0.28, yc + 0.28, 0x111316);              // the bezel
      ubox(b, P, u, vw - 0.081, cw - 0.12, 0.004, yc - 0.245, yc + 0.245, 0x5f7682, { emissive: 0x5f7682, ei: 0.34, cast: false });
      if (CBZ.cctvAddScreen) {
        const w = worldOf(b, P, u, vw - 0.086, yc);
        try { CBZ.cctvAddScreen(w.x, w.y, w.z, -P.inx, -P.inz, { w: cw - 0.12, h: 0.49, channel: r * 3 + i + 1 }); n++; } catch (e) {}
      }
    }
    return n;
  }
  function cage(b, P, L) {
    const FU = CBZ.furnish, T = P.T, v1 = P.SD + T + P.BD, ox = b.ox || 0, oz = b.oz || 0;
    if (!FU || typeof FU.locker !== "function") return;
    // lockers down the rear wall, clear of the safe's corner (u near ua)
    const u0 = P.ua + 1.35, u1 = P.ub - 0.3, LW = 4 * 0.42 + 0.04;
    const n = Math.max(0, Math.floor((u1 - u0) / LW));
    let nLock = 0;
    for (let i = 0; i < n; i++) {
      const u = u0 + LW / 2 + i * LW;
      try { FU.locker(P.lx(u, v1 - 0.27), L.y0 + 0.012, P.lz(u, v1 - 0.27), P.yaw(0, -1), { box: b.lbox, ox: ox, oz: oz, n: 4 }); nLock++; } catch (e) { break; }
    }
    if (nLock > 0) pushKeepClear(b, P, u0, u0 + nLock * LW, v1 - 0.52, v1, 0.22);
    // a steel shelf on the side wall by the safe: the radios in their chargers, the torches
    const sv = P.SD + T + 0.35 + 0.6;
    if (typeof FU.shelf === "function" && v1 - 1.2 > sv + 0.6) {
      let shOk = false;
      try { FU.shelf(P.lx(P.ua + 0.27, sv), L.y0 + 0.012, P.lz(P.ua + 0.27, sv), P.yaw(1, 0), { box: b.lbox, ox: ox, oz: oz, len: 1.2, deep: 0.45, h: 1.8 }); shOk = true; } catch (e) {}
      if (shOk) pushKeepClear(b, P, P.ua + 0.04, P.ua + 0.50, sv - 0.6, sv + 0.6, 0.22);
      for (let i = 0; i < 4; i++) {                                                          // radios standing in a charger
        const v = sv - 0.42 + i * 0.28, yb = L.y0 + 0.012 + 0.3 + (1.8 - 0.35) / 4 * 2 + 0.05;
        ubox(b, P, P.ua + 0.3, v, 0.18, 0.1, yb, yb + 0.05, 0x1c1e22);
        ubox(b, P, P.ua + 0.3, v - 0.02, 0.06, 0.04, yb + 0.05, yb + 0.2, 0x2a2d31);
        ubox(b, P, P.ua + 0.3, v - 0.02, 0.012, 0.012, yb + 0.2, yb + 0.28, 0x2a2d31);
        ubox(b, P, P.ua + 0.4, v + 0.03, 0.012, 0.012, yb + 0.06, yb + 0.07, 0x3ad06a, { emissive: 0x3ad06a, ei: 0.8, cast: false });
      }
    }
  }
  let CASE_GLASS = null;
  function caseGlass() {
    if (!CASE_GLASS) {
      CASE_GLASS = new THREE.MeshPhongMaterial({ color: 0xe6f1f4, specular: 0xffffff, shininess: 150, transparent: true, opacity: 0.12, depthWrite: false });
      CASE_GLASS._shared = true;
    }
    return CASE_GLASS;
  }
  // a catalogue model lying on a surface at plan (u, v), height y, turned to yaw
  function lay(b, grp, P, name, u, v, y, yaw) {
    let m = null;
    try { m = CBZ.itemAssetBaked(null, name, null, { lod: 0.6 }); } catch (e) { m = null; }
    if (!m || !m.geometry) return null;
    const g = m.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox;
    m.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    m.castShadow = false;
    const hold = new THREE.Group();
    hold.position.set(P.lx(u, v), y, P.lz(u, v));
    hold.rotation.y = yaw;
    hold.add(m);
    grp.add(hold);
    return hold;
  }
  function displayCase(b, P, L) {
    const s = -1;                                            // the side wall away from the chairs and the staff end
    const len = 1.8, dep = 0.62, H = 0.92, top = L.y0 + H;
    const u = (s < 0 ? P.ua : P.ub) - s * (0.06 + dep / 2), v0 = P.wt + 2.0, v = v0 + len / 2;
    if (P.SD - v0 < len + 2.6) return;
    const DK = 0x24272c, AL = 0xb2b6bb, FELT = 0x1d2b36;
    ubox(b, P, u, v, dep - 0.08, len - 0.08, L.y0, L.y0 + 0.1, 0x111214);                    // the kick
    ubox(b, P, u, v, dep, len, L.y0 + 0.1, top - 0.32, DK, { cast: false, solid: true });    // the cabinet
    pushKeepClear(b, P, u - dep / 2, u + dep / 2, v - len / 2, v + len / 2, 0.22);
    ubox(b, P, u, v, dep - 0.03, len - 0.03, top - 0.32, top - 0.3, FELT);                   // the felt deck
    for (const a of [-1, 1]) for (const c of [-1, 1])                                         // the corner posts
      ubox(b, P, u + a * (dep / 2 - 0.012), v + c * (len / 2 - 0.012), 0.024, 0.024, top - 0.3, top, AL);
    for (const a of [-1, 1]) ubox(b, P, u + a * (dep / 2 - 0.012), v, 0.024, len, top - 0.012, top, AL);
    for (const c of [-1, 1]) ubox(b, P, u, v + c * (len / 2 - 0.012), dep, 0.024, top - 0.012, top, AL);
    // the glass: lid, front, ends, and the clerk's sliding doors on the wall side
    const G = { mat: caseGlass(), cast: false };
    ubox(b, P, u, v, dep - 0.03, len - 0.03, top - 0.006, top, 0, G);
    for (const a of [-1, 1]) ubox(b, P, u + a * (dep / 2 - 0.012), v, 0.006, len - 0.03, top - 0.3, top - 0.012, 0, G);
    for (const c of [-1, 1]) ubox(b, P, u, v + c * (len / 2 - 0.012), dep - 0.03, 0.006, top - 0.3, top - 0.012, 0, G);
    ubox(b, P, u + s * 0.02, v - len / 2 + 0.12, 0.04, 0.03, top - 0.2, top - 0.17, 0xd8dade);   // the lock
    // what the firm sells, on the felt
    if (!CBZ.itemAssetBaked || !b.group) return;
    const grp = new THREE.Group();
    grp.name = "security-case";
    const fy = top - 0.3, face = P.yaw(-s, 0);
    const at = function (dv) { return v - len / 2 + 0.2 + dv; };
    lay(b, grp, P, "Body Armor", u, at(0.06), fy, face);
    lay(b, grp, P, "Body Armor", u, at(0.4), fy, face);
    lay(b, grp, P, "Pistol", u - s * 0.06, at(0.82), fy, face + Math.PI / 2);
    lay(b, grp, P, "Pistol", u - s * 0.06, at(1.06), fy, face + Math.PI / 2);
    lay(b, grp, P, "Ammo Box", u + s * 0.12, at(0.9), fy, face);
    lay(b, grp, P, "Ammo Box", u + s * 0.12, at(1.05), fy, face);
    lay(b, grp, P, "Bandage", u, at(1.32), fy, face);
    if (grp.children.length) b.group.add(grp);
  }
  /* A SHERIFF'S OFFICE is the same front office with the law's furniture: a
     deputy at the desk, the wanted board on the wall, the long guns locked in
     a steel cabinet behind him, and through the steel door the holding cells
     along the back wall: barred fronts with a barred door, a steel bunk and a
     steel toilet in each. (It was a hall of gondolas of pistols.) */
  function cells(b, P, L) {
    const T = P.T, v1 = P.SD + T + P.BD, y = L.y0, STL = 0x4a4f55, BAR = 0x3b4048;
    const CW = 2.4, CDP = Math.min(2.7, P.BD - 1.4);
    if (CDP < 1.9) return 0;
    // the cells from the side away from the steel door, leaving its way clear
    const uEnd = P.gateU - P.gateW / 2 - 1.1;
    const n = Math.max(0, Math.min(3, Math.floor((uEnd - P.ua) / CW)));
    const vf = v1 - CDP;                                     // the barred front
    for (let i = 0; i < n; i++) {
      const u0 = P.ua + i * CW, u1 = u0 + CW, um = (u0 + u1) / 2;
      // the wall between this cell and the next (the last one's is a barred end)
      if (i < n - 1) ubox(b, P, u1, (vf + v1) / 2, 0.12, CDP, y, L.top, 0xb9b6ae, { cast: false, solid: true, los: true });
      else {
        for (let k = 1; k < 18; k++) ubox(b, P, u1, vf + (CDP * k) / 18, 0.022, 0.022, y + 0.05, y + 2.25, BAR, { cast: false });
        ubox(b, P, u1, (vf + v1) / 2, 0.05, CDP, y, y + 0.06, BAR, { cast: false, solid: true, y0: y, y1: y + 2.3 });
        ubox(b, P, u1, (vf + v1) / 2, 0.05, CDP, y + 2.25, y + 2.32, BAR, { cast: false });
      }
      // the barred front: rails top and bottom, bars every 12 cm, split around a real swinging cell door
      const du = um + 0.35, dw = 0.9, d0 = du - dw / 2, d1 = du + dw / 2;
      ubox(b, P, um, vf, CW, 0.06, y + 2.25, y + 2.32, BAR, { cast: false });
      if (d0 - u0 > 0.04) ubox(b, P, (u0 + d0) / 2, vf, d0 - u0, 0.06, y, y + 0.06, BAR, { cast: false, solid: true, y0: y, y1: y + 2.3 });
      if (u1 - d1 > 0.04) ubox(b, P, (d1 + u1) / 2, vf, u1 - d1, 0.06, y, y + 0.06, BAR, { cast: false, solid: true, y0: y, y1: y + 2.3 });
      for (let k = 1; k < 20; k++) {
        const bu = u0 + (CW * k) / 20;
        if (bu > d0 - 0.03 && bu < d1 + 0.03) continue;
        ubox(b, P, bu, vf, 0.022, 0.022, y + 0.06, y + 2.25, BAR, { cast: false });
      }
      ubox(b, P, d0, vf, 0.05, 0.05, y + 0.06, y + 2.25, STL, { cast: false });
      ubox(b, P, d1, vf, 0.05, 0.05, y + 0.06, y + 2.25, STL, { cast: false });
      const D = CBZ.cityUnitDoors;
      const runX = Math.abs(P.tx) > 0.5;
      const dp = P.w(du, vf);
      const col = {
        minX: dp.x - (runX ? dw / 2 : 0.05), maxX: dp.x + (runX ? dw / 2 : 0.05),
        minZ: dp.z - (runX ? 0.05 : dw / 2), maxZ: dp.z + (runX ? 0.05 : dw / 2),
        y0: y, y1: y + 2.25, door: true,
      };
      if (CBZ.colliders) CBZ.colliders.push(col);
      const swingSide = (runX ? Math.sign(-P.inz) : Math.sign(-P.inx)) || 1;
      if (D && D.add) {
        D.add({
          id: "sheriff-cell:" + Math.round(dp.x * 10) + ":" + Math.round(dp.z * 10) + ":" + i,
          label: "Holding Cell " + (i + 1),
          x: dp.x, z: dp.z, floorY: y, col: col, b: b,
          runX: runX, w: dw, h: 2.2, hex: STL, hinge: -1, side: swingSide,
          root: b.group,
          free: function () { return !!(CBZ.game && CBZ.game.career === "cop"); },
          leaf: function (Lw, Hh) {
            const grp = new THREE.Group();
            const mS = new THREE.MeshLambertMaterial({ color: STL });
            const mB = new THREE.MeshLambertMaterial({ color: BAR });
            const mL = new THREE.MeshLambertMaterial({ color: 0x1c1e22 });
            const addB = function (w, h, d, x, yy, z, m) {
              const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
              mesh.position.set(x, yy, z); grp.add(mesh);
            };
            // outer stiles, top/mid/bottom rails, vertical bars, lock box
            addB(0.04, Hh, 0.04, 0.02, Hh / 2, 0, mS);
            addB(0.04, Hh, 0.04, Lw - 0.02, Hh / 2, 0, mS);
            addB(Lw, 0.05, 0.04, Lw / 2, 0.04, 0, mS);
            addB(Lw, 0.05, 0.04, Lw / 2, 1.07, 0, mS);
            addB(Lw, 0.05, 0.04, Lw / 2, Hh - 0.03, 0, mS);
            for (let bx = 0.12; bx < Lw - 0.08; bx += 0.115) addB(0.022, Hh - 0.08, 0.022, bx, Hh / 2, 0, mB);
            addB(0.12, 0.18, 0.06, Lw - 0.09, 1.09, 0, mL);
            return grp;
          },
        });
      }
      // a steel bunk on brackets along the side wall, a steel toilet in the back corner
      const bu = u0 + 0.06 + 0.4;
      ubox(b, P, bu, (vf + v1) / 2 + 0.2, 0.8, Math.min(2.0, CDP - 0.4), y + 0.42, y + 0.47, STL, { cast: false, solid: true, y0: y, y1: y + 0.47 });
      ubox(b, P, bu, (vf + v1) / 2 + 0.2, 0.74, Math.min(1.9, CDP - 0.5), y + 0.47, y + 0.53, 0x5a6470, { cast: false });   // the mattress
      for (const dv of [-0.7, 0.7]) ubox(b, P, u0 + 0.1, (vf + v1) / 2 + 0.2 + dv, 0.06, 0.06, y + 0.2, y + 0.42, STL, { cast: false });
      const tu = u1 - 0.45;
      ubox(b, P, tu, v1 - 0.3, 0.42, 0.5, y, y + 0.38, 0xc4c8cc, { cast: false, solid: true });
      ubox(b, P, tu, v1 - 0.32, 0.36, 0.42, y + 0.38, y + 0.42, 0x9aa0a6, { cast: false });
    }
    if (n > 0) pushKeepClear(b, P, P.ua, P.ua + n * CW, vf - 0.06, v1, 0.22);
    return n;
  }
  // the wanted board on the side wall by the door: cork in a frame, the posters pinned to it
  function noticeBoard(b, P, L) {
    const u = P.ub - 0.03, v = P.wt + 2.6, y = L.y0;
    ubox(b, P, u, v, 0.03, 1.5, y + 1.15, y + 2.05, 0x3a2a1c);
    ubox(b, P, u - 0.02, v, 0.012, 1.4, y + 1.2, y + 2.0, 0xa8865a);
    for (let i = 0; i < 6; i++) {
      const pv = v - 0.5 + (i % 3) * 0.5, py = y + 1.62 + (i < 3 ? 0.18 : -0.2);
      ubox(b, P, u - 0.03, pv, 0.004, 0.3, py - 0.18, py + 0.18, i === 1 ? 0xe9dcc0 : 0xf1ece0, { cast: false });
      ubox(b, P, u - 0.034, pv, 0.004, 0.18, py + 0.02, py + 0.13, 0x6a6258, { cast: false });   // the face on it
    }
  }
  // the long guns locked in a steel cabinet on the partition behind the desk
  function gunCabinet(b, P, L) {
    const um = (P.cu0 + P.cu1) / 2, v = P.SD - 0.24, y = L.y0;
    ubox(b, P, um, v, 1.2, 0.45, y, y + 1.9, 0x3b4048, { cast: false, solid: true });
    pushKeepClear(b, P, um - 0.6, um + 0.6, v - 0.225, v + 0.225, 0.22);
    ubox(b, P, um, v - 0.232, 1.1, 0.012, y + 0.12, y + 1.8, 0x2a3036, { cast: false });
    for (let i = 0; i < 4; i++) ubox(b, P, um - 0.39 + i * 0.26, v - 0.215, 0.06, 0.02, y + 0.3, y + 1.6, 0x24201c, { cast: false });   // the stocks behind the mesh
    ubox(b, P, um + 0.5, v - 0.245, 0.03, 0.02, y + 0.95, y + 1.15, 0xb4b8bd, { cast: false });                              // the handle
  }
  // the desk itself: he sits behind glass, with a hatch to speak and hand things through; the radio set stands by his hand, the
  // night's papers before him, and beside the gun cabinet the drawers with everybody's name in them
  function frontDesk(b, P, L) {
    const y = 1.2, u0 = P.cu0 + 0.04, u1 = P.cu1 - 0.04, um = (u0 + u1) / 2, v = P.cv - P.CD / 2 + 0.1, back = P.cv + P.CD / 2 - 0.2, AL = 0x3b4048, G = { mat: caseGlass(), cast: false }, h = Math.min(0.32, (u1 - u0) / 5);
    for (const [a, c] of [[u0, um - h], [um + h, u1]]) { if (c - a < 0.2) continue; ubox(b, P, (a + c) / 2, v, c - a - 0.03, 0.012, y + 0.03, y + 0.88, 0, G); for (const u of [a, c]) ubox(b, P, u, v, 0.035, 0.05, y, y + 0.92, AL, { cast: false }); ubox(b, P, (a + c) / 2, v, c - a, 0.05, y + 0.88, y + 0.92, AL, { cast: false }); ubox(b, P, (a + c) / 2, v, c - a, 0.05, y, y + 0.03, AL, { cast: false }); }
    ubox(b, P, um, v, 2 * h, 0.012, y + 0.36, y + 0.88, 0, G); ubox(b, P, um, v, 2 * h, 0.05, y + 0.88, y + 0.92, AL, { cast: false }); ubox(b, P, um, v + 0.02, 2 * h - 0.06, 0.3, y, y + 0.012, 0x9aa0a6, { cast: false });       // the hatch and its tray
    const r = um + (u1 - um) * 0.55; ubox(b, P, r, back, 0.42, 0.24, y, y + 0.17, 0x24272c, { cast: false }); ubox(b, P, r - 0.09, back + 0.122, 0.16, 0.006, y + 0.05, y + 0.12, 0x12161a, { cast: false }); ubox(b, P, r + 0.13, back + 0.125, 0.018, 0.006, y + 0.11, y + 0.128, 0x3ad06a, { emissive: 0x3ad06a, ei: 0.8, cast: false });
    for (const k of [0.04, 0.09, 0.14, 0.19]) ubox(b, P, r + k - 0.02, back + 0.13, 0.024, 0.02, y + 0.04, y + 0.065, 0x8a9096, { cast: false }); ubox(b, P, r + 0.34, back, 0.1, 0.1, y, y + 0.03, 0x1c1e22, { cast: false }); ubox(b, P, r + 0.34, back, 0.018, 0.018, y + 0.03, y + 0.24, 0x5a5e66, { cast: false }); ubox(b, P, r + 0.34, back + 0.02, 0.045, 0.06, y + 0.22, y + 0.27, 0x1c1e22, { cast: false });
    const q = um - (um - u0) * 0.5; for (let i = 0; i < 3; i++) ubox(b, P, q + i * 0.012, back - 0.04 + i * 0.008, 0.3, 0.22, y + i * 0.012, y + 0.011 + i * 0.012, [0xd8b870, 0xf2eedc, 0xe8e2cc][i], { cast: false }); ubox(b, P, q + 0.3, back - 0.02, 0.09, 0.09, y, y + 0.1, 0xb4432f, { cast: false });
    if (P.cu0 - P.ua > 1.7) { const a = P.ua + 0.02, e = P.cu0 - 0.02, m = (a + e) / 2, rv = P.cv - P.CD / 2 + 0.05; ubox(b, P, m, rv, e - a, 0.08, L.y0 + 0.94, L.y0 + 1.0, 0x6b4a2a, { cast: false, solid: true, y0: L.y0, y1: L.y0 + 1.0 }); ubox(b, P, m, rv, e - a, 0.03, L.y0 + 0.12, L.y0 + 0.94, 0x7d5a38, { cast: false }); for (const u of [a + 0.04, m, e - 0.04]) ubox(b, P, u, rv, 0.07, 0.07, L.y0, L.y0 + 1.0, 0x5a3f26, { cast: false }); }
    const c = um - 1.2, fv = P.SD - 0.27; if (c > P.ua + 0.4 && Math.abs(c - P.gateU) > P.gateW / 2 + 0.7) { ubox(b, P, c, fv, 0.9, 0.5, L.y0, L.y0 + 1.32, 0x7b828a, { cast: false, solid: true }); pushKeepClear(b, P, c - 0.45, c + 0.45, fv - 0.25, fv + 0.25, 0.22); for (let i = 0; i < 4; i++) { ubox(b, P, c, fv - 0.254, 0.86, 0.01, L.y0 + 0.05 + i * 0.315, L.y0 + 0.34 + i * 0.315, 0x8b9299, { cast: false }); ubox(b, P, c, fv - 0.27, 0.3, 0.02, L.y0 + 0.24 + i * 0.315, L.y0 + 0.26 + i * 0.315, 0xb9bec4, { cast: false }); ubox(b, P, c - 0.3, fv - 0.262, 0.1, 0.006, L.y0 + 0.22 + i * 0.315, L.y0 + 0.27 + i * 0.315, 0xf2eedc, { cast: false }); } }
  }
  // the walk-in half: the floors, the waiting chairs (a bench in a sheriff's
  // office), the bench in the cage, a lamp behind the steel door
  function fitSecurity(B, F, P, plane, vt) {
    const T = P.T, y = B.fy;
    plane(P.ua + 0.3, P.wt + 0.3, P.ub - 0.3, P.SD - 0.3, vt === "sheriff" ? "wood" : "carpet", vt === "sheriff" ? 0xb08a5a : 0x46505c);
    plane(P.ua, P.SD + T, P.ub, P.SD + T + P.BD, "concrete", 0xb6b4ae);
    if (vt === "sheriff") {
      // the deputies' own desk, behind a rail, beside the counter: whoever writes sits there (city/stationlife.js)
      if (P.cu0 - P.ua > 1.7) { const dv = P.cv + 0.05, du = P.ua + 0.42; B.furn("desk", F.x(du, dv), F.z(du, dv), F.yaw(1, 0), { len: 1.4, deep: 0.7 }); B.furn("chair", F.x(du + 0.78, dv), F.z(du + 0.78, dv), F.yaw(-1, 0), {}); }
      const bv = P.wt + 1.6 + 1.0, bu = P.ua + 0.4;
      B.furn("bench", F.x(bu, bv), F.z(bu, bv), F.yaw(1, 0), { len: 1.8 });
      if (B.lamp) B.lamp(F.x((P.ua + P.ub) / 2, P.SD + T + 0.7), F.z((P.ua + P.ub) / 2, P.SD + T + 0.7), y + 2.6, { r: 4.0, i: 0.4 });
      return;
    }
    // three chairs against the side wall by the staff end, facing across the room, and a side table
    const cu = P.ub - 0.38;
    for (let i = 0; i < 3; i++) { const v = P.wt + 2.0 + i * 0.62; B.furn("chair", F.x(cu, v), F.z(cu, v), F.yaw(-1, 0), {}); }
    const tv = P.wt + 2.0 + 3 * 0.62 + 0.05;
    if (P.SD - tv > 3.0) B.furn("coffee", F.x(cu - 0.05, tv), F.z(cu - 0.05, tv), F.yaw(-1, 0), { len: 0.55, deep: 0.5 });
    // a bench down the middle of the cage, for guards kitting up
    const bv = P.SD + T + P.BD / 2 - 0.15, bu = (P.ua + 1.35 + P.gateU - 1.2) / 2;
    if (P.BD >= 3.2) B.furn("bench", F.x(bu, bv), F.z(bu, bv), F.yaw(0, 1), { len: 1.8, back: false });
    if (B.lamp) B.lamp(F.x((P.ua + P.ub) / 2, P.SD + T + P.BD / 2), F.z((P.ua + P.ub) / 2, P.SD + T + P.BD / 2), y + 2.6, { r: 4.0, i: 0.45 });
  }

  /* ---- THE JEWELLER'S FLOOR ---------------------------------------------------
     lot.building.jewelry for a planned room (city/jewelry.js reads it): two
     retail cases down each side wall, long side to the aisle; the feature
     island on the way to the counter; and the crown case inside the
     strongroom, against its rear wall, facing the door. */
  function jewelry(P, cx, cz, name) {
    const CW = 1.35, CD = 0.85;
    const at = function (u, v, extra) { const c = { x: cx + P.lx(u, v), z: cz + P.lz(u, v) }; for (const k in extra) c[k] = extra[k]; return c; };
    const cases = [];
    const cFront = P.cv - P.CD / 2;                            // the counter's customer face
    const v0 = P.wt + 1.7 + CW / 2, v1 = cFront - 1.3 - CW / 2, step = CW + 0.5;
    const nRow = v1 >= v0 ? Math.min(3, 1 + Math.floor((v1 - v0) / step)) : 0;
    for (const s of [-1, 1]) {
      const u = s < 0 ? P.ua + 0.1 + CD / 2 : P.ub - 0.1 - CD / 2;
      // a case on a side wall faces into the room: its front is -s along u
      const fx = P.tx * -s, fz = P.tz * -s;
      for (let i = 0; i < nRow; i++) cases.push(at(u, v0 + i * step, { tier: 0, stock: (i + (s > 0 ? 1 : 0)) % 2, fx: fx, fz: fz }));
    }
    const um = (P.ua + P.ub) / 2;
    cases.push(at(um, Math.min(cFront - 1.9, Math.max(P.wt + 4.2, (P.wt + cFront) / 2 + 0.6)), { tier: 1, stock: 2 }));
    // the crown case: in the strongroom, off the line of its door
    cases.push(at(Math.max(P.ua + 1.2, Math.min(um - 0.6, P.gateU - 3.4)), P.SD + P.T + P.BD - 0.62, { tier: 2, vault: true, stock: 3 }));
    const a = { x: cx + P.lx(P.ua, P.wt), z: cz + P.lz(P.ua, P.wt) }, c = { x: cx + P.lx(P.ub, P.SD + P.T + P.BD), z: cz + P.lz(P.ub, P.SD + P.T + P.BD) };
    return {
      name: name, plan: P,
      bounds: { minX: Math.min(a.x, c.x), maxX: Math.max(a.x, c.x), minZ: Math.min(a.z, c.z), maxZ: Math.max(a.z, c.z) },
      tx: P.tx, tz: P.tz, inx: P.inx, inz: P.inz, cases: cases,
    };
  }

  /* ---- THE SALES ROOM, IN THE WORLD -------------------------------------------
     For the trades that fit themselves out from a room record (the pawn shop,
     the outfitter). o: the shell's world origin. */
  function room(P, ox, oz) {
    const w = function (u, v) { return { x: ox + P.lx(u, v), z: oz + P.lz(u, v) }; };
    const a = w(P.ua, P.wt), c = w(P.ub, P.SD), e = w(P.ub, P.SD + P.T + P.BD);
    const mid = w((P.ua + P.ub) / 2, (P.wt + P.SD) / 2);
    return {
      w: w,
      cx: mid.x, cz: mid.z,                                  // the sales room's centre
      halfIn: (P.SD - P.wt) / 2, halfTan: (P.ub - P.ua) / 2,
      // the sales room alone, and with the back room behind it
      bounds: { minX: Math.min(a.x, c.x), maxX: Math.max(a.x, c.x), minZ: Math.min(a.z, c.z), maxZ: Math.max(a.z, c.z) },
      all: { minX: Math.min(a.x, e.x), maxX: Math.max(a.x, e.x), minZ: Math.min(a.z, e.z), maxZ: Math.max(a.z, e.z) },
      // the middle of the rear partition's shop face, and the run of it clear of the back room's door
      wall: w((P.rackU0 + P.rackU1) / 2, P.SD), wallRun: P.rackU1 - P.rackU0,
      doorWall: w(P.doorU, 0),
    };
  }

  /* ==========================================================================
     THE WALK-IN HALF (city/fitout_work.js planShop calls fit). B is fitout.js's
     floor builder, F the shop's frame there (the plan's own u, v), K the few
     helpers that file keeps private.
     ========================================================================== */
  function fit(B, F, P, K) {
    if (!B || !F || !P) return;
    const kind = P.kind, T = P.T, y = B.fy;
    const plane = function (u0, v0, u1, v1, mat, tint, dy) {
      const R = F.rect(u0, v0, u1, v1);
      B.plane(R.x0, R.z0, R.x1, R.z1, y + (dy || 0.003), mat, tint, { cell: 1.0 });
    };
    // the back of house keeps a sealed slab: the hall either side of the shop
    // and behind it (the shop's own finish is planShop's, laid wall to wall)
    if (kind !== "guns") {
      if (P.wallA) plane(-P.Ti, P.wt, P.ua - T, P.vEnd, "concrete", 0xcfcac0);
      if (P.wallB) plane(P.ub + T, P.wt, P.Ti, P.vEnd, "concrete", 0xcfcac0);
      if (P.backWall) plane(-P.Ti, P.vEnd, P.Ti, P.Bi, "concrete", 0xcfcac0);
    }
    if (kind === "jewelry") fitJeweller(B, F, P, K, plane);
    else if (kind === "pawn") {
      plane(P.ua, P.SD + T, P.ub, P.SD + T + P.BD, "concrete", 0xb9b4a8);
      // somewhere to wait while he looks your watch over: a bench on the side wall by the door
      const bu = P.ub - 0.3, bv = P.wt + 2.6;
      B.furn("bench", F.x(bu, bv), F.z(bu, bv), F.yaw(-1, 0), { len: 1.8 });
    }
    else if (kind === "clothing") plane(P.ua, P.SD + T, P.ub, P.SD + T + P.BD, "vinyl", 0xd8d2c4);
    else if (kind === "guns") fitRange(B, F, P, K);
    else if (kind === "security") fitSecurity(B, F, P, plane, (B.b && B.b.secVariant) || "firm");
  }

  /* THE JEWELLER. A deep carpet in the sales room with a brass-coloured
     border, a dark sealed floor in the strongroom, and the workshop in the
     hall on the side away from the staff door: jewellers' benches in a row
     under the street glass (a bench is worked by daylight), each with its
     lamp, a bench pin and a stool; a polishing motor on its stand; a
     rolling mill on a bench of its own. */
  function fitJeweller(B, F, P, K, plane) {
    const T = P.T, y = B.fy;
    plane(P.ua + 0.35, P.wt + 0.35, P.ub - 0.35, P.SD - 0.35, "carpet", 0x5a2a36);
    plane(P.ua, P.SD + T, P.ub, P.SD + T + P.BD, "vinyl", 0x55585e);
    // a low stool for the crown case's viewer and a plain steel table in the strongroom
    const sv = P.SD + T + 0.5, su = P.ua + 1.0;
    F.box(B, su, sv + 0.3, y + 0.2, 1.36, 0.02, 0.56, 0x9aa0a6);
    for (const a of [-1, 1]) for (const e of [-1, 1]) F.box(B, su + a * 0.64, sv + 0.3 + e * 0.25, y, 0.04, 0.72, 0.04, 0x6a7078);
    F.box(B, su, sv + 0.3, y + 0.72, 1.44, 0.03, 0.64, 0xb9bec4, { solid: true });
    // behind the counter, on the strongroom's wall: a long mirror in a brass
    // frame, the shop clock, a wall light at each end of the run
    const um = (P.ua + P.ub) / 2, wv = P.SD - 0.004, BRASS = 0xb8963e;
    const m0 = Math.max(P.ua + 0.9, um - 2.6), m1 = Math.min(P.gateU - 1.9, um + 0.4);
    if (m1 - m0 > 1.2) {
      F.span(B, m0, m1, wv - 0.03, wv, y + 1.12, 1.16, BRASS);
      F.span(B, m0 + 0.05, m1 - 0.05, wv - 0.036, wv - 0.03, y + 1.17, 1.06, 0xc4d0d6);
    }
    const cu2 = Math.min(P.gateU - 1.0, m1 + 0.75), cy = y + 1.95, hy = Math.atan2(-F.nz, F.nx);
    B.box(F.x(cu2, wv - 0.03), cy, F.z(cu2, wv - 0.03), 0.05, 0.46, 0.46, BRASS, { shape: "hcyl", yaw: hy });
    B.box(F.x(cu2, wv - 0.058), cy, F.z(cu2, wv - 0.058), 0.008, 0.4, 0.4, 0xf4f1e6, { shape: "hcyl", yaw: hy });
    F.span(B, cu2 - 0.008, cu2 + 0.008, wv - 0.066, wv - 0.062, cy, 0.15, 0x1a1a1c);                 // the hands, at ten past nine
    F.span(B, cu2 - 0.11, cu2, wv - 0.066, wv - 0.062, cy - 0.008, 0.016, 0x1a1a1c);
    for (let q = 0; q < 4; q++) {
      const a = q * Math.PI / 2, du = Math.sin(a) * 0.17, dy = Math.cos(a) * 0.17;
      F.span(B, cu2 + du - 0.012, cu2 + du + 0.012, wv - 0.064, wv - 0.062, cy + dy - 0.012, 0.024, BRASS);
    }
    for (const lu of [m0 - 0.45, Math.min(P.gateU - 0.85, cu2 + 0.6)]) {
      if (lu < P.ua + 0.2) continue;
      F.span(B, lu - 0.05, lu + 0.05, wv - 0.02, wv, y + 1.7, 0.2, BRASS);
      F.span(B, lu - 0.012, lu + 0.012, wv - 0.12, wv - 0.02, y + 1.82, 0.02, BRASS);
      F.span(B, lu - 0.07, lu + 0.07, wv - 0.19, wv - 0.05, y + 1.84, 0.18, 0xf2e6c8);
      F.span(B, lu - 0.05, lu + 0.05, wv - 0.17, wv - 0.07, y + 1.838, 0.004, 0xfff1d6, { glow: true });
      B.lamp(F.x(lu, wv - 0.12), F.z(lu, wv - 0.12), y + 1.9, { r: 2.4, i: 0.35 });
    }
    // two armchairs and a low table by the window, for the man buying the ring
    const av = P.wt + 1.05;
    for (const au of [P.ub - 3.3, P.ub - 1.6]) B.furn("armchair", F.x(au, av), F.z(au, av), F.yaw(0, 1), { tone: { cloth: 0x5a2a36, wood: 0x2a1a10, frame: 0x2a1a10 } });
    B.furn("coffee", F.x(P.ub - 2.45, av + 0.15), F.z(P.ub - 2.45, av + 0.15), F.yaw(0, 1), { len: 0.6, deep: 0.45, tone: { wood: 0x2a1a10 } });
    // the office behind the staff door's side of the building: the desks where
    // the orders, the repairs book and the valuations are done, in two rows on carpet
    if (P.wallB && P.backWall) {
      const o0 = P.ub + T + 0.9, o1 = P.Ti - 0.5, v0 = P.vEnd + 1.2, v1 = P.Bi - 0.6;
      const cols = Math.max(0, Math.min(2, Math.floor((o1 - o0 + 0.9) / 3.0))), rows = Math.max(0, Math.min(4, Math.floor((v1 - v0) / 2.5)));
      let nd = 0;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const u = o0 + 1.0 + i * 3.0, v = v0 + 1.3 + j * 2.5;
        if (!B.clear(F.x(u, v), F.z(u, v), 1.3) || !B.clear(F.x(u, v + 0.9), F.z(u, v + 0.9), 0.9)) continue;
        B.furn("desk", F.x(u, v), F.z(u, v), F.yaw(0, -1), { len: 1.5, deep: 0.75 });
        nd++;
      }
      if (nd) plane(o0 - 0.3, v0, P.Ti, v1 + 0.4, "carpet", 0x4c5560, 0.005);
    }
    if (!P.wallA) return;
    const u0 = -P.Ti + 0.25, u1 = P.ua - T - 0.25;
    if (u1 - u0 < 3.2) return;
    const n = Math.min(4, Math.floor((u1 - u0 - 0.4) / 1.55));
    const bv = P.wt + 0.5;                                    // the benches' centre line, 15 cm off the glass
    for (let i = 0; i < n; i++) {
      const u = u0 + 0.9 + i * ((u1 - u0 - 1.8) / Math.max(1, n - 1));
      // the bench: a thick beech top with the worker's cut-out, drawers either side, legs, a skin tray
      F.box(B, u, bv, y + 0.9, 1.2, 0.05, 0.62, 0xb98f5a, { solid: true });
      F.box(B, u, bv + 0.25, y + 0.9, 0.42, 0.052, 0.13, 0x8a6a40);                    // the cut-out's shadow line
      for (const a of [-1, 1]) {
        F.box(B, u + a * 0.42, bv - 0.02, y + 0.5, 0.32, 0.4, 0.5, 0x9c7847);
        for (let d = 0; d < 3; d++) { F.box(B, u + a * 0.42, bv + 0.235, y + 0.52 + d * 0.125, 0.28, 0.1, 0.012, 0xb98f5a); F.box(B, u + a * 0.42, bv + 0.245, y + 0.56 + d * 0.125, 0.06, 0.016, 0.012, 0x3a3d40); }
        for (const e of [-1, 1]) F.box(B, u + a * 0.55, bv + e * 0.26, y, 0.05, 0.9, 0.05, 0x8a6a40);
      }
      F.box(B, u, bv + 0.12, y + 0.66, 0.5, 0.012, 0.36, 0x4a3a2a);                     // the skin that catches the filings
      F.box(B, u, bv + 0.33, y + 0.93, 0.05, 0.02, 0.1, 0x9c7847);                      // the bench pin
      // the lamp: a clamp, two arms, a shade with its lit mouth
      F.box(B, u - 0.5, bv - 0.24, y + 0.95, 0.05, 0.06, 0.05, 0x2a2d31);
      B.beam(F.x(u - 0.5, bv - 0.24), y + 1.0, F.z(u - 0.5, bv - 0.24), F.x(u - 0.42, bv - 0.2), y + 1.38, F.z(u - 0.42, bv - 0.2), 0.018, 0.018, 0x2a2d31);
      B.beam(F.x(u - 0.42, bv - 0.2), y + 1.38, F.z(u - 0.42, bv - 0.2), F.x(u - 0.16, bv + 0.02), y + 1.3, F.z(u - 0.16, bv + 0.02), 0.018, 0.018, 0x2a2d31);
      F.box(B, u - 0.13, bv + 0.04, y + 1.24, 0.16, 0.07, 0.12, 0x2a2d31);
      F.box(B, u - 0.13, bv + 0.04, y + 1.236, 0.12, 0.006, 0.08, 0xfff1d6, { glow: true });
      B.lamp(F.x(u - 0.13, bv + 0.04), F.z(u - 0.13, bv + 0.04), y + 1.2, { r: 1.8, i: 0.4 });
      // on the top: a ring clamp, a hammer, a tray of gravers
      F.box(B, u + 0.3, bv - 0.1, y + 0.95, 0.06, 0.1, 0.06, 0x8a6a40);
      F.box(B, u - 0.25, bv + 0.12, y + 0.95, 0.2, 0.022, 0.03, 0x6a4a2a);
      F.box(B, u - 0.33, bv + 0.12, y + 0.95, 0.03, 0.03, 0.07, 0x9aa0a6);
      F.box(B, u + 0.05, bv - 0.18, y + 0.95, 0.22, 0.015, 0.1, 0x2a2d31);
      for (let q = 0; q < 5; q++) F.box(B, u - 0.03 + q * 0.04, bv - 0.18, y + 0.965, 0.012, 0.012, 0.085, q % 2 ? 0xb98f5a : 0x9aa0a6);
      B.furn("stool", F.x(u, bv + 0.72), F.z(u, bv + 0.72), F.yaw(0, -1), {});
    }
    // against the shop's side partition: the polishing motor and the rolling mill
    const pu = P.ua - T - 0.4, pv = P.wt + 3.2;
    if (u1 - u0 >= 4.2) {
      F.box(B, pu, pv, y, 0.5, 0.86, 0.6, 0x4f545a, { solid: true });                   // the motor's cabinet
      F.box(B, pu, pv, y + 0.86, 0.3, 0.2, 0.22, 0x2e6b4a);                             // the motor
      for (const e of [-1, 1]) {
        F.box(B, pu, pv + e * 0.2, y + 0.92, 0.04, 0.04, 0.16, 0x9aa0a6);                 // the spindle
        B.box(F.x(pu, pv + e * 0.3), y + 0.94, F.z(pu, pv + e * 0.3), 0.05, 0.17, 0.17, e < 0 ? 0xe6dcc4 : 0xd8c9a3, { shape: "hcyl", yaw: Math.atan2(-F.nz, F.nx) });   // the buff
      }
      F.box(B, pu - 0.05, pv, y + 1.06, 0.38, 0.3, 0.74, 0x6a7078);                     // the dust hood
      const mv = pv + 1.5;
      F.box(B, pu, mv, y, 0.5, 0.8, 0.5, 0x8a6a40, { solid: true });                    // the mill's bench
      F.box(B, pu, mv, y + 0.8, 0.2, 0.34, 0.26, 0x2a4a8a);                             // its frame
      for (const yy of [0.9, 1.0]) F.box(B, pu, mv, y + yy, 0.14, 0.07, 0.3, 0xc4c8cc);   // the rolls
      F.box(B, pu, mv + 0.2, y + 1.08, 0.03, 0.03, 0.2, 0x2a2d31);                      // the crank
      F.box(B, pu, mv + 0.3, y + 0.94, 0.03, 0.16, 0.03, 0x2a2d31);
    }
  }

  /* THE RANGE. Inside the block walls backOfHouse stood: a sealed floor with
     the lane lines and the distance marks, the firing line of booths (a
     ballistic screen between each pair of lanes, glazed at head height; a
     bench at each; the carrier's switch), an overhead carrier rail down every
     lane with its trolley and a paper target hung at a different distance in
     each, baffles under the ceiling, and the trap at the far end: steel
     plates sloping down from the ceiling to a berm of rubber granulate.
     Behind the line a bench against the wall, a shelf of ear defenders and
     glasses, brass buckets and a broom. */
  function fitRange(B, F, P, K) {
    const R = rangeBox(B.b, P);
    if (!R) return;
    const y = B.fy, ceilH = B.ceil - y;
    const plane = function (u0, v0, u1, v1, mat, tint, dy) { const Q = F.rect(u0, v0, u1, v1); B.plane(Q.x0, Q.z0, Q.x1, Q.z1, y + (dy || 0.003), mat, tint, { cell: 1.0 }); };
    plane(R.u0, R.v0, R.u1, R.v1, "concrete", 0x9c9a94);
    const vc = (R.v0 + R.v1) / 2, W = R.v1 - R.v0;
    const YEL = 0xe0b41a, SCREEN = 0x4a4f55;
    // lane lines from the line to the trap, and a mark every five metres
    for (let i = 0; i <= R.n; i++) F.span(B, R.uTrap, R.uF, R.v0 + 0.15 + i * R.pitch - 0.03, R.v0 + 0.15 + i * R.pitch + 0.03, y + 0.004, 0.003, i === 0 || i === R.n ? YEL : 0xd8d6cc);
    F.span(B, R.uF - 0.06, R.uF + 0.06, R.v0 + 0.15, R.v1 - 0.15, y + 0.004, 0.003, 0xb3342e);          // the firing line
    for (let d = 5; R.uF - d > R.uTrap + 0.5; d += 5) F.span(B, R.uF - d - 0.03, R.uF - d + 0.03, R.v0 + 0.15, R.v1 - 0.15, y + 0.004, 0.003, 0xd8d6cc);
    // the booths
    for (let i = 0; i <= R.n; i++) {
      const v = R.v0 + 0.15 + i * R.pitch;
      if (i > 0 && i < R.n) {
        F.span(B, R.uF - 0.35, R.uF + 1.05, v - 0.03, v + 0.03, y, 1.15, SCREEN, { solid: true });       // the screen's steel half
        F.span(B, R.uF - 0.35, R.uF + 1.05, v - 0.012, v + 0.012, y + 1.15, 0.85, 0xbfd6dc, { glass: true });   // its glazed half
        for (const uu of [R.uF - 0.35, R.uF + 1.05]) F.span(B, uu - 0.03, uu + 0.03, v - 0.035, v + 0.035, y, 2.04, 0x2a2d31);
        F.span(B, R.uF - 0.38, R.uF + 1.08, v - 0.035, v + 0.035, y + 2.0, 0.05, 0x2a2d31);
      }
    }
    for (let i = 0; i < R.n; i++) {
      const v = R.vL(i), hw = R.pitch / 2 - 0.06;
      // the bench: a top on two brackets, a rubber mat, the carrier's switch box
      F.span(B, R.uF - 0.3, R.uF + 0.16, v - hw, v + hw, y + 0.96, 0.04, 0x6a4a2a, { solid: true });
      F.span(B, R.uF - 0.26, R.uF + 0.12, v - hw + 0.08, v + hw - 0.08, y + 1.0, 0.006, 0x1c1e22);
      for (const e of [-1, 1]) F.span(B, R.uF - 0.28, R.uF + 0.12, v + e * (hw - 0.04) - 0.02, v + e * (hw - 0.04) + 0.02, y + 0.62, 0.34, 0x3a3d40);
      F.span(B, R.uF + 0.02, R.uF + 0.1, v + hw - 0.2, v + hw - 0.08, y + 1.006, 0.07, 0xd8c23a);
      F.span(B, R.uF + 0.04, R.uF + 0.08, v + hw - 0.16, v + hw - 0.12, y + 1.076, 0.02, 0x2a2d31);
      // the carrier rail, hung off the slab on drop rods, and its trolley
      const ry = B.ceil - 0.3;
      F.span(B, R.uTrap + 0.3, R.uF + 0.3, v - 0.025, v + 0.025, ry, 0.05, 0x6a7078);
      for (let u = R.uTrap + 0.6; u < R.uF; u += 3.0) F.span(B, u - 0.01, u + 0.01, v - 0.01, v + 0.01, ry + 0.05, B.ceil - ry - 0.05, 0x6a7078);
      const dist = [7, 10, 5, 12, 9, 14, 6][(i + Math.abs(Math.round((B.ox + B.oz) / 7))) % 7];
      const tu = Math.max(R.uTrap + 1.2, R.uF - dist);
      F.span(B, tu - 0.09, tu + 0.09, v - 0.06, v + 0.06, ry - 0.07, 0.07, 0x2a2d31);                 // the trolley
      F.span(B, tu - 0.008, tu + 0.008, v - 0.008, v + 0.008, ry - 0.67, 0.6, 0x9aa0a6);               // its hanger
      F.span(B, tu - 0.012, tu + 0.012, v - 0.25, v + 0.25, ry - 0.7, 0.03, 0x9aa0a6);                 // the clip bar
      // the target: a buff card, a black figure and its scoring rings printed on the shooter's side
      const ty = ry - 1.45;
      F.span(B, tu - 0.004, tu + 0.004, v - 0.24, v + 0.24, ty, 0.75, 0xd9cba6);
      F.span(B, tu + 0.004, tu + 0.007, v - 0.15, v + 0.15, ty + 0.1, 0.38, 0x1a1a1c);                // the body
      F.span(B, tu + 0.004, tu + 0.007, v - 0.07, v + 0.07, ty + 0.48, 0.17, 0x1a1a1c);               // the head
      F.span(B, tu + 0.007, tu + 0.009, v - 0.05, v + 0.05, ty + 0.25, 0.1, 0xd9cba6);                // the ten ring
      F.span(B, tu + 0.009, tu + 0.011, v - 0.018, v + 0.018, ty + 0.282, 0.036, 0xb3342e);
    }
    // baffles under the ceiling, tilted toward the line, every 3.4 m
    for (let u = R.uF - 2.2; u > R.uTrap + 2.0; u -= 3.4) {
      B.beam(F.x(u, vc), B.ceil - 0.02, F.z(u, vc), F.x(u - 0.34, vc), B.ceil - 0.5, F.z(u - 0.34, vc), 0.05, W - 0.1, 0x7a705e);
    }
    // the trap: plate from the ceiling down to the back, the berm in front of it
    const t0 = R.u0 + 0.25;
    B.beam(F.x(R.uTrap, vc), B.ceil - 0.06, F.z(R.uTrap, vc), F.x(t0, vc), y + 0.75, F.z(t0, vc), 0.03, W - 0.06, 0x555b62);
    B.beam(F.x(R.uTrap + 0.5, vc), y + 0.02, F.z(R.uTrap + 0.5, vc), F.x(t0, vc), y + 0.95, F.z(t0, vc), 0.3, W - 0.06, 0x26272a);
    F.span(B, R.uTrap + 0.48, R.uTrap + 0.56, R.v0 + 0.05, R.v1 - 0.05, y, 0.22, 0x555b62, { solid: true });     // the berm's kerb
    for (const e of [-1, 1]) {                                                                         // the trap's cheeks
      const vv = e < 0 ? R.v0 + 0.03 : R.v1 - 0.03;
      F.span(B, t0, R.uTrap, vv - 0.02, vv + 0.02, y, ceilH - 0.04, 0x555b62);
    }
    { const Q = F.rect(R.u0, R.v0, R.uTrap + 0.5, R.v1); B.solid(Q.x0, Q.x1, Q.z0, Q.z1, y, y + 2.2); }
    // lights: battens between the baffles over the lanes, and over the line
    for (let u = R.uF - 0.6; u > R.uTrap + 1.0; u -= 3.4) {
      for (let i = 0; i < R.n; i += 2) {
        const v = Math.min(R.v1 - 0.6, R.vL(i) + R.pitch / 2);
        B.light(F.x(u, v), F.z(u, v), { kind: "strip", len: 1.2, axis: Math.abs(F.ax) > 0.5 ? "x" : "z", r: 5.2, i: 0.5 });
      }
    }
    // behind the line: the bench on the end wall, the shelf of ear defenders, brass, a broom
    const ue = R.uE - 0.26;
    const bv0 = Math.max(R.doorV + 1.6, R.v0 + 3.3);
    if (R.v1 - bv0 > 2.6) {
      B.furn("bench", F.x(ue, bv0 + 1.0), F.z(ue, bv0 + 1.0), F.yaw(-1, 0), { len: 1.8 });
      const sv = bv0 + 3.2;
      if (sv + 0.8 < R.v1) {
        F.span(B, R.uE - 0.3, R.uE, sv - 0.7, sv + 0.7, y + 1.3, 0.03, 0x8a9096);
        for (const e of [-1, 1]) F.span(B, R.uE - 0.28, R.uE, sv + e * 0.6 - 0.015, sv + e * 0.6 + 0.015, y + 1.1, 0.2, 0x6a7078);
        for (let q = 0; q < 4; q++) {                                                               // ear defenders: a band and two cups
          const qv = sv - 0.5 + q * 0.33, col = [0xb3342e, 0x1c1e22, 0xe0b41a, 0x1c1e22][q];
          F.span(B, R.uE - 0.2, R.uE - 0.1, qv - 0.085, qv + 0.085, y + 1.46, 0.02, 0x2a2d31);
          for (const e of [-1, 1]) F.span(B, R.uE - 0.21, R.uE - 0.09, qv + e * 0.085 - 0.03, qv + e * 0.085 + 0.03, y + 1.335, 0.13, col);
        }
        for (let q = 0; q < 2; q++) {                                                               // brass buckets
          const qv = sv - 0.3 + q * 0.6;
          F.box(B, R.uE - 0.25, qv, y, 0.3, 0.3, 0.3, 0x5d636a, { shape: "cyl" });
          F.box(B, R.uE - 0.25, qv, y + 0.27, 0.26, 0.025, 0.26, 0xb8963e, { shape: "cyl" });
        }
      }
    }
    // the red lamp over the range door: lit while the range is hot
    F.span(B, R.uE - 0.09, R.uE - 0.01, R.doorV - 0.1, R.doorV + 0.1, y + 2.3, 0.12, 0xd8322a, { glow: true });
  }

  /* ==========================================================================
     THE CAR DEALER. The showroom was a grid of pads pushed to one side of a
     bare concrete hall, a taxi and a van among the stock, the van's pad on
     top of the sales desk (a brown box), a third of the floor empty.
     It is a showroom now: two cars in the window either side of the door,
     turned to the street; the hero car on the door's line; more down one
     wall, nose to the room; the other side of the floor the sales desks on
     carpet; a glazed manager's office and a customers' lounge in the back
     corners; the reception desk between them under the brand wall.
       dealer(b, door)        the plan (null for a lot too small: the grid stays)
       dealerDesk(b, D, hex)  eager: the reception desk round the counter box,
                              the brand wall behind it
       fitDealer(B, F)        walk-in: carpet, desks and chairs, the office,
                              the lounge
     ========================================================================== */
  function dealer(b, door) {
    if (!b || !door || door.nx == null) return null;
    const inx = door.nx, inz = door.nz, tx = -inz, tz = inx;
    const along = Math.abs(inx) > 0.5;
    const halfIn = (along ? b.w : b.d) / 2, halfTan = (along ? b.d : b.w) / 2;
    const wt = b.wt != null ? b.wt : 0.4, Ti = halfTan - wt, Bi = 2 * halfIn - wt;
    // (a town dealer's shell is shallower than Gang City's: its floor plan is
    //  the same one drawn closer together, down to 15 m deep; shallower
    //  than that it keeps the grid)
    if (Ti < 9.5 || Bi - wt < 15 || (b.shaftRects && b.shaftRects.length)) return null;
    const k = Math.min(1, (Bi - wt) / 18.8), sv = function (v) { return wt + (v - wt) * k; };
    const D = {
      inx: inx, inz: inz, tx: tx, tz: tz, halfIn: halfIn, wt: wt, Ti: Ti, Bi: Bi,
      lx: function (u, v) { return inx * (v - halfIn) + tx * u; },
      lz: function (u, v) { return inz * (v - halfIn) + tz * u; },
      front: Math.atan2(-inx, -inz),                           // a car's yaw with its nose to the glass
      cv: 2 * halfIn - 2.8, cL: Math.min(2 * halfTan - 2, 4.5), cD: 0.8,   // the counter city/buildings.js stands
    };
    const wu = Math.min(Ti - 4.6, 7.8), su = -(Ti - 4.7);
    // (a turned toward +u: the noses in the window converge on the door)
    D.spots = [
      { u: 0.3, v: sv(9.6), a: 0.42 },
      { u: -wu, v: wt + 4.5, a: 0.6 },
      { u: wu, v: wt + 4.5, a: -0.6 },
      { u: su, v: sv(11.0), a: 1.12 },
      { u: -1.6, v: sv(15.8), a: -0.35 },
      { u: su, v: sv(16.6), a: 1.12 },
    ];
    D.sv = sv;
    // (drawn closer together, a car in the line-up may not stand on the sales
    //  desk: one whose length reaches the desk's band in front of it is left out)
    if (k < 1) D.spots = D.spots.filter(function (sp) { return sp.v + 2.7 < D.cv - D.cD / 2 - 1.0 || Math.abs(sp.u) > D.cL / 2 + 2.6; });
    // the sales desks, the office and the lounge (fitDealer; the desks' side is +u)
    D.desks = [{ u: Ti - 2.0, v: sv(9.6) }, { u: Ti - 2.0, v: sv(13.8) }];
    D.office = { u0: Ti - 5.4, u1: Ti, v0: Math.max(Bi - 6.2, sv(13.8) + 1.4), v1: Bi };
    // (no lounge where the last car in the line-up would stand in it)
    D.lounge = Bi - Math.max(Bi - 5.4, sv(16.6) + 2.4) >= 3.4 ? { u0: -Ti, u1: -Ti + 6.6, v0: Math.max(Bi - 5.4, sv(16.6) + 2.4), v1: Bi } : null;
    return D;
  }
  function dbox(b, D, u, v, du, dv, y0, y1, col, o) {
    const ax = Math.abs(D.tx) > 0.5;
    return b.lbox(D.lx(u, v), (y0 + y1) / 2, D.lz(u, v), ax ? du : dv, y1 - y0, ax ? dv : du, col, o || { cast: false });
  }
  function dealerDesk(b, D, accent) {
    if (!b || !D || typeof b.lbox !== "function") return;
    const y = levels(b).y0, L = D.cL, W = D.cD, v = D.cv;
    const A = accent == null ? 0xe88a3c : accent, WHITE = 0xf1f1ee, DARK = 0x1f2125;
    const vf = v - W / 2;                                   // the customer face
    dbox(b, D, 0, v, L + 0.06, W + 0.06, y, 1.2, WHITE);                                 // the body, over the counter box
    dbox(b, D, 0, v, L + 0.08, W + 0.08, y, y + 0.1, DARK);                              // the kick band at its foot
    dbox(b, D, 0, v + 0.03, L + 0.14, W + 0.12, 1.2, 1.24, 0x2a2c30);                    // worktop
    // the raised front: an accent fascia standing proud of the body, a ledge on it
    const FL = L - 1.5;
    dbox(b, D, -0.35, vf - 0.06, FL, 0.06, y + 0.16, 1.36, A);
    dbox(b, D, -0.35, vf - 0.03, FL + 0.1, 0.3, 1.36, 1.4, 0x2a2c30);
    for (let i = 1; i < 4; i++) dbox(b, D, -0.35 - FL / 2 + FL * i / 4, vf - 0.092, 0.012, 0.006, y + 0.2, 1.32, 0xb85f1f);   // the fascia's joints
    // on the worktop, the clerk's side: a screen on its stand, a keyboard, a phone
    dbox(b, D, 0.9, v + 0.18, 0.22, 0.18, 1.24, 1.26, DARK);
    dbox(b, D, 0.9, v + 0.2, 0.03, 0.03, 1.26, 1.4, DARK);
    dbox(b, D, 0.9, v + 0.17, 0.56, 0.03, 1.38, 1.72, 0x16181b);
    dbox(b, D, 0.9, v + 0.188, 0.52, 0.004, 1.4, 1.7, 0x86b7d8, { emissive: 0x86b7d8, ei: 0.4, cast: false, screen: "sheet" });
    dbox(b, D, 0.9, v - 0.02, 0.44, 0.14, 1.24, 1.26, 0x2a2d31);
    dbox(b, D, 0.35, v + 0.05, 0.18, 0.22, 1.24, 1.3, 0x2a2d31);
    dbox(b, D, 0.35, v + 0.02, 0.06, 0.2, 1.3, 1.33, 0x3a3e44);
    // the customer's end: a brochure holder (three tiers of leaflets) and a key tray
    const bu = L / 2 - 0.42;
    for (let t = 0; t < 3; t++) {
      dbox(b, D, bu, v - 0.12 + t * 0.07, 0.26, 0.012, 1.24, 1.36 + t * 0.07, 0xdfe8ec);
      dbox(b, D, bu, v - 0.108 + t * 0.07, 0.22, 0.012, 1.25, 1.42 + t * 0.07, [0xf2f0ea, A, 0x2f6fb0][t]);
    }
    dbox(b, D, -L / 2 + 0.35, v - 0.05, 0.3, 0.2, 1.24, 1.262, 0x3a2a1c);
    // THE BRAND WALL behind the desk: a dark panel off the back wall, the accent band across it, lit from under its cap
    const vb = D.Bi - 0.05, PW = Math.min(L + 1.6, 2 * D.Ti - 1);
    dbox(b, D, 0, vb, PW, 0.08, y + 0.3, y + 2.62, 0x26282e);
    dbox(b, D, 0, vb - 0.045, PW, 0.012, y + 1.86, y + 2.02, A);
    dbox(b, D, 0, vb - 0.03, PW + 0.1, 0.14, y + 2.62, y + 2.68, 0x1c1e22);
    dbox(b, D, 0, vb - 0.07, PW - 0.2, 0.03, y + 2.598, y + 2.618, 0xfff1d6, { emissive: 0xfff1d6, ei: 0.7, cast: false });
    // the key cabinet on it: a steel box, its door open, rows of tagged keys
    const ku = -PW / 2 + 0.75;
    dbox(b, D, ku, vb - 0.09, 0.62, 0.1, y + 1.1, y + 1.74, 0x8a9096);
    dbox(b, D, ku, vb - 0.13, 0.56, 0.02, y + 1.14, y + 1.7, 0x3a3e44);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
      dbox(b, D, ku - 0.22 + c * 0.088, vb - 0.146, 0.012, 0.012, y + 1.6 - r * 0.17, y + 1.62 - r * 0.17, 0xc4c8cc);
      dbox(b, D, ku - 0.22 + c * 0.088, vb - 0.15, 0.03, 0.006, y + 1.52 - r * 0.17, y + 1.6 - r * 0.17, [0xf2f0ea, 0xe0b41a, 0xb3342e][(r + c) % 3]);
    }
    dbox(b, D, ku + 0.33, vb - 0.4, 0.02, 0.6, y + 1.1, y + 1.74, 0x8a9096);             // its door, standing open
  }

  function fitDealer(B, F) {
    const b = B.b, D = dealer(b, (B.info && B.info.door) || b.localDoor);
    if (!D) return;
    const y = B.fy, Ti = D.Ti, Bi = D.Bi;
    const plane = function (u0, v0, u1, v1, mat, tint) { const Q = F.rect(u0, v0, u1, v1); B.plane(Q.x0, Q.z0, Q.x1, Q.z1, y + 0.003, mat, tint, { cell: 1.0 }); };
    // ---- the sales desks, on carpet: the salesman's back to the wall, two chairs for the buyers
    plane(Ti - 5.6, D.sv(7.4), Ti - 0.3, D.sv(16.0), "carpet", 0x4f545c);
    for (const d of D.desks) {
      B.furn("desk", F.x(d.u, d.v), F.z(d.u, d.v), F.yaw(-1, 0), { len: 1.6, deep: 0.8 });
      for (const e of [-0.45, 0.45]) B.furn("chair", F.x(d.u - 1.25, d.v + e), F.z(d.u - 1.25, d.v + e), F.yaw(1, 0), {});
      F.box(B, d.u - 0.1, d.v - 0.5, y + 0.76, 0.3, 0.012, 0.22, 0xf2f0ea);              // the offer sheet
    }
    B.furn("planter", F.x(Ti - 0.7, D.sv(11.7)), F.z(Ti - 0.7, D.sv(11.7)), 0, { kind: "tree", s: 0.95 });
    // ---- the manager's office: a glazed box in the back corner on the desks' side
    const O = D.office, GL = 0xbfd6dc, FR = 0x2a2d31;
    const doorV = O.v0 + 1.3;
    const glaze = function (alongU, at, s0, s1, gap) {
      const run = function (a, c) {
        if (c - a < 0.1) return;
        const n = Math.max(1, Math.round((c - a) / 1.3));
        for (let i = 0; i <= n; i++) {
          const m = a + (c - a) * i / n;
          if (alongU) F.span(B, m - 0.025, m + 0.025, at - 0.03, at + 0.03, y, 2.4, FR);
          else F.span(B, at - 0.03, at + 0.03, m - 0.025, m + 0.025, y, 2.4, FR);
        }
        if (alongU) {
          F.span(B, a, c, at - 0.03, at + 0.03, y, 0.08, FR); F.span(B, a, c, at - 0.03, at + 0.03, y + 2.36, 0.08, FR);
          F.span(B, a, c, at - 0.008, at + 0.008, y + 0.08, 2.28, GL, { glass: true });
          F.span(B, a, c, at - 0.012, at + 0.012, y + 0.95, 0.5, 0xe8ecee);               // the frosted band
        } else {
          F.span(B, at - 0.03, at + 0.03, a, c, y, 0.08, FR); F.span(B, at - 0.03, at + 0.03, a, c, y + 2.36, 0.08, FR);
          F.span(B, at - 0.008, at + 0.008, a, c, y + 0.08, 2.28, GL, { glass: true });
          F.span(B, at - 0.012, at + 0.012, a, c, y + 0.95, 0.5, 0xe8ecee);
        }
        const Q = alongU ? F.rect(a, at - 0.04, c, at + 0.04) : F.rect(at - 0.04, a, at + 0.04, c);
        B.solid(Q.x0, Q.x1, Q.z0, Q.z1, y, y + 2.4);
      };
      if (gap) { run(s0, gap[0]); run(gap[1], s1); } else run(s0, s1);
      // the bulkhead over the glass, up to the ceiling
      const top = B.ceil - (y + 2.44);
      if (top > 0.05) {
        if (alongU) F.span(B, s0, s1, at - 0.05, at + 0.05, y + 2.44, top, 0xe9e4da);
        else F.span(B, at - 0.05, at + 0.05, s0, s1, y + 2.44, top, 0xe9e4da);
      }
    };
    glaze(true, O.v0, O.u0, O.u1, null);
    glaze(false, O.u0, O.v0, O.v1, [doorV - 0.45, doorV + 0.45]);
    // its glass door, open into the office
    F.span(B, O.u0 + 0.04, O.u0 + 0.92, doorV + 0.44, doorV + 0.46, y + 0.02, 2.3, GL, { glass: true });
    F.span(B, O.u0 + 0.8, O.u0 + 0.84, doorV + 0.42, doorV + 0.48, y + 0.9, 0.3, 0xb4b8bd);
    plane(O.u0 + 0.04, O.v0 + 0.04, O.u1, O.v1, "carpet", 0x3f4650);
    const ou = (O.u0 + O.u1) / 2 + 0.4, ov = O.v1 - 2.0;
    B.furn("desk", F.x(ou, ov), F.z(ou, ov), F.yaw(0, -1), { len: 1.8, deep: 0.85 });
    for (const e of [-0.5, 0.5]) B.furn("chair", F.x(ou + e, ov - 1.35), F.z(ou + e, ov - 1.35), F.yaw(0, 1), {});
    B.furn("credenza", F.x(O.u1 - 0.3, O.v0 + 2.2), F.z(O.u1 - 0.3, O.v0 + 2.2), F.yaw(-1, 0), { len: 1.6 });
    B.furn("planter", F.x(O.u1 - 0.55, O.v1 - 0.55), F.z(O.u1 - 0.55, O.v1 - 0.55), 0, { kind: "tree", s: 0.9 });
    // ---- the lounge: a rug, a sofa on the back wall, two armchairs, a low table, coffee on a credenza
    const Lg = D.lounge;
    if (!Lg) return;
    const lu = (Lg.u0 + Lg.u1) / 2;
    plane(Lg.u0 + 0.5, Lg.v0 + 0.4, Lg.u1 - 0.4, Lg.v1 - 0.3, "carpet", 0x6b5a4a);
    B.furn("sofa", F.x(lu, Lg.v1 - 0.6), F.z(lu, Lg.v1 - 0.6), F.yaw(0, -1), { len: 2.4 });
    for (const e of [-1, 1]) B.furn("armchair", F.x(lu + e * 1.75, Lg.v1 - 2.4), F.z(lu + e * 1.75, Lg.v1 - 2.4), F.yaw(-e, 0), {});
    B.furn("coffee", F.x(lu, Lg.v1 - 2.3), F.z(lu, Lg.v1 - 2.3), F.yaw(0, -1), { len: 1.1, deep: 0.6 });
    B.furn("planter", F.x(Lg.u0 + 0.55, Lg.v1 - 0.55), F.z(Lg.u0 + 0.55, Lg.v1 - 0.55), 0, { kind: "tree", s: 1.0 });
    const cu = Lg.u0 + 0.3, cvv = Lg.v0 + 1.6;
    if (B.furn("credenza", F.x(cu, cvv), F.z(cu, cvv), F.yaw(1, 0), { len: 1.5 })) {
      // the coffee machine and a stack of cups on it
      F.box(B, cu, cvv - 0.3, y + 0.78, 0.3, 0.38, 0.26, 0x2a2d31);
      F.box(B, cu + 0.1, cvv - 0.3, y + 0.86, 0.1, 0.02, 0.18, 0xc4c8cc);
      F.box(B, cu + 0.12, cvv - 0.3, y + 0.78, 0.08, 0.05, 0.14, 0x9aa0a6);
      for (let i = 0; i < 3; i++) F.box(B, cu, cvv + 0.25 + i * 0.1, y + 0.78, 0.075, 0.1 + (i % 2) * 0.03, 0.075, 0xf4f2ea, { shape: "cyl" });
    }
  }

  CBZ.shopPlans = { walls: walls, backOfHouse: backOfHouse, fit: fit, jewelry: jewelry, room: room, rangeBox: rangeBox, cores: cores,
    dealer: dealer, dealerDesk: dealerDesk, fitDealer: fitDealer };
})();
