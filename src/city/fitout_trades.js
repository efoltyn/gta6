/* ============================================================
   city/fitout_trades.js — THE WORKING ROOMS OF THE EVERYDAY TRADES.

   Called from fitout_work.js planShop (the lazy shop fit-out), in the same
   door frame F it uses: u runs along the door wall (the tangent), v runs in
   from the door wall's outer face. Everything draws through the fit-out
   builder B (merged buckets, baked light, colliders that die with the floor).

   What was there before (layout + fake-3D sweep, 2026-12-05):
     - THE DINER (kind "food") was a 23 m hall: a counter with three menu
       boards and nothing behind it, two gondolas of groceries in the middle
       and four little booth tables by the front windows. No kitchen, no
       dining room, no toilet.
     - THE GYM was four benches and three floor mats in the same hall.
     - A TOWN BAR was a brown counter in an empty hall.

   What this file stands:
     dinerKitchen  a short-order line on the back wall behind the counter:
                   reach-in fridge, prep table, flat-top griddle, twin fryer
                   with baskets, four-burner range, three-bowl sink, a hood
                   over the hot side, tile behind it; a pass shelf with a heat
                   lamp and a ticket rail on the counter.
     dinerRoom     red vinyl booths down both side walls (bench, back,
                   pedestal table, condiments), and tables with chairs in
                   the middle, aisles kept clear to the door and the till.
     gymFloor      a row of treadmills at the front glass, power racks with
                   loaded bars, a cable tower.
     barRoom       a back bar (lit fridges, mirror, bottle shelves), a tap
                   tower and drip tray on the counter, a foot rail and
                   stools, a pool table and tables with chairs.

   Every piece checks its footprint (ctx.free) and files it (ctx.take) in
   planShop's occupancy ledger, so nothing lands in the stair core, the
   stockroom, the restrooms or the shelving.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const ST = 0xc3c8cc, STD = 0x969da3, DK = 0x2a2c30, BLK = 0x161719, WIRE = 0x8d9398;
  const CHROME = 0xd4d8dc, IRON = 0x2b2e33;

  /* A PIECE in the shop frame: origin (u, v), facing (fu, fv) (a unit along
     u or v). Local x = right, z = forward, y = up from the finished floor. */
  function Piece(B, F, u, v, fu, fv) {
    const ru = -fv, rv = fu;
    const P = {
      u: function (x, z) { return u + ru * x + fu * z; },
      v: function (x, z) { return v + rv * x + fv * z; },
      box: function (x, yb, z, w, h, d, col, o) {
        const du = Math.abs(ru) * w + Math.abs(fu) * d, dv = Math.abs(rv) * w + Math.abs(fv) * d;
        return F.box(B, P.u(x, z), P.v(x, z), B.fy + yb, du, h, dv, col, o);
      },
      cyl: function (x, yb, z, r, h, col, o) {
        return P.box(x, yb, z, 2 * r, h, 2 * r, col, Object.assign({ shape: "cyl", seg: 10 }, o || {}));
      },
      // a round bar lying along the piece's own x ("x") or z ("z"), centre y
      rod: function (x, y, z, len, r, axis, col, seg) {
        const cu = P.u(x, z), cv = P.v(x, z);
        const du = axis === "x" ? ru : fu, dv = axis === "x" ? rv : fv;
        const bx = du * F.ax + dv * F.nx;                         // its direction in building x
        return B.box(F.x(cu, cv), B.fy + y, F.z(cu, cv), len, 2 * r, 2 * r, col,
          { shape: "hcyl", yaw: Math.abs(bx) > 0.5 ? 0 : Math.PI / 2, seg: seg || 10 });
      },
      // a clock's hands (core/clockface.js): the face centre (x, z) at height y over the floor, looking out of the piece's front
      hang: function (x, y, z, o) {
        if (!B.hang || F.ax == null) return null;
        const cu = P.u(x, z), cv = P.v(x, z);
        return B.hang(F.x(cu, cv), B.fy + y, F.z(cu, cv), Math.atan2(fu * F.ax + fv * F.nx, fu * F.az + fv * F.nz), o);
      },
      // a painted sheet on the piece's front: its centre, its size, a decal (city/fitout.js) and the cell of it
      sheet: function (x, y, z, w, h, id, uvr, o) {
        if (!B.decalWall || F.ax == null) return false;
        const cu = P.u(x, z), cv = P.v(x, z), k = o && o.back ? -1 : 1;
        return B.decalWall(id, F.x(cu, cv), B.fy + y, F.z(cu, cv), w, h, k * (fu * F.ax + fv * F.nx), k * (fu * F.az + fv * F.nz), 0.8, uvr);
      },
      // a bar between two points of the piece
      bar: function (x0, y0, z0, x1, y1, z1, t, col, o) {
        const u0 = P.u(x0, z0), v0 = P.v(x0, z0), u1 = P.u(x1, z1), v1 = P.v(x1, z1);
        return B.beam(F.x(u0, v0), B.fy + y0, F.z(u0, v0), F.x(u1, v1), B.fy + y1, F.z(u1, v1), t, (o && o.w) || t, col, o);
      },
      // a collider over the local rect x0..x1, z0..z1, from the floor to h
      solid: function (x0, x1, z0, z1, h) {
        const ua = P.u(x0, z0), ub = P.u(x1, z1), va = P.v(x0, z0), vb = P.v(x1, z1);
        const R = F.rect(Math.min(ua, ub), Math.min(va, vb), Math.max(ua, ub), Math.max(va, vb));
        return B.solid(R.x0, R.x1, R.z0, R.z1, B.fy, B.fy + h);
      },
      // the local rect as a building-local rect (for the ledger)
      rect: function (x0, x1, z0, z1) {
        const ua = P.u(x0, z0), ub = P.u(x1, z1), va = P.v(x0, z0), vb = P.v(x1, z1);
        return F.rect(Math.min(ua, ub), Math.min(va, vb), Math.max(ua, ub), Math.max(va, vb));
      },
    };
    return P;
  }
  function legs(P, w, d, h, r, col, inset) {
    const ix = w / 2 - (inset || 0.05), iz = d / 2 - (inset || 0.05);
    for (const a of [-1, 1]) for (const c of [-1, 1]) P.cyl(a * ix, 0, c * iz, r || 0.022, h, col || STD);
  }
  function seatAt(B, x, z, face, kind, cushion) {
    if (!CBZ.propRegisterSeat) return null;
    const wx = B.ox + x, wz = B.oz + z;
    const near = CBZ.propNearestSeat ? CBZ.propNearestSeat(wx, wz, 0.2, B.fy) : null;
    if (near) return near;
    return CBZ.propRegisterSeat(wx, B.fy, wz, face, kind, null, { cushion: cushion, floorBelow: 0 });
  }
  function furnSeats(B, r) {
    const out = [];
    if (!r || !r.seats || !r.seats.length) return out;
    for (let i = 0; i < r.seats.length; i++) {
      const s = r.seats[i];
      if (!s) continue;
      const rec = s.rec || (CBZ.propNearestSeat ? CBZ.propNearestSeat(s.x, s.z, 0.25, B.fy) : null);
      if (!rec) continue;
      out.push({ x: s.x - B.ox, z: s.z - B.oz, face: s.face != null ? s.face : (s.yaw || 0), rec: rec });
    }
    return out;
  }
  const PATRON_ARCHS = ["worker", "resident", "professional", "laborer"];
  function pickFromBucket(B, groups, used, salt, pickedRecs) {
    const n = groups.length;
    if (!n || used.size >= n) return null;
    const start = Math.floor(B.h(salt, n, 0xd1a0) * n) % n;
    const step = n >= 3 ? 2 : 1;
    let gi = -1;
    for (let t = 0; t < n; t++) {
      const cand = (start + t * step) % n;
      if (!used.has(cand)) { gi = cand; break; }
    }
    if (gi < 0) {
      for (let t = 0; t < n; t++) {
        const cand = (start + t) % n;
        if (!used.has(cand)) { gi = cand; break; }
      }
    }
    if (gi < 0) return null;
    used.add(gi);
    const g = groups[gi];
    if (!g || !g.length) return null;
    const s0 = Math.floor(B.h(g[0].x, g[0].z, 0xd1b0 + salt + used.size) * g.length) % g.length;
    for (let k = 0; k < g.length; k++) {
      const st = g[(s0 + k) % g.length];
      if (st && st.rec && !pickedRecs.has(st.rec)) {
        pickedRecs.add(st.rec);
        return st;
      }
    }
    return null;
  }
  function postPatrons(B, picks, salt) {
    if (!B.person || !picks.length) return 0;
    let posted = 0;
    for (let i = 0; i < picks.length; i++) {
      const st = picks[i];
      if (!st || !st.rec) continue;
      if (B.person({
        x: st.x, z: st.z, face: st.face,
        job: "patron", seat: st.rec,
        opts: {
          archetype: PATRON_ARCHS[i % PATRON_ARCHS.length],
          wealth: 0.28 + B.h(st.x, st.z, salt + i) * 0.32,
          aggr: 0.08,
        },
      })) posted++;
    }
    return posted;
  }

  /* ======================================================================
     THE DINER'S KITCHEN LINE. Units stand with their backs to the back wall
     (v = Bi), fronts toward the counter. D is a unit's depth.
     ====================================================================== */
  const KD = 0.76;
  const UNITS = {
    fridge: { w: 0.72, hot: false, draw: function (P, w) {
      legs(P, w, KD - 0.06, 0.12, 0.025);
      P.box(0, 0.12, -0.03, w, 1.86, KD - 0.06, ST);                                   // cabinet
      P.box(0, 1.8, KD / 2 - 0.055, w - 0.04, 0.16, 0.01, DK);                         // louvre band
      for (let i = 0; i < 3; i++) P.box(0, 1.82 + i * 0.045, KD / 2 - 0.05, w - 0.1, 0.012, 0.012, STD);
      P.box(0, 0.2, KD / 2 - 0.045, w - 0.04, 1.56, 0.03, 0xd6dadd);                   // door
      P.box(0, 0.19, KD / 2 - 0.06, w, 1.58, 0.006, BLK);                              // gasket line
      P.box(w / 2 - 0.09, 0.8, KD / 2 - 0.0, 0.025, 0.5, 0.025, STD);                  // pull
      for (const y of [0.85, 1.25]) P.box(w / 2 - 0.09, y, KD / 2 - 0.02, 0.02, 0.03, 0.03, STD);
      for (const y of [0.3, 1.6]) P.box(-(w / 2 - 0.02), y, KD / 2 - 0.03, 0.03, 0.1, 0.04, STD);   // hinges
      P.box(0.16, 1.86, KD / 2 - 0.048, 0.09, 0.035, 0.006, 0x7fe0a0, { glow: true });  // thermometer
      P.solid(-w / 2, w / 2, -KD / 2, KD / 2, 1.98);
    } },
    prep: { w: 1.0, hot: false, draw: function (P, w) {
      legs(P, w, KD - 0.04, 0.86, 0.02);
      P.box(0, 0.18, 0, w - 0.04, 0.025, KD - 0.1, ST);                                // undershelf
      P.box(0, 0.86, 0, w, 0.04, KD, ST);                                              // top
      P.box(0, 0.9, -KD / 2 + 0.01, w, 0.16, 0.02, ST);                                // upstand
      P.box(-0.15, 0.9, 0.06, 0.46, 0.02, 0.32, 0xf2f0ea);                             // cutting board
      P.box(-0.15, 0.92, 0.2, 0.24, 0.004, 0.03, 0xd8dcdf);                            // knife blade
      P.box(-0.32, 0.92, 0.2, 0.1, 0.016, 0.026, BLK);                                 // its handle
      P.cyl(0.3, 0.9, -0.12, 0.13, 0.07, 0xf6f6f2);                                    // stack of plates
      P.cyl(0.32, 0.9, 0.16, 0.032, 0.17, 0xb3201a); P.cyl(0.32, 1.07, 0.16, 0.012, 0.03, 0xf2f2f2);   // ketchup
      P.cyl(0.41, 0.9, 0.16, 0.032, 0.17, 0xe0b020); P.cyl(0.41, 1.07, 0.16, 0.012, 0.03, 0xf2f2f2);   // mustard
      for (let i = 0; i < 4; i++) P.box(-0.3 + i * 0.2, 0.22, 0, 0.16, 0.12, 0.3, i % 2 ? 0xe9e6dd : 0xd4d0c4);   // food pans below
      P.solid(-w / 2, w / 2, -KD / 2, KD / 2, 0.9);
    } },
    griddle: { w: 0.9, hot: true, draw: function (P, w) {
      legs(P, w, KD - 0.06, 0.12, 0.025);
      P.box(0, 0.12, -0.03, w, 0.62, KD - 0.06, ST);                                   // stand
      P.box(0, 0.74, 0.0, w, 0.06, KD - 0.04, STD);                                    // burner body
      P.box(0, 0.62, KD / 2 - 0.035, w, 0.12, 0.05, STD);                              // control rail
      for (let i = -1; i <= 1; i++) P.box(i * 0.26, 0.65, KD / 2 + 0.01, 0.05, 0.05, 0.04, BLK);   // knobs
      P.box(0, 0.8, -0.02, w - 0.03, 0.05, KD - 0.14, 0x3a3c3e);                       // the plate
      P.box(0, 0.8, -KD / 2 + 0.03, w, 0.24, 0.02, ST);                                // back splash
      for (const a of [-1, 1]) P.box(a * (w / 2 - 0.01), 0.85, -0.05, 0.02, 0.12, KD - 0.2, ST);   // side guards
      P.box(0, 0.79, KD / 2 - 0.05, w - 0.06, 0.04, 0.06, STD);                        // grease trough
      P.box(0.22, 0.852, 0.04, 0.11, 0.004, 0.09, 0xd8dcdf);                           // spatula
      P.box(0.22, 0.858, 0.16, 0.025, 0.02, 0.16, BLK);
      P.solid(-w / 2, w / 2, -KD / 2, KD / 2, 0.86);
    } },
    fryer: { w: 0.82, hot: true, draw: function (P, w) {
      const hw = w / 2;
      legs(P, w, KD - 0.06, 0.12, 0.025);
      P.box(0, 0.12, -0.03, w, 0.6, KD - 0.06, ST);                                    // cabinet
      P.box(0, 0.16, KD / 2 - 0.058, 0.008, 0.52, 0.006, STD);                          // door seam
      for (const a of [-1, 1]) P.box(a * 0.06, 0.62, KD / 2 - 0.04, 0.1, 0.02, 0.03, STD);   // door pulls
      // the deck as a frame round two wells, oil 3 cm below the rim
      P.box(0, 0.72, 0.29, w, 0.14, 0.12, ST);                                          // front
      P.box(0, 0.72, -0.28, w, 0.14, 0.14, ST);                                         // back
      for (const x of [-hw + 0.025, 0, hw - 0.025]) P.box(x, 0.72, 0, 0.05, 0.14, 0.46, ST);   // sides + divider
      for (const a of [-1, 1]) P.box(a * hw / 2, 0.7, 0, hw - 0.06, 0.13, 0.44, 0x8a6418);    // oil
      const cage = function (cx, yb, cz, tilt) {
        P.box(cx, yb, cz, 0.3, 0.006, 0.3, WIRE);
        for (const a of [-1, 1]) P.box(cx + a * 0.15, yb, cz, 0.006, 0.13, 0.3, WIRE);
        for (const a of [-1, 1]) P.box(cx, yb, cz + a * 0.15, 0.3, 0.13, 0.006, WIRE);
        P.box(cx, yb + 0.06, cz, 0.3, 0.006, 0.006, WIRE);
        P.box(cx, yb + 0.12 + tilt, cz + 0.29, 0.025, 0.025, 0.28, BLK);               // handle
      };
      cage(-hw / 2, 0.74, 0.0, 0);                                                      // one basket down in the oil
      // the other hung on the rail over the back of its well, draining
      for (const a of [-1, 1]) P.box(a * (hw - 0.05), 0.86, -0.33, 0.02, 0.24, 0.02, STD);
      P.box(0, 1.08, -0.33, w - 0.06, 0.02, 0.02, STD);
      cage(hw / 2, 0.9, -0.17, 0);
      P.box(0, 0.86, -0.36, w - 0.1, 0.34, 0.04, STD);                                  // flue
      P.solid(-w / 2, w / 2, -KD / 2, KD / 2, 0.86);
    } },
    range: { w: 0.9, hot: true, draw: function (P, w) {
      legs(P, w, KD - 0.06, 0.12, 0.025);
      P.box(0, 0.12, -0.03, w, 0.72, KD - 0.06, ST);                                   // body
      P.box(0, 0.18, KD / 2 - 0.045, w - 0.08, 0.46, 0.03, 0xd6dadd);                   // oven door
      P.box(0, 0.3, KD / 2 - 0.028, w - 0.32, 0.2, 0.004, 0x1c2024);                    // its window
      P.box(0, 0.66, KD / 2 + 0.01, w - 0.22, 0.025, 0.025, STD);                       // handle bar
      for (const a of [-1, 1]) P.box(a * (w / 2 - 0.13), 0.655, KD / 2 - 0.01, 0.025, 0.035, 0.04, STD);
      P.box(0, 0.74, KD / 2 - 0.03, w, 0.1, 0.04, STD);                                 // knob rail
      for (let i = 0; i < 4; i++) P.box(-0.3 + i * 0.2, 0.765, KD / 2 + 0.01, 0.045, 0.045, 0.04, BLK);
      P.box(0, 0.84, -0.03, w, 0.02, KD - 0.08, BLK);                                   // drip pan
      for (const a of [-1, 1]) for (const c of [-1, 1]) {
        const bx = a * w / 4, bz = c * 0.17 - 0.03;
        for (const e of [-1, 1]) {
          P.box(bx, 0.86, bz + e * 0.14, 0.3, 0.02, 0.02, 0x1d1d1f);                    // grate frame
          P.box(bx + e * 0.14, 0.86, bz, 0.02, 0.02, 0.3, 0x1d1d1f);
        }
        P.box(bx, 0.86, bz, 0.3, 0.016, 0.016, 0x1d1d1f); P.box(bx, 0.86, bz, 0.016, 0.016, 0.3, 0x1d1d1f);
        P.cyl(bx, 0.86, bz, 0.045, 0.012, 0x3a3c3f);                                    // burner cap
      }
      P.cyl(-w / 4, 0.88, -0.2, 0.14, 0.26, ST);                                       // stock pot
      P.cyl(-w / 4, 1.14, -0.2, 0.145, 0.012, STD);
      P.cyl(-w / 4, 1.152, -0.2, 0.02, 0.025, BLK);
      P.box(0, 0.86, -KD / 2 + 0.02, w, 0.46, 0.03, ST);                                // backguard
      P.box(0, 1.32, -KD / 2 + 0.13, w, 0.03, 0.24, ST);                                // salamander shelf
      P.solid(-w / 2, w / 2, -KD / 2, KD / 2, 0.86);
    } },
    sink: { w: 1.3, hot: false, draw: function (P, w) {
      legs(P, w, KD - 0.06, 0.9, 0.022);
      P.box(0, 0.16, 0, w - 0.06, 0.025, KD - 0.12, ST);                                // undershelf
      P.box(0, 0.62, 0.0, w - 0.02, 0.26, KD - 0.06, ST);                               // bowl block
      // three bowls: a rim frame with dark interiors
      P.box(0, 0.88, 0.3, w, 0.03, 0.1, ST);
      P.box(0, 0.88, -0.3, w, 0.03, 0.1, ST);
      for (let i = 0; i <= 3; i++) P.box(-w / 2 + 0.02 + i * (w - 0.04) / 3, 0.88, 0, 0.04, 0.03, 0.5, ST);
      for (let i = 0; i < 3; i++) P.box(-w / 2 + 0.02 + (i + 0.5) * (w - 0.04) / 3, 0.87, 0, (w - 0.04) / 3 - 0.05, 0.01, 0.48, 0x7d848a);
      P.box(0, 0.91, -KD / 2 + 0.02, w, 0.26, 0.02, ST);                                // splash
      for (const x of [-0.25, 0.25]) {                                                  // two goosenecks
        P.cyl(x, 0.91, -0.31, 0.014, 0.34, CHROME);
        P.box(x, 1.24, -0.2, 0.025, 0.025, 0.24, CHROME);
        P.box(x, 1.17, -0.09, 0.022, 0.07, 0.022, CHROME);
        for (const a of [-1, 1]) P.box(x + a * 0.07, 1.0, -0.31, 0.05, 0.02, 0.02, CHROME);
      }
      P.solid(-w / 2, w / 2, -KD / 2, KD / 2, 0.9);
    } },
  };
  /* the ones a diner's line does not have */
  UNITS.deckoven = { w: 1.5, hot: true, draw: function (P, w) {                       // two decks, brick inside, on a stand
    for (const a of [-1, 1]) for (const c of [-1, 1]) P.box(a * (w / 2 - 0.05), 0, c * (KD / 2 - 0.08), 0.06, 0.5, 0.06, IRON);
    P.box(0, 0.16, 0, w - 0.1, 0.02, KD - 0.14, STD); for (let i = 0; i < 7; i++) P.box(-0.35, 0.18 + i * 0.045, 0, 0.4, 0.036, 0.4, i % 2 ? 0xd8ccb0 : 0xc9bb9c);   // flat boxes under it
    for (const q of [0, 1]) {
      const yb = 0.5 + q * 0.5;
      P.box(0, yb, -0.02, w, 0.48, KD - 0.04, ST); P.box(0, yb + 0.12, KD / 2 - 0.035, w - 0.42, 0.24, 0.02, 0x2b2623);
      P.box(0, yb + 0.15, KD / 2 - 0.022, w - 0.5, 0.13, 0.004, 0xff9a3c, { glow: true }); P.box(0, yb + 0.12, KD / 2 - 0.016, w - 0.42, 0.024, 0.02, ST);
      P.rod(0, yb + 0.385, KD / 2 + 0.02, w - 0.5, 0.012, "x", 0x1a1a1a); P.box(w / 2 - 0.1, yb + 0.2, KD / 2 - 0.035, 0.14, 0.2, 0.012, 0x2a2c30);
      for (const z of [0.25, 0.33]) P.box(w / 2 - 0.1, yb + z, KD / 2 - 0.02, 0.04, 0.04, 0.03, 0xb03028);
    }
    P.rod(-w / 2 - 0.0, 1.02, KD / 2 + 0.02, 0.02, 0.02, "x", ST);
    P.solid(-w / 2, w / 2, -KD / 2, KD / 2, 1.5);
  } };
  UNITS.kettles = { w: 1.1, hot: true, draw: function (P, w) {                         // two steam kettles on a stand: the chowder
    legs(P, w, KD - 0.06, 0.5, 0.022); P.box(0, 0.48, 0, w, 0.04, KD - 0.06, ST); P.box(0, 0.14, 0, w - 0.06, 0.02, KD - 0.12, ST);
    for (const a of [-1, 1]) {
      P.cyl(a * 0.27, 0.52, 0, 0.17, 0.1, ST, { seg: 16, taper: 0.6 }); P.cyl(a * 0.27, 0.62, 0, 0.22, 0.26, ST, { seg: 16, taper: 0.84 }); P.cyl(a * 0.27, 0.88, 0, 0.232, 0.02, CHROME, { seg: 16 });
      P.cyl(a * 0.27, 0.884, 0, 0.205, 0.02, a > 0 ? 0xe6d8b4 : 0xa83a24, { seg: 16, faces: 4 }); P.box(a * 0.27 + 0.1, 0.9, 0.02, 0.02, 0.02, 0.34, STD);
      P.cyl(a * 0.27, 0.56, 0.24, 0.02, 0.05, STD); P.box(a * 0.27, 0.6, 0.27, 0.1, 0.02, 0.02, BLK);
    }
    P.solid(-w / 2, w / 2, -KD / 2, KD / 2, 0.95);
  } };
  UNITS.wok = { w: 1.4, hot: true, draw: function (P, w) {                              // a two-hole wok range with its water rail
    P.box(0, 0.1, 0, w, 0.7, KD - 0.04, ST); P.box(0, 0, 0, w - 0.1, 0.1, KD - 0.14, BLK); P.box(0, 0.8, -KD / 2 + 0.04, w, 0.42, 0.04, ST); P.box(0, 0.8, KD / 2 - 0.05, w, 0.03, 0.06, STD);
    for (const a of [-1, 1]) { P.cyl(a * 0.35, 0.8, 0, 0.24, 0.05, IRON, { seg: 16 }); P.cyl(a * 0.35, 0.85, 0, 0.26, 0.1, a > 0 ? 0x3a3a3a : 0x2c2a28, { seg: 16, taper: 0.45 }); P.cyl(a * 0.35, 0.934, 0, 0.235, 0.02, a > 0 ? 0xc89a3c : 0x1e1c1a, { seg: 16, faces: 4 }); P.box(a * 0.35, 0.92, 0.37, 0.03, 0.03, 0.24, 0x8a5e3a); P.box(a * 0.35, 1.14, -0.24, 0.03, 0.03, 0.2, CHROME); for (const z of [-0.08, 0.08]) P.box(a * 0.35 + z, 0.62, KD / 2 - 0.0, 0.05, 0.05, 0.03, BLK); }
    P.solid(-w / 2, w / 2, -KD / 2, KD / 2, 0.86);
  } };
  UNITS.steamer = { w: 0.72, hot: true, draw: function (P, w) {                         // bamboo baskets over a boiler
    legs(P, w, KD - 0.06, 0.7, 0.022); P.box(0, 0.68, 0, w, 0.05, KD - 0.06, ST); P.box(0, 0.73, 0, 0.52, 0.12, 0.52, STD);
    for (let i = 0; i < 4; i++) { P.cyl(0, 0.85 + i * 0.1, 0, 0.23, 0.085, i % 2 ? 0xc49a5e : 0xb88c50, { seg: 14 }); P.cyl(0, 0.935 + i * 0.1, 0, 0.22, 0.015, 0x8a6434, { seg: 14 }); } P.cyl(0, 1.25, 0, 0.23, 0.04, 0xcaa468, { seg: 14 });
    P.solid(-w / 2, w / 2, -KD / 2, KD / 2, 1.2);
  } };
  const LINE = ["fridge", "prep", "griddle", "fryer", "range", "sink", "fridge"];

  /* ctx: { K (counter cIn cLat hIn hLat), Bi, Ti, free(R) -> bool, take(R),
            win(u0, u1, yb, yt) -> bool (a window on the back wall there) } */
  function dinerKitchen(B, F, ctx) {
    const K = ctx.K;
    if (!K) return false;
    const uA = Math.max(-(ctx.Ti - 0.05), K.cLat - K.hLat - 0.6);
    const uB = Math.min(ctx.Ti - 0.05, K.cLat + K.hLat + 0.6);
    const vF = ctx.Bi - KD;
    // the cook needs a metre between the line and the counter's back
    if (vF - (K.cIn + K.hIn) < 0.95) return false;
    let cur = uA, hot0 = null, hot1 = null, n = 0;
    const LN = ctx.line || LINE;
    for (let i = 0; i < LN.length; i++) {
      const U = UNITS[LN[i]], w = U.w;
      let at = null;
      for (let u0 = cur; u0 + w <= uB + 1e-6; u0 += 0.15) {
        const R = F.rect(u0, vF - 0.02, u0 + w, ctx.Bi);
        if (ctx.freeStaff(R)) { at = u0; ctx.take(R); break; }
      }
      if (at == null) continue;
      const P = Piece(B, F, at + w / 2, ctx.Bi - KD / 2, 0, -1);
      U.draw(P, w);
      if (U.hot) { hot0 = hot0 == null ? at : Math.min(hot0, at); hot1 = hot1 == null ? at + w : Math.max(hot1, at + w); }
      cur = at + w + 0.02;
      n++;
    }
    if (!n) return false;
    const y = B.fy, ceilH = B.ceil - B.fy;
    // the wall behind the line: white subway tile to 2 m (not over a window)
    const t0 = uA + 0.05, t1 = Math.min(uB - 0.05, cur);
    if (t1 - t0 > 0.6 && !(ctx.win && ctx.win(t0, t1, y + 0.9, y + 2.0)))
      F.box(B, (t0 + t1) / 2, ctx.Bi - 0.006, y + 0.9, t1 - t0, 1.1, 0.012, 0xffffff, { mat: "subway" });
    // THE HOOD over the hot side: canopy, gutter lip, filters, lamps, duct
    if (hot0 != null && ceilH >= 2.7) {
      const L = hot1 - hot0 + 0.2, hc = (hot0 + hot1) / 2, HD = 1.05;
      const hb = 2.02, ht = Math.min(ceilH - 0.05, 2.55);
      const P = Piece(B, F, hc, ctx.Bi - HD / 2, 0, -1);
      P.box(0, hb + 0.12, 0, L, ht - hb - 0.12, HD, ST);                               // canopy
      P.box(0, hb, HD / 2 - 0.03, L, 0.12, 0.06, ST);                                   // front gutter lip
      for (const a of [-1, 1]) P.box(a * (L / 2 - 0.02), hb, 0, 0.04, 0.12, HD, ST);    // side lips
      const nf = Math.max(2, Math.round(L / 0.5));
      for (let i = 0; i < nf; i++) P.box(-L / 2 + (i + 0.5) * L / nf, hb + 0.1, -0.2, L / nf - 0.04, 0.012, 0.42, 0x6f767c);   // filters
      for (const a of [-0.3, 0.3]) P.box(a * L, hb + 0.105, 0.25, 0.26, 0.012, 0.1, 0xfff4d8, { glow: true });
      P.box(0, ht - 0.02, -HD / 2 + 0.04, L, 0.02, 0.08, STD);                           // wall flange (it exhausts through the wall)
      B.lamp(F.x(hc, ctx.Bi - 0.6), F.z(hc, ctx.Bi - 0.6), y + 1.95, { r: 2.8, i: 0.4, color: 0xfff2d8 });
    }
    return true;
  }

  /* THE PASS on the counter: two posts, a steel shelf, a heat lamp bar, a
     ticket rail on the kitchen side. Between the till and the warmer. */
  function dinerPass(B, F, K, top) {
    if (!K) return false;
    const u0 = K.cLat - 0.1, u1 = Math.min(K.cLat + 1.25, K.cLat + K.hLat - 1.0);
    if (u1 - u0 < 0.7) return false;
    const L = u1 - u0, P = Piece(B, F, (u0 + u1) / 2, K.cIn, 0, -1), yb = top - B.fy;
    for (const a of [-1, 1]) {
      P.box(a * (L / 2 - 0.03), yb, 0, 0.04, 0.78, 0.04, CHROME);                      // post
      P.box(a * (L / 2 - 0.03), yb, 0, 0.12, 0.01, 0.12, CHROME);                      // foot
    }
    P.box(0, yb + 0.46, 0, L, 0.025, 0.34, ST);                                          // shelf
    P.box(0, yb + 0.76, 0, L, 0.05, 0.16, DK);                                           // lamp bar
    P.box(0, yb + 0.745, 0, L - 0.1, 0.01, 0.1, 0xffc070, { glow: true });               // heat lamp
    P.box(0, yb + 0.62, -0.16, L, 0.03, 0.02, CHROME);                                   // ticket rail (kitchen side)
    for (let i = 0; i < 3; i++) P.box(-L / 2 + 0.25 + i * 0.22, yb + 0.5, -0.172, 0.08, 0.12, 0.002, 0xf7f5ec);   // tickets
    return true;
  }

  /* THE DINING ROOM: booths along both side walls, tables in the middle. */
  const RED = 0xb8352f, RED_D = 0x8e2723, LAM = 0xe8e2d4;
  // what a room's seats are made of (city/fitout_rooms.js LOOKS seat); a chrome diner's where nobody said
  const SEAT = { cloth: RED, clothD: RED_D, wood: LAM, metal: CHROME, top: LAM, shade: 0xc23a36 };
  /* WHAT HANGS AND STANDS ROUND THE WALLS of a place people sit in: a jukebox
     (or a bar's dartboard), a clock, framed pictures, a coat rail, a gumball
     machine by the door. Each asks for wall with no window in it, and the ones
     on the floor ask the ledger. A town's diner and its bar were four bare
     painted walls round a counter. */
  const NEON = [0xff4a6a, 0x4ad0ff, 0xffb84a, 0x7cff8a];
  function onWall(B, F, s, u, v) { return Piece(B, F, s * u, v, -s, 0); }       // z = into the room
  function jukebox(P) {
    P.box(0, 0, 0.3, 0.9, 0.12, 0.56, 0x3a2418);                                          // plinth
    P.box(0, 0.12, 0.3, 0.86, 0.92, 0.5, 0x7a2f22);                                       // cabinet
    for (const a of [-1, 1]) { P.box(a * 0.39, 0.2, 0.565, 0.07, 1.06, 0.02, 0xffb84a, { glow: true }); P.box(a * 0.45, 0.1, 0.3, 0.03, 1.2, 0.54, CHROME); }
    P.box(0, 0.24, 0.56, 0.6, 0.4, 0.02, WIRE);                                           // speaker cloth
    for (let i = 0; i < 6; i++) P.box(0, 0.27 + i * 0.065, 0.575, 0.58, 0.012, 0.012, CHROME);
    P.box(0, 0.7, 0.57, 0.64, 0.05, 0.05, CHROME);
    P.box(0, 0.78, 0.555, 0.62, 0.26, 0.03, 0xf4e2b8, { glow: true });                    // the title cards
    for (let i = 0; i < 4; i++) for (const a of [-1, 1]) P.box(a * 0.15, 0.81 + i * 0.055, 0.575, 0.26, 0.036, 0.006, i % 2 ? 0xb8352f : 0x35506a);
    P.box(0, 1.04, 0.3, 0.8, 0.26, 0.46, 0x5a2018); P.box(0, 1.08, 0.545, 0.62, 0.17, 0.02, 0xff6a4a, { glow: true });
    P.box(0, 1.3, 0.3, 0.62, 0.1, 0.42, 0x7a2f22); P.box(0, 1.4, 0.3, 0.4, 0.05, 0.36, CHROME);
    P.solid(-0.46, 0.46, 0, 0.6, 1.4);
  }
  function gumball(P) {
    P.cyl(0, 0, 0.2, 0.15, 0.05, IRON); P.cyl(0, 0.05, 0.2, 0.03, 0.7, IRON);
    P.box(0, 0.75, 0.2, 0.2, 0.22, 0.2, RED); P.box(0, 0.8, 0.305, 0.07, 0.09, 0.02, CHROME);
    P.cyl(0, 0.97, 0.2, 0.12, 0.2, 0xd8b6a2); P.cyl(0, 1.17, 0.2, 0.1, 0.05, RED);
    P.solid(-0.16, 0.16, 0.04, 0.36, 1.2);
  }
  function framed(P, yb, w, h, col, h0) {
    P.box(0, yb, 0.02, w, h, 0.03, 0x2a2018); P.box(0, yb + 0.035, 0.037, w - 0.07, h - 0.07, 0.006, 0xe9e2d0);
    P.box(0, yb + 0.07, 0.042, w - 0.16, h - 0.14, 0.004, col);                             // the picture: sky, ridge, foreground
    P.box(0, yb + 0.07, 0.046, w - 0.16, (h - 0.14) * (0.3 + 0.2 * h0), 0.004, 0x4c4a40); P.box((h0 - 0.5) * (w - 0.4), yb + 0.07, 0.049, (w - 0.16) * 0.4, (h - 0.14) * 0.62, 0.004, 0x6d6a5c);
  }
  function clock(P, yb) { P.box(0, yb, 0.03, 0.34, 0.34, 0.04, 0x2a2c30); P.box(0, yb + 0.03, 0.052, 0.28, 0.28, 0.006, 0xf4f1e6); P.hang(0, yb + 0.17, 0.058, { r: 0.14, d1: 0.058, d2: 0.061, lh: 0.07, lm: 0.105, wh: 0.014, wm: 0.01, th: 0.003, col: BLK }); }
  function neonCup(P, yb, col) {                                                          // a cup and its steam, in tube
    const g = { glow: true }; P.box(0, yb - 0.05, 0.025, 0.7, 0.62, 0.02, 0x17181b);
    P.box(-0.17, yb + 0.06, 0.05, 0.022, 0.22, 0.02, col, g); P.box(0.13, yb + 0.06, 0.05, 0.022, 0.22, 0.02, col, g); P.box(-0.02, yb + 0.04, 0.05, 0.32, 0.022, 0.02, col, g); P.box(-0.02, yb + 0.27, 0.05, 0.32, 0.018, 0.02, col, g);
    P.box(0.19, yb + 0.21, 0.05, 0.11, 0.02, 0.02, col, g); P.box(0.19, yb + 0.1, 0.05, 0.11, 0.02, 0.02, col, g); P.box(0.24, yb + 0.1, 0.05, 0.02, 0.13, 0.02, col, g);
    for (const x of [-0.1, 0, 0.1]) P.box(x, yb + 0.33 + Math.abs(x) * 0.3, 0.05, 0.016, 0.13, 0.02, 0xfff2d8, g);
  }
  function dartboard(P, yb) {
    P.box(0, yb - 0.12, 0.015, 0.86, 0.86, 0.03, 0x3a2a1c); P.cyl(0, yb + 0.29, 0.05, 0.02, 0.02, RED);
    for (let r = 4; r > 0; r--) for (const q of [0, 1]) P.box(0, yb + 0.31 - (q ? r * 0.057 : r * 0.04), 0.036 + (4 - r) * 0.004 + q * 0.001, 2 * (q ? r * 0.04 : r * 0.057), 2 * (q ? r * 0.057 : r * 0.04), 0.004, [0xb8352f, 0x1f2a22, 0xe9e2d0, 0x1f2a22][r - 1]);
  }
  function dressWalls(B, F, ctx, bar) {
    const y = B.fy, Ti = ctx.Ti, K = ctx.K, wall = (s, v, half, yb, yt) => !(ctx.winSide && ctx.winSide(s, v - half, v + half, y + yb, y + yt));
    // the big piece: the first clear run of side wall by the front, on the side the hash picks
    const s0 = B.h(3, 8, 0x6a7) < 0.5 ? 1 : -1, ART = ctx.art || null; let big = !!(ART && !ART.jukebox);
    for (const s of [s0, -s0]) for (let v = ctx.wt + 0.75; v < ctx.Bi - 0.6 && !big; v += 0.35) {
      const P = onWall(B, F, s, Ti, v), R = P.rect(-0.5, 0.5, 0, 1.0); if (!ctx.free(R) || !wall(s, v, 0.45, 0.2, 1.4)) continue;
      ctx.take(P.rect(-0.5, 0.5, 0, 0.7)); jukebox(P); big = true; if (B.lamp) B.lamp(F.x(P.u(0, 0.9), P.v(0, 0.9)), F.z(P.u(0, 0.9), P.v(0, 0.9)), y + 1.0, { r: 2.4, i: 0.35, color: 0xffa060 });
    }
    // the picture rail: something every couple of metres where there is wall for it
    let k = 0;
    for (const s of [-1, 1]) for (let v = ctx.wt + 0.7, last = -9; v < ctx.Bi - 0.5; v += 0.25) {
      if (v - last < 1.5) continue; const h0 = B.h(k + 5, s + 3, 0x6a8), P = onWall(B, F, s, Ti, v);
      if (!wall(s, v, 0.48, 1.35, 2.3) || (ctx.inRoom && ctx.inRoom(P.rect(-0.4, 0.4, 0, 0.2)))) continue;
      k++; last = v;
      if (ART && ART.hang) { ART.hang[(k - 1) % ART.hang.length](P, h0); continue; }
      if (bar && k === 3) dartboard(P, 1.45); else if (k % 4 === 1) neonCup(P, 1.55, NEON[(h0 * 4) | 0]); else if (k % 4 === 3) clock(P, 1.85); else framed(P, 1.42, 0.62 + h0 * 0.3, 0.5, [0x7fa3bd, 0xc99a5a, 0x8d9c74, 0xb87a5c][(h0 * 4) | 0], h0);
    }
    // a machine for the change in your pocket, beside the way in
    if (!ART || ART.jukebox) for (const s of [-s0, s0]) { const u = s * 1.45, P = Piece(B, F, u, ctx.wt, 0, 1), R = P.rect(-0.2, 0.2, 0, 0.5); if (Math.abs(u) + 0.3 > Ti || !ctx.free(R) || (ctx.winFront && ctx.winFront(u - 0.2, u + 0.2, y + 0.1, y + 1.2))) continue; ctx.take(R); gumball(P); break; }
  }
  // the window bar: a shelf along the front glass at elbow height, stools to it, looking out at the street
  function windowBar(B, F, ctx, seats) {
    const y = B.fy, S = ctx.S || SEAT, C = { cloth: S.cloth }, WD = S.metal !== CHROME ? { mat: "wood" } : null; let n = 0;
    for (const s of [-1, 1]) {
      const u0 = 2.0, u1 = ctx.Ti - 1.0; if (u1 - u0 < 1.3) continue;          // (the corner is the plant's, or the bin's)
      const R = F.rect(s * u0, ctx.wt, s * u1, ctx.wt + 1.1); if (!ctx.free(R)) continue; ctx.take(R);
      F.span(B, s * u0, s * u1, ctx.wt + 0.04, ctx.wt + 0.42, y + 1.0, 0.045, S.top, Object.assign({ solid: true }, WD)); F.span(B, s * u0, s * u1, ctx.wt + 0.42, ctx.wt + 0.432, y + 1.0, 0.045, S.metal);
      for (const q of [u0 + 0.12, u1 - 0.12]) F.box(B, s * q, ctx.wt + 0.24, y, 0.05, 1.0, 0.05, S.metal);
      for (let u = u0 + 0.45; u <= u1 - 0.3; u += 0.72) { const st = B.furn("stool", F.x(s * u, ctx.wt + 0.78), F.z(s * u, ctx.wt + 0.78), F.yaw(0, -1), { tone: C }), q = furnSeats(B, st); if (q.length) seats.push(q); n++; }
      const m = (u0 + u1) / 2; F.box(B, s * m, ctx.wt + 0.2, y + 1.045, 0.1, 0.12, 0.08, CHROME); F.box(B, s * (m + 0.12), ctx.wt + 0.2, y + 1.045, 0.04, 0.15, 0.04, 0xb8352f, { shape: "cyl", seg: 8 });
    }
    return n;
  }
  function dinerRoom(B, F, ctx) {
    const K = ctx.K, Ti = ctx.Ti, y = B.fy, S = ctx.S || SEAT, TM = S.metal === CHROME ? null : { mat: "wood" };
    const v0 = ctx.wt + 2.0;
    const v1 = K ? K.cIn - K.hIn - 1.8 : ctx.Bi - 4;
    if (v1 - v0 < 2.2) return false;
    // (the booths run on past the counter's end to the back wall where a waiter
    //  can still walk between: a town's cafe stopped at two, with a third of
    //  its floor bare beside the counter)
    const vB = K && Ti - 1.9 - (Math.abs(K.cLat) + K.hLat) >= 1.3 ? ctx.Bi - 0.25 : v1;
    let nb = 0;
    const leftBooths = [], rightBooths = [], tableGroups = [];
    let totalSeats = 0;
    // ---- booths: pitch 1.96 along the wall, the backs shared ----
    if (ctx.booth !== "none") for (const s of [-1, 1]) {
      for (let vt = v0 + 0.98; vt + 0.98 <= vB; vt += 1.96) {
        const R = F.rect(Math.min(s * Ti, s * (Ti - 1.2)), vt - 0.98, Math.max(s * Ti, s * (Ti - 1.2)), vt + 0.98);
        const Rc = F.rect(Math.min(s * Ti, s * (Ti - 1.9)), vt - 0.98, Math.max(s * Ti, s * (Ti - 1.9)), vt + 0.98);
        if (!ctx.free(Rc)) continue;
        ctx.take(R);
        const uT = s * (Ti - 0.56), uE = s * (Ti - 1.15);
        // the table: a trumpet foot, its column, a top in its metal band
        F.box(B, uT + s * 0.1, vt, y, 0.44, 0.03, 0.44, S.metal, { shape: "cyl", seg: 14, taper: 1.12 });
        F.box(B, uT + s * 0.1, vt, y + 0.03, 0.075, 0.67, 0.075, S.metal, { shape: "cyl", seg: 10 });
        F.box(B, uT, vt, y + 0.7, 1.03, 0.035, 0.73, S.metal);
        F.box(B, uT, vt, y + 0.704, 1.04, 0.036, 0.74, S.top, Object.assign({ solid: true }, TM));
        // the wall end: napkins, salt, pepper, sugar, a menu stood in the rack
        const uW = s * (Ti - 0.14), cy = { shape: "cyl", seg: 8 };
        F.box(B, uW, vt, y + 0.74, 0.09, 0.13, 0.12, 0xc9cdd0); F.box(B, uW - s * 0.047, vt, y + 0.765, 0.004, 0.08, 0.085, 0xf4f2ec);
        F.box(B, uW, vt - 0.1, y + 0.74, 0.036, 0.07, 0.036, 0xf2f2f0, cy); F.box(B, uW, vt - 0.1, y + 0.81, 0.038, 0.018, 0.038, 0xb9bdc0, cy);
        F.box(B, uW, vt - 0.145, y + 0.74, 0.036, 0.07, 0.036, 0x3a3532, cy); F.box(B, uW, vt - 0.145, y + 0.81, 0.038, 0.018, 0.038, 0xb9bdc0, cy);
        F.box(B, uW, vt + 0.11, y + 0.74, 0.062, 0.1, 0.062, 0xece8dc, cy); F.box(B, uW, vt + 0.11, y + 0.84, 0.064, 0.02, 0.064, 0xb9bdc0, Object.assign({ taper: 1.6 }, cy));
        F.box(B, uW + s * 0.05, vt + 0.02, y + 0.74, 0.008, 0.26, 0.17, S.clothD);
        const bSeats = [], timber = ctx.booth === "wood", WD = timber ? { mat: "wood" } : null, dep = 1.12;
        for (const e of [-1, 1]) {
          const vs0 = vt + e * 0.4, vs1 = vt + e * 0.86, vb1 = vt + e * 0.98, hb = timber ? 1.32 : 1.1, uM = (s * Ti + uE) / 2;
          F.span(B, s * Ti, uE, vs0 + e * 0.05, vs1, y, 0.1, 0x1d1c1b);                                    // the kick, set back
          F.span(B, s * Ti, uE, vs0, vs1, y + 0.1, 0.25, timber ? S.wood : S.clothD, Object.assign({ solid: true }, WD));   // base
          F.span(B, s * (Ti - 0.01), uE + s * 0.01, vs0 - e * 0.025, vs1, y + 0.35, 0.085, S.cloth);       // cushion, its top edge rounded in
          F.span(B, s * (Ti - 0.01), uE + s * 0.02, vs0 - e * 0.012, vs1, y + 0.435, 0.025, S.cloth);
          F.span(B, s * Ti, uE, vs1, vb1, y, hb, timber ? S.wood : S.clothD, Object.assign({ solid: true }, WD));            // back
          const n = timber ? 1 : 9;                                                                        // channels stitched up the back, a pillow of vinyl between two seams
          if (timber) { F.span(B, s * (Ti - 0.03), uE + s * 0.05, vs1 - e * 0.05, vs1, y + 0.5, 0.42, S.cloth); for (let q = 0; q < 6; q++) F.span(B, s * (Ti - 0.1 - q * 0.18), s * (Ti - 0.2 - q * 0.18), vs1 - e * 0.014, vs1, y + 0.98, 0.26, S.wood, WD); }
          else for (let q = 0; q < n; q++) { const u0 = s * (Ti - 0.02 - q * dep / n), u1 = s * (Ti - 0.02 - (q + 1) * dep / n + 0.012); F.span(B, u0, u1, vs1 - e * 0.045, vs1, y + 0.47, 0.6, S.cloth); F.span(B, u0 - s * 0.018, u1 + s * 0.018, vs1 - e * 0.068, vs1 - e * 0.045, y + 0.5, 0.54, S.cloth); }
          F.box(B, uM, (vs1 + vb1) / 2 - e * 0.02, y + hb, dep + 0.03, 0.035, 0.19, timber ? S.wood : S.metal, WD);          // cap
          F.span(B, uE, uE + s * 0.03, vs0, vb1, y, hb + 0.035, timber ? S.wood : S.clothD, WD);            // aisle end panel
          if (!timber) { F.span(B, uE - s * 0.005, uE + s * 0.035, vs0, vb1, y + 0.4, 0.02, S.metal); F.span(B, uE - s * 0.005, uE + s * 0.035, vs0, vb1, y + 0.1, 0.02, S.metal); }
          for (const k of [0.32, 0.82]) {
            const sx = F.x(s * (Ti - k), vt + e * 0.62), sz = F.z(s * (Ti - k), vt + e * 0.62), face = F.yaw(0, -e);
            const rec = seatAt(B, sx, sz, face, "booth", 0.46);
            if (rec) bSeats.push({ x: sx, z: sz, face: face, rec: rec });
          }
        }
        if (bSeats.length) {
          (s < 0 ? leftBooths : rightBooths).push(bSeats);
          totalSeats += bSeats.length;
        }
        if (ctx.drop) B.light(F.x(uT, vt), F.z(uT, vt), { kind: "pendant", drop: ctx.drop, r: 3.0, i: 0.5, color: 0xffe2b0, shade: S.shade });
        nb++;
      }
    }
    // ---- tables down the middle, clear of the door-to-till aisle ----
    const aisleLo = Math.min(0, K ? K.cLat : 0) - 1.3, aisleHi = Math.max(0, K ? K.cLat : 0) + 1.3;
    // Three columns on a broad floor, a 3.3 m row pitch: a dining room you can
    // walk through, not a canteen
    const uMax = Ti - 1.9 - 1.0;
    for (const s of [-1, 1]) {
      let cols = 0;
      for (let u = s * 3.0; Math.abs(u) <= uMax && cols < 3; u += s * 3.0) {
        if (u + 0.75 > aisleLo && u - 0.75 < aisleHi) continue;
        cols++;
        for (let v = v0 + 1.4; v + 1.1 <= v1; v += 3.3) {
          const R = F.rect(u - 0.75, v - 1.15, u + 0.75, v + 1.15);
          if (!ctx.free(R)) continue;
          ctx.take(R);
          const tbl = B.furn("table", F.x(u, v), F.z(u, v), F.yaw(0, 1), { len: 1.1, deep: 0.75, seats: 4, frameCol: S.metal === CHROME ? 0xb9bec4 : S.wood, tone: { wood: S.metal === CHROME ? LAM : S.top, cloth: S.cloth } });
          // The far side of a big diner had bare white slabs all the way
          // to the wall. Give each table its own caddy, and set some for
          // lunch with occupied places, a plate, sandwich and paper cup.
          if (tbl) {
            const P = Piece(B,F,u,v,0,1);
            P.box(0,.74,0,.14,.12,.085,CHROME);
            P.box(0,.86,0,.093,.023,.009,0xf4efe8);
            P.cyl(.12,.74,0,.027,.104,0xb82924);
            P.cyl(.12,.844,0,.014,.033,0xf0e4cc);
            if (B.h(u,v,0xb007) < .52) {
              P.cyl(-.28,.74,.14,.128,.018,0xf4f0d9);
              P.cyl(-.28,.758,.14,.085,.042,0xb56938);
              P.cyl(-.28,.8,.14,.088,.022,0x543322);
              P.cyl(-.28,.822,.14,.089,.014,0x67834d);
              P.cyl(-.28,.836,.14,.082,.048,0xe2a457);
              P.cyl(.35,.74,.18,.044,.15,RED);
              P.cyl(.35,.89,.18,.049,.012,0xfbf4ef);
              P.cyl(.35,.902,.18,.006,.078,RED);
            }
          }
          const tSeats = furnSeats(B, tbl);
          if (tSeats.length) { tableGroups.push(tSeats); totalSeats += tSeats.length; }
          nb++;
        }
      }
    }
    // Half-height dividers break up the broad uninterrupted tile, without
    // blocking the view across the room. The 3 m table pitch leaves room
    // for a metre's aisle on each side, even at the planter end.
    if (Ti >= 9.3) for (const s of [-1,1]) {
      const u = s*4.5;
      for (let v=v0+2.9; v+1.6<v1; v+=6.6) {
        const R = F.rect(u-.29,v-1.62,u+.29,v+1.62);
        if (!ctx.free(R)) continue;
        ctx.take(R);
        const P = Piece(B,F,u,v,0,1);
        P.box(0,0,0,.28,.12,3.12,DK);
        P.box(0,.12,0,.22,.84,3.06,TM ? S.wood : S.clothD, TM);
        P.box(0,.96,0,.26,.042,3.12,S.metal);
        P.box(0,1.002,0,.045,.38,2.96,0xd9edf3,{ glass:true });
        for (const e of [-1,1]) P.box(0,1.002,e*1.5,.063,.4,.04,CHROME);
        P.box(0,1.382,0,.06,.02,3.04,CHROME);
        P.solid(-.14,.14,-1.56,1.56,1.4);
      }
    }
    // ---- stools at the counter (the till's end kept clear for whoever is paying) and along the front glass ----
    const stools = [];
    if (K && K.hLat > 1.2) for (let u = K.cLat - K.hLat + 0.35; u <= K.cLat + K.hLat - 0.3; u += 0.68) {
      if (Math.abs(u - K.cLat) < 0.8) continue;
      const q = furnSeats(B, B.furn("stool", F.x(u, K.cIn - K.hIn - 0.42), F.z(u, K.cIn - K.hIn - 0.42), F.yaw(0, 1), { tone: { cloth: S.cloth } })); nb++;
      if (q.length) { stools.push(q); totalSeats += q.length; }
    }
    const bar0 = stools.length; nb += windowBar(B, F, ctx, stools); totalSeats += stools.length - bar0;
    dressWalls(B, F, ctx, false);
    // ---- seated patrons spread across booths, tables and stools (majority of seats stay open) ----
    if (B.person && totalSeats >= 2) {
      const isPhone = CBZ.deviceClass === "phone";
      const maxPatrons = Math.min(isPhone ? 2 : 4, Math.floor((totalSeats - 1) / 2));
      const buckets = [
        { groups: leftBooths, used: new Set(), salt: 11 },
        { groups: tableGroups, used: new Set(), salt: 23 },
        { groups: rightBooths, used: new Set(), salt: 37 },
        { groups: stools, used: new Set(), salt: 43 },
      ];
      const order = [0, 3, 1, 2, 3, 0, 2, 1];
      const picks = [], pickedRecs = new Set();
      for (let i = 0; i < order.length && picks.length < maxPatrons; i++) {
        const bk = buckets[order[i]];
        const st = pickFromBucket(B, bk.groups, bk.used, bk.salt, pickedRecs);
        if (st) picks.push(st);
      }
      postPatrons(B, picks, 0xd1c0);
    }
    return nb > 0;
  }

  /* ======================================================================
     THE GYM: treadmills at the glass, power racks, a cable tower.
     ====================================================================== */
  function treadmill(P) {
    P.box(0, 0.0, -0.05, 0.84, 0.05, 1.86, IRON);                                       // base frame
    P.box(0, 0.05, -0.05, 0.8, 0.14, 1.8, 0x3a3d42);                                    // deck
    P.box(0, 0.19, -0.12, 0.52, 0.012, 1.5, 0x18191b);                                  // belt
    for (const a of [-1, 1]) P.box(a * 0.33, 0.19, -0.12, 0.13, 0.02, 1.5, 0x55595f);   // foot rails
    P.box(0, 0.05, 0.78, 0.84, 0.22, 0.32, 0x2f3236);                                   // motor hood
    P.rod(0, 0.13, -0.92, 0.6, 0.05, "x", 0x2a2c30);                                    // rear roller
    for (const a of [-1, 1]) {
      P.box(a * 0.37, 0.27, 0.84, 0.06, 1.0, 0.08, 0x3a3d42);                           // upright
      P.box(a * 0.37, 1.0, 0.52, 0.04, 0.04, 0.62, 0x9aa0a6);                            // handrail
      P.box(a * 0.37, 0.98, 0.25, 0.04, 0.06, 0.06, 0x2a2c30);                           // grip end
    }
    P.box(0, 1.2, 0.84, 0.82, 0.12, 0.28, 0x2a2c30);                                    // console
    P.box(0, 1.3, 0.8, 0.42, 0.24, 0.05, BLK);                                          // screen bezel
    P.box(0, 1.33, 0.775, 0.36, 0.18, 0.008, 0x6fc3e8, { glow: true });                  // screen, to the runner
    P.box(0.3, 1.32, 0.78, 0.06, 0.06, 0.02, 0xd23a2a, { glow: true });                  // stop key
    P.solid(-0.42, 0.42, -0.98, 0.98, 1.3);
  }
  function powerRack(P) {
    P.box(0, 0, 0, 2.4, 0.04, 2.0, 0x6b4a2a);                                           // lifting platform
    P.box(0, 0.035, 0, 1.0, 0.012, 2.0, 0x8a6a42);                                      // its wood centre
    for (const a of [-1, 1]) for (const c of [-1, 1]) {
      P.box(a * 0.55, 0.04, c * 0.6, 0.075, 2.3, 0.075, IRON);                          // upright
      for (let i = 0; i < 14; i++) P.box(a * 0.55, 0.6 + i * 0.1, c * 0.6 + (c > 0 ? 0.04 : -0.04), 0.022, 0.022, 0.004, 0xc9ced4);   // the hole row
    }
    for (const c of [-1, 1]) P.box(0, 2.3, c * 0.6, 1.18, 0.075, 0.075, IRON);          // top cross members
    for (const a of [-1, 1]) {
      P.box(a * 0.55, 2.3, 0, 0.075, 0.075, 1.2, IRON);
      P.box(a * 0.55, 0.04, 0, 0.075, 0.075, 1.3, IRON);                                // base runner
      P.box(a * 0.55, 0.74, 0, 0.05, 0.05, 1.45, CHROME);                               // safety arm
      P.box(a * 0.55, 1.33, 0.66, 0.09, 0.06, 0.09, 0x1c1d20);                          // J-hook
      P.rod(a * 0.62, 0.45, -0.6, 0.26, 0.025, "x", CHROME);                            // plate horn
      P.rod(a * 0.7, 0.45, -0.6, 0.05, 0.225, "x", BLK, 16);                            // stored 20s
      P.rod(a * 0.66, 0.45, -0.6, 0.04, 0.17, "x", BLK, 16);
    }
    P.rod(0, 2.38, 0.66, 1.3, 0.016, "x", CHROME);                                      // pull-up bar
    P.rod(0, 1.4, 0.66, 2.2, 0.0145, "x", CHROME);                                      // the barbell on the hooks
    for (const a of [-1, 1]) {
      P.rod(a * 0.82, 1.4, 0.66, 0.05, 0.225, "x", BLK, 16);                            // 20 kg plate
      P.rod(a * 0.875, 1.4, 0.66, 0.04, 0.17, "x", 0x1f3f7a, 16);                       // 10 kg
      P.rod(a * 0.92, 1.4, 0.66, 0.04, 0.03, "x", 0xc9ced4);                            // collar
    }
    P.solid(-0.6, 0.6, -0.65, 0.65, 2.35);
  }
  function cableTower(P) {
    P.box(0, 0, -0.2, 1.9, 0.06, 1.0, IRON);                                            // base
    for (const a of [-1, 1]) {
      const x = a * 0.72;
      for (const e of [-1, 1]) P.box(x + e * 0.14, 0.06, -0.35, 0.06, 2.12, 0.06, IRON); // stack frame
      P.box(x, 2.12, -0.35, 0.36, 0.08, 0.16, IRON);
      for (let i = 0; i < 16; i++) P.box(x, 0.1 + i * 0.046, -0.35, 0.2, 0.04, 0.12, i === 15 ? 0x9aa0a6 : BLK);   // the weight stack
      for (const e of [-1, 1]) P.cyl(x + e * 0.06, 0.1, -0.35, 0.008, 2.0, CHROME);     // guide rods
      P.cyl(x, 0.85, -0.35, 0.006, 1.27, 0xc9ced4);                                     // selector pin bar
      P.box(x, 0.06, 0.08, 0.08, 2.12, 0.08, IRON);                                     // carriage track
      P.box(x, 1.36, 0.14, 0.12, 0.2, 0.1, 0x9aa0a6);                                   // carriage
      P.rod(x, 1.32, 0.2, 0.04, 0.05, "x", BLK, 12);                                    // pulley
      P.box(x, 0.86, 0.23, 0.008, 0.46, 0.008, BLK);                                    // cable
      P.box(x, 0.82, 0.23, 0.14, 0.022, 0.022, 0xc9ced4);                               // D-handle
      P.box(x, 0.82, 0.23, 0.02, 0.07, 0.02, 0xc9ced4);
    }
    P.box(0, 2.2, -0.35, 1.6, 0.08, 0.08, IRON);                                        // top beam
    P.box(0, 2.2, 0.08, 1.6, 0.08, 0.08, IRON);
    P.rod(0, 2.12, 0.18, 1.2, 0.016, "x", CHROME);                                      // chin-up bar
    P.solid(-0.95, 0.95, -0.7, 0.3, 2.2);
  }
  function gymFloor(B, F, ctx) {
    const Ti = ctx.Ti, wt = ctx.wt;
    let n = 0;
    // treadmills along the front glass, facing out to the street
    const vc = wt + 0.55 + 0.98;
    for (const s of [-1, 1]) {
      let nt = 0;
      for (let u = s * 2.0; Math.abs(u) + 0.45 <= Ti - 0.3 && nt < 5; u += s * 1.15) {
        const R = F.rect(u - 0.45, vc - 1.0, u + 0.45, vc + 1.0);
        if (!ctx.free(R)) continue;
        ctx.take(F.rect(u - 0.45, vc - 1.0, u + 0.45, vc + 1.7));
        treadmill(Piece(B, F, u, vc, 0, -1));
        n++; nt++;
      }
    }
    // power racks and a cable tower against the side walls, facing the room
    const kit = [powerRack, powerRack, cableTower];
    const foot = [[2.4, 2.0], [2.4, 2.0], [1.9, 1.2]];
    let k = 0;
    for (const s of [-1, 1]) {
      for (let v = wt + 4.0; v <= ctx.Bi - 1.5 && k < kit.length; v += 0.5) {
        const fw = foot[k][0], fd = foot[k][1];
        const u = s * (Ti - 0.08 - fd / 2);
        const R = F.rect(u - fd / 2, v - fw / 2, u + fd / 2, v + fw / 2);
        const Rc = F.rect(Math.min(u - s * fd / 2, u - s * (fd / 2 + 1.0)), v - fw / 2, Math.max(u - s * fd / 2, u - s * (fd / 2 + 1.0)), v + fw / 2);
        if (!ctx.free(R) || !ctx.free(Rc)) continue;
        ctx.take(R); ctx.take(Rc);
        kit[k](Piece(B, F, u, v, -s, 0));
        k++; n++;
        v += fw;
      }
    }
    // what the walls had no room for stands free on the floor, either side
    // of the walk to the counter, facing the door
    for (const s of [-1, 1]) {
      for (let v = wt + 4.5; v <= ctx.Bi - 3.0 && k < kit.length; v += 0.5) {
        const fw = foot[k][0], fd = foot[k][1];
        const u = s * Math.min(Ti - 3.2, Math.max(3.0, Ti * 0.45));
        const R = F.rect(u - fw / 2, v - fd / 2, u + fw / 2, v + fd / 2);
        if (!ctx.free(F.rect(u - fw / 2 - 0.8, v - fd / 2 - 1.0, u + fw / 2 + 0.8, v + fd / 2 + 0.8))) continue;
        ctx.take(F.rect(u - fw / 2 - 0.5, v - fd / 2 - 1.0, u + fw / 2 + 0.5, v + fd / 2 + 0.5));
        kit[k](Piece(B, F, u, v, 0, -1));
        k++; n++;
        v += fd + 1.5;
      }
    }
    // Pair each free-weights station with a padded bench the player can
    // actually sit on, and a rack with graduated pairs. Keep a full strip
    // between bench and rack and a clear central lane to the counter.
    const max = Ti > 8.8 ? 4 : 2;
    let stations = 0;
    for (let v = wt + 6.25; v <= ctx.Bi - 3.3 && stations < max; v += 4.7) {
      for (const s of [-1,1]) {
        const u = s * Math.min(4.8, Ti - 2.7);
        if (Math.abs(u) < 3.65) continue;
        const R = F.rect(u-1.95,v-2.15,u+1.95,v+2.15);
        if (!ctx.free(R)) continue;
        ctx.take(R);
        const P = Piece(B,F,u,v,0,1);
        P.box(0,0,0,3.06,.013,3.62,0x262d34);
        P.box(0,.013,-.04,2.94,.004,3.4,0x353d46);
        for (const a of [-1,1]) {
          P.box(a*1.04,.017,-1.21,.08,.94,.08,IRON);
          P.box(a*1.04,.017,-1.21,.105,.06,.58,IRON);
        }
        for (let row=0;row<2;row++) {
          const z=-1.08-row*.24, y=.38+row*.42;
          P.box(0,y,z,2.25,.06,.27,0x545b62);
          for (let j=0;j<6;j++) {
            const x=(j-2.5)*.36, radius=.06+Math.floor(j/2)*.013+row*.018;
            P.rod(x,y+.06+radius,z,.29,.015,"x",CHROME,6);
            for (const e of [-1,1]) P.rod(x+e*.112,y+.06+radius,z,.068,radius,"x",j<2?0x34383b:BLK,8);
          }
        }
        P.solid(-1.125,1.125,-1.51,-.92,1);
        B.furn("bench",F.x(u,v+.66),F.z(u,v+.66),F.yaw(0,-1),
          {len:1.55,back:false,loose:false,tone:{cloth:stations%2?0x71383b:0x232830}});
        n++; stations++;
      }
    }
    return n > 0;
  }

  /* ======================================================================
     A TOWN BAR: the back bar, the taps, the rail and stools, the room.
     ====================================================================== */
  const BOTTLES = [0x5a3212, 0x7a4a18, 0x1f4a2a, 0xc9ccc4, 0x3a1a28, 0x8a6a2a, 0x24361e, 0xa8b0b4, 0x4a2410];
  function backBar(B, F, ctx, P, L) {
    const WOOD = 0x2a1d14;
    const ch = Math.min(2.4, B.ceil - B.fy - 0.15);
    P.box(0, 0, 0.0, L, 0.9, 0.5, WOOD, { solid: true });                               // under-counter fridges
    const doors = Math.max(1, Math.floor(L / 0.7));
    for (let i = 0; i < doors; i++) {
      const x = -L / 2 + (i + 0.5) * (L / doors), dw = L / doors;
      P.box(x, 0.14, 0.255, dw - 0.06, 0.68, 0.012, 0x9aa0a6);                          // door frame
      P.box(x, 0.18, 0.262, dw - 0.14, 0.6, 0.004, 0xd8ecf2, { glow: true });            // lit inside
      for (let r = 0; r < 2; r++) for (let j = 0; j < 4; j++)
        P.cyl(x - dw * 0.3 + j * dw * 0.2, 0.22 + r * 0.29, 0.2, 0.028, 0.17, BOTTLES[(i + j + r) % BOTTLES.length]);
      P.box(x + dw * 0.38, 0.4, 0.27, 0.015, 0.24, 0.02, CHROME);                        // handle
    }
    P.box(0, 0.9, 0.0, L + 0.04, 0.04, 0.52, 0x141416);                                  // worktop
    if (ch > 1.6) {
      P.box(0, 0.95, -0.245, L, ch - 0.97, 0.01, 0x9fb0b8);                              // mirror
      for (const e of [-1, 1]) P.box(e * (L / 2 + 0.03), 0.94, -0.12, 0.06, ch - 0.94, 0.26, WOOD);
      P.box(0, ch - 0.06, -0.12, L + 0.12, 0.08, 0.28, WOOD);                            // cornice
      for (let s = 0; s < 3; s++) {
        const yy = 1.25 + s * 0.36;
        if (yy + 0.3 > ch - 0.06) break;
        P.box(0, yy, -0.13, L, 0.02, 0.22, 0xcfe4ec, { glass: true });                   // glass shelf
        P.box(0, yy - 0.012, -0.02, L, 0.008, 0.012, 0xffcf8a, { glow: true });          // LED lip
        const nb = Math.floor((L - 0.1) / 0.1);
        for (let i = 0; i < nb; i++) {
          if (B.h(i * 3 + s, L * 7, 0xb7) < 0.14) continue;                              // gaps a working bar has
          const x = -L / 2 + 0.08 + i * 0.1, tall = 0.18 + B.h(i, s * 5, 0xb8) * 0.1;
          const c = BOTTLES[Math.floor(B.h(i * 7, s, 0xb9) * BOTTLES.length) % BOTTLES.length];
          P.cyl(x, yy + 0.02, -0.13, 0.034, tall, c, { seg: 7 });
          P.cyl(x, yy + 0.02 + tall, -0.13, 0.012, 0.08, c, { seg: 5 });
        }
      }
    }
    for (let i = 0; i < 8; i++) P.cyl(-L / 2 + 0.25 + (i % 4) * 0.09, 0.94 + Math.floor(i / 4) * 0.13, 0.08, 0.035, 0.12, 0xdcecf2, { glass: true, seg: 8 });   // glasses
  }
  function barRoom(B, F, ctx) {
    const K = ctx.K;
    if (!K) return false;
    const y = B.fy;
    // ---- the back bar on the back wall behind the counter ----
    const L = Math.min(2 * K.hLat + 0.4, 2 * ctx.Ti - 0.4);
    const vB = ctx.Bi - 0.26;
    const RB = F.rect(K.cLat - L / 2, ctx.Bi - 0.52, K.cLat + L / 2, ctx.Bi);
    if (ctx.freeStaff(RB) && vB - 0.26 - (K.cIn + K.hIn) >= 0.9) {
      ctx.take(RB);
      backBar(B, F, ctx, Piece(B, F, K.cLat, vB, 0, -1), L);
    }
    // ---- the taps on the counter, away from the till ----
    const top = ctx.top - y;
    const tu = K.cLat + Math.min(0.75, K.hLat - 0.45);
    if (K.hLat > 1.0) {
      const P = Piece(B, F, tu, K.cIn, 0, -1);
      P.box(0, top, 0.1, 0.5, 0.025, 0.16, 0x2a2c30);                                    // drip tray
      for (let i = 0; i < 6; i++) P.box(-0.2 + i * 0.08, top + 0.025, 0.1, 0.012, 0.004, 0.14, CHROME);   // its grille
      P.cyl(0, top, -0.08, 0.045, 0.42, CHROME);                                         // tower column
      P.rod(0, top + 0.42, -0.08, 0.5, 0.035, "x", CHROME);                              // T head
      const HC = [0x1a1a1a, 0xc9a24a, 0x2a5a8a, 0x8a2a2a];
      for (let i = 0; i < 4; i++) {
        const x = -0.18 + i * 0.12;
        P.box(x, top + 0.34, -0.02, 0.02, 0.06, 0.08, CHROME);                            // faucet
        P.box(x, top + 0.45, -0.08, 0.03, 0.2, 0.03, HC[i]);                               // handle
      }
    }
    // ---- foot rail and stools along the customer face, the till end kept clear ----
    const vR = K.cIn - K.hIn - 0.14;
    const stoolGroups = [], tableGroups = [];
    let totalSeats = 0;
    F.box(B, K.cLat, vR, y + 0.2, 2 * K.hLat - 0.1, 0.04, 0.04, 0xc9a54a, { shape: "hcyl", seg: 8 });
    for (let u = K.cLat - K.hLat + 0.35; u <= K.cLat + K.hLat - 0.3; u += 0.65) {
      if (Math.abs(u - (K.cLat - 0.7)) < 0.6) continue;
      F.box(B, u, vR + 0.07, y + 0.0, 0.04, 0.2, 0.04, 0xc9a54a);                         // rail bracket
      const st = B.furn("stool", F.x(u, K.cIn - K.hIn - 0.42), F.z(u, K.cIn - K.hIn - 0.42), F.yaw(0, 1), { tone: { cloth: 0x3a1e1a } });
      const sSeats = furnSeats(B, st);
      if (sSeats.length) { stoolGroups.push(sSeats); totalSeats += sSeats.length; }
    }
    // ---- the room: a pool table, then tables along the walls ----
    const v0 = ctx.wt + 2.0, v1 = K.cIn - K.hIn - 1.8;
    let n = 1;
    const pool = CBZ.fitoutDrawVerb && CBZ.fitoutDrawVerb("pooltable");
    if (pool && v1 - v0 > 4.2) {
      const vp = (v0 + v1) / 2, up = (K.cLat > 0 ? -1 : 1) * Math.min(ctx.Ti - 2.6, 3.2);
      const R = F.rect(up - 1.15 - 1.4, vp - 0.65 - 1.4, up + 1.15 + 1.4, vp + 0.65 + 1.4);
      if (Math.abs(up) > 2.5 && ctx.free(R)) { ctx.take(R); pool(B, F.x(up, vp), F.z(up, vp), F.yaw(1, 0)); n++; }
    }
    for (const s of [-1, 1]) for (const uu of [ctx.Ti - 0.9, ctx.Ti - 4.2]) {
      const u = s * uu;
      if (uu === ctx.Ti - 4.2 && Math.abs(u) < 2.4) continue;
      for (let v = v0 + 0.9; v + 0.9 <= v1; v += 2.3) {
        const R = F.rect(u - 0.9, v - 1.0, u + 0.9, v + 1.0);
        if (!ctx.free(R)) continue;
        ctx.take(R);
        const tbl = B.furn("table", F.x(u, v), F.z(u, v), F.yaw(1, 0), { len: 0.9, deep: 0.75, seats: 2, tone: { wood: 0x4a3222, cloth: 0x3a1e1a } });
        const tSeats = furnSeats(B, tbl);
        if (tSeats.length) { tableGroups.push(tSeats); totalSeats += tSeats.length; }
        n++;
      }
    }
    dressWalls(B, F, ctx, true);
    // ---- seated bar patrons across spaced stools and tables (majority open) ----
    if (B.person && totalSeats >= 2) {
      const isPhone = CBZ.deviceClass === "phone";
      const maxPatrons = Math.min(isPhone ? 2 : 3, Math.floor((totalSeats - 1) / 2));
      const buckets = [
        { groups: stoolGroups, used: new Set(), salt: 53 },
        { groups: tableGroups, used: new Set(), salt: 71 },
      ];
      const order = stoolGroups.length >= 4 ? [0, 1, 0, 1] : [0, 1, 1, 0];
      const picks = [], pickedRecs = new Set();
      for (let i = 0; i < order.length && picks.length < maxPatrons; i++) {
        const bk = buckets[order[i]];
        const st = pickFromBucket(B, bk.groups, bk.used, bk.salt, pickedRecs);
        if (st) picks.push(st);
      }
      postPatrons(B, picks, 0xba10);
    }
    return n > 0;
  }

  CBZ.fitoutTrades = { dinerKitchen: dinerKitchen, dinerPass: dinerPass, dinerRoom: dinerRoom, gymFloor: gymFloor, barRoom: barRoom, Piece: Piece,
    // (for the rooms of the other trades: city/fitout_rooms.js)
    legs: legs, seatAt: seatAt, furnSeats: furnSeats, postPatrons: postPatrons, backBar: backBar, framed: framed, clock: clock, neonCup: neonCup, dartboard: dartboard, UNITS: UNITS, KD: KD };
})();
