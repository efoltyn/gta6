/* ============================================================
   world/prisonlook.js — THE CELL HOUSE IS LIT BY ITS LAMPS, AND IT IS
   MADE OF SOMETHING.

   WHAT WAS WRONG (2026-09-27, owner: "shitty images, some shitty scenes,
   make it more realistic"). Every surface in the prison was one flat
   colour per box, and the inside of the cell house was lit by exactly the
   same sky as the yard: hemisphere + sun, uniform from wall to wall. The
   cage lamps hanging off the trusses were emissive boxes that lit nothing.
   So the hall read as a white hangar at noon and a cell read the same as
   the corridor outside it — no pools, no dark corners, no ceiling gloom.

   WHAT THIS FILE DOES, in one shader patch applied to the prison's own
   materials (no new meshes, no new draw calls, no new shader lights, so
   the light-count pin in core/lightpin.js never moves):

     1. SURFACE. World-space, analytic (no texture, no UVs, so it works on
        every addBox and on core/batch.js's merged output alike):
          · a low-frequency mottle on everything (paint and concrete are
            never one colour),
          · scuffing / grime in the bottom 40 cm of every wall,
          · 400 x 200 mm running-bond concrete block on the big grey
            slabs (walls, partitions) with a fading mortar joint, and the
            institutional two-tone: a darker painted dado to 1.15 m with a
            thin stripe at its top, inside the cell house.
     2. LIGHT, INSIDE THE WING ONLY (x[-16,16] z[-44,-8]):
          · the sky's share (hemisphere + sun + bounce) is cut to what the
            barred windows admit,
          · the eleven hall pendants and the six night fittings are real
            per-pixel point sources (a loop over a uniform array),
          · every cell has its own ceiling fitting, and a cell is NOT lit by
            the hall pendants (its roof slab is in the way) — decided by a
            0.25 m top-down mask of the wing built from the cell records,
            which also darkens the floor under the gallery decks.
        The levels follow the wing's own circuit: CBZ.ceilingLamp's
        emissive (the breaker sabotage and the lights-out schedule both
        write it) turns the pendants and the cell fittings off, and the
        night fittings come up — lights-out is now actually dark.

     3. DAYLIGHT FROM ABOVE. Eight glazed roof lights sit between the trusses
        (world/cellblock.js hangs the glass and its bars). The sun comes
        through them for real: every point of the hall looks back along the
        sun, and if that line leaves through a pane, past the glazing bars and
        the gallery decks, it is in the sun. So the patches lie on the floor
        in the morning, climb the west row by evening and are gone at night
        (the moon draws its own faint ones).
     4. WHERE MEN WALK. One wear map over the wing, the yard and the
        recreation yard, worked out from the doors and the furniture. In the
        hall the walked line is burnished and shines, and dirt sits where
        nobody goes; outside, the turf is worn through to dirt round the lap
        path, on the short cuts and in front of everything a man queues at,
        and grass stands long only where no feet and no mower reach.

   The patch is a chained onBeforeCompile with its own program cache key,
   so core/gfx.js's promoted-material shader keeps working underneath it.
   A 1 Hz sweep of the prison root picks up materials born later (actors,
   doors) and re-wraps any material a tier change re-installed.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const WING = { x0: -16, x1: 16, z0: -44, z1: -8 };
  const MASK_RES = 0.25;
  const MW = Math.round((WING.x1 - WING.x0) / MASK_RES);   // 128
  const MH = Math.round((WING.z1 - WING.z0) / MASK_RES);   // 144
  const FY = 3.9, CH = 3.6;
  const MAX_LAMPS = 18;

  // ---- shared uniforms: every patched program points at these objects ----
  const U = {
    prOn: { value: 0 },
    prLamp: { value: [] },          // vec4: xyz, intensity
    prLampCol: { value: [] },       // vec3
    prLampN: { value: 0 },
    prCellLamp: { value: 1 },
    prIndoorAmb: { value: 0.42 },
    prIndoorSun: { value: 0.16 },
    prMask: { value: null },
    prFall: { value: 0.10 },
    prCone: { value: 1.5 },
    prMaskS: { value: null },                         // the same mask, smoothed: the shade under a deck has no steps
    prWear: { value: null },
    prWearR: { value: new THREE.Vector4(0, 0, 1, 1) },   // x0, z0, 1/width, 1/depth
    prSunDir: { value: new THREE.Vector3(0, -1, 0) }, // towards the sun (or the moon)
    prSunCol: { value: new THREE.Color(0, 0, 0) },    // what of it the roof lights let in
    prSkyCol: { value: new THREE.Color(0, 0, 0) },    // the sky in the panes
    prStrip: { value: 0 },                            // the tube fittings down the spine, as the floor sees them
  };
  for (let i = 0; i < MAX_LAMPS; i++) {
    U.prLamp.value.push(new THREE.Vector4(0, -100, 0, 0));
    U.prLampCol.value.push(new THREE.Color(0, 0, 0));
  }

  /* ---- the mask. R = hall-pendant visibility at ground level, G = inside
     a cell, B/A = offset to that cell's centre (+-3 m packed into 0..1). */
  function buildMask() {
    const cb = CBZ.cellblock;
    const cells = (cb && cb.cells) || [];
    const data = new Uint8Array(MW * MH * 4);
    for (let i = 0; i < MW * MH; i++) { data[i * 4] = 255; data[i * 4 + 1] = 0; data[i * 4 + 2] = 128; data[i * 4 + 3] = 128; }
    const stamp = (x0, z0, x1, z1, fn) => {
      const i0 = Math.max(0, Math.floor((x0 - WING.x0) / MASK_RES)), i1 = Math.min(MW - 1, Math.ceil((x1 - WING.x0) / MASK_RES) - 1);
      const j0 = Math.max(0, Math.floor((z0 - WING.z0) / MASK_RES)), j1 = Math.min(MH - 1, Math.ceil((z1 - WING.z0) / MASK_RES) - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn((j * MW + i) * 4, WING.x0 + (i + 0.5) * MASK_RES, WING.z0 + (j + 0.5) * MASK_RES);
    };
    // the gallery decks: 1.35 m out from every upper cell front shade the
    // floor under them from the pendants (not fully: light comes in sideways)
    for (const c of cells) {
      if (!c.tier) continue;
      const gx0 = c.dx === 1 ? c.x + c.hx : c.dx === -1 ? c.x - c.hx - 1.35 : c.x - c.hx;
      const gx1 = c.dx === 1 ? c.x + c.hx + 1.35 : c.dx === -1 ? c.x - c.hx : c.x + c.hx;
      const gz0 = c.dz === 1 ? c.z + c.hz : c.z - c.hz;
      const gz1 = c.dz === 1 ? c.z + c.hz + 1.35 : c.z + c.hz;
      stamp(gx0, gz0, gx1, gz1, (p) => { data[p] = Math.min(data[p], 110); });
    }
    for (const c of cells) {
      stamp(c.x - c.hx, c.z - c.hz, c.x + c.hx, c.z + c.hz, (p, x, z) => {
        data[p] = 0; data[p + 1] = 255;
        data[p + 2] = Math.max(0, Math.min(255, Math.round(((c.x - x) / 6 + 0.5) * 255)));
        data[p + 3] = Math.max(0, Math.min(255, Math.round(((c.z - z) / 6 + 0.5) * 255)));
      });
    }
    const tex = new THREE.DataTexture(data, MW, MH, THREE.RGBAFormat);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    U.prMask.value = tex;
    const soft = new THREE.DataTexture(data, MW, MH, THREE.RGBAFormat);
    soft.magFilter = THREE.LinearFilter; soft.minFilter = THREE.LinearFilter;
    soft.generateMipmaps = false; soft.needsUpdate = true;
    U.prMaskS.value = soft;
    return cells.length;
  }

  /* ---- WHERE MEN WALK ----------------------------------------------------
     Half-metre texels over x[-112,44] z[-102,54]. R = how walked, G = how
     sheltered from feet and mower (the strip along a wall's foot). Each line
     is [x0, z0, x1, z1, width, how much]. The hall's lines come from the cell
     doors themselves, the yard's from what stands in it (world/yard.js,
     world/yardfurniture.js, world/prisongrounds.js). */
  const WR = { x0: -112, z0: -102, x1: 44, z1: 54, res: 0.5 };
  const WW = Math.round((WR.x1 - WR.x0) / WR.res), WD = Math.round((WR.z1 - WR.z0) / WR.res);
  const TROD = [
    // the hall: the two rows, the officer's cross aisle, the way out
    [-9.4, -36.2, -9.4, -9.6, 1.5, 0.85], [9.4, -36.2, 9.4, -9.6, 1.5, 0.85], [-9.4, -36.2, 9.4, -36.2, 1.5, 0.8],
    [0, -39.5, 0, -8, 1.9, 1], [-9.4, -11, 9.4, -11, 1.2, 0.6],
    // the lap: every yard has one, just inside the walls
    [-14.3, -4.5, 13.9, -4.5, 1.3, 1], [13.9, -4.5, 16.9, -1.5, 1.3, 1], [16.9, -1.5, 16.9, 45.5, 1.3, 1], [16.9, 45.5, 13.9, 48.5, 1.3, 1],
    [13.9, 48.5, -14.3, 48.5, 1.3, 1], [-14.3, 48.5, -17.3, 45.5, 1.3, 1], [-17.3, 45.5, -17.3, -1.5, 1.3, 1], [-17.3, -1.5, -14.3, -4.5, 1.3, 1],
    // the short cuts: mess, armory, lounge, phones, weights, handball, pavilion, tables
    [-1.4, -7, -17.4, 13.2, 1.1, 0.95], [-1.4, 14, -18.8, 14, 1.8, 1], [1.4, -7, 18.6, 1, 1.0, 0.75], [1.4, 37, 18.8, 37, 1.6, 0.95],
    [1.4, 16, 9.5, 18.6, 1.2, 0.9], [9.6, 19, 12.6, 19, 1.6, 1], [11, 19.5, 11, 23, 1.0, 0.8],
    [1.4, 27, 5.6, 28.2, 1.2, 0.9], [5.2, 25.4, 5.2, 31, 1.0, 0.85], [5.2, 31, 11, 31, 1.0, 0.8],
    [-9, 29.2, -9, 31.6, 5.5, 0.9], [-1.4, 27, -5, 29.4, 1.1, 0.85], [-9, 31.5, -12, 33, 1.4, 0.7], [-16, 39.6, -8, 39.6, 1.1, 0.8],
    [-1.4, 40, -8, 38.4, 1.1, 0.8], [-1.4, 8.4, -6.5, 8.4, 1.0, 0.7], [-1.4, 13.7, -6.5, 13.7, 1.0, 0.7],
    [-1.7, -8, -1.7, 52, 0.7, 0.75], [1.7, -8, 1.7, 52, 0.7, 0.75], [-3, 50.8, 3, 50.8, 1.6, 0.9],
    // the recreation yard: in at the gate, round the courts, to the stands
    [-48, -12, -48, -30, 1.6, 1], [-48, -15, -68, -13.8, 1.3, 0.9], [-68, -13.8, -80, -20.4, 1.3, 0.85], [-80, -20.4, -70, -25, 1.0, 0.7],
    [-48, -30, -48.4, -98, 1.0, 0.75], [-68.4, -18, -68.4, -98, 1.2, 0.9], [-68, -65, -49, -65, 1.4, 0.95], [-68, -31.2, -49, -31.2, 1.0, 0.8],
    [-105.2, -78, -105.2, -38, 1.0, 0.95], [-105.2, -38, -80, -24, 1.0, 0.8], [-101, -88.8, -79, -88.8, 1.4, 0.95], [-79, -88.8, -68, -78, 1.0, 0.8],
    [-110, -98.4, -48.4, -98.4, 0.8, 0.55], [-110, -98.4, -110, -14, 0.8, 0.6], [-110, -14, -80, -14, 0.8, 0.5],
    [-77, -34, -98, -82, 0.9, 0.55], [-98, -36, -78, -80, 0.9, 0.5], [-88, -61, -88, -55, 4.5, 0.5],
  ];
  let wearData = null;
  function buildWear() {
    const R = new Float32Array(WW * WD), G = new Float32Array(WW * WD);
    const line = function (x0, z0, x1, z1, w, k) {
      const pad = w / 2 + 1.0, dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1e-6;
      const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - pad - WR.x0) / WR.res)), i1 = Math.min(WW - 1, Math.ceil((Math.max(x0, x1) + pad - WR.x0) / WR.res));
      const j0 = Math.max(0, Math.floor((Math.min(z0, z1) - pad - WR.z0) / WR.res)), j1 = Math.min(WD - 1, Math.ceil((Math.max(z0, z1) + pad - WR.z0) / WR.res));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = WR.x0 + (i + 0.5) * WR.res, z = WR.z0 + (j + 0.5) * WR.res;
        let t = ((x - x0) * dx + (z - z0) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(x - x0 - dx * t, z - z0 - dz * t);
        let v = 1 - (d - w * 0.5) / 0.9; v = v < 0 ? 0 : v > 1 ? 1 : v; v = v * v * (3 - 2 * v) * k;
        const p = j * WW + i; R[p] = R[p] + v - R[p] * v;
      }
    };
    for (let i = 0; i < TROD.length; i++) { const t = TROD[i]; line(t[0], t[1], t[2], t[3], t[4], t[5]); }
    const cells = (CBZ.cellblock && CBZ.cellblock.cells) || [];
    for (const c of cells) {
      if (c.tier) continue;
      const fx = c.x + (c.dx || 0) * c.hx, fz = c.z + (c.dz || 0) * c.hz;
      line(fx, fz, fx + (c.dx || 0) * 1.5, fz + (c.dz || 0) * 1.5, 1.1, 0.8);
      line(c.x, c.z, fx, fz, 0.7, 0.75);                             // bunk to bars
    }
    // the foot of every building, and of the yard's own walls
    const foot = function (x0, z0, x1, z1) {
      for (const e of [[x0, z0, x1, z0], [x0, z1, x1, z1], [x0, z0, x0, z1], [x1, z0, x1, z1]]) {
        const i0 = Math.max(0, Math.floor((e[0] - 0.9 - WR.x0) / WR.res)), i1 = Math.min(WW - 1, Math.ceil((e[2] + 0.9 - WR.x0) / WR.res));
        const j0 = Math.max(0, Math.floor((e[1] - 0.9 - WR.z0) / WR.res)), j1 = Math.min(WD - 1, Math.ceil((e[3] + 0.9 - WR.z0) / WR.res));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = WR.x0 + (i + 0.5) * WR.res, z = WR.z0 + (j + 0.5) * WR.res;
          const d = Math.hypot(Math.max(e[0] - x, 0, x - e[2]), Math.max(e[1] - z, 0, z - e[3]));
          G[j * WW + i] = Math.max(G[j * WW + i], 1 - Math.min(1, d / 0.9));
        }
      }
    };
    for (const r of (CBZ.prisonRoofs || [])) if (r.x1 > WR.x0 && r.x0 < WR.x1 && r.z1 > WR.z0 && r.z0 < WR.z1) foot(r.x0, r.z0, r.x1, r.z1);
    foot(-29.6, -7.6, 29.6, 51.6); foot(-111.6, -99.6, -46.4, -12.4);
    const data = new Uint8Array(WW * WD * 4);
    for (let i = 0; i < WW * WD; i++) { data[i * 4] = Math.round(Math.min(1, R[i]) * 255); data[i * 4 + 1] = Math.round(G[i] * 255); data[i * 4 + 3] = 255; }
    const tex = new THREE.DataTexture(data, WW, WD, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    U.prWear.value = tex;
    U.prWearR.value.set(WR.x0, WR.z0, 1 / (WR.x1 - WR.x0), 1 / (WR.z1 - WR.z0));
    wearData = data;
  }
  function wearAt(x, z, ch) {
    if (!wearData) return 0;
    const i = Math.floor((x - WR.x0) / WR.res), j = Math.floor((z - WR.z0) / WR.res);
    return i < 0 || j < 0 || i >= WW || j >= WD ? 0 : wearData[(j * WW + i) * 4 + (ch || 0)] / 255;
  }

  /* ---- GRASS THAT STANDS --------------------------------------------------
     One instanced mesh. A tuft is seven bent blades; there are many along the
     foot of the walls and thinly over what nobody walks on, none on a worn
     path, a slab or under a roof. Nothing collides with it and it takes the
     yard's own light. */
  let grassMesh = null;
  function hash3(x, z, s) { const v = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }
  function buildGrass() {
    const root = CBZ.prisonRoot;
    if (!root || grassMesh) return;
    const mob = !!CBZ.isMobileDevice, BLADES = 7;
    const pos = [], col = [], nrm = [];
    for (let b = 0; b < BLADES; b++) {
      const a = b * 2.399 + 0.3, r = 0.015 + 0.035 * hash3(b, 1, 5), h = 0.6 + 0.4 * hash3(b, 2, 5), lean = 0.18 + 0.32 * hash3(b, 3, 5);
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r, tx = -Math.sin(a) * 0.011, tz = Math.cos(a) * 0.011;
      const mx = cx + Math.cos(a) * lean * 0.35, mz = cz + Math.sin(a) * lean * 0.35, ex = cx + Math.cos(a) * lean, ez = cz + Math.sin(a) * lean;
      const P = [[cx - tx, 0, cz - tz], [cx + tx, 0, cz + tz], [mx - tx * 0.8, h * 0.6, mz - tz * 0.8], [mx + tx * 0.8, h * 0.6, mz + tz * 0.8], [ex, h, ez]];
      for (const k of [0, 1, 2, 2, 1, 3, 2, 3, 4]) {
        pos.push(P[k][0], P[k][1], P[k][2]); nrm.push(0, 1, 0);
        const t = P[k][1]; col.push(0.42 + 0.5 * t, 0.42 + 0.58 * t, 0.40 + 0.42 * t);          // dark at the root, straw at the tip
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const spots = [], roofs = CBZ.prisonRoofs || [];
    const slabs = [[-2.2, -8, 2.2, 52], [-15.8, 33, -8.2, 39.1], [-7, 8.6, -1.2, 13.4], [5.6, 26, 10.4, 30], [8.6, 16.4, 13.4, 19.2], [-14.6, 21.6, -3.4, 28.8],
      [-67.2, -97.8, -49.8, -32.2], [-66.4, -30.4, -50.6, -15.6], [-100.4, -97.8, -79.6, -89.4]];
    const inside = function (x, z) {
      for (const r of roofs) if (x > r.x0 - 0.12 && x < r.x1 + 0.12 && z > r.z0 - 0.12 && z < r.z1 + 0.12) return true;
      for (const r of slabs) if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) return true;
      // the running track (world/prisongrounds.js: a stadium ring round (-88,-58))
      const dz = Math.max(Math.abs(z + 58) - 18, 0), d = Math.hypot(x + 88, dz);
      return d > 12.4 && d < 17.8;
    };
    const STEP = mob ? 0.95 : 0.62;
    for (const A of [[-29.4, -7.4, 29.4, 51.4], [-111.4, -99.4, -46.6, -12.6]]) {
      for (let z = A[1]; z < A[3]; z += STEP) for (let x = A[0]; x < A[2]; x += STEP) {
        const px = x + (hash3(x, z, 1) - 0.5) * STEP * 1.6, pz = z + (hash3(x, z, 2) - 0.5) * STEP * 1.6;
        const wear = wearAt(px, pz, 0), edge = wearAt(px, pz, 1);
        if (wear > 0.28 || inside(px, pz)) continue;
        // clumps, not a sprinkle: a slow noise says where the turf is doing well
        const clump = hash3(Math.floor(px / 2.7), Math.floor(pz / 2.7), 7);
        if (hash3(x, z, 3) > (edge > 0.25 ? 0.85 : clump > 0.62 ? 0.30 : 0.045)) continue;
        // against a wall it stands in a strip, two or three tufts to the pace
        for (let n = edge > 0.25 ? (mob ? 2 : 4) : 1, k = 0; k < n; k++) {
          const qx = k ? px + (hash3(px, pz, 10 + k) - 0.5) * 0.7 : px, qz = k ? pz + (hash3(px, pz, 20 + k) - 0.5) * 0.7 : pz;
          if (k && inside(qx, qz)) continue;
          spots.push([qx, qz, edge > 0.25 ? 0.10 + 0.22 * hash3(qx, qz, 4) : 0.05 + 0.08 * hash3(qx, qz, 4), hash3(qx, qz, 5) * 6.283, hash3(qx, qz, 6)]);
        }
      }
    }
    if (!spots.length) return;
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    mat.userData.groundSkin = true;                              // (core/batch.js: never folded into the shell)
    const im = new THREE.InstancedMesh(geo, mat, spots.length);
    im.name = "yard-grass-tufts"; im.userData.dynamic = true; im.castShadow = false; im.receiveShadow = true;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(), V = new THREE.Vector3(), C = new THREE.Color();
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      Q.setFromAxisAngle(Y, s[3]); S.set(0.8 + s[2] * 2.2, s[2], 0.8 + s[2] * 2.2); V.set(s[0], 0.0, s[1]);
      M.compose(V, Q, S); im.setMatrixAt(i, M);
      C.setRGB(0.44 + 0.22 * s[4], 0.49 + 0.08 * s[4], 0.25 + 0.06 * s[4]); im.setColorAt(i, C);
    }
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere && im.computeBoundingSphere();
    root.add(im); grassMesh = im;
  }

  /* ---- GLSL ---------------------------------------------------------- */
  const VERT_PARS = "varying vec3 prWPos;\nvarying vec3 prWNrm;\n";
  const VERT_MAIN =
    "{\n" +
    "  vec4 prW = vec4( transformed, 1.0 );\n" +
    "  #ifdef USE_INSTANCING\n  prW = instanceMatrix * prW;\n  #endif\n" +
    "  prWPos = ( modelMatrix * prW ).xyz;\n" +
    // transformedNormal is view space; n * V is V^T n, i.e. back to world
    "  prWNrm = normalize( ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz );\n" +
    "}\n";
  const FRAG_PARS =
    "varying vec3 prWPos;\nvarying vec3 prWNrm;\n" +
    "uniform float prOn;\nuniform vec4 prLamp[" + MAX_LAMPS + "];\nuniform vec3 prLampCol[" + MAX_LAMPS + "];\n" +
    "uniform int prLampN;\nuniform float prCellLamp;\nuniform float prIndoorAmb;\nuniform float prIndoorSun;\n" +
    "uniform sampler2D prMask;\nuniform sampler2D prMaskS;\nuniform float prFall;\nuniform float prCone;\n" +
    "uniform sampler2D prWear;\nuniform vec4 prWearR;\nuniform vec3 prSunDir;\nuniform vec3 prSunCol;\nuniform vec3 prSkyCol;\nuniform float prStrip;\n" +
    "float prHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }\n" +
    "float prNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );\n" +
    "  return mix( mix( prHash( i ), prHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( prHash( i + vec2( 0.0, 1.0 ) ), prHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }\n" +
    "float prInWing( vec3 p ) { return step( -15.6, p.x ) * step( p.x, 15.6 ) * step( -43.6, p.z ) * step( p.z, -8.4 ) * step( p.y, 9.6 ); }\n" +
    "vec2 prMaskUv( vec2 p ) { return vec2( ( p.x + 16.0 ) / 32.0, ( p.y + 44.0 ) / 36.0 ); }\n" +
    // the roof lights (world/cellblock.js ROOF_LIGHTS): |x| 1.3..4.7, four bays
    // of 7.5 m, each 4.6 m long and barred every 0.85 / 1.15 m. s = how soft.
    "float prRoofLight( vec2 q, float s ) {\n" +
    "  float u = abs( q.x ) - 3.0; float i = clamp( floor( ( q.y + 37.5 ) / 7.5 ), 0.0, 3.0 ); float v = q.y + 33.75 - 7.5 * i;\n" +
    "  float a = ( 1.0 - smoothstep( 1.7 - s, 1.7 + s, abs( u ) ) ) * ( 1.0 - smoothstep( 2.3 - s, 2.3 + s, abs( v ) ) );\n" +
    "  if ( a <= 0.0 ) return 0.0;\n" +
    "  float bu = abs( fract( u / 0.85 + 0.5 ) - 0.5 ) * 0.85; float bv = abs( fract( v / 1.15 + 0.5 ) - 0.5 ) * 1.15;\n" +
    "  return a * smoothstep( 0.022, 0.03 + s, bu ) * smoothstep( 0.022, 0.03 + s, bv );\n}\n";

  // PR_KIND: 0 plain, 1 masonry slab, 2 floor, 3 actor (lighting only),
  //          4 masonry that carries its own map (weather only), 5 turf
  const FRAG_SURFACE =
    "#if PR_KIND != 3\n" +
    "if ( prOn > 0.5 ) {\n" +
    "  vec3 prN = normalize( prWNrm ); vec3 prA = abs( prN );\n" +
    "  float prUp = step( prA.x, prA.y ) * step( prA.z, prA.y );\n" +
    "  vec2 prUV = prUp > 0.5 ? prWPos.xz : ( prA.x > prA.z ? prWPos.zy : prWPos.xy );\n" +
    "  float prDist = length( prWPos - cameraPosition );\n" +
    "  float prM = prNoise( prUV * 0.55 ) * 0.6 + prNoise( prUV * 2.3 + 7.0 ) * 0.4;\n" +
    "  float prShade = 1.0 + ( prM - 0.5 ) * 0.16;\n" +
    // the second tier's floor line exists only in the wing; elsewhere a wall at
    // 3.9 m would get a band of foot grime painted across it mid-height
    "  float prYy = prInWing( prWPos ) > 0.5 && prWPos.y >= " + (FY - 0.05).toFixed(2) + " && prWPos.y < 8.0 ? prWPos.y - " + FY.toFixed(2) + " : prWPos.y;\n" +
    // scuffs and grime at the foot of every wall
    "  float prFoot = ( 1.0 - prUp ) * ( 1.0 - smoothstep( 0.0, 0.42, prYy ) );\n" +
    "  prShade *= 1.0 - prFoot * ( 0.16 + 0.10 * prNoise( prUV * vec2( 6.0, 1.5 ) ) );\n" +
    "  #if PR_KIND == 1\n" +
    // (a dark steel plate merged into the same batch is not a block wall)
    "  float prMas = smoothstep( 0.35, 0.43, dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ) );\n" +
    "  if ( prUp < 0.5 && prMas > 0.0 ) {\n" +
    "    float prRow = floor( prUV.y / 0.2 );\n" +
    "    float prX = prUV.x / 0.4 + 0.5 * mod( prRow, 2.0 );\n" +
    "    vec2 prF = vec2( fract( prX ) * 0.4, fract( prUV.y / 0.2 ) * 0.2 );\n" +
    "    float prE = min( min( prF.x, 0.4 - prF.x ), min( prF.y, 0.2 - prF.y ) );\n" +
    "    float prJoint = ( 1.0 - smoothstep( 0.005, 0.013, prE ) ) * ( 1.0 - smoothstep( 7.0, 20.0, prDist ) );\n" +
    "    float prFace = smoothstep( 0.012, 0.05, prE );\n" +
    "    prShade *= mix( 1.0, ( 1.0 + ( prHash( vec2( floor( prX ), prRow ) ) - 0.5 ) * 0.07 ) * ( 1.0 - prJoint * 0.22 ) * ( 0.97 + 0.03 * prFace ), prMas );\n" +
    "    if ( prInWing( prWPos ) > 0.5 ) {\n" +
    "      float prDado = 1.0 - step( 1.15, prYy );\n" +
    "      float prStripe = step( 1.15, prYy ) * ( 1.0 - step( 1.21, prYy ) );\n" +
    "      diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.62, 0.70, 0.74 ), prDado * prMas );\n" +
    "      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.20, 0.27, 0.34 ), prStripe * 0.85 * prMas );\n" +
    // THE PAINT IS FORTY YEARS OLD. Chipped to the plaster where trolleys and
    // boots hit it, with the shadow of the coat's edge round each chip; dulled
    // in patches at hand height; and stained in runs below every ledge.
    "      float prCh = prNoise( prUV * vec2( 5.0, 7.0 ) ) * 0.62 + prNoise( prUV * 19.0 ) * 0.38 - 0.10 * smoothstep( 0.5, 1.5, prYy ) - 0.2 * smoothstep( 1.4, 2.2, prYy );\n" +
    "      float prC1 = smoothstep( 0.735, 0.76, prCh ), prC0 = smoothstep( 0.70, 0.735, prCh );\n" +
    "      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.60, 0.585, 0.54 ), prC1 * 0.6 * prMas * ( 1.0 - smoothstep( 9.0, 18.0, prDist ) ) );\n" +
    "      prShade *= 1.0 - ( prC0 - prC1 ) * 0.22 * prMas;\n" +
    "      float prHd = ( prYy - 1.15 ) / 0.42; prShade *= 1.0 - exp( - prHd * prHd ) * 0.13 * smoothstep( 0.35, 0.8, prNoise( prUV * vec2( 0.8, 1.6 ) + 5.0 ) ) * prMas;\n" +
    "      float prRn = smoothstep( 0.60, 0.92, prNoise( vec2( prUV.x * 4.3, prYy * 0.16 + floor( prUV.x * 0.7 ) ) ) ) * smoothstep( 0.8, 3.4, prYy );\n" +
    "      diffuseColor.rgb *= 1.0 - prRn * vec3( 0.13, 0.15, 0.18 ) * prMas;\n" +
    // a 10 cm epoxy cove base where the wall meets the floor: the dark line
    // every institutional floor has, and the reason a wall stops floating
    "      float prCove = 1.0 - smoothstep( 0.095, 0.105, prYy );\n" +
    "      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.16, 0.18, 0.20 ), prCove * 0.9 * prMas );\n" +
    "    }\n" +
    "  }\n" +
    "  #endif\n" +
    // OUT OF DOORS a wall is rained on: runs down the face from the coping, mud
    // splashed up its foot
    "  #if PR_KIND == 1 || PR_KIND == 4\n" +
    "  if ( prUp < 0.5 && prInWing( prWPos ) < 0.5 ) {\n" +
    "    float prRo = prNoise( vec2( prUV.x * 3.3, prWPos.y * 0.13 + 3.0 ) ) * 0.65 + prNoise( vec2( prUV.x * 11.0, prWPos.y * 0.3 ) ) * 0.35;\n" +
    "    diffuseColor.rgb *= 1.0 - smoothstep( 0.52, 0.86, prRo ) * smoothstep( 0.6, 5.0, prWPos.y ) * vec3( 0.20, 0.21, 0.23 );\n" +
    "    float prMd = 1.0 - smoothstep( 0.08, 0.62, prWPos.y + ( prNoise( prUV * vec2( 1.4, 0.6 ) ) - 0.5 ) * 0.5 );\n" +
    "    diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.68, 0.62, 0.52 ), prMd * 0.6 );\n" +
    "  }\n" +
    "  #endif\n" +
    // THE HALL FLOOR, everywhere but in a cell: burnished and a shade paler
    // where men walk, dull with old dust where they do not, heel marks along
    // the lines and the ghosts of spills.
    "  if ( prUp > 0.5 && prWPos.y < 0.03 && prInWing( prWPos ) > 0.5 ) {\n" +
    "    float prTr = texture2D( prWear, ( prWPos.xz - prWearR.xy ) * prWearR.zw ).r + ( prNoise( prUV * 0.8 + 3.0 ) - 0.5 ) * 0.42;\n" +
    "    prShade *= mix( 0.72, 1.02, smoothstep( 0.05, 0.75, prTr ) );\n" +
    "    float prNear = 1.0 - smoothstep( 5.0, 16.0, prDist );\n" +
    "    vec2 prHl = prUV * vec2( 1.7, 8.0 ) + prNoise( prUV * 0.5 ) * 7.0;\n" +
    "    prShade *= 1.0 - smoothstep( 0.80, 0.93, prNoise( prHl ) ) * smoothstep( 0.2, 0.7, prTr ) * 0.16 * prNear;\n" +
    "    float prSp = prNoise( prUV * 0.62 + 11.0 ) + ( prNoise( prUV * 4.0 ) - 0.5 ) * 0.10;\n" +
    "    prShade *= 1.0 - ( smoothstep( 0.76, 0.79, prSp ) * 0.07 + ( smoothstep( 0.745, 0.765, prSp ) - smoothstep( 0.775, 0.80, prSp ) ) * 0.08 );\n" +
    "  }\n" +
    // THE YARD. Turf worn through to dirt where feet go, thin and yellow beside
    // it, greener where nothing reaches.
    "  #if PR_KIND == 5\n" +
    "  {\n" +
    "    vec2 prP = prWPos.xz;\n" +
    "    vec2 prWp = ( vec2( prNoise( prP * 0.8 ), prNoise( prP * 0.8 + 31.7 ) ) - 0.5 ) * 0.7 + ( vec2( prNoise( prP * 3.7 + 3.0 ), prNoise( prP * 3.7 + 9.0 ) ) - 0.5 ) * 0.30;\n" +
    "    vec4 prW = texture2D( prWear, ( prP + prWp - prWearR.xy ) * prWearR.zw );\n" +
    "    float prBig = prNoise( prP * 0.09 + 4.0 ) * 0.6 + prNoise( prP * 0.31 ) * 0.4;\n" +
    "    float prT = prW.r + ( prNoise( prP * 1.6 + 2.0 ) - 0.5 ) * 0.30 + ( prNoise( prP * 7.0 ) - 0.5 ) * 0.22 + smoothstep( 0.55, 0.85, prBig ) * 0.30 - prW.g * 0.25;\n" +
    "    float prN8 = 1.0 - smoothstep( 6.0, 22.0, prDist );\n" +
    "    float prBl = prNoise( prP * vec2( 34.0, 11.0 ) ) * 0.5 + prNoise( prP * vec2( 13.0, 41.0 ) + 5.0 ) * 0.5;\n" +
    // no edge to it: the grass gives out blade by blade
    "    float prTb = prT + ( prBl - 0.5 ) * 0.9 * prN8 + ( prNoise( prP * 17.0 ) - 0.5 ) * 0.35 * prN8;\n" +
    "    float prBare = smoothstep( 0.30, 0.86, prTb ), prThin = smoothstep( 0.02, 0.55, prT );\n" +
    "    vec3 prGr = diffuseColor.rgb * mix( vec3( 0.74, 0.72, 0.70 ), vec3( 0.98, 0.84, 0.78 ), prBig );\n" +
    "    prGr *= mix( vec3( 1.0 ), vec3( 0.76, 0.88, 0.70 ), clamp( prW.g * 1.2, 0.0, 1.0 ) );\n" +
    "    prGr = mix( prGr, vec3( 0.43, 0.375, 0.235 ), prThin * 0.72 );\n" +
    "    prGr *= 1.0 + ( prBl - 0.5 ) * 0.55 * prN8;\n" +
    "    float prDn = prNoise( prP * 0.7 + 17.0 ) * 0.5 + prNoise( prP * 5.3 ) * 0.3 + prNoise( prP * 23.0 ) * 0.2 * prN8;\n" +
    "    vec3 prDi = mix( vec3( 0.27, 0.20, 0.135 ), vec3( 0.43, 0.345, 0.245 ), prDn );\n" +
    // the odd stone trodden into it
    "    vec2 prSc = floor( prP * 9.0 ), prSf = fract( prP * 9.0 ) - 0.5; float prSh = prHash( prSc );\n" +
    "    float prSt = step( 0.955, prSh ) * ( 1.0 - smoothstep( 0.16, 0.30, length( prSf + ( prSh - 0.977 ) * 8.0 ) ) ) * prN8;\n" +
    "    prDi = mix( prDi, vec3( 0.42, 0.38, 0.32 ), prSt * 0.6 );\n" +
    // packed smooth down the middle of a path, crumbled at its edge
    "    prDi *= 1.0 - ( 1.0 - smoothstep( 0.60, 0.80, prT ) ) * 0.16;\n" +
    "    diffuseColor.rgb = mix( prGr, prDi, prBare );\n" +
    "  }\n" +
    "  #endif\n" +
    "  #if PR_KIND == 2\n" +
    // a sealed floor: broad trowel clouding, darker along the walked lines
    "  prShade *= 0.94 + 0.12 * prNoise( prUV * 0.18 ) ;\n" +
    "  #endif\n" +
    // THE UNDERSIDE OF A SLAB IS PRECAST PLANK, not a flat lid. Every cell
    // roof in the wing faces down at exactly CH (3.60) or FY + CH (7.50); a
    // cell ceiling is 1.2 m hollow-core planks spanning front to back, so it
    // shows a grouted joint every 1.2 m across the span and faint formwork
    // staining. Chosen by where the face IS, not by kind: core/batch.js folds
    // the slabs into shared materials that no longer know they are slabs.
    "  float prCy = min( abs( prWPos.y - 3.60 ), abs( prWPos.y - 7.50 ) );\n" +
    "  if ( prN.y < -0.5 && prCy < 0.004 && prInWing( prWPos ) > 0.5 ) {\n" +
    "    float prAx = prWPos.z < -38.0 ? prWPos.x : prWPos.z;\n" +
    "    float prPj = abs( fract( prAx / 1.2 + 0.5 ) - 0.5 ) * 1.2;\n" +
    "    prShade *= 1.0 - ( 1.0 - smoothstep( 0.006, 0.016, prPj ) ) * 0.30 * ( 1.0 - smoothstep( 6.0, 14.0, prDist ) );\n" +
    "    prShade *= 0.9 + 0.1 * prNoise( prUV * vec2( 0.6, 4.0 ) );\n" +
    "  }\n" +
    "  diffuseColor.rgb *= prShade;\n" +
    "}\n" +
    "#endif\n";

  const FRAG_LIGHT =
    "if ( prOn > 0.5 && prInWing( prWPos ) > 0.5 ) {\n" +
    "  vec3 prN2 = normalize( prWNrm );\n" +
    "  #ifdef DOUBLE_SIDED\n  prN2 *= gl_FrontFacing ? 1.0 : -1.0;\n  #endif\n" +
    // (asked a hand's breadth out from the face: a wall that stands on the edge
    // of a cell belongs to the side it is seen from, not to whichever texel
    // the last bit of its position falls in)
    "  vec2 prMuv = prMaskUv( prWPos.xz + prN2.xz * 0.07 );\n" +
    "  vec4 prMk = texture2D( prMask, prMuv );\n" +
    "  bool prUpper = prWPos.y > " + (FY - 0.1).toFixed(2) + ";\n" +
    // the hall pendants reach the tier everywhere outside a cell, and the ground
    // floor through the mask (under a deck: partly)
    "  float prVis = prMk.g > 0.5 ? 0.0 : ( prUpper ? 1.0 : texture2D( prMaskS, prMuv ).r );\n" +
    "  reflectedLight.indirectDiffuse *= prIndoorAmb * ( prMk.g > 0.5 ? 0.8 : 1.0 );\n" +
    // (where the directional loop could not be patched: the old blanket cut)
    "  #ifndef PR_DIRCUT\n" +
    "  reflectedLight.directDiffuse *= prIndoorSun;\n  reflectedLight.directSpecular *= prIndoorSun;\n" +
    "  #endif\n" +
    "  vec3 prSum = vec3( 0.0 );\n" +
    // the sealed floor gives back what hangs over it, long and soft at a low angle
    "  bool prFlr = prWPos.y < 0.03 && prN2.y > 0.9 && prMk.g < 0.5; vec3 prRef = vec3( 0.0 ), prR = vec3( 0.0, 1.0, 0.0 );\n" +
    "  if ( prFlr ) {\n" +
    "    prR = reflect( normalize( prWPos - cameraPosition ), vec3( 0.0, 1.0, 0.0 ) );\n" +
    "    prR.xz += ( vec2( prNoise( prWPos.xz * 5.0 ), prNoise( prWPos.xz * 5.0 + 19.0 ) ) - 0.5 ) * 0.035;\n" +
    "    prR = normalize( vec3( prR.x, max( prR.y, 0.02 ), prR.z ) );\n" +
    "  }\n" +
    "  for ( int i = 0; i < " + MAX_LAMPS + "; i ++ ) {\n" +
    "    if ( i >= prLampN ) break;\n" +
    "    vec3 prD = prLamp[ i ].xyz - prWPos; float prD2 = dot( prD, prD );\n" +
    "    vec3 prDir = prD * inversesqrt( prD2 );\n" +
    "    float prNl = max( dot( prN2, prDir ), 0.0 ) * 0.8 + 0.2;\n" +
    // a pendant has a reflector: it throws DOWN, the lid over it stays dim
    "    float prThrow = 0.18 + 0.82 * pow( max( prDir.y, 0.0 ), prCone );\n" +
    "    prSum += prLampCol[ i ] * ( prLamp[ i ].w * prNl * prThrow / ( 1.0 + prD2 * prFall ) );\n" +
    "    if ( prFlr ) prRef += prLampCol[ i ] * ( prLamp[ i ].w * 1.3 * pow( max( dot( prR, prDir ), 0.0 ), 170.0 ) );\n" +
    "  }\n" +
    // the panes: a broad soft light from above, and the sun itself where the
    // line back to it leaves through the glass
    "  prSum += prSkyCol * ( ( 0.22 + 0.78 * max( prN2.y, 0.0 ) ) * exp( - max( abs( prWPos.x ) - 4.4, 0.0 ) * 0.17 ) * ( 0.62 + 0.05 * prWPos.y ) );\n" +
    "  prSum *= prVis;\n" +
    "  if ( prSunDir.y > 0.06 && prMk.g < 0.5 ) {\n" +
    "    float prSn = dot( prN2, prSunDir );\n" +
    "    float prT = ( 8.93 - prWPos.y ) / prSunDir.y;\n" +
    "    float prS = prSn > 0.0 && prT > 0.0 ? prRoofLight( prWPos.xz + prSunDir.xz * prT, 0.015 + prT * 0.005 ) : 0.0;\n" +
    "    if ( prS > 0.0 ) {\n" +
    "      float prT2 = ( ( prWPos.y < 3.6 ? 3.75 : 6.0 ) - prWPos.y ) / prSunDir.y;\n" +
    "      if ( prT2 > 0.0 ) { vec2 prU2 = prMaskUv( prWPos.xz + prSunDir.xz * prT2 );\n" +
    "        prS *= step( texture2D( prMask, prU2 ).g, 0.5 ) * ( prWPos.y < 3.6 ? smoothstep( 0.55, 0.9, texture2D( prMaskS, prU2 ).r ) : 1.0 ); }\n" +
    "      prSum += prSunCol * ( prS * prSn );\n" +
    "    }\n" +
    "  }\n" +
    "  if ( prFlr ) {\n" +
    "    float prTs = 7.88 / prR.y; vec2 prQs = prWPos.xz + prR.xz * prTs;\n" +
    "    float prWd = 0.10 + prTs * 0.028; float prZi = clamp( floor( ( prQs.y + 40.5 ) / 6.5 + 0.5 ), 0.0, 4.0 );\n" +
    "    vec2 prDs = vec2( prQs.x, max( abs( prQs.y + 40.5 - 6.5 * prZi ) - 2.0, 0.0 ) );\n" +
    "    prRef += vec3( 1.0, 0.95, 0.82 ) * ( prStrip * 2.6 * exp( - dot( prDs, prDs ) / ( prWd * prWd ) ) * ( 0.10 / prWd + 0.12 ) );\n" +
    "    float prTg = 8.93 / prR.y; prRef += prSkyCol * ( 1.5 * prRoofLight( prWPos.xz + prR.xz * prTg, 0.10 + prTg * 0.03 ) );\n" +
    "    float prOp = smoothstep( 0.5, 0.9, texture2D( prMaskS, prMaskUv( prWPos.xz + prR.xz * ( 3.75 / prR.y ) ) ).r );\n" +
    "    float prSl = smoothstep( 0.0, 0.8, texture2D( prWear, ( prWPos.xz - prWearR.xy ) * prWearR.zw ).r + ( prNoise( prWPos.xz * 0.8 + 3.0 ) - 0.5 ) * 0.5 );\n" +
    "    prSl = ( 0.35 + 0.65 * prSl ) * ( 0.75 + 0.5 * prNoise( prWPos.xz * vec2( 2.1, 2.7 ) ) );\n" +
    "    reflectedLight.directDiffuse += prRef * ( prOp * prSl * ( 0.045 + 0.55 * pow( 1.0 - prR.y, 4.0 ) ) );\n" +
    "  }\n" +
    "  if ( prMk.g > 0.5 ) {\n" +
        // the offset was baked at the TEXEL centre: measure from there, or the
    // fitting jumps a texel at a time and the ceiling shows 25 cm squares
    "    vec2 prTc = ( floor( ( prWPos.xz + prN2.xz * 0.07 + vec2( 16.0, 44.0 ) ) / " + MASK_RES.toFixed(2) + " ) + 0.5 ) * " + MASK_RES.toFixed(2) + " - vec2( 16.0, 44.0 );\n" +
    "    vec3 prC = vec3( prTc.x + ( prMk.b - 0.5 ) * 6.0, ( prUpper ? " + FY.toFixed(2) + " : 0.0 ) + " + (CH - 0.2).toFixed(2) + ", prTc.y + ( prMk.a - 0.5 ) * 6.0 );\n" +
    "    vec3 prD = prC - prWPos; float prD2 = dot( prD, prD );\n" +
    "    float prNl = max( dot( prN2, prD * inversesqrt( prD2 + 1e-4 ) ), 0.0 ) * 0.75 + 0.25;\n" +
    "    prSum += vec3( 1.0, 0.86, 0.66 ) * ( prCellLamp * 1.25 * prNl / ( 1.0 + prD2 * 0.16 ) );\n" +
    "  }\n" +
    "  reflectedLight.directDiffuse += diffuseColor.rgb * prSum;\n" +
    "}\n";

  /* THE SKY'S SHARE, NOT EVERY LAMP'S. The hall is roofed, so the key light
     (sun or moon) and the ground bounce reach it only as prIndoorSun of what
     they throw outside. That cut used to multiply ALL of directDiffuse after
     the light loop, which also took every hand torch, guard spotlight and
     flood lamp in the wing down to a seventh: in the dark the torch barely
     lit the hall. It now multiplies the directional lights only, inside
     three's own loop (the chunk inlined with one line added after each
     directional light is read). */
  const DIR_TOKEN = "getDirectionalLightInfo( directionalLight, directLight );";
  function dirCutChunk() {
    const src = THREE.ShaderChunk && THREE.ShaderChunk.lights_fragment_begin;
    if (typeof src !== "string" || src.indexOf(DIR_TOKEN) < 0) return null;
    return "float prDirK = ( prOn > 0.5 && prInWing( prWPos ) > 0.5 ) ? prIndoorSun : 1.0;\n" +
      src.split(DIR_TOKEN).join(DIR_TOKEN + "\n\t\tdirectLight.color *= prDirK;");
  }

  const KEY = "prisonlook-v3";
  function patch(mat, kind) {
    if (!mat || mat._prKind === kind && mat.onBeforeCompile === mat._prWrap) return false;
    if (!(mat.isMeshLambertMaterial || mat.isMeshStandardMaterial || mat.isMeshPhongMaterial)) return false;
    const prev = mat.onBeforeCompile && mat.onBeforeCompile !== mat._prWrap ? mat.onBeforeCompile : (mat._prPrev || null);
    const prevKey = mat._prPrevKey != null && prev === mat._prPrev ? mat._prPrevKey
      : (prev ? (mat.customProgramCacheKey && mat.customProgramCacheKey !== mat._prKeyFn ? mat.customProgramCacheKey() : prev.toString()) : "");
    const wrap = function (sh, renderer) {
      if (prev) prev.call(this, sh, renderer);
      const v = sh.vertexShader, f = sh.fragmentShader;
      if (v.indexOf("#include <common>") < 0 || v.indexOf("#include <project_vertex>") < 0 ||
          f.indexOf("#include <common>") < 0 || f.indexOf("#include <aomap_fragment>") < 0 ||
          f.indexOf("#include <color_fragment>") < 0 || v.indexOf("#include <defaultnormal_vertex>") < 0) return;
      for (const k in U) sh.uniforms[k] = U[k];
      sh.vertexShader = v.replace("#include <common>", "#include <common>\n" + VERT_PARS)
        .replace("#include <project_vertex>", "#include <project_vertex>\n" + VERT_MAIN);
      const dc = f.indexOf("#include <lights_fragment_begin>") >= 0 ? dirCutChunk() : null;
      sh.fragmentShader = f.replace("#include <common>", "#include <common>\n#define PR_KIND " + kind + "\n" +
          (dc ? "#define PR_DIRCUT 1\n" : "") + FRAG_PARS)
        .replace("#include <color_fragment>", "#include <color_fragment>\n" + FRAG_SURFACE)
        .replace("#include <lights_fragment_begin>", function () { return dc || "#include <lights_fragment_begin>"; })
        .replace("#include <aomap_fragment>", "#include <aomap_fragment>\n" + FRAG_LIGHT);
    };
    const keyFn = function () { return prevKey + "|" + KEY + "|" + kind; };
    mat._prPrev = prev; mat._prPrevKey = prevKey;
    mat._prWrap = wrap; mat._prKeyFn = keyFn; mat._prKind = kind;
    mat.onBeforeCompile = wrap;
    mat.customProgramCacheKey = keyFn;
    mat.needsUpdate = true;
    return true;
  }

  /* ---- classification ---------------------------------------------------
     A masonry slab is a big, thin, unsaturated box: a wall or a partition.
     Everything else static is "plain" (mottle + foot grime + the light). */
  const _hsl = { h: 0, s: 0, l: 0 };
  const WEATHERED = { panel: 1, block: 1, concrete: 1, brick: 1 };
  function kindOf(o, m) {
    if (m.userData && m.userData.prKind != null) return m.userData.prKind;      // (the yard's turf: world/ground.js, prisonkit.js)
    if (o.userData && o.userData.prKind != null) return o.userData.prKind;
    if (o.name === "batch-wall") return 1;
    if (m.userData && WEATHERED[m.userData.prisonKit]) return 4;
    const g = o.geometry, p = g && g.parameters;
    if (p && p.width != null && p.height != null && p.depth != null && m.color && !m.vertexColors) {
      const sx = Math.abs(o.scale.x), sy = Math.abs(o.scale.y), sz = Math.abs(o.scale.z);
      const d = [p.width * sx, p.height * sy, p.depth * sz].sort((a, b) => a - b);
      m.color.getHSL(_hsl);
      if (d[0] <= 1.05 && d[1] >= 1.6 && d[2] >= 1.6 && _hsl.s < 0.22 && _hsl.l > 0.3) {
        // a slab lying flat is a floor/roof, standing up is a wall
        // (a textured wall already carries its own pattern: no block over it)
        return p.height * sy === d[0] ? 2 : (m.map ? 0 : 1);
      }
    }
    return 0;
  }

  // actors: every body carries its rig on a group the npc/guard/player records
  // own; their materials get the light (so a man in a cell is lit by the cell),
  // never the wall texture.
  function actorGroups() {
    const s = new Set();
    for (const list of [CBZ.npcs, CBZ.guards]) for (const a of (list || [])) if (a && a.group) s.add(a.group);
    if (CBZ.playerChar && CBZ.playerChar.group) s.add(CBZ.playerChar.group);
    return s;
  }

  let swept = 0;
  function sweep() {
    const root = CBZ.prisonRoot;
    if (!root) return 0;
    const instancedPeds = !(CBZ.CONFIG && CBZ.CONFIG.PED_INSTANCED === false);
    const skipPeds = instancedPeds ? new Set() : null;
    if (skipPeds) {
      for (const list of [CBZ.npcs, CBZ.guards]) for (const a of (list || [])) if (a && a.group) skipPeds.add(a.group);
    }
    const actors = actorGroups();
    let n = 0;
    const visit = (o, actor) => {
      // When pedinstance.js handles NPCs/guards, skip patching individual rig materials
      if (skipPeds && skipPeds.has(o)) return;
      if (actors.has(o)) actor = true;
      if (o.isMesh && o.material && !o.isSkinnedMesh) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m || m.transparent || m.isShaderMaterial || m.isMeshBasicMaterial) continue;
          if (m._prSkip) continue;
          const k = actor ? 3 : kindOf(o, m);
          // a shared material meets its strongest classification first; never
          // downgrade a slab's masonry because a small box shares its colour
          const want = m._prKind != null && m._prKind !== 0 && k === 0 ? m._prKind : k;
          if (patch(m, want)) n++;
        }
      }
      const ch = o.children;
      for (let i = 0; i < ch.length; i++) visit(ch[i], actor);
    };
    visit(root, false);
    if (CBZ.playerChar && CBZ.playerChar.group && CBZ.playerChar.group.parent !== root) visit(CBZ.playerChar.group, true);
    swept += n;
    return n;
  }

  /* ---- the lamps ------------------------------------------------------ */
  let lampsBuilt = false;
  const hall = [], night = [];
  function collectLamps() {
    const cages = CBZ.cellblockCages || [];
    for (const c of cages) hall.push({ x: c.x, y: 7.3, z: c.z, c: c });
    for (const s of [[0, -12], [0, -20], [0, -28], [0, -36], [-9.5, -30], [9.5, -30]]) night.push({ x: s[0], y: 8.2, z: s[1] });
    lampsBuilt = hall.length > 0;
  }
  const HALL_COL = new THREE.Color(1.0, 0.9, 0.74), NIGHT_COL = new THREE.Color(0.55, 0.68, 0.95);
  const TUNE = { hall: 2.2, night: 0.55, amb: 0.27, ambDay: 0.13, sun: 0.14, sky: 0.32, shaft: 0.7 };
  let level = 1, nightLevel = 0;
  function drive(dt) {
    const g = CBZ.game;
    const on = !!(g && g.mode === "escape" && CBZ.prisonRoot && CBZ.prisonRoot.visible);
    U.prOn.value = on ? 1 : 0;
    if (!on) return;
    if (!lampsBuilt) collectLamps();
    const lamp = CBZ.ceilingLamp;
    const lit = !lamp || lamp.material.emissive.getHex() !== 0;
    // a power cut (the breaker) or the blackout (systems/prisonnight.js) takes
    // the night fittings too. A lamp is switched, not dimmed: the light here
    // follows the fittings' own faces on the frame they change.
    const PL = CBZ.prisonLights;
    const cut = !!(CBZ.breaker && CBZ.breaker.sabotaged) || !!(PL && PL.blackout && PL.blackout());
    level = lit ? 1 : 0;
    nightLevel = !lit && !cut ? 1 : 0;
    let n = 0;
    if (level > 0) {
      for (const h of hall) {
        if (n >= MAX_LAMPS) break;
        U.prLamp.value[n].set(h.x, h.y, h.z, TUNE.hall * level * (h.c.k == null ? 1 : h.c.k));
        U.prLampCol.value[n].copy(HALL_COL);
        n++;
      }
    }
    if (nightLevel > 0) {
      for (const h of night) {
        if (n >= MAX_LAMPS) break;
        U.prLamp.value[n].set(h.x, h.y, h.z, TUNE.night * nightLevel);
        U.prLampCol.value[n].copy(NIGHT_COL);
        n++;
      }
    }
    U.prLampN.value = n;
    U.prCellLamp.value = level;
    // the sky's share through the barred windows: less still at night
    const day = CBZ.dayness == null ? 1 : Math.max(0, Math.min(1, CBZ.dayness * 2));
    U.prIndoorAmb.value = TUNE.amb + TUNE.ambDay * day;
    U.prIndoorSun.value = TUNE.sun;          // the sun's / moon's share only (see DIR_TOKEN)
    roofLights(day);
    U.prStrip.value = level > 0 ? 1 : nightLevel * 0.1;
    // (the cells' glass is clear now and the wall behind it a real opening,
    // world/cellblock.js: the sky is seen through it, not painted on it)
  }

  /* THE ROOF LIGHTS. The glass (CBZ.wingRoofLights, one mesh) shows the sky as
     it is: the haze's own colour by day, nearly black at night, and white hot
     for the frame of a lightning stroke. Its light comes from the same number. */
  const _sky = new THREE.Color(), _sv = new THREE.Vector3(), _st = new THREE.Vector3();
  function roofLights(day) {
    const sc = CBZ.scene, fog = sc && sc.fog, sun = CBZ.sun, W = CBZ.weather;
    if (fog && fog.color) _sky.copy(fog.color); else _sky.setRGB(0.62, 0.70, 0.78);
    const over = W ? Math.min(1, W.overcast || 0) : 0, flash = W ? Math.min(1, W.flash || 0) : 0;
    const k = 0.03 + 0.97 * day;
    _sky.lerp(_st2.setRGB(0.80, 0.87, 0.95), 0.45 * day).multiplyScalar(k);
    U.prSkyCol.value.copy(_sky).multiplyScalar(TUNE.sky * (1 - over * 0.3) + flash);
    const M = CBZ.wingRoofLights && CBZ.wingRoofLights.material;
    if (M && M.color) M.color.copy(_sky).multiplyScalar(1.05 + flash);
    if (sun) {
      _sv.copy(sun.position); if (sun.target) _sv.sub(_st.copy(sun.target.position));
      _sv.normalize(); U.prSunDir.value.copy(_sv);
      U.prSunCol.value.copy(sun.color).multiplyScalar(sun.intensity * TUNE.shaft * (1 - over * 0.85));
    }
  }
  const _st2 = new THREE.Color();

  let wasOn = false, maskDone = false, lastQual = null;
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { hall.length = night.length = 0; lampsBuilt = maskDone = wasOn = false; grassMesh = null; });          // (the jail is taken down: core/prisonlazy.js)
  CBZ.onAlways(95.5, function (dt) {
    drive(dt || 0.016);
    const on = !!U.prOn.value;
    if (!on) { wasOn = false; return; }
    if (!maskDone && CBZ.cellblock && CBZ.cellblock.cells && CBZ.cellblock.cells.length) { buildMask(); buildWear(); buildGrass(); maskDone = true; }
    const q = CBZ.qualityLevel != null ? CBZ.qualityLevel : null;
    if (!wasOn || q !== lastQual) {
      wasOn = true;
      lastQual = q;
      sweep();
    }
  });

  CBZ.prisonLook = {
    uniforms: U,
    tune: TUNE,
    sweep: sweep,
    patch: patch,
    wearAt: wearAt,
    audit: function () {
      return { on: U.prOn.value, lamps: U.prLampN.value, hall: hall.length, patched: swept, mask: !!U.prMask.value, tufts: grassMesh ? grassMesh.count : 0,
        level: +level.toFixed(2), night: +nightLevel.toFixed(2) };
    },
  };
})();
