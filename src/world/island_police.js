/* ============================================================
   world/island_police.js — THE ISLAND'S POLICE STATION.

   Owner, 2026-10-22: "Police offices: that's where the police are, that's
   where they come from."

   On the islands (mode "archipelago") the force city/police.js runs is
   based in a real building: the island's police station (an island_plan.js
   lot with use "police" once the plan stamps uses; until then the Town
   Hall's civic lot stands in). This file is that building's police half:

     THE STATION   found once per island: its front door on the street, the
                   street it fronts, the kerb a unit pulls up at.
     THE FIT-OUT   a venue fit-out (CBZ.islandVenue.on("police")): it runs
                   when the island is built and goes when the island does.
                   The ground floor is a station's (THE PLAN, below): the
                   public lobby, the front counter across it with glass to
                   the bulkhead and the desk sergeant behind it (a real
                   officer of the force, posted there), the front office, a
                   solid partition with the custody door in it, and behind
                   that the custody corridor with the holding cells off it
                   (block walls to the ceiling, a barred front, a barred door
                   on its hinge, a bench and a steel toilet in each), the
                   evidence store behind its steel door with the station's
                   safe in it, and on a wide plate the custody office. The
                   house furniture is folded away first (CBZ.islandVenue.
                   clear): no sofa in a station.
     THE YARD      cruisers parked out front (nose-in in the forecourt where
                   there is one, else along the kerb). A patrol unit is one
                   of these pulling out (city/police.js spawnPatrolCar takes
                   one through takeCruiser()); an empty bay is refilled only
                   where nobody can see it happen.
     THE CELLS     city/wanted.js's arrest arc on the islands ends here: the
                   ride stops at this kerb, the walk-in goes through the
                   street door, the counter's staff door, the custody door
                   and along the corridor; a petty collar is fined at the
                   counter, anything heavier is walked into a cell and the
                   door is shut on him (lockUp / unlock), and only later
                   does the transfer to the prison come.

   API  CBZ.islandPolice = {
          station()         -> the cityPoliceStation record for the island in
                               force: { x, z (the door), lot: { cx, cz,
                               building: { door:{x,z,nx,nz}, h } }, gate }
          gate(heavy)       -> the arrest arc's gate (wanted.js stationGate shape)
          takeCruiser()     -> a parked cruiser, woken, or null
          lockUp(i?) / unlock(i) / cellAt(x, z) / cells()
          drop(A)           -> the island A's station leaves (its colliders)
          state()
        }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  const CW = 2.3, CD = 2.6;          // a holding cell: 2.3 m wide, 2.6 m deep (a real 7 x 8 ft cell)
  const WALL_T = 0.15;               // the lock-up's own block walls
  const BAR_H = 2.2;                 // the barred front's height (a header wall above it)
  const LEAF_W = 0.86;               // the cell door
  const BAY_N = 3;                   // cruiser bays at the station
  const PT = 0.2;                    // the counter's wall and the custody partition
  const CDW = 1.2;                   // a custody door: an officer and his prisoner abreast
  const DOOR_H = 2.15;

  const STATIONS = new Map();        // arena -> station record
  let active = null;

  function onIsles() { return g.mode === "archipelago"; }

  /* ---- WHICH BUILDING ----------------------------------------------------- */
  function buildingsOf(A) { return (A && (A.fragile || (A.island && A.island.buildings))) || []; }
  function underRoot(b, root) {
    for (let p = b && b.group; p; p = p.parent) if (p === root) return true;
    return false;
  }
  function findStationBuilding(A) {
    const IV = CBZ.islandVenue;
    if (IV && IV.list) {
      try {
        const L = IV.list("police") || [];
        for (const b of L) if (b && !b.fallen && underRoot(b, A.root)) return b;
      } catch (e) {}
    }
    const B = buildingsOf(A);
    for (const b of B) if (b && !b.fallen && (b.use === "police" || (b.lot && b.lot.use === "police"))) return b;
    // until the plan stamps uses: the Town Hall's civic lot
    for (const b of B) if (b && !b.fallen && b.interior && /town hall/i.test(b.name || (b.lot && b.lot.name) || "")) return b;
    let best = null, bd = 1e18;
    for (const b of B) {
      if (!b || b.fallen || !b.interior) continue;
      const k = b.kind || (b.lot && b.lot.kind);
      if (k !== "civic" && k !== "office") continue;
      const d = Math.hypot(b.x - A.center.x, b.z - A.center.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  /* ---- THE BUILDING'S FRAME ---------------------------------------------- */
  // local (door on -z) -> world, through the group the building is drawn in
  function frameOf(b) {
    const grp = b.group;
    grp.updateMatrixWorld(true);
    const M = grp.matrixWorld.clone();
    const yaw = b.rotY || grp.rotation.y || 0;
    const v = new THREE.Vector3();
    return {
      M: M, yaw: yaw,
      w: function (lx, ly, lz) { v.set(lx, ly, lz).applyMatrix4(M); return { x: v.x, y: v.y, z: v.z }; },
      // a local direction in the world (yaw only)
      dir: function (lx, lz) { const c = Math.cos(yaw), s = Math.sin(yaw); return { x: lx * c + lz * s, z: -lx * s + lz * c }; },
    };
  }
  // the ground floor a station has: inside the walls, clear of the stair strip
  // (its wall, once the stairwell is walled off)
  function roomOf(b) {
    const I = b.interior;
    let x0 = I.x0;
    const sw = b._stairwell;
    for (const r of I.keepOut || []) if (r.why === "stairs") x0 = Math.max(x0, sw ? sw.face + 0.02 : r.x1 + 0.08);
    return { x0: x0, x1: I.x1, z0: I.z0, z1: I.z1 };
  }

  /* ---- THE PLAN (building-local: the street door on -z at x = 0, the stair
     strip down the -x side). A station's ground floor, front to back:

       the lobby           the public's: the street door, a bench, the notices
       the front counter   across the room: the counter with glass over it
                           and the bulkhead to the ceiling where the desk
                           sergeant works, solid wall elsewhere; its staff
                           door at the stair end
       the front office    the sergeant's side: his screen, a desk, the files
       the partition       solid, floor to ceiling; the custody door in it,
                           in line behind the counter's door, so the walk-in
                           is one straight line through both
       the corridor        along the back row; the cell doors swing out onto it
       the back row        the cells at the far end from the stair, the
                           evidence store with its steel door, and on a wide
                           plate the custody office at the stair end

     The public never sees a cell: the counter's glass looks at the front
     office, and the two custody doors stand in line at the stair end, where
     what is behind them is the evidence store's shut steel door (on a wide
     plate, the custody office's door). */
  function planFit(b, R) {
    if (!b.interior || !R) return null;
    const X0 = R.x0, X1 = R.x1, Z0 = R.z0, Z1 = R.z1;
    const W = X1 - X0, D = Z1 - Z0;
    const CNT = 0.65;                                    // the counter's depth
    // the depths: the fixed ones, then what is left shared out
    let rest = D - (CNT + PT + CD);
    if (rest < 5.6 || W < CW + WALL_T + 1.9 + 0.2) return null;
    let lobby = 3.0, office = 1.3, corr = 1.3;
    rest -= 5.6;
    let k = Math.min(rest, 0.25); corr += k; rest -= k;
    k = Math.min(rest, 0.6); lobby += k; rest -= k;
    k = Math.min(rest, 0.5); office += k; rest -= k;
    lobby += rest;
    const zF = Z0 + lobby, zc = zF + CNT / 2, zcb = zF + CNT;
    const zP = zcb + office + PT / 2, zB = Z1 - CD;
    // the back row from the far end: the cells (three where the store keeps
    // 1.9 m, two where it keeps 1.6), the store, the office
    let n = 3;
    while (n > 2 && W - n * CW - WALL_T < 1.9 - 1e-6) n--;
    if (n === 2 && W - 2 * CW - WALL_T < 1.6 - 1e-6) n = 1;
    const xc0 = X1 - n * CW;                             // the lock-up's stair-side wall
    const avail = xc0 - WALL_T / 2 - X0;
    let store, office2 = null;
    if (avail >= 2.6 + PT + 2.8) {
      store = { x0: xc0 - WALL_T / 2 - 2.6, x1: xc0 - WALL_T / 2 };
      office2 = { x0: X0, x1: store.x0 - PT, wall: store.x0 - PT / 2 };
    } else store = { x0: X0, x1: xc0 - WALL_T / 2 };
    store.z0 = zB; store.z1 = Z1;
    store.door = { c: store.x0 + 0.3 + 0.45, w: 0.9 };
    if (office2) { office2.z0 = zB; office2.z1 = Z1; office2.door = { c: office2.x0 + 0.3 + 0.45, w: 0.9 }; }
    const cells = [];
    for (let i = 0; i < n; i++) cells.push({ i: i, x0: xc0 + i * CW, x1: xc0 + (i + 1) * CW, z0: zB, z1: Z1 });
    // the custody doors, in line at the stair end
    const p1 = { c: X0 + 0.15 + CDW / 2, w: CDW };
    const p2 = { c: p1.c, w: CDW };
    // the counter's glazed part: two positions, the sergeant at the first
    const ga = Math.max(p1.c + CDW / 2 + 0.3, Math.min(1.0, X1 - 1.0) - 0.8);
    const gb = Math.min(X1 - 0.3, ga + 3.2);
    if (gb - ga < 1.6) return null;
    const pos = gb - ga >= 3.0 ? [ga + (gb - ga) * 0.25, ga + (gb - ga) * 0.75] : [(ga + gb) / 2];
    const desk = { x: pos[0], post: zcb + 0.45, front: zF - 0.55, ga: ga, gb: gb, pos: pos };
    // the walk-in from just inside the street door to the first cell's
    // floor: the counter's door, the custody door, along the corridor
    const walk = zP + PT / 2 + 0.42;
    const c0 = cells[0], hx = c0.x0 + WALL_T / 2 + 0.04;
    const way = [
      { x: p1.c, z: zF - 0.75 }, { x: p1.c, z: zcb + 0.55 }, { x: p1.c, z: walk },
      { x: hx + LEAF_W / 2, z: zB - 0.9 },
    ];
    return { X0: X0, X1: X1, Z0: Z0, Z1: Z1, zF: zF, zc: zc, zcb: zcb, zP: zP, zB: zB, cd: CNT, walk: walk,
      cells: cells, store: store, office: office2, p1: p1, p2: p2, desk: desk, way: way, xc0: xc0,
      intake: { x: 0, z: Math.min(Z0 + 2.0, zF - 0.9) } };
  }

  /* ---- THE LEAVES THAT SWING (a cell door, the store door): each its own
     small merge under a pivot, the rest of the station is the fit kit's --- */
  let MAT = null;
  function mat() {
    if (MAT) return MAT;
    MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
    MAT.name = "island-police:leaf";
    MAT._shared = true;
    if (CBZ.islandRoomLight) CBZ.islandRoomLight(MAT, false);
    return MAT;
  }
  function hexRGB(h) { return [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]; }
  const FACES = [
    [[1, 0, 0], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]],
    [[-1, 0, 0], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]]],
    [[0, 1, 0], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]]],
    [[0, -1, 0], [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]]],
    [[0, 0, 1], [[1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, 1]]],
    [[0, 0, -1], [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]]],
  ];
  function Builder() {
    const pos = [], nor = [], col = [];
    return {
      box: function (cx, cy, cz, w, h, d, hex) {
        const C = hexRGB(hex), hw = w / 2, hh = h / 2, hd = d / 2;
        for (const F of FACES) {
          const n = F[0], q = F[1];
          const v = q.map(function (k) { return [cx + k[0] * hw, cy + k[1] * hh, cz + k[2] * hd]; });
          for (const t of [0, 1, 2, 0, 2, 3]) { pos.push(v[t][0], v[t][1], v[t][2]); nor.push(n[0], n[1], n[2]); col.push(C[0], C[1], C[2]); }
        }
      },
      mesh: function (name) {
        if (!pos.length) return null;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
        geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        geo.computeBoundingSphere();
        const m = new THREE.Mesh(geo, mat());
        m.name = name || "island-police";
        m.castShadow = false; m.receiveShadow = true;
        return m;
      },
    };
  }

  const STEEL = 0x2b3036, STEEL_LT = 0x4a5058, BLOCK = 0x9a9c98, BENCH = 0x777a7c, PAN = 0x8d9399;
  const LAMINATE = 0x5b4a3a, COUNTER_TOP = 0x8f8a80, SCREEN = 0x101418, TRIM = 0xf1eee6, SKIRT = 0xc9c1b2;
  const DOORLEAF = 0x6b5a48, STOREDOOR = 0x59616b, HANDLE = 0xc8ccd2, SILL = 0x8a8478;

  // the barred panel x[a, b] at depth z, its rails and bars (box(cx, cy, cz, w, h, d, hex))
  function bars(box, a, b, z, fy) {
    box((a + b) / 2, fy + 0.04, z, b - a, 0.08, 0.07, STEEL);               // sill rail
    box((a + b) / 2, fy + BAR_H - 0.04, z, b - a, 0.08, 0.07, STEEL);       // head rail
    box((a + b) / 2, fy + 1.05, z, b - a, 0.06, 0.05, STEEL);               // the mid flat (a food slot height)
    const n = Math.max(2, Math.round((b - a) / 0.125));
    for (let k = 1; k < n; k++) box(a + (b - a) * k / n, fy + BAR_H / 2, z, 0.032, BAR_H - 0.1, 0.032, STEEL_LT);
  }

  /* ---- THE FIT-OUT ------------------------------------------------------- */
  function buildFit(S) {
    const b = S.b, F = S.F, PL = S.plan, FIT = CBZ.islandFit;
    const fy = (b.floorTop != null ? b.floorTop : b.gy + 0.08) - b.gy;
    const top = FIT.ceil(b, 0);
    const paint = b.interior && b.interior.paint != null ? b.interior.paint : 0xe4ded2;
    const grp = new THREE.Group();
    grp.name = "island-police-fit";
    b.group.add(grp);
    S.group = grp;
    const KW = FIT.kit(b, { name: "police-walls", los: true });
    const KF = FIT.kit(b, { name: "police" });
    const cols = [];
    // a collider from a local box (world AABB: the building turns by quarters)
    function solid(x0, x1, z0, z1, y0, y1, o) {
      const p = [F.w(x0, 0, z0), F.w(x1, 0, z1)];
      const c = { minX: Math.min(p[0].x, p[1].x), maxX: Math.max(p[0].x, p[1].x), minZ: Math.min(p[0].z, p[1].z), maxZ: Math.max(p[0].z, p[1].z),
        ref: null, y0: b.gy + y0, y1: b.gy + y1 };
      if (o && o.noStep) c.noStep = true;
      cols.push(c);
      return c;
    }
    const kb = function (cx, cy, cz, w, h, d, hex) { KF.lbox(cx, cy, cz, w, h, d, hex); };
    // a box by (a along the run, n across it from `at`): run "x" at z = at, "z" at x = at
    const rb = function (K, run, at, a0, a1, y0, y1, n0, n1, col, o) {
      if (a1 - a0 < 0.005 || y1 - y0 < 0.005 || n1 - n0 < 0.002) return;
      const ca = (a0 + a1) / 2, cn = at + (n0 + n1) / 2;
      if (run === "x") K.lbox(ca, (y0 + y1) / 2, cn, a1 - a0, y1 - y0, n1 - n0, col, o);
      else K.lbox(cn, (y0 + y1) / 2, ca, n1 - n0, y1 - y0, a1 - a0, col, o);
    };
    // a wall floor to ceiling with doorways (an opening, the wall over it, a
    // casing both faces, a threshold; d.leaf: "flat" against the wall face
    // d.side, "none", or "hung" (a real door: drawn by the caller))
    const wall = function (run, at, a0, a1, col, doors, t) {
      t = t || PT;
      const SOLID = { solid: true };
      const ds = (doors || []).slice().sort(function (p, q) { return p.c - q.c; });
      const solidRun = function (p0, p1) {
        rb(KW, run, at, p0, p1, fy, top, -t / 2, t / 2, col, SOLID);
        for (const s of [-1, 1]) rb(KF, run, at, p0, p1, fy, fy + 0.1, s > 0 ? t / 2 : -t / 2 - 0.012, s > 0 ? t / 2 + 0.012 : -t / 2, SKIRT);
      };
      let a = a0;
      for (const d of ds) {
        const d0 = d.c - d.w / 2, d1 = d.c + d.w / 2, dh = d.h || DOOR_H;
        solidRun(a, d0);
        rb(KW, run, at, d0, d1, fy + dh, top, -t / 2, t / 2, col, SOLID);
        if (!d.bare) {
          for (const s of [-1, 1]) {
            const n0 = s > 0 ? t / 2 : -t / 2 - 0.018, n1 = n0 + 0.018;
            rb(KF, run, at, d0 - 0.07, d0, fy, fy + dh + 0.07, n0, n1, d.trim || TRIM);
            rb(KF, run, at, d1, d1 + 0.07, fy, fy + dh + 0.07, n0, n1, d.trim || TRIM);
            rb(KF, run, at, d0, d1, fy + dh, fy + dh + 0.07, n0, n1, d.trim || TRIM);
          }
          rb(KF, run, at, d0, d1, fy - 0.004, fy + 0.008, -t / 2, t / 2, SILL);
          if (d.leaf === "flat") {
            // standing open, folded back flat against the wall beside the opening
            const lw = d.w - 0.04, la = d.hinge > 0 ? d1 + 0.075 : d0 - 0.075 - lw, lb2 = la + lw;
            const n0 = d.side > 0 ? t / 2 + 0.022 : -t / 2 - 0.062, n1 = n0 + 0.04;
            rb(KF, run, at, la, lb2, fy + 0.01, fy + dh - 0.03, n0, n1, d.col || DOORLEAF);
            const ah = d.hinge > 0 ? lb2 - 0.09 : la + 0.09;
            rb(KF, run, at, ah - 0.06, ah + 0.06, fy + 0.98, fy + 1.01, d.side > 0 ? n1 : n0 - 0.05, d.side > 0 ? n1 + 0.05 : n0, HANDLE);
          } else if (d.leaf === "square") {
            // standing open square to the wall, at its hinge jamb
            const lw = d.w - 0.04, a2 = d.hinge > 0 ? d1 - 0.04 : d0 + 0.04;
            const n0 = d.side > 0 ? t / 2 + 0.01 : -t / 2 - 0.01 - lw, n1 = n0 + lw;
            rb(KF, run, at, a2 - 0.02, a2 + 0.02, fy + 0.01, fy + dh - 0.03, n0, n1, d.col || DOORLEAF);
            const nh = d.side > 0 ? n1 - 0.08 : n0 + 0.08;
            rb(KF, run, at, a2 - 0.075, a2 + 0.075, fy + 0.98, fy + 1.01, nh - 0.05, nh + 0.05, HANDLE);
          }
        }
        a = d1;
      }
      solidRun(a, a1);
    };
    // ---- clear the floor first: a station, not a living room (done in make)

    // ---- THE FRONT COUNTER'S LINE: a wall across the room, the counter and
    // its glass where the sergeant works, the staff door at the stair end
    const D = PL.desk, zc = PL.zc, zF = PL.zF, zcb = PL.zcb;
    wall("x", zc, PL.X0, PL.X1, paint, [
      { c: PL.p1.c, w: PL.p1.w, leaf: "square", side: 1, hinge: -1 },
      { c: (D.ga + D.gb) / 2, w: D.gb - D.ga, h: 2.3, bare: true },
    ]);
    {
      const len = D.gb - D.ga, cx = (D.ga + D.gb) / 2;
      KF.lbox(cx, fy + 0.05, zc + 0.02, len, 0.1, PL.cd - 0.04, 0x2a2c30);                  // the plinth
      KF.lbox(cx, fy + 0.55, zc + 0.02, len, 0.9, PL.cd - 0.08, LAMINATE);                  // the body
      KF.lbox(cx, fy + 0.55, zF + 0.035, len - 0.04, 0.8, 0.02, 0x4a3c2f);                  // its public face
      KF.lbox(cx, fy + 1.03, zc, len + 0.04, 0.05, PL.cd + 0.08, COUNTER_TOP);              // the top
      KF.lbox(cx, fy + 0.53, zc, len, 1.06, PL.cd, 0, { solid: true, noVis: true });
      // the glass to the bulkhead, framed, a pane a position
      const np = D.pos.length, pw = len / np;
      for (let i = 0; i <= np; i++) KF.lbox(D.ga + i * pw, fy + 1.67, zc, 0.05, 1.24, 0.07, STEEL);
      KF.lbox(cx, fy + 2.28, zc, len, 0.04, 0.08, STEEL);
      for (const px of D.pos) {
        glassPane(b, F, px, fy + 1.665, zc, pw - 0.07, 1.17, 0.03);
        KF.lbox(px, fy + 1.06, zc - 0.17, 0.36, 0.014, 0.24, 0x8c8f93);                    // the deal tray
        KF.lbox(px, fy + 1.5, zc - 0.024, 0.13, 0.13, 0.012, 0x5f646b);                    // the speak grille
        // on the officer's half: his screen, his keyboard, the phone
        KF.lbox(px - 0.2, fy + 1.065, zc + 0.22, 0.2, 0.014, 0.14, SCREEN);
        KF.lbox(px - 0.2, fy + 1.16, zc + 0.22, 0.03, 0.18, 0.03, SCREEN);
        KF.lbox(px - 0.2, fy + 1.33, zc + 0.2, 0.48, 0.3, 0.035, SCREEN);
        KF.lbox(px - 0.2, fy + 1.33, zc + 0.22, 0.44, 0.26, 0.004, 0x2e5a86, { glow: true, screen: "doc" });
        KF.lbox(px + 0.15, fy + 1.065, zc + 0.24, 0.4, 0.014, 0.14, 0x23262b);
        KF.lbox(px + 0.42, fy + 1.09, zc + 0.2, 0.18, 0.06, 0.2, 0x2a2c30);
      }
      // the name over it, on the bulkhead
      if (FIT.text && FIT.panel) {
        const tex = FIT.text(["POLICE"], { bg: "#1d3a6e", fg: "#ffffff", w: 512, h: 96, border: false });
        const sw = Math.min(2.4, len * 0.7), sy = fy + 2.3 + (top - fy - 2.3) / 2;
        KF.lbox(cx, sy, zc - PT / 2 - 0.02, sw + 0.1, sw * 96 / 512 + 0.1, 0.03, 0x15203a);
        const m = tex ? FIT.panel(b, null, cx, sy, zc - PT / 2 - 0.037, sw, sw * 96 / 512, Math.PI, tex, true) : null;
        const ud = m && b.group.userData;
        if (ud) { (ud.rooms || (ud.rooms = [])).push(m); if (ud.roomsOn !== true) { ud.roomsOn = false; m.visible = false; } }
      }
    }
    S.deskPost = F.w(D.x, fy, D.post);
    const fd = F.dir(0, -1);
    S.deskFace = { x: fd.x, z: fd.z };
    S.counter = F.w(D.x, fy, D.front);                     // where a visitor stands at it

    // ---- THE PARTITION: solid to the ceiling, the custody door in it
    wall("x", PL.zP, PL.X0, PL.X1, paint, [{ c: PL.p2.c, w: PL.p2.w, leaf: "flat", side: 1, hinge: 1, col: STOREDOOR }]);
    // over the custody door, on the office side: CUSTODY - STAFF ONLY
    KF.lbox(PL.p2.c, fy + DOOR_H + 0.27, PL.zP - PT / 2 - 0.006, 0.7, 0.16, 0.008, 0x1d3a6e);
    KF.lbox(PL.p2.c, fy + DOOR_H + 0.27, PL.zP - PT / 2 - 0.011, 0.56, 0.04, 0.004, 0xf2efe6);

    // ---- THE BACK ROW: the store and the office's walls, then the lock-up
    const ST = PL.store, zB = PL.zB;
    const SOLID = { solid: true };
    // the store's front (block, its steel door hung below) and, on a wide
    // plate, the office's front and the wall between them
    wall("x", zB, ST.x0, ST.x1, BLOCK, [{ c: ST.door.c, w: ST.door.w, leaf: "hung", trim: STEEL_LT }], WALL_T);
    if (PL.office) {
      const O = PL.office;
      wall("x", zB, O.x0, O.x1 + PT / 2, paint, [{ c: O.door.c, w: O.door.w, leaf: "flat", side: 1, hinge: 1 }]);
      wall("z", O.wall, zB + WALL_T / 2, PL.Z1, paint, []);
    }
    // THE LOCK-UP: block walls between and beside the cells, floor to
    // ceiling (the one against the building's own side wall is that wall)
    const xs = [PL.xc0];
    for (const c of PL.cells) xs.push(c.x1);
    for (const x of xs) {
      if (Math.abs(x - PL.X1) < 0.01) continue;
      KW.lbox(x, (fy + top) / 2, (zB + PL.Z1) / 2, WALL_T, top - fy, PL.Z1 - zB, BLOCK, SOLID);
    }
    // the header over the bars, to the ceiling
    KW.lbox((PL.xc0 + PL.X1) / 2, (fy + BAR_H + top) / 2, zB, PL.X1 - PL.xc0, top - fy - BAR_H, WALL_T, BLOCK, { solid: true, y0: fy + BAR_H, y1: top });
    S.cells = [];
    for (const c of PL.cells) {
      // the door hangs at the stair end of each cell, nearer the custody door
      const hx = c.x0 + WALL_T / 2 + 0.04;
      const dx0 = hx, dx1 = hx + LEAF_W;
      const fa = dx1 + 0.03, fb = c.x1 - WALL_T / 2;
      if (fb - fa > 0.1) {
        bars(kb, fa, fb, zB, fy);
        solid(fa, fb, zB - 0.05, zB + 0.05, fy, fy + BAR_H);
      }
      // the door's jamb posts
      KF.lbox(dx0 - 0.02, fy + BAR_H / 2, zB, 0.05, BAR_H, 0.08, STEEL);
      KF.lbox(dx1 + 0.02, fy + BAR_H / 2, zB, 0.05, BAR_H, 0.08, STEEL);
      // the bench along the back wall and the steel toilet-basin in the far corner
      const bw = CW - WALL_T - 0.9;
      const bx = c.x1 - WALL_T / 2 - bw / 2 - 0.02;
      KF.lbox(bx, fy + 0.43, c.z1 - 0.27, bw, 0.07, 0.5, BENCH);
      KF.lbox(bx, fy + 0.2, c.z1 - 0.06, bw, 0.4, 0.08, BENCH);
      KF.lbox(bx - bw / 2 + 0.06, fy + 0.2, c.z1 - 0.27, 0.06, 0.4, 0.42, BENCH);
      KF.lbox(bx + bw / 2 - 0.06, fy + 0.2, c.z1 - 0.27, 0.06, 0.4, 0.42, BENCH);
      solid(bx - bw / 2, bx + bw / 2, c.z1 - 0.52, c.z1, fy, fy + 0.46, { noStep: true });
      const tx = c.x0 + WALL_T / 2 + 0.3;
      KF.lbox(tx, fy + 0.45, c.z1 - 0.28, 0.5, 0.9, 0.45, PAN);
      KF.lbox(tx, fy + 0.93, c.z1 - 0.38, 0.36, 0.06, 0.26, 0x5f666e);
      solid(tx - 0.25, tx + 0.25, c.z1 - 0.5, c.z1, fy, fy + 0.95, { noStep: true });
      // a caged light over the middle of it
      const lz = (c.z0 + c.z1) / 2;
      KF.lbox((c.x0 + c.x1) / 2, top - 0.04, lz, 0.32, 0.06, 0.22, STEEL);
      KF.lbox((c.x0 + c.x1) / 2, top - 0.075, lz, 0.26, 0.012, 0.16, 0xf2f6ff, { glow: true });
      // THE DOOR: a barred leaf on its hinge
      const LB = Builder();
      bars(LB.box, 0.02, LEAF_W - 0.02, 0, 0);
      LB.box(0.02, BAR_H / 2, 0, 0.05, BAR_H - 0.04, 0.06, STEEL);
      LB.box(LEAF_W - 0.02, BAR_H / 2, 0, 0.05, BAR_H - 0.04, 0.06, STEEL);
      LB.box(LEAF_W - 0.12, 1.02, -0.06, 0.1, 0.16, 0.06, 0x7a8088);            // the lock box
      const pivot = hang(b, grp, LB.mesh("island-police:cell-door"), hx, fy, zB);
      pivot.rotation.y = Math.PI / 2;                                           // an empty cell stands open
      const cell = {
        i: S.cells.length, x0: c.x0, x1: c.x1, z0: c.z0, z1: c.z1, pivot: pivot, sgn: 1,
        open: true, t: 1, locked: false, holds: null,
        collider: solid(dx0, dx1, zB - 0.05, zB + 0.05, fy, fy + BAR_H),
        box: rectW(F, c.x0 + WALL_T / 2, c.x1 - WALL_T / 2, c.z0, c.z1),
        // (in line with its door: the walk in is straight through the opening)
        inside: F.w(hx + LEAF_W / 2 + 0.2, fy, (c.z0 + c.z1) / 2 - 0.1),
        front: F.w(hx + LEAF_W / 2, fy, zB - 0.9),
        doorW: F.w(hx + LEAF_W / 2, fy, zB),
      };
      S.cells.push(cell);
    }
    // ---- THE EVIDENCE STORE: steel shelving down its walls, files and
    // boxed exhibits on it, the station's safe against its back wall, its
    // steel door (shut: you open it)
    {
      const sx0 = ST.x0 + (ST.x0 <= PL.X0 + 0.01 ? 0 : PT / 2), sx1 = ST.x1;
      // its window in the back wall lined, block to the ceiling: nobody
      // outside sees what is kept here
      const zl = ST.z1 - 0.15;
      KW.lbox((sx0 + sx1) / 2, (fy + top) / 2, ST.z1 - 0.075, sx1 - sx0, top - fy, 0.15, BLOCK, { solid: true });
      const shelf = function (x0, x1, z0, z1, alongX) {
        const H = 2.0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
        for (const e of alongX ? [x0 + 0.02, x1 - 0.02] : [z0 + 0.02, z1 - 0.02]) {
          for (const f of alongX ? [z0 + 0.02, z1 - 0.02] : [x0 + 0.02, x1 - 0.02]) {
            if (alongX) KF.lbox(e, fy + H / 2, f, 0.035, H, 0.035, STEEL_LT); else KF.lbox(f, fy + H / 2, e, 0.035, H, 0.035, STEEL_LT);
          }
        }
        for (let i = 0; i < 5; i++) {
          const y = fy + 0.1 + i * 0.46;
          KF.lbox(cx, y, cz, w - 0.02, 0.02, d - 0.02, 0x8a9096);
          if (i === 4) break;
          // a row of archive boxes on the board, a few gaps
          const L = alongX ? w : d, nb = Math.max(1, Math.floor((L - 0.06) / 0.34));
          for (let j = 0; j < nb; j++) {
            if (((j * 7 + i * 3) % 5) === 0) continue;
            const t = -L / 2 + 0.03 + (j + 0.5) * (L - 0.06) / nb, bh = 0.26 + ((j + i) % 3) * 0.03;
            const col = [0xc9b48a, 0xb8a37a, 0xd8cfb8][(j + i) % 3];
            if (alongX) KF.lbox(cx + t, y + 0.01 + bh / 2, cz, 0.3, bh, d - 0.08, col);
            else KF.lbox(cx, y + 0.01 + bh / 2, cz + t, d - 0.08, bh, 0.3, col);
          }
        }
        KF.lbox(cx, fy + H / 2, cz, w, H, d, 0, { solid: true, noVis: true });
      };
      // along the side walls, clear of the door's swing
      const dz = 0.45;
      if (ST.z1 - ST.z0 - 1.2 > 0.8) {
        shelf(sx0 + 0.02, sx0 + 0.02 + dz, ST.z0 + 1.15, zl - 0.02, false);
        if (sx1 - sx0 > 2.3) shelf(sx1 - 0.02 - dz, sx1 - 0.02, ST.z0 + 1.15, zl - 0.95, false);
      }
      KF.lbox((sx0 + sx1) / 2, top - 0.04, (ST.z0 + ST.z1) / 2, 1.2, 0.06, 0.16, 0xc8ccd2);
      KF.lbox((sx0 + sx1) / 2, top - 0.075, (ST.z0 + ST.z1) / 2, 1.14, 0.012, 0.1, 0xf2f6ff, { glow: true });
      S.safeAt = { lx: Math.min(sx1 - 0.6, Math.max(sx0 + 0.95, (sx0 + sx1) / 2 + 0.3)), lz: zl - 0.37 - 0.03, yaw: Math.PI };
      // the door: steel, on its hinge at the stair-side jamb, swinging in
      const hx = ST.door.c - ST.door.w / 2 + 0.02, lw = ST.door.w - 0.04;
      const LB = Builder();
      LB.box(lw / 2, 1.04, 0, lw, 2.06, 0.05, STOREDOOR);
      LB.box(lw / 2, 1.04, -0.03, lw - 0.16, 1.9, 0.01, 0x4d545c);
      LB.box(lw - 0.1, 1.02, -0.05, 0.03, 0.14, 0.05, HANDLE);
      LB.box(lw - 0.1, 1.02, 0.045, 0.03, 0.14, 0.05, HANDLE);
      LB.box(lw / 2, 1.62, -0.032, 0.32, 0.1, 0.006, 0xd8c24a);                   // EVIDENCE - NO ENTRY
      const pivot = hang(b, grp, LB.mesh("island-police:store-door"), hx, fy, zB);
      S.doors = [{
        name: "Evidence room", pivot: pivot, sgn: -1, open: false, t: 0, locked: false,
        collider: solid(hx, hx + lw, zB - 0.05, zB + 0.05, fy, fy + 2.1),
        doorW: F.w(ST.door.c, fy, zB - 0.4),
      }];
    }
    // ---- THE CUSTODY OFFICE (a wide plate): a desk, its chair, the files
    if (PL.office) {
      const O = PL.office, ox = (O.x0 + O.x1) / 2 + 0.4, oz = (O.z0 + O.z1) / 2 + 0.25;
      KF.furnish("desk", ox, oz, fy, Math.PI, { len: 1.5, deep: 0.75 });
      cabinets(KF, O.x0 + 0.27, O.z1 - 1.3, fy, 2, Math.PI / 2);
      ceilLights(KF, O.x0, O.x1, O.z0, O.z1, top);
    }
    // ---- THE FRONT OFFICE: the sergeant's chair, a desk at the far end,
    // the files on the partition, the board
    {
      const z0 = zcb, z1 = PL.zP - PT / 2;
      if (z1 - z0 > 1.35 && PL.X1 - D.gb > 1.7) {
        KF.furnish("desk", PL.X1 - 1.35, (z0 + z1) / 2, fy, -Math.PI / 2, { len: Math.min(1.4, z1 - z0 - 0.1), deep: 0.7 });
      }
      const cn = Math.max(0, Math.min(3, Math.floor((D.gb - (PL.p2.c + CDW / 2 + 0.6)) / 0.5)));
      if (cn) cabinets(KF, PL.p2.c + CDW / 2 + 0.35 + cn * 0.25, z1 - 0.27, fy, cn, Math.PI);
      // the notice board over them
      const nb = PL.p2.c + CDW / 2 + 0.35 + cn * 0.25;
      KF.lbox(nb, fy + 1.75, z1 - 0.02, 1.2, 0.8, 0.03, 0x6b4a2f);
      KF.lbox(nb, fy + 1.75, z1 - 0.036, 1.12, 0.72, 0.004, 0xb08a5a);
      for (let i = 0; i < 5; i++) KF.lbox(nb - 0.4 + i * 0.2, fy + 1.7 + ((i * 3) % 4) * 0.06, z1 - 0.04, 0.16, 0.22, 0.003, 0xf2efe6);
      ceilLights(KF, PL.X0, PL.X1, z0, z1, top);
    }
    // ---- THE LOBBY: a bench under the notices on the line's wall, a
    // leaflet rack, the lights; the corridor's tubes
    {
      const z1 = zF, bx = Math.max(D.gb + (PL.X1 - D.gb) / 2, PL.X1 - 1.3);
      if (PL.X1 - D.gb > 1.6) {
        KF.furnish("bench", bx, zc - PT / 2 - 0.32, fy, Math.PI, { len: Math.min(1.8, PL.X1 - D.gb - 0.3) });
        KF.lbox(bx, fy + 1.65, zc - PT / 2 - 0.02, 1.3, 0.85, 0.03, 0x6b4a2f);
        KF.lbox(bx, fy + 1.65, zc - PT / 2 - 0.036, 1.22, 0.77, 0.004, 0xb08a5a);
        for (let i = 0; i < 4; i++) KF.lbox(bx - 0.42 + i * 0.28, fy + 1.62 + (i % 2) * 0.1, zc - PT / 2 - 0.04, 0.2, 0.28, 0.003, i === 1 ? 0xe8d8a0 : 0xf2efe6);
      }
      // a deep lobby: rows of waiting benches facing the counter, off the door's walk
      if (zF - PL.Z0 > 4.4) {
        for (let x = 2.6 + 0.9, n = 0; x + 0.9 < PL.X1 - 0.6 && n < 3; x += 2.2, n++) {
          KF.furnish("bench", x, zF - 2.0, fy, 0, { len: 1.8 });
        }
      }
      const rx = PL.X1 - 0.2;
      KF.lbox(rx, fy + 0.75, PL.Z0 + 2.6, 0.2, 1.5, 0.7, 0x2a2e33);
      for (let r = 0; r < 4; r++) for (let i = 0; i < 3; i++) KF.lbox(rx - 0.11, fy + 0.45 + r * 0.26, PL.Z0 + 2.4 + i * 0.2, 0.03, 0.2, 0.16, [0x1d3a6e, 0xf2efe6, 0xc23b2c][(r + i) % 3]);
      KF.lbox(rx, fy + 0.75, PL.Z0 + 2.6, 0.3, 1.5, 0.7, 0, { solid: true, noVis: true });
      ceilLights(KF, PL.X0, PL.X1, PL.Z0, z1, top);
      // the corridor: tube lights along it
      const zcm = (PL.zP + PT / 2 + zB) / 2;
      for (let x = PL.X0 + 1.2; x < PL.X1 - 0.6; x += 2.4) {
        KF.lbox(x, top - 0.03, zcm, 1.25, 0.05, 0.14, 0xc8ccd2);
        KF.lbox(x, top - 0.06, zcm, 1.18, 0.03, 0.06, 0xf2f6ff, { glow: true });
      }
    }
    KW.flush();
    KF.flush();
    // (filed in the physics grid in place: a dirty mark here rebuilt every
    // wall on the sea in one frame, as the island arrived)
    if (CBZ.colliderAddMany) CBZ.colliderAddMany(cols); else for (const c of cols) CBZ.colliders.push(c);
    S.cols = cols.concat(KW.cols, KF.cols);
    // a shut door is its collider; an open one is not
    for (const c of S.cells) setCol(c, false);
    if (!CBZ.colliderAddMany && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    // the station's safe, in its store (city/islandmoney.js stands it; its
    // pass for every building then leaves this one alone)
    const IV = CBZ.islandVenue;
    if (S.safeAt && IV && IV.safe && !b._safeDone) {
      try { IV.safe(b, { k: 0, lx: S.safeAt.lx, lz: S.safeAt.lz, yaw: S.safeAt.yaw, grade: "office", of: 8000 + h01(b) * 22000, name: "evidence safe" }); }
      catch (e) { console.error("[island police safe]", e); }
    }
  }
  function h01(b) { return CBZ.hash01 ? CBZ.hash01(b.ox || b.x || 0, b.oz || b.z || 0, "safe$") : 0.5; }
  // a leaf under its pivot in the building's group, sleeping with the rooms
  function hang(b, grp, leaf, hx, fy, z) {
    const pivot = new THREE.Group();
    pivot.position.set(hx, fy, z);
    if (leaf) pivot.add(leaf);
    grp.add(pivot);
    const ud = b.group.userData;
    if (leaf) { (ud.rooms || (ud.rooms = [])).push(leaf); if (ud.roomsOn !== true) { ud.roomsOn = false; leaf.visible = false; } }
    return pivot;
  }
  // a local rect as a world AABB (the building turns by quarters)
  function rectW(F, x0, x1, z0, z1) {
    const a = F.w(x0, 0, z0), c = F.w(x1, 0, z1);
    return { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) };
  }
  // a pane of real glass in the building's frame, its collider turned with it
  function glassPane(b, F, lx, ly, lz, w, h, d) {
    if (!CBZ.addBreakableGlass) return;
    const recs = CBZ.addBreakableGlass(b.group, {
      x: lx, y: ly, z: lz, w: w, h: h, d: d, oy: b.gy || 0, yaw: F.yaw, localYaw: 0,
      worldPt: function (px, pz) { const p = F.w(px, 0, pz); return [p.x, p.z]; },
      solid: true, view: true, maxBayW: 2.2,
    });
    const ud = b.group.userData;
    for (const r of recs) if (r && r.mesh) { (ud.rooms || (ud.rooms = [])).push(r.mesh); if (ud.roomsOn !== true) r.mesh.visible = false; }
  }
  // a row of n steel filing cabinets, fronts facing local yaw `lyaw`
  function cabinets(K, cx, cz, fy, n, lyaw) {
    const fx = Math.round(Math.sin(lyaw)), fz = Math.round(Math.cos(lyaw));
    const along = fz !== 0;                                    // the row runs along x when it faces z
    const W = n * 0.5, d = 0.5;
    K.lbox(cx, fy + 0.66, cz, along ? W : d, 1.32, along ? d : W, 0x6a7078, { solid: true });
    for (let i = 0; i < n; i++) {
      const t = -W / 2 + 0.25 + i * 0.5;
      for (let r = 0; r < 4; r++) {
        const y = fy + 0.2 + r * 0.32;
        const px = cx + (along ? t : fx * (d / 2 + 0.005)), pz = cz + (along ? fz * (d / 2 + 0.005) : t);
        K.lbox(px, y, pz, along ? 0.44 : 0.01, 0.28, along ? 0.01 : 0.44, 0x7a8088);
        K.lbox(cx + (along ? t : fx * (d / 2 + 0.018)), y + 0.08, cz + (along ? fz * (d / 2 + 0.018) : t), along ? 0.12 : 0.02, 0.025, along ? 0.02 : 0.12, HANDLE);
      }
    }
  }
  // lay-in light panels over a room
  function ceilLights(K, x0, x1, z0, z1, top) {
    const W = x1 - x0, D = z1 - z0;
    if (W < 0.8 || D < 0.8) return;
    const nx = Math.max(1, Math.round(W / 2.4)), nz = Math.max(1, Math.round(D / 2.4));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = x0 + W * (i + 0.5) / nx, z = z0 + D * (j + 0.5) / nz;
      K.lbox(x, top - 0.012, z, 0.64, 0.024, 0.64, 0xdcdad4);
      K.lbox(x, top - 0.028, z, 0.58, 0.006, 0.58, 0xf7f4ea, { glow: true });
    }
  }
  function setCol(cell, on) {
    const L = CBZ.colliders, i = L.indexOf(cell.collider);
    if (on && i < 0) { if (CBZ.colliderAdd) CBZ.colliderAdd(cell.collider); else { L.push(cell.collider); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
    else if (!on && i >= 0) { if (CBZ.colliderRemove) CBZ.colliderRemove(cell.collider, i); else { L.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
  }

  /* ---- THE STREET IN FRONT ----------------------------------------------- */
  function streetOf(S) {
    const T = CBZ.islandTown ? CBZ.islandTown.of(S.A) : null;
    const D = S.door;
    if (!T || !T.roads.length) return null;
    let best = null, bd = 1e9;
    for (const r of T.roads) {
      const half = r.len / 2;
      // a street the door FACES: across its axis along the door's normal
      if (r.vertical ? Math.abs(D.nx) < 0.7 : Math.abs(D.nz) < 0.7) continue;
      const along = r.vertical ? D.z - r.z : D.x - r.x;
      if (Math.abs(along) > half + 2) continue;
      const off = r.vertical ? r.x - D.x : r.z - D.z;          // signed, toward the street
      const outward = r.vertical ? off * D.nx : off * D.nz;
      if (outward <= 0) continue;
      if (outward < bd) { bd = outward; best = r; }
    }
    if (!best) return null;
    return { road: best, dist: bd, ux: best.vertical ? 0 : 1, uz: best.vertical ? 1 : 0 };
  }

  function bays(S) {
    const D = S.door, st = S.street;
    const out = [];
    if (!st) return out;
    const ux = st.ux, uz = st.uz;                                 // along the street
    const depth = st.dist - 5.5 - 1.6;                            // forecourt: door step to the back of the footway
    if (depth >= 5.4) {
      // nose-in, side by side, either side of the walk to the door
      const m = 1.6 + depth / 2;
      for (const s of [3.3, -3.3, 6.2]) out.push({ x: D.x + D.nx * m + ux * s, z: D.z + D.nz * m + uz * s, h: Math.atan2(-D.nx, -D.nz) });
    } else {
      // along the kerb, on the footway in front (a unit parks where it can)
      const k = st.dist - 4.4;
      const h = Math.atan2(ux, uz);
      for (const s of [6.2, -6.2, 12.4]) out.push({ x: D.x + D.nx * k + ux * s, z: D.z + D.nz * k + uz * s, h: h });
    }
    return out.slice(0, BAY_N);
  }
  function bayClear(p) {
    if (!CBZ.queryCollidersNear) return true;
    const L = CBZ.queryCollidersNear(p.x, p.z, 3.2, []) || [];
    for (const c of L) {
      if (!c || c.y1 != null && c.y1 < (p.y || 0) + 0.3) continue;
      const nx = Math.max(c.minX, Math.min(p.x, c.maxX)), nz = Math.max(c.minZ, Math.min(p.z, c.maxZ));
      if (Math.hypot(nx - p.x, nz - p.z) < 1.25) return false;
    }
    return true;
  }

  /* ---- THE STATION, PER ISLAND -------------------------------------------- */
  function make(A, bIn) {
    const b = bIn || findStationBuilding(A);
    if (!b || !b.group) return null;
    const F = frameOf(b);
    const I = b.interior;
    const z0 = I ? I.z0 : -(b.ld || b.d) / 2;
    const dw = F.w(0, 0, z0 - 0.3 - 0.05);
    const n = F.dir(0, -1);
    // a station, not a living room: the floor's furniture folded away and the
    // stair walled off before the plan is read (the room starts at that wall)
    const IV = CBZ.islandVenue;
    const cleared = I && IV && IV.clear ? !!IV.clear(b, 0) : false;
    const S = {
      A: A, b: b, F: F, door: { x: dw.x, z: dw.z, nx: n.x, nz: n.z },
      plan: I && CBZ.islandFit && CBZ.islandFit.kit ? planFit(b, roomOf(b)) : null, cells: [], doors: [], cols: [], cruisers: [], bays: [], group: null,
      sergeant: null, built: false, refillT: 0, sergeantT: 0, cleared: cleared,
    };
    S.street = streetOf(S);
    S.bays = bays(S).map(function (p) { return { x: p.x, z: p.z, h: p.h, car: null }; });
    if (S.plan) { try { buildFit(S); } catch (e) { console.error("[island police fit-out]", e); } }
    S.intakeW = S.plan ? F.w(S.plan.intake.x, 0, S.plan.intake.z) : { x: dw.x - n.x * 3, z: dw.z - n.z * 3 };
    // the record city/police.js reads (cityPoliceStation's shape)
    const yaw = F.yaw;
    S.rec = {
      x: S.door.x, z: S.door.z, island: true,
      inside: { x: S.intakeW.x, z: S.intakeW.z, y: b.floorTop != null ? b.floorTop : b.gy + 0.08 },
      // the front step: an officer who starts in the hall walks out to here
      // along the door's axis before his beat (city/police.js _exitPt)
      out: { x: S.door.x + n.x * 2.5, z: S.door.z + n.z * 2.5 },
      lot: { cx: b.x, cz: b.z, w: b.w, d: b.d, kind: "police", name: b.name || "Police",
        // (a published lot's door carries the INWARD normal, the city's way;
        // S.door's own n points out at the street)
        building: { door: { x: S.door.x, z: S.door.z, nx: -n.x, nz: -n.z }, h: b.roofY != null ? b.roofY : b.gy + b.h, rotY: yaw,
          flatRoof: !!(b.roofAccess && b.roof && b.roof.access) } },
    };
    S.built = true;
    return S;
  }

  function cur() {
    if (!onIsles()) return null;
    const A = CBZ.surv && CBZ.surv.arena;
    if (!A || !A.island || !A.root) return null;
    let S = STATIONS.get(A);
    if (S === undefined) {
      S = null;
      try { S = make(A); } catch (e) { console.error("[island police]", e); S = null; }
      STATIONS.set(A, S);
    }
    return S;
  }

  // the island's police lot is fitted out with the island (and taken down
  // with it): city/police.js finds it standing the first time it asks
  if (CBZ.islandVenue && CBZ.islandVenue.on) CBZ.islandVenue.on("police", function (b, lot, job) {
    const A = job && job.arena;
    if (!A || !A.root || STATIONS.get(A)) return null;
    let S = null;
    try { S = make(A, b); } catch (e) { console.error("[island police]", e); S = null; }
    if (!S) return null;
    STATIONS.set(A, S);
    return function () { dropStation(S); if (STATIONS.get(A) === S) STATIONS.delete(A); };
  });

  /* ---- THE YARD ---------------------------------------------------------- */
  function seen(x, y, z) { return !!(CBZ.sightCanSee && CBZ.sightCanSee(x, y + 1, z, 3)); }
  function parkCruiser(S, bay) {
    if (!CBZ.cityMakeCar) return null;
    const model = CBZ.cityCruiserModel ? CBZ.cityCruiserModel() : null;
    let c = null;
    try { c = CBZ.cityMakeCar(bay.x, bay.z, bay.h, false, model, 0.28); } catch (e) { c = null; }
    if (!c) return null;
    c.ai = false; c.v = 0; c.baseV = 0; c.road = null;
    c._cruiser = true; c._stationBay = bay; c._isleTraffic = null;
    if (CBZ.cityMarkCruiser) { try { CBZ.cityMarkCruiser(c); } catch (e) {} }
    // parked: the bar is dark
    const dark = function (cc) { const r = cc._rbBar; if (r) { if (r.red) r.red.visible = false; if (r.blue) r.blue.visible = false; if (r.mid) r.mid.visible = false; } };
    if (CBZ.cityWhenCarBuilt) CBZ.cityWhenCarBuilt(c, dark); else dark(c);
    bay.car = c;
    return c;
  }
  function yardTick(S, dt) {
    S.refillT -= dt;
    if (S.refillT > 0) return;
    S.refillT = 2.5;
    for (const bay of S.bays) {
      const c = bay.car;
      if (c && (c.dead || c._scrapped || CBZ.cityCars.indexOf(c) < 0 || c.ai || c.player || c._stationBay !== bay ||
          Math.hypot(c.pos.x - bay.x, c.pos.z - bay.z) > 3)) { if (c && c._stationBay === bay) c._stationBay = null; bay.car = null; }
      if (bay.car) continue;
      const y = S.A.groundHeightAt ? S.A.groundHeightAt(bay.x, bay.z) : 0;
      if (seen(bay.x, y, bay.z) || !bayClear({ x: bay.x, y: y, z: bay.z })) continue;
      let busy = false;
      for (const o of CBZ.cityCars) if (o && !o.dead && Math.hypot(o.pos.x - bay.x, o.pos.z - bay.z) < 4.2) { busy = true; break; }
      if (busy) continue;
      parkCruiser(S, bay);
      break;                                     // one a beat
    }
  }

  /* ---- THE DESK SERGEANT -------------------------------------------------- */
  function sergeantTick(S, dt) {
    if (!S.deskPost || !CBZ.citySpawnCop) return;
    const c = S.sergeant;
    if (c && !c.dead && !c.culled && CBZ.cityCops.indexOf(c) >= 0) return;
    if (c) { S.sergeant = null; S.sergeantT = c.dead ? 90 : 4; }     // the chair stays empty a while after a death
    S.sergeantT -= dt;
    if (S.sergeantT > 0 || g.state !== "playing") return;
    S.sergeantT = 3;
    const p = S.deskPost, y = S.b.floorTop != null ? S.b.floorTop : S.b.gy;
    if (seen(p.x, y, p.z) && CBZ.camera && Math.hypot(CBZ.camera.position.x - p.x, CBZ.camera.position.z - p.z) < 60) return;
    let s = null;
    if (CBZ.citySpawnCop.ready && !CBZ.citySpawnCop.ready(false)) return;
    try { s = CBZ.citySpawnCop(p.x, p.z, false); } catch (e) { s = null; }
    if (!s) return;
    s.pos.x = p.x; s.pos.z = p.z; s.pos.y = y;
    if (s.group) { s.group.position.x = p.x; s.group.position.z = p.z; s.group.rotation.y = Math.atan2(S.deskFace.x, S.deskFace.z); }
    if (s.target && s.target.set) s.target.set(p.x, 0, p.z);
    s.ambient = false; s._deskSergeant = true; s._rankWord = "Sergeant"; s.name = CBZ.cityBadgeName ? CBZ.cityBadgeName(s) : "Desk Sergeant";
    s._post = CBZ.cityPostStand
      ? CBZ.cityPostStand(s, { x: p.x, z: p.z, fx: S.deskFace.x, fz: S.deskFace.z, relaxed: true, kind: "watch", tag: "police:desk", job: "desk sergeant" })
      : { x: p.x, z: p.z, fx: S.deskFace.x, fz: S.deskFace.z, mount: null, mountT: 0, relaxed: true };
    S.sergeant = s;
  }

  /* ---- THE DOORS THAT SWING: the cells', the evidence store's ------------- */
  function setDoor(cell, open) {
    if (!cell || cell.open === !!open) return;
    cell.open = !!open;
    setCol(cell, !cell.open);
    if (CBZ.sfx) { try { CBZ.sfx(cell.open ? "door_open" : "door_close"); } catch (e) {} }
  }
  function doorTick(S, dt) {
    for (const L of [S.cells, S.doors]) for (const c of L) {
      const want = c.open ? 1 : 0;
      if (c.t !== want) {
        c.t += Math.sign(want - c.t) * Math.min(Math.abs(want - c.t), dt * 1.8);
        // a cell's swings OUT onto the corridor, the store's in, a quarter turn
        c.pivot.rotation.y = c.sgn * (Math.PI / 2) * c.t;
      }
    }
  }
  function cellOf(x, z) {
    const S = active;
    if (!S) return null;
    for (const c of S.cells) {
      const r = c.box;
      if (x > r.x0 - 0.1 && x < r.x1 + 0.1 && z > r.z0 - 0.1 && z < r.z1 + 0.1) return c;
    }
    return null;
  }

  // the door verbs, on the one interaction registry (E: open / shut). A cell
  // door you are locked behind does not open from the inside.
  let wired = false;
  function nearestDoor(L, px, pz, r) {
    let best = null, bd = r;
    for (const c of L) {
      const d = Math.hypot(px - c.doorW.x, pz - c.doorW.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function wire() {
    const I = CBZ.interactions;
    if (wired || !I || !I.registerZone) return;
    wired = true;
    const verb = function (id) {
      return [{
        id: id, slot: "e",
        label: function (t) { return t && t.cell && t.cell.open ? "Shut" : "Open"; },
        canShow: function (t) { return !!(t && t.cell && !t.cell.locked); },
        onSelect: function (t) { if (t && t.cell && !t.cell.locked) setDoor(t.cell, !t.cell.open); },
      }];
    };
    I.registerZone({
      id: "isle-cell-door", thumb: "armed", kind: "celldoor", radius: 2.2, prio: 2, islands: true,
      find: function (px, pz) {
        const S = active;
        if (!S || !onIsles()) return null;
        const best = nearestDoor(S.cells, px, pz, 2.2);
        return best ? { x: best.doorW.x, z: best.doorW.z, cell: best } : null;
      },
      options: verb("isle-cell-door-use"),
    });
    I.registerZone({
      id: "isle-station-door", thumb: "armed", kind: "stationdoor", radius: 1.8, prio: 2, islands: true,
      find: function (px, pz) {
        const S = active;
        if (!S || !onIsles() || !S.doors.length) return null;
        const best = nearestDoor(S.doors, px, pz, 1.8);
        return best ? { x: best.doorW.x, z: best.doorW.z, cell: best } : null;
      },
      options: verb("isle-station-door-use"),
    });
    if (I.describe) {
      I.describe("celldoor", function () { return { label: "Cell" }; });
      I.describe("stationdoor", function (t) { return { label: (t && t.cell && t.cell.name) || "Door" }; });
    }
  }

  /* ---- THE TICK ---------------------------------------------------------- */
  CBZ.onUpdate(34.9, function (dt) {
    if (!onIsles()) { active = null; return; }
    const S = cur();
    active = S;
    if (!S) return;
    wire();
    const d = Math.min(0.1, Math.max(0, dt || 0));
    doorTick(S, d);
    if (g.state !== "playing") return;
    yardTick(S, d);
    sergeantTick(S, d);
  });

  function dropStation(S) {
    if (!S) return;
    if (S.cols && S.cols.length) {
      // (colliderRemoveMany takes out what is there and keeps the grid; the
      // old indexOf per collider was a walk of every wall on the sea each)
      if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(S.cols);
      else {
        for (const c of S.cols) { const i = CBZ.colliders.indexOf(c); if (i >= 0) CBZ.colliders.splice(i, 1); }
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
    }
    S.cols = [];
    for (const bay of S.bays) bay.car = null;
    S.sergeant = null;
    if (active === S) active = null;
  }

  CBZ.islandPolice = {
    station: function () { const S = cur(); return S ? S.rec : null; },
    /* the arrest arc's gate (city/wanted.js): the unit pulls up at the kerb in
       front of the door, coming along the street (nx, nz point back up it,
       where the sealed cut stages the car); the walk-in goes through the door
       to the counter (petty), or on through the counter's staff door, the
       custody door and along the corridor into a cell (heavy) */
    gate: function (heavy) {
      const S = cur();
      if (!S) return null;
      const D = S.door, st = S.street;
      const kd = st ? Math.max(3, st.dist - 1.75) : 6;             // the near lane, in front of the door
      const gx = D.x + D.nx * kd, gz = D.z + D.nz * kd;
      // the run-up: along the street, the way with more street to it
      let ux = st ? st.ux : -D.nz, uz = st ? st.uz : D.nx;
      if (st) {
        const r = st.road, along = r.vertical ? gz - r.z : gx - r.x;
        if (r.len / 2 - along < r.len / 2 + along) { ux = -ux; uz = -uz; }
      }
      const F = S.F, PL = S.plan;
      const z0 = PL ? PL.Z0 : 0;
      const step = { x: D.x + D.nx * 1.2, z: D.z + D.nz * 1.2 };
      const inDoor = PL ? F.w(0, 0, z0 + 0.8) : { x: D.x - D.nx * 0.8, z: D.z - D.nz * 0.8 };
      const cell = heavy ? (S.cells.find(function (c) { return !c.locked && !c.holds; }) || null) : null;
      const path = [step, { x: inDoor.x, z: inDoor.z }];
      let desk;
      if (cell && PL) {
        // through both custody doors to the corridor, along it to the cell door
        for (let i = 0; i < PL.way.length - 1; i++) { const p = F.w(PL.way[i].x, 0, PL.way[i].z); path.push({ x: p.x, z: p.z }); }
        path.push({ x: cell.front.x, z: cell.front.z });
        desk = cell.inside;
      } else desk = S.counter || S.intakeW;
      path.push({ x: desk.x, z: desk.z });
      return {
        x: gx, z: gz, nx: ux, nz: uz,
        gate: { x: step.x, z: step.z },
        desk: { x: desk.x, z: desk.z },
        path: path,
        cell: cell ? cell.i : -1,
        out: { x: D.x + D.nx * 1.4, z: D.z + D.nz * 1.4, nx: D.nx, nz: D.nz },
        island: true,
      };
    },
    takeCruiser: function () {
      const S = cur();
      if (!S) return null;
      const parked = S.bays.filter(function (b) { return b.car && !b.car.dead && !b.car.ai && !b.car.player; });
      if (parked.length < 2) return null;                         // the station keeps one unit in
      const bay = parked[0], c = bay.car;
      bay.car = null; c._stationBay = null;
      if (CBZ.cityWakeCar) CBZ.cityWakeCar(c);
      S.refillT = 30;                                             // the bay stays empty a while
      return c;
    },
    // shut a cell on whoever stands in it; -1 = the first free one
    lockUp: function (i, who) {
      const S = active || cur();
      if (!S || !S.cells.length) return null;
      const c = i != null && i >= 0 ? S.cells[i] : S.cells.find(function (q) { return !q.locked; });
      if (!c) return null;
      setDoor(c, false);
      c.locked = true; c.holds = who || null;
      return c;
    },
    unlock: function (i) {
      const S = active || cur();
      const c = S && S.cells[i];
      if (!c) return false;
      c.locked = false; c.holds = null;
      setDoor(c, true);
      return true;
    },
    cellAt: cellOf,
    cells: function () { const S = active || cur(); return S ? S.cells : []; },
    drop: function (A) {
      if (!A) { STATIONS.forEach(dropStation); STATIONS.clear(); active = null; return; }
      dropStation(STATIONS.get(A));
      STATIONS.delete(A);
    },
    state: function () {
      const S = active || cur();
      if (!S) return null;
      return {
        building: S.b.name || S.b.kind || null, door: { x: +S.door.x.toFixed(1), z: +S.door.z.toFixed(1) },
        street: !!S.street, cells: S.cells.map(function (c) { return { open: c.open, locked: c.locked }; }),
        store: S.doors.map(function (d) { return { open: d.open }; }),
        desk: !!S.deskPost, sergeant: !!(S.sergeant && !S.sergeant.dead), cleared: S.cleared || 0,
        safe: !!(S.b._safes && S.b._safes.length), plan: !!S.plan,
        bays: S.bays.map(function (b) { return !!b.car; }),
      };
    },
  };
})();
