/* ============================================================
   city/fitout_work.js — THE WORKPLACE FIT-OUT: office floors and shops.

   The lazy half (city/fitout.js) of the floors interior_programs.js and
   buildings.js already drew eagerly. Nothing here re-draws what the eager
   pass owns: it READS the eager plan (the desk grid formula, the meeting
   table, the lobby's door frame, the shop dresser's placement gates) and
   fits out AROUND it, the way a contractor fits out a shell after the
   furniture order is already on the floor plan.

     deskfarm   carpet tile, a 600 grid ceiling with troffers on a real
                module, blinds, a keyboard on every desk and the clutter of
                whoever sits there, a copier station, a water cooler, tall
                plants, and a restroom pair wherever the plan leaves a wall.
     meeting    carpet, pendants over the table, a credenza under the screen,
                a blank whiteboard, a plant.
     lobby      terrazzo, a feature wall behind reception, a seating group
                opposite the waiting bench, planters, pendants over the desk,
                a blank directory board, the ground-floor restrooms.
     breakroom  vinyl, a kitchenette on the far wall (fridge, sink run,
                microwave, coffee machine, wall cabinets).
     storage    sealed slab, battens over the aisles, a trolley of archive
                boxes, an extinguisher.
     empty      a floor to let: bare slab, exposed battens (some dead), a
                duct run, and on the untouched floors the contractor's kit.
     shop       per trade: the floor finish, a clad counter with a card
                reader and an impulse rack, the till as a register, a
                stockroom in the back corner where the room allows, CCTV,
                and the set pieces the eager dresser's gates never let land.

   Also registers two CBZ.fitoutDraw verbs for the owned-property
   catalogue: "bar" and "pooltable".

   Everything is building-local metres; box y is a CENTRE so the helpers
   below all take a BOTTOM (yb) and add half the height. Deterministic
   (B.h / CBZ.hash01), no Math.random.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.fitoutPlan) return;

  const PI = Math.PI;
  const T = 0.12, PP = CBZ.fitoutProps;            // partition thickness; the shared fittings (city/fitout_parts.js)

  // ---- palette ---------------------------------------------------------
  const C = {
    plaster: 0xe9e4da, white: 0xf2f1ec, porcelain: 0xf4f4f0, steel: 0xb9bec4,
    chrome: 0xd4d8dc, dark: 0x24272c, charcoal: 0x33373d, grey: 0x8a9098,
    laminate: 0xd9d4c8, oak: 0xa77b52, walnut: 0x5d4330, stone: 0xd8d4cc,
    mirror: 0xc4d0d6, leaf: 0x3f7f45, leaf2: 0x4f9454, leaf3: 0x2f6b3a,
    pot: 0x3a3a3c, soil: 0x3b2c20, carton: 0xb58a5a, carton2: 0x9c7446,
    paper: 0xf6f5ef, felt: 0x1f6b43, rubber: 0x2a2c30, yellow: 0xe8c23a,
    red: 0xb3342e, blue: 0x3a6ea5, water: 0x9cc8e6, brass: 0xc9a54a,
    glowWhite: 0xf6f3e8, glowWarm: 0xffe2b0, screen: 0x6fc3e8,
  };

  // ---- small geometry helpers -----------------------------------------
  function box(B, x, yb, z, w, h, d, col, o) { return B.box(x, yb + h / 2, z, w, h, d, col, o); }
  // a frame: u runs along (ax,az), v along (nx,nz); both axis-aligned units
  function Frame(ox, oz, ax, az, nx, nz) {
    const alongX = Math.abs(ax) > 0.5;
    const F = {
      ox: ox, oz: oz, ax: ax, az: az, nx: nx, nz: nz,
      x: function (u, v) { return ox + ax * u + nx * v; },
      z: function (u, v) { return oz + az * u + nz * v; },
      // centre (u,v), bottom yb, extents du (along u) × h × dv (along v)
      box: function (B, u, v, yb, du, h, dv, col, o) {
        return B.box(F.x(u, v), yb + h / 2, F.z(u, v), alongX ? du : dv, h, alongX ? dv : du, col, o);
      },
      // the same by its u/v RANGE (order-free)
      span: function (B, u0, u1, v0, v1, yb, h, col, o) {
        return F.box(B, (u0 + u1) / 2, (v0 + v1) / 2, yb, Math.abs(u1 - u0), h, Math.abs(v1 - v0), col, o);
      },
      rect: function (u0, v0, u1, v1) {
        const xa = F.x(u0, v0), xb = F.x(u1, v1), za = F.z(u0, v0), zb = F.z(u1, v1);
        return { x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: Math.min(za, zb), z1: Math.max(za, zb) };
      },
      // a solid partition RUNNING along u at depth v (gaps are u-centres)
      wallU: function (B, v, u0, u1, gaps, o) {
        const oo = Object.assign({}, o || {});
        oo.gaps = (gaps || []).map(function (g) { return { c: alongX ? F.x(g.c, v) : F.z(g.c, v), w: g.w, h: g.h }; });
        if (alongX) B.wall("x", F.z(0, v), F.x(u0, v), F.x(u1, v), oo);
        else B.wall("z", F.x(0, v), F.z(u0, v), F.z(u1, v), oo);
      },
      // …RUNNING along v at lateral u (gaps are v-centres)
      wallV: function (B, u, v0, v1, gaps, o) {
        const oo = Object.assign({}, o || {});
        oo.gaps = (gaps || []).map(function (g) { return { c: alongX ? F.z(u, g.c) : F.x(u, g.c), w: g.w, h: g.h }; });
        if (alongX) B.wall("z", F.x(u, 0), F.z(u, v0), F.z(u, v1), oo);
        else B.wall("x", F.z(u, 0), F.x(u, v0), F.x(u, v1), oo);
      },
      // yaw (repo convention forward = (sin, cos)) of a frame direction
      yaw: function (du, dv) { return Math.atan2(ax * du + nx * dv, az * du + nz * dv); },
      // a sub-frame whose origin is (u,v) here
      at: function (u, v, flipV) {
        return flipV ? Frame(F.x(u, v), F.z(u, v), ax, az, -nx, -nz) : Frame(F.x(u, v), F.z(u, v), ax, az, nx, nz);
      },
    };
    return F;
  }
  function inRect(R, x, z, m) { return x > R.x0 + m && x < R.x1 - m && z > R.z0 + m && z < R.z1 - m; }
  function overlap(a, b) { return a.x1 > b.x0 && a.x0 < b.x1 && a.z1 > b.z0 && a.z0 < b.z1; }
  function grow(R, m) { return { x0: R.x0 - m, x1: R.x1 + m, z0: R.z0 - m, z1: R.z1 + m }; }
  function hashPick(B, arr, a, b, s) { return arr[Math.min(arr.length - 1, Math.floor(B.h(a, b, s) * arr.length))]; }

  // THE SHELL — the building's own inside faces (the rect programs are handed
  // stops 0.4 m short of them; architecture and wall-hung pieces use these).
  function shellOf(B) {
    const b = B.b, wt = b.wt != null ? b.wt : 0.4;
    // (the stair core is a reserved rect inside this, handled by the builder's
    // core guard + holes, not by moving a face: the old -x "open stair strip"
    // side was keyed on buildings.js's dead hasStairs gate and never existed)
    return { x0: -b.w / 2 + wt, x1: b.w / 2 - wt, z0: -b.d / 2 + wt, z1: b.d / 2 - wt, wt: wt };
  }
  function holesOf(B) { return (B.holes && B.holes()) || []; }
  function inHole(B, x, z, pad) {
    const H = holesOf(B);
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (x > h.x0 - pad && x < h.x1 + pad && z > h.z0 - pad && z < h.z1 + pad) return true;
    }
    return false;
  }

  // THE OCCUPANCY LEDGER — rects the eager plan or this plan already owns.
  function Occ() {
    const L = [];
    return {
      list: L,
      add: function (R) { if (R) L.push(R); return R; },
      hit: function (R) { for (let i = 0; i < L.length; i++) if (overlap(R, L[i])) return true; return false; },
    };
  }
  // a footprint is free: nothing owns it, and the building's own aisle /
  // stair / shaft predicate passes on a 0.45 m sample grid across it.
  function rectFree(B, occ, R, pad) {
    if (occ && occ.hit(R)) return false;
    const p = pad == null ? 0.05 : pad;
    const ix = Math.max(1, Math.ceil((R.x1 - R.x0 - 0.16) / 0.45)), iz = Math.max(1, Math.ceil((R.z1 - R.z0 - 0.16) / 0.45));
    for (let i = 0; i <= ix; i++) for (let j = 0; j <= iz; j++) {
      const x = R.x0 + 0.08 + (R.x1 - R.x0 - 0.16) * (i / ix), z = R.z0 + 0.08 + (R.z1 - R.z0 - 0.16) * (j / iz);
      if (!B.clear(x, z, p)) return false;
    }
    return true;
  }

  // the four inside faces as frames: u along the wall, v into the room
  function sidesOf(S) {
    return {
      x0: { F: Frame(S.x0, S.z0, 0, 1, 1, 0), len: S.z1 - S.z0, open: false, openA: false, openB: false },
      z1: { F: Frame(S.x0, S.z1, 1, 0, 0, -1), len: S.x1 - S.x0, open: false, openA: false, openB: false },
      x1: { F: Frame(S.x1, S.z1, 0, -1, -1, 0), len: S.z1 - S.z0, open: false, openA: false, openB: false },
      z0: { F: Frame(S.x1, S.z0, -1, 0, 0, 1), len: S.x1 - S.x0, open: false, openA: false, openB: false },
    };
  }
  // does any facade window on the wall behind frame P overlap u0..u1, yb..yt?
  function winHit(B, P, u0, u1, yb, yt) {
    const W = B.windows ? B.windows() : [];
    for (let i = 0; i < W.length; i++) {
      const w = W[i];
      const dx = w.x - P.ox, dz = w.z - P.oz;
      const dv = dx * P.nx + dz * P.nz;
      if (Math.abs(dv) > 0.9) continue;
      const wu = dx * P.ax + dz * P.az;
      if (wu + w.hw < Math.min(u0, u1) - 0.05 || wu - w.hw > Math.max(u0, u1) + 0.05) continue;
      if (w.y + w.hh < yb || w.y - w.hh > yt) continue;
      return true;
    }
    return false;
  }
  // a free run of wall `len` long, `dep` deep, with `front` of walkway in
  // front of it. Returns a piece frame (u 0..len along the wall, v 0..dep
  // off it) or null. opts.tall: the piece's top above the floor (windows
  // with a sill under it are refused); opts.hang: [yb,yt] wall-hung band.
  function wallSpot(B, occ, S, len, dep, opts) {
    opts = opts || {};
    const sides = sidesOf(S), names = opts.sides || ["x0", "z1", "x1", "z0"];
    const front = opts.front == null ? 0.8 : opts.front;
    const salt = opts.salt | 0;
    for (let s = 0; s < names.length; s++) {
      const sd = sides[names[s]];
      if (!sd || sd.open || sd.len < len + 0.4) continue;
      const n = Math.max(1, Math.floor((sd.len - len - 0.3) / 0.4));
      const start = Math.floor(B.h(len * 7 + s, dep * 3 + salt, 0x7a11 + salt) * n);
      for (let q = 0; q < n; q++) {
        const u0 = 0.15 + ((start + q) % n) * 0.4;
        if (sd.openA && u0 < 0.3) continue;
        if (sd.openB && u0 + len > sd.len - 0.3) continue;
        const R = sd.F.rect(u0, 0, u0 + len, dep);
        const Rf = sd.F.rect(u0, 0, u0 + len, dep + front);
        if (occ.hit(Rf) || !rectFree(B, null, R, 0.05)) continue;
        if (opts.tall && winHit(B, sd.F, u0, u0 + len, B.fy + 0.05, B.fy + opts.tall)) continue;
        if (opts.hang && winHit(B, sd.F, u0, u0 + len, B.fy + opts.hang[0], B.fy + opts.hang[1])) continue;
        occ.add(opts.noFront ? R : Rf);
        const P = sd.F.at(u0, 0);
        P.len = len; P.side = names[s];
        return P;
      }
    }
    return null;
  }
  // a free floor spot for a loose piece (w×d) near a preferred point
  function floorSpot(B, occ, R, w, d, px, pz, pad) {
    const hw = w / 2, hd = d / 2;
    let best = null, bd = 1e9;
    for (let x = R.x0 + hw + 0.05; x <= R.x1 - hw - 0.05; x += 0.5) {
      for (let z = R.z0 + hd + 0.05; z <= R.z1 - hd - 0.05; z += 0.5) {
        const dd = (x - px) * (x - px) + (z - pz) * (z - pz);
        if (dd >= bd) continue;
        const F = { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd };
        if (!rectFree(B, occ, grow(F, pad == null ? 0.4 : pad), 0.05)) continue;
        best = { x: x, z: z, R: F }; bd = dd;
      }
    }
    if (best) occ.add(grow(best.R, 0.3));
    return best;
  }

  // ---- THE TV: the game's one set (city/television.js, through B.tv), hung
  // on a free run of wall with its screen centre `cy` over the floor. On
  // NEWS ONE, like every set in the city.
  function wallTV(B, occ, S, w, cy, salt) {
    if (!B.tv || B.ceil - B.fy < cy + w * 0.3 + 0.15) return null;
    const run = w + 0.1, sh = w * 9 / 16;
    const P = wallSpot(B, occ, S, run, 0.14, { hang: [cy - sh / 2 - 0.05, cy + sh / 2 + 0.05], front: 0, noFront: true, salt: salt | 0 });
    if (!P) return null;
    return B.tv(P.x(run / 2, 0), P.z(run / 2, 0), Math.atan2(P.nx, P.nz), { w: w, mount: "wall", atWall: true, y: B.fy + cy });
  }

  // ---- surfaces ---------------------------------------------------------
  // a floor finish (or, `ceiling`, the soffit) over R: fitout.js's B.plane
  // cuts it exactly at this storey's holes (a ceiling at the slab above's)
  function floorPlane(B, R, mat, tint, dy, ceiling) {
    const y = ceiling ? B.ceil - 0.012 : B.fy + (dy || 0);
    B.plane(R.x0, R.z0, R.x1, R.z1, y, mat, tint, { cell: ceiling ? 1.2 : 1.0, down: !!ceiling });
  }
  // THE FIXTURE WITHOUT ITS SOURCE — the same boxes fitout.js's B.light
  // draws, for the fixtures that are not baked sources. The bake is
  // vertices × sources with no culling, so a real 3 m grid of troffers
  // bakes from every other fixture (a checkerboard, wider radius) and the
  // rest are the lit fittings you see.
  function fixtureOnly(B, x, z, o) { B.fixture(x, z, o); }
  // 600×600 troffers (or battens, domes, bulbs) on a real module;
  // skip(x,z) vetoes a slot
  function troffers(B, R, module, skip, o) {
    o = o || {};
    const W = R.x1 - R.x0, D = R.z1 - R.z0;
    const nx = Math.max(1, Math.round(W / module)), nz = Math.max(1, Math.round(D / module));
    const every = nx * nz > 2;                      // tiny rooms: every fitting is a source
    let n = 0;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = R.x0 + (i + 0.5) * W / nx, z = R.z0 + (j + 0.5) * D / nz;
      if (inHole(B, x, z, 0.45) || (skip && skip(x, z))) continue;
      if (every && ((i + j) & 1)) { fixtureOnly(B, x, z, o); continue; }
      B.light(x, z, { kind: o.kind || "panel", r: (o.r || 5.2) * (every ? 1.3 : 1), i: o.i == null ? 0.55 : o.i, rect: o.rect || null,
                      color: o.color, len: o.len, axis: o.axis, drop: o.drop });
      n++;
    }
    return n;
  }
  function inAny(list, x, z, m) { for (let i = 0; i < list.length; i++) if (inRect(grow(list[i], m || 0), x, z, 0)) return true; return false; }
  // pendant drop so the shade hangs ~2.1 m over the floor
  function pendantDrop(B, over) { return Math.max(0.35, Math.min(1.3, B.ceil - (B.fy + (over || 2.1)) - 0.17)); }

  // blinds: a headrail and a rolled band at the head of each window
  function blinds(B, S, tint) {
    const W = B.windows ? B.windows() : [];
    let n = 0;
    for (let i = 0; i < W.length && n < 90; i++) {
      const w = W[i];
      const top = Math.min(w.y + w.hh, B.ceil - 0.02);
      const lowered = B.h(w.x, w.z, 0x6b11) < 0.4;
      const band = lowered ? Math.min(w.hh * 2 * 0.35, 0.7) : 0.12;
      // clip the run to the room's own faces (a corner window's pane can
      // run into the return wall)
      const lo0 = w.axis === "z" ? S.z0 + 0.02 : S.x0raw + 0.02, hi0 = w.axis === "z" ? S.z1 - 0.02 : S.x1 - 0.02;
      const c = w.axis === "z" ? w.z : w.x;
      const a = Math.max(lo0, c - w.hw - 0.04), e = Math.min(hi0, c + w.hw + 0.04);
      if (e - a < 0.25) continue;
      const mid = (a + e) / 2, span = e - a;
      if (w.axis === "z") {
        const x = w.side < 0 ? S.x0raw + 0.05 : S.x1 - 0.05;
        box(B, x, top - 0.08, mid, 0.07, 0.08, span, 0xd9dcdc);
        box(B, x - w.side * 0.01, top - 0.08 - band, mid, 0.02, band, span - 0.04, tint);
      } else {
        const z = w.side < 0 ? S.z0 + 0.05 : S.z1 - 0.05;
        box(B, mid, top - 0.08, z, span, 0.08, 0.07, 0xd9dcdc);
        box(B, mid, top - 0.08 - band, z - w.side * 0.01, span - 0.04, band, 0.02, tint);
      }
      n++;
    }
    return n;
  }

  // ---- pieces (P: a wall frame, u along the wall, v off it) --------------
  // a floor plant is the furniture kit's F.planter (a ficus in a big pot): it
  // used to be three green cubes stacked on a grey one
  function plant(B, x, z, s) {
    return B.furn("planter", x, z, 0, { kind: "tree", s: (s || 1) * 0.95 });
  }
  function bin(B, x, z) {
    box(B, x, B.fy, z, 0.34, 0.6, 0.34, 0x4a5058);
    box(B, x, B.fy + 0.6, z, 0.36, 0.03, 0.36, 0x2f3338);
  }
  function copierStation(B, P) {                 // len 1.65, dep 0.7
    const y = B.fy;
    P.span(B, 0.05, 0.69, 0.04, 0.66, y, 0.92, 0xd4d6d4, { solid: true });       // body
    P.span(B, 0.07, 0.67, 0.08, 0.6, y + 0.92, 0.07, 0x9a9ea2);                   // scanner lid
    P.span(B, 0.5, 0.66, 0.5, 0.64, y + 0.92, 0.03, C.dark);                      // control panel
    P.span(B, 0.52, 0.62, 0.53, 0.61, y + 0.95, 0.008, C.screen, { glow: true, screen: "login" });  // its screen
    P.span(B, 0.1, 0.4, 0.66, 0.9, y + 0.62, 0.02, 0x9a9ea2);                     // output tray
    P.span(B, 0.12, 0.38, 0.68, 0.88, y + 0.64, 0.03, C.paper);                   // printed sheets
    P.span(B, 0.08, 0.66, 0.66, 0.67, y + 0.12, 0.62, 0xbfc2c0);                  // drawer faces
    P.span(B, 0.82, 1.6, 0.0, 0.45, y, 0.9, C.laminate, { solid: true });          // supply cabinet
    P.span(B, 0.8, 1.62, 0.0, 0.47, y + 0.9, 0.03, 0x8a8f94);                     // cabinet top
    P.span(B, 0.9, 1.2, 0.06, 0.28, y + 0.93, 0.22, C.paper);                     // reams
    P.span(B, 1.26, 1.52, 0.06, 0.4, y + 0.93, 0.26, C.carton);                   // toner box
    P.span(B, 1.2, 1.21, 0.451, 0.46, y + 0.2, 0.55, 0x6a6f74);                   // cabinet door seam
  }
  function waterCooler(B, P) {                   // len 0.45, dep 0.45
    B.kit("watercooler", P.x(0.23, 0.02), B.fy, P.z(0.23, 0.02), P.yaw(0, 1));
  }
  function extinguisher(B, P) {                  // len 0.3, dep 0.22
    B.kit("extinguisher", P.x(0.15, 0.005), B.fy + 0.35, P.z(0.15, 0.005), P.yaw(0, 1));
  }
  function shelfUnit(B, x, z, yaw, len, salt) {
    // bare boards. (The rows of anonymous taped cartons on them were stock
    // that was never anything: owner, 2026-12-03, "i dont like fake shit in
    // interiors like fake shit on shelves". The stockroom's one real find is
    // its loot spot, B.loot.)
    // Bolted steel racking: four slotted uprights on feet, a beam front and back and a chipboard deck to each bay, braced behind.
    const f = PP.pen(B, x, z, yaw), D = 0.45, H = 2.0, UP = 0x39495c, BM = 0xc8642a, BD = 0xb79a6c, a = len / 2 - 0.02, d = D / 2 - 0.02;
    for (const e of [-1, 1]) { for (const k of [-1, 1]) { f(e * a, H / 2, k * d, 0.04, H, 0.04, UP); f(e * a, 0.006, k * d, 0.075, 0.012, 0.06, UP); } for (const h of [0.3, 1.0, 1.7]) f(e * a, h, 0, 0.022, 0.03, D - 0.08, UP); }
    for (const h of [0.14, 0.72, 1.3, 1.88]) { for (const k of [-1, 1]) f(0, h, k * (d + 0.004), len - 0.05, 0.05, 0.032, BM); f(0, h + 0.033, 0, len - 0.03, 0.016, D - 0.02, BD); }
    f.tube([[-a, 0.2, -d - 0.012], [a, 1.84, -d - 0.012]], 0.006, UP, { seg: 4 }); f.tube([[a, 0.2, -d - 0.018], [-a, 1.84, -d - 0.018]], 0.006, UP, { seg: 4 });
    f.solid(-len / 2, len / 2, -D / 2, D / 2, H); void salt;
    return f;
  }
  function mopBucket(B, x, z) {
    B.kit("mopbucket", x, B.fy, z, 0);
  }
  function stepladder(B, x, z, alongX) {
    const W = alongX ? function (a, b) { return [a, b]; } : function (a, b) { return [b, a]; };
    for (let s = -1; s <= 1; s += 2) {
      let d = W(s * 0.22, -0.22); box(B, x + d[0], B.fy, z + d[1], 0.04, 1.55, 0.05, C.chrome);
      d = W(s * 0.22, 0.28); box(B, x + d[0], B.fy, z + d[1], 0.04, 1.45, 0.05, C.chrome);
    }
    for (let i = 0; i < 4; i++) {
      const d = W(0, -0.2 + i * 0.02);
      const s = W(0.46, 0.1);
      box(B, x + d[0], B.fy + 0.32 + i * 0.36, z + d[1], s[0], 0.03, s[1], 0x9aa0a6);
    }
    const s2 = W(0.5, 0.56);
    box(B, x, B.fy + 1.55, z + 0, s2[0], 0.05, 0.3, 0xe0a33a);                    // top cap
  }

  // ---- the restroom pair ----------------------------------------------
  // Two rooms side by side in a corner, each a stall (partition, pilaster,
  // an ajar leaf, a WC) and a vanity with a mirror, doors side by side at
  // the divider. Returns the two room rects, or null.
  function restroomPair(B, occ, S, order, dark) {
    const RW = 1.95, RD = 2.3;
    const sides = sidesOf(S);
    for (let s = 0; s < order.length; s++) {
      const sd = sides[order[s].side];
      if (!sd) continue;
      const v0 = sd.open ? T : 0;
      const ends = order[s].ends || [0, 1];
      for (let e = 0; e < ends.length; e++) {
        const end = ends[e];
        // an end of the wall (0 | 1), or {back, step}: `step` metres in from
        // the wall's `back` end (a shop's back corner may hold the stair or
        // the stockroom; the pair then stands just in front of it)
        const mid = typeof end === "object";
        const wallA = mid ? true : end === 0 ? sd.openA : true;
        const wallB = mid ? true : end === 0 ? true : sd.openB;
        const blockU = 2 * RW + T + (wallA ? T : 0) + (wallB ? T : 0);
        if (sd.len < blockU + 1.2) continue;
        let ua = end === 0 ? 0 : sd.len - blockU;
        if (mid) { ua = end.back ? sd.len - blockU - end.step : end.step; if (ua < 0.3 || ua + blockU > sd.len - 0.3) continue; }
        const ub = ua + blockU;
        const vF = v0 + RD + T;
        const R = sd.F.rect(ua, 0, ub, vF);
        const Rc = sd.F.rect(ua - 0.3, 0, ub + 0.3, vF + 1.1);   // walk-up clearance in front + round the end
        if (occ.hit(Rc) || !rectFree(B, null, R, 0.04)) continue;
        // the walk-up strip must be floor you can stand on (not the stairwell)
        if (!rectFree(B, null, sd.F.rect(ua, vF, ub, vF + 0.9), 0.02)) continue;
        occ.add(Rc);
        return buildRestrooms(B, sd.F, ua, ub, v0, RW, RD, wallA, wallB, sd.open, dark);
      }
    }
    return null;
  }
  function buildRestrooms(B, F, ua, ub, v0, RW, RD, wallA, wallB, openBack, dark) {
    const ia = ua + (wallA ? T : 0), ib = ub - (wallB ? T : 0);
    const vF = v0 + RD;                              // the front wall's inner face
    const y = B.fy;
    const wo = { tint: C.plaster, t: T };
    // front wall with the two doors, near the divider
    const dA = ia + RW - 0.55, dBc = ia + RW + T + 0.55;
    F.wallU(B, vF + T / 2, ua, ub, [{ c: dA, w: 0.85, h: 2.1 }, { c: dBc, w: 0.85, h: 2.1 }], wo);
    F.wallV(B, ia + RW + T / 2, v0, vF, null, wo);                    // divider
    if (wallA) F.wallV(B, ua + T / 2, 0, vF + T, null, wo);
    if (wallB) F.wallV(B, ub - T / 2, 0, vF + T, null, wo);
    if (openBack) F.wallU(B, T / 2, ua, ub, null, wo);                // the stairwell side
    const rooms = [];
    const doRoom = function (ru0, ru1, mir, doorU) {
      const us = function (s) { return mir > 0 ? ru0 + s : ru1 - s; };
      const sp = function (s0, s1, va, vb, yb, h, col, o) { F.span(B, us(s0), us(s1), va, vb, yb, h, col, o); };
      const R = F.rect(ru0, v0, ru1, vF);
      rooms.push(R);
      B.plane(R.x0, R.z0, R.x1, R.z1, y + 0.004, "tile", 0xffffff, { holes: [], cell: 0.8 });
      // the wet wall, furred out flush over the hall's own dado and tiled to a cap
      sp(0, RW, v0, v0 + 0.055, y + 1.5, B.ceil - y - 1.5, C.plaster); sp(0, RW, v0, v0 + 0.055, y, 1.5, 0xffffff, { mat: "subway" }); sp(0, RW, v0, v0 + 0.068, y + 1.5, 0.03, 0xdfe3e0);
      // --- the stall: partition, pilaster, ajar leaf ---
      sp(0.985, 1.015, v0, v0 + 1.5, y + 0.15, 1.7, 0xc9ccc8);                 // side partition
      sp(0.0, 0.3, v0 + 1.485, v0 + 1.515, y + 0.15, 1.7, 0xc9ccc8);           // pilaster panel
      sp(0.28, 0.32, v0 + 1.485, v0 + 1.515, y, 2.0, C.chrome);                // pilaster post
      sp(0.3, 0.33, v0 + 0.86, v0 + 1.5, y + 0.15, 1.6, 0xb6bab6);              // the leaf, swung in
      // --- the WC, its paper on the partition; a basin on its pedestal under a framed glass ---
      const at = function (a, v) { return [F.x(us(a), v), F.z(us(a), v)]; }, wet = F.yaw(0, 1), q0 = at(0.5, v0 + 0.055); PP.wc(B, q0[0], q0[1], wet);
      const q1 = at(0.985, v0 + 0.74); PP.paper(PP.pen(B, q1[0], q1[1], F.yaw(-mir, 0)), 0, 0.72);
      sanitary(B, F, us((1.1 + RW) / 2), v0 + 0.07);
      // towel dispenser + bin on the divider/end wall beside the vanity
      sp(RW - 0.1, RW, v0 + 0.8, v0 + 1.1, y + 1.2, 0.36, C.white);
      B.box(F.x(us(RW - 0.2), v0 + 0.95), y + 0.27, F.z(us(RW - 0.2), v0 + 0.95), 0.26, 0.54, 0.26, 0x8a9098, { shape: "cyl", seg: 14 });
      sp(RW - 0.075, RW - 0.025, v0 + 0.86, v0 + 1.04, y + 1.16, 0.045, 0x2a2d31);
      // the room's door leaf, open flat to the hinge wall
      const hs = doorU(mir);
      sp(hs - 0.03, hs, vF - 0.8, vF, y + 0.02, 2.05, 0xd8d3c8);
      if (dark) B.box(F.x((ru0 + ru1) / 2, (v0 + vF) / 2), B.ceil - 0.035, F.z((ru0 + ru1) / 2, (v0 + vF) / 2), 0.34, 0.07, 0.34, 0xc9c6bc);
      else B.light(F.x((ru0 + ru1) / 2, (v0 + vF) / 2), F.z((ru0 + ru1) / 2, (v0 + vF) / 2), { kind: "dome", r: 3.2, i: 0.62, rect: R, color: 0xf6f8ff });
    };
    // room A: stall at the ua end, door near the divider (hinge on the divider side)
    doRoom(ia, ia + RW, 1, function () { return RW - 0.1; });
    doRoom(ia + RW + T, ib, -1, function () { return RW - 0.1; });
    return rooms;
  }
  // which walls a floor's restroom core tries, in order
  function restroomOrder(B, S) {
    const b = B.b, d = b.localDoor || null;
    const out = [];
    let away = "z1";
    if (d) { if (Math.abs(d.nx) > 0.5) away = d.nx > 0 ? "x1" : "x0"; else away = d.nz > 0 ? "z1" : "z0"; }
    const all = [away, "x0", "z1", "x1", "z0"];
    for (let i = 0; i < all.length; i++) {
      if (!out.some(function (o) { return o.side === all[i]; })) out.push({ side: all[i] });
    }
    return out;
  }

  // a shop's restroom pair: a side wall at its BACK end first, then the back
  // wall's two ends (never the front by the glass)
  function sideRestrooms(B, occ, S, inx, inz) {
    const sides = sidesOf(S), order = [];
    const names = ["x0", "x1", "z0", "z1"];
    for (let i = 0; i < names.length; i++) {
      const P = sides[names[i]].F;
      if (Math.abs(P.nx * inx + P.nz * inz) > 0.5) continue;
      order.push({ side: names[i], ends: [(P.ax * inx + P.az * inz) > 0 ? 1 : 0] });
    }
    for (let i = 0; i < names.length; i++) {
      const P = sides[names[i]].F;
      if (P.nx * inx + P.nz * inz < -0.5) order.push({ side: names[i] });
    }
    // then down the side walls from the back, as far as the middle of the room
    for (let i = 0; i < names.length; i++) {
      const sd = sides[names[i]], P = sd.F;
      if (Math.abs(P.nx * inx + P.nz * inz) > 0.5) continue;
      const back = (P.ax * inx + P.az * inz) > 0, steps = [];
      for (let st = 0.4; st < sd.len * 0.5; st += 0.4) steps.push({ back: back, step: st });
      order.push({ side: names[i], ends: steps });
    }
    return restroomPair(B, occ, S, order);
  }
  function inAnyRect(list, R) { for (let i = 0; i < list.length; i++) if (overlap(grow(list[i], 0.3), R)) return true; return false; }

  // ---- shared office finishing -------------------------------------------
  // floor + ceiling + troffers for a whole plate. `rooms` are enclosed rooms
  // with their own light; `skip` vetoes troffer slots (pendants etc.).
  function officeShell(B, S, floorMat, floorTint, o) {
    o = o || {};
    const R = { x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 };
    floorPlane(B, R, floorMat, floorTint);
    if (o.ceiling !== false) floorPlane(B, R, o.ceilMat || "ceiling", o.ceilTint == null ? 0xffffff : o.ceilTint, 0, true);
    const mod = o.module || (B.h(1, 2, 0x51) < 0.5 ? 3.0 : 3.6);
    const rooms = o.rooms || [];
    return troffers(B, R, mod, function (x, z) {
      if (inAny(rooms, x, z, 0.35)) return true;
      if (o.skip && o.skip(x, z)) return true;
      return false;
    }, { r: o.lightR || 5.4, i: o.lightI || 0.5, kind: o.fixture || "panel", color: o.lightColor });
  }
  // the S rect with the raw x0 (the facade under the stairwell) remembered
  function shellFull(B) {
    const S = shellOf(B);
    const wt = S.wt;
    S.x0raw = -B.b.w / 2 + wt;
    return S;
  }
  function baseOcc(B, S) {
    // the stair core's landing mouth stays clear of every planner's ledger
    const occ = Occ();
    for (const r of (B.b.keepRects || [])) occ.add(grow(r, 0.1));
    return occ;
  }
  function officeExtras(B, S, occ, o) {
    o = o || {};
    // a copier station and a water cooler, against real walls
    if (o.copier !== false) { const P = wallSpot(B, occ, S, 1.65, 0.7, { tall: 1.0, salt: 3 }); if (P) copierStation(B, P); }
    if (o.cooler !== false) { const P = wallSpot(B, occ, S, 0.45, 0.45, { tall: 1.5, salt: 5, front: 0.7 }); if (P) waterCooler(B, P); }
    if (o.extinguisher !== false) { const P = wallSpot(B, occ, S, 0.3, 0.22, { salt: 7, front: 0.5 }); if (P) extinguisher(B, P); }
    // tall plants in the rect's corners
    const R = B.rect;
    if (R && o.plants !== false) {
      const cs = [[R.x0 + 0.35, R.z0 + 0.35], [R.x1 - 0.35, R.z0 + 0.35], [R.x0 + 0.35, R.z1 - 0.35], [R.x1 - 0.35, R.z1 - 0.35]];
      let n = 0;
      for (let i = 0; i < cs.length && n < (o.maxPlants || 4); i++) {
        const P = { x0: cs[i][0] - 0.33, x1: cs[i][0] + 0.33, z0: cs[i][1] - 0.33, z1: cs[i][1] + 0.33 };
        if (!rectFree(B, occ, P, 0.1)) continue;
        occ.add(P);
        plant(B, cs[i][0], cs[i][1], 1);
        n++;
      }
    }
  }

  // ---- the eager desk grid, recomputed (interior_programs.js progDeskFarm)
  const PITCH_X = 3.0, PITCH_Z = 2.6, DESK_CAP = 96;
  function gridCap(cols, rows, cap) {
    if (cols * rows <= cap) return [cols, rows];
    const s = Math.sqrt(cap / (cols * rows));
    return [Math.max(1, Math.floor(cols * s)), Math.max(1, Math.floor(rows * s))];
  }
  function deskGrid(B) {
    const r = B.rect, out = [];
    const keep = (B.info && B.info.keep) || [];
    if (!r) return out;
    const spanX = (r.x1 - r.x0) - 2.0, spanZ = (r.z1 - r.z0) - 2.8;
    if (spanX < 0.5 || spanZ < 0.5) return out;
    const cap = gridCap(Math.max(1, 1 + Math.floor(spanX / PITCH_X)), Math.max(1, 1 + Math.floor(spanZ / PITCH_Z)), (B.info && B.info.opts && B.info.opts.cap) || DESK_CAP);
    const cols = cap[0], rows = cap[1];
    const gx0 = (r.x0 + r.x1) / 2 - ((cols - 1) * PITCH_X) / 2;
    const gz0 = (r.z0 + r.z1) / 2 - ((rows - 1) * PITCH_Z) / 2 - 0.3;
    for (let c = 0; c < cols; c++) for (let w = 0; w < rows; w++) {
      const dx = gx0 + c * PITCH_X, dz = gz0 + w * PITCH_Z;
      if (!B.clear(dx, dz + 0.85, 0.6) || !B.clear(dx, dz, 0.7)) continue;
      // the eager farm kept the manager's corner office clear (interior_programs.js managerOffice)
      if (keep.some(function (k) { return (dx > k.x0 - 1.3 && dx < k.x1 + 1.3 && dz > k.z0 - 1.3 && dz < k.z1 + 1.3)
        || (dx > k.x0 - 1.0 && dx < k.x1 + 1.0 && dz + 0.85 > k.z0 - 1.0 && dz + 0.85 < k.z1 + 1.0); })) continue;
      out.push({ x: dx, z: dz, c: c, w: w });
    }
    return out;
  }
  // the floor level the EAGER program authored its boxes from (ground
  // programs were dressed from y = 0, upper floors from the slab top)
  function eagerY(B) { return (B.rect && B.rect.y != null) ? B.rect.y : (B.k === 0 ? 0 : B.y0); }

  function deskClutter(B, d, top, lampsLeft) {
    const x = d.x, z = d.z, eY = top - 0.76;
    // what the eager bench desk leaves to the walk-in: a mobile drawer
    // pedestal under the right of the top and a fabric screen clamped to the
    // back edge with an aluminium cap. (The task chair's arms used to be
    // painted on here, at the spot the chair was built: the chair is the
    // kit's now, arms and all, and LOOSE, so arms drawn here hung in the air
    // the moment you shoved it.)
    // Keep thousands of remote workstations out of the physics grid.
    const desk = B.solid(x - 0.8, x + 0.8, z - 0.425, z + 0.425, eY, top);
    if (desk) desk.noStep = true;
    box(B, x + 0.52, eY, z + 0.06, 0.42, 0.61, 0.52, 0x4a5260);
    for (let i = 0; i < 3; i++) box(B, x + 0.52, eY + 0.1 + i * 0.19, z + 0.326, 0.38, 0.17, 0.012, 0x565e6c);
    for (let i = 0; i < 3; i++) box(B, x + 0.52, eY + 0.22 + i * 0.19, z + 0.337, 0.12, 0.015, 0.012, 0xb9bec4);
    box(B, x, top, z - 0.44, 1.6, 0.42, 0.03, hashPick(B, [0x5b6571, 0x6b6f63, 0x4f5b66], d.c | 0, 1, 0xd9));
    box(B, x, top + 0.42, z - 0.44, 1.61, 0.012, 0.036, 0xc5c9cc);
    box(B, x, top, z + 0.12, 0.44, 0.022, 0.15, 0x2a2d31);                         // keyboard
    box(B, x, top + 0.022, z + 0.125, 0.41, 0.003, 0.12, 0x3c4046);                  // its keys
    box(B, x + 0.34, top, z + 0.14, 0.06, 0.03, 0.1, 0x2a2d31);                    // mouse
    const h1 = B.h(x, z, 0xd1), h2 = B.h(x, z, 0xd2), h3 = B.h(x, z, 0xd3);
    if (h1 < 0.7) {                                                                // a mug
      const mc = hashPick(B, [0xf2f1ec, 0xb3342e, 0x3a6ea5, 0x2f2f33, 0xe8c23a], x, z, 0xd4);
      box(B, x + 0.55, top, z + 0.25, 0.08, 0.1, 0.08, mc);
    }
    if (h2 < 0.55) {                                                               // paper and a folder
      box(B, x - 0.5, top, z + 0.05, 0.3, 0.02 + h2 * 0.1, 0.22, C.paper);
      box(B, x - 0.48, top + 0.02 + h2 * 0.1, z + 0.06, 0.31, 0.012, 0.23, 0xd9b86a);
    }
    if (h3 < 0.4) {                                                                // a desk phone
      box(B, x - 0.55, top, z - 0.25, 0.2, 0.05, 0.18, 0x2f3338);
      box(B, x - 0.6, top + 0.05, z - 0.25, 0.06, 0.035, 0.18, 0x24272c);
    }
    if (h3 > 0.75 && lampsLeft.n > 0) {                                            // a task lamp, lit
      lampsLeft.n--;
      box(B, x + 0.6, top, z - 0.3, 0.14, 0.02, 0.14, C.dark);
      box(B, x + 0.6, top + 0.02, z - 0.3, 0.02, 0.36, 0.02, C.dark);
      box(B, x + 0.6, top + 0.34, z - 0.22, 0.03, 0.03, 0.18, C.dark);
      box(B, x + 0.6, top + 0.3, z - 0.14, 0.14, 0.06, 0.1, C.dark);
      box(B, x + 0.6, top + 0.295, z - 0.14, 0.1, 0.006, 0.07, C.glowWarm, { glow: true });
      B.lamp(x + 0.6, z - 0.14, top + 0.28, { r: 1.6, i: 0.3 });
    } else if (h1 > 0.85) {                                                        // a small succulent
      box(B, x + 0.62, top, z - 0.3, 0.1, 0.09, 0.1, 0xc9b8a0);
      box(B, x + 0.62, top + 0.09, z - 0.3, 0.12, 0.08, 0.12, C.leaf2);
    }
  }

  /* ========================================================================
     OFFICE PLANNERS
     ======================================================================== */
  function planDeskFarm(B) {
    if (!B.rect) return;
    const S = shellFull(B), occ = baseOcc(B, S);
    const desks = deskGrid(B);
    for (const k of ((B.info && B.info.keep) || [])) occ.add({ x0: k.x0 - 0.6, x1: k.x1 + 0.6, z0: k.z0 - 0.6, z1: k.z1 + 0.6 });
    for (let i = 0; i < desks.length; i++) {
      const d = desks[i];
      occ.add({ x0: d.x - 0.81 - 0.7, x1: d.x + 0.81 + 0.7, z0: d.z - 0.5 - 0.7, z1: d.z + 1.2 + 0.7 });
    }
    const rooms = restroomPair(B, occ, S, restroomOrder(B, S)) || [];
    officeShell(B, S, "carpet", hashPick(B, [0xffffff, 0xd8dde6, 0xe6e0d6], 3, 4, 0x61), { rooms: rooms });
    const top = eagerY(B) + 0.76;
    const lamps = { n: 8 };
    for (let i = 0; i < desks.length; i++) deskClutter(B, desks[i], top, lamps);
    officeExtras(B, S, occ);
    blinds(B, S, 0xcfd2d0);
  }

  // Furnish the wide bays beside a reception desk, boardroom or staff
  // kitchen. Each module includes the aisle all the way around it. Sample
  // only the two flanks, leaving the centre and the approach to the lift
  // alone. Furniture goes through the same seat and collider kit as a home.
  function sideBays(B, occ, r, din, use) {
    const nx = din.nx, nz = din.nz, along = Math.abs(nx) > 0.5;
    const span = along ? r.z1 - r.z0 : r.x1 - r.x0;
    const depth = along ? r.x1 - r.x0 : r.z1 - r.z0;
    if (span < 12 || depth < 9) return;
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    const F = Frame(cx - nx * depth / 2, cz - nz * depth / 2, -nz, nx, nx, nz);
    const y = B.fy, lunch = use === "breakroom", meeting = use === "meeting";
    const limit = lunch ? Math.min(6, Math.floor(span * depth / 72)) : (meeting ? (span * depth >= 500 ? 5 : 3) : 2);
    let n = 0;
    const accent = hashPick(B, [0x325559, 0x465873, 0x894e3b, 0x4b6257], 1, 3, 0xa72);
    for (const frac of (lunch ? [0.32, 0.65, 0.49, 0.8] : [0.58, 0.3, 0.75])) {
      for (const side of [-1, 1]) {
        if (n >= limit) return;
        const u = side * (span / 2 - 3.65), v = depth * frac;
        if (Math.abs(u) < 3.6 || v < 2.7 || v > depth - 2.7) continue;
        const table = lunch || (meeting && n !== 0);
        const R = F.rect(u - 2.5, v - 2.45, u + 2.5, v + 2.45);
        if (!rectFree(B, occ, R, 0.14)) continue;
        occ.add(R); n++;
        if (table) {
          // Real lunch tables or smaller working groups adjoining the boardroom.
          const tone = { wood: lunch ? 0xbe976e : 0x755039, cloth: accent };
          B.furn("table", F.x(u,v), F.z(u,v), F.yaw(0,1), { len: 1.8, deep: 0.9, seats: 4, tone });
          if (lunch) {
            F.box(B,u,v,y+.74,.22,.14,.11,0xa6a9a8);
            F.box(B,u,v,y+.88,.16,.045,.025,0xf6f2e9);
            F.box(B,u+.22,v,y+.74,.06,.16,.06,0xb23124,{ shape:"cyl" });
            F.box(B,u+.22,v,y+.9,.032,.04,.032,0xd9d5ce,{ shape:"cyl" });
            if ((n & 1) === 1) {
              F.box(B,u-.45,v+.15,y+.74,.36,.022,.27,0x49332b);
              F.box(B,u-.48,v+.15,y+.762,.18,.02,.18,0xf3f1ee,{ shape:"cyl" });
              F.box(B,u-.48,v+.15,y+.782,.13,.056,.115,0xb27840);
            }
          } else {
            CBZ.fitoutProps.drawLaptop(B, F.x(u,v), F.z(u,v), y+.74);
            F.box(B,u-.52,v+.16,y+.74,.26,.018,.19,C.paper);
            // One portable presentation board for the breakout tables.
            // Keep it at the side, clear of the four pull-out chairs.
            if (n === 2) {
              const x = u + side * 1.68;
              for (const a of [-1, 1]) {
                F.box(B,x,v+a*.63,y,.5,.055,.08,C.charcoal);
                F.box(B,x,v+a*.63,y+.055,.04,1.74,.04,C.steel);
              }
              F.box(B,x,v,y+.76,.055,1.05,1.4,C.charcoal);
              F.box(B,x-side*.03,v,y+.8,.006,.97,1.32,C.white);
              F.box(B,x-side*.075,v,y+.78,.1,.02,1.24,C.steel);
              F.box(B,x-side*.08,v+.28,y+.8,.02,.02,.15,C.blue);
              F.box(B,x-side*.08,v+.05,y+.8,.02,.02,.15,C.red);
              const R = F.rect(x-.1,v-.7,x+.1,v+.7);
              B.solid(R.x0,R.x1,R.z0,R.z1,y,y+1.81);
            }
          }
        } else {
          // Two seats face a settee across a low table. The timber screen
          // stands behind the settee, with a sight line through its slats.
          const tone = { cloth: accent, wood: C.walnut };
          F.box(B,u,v,y,3.55,.012,3.1,0xcac0ab,{ mat:"carpet", faces:4 });
          F.box(B,u,v,y+.012,3.4,.005,2.95,0x938776,{ mat:"carpet", faces:4 });
          B.furn("sofa", F.x(u,v+1), F.z(u,v+1), F.yaw(0,-1), { len:2.25, tone });
          B.furn("coffee", F.x(u,v), F.z(u,v), F.yaw(0,1), { len:1.16, deep:.55, tone });
          for (const a of [-1,1]) B.furn("armchair",F.x(u+a*.65,v-1),F.z(u+a*.65,v-1),F.yaw(0,1),{tone});
          F.box(B,u+.17,v,y+.4,.25,.018,.19,C.paper);
          F.box(B,u+.15,v+.02,y+.418,.26,.006,.17,accent);
          F.box(B,u,v+1.55,y,2.6,.17,.18,C.walnut);
          const screen = F.rect(u-1.3,v+1.46,u+1.3,v+1.64);
          B.solid(screen.x0,screen.x1,screen.z0,screen.z1,y,y+1.69);
          F.box(B,u,v+1.55,y+1.64,2.6,.05,.12,C.walnut);
          for (let i=-7; i<=7; i++) F.box(B,u+i*.18,v+1.55,y+.17,.055,1.47,.1,0x805d42);
          plant(B,F.x(u+side*1.55,v+1.08),F.z(u+side*1.55,v+1.08),.83);
        }
      }
    }
  }

  function meetingTable(B, t, din) {
    const F = Frame(t.x, t.z, -din.nz, din.nx, din.nx, din.nz);
    const y = eagerY(B) + .74, count = t.seats || 3;
    // One conference speaker with a raised control ring and a live indicator.
    F.box(B,0,0,y,.26,.045,.26,0x232a30,{shape:"cyl",seg:12});
    F.box(B,0,0,y+.045,.19,.006,.19,0x505861,{shape:"cyl",seg:12});
    F.box(B,0,0,y+.051,.04,.004,.04,0x9cffe4,{glow:true});
    for (let i=0; i<count; i++) for (const side of [-1,1]) {
      const u = t.TL * ((i+.5)/count-.5);
      const v = side * .39;
      F.box(B,u,v,y,.36,.012,.27,0x373231);
      F.box(B,u-.03,v,y+.012,.24,.008,.21,C.paper);
      F.box(B,u+.13,v,y+.012,.012,.012,.18,C.dark);
      if (B.h(u,v,0x70)>0.32) {
        F.box(B,u+.25,v,y,.072,.11,.072,0x96b6c9,{shape:"cyl",seg:8});
        F.box(B,u+.25,v,y+.11,.057,.005,.057,0xbfdbe0,{shape:"cyl",seg:8});
      }
    }
  }

  function planMeeting(B) {
    if (!B.rect) return;
    const r = B.rect, S = shellFull(B), occ = baseOcc(B, S);
    const opts = (B.info && B.info.opts) || null;
    const din = (opts && opts.door) || { x: (r.x0 + r.x1) / 2, z: r.z0, nx: 0, nz: 1 };
    const alongX = Math.abs(din.nx) > 0.5;
    let room = null;
    if (!alongX) {
      const zc = (r.z0 + r.z1) / 2;
      room = din.nz > 0 ? { x0: r.x0, x1: r.x1, z0: zc, z1: r.z1 } : { x0: r.x0, x1: r.x1, z0: r.z0, z1: zc };
      if (room.z1 - room.z0 < 3.4) room = null;
    } else {
      const xc = (r.x0 + r.x1) / 2;
      room = din.nx > 0 ? { x0: xc, x1: r.x1, z0: r.z0, z1: r.z1 } : { x0: r.x0, x1: xc, z0: r.z0, z1: r.z1 };
      if (room.x1 - room.x0 < 3.4) room = null;
    }
    let table = null;
    // a big plate's boardroom (interior_programs.js progMeeting) moved the
    // table to the far wall inside its glass room and says where it is
    const BT = B.info && B.info.table;
    const BR = B.info && B.info.board;
    if (BT) {
      meetingTable(B, BT, din);
      table = { x: BT.x, z: BT.z, TL: BT.TL };
      const ha = BT.TL / 2 + 0.75 + 0.35, hd = 1.05 + 0.4;
      occ.add(alongX ? { x0: BT.x - hd - 0.5, x1: BT.x + hd + 0.5, z0: BT.z - ha - 0.5, z1: BT.z + ha + 0.5 }
                     : { x0: BT.x - ha - 0.5, x1: BT.x + ha + 0.5, z0: BT.z - hd - 0.5, z1: BT.z + hd + 0.5 });
      if (BR) occ.add({ x0: BR.x0 - 0.3, x1: BR.x1 + 0.3, z0: BR.z0 - 0.3, z1: BR.z1 + 0.3 });
      if (B.info.lounge) occ.add(B.info.lounge);
    } else if (room) {
      const mx = (room.x0 + room.x1) / 2, mz = (room.z0 + room.z1) / 2;
      if (B.clear(mx, mz, 1.0)) {
        const tanSpan = alongX ? (room.z1 - room.z0) : (room.x1 - room.x0);
        const TL = Math.max(2.2, Math.min(4.6, tanSpan - 3.0));
        table = { x: mx, z: mz, TL: TL };
        const ha = TL / 2 + 0.75 + 0.35, hd = 1.05 + 0.4;
        occ.add(alongX ? { x0: mx - hd - 0.5, x1: mx + hd + 0.5, z0: mz - ha - 0.5, z1: mz + ha + 0.5 }
                       : { x0: mx - ha - 0.5, x1: mx + ha + 0.5, z0: mz - hd - 0.5, z1: mz + hd + 0.5 });
      }
    }
    const rooms = restroomPair(B, occ, S, restroomOrder(B, S)) || [];
    if (BT) sideBays(B, occ, r, din, "meeting");
    const pend = [];
    if (table) {
      const drop = pendantDrop(B, 2.05);
      for (let i = -1; i <= 1; i++) {
        const off = i * table.TL / 3;
        const x = alongX ? table.x : table.x + off, z = alongX ? table.z + off : table.z;
        B.light(x, z, { kind: "pendant", drop: drop, r: 4.2, i: 0.55, shade: 0x2b2e33 });
        pend.push({ x: x, z: z });
      }
    }
    officeShell(B, S, "carpet", 0xcfd6e2, {
      rooms: rooms,
      skip: function (x, z) { for (let i = 0; i < pend.length; i++) if (Math.abs(x - pend[i].x) < 1.4 && Math.abs(z - pend[i].z) < 1.4) return true; return false; },
    });
    if (table && room) {
      // the far wall (the screen's wall) and the room's two side walls
      const sides = sidesOf(S);
      const farName = alongX ? (din.nx > 0 ? "x1" : "x0") : (din.nz > 0 ? "z1" : "z0");
      const far = sides[farName];
      if (far && !far.open) {
        // credenza under the screen, centred on the table's axis
        const cu = alongX ? (far.F.az * (table.z - far.F.oz)) : (far.F.ax * (table.x - far.F.ox));
        const L = Math.min(2.0, table.TL);
        const P = far.F.at(cu - L / 2, 0);
        const R = far.F.rect(cu - L / 2, 0, cu + L / 2, 0.46);
        if (rectFree(B, null, R, 0.04) && !winHit(B, far.F, cu - L / 2, cu + L / 2, B.fy, B.fy + 0.8)) {
          B.furn("credenza", P.x(L / 2, 0.245), P.z(L / 2, 0.245), P.yaw(0, 1), { len: L, h: 0.74, deep: 0.47, tone: { wood: C.walnut } });
          P.span(B, 0.2, 0.5, 0.1, 0.34, B.fy + 0.74, 0.06, C.paper);                  // a stack of handouts
          P.span(B, L - 0.38, L - 0.27, 0.16, 0.27, B.fy + 0.74, 0.22, 0xcfd6dc, { glass: true });   // a water carafe
          P.span(B, L - 0.37, L - 0.28, 0.17, 0.26, B.fy + 0.74, 0.13, 0x9cc8e6);        // the water in it
          occ.add(R);
        }
      }
      // whiteboard on a side wall of the room, plant in the other far corner
      const sideNames = alongX ? ["z0", "z1"] : ["x0", "x1"];
      let wbSide = null;
      for (let i = 0; i < 2 && !wbSide && !BR; i++) {
        const sd = sides[sideNames[(i + (B.h(2, 9, 0x77) < 0.5 ? 0 : 1)) % 2]];
        if (!sd || sd.open) continue;
        const cu = alongX ? (sd.F.ax * (table.x - sd.F.ox)) : (sd.F.az * (table.z - sd.F.oz));
        if (winHit(B, sd.F, cu - 0.95, cu + 0.95, B.fy + 0.85, B.fy + 2.15)) continue;
        if (!rectFree(B, null, sd.F.rect(cu - 0.95, 0, cu + 0.95, 0.12), 0.04)) continue;
        const P = sd.F.at(cu - 0.95, 0);
        P.span(B, 0, 1.9, 0, 0.03, B.fy + 0.88, 1.24, 0xa9adb2);                       // frame
        P.span(B, 0.03, 1.87, 0.03, 0.035, B.fy + 0.91, 1.18, 0xfbfbf8);               // the board (blank)
        P.span(B, 0.2, 1.7, 0.03, 0.1, B.fy + 0.86, 0.03, 0xa9adb2);                   // tray
        P.span(B, 0.5, 0.64, 0.05, 0.08, B.fy + 0.89, 0.02, 0x2a4f9a);                 // markers
        P.span(B, 0.7, 0.84, 0.05, 0.08, B.fy + 0.89, 0.02, 0xb3342e);
        P.span(B, 1.3, 1.45, 0.04, 0.09, B.fy + 0.89, 0.04, 0x3a3a3c);                 // eraser
        wbSide = sd;
      }
      const R2 = room;
      const px = alongX ? (din.nx > 0 ? R2.x1 - 0.35 : R2.x0 + 0.35) : (B.h(4, 1, 0x78) < 0.5 ? R2.x0 + 0.35 : R2.x1 - 0.35);
      const pz = alongX ? (B.h(4, 1, 0x78) < 0.5 ? R2.z0 + 0.35 : R2.z1 - 0.35) : (din.nz > 0 ? R2.z1 - 0.35 : R2.z0 + 0.35);
      const PR = { x0: px - 0.33, x1: px + 0.33, z0: pz - 0.33, z1: pz + 0.33 };
      if (rectFree(B, occ, PR, 0.1)) { occ.add(PR); plant(B, px, pz, 1); }
    }
    officeExtras(B, S, occ, { copier: false, plants: true, maxPlants: 2 });
    blinds(B, S, 0xcfd2d0);
  }

  function planLobby(B) {
    if (!B.rect) return;
    const r = B.rect, S = shellFull(B), occ = baseOcc(B, S);
    const info = B.info || {};
    const isRes = info.flavor === "residential";
    const foyerEager = !!(isRes && info.foyerEager);
    const opts = info.opts || null;
    const din = (opts && opts.door && opts.door.nx != null) ? opts.door : B.b.localDoor;
    const pend = [];
    let A = null;
    if (din) {
      const nx = din.nx, nz = din.nz;
      A = Frame(din.x, din.z, -nz, nx, nx, nz);             // u = lateral, v = in from the door
      const along = Math.abs(nx) > 0.5;
      const depth = along ? (r.x1 - r.x0) : (r.z1 - r.z0);
      const dIn = Math.min(6.0, Math.max(5.2, depth * 0.45));
      const pd = { x: A.x(0, dIn), z: A.z(0, dIn) };
      const deskLanded = !isRes && inRect(r, pd.x, pd.z, 1.2) && B.clear(pd.x, pd.z, 0.9);
      const benchD = Math.min(dIn - 0.6, 4.6);
      if (isRes) {
        occ.add(A.rect(-1.0, -0.5, 1.0, Math.min(4.8, Math.max(1.8, depth - 0.6))));
        // Reserve eager residential foyer mailbox bank & opposite bench/directory flank
        const ml = info.lobbyMail || null;
        if (ml && ml.nx != null) {
          const mnx = Math.round(ml.nx), mnz = Math.round(ml.nz);
          const ux = -mnz, uz = mnx;
          const wallAlongX = Math.abs(mnz) > 0.5;
          const mbW = Math.max(0.75, ml.w || 1.2);
          const bx = function (u, ly, out, su, hh, sout, col) {
            const px = ml.x + ux * u + mnx * out;
            const pz = ml.z + uz * u + mnz * out;
            B.box(px, B.fy + ly, pz, wallAlongX ? su : sout, hh, wallAlongX ? sout : su, col);
          };
          const mx0 = ml.x - Math.abs(ux) * (mbW / 2 + 0.18), mx1 = ml.x + Math.abs(ux) * (mbW / 2 + 0.18);
          const mz0 = ml.z - Math.abs(uz) * (mbW / 2 + 0.18), mz1 = ml.z + Math.abs(uz) * (mbW / 2 + 0.18);
          occ.add({
            x0: Math.min(mx0, mx0 + mnx * 0.55), x1: Math.max(mx1, mx1 + mnx * 0.55),
            z0: Math.min(mz0, mz0 + mnz * 0.55), z1: Math.max(mz1, mz1 + mnz * 0.55),
          });
          // Brushed-metal mailbox compartment doors & lock slots on the eager cabinet
          const faceOut = foyerEager ? 0.194 : 0.184;
          const cols = mbW >= 1.05 ? 4 : 3;
          const cellW = (mbW - 0.14) / cols;
          for (let q = 0; q < cols * 3; q++) {
            const cu = ((q % cols) - (cols - 1) / 2) * cellW;
            const cy = 1.0 + ((q / cols) | 0) * 0.2;
            bx(cu, cy, faceOut, cellW - 0.025, 0.155, 0.008, 0x9aa0a6);
            bx(cu + cellW * 0.28, cy, faceOut + 0.005, 0.02, 0.02, 0.004, 0x2a2d31);
          }
        }
        if (foyerEager) {
          const oppS = (ml && ml.side) ? -ml.side : 1;
          const l0 = (r.x0 - din.x) * A.ax + (r.z0 - din.z) * A.az;
          const l1 = (r.x1 - din.x) * A.ax + (r.z1 - din.z) * A.az;
          const oppEdge = oppS < 0 ? Math.min(l0, l1) : Math.max(l0, l1);
          occ.add(A.rect(Math.min(oppEdge, oppEdge - oppS * 0.85), 0, Math.max(oppEdge, oppEdge - oppS * 0.85), depth));
        }
      } else {
        // what the eager lobby stands: desk + chair + band, the bench, the planters
        if (deskLanded) occ.add(A.rect(-1.8, dIn - 0.8, 1.8, dIn + 2.1));
        occ.add(A.rect(-3.1 - 0.9, benchD - 1.4, -3.1 + 0.9, benchD + 1.4));
        for (let s = -1; s <= 1; s += 2) occ.add(A.rect(s * 2.6 - 0.5, 1.5, s * 2.6 + 0.5, 2.5));
        occ.add(A.rect(-1.0, -0.5, 1.0, 5.0));                // the walk to the desk
      }
      // entrance mat, flat, in the aisle (eager residential foyer lays its own)
      if (!foyerEager) entranceRunner(B, A, isRes ? 0xb89b63 : 0x799092);
      if (deskLanded) {
        // THE FEATURE WALL behind reception: the lit band now hangs on something
        // the eager lobby stands the wall (with its lit band); this is its
        // timber veneer, 4 mm proud of it, and a shadow-line skirting
        if (info.featureWall) {
          A.span(B, -1.905, 1.905, dIn + 1.796, dIn + 1.8, B.fy, B.ceil - B.fy - 0.012, C.walnut, { mat: "wood" });
          A.span(B, -1.91, 1.91, dIn + 1.78, dIn + 1.796, B.fy, 0.1, C.dark);
        }
        // three pendants over the desk
        const drop = pendantDrop(B, 2.2);
        for (let i = -1; i <= 1; i++) {
          const x = A.x(i * 0.9, dIn), z = A.z(i * 0.9, dIn);
          B.light(x, z, { kind: "pendant", drop: drop, r: 4.0, i: 0.6, shade: 0xc9a54a });
          pend.push({ x: x, z: z });
        }
        // planters flanking the feature wall
        for (let s = -1; s <= 1; s += 2) {
          const px = A.x(s * 2.5, dIn + 1.6), pz = A.z(s * 2.5, dIn + 1.6);
          const PR = { x0: px - 0.33, x1: px + 0.33, z0: pz - 0.33, z1: pz + 0.33 };
          if (inRect(r, px, pz, 0.35) && rectFree(B, occ, PR, 0.05)) { occ.add(PR); plant(B, px, pz, 1.1); }
        }
      }
      // THE SEATING GROUP opposite the waiting bench: two armchairs and a side table
      const sy = Math.atan2(-A.ax, -A.az);                    // facing across the walk (-lateral)
      const sg = A.rect(2.8, benchD - 1.2, 3.8, benchD + 1.2);
      if (inRect(r, A.x(3.3, benchD), A.z(3.3, benchD), 0.7) && rectFree(B, occ, sg, 0.1)) {
        occ.add(sg);
        B.furn("armchair", A.x(3.3, benchD - 0.75), A.z(3.3, benchD - 0.75), sy, { tone: isRes ? "warm" : "exec" });
        B.furn("armchair", A.x(3.3, benchD + 0.75), A.z(3.3, benchD + 0.75), sy, { tone: isRes ? "warm" : "exec" });
        // a pedestal side table between them: disc foot, stem, top
        const tx = A.x(3.35, benchD), tz = A.z(3.35, benchD);
        box(B, tx, B.fy, tz, 0.36, 0.02, 0.36, C.dark);
        box(B, tx, B.fy + 0.02, tz, 0.05, 0.5, 0.05, C.dark);
        box(B, tx, B.fy + 0.52, tz, 0.5, 0.03, 0.5, C.walnut);
        box(B, tx, B.fy + 0.55, tz, 0.26, 0.02, 0.2, C.paper);                    // magazines
        box(B, tx + 0.02, B.fy + 0.57, tz + 0.01, 0.24, 0.012, 0.19, 0x7a2e2e);
      }
      // THE DIRECTORY: a plain dark panel on the side wall by the door
      if (!foyerEager) {
        const sides = sidesOf(S);
        for (let s = 1; s >= -1; s -= 2) {
          // the side face the +/- lateral direction runs into
          const dx = -nz * s, dz = nx * s;
          const name = Math.abs(dx) > 0.5 ? (dx > 0 ? "x1" : "x0") : (dz > 0 ? "z1" : "z0");
          const sd = sides[name];
          if (!sd || sd.open) continue;
          // where the door's approach line (v = 2.3..3.5 in) meets that wall
          const pu0 = (A.x(0, 2.3) - sd.F.ox) * sd.F.ax + (A.z(0, 2.3) - sd.F.oz) * sd.F.az;
          const pu1 = (A.x(0, 3.5) - sd.F.ox) * sd.F.ax + (A.z(0, 3.5) - sd.F.oz) * sd.F.az;
          const u0 = Math.min(pu0, pu1), u1 = Math.max(pu0, pu1);
          if (u0 < 0.2 || u1 > sd.len - 0.2) continue;
          if (winHit(B, sd.F, u0, u1, B.fy + 1.0, B.fy + 2.3)) continue;
          if (occ.hit(sd.F.rect(u0, 0, u1, 0.6))) continue;
          const P = sd.F.at(u0, 0);
          P.span(B, 0, u1 - u0, 0, 0.04, B.fy + 1.05, 1.3, 0x9aa0a6);
          P.span(B, 0.04, u1 - u0 - 0.04, 0.04, 0.05, B.fy + 1.09, 1.22, 0x14171c);
          P.span(B, 0.1, u1 - u0 - 0.1, 0.05, 0.055, B.fy + 2.2, 0.03, C.glowWhite, { glow: true });
          for (let row=0; row<Math.min(7, B.b.storeys || 1); row++) {
            const y = B.fy + 2.05 - row*.14;
            P.span(B,.12,.18,.05,.055,y,.055,C.brass);
            P.span(B,.26,.55+B.h(row,2,0x62)*.43,.05,.055,y+.012,.025,0xe6e1d6);
          }
          break;
        }
      }
    }
    const rooms = isRes ? [] : (restroomPair(B, occ, S, restroomOrder(B, S)) || []);
    if (!isRes && din) sideBays(B, occ, r, din, "lobby");
    if (!isRes) wallTV(B, occ, S, 1.2, 1.95, 11);            // the waiting area's TV
    officeShell(B, S, "terrazzo", isRes ? 0xf6f1e8 : 0xffffff, isRes ? {
      rooms: rooms, ceilMat: "plaster", ceilTint: 0xf5efe6, fixture: "can", module: 2.6, lightR: 4.8, lightI: 0.62, lightColor: 0xffe4b5,
    } : {
      rooms: rooms, ceilMat: "plaster", ceilTint: 0xf4f2ee, fixture: "can", module: 2.4, lightR: 4.2, lightI: 0.5,
      skip: function (x, z) { for (let i = 0; i < pend.length; i++) if (Math.abs(x - pend[i].x) < 1.6 && Math.abs(z - pend[i].z) < 1.6) return true; return false; },
    });
    officeExtras(B, S, occ, { copier: false, cooler: false, plants: true, maxPlants: isRes ? 1 : 2 });
  }

  function planBreakroom(B) {
    if (!B.rect) return;
    const r = B.rect, S = shellFull(B), occ = baseOcc(B, S);
    const opts = (B.info && B.info.opts) || null;
    const din = (opts && opts.door && opts.door.nx != null) ? opts.door : { x: (r.x0 + r.x1) / 2, z: r.z0, nx: 0, nz: 1 };
    const nx = din.nx, nz = din.nz, tx = -nz, tz = nx;
    const along = Math.abs(nx) > 0.5;
    const inset = Math.max(0, (opts && opts.inset) || 0);
    const ctr = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
    const ax = (along ? (nx > 0 ? r.x0 : r.x1) : ctr.x) + nx * inset;
    const az = (along ? ctr.z : (nz > 0 ? r.z0 : r.z1)) + nz * inset;
    const A = Frame(ax, az, tx, tz, nx, nz);                          // u = lat, v = in
    const depth = (along ? (r.x1 - r.x0) : (r.z1 - r.z0)) - inset;
    const span = along ? (r.z1 - r.z0) : (r.x1 - r.x0);
    // what roombuild/the degrade path stand: the counter on the far wall,
    // the table in the middle, a shelf on a side wall, the vending corner
    occ.add(A.rect(-1.75, depth - 1.9, 1.75, depth + 0.5));
    occ.add(A.rect(-1.9, depth * 0.48 - 1.9, 1.9, depth * 0.48 + 1.9));
    occ.add(A.rect(span / 2 - 2.2, depth - 1.8, span / 2 + 0.5, depth + 0.5));
    for (let s = -1; s <= 1; s += 2) occ.add(A.rect(s * span / 2 - 0.9, depth / 2 - 2.0, s * span / 2 + 0.9, depth / 2 + 2.6));
    occ.add(A.rect(-1.0, -0.6, 1.0, 2.0));                            // the way in
    // THE KITCHENETTE on the far wall, on the -lateral side of the counter
    const sides = sidesOf(S);
    const farName = along ? (nx > 0 ? "x1" : "x0") : (nz > 0 ? "z1" : "z0");
    const far = sides[farName];
    if (far && !far.open) {
      // distances from the arrival origin to the far face (+n) and to the
      // -lateral face (-t); the stair edge is not a wall to hang a kitchen on
      const farV = Math.abs(along ? (nx > 0 ? S.x1 : S.x0) - ax : (nz > 0 ? S.z1 : S.z0) - az);
      const negX = Math.abs(tx) > 0.5;
      const negFace = negX ? (-tx > 0 ? S.x1 : S.x0) : (-tz > 0 ? S.z1 : S.z0);
      const latNeg = Math.abs(negFace - (negX ? ax : az));
      // the kitchen's own frame: origin in that corner on the far wall, u
      // running along +t toward the counter, v back into the room
      const K = Frame(A.x(-latNeg, farV), A.z(-latNeg, farV), tx, tz, -nx, -nz);
      const kStart = 0;
      const Lk = (latNeg - 1.75) - kStart;
      if (Lk >= 1.55) {
        const u0 = kStart;
        const R = K.rect(u0, 0, u0 + Lk, 0.72);
        const winLow = winHit(B, K, u0, u0 + Lk, B.fy + 0.9, B.fy + 2.2);
        if (rectFree(B, null, R, 0.04)) {
          const y = B.fy;
          const fridge = !winHit(B, K, u0, u0 + 0.74, B.fy, B.fy + 1.9);
          let u = u0;
          if (fridge) {
            K.span(B, u + 0.02, u + 0.72, 0, 0.68, y, 1.85, 0xdadcdc, { solid: true });
            K.span(B, u + 0.04, u + 0.7, 0.68, 0.7, y + 1.2, 0.62, 0xe6e8e8);        // freezer door
            K.span(B, u + 0.04, u + 0.7, 0.68, 0.7, y + 0.04, 1.14, 0xe6e8e8);       // fridge door
            K.span(B, u + 0.62, u + 0.66, 0.7, 0.74, y + 0.7, 0.36, C.chrome);       // handles
            K.span(B, u + 0.62, u + 0.66, 0.7, 0.74, y + 1.3, 0.3, C.chrome);
            u += 0.74;
          }
          const ue = u0 + Lk;
          if (ue - u >= 0.8) {
            K.span(B, u, ue, 0, 0.58, y + 0.1, 0.76, 0xe8e4dc, { solid: true });      // base run
            K.span(B, u + 0.02, ue - 0.02, 0, 0.54, y, 0.1, 0x5a5f64);               // kick
            K.span(B, u - 0.01, ue, 0, 0.62, y + 0.86, 0.04, 0x8f8a80);              // worktop
            for (let d = u + 0.6; d < ue - 0.1; d += 0.6) K.span(B, d - 0.004, d + 0.004, 0.58, 0.585, y + 0.14, 0.68, 0xb8b4ac);
            // sink next to the fridge
            const sk = u + 0.45;
            K.span(B, sk - 0.25, sk + 0.25, 0.1, 0.5, y + 0.898, 0.004, 0x9ea6ac);
            K.span(B, sk - 0.02, sk + 0.02, 0.04, 0.08, y + 0.9, 0.28, C.chrome);
            K.span(B, sk - 0.02, sk + 0.02, 0.04, 0.26, y + 1.16, 0.03, C.chrome);
            // backsplash + wall cabinets, unless a window is there
            if (!winLow) {
              K.span(B, u, ue, 0, 0.01, y + 0.9, 0.55, 0xffffff, { mat: "subway" });
              K.span(B, u, ue, 0, 0.34, y + 1.45, 0.7, 0xe8e4dc);
              for (let d = u + 0.6; d < ue - 0.1; d += 0.6) K.span(B, d - 0.004, d + 0.004, 0.34, 0.345, y + 1.47, 0.66, 0xb8b4ac);
            }
            // microwave + coffee machine at the far end of the run
            if (ue - u >= 1.5) {
              K.span(B, ue - 0.58, ue - 0.06, 0.06, 0.42, y + 0.9, 0.3, 0x2a2d31);
              K.span(B, ue - 0.56, ue - 0.2, 0.42, 0.43, y + 0.93, 0.24, 0x14171c);
              K.span(B, ue - 0.19, ue - 0.07, 0.42, 0.43, y + 1.11, 0.05, 0x14171c);   // its clock
              if (B.hang) B.hang(K.x(ue - 0.13, 0.4315), y + 1.135, K.z(ue - 0.13, 0.4315), K.yaw(0, 1), { face: CBZ.clock.digits(0x7cf0a0), w: 0.115 });
            }
            if (ue - u >= 2.1) {
              const cm = ue - 0.95;
              K.span(B, cm - 0.14, cm + 0.14, 0.08, 0.42, y + 0.9, 0.4, 0x1c1e22);
              K.span(B, cm - 0.1, cm + 0.1, 0.3, 0.44, y + 0.9, 0.02, 0x4a4d52);
              K.span(B, cm - 0.04, cm + 0.04, 0.33, 0.41, y + 0.92, 0.09, C.white);   // the cup
              K.span(B, cm - 0.12, cm + 0.12, 0.1, 0.3, y + 1.3, 0.06, 0x4a3020);     // bean hopper
            }
          }
          occ.add(K.rect(u0, 0, u0 + Lk, 1.4));
        }
      }
    }
    const rooms = restroomPair(B, occ, S, restroomOrder(B, S)) || [];
    sideBays(B, occ, r, din, "breakroom");
    wallTV(B, occ, S, 1.0, 1.75, 7);                        // the news over lunch
    officeShell(B, S, "vinyl", 0xf0ece4, { rooms: rooms, module: 3.0 });
    officeExtras(B, S, occ, { copier: false, cooler: false, plants: true, maxPlants: 2 });
    blinds(B, S, 0xd6d0c4);
  }

  function stockRacks(B) {
    const r = B.rect, spanX = r.x1 - r.x0 - 2;
    const RACK_PITCH = 2.6, RACK_SEG = 2.2, RACK_GAP = .5, RACK_CAP = 80;
    // STOCK THE RACKS (interior_programs.js draws them open: four uprights,
    // five decks at 0.10 + 0.52 k). Archive cartons on the lower four decks,
    // gaps where somebody pulled one, the same grid the eager pass walked.
    if (spanX >= 0.5) {
      const eY = eagerY(B);
      const segs = Math.max(1, Math.floor(((r.z1 - 1.0) - (r.z0 + 1.2)) / (RACK_SEG + RACK_GAP)) + 1);
      const runs = gridCap(Math.max(1, 1 + Math.floor(spanX / RACK_PITCH)), segs, RACK_CAP)[0];
      const zEnd = r.z0 + 1.2 + Math.min(segs, Math.ceil(RACK_CAP / runs)) * (RACK_SEG + RACK_GAP);
      const rx0 = (r.x0 + r.x1) / 2 - ((runs - 1) * RACK_PITCH) / 2;
      const CART = [C.carton, C.carton2, 0xe6dcc4, 0xd8ccb0];
      for (let i = 0; i < runs; i++) {
        const x = rx0 + i * RACK_PITCH;
        for (let z = r.z0 + 1.2; z + RACK_SEG <= Math.min(r.z1 - 1.0, zEnd); z += RACK_SEG + RACK_GAP) {
          const zc = z + RACK_SEG / 2;
          if (!B.clear(x, zc, 0.8)) continue;
          // A streamed Frontier warehouse skips the eager room program.
          // Build its supports here before any cartons can land on them.
          const collider = B.solid(x-.305, x+.305, z, z+RACK_SEG, eY, eY+2.2);
          if (!collider) continue;
          if (!B.info.racksBuilt) {
            for (const a of [-1,1]) for (const e of [-1,1])
              box(B, x+a*.28, eY, zc+e*(RACK_SEG/2-.03), .05, 2.2, .05, C.charcoal);
            for (let lv=0; lv<5; lv++) box(B, x, eY+.085+lv*.52, zc, .6, .03, RACK_SEG, C.grey);
          }
          if (B.info.stocked) continue;                                // the bay came with its files on it
          for (let lv = 0; lv < 4; lv++) {
            const yb = eY + 0.1 + lv * 0.52 + 0.015;
            let u = -RACK_SEG / 2 + 0.08, q = 0;
            while (u < RACK_SEG / 2 - 0.4 && q < 7) {
              const hv = B.h(x + u * 3.1, zc + lv * 1.7, 0x5a1 + q);
              const w = 0.3 + hv * 0.08;
              if (hv > 0.18) {
                const hh = 0.26 + (hv * 7.3 % 1) * 0.1;
                box(B, x, yb, z + RACK_SEG / 2 + u + w / 2, 0.42, hh, w, CART[(hv * 13.7 | 0) % CART.length]);
                box(B, x, yb + hh, z + RACK_SEG / 2 + u + w / 2, 0.43, 0.012, w + 0.006, 0xcfc2a6);   // the lid
              }
              u += w + 0.03; q++;
            }
          }
        }
      }
    }
  }

  // A bank storey contains several programs. Its final declaration owns
  // the lighting and floor, but the desks and shelves still need the
  // details and collision belonging to their individual rectangles.
  function bankRooms(B) {
    const lamps = {n: 4};
    for (const room of B.floor.extra || []) {
      if (!room.rect) continue;
      const view = Object.assign({}, B, { rect: room.rect, info: room.info || {} });
      if (room.prog === "deskfarm") {
        for (const desk of deskGrid(view)) deskClutter(view, desk, eagerY(view)+.76, lamps);
      } else if (room.prog === "storage") stockRacks(view);
      else if (room.prog === "meeting" && view.info.table && view.info.opts && view.info.opts.door)
        meetingTable(view, view.info.table, view.info.opts.door);
    }
  }
  function planStorage(B) {
    if (!B.rect) return;
    const r = B.rect, S = shellFull(B), occ = baseOcc(B, S);
    const RACK_PITCH = 2.6, RACK_SEG = 2.2, RACK_GAP = 0.5, RACK_CAP = 80;   // == interior_programs.js progStorage
    const spanX = (r.x1 - r.x0) - 2.0;
    const aisles = [];
    let zLo = r.z0 + 1.2, zHi = r.z1 - 1.0;
    if (spanX >= 0.5) {
      const segs = Math.max(1, Math.floor(((r.z1 - 1.0) - (r.z0 + 1.2)) / (RACK_SEG + RACK_GAP)) + 1);
      const runs = gridCap(Math.max(1, 1 + Math.floor(spanX / RACK_PITCH)), segs, RACK_CAP)[0];
      const zEnd = r.z0 + 1.2 + Math.min(segs, Math.ceil(RACK_CAP / runs)) * (RACK_SEG + RACK_GAP);
      zHi = Math.min(zHi, zEnd);
      const rx0 = (r.x0 + r.x1) / 2 - ((runs - 1) * RACK_PITCH) / 2;
      occ.add({ x0: rx0 - 0.33 - 0.9, x1: rx0 + (runs - 1) * RACK_PITCH + 0.33 + 0.9, z0: zLo - 0.6, z1: zHi + 0.6 });
      for (let i = 0; i + 1 < runs; i++) aisles.push(rx0 + (i + 0.5) * RACK_PITCH);
      if (runs >= 1) { aisles.push(rx0 - RACK_PITCH / 2); aisles.push(rx0 + (runs - 0.5) * RACK_PITCH); }
    }
    const rooms = restroomPair(B, occ, S, restroomOrder(B, S)) || [];
    floorPlane(B, { x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 }, B.h(5, 5, 0x5a) < 0.5 ? "concrete" : "vinyl", 0xd4d2cc);
    floorPlane(B, { x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 }, "plaster", 0xd9d9d5, 0, true);   // painted slab soffit
    stockRacks(B);
    // battens down the aisles (a store room is lit where you walk)
    let n = 0;
    for (let i = 0; i < aisles.length; i++) {
      const x = aisles[i];
      if (x < S.x0 + 0.3 || x > S.x1 - 0.3) continue;
      for (let z = zLo + 0.6; z <= zHi - 0.4 && n < 60; z += 2.4) {
        if (inHole(B, x, z, 0.3) || inAny(rooms, x, z, 0.3)) continue;
        if (n & 1) fixtureOnly(B, x, z, { kind: "strip", axis: "z", len: 1.5 });
        else B.light(x, z, { kind: "strip", axis: "z", len: 1.5, r: 6.0, i: 0.6 });
        n++;
      }
    }
    // the cross aisles at both ends get a line too
    troffers(B, { x0: S.x0, x1: S.x1, z0: S.z0, z1: Math.max(S.z0 + 0.5, zLo - 0.2) }, 3.2,
      function (x, z) { return inAny(rooms, x, z, 0.35); }, { kind: "strip", len: 1.2, r: 4.4, i: 0.5 });
    troffers(B, { x0: S.x0, x1: S.x1, z0: Math.min(S.z1 - 0.5, zHi + 0.2), z1: S.z1 }, 3.2,
      function (x, z) { return inAny(rooms, x, z, 0.35); }, { kind: "strip", len: 1.2, r: 4.4, i: 0.5 });
    // a trolley of archive boxes and a kick stool, where the floor is free
    const t = floorSpot(B, occ, r, 1.0, 0.6, (r.x0 + r.x1) / 2, r.z0 + 0.6, 0.3);
    if (t) {
      box(B, t.x, B.fy + 0.08, t.z, 0.95, 0.04, 0.55, 0x3a6ea5);
      for (let s = -1; s <= 1; s += 2) for (let q = -1; q <= 1; q += 2) box(B, t.x + s * 0.4, B.fy, t.z + q * 0.2, 0.08, 0.08, 0.08, C.dark);
      box(B, t.x + 0.45, B.fy + 0.12, t.z, 0.03, 0.85, 0.5, 0x2f5a88);       // push handle
      for (let i = 0; i < 3; i++) box(B, t.x - 0.25 + (i % 2) * 0.4, B.fy + 0.12 + (i > 1 ? 0.3 : 0), t.z, 0.38, 0.3, 0.3, 0xe6dcc4);
    }
    const ks = floorSpot(B, occ, r, 0.45, 0.45, r.x1 - 0.8, r.z0 + 0.6, 0.2);
    if (ks) { box(B, ks.x, B.fy, ks.z, 0.42, 0.4, 0.42, C.charcoal); box(B, ks.x, B.fy + 0.4, ks.z, 0.36, 0.03, 0.36, C.rubber); }
    officeExtras(B, S, occ, { copier: false, cooler: false, plants: false });
  }

  // THE EMPTY FLOOR — shell and core, to let. The eager program already
  // rolled its variant (bare / renovation / moveout / afterhours, and the
  // dark storey); the same hashes are re-read here so the fit-out agrees.
  const EMPTY_KINDS = ["bare", "renovation", "moveout", "afterhours"];
  const EMPTY_CUM = [0.42, 0.66, 0.85, 1.01];
  function emptyRead(B) {
    const ox = B.ox, oz = B.oz, k = B.k;
    let kind = "bare";
    if (CBZ.CONFIG && CBZ.CONFIG.INTERIOR_EMPTY_VARIETY === false || !CBZ.hash01) kind = "bare";
    else { const v = CBZ.hash01(ox, oz, 0x0E11); for (let i = 0; i < EMPTY_CUM.length; i++) if (v < EMPTY_CUM[i]) { kind = EMPTY_KINDS[i]; break; } }
    const dark = kind !== "bare" && k > 0 && CBZ.hash01 && CBZ.hash01(ox + k * 13.7, oz - k * 7.1, 0x0E12) < 0.18;
    return { kind: kind, dark: !!dark };
  }
  // A vacant office still has a finished common entrance. The brushed
  // grille and inlaid stone border sit flat on the floor. Nothing consumes
  // the area behind them or creates a fictional reception job.
  function shellEntry(B, S) {
    officeShell(B, S, "terrazzo", 0xe6e3dd, { ceilMat: "plaster", module: 3.6, fixture: "can" });
    const d = B.info.door;
    if (!d || !(Math.abs(d.nx) + Math.abs(d.nz))) return;
    const F = Frame(d.x, d.z, -d.nz, d.nx, d.nx, d.nz);
    const y = B.fy, start = S.wt + .07;
    const footprint = F.rect(-1.55, start, 1.55, start + 2.6);
    if (footprint.x0 < S.x0 || footprint.x1 > S.x1 || footprint.z0 < S.z0 || footprint.z1 > S.z1) return;
    const face = { faces: 4 };
    if (!F.box(B, 0, start+1.3, y, 3.1, .002, 2.6, 0x53595d, face)) return;
    F.box(B, 0, start+1.3, y+.002, 2.95, .002, 2.45, C.stone, face);
    F.box(B, 0, start+1, y+.004, 2.35, .002, 1.7, C.steel, face);
    F.box(B, 0, start+1, y+.006, 2.29, .002, 1.64, C.rubber, face);
    for (let i = -7; i <= 7; i++) F.box(B, 0, start+1+i*.105, y+.008, 2.29, .002, .016, C.grey, face);
  }
  // Supply points are fitted to solid wall, never over the glass or
  // across the door. Reuse the occupancy map for the bathroom and core.
  function shellServices(B, S, occ) {
    const y = B.fy;
    const P = wallSpot(B, occ, S, .64, .18, { hang: [.92, B.ceil-y], front: .5, salt: 52 });
    if (P) {
      P.box(B, .32, .05, y+.92, .62, .86, .1, C.grey);
      P.box(B, .32, .105, y+.95, .56, .8, .012, C.steel);
      P.box(B, .53, .12, y+1.27, .035, .14, .018, C.charcoal);
      P.box(B, .32, .114, y+1.57, .12, .065, .006, C.yellow);
      for (const x of [.18, .25, .32]) P.box(B, x, .04, y+1.78, .028, B.ceil-y-1.8, .028, C.grey);
    }
    for (const side of ["x0", "x1", "z0", "z1"]) {
      const Q = wallSpot(B, occ, S, .25, .18, { sides: [side], hang: [.24, .38], front: .1, salt: 53 });
      if (!Q) continue;
      Q.box(B, .125, .012, y+.25, .21, .12, .024, C.white);
      for (const x of [.074, .176]) for (const a of [-1,1])
        Q.box(B, x+a*.013, .025, y+.304, .008, .026, .003, C.charcoal);
    }
  }
  function planEmpty(B) {
    if (!B.rect) return;
    const r = B.rect, S = shellFull(B), occ = baseOcc(B, S);
    if (B.info && B.info.shellEntry) { shellEntry(B, S); return; }
    const E = emptyRead(B);
    // the eager variant's props sit round this point: keep clear of it
    if (E.kind !== "bare") {
      const j = CBZ.hash01 ? CBZ.hash01(B.ox, B.oz, 0x0E14) : 0.5;
      const w = r.x1 - r.x0, mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2;
      const sx = mx + (j - 0.5) * Math.min(3.0, w * 0.25);
      occ.add({ x0: sx - 3.4, x1: sx + 3.4, z0: mz - 2.8, z1: mz + 2.8 });
      if (E.kind === "renovation") occ.add({ x0: mx - Math.min(w - 1.2, 6.0) / 2, x1: mx + Math.min(w - 1.2, 6.0) / 2, z0: r.z1 - 0.8, z1: r.z1 + 0.5 });
    }
    const rooms = restroomPair(B, occ, S, restroomOrder(B, S), E.dark) || [];
    floorPlane(B, { x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 }, "concrete", 0xd8d6d0);
    floorPlane(B, { x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 }, "concrete", 0xe6e5e1, 0, true);   // bare slab soffit
    // exposed battens on a 3.0 × 2.4 grid, about a quarter of them dead
    const W = S.x1 - S.x0, D = S.z1 - S.z0;
    const nx = Math.max(1, Math.round(W / 3.0)), nz = Math.max(1, Math.round(D / 2.4));
    for (let i = 0; i < nx; i++) for (let jn = 0; jn < nz; jn++) {
      const x = S.x0 + (i + 0.5) * W / nx, z = S.z0 + (jn + 0.5) * D / nz;
      if (inHole(B, x, z, 0.5) || inAny(rooms, x, z, 0.4)) continue;
      const dead = E.dark || B.h(x, z, 0xdead) < 0.26;
      if (dead) {
        box(B, x, B.ceil - 0.08, z, 1.2, 0.06, 0.14, 0xc9ccca);
        box(B, x, B.ceil - 0.1, z, 1.16, 0.02, 0.08, 0x9a9c98);
      } else if ((i + jn) & 1) {
        fixtureOnly(B, x, z, { kind: "strip", len: 1.2 });
      } else {
        B.light(x, z, { kind: "strip", len: 1.2, r: 6.5, i: 0.55 });
      }
    }
    // a duct run down the long axis, on hangers
    const lx = W >= D;
    const dc = lx ? (S.z0 + S.z1) / 2 + (B.h(8, 8, 0x4d) - 0.5) * D * 0.3 : (S.x0 + S.x1) / 2 + (B.h(8, 8, 0x4d) - 0.5) * W * 0.3;
    const a0 = lx ? S.x0 + 0.6 : S.z0 + 0.6, a1 = lx ? S.x1 - 0.6 : S.z1 - 0.6;
    if (a1 - a0 > 2) {
      const dy = B.ceil - 0.42;
      const duct = lx ? box(B, (a0 + a1) / 2, dy, dc, a1 - a0, 0.34, 0.5, 0xaeb3b6)
                      : box(B, dc, dy, (a0 + a1) / 2, 0.5, 0.34, a1 - a0, 0xaeb3b6);
      // The core may have rejected the run. Never leave its hangers suspended alone.
      for (let a = a0 + 0.8; duct && a < a1; a += 3.0) {
        if (lx) box(B, a, dy + 0.34, dc, 0.03, B.ceil - dy - 0.34, 0.54, 0x6a6f72);
        else box(B, dc, dy + 0.34, a, 0.54, B.ceil - dy - 0.34, 0.03, 0x6a6f72);
      }
    }
    if (B.b.office) shellServices(B, S, occ);
    // the contractor's kit on an untouched floor: tile stack, stepladder,
    // paint, a drop cloth — the floor is being readied for a tenant
    if (E.kind === "bare") {
      const sp = floorSpot(B, occ, r, 3.4, 2.2, r.x0 + (r.x1 - r.x0) * (0.25 + 0.5 * B.h(1, 3, 0x9)), r.z1 - 1.6, 0.5);
      if (sp) {
        const x = sp.x, z = sp.z;
        box(B, x, B.fy, z, 3.0, 0.006, 1.9, 0xe6e2d6);                                  // drop cloth
        box(B, x - 1.0, B.fy + 0.006, z - 0.4, 0.62, 0.2, 0.62, 0xe9e9e6, { mat: "ceiling" });   // tile stack
        box(B, x - 0.98, B.fy + 0.206, z - 0.38, 0.62, 0.016, 0.62, 0xefefec);
        stepladder(B, x + 0.2, z + 0.1, true);
        for (let i = 0; i < 3; i++) {
          const px = x + 0.9 + (i % 2) * 0.36, pz = z - 0.5 + i * 0.38;
          box(B, px, B.fy + 0.006, pz, 0.3, 0.36, 0.3, i === 1 ? 0xd9d4c4 : 0xf0efe8);
          box(B, px, B.fy + 0.366, pz, 0.31, 0.02, 0.31, 0x8a8f94);
        }
        box(B, x + 0.9, B.fy + 0.006, z + 0.7, 0.42, 0.05, 0.3, 0x5a5f64);             // roller tray
        box(B, x + 0.9, B.fy + 0.056, z + 0.66, 0.3, 0.012, 0.18, 0xece9df);
      }
    }
    officeExtras(B, S, occ, { copier: false, cooler: false, plants: false });
  }

  /* ========================================================================
     SHOPS — one planner, the trade picks the set.
     ======================================================================== */
  const FLOOR = {
    food: ["checker", 0xf6f0e4], bar: ["wood", 0x7a5a48], casino: ["carpet", 0xb04848],
    clothing: ["wood", 0xffffff], eyewear: ["wood", 0xf0e8de], shoes: ["wood", 0xc8a478], jewelry: ["wood", 0xa88a78],
    hospital: ["tile", 0xffffff], gym: ["vinyl", 0x4a4d52], guns: ["concrete", 0xd4cfc4],
    drugs: ["concrete", 0xa89f90], barber: ["checker", 0xffffff], bank: ["terrazzo", 0xffffff],
    cityhall: ["terrazzo", 0xffffff], courthouse: ["terrazzo", 0xf0ece4], federal: ["terrazzo", 0xe8e8ea],
    cityannex: ["terrazzo", 0xffffff], postoffice: ["vinyl", 0xe6ebf0], dmv: ["vinyl", 0xe2e6dc],
    library: ["carpet", 0x9ab09a], realtor: ["wood", 0xffffff], firestation: ["concrete", 0xc8c2b8],
    electronics: ["vinyl", 0xf4f4f4], pharmacy: ["vinyl", 0xf2f4f2], hardware: ["concrete", 0xe0dace], security: ["vinyl", 0xccd0d6],
    pawn: ["vinyl", 0xd8ccb8], gas: ["vinyl", 0xffffff], raceway: ["vinyl", 0xd8dce6],
    carlot: ["terrazzo", 0xb6babd],
  };
  // trades whose counter a flagship file dresses (never touched here)
  const FLAG_COUNTER = { guns: 1, jewelry: 1, pawn: 1, bank: 1, casino: 1, realtor: 1, carlot: 1, chop: 1, clothing: 1, raceway: 1 };
  // no floor from us: the garage lays its own sealed slab (city/modshop.js).
  // (The car dealer's showroom was here too and stood its cars on the bare
  // foundation slab under a raw concrete soffit: it takes large tile and a
  // ceiling now, its pads standing 3 cm proud of the tile.)
  const NO_FLOOR = { chop: 1 };
  // trades with nothing on the shelf worth a camera
  const NO_CAMERA = { drugs: 1, food: 1, bar: 1, barber: 1, gym: 1, firestation: 1, chop: 1 };
  // the small ceiling dome a shop hangs over its till: a white base, smoked glass drawing in under it
  function domeCam(B, x, z) {
    const y = B.ceil;
    box(B, x, y - 0.036, z, 0.116, 0.036, 0.116, 0xe6e7e4, { shape: "cyl", seg: 18, faces: 8 });
    box(B, x, y - 0.058, z, 0.088, 0.022, 0.088, 0x15181b, { shape: "cyl", seg: 14, faces: 0, taper: 0.9 });
    box(B, x, y - 0.074, z, 0.0792, 0.016, 0.0792, 0x15181b, { shape: "cyl", seg: 14, faces: 0, taper: 0.7 });
    box(B, x, y - 0.081, z, 0.0554, 0.007, 0.0554, 0x15181b, { shape: "cyl", seg: 14, faces: 8, taper: 0.4 });
  }
  // (the trap house gets a real ceiling: an old storefront's drop ceiling, stained, its
  //  bare bulbs hanging from it; it used to show the raw slab over a concrete floor)
  const NO_CEILING = { chop: 1, firestation: 1, gym: 1 };   // (a garage shows its deck; it wore an office's ceiling tile)
  // trades that get a stockroom when the room is not already back-walled
  // the trades with a TV on over the counter (planShop)
  const TV_KINDS = { food: 1, bar: 1, barber: 1, gym: 1, hospital: 1, gas: 1, pawn: 1, security: 1, drugs: 1, store: 1, liquor: 1 };
  // (a chalkboard, a wall of bread or a clock hangs where the set would)
  const NO_TV = { cafe: 1, bistro: 1, gelato: 1, bakery: 1, butcher: 1, fishmonger: 1, books: 1, noodle: 1, produce: 1, grocer: 1, camera: 1, cocktail: 1, bail: 1, blasting: 1, outfitter: 1 };
  // (no candy bars by the bondsman's papers, or beside the powder)
  const NO_SWEETS = { bail: 1, blasting: 1, sheriff: 1, hospital: 1, optician: 1, eyewear: 1, shoes: 1 };
  const PASS = { diner: 1, grill: 1, chowder: 1, tavern: 1, taqueria: 1 };          // a hot kitchen's pass shelf on its counter
  const STOCK_KINDS = { store: 1, gas: 1, electronics: 1, pharmacy: 1, hardware: 1, security: 1, gym: 1, drugs: 1,
    hospital: 1, barber: 1, eyewear: 1, shoes: 1, paintball: 1 };
  // the trades that keep buildings.js's back-of-house partition (and so get no
  // stockroom here): the bank and the civic halls
  const BACK_OF_HOUSE = { bank: 1, cityhall: 1, courthouse: 1, federal: 1, cityannex: 1, postoffice: 1, dmv: 1, library: 1 };
  const CLAD = {
    food: [0xb8bcc0, 0xc23a36, 0xd8d8d4], hospital: [0xf2f3f4, 0x5b8bd0, 0xe8ecef], gas: [0xd8dadc, 0xe24b4b, 0x9aa0a6],
    electronics: [0xf2f3f4, 0x39d0c0, 0x2a2d31], pharmacy: [0xf4f6f4, 0x2f8a5a, 0x2a2d31], hardware: [0xc8a878, 0xffd166, 0x8a7a5a], bar: [0x3a2618, 0xc9a54a, 0x2a1a10],
    drugs: [0x5a5048, 0x4caf6e, 0x4a4038], gym: [0x2e3238, 0x66d9c0, 0x3a3f46], barber: [0xf0ece4, 0x6bb6ff, 0xd8d0c4],
    security: [0x49566b, 0x49a0c0, 0x5a6270],
  };

  // The colour of the threshold binding carries into the upholstery.
  function entranceRunner(B, F, accent, centre) {
    F = centre ? F.at(centre,0) : F;
    const y = B.fy, trim = 0x393635;
    F.box(B, 0, 1.32, y, 1.94, 0.012, 1.27, trim);
    F.box(B, 0, 1.32, y + 0.012, 1.82, 0.008, 1.15, 0x4a4847, { mat: "carpet" });
    for (const s of [-1,1]) {
      F.box(B, 0, 1.32 + s * 0.59, y + 0.012, 1.82, 0.008, 0.03, accent);
      F.box(B, s * 0.925, 1.32, y + 0.012, 0.03, 0.008, 1.21, accent);
    }
  }
  const SEATED_RETAIL = { store: 1, hardware: 1, eyewear: 1, shoes: 1, electronics: 1, transit: 1,
    gas: 1, security: 1, pharmacy: 1, pawn: 1, postoffice: 1, dmv: 1 };
  function waitingNook(B, F, occ, wt, Ti, fabric) {
    // Reserve a clear 1.2 m approach in front of both seats. A narrow
    // storefront can take a single chair, or leave the bay clear.
    for (const count of [2, 1]) for (const s of [1, -1]) {
      const span = count * 1.04 + 0.12;
      for (let near = 2.05; near + span < Ti - 0.6; near += 0.5) {
        const r = F.rect(s * near, wt + 0.14, s * (near + span), wt + 2.32);
        if (!rectFree(B, occ, r, 0.09)) continue;
        occ.add(r);
        for (let i = 0; i < count; i++) {
          const u = s * (near + 0.58 + i * 1.04), v = wt + 0.65;
          B.furn("armchair", F.x(u,v), F.z(u,v), F.yaw(0,1), { len: 0.91, tone: { cloth: fabric } });
        }
        return;
      }
    }
  }

  // These groups live with the streamed shop floor, including their seat
  // anchors and solids. Reserve the approach as well as the furniture.
  // THE VELVET CLUB'S LOUNGE GROUPS, up both sides of the floor. The middle is the dancers', the outside three metres the DJ's,
  // the speakers' and the booths' (city/club.js).
  function clubGroups(B, F, occ, Ti, Bi) {
    const y = B.fy, tone = { cloth: 0x772639, wood: 0x43282a }; let posted = 0;
    const take = function (u, v, w, d) { if (Math.abs(u) + w / 2 > Ti - 0.5 || v - d / 2 < 2.6 || v + d / 2 > Bi - 3.6) return false; const r = F.rect(u - w / 2, v - d / 2, u + w / 2, v + d / 2); if (!rectFree(B, occ, r, 0.12)) return false; occ.add(r); return true; };
    const put = function (name, u, v, facing, o) { return B.furn(name, F.x(u, v), F.z(u, v), F.yaw(0, facing), o); };
    const guest = function (piece) {
      const st = piece && piece.seats && piece.seats[0]; if (!st || !st.rec || !B.person || posted >= 2) return;
      const when = function () { const h = CBZ.cityHour ? CBZ.cityHour() : 12; return h >= 20 || h < 3; };
      if (B.person({ x: st.x - B.ox, z: st.z - B.oz, face: st.face, seat: st.rec, job: "patron", when: when, opts: { aggr: 0.08 } })) posted++;
    };
    const u0 = Math.min(Ti - 5, Math.max(6.2, Ti * 0.54)); if (u0 < 6) return;
    for (const side of [-1, 1]) for (const ratio of [0.23, 0.5, 0.755]) {
      const u = side * u0, v = Math.max(5.25, Bi * ratio), a = ratio < 0.4 ? -1 : 1; if (!take(u, v, 4.7, 4.9)) continue;
      F.box(B, u, v, y, 4.1, 0.012, 4.22, 0xc79c67, { mat: "carpet", faces: 4 }); F.box(B, u, v, y + 0.012, 3.94, 0.005, 4.05, 0x4d2532, { mat: "carpet", faces: 4 });
      const couch = put("sofa", u, v + a * 1.42, -a, { len: 2.45, tone: tone }); if (ratio === 0.5) guest(couch);
      if (ratio !== 0.5) put("sofa", u, v - a * 1.42, a, { len: 2.45, tone: tone }); else for (const s of [-1, 1]) put("armchair", u + s * 0.74, v - a * 1.42, a, { tone: tone });
      put("coffee", u, v, 1, { len: 1.6, deep: 0.54, tone: tone }); plant(B, F.x(u + side * 1.72, v), F.z(u + side * 1.72, v), 0.92);
      const q = { shape: "cyl", seg: 10 }; F.box(B, u + 0.63, v, y + 0.4, 0.09, 0.2, 0.09, 0x1f3a2c, q); F.box(B, u + 0.63, v, y + 0.6, 0.035, 0.12, 0.035, 0x1f3a2c, q); F.box(B, u + 0.63, v, y + 0.45, 0.092, 0.08, 0.092, C.paper, q);
      for (const k of [-0.62, -0.5, 0.42]) { F.box(B, u + k, v + 0.05, y + 0.4, 0.075, 0.1, 0.075, 0xdcecf2, { glass: true, shape: "cyl", seg: 9 }); F.box(B, u + k, v + 0.05, y + 0.402, 0.064, 0.035, 0.064, 0xb87a2a, q); }
      B.light(F.x(u, v), F.z(u, v), { kind: "pendant", drop: pendantDrop(B, 2.3), r: 3.3, i: 0.34, color: 0xffb16a, shade: 0x4a2027 });
    }
  }

  /* THE WALLS OF A SHOP: the shell lined in the trade's finish round its windows and doors, the partitions of its back
     rooms faced to match where they look on the floor, and those rooms' own shell walls plain painted. */
  /* THE PARTITIONS SOMEBODY ELSE STOOD, as B.runs records, and the rooms they shut off: a planned shop's (city/gunstore.js
     CBZ.shopRoomPlan; city/shopplans.js and gunstore.js draw them) a bank's (city/bank.js CBZ.bankPlan) and a casino's. The public room's walls,
     ceiling and lamps then stop where the public room does.
       main   the public room;  rooms  the others, none overlapping: look "back" | "shop" | null (its own file finished the walls) */
  function builtRooms(B, F, kind, wt, Ti, Bi) {
    const b = B.b, runs = [], rooms = [], alongX = Math.abs(F.ax) > 0.5, top = B.y0 + 99;
    const runU = function (v, u0, u1, t, gaps) { const p = alongX ? F.x(u0, v) : F.z(u0, v), q = alongX ? F.x(u1, v) : F.z(u1, v); runs.push({ axis: alongX ? "x" : "z", at: alongX ? F.z(0, v) : F.x(0, v), t: t, lo: Math.min(p, q), hi: Math.max(p, q), top: top, gaps: (gaps || []).map(function (g) { return { c: alongX ? F.x(g.c, v) : F.z(g.c, v), w: g.w, h: g.h }; }) }); };
    const runV = function (u, v0, v1, t, gaps) { const p = alongX ? F.z(u, v0) : F.x(u, v0), q = alongX ? F.z(u, v1) : F.x(u, v1); runs.push({ axis: alongX ? "z" : "x", at: alongX ? F.x(u, 0) : F.z(u, 0), t: t, lo: Math.min(p, q), hi: Math.max(p, q), top: top, gaps: (gaps || []).map(function (g) { return { c: alongX ? F.z(u, g.c) : F.x(u, g.c), w: g.w, h: g.h }; }) }); };
    const room = function (u0, v0, u1, v1, look) { if (Math.abs(u1 - u0) > 0.4 && v1 - v0 > 0.4) rooms.push(Object.assign(F.rect(u0, v0, u1, v1), { look: look })); };
    const P = b.shopPlan && b.shopPlan.kind === kind && b.shopPlan.SD ? b.shopPlan : null;
    if (P) {
      const t = P.T, u0 = P.ua - (P.wallA ? t : 0), u1 = P.ub + (P.wallB ? t : 0), door = function (d) { return d ? [{ c: d.v, w: d.w, h: 2.1 }] : null; };
      room(P.ua, P.SD + t, P.ub, P.SD + t + P.BD, kind === "jewelry" ? null : "back");                        // (a jeweller's strongroom is plate: shopplans.js)
      if (P.wallA) room(-Ti, wt, P.ua - t, Bi, "back"); if (P.wallB) room(P.ub + t, wt, Ti, Bi, "back"); if (P.backWall) room(u0, P.vEnd, u1, Bi, "back");
      runU(P.SD + t / 2, u0, u1, t, [{ c: P.gateU, w: P.gateW, h: 2.12 }]); if (P.backWall) runU(P.SD + t + P.BD + t / 2, u0, u1, t);
      if (P.wallA) runV(P.ua - t / 2, wt, P.vEnd, t, door(P.staffDoorA)); if (P.wallB) runV(P.ub + t / 2, wt, P.vEnd, t, door(P.staffDoor));
      return { runs: runs, rooms: rooms, main: F.rect(P.ua, wt, P.ub, P.SD) };
    }
    const C = kind === "casino" && CBZ.casinoBoh ? CBZ.casinoBoh(b.group) : null;
    if (C) {                                                                                               // (city/casino.js: the count room behind its partition)
      const g = C.tx * F.ax + C.tz * F.az < 0 ? -1 : 1, v = C.bohDep + (alongX ? b.d : b.w) / 2, ua = Math.min(g * C.bohL0, g * C.bohL1), ub = Math.max(g * C.bohL0, g * C.bohL1), h = C.pt / 2;
      runU(v, ua, ub, C.pt, [{ c: g * C.staffDoorLat, w: C.doorW, h: C.doorH }]); room(ua, v + h, ub, Bi, "back"); room(-Ti, v + h, ua, Bi, "shop"); room(ub, v + h, Ti, Bi, "shop");
      return { runs: runs, rooms: rooms, main: F.rect(-Ti, wt, Ti, v - h) };
    }
    const Q = kind === "bank" && CBZ.bankPlan ? CBZ.bankPlan(b) : null;
    if (Q && (Q.full || Q.mid)) {
      const t = 0.2, L = Q.L, hT = Q.hT, W = function (g) { return { c: L((g.u0 + g.u1) / 2), w: g.u1 - g.u0, h: 9 }; }, D = function (c) { return { c: c, w: 1.0, h: 2.15 }; }, back = Q.D - Q.wt;
      const line = [D(L(Q.staffDoorU)), W({ u0: Q.lineU0, u1: Q.lineU1 })]; if (Q.fx) line.push(W(Q.fx));
      runU(Q.cD, -hT, hT, t, line);
      if (Q.mid) { room(L(-hT), Q.cD + t / 2, L(Q.uL - t / 2), Bi, null); room(L(Q.uL + t / 2), Q.cD + t / 2, L(hT), Bi, "back"); runV(L(Q.uL), Q.cD + t / 2, Q.pD, t, [D(Q.lobbyDoor.d)]); }
      else {
        const ld = Q.lobbyDoor, md = D(L(Q.mgrDoorU));
        room(L(-hT), Q.w2 + t / 2, L(Q.u4 - t / 2), Bi, "shop"); room(L(Q.u4 + t / 2), Q.w2 + t / 2, L(Q.u3 - t / 2), Bi, null); room(-hT, Q.cD + t / 2, hT, Q.w2 - t / 2, "back"); room(L(Q.u3 + t / 2), Q.w2 - t / 2, L(hT), Bi, "back");
        runU(Q.w2, L(-hT), L(Q.u3 + t / 2), t, ld.on === "front" ? [md, D(L(ld.u))] : [md]); runV(L(Q.u3), Q.w2 - t / 2, back, t, ld.on === "side" ? [D(ld.d)] : null); runV(L(Q.u4), Q.lobby0, Q.pD, t);
      }
      return { runs: runs, rooms: rooms, main: F.rect(-hT, wt, hT, Q.cD - t / 2) };
    }
    return null;
  }

  /* THE WALLS. The shell's plaster from inside, and both faces of every partition: the shop's finish on whatever faces the shop, the
     back rooms' plain paint on whatever faces them. */
  function shopFinishes(B, S, LK, rooms) {
    if (!B.lining) return;
    const RM = CBZ.fitoutRooms, W = LK.wall, PLAIN = { tint: 0xdedace, skirt: 0x6a665e }, BACK = RM && RM.look("backroom") ? RM.look("backroom").wall : PLAIN;
    const wallOf = function (r) { return !r ? W : r.look === undefined ? PLAIN : r.look === "shop" ? W : r.look === "back" ? BACK : null; };
    const at = function (x, z) { for (const r of rooms) if (inRect(r, x, z, r.look === undefined ? -T - 0.02 : 0)) return r; return null; };
    B.lining(Object.assign({ skip: rooms.map(function (r) { return grow(r, 0.02); }) }, W));
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i], fin = wallOf(r); if (!fin) continue;
      for (const f of [["0", S.z0, "z0", "x"], ["1", S.z1, "z1", "x"], ["2", S.x0, "x0", "z"], ["3", S.x1, "x1", "z"]]) {
        if (Math.abs(r[f[2]] - f[1]) > 0.15) continue;
        const skip = f[3] === "x" ? [{ x0: -999, x1: r.x0 - 0.001, z0: -999, z1: 999 }, { x0: r.x1 + 0.001, x1: 999, z0: -999, z1: 999 }] : [{ z0: -999, z1: r.z0 - 0.001, x0: -999, x1: 999 }, { z0: r.z1 + 0.001, z1: 999, x0: -999, x1: 999 }];
        B.lining(Object.assign({ sides: f[0], skip: skip }, fin));
      }
      B.lining.core(Object.assign({ only: r }, fin));
    }
    // a partition's face belongs to the room a point just off it stands in
    for (const q of B.runs) for (const side of [1, -1]) {
      const c = q.at + side * (q.t / 2 + 0.2), pts = [q.lo, q.hi];
      if (q.axis === "x" ? (c < S.z0 || c > S.z1) : (c < S.x0 || c > S.x1)) continue;
      for (const r of rooms) for (const e of q.axis === "x" ? [r.x0, r.x1] : [r.z0, r.z1]) for (const k of [e, e - T, e + T]) if (k > q.lo + 0.02 && k < q.hi - 0.02) pts.push(k);
      pts.sort(function (a, d) { return a - d; });
      let from = null, cur = null;
      for (let i = 0; i + 1 < pts.length; i++) {
        const m = (pts[i] + pts[i + 1]) / 2, r = q.axis === "x" ? at(m, c) : at(c, m), fin = r && r.look === undefined ? null : wallOf(r);      // (a stockroom's partition was painted when it was stood)
        if (fin !== cur) { if (cur) B.lining.run(q, side, from, pts[i], cur); from = pts[i]; cur = fin; }
      }
      if (cur) B.lining.run(q, side, from, q.hi, cur);
    }
  }

  function planShop(B) {
    const b = B.b, I = B.info || {}, kind = I.kind || "store";
    const S = shellFull(B);
    const RM = CBZ.fitoutRooms || null, form = RM ? RM.formOf(B.lot, kind, I.name || b.name) : kind;
    const LK = RM ? RM.look(form, B.h(5, 5, 0x100c)) : null;
    const door = I.door || b.localDoor;
    if (LK && LK.wall && LK.wall.casing != null) B.leafCol = LK.wall.casing;                     // (its inner doors in its own timber)
    const wt = S.wt;
    if (!door || door.nx == null) {                         // no frame: the finishes only
      const f = FLOOR[kind] || ["vinyl", 0xffffff];
      if (!NO_FLOOR[kind]) floorPlane(B, { x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 }, f[0], f[1]);
      troffers(B, { x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 }, 3.0, null, { r: 5.4, i: 0.5 });
      return;
    }
    const inx = door.nx, inz = door.nz, tx = -inz, tz = inx;
    const along = Math.abs(inx) > 0.5;
    const halfIn = (along ? b.w : b.d) / 2, halfTan = (along ? b.d : b.w) / 2;
    // the eager dresser's own frame: u = lat (tangent), v = inDepth from the door face
    const F = Frame(-inx * halfIn, -inz * halfIn, tx, tz, inx, inz);
    const ept = function (inD, lat, pad) {
      const x = F.x(lat, inD), z = F.z(lat, inD);
      return (!b.clearFloorPoint || b.clearFloorPoint(x, z, pad == null ? 0.7 : pad)) ? { x: x, z: z } : null;
    };
    const Bi = 2 * halfIn - wt;                             // inner back face
    const Ti = halfTan - wt;                                // inner side faces at lat ±Ti
    // (buildings.js keeps its back-of-house partition for the bank and the civic
    // halls only; every other trade gets a stockroom BESIDE the counter, below)
    const backWalled = !!BACK_OF_HOUSE[kind] && (2 * halfTan) >= 8 && (2 * halfIn) >= 13;
    // a shell planned as rooms (b.shopPlan: city/gunstore.js CBZ.shopRoomPlan) has its back room
    const planned = !!(b.shopPlan && b.shopPlan.kind === kind);
    const occ = baseOcc(B, S);
    const y = B.fy;
    const latOf = function (x, z) { return x * tx + z * tz; };
    const inOf = function (x, z) { return x * inx + z * inz + halfIn; };

    // ---- the counter ----
    const K = I.counter || null;
    let cIn = 0, cLat = 0, hIn = 0, hLat = 0, cTop = 1.2;
    if (K) {
      cIn = inOf(K.x, K.z); cLat = latOf(K.x, K.z);
      hIn = (along ? K.w : K.d) / 2; hLat = (along ? K.d : K.w) / 2;
      occ.add({ x0: K.x - K.w / 2 - 0.3, x1: K.x + K.w / 2 + 0.3, z0: K.z - K.d / 2 - 0.3, z1: K.z + K.d / 2 + 0.3 });
      // the clerk's side of the counter, down to the back wall: staff only
      occ.add(F.rect(cLat - hLat - 0.2, cIn - hIn, cLat + hLat + 0.2, Bi + 0.1));
      // …and the customer's queue in front of it
      occ.add(F.rect(cLat - hLat, cIn - hIn - 1.4, cLat + hLat, cIn - hIn));
    }
    const vendor = K ? { x: K.x + inx * 1.2, z: K.z + inz * 1.2 } : null;

    // ---- storegoods.js's sales floor: wall bays, gondolas, cooler, coffee ----
    // It publishes the footprints it stood (building-local); they go straight
    // into the ledger, with an aisle's worth in front of the wall pieces, so
    // nothing below lands in a gondola. (This used to RE-DERIVE storegoods'
    // old layout formula here, a second copy of it that drifted.)
    const sgSpans = [];
    const SGR = (CBZ.storeGoodsRects && CBZ.storeGoodsRects(b)) || [];
    for (let i = 0; i < SGR.length; i++) {
      const r = SGR[i];
      occ.add(grow(r, r.wall ? 0.35 : 0.2));
      if (r.wall) sgSpans.push([r.d0, r.d1]);
    }
    const inSg = function (d0, d1) { for (let i = 0; i < sgSpans.length; i++) if (d1 > sgSpans[i][0] && d0 < sgSpans[i][1]) return true; return false; };

    // ---- the eager trade pieces that DID land (same gates, same points) ----
    const eagerAt = function (inD, lat, pad, rad) {
      const p = ept(inD, lat, pad);
      if (p) occ.add({ x0: p.x - rad, x1: p.x + rad, z0: p.z - rad, z1: p.z + rad });
      return p;
    };
    const hi2 = 2 * halfIn;
    if (kind === "drugs") { eagerAt(hi2 - 4.0, halfTan - 1.7, 0.9, 1.4); eagerAt(hi2 - 6.0, halfTan - 2.4, 0.9, 0.8); }
    // (hardware/gas/electronics/security/generic eager floor pieces are gone:
    //  their sales floors are storegoods.js's, already in the ledger above)
    // (the diner's four eager booth tables are gone: fitout_trades.js lays
    //  out its whole dining room below)

    // ---- THE STOCKROOM: a back corner beside the counter ----
    const extraRooms = [];
    // (a shell with a back door keeps that corner for it: city/shopplans.js rear)
    const rear = b.backDoor && b.backDoor.room, stocked = STOCK_KINDS[kind] || (RM && RM.retail(form));
    if (rear && stocked && !planned && K) {
      const lo = Math.min(rear.s * rear.li, rear.s * Ti), hiL = Math.max(rear.s * rear.li, rear.s * Ti);
      buildStockroom(B, F, rear.s, rear.s * rear.li, Ti, Bi, rear.deep, cIn, hIn, extraRooms, latOf(b.backDoor.x, b.backDoor.z));
      occ.add(F.rect(lo - 0.1, Bi - rear.deep - T - 0.8, hiL + 0.1, Bi));
    } else if (stocked && !backWalled && !planned && K) {
      const SRd = 2.2 + 0.8 * B.h(3, 7, 0x5c);
      const pref = kind === "drugs" || kind === "gym" ? [-1, 1] : kind === "hospital" ? [1, -1]
        : (B.h(2, 2, 0x5d) < 0.5 ? [-1, 1] : [1, -1]);
      for (let pi = 0; pi < pref.length; pi++) {
        const s = pref[pi];
        const Li = cLat + s * (hLat + 0.92 + T);           // inner (door) wall line: 0.92 of floor between the counter's end and the wall's face (0.78 let nobody behind the counter)
        const width = s > 0 ? Ti - Li : Li + Ti;
        if (width < 2.0) continue;
        if (Bi - SRd < cIn - hIn - 0.2) continue;          // would run in front of the counter
        const lo = Math.min(Li, s * Ti), hiL = Math.max(Li, s * Ti);
        const R = F.rect(lo, Bi - SRd - T, hiL, Bi);
        const RC = F.rect(lo - 0.1, Bi - SRd - T - 0.8, hiL + 0.1, Bi);
        // the stockroom may not swallow anything already standing there
        let blocked = false;
        for (let i = 0; i < occ.list.length && !blocked; i++) {
          const o = occ.list[i];
          if (!overlap(RC, o)) continue;
          // the counter's own staff band is the room we open onto, not a clash
          const staff = F.rect(cLat - hLat - 0.2, cIn - hIn, cLat + hLat + 0.2, Bi + 0.1);
          if (Math.abs(o.x0 - staff.x0) < 1e-6 && Math.abs(o.z0 - staff.z0) < 1e-6) continue;
          blocked = true;
        }
        if (blocked || !rectFree(B, null, R, 0.04)) continue;
        if (vendor && inRect(grow(R, 0.4), vendor.x, vendor.z, 0)) continue;
        buildStockroom(B, F, s, Li, Ti, Bi, SRd, cIn, hIn, extraRooms);
        occ.add(RC);
        break;
      }
    }

    // ---- THE RESTROOMS a place you sit in for an hour has (a diner, a gym,
    // a bar): a pair against a side wall at its back end, else the back wall.
    // (Before 2026-12-05 none of them had a toilet anywhere.) ----
    const townBar = kind === "bar" && !!I.town;
    if ((kind === "food" || kind === "gym" || townBar) && !backWalled && !(RM && RM.retail(form))) {
      const wc = sideRestrooms(B, occ, S, inx, inz);
      if (wc) for (let i = 0; i < wc.length; i++) extraRooms.push(wc[i]);
    }

    // ---- floor, ceiling, light ----
    let parts = null;
    const f = (LK && LK.floor) || FLOOR[kind] || ["vinyl", 0xffffff];
    const SR = { x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 };
    if (!NO_FLOOR[kind]) floorPlane(B, SR, f[0], f[1]);
    if (LK) {
      const BR = builtRooms(B, F, kind, wt, Ti, Bi), zones = BR ? BR.rooms : []; if (BR) for (const q of BR.runs) B.runs.push(q);
      // a trade whose room is parted by walls of its own (the ward's bays) puts them up before the walls are finished
      parts = !planned && RM.parts(form) ? RM.parts(form)(B, F, { wt: wt, Ti: Ti, Bi: Bi, K: K ? { cIn: cIn, cLat: cLat, hIn: hIn, hLat: hLat } : null, free: function (R) { return rectFree(B, occ, R, 0.04) && !inAnyRect(extraRooms, R); }, take: function (R) { occ.add(R); } }) : null;
      shopFinishes(B, S, LK, zones.concat(extraRooms));
      B.lampsLater = [];
      RM.ceiling(B, BR ? BR.main : SR, LK, extraRooms, false);
      for (const z of zones) RM.ceiling(B, z, z.look === "shop" ? LK : RM.look("backroom"), extraRooms, false);
    }
    else if (!NO_CEILING[kind]) floorPlane(B, SR, "ceiling", kind === "drugs" ? 0xc4bca9 : 0xffffff, 0, true);   // nicotine-yellowed in the trap house
    const pend = [];
    if (K && (kind === "bar" || kind === "casino")) {
      // warm pendants over the counter; the eager neon owns the rest of the mood
      if (K) {
        const drop = pendantDrop(B, 2.25);
        for (let i = -1; i <= 1; i++) {
          const la = cLat + i * Math.min(1.2, hLat * 0.6);
          B.light(F.x(la, cIn), F.z(la, cIn), { kind: "pendant", drop: drop, r: 3.6, i: 0.55, color: 0xffc98a, shade: LK && LK.seat ? LK.seat.shade : 0x6a2a1a });
          pend.push(1);
        }
      }
    }
    if (LK) { /* (its fittings came with its ceiling) */ }
    else if (kind === "bar" || kind === "casino") {
      troffers(B, SR, 4.2, function (x, z) { return inAny(extraRooms, x, z, 0.3); }, { kind: "dome", r: 4.5, i: 0.28, color: 0xffd9b0 });
    } else if (kind === "drugs") {
      troffers(B, SR, 3.6, function (x, z) { return inAny(extraRooms, x, z, 0.3); }, { kind: "bulb", r: 4.2, i: 0.45, color: 0xffe0a0, drop: 0.5 });
    } else if (kind === "gym" || kind === "firestation") {
      troffers(B, SR, 3.0, function (x, z) { return inAny(extraRooms, x, z, 0.3); }, { kind: "strip", len: 1.5, r: 5.0, i: 0.55 });
    } else if (!NO_FLOOR[kind]) {
      troffers(B, SR, kind === "food" ? 2.4 : 3.0, function (x, z) { return inAny(extraRooms, x, z, 0.3); }, { r: 5.0, i: 0.5 });
    }

    // entrance mat (the eager one sits in the aisle its own gate refuses)
    const accent = (CLAD[kind] || [0, 0xb49863])[1];
    entranceRunner(B, F, accent, latOf(door.x,door.z));

    // ---- the counter, dressed (flagship trades keep theirs) ----
    // (a town's hatter, powderman or bondsman has no flagship file: his counter is ours)
    let regAt = null;
    const flagged = FLAG_COUNTER[kind] && !(I.town && !planned && RM && RM.room(form));
    if (K && !flagged) {
      if (!LK || !RM.counter(B, F, { cIn: cIn, cLat: cLat, hIn: hIn, hLat: hLat }, LK, cTop)) {
        const clad = CLAD[kind] || [0xd9d4c8, 0x6a7078, 0xe8e4dc];
        box(B, K.x, y, K.z, K.w + 0.04, cTop - y, K.d + 0.04, clad[0]);                 // cladding
        box(B, K.x, cTop, K.z, K.w + 0.1, 0.04, K.d + 0.1, clad[2]);                    // worktop
      }
      // the till the eager dresser stood on the counter is the register
      const rp = ept(hi2 - 2.8, -0.7, 0.4) || ept(hi2 - 2.8, 0, 0.4);
      const regLat = rp ? latOf(rp.x, rp.z) : cLat;
      const regIn = rp ? inOf(rp.x, rp.z) : cIn;
      // the till is robbed through the counter (interact.js), not as a second container
      void regIn; regAt = regLat;
      const top = cTop + 0.04;
      // card reader on the customer edge beside the till
      const crLat = Math.max(cLat - hLat + 0.15, Math.min(cLat + hLat - 0.15, regLat + 0.42));
      F.box(B, crLat, cIn - hIn + 0.14, top, 0.05, 0.08, 0.05, C.dark);
      F.box(B, crLat, cIn - hIn + 0.14, top + 0.08, 0.09, 0.05, 0.15, 0x2a2d31);
      F.box(B, crLat, cIn - hIn + 0.1, top + 0.13, 0.06, 0.004, 0.05, 0x7fd6ff, { glow: true });
      // impulse rack at the far end of the counter from the till
      const irSide = regLat <= cLat ? 1 : -1;
      const irLat = cLat + irSide * (hLat - 0.26);
      // THE IMPULSE RACK: a wire counter stand of three stepped trays, each
      // holding three columns of candy bars lying flat, front to back, the size
      // candy bars are (13 x 3.5 x 1.4 cm). It was three rows of 10 cm painted
      // cubes. Not on a food counter: the hot food warmer stands at that end.
      if (hLat > 0.7 && Math.abs(irLat - regLat) > 0.5 && kind !== "food" && !NO_SWEETS[form]) {
        const IV = cIn - hIn + 0.16;
        const WIRE = 0x3a3d42;
        for (let s = -1; s <= 1; s += 2) {
          F.box(B, irLat + s * 0.2, IV, top, 0.012, 0.46, 0.012, WIRE);                    // upright
          F.box(B, irLat + s * 0.2, IV + 0.1, top, 0.012, 0.3, 0.012, WIRE);
        }
        const cols = [0x8c1f2a, 0xd9a21e, 0x2e6b3a, 0x2a4f8f, 0x5a2d6e, 0xc4541f, 0x3b2a22, 0xb8322a, 0x1f6f5c];
        for (let r2 = 0; r2 < 3; r2++) {
          const ty = top + 0.04 + r2 * 0.14, tv = IV - 0.04 + r2 * 0.045;            // stepped back as it rises
          F.box(B, irLat, tv, ty, 0.4, 0.008, 0.2, WIRE);                               // tray
          F.box(B, irLat, tv - 0.1, ty, 0.4, 0.03, 0.008, WIRE);                        // front lip
          for (let i = 0; i < 3; i++) {
            const c = cols[(r2 * 3 + i) % cols.length], la = irLat - 0.13 + i * 0.13;
            for (let k = 0; k < 5; k++) F.box(B, la, tv - 0.075 + k * 0.037, ty + 0.008 + (k & 1) * 0.001, 0.12, 0.014, 0.034, c);
          }
        }
      }
      if (kind === "food" && PASS[form] && CBZ.fitoutTrades) CBZ.fitoutTrades.dinerPass(B, F, { cIn: cIn, cLat: cLat, hIn: hIn, hLat: hLat }, top);
      if (kind === "food" && !(RM && RM.retail(form))) {                               // tip jar by the till
        const tj = Math.max(cLat - hLat + 0.12, Math.min(cLat + hLat - 0.12, regLat - 0.38));
        if (Math.abs(tj - crLat) > 0.15) F.box(B, tj, cIn - hIn + 0.14, top, 0.12, 0.16, 0.12, 0xcfe4ec);
      }
    }
    // ---- THE TV over the counter: the game's one set on a ceiling drop,
    // facing the customers (and the door), on NEWS ONE. A diner, a bar, a
    // barber, a gym, a waiting room, a gas station: the places a TV is on.
    // (not in front of a security firm's monitoring wall: city/shopplans.js)
    // (where people sit down to eat or drink it is on a side wall instead: the menu and the bottles are behind the counter)
    const dines = kind === "food" || kind === "bar" || kind === "hospital", tvOn = TV_KINDS[kind] && !NO_TV[form] && B.tv && B.ceil - y >= 2.7;
    if (K && tvOn && !dines && !(planned && kind === "security")) {
      const side = B.h(6, 2, 0x7b) < 0.5 ? -1 : 1;
      const tw = Math.min(1.0, Math.max(0.7, hLat * 0.6));
      const la = cLat + side * Math.min(hLat * (kind === "casino" ? 0.3 : 0.55), Math.max(0, hLat - tw / 2));
      const vd = cIn - hIn + 0.05;
      const tx2 = F.x(la, vd), tz2 = F.z(la, vd);
      const sh = tw * 9 / 16;
      const cy = Math.max(y + 2.08 + sh / 2, B.ceil - 0.42 - sh / 2);
      if (!inHole(B, tx2, tz2, 0.6) && cy + sh / 2 < B.ceil - 0.15) B.tv(tx2, tz2, Math.atan2(-inx, -inz), { w: tw, mount: "ceiling", y: cy });
    }
    // THE SHOP WINDOW: an electronics store shows its sets to the street,
    // each on a plinth just inside the glass, every one of them on the news
    if (kind === "electronics" && B.tv) {
      for (let s = -1; s <= 1; s += 2) {
        const la = s * Math.max(1.6, Ti * 0.55), v0 = wt + 0.25, v1 = wt + 0.85;
        if (Math.abs(la) + 0.75 > Ti) continue;
        const R = F.rect(la - 0.7, v0, la + 0.7, v1);
        if (!rectFree(B, occ, grow(R, 0.1), 0.05)) continue;
        occ.add(grow(R, 0.3));
        F.span(B, la - 0.7, la + 0.7, v0, v1, y, 0.5, 0x22252a, { solid: true });                 // the plinth
        F.span(B, la - 0.71, la + 0.71, v0 - 0.01, v1 + 0.01, y + 0.5, 0.02, 0xd8dadc);          // its top
        const fv = (v0 + v1) / 2 - 0.08;
        B.tv(F.x(la - 0.32, fv), F.z(la - 0.32, fv), Math.atan2(-inx, -inz), { w: 0.62, mount: "stand", base: y + 0.52, spill: false });
        B.tv(F.x(la + 0.36, fv), F.z(la + 0.36, fv), Math.atan2(-inx, -inz), { w: 0.52, mount: "stand", base: y + 0.52, spill: false });
      }
    }
    // ---- CCTV: a dome over the counter's customer side and one inside the door. (A guarded trade's cameras are
    // city/cctv.js's own, and work.)
    const domes = !NO_CAMERA[kind] && !(CBZ.cctvGuards && CBZ.cctvGuards(kind));
    if (K && domes) {
      const dx = F.x(cLat, cIn - hIn - 0.6), dz = F.z(cLat, cIn - hIn - 0.6);
      if (!inHole(B, dx, dz, 0.3)) domeCam(B, dx, dz);
    }
    // (in a planned shop, b.shopPlan, the door opens into a sales ROOM: the
    //  door camera, the plant and the bin belong in that room's front
    //  corners. They used to go to the shell's, which are back of house.)
    const RMP = (b.shopPlan && b.shopPlan.kind === kind && b.shopPlan.ua != null && b.shopPlan.ub != null) ? b.shopPlan : null;
    const fLo = RMP ? Math.min(RMP.ua, RMP.ub) : -Ti, fHi = RMP ? Math.max(RMP.ua, RMP.ub) : Ti;
    const frontCorner = function (s, inset) { return s > 0 ? fHi - inset : fLo + inset; };
    if (domes) {
      const la = frontCorner(B.h(9, 1, 0x3c) < 0.5 ? -1 : 1, 0.35), dx = F.x(la, 0.9 + wt), dz = F.z(la, 0.9 + wt);
      if (!inHole(B, dx, dz, 0.3)) domeCam(B, dx, dz);
    }
    // a plant and a bin inside the door (the eager pair's gate never passes)
    if (!NO_FLOOR[kind]) {
      const s = B.h(4, 4, 0x3b) < 0.5 ? 1 : -1;
      const pp = { x: F.x(frontCorner(s, 0.38), wt + 1.0), z: F.z(frontCorner(s, 0.38), wt + 1.0) };
      const PR = { x0: pp.x - 0.33, x1: pp.x + 0.33, z0: pp.z - 0.33, z1: pp.z + 0.33 };
      if (kind !== "drugs" && rectFree(B, occ, PR, 0.05)) { occ.add(PR); plant(B, pp.x, pp.z, 0.95); }
      const bp = { x: F.x(frontCorner(-s, 0.3), wt + 0.7), z: F.z(frontCorner(-s, 0.3), wt + 0.7) };
      const BR = { x0: bp.x - 0.25, x1: bp.x + 0.25, z0: bp.z - 0.25, z1: bp.z + 0.25 };
      if (rectFree(B, occ, BR, 0.05)) { occ.add(BR); bin(B, bp.x, bp.z); }
    }

    // ---- the trade's own set pieces, where the eager dresser has none ----
    // (city/fitout_trades.js: the diner's kitchen line and dining room, the
    //  gym's machines, a town bar's back bar and room)
    const TR = CBZ.fitoutTrades;
    const ROOM = RM && !planned && (kind !== "bar" || townBar) && RM.room(form);         // (the bar with no town is the Velvet Club: club.js)
    if (TR && (ROOM || kind === "food" || kind === "gym")) {
      const KK = K ? { cIn: cIn, cLat: cLat, hIn: hIn, hLat: hLat } : null;
      const ctx = {
        K: KK, Bi: Bi, Ti: Ti, wt: wt, top: cTop + 0.04, drop: pendantDrop(B, 2.0),
        free: function (R) { return rectFree(B, occ, R, 0.04); },
        take: function (R) { occ.add(R); },
        // (side wall s at depths v0..v1, and the front wall: is there glass there?)
        winSide: function (s, v0, v1, yb, yt) { return winHit(B, Frame(F.x(s * Ti, 0), F.z(s * Ti, 0), F.nx, F.nz, -s * F.ax, -s * F.az), v0, v1, yb, yt); },
        winFront: function (u0, u1, yb, yt) { return winHit(B, Frame(F.x(0, wt), F.z(0, wt), F.ax, F.az, F.nx, F.nz), u0, u1, yb, yt); },
        inRoom: function (R) { return inAnyRect(extraRooms, R); },
        win: function (u0, u1, yb, yt) { return winHit(B, Frame(F.x(0, Bi), F.z(0, Bi), F.ax, F.az, -F.nx, -F.nz), Math.min(u0, u1), Math.max(u0, u1), yb, yt); },
      };
      // the kitchen stands in the staff band behind the counter, which the
      // ledger holds for the clerk: it checks the floor and the rooms only
      ctx.S = LK && LK.seat; ctx.look = LK; ctx.form = form; ctx.shelves = [];
      // is a side wall taken there: by city/storegoods.js's bays, or a case this room stood
      ctx.shelf = function (s, v0, v1) { for (const r of SGR) if (r.wall && v1 > r.d0 && v0 < r.d1 && Math.sign(latOf((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2)) === s) return true; for (const q of ctx.shelves) if (q[0] === s && v1 > q[1] && v0 < q[2]) return true; return false; };
      ctx.chair = RM ? RM.chairOf(form) : null; ctx.till = regAt; ctx.parts = parts;
      if (tvOn && dines) {                                                                  // the set, by the middle of whichever side wall has a clear run of it
        const tw = 1.15, side = parts ? parts.u - 0.06 : Ti, tvY = Math.min(2.2, B.ceil - y - 0.5), v0 = wt + 2.2, v1 = (KK ? cIn - hIn : Bi) - 1.2; let best = null;
        for (const s of [-1, 1]) for (let v = v0 + tw / 2; v + tw / 2 <= v1; v += 0.25) { if ((parts && Math.abs(((v - parts.v0) % parts.L) - parts.L / 2) < 1.5) || ctx.winSide(s, v - tw / 2 - 0.1, v + tw / 2 + 0.1, y + tvY - 0.45, y + tvY + 0.45) || ctx.shelf(s, v - tw / 2, v + tw / 2) || inAnyRect(extraRooms, F.rect(s * (Ti - 0.3), v - tw / 2, s * Ti, v + tw / 2))) continue; const q = Math.abs(v - (v0 + (v1 - v0) * 0.6)) + (s === (B.h(6, 2, 0x7b) < 0.5 ? -1 : 1) ? 0 : 0.6); if (!best || q < best.q) best = { s: s, v: v, q: q }; }
        if (best) {
          B.tv(F.x(best.s * side, best.v), F.z(best.s * side, best.v), F.yaw(-best.s, 0), { w: tw, mount: "wall", atWall: true, y: y + tvY });
          const glass = ctx.winSide; ctx.winSide = function (s, a, b2, yb, yt) { return (s === best.s && b2 > best.v - tw / 2 - 0.08 && a < best.v + tw / 2 + 0.08 && yt > y + tvY - 0.42 && yb < y + tvY + 0.42) || glass(s, a, b2, yb, yt); };       // (nothing else hangs there)
        }
      }
      ctx.freeStaff = function (R) { return rectFree(B, null, R, 0.04) && !inAnyRect(extraRooms, R); };
      if (ROOM) ROOM(B, F, ctx);
      else if (kind === "food") { if (KK) TR.dinerKitchen(B, F, ctx); TR.dinerRoom(B, F, ctx); }
      if (RM) RM.notices(B, F, ctx, latOf(door.x, door.z), kind);
    }
    // the room's own lamps, off whatever brought its own (a pool table's shades)
    if (B.lampsLater) { const no = B.noLamp || []; for (const q of B.lampsLater) if (!no.some(function (p) { return Math.abs(p[0] - q[0]) < p[2] && Math.abs(p[1] - q[1]) < p[2]; })) { if (q[3]) B.fixture(q[0], q[1], q[2]); else B.light(q[0], q[1], q[2]); } B.lampsLater = null; }
    if (!planned && kind === "bar" && !townBar) clubGroups(B, F, occ, Ti, Bi);
    // (the bar is the Velvet Club: its back bar and dance floor are club.js's)
    if (!planned && SEATED_RETAIL[kind] && !ROOM && !b.gunstore && !b.jewelry) {
      waitingNook(B, F, occ, wt, Ti, B.h(1, 3, 0x79) < 0.5 ? 0x53433b : accent);
    }
    if (kind === "firestation") shopBayStripes(B, F, ept, along, halfIn, wt);
    // (a shop city/buildings.js actually built on a room plan: b.shopPlan)
    if (CBZ.shopRoomPlan && b.shopPlan && b.shopPlan.kind === kind) shopGunRooms(B, F, y, kind);
    if (kind === "carlot" && CBZ.shopPlans && CBZ.shopPlans.fitDealer) {
      try { CBZ.shopPlans.fitDealer(B, F); } catch (e) { if (window.console) console.warn("[dealer fit]", e); }
    }
  }

  /* A PLANNED SHOP'S BACK OF HOUSE (CBZ.shopRoomPlan, city/gunstore.js: the
     gun shop, the jeweller, the pawn shop and the outfitter downtown; the same
     frame as F: u along the door wall, v in from its outer face). The shell is
     a hall; the shop is a room in it, its partitions eager (gunstore.js draws
     the gun shop's with its displays, city/shopplans.js the others' with the
     shell). This pass lays the gun shop's carpet tile, stands the owner's
     office in the front corner by the staff door and a staff toilet beside
     it, and hands the rest to city/shopplans.js: each trade's floors, the
     jeweller's workshop, the gun shop's range.
     (DELETED: a roller shutter "loading door" drawn on the inside of the back
     wall, with its apron, bollards, a strapped pallet and a pallet jack. That
     wall has street windows outside and no door in it. The racking that
     stood along it is shopplans.js's, eager, in rows.) */
  function shopGunRooms(B, F, y, kind) {
    const P = CBZ.shopRoomPlan ? CBZ.shopRoomPlan(B.b, kind || "guns") : null;
    if (!P) return;
    const T = P.T;
    // the gun shop's sales floor: warm grey carpet tile (it was charcoal: a black hole in the picture); its back room keeps the slab
    if (P.kind === "guns") {
      const SR = F.rect(P.ua, P.wt, P.ub, P.SD);
      B.plane(SR.x0, SR.z0, SR.x1, SR.z1, y + 0.003, "carpet", 0xb0ae9e, { cell: 1.0 });
    }
    if (CBZ.shopPlans && CBZ.shopPlans.fit) {
      try { CBZ.shopPlans.fit(B, F, P, null); } catch (e) { if (window.console) console.warn("[shop plan fit]", e); }
    }
    if (!P.wallB) return;
    const occ = Occ();
    // the shop and its back room, and a walkway round their walls and in front of the staff door
    occ.add(F.rect(P.ua - T - 0.5, P.wt, P.ub + T + 0.5, P.vEnd + 0.5));
    // the band behind the back room is racking, the range, the way to the stair: no room of ours
    if (P.backWall) occ.add(F.rect(-P.Ti, P.vEnd, P.Ti, P.Bi));
    const free = function (R) { return !occ.hit(R) && rectFree(B, null, R, 0.04); };

    // ---- 3. THE OFFICE: the front corner of the hall the staff door opens into ----
    const strips = [];
    if (P.wallB) strips.push({ s: 1, u0: P.ub + T, u1: P.Ti, staff: true });
    let office = null;
    for (let i = 0; i < strips.length && !office; i++) {
      const st = strips[i], W = st.u1 - st.u0;
      if (W < 2.6) continue;
      // in front of the staff door, with a passage left to it
      const vMax = st.staff && P.staffDoor ? P.staffDoor.v - P.staffDoor.w / 2 - 1.0 : P.wt + 4.2;
      const OD = Math.min(3.6, vMax - P.wt - T);
      if (OD < 2.4) continue;
      const R = F.rect(st.u0, P.wt, st.u1, P.wt + OD + T);
      // (its wall on the shop's partition: the walkway pad round the shop is not its business)
      if (!rectFree(B, null, R, 0.04) || occ.hit(F.rect(st.s > 0 ? st.u0 + 0.6 : st.u0, P.wt, st.s > 0 ? st.u1 : st.u1 - 0.6, P.wt + OD + T))) continue;
      occ.add(F.rect(st.u0, P.wt, st.u1, P.wt + OD + T + 0.9));
      office = { st: st, OD: OD };
      const vW = P.wt + OD + T / 2;
      const doorU = st.s > 0 ? st.u0 + 0.6 : st.u1 - 0.6;
      F.wallU(B, vW, st.u0, st.u1, [{ c: doorU, w: 0.85, h: 2.1, leaf: { hinge: st.s > 0 ? -1 : 1, side: 1 } }], { tint: 0xe6e2d8, t: T });
      const OR = F.rect(st.u0, P.wt, st.u1, P.wt + OD);
      B.plane(OR.x0, OR.z0, OR.x1, OR.z1, y + 0.004, "carpet", 0xa89f8c, { cell: 1.0 });
      // the desk against the shell's side wall, its chair, a screen with the cameras on it
      const du = st.s > 0 ? st.u1 - 0.45 : st.u0 + 0.45, dv = P.wt + OD / 2 + 0.2;
      const dyaw = F.yaw(-st.s, 0);
      const desk = B.furn("desk", F.x(du, dv), F.z(du, dv), dyaw, { len: 1.4, deep: 0.7 });
      if (!desk) F.box(B, du, dv, y, 0.7, 0.74, 1.4, C.laminate, { solid: true });
      const cu = du - st.s * 0.75;
      B.furn("chair", F.x(cu, dv), F.z(cu, dv), F.yaw(st.s, 0), {});
      F.box(B, du + st.s * 0.12, dv, y + 0.76, 0.06, 0.36, 0.56, C.dark);                       // the monitor
      F.box(B, du + st.s * 0.08, dv, y + 0.8, 0.005, 0.3, 0.5, 0x3f6e58, { glow: true, screen: "cctv" });         // four camera feeds
      F.box(B, du, dv - 0.45, y + 0.745, 0.3, 0.02, 0.22, C.paper);                              // the transfer book
      // filing cabinets and a gun safe on the front wall (its windows: low pieces only)
      const fu = st.s > 0 ? st.u0 + 1.5 : st.u1 - 1.5;
      for (let k = 0; k < 2; k++) {
        const u = fu + st.s * k * 0.5;
        F.box(B, u, P.wt + 0.3, y, 0.46, 1.32, 0.6, 0x7d838a, { solid: true });
        for (let d = 0; d < 4; d++) F.box(B, u, P.wt + 0.61, y + 0.12 + d * 0.32, 0.14, 0.03, 0.02, 0xc4c8cc);
      }
      if (P.kind === "guns") {
        const gsU = st.s > 0 ? st.u1 - 0.5 : st.u0 + 0.5;
        F.box(B, gsU, P.wt + OD - 0.35, y, 0.7, 1.55, 0.6, 0x2a2d31, { solid: true });            // a tall gun safe
        F.box(B, gsU, P.wt + OD - 0.66, y + 0.9, 0.12, 0.12, 0.03, 0xb8963e);                    // its dial
      }
      B.light(F.x((st.u0 + st.u1) / 2, P.wt + OD / 2), F.z((st.u0 + st.u1) / 2, P.wt + OD / 2), { kind: "panel", r: 3.6, i: 0.55, rect: OR });
    }

    // ---- 4. THE STAFF TOILET: a WC and a basin in a room on the hall's side wall ----
    for (let i = 0; i < strips.length; i++) {
      const st = strips[i], W = st.u1 - st.u0;
      if (W < 2.9) continue;
      const RW = 1.6, RD = 1.9;
      const vStart = office && office.st === st ? P.wt + office.OD + T + 1.0 : P.wt + 0.3;
      for (let v0 = vStart; v0 + RW + 2 * T < (P.backWall ? P.vEnd : P.Bi) - 0.4; v0 += 0.5) {
        const wu = st.s > 0 ? st.u1 : st.u0;                       // the shell side wall
        const R = F.rect(wu - st.s * (RD + T + 0.9), v0, wu, v0 + RW + 2 * T);
        if (!free(R)) continue;
        occ.add(R);
        // a frame on the side wall: u' along v, v' off the wall into the hall
        const Fs = Frame(F.x(wu, v0), F.z(wu, v0), F.nx, F.nz, -st.s * F.ax, -st.s * F.az);
        staffToilet(B, Fs, RW, RD, y, st.s);
        i = strips.length;
        break;
      }
    }

    // ---- 5. THE STAFF'S LOCKERS: a bank of them on the side wall, a bench in front ----
    for (let i = 0; i < strips.length; i++) {
      const st = strips[i];
      if (st.u1 - st.u0 < 2.9) continue;
      const wu = st.s > 0 ? st.u1 : st.u0, LW = 4 * 0.42;
      for (let v0 = P.wt + 0.4; v0 + LW + 0.4 < (P.backWall ? P.vEnd : P.Bi) - 0.3; v0 += 0.5) {
        const R = F.rect(wu - st.s * 1.9, v0, wu, v0 + LW + 0.4);
        if (!free(R)) continue;
        occ.add(R);
        const lv = v0 + 0.2 + LW / 2;
        if (!B.furn("locker", F.x(wu - st.s * 0.27, lv), F.z(wu - st.s * 0.27, lv), F.yaw(-st.s, 0), { n: 4 })) break;
        B.furn("bench", F.x(wu - st.s * 1.3, lv), F.z(wu - st.s * 1.3, lv), F.yaw(st.s, 0), { len: 1.4, back: false });
        i = strips.length;
        break;
      }
    }
  }
  // a basin on its pedestal at u on the wall v, the glass over it in a steel frame, a soap box beside it
  function sanitary(B, F, u, v) {
    const f = PP.pen(B, F.x(u, v), F.z(u, v), F.yaw(0, 1));
    PP.basin(f, 0, 0.54, "poor", { kind: "pedestal" });
    f(0, 1.5, 0.012, 0.5, 0.7, 0.018, C.chrome); f(0, 1.5, 0.0235, 0.46, 0.66, 0.006, C.mirror);
    f(0.33, 1.2, 0.045, 0.1, 0.2, 0.085, C.white); f(0.33, 1.09, 0.05, 0.05, 0.022, 0.05, 0x3a3e44);
  }
  // one WC room on a wall (frame Fs: u along the wall 0..RW+2T, v off it 0..RD)
  function staffToilet(B, Fs, RW, RD, y, s) {
    const wo = { tint: C.plaster, t: T };
    const ia = T, ib = T + RW;
    Fs.wallU(B, RD + T / 2, 0, ib + T, [{ c: ib - 0.5, w: 0.8, h: 2.1, leaf: { hinge: 1, side: -1 } }], wo);
    Fs.wallV(B, T / 2, 0, RD + T, null, wo);
    Fs.wallV(B, ib + T / 2, 0, RD + T, null, wo);
    const R = Fs.rect(ia, 0, ib, RD);
    B.plane(R.x0, R.z0, R.x1, R.z1, y + 0.004, "tile", 0xffffff, { holes: [], cell: 0.6 });
    const sp = function (u0, u1, v0, v1, yb, h, col, o) { Fs.span(B, ia + u0, ia + u1, v0, v1, yb, h, col, o); };
    // (its back is the hall's own wall, whose dado and rails stand proud of it: furred out flush, then tiled to a cap)
    sp(0, RW, 0.0, 0.055, y + 1.5, B.ceil - y - 1.5, C.plaster); sp(0, RW, 0.0, 0.055, y, 1.5, 0xffffff, { mat: "subway" }); sp(0, RW, 0.0, 0.068, y + 1.5, 0.03, 0xdfe3e0);
    const wet = Fs.yaw(0, 1); PP.wc(B, Fs.x(ia + 0.42, 0.055), Fs.z(ia + 0.42, 0.055), wet); PP.paper(PP.pen(B, Fs.x(ia, 0.74), Fs.z(ia, 0.74), Fs.yaw(1, 0)), 0, 0.72);
    sanitary(B, Fs, ia + RW - 0.36, 0.07);
    B.light(Fs.x(ia + RW / 2, RD / 2), Fs.z(ia + RW / 2, RD / 2), { kind: "dome", r: 2.4, i: 0.6, rect: R, color: 0xf6f8ff });
  }

  // rearLat: where the shell's back door opens into it (null: none)
  function buildStockroom(B, F, s, Li, Ti, Bi, SRd, cIn, hIn, rooms, rearLat) {
    const y = B.fy;
    const vFront = Bi - SRd;                                  // the front wall's room face
    const wo = { tint: 0xe6e2d8 };
    // front wall across the corner, and the side wall with the door in it
    F.wallU(B, vFront - T / 2, Li - s * T, s * Ti, null, wo);
    const doorV = Math.max(vFront + 0.55, Math.min(Bi - 0.55, (cIn + hIn + Bi) / 2));
    F.wallV(B, Li - s * T / 2, vFront - T, Bi, [{ c: doorV, w: 0.9, h: 2.1 }], wo);
    const lo = Math.min(Li, s * Ti), hi = Math.max(Li, s * Ti);
    const R = F.rect(lo, vFront, hi, Bi);
    rooms.push(R);
    B.plane(R.x0, R.z0, R.x1, R.z1, y + 0.004, "concrete", 0xcfcac0, { holes: [], cell: 0.8 });
    B.light(F.x((lo + hi) / 2, (vFront + Bi) / 2), F.z((lo + hi) / 2, (vFront + Bi) / 2), { kind: "bulb", r: 3.4, i: 0.55, rect: R, color: 0xfff0d0, drop: 0.35 });
    const W = hi - lo;
    // shelving across the back wall (faces the room: forward = -n)
    const backYaw = F.yaw(0, -1);
    // (beside the back door only when there is a unit's length left)
    const bl = Math.min((rearLat == null ? W : Math.abs(s * Ti - rearLat) - 0.95) - 0.2, 2.2);
    const bc = s > 0 ? hi - 0.1 - bl / 2 : lo + 0.1 + bl / 2, shelved = bl >= 0.7;
    if (shelved) {
      shelfUnit(B, F.x(bc, Bi - 0.24), F.z(bc, Bi - 0.24), backYaw, bl, 0x51);
      B.loot(F.x(bc, Bi - 0.5), F.z(bc, Bi - 0.5), "stockroom");
    }
    // a second unit down the outer side wall when the room is deep enough
    if (SRd >= 2.4) {
      const sl = Math.min(SRd - 0.55 - 0.15, 1.6);
      const sideYaw = F.yaw(-s, 0);
      const sv = Bi - (shelved ? 0.5 : 0.1) - sl / 2 - 0.02;
      if (!shelved) B.loot(F.x(s * (Ti - 0.5), sv), F.z(s * (Ti - 0.5), sv), "stockroom");
      shelfUnit(B, F.x(s * (Ti - 0.24), sv), F.z(s * (Ti - 0.24), sv), sideYaw, sl, 0x52);
    }
    // a small desk against the front wall, facing it, where there is width
    const dl = 1.0;
    let desk = false;
    if (W >= 2.4) {
      const du = s > 0 ? hi - 0.62 - dl / 2 - (SRd >= 2.4 ? 0.0 : 0) : lo + 0.62 + dl / 2;
      const dUse = Math.abs(du - Li) > dl / 2 + 0.95 ? du : null;
      if (dUse != null) {
        desk = true;
        const dv = vFront + 0.3;
        // desk against the front wall: the worker looks toward it (-n)
        const res = B.furn("desk", F.x(dUse, dv), F.z(dUse, dv), F.yaw(0, -1), { len: dl, deep: 0.55 });
        if (!res) {
          F.box(B, dUse, dv, y, dl, 0.74, 0.55, C.laminate);
          F.box(B, dUse, dv - 0.18, y + 0.74, 0.5, 0.34, 0.04, C.dark);
        }
      }
    }
    // the mop bucket by the door, on the room side
    const mu = Li + s * 0.35;
    mopBucket(B, F.x(mu, vFront + 0.3), F.z(mu, vFront + 0.3));
    // on the front wall: the breaker panel on its conduit by the door, over the desk the rota on its board
    F.box(B, Li + s * 0.42, vFront + 0.045, y + 1.35, 0.36, 0.56, 0.09, 0x8d949a); F.box(B, Li + s * 0.42, vFront + 0.096, y + 1.38, 0.31, 0.5, 0.012, 0xa3aab0); F.box(B, Li + s * 0.42 + s * 0.12, vFront + 0.106, y + 1.6, 0.02, 0.06, 0.012, 0x2a2d31); F.box(B, Li + s * 0.42, vFront + 0.03, y + 1.91, 0.026, Math.max(0.05, B.ceil - y - 1.93), 0.026, 0xb4bac0);
    if (desk) { const du = s > 0 ? hi - 1.12 : lo + 1.12; F.box(B, du, vFront + 0.014, y + 1.32, 0.76, 0.5, 0.018, 0xb58a5a); for (const q of [[-0.24, 0.1, 0.2, 0.28, 0xf6f4ec], [0.02, 0.06, 0.21, 0.297, 0xf2eccc], [0.25, 0.17, 0.15, 0.2, 0xe4ecf2]]) F.box(B, du + q[0], vFront + 0.026, y + 1.32 + q[1], q[2], q[3], 0.004, q[4]); }
    // a flattened carton leaning on the front wall, where the desk is not
    if (!desk) F.box(B, Li + s * 0.9, vFront + 0.04, y, 0.7, 0.9, 0.04, C.carton2);
  }

  // the apparatus bay's edge stripes (the eager pair lie under the slab, and
  // their 12 m length ran out through the facade of a shallow house: clip it)
  function shopBayStripes(B, F, ept, along, halfIn, wt) {
    const p = ept(halfIn * 0.8, 0, 1.6);
    if (!p) return;
    const L = Math.min(2 * halfIn - 2, 12);
    const v0 = Math.max(wt + 0.1, halfIn * 0.8 - L / 2), v1 = Math.min(2 * halfIn - wt - 0.1, halfIn * 0.8 + L / 2);
    if (v1 - v0 < 1) return;
    for (let i = -1; i <= 1; i += 2) F.span(B, i * 2.1 - 0.08, i * 2.1 + 0.08, v0, v1, B.fy, 0.006, 0xd8c05a);
  }
  /* ========================================================================
     REGISTRATION
     ======================================================================== */
  CBZ.fitoutPlan("deskfarm", planDeskFarm);
  CBZ.fitoutPlan("meeting", planMeeting);
  CBZ.fitoutPlan("lobby", planLobby);
  CBZ.fitoutPlan("breakroom", planBreakroom);
  CBZ.fitoutPlan("storage", planStorage);
  CBZ.fitoutPlan("empty", planEmpty);
  CBZ.fitoutPlan("shop", planShop);

  /* ---- the owned-property catalogue: a home bar -----------
     fn(B, x, z, yaw, item): building-local centre, cardinal yaw, the FRONT
     (customer side / the long side you break from) faces along yaw. */
  function pieceFrame(x, z, yaw) {
    const fx = Math.round(Math.sin(yaw)), fz = Math.round(Math.cos(yaw));
    // u = lateral (right of forward), v = forward
    return Frame(x, z, fz, -fx, fx, fz);
  }
  // its own three shades on one bar; a room's own lamps keep off it (planShop's lampsLater)
  function poolLight(B, x, z, yaw) {
    const H = B.ceil - B.fy; if (H < 2.5) { B.light(x, z, { kind: "panel", r: 3.0, i: 0.6, color: 0xfff0d0 }); return; }
    B.kit("barlight", x, B.ceil, z, yaw, { drop: H - 1.66 }); B.lamp(x, z, B.fy + 1.62, { r: 2.8, i: 0.7, color: 0xffe6b0 }); (B.noLamp || (B.noLamp = [])).push([x, z, 1.7]);
  }
  if (CBZ.fitoutDraw) {
    CBZ.fitoutDraw("bar", function (B, x, z, yaw) {
      const P = pieceFrame(x, z, yaw || 0), y = B.fy;
      // counter 2.0 × 0.6, bar-height 1.06, a raised back ledge of bottles
      P.span(B, -1.0, 1.0, -0.35, 0.25, y + 0.1, 0.92, C.walnut, { solid: true });
      P.span(B, -0.97, 0.97, -0.32, 0.22, y, 0.1, 0x1a1a1c);
      P.span(B, -1.05, 1.05, -0.35, 0.35, y + 1.02, 0.04, 0x3a2618);                   // top, overhang to the front
      P.span(B, -1.0, 1.0, 0.33, 0.37, y + 0.2, 0.04, C.brass);                         // foot rail
      P.span(B, -1.0, 1.0, -0.35, -0.2, y + 1.06, 0.12, 0x2a1a10);                      // back ledge
      const cols = [0x6fbf73, 0xc7b06f, 0x8a3b2e, 0xd8d0b0, 0x6f9fbf, 0x4a2a1a, 0xc7b06f];
      for (let i = 0; i < 7; i++) {
        const u = -0.84 + i * 0.28, h = 0.24 + B.h(x + u, z, 0xba) * 0.1;
        P.box(B, u, -0.275, y + 1.18, 0.07, h, 0.07, cols[i]);
        P.box(B, u, -0.275, y + 1.18 + h, 0.025, 0.06, 0.025, 0x2a2a2a);
      }
      P.box(B, 0.5, 0.05, y + 1.06, 0.07, 0.1, 0.07, 0xcfe4ec);                        // two glasses
      P.box(B, 0.64, 0.08, y + 1.06, 0.07, 0.1, 0.07, 0xcfe4ec);
      // two stools on the front
      const fx = Math.sin(yaw || 0), fz = Math.cos(yaw || 0);
      for (let s = -1; s <= 1; s += 2) {
        const sx = P.x(s * 0.5, 0.72), sz = P.z(s * 0.5, 0.72);
        if (!B.furn("stool", sx, sz, Math.atan2(-fx, -fz))) {
          box(B, sx, y, sz, 0.36, 0.05, 0.36, C.dark);
          box(B, sx, y + 0.05, sz, 0.1, 0.55, 0.1, C.dark);
          box(B, sx, y + 0.6, sz, 0.42, 0.08, 0.42, 0x6a1622);
        }
      }
      B.lamp(x, z, y + 1.9, { r: 2.4, i: 0.3 });
    });
    CBZ.fitoutDraw("pooltable", function (B, x, z, yaw) {
      const P = pieceFrame(x, z, yaw || 0), y = B.fy;
      // u runs the table's length: swap so the long side lies across `yaw`
      const L = 2.34, Wd = 1.3, top = y + 0.8;
      const alongX = Math.abs(P.ax) > 0.5;
      B.kit("pooltable", x, y, z, yaw || 0, { len: L, wide: Wd, cloth: C.felt, wood: C.walnut });
      B.solid(x - (alongX ? L : Wd) / 2, x + (alongX ? L : Wd) / 2, z - (alongX ? Wd : L) / 2, z + (alongX ? Wd : L) / 2, y, top + 0.02);
      // the cues' rack on the nearest wall within reach
      const S = shellOf(B);
      const cands = [
        { d: x - S.x0, ok: true, wx: S.x0, axis: "x", s: 1 }, { d: S.x1 - x, ok: true, wx: S.x1, axis: "x", s: -1 },
        { d: z - S.z0, ok: true, wz: S.z0, axis: "z", s: 1 }, { d: S.z1 - z, ok: true, wz: S.z1, axis: "z", s: -1 },
      ].filter(function (c) { return c.ok && c.d > 0.9 && c.d < 2.8; }).sort(function (a, b) { return a.d - b.d; });
      if (cands.length) {
        const c = cands[0];
        B.kit("cuerack", c.axis === "x" ? c.wx : x, y, c.axis === "z" ? c.wz : z, c.axis === "x" ? c.s * Math.PI / 2 : c.s > 0 ? 0 : Math.PI, { wood: C.walnut });
      }
      poolLight(B, x, z, yaw || 0);
    });
  }

  // tools / audits
  CBZ.fitoutWork = { poolLight: poolLight, planners: ["deskfarm", "meeting", "lobby", "breakroom", "storage", "empty", "shop"],
                     verbs: ["bar", "pooltable"], bankRooms: bankRooms, _deskGrid: deskGrid, _emptyRead: emptyRead };
})();
