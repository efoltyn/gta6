/* BED COVER — a sleeper goes UNDER the covers.

   Owner, 2026-12-09: "now, but you don't go under the covers. Figure that out."

   A bed's duvet is a box baked into the room (city/furniture.js F.bed), and a
   body lying in the bed lies ON it. What a real duvet does is lie OVER you: it
   falls onto your shins, your knees, your hips and chest, sags into the gaps
   between them and hangs down the sides of the mattress. So that is what this
   is — not a blanket-shaped mesh posed over a body, but a CLOTH: a sheet of
   particles with mass, gravity, stretch / shear / bend constraints and
   friction, dropped from just above the sleeper the moment he is lying in the
   bed, colliding with the very boxes the bed was drawn with (frame, mattress,
   the baked duvet, its turn-down fold, pillows, headboard — every number comes
   from F.bed's own spec) and with the sleeper's body, read as capsules fitted
   to the rig's own part meshes (the arms excepted: they lie on top). Wherever
   it comes to rest is where it is.

   The bed declares the cover it takes (its boxes, the cloth's width, where the
   foot edge starts, how far up it may reach, its colour): wider than the
   mattress and longer than its foot, so it hangs over the edges and hides the
   baked duvet under it. The head edge stops at the shoulders (measured off the
   rig's head), so the face stays out. When he gets
   up his body stops holding it and it falls back onto the bed. A settled cloth
   SLEEPS (no work at all) until its sleeper moves.

   Only beds that declared what they are made of get one: rec.cover (F.bed,
   the cell bunks), or CBZ.bedCoverSpecs by position for F.bed's queued
   anchors. A cover is dropped when its
   bed is empty and far from the camera, or its bed / game is gone. */
(function () {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.onAlways) return;
  const THREE = window.THREE;
  const sqrt = Math.sqrt, floor = Math.floor, abs = Math.abs;

  const SPACING = 0.085;     // m between particles (a duvet's folds are ~10-20 cm)
  const THICK = 0.014;       // m of cloth thickness kept off every surface
  const SUB = 1 / 90;        // s per sub-step
  const ITER = 6;            // constraint passes per sub-step
  const DAMP = 0.988;        // air drag per sub-step
  const FRICTION = 0.45;     // share of slip kept on a sliding contact
  const STICK = 0.004;       // m per sub-step (0.36 m/s) under which a contact holds still
  const DROP = 0.5;          // m above the mattress the sheet is let go from
  const NEAR = 36;           // m from the camera an occupied bed gets a cover
  const KEEP = 55;           // m beyond which an EMPTY bed's cover is dropped
  const MAX_COVERS = 8;
  const AWAKE_MAX = 2;       // cloths simulated in one frame
  const AWAKE_FOR = 8;       // s a cloth may move after its sleeper last did

  const covers = new Map();  // bed rec -> cover
  const mats = new Map();    // colour -> material
  let frame = 0;

  function specOf(bed) {
    if (bed._coverSpec !== undefined) return bed._coverSpec;
    let s = bed.cover || null;
    if (!s && CBZ.bedCoverSpecs) s = CBZ.bedCoverSpecs.get(Math.round(bed.x * 20) + "," + Math.round(bed.z * 20)) || null;
    bed._coverSpec = s;
    return s;
  }
  function charOf(a) { return a === CBZ.player ? CBZ.playerChar : (a && a.char); }
  function lyingIn(a, bed) {
    if (!a || a.dead || bed.occupant !== a) return false;
    const R = a._pz;
    if (!R || R.state !== "lie" || R.seq || R.spot !== bed) return false;
    const ch = charOf(a);
    return !!(ch && ch.group && ch.group.visible !== false && ch.group.parent);
  }
  function matFor(color) {
    let m = mats.get(color);
    if (!m) {
      m = CBZ.mat ? CBZ.mat(color) : new THREE.MeshLambertMaterial({ color: color });
      m.side = THREE.DoubleSide;
      mats.set(color, m);
    }
    return m;
  }

  // ---- the sleeper's body as capsules, in the bed's frame -------------------
  const _m = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  /* THE ARMS LIE ON TOP. A sleeper's arms are over the covers — the duvet is
     pulled up to the shoulders and the arms rest on it — so they are not part
     of what holds the cloth up. (Counted, the sleep pose's bent forearms
     tented the whole sheet half a metre over the chest.) */
  function meshesOf(ch) {
    const out = [], skip = [];
    const P = ch.parts || {}, L = ch.low || {};
    [P.la, P.ra, L.la, L.ra].forEach(function (o) { if (o) skip.push(o); });
    ch.group.traverse(function (o) {
      if (!(o.isMesh || o.isSkinnedMesh) || !o.geometry || o.isInstancedMesh) return;
      for (let p = o; p && p !== ch.group; p = p.parent) { if (p.visible === false || skip.indexOf(p) >= 0) return; }
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      if (o.geometry.boundingBox && !o.geometry.boundingBox.isEmpty()) out.push(o);
    });
    return out;
  }
  function toBed(cv, w, out, k) {
    const dx = w.x - cv.cx, dz = w.z - cv.cz;
    out[k] = dx * cv.hz - dz * cv.hx; out[k + 1] = w.y - cv.T; out[k + 2] = dx * cv.hx + dz * cv.hz;
  }
  function bodyCapsules(cv, ch) {
    if (!cv.meshes || frame - cv.meshT > 30) { cv.meshes = meshesOf(ch); cv.meshT = frame; }
    ch.group.updateMatrixWorld(true);
    const caps = cv.caps; caps.length = 0;
    const tmp = cv._tmp;
    for (let i = 0; i < cv.meshes.length; i++) {
      // (the list is half a second old: a part that has been dressed anew since then has a shape nobody has measured yet)
      const o = cv.meshes[i]; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox; if (!bb || bb.isEmpty()) continue;
      _c.addVectors(bb.min, bb.max).multiplyScalar(0.5);
      const h = [(bb.max.x - bb.min.x) / 2, (bb.max.y - bb.min.y) / 2, (bb.max.z - bb.min.z) / 2];
      const ax = [0, 1, 2].sort((p, q) => h[q] - h[p]);      // longest first
      const a = h[ax[0]], b = h[ax[1]], c = h[ax[2]];
      const sc = o.matrixWorld.getMaxScaleOnAxis();
      const r = c * sc;
      if (r < 0.01) continue;
      // a flat part (a torso: wide AND deep) is two capsules side by side
      const offs = (b - c) > 0.025 ? [-(b - c), b - c] : [0];
      for (let j = 0; j < offs.length; j++) {
        _a.copy(_c); _b.copy(_c);
        _a.setComponent(ax[0], _c.getComponent(ax[0]) - (a - c)); _b.setComponent(ax[0], _c.getComponent(ax[0]) + (a - c));
        _a.setComponent(ax[1], _c.getComponent(ax[1]) + offs[j]); _b.setComponent(ax[1], _c.getComponent(ax[1]) + offs[j]);
        _a.applyMatrix4(o.matrixWorld); _b.applyMatrix4(o.matrixWorld);
        toBed(cv, _a, tmp, 0); toBed(cv, _b, tmp, 3);
        // parts held up out of the bed (an arm on its way out of it) don't carry the cloth up with them
        if (tmp[1] - r > 0.62 && tmp[4] - r > 0.62) continue;
        caps.push(tmp[0], tmp[1], tmp[2], tmp[3], tmp[4], tmp[5], r + THICK);
      }
    }
    capGrid(cv);
  }
  /* WHICH PARTS ARE NEAR WHICH CLOTH: a coarse grid over the bed (u, v), each
     cell listing the capsules whose reach overlaps it, so a particle tests the
     two or three limbs under it instead of the whole body. */
  const GC = 0.16;
  function capGrid(cv) {
    const K = cv.caps, G = cv.grid;
    for (let i = 0; i < G.length; i++) G[i].length = 0;
    for (let c = 0; c < K.length; c += 7) {
      const R = K[c + 6] + 0.02;
      const u0 = Math.min(K[c], K[c + 3]) - R, u1 = Math.max(K[c], K[c + 3]) + R;
      const v0 = Math.min(K[c + 2], K[c + 5]) - R, v1 = Math.max(K[c + 2], K[c + 5]) + R;
      const a0 = Math.max(0, floor((u0 - cv.gu) / GC)), a1 = Math.min(cv.gnu - 1, floor((u1 - cv.gu) / GC));
      const b0 = Math.max(0, floor((v0 - cv.gv) / GC)), b1 = Math.min(cv.gnv - 1, floor((v1 - cv.gv) / GC));
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) G[b * cv.gnu + a].push(c);
    }
  }
  const NONE = [];
  function capsNear(cv, u, v) {
    const a = floor((u - cv.gu) / GC), b = floor((v - cv.gv) / GC);
    if (a < 0 || b < 0 || a >= cv.gnu || b >= cv.gnv) return NONE;
    return cv.grid[b * cv.gnu + a];
  }
  function headV(cv, ch) {
    const h = ch.head;
    if (!h || !h.getWorldPosition) return null;
    h.getWorldPosition(_a);
    const out = [0, 0, 0]; toBed(cv, _a, out, 0);
    return out[2];
  }

  // ---- build ----------------------------------------------------------------
  function build(bed, s, ch) {
    const cv = {
      bed: bed, spec: s, mode: CBZ.game && CBZ.game.mode, occ: null,
      cx: bed.x, cz: bed.z, hx: bed.hx, hz: bed.hz, T: bed.top,
      boxes: s.boxes, caps: [], meshes: null, meshT: 0, _tmp: new Float32Array(6),
      still: 0, asleep: false, sig: "",
      floorY: (s.floor != null ? s.floor : (bed.y || 0) - bed.top) + THICK,   // the room's floor, in the bed's frame
    };
    // the bed says how big a cover it takes; the head edge stops at HIS shoulders
    const Wc = s.clothW, vFoot = s.foot;
    const hv = ch ? headV(cv, ch) : null;
    const vTop = Math.max(vFoot + 1.0, Math.min(s.topMax, hv != null ? hv - 0.30 : s.topMax - 0.17));
    const nu = Math.max(4, Math.round(Wc / SPACING) + 1), nv = Math.max(4, Math.round((vTop - vFoot) / SPACING) + 1);
    const n = nu * nv, du = Wc / (nu - 1), dv = (vTop - vFoot) / (nv - 1);
    const P = new Float32Array(n * 3), Q = new Float32Array(n * 3);
    for (let r = 0; r < nv; r++) for (let c = 0; c < nu; c++) {
      const i = (r * nu + c) * 3;
      P[i] = Q[i] = -Wc / 2 + c * du; P[i + 1] = Q[i + 1] = DROP; P[i + 2] = Q[i + 2] = vFoot + r * dv;
    }
    // constraints: [i, j, rest, stiffness] — stretch, shear, bend
    const C = [];
    const link = (r0, c0, r1, c1, k) => {
      if (r1 < 0 || r1 >= nv || c1 < 0 || c1 >= nu) return;
      const i = r0 * nu + c0, j = r1 * nu + c1;
      C.push(i, j, Math.hypot((c1 - c0) * du, (r1 - r0) * dv), k);
    };
    for (let r = 0; r < nv; r++) for (let c = 0; c < nu; c++) {
      link(r, c, r, c + 1, 1); link(r, c, r + 1, c, 1);
      link(r, c, r + 1, c + 1, 0.7); link(r, c, r + 1, c - 1, 0.7);
      link(r, c, r, c + 2, 0.12); link(r, c, r + 2, c, 0.12);
    }
    cv.nu = nu; cv.nv = nv; cv.n = n; cv.P = P; cv.Q = Q; cv.C = new Float32Array(C);
    cv.gu = -Wc / 2 - 0.5; cv.gv = vFoot - 0.5;
    cv.gnu = Math.ceil((Wc + 1) / GC); cv.gnv = Math.ceil((vTop - vFoot + 1.4) / GC);
    cv.grid = []; for (let i = 0; i < cv.gnu * cv.gnv; i++) cv.grid.push([]);
    // the mesh: a grid in the bed's frame, placed by one basis matrix
    const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    pos.setUsage && pos.setUsage(THREE.DynamicDrawUsage);
    const idx = [];
    for (let r = 0; r < nv - 1; r++) for (let c = 0; c < nu - 1; c++) {
      const a = r * nu + c, b = a + 1, d = a + nu, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", pos);
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, matFor(s.color));
    mesh.name = "bedcover";
    mesh.matrixAutoUpdate = false;
    mesh.matrix.makeBasis(_a.set(bed.hz, 0, -bed.hx), _b.set(0, 1, 0), _c.set(bed.hx, 0, bed.hz));
    mesh.matrix.setPosition(bed.x, bed.top, bed.z);
    mesh.matrixWorldNeedsUpdate = true;
    mesh.receiveShadow = true;
    cv.mesh = mesh; cv.pos = pos;
    CBZ.scene.add(mesh);
    upload(cv);
    return cv;
  }
  function dispose(bed, cv) {
    if (cv.mesh.parent) cv.mesh.parent.remove(cv.mesh);
    cv.mesh.geometry.dispose();
    covers.delete(bed);
  }

  // ---- the cloth ------------------------------------------------------------
  /* FRICTION, ON POSITIONS. Cloth on cloth (or on a body in pyjamas) GRIPS:
     a contact holds its place unless it is pulled hard — static friction,
     which is why a duvet stays on a bed whose foot it hangs over. Velocity
     alone is not enough in a position solver: the constraints move points
     directly, and a hanging edge dragged the whole sheet off the foot of the
     bed a few millimetres a step. So a contact takes back the part of this
     step's displacement that runs ALONG the surface (n = its normal): all of
     it under STICK, a share of it above (kinetic). Q is where the point was at
     the start of the step. */
  function grip(P, Q, k, nx, ny, nz) {
    let du = P[k] - Q[k], dy = P[k + 1] - Q[k + 1], dv = P[k + 2] - Q[k + 2];
    const dn = du * nx + dy * ny + dv * nz;
    du -= nx * dn; dy -= ny * dn; dv -= nz * dn;          // the tangential slip
    const f = (du * du + dy * dy + dv * dv) < STICK * STICK ? 1 : 1 - FRICTION;
    P[k] -= du * f; P[k + 1] -= dy * f; P[k + 2] -= dv * f;
  }
  function collide(cv) {
    const P = cv.P, Q = cv.Q, n = cv.n, B = cv.boxes, K = cv.caps, floorY = cv.floorY;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      let u = P[k], y = P[k + 1], v = P[k + 2], hit = false, nx = 0, ny = 1, nz = 0;
      for (let b = 0; b < B.length; b++) {
        const x = B[b];
        const u0 = x[0] - THICK, u1 = x[1] + THICK, y0 = x[2], y1 = x[3] + THICK, v0 = x[4] - THICK, v1 = x[5] + THICK;
        if (u <= u0 || u >= u1 || y <= y0 || y >= y1 || v <= v0 || v >= v1) continue;
        // out through the nearest face (never the bottom: cloth comes from above)
        let d = y1 - y, ax = 1, to = y1;
        if (u - u0 < d) { d = u - u0; ax = 0; to = u0; }
        if (u1 - u < d) { d = u1 - u; ax = 0; to = u1; }
        if (v - v0 < d) { d = v - v0; ax = 2; to = v0; }
        if (v1 - v < d) { d = v1 - v; ax = 2; to = v1; }
        if (ax === 0) { u = to; nx = to === u0 ? -1 : 1; ny = 0; nz = 0; }
        else if (ax === 1) { y = to; nx = 0; ny = 1; nz = 0; }
        else { v = to; nx = 0; ny = 0; nz = to === v0 ? -1 : 1; }
        hit = true;
      }
      const near = K.length ? capsNear(cv, u, v) : NONE;
      for (let ci = 0; ci < near.length; ci++) {
        const c = near[ci];
        const ax = K[c], ay = K[c + 1], az = K[c + 2], bx = K[c + 3] - ax, by = K[c + 4] - ay, bz = K[c + 5] - az, R = K[c + 6];
        const ll = bx * bx + by * by + bz * bz;
        let t = ll > 1e-9 ? ((u - ax) * bx + (y - ay) * by + (v - az) * bz) / ll : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = u - (ax + bx * t), qy = y - (ay + by * t), qz = v - (az + bz * t);
        const d2 = qx * qx + qy * qy + qz * qz;
        if (d2 >= R * R) continue;
        const d = sqrt(d2);
        if (d < 1e-6) { y = ay + by * t + R; nx = 0; ny = 1; nz = 0; }
        else { const s = R / d; u = ax + bx * t + qx * s; y = ay + by * t + qy * s; v = az + bz * t + qz * s; nx = qx / d; ny = qy / d; nz = qz / d; }
        hit = true;
      }
      if (y < floorY) { y = floorY; hit = true; nx = 0; ny = 1; nz = 0; }
      P[k] = u; P[k + 1] = y; P[k + 2] = v;
      if (hit) grip(P, Q, k, nx, ny, nz);
    }
    /* THIN PARTS: a foot or a wrist is narrower than the gap between two
       particles, so particles alone let the sheet slide down both sides of it
       and close underneath — the toes come through the duvet. The midpoints of
       the edges and cell diagonals collide too, and a midpoint pushed out
       carries both its particles with it. */
    if (!K.length) return;
    const C = cv.C;
    for (let e = 0; e < C.length; e += 4) {
      if (C[e + 3] < 0.5) continue;                     // bend links span two cells: not a surface edge
      const i = C[e] * 3, j = C[e + 1] * 3;
      const u = (P[i] + P[j]) * 0.5, y = (P[i + 1] + P[j + 1]) * 0.5, v = (P[i + 2] + P[j + 2]) * 0.5;
      const near = capsNear(cv, u, v);
      for (let ci = 0; ci < near.length; ci++) {
        const c = near[ci];
        const ax = K[c], ay = K[c + 1], az = K[c + 2], bx = K[c + 3] - ax, by = K[c + 4] - ay, bz = K[c + 5] - az, R = K[c + 6];
        const ll = bx * bx + by * by + bz * bz;
        let t = ll > 1e-9 ? ((u - ax) * bx + (y - ay) * by + (v - az) * bz) / ll : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = u - (ax + bx * t), qy = y - (ay + by * t), qz = v - (az + bz * t);
        const d2 = qx * qx + qy * qy + qz * qz;
        if (d2 >= R * R) continue;
        const d = sqrt(d2);
        let mx, my, mz, nx = 0, ny = 1, nz = 0;
        if (d < 1e-6) { mx = 0; my = R; mz = 0; } else { const s = (R - d) / d; mx = qx * s; my = qy * s; mz = qz * s; nx = qx / d; ny = qy / d; nz = qz / d; }
        P[i] += mx; P[i + 1] += my; P[i + 2] += mz; P[j] += mx; P[j + 1] += my; P[j + 2] += mz;
        // a contact, like any other: both ends grip
        grip(P, Q, i, nx, ny, nz); grip(P, Q, j, nx, ny, nz);
        break;
      }
    }
  }
  function step(cv) {
    const P = cv.P, Q = cv.Q, n = cv.n, C = cv.C, g = -9.8 * SUB * SUB;
    for (let i = 0; i < n * 3; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      P[i] += (x - Q[i]) * DAMP; P[i + 1] += (y - Q[i + 1]) * DAMP + g; P[i + 2] += (z - Q[i + 2]) * DAMP;
      Q[i] = x; Q[i + 1] = y; Q[i + 2] = z;
    }
    for (let it = 0; it < ITER; it++) {
      for (let c = 0; c < C.length; c += 4) {
        const i = C[c] * 3, j = C[c + 1] * 3;
        const dx = P[j] - P[i], dy = P[j + 1] - P[i + 1], dz = P[j + 2] - P[i + 2];
        const d = sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 1e-7) continue;
        // cloth resists stretching, barely resists bunching up
        let e = (d - C[c + 2]) / d;
        if (e < 0) e *= 0.35;
        const f = 0.5 * e * C[c + 3];
        P[i] += dx * f; P[i + 1] += dy * f; P[i + 2] += dz * f;
        P[j] -= dx * f; P[j + 1] -= dy * f; P[j + 2] -= dz * f;
      }
      if (it === 2 || it === ITER - 1) collide(cv);
    }
  }
  function upload(cv) {
    // how far the cloth really moved since the last frame drawn
    const A = cv.pos.array, P = cv.P;
    let m = 0;
    for (let i = 0; i < P.length; i++) { const d = abs(P[i] - A[i]); if (d > m) m = d; }
    cv.moved = m;
    A.set(P);
    cv.pos.needsUpdate = true;
    cv.mesh.geometry.computeVertexNormals();
    cv.mesh.geometry.computeBoundingSphere();
  }

  // the sleeper's pose, coarsely: a cover only wakes when this changes
  function sigOf(a) {
    if (!a) return "none";
    const ch = charOf(a), g = ch && ch.group, R = a._pz;
    if (!g) return "gone";
    return (R ? R.state + (R.seq ? "~" : "") : "") + "|" + Math.round(g.position.x * 50) + "," + Math.round(g.position.y * 50) + "," +
      Math.round(g.position.z * 50) + "|" + Math.round(g.rotation.y * 50) + "," + Math.round(g.rotation.z * 50);
  }

  function tick(dt) {
    frame++;
    const cam = CBZ.camera, beds = CBZ.propBeds, game = CBZ.game;
    if (!cam || !beds || !CBZ.scene) return;
    // new covers: occupied, declared beds near the lens, whose sleeper is lying in them
    if (frame % 15 === 1 && covers.size < MAX_COVERS) {
      for (let i = 0; i < beds.length && covers.size < MAX_COVERS; i++) {
        const b = beds[i];
        if (!b.occupant || covers.has(b)) continue;
        const dx = b.x - cam.position.x, dz = b.z - cam.position.z;
        if (dx * dx + dz * dz > NEAR * NEAR || !specOf(b) || !lyingIn(b.occupant, b)) continue;
        covers.set(b, build(b, specOf(b), charOf(b.occupant)));
      }
    }
    if (!covers.size) return;
    const live = frame % 120 === 0 ? new Set(beds) : null;
    const steps = Math.max(1, Math.min(3, Math.round((dt || 1 / 60) / SUB)));
    // at most AWAKE_MAX cloths move per frame; the rest wait their turn where
    // they are (the order rotates, so a bedroom full of people all settle)
    let budget = AWAKE_MAX;
    const start = covers.size ? frame % covers.size : 0;
    const order = [];
    covers.forEach(function (cv, bed) { order.push(bed); });
    for (let oi = 0; oi < order.length; oi++) {
      const bed = order[(oi + start) % order.length], cv = covers.get(bed);
      if (!cv) continue;
      const dx = bed.x - cam.position.x, dz = bed.z - cam.position.z;
      // (a heap left on a bed is still plain at KEEP: it goes when nobody is looking, asked twice a second)
      if ((live && !live.has(bed)) || (game && game.mode !== cv.mode) ||
          (!bed.occupant && dx * dx + dz * dz > KEEP * KEEP && frame % 30 === 0 &&
           (!CBZ.unseen || CBZ.unseen({ x: bed.x, y: bed.top, z: bed.z, r: 1.2, h: 0.6 })))) { dispose(bed, cv); continue; }
      const a = bed.occupant || null;
      const s = sigOf(a);
      if (s !== cv.sig) { cv.sig = s; cv.asleep = false; cv.still = 0; cv.awakeT = 0; }
      if (cv.asleep || budget <= 0) continue;
      budget--;
      // only a body LYING in the bed holds the cloth up. Getting out, he leaves
      // it where it is and it settles back onto the mattress (his legs were
      // gripping it and dragged the duvet off the bed onto the floor)
      const ch = a && lyingIn(a, bed) ? charOf(a) : null;
      if (ch) bodyCapsules(cv, ch); else if (cv.caps.length) { cv.caps.length = 0; capGrid(cv); }
      for (let k = 0; k < steps; k++) step(cv);
      upload(cv);
      cv.still = cv.moved < 1e-3 ? cv.still + 1 : 0;   // under a millimetre a frame is at rest
      // friction ends any slide in a few seconds; a creep that has not is
      // numerical, and not worth a frame (AWAKE_FOR)
      cv.awakeT = (cv.awakeT || 0) + (dt || 1 / 60);
      if (cv.still > 40 || cv.awakeT > AWAKE_FOR) cv.asleep = true;
    }
  }
  CBZ.onAlways(60, tick);

  /* MAKING THE BED. What a sleeper left is a heap; a man pulls it up from the
     foot to the head (k 0..0.55), tucks the sides under and smooths it (..1),
     and then there is nothing over the bed but its own flat blanket.
       CBZ.bedCoverLeft(bed)      somebody slept in it and has not made it
       CBZ.bedCoverMake(bed, k)   as far as k of the way there; false: nothing to do */
  CBZ.bedCoverLeft = function (bed) { return !!bed && !bed.occupant && covers.has(bed); };
  CBZ.bedCoverMake = function (bed, k) {
    const cv = covers.get(bed);
    if (!cv || bed.occupant) return false;
    if (k >= 1) { dispose(bed, cv); return true; }
    if (!cv.from || k < cv.k) cv.from = new Float32Array(cv.P);        // (somebody left off half way: from where it is now)
    const s = cv.spec, W = s.clothW, B = s.boxes[2] || s.boxes[1], edge = B[1] + THICK, top = B[3] + THICK, back = Math.max(0, Math.min(1, (k - 0.55) / 0.3));
    for (let r = 0; r < cv.nv; r++) {
      const at = r / (cv.nv - 1), q = Math.max(0, Math.min(1, (k / 0.55) * 1.7 - at * 0.7)), e = q * q * (3 - 2 * q), wave = Math.sin(Math.PI * q) * 0.10;
      for (let c = 0; c < cv.nu; c++) {
        const i = (r * cv.nu + c) * 3, u = -W / 2 + W * c / (cv.nu - 1), over = Math.max(0, Math.abs(u) - edge), sg = u < 0 ? -1 : 1;
        // what hangs over the side goes in under the mattress
        const tu = over > 0 ? sg * (edge - over * 0.8 * back) : u, ty = over > 0 ? -over * (1 - back) + (top - 0.19) * back : top, tv = s.foot + (s.topMax - 0.17 - s.foot) * at;
        cv.P[i] = cv.from[i] + (tu - cv.from[i]) * e; cv.P[i + 1] = cv.from[i + 1] + (ty - cv.from[i + 1]) * e + wave * (over > 0 ? 0.3 : 1); cv.P[i + 2] = cv.from[i + 2] + (Math.max(tv, B[4] - THICK) - cv.from[i + 2]) * e;
      }
    }
    cv.Q.set(cv.P); cv.asleep = true; cv.sig = "none"; cv.k = k;
    upload(cv);
    return true;
  };

  // wake every cover and lift the time cap (probes: "where does it really end up")
  CBZ.bedCoverWake = function (noCap) {
    covers.forEach(function (cv) { cv.asleep = false; cv.still = 0; cv.awakeT = noCap ? -1e9 : 0; });
  };
  CBZ.bedCoverAudit = function () {
    const out = [];
    covers.forEach(function (cv, bed) {
      let top = -1e9, minY = 1e9, lowAt = null, u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      for (let i = 0; i < cv.P.length; i += 3) {
        if (cv.P[i + 1] > top) top = cv.P[i + 1];
        if (cv.P[i + 1] < minY) { minY = cv.P[i + 1]; lowAt = [+cv.P[i].toFixed(2), +cv.P[i + 2].toFixed(2)]; }
        u0 = Math.min(u0, cv.P[i]); u1 = Math.max(u1, cv.P[i]); v0 = Math.min(v0, cv.P[i + 2]); v1 = Math.max(v1, cv.P[i + 2]);
      }
      // a body part poking OUT of the cover: a capsule end under the sheet's
      // footprint whose top is above the cloth right over it
      let poke = 0, under = 0;
      const vTop = cv.P[(cv.n - 1) * 3 + 2], K = cv.caps;
      for (let c = 0; c < K.length; c += 7) for (let e = 0; e < 2; e++) {
        const u = K[c + e * 3], y = K[c + 1 + e * 3] + K[c + 6] - THICK, v = K[c + 2 + e * 3];
        if (v > vTop - 0.1) continue;
        // covered = some cloth within 8 cm across sits at or over its top
        // (on a steep fold the nearest particle can be the hanging part)
        let near = false, over = false;
        for (let i = 0; i < cv.P.length; i += 3) {
          if ((cv.P[i] - u) ** 2 + (cv.P[i + 2] - v) ** 2 > 0.0064) continue;
          near = true;
          if (cv.P[i + 1] >= y - 0.005) { over = true; break; }
        }
        if (!near) continue;
        under++;
        if (!over) poke++;
      }
      out.push({ occupied: !!bed.occupant, asleep: cv.asleep, moved: +(cv.moved || 0).toExponential(1), particles: cv.n, caps: cv.caps.length / 7, under: under, poking: poke,
        topAboveMattress: +top.toFixed(3), lowest: +minY.toFixed(3), lowAt: lowAt,
        spread: [u0, u1, v0, v1].map((x) => +x.toFixed(2)), floorY: +cv.floorY.toFixed(2),
        bed: { kind: bed.kind, len: bed.len, clothW: cv.spec.clothW, own: !!bed.cover, mattW: +(cv.spec.boxes[1][1] * 2).toFixed(2) } });
    });
    return out;
  };
})();
