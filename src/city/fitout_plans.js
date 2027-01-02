/* ============================================================
   city/fitout_plans.js — HOW PEOPLE LIVE: the flats.

   The fit-out core (city/fitout.js) builds whatever is declared, lazily.
   This file is the architecture of the places people LIVE:

   CBZ.fitoutUnitPlan(U, seed) — THE ONE UNIT PLANNER, pure data, called
     EAGERLY by interior_programs.js's residential program (to stand the bed a
     resident sleeps in and file the kitchen drawer) and LAZILY by the
     "residential" fit-out below (to build everything else). One plan, two
     passes, so the bed the sim knows about is the bed you walk up to.

     A unit is read the way a flat is drawn: you come in off the corridor
     into a short entry hall; the BATHROOM is beside the entry on the wider
     side with its door onto the hall (plumbing stacks against the corridor,
     where the risers are); the KITCHEN runs along the other party wall from
     the door; LIVING fills the middle; the BEDROOM is behind a partition at
     the window, with its door on the kitchen side so the bed wall is solid.
     Smaller plates fall back to a studio (bed in an alcove at the window)
     and an SRO (bed, hotplate, shared bath down the hall) — which is what
     those plate sizes actually are.

   The TENANT is a hash: who lives here decides the paint, the linen, the
   clutter and what is under the mattress. A dealer's flat has a scale on the
   coffee table and money under the bed; a family's has a high chair.
   NOBODY'S FLAT STANDS EMPTY: one in six was a bare floor with a paint tray
   on it, and somebody who came in by the window found an unfinished room.

   Plans: "residential" (corridor + every unit), "flat" (the one-dwelling
   storey buildings.js still dresses). Draw verbs for the owner's furnishing
   catalogue: tv, plant, rug.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  function H(a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }
  // what a home is built of: city/fitout_parts.js (this file adds its own to the table)
  const FP = CBZ.fitoutProps || {};

  // ---- tenants --------------------------------------------------------------
  const TENANTS = [
    { id: "tidy",    w: 0.28 },
    { id: "messy",   w: 0.20 },
    { id: "family",  w: 0.18 },
    { id: "elder",   w: 0.12 },
    { id: "dealer",  w: 0.10 },
    { id: "student", w: 0.12 },
  ];
  function tenantOf(h) { let a = 0; for (let i = 0; i < TENANTS.length; i++) { a += TENANTS[i].w; if (h < a) return TENANTS[i].id; } return "tidy"; }
  const PAINT = [0xeee8dc, 0xdfe5dc, 0xd9e1e8, 0xe6ddd0, 0xe9e2d6, 0xd6d9cf, 0xefe7e1, 0xdcd4c8];
  const ACCENT = [0x9aa892, 0x8fa3b5, 0xb88b6e, 0x6f7f8f, 0xa99a7c, 0x7d8a72];
  const SOFA = [0x5b6470, 0x7a5a45, 0x4c5a4a, 0x8a8076, 0x3f4a5a, 0x6b4e4a, 0x9a8f80];
  const LINEN = [0xdad6cf, 0x9fb0c4, 0xc9b8a6, 0x8a9a8a, 0xe3ddd3, 0xb7a3b8];
  const RUG = [0x8a5a48, 0x4f5f6f, 0x9a8a6a, 0x6a4a5a, 0x5a6a5a, 0xa89a88];
  const WOOD = [0x6b4a30, 0x8a6a48, 0x3e2e22, 0xa58a68];

  /* ========================================================================
     THE FRAME — (d, t): d = metres in from the flat's front door, t = metres
     along the corridor from the door's centre line.
     ======================================================================== */
  function frame(U) {
    const inX = U.inX, inZ = U.inZ, tX = U.alongX ? 1 : 0, tZ = U.alongX ? 0 : 1;
    const dx = U.door.x, dz = U.door.z;
    const dOf = function (x, z) { return (x - dx) * inX + (z - dz) * inZ; };
    const tOf = function (x, z) { return (x - dx) * tX + (z - dz) * tZ; };
    const D = Math.max(dOf(U.x0, U.z0), dOf(U.x1, U.z1), dOf(U.x0, U.z1), dOf(U.x1, U.z0));
    const ta = tOf(U.x0, U.z0), tb = tOf(U.x1, U.z1);
    const F = {
      D: D, tLo: Math.min(ta, tb), tHi: Math.max(ta, tb),
      P: function (d, t) { return { x: dx + inX * d + tX * t, z: dz + inZ * d + tZ * t }; },
      yaw: function (dd, dt) { return Math.atan2(inX * dd + tX * dt, inZ * dd + tZ * dt); },
      // sizes in (depth, lateral) -> (x, z)
      wx: function (sd, st) { return U.alongX ? st : sd; },
      wz: function (sd, st) { return U.alongX ? sd : st; },
    };
    F.W = F.tHi - F.tLo;
    return F;
  }

  /* ========================================================================
     CBZ.fitoutUnitPlan(U, seed) -> plan (pure; building-local results)
     ======================================================================== */
  CBZ.fitoutUnitPlan = function (U, seed) {
    if (!U || !U.door) return null;
    const F = frame(U);
    const D = F.D, W = F.W, tLo = F.tLo, tHi = F.tHi;
    if (!(D > 2.4 && W > 2.2)) return null;
    const hx = (U.x0 + U.x1) * 0.5, hz = (U.z0 + U.z1) * 0.5;
    let tenant = U.tenant || tenantOf(H(hx * 3.7, hz * 2.3 + (U.floor | 0) * 1.9, 0x7E4A));
    // A GUEST ROOM (U.hotel: a lodge's or a hotel's floor of rooms) is made up
    // for whoever books it, and has no kitchen: it was a flat with a hob, an
    // oven and a fridge by the door
    if (U.hotel) tenant = "tidy";
    const pick = function (arr, s) { return arr[(H(hx + s, hz - s * 0.7, 0x7E50 + s) * arr.length) | 0]; };
    const plan = {
      tenant: tenant, D: D, W: W, tLo: tLo, tHi: tHi, kind: "sro",
      paint: pick(PAINT, 1), accent: pick(ACCENT, 2), sofa: pick(SOFA, 3), linen: pick(LINEN, 4),
      rug: pick(RUG, 5), wood: pick(WOOD, 6), flip: H(hx, hz, 0x7E51) < 0.5,
      bath: null, kitchen: null, bedroom: null, bed: null, living: null,
    };
    const HALL = 0.70;                       // half the entry hall (1.12 door + casing + clearance)
    const wLo = -HALL - tLo, wHi = tHi - HALL;   // lateral room either side of the hall
    // bath on the wider side (ties broken by the hash so a corridor alternates)
    const sB = (Math.abs(wLo - wHi) < 0.2 ? (plan.flip ? -1 : 1) : (wLo > wHi ? -1 : 1));
    const sK = -sB;
    const edgeB = sB < 0 ? tLo : tHi, edgeK = sK < 0 ? tLo : tHi;
    const wB = sB < 0 ? wLo : wHi, wK = sK < 0 ? wLo : wHi;
    plan.sB = sB; plan.sK = sK; plan.edgeB = edgeB; plan.edgeK = edgeK;

    // ---- BATHROOM: beside the entry, door onto the hall ---------------------
    let bd = 0;
    if (wB >= 1.22 && D >= 4.4) {
      bd = Math.min(2.6, Math.max(2.25, D * 0.28));
      const tIn = sB * HALL;                            // the bath's hall-side wall line
      plan.bath = { d0: 0, d1: bd, tWall: tIn, tEdge: edgeB, w: wB, doorD: Math.max(1.15, bd - 0.60), doorW: 0.96 };
      /* A WIDE FLAT HAS A BED ALCOVE, NOT A WIDE BATHROOM. The bath took all there was beside the hall, five metres of it in
         one flat in six (386 of 2079), and what was left was a strip along the windows with a bed at its end. A bath is two
         metres wide; beside it, open to the room, the bed stands with its head to the hall's wall (a study, where the flat
         has a bedroom), and the sofa has its back to that side of the flat instead of to a wall seven metres off its TV. */
      if (wB >= 4.05) {
        const w = 2.05, e = tIn + sB * (w + 0.12); plan.bath.tEdge = tIn + sB * w; plan.bath.w = w;
        plan.nook = { d0: 0, d1: bd, t0: Math.min(e, edgeB), t1: Math.max(e, edgeB), w: wB - w - 0.12 };
      }
    }
    plan.edgeS = plan.nook ? plan.bath.tEdge : edgeB;       // what the sofa has its back to
    // ---- KITCHEN: along the other party wall, from the door -----------------
    const kDepth = 0.62;
    if (!U.hotel && wK >= kDepth + 0.08 && D >= 3.4) {
      const kEnd = Math.min(D - (D >= 6 ? 2.6 : 1.4), Math.max(2.2, Math.min(3.4, D * 0.42)));
      if (kEnd > 1.6) plan.kitchen = { d0: 0.08, d1: kEnd, tFront: edgeK - sK * kDepth, tEdge: edgeK };
    }
    if (!U.hotel && !plan.kitchen && D >= 3.2 && plan.bath) {
      // no room beside the door: the run goes on the far side of the bath wall
      if (plan.nook) { plan.nook = null; plan.bath.tEdge = edgeB; plan.bath.w = wB; plan.edgeS = edgeB; }
      const k0 = bd + 0.1, k1 = Math.min(D - 1.6, bd + 2.6);
      if (k1 - k0 > 1.5) plan.kitchen = { d0: k0, d1: k1, tFront: edgeB - sB * kDepth, tEdge: edgeB, behindBath: true };
    }
    // ---- BEDROOM: behind a partition at the window --------------------------
    // The fallback kitchen is on the BED side of the room. Its far end
    // constrains the bed and sitting area just like the normal run.
    const front = Math.max(bd, plan.kitchen ? plan.kitchen.d1 : 0);
    if (D - front >= 6.2 && W >= 3.0) {
      plan.kind = "onebed";
      // (3.16 m at the least: the bed is 2.23 off the partition, and a body is 0.77 wide. At 3.0 the way
      // round its foot was 0.70, and in a wide flat the half of the bedroom beyond the bed was shut off)
      const dB = D - Math.min(3.4, Math.max(3.16, (D - front) * 0.42));
      const gapT = edgeK - sK * 0.68;                   // bedroom door on the kitchen side (0.98 m wide)
      plan.bedroom = { d: dB, gapT: gapT, gapW: 0.98 };
      const wide = Math.max(1.2, Math.min(1.6, W - 1.9));
      // the bed's kitchen-side edge keeps 1.05 m off the door swing
      let tb2 = (tLo + tHi) / 2;
      const kEdge = tb2 + sK * wide / 2;
      if ((gapT - kEdge) * sK < 1.05) tb2 = gapT - sK * (1.05 + wide / 2);
      tb2 = Math.max(tLo + wide / 2 + 0.08, Math.min(tHi - wide / 2 - 0.08, tb2));
      const bdc = dB + 1.25;                            // headboard posts touch the partition
      const p = F.P(bdc, tb2);
      plan.bed = { x: p.x, z: p.z, yaw: F.yaw(-1, 0), len: 2.1, wide: wide, d: bdc, t: tb2, tone: { linen: 0xe8e8ee, duvet: plan.linen } };
      plan.living = { d0: front + 0.1, d1: dB - 0.12 };
    } else if (plan.nook) {
      plan.kind = D - front >= 3.3 ? "studio" : "sro";
      const n = plan.nook, wide = n.w >= 2.35 ? 1.4 : 0.95, tC = edgeB - sB * (wide / 2 + 0.1), p = F.P(1.2, tC);
      plan.bed = { x: p.x, z: p.z, yaw: F.yaw(-1, 0), len: 2.0, wide: wide, d: 1.2, t: tC, tone: { linen: 0xe8e8ee, duvet: plan.linen } };
      plan.living = { d0: front + 0.1, d1: D - 0.2 };
    } else if (D - front >= 3.3 && W >= 2.6) {
      plan.kind = "studio";
      // bed in an alcove at the window, head to the bath-side party wall
      const len = 2.0, wide = Math.min(1.4, D - front - 1.4);
      const dC = D - 0.12 - wide / 2 - 0.35;
      const tC = edgeB - sB * (len / 2 + 0.145);
      const p = F.P(dC, tC);
      plan.bed = { x: p.x, z: p.z, yaw: F.yaw(0, sB), len: len, wide: Math.max(0.9, wide), d: dC, t: tC, tone: { linen: 0xe8e8ee, duvet: plan.linen } };
      plan.living = { d0: front + 0.1, d1: dC - wide / 2 - 0.2 };
    } else {
      plan.kind = "sro";
      const len = 1.95, wide = 0.95;
      const dC = Math.max(front + wide / 2 + 0.3, D - 0.12 - wide / 2 - 0.2);
      const tC = edgeB - sB * (len / 2 + 0.145);
      const p = F.P(dC, tC);
      if (dC + wide / 2 < D - 0.05 && Math.abs(tC - (tLo + tHi) / 2) + len / 2 < W / 2 + 0.01)
        plan.bed = { x: p.x, z: p.z, yaw: F.yaw(0, sB), len: len, wide: wide, d: dC, t: tC, tone: { linen: 0xe8e8ee, duvet: plan.linen } };
      plan.living = { d0: front + 0.1, d1: plan.bed ? dC - wide / 2 - 0.2 : D - 0.2 };
    }
    // Reserve the full bedside table before placing the sofa. Its top
    // projects 48 cm past the bed. Keep its feet off the end of the kitchen.
    if (plan.bed && !plan.bedroom && !plan.nook) {
      const edge = plan.bed.d - plan.bed.wide / 2;
      if (edge - front > 0.72) {
        plan.nightstand = edge - 0.26;
        plan.living.d1 = edge - 0.55;
      }
    }
    // A WIDE, SHALLOW ROOM (what a small storey's stair leaves: seven metres of window, three deep) has no depth for a hall and a run
    // of kitchen down the party wall. The run goes along the wall the door is in, the table to the window, the bed to the far end.
    if (!U.hotel && !plan.bath && !plan.kitchen && plan.bed && (wK >= 1.7 ? wB >= 2 : wB >= 2.9)) {
      const k = wK >= 1.7; plan.wide = { s: k ? sK : sB, end: !k, d0: HALL + 0.06, d1: HALL + Math.min(2.6, k ? wK - 0.06 : Math.max(wB - 2.3, Math.min(1.95, wB - 1.1))) }; plan.living.d1 = plan.living.d0;      // (end: the door is at one end, and all of it lies to one side)
    }
    if (plan.kitchen) {
      const kp = F.P((plan.kitchen.d0 + plan.kitchen.d1) / 2, plan.kitchen.tFront + sK * 0.3 * (plan.kitchen.behindBath ? -1 : 1));
      plan.kitchen.x = kp.x; plan.kitchen.z = kp.z;
    }
    plan.F = F;
    return plan;
  };

  /* ========================================================================
     PROPS — the small things a room is actually made of. (d,t) frame boxes.
     ======================================================================== */
  function fbox(B, F, d, y, t, sd, h, st, col, o) {
    const p = F.P(d, t);
    return B.box(p.x, y, p.z, F.wx(sd, st), h, F.wz(sd, st), col, o);
  }
  // wall across the flat at depth d (runs along t)
  function wallAcross(B, U, F, d, t0, t1, o) {
    const p0 = F.P(d, t0), p1 = F.P(d, t1);
    if (U.alongX) B.wall("x", p0.z, p0.x, p1.x, remapGaps(o, F, d, true, U));
    else B.wall("z", p0.x, p0.z, p1.z, remapGaps(o, F, d, true, U));
  }
  // wall along the depth at lateral t (runs along d)
  function wallAlong(B, U, F, t, d0, d1, o) {
    const p0 = F.P(d0, t), p1 = F.P(d1, t);
    if (U.alongX) B.wall("z", p0.x, p0.z, p1.z, remapGaps(o, F, t, false, U));
    else B.wall("x", p0.z, p0.x, p1.x, remapGaps(o, F, t, false, U));
  }
  // gaps are authored in the frame (t for an across wall, d for an along wall).
  // A gap's door leaf is authored in the frame too — {hinge: which end of the
  // gap (+1 = the high d/t end), side: which way it swings (+d / +t)} — and is
  // turned into the wall's world terms here, where the d axis may run backwards.
  function remapGaps(o, F, fixed, across, U) {
    if (!o || !o.gaps) return o;
    const out = Object.assign({}, o);
    const dirSign = (U.alongX ? U.inZ : U.inX) < 0 ? -1 : 1;
    out.gaps = o.gaps.map(function (g) {
      const p = across ? F.P(fixed, g.c) : F.P(g.c, fixed);
      const c = across ? (U.alongX ? p.x : p.z) : (U.alongX ? p.z : p.x);
      const r = { c: c, w: g.w, h: g.h };
      if (g.leaf) r.leaf = across
        ? { hinge: g.leaf.hinge, side: g.leaf.side * dirSign, color: g.leaf.color }
        : { hinge: g.leaf.hinge * dirSign, side: g.leaf.side, color: g.leaf.color };
      return r;
    });
    return out;
  }
  const COATS = [0x2c3440, 0x4a3b2c, 0x3b4636, 0x5a2e2e, 0x7a6a50, 0x23262b];

  // A POTTED PLANT is the kit's F.planter (one plant for every interior in
  // the game): a snake plant on a sill, a ficus in a living-room corner.
  function plant(B, x, z, y, big, salt) {
    return B.furn("planter", x, z, (Math.round(salt || 0) & 3) * Math.PI / 2,
      { atY: y, kind: big ? "tree" : "snake", s: big ? 0.82 : 0.55 });
  }
  const ART = [0x5a7a9a, 0xb87a4a, 0x3a5a4a, 0x9a4a4a, 0xc8a86a, 0x4a4a6a, 0x7a8a6a];

  // a beech high chair: four splayed legs and their rungs, a seat at 0.55 between low arms, a back of slats, a tray on the arms. LOOSE
  // (B.loose: a 5 kg chair you knock flat), drawn in its own frame: x across
  // (the frame's t), z toward the tray (+d), y from the floor (box centres)
  function highChairParts(box) {
    const c = 0xb98a58, dk = 0xa67a4c, R = { round: 0.008 };
    const leg = function (a, b, y) { const k = 1 - y / 0.56; return [a * (0.155 + 0.065 * k), y, b * (0.15 + 0.09 * k)]; };
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) { if (box.tube) box.tube([leg(a, b, 0), leg(a, b, 0.56)], [0.013, 0.018], c, 6); else box(a * 0.19, 0.28, b * 0.2, 0.035, 0.56, 0.035, c); }
      const p = leg(a, 1, 0.2), q = leg(a, -1, 0.2); box(p[0], 0.2, (p[2] + q[2]) / 2, 0.02, 0.026, p[2] - q[2], dk);
      box(a * 0.155, 0.8, -0.165, 0.03, 0.5, 0.026, c, R); box(a * 0.155, 0.735, 0.0, 0.03, 0.026, 0.33, c, R); box(a * 0.155, 0.65, 0.135, 0.024, 0.16, 0.024, c);
    }
    { const p = leg(1, 1, 0.24); box(0, 0.24, p[2], p[0] * 2, 0.026, 0.06, dk, R); const q = leg(1, -1, 0.3); box(0, 0.3, q[2], q[0] * 2, 0.026, 0.02, dk); }
    box(0, 0.57, 0, 0.34, 0.026, 0.34, c, R); box(0, 0.592, 0.0, 0.27, 0.022, 0.27, 0xd9c9a4, { soft: 0.01 });
    for (const y of [0.72, 0.84, 0.99]) box(0, y, -0.165, 0.285, y > 0.9 ? 0.09 : 0.05, 0.016, c, y > 0.9 ? R : null);
    box(0, 0.76, 0.2, 0.42, 0.018, 0.23, 0xe9e4d8, R); for (const a of [-1, 1]) box(a * 0.205, 0.775, 0.2, 0.012, 0.018, 0.23, 0xe9e4d8); box(0, 0.775, 0.31, 0.42, 0.018, 0.012, 0xe9e4d8);
  }
  function highChair(B, F, d, t) {
    const p = F.P(d, t), yaw = F.yaw(1, 0);
    if (B.loose && B.loose("highchair", p.x, p.z, yaw, highChairParts, { mass: 5 })) return;
    // no loose pieces: static, and SOLID (it used to be neither)
    const sn = Math.sin(yaw), cs = Math.cos(yaw);
    highChairParts(function (x, y, z, w, h, dd, col) {
      const wx = p.x + x * cs + z * sn, wz = p.z - x * sn + z * cs;
      const sw = Math.abs(cs) > 0.5;
      B.box(wx, B.fy + y, wz, sw ? w : dd, h, sw ? dd : w, col);
    });
    B.solid(p.x - 0.25, p.x + 0.25, p.z - 0.25, p.z + 0.25, B.fy, B.fy + 1.02);
  }

  /* ========================================================================
     THE BATHROOM — WC on the corridor wall, a basin and mirror cabinet on the
     hall wall, a shower in the far corner. The door opens IN and stands
     against the far wall when that wall is clear of the shower.
     ======================================================================== */
  function drawBath(B, U, F, plan, L) {
    const bt = plan.bath, sB = plan.sB, fy = B.fy, tin = bt.tWall + sB * 0.06, dEnd = bt.d1 - 0.06, bw = Math.abs(bt.tEdge - tin), door = bt.doorW || 0.96, back = sB < 0 ? "hi" : "lo", CH = L.metal;
    const R = { d0: 0, d1: dEnd, t0: Math.min(tin, bt.tEdge), t1: Math.max(tin, bt.tEdge) }, shW = Math.min(0.9, bw * 0.5), shD = Math.min(1.0, bt.d1 - 0.3), leafIn = bw - shW - door > 0.04;
    const walls = { front: {}, back: {} }, far = back === "lo" ? "hi" : "lo", glass = FP.panes(B, F, R, far).map(function (q) { return Object.assign(q, { y0: Math.max(q.y0, fy + 1.3) }); }).filter(function (q) { return q.y1 - q.y0 > 0.3; });
    walls[back] = { holes: [{ a0: bt.doorD - door / 2, a1: bt.doorD + door / 2, y0: fy - 1, y1: B.y0 + 2.05, door: true }] }; walls[far] = { holes: glass };
    FP.shell(B, F, R, { cls: L.cls, trim: L.trim, paint: L.bathPaint, floor: L.bathFloor, ceil: L.ceil, crown: null, tile: { mat: "subway", tint: L.bathTile, h: 1.25 }, walls: walls });
    const wall = function (d, t, dd, dt) { return L.pen(d, t, dd, dt).at(0, 0.012); };
    if (leafIn) FP.leaf(L.pen(bt.doorD + door / 2 - 0.03, tin + sB * (door / 2 + 0.012), -1, 0), 0, 0, door - 0.05, 2.02, L.door, sB);
    // the shower: its mixer on the party wall, the way in from the WC's end
    FP.shower(FP.penAt(B, F, dEnd, bt.tEdge, 0, -sB, -1, 0).at(0.012, 0.012), shD, shW, { open: "x", tile: L.bathTile, metal: CH });
    const wcT = Math.max(0.45, Math.min(0.72, bw - 0.4));
    FP.toilet(B, F, tin + sB * wcT, H(U.n | 0, 5, 0x7C1) < 0.3);
    FP.paper(wall(0, tin + sB * (wcT > 0.6 ? wcT - 0.36 : wcT + 0.34), 1, 0), 0, 0.7);
    const vw = 0.6, vd = Math.min(1.05, bt.doorD - door / 2 - 0.1 - vw / 2);
    if (vd > 0.66) {
      const f = wall(vd, tin, 0, sB);
      FP.basin(f, 0, vw, L.cls ? "mid" : "poor", { kind: L.cls ? "cabinet" : H(U.n | 0, 6, 0x7C1) < 0.5 ? "pedestal" : "cabinet", seed: L.salt }); FP.mirrorCab(f, 0, 1.56, L.cls ? 0.58 : 0.46, L.cls ? 0.68 : 0.56, CH);
      const p = F.P(vd, tin); B.loot(p.x, p.z, "medicine"); f.lamp(0, 1.98, 0.2, { r: 2.2, i: 0.3, rect: L.lit(R) });
    }
    const trD = bt.d1 - 0.07 - shD - 0.35, dry = !glass.some(function (q) { return q.a1 > trD - 0.35 && q.a0 < trD + 0.35; });
    if (trD > 0.75 && dry) FP.towelRail(wall(trD, bt.tEdge, 0, -sB), 0, 1.16, 0.52, L.towel, null, CH);
    L.mat(dEnd - shD - 0.3, bt.tEdge - sB * (shW / 2 + 0.06), 0.42, Math.min(0.68, bw - 0.5), L.towel);
    const m = F.P(dEnd / 2, (R.t0 + R.t1) / 2); B.light(m.x, m.z, { kind: "dome", r: 3.2, i: 0.7, rect: L.lit(R) });
    if (glass.length) L.blinds(R, far, glass);
  }

  /* ========================================================================
     HOW A FLAT IS DONE UP, by who has it: cls 0 a landlord's paint and vinyl,
     1 a home kept up.
     ======================================================================== */
  const FLAT = {
    tidy: { cls: 1, floor: [["wood", 0xd4defc], ["wood", 0xe6e0e4], ["wood", 0xa9a4b4]], cloth: 1, rug: ["persian", "bordered", "lattice"] },
    family: { cls: 1, floor: [["wood", 0xc4bccb], ["wood", 0xe6e0e4], ["vinyl", 0xc9b28a]], cloth: 1, rug: ["kilim", "bordered"] },
    elder: { cls: 1, floor: [["rug", 0xa39178], ["rug", 0x8d9482], ["wood", 0xa9a4b4]], cloth: 1, rug: ["persian"] },
    messy: { cls: 0, floor: [["vinyl", 0xb7b29c], ["vinyl", 0xbf9f7c]], cloth: 0, rug: ["bordered", "kilim"] },
    student: { cls: 0, floor: [["vinyl", 0xc9b28a], ["wood", 0x9c9288]], cloth: 0, rug: ["kilim", "lattice"] },
    dealer: { cls: 0, floor: [["wood", 0x9c9288], ["vinyl", 0x8f8a80]], cloth: 0, rug: ["bordered"] },
  };
  const CURTAIN = [[0xc3a878, 0x97a29a, 0x7a6552, 0xb39a86], [0xe2d6bd, 0xcfd6d4, 0x8ea39a, 0xd9c9a6, 0x6f8494, 0xb8bfb6]];
  function lookOf(B, U, F, plan, salt) {
    const id = FLAT[plan.tenant] ? plan.tenant : "tidy", S = FLAT[id], fy = B.fy, cls = S.cls, pick = function (L, s) { return L[Math.min(L.length - 1, (H(salt * 1.7 + s, salt - s * 0.6, 0x7F10 + s) * L.length) | 0)]; };
    const L = {
      id: id, cls: cls, salt: salt, pick: pick, paint: FP.mixHex(plan.paint, plan.accent, cls ? 0.16 : 0.08), ceil: cls ? 0xf7f4ec : 0xeae4d4, trim: cls ? 0xf4f0e6 : 0xe2dac8, door: cls ? 0xf1ede2 : 0xddd4c0,
      floor: pick(S.floor, 1), kitchen: pick(cls ? [["tile", 0xd8c0a2], ["tile", 0xe6e1d6], ["checker", 0xeeeae0]] : [["vinyl", 0xc9c2ac], ["checker", 0xdcd6c6], ["vinyl", 0xb4bcae]], 2),
      bathFloor: pick(cls ? [["tile", 0xffffff], ["checker", 0xf4f1ea], ["tile", 0xc4ccca]] : [["checker", 0xe2ddd0], ["vinyl", 0xc6cfc4]], 3), bathTile: pick(cls ? [0xffffff, 0xdfe8e4, 0xe9e2d2, 0xcfdde2] : [0xf4f0e2, 0xe6ddc4], 4), bathPaint: pick([0xdfe6e2, 0xe9e2d2, 0xd3dde0, 0xe4d9cc], 5),
      metal: cls ? 0xcdd2d6 : 0xb7bab8, towel: pick([0x4a7a8c, 0xb8684a, 0x6f8a6a, 0xe6dfd0, 0x8a4a5a, 0xd0a24a], 6), rug: pick(S.rug, 7), curtain: pick(CURTAIN[S.cloth], 8), shade: pick([0xefe3c8, 0xe6d3ae, 0xd8c9b0, 0xb9c2b4], 9), rod: cls ? pick([0xb8924a, 0x33312e, 0x7a5636], 10) : 0x8f908e,
    };
    L.lit = function (R) { const a = F.P(R.d0, R.t0), b = F.P(R.d1, R.t1); return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) }; };
    // on a wall at (d, t), out toward (dd, dt): +x runs up the free axis, in the frame's own metres past the point
    L.pen = function (d, t, dd, dt) { return FP.penAt(B, F, d, t, dd, dt, dd ? 0 : 1, dd ? 1 : 0); };
    L.rugAt = function (d, t, sd, st, kind, tint) { const p = F.P(d, t); FP.rug(B, p.x, p.z, F.wx(sd, st), F.wz(sd, st), kind || L.rug, tint == null ? plan.rug : tint); };
    L.mat = function (d, t, sd, st, col) { const p = F.P(d, t); FP.mat(B, p.x, p.z, F.wx(sd, st), F.wz(sd, st), col); };
    L.on = function (R, side) { return side === "front" ? L.pen(R.d0, 0, 1, 0) : side === "back" ? L.pen(R.d1, 0, -1, 0) : side === "lo" ? L.pen(0, R.t0, 0, 1) : L.pen(0, R.t1, 0, -1); };
    L.blinds = function (R, side, W) { const f = L.on(R, side); for (const q of W) if (q.a1 - q.a0 > 0.3) FP.blind(f, q.a0 + 0.02, q.a1 - 0.02, q.y0 - fy, q.y1 - fy, 0.28 + 0.3 * H(salt, q.a0, 0x3B1), L.cls ? FP.mixHex(L.curtain, 0xf4efe2, 0.5) : 0xe6dcc4, L.cls || (salt | 0) & 1 ? "roller" : "slats"); };
    return L;
  }

  /* ========================================================================
     THE FLAT, BUILT
     ======================================================================== */
  function drawUnit(B, U) { const it = unitSteps(B, U); while (!it.next().done); }
  // (a room at a time: the first flat of a kind draws its rugs and turns its chair legs, a tenth of a second on a phone)
  function* unitSteps(B, U) {
    const plan = U.plan || CBZ.fitoutUnitPlan(U, 0);
    if (!plan) return;
    const F = plan.F || frame(U);
    const D = F.D, tLo = F.tLo, tHi = F.tHi, tM = (tLo + tHi) / 2, sB = plan.sB, sK = plan.sK, bt = plan.bath, br = plan.bedroom;
    const fy = B.fy, y0 = B.y0, ceil = B.ceil, top = ceil - fy, T = FP.things;
    const isPlayerTenant = !!U.playerTenant;
    const cleared = isPlayerTenant || (CBZ.fitoutRoomCleared && CBZ.fitoutRoomCleared(B, "u:" + U.id));
    const salt = (U.n | 0) * 7.1 + (U.floor | 0), L = lookOf(B, U, F, plan, salt), wood = plan.wood;
    const whole = L.lit({ d0: 0, d1: D, t0: tLo, t1: tHi });
    // every fixture in this flat lights THIS flat: light does not walk through
    // a party wall into next door (and the bake only tests what can reach).
    const B0 = B;
    B = Object.assign({}, B0, {
      light: function (x, z, o) { o = Object.assign({ shade: L.shade }, o || {}); if (!o.rect) o.rect = whole; return B0.light(x, z, o); },
      lamp: function (x, z, y, o) { o = Object.assign({}, o || {}); if (!o.rect) o.rect = whole; return B0.lamp(x, z, y, o); },
    });
    const light = function (d, t, o) { const p = F.P(d, t); B.light(p.x, p.z, o); };

    yield;
    // ---- THE ROOMS: the hall beside the bath, the big room, the bedroom ------------
    const MAIN = { d0: bt ? bt.d1 + 0.06 : 0, d1: br ? br.d - 0.06 : D, t0: tLo, t1: tHi }, BED = br ? { d0: br.d + 0.06, d1: D, t0: tLo, t1: tHi } : null, tH = bt ? bt.tWall - sB * 0.06 : 0;
    const HALL = bt ? { d0: 0, d1: MAIN.d0, t0: Math.min(tH, plan.edgeK), t1: Math.max(tH, plan.edgeK) } : null, bathSide = sB < 0 ? "lo" : "hi", kitSide = sB < 0 ? "hi" : "lo", doorTop = y0 + 2.05;
    const entry = { a0: -0.57, a1: 0.57, y0: fy - 1, y1: y0 + 2.16, door: true }, S = { cls: L.cls, trim: L.trim, paint: L.paint, floor: null, ceil: null }, glass = {};
    const look = function (R, name, side) { const W = FP.panes(B, F, R, side); if (W.length) glass[name + side] = { R: R, side: side, W: W }; return { holes: W }; };
    const nk = plan.nook, NOOK = nk ? { d0: 0, d1: MAIN.d0, t0: nk.t0, t1: nk.t1 } : null, eS = plan.edgeS;
    const wetR = bt ? { d0: 0, d1: bt.d1 - 0.06, t0: Math.min(bt.tWall + sB * 0.06, bt.tEdge), t1: Math.max(bt.tWall + sB * 0.06, bt.tEdge) } : null;
    if (bt) {
      const door = bt.doorW || 0.96, gap = { c: bt.doorD, w: door, h: 2.05 };
      wallAlong(B, U, F, bt.tWall, 0.02, bt.d1, { gaps: [gap], tint: L.paint, noCasing: true, noSkirt: true });
      wallAcross(B, U, F, bt.d1, Math.min(bt.tWall, bt.tEdge) - (sB < 0 ? nk ? 0.12 : 0 : 0.06), Math.max(bt.tWall, bt.tEdge) + (sB < 0 ? 0.06 : nk ? 0.12 : 0), { tint: L.paint, noCasing: true, noSkirt: true });
      if (nk) {                                          // the alcove beside it: open to the room, a wall to the bath and one to the corridor
        wallAlong(B, U, F, bt.tEdge + sB * 0.06, 0.02, bt.d1, { tint: L.paint, noCasing: true, noSkirt: true });
        const w = { front: {} }; w[bathSide] = look(NOOK, "nook", bathSide); w[kitSide] = {}; FP.shell(B, F, NOOK, Object.assign({ walls: w }, S));
      }
      FP.lining(L.pen(0, bt.tWall, 0, 1), bt.doorD - door / 2, bt.doorD + door / 2, doorTop - fy, 0.12, L.trim);
      const wh = { front: { holes: [entry] } }; wh[bathSide] = { holes: [{ a0: bt.doorD - door / 2, a1: bt.doorD + door / 2, y0: fy - 1, y1: doorTop, door: true }] }; wh[kitSide] = look(HALL, "hall", kitSide);
      FP.shell(B, F, HALL, Object.assign({ walls: wh }, S));
      drawBath(B, U, F, plan, L);
    }
    const wm = { lo: look(MAIN, "main", "lo"), hi: look(MAIN, "main", "hi") }, bedGap = br ? { a0: br.gapT - br.gapW / 2, a1: br.gapT + br.gapW / 2, y0: fy - 1, y1: doorTop, door: true } : null;
    wm.front = bt ? { a0: Math.min(tH, nk ? bt.tEdge + sB * 0.12 : bt.tEdge), a1: Math.max(tH, nk ? bt.tEdge + sB * 0.12 : bt.tEdge) } : { holes: [entry] }; wm.back = br ? { holes: [bedGap] } : look(MAIN, "main", "back");
    FP.shell(B, F, MAIN, Object.assign({ walls: wm }, S));
    if (br) {
      wallAcross(B, U, F, br.d, tLo, tHi, { gaps: [{ c: br.gapT, w: br.gapW, h: 2.05 }], tint: L.paint, noCasing: true, noSkirt: true });
      FP.lining(L.pen(br.d, 0, 1, 0), bedGap.a0, bedGap.a1, doorTop - fy, 0.12, L.trim);
      // the door opens INTO the bedroom and stands against the party-wall side
      FP.leaf(L.pen(br.d + 0.072 + br.gapW / 2, br.gapT + sK * (br.gapW / 2 - 0.03), 0, -sK), 0, 0, br.gapW - 0.05, 2.02, L.door, 1);
      FP.shell(B, F, BED, Object.assign({}, S, { paint: FP.mixHex(plan.paint, plan.linen, 0.22), ceil: L.ceil, walls: { front: { holes: [bedGap] }, back: look(BED, "bed", "back"), lo: look(BED, "bed", "lo"), hi: look(BED, "bed", "hi") } }));
      light((br.d + D) / 2, tM, { kind: "dome", r: 4.2, i: 0.55, rect: L.lit(BED) });
    }

    yield;
    // ---- FLOORS: the flat's own right through, ceramic in the bath and at the kitchen
    const kt = plan.kitchen, wetK = kt && (L.floor[0] !== "vinyl" || L.kitchen[0] !== "vinyl"), kr = wetK ? { d0: 0, d1: Math.min(kt.d1 + 0.2, D), t0: 0, t1: 0 } : null, holes = B.holes().slice(), up = B.holes("ceil").slice();
    if (kr) { const e = kt.tFront - (kt.behindBath ? sB : sK) * 0.7, q = bt && !kt.behindBath && Math.abs(tH - e) < 0.5 ? tH : e; kr.t0 = Math.min(kt.tEdge, q); kr.t1 = Math.max(kt.tEdge, q); if (kt.behindBath) kr.d0 = MAIN.d0; }
    if (wetR) { holes.push(L.lit(wetR)); up.push(L.lit(wetR)); } if (br) up.push(L.lit(BED));
    if (kr) {
      const Q = L.lit(kr); FP.slab(B, Q, fy, L.kitchen[0], L.kitchen[1], { holes: B.holes().concat(wetR ? [L.lit(wetR)] : []) }); holes.push(Q);
      // a metal strip where the boards meet the tile
      const edge = function (d0, d1, t0, t1) { const a = F.P((d0 + d1) / 2, (t0 + t1) / 2); B.box(a.x, fy + 0.004, a.z, F.wx(Math.max(0.03, d1 - d0), Math.max(0.03, t1 - t0)), 0.008, F.wz(Math.max(0.03, d1 - d0), Math.max(0.03, t1 - t0)), 0xb9a878); };
      edge(kr.d1, kr.d1, kr.t0, kr.t1); const q = kt.tEdge === kr.t0 ? kr.t1 : kr.t0, a = bt && Math.abs(q - tH) < 0.02 ? MAIN.d0 : kr.d0; if (kr.d1 - a > 0.1) edge(a, kr.d1, q, q);
    }
    FP.slab(B, whole, fy, L.floor[0], L.floor[1], { holes: holes, turn: U.alongX ? false : true });
    FP.slab(B, whole, ceil - 0.01, "plaster", L.ceil, { down: true, holes: up });
    if (bt) { const p = F.P(bt.doorD, bt.tWall), w = bt.doorW || 0.96; B.box(p.x, fy + 0.007, p.z, F.wx(w, 0.13), 0.014, F.wz(w, 0.13), L.cls ? 0xe4ded2 : 0xb9a878, L.cls ? { mat: "stone" } : null); }

    yield;
    // ---- THE KITCHEN, or a guest room's entry -------------------------------------
    if (kt) { FP.kitchen(B, U, F, plan, salt); if (!kt.behindBath && kt.d1 > 2.4) FP.wallClock(L.pen(0, 0, 1, 0), sK * Math.min(0.95, Math.abs(plan.edgeK) - 0.2), Math.min(2.3, top - 0.25), 0.26, L.cls ? 0x3f6076 : 0x2a2a2c); }
    else if (U.hotel && bt) {
      const kT = plan.edgeK, d1 = Math.min(bt.d1 - 0.15, 2.4);
      if (d1 > 1.6 && Math.abs(kT) >= 1.1) {
        const dc = 0.85, f = L.pen(dc, kT, 0, -sK), g = f.at(0, 0.25), p = f.P(0, 0.25);
        B.furn("credenza", p.x, p.z, F.yaw(0, -sK), { len: 1.1, h: 0.78, deep: 0.46, n: 2, tone: { wood: wood } });
        FP.mirror(f, 0, 1.5, 0.82, 0.8, { frame: "wood" });
        FP.tableLamp(B, g.P(0.38, 0).x, g.P(0.38, 0).z, fy + 0.78, { r: 2.2, i: 0.34, shade: L.shade });
        g.put({ round: 0.008 }, -0.16, 0.79, 0, 0.5, 0.02, 0.3, 0x4b3930, { mat: "grain" }); T.kettle(g, -0.3, 0.8, -0.02, 0xc9cdd0); for (const e of [-1, 1]) T.mug(g, -0.12, 0.8, e * 0.07, salt, { col: 0xf2efe6 }); T.bottle(g, 0.02, 0.8, -0.05, 0x9fc0c8, 0.24, { label: 0xe9f0f0 });
        // the luggage rack: two folding frames and their straps, a case on it as often as not
        const rc = Math.min(bt.d1 - 0.34, dc + 1.0);
        if (rc - 0.32 > dc + 0.6) {
          const q = L.pen(rc, kT, 0, -sK), M = { mat: "grain" };
          for (const e of [-1, 1]) { q.tube([[e * 0.27, 0.01, 0.12], [e * 0.27, 0.5, 0.48]], 0.012, 0x6a5038, { seg: 6 }); q.tube([[e * 0.245, 0.01, 0.48], [e * 0.245, 0.5, 0.12]], 0.012, 0x6a5038, { seg: 6 }); q.bar(0, 0.5, e < 0 ? 0.12 : 0.48, 0.58, 0.026, 0x6a5038, M); q.bar(0, 0.06, e < 0 ? 0.16 : 0.44, 0.54, 0.018, 0x6a5038, M); }
          for (const e of [-0.16, 0, 0.16]) q.put({ round: 0.002 }, e, 0.514, 0.3, 0.055, 0.005, 0.4, 0x2a2a30);
          if (B.h(rc, salt, 0xc45) < 0.65) { q.put({ round: 0.03 }, 0, 0.64, 0.3, 0.56, 0.24, 0.36, 0x354454); q.put({ round: 0.002 }, 0, 0.64, 0.3, 0.563, 0.008, 0.363, 0xb7ae95); for (const e of [-1, 1]) q.put({ round: 0.004 }, e * 0.19, 0.64, 0.483, 0.03, 0.05, 0.01, 0xb8924a); q.tube([[-0.09, 0.64, 0.482], [-0.08, 0.66, 0.52], [0.08, 0.66, 0.52], [0.09, 0.64, 0.482]], 0.009, 0x25262b, { seg: 5 }); }
          q.solid(-0.29, 0.29, 0.1, 0.5, 0.52);
        }
      }
    }

    if (plan.wide) {
      // (the kitchen has a frame of its own here: its run goes with t, its back is the door's wall)
      const w = plan.wide, s = w.s, Q = { P: function (d, t) { return F.P(t, s * d); }, yaw: function (dd, dt) { return F.yaw(dt, s * dd); }, wx: function (sd, st) { return F.wx(st, sd); }, wz: function (sd, st) { return F.wz(st, sd); } };
      FP.kitchen(B, U, Q, Object.assign({}, plan, { sK: -1, sB: 1, kitchen: { d0: w.d0, d1: w.d1, tEdge: 0, tFront: 0.62 } }), salt);
      if (!cleared) {
        // (along the wall: the run, then the set and the wardrobe on the bed's side; along the window: the table, a chair to sit in, the bed)
        const kR = Math.abs(plan.edgeK), bR = Math.abs(plan.edgeB), tT = w.end && bR < 4.8 ? sK * Math.min(kR - 0.95, 1.1) : s * (w.end ? 1.5 : Math.min(kR - (kR > 3.3 ? 1.75 : 1.05), 2.1)), p = F.P(D - 0.56, tT), g = L.pen(D - 0.56, tT, 0, 1).at(0, 0, 0, 0.74), aT = w.end ? sB * (bR - 2.95) : plan.edgeK - sK * 0.5, tvT = w.end ? w.d1 + 0.6 : 1.32, wl = Math.min(1.2, bR - tvT - 0.62);
        B.furn("table", p.x, p.z, F.yaw(0, 1), { len: 0.9, deep: 0.75, seats: 2, tone: { wood: wood, cloth: plan.sofa } }); if (L.id === "elder" || L.id === "tidy") T.vase(g, 0, 0, 0, salt, { h: 0.17 }); else T.bowl(g, 0, 0, 0, salt); T.mug(g, 0.26, 0, 0.2, salt);
        light(D - 0.56, tT, { kind: "pendant", drop: 0.85, r: 2.8, i: 0.42, style: "cone", shade: plan.accent });
        if (Math.abs(aT - tT) > 1.35 && Math.abs(aT) > 1.2) { const q = F.P(D - 0.52, aT), c = B.furn("armchair", q.x, q.z, F.yaw(-1, 0), { tone: { cloth: plan.sofa, pillow: plan.accent } }); if (c && c.seats && c.seats[0] && c.seats[0].rec) U._sofaSeats = c.seats.slice(); }
        if (bR - tvT > 0.7) { const tv = F.P(0.22, sB * tvT); FP.drawTV(B, tv.x, tv.z, F.yaw(1, 0), 1.0, { wood: wood }); }
        if (wl > 0.6) { const q = F.P(0.31, plan.edgeB - sB * (wl / 2 + 0.04)); if (B.furn("wardrobe", q.x, q.z, F.yaw(1, 0), { len: wl, h: 2.05, deep: 0.56, tone: { wood: wood } })) B.loot(q.x, q.z, "closet"); }
        L.rugAt(1.36, sB * (bR - 2.4), 0.95, 1.7); if (!glass["main" + kitSide] && !w.end) FP.frameArt(B, F, U, D * 0.6, fy + 1.6, plan.edgeK, 0.62, 0.8, false, -sK, salt);
      }
    }

    yield;
    // ---- BEDROOM ----------------------------------------------------------------
    const bed = plan.bed, tidy = L.id !== "messy" && L.id !== "student";
    if (bed && !cleared) {
      if (br) {
        const headD = br.d + 0.3;
        for (const s2 of [-1, 1]) {
          const nt = bed.t + s2 * (bed.wide / 2 + 0.3);
          if (nt < tLo + 0.24 || nt > tHi - 0.24) continue;
          // Keep the inside corner of the bedroom doorway clear. A stand
          // here can trap a body in the short gap before the wardrobe.
          if (s2 === sK && Math.abs(nt - br.gapT) < 1.02) continue;
          const ty = FP.nightstand(B, F, headD, nt, wood, 1, 0), lp = F.P(headD - 0.04, nt);
          FP.tableLamp(B, lp.x, lp.z, ty, { rect: L.lit(BED), shade: L.shade });
          if (s2 === 1) T.books(L.pen(headD, nt, 1, 0).at(0, 0, 0, ty - fy), 0.02, 0, 0.14, salt, { n: 2 });
        }
        const rugW = Math.min(bed.wide + 1.0, tHi - tLo - 0.3), rugT = Math.max(tLo + rugW / 2 + 0.05, Math.min(tHi - rugW / 2 - 0.05, bed.t));
        if (L.floor[0] !== "rug") L.rugAt(bed.d + 0.4, rugT, 1.6, rugW, L.cls ? "bordered" : "kilim", FP.mixHex(plan.linen, 0xe6ddc8, 0.4));
        // a wardrobe on the kitchen-side party wall, clear of the bed and the door
        const wT = plan.edgeK - sK * 0.31, bedEdge = bed.t + sK * bed.wide / 2;
        if ((wT - sK * 0.31 - bedEdge) * sK > 0.91 && !glass["bed" + kitSide]) {
          const wd0 = br.d + 1.0, wd1 = Math.min(D - 0.3, wd0 + 1.4), wp = F.P((wd0 + wd1) / 2, wT);
          if (wd1 - wd0 > 0.9 && B.furn("wardrobe", wp.x, wp.z, F.yaw(0, -sK), { len: wd1 - wd0, h: 2.1, deep: 0.6, tone: { wood: wood } })) B.loot(wp.x, wp.z, "closet");
        }
        FP.frameArt(B, F, U, BED.d0, fy + 1.62, bed.t, Math.min(1.0, bed.wide * 0.62), 0.62, true, 1, salt);
      } else if (nk) {
        // the alcove: a stand with its lamp where the bed leaves room, a rug at its foot, a picture over its head
        for (const s2 of [-1, 1]) {
          const nt = bed.t + s2 * (bed.wide / 2 + 0.27); if (nt < nk.t0 + 0.23 || nt > nk.t1 - 0.23) continue;
          const ty = FP.nightstand(B, F, 0.26, nt, wood, 1, 0), lp = F.P(0.22, nt); FP.tableLamp(B, lp.x, lp.z, ty, { r: 2.2, i: 0.36, shade: L.shade });
        }
        FP.frameArt(B, F, U, 0, fy + 1.62, bed.t, Math.min(0.9, bed.wide * 0.62), 0.6, true, 1, salt);
        light(nk.d1 * 0.62, (nk.t0 + nk.t1) / 2, { kind: "dome", r: 3.6, i: 0.4, rect: L.lit(NOOK) });
      } else if (plan.nightstand != null) {
        const ntT = plan.edgeB - sB * 0.25, ty = FP.nightstand(B, F, plan.nightstand, ntT, wood, 0, -sB), lp = F.P(plan.nightstand, ntT + sB * 0.04);
        FP.tableLamp(B, lp.x, lp.z, ty, { r: 2.2, i: 0.36, shade: L.shade });
      }
      // WHAT IS UNDER THE MATTRESS
      const lootP = F.P(bed.d, bed.t);
      B.loot(lootP.x, lootP.z, "mattress");
      if (!tidy) {                                       // what he took off last night, where it fell
        const f = L.pen(bed.d + (br ? 1.35 : 0), bed.t + sK * (bed.wide / 2 + 0.3), 1, 0);
        [[0, 0.035, 0, 0.46, 0.07, 0.36, 0x4a5a7a, 0.3], [0.1, 0.075, -0.06, 0.34, 0.06, 0.26, 0x2a2a2e, -0.5], [-0.12, 0.07, 0.07, 0.3, 0.05, 0.22, 0xb8b0a0, 1.1]].forEach(function (q) { f.put({ pillow: 1 }, q[0], q[1], q[2], q[3], q[4], q[5], q[6], { mat: "uph", turn: q[7] }); });
      }
    }

    yield;
    // ---- BEHIND THE SOFA, in a flat with an alcove: the table at the window, a wardrobe and the books on the party wall ------
    if (nk && !cleared) {
      const end = br ? MAIN.d1 : D, tN = (nk.t0 + nk.t1) / 2, face = F.yaw(0, -sB), panes = [glass["nook" + bathSide], glass["main" + bathSide]];
      const free = function (a, b) { return !panes.some(function (G) { return G && G.W.some(function (q) { return q.a1 > a - 0.05 && q.a0 < b + 0.05; }); }); };
      const table = nk.w >= 2.15 && end - MAIN.d0 > 1.9, dT = end - (br ? 0.95 : 0.6), last = table ? dT - 0.5 : end - 0.2;
      if (table) {
        const p = F.P(dT, tN), g = L.pen(dT, tN, 0, 1).at(0, 0, 0, 0.74), cl = L.pick([0x7a5b42, 0x5f7a6a, 0x3f566b, plan.sofa], 14);
        B.furn("table", p.x, p.z, F.yaw(0, 1), { len: 0.9, deep: 0.75, seats: 2, tone: { wood: wood, cloth: cl } });
        if (L.id === "student") FP.drawLaptop(B, p.x, p.z, fy + 0.745); else if (L.id === "elder" || L.id === "tidy") T.vase(g, 0, 0, 0, salt, { h: 0.17 }); else T.bowl(g, 0, 0, 0, salt);
        T.mug(g, 0.26, 0, 0.2, salt); light(dT, tN, { kind: "pendant", drop: 0.85, r: 2.8, i: 0.42, style: "cone", shade: plan.accent });
      }
      let d = bed && !br ? MAIN.d0 + 0.6 : 0.15;         // (past the foot of the bed)
      if (!br) {                                         // a wardrobe past its foot
        const w = Math.min(1.2, last - d), c = d + w / 2, p = F.P(c, plan.edgeB - sB * 0.31);
        if (w > 0.85 && free(c - w / 2, c + w / 2) && B.furn("wardrobe", p.x, p.z, face, { len: w, h: 2.05, deep: 0.56, tone: { wood: wood } })) { B.loot(p.x, p.z, "closet"); d += w + 0.15; }
      }
      for (let i = 0; i < (br ? 2 : 1) && last - d > 1.05; i++, d += 1.1) if (free(d, d + 1)) { const p = F.P(d + 0.5, plan.edgeB - sB * 0.17); B.furn("bookcase", p.x, p.z, face, { len: 1.0, h: L.id === "elder" || L.id === "student" ? 2.0 : 1.5, deep: 0.3, seed: (salt | 0) + i, tone: { wood: wood } }); }
      if (last - d > 0.8 && free(d, d + 0.8)) { FP.frameArt(B, F, U, d + 0.42, fy + 1.6, plan.edgeB, 0.62, 0.8, false, -sB, salt + 3); if (last - d > 1.2) { const q = F.P(d + 0.42, plan.edgeB - sB * 0.38); plant(B, q.x, q.z, fy, true, salt + 1); } }
      L.rugAt((MAIN.d0 + (table ? dT - 0.6 : end)) / 2, tN - sB * 0.1, Math.max(0.9, Math.min(2.2, (table ? dT - 0.6 : end) - MAIN.d0 - 0.5)), Math.min(1.5, nk.w - 0.7));
    }

    yield;
    // ---- LIVING -------------------------------------------------------------------
    const V = plan.living, roomy = V && V.d1 - V.d0 > 1.13;
    if (roomy && !cleared) {
      const run = V.d1 - V.d0, len = Math.min(2.2, run - (nk ? 1.05 : 0.18)), W2 = nk ? Math.abs(plan.edgeK - eS) : tHi - tLo;       // (an alcove: past the sofa's end to it)
      // A little asymmetry only where there really is room for it.
      const sofaD = nk ? V.d1 - Math.max(0.45, len / 2) - (br ? 0.85 : run > 3.6 ? (run - len) * 0.3 : 0.05) : (V.d0 + V.d1) / 2 + (kt && !kt.behindBath ? Math.min(0.5, (run - len) * 0.24) : 0), sideGlass = nk ? null : glass["main" + bathSide];
      const cloth = L.pick(L.cls ? [0x5f7a6a, 0x3f566b, 0xb7a68c, 0x9c5238, 0x6e6a66, plan.sofa] : [0x7a5b42, 0x5f6b5a, 0x6b6474, plan.sofa], 11), cushion = L.pick([0xd9a441, 0xc8794a, 0x4f7480, 0xe4d3b0, 0x8f4a3c], 12);
      if (W2 >= 3.18 && len >= 1.5) {
        // the room is arranged round the TV: sofa back to the bath-side party
        // wall, a coffee table 40 cm off its front, the TV on the opposite wall
        const sofaT = eS - sB * 0.52, sp = F.P(sofaD, sofaT), sofa = B.furn("sofa", sp.x, sp.z, F.yaw(0, -sB), { len: len, tone: { cloth: cloth, pillow: cushion } });
        // SOMEBODY HOME. propuse files a seat once (a rebuild's re-file is
        // deduped to null), so the first build's record is kept on the unit.
        if (sofa && sofa.seats && sofa.seats[0] && sofa.seats[0].rec) { U._sofaSeat = sofa.seats[0]; U._sofaSeats = sofa.seats.slice(); }
        L.rugAt(sofaD, (sofaT + plan.edgeK) / 2, Math.min(len + 0.6, 2 * (V.d1 - sofaD)), Math.min(2.4, Math.abs(plan.edgeK - sofaT) - 0.2));
        const ctT = sofaT - sB * 1.02, cp = F.P(sofaD, ctT), ord = L.id !== "dealer" && tidy;
        B.furn("coffee", cp.x, cp.z, F.yaw(0, -sB), { len: Math.min(1.1, len - 0.4), deep: 0.55, bare: !ord, tone: { wood: wood } });
        const f = L.pen(sofaD, ctT, 0, -sB).at(0, 0, 0, 0.4);
        if (L.id === "dealer") {                         // the scale, the bags, a banded stack
          f.put({ round: 0.01 }, -0.2, 0.018, 0, 0.18, 0.036, 0.15, 0x202020); f.put({ round: 0.003 }, -0.2, 0.04, 0.015, 0.12, 0.008, 0.095, 0xb9bdc0); f(-0.2, 0.0365, -0.055, 0.06, 0.002, 0.022, 0x9fc6a0, { glow: true });
          for (let q = 0; q < 6; q++) f.put({ pillow: 1 }, 0.05 + (q % 3) * 0.075, 0.014, q > 2 ? 0.08 : -0.02, 0.062, 0.028, 0.05, 0xf1f2ee, { turn: q * 0.7 });
          for (let q = 0; q < 3; q++) { f.put({ round: 0.003 }, 0.33, 0.012 + q * 0.022, 0.02, 0.157, 0.02, 0.067, 0x7d9a78, { turn: q * 0.12 }); f.put({ round: 0.001 }, 0.33, 0.012 + q * 0.022, 0.02, 0.02, 0.0215, 0.0685, 0xd9d2b8, { turn: q * 0.12 }); }
        } else if (!tidy) {                              // last night's pizza, the cans it went down with
          f.put({ round: 0.004 }, 0.2, 0.02, 0, 0.36, 0.04, 0.36, 0xc49a68, { turn: 0.2 }); f.put({ cyl: 1, seg: 14 }, 0.2, 0.044, 0, 0.3, 0.01, 0.3, 0xd9963c); for (let q = 0; q < 5; q++) f.put({ cyl: 1, seg: 7 }, 0.2 + Math.cos(q * 1.3) * 0.09, 0.05, Math.sin(q * 1.3) * 0.09, 0.034, 0.004, 0.034, 0xa8321f);
          for (let q = 0; q < 3; q++) f.stand({ cyl: 0.97, seg: 9 }, -0.25 + q * 0.09, 0, (q - 1) * 0.1, 0.062, 0.12, 0.062, [0xb83028, 0x2f5a9a, 0xc9ccd0][q]);
        }
        const tvT = plan.edgeK - sK * 0.22, tp = F.P(sofaD, tvT);
        FP.drawTV(B, tp.x, tp.z, F.yaw(0, sB), Math.min(1.8, len), { wood: wood });
        light(sofaD, (sofaT + tvT) / 2, { kind: "pendant", drop: 0.55, r: 4.5, i: 0.55 });
        const flD = sofaD + (len / 2 + 0.3), lamp = flD < V.d1 - 0.2;
        if (lamp) { const fp = F.P(flD, sofaT); B.furn("lamp", fp.x, fp.z, 0, { h: 1.55, shade: L.shade, col: L.rod }); B.lamp(fp.x, fp.z, fy + 1.4, { r: 3.0, i: 0.42 }); }
        // against the bath's back wall: a bookcase where the sofa leaves the way to it
        const dnD = V.d0 + 0.8, dine = W2 >= 3.76 && sofaD - len / 2 - dnD > 1.3 && !nk, free = sofaD - len / 2 - MAIN.d0, wide = bt ? Math.abs(bt.tEdge - tH) : 0, shelf = bt && !nk && !(kt && kt.behindBath) && !dine && free > 1.15 && wide > 1.0;
        if (shelf) { const w = Math.min(1.1, wide - 0.3), p = F.P(MAIN.d0 + 0.172, plan.edgeB - sB * (w / 2 + 0.12)); B.furn("bookcase", p.x, p.z, F.yaw(1, 0), { len: w, h: L.id === "elder" || L.id === "student" ? 2.0 : 1.5, deep: 0.3, seed: salt | 0, tone: { wood: wood } }); }
        // Do not grow a tree through the end cushion or lampshade.
        if (nk) { /* (its plants stand behind the sofa) */ } else if (V.d1 - flD > 0.94) { const pl = F.P(V.d1 - 0.38, plan.edgeB - sB * 0.38); plant(B, pl.x, pl.z, fy, true, salt); }
        else if (!shelf && sofaD - len / 2 - V.d0 > 0.84 && sofaD - len / 2 - V.d0 < 2.1) { const pl = F.P(V.d0 + 0.4, plan.edgeB - sB * 0.38); plant(B, pl.x, pl.z, fy, true, salt); }
        // over the sofa: one good picture, or a pair
        const hung = !nk && (!sideGlass || !sideGlass.W.some(function (q) { return q.a1 > sofaD - 0.8 && q.a0 < sofaD + 0.8; }));
        if (hung && H(salt, 7, 0xA28) < 0.55) FP.frameArt(B, F, U, sofaD, fy + 1.6, plan.edgeB, Math.min(1.1, len * 0.55), 0.72, false, -sB, salt);
        else if (hung) for (const e of [-1, 1]) FP.frameArt(B, F, U, sofaD + e * 0.34, fy + 1.62, plan.edgeB, 0.5, 0.66, false, -sB, salt + e);
        // a small table + 2 chairs by the kitchen when there is floor for it
        if (dine) {
          const p = F.P(dnD, tM + sK * 0.3), g = L.pen(dnD, tM + sK * 0.3, 0, 1).at(0, 0, 0, 0.74);
          B.furn("table", p.x, p.z, F.yaw(0, 1), { len: 0.9, deep: 0.8, seats: 2, tone: { wood: wood, cloth: cloth } });
          if (L.id === "student") FP.drawLaptop(B, p.x, p.z, fy + 0.745); else if (L.id === "elder" || L.id === "tidy") T.vase(g, 0, 0, 0, salt, { h: 0.17 }); else T.bowl(g, 0, 0, 0, salt);
          if (L.id === "family") highChair(B, F, dnD + 0.68, tM + sK * 0.3);      // at the table, on the sofa's side
          light(dnD, tM + sK * 0.3, { kind: "pendant", drop: 0.85, r: 2.8, i: 0.42, style: "cone", shade: plan.accent });
        }
        if (L.id === "family") FP.toys(L.pen(sofaD - len * 0.3, ctT - sB * 0.62, 0, sB), salt);
      } else {
        // narrow: an armchair and a TV on a console, facing each other
        // Face across the room, leaving the route to the bed down the middle.
        const ap = F.P(sofaD, eS - sB * 0.5), chair = B.furn("armchair", ap.x, ap.z, F.yaw(0, -sB), { tone: { cloth: cloth, pillow: cushion } });
        if (chair && chair.seats && chair.seats[0] && chair.seats[0].rec) U._sofaSeats = chair.seats.slice();
        const tp = F.P(sofaD, plan.edgeK - sK * 0.22);
        FP.drawTV(B, tp.x, tp.z, F.yaw(0, sB), 1.0, { wood: wood });
        if (!sideGlass && !nk) FP.frameArt(B, F, U, sofaD, fy + 1.6, plan.edgeB, 0.5, 0.66, false, -sB, salt);
        B.light((ap.x + tp.x) / 2, (ap.z + tp.z) / 2, { kind: "dome", r: 4, i: 0.5 });
      }
    }
    // the tenant's own flat has no sofa of ours in it, but it has a light
    if (isPlayerTenant && V && V.d1 - V.d0 > 1.2) light((V.d0 + V.d1) / 2, tM, { kind: "pendant", drop: 0.45, r: 5.5, i: 0.65 });
    if (!br && V && !roomy) light((V.d0 + V.d1) / 2, tM, { kind: "dome", r: 4.2, i: 0.6 });
    if (bt) light(0.9, 0, { kind: "dome", r: 3, i: 0.34, rect: L.lit(HALL) });
    if (br) FP.vent(L.pen(MAIN.d1, 0, -1, 0), sB * Math.min(0.6, Math.abs(plan.edgeB) - 0.4), top - 0.3, 0.5, 0.16, L.trim);

    yield;
    // ---- THE ENTRY: shoes, hooks with coats on them, a mat -----------------------
    {
      L.mat(0.36, 0, 0.45, 0.75, L.pick([0x8a6a42, 0x6b6f5c, 0x5a4a3c], 13));
      // (a frame direction as a building-local one)
      const P0 = F.P(0, 0), dirB = function (dd, dt) { const p = F.P(dd, dt); return { x: p.x - P0.x, z: p.z - P0.z }; };
      const toe = dirB(0, 1), sp = F.P(0.27, -sB * 0.3);
      FP.shoes(B, sp.x, fy, sp.z, toe.x, toe.z, 0x2a2420);
      if (L.id !== "student") { const bp = F.P(0.55, -sB * 0.3); FP.shoes(B, bp.x, fy, bp.z, toe.x, toe.z, 0x6a3a22, { boots: true }); }
      if (bt) {
        // a hook rail on the bath's hall wall between the front door and the
        // bath door, clear of the bathroom door's casing
        const maxHookD = bt.doorD - (bt.doorW || 0.96) / 2 - 0.14;
        if (maxHookD >= 0.72) {
          const n = dirB(0, -sB), rp = F.P(Math.min(0.85, maxHookD - 0.31), bt.tWall - sB * 0.072), pegs = FP.hookRail(B, rp.x, fy + 1.72, rp.z, n.x, n.z, Math.min(0.58, maxHookD - 0.22), 3, wood);
          FP.coat(B, pegs[0].x, pegs[0].y, pegs[0].z, n.x, n.z, COATS[(H(salt, 13, 0xC0A) * COATS.length) | 0]);
          const g = pegs[2];
          if (g) {                                       // a bag by its strap
            const f = FP.pen(B, g.x, g.z, Math.atan2(n.x, n.z), { y: g.y }); f.put({ soft: 0.03, crown: 0.03 }, 0, -0.33, 0.07, 0.3, 0.26, 0.09, plan.accent, { mat: "uph" }); f.tube([[-0.1, -0.21, 0.07], [-0.07, -0.06, 0.06], [0, 0.012, 0.055], [0.07, -0.06, 0.06], [0.1, -0.21, 0.07]], 0.008, FP.shadeHex(plan.accent, 0.7), { seg: 5 });
          }
        }
      }
    }

    yield;
    // ---- WHAT HANGS AT THE WINDOWS -----------------------------------------------
    for (const key in glass) {
      const G = glass[key], R = G.R, end = G.side === "back"; if (!end) { L.blinds(R, G.side, G.W); continue; }
      const f = L.on(R, G.side), W = G.W.filter(function (q) { return q.y0 > fy + 0.05; }), gs = [];
      if (!L.cls && H(salt, 11, 0xC0D) < 0.4) { L.blinds(R, G.side, W); continue; }
      for (const q of W) { const g = gs[gs.length - 1]; if (g && q.a0 - g[1] < 0.5) { g[1] = q.a1; g[2] = Math.min(g[2], q.y0); g[3] = Math.max(g[3], q.y1); } else gs.push([q.a0, q.a1, q.y0, q.y1]); }
      gs.forEach(function (g, i) {
        const a0 = Math.max(tLo + 0.04, g[0]), a1 = Math.min(tHi - 0.04, g[1]); if (a1 - a0 < 0.4) return;
        FP.curtains(f, a0, a1, Math.min(top - (L.cls ? 0.2 : 0.09), g[3] - fy + 0.17), 0.025, L.curtain, { seed: (salt + i) % 9, rod: L.rod, room: [tLo, tHi] });
        if (L.id === "elder" || L.id === "tidy") { const p = F.P(D + 0.06, a1 - 0.25); if (g[2] - fy > 0.5 && a1 - a0 > 0.9) plant(B, p.x, p.z, g[2] + 0.02, false, salt + i); }
      });
    }
    if (!cleared) { homeFolk(B, U, F, plan); if (!U.hotel && !U.home) flatSafe(B, U, F, plan, L, BED || NOOK || MAIN, MAIN, glass, salt); }
  }
  /* THE SAFE IN A FLAT: three in four keep one, low against a wall where nothing else stands, in the bedroom if it fits
     there. What is in it goes by who lives there (city/housesafe.js stands it and keeps its books). */
  const KEPT = { tidy: [900, 6500], family: [700, 5000], elder: [2500, 16000], messy: [150, 1400], student: [80, 700], dealer: [14000, 52000] };
  function flatSafe(B, U, F, plan, L, ROOM, MAIN, glass, salt) {
    const sites = CBZ.houseSafeSites; if (!sites || L.id !== "dealer" && H(salt, B.ox * 0.13 + B.oz * 0.07, 0x5AFE) > 0.75) return;
    const id = B.site.key + ":" + U.id; for (let i = sites.length - 1; i >= 0; i--) if (sites[i].id === id) return;
    const doors = []; if (plan.bedroom) doors.push([plan.bedroom.d, plan.bedroom.gapT]); doors.push([0, 0]); if (plan.bath) doors.push([plan.bath.doorD, plan.bath.tWall]);
    for (const R of ROOM === MAIN ? [MAIN] : [ROOM, MAIN]) {
      const d0 = R.d0 + 0.05, d1 = R.d1 - 0.05, t0 = R.t0 + 0.05, t1 = R.t1 - 0.05, h = 0.32, C = [];
      for (const f of [0, 1, 0.5, 0.25, 0.75]) {
        const d = d0 + h + (d1 - d0 - 2 * h) * f, t = t0 + h + (t1 - t0 - 2 * h) * f;
        C.push([d, t0 + h, 0, -1], [d, t1 - h, 0, 1], [d1 - h, t, 1, 0], [d0 + h, t, -1, 0]);
      }
      for (const c of C) {
        const p = F.P(c[0], c[1]), q = F.P(c[0] - c[2] * 0.75, c[1] - c[3] * 0.75);
        // its own place, and room to kneel before it; not in a door's way
        if (doors.some(function (o) { return Math.hypot(o[0] - c[0], o[1] - c[1]) < 1.15; }) || !B.clear(p.x, p.z, 0.3) || !B.bare(p.x, p.z, 0.33, 0.33) || !B.bare(q.x, q.z, 0.3, 0.3)) continue;
        const o = F.P(0, 0), w = F.P(c[2], c[3]), K = KEPT[L.id] || KEPT.tidy, r = H(salt, 3, 0x5AFF);
        sites.push({ id: id, flat: true, x: B.ox + p.x, y: B.fy, z: B.oz + p.z, fx: w.x - o.x, fz: w.z - o.z, b: B.b, grade: "floor", of: Math.round((K[0] + (K[1] - K[0]) * r * r) / 20) * 20 }); return;
      }
    }
  }

  /* ========================================================================
     WHO IS HOME. OWNER: "right now all apartments are empty there should be
     some with people in it and if those people have a gun they should
     threaten you when you break in."

     A lived-in flat has its people home by their own hours (city/residents.js):
     on the sofa (on his feet in the living room where it has no place for
     him), at the table, in bed at night, out by day if they work. Some
     tenants keep a pistol (a dealer always does). It rides in his belt.
     When he is up and when he is in bed is his own bedtime (city/household.js).

     BREAKING IN is the trespass ladder (CBZ.cityLadder, systems/brain.js
     demand): an unarmed tenant asks, warns, then throws you out the door
     (or runs and calls it in, if you have a gun); an ARMED one skips the
     asking: the gun comes out, "Get out", and if you are still inside when
     his patience runs out he shoots. Walk out and it ends. Kicking the door
     wakes him; a pick does not, until you are standing over his bed.
     ======================================================================== */
  const HOME_ODDS = { tidy: 0.6, messy: 0.6, family: 0.85, elder: 0.85, dealer: 0.8, student: 0.5 };
  const GUN_ODDS = { tidy: 0.25, messy: 0.35, family: 0.25, elder: 0.3, dealer: 1, student: 0.1 };
  /* IS HE IN, asked before the floor is fitted (city/household.js: his windows
     have to know it from across the street). bx, bz: the building in the world.
     x, z: this flat, as a place of its own (his seat, his window).
     null: not a tenant's flat (the home for sale or yours, a guest room). */
  CBZ.fitoutTenancy = function (bx, bz, U) {
    if (!U || U.home || U.playerTenant) return null;
    const plan = U.plan || CBZ.fitoutUnitPlan(U, 0); if (!plan) return null;
    const a = bx * 0.731 + (U.n | 0) * 7.1, b = bz * 0.397 + (U.floor | 0) * 3.3, x = bx + (U.x0 + U.x1) / 2 + (U.floor | 0) * 311, z = bz + (U.z0 + U.z1) / 2 + (U.floor | 0) * 173;
    const RS = CBZ.residents, dead = function () { return !!(CBZ.cityNeighbours && CBZ.cityNeighbours.gone(U.id)); };
    // h: who lives there, and in and up are asked of them, now (city/residents.js)
    const T = { armed: H(a, b + 37, 0x60A) < (GUN_ODDS[plan.tenant] || 0.2), x: x, z: z, h: RS ? RS.unit(bx, bz, U, U.hotel ? { kind: "room" } : null) : null }, by = H(a, b + 31, 0x40E) < (HOME_ODDS[plan.tenant] || 0.6);
    Object.defineProperty(T, "in", { enumerable: true, get: function () { return dead() ? false : T.h ? RS.homeAt(T.h) : by; } });
    Object.defineProperty(T, "up", { enumerable: true, get: function () { return dead() ? false : T.h ? RS.upAt(T.h) : by && !(CBZ.household && CBZ.household.abed(x, z)); } });
    return T;
  };
  /* THE PEOPLE OF A HOME, FOR THE ROOMS THEY ARE IN (city/residents.js). me(i, what): what somebody of them is to B.person,
     and when(): he is there just now: "up" (on the sofa), "eat" (at the table) or "bed". `home` is the ladder's record of
     the flat or the house; `seats`: does it have a place at a table for him. A child has no gun and challenges nobody. */
  const folkOf = function (h, home, o) {
    const RS = CBZ.residents; o = o || {};
    return {
      h: h, n: h ? h.n : 0, kids: h ? RS.kids(h) : 0,
      spec: function (i, what, at) {
        const w = RS.who(h, i), k = RS.key(h, i), opts = { resident: true, name: w.name || undefined, gender: w.gender, seed: "tenant:" + h.id + (i ? ":" + i : ""), job: i < 10 ? RS.job(k) || undefined : undefined };
        if (i >= 10) opts.age = w.age; if (o.armed && !i) { opts.armed = true; opts.weapon = "Pistol"; }
        return Object.assign({ res: k, opts: opts, after: function (ped) { if (CBZ.homeward) CBZ.homeward.dress(ped, k); tenantIn(ped, home); },
          when: function (p) {
            if (o.off && o.off()) return false; const b = RS.body(k), mine = p && p.ped && p.ped === b;
            if (b && !mine) return false; if (!RS.alive(h, i)) return false; const a = RS.at(h, i); if (!a.in) return false;
            const now = a.bed ? "bed" : a.eat && o.table && o.table(i) ? "eat" : "up"; return now === what;
          } }, at);
      } };
  };
  function homeFolk(B, U, F, plan) {
    const T = CBZ.fitoutTenancy(B.ox, B.oz, U);
    if (!T || !T.h) return;
    // who he is stays: the same people in the same flat. On some nights the flat beside yours is city/motelnight.js's
    const NB = CBZ.cityNeighbours; if (NB) NB.room(B, U, F, plan);
    const home = {
      id: U.id, x0: B.ox + U.x0, x1: B.ox + U.x1, z0: B.oz + U.z0, z1: B.oz + U.z1, y: B.y0,
      dx: B.ox + U.door.x, dz: B.oz + U.door.z, inX: U.inX, inZ: U.inZ, door: null, warned: false,
    };
    const P = folkOf(T.h, home, { armed: T.armed, off: function () { return !!(NB && (NB.busy(U.id) || NB.gone(U.id)) || U.hotel && CBZ.cityLodgingBedMine && beds.some(function (q) { return CBZ.cityLodgingBedMine(q); })); } });
    const bed = plan.bed, beds = U.bedRecs || (U.bedRec ? [U.bedRec] : []), S = U._sofaSeats || (U._sofaSeat ? [U._sofaSeat] : []), L = plan.living, stood = [];
    for (let i = 0; i < P.n; i++) {
      if (beds[i] && bed) B.person(P.spec(i, "bed", { x: bed.x, z: bed.z, face: bed.yaw, bed: beds[i] }));
      const st = S[i]; if (st && st.rec) { B.person(P.spec(i, "up", { x: st.x - B.ox, z: st.z - B.oz, face: st.face, seat: st.rec })); continue; }
      // no place on the sofa: on his feet in the middle of the flat, facing the way in
      const dd = L ? (L.d0 + L.d1) / 2 : F.D * 0.55, tt = (F.tLo + F.tHi) / 2;
      for (const off of [0, 0.6, -0.6, 1.2]) {
        const p = F.P(dd + off, tt); if (!B.clear(p.x, p.z, 0.35) || stood.some(function (q) { return Math.hypot(q.x - p.x, q.z - p.z) < 0.8; })) continue;
        stood.push(p); B.person(P.spec(i, "up", { x: p.x, z: p.z, face: F.yaw(-1, 0) })); break;
      }
    }
  }

  // ---- the tenant, minted (citystaff.js after-hook) and watched --------------
  // A HOUSE (city/fitout_house.js) is one front door and several people: they
  // share one record (home.house, tall: all its floors; mine(): asked when it
  // matters, a house can become yours while its floors stand), and one of them
  // speaks at a time.
  const TENANTS_LIVE = [];
  function tenantIn(ped, home) {
    if (CBZ.cityIsChild && CBZ.cityIsChild(ped)) return;        // (a child challenges nobody)
    ped._home = home;
    // the gun is in his belt until he needs it
    if (ped.armed && CBZ.actorHolster) { try { CBZ.actorHolster(ped, true); } catch (e) {} }
    if (TENANTS_LIVE.indexOf(ped) < 0) TENANTS_LIVE.push(ped);
  }
  function inFlat(h, p) {
    if (h.inside) return h.inside(p);                          // (a room of an inn: its own shape)
    if (h.yaw) { const c = Math.cos(h.yaw), s = Math.sin(h.yaw), dx = p.x - h.cx, dz = p.z - h.cz; p = { x: h.cx + dx * c - dz * s, y: p.y, z: h.cz + dx * s + dz * c }; }      // (a house on a crooked street)
    return p.x > h.x0 - 0.1 && p.x < h.x1 + 0.1 && p.z > h.z0 - 0.1 && p.z < h.z1 + 0.1 &&
      p.y > h.y - 0.8 && p.y < h.y + (h.tall || 2.4);
  }
  function atDoor(h, p, r) {
    return Math.hypot(p.x - h.dx, p.z - h.dz) < r && p.y > h.y - 0.8 && p.y < h.y + 2.4;
  }
  function doorOf(h) {
    if (h.door) return h.door;
    const UD = CBZ.cityUnitDoors;
    const d = UD && UD.at ? UD.at(h.dx, h.dz, 1.2, h.y + 0.5) : null;
    if (d && d.id === h.id) h.door = d;
    return h.door;
  }
  const HOME_LINES = {
    demand: ["Who the hell are you?", "Hey! This is my place!", "What are you doing in here?"],
    warn: ["Get out of my apartment.", "Out. Now. I'm calling the cops."],
    show: ["Get out!", "I said get out!"],
    act: ["Out!"],
    comply: ["And don't come back.", "Yeah. Go."],
    backoff: ["Okay, okay! Take it, just go.", "Don't shoot. Please."],
    gaveup: ["I'm calling the police."],
    standoff: ["Put it down!", "Get out of my home!"],
  };
  const ARMED_LINES = {
    showGun: ["Get out or I'll shoot!", "I've got a gun! Get out!", "Back out the door. Now.", "Wrong apartment. Get out."],
    act: ["I warned you!"],
    comply: ["Don't come back.", "Keep walking."],
    backoff: ["Okay! Okay! Just go."],
    standoff: ["Drop it! This is my home!", "You drop it!"],
  };
  const HOUSE_LINES = Object.assign({}, HOME_LINES, { demand: ["Who the hell are you?", "Hey! This is my house!", "What are you doing in here?"], warn: ["Get out of my house.", "Out. Now. I'm calling the cops."] });
  const HOUSE_ARMED = Object.assign({}, ARMED_LINES, { showGun: ["Get out or I'll shoot!", "I've got a gun! Get out!", "Back out the door. Now.", "Wrong house. Get out."] });
  // a guest in an inn: it is not his house, and he has it for the night
  const ROOM_LINES = Object.assign({}, HOME_LINES, { demand: ["Who's that? This is my room!", "You've got the wrong room.", "What are you doing in here?"], warn: ["Get out of my room.", "Out. Or I'll wake the whole house."], act: ["Out!"], standoff: ["Put it down!", "It's a rented room! I've got nothing!"], gaveup: ["Somebody call the police!"] });
  function stir(ped, h) {
    const P = CBZ.player, L = CBZ.cityLadder;
    if (!L || !L.begin) return false;
    try { if (ped._propSeat || ped._propBed) { if (CBZ.propStand) CBZ.propStand(ped); } } catch (e) {}
    try { if (ped._npcAttached && CBZ.cityUnseat) CBZ.cityUnseat(ped, { state: "walk" }); } catch (e) {}
    const armed = !!(ped.armed || ped._beltGun);
    const again = h.warned;                        // you came back: he is done asking
    h.warned = true; if (!again && !h.house && !h.room && CBZ.cityNeighbours) CBZ.cityNeighbours.nudge(h.id, -2);      // (he will know you again)
    let e = null;
    try {
      e = L.begin(ped, "trespass", {
        inside: function () { return inFlat(h, P.pos) || atDoor(h, P.pos, 1.6); },
        armed: armed,
        start: armed || again ? "show" : undefined,
        act: armed ? "shoot" : undefined,
        patience: armed ? [2.5, 2.5, again ? 2.0 : 4.5] : [2.2, 2.6, 2.4],
        lines: h.room ? ROOM_LINES : h.house ? (armed ? HOUSE_ARMED : HOUSE_LINES) : armed ? ARMED_LINES : HOME_LINES,
        onEnd: function (p, r) {
          h.quietT = (CBZ.now || 0) / 1000 + 5;      // said his piece: not again from the hallway at once
          if (!p || p.dead) return;
          // he called it in (ran, or gave up on you)
          if (r && (r.outcome === "gaveup" || r.outcome === "backed") && CBZ.cityCrime) {
            try { CBZ.cityCrime(60, { x: h.dx, z: h.dz, type: "burglary" }); } catch (err) {}
          }
          // still standing in his own flat: he stays there, facing the door
          if (!p.rage && p.state !== "flee" && p.state !== "fight" && inFlat(h, p.pos)) {
            p.staffPost = { x: p.pos.x, z: p.pos.z, face: Math.atan2(-h.inX, -h.inZ) };
            p.state = "idle"; p.speed = 0;
          }
        },
      });
    } catch (err) { e = null; }
    if (e) h.who = ped;
    return !!e;
  }
  CBZ.fitoutTenants = function () { return TENANTS_LIVE.slice(); };   // who is home right now (probes read it)
  let tenantAcc = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(41.9, function (dt) {
    if (!TENANTS_LIVE.length || !CBZ.game || CBZ.game.mode !== "city") return;
    tenantAcc += dt || 0;
    if (tenantAcc < 0.25) return;
    tenantAcc = 0;
    const P = CBZ.player;
    if (!P || !P.pos || P.dead) return;
    const t = (CBZ.now || 0) / 1000;
    const roster = CBZ.cityPeds;
    for (let i = TENANTS_LIVE.length - 1; i >= 0; i--) {
      const ped = TENANTS_LIVE[i], h = ped._home;
      if (!h || ped.dead || (roster && roster.indexOf(ped) < 0)) { TENANTS_LIVE.splice(i, 1); continue; }
      if (ped._ladder || ped.rage || ped.surrender || (ped.ko || 0) > 0 || ped.restraint || ped.controlled) continue;
      if (ped.state === "flee") continue;
      const inside = inFlat(h, P.pos);
      if (!inside && t < (h.quietT || 0)) continue;
      const d = doorOf(h);
      const kicked = !!(d && d._loudT && t - d._loudT < 20);
      // a door he can see you have the right to is not a break-in
      if (!kicked && !(d && d.forced) && !inside) continue;
      if (d && CBZ.cityUnitDoors.keyed && CBZ.cityUnitDoors.keyed(d)) continue;
      if (h.mine && h.mine()) continue;
      if (h.house && h.who && h.who !== ped && !h.who.dead && h.who._ladder) continue;       // somebody is already saying it
      const asleep = !!ped._propBed;
      const close = Math.hypot(P.pos.x - ped.pos.x, P.pos.z - ped.pos.z) < 3.2;
      const wake = asleep ? ((kicked && (inside || atDoor(h, P.pos, 2.6))) || (inside && close))
                          : ((inside && (!h.house || Math.abs((P.pos.y || 0) - (ped.pos.y || 0)) < 2.2)) || (kicked && atDoor(h, P.pos, 2.6)));      // (upstairs he does not hear you)
      if (wake) stir(ped, h);
    }
  });

  /* ========================================================================
     "residential" — the corridor and every flat off it
     ======================================================================== */
  CBZ.fitoutPlan("residential", function* (B) {
    B.home(3);
    const info = B.info || {}, units = info.units || [], C = info.corridor, fy = B.fy, ground = B.k === 0;
    if (C) {
      const along = C.alongX, c0 = C.cLo + 0.08, c1 = C.cHi - 0.08, r0 = C.runLo, r1 = C.runHi, S = FP.HALLS[(B.h(1, 2, 0x4A11) * 3) | 0], R = along ? { x0: r0, x1: r1, z0: c0, z1: c1 } : { x0: c0, x1: c1, z0: r0, z1: r1 };
      const L = ground && info.lobby && info.lobby.x1 > info.lobby.x0 + 0.4 && info.lobby.z1 > info.lobby.z0 + 0.4 ? info.lobby : null, but = function (w) { return L ? [L].concat(B.holes(w)) : B.holes(w); };
      FP.slab(B, R, fy, ground ? "terrazzo" : "rug", ground ? 0xffffff : 0x9a8272, { holes: but() }); FP.slab(B, R, B.ceil - 0.01, "plaster", 0xf5f2ea, { down: true, holes: but("ceil") });
      const n = Math.max(1, Math.round((r1 - r0) / 4.2)), cc = (c0 + c1) / 2;
      for (let i = 0; i < n; i++) { const rr = r0 + (i + 0.5) * (r1 - r0) / n; B.light(along ? rr : cc, along ? cc : rr, { kind: "dome", r: 4.6, i: 0.5, rect: R }); }
      // each flat's front. Only where there IS a corridor wall (a built flat).
      for (let i = 0; i < units.length; i++) {
        const U = units[i];
        const ax = U.alongX, side = -(ax ? U.inZ : U.inX), at = (ax ? U.door.z : U.door.x) + side * 0.16, dc = ax ? U.door.x : U.door.z;      // the corridor is behind the door
        FP.hallWall(B, ax ? "x" : "z", at, Math.max((ax ? U.x0 : U.z0) - 0.08, r0), Math.min((ax ? U.x1 : U.z1) + 0.08, r1), side, Object.assign({ doors: [dc] }, S));
        const m = at + side * 0.36; if (B.h(dc, i, 0x4A12) < 0.7) FP.mat(B, ax ? dc : m, ax ? m : dc, ax ? 0.75 : 0.45, ax ? 0.45 : 0.75, [0x8a6a42, 0x5a6a7a, 0x7a4238][i % 3]);
        if (U.house) drawHomeUnit(B, U); else yield* unitSteps(B, U); yield;
      }
      FP.open(B, L ? [R, L] : [R]);
      if (L) foyer(B, L, S, { along: along, c0: c0, c1: c1, mail: info.lobbyMail, eager: info.foyerEager });
    } else for (const U of units) { if (U.house) drawHomeUnit(B, U); else yield* unitSteps(B, U); yield; }
  });
  /* The foyer on the street: terrazzo, lights let into the ceiling, its side
     walls painted where flats bound them (never across the way to the
     corridor), and the mailboxes on one of them. */
  function foyer(B, L, S, o) {
    const fy = B.fy, lx = L.x1 - L.x0, lz = L.z1 - L.z0, along = lx >= lz, n = Math.max(1, Math.min(3, Math.round((along ? lx : lz) / 3.6)));
    FP.slab(B, L, fy, "terrazzo", 0xffffff); FP.slab(B, L, B.ceil - 0.01, "plaster", 0xf5f2ea, { down: true });
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; B.light(along ? L.x0 + lx * t : (L.x0 + L.x1) / 2, along ? (L.z0 + L.z1) / 2 : L.z0 + lz * t, { kind: "can", r: 5.2, i: 0.6, rect: L }); }
    const Q = CBZ.interiorShellRect ? CBZ.interiorShellRect(B.b) : null;
    if (Q) for (const e of [0, 1]) {
      const ax = o.along ? "z" : "x", at = o.along ? (e ? L.x1 : L.x0) : (e ? L.z1 : L.z0), lo = o.along ? Q.x0 : Q.z0, hi = o.along ? Q.x1 : Q.z1, a = o.along ? L.z0 : L.x0, b = o.along ? L.z1 : L.x1;
      if (e ? at < hi - 0.2 : at > lo + 0.2) FP.hallWall(B, ax, at, a, b, e ? -1 : 1, Object.assign({ open: a < o.c1 - 0.05 && b > o.c0 + 0.05 ? [[o.c0, o.c1]] : [] }, S));
    }
    let m = o.mail || null; const d = B.b && B.b.localDoor;
    if (!m && d && d.nx != null) {                       // the low side wall as you come in from the street, near its middle
      const D = [d.nx, d.nz], T = [-d.nz, d.nx], along2 = function (V) { const p = L.x0 * V[0] + L.z0 * V[1], q = L.x1 * V[0] + L.z1 * V[1]; return [Math.min(p, q), Math.max(p, q)]; }, dep = along2(D), lat = along2(T), deep = dep[1] - dep[0];
      if (deep >= 1.65) { const c = dep[0] + Math.max(0.85, Math.min(deep - 0.85, deep * 0.45)); m = { x: D[0] * c + T[0] * lat[0], z: D[1] * c + T[1] * lat[0], nx: T[0], nz: T[1], w: Math.min(1.3, Math.max(0.75, deep - 0.9)) }; }
    }
    if (m && m.nx != null && !o.eager && CBZ.homeProps) CBZ.homeProps.mailboxes(B, m.x, m.z, Math.atan2(m.nx, m.nz), Math.max(3, Math.floor((m.w || 1.2) / 0.3)), 4);
  }
  /* THE LISTED HOME'S FLAT on a storey of flats: it has a floor plan of its own
     (city/house_plan.js furnishUnit: an entry, living room and kitchen,
     bedrooms, a bathroom), so the house planner fits it out, on this builder,
     inside the unit's walls. */
  function drawHomeUnit(B, U) {
    const fn = CBZ.fitoutPlanOf ? CBZ.fitoutPlanOf("house") : null;
    const plan = U.house;
    if (!fn || !plan || !plan.floors || !plan.floors[0]) return;
    const B2 = Object.create(B);
    B2.info = { house: plan, floor: 0, ceilH: plan.floors[0].ceilH, unit: U };
    B2.rect = { x0: U.x0, x1: U.x1, z0: U.z0, z1: U.z1 };
    try { fn(B2); } catch (e) { if (window.console) console.warn("[home flat fit-out]", e); }
  }

  /* ========================================================================
     "flat": A STOREY TOO SMALL FOR A HALL OF FLATS (buildings.js
     furnishApartmentFloor). What its stair leaves is a landing the width of
     the stair's mouth, a flat beyond it and, where there is room beside the
     stair, a bedsit: each planned and drawn as any flat is. d runs from the
     stair out through its mouth, t across.
     ======================================================================== */
  function smallStorey(b, k, y) {
    const memo = b._small || (b._small = {}); if (k in memo) return memo[k];
    const I = CBZ.interiorShellRect(b); return (memo[k] = I ? layStorey(I, (b.shaftRects || []).filter(function (q) { return !q.levels || q.levels.indexOf(k) >= 0 || q.levels.indexOf(k + 1) >= 0; }), b.keepRects || [], { floor: k, y: y }) : null);
  }
  // the flats' front doors, hung when the storey is built (the walls about them are drawn when you come near)
  CBZ.fitoutSmallDoors = function (b, k, y) {
    const Q = smallStorey(b, k, y), D = CBZ.cityUnitDoors; if (!Q || !D || !D.freeDoor) return;
    Q.units.forEach(function (U) { const p = Q.F.P((U.n === 1 ? U.R.d0 - 0.08 : U.R.d1 + 0.08), 0), ax = U.alongX; try { D.freeDoor(b, y, ax ? U.door.x : p.x, ax ? p.z : U.door.z, ax, 1.1, 2.12, FP.HALLS[0].frame, -1, (ax ? U.inZ : U.inX) > 0 ? 1 : -1, "the flat's door", "sm" + k + U.n, { style: "state", house: true }); } catch (e) {} });
  };
  function layStorey(I, holes, mouths, rect) {
    const near = function (L) { return L.filter(function (q) { return q.x1 > I.x0 + 0.1 && q.x0 < I.x1 - 0.1 && q.z1 > I.z0 + 0.1 && q.z0 < I.z1 - 0.1; }); }, S = near(holes)[0], K = S && near(mouths).find(function (q) { return q.x1 > S.x0 - 0.3 && q.x0 < S.x1 + 0.3 && q.z1 > S.z0 - 0.3 && q.z0 < S.z1 + 0.3; });
    if (!S || !K) return null;
    const kx = (K.x0 + K.x1) / 2, kz = (K.z0 + K.z1) / 2, vx = kx - (S.x0 + S.x1) / 2, vz = kz - (S.z0 + S.z1) / 2, alongX = Math.abs(vz) >= Math.abs(vx), inX = alongX ? 0 : Math.sign(vx) || 1, inZ = alongX ? Math.sign(vz) || 1 : 0;
    const F = frame({ inX: inX, inZ: inZ, alongX: alongX, door: { x: kx, z: kz }, x0: I.x0, x1: I.x1, z0: I.z0, z1: I.z1 });
    const span = function (R) { const a = { d: (R.x0 - kx) * inX + (R.z0 - kz) * inZ, t: alongX ? R.x0 - kx : R.z0 - kz }, c = { d: (R.x1 - kx) * inX + (R.z1 - kz) * inZ, t: alongX ? R.x1 - kx : R.z1 - kz }; return { d0: Math.min(a.d, c.d), d1: Math.max(a.d, c.d), t0: Math.min(a.t, c.t), t1: Math.max(a.t, c.t) }; };
    const box = function (R) { const a = F.P(R.d0, R.t0), c = F.P(R.d1, R.t1); return { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) }; };
    const i = span(I), h = span(S), T = 0.16; h.d0 = Math.max(h.d0, i.d0); h.t0 = Math.max(h.t0, i.t0); h.t1 = Math.min(h.t1, i.t1);
    const out = { F: F, I: i, S: h, box: box, units: [], hall: { d0: h.d1, d1: Math.max(span(K).d1, h.d1 + 1.3), t0: i.t0, t1: i.t1 } }, mid = function (a, c) { return Math.max(a + 0.75, Math.min(c - 0.75, 0)); };
    const unit = function (R, d, t, k, n) { const p = F.P(d, t); out.units.push(Object.assign(box(R), { id: "s" + rect.floor + "." + n, n: n, floor: rect.floor, y: rect.y, door: { x: p.x, z: p.z }, inX: inX * k, inZ: inZ * k, alongX: alongX, R: R, tenant: ["tidy", "elder", "family", "tidy"][(rect.floor + n) % 4] })); };
    if (!rect.floor) { out.hall.d1 = i.d1; return out; }      // (on the street it is the way in)
    if (i.d1 - out.hall.d1 - T > 2.6) unit({ d0: out.hall.d1 + T, d1: i.d1, t0: i.t0, t1: i.t1 }, out.hall.d1 + T, mid(i.t0, i.t1), 1, 1); else out.hall.d1 = i.d1;
    [[i.t0, h.t0 - T], [h.t1 + T, i.t1]].forEach(function (q, n) { if (q[1] - q[0] > 2.3 && h.d1 - T - i.d0 > 2.6) unit({ d0: i.d0, d1: h.d1 - T, t0: q[0], t1: q[1] }, h.d1 - T, (q[0] + q[1]) / 2, -1, 2 + n); });
    return out;
  }
  // what is slept in and what is worth searching in a flat, before the rest of it is drawn
  CBZ.fitoutUnitBeds = function (B, U) {
    const P = U.plan, bed = P && P.bed; if (!P) return;
    if (bed) {
      const r = B.furn("bed", bed.x, bed.z, bed.yaw, { len: bed.len, wide: bed.wide, tone: bed.tone, two: !U.hotel && CBZ.residents && CBZ.residents.unit(B.ox, B.oz, U).n > 1 });
      U.bedRecs = r && r.beds || []; U.bedRec = U.bedRecs[0];
    }
    const q = P.kitchen || P.wide && P.F.P(0.5, P.wide.s * (P.wide.d0 + P.wide.d1) / 2); if (q) B.loot(q.x, q.z, "kitchen");
  };
  CBZ.fitoutPlan("flat", function* (B) {
    B.home(3);
    const I = CBZ.interiorShellRect(B.b), info = B.info || {}, fy = B.fy; if (!I || !B.rect) return;
    const Q = smallStorey(B.b, B.k, B.y0), H3 = FP.HALLS[(H(B.b.ox || 0, B.b.oz || 0, 0x4A11) * 3) | 0], PLAIN = { cls: 0, trim: H3.trim, paint: H3.paint };
    const glass = function (F, R, sides) { const W = {}; for (const w of sides) W[w] = { holes: FP.panes(B, F, R, w) }; return W; };
    if (!Q) {                                              // no way up to it: a swept room behind its windows
      const F = { P: function (d, t) { return { x: d, z: t }; }, yaw: function (dd, dt) { return Math.atan2(dd, dt); } }, R = { d0: I.x0, d1: I.x1, t0: I.z0, t1: I.z1 };
      FP.shell(B, F, R, Object.assign({ floor: ["wood", 0xe2d6c4], walls: glass(F, R, ["front", "back", "lo", "hi"]) }, PLAIN)); B.light((I.x0 + I.x1) / 2, (I.z0 + I.z1) / 2, { kind: "bulb", r: 7, i: 0.6 }); return;
    }
    const F = Q.F, C = Q.hall, h = Q.S, ax = Q.units.length ? Q.units[0].alongX : Math.abs(F.P(0, 1).x - F.P(0, 0).x) > 0.5, plate = function (R) { const q = Q.box(R); FP.slab(B, q, fy, "terrazzo", 0xffffff); FP.slab(B, q, B.ceil - 0.01, "plaster", 0xf5f2ea, { down: true }); return q; };
    // the landing, what no flat took beside the stair, and the walls the stair climbs between
    const lands = [C], ends = glass(F, C, ["lo", "hi"]); if (!Q.units.some(function (U) { return U.n === 1; })) ends.back = glass(F, C, ["back"]).back;
    [["lo", Q.I.t0, h.t0, 2], ["hi", h.t1, Q.I.t1, 3]].forEach(function (q) {
      if (q[2] - q[1] < 0.3) return; const own = Q.units.find(function (U) { return U.n === q[3]; }); if (!own) lands.push({ d0: Q.I.d0, d1: h.d1, t0: q[1], t1: q[2], side: q[0] });
    });
    lands.forEach(function (R, i) { const q = plate(R); FP.shell(B, F, R, Object.assign({}, PLAIN, { floor: null, ceil: null, lit: false, walls: i ? glass(F, R, ["front", R.side]) : ends })); B.light((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, { kind: "dome", r: 4.6, i: 0.5, rect: q }); });
    FP.shell(B, F, h, Object.assign({}, PLAIN, { floor: null, ceil: null, skirt: null, lit: false, walls: glass(F, h, ["front"].concat(h.t0 - Q.I.t0 < 0.3 ? ["lo"] : [], Q.I.t1 - h.t1 < 0.3 ? ["hi"] : [])) }));
    FP.open(B, lands.concat([h]).map(Q.box));
    for (const U of Q.units) {
      const R = U.R, s = U.n === 1 ? 1 : -1, d = (s > 0 ? R.d0 : R.d1) - s * 0.08, face = d - s * 0.08, c = ax ? U.door.x : U.door.z, a = F.P(d, R.t0), e = F.P(d, R.t1), at = F.P(face, 0), W = { t: 0.15, noCasing: true, noSkirt: true, tint: H3.paint };
      B.wall(ax ? "x" : "z", ax ? a.z : a.x, ax ? a.x : a.z, ax ? e.x : e.z, Object.assign({ gaps: [{ c: c, w: 1.14, h: 2.16 }] }, W));
      const lo = Math.min(ax ? a.x : a.z, ax ? e.x : e.z), hi = Math.max(ax ? a.x : a.z, ax ? e.x : e.z), side = ax ? -U.inZ : -U.inX;
      FP.hallWall(B, ax ? "x" : "z", ax ? at.z : at.x, lo, hi, side, Object.assign({ doors: [c] }, H3));
      if (U.n > 1) { const t = U.n === 2 ? R.t1 + 0.08 : R.t0 - 0.08, p = F.P(R.d0, t), q = F.P(R.d1 + 0.16, t); B.wall(ax ? "z" : "x", ax ? p.x : p.z, ax ? p.z : p.x, ax ? q.z : q.x, W); }
      const g = F.P(s > 0 ? R.d0 : R.d1, 0); FP.lining(FP.pen(B, ax ? c : g.x, ax ? g.z : c, Math.atan2(U.inX, U.inZ)).at(0, -0.08), -0.57, 0.57, B.y0 + 2.16 - fy, 0.16, H3.trim);
      U.plan = CBZ.fitoutUnitPlan(U, 0); if (!U.plan) continue;
      CBZ.fitoutUnitBeds(B, U); yield* unitSteps(B, U); yield;
    }
  });

  /* ========================================================================
     CATALOGUE DRAW VERBS (the owner's furnishing API draws these)
     ======================================================================== */
  if (CBZ.fitoutDraw) {
    CBZ.fitoutDraw("tv", function (B, x, z, yaw) { FP.drawTV(B, x, z, yaw, 1.6); });
    CBZ.fitoutDraw("plant", function (B, x, z) { plant(B, x, z, B.fy, true, x + z); });
    CBZ.fitoutDraw("rug", function (B, x, z, yaw) {
      const sw = Math.abs(Math.sin(yaw || 0)) > 0.7, h = H(x, z, 0x2A6);
      FP.rug(B, x, z, sw ? 1.7 : 2.4, sw ? 2.4 : 1.7, ["lattice", "persian", "bordered", "kilim"][(h * 4) | 0], RUG[(h * 97 % 1 * RUG.length) | 0]);
    });
  }
  /* the parts a home is made of, for the other planners of homes
     (city/fitout_house.js draws a whole house out of the same kitchen run,
     WC, vanity, bedside table and lamp a flat is made of). frame(U) is the
     (d, t) frame every one of them is authored in. */
  CBZ.fitoutProps = Object.assign(FP, {
    plant: plant, frame: frame, fbox: fbox, drawUnit: drawUnit, unitSteps: unitSteps, drawHomeUnit: drawHomeUnit, tenantIn: tenantIn, folk: folkOf, highChair: highChair,
    PAINT: PAINT, ACCENT: ACCENT, SOFA: SOFA, LINEN: LINEN, RUG: RUG, WOOD: WOOD, ART: ART, COATS: COATS,
  });
})();
