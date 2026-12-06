/* ============================================================
   city/downtown_blocks.js — WHAT STANDS BEHIND THE BUILDINGS.

   The plan (city/downtown_plan.js) puts several parcels on a block and
   names the ground behind and between them: a car park, a fenced yard, the
   projects' court, a square. city/cityground.js paints those surfaces; this
   file stands what a city puts on them.

     car park   marked bays in double-loaded rows off an aisle (2.6 x 5.2 m
                stalls, 6.6 m aisle), a concrete wheel stop at the head of
                every stall, and cars standing in some of them. The gate is
                the dropped kerb the street kit cut (world.js driveways).
     yard       a chain-link fence on steel posts round it, open at the gate.
     court      the Southside yard's ball court: the painted court and two
                hoops (post, arm, backboard, rim).
     square     the trees: rows down the sides of the Civic Square, a grove on
                Bridge Square, two in each of City Hall's gardens. They are
                planted by the kerb pass's own tree (city/props.js), in the
                same iron grates as the street trees: this file only says
                where (city.planTrees).

   Parking used to be a ring: bays painted down the outside of every quay
   road and a 176 m lot along the west quay. It is now where a city keeps
   it: at the kerb of the streets that have a parking lane, and in these
   lots behind the blocks.

   Everything static is merged: one mesh of paint, one of concrete, one of
   fence steel (+ the fence fabric runs). The cars are the game's own parked
   cars (CBZ.cityAddParkedCar), drivable like any other.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const STALL_W = 2.6, STALL_D = 5.2, AISLE = 6.6;

  function hash(x, z, salt) {
    if (CBZ.hash01) return CBZ.hash01(x, z, salt);
    const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
    return s - Math.floor(s);
  }

  /* THE STALLS OF ONE CAR PARK. Pure geometry.
     Rows of stalls run along x and stack along z: a row against the edge,
     an aisle, then pairs of rows back to back with an aisle between pairs.
     A cross aisle is left at each end that has a gate (and at the west end
     when the gate is on a z face, so every aisle is reached). Returns
     { stalls: [{x, z, nose}], lines: [[x0, z0, x1, z1]] } in world metres;
     nose = +1 the car faces +z, -1 it faces -z. */
  function layoutCarPark(g) {
    const W = g.maxX - g.minX, D = g.maxZ - g.minZ;
    const rows = [];               // {z0, nose}
    let pos = 0, used = 0;
    rows.push({ z0: 0, nose: -1 }); pos = STALL_D + AISLE; used = pos;
    while (pos + STALL_D <= D + 0.01) {
      rows.push({ z0: pos, nose: 1 }); pos += STALL_D; used = pos;
      if (pos + STALL_D + AISLE <= D + 0.01) { rows.push({ z0: pos, nose: -1 }); pos += STALL_D + AISLE; used = pos; }
      else break;
    }
    const gates = [g.gate, g.gate2].filter(Boolean);
    const zGate = gates.find(function (q) { return q.face[0] === "z"; });
    // centred across the lot; hard against the gate's edge when the gate is on a z face
    let off = (D - used) / 2;
    if (zGate) off = zGate.face === "z+" ? D - used : 0;
    let x0 = g.minX + 0.8, x1 = g.maxX - 0.8;
    for (const q of gates) {
      if (q.face === "x+") x1 = g.maxX - AISLE;
      if (q.face === "x-") x0 = g.minX + AISLE;
    }
    if (zGate) x0 = g.minX + AISLE;
    const n = Math.max(0, Math.floor((x1 - x0) / STALL_W));
    const sx = x0 + ((x1 - x0) - n * STALL_W) / 2;
    const stalls = [], lines = [];
    for (const r of rows) {
      const za = g.minZ + off + r.z0, zb = za + STALL_D;
      if (zb > g.maxZ + 0.05) continue;
      for (let k = 0; k <= n; k++) lines.push([sx + k * STALL_W, za, sx + k * STALL_W, zb]);
      // the line along the stall heads (where the car's nose stops)
      const zh = r.nose > 0 ? zb : za;
      lines.push([sx, zh, sx + n * STALL_W, zh]);
      for (let k = 0; k < n; k++) stalls.push({ x: sx + (k + 0.5) * STALL_W, z: (za + zb) / 2, nose: r.nose, head: zh });
    }
    return { stalls: stalls, lines: lines };
  }

  // ---- a small merged-geometry accumulator (boxes and flat quads) ----
  function Acc() { this.pos = []; this.nrm = []; this.idx = []; }
  Acc.prototype.quadY = function (x0, z0, x1, z1, y) {      // a flat rectangle facing up
    const i = this.pos.length / 3;
    this.pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
    for (let k = 0; k < 4; k++) this.nrm.push(0, 1, 0);
    this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  };
  // a flat line of width w from (x0,z0) to (x1,z1)
  Acc.prototype.line = function (x0, z0, x1, z1, w, y) {
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1, px = -dz / L * w / 2, pz = dx / L * w / 2;
    const i = this.pos.length / 3;
    this.pos.push(x0 - px, y, z0 - pz, x0 + px, y, z0 + pz, x1 + px, y, z1 + pz, x1 - px, y, z1 - pz);
    for (let k = 0; k < 4; k++) this.nrm.push(0, 1, 0);
    // wound to face up whichever way the line runs
    const ux = 2 * px, uz = 2 * pz, cy = uz * dx - ux * dz;
    if (cy >= 0) this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); else this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  };
  Acc.prototype.geo = function (g, x, y, z, ry) {              // any geometry, placed
    const m = new THREE.Matrix4().makeRotationY(ry || 0); m.setPosition(x, y, z);
    const gg = g.index ? g.toNonIndexed() : g.clone();
    gg.applyMatrix4(m);
    const p = gg.attributes.position.array, nn = gg.attributes.normal.array, i0 = this.pos.length / 3;
    for (let k = 0; k < p.length; k++) { this.pos.push(p[k]); this.nrm.push(nn[k]); }
    for (let k = 0; k < p.length / 3; k++) this.idx.push(i0 + k);
    gg.dispose();
  };
  Acc.prototype.mesh = function (mat, name, tone) {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nrm, 3));
    if (tone != null) {
      // the street kit's paint material reads a vertex tone and a uv (its wear)
      const n = this.pos.length / 3, col = new Float32Array(n * 3).fill(tone), uv = new Float32Array(n * 2);
      for (let k = 0; k < n; k++) { uv[k * 2] = this.pos[k * 3] * 0.25; uv[k * 2 + 1] = this.pos[k * 3 + 2] * 0.25; }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    }
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.name = name; m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  };

  let _lots = null;        // what was laid for the world that is up: { root, parks: [{stalls, cars}] }

  function buildBlocks(city) {
    const PLAN = city && city.plan;
    if (!PLAN || !city.root) return null;
    const root = city.root;
    const Y = city.street && city.street.yLot != null ? city.street.yLot : 0.125;
    const paint = new Acc(), conc = new Acc(), steel = new Acc();
    const parks = [], trees = [];
    const cols = CBZ.colliders || (CBZ.colliders = []);
    const stop = new THREE.BoxGeometry(1.8, 0.13, 0.16);

    for (const g of PLAN.ground) {
      if (g.role === "carpark") {
        const L = layoutCarPark(g);
        for (const ln of L.lines) paint.line(ln[0], ln[1], ln[2], ln[3], 0.1, Y + 0.006);
        // a wheel stop 0.55 m inside the head of every stall
        for (const s of L.stalls) conc.geo(stop, s.x, Y + 0.065, s.head - s.nose * 0.55, 0);
        parks.push({ g: g, stalls: L.stalls });
      } else if (g.role === "yard") {
        if (g.fence) fence(g);
        // what stands in a working yard: a row of cars along the back fence
        // (the chop shop's stock), unevenly spaced, no bays painted on gravel
        if (g.cars) {
          const stalls = [];
          for (let k = 0; k < 8; k++) {
            const x = g.minX + 4 + k * 3.4 + (hash(g.minX + k, g.minZ, 31) - 0.5) * 0.8;
            if (x > g.maxX - 12) break;
            stalls.push({ x: x, z: g.minZ + 4.2 + (hash(g.minX, g.minZ + k, 32) - 0.5) * 0.9, nose: -1 });
          }
          parks.push({ g: g, stalls: stalls });
        }
      } else if (g.role === "ballcourt") {
        ballCourt(g);
      } else if (g.trees) {
        plant(g);
      }
    }

    /* A CHAIN-LINK FENCE round a yard: 2.1 m steel posts every 3 m, a top
       and a bottom rail, the fabric between (world/basekit.js chainLink, the
       same mesh Fort Brandt's fence is), open 7 m at the gate. One collider
       a run. */
    function fence(g) {
      const H = 2.1, IN = 0.6;
      const x0 = g.minX + IN, x1 = g.maxX - IN, z0 = g.minZ + IN, z1 = g.maxZ - IN;
      const post = new THREE.CylinderGeometry(0.035, 0.035, H, 8);
      const gates = [g.gate, g.gate2].filter(Boolean);
      function run(ax, az, bx, bz) {
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.8) return;
        const n = Math.max(1, Math.round(len / 3));
        for (let k = 0; k <= n; k++) steel.geo(post, ax + (bx - ax) * k / n, Y + H / 2, az + (bz - az) * k / n, 0);
        const rail = new THREE.BoxGeometry(az === bz ? len : 0.04, 0.04, az === bz ? 0.04 : len);
        steel.geo(rail, (ax + bx) / 2, Y + H - 0.02, (az + bz) / 2, 0);
        steel.geo(rail, (ax + bx) / 2, Y + 0.12, (az + bz) / 2, 0);
        rail.dispose();
        if (CBZ.baseKit && CBZ.baseKit.chainLink) { try { CBZ.baseKit.chainLink(root, ax, az, bx, bz, H - 0.16, Y + 0.12); } catch (e) {} }
        cols.push({ minX: Math.min(ax, bx) - 0.06, maxX: Math.max(ax, bx) + 0.06, minZ: Math.min(az, bz) - 0.06, maxZ: Math.max(az, bz) + 0.06,
          ref: null, noCam: true, y0: Y, y1: Y + H });
      }
      // a side with a gate on it is two runs either side of a 7 m opening
      function side(ax, az, bx, bz, face) {
        const q = gates.find(function (t) { return t.face === face; });
        if (!q) return run(ax, az, bx, bz);
        const alongX = az === bz, c = alongX ? q.x : q.z, G2 = 3.5;
        if (alongX) { run(ax, az, c - G2, bz); run(c + G2, az, bx, bz); }
        else { run(ax, az, bx, c - G2); run(ax, c + G2, bx, bz); }
      }
      side(x0, z0, x1, z0, "z-"); side(x0, z1, x1, z1, "z+");
      side(x0, z0, x0, z1, "x-"); side(x1, z0, x1, z1, "x+");
      post.dispose();
    }

    /* THE BALL COURT: a 28 x 15 m court painted on the asphalt (boundary,
       halfway line, centre circle, the two keys) and a hoop at each end:
       a 90 mm post set behind the baseline, an arm out over the court, a
       1.8 x 1.05 m backboard, an orange rim at 3.05 m. */
    function ballCourt(g) {
      const y = Y + 0.006, cx = (g.minX + g.maxX) / 2, cz = (g.minZ + g.maxZ) / 2;
      const x0 = g.minX + 0.4, x1 = g.maxX - 0.4, z0 = g.minZ + 0.4, z1 = g.maxZ - 0.4;
      const W = 0.08;
      paint.line(x0, z0, x1, z0, W, y); paint.line(x0, z1, x1, z1, W, y);
      paint.line(x0, z0, x0, z1, W, y); paint.line(x1, z0, x1, z1, W, y);
      paint.line(cx, z0, cx, z1, W, y);
      for (let k = 0; k < 24; k++) {
        const a0 = k / 24 * 6.2832, a1 = (k + 1) / 24 * 6.2832;
        paint.line(cx + Math.cos(a0) * 1.8, cz + Math.sin(a0) * 1.8, cx + Math.cos(a1) * 1.8, cz + Math.sin(a1) * 1.8, W, y);
      }
      const post = new THREE.CylinderGeometry(0.045, 0.055, 3.6, 10);
      const arm = new THREE.BoxGeometry(1.3, 0.07, 0.07);
      const board = new THREE.BoxGeometry(0.04, 1.05, 1.8);
      const rim = new THREE.TorusGeometry(0.23, 0.012, 6, 18); rim.rotateX(Math.PI / 2);
      for (const s of [-1, 1]) {
        const bx = s < 0 ? x0 : x1;                  // the baseline
        // the key: 4.9 m wide, 5.8 m deep, and the free-throw circle's half
        paint.line(bx, cz - 2.45, bx - s * 5.8, cz - 2.45, W, y);
        paint.line(bx, cz + 2.45, bx - s * 5.8, cz + 2.45, W, y);
        paint.line(bx - s * 5.8, cz - 2.45, bx - s * 5.8, cz + 2.45, W, y);
        const px = bx + s * 0.9;                     // the post, behind the baseline
        steel.geo(post, px, Y + 1.8, cz, 0);
        steel.geo(arm, px - s * 0.62, Y + 3.52, cz, 0);
        conc.geo(board, px - s * 1.26, Y + 3.42, cz, 0);
        steel.geo(rim, px - s * (1.26 + 0.02 + 0.15 + 0.23), Y + 3.05, cz, 0);
        cols.push({ minX: px - 0.08, maxX: px + 0.08, minZ: cz - 0.08, maxZ: cz + 0.08, ref: null, noCam: true, y0: Y, y1: Y + 3.6 });
      }
      post.dispose(); arm.dispose(); board.dispose(); rim.dispose();
    }

    // where a square's or a garden's trees stand (the kerb pass plants them)
    function plant(g) {
      const W = g.maxX - g.minX, D = g.maxZ - g.minZ;
      if (g.role === "plaza" && W > 50) {
        // the Civic Square: a row down each side and along the street edge,
        // 3 m inside the square, 9 m apart, clear of the park in the middle
        const n = Math.floor((D - 8) / 9);
        for (let k = 0; k <= n; k++) {
          const z = g.minZ + 4 + k * ((D - 8) / n);
          trees.push({ x: g.minX + 3, z: z }, { x: g.maxX - 3, z: z });
        }
        const m = Math.floor((W - 24) / 9);
        for (let k = 0; k <= m; k++) trees.push({ x: g.minX + 12 + k * ((W - 24) / m), z: g.maxZ - 3.5 });
      } else if (g.role === "plaza") {
        // a small square: a grove on a 9 m grid, the middle left open
        for (const u of [0.2, 0.8]) for (const v of [0.2, 0.8]) trees.push({ x: g.minX + W * u, z: g.minZ + D * v });
      } else {
        // a garden: two trees down its length
        const alongZ = D >= W;
        for (const t of [0.28, 0.72]) trees.push(alongZ ? { x: (g.minX + g.maxX) / 2, z: g.minZ + D * t } : { x: g.minX + W * t, z: (g.minZ + g.maxZ) / 2 });
      }
    }

    const L = CBZ.streetKit && CBZ.streetKit.look ? CBZ.streetKit.look() : null;
    const paintMat = L && L.white ? L.white : new THREE.MeshLambertMaterial({ color: 0xd8dce0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    const pm = paint.mesh(paintMat, "downtown-lot-paint", 0.86);
    if (pm) { pm.receiveShadow = true; pm.userData.roadPaint = true; pm.userData.terrain = true; pm.renderOrder = 1; root.add(pm); }
    const cm = conc.mesh(new THREE.MeshLambertMaterial({ color: 0xa9a59c }), "downtown-lot-concrete");
    if (cm) { cm.castShadow = true; cm.receiveShadow = true; root.add(cm); }
    const sm = steel.mesh(new THREE.MeshLambertMaterial({ color: 0x6f757b }), "downtown-lot-steel");
    if (sm) { sm.castShadow = true; sm.receiveShadow = true; root.add(sm); }
    stop.dispose();
    city.planTrees = trees;
    _lots = { root: root, parks: parks, parked: false };
    if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
    city._blockStats = { carParks: parks.length, stalls: parks.reduce(function (a, p) { return a + p.stalls.length; }, 0), trees: trees.length };
    return null;
  }

  // Order 68.5: after the approaches (67) and the ground paint (68), inside
  // the world build, so the kerb pass (city/props.js) finds city.planTrees.
  if (CBZ.addLandmass) CBZ.addLandmass(buildBlocks, 68.5);

  /* THE CARS IN THE CAR PARKS. Stood once the vehicle system is up (it loads
     after this file, and a parked car needs the arena the world build has not
     handed over yet): the game's own parked fixtures, so each is a car you
     can take. Which stalls: a hash of the stall, so the same lot is parked
     the same way every time; the stalls nearest the gate fill first on a
     dealer's forecourt (his stock, in a row). */
  if (CBZ.onUpdate) CBZ.onUpdate(55.4, function () {
    const P = _lots;
    if (!P || P.parked) return;
    const A = CBZ.city && CBZ.city.arena;
    if (!A || A.root !== P.root || !CBZ.cityAddParkedCar || !CBZ.cityEcon || !CBZ.cityEcon.CARS) return;
    if (CBZ.game && CBZ.game.mode !== "city") return;
    P.parked = true;
    let made = 0;
    for (const pk of P.parks) {
      const want = Math.min(pk.stalls.length, pk.g.cars | 0);
      if (!want) continue;
      const order = pk.stalls.map(function (s, i) { return { s: s, i: i, h: pk.g.sale ? i / pk.stalls.length : hash(s.x, s.z, 211) }; });
      order.sort(function (a, b) { return a.h - b.h; });
      for (let k = 0; k < want; k++) {
        const s = order[k].s;
        try {
          const c = CBZ.cityAddParkedCar(s.x, s.z, s.nose > 0 ? 0 : Math.PI, {});
          if (c) { c._lotParked = true; made++; }
        } catch (e) { /* no vehicle path in this build: the stalls stay empty */ }
      }
    }
    A.lotParked = made;
  });

  CBZ.downtownBlocks = { layoutCarPark: layoutCarPark, state: function () { return _lots; } };
})();
