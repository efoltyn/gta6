/* ============================================================
   city/animal_body.js — AN ANIMAL IS A SOLID BODY THAT CAN JUMP.

   OWNER (2026-12-09): "add mesh colliders to animals and also make it so they
   can jump".

   Before this file an animal had no collider of any kind. Wildlife walked
   through walls, fences, cars, people, you and each other, and a bullet was
   tested against the HUMAN sphere stack (head at 1.6 m, torso at 1.1 m), so
   a rabbit could only be hit by shooting the air above it and a giraffe's
   neck was a ghost.

   THE COLLIDER IS MEASURED OFF THE MESH. Once per body (the first time it is
   near you, or the first time a round reaches it) every vertex of every mesh
   in the animal's group is put into the group's own frame (nose +X, feet at
   y = 0, the species contract) and read:
     - the TORSO BAND (38-92 % of the height) gives the body's length
       (2nd..98th percentile of x) and half-width (92nd percentile of |z|),
       so ears, tails, antlers and a splayed hoof do not fatten it;
     - the middle of the torso gives belly and back heights, so the leg
       length and the body's MASS (an ellipsoidal trunk of water) are the
       animal's own, not a table. A horse comes out ~500 kg, a deer ~60.
   The body is a STADIUM (a 2-D capsule along the nose axis) with that
   radius, standing from the feet to the top of the mesh. It turns with the
   animal and scales with it (babies, individuals).

   THE STADIUM IS SOLID against:
     - the world (CBZ.collide, the walker's own resolver, sampled along the
       body above step height so a curb is walked up, a wall is not);
     - you and every person (mass-split, like systems/humancontact.js: a
       horse moves you, you barely move a horse);
     - every other animal (segment-to-segment).
   A round is tested against the REAL MESH: the stadium's box is only the
   broad phase, then THREE's own raycast on the drawn (skinned, posed) mesh.
   A shot between a horse's legs misses; a shot to the front quarter of the
   body is a head shot.

   JUMPING IS BALLISTIC. A running animal probes ahead; an obstacle that
   blocks its body above step height but has a top it can clear (the lowest
   free band, measured, not guessed) and open ground behind it gets a jump:
   take-off speed sqrt(2 g h) for the measured height, horizontal speed the
   animal's own (raised only as far as it needs to cover its body length in
   the air), then gravity. Jump height comes from the body: leg length plus
   a constant (Borelli: jumping height barely depends on size), falling off
   with mass past ~800 kg, and nothing at all past 2.5 t (an elephant cannot
   leave the ground with all four feet). A ledge the ground drops away from
   is a fall, not a teleport down. A tamed animal at your side jumps when
   you jump.

   While a body is in the air this file owns its transform (it runs after
   every mover, before the companion pose pass).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.onUpdate) return;
  const THREE = window.THREE;

  const G = 22;                 // the world's gravity (systems/physics.js)
  const NEAR = 70;              // m from the player: bodies are solid inside this
  const STEP = 0.42;            // the walker's step line: a curb is walked up
  const FIT_BUDGET = 2;         // bodies measured per frame (one-off cost each)
  const MAX_SAMPLES = 6000;     // vertices read per body (strided past this)
  const PLAYER_KG = 80, PERSON_KG = 75;
  const JUMP_PROBE = 0.1;       // s between obstacle probes per animal
  const LEDGE = 0.6;            // ground falling away more than this = a fall

  // (with the slabs and steps laid on it, as a person's feet find it)
  function groundY(x, z) { return (CBZ.groundAt ? CBZ.groundAt(x, z) : CBZ.floorAt ? CBZ.floorAt(x, z) : 0) || 0; }

  // ============================================================
  //  THE FIT
  // ============================================================
  const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), _v = new THREE.Vector3();
  function pct(arr, n, q) {
    if (!n) return 0;
    const s = Array.prototype.slice.call(arr, 0, n).sort(function (a, b) { return a - b; });
    return s[Math.min(n - 1, Math.max(0, Math.floor(q * (n - 1))))];
  }
  function bodyMeshes(grp) {
    const out = [];
    grp.traverse(function (o) {
      if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position &&
          !(o.userData && (o.userData.decal || o.userData.noCollide))) out.push(o);
    });
    return out;
  }
  function fit(a) {
    const grp = a.group;
    if (!grp || a._lazyBody) return null;
    const meshes = bodyMeshes(grp);
    if (!meshes.length) return null;
    grp.updateMatrixWorld(true);
    _inv.copy(grp.matrixWorld).invert();
    let total = 0;
    for (let i = 0; i < meshes.length; i++) total += meshes[i].geometry.attributes.position.count;
    const stride = Math.max(1, Math.ceil(total / MAX_SAMPLES));
    const cap = Math.ceil(total / stride) + meshes.length;
    const X = new Float32Array(cap), Y = new Float32Array(cap), Z = new Float32Array(cap);
    let n = 0, bx0 = Infinity, bx1 = -Infinity, by1 = -Infinity, bz0 = Infinity, bz1 = -Infinity, by0 = Infinity;
    for (let i = 0; i < meshes.length; i++) {
      const me = meshes[i], pa = me.geometry.attributes.position;
      _m.multiplyMatrices(_inv, me.matrixWorld);
      for (let k = 0; k < pa.count; k += stride) {
        _v.fromBufferAttribute(pa, k).applyMatrix4(_m);
        X[n] = _v.x; Y[n] = _v.y; Z[n] = _v.z; n++;
        if (_v.x < bx0) bx0 = _v.x; if (_v.x > bx1) bx1 = _v.x;
        if (_v.y < by0) by0 = _v.y; if (_v.y > by1) by1 = _v.y;
        if (_v.z < bz0) bz0 = _v.z; if (_v.z > bz1) bz1 = _v.z;
      }
    }
    if (n < 8 || !(by1 > 0.02)) return null;
    const H = by1;
    // the torso band: length and half-width without ears, tails, antlers, hooves
    const tx = new Float32Array(n), tz = new Float32Array(n);
    let tn = 0;
    for (let k = 0; k < n; k++) if (Y[k] >= H * 0.38 && Y[k] <= H * 0.92) { tx[tn] = X[k]; tz[tn] = Math.abs(Z[k]); tn++; }
    if (tn < 6) { for (let k = 0; k < n; k++) { tx[k] = X[k]; tz[k] = Math.abs(Z[k]); } tn = n; }
    const x0 = pct(tx, tn, 0.02), x1 = pct(tx, tn, 0.98);
    let r = Math.max(0.05, pct(tz, tn, 0.92));
    const len = Math.max(0.1, x1 - x0);
    if (r > len * 0.5) r = len * 0.5;
    // the trunk: the middle 40 % of the body, inside the half-width
    const cy = new Float32Array(n);
    let cn = 0;
    const m0 = x0 + len * 0.3, m1 = x1 - len * 0.3;
    for (let k = 0; k < n; k++) if (X[k] >= m0 && X[k] <= m1 && Math.abs(Z[k]) <= r * 1.05) cy[cn++] = Y[k];
    let belly = cn > 4 ? pct(cy, cn, 0.08) : H * 0.4;
    let back = cn > 4 ? pct(cy, cn, 0.97) : H;
    if (back - belly < 0.04) { belly = H * 0.4; back = H; }
    const hb = Math.max(0.03, (back - belly) * 0.5);
    // an ellipsoidal trunk of water: (4/3) pi a b c, a = half-length of the trunk
    const mass = 1000 * (4 / 3) * Math.PI * (len * 0.38) * r * hb;
    // LEG LENGTH: the gait rig's own leg columns (wildlife_rig discovers them
    // off the mesh; a dog's body carries its withers). The trunk scan above
    // cannot give it: on a long-necked animal the legs stand under the middle.
    let leg = 0;
    const cols = a.gait && a.gait.cols;
    if (cols && cols.length) for (let i = 0; i < cols.length; i++) leg = Math.max(leg, +cols[i].h || 0);
    const bst = grp.userData && grp.userData.beast;
    if (bst) leg = bst.D.legLen * bst.mesh.scale.x;
    if (!(leg > 0) && a.dims && a.dims.withers) leg = a.dims.withers * 0.55 / (Math.abs(grp.scale.x) || 1);
    if (!(leg > 0)) leg = Math.max(0, belly);
    return {
      meshes: meshes, x0: x0, x1: x1, r: r, H: H, belly: Math.max(0, belly), leg: leg, mass: Math.max(0.5, mass),
      hx: x1 - len * 0.24,                       // past this (local x) is the head end
      bx0: bx0, bx1: bx1, by0: Math.min(0, by0), by1: by1, bz0: bz0, bz1: bz1,
      rad: 0.5 * Math.hypot(bx1 - bx0, by1 - Math.min(0, by0), bz1 - bz0),
      cxm: (bx0 + bx1) * 0.5, czm: (bz0 + bz1) * 0.5, cym: (by1 + Math.min(0, by0)) * 0.5,
    };
  }
  function stale(f, a) {
    const me = f.meshes[0];
    if (a._lazyBody) return true;
    for (let o = me; o; o = o.parent) if (o === a.group) return false;
    return true;
  }
  let fitsThisFrame = 0;
  function fitOf(a, force) {
    let st = a._abody;
    if (!st) st = a._abody = { f: null, air: false, vx: 0, vz: 0, vy: 0, lx: NaN, lz: NaN, ly: NaN, probeT: Math.random() * JUMP_PROBE, jumps: 0, pushed: 0 };
    if (st.f && stale(st.f, a)) st.f = null;
    if (!st.f && (force || fitsThisFrame < FIT_BUDGET)) { fitsThisFrame++; st.f = fit(a); }
    return st.f;
  }
  function scaleOf(grp) { return Math.abs(grp.scale.x) || 1; }

  // jump height from the body: leg length + a constant, falling off with mass
  // (a deer, legs ~0.8 m: 1.6 m; a dog: ~1.2 m; a rabbit: ~1 m; a bison ~1.5 m)
  function jumpMax(a, f, s) {
    if (a.snake || (a.species && a.species.aquatic)) return 0;
    const kg = f.mass * s * s * s;
    if (kg >= 2500) return 0;
    const massK = kg > 800 ? (2500 - kg) / 1700 : 1;
    return Math.min(1.6, 0.9 + f.leg * s) * massK * (a.grow != null ? 0.6 : 1);
  }

  // ============================================================
  //  THE WORLD SHAPE OF A BODY (this frame)
  // ============================================================
  // rotation.y = -heading (wildlife_rig faceAnimalHeading), nose +X
  function shape(a, f, o) {
    const grp = a.group, s = scaleOf(grp), ry = grp.rotation.y;
    const ax = Math.cos(ry), az = -Math.sin(ry);
    const p = grp.position;
    const R = f.r * s;
    const t0 = (f.x0 * s) + R, t1 = Math.max(t0, (f.x1 * s) - R);
    o.ax = ax; o.az = az; o.R = R; o.s = s;
    const p0x = p.x + ax * t0, p0z = p.z + az * t0;
    const p1x = p.x + ax * t1, p1z = p.z + az * t1;
    o.p0x = p0x; o.p0z = p0z;
    o.p1x = p1x; o.p1z = p1z;
    o.mx = (p0x + p1x) * 0.5; o.mz = (p0z + p1z) * 0.5;
    o.halfL = (t1 - t0) * 0.5;
    o.y0 = p.y; o.y1 = p.y + f.H * s;
    o.kg = f.mass * s * s * s;
    return o;
  }
  // closest point on segment (p0,p1) to (x,z): returns the parameter
  function segT(o, x, z) {
    const dx = o.p1x - o.p0x, dz = o.p1z - o.p0z, l2 = dx * dx + dz * dz;
    if (l2 < 1e-9) return 0;
    const t = ((x - o.p0x) * dx + (z - o.p0z) * dz) / l2;
    return t < 0 ? 0 : (t > 1 ? 1 : t);
  }
  const _c = { x: 0, z: 0 };
  // closest points between two segments (2-D), writes into _ca / _cb
  const _ca = { x: 0, z: 0 }, _cb = { x: 0, z: 0 };
  function segSeg(A, B) {
    const d1x = A.p1x - A.p0x, d1z = A.p1z - A.p0z, d2x = B.p1x - B.p0x, d2z = B.p1z - B.p0z;
    const rx = A.p0x - B.p0x, rz = A.p0z - B.p0z;
    const a = d1x * d1x + d1z * d1z, e = d2x * d2x + d2z * d2z, f = d2x * rx + d2z * rz;
    let s = 0, t = 0;
    if (a < 1e-9 && e < 1e-9) { s = t = 0; }
    else if (a < 1e-9) { t = Math.max(0, Math.min(1, f / e)); }
    else {
      const c = d1x * rx + d1z * rz;
      if (e < 1e-9) { s = Math.max(0, Math.min(1, -c / a)); }
      else {
        const b = d1x * d2x + d1z * d2z, den = a * e - b * b;
        s = den > 1e-9 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
        else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
      }
    }
    _ca.x = A.p0x + d1x * s; _ca.z = A.p0z + d1z * s;
    _cb.x = B.p0x + d2x * t; _cb.z = B.p0z + d2z * t;
  }

  // ============================================================
  //  WORLD: the stadium against walls, sampled along the body
  // ============================================================
  const _tp = { x: 0, y: 0, z: 0 };
  function wallPass(a, o, feetY, headY) {
    if (!CBZ.collide) return 0;
    const grp = a.group;
    const L = Math.hypot(o.p1x - o.p0x, o.p1z - o.p0z);
    const n = Math.min(5, 1 + Math.ceil(L / Math.max(0.2, o.R * 1.4)));
    let moved = 0;
    for (let k = 0; k < n; k++) {
      const t = n === 1 ? 0.5 : k / (n - 1);
      const cx = o.p0x + (o.p1x - o.p0x) * t, cz = o.p0z + (o.p1z - o.p0z) * t;
      _tp.x = cx; _tp.y = grp.position.y; _tp.z = cz;
      CBZ.collide(_tp, o.R, feetY, headY);
      const dx = _tp.x - cx, dz = _tp.z - cz;
      if (dx * dx + dz * dz > 1e-8) {
        grp.position.x += dx; grp.position.z += dz;
        o.p0x += dx; o.p1x += dx; o.p0z += dz; o.p1z += dz;
        moved += Math.hypot(dx, dz);
      }
    }
    return moved;
  }
  // THE SWEEP. wallPass is a push-out: a thin body (a deer is 0.18 m in
  // radius) that steps 0.2 m a frame crosses a 0.4 m wall's middle line and is
  // pushed out the FAR side. So the step since the body last settled is swept
  // first (CBZ.sweepCircle, exact first contact): every sample circle along
  // the body is swept along the same displacement, the body stops at the
  // earliest contact, and the rest of the step slides along that face.
  const _sf = { x: 0, z: 0 }, _st = { x: 0, z: 0 }, _sw = { hit: false, t: 1, x: 0, z: 0, nx: 0, nz: 0, c: null };
  function sweepBody(a, f, o, fromX, fromZ, feetY, headY) {
    if (!CBZ.sweepCircle) return false;
    const grp = a.group, gp = grp.position;
    let dx = gp.x - fromX, dz = gp.z - fromZ;
    let any = false;
    for (let it = 0; it < 2; it++) {
      const L2 = dx * dx + dz * dz;
      if (!(L2 > 1e-10)) break;
      // the body's samples at the START of this leg
      const bx = gp.x - dx, bz = gp.z - dz;
      shape(a, f, o);
      const ox = o.p0x - gp.x, oz = o.p0z - gp.z, ex = o.p1x - gp.x, ez = o.p1z - gp.z;
      const L = Math.hypot(ex - ox, ez - oz);
      const n = Math.min(5, 1 + Math.ceil(L / Math.max(0.2, o.R * 1.4)));
      let best = 1, nx = 0, nz = 0;
      for (let k = 0; k < n; k++) {
        const t = n === 1 ? 0.5 : k / (n - 1);
        const sx = ox + (ex - ox) * t, sz = oz + (ez - oz) * t;
        _sf.x = bx + sx; _sf.z = bz + sz; _st.x = _sf.x + dx; _st.z = _sf.z + dz;
        if (CBZ.sweepCircle(_sf, _st, o.R, feetY, headY, _sw) && _sw.t < best) { best = _sw.t; nx = _sw.nx; nz = _sw.nz; }
      }
      if (best >= 1) break;
      any = true;
      const L1 = Math.sqrt(L2), tb = Math.max(0, best - 0.01 / L1);
      gp.x = bx + dx * tb; gp.z = bz + dz * tb;
      // what is left of the step slides along the face it met
      const rx = dx * (1 - tb), rz = dz * (1 - tb), into = rx * nx + rz * nz;
      dx = rx - (into < 0 ? into * nx : 0); dz = rz - (into < 0 ? into * nz : 0);
      gp.x += dx; gp.z += dz;
    }
    if (any) shape(a, f, o);
    return any;
  }
  // is a circle at (x,z) blocked in band [y0,y1]? (no side effects)
  function blockedAt(x, z, r, y0, y1) {
    _tp.x = x; _tp.y = y0; _tp.z = z;
    CBZ.collide(_tp, r, y0, y1);
    const dx = _tp.x - x, dz = _tp.z - z;
    return dx * dx + dz * dz > 0.0004;
  }

  // ============================================================
  //  BODIES: you, people, animals
  // ============================================================
  function pushPoint(a, o, px, pz, py, pr, pkg, out) {
    if (py + 1.7 < o.y0 || py > o.y1) return false;
    const t = segT(o, px, pz);
    const cx = o.p0x + (o.p1x - o.p0x) * t, cz = o.p0z + (o.p1z - o.p0z) * t;
    let dx = px - cx, dz = pz - cz, d = Math.hypot(dx, dz);
    const min = o.R + pr;
    if (d >= min) return false;
    if (d < 1e-5) { dx = -o.az; dz = o.ax; d = 1; }
    const pen = min - d, nx = dx / d, nz = dz / d;
    const kA = o.kg, share = kA / (kA + pkg);              // the lighter body gives more
    out.x = nx * pen * share; out.z = nz * pen * share;
    const ga = pen * (1 - share);
    a.group.position.x -= nx * ga; a.group.position.z -= nz * ga;
    o.p0x -= nx * ga; o.p1x -= nx * ga; o.p0z -= nz * ga; o.p1z -= nz * ga;
    return true;
  }
  const _push = { x: 0, z: 0 };

  // ============================================================
  //  THE PASS (after every mover, before the companion pose)
  // ============================================================
  const live = [], shapes = [];
  const STATS = { airFrames: 0, peak: 0, lastLaunch: null, landings: 0, passes: 0, noList: 0, inelig: 0, far: 0, noFit: 0, bodies: 0, fitted: 0, jumps: 0, falls: 0, wallPush: 0, playerPush: 0, pedPush: 0, animalPush: 0, rays: 0, meshHits: 0 };
  let playerVy0 = 0, playerAirPrev = false;
  let idleWait = 0, lastChkX = 1e9, lastChkY = 1e9, lastChkZ = 1e9, lastListLen = -1, lastWildNear = undefined;
  const WIDE_R2 = 140 * 140;

  function eligible(a) {
    return a && a.group && !a.dead && !a.ridden && !a._seizedBy && !a._jawHeld && !a.swim &&
      !(a.species && a.species.aquatic) && a.group.visible !== false && !a._deathPhys && !a._ragdoll;
  }

  function pass(dt) {
    if (!dt || dt > 0.25) dt = 0.016;
    fitsThisFrame = 0;
    STATS.passes++;
    const list = CBZ.cityWildlife;
    const P = CBZ.player && CBZ.player.pos;
    if (!list || !list.length || !P) { STATS.noList++; return; }
    // did YOU just jump? (a pet at heel jumps with you)
    const pvy = +CBZ.player.vy || 0;
    const youJumped = pvy > 5 && playerVy0 <= 1 && !CBZ.player.driving;
    playerVy0 = pvy;
    const py = P.y || 0;
    const wildNear = CBZ.wildlifeAnyNear;
    const wokeByWild = wildNear === true && lastWildNear === false;
    lastWildNear = wildNear;
    if (!wokeByWild && idleWait > 0 && list.length === lastListLen && !youJumped) {
      const mdx = P.x - lastChkX, mdy = py - lastChkY, mdz = P.z - lastChkZ;
      if (mdx * mdx + mdy * mdy + mdz * mdz < 400) {
        idleWait--;
        STATS.bodies = 0;
        return;
      }
    }
    const isGuest = !!(CBZ.net && CBZ.net.guest && CBZ.net.guest());
    live.length = 0;
    const N2 = NEAR * NEAR;
    let anyWithin140 = false;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!eligible(a)) { STATS.inelig++; if (a && a._abody) { a._abody.air = false; a._abody.lx = NaN; } continue; }
      const gp = a.group.position, dx = gp.x - P.x, dy = gp.y - py, dz = gp.z - P.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 <= WIDE_R2) anyWithin140 = true;
      if (d2 > N2) { STATS.far++; if (a._abody) a._abody.lx = NaN; continue; }
      const f = fitOf(a, false);
      if (!f) { STATS.noFit++; continue; }
      live.push(a);
    }
    STATS.bodies = live.length;
    if (!live.length) {
      idleWait = anyWithin140 ? (isGuest ? 8 : 5) : (isGuest ? 20 : 15);
      lastChkX = P.x; lastChkY = py; lastChkZ = P.z; lastListLen = list.length;
      return;
    }
    idleWait = 0;
    while (shapes.length < live.length) shapes.push({});

    for (let i = 0; i < live.length; i++) {
      const a = live[i], st = a._abody, f = st.f, grp = a.group, gp = grp.position;
      const o = shape(a, f, shapes[i]);
      const hasPrev = st.lx === st.lx;
      // ---- AIRBORNE: this file owns the transform -------------------------
      if (st.air) {
        gp.x = st.lx + st.vx * dt; gp.z = st.lz + st.vz * dt;
        st.vy -= G * dt;
        gp.y = st.ly + st.vy * dt;
        shape(a, f, o);
        // in flight the band starts at the feet: what it is clearing passes under
        if (sweepBody(a, f, o, st.lx, st.lz, gp.y + 0.05, gp.y + f.H * o.s)) { st.vx *= 0.2; st.vz *= 0.2; }
        wallPass(a, o, gp.y + 0.05, gp.y + f.H * o.s);
        const gy = groundY(gp.x, gp.z);
        STATS.airFrames++; if (gp.y - gy > STATS.peak) STATS.peak = gp.y - gy;
        st.airF = (st.airF || 0) + 1; if (gp.y - gy > (st.peak || 0)) st.peak = gp.y - gy;
        if (gp.y <= gy && st.vy <= 0) { gp.y = gy; st.air = false; st.vy = 0; STATS.landings++; }
        st.lx = gp.x; st.lz = gp.z; st.ly = gp.y;
        continue;
      }
      // ---- GROUNDED --------------------------------------------------------
      st.ix = gp.x; st.iz = gp.z;                          // where its own legs have brought it
      let vx = 0, vz = 0;
      if (hasPrev) { vx = (gp.x - st.lx) / dt; vz = (gp.z - st.lz) / dt; }
      const spd = Math.hypot(vx, vz);
      if (spd > 40) { vx = vz = 0; }                       // a relocation, not motion
      // the ground fell away under it: a fall, carried by its own speed
      if (hasPrev && spd <= 40) {
        const gy = groundY(gp.x, gp.z);
        if (st.ly - gy > LEDGE) {
          st.air = true; st.vy = 0; st.vx = vx; st.vz = vz;
          gp.y = st.ly; st.lx = gp.x; st.lz = gp.z; STATS.falls++;
          continue;
        }
      }
      // the walls, above the step line: swept from where it last stood, then
      // any residual overlap pushed out
      // (a body standing still since last frame has nothing new to resolve:
      //  most of a herd is grazing, and this is the phone's frame)
      const still = hasPrev && spd < 0.02;
      if (hasPrev && spd <= 40 && !still) sweepBody(a, f, o, st.lx, st.lz, gp.y + STEP, gp.y + f.H * o.s);
      const wm = still ? 0 : wallPass(a, o, gp.y + STEP, gp.y + f.H * o.s);
      if (wm > 0) STATS.wallPush++;
      // ---- A JUMP ----------------------------------------------------------
      const jm = jumpMax(a, f, o.s);
      if (jm > STEP + 0.1) {
        let launch = 0;
        if (youJumped && a.tamed && !a.stay && !a.sitCmd && !a.sit && Math.hypot(gp.x - P.x, gp.z - P.z) < 9) launch = Math.min(jm, 0.6 + f.leg * o.s * 0.5);
        st.probeT -= dt;
        if (!launch && spd > 1.2 && st.probeT <= 0 && CBZ.collide) {
          st.probeT = JUMP_PROBE;
          const ux = vx / spd, uz = vz / spd;
          // the front of the body, far enough ahead to still be able to plan
          const tipT = (ux * o.ax + uz * o.az) >= 0 ? 1 : 0;
          const tx = tipT ? o.p1x : o.p0x, tz = tipT ? o.p1z : o.p0z;
          const ahead = o.R + Math.max(0.4, spd * 0.34);
          const R = o.R, top = f.H * o.s, y0 = gp.y;
          const band = function (s, h) { return blockedAt(tx + ux * s, tz + uz * s, R, y0 + h, y0 + h + top); };
          if (band(ahead, STEP)) {
            // GAP: how far the front can go before it touches the obstacle
            let gap = 0;
            while (gap < ahead && !band(gap + 0.1, STEP)) gap += 0.1;
            // CLEARANCE: the lowest band it is free in at the obstacle (its top)
            let clear = -1;
            for (let h = STEP + 0.1; h <= jm + 0.001; h += 0.1) if (!band(gap + 0.15, h)) { clear = h; break; }
            // DEPTH: how far the obstacle runs along the line (a wall, not a roof)
            let depth = -1;
            if (clear > 0) for (let w = 0.15; w <= 2.5; w += 0.15) if (!band(gap + 0.1 + w, STEP)) { depth = w; break; }
            STATS.lastProbe = { gap: +gap.toFixed(2), clear: +clear.toFixed(2), depth: +depth.toFixed(2), spd: +spd.toFixed(2), jm: +jm.toFixed(2), planned: false };
            if (clear > 0 && depth > 0) {
              // THE ARC. Above the top from the moment the front reaches it until
              // the rear sample is past its far face: t1*hs <= gap and
              // t2*hs >= gap + depth + 2R + body. The lowest jump that allows a
              // horizontal speed the animal can actually reach is the one it takes.
              const Ls = Math.hypot(o.p1x - o.p0x, o.p1z - o.p0z);
              const far = gap + depth + 2 * R + Ls;
              // an animal accelerates into a jump: up to its own gallop (the species'
              // wander speed x3 is roughly a run), never less than it is doing
              const hsCap = Math.max(spd * 1.6, ((a.species && a.species.spd) || 2) * 3, 4);
              const lx = tx + ux * (far + 0.3), lz = tz + uz * (far + 0.3);
              const lg = groundY(lx, lz);
              if (Math.abs(lg - y0) < 1.5 && !blockedAt(lx, lz, R, lg + STEP, lg + top)) {
                for (let hp = clear + 0.05; hp <= jm + 0.151; hp += 0.05) {
                  const vy = Math.sqrt(2 * G * hp), disc = vy * vy - 2 * G * clear;
                  if (disc <= 0) continue;
                  const sq = Math.sqrt(disc), t1 = (vy - sq) / G, t2 = (vy + sq) / G;
                  const hsMax = t1 > 1e-4 ? gap / t1 : 1e9, hsMin = far / t2;
                  if (hsMin > hsMax || hsMin > hsCap) continue;
                  const hs = Math.min(Math.min(hsMax, hsCap), Math.max(hsMin, spd));
                  st.air = true; st.vy = vy; st.vx = ux * hs; st.vz = uz * hs;
                  st.lx = gp.x; st.lz = gp.z; st.ly = gp.y;
                  st.jumps++; STATS.jumps++;
                  STATS.lastLaunch = { clear: +clear.toFixed(2), peak: +hp.toFixed(2), gap: +gap.toFixed(2), depth: +depth.toFixed(2), hs: +hs.toFixed(2) };
                  launch = -1; STATS.lastProbe.planned = true;
                  break;
                }
              }
            }
          }
        }
        if (launch < 0) continue;
        if (launch > 0) {
          // a hop in place (you jumped beside it): straight up, carrying its pace
          const vy = Math.sqrt(2 * G * launch);
          const ux = spd > 0.3 ? vx / spd : o.ax, uz = spd > 0.3 ? vz / spd : o.az;
          st.air = true; st.vy = vy; st.vx = ux * spd; st.vz = uz * spd;
          st.lx = gp.x; st.lz = gp.z; st.ly = gp.y;
          st.jumps++; STATS.jumps++;
          continue;
        }
      }
      st.lx = gp.x; st.lz = gp.z; st.ly = gp.y;
    }

    // ---- you ------------------------------------------------------------
    const pl = CBZ.player;
    if (!pl.dead && !pl.driving) {
      const pr = pl.radius || 0.45;
      for (let i = 0; i < live.length; i++) {
        const a = live[i];
        if (a._abody.air) continue;
        const o = shapes[i];
        if (pushPoint(a, o, P.x, P.z, P.y || 0, pr, PLAYER_KG, _push)) {
          P.x += _push.x; P.z += _push.z;
          if (CBZ.collide) CBZ.collide(P, pr, (P.y || 0) + STEP, (P.y || 0) + 1.7);
          STATS.playerPush++;
        }
      }
    }
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) {
      for (let i = 0; i < live.length; i++) {
        const a = live[i], st = a._abody, gp = a.group.position;
        if (st.air) continue;
        if (Math.abs(gp.x - st.lx) + Math.abs(gp.z - st.lz) > 1e-4) {
          wallPass(a, shapes[i], gp.y + STEP, gp.y + st.f.H * shapes[i].s);
        }
        st.lx = gp.x; st.lz = gp.z; st.ly = gp.y;
      }
      return;
    }
    // ---- people ---------------------------------------------------------
    let lx0 = 1e9, lx1 = -1e9, lz0 = 1e9, lz1 = -1e9, hasGrounded = false;
    for (let i = 0; i < live.length; i++) {
      if (live[i]._abody.air) continue;
      const o = shapes[i];
      hasGrounded = true;
      if (o.mx - 6 < lx0) lx0 = o.mx - 6;
      if (o.mx + 6 > lx1) lx1 = o.mx + 6;
      if (o.mz - 6 < lz0) lz0 = o.mz - 6;
      if (o.mz + 6 > lz1) lz1 = o.mz + 6;
    }
    if (hasGrounded) {
      const peds = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds || [];
      const cops = CBZ.cityCops || [];
      for (let li = 0; li < 2; li++) {
        const L = li ? cops : peds;
        for (let j = 0; j < L.length; j++) {
          const p = L[j];
          if (!p || p.dead || p.inCar || p.culled || !p.pos || p._spawnHidden || p._parked) continue;
          const pp = p.pos;
          if (pp.x < lx0 || pp.x > lx1 || pp.z < lz0 || pp.z > lz1) continue;
          for (let i = 0; i < live.length; i++) {
            const o = shapes[i];
            if (live[i]._abody.air) continue;
            const ddx = pp.x - o.mx, ddz = pp.z - o.mz;
            if (ddx * ddx + ddz * ddz > 36) continue;
            if (pushPoint(live[i], o, pp.x, pp.z, pp.y || 0, 0.3, PERSON_KG, _push)) {
              pp.x += _push.x; pp.z += _push.z;
              if (p.group && p.group.position !== pp) { p.group.position.x = pp.x; p.group.position.z = pp.z; }
              STATS.pedPush++;
            }
          }
        }
      }
    }
    // ---- animals --------------------------------------------------------
    for (let i = 0; i < live.length; i++) {
      const A = shapes[i], aa = live[i];
      for (let j = i + 1; j < live.length; j++) {
        const B = shapes[j], bb = live[j];
        if (aa._afHold === bb || bb._afHold === aa || aa._afHeld === bb || bb._afHeld === aa || aa._af && aa._af.act === "down" || bb._af && bb._af.act === "down") continue;      // (teeth in it: it hangs on him)
        const mx = A.mx - B.mx, mz = A.mz - B.mz;
        const reach = A.R + B.R + A.halfL + B.halfL;
        if (mx * mx + mz * mz > reach * reach) continue;
        if (A.y1 < B.y0 || B.y1 < A.y0) continue;           // one is over the other (a jump)
        segSeg(A, B);
        let dx = _cb.x - _ca.x, dz = _cb.z - _ca.z, d = Math.hypot(dx, dz);
        const min = A.R + B.R;
        if (d >= min) continue;
        if (d < 1e-5) { dx = -A.az; dz = A.ax; d = 1; }
        // (two that are deep in each other come apart over some frames, not in one)
        const pen0 = min - d, pen = Math.min(pen0, 0.05 + pen0 * 0.22), nx = dx / d, nz = dz / d;
        const sA = B.kg / (A.kg + B.kg), sB = 1 - sA;
        const ga = pen * sA, gb = pen * sB;
        aa.group.position.x -= nx * ga; aa.group.position.z -= nz * ga;
        bb.group.position.x += nx * gb; bb.group.position.z += nz * gb;
        A.p0x -= nx * ga; A.p1x -= nx * ga; A.p0z -= nz * ga; A.p1z -= nz * ga;
        A.mx -= nx * ga; A.mz -= nz * ga;
        B.p0x += nx * gb; B.p1x += nx * gb; B.p0z += nz * gb; B.p1z += nz * gb;
        B.mx += nx * gb; B.mz += nz * gb;
        STATS.animalPush++;
      }
    }
    // a body pushed by a body must not end up in a wall
    for (let i = 0; i < live.length; i++) {
      const a = live[i], st = a._abody, gp = a.group.position;
      if (st.air) continue;
      if (Math.abs(gp.x - st.lx) + Math.abs(gp.z - st.lz) > 1e-4) {
        wallPass(a, shapes[i], gp.y + STEP, gp.y + st.f.H * shapes[i].s);
      }
      /* WHAT STOPS IT STOPS ITS LEGS (entities/moves.js has the same for people): the part of its speed that goes into
         what has pushed it back is gone. It kept all of it and came four centimetres in again with every picture. */
      const qx = gp.x - st.ix, qz = gp.z - st.iz, q = Math.hypot(qx, qz), S = a._af;
      if (q > 0.001 && q < 1) {
        const ux = qx / q, uz = qz / q;
        if (S && S.vx != null) { const v = S.vx * ux + S.vz * uz; if (v < 0) { S.vx -= ux * v; S.vz -= uz * v; } }
        if (a._pace > 0 && a.faceH != null) { const v = Math.cos(a.faceH) * ux + Math.sin(a.faceH) * uz; if (v < -0.7) a._pace *= 1 + v; }
      }
      st.lx = gp.x; st.lz = gp.z; st.ly = gp.y;
    }
  }
  CBZ.onUpdate(47.42, pass);

  // ============================================================
  //  ROUNDS: broad phase on the box, then the drawn mesh
  // ============================================================
  const _ray = new THREE.Raycaster();
  _ray.layers.enableAll();
  const _hits = [];
  const _o = new THREE.Vector3(), _e = new THREE.Vector3(), _ml = new THREE.Matrix4();
  // returns undefined (cannot judge: no body yet), null (miss) or {t, head, point}
  function ray(a, origin, dir, maxT, exact, assist) {
    if (!a || !a.group) return undefined;
    const grp = a.group, gp = grp.position;
    if (gp) {
      // Coarse world-position broad phase BEFORE fitOf() / updateMatrixWorld(true):
      // 14 m generous radius covers the largest wildlife (whale/elephant) + assist.
      const rx = gp.x - origin.x, ry = gp.y - origin.y, rz = gp.z - origin.z;
      const maxR = (maxT || 120) + 14;
      const d2 = rx * rx + ry * ry + rz * rz;
      if (d2 > maxR * maxR) return null;
      const proj = rx * dir.x + ry * dir.y + rz * dir.z;
      if (proj < -14 || proj > maxR) return null;
      const perp2 = d2 - proj * proj;
      if (perp2 > 196) return null;
    }
    const f = fitOf(a, true);
    if (!f) return undefined;
    STATS.rays++;
    const s = scaleOf(grp), as = assist || 0;
    // world sphere around the whole drawn box
    grp.updateMatrixWorld(true);
    _o.set(f.cxm, f.cym, f.czm).applyMatrix4(grp.matrixWorld);
    const rad = f.rad * s + as;
    const ox = origin.x - _o.x, oy = origin.y - _o.y, oz = origin.z - _o.z;
    const b = ox * dir.x + oy * dir.y + oz * dir.z, c = ox * ox + oy * oy + oz * oz - rad * rad;
    if (c > 0 && b > 0) return null;
    if (b * b - c < 0) return null;
    // the box, in the body's own frame (t stays in world metres: the far
    // point is transformed, not the unit direction)
    _ml.copy(grp.matrixWorld).invert();
    _o.copy(origin).applyMatrix4(_ml);
    _e.set(origin.x + dir.x * maxT, origin.y + dir.y * maxT, origin.z + dir.z * maxT).applyMatrix4(_ml);
    const pad = as / s;
    const lo = [f.bx0 - pad, f.by0 - pad, f.bz0 - pad], hi = [f.bx1 + pad, f.by1 + pad, f.bz1 + pad];
    const O = [_o.x, _o.y, _o.z], D = [_e.x - _o.x, _e.y - _o.y, _e.z - _o.z];
    let t0 = 0, t1 = 1;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(D[k]) < 1e-12) { if (O[k] < lo[k] || O[k] > hi[k]) return null; continue; }
      let u = (lo[k] - O[k]) / D[k], v = (hi[k] - O[k]) / D[k];
      if (u > v) { const w = u; u = v; v = w; }
      if (u > t0) t0 = u; if (v < t1) t1 = v;
      if (t0 > t1) return null;
    }
    if (!exact) {
      const lxh = O[0] + D[0] * t0;
      return { t: t0 * maxT, head: lxh > f.hx, point: null };
    }
    // THE MESH: THREE's own raycast on the posed body
    _ray.set(origin, dir); _ray.near = 0; _ray.far = Math.min(maxT, (t1 * maxT) + 0.05);
    _hits.length = 0;
    for (let i = 0; i < f.meshes.length; i++) {
      const me = f.meshes[i];
      if (!me.visible) continue;
      // a skinned body's bounds follow its pose: refresh before the test
      // (a beast's sphere already holds every pose of it)
      if (me.isSkinnedMesh && me.bindMode !== "detached") { me.boundingSphere = null; me.boundingBox = null; }
      try { me.raycast(_ray, _hits); } catch (e) {}
    }
    if (!_hits.length) return null;
    let best = _hits[0];
    for (let i = 1; i < _hits.length; i++) if (_hits[i].distance < best.distance) best = _hits[i];
    STATS.meshHits++;
    _o.copy(best.point).applyMatrix4(_ml);
    return { t: best.distance, head: _o.x > f.hx, point: best.point.clone() };
  }

  CBZ.animalBody = {
    ray: ray,
    fitOf: function (a) { return fitOf(a, true); },
    massOf: function (a) { const f = fitOf(a, true); return f ? f.mass * Math.pow(scaleOf(a.group), 3) : 0; },
    jumpMax: function (a) { const f = fitOf(a, true); return f ? jumpMax(a, f, scaleOf(a.group)) : 0; },
    airborne: function (a) { return !!(a && a._abody && a._abody.air); },
    jump: function (a, h) {
      const f = fitOf(a, true); if (!f || !eligible(a)) return false;
      const st = a._abody, jm = jumpMax(a, f, scaleOf(a.group));
      if (st.air || jm <= 0) return false;
      const hh = Math.min(jm, h || jm * 0.6), vy = Math.sqrt(2 * G * hh);
      const gp = a.group.position, sp = Math.hypot(st.vx, st.vz);
      st.air = true; st.vy = vy;
      if (!(st.lx === st.lx) || sp < 0.01) { st.vx = 0; st.vz = 0; }
      st.lx = gp.x; st.lz = gp.z; st.ly = gp.y; st.jumps++; STATS.jumps++;
      return true;
    },
    stats: function () { return Object.assign({}, STATS); },
  };
})();
