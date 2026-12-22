/* ============================================================
   city/res_plan.js: THE FLOOR PLAN OF A BLOCK OF FLATS (CBZ.resPlan).

   One answer to "where is the hall, the lift, the stair door and every flat
   on this storey", worked out from the shell alone. Three readers:
     interior_programs.js  raises the walls and the front doors
     elevators.js          puts the lift where the hall ends (CBZ.resLiftWant)
     fitout_plans.js       finishes the halls, the lobby and the rooms

   What it replaced: one straight corridor down the long axis with a flat
   stamped in every bay whose door happened to be clear. The stair core and
   the lift were wherever the shell put them, so both stood inside
   somebody's flat, the bays over the street door were left as a bare hole
   on every storey, and the ground floor's way in was an empty box.

   The plan (dep = metres in from the front wall, lat = metres along it):
     a HALL from the street door straight to the back of the building
     a LOBBY inside the door on the ground floor, a room either side of it
       (the laundry, the manager's office)
     the LIFT at the far end of the hall, a landing in front of it
     a CROSS HALL from that landing to the stair door
     FLATS both sides of the hall, each with windows on an outside wall

   Pure geometry: no rng, no scene. Local = building-local metres.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const PW = 0.16;        // partition thickness (interior_programs.js PWT)
  const SPINE = 0.85;     // half the hall's clear width
  const ARM = 1.9;        // depth of the cross hall in front of the stair door
  const BAY_MIN = 3.0;    // a flat is never narrower than this
  const LOBBY_D = 5.4;    // the ground-floor lobby, in from the door
  const LOBBY_HW = 3.3;   // ...and half its width
  // HARNESS TRAP: the lift's cab room is elevators.js's (CAB_STD / CAB_CMP).
  // Its half width comes with the pick; this is the fallback, and the 0.35
  // added to the door plane below is the depth of its frame cheeks.
  const CAB_HALF = 1.45;

  function sideOfDoor(dn) {
    if (Math.abs(dn.nx) > 0.5) return dn.nx > 0 ? 2 : 3;
    return dn.nz > 0 ? 0 : 1;
  }
  const OPP = [1, 0, 3, 2];

  /* the door frame of a shell: dep 0 is the inside face of the front wall,
     lat 0 the middle of it (the same frame the stair core is planned in) */
  function frameOf(b) {
    if (!b || b.w == null || b.d == null) return null;
    const wt = b.wt != null ? b.wt : 0.4;
    const x0 = -b.w / 2 + wt, x1 = b.w / 2 - wt, z0 = -b.d / 2 + wt, z1 = b.d / 2 - wt;
    const dn = b.localDoor || { x: 0, z: -b.d / 2, nx: 0, nz: 1 };
    let nx = dn.nx || 0, nz = dn.nz || 0;
    if (Math.abs(nx) >= Math.abs(nz)) { nx = nx >= 0 ? 1 : -1; nz = 0; } else { nz = nz >= 0 ? 1 : -1; nx = 0; }
    const along = nx !== 0;                       // the depth axis is world x
    const tx = -nz, tz = nx;
    const base = along ? { x: nx > 0 ? x0 : x1, z: (z0 + z1) / 2 } : { x: (x0 + x1) / 2, z: nz > 0 ? z0 : z1 };
    const D = along ? x1 - x0 : z1 - z0, W = along ? z1 - z0 : x1 - x0;
    const F = {
      nx: nx, nz: nz, tx: tx, tz: tz, along: along, base: base, D: D, Hw: W / 2, wt: wt,
      side: sideOfDoor({ nx: nx, nz: nz }),
      pt: function (dep, lat) { return { x: base.x + nx * dep + tx * lat, z: base.z + nz * dep + tz * lat }; },
      dep: function (x, z) { return (x - base.x) * nx + (z - base.z) * nz; },
      lat: function (x, z) { return (x - base.x) * tx + (z - base.z) * tz; },
      rect: function (d0, d1, l0, l1) {
        const p = F.pt(d0, l0), q = F.pt(d1, l1);
        return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), z0: Math.min(p.z, q.z), z1: Math.max(p.z, q.z) };
      },
    };
    // the hall is on the street door's own line
    const s0 = F.lat(dn.x || 0, dn.z || 0);
    const sLim = Math.max(0, F.Hw - Math.min(4.2, F.Hw * 0.65));
    F.s0 = Math.max(-sLim, Math.min(sLim, isFinite(s0) ? s0 : 0));
    return F;
  }
  // big enough to be a hall with flats (and a real ground-floor entrance
  // lobby) — down to compact walk-ups (9 m x 9 m inside: 10 m shells, 15 m
  // deep metro perimeter blocks, East Island annex buildings).
  function fits(b, F) {
    return !!F && (b.storeys | 0) >= 2 && F.Hw * 2 >= 9.0 && F.D >= 9.0;
  }

  /* WHERE THE LIFT GOES in a block of flats: on the back wall, at the end of
     the hall. { side (elevators.js face index), lat (that face's tangent
     coordinate) } or null when this shell is not planned here. */
  CBZ.resLiftWant = function (b) {
    const F = frameOf(b);
    if (!fits(b, F) || F.Hw * 2 < 10.5 || b.megaDeck || b.hangar) return null;
    const p = F.pt(F.D, F.s0);
    return { side: OPP[F.side], lat: F.along ? p.z : p.x };
  };

  // the lift's slot in this frame: { back, sgn, dep, lat, half, front } or null.
  // A building that is flats from the ground up (b.resBlock, set by its
  // furnisher) or the flagship (b.megaDeck) has its lift picked here and now,
  // so the halls are planned round it. Flats over a shop only look: their
  // lift's slot is fixed by the lot builder, with the shop's counter known
  // (city/buildings.js), before any storey is planned.
  function liftOf(b, F) {
    if (!CBZ.cityLiftPick && !CBZ.cityLiftPeek) return null;
    // the shell handed to a furnisher has no `side` yet; the lot's record does
    const ask = Object.create(b);
    ask.side = F.side;
    if (b.megaDeck && !b.hangar) ask.hangar = {};
    const want = CBZ.resLiftWant(b);
    let pk = null;
    try {
      // Only pick pre-furnish when the block has a planned back-of-hall lift
      // (want != null, i.e. >= 10.5 m inside width) or is the flagship megaDeck.
      // Narrow resPlan blocks (9.0-10.49 m, want == null) stay on cityLiftPeek
      // so we never carve a phantom sideLift alcove before unitRects0 is stamped.
      if ((b.megaDeck || (b.resBlock && want)) && CBZ.cityLiftPick) pk = CBZ.cityLiftPick(ask, want);
      else pk = CBZ.cityLiftPeek ? CBZ.cityLiftPeek(b) : null;
    } catch (e) { pk = null; }
    if (!pk || !pk.f) return null;
    const f = pk.f, V = pk.V || {};
    const lx = f.px - f.nx * F.wt + f.tx * pk.lat, lz = f.pz - f.nz * F.wt + f.tz * pk.lat;
    const half = (V.half || CAB_HALF), front = (V.gdoor || 2.0) + 0.35;
    const out = f.nx * F.nx + f.nz * F.nz;             // +1 = the back wall, -1 = the front
    if (out > 0.5) return { back: true, lat: F.lat(lx, lz), half: half, front: front };
    if (out < -0.5) return null;                       // on the door wall: not planned round
    return { back: false, sgn: (f.nx * F.tx + f.nz * F.tz) > 0 ? 1 : -1, dep: F.dep(lx, lz), half: half, front: front };
  }

  /* CBZ.resPlan(b, k, opts) -> plan | null
       k     the storey (0 = ground)
       opts  { home: { bays } }  the listed home's flat on this storey,
             { cap }             most flats this storey may hold
     plan  { F, k, halls: [rect], lobby: rect|null, landing: rect|null,
             units: [unit], lift, stair }
     unit  { kind: "flat"|"home"|"laundry"|"office", rect (local, to the wall
             faces), door {x, z} (on the unit's side of its door wall),
             inX, inZ (into the unit), alongX (the door wall runs along x),
             partyLo, partyHi, wall {axis, at, c} (the doorway in local terms) }
     Every rect is building-local. Cached per shell and storey kind. */
  CBZ.resPlan = function (b, k, opts) {
    const F = frameOf(b);
    if (!fits(b, F)) return null;
    opts = opts || {};
    const D = F.D, Hw = F.Hw, s0 = F.s0;
    const sp = b.stairPlan || null;
    const lift = liftOf(b, F);
    const ground = (k | 0) === 0;
    const halls = [], units = [];
    const segs = [];          // partition centre lines, frame terms

    // ---- the back of the building: lift landing, cross hall, stair -------
    const liftBack = !!(lift && lift.back && Math.abs(lift.lat - s0) < 0.8);
    const ss = sp ? (sp.side > 0 ? 1 : -1) : 0;
    const endOn = !!sp || liftBack;
    const arm = sp ? Math.min(ARM, Math.max(1.5, sp.D0 - 3.2)) : ARM;
    const LH = liftBack ? lift.half + 0.05 : SPINE;
    const cabFront = liftBack ? D - lift.front : D;
    let E0 = sp ? sp.D0 - arm : (liftBack ? Math.max(3.2, D - Math.min(7.2, D * 0.45)) : D);
    if (liftBack && E0 > cabFront - 1.4) E0 = cabFront - 1.4;
    if (endOn && E0 < 3.0) return null;
    // the ground floor's lobby takes the front of the hall
    // (a compact block gives the full front stretch up to the landing/cross-hall
    // to the lobby + laundry/office so there is never an awkward sliver behind it)
    const maxG0 = endOn ? E0 : D;
    let G0 = 0;
    if (ground) {
      G0 = Math.min(LOBBY_D, maxG0);
      if (maxG0 - G0 < 2.8 && maxG0 <= 6.8) G0 = maxG0;
    }
    if ((endOn ? E0 : D) - G0 > 0.05) {
      halls.push({ d0: G0, d1: endOn ? E0 : D, l0: s0 - SPINE, l1: s0 + SPINE, kind: "hall" });
    }
    let landing = null;
    if (endOn) {
      landing = { d0: E0, d1: cabFront, l0: s0 - LH, l1: s0 + LH, kind: "landing" };
      halls.push(landing);
    }
    if (sp) {
      // the cross hall runs from the landing to the outside wall, past the stair door
      const a = s0 + ss * LH, e = ss * Hw;
      halls.push({ d0: E0, d1: sp.D0 - 0.09, l0: Math.min(a, e), l1: Math.max(a, e), kind: "cross" });
    }
    // a lift on a side wall (the flagship's, beside its hangar bay): a hall to it
    let sideLift = null;
    if (lift && !lift.back) {
      const c0 = Math.max(0, lift.dep - lift.half - 0.1), c1 = Math.min(D, lift.dep + lift.half + 0.1);
      const a = s0 + lift.sgn * SPINE, e = lift.sgn * (Hw - lift.front);
      // (it may stand past the last flats, beside the back corner: the lift of a
      // building with a shop under it is picked next to the stair's landing. The
      // stair's own side is taken as far as its door.)
      if (Math.abs(e - a) > 0.5 && (c1 <= (endOn ? E0 : D) + 0.01 || !(sp && lift.sgn === ss && c1 > sp.D0 - 0.09))) {
        sideLift = { d0: c0, d1: c1, sgn: lift.sgn };
        halls.push({ d0: c0, d1: c1, l0: Math.min(a, e), l1: Math.max(a, e), kind: "cross" });
      }
    }

    // ---- the ground floor's way in ----------------------------------------
    let lobby = null, hasLobbyRooms = false;
    if (ground) {
      const sideSpace = Hw - Math.abs(s0);
      if (sideSpace >= 4.4 && G0 >= 3.2) {
        const hw = Math.min(LOBBY_HW, sideSpace - 2.6);
        lobby = { d0: 0, d1: G0, l0: s0 - hw, l1: s0 + hw, kind: "lobby" };
        hasLobbyRooms = true;
      } else {
        // compact width: wall-to-wall entrance lobby (mailboxes, bench, mat, notice board)
        lobby = { d0: 0, d1: G0, l0: -Hw, l1: Hw, kind: "lobby" };
      }
      halls.push(lobby);
    }

    // ---- a unit, from its wall centre lines ------------------------------
    // (d0..d1, l0..l1) are centre lines of its walls or the shell's inside
    // face; door = { on: "lat"|"dep", at, c }: a doorway in the wall at
    // lat = at (running along dep) or dep = at (running along lat), centred c
    function addUnit(kind, d0, d1, l0, l1, door, extra) {
      const fl = l0 <= -Hw + 0.02, fh = l1 >= Hw - 0.02, ff = d0 <= 0.02, fb = d1 >= D - 0.02;
      const r = F.rect(d0 + (ff ? 0 : PW / 2), d1 - (fb ? 0 : PW / 2), l0 + (fl ? 0 : PW / 2), l1 - (fh ? 0 : PW / 2));
      // the four edges that are not the shell are partitions
      if (!fl) segs.push({ on: "lat", at: l0, a: d0, b: d1 });
      if (!fh) segs.push({ on: "lat", at: l1, a: d0, b: d1 });
      if (!ff) segs.push({ on: "dep", at: d0, a: l0, b: l1 });
      if (!fb) segs.push({ on: "dep", at: d1, a: l0, b: l1 });
      // into the unit from its door
      let id = 0, il = 0;
      if (door.on === "lat") il = Math.abs(door.at - l0) < Math.abs(door.at - l1) ? 1 : -1;
      else id = Math.abs(door.at - d0) < Math.abs(door.at - d1) ? 1 : -1;
      const inX = F.nx * id + F.tx * il, inZ = F.nz * id + F.tz * il;
      const wc = door.on === "lat" ? F.pt(door.c, door.at) : F.pt(door.at, door.c);
      // the door wall runs along dep (a "lat" wall) or along lat
      const runX = door.on === "lat" ? F.along : !F.along;
      // party walls at the low / high end of the door wall's own axis: the
      // world coordinate along that wall grows with dep (or lat), or against it
      const grows = door.on === "lat" ? (F.nx + F.nz) > 0 : (F.tx + F.tz) > 0;
      const endA = door.on === "lat" ? !ff : !fl, endB = door.on === "lat" ? !fb : !fh;
      const lo = grows ? endA : endB, hi = grows ? endB : endA;
      const u = {
        kind: kind, x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1,
        door: { x: wc.x + inX * PW / 2, z: wc.z + inZ * PW / 2 }, inX: inX, inZ: inZ, alongX: runX,
        partyLo: lo, partyHi: hi,
        wall: { axis: runX ? "x" : "z", at: runX ? wc.z : wc.x, c: runX ? wc.x : wc.z },
        gap: { on: door.on, at: door.at, c: door.c },
      };
      if (extra) for (const q in extra) u[q] = extra[q];
      units.push(u);
      return u;
    }

    // ---- the ranks of flats, one each side of the hall --------------------
    const cap = Math.max(4, opts.cap | 0 || 12);
    const runs = [];           // { sgn, a, b, n }
    for (const sgn of [-1, 1]) {
      const len = (endOn ? E0 : D) - G0;
      let cuts = len > 0.05 ? [[G0, endOn ? E0 : D]] : [];
      if (sideLift && sideLift.sgn === sgn) {
        const next = [];
        for (const c of cuts) {
          if (sideLift.d1 <= c[0] || sideLift.d0 >= c[1]) { next.push(c); continue; }
          if (sideLift.d0 - c[0] > 0.05) next.push([c[0], sideLift.d0]);
          if (c[1] - sideLift.d1 > 0.05) next.push([sideLift.d1, c[1]]);
        }
        cuts = next;
      }
      const depth = Hw - SPINE;
      const target = Math.max(3.6, Math.min(6.4, depth * 0.5));
      for (const c of cuts) {
        const len = c[1] - c[0];
        if (len < 2.6) { const a = s0 + sgn * SPINE, e = sgn * Hw; halls.push({ d0: c[0], d1: c[1], l0: Math.min(a, e), l1: Math.max(a, e), kind: "cross" }); continue; }
        runs.push({ sgn: sgn, a: c[0], b: c[1], n: Math.max(1, Math.min(Math.floor(len / BAY_MIN), Math.round(len / target))) });
      }
    }
    // the storey's budget: thin the densest rank first
    const fixed = (endOn ? 2 : 0) + (ground ? 2 : 0);
    for (let guard = 0; guard < 40; guard++) {
      let tot = fixed; for (const r of runs) tot += r.n;
      if (tot <= cap) break;
      let best = null;
      for (const r of runs) if (r.n > 1 && (!best || (r.b - r.a) / r.n < (best.b - best.a) / best.n)) best = r;
      if (!best) break;
      best.n--;
    }
    // the listed home: a run of bays on the side away from the stair, at the front
    const wantHome = !ground && opts.home ? Math.max(1, opts.home.bays | 0 || 1) : 0;
    let homeRun = null;
    if (wantHome) {
      const pref = ss ? -ss : 1;
      for (const r of runs) if (r.sgn === pref && (!homeRun || r.a < homeRun.a)) homeRun = r;
      if (!homeRun) homeRun = runs[0] || null;
    }
    for (const r of runs) {
      const w = (r.b - r.a) / r.n, inner = s0 + r.sgn * SPINE, outer = r.sgn * Hw;
      const l0 = Math.min(inner, outer), l1 = Math.max(inner, outer);
      let i = 0;
      if (r === homeRun) {
        const nb = Math.min(r.n, wantHome);
        addUnit("home", r.a, r.a + nb * w, l0, l1, { on: "lat", at: inner, c: r.a + nb * w / 2 }, { bays: nb });
        i = nb;
      }
      for (; i < r.n; i++) addUnit("flat", r.a + i * w, r.a + (i + 1) * w, l0, l1, { on: "lat", at: inner, c: r.a + (i + 0.5) * w });
    }

    // ---- the back corners --------------------------------------------------
    if (endOn) {
      for (const sgn of [-1, 1]) {
        const inner = s0 + sgn * LH;
        if (sp && sgn === ss) {
          // beside the stair: a flat off the cross hall, its windows on the back wall
          const coreIn = ss * (Hw - sp.CW) - ss * 0.32;   // clear of the core's own shaft wall
          const l0 = Math.min(inner, coreIn), l1 = Math.max(inner, coreIn);
          if (l1 - l0 >= 2.8) addUnit("flat", sp.D0, D, l0, l1, { on: "dep", at: sp.D0, c: (l0 + l1) / 2 });
          else halls.push({ d0: sp.D0, d1: D, l0: l0, l1: l1, kind: "cross" });
        } else {
          // the other corner: one flat off the lift landing (only if roomy enough)
          const outer = sgn * Hw, l0 = Math.min(inner, outer), l1 = Math.max(inner, outer);
          // the lift on this side's wall, and the hall to it: the flat is what is left behind them
          if (sideLift && sideLift.sgn === sgn && sideLift.d1 > E0 + 0.05) {
            const f0 = sideLift.d1;
            if (l1 - l0 >= 2.6 && D - f0 >= 2.8 && cabFront - f0 >= 1.5) addUnit("flat", f0, D, l0, l1, { on: "lat", at: inner, c: Math.min(cabFront - 0.72, f0 + 1.0) });
            else halls.push({ d0: f0, d1: D, l0: l0, l1: l1, kind: "cross" });
          } else if (l1 - l0 >= 2.6 && D - E0 >= 2.8 && cabFront - E0 >= 1.3) {
            const dc = Math.max(E0 + 0.72, Math.min(cabFront - 0.72, E0 + Math.min(1.5, Math.max(0.9, (cabFront - E0) / 2))));
            addUnit("flat", E0, D, l0, l1, { on: "lat", at: inner, c: dc });
          } else {
            halls.push({ d0: E0, d1: D, l0: l0, l1: l1, kind: "cross" });
          }
        }
      }
    }
    // ---- the rooms either side of the lobby --------------------------------
    if (ground && hasLobbyRooms) {
      // the stair side takes the laundry (its machines want the plumbing wall)
      const laundrySgn = ss || 1;
      const doorDep = Math.max(1.2, Math.min(G0 - 0.85, G0 * 0.72));
      for (const sgn of [-1, 1]) {
        const inner = lobby ? (sgn < 0 ? lobby.l0 : lobby.l1) : s0 + sgn * SPINE, outer = sgn * Hw;
        addUnit(sgn === laundrySgn ? "laundry" : "office", 0, G0, Math.min(inner, outer), Math.max(inner, outer),
          { on: "lat", at: inner, c: doorDep });
      }
    }

    // ---- local terms -------------------------------------------------------
    const toLocal = function (h) { const r = F.rect(h.d0, h.d1, h.l0, h.l1); r.kind = h.kind; return r; };
    const walls = mergeSegs(segs).map(function (s) {
      // a "lat" wall runs along dep at fixed lat
      const p = s.on === "lat" ? F.pt(s.a, s.at) : F.pt(s.at, s.a), q = s.on === "lat" ? F.pt(s.b, s.at) : F.pt(s.at, s.b);
      const runX = Math.abs(p.x - q.x) > Math.abs(p.z - q.z);
      return { axis: runX ? "x" : "z", at: runX ? p.z : p.x, a: runX ? Math.min(p.x, q.x) : Math.min(p.z, q.z), b: runX ? Math.max(p.x, q.x) : Math.max(p.z, q.z) };
    });
    return {
      F: F, k: k | 0, halls: halls.map(toLocal), lobby: lobby ? toLocal(lobby) : null,
      landing: landing ? toLocal(landing) : null, units: units, walls: walls,
      // the lift at the end of the hall: the middle of its doors, the cab's half width
      liftEnd: liftBack ? { door: F.pt(cabFront, s0), back: F.pt(D, s0), half: lift.half } : null,
      stair: sp ? { side: ss, door: F.pt(sp.D0, sp.latMid) } : null,
      spine: { a: F.pt(0, s0), b: F.pt(endOn ? E0 : D, s0), half: SPINE },
    };
  };

  // collinear partition runs joined, so two flats share one wall
  function mergeSegs(segs) {
    const lines = new Map();
    for (const s of segs) {
      const key = s.on + "|" + Math.round(s.at * 50);
      let L = lines.get(key);
      if (!L) lines.set(key, L = { on: s.on, at: s.at, iv: [] });
      L.iv.push([Math.min(s.a, s.b), Math.max(s.a, s.b)]);
    }
    const out = [];
    lines.forEach(function (L) {
      L.iv.sort(function (p, q) { return p[0] - q[0]; });
      let cur = null;
      for (const v of L.iv) {
        if (cur && v[0] <= cur[1] + 0.02) cur[1] = Math.max(cur[1], v[1]);
        else { if (cur) out.push({ on: L.on, at: L.at, a: cur[0], b: cur[1] }); cur = [v[0], v[1]]; }
      }
      if (cur) out.push({ on: L.on, at: L.at, a: cur[0], b: cur[1] });
    });
    return out;
  }

  CBZ.resPlanFrame = frameOf;
  /* THE CORE OF A SHELL, for a storey that is not flats (the pool floor):
     the frame, where the lift is in it, and the stair's plan. */
  CBZ.resCore = function (b) {
    const F = frameOf(b);
    if (!F) return null;
    return { F: F, lift: liftOf(b, F), stair: b.stairPlan || null };
  };
})();
