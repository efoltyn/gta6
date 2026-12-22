/* ============================================================
   world/island_offices.js — THE ISLANDS' OFFICE BUILDINGS, FITTED OUT.

   Owner: "I like the general office buildings. The ones in executive are
   beautiful. Already have beautiful interiors." So an island's office
   towers (b.use "office": Highgate's downtown, the odd tower elsewhere,
   the harbour office) are furnished with the executive floor's own pieces
   (city/exec_office.js, CBZ.cityMeshKit.pieces: the walnut desk, the
   channel-backed leather chair, the cantilever chairs, the credenzas, the
   monitors with their screens, the snake plants and the figs), one merge
   per material per building, and city/furniture.js's desks and chairs:
     THE LOBBY      a reception desk off the walk to the lifts, the firm's
                    name on the wall behind it, the receptionist at it.
     EVERY FLOOR    (a tower: round its lift core, every floor the lift
                    serves; the executive pieces on the first three, the
                    furniture kit's above) the open-plan desks down one
                    side, each with its chair and its screen; the corner
                    office down the other behind a glass wall (the walnut
                    desk, his chair with its back to the window, two for
                    visitors, a fig); the meeting room across the back
                    behind glass (the long table, its chairs, the screen on
                    the wall); a waiting corner by the lift with plants.
   A SMALL OFFICE (a house-plan building: the harbour office, an office over
   the shops) has its reception on the ground floor too: the desk facing the
   door, the firm's name over it, chairs to wait in, the plants, the files.
   The people: by day the receptionist, two at their desks and the boss in
   his corner office on the first floor; by night a cleaner on his rounds.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  if (!window.THREE) return;
  const g = CBZ.game || (CBZ.game = {});

  const FIRMS = ["Meridian Capital", "Windward Shipping Co.", "Island Mutual", "Caribe Holdings", "Coral Bay Trust",
    "Halyard & Pike LLP", "Trade Wind Partners", "Leeward Assurance", "Ashby Consolidated", "Saltmarsh Group"];
  function hsh(s) { return CBZ.islandFit ? CBZ.islandFit.hash(s) : 0.5; }
  // the island build's slice clock (world/disaster_arena.js): a fit-out is a
  // generator that yields there, a floor or a few pieces a step
  function late() { return !!(CBZ.sliceLate && CBZ.sliceLate()); }

  /* ---- A TOWER FLOOR, round its core -------------------------------------- */
  function* towerFloor(b, k, K, MK, staffOut) {
    const IV = CBZ.islandVenue, FIT = CBZ.islandFit, P = CBZ.cityMeshKit.pieces;
    const I = b.interior, iw = I.x1, id = I.z1;
    const s = Math.min(iw, id) * 0.42, so = s + 0.15, lz = so + 0.95;
    if (iw - lz < 2.2 || id - lz < 2.2) return;
    const F = IV.floor(b, k), y = F.yLocal + 0.01;
    const salt = (b.planId | 0) * 13 + k;
    // ---- the open plan: desks along the -x band, each facing the window
    const bx0 = -iw, bx1 = -lz;
    const nD = Math.max(1, Math.floor((2 * lz) / 1.7));
    for (let i = 0; i < nD; i++) {
      const z = -lz + 0.85 + i * (2 * lz - 1.7) / Math.max(1, nD - 1);
      K.furnish("desk", (bx0 + bx1) / 2 - 0.1, z, y, -Math.PI / 2, { len: 1.4, deep: 0.7, tone: "cool" });
      if (late()) yield 0;
    }
    // ---- the corner office behind glass, down the +x band
    const gx = lz - 0.05;
    const dg0 = -0.5, dg1 = 0.5;
    K.lbox(gx, y + 1.4, (-lz + dg0) / 2, 0.03, 2.8, dg0 + lz, 0xcfe0e6, { glass: true, solid: true });
    K.lbox(gx, y + 1.4, (dg1 + lz) / 2, 0.03, 2.8, lz - dg1, 0xcfe0e6, { glass: true, solid: true });
    for (const z of [-lz, dg0, dg1, lz]) K.lbox(gx, y + 1.4, z, 0.06, 2.8, 0.06, 0x2a2c2f);
    K.lbox(gx, y + 2.78, 0, 0.08, 0.06, 2 * lz, 0x2a2c2f);
    const ox = (gx + iw) / 2;
    // (the desk across the band: his back to the lift side of the room, the
    // window to his right, the visitors between him and the glass door)
    const dz = 1.5;
    if (late()) yield 0;
    if (MK) {
      MK.at(ox, dz, 0, y); P.execDesk(MK, 2.2, 0.95);
      if (late()) yield 0;
      MK.at(ox, dz + 0.78, Math.PI, y); P.swivelChair(MK, 0.5, { channels: true, back: 0.9 });
      if (late()) yield 0;
      for (const x of [-0.6, 0.6]) { MK.at(ox + x, dz - 1.15, 0, y); P.guestChair(MK, 0.47); if (late()) yield 0; }
      MK.at(ox + 0.5, dz - 0.22, 0, y + 0.75); P.monitor(MK, (salt + 1) % 6, 0.52, 0.3);
      if (late()) yield 0;
      if (k === 1) { MK.at(iw - 0.45, -lz + 0.45, 0, y); P.figTree(MK, salt, 0.9); }
      else { MK.at(iw - 0.45, -lz + 0.45, 0, y); P.snakePlanter(MK, salt + 5, 0.34, 0.42); }
      FIT.solid(b, ox - 1.1, ox + 1.1, dz - 0.48, dz + 0.48, y, y + 0.76, { noStep: true });
      FIT.seat(b, ox, dz + 0.78, y, Math.PI, "office chair", 0.5);
      for (const x of [-0.6, 0.6]) FIT.seat(b, ox + x, dz - 1.15, y, 0, "chair", 0.47);
    } else {
      // (the floors above the first three: the furniture kit's pieces)
      K.furnish("desk", ox, dz, y, Math.PI, { len: 1.8, deep: 0.85, tone: "exec" });
      for (const x of [-0.6, 0.6]) K.furnish("chair", ox + x, dz - 1.2, y, 0, { tone: "exec" });
      K.furnish("planter", iw - 0.45, -lz + 0.45, y, 0, { kind: "tree", s: 1.1 });
    }
    if (late()) yield 0;
    // ---- the meeting room behind glass, across the back band
    const gz = lz - 0.05;
    K.lbox((-lz + dg0) / 2, y + 1.4, gz, dg0 + lz, 2.8, 0.03, 0xcfe0e6, { glass: true, solid: true });
    K.lbox((dg1 + lz) / 2, y + 1.4, gz, lz - dg1, 2.8, 0.03, 0xcfe0e6, { glass: true, solid: true });
    for (const x of [-lz, dg0, dg1, lz]) K.lbox(x, y + 1.4, gz, 0.06, 2.8, 0.06, 0x2a2c2f);
    K.lbox(0, y + 2.78, gz, 2 * lz, 0.06, 0.08, 0x2a2c2f);
    const mz = (gz + id) / 2;
    K.furnish("table", 0, mz, y, 0, { len: Math.min(3.2, 2 * lz - 1.2), deep: 1.0, seats: 6, tone: "exec" });
    K.lbox(0, y + 1.5, id - 0.04, 1.6, 0.9, 0.05, 0x0e1013);
    K.lbox(0, y + 1.5, id - 0.07, 1.5, 0.82, 0.01, 0x22344a, { glow: true });
    // ---- the waiting corner by the lift, plants in the corners
    if (late()) yield 0;
    if (MK) {
      for (const x of [-lz + 0.6, lz - 0.6]) { MK.at(x, -id + 0.5, 0, y); P.snakePlanter(MK, salt + (x > 0 ? 7 : 3), 0.36, 0.45); if (late()) yield 0; }
      MK.at(-iw + 0.45, -id + 0.45, 0, y); P.snakePlanter(MK, salt + 11, 0.4, 0.5);
      if (late()) yield 0;
      MK.at(-iw + 0.45, id - 0.45, 0, y); P.snakePlanter(MK, salt + 17, 0.4, 0.5);
      if (late()) yield 0;
      MK.at(iw - 1.6, -id + 0.9, 0, y); P.loungeChair(MK, 0.42);
      MK.at(iw - 2.6, -id + 0.9, 0, y); P.loungeChair(MK, 0.42);
      FIT.seat(b, iw - 1.6, -id + 0.9, y, 0, "armchair", 0.42);
      FIT.seat(b, iw - 2.6, -id + 0.9, y, 0, "armchair", 0.42);
      FIT.solid(b, iw - 3.0, iw - 1.2, -id + 0.45, -id + 1.35, y, y + 0.5, { noStep: true });
    } else {
      K.furnish("planter", -iw + 0.45, -id + 0.45, y, 0, { s: 1.2 });
      K.furnish("planter", -iw + 0.45, id - 0.45, y, 0, { s: 1.2 });
      K.furnish("armchair", iw - 1.6, -id + 0.9, y, 0, { tone: "cool" });
      K.furnish("armchair", iw - 2.6, -id + 0.9, y, 0, { tone: "cool" });
    }
    if (k === 1 && staffOut) staffOut.push(
      { k: 1, lx: (bx0 + bx1) / 2 + 0.75, lz: -lz + 0.85, face: -Math.PI / 2, job: "office worker" },
      { k: 1, lx: (bx0 + bx1) / 2 + 0.75, lz: lz - 0.85, face: -Math.PI / 2, job: "office worker" },
      { k: 1, lx: ox + 0.35, lz: dz + 0.85, face: Math.PI, job: "managing director", dress: { archetype: "exec" } });
  }

  /* ---- A SMALL OFFICE (the harbour office: a house-plan building) ---------- */
  function smallFloor(b, k, K, MK) {
    const IV = CBZ.islandVenue, FIT = CBZ.islandFit, P = CBZ.cityMeshKit.pieces;
    const F = IV.floor(b, k), I = b.interior || {};
    let sx = F.local.x0;
    for (const r of I.keepOut || []) if (r.why === "stairs") sx = Math.max(sx, r.x1 + 0.1);
    const x0 = sx, x1 = F.local.x1, z0 = F.local.z0, z1 = F.local.z1, y = F.yLocal + 0.015;
    if (x1 - x0 < 3 || z1 - z0 < 5) return null;
    const cx = (x0 + x1) / 2;
    K.furnish("desk", x1 - 0.6, z0 + 2.0, y, Math.PI / 2, { len: 1.4, deep: 0.7, tone: "cool" });
    K.furnish("desk", x1 - 0.6, z0 + 4.0, y, Math.PI / 2, { len: 1.4, deep: 0.7, tone: "cool" });
    K.furnish("table", cx - 0.2, z1 - 1.6, y, 0, { len: 1.8, deep: 0.9, seats: 4, tone: "exec" });
    K.furnish("shelf", x0 + 0.3, (z0 + z1) / 2, y, Math.PI / 2, { len: 1.8, tone: "exec" });
    if (MK) { MK.at(x1 - 0.4, z1 - 0.4, 0, y); P.snakePlanter(MK, (b.planId | 0) + k, 0.36, 0.45); }
    return { k: k, lx: x1 - 0.6 - 0.75, lz: z0 + 2.0, face: Math.PI / 2 };
  }

  /* ---- A SMALL OFFICE'S RECEPTION (the ground floor of a house plan) ---- */
  function* smallLobby(b, K, MK, firm) {
    const IV = CBZ.islandVenue, FIT = CBZ.islandFit, P = CBZ.cityMeshKit && CBZ.cityMeshKit.pieces;
    IV.clear(b, 0);
    const R = FIT.room ? FIT.room(b, 0) : null;
    if (!R || R.x1 - R.x0 < 3 || R.z1 - R.z0 < 5) return null;
    const F = IV.floor(b, 0), y = F.yLocal + 0.015;
    const cx = (R.x0 + R.x1) / 2 + 0.3, rz = R.z1 - 1.6;
    // the reception desk facing the door: a walnut front, a stone top, his screen
    K.lbox(cx, y + 0.55, rz, 2.4, 1.1, 0.7, 0x5a3b26, { solid: true });
    K.lbox(cx, y + 1.12, rz - 0.04, 2.5, 0.04, 0.8, 0xe9e4d8);
    K.lbox(cx, y + 0.55, rz - 0.36, 2.3, 0.9, 0.02, 0x6b4a33);
    if (MK && P) {
      MK.at(cx - 0.4, rz + 0.1, Math.PI, y + 0.75); P.monitor(MK, (b.planId | 0) % 6, 0.48, 0.28);
      MK.at(cx, rz + 0.8, Math.PI, y); P.swivelChair(MK, 0.5, {});
      FIT.seat(b, cx, rz + 0.8, y, Math.PI, "office chair", 0.5);
      MK.at(R.x1 - 0.45, R.z1 - 0.45, 0, y); P.figTree(MK, (b.planId | 0) + 3, 0.9);
    }
    const tex = FIT.text([firm.toUpperCase()], { bg: "#20252b", fg: "#e2c98a", w: 512, h: 96, border: false });
    if (tex) {
      const pm = FIT.panel(b, null, cx, y + 2.25, R.z1 - 0.03, 2.2, 0.41, Math.PI, tex, false);
      const ud = pm && b.group && b.group.userData;
      if (ud) { (ud.rooms || (ud.rooms = [])).push(pm); if (ud.roomsOn !== true) { ud.roomsOn = false; pm.visible = false; } }
    }
    K.lbox(cx, y + 2.25, R.z1 - 0.015, 2.3, 0.5, 0.02, 0x20252b);
    if (late()) yield 0;
    if (FIT.dress) {
      try {
        yield* FIT.dressSteps(b, { kind: "office-lobby", K: K, keep: [{ x0: cx - 1.6, x1: cx + 1.6, z0: rz - 1.4, z1: R.z1 }], lights: "panel",
          walls: [{ edge: "x1", mods: ["cabinets"], w: 0.96, d: 0.5, front: 0.9, max: 3, col: 0x6a7078 }],
          floor: { col: 0x3a4250 },
          extra: function (D) {
            // chairs to wait in, along the stairwell wall, a low table
            for (let i = 0; i < 3; i++) {
              const z = D.R.z0 + 2.0 + i * 0.75;
              if (D.place({ x0: D.R.x0, x1: D.R.x0 + 0.85, z0: z - 0.36, z1: z + 0.36 })) D.furnish("armchair", D.R.x0 + 0.42, z, Math.PI / 2, { tone: "cool" });
            }
            if (D.place({ x0: D.R.x0 + 0.95, x1: D.R.x0 + 1.75, z0: D.R.z0 + 2.2, z1: D.R.z0 + 3.4 })) D.furnish("coffee", D.R.x0 + 1.35, D.R.z0 + 2.8, Math.PI / 2, { len: 0.9, deep: 0.5 });
            if (D.place({ x0: D.R.x0, x1: D.R.x0 + 0.6, z0: D.R.z1 - 0.6, z1: D.R.z1 })) D.furnish("planter", D.R.x0 + 0.3, D.R.z1 - 0.3, 0, { kind: "tree", s: 1.1 });
          },
        });
      } catch (e) { console.error("[office lobby dress]", e); }
    }
    return { k: 0, lx: cx, lz: rz + 0.8, face: Math.PI };
  }

  const lazyOffices = [];
  const LAZY_R = 25;
  function markGpuOnly(meshes) {
    if (!CBZ.gpuOnlyAttrs || !meshes) return;
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (!m || !m.isMesh || !m.geometry || m.geometry._shared) continue;
      if (m.name && /glass|lit|sign/.test(m.name)) continue;
      CBZ.gpuOnlyAttrs(m.geometry, ["normal", "color"]);
    }
  }
  function isIslandBldDown(b) {
    if (!b) return false;
    if (b.fallen || b._tornDown) return true;
    if (CBZ.isBuildingDown && CBZ.isBuildingDown(null, b)) return true;
    const g0 = b.group;
    if (g0 && g0.userData && (g0.userData._cbzDown || g0.userData._cbzGroupHidden)) return true;
    return false;
  }
  // one at a time, made while he comes (disaster_arena.js CBZ.sliceLater); `now`: he stands on it
  function buildLazyFloor(rec, k, now) {
    const b = rec && rec.b, IV = CBZ.islandVenue, FIT = CBZ.islandFit;
    if (!rec || rec.disposed || rec.built.has(k) || k < 1 || k >= rec.n || !b || isIslandBldDown(b) || !b.group || !IV || !FIT) return false;
    rec.built.add(k);
    rec.job = CBZ.sliceLater(floorSteps(rec, k), {
      alive: function () { return !rec.disposed && !isIslandBldDown(b); },
      took: function (g) { for (const c of g.cols || []) rec.cols.push(c); for (const c of g.plats || []) rec.plats.push(c); for (const c of g.seats || []) rec.seats.push(c); },
    });
    rec.jobK = k;
    if (now) rec.job.now();
    return true;
  }
  function* floorSteps(rec, k) {
    const b = rec.b, IV = CBZ.islandVenue, FIT = CBZ.islandFit;
    try { IV.clear(b, k); } catch (e) {}
    const K = FIT.kit(b, { name: "office" });
    const MK = (!rec.isTower || k <= 3) ? FIT.meshKit() : null;
    if (rec.isTower) yield* towerFloor(b, k, K, MK, null);
    else smallFloor(b, k, K, MK);
    yield 0;
    if (MK) markGpuOnly(yield* FIT.flushMeshSteps(b, MK, "island-office"));
    markGpuOnly(yield* K.flushSteps());
  }
  function dropLazy(rec) {
    rec.disposed = true;
    const idx = lazyOffices.indexOf(rec);
    if (idx >= 0) lazyOffices.splice(idx, 1);
    if (rec.cols.length && CBZ.colliders) {
      if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(rec.cols);
      else {
        const rm = new Set(rec.cols), C = CBZ.colliders;
        let w = 0; for (let i = 0; i < C.length; i++) if (!rm.has(C[i])) C[w++] = C[i]; C.length = w;
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
      rec.cols.length = 0;
    }
    if (rec.plats.length && CBZ.platforms) {
      if (CBZ.platformRemoveMany) CBZ.platformRemoveMany(rec.plats);
      else {
        const rm = new Set(rec.plats), P2 = CBZ.platforms;
        let w = 0; for (let i = 0; i < P2.length; i++) if (!rm.has(P2[i])) P2[w++] = P2[i]; P2.length = w;
        if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
      }
      rec.plats.length = 0;
    }
    if (rec.seats.length && CBZ.propUnregister) { CBZ.propUnregister(rec.seats); rec.seats.length = 0; }
  }

  function* fitOffice(b, lot, job) {
    const IV = CBZ.islandVenue, FIT = CBZ.islandFit;
    if (!IV || !FIT || !b.interior) return null;
    const K = FIT.kit(b, { name: "office" });
    const MK = FIT.meshKit();
    const firm = FIRMS[(hsh((b.planId | 0) + ":" + Math.round(b.ox)) * FIRMS.length) | 0];
    const posts = [];
    const n = Math.max(1, b.storeys | 0);
    const isTower = b.interior.kind === "tower";
    const lazyUpper = !!CBZ.isMobileDevice && n > 1;
    const work = [];
    if (isTower) {
      const I = b.interior, iw = I.x1, id = I.z1;
      // ---- THE LOBBY: the reception desk off the walk to the lifts
      const F0 = IV.floor(b, 0), y0 = F0.yLocal + 0.01;
      const rx = -iw + 1.5, rz = -id + 2.0;
      K.lbox(rx, y0 + 0.55, rz, 0.7, 1.1, 2.2, 0x5a3b26, { solid: true });
      K.lbox(rx + 0.02, y0 + 1.12, rz, 0.8, 0.04, 2.3, 0xe9e4d8);
      K.lbox(rx + 0.36, y0 + 0.55, rz, 0.02, 0.9, 2.1, 0x6b4a33);
      if (MK) {
        MK.at(rx - 0.15, rz + 0.4, Math.PI / 2, y0 + 0.75); CBZ.cityMeshKit.pieces.monitor(MK, (b.planId | 0) % 6, 0.48, 0.28);
        MK.at(rx - 0.8, rz, Math.PI / 2, y0); CBZ.cityMeshKit.pieces.swivelChair(MK, 0.5, {});
        FIT.seat(b, rx - 0.8, rz, y0, Math.PI / 2, "office chair", 0.5);
      }
      const tex = FIT.text([firm.toUpperCase()], { bg: "#20252b", fg: "#e2c98a", w: 512, h: 96, border: false });
      if (tex) {
        const pm = FIT.panel(b, null, -iw + 0.03, y0 + 2.2, rz, 2.4, 0.45, Math.PI / 2, tex, false);
        const ud = pm && b.group && b.group.userData;
        if (ud) { (ud.rooms || (ud.rooms = [])).push(pm); if (ud.roomsOn !== true) { ud.roomsOn = false; pm.visible = false; } }
      }
      posts.push(IV.staff(b, rx - 0.75, rz - 0.4, Math.PI / 2, { job: "receptionist", hours: [8, 18], near: 150,
        dress: { archetype: "office", job: "receptionist" } }));
      if (lazyUpper) {
        // Keep floor 1 staff metadata intact; floors 1..n-1 build lazily when approached / entered
        const s = Math.min(iw, id) * 0.42, so = s + 0.15, lz = so + 0.95;
        if (iw - lz >= 2.2 && id - lz >= 2.2) {
          const bx0 = -iw, bx1 = -lz, gx = lz - 0.05, ox = (gx + iw) / 2, dz = 1.5;
          work.push(
            { k: 1, lx: (bx0 + bx1) / 2 + 0.75, lz: -lz + 0.85, face: -Math.PI / 2, job: "office worker" },
            { k: 1, lx: (bx0 + bx1) / 2 + 0.75, lz: lz - 0.85, face: -Math.PI / 2, job: "office worker" },
            { k: 1, lx: ox + 0.35, lz: dz + 0.85, face: Math.PI, job: "managing director", dress: { archetype: "exec" } });
        }
      } else {
        // ---- EVERY FLOOR the lift serves: the executive pieces on the first
        // three, the furniture kit's on the floors above
        for (let k = 1; k <= n - 1; k++) {
          if (late()) yield 0;
          IV.clear(b, k);
          yield* towerFloor(b, k, K, k <= 3 ? MK : null, work);
        }
      }
    } else {
      const rec = yield* smallLobby(b, K, MK, firm);
      if (rec) posts.push(IV.staff(b, rec.lx, rec.lz, rec.face, { job: "receptionist", hours: [8, 18], near: 150,
        dress: { archetype: "office", job: "receptionist" } }));
      if (lazyUpper) {
        const F1 = IV.floor(b, 1), I1 = b.interior || {};
        let sx = F1.local.x0;
        for (const r of I1.keepOut || []) if (r.why === "stairs") sx = Math.max(sx, r.x1 + 0.1);
        if (F1.local.x1 - sx >= 3 && F1.local.z1 - F1.local.z0 >= 5) {
          work.push({ k: 1, lx: F1.local.x1 - 0.6 - 0.75, lz: F1.local.z0 + 2.0, face: Math.PI / 2, job: "harbour clerk" });
        }
      } else {
        for (let k = 1; k < n; k++) {
          if (late()) yield 0;
          IV.clear(b, k);
          const w = smallFloor(b, k, K, MK);
          if (w && k === 1) work.push(Object.assign(w, { job: "harbour clerk" }));
        }
      }
    }
    if (MK) yield* FIT.flushMeshSteps(b, MK, "island-office");
    yield* K.flushSteps();
    // the people upstairs, at their desks by day; the cleaner by night. They
    // go at the end of the day the way they came: the lift, or the stair.
    const exitUp = isTower ? { lx: 0, lz: -(Math.min(b.interior.x1, b.interior.z1) * 0.42 + 0.15) - 0.8 } : null;
    for (let i = 0; i < work.length; i++) {
      const w = work[i];
      posts.push(IV.staff(b, w.lx, w.lz, w.face, { k: w.k, job: w.job, hours: w.job === "managing director" ? [9, 17] : [8, 18], near: 120,
        dress: w.dress || { archetype: "office", job: w.job }, exit: exitUp ? { lx: exitUp.lx, lz: exitUp.lz, k: w.k } : null }));
    }
    if (work.length) {
      const w = work[0];
      posts.push(IV.staff(b, w.lx + (isTower ? 1.4 : -0.6), w.lz + 1.2, Math.PI, { k: w.k, job: "cleaner", hours: [20, 5], near: 120,
        dress: { archetype: "worker", job: "janitor" }, exit: exitUp ? { lx: exitUp.lx, lz: exitUp.lz, k: w.k } : null }));
    }
    if (lazyUpper) {
      const lrec = { b: b, isTower: isTower, n: n, built: new Set([0]), cols: [], plats: [], seats: [], disposed: false };
      lazyOffices.push(lrec);
      return function () { dropLazy(lrec); };
    }
    return null;
  }

  let lazyT = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(36.3, function (dt) {
    if (!lazyOffices.length || !g || g.mode !== "archipelago") return;
    lazyT += dt || 0;
    if (lazyT < 0.25) return;
    lazyT = 0;
    const P = CBZ.player;
    if (!P || !P.pos) return;
    const px = P.pos.x, py = P.pos.y, pz = P.pos.z;
    const A = CBZ.surv && CBZ.surv.arena;
    const elevs = (A && A.elevators) || [];
    for (let i = 0; i < lazyOffices.length; i++) {
      const rec = lazyOffices[i], b = rec.b;
      if (rec.disposed || !b || isIslandBldDown(b) || rec.built.size >= rec.n) continue;
      const dx = Math.max(0, Math.abs(px - b.x) - (b.w || 12) / 2);
      const dz = Math.max(0, Math.abs(pz - b.z) - (b.d || 12) / 2);
      const d = Math.hypot(dx, dz);
      if (d > LAZY_R) continue;
      const busy = !!(rec.job && !rec.job.over);
      if (!rec.built.has(1)) { if (!busy) buildLazyFloor(rec, 1); return; }
      if (d < 3.0) {
        const fh = (b.interior && b.interior.fyOf && b.interior.fyOf[1]) || (CBZ.islandBuilding && CBZ.islandBuilding.FH) || 3.4;
        const pk = Math.max(0, Math.round((py - (b.gy || 0)) / fh));
        let dest = -1;
        if (rec.isTower) {
          for (let ei = 0; ei < elevs.length; ei++) {
            const e = elevs[ei];
            if (e && e.b === b && e.m && e.m.dest != null) { dest = e.m.dest | 0; break; }
          }
        }
        const want = [pk, dest, pk + 1, pk - 1];
        for (let wi = 0; wi < want.length; wi++) {
          const fk = want[wi];
          if (wi === 0 && busy && rec.jobK === fk) { rec.job.now(); return; }            // (he is up there already)
          if (fk >= 1 && fk < rec.n && !rec.built.has(fk)) { if (busy) { if (wi) return; rec.job.now(); } buildLazyFloor(rec, fk, !wi); return; }
        }
        if (!rec.isTower) {
          for (let fk = 2; fk < rec.n; fk++) if (!rec.built.has(fk)) { if (!busy) buildLazyFloor(rec, fk); return; }
        }
      }
    }
  });

  if (CBZ.islandVenue && CBZ.islandVenue.on) CBZ.islandVenue.on("office", fitOffice);
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (_lot, b, realB) {
    const sameB = function (b1, b2) { return b1 && b2 && (b1 === b2 || (Math.abs((b1.ox || 0) - (b2.ox || 0)) < 0.05 && Math.abs((b1.oz || 0) - (b2.oz || 0)) < 0.05)); };
    for (let i = lazyOffices.length - 1; i >= 0; i--) {
      const rec = lazyOffices[i];
      if (!rec || rec.disposed) continue;
      if (sameB(rec.b, b) || sameB(rec.b, realB) || isIslandBldDown(rec.b)) dropLazy(rec);
    }
  });
  CBZ.islandOffices = { firms: FIRMS };
})();
