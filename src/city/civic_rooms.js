/* ============================================================
   city/civic_rooms.js — WHAT IS INSIDE A PUBLIC BUILDING.

   The hospital, the courthouse and the counter halls (federal building,
   city hall annex, post office, records & licensing) were each ONE 23 m
   hall. The hospital had four beds against the walls of its lobby and its
   reception desk 20 m from the door; the courthouse had two pews facing a
   blank partition with the judge's bench shut behind it; the others had a
   clerk behind a wall with one hole in it and two yellow posts in an empty
   room. Nobody builds those.

   This file is the plan of each (CBZ.civicRoomPlan, a pure function of the
   shell: its door, its size, its reserved stair core and lift chase) and the
   rooms themselves, built by the walk-in fit-out (city/fitout.js) when you
   are at the door:

     HOSPITAL    the waiting room and the reception desk inside the door; a
                 wall and double doors; behind them the emergency floor
                 (curtained bays on the back wall, the nurses' station in the
                 middle) with a resuscitation room, an examination room, the
                 X-ray room and the locked medicines store off it.
                 Upstairs, a ward: two four-bed rooms on the street side, a
                 corridor, the operating theatre behind its scrub room, the
                 nurses' base, intensive care.
     COURTHOUSE  a lobby with the screening arch and the clerk's window; the
                 courtroom through double doors (gallery, the bar, counsel
                 tables, the jury box, the witness stand, the bench on its
                 dais); a corridor to the stair and the lift with the judge's
                 chambers and the holding cell off it.
     COUNTER     a public hall with a queue line, seating and a writing desk;
       HALL      a counter wall with glazed windows across it and the clerk
                 behind; the back office behind that; side rooms; a corridor
                 to the stair. Each trade keeps what makes it itself (the
                 post office its box lobby, records its photo corner and
                 number board, the federal building its screening lane).

   Everything is drawn in ONE frame per building: `a` along the door wall,
   `v` in from the door wall's outer face, mirrored so the stair core is
   always on the +a side. city/buildings.js asks the plan where the counter
   (and so the clerk) stands and declares the floor to the fit-out as
   "civicroom" (the ward as "civicward"); a shell the plan does not fit
   (a clinic in the base of a tower) returns null and keeps the old dresser.

   Props are built from their parts (a bed has a chassis on castors, a deck,
   a raised back, rails, boards and an IV pole; a queue post has a weighted
   base, a tube, a belt cassette and a belt) through the fit-out builder, so
   a whole floor is a handful of merged meshes that are freed when you leave.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const PI = Math.PI, min = Math.min, max = Math.max;
  const TYPE = { hospital: "hospital", courthouse: "court", federal: "counter", cityannex: "counter", postoffice: "counter", dmv: "counter" };
  const T = 0.12;                      // partition thickness

  const C = {
    steel: 0xb9bec4, chrome: 0xd2d6da, dark: 0x24272c, char: 0x33373d, grey: 0x8a9098, white: 0xf2f2ee,
    linen: 0xf4f4f0, blanket: 0x8fb0cc, pillow: 0xfafaf6, vinyl: 0x3f6f8f, teal: 0x5fa8a0, scrub: 0x9fd0c4,
    lam: 0xe4e0d6, oak: 0xa77b52, walnut: 0x5d4330, mahog: 0x6b3f2a, brass: 0xc9a54a, red: 0xb3342e,
    paper: 0xf6f5ef, screen: 0x3a5a7a, green: 0x58e0a0, belt: 0x1f3f7a, rubber: 0x1c1d20, carton: 0xb58a5a,
    wall: 0xe9e4da, wallCool: 0xe4e9ea, wain: 0xcfd6d2,
  };

  /* ==========================================================================
     THE FRAME
     ========================================================================== */
  // hand: which way `a` runs (+-1), for a plan that chose it itself; else away from the stair
  function frame(b, hand) {
    const dr = b && b.localDoor;
    if (!dr || dr.nx == null || !(b.w > 0) || !(b.d > 0)) return null;
    const inx = dr.nx, inz = dr.nz, tx = -inz, tz = inx;
    const along = Math.abs(inx) > 0.5;                           // the door is on a +-x wall: `a` runs on z
    const halfIn = (along ? b.w : b.d) / 2, halfTan = (along ? b.d : b.w) / 2;
    const wt = b.wt != null ? b.wt : 0.4;
    const pl = function (r) {
      if (!r) return null;
      const ua = r.x0 * tx + r.z0 * tz, ub = r.x1 * tx + r.z1 * tz;
      const va = r.x0 * inx + r.z0 * inz + halfIn, vb = r.x1 * inx + r.z1 * inz + halfIn;
      return { u0: min(ua, ub), u1: max(ua, ub), v0: min(va, vb), v1: max(va, vb) };
    };
    const sw = b.stairPlan && b.stairPlan.rect ? b.stairPlan.rect : null;
    const st = pl(sw), mo = pl(b.stairPlan && b.stairPlan.mouth);
    let lf = null;
    for (const r of (b.shaftRects || [])) if (r !== sw) { lf = pl(r); break; }
    // a lift whose place is chosen but which is not built yet (it often goes up after the rooms) is in nobody's list but its own
    if (!lf && CBZ.cityLiftRect) lf = pl(CBZ.cityLiftRect(b));
    const s = hand || (st && (st.u0 + st.u1) < 0 ? -1 : 1);
    const flip = function (q) { return q ? { a0: min(s * q.u0, s * q.u1), a1: max(s * q.u0, s * q.u1), v0: q.v0, v1: q.v1 } : null; };
    return {
      b: b, inx: inx, inz: inz, tx: tx, tz: tz, along: along, halfIn: halfIn, halfTan: halfTan, wt: wt, s: s,
      Ti: halfTan - wt, Bi: 2 * halfIn - wt, doorA: s * (dr.x * tx + dr.z * tz),
      stair: flip(st), mouth: flip(mo), lift: flip(lf),
      X: function (a, v) { return inx * (v - halfIn) + tx * s * a; },
      Z: function (a, v) { return inz * (v - halfIn) + tz * s * a; },
    };
  }

  /* ==========================================================================
     THE PLAN — a pure function of the shell. The numbers every pass reads.
     ========================================================================== */
  const PLANS = new Map();
  /* KINDS ANOTHER FILE PLANS (city/downtown_rooms.js: the transit hall, the
     optician, the speedway office, the library, the fire station). An entry is
     { make(b, kind, F) -> plan | null, build(P, Q, B) }: make lays the numbers
     (it sets Q.counter = { a, v, len, deep } where the clerk's desk is) and
     build is the fit-out. UPPER is the same for the storeys over a ground plan
     (city/civic_upper.js): { ok(b, kind, k, n, Q) -> bool, build(P, Q, B) }. */
  const EXTRA = Object.create(null), UPPER = Object.create(null);
  const keyOf = function (b, kind) { return Math.round((b.ox || 0) * 4) + "|" + Math.round((b.oz || 0) * 4) + "|" + kind; };
  function planOf(b, kind) {
    const type = TYPE[kind] || (EXTRA[kind] ? "extra" : null);
    if (!type || !b) return null;
    const key = keyOf(b, kind);
    if (PLANS.has(key)) return PLANS.get(key);
    let P = null;
    try { P = makePlan(b, kind, type); } catch (e) { P = null; if (window.console) console.warn("[civic rooms] plan", kind, e); }
    PLANS.set(key, P);
    return P;
  }
  /* THE SHELL A PLAN IS DRAWN ON: a plate about 23 m square with its stair
     core in a back corner and its lift (if any) on a side wall. The numbers
     every plan starts from; null for a shell that is not that. */
  function shellOf(F, kind, type) {
    const Ti = F.Ti, Bi = F.Bi, S = F.stair, M = F.mouth, L = F.lift;
    if (2 * Ti < 19.5 || Bi - F.wt < 19.5 || 2 * Ti > 30 || Bi > 31) return null;
    if (Math.abs(F.doorA) > 1.5) return null;
    if (!S || !M || S.a1 < Ti - 0.6 || S.v1 < Bi - 0.6 || S.a0 < 4.6 || S.v0 < 13 || M.v0 < 12) return null;
    if (L && (Math.abs((L.a0 + L.a1) / 2) < Ti - 3.2 || L.v1 > M.v0 - 1.2 || L.v0 < 6.5)) return null;
    const P = { kind: kind, type: type, F: F, Ti: Ti, Bi: Bi, S: S, M: M, L: L, liftSide: L ? ((L.a0 + L.a1) > 0 ? 1 : -1) : 0 };
    // the stair side's column of rooms stops where the stair's landing begins
    P.colR = S.a0 - 0.14;                                       // the +a column's hall face
    P.landV = M.v0 - 0.25;                                      // rooms on the +a side end here (clear of the landing)
    return P;
  }
  // the same for a building whose ground floor is somebody else's (City Hall's
  // council hall): only its upper storeys are planned here
  const SHELLS = new Map();
  function upperShell(b, kind) {
    if (!b) return null;
    const key = keyOf(b, kind);
    if (SHELLS.has(key)) return SHELLS.get(key);
    let P = null;
    try { const F = frame(b); P = F ? shellOf(F, kind, "upper") : null; } catch (e) { P = null; }
    SHELLS.set(key, P);
    return P;
  }
  function counterBoxOf(P) {
    const F = P.F, c = P.counter;
    return { ccx: F.X(c.a, c.v), ccz: F.Z(c.a, c.v), cw: F.along ? (c.deep || 0.8) : c.len, cd: F.along ? c.len : (c.deep || 0.8) };
  }
  function makePlan(b, kind, type) {
    const F = frame(b);
    if (!F) return null;
    if (type === "extra") {
      const X = EXTRA[kind].make(b, kind, F);
      if (!X || !X.counter) return null;
      X.kind = kind; X.type = "extra"; X.F = F;
      X.counterBox = counterBoxOf(X);
      return X;
    }
    const P = shellOf(F, kind, type);
    if (!P) return null;
    const Ti = P.Ti, Bi = P.Bi, S = P.S, M = P.M, L = P.L;
    let ca = 0, cv = 0, cl = 3.6;
    if (type === "hospital") {
      P.V1 = 8.0;                                               // the wall between the public front and the emergency floor
      P.colL = -(Ti - 5.3);
      ca = 0.4; cv = 5.6; cl = 4.0;
      // the pharmacy shelf (city/storegoods.js stands its bays on the +lateral
      // wall): two bays by the door on the far side from the waiting room
      if (F.s < 0) P.goodsHint = { wallStart: 1.0 };
    } else if (type === "court") {
      if (P.liftSide < 0) return null;                          // a lift in the courtroom's own wall: not this plan
      P.V1 = 6.7;                                               // the courtroom's front wall
      P.corA0 = P.colR - 2.16;                                  // the corridor to the stair: its courtroom wall
      P.clerkV = 4.3;                                           // the clerk's window wall
      ca = (P.colR + 0.5 + Ti) / 2; cv = P.clerkV + 0.12; cl = min(3.4, Ti - P.colR - 1.4);
      P.x0 = -Ti; P.x1 = P.corA0 - T / 2; P.ac = (P.x0 + P.x1) / 2;        // the courtroom, its centre line
      P.ent = min(P.ac, P.colR + 0.5 - 2.2);                               // its doors on the lobby
      P.flags = [{ a: P.ent - 2.15, v: P.V1 - 0.45, kind: "nation" }, { a: P.ent + 2.15, v: P.V1 - 0.45, kind: "city" },
        { a: P.ac + 0.6 - 3.3, v: Bi - 0.5, kind: "nation" }, { a: P.ac + 0.6 + 3.3, v: Bi - 0.5, kind: "city" }];
    } else {
      P.VC = 12.2;                                              // the counter wall
      if (L && P.liftSide < 0) P.VC = max(P.VC, L.v1 + 0.4);    // a lift on the far side stays on the public floor
      if (M.v0 < P.VC + 2.5) return null;
      P.corA0 = P.colR - 2.16;                                  // the corridor to the stair
      P.colL = -(Ti - 4.6);                                     // the -a column's hall face
      P.ctr0 = P.colL + 0.5; P.ctr1 = P.corA0 - 0.5;            // the counter's run
      ca = (P.ctr0 + P.ctr1) / 2; cv = P.VC + 0.05; cl = P.ctr1 - P.ctr0;
      if (kind === "federal" || kind === "cityannex") {
        const sp = cl / 3;
        // between the windows, either side of the seal
        P.flags = [{ a: ca - sp / 2, v: P.VC - 0.42, kind: "nation" }, { a: ca + sp / 2, v: P.VC - 0.42, kind: kind === "federal" ? "nation" : "city" }];
      }
    }
    P.counter = { a: ca, v: cv, len: cl, deep: 0.8 };
    P.counterBox = { ccx: F.X(ca, cv), ccz: F.Z(ca, cv), cw: F.along ? 0.8 : cl, cd: F.along ? cl : 0.8 };
    return P;
  }
  CBZ.civicRoomPlan = function (b, kind) { return planOf(b, kind); };
  /* THE LIFT, THEN THE ROOMS ROUND IT. A lift that goes up after the rooms are
     drawn stands in one of them, so its place is asked for first: against a
     side wall, `at` metres in from the door (the end of an upper corridor),
     the wall opposite the stair's before the stair's own. A place this kind's
     rooms cannot be drawn round, on the ground floor or on any of the n
     storeys, is given up for the next one. Returns the ground plan. */
  const LIFT_V = [11.5, 10.7, 12.3, 9.9, 13.1, 9.1, 13.9, 8.4];
  CBZ.civicRoomPlanLift = function (b, kind, n, at) {
    const ground = !!(TYPE[kind] || EXTRA[kind]), F = (ground || UPPER[kind]) && n >= 2 && CBZ.cityLiftPick && frame(b);
    if (!F || F.lift) return planOf(b, kind);
    const ud = b.group.userData, key = keyOf(b, kind);
    const forget = function () { delete ud.liftPick; PLANS.delete(key); SHELLS.delete(key); };
    const ask = function (e, v) {
      forget();
      const x = F.X(e * F.Ti, v), z = F.Z(e * F.Ti, v), want = F.along ? { side: z < 0 ? 0 : 1, lat: x } : { side: x < 0 ? 2 : 3, lat: z };
      const got = CBZ.cityLiftPick(b, want);
      return !!(got && got.f) && Math.abs(got.lat - want.lat) < 0.7 && (F.along ? got.f.nz * z : got.f.nx * x) > 0;
    };
    let fair = null;                                            // a place the ground floor takes and a storey over it does not
    for (const e of [-1, 1]) for (const v of at ? [at].concat(LIFT_V) : LIFT_V) {
      if (!ask(e, v)) continue;
      const Q = ground ? planOf(b, kind) : upperShell(b, kind);
      if (!Q) continue;
      let all = true;
      if (UPPER[kind]) for (let k = 1; k < n && all; k++) all = !!CBZ.civicRoomUpper(b, kind, k, n);
      if (all) return ground ? Q : null;
      fair = fair || [e, v];
    }
    if (fair) ask(fair[0], fair[1]); else forget();
    return planOf(b, kind);
  };
  /* WHAT STANDS AT WORLD BUILD: the flags, and they are the game's own
     (city/flags.js staff flags: the stand, the pole, the cloth in its folds,
     the right design for the nation or the city). Everything else is the
     fit-out's. Called by city/buildings.js where its dresser used to run. */
  CBZ.civicRoomEager = function (b, kind) {
    const Q = planOf(b, kind);
    if (!Q) return false;
    if (Q.flags) standFlags(b, Q.F, Q.flags);
    return true;
  };
  // the flags of a public room, on their staffs ([{a, v, kind: "city" | null}]
  // in the plan's own terms): the game's own flags, so they are the nation's
  function standFlags(b, F, list) {
    if (b._civicFlags || !CBZ.flags || !CBZ.flags.staff || !b.group || !window.THREE) return;
    b._civicFlags = true;
    const y = ((Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14) + 0.012;
    const root = new window.THREE.Group();
    root.name = "civic-flags";
    b.group.add(root);
    if (CBZ.interiorTrackFixture) CBZ.interiorTrackFixture("civicflags:" + Math.round(b.ox || 0) + ":" + Math.round(b.oz || 0), b, root, null);
    for (const f of list) {
      const lx = F.X(f.a, f.v), lz = F.Z(f.a, f.v), wx = (b.ox || 0) + lx, wz = (b.oz || 0) + lz;
      let id = CBZ.flags.nationAt ? CBZ.flags.nationAt(wx, wz) : "republic";
      if (f.kind === "city") { try { const c = CBZ.polity && CBZ.polity.of ? CBZ.polity.of(wx, wz) : null; if (c && c.id) id = "city:" + c.id; } catch (e) {} }
      try { CBZ.flags.staff(root, { x: lx, y: y, z: lz, flyX: f.fly ? F.tx * F.s * f.fly[0] + F.inx * f.fly[1] : -F.inx, flyZ: f.fly ? F.tz * F.s * f.fly[0] + F.inz * f.fly[1] : -F.inz, id: id }); } catch (e) {}
    }
  }
  // the storey over a hospital is its ward (a plate the ground plan fits);
  // the storeys over the other public buildings are city/civic_upper.js's.
  // Returns the fit-out program to declare for storey k of n, or null.
  CBZ.civicRoomUpper = function (b, kind, k, n) {
    if (kind === "hospital") return (k === 1 && planOf(b, kind)) ? "civicward" : null;
    const U = UPPER[kind];
    const Q = U ? (planOf(b, kind) || upperShell(b, kind)) : null;
    if (!Q) return null;
    if (U) { try { if (U.ok(b, kind, k, n, Q)) return "civicupper"; } catch (e) { if (window.console) console.warn("[civic upper]", kind, e); } }
    return null;
  };

  /* ==========================================================================
     DRAWING IN PLAN SPACE on a fit-out builder
     ========================================================================== */
  function Pl(B, F) {
    const fy = B.fy, AL = F.along;
    const wx = function (da, dv) { return F.tx * F.s * da + F.inx * dv; };   // a plan direction in the building's frame
    const wz = function (da, dv) { return F.tz * F.s * da + F.inz * dv; };
    const gapsOf = function (gaps, cOf, dirRun, dirN) {
      return (gaps || []).map(function (g) {
        const q = { c: cOf(g.c), w: g.w, h: g.h };
        if (g.leaf) q.leaf = { hinge: (g.leaf.hinge || 1) * dirRun, side: (g.leaf.side || 1) * dirN, color: g.leaf.color };
        return q;
      });
    };
    const P = {
      B: B, F: F, fy: fy, H: B.ceil - fy, X: F.X, Z: F.Z,
      // +1 when a piece's right is the right of somebody facing its front, -1 in a mirrored plan (lettering reads by it)
      hand: -F.s,
      // an upright box: centre (a, v), its BOTTOM yb over the finished floor, da x h x dv
      box: function (a, v, yb, da, h, dv, col, o) { return B.box(F.X(a, v), fy + yb + h / 2, F.Z(a, v), AL ? dv : da, h, AL ? da : dv, col, o); },
      // a box whose LENGTH lies along the plan direction (da, dv)
      rot: function (a, v, yb, len, h, wid, da, dv, col, o) {
        const oo = Object.assign({}, o || {}); oo.yaw = Math.atan2(-wz(da, dv), wx(da, dv));
        return B.box(F.X(a, v), fy + yb + h / 2, F.Z(a, v), len, h, wid, col, oo);
      },
      cyl: function (a, v, yb, dia, h, col, o) { return B.box(F.X(a, v), fy + yb + h / 2, F.Z(a, v), dia, h, dia, col, Object.assign({ shape: "cyl" }, o || {})); },
      // a cylinder lying along (da, dv): len long, dia across, its centre at height yc
      hcyl: function (a, v, yc, len, dia, da, dv, col, o) {
        const oo = Object.assign({ shape: "hcyl" }, o || {}); oo.yaw = Math.atan2(-wz(da, dv), wx(da, dv));
        return B.box(F.X(a, v), fy + yc, F.Z(a, v), len, dia, dia, col, oo);
      },
      beam: function (a0, v0, y0, a1, v1, y1, sv, sl, col, o) { return B.beam(F.X(a0, v0), fy + y0, F.Z(a0, v0), F.X(a1, v1), fy + y1, F.Z(a1, v1), sv, sl, col, o); },
      plane: function (a0, v0, a1, v1, mat, tint, o) { return B.plane(F.X(a0, v0), F.Z(a0, v0), F.X(a1, v1), F.Z(a1, v1), fy + ((o && o.dy) || 0), mat, tint, { cell: (o && o.cell) || 1.0 }); },
      ceiling: function (a0, v0, a1, v1, tint, y) { return B.plane(F.X(a0, v0), F.Z(a0, v0), F.X(a1, v1), F.Z(a1, v1), y != null ? fy + y : B.ceil - 0.012, "ceiling", tint == null ? 0xffffff : tint, { cell: 1.2, down: true }); },
      solid: function (a0, v0, a1, v1, y0, y1) {
        const xa = F.X(a0, v0), xb = F.X(a1, v1), za = F.Z(a0, v0), zb = F.Z(a1, v1);
        return B.solid(min(xa, xb), max(xa, xb), min(za, zb), max(za, zb), fy + (y0 || 0), fy + (y1 == null ? 1.0 : y1));
      },
      light: function (a, v, o) {
        const oo = Object.assign({ kind: "panel", r: 5.2, i: 0.55 }, o || {});
        if (oo.along) oo.axis = (oo.along === "a") ? (AL ? "z" : "x") : (AL ? "x" : "z");
        return B.light(F.X(a, v), F.Z(a, v), oo);
      },
      fixture: function (a, v, o) { return B.fixture(F.X(a, v), F.Z(a, v), o || { kind: "panel" }); },
      yaw: function (da, dv) { return Math.atan2(wx(da, dv), wz(da, dv)); },        // repo convention: forward = (sin, cos)
      furn: function (name, a, v, da, dv, o) { return B.furn(name, F.X(a, v), F.Z(a, v), Math.atan2(wx(da, dv), wz(da, dv)), o); },
      // a clock's hands (the plate is baked, core/clockface.js turns the hands): centre (a, v), height y over the floor, facing (da, dv)
      hang: function (a, v, da, dv, y, o) { return B.hang ? B.hang(F.X(a, v), fy + y, F.Z(a, v), Math.atan2(wx(da, dv), wz(da, dv)), o) : null; },
      tv: function (a, v, da, dv, o) { return B.tv ? B.tv(F.X(a, v), F.Z(a, v), Math.atan2(wx(da, dv), wz(da, dv)), o) : null; },
      // a partition running ALONG a at depth v. gaps [{c, w, h, leaf:{hinge, side}}] in plan terms.
      wallA: function (v, a0, a1, gaps, o) {
        const oo = Object.assign({ t: T }, o || {});
        oo.gaps = gapsOf(gaps, function (c) { return AL ? F.Z(c, v) : F.X(c, v); }, AL ? F.tz * F.s : F.tx * F.s, AL ? F.inx : F.inz);
        if (AL) B.wall("z", F.X(0, v), F.Z(a0, v), F.Z(a1, v), oo); else B.wall("x", F.Z(0, v), F.X(a0, v), F.X(a1, v), oo);
      },
      // ...and one running along v at a fixed a
      wallV: function (a, v0, v1, gaps, o) {
        const oo = Object.assign({ t: T }, o || {});
        oo.gaps = gapsOf(gaps, function (c) { return AL ? F.X(a, c) : F.Z(a, c); }, AL ? F.inx : F.inz, AL ? F.tz * F.s : F.tx * F.s);
        if (AL) B.wall("x", F.Z(a, 0), F.X(a, v0), F.X(a, v1), oo); else B.wall("z", F.X(a, 0), F.Z(a, v0), F.Z(a, v1), oo);
      },
      seat: function (a, v, da, dv, kind, cushion) {
        if (CBZ.propRegisterSeat) CBZ.propRegisterSeat(B.ox + F.X(a, v), fy, B.oz + F.Z(a, v), Math.atan2(wx(da, dv), wz(da, dv)), kind || "chair", null, { cushion: cushion == null ? 0.45 : cushion, floorBelow: 0 });
      },
      bed: function (a, v, ha, hv, len, top, kind) {
        return CBZ.propRegisterBed ? CBZ.propRegisterBed(B.ox + F.X(a, v), fy, B.oz + F.Z(a, v), wx(ha, hv), wz(ha, hv), len, fy + top, kind || "bed", null) : null;
      },
      /* A PIECE'S OWN FRAME: origin (a0, v0), its FRONT toward (fa, fv) (one
         of the four plan directions); r runs to its right, f out of its front. */
      at: function (a0, v0, fa, fv) {
        const ra = fv, rv = -fa;
        const L = {
          P: P, fa: fa, fv: fv,
          a: function (r, f) { return a0 + r * ra + f * fa; }, v: function (r, f) { return v0 + r * rv + f * fv; },
          box: function (r, f, yb, dr, h, df, col, o) { return P.box(L.a(r, f), L.v(r, f), yb, fa ? df : dr, h, fa ? dr : df, col, o); },
          // a box whose length lies at `ang` from the piece's right toward its front
          rot: function (r, f, yb, len, h, wid, ang, col, o) {
            const c = Math.cos(ang), sn = Math.sin(ang);
            return P.rot(L.a(r, f), L.v(r, f), yb, len, h, wid, c * ra + sn * fa, c * rv + sn * fv, col, o);
          },
          cyl: function (r, f, yb, dia, h, col, o) { return P.cyl(L.a(r, f), L.v(r, f), yb, dia, h, col, o); },
          hcylR: function (r, f, yc, len, dia, col, o) { return P.hcyl(L.a(r, f), L.v(r, f), yc, len, dia, ra, rv, col, o); },
          hcylF: function (r, f, yc, len, dia, col, o) { return P.hcyl(L.a(r, f), L.v(r, f), yc, len, dia, fa, fv, col, o); },
          beam: function (r0, f0, y0, r1, f1, y1, sv, sl, col, o) { return P.beam(L.a(r0, f0), L.v(r0, f0), y0, L.a(r1, f1), L.v(r1, f1), y1, sv, sl, col, o); },
          solid: function (r0, f0, r1, f1, y0, y1) { return P.solid(L.a(r0, f0), L.v(r0, f0), L.a(r1, f1), L.v(r1, f1), y0, y1); },
          furn: function (name, r, f, dr, df, o) { return P.furn(name, L.a(r, f), L.v(r, f), dr * ra + df * fa, dr * rv + df * fv, o); },
          seat: function (r, f, dr, df, kind, cushion) { return P.seat(L.a(r, f), L.v(r, f), dr * ra + df * fa, dr * rv + df * fv, kind, cushion); },
          light: function (r, f, o) { return P.light(L.a(r, f), L.v(r, f), o); },
          // a printed sheet standing f in front of the piece, its middle at height y (city/fitout_rooms.js paints the pages)
          sheet: function (r, f, y, w, h, id, uvr) { const x = P.X(L.a(r, f), L.v(r, f)), z = P.Z(L.a(r, f), L.v(r, f)); return B.decalWall ? B.decalWall(id, x, P.fy + y, z, w, h, P.X(L.a(r, f + 1), L.v(r, f + 1)) - x, P.Z(L.a(r, f + 1), L.v(r, f + 1)) - z, 0.6, uvr) : false; },
          sign: function (r, f, y, w, h, name) { const U = CBZ.fitoutRooms && CBZ.fitoutRooms.signUV && CBZ.fitoutRooms.signUV(name); return !!U && L.sheet(r, f, y, w, h, "signpage", U); },
          // a round-sectioned body stood along its height: rings [y, r, f, half its width, half its depth]
          body: function (list, col, o) {
            const pt = function (r, f, y) { return [P.X(L.a(r, f), L.v(r, f)), P.fy + y, P.Z(L.a(r, f), L.v(r, f))]; }, O = pt(0, 0, 0), A = pt(1, 0, 0), D = pt(0, 1, 0);
            const vec = function (E, k) { k = max(5e-4, k); return [(E[0] - O[0]) * k, 0, (E[2] - O[2]) * k]; };
            return B.loft && B.loft(list.map(function (q) { return { c: pt(q[1], q[2], q[0]), a: vec(A, q[3]), b: vec(D, q[4]) }; }), (o && o.seg) || (CBZ.deviceClass === "phone" ? 7 : 12), col, o);
          },
          tv: function (r, f, o) { return P.tv(L.a(r, f), L.v(r, f), fa, fv, o); },
          // a piece of the office kit (city/office_kit.js) standing here, its front toward (dr, df): out of the frame's own unless told
          piece: function (name, r, f, o, y, dr, df) { const n = df == null ? 1 : df, m = dr || 0; return !!B.kit && B.kit(name, F.X(L.a(r, f), L.v(r, f)), fy + (y || 0), F.Z(L.a(r, f), L.v(r, f)), P.yaw(m * ra + n * fa, m * rv + n * fv), o); },
          at: function (r, f, dr, df) { return P.at(L.a(r, f), L.v(r, f), dr * ra + df * fa, dr * rv + df * fv); },
        };
        return L;
      },
    };
    return P;
  }
  /* A frame for a piece that backs onto a partition. The fit-out's finishes are pulled toward the eye, and by most where
     they are seen edge on, so a cabinet's sides were drawn as lines through the wall behind it. "set" is not pulled. */
  function backed(L) {
    if (L._backed) return L._backed;
    const S = Object.create(L), on = function (name, at) { S[name] = function () { const q = Array.prototype.slice.call(arguments); q[at] = Object.assign({ mat: "set" }, q[at] || {}); return L[name].apply(L, q); }; };
    on("box", 7); on("rot", 8); on("cyl", 6); on("hcylR", 6); on("hcylF", 6); on("beam", 9);
    S._backed = S; return (L._backed = S);
  }
  // floor + ceiling + a grid of lay-in lights over one room
  function finish(P, a0, v0, a1, v1, mat, tint, o) {
    o = o || {};
    P.plane(a0, v0, a1, v1, mat, tint);
    if (P.kind && !o.noCeil && !o.skip && o.ceil == null && CBZ.fitoutRooms) {                          // (the building's own ceiling and lamps: city/fitout_rooms.js)
      const F = P.F, xa = F.X(a0, v0), xb = F.X(a1, v1), za = F.Z(a0, v0), zb = F.Z(a1, v1);
      if (CBZ.fitoutRooms.civicCeiling(P.B, P.kind, { x0: min(xa, xb), x1: max(xa, xb), z0: min(za, zb), z1: max(za, zb) }, o)) return;
    }
    if (!o.noCeil) P.ceiling(a0, v0, a1, v1, o.ceil);
    const W = Math.abs(a1 - a0), D = Math.abs(v1 - v0), mod = o.mod || 3.0;
    const na = max(1, Math.round(W / mod)), nv = max(1, Math.round(D / mod));
    const lo = min(a0, a1), lv = min(v0, v1);
    for (let i = 0; i < na; i++) for (let j = 0; j < nv; j++) {
      const a = lo + (i + 0.5) * W / na, v = lv + (j + 0.5) * D / nv;
      if (o.skip && o.skip(a, v)) continue;
      if (na * nv > 2 && ((i + j) & 1)) P.fixture(a, v, { kind: o.kind || "panel" });
      else P.light(a, v, { kind: o.kind || "panel", r: (o.r || 5.0) * (na * nv > 2 ? 1.3 : 1), i: o.i == null ? 0.55 : o.i, color: o.color });
    }
  }


  /* ==========================================================================
     PROPS — each built from the parts the real thing has. `L` is a piece's
     frame (Pl.at): r to its right, f out of its front, heights over the floor.
     ========================================================================== */
  function castor(L, r, f, dia) {
    dia = dia || 0.1;
    L.cyl(r, f, dia * 0.9, 0.026, 0.06, C.grey);                                  // the stem
    L.box(r, f, dia * 0.55, 0.05, dia * 0.5, 0.03, C.grey);                       // the fork
    L.hcylR(r, f, dia / 2, 0.034, dia, C.rubber, { seg: 10 });                    // the wheel
  }
  /* A HOSPITAL BED: a chassis on four castors, a lift column, the deck, a
     mattress whose back section is raised, pillow, a blanket turned down,
     head and foot boards, a drop rail each side, an IV pole with its bag.
     Head toward -f. o.gurney: a trolley (narrower, no boards, push handles). */
  function hospitalBed(L, o) {
    o = o || {};
    const gur = !!o.gurney, W = gur ? 0.68 : 0.9, HL = gur ? 0.98 : 1.05, top = gur ? 0.78 : 0.6;
    for (const sr of [-1, 1]) for (const sf of [-1, 1]) castor(L, sr * (W / 2 - 0.07), sf * (HL - 0.16), 0.11);
    L.box(0, 0, 0.14, W - 0.22, 0.06, 2 * HL - 0.3, 0x5a6470);                    // chassis
    for (const sf of [-0.45, 0.45]) L.box(0, sf, 0.2, 0.16, top - 0.34, 0.18, C.grey);   // lift columns
    L.box(0, 0, top - 0.14, W - 0.04, 0.05, 2 * HL - 0.06, 0xd9dde0);             // deck frame
    L.box(0, 0.37, top - 0.09, W - 0.08, 0.11, 2 * HL - 0.84, C.linen);           // mattress, flat part
    // the back is down: whoever lies here lies flat, and in the raised one his head was inside the mattress
    L.box(0, (-0.26 - HL + 0.06) / 2, top - 0.09, W - 0.08, 0.11, HL - 0.32, C.linen);
    L.box(0, -HL + 0.31, top + 0.02, W * 0.66, 0.11, 0.36, C.pillow);             // pillow
    L.box(0, 0.5, top + 0.02, W - 0.02, 0.035, 2 * HL - 1.14, o.blanket || C.blanket);   // blanket
    L.box(0, -0.02, top + 0.022, W - 0.02, 0.04, 0.12, C.linen);                  // its turned-down sheet
    if (!gur) {
      L.box(0, -HL + 0.01, 0.34, W + 0.02, 0.62, 0.035, 0xcfd6dc);                // head board
      L.box(0, -HL - 0.012, 0.52, W - 0.1, 0.3, 0.012, 0x9db8cc);                 // its inlay
      L.box(0, HL - 0.01, 0.34, W + 0.02, 0.44, 0.035, 0xcfd6dc);                 // foot board
      L.box(0, HL + 0.012, 0.46, W - 0.1, 0.18, 0.012, 0x9db8cc);
    } else {
      for (const sr of [-1, 1]) { L.box(sr * (W / 2 - 0.05), -HL - 0.05, top - 0.12, 0.025, 0.32, 0.025, C.chrome); }
      L.box(0, -HL - 0.05, top + 0.19, W - 0.08, 0.025, 0.025, C.chrome);         // push bar
    }
    for (const sr of [-1, 1]) {                                                   // the side rails
      const rr = sr * (W / 2 + 0.012);
      L.box(rr, -0.42, top + 0.3, 0.022, 0.022, 0.84, C.chrome);
      L.box(rr, -0.42, top + 0.16, 0.018, 0.018, 0.84, C.chrome);
      for (const ff of [-0.83, -0.42, -0.01]) L.box(rr, ff, top - 0.1, 0.022, 0.42, 0.022, C.chrome);
    }
    if (o.iv !== false) {                                                         // the IV pole, in its socket at the head
      const pr = (o.ivSide || 1) * (W / 2 - 0.03), pf = -HL + 0.05;
      L.cyl(pr, pf, top - 0.1, 0.022, 1.52 - (top - 0.6), C.chrome, { seg: 8 });
      L.box(pr, pf, top + 1.4 - (top - 0.6), 0.2, 0.014, 0.014, C.chrome);
      L.box(pr, pf, top + 1.4 - (top - 0.6), 0.014, 0.014, 0.2, C.chrome);
      L.box(pr + 0.09, pf, top + 1.14 - (top - 0.6), 0.1, 0.2, 0.035, 0xdfeaf0);  // the bag
      L.box(pr + 0.09, pf, top + 1.1 - (top - 0.6), 0.07, 0.07, 0.04, 0xf4f8fa);  // its label
      L.box(pr + 0.09, pf, top + 0.62 - (top - 0.6), 0.006, 0.5, 0.006, 0xe8eef2);        // the line
      L.box(pr + 0.09, pf, top + 0.56 - (top - 0.6), 0.02, 0.07, 0.02, 0xcfd8de);         // drip chamber
    }
    L.solid(-W / 2, -HL, W / 2, HL, 0, top + 0.05);
    if (o.sleep !== false) {
      const rec = L.P.bed(L.a(0, 0), L.v(0, 0), -L.fa, -L.fv, 2 * HL, top + 0.02, "hospital");
      // what it is made of, for systems/bedcover.js (u across, y up from the mattress, v towards the pillow): the blanket is a cloth over the patient, tucked in at the foot, up to his chest
      if (rec) rec.cover = { color: o.blanket || C.blanket, clothW: W, foot: -HL + 0.06, topMax: HL - 0.52, boxes: [
        [-W / 2 + 0.02, W / 2 - 0.02, -0.18, -0.11, -HL + 0.03, HL - 0.03], [-W / 2 + 0.04, W / 2 - 0.04, -0.11, 0, -HL + 0.06, HL - 0.06],
        [-W / 2 + 0.01, W / 2 - 0.01, 0, 0.035, -HL + 0.07, -0.02], [-W / 2 + 0.01, W / 2 - 0.01, 0, 0.042, -0.04, 0.08],
        [-W * 0.33, W * 0.33, 0, 0.11, HL - 0.49, HL - 0.13]] };
    }
  }
  // the wall behind a bed: the services rail with its outlets, a strip light,
  // and the patient monitor on its arm
  function headwall(L, o) {
    o = o || {};
    L.box(0, 0.035, 1.28, 1.5, 0.2, 0.05, 0xdfe3e6);                              // the rail
    for (let i = 0; i < 5; i++) L.hcylF(-0.56 + i * 0.16, 0.066, 1.38, 0.022, 0.07, [0x2f8f4f, 0xe8e8e8, 0xd9b23a, 0x2f6fb0, 0x2a2d31][i], { seg: 10 });   // gas outlets, sockets
    L.box(0, 0.05, 1.86, 1.2, 0.07, 0.1, 0xe6e8e6);                               // the bed-head light
    L.box(0, 0.05, 1.845, 1.1, 0.012, 0.07, 0xfdfcf4, { glow: true });
    if (o.monitor !== false) {
      const mr = o.side || 0.62;
      L.box(mr, 0.05, 1.5, 0.05, 0.05, 0.1, C.grey); L.box(mr, 0.16, 1.5, 0.04, 0.04, 0.18, C.grey);   // the arm
      L.box(mr, 0.27, 1.38, 0.34, 0.28, 0.07, 0x2a2d31);
      L.box(mr, 0.308, 1.4, 0.3, 0.22, 0.004, 0x0c1620);
      if (CBZ.screens) L.box(mr, 0.311, 1.41, 0.29, 0.2, 0.002, 0x0c1620, { screen: "vitals" });
      // where it hangs, for whoever lies under it (city/rescue.js runs it on his heart)
      const P = L.P, x = P.B.ox + P.X(L.a(mr, 0.316), L.v(mr, 0.316)), z = P.B.oz + P.Z(L.a(mr, 0.316), L.v(mr, 0.316)), y = P.fy + 1.51;
      (CBZ.bedMonitors = CBZ.bedMonitors || new Map()).set(x.toFixed(1) + "," + y.toFixed(1) + "," + z.toFixed(1), { x: x, y: y, z: z, yaw: P.yaw(L.fa, L.fv), w: 0.29, h: 0.2 });
    }
  }
  /* A CUBICLE CURTAIN: the track on the ceiling and the cloth hanging from
     it in pleats, from (r0,f0) to (r1,f1). drawn 0..1: how much of the run
     the cloth covers (the rest is bunched at the r0 end). */
  function curtain(L, r0, f0, r1, f1, col, drawn) {
    const P = L.P, Hc = P.H, len = Math.hypot(r1 - r0, f1 - f0), ang = Math.atan2(f1 - f0, r1 - r0);
    L.rot((r0 + r1) / 2, (f0 + f1) / 2, Hc - 0.035, len, 0.03, 0.035, ang, 0xe2e4e2);    // the track
    const cover = len * (drawn == null ? 1 : drawn);
    const n = max(3, Math.round(len / 0.13)), top = Hc - 0.07, bot = 0.32;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n * cover / len;
      const cr = r0 + (r1 - r0) * t, cf = f0 + (f1 - f0) * t;
      L.rot(cr, cf, bot, cover / n * 1.5, top - 0.42 - bot, 0.012, ang + (i % 2 ? 0.62 : -0.62), i % 5 === 2 ? shade(col, 0.92) : col);
    }
    L.rot(r0 + (r1 - r0) * (cover / len) / 2, f0 + (f1 - f0) * (cover / len) / 2, top - 0.42, cover, 0.4, 0.004, ang, 0xf2f4f2);   // the mesh band at the head
  }
  function shade(hex, k) { return ((min(255, ((hex >> 16) & 255) * k) | 0) << 16) | ((min(255, ((hex >> 8) & 255) * k) | 0) << 8) | (min(255, (hex & 255) * k) | 0); }
  // the table that rolls over the bed: a C base on castors, a column, the top
  // (origin: the bed's centre line; the column stands at the bed's side)
  function overbedTable(L) {
    L.box(-0.25, 0.25, 0.04, 0.66, 0.04, 0.06, C.grey); L.box(-0.25, -0.25, 0.04, 0.66, 0.04, 0.06, C.grey); L.box(-0.56, 0, 0.04, 0.05, 0.04, 0.5, C.grey);
    for (const sf of [-0.25, 0.25]) { L.hcylF(0.06, sf, 0.03, 0.03, 0.06, C.rubber, { seg: 8 }); L.hcylF(-0.56, sf, 0.03, 0.03, 0.06, C.rubber, { seg: 8 }); }
    L.box(-0.56, 0, 0.08, 0.05, 0.84, 0.05, C.chrome);
    L.box(-0.14, 0, 0.92, 0.9, 0.03, 0.4, C.lam); L.box(-0.14, 0, 0.91, 0.92, 0.012, 0.42, 0xb9a98a);
    L.cyl(0.1, 0.05, 0.95, 0.07, 0.1, 0xdfe9ee, { seg: 10 });                     // a water jug
    L.box(-0.12, -0.06, 0.95, 0.14, 0.02, 0.1, C.paper);
  }
  // a crash cart: red drawers, the defibrillator on top, an oxygen bottle on its side
  function crashCart(L) {
    for (const sr of [-1, 1]) for (const sf of [-1, 1]) castor(L, sr * 0.27, sf * 0.2, 0.09);
    L.box(0, 0, 0.14, 0.66, 0.78, 0.5, C.red);
    for (let i = 0; i < 5; i++) { L.box(0, 0.255, 0.18 + i * 0.148, 0.6, 0.128, 0.012, 0xc8443c); L.box(0, 0.268, 0.235 + i * 0.148, 0.2, 0.018, 0.018, C.chrome); }
    L.box(0, 0, 0.92, 0.7, 0.03, 0.54, 0xe8e8e4);
    L.box(-0.12, 0, 0.95, 0.34, 0.22, 0.3, 0x2a2d31); L.box(-0.12, 0.152, 1.0, 0.2, 0.125, 0.004, C.green, { glow: true, screen: "vitals" });   // the defib
    for (const sr of [-0.24, 0.0]) L.box(sr, 0.16, 0.96, 0.07, 0.03, 0.06, 0xe8c23a);
    L.hcylF(0.36, 0, 0.5, 0.56, 0.12, 0x2f8f4f, { seg: 10 }); L.box(0.36, 0.3, 0.47, 0.05, 0.06, 0.06, C.chrome);          // oxygen
    L.box(-0.36, 0, 0.84, 0.03, 0.03, 0.4, C.chrome);                             // push handle
    L.solid(-0.35, -0.27, 0.35, 0.27, 0, 0.95);
  }
  // a wheelchair: two big spoked wheels with push rims, castors in front, a
  // sling seat and back, arm rests, foot plates, push handles. Front to +f.
  function wheelchair(L) {
    for (const sr of [-1, 1]) {
      const rr = sr * 0.31;
      L.hcylR(rr, -0.12, 0.3, 0.035, 0.6, C.rubber, { seg: 14 });
      L.hcylR(rr, -0.12, 0.3, 0.045, 0.5, 0xd8dcdf, { seg: 14 });                 // the spoke guard
      L.hcylR(rr, -0.12, 0.3, 0.07, 0.09, C.chrome, { seg: 10 });                 // hub
      L.hcylR(rr, 0.3, 0.075, 0.03, 0.15, C.rubber, { seg: 10 });                 // castor
      L.box(rr - sr * 0.05, 0.3, 0.14, 0.02, 0.36, 0.02, C.chrome);
      L.box(rr - sr * 0.05, -0.2, 0.3, 0.02, 0.66, 0.02, C.chrome);               // back post
      L.box(rr - sr * 0.05, -0.26, 0.93, 0.03, 0.03, 0.14, C.rubber);             // push handle
      L.box(rr - sr * 0.05, 0.05, 0.66, 0.045, 0.03, 0.34, 0x2a2d31);             // arm rest
      L.box(rr - sr * 0.05, 0.05, 0.5, 0.02, 0.02, 0.52, C.chrome);               // seat rail
      L.box(sr * 0.13, 0.46, 0.11, 0.16, 0.015, 0.13, C.grey);                    // foot plate
    }
    L.box(0, 0.05, 0.49, 0.5, 0.025, 0.42, C.vinyl);                              // sling seat
    L.box(0, -0.2, 0.56, 0.5, 0.36, 0.02, C.vinyl);                               // sling back
    L.solid(-0.33, -0.3, 0.33, 0.5, 0, 0.9);
  }
  // an examination couch: a steel frame, the padded top with a lifted head, the paper roll
  function examCouch(L) {
    for (const sr of [-1, 1]) for (const sf of [-1, 1]) L.box(sr * 0.27, sf * 0.82, 0, 0.04, 0.62, 0.04, C.chrome);
    L.box(0, 0, 0.3, 0.5, 0.03, 1.6, C.chrome); L.box(0, 0, 0.6, 0.62, 0.04, 1.84, 0xd9dde0);
    L.box(0, 0.26, 0.64, 0.6, 0.08, 1.3, C.vinyl);
    L.beam(0, -0.39, 0.68, 0, -0.9, 0.86, 0.08, 0.6, C.vinyl);
    L.box(0, 0.2, 0.722, 0.5, 0.004, 1.3, C.paper);                               // the paper sheet
    L.hcylR(0, -0.96, 0.72, 0.5, 0.1, C.paper, { seg: 10 });                      // the roll
    L.solid(-0.31, -0.95, 0.31, 0.92, 0, 0.72);
  }
  /* A RUN OF CLINICAL CASEWORK against a wall (back at f = 0): base cupboards
     with a steel top, a sink with a lever tap, wall cupboards over it, and
     what stands on it (a sharps bin, glove boxes, a jar). */
  function casework(L, len, o) {
    L = backed(L);
    o = o || {};
    L.box(0, 0.3, 0.1, len, 0.8, 0.56, o.col || 0xdfe4e6); L.box(0, 0.31, 0, len - 0.04, 0.1, 0.5, 0x2a2d31);
    L.box(0, 0.31, 0.9, len + 0.02, 0.035, 0.62, C.steel);                         // worktop
    L.box(0, 0.03, 0.935, len, 0.1, 0.05, C.steel);                                // upstand (well over the wall's own rail behind it, or the rail came through it)
    const n = max(1, Math.round(len / 0.5));
    for (let i = 0; i < n; i++) {
      const r = -len / 2 + (i + 0.5) * len / n;
      L.box(r, 0.585, 0.14, len / n - 0.02, 0.72, 0.012, o.door || 0xeef1f2);
      L.box(r + len / n * 0.32, 0.6, 0.62, 0.02, 0.12, 0.02, C.chrome);
    }
    if (o.sink !== false) {
      const sr = o.sinkAt == null ? -len / 2 + 0.45 : o.sinkAt;
      L.box(sr, 0.31, 0.925, 0.44, 0.012, 0.36, 0x8f959b);                        // the bowl (a dark inset)
      L.cyl(sr, 0.1, 0.935, 0.03, 0.2, C.chrome, { seg: 8 }); L.box(sr, 0.18, 1.125, 0.025, 0.025, 0.18, C.chrome);   // the tap
      L.box(sr + 0.12, 0.1, 0.96, 0.02, 0.02, 0.1, C.chrome);                     // its lever
    }
    if (o.upper !== false) {
      L.box(0, 0.17, 1.5, len, 0.62, 0.34, o.col || 0xdfe4e6);
      for (let i = 0; i < n; i++) L.box(-len / 2 + (i + 0.5) * len / n, 0.345, 1.53, len / n - 0.02, 0.56, 0.012, o.door || 0xeef1f2);
    }
    L.box(len / 2 - 0.2, 0.3, 0.935, 0.16, 0.24, 0.16, 0xe8c23a); L.box(len / 2 - 0.2, 0.3, 1.175, 0.17, 0.03, 0.17, C.red);    // sharps bin
    for (let i = 0; i < 2; i++) L.box(len / 2 - 0.5 - i * 0.27, 0.28, 0.935, 0.24, 0.08, 0.13, i ? 0x6fa8d8 : 0x8a6fb8);        // glove boxes
    L.solid(-len / 2, 0, len / 2, 0.62, 0, 0.94);
  }
  /* STEEL SHELVING with stock on it (back at f = 0). kind "med": cartons and
     bottles; "file": archive boxes; "mail": trays of letters and parcels. */
  function shelving(L, len, kind, seed) {
    L = backed(L);
    const D = 0.45, Hh = 2.0, n = 5;
    for (const sr of [-1, 1]) for (const sf of [0.035, D - 0.02]) L.box(sr * (len / 2 - 0.02), sf, 0, 0.04, Hh, 0.04, 0x6a6e76);
    for (let i = 0; i < n; i++) L.box(0, D / 2, 0.12 + i * 0.45, len, 0.03, D, 0x9aa0a6);
    let sd = ((seed | 0) * 2654435761 >>> 0) || 7;
    const rnd = function () { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let i = 0; i < n - 1; i++) {
      const y0 = 0.15 + i * 0.45;
      let u = -len / 2 + 0.08;
      while (u < len / 2 - 0.4) {
        const q = rnd();
        if (kind === "med" && q < 0.45) {                                         // a row of bottles
          for (let k = 0; k < 4; k++) { L.cyl(u + 0.05 + k * 0.085, D / 2 + 0.06, y0, 0.06, 0.13, [0xf2f2ee, 0x8a5a2a, 0xf2f2ee, 0x3f6f8f][k], { seg: 8 }); L.cyl(u + 0.05 + k * 0.085, D / 2 + 0.06, y0 + 0.13, 0.04, 0.025, k % 2 ? 0x2f6fb0 : C.white, { seg: 8 }); }
          u += 0.4;
        } else if (kind === "mail" && q < 0.5) {                                  // a tray of letters
          L.box(u + 0.2, D / 2, y0, 0.36, 0.1, 0.3, 0x8fb4d8); L.box(u + 0.2, D / 2, y0 + 0.1, 0.32, 0.03, 0.26, C.paper);
          u += 0.42;
        } else if (q < 0.85) {                                                    // a carton with a label
          const w = 0.26 + rnd() * 0.14, hh = 0.2 + rnd() * 0.14;
          L.box(u + w / 2, D / 2 + 0.02, y0, w, hh, 0.34, kind === "med" ? 0xe8e4d8 : C.carton);
          L.box(u + w / 2, D / 2 + 0.192, y0 + hh * 0.45, w * 0.6, hh * 0.3, 0.004, kind === "med" ? 0x6fa8d8 : C.paper);
          if (kind !== "med") L.box(u + w / 2, D / 2 + 0.02, y0 + hh, w + 0.015, 0.03, 0.355, 0x9c7446);
          u += w + 0.05;
        } else u += 0.25;
      }
    }
    L.solid(-len / 2, 0, len / 2, D, 0, Hh);
  }
  // a four-drawer filing cabinet (back at f = 0)
  function fileCab(L, r) {
    L = backed(L);
    L.box(r, 0.25, 0.03, 0.46, 1.3, 0.5, 0x7b828a); L.box(r, 0.25, 0, 0.42, 0.03, 0.46, 0x1c1e22);
    for (let i = 0; i < 4; i++) { L.box(r, 0.506, 0.08 + i * 0.315, 0.42, 0.29, 0.012, 0x8b9299); L.box(r, 0.52, 0.27 + i * 0.315, 0.16, 0.02, 0.02, C.chrome); L.box(r, 0.514, 0.19 + i * 0.315, 0.1, 0.05, 0.004, C.paper); }
  }
  /* A SERVICE DESK with two levels: the work surface behind and the raised
     ledge the public leans on in front (front = +f, the public side), with
     screens, a keyboard, a phone and paper on the staff side. */
  function serviceDesk(L, len, o) {
    o = o || {};
    const body = o.body || 0xe9eaea, top = o.top || 0xd9d4c8, band = o.band || 0x5b8bd0, D = o.deep || 0.8;
    L.box(0, 0, 0, len, 0.1, D - 0.06, 0x2a2c30);                                 // kick
    L.box(0, D / 2 - 0.06, 0.1, len, 0.98, 0.08, body);                           // the front
    for (const sr of [-1, 1]) L.box(sr * (len / 2 - 0.03), -0.03, 0.1, 0.06, 0.64, D - 0.14, body);     // ends
    L.box(0, D / 2 - 0.014, 0.62, len, 0.07, 0.012, band);                 // the colour band
    L.box(0, -0.06, 0.72, len - 0.02, 0.035, D - 0.2, top);                       // the work surface
    L.box(0, D / 2 - 0.04, 1.08, len + 0.06, 0.04, 0.32, top);                    // the ledge
    L.box(0, D / 2 - 0.185, 0.755, len - 0.02, 0.33, 0.02, body);                 // its riser
    const n = max(1, Math.round(len / 1.7));
    for (let i = 0; i < n; i++) {
      const r = -len / 2 + (i + 0.5) * len / n;
      L.box(r, -0.02, 0.755, 0.2, 0.015, 0.16, C.dark); L.box(r, -0.02, 0.77, 0.03, 0.12, 0.03, C.dark);    // monitor foot
      L.box(r, 0.0, 0.86, 0.5, 0.3, 0.03, C.dark); L.box(r, -0.017, 0.875, 0.46, 0.26, 0.004, C.screen, { glow: true, screen: CBZ.screens && CBZ.screens.pick(L.a ? L.a(r, 0) : r, L.v ? L.v(r, 0) : 0, "office") });
      L.box(r, -0.24, 0.755, 0.4, 0.016, 0.13, 0x2a2d31);                         // keyboard
      L.box(r + 0.36, -0.2, 0.755, 0.06, 0.02, 0.1, 0x2a2d31);                    // mouse
    }
    L.box(-len / 2 + 0.3, -0.12, 0.755, 0.18, 0.05, 0.2, 0x1c1e22); L.box(-len / 2 + 0.26, -0.12, 0.805, 0.05, 0.03, 0.2, 0x1c1e22);  // phone
    L.box(len / 2 - 0.35, D / 2 - 0.04, 1.12, 0.22, 0.012, 0.3, C.paper); L.box(len / 2 - 0.35, D / 2 + 0.07, 1.127, 0.1, 0.012, 0.03, C.grey);   // sign-in clipboard
    L.solid(-len / 2, -D / 2 + 0.05, len / 2, D / 2 + 0.12, 0, 1.1);
  }
  /* BEAM SEATING: n moulded seats on a steel beam, a leg frame at each end,
     arms at the ends. The sitters face +f. */
  function seatRow(L, n, col, noReg, up) {
    const pitch = 0.56, len = n * pitch, y = up || 0;
    L.box(0, -0.02, y + 0.36, len - 0.1, 0.05, 0.08, C.grey);                     // the beam
    for (const sr of [-1, 1]) {
      const rr = sr * (len / 2 - 0.2);
      L.box(rr, -0.02, y + 0.03, 0.05, 0.34, 0.05, C.grey); L.box(rr, -0.02, y, 0.06, 0.03, 0.5, C.grey);
      L.box(sr * (len / 2 - 0.02), 0.02, y + 0.6, 0.04, 0.03, 0.36, 0x2a2d31); L.box(sr * (len / 2 - 0.02), 0.16, y + 0.41, 0.03, 0.2, 0.03, C.grey);    // arm
    }
    for (let i = 0; i < n; i++) {
      const r = -len / 2 + (i + 0.5) * pitch;
      L.box(r, 0.03, y + 0.41, 0.48, 0.04, 0.44, col);                            // seat pan
      L.box(r, 0.235, y + 0.4, 0.48, 0.03, 0.04, shade(col, 0.85));               // its rolled front
      L.beam(r, -0.2, y + 0.47, r, -0.27, y + 0.86, 0.035, 0.48, col);            // the back
      L.box(r, -0.13, y + 0.41, 0.05, 0.1, 0.05, C.grey);
      if (!noReg) L.seat(r, 0.03, 0, 1, "bench", 0.45);
    }
    L.solid(-len / 2, -0.3, len / 2, 0.05, 0, y + 0.5);                             // (the front of the pans stops nobody: rows are walked along)
  }
  /* A QUEUE POST: a weighted dome base, a tube, the belt cassette at its
     head with a cap. queueLine stands a row of them and runs the belts. */
  function queuePost(P, a, v) {
    P.cyl(a, v, 0, 0.34, 0.025, 0x1c1d20, { seg: 14 }); P.cyl(a, v, 0.025, 0.26, 0.03, 0x2a2c30, { seg: 14 });
    P.cyl(a, v, 0.055, 0.06, 0.82, C.chrome, { seg: 10 });
    P.cyl(a, v, 0.875, 0.085, 0.1, 0x1c1d20, { seg: 10 }); P.cyl(a, v, 0.975, 0.07, 0.015, C.chrome, { seg: 10 });
    P.solid(a - 0.12, v - 0.12, a + 0.12, v + 0.12, 0, 0.98);
  }
  function queueLine(P, pts, col) {
    for (let i = 0; i < pts.length; i++) {
      queuePost(P, pts[i][0], pts[i][1]);
      if (i && !pts[i][2]) {
        const a0 = pts[i - 1][0], v0 = pts[i - 1][1], a1 = pts[i][0], v1 = pts[i][1];
        P.rot((a0 + a1) / 2, (v0 + v1) / 2, 0.895, Math.hypot(a1 - a0, v1 - v0) - 0.08, 0.05, 0.004, a1 - a0, v1 - v0, col || C.belt);
      }
    }
  }
  /* THE SCREENING LANE: the walk-through arch (two panels with zone lights,
     a header with its display, feet), the X-ray tunnel on its conveyor with
     lead curtains and a roller table each end, the tray stack, the officer's
     console. Travel is along +f; the tunnel stands to the right of the arch. */
  function screening(L, xr) {
    for (const sr of [-1, 1]) {
      L.box(sr * 0.62, 0, 0.06, 0.1, 2.0, 0.56, 0xc8ccd0); L.box(sr * 0.62, 0, 0, 0.26, 0.06, 0.66, 0x2a2d33);
      L.box(sr * 0.565, 0, 0.2, 0.01, 1.7, 0.46, 0x2a2d33);
      for (let i = 0; i < 6; i++) L.box(sr * 0.675, 0.2, 0.4 + i * 0.26, 0.006, 0.07, 0.04, C.green, { glow: true });
    }
    L.box(0, 0, 2.06, 1.36, 0.2, 0.58, 0xc8ccd0); L.box(0, 0.292, 2.1, 0.5, 0.1, 0.004, 0x14161a); L.box(0, 0.295, 2.1, 0.12, 0.05, 0.004, C.green, { glow: true });
    L.solid(-0.7, -0.3, -0.56, 0.3, 0, 2.2); L.solid(0.56, -0.3, 0.7, 0.3, 0, 2.2);
    // the X-ray machine
    xr = xr || 3.3;                                                              // (which side the belt stands on is the caller's: clear of the guard's post and the way to the desk)
    const cs = xr > 0 ? 1 : -1;
    L.box(xr, 0, 0, 0.9, 0.62, 3.2, 0x8f959c);                                    // conveyor bed
    for (const sf of [-1.45, -0.7, 0.7, 1.45]) for (const sr of [-0.38, 0.38]) L.box(xr + sr, sf, 0, 0.05, 0.6, 0.05, 0x5a6066);
    L.box(xr, 0, 0.62, 0.72, 0.02, 3.2, 0x1c1d20);                                // the belt
    for (let i = 0; i < 7; i++) { L.hcylR(xr, -1.45 + i * 0.12, 0.63, 0.7, 0.05, C.chrome, { seg: 8 }); L.hcylR(xr, 1.45 - i * 0.12, 0.63, 0.7, 0.05, C.chrome, { seg: 8 }); }   // roller tables
    L.box(xr, 0, 0.64, 1.0, 0.78, 1.3, 0xd6d9dc); L.box(xr, 0, 1.42, 1.04, 0.05, 1.34, 0xb9bec4);          // the tunnel housing
    for (const sf of [-1, 1]) { L.box(xr, sf * 0.655, 0.66, 0.7, 0.36, 0.012, 0x101214); for (let i = 0; i < 7; i++) L.box(xr - 0.3 + i * 0.1, sf * 0.665, 0.66, 0.085, 0.34, 0.008, i % 2 ? 0x3a3d42 : 0x2f3236); }   // lead curtains
    L.box(xr, -0.4, 1.47, 0.3, 0.02, 0.2, 0xe8c23a);
    L.solid(xr - 0.5, -1.6, xr + 0.5, 1.6, 0, 1.45);
    // trays, stacked on the feed table
    for (let i = 0; i < 4; i++) L.box(xr, -1.1, 0.66 + i * 0.045, 0.56, 0.04, 0.4, 0x8a9098);
    // the operator's console
    const kr = xr + cs * 1.05;
    L.box(kr, 0.1, 0, 0.5, 1.0, 0.7, 0x55606e); L.box(kr, 0.1, 1.0, 0.56, 0.03, 0.76, 0x2a2d31);
    L.box(kr, 0.2, 1.05, 0.5, 0.34, 0.05, C.dark); L.box(kr, 0.172, 1.07, 0.46, 0.29, 0.004, 0x3f8f6f, { glow: true, screen: "bag" });
    L.solid(kr - 0.25, -0.25, kr + 0.25, 0.45, 0, 1.05);
  }
  // a wall clock: a rim, a face, two hands (flat on the wall whose inner face is at f = 0)
  function wallClock(L, r, y) {
    L = backed(L);
    L.hcylF(r, 0.02, y, 0.04, 0.36, 0x2a2d31, { seg: 16 }); L.hcylF(r, 0.043, y, 0.006, 0.31, 0xf4f2ea, { seg: 16 });
    if (L.P && L.P.hang) L.P.hang(L.a(r, 0), L.v(r, 0), L.fa, L.fv, y, { r: 0.155, d1: 0.052, d2: 0.056, lh: 0.085, lm: 0.125, wh: 0.014, wm: 0.01, th: 0.003, col: 0x1c1d20, face: 0.048 });
  }
  // a standing-height writing desk: a top with a raised back, two leg frames, pens on chains, a rack of forms
  function writingDesk(L, len) {
    for (const sr of [-1, 1]) { L.box(sr * (len / 2 - 0.1), 0, 0, 0.05, 1.04, 0.5, 0x6a6e76); L.box(sr * (len / 2 - 0.1), 0, 0, 0.07, 0.03, 0.62, 0x6a6e76); }
    L.box(0, 0, 0.5, len - 0.2, 0.04, 0.04, 0x6a6e76);
    L.box(0, 0, 1.04, len, 0.04, 0.56, C.oak); L.box(0, -0.27, 1.08, len, 0.3, 0.03, C.oak);
    const n = max(2, Math.round(len / 0.5));
    for (let i = 0; i < n; i++) { const r = -len / 2 + (i + 0.5) * len / n; L.box(r, -0.22, 1.12, len / n - 0.08, 0.2, 0.07, 0x55606e); L.box(r, -0.21, 1.15, len / n - 0.12, 0.2, 0.04, C.paper); }
    for (const sr of [-0.5, 0.5]) { L.box(sr * len / 2, 0.1, 1.085, 0.02, 0.012, 0.13, 0x1c1d20); L.box(sr * len / 2 + 0.06, 0.02, 1.082, 0.2, 0.006, 0.26, C.paper); }
    L.solid(-len / 2, -0.3, len / 2, 0.3, 0, 1.1);
  }
  // a waste bin: a tapered tub with a liner rim
  function bin(P, a, v) { P.cyl(a, v, 0, 0.3, 0.42, 0x4a4f56, { seg: 10 }); P.cyl(a, v, 0.42, 0.32, 0.025, 0x2a2d31, { seg: 10 }); }
  // the green cross a hospital hangs out: two lit bars on a backing disc (on the wall at f = 0)
  function cross(L, r, y, s, col) {
    L.hcylF(r, 0.02, y, 0.03, s * 1.5, 0xf4f4f0, { seg: 18 });
    L.box(r, 0.045, y - s * 0.16, s, s * 0.32, 0.02, col, { glow: true }); L.box(r, 0.045, y - s * 0.5, s * 0.32, s, 0.02, col, { glow: true });
  }

  // a pair of doors standing open at a doorway in a wall along a (at depth v):
  // each leaf turned back into the room on `side` (+1 = deeper), with a vision
  // panel, a kick plate and a push plate
  function doubleDoors(P, a, v, w, side, col) {
    const lw = w / 2 - 0.03;
    for (const e of [-1, 1]) {
      const ha = a + e * (w / 2 - 0.02), lv = v + side * (lw / 2 + T / 2 + 0.01);
      P.box(ha, lv, 0.01, 0.045, 2.14, lw, col || 0xdfe6ea);
      P.box(ha - e * 0.025, lv + side * lw * 0.12, 1.3, 0.006, 0.5, lw * 0.3, 0x26303a);     // vision panel
      P.box(ha - e * 0.025, lv, 0.02, 0.006, 0.3, lw - 0.06, C.steel);                       // kick plate
      P.box(ha - e * 0.026, lv + side * lw * 0.3, 1.0, 0.008, 0.3, 0.1, C.steel);            // push plate
    }
  }
  // the free runs of a column of rooms between lo and hi, cut round the lift's chase
  function spans(Q, lo, hi, side) {
    const L = Q.L;
    if (!L || Q.liftSide !== side || L.v1 < lo || L.v0 > hi) return [[lo, hi]];
    const out = [];
    if (L.v0 - 0.2 - lo > 0.4) out.push([lo, L.v0 - 0.2]);
    if (hi - (L.v1 + 0.2) > 0.4) out.push([L.v1 + 0.2, hi]);
    return out;
  }
  /* A COLUMN OF ROOMS down one side: every run deep enough becomes one or two
     rooms, each with its wall to the hall, a door in it and a wall behind;
     a run too shallow for a room is an alcove open to the hall.
     side +1: rooms from a = face out to the +a wall (edge); -1: the mirror.
     make(kind, Lr, W, D, room) furnishes one: Lr's origin is the middle of the
     hall wall's room face, f runs into the room, r along the wall. */
  function column(P, Q, side, face, edge, lo, hi, kinds, make, o) {
    o = o || {};
    const runs = spans(Q, lo, hi, side), rooms = [];
    let ki = 0;
    for (const run of runs) {
      const d = run[1] - run[0];
      if (d < 2.5) { rooms.push({ alcove: true, v0: run[0], v1: run[1] }); continue; }
      const n = max(1, Math.round(d / (o.pitch || 4.6)));
      for (let i = 0; i < n; i++) rooms.push({ v0: run[0] + d * i / n, v1: run[0] + d * (i + 1) / n, first: i === 0, kind: kinds[ki++] || kinds[kinds.length - 1],
        side: side, front: run[0] + d * i / n < Q.F.wt + 0.3 });
    }
    for (const R of rooms) {
      const W = Math.abs(edge - face) - T / 2, D = R.v1 - R.v0 - T, vc = (R.v0 + R.v1) / 2;
      if (R.alcove) { if (o.alcove) o.alcove(P.at(face, vc, side, 0), W, R.v1 - R.v0, R); continue; }
      const dw = (o.doorW && o.doorW[R.kind]) || 1.05;
      P.wallV(face, R.v0, R.v1, [(o.open && o.open[R.kind]) ? { c: vc, w: min(dw, R.v1 - R.v0 - 1.0), h: 2.3 } : { c: vc + (o.doorAt || 0), w: dw, leaf: { hinge: 1, side: side, color: o.leaf } }], { tint: o.tint });
      if (R.v1 < Q.Bi - 0.3) P.wallA(R.v1, face, edge, null, { tint: o.tint });
      if (R.first && R.v0 > lo + 0.3) P.wallA(R.v0, face, edge, null, { tint: o.tint });
      make(R.kind, P.at(face + side * T / 2, vc, side, 0), W, D, R);
    }
    return rooms;
  }
  // the floor in front of the lift, between its chase and the hall
  function liftLobby(P, Q, face, mat, tint) {
    const L = Q.L; if (!L) return;
    const inner = Q.liftSide > 0 ? L.a0 : L.a1;
    if (Math.abs(inner - face) < 0.3) return;
    finish(P, inner, L.v0 - 0.2, face, L.v1 + 0.2, mat, tint, { mod: 4 });
  }
  // an examination lamp: a ceiling plate, a jointed arm, the lamp head
  function examLamp(L, r, f) {
    const H = L.P.H;
    L.cyl(r, f, H - 0.03, 0.2, 0.03, C.white, { seg: 10 }); L.cyl(r, f, H - 0.5, 0.04, 0.47, C.white, { seg: 8 });
    L.box(r + 0.25, f, H - 0.52, 0.5, 0.04, 0.04, C.white); L.cyl(r + 0.5, f, H - 0.86, 0.035, 0.34, C.white, { seg: 8 });
    L.cyl(r + 0.5, f, H - 0.96, 0.5, 0.1, 0xe8eaec, { seg: 16 }); L.cyl(r + 0.5, f, H - 0.97, 0.4, 0.012, 0xfdfcf4, { seg: 16, glow: true });
    L.light(r + 0.5, f, { kind: "none", r: 3.4, i: 0.5 });
  }
  /* THE X-RAY ROOM'S KIT: the table on its pedestal with the film tray under
     the top, the tube on a floor-to-ceiling column beside it (carriage, arm,
     tube housing, collimator pointing down), the chest stand on the wall, and
     the operator's lead screen with its window and console. */
  function xrayKit(L, W, D) {
    const tr = 0, tf = W * 0.55;
    L.box(tr, tf, 0, 0.6, 0.62, 1.3, 0xcfd5d9); L.box(tr, tf, 0, 0.7, 0.06, 1.5, 0x8a9098);
    L.box(tr, tf, 0.62, 0.8, 0.1, 2.1, 0xe4e7e9); L.box(tr, tf, 0.72, 0.74, 0.03, 2.04, 0x2a2d31);          // the top
    L.box(tr, tf + 0.2, 0.52, 0.76, 0.06, 0.5, 0x6a7078);                                                   // the film tray
    L.solid(tr - 0.4, tf - 1.05, tr + 0.4, tf + 1.05, 0, 0.75);
    const cr = tr - 0.75;
    L.box(cr, tf, 0, 0.2, 0.05, 2.3, 0x6a7078);                                                             // the floor rail
    L.box(cr, tf - 0.2, 0.05, 0.16, L.P.H - 0.07, 0.16, 0xdfe3e6);                                          // the column
    L.box(cr, tf - 0.2, 1.42, 0.24, 0.3, 0.24, 0x8a9098);                                                   // carriage
    L.box(cr + 0.42, tf - 0.2, 1.52, 0.7, 0.09, 0.09, 0xdfe3e6);                                            // arm
    L.hcylF(tr, tf - 0.2, 1.56, 0.52, 0.24, 0xe8eaec, { seg: 12 });                                         // the tube housing
    L.box(tr, tf - 0.2, 1.24, 0.22, 0.2, 0.22, 0x3a3e46); L.box(tr, tf - 0.2, 1.235, 0.14, 0.006, 0.14, 0xfff4c0, { glow: true });   // collimator and its lamp
    L.box(cr + 0.06, tf - 0.2, 1.62, 0.02, 0.16, 0.3, 0x2a2d31);                                            // the handle panel
    // the chest stand on the far wall
    L.box(D / 2 - 0.9, W - 0.12, 0, 0.14, 2.0, 0.14, 0xdfe3e6); L.box(D / 2 - 0.9, W - 0.26, 1.05, 0.62, 0.62, 0.08, 0xe8eaec);
    L.box(D / 2 - 0.9, W - 0.305, 1.1, 0.5, 0.5, 0.012, 0x2a2d31);
    // the operator's screen by the door
    const sr = -D / 2 + 0.75;
    L.box(sr, 1.3, 0, 1.3, 1.0, 0.06, 0xb9c4c8); L.box(sr, 1.3, 1.0, 1.3, 0.9, 0.03, 0x9fc0cc, { glass: true });
    for (const e of [-0.64, 0.64]) L.box(sr + e, 1.3, 0, 0.05, 1.95, 0.08, C.steel);
    L.box(sr, 1.3, 1.9, 1.3, 0.05, 0.08, C.steel);
    L.box(sr, 0.75, 0, 0.9, 0.9, 0.5, 0x8a9098); L.box(sr, 0.75, 0.9, 0.96, 0.03, 0.56, 0x2a2d31);
    L.box(sr, 0.8, 0.93, 0.5, 0.3, 0.04, C.dark); L.box(sr, 0.822, 0.945, 0.46, 0.26, 0.004, C.screen, { glow: true, screen: "film" });
    L.solid(sr - 0.65, 0.5, sr + 0.65, 1.34, 0, 1.9);
  }
  // the locked drug cabinet and the pharmacy fridge (backs at f = 0)
  function drugStore(L, r) {
    L.box(r, 0.28, 0, 1.0, 1.9, 0.5, 0x7b828a); L.box(r, 0.28, 0, 0.94, 0.08, 0.46, 0x1c1e22);
    for (const e of [-1, 1]) { L.box(r + e * 0.245, 0.534, 0.1, 0.47, 1.76, 0.012, 0x8b9299); L.box(r + e * 0.04, 0.55, 0.95, 0.02, 0.2, 0.02, C.chrome); }
    L.box(r + 0.3, 0.545, 1.2, 0.09, 0.13, 0.012, 0x1c1e22); L.box(r + 0.3, 0.553, 1.29, 0.05, 0.02, 0.004, C.red, { glow: true });   // the keypad
    const fr = r + 1.25;
    L.box(fr, 0.32, 0, 0.7, 1.9, 0.6, 0xe9ecee); L.box(fr, 0.622, 0.5, 0.6, 1.3, 0.012, 0xa9c8d8, { glass: true });
    for (let i = 0; i < 4; i++) { L.box(fr, 0.36, 0.56 + i * 0.3, 0.6, 0.012, 0.5, C.chrome); for (let k = 0; k < 5; k++) L.box(fr - 0.22 + k * 0.11, 0.42, 0.575 + i * 0.3, 0.07, 0.12, 0.07, [0xf2f2ee, 0x6fa8d8, 0xe8c23a][((i + k) % 3)]); }
    L.box(fr + 0.3, 0.63, 1.1, 0.03, 0.4, 0.03, C.chrome); L.box(fr, 0.62, 0.12, 0.6, 0.3, 0.012, 0xd9dde0);
    L.solid(r - 0.5, 0, fr + 0.35, 0.62, 0, 1.9);
  }
  function hospitalRoom(kind, L, W, D, Q) {
    const P = L.P, tint = kind === "xray" ? 0xd8dcd8 : kind === "meds" ? 0xe4e6e8 : 0xdcebe6;
    finish(P, L.a(-D / 2, 0), L.v(-D / 2, 0), L.a(D / 2, W), L.v(D / 2, W), "vinyl", tint, { mod: 3.4, i: 0.6 });
    if (kind === "resus") {
      hospitalBed(L.at(0.1, W - 1.3, 0, -1), { gurney: true, blanket: 0xdfe9ee });
      headwall(L.at(0.1, W - 0.01, 0, -1), { side: -0.62 });
      examLamp(L, -0.3, W - 1.4);
      crashCart(L.at(D / 2 - 0.5, W - 0.6, -1, 0));
      casework(L.at(-D / 2 + 0.01, W / 2 + 0.4, 1, 0), min(2.2, W - 1.6), { upper: true });
      L.box(D / 2 - 0.5, 1.2, 0, 0.36, 0.5, 0.36, 0xe8c23a); L.box(D / 2 - 0.5, 1.2, 0.5, 0.38, 0.04, 0.38, 0xd9a21e);     // clinical waste bin
    } else if (kind === "exam") {
      // the couch on one side wall, the doctor's desk on the other, casework on the far wall
      examCouch(L.at(D / 2 - 0.42, 2.0, 0, -1));
      casework(L.at(-0.2, W - 0.01, 0, -1), min(2.0, D - 1.2), { upper: true });
      L.furn("desk", -D / 2 + 0.5, 2.5, -1, 0, { len: 1.4, deep: 0.7, tone: "clinic" });
      L.furn("chair", -D / 2 + 0.55, 3.75, 0, -1, { tone: "clinic" });
      // a wheeled stool and the weighing scale
      L.cyl(0.5, W - 1.3, 0.02, 0.44, 0.03, C.chrome, { seg: 5 }); L.cyl(0.5, W - 1.3, 0.05, 0.05, 0.4, C.chrome, { seg: 8 }); L.cyl(0.5, W - 1.3, 0.45, 0.34, 0.07, C.vinyl, { seg: 12 });
      L.box(D / 2 - 0.4, 0.45, 0, 0.34, 0.06, 0.44, 0x2a2d31); L.box(D / 2 - 0.4, 0.26, 0.06, 0.04, 1.2, 0.04, C.chrome); L.box(D / 2 - 0.4, 0.29, 1.26, 0.22, 0.14, 0.05, 0xe8eaec);
    } else if (kind === "xray") {
      xrayKit(L, W, D);
      L.box(0, -T - 0.05, 2.2, 0.3, 0.12, 0.06, C.red, { glow: true });                                     // the warning lamp over the door, hall side
    } else {                                                                                                // the medicines store
      shelving(L.at(-D / 2 + 0.01, W / 2, 1, 0), min(W - 1.4, 3.2), "med", 5);
      shelving(L.at(D / 2 - 0.01, W / 2, -1, 0), min(W - 1.4, 3.2), "med", 9);
      drugStore(L.at(-0.6, W - 0.01, 0, -1), 0);
    }
  }
  function hospitalGround(P, Q) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, V1 = Q.V1, w0 = F.wt, cL = Q.colL, cR = Q.colR, CT = Q.counter;
    const I = P.at(0, 0, 0, 1);                                  // the plan's own axes as a piece frame (r = a, f = v)
    const WT = { tint: C.wallCool };
    // ---- THE PUBLIC FRONT ---------------------------------------------------
    finish(P, -Ti, w0, Ti, V1 - T / 2, "vinyl", 0xeef1f1, { mod: 3.2 });
    P.box(F.doorA, w0 + 0.95, 0.002, 2.2, 0.012, 1.5, 0x2b2d31);                                 // the entrance mat
    const erA = -4.7;
    P.wallA(V1, -Ti, Ti, [{ c: erA, w: 1.9, h: 2.2 }, { c: CT.a + 2.9, w: 0.95, leaf: { hinge: 1, side: 1 } }], WT);
    doubleDoors(P, erA, V1, 1.9, 1);
    P.box(erA, V1 - T / 2 - 0.03, 2.3, 1.5, 0.3, 0.05, C.red, { glow: true });                   // the lit sign over the emergency doors
    P.at(erA, V1 - T / 2, 0, -1).sign(0, 0.0555, 2.45, 0.9, 0.29, "emergency");
    const reception = P.at(CT.a, CT.v, 0, -1);
    serviceDesk(reception, CT.len, { band: C.teal });
    // The open end of the public counter. Pump bottle, stacked intake
    // forms, a holder for leaflets, and a second chair for the clerk.
    reception.box(-1.61, .36, 1.12, .1, .17, .09, 0x84c6cb);
    reception.box(-1.61, .36, 1.29, .026, .044, .026, C.white);
    reception.box(-1.61, .38, 1.334, .028, .016, .085, C.white);
    reception.box(-1.26, .36, 1.12, .29, .045, .2, C.paper);
    reception.box(-.87, .36, 1.12, .2, .125, .1, C.grey);
    for (let i = 0; i < 3; i++) reception.box(-.87, .39-i*.035, 1.245, .16, .09+i*.035, .02, [C.teal,C.white,0x4d76a1][i]);
    P.furn("taskChair", CT.a + 1, CT.v + .94, 0, -1, {});
    // Satellite waiting area adjoining the family seats. Leave the
    // approach to the counter, staff door and emergency doors open.
    if (Ti >= 11.2) {
      const a = (Ti - 3.9 + 3.1) / 2;
      seatRow(P.at(a, 2.05, 0, 1), 4, 0x477792);
      seatRow(P.at(a, 4.95, 0, -1), 4, 0x477792);
      P.furn("coffee", a, 3.5, 0, 1, {len: 1.04, deep: .5, tone: "clinic"});
    }
    wallClock(P.at(CT.a-1.65, V1-T/2, 0, -1), 0, 2.13);
    cross(P.at(CT.a, V1 - T / 2, 0, -1), 0, 2.2, 0.56, 0x2fa85f);
    // waiting: two rows of beam seating face to face on the stair side, a third on the wall, a table, the set
    const wa = Ti - 2.1;
    seatRow(P.at(Ti - 0.36, 3.5, -1, 0), 6, C.teal); seatRow(P.at(Ti - 3.9, 3.5, 1, 0), 6, C.teal);
    seatRow(P.at(wa - 1.7, V1 - 0.42, 0, -1), 5, C.teal);
    P.furn("coffee", wa, 3.5, 0, 1, { len: 1.0 });
    // (over the heads of the row on the inner wall, where both others see it: on the outer wall it hung across a window)
    P.tv(wa, V1 - T / 2 - 0.005, 0, -1, { w: 1.2, mount: "wall", atWall: true, y: P.fy + 2.1 });
    P.furn("planter", Ti - 0.5, w0 + 0.55, 0, 1, { kind: "tree", s: 0.9 });
    bin(P, Ti - 0.5, 6.0);
    // the other side: wheelchairs by the door, a row on the wall, and the triage bay behind its curtain
    wheelchair(P.at(-3.4, 1.5, 0, 1)); wheelchair(P.at(-4.3, 1.5, 0, 1));
    if (!Q.goodsHint) seatRow(P.at(-Ti + 0.36, 2.5, 1, 0), 5, C.teal);     // (else the pharmacy shelves stand on that wall)
    const tv0 = 4.7, ta = -Ti + 3.4;                             // triage: a desk, the patient's chair, the obs machine, a curtain round it
    curtain(I, -Ti + 0.05, tv0, ta, tv0, C.scrub, 0.75); curtain(I, ta, V1 - T / 2 - 0.03, ta, tv0, C.scrub, 0.45);
    P.furn("desk", -Ti + 1.5, V1 - 0.5, 0, 1, { len: 1.4, deep: 0.7, tone: "clinic" });
    P.furn("chair", -Ti + 2.8, V1 - 1.1, -1, 0, { tone: "clinic" });
    { const O = P.at(-Ti + 0.5, V1 - 1.6, 1, 0);                 // the observations machine on its stand
      O.cyl(0, 0, 0, 0.5, 0.04, C.grey, { seg: 5 }); O.cyl(0, 0, 0.04, 0.04, 1.0, C.chrome, { seg: 8 });
      O.box(0, 0, 1.04, 0.3, 0.24, 0.14, 0xe8eaec); O.box(0, 0.072, 1.07, 0.24, 0.16, 0.004, 0x0c1620); O.box(0, 0.075, 1.075, 0.23, 0.15, 0.002, C.green, { glow: true, screen: "vitals" });
      O.box(0.12, 0, 0.7, 0.14, 0.2, 0.1, 0x2a2d31); }
    // ---- THE EMERGENCY FLOOR ------------------------------------------------
    finish(P, cL, V1 + T / 2, cR, Bi, "vinyl", 0xe3ecec, { mod: 3.0 });
    column(P, Q, 1, cR, Ti, V1, Q.landV, ["resus", "exam"], function (k, L, W, D) { hospitalRoom(k, L, W, D, Q); },
      { tint: C.wallCool, doorW: { resus: 1.5 }, alcove: function (L, W, D) { finish(P, L.a(-D / 2, 0), L.v(-D / 2, 0), L.a(D / 2, W), L.v(D / 2, W), "vinyl", 0xe3ecec, { mod: 4 }); } });
    column(P, Q, -1, cL, -Ti, V1, Bi, ["xray", "meds"], function (k, L, W, D) { hospitalRoom(k, L, W, D, Q); },
      { tint: C.wallCool, leaf: 0xc9d2d6, alcove: function (L, W, D) {
        finish(P, L.a(-D / 2, 0), L.v(-D / 2, 0), L.a(D / 2, W), L.v(D / 2, W), "vinyl", 0xe3ecec, { mod: 4 });
        if (D > 1.6 && W > 3) { hospitalBed(L.at(0, W - 1.2, 0, -1), { gurney: true, iv: false, sleep: false, blanket: 0xdfe9ee }); wheelchair(L.at(D / 2 - 0.5, 1.2, 0, -1)); }
      } });
    // the stair's landing and the lift's lobby are floor too
    finish(P, cR, Q.landV, Ti, Q.S.v0, "vinyl", 0xe3ecec, { mod: 4 });
    liftLobby(P, Q, Q.liftSide > 0 ? cR : cL, "vinyl", 0xe3ecec);
    // the bays on the back wall
    const nb = max(2, Math.floor((cR - cL - 0.1) / 3.0)), bw = (cR - cL) / nb, mouth = Bi - 2.95;
    for (let i = 0; i < nb; i++) {
      const ba = cL + (i + 0.5) * bw;
      hospitalBed(P.at(ba, Bi - 1.12, 0, -1), { ivSide: i % 2 ? -1 : 1 });
      headwall(P.at(ba, Bi - 0.01, 0, -1), { side: i % 2 ? 0.62 : -0.62 });
      if (i % 2 === 0) overbedTable(P.at(ba, Bi - 1.55, 0, -1));
      P.furn("chair", ba + (i % 2 ? -1.05 : 1.05), Bi - 0.6, i % 2 ? 1 : -1, 0, { tone: "clinic" });
      if (i) curtain(I, cL + i * bw, Bi - 0.06, cL + i * bw, mouth, C.scrub, 0.55);
      curtain(I, ba - bw / 2 + 0.05, mouth, ba + bw / 2 - 0.05, mouth, C.scrub, i === 1 ? 1 : 0.22);
    }
    // the nurses' station, facing the bays, and what the floor keeps to hand
    const na = (cL + cR) / 2 + 0.7, nv = min(Bi - 6.4, V1 + 5.6);
    serviceDesk(P.at(na, nv, 0, 1), 4.2, { band: C.teal });
    P.furn("taskChair", na - 0.8, nv - 0.95, 0, 1, {}); P.furn("taskChair", na + 0.9, nv - 0.95, 0, 1, {});
    { const N = P.at(na, nv - 1.9, 0, 1);                        // the notes trolley behind them and the drugs trolley
      for (const sr of [-1, 1]) for (const sf of [-1, 1]) castor(N, sr * 0.36, sf * 0.2, 0.08);
      N.box(0, 0, 0.1, 0.84, 0.9, 0.5, 0xdfe4e6); for (let i = 0; i < 10; i++) N.box(-0.36 + i * 0.08, 0, 1.0, 0.05, 0.26, 0.4, [0x2f6fb0, 0xb3342e, 0x2f8f4f, 0xe8c23a][i % 4]);
      N.solid(-0.42, -0.25, 0.42, 0.25, 0, 1.0);
      const M2 = P.at(na + 1.8, nv - 1.9, 0, 1);
      for (const sr of [-1, 1]) for (const sf of [-1, 1]) castor(M2, sr * 0.28, sf * 0.2, 0.08);
      M2.box(0, 0, 0.1, 0.66, 0.86, 0.48, 0x6fa8d8); for (let i = 0; i < 4; i++) { M2.box(0, 0.245, 0.14 + i * 0.2, 0.6, 0.18, 0.012, 0x8fc0e8); M2.box(0, 0.258, 0.22 + i * 0.2, 0.18, 0.018, 0.018, C.chrome); }
      M2.box(0, 0, 0.96, 0.7, 0.03, 0.52, 0xe8e8e4); M2.solid(-0.34, -0.25, 0.34, 0.25, 0, 0.98); }
    // a gurney waiting inside the emergency doors, against the near column's wall
    hospitalBed(P.at(cL + 0.75, V1 + 2.0, 0, -1), { gurney: true, iv: false, sleep: false, blanket: 0xdfe9ee });
    wallClock(P.at(na, V1 + T / 2, 0, 1), 0, 2.4);
  }

  /* ---- THE WARD (the storey over the emergency floor) ---------------------- */
  // the operating table: a column on a heavy base, a sectioned top, arm boards, a head rest, a drape
  function opTable(L) {
    L.box(0, 0, 0, 0.7, 0.1, 1.0, 0x6a7078); L.box(0, 0, 0.1, 0.3, 0.66, 0.36, 0xb9bec4);
    L.box(0, 0.25, 0.78, 0.56, 0.06, 0.74, 0x2a2d31); L.box(0, -0.4, 0.78, 0.56, 0.06, 0.5, 0x2a2d31); L.box(0, 0.85, 0.78, 0.56, 0.06, 0.4, 0x2a2d31);   // leg, body and head sections
    L.box(0, 1.14, 0.8, 0.26, 0.06, 0.2, 0x2a2d31);                                                                                                        // head rest
    L.box(0, 0.25, 0.76, 0.6, 0.03, 1.94, C.chrome);
    for (const sr of [-1, 1]) L.rot(sr * 0.55, 0.55, 0.78, 0.6, 0.05, 0.14, sr > 0 ? 0.35 : PI - 0.35, 0x2a2d31);                                          // arm boards
    L.box(0, 0, 0.84, 0.62, 0.02, 1.2, C.scrub);                                                                                                           // the drape
    L.solid(-0.35, -0.7, 0.35, 1.25, 0, 0.86);
  }
  // a theatre light: a ceiling column, two arms, two lamp heads with their lit faces
  function theatreLight(L) {
    const H = L.P.H;
    L.cyl(0, 0, H - 0.5, 0.1, 0.5, C.white, { seg: 10 }); L.cyl(0, 0, H - 0.04, 0.36, 0.04, C.white, { seg: 12 });
    for (const e of [-1, 1]) {
      L.box(e * 0.45, 0, H - 0.52, 0.9, 0.05, 0.06, C.white); L.cyl(e * 0.9, 0, H - 0.86, 0.05, 0.34, C.white, { seg: 8 });
      L.cyl(e * 0.9, e * 0.25, H - 1.0, e > 0 ? 0.8 : 0.56, 0.12, 0xe8eaec, { seg: 18 });
      L.cyl(e * 0.9, e * 0.25, H - 1.012, e > 0 ? 0.66 : 0.44, 0.012, 0xfdfcf4, { seg: 18, glow: true });
      L.box(e * 0.9, e * 0.12, H - 0.9, 0.05, 0.05, 0.26, C.white);
    }
    L.light(0.5, 0.2, { kind: "none", r: 4.2, i: 0.7 });
  }
  // the anaesthetic machine: a trolley, drawers, the absorber, flowmeters, a monitor on top, the breathing hoses
  function anaesthesia(L) {
    for (const sr of [-1, 1]) for (const sf of [-1, 1]) castor(L, sr * 0.26, sf * 0.24, 0.1);
    L.box(0, 0, 0.14, 0.62, 0.7, 0.56, 0xdfe4e6);
    for (let i = 0; i < 3; i++) { L.box(0, 0.285, 0.18 + i * 0.21, 0.56, 0.18, 0.012, 0xeef1f2); L.box(0, 0.298, 0.26 + i * 0.21, 0.16, 0.018, 0.018, C.chrome); }
    L.box(0, 0, 0.84, 0.66, 0.03, 0.6, 0x8a9098); L.box(0, -0.14, 0.87, 0.6, 0.5, 0.26, 0xcfd5d9);
    for (let i = 0; i < 3; i++) L.cyl(-0.2 + i * 0.1, 0.0, 0.9, 0.03, 0.3, [0x2f8f4f, 0x2f6fb0, 0xe8e8e8][i], { seg: 8 });       // flowmeter tubes
    L.cyl(0.2, 0.12, 0.87, 0.16, 0.24, 0xe8e2c8, { seg: 12 });                                                                    // the absorber canister
    L.box(0, -0.14, 1.4, 0.44, 0.32, 0.08, C.dark); L.box(0, -0.098, 1.42, 0.4, 0.28, 0.004, 0x0c1620);
    if (CBZ.screens) L.box(0, -0.095, 1.43, 0.39, 0.26, 0.002, 0x0c1620, { screen: "vitals" });
    L.beam(0.2, 0.2, 0.98, 0.5, 0.75, 0.9, 0.03, 0.03, 0x9fd0e8); L.beam(0.12, 0.2, 0.98, 0.42, 0.75, 0.92, 0.03, 0.03, 0x9fd0e8);   // the hoses
    L.solid(-0.33, -0.3, 0.33, 0.3, 0, 1.4);
  }
  // an instrument table: a steel top on a frame with castors, a tray of instruments, a bowl
  function instrumentTable(L, len) {
    for (const sr of [-1, 1]) for (const sf of [-1, 1]) { castor(L, sr * (len / 2 - 0.06), sf * 0.24, 0.08); L.box(sr * (len / 2 - 0.06), sf * 0.24, 0.1, 0.03, 0.78, 0.03, C.chrome); }
    L.box(0, 0, 0.3, len - 0.1, 0.02, 0.5, C.chrome); L.box(0, 0, 0.88, len, 0.03, 0.56, C.steel);
    L.box(0, 0, 0.91, len - 0.04, 0.012, 0.5, 0x5f9fa8);                                                    // the drape
    L.box(-len / 4, 0, 0.922, len / 2 - 0.1, 0.02, 0.3, C.chrome);
    for (let i = 0; i < 6; i++) L.box(-len / 4 - 0.18 + i * 0.07, 0, 0.942, 0.012, 0.008, 0.2, 0xd8dcdf);    // the instruments in it
    L.cyl(len / 4, 0.05, 0.922, 0.2, 0.07, C.chrome, { seg: 12 });
    L.solid(-len / 2, -0.28, len / 2, 0.28, 0, 0.92);
  }
  // a bedside locker
  function locker(L) {
    L.box(0, 0, 0.06, 0.42, 0.72, 0.42, 0xe4e0d6); L.box(0, 0.215, 0.44, 0.38, 0.3, 0.012, 0xd8d2c4); L.box(0, 0.215, 0.1, 0.38, 0.3, 0.012, 0xd8d2c4);
    L.box(0.1, 0.228, 0.56, 0.1, 0.02, 0.02, C.chrome); for (const sr of [-1, 1]) for (const sf of [-1, 1]) L.cyl(sr * 0.17, sf * 0.17, 0, 0.05, 0.06, C.rubber, { seg: 8 });
    L.cyl(0.08, 0, 0.78, 0.07, 0.12, 0xdfe9ee, { seg: 10 });
    L.box(-.074, .026, .78, .17, .077, .113, 0x74acb2);
    L.box(-.074, .026, .857, .088, .008, .018, C.grey);
    L.box(-.074, .026, .865, .072, .05, .009, C.white);
    L.solid(-.21,-.21,.21,.21,0,.78);
  }
  function wardBed(P, I, a, v, ha, hv, flip) {
    // ha/hv: the way the bed's HEAD points (at its wall)
    const Lb = P.at(a, v, -ha, -hv);
    hospitalBed(Lb, { ivSide: flip ? -1 : 1, blanket: flip ? 0x8ebbc7 : 0xa6b6d2 });
    headwall(P.at(a + ha * 1.06, v + hv * 1.06, -ha, -hv), { side: flip ? -0.62 : 0.62 });
    overbedTable(Lb.at(0, 0.45, 0, 1));
    locker(Lb.at(flip ? 0.8 : -0.8, -0.8, 0, 1));
    Lb.furn("chair", flip ? -0.95 : 0.95, -0.2, flip ? 1 : -1, 0, { tone: "clinic" });
    // the cubicle's curtain: down one side, bunched at the wall
    curtain(Lb, flip ? -1.45 : 1.45, -1.0, flip ? -1.45 : 1.45, 1.6, C.scrub, 0.4);
  }
  function hospitalWard(P, Q) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, w0 = F.wt, cR = Q.colR, L = Q.L;
    const I = P.at(0, 0, 0, 1), WT = { tint: C.wallCool };
    const lc = L ? (L.v0 + L.v1) / 2 : 11.5, c0 = lc - 1.2, c1 = lc + 1.2;        // the corridor, on the lift's axis
    // the corridor and the spur up to the stair's landing
    finish(P, -Ti, c0 + T / 2, Ti, c1 - T / 2, "vinyl", 0xe9eeee, { mod: 3.4 });
    finish(P, cR, c1, Ti, Q.S.v0, "vinyl", 0xe9eeee, { mod: 4 });
    // ---- the two four-bed rooms on the street side
    const ora = -Ti + 6.8, nb1 = ora + 0.06, nb2 = min(cR - 5.1, nb1 + 5.6);
    P.wallA(c0, -Ti, Ti, [{ c: -Ti / 2, w: 1.4, leaf: { hinge: 1, side: -1 } }, { c: Ti / 2, w: 1.4, leaf: { hinge: -1, side: -1 } }], WT);
    P.wallV(0, w0, c0, null, WT);
    for (const e of [-1, 1]) {
      const x0 = e < 0 ? -Ti : T / 2, x1 = e < 0 ? -T / 2 : Ti;
      finish(P, x0, w0, x1, c0 - T / 2, "vinyl", 0xe6eef0, { mod: 3.6, i: 0.5 });
      const va = w0 + (c0 - w0) * 0.27, vb = w0 + (c0 - w0) * 0.73;
      wardBed(P, I, e * (Ti - 1.1), va, e, 0, e > 0); wardBed(P, I, e * (Ti - 1.1), vb, e, 0, e > 0);
      wardBed(P, I, e * 1.16, va, -e, 0, e < 0); wardBed(P, I, e * 1.16, vb, -e, 0, e < 0);
      // Family seats and a wash station, inside each bay. Keep both
      // the path from its door and the space at every bed's foot open.
      if (Ti > 10.8 && c0 - w0 > 7) {
        seatRow(P.at(e * Ti / 2, w0 + .39, 0, 1), 4, 0x517991);
        const a = e * (Ti / 2 + 2.23);
        casework(P.at(a, c0 - T/2 - .01, 0, -1), 1.62, { col: 0xcfe0d8, door: 0xe2eee8, sinkAt: -.38 });
        const b = e * (Ti / 2 - 2.28);
        P.tv(b, c0 - T/2 - .005, 0, -1, { w: 1.08, mount: "wall", atWall: true, y: P.fy + 1.93 });
        P.furn("bench", b, c0 - .48, 0, -1, { len: 1.5 });
      }
    }
    // ---- the far side: theatre, the nurses' base with the medicines room behind it, intensive care
    const sc1 = c1 + 2.6;                                                          // the scrub room's depth
    P.wallA(c1, -Ti, cR, [{ c: -Ti + 1.6, w: 1.2, leaf: { hinge: 1, side: 1 } }, { c: (nb1 + nb2) / 2, w: nb2 - nb1 - 0.5, h: 2.25 }, { c: (nb2 + cR) / 2, w: 1.5, leaf: { hinge: 1, side: 1 } }], WT);
    P.wallV(ora, c1, Bi, null, WT); P.wallV(nb2, c1, Bi, null, WT);
    // scrub room, then the theatre through its double doors
    P.wallA(sc1, -Ti, ora, [{ c: (-Ti + ora) / 2, w: 1.8, h: 2.2 }], { tint: 0xd6e6de });
    doubleDoors(P, (-Ti + ora) / 2, sc1, 1.8, 1);
    finish(P, -Ti, c1 + T / 2, ora - T / 2, sc1 - T / 2, "vinyl", 0xd9e6e0, { mod: 4 });
    { const Sx = P.at(-Ti + 0.01, c1 + 1.3, 1, 0);                                 // the scrub trough: a long steel sink, three elbow taps, a shelf
      Sx.box(0, 0.26, 0.78, 2.0, 0.26, 0.5, C.steel); Sx.box(0, 0.26, 1.02, 1.9, 0.02, 0.42, 0x8f959b); Sx.box(0, 0.02, 1.04, 2.0, 0.5, 0.03, C.steel);
      for (let i = -1; i <= 1; i++) { Sx.cyl(i * 0.62, 0.08, 1.04, 0.03, 0.26, C.chrome, { seg: 8 }); Sx.box(i * 0.62, 0.19, 1.28, 0.026, 0.026, 0.24, C.chrome); Sx.box(i * 0.62 + 0.09, 0.08, 1.12, 0.14, 0.02, 0.02, C.chrome); }
      for (const e of [-0.9, 0.9]) Sx.box(e, 0.26, 0, 0.05, 0.78, 0.4, C.steel);
      Sx.box(0, 0.12, 1.7, 2.0, 0.03, 0.24, C.steel); for (let i = 0; i < 6; i++) Sx.box(-0.8 + i * 0.32, 0.12, 1.73, 0.24, 0.12, 0.2, i % 2 ? 0x9fd0c4 : 0x6fa8d8);
      Sx.solid(-1.0, 0, 1.0, 0.52, 0, 1.05); }
    const ta = (-Ti + ora) / 2, tv = (sc1 + Bi) / 2 + 0.2;
    finish(P, -Ti, sc1 + T / 2, ora - T / 2, Bi, "vinyl", 0x9fc4b4, { mod: 3.2, i: 0.7 });
    // THE THEATRE IS A SEALED ROOM: its two outside walls are lined on the
    // inside, floor to ceiling, so nobody on the street looks in through
    // clear glass at an operation (the windows read as blanked from outside)
    const LN = 0.22;
    P.wallV(-Ti + LN, sc1 + T / 2, Bi, null, { tint: 0xd6e6de, t: 0.08, noSkirt: true });
    P.wallA(Bi - LN, -Ti + LN, ora - T / 2, null, { tint: 0xd6e6de, t: 0.08, noSkirt: true });
    opTable(P.at(ta, tv, 0, 1)); theatreLight(P.at(ta, tv + 0.1, 0, -1));
    anaesthesia(P.at(ta - 0.2, tv + 2.0, 0, -1));
    instrumentTable(P.at(ta + 1.5, tv - 0.3, -1, 0), 1.3); instrumentTable(P.at(ta - 1.9, tv - 1.4, 1, 0), 0.9);
    casework(P.at(ora - T / 2 - 0.01, tv + 0.8, -1, 0), 2.4, { col: 0xcfe0d8, door: 0xe2eee8, sinkAt: 0.6 });
    { const Kb = P.at(ta + 1.4, tv + 2.2, 0, -1);                                  // the kick buckets and the swab stand
      Kb.cyl(0, 0, 0.06, 0.34, 0.3, C.steel, { seg: 12 }); Kb.cyl(0, 0, 0, 0.4, 0.06, C.grey, { seg: 5 });
      Kb.cyl(0.6, 0.1, 0, 0.44, 0.04, C.grey, { seg: 5 }); Kb.cyl(0.6, 0.1, 0.04, 0.03, 0.9, C.chrome, { seg: 8 }); Kb.cyl(0.6, 0.1, 0.94, 0.36, 0.12, C.steel, { seg: 12 }); }
    wallClock(P.at(ta, Bi - LN - 0.05, 0, -1), 0, 2.4);
    // the nurses' base, open to the corridor, the medicines room behind it
    const nm = c1 + 3.1, na = (nb1 + nb2) / 2;
    finish(P, ora + T / 2, c1 + T / 2, nb2 - T / 2, nm - T / 2, "vinyl", 0xe9eeee, { mod: 4 });
    serviceDesk(P.at(na, c1 + 0.75, 0, -1), nb2 - nb1 - 1.5, { band: C.teal });
    P.furn("taskChair", na - 0.7, c1 + 1.75, 0, -1, {}); P.furn("taskChair", na + 0.8, c1 + 1.75, 0, -1, {});
    P.wallA(nm, ora, nb2, [{ c: nb2 - 0.9, w: 0.95, leaf: { hinge: 1, side: 1, color: 0xc9d2d6 } }], WT);
    fileCab(P.at(nb1 + 1.3, nm - T / 2 - 0.01, 0, -1), 0.3); fileCab(P.at(nb1 + 1.3, nm - T / 2 - 0.01, 0, -1), 0.8);
    finish(P, ora + T / 2, nm + T / 2, nb2 - T / 2, Bi, "vinyl", 0xe4e6e8, { mod: 4 });
    shelving(P.at(ora + T / 2 + 0.01, (nm + Bi) / 2, 1, 0), min(Bi - nm - 1.2, 3.6), "med", 21);
    drugStore(P.at(na - 0.5, Bi - 0.01, 0, -1), 0);
    // intensive care: two beds on the wall, each with its own machines
    finish(P, nb2 + T / 2, c1 + T / 2, cR - T / 2, Bi, "vinyl", 0xdfe9ec, { mod: 3.4, i: 0.6 });
    P.wallV(cR, c1, Bi, null, WT);
    const ia = nb2 + T / 2;
    for (const iv of [c1 + (Bi - c1) * 0.28, c1 + (Bi - c1) * 0.74]) {
      const Lb = P.at(ia + 1.12, iv, 1, 0);
      hospitalBed(Lb, {}); headwall(P.at(ia + 0.01, iv, 1, 0), { side: 0.62 });
      const V2 = P.at(ia + 0.45, iv + 0.95, 1, 0);                                // the ventilator beside the head
      for (const sr of [-1, 1]) for (const sf of [-1, 1]) castor(V2, sr * 0.18, sf * 0.18, 0.07);
      V2.box(0, 0, 0.1, 0.4, 0.8, 0.4, 0xdfe4e6); V2.box(0, 0, 0.9, 0.36, 0.3, 0.1, C.dark); V2.box(0, 0.052, 0.92, 0.32, 0.24, 0.004, 0x0c1620);
      V2.box(-0.04, 0.055, 1.02, 0.2, 0.012, 0.002, C.green, { glow: true }); V2.beam(0.1, 0.2, 0.86, 0.5, 0.3, 0.92, 0.03, 0.03, 0x9fd0e8);
      curtain(Lb, 1.3, -1.0, 1.3, 1.5, C.scrub, 0.35);
    }
    // the spur to the stair: a linen trolley against the wall, clear of the landing
    { const Lt = P.at(Ti - 0.5, c1 + 1.0, -1, 0);
      for (const sr of [-1, 1]) for (const sf of [-1, 1]) castor(Lt, sr * 0.3, sf * 0.22, 0.08);
      Lt.box(0, 0, 0.1, 0.72, 1.3, 0.52, 0xe4e6e8); for (let i = 0; i < 3; i++) { Lt.box(0, 0, 0.5 + i * 0.36, 0.7, 0.02, 0.5, C.chrome); Lt.box(0, 0.02, 0.2 + i * 0.36, 0.6, 0.22, 0.4, i % 2 ? 0xf4f4f0 : 0xcfe0e8); }
      Lt.solid(-0.36, -0.26, 0.36, 0.26, 0, 1.4); }
  }


  /* ---- THE COURTHOUSE ------------------------------------------------------ */
  // a pew: shaped ends, the seat with its nosing, a raked back under a cap rail, a book rail. Sitters face +f.
  function pew(L, len) {
    for (const sr of [-1, 1]) { L.box(sr * (len / 2 - 0.03), 0, 0, 0.06, 0.94, 0.58, C.walnut); L.box(sr * (len / 2 - 0.03), 0.02, 0.94, 0.09, 0.04, 0.52, C.mahog); }
    L.box(0, 0.04, 0.4, len - 0.1, 0.05, 0.44, C.oak); L.box(0, 0.255, 0.37, len - 0.1, 0.06, 0.03, C.oak);
    L.beam(0, -0.19, 0.44, 0, -0.26, 0.9, 0.035, len - 0.1, C.oak);
    L.box(0, -0.27, 0.9, len - 0.06, 0.04, 0.08, C.mahog);
    L.box(0, -0.32, 0.6, len - 0.3, 0.02, 0.1, C.walnut); L.box(0, -0.365, 0.6, len - 0.3, 0.07, 0.012, C.walnut);       // the book rail on its back
    L.box(0, -0.1, 0.06, len - 0.14, 0.34, 0.03, C.walnut);                                                             // the board under the seat
    const n = max(1, Math.floor((len - 0.2) / 0.62));
    for (let i = 0; i < n; i++) L.seat(-((n - 1) * 0.62) / 2 + i * 0.62, 0.04, 0, 1, "pew", 0.45);
    L.solid(-len / 2, -0.3, len / 2, 0.05, 0, 0.5);
  }
  // the bar: a rail on turned balusters between posts, from a0 to a1 at depth v
  function balustrade(P, a0, a1, v, wood, cap) {
    const len = a1 - a0;
    P.box((a0 + a1) / 2, v, 0, len, 0.1, 0.12, wood); P.box((a0 + a1) / 2, v, 0.9, len + 0.04, 0.06, 0.14, cap);
    const n = max(1, Math.round(len / 0.2));
    for (let i = 0; i <= n; i++) {
      const a = a0 + len * i / n;
      if (i === 0 || i === n) { P.box(a, v, 0, 0.13, 1.0, 0.13, wood); P.cyl(a, v, 1.0, 0.11, 0.07, cap, { seg: 8 }); }
      else { P.cyl(a, v, 0.1, 0.045, 0.28, wood, { seg: 8 }); P.cyl(a, v, 0.38, 0.075, 0.2, wood, { seg: 8 }); P.cyl(a, v, 0.58, 0.04, 0.32, wood, { seg: 8 }); }
    }
    P.solid(a0, v - 0.07, a1, v + 0.07, 0, 0.96);
  }
  // a leather chair with a high back: a pedestal, the seat, the back with its wings, arms
  function highChair(L, col, up) {
    const y = up || 0;
    L.cyl(0, 0, y, 0.56, 0.05, C.walnut, { seg: 5 }); L.cyl(0, 0, y + 0.05, 0.07, 0.36, C.walnut, { seg: 8 });
    L.box(0, 0.02, y + 0.41, 0.56, 0.1, 0.54, col); L.box(0, -0.27, y + 0.45, 0.6, 0.86, 0.1, col); L.box(0, -0.25, y + 1.25, 0.52, 0.1, 0.14, col);
    for (const sr of [-1, 1]) { L.box(sr * 0.3, 0.02, y + 0.5, 0.07, 0.2, 0.44, col); L.box(sr * 0.3, 0.02, y + 0.7, 0.09, 0.035, 0.46, C.walnut); }
    L.seat(0, 0.02, 0, 1, "chair", y + 0.51);
  }
  /* THE BENCH on its dais: the platform with a step, the panelled front and
     its cap, the judge's desk behind it, the lamp, the gavel on its block, the
     nameplate, the chair. Front (+f) faces the well. */
  function judgeBench(L, len) {
    const dh = 0.36;
    L.box(0, -0.95, 0, len + 1.4, dh, 2.5, C.walnut); L.box(0, -0.95, dh, len + 1.36, 0.012, 2.46, 0x6b1f24);     // the dais and its carpet
    L.box(0, 0.45, 0, len + 1.4, 0.18, 0.3, C.walnut);                                                           // its step
    L.box(0, 0.06, dh, len, 1.2, 0.1, C.mahog); L.box(0, 0.06, dh + 1.2, len + 0.12, 0.05, 0.26, C.walnut);       // the front and its cap
    const n = max(3, Math.round(len / 0.9));
    for (let i = 0; i < n; i++) { const r = -len / 2 + (i + 0.5) * len / n; L.box(r, 0.115, dh + 0.14, len / n - 0.16, 0.9, 0.012, 0x7a4a32); L.box(r, 0.123, dh + 0.2, len / n - 0.3, 0.78, 0.008, C.mahog); }
    for (const sr of [-1, 1]) L.box(sr * (len / 2 - 0.05), -0.36, dh, 0.1, 1.2, 0.84, C.mahog);                  // the returns
    L.box(0, -0.36, dh + 0.74, len - 0.2, 0.04, 0.76, C.oak);                                                    // the desk he writes on
    L.box(0.9, -0.3, dh + 0.78, 0.2, 0.03, 0.14, C.brass); L.cyl(0.9, -0.3, dh + 0.81, 0.02, 0.28, C.brass, { seg: 8 });    // the lamp
    L.box(0.9, -0.24, dh + 1.07, 0.36, 0.09, 0.16, 0x1f6b43); L.box(0.9, -0.24, dh + 1.065, 0.3, 0.008, 0.1, 0xfff0c0, { glow: true });
    L.cyl(-0.7, -0.2, dh + 0.78, 0.16, 0.03, C.walnut, { seg: 12 });                                             // the sounding block
    L.hcylR(-0.7, -0.2, dh + 0.85, 0.16, 0.07, C.mahog, { seg: 10 }); L.hcylF(-0.7, -0.33, dh + 0.85, 0.24, 0.025, C.oak, { seg: 8 });   // the gavel
    L.box(0, 0.0, dh + 0.78, 0.4, 0.1, 0.05, C.brass);                                                           // nameplate
    L.box(-0.2, -0.45, dh + 0.78, 0.3, 0.012, 0.22, C.paper); L.box(0.25, -0.5, dh + 0.78, 0.24, 0.05, 0.3, 0x3a2a22);     // papers, a law book
    highChair(L.at(0, -1.05, 0, 1), 0x2a1a16, dh);
    L.solid(-len / 2 - 0.7, -2.2, len / 2 + 0.7, 0.3, 0, dh);                                                    // you step up onto it
    L.solid(-len / 2, 0.0, len / 2, 0.14, dh, dh + 1.25);
  }
  // the seal on the wall behind the bench: a bronze disc, a ring, a star
  function seal(L, r, y, d) {
    L.hcylF(r, 0.02, y, 0.04, d, 0x8a6a2a, { seg: 20 }); L.hcylF(r, 0.045, y, 0.012, d * 0.86, 0x2a3a5a, { seg: 20 }); L.hcylF(r, 0.054, y, 0.008, d * 0.5, C.brass, { seg: 5 });
    for (let i = 0; i < 12; i++) { const an = i * PI / 6; L.box(r + Math.cos(an) * d * 0.36, 0.056, y + Math.sin(an) * d * 0.36 - 0.012, 0.024, 0.024, 0.006, C.brass); }
  }
  // the jury box: two tiers of six behind a panelled front, the back tier raised
  function juryBox(L) {
    const len = 4.0;
    L.box(0, 0.62, 0, len + 0.2, 1.02, 0.07, C.mahog); L.box(0, 0.62, 1.02, len + 0.26, 0.05, 0.16, C.walnut);
    for (let i = 0; i < 5; i++) L.box(-len / 2 + (i + 0.5) * len / 5, 0.66, 0.14, len / 5 - 0.14, 0.72, 0.012, 0x7a4a32);
    for (const sr of [-1, 1]) { L.box(sr * (len / 2 + 0.07), -0.4, 0, 0.07, 1.02, 2.1, C.mahog); L.box(sr * (len / 2 + 0.07), -0.4, 1.02, 0.14, 0.05, 2.16, C.walnut); }
    L.box(0, -0.95, 0, len + 0.14, 0.3, 1.0, C.walnut);                                                          // the back tier
    seatRow(L.at(0, -0.02, 0, 1), 6, 0x4a2e22); seatRow(L.at(0, -0.98, 0, 1), 6, 0x4a2e22, true, 0.3);
    L.solid(-len / 2 - 0.1, 0.58, len / 2 + 0.1, 0.66, 0, 1.05);
  }
  // the witness stand: a raised floor, panelled on three sides, a rail, the chair, the microphone
  function witnessStand(L) {
    L.box(0, 0, 0, 1.3, 0.2, 1.3, C.walnut);
    L.box(0, 0.62, 0.2, 1.3, 0.86, 0.06, C.mahog); for (const sr of [-1, 1]) L.box(sr * 0.62, 0.1, 0.2, 0.06, 0.86, 1.1, C.mahog);
    L.box(0, 0.62, 1.06, 1.36, 0.05, 0.16, C.walnut); L.box(0, 0.655, 0.36, 1.0, 0.56, 0.012, 0x7a4a32);
    L.furn("chair", 0, -0.1, 0, 1, { tone: "exec", atY: L.P.fy + 0.2, loose: false });
    L.cyl(0.3, 0.5, 1.11, 0.014, 0.26, 0x1c1d20, { seg: 6 }); L.box(0.3, 0.46, 1.36, 0.04, 0.04, 0.1, 0x1c1d20);
    L.solid(-0.65, 0.56, 0.65, 0.68, 0, 1.1); L.solid(-0.66, -0.5, -0.58, 0.66, 0, 1.1); L.solid(0.58, -0.5, 0.66, 0.66, 0, 1.1);
  }
  // counsel's table: a heavy top on panelled ends, a modesty board, two chairs, papers, a jug. Counsel face +f.
  function counselTable(L, col) {
    L.box(0, 0, 0.72, 2.2, 0.05, 0.95, C.oak); L.box(0, 0, 0.7, 2.24, 0.02, 0.99, C.walnut);
    for (const sr of [-1, 1]) L.box(sr * 0.98, 0, 0, 0.08, 0.7, 0.8, C.walnut);
    L.box(0, 0.36, 0.2, 1.9, 0.5, 0.03, C.walnut);
    for (const sr of [-0.55, 0.55]) L.furn("chair", sr, -0.85, 0, 1, { tone: "exec" });
    L.box(-0.5, 0.05, 0.77, 0.3, 0.012, 0.22, C.paper); L.box(0.4, -0.1, 0.77, 0.32, 0.03, 0.24, col || 0x3a2a22); L.box(0.36, -0.08, 0.8, 0.3, 0.012, 0.22, C.paper);
    L.cyl(0.85, 0.2, 0.77, 0.09, 0.2, 0xdfe9ee, { seg: 10 }); L.cyl(0.68, 0.24, 0.77, 0.06, 0.09, 0xeef4f6, { seg: 8 });
    L.solid(-1.1, -0.48, 1.1, 0.48, 0, 0.76);
  }
  /* A DOOR LEAF BUILT OF BOXES, one mesh: [w, h, d, x, y, z, colour] in a
     leaf's own frame (x from the hinge, y up from the floor), and its panes
     [w, h, d, x, y, z] in one more. For a unit door's `leaf`. */
  let leafMat = null, paneMat = null;
  const LEAVES = new Map();
  function leafOf(boxes, panes) {
    const THREE = window.THREE, key = JSON.stringify([boxes, panes || 0]);
    let q = LEAVES.get(key);
    if (!q) {
      const merge = function (list) {
        const pos = [], nor = [], col = [], idx = [], R = [], c = new THREE.Color();
        for (const b of list) {
          const g = new THREE.BoxGeometry(b[0], b[1], b[2]), n = pos.length / 3, P = g.attributes.position.array, N = g.attributes.normal.array;
          c.setHex(b[6] == null ? 0xffffff : b[6]);
          for (let i = 0; i < P.length; i += 3) { pos.push(P[i] + b[3], P[i + 1] + b[4], P[i + 2] + b[5]); nor.push(N[i], N[i + 1], N[i + 2]); col.push(c.r, c.g, c.b); }
          for (const k of g.index.array) idx.push(k + n);
          R.push(pos, nor, n, n + P.length / 3, R.length); g.dispose();
        }
        if (CBZ.facadeOpenings) CBZ.facadeOpenings.apart(R, true);      // (no rail's face in the plane of a stile's)
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
        return g;
      };
      LEAVES.set(key, q = { solid: merge(boxes), pane: panes && panes.length ? merge(panes) : null });
    }
    if (!leafMat) { leafMat = new THREE.MeshLambertMaterial({ vertexColors: true }); paneMat = new THREE.MeshLambertMaterial({ color: 0xc4d8da, transparent: true, opacity: 0.3, depthWrite: false }); }
    const G = new THREE.Group(), m = new THREE.Mesh(q.solid, leafMat);
    m.castShadow = true; m.receiveShadow = true; G.add(m);
    if (q.pane) G.add(new THREE.Mesh(q.pane, paneMat));
    return G;
  }
  /* a run of bars across a room (from r0 to r1 at depth f) with a real
     swinging barred door. o: label, id, head (the bars stop under a lintel
     there; without it they are closed in to the ceiling), swing (1: into the
     room behind them, +f; it opens toward -f without) */
  function cellBars(L, r0, r1, f, doorR, o) {
    o = o || {};
    const P = L.P, B = P.B, H = o.head || min(P.H - 0.04, 2.6), len = r1 - r0, rc = (r0 + r1) / 2;
    const dw = 0.96, d0 = doorR - dw / 2, d1 = doorR + dw / 2;
    L.box(rc, f, H - 0.04, len, 0.07, 0.07, 0x4a525e);                                                          // continuous top rail
    if (!o.head) L.box(rc, f, H, len, P.H - H, 0.1, C.wall);                                                    // closed in over the bars
    const segBars = function (a, b) {
      if (b - a < 0.04) return;
      const m = (a + b) / 2, l = b - a;
      L.box(m, f, 0.04, l, 0.07, 0.07, 0x4a525e);
      for (const y of [0.9, 1.8]) L.box(m, f, y, l, 0.05, 0.02, 0x4a525e);
      L.solid(a, f - 0.06, b, f + 0.06, 0, H);
    };
    segBars(r0, d0);
    segBars(d1, r1);
    const n = max(2, Math.round(len / 0.12));
    for (let i = 0; i <= n; i++) {
      const rx = r0 + len * i / n;
      if (rx > d0 - 0.03 && rx < d1 + 0.03) continue;
      L.cyl(rx, f, 0.04, 0.028, H - 0.08, 0x5a626e, { seg: 6 });
    }
    for (const e of [-0.48, 0.48]) L.box(doorR + e, f, 0.04, 0.07, H - 0.08, 0.09, 0x3a424e);                   // the door's jambs
    if (B && B.unitDoor && window.THREE) {
      const a0 = L.a(doorR, f), v0 = L.v(doorR, f);
      const aR = L.a(doorR + 1, f), vR = L.v(doorR + 1, f);
      const sw = o.swing || -1, aOut = L.a(doorR, f + sw), vOut = L.v(doorR, f + sw);
      const w0x = B.ox + P.X(a0, v0), w0z = B.oz + P.Z(a0, v0);
      let ux = P.X(aR, vR) - P.X(a0, v0), uz = P.Z(aR, vR) - P.Z(a0, v0);
      const uL = Math.hypot(ux, uz) || 1; ux /= uL; uz /= uL;
      const ox2 = P.X(aOut, vOut) - P.X(a0, v0), oz2 = P.Z(aOut, vOut) - P.Z(a0, v0);
      const swingSide = (ox2 * -uz + oz2 * ux) >= 0 ? 1 : -1;
      const hw = (Math.abs(ux) * dw + Math.abs(uz) * 0.14) / 2;
      const hd = (Math.abs(uz) * dw + Math.abs(ux) * 0.14) / 2;
      const col = { minX: w0x - hw, maxX: w0x + hw, minZ: w0z - hd, maxZ: w0z + hd, y0: P.fy, y1: P.fy + H, door: true };
      B.unitDoor({
        id: (o.id || "court-cell") + ":" + Math.round(w0x * 10) + ":" + Math.round(w0z * 10) + ":" + Math.round(P.fy * 10),
        label: o.label || "Holding Cell",
        x: w0x, z: w0z, floorY: P.fy, col: col,
        dirX: ux, dirZ: uz, runX: Math.abs(ux) > 0.5,
        w: dw, h: H - 0.08, hex: 0x4a525e, hinge: -1, side: swingSide,
        free: function () { return !!(CBZ.game && CBZ.game.career === "cop"); },
        leaf: function (Lw, Hh) {
          const l = [[0.05, Hh, 0.05, 0.025, Hh / 2, 0, 0x3a424e], [0.05, Hh, 0.05, Lw - 0.025, Hh / 2, 0, 0x3a424e], [0.14, 0.22, 0.08, Lw - 0.1, 1.05, 0, 0x2a2d33]];
          for (const yy of [0.04, 0.9, 1.8, Hh - 0.03]) l.push([Lw, 0.05, 0.04, Lw / 2, yy, 0, 0x3a424e]);
          for (let bx = 0.12; bx < Lw - 0.08; bx += 0.12) l.push([0.024, Hh - 0.08, 0.024, bx, Hh / 2, 0, 0x5a626e]);
          return leafOf(l);
        },
      });
    } else {
      L.box(doorR + 0.36, f - 0.07, 0.95, 0.14, 0.22, 0.08, 0x2a2d33);
      L.solid(d0, f - 0.06, d1, f + 0.06, 0, H);
    }
  }
  function courtRoom(kind, L, W, D, Q) {
    const P = L.P;
    if (kind === "chambers") {
      finish(P, L.a(-D / 2, 0), L.v(-D / 2, 0), L.a(D / 2, W), L.v(D / 2, W), "wood", 0xffffff, { mod: 3.6, color: 0xffe2b0, i: 0.55 });
      L.furn("bossDesk", 0, W - 1.7, 0, -1, {});
      L.furn("armchair", -0.7, W - 3.4, 0, 1, { tone: "exec" }); L.furn("armchair", 0.7, W - 3.4, 0, 1, { tone: "exec" });
      bookcase(L.at(-D / 2 + 0.01, W / 2 + 0.3, 1, 0), min(W - 1.6, 3.0), 3);
      const R = L.at(D / 2 - 0.4, 0.5, 0, 1);                                                                  // the robe on its stand
      R.cyl(0, 0, 0, 0.44, 0.04, C.walnut, { seg: 8 }); R.cyl(0, 0, 0.04, 0.04, 1.7, C.walnut, { seg: 8 });
      for (let i = 0; i < 4; i++) R.rot(0, 0, 1.62, 0.3, 0.025, 0.025, i * PI / 4, C.walnut);
      R.box(0.02, 0.1, 0.5, 0.5, 1.1, 0.1, 0x16161a); R.box(0.02, 0.1, 1.56, 0.36, 0.08, 0.14, 0x16161a);
    } else if (kind === "holding") {
      finish(P, L.a(-D / 2, 0), L.v(-D / 2, 0), L.a(D / 2, W), L.v(D / 2, W), "concrete", 0xc8c8c2, { mod: 4, i: 0.5 });
      // the cell is the far two thirds of the room, behind bars; the officer's chair on this side of them
      const bf = min(1.7, W * 0.36);
      cellBars(L, -D / 2, D / 2, bf, 0);
      // painted steel over the court's panelling on the prisoner's side of them, and bars before the window
      for (const e of [-1, 1]) L.box(e * (D / 2 - 0.035), (bf + W) / 2 + 0.03, 0, 0.07, 1.3, W - bf - 0.08, 0x8b9690);
      L.box(0, W - 0.05, 0, D - 0.02, 0.96, 0.1, 0x8b9690);
      for (const y of [1.0, 1.72, 2.46]) L.box(0, W - 0.07, y, D - 0.1, 0.05, 0.025, 0x4a525e);
      for (let i = 0, n = max(4, Math.round(D / (CBZ.deviceClass === "phone" ? 0.28 : 0.14))); i <= n; i++) L.cyl(-D / 2 + 0.06 + (D - 0.12) * i / n, W - 0.07, 1.0, 0.012, 1.5, 0x5a626e, { seg: 5 });
      L.box(0, W - 0.24, 0.42, min(D - 0.3, 2.4), 0.06, 0.44, 0x5a5e66);                                       // the bench on the far wall
      for (const e of [-0.9, 0, 0.9]) L.box(e, W - 0.24, 0, 0.06, 0.42, 0.4, 0x3a3e46);
      L.seat(0, W - 0.3, 0, -1, "bench", 0.48);
      const Tt = L.at(-D / 2 + 0.01, W - 1.5, 1, 0);                                                           // the steel toilet and basin
      Tt.box(0, 0.12, 0, 0.46, 1.0, 0.24, 0xb4b9be); Tt.cyl(0, 0.1, 1.0, 0.24, 0.06, 0x8f959b, { seg: 12 });
      Tt.cyl(0, 0.44, 0, 0.3, 0.4, 0xb4b9be, { seg: 12 }); Tt.cyl(0, 0.44, 0.4, 0.38, 0.05, 0xc4c9ce, { seg: 14 });
      L.furn("chair", D / 2 - 0.5, 0.6, -1, 0, {});
    }
  }
  // a bookcase of bound volumes (back at f = 0): the carcass, its shelves, the books in runs of one binding
  /* A SHELF OF BOOKS from r0 to r1, its boards' top at y, the spines' line at depth f: every volume its own width, height and
     cloth, the odd one leaning into a gap, a set of one binding now and then. `fine` false: no gilt, thicker volumes. */
  const CLOTHS = [0x6b1f24, 0x1f3a2a, 0x1b2a44, 0x4a2e22, 0x8a6a2a, 0x2a2d33, 0xa89a7c, 0x7a3a2a, 0x3a5a6a, 0x5a5a3a, 0xc8bea4, 0x40284a];
  function volumes(L, r0, r1, y, f, clear, rnd, fine, law) {
    const few = CBZ.deviceClass === "phone", N = law ? 5 : CLOTHS.length, P = L.P, row = [], PB = CBZ.fitoutRooms && CBZ.fitoutRooms.printedBooks, mid = (r0 + r1) / 2;
    // (a phone's, and the boards out of the eye's level, are printed: city/fitout_rooms.js)
    if (PB && L.sheet && (few || y < 0.6 || y > 1.6) && PB(r1 - r0, y, clear, Math.floor(rnd() * 97), function (x, ym, w, h, uv) { L.sheet(mid + x, f, ym, w, h, "spines", uv); })) return;
    // (only the faces somebody can see: the spine, the top below eye height, a side where the next one is shorter)
    const side = function (r, g) { const x = P.X(L.a(r, g), L.v(r, g)) - P.X(L.a(0, 0), L.v(0, 0)), z = P.Z(L.a(r, g), L.v(r, g)) - P.Z(L.a(0, 0), L.v(0, 0)); return Math.abs(x) > 0.5 ? (x > 0 ? 1 : 2) : z > 0 ? 16 : 32; };
    const FR = side(0, 1), RT = side(1, 0), LT = side(-1, 0), TOP = y < 1.5 ? 4 : 0;
    let u = r0, set = 0, col = 0, w = 0, hh = 0;
    while (u < r1 - 0.03) {
      if (set-- <= 0) { set = rnd() < (law ? 0.8 : 0.22) ? 3 + (rnd() * 6 | 0) : 0; col = CLOTHS[rnd() * N | 0]; w = (few ? 0.06 : fine ? 0.022 : 0.04) + rnd() * (few ? 0.05 : law ? 0.03 : 0.034); hh = min(clear - 0.02, (law ? 0.24 : 0.19) + rnd() * 0.09); }
      if (u + w > r1) break;
      if (!few && rnd() < 0.035 && u + w + 0.09 < r1) {                                                       // one leaning on the last
        const a = 0.2, c = u + 0.02 + (w * Math.cos(a) + hh * Math.sin(a)) / 2; L.beam(c + hh * Math.sin(a) / 2, f - 0.085, y + 0.006, c - hh * Math.sin(a) / 2, f - 0.085, y + hh * Math.cos(a), w, 0.16, col);
        u += w + hh * Math.sin(a) + 0.02; set = 0; row.push(null); continue; }
      row.push([u + w / 2, w, hh, col, 0.15 + ((hh * 100 | 0) % 3) * 0.015]);
      u += w; if (rnd() < (law ? 0.02 : 0.05)) { u += 0.05 + rnd() * 0.12; set = 0; row.push(null); }
    }
    for (let i = 0; i < row.length; i++) {
      const q = row[i]; if (!q) continue; const a = row[i - 1], b = row[i + 1];
      L.box(q[0], f - q[4] / 2, y, q[1] - 0.002, q[2], q[4], q[3], { faces: FR | TOP | (!a || a[2] < q[2] - 0.004 ? LT : 0) | (!b || b[2] < q[2] - 0.004 ? RT : 0) });
      if (fine && !few && q[1] > 0.026) for (const k of law ? [0.16, 0.72, 0.86] : [0.74]) L.box(q[0], f + 0.0012, y + q[2] * k, q[1] - 0.006, law ? 0.006 : q[2] * 0.09, 0.002, law ? C.brass : 0xe2d6b4, { faces: FR });
    }
  }
  function bookcase(L, len, seed) {
    L = backed(L);
    const Hh = 2.1, D = 0.34;
    L.box(0, D / 2, 0, len, 0.1, D, C.walnut); L.box(0, D / 2, Hh - 0.06, len + 0.06, 0.06, D + 0.04, C.walnut);
    for (const sr of [-1, 1]) L.box(sr * (len / 2 - 0.02), D / 2, 0.1, 0.04, Hh - 0.16, D, C.walnut);
    L.box(0, 0.01, 0.1, len - 0.08, Hh - 0.16, 0.02, 0x4a3324);
    let sd = (seed * 7919) >>> 0;
    const rnd = function () { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let i = 0; i < 5; i++) { const y0 = 0.1 + i * 0.39; if (i) L.box(0, D / 2, y0 - 0.03, len - 0.08, 0.03, D - 0.02, C.walnut); volumes(L, -len / 2 + 0.045, len / 2 - 0.045, y0, D - 0.06, 0.35, rnd, true, true); }
    L.solid(-len / 2, 0, len / 2, D, 0, Hh);
  }
  /* A COUNTER WALL: a partition along a with windows in it. Under each window
     the counter runs through the wall (the public's ledge this side, the
     clerk's worktop the other); over it a glazed screen with a speaking
     grille and a gap to pass papers under; the wall closes over the top.
     pub: -1 if the public is on the door side (lower v), +1 if deeper. */
  function counterWall(P, v, a0, a1, wins, o) {
    o = o || {};
    const pub = o.pub || -1, top = 1.06, gh = 2.14;
    // (a staff door at the low end keeps its casing: that length is its own run of wall)
    let from = a0;
    if (o.doors && o.doors.length) {
      let hi = a0; for (const d of o.doors) hi = max(hi, d.c + d.w / 2 + 0.08);
      P.wallA(v, a0, hi, o.doors, { tint: o.tint }); from = hi;
    }
    P.wallA(v, from, a1, wins.map(function (w) { return { c: w.c, w: w.w, h: gh }; }), { tint: o.tint, noCasing: true });
    for (const w of wins) {
      const L = P.at(w.c, v, 0, pub);                                                                          // front = the public side
      L.box(0, 0, 0, w.w, 0.1, 0.5, 0x2a2c30); L.box(0, 0.0, 0.1, w.w, top - 0.1, 0.56, o.body || 0xd9d4c8);   // the counter through the wall
      L.box(0, 0.255, 0.62, w.w, 0.05, 0.012, o.band || C.brass);
      L.box(0, 0.06, top, w.w + 0.06, 0.04, 0.86, o.top || C.oak);                                             // its top: ledge and worktop in one
      L.box(0, 0, top + 0.16, w.w - 0.04, gh - top - 0.2, 0.014, 0xcfe4ec, { glass: true });                   // the screen
      for (const e of [-1, 1]) L.box(e * (w.w / 2 - 0.02), 0, top + 0.04, 0.04, gh - top - 0.04, 0.07, C.steel);
      L.box(0, 0, gh - 0.04, w.w, 0.04, 0.07, C.steel); L.box(0, 0, top + 0.14, w.w - 0.04, 0.025, 0.05, C.steel);
      L.hcylF(0, 0, top + 0.62, 0.02, 0.17, 0x8a9098, { seg: 12 }); L.hcylF(0, 0.012, top + 0.62, 0.012, 0.11, 0x2a2d33, { seg: 12 });    // the speaking grille
      L.box(0, 0.12, top + 0.04, 0.34, 0.012, 0.24, C.steel);                                                  // the tray
      if (w.shut) { L.box(0, -0.02, top + 0.16, w.w - 0.06, gh - top - 0.22, 0.01, 0xe6e2d6); for (let i = 0; i < 8; i++) L.box(0, -0.026, top + 0.2 + i * 0.1, w.w - 0.06, 0.012, 0.004, 0xc9c4b6); L.box(0, 0.2, top + 0.04, 0.26, 0.16, 0.02, 0x2a2d31); L.box(0, 0.211, top + 0.09, 0.2, 0.05, 0.002, C.red); }
      else {                                                                                                   // the clerk's side: a screen, a keyboard, a stamp rack
        L.box(-0.3, -0.26, top + 0.04, 0.18, 0.015, 0.14, C.dark); L.box(-0.3, -0.26, top + 0.055, 0.03, 0.1, 0.03, C.dark);
        L.box(-0.3, -0.27, top + 0.13, 0.44, 0.28, 0.03, C.dark); L.box(-0.3, -0.288, top + 0.145, 0.4, 0.24, 0.004, C.screen, { glow: true, screen: "till" });
        L.box(0.25, -0.24, top + 0.04, 0.36, 0.016, 0.13, 0x2a2d31); L.box(0.6, -0.2, top + 0.04, 0.16, 0.08, 0.1, 0x55606e);
      }
      L.solid(-w.w / 2, -0.38, w.w / 2, 0.48, 0, top + 0.02);
    }
  }
  function courthouse(P, Q) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, V1 = Q.V1, w0 = F.wt, cR = Q.colR, cA = Q.corA0, CT = Q.counter;
    const WT = { tint: 0xe6dfd0 }, STONE = 0xf0ece4;
    // ---- THE LOBBY: screening, the clerk's window, benches, the directory
    const k0 = cR + 0.5;
    finish(P, -Ti, w0, k0 - T / 2, V1 - T / 2, "terrazzo", STONE, { mod: 3.4 });
    finish(P, k0 - T / 2, w0, Ti, Q.clerkV - T / 2, "terrazzo", STONE, { mod: 3.4 });
    P.box(F.doorA, w0 + 0.9, 0.002, 2.2, 0.012, 1.4, 0x2b2d31);
    screening(P.at(F.doorA, 3.0, 0, 1), -3.3);                    // the belt on the far side from the clerk's window
    // the clerk's office on the stair side: its window on the lobby, a door round the end
    P.wallA(V1, cR, Ti, null, WT);
    counterWall(P, Q.clerkV, k0, Ti, [{ c: CT.a, w: CT.len }], { tint: WT.tint, pub: -1, top: C.oak, body: 0x7a5a3c });
    P.wallV(k0, Q.clerkV, V1, [{ c: (Q.clerkV + V1) / 2 + 0.1, w: 0.9, leaf: { hinge: 1, side: 1, color: C.oak } }], WT);
    finish(P, k0 + T / 2, Q.clerkV + T / 2, Ti, V1 - T / 2, "vinyl", 0xdcd6c8, { mod: 4 });
    fileCab(P.at(Ti - 0.02, V1 - 0.8, -1, 0), 0); shelving(P.at(Ti - 1.2, V1 - T / 2 - 0.01, 0, -1), 1.8, "file", 4);
    P.furn("taskChair", CT.a + 0.9, Q.clerkV + 1.3, 0, -1, {});
    // benches along the front on the other side, the directory board on the courtroom wall
    P.furn("bench", -Ti + 2.0, w0 + 0.5, 0, 1, { len: 2.4 }); P.furn("bench", -Ti + 0.5, 3.6, 1, 0, { len: 2.4 });
    { const Dn = P.at(2.2, V1 - T / 2, 0, -1);
      Dn.box(0, 0.025, 1.0, 1.24, 1.3, 0.05, 0x5d4330); Dn.sign(0, 0.052, 2.19, 1.16, 0.18, "directory"); const R = CBZ.fitoutRooms;
      if (R && R.hallPage && R.hallPage()) Dn.sheet(0, 0.052, 1.56, 1.16, 0.98, "hallpage", R.HUV.docket); }
    bin(P, -Ti + 0.4, 5.6);
    // ---- THE CORRIDOR to the stair, the lift and the rooms off it
    const cEnd = (Bi - Q.M.v1 > 2.2) ? Q.M.v1 + 0.9 : Bi;
    finish(P, cA + T / 2, V1 - T / 2, cR, cEnd - (cEnd < Bi ? T / 2 : 0), "terrazzo", STONE, { mod: 4 });
    finish(P, cR, Q.landV, Ti, Q.S.v0, "terrazzo", STONE, { mod: 4 });
    liftLobby(P, Q, cR, "terrazzo", STONE);
    const sideDoor = V1 + 8.4;
    P.wallV(cA, V1, Bi, [{ c: sideDoor, w: 1.0, leaf: { hinge: 1, side: -1, color: C.oak } }], WT);
    if (cEnd < Bi) {                                                                                             // the exhibits store at its end
      P.wallA(cEnd, cA, cR, [{ c: (cA + cR) / 2, w: 0.9, leaf: { hinge: 1, side: 1, color: 0x55606e } }], WT);
      finish(P, cA + T / 2, cEnd + T / 2, cR, Bi, "concrete", 0xc8c8c2, { mod: 4 });
      shelving(P.at(cA + T / 2 + 0.01, (cEnd + Bi) / 2 + 0.2, 1, 0), min(Bi - cEnd - 1.4, 3.4), "file", 31);
    }
    column(P, Q, 1, cR, Ti, V1, Q.landV, ["chambers", "holding", "chambers"], function (k, L, W, D) { courtRoom(k, L, W, D, Q); },
      { tint: WT.tint, leaf: C.oak, pitch: 4.0, alcove: function () {} });
    P.furn("bench", cA + 0.42, V1 + 3.2, 1, 0, { len: 2.0 });
    // ---- THE COURTROOM
    const x0 = Q.x0, x1 = Q.x1, ac = Q.ac, ent = Q.ent;
    P.wallA(V1, -Ti, cA, [{ c: ent, w: 1.8, h: 2.2 }], WT);
    doubleDoors(P, ent, V1, 1.8, 1, C.oak);
    finish(P, x0, V1 + T / 2, x1, Bi, "carpet", 0xffa2a8, { mod: 3.2, color: 0xffe9c8, i: 0.6 });
    // panelling round the room to a dado
    P.box(ac, Bi - 0.02, 0, x1 - x0, 1.1, 0.04, C.mahog); P.box(x0 + 0.02, (V1 + Bi) / 2, 0, 0.04, 1.1, Bi - V1 - 0.2, C.mahog);
    P.box(ac, Bi - 0.03, 1.1, x1 - x0, 0.05, 0.06, C.walnut); P.box(x0 + 0.03, (V1 + Bi) / 2, 1.1, 0.06, 0.05, Bi - V1 - 0.2, C.walnut);
    const deep = Bi - V1, barV = V1 + deep * 0.42, benchV = Bi - 2.3;
    // the gallery: pews either side of the aisle
    const pa0 = x0 + 0.9, pa1 = ent - 0.85, pb0 = ent + 0.85, pb1 = x1 - 0.9;
    for (let i = 0; i < 4; i++) {
      const pv = V1 + 1.9 + i * ((barV - V1 - 2.6) / 3);
      if (pa1 - pa0 > 1.2) pew(P.at((pa0 + pa1) / 2, pv, 0, 1), pa1 - pa0);
      if (pb1 - pb0 > 1.2) pew(P.at((pb0 + pb1) / 2, pv, 0, 1), pb1 - pb0);
    }
    // the bar, with its gate on the aisle
    balustrade(P, x0 + 0.1, ent - 0.6, barV, C.mahog, C.walnut); balustrade(P, ent + 0.6, x1 - 0.1, barV, C.mahog, C.walnut);
    for (const e of [-1, 1]) { P.box(ent + e * 0.57, barV + 0.3, 0.14, 0.035, 0.66, 0.56, C.mahog); P.box(ent + e * 0.57, barV + 0.3, 0.8, 0.05, 0.05, 0.6, C.walnut); }   // the gate, open
    // the well: counsel, the lectern between them, the reporter under the bench
    counselTable(P.at(ac - 2.3, barV + 1.9, 0, 1), 0x3a2a22); counselTable(P.at(ac + 2.3, barV + 1.9, 0, 1), 0x1b2a44);
    { const Lc = P.at(ac, barV + 2.2, 0, 1);
      Lc.box(0, 0, 0, 0.5, 0.06, 0.44, C.walnut); Lc.box(0, 0, 0.06, 0.34, 0.98, 0.3, C.mahog); Lc.beam(0, -0.22, 1.02, 0, 0.22, 1.16, 0.04, 0.6, C.walnut);
      Lc.cyl(0.2, 0.1, 1.16, 0.014, 0.22, 0x1c1d20, { seg: 6 }); Lc.solid(-0.25, -0.22, 0.25, 0.22, 0, 1.1); }
    judgeBench(P.at(ac + 0.6, benchV, 0, -1), 4.4);
    seal(P.at(ac + 0.6, Bi - 0.05, 0, -1), 0, 2.15, 0.9);
    witnessStand(P.at(ac - 3.25, benchV - 0.2, 0, -1));
    { const Rp = P.at(ac + 0.6, benchV - 1.25, 0, -1);                                                          // the court reporter: a small desk, the machine on its tripod
      Rp.box(0, 0, 0.7, 1.3, 0.04, 0.6, C.oak); for (const sr of [-1, 1]) Rp.box(sr * 0.6, 0, 0, 0.05, 0.7, 0.54, C.walnut); Rp.box(0, 0.27, 0.2, 1.2, 0.5, 0.03, C.walnut);
      Rp.box(0.3, 0, 0.74, 0.36, 0.26, 0.03, C.dark); Rp.box(0.3, -0.017, 0.75, 0.32, 0.22, 0.004, C.screen, { glow: true, screen: "doc" });
      Rp.furn("chair", -0.2, -0.7, 0, 1, { tone: "exec" });
      Rp.cyl(-0.75, -0.5, 0, 0.4, 0.03, 0x1c1d20, { seg: 3 }); Rp.cyl(-0.75, -0.5, 0.03, 0.03, 0.62, C.chrome, { seg: 6 }); Rp.box(-0.75, -0.5, 0.65, 0.3, 0.1, 0.22, 0x2a2d31);
      Rp.solid(-0.65, -0.3, 0.65, 0.3, 0, 0.74); }
    // the jury along the far wall, facing the well
    juryBox(P.at(x0 + 2.25, barV + 3.6 > benchV - 2.4 ? benchV - 2.4 : barV + 3.6, 1, 0));
    wallClock(P.at(x0 + 0.01, V1 + 2.5, 1, 0), 0, 2.4);
  }


  /* ---- THE COUNTER HALLS (federal, annex, post office, records) ------------- */
  // the number called: a box hung from the ceiling over the counter, three
  // seven-segment digits lit in it (front = +f)
  function numberBoard(L, num) {
    const H = L.P.H, m = L.P.hand;
    for (const e of [-0.5, 0.5]) L.box(e, 0, H - 0.4, 0.03, 0.4, 0.03, C.grey);
    L.box(0, 0, H - 0.86, 1.3, 0.46, 0.12, 0x16181b); L.box(0, 0.062, H - 0.84, 1.22, 0.42, 0.006, 0x0c0d0f);
    const SEG = { 0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg", 5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg" };
    const str = String(num);
    for (let i = 0; i < str.length; i++) {
      const cx = (i - (str.length - 1) / 2) * 0.3 + 0.2, on = SEG[str[i]] || "", y0 = H - 0.78, w = 0.16, hh = 0.14, t = 0.03;
      const seg = function (r, y, dw, dh) { L.box(m * (cx + r), 0.066, y, dw, dh, 0.004, 0xff5a3c, { glow: true }); };
      if (on.indexOf("a") >= 0) seg(0, y0 + 2 * hh, w, t); if (on.indexOf("g") >= 0) seg(0, y0 + hh, w, t); if (on.indexOf("d") >= 0) seg(0, y0, w, t);
      if (on.indexOf("f") >= 0) seg(-w / 2, y0 + hh + t / 2, t, hh); if (on.indexOf("b") >= 0) seg(w / 2, y0 + hh + t / 2, t, hh);
      if (on.indexOf("e") >= 0) seg(-w / 2, y0 + t / 2, t, hh); if (on.indexOf("c") >= 0) seg(w / 2, y0 + t / 2, t, hh);
    }
    L.box(m * -0.44, 0.066, H - 0.72, 0.1, 0.16, 0.004, 0xe8c23a, { glow: true });      // the lamp that says a window is free
  }
  // the ticket machine by the door: a pedestal, a sloped head with its screen, the slot, the ticket
  function ticketKiosk(L) {
    L.box(0, 0, 0, 0.5, 0.06, 0.4, 0x2a2d31); L.box(0, 0, 0.06, 0.3, 0.95, 0.24, 0xd0d4d8);
    L.box(0, 0.04, 1.01, 0.46, 0.36, 0.28, 0x2f6fb0); L.box(0, 0.183, 1.12, 0.34, 0.2, 0.006, 0x0c1620); L.box(0, 0.187, 1.16, 0.24, 0.1, 0.004, 0x6fc3e8, { glow: true });
    L.box(0, 0.183, 1.05, 0.2, 0.025, 0.01, 0x101214); L.box(0, 0.2, 1.045, 0.12, 0.004, 0.05, C.paper);
    L.cyl(0.16, 0.18, 1.05, 0.05, 0.02, 0x2fa85f, { seg: 10, glow: true });
    L.solid(-0.25, -0.2, 0.25, 0.2, 0, 1.4);
  }
  /* A BANK OF POST OFFICE BOXES (back at f = 0): the carcass on its plinth,
     a grid of brass doors each with its number plate and lock, a row of
     parcel doors under them, a cap. */
  function boxBank(L, len) {
    const Hh = 2.0, D = 0.34;
    L.box(0, D / 2, 0, len, 0.24, D, 0x3a3630); L.box(0, D / 2, 0.24, len, Hh - 0.3, D, 0x5a4a32); L.box(0, D / 2 + 0.02, Hh - 0.06, len + 0.06, 0.06, D + 0.06, 0x3a3630);
    const cols = max(2, Math.round((len - 0.1) / 0.17)), cw = (len - 0.1) / cols;
    for (let c = 0; c < cols; c++) {
      const r = -len / 2 + 0.05 + (c + 0.5) * cw;
      for (let k = 0; k < 2 && c % 2 === 0; k++) {}                                  // (parcel doors are drawn below, one per two columns)
      for (let row = 0; row < 8; row++) {
        const y = 0.72 + row * 0.15;
        L.box(r, D + 0.004, y, cw - 0.02, 0.13, 0.008, (c + row) % 2 ? 0xc0a057 : 0xb4944c);
        L.box(r, D + 0.01, y + 0.08, cw * 0.5, 0.03, 0.004, 0x3a3020);              // the number plate
        L.box(r + cw * 0.22, D + 0.011, y + 0.03, 0.018, 0.018, 0.006, 0x8a7a4a);   // the lock
      }
      if (c % 2 === 0 && c + 1 < cols) {
        L.box(r + cw / 2, D + 0.004, 0.28, 2 * cw - 0.02, 0.4, 0.008, 0xa88a44); L.box(r + cw / 2, D + 0.011, 0.56, cw * 0.7, 0.04, 0.004, 0x3a3020); L.box(r + cw * 1.2, D + 0.012, 0.44, 0.022, 0.05, 0.008, 0x8a7a4a);
      }
    }
    L.solid(-len / 2, 0, len / 2, D, 0, Hh);
  }
  // the passport / licence photograph corner: a backdrop on its stand, the stool, the camera on a post, a soft light
  function photoKit(L, W) {
    const bf = W - 0.35;
    for (const e of [-0.9, 0.9]) { L.cyl(e, bf, 0, 0.4, 0.03, 0x1c1d20, { seg: 3 }); L.cyl(e, bf, 0.03, 0.03, 2.1, C.chrome, { seg: 6 }); }
    L.hcylR(0, bf, 2.12, 1.9, 0.07, C.chrome, { seg: 8 }); L.box(0, bf - 0.03, 0.2, 1.7, 1.9, 0.01, 0xbcd4e8);        // the roll and the sheet off it
    L.cyl(0, bf - 0.75, 0, 0.4, 0.03, C.chrome, { seg: 5 }); L.cyl(0, bf - 0.75, 0.03, 0.04, 0.5, C.chrome, { seg: 8 }); L.cyl(0, bf - 0.75, 0.53, 0.34, 0.06, 0x2a2d31, { seg: 12 });   // the stool
    const cf = bf - 2.3;
    L.box(0, cf, 0, 0.44, 0.04, 0.44, 0x2a2d31); L.cyl(0, cf, 0.04, 0.05, 1.3, 0x55606e, { seg: 8 });
    L.box(0, cf, 1.34, 0.2, 0.14, 0.14, 0x16181b); L.hcylF(0, cf + 0.1, 1.41, 0.08, 0.08, 0x121316, { seg: 12 }); L.hcylF(0, cf + 0.145, 1.41, 0.006, 0.055, 0x2e4a66, { seg: 12, glow: true });
    L.cyl(0.8, cf + 0.3, 0, 0.44, 0.03, 0x1c1d20, { seg: 3 }); L.cyl(0.8, cf + 0.3, 0.03, 0.03, 1.7, C.chrome, { seg: 6 });
    L.box(0.8, cf + 0.36, 1.5, 0.5, 0.5, 0.2, 0x16181b); L.box(0.8, cf + 0.465, 1.52, 0.46, 0.46, 0.006, 0xfdfcf4, { glow: true });
    L.solid(-0.25, cf - 0.22, 0.25, cf + 0.22, 0, 1.5);
  }
  // sorting frames: a carcass of pigeon-holes with letters in them, on a bench (back at f = 0)
  function sortingFrame(L, len) {
    L.box(0, 0.4, 0.82, len, 0.04, 0.8, C.oak); for (const e of [-1, 1]) L.box(e * (len / 2 - 0.04), 0.4, 0, 0.06, 0.82, 0.74, 0x6a6e76);
    L.box(0, 0.16, 0.86, len, 1.1, 0.02, 0x8a7a5e);
    const cols = max(3, Math.round(len / 0.24));
    for (let c = 0; c <= cols; c++) L.box(-len / 2 + c * len / cols, 0.18, 0.86, 0.012, 1.1, 0.32, 0x9c8a66);
    for (let r2 = 0; r2 <= 5; r2++) L.box(0, 0.18, 0.86 + r2 * 0.22, len, 0.012, 0.32, 0x9c8a66);
    for (let c = 0; c < cols; c++) for (let r2 = 0; r2 < 5; r2++) if ((c * 7 + r2 * 3) % 4) L.box(-len / 2 + (c + 0.5) * len / cols, 0.2, 0.872 + r2 * 0.22, len / cols * 0.7, 0.02 + ((c + r2) % 3) * 0.03, 0.24, C.paper);
    L.box(-len / 4, 0.5, 0.86, 0.5, 0.14, 0.34, 0x8fb4d8); L.box(-len / 4, 0.5, 1.0, 0.46, 0.03, 0.3, C.paper);
    L.solid(-len / 2, 0, len / 2, 0.8, 0, 1.0);
  }
  function counterRoom(kind, L, W, D, Q, hall, R) {
    const P = L.P;
    const open = kind === "boxes" || kind === "parcels";
    finish(P, L.a(-D / 2, 0), L.v(-D / 2, 0), L.a(D / 2, W), L.v(D / 2, W), open ? hall.mat : kind === "interview" ? "wood" : "vinyl", open ? hall.tint : kind === "interview" ? 0xffffff : 0xded9cc, { mod: 3.8, i: 0.55 });
    if (kind === "boxes") {
      // on the partitions; never across a window (the far wall is the building's
      // side wall, glazed, and so is the room's end at the front): the far
      // wall takes the desk you open your post at, under the glass
      const fr = R && R.front ? R.side : 0;
      if (fr <= 0) boxBank(L.at(D / 2 - 0.01, W / 2, -1, 0), W - 0.9);
      if (fr >= 0) boxBank(L.at(-D / 2 + 0.01, W / 2, 1, 0), W - 0.9);
      writingDesk(L.at(0, W - 0.34, 0, -1), min(1.8, D - 1.6));
    } else if (kind === "parcels") {
      // parcel lockers on a partition (never across the far wall's windows), a weighing table under the glass
      const frp = R && R.front ? R.side : 0, ps = frp > 0 ? -1 : 1;
      const Lk = L.at(ps * (D / 2 - 0.01), W / 2, -ps, 0), len = W - 0.9, cols = max(2, Math.round(len / 0.5));
      Lk.box(0, 0.28, 0, len, 2.0, 0.56, 0xcfd4d8);
      for (let c = 0; c < cols; c++) for (let r2 = 0; r2 < 4; r2++) {
        const r = -len / 2 + (c + 0.5) * len / cols, y = 0.1 + r2 * 0.47;
        Lk.box(r, 0.562, y, len / cols - 0.03, 0.44, 0.008, (c + r2) % 3 ? 0xe9c23a : 0xd9b23a); Lk.box(r + len / cols * 0.3, 0.57, y + 0.2, 0.02, 0.06, 0.012, 0x2a2d31);
      }
      Lk.box(0, 0.566, 1.1, 0.34, 0.26, 0.012, 0x16181b); Lk.box(0, 0.573, 1.14, 0.28, 0.16, 0.004, 0x6fc3e8, { glow: true }); Lk.solid(-len / 2, 0, len / 2, 0.58, 0, 2.0);
      const Tb = L.at(-ps * 0.3, W - 0.01, 0, -1);
      Tb.box(0, 0.36, 0.86, 1.6, 0.04, 0.7, C.oak); for (const e of [-0.72, 0.72]) Tb.box(e, 0.36, 0, 0.05, 0.86, 0.64, 0x6a6e76);
      Tb.box(-0.3, 0.36, 0.9, 0.42, 0.06, 0.42, 0x2a2d31); Tb.box(-0.3, 0.36, 0.96, 0.38, 0.012, 0.38, C.steel); Tb.box(-0.3, 0.12, 0.96, 0.2, 0.16, 0.05, 0x2a2d31); Tb.box(-0.3, 0.147, 1.0, 0.16, 0.08, 0.004, C.green, { glow: true });
      for (let i = 0; i < 3; i++) Tb.box(0.45, 0.36, 0.9 + i * 0.03, 0.4, 0.03, 0.3, i % 2 ? 0xb58a5a : 0xa57a4c);
      Tb.solid(-0.8, 0, 0.8, 0.72, 0, 0.9);
    } else if (kind === "photo") {
      photoKit(L, W);
      L.furn("chair", -D / 2 + 0.5, 0.6, 1, 0, {}); L.furn("chair", -D / 2 + 0.5, 1.2, 1, 0, {});
    } else if (kind === "testing") {
      // four test stations along the far wall: a desk run, a screen each, dividers, stools; the eye chart by the door
      const n = max(2, Math.min(4, Math.floor((D - 0.4) / 0.95))), len = n * 0.95, Tn = L.at(0, W - 0.01, 0, -1);
      Tn.box(0, 0.3, 0.72, len, 0.04, 0.6, C.lam); Tn.box(0, 0.05, 0, len, 0.72, 0.03, 0x8a9098);
      for (let i = 0; i <= n; i++) Tn.box(-len / 2 + i * 0.95, 0.32, 0, 0.03, 1.3, 0.64, 0x8a9098);
      for (let i = 0; i < n; i++) {
        const r = -len / 2 + (i + 0.5) * 0.95;
        Tn.box(r, 0.16, 0.76, 0.5, 0.34, 0.04, C.dark); Tn.box(r, 0.183, 0.775, 0.46, 0.3, 0.004, C.screen, { glow: true, screen: CBZ.screens && ["desk", "mail", "login", "doc"][i % 4] }); Tn.box(r, 0.42, 0.76, 0.3, 0.016, 0.12, 0x2a2d31);
        Tn.cyl(r, 0.95, 0, 0.36, 0.03, C.chrome, { seg: 5 }); Tn.cyl(r, 0.95, 0.03, 0.04, 0.44, C.chrome, { seg: 8 }); Tn.cyl(r, 0.95, 0.47, 0.34, 0.06, 0x2a2d31, { seg: 12 });
      }
      Tn.solid(-len / 2, 0, len / 2, 0.62, 0, 1.3);
      const Ec = L.at(D / 2 - 0.01, 1.3, -1, 0);
      Ec.box(0, 0.015, 1.1, 0.5, 0.9, 0.03, C.white);
      for (let i = 0; i < 7; i++) { const nn = 1 + i, sz = 0.11 - i * 0.012; for (let k = 0; k < nn; k++) Ec.box((k - (nn - 1) / 2) * (0.4 / max(nn, 3)), 0.032, 1.88 - i * 0.115, sz * 0.6, sz, 0.004, 0x16181b); }
    } else if (kind === "interview") {
      L.furn("table", 0, W / 2 + 0.2, 1, 0, { len: 1.8, deep: 0.9, seats: 4 });
      fileCab(L.at(D / 2 - 0.01, W - 0.8, -1, 0), 0);
    } else if (kind === "records") {
      shelving(L.at(-D / 2 + 0.01, W / 2 + 0.2, 1, 0), min(W - 1.4, 3.2), "file", 11); shelving(L.at(D / 2 - 0.01, W / 2 + 0.2, -1, 0), min(W - 1.4, 3.2), "file", 17);
    } else {                                                                                                     // an office
      L.furn("desk", 0.2, W - 1.5, 0, -1, { len: 1.5, deep: 0.75 });
      L.furn("chair", -0.4, W - 2.9, 0, 1, {}); L.furn("chair", 0.6, W - 2.9, 0, 1, {});
      fileCab(L.at(-D / 2 + 0.01, W - 0.6, 1, 0), 0); fileCab(L.at(-D / 2 + 0.01, W - 0.6, 1, 0), -0.5);
      L.furn("planter", D / 2 - 0.45, 0.5, 0, 1, { kind: "tree", s: 0.85 });
    }
  }
  const HALL = {
    federal:    { mat: "terrazzo", tint: 0xe8e8ea, wall: 0xe4e2dc, band: 0x1b2a44, top: 0x3a3e46, body: 0xcfd2d6, seat: 0x33415a, L: ["interview", "office"], num: 0 },
    cityannex:  { mat: "terrazzo", tint: 0xf0ece4, wall: 0xe9e4da, band: C.brass, top: C.oak, body: 0xd9d4c8, seat: 0x5a4a3a, L: ["interview", "office"], num: 0 },
    postoffice: { mat: "vinyl", tint: 0xe6ebf0, wall: 0xe6e2d6, band: 0x2f5fa8, top: C.oak, body: 0xd8d2c0, seat: 0x2f5fa8, L: ["boxes", "parcels"], num: 47 },
    dmv:        { mat: "vinyl", tint: 0xe2e6dc, wall: 0xe0e2d8, band: 0x5f8f6f, top: 0xcfc8b4, body: 0xd4d6cc, seat: 0x5f7f6f, L: ["photo", "testing"], num: 214 },
  };
  function counterHall(P, Q, kind) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, VC = Q.VC, w0 = F.wt, cR = Q.colR, cA = Q.corA0, cL = Q.colL, CT = Q.counter;
    const Hh = HALL[kind] || HALL.cityannex, WT = { tint: Hh.wall };
    const fed = kind === "federal" || kind === "cityannex";
    // ---- THE PUBLIC HALL
    finish(P, cL, w0, cR, VC - T / 2, Hh.mat, Hh.tint, { mod: 3.2 });
    P.box(F.doorA, w0 + 0.9, 0.002, 2.2, 0.012, 1.4, 0x2b2d31);
    column(P, Q, -1, cL, -Ti, w0, VC, Hh.L, function (k, L, W, D, R) { counterRoom(k, L, W, D, Q, Hh, R); },
      { tint: Hh.wall, pitch: 5.6, doorW: { boxes: 3.2, parcels: 2.2 }, open: { boxes: 1, parcels: 1 }, alcove: function () {} });
    column(P, Q, 1, cR, Ti, w0, Q.landV, ["office", "office", "records"], function (k, L, W, D, R) { counterRoom(k, L, W, D, Q, Hh, R); },
      { tint: Hh.wall, pitch: 5.6, alcove: function () {} });
    liftLobby(P, Q, Q.liftSide > 0 ? cR : cL, Hh.mat, Hh.tint);
    finish(P, cR, Q.landV, Ti, Q.S.v0, Hh.mat, Hh.tint, { mod: 4 });
    // the counter wall: three windows (the clerk at the middle one), the staff door at its end
    const run = Q.ctr1 - Q.ctr0, sp = run / 3;
    counterWall(P, VC, cL, cA, [{ c: CT.a - sp, w: 2.0 }, { c: CT.a, w: 2.0 }, { c: CT.a + sp, w: 2.0, shut: true }],
      { tint: Hh.wall, pub: -1, band: Hh.band, top: Hh.top, body: Hh.body, doors: [{ c: cL + 0.6, w: 0.9, leaf: { hinge: -1, side: 1, color: 0x8a8f96 } }] });
    if (P.B.person) P.B.person({ x: F.X(CT.a - sp, VC + 1.15), z: F.Z(CT.a - sp, VC + 1.15), face: P.yaw(0, -1), job: "clerk" });
    // the queue: a belted lane up to the windows
    const q0 = CT.a - 1.1, q1 = CT.a + 1.1, qv = VC - 1.5;
    queueLine(P, [[q0, qv - 5.2], [q0, qv - 3.5], [q0, qv - 1.8], [q0, qv], [q1, qv - 5.2, 1], [q1, qv - 3.5], [q1, qv - 1.8], [q1, qv]], Hh.band);
    if (Hh.num) numberBoard(P.at(CT.a, VC - 0.6, 0, -1), Hh.num);
    wallClock(P.at(CT.a + sp, VC - T / 2, 0, -1), 0.0, 2.45);
    // seating either side of the lane, a writing desk, bins, a plant
    const sl = (cL + q0) / 2 - 0.1, sr2 = (q1 + cR) / 2 - 0.2;
    seatRow(P.at(sl, VC - 4.6, 0, 1), 4, Hh.seat); seatRow(P.at(sl, VC - 6.0, 0, 1), 4, Hh.seat);
    seatRow(P.at(sr2, VC - 2.6, 0, 1), 4, Hh.seat); seatRow(P.at(sr2, VC - 3.9, 0, 1), 4, Hh.seat);
    writingDesk(P.at(sr2, VC - 6.0, 0, 1), 1.8);
    bin(P, cL + 0.4, VC - 0.6); bin(P, cR - 0.4, VC - 0.6);
    P.furn("planter", cL + 0.5, w0 + 0.6, 0, 1, { kind: "tree", s: 0.9 });
    if (kind === "dmv") ticketKiosk(P.at(F.doorA + 1.9, 2.4, 0, -1));
    if (kind === "postoffice") {                                                                                  // the posting boxes in the hall, and stamps
      const Pb = P.at(cR - 2.9, w0 + 0.4, 0, 1);
      for (let i = 0; i < 2; i++) { Pb.box(i * 0.8, 0, 0, 0.6, 1.2, 0.5, i ? 0xb3342e : 0x2f5fa8); Pb.box(i * 0.8, 0.02, 1.2, 0.64, 0.1, 0.56, i ? 0x8a2620 : 0x24477f); Pb.box(i * 0.8, 0.252, 0.95, 0.4, 0.035, 0.01, 0x101214); Pb.box(i * 0.8, 0.255, 0.6, 0.3, 0.2, 0.006, C.paper); }
      Pb.solid(-0.3, -0.25, 1.1, 0.27, 0, 1.3);
    }
    if (fed) {                                                                                                    // screened at the door, the flags, the seal over the windows
      screening(P.at(F.doorA, 3.0, 0, 1), -F.s * 3.3);
      seal(P.at(CT.a, VC - T / 2, 0, -1), 0, 2.48, 0.56);
    }
    // ---- THE CORRIDOR to the stair
    const cEnd = (Bi - Q.M.v1 > 2.2) ? Q.M.v1 + 0.9 : Bi;
    finish(P, cA + T / 2, VC - T / 2, cR, cEnd - (cEnd < Bi ? T / 2 : 0), Hh.mat, Hh.tint, { mod: 4 });
    P.wallV(cA, VC, Bi, [{ c: VC + 2.6, w: 0.9, leaf: { hinge: 1, side: -1, color: 0x8a8f96 } }], WT);
    if (cEnd < Bi) {
      P.wallA(cEnd, cA, cR, [{ c: (cA + cR) / 2, w: 0.9, leaf: { hinge: 1, side: 1, color: 0x55606e } }], WT);
      finish(P, cA + T / 2, cEnd + T / 2, cR, Bi, "concrete", 0xc8c8c2, { mod: 4 });
      shelving(P.at(cA + T / 2 + 0.01, (cEnd + Bi) / 2 + 0.2, 1, 0), min(Bi - cEnd - 1.4, 3.4), "file", 41);
    }
    // ---- THE BACK OFFICE behind the counter
    finish(P, -Ti, VC + T / 2, cA - T / 2, Bi, "vinyl", 0xd9d6cc, { mod: 3.4, i: 0.55 });
    const bo = (-Ti + cA) / 2;
    // (TALL THINGS STAND CLEAR OF THE WINDOWS. The back wall and the side wall
    //  of this room are outside walls, glazed in 2 m bays 0.8 m apart: the
    //  sorting frames and the shelving stood across them. The frames are now
    //  an island, back to back, an aisle off the back wall; the shelving
    //  stands end-on to the side wall; the filing cabinets are on the
    //  corridor's wall.)
    if (kind === "postoffice") {
      sortingFrame(P.at(bo + 0.3, Bi - 2.6, 0, -1), 3.2); sortingFrame(P.at(bo + 0.3, Bi - 2.6, 0, 1), 3.2);
      shelving(P.at(-Ti + 2.3, (VC + Bi) / 2 + 0.2, 0, -1), 4.2, "mail", 3);
      for (let i = 0; i < 2; i++) {                                                                               // mail trolleys: a canvas hamper on a wheeled frame
        const M = P.at(bo - 2.5 + i * 3.2, VC + 4.6, 0, 1);
        for (const sr of [-1, 1]) for (const sf of [-1, 1]) castor(M, sr * 0.36, sf * 0.26, 0.09);
        M.box(0, 0, 0.12, 0.84, 0.06, 0.62, 0x6a6e76); M.box(0, 0, 0.18, 0.8, 0.6, 0.58, 0x9aa68a); M.box(0, 0, 0.76, 0.84, 0.04, 0.62, 0x6a6e76);
        for (let k = 0; k < 4; k++) M.box(-0.24 + k * 0.16, 0.02, 0.72, 0.13, 0.1 + (k % 2) * 0.05, 0.4, k % 2 ? C.carton : C.paper);
        M.solid(-0.42, -0.31, 0.42, 0.31, 0, 0.8);
      }
      { const S2 = P.at(-Ti + 0.4, Bi - 0.42, 0, -1);                                                             // the office safe in the far corner
        S2.box(0, 0, 0.06, 0.7, 1.1, 0.66, 0x2a3038); S2.box(0, 0, 0, 0.74, 0.06, 0.7, 0x14161a); S2.box(0, 0.335, 0.14, 0.58, 0.94, 0.012, 0x343c46);
        S2.hcylF(0.08, 0.35, 0.72, 0.03, 0.14, 0xb0b6c0, { seg: 14 }); S2.box(-0.16, 0.35, 0.56, 0.03, 0.16, 0.03, 0xb0b6c0); S2.solid(-0.37, -0.35, 0.37, 0.35, 0, 1.16); }
    } else {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { P.furn("desk", bo - 2.4 + i * 4.4, VC + 3.4 + j * 3.4, 0, -1, { len: 1.5, deep: 0.75 }); }
      shelving(P.at(-Ti + 2.3, (VC + Bi) / 2 + 0.6, 0, -1), 4.2, "file", 13);
      for (let i = 0; i < 5; i++) fileCab(P.at(cA - T / 2 - 0.01, VC + 4.4, -1, 0), i * 0.5);
    }
    for (const e of [-1, 0]) P.furn("taskChair", CT.a + e * sp + 0.2, VC + 1.9, 0, -1, {});
  }

  /* ==========================================================================
     THE FIT-OUT PLANNERS
     ========================================================================== */
  function build(B) {
    const info = B.info || {}, Q = planOf(B.b, info.kind);
    if (!Q) return;
    const P = Pl(B, Q.F), LK = CBZ.fitoutRooms && CBZ.fitoutRooms.civic(info.kind);
    if (LK) { P.kind = info.kind; B.leafCol = LK.wall.casing; }
    if (Q.type === "extra") EXTRA[info.kind].build(P, Q, B);
    else if (Q.type === "hospital") hospitalGround(P, Q);
    else if (Q.type === "court") courthouse(P, Q);
    else counterHall(P, Q, info.kind);
    if (LK) CBZ.fitoutRooms.civicWalls(B, info.kind);
  }
  function buildWard(B) {
    const Q = planOf(B.b, "hospital");
    if (!Q) return;
    const P = Pl(B, Q.F), LK = CBZ.fitoutRooms && CBZ.fitoutRooms.civic("hospital");
    if (LK) { P.kind = "hospital"; B.leafCol = LK.wall.casing; }
    hospitalWard(P, Q); if (LK) CBZ.fitoutRooms.civicWalls(B, "hospital");
  }
  function buildUpper(B) {
    const info = B.info || {}, U = UPPER[info.kind], Q = U ? (planOf(B.b, info.kind) || upperShell(B.b, info.kind)) : null;
    if (!Q || !U) return;
    const P = Pl(B, Q.F), LK = CBZ.fitoutRooms && CBZ.fitoutRooms.civic(info.kind);
    if (LK) { P.kind = info.kind; B.leafCol = LK.wall.casing; }
    U.build(P, Q, B); if (LK) CBZ.fitoutRooms.civicWalls(B, info.kind);
  }
  if (CBZ.fitoutPlan) { CBZ.fitoutPlan("civicroom", build); CBZ.fitoutPlan("civicward", buildWard); CBZ.fitoutPlan("civicupper", buildUpper); }
  CBZ.civicRooms = {
    plan: planOf, kinds: Object.keys(TYPE), extra: EXTRA, upper: UPPER,
    shell: function (b, kind) { return planOf(b, kind) || upperShell(b, kind); },
    shellOf: shellOf,
    // the drawing kit and the props, for the files that add plans
    kit: {
      standFlags: standFlags,
      T: T, C: C, frame: frame, Pl: Pl, finish: finish, shade: shade, column: column, spans: spans, liftLobby: liftLobby,
      backed: backed, castor: castor, casework: casework, shelving: shelving, fileCab: fileCab, serviceDesk: serviceDesk, seatRow: seatRow,
      queuePost: queuePost, queueLine: queueLine, screening: screening, wallClock: wallClock, writingDesk: writingDesk, bin: bin,
      doubleDoors: doubleDoors, pew: pew, wheelchair: wheelchair, balustrade: balustrade, highChair: highChair, judgeBench: judgeBench, seal: seal,
      juryBox: juryBox, witnessStand: witnessStand, counselTable: counselTable, bookcase: bookcase, volumes: volumes, counterWall: counterWall,
      numberBoard: numberBoard, ticketKiosk: ticketKiosk, sortingFrame: sortingFrame, locker: locker, curtain: curtain, cellBars: cellBars, leafOf: leafOf,
    },
  };
})();
