/* ============================================================
   world/island_rooms.js — THE ISLAND BUILDING'S ROOMS.

   Every island building that is not a tower (houses, villas, the shops with
   flats over them, the church, the mosque, the school, the bank, the
   warehouses) used to be furnished the same way on every storey: ONE room
   the size of the floor plate, a living room on the ground floor (a sofa, a
   dining table, a bookcase pushed to the walls of a 150 m2 hall) and a
   bedroom on the floor above. The church, the school and the transit sheds
   had a sofa and a dining table in them; the bank's and the police
   station's upper floors were somebody's bedroom.

   Now a building is planned the way its owner would have built it, storey
   by storey, from what it is (its lot use, or the lot kind and name on
   Disaster Island, which has no uses):

     home     the street door into the living room, the stair behind its
              own wall with a door at its foot, the kitchen-diner at the back;
              upstairs a landing corridor along the stairwell and the rooms
              off it (bedrooms, a bathroom, a study, a walk-in closet). Flats
              over a shop (and the floors of an apartment block) are a flat a
              floor: living-kitchen, bathroom, bedroom.
     shop     the sales floor (counter, shelving, a gondola) and the
              stockroom behind a wall at the back; flats above.
     office   reception at the front, offices, a meeting room, WCs.
     ward     a hospital's upper floors: wards off the corridor.
     school   an entrance lobby and classrooms (desks in rows, a board).
     church   the nave (pews either side of the aisle, the altar on its dais).
     mosque   the prayer hall (rows on the carpet, the mihrab, the minbar).
     store    a warehouse floor: pallet racking in rows, a site office.

   plan(o) is pure (no THREE): node can run it. dress(ctx, storey) draws one
   storey's walls and furniture through the builder's own kit (the caller,
   world/disaster_arena.js houseInterior, hands it a ctx of its drawing
   functions in the building's frame), so the rooms merge into the same
   handful of meshes the rest of the interior is.

   Building-local frame: the street door on -z, the stair strip down the -x
   wall (world/island_building.js), y from the building's ground reference.
   ============================================================ */
(function () {
  "use strict";
  const G = typeof window !== "undefined" ? window : globalThis;
  const CBZ = G.CBZ = G.CBZ || {};

  const T = 0.1;        // a partition's thickness
  const DW = 0.9;       // an inside door
  const DH = 2.1;       // its head
  const COR = 1.15;     // the landing corridor along the stairwell
  const BATH = 2.2;     // a bathroom's depth

  function h01(x, z, s) {
    if (CBZ.hash01) return CBZ.hash01(x, z, s);
    const v = Math.sin(x * 12.9898 + z * 78.233 + s * 0.123) * 43758.5453;
    return v - Math.floor(v);
  }

  /* ---- WHAT A BUILDING IS, STOREY BY STOREY ------------------------------ */
  const TRADE_RES = { apartments: 1 };
  const OFFICE_USES = { bank: 1, police: 1, cityhall: 1, civic: 1, recruit: 1, office: 1 };
  function useOf(o) {
    if (o.use) return o.use;
    const k = o.kind;
    if (k === "civic") return { "Town Hall": "cityhall", "Bank": "bank", "St. Mary's": "church", "Mosque": "mosque", "School": "school" }[o.name] || "civic";
    if (k === "shed") return "warehouse";
    if (k === "office") return "office";
    if (k === "works") return "works";
    if (k === "house" || k === "villa") return k;
    return "trade";          // a shop on Disaster Island: a trade with flats over it
  }
  function programOf(o, L) {
    const u = useOf(o);
    if (u === "house" || u === "villa") return "home";
    if (TRADE_RES[u]) return L === 0 ? "shop" : "home";
    if (u === "church") return L === 0 ? "church" : "office";
    if (u === "mosque") return L === 0 ? "mosque" : "school";
    if (u === "school") return "school";
    if (u === "warehouse" || u === "works" || u === "firestation") return L === 0 ? "store" : "office";
    if (u === "hospital") return L === 0 ? "office" : "ward";
    if (OFFICE_USES[u]) return "office";
    // every other trade: the shop on the street, flats over it
    return L === 0 ? "shop" : "home";
  }

  /* ---- THE PLAN ----------------------------------------------------------
     o: { ixMin, ixMax, izMin, izMax, sEdge, hasStair, storeys, FH,
          landings [{L, z0, z1}], holes [{s, a0, a1, y0, y1}] (the windows
          and doors in the shell: s 0 front, 1 back, 2 -x, 3 +x; a along the
          wall), doorHalf, use, kind, name, ox, oz (a salt) }
     -> [{ L, prog, fy, ceil, rooms [{kind, x0, x1, z0, z1}],
           walls [{x0, x1, z0, z1, run: "x"|"z", gaps [{a0, a1, leaf}]}],
           keep [rects that stay clear: doors' swings, the street door] }] */
  function plan(o) {
    const out = [];
    const FH = o.FH || 3.4;
    for (let L = 0; L < o.storeys; L++) {
      const fy = L === 0 ? 0.08 : L * FH, ceil = (L + 1) * FH - 0.2;
      const S = { L: L, prog: programOf(o, L), fy: fy, ceil: ceil, rooms: [], walls: [], keep: [] };
      const lo = L * FH + 0.25, hi = (L + 1) * FH - 0.25;
      // is there an opening in shell face s across a +-0.15 at this storey?
      const holeAt = function (s, a) {
        for (const h of o.holes || []) if (h.s === s && h.a0 < a + 0.16 && h.a1 > a - 0.16 && h.y0 < hi && h.y1 > lo) return true;
        return false;
      };
      // a wall position near `t` in [a, b] that meets no window on faces fs
      const clearPos = function (t, a, b, fs) {
        for (let k = 0; k <= 30; k++) {
          for (const sg of k ? [1, -1] : [1]) {
            const v = t + sg * k * 0.1;
            if (v < a || v > b) continue;
            if (!fs.some(function (s) { return holeAt(s, v + T / 2) || holeAt(s, v - T / 2); })) return v;
          }
        }
        return Math.max(a, Math.min(b, t));
      };
      if (L === 0) planGround(o, S, clearPos);
      else planUpper(o, S, clearPos);
      out.push(S);
    }
    return out;
  }

  // a wall that runs along x at z (its thickness centred on z)
  function wallX(S, x0, x1, z, gaps) { const w = { x0: x0, x1: x1, z0: z - T / 2, z1: z + T / 2, run: "x", gaps: gaps || [] }; S.walls.push(w); return w; }
  function wallZ(S, x, z0, z1, gaps) { const w = { x0: x - T / 2, x1: x + T / 2, z0: z0, z1: z1, run: "z", gaps: gaps || [] }; S.walls.push(w); return w; }
  function room(S, kind, x0, x1, z0, z1) { const r = { kind: kind, x0: x0, x1: x1, z0: z0, z1: z1 }; S.rooms.push(r); return r; }
  // a door in a wall: the swing (a leaf open square to the wall) and the
  // floor in front of it on both sides stay clear
  function gap(S, w, c, side, width) {
    const wd = width || DW, a0 = c - wd / 2, a1 = c + wd / 2;
    const g = { a0: a0, a1: a1, side: side || 1 };
    w.gaps.push(g);
    if (w.run === "x") S.keep.push({ x0: a0 - 0.1, x1: a1 + 0.1, z0: w.z0 - 1.0, z1: w.z1 + 1.0 });
    else S.keep.push({ x0: w.x0 - 1.0, x1: w.x1 + 1.0, z0: a0 - 0.1, z1: a1 + 0.1 });
    return g;
  }

  function planGround(o, S, clearPos) {
    const ixMin = o.ixMin, ixMax = o.ixMax, izMin = o.izMin, izMax = o.izMax;
    const dh = o.doorHalf || 0.9;
    // the street door's swing and the walk in from it
    S.keep.push({ x0: -dh - 0.7, x1: dh + 0.7, z0: izMin, z1: izMin + 2.4 });
    // THE STAIR behind its own wall, with a door at its foot (the front end):
    // the way island_venue.js stairwell() walls it for a shop, so a shop
    // fit-out that clears this floor puts back the same wall
    // (it starts a metre in from the front wall: the street door's leaves
    // swing back against that wall, and the front band is the walk from the
    // street door to the foot of the stair)
    let x0 = ixMin;
    if (o.hasStair) {
      const xw = o.sEdge + 0.2;
      wallZ(S, xw, izMin + 1.05, izMax);
      x0 = xw + T / 2;
      S.keep.push({ x0: o.sEdge - 0.4, x1: Math.max(-dh, xw + 0.6), z0: izMin, z1: izMin + 1.6 });
    }
    const W = ixMax - x0, D = izMax - izMin;
    const prog = S.prog;
    const faces = o.hasStair ? [3] : [2, 3];
    if (prog === "church" || prog === "mosque") { room(S, prog === "church" ? "nave" : "prayer", x0, ixMax, izMin, izMax); return; }
    if (prog === "store") return planStore(o, S, x0);
    if (prog === "shop") {
      // the stockroom across the back, its door at the counter end
      const zb = clearPos(izMax - Math.min(2.8, D * 0.26), izMin + 4.5, izMax - 1.8, faces);
      const w = wallX(S, x0, ixMax, zb);
      gap(S, w, ixMax - 1.2, 1);
      room(S, "sales", x0, ixMax, izMin, zb - T / 2);
      room(S, "stock", x0, ixMax, zb + T / 2, izMax);
      return;
    }
    // home, office, school: a front room off the street door, the back
    // room(s) behind a wall across the plate
    const zc = clearPos(izMin + Math.max(4.0, D * (prog === "school" ? 0.36 : 0.52)), izMin + 3.6, izMax - 2.6, faces);
    const front = prog === "home" ? "living" : prog === "school" ? "lobby" : "reception";
    room(S, front, x0, ixMax, izMin, zc - T / 2);
    const w = wallX(S, x0, ixMax, zc);
    const zr0 = zc + T / 2;
    const backKind = prog === "home" ? "kitchen" : prog === "school" ? "classroom" : "office";
    if (!o.hasStair && prog === "home") {
      // a bungalow: kitchen, bathroom and bedroom across the back
      const bw = Math.min(2.3, W * 0.22), kw = (W - bw - 2 * T) * 0.45;
      const xa = clearPos(x0 + kw, x0 + 2.4, ixMax - bw - 3, [0, 1]), xb = clearPos(xa + T + bw, xa + 1.8, ixMax - 2.6, [0, 1]);
      wallZ(S, xa, zr0, izMax); wallZ(S, xb, zr0, izMax);
      room(S, "kitchen", x0, xa - T / 2, zr0, izMax);
      room(S, "bath", xa + T / 2, xb - T / 2, zr0, izMax);
      room(S, "bedroom", xb + T / 2, ixMax, zr0, izMax);
      gap(S, w, x0 + Math.min(1.0, (xa - x0) / 2), 1, 1.2);
      gap(S, w, (xa + xb) / 2, 1);
      gap(S, w, Math.min(ixMax - 0.7, xb + 1.0), 1);
      return;
    }
    if (W >= 8.4) {
      // a wide plate: two rooms behind the wall, each with its own door
      const xm = clearPos(x0 + W * 0.55, x0 + 3.5, ixMax - 3, [1]);
      wallZ(S, xm, zr0, izMax);
      room(S, backKind, x0, xm - T / 2, zr0, izMax);
      room(S, prog === "home" ? "study" : prog === "school" ? "classroom" : "meeting", xm + T / 2, ixMax, zr0, izMax);
      gap(S, w, x0 + 1.0, 1, prog === "home" ? 1.2 : DW);
      gap(S, w, ixMax - 1.0, 1);
    } else {
      room(S, backKind, x0, ixMax, zr0, izMax);
      gap(S, w, x0 + 1.0, 1, prog === "home" ? 1.2 : DW);
    }
  }

  // a warehouse floor: racking, and the site office in a front corner
  function planStore(o, S, x0) {
    const ixMax = o.ixMax, izMin = o.izMin, izMax = o.izMax;
    const ow = Math.min(3.2, (ixMax - x0) * 0.3), od = Math.min(3.2, (izMax - izMin) * 0.3);
    if (ixMax - x0 > 7 && izMax - izMin > 7) {
      const xw = ixMax - ow, zw = izMin + od;
      const a = wallZ(S, xw, izMin, zw + T / 2);
      wallX(S, xw - T / 2, ixMax, zw);
      gap(S, a, izMin + od - 0.7, -1);
      room(S, "siteoffice", xw + T / 2, ixMax, izMin, zw - T / 2);
    }
    room(S, "storage", x0, ixMax, izMin, izMax);
  }

  function planUpper(o, S, clearPos) {
    const ixMax = o.ixMax, izMin = o.izMin, izMax = o.izMax;
    const lg = (o.landings || []).find(function (l) { return l.L === S.L; }) || null;
    let xc = o.hasStair ? o.sEdge + 0.1 : o.ixMin;
    const prog = S.prog;
    if (!o.hasStair || ixMax - (xc + COR + T) < 3.0) { room(S, roomKinds(o, S)[0], xc, ixMax, izMin, izMax); return; }
    // THE LANDING CORRIDOR along the stairwell, the rooms off it
    // A FLAT's hallway is behind its own front door: a wall along the
    // stairwell, the door where the stair lands (a house's landing is open)
    const kinds0 = roomKinds(o, S);
    if (kinds0[0] === "living" && lg) {
      const fw = wallZ(S, xc + T / 2, izMin, izMax);
      gap(S, fw, Math.max(lg.z0 + 0.6, Math.min(lg.z1 - 0.6, (lg.z0 + lg.z1) / 2)), 1, 1.0);
      xc += T;
    }
    const xw = xc + COR + T / 2;
    const cw = wallZ(S, xw, izMin, izMax);
    room(S, "corridor", xc, xw - T / 2, izMin, izMax);
    if (lg) S.keep.push({ x0: xc - 0.1, x1: xw - T / 2, z0: lg.z0, z1: lg.z1 });
    const x0 = xw + T / 2, W = ixMax - x0, D = izMax - izMin;
    const kinds = roomKinds(o, S);
    const wet = BATH;
    // three bands front to back: a room, the wet room, a room (two on a short plate)
    if (D < 7.2) {
      const z1 = clearPos(izMax - wet - T / 2, izMin + 3, izMax - 1.8, [3]);
      wallX(S, x0, ixMax, z1);
      room(S, kinds[0], x0, ixMax, izMin, z1 - T / 2);
      room(S, kinds[1], x0, ixMax, z1 + T / 2, izMax);
      gap(S, cw, (izMin + z1) / 2 + 0.6, 1);
      gap(S, cw, (z1 + izMax) / 2, 1);
      return;
    }
    const front = (D - wet - 2 * T) * (lg && lg.z0 > (izMin + izMax) / 2 ? 0.52 : 0.48);
    const z1 = clearPos(izMin + front, izMin + 3, izMax - wet - 3.2, [3]);
    const z2 = clearPos(z1 + T + wet, z1 + T + 1.8, Math.min(izMax - 2.8, z1 + T + 2.8), [3]);
    const wa = wallX(S, x0, ixMax, z1), wb = wallX(S, x0, ixMax, z2);
    room(S, kinds[0], x0, ixMax, izMin, z1 - T / 2);
    room(S, kinds[2], x0, ixMax, z2 + T / 2, izMax);
    // the wet band: the bathroom by the corridor, and on a wide plate a
    // walk-in closet (or a store) behind it off the front room
    const wetW = Math.min(W, 3.2);
    if (W - wetW > 1.6) {
      const xs = x0 + wetW;
      wallZ(S, xs + T / 2, z1 + T / 2, z2 - T / 2);
      room(S, kinds[1], x0, xs, z1 + T / 2, z2 - T / 2);
      room(S, prog === "home" ? "closet" : "storeroom", xs + T, ixMax, z1 + T / 2, z2 - T / 2);
      gap(S, wa, Math.min(ixMax - 0.6, xs + T + (ixMax - xs - T) / 2), 1);
    } else {
      room(S, kinds[1], x0, ixMax, z1 + T / 2, z2 - T / 2);
    }
    gap(S, cw, Math.max(izMin + 0.7, z1 - 1.0), 1);
    gap(S, cw, (z1 + z2) / 2, 1);
    gap(S, cw, Math.min(izMax - 0.7, z2 + 1.0), 1);
  }
  function roomKinds(o, S) {
    const prog = S.prog, u = useOf(o), L = S.L;
    if (prog === "home") {
      const flats = TRADE_RES[u] || o.storeys >= 4 || u === "trade" || (u !== "house" && u !== "villa");
      if (flats) return ["living", "bath", "bedroom"];
      return L === 1 ? ["bedroom", "bath", "bedroom"] : ["bedroom", "bath", "study"];
    }
    if (prog === "ward") return ["ward", "wc", "ward"];
    if (prog === "school") return ["classroom", "wc", "classroom"];
    return ["office", "wc", L % 2 ? "meeting" : "office"];
  }

  /* ========================================================================
     DRESS: one storey's walls and rooms through the builder's kit.
     ctx: { dry, box(key, x, y, z, w, h, d, col, mask), light(x, y, z, r, i),
            furn(name, x, z, yaw, o) (on this storey's floor), col(x0, x1,
            z0, z1, y0, y1) (a collider, local), place(R, blocks, edges, W,
            D, front, tallY, t) (the builder's placeOnWalls with this
            storey's windows), cover(x, z, r), fixture(kind, x, z), books(x,
            z, yaw, L, D, levels, salt), FP (city/fitout_plans.js props),
            paint, trim, tone, salt, holes }
     ======================================================================== */
  const WALNUT = 0x5a3e2a, STEEL = 0x9aa0a6, CHROME = 0xc9cdd1, PORC = 0xf4f4f2;
  const RUGS = [0x7a4a3a, 0x3f5566, 0x8a7d62, 0x5b6b4a, 0x6b3f4f, 0x9a8b74];

  function dress(ctx, S) {
    const fy = S.fy, ceil = S.ceil;
    for (const w of S.walls) drawWall(ctx, S, w);
    for (const r of S.rooms) {
      const blocks = S.keep.slice();
      const fn = ROOMS[r.kind];
      if (fn) fn(ctx, S, r, blocks);
      if (r.kind !== "corridor" || r.z1 - r.z0 > 3) ctx.fixture("dome", (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
    }
    void fy; void ceil;
  }

  // a partition: plaster to the ceiling, its doorways cut through with a
  // lintel, casings both faces, skirting both faces, a leaf standing open
  function drawWall(ctx, S, w) {
    const fy = S.fy, top = S.ceil, H = top - fy;
    const alongX = w.run === "x";
    const a0 = alongX ? w.x0 : w.z0, a1 = alongX ? w.x1 : w.z1;
    const n0 = alongX ? w.z0 : w.x0, n1 = alongX ? w.z1 : w.x1, nc = (n0 + n1) / 2;
    const gaps = w.gaps.slice().sort(function (p, q) { return p.a0 - q.a0; });
    const B = function (key, a, y, n, la, h, ln, col, mask) {
      if (alongX) ctx.box(key, a, y, n, la, h, ln, col, mask);
      else ctx.box(key, n, y, a, ln, h, la, col, mask);
    };
    const solid = [];
    let s = a0;
    for (const g of gaps) { if (g.a0 > s + 0.01) solid.push([s, g.a0]); s = Math.max(s, g.a1); }
    if (a1 > s + 0.01) solid.push([s, a1]);
    for (const sp of solid) {
      const c = (sp[0] + sp[1]) / 2, L = sp[1] - sp[0];
      B("plaster", c, fy + H / 2, nc, L, H, T, ctx.paint, 63 & ~8 & ~4);
      if (alongX) ctx.col(sp[0], sp[1], n0, n1, fy - 0.05, top);
      else ctx.col(n0, n1, sp[0], sp[1], fy - 0.05, top);
      // skirting, both faces
      for (const sd of [-1, 1]) B("flat", c, fy + 0.05, nc + sd * (T / 2 + 0.008), L, 0.1, 0.016, ctx.trim);
    }
    for (const g of gaps) {
      const c = (g.a0 + g.a1) / 2, L = g.a1 - g.a0;
      B("plaster", c, fy + DH + (H - DH) / 2, nc, L, H - DH, T, ctx.paint, 63 & ~4);
      // the lining over the reveal and the architraves either side
      B("flat", g.a0 + 0.01, fy + DH / 2, nc, 0.02, DH, T + 0.004, ctx.trim);
      B("flat", g.a1 - 0.01, fy + DH / 2, nc, 0.02, DH, T + 0.004, ctx.trim);
      for (const sd of [-1, 1]) {
        const nn = nc + sd * (T / 2 + 0.01);
        B("flat", g.a0 - 0.035, fy + (DH + 0.07) / 2, nn, 0.07, DH + 0.07, 0.02, ctx.trim);
        B("flat", g.a1 + 0.035, fy + (DH + 0.07) / 2, nn, 0.07, DH + 0.07, 0.02, ctx.trim);
        B("flat", c, fy + DH + 0.035, nn, L + 0.14, 0.07, 0.02, ctx.trim);
      }
      // the door, open square to the wall on its swing side, hinged at a0
      const leafL = L - 0.04, sd = g.side || 1;
      const ln = nc + sd * (T / 2 + leafL / 2 + 0.01);
      B("flat", g.a0 + 0.04, fy + 1.03, ln, 0.04, 2.04, leafL, ctx.leaf || 0x8a6a4a);
      B("flat", g.a0 + 0.07, fy + 1.0, nc + sd * (T / 2 + leafL - 0.08), 0.03, 0.03, 0.12, CHROME);
      // the floor changes under the door: a threshold strip
      B("flat", c, fy + 0.004, nc, L, 0.008, T + 0.02, 0x8a8478);
    }
  }

  /* ---- room helpers ------------------------------------------------------ */
  function rectOf(r, pad) { pad = pad || 0; return { x0: r.x0 + pad, x1: r.x1 - pad, z0: r.z0 + pad, z1: r.z1 - pad }; }
  function hit(a, list) { for (const b of list) if (a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0) return true; return false; }
  function inside(a, r) { return a.x0 >= r.x0 - 1e-6 && a.x1 <= r.x1 + 1e-6 && a.z0 >= r.z0 - 1e-6 && a.z1 <= r.z1 + 1e-6; }
  // a frame along one wall of R: d into the room from the wall, t along it
  function wallFrame(R, edge) {
    if (edge === "x1") return { P: function (d, t) { return { x: R.x1 - d, z: t }; }, wx: function (sd) { return sd; }, wz: function (sd, st) { return st; }, yawIn: -Math.PI / 2, t0: R.z0, t1: R.z1 };
    if (edge === "x0") return { P: function (d, t) { return { x: R.x0 + d, z: t }; }, wx: function (sd) { return sd; }, wz: function (sd, st) { return st; }, yawIn: Math.PI / 2, t0: R.z0, t1: R.z1 };
    if (edge === "z1") return { P: function (d, t) { return { x: t, z: R.z1 - d }; }, wx: function (sd, st) { return st; }, wz: function (sd) { return sd; }, yawIn: Math.PI, t0: R.x0, t1: R.x1 };
    return { P: function (d, t) { return { x: t, z: R.z0 + d }; }, wx: function (sd, st) { return st; }, wz: function (sd) { return sd; }, yawIn: 0, t0: R.x0, t1: R.x1 };
  }
  // the builder's B for city/fitout_plans.js props, in local metres
  function Badapter(ctx, S) {
    return {
      fy: S.fy, ceil: S.ceil,
      box: function (x, y, z, w, h, d, col, o) { ctx.box(o && o.glow ? "glow" : "flat", x, y, z, w, h, d, col, o && o.faces != null ? o.faces : 63); return true; },
      lamp: function (x, z, y, o) { ctx.light(x, y, z, (o && o.r) || 2.2, (o && o.i) || 0.3); },
      furn: function (name, x, z, yaw, o) { return ctx.furn(name, x, z, yaw, o); },
      skin: function () {},
      // a ceiling light the prop asks for: the room's dome is the builder's
      light: function (x, z, o) { ctx.fixture((o && o.kind) || "dome", x, z); },
      solid: function () {}, loose: function () {}, loot: function () {}, person: function () {},
      tv: function (x, z, yaw, o) { tv(ctx, x, o.base, z, yaw, o.w); },
    };
  }
  // a flat screen on its stand (bezel, the dark glass, the foot)
  function tv(ctx, x, y, z, yaw, w) {
    const fx = Math.round(Math.sin(yaw)), fz = Math.round(Math.cos(yaw)), along = fx === 0;
    const h = w * 0.5625;
    const B = function (u, yy, v, su, sh, sv, c, key) { ctx.box(key || "flat", x + (along ? u : fx * v), yy, z + (along ? fz * v : u), along ? su : sv, sh, along ? sv : su, c); };
    B(0, y + 0.02, 0, 0.36, 0.02, 0.22, 0x1c1d20);
    B(0, y + 0.08, -0.02, 0.06, 0.12, 0.04, 0x1c1d20);
    B(0, y + 0.14 + h / 2, -0.03, w, h, 0.05, 0x141518);
    B(0, y + 0.14 + h / 2, -0.003, w - 0.03, h - 0.03, 0.002, 0x0b1a26);
  }
  function rug(ctx, S, cx, cz, w, d, col) { ctx.box("flat", cx, S.fy + 0.006, cz, w, 0.012, d, col, 63 & ~8); }

  // a piece against a wall where it fits (and its use stays in the room)
  function onWall(ctx, R, blocks, edges, W, D, front, tall, t) {
    const p = ctx.place(R, blocks, edges, W, D, front, tall ? [ctx.fy + 0.1, ctx.fy + tall] : null, t);
    if (p) blocks.push(p.use);
    return p;
  }

  /* ---- THE ROOMS ---------------------------------------------------------- */
  const ROOMS = {};
  ROOMS.corridor = function (ctx, S, r) {
    // a runner down it
    if (!ctx.dry) rug(ctx, S, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, Math.max(0.5, r.x1 - r.x0 - 0.45), r.z1 - r.z0 - 0.6, RUGS[(ctx.salt + S.L) % RUGS.length]);
  };
  ROOMS.living = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02), fy = S.fy, W = R.x1 - R.x0;
    const sofaLen = W > 3.4 ? 2.1 : 1.7;
    const sofa = onWall(ctx, R, blocks, ["z1", "x1", "x0"], sofaLen, 0.87, 1.4, null, 0.5);
    if (sofa) {
      const fx = Math.sin(sofa.yaw), fz = Math.cos(sofa.yaw), along = Math.abs(fx) < 0.5;
      ctx.furn("sofa", sofa.x, sofa.z, sofa.yaw, { len: sofaLen, tone: ctx.tone });
      if (!ctx.dry) {
        rug(ctx, S, sofa.x + fx * 1.05, sofa.z + fz * 1.05, along ? sofaLen + 0.4 : 1.8, along ? 1.8 : sofaLen + 0.4, RUGS[ctx.salt % RUGS.length]);
        ctx.furn("coffee", sofa.x + fx * 1.15, sofa.z + fz * 1.15, sofa.yaw, { len: Math.min(1.1, sofaLen * 0.55), deep: 0.55, tone: ctx.tone, atY: fy + 0.012 });
      }
      blocks.push({ x0: sofa.x + fx * 1.15 - 0.7, x1: sofa.x + fx * 1.15 + 0.7, z0: sofa.z + fz * 1.15 - 0.7, z1: sofa.z + fz * 1.15 + 0.7 });
      // the television across the room from the sofa, on the facing wall
      const opp = { z1: "z0", z0: "z1", x1: "x0", x0: "x1" }[sofa.edge];
      const tvp = onWall(ctx, R, blocks, [opp], 1.3, 0.45, 0.9, null, 0.5);
      if (tvp && !ctx.dry && ctx.FP && ctx.FP.drawTV) ctx.FP.drawTV(Badapter(ctx, S), tvp.x, tvp.z, tvp.yaw, 1.3);
      // an armchair beside it, facing in
      const ac = onWall(ctx, R, blocks, [sofa.edge === "z1" || sofa.edge === "z0" ? "x1" : "z1", "x0"], 0.95, 0.92, 0.6, null, 0.7);
      if (ac) ctx.furn("armchair", ac.x, ac.z, ac.yaw, { tone: ctx.tone });
      ctx.fixture("dome", sofa.x + fx * 1.4, sofa.z + fz * 1.4);
    }
    const bc = onWall(ctx, R, blocks, ["x1", "z1", "x0"], 0.9, 0.36, 0.6, 1.95, 0.85);
    if (bc && !ctx.dry) {
      ctx.furn("shelf", bc.x, bc.z, bc.yaw, { len: 0.9, deep: 0.34, h: 1.9, walnut: true });
      const gp = (1.9 - 0.35) / 4;
      ctx.books(bc.x, bc.z, bc.yaw, 0.9, 0.34, [0.30, 0.35 + gp, 0.35 + 2 * gp, 0.35 + 3 * gp], ctx.salt);
    }
    const pl = onWall(ctx, R, blocks, ["x1", "z1", "x0", "z0"], 0.5, 0.5, 0.2, null, 0.05);
    if (pl && ctx.FP && ctx.FP.plant && !ctx.dry) ctx.FP.plant(Badapter(ctx, S), pl.x, pl.z, fy, true, ctx.salt);
  };
  ROOMS.kitchen = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02), fy = S.fy;
    const W = R.x1 - R.x0, D = R.z1 - R.z0;
    // THE FITTED RUN on a wall with no window over it (city/fitout_plans.js's
    // carcasses, sink, hob, hood, wall units and fridge)
    const runL = Math.min(3.6, Math.max(2.0, Math.max(W, D) - 1.4));
    const k = onWall(ctx, R, blocks, ["x1", "x0", "z1", "z0"], runL, 0.64, 1.0, 2.25, 0.5);
    if (k) {
      if (!ctx.dry) kitchenRun(ctx, S, R, k, runL);
      ctx.col(k.rect.x0, k.rect.x1, k.rect.z0, k.rect.z1, fy, fy + 0.92);
    }
    tableHere(ctx, S, R, blocks, 4);
  };
  function kitchenRun(ctx, S, R, k, runL) {
    if (ctx.FP && ctx.FP.kitchen) {
      // the run along the wall k.edge: d along the wall, t across it
      const e = k.edge, alongX = e === "z0" || e === "z1";
      const tE = e === "x1" ? R.x1 : e === "x0" ? R.x0 : e === "z1" ? R.z1 : R.z0;
      const s = e === "x1" || e === "z1" ? 1 : -1;            // the room is toward -s
      const F = alongX
        ? { P: function (d, t) { return { x: d, z: t }; }, wx: function (sd) { return sd; }, wz: function (sd, st) { return st; } }
        : { P: function (d, t) { return { x: t, z: d }; }, wx: function (sd, st) { return st; }, wz: function (sd) { return sd; } };
      const c = alongX ? k.x : k.z;
      const plan = { kitchen: { behindBath: false, tEdge: tE, d0: c - runL / 2, d1: c + runL / 2 }, sK: s, sB: s, wood: 0x8a6a48, tenant: "tidy" };
      // (U only steers the splashback skin, which this builder does not draw)
      const U = { alongX: alongX, inX: alongX ? 0 : 1, inZ: alongX ? 1 : 0 };
      try { ctx.FP.kitchen(Badapter(ctx, S), U, F, plan, ctx.salt, false); } catch (e) { if (CBZ.debugRooms) console.warn("[island rooms kitchen]", e); }
    }
  }
  function tableHere(ctx, S, R, blocks, seats) {
    const T2 = [{ len: 1.6, deep: 0.9, seats: seats || 4 }, { len: 1.2, deep: 0.8, seats: 2 }, { len: 0.9, deep: 0.7, seats: 0 }];
    const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
    for (const t of T2) {
      for (let yi = 0; yi < 2; yi++) {
        const hx = (yi ? t.deep / 2 + 0.75 : t.len / 2 + 0.35), hz = (yi ? t.len / 2 + 0.35 : t.deep / 2 + 0.75);
        let best = null;
        for (let x = R.x0 + hx; x <= R.x1 - hx + 1e-6; x += 0.2) for (let z = R.z0 + hz; z <= R.z1 - hz + 1e-6; z += 0.2) {
          const rr = { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz };
          if (hit(rr, blocks)) continue;
          const sc = Math.hypot(x - cx, z - cz);
          if (!best || sc < best.sc) best = { x: x, z: z, rr: rr, sc: sc };
        }
        if (best) {
          ctx.furn("table", best.x, best.z, yi ? Math.PI / 2 : 0, { seats: t.seats, len: t.len, deep: t.deep, tone: ctx.tone });
          blocks.push(best.rr);
          ctx.cover(best.x, best.z, t.seats ? 1.0 : 0.75);
          ctx.fixture("pendant", best.x, best.z);
          return best;
        }
      }
    }
    return null;
  }
  ROOMS.bedroom = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02), fy = S.fy;
    const W = R.x1 - R.x0, D = R.z1 - R.z0;
    const wide = W >= 3.1 && D >= 3.1 ? 1.5 : 0.95, BL = 2.0;
    const bed = onWall(ctx, R, blocks, ["x1", "z1", "z0", "x0"], wide + 1.1, BL + 0.13, 0.7, null, 0.5);
    if (bed) {
      const fx = Math.sin(bed.yaw), fz = Math.cos(bed.yaw), along = Math.abs(fx) < 0.5;
      ctx.furn("bed", bed.x + fx * 0.06, bed.z + fz * 0.06, bed.yaw + Math.PI, { len: BL, wide: wide, tone: ctx.tone });
      if (!ctx.dry && ctx.FP && ctx.FP.nightstand) {
        const toHead = (BL + 0.13) / 2 - 0.22;
        const hx = bed.x - fx * toHead, hz = bed.z - fz * toHead;
        for (const sd of [-1, 1]) {
          const off = wide / 2 + 0.3, nx = hx + (along ? sd * off : 0), nz = hz + (along ? 0 : sd * off);
          // the stand's frame: d from the headboard wall, t across
          const Fr = along ? { P: function (d, t) { return { x: t, z: d }; }, wx: function (sd2, st) { return st; }, wz: function (sd2) { return sd2; } }
            : { P: function (d, t) { return { x: d, z: t }; }, wx: function (sd2) { return sd2; }, wz: function (sd2, st) { return st; } };
          const dd = along ? nz : nx, tt = along ? nx : nz, dir = along ? Math.sign(fz) : Math.sign(fx);
          const top = ctx.FP.nightstand(Badapter(ctx, S), Fr, dd, tt, WALNUT, dir, 0);
          if (ctx.FP.tableLamp) ctx.FP.tableLamp(Badapter(ctx, S), nx, nz, top, { r: 1.6, i: 0.2 });
        }
        rug(ctx, S, bed.x + fx * (BL / 2 + 0.5), bed.z + fz * (BL / 2 + 0.5), along ? wide + 0.6 : 0.8, along ? 0.8 : wide + 0.6, RUGS[(ctx.salt + 3) % RUGS.length]);
      }
      ctx.fixture("dome", bed.x + fx * 0.8, bed.z + fz * 0.8);
    }
    const wd = onWall(ctx, R, blocks, ["x0", "z0", "z1", "x1"], 1.2, 0.6, 0.8, 2.15, 0.5);
    if (wd) {
      ctx.furn("wardrobe", wd.x, wd.z, wd.yaw, { len: 1.2, deep: 0.6, h: 2.0 });
    }
    const dk = onWall(ctx, R, blocks, ["x1", "z1", "z0", "x0"], 1.1, 0.55, 0.9, null, 0.85);
    if (dk) { ctx.furn("credenza", dk.x, dk.z, dk.yaw, { len: 1.1, deep: 0.5, h: 0.8 }); }
  };
  ROOMS.closet = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02);
    for (const e of ["x1", "z0", "z1"]) {
      const p = onWall(ctx, R, blocks, [e], Math.min(1.6, (e === "x1" ? R.z1 - R.z0 : R.x1 - R.x0) - 0.2), 0.6, 0.6, 2.15, 0.5);
      if (p) ctx.furn("wardrobe", p.x, p.z, p.yaw, { len: Math.min(1.6, (e === "x1" ? R.z1 - R.z0 : R.x1 - R.x0) - 0.2), deep: 0.6, h: 2.1 });
    }
  };
  ROOMS.storeroom = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02);
    for (const e of ["x1", "z1", "z0"]) {
      const len = Math.min(1.8, (e === "x1" ? R.z1 - R.z0 : R.x1 - R.x0) - 0.3);
      const p = onWall(ctx, R, blocks, [e], len, 0.5, 0.7, 2.0, 0.5);
      if (p && !ctx.dry) { ctx.furn("shelf", p.x, p.z, p.yaw, { len: len, deep: 0.45, h: 1.9 }); cartons(ctx, S, p, len, 0.45, 1.9); }
    }
  };
  function wetRoom(ctx, S, r, blocks, bath) {
    const R = rectOf(r, 0.02), fy = S.fy;
    if (!ctx.dry) {
      // tiles to door height on the floor's own pale stone
      ctx.box("flat", (R.x0 + R.x1) / 2, fy + 0.008, (R.z0 + R.z1) / 2, R.x1 - R.x0, 0.016, R.z1 - R.z0, 0xd8d6d0, 63 & ~8);
    }
    const B = Badapter(ctx, S);
    // the WC on a wall, facing in
    const wc = onWall(ctx, R, blocks, ["x1", "z1", "z0", "x0"], 0.6, 0.7, 0.6, null, 0.2);
    if (wc && !ctx.dry && ctx.FP && ctx.FP.toilet) {
      const F = wallFrame(R, wc.edge), t = wc.edge === "x1" || wc.edge === "x0" ? wc.z : wc.x;
      ctx.FP.toilet(B, F, t, false);
    }
    if (wc) ctx.col(wc.rect.x0, wc.rect.x1, wc.rect.z0, wc.rect.z1, fy, fy + 0.45);
    // the basin on its vanity
    const vn = onWall(ctx, R, blocks, ["x1", "z1", "z0", "x0"], 0.65, 0.5, 0.6, null, 0.8);
    if (vn && !ctx.dry && ctx.FP && ctx.FP.vanity) {
      const e = vn.edge, alongX = e === "z0" || e === "z1";
      const tWall = e === "x1" ? R.x1 : e === "x0" ? R.x0 : e === "z1" ? R.z1 : R.z0;
      const s = e === "x1" || e === "z1" ? -1 : 1;
      const F = alongX ? { P: function (d, t) { return { x: d, z: t }; }, wx: function (sd) { return sd; }, wz: function (sd, st) { return st; } }
        : { P: function (d, t) { return { x: t, z: d }; }, wx: function (sd, st) { return st; }, wz: function (sd) { return sd; } };
      ctx.FP.vanity(B, F, alongX ? vn.x : vn.z, tWall, s);
      // the mirror over it
      const mp = alongX ? { x: vn.x, z: tWall + s * 0.012 } : { x: tWall + s * 0.012, z: vn.z };
      ctx.box("flat", mp.x, fy + 1.55, mp.z, alongX ? 0.6 : 0.02, 0.7, alongX ? 0.02 : 0.6, 0xaebcc4);
    }
    if (vn) ctx.col(vn.rect.x0, vn.rect.x1, vn.rect.z0, vn.rect.z1, fy, fy + 0.86);
    if (bath) {
      const bt = onWall(ctx, R, blocks, ["x1", "z1", "x0", "z0"], 1.7, 0.75, 0.5, null, 0.5);
      if (bt) {
        if (!ctx.dry) tub(ctx, S, bt);
        ctx.col(bt.rect.x0, bt.rect.x1, bt.rect.z0, bt.rect.z1, fy, fy + 0.55);
      }
    }
  }
  // a bath: a white tub with its rim and the hollow inside, the taps
  function tub(ctx, S, p) {
    const fy = S.fy, along = p.edge === "z0" || p.edge === "z1";
    const L = 1.7, Wd = 0.75, H = 0.55, rim = 0.07;
    const X = function (u, v) { return along ? { x: p.x + u, z: p.z + v } : { x: p.x + v, z: p.z + u }; };
    const bx = function (u, y, v, su, h, sv, c) { const q = X(u, v); ctx.box("flat", q.x, y, q.z, along ? su : sv, h, along ? sv : su, c); };
    bx(0, fy + 0.05, 0, L - 0.04, 0.1, Wd - 0.04, 0xe2e2de);             // plinth
    bx(0, fy + 0.35, -Wd / 2 + rim / 2, L, H - 0.1, rim, PORC);          // the four sides
    bx(0, fy + 0.35, Wd / 2 - rim / 2, L, H - 0.1, rim, PORC);
    bx(-L / 2 + rim / 2, fy + 0.35, 0, rim, H - 0.1, Wd - 2 * rim, PORC);
    bx(L / 2 - rim / 2, fy + 0.35, 0, rim, H - 0.1, Wd - 2 * rim, PORC);
    bx(0, fy + 0.13, 0, L - 2 * rim, 0.06, Wd - 2 * rim, 0xe8ecec);      // the bottom of the tub
    bx(0, fy + H - 0.02, 0, L + 0.02, 0.04, Wd + 0.02, 0xf8f8f6);        // the rim (a frame, see the sides)
    bx(-L / 2 + 0.16, fy + H + 0.08, 0, 0.04, 0.16, 0.04, CHROME);       // the mixer
    bx(-L / 2 + 0.24, fy + H + 0.15, 0, 0.14, 0.03, 0.03, CHROME);
  }
  ROOMS.bath = function (ctx, S, r, blocks) { wetRoom(ctx, S, r, blocks, true); };
  ROOMS.wc = function (ctx, S, r, blocks) { wetRoom(ctx, S, r, blocks, false); };
  ROOMS.study = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02);
    const dk = onWall(ctx, R, blocks, ["x1", "z1", "z0"], 1.3, 0.65, 1.0, null, 0.5);
    if (dk) { ctx.furn("desk", dk.x, dk.z, dk.yaw + Math.PI, { len: 1.3, deep: 0.62 }); chairAt(ctx, dk, 0.75); ctx.cover(dk.x, dk.z, 0.75); }
    for (let i = 0; i < 2; i++) {
      const bc = onWall(ctx, R, blocks, ["x0", "z1", "z0", "x1"], 0.9, 0.36, 0.6, 1.95, 0.2 + i * 0.3);
      if (bc && !ctx.dry) { ctx.furn("shelf", bc.x, bc.z, bc.yaw, { len: 0.9, deep: 0.34, h: 1.9, walnut: true }); ctx.books(bc.x, bc.z, bc.yaw, 0.9, 0.34, [0.30, 0.74, 1.13, 1.52], ctx.salt + i * 7); }
    }
    const ac = onWall(ctx, R, blocks, ["z1", "x1", "z0"], 0.95, 0.92, 0.6, null, 0.85);
    if (ac) ctx.furn("armchair", ac.x, ac.z, ac.yaw, { tone: ctx.tone });
  };
  // a chair pulled up to the desk p, d m out from the desk's wall side
  function chairAt(ctx, p, d) {
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    ctx.furn("taskChair", p.x + fx * d, p.z + fz * d, p.yaw + Math.PI, {});
  }
  ROOMS.office = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02);
    for (let i = 0; i < 4; i++) {
      const dk = onWall(ctx, R, blocks, ["x1", "z1", "z0", "x0"], 1.4, 0.7, 1.1, null, 0.15 + i * 0.25);
      if (!dk) break;
      ctx.furn("desk", dk.x, dk.z, dk.yaw + Math.PI, { len: 1.4, deep: 0.7 });
      chairAt(ctx, dk, 0.8);
      ctx.cover(dk.x, dk.z, 0.75);
    }
    for (let i = 0; i < 2; i++) {
      const fc = onWall(ctx, R, blocks, ["x0", "z1", "z0", "x1"], 0.5, 0.62, 0.7, 1.4, 0.9 - i * 0.12);
      if (fc) ctx.furn("locker", fc.x, fc.z, fc.yaw, { len: 0.5, deep: 0.6, h: 1.32, n: 1 });
    }
    const pl = onWall(ctx, R, blocks, ["x1", "z0", "z1"], 0.5, 0.5, 0.2, null, 0.95);
    if (pl && ctx.FP && ctx.FP.plant && !ctx.dry) ctx.FP.plant(Badapter(ctx, S), pl.x, pl.z, S.fy, true, ctx.salt + 5);
  };
  ROOMS.meeting = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02);
    tableHere(ctx, S, R, blocks, 6);
    const cr = onWall(ctx, R, blocks, ["x1", "z1", "x0"], 1.4, 0.45, 0.6, null, 0.5);
    if (cr) ctx.furn("credenza", cr.x, cr.z, cr.yaw, { len: 1.4, deep: 0.45, h: 0.75 });
  };
  ROOMS.reception = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02);
    // the counter faces the street door from the back of the room
    // (the zone is the counter and the floor behind it where the clerk sits)
    const cl = Math.min(2.6, R.x1 - R.x0 - 2.2);
    const ct = cl > 1.2 ? onWall(ctx, R, blocks, ["z1"], cl, 1.7, 1.5, null, 0.55) : null;
    if (ct) {
      ctx.furn("counter", ct.x, ct.rect.z0 + 0.35, Math.PI, { len: cl, deep: 0.7 });
      ctx.furn("taskChair", ct.x, ct.rect.z1 - 0.55, Math.PI, {});
    }
    for (const e of ["x1", "x0"]) {
      const bn = onWall(ctx, R, blocks, [e], 1.8, 0.56, 0.9, null, 0.35);
      if (bn) ctx.furn("bench", bn.x, bn.z, bn.yaw, { len: 1.8 });
    }
    const pl = onWall(ctx, R, blocks, ["x1", "z0", "x0"], 0.5, 0.5, 0.2, null, 0.05);
    if (pl && ctx.FP && ctx.FP.plant && !ctx.dry) ctx.FP.plant(Badapter(ctx, S), pl.x, pl.z, S.fy, true, ctx.salt + 9);
  };
  ROOMS.lobby = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02);
    for (const e of ["x1", "z1"]) {
      const bn = onWall(ctx, R, blocks, [e], 2.0, 0.56, 0.9, null, 0.5);
      if (bn) ctx.furn("bench", bn.x, bn.z, bn.yaw, { len: 2.0 });
    }
    // the noticeboard: cork in a frame, papers pinned on it
    const nb = onWall(ctx, R, blocks, ["x1", "x0", "z1"], 1.6, 0.06, 0.6, null, 0.6);
    if (nb && !ctx.dry) board(ctx, S, nb, 1.6, 1.0, 0x9a7a52, true);
    const cab = onWall(ctx, R, blocks, ["x0", "z1", "x1"], 1.4, 0.45, 0.8, 1.9, 0.3);
    if (cab) ctx.furn("credenza", cab.x, cab.z, cab.yaw, { len: 1.4, deep: 0.45, h: 0.9 });
  };
  // a board on the wall: a frame, its face, a chalk / marker tray, papers
  function board(ctx, S, p, W, H, face, papers) {
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), along = Math.abs(fx) < 0.5;
    const y = S.fy + 0.95 + H / 2;
    const bx = function (u, yy, v, su, h, sv, c) { ctx.box("flat", p.x + (along ? u : fx * v), yy, p.z + (along ? fz * v : u), along ? su : sv, h, along ? sv : su, c); };
    bx(0, y, -0.01, W + 0.08, H + 0.08, 0.025, 0x6b6e72);
    bx(0, y, 0.004, W, H, 0.01, face);
    bx(0, y - H / 2 - 0.04, 0.04, W, 0.025, 0.07, 0x6b6e72);
    if (papers) for (let i = 0; i < 6; i++) {
      const u = -W / 2 + 0.2 + (i % 3) * (W - 0.4) / 2, yy = y + (i < 3 ? 0.22 : -0.18);
      bx(u, yy, 0.011, 0.21, 0.29, 0.003, [0xf2f0ea, 0xf3e9b5, 0xe9eef3][i % 3]);
    }
  }
  ROOMS.classroom = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02), fy = S.fy;
    const W = R.x1 - R.x0, D = R.z1 - R.z0;
    // the board on the long wall away from the door side (x1), the class facing it
    const longX = W >= D;
    const bEdge = longX ? "z1" : "x1";
    const bd = onWall(ctx, R, blocks, [bEdge], Math.min(3.2, (longX ? W : D) - 1.2), 0.06, 1.4, null, 0.5);
    if (bd && !ctx.dry) board(ctx, S, bd, Math.min(3.2, (longX ? W : D) - 1.2), 1.15, 0x24352c, false);
    // the teacher's desk in front of it
    const fx = longX ? 0 : -1, fz = longX ? -1 : 0;
    const bx = bd ? bd.x : (longX ? (R.x0 + R.x1) / 2 : R.x1), bz = bd ? bd.z : (longX ? R.z1 : (R.z0 + R.z1) / 2);
    const tx = bx + fx * 1.3 + (longX ? -W * 0.25 : 0), tz = bz + fz * 1.3 + (longX ? 0 : -D * 0.25);
    const tr = { x0: tx - 0.8, x1: tx + 0.8, z0: tz - 0.8, z1: tz + 0.8 };
    if (inside(tr, R) && !hit(tr, blocks)) {
      // (a desk's yaw points from its sitter to it: the teacher faces the class)
      ctx.furn("desk", tx, tz, Math.atan2(fx, fz), { len: 1.4, deep: 0.7 });
      ctx.cover(tx, tz, 0.75);
      blocks.push(tr);
    }
    // the pupils' desks in rows facing the board
    const across = longX ? W : D, deep = longX ? D : W;
    const nC = Math.max(1, Math.floor((across - 1.2) / 1.5)), nR = Math.max(1, Math.floor((deep - 3.0) / 1.45));
    for (let i = 0; i < nR; i++) for (let j = 0; j < nC; j++) {
      const a = -(nC - 1) * 0.75 + j * 1.5, b = 2.5 + i * 1.45;
      const x = longX ? (R.x0 + R.x1) / 2 + a : bx + fx * b, z = longX ? bz + fz * b : (R.z0 + R.z1) / 2 + a;
      const rr = { x0: x - 0.5, x1: x + 0.5, z0: z - 0.6, z1: z + 0.6 };
      if (!inside(rr, R) || hit(rr, blocks)) continue;
      ctx.furn("desk", x, z, Math.atan2(-fx, -fz), { len: 1.0, deep: 0.5 });
      ctx.furn("chair", x + fx * 0.55, z + fz * 0.55, Math.atan2(-fx, -fz), {});
      blocks.push(rr);
      if (i === 0) ctx.cover(x, z, 0.6);
    }
    ctx.fixture("dome", (R.x0 + R.x1) / 2, (R.z0 + R.z1) / 2);
  };
  ROOMS.ward = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02), fy = S.fy;
    for (let i = 0; i < 4; i++) {
      const bed = onWall(ctx, R, blocks, ["x1"], 1.3, 2.15, 1.0, null, 0.12 + i * 0.27);
      if (!bed) break;
      ctx.furn("bed", bed.x + 0.06 * Math.sin(bed.yaw), bed.z, bed.yaw + Math.PI, { len: 2.0, wide: 0.95, tone: { cloth: 0xc9d4dc, linen: 0xe8ecef, wood: 0xb9bec4, frame: 0x9aa0a6 } });
      if (!ctx.dry) {
        // the curtain on its rail, drawn back against the next bed
        const cz = bed.rect.z1 + 0.15;
        ctx.box("flat", bed.x - 0.5, ceilOf(S) - 0.25, cz, 2.3, 0.03, 0.03, STEEL);
        ctx.box("flat", bed.x - 0.2, fy + 1.15, cz, 0.5, 1.8, 0.04, 0x8fb3b8);
      }
    }
    const cab = onWall(ctx, R, blocks, ["x0", "z1", "z0"], 1.2, 0.5, 0.8, null, 0.5);
    if (cab) ctx.furn("credenza", cab.x, cab.z, cab.yaw, { len: 1.2, deep: 0.45, h: 0.9 });
  };
  function ceilOf(S) { return S.ceil; }

  /* ---- THE SHOP: the sales floor and its stockroom ------------------------ */
  ROOMS.sales = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02);
    // the counter by the stockroom door, the till on it, facing the shop
    const ct = onWall(ctx, R, blocks, ["z1"], 2.2, 1.6, 1.2, null, 0.85);
    if (ct) {
      ctx.furn("counter", ct.x, ct.z - 0.4, Math.PI, { len: 2.2, deep: 0.7 });
      if (!ctx.dry) {
        ctx.box("flat", ct.x - 0.5, S.fy + 1.02, ct.z - 0.4, 0.36, 0.1, 0.3, 0x2a2c30);     // the till
        ctx.box("flat", ct.x - 0.5, S.fy + 1.17, ct.z - 0.32, 0.3, 0.2, 0.03, 0x1b2a3c);
      }
    }
    // shelving down both side walls, goods on every board
    for (const e of ["x0", "x1"]) for (let i = 0; i < 3; i++) {
      const p = onWall(ctx, R, blocks, [e], 1.2, 0.45, 0.8, 2.0, 0.25 + i * 0.3);
      if (p && !ctx.dry) { ctx.furn("shelf", p.x, p.z, p.yaw, { len: 1.2, deep: 0.42, h: 1.8 }); goods(ctx, S, p, 1.2, 0.42, ctx.salt + i); }
    }
    // a gondola down the middle: two runs back to back
    const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2 + 0.4, gl = Math.min(2.4, R.z1 - R.z0 - 5);
    const gr = { x0: cx - 1.4, x1: cx + 1.4, z0: cz - gl / 2 - 0.3, z1: cz + gl / 2 + 0.3 };
    if (gl > 1 && R.x1 - R.x0 > 5 && !hit(gr, blocks)) {
      for (const sd of [-1, 1]) {
        const p = { x: cx + sd * 0.23, z: cz, yaw: sd > 0 ? Math.PI / 2 : -Math.PI / 2 };
        ctx.furn("shelf", p.x, p.z, p.yaw, { len: gl, deep: 0.42, h: 1.4 });
        if (!ctx.dry) goods(ctx, S, p, gl, 0.42, ctx.salt + 11 + sd);
      }
      ctx.col(cx - 0.45, cx + 0.45, cz - gl / 2, cz + gl / 2, S.fy, S.fy + 1.4);
      blocks.push(gr);
    }
  };
  ROOMS.stock = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02);
    for (let i = 0; i < 4; i++) {
      const p = onWall(ctx, R, blocks, ["z1", "x0"], 1.6, 0.5, 0.8, 2.1, 0.1 + i * 0.3);
      if (p && !ctx.dry) { ctx.furn("shelf", p.x, p.z, p.yaw, { len: 1.6, deep: 0.48, h: 2.0 }); cartons(ctx, S, p, 1.6, 0.48, 2.0); }
    }
  };
  // what a shop's shelf holds: packets, tins and bottles at their sizes, in
  // the colours products come in, never one block per board
  function goods(ctx, S, p, L, D, salt) {
    const levels = [0.36, 0.76, 1.16, 1.52];
    const PAL = [0xc23b2e, 0x2f6fb0, 0xe0b23a, 0x3c8a4a, 0xf2efe6, 0x6b3a7a, 0xd9792b, 0x2a2a2e];
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), swap = (Math.round(p.yaw / (Math.PI / 2)) & 1) === 1;
    for (let li = 0; li < levels.length; li++) {
      let lat = -L / 2 + 0.05, n = 0;
      const kind = (h01(p.x + li, p.z, salt) * 3) | 0;     // packets, tins, bottles
      while (lat < L / 2 - 0.1 && n < 18) {
        const hh = h01(p.x + lat * 7.3, p.z + li * 2.9, salt + n);
        const w = kind === 0 ? 0.12 + hh * 0.06 : kind === 1 ? 0.08 : 0.07;
        const h = kind === 0 ? 0.2 + hh * 0.08 : kind === 1 ? 0.11 : 0.26;
        const d = kind === 0 ? 0.07 : w;
        if (h01(lat * 11.1 + p.x, li - p.z, salt + 41) < 0.1) { lat += w + 0.05; n++; continue; }
        const col = PAL[(h01(p.x - lat * 3.3, p.z + li, salt + 17) * PAL.length) | 0];
        for (let row = 0; row < 2; row++) {
          const la = lat + w / 2, fw = -D / 2 + 0.06 + d / 2 + row * (d + 0.03);
          const wx = p.x + la * c + fw * s, wz = p.z - la * s + fw * c;
          ctx.box("flat", wx, S.fy + levels[li] + h / 2, wz, swap ? d : w, h, swap ? w : d, col, 63 & ~8);
          if (kind === 2) ctx.box("flat", wx, S.fy + levels[li] + h + 0.03, wz, 0.03, 0.06, 0.03, 0x2a2a2a);
          if (kind === 1) ctx.box("flat", wx, S.fy + levels[li] + h + 0.003, wz, (swap ? d : w) * 0.9, 0.006, (swap ? w : d) * 0.9, 0xb9bec4);
        }
        lat += w + 0.015; n++;
      }
    }
  }
  // cartons on a storage shelf: brown boxes with their tape line
  function cartons(ctx, S, p, L, D, H) {
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), swap = (Math.round(p.yaw / (Math.PI / 2)) & 1) === 1;
    const levels = [0.08, H * 0.36, H * 0.68];
    for (let li = 0; li < levels.length; li++) {
      let lat = -L / 2 + 0.04, n = 0;
      while (lat < L / 2 - 0.25 && n < 6) {
        const hh = h01(p.x + lat * 5.1, p.z + li * 3.7, 0xca7 + n);
        const w = 0.3 + hh * 0.22, h = Math.min(0.42, 0.22 + hh * 0.2), d = Math.min(D - 0.06, 0.32 + hh * 0.1);
        if (hh < 0.15) { lat += 0.3; n++; continue; }
        const la = lat + w / 2, fw = -D / 2 + 0.03 + d / 2;
        const wx = p.x + la * c + fw * s, wz = p.z - la * s + fw * c;
        const col = [0xa8824f, 0x9a7444, 0xb38f5c][(hh * 3) | 0];
        ctx.box("flat", wx, S.fy + levels[li] + h / 2, wz, swap ? d : w, h, swap ? w : d, col, 63 & ~8);
        ctx.box("flat", wx, S.fy + levels[li] + h + 0.002, wz, swap ? d * 0.98 : 0.05, 0.004, swap ? 0.05 : d * 0.98, 0xc9b38a);
        lat += w + 0.03; n++;
      }
    }
  }

  /* ---- THE WAREHOUSE FLOOR ------------------------------------------------ */
  ROOMS.siteoffice = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.02);
    const dk = onWall(ctx, R, blocks, ["x1", "z0"], 1.3, 0.65, 0.9, null, 0.5);
    if (dk) { ctx.furn("desk", dk.x, dk.z, dk.yaw + Math.PI, { len: 1.3, deep: 0.62 }); chairAt(ctx, dk, 0.75); ctx.cover(dk.x, dk.z, 0.75); }
    const fc = onWall(ctx, R, blocks, ["z0", "x1", "z1"], 0.5, 0.62, 0.7, 1.4, 0.9);
    if (fc) ctx.furn("locker", fc.x, fc.z, fc.yaw, { len: 0.5, deep: 0.6, h: 1.32, n: 1 });
  };
  ROOMS.storage = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.05), fy = S.fy;
    // the floor's painted aisle lines would go here; the racking: runs of
    // bays along z, 1.1 m deep, back to back pairs with 3 m aisles
    const runZ0 = R.z0 + 3.2, runZ1 = R.z1 - 0.4;
    if (runZ1 - runZ0 < 2.8) return;
    const len = runZ1 - runZ0, bays = Math.max(1, Math.floor(len / 2.7)), bl = len / bays;
    const H = Math.min(S.ceil - fy - 0.5, 4.2);
    const lv = H > 3.3 ? [0.0, 1.5, 3.0] : [0.0, 1.4];
    const xs = [];
    for (let x = R.x0 + 0.6; x + 1.1 <= R.x1 - 0.2; x += 4.4) xs.push(x);            // one run against -x, then pairs
    for (const x of xs) {
      const pair = x === xs[0] ? [x] : [x, x + 1.15];
      for (const rx of pair) {
        if (rx + 1.1 > R.x1 - 0.1) continue;
        const rr = { x0: rx, x1: rx + 1.1, z0: runZ0, z1: runZ1 };
        if (hit(rr, blocks)) continue;
        if (!ctx.dry) rack(ctx, S, rx + 0.55, runZ0, runZ1, bays, bl, lv, H);
        ctx.col(rx, rx + 1.1, runZ0, runZ1, fy, fy + H);
        blocks.push(rr);
      }
    }
    if (!ctx.dry) {
      // a pallet truck parked in the aisle by the door
      const px = Math.min(R.x1 - 1.2, R.x0 + 2.6), pz = R.z0 + 1.6;
      ctx.box("flat", px, fy + 0.04, pz, 0.55, 0.08, 1.15, 0xd8a52a);
      ctx.box("flat", px, fy + 0.25, pz - 0.6, 0.55, 0.42, 0.2, 0xd8a52a);
      ctx.box("flat", px, fy + 0.75, pz - 0.75, 0.05, 1.0, 0.05, 0x2a2a2a);
      ctx.box("flat", px, fy + 1.25, pz - 0.8, 0.34, 0.04, 0.05, 0x2a2a2a);
    }
  };
  // one run of pallet racking: orange beams on blue uprights, wire decks,
  // pallets with loads on every level
  function rack(ctx, S, cx, z0, z1, bays, bl, lv, H) {
    const fy = S.fy, BLUE = 0x2f5f9e, ORANGE = 0xd86a1e;
    for (let i = 0; i <= bays; i++) {
      const z = z0 + i * bl;
      for (const sd of [-0.5, 0.5]) ctx.box("flat", cx + sd * 1.0, fy + H / 2, z, 0.08, H, 0.08, BLUE);
      for (let k = 0; k < 4; k++) ctx.box("flat", cx, fy + 0.6 + k * (H - 0.8) / 3, z, 1.0, 0.04, 0.04, BLUE);   // the frame's bracing
    }
    for (const y of lv) {
      if (y > 0) for (const sd of [-0.5, 0.5]) ctx.box("flat", cx + sd * 1.0, fy + y - 0.06, (z0 + z1) / 2, 0.06, 0.12, z1 - z0, ORANGE);
      for (let i = 0; i < bays; i++) for (let k = 0; k < 2; k++) {
        const zc = z0 + i * bl + bl * (k + 0.5) / 2;
        const hh = h01(cx * 3 + y, zc, 0x9a1);
        if (hh < 0.12) continue;
        const py = fy + y + (y > 0 ? 0 : 0.0);
        // the pallet: three bearers under a deck of slats
        ctx.box("flat", cx, py + 0.13, zc, 1.0, 0.03, 1.1 > bl / 2 ? bl / 2 - 0.12 : 1.0, 0xb08a58);
        for (const sd of [-0.4, 0, 0.4]) ctx.box("flat", cx + sd, py + 0.06, zc, 0.1, 0.11, bl / 2 - 0.14, 0x8f6c42);
        // the load: cartons stacked and wrapped, or sacks
        const lw = 0.9, ld = bl / 2 - 0.2, lh = 0.55 + hh * 0.5;
        if (hh < 0.6) {
          const nx = 2, nz = 2;
          for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) for (let c = 0; c < Math.round(lh / 0.32); c++) {
            ctx.box("flat", cx - lw / 4 + a * lw / 2, py + 0.15 + c * 0.32 + 0.15, zc - ld / 4 + b * ld / 2, lw / 2 - 0.02, 0.3, ld / 2 - 0.02, [0xa8824f, 0x9a7444][(a + b + c) & 1]);
          }
        } else {
          for (let c = 0; c < 3; c++) ctx.box("flat", cx, py + 0.15 + c * 0.2 + 0.1, zc, lw - 0.06 * c, 0.2, ld - 0.06 * c, 0xd9d0b8);
        }
      }
    }
  }

  /* ---- THE CHURCH ----------------------------------------------------------- */
  ROOMS.nave = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.05), fy = S.fy;
    const W = R.x1 - R.x0, D = R.z1 - R.z0;
    const cx = (R.x0 + R.x1) / 2;
    // the sanctuary across the back: a carpeted dais, the altar, the cross
    const sz0 = R.z1 - 2.8;
    if (!ctx.dry) {
      ctx.box("flat", cx, fy + 0.03, (sz0 + R.z1) / 2, W - 0.4, 0.06, R.z1 - sz0, 0x6b1f28, 63 & ~8);
      ctx.box("flat", cx, fy + 0.062, sz0 + 0.06, W - 0.4, 0.004, 0.12, 0xc9a44a);
    }
    ctx.furn("table", cx, R.z1 - 1.3, 0, { seats: 0, len: 2.0, deep: 0.9, tone: { wood: 0x4a3020 } });
    if (!ctx.dry) {
      ctx.box("flat", cx, fy + 0.78, R.z1 - 1.3, 2.2, 0.02, 1.0, 0xf3f1ea);                 // the altar cloth
      ctx.box("flat", cx, fy + 0.6, R.z1 - 1.3 - 0.51, 0.6, 0.38, 0.01, 0xb8963e);          // its frontal
      for (const sd of [-0.75, 0.75]) {
        ctx.box("flat", cx + sd, fy + 0.8, R.z1 - 1.2, 0.08, 0.02, 0.08, 0xc9a44a);
        ctx.box("flat", cx + sd, fy + 0.93, R.z1 - 1.2, 0.025, 0.26, 0.025, 0xc9a44a);
        ctx.box("glow", cx + sd, fy + 1.09, R.z1 - 1.2, 0.025, 0.06, 0.025, 0xfff1c0);
      }
      // the cross on the east wall
      ctx.box("flat", cx, fy + 2.4, R.z1 - 0.03, 0.12, 1.5, 0.06, 0x8a6a2a);
      ctx.box("flat", cx, fy + 2.7, R.z1 - 0.03, 0.8, 0.12, 0.06, 0x8a6a2a);
      // the lectern: a post, a slope, its foot
      const lx = cx + Math.min(2.2, W / 2 - 0.8), lz = sz0 + 0.6;
      ctx.box("flat", lx, fy + 0.04, lz, 0.5, 0.08, 0.5, 0x4a3020);
      ctx.box("flat", lx, fy + 0.6, lz, 0.12, 1.05, 0.12, 0x4a3020);
      ctx.box("flat", lx, fy + 1.15, lz - 0.05, 0.6, 0.05, 0.45, 0x4a3020);
      ctx.box("flat", lx, fy + 1.18, lz - 0.05, 0.42, 0.02, 0.3, 0xf2efe6);
    }
    ctx.col(cx - 1.0, cx + 1.0, R.z1 - 1.75, R.z1 - 0.85, fy, fy + 0.8);
    blocks.push({ x0: R.x0, x1: R.x1, z0: sz0 - 0.9, z1: R.z1 });
    // the pews: two banks either side of the centre aisle, facing the altar
    const aisle = 1.5, pewL = Math.min(3.6, (W - aisle) / 2 - 0.9);
    if (pewL > 1.2) {
      for (let z = R.z0 + 2.6; z <= sz0 - 1.4; z += 1.0) for (const sd of [-1, 1]) {
        const x = cx + sd * (aisle / 2 + pewL / 2);
        const rr = { x0: x - pewL / 2, x1: x + pewL / 2, z0: z - 0.3, z1: z + 0.3 };
        if (hit(rr, blocks)) continue;
        ctx.furn("bench", x, z, 0, { len: pewL, back: true, tone: { wood: 0x5a3a22 } });
      }
    }
    ctx.fixture("dome", cx, (R.z0 + sz0) / 2);
    ctx.fixture("dome", cx, R.z1 - 1.3);
  };

  /* ---- THE MOSQUE ------------------------------------------------------------ */
  ROOMS.prayer = function (ctx, S, r, blocks) {
    const R = rectOf(r, 0.05), fy = S.fy;
    const W = R.x1 - R.x0, cx = (R.x0 + R.x1) / 2;
    if (!ctx.dry) {
      // the carpet, its rows across the hall facing the qibla wall (the back)
      ctx.box("flat", cx, fy + 0.008, (R.z0 + 2.2 + R.z1) / 2, W - 0.3, 0.016, R.z1 - R.z0 - 2.4, 0x7a2a2a, 63 & ~8);
      for (let z = R.z0 + 2.6; z < R.z1 - 0.4; z += 1.2) ctx.box("flat", cx, fy + 0.0175, z, W - 0.5, 0.003, 0.06, 0xc9a44a, 4);
      // the mihrab: a niche framed in the back wall, its arch, its lamp
      const mz = R.z1 - 0.02;
      ctx.box("flat", cx, fy + 1.4, mz - 0.05, 1.5, 2.8, 0.1, 0xd9cfae);
      ctx.box("flat", cx, fy + 1.2, mz - 0.11, 1.0, 2.2, 0.02, 0x2f5f6e);
      for (let k = 0; k < 7; k++) {
        const a = Math.PI * k / 6, rx = Math.cos(a) * 0.5, ry = Math.sin(a) * 0.5;
        ctx.box("flat", cx + rx, fy + 2.3 + ry, mz - 0.12, 0.12, 0.12, 0.04, 0xc9a44a);
      }
      for (const sd of [-0.62, 0.62]) ctx.box("flat", cx + sd, fy + 1.2, mz - 0.13, 0.1, 2.3, 0.06, 0xc9a44a);
      // the minbar beside it: a stair of steps rising to a seat under a canopy
      const bx = cx + Math.min(2.4, W / 2 - 1.0);
      for (let i = 0; i < 5; i++) ctx.box("flat", bx, fy + 0.11 + i * 0.22, R.z1 - 2.6 + i * 0.36, 0.8, 0.22 + i * 0.44, 0.36, 0x6b4a2a);
      for (const sd of [-0.42, 0.42]) {
        ctx.box("flat", bx + sd, fy + 0.95, R.z1 - 1.9, 0.05, 1.9, 1.9, 0x5a3e22);
        ctx.box("flat", bx + sd, fy + 2.6, R.z1 - 0.95, 0.06, 1.0, 0.06, 0x5a3e22);
      }
      ctx.box("flat", bx, fy + 3.1, R.z1 - 0.95, 1.0, 0.08, 0.9, 0x5a3e22);
      // shoe racks by the door
      for (const sd of [-1, 1]) {
        const sx = sd > 0 ? R.x1 - 0.3 : R.x0 + 0.3;
        ctx.box("flat", sx, fy + 0.45, R.z0 + 1.6, 0.4, 0.9, 1.6, 0x6b4a2a);
        for (let k = 0; k < 3; k++) ctx.box("flat", sx - sd * 0.19, fy + 0.15 + k * 0.3, R.z0 + 1.6, 0.02, 0.02, 1.5, 0x4a3020);
      }
    }
    ctx.col(cx + Math.min(2.4, W / 2 - 1.0) - 0.45, cx + Math.min(2.4, W / 2 - 1.0) + 0.45, R.z1 - 2.8, R.z1, fy, fy + 1.2);
    for (const sd of [-1, 1]) { const sx = sd > 0 ? R.x1 - 0.3 : R.x0 + 0.3; ctx.col(sx - 0.2, sx + 0.2, R.z0 + 0.8, R.z0 + 2.4, fy, fy + 0.9); }
    ctx.fixture("dome", cx, (R.z0 + R.z1) / 2);
  };

  CBZ.islandRooms = { plan: plan, dress: dress, programOf: programOf, useOf: useOf, T: T, DW: DW, DH: DH };
})();
