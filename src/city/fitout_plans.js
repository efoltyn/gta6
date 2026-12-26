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
   coffee table and money under the bed; a family's has a high chair; a
   vacant unit is a drop cloth and a paint tray, waiting for a lease.

   Plans: "residential" (corridor + every unit), "flat" (the one-dwelling
   storey buildings.js still dresses). Draw verbs for the owner's furnishing
   catalogue: tv, plant, rug.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  function H(a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }

  // ---- tenants --------------------------------------------------------------
  const TENANTS = [
    { id: "tidy",    w: 0.26 },
    { id: "messy",   w: 0.20 },
    { id: "family",  w: 0.14 },
    { id: "elder",   w: 0.10 },
    { id: "dealer",  w: 0.10 },
    { id: "student", w: 0.10 },
    { id: "vacant",  w: 0.10 },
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
    let tenant = tenantOf(H(hx * 3.7, hz * 2.3 + (U.floor | 0) * 1.9, 0x7E4A));
    // a half-let block (U.unlet: the share of its flats standing empty)
    if (U.unlet && H(hx * 1.31 + 3, hz * 0.77 - (U.n | 0), 0x7E4B) < U.unlet) tenant = "vacant";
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
    }
    // ---- KITCHEN: along the other party wall, from the door -----------------
    const kDepth = 0.62;
    if (!U.hotel && wK >= kDepth + 0.08 && D >= 3.4) {
      const kEnd = Math.min(D - (D >= 6 ? 2.6 : 1.4), Math.max(2.2, Math.min(3.4, D * 0.42)));
      if (kEnd > 1.6) plan.kitchen = { d0: 0.08, d1: kEnd, tFront: edgeK - sK * kDepth, tEdge: edgeK };
    }
    if (!U.hotel && !plan.kitchen && D >= 3.2 && plan.bath) {
      // no room beside the door: the run goes on the far side of the bath wall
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
    if (plan.bed && !plan.bedroom) {
      const edge = plan.bed.d - plan.bed.wide / 2;
      if (edge - front > 0.72) {
        plan.nightstand = edge - 0.26;
        plan.living.d1 = edge - 0.55;
      }
    }
    // a vacant unit is between tenants: the bed frame stays (the landlord's),
    // nothing else does.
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
  function skinAt(B, U, F, which, v, from, to, o) {
    // which: "d" = a face at constant depth v (runs along t), "t" = at lateral v
    const side = o.side;
    if (which === "d") {
      const p0 = F.P(v, from), p1 = F.P(v, to);
      if (U.alongX) B.skin("x", p0.z, p0.x, p1.x, side * U.inZ, remapGaps(o, F, v, true, U));
      else B.skin("z", p0.x, p0.z, p1.z, side * U.inX, remapGaps(o, F, v, true, U));
    } else {
      const p0 = F.P(from, v), p1 = F.P(to, v);
      if (U.alongX) B.skin("z", p0.x, p0.z, p1.z, side, remapGaps(o, F, v, false, U));
      else B.skin("x", p0.z, p0.x, p1.x, side, remapGaps(o, F, v, false, U));
    }
  }

  const PORC = 0xf4f4f2, CHROME = 0xc9cdd1, STEEL = 0xb9bec4;
  const COATS = [0x2c3440, 0x4a3b2c, 0x3b4636, 0x5a2e2e, 0x7a6a50, 0x23262b];

  /* WHAT HANGS BY THE DOOR AND WHAT STANDS UNDER IT. A coat was two blocks
     of colour against the wall, a garment in a wardrobe a coloured board, a
     shoe two bricks. These are the things, made of round prims in the
     floor's own buckets (the builder's B.box o.shape), building-local:
       coat     hung by its loop from a peg: the roll of the shoulders, a
                body that widens to the hem, a sleeve down each side, the
                collar, the button line, two pocket flaps
       garment  on a wooden hanger on a rail: the hook, the hanger's bar,
                the shoulders, the body
       shoes    a pair side by side: the sole, the vamp over the toes, the
                heel counter round the dark opening (boots: a shaft)
     The frame is a wall's: (ux, uz) along it, (nx, nz) out of it (for a
     pair of shoes: the way the toes point). Axis-aligned walls only. */
  function axes(nx, nz) {
    nx = Math.round(nx); nz = Math.round(nz);
    return { nx: nx, nz: nz, ux: -nz, uz: nx, alongX: Math.abs(nz) > 0.5 };
  }
  // one prim placed `a` along the wall, `o2` out from it, sized (along, up, out)
  function wprim(B, W, x, y, z, a, o2, la, h, lo, col, o) {
    const px = x + W.ux * a + W.nx * o2, pz = z + W.uz * a + W.nz * o2;
    o = o || {};
    if (o.shape === "hcyl") {
      // a barrel along the wall: the prim's own x turned onto the wall
      return B.box(px, y, pz, la, h, lo, col, Object.assign({}, o, { yaw: W.alongX ? 0 : Math.PI / 2 }));
    }
    return B.box(px, y, pz, W.alongX ? la : lo, h, W.alongX ? lo : la, col, o);
  }
  function shadeC(hex, f) {
    const r = Math.max(0, Math.min(255, (((hex >> 16) & 255) * f) | 0)), g = Math.max(0, Math.min(255, (((hex >> 8) & 255) * f) | 0)), b = Math.max(0, Math.min(255, ((hex & 255) * f) | 0));
    return (r << 16) | (g << 8) | b;
  }
  // a peg on the wall at (x, y, z), sticking out `len`
  function peg(B, W, x, y, z, len, col) {
    const px = x + W.nx * len / 2, pz = z + W.nz * len / 2;
    B.box(px, y, pz, len, 0.022, 0.022, col == null ? 0x3a3530 : col, { shape: "hcyl", seg: 8, yaw: W.alongX ? Math.PI / 2 : 0 });
    B.box(x + W.nx * (len - 0.006), y + 0.008, z + W.nz * (len - 0.006), 0.03, 0.03, 0.03, col == null ? 0x3a3530 : col, { shape: "oct" });
  }
  // a coat hanging from the peg at (x, y, z) on a wall facing (nx, nz); o.long: a topcoat
  function coat(B, x, y, z, nx, nz, col, o) {
    o = o || {};
    const W = axes(nx, nz), L = o.long ? 1.0 : 0.78, dk = shadeC(col, 0.72), lt = shadeC(col, 1.12);
    const out = 0.085;                                    // the coat's middle off the wall
    peg(B, W, x, y, z, 0.07, o.peg);
    // the loop over the peg, the collar, the shoulders' roll
    wprim(B, W, x, y - 0.035, z, 0, out - 0.02, 0.03, 0.06, 0.012, dk);
    wprim(B, W, x, y - 0.075, z, 0, out, 0.15, 0.065, 0.115, dk, { shape: "cyl", seg: 10, taper: 1.15 });
    wprim(B, W, x, y - 0.115, z, 0, out, 0.4, 0.085, 0.125, col, { shape: "hcyl", seg: 10 });
    // the body, wider at the hem than at the chest
    const top = y - 0.13, TP = 1.2;
    wprim(B, W, x, top - L / 2, z, 0, out, 0.38, L, 0.12, col, { shape: "cyl", seg: 12, taper: TP, faces: 8 });
    // the sleeves down its sides, narrower at the cuff
    for (const s of [-1, 1]) wprim(B, W, x, y - 0.14 - 0.29, z, s * 0.205, out + 0.008, 0.085, 0.58, 0.095, lt, { shape: "cyl", seg: 8, taper: 0.88, faces: 8 });
    // its front face at a height (the body flares toward the hem)
    const front = function (yy) { return out + 0.06 * (1 + (TP - 1) * Math.max(0, Math.min(1, (top - yy) / L))); };
    // the button line, the buttons and the pocket flaps on it
    const b0 = top - 0.05, b1 = top - L + 0.1;
    wprim(B, W, x, (b0 + b1) / 2, z, 0, (front(b0) + front(b1)) / 2, 0.016, b0 - b1, front(b1) - front(b0) + 0.006, dk);
    for (let q = 0; q < 4; q++) { const yy = top - 0.09 - q * (L - 0.3) / 3; wprim(B, W, x, yy, z, 0.026, front(yy) + 0.004, 0.02, 0.02, 0.01, 0xd8d2c4, { shape: "hcyl", seg: 6 }); }
    const py = top - L * 0.62;
    for (const s of [-1, 1]) wprim(B, W, x, py, z, s * 0.1, front(py) + 0.003, 0.115, 0.028, 0.012, dk);
  }
  // a garment on a hanger on a rail at height y; (wx, wz) is the way its shoulders run
  function garment(B, x, y, z, wx, wz, col, o) {
    o = o || {};
    const W = axes(-wz, wx), L = o.len || 0.72, dk = shadeC(col, 0.78);
    // (axes(n) runs along (-n.z, n.x): handing it (-wz, wx) runs it along (wx, wz))
    B.box(x, y + 0.025, z, 0.012, 0.05, 0.012, 0x9a9690, { shape: "cyl", seg: 6 });            // the hook over the rail
    wprim(B, W, x, y - 0.02, z, 0, 0, 0.4, 0.024, 0.016, o.hanger == null ? 0x8a6a48 : o.hanger, { shape: "hcyl", seg: 6 });
    wprim(B, W, x, y - 0.055, z, 0, 0, 0.4, 0.06, 0.055, col, { shape: "hcyl", seg: 8 });
    wprim(B, W, x, y - 0.08 - L / 2, z, 0, 0, 0.38, L, 0.05, col, { shape: "cyl", seg: 10, taper: 1.1, faces: 8 });
    wprim(B, W, x, y - 0.07, z, 0, 0, 0.12, 0.05, 0.058, dk, { shape: "cyl", seg: 8 });       // its collar
  }
  // a pair of shoes on the floor at (x, fy, z), the toes toward (nx, nz); o.boots
  function shoes(B, x, fy, z, nx, nz, col, o) {
    o = o || {};
    const W = axes(nx, nz), dk = shadeC(col, 0.55), sole = o.sole == null ? 0x1c1b1a : o.sole;
    for (const s of [-1, 1]) {
      const a = s * 0.062;
      wprim(B, W, x, fy + 0.011, z, a, 0, 0.098, 0.022, 0.275, sole, { shape: "cyl", seg: 10 });
      wprim(B, W, x, fy + 0.046, z, a, 0.045, 0.088, 0.05, 0.17, col, { shape: "cyl", seg: 10, taper: 1.06 });
      const hh = o.boots ? 0.22 : 0.075;
      wprim(B, W, x, fy + 0.022 + hh / 2, z, a, -0.07, 0.084, hh, 0.11, col, { shape: "cyl", seg: 10 });
      wprim(B, W, x, fy + 0.022 + hh + 0.002, z, a, -0.072, 0.062, 0.004, 0.082, dk, { shape: "cyl", seg: 8 });   // the opening
    }
  }
  // a hook rail on the wall: a board with `n` pegs, centred at (x, y, z); returns the peg points
  function hookRail(B, x, y, z, nx, nz, len, n, wood) {
    const W = axes(nx, nz), out = [];
    wprim(B, W, x, y, z, 0, 0.01, len, 0.09, 0.02, wood);
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * (len - 0.12) / Math.max(1, n - 1);
      const p = { x: x + W.ux * a + W.nx * 0.02, y: y - 0.01, z: z + W.uz * a + W.nz * 0.02 };
      out.push(p);
    }
    return out;
  }

  // A POTTED PLANT is the kit's F.planter (one plant for every interior in
  // the game): a snake plant on a sill, a ficus in a living-room corner.
  function plant(B, x, z, y, big, salt) {
    return B.furn("planter", x, z, (Math.round(salt || 0) & 3) * Math.PI / 2,
      { atY: y, kind: big ? "tree" : "snake", s: big ? 0.82 : 0.55 });
  }
  // A TABLE LAMP standing ON a surface at yb: turned base, stem, a drum shade
  // that is CLOTH (lit by its own bulb's baked source, so it glows the way
  // fabric does) and the bright mouth under it. The old one was a lit cube
  // hovering 6 cm over a 4 cm puck: the floating white block beside the bed.
  function tableLamp(B, x, z, yb, o) {
    o = o || {};
    const sh = o.shade == null ? 0xe9dfcc : o.shade, base = o.base == null ? 0x6a5a48 : o.base;
    B.box(x, yb + 0.02, z, 0.13, 0.04, 0.13, base);
    B.box(x, yb + 0.07, z, 0.08, 0.06, 0.08, base);
    B.box(x, yb + 0.165, z, 0.016, 0.13, 0.016, 0x9a9690);
    B.box(x, yb + 0.285, z, 0.28, 0.13, 0.28, sh);                                  // drum 0.22..0.35
    B.box(x, yb + 0.37, z, 0.21, 0.04, 0.21, sh);                                   // crown 0.35..0.39
    B.box(x, yb + 0.218, z, 0.25, 0.004, 0.25, 0xfff0d0, { glow: true, faces: 8 });  // the lit mouth
    B.lamp(x, z, yb + 0.28, { r: o.r || 2.4, i: o.i == null ? 0.42 : o.i, rect: o.rect || undefined });
  }
  // A BEDSIDE TABLE whose drawer faces +d or +t (dirD/dirT = the room side):
  // four short legs, a carcass, a drawer with a pull, a top that oversails.
  // Returns the top's height.
  function nightstand(B, F, d, t, col, dirD, dirT) {
    const y = B.fy;
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2)
      fbox(B, F, d + a * 0.17, y + 0.04, t + b * 0.15, 0.035, 0.08, 0.035, col);
    fbox(B, F, d, y + 0.29, t, 0.4, 0.42, 0.36, col, { solid:true });                                // carcass 0.08..0.50
    fbox(B, F, d, y + 0.51, t, 0.44, 0.02, 0.4, col);                                // top → 0.52
    const fd = d + dirD * 0.186, ft = t + dirT * 0.186;
    fbox(B, F, fd, y + 0.42, ft, dirD ? 0.012 : 0.36, 0.13, dirD ? 0.36 : 0.012, col);             // drawer
    fbox(B, F, fd + dirD * 0.012, y + 0.42, ft + dirT * 0.012, dirD ? 0.012 : 0.1, 0.018, dirD ? 0.1 : 0.012, 0xb9b4aa);   // pull
    return y + 0.52;
  }
  // A CLOSE-COUPLED WC against the wall at d = 0, facing +d, at lateral t:
  // trap pedestal, a bowl with a narrower rounded front, a seat, the lid (up
  // or down), the cistern and its flush plate. Real sizes: seat 0.40, 0.64
  // projection off the wall, cistern top 0.82.
  function toilet(B, F, t, lidUp) {
    const y = B.fy;
    fbox(B, F, 0.11, y + 0.61, t, 0.17, 0.4, 0.38, PORC);                // cistern 0.41..0.81
    fbox(B, F, 0.11, y + 0.82, t, 0.19, 0.02, 0.4, 0xeeeeec);             // its lid
    fbox(B, F, 0.11, y + 0.834, t, 0.07, 0.008, 0.07, CHROME);            // flush plate
    fbox(B, F, 0.33, y + 0.13, t, 0.3, 0.26, 0.2, PORC);                  // trap pedestal
    fbox(B, F, 0.36, y + 0.32, t, 0.34, 0.12, 0.36, PORC);                // bowl
    fbox(B, F, 0.575, y + 0.32, t, 0.11, 0.12, 0.28, PORC);               // its rounded front
    fbox(B, F, 0.41, y + 0.39, t, 0.44, 0.02, 0.35, 0xfafaf8);            // seat → 0.40
    if (lidUp) fbox(B, F, 0.215, y + 0.61, t, 0.02, 0.4, 0.33, 0xfafaf8);
    else fbox(B, F, 0.41, y + 0.41, t, 0.43, 0.02, 0.34, 0xf3f3f1);
  }
  // A VANITY against a wall along d at lateral tWall (its face), opening
  // toward s: plinth, carcass, a pair of doors, a stone counter at 0.84, an
  // inset basin (white rim, the bowl in shadow), a pillar tap.
  function vanity(B, F, dC, tWall, s) {
    const y = B.fy, tc = tWall + s * 0.23;
    fbox(B, F, dC, y + 0.05, tc - s * 0.03, 0.56, 0.1, 0.38, 0x2a2a2a);            // plinth, set back
    fbox(B, F, dC, y + 0.45, tc, 0.6, 0.7, 0.44, 0xeae9e4);                          // carcass 0.10..0.80
    fbox(B, F, dC, y + 0.45, tc + s * 0.226, 0.586, 0.66, 0.012, 0xf5f5f1);          // doors
    fbox(B, F, dC, y + 0.45, tc + s * 0.233, 0.004, 0.64, 0.004, 0x8e8e8a);          // their meeting line
    for (const e of [-1, 1]) fbox(B, F, dC + e * 0.05, y + 0.68, tc + s * 0.24, 0.012, 0.1, 0.012, CHROME);
    fbox(B, F, dC, y + 0.82, tc + s * 0.01, 0.63, 0.04, 0.47, 0xd6d2ca);             // counter → 0.84
    fbox(B, F, dC, y + 0.845, tc + s * 0.03, 0.46, 0.01, 0.34, PORC);               // basin rim → 0.85
    fbox(B, F, dC, y + 0.8505, tc + s * 0.035, 0.38, 0.001, 0.26, 0xc4c9ca);        // the bowl in shadow
    fbox(B, F, dC, y + 0.94, tWall + s * 0.06, 0.035, 0.18, 0.035, CHROME);          // tap
    fbox(B, F, dC, y + 1.02, tWall + s * 0.11, 0.03, 0.025, 0.1, CHROME);            // spout
    fbox(B, F, dC + 0.05, y + 1.05, tWall + s * 0.06, 0.012, 0.012, 0.06, CHROME);   // lever
  }
  function frameArt(B, F, U, d, y, t, w, h, onDepthFace, faceSign, col) {
    // a framed print hung on a wall: onDepthFace = the wall is at constant d
    const bd = 0.03;
    if (onDepthFace) {
      fbox(B, F, d + faceSign * bd / 2, y, t, bd, h, w, 0x1d1b19);
      fbox(B, F, d + faceSign * (bd + 0.003), y, t, 0.004, h - 0.08, w - 0.08, 0xf2eee6);
      fbox(B, F, d + faceSign * (bd + 0.006), y, t, 0.004, h - 0.2, w - 0.2, col);
    } else {
      fbox(B, F, d, y, t + faceSign * bd / 2, w, h, bd, 0x1d1b19);
      fbox(B, F, d, y, t + faceSign * (bd + 0.003), w - 0.08, h - 0.08, 0.004, 0xf2eee6);
      fbox(B, F, d, y, t + faceSign * (bd + 0.006), w - 0.2, h - 0.2, 0.004, col);
    }
    // A skyline in relief, with ochre sky and two banks of buildings.
    // Reuse the wall bucket instead of painting a unique texture per flat.
    const print = function (u,v,a,b,layer,color) {
      const out = faceSign * (.039 + layer*.002);
      if (onDepthFace) fbox(B,F,d+out,y+v,t+u,.002,b,a,color);
      else fbox(B,F,d+u,y+v,t+out,a,b,.002,color);
    };
    const width = w-.2, high = h-.2;
    print(0,-high*.31,width,high*.38,0,shadeC(col,.56));
    for (let i=0; i<6; i++) {
      const h1 = high*(.1+.43*H(i,d+t,0xa85));
      print(width*(i-2.5)/6,-high*.23+h1/2,width*.14,h1,1,shadeC(col, .47+.08*(i%3)));
    }
    print(-width*.27,high*.28,width*.09,high*.14,2,0xf0d198);
    print(0,-high*.35,width,high*.3,2,0x31444f);
  }
  const ART = [0x5a7a9a, 0xb87a4a, 0x3a5a4a, 0x9a4a4a, 0xc8a86a, 0x4a4a6a, 0x7a8a6a];

  /* ========================================================================
     THE KITCHEN RUN — a fitted kitchen, built the way one is: a plinth set
     back for your toes, 600 carcasses with doors and a drawer line, a 40 mm
     worktop at 0.92 that oversails the doors, a sink and a hob each CENTRED
     on their own unit (the oven is under the hob), wall units at 1.50-2.20
     with a chimney hood between them over the hob, tiled splashback, and a
     fridge-freezer at the door end. Everything the old run did as one slab
     with its sink and hob buried INSIDE the worktop (both boxes sat below the
     worktop's top face, so neither was ever visible).
     ======================================================================== */
  function drawKitchen(B, U, F, plan, salt, vacant) {
    const k = plan.kitchen, fy = B.fy, ceil = B.ceil;
    const s = k.behindBath ? plan.sB : plan.sK;          // which party wall it hugs (+t side of the room = -s)
    const tE = k.tEdge, tC = tE - s * 0.31;             // cabinet centre line
    const d0 = k.d0, d1 = k.d1;
    const body = [0x55606e, 0xe6e2da, 0x3c4a3c, 0x7a5a3e][(H(salt, 3, 0xC17) * 4) | 0];
    const top = [0xd9d6cf, 0x2a2a2a, 0xb9aa90][(H(salt, 4, 0xC18) * 3) | 0];
    const face = tC - s * 0.29;                          // the carcass front face
    // ---- fridge-freezer by the door end --------------------------------------
    const frD = d0 + 0.36;
    fbox(B, F, frD, fy + 0.93, tC, 0.68, 1.86, 0.62, 0xdcdcda, { solid:true });
    fbox(B, F, frD, fy + 1.24, face - s * 0.021, 0.66, 0.008, 0.004, 0x8a8a8a);          // freezer door split
    for (const hy of [0.98, 1.5]) fbox(B, F, frD + 0.27, fy + hy, face - s * 0.0325, 0.025, hy < 1 ? 0.32 : 0.22, 0.025, 0x9a9a9a);
    // ---- base units ------------------------------------------------------------
    const b0 = d0 + 0.72, bL = Math.max(0.6, d1 - b0);
    const n = Math.max(1, Math.floor(bL / 0.58)), uw = bL / n;
    const unitC = function (i) { return b0 + uw * (i + 0.5); };
    const sinkI = Math.min(n - 1, Math.max(0, Math.round(n * 0.35 - 0.5)));
    let hobI = Math.min(n - 1, Math.max(0, Math.round(n * 0.8 - 0.5)));
    if (hobI === sinkI && n > 1) hobI = sinkI === n - 1 ? n - 2 : n - 1;
    const hasHob = hobI !== sinkI;                      // a one-unit run is a sink and a worktop
    fbox(B, F, b0 + bL / 2, fy + 0.05, tC + s * 0.03, bL, 0.1, 0.52, 0x262626);           // plinth, 6 cm back
    fbox(B, F, b0 + bL / 2, fy + 0.49, tC, bL, 0.78, 0.58, body, { solid:true });                         // carcasses 0.10..0.88
    fbox(B, F, b0 + bL / 2, fy + 0.9, tC - s * 0.01, bL + 0.02, 0.04, 0.62, top);         // worktop → 0.92
    for (let i = 0; i < n; i++) {
      const uc = unitC(i), oven = i === hobI && hasHob;
      if (oven) {
        fbox(B, F, uc, fy + 0.8, face - s * 0.011, uw - 0.006, 0.1, 0.022, 0x1d1f22);                  // control strip
        fbox(B, F, uc, fy + 0.43, face - s * 0.011, uw - 0.006, 0.6, 0.022, 0x2a2c30);                 // oven door
        fbox(B, F, uc, fy + 0.45, face - s * 0.023, uw - 0.12, 0.34, 0.003, 0x0e0f10);                 // its window
        fbox(B, F, uc, fy + 0.7, face - s * 0.045, uw - 0.14, 0.02, 0.02, STEEL);                     // bar handle
        continue;
      }
      fbox(B, F, uc, fy + 0.79, face - s * 0.009, uw - 0.006, 0.14, 0.018, body);                     // drawer
      fbox(B, F, uc, fy + 0.415, face - s * 0.009, uw - 0.006, 0.59, 0.018, body);                    // door
      fbox(B, F, uc, fy + 0.8, face - s * 0.026, 0.16, 0.015, 0.015, STEEL);                          // drawer pull
      fbox(B, F, uc + (i % 2 ? -1 : 1) * (uw / 2 - 0.05), fy + 0.6, face - s * 0.026, 0.015, 0.12, 0.015, STEEL);   // door pull
    }
    // sink: steel rim ON the worktop, the bowl in shadow, a gooseneck tap
    const sinkD = unitC(sinkI);
    fbox(B, F, sinkD, fy + 0.922, tC - s * 0.02, Math.min(0.56, uw - 0.04), 0.004, 0.46, STEEL);
    fbox(B, F, sinkD, fy + 0.9245, tC - s * 0.03, Math.min(0.46, uw - 0.12), 0.001, 0.36, 0x5f666c);
    fbox(B, F, sinkD, fy + 1.06, tE - s * 0.07, 0.035, 0.28, 0.035, CHROME);
    fbox(B, F, sinkD, fy + 1.2, tE - s * 0.16, 0.03, 0.03, 0.2, CHROME);
    fbox(B, F, sinkD, fy + 1.16, tE - s * 0.255, 0.028, 0.07, 0.028, CHROME);
    // hob: ceramic glass on the worktop over the oven, four rings
    const hobD = unitC(hobI);
    if (hasHob) {
      fbox(B, F, hobD, fy + 0.923, tC - s * 0.02, Math.min(0.58, uw - 0.02), 0.006, 0.51, 0x121314);
      for (const a of [-1, 1]) for (const c2 of [-1, 1])
        fbox(B, F, hobD + a * 0.13, fy + 0.9265, tC - s * 0.02 + c2 * 0.12, 0.17, 0.001, 0.17, 0x2c2d2f);
    }
    // splashback tile to the underside of the wall units
    skinAt(B, U, F, "t", tE - s * 0.012, b0, d1, { side: -s, mat: "subway", tint: 0xffffff, h: 1.5, noSkirt: true });
    // wall units either side of a chimney hood over the hob
    const wu = function (ua, ub) {
      if (ub - ua < 0.3) return;
      const L = ub - ua, m = (ua + ub) / 2;
      fbox(B, F, m, fy + 1.85, tE - s * 0.17, L, 0.7, 0.34, body);
      const nn = Math.max(1, Math.round(L / 0.5)), dw = L / nn;
      for (let i = 0; i < nn; i++) {
        const c = ua + dw * (i + 0.5);
        fbox(B, F, c, fy + 1.85, tE - s * 0.347, dw - 0.006, 0.68, 0.014, body);
        fbox(B, F, c + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), fy + 1.56, tE - s * 0.36, 0.015, 0.1, 0.015, STEEL);
      }
      fbox(B, F, m, fy + 1.497, tE - s * 0.3, L - 0.06, 0.006, 0.03, 0xfff3d8, { glow: true, faces: 8 });   // under-cabinet LED
    };
    if (hasHob) {
      const hh = 0.32;
      wu(b0, hobD - hh);
      wu(hobD + hh, d1);
      fbox(B, F, hobD, fy + 1.65, tE - s * 0.25, 0.6, 0.1, 0.5, STEEL);                  // hood canopy 1.60..1.70
      fbox(B, F, hobD, (fy + 1.7 + ceil) / 2, tE - s * 0.14, 0.26, ceil - fy - 1.7, 0.26, STEEL);   // chimney
    } else wu(b0, d1);
    B.lamp(F.P(b0 + bL / 2, tE - s * 0.3).x, F.P(b0 + bL / 2, tE - s * 0.3).z, fy + 1.4, { r: 2.2, i: 0.35, color: 0xfff1d6 });
    // life on the worktop
    if (!vacant) {
      const topY = fy + 0.92;
      // the worktop things stand on the units that are NOT the sink or the hob
      const free = [];
      for (let i = 0; i < n; i++) if (i !== sinkI && !(hasHob && i === hobI)) free.push(i);
      if (free.length) {
        const kd = unitC(free[0]);
        fbox(B, F, kd, topY + 0.01, tC + s * 0.08, 0.18, 0.02, 0.18, 0x2a2a2a);        // kettle base
        fbox(B, F, kd, topY + 0.13, tC + s * 0.08, 0.16, 0.22, 0.15, 0xd8d8d6);        // kettle
        fbox(B, F, kd, topY + 0.25, tC + s * 0.08, 0.1, 0.02, 0.1, 0x2a2a2a);          // lid
        fbox(B, F, kd - 0.1, topY + 0.14, tC + s * 0.08, 0.03, 0.16, 0.05, 0x2a2a2a);  // handle
      }
      if (free.length > 1) {
        const cd = unitC(free[free.length - 1]);
        fbox(B, F, cd, topY + 0.01, tC - s * 0.05, 0.34, 0.02, 0.24, plan.wood);       // chopping board
        fbox(B, F, cd + 0.12, topY + 0.1, tE - s * 0.1, 0.1, 0.2, 0.14, 0x3a2e24);     // knife block
      }
      if (plan.tenant === "messy" || plan.tenant === "student") {
        for (let q = 0; q < 3; q++) fbox(B, F, sinkD - 0.04 + q * 0.03, fy + 0.93 + q * 0.022, tC - s * 0.03, 0.24, 0.02, 0.24, 0xefefef);   // dishes in the sink
        if (hasHob) {
          fbox(B, F, hobD + 0.13, topY + 0.05, tC - s * 0.14, 0.26, 0.09, 0.26, 0x3a3a3a);                 // a pan left on
          fbox(B, F, hobD + 0.13, topY + 0.07, tC - s * 0.36, 0.03, 0.02, 0.2, 0x1a1a1a);                  // its handle, out over the front
        }
      }
      // (no child's chair at the run's end: that is where the way into the room is)
    }
    B.light(F.P((d0 + d1) / 2, tC - s * 0.7).x, F.P((d0 + d1) / 2, tC - s * 0.7).z, { kind: "dome", r: 4.2, i: 0.55 });
  }
  // a wooden high chair: splayed legs, a seat at 0.55, a back, a tray. LOOSE
  // (B.loose: a 5 kg chair you knock flat), drawn in its own frame: x across
  // (the frame's t), z toward the tray (+d), y from the floor (box centres)
  function highChairParts(box) {
    const c = 0xe8d8b8;
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2)
      box(b * 0.2, 0.28, a * 0.2, 0.035, 0.56, 0.035, c);
    for (let a = -1; a <= 1; a += 2) box(0, 0.12, a * 0.2, 0.4, 0.03, 0.03, c);     // foot bars
    box(0, 0.57, 0, 0.34, 0.03, 0.36, c);                                           // seat
    box(0, 0.8, -0.17, 0.32, 0.44, 0.03, c);                                        // back
    box(0, 0.76, 0.2, 0.42, 0.025, 0.2, 0xf4f2ec);                                  // tray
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
     THE BATHROOM — WC on the corridor wall, a vanity and mirror cabinet on the
     hall wall, a walk-in shower in the far corner tiled to 2.1 m with a glass
     screen on a wall channel, a rain head on a riser, a mixer, a towel and a
     bath mat. The door opens IN and stands against the wall when that wall
     is clear of the shower.
     ======================================================================== */
  function drawBath(B, U, F, plan, paint, vacant) {
    const bt = plan.bath, sB = plan.sB, fy = B.fy;
    const t0 = Math.min(bt.tWall, bt.tEdge), t1 = Math.max(bt.tWall, bt.tEdge);
    const tw = bt.tWall;
    const tin = tw + sB * 0.06;                             // the hall wall's bath-side face
    const bw = Math.abs(bt.tEdge - tin);
    const shW = Math.min(0.9, bw * 0.5), shD = Math.min(1.0, bt.d1 - 0.3);
    const shT = bt.tEdge - sB * (shW / 2 + 0.02), shDc = bt.d1 - 0.07 - shD / 2;
    const bwDoor = bt.doorW || 0.96;
    const leafIn = bw - shW - bwDoor > 0.04;
    wallAlong(B, U, F, tw, 0.02, bt.d1, { gaps: [{ c: bt.doorD, w: bwDoor, h: 2.05, leaf: leafIn ? { hinge: 1, side: sB } : null }], tint: paint, mat: "plaster" });
    wallAcross(B, U, F, bt.d1, t0 - (sB < 0 ? 0 : 0.06), t1 + (sB < 0 ? 0.06 : 0), { tint: paint, mat: "plaster" });
    // TILE. Wet walls to 1.25 m, and the shower's two walls to 2.1 m. The far
    // wall's tile now sits ON its face (it used to hang 2 cm off it).
    const shA = bt.tEdge - sB * (shW + 0.04);
    const shLo = Math.min(shA, bt.tEdge), shHi = Math.max(shA, bt.tEdge);
    const dryLo = sB > 0 ? t0 + 0.02 : shHi, dryHi = sB > 0 ? shLo : t1 - 0.02;
    skinAt(B, U, F, "d", bt.d1 - 0.05, dryLo, dryHi, { side: -1, mat: "subway", tint: 0xffffff, h: 1.25, noSkirt: true });
    skinAt(B, U, F, "d", bt.d1 - 0.05, shLo, shHi, { side: -1, mat: "subway", tint: 0xffffff, h: 2.1, noSkirt: true });
    skinAt(B, U, F, "d", 0.012, t0 + 0.02, t1 - 0.02, { side: 1, mat: "subway", tint: 0xffffff, h: 1.25, noSkirt: true });
    skinAt(B, U, F, "t", bt.tEdge - sB * 0.008, bt.d1 - 0.07 - shD - 0.02, bt.d1 - 0.07, { side: -sB, mat: "subway", tint: 0xffffff, h: 2.1, noSkirt: true });
    // WC against the corridor wall, 0.45 off the hall wall; paper beside it
    const wcT = tin + sB * 0.45;
    toilet(B, F, wcT, H(U.n | 0, 5, 0x7C1) < 0.3);
    fbox(B, F, 0.62, fy + 0.72, tin + sB * 0.03, 0.14, 0.02, 0.05, CHROME);
    fbox(B, F, 0.62, fy + 0.66, tin + sB * 0.07, 0.11, 0.11, 0.11, 0xf8f6f0);
    // shower: low tray, glass screen on a channel, mixer, riser, rain head
    fbox(B, F, shDc, fy + 0.02, shT, shD, 0.04, shW, 0xeeeeec);
    fbox(B, F, shDc, fy + 0.041, shT, 0.1, 0.002, 0.1, 0x9a9ea2);                    // waste
    const gT = shT - sB * (shW / 2);
    fbox(B, F, shDc, fy + 1.05, gT, shD, 1.9, 0.01, 0xcfe3ea, { glass: true });
    fbox(B, F, bt.d1 - 0.075, fy + 1.05, gT, 0.02, 1.9, 0.03, CHROME);              // wall channel
    fbox(B, F, shDc, fy + 2.005, gT, shD, 0.012, 0.02, CHROME);                      // top rail
    const wf = bt.tEdge - sB * 0.02;                                                 // the tiled face
    fbox(B, F, shDc, fy + 1.05, wf - sB * 0.01, 0.13, 0.13, 0.02, CHROME);           // mixer plate
    fbox(B, F, shDc, fy + 1.05, wf - sB * 0.05, 0.02, 0.02, 0.07, CHROME);           // lever
    fbox(B, F, shDc, fy + 1.6, wf - sB * 0.02, 0.022, 1.0, 0.022, CHROME);           // riser
    fbox(B, F, shDc, fy + 2.1, wf - sB * 0.17, 0.022, 0.022, 0.3, CHROME);           // arm
    fbox(B, F, shDc, fy + 2.08, wf - sB * 0.3, 0.22, 0.014, 0.22, CHROME);           // rain head
    // basin + mirror cabinet on the hall wall (inside), clear of the wider 0.96 m door
    const bnD = 0.88;
    if (Math.abs(bnD - bt.doorD) > 0.82) {
      vanity(B, F, bnD, tin, sB);
      fbox(B, F, bnD, fy + 1.55, tin + sB * 0.06, 0.55, 0.7, 0.12, 0xe4e4e0);        // mirror cabinet
      fbox(B, F, bnD, fy + 1.55, tin + sB * 0.1215, 0.53, 0.68, 0.003, 0xaebbc2);    // its mirror door
      fbox(B, F, bnD, fy + 1.97, tin + sB * 0.05, 0.5, 0.05, 0.08, 0xd8d8d4);        // bar light
      fbox(B, F, bnD, fy + 1.9445, tin + sB * 0.05, 0.46, 0.004, 0.05, 0xfff6e6, { glow: true, faces: 8 });
      B.loot(F.P(bnD, tin).x, F.P(bnD, tin).z, "medicine");
    }
    // towel on a rail on the party wall by the shower's open end, a bath mat
    const trD = bt.d1 - 0.07 - shD - 0.35;
    if (trD > 0.75) {
      fbox(B, F, trD, fy + 1.1, bt.tEdge - sB * 0.06, 0.5, 0.02, 0.02, CHROME);
      if (!vacant) {
        fbox(B, F, trD, fy + 0.9, bt.tEdge - sB * 0.075, 0.42, 0.4, 0.035, plan.accent);
        fbox(B, F, trD, fy + 1.1, bt.tEdge - sB * 0.06, 0.42, 0.035, 0.05, plan.accent);
      }
    }
    if (!vacant) fbox(B, F, shDc - shD / 2 - 0.26, fy + 0.004, shT, 0.45, 0.008, Math.min(0.72, shW), plan.accent, { faces: 4 });
    B.light(F.P(bt.d1 / 2, (bt.tEdge + tin) / 2).x, F.P(bt.d1 / 2, (bt.tEdge + tin) / 2).z,
      { kind: "dome", r: 3.2, i: 0.7, rect: (function () { const a = F.P(0, t0), b = F.P(bt.d1, t1); return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) }; })() });
  }

  /* ========================================================================
     THE FLAT, BUILT
     ======================================================================== */
  function drawUnit(B, U) {
    const plan = U.plan || CBZ.fitoutUnitPlan(U, 0);
    if (!plan) return;
    const F = plan.F || frame(U);
    const D = F.D, tLo = F.tLo, tHi = F.tHi, sB = plan.sB, sK = plan.sK;
    const fy = B.fy, y0 = B.y0, ceil = B.ceil;
    const isPlayerTenant = !!U.playerTenant;
    const vacant = !isPlayerTenant && plan.tenant === "vacant";
    const cleared = isPlayerTenant || (CBZ.fitoutRoomCleared && CBZ.fitoutRoomCleared(B, "u:" + U.id));
    const salt = (U.n | 0) * 7.1 + (U.floor | 0);
    const lit = function (d0, d1, t0, t1) { const a = F.P(d0, t0), b = F.P(d1, t1); return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) }; };
    const whole = lit(0, D, tLo, tHi);
    // every fixture in this flat lights THIS flat: light does not walk through
    // a party wall into next door (and the bake only tests what can reach).
    const B0 = B;
    B = Object.assign({}, B0, {
      light: function (x, z, o) { o = Object.assign({}, o || {}); if (!o.rect) o.rect = whole; return B0.light(x, z, o); },
      lamp: function (x, z, y, o) { o = Object.assign({}, o || {}); if (!o.rect) o.rect = whole; return B0.lamp(x, z, y, o); },
    });

    // ---- FLOORS: oak through the flat, ceramic in the bath and kitchen ------
    const wet = [];
    if (plan.bath) wet.push(lit(0, plan.bath.d1, Math.min(plan.bath.tWall, plan.bath.tEdge), Math.max(plan.bath.tWall, plan.bath.tEdge)));
    const floorMat = vacant ? "concrete" : (plan.tenant === "student" || plan.tenant === "messy" ? "vinyl" : "wood");
    const dryHoles = wet.slice();
    B.plane(whole.x0, whole.z0, whole.x1, whole.z1, fy, floorMat, floorMat === "wood" ? 0xffffff : 0xf4efe6,
      { cell: 1.0, holes: dryHoles.concat(B.holes()) });
    for (let i = 0; i < wet.length; i++) B.plane(wet[i].x0, wet[i].z0, wet[i].x1, wet[i].z1, fy + 0.004, "tile", 0xffffff, { cell: 0.6 });
    if (plan.kitchen && !vacant) {
      const kr = lit(plan.kitchen.d0, plan.kitchen.d1 + 0.2, plan.kitchen.tEdge, plan.kitchen.tFront - sK * 0.7 * (plan.kitchen.behindBath ? -1 : 1));
      B.plane(kr.x0, kr.z0, kr.x1, kr.z1, fy + 0.004, "tile", 0xe8e4dc, { cell: 0.6 });
    }

    // a finished ceiling (the slab's underside is raw concrete)
    B.plane(whole.x0, whole.z0, whole.x1, whole.z1, ceil - 0.01, "plaster", vacant ? 0xe6e4df : 0xf6f4f0, { down: true, cell: 1.2, holes: B.holes("ceil") });

    // ---- PAINT: the flat's own walls (party walls + the corridor wall) ------
    const paint = vacant ? 0xe9e6df : plan.paint;
    skinAt(B, U, F, "d", 0, tLo, tHi, { side: 1, tint: paint, gaps: [{ c: 0, w: 1.24, h: 2.2 }] });
    if (U.partyLo) skinAt(B, U, F, "t", tLo, 0, D, { side: 1, tint: paint });
    if (U.partyHi) skinAt(B, U, F, "t", tHi, 0, D, { side: -1, tint: paint });
    // the inside of the front door frame
    fbox(B, F, 0.02, y0 + 1.1, -0.62, 0.05, 2.2, 0.07, 0xf2efe8);
    fbox(B, F, 0.02, y0 + 1.1, 0.62, 0.05, 2.2, 0.07, 0xf2efe8);
    fbox(B, F, 0.02, y0 + 2.23, 0, 0.05, 0.07, 1.32, 0xf2efe8);

    if (plan.bath) drawBath(B, U, F, plan, paint, vacant);
    if (plan.kitchen) drawKitchen(B, U, F, plan, salt, vacant);
    else if (U.hotel && plan.bath) {
      // A GUEST ROOM'S ENTRY: on the wall a flat's kitchen ran down, a dresser
      // under a mirror with the minibar in it and a lamp on it, and a
      // luggage rack: two folding frames and their straps
      const kT = plan.edgeK, s2 = sK, d1 = Math.min(plan.bath.d1 - 0.15, 2.4);
      if (d1 > 1.6 && Math.abs(kT) >= 1.1) {
        const dc = 0.3 + 0.55, p = F.P(dc, kT - s2 * 0.25);
        B.furn("credenza", p.x, p.z, F.yaw(0, -s2), { len: 1.1, h: 0.78, deep: 0.46, n: 2, tone: { wood: plan.wood } });
        fbox(B, F, dc, fy + 1.5, kT - s2 * 0.02, 0.9, 0.85, 0.025, 0x3a3026);                 // the mirror's frame
        fbox(B, F, dc, fy + 1.5, kT - s2 * 0.035, 0.82, 0.77, 0.004, 0xaebbc2);               // its glass
        const lp = F.P(dc + 0.35, kT - s2 * 0.25);
        tableLamp(B, lp.x, lp.z, fy + 0.78, { r: 2.2, i: 0.34 });
        // Courtesy tray, water and tumblers on the guest-room dresser.
        const trayT = kT - s2*.24;
        fbox(B,F,dc-.18,fy+.79,trayT,.55,.02,.3,0x4b3930);
        for (const e of [-1,1]) {
          fbox(B,F,dc-.27,fy+.86,trayT+e*.074,.08,.12,.08,0xdadfdc,{shape:"cyl",seg:8});
          fbox(B,F,dc-.08,fy+.93,trayT+e*.074,.072,.26,.072,0x91adb2,{shape:"cyl",seg:8});
          fbox(B,F,dc-.08,fy+1.075,trayT+e*.074,.036,.03,.036,0x31566f,{shape:"cyl",seg:8});
        }
        const rc = Math.min(plan.bath.d1 - 0.34, dc + 1.0);
        if (rc - 0.32 > dc + 0.6) {
          for (const e of [-1, 1]) for (const q of [-1, 1]) fbox(B, F, rc + e * 0.26, fy + 0.25, kT - s2 * (0.3 + q * 0.18), 0.025, 0.5, 0.025, 0x6a5038);
          for (const q of [-1, 1]) fbox(B, F, rc, fy + 0.5, kT - s2 * (0.3 + q * 0.18), 0.56, 0.03, 0.03, 0x6a5038);
          for (const e of [-0.15, 0, 0.15]) fbox(B, F, rc + e, fy + 0.515, kT - s2 * 0.3, 0.05, 0.006, 0.38, 0x2a2a30);
          if (B.h(rc,salt,0xc45) < .65) {
            const t = kT - s2*.3;
            fbox(B,F,rc,fy+.638,t,.56,.24,.36,0x354454,{solid:true});
            fbox(B,F,rc,fy+.65,t,.565,.014,.365,0xb7ae95);
            for(const e of [-1,1]) fbox(B,F,rc+e*.083,fy+.79,t,.02,.064,.023,0x25262b);
            fbox(B,F,rc,fy+.83,t,.188,.022,.026,0x25262b);
          }
        }
      }
    }

    // ---- BEDROOM ----------------------------------------------------------------
    const bed = plan.bed;
    if (plan.bedroom) {
      const br = plan.bedroom;
      // the door opens INTO the bedroom and stands against the party-wall side
      wallAcross(B, U, F, br.d, tLo, tHi, { gaps: [{ c: br.gapT, w: br.gapW, h: 2.05, leaf: { hinge: sK, side: 1 } }], tint: paint, mat: "plaster" });
      B.light(F.P((br.d + D) / 2, (tLo + tHi) / 2).x, F.P((br.d + D) / 2, (tLo + tHi) / 2).z,
        { kind: "dome", r: 4.2, i: 0.55, rect: lit(br.d, D, tLo, tHi) });
    }
    if (bed && !vacant && !cleared) {
      const headD = plan.kind === "onebed" ? plan.bedroom.d + 0.3 : bed.d;
      if (plan.kind === "onebed") {
        // a bedside table each side of the headboard, a lamp ON each
        for (const s2 of [-1, 1]) {
          const nt = bed.t + s2 * (bed.wide / 2 + 0.3);
          if (nt < tLo + 0.24 || nt > tHi - 0.24) continue;
          // Keep the inside corner of the bedroom doorway clear. A stand
          // here can trap a body in the short gap before the wardrobe.
          if (s2 === sK && Math.abs(nt - plan.bedroom.gapT) < 1.02) continue;
          const ty = nightstand(B, F, headD, nt, plan.wood, 1, 0);
          const lp = F.P(headD - 0.04, nt);
          tableLamp(B, lp.x, lp.z, ty, { rect: lit(plan.bedroom.d, D, tLo, tHi) });
          if (s2 === 1) for (let q = 0; q < 3; q++)                                   // a stack of books, lying flat
            fbox(B, F, headD + 0.1, ty + 0.016 + q * 0.032, nt + (q - 1) * 0.012, 0.2 - q * 0.02, 0.03, 0.15 - q * 0.01, [0x7a2e2e, 0x2e4a7a, 0xc8b88a][q]);
        }
        const rugD = bed.d + 0.4;
        const rugW = Math.min(bed.wide + 1.0, tHi - tLo - 0.3);
        const rugT = Math.max(tLo + rugW/2 + .05, Math.min(tHi - rugW/2 - .05, bed.t));
        fbox(B, F, rugD, fy + 0.006, rugT, 1.6, 0.012, rugW, plan.rug, { faces: 4 });
        // a timber wardrobe on the kitchen-side party wall, clear of the bed and the door
        const wT = plan.edgeK - sK * 0.31;
        const bedEdge = bed.t + sK * bed.wide / 2;
        if ((wT - sK * 0.31 - bedEdge) * sK > 0.91) {
          const wd0 = plan.bedroom.d + 1.0, wd1 = Math.min(D - 0.3, wd0 + 1.4);
          const wp = F.P((wd0 + wd1) / 2, wT);
          if (wd1 - wd0 > 0.9 && B.furn("wardrobe", wp.x, wp.z, F.yaw(0, -sK), { len: wd1 - wd0, h: 2.1, deep: 0.6, tone: { wood: plan.wood } }))
            B.loot(wp.x, wp.z, "closet");
        }
        // art over the bed
        frameArt(B, F, U, plan.bedroom.d + 0.06, fy + 1.55, bed.t, Math.min(1.1, bed.wide), 0.7, true, 1, ART[(H(salt, 9, 0xA27) * ART.length) | 0]);
      } else {
        // alcove bed: one bedside table and a lamp at the window end
        const nd = plan.nightstand, ntT = plan.edgeB - sB * 0.25;
        if (nd != null) {
          const ty = nightstand(B, F, nd, ntT, plan.wood, 0, -sB);
          const lp = F.P(nd, ntT + sB * 0.04);
          tableLamp(B, lp.x, lp.z, ty, { r: 2.2, i: 0.36 });
        }
      }
      // WHAT IS UNDER THE MATTRESS
      const lootP = F.P(bed.d, bed.t);
      B.loot(lootP.x, lootP.z, "mattress");
      if (plan.tenant === "messy" || plan.tenant === "student") {
        // a heap of clothes: a few garments, not a blue brick
        const ld = bed.d + (plan.kind === "onebed" ? 1.35 : 0), lt = bed.t + sK * (bed.wide / 2 + 0.3);
        fbox(B, F, ld, fy + 0.04, lt, 0.55, 0.08, 0.45, 0x4a5a7a);
        fbox(B, F, ld + 0.08, fy + 0.1, lt - 0.05, 0.36, 0.06, 0.3, 0x2a2a2e);
        fbox(B, F, ld - 0.1, fy + 0.14, lt + 0.04, 0.26, 0.04, 0.22, 0xb8b0a0);
      }
    }

    // ---- LIVING -------------------------------------------------------------------
    const L = plan.living;
    if (L && !vacant && !cleared && L.d1 - L.d0 > 1.13) {
      const run = L.d1 - L.d0;
      const len = Math.min(2.2, run - 0.18);
      // A little asymmetry only where there really is room for it.
      const sofaD = (L.d0 + L.d1) / 2 + (plan.kitchen && !plan.kitchen.behindBath ? Math.min(0.5, (run - len) * 0.24) : 0);
      const W2 = tHi - tLo;
      if (W2 >= 3.18 && len >= 1.5) {
        // the room is arranged round the TV: sofa back to the bath-side party
        // wall, a coffee table 40 cm off its front, the TV on the opposite wall
        const sofaT = plan.edgeB - sB * 0.52;
        const sp = F.P(sofaD, sofaT);
        const sofa = B.furn("sofa", sp.x, sp.z, F.yaw(0, -sB), { len: len, tone: { cloth: plan.sofa } });
        // SOMEBODY HOME. propuse files a seat once (a rebuild's re-file is
        // deduped to null), so the first build's record is kept on the unit.
        if (sofa && sofa.seats && sofa.seats[0] && sofa.seats[0].rec) { U._sofaSeat = sofa.seats[0]; U._sofaSeats = sofa.seats.slice(); }
        const ctT = sofaT - sB * 1.02;
        const cp = F.P(sofaD, ctT);
        B.furn("coffee", cp.x, cp.z, F.yaw(0, -sB), { len: Math.min(1.1, len - 0.4), deep: 0.55 });
        fbox(B, F, sofaD, fy + 0.006, (sofaT + plan.edgeK) / 2, Math.min(len + 0.6, 2 * (L.d1 - sofaD)), 0.012, Math.min(2.4, Math.abs(plan.edgeK - sofaT) - 0.2), plan.rug, { faces: 4 });
        // coffee table life
        const topY = fy + 0.4;
        if (plan.tenant === "dealer") {
          fbox(B, F, sofaD - 0.2, topY + 0.02, ctT, 0.18, 0.04, 0.14, 0x202020);          // scale
          fbox(B, F, sofaD - 0.2, topY + 0.045, ctT, 0.12, 0.01, 0.1, 0x90a0a0, { glow: true });
          for (let q = 0; q < 6; q++) fbox(B, F, sofaD + 0.05 + (q % 3) * 0.07, topY + 0.01, ctT + (q > 2 ? 0.08 : -0.02), 0.05, 0.02, 0.05, 0xf4f4f4);
          fbox(B, F, sofaD + 0.3, topY + 0.03, ctT, 0.16, 0.06, 0.07, 0x3a6a3a);          // a banded stack
        } else if (plan.tenant === "messy" || plan.tenant === "student") {
          fbox(B, F, sofaD + 0.2, topY + 0.025, ctT, 0.4, 0.05, 0.4, 0xc8a070);          // pizza box
          for (let q = 0; q < 3; q++) fbox(B, F, sofaD - 0.25 + q * 0.09, topY + 0.06, ctT + (q - 1) * 0.1, 0.066, 0.12, 0.066, [0xc03030, 0x3060b0, 0xd0d0d0][q]);
        } else {
          fbox(B, F, sofaD, topY + 0.01, ctT + 0.05, 0.3, 0.02, 0.22, ART[(salt | 0) % ART.length]);   // a magazine
          fbox(B, F, sofaD + 0.25, topY + 0.05, ctT - 0.08, 0.09, 0.1, 0.09, 0xf2f2f0);               // a mug
        }
        // TV on a low console against the kitchen-side wall (past the kitchen run)
        const tvT = plan.edgeK - sK * 0.22;
        drawTV(B, F.P(sofaD, tvT).x, F.P(sofaD, tvT).z, F.yaw(0, sB), Math.min(1.8, len), salt);
        B.light(F.P(sofaD, (sofaT + tvT) / 2).x, F.P(sofaD, (sofaT + tvT) / 2).z, { kind: "pendant", drop: 0.55, r: 4.5, i: 0.55, shade: plan.accent });
        // a floor lamp at the sofa's end, a plant in the corner
        const flD = sofaD + (len / 2 + 0.3);
        if (flD < L.d1 - 0.2) {
          const fp = F.P(flD, sofaT);
          B.furn("lamp", fp.x, fp.z, 0, { h: 1.55 });
          B.lamp(fp.x, fp.z, fy + 1.4, { r: 3.0, i: 0.42 });
        }
        // Do not grow a tree through the end cushion or lampshade.
        if (L.d1 - flD > 0.94) {
          const pl = F.P(L.d1 - 0.38, plan.edgeB - sB * 0.38);
          plant(B, pl.x, pl.z, fy, true, salt);
        } else if (sofaD - len / 2 - L.d0 > 0.84 && sofaD - len / 2 - L.d0 < 2.1) {
          const pl = F.P(L.d0 + 0.4, plan.edgeB - sB * 0.38);
          plant(B, pl.x, pl.z, fy, true, salt);
        }
        // art over the sofa
        frameArt(B, F, U, sofaD, fy + 1.55, plan.edgeB - sB * 0.012, Math.min(1.2, len), 0.8, false, -sB, ART[(H(salt, 7, 0xA28) * ART.length) | 0]);
        // a small table + 2 chairs by the kitchen when there is floor for it
        const dnD = L.d0 + 0.8;
        if (W2 >= 3.76 && sofaD - len / 2 - dnD > 1.3) {
          const tp = F.P(dnD, (tLo + tHi) / 2 + sK * 0.3);
          B.furn("table", tp.x, tp.z, F.yaw(0, 1), { len: 0.9, deep: 0.8, seats: 2, tone: { wood: plan.wood, cloth: plan.sofa } });
          if (plan.tenant === "student") drawLaptop(B, tp.x, tp.z, fy + 0.745);
          if (plan.tenant === "family") highChair(B, F, dnD + 0.68, (tLo + tHi) / 2 + sK * 0.3);      // at the table, on the sofa's side
        }
      } else {
        // narrow: an armchair and a TV on a console, facing each other
        // Face across the room, leaving the route to the bed down the middle.
        const ap = F.P(sofaD, plan.edgeB - sB * 0.5);
        const chair = B.furn("armchair", ap.x, ap.z, F.yaw(0, -sB), { tone: { cloth: plan.sofa } });
        if (chair && chair.seats && chair.seats[0] && chair.seats[0].rec) U._sofaSeats = chair.seats.slice();
        const tp = F.P(sofaD, plan.edgeK - sK * 0.22);
        drawTV(B, tp.x, tp.z, F.yaw(0, sB), 1.0, salt);
        B.light((ap.x + tp.x) / 2, (ap.z + tp.z) / 2, { kind: "dome", r: 4, i: 0.5 });
      }
    }
    if (isPlayerTenant && L && L.d1 - L.d0 > 1.2) {
      // Tenant's own flat: warm ceiling light over his open room where his air
      // mattress squat sits (no conflicting NPC sofa/TV/resident).
      B.light(F.P((L.d0 + L.d1) / 2, (tLo + tHi) / 2).x, F.P((L.d0 + L.d1) / 2, (tLo + tHi) / 2).z, { kind: "pendant", drop: 0.45, r: 5.5, i: 0.65, shade: plan.accent });
    }
    if (!vacant && !plan.bedroom && L && L.d1 - L.d0 <= 1.13) {
      const p = F.P((L.d0 + L.d1) / 2, (tLo + tHi) / 2);
      B.light(p.x, p.z, { kind: "dome", r: 4.2, i: 0.6 });
    }

    // ---- THE ENTRY: shoes, hooks with coats on them, a mat -----------------------
    if (!vacant) {
      fbox(B, F, 0.25, fy + 0.006, 0, 0.5, 0.012, 0.8, 0x4a3a2a, { faces: 4 });
      // (a frame direction as a building-local one)
      const P0 = F.P(0, 0), dirB = function (dd, dt) { const p = F.P(dd, dt); return { x: p.x - P0.x, z: p.z - P0.z }; };
      // a pair of shoes by the door, the toes toward the bath wall, and a pair
      // of boots beside them in an ordinary home
      const toe = dirB(0, 1), sp = F.P(0.27, -sB * 0.3);
      shoes(B, sp.x, fy, sp.z, toe.x, toe.z, 0x2a2420);
      if (plan.tenant !== "student") { const bp = F.P(0.55, -sB * 0.3); shoes(B, bp.x, fy, bp.z, toe.x, toe.z, 0x6a3a22, { boots: true }); }
      if (plan.bath) {
        // a hook rail on the bath's hall wall between the front door and the
        // bath door (kept cleanly clear of the 0.96 m bathroom door casing)
        const maxHookD = plan.bath.doorD - (plan.bath.doorW || 0.96) / 2 - 0.14;
        if (maxHookD >= 0.72) {
          const hookD = Math.min(0.85, maxHookD - 0.31);
          const face = plan.bath.tWall - sB * 0.06, n = dirB(0, -sB), rp = F.P(hookD, face);
          const pegs = hookRail(B, rp.x, fy + 1.72, rp.z, n.x, n.z, Math.min(0.58, maxHookD - 0.22), 3, plan.wood);
          const cc = COATS[(H(salt, 13, 0xC0A) * COATS.length) | 0];
          coat(B, pegs[0].x, pegs[0].y, pegs[0].z, n.x, n.z, cc);
          const g = pegs[2];
          if (g) {
            peg(B, axes(n.x, n.z), g.x, g.y, g.z, 0.07);
            B.box(g.x + n.x * 0.075, g.y - 0.07, g.z + n.z * 0.075, Math.abs(n.x) > 0.5 ? 0.012 : 0.16, 0.12, Math.abs(n.x) > 0.5 ? 0.16 : 0.012, plan.accent);
            B.box(g.x + n.x * 0.08, g.y - 0.29, g.z + n.z * 0.08, Math.abs(n.x) > 0.5 ? 0.08 : 0.3, 0.32, Math.abs(n.x) > 0.5 ? 0.3 : 0.08, plan.accent);
          }
        }
      }
    } else {
      // BETWEEN TENANTS: a drop cloth, a paint tray, a tin, a roller on a pole
      const c = F.P(D * 0.5, (tLo + tHi) / 2);
      B.box(c.x, fy + 0.005, c.z, F.wx(Math.min(2.6, D * 0.4), 1.8), 0.01, F.wz(Math.min(2.6, D * 0.4), 1.8), 0xe0dccf, { faces: 4 });
      B.box(c.x + 0.3, fy + 0.03, c.z + 0.2, 0.32, 0.05, 0.42, 0x8a8f96);
      B.box(c.x + 0.3, fy + 0.056, c.z + 0.12, 0.26, 0.004, 0.2, 0xe8e4da);
      B.box(c.x - 0.4, fy + 0.13, c.z - 0.3, 0.24, 0.24, 0.24, 0xd8d8d0);
      B.box(c.x - 0.4, fy + 0.255, c.z - 0.3, 0.25, 0.012, 0.25, 0x9a9a96);
      B.box(c.x - 0.1, fy + 0.7, c.z + 0.6, 0.025, 1.4, 0.025, 0x9a7a4a);
      B.box(c.x - 0.1, fy + 1.42, c.z + 0.6, 0.23, 0.06, 0.06, 0xf0ede4);
      B.light(c.x, c.z, { kind: "bulb", r: 5, i: 0.55 });
    }

    // ---- WINDOWS: pleated curtains on the facade panes this flat owns -------------
    const win = B.windows();
    const facAxis = U.alongX ? "x" : "z", facSide = U.alongX ? Math.sign(U.inZ) : Math.sign(U.inX);
    const curtain = vacant ? null : [0xd8cfc0, 0x6a7a8a, 0x8a5a4a, 0xe8e4dc, 0x4a5a4a][(H(salt, 11, 0xC0C) * 5) | 0];
    // A window sits in the wall reveal, typically 24 cm OUTSIDE the
    // finished interior rectangle. Clip along the wall only. Adjacent
    // lights of one opening share a sill and a single curtain rail.
    const panes = [];
    for (const w of win) {
      if (w.axis !== facAxis || w.side !== facSide) continue;
      const dep = (w.x - U.door.x)*U.inX + (w.z - U.door.z)*U.inZ;
      if (dep < D - .08 || dep > D + (B.b.wt || .4) + .08) continue;
      const c = U.alongX ? w.x-U.door.x : w.z-U.door.z;
      const lo = Math.max(tLo+.03, c-w.hw), hi = Math.min(tHi-.03, c+w.hw);
      if (hi-lo < .2 || w.y-w.hh < fy+.05) continue;
      panes.push({ lo, hi, sill:w.y-w.hh, head:w.y+w.hh });
    }
    panes.sort((a,b) => a.lo-b.lo);
    for (let i=0; i<panes.length; i++) {
      const p = panes[i];
      while (i+1<panes.length && panes[i+1].lo-p.hi<.82 && Math.abs(panes[i+1].sill-p.sill)<.08) {
        const next = panes[++i];
        p.hi = Math.max(next.hi,p.hi);
        p.head = Math.max(next.head,p.head);
      }
      const lo = Math.max(tLo+.025,p.lo-.08), hi = Math.min(tHi-.025,p.hi+.08);
      const mid = (lo+hi)/2, top = Math.min(ceil-.08,p.head+.18);
      fbox(B,F,D-.1,p.sill-.02,mid,.2,.04,hi-lo,0xf2efe8);
      if (!curtain || hi-lo<.5) continue;
      const l = Math.max(tLo+.065,lo-.32), r = Math.min(tHi-.065,hi+.32);
      fbox(B,F,D-.13,top,(l+r)/2,.025,.025,r-l,0x3a3a3a);
      for (const e of [-1,1]) {
        const end = e<0 ? l : r, limit = e<0 ? lo : hi;
        fbox(B,F,D-.13,top,end,.045,.045,.03,0x3a3a3a);
        fbox(B,F,D-.065,top,end-e*.04,.13,.025,.025,0x3a3a3a);
        // Hang only where there is wall to gather the cloth. Keep the
        // middle pane, its view and the player's line of fire open.
        const count = Math.min(4,Math.floor((Math.abs(limit-end)+.04)/.087));
        for (let q=0; q<count; q++) {
          const pt = end-e*(q+.5)*.087, ch = top-fy-.04;
          fbox(B,F,D-.13-(q&1)*.024,top-ch/2,pt,.028,ch,.09,q&1 ? shadeC(curtain,.84) : curtain);
        }
      }
      if ((plan.tenant==="elder" || plan.tenant==="tidy") && hi-lo>.76) {
        const sp = F.P(D-.1,hi-.23);
        plant(B,sp.x,sp.z,p.sill,false,salt+i);
      }
    }
    // ---- THE OWNER'S ROOM: the default pieces stand down, placements draw in fitout.js
    if (!vacant && !cleared) homeFolk(B, U, F, plan);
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
    const RS = CBZ.residents, vacant = plan.tenant === "vacant", dead = function () { return !!(CBZ.cityNeighbours && CBZ.cityNeighbours.gone(U.id)); };
    // h: who lives there, and in and up are asked of them, now (city/residents.js)
    const T = { vacant: vacant, armed: H(a, b + 37, 0x60A) < (GUN_ODDS[plan.tenant] || 0.2), x: x, z: z, h: RS && !vacant ? RS.unit(bx, bz, U, U.hotel ? { kind: "room" } : null) : null }, by = !vacant && H(a, b + 31, 0x40E) < (HOME_ODDS[plan.tenant] || 0.6);
    Object.defineProperty(T, "in", { enumerable: true, get: function () { return vacant || dead() ? false : T.h ? RS.homeAt(T.h) : by; } });
    Object.defineProperty(T, "up", { enumerable: true, get: function () { return vacant || dead() ? false : T.h ? RS.upAt(T.h) : by && !(CBZ.household && CBZ.household.abed(x, z)); } });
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
    if (!T || T.vacant || !T.h) return;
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
        outDir: function () { return { x: -h.inX, z: -h.inZ }; },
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

  // A TV ON A MEDIA CONSOLE facing `yaw`: a console on short legs with door
  // fronts, and the game's one set (B.tv, city/television.js) standing on its
  // foot ON the console, on whatever whoever lives here has on.
  function drawTV(B, x, z, yaw, len) {
    const fx = Math.round(Math.sin(yaw)), fz = Math.round(Math.cos(yaw));
    const along = fx === 0;                      // screen spans x when it faces ±z
    const w = Math.max(1.0, len), fy = B.fy, dp = 0.4;
    const bx = function (u, y, v, su, h, sv, c, o) {    // u along the console, v toward the room
      B.box(x + (along ? u : fx * v), y, z + (along ? fz * v : u), along ? su : sv, h, along ? sv : su, c, o);
    };
    for (const a of [-1, 1]) for (const b2 of [-1, 1]) bx(a * (w / 2 - 0.06), fy + 0.05, b2 * (dp / 2 - 0.05), 0.04, 0.1, 0.04, 0x1e1c1a);
    bx(0, fy + 0.29, 0, w, 0.38, dp, 0x2e2a26, { solid:true });                                        // console 0.10..0.48
    const nd = Math.max(2, Math.round(w / 0.5)), dw = w / nd;
    for (let i = 0; i < nd; i++) {
      bx(-w / 2 + dw * (i + 0.5), fy + 0.29, dp / 2 + 0.006, dw - 0.008, 0.34, 0.012, 0x36312c);
      bx(-w / 2 + dw * (i + 0.5), fy + 0.42, dp / 2 + 0.018, 0.1, 0.012, 0.012, 0x8a8680);
    }
    const sw = w * 0.72;
    const base = fy + 0.48;
    if (B.tv) B.tv(x - fx * 0.02, z - fz * 0.02, yaw, { w: sw, mount: "stand", base: base });
    bx(0, base + 0.03, 0.12, Math.min(0.8, sw * 0.6), 0.06, 0.09, 0x1c1d20);            // soundbar
  }
  function drawLaptop(B, x, z, y) {
    B.box(x, y + 0.01, z, 0.34, 0.02, 0.24, 0x3a3a3e);
    B.box(x, y + 0.13, z - 0.12, 0.34, 0.22, 0.012, 0x3a3a3e);
    B.box(x, y + 0.13, z - 0.112, 0.3, 0.18, 0.003, 0x9ab8d8, { glow: true });
  }

  /* ========================================================================
     "residential" — the corridor and every flat off it
     ======================================================================== */
  CBZ.fitoutPlan("residential", function (B) {
    const info = B.info || {};
    const units = info.units || [];
    const C = info.corridor;
    const fy = B.fy;
    if (C) {
      // the hall: a runner down the middle, skirting, lights on a 4 m pitch
      const along = C.alongX;
      const c0 = C.cLo + 0.08, c1 = C.cHi - 0.08;
      const r0 = C.runLo, r1 = C.runHi;
      const L = (B.k === 0 && info.lobby && info.lobby.x1 > info.lobby.x0 + 0.4 && info.lobby.z1 > info.lobby.z0 + 0.4)
        ? info.lobby : null;
      const hallMat = B.k === 0 ? "terrazzo" : "carpet";
      const hallHoles = L ? [L].concat(B.holes()) : B.holes();
      const hallCeilHoles = L ? [L].concat(B.holes("ceil")) : B.holes("ceil");
      if (along) B.plane(r0, c0, r1, c1, fy, hallMat, B.k === 0 ? 0xffffff : 0xb8a8a0, { cell: 1.2, holes: hallHoles });
      else B.plane(c0, r0, c1, r1, fy, hallMat, B.k === 0 ? 0xffffff : 0xb8a8a0, { cell: 1.2, holes: hallHoles });
      if (along) B.plane(r0, c0, r1, c1, B.ceil - 0.01, "plaster", 0xf2f0ea, { down: true, cell: 1.2, holes: hallCeilHoles });
      else B.plane(c0, r0, c1, r1, B.ceil - 0.01, "plaster", 0xf2f0ea, { down: true, cell: 1.2, holes: hallCeilHoles });
      const n = Math.max(1, Math.round((r1 - r0) / 4.2));
      for (let i = 0; i < n; i++) {
        const rr = r0 + (i + 0.5) * (r1 - r0) / n, cc = (c0 + c1) / 2;
        B.light(along ? rr : cc, along ? cc : rr, { kind: "dome", r: 4.6, i: 0.5,
          rect: along ? { x0: r0, x1: r1, z0: c0, z1: c1 } : { x0: c0, x1: c1, z0: r0, z1: r1 } });
      }
      // each flat's front: paint + skirting on the corridor face, a frame round
      // the door, a mat. Only where there IS a corridor wall (a built flat).
      const hallPaint = [0xd8d2c4, 0xc9cfc8, 0xd4ccbf][(B.h(1, 2, 0x4A11) * 3) | 0];
      for (let i = 0; i < units.length; i++) {
        const U = units[i];
        const face = U.alongX ? U.door.z : U.door.x;
        const side = -(U.alongX ? U.inZ : U.inX);          // the corridor is behind the door
        const faceC = face + side * 0.16;                   // corridor-side face of the corridor wall
        const lo = U.alongX ? U.x0 - 0.08 : U.z0 - 0.08, hi = U.alongX ? U.x1 + 0.08 : U.z1 + 0.08;
        const dc = U.alongX ? U.door.x : U.door.z;
        B.skin(U.alongX ? "x" : "z", faceC, Math.max(lo, r0), Math.min(hi, r1), side,
          { tint: hallPaint, gaps: [{ c: dc, w: 1.24, h: 2.2 }] });
        const ax = U.alongX;
        const fc = 0x6a5a48;
        const off = faceC + side * 0.03;
        for (const s2 of [-1, 1]) B.box(ax ? dc + s2 * 0.62 : off, B.y0 + 1.1, ax ? off : dc + s2 * 0.62, ax ? 0.07 : 0.06, 2.2, ax ? 0.06 : 0.07, fc);
        B.box(ax ? dc : off, B.y0 + 2.23, ax ? off : dc, ax ? 1.32 : 0.06, 0.07, ax ? 0.06 : 1.32, fc);
        // a mat, and a peephole/knocker height plate on some doors
        const mx = ax ? dc : faceC + side * 0.35, mz = ax ? faceC + side * 0.35 : dc;
        if (B.h(dc, i, 0x4A12) < 0.7) B.box(mx, fy + 0.006, mz, ax ? 0.8 : 0.5, 0.012, ax ? 0.5 : 0.8, [0x4a3a2a, 0x3a4a5a, 0x5a2a2a][i % 3], { faces: 4 });
        if (U.house) drawHomeUnit(B, U); else drawUnit(B, U);
      }
      // ground-floor public foyer: terrazzo floor, plaster ceiling, recessed
      // ceiling lights, and the mailbox bank cleanly on the foyer side wall
      // (never inside a flat).
      if (L) {
        B.plane(L.x0, L.z0, L.x1, L.z1, fy, "terrazzo", 0xffffff, { cell: 1.2, holes: B.holes() });
        B.plane(L.x0, L.z0, L.x1, L.z1, B.ceil - 0.01, "plaster", 0xf2f0ea, { down: true, cell: 1.2, holes: B.holes("ceil") });
        const lx = L.x1 - L.x0, lz = L.z1 - L.z0, lAlong = lx >= lz;
        const ln = Math.max(1, Math.min(3, Math.round((lAlong ? lx : lz) / 3.6)));
        for (let i = 0; i < ln; i++) {
          const t = (i + 0.5) / ln;
          B.light(lAlong ? L.x0 + lx * t : (L.x0 + L.x1) / 2, lAlong ? (L.z0 + L.z1) / 2 : L.z0 + lz * t,
            { kind: "can", r: 5.2, i: 0.6, rect: L });
        }
        // paint the foyer's interior partition flanks where adjacent flats bound it
        // (never skin across the open foyer-to-corridor passage)
        const SH = CBZ.interiorShellRect ? CBZ.interiorShellRect(B.b) : null;
        if (SH) {
          const spanGap = function (a0, a1) {
            return (a0 < c1 - 0.05 && a1 > c0 + 0.05)
              ? [{ c: (c0 + c1) / 2, w: (c1 - c0) + 0.04, h: B.ceil - B.y0 }] : null;
          };
          if (along) {
            const g = spanGap(L.z0, L.z1);
            if (L.x0 > SH.x0 + 0.2) B.skin("z", L.x0, L.z0, L.z1, 1, g ? { tint: hallPaint, gaps: g } : { tint: hallPaint });
            if (L.x1 < SH.x1 - 0.2) B.skin("z", L.x1, L.z0, L.z1, -1, g ? { tint: hallPaint, gaps: g } : { tint: hallPaint });
          } else {
            const g = spanGap(L.x0, L.x1);
            if (L.z0 > SH.z0 + 0.2) B.skin("x", L.z0, L.x0, L.x1, 1, g ? { tint: hallPaint, gaps: g } : { tint: hallPaint });
            if (L.z1 < SH.z1 - 0.2) B.skin("x", L.z1, L.x0, L.x1, -1, g ? { tint: hallPaint, gaps: g } : { tint: hallPaint });
          }
        }
        // mailbox bank on the foyer side wall
        let ml = info.lobbyMail || null;
        if (!ml && B.b && B.b.localDoor && B.b.localDoor.nx != null) {
          const d = B.b.localDoor, dnx = d.nx, dnz = d.nz, tx = -dnz, tz = dnx;
          const dProj = function (x, z) { return x * dnx + z * dnz; };
          const lProj = function (x, z) { return x * tx + z * tz; };
          const dMin = Math.min(dProj(L.x0, L.z0), dProj(L.x1, L.z1));
          const dMax = Math.max(dProj(L.x0, L.z0), dProj(L.x1, L.z1));
          const lMin = Math.min(lProj(L.x0, L.z0), lProj(L.x1, L.z1));
          const lMax = Math.max(lProj(L.x0, L.z0), lProj(L.x1, L.z1));
          const fDep = dMax - dMin;
          if (fDep >= 1.65) {
            const depMid = Math.max(0.85, Math.min(fDep - 0.85, fDep * 0.45));
            const mbW = Math.min(1.3, Math.max(0.75, fDep - 0.9));
            const wallLat = lMin, inS = 1;
            ml = {
              x: dnx * (dMin + depMid) + tx * wallLat,
              z: dnz * (dMin + depMid) + tz * wallLat,
              nx: tx * inS, nz: tz * inS, w: mbW,
            };
          }
        }
        if (ml && ml.nx != null) {
          const mnx = Math.round(ml.nx), mnz = Math.round(ml.nz);
          const ux = -mnz, uz = mnx;                        // tangent along the side wall
          const wallAlongX = Math.abs(mnz) > 0.5;
          const mbW = Math.max(0.75, ml.w || 1.2);
          const bx = function (u, ly, out, su, hh, sout, col) {
            const px = ml.x + ux * u + mnx * out;
            const pz = ml.z + uz * u + mnz * out;
            B.box(px, fy + ly, pz, wallAlongX ? su : sout, hh, wallAlongX ? sout : su, col);
          };
          if (!info.foyerEager) {
            bx(0, 1.28, 0.09, mbW, 0.88, 0.18, 0x565c62);
            bx(0, 0.78, 0.11, mbW + 0.04, 0.03, 0.22, 0x7a5a3c);
          }
          const faceOut = info.foyerEager ? 0.194 : 0.184;
          const cols = mbW >= 1.05 ? 4 : 3;
          const cellW = (mbW - 0.14) / cols;
          for (let q = 0; q < cols * 3; q++) {
            const cu = ((q % cols) - (cols - 1) / 2) * cellW;
            const cy = 1.0 + ((q / cols) | 0) * 0.2;
            bx(cu, cy, faceOut, cellW - 0.025, 0.155, 0.008, 0x9aa0a6);
            bx(cu + cellW * 0.28, cy, faceOut + 0.005, 0.02, 0.02, 0.004, 0x2a2d31);
          }
        }
      }
    } else {
      for (let i = 0; i < units.length; i++) { if (units[i].house) drawHomeUnit(B, units[i]); else drawUnit(B, units[i]); }
    }
  });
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
     "flat" — the one-dwelling storey (buildings.js furnishApartmentFloor)
     ======================================================================== */
  CBZ.fitoutPlan("flat", function (B) {
    const r = B.rect; if (!r) return;
    const info = B.info || {}, fy = B.fy;
    if (info.vacant) {
      B.plane(r.x0, r.z0, r.x1, r.z1, fy, "concrete", 0xffffff);
      B.plane(r.x0, r.z0, r.x1, r.z1, B.ceil - 0.01, "plaster", 0xe6e4df, { down: true, cell: 1.2, holes: B.holes("ceil") });
      const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
      B.box(cx, fy + 0.005, cz, 2.6, 0.01, 1.8, 0xe0dccf, { faces: 4 });
      B.box(cx + 0.4, fy + 0.13, cz - 0.3, 0.26, 0.26, 0.26, 0xd8d8d0);
      B.light(cx, cz, { kind: "bulb", r: 7, i: 0.6 });
      return;
    }
    const z = info.zones;
    B.plane(r.x0, r.z0, r.x1, r.z1, fy, "wood", 0xffffff, { holes: z && z.bath ? [z.bath].concat(B.holes()) : B.holes() });
    B.plane(r.x0, r.z0, r.x1, r.z1, B.ceil - 0.01, "plaster", 0xf6f4f0, { down: true, cell: 1.2, holes: B.holes("ceil") });
    if (z && z.bath) B.plane(z.bath.x0, z.bath.z0, z.bath.x1, z.bath.z1, fy + 0.004, "tile", 0xffffff, { cell: 0.6 });
    if (z && z.din) B.plane(z.din.x0, z.din.z0, z.din.x1, z.din.z1, fy + 0.004, "tile", 0xe8e4dc, { cell: 0.6 });
    const rooms = z ? [z.liv, z.din, z.bed, z.bath] : [r];
    for (let i = 0; i < rooms.length; i++) {
      const R = rooms[i]; if (!R) continue;
      B.light((R.x0 + R.x1) / 2, (R.z0 + R.z1) / 2, { kind: i === 0 ? "pendant" : "dome", drop: 0.5, r: 5, i: 0.6, rect: R });
    }
    if (z && z.liv) {
      plant(B, z.liv.x0 + 0.45, z.liv.z0 + 0.45, fy, true, 3);
      plant(B, z.liv.x0 + 0.35, z.liv.z1 - 0.35, fy, false, 5);
    }
  });

  /* ========================================================================
     CATALOGUE DRAW VERBS (the owner's furnishing API draws these)
     ======================================================================== */
  if (CBZ.fitoutDraw) {
    CBZ.fitoutDraw("tv", function (B, x, z, yaw) { drawTV(B, x, z, yaw, 1.6); });
    CBZ.fitoutDraw("plant", function (B, x, z) { plant(B, x, z, B.fy, true, x + z); });
    CBZ.fitoutDraw("rug", function (B, x, z, yaw) {
      const sw = Math.abs(Math.sin(yaw || 0)) > 0.7;
      B.box(x, B.fy + 0.006, z, sw ? 1.7 : 2.4, 0.012, sw ? 2.4 : 1.7, RUG[(H(x, z, 0x2A6) * RUG.length) | 0], { faces: 4 });
    });
  }
  /* the parts a home is made of, for the other planners of homes
     (city/fitout_house.js draws a whole house out of the same kitchen run,
     WC, vanity, bedside table and lamp a flat is made of). frame(U) is the
     (d, t) frame every one of them is authored in. */
  CBZ.fitoutProps = { plant: plant, drawTV: drawTV, drawLaptop: drawLaptop,
    frame: frame, fbox: fbox, skinAt: skinAt, kitchen: drawKitchen, toilet: toilet, vanity: vanity,
    drawUnit: drawUnit, drawHomeUnit: drawHomeUnit, tenantIn: tenantIn, folk: folkOf,
    nightstand: nightstand, tableLamp: tableLamp, frameArt: frameArt, highChair: highChair,
    coat: coat, garment: garment, shoes: shoes, hookRail: hookRail, peg: function (B, x, y, z, nx, nz, len, col) { peg(B, axes(nx, nz), x, y, z, len, col); },
    PAINT: PAINT, ACCENT: ACCENT, SOFA: SOFA, LINEN: LINEN, RUG: RUG, WOOD: WOOD, ART: ART, COATS: COATS };
})();
