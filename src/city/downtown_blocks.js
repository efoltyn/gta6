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
     decks      a multi-storey you drive up (city/venue_carpark.js).
     yard       a chain-link fence on steel posts round it, open at the gate.
     court      the Southside yard's ball court: the painted court and two
                hoops (post, arm, backboard, rim).
     square     the trees: rows down the sides of the Civic Square, a grove on
                Bridge Square, two in each of City Hall's gardens. They are
                planted by the kerb pass's own tree (city/props.js), in the
                same iron grates as the street trees: this file only says
                where (city.planTrees).

     quay walk  the 26 m between the quay roads and the seawall: a kerb, the
                whole width paved, granite bands, trees, benches by the
                parapet (buildQuayWalk, below).

   Parking used to be a ring: bays painted down the outside of every quay
   road and a 176 m lot along the west quay. It is now where a city keeps
   it: at the kerb of the streets that have a parking lane, and in these
   lots behind the blocks. The ring is the quay walk.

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
    const stopPlats = [];

    for (const g of PLAN.ground) {
      if (g.role === "carpark") {
        const L = layoutCarPark(g);
        for (const ln of L.lines) paint.line(ln[0], ln[1], ln[2], ln[3], 0.1, Y + 0.006);
        // a wheel stop 0.55 m inside the head of every stall; its top is a step
        for (const s of L.stalls) {
          const sz = s.head - s.nose * 0.55;
          conc.geo(stop, s.x, Y + 0.065, sz, 0);
          stopPlats.push({ minX: s.x - 0.9, maxX: s.x + 0.9, minZ: sz - 0.08, maxZ: sz + 0.08, top: Y + 0.13 });
        }
        parks.push({ g: g, stalls: L.stalls });
      } else if (g.role === "decks") {
        if (CBZ.cityVenues && CBZ.cityVenues.kinds.multistorey) {
          const x = (g.minX + g.maxX) / 2, z = (g.minZ + g.maxZ) / 2, it = CBZ.cityVenues.raise({ root: root, city: city, lots: city.lots, y: Y, district: PLAN.districtIndexAt ? PLAN.districtIndexAt(x, z) : 0 },
            { kind: "multistorey", x: x, z: z, w: g.maxX - g.minX, d: g.maxZ - g.minZ, side: 3 });
          while (!it.next().done);
        }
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
    if (stopPlats.length) {
      if (CBZ.platformAddMany) CBZ.platformAddMany(stopPlats);
      else { CBZ.platforms = CBZ.platforms || []; for (const p of stopPlats) CBZ.platforms.push(p); }
    }
    city.planTrees = trees;
    city.planBenches = [];
    _lots = { root: root, parks: parks, parked: false };
    if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
    city._blockStats = { carParks: parks.length, stalls: parks.reduce(function (a, p) { return a + p.stalls.length; }, 0), trees: trees.length };
    // the quay walk needs every road that comes through the seawall to exist
    // (the causeways are laid later in the same build): it is laid after them
    const qw = function () { buildQuayWalk(city); };
    if (!(CBZ.roadGapAfterRoads && CBZ.roadGapAfterRoads(qw))) qw();
    return null;
  }

  /* THE QUAY WALK. Between the quay roads' outer kerb and the seawall lay
     26 m of bare asphalt all the way round downtown, painted with parking
     bays on every side: a car park in a ring round the town, on its best
     ground, the water's edge. A waterfront city puts a walk there. This lays
     one: a granite kerb on the road edge, then the whole width paved at
     footway height (the street kit's own paving), two granite bands along it,
     a row of trees in grates and benches by the parapet looking at the
     water. It opens wherever a road comes through the seawall (world.js
     city.shore.gates, and any road that crosses the apron) and stops at the
     beach, which has its own boardwalk. The floor under it is registered, so
     people walk on it and not 18 cm inside it. */
  // two rows of trees (by the road, and down the middle of the walk, staggered), benches by the parapet
  const QW = { kerb: 0.3, treeRows: [[5.2, 0], [14.0, 0.5]], treePitch: 9, benchD: 23.2, benchPitch: 18, bands: [9.4, 18.6], bandW: 0.6 };
  function buildQuayWalk(city) {
    if (!city || !city.plan || !city.shore || city._quayWalk || !city.root) return;
    const S = city.shore;
    const L = CBZ.streetKit && CBZ.streetKit.look ? CBZ.streetKit.look() : null;
    if (!L || !L.footMat || !L.kerbMat) return;
    const minX = city.minX, maxX = city.maxX, minZ = city.minZ, maxZ = city.maxZ;
    // out to the seawall's inner face (the wall is 1.4 m thick on its line)
    const OUT = Math.min(minX - S.EW, S.EE - maxX, minZ - S.ES, S.EN - maxZ) - 0.7;
    if (!(OUT > 6)) return;
    const Y = city.street && city.street.yWalk != null ? city.street.yWalk : 0.18;

    // ---- where roads come through: cut intervals per side, along its axis
    const cuts = { "x-": [], "x+": [], "z-": [], "z+": [] };
    for (const g of (S.gates || [])) if (cuts[g.side]) cuts[g.side].push([g.a0, g.a1]);
    if (S.beach && isFinite(S.beach.x0)) cuts["z-"].push([S.beach.x0, S.beach.x1]);
    // any other road record that runs across the band (a causeway, a ramp)
    const bandOf = {
      "x-": { x0: minX - OUT + 0.5, x1: minX - 1.5, z0: minZ - OUT, z1: maxZ + OUT },
      "x+": { x0: maxX + 1.5, x1: maxX + OUT - 0.5, z0: minZ - OUT, z1: maxZ + OUT },
      "z-": { x0: minX - OUT, x1: maxX + OUT, z0: minZ - OUT + 0.5, z1: minZ - 1.5 },
      "z+": { x0: minX - OUT, x1: maxX + OUT, z0: maxZ + 1.5, z1: maxZ + OUT - 0.5 },
    };
    for (const r of (city.roads || [])) {
      if (!r || !(r.len > 0) || r.grid) continue;
      const hw = (r.w || 12) / 2 + 0.6;
      const rx0 = r.vertical ? r.x - hw : r.x - r.len / 2, rx1 = r.vertical ? r.x + hw : r.x + r.len / 2;
      const rz0 = r.vertical ? r.z - r.len / 2 : r.z - hw, rz1 = r.vertical ? r.z + r.len / 2 : r.z + hw;
      for (const side in bandOf) {
        const B = bandOf[side];
        if (rx1 <= B.x0 || rx0 >= B.x1 || rz1 <= B.z0 || rz0 >= B.z1) continue;
        if (side[0] === "x") cuts[side].push([Math.max(B.z0, rz0), Math.min(B.z1, rz1)]);
        else cuts[side].push([Math.max(B.x0, rx0), Math.min(B.x1, rx1)]);
      }
    }
    // what is left of [a0, a1] once the cuts are taken out
    function pieces(a0, a1, cs) {
      const m = cs.filter(function (c) { return c[1] > a0 && c[0] < a1; }).sort(function (a, b) { return a[0] - b[0]; });
      const out = []; let t = a0;
      for (const c of m) { if (c[0] - t > 1.0) out.push([t, c[0]]); t = Math.max(t, c[1]); }
      if (a1 - t > 1.0) out.push([t, a1]);
      return out;
    }

    // ---- the geometry: paving (footway material), granite (kerb material)
    function Buf() { this.p = []; this.u = []; this.c = []; this.n = []; this.i = []; }
    Buf.prototype.quad = function (P, U, n, tone) {          // 4 corners, CCW seen from n
      const b = this.p.length / 3;
      for (let k = 0; k < 4; k++) { this.p.push(P[k][0], P[k][1], P[k][2]); this.u.push(U[k][0], U[k][1]); this.c.push(tone, tone, tone); this.n.push(n[0], n[1], n[2]); }
      // wind so the face looks along n
      const ax = P[1][0] - P[0][0], ay = P[1][1] - P[0][1], az = P[1][2] - P[0][2];
      const bx = P[2][0] - P[0][0], by = P[2][1] - P[0][1], bz = P[2][2] - P[0][2];
      const d = (ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2];
      if (d >= 0) this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); else this.i.push(b, b + 2, b + 1, b, b + 3, b + 2);
    };
    Buf.prototype.mesh = function (mat, name) {
      if (!this.i.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2));
      g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
      g.setIndex(this.i);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.name = name; m.receiveShadow = true; m.castShadow = false;
      m.matrixAutoUpdate = false; m.updateMatrix();
      m.userData.terrain = true;
      return m;
    };
    const pave = new Buf(), stone = new Buf();
    // a flat run: `along` a0..a1 on the side's axis, d0..d1 out from the grid edge
    function W(side, a, d) {            // world (x, z) of (along, out)
      if (side === "x-") return [minX - d, a];
      if (side === "x+") return [maxX + d, a];
      if (side === "z-") return [a, minZ - d];
      return [a, maxZ + d];
    }
    function flat(buf, side, a0, a1, d0, d1, y, uv) {
      const p = [W(side, a0, d0), W(side, a1, d0), W(side, a1, d1), W(side, a0, d1)];
      buf.quad(p.map(function (q) { return [q[0], y, q[1]]; }), uv, [0, 1, 0], 1);
    }
    // a vertical face at out-distance d (or along-position a), facing `n`
    function faceAt(buf, side, a0, a1, d0, d1, y0, y1, n, tone) {
      const A = W(side, a0, d0), B = W(side, a1, d1);
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const vF = 0.5 - Math.min(0.5, (y1 - y0) / 0.32);
      buf.quad([[A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]]],
        [[0, vF], [len / 4, vF], [len / 4, 0.5], [0, 0.5]], n, tone == null ? 0.86 : tone);
    }
    const NRM = { "x-": [1, 0, 0], "x+": [-1, 0, 0], "z-": [0, 0, 1], "z+": [0, 0, -1] };   // toward the town
    const OUTN = { "x-": [-1, 0], "x+": [1, 0], "z-": [0, -1], "z+": [0, 1] };             // toward the water
    const rects = [];                    // the walk's footprint, for the floor below
    const trees = city.planTrees || (city.planTrees = []);
    const benches = city.planBenches || (city.planBenches = []);
    let walked = 0;
    function lay(side, a0, a1, withKerb, isCorner) {
      const n = NRM[side];
      const dk = withKerb ? QW.kerb : 0;
      // the granite kerb on the road edge (top band + the face to the road)
      if (withKerb) {
        flat(stone, side, a0, a1, 0, QW.kerb, Y, [[a0 / 4, 0.53], [a1 / 4, 0.53], [a1 / 4, 0.98], [a0 / 4, 0.98]]);
        faceAt(stone, side, a0, a1, 0, 0, 0, Y, n);
      }
      // the paving, between the granite bands
      const edges = [dk].concat(QW.bands.reduce(function (a, b) { a.push(b, b + QW.bandW); return a; }, []), [OUT]);
      for (let k = 0; k + 1 < edges.length; k++) {
        const d0 = edges[k], d1 = edges[k + 1], band = (k % 2) === 1;
        if (band) flat(stone, side, a0, a1, d0, d1, Y, [[a0 / 4, 0.55], [a1 / 4, 0.55], [a1 / 4, 0.95], [a0 / 4, 0.95]]);
        else flat(pave, side, a0, a1, d0, d1, Y, [[a0 / 6, d0 / 1.6], [a1 / 6, d0 / 1.6], [a1 / 6, d1 / 1.6], [a0 / 6, d1 / 1.6]]);
      }
      // the cut ends: a kerb face down to the road through the gap
      if (!isCorner) {
        const dir = side[0] === "x" ? [0, 0, 1] : [1, 0, 0];
        faceAt(stone, side, a0, a0, 0, OUT, 0, Y, [-dir[0], 0, -dir[2]]);
        faceAt(stone, side, a1, a1, 0, OUT, 0, Y, dir);
      }
      const p0 = W(side, a0, 0), p1 = W(side, a1, OUT);
      rects.push({ x0: Math.min(p0[0], p1[0]), x1: Math.max(p0[0], p1[0]), z0: Math.min(p0[1], p1[1]), z1: Math.max(p0[1], p1[1]) });
      walked += a1 - a0;
      if (isCorner) return;
      // trees down the walk, benches by the parapet between them
      const o = OUTN[side];
      const nt = Math.floor((a1 - a0 - 4) / QW.treePitch);
      for (const row of QW.treeRows) for (let k = 0; k <= nt; k++) {
        const f = (k + row[1]) / Math.max(1, nt);
        if (f > 1) continue;
        const a = a0 + 2 + (a1 - a0 - 4) * (nt ? f : 0.5);
        const q = W(side, a, row[0]);
        trees.push({ x: q[0], z: q[1], y: Y, free: true });
      }
      const nb = Math.floor((a1 - a0 - 6) / QW.benchPitch);
      for (let k = 0; k < nb; k++) {
        const a = a0 + 3 + (a1 - a0 - 6) * ((k + 0.5) / nb);
        const q = W(side, a, QW.benchD);
        benches.push({ x: q[0], z: q[1], y: Y, fx: o[0], fz: o[1] });
      }
    }
    for (const side of ["x-", "x+"]) for (const pc of pieces(minZ, maxZ, cuts[side])) lay(side, pc[0], pc[1], true, false);
    for (const side of ["z-", "z+"]) for (const pc of pieces(minX, maxX, cuts[side])) lay(side, pc[0], pc[1], true, false);
    /* THE FOUR CORNERS: the paving and the granite bands turn the corner
       (each layer is the ring at its distance from the road's corner, an L of
       two rectangles), so the bands of the two sides meet in a mitre-free L
       instead of one running through the other. */
    const layers = [[0, QW.bands[0], false], [QW.bands[0], QW.bands[0] + QW.bandW, true],
      [QW.bands[0] + QW.bandW, QW.bands[1], false], [QW.bands[1], QW.bands[1] + QW.bandW, true], [QW.bands[1] + QW.bandW, OUT, false]];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const px = sx < 0 ? minX : maxX, pz = sz < 0 ? minZ : maxZ;
      // (dx, dz) out from the corner -> world rect
      const R = function (dx0, dx1, dz0, dz1) {
        if (!(dx1 - dx0 > 1e-3 && dz1 - dz0 > 1e-3)) return null;
        const xa = px + sx * dx0, xb = px + sx * dx1, za = pz + sz * dz0, zb = pz + sz * dz1;
        return { x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: Math.min(za, zb), z1: Math.max(za, zb) };
      };
      for (const L2 of layers) {
        for (const r of [R(L2[0], L2[1], 0, L2[1]), R(0, L2[0], L2[0], L2[1])]) {
          if (!r) continue;
          const P4 = [[r.x0, Y, r.z0], [r.x1, Y, r.z0], [r.x1, Y, r.z1], [r.x0, Y, r.z1]];
          // (granite: the kerb atlas's top band, v 0.55..0.95 across the band)
          if (L2[2]) stone.quad(P4, P4.map(function (q, k) { return [(q[0] + q[2]) / 4, k < 2 ? 0.55 : 0.95]; }), [0, 1, 0], 1);
          else pave.quad(P4, P4.map(function (q) { return [q[0] / 6, q[2] / 1.6]; }), [0, 1, 0], 1);
        }
      }
      const r = R(0, OUT, 0, OUT);
      rects.push(r);
    }
    const pm = pave.mesh(L.footMat, "quay-walk-paving");
    const sm = stone.mesh(L.kerbMat, "quay-walk-granite");
    if (pm) city.root.add(pm);
    if (sm) city.root.add(sm);
    // the floor: the walk is at footway height wherever it is laid
    if (CBZ.registerCityGroundHeight && rects.length) {
      const R = rects;
      const bx0 = minX - OUT - 1, bx1 = maxX + OUT + 1, bz0 = minZ - OUT - 1, bz1 = maxZ + OUT + 1;
      CBZ.registerCityGroundHeight(function (x, z) {
        if (x < bx0 || x > bx1 || z < bz0 || z > bz1) return 0;
        if (x > minX && x < maxX && z > minZ && z < maxZ) return 0;          // the town itself: the street kit's
        for (let k = 0; k < R.length; k++) { const r = R[k]; if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return Y; }
        return 0;
      }, { id: "downtown-quay-walk" });
    }
    city._quayWalk = { metres: Math.round(walked), pieces: rects.length, trees: trees.filter(function (t) { return t.free; }).length, benches: benches.length };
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
