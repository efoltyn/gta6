/* ============================================================
   city/downtown_rooms.js — THREE DOWNTOWN GROUND FLOORS THAT WERE HALLS.

   CENTRAL TRANSIT was a grocery: wall shelving across every window of a 23 m
   hall, eight gondolas, and one counter at the far wall. Nothing in it said
   bus station. SHADES OPTICAL was the same hall in oak with five pairs of
   glasses on forty metres of shelf. The CITY SPEEDWAY office was an empty
   26 m floor with a brown counter at the back and three grey boxes for
   betting windows.

   Each is now planned (city/civic_rooms.js's frame and kit; the walk-in
   fit-out builds it when you are at the door):

     TRANSIT    a concourse inside the door (the departure board, seats in
                islands, ticket machines, the route map, left-luggage
                lockers); across the back the public toilets, the station
                shop (a station kiosk's goods, its counter and clerk) and the ticket office behind its
                windows, the stair behind a staff door.
     OPTICIAN   a showroom the size of a shop inside the door, its frames on
                the side walls and two tables, the counter at its back; a
                fitting room and a waiting room either side of it; behind,
                a corridor with two consulting rooms (the chair, the lens
                head, the chart), the lens workshop and the staff room.
     SPEEDWAY   a ticket and betting hall: the counter wall with its windows
                under the board, seats facing the screens, ledges to write a
                slip at, the trophy case, the track in relief on the wall;
                the cash office behind the windows.

   The shelves of the two shops are still city/storegoods.js's real goods: a
   shop room is handed to it as its own floor (the same shim a filling
   station's store uses), so the stock stands on that room's walls and not
   across the building's windows.

   Also here: the finish of the bank's office floor (it had none, so its
   ceiling was the bare slab).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const CR = CBZ && CBZ.civicRooms;
  if (!CR || !CR.kit || !CR.upperKit || !window.THREE) return;
  const THREE = window.THREE;
  const K = CR.kit, U = CR.upperKit, T = K.T, C = K.C, finish = K.finish;
  const min = Math.min, max = Math.max, PI = Math.PI;

  /* ---- the shell: what every one of these plans starts from ----------------- */
  function base(F, minW, minD) {
    const Ti = F.Ti, Bi = F.Bi, S = F.stair, L = F.lift;
    if (2 * Ti < minW || Bi < minD || 2 * Ti > 31 || Bi > 32 || Math.abs(F.doorA) > 1.5) return null;
    // the stair core, when there is one, stands in the back corner on the +a side
    if (S && (S.a1 < Ti - 0.6 || S.v1 < Bi - 0.6 || S.a0 < 3.2 || S.v0 < Bi * 0.5)) return null;
    if (L && Math.abs((L.a0 + L.a1) / 2) < Ti - 3.4) return null;                 // a lift out in the floor: not these plans
    return { F: F, Ti: Ti, Bi: Bi, S: S, M: F.mouth, L: L, liftSide: L ? ((L.a0 + L.a1) > 0 ? 1 : -1) : 0, colR: S ? S.a0 - 0.14 : Ti, w0: F.wt };
  }

  /* ---- A SHOP ROOM AS ITS OWN STORE FLOOR (city/storegoods.js) --------------
     The goods planner lays a store from its shell: the door wall, the side
     walls, the counter. Handed a room (a group at the room's centre, its
     size, its doorway, its counter) it lays the same store in that room.
     rm: { a0, a1, v0, v1 (the room, inner faces), ca, cv, clen (the counter) } */
  function goodsShim(lot, b, F, kind, rm, hints) {
    if (!lot || !lot.building || !b || !b.group || lot.building.goodsShim) return;
    const ac = (rm.a0 + rm.a1) / 2, vc = (rm.v0 + rm.v1) / 2, wt = 0.06;
    const cx = F.X(ac, vc), cz = F.Z(ac, vc), da = rm.a1 - rm.a0 + 2 * wt, dv = rm.v1 - rm.v0 + 2 * wt;
    const w = F.along ? dv : da, d = F.along ? da : dv;
    const sub = new THREE.Group();
    sub.name = "shop-room-floor";
    sub.position.set(cx, 0, cz);
    b.group.add(sub);
    const shim = {
      kind: kind, cx: lot.cx, cz: lot.cz, town: lot.town || null, room: true,
      building: {
        shop: { kind: kind }, group: sub, name: lot.building.name || null,
        localDoor: { x: F.X(ac, rm.v0) - cx, z: F.Z(ac, rm.v0) - cz, nx: F.inx, nz: F.inz },
        w: w, d: d, wt: wt, floorTops: [(b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0.14],
        counterLocal: { x: F.X(rm.ca, rm.cv) - cx, z: F.Z(rm.ca, rm.cv) - cz, w: F.along ? 0.8 : rm.clen, d: F.along ? rm.clen : 0.8 },
        clearFloorPoint: function (lx, lz, pad) { pad = pad || 0; return Math.abs(lx) <= w / 2 - wt - pad + 0.02 && Math.abs(lz) <= d / 2 - wt - pad + 0.02; },
        planHints: hints || {}, where: "city",
      },
    };
    Object.defineProperty(shim.building, "vendor", { get: function () { return lot.building ? lot.building.vendor : null; } });
    lot.building.goodsShim = shim;
    return shim;
  }
  CR.goodsShim = goodsShim;                     // (a venue's shop floor: city/venue_market.js)

  /* ==========================================================================
     PIECES
     ========================================================================== */
  // a shop counter the clerk stands behind (front = +f, the customer's side):
  // a solid carcass (the store's safe is let into it from the clerk's side),
  // a worktop, a kick band, a trim line, the till and the card reader
  function shopCounter(L, len, o) {
    o = o || {};
    const body = o.body || 0xd9d4c8, top = o.top || 0x3a3e46, band = o.band || 0x39c0d0, D = 0.8;
    L.box(0, 0, 0, len + 0.04, 1.2, D + 0.04, body); L.box(0, 0, 1.2, len + 0.1, 0.04, D + 0.1, top);
    L.box(0, D / 2 + 0.025, 0, len + 0.04, 0.1, 0.012, 0x2a2c30); L.box(0, D / 2 + 0.025, 0.62, len + 0.04, 0.05, 0.012, band);
    const tr = (o.till || -1) * min(0.7, len / 2 - 0.4);                    // the till's end (the hot case stands at the other)
    L.box(tr, -0.05, 1.24, 0.42, 0.1, 0.4, 0x2a2d31); L.box(tr, -0.05, 1.343, 0.36, 0.006, 0.3, 0x3a3e44);                 // the cash drawer
    if (CBZ.cityRegisterPoint && L.P && L.P.B && L.P.F) {
      const a0 = L.a(tr, -0.25), v0 = L.v(tr, -0.25);
      const a1 = L.a(tr, -1.25), v1 = L.v(tr, -1.25);
      const x0 = L.P.B.ox + L.P.X(a0, v0), z0 = L.P.B.oz + L.P.Z(a0, v0);
      const ox = L.P.X(a1, v1) - L.P.X(a0, v0), oz = L.P.Z(a1, v1) - L.P.Z(a0, v0);
      CBZ.cityRegisterPoint(x0, L.P.fy + 1.29, z0, ox, oz, { width: 0.42, height: 0.10, depth: 0.36 });
    }
    L.box(tr, -0.18, 1.34, 0.05, 0.18, 0.05, 0x3a3e44); L.box(tr, -0.18, 1.5, 0.36, 0.25, 0.035, 0x1d1f22);                 // stem, screen
    L.box(tr, -0.2, 1.52, 0.31, 0.2, 0.006, 0x9ec3d4, { glow: true });
    L.box(tr + 0.34, -0.1, 1.24, 0.15, 0.13, 0.2, 0x34383e); L.box(tr + 0.34, -0.02, 1.37, 0.08, 0.004, 0.06, 0xf4f2ea);       // receipt printer
    L.box(tr + 0.42, 0.26, 1.24, 0.05, 0.08, 0.05, C.dark); L.box(tr + 0.42, 0.26, 1.32, 0.09, 0.05, 0.15, 0x2a2d31);         // card reader
    L.solid(-len / 2, -D / 2, len / 2, D / 2, 0, 1.24);
  }
  // the departures board: a long housing hung on two rods, rows of lit lines (time, place, bay) and a clock at its end
  function departures(L, len) {
    // (hung clear of heads: its foot at 2.12 m or higher, whatever the storey)
    const H = L.P.H, y0 = max(2.12, H - 0.98), h = max(0.5, H - 0.1 - y0);
    // the page of departures, lit from behind: its heading and as many of its seven lines as the housing is tall enough for
    const m = L.P.hand, R = CBZ.fitoutRooms, page = R && R.hallPage && R.hallPage(), part = function (n) { return (60 + 45 * n) / 384; }, wide = function (n) { return min(len - 1.1, (h - 0.1) / (0.375 * part(n))); };
    let n = 7; while (n > 4 && wide(n) < 0.75 * wide(4)) n--;
    if (page) len = wide(n) + 1.1;
    for (const e of [-1, 1]) L.cyl(e * (len / 2 - 0.5), 0, y0 + h, 0.05, max(0.02, H - (y0 + h)), C.grey, { seg: 8 });
    L.box(0, 0, y0, len, h, 0.16, 0x16181b); L.box(0, 0.082, y0 + 0.03, len - 0.06, h - 0.06, 0.006, 0x0c0d0f);
    if (page) { const U = R.HUV.board; L.sheet(m * -0.5, 0.086, y0 + h / 2, wide(n), wide(n) * 0.375 * part(n), "hallpage", [U[0], U[3] - (U[3] - U[1]) * part(n), U[2], U[3]]); }
    // the clock at the end: a face, the hands
    const cr = m * (len / 2 - 0.55), cd = min(0.56, h - 0.12);
    L.hcylF(cr, 0.085, y0 + h / 2, 0.01, cd, 0xf4f2ea, { seg: 20 }); L.box(cr, 0.094, y0 + h / 2, 0.02, cd * 0.38, 0.004, 0x1c1d20); L.box(cr + cd * 0.14, 0.094, y0 + h / 2 - 0.01, cd * 0.3, 0.02, 0.004, 0x1c1d20);
  }
  // the network map on a floor stand: a frame on two legs, the lines in their colours, the stops, where you are
  function routeMap(L) {
    for (const e of [-0.75, 0.75]) { L.box(e, 0, 0, 0.08, 2.0, 0.08, 0x3a3e46); L.box(e, 0, 0, 0.1, 0.03, 0.6, 0x3a3e46); }
    L.box(0, 0, 0.75, 1.6, 1.25, 0.08, 0x2a2d31);
    for (const s of [-1, 1]) {
      L.box(0, s * 0.042, 0.8, 1.5, 1.15, 0.004, 0xf2f2ee);
      const LINES = [[0xb3342e, 1.5], [0x2f5fa8, 1.2], [0x2fa85f, 0.95], [0xe8a23a, 1.72]];
      for (let i = 0; i < LINES.length; i++) {
        L.box(0, s * 0.046, LINES[i][1], 1.3, 0.035, 0.004, LINES[i][0]);
        for (let k = 0; k < 6; k++) L.cyl(-0.6 + k * 0.24, s * 0.046, LINES[i][1] - 0.012, 0.06, 0.006, 0xf2f2ee, { seg: 8 });
      }
      L.box(-0.12, s * 0.047, 0.95, 0.035, 0.77, 0.004, 0x8a5ab0);                                                       // the cross-town line
      L.cyl(-0.12, s * 0.05, 1.19, 0.09, 0.006, 0x1c1d20, { seg: 10 });                                                  // you are here
    }
    L.solid(-0.8, -0.3, 0.8, 0.3, 0, 2.0);
  }
  // a news stand: a wire rack on a foot with papers lying in its tiers
  function newsRack(L) {
    for (const e of [-0.4, 0.4]) { L.box(e, 0, 0, 0.03, 1.3, 0.03, 0x3a3d42); L.box(e, 0.1, 0, 0.03, 0.03, 0.5, 0x3a3d42); }
    for (let i = 0; i < 4; i++) {
      L.beam(0, 0.02 + i * 0.03, 0.2 + i * 0.28, 0, 0.2 + i * 0.03, 0.34 + i * 0.28, 0.012, 0.8, 0x3a3d42);
      for (let k = 0; k < 2; k++) L.beam(-0.2 + k * 0.4, 0.03 + i * 0.03, 0.22 + i * 0.28, -0.2 + k * 0.4, 0.2 + i * 0.03, 0.35 + i * 0.28, 0.03, 0.34, k ? 0xf4f2ea : 0xe9e4d4);
      for (let k = 0; k < 2; k++) L.beam(-0.2 + k * 0.4, 0.17 + i * 0.03, 0.345 + i * 0.28, -0.2 + k * 0.4, 0.2 + i * 0.03, 0.37 + i * 0.28, 0.01, 0.3, (i + k) % 2 ? 0xb3342e : 0x1b2a44);
    }
    L.solid(-0.42, -0.1, 0.42, 0.3, 0, 1.3);
  }
  // the lit band over a shop's opening (on the wall's face at f = 0)
  function fascia(L, len, col) { L.box(0, 0.04, 2.45, len, 0.42, 0.08, col); L.box(0, 0.085, 2.5, len - 0.3, 0.3, 0.006, 0xf4f6f8, { glow: true }); const w = min(len - 0.4, 1.5); L.sign(0, 0.089, 2.65, w, 0.28, "shop"); }

  /* ==========================================================================
     CENTRAL TRANSIT
     ========================================================================== */
  function makeTransit(b, kind, F) {
    const Q = base(F, 18, 19);
    if (!Q) return null;
    const Ti = Q.Ti, Bi = Q.Bi, L = Q.L;
    Q.VB = max(Bi - min(9.6, max(8.0, Bi * 0.4)), L ? L.v1 + 0.4 : 0);         // the back rooms' front wall
    Q.RD = Bi - Q.VB;
    const run = Q.colR + Ti;
    Q.wcW = run > 15.4 ? 4.2 : 0;                                              // the toilets, when the building is wide enough
    Q.tkW = min(6.0, max(4.4, run * 0.28));                                    // the ticket office
    Q.k0 = -Ti + Q.wcW + (Q.wcW ? T / 2 : 0); Q.k1 = Q.colR - Q.tkW - T / 2;   // the station shop
    if (Q.RD < 7 || Q.k1 - Q.k0 < 6.9 || Q.VB < 8) return null;
    Q.counter = { a: (Q.k0 + Q.k1) / 2, v: Bi - 2.2, len: min(3.6, Q.k1 - Q.k0 - 2.6), deep: 0.8 };
    Q.onLot = function (lot, bb) {
      goodsShim(lot, bb, F, "transit", { a0: Q.k0 + T / 2, a1: Q.k1 - T / 2, v0: Q.VB + T / 2, v1: Bi, ca: Q.counter.a, cv: Q.counter.v, clen: Q.counter.len },
        { wallStart: 0.8, backKeep: 2.4, lanes: 0 });
    };
    return Q;
  }
  function buildTransit(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, VB = Q.VB, w0 = Q.w0, cR = Q.colR, S = Q.S, CT = Q.counter;
    const WALL = 0xe4e6e2, WT = { tint: WALL }, TEAL = 0x39c0d0, SEAT = 0x2f5f7a;
    const tk0 = Q.k1 + T / 2, hallMat = "terrazzo", hallTint = 0xe6e8ea;
    // ---- THE CONCOURSE
    finish(P, -Ti, w0, Ti, VB - T / 2, hallMat, hallTint, { mod: 3.2 });
    P.box(F.doorA, w0 + 0.95, 0.002, 2.4, 0.012, 1.5, 0x2b2d31);
    departures(P.at(0, min(4.6, VB * 0.34), 0, -1), min(5.2, 2 * Ti - 9));
    // seats in islands, back to back, across the hall
    const sv = [], s0 = min(4.6, VB * 0.34) + 2.2;
    for (let v = s0; v < VB - 4.0; v += 2.7) sv.push(v);
    for (const v of sv) for (const e of [-1, 1]) {
      const a = e * min(Ti * 0.5, 5.2);
      K.seatRow(P.at(a, v - 0.33, 0, -1), 5, SEAT); K.seatRow(P.at(a, v + 0.33, 0, 1), 5, SEAT);
    }
    // ticket machines in a row inside the door on the stair's side; the map and a bin on the other
    for (let i = 0; i < 3; i++) K.ticketKiosk(P.at(Ti * 0.66, 2.0 + i * 0.95, -1, 0));
    routeMap(P.at(-Ti * 0.6, 2.9, 0, 1));
    K.bin(P, -Ti * 0.6 + 1.3, 2.9); K.bin(P, Ti * 0.66, 5.2); K.bin(P, 0, VB - 0.5);
    // benches under the side windows
    for (let i = 0; i < 2; i++) { const v = 4.2 + i * 3.6; if (v < VB - 2.2) P.furn("bench", Ti - 0.42, v, -1, 0, { len: 2.2 }); }
    // the left-luggage lockers: an island of two rows back to back on the far side from the machines
    { const la = -Ti + 2.4, lv = min(5.4, VB - 6.0);
      P.furn("locker", la, lv - 0.27, 0, -1, { n: 4 }); P.furn("locker", la, lv + 0.27, 0, 1, { n: 4 }); }
    // ---- THE BACK WALL OF THE CONCOURSE: toilets | the shop's opening | the ticket windows | the staff door to the stair
    const open0 = Q.k0 + 1.0, open1 = Q.k1 - 1.0;
    const gaps = [{ c: (open0 + open1) / 2, w: open1 - open0, h: 2.4 }];
    if (Q.wcW) gaps.push({ c: Q.k0 - T / 2 - 0.75, w: 0.95, leaf: { hinge: 1, side: 1, color: 0xd8d2c4 } });
    P.wallA(VB, -Ti, tk0, gaps, WT);
    fascia(P.at((open0 + open1) / 2, VB - T / 2, 0, -1), open1 - open0 + 1.2, TEAL);
    const tkc = (tk0 + cR) / 2, nwin = (cR - tk0) > 5.2 ? 2 : 1, wsp = (cR - tk0 - 1.3) / nwin, wins = [];
    for (let i = 0; i < nwin; i++) wins.push({ c: tk0 + 1.25 + (i + 0.5) * wsp, w: min(1.7, wsp - 0.3) });
    K.counterWall(P, VB, tk0, cR, wins, { tint: WALL, pub: -1, band: TEAL, top: 0x3a3e46, body: 0xcfd2d6, doors: [{ c: tk0 + 0.6, w: 0.85, leaf: { hinge: -1, side: 1, color: 0x8a8f96 } }] });
    K.wallClock(P.at(tkc, VB - T / 2, 0, -1), 0, 2.5);
    K.queueLine(P, [[wins[0].c - 0.95, VB - 2.7], [wins[0].c - 0.95, VB - 1.2], [wins[nwin - 1].c + 0.95, VB - 2.7, 1], [wins[nwin - 1].c + 0.95, VB - 1.2]], TEAL);
    if (S) {
      P.wallA(VB, cR, Ti, [{ c: (cR + Ti) / 2, w: 0.95, leaf: { hinge: 1, side: 1, color: 0x8a8f96 } }], WT);
      finish(P, cR + T / 2, VB + T / 2, Ti, S.v0, "vinyl", 0xd9d6cc, { mod: 4 });
      P.wallV(cR, VB, Bi, null, WT);
    }
    // ---- THE TOILETS: a lobby inside the door, then the room
    if (Q.wcW) {
      P.wallV(Q.k0 - T / 2, VB, Bi, null, WT);
      const ctx = U.roomCtx(P, F, B, { ac: (-Ti + Q.k0 - T / 2) / 2, vWall: VB, dir: 1, W: Bi - VB - T / 2, D: Q.wcW - T / 2, doorA: Q.k0 - T / 2 - 0.75,
        lk: { wall: WALL, room: "tile", rtint: 0xe9eef0, leaf: 0xd8d2c4 }, xl: true, xr: false, kind: "wc", seed: 3 });
      U.ROOMS.wc(ctx);
    }
    // ---- THE STATION SHOP: its floor, the counter at the back (the shelving and the goods are storegoods.js's)
    P.wallV(Q.k1, VB, Bi, null, WT);
    finish(P, Q.k0 + T / 2, VB + T / 2, Q.k1 - T / 2, Bi, "vinyl", 0xf4f4f0, { mod: 3.0, i: 0.6 });
    shopCounter(P.at(CT.a, CT.v, 0, -1), CT.len, { band: TEAL, till: F.s });
    // behind the clerk, under the back windows: a low back counter (its doors,
    // the worktop, a cup stack and the card machine's charger on it). Nothing
    // tall stands against the glass.
    { const G = P.at(CT.a, Bi - 0.01, 0, -1), gl = min(CT.len, 2.8);
      G.box(0, 0.2, 0, gl, 0.82, 0.4, 0xd9d4c8); G.box(0, 0.2, 0.82, gl + 0.04, 0.03, 0.44, 0x3a3e46);
      for (let i = 0; i < 3; i++) { G.box(-gl / 2 + (i + 0.5) * gl / 3, 0.405, 0.08, gl / 3 - 0.03, 0.66, 0.008, 0xcfcac0); G.box(-gl / 2 + (i + 0.5) * gl / 3 + gl / 6 - 0.12, 0.41, 0.62, 0.02, 0.12, 0.014, 0x8a8f96); }
      for (let i = 0; i < 2; i++) G.cyl(-gl / 2 + 0.3 + i * 0.12, 0.25, 0.85, 0.09, 0.3, 0xf4f2ea, { seg: 10 });
      G.box(gl / 2 - 0.35, 0.2, 0.85, 0.14, 0.05, 0.1, 0x2a2d31);
      G.solid(-gl / 2, 0, gl / 2, 0.42, 0, 0.86); }
    newsRack(P.at(Q.k0 + 0.55, VB - 0.45, 0, -1)); newsRack(P.at(Q.k1 - 0.55, VB - 0.45, 0, -1));
    // ---- THE TICKET OFFICE behind its windows: a stool at each, the dispatcher's desk, lost property, the key cabinet
    finish(P, tk0, VB + T / 2, cR - T / 2, Bi, "vinyl", 0xd9d6cc, { mod: 3.6, i: 0.55 });
    for (let i = 0; i < nwin; i++) P.furn("taskChair", wins[i].c + 0.1, VB + 1.25, 0, -1, {});
    if (B.person) B.person({ x: F.X(wins[0].c, VB + 1.15), z: F.Z(wins[0].c, VB + 1.15), face: P.yaw(0, -1), job: "ticket clerk" });
    { const Dk = P.at(tkc + 0.2, Bi - 1.5, 0, -1);
      Dk.box(0, 0, 0.72, 2.4, 0.04, 0.8, 0x3a3e46); for (const e of [-1.15, 1.15]) Dk.box(e, 0, 0, 0.05, 0.72, 0.74, 0x2a2d31); Dk.box(0, 0.36, 0.2, 2.2, 0.5, 0.03, 0x2a2d31);
      for (let i = -1; i <= 1; i++) { Dk.box(i * 0.7, 0.2, 0.76, 0.2, 0.015, 0.16, C.dark); Dk.box(i * 0.7, 0.2, 0.775, 0.03, 0.1, 0.03, C.dark); Dk.box(i * 0.7, 0.22, 0.86, 0.62, 0.36, 0.03, C.dark); Dk.box(i * 0.7, 0.203, 0.875, 0.58, 0.32, 0.004, i ? C.screen : 0x3f8f6f, { glow: true, screen: ["cctv", "map", "sheet"][i + 1] }); }
      Dk.box(-0.3, -0.15, 0.76, 0.44, 0.016, 0.14, 0x2a2d31); Dk.box(0.6, -0.12, 0.76, 0.2, 0.09, 0.16, 0x1c1e22); Dk.cyl(0.74, -0.12, 0.85, 0.012, 0.22, 0x1c1e22, { seg: 6 });   // keyboard, the radio and its aerial
      Dk.solid(-1.2, -0.4, 1.2, 0.4, 0, 0.76); Dk.furn("taskChair", 0, -0.85, 0, 1, {}); }
    K.shelving(P.at(tk0 + 0.01, VB + (Bi - VB) * 0.6, 1, 0), min(2.6, Bi - VB - 4.2), "mail", 23);                         // lost property, on the shop's wall
    { const Kc = P.at(cR - T / 2 - 0.01, VB + 2.6, -1, 0); Kc.box(0, 0.06, 1.1, 0.7, 0.9, 0.12, 0x6a6e76); Kc.box(0, 0.125, 1.14, 0.64, 0.82, 0.008, 0x8b9299); Kc.box(0.26, 0.135, 1.5, 0.03, 0.1, 0.02, C.chrome); }
  }

  /* ==========================================================================
     SHADES OPTICAL
     ========================================================================== */
  // the patient's chair: a base, a column, the seat and back, a headrest, arms, the footrest
  function examChair(L) {
    L.cyl(0, 0, 0, 0.62, 0.06, 0x2a2d31, { seg: 12 }); L.cyl(0, 0, 0.06, 0.16, 0.36, 0x6a6e76, { seg: 10 });
    L.box(0, 0.02, 0.42, 0.56, 0.12, 0.54, 0x2f3f5a); L.beam(0, -0.27, 0.5, 0, -0.42, 1.12, 0.1, 0.54, 0x2f3f5a);
    L.box(0, -0.45, 1.14, 0.28, 0.2, 0.1, 0x2f3f5a);
    for (const e of [-1, 1]) { L.box(e * 0.31, 0, 0.56, 0.06, 0.05, 0.42, 0x2a2d31); L.box(e * 0.31, -0.16, 0.42, 0.04, 0.16, 0.04, 0x6a6e76); }
    L.beam(0, 0.3, 0.42, 0, 0.56, 0.2, 0.04, 0.4, 0x6a6e76); L.box(0, 0.62, 0.16, 0.44, 0.03, 0.26, 0x2a2d31);
    L.seat(0, 0.02, 0, 1, "chair", 0.54);
    L.solid(-0.32, -0.45, 0.32, 0.35, 0, 0.6);
  }
  // the lens head on its stand: a floor column, an arm over the chair, the two lens discs with their dials
  function phoropter(L) {
    L.box(0, 0, 0, 0.5, 0.05, 0.5, 0x2a2d31); L.cyl(0, 0, 0.05, 0.09, 1.6, 0xe4e6e8, { seg: 10 });
    L.box(0.45, 0, 1.6, 1.0, 0.06, 0.08, 0xe4e6e8);                                                                       // the arm
    L.box(0.9, 0, 1.36, 0.06, 0.26, 0.06, 0x8a9098);
    for (const e of [-1, 1]) { L.hcylF(0.9 + e * 0.11, 0, 1.24, 0.07, 0.2, 0x2a2d31, { seg: 14 }); L.hcylF(0.9 + e * 0.11, 0.04, 1.24, 0.01, 0.06, 0x9ec3d4, { seg: 10 }); L.hcylF(0.9 + e * 0.19, 0, 1.3, 0.09, 0.07, 0x55606e, { seg: 8 }); }
    L.box(0.9, 0, 1.35, 0.3, 0.03, 0.05, 0x2a2d31);
    L.solid(-0.25, -0.25, 0.25, 0.25, 0, 1.7);
  }
  // an instrument on its table with a chin rest for the patient (he sits on the +f side) and a stool each side
  function eyeInstrument(L, kind) {
    L.box(0, 0, 0.7, 0.9, 0.04, 0.5, 0xe9eaea); L.cyl(0, 0, 0, 0.5, 0.04, 0x6a6e76, { seg: 5 }); L.cyl(0, 0, 0.04, 0.07, 0.66, 0x6a6e76, { seg: 8 });
    // the chin rest: two posts, the rest, the forehead band
    for (const e of [-0.14, 0.14]) L.cyl(e, 0.16, 0.74, 0.018, 0.42, C.chrome, { seg: 6 });
    L.box(0, 0.16, 0.86, 0.26, 0.03, 0.08, 0x2a2d31); L.box(0, 0.16, 1.14, 0.3, 0.03, 0.03, 0xe4e6e8);
    if (kind === "slit") {                                                                                                // the slit lamp: a base slide, the lamp tower, the microscope
      L.box(0, -0.08, 0.74, 0.3, 0.04, 0.22, 0x2a2d31); L.cyl(0.02, -0.02, 0.78, 0.04, 0.3, 0xe4e6e8, { seg: 8 }); L.box(0.02, -0.02, 1.08, 0.07, 0.12, 0.07, 0xe4e6e8);
      L.hcylF(-0.06, -0.12, 0.98, 0.18, 0.06, 0x2a2d31, { seg: 8 }); for (const e of [-0.03, 0.03]) L.hcylF(-0.06 + e, -0.22, 0.99, 0.06, 0.025, 0x1c1d20, { seg: 6 });
      L.cyl(0.2, -0.1, 0.74, 0.03, 0.09, 0x2a2d31, { seg: 6 });                                                           // the joystick
    } else {                                                                                                              // the auto-refractor: a body on a slide, its window toward the patient, the operator's screen
      L.box(0, -0.1, 0.74, 0.3, 0.05, 0.26, 0x2a2d31); L.box(0, -0.1, 0.79, 0.26, 0.3, 0.3, 0xe4e6e8); L.hcylF(0, 0.06, 0.95, 0.02, 0.09, 0x1c1d20, { seg: 10 });
      L.box(0, -0.26, 0.92, 0.2, 0.14, 0.012, 0x16181b); L.box(0, -0.268, 0.925, 0.17, 0.11, 0.004, 0x6fc3e8, { glow: true });
    }
    for (const sf of [-0.7, 0.75]) { L.cyl(0, sf, 0, 0.36, 0.03, C.chrome, { seg: 5 }); L.cyl(0, sf, 0.03, 0.04, 0.44, C.chrome, { seg: 8 }); L.cyl(0, sf, 0.47, 0.34, 0.06, 0x2a2d31, { seg: 12 }); }
    L.solid(-0.45, -0.25, 0.45, 0.25, 0, 0.74);
  }
  // the letter chart: a lit box on the wall (face at f = 0), rows of letters getting smaller
  function chart(L) {
    L.box(0, 0.03, 1.2, 0.5, 0.86, 0.06, 0x2a2d31); L.box(0, 0.062, 1.23, 0.44, 0.8, 0.004, 0xfdfcf4, { glow: true });
    for (let i = 0; i < 7; i++) { const nn = 1 + i, sz = 0.1 - i * 0.011; for (let k = 0; k < nn; k++) L.box((k - (nn - 1) / 2) * (0.36 / max(nn, 3)), 0.066, 1.9 - i * 0.1, sz * 0.6, sz, 0.004, 0x16181b); }
  }
  // a fitting table: a small desk, a tilting mirror on it, a tray of frames, a ruler; a chair each side
  function fittingDesk(L) {
    L.box(0, 0, 0.72, 1.1, 0.04, 0.6, C.oak); for (const e of [-0.48, 0.48]) L.box(e, 0, 0, 0.04, 0.72, 0.5, 0x8a6a48);
    L.cyl(0.3, 0, 0.76, 0.16, 0.02, C.chrome, { seg: 10 }); L.cyl(0.3, 0, 0.78, 0.02, 0.14, C.chrome, { seg: 6 }); L.hcylF(0.3, 0, 1.06, 0.02, 0.28, C.chrome, { seg: 14 }); L.hcylF(0.3, 0.012, 1.06, 0.004, 0.25, 0xbcd4e0, { seg: 14 });
    L.box(-0.25, 0, 0.76, 0.36, 0.02, 0.22, 0x2a2d31);
    for (let i = 0; i < 3; i++) { L.box(-0.36 + i * 0.11, 0, 0.785, 0.09, 0.012, 0.035, [0x1c1d20, 0x6b3f2a, 0x1b2a44][i]); }
    L.furn("chair", 0, 0.75, 0, -1, {}); L.furn("chair", 0, -0.75, 0, 1, {});
    L.solid(-0.55, -0.3, 0.55, 0.3, 0, 0.76);
  }
  // a consulting suite: the pre-test room in front (two instruments), the consulting room behind its door
  function examSuite(R) {
    const L = R.L, W = R.W, D = R.D, f0 = min(4.4, W * 0.36);
    U.floorIn(R, "vinyl", 0xe6eaec, { mod: 3.4, i: 0.6 });
    R.part(f0, -D / 2, D / 2, [{ c: -R.dr * 0.5, w: 0.95, leaf: { hinge: R.dr > 0 ? -1 : 1, side: 1, color: 0xe8e4dc } }]);
    const ws = R.dr > 0 ? -1 : 1;                                   // the wall away from the door
    eyeInstrument(L.at(ws * (D / 2 - 1.3), f0 * 0.55, 0, 1), "auto");
    K.seatRow(L.at(-ws * (D / 2 - 0.36), f0 * 0.5, ws, 0), 2, 0x5a6a7a);
    // the consulting room: the patient's chair against one wall facing the chart on the other, the lens head over it, the lamp beside it, the optician's desk
    const fc = f0 + (W - f0) * 0.42;
    examChair(L.at(-ws * (D / 2 - 0.9), fc, ws, 0));
    phoropter(L.at(-ws * (D / 2 - 0.45), fc + 1.0, 0, -1));
    chart(L.at(ws * (D / 2 - 0.01), fc, -ws, 0));
    eyeInstrument(L.at(0.1 * ws, f0 + (W - f0) * 0.8, ws, 0), "slit");
    L.furn("desk", ws * (D / 2 - 1.0), W - 1.0, 0, 1, { len: 1.4, deep: 0.7, tone: "clinic" });
    // the trial lens case on a trolley: a drawer cabinet on castors
    { const Tc = L.at(-ws * (D / 2 - 0.45), fc - 1.2, ws, 0); for (const a of [-1, 1]) for (const c2 of [-1, 1]) K.castor(Tc, a * 0.2, c2 * 0.16, 0.07);
      Tc.box(0, 0, 0.09, 0.5, 0.7, 0.42, 0xe4e6e8); for (let i = 0; i < 5; i++) Tc.box(0, 0.212, 0.13 + i * 0.13, 0.44, 0.11, 0.008, 0xd4d8dc); Tc.solid(-0.25, -0.21, 0.25, 0.21, 0, 0.8); }
  }
  // the lens workshop: benches on the inside walls with the edger, the lens meter and trays of jobs; stock on shelves; a sink
  function lensLab(R) {
    const L = R.L, W = R.W, D = R.D;
    U.floorIn(R, "vinyl", 0xdcdcd6, { mod: 3.4, i: 0.6, kind: "strip" });
    const si = U.inner(R, true) || 1, bl = min(W - 2.6, 5.0);
    const Bn = L.at(si * (D / 2 - 0.01), 1.6 + bl / 2, -si, 0);
    Bn.box(0, 0.32, 0.86, bl, 0.04, 0.64, 0x4a4640); Bn.box(0, 0.34, 0, bl, 0.86, 0.56, 0xdfe2e0); Bn.box(0, 0.36, 0, bl - 0.04, 0.1, 0.5, 0x2a2d31);
    for (let i = 0; i < Math.round(bl / 0.6); i++) Bn.box(-bl / 2 + (i + 0.5) * bl / Math.round(bl / 0.6), 0.625, 0.14, bl / Math.round(bl / 0.6) - 0.02, 0.7, 0.012, 0xeef1f2);
    // the edger: a cabinet with a hooded window, its screen; the lens meter: a base, a column, the eyepiece
    Bn.box(-bl / 2 + 0.6, 0.3, 0.9, 0.7, 0.5, 0.52, 0xe4e6e8); Bn.box(-bl / 2 + 0.6, 0.565, 1.0, 0.4, 0.28, 0.01, 0x16222a, { glass: true }); Bn.box(-bl / 2 + 0.88, 0.565, 1.24, 0.14, 0.1, 0.008, 0x6fc3e8, { glow: true });
    Bn.box(-bl / 2 + 1.6, 0.3, 0.9, 0.24, 0.04, 0.3, 0x2a2d31); Bn.cyl(-bl / 2 + 1.6, 0.26, 0.94, 0.05, 0.34, 0xe4e6e8, { seg: 8 }); Bn.hcylF(-bl / 2 + 1.6, 0.36, 1.26, 0.22, 0.05, 0x2a2d31, { seg: 8 });
    // trays of jobs: stacked, each a coloured tray with an envelope and a frame in it
    for (let i = 0; i < 3; i++) for (let k2 = 0; k2 < 3; k2++) { const r = -bl / 2 + 2.4 + i * 0.42; if (r > bl / 2 - 0.3) continue; Bn.box(r, 0.32, 0.9 + k2 * 0.07, 0.34, 0.05, 0.24, [0x2f6fb0, 0xe8c23a, 0xb3342e][(i + k2) % 3]); Bn.box(r, 0.32, 0.95 + k2 * 0.07, 0.28, 0.012, 0.18, C.paper); }
    Bn.solid(-bl / 2, 0, bl / 2, 0.64, 0, 0.9);
    Bn.furn("taskChair", -bl / 2 + 0.9, 1.15, 0, -1, {});
    // lens blanks boxed on shelving against the corridor wall, a sink unit under the window
    K.shelving(L.at((R.dr > 0 ? -1 : 1) * (D / 4), 0.01, 0, 1), min(2.4, D / 2 - 0.8), "med", R.seed + 4);
    K.casework(L.at(-si * 0.4, W - 0.01, 0, -1), min(1.8, D - 1.6), { upper: false, col: 0xdfe2e0 });
  }
  function makeEyewear(b, kind, F) {
    const Q = base(F, 22, 22);
    if (!Q || !Q.S) return null;
    const Ti = Q.Ti, Bi = Q.Bi, ln = U.lines(Q);
    Q.c0 = ln.c0; Q.c1 = ln.c1;
    Q.sw = min(6.6, Ti - 4.4);                                                 // the showroom's half width
    if (Q.c0 < 9 || Bi - Q.c1 < 8.5 || Q.sw < 4.6 || Q.M.v0 < Q.c1 - 0.3) return null;
    Q.counter = { a: 0, v: Q.c0 - 2.2, len: min(3.4, 2 * Q.sw - 4), deep: 0.8 };
    Q.onLot = function (lot, bb) {
      goodsShim(lot, bb, F, "eyewear", { a0: -Q.sw + T / 2, a1: Q.sw - T / 2, v0: Q.w0, v1: Q.c0 - T / 2, ca: 0, cv: Q.counter.v, clen: Q.counter.len },
        { wallStart: 1.0, backKeep: 2.0, lanes: 0, tables: 2 });
    };
    return Q;
  }
  function buildEyewear(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, w0 = Q.w0, cR = Q.colR, c0 = Q.c0, c1 = Q.c1, sw = Q.sw, CT = Q.counter;
    const WALL = 0xf0ece4, WT = { tint: WALL }, lk = { wall: WALL, room: "vinyl", rtint: 0xe6eaec, leaf: 0xe8e4dc, mat: "wood", tint: 0xf0e8de };
    // ---- THE SHOWROOM (its wall displays, tables and stock are storegoods.js's)
    finish(P, -sw, w0, sw, c0 - T / 2, "wood", 0xf0e8de, { mod: 3.0, i: 0.62, color: 0xfff1d6 });
    P.box(F.doorA, w0 + 0.9, 0.002, 2.0, 0.012, 1.3, 0x2b2d31);
    const sdv = c0 - 1.25;                                          // the doorways into the side rooms, behind the displays
    for (const e of [-1, 1]) P.wallV(e * sw, w0, c0, [{ c: sdv, w: 1.1, h: 2.2 }], WT);
    P.wallA(c0, -Ti, Ti, [{ c: sw - 1.0, w: 0.95, leaf: { hinge: 1, side: 1, color: lk.leaf } }], WT);
    shopCounter(P.at(CT.a, CT.v, 0, -1), CT.len, { body: 0xf2efe8, top: 0x8a6a48, band: 0x2f3a4a, till: F.s });
    // behind the counter: a lit panel of frames on the wall (a row of pairs, each two rims and a bridge)
    { const Pn = P.at(CT.a - 0.3, c0 - T / 2 - 0.01, 0, -1), pl = min(3.0, CT.len);
      Pn.box(0, 0.02, 1.0, pl, 1.1, 0.04, 0x2f3a4a); Pn.box(0, 0.045, 1.04, pl - 0.1, 1.02, 0.004, 0xf6f4ee, { glow: true });
      for (let r2 = 0; r2 < 3; r2++) for (let i = 0; i < Math.floor(pl / 0.42); i++) {
        const r = -pl / 2 + 0.3 + i * 0.42, y = 1.25 + r2 * 0.3, col = [0x1c1d20, 0x6b3f2a, 0x8a6a2a, 0x1b2a44][(i + r2) % 4];
        for (const e of [-0.065, 0.065]) Pn.hcylF(r + e, 0.052, y, 0.012, 0.1, col, { seg: 10 });
        Pn.box(r, 0.052, y + 0.01, 0.04, 0.012, 0.012, col);
      } }
    // a standing mirror each side of the doorway end of the displays
    for (const e of [-1, 1]) { const Mr = P.at(e * (sw - T / 2 - 0.01), c0 - 2.6, -e, 0); Mr.box(0, 0.02, 0.4, 0.6, 1.5, 0.04, 0x8a6a48); Mr.box(0, 0.042, 0.44, 0.52, 1.42, 0.004, 0xbcd4e0); }
    // ---- THE SIDE ROOMS: fitting on the far side, waiting on the stair's
    for (const e of [-1, 1]) {
      const a0 = e < 0 ? -Ti : sw + T / 2, a1 = e < 0 ? -sw - T / 2 : Ti, ac = (a0 + a1) / 2, wd = a1 - a0;
      finish(P, a0, w0, a1, c0 - T / 2, "carpet", e < 0 ? 0x8f9aa8 : 0xa89a8a, { mod: 3.4, i: 0.55, color: 0xfff1d6 });
      if (e < 0) {
        for (let i = 0; i < max(1, min(3, Math.floor((c0 - 3.4) / 2.6))); i++) fittingDesk(P.at(ac - 0.2, 2.6 + i * 2.6, 0, 1));
        // the repairs bench on the showroom's wall: a top, a vice-lamp, small drawers
        const Rb = P.at(-sw - T / 2 - 0.01, 3.2, -1, 0);
        Rb.box(0, 0.28, 0.86, 1.8, 0.04, 0.56, C.oak); Rb.box(0, 0.28, 0, 1.8, 0.86, 0.5, 0xe9e4d8); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) Rb.box(-0.68 + i * 0.45, 0.535, 0.1 + j * 0.25, 0.4, 0.2, 0.01, 0xd9d4c8);
        Rb.cyl(0.6, 0.2, 0.9, 0.12, 0.02, C.chrome, { seg: 8 }); Rb.cyl(0.6, 0.2, 0.92, 0.02, 0.3, C.chrome, { seg: 6 }); Rb.box(0.5, 0.26, 1.22, 0.26, 0.04, 0.12, 0x2a2d31);
        Rb.solid(-0.9, 0, 0.9, 0.56, 0, 0.9);
      } else {
        P.furn("sofa", a1 - 0.6, 3.6, -1, 0, { len: 2.2 }); P.furn("sofa", ac, w0 + 0.62, 0, 1, { len: min(2.2, wd - 2.0) });
        P.furn("coffee", ac - 0.2, 3.4, -1, 0, { len: 1.1, deep: 0.6 });
        P.furn("planter", sw + 0.6, w0 + 0.6, 0, 1, { kind: "tree", s: 0.9 });
        // the children's corner: a low table, four small stools
        const Kc = P.at(ac, min(c0 - 1.6, 6.8), 0, 1);
        Kc.cyl(0, 0, 0, 0.9, 0.46, 0xe8c23a, { seg: 14 }); Kc.cyl(0, 0, 0.46, 0.96, 0.03, 0xf4f2ea, { seg: 14 });
        for (let i = 0; i < 4; i++) Kc.cyl(Math.cos(i * PI / 2 + 0.6) * 0.8, Math.sin(i * PI / 2 + 0.6) * 0.8, 0, 0.3, 0.3, [0xb3342e, 0x2f5fa8, 0x2fa85f, 0xe87a3a][i], { seg: 10 });
        Kc.solid(-0.45, -0.45, 0.45, 0.45, 0, 0.5);
      }
    }
    // ---- THE CORRIDOR behind, the lift at one end and the stair's landing at the other
    finish(P, -Ti, c0 + T / 2, Ti, c1 - T / 2, "vinyl", 0xe9eeee, { mod: 3.4 });
    finish(P, cR + T / 2, c1 - T / 2, Ti, Q.S.v0, "vinyl", 0xe9eeee, { mod: 4 });
    // ---- THE ROOMS OFF IT: the workshop, two consulting suites, the staff room
    const kinds = [["lab", 1.0], ["exam", 1.0], ["exam", 1.0], ["staff", 0.85]];
    const tot = cR + Ti, ws = kinds.reduce(function (s, q) { return s + q[1]; }, 0), gaps = [], rooms = [];
    let a = -Ti;
    for (const q of kinds) { const wd = tot * q[1] / ws; rooms.push({ kind: q[0], a0: a, a1: a + wd, doorA: a + wd - 0.95 }); a += wd; }
    for (const R of rooms) gaps.push({ c: R.doorA, w: 0.95, leaf: { hinge: 1, side: 1, color: lk.leaf } });
    P.wallA(c1, -Ti, cR, gaps, WT);
    P.wallV(cR, c1, Bi, null, WT);
    for (let i = 0; i < rooms.length; i++) {
      const R = rooms[i];
      if (i) P.wallV(R.a0, c1, Bi, null, WT);
      U.plate(P.at(R.doorA - 0.8, c1 - T / 2, 0, -1), 0x2f3a4a, R.kind);
      const ctx = U.roomCtx(P, F, B, { ac: (R.a0 + R.a1) / 2, vWall: c1, dir: 1, W: Bi - c1 - T / 2, D: R.a1 - R.a0 - T, doorA: R.doorA, lk: lk, kind: R.kind, seed: 40 + i * 7, xl: i === 0, xr: false });
      try { if (R.kind === "exam") examSuite(ctx); else if (R.kind === "lab") lensLab(ctx); else U.ROOMS.staff(ctx); } catch (e) { if (window.console) console.warn("[optician] room " + R.kind, e); }
    }
    if (B.person) B.person({ x: F.X(-sw - (Ti - sw) / 2 - 0.2, 2.6 - 0.75), z: F.Z(-sw - (Ti - sw) / 2 - 0.2, 2.6 - 0.75), face: P.yaw(0, 1), job: "optician" });
  }

  /* ==========================================================================
     THE CITY SPEEDWAY OFFICE
     ========================================================================== */
  // a trophy: a block, a stem, the bowl, two handles
  function cup(L, r, f, y, s, col) {
    L.box(r, f, y, 0.16 * s, 0.07 * s, 0.16 * s, 0x1c1d20); L.cyl(r, f, y + 0.07 * s, 0.04 * s, 0.12 * s, col, { seg: 8 });
    L.cyl(r, f, y + 0.19 * s, 0.1 * s, 0.03 * s, col, { seg: 10 }); L.cyl(r, f, y + 0.22 * s, 0.2 * s, 0.2 * s, col, { seg: 12 });
    for (const e of [-1, 1]) L.box(r + e * 0.13 * s, f, y + 0.27 * s, 0.03 * s, 0.1 * s, 0.02 * s, col);
  }
  // the trophy case: a plinth, a glazed cabinet on it, two glass shelves, the cups, a light in its head
  function trophyCase(L) {
    L.box(0, 0, 0, 1.7, 0.7, 0.62, 0x24272c); L.box(0, 0, 0.7, 1.74, 0.04, 0.66, 0x3a3e46);
    for (const e of [-1, 1]) for (const g of [-1, 1]) L.box(e * 0.83, g * 0.29, 0.74, 0.04, 1.3, 0.04, 0x8a9098);
    L.box(0, 0, 2.04, 1.74, 0.1, 0.66, 0x24272c); L.box(0, 0, 2.03, 1.5, 0.012, 0.44, 0xfff0c0, { glow: true });
    L.box(0, 0, 0.74, 1.66, 1.3, 0.58, 0xcfe4ec, { glass: true });
    for (const y of [1.2, 1.62]) L.box(0, 0, y, 1.6, 0.012, 0.5, 0xdfeef2, { glass: true });
    cup(L, 0, 0, 0.75, 1.5, 0xe0b53a); cup(L, -0.52, 0.02, 0.75, 0.9, 0xc9ced4); cup(L, 0.52, 0.02, 0.75, 0.9, 0xb87a3a);
    cup(L, -0.4, 0, 1.215, 0.8, 0xe0b53a); cup(L, 0.4, 0, 1.215, 0.8, 0xe0b53a); cup(L, 0, 0, 1.635, 0.7, 0xc9ced4);
    L.solid(-0.87, -0.33, 0.87, 0.33, 0, 2.1);
  }
  // racing slicks stacked on a low dolly, a wheel gun laid on top
  function tyreStack(L) {
    L.box(0, 0, 0.06, 0.8, 0.04, 0.8, 0x6a6e76); for (const e of [-1, 1]) for (const g of [-1, 1]) K.castor(L, e * 0.3, g * 0.3, 0.07);
    for (let i = 0; i < 4; i++) { L.cyl(0, 0, 0.1 + i * 0.3, 0.68, 0.29, 0x16171a, { seg: 16 }); L.cyl(0, 0, 0.1 + i * 0.3 + 0.045, 0.4, 0.2, 0x8a9098, { seg: 12 }); L.cyl(0, 0, 0.1 + i * 0.3 + 0.1, 0.685, 0.03, i % 2 ? 0xe8c23a : 0xb3342e, { seg: 16 }); }
    L.box(0.05, 0, 1.3, 0.3, 0.08, 0.08, 0xb3342e); L.box(-0.08, 0, 1.2, 0.07, 0.12, 0.06, 0x2a2d31);
    L.solid(-0.36, -0.36, 0.36, 0.36, 0, 1.3);
  }
  // the circuit in relief on the wall (face at f = 0): a board, the tri-oval laid in short lengths, the start line, the pit lane inside it
  function trackMap(L, w) {
    const h = min(w * 0.52, L.P.H - 1.25), y0 = 1.0;
    L.box(0, 0.02, y0, w, h, 0.04, 0x141a22); L.box(0, 0.045, y0 + 0.04, w - 0.1, h - 0.08, 0.004, 0x1f4a2e);
    const N = 30, rx = w * 0.4, ry = h * 0.36, cy = y0 + h / 2;
    for (let i = 0; i < N; i++) {
      const t0 = i / N * 2 * PI, t1 = (i + 1) / N * 2 * PI;
      const p = function (t) { const k2 = 1 + 0.16 * Math.cos(3 * t); return [Math.cos(t) * rx * k2 * 0.9, cy + Math.sin(t) * ry * k2]; };
      const A = p(t0), Bp = p(t1);
      L.beam(A[0], 0.06, A[1], Bp[0], 0.06, Bp[1], 0.03, 0.09, 0x3a3e46);
    }
    L.box(0, 0.08, cy - ry * 1.16 - 0.06, 0.03, 0.12, 0.004, 0xf4f2ea);                                                  // the start line
    L.box(0, 0.065, cy - ry * 0.72, rx * 0.9, 0.04, 0.03, 0x55606e);                                                     // pit lane
    for (let i = 0; i < 6; i++) L.box(-rx * 0.36 + i * rx * 0.145, 0.065, cy - ry * 0.56, rx * 0.11, 0.07, 0.03, i % 2 ? 0xb3342e : 0x2f5fa8);   // the garages
    L.box(0, 0.05, y0 + h - 0.16, w * 0.4, 0.07, 0.004, 0xe0b53a);
  }
  // the board over the windows: runners in rows, each a number plate in its colour, a bar for the name, the odds lit
  function toteBoard(L, len) {
    const H = L.P.H, y0 = 2.26, h = min(0.74, H - y0 - 0.05), m = L.P.hand;
    L.box(0, 0.05, y0, len, h, 0.1, 0x16181b); L.box(0, 0.102, y0 + 0.03, len - 0.08, h - 0.06, 0.004, 0x0c0d0f);
    const cols = max(2, Math.floor(len / 2.6)), rows = max(2, Math.floor((h - 0.1) / 0.15)), TEAM = [0xc0392b, 0x1b6ec8, 0x2ba24a, 0xd66a2e, 0x6a2bd6, 0xe0a92e];
    for (let c2 = 0; c2 < cols; c2++) for (let r2 = 0; r2 < rows; r2++) {
      const r = m * (-len / 2 + (c2 + 0.5) * len / cols), y = y0 + h - 0.16 - r2 * 0.15, cw = len / cols;
      L.box(r - m * (cw / 2 - 0.22), 0.107, y, 0.2, 0.1, 0.004, TEAM[(c2 * rows + r2) % TEAM.length]);
      L.box(r - m * 0.1, 0.107, y + 0.02, cw - 1.2, 0.06, 0.004, 0xd8dce2);
      L.box(r + m * (cw / 2 - 0.34), 0.107, y, 0.34, 0.1, 0.004, 0xffb43c, { glow: true });
    }
  }
  function makeRaceway(b, kind, F) {
    const Q = base(F, 19, 19);
    if (!Q) return null;
    const Ti = Q.Ti, Bi = Q.Bi, L = Q.L;
    Q.VC = min(12.2, L ? L.v0 - 0.3 : 12.2, Bi - 7.5);                         // the counter wall
    if (Q.VC < 8.5) return null;
    const run = min(9.0, Q.colR + Ti - 5.0), ca = max(-1.0, min(1.0, (Q.colR - Ti) / 2 + 2.0));
    Q.ctr0 = ca - run / 2; Q.ctr1 = ca + run / 2;
    Q.counter = { a: ca, v: Q.VC + 0.05, len: run, deep: 0.8 };
    return Q;
  }
  function buildRaceway(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, VC = Q.VC, w0 = Q.w0, cR = Q.colR, S = Q.S, CT = Q.counter;
    const WALL = 0xdfe2e8, WT = { tint: WALL }, BLUE = 0x2f6fed, SEAT = 0x24304a;
    // ---- THE HALL
    finish(P, -Ti, w0, Ti, VC - T / 2, "vinyl", 0xd8dce6, { mod: 3.2 });
    P.box(F.doorA, w0 + 0.95, 0.002, 2.4, 0.012, 1.5, 0x2b2d31);
    const sp = CT.len / 3;
    const cEnd = S ? cR : Ti;
    // (the wall starts clear of a lift standing in that corner; the staff door is the first thing in it)
    const lo = (Q.L && Q.liftSide < 0 && Q.L.v0 < VC + 1.5) ? Q.L.a1 + 0.5 : -Ti;
    if (lo > -Ti + 0.2) P.wallA(VC, -Ti, lo, null, WT);
    K.counterWall(P, VC, lo, cEnd, [{ c: CT.a - sp, w: 2.0 }, { c: CT.a, w: 2.0 }, { c: CT.a + sp, w: 2.0, shut: true }],
      { tint: WALL, pub: -1, band: BLUE, top: 0x3a3e46, body: 0xcfd2d6, doors: [{ c: lo + 0.7, w: 0.9, leaf: { hinge: -1, side: 1, color: 0x8a8f96 } }] });
    toteBoard(P.at(CT.a, VC - T / 2, 0, -1), CT.len - 0.4);
    if (B.person) B.person({ x: F.X(CT.a - sp, VC + 1.15), z: F.Z(CT.a - sp, VC + 1.15), face: P.yaw(0, -1), job: "teller" });
    K.queueLine(P, [[CT.a - sp - 1.2, VC - 4.2], [CT.a - sp - 1.2, VC - 2.6], [CT.a - sp - 1.2, VC - 1.2], [CT.a + sp + 1.2, VC - 4.2, 1], [CT.a + sp + 1.2, VC - 2.6], [CT.a + sp + 1.2, VC - 1.2]], BLUE);
    // the circuit on the wall beside the windows, the trophies in front of it
    const m0 = lo + 1.5, m1 = CT.a - sp - 1.4, mapW = min(4.2, m1 - m0);
    if (mapW > 2.2) trackMap(P.at((m0 + m1) / 2, VC - T / 2, 0, -1), mapW);
    trophyCase(P.at(-Ti + 2.6, min(VC - 3.2, 6.4), 1, 0));
    tyreStack(P.at(Ti - 1.6, 2.2, 0, 1)); tyreStack(P.at(Ti - 2.7, 1.9, 0, 1));
    // seats facing the board, ledges to write a slip at, a screen each side on the ceiling
    const sa = F.doorA, rows = max(1, min(2, Math.floor((VC - 7.6) / 1.2)));
    for (let i = 0; i < rows; i++) for (const e of [-1, 1]) K.seatRow(P.at(sa + e * 2.9, VC - 5.6 - i * 1.2, 0, 1), 4, SEAT);
    K.writingDesk(P.at(min(cEnd - 1.6, CT.a + CT.len / 2 + 2.2), VC - 2.6, -1, 0), 1.8);
    K.writingDesk(P.at(Ti - 1.2, min(VC - 5.4, 6.6), -1, 0), 1.8);
    for (const e of [-1, 1]) if (P.tv) P.tv(CT.a + e * (CT.len / 2 + 0.4), VC - 1.9, 0, -1, { w: 1.0, mount: "ceiling" });
    K.ticketKiosk(P.at(-3.6, 2.0, 1, 0)); K.bin(P, -Ti + 0.5, VC - 0.6); K.bin(P, 2.4, w0 + 0.6);
    P.furn("planter", -Ti + 0.6, w0 + 0.7, 0, 1, { kind: "tree", s: 0.95 });
    // ---- THE STAIR behind its door
    if (S) {
      P.wallA(VC, cR, Ti, [{ c: (cR + Ti) / 2, w: 0.95, leaf: { hinge: 1, side: 1, color: 0x8a8f96 } }], WT);
      finish(P, cR + T / 2, VC + T / 2, Ti, S.v0, "vinyl", 0xd9d6cc, { mod: 4 });
      P.wallV(cR, VC, Bi, null, WT);
    }
    // ---- THE CASH OFFICE behind the windows
    finish(P, -Ti, VC + T / 2, cEnd - T / 2, Bi, "vinyl", 0xd9d6cc, { mod: 3.4, i: 0.55 });
    for (const e of [-1, 0]) P.furn("taskChair", CT.a + e * sp + 0.2, VC + 1.9, 0, -1, {});
    // the counting table in the middle: a top on a frame, the note counter, bundles, the coin trays
    { const Tb = P.at(CT.a, (VC + Bi) / 2 + 0.6, 0, -1);
      Tb.box(0, 0, 0.74, 2.4, 0.04, 1.0, 0x3a3e46); for (const e of [-1.1, 1.1]) for (const g of [-0.42, 0.42]) Tb.box(e, g, 0, 0.05, 0.74, 0.05, 0x6a6e76);
      Tb.box(-0.6, 0, 0.78, 0.3, 0.22, 0.26, 0xd0d4d8); Tb.box(-0.6, -0.132, 0.86, 0.2, 0.06, 0.004, 0x6fc3e8, { glow: true });
      for (let i = 0; i < 5; i++) Tb.box(0.1 + (i % 3) * 0.2, -0.2 + ((i / 3) | 0) * 0.2, 0.78, 0.16, 0.05 + (i % 2) * 0.03, 0.075, 0x6f9a6a);
      Tb.box(0.85, 0.1, 0.78, 0.34, 0.03, 0.24, 0x2a2d31);
      Tb.solid(-1.2, -0.5, 1.2, 0.5, 0, 0.78); Tb.furn("taskChair", 0.3, -0.95, 0, 1, {}); }
    // the safe and the key cabinet on the inside wall, the files beside them
    { const Sw = P.at(cEnd - T / 2 - 0.01, (VC + min(Bi, S ? S.v0 : Bi)) / 2 + 0.4, -1, 0);
      Sw.box(-0.9, 0.36, 0.06, 0.8, 1.3, 0.7, 0x2a3038); Sw.box(-0.9, 0.36, 0, 0.84, 0.06, 0.74, 0x14161a); Sw.box(-0.9, 0.716, 0.14, 0.68, 1.12, 0.012, 0x343c46);
      Sw.hcylF(-0.82, 0.73, 0.8, 0.03, 0.16, 0xb0b6c0, { seg: 14 }); Sw.box(-1.08, 0.73, 0.64, 0.03, 0.18, 0.03, 0xb0b6c0); Sw.solid(-1.32, 0, -0.48, 0.72, 0, 1.4);
      for (let i = 0; i < 2; i++) K.fileCab(Sw, 0.3 + i * 0.5); }
    // the race office desks along the back, under the windows: timing screens
    const bd = max(1, min(3, Math.floor((cEnd + Ti - 3) / 4.0)));
    for (let i = 0; i < bd; i++) P.furn("desk", -Ti + 2.4 + i * 4.0, Bi - 1.5, 0, -1, { len: 1.6, deep: 0.75 });
    // staff lockers on the counter wall's staff side, by their door
    P.furn("locker", cEnd - 1.3, VC + T / 2 + 0.27, 0, 1, { n: 3 });
  }

  /* ==========================================================================
     THE PUBLIC LIBRARY (no city lot deals one today; ?cfg_BLD_CIVIC_FORCE=library
     stands it). It was three pairs of brown boxes with coloured cubes on them
     against the side walls of a hall, two tables and a desk at the far wall.
     One room, as a library is, in zones: the issue desk inside the door, the
     catalogue, the papers and armchairs in the front corner, the stacks in
     rows end-on to the far side wall, reading tables with lamps on the
     stair's side, a workroom behind a door beside the stair.
     ========================================================================== */
  function makeLibrary(b, kind, F) {
    const Q = base(F, 19, 19);
    if (!Q) return null;
    Q.counter = { a: min(4.6, Q.colR - 2.4), v: 3.3, len: 3.4, deep: 0.8 };
    return Q;
  }
  function buildLibrary(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, w0 = Q.w0, cR = Q.colR, S = Q.S, CT = Q.counter;
    const WT = { tint: 0xe9e4da };
    finish(P, -Ti, w0, Ti, Bi, "carpet", 0x9ab09a, { mod: 3.2, i: 0.58, color: 0xffe9c8, skip: function (a, v) { return !!(S && a > cR && v > S.v0 - 1.5); } });
    P.box(F.doorA, w0 + 0.9, 0.002, 2.2, 0.012, 1.4, 0x2b2d31);
    // the issue desk, the returns trolley beside it, two catalogue screens on a standing desk
    K.serviceDesk(P.at(CT.a, CT.v, 0, -1), CT.len, { body: 0x5d4330, top: C.oak, band: C.brass });
    P.furn("taskChair", CT.a - 0.6, CT.v + 0.9, 0, -1, {});
    { const Tr = P.at(CT.a - CT.len / 2 - 0.8, CT.v + 0.2, 0, -1); for (const e of [-1, 1]) for (const g of [-1, 1]) K.castor(Tr, e * 0.36, g * 0.2, 0.08);
      let ts = 77; const trnd = function () { ts = (Math.imul(ts, 1664525) + 1013904223) >>> 0; return ts / 4294967296; };
      for (let i = 0; i < 3; i++) { Tr.box(0, 0, 0.1 + i * 0.4, 0.84, 0.03, 0.46, C.oak); K.volumes(Tr, -0.38, 0.1 + i * 0.13, 0.13 + i * 0.4, 0.2, 0.36, trnd, true, false); }
      for (const e of [-0.41, 0.41]) Tr.box(e, 0, 0.1, 0.03, 1.1, 0.46, C.oak); Tr.solid(-0.44, -0.25, 0.44, 0.25, 0, 1.2); }
    { const Ct = P.at(-1.9, 5.6, 0, -1); Ct.box(0, 0, 1.0, 1.6, 0.04, 0.5, C.oak); for (const e of [-0.74, 0.74]) Ct.box(e, 0, 0, 0.05, 1.0, 0.44, 0x6a6e76);
      for (const e of [-0.4, 0.4]) { Ct.box(e, 0.05, 1.06, 0.4, 0.28, 0.03, C.dark); Ct.box(e, 0.033, 1.075, 0.36, 0.24, 0.004, C.screen, { glow: true, screen: e < 0 ? "login" : "desk" }); Ct.box(e, -0.14, 1.04, 0.34, 0.016, 0.12, 0x2a2d31); }
      Ct.solid(-0.8, -0.25, 0.8, 0.25, 0, 1.05); }
    // the papers: armchairs round a low table in the front corner, the day's papers on a rack
    const pa = -Ti + 3.0;
    P.furn("coffee", pa, 3.4, 0, 1, { len: 1.2, deep: 0.7 });
    P.furn("armchair", pa - 1.5, 3.4, 1, 0, {}); P.furn("armchair", pa + 1.5, 3.4, -1, 0, {}); P.furn("armchair", pa, 5.0, 0, -1, {});
    newsRack(P.at(-Ti + 0.5, 5.6, 1, 0));
    P.furn("planter", -Ti + 0.6, w0 + 0.6, 0, 1, { kind: "tree", s: 0.95 });
    // the stacks: rows end-on to the far side wall, an aisle between each, a cross aisle down the middle of them
    const st0 = 7.6, sl = min(4.4, (Ti - 2.0) / 2 - 0.5);
    for (let v = st0, i = 0; v < Bi - 1.0; v += 2.3, i++) for (let k = 0; k < 2; k++) {
      const a = -Ti + 0.9 + sl / 2 + k * (sl + 1.3);
      U.bookStack(P.at(a, v, 0, -1), sl, 11 + i * 2 + k); U.bookStack(P.at(a, v, 0, 1), sl, 12 + i * 2 + k);
    }
    // reading tables with lamps on the stair's side of the room
    const ta = (0.6 + cR) / 2 + 0.6, vEnd = S ? S.v0 - 2.6 : Bi - 2.0;
    for (let v = 8.2; v < vEnd + 0.01; v += 3.4) {
      P.furn("table", ta, v, 0, 1, { len: min(3.2, cR - 2.0), deep: 1.1, seats: 6 });
      for (const e of [-0.7, 0.7]) { P.cyl(ta + e, v, 0.745, 0.12, 0.02, C.brass, { seg: 10 }); P.cyl(ta + e, v, 0.765, 0.02, 0.26, C.brass, { seg: 6 }); P.box(ta + e, v, 1.02, 0.34, 0.08, 0.14, 0x1f6b43); P.box(ta + e, v, 1.015, 0.28, 0.008, 0.09, 0xfff0c0, { glow: true }); }
    }
    // the workroom on the stair's side at the front: a wall, a door, a desk, books waiting on a trolley shelf
    if (S && !(Q.L && Q.liftSide > 0)) {                            // (not round a lift standing on that wall)
      const wv0 = w0 + 5.6, wv1 = Q.M ? Q.M.v0 - 0.4 : S.v0 - 1.8;
      if (wv1 - wv0 > 3.4) {
        P.wallV(cR + 0.6, wv0, wv1, [{ c: wv0 + 1.0, w: 0.9, leaf: { hinge: 1, side: 1, color: C.oak } }], WT); P.wallA(wv0, cR + 0.6, Ti, null, WT); P.wallA(wv1, cR + 0.6, Ti, null, WT);
        P.furn("desk", (cR + 0.6 + Ti) / 2 + 0.3, wv1 - 1.5, 0, -1, { len: 1.5, deep: 0.75 });
        K.shelving(P.at(cR + 0.6 + T / 2 + 0.01, (wv0 + wv1) / 2 + 0.9, 1, 0), min(2.2, wv1 - wv0 - 2.6), "file", 9);
      }
    }
    K.wallClock(P.at(CT.a, w0 + 0.01, 0, 1), 2.6, 2.5);
    if (B.person) B.person({ x: F.X(ta, 8.2 + 0.97), z: F.Z(ta, 8.2 + 0.97), face: P.yaw(0, -1), job: "reader" });
  }
  /* ==========================================================================
     ENGINE CO. 7 (no city lot deals one today; ?cfg_BLD_CIVIC_FORCE=firestation
     stands it). What stood in it was a paint strip, coats and boots as boxes
     on a slab and a square brass stick (deleted from city/buildings.js). A
     fire house's ground floor is its apparatus bay: two engine bays painted
     on the sealed slab, the exhaust rail and its drop over each, the turnout
     gear on open racks down one side, hose and breathing sets on the other,
     the pole in the bay's back corner. Across the back: the day room and
     its kitchen, the toilets, the watch office with its window on the bay
     (the house watch is the clerk), the stair behind its door.
     ========================================================================== */
  // one set of turnout gear on a rack bay (front +f): the helmet on the shelf,
  // the coat on its hook, the trousers pushed down over the boots
  function turnout(L, r, seed) {
    const TAN = 0xb89a5c, TAND = 0x9c8248, REF = 0xd8dcd0, YEL = 0xd8c040;
    const SIX = { seg: 6 }, HAT = seed % 3 ? 0x1c1d20 : YEL, sw = ((seed * 7) % 5 - 2) * 0.008;
    L.body([[1.845, r, 0.27, 0.15, 0.2], [1.86, r, 0.27, 0.152, 0.202], [1.87, r, 0.24, 0.118, 0.142], [1.93, r, 0.24, 0.112, 0.135], [1.985, r, 0.235, 0.08, 0.1], [2.01, r, 0.23, 0.01, 0.02]], HAT);      // the helmet: brim, shell
    L.box(r, 0.24, 1.88, 0.022, 0.135, 0.25, HAT); L.box(r, 0.386, 1.885, 0.075, 0.09, 0.008, seed % 3 ? REF : 0x1c1d20);                                                  // its comb, the shield on the front
    // the coat on its hook: hem, waist, chest, shoulders, collar; sleeves hanging; three bright bands round it
    const W = [[1.0, r + sw, 0.25, 0.232, 0.095], [1.12, r + sw, 0.25, 0.225, 0.1], [1.32, r, 0.25, 0.212, 0.1], [1.48, r, 0.25, 0.215, 0.098], [1.57, r, 0.24, 0.185, 0.08], [1.625, r, 0.23, 0.1, 0.062], [1.7, r, 0.23, 0.085, 0.06]];
    L.body(W, TAN, { seg: 8 }); L.box(r, 0.338, 1.03, 0.05, 0.52, 0.03, TAND);
    for (const y of [1.06, 1.34]) L.body([[y, r + sw * 0.6, 0.25, 0.232, 0.103], [y + 0.055, r + sw * 0.6, 0.25, 0.23, 0.103]], REF, SIX);
    for (const e of [-1, 1]) { L.body([[1.0, r + e * 0.262, 0.28, 0.048, 0.056], [1.06, r + e * 0.262, 0.275, 0.05, 0.058], [1.3, r + e * 0.246, 0.255, 0.055, 0.066], [1.5, r + e * 0.205, 0.245, 0.06, 0.074], [1.585, r + e * 0.155, 0.24, 0.045, 0.05]], TAND, SIX); L.body([[1.09, r + e * 0.261, 0.274, 0.0535, 0.062], [1.14, r + e * 0.258, 0.27, 0.0545, 0.063]], REF, SIX); }
    for (const e of [-0.09, 0.09]) {                                                                                      // the boots, the trousers pushed down in folds over them
      L.body([[0.0, r + e, 0.34, 0.058, 0.145], [0.05, r + e, 0.34, 0.06, 0.148], [0.1, r + e, 0.32, 0.055, 0.125], [0.15, r + e, 0.28, 0.056, 0.075], [0.32, r + e, 0.27, 0.066, 0.08]], 0x16171a, SIX); L.body([[0.0, r + e, 0.34, 0.062, 0.15], [0.022, r + e, 0.34, 0.062, 0.15]], 0x3a3c40, SIX);
      L.body([[0.26, r + e, 0.27, 0.082, 0.098], [0.3, r + e, 0.27, 0.098, 0.115], [0.33, r + e, 0.27, 0.084, 0.1], [0.37, r + e, 0.27, 0.1, 0.112], [0.41, r + e, 0.27, 0.085, 0.1], [0.455, r + e, 0.27, 0.094, 0.104]], TAN, SIX); }
  }
  function gearRack(L, len, seed) {
    const n = max(2, Math.floor(len / 0.62)), w = n * 0.62;
    for (let i = 0; i <= n; i++) { const r = -w / 2 + i * 0.62; L.box(r, 0.26, 0, 0.04, 2.1, 0.5, 0x5a6068); }
    L.box(0, 0.26, 1.78, w + 0.04, 0.03, 0.5, 0x6a7078); L.box(0, 0.26, 0.48, w + 0.04, 0.03, 0.5, 0x6a7078);          // the helmet shelf, the boot shelf
    L.box(0, 0.04, 1.6, w, 0.04, 0.04, 0x8a9098);                                                                       // the hook rail
    for (let i = 0; i < n; i++) turnout(L, -w / 2 + (i + 0.5) * 0.62, seed + i);
    L.solid(-w / 2, 0, w / 2, 0.52, 0, 2.1);
  }
  // a wall rack of hose: brackets, the rolled lengths lying in them, couplings showing
  function hoseRack(L, len) {
    const n = max(2, Math.floor(len / 0.62));
    for (const e of [-1, 1]) L.box(e * (len / 2 - 0.05), 0.02, 0.0, 0.05, 1.2, 0.04, 0x8a9098);
    for (const y of [0.32, 0.86]) {
      L.box(0, 0.22, y - 0.05, len, 0.03, 0.44, 0x8a9098);
      for (let i = 0; i < n; i++) { const r = -len / 2 + (i + 0.5) * len / n; const hc = i % 2 ? 0xb8412f : 0xc9ced4, hd = i % 2 ? 0x8a2c20 : 0x9aa0a6; L.hcylF(r, 0.24, y + 0.235, 0.09, 0.5, hc, { seg: 18 }); for (let k = 0; k < 6; k++) L.hcylF(r, 0.2865 + k * 0.0012, y + 0.235, 0.004, 0.48 - k * 0.062, k % 2 ? hc : hd, { seg: 16 }); L.hcylF(r, 0.31, y + 0.235, 0.05, 0.085, 0xc9a24a, { seg: 12 }); }
    }
    L.solid(-len / 2, 0, len / 2, 0.46, 0, 1.3);
  }
  // breathing sets on a low stand against the wall: the frame, each set's back
  // plate with its bottle, the mask bag hung on the rail below
  function scbaRack(L, n) {
    const w = n * 0.5;
    for (const e of [-1, 1]) L.box(e * (w / 2 + 0.02), 0.2, 0, 0.04, 1.0, 0.4, 0x5a6068);
    L.box(0, 0.2, 0.36, w + 0.08, 0.03, 0.4, 0x6a7078); L.box(0, 0.04, 0.9, w + 0.08, 0.04, 0.04, 0x8a9098);
    for (let i = 0; i < n; i++) {
      const r = -w / 2 + (i + 0.5) * 0.5;
      L.box(r, 0.1, 0.4, 0.3, 0.58, 0.06, 0x1c1d20); L.cyl(r, 0.2, 0.39, 0.18, 0.56, 0xc9ced4, { seg: 12 }); L.cyl(r, 0.2, 0.95, 0.06, 0.07, 0x2a2d31, { seg: 8 });
      L.box(r, 0.3, 0.12, 0.22, 0.22, 0.16, 0x2a2d31);
    }
    L.solid(-w / 2, 0, w / 2, 0.42, 0, 1.02);
  }
  function makeFirestation(b, kind, F) {
    const Q = base(F, 19, 19);
    if (!Q || !Q.S) return null;
    const Ti = Q.Ti, Bi = Q.Bi;
    Q.pole = U.firePole(Q);
    Q.VB = Q.pole.VB;
    // THE BAYS STAND BEHIND THE ENGINE DOORS (city/buildings.js apparatusBays,
    // on the record): the same centre lines and widths, so an engine parked
    // in a bay drives straight out of its door
    const AP = b && b.apparatus && b.apparatus.bays && b.apparatus.bays.length === 2 ? b.apparatus.bays : null;
    Q.ab = AP ? Math.abs(AP[1].t) : min(3.1, Ti * 0.4);
    Q.bw = AP ? AP[1].w + 0.1 : 3.8;
    // an engine is 9 m: its nose 1.2 m in from the door, its tail 0.6 m
    // short of the back rooms' wall
    if (Q.VB < F.wt + 11.0) return null;
    Q.WO = min(5.0, max(4.0, (Q.colR + Ti) * 0.22));                         // the watch office
    Q.tk0 = Q.colR - Q.WO;
    Q.wcW = 3.4; Q.wc0 = Q.tk0 - Q.wcW - T / 2;
    if (Q.VB < 12 || Q.wc0 + Ti < 6.4) return null;
    Q.counter = { a: (Q.tk0 + Q.colR) / 2 + 0.3, v: Q.VB + 0.05, len: 1.8, deep: 0.8 };
    return Q;
  }
  function buildFirestation(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, VB = Q.VB, w0 = Q.w0, cR = Q.colR, S = Q.S, CT = Q.counter, H = P.H;
    const WALL = 0xe9e4da, WT = { tint: WALL }, RED = 0xb8412f, YEL = 0xe0c03a;
    // ---- THE BAY
    finish(P, -Ti, w0, Ti, VB - T / 2, "concrete", 0xbfc2c4, { mod: 4.0, i: 0.6 });
    const bw = Q.bw, ab = Q.ab, bv0 = w0 + 0.7, bv1 = VB - 1.0;
    // where an engine stands in its bay (city/firehouse.js parks it there):
    // the rear axle 1.5 m behind its middle, the chock just behind the wheels
    const ec = w0 + 5.7, chock = ec + 1.5 + 0.62;
    for (const e of [-1, 1]) {
      const a = e * ab;
      for (const s of [-1, 1]) P.box(a + s * bw / 2, (bv0 + bv1) / 2, 0.003, 0.12, 0.006, bv1 - bv0, YEL);            // the bay lines
      P.box(a, bv0 + 0.9, 0.003, bw - 0.3, 0.006, 1.6, RED);                                                         // KEEP CLEAR at the door
      for (let i = 0; i < 4; i++) P.box(a - bw / 2 + 0.55 + i * 0.9, bv0 + 0.9, 0.004, 0.18, 0.006, 1.5, 0xf2f2ee);
      // the stop: a chock bar for the rear wheels (a low kerb the tyres touch,
      // never a wall in the way); the exhaust rail overhead, behind the raised
      // door's leaves, with its drop at the engine's tail pipe
      P.box(a, chock, 0, 1.8, 0.1, 0.22, YEL);
      const r0 = w0 + 4.9, r1 = bv1 - 0.5;
      P.box(a, (r0 + r1) / 2, H - 0.2, 0.16, 0.12, r1 - r0, 0x8a9098);
      for (const vv of [r0 + 0.3, r1 - 0.3]) P.box(a, vv, H - 0.08, 0.06, 0.08, 0.06, 0x6a7078);
      const dv = min(ec + 4.8, VB - 1.2);                                                                     // (just behind the tail, clear of the body)
      P.box(a, dv, H - 0.34, 0.22, 0.14, 0.3, 0x2a2d31); P.cyl(a, dv, 1.55, 0.16, H - 1.9, 0x2a2d31, { seg: 10 });   // the trolley, the hose drop
      P.cyl(a, dv, 1.25, 0.22, 0.3, RED, { seg: 10 });                                                                // its boot (the tail pipe goes in here)
    }
    P.light(-ab, (bv0 + bv1) / 2, { kind: "strip", r: 7, i: 0.6, along: "v" }); P.light(ab, (bv0 + bv1) / 2, { kind: "strip", r: 7, i: 0.6, along: "v" });
    // the gear down the side with no lift on it; hose and breathing sets on the other
    const gs = Q.liftSide > 0 ? -1 : (Q.liftSide < 0 ? 1 : -1), os = -gs, L = Q.L;
    // (the racks stand in rows end-on to that wall, back to back, an aisle
    //  between: never along the windows)
    { const rl = min(3.2, Ti - ab - bw / 2 - 1.4), ra = gs * (Ti - 0.6 - rl / 2);
      if (rl > 1.8) for (let i = 0, v = w0 + 2.2; i < 3 && v < VB - 3.4; i++, v += 2.6) {
        gearRack(P.at(ra, v - 0.27, 0, -1), rl, 3 + i * 9); gearRack(P.at(ra, v + 0.27, 0, 1), rl, 7 + i * 9);
      } }
    { const v0 = w0 + 1.4, v1 = (L && Q.liftSide === os) ? L.v0 - 0.5 : VB - 3.0;
      if (v1 - v0 > 2.6) hoseRack(P.at(os * (Ti - 0.01), v0 + min(3.0, v1 - v0 - 0.4) / 2 + 0.1, -os, 0), min(3.0, v1 - v0 - 0.4));
      const sv0 = (L && Q.liftSide === os) ? L.v1 + 0.5 : v0 + 3.6;
      if (VB - 2.4 - sv0 > 2.2) scbaRack(P.at(os * (Ti - 0.01), sv0 + 1.1, -os, 0), 4); }
    // the pole into the back corner of the bay: the brass pole, the cushion ring round its foot
    P.cyl(Q.pole.a, Q.pole.v, 0, 0.1, H, 0xc9a24a, { seg: 12 }); P.cyl(Q.pole.a, Q.pole.v, 0, 1.4, 0.08, RED, { seg: 20 });
    P.solid(Q.pole.a - 0.06, Q.pole.v - 0.06, Q.pole.a + 0.06, Q.pole.v + 0.06, 0, H);
    K.bin(P, -Ti + 0.5, w0 + 0.6); K.wallClock(P.at(0, VB - T / 2, 0, -1), 0, 2.6);
    // ---- THE BACK: day room | toilets | the watch office's window | the stair
    P.wallA(VB, -Ti, Q.tk0, [{ c: (-Ti + Q.wc0) / 2, w: 1.6, h: 2.2 }, { c: Q.wc0 + 0.75, w: 0.95, leaf: { hinge: 1, side: 1, color: 0xd8d2c4 } }], WT);
    K.counterWall(P, VB, Q.tk0, cR, [{ c: CT.a, w: CT.len }], { tint: WALL, pub: -1, band: RED, top: 0x3a3e46, body: 0xcfd2d6, doors: [{ c: Q.tk0 + 0.6, w: 0.85, leaf: { hinge: -1, side: 1, color: 0x8a8f96 } }] });
    P.wallA(VB, cR, Ti, [{ c: (cR + Ti) / 2, w: 0.95, leaf: { hinge: 1, side: 1, color: 0x8a8f96 } }], WT);
    finish(P, cR + T / 2, VB + T / 2, Ti, S.v0, "vinyl", 0xd9d6cc, { mod: 4 });
    P.wallV(cR, VB, Bi, null, WT); P.wallV(Q.wc0, VB, Bi, null, WT); P.wallV(Q.tk0, VB, Bi, null, WT);
    // the day room: the kitchen on the back wall, the table, the sofas round the TV
    finish(P, -Ti, VB + T / 2, Q.wc0 - T / 2, Bi, "vinyl", 0xd8d0c0, { mod: 3.4, i: 0.6 });
    const dw = Q.wc0 + Ti;
    U.kitchenette(P.at(-Ti + min(3.6, dw * 0.45) / 2 + 0.2, Bi - 0.01, 0, -1), min(3.6, dw * 0.45));
    P.furn("table", -Ti + min(3.6, dw * 0.45) / 2 + 0.3, Bi - 3.1, 1, 0, { len: 2.4, deep: 1.0, seats: 8 });
    const sa = Q.wc0 - min(2.4, dw * 0.3);
    P.furn("sofa", sa, VB + 1.2, 0, 1, { len: 2.2 }); P.furn("armchair", Q.wc0 - 0.7, VB + 2.9, -1, 0, {});
    P.furn("coffee", sa, VB + 2.6, 0, 1, { len: 1.1, deep: 0.6 });
    if (P.tv) P.tv(sa, Bi - 0.12, 0, -1, { w: 1.2 });
    // the toilets
    const wcx = U.roomCtx(P, F, B, { ac: (Q.wc0 + Q.tk0) / 2, vWall: VB, dir: 1, W: Bi - VB - T / 2, D: Q.tk0 - Q.wc0 - T, doorA: Q.wc0 + 0.75,
      lk: { wall: WALL, room: "tile", rtint: 0xe9eef0, leaf: 0xd8d2c4 }, kind: "wc", seed: 5, xl: false, xr: false });
    try { U.ROOMS.wc(wcx); } catch (e) { if (window.console) console.warn("[fire station] wc", e); }
    // the watch office: the house watch at the window, the radio desk, the run board, the alarm printer
    finish(P, Q.tk0 + T / 2, VB + T / 2, cR - T / 2, Bi, "vinyl", 0xd9d6cc, { mod: 3.4, i: 0.55 });
    P.furn("taskChair", CT.a, VB + 1.2, 0, -1, {});
    { const Dk = P.at((Q.tk0 + cR) / 2, Bi - 1.0, 0, -1);
      Dk.box(0, 0, 0.72, min(2.4, Q.WO - 1.2), 0.04, 0.8, 0x3a3e46); for (const e of [-1, 1]) Dk.box(e * (min(2.4, Q.WO - 1.2) / 2 - 0.05), 0, 0, 0.05, 0.72, 0.74, 0x2a2d31);
      Dk.box(-0.5, 0.2, 0.76, 0.5, 0.14, 0.3, 0x1c1e22); Dk.box(-0.5, 0.05, 0.8, 0.4, 0.06, 0.004, 0x58e0a0, { glow: true });   // the base station radio
      Dk.cyl(-0.3, 0.1, 0.76, 0.012, 0.3, 0x1c1e22, { seg: 6 }); Dk.box(0.4, 0.2, 0.76, 0.5, 0.32, 0.04, C.dark); Dk.box(0.4, 0.178, 0.775, 0.46, 0.28, 0.004, C.screen, { glow: true, screen: "map" });
      Dk.box(0, 0.36, 1.2, min(2.2, Q.WO - 1.4), 0.9, 0.03, 0xf2f2ee);                                                  // the run board over it
      for (let i = 0; i < 5; i++) Dk.box(-0.6 + i * 0.3, 0.37, 1.35 + (i % 3) * 0.22, 0.22, 0.12, 0.004, i % 2 ? RED : 0x2f5fa8);
      Dk.solid(-1.2, -0.4, 1.2, 0.4, 0, 0.76); Dk.furn("taskChair", 0, -0.85, 0, 1, {}); }
  }
  CR.extra.library = { make: makeLibrary, build: buildLibrary };
  CR.extra.firestation = { make: makeFirestation, build: buildFirestation };
  CR.extra.transit = { make: makeTransit, build: buildTransit };
  CR.extra.eyewear = { make: makeEyewear, build: buildEyewear };
  CR.extra.raceway = { make: makeRaceway, build: buildRaceway };

  /* ==========================================================================
     THE BANK'S OFFICE FLOOR (city/bank.js CBZ.bankUpperFloor lays its rooms
     with interior_programs.js's own programs): its finish. It had none, so
     the open office sat under the bare slab on the bare slab.
     ========================================================================== */
  if (CBZ.fitoutPlan) CBZ.fitoutPlan("bankupper", function (B) {
    if (CBZ.fitoutWork && CBZ.fitoutWork.bankRooms) CBZ.fitoutWork.bankRooms(B);
    const b = B.b, wt = b.wt != null ? b.wt : 0.4;
    const x0 = -b.w / 2 + wt, x1 = b.w / 2 - wt, z0 = -b.d / 2 + wt, z1 = b.d / 2 - wt;
    B.plane(x0, z0, x1, z1, B.fy, "carpet", 0x8f9aa8, { cell: 1.0 });
    B.plane(x0, z0, x1, z1, B.ceil - 0.012, "ceiling", 0xffffff, { down: true, cell: 1.2 });
    const nx = max(1, Math.round((x1 - x0) / 3.0)), nz = max(1, Math.round((z1 - z0) / 3.0));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = x0 + (i + 0.5) * (x1 - x0) / nx, z = z0 + (j + 0.5) * (z1 - z0) / nz;
      if ((i + j) & 1) B.fixture(x, z, { kind: "panel" }); else B.light(x, z, { kind: "panel", r: 6.2, i: 0.55 });
    }
  });
})();
