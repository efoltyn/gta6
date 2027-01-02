/* ============================================================
   city/gov_federal.js — THE FLOORS OF A FEDERAL HEADQUARTERS.

   The four federal programs in city/interior_programs.js (the screening
   lobby, the watch floor, the briefing room, the Director's suite) each
   build ONE room, and city/govcomplex.js hands them whole plates: the
   Bureau's slab is 124 x 34 m, so each of its six floors was one room, or
   one island of furniture, in a bare 4,000 m2 hall. The Bureau's wing and
   annex were a reception island and desk farms, the Defence HQ's entrance
   pavilion the same four rooms again.

   A headquarters floor is corridors with rooms off them. This file plans
   the plate first and gives the program's room one bay of the plan:

     plan5   a deep slab (the Bureau, 34 m): offices on both window sides, a
             corridor inside each, and a windowless core band between them
             (toilets, files, plant, the server room, meeting rooms), with
             cross passages through the core. The floor's own room stands in
             the middle: the screening lobby as a walled room right across
             the entrance (the only way on is through a lane), the watch
             floor and the briefing room on the back half behind a
             vestibule, the Director's suite over the front door.
     plan3   a shallow slab (the Defence pavilion, the Bureau's annex):
             rooms, one corridor, rooms. The pavilion's upper floors end in
             the floor's room, across the whole depth of the building.
     ring    a block deeper than it is wide (the Bureau's wing): rooms on
             all four sides, a ring corridor, a core in the middle.

   Everything is laid out in one frame: d metres in from the entrance
   facade, t metres along it, with the stair core always at +t (the frame
   is mirrored when buildings.js put the core on the other side). A plan is
   a list of rectangles that tile the plate (rooms, corridors, the stair
   bay); the walls come out of the tiling (a wall wherever a room meets
   anything else), so no room can be left without one and no wall is drawn
   twice. The stair bay is left open to its corridor and nothing is built
   on the core or its landing.

   WHAT IT KEEPS. The anchors: the rooms the programs build still return
   their guard posts, the boss's chair and the seats, and this file adds
   posts in the corridors and seats at the office desks, in the same record
   shape (city/occupy.js and city/power.js cast people at them). Walls are
   solid. Doors are the city's one interior door (freeDoor).

   COST. Walls are a few long boxes a line, drawn through the building's
   own box function so core/batch.js folds them. Furniture a room is
   capped and comes from the shared kits (city/furniture.js,
   city/office_kit.js). Every ceiling light of a floor is ONE merged mesh.

   Revert: CBZ.CONFIG.GOV_FEDERAL_PLAN = false (the single rooms again).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const T = 0.16;            // partition thickness (the kit's PWT)
  const DOOR_H = 2.25;       // clear height of a doorway
  const E = 0.03;
  const AUD = { floors: 0, rooms: 0, walls: 0, doors: 0, openings: 0, anchors: 0 };
  const OPEN_KINDS = { team: 1, "break": 1, training: 1, lab: 1 };        // an open cased doorway, no leaf
  // what a room's floor is and what its walls wear (city/fitout_rooms.js LAID, WALLS). One not named here is a hall: the floor's ground, the agency's walls
  const FINISH = {
    corr: ["corridor"], pass: ["corridor"], stair: ["corridor"], commons: ["parquet"], lobby: ["marble", "agency"],
    office: ["grey", "desk"], team: ["grey", "desk"], training: ["grey", "desk"], visitor: ["grey", "desk"], interview: ["grey", "desk"],
    exec: ["parquet", "director"], conf: ["navy", "director"], library: ["navy", "director"], wc: ["tile", "bath"], "break": ["vinyl", "desk"], guard: ["rubber", "desk"],
    files: ["vinyl", "plant"], store: ["vinyl", "plant"], mail: ["vinyl", "plant"], evidence: ["vinyl", "plant"], lab: ["vinyl", "plant"], lockers: ["rubber", "plant"], server: ["rubber", "plant"], plant: ["concrete", "plant"],
  };
  const FREE = { corr: 1, pass: 1, stair: 1, commons: 1 };               // floor nobody walls in

  function h01(a, b, salt) { return CBZ.hash01 ? CBZ.hash01(a, b, salt) : 0.5; }

  /* ---- THE PLATE: one frame for the whole floor ------------------------- */
  function plate(K, r, h) {
    const b = h.b, S = CBZ.interiorShellRect ? CBZ.interiorShellRect(b) : null, dn = b.localDoor;
    if (!S || !dn || dn.nx == null) return null;
    const along = Math.abs(dn.nx) > 0.5;
    // the entrance facade's inner face, at its middle, looking in
    const fd = along ? { x: dn.nx > 0 ? S.x0 : S.x1, z: (S.z0 + S.z1) / 2, nx: dn.nx > 0 ? 1 : -1, nz: 0 }
      : { x: (S.x0 + S.x1) / 2, z: dn.nz > 0 ? S.z0 : S.z1, nx: 0, nz: dn.nz > 0 ? 1 : -1 };
    const R = { x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1, y: r.y };
    const F = K.fedFrame(R, h, { door: fd }), A = F.A, o0 = A.at(0, 0);
    const inv = function (x, z) { const dx = x - o0.x, dz = z - o0.z; return { d: dx * A.nx + dz * A.nz, l: dx * A.tx + dz * A.tz }; };
    // the stair core: buildings.js stands it in a far corner; +t is its side
    const SP = b.stairPlan;
    let s = 1, core = null;
    if (SP && SP.rect) {
      const p = inv(SP.rect.x0, SP.rect.z0), q = inv(SP.rect.x1, SP.rect.z1);
      if ((p.l + q.l) / 2 < 0) s = -1;
      core = { d0: Math.min(p.d, q.d), d1: Math.max(p.d, q.d), t0: Math.min(s * p.l, s * q.l), t1: Math.max(s * p.l, s * q.l) };
    }
    const at = function (d, t) { return A.at(d, s * t); };
    const PF = {
      K: K, h: h, b: b, F: F, A: A, R: R, s: s, y: r.y, ceil: F.ceil, V: A.depth, U: A.span / 2, core: core,
      at: at, lights: [], k: K.floorIndexOf(R, h),
      n: { x: A.nx, z: A.nz }, td: { x: s * A.tx, z: s * A.tz },
      doorT: s * inv(dn.x, dn.z).l,
      rectOf: function (d0, d1, t0, t1) {
        const p = at(d0, t0), q = at(d1, t1);
        return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), z0: Math.min(p.z, q.z), z1: Math.max(p.z, q.z), y: r.y };
      },
    };
    return PF;
  }

  /* ---- REGIONS ----------------------------------------------------------- */
  function reg(kind, d0, d1, t0, t1, o) {
    const R = { kind: kind, d0: Math.min(d0, d1), d1: Math.max(d0, d1), t0: Math.min(t0, t1), t1: Math.max(t0, t1), walled: !FREE[kind], doors: [], open: null };
    if (o) for (const k in o) R[k] = o[k];
    return R;
  }
  // "team:14 office:6 conf:9g wc:6b": kind:width then flags (g glass front,
  // b door on the far corridor of a core room, o open doorway, l a leaf)
  function recipe(str) {
    return str.split(/\s+/).filter(Boolean).map(function (tok) {
      const m = /^([a-z]+):([\d.]+)([a-z]*)$/.exec(tok);
      return m ? { k: m[1], w: +m[2], f: m[3] || "" } : { k: "office", w: 6, f: "" };
    });
  }
  // rooms side by side along a band. `lat`: the band runs along t (rooms
  // split t0..t1, their doors on the d-edge `edge`); else along d. `edge2` is
  // the other corridor's edge, for a core room flagged b.
  function strip(regs, lat, a0, a1, b0, b1, edge, str, edge2, rev) {
    let list = recipe(str);
    if (rev) list = list.slice().reverse();
    const tot = list.reduce(function (n, q) { return n + q.w; }, 0);
    let u = a0;
    const out = [];
    for (const q of list) {
      const w = (a1 - a0) * q.w / tot, c = u + w / 2;
      const glass = q.f.indexOf("g") >= 0, e = (q.f.indexOf("b") >= 0 && edge2) ? edge2 : edge;
      const R = lat ? reg(q.k, b0, b1, u, u + w) : reg(q.k, u, u + w, b0, b1);
      const leaf = !glass && (q.f.indexOf("l") >= 0 || (!OPEN_KINDS[q.k] && q.f.indexOf("o") < 0));
      R.doors.push({ e: e, c: c, w: leaf ? 1.2 : (glass ? 1.4 : 1.8), leaf: leaf });
      if (glass) R.glass = e;
      regs.push(R); out.push(R);
      u += w;
    }
    return out;
  }

  /* ---- THE WALLS, out of the tiling --------------------------------------- */
  function needWall(A, eA, B, eB) {
    if ((A && A.core) || (B && B.core)) return false;
    if ((A && A.open && A.open[eA]) || (B && B.open && B.open[eB])) return false;
    return !!((A && A.walled) || (B && B.walled));
  }
  function uniq(arr) {
    arr.sort(function (p, q) { return p - q; });
    const o = [];
    for (const v of arr) if (!o.length || v - o[o.length - 1] > E) o.push(v);
    return o;
  }
  function doorKeep(PF, x, z, runX, w) {
    const a = w / 2 + 0.25, n = 1.2;
    (PF.b._doorKeep || (PF.b._doorKeep = [])).push({ y: PF.y,
      x0: x - (runX ? a : n), x1: x + (runX ? a : n), z0: z - (runX ? n : a), z1: z + (runX ? n : a) });
  }
  function doorKept(h, y, x, z, pad) {
    const L = h.b._doorKeep;
    if (!L) return false;
    for (let i = 0; i < L.length; i++) {
      const k = L[i];
      if (Math.abs(k.y - y) > 1.0) continue;
      if (x > k.x0 - pad && x < k.x1 + pad && z > k.z0 - pad && z < k.z1 + pad) return true;
    }
    return false;
  }
  // one wall line: `lat` at depth c running along t, else at t = c running
  // along d, from a to b, with its openings
  function drawRun(PF, lat, c, a, b, ops, glass) {
    const F = PF.F, K = PF.K, P = K.P, A = PF.A;
    const at = lat ? function (u) { return PF.at(c, u); } : function (u) { return PF.at(u, c); };
    if (!lat) { if (a > E) a += T / 2; if (b < PF.V - E) b -= T / 2; }    // butt into the cross walls
    if (glass && CBZ.officeKit && CBZ.officeKit.glassPartition) {
      const p0 = at(a), p1 = at(b), ax = Math.abs(p1.x - p0.x) > Math.abs(p1.z - p0.z);
      const doors = ops.map(function (op) { const q = at(op.c); return { c: ax ? q.x : q.z, w: op.w }; });
      try {
        CBZ.officeKit.glassPartition(PF.h.b.lbox, ax ? "x" : "z", ax ? p0.z : p0.x, ax ? p0.x : p0.z, ax ? p1.x : p1.z, PF.y, PF.ceil, doors, { building: PF.h.b });
        for (const op of ops) { const q = at(op.c); doorKeep(PF, q.x, q.z, ax, op.w); AUD.openings++; }
        AUD.walls++;
        return;
      } catch (e) {}
    }
    const stands = [];
    const solid = function (u0, u1) {
      if (u1 - u0 < 0.06) return;
      for (const q of F.clearRuns(u0, u1, at)) {
        const m = (q[0] + q[1]) / 2, len = q[1] - q[0];
        F.B(at(m), 0, lat ? len : T, PF.ceil, lat ? T : len, P.wall, { solid: true, edge: -0.4 });
        stands.push(q);
        AUD.walls++;
      }
    };
    let u = a;
    for (const op of ops) {
      solid(u, op.c - op.w / 2);
      const w = op.w, q = at(op.c);
      // over the head, and the leaf if it has one (the casing is the fit-out's)
      F.B(q, DOOR_H, lat ? w + 0.02 : T, PF.ceil - DOOR_H, lat ? T : w + 0.02, P.wall, { solid: true, edge: -0.4 });
      const runX = lat ? Math.abs(A.tx) > 0.5 : Math.abs(A.nx) > 0.5;
      if (op.leaf && K.freeDoor) {
        // the side the leaf swings to: `into` is +1 toward +d (or +t)
        const nd = lat ? (runX ? A.nz : A.nx) : PF.s * (runX ? A.tz : A.tx);
        const hinge = h01(PF.h.ox + q.x, PF.h.oz + q.z, 0xD00 + PF.k) < 0.5 ? -1 : 1;
        try { (w >= 1.6 && K.freeDoorway || K.freeDoor)(PF.h, PF.y, q.x, q.z, runX, w - 0.04, DOOR_H - 0.03, P.wood, hinge, (nd * op.into) >= 0 ? 1 : -1, "the door"); AUD.doors++; }
        catch (e) {}
      } else { doorKeep(PF, q.x, q.z, runX, w); AUD.openings++; }
      u = op.c + op.w / 2;
    }
    solid(u, b);
    F.partition(at, stands, ops, T);
  }
  function buildWalls(PF, regs) {
    const near = function (p, q) { return Math.abs(p - q) < E; };
    const sweep = function (lat) {
      const lo = lat ? "d0" : "t0", hi = lat ? "d1" : "t1", a0 = lat ? "t0" : "d0", a1 = lat ? "t1" : "d1";
      const min = lat ? 0 : -PF.U, max = lat ? PF.V : PF.U;
      const lines = uniq(regs.reduce(function (L, r) { L.push(r[lo], r[hi]); return L; }, [])).filter(function (c) { return c > min + E && c < max - E; });
      for (const c of lines) {
        const below = regs.filter(function (r) { return near(r[hi], c); }), above = regs.filter(function (r) { return near(r[lo], c); });
        const bp = uniq(below.concat(above).reduce(function (L, r) { L.push(r[a0], r[a1]); return L; }, []));
        const runs = [];
        for (let i = 0; i + 1 < bp.length; i++) {
          const a = bp[i], b = bp[i + 1], m = (a + b) / 2;
          const A = below.find(function (r) { return r[a0] < m && m < r[a1]; }), B = above.find(function (r) { return r[a0] < m && m < r[a1]; });
          if (!A && !B) continue;
          if (!needWall(A, hi, B, lo)) continue;
          const glass = !!((A && A.glass === hi) || (B && B.glass === lo));
          const last = runs[runs.length - 1];
          if (last && near(last.b, a) && last.glass === glass) last.b = b; else runs.push({ a: a, b: b, glass: glass });
        }
        if (!runs.length) continue;
        const ops = [];
        for (const r of below) for (const d of r.doors) if (d.e === hi) ops.push({ c: d.c, w: d.w, leaf: d.leaf, into: -1 });
        for (const r of above) for (const d of r.doors) if (d.e === lo) ops.push({ c: d.c, w: d.w, leaf: d.leaf, into: 1 });
        ops.sort(function (p, q) { return p.c - q.c; });
        for (const run of runs) {
          drawRun(PF, lat, c, run.a, run.b, ops.filter(function (o) { return o.c - o.w / 2 > run.a - 0.01 && o.c + o.w / 2 < run.b + 0.01; }), run.glass);
        }
      }
    };
    sweep(true); sweep(false);
  }

  /* ---- CEILINGS AND LIGHT -------------------------------------------------- */
  function ceilOver(PF, d0, d1, t0, t1, dark) {
    if (d1 - d0 < 0.3 || t1 - t0 < 0.3) return;
    PF.F.B(PF.at((d0 + d1) / 2, (t0 + t1) / 2), PF.ceil - 0.085, t1 - t0, 0.025, d1 - d0, dark ? PF.K.FED.ceilDark : PF.K.FED.ceilTile, { edge: -0.5 });
    PF.F.tiles(PF.rectOf(d0, d1, t0, t1), dark);
  }
  // a linear ceiling light at a building-local point; lenN along the plate's
  // depth, lenT across it. All of a floor's lights are merged below.
  function lightAt(PF, p, lenN, lenT) {
    PF.lights.push({ x: p.x, z: p.z, w: PF.A.along ? lenN : lenT, d: PF.A.along ? lenT : lenN });
    PF.K.lamp(p.x, p.z, 4.6, 0.5);
  }
  function flushLights(PF) {
    const TH = window.THREE, L = PF.lights, g = PF.b.group;
    if (!TH || !L.length || !g || !g.isObject3D) return;
    const pos = [], nor = [];
    const y = PF.y + PF.ceil - 0.1;                    // flush under the ceiling tile
    for (let i = 0; i < L.length; i++) {
      const bx = new TH.BoxGeometry(L[i].w, 0.03, L[i].d).toNonIndexed();
      const p = bx.attributes.position, n = bx.attributes.normal;
      for (let j = 0; j < p.count; j++) {
        pos.push(p.getX(j) + L[i].x, p.getY(j) + y, p.getZ(j) + L[i].z);
        nor.push(n.getX(j), n.getY(j), n.getZ(j));
      }
      bx.dispose();
    }
    const geo = new TH.BufferGeometry();
    geo.setAttribute("position", new TH.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new TH.Float32BufferAttribute(nor, 3));
    geo.computeBoundingSphere();
    const c = PF.K.P.light;
    const m = new TH.Mesh(geo, new TH.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.55 }));
    m.name = "fed-lights";
    m.castShadow = false; m.receiveShadow = false;
    m.matrixAutoUpdate = false; m.updateMatrix();
    g.add(m);
    PF.K.ceilingStrip(m);
  }

  /* ---- A ROOM'S OWN FRAME (from its door) and the helpers a dresser uses --- */
  function doorOf(PF, R, e, c) {
    const p = e === "d0" ? PF.at(R.d0, c) : e === "d1" ? PF.at(R.d1, c) : e === "t0" ? PF.at(c, R.t0) : PF.at(c, R.t1);
    const n = PF.n, td = PF.td;
    return e === "d0" ? { x: p.x, z: p.z, nx: n.x, nz: n.z } : e === "d1" ? { x: p.x, z: p.z, nx: -n.x, nz: -n.z }
      : e === "t0" ? { x: p.x, z: p.z, nx: td.x, nz: td.z } : { x: p.x, z: p.z, nx: -td.x, nz: -td.z };
  }
  function innerRect(PF, R, lined) {
    const g = function (e, facade) { return (lined && lined.indexOf(e) >= 0) ? 0.3 : (facade ? 0 : 0.1); };
    return PF.rectOf(R.d0 + g("d0", R.d0 < E), R.d1 - g("d1", R.d1 > PF.V - E), R.t0 + g("t0", R.t0 < -PF.U + E), R.t1 - g("t1", R.t1 > PF.U - E));
  }
  function roomCtx(PF, R, anchors, e, c, rect) {
    if (!e) {
      if (R.doors.length) { e = R.doors[0].e; c = R.doors[0].c; }
      else if (R.open) for (const k of ["d0", "d1", "t0", "t1"]) if (R.open[k]) { e = k; break; }
      if (!e) e = "d0";
    }
    if (c == null) c = e.charAt(0) === "d" ? (R.t0 + R.t1) / 2 : (R.d0 + R.d1) / 2;
    rect = rect || innerRect(PF, R, null);
    const door = doorOf(PF, R, e, c), K = PF.K, h = PF.h;
    const F = K.fedFrame(rect, h, { door: door }), A = F.A;
    const C = {
      PF: PF, R: R, F: F, A: A, K: K, h: h, rect: rect, door: door, anchors: anchors,
      dep: A.depth, half: A.span / 2, gl: A.gapLat, y: PF.y, ceil: PF.ceil,
      yN: A.faceOut, yS: A.faceIn, yE: Math.atan2(A.tx, A.tz), yW: Math.atan2(-A.tx, -A.tz),
      // the side of the room away from its door (a centred door: by the hash)
      sd: Math.abs(A.gapLat) > 0.4 ? (A.gapLat > 0 ? -1 : 1) : (h01(h.ox + door.x, h.oz + door.z, 0x51DE) < 0.5 ? -1 : 1),
      B: function (d, l, yb, across, hh, deep, col, o) { return F.B(A.at(d, l), yb, across, hh, deep, col, o); },
      light: function (d, l, lenD, lenL) {
        // in the room's frame: depth is the plate's depth axis when the room's door is on a d-edge
        const pd = Math.abs(A.nx * PF.A.nx + A.nz * PF.A.nz) > 0.5;
        lightAt(PF, A.at(d, l), pd ? lenD : lenL, pd ? lenL : lenD);
      },
      put: function (name, d, l, yaw, o) {
        const Fn = CBZ.furnish && CBZ.furnish[name];
        if (typeof Fn !== "function") return null;
        const p = A.at(d, l), m = (o && o.m != null) ? o.m : 0.3;
        if (!(p.x > rect.x0 + m && p.x < rect.x1 - m && p.z > rect.z0 + m && p.z < rect.z1 - m)) return null;
        if (!h.clear(p.x, p.z, 0.35) || doorKept(h, PF.y, p.x, p.z, (o && o.keep != null) ? o.keep : 0.45)) return null;
        const oo = Object.assign({ tone: "cool", solid: true }, o || {}, { box: K.boxOf(h), ox: h.ox, oz: h.oz, oy: 0, lot: null });
        try { return Fn(p.x, PF.y, p.z, yaw || 0, oo); } catch (err) { return null; }
      },
      seat: function (pc, i, kind) { if (pc && pc.seats && pc.seats[i || 0]) F.seatAnchor(anchors, pc.seats[i || 0], kind); },
      post: function (d, l, face, kind, pose) { return K.anchorAt(A, anchors, d, l, face, kind || "guard", pose || "foldarms"); },
    };
    return C;
  }

  /* ---- SMALL BUILT PIECES (boxes in a room's frame) -------------------------
     u runs along a wall, n out of it; `wall` is "far" (the wall facing the
     door), "near", "e" (+lat) or "w" (-lat). */
  function onWall(C, wall) {
    const dep = C.dep, half = C.half;
    if (wall === "far") return function (u, n, yb, len, hh, th, col, o) { return C.B(dep - n, u, yb, len, hh, th, col, o); };
    if (wall === "near") return function (u, n, yb, len, hh, th, col, o) { return C.B(n, u, yb, len, hh, th, col, o); };
    const s = wall === "e" ? 1 : -1;
    return function (u, n, yb, len, hh, th, col, o) { return C.B(u, s * (half - n), yb, th, hh, len, col, o); };
  }
  // an office_kit piece with its back to a wall, u along it, n out from it
  function stood(C, wall, name, u, n, o) {
    const q = wall === "far" ? [C.dep - n, u, "out"] : wall === "near" ? [n, u, "in"] : wall === "e" ? [u, C.half - n, "-"] : [u, n - C.half, "+"];
    return C.F.kit(name, q[0], q[1], q[2], Object.assign({ edge: -0.12 }, o || {}));
  }
  // filing cabinets against a wall (u = where along it)
  function cabinet(C, wall, u, n) {
    for (let i = 0; i < (n || 1); i++) stood(C, wall, "filing", u + i * 0.48, 0.02);
  }
  function lockerBank(C, wall, u, n) { stood(C, wall, "lockers", u, 0.02, { n: n }); }
  // an office desk with the kit's task chair behind it. The sitter faces the
  // room's door (the desk stands across the room).
  function desk(C, d, l, len) {
    if (!C.h.clear(C.A.at(d, l).x, C.A.at(d, l).z, 0.5) || doorKept(C.h, C.y, C.A.at(d, l).x, C.A.at(d, l).z, 0.6)) return null;
    C.F.kit("deskwork", d, l, "in", { len: len || 1.6, v: Math.abs(Math.round(d * 7 + l * 3 + C.PF.k)) });
    const ch = C.put("taskChair", d + 0.82, l - 0.1, C.yS, { keep: 0.3 });
    return ch;
  }
  // a whiteboard (or a pin board) on a wall
  function board(C, wall, u, len, dark) {
    const W = onWall(C, wall), P = C.K.P;
    W(u, 0.03, 0.95, len, 1.15, 0.03, dark ? P.bezel : P.shelf);
    W(u, 0.05, 1.0, len - 0.1, 1.05, 0.012, dark ? P.glow : P.worktop, { print: dark ? "pins" : "wboard" });
    W(u, 0.07, 0.93, len * 0.6, 0.03, 0.07, P.shelf);
  }
  // a wall screen: bezel and a lit-panel tint (no emissive: batch-safe)
  function screen(C, wall, u, len, hh) {
    const W = onWall(C, wall), P = C.K.P;
    W(u, 0.04, 1.05, len, hh, 0.05, P.bezel);
    W(u, 0.07, 1.09, len - 0.08, hh - 0.08, 0.012, P.glow, { screen: CBZ.screens && CBZ.screens.pick(u, len, "ops") });
  }
  // open steel shelving: a run of bays along the room's depth at lateral l
  function racks(C, l, d0, d1, cap, load) {
    let n = 0;
    for (let d = d0; d + 1.8 <= d1 + 0.01 && n < cap; d += 1.86, n++)
      C.F.kit("rackbay", d + 0.9, l, "+", { v: (h01(C.h.ox + d * 3, C.h.oz + l * 5, 0xA5C + C.PF.k) * 4) | 0, load: load !== false });
    return n;
  }
  // an upholstered bench on a steel frame, with real seats (never a park bench)
  function bench(F, A, h, y, d, l, alongDepth, face) {
    F.kit("settle", d, l, alongDepth ? "+" : "in");
    if (CBZ.propRegisterSeat) for (const e of [-0.4, 0.4]) {
      const p = alongDepth ? A.at(d + e, l) : A.at(d, l + e);
      try { CBZ.propRegisterSeat(h.ox + p.x, y, h.oz + p.z, face, "bench", null, { cushion: 0.45, floorBelow: 0 }); } catch (err) {}
    }
  }
  function plant(C, d, l, s) { return C.put("planter", d, l, 0, { kind: "tree", s: s || 0.9, m: 0.35 }); }

  /* ---- THE ROOMS ------------------------------------------------------------- */
  const DRESS = {
    // a cellular office: the desk facing the door, a chair for a visitor
    office: function (C) {
      const FED = C.K.FED;
      const dl = C.sd * Math.min(C.half - 1.3, 0.8), dd = Math.min(C.dep - 2.0, C.dep * 0.66);
      C.seat(desk(C, dd, dl, 1.6), 0, "clerk");
      C.put("chair", dd - 1.45, dl, C.yN, {});
      cabinet(C, C.sd > 0 ? "w" : "e", C.dep * 0.45, 2);
      C.light(C.dep / 2, 0, Math.min(3.2, C.dep - 2), 0.16);
    },
    // a senior officer's room: the big desk, a sitting group, the standards
    exec: function (C) {
      const P = C.K.P;
      C.F.rug(C.dep * 0.52, 0, 2 * C.half - 1.8, C.dep - 2.4, 0x3a4f78, 0xa8976a, 0.26);
      const dd = C.dep - 2.5, dl = C.sd * Math.min(C.half - 2.0, 1.4);
      const bd = C.put("bossDesk", dd, dl, C.yS, { len: 2.2, deep: 1.0, tone: "exec" });
      C.seat(bd, 0, "clerk");
      C.F.standard(C.dep - 0.7, dl - 1.8, -1);
      C.F.standard(C.dep - 0.7, dl + 1.8, 1);
      const sl = -C.sd * (C.half - 1.5);
      C.put("sofa", 2.6, sl, C.sd > 0 ? C.yE : C.yW, { len: 2.0, tone: "exec" });
      C.put("coffee", 2.6, sl + C.sd * 1.25, 0, {});
      cabinet(C, C.sd > 0 ? "e" : "w", C.dep * 0.4, 3);
      C.light(C.dep / 2, 0, Math.min(3.6, C.dep - 2), 0.16);
    },
    // a team room: bench desks, the filing, the board
    team: function (C) {
      const r = C.rect, K = C.K;
      try {
        const o = K.rooms.deskfarm({ x0: r.x0 + 0.15, x1: r.x1 - 0.15, z0: r.z0 + 0.15, z1: r.z1 - 0.15, y: r.y }, C.h, { noShell: true, cap: C.R.cap || 6, sub: true });
        if (o && o.anchors) for (const a of o.anchors) C.anchors.push(a);
      } catch (e) {}
      const w = C.sd > 0 ? "e" : "w";
      cabinet(C, w, 1.2, 2);
      board(C, w === "e" ? "w" : "e", C.dep * 0.5, Math.min(2.4, C.dep - 3));
      for (const q of [-0.5, 0.5]) C.light(C.dep / 2, q * C.half, Math.min(4, C.dep - 2.4), 0.16);
    },
    // a conference room: one table, the chairs round it, the screen on a side wall
    conf: function (C) {
      const K = C.K, long = C.dep >= 2 * C.half;
      const len = Math.max(2.2, Math.min(long ? C.dep - 3.6 : 2 * C.half - 3.4, 5.2));
      const seats = Math.max(4, Math.min(6, Math.floor(len / 0.85) * 2));
      const tb = C.put("table", C.dep / 2, 0, long ? Math.atan2(-C.A.nz, C.A.nx) : C.yS, { len: len, deep: 1.25, seats: seats, tone: "exec" });
      if (tb) { C.seat(tb, 0); C.seat(tb, 3); }

      screen(C, C.sd > 0 ? "e" : "w", C.dep / 2, 2.2, 1.25);       // on a side wall: the far wall of a window room is glass
      C.light(C.dep / 2, 0, long ? Math.min(4, len) : 0.16, long ? 0.16 : Math.min(4, len));
    },
    // records: runs of open steel shelving, boxed files on them
    files: function (C) {
      const n = Math.max(1, Math.min(4, Math.floor((2 * C.half - 1.0) / 1.5)));
      let left = 6;
      for (let i = 0; i < n && left > 0; i++) left -= racks(C, -(n - 1) * 0.75 + i * 1.5, 1.7, C.dep - 0.5, Math.min(left, 3));
      C.light(C.dep / 2, 0, Math.min(4, C.dep - 2), 0.16);
    },
    // the server room: racks in a row facing the door, a console
    server: function (C) {
      const K = C.K, OK = CBZ.officeKit;
      const n = Math.max(1, Math.min(4, Math.floor((2 * C.half - 1.4) / 0.75)));
      if (OK && OK.serverRack) for (let i = 0; i < n; i++) {
        const p = C.A.at(C.dep - 1.2, -(n - 1) * 0.375 + i * 0.75);
        try { OK.serverRack(K.boxOf(C.h), p.x, C.y, p.z, -C.A.nx, -C.A.nz, { solid: true }); } catch (e) {}
      }
      stood(C, C.sd > 0 ? "e" : "w", "chiller", C.dep * 0.45, 0.02);
      C.light(C.dep / 2, 0, Math.min(3, C.dep - 2), 0.16);
    },
    // toilets: stalls on the far wall, basins and a mirror on a side wall
    wc: function (C) {
      const P = C.K.P;
      const n = Math.max(2, Math.min(4, Math.floor((2 * C.half - 0.3) / 1.0))), sw = (2 * C.half - 0.1) / n;
      for (let i = 0; i <= n; i++) {
        const l = -C.half + 0.05 + i * sw;
        if (i > 0 && i < n) C.B(C.dep - 0.78, l, 0.15, 0.024, 1.88, 1.5, 0x7e96a3, { solid: true });
        if (i < n) {
          const lc = l + sw / 2;
          C.F.kit("stall", C.dep - 1.54, lc, "out", { w: sw, edge: -0.1 });
          C.F.kit("toilet", C.dep - 0.02, lc, "out", { edge: -0.1 });
        }
      }
      const bl = Math.min(2.6, C.dep - 3.4);
      if (bl > 0.7) stood(C, C.sd > 0 ? "e" : "w", "vanity", 1.0 + bl / 2, 0.02, { len: bl });
      C.light(C.dep / 2 - 0.4, 0, 0.16, Math.min(2.6, 2 * C.half - 1));
    },
    // the staff room: a kitchen run, a table, the drinks machine
    "break": function (C) {
      const P = C.K.P, OK = CBZ.officeKit;
      const kl = Math.min(4.2, C.dep - 1.8);
      stood(C, C.sd > 0 ? "e" : "w", "pantry", C.dep - 0.4 - kl / 2, 0.02, { len: kl });
      if (OK && OK.vending) {
        const p = C.A.at(1.0, -C.sd * (C.half - 0.5));
        if (C.h.clear(p.x, p.z, 0.4) && !doorKept(C.h, C.y, p.x, p.z, 0.5)) {
          try { OK.vending(C.K.boxOf(C.h), p.x, C.y, p.z, C.sd * C.A.tx, C.sd * C.A.tz, { solid: true }); } catch (e) {}
        }
      }
      const tb = C.put("table", C.dep * 0.5, -C.sd * Math.min(1.2, C.half - 1.6), C.yS, { len: 1.5, deep: 0.85, seats: 4 });
      if (tb) C.seat(tb, 0);
      C.light(C.dep / 2, 0, Math.min(3, C.dep - 2), 0.16);
    },
    // a store: shelving on both side walls, crates on the floor
    store: function (C) {
      const len = Math.min(2.4, C.dep - 2.2);
      C.put("shelf", C.dep - 0.7 - len / 2, C.half - 0.32, C.yW, { len: len, m: 0.2 });
      C.put("shelf", C.dep - 0.7 - len / 2, -C.half + 0.32, C.yE, { len: len, m: 0.2 });
      for (let i = 0; i < 3; i++) {
        const q = h01(C.h.ox + C.door.x + i, C.h.oz + C.door.z, 0xC7A + C.PF.k), sz = 0.55 + q * 0.3, d = C.dep - 0.9 - i * 0.95;
        C.F.kit("crate", d, 0, "out", { size: sz });
        if (i === 1) C.F.kit("crate", d, 0.04, "in", { size: 0.4, up: Math.round(sz * 10) / 10 });
      }
      C.light(C.dep / 2, 0, Math.min(2.4, C.dep - 2), 0.16);
    },
    // a locker room: lockers on one wall, a bench down the middle
    lockers: function (C) {
      const P = C.K.P, n = Math.max(1, Math.min(3, Math.floor((C.dep - 2.0) / 2.2)));
      for (let i = 0; i < n; i++) lockerBank(C, C.sd > 0 ? "e" : "w", 1.6 + i * 2.15 + 1.05, 5);
      bench(C.F, C.A, C.h, C.y, Math.min(C.dep - 1.6, 1.6 + n * 1.1), C.sd * (C.half - 1.7), true, C.sd > 0 ? C.yE : C.yW);
      cabinet(C, C.sd > 0 ? "w" : "e", C.dep * 0.6, 2);
      C.light(C.dep / 2, 0, Math.min(3.2, C.dep - 2), 0.16);
    },
    // visitors' reception and badge office: a glazed counter across the room
    visitor: function (C) {
      const P = C.K.P, FED = C.K.FED;
      const cd = Math.min(C.dep - 2.6, C.dep * 0.52), cl = Math.max(2.0, 2 * C.half - 2.4), co = -C.sd * 0.6;
      const ct = C.put("counter", cd, co, C.yS, { len: cl, deep: 0.7 });
      if (ct) {
        C.B(cd, co, 0.94, cl - 0.2, 0.75, 0.02, FED.frost);                              // the screen over it
        for (const e of [-1, 1]) C.B(cd, co + e * (cl / 2 - 0.05), 0.92, 0.05, 0.8, 0.05, FED.steel);
      }
      for (const e of [-0.9, 0.9]) {
        const p = C.A.at(cd + 0.95, co + e);
        if (!C.h.clear(p.x, p.z, 0.4)) continue;
        C.K.taskChair(C.h, p.x, C.y, p.z, -C.A.nx, -C.A.nz);
        C.anchors.push({ x: C.h.ox + p.x, y: C.y, z: C.h.oz + p.z, face: C.yS, lx: p.x, lz: p.z, kind: "clerk", cushionH: 0.45, floorBelow: 0 });
      }
      cabinet(C, "far", co, 3);
      // the people waiting: chairs along the side wall, the badge camera on a post
      for (let i = 0; i < 3; i++) C.put("chair", 1.2 + i * 0.7, C.sd * (C.half - 0.5), C.sd > 0 ? C.yW : C.yE, { m: 0.25 });
      C.F.kit("badgecam", cd + 0.75, co + cl / 2 - 0.25, "out");
      C.light(C.dep / 2, 0, 0.16, Math.min(3, 2 * C.half - 1.5));
    },
    // the guard room: the camera desk, lockers, a table to sit at
    guard: function (C) {
      const P = C.K.P;
      const u = C.dep * 0.55;
      for (const e of [-0.8, 0.8]) C.F.kit("console", u + e, C.sd * (C.half - 0.5), C.sd > 0 ? "+" : "-", { v: e < 0 ? 1 : 5 });
      for (const e of [-0.8, 0.8]) {
        const p = C.A.at(u + e, C.sd * (C.half - 1.45));
        if (!C.h.clear(p.x, p.z, 0.4)) continue;
        C.K.taskChair(C.h, p.x, C.y, p.z, C.sd * C.A.tx, C.sd * C.A.tz);
        if (e < 0) C.anchors.push({ x: C.h.ox + p.x, y: C.y, z: C.h.oz + p.z, face: C.sd > 0 ? C.yE : C.yW, lx: p.x, lz: p.z, kind: "seat", cushionH: 0.45, floorBelow: 0 });
      }
      lockerBank(C, "far", -C.sd * 0.4, 5);
      C.put("table", C.dep * 0.35, -C.sd * (C.half - 1.7), C.yS, { len: 1.3, deep: 0.8, seats: 2 });
      C.post(1.4, -C.sd * Math.min(1.2, C.half - 0.9), C.yS);
      C.light(C.dep / 2, 0, Math.min(3, C.dep - 2), 0.16);
    },
    // the mail and package room: the scanner, a sorting table, pigeonholes
    mail: function (C) {
      const P = C.K.P, FED = C.K.FED;
      const tl = Math.min(2.6, 2 * C.half - 3), td = C.dep * 0.5;
      C.F.kit("packtable", td + 0.4, 0, "out", { len: tl });
      // the package scanner by the door, its operator between it and the wall
      C.F.kit("scanner", 2.4, -C.sd * Math.min(C.half - 1.2, 2.6), C.sd > 0 ? "+" : "-");
      C.put("shelf", C.dep - 0.32, C.sd * 0.6, C.yS, { len: Math.min(3.0, 2 * C.half - 2.4), m: 0.2 });
      cabinet(C, C.sd > 0 ? "e" : "w", C.dep * 0.45, 3);
      C.post(td + 1.6, 0, C.yS, "clerk", "stand");
      C.light(C.dep / 2, 0, Math.min(3, C.dep - 2), 0.16);
    },
    // an interview room: a table bolted down, three chairs, the dark window
    interview: function (C) {
      const P = C.K.P;
      C.put("table", C.dep * 0.55, 0, C.yS, { len: 1.3, deep: 0.8, seats: 3 });
      const W = onWall(C, C.sd > 0 ? "e" : "w");
      W(C.dep * 0.55, 0.03, 1.0, 1.7, 1.0, 0.04, P.bezel);
      W(C.dep * 0.55, 0.055, 1.05, 1.6, 0.9, 0.012, P.glow);
      C.light(C.dep * 0.55, 0, 1.6, 0.16);
    },
    // the evidence room: an intake counter at the door, bagged boxes on racks behind it
    evidence: function (C) {
      const cl = Math.max(1.6, 2 * C.half - 2.6);
      C.put("counter", 2.5, C.sd * 0.9, C.yS, { len: cl, deep: 0.6 });
      const n = Math.max(1, Math.min(3, Math.floor((2 * C.half - 1.0) / 1.5)));
      let left = 4;
      for (let i = 0; i < n && left > 0; i++) left -= racks(C, -(n - 1) * 0.75 + i * 1.5, 3.9, C.dep - 0.4, Math.min(left, 2));
      C.B(2.5, C.sd * 0.9, 0.92, cl - 0.1, 1.1, 0.03, C.K.FED.frost);                     // the screen on the counter
      C.light(C.dep / 2, 0, Math.min(3, C.dep - 2), 0.16);
    },
    // the library: cases on the side walls, a reading table
    library: function (C) {
      const len = Math.min(2.4, (C.dep - 2.0) / 2), n = Math.max(1, Math.min(2, Math.floor((C.dep - 1.6) / (len + 0.1))));
      for (let i = 0; i < n; i++) for (const s of [-1, 1])
        C.put("shelf", C.dep - 0.6 - len / 2 - i * (len + 0.1), s * (C.half - 0.32), s > 0 ? C.yW : C.yE, { len: len, h: 2.2, m: 0.2 });
      const tb = C.put("table", C.dep * 0.5, 0, C.dep >= 2 * C.half ? Math.atan2(-C.A.nz, C.A.nx) : C.yS, { len: 2.0, deep: 1.0, seats: 4 });
      if (tb) C.seat(tb, 1);
      C.light(C.dep / 2, 0, Math.min(3, C.dep - 2), 0.16);
    },
    // a training room: tables in rows facing the screen, a lectern
    training: function (C) {
      const K = C.K;
      const rows = Math.max(1, Math.min(2, Math.floor((C.dep - 3.4) / 1.7))), cols = Math.max(1, Math.min(2, Math.floor((2 * C.half - 1.4) / 2.5)));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const d = C.dep - 3.0 - r * 1.7, l = -(cols - 1) * 1.25 + c * 2.5;
        C.F.kit("foldtable", d, l, "out", { len: 1.9 });
        for (const e of [-0.45, 0.45]) { const ch = C.put("chair", d - 0.62, l + e, C.yN, { m: 0.2, keep: 0.3 }); if (r === 0 && c === 0 && e > 0) C.seat(ch, 0); }
      }
      screen(C, "far", 0, Math.min(3.0, 2 * C.half - 2), 1.4);
      C.F.kit("lectern", C.dep - 1.2, C.sd * Math.min(C.half - 1.0, 2.2), "out");
      for (const q of [-0.5, 0.5]) C.light(C.dep / 2, q * C.half, Math.min(4, C.dep - 2.4), 0.16);
    },
    // a laboratory: benches on two walls, an island, a fume cupboard
    lab: function (C) {
      const P = C.K.P;
      const fw = Math.min(2 * C.half - 1.2, 6);
      stood(C, "far", "labbench", 0, 0.02, { len: fw });
      stood(C, "far", "fumehood", -fw / 2 + 0.7, 0.03, { up: 0.9 });
      for (let i = 0; i < 2; i++) stood(C, "far", "microscope", fw / 2 - 1.2 - i * 0.8, 0.36, { up: 0.9 });
      const il = Math.min(3.0, C.dep - 4.6);
      if (il > 1.6) {
        C.F.kit("labbench", C.dep * 0.45, 0, "+", { len: il, island: true });
        for (const e of [-1, 1]) { const st = C.put("stool", C.dep * 0.45, e * 1.05, e > 0 ? C.yW : C.yE, { m: 0.2 }); if (e > 0) C.seat(st, 0); }
        C.F.kit("glassware", C.dep * 0.45 + 0.2, 0.32, "+", { up: 0.9 });
        C.F.kit("microscope", C.dep * 0.45 - 0.5, -0.32, "-", { up: 0.9 });
      }
      cabinet(C, C.sd > 0 ? "e" : "w", C.dep * 0.4, 3);
      for (const q of [-0.5, 0.5]) C.light(C.dep / 2, q * C.half, Math.min(4, C.dep - 2.4), 0.16);
    },
    // the plant room: the air handler, its duct, the switchgear
    plant: function (C) {
      const FED = C.K.FED;
      const al = Math.min(2.6, C.dep - 3);
      C.F.kit("airhandler", C.dep - 0.9 - al / 2, 0, "out", { len: al });
      C.B(C.dep - 0.9 - al / 2, 0, 2.05, 0.7, C.ceil - 2.1, 0.6, FED.steel);
      for (let i = 0; i < 3; i++) stood(C, C.sd > 0 ? "e" : "w", "switchgear", 1.6 + i * 0.81, 0.02, { v: i });
      C.light(C.dep / 2, 0, Math.min(2.4, C.dep - 2), 0.16);
    },
    // the arrival hall of a staff building: the desk beside the way in, a place to wait
    lobby: function (C) {
      const FED = C.K.FED;
      C.F.rug(1.9, C.gl, 4.4, 3.0, FED.mat, FED.matEdge, 0.12);
      const dk = C.put("desk", Math.min(C.dep - 1.8, 5.6), C.gl + 3.6, C.yW, { len: 2.2, deep: 0.8, tone: "exec" });
      C.seat(dk, 0, "clerk");
      // card readers either side of the way through
      for (const e of [-1, 1]) C.F.kit("cardpost", Math.min(C.dep - 0.6, 6.4), C.gl + e * 1.5, "out");
      C.put("sofa", 3.0, C.gl - 4.6, C.yE, { len: 2.2 });
      C.put("coffee", 3.0, C.gl - 3.3, 0, {});
      C.F.standard(1.0, C.gl - 2.6, -1);
      C.F.standard(1.0, C.gl + 2.6, 1);
      plant(C, 0.8, -C.half + 0.8, 1.0); plant(C, 0.8, C.half - 0.8, 1.0);
      C.post(Math.min(C.dep - 1.0, 5.2), C.gl - 1.9, C.yS);
      C.post(Math.min(C.dep - 1.0, 5.2), C.gl + 1.9, C.yS);
      for (const q of [-0.5, 0.5]) C.light(C.dep / 2, q * C.half, 0.16, Math.min(3, C.half - 1));
    },
    // the commons in the middle of an office floor: a pantry wall, tables, a sofa
    commons: function (C) {
      const P = C.K.P;
      stood(C, "w", "pantry", C.dep / 2, 0.02, { len: Math.min(4.8, C.dep - 2.8) });
      const tb = C.put("table", C.dep * 0.32, 1.6, C.yE, { len: 1.5, deep: 0.85, seats: 4 });
      if (tb) C.seat(tb, 0);
      C.put("table", C.dep * 0.68, 1.6, C.yE, { len: 1.5, deep: 0.85, seats: 4 });
      C.put("sofa", C.dep * 0.5, C.half - 0.75, C.yW, { len: 2.2, m: 0.25 });
      C.put("coffee", C.dep * 0.5, C.half - 2.0, 0, {});
      C.light(C.dep / 2, 0, Math.min(5, C.dep - 3), 0.16);
    },
  };

  /* ---- CORRIDORS, PASSAGES, THE STAIR BAY ----------------------------------- */
  function dressCorr(PF, R, anchors) {
    const F = PF.F, K = PF.K, P = K.P, lat = (R.t1 - R.t0) >= (R.d1 - R.d0);
    const dm = (R.d0 + R.d1) / 2, tm = (R.t0 + R.t1) / 2, len = lat ? R.t1 - R.t0 : R.d1 - R.d0, wid = lat ? R.d1 - R.d0 : R.t1 - R.t0;
    const n = Math.max(1, Math.round(len / 7.5));
    for (let i = 0; i < n; i++) {
      const u = (lat ? R.t0 : R.d0) + len * (i + 0.5) / n;
      lightAt(PF, lat ? PF.at(dm, u) : PF.at(u, tm), lat ? 0.16 : 1.6, lat ? 1.6 : 0.16);
    }
    if (R.kind !== "corr" || len < 22) return;
    // two posts along a long corridor, backs to a wall, watching along it
    for (const f of [0.28, 0.72]) {
      const u = (lat ? R.t0 : R.d0) + len * f, off = wid / 2 - 0.5;
      const d = lat ? dm + off : u, t = lat ? u : tm + off;
      const face = lat ? Math.atan2(-PF.n.x, -PF.n.z) : Math.atan2(-PF.td.x, -PF.td.z);
      K.anchorAt(PF.A, anchors, d, PF.s * t, face, "guard", "foldarms");
    }
    // a plant where the corridor ends at a window
    const F2 = CBZ.furnish;
    if (F2 && F2.planter && R.plant) for (const end of [h01(PF.h.ox + R.d0, PF.h.oz + R.t0, 0xF1A + PF.k) < 0.5 ? 0 : 1]) {
      const u = lat ? (end ? R.t1 : R.t0) : (end ? R.d1 : R.d0);
      const atFacade = lat ? Math.abs(Math.abs(u) - PF.U) < 0.1 : (u < 0.1 || u > PF.V - 0.1);
      if (!atFacade) continue;
      const q = lat ? PF.at(dm + wid / 2 - 0.55, u + (end ? -0.7 : 0.7)) : PF.at(u + (end ? -0.7 : 0.7), tm + wid / 2 - 0.55);
      if (!PF.h.clear(q.x, q.z, 0.4) || doorKept(PF.h, PF.y, q.x, q.z, 0.3)) continue;
      try { F2.planter(q.x, PF.y, q.z, 0, { box: K.boxOf(PF.h), ox: PF.h.ox, oz: PF.h.oz, kind: "tree", s: 0.9 }); } catch (e) {}
    }
  }
  function dressStair(PF, R, anchors) {
    const F = PF.F, K = PF.K, P = K.P, c = PF.core;
    // the pocket beside the core: a bench, the floor's directory on the wall, a plant
    const t0 = R.t0 + 0.15, t1 = c ? c.t0 - 0.3 : R.t1 - 0.3, d0 = c ? Math.max(R.d0, c.d0 - 0.2) : R.d0, d1 = R.d1 - 0.2;
    if (t1 - t0 > 1.4 && d1 - d0 > 3) {
      const tm = t0 + 0.4, dm = (d0 + d1) / 2;
      bench(F, PF.A, PF.h, PF.y, dm, PF.s * tm, true, Math.atan2(PF.td.x, PF.td.z));
      F.B(PF.at(dm + 1.9, R.t0 + 0.1), 1.0, 0.03, 1.1, 0.9, P.bezel, { edge: -0.3 });
      F.B(PF.at(dm + 1.9, R.t0 + 0.12), 1.05, 0.012, 1.0, 0.8, P.worktop, { edge: -0.3, print: "plan" });
      const q = PF.at(d1 - 0.6, (t0 + t1) / 2);
      if (CBZ.furnish && CBZ.furnish.planter && PF.h.clear(q.x, q.z, 0.4)) {
        try { CBZ.furnish.planter(q.x, PF.y, q.z, 0, { box: K.boxOf(PF.h), ox: PF.h.ox, oz: PF.h.oz, kind: "tree", s: 1.0 }); } catch (e) {}
      }
      lightAt(PF, PF.at(dm, (t0 + t1) / 2), Math.min(3, d1 - d0 - 1), 0.16);
      // the post that watches the way up
      K.anchorAt(PF.A, anchors, d0 + 1.0, PF.s * ((t0 + t1) / 2 + 0.4), Math.atan2(PF.td.x, PF.td.z), "guard", "foldarms");
    }
    lightAt(PF, PF.at(R.d0 + 0.9, (R.t0 + R.t1) / 2), 0.16, Math.min(3, R.t1 - R.t0 - 1));
  }

  /* ---- THE FLOOR'S OWN ROOM, in its bay -------------------------------------- */
  function runBlock(PF, R, anchors) {
    const K = PF.K, P = K.P, FED = K.FED, F0 = PF.F, e = R.subEdge;
    // a room of screens has no windows: a lining wall inside the facade
    const lined = R.line || null;
    if (lined) for (const ed of lined) {
      const lat = ed.charAt(0) === "d";
      const facade = ed === "d0" ? R.d0 < E : ed === "d1" ? R.d1 > PF.V - E : ed === "t0" ? R.t0 < -PF.U + E : R.t1 > PF.U - E;
      if (!facade) continue;
      const c = ed === "d0" ? 0.14 : ed === "d1" ? PF.V - 0.14 : ed === "t0" ? -PF.U + 0.14 : PF.U - 0.14;
      const a = lat ? R.t0 : R.d0, b = lat ? R.t1 : R.d1;
      F0.B(lat ? PF.at(c, (a + b) / 2) : PF.at((a + b) / 2, c), 0, lat ? b - a : 0.12, PF.ceil, lat ? 0.12 : b - a, P.wall, { solid: true, edge: 0 });
      F0.partition(lat ? function (u) { return PF.at(c, u); } : function (u) { return PF.at(u, c); }, [[a, b]], null, 0.12);
    }
    const rect = innerRect(PF, R, lined);
    const door = R.sub === "securitylobby" && PF.b.localDoor ? PF.b.localDoor : doorOf(PF, R, e, R.subC);
    let out = null;
    try { out = K.rooms[R.sub](rect, PF.h, { door: door, sub: true, noShell: true }); }
    catch (err) { if (window.console) console.error("[gov federal] room " + R.sub, err); }
    if (out && out.anchors) for (const a of out.anchors) anchors.push(a);
    // THE STRIP IN FRONT of the room's own front wall: its ceiling, light, and what waits there
    const C = roomCtx(PF, R, anchors, e, R.subC, rect), dep = C.dep, half = C.half;
    const dl = Math.max(-half + 1.6, Math.min(half - 1.6, C.gl));
    let D0 = 0;
    if (R.sub === "opscenter") D0 = Math.max(2.4, Math.min(5.0, dep - 17));
    else if (R.sub === "briefingroom") D0 = Math.max(4.5, dep - 13.5);
    else if (R.sub === "directorsuite") D0 = Math.max(2.6, Math.max(7.0, dep - 9.0) - 7.5);
    if (D0 > 1.2) {
      // the room's own cross walls stop 0.3 m short of the bay's sides: close them
      const cap = R.sub === "opscenter" ? 30 : R.sub === "briefingroom" ? 15 : 16, wh = Math.min(2 * half - 0.6, cap) / 2;
      const cross = R.sub === "directorsuite" ? [D0, Math.max(7.0, dep - 9.0)] : [D0];
      if (half + 0.3 - wh > 0.05 && half + 0.3 - wh < 1.5) for (const dd of cross) for (const sg of [-1, 1])
        { C.B(dd, sg * (wh + half + 0.3) / 2, 0, half + 0.3 - wh, PF.ceil, T, P.wall, { solid: true, edge: -0.5 }); C.F.partition(function (u) { return C.A.at(dd, sg * u); }, [[wh, half + 0.3]], null, T); }
      C.B(D0 / 2, 0, PF.ceil - 0.085, 2 * half, 0.025, D0 - 0.1, FED.ceilTile, { edge: -0.5 });
      { const p = C.A.at(0.05, -half), q = C.A.at(D0 - 0.05, half); C.F.tiles({ x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), z0: Math.min(p.z, q.z), z1: Math.max(p.z, q.z) }, false); }
      for (const q of [-0.5, 0.5]) C.light(D0 / 2, q * half, 0.16, Math.min(3, half - 1));
      const far = dl > 0 ? -1 : 1;                       // the side of the strip away from the door
      if (R.sub === "opscenter") {
        // phones stay outside: a bank of small lockers on the wall, a bench, the lamp over the doors
        if (D0 > 2.0) C.F.kit("cubbies", D0 - 0.08, dl + far * Math.min(half - 2.6, 6.0), "out");
        if (D0 > 3.0) bench(C.F, C.A, C.h, C.y, D0 - 0.5, dl - far * Math.min(half - 2.2, 5.0), false, C.yS);
        C.B(D0 - 0.14, dl, 2.45, 0.5, 0.14, 0.1, 0xb43a32);
        C.post(D0 - 1.0, dl + 1.7, C.yS); C.post(D0 - 1.0, dl - 1.7, C.yS);
      } else if (R.sub === "directorsuite") {
        // the Director's waiting room: his receptionist, the sofas, the standards
        if (D0 > 3.6) {
          const rd = C.put("desk", D0 - 1.7, dl + far * Math.min(half - 2.2, 4.6), C.yS, { len: 2.0, deep: 0.8, tone: "exec" });
          C.seat(rd, 0, "clerk");
          const sl = Math.max(-half + 2.4, Math.min(half - 2.4, dl - far * 4.4));
          C.put("sofa", D0 - 0.9, sl, C.yS, { len: 2.2, tone: "exec", m: 0.25 });
          C.put("coffee", D0 - 2.1, sl, 0, {});
          C.put("armchair", D0 - 2.1, sl - far * 1.5, far > 0 ? C.yE : C.yW, { tone: "exec" });
        }
        C.F.standard(D0 - 0.6, dl - 1.9, -1);
        C.F.standard(D0 - 0.6, dl + 1.9, 1);
        C.F.rug(D0 / 2, dl, 3.0, Math.max(1.2, D0 - 1.0), 0x3a4f78, 0xa8976a, 0.2);
      } else if (R.sub === "briefingroom") {
        const sl = dl + (dl > 0 ? 3.6 : -3.6);
        if (D0 > 5.5 && Math.abs(sl) < half - 1.4) { C.put("credenza", D0 - 0.5, sl, C.yS, { len: 2.0, m: 0.25 }); plant(C, D0 - 0.7, sl + (dl > 0 ? 1.6 : -1.6), 0.9); }
        C.post(D0 - 1.0, dl + 1.4, C.yS);
      }
    }
  }

  /* ---- THE PLANS -------------------------------------------------------------
     t is metres along the entrance facade with the stair core at +t. Recipes
     read from -t to +t unless a strip is flagged as running outward. */
  // THE DEEP SLAB (the Bureau): rooms | corridor | core | corridor | rooms
  const SLAB = {
    securitylobby: {
      frA: "team:15 office:6 conf:8 team:11.1", frB: "lockers:8 office:6 team:15 store:12.1",
      inA: "mail:12b", inB: "files:12b", midA: "wc:6 wc:6b break:12.8", midB: "server:8b plant:8 store:8.8b",
      endA: "store:8", endB: "files:8",
      br: "team:17 office:6 conf:9 team:17 training:15 evidence:12 interview:5.5 interview:5.5 team:17 lockers:11.2",
    },
    opscenter: {
      fr: "office:6 team:16 conf:9 team:17 exec:11 conf:10g team:17 office:6 team:16 library:15.2",
      inA: "server:12", inB: "conf:12", midA: "wc:6 wc:6b files:10.5", midB: "break:11 store:11.5b",
      endA: "store:8", endB: "plant:8",
      brA: "team:17 office:6 team:16 lockers:8.3", brB: "team:16 office:6 office:6 team:11.3",
    },
    briefingroom: {
      fr: "team:16 office:6 training:16 conf:9g exec:11 team:17 library:12 office:6 team:16 conf:14.2",
      inA: "conf:12", inB: "files:12b", midA: "wc:6 wc:6b break:9 store:8b", midB: "server:8b plant:9 store:12",
      endA: "files:8", endB: "store:8",
      brA: "team:17 office:6 team:16 interview:5.4 interview:5.4", brB: "team:16 conf:9 office:6 team:14.8",
    },
    directorsuite: {
      frA: "exec:11 office:7 conf:10g team:14 library:11.3", frB: "exec:11 office:7 office:7 conf:10 team:18.3",
      inA: "conf:12gb", inB: "break:12b", midA: "wc:6 wc:6b files:8 store:8.5b", midB: "server:9b plant:9.5 store:10",
      endA: "store:8", endB: "files:8",
      br: "office:7 exec:11 team:17 conf:10 team:17 exec:11 office:7 team:17 office:7 team:11.2",
    },
    fedoffices: [{
      fr: "team:17 office:6 interview:5.5 interview:5.5 evidence:11 team:17 conf:9 team:17 office:6 team:17 lockers:12.2",
      inA: "conf:13", inB: "files:13b", midA: "wc:6 wc:6b break:8 store:8.8b", midB: "server:9b plant:9.8 store:10",
      endA: "store:8", endB: "files:8",
      br: "team:17 office:6 team:17 conf:9 training:15 team:17 office:6 evidence:11 team:17.2",
    }, {
      fr: "office:6 team:17 library:12 conf:9g office:6 exec:11 team:17 office:6 conf:9 team:17 team:13.2",
      inA: "training:13", inB: "conf:13b", midA: "wc:6 wc:6b files:9 plant:7.8b", midB: "break:10 store:9.4b store:9.4",
      endA: "files:8", endB: "store:8",
      br: "team:17 office:6 exec:11 conf:9 team:17 library:11 team:17 training:15 team:12.2",
    }],
  };
  function plan5(PF, name) {
    const U = PF.U, V = PF.V, a = Math.min(8.8, V * 0.27), cw = 2.4, dF = a, dC0 = a + cw, dC1 = V - a - cw, dB = V - a, regs = [];
    let S = SLAB[name];
    if (!S || U < 45) return null;
    if (Array.isArray(S)) S = S[(PF.k >> 1) % S.length];
    const sb = U - 8;                                              // the stair bay's inner edge
    const hb = name === "securitylobby" ? 12 : name === "opscenter" ? 14.3 : name === "briefingroom" ? 7.8 : name === "directorsuite" ? 8.3 : 0;
    const front = name === "securitylobby" || name === "directorsuite", back = name === "opscenter" || name === "briefingroom";
    const v = -PF.s;                                               // the lobby's waiting side (its lateral -), in t
    // the corridors, the stair bay, the cross passages
    if (front) regs.push(reg("corr", dF, dC0, -U, -hb), reg("corr", dF, dC0, hb, U)); else regs.push(reg("corr", dF, dC0, -U, U));
    if (back) regs.push(reg("corr", dC1, dB, -U, -hb), reg("corr", dC1, dB, hb, U)); else regs.push(reg("corr", dC1, dB, -U, U));
    regs.push(reg("stair", dB, V, sb, U));
    const c0 = hb || 7, p1 = hb ? hb + 12 : 20, pe = U - 10.4;
    for (const sg of [-1, 1]) {
      regs.push(sg > 0 ? reg("pass", dC0, dC1, p1, p1 + cw) : reg("pass", dC0, dC1, -p1 - cw, -p1));
      regs.push(sg > 0 ? reg("pass", dC0, dC1, pe, pe + cw) : reg("pass", dC0, dC1, -pe - cw, -pe));
      // the core band: the room beside the centre, the middle run, the end room. A is the far (-t) side.
      const A = sg < 0;
      const rng = function (x0, x1) { return sg > 0 ? [x0, x1] : [-x1, -x0]; };
      let q = rng(c0, p1); strip(regs, true, q[0], q[1], dC0, dC1, "d0", A ? S.inA : S.inB, "d1", A);
      q = rng(p1 + cw, pe); strip(regs, true, q[0], q[1], dC0, dC1, "d0", A ? S.midA : S.midB, "d1", A);
      q = rng(pe + cw, U); strip(regs, true, q[0], q[1], dC0, dC1, "d0", A ? S.endA : S.endB, "d1", A);
    }
    // the middle of the floor
    if (name === "securitylobby") {
      regs.push(reg("block", 0, dC1, -hb, hb, { sub: name, subEdge: "d0", subC: PF.doorT,
        doors: [{ e: "d1", c: -9, w: 2.4, leaf: false }, { e: "d1", c: 9, w: 2.4, leaf: false }] }));
      // the two rooms that open off the public side of the hall
      const vr = v < 0 ? [-hb - 9.5, -hb] : [hb, hb + 9.5], gr = v < 0 ? [hb, hb + 8.5] : [-hb - 8.5, -hb];
      regs.push(reg("visitor", 0, dF, vr[0], vr[1], { doors: [{ e: v < 0 ? "t1" : "t0", c: 4.2, w: 1.2, leaf: true }] }));
      regs.push(reg("guard", 0, dF, gr[0], gr[1], { doors: [{ e: v < 0 ? "t0" : "t1", c: 3.2, w: 1.2, leaf: true }] }));
      const fa = v < 0 ? [-U, -hb - 9.5] : [hb + 9.5, U], fb = v < 0 ? [hb + 8.5, U] : [-U, -hb - 8.5];
      strip(regs, true, fa[0], fa[1], 0, dF, "d1", S.frA, null, v < 0);
      strip(regs, true, fb[0], fb[1], 0, dF, "d1", S.frB, null, v > 0);
    } else if (name === "directorsuite") {
      regs.push(reg("block", 0, dC1, -hb, hb, { sub: name, subEdge: "d1", subC: 0, open: { d1: true } }));
      strip(regs, true, -U, -hb, 0, dF, "d1", S.frA, null, true);
      strip(regs, true, hb, U, 0, dF, "d1", S.frB, null, false);
    } else strip(regs, true, -U, U, 0, dF, "d1", S.fr);
    if (back) {
      regs.push(reg("block", dC0, V, -hb, hb, { sub: name, subEdge: "d0", subC: 0, open: { d0: true }, line: ["d1"] }));
      strip(regs, true, -U, -hb, dB, V, "d0", S.brA, null, true);
      strip(regs, true, hb, sb, dB, V, "d0", S.brB, null, false);
    } else strip(regs, true, -U, sb, dB, V, "d0", S.br);
    if (!hb) regs.push(reg("commons", dC0, dC1, -c0, c0));
    return regs;
  }

  // THE SHALLOW SLAB (the Defence pavilion, the Bureau's annex): rooms | corridor | rooms
  const SHALLOW = {
    opscenter: { fr: "team:13 office:6 conf:8 team:10.6", br: "server:8 wc:5 wc:5 files:11.6" },
    briefingroom: { fr: "office:6 team:13 exec:9 office:9.6", br: "conf:10 wc:5 wc:5 break:9.6" },
    directorsuite: { fr: "exec:10 office:7 conf:9g team:11.6", br: "conf:11g wc:5 wc:5 store:8.6" },
    fedlobby: { frA: "lab:15 office:6 lab:19.6", frB: "evidence:13 lockers:9 training:18.6",
      br: "lab:15 server:9 wc:6 wc:6 files:11 break:10 plant:9 team:21.2" },
    fedoffices: { fr: "team:16 office:6 conf:9 team:16 library:11 office:6 team:16 exec:15.2",
      br: "team:16 wc:6 wc:6 files:10 conf:10 break:10 team:17 store:12.2" },
  };
  function plan3(PF, name) {
    const U = PF.U, V = PF.V, cw = 2.4, regs = [], sb = U - 8;
    const pav = name !== "fedlobby" && name !== "fedoffices";
    const a = pav ? 9.8 : Math.min(8.6, V * 0.41), dC = a + cw;
    regs.push(reg("stair", dC, V, sb, U));
    if (name === "securitylobby") {
      // the screening hall across the middle; the corridor leaves it behind the lanes
      const hb = 11, dL = 15.9, v = -PF.s;
      regs.push(reg("block", 0, dL, -hb, hb, { sub: name, subEdge: "d0", subC: PF.doorT,
        doors: [{ e: "t0", c: a + cw / 2, w: 2.2, leaf: false }, { e: "t1", c: a + cw / 2, w: 2.2, leaf: false }] }));
      regs.push(reg("corr", a, dC, -U, -hb), reg("corr", a, dC, hb, U));
      regs.push(reg("guard", dL, V, -hb, 0, { doors: [{ e: "d0", c: -7.6, w: 1.2, leaf: true }] }));
      regs.push(reg("mail", dL, V, 0, hb, { doors: [{ e: "d0", c: 7.6, w: 1.2, leaf: true }] }));
      const vr = v < 0 ? [-hb - 9.3, -hb] : [hb, hb + 9.3];
      regs.push(reg("visitor", 0, a, vr[0], vr[1], { doors: [{ e: v < 0 ? "t1" : "t0", c: 4.2, w: 1.2, leaf: true }] }));
      if (v < 0) { strip(regs, true, -U, -hb - 9.3, 0, a, "d1", "exec:9.3"); strip(regs, true, hb, U, 0, a, "d1", "lockers:7.5 office:5.5 office:5.6"); }
      else { strip(regs, true, hb + 9.3, U, 0, a, "d1", "exec:9.3"); strip(regs, true, -U, -hb, 0, a, "d1", "office:5.6 office:5.5 lockers:7.5"); }
      strip(regs, true, -U, -hb, dC, V, "d0", "files:9.6 conf:9");
      strip(regs, true, hb, sb, dC, V, "d0", "wc:5.3 wc:5.3");
      return regs;
    }
    const S = SHALLOW[name];
    if (!S) return null;
    if (pav) {
      // the floor's room takes the far end of the building, across its whole depth
      const tb = -8, cm = a + cw / 2;
      const door = [{ e: "t1", c: cm, w: cw, leaf: false }];
      if (name === "opscenter") regs.push(reg("block", 0, V, -U, tb, { sub: name, subEdge: "t1", subC: cm, doors: door, line: ["d0", "d1", "t0"] }));
      else {
        const dS = name === "briefingroom" ? 15.6 : 16.6;
        regs.push(reg("block", 0, dS, -U, tb, { sub: name, subEdge: "t1", subC: cm, doors: door, line: name === "briefingroom" ? ["t0"] : null }));
        regs.push(reg("conf", dS, V, -U, tb, { doors: [{ e: "d0", c: tb - 3.2, w: 1.2, leaf: true }] }));
      }
      regs.push(reg("corr", a, dC, tb, U));
      strip(regs, true, tb, U, 0, a, "d1", S.fr);
      strip(regs, true, tb, sb, dC, V, "d0", S.br);
      return regs;
    }
    regs.push(reg("corr", a, dC, -U, U));
    if (name === "fedlobby") {
      regs.push(reg("lobby", 0, a, -7, 7, { open: { d1: true } }));
      strip(regs, true, -U, -7, 0, a, "d1", S.frA, null, true);
      strip(regs, true, 7, U, 0, a, "d1", S.frB);
    } else strip(regs, true, -U, U, 0, a, "d1", S.fr);
    strip(regs, true, -U, sb, dC, V, "d0", S.br);
    return regs;
  }

  // THE BLOCK (the Bureau's wing): rooms on all four sides, a ring corridor, a core
  const RING = [
    { fl: "guard", fc: "lobby", frt: "office", left: "lockers:10 team:17.2", right: "store:9 team:16", coreL: "wc:6 break:16.8", coreR: "wc:6 files:16.8", bl: "plant", br: "office" },
    { fl: "team", fc: "conf", frt: "team", left: "office:6.5 office:6.5 team:14.2", right: "exec:10 team:15", coreL: "wc:6 files:16.8", coreR: "wc:6 conf:9 store:7.8", bl: "team", br: "office" },
    { fl: "exec", fc: "library", frt: "office", left: "team:15 conf:12.2", right: "office:6.5 training:18.5", coreL: "wc:6 server:8 store:8.8", coreR: "wc:6 interview:5.6 interview:5.6 files:5.6", bl: "evidence", br: "office" },
    { fl: "office", fc: "team", frt: "office", left: "training:15 office:12.2", right: "team:14 conf:11", coreL: "wc:6 plant:8 break:8.8", coreR: "wc:6 files:16.8", bl: "lockers", br: "office" },
  ];
  function planRing(PF, name) {
    const U = PF.U, V = PF.V, fb = 8, cw = 2.2, regs = [];
    const ro = U - fb, ri = ro - cw, dB = V - fb;
    if (ri < 4 || dB - fb - 2 * cw < 8) return null;
    const S = name === "fedlobby" ? RING[0] : RING[1 + ((PF.k + 2) % 3)];
    regs.push(reg("corr", fb, fb + cw, -ro, ro), reg("corr", dB - cw, dB, -ro, U));
    regs.push(reg("corr", fb + cw, dB - cw, -ro, -ri), reg("corr", fb + cw, dB - cw, ri, ro));
    regs.push(reg("stair", dB, V, ro, U));
    // the front band: a room in each corner, the lobby (or a room) between them
    const leafOf = function (k) { return !OPEN_KINDS[k]; };
    const dr = function (k, c) { return [{ e: "d1", c: c, w: leafOf(k) ? 1.2 : 1.8, leaf: leafOf(k) }]; };
    regs.push(reg(S.fl, 0, fb, -U, -7, { doors: dr(S.fl, -8.3) }));
    regs.push(reg(S.frt, 0, fb, 7, U, { doors: dr(S.frt, 8.3) }));
    if (S.fc === "lobby") regs.push(reg("lobby", 0, fb, -7, 7, { open: { d1: true } }));
    else if (S.fc === "conf") regs.push(reg("conf", 0, fb, -7, 7, { doors: [{ e: "d1", c: 0, w: 1.4, leaf: false }], glass: "d1" }));
    else regs.push(reg(S.fc, 0, fb, -7, 7, { doors: dr(S.fc, 0) }));
    // the side bands, the core, the back band
    strip(regs, false, fb, dB, -U, -ro, "t1", S.left);
    strip(regs, false, fb, dB - cw, ro, U, "t0", S.right);
    strip(regs, false, fb + cw, dB - cw, -ri, 0, "t0", S.coreL);
    strip(regs, false, fb + cw, dB - cw, 0, ri, "t1", S.coreR);
    regs.push(reg(S.bl, dB, V, -U, 0, { doors: [{ e: "d0", c: -4.6, w: leafOf(S.bl) ? 1.2 : 1.8, leaf: leafOf(S.bl) }] }));
    regs.push(reg(S.br, dB, V, 0, ro, { doors: [{ e: "d0", c: ro / 2, w: leafOf(S.br) ? 1.2 : 1.8, leaf: leafOf(S.br) }] }));
    return regs;
  }

  /* ---- WHAT IS PUT UP IN THE CORRIDORS -----------------------------------------
     The name by every door, and along the walls between the doors what a ministry has there: framed pictures, a board of notices, a fire point,
     a bench now and then. All of it goes in the floor's book and is drawn with the rooms' finishes (city/fitout_rooms.js MARKS, painting). */
  const NAMES = { team: "bullpen", office: "office", exec: "private", conf: "meeting", files: "records", library: "library", lab: "lab", server: "server", wc: "wc", training: "training", break: "breakroom", store: "stores", plant: "plant", evidence: "evidence", lockers: "lockers", interview: "interview", mail: "sorting", guard: "security", visitor: "enquiries" };
  const HUNG = { agency: ["pic", "fire", "", "notice", "bench", "", "pic", "wanted", "", "pic"], army: ["pic", "fire", "bench", "notice", "pic", ""], chief: ["face", "bench", "", "face", "fire", "", "pic"], lobby: ["face", "face", "bench"] };
  function marks(PF, regs, name) {
    const K = PF.K, book = K.book && K.book(); if (!book || !book.pics) return;
    const army = PF.V < 30 && name !== "fedlobby" && name !== "fedoffices", M = book.marks || (book.marks = []), SIDE = { d0: ["d1", 1], d1: ["d0", -1], t0: ["t1", 1], t1: ["t0", -1] }; const left = { fire: 4, notice: 3, wanted: 2, bench: 8 }; let n = Math.floor(h01(PF.h.ox, PF.h.oz, 0xC0 + PF.k) * 6);
    for (const C of regs) {
      const lobby = C.kind === "block" && C.sub === "securitylobby"; if (C.kind !== "corr" && C.kind !== "pass" && !lobby) continue;
      for (const e of ["d0", "d1", "t0", "t1"]) {
        const c = C[e], lat = e[0] === "d", s = SIDE[e][1], opp = SIDE[e][0], a0 = lat ? C.t0 : C.d0, a1 = lat ? C.t1 : C.d1, wide = lat ? C.d1 - C.d0 : C.t1 - C.t0;
        if (lat ? c < E || c > PF.V - E : Math.abs(c) > PF.U - E) continue;
        const at = function (u, off) { return lat ? PF.at(c + s * off, u) : PF.at(u, c + s * off); }, N = lat ? PF.n : PF.td, nx = N.x * s, nz = N.z * s, face = T / 2 + 0.018, shut = [], kept = [];
        const put = function (k, u, o) { const p = at(u, face); M.push(Object.assign({ k: k, x: p.x, z: p.z, nx: nx, nz: nz }, o)); };
        // the stretches of it that are a wall, and the doors in them
        for (const R of regs) {
          if (R === C || Math.abs(R[opp] - c) > E) continue; const q0 = Math.max(a0, lat ? R.t0 : R.d0), q1 = Math.min(a1, lat ? R.t1 : R.d1); if (q1 - q0 < 0.1) continue;
          if (needWall(R, opp, C, e) && R.glass !== opp && C.glass !== e && !R.line) shut.push([q0, q1]);
          for (const D of R.doors) if (D.e === opp) {
            kept.push([D.c - D.w / 2 - 0.62, D.c + D.w / 2 + 0.62]); let w = NAMES[R.kind]; if (w === "bullpen" && army) w = "planning"; if (!w || R.glass === opp || D.c < a0 || D.c > a1) continue;
            const g = D.c + D.w / 2 + 0.38 < q1 - 0.2 ? 1 : -1, u = D.c + g * (D.w / 2 + 0.38); if (u > q0 + 0.2 && u < q1 - 0.2) put("sign", u, { n: w });
          }
        }
        for (const D of C.doors) if (D.e === e) kept.push([D.c - D.w / 2 - 0.62, D.c + D.w / 2 + 0.62]);
        if (lobby) { const DB = Math.min(C.d1 - C.d0 - 7.2, 11.5); if (!lat) kept.push([DB - 0.5, DB + 0.7], [0, 0.8]); }
        // (the men posted along a long corridor stand with their backs to this side of it)
        if (C.kind === "corr" && a1 - a0 >= 22 && s < 0) for (const q of [0.28, 0.72]) { const u = a0 + (a1 - a0) * q; kept.push([u - 0.55, u + 0.55]); }
        shut.sort(function (p, q) { return p[0] - q[0]; }); const runs = []; for (const q of shut) { const L = runs[runs.length - 1]; if (L && q[0] - L[1] < 0.05) L[1] = Math.max(L[1], q[1]); else runs.push(q.slice()); }
        kept.sort(function (p, q) { return p[0] - q[0]; });
        for (const q of runs) {
          let u = q[0] + 0.25; const free = []; for (const k of kept.concat([[q[1] - 0.25, 1e9]])) { if (k[0] > u) free.push([u, Math.min(k[0], q[1] - 0.25)]); u = Math.max(u, k[1]); }
          for (const g of free) for (const v of PF.F.clearRuns(g[0], g[1], function (z) { return at(z, 0.5); })) {
            const len = v[1] - v[0]; if (len < (lobby ? 1.1 : 1.6)) continue; const many = Math.max(1, Math.round(len / (lobby ? 3.2 : 4.8)));
            for (let i = 0; i < many; i++) {
              const L = lobby ? HUNG.lobby : name === "directorsuite" ? HUNG.chief : army ? HUNG.army : HUNG.agency, x = v[0] + (i + 0.5) * len / many, room = Math.min(len / many, 2 * Math.min(x - v[0], v[1] - x)); let k = L[n++ % L.length];
              if (!k) continue;
              if (k === "bench" && (room < 1.7 || wide < 2.2)) k = "pic"; if (left[k] != null && left[k]-- <= 0) k = "pic";
              if (k === "notice" || k === "wanted" || k === "fire") { put(k, x); continue; }
              if (k === "bench") { const p = at(x, T / 2 + 0.3); book.furn.push({ n: "bench", x: p.x, z: p.z, yaw: Math.atan2(nx, nz), o: { len: 1.5, back: false, tone: { wood: 0x6e4830 } } }); }
              const tall = k === "face", p = at(x, T / 2 + 0.02); book.pics.push({ x: p.x, z: p.z, y: PF.y + (k === "bench" ? 1.78 : 1.66), nx: nx, nz: nz, w: tall ? 0.78 : Math.min(1.25, room - 0.2), h: tall ? 1.02 : Math.min(0.92, (room - 0.2) * 0.74), f: name === "directorsuite" ? 0 : 1 });
            }
          }
        }
      }
    }
  }

  /* ---- THE ENTRY -------------------------------------------------------------- */
  function plan(name, r, h, opts, K) {
    if (CBZ.CONFIG && CBZ.CONFIG.GOV_FEDERAL_PLAN === false) return null;
    if (!K || !K.fedFrame || !K.rooms || !h || !h.b || typeof h.b.lbox !== "function") return null;
    const PF = plate(K, r, h);
    if (!PF) return null;
    const W = 2 * PF.U, D = PF.V;
    let regs = null;
    if (W >= 56 && D >= 30) regs = plan5(PF, name);
    else if (W >= 56 && D >= 19.5) regs = plan3(PF, name);
    else if (W >= 30 && D >= 38) regs = planRing(PF, name);
    if (!regs || !regs.length) return null;
    const anchors = [];
    K.shell(h, PF.R, false, 0);
    buildWalls(PF, regs);
    // the floors and the walls' looks, in the floor's book (its own room writes its own)
    for (const R of regs) {
      let f = FINISH[R.kind]; if (!f) continue;
      if (name === "directorsuite" && f[0] === "corridor") f = ["navy", "director"];
      const g = FREE[R.kind] ? function () { return 0; } : function (facade) { return facade ? 0 : T / 2; };
      const q = [R.d0 + g(R.d0 < E), R.d1 - g(R.d1 > PF.V - E), R.t0 + g(R.t0 < -PF.U + E), R.t1 - g(R.t1 > PF.U - E)];
      PF.F.lay(q[0], q[1], PF.s * q[2], PF.s * q[3], f[0], f[1]);
    }
    // the floor's own room first: its guards are the floor's first posts
    for (const R of regs) if (R.kind === "block") { try { runBlock(PF, R, anchors); } catch (e) { if (window.console) console.error("[gov federal] block", e); } }
    // one plant on the floor's longest corridor, where it ends at a window
    let longest = null;
    for (const R of regs) if (R.kind === "corr" && (!longest || (R.t1 - R.t0) + (R.d1 - R.d0) > (longest.t1 - longest.t0) + (longest.d1 - longest.d0))) longest = R;
    if (longest) longest.plant = true;
    for (const R of regs) {
      if (R.kind === "block") continue;
      ceilOver(PF, R.d0, R.d1, R.t0, R.t1, false);
      try {
        if (R.kind === "corr" || R.kind === "pass") dressCorr(PF, R, anchors);
        else if (R.kind === "stair") dressStair(PF, R, anchors);
        else if (DRESS[R.kind]) { DRESS[R.kind](R.kind === "lobby" ? roomCtx(PF, R, anchors, "d0", PF.doorT) : roomCtx(PF, R, anchors)); AUD.rooms++; }
      } catch (e) { if (window.console) console.error("[gov federal] " + R.kind, e); }
    }
    marks(PF, regs, name);
    flushLights(PF);
    AUD.floors++; AUD.anchors += anchors.length;
    return { anchors: anchors };
  }

  CBZ.govFederal = { plan: plan, audit: function () { return Object.assign({}, AUD); } };
})();
