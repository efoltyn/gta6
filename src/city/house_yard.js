/* ============================================================
   city/house_yard.js — THE HOUSE LOT: a detached house standing on its land.

   OWNER: "the houses in the game are also dumb." And: "first making all
   assets look great, and you can reuse great ones from Natural Disaster,
   like great stop signs and roads and fences and houses."

   A house reads as a house from the street and from the air because of its
   LAND: it stands back from the street behind a front yard, it has side
   yards, a driveway runs past it to a garage, a walk runs to its door, and
   the lot is bounded by a fence with a gate in it and a mailbox at the kerb.

     CBZ.houseLot.plan(o)    lot + door face + the house the street wants ->
                             where the house stands (centre, size) and where
                             its garage and its driveway go.
     CBZ.houseLot.dress(root, p)   the land round a built house, by WHO LIVES
                             THERE (p.tier, city/house_plan.js: the
                             neighbourhood's own wealth):
        poor   chain link or nothing on the street line, a carport or a bare
               drive, weeds for a border and what got left out the back
        mid    a white picket fence or a brick wall with a gate on the
               walk, shrubs and flowers under the windows, a board fence
               round the back yard, a patio with a table, a shed, a bin
        rich   a rendered wall between piers (or brick and railings) with iron
               gates, lanterns on the walk, a walled back garden with a
               pool where there is room for one, a double garage

     THE FENCES, GATE POSTS, PATHS, MAILBOX, BIN AND SHRUBS ARE THE NATURAL
     DISASTER ISLAND'S (world/island_dressing.js's own builders, asked for as
     a kit): the pointed pickets, the capped wall, the hedge. What is the
     city's own is laid with the same emitters. One vertex-coloured mesh per
     lot (one draw call), colliders for everything you could walk into.

   THE CAR. dress() says where a car stands on this lot (lot.building.garage:
   on the drive, nose to the garage door) and city/realestate.js keeps the
   owner's car there.

   Reference proportions (US suburban codes and plan guides: friscotexas.gov
   "Single-Family Front Entry Lot Layout Guidelines", ecode360 Town and
   Country MO suburban districts): front setback 6-8 m (20-25 ft), side yards
   1.5 m (5 ft) or more, a 3-6 m driveway (10-20 ft), a 1.2 m front walk, a
   1.0-1.2 m front fence or hedge, a 1.8 m privacy fence round the back yard,
   a single garage 3.6 x 6.5 m, a double 6.2 x 6.5 m.

   DETERMINISM: pure geometry plus position hashes. No rng draw anywhere.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function h01(x, z, s) {
    if (CBZ.hash01) return CBZ.hash01(x, z, s);
    const v = Math.sin(x * 12.9898 + z * 78.233 + s * 0.123) * 43758.5453;
    return v - Math.floor(v);
  }
  function shadeHex(hex, f) {
    const r = Math.max(0, Math.min(255, (((hex >> 16) & 255) * f) | 0));
    const g = Math.max(0, Math.min(255, (((hex >> 8) & 255) * f) | 0));
    const b = Math.max(0, Math.min(255, ((hex & 255) * f) | 0));
    return (r << 16) | (g << 8) | b;
  }

  const HL = {};
  // the standard pieces (m)
  HL.FRONT = 6.5;          // front yard, lot line to the house face
  HL.SIDE = 1.5;           // side yard minimum
  HL.REAR = 3.0;           // back yard minimum
  HL.GARAGE1 = 3.6;        // single garage width
  HL.GARAGE2 = 6.2;        // double
  HL.GARAGE_D = 6.6;       // garage depth
  HL.GARAGE_SET = 0.65;    // its front, behind the house's: clear of the house's corner stones and downpipe
  HL.GARAGE_GAP = 0.7;     // its outer wall to the lot line: two neighbours' eaves stay an arm's length apart
  HL.DRIVE = 5.4;          // city/approach.js DRIVE_W: the driveway the lot gets

  // the plan of the lot whose house stands at (x, z), or null: garage, the face (0 -z, 1 +z, 2 -x, 3 +x) its garage wing is built against, or -1;
  // tier, what its people have ("poor" | "mid" | "rich"), where the town said
  const PLANS = new Map(), planKey = function (x, z) { return Math.round(x * 4) + "," + Math.round(z * 4); };
  HL.plannedAt = function (x, z) { return PLANS.get(planKey(x, z)) || null; };

  /* ---- THE PLAN --------------------------------------------------------------
     o: { cx, cz, w, d (the lot), nx, nz (OUTWARD unit normal of the street
          face), want: { w, d } the house the street would build (along the
          street, back from it), minW, minD (smallest acceptable house),
          garage: bool (allowed), garageW (a wider garage where the frontage
          holds it), rear (a deeper back yard where the lot holds it), salt }
     Returns { x, z, w, d (the house, world, axis-aligned), garage: { t, w,
     d } | null (t: along the street from the lot centre), front, side,
     t (house centre along the street), a (along the normal, from the lot
     centre), tx, tz (the street tangent) } */
  HL.plan = function (o) {
    const nx = o.nx || 0, nz = o.nz || 0;
    const tx = -nz, tz = nx;                                    // along the street
    const lotT = Math.abs(nx) > 0.5 ? o.d : o.w;               // the lot's frontage
    const lotA = Math.abs(nx) > 0.5 ? o.w : o.d;               // its depth
    const want = o.want || {};
    const minW = o.minW || 8, minD = o.minD || 8;
    const salt = o.salt || 0;
    // the front yard: ~a quarter of a deep lot, never under 3.5 m
    const front = clamp(lotA * 0.24, 3.5, o.front != null ? o.front : HL.FRONT);
    const rear = Math.max(clamp(lotA * 0.12, 1.5, HL.REAR + 2), Math.min(o.rear || 0, lotA - front - minD));
    let hd = clamp(want.d || lotA - front - rear, minD, Math.max(minD, lotA - front - rear));
    let hw = clamp(want.w || lotT - 2 * HL.SIDE, minW, Math.max(minW, lotT - 2 * HL.SIDE));
    // a garage beside the house when the frontage holds both
    let garage = null;
    const gs = h01(o.cx, o.cz, 0x9a7 + salt) < 0.5 ? -1 : 1;  // which side of the drive the house is on
    // the driveway: on the lot's centreline where the kerb is already cut
    // for it (o.driveFixed: the Gang City grid, world.js drops the kerb from
    // city/approach.js's solve before any house exists), else wherever the
    // house wants it, a single 3.2 m drive down one side of the lot
    let driveAt = 0, driveHalf = HL.DRIVE / 2;
    let t = null;
    const room = lotT / 2 - HL.SIDE;                             // centreline to the side yard
    if (o.driveFixed) {
      if (o.garage !== false) {
        // the garage on the centreline, the house beside it
        for (const gw of [HL.GARAGE2, HL.GARAGE1]) {
          const maxHouse = room - gw / 2;                          // the garage's far edge to the side yard
          if (maxHouse >= minW && hd > HL.GARAGE_D * 0.7) {
            hw = Math.min(hw, maxHouse);
            garage = { t: 0, w: gw, d: Math.min(HL.GARAGE_D, hd - HL.GARAGE_SET - 0.2) };
            t = gs * (gw / 2 + hw / 2);
            break;
          }
        }
      }
      if (t == null) {
        const slack = Math.max(0, room - hw / 2);
        t = gs * Math.min(slack, driveHalf + 0.3 + hw / 2);
      }
    } else {
      driveHalf = 1.6;
      // a garage at the end of a side drive, the house against it (a double
      // one where it was asked for and the frontage still holds the house)
      for (const gw of (o.garageW > HL.GARAGE1 ? [o.garageW, HL.GARAGE1] : [HL.GARAGE1])) {
        const gC = lotT / 2 - HL.GARAGE_GAP - gw / 2;              // the garage (and drive) centre, from the lot centre
        const withG = room + gC - gw / 2;                           // the house from the garage edge to the far side yard
        if (o.garage !== false && withG >= Math.max(minW, gw > HL.GARAGE1 ? Math.min(hw, 11.5) : minW) && hd > HL.GARAGE_D * 0.7) {
          hw = Math.min(hw, withG);
          driveAt = -gs * gC;
          driveHalf = gw > HL.GARAGE1 ? 2.7 : 1.6;
          garage = { t: driveAt, w: gw, d: Math.min(HL.GARAGE_D, hd - HL.GARAGE_SET - 0.2) };
          const u0 = gC - gw / 2;                                   // the garage's inner edge, on the house's side
          t = gs * (-u0 + hw / 2);
          break;
        }
      }
      if (!garage) {
        const dC = lotT / 2 - 0.5 - driveHalf;                    // a drive down the side line
        const span = room + (dC - driveHalf - 0.4);               // the house from the drive's edge to the side yard
        if (span >= minW) {
          hw = Math.min(hw, span);
          driveAt = -gs * dC;
          t = gs * (-(dC - driveHalf - 0.4) + hw / 2);
        } else {
          // too narrow for a side drive: the house in the middle, a parking
          // pad in front of it (the drive runs to its face)
          driveAt = 0; driveHalf = HL.DRIVE / 2; t = 0;
        }
      }
    }
    const a = lotA / 2 - front - hd / 2;                        // the house face is `front` behind the lot line
    const x = o.cx + tx * t + nx * a, z = o.cz + tz * t + nz * a;
    const w = Math.abs(nx) > 0.5 ? hd : hw, d = Math.abs(nx) > 0.5 ? hw : hd;
    const out = { x: x, z: z, w: w, d: d, hw: hw, hd: hd, t: t, a: a, front: front, garage: garage, gs: gs, driveAt: driveAt, driveHalf: driveHalf,
      tx: tx, tz: tz, nx: nx, nz: nz, lotT: lotT, lotA: lotA, cx: o.cx, cz: o.cz };
    if (o.estate) out.estate = true;                              // (its garden is its own: city/estates.js)
    PLANS.set(planKey(x, z), { plan: out, garage: garage ? (Math.abs(nx) > 0.5 ? (tz * (garage.t - t) > 0 ? 1 : 0) : (tx * (garage.t - t) > 0 ? 3 : 2)) : -1, tier: o.tier || null });
    return out;
  };

  /* THE STREET LINE of a lot, by who lives there: chain | picket | brick | wall | open */
  const lineOf = function (p, tier) {
    const hs = h01(p.cx, p.cz, 0x7d1);
    return p.style || (tier === "poor" ? (hs < 0.55 ? "chain" : "open") : tier === "rich" ? (hs < 0.45 ? "wall" : "brick") : (hs < 0.45 ? "picket" : hs < 0.85 ? "brick" : "open"));
  };
  // a garage's roof and its doors: dress() builds them, far() paints them
  const garageRoof = function (p) { return p.garage.kind || (h01(p.cx, p.cz, 0x7d4) < 0.6 ? "gable" : "hip"); };
  const garageDoorsOf = function (p) { const G = p.garage; return G.doors != null ? G.doors : G.w > 5 ? (h01(p.cx, p.cz, 0x7d2) < 0.5 ? 1 : 2) : 1; };
  // where two cypresses stand on a rich lot's lawn, along the street from the lot's middle, and how far out
  const cypressesOf = function (p, doorT) {
    const dC = p.driveAt || 0, dH = p.driveHalf != null ? p.driveHalf : HL.DRIVE / 2, out = [];
    if (p.estate || p.front < 6 || p.hw < 13) return out;
    for (const sd of [-1, 1]) { const t = doorT + sd * Math.min(7, p.hw * 0.37); if (Math.abs(t) < p.lotT / 2 - 1.25 && Math.abs(t - dC) > dH + 1.2) out.push([t, (p.lotA / 2 + p.a + p.hd / 2 + 3) / 2, 3.45 + h01(p.cx, p.cz, 0x7d1) * 0.8]); }
    return out;
  };
  /* A LOT FROM AFAR (city/metro_fabric.js draws it beside the house's own far copy): the garage, its roof and doors, the drive, the
     line along the street, the cypresses, off the rolls dress() makes. Solids about the house at (x, z), its floor at 0:
     [colour, x0, x1, z0, z1, y0, y1(, top x0, x1, z0, z1)] or, round, [colour, x, z, r, y0, r at the top, y1, 8];
     WALL and ROOF for the house's own two colours. flat: its roof is. */
  HL.WALL = -1; HL.ROOF = -2;
  HL.far = function (x, z, flat) {
    const q = HL.plannedAt(x, z), p = q && q.plan;
    if (!p || p.lotT == null) return null;
    const tier = q.tier === "poor" || q.tier === "rich" ? q.tier : "mid", out = [], few = CBZ.deviceClass === "phone";
    const ox = p.cx - x, oz = p.cz - z, X = function (t, a) { return ox + p.tx * t + p.nx * a; }, Z = function (t, a) { return oz + p.tz * t + p.nz * a; };
    const put = function (col, t0, t1, a0, a1, y0, y1, T0, T1, A0, A1) {
      if (t1 - t0 < 0.02 || a1 - a0 < 0.02) return;
      const m = Math.min, M = Math.max, r = function (t0, t1, a0, a1) { const u = X(t0, a0), v = X(t1, a1), w = Z(t0, a0), k = Z(t1, a1); return [m(u, v), M(u, v), m(w, k), M(w, k)]; };
      out.push([col].concat(r(t0, t1, a0, a1), [y0, y1], T0 != null ? r(T0, T1, A0, A1) : []));
    };
    const G = p.garage, hA1 = p.a + p.hd / 2, halfT = p.lotT / 2, halfA = p.lotA / 2, dC = p.driveAt || 0, dH = p.driveHalf, doorT = p.t, hs = h01(p.cx, p.cz, 0x7d1);
    const gFront = G ? hA1 - HL.GARAGE_SET : hA1;
    if (G) {
      const g0 = G.t - G.w / 2, g1 = G.t + G.w / 2, gB = gFront - G.d, gh = 2.6, lo = p.t < G.t, e = 0.16, k = 0.55, nD = garageDoorsOf(p), dw = nD === 1 ? G.w - 0.9 : (G.w - 1.2) / 2;
      put(HL.WALL, g0, g1, gB, gFront, 0, flat ? gh + 0.4 : gh);
      const e0 = lo ? g0 : g0 - e, e1 = lo ? g1 + e : g1;                 // (on its own side the roof stops at the house's wall)
      if (!flat && garageRoof(p) === "gable") {
        put(HL.WALL, g0, g1, gB, gFront, gh, gh + (G.w / 2) * k, G.t, G.t, gB, gFront);
        put(HL.ROOF, e0, e1, gB - 0.25, gFront + 0.25, gh, gh + 0.09 + (G.w / 2 + e) * k, G.t, G.t, gB - 0.25, gFront + 0.25);
      } else if (!flat) {
        const r = Math.min(G.w, G.d) / 2 + e, u = G.w / 2 + e - r, v = G.d / 2 + e - r, am = (gB + gFront) / 2;
        put(HL.ROOF, e0, e1, gB - e, gFront + e, gh, gh + 0.09 + r * k, G.t - u, G.t + u, am - v, am + v);
      }
      for (let i = 0; i < nD; i++) { const c = nD === 1 ? G.t : G.t + (i ? 1 : -1) * (dw / 2 + 0.15); put(0xd6d2c8, c - dw / 2, c + dw / 2, gFront, gFront + 0.05, 0, 2.2); }
    }
    put(tier === "poor" ? 0x5f5c56 : 0x7c7870, dC - dH, dC + dH, gFront + 0.06, halfA, -0.2, 0.05);
    if (few || p.estate) return out;
    const style = lineOf(p, tier), L = style === "wall" ? [0x8f8069, 0.1, 0.85] : style === "brick" ? [0x8a5140, 0.12, tier === "rich" ? 0.6 : 0.9] : style === "picket" ? [0x7f8a6c, 0.03, 0.95] : null;
    if (L) {
      const fa = halfA - 0.35, gw = tier === "rich" ? 0.75 : 0.55, cut = [[dC - dH - 0.65, dC + dH + 0.65]], walk = Math.abs(doorT - dC) >= dH + 0.6;
      if (walk) cut.push([doorT - gw, doorT + gw]);
      cut.sort(function (a, b) { return a[0] - b[0]; });
      let u = -halfT + 0.3;
      for (const c of cut.concat([[halfT - 0.3, 1e9]])) { if (c[0] - u > 0.5) put(L[0], u, c[0], fa - L[1], fa + L[1], -0.1, L[2]); u = Math.max(u, c[1]); }
      const st = -Math.sign(dC || p.gs) * (halfT - 0.3);
      if (hA1 + 0.4 < fa - 0.5) put(L[0], st - L[1], st + L[1], hA1 + 0.4, fa - 0.35, -0.1, L[2]);
    }
    if (tier === "rich") for (const c of cypressesOf(p, doorT)) out.push([0x24401f, X(c[0], c[1]), Z(c[0], c[1]), 0.34, 0.3, 0.52, c[2] * 0.34, 8], [0x24401f, X(c[0], c[1]), Z(c[0], c[1]), 0.52, c[2] * 0.34, 0.05, c[2], 8]);
    if (tier !== "poor") {
      // the garden's far fence, and the one down its side
      const H = tier === "rich" ? [0x8f8069, 0.11, 1.9] : [0x564a3c, 0.04, 1.8], sT = halfT - 0.05, bA = -halfA + 0.05;
      put(H[0], sT - H[1], sT + H[1], bA, p.a - p.hd / 2 + Math.min(1, p.hd * 0.2), -0.1, H[2]);
      if (p.nx + p.nz > 0) put(H[0], -sT, sT, bA - H[1], bA + H[1], -0.1, H[2]);
    }
    return out;
  };

  /* ---- THE DRESSING ------------------------------------------------------------
     root: the group to add the lot's mesh to. p: HL.plan's result plus
       y      the lot surface's height (the house's floor sits on it)
       doorT  the door's position along the street (default the house centre)
       storeys
       tier   "poor" | "mid" | "rich" (default mid), wealth 0..1
       style  the street line: "chain" | "picket" | "brick" | "wall" | "open"
              (default: by tier and position)
       pal    { body, trim, roof } (default: the house grammar's, published
              by city/facades/house_parts.js, else neutral)
       lot    the lot record: its building learns where its car stands
     Returns { mesh, colliders, garageRect, stand }. */
  /* ---- WHAT MOVES ON A LOT: THE GATE, THE GARAGE DOOR, THE CAR ON THE DRIVE --------
     A lot is one merged mesh, and a merged mesh cannot swing. The leaves that
     move are INSTANCES: one InstancedMesh for every gate of a kind in the
     world and one for every garage door (four draw calls for all of them, not
     one per house), given to the lots within LEAF_R of the player and taken
     back when they fall behind or their lot is streamed out.

       THE GATE on the walk is shut until you walk into it: it swings away
         from you and stays where it is left (the front door's rule). E shuts
         it, or opens it without walking through. It has no collider: a gate
         that is shut is a gate you push.
       THE GARAGE DOOR rolls up for whoever holds the house's key (E, on foot
         or at the wheel). A locked one can be forced: that is loud and it is
         a burglary (the same alarm and charge as a kicked-in front door).
         Shut, it is a wall (its collider); open, the collider is out.
       A RESIDENT'S CAR stands on the drive of seven houses in ten that
         somebody lives in (not one of yours: the drive is then for your own
         cars, city/realestate.js). It is a real parked car, of a make the
         street can afford; drive it away and it is stolen, and gone.
     The lot's record leaves with its stream job (the hook below). */
  const RECS = [];
  let RSEQ = 0;
  const POOLS = Object.create(null);
  const LEAF_R = CBZ.isMobileDevice ? 260 : 460, CAR_R = CBZ.isMobileDevice ? 200 : 300;
  const M4 = new THREE.Matrix4(), QT = new THREE.Quaternion(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), CL = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
  // [x0, x1, y0, y1, z0, z1, shade, turn] boxes -> one geometry (white, shaded per box; turned about its own middle in the leaf's plane)
  function boxesGeo(list) {
    const n = list.length, P = new Float32Array(n * 72), N = new Float32Array(n * 72), C = new Float32Array(n * 72), I = new Uint16Array(n * 36);
    let v = 0, ii = 0;
    for (const b of list) {
      const g = new THREE.BoxGeometry(b[1] - b[0], b[3] - b[2], b[5] - b[4]);
      if (b[7]) g.rotateZ(b[7]);
      g.translate((b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[4] + b[5]) / 2);
      P.set(g.attributes.position.array, v * 3); N.set(g.attributes.normal.array, v * 3);
      const sh = b[6] == null ? 1 : b[6];
      for (let k = 0; k < 72; k++) C[v * 3 + k] = sh;
      const ix = g.index.array; for (let k = 0; k < 36; k++) I[ii + k] = ix[k] + v;
      v += 24; ii += 36; g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(C, 3));
    geo.setIndex(new THREE.BufferAttribute(I, 1));
    geo._shared = true;
    return geo;
  }
  // a leaf is one metre long from its hinge (x 0..1), scaled to its own length
  const LEAF = {
    picket: function () {
      const L = [[0.02, 1, 0.24, 0.31, -0.015, 0.015], [0.02, 1, 0.72, 0.79, -0.015, 0.015]];
      for (let i = 0; i < 7; i++) { const c = (i + 0.5) / 7; L.push([c - 0.035, c + 0.035, 0.07, 0.95, 0.015, 0.033]); }
      return boxesGeo(L);
    },
    chain: function () {
      const L = [[0, 1, 0.06, 0.095, -0.018, 0.018], [0, 1, 1.14, 1.175, -0.018, 0.018], [0, 0.036, 0.06, 1.175, -0.018, 0.018], [0.964, 1, 0.06, 1.175, -0.018, 0.018]];
      const x0 = 0.03, x1 = 0.97, y0 = 0.09, y1 = 1.145, h = y1 - y0;
      for (const e of [1, -1]) for (let s = x0 - h + 0.17; s < x1 - 0.05; s += 0.28) {
        const a = Math.max(x0, s), b = Math.min(x1, s + h), l = (b - a) * Math.SQRT2 / 2, yc = y0 + (a + b) / 2 - s, xc = e > 0 ? (a + b) / 2 : x0 + x1 - (a + b) / 2;
        if (b - a > 0.05) L.push([xc - l, xc + l, yc - 0.004, yc + 0.004, -0.004, 0.004, 0.8, e * Math.PI / 4]);
      }
      return boxesGeo(L);
    },
    iron: function () {
      const L = [[0, 1, 0.1, 0.14, -0.02, 0.02], [0, 1, 1.03, 1.07, -0.02, 0.02]];
      for (let u = 0.03; u <= 1; u += 0.125) L.push([u - 0.012, u + 0.012, 0.1, 1.18 + (Math.abs(u - 0.5) < 0.26 ? 0.1 : 0.03), -0.012, 0.012]);
      return boxesGeo(L);
    },
    // a sectional door: x -0.5..0.5, y 0..1 (scaled to the opening), four panels on a darker back
    garage: function () {
      const L = [[-0.5, 0.5, 0, 1, 0, 0.02, 0.72]];
      for (let k = 0; k < 4; k++) L.push([-0.5, 0.5, k / 4 + 0.007, (k + 1) / 4 - 0.007, 0.02, 0.05]);
      for (let k = 0; k < 4; k++) for (let i = 0; i < 4; i++) {
        const c = -0.375 + i * 0.25, a = k / 4 + 0.055, b = (k + 1) / 4 - 0.055;
        if (k < 3) { L.push([c - 0.1, c + 0.1, a, b, 0.05, 0.06, 0.93]); continue; }
        L.push([c - 0.1, c + 0.1, a, b, 0.05, 0.053, 0.16]);                             // the top row is glazed
        L.push([c - 0.006, c + 0.006, a, b, 0.053, 0.062]);
      }
      L.push([-0.04, 0.04, 0.375, 0.39, 0.05, 0.085, 0.12]);
      return boxesGeo(L);
    },
  };
  let _leafMat = null;
  function leafMat() {
    if (_leafMat) return _leafMat;
    _leafMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    _leafMat._shared = true; _leafMat.name = "house-lot-leaf";
    return _leafMat;
  }
  function poolGrow(pl, cap) {
    const old = pl.mesh;
    const mesh = new THREE.InstancedMesh(old ? old.geometry : LEAF[pl.name](), leafMat(), cap);
    mesh.name = "house-lot-" + pl.name; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
    mesh.userData.dynamic = true; mesh.matrixAutoUpdate = false;
    M4.makeScale(0, 0, 0); CL.setRGB(1, 1, 1);
    for (let i = 0; i < cap; i++) { mesh.setMatrixAt(i, M4); mesh.setColorAt(i, CL); }
    if (old) {
      mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      mesh.instanceColor.array.set(old.instanceColor.array);
      if (old.parent) old.parent.remove(old);
      old.dispose();
    }
    for (let i = cap - 1; i >= pl.cap; i--) pl.free.push(i);
    pl.cap = cap; pl.mesh = mesh;
    CBZ.scene.add(mesh);
  }
  function poolOf(name) {
    if (!CBZ.scene) return null;
    let pl = POOLS[name];
    if (pl && pl.mesh.parent === CBZ.scene) return pl;
    pl = POOLS[name] = { name: name, cap: 0, mesh: null, free: [] };
    poolGrow(pl, 32);
    return pl;
  }
  function leafTake(name) { const pl = poolOf(name); if (!pl) return -1; if (!pl.free.length) poolGrow(pl, pl.cap * 2); return pl.free.pop(); }
  function leafGive(name, i) {
    const pl = POOLS[name];
    if (!pl || i < 0 || i >= pl.cap) return;
    M4.makeScale(0, 0, 0); pl.mesh.setMatrixAt(i, M4); pl.mesh.instanceMatrix.needsUpdate = true;
    pl.free.push(i);
  }
  function leafPut(name, i, x, y, z, yaw, sx, sy, col) {
    const pl = POOLS[name];
    if (!pl || i < 0) return;
    QT.setFromAxisAngle(UP, yaw); M4.compose(V1.set(x, y, z), QT, V2.set(sx, sy, 1));
    pl.mesh.setMatrixAt(i, M4); pl.mesh.instanceMatrix.needsUpdate = true;
    if (col) { pl.mesh.setColorAt(i, CL.setRGB(col[0], col[1], col[2])); pl.mesh.instanceColor.needsUpdate = true; }
  }
  // is this lot's mesh in the world right now (not parked, not freed)?
  function attached(rec) { if (rec.down) return false; let o = rec.mesh || rec.garageMesh, n = 0; while (o && n++ < 8) { if (o === CBZ.scene) return true; o = o.parent; } return false; }
  const GATE_OPEN = 1.32;
  function poseGate(rec) {
    const g = rec.gate;
    for (const lf of g.leaves) {
      if (lf.inst < 0) continue;
      // closed, the leaf lies along the fence from its hinge; open, it has
      // turned by ang toward the house (+) or the street (-)
      const c = Math.cos(g.ang), sn = Math.sin(g.ang);
      const dx = g.tx * lf.dir * c - g.nx * sn, dz = g.tz * lf.dir * c - g.nz * sn;
      leafPut(g.kind, lf.inst, lf.hx, g.y, lf.hz, Math.atan2(-dz, dx), lf.L, 1, g.col);
    }
  }
  function poseDoors(rec) {
    const yaw = Math.atan2(rec.nx, rec.nz), k = 1 - 0.95 * rec.open;
    for (const d of rec.doors) if (d.inst >= 0) leafPut("garage", d.inst, d.x, d.y + d.h * (1 - k), d.z, yaw, d.w, d.h * k, d.col);
  }
  function doorSolid(rec, shut) {
    for (const d of rec.doors) {
      const c = d.solid; if (!c) continue;
      const inIt = CBZ.colliders.indexOf(c) >= 0;
      if (shut && !inIt) { if (CBZ.colliderAdd) CBZ.colliderAdd(c); else CBZ.colliders.push(c); }
      else if (!shut && inIt) { if (CBZ.colliderRemove) CBZ.colliderRemove(c); else CBZ.colliders.splice(CBZ.colliders.indexOf(c), 1); }
    }
  }
  // far off, a garage's doors are shut panels at the tail of its own mesh; near, the moving leaves stand there instead
  function shutPanels(rec, on) { if (rec.garageMesh && rec.doorV) rec.garageMesh.geometry.setDrawRange(0, on ? Infinity : rec.doorV); }
  function recOn(rec) {
    rec.on = true;
    shutPanels(rec, false);
    if (rec.gate) { for (const lf of rec.gate.leaves) if (lf.inst < 0) lf.inst = leafTake(rec.gate.kind); poseGate(rec); }
    if (rec.doors) { for (const d of rec.doors) if (d.inst < 0) d.inst = leafTake("garage"); poseDoors(rec); doorSolid(rec, rec.open < 0.5); }
  }
  function recOff(rec) {
    rec.on = false;
    shutPanels(rec, true);
    if (rec.gate) for (const lf of rec.gate.leaves) if (lf.inst >= 0) { leafGive(rec.gate.kind, lf.inst); lf.inst = -1; }
    if (rec.doors) for (const d of rec.doors) if (d.inst >= 0) { leafGive("garage", d.inst); d.inst = -1; }
  }
  function yardDown(rec) {
    if (!rec || rec.down) return;
    rec.down = true;
    recOff(rec);
    if (rec.garageMesh) rec.garageMesh.visible = false;
    if (rec.garageBox && CBZ.houseSkin) { const g = rec.garageBox; CBZ.houseSkin.clear(g.minX - 0.6, g.maxX + 0.6, g.minZ - 0.6, g.maxZ + 0.6); }
    if (rec.garageCols && rec.garageCols.length) {
      if (CBZ.colliderRemoveMany) {
        try { CBZ.colliderRemoveMany(new Set(rec.garageCols)); } catch (e) {}
      } else if (CBZ.colliders) {
        for (const c of rec.garageCols) {
          if (CBZ.colliderRemove) { try { CBZ.colliderRemove(c); } catch (e) {} }
          else { const idx = CBZ.colliders.indexOf(c); if (idx >= 0) CBZ.colliders.splice(idx, 1); }
        }
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
    }
    if (rec.doors) doorSolid(rec, false);
    const ni = NEAR.indexOf(rec);
    if (ni >= 0) NEAR.splice(ni, 1);
  }
  // the house stands again (city/demolition.js, on its day), and so does what went with it: shut
  function yardUp(rec) {
    rec.down = false;
    if (!rec.lot || !attached(rec)) { rec.down = true; return false; }
    if (rec.garageMesh) rec.garageMesh.visible = true;
    if (rec.garageCols) for (const c of rec.garageCols) if (CBZ.colliders.indexOf(c) < 0) CBZ.colliderAdd(c);
    rec.open = rec.want = 0; rec.forced = false;
    if (rec.gate) rec.gate.ang = rec.gate.want = 0;
    if (rec.doors) doorSolid(rec, true);
    return true;
  }
  let _downHooked = false;
  function hookDown() {
    if (_downHooked || !CBZ.onBuildingDown) return;
    _downHooked = true;
    CBZ.onBuildingDown(function (lot, b) {
      const yr = (lot && lot._yard) || (b && b._yard);
      if (yr && yr.rec) { yardDown(yr.rec); return; }
      if (!lot && !b) return;
      for (let i = 0; i < RECS.length; i++) {
        const r = RECS[i];
        if ((lot && r.lot === lot) || (b && r.lot && r.lot.building === b)) yardDown(r);
      }
    });
  }
  hookDown();
  /* ---- the resident's car ---- */
  let CARS_BY_TIER = null;
  function carsFor(tier) {
    const E = CBZ.cityEcon, all = E && E.CARS;
    if (!all || !all.length) return null;
    if (!CARS_BY_TIER) {
      const ok = function (c) { return c && !c.livery && c.value > 0; };
      CARS_BY_TIER = {
        poor: all.filter(function (c) { return ok(c) && c.value <= 9500; }),
        mid: all.filter(function (c) { return ok(c) && c.value >= 4000 && c.value <= 42000; }),
        rich: all.filter(function (c) { return ok(c) && c.value >= 30000 && !c.single; }),
        one: all.filter(function (c) { return ok(c) && c.single; }),            // (one rich house in ten has a car there is one of)
      };
    }
    const L = CARS_BY_TIER[tier];
    return L && L.length ? L : null;
  }
  function lived(rec) {
    const lot = rec.lot, b = lot && lot.building;
    if (!b || !b.home || lot.demolished) return false;
    // (up for sale or not, a house nobody has bought has its resident on the
    // sofa: the agency's board is not the test)
    if (CBZ.cityOwnsLot && CBZ.cityOwnsLot(lot)) return false;
    return true;
  }
  function carAtStand(st, r) {
    for (const c of CBZ.cityCars || []) if (c && !c.dead && c.pos && Math.abs(c.pos.x - st.x) < r && Math.abs(c.pos.z - st.z) < r) return c;
    return null;
  }
  function carTick(rec, d, canAdd) {
    const st = rec.stand;
    if (rec.car) {
      const c = rec.car;
      const gone = c.dead || !CBZ.cityCars || CBZ.cityCars.indexOf(c) < 0;
      const moved = !gone && c.pos && Math.hypot(c.pos.x - st.x, c.pos.z - st.z) > 4;
      if (gone || moved || c.player) { rec.car = null; rec.carDone = true; return false; }      // taken, or wrecked: it does not come back
      if ((d > CAR_R + 60 && !(CBZ.sightCanSee && CBZ.sightCanSee(st.x, 1, st.z, 4))) || !lived(rec)) { try { CBZ.cityScrapCar(c); } catch (e) {} rec.car = null; }
      return false;
    }
    if (!canAdd || rec.carDone || d > CAR_R || !st || !CBZ.cityAddParkedCar) return false;
    if (h01(rec.cx, rec.cz, 0x7f6) > 0.7 || !lived(rec)) { rec.carDone = true; return false; }   // out, or nobody's home
    if (carAtStand(st, 3.2) || (CBZ.sightMayStand && !CBZ.sightMayStand(st.x, st.z, 5))) return false;      // (nobody sees it come)
    const L = carsFor(rec.tier);
    let m = L ? L[(h01(rec.cx, rec.cz, 0x7f7) * L.length) | 0] : null;
    if (rec.tier === "rich" && h01(rec.cx, rec.cz, 0x7f8) < 0.10) { const O = carsFor("one"), o = O && O[(h01(rec.cx, rec.cz, 0x7f9) * O.length) | 0]; if (o && (!CBZ.cityEcon.free || CBZ.cityEcon.free(o))) m = o; }
    let c = null;
    try { c = CBZ.cityAddParkedCar(st.x, st.z, st.heading, m ? { modelName: m.name } : {}); } catch (e) { c = null; }
    if (!c) { rec.carDone = true; return false; }
    c._resident = rec.lot || true;
    rec.car = c;
    return true;
  }
  function dropRec(rec) {
    recOff(rec);
    if (rec.car) {
      const c = rec.car, st = rec.stand;
      if (!c.dead && !c.player && c.pos && st && Math.hypot(c.pos.x - st.x, c.pos.z - st.z) < 4) { try { CBZ.cityScrapCar(c); } catch (e) {} }
      rec.car = null;
    }
    const i = RECS.indexOf(rec); if (i >= 0) RECS.splice(i, 1);
  }
  if (CBZ.streamBusHook) CBZ.streamBusHook({
    mark: function () { return RSEQ; },
    since: function (m) { const out = []; for (let i = RECS.length - 1; i >= 0 && RECS[i].seq > m; i--) out.push(RECS[i]); return out; },
    drop: function (items) { for (const it of items) dropRec(it); },
  });
  let scanT = 0, NEAR = [];
  // gx/gz is the driveway approach, 70 cm in front of the panels.
  // Measure against each moving door and leave the divider solid.
  function garageContact(p) {
    let best = null, near = 1.6;
    for (const rec of NEAR) {
      if (!rec.doors || !rec.on || rec.down || rec.want > .5 || Math.abs(p.y - rec.y0) > 1.9) continue;
      for (const door of rec.doors) {
        const dx = p.x - door.x, dz = p.z - door.z;
        const depth = dx * rec.nx + dz * rec.nz;
        if (Math.abs(depth) >= near || Math.abs(dx * rec.nz - dz * rec.nx) > door.w / 2) continue;
        near = Math.abs(depth);
        best = { rec, x: p.x - depth * rec.nx, z: p.z - depth * rec.nz };
      }
    }
    return best;
  }
  function holdsKey(rec) { return !!(rec.lot && CBZ.cityHomeKey && CBZ.cityHomeKey(rec.lot)); }
  CBZ.garageDoorTry = function (kick) {
    const P=CBZ.player, p=P?.pos;
    if(!p||!NEAR.length||!CBZ.doorContact)return false;
    const hit=garageContact(p);
    if(!hit)return false;
    const r=hit.rec;
    const key=holdsKey(r)||r.forced;
    return CBZ.doorContact(r,hit.x,hit.z,kick,key,5,function(){
      if(!key){
        r.forced=true;
        CBZ.cityAlarm?.(r.gx,r.gz,22,.7,CBZ.city?.playerActor);
        CBZ.cityCrime?.(40,{x:r.gx,z:r.gz,type:"burglary"});
      }
      r.want=1; CBZ.sfx?.("door_open");
    });
  };
  function moversTick(dt) {
    hookDown();
    if (!RECS.length) return;
    const P = CBZ.player;
    if (!P || !P.pos || !CBZ.scene) return;
    if (!(CBZ.game && CBZ.game.mode === "city")) { if (NEAR.length) { for (const r of RECS) if (r.on) recOff(r); NEAR = []; } return; }
    const px = P.pos.x, pz = P.pos.z;
    scanT -= dt;
    if (scanT <= 0) {
      scanT = 0.35;
      NEAR = [];
      let cars = 0, added = false;
      for (const r of RECS) if (r.car) cars++;
      const carCap = CBZ.qScale ? Math.round(CBZ.qScale(5, 16)) : 16;
      for (let i = 0; i < RECS.length; i++) {
        const rec = RECS[i];
        const b = rec.lot && rec.lot.building;
        const isDown = rec.lot && (rec.lot.demolished || (b && b._tornDown) || (CBZ.isBuildingDown && CBZ.isBuildingDown(rec.lot, b)));
        if (isDown) {
          if (!rec.down) yardDown(rec);
          continue;
        }
        if (rec.down && !yardUp(rec)) continue;
        const d = Math.hypot(rec.cx - px, rec.cz - pz);
        const here = d < LEAF_R + (rec.on ? 30 : 0) && attached(rec);
        if (here && !rec.on && (rec.gate || rec.doors)) recOn(rec);
        else if (!here && rec.on) recOff(rec);
        if (rec.stand && (rec.car || (here && !added && cars < carCap))) { if (carTick(rec, attached(rec) ? d : 1e9, true)) { added = true; cars++; } }
        if (here && d < 26) NEAR.push(rec);
      }
    }
    for (let i = 0; i < NEAR.length; i++) {
      const rec = NEAR[i];
      if (!rec.on || rec.down) continue;
      const g = rec.gate;
      if (g) {
        const ax = (px - g.x) * g.nx + (pz - g.z) * g.nz, al = (px - g.x) * g.tx + (pz - g.z) * g.tz;
        const at = Math.abs(al) < g.half + 0.15 && Math.abs(ax) < 0.85 && Math.abs((P.pos.y || 0) - g.y) < 2;
        if (g.hold && !at && Math.hypot(px - g.x, pz - g.z) > 1.7) g.hold = false;
        // walk into it and it swings away from you
        if (at && !g.hold && g.want === 0 && !P.driving) g.want = ax >= 0 ? GATE_OPEN : -GATE_OPEN;
        if (!at && g.want && (px-g.x)**2+(pz-g.z)**2 > 16) g.want=0;
        if (g.ang !== g.want) {
          const st = 3.4 * dt;
          g.ang = Math.abs(g.want - g.ang) <= st ? g.want : g.ang + Math.sign(g.want - g.ang) * st;
          poseGate(rec);
        }
      }
      if (rec.doors && rec.want>.5 && (px-rec.gx)**2+(pz-rec.gz)**2>100)rec.want=0;
      if (rec.doors && P.driving && (px-rec.gx)**2+(pz-rec.gz)**2<26 && (holdsKey(rec)||rec.forced))rec.want=1;
      if (rec.doors && rec.open !== rec.want) {
        const st = dt / 1.6;
        const was = rec.open;
        rec.open = Math.abs(rec.want - rec.open) <= st ? rec.want : rec.open + Math.sign(rec.want - rec.open) * st;
        poseDoors(rec);
        if ((was < 0.5) !== (rec.open < 0.5)) doorSolid(rec, rec.open < 0.5);
      }
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(40.9, function (dt) { try { moversTick(dt || 0.016); } catch (e) { if (window.console) console.warn("[house lot movers]", e); } });
  HL.movers = function () { return RECS; };
  // every gate and garage door hung now (the lab has no player to come near them)
  HL.hang = function () { for (const r of RECS) if (!r.on && (r.gate || r.doors) && attached(r)) recOn(r); };
  // garage doors that stand elsewhere than on a house lot (city/mansions.js)
  HL.addMover = function (rec) { rec.seq = ++RSEQ; RECS.push(rec); return rec; };

  let _mat = null;
  function yardMat() {
    if (_mat) return _mat;
    _mat = new THREE.MeshLambertMaterial({
      vertexColors: true,      // (no polygonOffset: its paving lies centimetres up, and what stood behind a board of the house came through it)
    });
    _mat._shared = true;
    _mat.name = "house-lot";
    return _mat;
  }
  const _col = new THREE.Color();
  function lin(hex) { _col.setHex(hex >>> 0); return [_col.r, _col.g, _col.b]; }

  const PIERS = new WeakMap();      // a town's root -> the wall piers standing in it, [x, z, whose lot]: at a corner two lots share, one is enough
  HL.dress = function (root, p) {
    hookDown();
    if (!root || !p) return null;
    const ID = CBZ.islandDressing;
    if (!ID || !ID.build) return null;
    const y0 = p.y || 0;
    const nx = p.nx, nz = p.nz, tx = p.tx, tz = p.tz;
    const alongX = Math.abs(nz) > 0.5;                           // the street runs along x
    // (t, a) -> world. t along the street, a out toward it, both from the lot centre.
    const W = function (t, a) { return [p.cx + tx * t + nx * a, p.cz + tz * t + nz * a]; };
    const tier = p.tier === "poor" || p.tier === "rich" ? p.tier : "mid";
    const halfT = p.lotT / 2, halfA = p.lotA / 2;
    const hT0 = p.t - p.hw / 2, hT1 = p.t + p.hw / 2;           // the house along the street
    const hA1 = p.a + p.hd / 2, hA0 = p.a - p.hd / 2;           // its front face, its back
    const doorT = p.doorT != null ? p.doorT : p.t;
    const pal = p.pal || (CBZ.HOUSE_PARTS && CBZ.HOUSE_PARTS.palAt(p.x, p.z)) || { body: 0xb9ae98, trim: 0xe9e5da, roof: 0x4a4a48 };
    const hs = h01(p.cx, p.cz, 0x7d1);
    const driveHalf = p.driveHalf != null ? p.driveHalf : HL.DRIVE / 2;
    const dC = p.driveAt || 0;                                     // the drive's centre along the street
    const G = p.garage || null;

    // ---- THE ISLAND'S YARD KIT, laying at this lot's level -------------------------
    // (its clearance tests know this house and its garage, nothing else)
    const hA = W(hT0, hA0), hB = W(hT1, hA1);
    const own = [{ minX: Math.min(hA[0], hB[0]), maxX: Math.max(hA[0], hB[0]), minZ: Math.min(hA[1], hB[1]), maxZ: Math.max(hA[1], hB[1]), y0: y0 - 1, y1: y0 + 3 }];
    let K = null;
    try { K = ID.build({ kitOnly: true, root: root, cx: p.cx, cz: p.cz, R: Math.max(p.lotT, p.lotA), groundHeightAt: function () { return y0; }, colliders: own }); } catch (e) { K = null; }
    if (!K || !K.A) return null;
    const A = K.A, COL = K.COL;
    // the house as it was drawn, box by box (city/buildings.js): no bed, step or wall of the yard may share a face with it
    const at = HL.plannedAt(p.x, p.z), house = at && at.stands || null, shed = [];      // (shed: the garage's own shell, the same way)
    if (house) { at.stands = null; for (let i = 0; i < house.length; i += 6) { house[i] += p.x; house[i + 1] += p.x; house[i + 4] += p.z; house[i + 5] += p.z; } }
    // a phone: no edge under 5 cm, fewer sides to what is round, half the pickets and the wires
    const LITE = !!(CBZ.facadeLite && CBZ.facadeLite());
    if (LITE) {
      const cy = K.cylY, rd = K.rod;
      K.cylY = function (A, x, y, z, r0, r1, h, seg, col, o) { cy(A, x, y, z, r0, r1, h, Math.max(3, Math.min(seg, Math.max(r0, r1) < 0.06 ? 4 : 6)), col, Math.max(r0, r1) < 0.06 ? Object.assign({ open: true }, o) : o); };
      K.rod = function (A, x0, y0, z0, x1, y1, z1, r, seg, col, o) { rd(A, x0, y0, z0, x1, y1, z1, r, Math.min(seg, r < 0.03 ? 3 : 4), col, Object.assign({ open: true }, o)); };
    }
    const c0 = K.out.colliders.length;
    // a box in the lot's frame
    const bx = function (acc, t0, t1, ya, yb, a0, a1, col, o) {
      if (t1 - t0 < 0.004 || yb - ya < 0.004 || a1 - a0 < 0.004) return;
      const c = W((t0 + t1) / 2, (a0 + a1) / 2);
      // (what stands on the ground has no underside anybody sees)
      if (ya <= y0 + 0.06 && !(o && o.drop)) { o = Object.assign({ drop: 8 }, o || {}); }
      if (LITE) {
        const w = alongX ? t1 - t0 : a1 - a0, h = yb - ya, d = alongX ? a1 - a0 : t1 - t0;
        const HAIR = w + h + d - Math.min(w, h, d) - Math.max(w, h, d) > 0.08 ? 0.05 : 0.012;       // (a stick keeps its sides)
        const cut = (Math.min(h, d) < HAIR ? 3 : 0) | (Math.min(w, d) < HAIR ? 12 : 0) | (Math.min(w, h) < HAIR ? 48 : 0);
        if (cut) o = Object.assign({}, o, { drop: ((o && o.drop) || 0) | cut });
      }
      K.box(acc, c[0], (ya + yb) / 2, c[1], alongX ? t1 - t0 : a1 - a0, yb - ya, alongX ? a1 - a0 : t1 - t0, 0, col, o || {});
      // a slab poured on the ground carries whoever is on it (o.lies: a joint, or a bay of a slab already laid)
      if (ya <= y0 && yb > y0 + 0.02 && yb <= y0 + 0.3 && !(o && (o.lies || o.drop === 59)) && Math.min(t1 - t0, a1 - a0) >= 0.3) tread(t0, t1, a0, a1, yb);
    };
    const tread = function (t0, t1, a0, a1, top) {
      if (!CBZ.platforms) return;
      const P = W(t0, a0), Q = W(t1, a1);
      CBZ.platforms.push({ minX: Math.min(P[0], Q[0]), maxX: Math.max(P[0], Q[0]), minZ: Math.min(P[1], Q[1]), maxZ: Math.max(P[1], Q[1]), top: top });
    };
    // a thin board or wire standing in a fence's plane, from lot point p to q:
    // its two faces and no edges (12 mm end-on is nothing; a box is 36 vertices)
    const leaf2 = function (acc, pt, pa, qt, qa, ya, yb, col) {
      const P = W(pt, pa), Q = W(qt, qa);
      const a = new K.V3(P[0], ya, P[1]), b = new K.V3(Q[0], ya, Q[1]), c = new K.V3(Q[0], yb, Q[1]), d = new K.V3(P[0], yb, P[1]);
      K.quad(acc, a, b, c, d, col, {}); K.quad(acc, b, a, d, c, col, {});
    };
    const solid = function (t0, t1, ya, yb, a0, a1, tag) {
      const P = W(t0, a0), Q = W(t1, a1);
      return K.addCol(Math.min(P[0], Q[0]), Math.max(P[0], Q[0]), Math.min(P[1], Q[1]), Math.max(P[1], Q[1]), ya, yb, tag || "yard");
    };
    // a finished thing (world/propmodels_yard.js) laid in, at (t, a), its front toward (dt, da)
    const put = function (name, o, t, a, y, dt, da, sc) {
      const g = CBZ.propModel && CBZ.propModel(name, o); if (!g) return;
      const q = W(t, a), e = W(t + dt, a + da), l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1, s = (e[0] - q[0]) / l, c = (e[1] - q[1]) / l, k = sc || 1;
      const P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color.array, acc = A.paint;
      const E = function (i, j) { return Math.hypot(P[i] - P[j], P[i + 1] - P[j + 1], P[i + 2] - P[j + 2]); };
      for (let i = 0; i < P.length; i += 3) {
        // (a phone: a screw, a hinge, a number is not laid)
        if (LITE && i % 9 === 0) { const e = E(i, i + 3), f = E(i + 3, i + 6), h = E(i + 6, i), s = (e + f + h) / 2; if (s * (s - e) * (s - f) * (s - h) < 2e-6) { i += 6; continue; } }
        acc.p.push(q[0] + (P[i] * c + P[i + 2] * s) * k, y + P[i + 1] * k, q[1] + (P[i + 2] * c - P[i] * s) * k);
        acc.n.push(N[i] * c + N[i + 2] * s, N[i + 1], N[i + 2] * c - N[i] * s); acc.c.push(C[i], C[i + 1], C[i + 2]);
      }
    };
    // ---- WHAT GROWS AND WHAT IS POURED: its surface is drawn by city/facades/house_skin.js, on plain geometry --------
    const SK = CBZ.houseSkin || null, skHost = { parent: root };
    const hexOf = SK ? SK.hexOf : function () { return 0; };
    const kept = (pal.wear || 0) < 2;
    const tone = COL.render[(h01(p.cx, p.cz, 0x7e1) * COL.render.length) | 0];         // what its garden walls are rendered in
    // a flat top, from (t0, a0) to (t1, a1) in the lot's frame
    const topSkin = function (t0, t1, a0, a1, y, mat, hex, wear) {
      if (!SK || t1 - t0 < 0.05 || a1 - a0 < 0.05) return;
      const P = W(t0, a0), Q = W(t1, a0), R = W(t0, a1), U = [Q[0] - P[0], 0, Q[1] - P[1]], V = [R[0] - P[0], 0, R[1] - P[1]], up = U[2] * V[0] - U[0] * V[2] > 0;
      SK.quad(skHost, [P[0], y, P[1]], up ? U : V, up ? V : U, SK.MAT[mat], hex, { wear: wear | 0 });
    };
    // GROUND THAT IS TAKEN, [t0, t1, a0, a1]: the house, its porches, the garage, whatever is poured. Nothing is planted or stood there
    const face0 = alongX ? (nz > 0 ? 1 : 0) : (nx > 0 ? 3 : 2), fsg = face0 === 1 || face0 === 2 ? 1 : -1;            // (fsg: which way that face's own t runs against the lot's)
    const porches = (pal.floors || []).filter(function (f) { return f.s === face0; }).map(function (f) { const a = p.t - fsg * f.t0, b = p.t - fsg * f.t1; return { t0: Math.min(a, b), t1: Math.max(a, b), a1: hA1 + f.o }; });
    const stoopA = porches.reduce(function (m, f) { return doorT > f.t0 - 0.3 && doorT < f.t1 + 0.3 ? Math.max(m, f.a1) : m; }, hA1);        // where the ground begins before the door
    const taken = [[hT0, hT1, hA0, hA1]];
    for (const f of porches) taken.push([f.t0, f.t1, hA1, f.a1]);
    const clear = function (t, a, r) { return !taken.some(function (q) { return t + r > q[0] && t - r < q[1] && a + r > q[2] && a - r < q[3]; }); };
    const plant = function (t, a, r, h, kind, salt, bloom) { if (!clear(t, a, r * 0.9)) return; const q = W(t, a); bush(q[0], q[1], r, h, kind, salt, bloom); };
    // one poured bay: the slab, and its surface
    const pour = function (t0, t1, a0, a1, yTop, col) {
      taken.push([t0, t1, a0, a1]);
      // (the bed ends 4 mm inside its surface: a step of the house is as wide as the walk that meets it, and their sides lay in one plane)
      bx(A.mason, t0 + 0.004, t1 - 0.004, y0 - 0.05, yTop - 0.003, a0 + 0.004, a1 - 0.004, col, { skinned: true });      // (its surface lies 6 mm over the height it was asked at; the bed 3 under it, or a step of the house that ends there lies in it from afar)
      topSkin(t0, t1, a0, a1, yTop + 0.006, "concrete", hexOf(col), pal.wear);
    };
    // a walk of poured bays along or back from the street
    const walk = function (t0, a0, t1, a1, w, col) {
      const along = Math.abs(t1 - t0) > Math.abs(a1 - a0), lo = along ? Math.min(t0, t1) : Math.min(a0, a1), hi = along ? Math.max(t0, t1) : Math.max(a0, a1), n = Math.max(1, Math.round((hi - lo) / w));
      for (let i = 0; i < n; i++) {
        const u = lo + (hi - lo) * i / n, v = lo + (hi - lo) * (i + 1) / n - 0.02, c = K.vary(col, h01(p.cx + i, p.cz + lo, 0x7eb), 0.05), y = y0 + 0.02 + (kept ? 0 : 0.012 * h01(p.cx, p.cz + i, 0x7ed));
        if (along) pour(u, v, a0 - w / 2, a0 + w / 2, y, c); else pour(t0 - w / 2, t0 + w / 2, u, v, y, c);
      }
    };
    const grow = SK && SK.grower(A.plant, skHost), green = (h01(p.cx, p.cz, 0x7e4) * 3) | 0;
    const bush = function (x, z, r, h, kind, salt, bloom) { if (grow) grow.bush(x, y0, z, r, h, kind, salt, bloom); };
    // brick under a stone coping, broken at its gaps: chest high round a plain yard, a dwarf wall with an iron railing on it round a rich one
    const brick = function (t0, a0, t1, a1, gaps) {
      const iron = tier === "rich" ? 0.85 : 0, hh = iron ? 0.58 : 0.88, along = Math.abs(t1 - t0) >= Math.abs(a1 - a0), k = 0.16;
      let segs = [[along ? Math.min(t0, t1) : Math.min(a0, a1), along ? Math.max(t0, t1) : Math.max(a0, a1)]];
      for (const g of (gaps || [])) { const nxt = []; for (const s of segs) { const a = g.at - g.w / 2, b = g.at + g.w / 2; if (b <= s[0] || a >= s[1]) { nxt.push(s); continue; } if (a - s[0] > 0.5) nxt.push([s[0], a]); if (s[1] - b > 0.5) nxt.push([b, s[1]]); } segs = nxt; }
      for (const s of segs) {
        if (grow) grow.wall(along ? W(s[0], a0) : W(t0, s[0]), along ? W(s[1], a0) : W(t0, s[1]), y0, hh, { iron: iron });
        if (along) solid(s[0], s[1], y0, y0 + hh + iron, a0 - k, a0 + k, "wall"); else solid(t0 - k, t0 + k, y0, y0 + hh + iron, s[0], s[1], "wall");
      }
    };
    // chain link: galvanised posts with caps, a top rail, a bottom wire, and the mesh drawn coarse, its wires at 45 degrees
    const chain = function (t0, a0, t1, a1, H) {
      const L = Math.hypot(t1 - t0, a1 - a0);
      if (L < 0.6) return;
      const n = Math.max(1, Math.ceil(L / 2.4));
      const P = function (k) { return W(t0 + (t1 - t0) * k, a0 + (a1 - a0) * k); };
      for (let i = 0; i <= n; i++) { const q = P(i / n), r = i % n ? 0.024 : 0.036; K.cylY(A.paint, q[0], y0 - 0.1, q[1], r, r, H + 0.14, 6, COL.galv, { ao: y0 }); }
      const s = P(0), e = P(1);
      K.rod(A.paint, s[0], y0 + H, s[1], e[0], y0 + H, e[1], 0.02, 5, COL.galv, { open: true });
      const WIRE = K.shade(COL.galv, 0.8);
      leaf2(A.paint, t0, a0, t1, a1, y0 + 0.05, y0 + 0.062, WIRE);
      const m = Math.max(2, Math.round(L / ((H < 1.3 ? 0.3 : 0.5) * (LITE ? 1.8 : 1)))), h0 = 0.05, h1 = H - 0.01, lean = (h1 - h0) / L, w = (LITE ? 0.006 : 0.0045) / L;
      const at = function (k, y) { const q = P(k); return new K.V3(q[0], y0 + y, q[1]); };
      for (const e of [1, -1]) for (let i = Math.floor(-lean * m); i < m; i++) {
        // up and along at 45 degrees, cut off where the run ends
        let a = i / m, ya = h0, b = a + lean, yb = h1;
        if (a < 0) { ya = h0 - a * L; a = 0; }
        if (b > 1) { yb = h1 - (b - 1) * L; b = 1; }
        if (yb - ya < 0.05) continue;
        const u = e > 0 ? a : 1 - a, v = e > 0 ? b : 1 - b, A1 = at(u - w, ya), B1 = at(u + w, ya), C1 = at(v + w, yb), D1 = at(v - w, yb);
        K.quad(A.paint, A1, B1, C1, D1, WIRE, {}); K.quad(A.paint, B1, A1, D1, C1, WIRE, {});
      }
      const c = W(Math.min(t0, t1) - 0.04, Math.min(a0, a1) - 0.04), d = W(Math.max(t0, t1) + 0.04, Math.max(a0, a1) + 0.04);
      K.addCol(Math.min(c[0], d[0]), Math.max(c[0], d[0]), Math.min(c[1], d[1]), Math.max(c[1], d[1]), y0, y0 + H, "fence");
    };
    // a picket fence: posts, two rails, the pickets as leaves (the island's own
    // picket run is boxes all through: 4,000 vertices on a 20 m front)
    const picket = function (t0, a0, t1, a1, gaps) {
      const along = Math.abs(t1 - t0) >= Math.abs(a1 - a0);
      const fix = along ? a0 : t0;
      let segs = [[along ? Math.min(t0, t1) : Math.min(a0, a1), along ? Math.max(t0, t1) : Math.max(a0, a1)]];
      for (const g of (gaps || [])) {
        const nxt = [];
        for (const sg of segs) { const a = g.at - g.w / 2, b = g.at + g.w / 2; if (b <= sg[0] || a >= sg[1]) { nxt.push(sg); continue; } if (a - sg[0] > 0.5) nxt.push([sg[0], a]); if (sg[1] - b > 0.5) nxt.push([b, sg[1]]); }
        segs = nxt;
      }
      const WH = COL.paintWhite;
      const B2 = function (u0, u1, ya, yb, hw) { if (along) bx(A.wood, u0, u1, ya, yb, fix - hw, fix + hw, WH, {}); else bx(A.wood, fix - hw, fix + hw, ya, yb, u0, u1, WH, {}); };
      for (const sg of segs) {
        const L = sg[1] - sg[0], np = Math.max(1, Math.round(L / 2.4));
        for (let i = 0; i <= np; i++) { const u = sg[0] + L * i / np; B2(u - 0.045, u + 0.045, y0 - 0.1, y0 + 1.05, 0.045); B2(u - 0.062, u + 0.062, y0 + 1.05, y0 + 1.075, 0.062); }
        for (const ry of [0.24, 0.72]) B2(sg[0], sg[1], y0 + ry, y0 + ry + 0.07, 0.016);
        const n = Math.max(2, Math.round(L / (LITE ? 0.2 : 0.15)));
        for (let i = 0; i < n; i++) {
          const u = sg[0] + L * (i + 0.5) / n;
          if (along) leaf2(A.wood, u - 0.037, fix + 0.02, u + 0.037, fix + 0.02, y0 + 0.07, y0 + 0.94, WH);
          else leaf2(A.wood, fix + 0.02, u - 0.037, fix + 0.02, u + 0.037, y0 + 0.07, y0 + 0.94, WH);
          if (LITE) continue;
          const v = function (du, h) { const q = along ? W(u + du, fix + 0.02) : W(fix + 0.02, u + du); return new K.V3(q[0], y0 + h, q[1]); }, l = v(-0.037, 0.94), r = v(0.037, 0.94), m = v(0, 0.99);
          K.tri(A.wood, l, r, m, WH, {}); K.tri(A.wood, r, l, m, WH, {});
        }
        if (along) solid(sg[0], sg[1], y0, y0 + 0.95, fix - 0.06, fix + 0.06, "fence"); else solid(fix - 0.06, fix + 0.06, y0, y0 + 0.95, sg[0], sg[1], "fence");
      }
    };
    // a rendered garden wall 0.8 m high with a coping, a pier at each end of a run
    const low = function (t0, a0, t1, a1, gaps) {
      const along = Math.abs(t1 - t0) >= Math.abs(a1 - a0), fix = along ? a0 : t0;
      let segs = [[along ? Math.min(t0, t1) : Math.min(a0, a1), along ? Math.max(t0, t1) : Math.max(a0, a1)]];
      for (const g of gaps || []) { const nxt = []; for (const s of segs) { const a = g.at - g.w / 2, b = g.at + g.w / 2; if (b <= s[0] || a >= s[1]) { nxt.push(s); continue; } if (a - s[0] > 0.5) nxt.push([s[0], a]); if (s[1] - b > 0.5) nxt.push([b, s[1]]); } segs = nxt; }
      const B2 = function (u0, u1, ya, yb, hw, col, o) { if (along) bx(A.mason, u0, u1, y0 + ya, y0 + yb, fix - hw, fix + hw, col, o); else bx(A.mason, fix - hw, fix + hw, y0 + ya, y0 + yb, u0, u1, col, o); };
      for (const s of segs) {
        B2(s[0] + 0.17, s[1] - 0.17, -0.1, 0.74, 0.1, tone, { ao: y0, aoK: 0.4, aoH: 0.4 }); B2(s[0] + 0.17, s[1] - 0.17, 0.74, 0.8, 0.135, COL.capstone, {});
        for (const u of [s[0], s[1]]) { B2(u - 0.17, u + 0.17, -0.1, 0.89, 0.17, tone, { ao: y0 }); B2(u - 0.2, u + 0.2, 0.89, 0.95, 0.2, COL.capstone, {}); }
        if (along) solid(s[0] - 0.17, s[1] + 0.17, y0, y0 + 0.95, fix - 0.17, fix + 0.17, "fence"); else solid(fix - 0.17, fix + 0.17, y0, y0 + 0.95, s[0] - 0.17, s[1] + 0.17, "fence");
      }
    };
    // a 1.8 m board fence (timber) or a rendered garden wall, back from the street or along it
    const mine = p.cx + "," + p.cz, piers = (PIERS.get(root) || []).filter(function (q) { return q[2] !== mine; }); PIERS.set(root, piers);
    const tall = function (kind, t0, a0, t1, a1) {
      const along = Math.abs(t1 - t0) >= Math.abs(a1 - a0);
      const lo = along ? Math.min(t0, t1) : Math.min(a0, a1), hi = along ? Math.max(t0, t1) : Math.max(a0, a1);
      if (hi - lo < 0.5) return;
      const fix = along ? a0 : t0;
      const B2 = function (acc, u0, u1, ya, yb, hw, col, o) { if (along) bx(acc, u0, u1, ya, yb, fix - hw, fix + hw, col, o); else bx(acc, fix - hw, fix + hw, ya, yb, u0, u1, col, o); };
      if (kind === "wall") {
        B2(A.mason, lo, hi, y0 - 0.2, y0 + 1.85, 0.11, tone, { ao: y0, aoK: 0.35, aoH: 0.5 });
        B2(A.mason, lo - 0.02, hi + 0.02, y0 + 1.85, y0 + 1.92, 0.16, COL.capstone, {});
        for (let u = lo; u <= hi + 0.01; u += Math.max(2.4, (hi - lo) / Math.max(1, Math.round((hi - lo) / 3.2)))) { const c = along ? W(u, fix) : W(fix, u); if (piers.some(function (q) { return Math.abs(q[0] - c[0]) < 0.3 && Math.abs(q[1] - c[1]) < 0.3; })) continue; piers.push([c[0], c[1], mine]); B2(A.mason, u - 0.19, u + 0.19, y0 - 0.2, y0 + 2.0, 0.19, tone, { ao: y0 }); }      // (one at a corner, not one of each wall's)
      } else {
        const col = K.vary(COL.timber, h01(p.cx, p.cz, 0x7dc), 0.2);
        // a bay between two posts: its boards drawn on one panel (a board is 14 cm), sagging a little out of line
        const n = Math.max(1, Math.ceil((hi - lo) / 2.4 - 0.05));
        for (let i = 0; i < n; i++) {
          const a = lo + (hi - lo) * i / n, b = lo + (hi - lo) * (i + 1) / n, u = (a + b) / 2, top = y0 + 1.8 - 0.04 * h01(u, fix, 0x7de), bc = K.vary(col, h01(u, fix, 0x7dd), 0.08);
          if (along) leaf2(A.wood, a, fix, b, fix, y0 + 0.04, top, bc); else leaf2(A.wood, fix, a, fix, b, y0 + 0.04, top, bc);
          if (SK) for (const e of [-1, 1]) {
            const o = 0.012 * e, P = along ? W(a, fix + o) : W(fix + o, a), Q = along ? W(b, fix + o) : W(fix + o, b), R = along ? W(a, fix + 1) : W(fix + 1, a), O = along ? W(a, fix) : W(fix, a);
            const nx2 = (R[0] - O[0]) * e, nz2 = (R[1] - O[1]) * e, dx = Q[0] - P[0], dz = Q[1] - P[1], fwd = -dz * nx2 + dx * nz2 > 0;      // (U x up points out of this side)
            const S = fwd ? P : Q, U = fwd ? [dx, 0, dz] : [-dx, 0, -dz];
            SK.quad(skHost, [S[0], y0 + 0.04, S[1]], U, [0, top - y0 - 0.04, 0], SK.MAT.paling, hexOf(bc), { zone: "foot" });
          }
        }
        for (const ry of [0.35, 1.45]) B2(A.wood, lo, hi, y0 + ry, y0 + ry + 0.09, 0.045, K.shade(col, 0.85), {});
        for (let u = lo; u <= hi + 0.01; u += 2.4) { B2(A.wood, u - 0.058, u + 0.058, y0 - 0.1, y0 + 1.86, 0.06, K.shade(col, 0.8), { ao: y0 }); B2(A.wood, u - 0.07, u + 0.07, y0 + 1.86, y0 + 1.89, 0.08, K.shade(col, 0.95), {}); }
      }
      if (along) solid(lo, hi, y0, y0 + 1.85, fix - 0.1, fix + 0.1, "fence"); else solid(fix - 0.1, fix + 0.1, y0, y0 + 1.85, lo, hi, "fence");
    };

    // ---- THE GARAGE WING, or (a poor street) a carport over the drive ---------------
    let garageRect = null, garageDoors = null, gateRec = null;
    const doorV = { p: [], n: [], c: [] };                          // the shut doors' own corners, kept apart so they can be put away
    let gFront = hA1;                                               // where the drive ends
    const gSnap = Object.create(null);
    for (const k in A) gSnap[k] = A[k].p.length;
    const gc0 = K.out.colliders.length;
    if (G) {
      const g0 = G.t - G.w / 2, g1 = G.t + G.w / 2, spec = G.kind != null;       // spec: a metro house's garage is its spec's, city/metro_fabric.js draws the same one far
      gFront = hA1 - (spec ? 0.3 : HL.GARAGE_SET);
      // (low enough that a one-storey house's eave passes over its roof)
      const gBack = gFront - G.d, gh = spec ? 2.9 : 2.6, wl = 0.165, dh = 2.18, att = p.t > G.t ? 1 : -1;          // att: which side the house is on
      const body = lin(pal.body), roofHex = pal.roof;
      const wallO = { ao: y0, aoK: 0.2, aoH: 0.6 };
      // A ROOM, not a block: a slab, three walls, a ceiling, and a front wall
      // with an opening for each door (the doors are instances that roll up)
      bx(A.mason, g0, g1, y0 - 0.25, y0 + 0.03, gBack, gFront, K.shade(COL.concrete, 0.9), {});
      bx(A.paint, g0, g1, y0, y0 + gh, gBack, gBack + wl, body, wallO);
      bx(A.paint, g0, g0 + wl, y0, y0 + gh, gBack + wl, gFront, body, wallO);
      bx(A.paint, g1 - wl, g1, y0, y0 + gh, gBack + wl, gFront, body, wallO);
      bx(A.paint, g0 + wl, g1 - wl, y0 + gh - 0.1, y0 + gh, gBack + wl, gFront - wl, K.shade(body, 0.8), {});
      bx(A.mason, g0 - 0.03, g1 + 0.03, y0 - 0.25, y0 + 0.2, gBack - 0.03, gBack + 0.02, lin(shadeHex(pal.body, 0.75)), {});
      const nD = garageDoorsOf(p);
      const dw = nD === 1 ? G.w - 0.9 : (G.w - 1.2) / 2;
      const dCol = lin(shadeHex(pal.trim, 0.97));
      const ops = [];
      for (let i = 0; i < nD; i++) { const c = nD === 1 ? G.t : G.t + (i ? 1 : -1) * (dw / 2 + 0.15); ops.push([c - dw / 2, c + dw / 2]); }
      let cur = g0 + wl;
      for (const op of ops.concat([[g1 - wl, g1 - wl]])) {
        if (op[0] - cur > 0.02) { bx(A.paint, cur, op[0], y0, y0 + gh - 0.1, gFront - wl, gFront - 0.006, body, wallO); solid(cur, op[0], y0, y0 + gh, gFront - wl, gFront, "garage"); }
        cur = op[1];
      }
      garageDoors = [];
      // a sectional door, shut, drawn flat: four sections of four panels, the top row glazed
      const shutDoor = function (t0, t1, y, h, a, col) {
        const q = function (u0, u1, v0, v1, d, c) {
          const P = W(t0 + (t1 - t0) * u0, a + d), Q = W(t0 + (t1 - t0) * u1, a + d), L = [[P, v0], [Q, v0], [Q, v1], [P, v1]], fwd = (Q[1] - P[1]) * nx - (Q[0] - P[0]) * nz < 0;
          for (const i of fwd ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { doorV.p.push(L[i][0][0], y + h * L[i][1], L[i][0][1]); doorV.n.push(nx, 0, nz); doorV.c.push(c[0], c[1], c[2]); }
        };
        q(0, 1, 0, 1, 0, K.shade(col, 0.55));
        if (LITE) { for (let k = 0; k < 4; k++) q(0, 1, k / 4 + 0.007, (k + 1) / 4 - 0.007, 0.008, k === 3 ? K.shade(col, 0.7) : col); return; }
        for (let k = 0; k < 4; k++) {
          q(0, 1, k / 4 + 0.007, (k + 1) / 4 - 0.007, 0.008, col);
          for (let i = 0; i < 4; i++) q(0.025 + i * 0.25, 0.225 + i * 0.25, k / 4 + 0.055, (k + 1) / 4 - 0.055, 0.016, k === 3 ? K.shade(col, 0.16) : K.shade(col, 0.92));
        }
      };
      for (const op of ops) {
        bx(A.paint, op[0], op[1], y0 + dh + 0.04, y0 + gh - 0.1, gFront - wl, gFront, body, {});       // over the door
        const c = W((op[0] + op[1]) / 2, gFront - 0.1);
        shutDoor(op[0], op[1], y0 + 0.02, dh + 0.02, gFront - 0.05, dCol);
        garageDoors.push({ x: c[0], z: c[1], y: y0 + 0.02, w: op[1] - op[0], h: dh + 0.02, col: dCol, inst: -1,
          solid: solid(op[0], op[1], y0, y0 + dh, gFront - 0.14, gFront - 0.04, "garage-door") });
      }
      // what a garage keeps: a shelf across the back with paint tins and boxes
      // on it, a workbench down one side of a double one
      if (!LITE) {
        const TB = lin(0x6a5a44), s0 = g0 + wl + 0.25, s1 = g1 - wl - 0.25;
        bx(A.wood, s0, s1, y0 + 1.35, y0 + 1.39, gBack + wl, gBack + wl + 0.36, TB, {});
        bx(A.wood, s0, s1, y0 + 1.85, y0 + 1.89, gBack + wl, gBack + wl + 0.36, TB, {});
        const TIN = [[0.5, 0.12, 0.1], [0.12, 0.25, 0.42], [0.6, 0.55, 0.42], [0.2, 0.2, 0.2], [0.45, 0.32, 0.16]];
        const nt = Math.max(3, Math.round((s1 - s0) / 0.55));
        for (let i = 0; i < nt; i++) {
          const u = s0 + (s1 - s0) * (i + 0.5) / nt, hh = h01(u, gBack, 0x7f8), up = i & 1;
          bx(A.paint, u - 0.11 - hh * 0.08, u + 0.11 + hh * 0.08, y0 + (up ? 1.89 : 1.39), y0 + (up ? 1.89 : 1.39) + 0.18 + hh * 0.16, gBack + wl + 0.05, gBack + wl + 0.3, TIN[(hh * TIN.length) | 0], {});
        }
        if (G.w > 5) {
          const side = p.gs > 0 ? g1 - wl : g0 + wl, sg = p.gs > 0 ? -1 : 1;
          bx(A.wood, Math.min(side, side + sg * 0.6), Math.max(side, side + sg * 0.6), y0 + 0.86, y0 + 0.92, gBack + 1.2, gBack + 3.4, TB, {});
          bx(A.wood, Math.min(side, side + sg * 0.55), Math.max(side, side + sg * 0.55), y0, y0 + 0.86, gBack + 1.25, gBack + 3.35, K.shade(TB, 0.7), {});
          solid(Math.min(side, side + sg * 0.6), Math.max(side, side + sg * 0.6), y0, y0 + 0.92, gBack + 1.2, gBack + 3.4, "bench");
        }
      }
      // its outside is the house's own carpentry: the same boards on the same foundation, a gable whose end faces the street
      const HP = CBZ.HOUSE_PARTS, F = CBZ.FACADE_F;
      let dressed = !!p.estate;      // (an estate's garage walls and roof are the house's: city/estates.js grounds)
      if (HP && F && !dressed) {
        const C = W(G.t, (gFront + gBack) / 2), last = [], boards = [], grade = CBZ.cityGradeHex || function (h) { return h; };
        const side = alongX ? (nz > 0 ? 1 : 0) : (nx > 0 ? 3 : 2), sg = side === 1 || side === 2 ? 1 : -1;          // sg: which way a face's own t runs against the lot's
        const gctx = {
          lite: LITE,
          w: alongX ? G.w : G.d, d: alongX ? G.d : G.w, storeys: 1, FH: gh, rTop: gh, pp: 0, doorSide: side, noDoor: true, ox: C[0], oz: C[1], oy: y0,
          hash: function (s2) { return h01(p.cx, p.cz, s2 + 0x7d3); }, late: last, crown: { boxes: [] },
          fix: function (kind, x, y, z, fx, fz, o) { if (CBZ.wallFix) CBZ.wallFix.fit((p.lot && p.lot.building && p.lot.building.group) || null, kind, C[0] + x, y0 + y, C[1] + z, fx, fz, o); },
          boards: function () { return boards; },
          stands: function (list) { for (const q of list) shed.push(q[0] + C[0], q[1] + C[0], q[2] + y0, q[3] + y0, q[4] + C[1], q[5] + C[1]); },
          lbox: function (x, y, z, w, h, d, col) { boards.push([x, y, z, w, h, d, col]); K.box(A.paint, C[0] + x, y0 + y, C[1] + z, w, h, d, 0, lin(grade(col)), {}); },
          part: function (geo) {
            const P = geo.attributes.position.array, N = geo.attributes.normal.array, V = geo.attributes.color.array, I = geo.index.array, a = A.paint;
            for (let q = 0; q < I.length; q++) { const v = I[q] * 3; a.p.push(P[v] + C[0], P[v + 1] + y0, P[v + 2] + C[1]); a.n.push(N[v], N[v + 1], N[v + 2]); a.c.push(V[v], V[v + 1], V[v + 2]); }
            return { parent: root, material: { vertexColors: true } };
          },
        };
        gctx.dbox = gctx.lbox;
        try {
          const gp = HP.asOwn(pal), H = HP.begin(gctx, F), df = H.df, wm = gp.mat || "lap", SK = 0.035, stone = gp.mat === "brick" || gp.mat === "adobe";
          if (gp.wear != null) H.wear = gp.wear;
          const holes = ops.map(function (op) { const a = sg * -(op[0] - G.t), b = sg * -(op[1] - G.t); return { s: df.s, k: 0, door: true, t0: Math.min(a, b), t1: Math.max(a, b), y0: -0.3, y1: dh + 0.04 }; });
          const flat = gp.flat, kind = garageRoof(p), pitch = G.pitch || 0.55, top = flat ? gh + 0.34 : kind === "hip" ? gh - 0.02 : gh + 0.004;
          H.foundation(holes, { top: 0.22, proj: SK + 0.04, skin: SK, col: 0x9c998f, mat: "block", vents: false });
          // (not the side that stands against the house: that skin was in the house's wall, its back in the wall's face)
          { const hx = tx * att, hz = tz * att, s = alongX ? (hx > 0 ? 3 : 2) : (hz > 0 ? 1 : 0), all = H.faces; if (gBack > hA0 - 0.01) H.faces = all.filter(function (f) { return f.s !== s; });
          H.skinAll(0.22, top, holes, gp.body, SK, { mat: wm, foot: true, eave: kind === "hip" && !flat });
          H.faces = all; }
          if (!stone && wm !== "stucco") H.cornerBoards(0.22, gh - 0.14, 0.11, SK + 0.031, gp.trim);
          for (const h of holes) {
            // the opening is cased, with a drip cap; weatherstrip down its jambs
            for (const e of [[h.t0 - 0.13, h.t0 + 0.003], [h.t1 - 0.003, h.t1 + 0.13]]) H.mb(df, e[0], e[1], 0, dh + 0.17, SK, SK + 0.035, gp.trim);
            H.mb(df, h.t0, h.t1, dh + 0.04, dh + 0.17, SK, SK + 0.035, gp.trim);
            H.mb(df, h.t0 - 0.16, h.t1 + 0.16, dh + 0.17, dh + 0.2, SK, SK + 0.07, gp.trim);
          }
          // a lantern on the pier away from the house (the front door has its own)
          { const e = sg * att, t = e * (Math.max.apply(null, holes.map(function (h) { return e * (e > 0 ? h.t1 : h.t0); })) + 0.28); if (Math.abs(t) < G.w / 2 - 0.09) H.fix(df, "lantern", t, 1.9, SK); }
          if (flat) {
            for (const f of H.faces) { const e = f.span / 2 + (f.horiz ? SK + 0.03 : 0); H.fb(f, -e, e, top, top + 0.06, -0.2, SK + 0.03, stone ? gp.body : gp.trim); }
            H.ab(-H.W / 2 + 0.1, H.W / 2 - 0.1, gh, gh + 0.06, -H.D / 2 + 0.1, H.D / 2 - 0.1, 0x6f6c66);
          } else {
            const hx = tx * att, hz = tz * att, houseF = alongX ? (hx > 0 ? 3 : 2) : (hz > 0 ? 1 : 0), wallV = (hx + hz > 0 ? 1 : -1) * G.w / 2;
            H.frieze(gh - 0.02, 0.14, SK, gp.trim, H.faces.filter(function (f) { return f.s !== houseF && (kind === "hip" || f.horiz !== df.horiz); }));
            // the roof stops at the house's wall on that side; on the other its eave is close, a neighbour's garage may stand there
            const eave = G.eave != null ? G.eave : 0.16, yHit = gh + 0.07 + eave * pitch;
            const r = H.roof({ kind: kind, axis: alongX ? "z" : "x", base: gh, pitch: pitch, step: 0.2, eave: eave, rake: 0.25, v0clip: wallV < 0 ? wallV : null, v1clip: wallV > 0 ? wallV : null,
              roof: gp.roof, mat: gp.roofMat, roof2: shadeHex(gp.roof, 0.9), core: gp.body, coreMat: wm, coreProj: SK, soffit: gp.trim, fascia: gp.trim, gutter: shadeHex(gp.trim, 0.92), ridge: shadeHex(gp.roof, 0.8), rakeBoard: true, hipCaps: true });
            if (kind !== "hip" && r.top - gh > 1) H.gableVent(df, gh + (r.top - gh) * 0.42, 0.5, 0.36, gp.trim);
            // lead where that slope runs in under the house's boards
            if (H.free) {
              const s = Math.sign(wallV), v0 = wallV - s * 0.2, v1 = wallV - s * 0.1, e = G.d / 2 + (kind === "hip" ? -0.1 : 0.2), Y0 = yHit + 0.2 * pitch + 0.012, Y1 = yHit + 0.1 * pitch + 0.16;
              const L = alongX ? [[v0, Y0, -e], [v0, Y0, e], [v1, Y1, e], [v1, Y1, -e]] : [[-e, Y0, v0], [e, Y0, v0], [e, Y1, v1], [-e, Y1, v1]];
              H.mesh.poly(L, alongX ? [-s, 0.6, 0] : [0, 0.6, -s], 0x767c80);
            }
            H.downpipes(SK, { only: houseF ^ 1 });
          }
          for (const fn of last) fn([]);
          dressed = true;
        } catch (e) { if (window.console) console.warn("[house lot garage]", e); }
      }
      // a flat roof: a fascia slab oversailing a little
      if (!dressed) bx(A.paint, g0 - 0.3, g1 + 0.3, y0 + gh, y0 + gh + 0.3, gBack - 0.3, gFront + 0.3, lin(pal.flat ? pal.trim : pal.roof), {});
      solid(g0, g1, y0, y0 + gh, gBack, gBack + wl, "garage");
      solid(g0, g0 + wl, y0, y0 + gh, gBack + wl, gFront, "garage");
      solid(g1 - wl, g1, y0, y0 + gh, gBack + wl, gFront, "garage");
      garageRect = (function () { const a = W(g0, gBack), b = W(g1, gFront); return { minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]) }; })();
    } else if ((p.carport != null ? p.carport : (tier === "poor" && h01(p.cx, p.cz, 0x7e2) < 0.55)) && Math.abs(dC) > 0.5
      && (dC - driveHalf - 0.1 > hT1 || dC + driveHalf + 0.1 < hT0) && !porches.some(function (f) { return dC + driveHalf + 0.3 > f.t0 && dC - driveHalf - 0.3 < f.t1; })) {
      // a carport: four posts and a tin roof over the head of a drive that runs beside the house (before it, it would stand in the porch)
      const c0t = dC - driveHalf + 0.1, c1t = dC + driveHalf - 0.1, ca0 = hA1 + 0.15, ca1 = hA1 + 4.6;
      for (const tt of [c0t, c1t]) for (const aa of [ca0 + 0.1, ca1 - 0.1]) { const q = W(tt, aa); K.cylY(A.paint, q[0], y0, q[1], 0.05, 0.05, 2.3, 6, COL.galv, { ao: y0 }); solid(tt - 0.06, tt + 0.06, y0, y0 + 2.3, aa - 0.06, aa + 0.06, "post"); }
      // two plates, three purlins across them, corrugated sheet laid with a fall to the street
      for (const tt of [c0t, c1t]) bx(A.wood, tt - 0.05, tt + 0.05, y0 + 2.2, y0 + 2.31, ca0 - 0.1, ca1 + 0.1, COL.timberGrey, {});
      for (const k of [0.02, 0.5, 0.98]) { const a = ca0 + (ca1 - ca0) * k; bx(A.wood, c0t - 0.12, c1t + 0.12, y0 + 2.31, y0 + 2.37, a - 0.04, a + 0.04, COL.timberGrey, {}); }
      const hiY = y0 + 2.46, loY = y0 + 2.38, e0 = c0t - 0.16, e1 = c1t + 0.16, b0 = ca0 - 0.2, b1 = ca1 + 0.35;
      const V = function (t, a, y) { const q = W(t, a); return [q[0], y, q[1]]; }, v3 = function (v, dy) { return new K.V3(v[0], v[1] + dy, v[2]); };
      let q4 = [V(e0, b1, loY), V(e1, b1, loY), V(e1, b0, hiY), V(e0, b0, hiY)];
      if ((q4[1][2] - q4[0][2]) * (q4[3][0] - q4[0][0]) - (q4[1][0] - q4[0][0]) * (q4[3][2] - q4[0][2]) < 0) q4 = [q4[1], q4[0], q4[3], q4[2]];
      K.quad(A.paint, v3(q4[0], 0), v3(q4[1], 0), v3(q4[2], 0), v3(q4[3], 0), COL.roofTin, {});
      K.quad(A.paint, v3(q4[1], -0.02), v3(q4[0], -0.02), v3(q4[3], -0.02), v3(q4[2], -0.02), K.shade(COL.roofTin, 0.6), {});
      const d4 = function (a, b) { return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; };
      if (SK) SK.quad(skHost, [q4[0][0], q4[0][1] + 0.01, q4[0][2]], d4(q4[0], q4[1]), d4(q4[0], q4[3]), SK.MAT.corrugated, hexOf(COL.roofTin), { wear: Math.max(1, pal.wear | 0) });
    }
    const garageRawCols = K.out.colliders.slice(gc0);
    const gBuf = { p: [], n: [], c: [] };
    const stood = shed.length ? Float32Array.from([...(house || []), ...shed]) : house;
    if (K.apart) K.apart(A, stood);
    for (const k in A) {
      const a = A[k], s = gSnap[k] || 0;
      if (a.B) { let i = a.B.length; while (i && a.B[i - 2] * 3 > s) i -= 3; a.B.length = i; }
      if (a.p.length > s) {
        for (let vi = s; vi < a.p.length; vi++) {
          gBuf.p.push(a.p[vi]);
          gBuf.n.push(a.n[vi]);
          gBuf.c.push(a.c[vi]);
        }
        a.p.length = s; a.n.length = s; a.c.length = s;
      }
    }

    // A narrow evergreen bed in the garden's unused corners. A trunk
    // and a single tapered crown stay in the lot's one static draw.
    const cypress = function (t, a, h) {
      const [x,z] = W(t,a);
      K.cylY(A.wood,x,y0,z,.115,.08,h*.3,6,COL.timberGrey,{open:true});
      bush(x, z, .56, h, "column", 0x7f8, 0);
    };
    // ---- THE DRIVE: a poured slab from the street to the garage door ----------------
    // (drawn 2 cm proud of the lot: extends across metro verge so it reaches the kerb cleanly)
    {
      const verge = p.verge || 0;
      const d0 = gFront + 0.02, d1 = halfA - 0.02 + verge;
      const base = tier === "poor" ? K.shade(COL.concrete, 0.82) : tier === "rich" ? K.shade(COL.concrete, 1.12) : COL.concrete;
      const drawDriveRun = function (a0, a1, yTop, saltOff) {
        const span = a1 - a0;
        if (span <= 0.04) return;
        const n = Math.max(1, Math.round(span / 2.6));
        const gap = span > 0.08 ? 0.035 : 0;
        for (let i = 0; i < n; i++) {
          const a = a0 + span * i / n, b = a0 + span * (i + 1) / n - (i + 1 < n ? 0.035 : gap);
          pour(dC - driveHalf, dC + driveHalf, a, b, yTop, K.vary(base, h01(p.cx + i + saltOff, p.cz, 0x7e3), 0.07));
        }
        tread(dC - driveHalf, dC + driveHalf, a0, a1, yTop);
      };
      if (G) taken.push([G.t - G.w / 2, G.t + G.w / 2, gFront - G.d, gFront]);
      if (verge > 0.04) {
        if (p.padDriveRise) {
          drawDriveRun(d0, halfA, y0 + 0.045, 0);
          drawDriveRun(halfA + 0.005, d1, 0.19, 17);
        } else {
          drawDriveRun(d0, d1, y0 + 0.045, 0);
        }
      } else {
        drawDriveRun(d0, halfA - 0.02, y0 + 0.045, 0);
      }
      if (tier === "poor" && !SK) {
        // an oil stain, a crack line
        bx(A.asph, dC - 0.45, dC + 0.25, y0 + 0.047, y0 + 0.056, gFront + 1.5, gFront + 2.4, COL.asphalt, {});
        bx(A.asph, dC - driveHalf + 0.2, dC + driveHalf - 0.5, y0 + 0.047, y0 + 0.055, (d0 + halfA) / 2, (d0 + halfA) / 2 + 0.03, K.shade(COL.concrete, 0.45), {});
      }
    }

    // ---- THE FRONT WALK: door to the street, in poured bays (the island's path) ------
    const walkHits = Math.abs(doorT - dC) < driveHalf + 0.6;     // the door is on the drive: the drive is the walk
    if (!walkHits && halfA - hA1 > 1.0) {
      const walkVerge = p.walkVerge != null ? p.walkVerge : (p.verge || 0);
      walk(doorT, Math.max(hA1 + 0.45, stoopA + 0.02), doorT, halfA - 0.05 + walkVerge, tier === "rich" ? 1.5 : 1.2, tier === "rich" ? COL.pavers : COL.concrete);
      // a leg along the house front to the drive, so the drive also reaches the door
      const dEdge = dC + Math.sign(doorT - dC) * (driveHalf - 0.05);
      if (tier === "rich" && p.front >= 5.4 && Math.abs(doorT-dEdge)>1.35) {
        // Join the drive to the front walk beyond the entrance planters.
        // The old link ran through the flowerbed or was missing altogether.
        const turn = Math.max(hA1+2.82, stoopA+0.75), lo = Math.min(dEdge,doorT), hi = Math.max(dEdge,doorT);
        bx(A.mason, lo, hi, y0-.035,y0+.028, turn-.67,turn+.67, COL.pavers, {});
        taken.push([lo, hi, turn-.67, turn+.67]);
        for (const sd of [-1,1]) {
          const t = dC + sd*(driveHalf-.12);
          bx(A.mason,t-.08,t+.08,y0+.045,y0+.055,gFront+.05,halfA-.1,COL.capstone,{ drop:59 });
        }
        for (const [treeT,a,h] of cypressesOf(p,doorT)) {
          bx(A.soil,treeT-1.03,treeT+1.03,y0-.02,y0+.035,a-.88,a+.88,COL.mulch,{});
          cypress(treeT,a,h);
        }
      } else {
        // (outside the beds, and past the porch)
        const la = Math.max(hA1 + 1.75, stoopA + 0.6);
        if (h01(p.cx, p.cz, 0x7d6) < 0.6 && Math.abs(doorT - dEdge) > 1.2 && la + 1.2 < halfA) walk(doorT + Math.sign(dEdge - doorT) * (tier === "rich" ? 0.77 : 0.62), la, dEdge, la, 1.0, COL.concrete);
      }
      if (tier === "rich" && !p.estate) {
        // low lanterns either side of the walk
        const la0 = Math.max(hA1 + 1.4, stoopA + 0.5);
        for (const aa of [la0, (la0 + halfA - 1.2) / 2, halfA - 1.2]) for (const sd of [-1, 1]) {
          if (!clear(doorT + sd * 1.0, aa, 0.08)) continue;
          if (LITE) { const q = W(doorT + sd, aa); K.cylY(A.paint, q[0], y0, q[1], 0.025, 0.025, 0.42, 4, COL.steelDark, {}); K.cylY(A.paint, q[0], y0 + 0.42, q[1], 0.075, 0.015, 0.09, 6, COL.steelDark, { open: true }); }
          else put("pathLamp", null, doorT + sd * 1.0, aa, y0, 0, 1);
        }
      }
    }

    // ---- UNDER THE WINDOWS: a planted bed along the house front ----------------------
    {
      // each side of the door, off the drive, and round a porch where one stands before the wall: [from, to, how far out]
      const beds = [];
      for (const bd of p.estate ? [] : [[hT0 + 0.3, doorT - 1.25], [doorT + 1.25, hT1 - 0.3]]) {      // (an estate's own garden: city/estates.js grounds)
        let lo = bd[0], hi = bd[1];
        if (hi > dC - driveHalf - 0.2 && lo < dC + driveHalf + 0.2) { if (dC > (lo + hi) / 2) hi = Math.min(hi, dC - driveHalf - 0.2); else lo = Math.max(lo, dC + driveHalf + 0.2); }
        const at = [lo, hi];
        for (const f of porches) for (const e of [f.t0 - 0.12, f.t1 + 0.12]) if (e > lo && e < hi) at.push(e);
        at.sort(function (a, b) { return a - b; });
        for (let i = 0; i + 1 < at.length; i++) {
          const m = (at[i] + at[i + 1]) / 2, out = Math.max.apply(null, [0].concat(porches.map(function (f) { return m > f.t0 - 0.12 && m < f.t1 + 0.12 ? f.a1 - hA1 + 0.05 : 0; })));
          const was = beds[beds.length - 1];
          if (was && was[1] === at[i] && Math.abs(was[2] - out) < 0.02) was[1] = at[i + 1]; else beds.push([at[i], at[i + 1], out]);
        }
      }
      let bi = 0;
      for (const bd of beds) {
        bi++;
        const lo = bd[0], hi = bd[1], f0 = hA1 + bd[2];
        if (tier === "poor") {
          // what grows by itself: a few weeds against the wall
          if (hi - lo > 0.6 && !bd[2]) for (let i = 0, n = Math.max(1, Math.round((hi - lo) / 1.7)); i < n; i++) {
            const v = h01(p.cx + i, p.cz, 0x7f4 + bi), t = lo + (hi - lo) * (i + 0.2 + 0.6 * v) / n, a = f0 + 0.42 + 0.2 * h01(p.cx, p.cz + i, 0x7f5);
            if (v < 0.55) plant(t, a, 0.2 + 0.2 * v, 0.35 + 0.5 * v, "spike", 0x7f6, 0); else plant(t, a, 0.18 + 0.3 * (v - 0.4), 0.3 + 0.5 * (v - 0.4), "loose", 0x7f6, 0);
          }
          continue;
        }
        // (a bed is long enough for three plants, clear of the fence and of anything poured, or there is none)
        const mid = (lo + hi) / 2, half = (hi - lo) / 2;
        if (hi - lo < 1.7 || f0 + 1.3 > halfA - 0.9 || taken.some(function (q) { return mid + half > q[0] + 0.02 && mid - half < q[1] - 0.02 && f0 + 1.2 > q[2] + 0.02 && f0 + 0.1 < q[3] - 0.02; })) continue;
        const soil = hexOf(COL.mulch, 3.6), top = y0 + 0.075;
        bx(A.soil, lo, hi, y0 - 0.02, top - 0.022, f0 + 0.1, f0 + 1.12, COL.mulch, {});
        topSkin(lo, hi, f0 + 0.1, f0 + 1.12, top, "leaf", soil, 0);
        // a row against the wall, clipped where the house is kept, and something low in front of the gaps
        const dry = pal.mat === "adobe" || pal.flat && !kept, n = Math.max(3, Math.round((hi - lo) / (tier === "rich" ? 0.85 : 1.05))), step = (hi - lo) / n, bl = 1 + ((h01(p.cx, p.cz, 0x7d9) * 3) | 0), loose = h01(p.cx, p.cz, 0x7da + bi) < 0.5 || !kept;
        for (let i = 0; i < n; i++) {
          const u = lo + step * (i + 0.5) + 0.12 * (h01(i, p.cx, 0x7e6) - 0.5), v = h01(p.cx + i, p.cz, 0x7e7 + bi);
          if (!kept && n > 3 && v < 0.2) continue;                                      // (one has died)
          const spike = dry ? v < 0.7 : v > 0.82, r = Math.min(step * 0.56, (loose ? 0.36 : 0.4) + 0.1 * v);
          plant(u, f0 + 0.56 + 0.05 * v, spike ? Math.min(0.4, step * 0.6) : r, spike ? 0.6 : (tier === "rich" ? 0.95 : 0.72) + 0.22 * v, spike ? "spike" : loose ? "loose" : "ball", 0x7e8, loose && !spike && kept ? bl : 0);
          if (kept && i < n - 1 && v > 0.35) plant(u + step * 0.5, f0 + 0.92, 0.17, 0.24, "loose", 0x7e9, 1 + ((bl + i) % 3));
        }
        // the edging that holds it: stone, or a board
        const ec = tier === "rich" || h01(p.cx, p.cz, 0x7ea) < 0.4 ? K.shade(COL.concrete, 0.85) : COL.timberGrey;
        bx(A.mason, lo - 0.06, hi + 0.06, y0 - 0.03, y0 + 0.1, f0 + 1.12, f0 + 1.18, ec, {});
        for (const e of [lo - 0.06, hi]) bx(A.mason, e, e + 0.06, y0 - 0.03, y0 + 0.1, f0 + 0.1, f0 + 1.12, ec, {});
        taken.push([lo - 0.06, hi + 0.06, f0, f0 + 1.18]);
      }
    }

    // ---- THE STREET LINE: a fence with a gate on the walk, a gap for the drive ---------
    const style = lineOf(p, tier);
    const fa = halfA - 0.35;                                      // just inside the lot line
    const gateW = tier === "rich" ? 1.5 : 1.1;
    // the mailbox stands at the kerb beside the drive, in the drive's own opening: the fence stops a metre short of it
    let boxS = -(p.gs || 1);
    { const ok = function (s) { const t = dC + s * (driveHalf + 0.45); return Math.abs(t) < halfT - 0.4 && (walkHits || Math.abs(t - doorT) > gateW / 2 + 0.75); }; if (!ok(boxS)) boxS = ok(-boxS) ? -boxS : 0; }
    const boxT = dC + boxS * (driveHalf + 0.45);
    const gaps = [{ at: dC + boxS * 0.4, w: 2 * driveHalf + 0.5 + Math.abs(boxS) * 0.8 }];
    if (!walkHits) gaps.push({ at: doorT, w: gateW });
    if (style === "chain") {
      // the runs between the gaps
      let segs = [[-halfT + 0.3, halfT - 0.3]];
      for (const g of gaps) { const nxt = []; for (const s of segs) { const a = g.at - g.w / 2, b = g.at + g.w / 2; if (b <= s[0] || a >= s[1]) { nxt.push(s); continue; } if (a - s[0] > 0.5) nxt.push([s[0], a]); if (s[1] - b > 0.5) nxt.push([b, s[1]]); } segs = nxt; }
      for (const s of segs) chain(s[0], fa, s[1], fa, 1.2);
    } else if (style === "brick") {
      brick(-halfT + 0.3, fa, halfT - 0.3, fa, gaps);
    } else if (style === "picket") {
      picket(-halfT + 0.3, fa, halfT - 0.3, fa, gaps);
    } else if (style !== "open") {
      low(-halfT + 0.3, fa, halfT - 0.3, fa, gaps);
    }
    // THE GATE on the walk: its posts, and the leaf standing open into the yard
    if (style !== "open" && !walkHits) {
      const gp = W(doorT, fa);
      if (style === "picket" || style === "wall") K.gatePosts(style, gp[0], gp[1], alongX, gateW, tone);
      else if (style === "chain") for (const sd of [-1, 1]) { const q = W(doorT + sd * (gateW / 2 + 0.06), fa); K.cylY(A.paint, q[0], y0 - 0.1, q[1], 0.04, 0.04, 1.4, 8, COL.galv, { ao: y0 }); }      // (a brick wall ends in its own piers)
      // the leaves swing (they are instances, city/house_yard.js's movers): one
      // hinged on a post, or a pair meeting in the middle of a rich walk
      const leaves = tier === "rich" ? [[-1, gateW / 2], [1, gateW / 2]] : [[-1, gateW - 0.06]];
      const gk = style === "picket" ? "picket" : style === "chain" ? "chain" : "iron";
      gateRec = { x: gp[0], z: gp[1], y: y0, nx: nx, nz: nz, tx: tx, tz: tz, half: gateW / 2, kind: gk, leaves: [], ang: 0, want: 0, hold: false,
        col: gk === "picket" ? COL.paintWhite : gk === "chain" ? COL.galv : COL.steelDark };
      for (const lf of leaves) {
        const h = W(doorT + lf[0] * (gateW / 2 - 0.02), fa);
        gateRec.leaves.push({ hx: h[0], hz: h[1], dir: -lf[0], L: lf[1] - 0.04, inst: -1 });
      }
    }
    // A POOR STREET WITH NO FENCE IS STILL SOMEBODY'S YARD: what is left of an
    // old fence, weeds on the line, earth worn bare, things left out the front
    if (style === "open" && tier === "poor") {
      const TW = K.shade(COL.timberGrey, 1.3);
      const side = dC > 0 ? -1 : 1;                               // the side away from the drive
      const f0 = side > 0 ? Math.max(doorT + 1.2, dC + driveHalf + 1.1) : -halfT + 0.4;
      const f1 = side > 0 ? halfT - 0.4 : Math.min(doorT - 1.2, dC - driveHalf - 1.1);
      if (f1 - f0 > 2.4) {
        // the old fence: some posts still standing, a rail hanging off them
        const n = Math.max(2, Math.round((f1 - f0) / 2.2));
        for (let i = 0; i <= n; i++) {
          if (h01(p.cx + i, p.cz, 0x801) < 0.25) continue;       // rotted out
          const u = f0 + (f1 - f0) * i / n, lean = (h01(p.cx, p.cz + i, 0x802) - 0.5) * 0.3;
          const a0 = W(u, fa), a1 = W(u + lean, fa - lean * 0.6);
          K.beam(A.wood, a0[0], y0 - 0.1, a0[1], a1[0], y0 + 0.85, a1[1], 0.045, 0.045, TW, {});
        }
        const r0 = W(f0, fa), r1 = W(f0 + (f1 - f0) * 0.6, fa);
        K.beam(A.wood, r0[0], y0 + 0.62, r0[1], r1[0], y0 + 0.5, r1[1], 0.035, 0.012, TW, {});
      }
      // weeds along the street line
      for (const e of [[-halfT * 0.55, halfT * 0.7], [halfT * 0.5, halfT * 0.6]]) {
        if (Math.abs(e[0] - dC) < driveHalf + 0.8 || Math.abs(e[0] - doorT) < 1.0) continue;
        for (let i = 0; i < 4; i++) {
          const v = h01(p.cx + i, p.cz + e[0], 0x803), t = e[0] + (v - 0.5) * e[1];
          if (Math.abs(t - boxT) < 0.5) continue;
          plant(t, fa - 0.25 - 0.3 * h01(p.cx, p.cz + i, 0x804), 0.16 + 0.2 * v, 0.25 + 0.35 * v, v < 0.7 ? "spike" : "loose", 0x805, 0);
        }
      }
      const ya = (hA1 + fa) / 2;
      // what lives in the front yard: an old sofa against the house, a tyre in the grass
      const st2 = doorT + side * Math.min(2.8, Math.max(1.9, (hT1 - hT0) / 2 - 1.6)), sa = hA1 + 0.62;
      if (Math.abs(st2) < halfT - 1.2 && fa - hA1 > 2.2 && [-0.85, 0, 0.85].every(function (e) { return clear(st2 + e, sa, 0.3); })) {
        taken.push([st2 - 1, st2 + 1, sa - 0.4, sa + 0.4]);
        put("oldSofa", { hex: [0x6f4c40, 0x4f5c4d, 0x7b7268][(hs * 3) | 0] }, st2, sa, y0 + 0.01, 0, 1);
        solid(st2 - 1.0, st2 + 1.0, y0, y0 + 0.8, sa - 0.4, sa + 0.4, "sofa");
      }
      if (Math.abs(doorT - side * 2.4) < halfT - 0.6 && clear(doorT - side * 2.4, ya + 0.6, 0.4)) put("oneTyre", null, doorT - side * 2.4, ya + 0.6, y0, 0, 1);
    }
    // the front yard's side line on the far side from the drive, low, in the street's style
    if (style === "picket" || style === "brick" || style === "wall") {
      const st = -Math.sign(dC || p.gs) * (halfT - 0.3);
      if (hA1 + 0.4 < fa - 0.5) { if (style === "brick") brick(st, hA1 + 0.4, st, fa - 0.3, null); else if (style === "picket") picket(st, hA1 + 0.4, st, fa, null); else low(st, hA1 + 0.4, st, fa, null); }
    }

    // ---- THE BACK YARD -----------------------------------------------------------------
    // (each shared line is drawn by one lot: the +t side here, the back line
    // only on lots facing +x / +z, so two neighbours never stack two fences;
    // a line nobody shares, a corner lot's street side or the back of a lot
    // with nothing behind it, is this lot's own: p.open says which, else the
    // arena's lots are asked who stands across it)
    const alone = function (side) {                               // "lo" | "back"
      if (p.open) return !!p.open[side];
      const A = CBZ.city && CBZ.city.arena, L = A && A.lots;
      if (!L || !p.lot) return false;
      for (let i = 0; i < L.length; i++) {
        const o = L[i];
        if (!o || o === p.lot || o.demolished) continue;
        const dx = o.cx - p.cx, dz = o.cz - p.cz;
        if (Math.abs(dx) > 60 || Math.abs(dz) > 60) continue;
        const dt = dx * tx + dz * tz, da = dx * nx + dz * nz;
        const pw = o.parcel ? o.parcel.w : (o.w || 0) + 3, pd = o.parcel ? o.parcel.d : (o.d || 0) + 3;
        const hT = (alongX ? pw : pd) / 2, hA = (alongX ? pd : pw) / 2;
        if (side === "lo" && Math.abs(da) < halfA && Math.abs(-dt - halfT - hT) < 2.5) return false;
        if (side === "back" && Math.abs(dt) < halfT && Math.abs(-da - halfA - hA) < 2.5) return false;
      }
      return true;
    };
    const backKind = tier === "poor" ? (h01(p.cx, p.cz, 0x7db) < 0.6 ? "chain" : "none") : tier === "rich" ? "wall" : "board";
    const sideT = halfT - 0.05, backA = -halfA + 0.05;
    const yardA = hA0 + Math.min(1.0, p.hd * 0.2);                // the returns to the house's back corners
    const nearA = G ? Math.min(yardA, gFront - G.d - 0.15) : yardA;
    if (backKind !== "none") {
      const line = function (t0, a0, t1, a1) { if (backKind === "chain") chain(t0, a0, t1, a1, 1.5); else tall(backKind, t0, a0, t1, a1); };
      // the returns: from each back corner of the house (or the garage) out to the side line
      const loEdge = G && G.t < p.t ? G.t - G.w / 2 : hT0, hiEdge = G && G.t > p.t ? G.t + G.w / 2 : hT1;
      const loA = G && G.t < p.t ? nearA : yardA, hiA = G && G.t > p.t ? nearA : yardA;
      // (a side gate's width left open in the return on the side away from the drive)
      // The standard 1.5 m side yard used to be fenced right across.
      // Leave the full return open when a 1.2 m walk consumes it.
      const high = sideT-hiEdge, low = sideT+loEdge;
      const gateSide = dC > 0 ? (low >= 1.2 ? -1 : 1) : (high >= 1.2 ? 1 : -1);
      const off = backKind === "chain" ? .13 : .05;          // (a post stands before the house's plinth: at 5 cm its side lay in the plinth's face)
      const hi = hiEdge + (gateSide > 0 ? 1.2 : off);
      const lo = loEdge - (gateSide < 0 ? 1.2 : off);
      if (sideT-hi > .55) line(hi,hiA,sideT,hiA);
      if (lo+sideT > .55) line(-sideT,loA,lo,loA);
      line(sideT, backA, sideT, hiA);
      if (alone("lo")) line(-sideT, backA, -sideT, loA);
      if ((p.backOwn != null ? p.backOwn : nx + nz > 0) || alone("back")) line(-sideT + 0.05, backA, sideT - 0.05, backA);
    }
    // what is in it
    {
      const yd0 = backA + 0.5, yd1 = hA0 - 0.4, depth = yd1 - yd0;
      // Leave a continuous walk at the house and a dry landing on all
      // four sides. The old chairs and dining set shared the same spot,
      // and on the shortest plots their feet actually stood in the pool.
      const house = p.lot && p.lot.building, back = p.backDoor !== undefined ? p.backDoor : house?.backDoor;
      const exit = back ? p.t + back.x * tx + back.z * tz : p.t;
      const pool = tier === "rich" && depth >= 5.2 && p.lotT >= 20 && CBZ.cityPools;
      const half = pool ? Math.min(5.6, p.lotT * 0.19) : 0;
      const end = exit > 0 ? -1 : 1;
      const mid = pool ? end * (half + 3.25)
        : back ? clamp(exit + (exit > p.t ? -3.35 : 3.35), -halfT + 3, halfT - 3) : p.t;
      const diningA = pool ? yd0 + Math.min(2.75, depth * 0.46) : yd1 - Math.min(1.65, depth / 2);
      // The streaming job owns both the chairs and the mesh. On a curved
      // street the mesh will be turned about the house centre afterwards.
      const seat = function (t, a, dir, kind, rise, cushion) {
        if (!CBZ.propRegisterSeat) return;
        const [x, z] = W(t, a), yaw = house?.frameYaw || 0;
        const dx = x - p.x, dz = z - p.z, c = Math.cos(yaw), s = Math.sin(yaw);
        CBZ.propRegisterSeat(p.x + dx * c + dz * s, y0 + rise, p.z + dz * c - dx * s,
          Math.atan2(tx * dir, tz * dir) + yaw, kind, p.lot, { cushion, floorBelow: 0 });
      };
      if (depth >= 2.2 && tier !== "poor") {
        const pw = Math.min(4.2, p.hw - 1.5), pd = Math.min(3.0, depth - 0.4);
        const n = Math.max(2, Math.round(pw / 0.9)), m = Math.max(2, Math.round(pd / 0.9));
        const ta = diningA, tt = mid - (pool ? end : 1) * 0.52;
        bx(A.mason,mid-pw/2,mid+pw/2,y0-.04,y0+.022,ta-pd/2,ta+pd/2,K.shade(COL.pavers,.68),{});
        if (!LITE) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++)
          bx(A.mason, mid - pw / 2 + pw * i / n + 0.01, mid - pw / 2 + pw * (i + 1) / n - 0.01, y0 - 0.04, y0 + 0.03, ta - pd / 2 + pd * j / m + 0.01, ta - pd / 2 + pd * (j + 1) / m - 0.01, K.vary(COL.pavers, h01(p.cx + i, p.cz + j, 0x7f1), 0.1), {drop:59});
        if (pd >= 1.9) {
          const wood = pool ? 0x985f39 : 0x7d6146;
          if (LITE) {
            const wc = lin(wood), leg = function (t, a, h) { bx(A.wood, t - 0.03, t + 0.03, y0 + 0.03, y0 + h, a - 0.03, a + 0.03, wc, { drop: 12 }); };
            bx(A.wood, tt - 0.6, tt + 0.6, y0 + 0.71, y0 + 0.765, ta - 0.4, ta + 0.4, wc, {});
            for (const u of [-0.52, 0.52]) for (const v of [-0.32, 0.32]) leg(tt + u, ta + v, 0.71);
            for (const e of [-1, 1]) { const t = tt + e * 0.97; bx(A.wood, t - 0.23, t + 0.23, y0 + 0.4, y0 + 0.45, ta - 0.23, ta + 0.23, wc, {}); bx(A.wood, t + e * 0.21 - 0.025, t + e * 0.21 + 0.025, y0 + 0.5, y0 + 0.88, ta - 0.23, ta + 0.23, wc, {});
              for (const u of [-0.2, 0.2]) for (const v of [-0.2, 0.2]) leg(t + u, ta + v, u * e > 0 ? 0.5 : 0.4); }
          } else put("yardTable", { hex: wood }, tt, ta, y0 + 0.03, 0, 1);
          for (const e of [-1, 1]) {
            const t = tt + e * 0.97;
            if (!LITE) put("yardChair", pool ? { hex: wood, pad: 0xc9c0a8 } : { hex: wood }, t, ta, y0 + 0.03, -e, 0);
            seat(t, ta, -e, "chair", 0.03, 0.45);
          }
          // One obstacle for the tabletop. The chairs still have room to pull out.
          solid(tt - 0.6, tt + 0.6, y0, y0 + 0.78, ta - 0.4, ta + 0.4, "patio");
          const q = W(mid + (pool ? end : 1) * pw * 0.35, ta + pd * 0.15);
          K.cylY(A.paint, q[0], y0 + 0.55, q[1], 0.26, 0.3, 0.2, 10, COL.steelDark, {});
          K.cylY(A.paint, q[0], y0 + 0.75, q[1], 0.3, 0.12, 0.16, 10, COL.steelDark, {});
          for (const e of [[-0.18, -0.12], [0.18, -0.12], [0, 0.2]]) K.cylY(A.paint, q[0] + e[0], y0 + 0.03, q[1] + e[1], 0.015, 0.015, 0.53, 5, COL.galv, {});
          if (pool) {
            // Slatted cedar shade above the table. The grill stays in the open.
            for (const s of [-1, 1]) {
              for (const f of [-1, 1]) bx(A.wood, tt + 1.45*s - .055, tt + 1.45*s + .055, y0+.03, y0+2.34, ta + 1.18*f - .055, ta + 1.18*f + .055, wood, {});
              bx(A.wood, tt-1.67, tt+1.67, y0+2.34, y0+2.52, ta+1.18*s-.06, ta+1.18*s+.06, wood, {});
            }
            for (let i=-4;i<=4;i++) bx(A.wood, tt+.39*i-.09, tt+.39*i+.09, y0+2.52, y0+2.61, ta-1.43, ta+1.43, wood, {});
          }
        }
      }
      if (pool) {
        const width = Math.min(4.4, depth - 3.05), a0 = yd0 + .8, a1 = a0 + width, ac = (a0+a1)/2;
        const [poolX,poolZ] = W(0,ac);
        CBZ.cityPools.add(root,"yard",poolX,y0+.078,poolZ,alongX?half*2:width,alongX?width:half*2,2.35);
        // The pale stone edge surrounds an open basin. A dark inset
        // separates it from the dry deck and makes the lip legible at dusk.
        const tile = lin(0x27636b), stone = COL.capstone, top = { drop:59 };
        for (const s of [-1,1]) {
          const t = s*(half+.18), a = s<0 ? a0-.18 : a1+.18;
          bx(A.mason, t-.18, t+.18, y0-.05, y0+.115, a0, a1, stone, {});
          bx(A.mason, -half-.36, half+.36, y0-.05, y0+.115, a-.18, a+.18, stone, {});
          bx(A.paint, t-.025, t+.025, y0+.115, y0+.122, a0-.18, a1+.18, tile, top);
          bx(A.paint, -half-.155, half+.155, y0+.115, y0+.122, a-.025, a+.025, tile, top);
        }
        // Wide landing from the actual back door to the water, with a low
        // threshold. Leave the short ends free to climb out and stand up.
        const lo = Math.min(-half-2.85,exit-1), hi = Math.max(half+2.85,exit+1);
        bx(A.mason, lo, hi, y0-.04, y0+.04, a1+.36, hA0, COL.pavers, {});
        // Paver joints and a border on the dry deck need only a top face.
        const grout=K.shade(COL.pavers,.66);
        for(let i=1,n=Math.ceil((hi-lo)/1.48);i<n;i++) {
          const t=lo+(hi-lo)*i/n;
          bx(A.mason,t-.012,t+.012,y0+.04,y0+.047,a1+.36,hA0,grout,top);
        }
        if(back)bx(A.mason, exit-1, exit+1, y0+.04, y0+.1, hA0-.7, hA0, stone, {});
        const bedT = Math.min(halfT-1.45,half+7.4);
        for(const s of [-1,1]) {
          // Step off the deck onto the table or sun terrace without
          // walking in the grass. Leave room by the ladder to step out.
          const t = s*(half+1.27), start = s===end ? diningA+1.48 : ac+1.44;
          bx(A.mason,t-.87,t+.87,y0-.04,y0+.029,start,a1+.36,COL.pavers,{});
          if (bedT < half+6.55) continue;
          const tt = bedT*s;
          bx(A.soil,tt-.96,tt+.96,y0-.04,y0+.032,yd0+.12,yd1-.35,COL.mulch,{});
          for(const aa of [yd0+1.1,yd1-1.32]) cypress(tt,aa,3.5+h01(tt,aa,0x9a3)*1.3);
          const q = W(tt,(yd0+yd1)/2);
          bush(q[0], q[1], .72, 1.0, "ball", 0x7f9, 0);
        }
        // Stainless return rails on the short side, sent to the yard batch.
        for (const s of [-1,1]) {
          const points = [[.48,-.02],[.48,.8],[.36,.95],[.04,.95],[-.1,.82],[-.1,.05]];
          const a = ac + s*.34;
          for (let i=1;i<points.length;i++) {
            const [u,y]=points[i-1], [v,h]=points[i], q=W(end*(half+u),a), r=W(end*(half+v),a);
            K.rod(A.paint,q[0],y0+y,q[1],r[0],y0+h,r[1],.032,6,COL.galv,{open:true});
          }
        }
        // Two upholstered deck chairs face the water across a clear aisle.
        const t = -end * (half+2.6);
        bx(A.wood,t-1.42,t+1.42,y0-.04,y0+.05,ac-1.47,ac+1.47,lin(0x916042),{});
        for (const e of [-1,1]) {
          const a=ac+e*.73;
          put("poolChair",{hex:hs<.5?0x2e7076:0xbd673e},t,a,y0+.05,end,0);
          seat(t,a,end,"deck",.05,.38);
        }
        bx(A.wood,t-.15,t+.15,y0+.05,y0+.45,ac-.15,ac+.15,COL.steelDark,{});
        bx(A.wood,t-.25,t+.25,y0+.45,y0+.5,ac-.25,ac+.25,stone,{});
      }
      const shedT = (dC > 0 ? 1 : -1) * (halfT - 2.6);
      const shed = tier === "mid" && depth >= 2.4 && h01(p.cx, p.cz, 0x7f2) < 0.7 &&
        (Math.abs(shedT-mid) > 3.42 || diningA-yd0 > 3.42) && (!back || Math.abs(shedT-exit) > 2.15);
      if (shed) {
        // a shed in the back corner on the drive's side
        const s0 = shedT, sa = yd0 + 0.9;
        const hx = [0x7a6448, 0x5f6b58, 0x6b5a50, 0x7d7a70][(h01(p.cx, p.cz, 0x7f3) * 4) | 0];
        if (LITE) {
          const c = lin(hx), R = COL.roofTin, v = function (t, y, a) { const q = W(t, a); return new K.V3(q[0], y0 + y, q[1]); };
          bx(A.wood, s0 - 0.92, s0 + 0.92, y0, y0 + 1.75, sa - 0.72, sa + 0.72, c, { drop: 12 });
          bx(A.wood, s0 - 0.42, s0 + 0.42, y0 + 0.05, y0 + 1.65, sa + 0.72, sa + 0.75, K.shade(c, 0.75), {});
          for (const e of [1, -1]) {
            const a = v(s0, 2.2, sa + e * 0.72), b = v(s0 - 0.92, 1.75, sa + e * 0.72), d = v(s0 + 0.92, 1.75, sa + e * 0.72); K.tri(A.wood, a, b, d, c, {}); K.tri(A.wood, a, d, b, c, {});
            const g = [v(s0, 2.25, sa - 0.85), v(s0, 2.25, sa + 0.85), v(s0 + e * 1.06, 1.7, sa + 0.85), v(s0 + e * 1.06, 1.7, sa - 0.85)]; K.quad(A.paint, g[0], g[1], g[2], g[3], R, {}); K.quad(A.paint, g[3], g[2], g[1], g[0], R, {});
          }
        } else put("shed", { hex: hx, n: (hs * 3) | 0 }, s0, sa, y0, 0, 1);
        solid(s0 - 0.95, s0 + 0.95, y0, y0 + 2.0, sa - 0.75, sa + 0.75, "shed");
      }
      if (tier === "poor" && depth >= 1.6) {
        // what got left out the back: a stack of tyres, a rusted drum, a pallet
        const jt = (dC > 0 ? -1 : 1) * (halfT - 2.2), ja = yd0 + 0.8;
        const q = W(jt, ja);
        put("fewTyres", null, jt, ja, y0, 0, 1);
        const r = W(jt + 1.3, ja + 0.2);
        put("drum", { hex: 0x6d4630, rust: 0.9, n: (hs * 3) | 0 }, jt + 1.3, ja + 0.2, y0, 0, 1);
        put("pallet", { n: (hs * 3) | 0 }, jt - 1.2, ja, y0, 1, 0.1);
        K.addCol(q[0] - 0.35, q[0] + 0.35, q[1] - 0.35, q[1] + 0.35, y0, y0 + 0.4, "junk");
        K.addCol(r[0] - 0.3, r[0] + 0.3, r[1] - 0.3, r[1] + 0.3, y0, y0 + 0.86, "junk");
      }
    }

    // ---- THE MAILBOX at the kerb beside the drive, the bin in the side yard -----------
    {
      if (boxS) {
        const q = W(boxT, halfA - 0.25);
        put("houseBox", { hex: [0x2b2f33, 0xb4b2aa, 0x3a4b5c, 0x5a2a26][(h01(q[0], q[1], 0xb31) * 4) | 0], no: String(100 + ((h01(p.cx, p.cz, 0xb32) * 40) | 0) * 2) }, boxT, halfA - 0.25, y0, 0, 1);
        K.addCol(q[0] - 0.14, q[0] + 0.14, q[1] - 0.14, q[1] + 0.14, y0, y0 + 1.25, "mailbox");
      }
      // the wheelie bin: against the house's side wall, on the drive's side
      const bt = dC > p.t ? hT1 + 0.5 : hT0 - 0.5;
      // its handle against the wall, its number to whoever wheels it out
      const bin = function (t, a, dt, da) {
        const q = W(t, a), k = h01(q[0], q[1], 0x7e5);
        put("wheelieBin", { hex: k < 0.55 ? 0x2f4a38 : 0x4a4e52, lid: [0x2f4a38, 0x4a4e52, 0x2a5a92, 0xb08a24][(h01(q[0], q[1], 0x7e6) * 4) | 0], no: String(1 + ((k * 48) | 0)) }, t, a, y0, dt, da);
        K.addCol(q[0] - 0.36, q[0] + 0.36, q[1] - 0.36, q[1] + 0.36, y0, y0 + 1.06, "bin");
      };
      if (Math.abs(bt) < halfT - 0.6 && !(G && Math.abs(bt - G.t) < G.w / 2 + 0.4)) bin(bt, hA1 - 1.3, bt > p.t ? 1 : -1, 0);
      else { const at = dC + Math.sign(dC - p.t || 1) * (driveHalf + 0.5); if (Math.abs(at) < halfT - 0.5) bin(at, gFront + 0.5, 0, 1); }
    }

    // ---- WHERE A CAR STANDS ON THIS LOT (city/realestate.js keeps the owner's there) ----
    // on the drive, its nose to the garage door (or to the house, on a lot with none)
    const standA = Math.min(gFront + 3.1, halfA - 2.5 > gFront + 2.2 ? halfA - 2.5 : gFront + 3.1);
    const heading = Math.atan2(-nx, -nz);
    const stands = [];
    if (driveHalf > 2.4) for (const e of [-1, 1]) { const q = W(dC + e * 1.35, standA); stands.push({ x: q[0], z: q[1], heading: heading }); }
    else { const q = W(dC, standA); stands.push({ x: q[0], z: q[1], heading: heading }); const q2 = W(dC, standA + 5.4); if (standA + 7.4 < halfA) stands.push({ x: q2[0], z: q2[1], heading: heading }); }
    const b = p.lot && p.lot.building;
    if (b && (!b.garage || b.garage.approach || b.garage.house)) b.garage = { x: stands[0].x, z: stands[0].z, heading: heading, stands: stands, spots: [], house: true };

    // ---- WHAT IS SOLID: the fence as runs, the walls, the shed; not the small things ---
    const cols = solidPass(K.out.colliders.slice(c0));
    const colSet = new Set(cols);
    const garageCols = garageRawCols.filter(function (c) { return colSet.has(c); });

    // ---- SEPARATE ATTACHED GARAGE/CARPORT MESH + YARD MESH --------------------------
    let garageMesh = null;
    const nWalls = gBuf.p.length / 3;                               // (its shut doors come after: shutPanels)
    if (gBuf.p.length) {
      for (const k in doorV) for (const v of doorV[k]) gBuf[k].push(v);
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(gBuf.p), 3));
      gGeo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(gBuf.n), 3));
      gGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(gBuf.c), 3));
      gGeo.computeBoundingSphere();
      garageMesh = new THREE.Mesh(gGeo, yardMat());
      garageMesh.castShadow = true; garageMesh.receiveShadow = true;
      garageMesh.matrixAutoUpdate = false; garageMesh.updateMatrix();
      garageMesh.name = "house-lot-garage";
      root.add(garageMesh);
      for (const c of garageCols) if (c.dressing !== "fence") c.ref = garageMesh;
    }

    if (K.apart) K.apart(A, stood);
    let nv = 0;
    for (const k in A) nv += A[k].p.length;
    let mesh = null;
    if (nv) {
      const P = new Float32Array(nv), N = new Float32Array(nv), C = new Float32Array(nv);
      let o = 0;
      for (const k in A) { const a = A[k]; P.set(a.p, o); N.set(a.n, o); C.set(a.c, o); o += a.p.length; }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(C, 3));
      geo.computeBoundingSphere();
      mesh = new THREE.Mesh(geo, yardMat());
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.name = "house-lot";
      root.add(mesh);
      const gcSet = new Set(garageCols);
      for (const c of cols) if (c.dressing !== "fence" && !gcSet.has(c)) c.ref = mesh;
    }
    if (!mesh && !garageMesh) {
      const emptyRes = { mesh: null, garageMesh: null, colliders: cols, garageCols: garageCols, garageRect: garageRect, stand: stands[0] };
      if (p.lot) p.lot._yard = emptyRes;
      if (b) b._yard = emptyRes;
      return emptyRes;
    }
    // what moves here: the gate's leaves, the garage doors, a resident's car
    const rec = { seq: ++RSEQ, mesh: mesh, garageMesh: garageMesh, garageCols: garageCols, down: false,
      lot: p.lot || null, cx: p.cx, cz: p.cz, y0: y0, tier: tier, nx: nx, nz: nz,
      gate: gateRec, doors: garageDoors, doorV: garageDoors ? nWalls : 0, open: 0, want: 0, forced: false, on: false,
      stand: stands[0] || null, car: null, carDone: false };
    if (garageDoors) { const a = W(G.t, gFront + 0.6); rec.gx = a[0]; rec.gz = a[1]; rec.garageBox = garageRect; }
    RECS.push(rec);
    const res = { mesh: mesh, garageMesh: garageMesh, colliders: cols, garageCols: garageCols, garageRect: garageRect, stand: stands[0], rec: rec };
    if (p.lot) p.lot._yard = res;
    if (b) b._yard = res;
    if (p.lot && (p.lot.demolished || (b && b._tornDown) || (CBZ.isBuildingDown && CBZ.isBuildingDown(p.lot, b)))) {
      yardDown(rec);
    }
    return res;
  };

  /* A LOT IS A FEW BOXES. The fence came as one collider a bay (a hedge is
     twenty bushes), and the patio table, the barbecue, the loungers, the
     mailbox and the bin were each solid: ninety colliders round four houses.
     A fence is a run: bays that touch along one line are one box (the gaps,
     a gate or the drive, stay open). The things you could step round are
     not solid. */
  const SOFT = { table: 1, bbq: 1, lounger: 1, mailbox: 1, bin: 1, bench: 1, post: 1, junk: 1, sofa: 1 };
  function solidPass(list) {
    const C = CBZ.colliders, drop = new Set();
    for (const c of list) if (SOFT[c.dressing]) drop.add(c);
    const fence = list.filter(function (c) { return !drop.has(c) && (c.dressing === "fence" || c.dressing === "hedge" || c.dressing === "wall" || c.dressing === "yard"); });
    for (let pass = 0; pass < 3; pass++) {
      for (const a of fence) {
        if (drop.has(a)) continue;
        const ax = a.maxX - a.minX >= a.maxZ - a.minZ;
        for (const c of fence) {
          if (c === a || drop.has(c)) continue;
          const cx = c.maxX - c.minX >= c.maxZ - c.minZ;
          if (cx !== ax) continue;
          const ok = ax ? (Math.abs(c.minZ - a.minZ) < 0.12 && Math.abs(c.maxZ - a.maxZ) < 0.12 && c.minX <= a.maxX + 0.06 && c.maxX >= a.minX - 0.06)
            : (Math.abs(c.minX - a.minX) < 0.12 && Math.abs(c.maxX - a.maxX) < 0.12 && c.minZ <= a.maxZ + 0.06 && c.maxZ >= a.minZ - 0.06);
          if (!ok) continue;
          a.minX = Math.min(a.minX, c.minX); a.maxX = Math.max(a.maxX, c.maxX); a.minZ = Math.min(a.minZ, c.minZ); a.maxZ = Math.max(a.maxZ, c.maxZ);
          a.y0 = Math.min(a.y0, c.y0); a.y1 = Math.max(a.y1, c.y1);
          drop.add(c);
        }
      }
    }
    if (!drop.size) return list;
    // (appended this build and not yet indexed: taken straight off the list)
    let w = 0; for (let i = 0; i < C.length; i++) if (!drop.has(C[i])) C[w++] = C[i];
    C.length = w;
    return list.filter(function (c) { return !drop.has(c); });
  }

  /* A LOT BUILT IN ITS HOUSE'S OWN FRAME (city/house_metro.js: a house on a
     skewed street) is turned onto the street afterwards: its meshes and
     colliders by the caller, its moving parts' records and the car's stand
     here. X: { pt(x, z), dir(x, z) }. */
  HL.turnRec = function (res, X, b) {
    const rec = res && res.rec;
    const tp = function (o, kx, kz) { if (!o) return; const q = X.pt(o[kx], o[kz]); o[kx] = q[0]; o[kz] = q[1]; };
    const td = function (o, kx, kz) { if (!o) return; const q = X.dir(o[kx], o[kz]); o[kx] = q[0]; o[kz] = q[1]; };
    const th = function (st) { if (!st) return; tp(st, "x", "z"); const d = X.dir(Math.sin(st.heading || 0), Math.cos(st.heading || 0)); st.heading = Math.atan2(d[0], d[1]); };
    if (rec) {
      tp(rec, "cx", "cz"); td(rec, "nx", "nz");
      if (rec.gx != null) tp(rec, "gx", "gz");
      if (rec.gate) { tp(rec.gate, "x", "z"); td(rec.gate, "nx", "nz"); td(rec.gate, "tx", "tz"); for (const lf of rec.gate.leaves) tp(lf, "hx", "hz"); }
      if (rec.doors) for (const d of rec.doors) tp(d, "x", "z");
      if (rec.stand && rec.stand !== (b && b.garage && b.garage.stands && b.garage.stands[0])) th(rec.stand);
    }
    if (b && b.garage && b.garage.stands) {
      const S0 = b.garage.stands;
      for (const st of S0) th(st);
      b.garage.x = S0[0].x; b.garage.z = S0[0].z; b.garage.heading = S0[0].heading;
    }
    if (res && res.garageRect) {
      const g = res.garageRect, a = X.pt(g.minX, g.minZ), c = X.pt(g.maxX, g.maxZ), d = X.pt(g.minX, g.maxZ), e = X.pt(g.maxX, g.minZ);
      res.garageRect = { minX: Math.min(a[0], c[0], d[0], e[0]), maxX: Math.max(a[0], c[0], d[0], e[0]), minZ: Math.min(a[1], c[1], d[1], e[1]), maxZ: Math.max(a[1], c[1], d[1], e[1]) };
      if (rec && rec.garageBox) rec.garageBox = res.garageRect;
    }
  };

  CBZ.houseLot = HL;
})();
