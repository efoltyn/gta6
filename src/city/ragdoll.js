/* ============================================================
   city/ragdoll.js — A BODY WITH NOBODY HOLDING IT UP.

   Anybody a blast, a car, a wave, a wind, a fall or a throw takes off his
   feet, in every game: ten rigid bones with a person's joints, solved against
   the ground, the walls, the cars and the other dead (THE BODY, below). The
   rig on screen is never cloned or replaced: its own parts are posed from the
   bones every frame, so wounds, soaked cloth and missing limbs ride along.
   The dead settle, freeze and lie there; the living (a car, a blast he lives
   through) are handed back to systems/bodyfall.js where they came to rest,
   blended out of the pose they landed in, and get up.

   Runs at order 25, after grapple's body step (24). A body here is `busy`
   (_phys.down) so no mover touches it, and grapple leaves its rig alone.

     CBZ.cityRagdoll(actor, point, dir, imp)   a kill: imp ~6 a pistol, ~14 a
                                               close shotgun or a car, 20-34 a blast
     CBZ.ragdollThrow(actor, {vx,vy,vz}, pt)   dead or alive, thrown at that speed
     CBZ.ragdollOut(actor, car, {pane, side, vx, vz, fit})   out of his seat by that pane, at the speed the car had
     CBZ.ragdollVelocity(actor, vx, vy, vz)    more speed for a body already here
     CBZ.playerRagdoll(playerActor, ...)       your own body, in any mode
     CBZ.ragdollDie(actor, {zone, point, dir, imp})   killed where he stood: he
                                               goes down on his own legs, or with
                                               his strings cut (DYING ON HIS FEET)
   Nobody is thrown by a bullet; a close shotgun is a shove.

   PINNING (CBZ.ragdollPin/ragdollUnpin/ragdollPinned): one place on the body
   is held at a world position something else owns — a jaw, a hand, a hook —
   and the rest whips off it: the difference between a corpse being carried
   and a corpse being SHAKEN.

   WATER (CBZ.CONFIG.RAGDOLL_BUOYANCY): a body in the sea floats low and
   splayed and goes where the current goes. A no-op on land.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const rigWorld = function (o) { if (CBZ.rigWorld) CBZ.rigWorld(o); else o.updateMatrixWorld(true); };      // (core/matrixskip.js)
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  // bodies solving at once (what one costs: tools/ragdoll-settle-check.mjs prints
  // it; a settled one costs nothing). The ceiling is for a mass-casualty second.
  const PHONE = CBZ.deviceClass === "phone";
  const PHONE_SOLVE = 3;
  function MAX_ACTIVE() {
    // A SPECTATOR PAGE IS NOT THE CITY. games/battle.html watches two armies
    // from a flying camera: whole ranks go down in the same second and every
    // body this refuses falls back to a canned plank topple. Callers raise the
    // CEILING; the number stays derived from the live quality tier otherwise.
    const c = CBZ.CONFIG.RAGDOLL_ACTIVE;
    /* A PHONE SOLVES THE FEW YOU ARE LOOKING AT. It used to take twelve and
       stop stepping when four milliseconds were gone, so a crowd blown up
       together fell in slow motion. The nearest few are thrown for real; the
       rest take the cheap fall (grapple.js, bodyfall.js), which ends lying on
       the same floor in the same kind of heap (start, below: who gets one). */
    if (PHONE) return c > 0 ? Math.min(c | 0, PHONE_SOLVE) : PHONE_SOLVE;
    if (c > 0) return c | 0;
    return CBZ.qScale ? CBZ.qScale(18, 44) : 32;
  }
  // total slots incl. frozen corpses still holding pose. Grown lazily (see
  // pool()) so raising the ceiling costs nothing until the bodies arrive.
  function POOL_N() {
    const p = CBZ.CONFIG.RAGDOLL_POOL;
    return (p > 0) ? Math.min(320, p | 0) : (PHONE ? 40 : 110);
  }
  // only kills this close to the camera get the flop. A page that flies its
  // camera OVER the fight rather than standing in it legitimately wants this
  // wider — CBZ.CONFIG.RAGDOLL_RANGE is that dial, in metres.
  function RANGE2() {
    const r = CBZ.CONFIG.RAGDOLL_RANGE;
    return ((r > 0) ? +r : 85) ** 2;
  }
  const SLEEP_T = 0.2, SLEEP_D = 0.006;   // no part of him has gone 6 mm in a fifth of a second: he is at rest
  const MAX_LIFE = 7;         // hard cap on solve time (safety)
  // people fall at the tuned gameplay rate; the one definition is CBZ.PHYS
  // (systems/debris.js), read at runtime with the same default
  function GRAV() { return (CBZ.PHYS && CBZ.PHYS.G_ACTOR) || (CBZ.TUNE && CBZ.TUNE.gravity) || 22; }

  // ---- WATER -----------------------------------------------------------------
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.RAGDOLL_BUOYANCY == null) CFG.RAGDOLL_BUOYANCY = true;

  /* ---- WHO IS ALLOWED A REAL BODY (CBZ.CONFIG.RAGDOLL_ANY_MODE) -----------
     This file tested `CBZ.game.mode === "city"` in two places and refused
     everything else. That gate was never about the SOLVER — 13 points, sticks,
     joint limits and a ground clamp have no opinion about which mode is
     running — it was about scope on the day it shipped, when the city was the
     only thing with peds to kill. The cost of leaving it in is that every
     other page with human bodies keeps a canned topple forever:
     games/battle.html watches up to a thousand men die and every one of them
     fell like a plank, rotating rigidly about one axis, while the animals
     standing next to them (systems/quadruped_ragdoll.js, which copied THIS
     file's method) folded properly.

     So the gate becomes a capability the page opts into rather than a name it
     has to be called. Default OFF: every existing mode reads exactly as it
     did, and nothing starts solving bodies because a mode string happened to
     change. A page that wants real corpses says so in one line. */
  if (CFG.RAGDOLL_ANY_MODE == null) CFG.RAGDOLL_ANY_MODE = false;
  function allowed() {
    if (CBZ.CONFIG.RAGDOLL_ANY_MODE === true) return true;
    return !!(CBZ.game && CBZ.game.mode === "city");
  }
  function buoyOn() { return CBZ.CONFIG.RAGDOLL_BUOYANCY !== false; }
  const FLOAT_BAND = 1.6;    // pelvis this close to the surface = floating, not sunk

  // ---- PIN: which mass points a named grab holds ----------------------------
  // "torso"/"hips" hold BOTH points of the pair and are moved together, so the
  // pair keeps its own rest separation and the sticks never fight the hold.
  const PIN_PTS = {
    head: [0], torso: [1, 2], hips: [3, 4],
    la: [7], ra: [8], ll: [11], rl: [12],       // hands and feet — what a jaw actually closes on
  };
  const PIN_MAX = 8;         // seconds, hard safety cap: a pin can never own a body forever

  /* how thick he is at each point, in metres on an adult (scaled by s.k, his hip
     height over an adult's): what walls, cars and other bodies stop at. The
     floor uses his real measured surface instead (contacts). */
  // head, shoulders, hips, elbows, hands, knees, feet
  const RAD = [0.12, 0.12, 0.12, 0.13, 0.13, 0.06, 0.06, 0.055, 0.055, 0.08, 0.08, 0.08, 0.08];
  const HIP_Y = 0.865;       // an adult's hip height, m (character.js)
  // Capsule segments & mesh-fitted radii (metres on an adult, scaled by sk) for
  // 3D corpse-vs-corpse collision so stacked bodies rest flush without gaps or clipping
  const CAP_RAD = [0.105, 0.105, 0.105, 0.115, 0.115, 0.05, 0.05, 0.045, 0.045, 0.07, 0.07, 0.055, 0.055];
  const BODY_CAPS = [
    [1, 0], [2, 0], [1, 3], [2, 4], [1, 2], [3, 4],
    [1, 5], [5, 7], [2, 6], [6, 8], [3, 9], [9, 11], [4, 10], [10, 12],
  ];

  /* ================================================================
     THE BODY: ten rigid bones, not thirteen beads on sticks.

     What was here was a verlet skeleton: points held apart by distances. It
     could not say "a knee is a hinge" or "a thigh does not turn 180 degrees in
     its socket", so those were patched on as spacers sized from a constant
     times hip height; the day the body got its real proportions (1db61bfc2)
     three of them asked for distances nobody has standing up (head to hip
     0.91 m on a man where it is 0.76), and every thrown body wrung itself
     round on the floor for the full seven seconds of its life
     (tools/bodyfall-check.mjs: 80 failures, 700 degrees of floor spin).

     Now: trunk, head, two upper arms, two forearms, two thighs, two shins.
     Each has a mass, an inertia, a position and an orientation; each joint is
     a pin (the bones never come apart, so an arm cannot stretch) with the
     range a person has in it; the floor meets the body's own measured
     surface with friction; and what a muscle does is a torque that lets go.
     Solved by extended position-based dynamics (Mueller et al. 2020,
     "Detailed Rigid Body Simulation with XPBD"): small substeps, one pass
     each, every correction shared by the two bones by their masses, so it
     cannot pump energy and it cannot make a body turn by itself.

     EVERY SIZE IS MEASURED off the rig in front of it, in world space, in the
     pose he is in: a child, a heavy man, a man already prone or mid-stride.

     The thirteen points (s.p, s.q) are still here, because the walls, the
     cars (city/carstrike.js), a jaw or a medic holding him (PIN) and other
     corpses all meet a body at its joints. They are written from the bones
     each half step, those systems push the points as they always did, and
     what they did to a point is handed back to the bone that owns it
     (pushPoints): a shove where it was shoved.
     ================================================================ */
  const NB = 10, NJ = 9;
  const TRK = 0, HED = 1, SHN = 8;                                 // 2,3 upper arms  4,5 forearms  6,7 thighs  8,9 shins (pairs: rig +x, -x for arms; -x, +x for legs)
  const JP = [0, 0, 0, 2, 3, 0, 0, 6, 7], JC = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const NECK = 0, SHOULDER = 1, ELBOW = 2, HIP = 3, KNEE = 4;
  const JK = [NECK, SHOULDER, SHOULDER, ELBOW, ELBOW, HIP, HIP, KNEE, KNEE];
  const JS = [0, 1, -1, 1, -1, -1, 1, -1, 1];                // which side of him (+1 = the rig's +x)
  const PB = [1, 0, 0, 0, 0, 2, 3, 4, 5, 6, 7, 8, 9];        // point -> the bone it is a place on
  const MASS = [37, 5, 2.3, 2.3, 2.0, 2.0, 7.6, 7.6, 4.4, 4.4];   // kg, an adult (hands with the forearm, feet with the shin)
  // the most a relaxed joint resists, and a living man's hold, N m
  const SLACK = [1.6, 1.6, 0.8, 4, 2.2], HOLD = [24, 34, 22, 130, 90];
  // relaxed flexion a limp joint rests near: [flex, out] by kind
  const EASE = [[0.10, 0], [0.10, 0.22], [0.42, 0], [0.16, 0.10], [0.28, 0]];
  // the longest substep, s: with something to hit, in clear air, lying still
  const HMAX = 1 / 350, HAIR = 1 / 118, HLIE = 1 / 236;
  const FOOT_SLACK = 0.5;                                    // a loose ankle points the toes this far (rad)

  const O = new Float64Array(3);                             // the scratch vector every helper below answers in (an array: a shared number is a new object every time it is written)
  function turn(q, b, x, y, z) {                             // q * v
    const i = b * 4, qx = q[i], qy = q[i + 1], qz = q[i + 2], qw = q[i + 3];
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    O[0] = x + qw * tx + qy * tz - qz * ty; O[1] = y + qw * ty + qz * tx - qx * tz; O[2] = z + qw * tz + qx * ty - qy * tx;
  }
  function back(q, b, x, y, z) {                             // q^-1 * v
    const i = b * 4, qx = -q[i], qy = -q[i + 1], qz = -q[i + 2], qw = q[i + 3];
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    O[0] = x + qw * tx + qy * tz - qz * ty; O[1] = y + qw * ty + qz * tx - qx * tz; O[2] = z + qw * tz + qx * ty - qy * tx;
  }
  // I^-1 * v, world, off the bone's matrix (inertias, below: refreshed every substep)
  function invI(s, b, x, y, z) {
    const W = s.iw, i = b * 6;
    O[0] = W[i] * x + W[i + 1] * y + W[i + 2] * z; O[1] = W[i + 1] * x + W[i + 3] * y + W[i + 4] * z; O[2] = W[i + 2] * x + W[i + 4] * y + W[i + 5] * z;
  }
  function inertias(s) {
    const q = s.r, I = s.ii, W = s.iw;
    for (let b = 0; b < NB; b++) {
      const k = b * 4, n = 1 / Math.sqrt(q[k] * q[k] + q[k + 1] * q[k + 1] + q[k + 2] * q[k + 2] + q[k + 3] * q[k + 3]);
      const x = (q[k] *= n), y = (q[k + 1] *= n), z = (q[k + 2] *= n), w = (q[k + 3] *= n);
      const a = 1 - 2 * (y * y + z * z), c = 2 * (x * y - w * z), d = 2 * (x * z + w * y);
      const e = 2 * (x * y + w * z), f = 1 - 2 * (x * x + z * z), g = 2 * (y * z - w * x);
      const h = 2 * (x * z - w * y), i = 2 * (y * z + w * x), j = 1 - 2 * (x * x + y * y);
      const A = I[b * 3], B = I[b * 3 + 1], C = I[b * 3 + 2], o = b * 6;
      W[o] = a * a * A + c * c * B + d * d * C; W[o + 1] = a * e * A + c * f * B + d * g * C; W[o + 2] = a * h * A + c * i * B + d * j * C;
      W[o + 3] = e * e * A + f * f * B + g * g * C; W[o + 4] = e * h * A + f * i * B + g * j * C; W[o + 5] = h * h * A + i * i * B + j * j * C;
    }
  }
  function spinBy(q, b, x, y, z) {                           // turn a bone by the small rotation vector (x, y, z); inertias() keeps it a unit
    const l = x * x + y * y + z * z;
    if (l > 0.16) { const k = 0.4 / Math.sqrt(l); x *= k; y *= k; z *= k; }
    const i = b * 4, a = q[i], c = q[i + 1], d = q[i + 2], w = q[i + 3];
    x *= 0.5; y *= 0.5; z *= 0.5;
    q[i] = a + x * w + y * d - z * c; q[i + 1] = c - x * d + y * w + z * a; q[i + 2] = d + x * c - y * a + z * w; q[i + 3] = w - x * a - y * c - z * d;
  }
  // how much a point r of bone b gives along the unit direction n (1/kg)
  function give(s, b, rx, ry, rz, nx, ny, nz) {
    const cx = ry * nz - rz * ny, cy = rz * nx - rx * nz, cz = rx * ny - ry * nx;
    invI(s, b, cx, cy, cz);
    return s.im[b] + O[0] * cx + O[1] * cy + O[2] * cz;
  }
  // push a point r of bone b by `l` along n (positions)
  function shift(s, b, rx, ry, rz, nx, ny, nz, l) {
    const i = b * 3, m = s.im[b] * l, x = s.x;
    x[i] += nx * m; x[i + 1] += ny * m; x[i + 2] += nz * m;
    invI(s, b, (ry * nz - rz * ny) * l, (rz * nx - rx * nz) * l, (rx * ny - ry * nx) * l);
    spinBy(s.r, b, O[0], O[1], O[2]);
  }
  // ..and the same as an impulse (velocities)
  function shove(s, b, rx, ry, rz, nx, ny, nz, j) {
    const i = b * 3, m = s.im[b] * j, v = s.v, w = s.w;
    v[i] += nx * m; v[i + 1] += ny * m; v[i + 2] += nz * m;
    invI(s, b, (ry * nz - rz * ny) * j, (rz * nx - rx * nz) * j, (rx * ny - ry * nx) * j);
    w[i] += O[0]; w[i + 1] += O[1]; w[i + 2] += O[2];
  }

  /* ---- MEASURE HIM: joints, bones, and the surface he lies on ---- */
  const _mq = new THREE.Quaternion(), _mp = new THREE.Vector3(), _ms = new THREE.Vector3(), _mv = new THREE.Vector3(), _bx = new THREE.Box3();
  function nodeQuat(o, q, b) { o.matrixWorld.decompose(_mp, _mq, _ms); const i = b * 4; q[i] = _mq.x; q[i + 1] = _mq.y; q[i + 2] = _mq.z; q[i + 3] = _mq.w; }
  /* the box a node's own meshes fill, in the node's frame, in metres. Once per
     rig: a rig's clothes and size do not change while he falls. */
  function nodeBox(node, stop, out) {
    const m = _bm.copy(node.matrixWorld).invert();
    node.matrixWorld.decompose(_mp, _mq, _ms);
    out.makeEmpty();
    const st = [node];
    while (st.length) {
      const o = st.pop();
      if (o !== node && stop.indexOf(o) >= 0) continue;
      if (o.visible === false) continue;
      if (o.isMesh && !o.isInstancedMesh && o.geometry && o.geometry.attributes.position && !(o.userData && (o.userData.hairStyle || o.userData.cgGear))) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const bb = o.geometry.boundingBox;
        if (Number.isFinite(bb.min.x)) {
          _bm2.multiplyMatrices(m, o.matrixWorld);
          for (let k = 0; k < 8; k++) { _mv.set(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z).applyMatrix4(_bm2); out.expandByPoint(_mv); }
        }
      }
      for (let k = 0; k < o.children.length; k++) st.push(o.children[k]);
    }
    out.min.multiply(_ms); out.max.multiply(_ms);
    return out;
  }
  /* how thick he is in front of and behind the line from his hips to his shoulders: at the seat, the belly, the chest */
  const _da = new THREE.Vector3(), _db = new THREE.Vector3(), DEPTH_AT = [-0.05, 0.10, 0.28, 0.50, 0.68, 0.90];
  function depths(ch, stop, D) {
    const P = ch.parts, F = D.fz = [0, 0, 0], B = D.rz = [0, 0, 0], m = _bm.copy(ch.body.matrixWorld).invert();
    ch.body.matrixWorld.decompose(_mp, _mq, _ms);
    const mid = (a, b, o) => o.setFromMatrixPosition(a.matrixWorld).add(_mv.setFromMatrixPosition(b.matrixWorld)).multiplyScalar(0.5).applyMatrix4(m);
    mid(P.ll, P.rl, _da); mid(P.la, P.ra, _db);
    const y0 = _da.y, h = _db.y - y0, z0 = _da.z, dz = _db.z - z0, wx = D.wide * 0.75 / _ms.x;
    D.lean = 0; if (!(h > 0.05)) return; D.lean = cl(dz * _ms.z, -0.08, 0.08);
    const st = [ch.body];
    while (st.length) {
      const o = st.pop(), pos = o.isMesh && !o.isInstancedMesh && o.geometry && o.geometry.attributes.position;
      if ((o !== ch.body && stop.indexOf(o) >= 0) || o.visible === false) continue;
      if (pos && pos.count < 30000 && !(o.userData && (o.userData.hairStyle || o.userData.cgGear))) {
        const e = _bm2.multiplyMatrices(m, o.matrixWorld).elements;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), t = (e[1] * x + e[5] * y + e[9] * z + e[13] - y0) / h;
          if (t < DEPTH_AT[0] || t > DEPTH_AT[5] || Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) > wx) continue;
          const k = t < DEPTH_AT[1] ? 0 : t > DEPTH_AT[2] && t < DEPTH_AT[3] ? 1 : t > DEPTH_AT[4] ? 2 : -1; if (k < 0) continue;
          const d = (e[2] * x + e[6] * y + e[10] * z + e[14] - z0 - dz * t) * _ms.z;
          if (d > F[k]) F[k] = d; if (-d > B[k]) B[k] = -d;
        }
      }
      for (let k = 0; k < o.children.length; k++) st.push(o.children[k]);
    }
  }
  const _bm = new THREE.Matrix4(), _bm2 = new THREE.Matrix4();
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  // which body he is wearing: the one of the distance gives way to his own as you come near
  function bodyKey(ch) {
    let k = 7; const L = ch.body.children;
    for (let i = 0; i < L.length; i++) { const o = L[i]; if (o.isMesh && o.geometry && o.visible !== false) k = (k * 31 + o.geometry.id) | 0; }
    return k;
  }
  /* (once for life, and the first time anybody asked: before his joints had been put anywhere, shoulders and hips all in one
     point. Everybody but you was taken for 26 cm deep from the middle to the front, and lay twelve centimetres above the street.) */
  function measure(ch) {
    const key = bodyKey(ch);
    if (ch._ragDim && ch._ragDim.key === key) return ch._ragDim;
    (ch.group || ch.body).updateWorldMatrix(true, true);
    const P = ch.parts, L = ch.low, stop = [ch.neck, P.la, P.ra, P.ll, P.rl, L.la, L.ra, L.ll, L.rl, P.ll.userData.foot, P.rl.userData.foot];
    const D = ch._ragDim = { key: key };
    const half = (b, a) => (a === "x" ? (b.max.x - b.min.x) : (b.max.z - b.min.z)) * 0.5;
    nodeBox(ch.body, stop, _bx);
    D.front = cl(_bx.max.z || 0.13, 0.06, 0.26); D.rear = cl(-_bx.min.z || 0.12, 0.06, 0.26); D.wide = cl(half(_bx, "x") || 0.2, 0.08, 0.34);
    depths(ch, stop, D);
    for (let k = 0; k < 3; k++) { D.fz[k] = D.fz[k] > 0.03 ? Math.min(D.fz[k], 0.3) : D.front; D.rz[k] = D.rz[k] > 0.03 ? Math.min(D.rz[k], 0.3) : D.rear; }
    D.front = Math.max(D.fz[0], D.fz[1], D.fz[2]); D.rear = Math.max(D.rz[0], D.rz[1], D.rz[2]);
    // his skull, middle and half sizes in his head's frame. From its own points: the box round it is the shader's, three times as large
    const hd = ch.head || P.head, hp = hd && hd.isMesh && hd.geometry.attributes.position;
    if (hp && hp.count < 30000) {
      const w = hd.getWorldScale(_ms).x; let x1 = 0, y1 = -9, z0 = 9, z1 = -9;
      for (let i = 0; i < hp.count; i++) { const z = hp.getZ(i); x1 = Math.max(x1, Math.abs(hp.getX(i))); y1 = Math.max(y1, hp.getY(i)); if (z < z0) z0 = z; if (z > z1) z1 = z; }
      const hz = cl((z1 - z0) * w * 0.48, 0.07, 0.13);
      D.skull = [0, y1 * w - 0.11, (z0 + z1) * w / 2, cl(x1 * w * 0.84, 0.05, 0.11), 0.11, hz];
    }
    nodeBox(P.la, stop, _bx); D.arm = cl(Math.min(half(_bx, "x"), half(_bx, "z")) * 0.8 || 0.05, 0.025, 0.08);
    nodeBox(L.la, stop, _bx); D.fore = cl(Math.min(half(_bx, "x"), half(_bx, "z")) * 0.55 || 0.04, 0.02, 0.06);
    nodeBox(P.ll, stop, _bx); D.thigh = cl(half(_bx, "x") * 0.82 || 0.07, 0.035, 0.12);
    nodeBox(L.ll, stop, _bx); D.shin = cl(half(_bx, "x") * 0.75 || 0.05, 0.03, 0.09);
    const f = P.ll.userData.foot;
    if (f) { nodeBox(f, [], _bx); D.toe = cl(_bx.max.z || 0.18, 0.06, 0.26); D.heel = cl(-_bx.min.z || 0.08, 0.02, 0.14); D.sole = cl(-_bx.min.y || 0.07, 0.03, 0.12); }
    else { D.toe = 0.18; D.heel = 0.08; D.sole = 0.07; }
    return D;
  }
  CBZ.bodyDims = measure;
  // where he touches the world: [bone, x, y, z in the bone's frame, radius, grip]
  const NC = 42;                                             // (30, and twelve between them for rough ground)
  function contacts(s, D, sy) {
    const C = s.cl, B = s.cb, R = s.cr, M = s.cm; let n = 0;
    const put = (b, x, y, z, r, mu) => { B[n] = b; C[n * 3] = x; C[n * 3 + 1] = y; C[n * 3 + 2] = z; R[n] = r; M[n] = mu; n++; };
    const o = s.com0;                                       // the trunk's mass centre above its hips
    const chest = sy * 0.80 - o, seat = -0.01 - o, w = D.wide * 0.5, r = 0.05 * s.k;
    for (const sg of [-1, 1]) {
      put(TRK, sg * w, chest, D.fz[2] + D.lean * 0.8 - r, r, 0.75); put(TRK, sg * w, chest, -D.rz[2] + D.lean * 0.8 + r, r, 0.75);
      put(TRK, sg * w * 0.8, seat, D.fz[0] - r, r, 0.75); put(TRK, sg * w * 0.8, seat, -D.rz[0] + r, r, 0.75);
      put(TRK, sg * (D.wide - 0.07 * s.k), sy - o, 0, 0.07 * s.k, 0.75);      // the points of the shoulders
      put(TRK, sg * D.wide * 0.55, -o, 0, 0.075 * s.k, 0.75);                 // ..and of the hips
    }
    put(TRK, 0, sy - o + 0.02 * s.k, -0.035 * s.k, 0.075 * s.k, 0.75);         // the nape: sat against a wall, it is what meets it
    put(HED, 0, 0.025 * s.k, 0.030 * s.k, s.headR, 0.7);                      // the brow, and the back of his head with the hair on it (a head is longer than it is wide)
    put(HED, 0, 0.030 * s.k, -0.034 * s.k, s.headR, 0.7);
    put(HED, 0, -0.06 * s.k, 0.05 * s.k, 0.055 * s.k, 0.7);                   // the chin
    for (let k = 0; k < 2; k++) {
      const L = s.len;
      put(2 + k, 0, L[2 + k] * 0.5 - 0.02 * s.k, 0, D.arm * 1.15, 0.7);       // the shoulder's cap
      put(2 + k, 0, -L[2 + k] * 0.5, 0, D.arm, 0.7);                          // elbow
      s.hc[k] = n; put(4 + k, s.pl[(7 + k) * 3], s.pl[(7 + k) * 3 + 1], s.pl[(7 + k) * 3 + 2], D.fore * 1.45, 0.6);   // the hand
      put(6 + k, 0, -L[6 + k] * 0.5, 0, D.thigh, 0.75);                       // knee
      s.tc[k] = n; put(8 + k, 0, 0, 0, Math.min(D.sole, 0.05 * s.k), 0.9); put(8 + k, 0, 0, 0, Math.min(D.sole, 0.05 * s.k), 0.9);
      footAt(s, D, k);
    }
    s.nb = s.nc = n;
    /* OVER A STEP'S EDGE HE IS HELD BY HIS MIDDLE. Knee and heel each on a tread, the nosing between them stood
       fifteen centimetres up inside his shin: a limb touched the world at its two ends and nowhere else, and that is
       all a level street asks. These are only looked at where the ground under him is not one plane (floorScan). */
    const mid = sy * 0.4 - o;
    for (let k = 0; k < 2; k++) {
      put(6 + k, 0, 0, 0, D.thigh, 0.75); put(8 + k, 0, 0, 0, D.shin, 0.75); put(4 + k, 0, 0, 0, D.fore, 0.6); put(2 + k, 0, 0, 0, D.arm, 0.7);
      put(TRK, (k ? w : -w), mid, D.fz[1] + D.lean * 0.4 - r, r, 0.75); put(TRK, (k ? w : -w), mid, -D.rz[1] + D.lean * 0.4 + r, r, 0.75);
    }
    s.nf = n; s.rough = false;
  }
  /* THE ANKLE IS A LOOSE HINGE between the shin and the shoe: with nothing under
     it the toes hang away; the floor under the sole folds it flat, the floor
     over the instep (face down) points it, as far as a shoe lets it go. A shoe
     is as wide as it is high: two balls of it, heel and toe. */
  function footAt(s, D, k) {
    const i = s.tc[k] * 3, p = (11 + k) * 3, L = s.pl, C = s.cl, a = s.ft[k], c = Math.cos(a), t = Math.sin(a);
    const rr = s.cr[s.tc[k]], y0 = -D.sole + rr, hz = -D.heel + rr, tz = D.toe - rr;
    C[i] = L[p]; C[i + 1] = L[p + 1] + y0 * c - hz * t; C[i + 2] = L[p + 2] + hz * c + y0 * t;
    C[i + 3] = L[p]; C[i + 4] = L[p + 1] + y0 * c - tz * t; C[i + 5] = L[p + 2] + tz * c + y0 * t;
  }
  const SHOE_EDGE = 0.04;                                    // m, from the ball's side to the sole's
  const ANKLE_UP = -0.35, ANKLE_DOWN = 0.7;                  // rad: footwear.js's own flex

  const _w = new Float64Array(39);
  function seedFromRig(s, ch, grp) {
    const P = ch.parts, L = ch.low || {}, S = ch.sockets || {};
    if (!P || !P.la || !P.ra || !P.ll || !P.rl || !L.la || !L.ra || !L.ll || !L.rl || !ch.neck || !ch.head || !ch.body) return false;
    rigWorld(grp);
    const src = [ch.head, P.la, P.ra, P.ll, P.rl, L.la, L.ra, S.leftHand || L.la, S.rightHand || L.ra, L.ll, L.rl, P.ll.userData.foot || L.ll, P.rl.userData.foot || L.rl];
    for (let i = 0; i < 13; i++) {
      const e = src[i].matrixWorld.elements;
      if (!(Number.isFinite(e[12]) && Number.isFinite(e[13]) && Number.isFinite(e[14]))) return false;
      _w[i * 3] = e[12]; _w[i * 3 + 1] = e[13]; _w[i * 3 + 2] = e[14];
    }
    const nodes = [ch.body, ch.neck, P.la, P.ra, L.la, L.ra, P.ll, P.rl, L.ll, L.rl];
    for (let b = 0; b < NB; b++) nodeQuat(nodes[b], s.r, b);
    const D = measure(ch), x = s.x, len = s.len;
    const hx = (_w[9] + _w[12]) * 0.5, hy = (_w[10] + _w[13]) * 0.5, hz = (_w[11] + _w[14]) * 0.5;
    const sx = (_w[3] + _w[6]) * 0.5, syy = (_w[4] + _w[7]) * 0.5, sz = (_w[5] + _w[8]) * 0.5;
    const spine = Math.hypot(sx - hx, syy - hy, sz - hz);
    if (!(spine > 0.05 && spine < 3)) return false;
    // the trunk's mass centre, on the line of the spine
    s.com0 = spine * 0.46;
    turn(s.r, TRK, 0, s.com0, 0);
    x[0] = hx + O[0]; x[1] = hy + O[1]; x[2] = hz + O[2];
    x[3] = _w[0]; x[4] = _w[1]; x[5] = _w[2];
    const limb = (b, i, j) => { for (let c = 0; c < 3; c++) x[b * 3 + c] = (_w[i * 3 + c] + _w[j * 3 + c]) * 0.5; len[b] = Math.max(0.05, Math.hypot(_w[i * 3] - _w[j * 3], _w[i * 3 + 1] - _w[j * 3 + 1], _w[i * 3 + 2] - _w[j * 3 + 2])); };
    limb(2, 1, 5); limb(3, 2, 6); limb(4, 5, 7); limb(5, 6, 8); limb(6, 3, 9); limb(7, 4, 10); limb(8, 9, 11); limb(9, 10, 12);
    len[0] = spine; len[1] = 0.2 * s.k;
    // each point as a place on its bone, and each joint as a place on two
    const local = (b, wx, wy, wz) => back(s.r, b, wx - x[b * 3], wy - x[b * 3 + 1], wz - x[b * 3 + 2]);
    for (let i = 0; i < 13; i++) { local(PB[i], _w[i * 3], _w[i * 3 + 1], _w[i * 3 + 2]); s.pl[i * 3] = O[0]; s.pl[i * 3 + 1] = O[1]; s.pl[i * 3 + 2] = O[2]; }
    for (let n = 0; n < 2; n++) {                            // the creases of his wrists, and how big his hands are
      const cap = handOf(s, n, ch); if (!cap) continue;
      const m = cap.matrixWorld.elements; local(4 + n, m[12], m[13], m[14]); s.hp.set(O, n * 4); s.hp[n * 4 + 3] = Math.hypot(m[0], m[1], m[2]);
    }
    const e = ch.neck.matrixWorld.elements, at = [null, 1, 2, 5, 6, 3, 4, 9, 10];
    for (let j = 0; j < NJ; j++) {
      const wx = j ? _w[at[j] * 3] : e[12], wy = j ? _w[at[j] * 3 + 1] : e[13], wz = j ? _w[at[j] * 3 + 2] : e[14];
      local(JP[j], wx, wy, wz); s.ja[j * 6] = O[0]; s.ja[j * 6 + 1] = O[1]; s.ja[j * 6 + 2] = O[2];
      local(JC[j], wx, wy, wz); s.ja[j * 6 + 3] = O[0]; s.ja[j * 6 + 4] = O[1]; s.ja[j * 6 + 5] = O[2];
    }
    // mass and inertia, by his size
    const m3 = s.k * s.k * s.k;
    for (let b = 0; b < NB; b++) {
      const m = Math.max(0.5, MASS[b] * m3), l = b === TRK ? spine * 1.35 : b === HED ? 0.24 * s.k : len[b] * (b === 4 || b === 5 ? 1.25 : 1);
      const rx = b === TRK ? D.wide : b === HED ? 0.095 * s.k : b < 4 ? D.arm : b < 6 ? D.fore : b < 8 ? D.thigh : D.shin * 1.2;
      const rz = b === TRK ? (D.front + D.rear) * 0.5 : rx;
      const across = m * (l * l / 12 + rz * rz / 4), acrossZ = m * (l * l / 12 + rx * rx / 4);
      const round = Math.max(m * (rx * rx + rz * rz) / 4, 0.22 * across);       // (a bone thinner than this rolls faster than a substep can follow)
      s.im[b] = 1 / m; s.ii[b * 3] = 1 / across; s.ii[b * 3 + 1] = 1 / round; s.ii[b * 3 + 2] = 1 / acrossZ;
    }
    s.headR = 0.095 * s.k;
    inertias(s);
    s.v.fill(0); s.w.fill(0); s.xo.set(x); s.ro.set(s.r);
    s.ft[0] = P.ll.userData.foot ? cl(P.ll.userData.foot.rotation.x, ANKLE_UP, ANKLE_DOWN) : 0; s.ft[1] = P.rl.userData.foot ? cl(P.rl.userData.foot.rotation.x, ANKLE_UP, ANKLE_DOWN) : 0;
    s.dim = D; s.fresh = true; s.tolN = 0;
    contacts(s, D, spine);
    pullPoints(s, 0);
    s.q.set(s.p);
    return true;
  }

  /* ---- THE POINTS, OUT AND BACK ---- */
  function pullPoints(s, hh) {
    const p = s.p, q = s.q, x = s.x, v = s.v, w = s.w, L = s.pl;
    for (let i = 0; i < 13; i++) {
      const b = PB[i], c = b * 3, k = i * 3;
      turn(s.r, b, L[k], L[k + 1], L[k + 2]);
      const rx = O[0], ry = O[1], rz = O[2];
      p[k] = x[c] + rx; p[k + 1] = x[c + 1] + ry; p[k + 2] = x[c + 2] + rz;
      if (hh > 0) {
        q[k] = p[k] - (v[c] + w[c + 1] * rz - w[c + 2] * ry) * hh;
        q[k + 1] = p[k + 1] - (v[c + 1] + w[c + 2] * rx - w[c] * rz) * hh;
        q[k + 2] = p[k + 2] - (v[c + 2] + w[c] * ry - w[c + 1] * rx) * hh;
      }
    }
  }
  // what a wall, a car, a jaw or another body did to the points since `was` (p) and `wasQ`
  function pushPoints(s, hh) {
    const p = s.p, q = s.q, P0 = s.pw, Q0 = s.qw, x = s.x, v = s.v, w = s.w, L = s.pl;
    let any = false;
    for (let it = 0; it < 2; it++) for (let i = 0; i < 13; i++) {
      const k = i * 3;
      if (Math.abs(p[k] - P0[k]) + Math.abs(p[k + 1] - P0[k + 1]) + Math.abs(p[k + 2] - P0[k + 2]) < 1e-6) continue;
      const b = PB[i], c = b * 3;
      turn(s.r, b, L[k], L[k + 1], L[k + 2]);
      const rx = O[0], ry = O[1], rz = O[2];
      let nx = p[k] - x[c] - rx, ny = p[k + 1] - x[c + 1] - ry, nz = p[k + 2] - x[c + 2] - rz;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 1e-6) continue;
      nx /= l; ny /= l; nz /= l;
      shift(s, b, rx, ry, rz, nx, ny, nz, l / give(s, b, rx, ry, rz, nx, ny, nz));
      any = true;
    }
    if (hh > 0) for (let i = 0; i < 13; i++) {
      const k = i * 3;
      let dx = (p[k] - q[k]) - (P0[k] - Q0[k]), dy = (p[k + 1] - q[k + 1]) - (P0[k + 1] - Q0[k + 1]), dz = (p[k + 2] - q[k + 2]) - (P0[k + 2] - Q0[k + 2]);
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l < 1e-6) continue;
      const b = PB[i], c = b * 3;
      turn(s.r, b, L[k], L[k + 1], L[k + 2]);
      const rx = O[0], ry = O[1], rz = O[2];
      // the velocity that point was told to have, less what it has now
      const tx = (p[k] - q[k]) / hh - (v[c] + w[c + 1] * rz - w[c + 2] * ry), ty = (p[k + 1] - q[k + 1]) / hh - (v[c + 1] + w[c + 2] * rx - w[c] * rz), tz = (p[k + 2] - q[k + 2]) / hh - (v[c + 2] + w[c] * ry - w[c + 1] * rx);
      dx /= l; dy /= l; dz /= l;
      const t = tx * dx + ty * dy + tz * dz;
      if (t <= 0) continue;                                  // an earlier point of the same bone has done it already
      shove(s, b, rx, ry, rz, dx, dy, dz, Math.min(t, l / hh) / give(s, b, rx, ry, rz, dx, dy, dz));
      any = true;
    }
    return any;
  }

  /* ---- ONE JOINT ---- */
  // turn the child against the parent by the world rotation (x, y, z); `most` caps the impulse (a torque x h^2), `soft` is 1/(stiffness x h^2)
  function bend(s, P, C, x, y, z, soft, most) {
    const a = Math.sqrt(x * x + y * y + z * z);
    if (a < 1e-6) return;
    x /= a; y /= a; z /= a;
    invI(s, P, x, y, z); const wp = O[0] * x + O[1] * y + O[2] * z;
    invI(s, C, x, y, z); const wc = O[0] * x + O[1] * y + O[2] * z;
    let l = a / (wp + wc + soft);
    if (most > 0 && l > most) l = most;
    invI(s, C, x * l, y * l, z * l); spinBy(s.r, C, O[0], O[1], O[2]);
    invI(s, P, -x * l, -y * l, -z * l); spinBy(s.r, P, O[0], O[1], O[2]);
  }
  const _rq = [0, 0, 0, 0];
  function relQuat(q, P, C) {                                // qP^-1 * qC
    const i = P * 4, j = C * 4, ax = -q[i], ay = -q[i + 1], az = -q[i + 2], aw = q[i + 3], bx = q[j], by = q[j + 1], bz = q[j + 2], bw = q[j + 3];
    _rq[0] = aw * bx + ax * bw + ay * bz - az * by; _rq[1] = aw * by - ax * bz + ay * bw + az * bx;
    _rq[2] = aw * bz + ax * by - ay * bx + az * bw; _rq[3] = aw * bw - ax * bx - ay * by - az * bz;
  }
  /* A DEAD NECK IS STILL SINEW: the head turns on the chest only so fast, and
     slower to the side than it nods. It is the lightest thing on the longest
     lever, and the floor, or its own chin at the end of a nod, threw it from one
     shoulder to the other in a few frames. What is over the rate in this substep
     is given back, shared by inertia. (A living man who was thrown holds his own:
     `amount` of whatever the floor did to it.) */
  const NECK_NOD = 4, NECK_SIDE = 1.5;                         // rad/s
  function holdNeck(s, h, amount) {
    relQuat(s.ro, TRK, HED);
    const tx = _rq[0], ty = _rq[1], tz = _rq[2], tw = _rq[3];
    relQuat(s.r, TRK, HED);
    const qx = _rq[0], qy = _rq[1], qz = _rq[2], qw = _rq[3];
    const k = tw * qw + tx * qx + ty * qy + tz * qz < 0 ? -2 : 2;
    const ex = (qw * tx - tw * qx - ty * qz + tz * qy) * k, ey = (qw * ty - tw * qy - tz * qx + tx * qz) * k, ez = (qw * tz - tw * qz - tx * qy + ty * qx) * k;
    const nod = Math.abs(ex), side = Math.hypot(ey, ez);
    const a = s.live ? amount : Math.max(amount, nod > NECK_NOD * h ? 1 - NECK_NOD * h / nod : 0), b = s.live ? amount : Math.max(amount, side > NECK_SIDE * h ? 1 - NECK_SIDE * h / side : 0);
    if (a < 0.02 && b < 0.02) return false;
    turn(s.r, TRK, ex * a, ey * b, ez * b);
    bend(s, TRK, HED, O[0], O[1], O[2], 0, 0);
    pinJoint(s, 0);
    return true;
  }
  const clampA = (a) => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);
  /* THE RANGE OF EACH JOINT, on the drawn body's own axes (a limb hangs down its
     -y; +z is his front; elbows and knees bend about x): the middle of the cone
     (out to his side, up, forward), how wide it is, and how far the bone turns
     about its own length. Hips: 30 degrees back (half
     of it his spine, which this body has not got: a man folded back over his own
     heels sat up for ever), 105 forward, 60 out, 36 across.
     Shoulders: 35 back, anywhere in front, up beside the ear. */
  const CONE = [];
  function cone(K, x, y, z, side, fore, tw) {
    const l = Math.sqrt(x * x + y * y + z * z), c = CONE[K] = { x: x / l, y: y / l, z: z / l, side, fore, tw, safe: Math.cos(Math.min(side, fore)), twT: Math.tan(tw * 0.5), ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0 };
    // two axes across it: out to his side, and the way he bends
    const k = Math.sqrt(1 - c.x * c.x); c.ax = k; c.ay = -c.x * c.y / k; c.az = -c.x * c.z / k;
    c.bx = c.y * c.az - c.z * c.ay; c.by = c.z * c.ax - c.x * c.az; c.bz = c.x * c.ay - c.y * c.ax;
  }
  cone(SHOULDER, 0.50, -0.25, 0.829, 1.66, 1.66, 1.1);
  cone(HIP, 0.208, -0.781, 0.589, 0.84, 1.18, 0.5);
  const HIN_S = Math.sin(1.225), HIN_C = Math.cos(1.225);       // 140 degrees, as half-angle
  const NECK0 = { yaw: 1.40, flex: 1.05, ext: 0.87, roll: 0.70 };
  // (true: it was out of its range, and has been turned back some way)
  function limits(s, j) {
    const P = JP[j], C = JC[j], K = JK[j], sg = JS[j];
    relQuat(s.r, P, C);
    const qx = _rq[0], qy = _rq[1], qz = _rq[2], qw = _rq[3];
    // a pose that STARTS outside its range (an arm twisted round a rifle) is let
    // be as far as it already was, and that allowance runs out in a moment
    const tol = s.bk && s.bk.m >> j & 1 ? 1.4 : s.flatT > 0 && K === SHOULDER ? s.tol[j] + 0.7 : s.tol[j];
    if (K === KNEE || K === ELBOW) {
      /* A HINGE HAS ONE ANGLE: the turn about x nearest to where it is, inside
         its range. Everything else (sideways, rolled) is error, taken out in
         one turn: judged apart, the fold and the roll of a trapped forearm
         chased each other round for ever. */
      // (t, c: sine and cosine of half that angle, which is all that is needed of it)
      const sg1 = (qw < 0 ? -1 : 1) * (K === KNEE ? 1 : -1), m = Math.sqrt(qx * qx + qw * qw);
      let t = m > 1e-6 ? qx * sg1 / m : 0, c = Math.sqrt(Math.max(0, 1 - t * t));
      if (t < -0.813 || t > HIN_S) { t = HIN_S; c = HIN_C; } else if (t < 0.01) { t = 0.01; c = 1; }       // (folded past the end of it reads as bent the other way)
      if (K === ELBOW) t = -t;
      const ew = c * qw + t * qx, sg2 = ew < 0 ? -2 : 2, ex = (t * qw - c * qx) * sg2, ey = (t * qz - c * qy) * sg2, ez = (-c * qz - t * qy) * sg2;
      const l = Math.sqrt(ex * ex + ey * ey + ez * ez);
      if (s.tolN < NJ) { s.tol[j] = l; s.tolN++; return false; }
      if (l <= tol + 1e-4) return false;
      const k = Math.min(0.25, l - tol) / l;
      turn(s.r, P, ex * k, ey * k, ez * k); bend(s, P, C, O[0], O[1], O[2], 0, 0);
      return l > 0.02;
    }
    if (K === NECK) {
      /* THE NECK'S RANGE IS THE ONE HE IS DRAWN WITH (character.js NECK_LIMITS:
         nod, turn, tilt). Any other shape here and the head that is drawn is
         not the head that lies on the floor. (Short of the full turn: at 80 degrees
         round, nod and tilt are nearly the same motion and trade places.) */
      if (s.tolN >= NJ && qw * qw > 0.905) return false;       // under 36 degrees in all: inside, whichever way it is
      const N = CBZ.human && CBZ.human.neckLimits || NECK0, u = 0.03;
      const sy = cl(2 * (qx * qz + qw * qy), -1, 1), a1 = Math.atan2(2 * (qw * qx - qy * qz), 1 - 2 * (qx * qx + qy * qy)), a2 = Math.asin(sy), a3 = Math.atan2(2 * (qw * qz - qx * qy), 1 - 2 * (qy * qy + qz * qz));
      const b1 = cl(a1, -N.ext + u, N.flex - u) * 0.5, b2 = cl(a2, 0.25 - N.yaw, N.yaw - 0.25) * 0.5, b3 = cl(a3, -N.roll + u, N.roll - u) * 0.5;
      const s1 = Math.sin(b1), c1 = Math.cos(b1), s2 = Math.sin(b2), c2 = Math.cos(b2), s3 = Math.sin(b3), c3 = Math.cos(b3);
      const tx = s1 * c2 * c3 + c1 * s2 * s3, ty = c1 * s2 * c3 - s1 * c2 * s3, tz = c1 * c2 * s3 + s1 * s2 * c3, tw = c1 * c2 * c3 - s1 * s2 * s3;
      const k0 = tw * qw + tx * qx + ty * qy + tz * qz < 0 ? -2 : 2;
      const ex = (qw * tx - tw * qx - ty * qz + tz * qy) * k0, ey = (qw * ty - tw * qy - tz * qx + tx * qz) * k0, ez = (qw * tz - tw * qz - tx * qy + ty * qx) * k0;
      const l = Math.sqrt(ex * ex + ey * ey + ez * ez);
      if (s.tolN < NJ) { s.tol[j] = l; s.tolN++; return false; }
      if (l <= tol + 1e-3) return false;
      const k = Math.min(0.10, l - tol) / l;
      turn(s.r, P, ex * k, ey * k, ez * k); bend(s, P, C, O[0], O[1], O[2], 0, 0);
      return true;
    }
    /* A BALL JOINT IS A CONE: the ways that bone can point, about the middle of
       them. (The shoulder was "not behind him, not across him", two flat cuts
       with a corner between, and an arm swung over the corner was thrown to the
       other side of it in one frame.) */
    const dx = -2 * (qx * qy - qw * qz), dy = 2 * (qx * qx + qz * qz) - 1, dz = -2 * (qy * qz + qw * qx);
    const C3 = CONE[K], mx = C3.x * sg, my = C3.y, mz = C3.z, cs = dx * mx + dy * my + dz * mz, first = s.tolN < NJ;
    let hit = false;
    if (first || cs < C3.safe) {
      const cx = dy * mz - dz * my, cy = dz * mx - dx * mz, cz = dx * my - dy * mx, sn = Math.sqrt(cx * cx + cy * cy + cz * cz);
      // how far it may go that way: an oval, narrower to the side than fore and aft
      const da = (dx * sg * C3.ax + dy * C3.ay + dz * C3.az) / (C3.side + (K === HIP ? s.twist * 0.5 : 0)), db = (dx * sg * C3.bx + dy * C3.by + dz * C3.bz) / C3.fore;
      const off = sn > 1e-5 ? Math.max(0, Math.atan2(sn, cs) - sn / Math.sqrt(da * da + db * db)) : 0;
      if (first) { s.tol[j] = off; s.tolN++; return false; }
      if (off > tol && sn > 1e-5) {
        const a = Math.min(0.07, off - tol) / sn;
        turn(s.r, P, cx * a, cy * a, cz * a);
        bend(s, P, C, O[0], O[1], O[2], 0, 0);
        hit = true;
      }
    }
    /* ..and the bone's own turn about its length, measured from the middle of the
       cone and not from a hanging limb: from there no reachable pose is anywhere
       near the half turn where "twist" stops meaning anything. */
    const hw = 1 - my, ty = hw * qy - mz * qz - mx * qx, tw = hw * qw - mz * qx + mx * qz;                         // y and w of (middle^-1 * joint)
    // (knees that fell apart lie flat only if the thighs can roll outward)
    const tm = C3.tw + (K === HIP ? s.twist * 1.7 : 0);
    if (Math.abs(ty) <= (K === HIP && s.twist > 0 ? Math.tan(tm * 0.5) : C3.twT) * Math.abs(tw)) return hit;
    const a = clampA(2 * Math.atan2(ty, tw)), e = cl(cl(a, -tm, tm) - a, -0.07, 0.07);
    turn(s.r, C, 0, e, 0); bend(s, P, C, O[0], O[1], O[2], 0, 0);
    return true;
  }
  /* A MUSCLE IS A TORQUE TOWARD A POSE, with a limit: `nm` is all it has.
     flex/out are the pose on the joint's own axes. */
  function pull(s, j, flex, out, nm, h2) {
    const P = JP[j], C = JC[j], K = JK[j], sg = JS[j];
    relQuat(s.r, P, C);
    const qx = _rq[0], qy = _rq[1], qz = _rq[2], qw = _rq[3], up = K === NECK ? 1 : -1;
    const dx = up * 2 * (qx * qy - qw * qz), dy = up * (1 - 2 * (qx * qx + qz * qz)), dz = up * 2 * (qy * qz + qw * qx);
    const c = Math.cos(out);
    const tx = K === NECK ? 0 : Math.sin(out) * sg, ty = up * c * Math.cos(flex), tz = (K === KNEE ? -1 : 1) * c * Math.sin(flex);
    const cx = dy * tz - dz * ty, cy = dz * tx - dx * tz, cz = dx * ty - dy * tx, sn = Math.sqrt(cx * cx + cy * cy + cz * cz);
    if (sn < 1e-4) return;
    const a = Math.atan2(sn, dx * tx + dy * ty + dz * tz) / sn;
    turn(s.r, P, cx * a, cy * a, cz * a);
    bend(s, P, C, O[0], O[1], O[2], 1 / (nm * 4 * h2), nm * h2);
  }
  // the pin: the two bones' ends are one place
  function pinJoint(s, j) {
    const P = JP[j], C = JC[j], A = s.ja, k = j * 6, x = s.x, a = P * 3, c = C * 3;
    turn(s.r, P, A[k], A[k + 1], A[k + 2]); const px = O[0], py = O[1], pz = O[2];
    turn(s.r, C, A[k + 3], A[k + 4], A[k + 5]); const qx = O[0], qy = O[1], qz = O[2];
    let nx = x[a] + px - x[c] - qx, ny = x[a + 1] + py - x[c + 1] - qy, nz = x[a + 2] + pz - x[c + 2] - qz;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-7) return 0;
    nx /= l; ny /= l; nz /= l;
    const g = l / (give(s, P, px, py, pz, nx, ny, nz) + give(s, C, qx, qy, qz, nx, ny, nz));
    shift(s, C, qx, qy, qz, nx, ny, nz, g);
    shift(s, P, px, py, pz, nx, ny, nz, -g);
    return l;
  }

  /* ---- THE FLOOR ---- asked once a frame, where each part of him is */
  // Furniture blocks a walking actor but has no walkable platform. Sample its
  // upper face for each contact independently, so a chest can rest on a desk
  // while a forearm drops past its lip. A round contact reaches the edge
  // before its centre does. Never lift a limb that came in below the edge.
  function furnitureTop(s, x, z, y, radius, ground) {
    const W = s.W;
    for (let i = 0; i < s.nTops; i++) {
      const o = s.tops[i], top = W[o + 7];
      if (top <= ground || y < top - 0.03) continue;
      const dx = x - W[o], dz = z - W[o + 1], co = W[o + 2], si = W[o + 3];
      const ex = Math.max(0, Math.abs(dx * co - dz * si) - W[o + 4]);
      const ez = Math.max(0, Math.abs(dx * si + dz * co) - W[o + 5]);
      const d2 = ex * ex + ez * ez;
      if (!d2) ground = top;
      else if (d2 < radius * radius) ground = Math.max(ground, top - radius + Math.sqrt(radius * radius - d2));
    }
    return ground;
  }
  function floorScan(s, dt) {
    const x = s.x, C = s.cl;
    let vm = 0; for (let b = 0; b < NB; b++) vm = Math.max(vm, Math.abs(s.v[b * 3 + 1]));
    const reach = 0.35 + vm * dt * 1.5;
    /* LYING STILL he is over the same ground as a moment ago: what he has not
       moved a centimetre from is not asked for again, except five times a
       second (the ground can go out from under anybody). */
    if (!s.rough) for (let i = s.nb; i < s.nf; i++) s.gy[i] = -1e9;
    const keep = !s.nTops && !s.wasOnFurniture && !s.fresh && s.calm > 0.1 && s.still > dt * 1.5, near = (i, wx, wz) => Math.abs(wx - s.gx[i]) + Math.abs(wz - s.gz[i]) < 0.01;
    s.wasOnFurniture = !!s.nTops;
    const same = keep && Math.abs(x[0] - s.gcx) + Math.abs(x[2] - s.gcz) < 0.01;
    const base = same ? s.g0 : groundUnder(x[0], x[2], x[1] + 0.3);
    const g0 = s.nTops ? furnitureTop(s, x[0], x[2], x[1], 0, base) : base;
    if (!same) { s.gcx = x[0]; s.gcz = x[2]; }
    // the lie of the land under him: only a real slope tilts the push (a kerb or a stair is a step)
    let nx = 0, nz = 0;
    if (g0 > base) { s.ux = s.uz = 0; }
    else if (!same && x[1] - g0 < 0.9 + vm * dt * 2) {
      const e = 0.32 * s.k + 0.05, y = x[1] + 0.3;
      const ax = groundUnder(x[0] - e, x[2], y), bx = groundUnder(x[0] + e, x[2], y), az = groundUnder(x[0], x[2] - e, y), bz = groundUnder(x[0], x[2] + e, y);
      const even = (a, b) => Math.abs(a + b - 2 * g0) < 0.05 + 0.15 * Math.abs(b - a) && Math.abs(b - a) < 2.4 * e;
      if (even(ax, bx)) nx = (ax - bx) / (2 * e);
      if (even(az, bz)) nz = (az - bz) / (2 * e);
      const gx = bx - ax, gz = bz - az, gl = Math.hypot(gx, gz);
      s.ux = gl > 0.04 ? gx / gl : 0; s.uz = gl > 0.04 ? gz / gl : 0;       // the way up
    }
    const nl = 1 / Math.sqrt(1 + nx * nx + nz * nz);
    if (!same) { s.gn[0] = nx * nl; s.gn[1] = nl; s.gn[2] = nz * nl; }
    let hi = g0, low = 9, off = 0;
    for (let i = 0; i < s.nf; i++) {
      if (i === s.nb && !(off > 0.035)) break;
      const b = s.cb[i], k = i * 3;
      if (s.lost >> b & 1) { s.gy[i] = -1e9; continue; }
      turn(s.r, b, C[k], C[k + 1], C[k + 2]);
      const wx = x[b * 3] + O[0], wy = x[b * 3 + 1] + O[1], wz = x[b * 3 + 2] + O[2];
      const kept = keep && s.gy[i] > -1e8 && near(i, wx, wz);
      if (!kept) { s.gx[i] = wx; s.gz[i] = wz; }
      // far over anything near: it cannot land this frame
      if (wy - s.cr[i] > hi + 1.4 + reach) { s.gy[i] = -1e9; continue; }
      let g = kept ? s.gy[i] : groundUnder(wx, wz, wy + 0.3);
      // on steps a round thing meets the nosing before its middle is over it: his head was half inside the riser
      if (!kept && s.rough && (s.ux || s.uz)) { const q = 0.75 * s.cr[i], up = groundUnder(wx + s.ux * q, wz + s.uz * q, wy + 0.3) - 0.34 * s.cr[i]; if (up > g) g = up; }
      if (s.nTops) g = furnitureTop(s, wx, wz, wy, s.cr[i], g);
      if (g > hi) hi = g;
      s.gy[i] = g;
      if (i < s.nb) off = Math.max(off, Math.abs((g - g0) * s.gn[1] + (wx - x[0]) * s.gn[0] + (wz - x[2]) * s.gn[2]));      // (how far from one plane)
      // something that starts under the floor (a hand pressed to it, a heel in
      // the kerb) is let out at a crawl, never fired out of it
      const under = g - (wy - s.cr[i]);
      if (-under < low) low = -under;
      if (s.fresh || (i >= s.nb && !s.rough)) s.sl[i] = under > 0 ? under : 0; else if (s.sl[i] > 0) s.sl[i] = Math.max(0, Math.min(s.sl[i] - 0.35 * dt, under));
    }
    s.fresh = false; s.rough = off > 0.035; s.nc = s.rough ? s.nf : s.nb;
    s.clear = low > 0.12 + vm * dt * 2;
    s.g0 = base;
    s.supportY = g0;   // for resting on an object, independent of the walkable ground
  }
  function floorPush(s, h) {
    const x = s.x, r = s.r, xo = s.xo, ro = s.ro, C = s.cl, nx = s.gn[0], ny = s.gn[1], nz = s.gn[2];
    const press = s.press * 0.065 * s.k;                     // (squashed under a car: he is flesh, and the road does not give)
    let n = 0, trunk = 0; s.sunk = 0; s.trunkOn = false;
    for (let i = 0; i < s.nc; i++) {
      s.on[i] = 0;
      if (s.gy[i] < -1e8) continue;
      const b = s.cb[i], k = i * 3, c = b * 3, R = s.cr[i];
      let cx = C[k];
      if (b >= SHN && i >= s.tc[b - SHN]) { turn(r, b, 1, 0, 0); cx -= cl(8 * (O[0] * nx + O[1] * ny + O[2] * nz), -1, 1) * SHOE_EDGE * s.k; }
      turn(r, b, cx, C[k + 1], C[k + 2]);
      let rx = O[0] - nx * R, ry = O[1] - ny * R, rz = O[2] - nz * R;
      const wx = x[c] + rx, wy = x[c + 1] + ry, wz = x[c + 2] + rz;
      const g = s.gy[i] - (nx * (wx - s.gx[i]) + nz * (wz - s.gz[i])) / ny;
      let d = (g - wy) * ny - s.sl[i] - press;
      if (d <= 0) continue;
      if (d > 0.45) continue;                                // that is not the floor he is over
      if (d > s.sunk) s.sunk = d;
      if (b >= SHN && i > s.tc[b - SHN]) {
        // a toe on the floor: the ankle gives before the leg does
        const n = b - SHN, a = s.ft[n], T = s.dim.toe;
        turn(r, b, 0, -Math.cos(a), -Math.sin(a));           // the way the toe goes as the foot points
        const lever = O[0] * nx + O[1] * ny + O[2] * nz;
        if (lever > 0.15 || lever < -0.15) {
          const e = cl(a + d / (T * lever), ANKLE_UP, ANKLE_DOWN) - a;
          if (e) { s.ft[n] = a + e; footAt(s, s.dim, n); d -= e * T * lever; if (d <= 1e-5) { s.on[i] = 1; continue; } turn(r, b, cx, C[k + 1], C[k + 2]); rx = O[0] - nx * R; ry = O[1] - ny * R; rz = O[2] - nz * R; }
        }
      }
      // it gives back what came at it, and lets him up at a walk: it does not fire him out
      const most = (Math.max(0, -s.vn[i], b === TRK ? 0 : -s.v[1]) * 1.15 + 1.2) * h;
      if (d > most) d = most;
      /* ..AND ONCE, not once for every part of him that is under it. Lying back
         against a stair his seat, back, shoulders and nape are all inside the next
         step in the same frame, and each of them lifted him by that much: five to
         fourteen metres a second straight up, off the stair like a cork. */
      if (b === TRK && d > 0.9 * h) {
        turn(ro, b, cx, C[k + 1], C[k + 2]);
        const up = nx * (wx - (xo[c] + O[0] - nx * R)) + ny * (wy - (xo[c + 1] + O[1] - ny * R)) + nz * (wz - (xo[c + 2] + O[2] - nz * R));
        d = Math.min(d, 1.3 * h - up); if (d <= 0) { s.on[i] = 1; n++; trunk++; s.trunkOn = true; continue; }
      }
      const l = d / give(s, b, rx, ry, rz, nx, ny, nz);
      shift(s, b, rx, ry, rz, nx, ny, nz, l);
      s.on[i] = 1; n++; if (b === TRK || b === HED) { trunk++; if (b === TRK) s.trunkOn = true; }
      // cloth on asphalt: it does not slide until it is pushed harder than it grips
      turn(r, b, cx, C[k + 1], C[k + 2]); rx = O[0] - nx * R; ry = O[1] - ny * R; rz = O[2] - nz * R;
      turn(ro, b, cx, C[k + 1], C[k + 2]);
      let tx = x[c] + rx - (xo[c] + O[0] - nx * R), ty = x[c + 1] + ry - (xo[c + 1] + O[1] - ny * R), tz = x[c + 2] + rz - (xo[c + 2] + O[2] - nz * R);
      const tn = tx * nx + ty * ny + tz * nz; tx -= nx * tn; ty -= ny * tn; tz -= nz * tn;
      const t = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (t < 1e-7) continue;
      tx /= t; ty /= t; tz /= t;
      const gt = give(s, b, rx, ry, rz, tx, ty, tz);
      shift(s, b, rx, ry, rz, tx, ty, tz, -Math.min(t / gt, (b >= SHN && s.gf && !(s.dy.legs > 0) ? 0.45 : s.cm[i]) * s.slip * l));
    }
    s.onN = n; s.onT = trunk;
  }
  // the whole of him: how fast (x, y, z into _all)
  const _all = [0, 0, 0];
  function going(s) {
    let m = 0, a = 0, b = 0, c = 0; const v = s.v;
    for (let i = 0; i < NB; i++) { const w = 1 / s.im[i], q = i * 3; m += w; a += v[q] * w; b += v[q + 1] * w; c += v[q + 2] * w; }
    _all[0] = a / m; _all[1] = b / m; _all[2] = c / m;
  }
  /* THE ROAD TAKES NO MORE OF HIS SPEED THAN HIS WEIGHT ON IT ALLOWS: 0.65 g while he slides, half of what he came down
     with when he lands. (Asked place by place it took three times that: knees and seat are pushed out of the road over
     and over while his joints come together, and he dragged each time. A man thrown at fifteen metres a second stopped
     on the spot, and the van that had thrown him drove over him.) */
  function dragged(s, hx, hy, hz, G, h) {
    going(s); const dx = _all[0] - hx, dz = _all[2] - hz, l = Math.hypot(dx, dz), most = Math.min(6.4, G) * h + 0.5 * Math.max(0, _all[1] - hy);
    if (l <= most) return;
    const k = (1 - most / l) * cl((Math.hypot(hx, hz) - 0.8) / 1.6, 0, 1), ux = -dx * k, uz = -dz * k;
    for (let c = 0; c < 30; c += 3) { s.v[c] += ux; s.v[c + 2] += uz; s.x[c] += ux * h; s.x[c + 2] += uz * h; }
  }
  // a body does not bounce: what the floor pushed out stays on the floor
  function floorStop(s) {
    const v = s.v, w = s.w, C = s.cl, nx = s.gn[0], ny = s.gn[1], nz = s.gn[2];
    let hard = 0;
    for (let i = 0; i < s.nc; i++) {
      if (!s.on[i]) continue;
      const b = s.cb[i], k = i * 3, c = b * 3, R = s.cr[i];
      turn(s.r, b, C[k], C[k + 1], C[k + 2]);
      const rx = O[0] - nx * R, ry = O[1] - ny * R, rz = O[2] - nz * R;
      const vn = (v[c] + w[c + 1] * rz - w[c + 2] * ry) * nx + (v[c + 1] + w[c + 2] * rx - w[c] * rz) * ny + (v[c + 2] + w[c] * ry - w[c + 1] * rx) * nz;
      if (s.vn[i] < hard) hard = s.vn[i];
      const e = Math.max(0, -s.vn[i] - 3) * 0.06;            // a hard landing gives back a very little
      if (vn > e + 0.02) shove(s, b, rx, ry, rz, nx, ny, nz, -(vn - e) / give(s, b, rx, ry, rz, nx, ny, nz));
    }
    return hard;
  }
  function floorBefore(s) {                                  // how fast each part is meeting it
    const v = s.v, w = s.w, C = s.cl, nx = s.gn[0], ny = s.gn[1], nz = s.gn[2];
    for (let i = 0; i < s.nc; i++) {
      if (s.gy[i] < -1e8) { s.vn[i] = 0; continue; }
      const b = s.cb[i], k = i * 3, c = b * 3;
      turn(s.r, b, C[k], C[k + 1], C[k + 2]);
      s.vn[i] = (v[c] + w[c + 1] * O[2] - w[c + 2] * O[1]) * nx + (v[c + 1] + w[c + 2] * O[0] - w[c] * O[2]) * ny + (v[c + 2] + w[c] * O[1] - w[c + 1] * O[0]) * nz;
    }
  }

  /* ---- THE WALLS ---- are met as the floor is: by the same places on him, in every substep, and as the same kind of
     push. They were asked twice a frame, through his joints, by three passes one after another (a sweep, the long
     bones, a push out of the box) and a fourth for his surface: between two of those a forearm was half way through a
     partition, and what brought it back was the whole way at once. A body walking into a wall at a run had its hands
     30 cm in it, and its arms turned right round in one frame.
     A box is what stands near him this frame; a place on him is outside it on the side it was on a moment ago, and is
     kept on that side: round a corner, at a door's jamb, against a lamp post. */
  const WMAX = 28, WHITS = 48, _wa = [], _wc = [];
  function wallScan(s, dt) {
    s.nW = s.nTops = 0;
    if (!s.solid || !CBZ.queryCollidersNear) return;
    const x = s.x, v = s.v, r = 1.3 * s.k + 0.35 + Math.hypot(v[0], v[2]) * dt * 1.5, up = r + Math.abs(v[1]) * dt * 1.5;
    const put = function (c, base) {
      if (c.minX == null || s.nW >= WMAX || c.maxX < x[0] - r || c.minX > x[0] + r || c.maxZ < x[2] - r || c.minZ > x[2] + r) return;
      const lo = c.y0 == null ? -1e9 : base != null ? base : c.y0, hi = c.y1 == null ? 1e9 : c.y1;
      if (hi < x[1] - up || lo > x[1] + up) return;
      const W = s.W, o = s.nW++ * 8, yw = c.yaw || 0;
      if (base == null && c.noStep && !c._car && c.y1 != null) s.tops[s.nTops++] = o;
      if (yw) { W[o] = c.cx; W[o + 1] = c.cz; W[o + 4] = c.hw; W[o + 5] = c.hd; }
      else { W[o] = (c.minX + c.maxX) * 0.5; W[o + 1] = (c.minZ + c.maxZ) * 0.5; W[o + 4] = (c.maxX - c.minX) * 0.5; W[o + 5] = (c.maxZ - c.minZ) * 0.5; }
      W[o + 2] = Math.cos(yw); W[o + 3] = Math.sin(yw); W[o + 6] = lo; W[o + 7] = hi;
    };
    CBZ.queryCollidersNear(x[0], x[2], r, _wa);
    for (let i = 0; i < _wa.length; i++) put(_wa[i]);
    // (a parked car is a wall too; the one that has struck him is its own shape, city/carstrike.js)
    if (CBZ.carCollidersNear && CBZ.cityCars && CBZ.cityCars.length) {
      CBZ.carCollidersNear(x[0], x[2], r + 0.3, s.strike ? s.strike.car : null, _wc);
      for (let i = 0; i < _wc.length; i++) put(_wc[i], Math.min(_wc[i].y0, (_wc[i]._base || 0) + 0.04));
    }
  }
  function wallPush(s, h) {
    s.nH = 0;
    const x = s.x, r = s.r, xo = s.xo, ro = s.ro, C = s.cl, W = s.W, H = s.wh;
    for (let i = 0; i < s.nf; i++) {
      // The skull reaches farther sideways than the two brow/occiput
      // pads used for floor contact. Leave room for the temples at walls.
      const b = s.cb[i], k = i * 3, c = b * 3, pad = b === HED ? 0.032 * s.k : 0;
      if (s.lost >> b & 1) continue;
      turn(r, b, C[k], C[k + 1], C[k + 2]);
      let rx = O[0], ry = O[1], rz = O[2];
      for (let w = 0; w < s.nW; w++) {
        const o = w * 8, y = x[c + 1] + ry;
        // Low edges and desk tops have their own contacts on the floor pass.
        const R = s.cr[i] + (W[o+7] - W[o+6] > 0.95 ? pad : 0);
        if (y >= W[o + 7] || y + 0.5 * R < W[o + 6]) continue;                   // (over its top he lies on it: the floor's business)
        const co = W[o + 2], si = W[o + 3], hw = W[o + 4], hd = W[o + 5];
        const dx = x[c] + rx - W[o], dz = x[c + 2] + rz - W[o + 1], lx = dx * co - dz * si, lz = dx * si + dz * co;
        if (lx > hw + R || lx < -hw - R || lz > hd + R || lz < -hd - R) continue;
        // where it was a moment ago says which side of the box is its side
        turn(ro, b, C[k], C[k + 1], C[k + 2]);
        const ex = xo[c] + O[0] - W[o], ez = xo[c + 2] + O[2] - W[o + 1], px = ex * co - ez * si, pz = ex * si + ez * co, py = xo[c + 1] + O[1] - y;
        let qx = px, qz = pz, sx = Math.abs(px) - hw, sz = Math.abs(pz) - hd;
        if (sx < -0.02 && sz < -0.02) {                                          // (in it already: his middle knows better)
          const tx = x[0] - W[o], tz = x[2] - W[o + 1]; qx = tx * co - tz * si; qz = tx * si + tz * co;
          sx = Math.abs(qx) - hw; sz = Math.abs(qz) - hd;
          if (sx < 0 && sz < 0) { qx = px; qz = pz; sx = Math.abs(px) - hw; sz = Math.abs(pz) - hd; }
        }
        let nlx = 0, nlz = 0, d;
        if (Math.abs(lx) > hw && Math.abs(lz) > hd) {                            // round a corner
          const ux = Math.abs(lx) - hw, uz = Math.abs(lz) - hd, l = Math.sqrt(ux * ux + uz * uz);
          d = R - l; if (d <= 0) continue;
          nlx = (lx < 0 ? -ux : ux) / l; nlz = (lz < 0 ? -uz : uz) / l;
        } else if (sx > sz) { nlx = qx < 0 ? -1 : 1; d = hw + R - lx * nlx; }
        else { nlz = qz < 0 ? -1 : 1; d = hd + R - lz * nlz; }
        if (!(d > 0) || d > 2.5) continue;
        const nx = nlx * co + nlz * si, nz = -nlx * si + nlz * co;
        const mx = dx - ex, mz = dz - ez, into = mx * nx + mz * nz;             // how it has moved this substep
        if (s.nearWall <= 0) intoWall(s, -(s.v[0] * nx + s.v[2] * nz), nx, nz);  // (whatever of him gets there first, it is all of him that was going into it)
        s.nearWall = 3; if (b < 2) s.wallT = 0.5;                                // (LEANING ON IT is his back, a shoulder or his head; a foot against the skirting holds nobody up)
        d = Math.min(d, Math.max(0, -into) * 1.05 + 1.2 * h);                    // it gives back what came at it, and lets him out at a walk
        const ax = rx - nx * R, az = rz - nz * R, l = d / give(s, b, ax, ry, az, nx, 0, nz);
        shift(s, b, ax, ry, az, nx, 0, nz, l);
        // cloth on plaster: along it and down it he drags
        let tx = mx - nx * into, ty = -py, tz = mz - nz * into; const t = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (t > 1e-7) { tx /= t; ty /= t; tz /= t; shift(s, b, ax, ry, az, tx, ty, tz, -Math.min(t / give(s, b, ax, ry, az, tx, ty, tz), 0.4 * l)); }
        if (s.nH < WHITS) { const q = s.nH++ * 4; H[q] = i; H[q + 1] = nx; H[q + 2] = nz; H[q + 3] = into / h; }
        turn(r, b, C[k], C[k + 1], C[k + 2]); rx = O[0]; ry = O[1]; rz = O[2];
      }
    }
  }
  // nor does he bounce off them
  function wallStop(s) {
    const v = s.v, w = s.w, C = s.cl, H = s.wh;
    for (let q = 0; q < s.nH * 4; q += 4) {
      const i = H[q], b = s.cb[i], k = i * 3, c = b * 3, R = s.cr[i], nx = H[q + 1], nz = H[q + 2];
      turn(s.r, b, C[k], C[k + 1], C[k + 2]);
      const rx = O[0] - nx * R, ry = O[1], rz = O[2] - nz * R;
      const vn = (v[c] + w[c + 1] * rz - w[c + 2] * ry) * nx + (v[c + 2] + w[c] * ry - w[c + 1] * rx) * nz, e = Math.max(0, -H[q + 3] - 3) * 0.08;
      if (vn > e + 0.02) shove(s, b, rx, ry, rz, nx, 0, nz, -(vn - e) / give(s, b, rx, ry, rz, nx, 0, nz));
    }
  }

  /* DOWN FROM A HEIGHT there are two blows, not one. What touches first (his
     feet, mostly) stops, and his trunk comes down on it with a third of the
     speed it had: nothing may go up yet, or the legs throw him in a cartwheel
     (`slump`). Then the TRUNK meets the road, and that takes nearly all of it:
     a few centimetres of him come up again, he goes flat, his arms and legs each
     in their own time, slides a hand's width and lies (rebound). */
  const HARD_LANDING = 8;        // m/s (three metres)
  function rebound(s) {
    const v = s.v, w = s.w, hit = s.hitV, up = Math.min(1.25, 0.15 + 0.055 * hit) * (0.85 + 0.3 * rnd(s));     // 16 m/s: 1 (two centimetres of air at this gravity)
    s.slump = 0; s.drop = 0; s.hitV = 0; s.second = up > 0.7; s.flatT = 0.16;
    let dx = s.hitX, dz = s.hitZ; const sp = Math.hypot(dx, dz), on = Math.max(Math.min(2.2, 0.42 * sp + 0.025 * hit), sp - 0.6 * hit);
    if (sp > 0.3) { dx /= sp; dz /= sp; } else { const a = rnd(s) * 6.283; dx = Math.sin(a); dz = Math.cos(a); }
    // he turns over the way he is going, about his own length, and what of him is still up goes on down
    turn(s.r, TRK, 0, 1, 0); const tilt = O[1];
    const al = Math.hypot(O[0], O[2]) || 1, ax = O[0] / al, az = O[2] / al, own = (dz * ax - dx * az) * Math.min(3, on) * (0.8 + 0.8 * rnd(s)), flat = cl(tilt / 0.07, -11, 11);
    const wx = ax * own, wz = az * own, fx = az * flat, fz = -ax * flat;
    turn(s.r, TRK, 0, -s.com0, 0); const hx = s.x[0] + O[0], hy = s.x[1] + O[1], hz = s.x[2] + O[2];
    for (let b = 0; b < NB; b++) {
      const c = b * 3, much = b === TRK ? 1 : b === HED ? 0.8 : 0.35 + 1.15 * rnd(s), top = b < 6 ? 1 : 0, own2 = b > HED ? 5 : 0;
      const rx = s.x[c] - s.x[0], ry = s.x[c + 1] - s.x[1], rz = s.x[c + 2] - s.x[2], qx = s.x[c] - hx, qy = s.x[c + 1] - hy, qz = s.x[c + 2] - hz;
      v[c] = dx * on - wz * ry - fz * qy * top; v[c + 1] = Math.max(0, up * much + wz * rx - wx * rz) + (fz * qx - fx * qz) * top; v[c + 2] = dz * on + wx * ry + fx * qy * top;
      w[c] = wx + fx * top + (rnd(s) - 0.5) * own2; w[c + 1] = 0; w[c + 2] = wz + fz * top + (rnd(s) - 0.5) * own2;
    }
  }
  /* WHAT A FALL BREAKS. A knee or an elbow that took it has no range left: the
     bone past it goes out to the side, or the way it never bent, and stays the
     way the ground laid it. bk = { m: the joints, a bit each, f, o: how each
     lies now }, kept on him: whoever moves him moves him broken. */
  function snapped(s, j) {
    const P = JP[j], K = JK[j], bk = s.bk || (s.bk = s.ped._bk = { m: 0, f: [0, 0, 0, 0, 0, 0, 0, 0, 0], o: [0, 0, 0, 0, 0, 0, 0, 0, 0] });
    if (bk.m >> j & 1 || s.lost >> JC[j] & 1) return;
    const nx = s.gn[0], ny = s.gn[1], nz = s.gn[2]; turn(s.r, P, 0, -1, 0);
    const dn = O[0] * nx + O[1] * ny + O[2] * nz, dl = Math.hypot(O[0] - nx * dn, O[1] - ny * dn, O[2] - nz * dn), fl = dl > 0.3 ? 1 : 0;
    const ax = (O[0] - nx * dn * fl) / (fl ? dl : 1), ay = (O[1] - ny * dn * fl) / (fl ? dl : 1), az = (O[2] - nz * dn * fl) / (fl ? dl : 1);
    let tx = ny * az - nz * ay, ty = nz * ax - nx * az, tz = nx * ay - ny * ax, l = Math.hypot(tx, ty, tz); if (l < 0.3) { tx = s.fwz; ty = 0; tz = -s.fwx; l = 1; }
    // along the ground, and not the way it bends
    turn(s.r, P, 0, 0, K === KNEE ? -1 : 1); const own = (O[0] * tx + O[1] * ty + O[2] * tz) / l, e = (Math.abs(own) < 0.25 ? (rnd(s) < 0.5 ? -1 : 1) : own > 0 ? -1 : 1) / l;
    const th = (K === KNEE ? 0.8 : 0.9) + 0.6 * rnd(s), c = Math.cos(th), q = Math.sin(th) * e; back(s.r, P, ax * c + tx * q, ay * c + ty * q, az * c + tz * q);
    bk.m |= 1 << j; s.bkT = 0.4; lay(s, j);
  }
  // (O: which way the bone past it points, in the frame of the bone before it)
  function lay(s, j) { s.bk.o[j] = Math.asin(cl(O[0] * JS[j], -1, 1)); s.bk.f[j] = Math.atan2((JK[j] === KNEE ? -1 : 1) * O[2], -O[1]); }
  // where the ground stopped it is where it lies from now on
  function setBroken(s) { for (let j = 0; j < NJ; j++) if (s.bk.m >> j & 1) { turn(s.r, JC[j], 0, -1, 0); back(s.r, JP[j], O[0], O[1], O[2]); lay(s, j); } }
  function breaks(s, v) {
    let n = v < 10 ? 0 : v < 14 ? 1 : v < 19 ? 2 : 3; if (n && rnd(s) < 0.25) n--;
    for (let i = 0; i < n; i++) { const r = rnd(s) * (i || !s.byCar ? 1 : 0.68); snapped(s, r < 0.34 ? 7 : r < 0.68 ? 8 : r < 0.84 ? 3 : 4); }
  }
  /* HIS SEAT HAS STOPPED AND HIS CHEST HAS NOT: down on his heels or his hips
     he does not sit there, he is thrown flat the way he leans, and it is his
     back, or his face, that meets the road hard. (true: he is flat enough for
     that blow to have been this one) */
  function whip(s) {
    turn(s.r, TRK, 0, 1, 0);
    if (Math.abs(O[1]) < 0.36 && s.trunkOn) return true;
    if (s.whip) {
      if (s.slump < 0.03) { s.hitV *= 0.3; return true; }       // (something held him up all that time)
      const w = s.w, k = Math.abs(O[1]) > 0.25 ? 0.12 : 0;    // the chest's own weight goes on pulling
      w[0] += (s.wgx - w[0]) * k; w[2] += (s.wgz - w[2]) * k; if (s.v[1] > -1.5) s.v[1] -= 0.25;
      return false;
    }
    if (s.slump > 0.3) s.slump = 0.3;
    s.whip = true;
    const upy = O[1] > 0 ? 1 : -1, sp = Math.hypot(s.hitX, s.hitZ) || 1;
    let dx = O[0] * upy + 0.35 * s.hitX / sp, dz = O[2] * upy + 0.35 * s.hitZ / sp; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const keep = Math.max(0.4, 1 - 0.3 * s.hitV / sp), go = Math.min(11, 4 + 0.35 * s.hitV) * upy, wx = dz * go, wz = -dx * go; s.wgx = wx; s.wgz = wz;
    turn(s.r, TRK, 0, -s.com0, 0); const hx = s.x[0] + O[0], hy = s.x[1] + O[1], hz = s.x[2] + O[2];
    for (let b = 0; b < 6; b++) {
      const c = b * 3, rx = s.x[c] - hx, ry = s.x[c + 1] - hy, rz = s.x[c + 2] - hz;
      s.v[c] = -wz * ry + keep * s.hitX; s.v[c + 1] = Math.min(0, wz * rx - wx * rz); s.v[c + 2] = wx * ry + keep * s.hitZ;
      s.w[c] = wx; s.w[c + 1] = 0; s.w[c + 2] = wz;
    }
    return false;
  }
  /* FALLING, AND ALIVE. His arms go round, each on its own beat, his legs run on
     nothing, and he looks where he is going to land; in the last fifth of a
     second the arms come out in front and the legs under him. (He held one
     pose, both sides alike, all the way down: a stiff star.) */
  const _air = [0, 0];
  function aloft(s, j, K, soon) {
    const t = s.life, sg = JS[j], o = s.rs, ph = sg > 0 ? o : o + 2.5, up = Math.min(1, t / 0.25);
    const arm = t * (sg > 0 ? 9.6 : 8.3) + ph, leg = t * 8.2 + o + (sg > 0 ? 0 : 3.1);
    let f, out;
    if (K === NECK) { turn(s.r, TRK, 0, 1, 0); f = O[1] > 0.3 ? 0.75 : 0.1; out = 0; }
    else if (K === SHOULDER) { f = 1.45 + 1.15 * Math.sin(arm); out = 0.75 + 0.5 * Math.cos(arm); if (soon) { f = 1.15 + 0.2 * sg; out = 0.35; } }
    else if (K === ELBOW) { f = 0.75 + 0.45 * Math.sin(arm + 1.1); out = 0; if (soon) f = 0.55; }
    else if (K === HIP) { f = 0.55 + 0.62 * Math.sin(leg); out = 0.16; if (soon) f = 0.38 + 0.16 * sg; }
    else { f = 0.95 + 0.6 * Math.sin(leg - 1.2); out = 0; if (soon) f = 0.5; }
    _air[0] = up * f + (1 - up) * 0.5; _air[1] = out;
  }
  /* ---- DYING ON HIS FEET ----
     A man who is hit goes on holding himself up for as long as there is anything left to do it with. While s.dy.on
     his hips hang on what his legs can still push, his back keeps his chest over them, his feet are where he put
     them (and catch him when his hips run away from them) and his hands are on the hole. Each of those is a force
     with a limit, the limits run out, and what is left is the limp body, still going the way he was going.
     Shot through the head or the spine there is none of it: his strings are cut (fold). */
  const G_BODY = 10.8;                                       // m/s2 for a body going down (the game jumps and drops things at 22, and a man falling at that is a doll)
  const CUT = 1, DROP = 2, SINK = 3, REEL = 4, SIT = 5, LEG = 6;
  const FLINCH = 1, STEPS = 2, KNEES = 3, KNEEL = 4, SEAT = 5, SEATED = 6, OVER = 7, EBB = 8;
  function newDying() {
    return { on: false, how: 0, ph: 0, t: 0, T: 0, legs: 0, back: 0, arms: 0, h0: 0.86, hy: 0, hx: 0, hz: 0, vx: 0, vy: 0, vz: 0, from: 0, fx: 0, fz: 0,
      lx: 0, lz: 0, tx: 0, tz: 0, yaw: 0, spin: 0, ox: 0, oz: 1, dx: 0, dz: 1, curl: 0.3, steps: 0, gone: 0, sw: -1, swT: 0, swD: 1, lame: -1, run: 0, slow: 1, mass: 75,
      foot: new Float64Array(12), plant: [false, false], ankle: 0.07, hand: [false, false], brk: 0, cb: 0, c: new Float64Array(6), c0: new Float64Array(6), reach: 0, nod: 0.4, turnd: 0, ph0: 0, draw: 0, lost: 0 };
  }
  // the knees go out from over feet that stay where they are: rates in rad/s, left and right
  function fold(s, ra, rb) {
    let hx = 0, hy = 0, hz = 0;
    for (let k = 0; k < 2; k++) {
      const t = 6 + k, b = 8 + k, tc = t * 3, bc = b * 3, a = k ? rb : ra;
      turn(s.r, t, 1, 0, 0); const ax = O[0] * a, ay = O[1] * a, az = O[2] * a, A = (11 + k) * 3, K = (9 + k) * 3, p = s.p;
      const at = function (ox, oy, oz, wx, wy, wz, x, y, z) { const rx = x - ox, ry = y - oy, rz = z - oz; O[0] = wy * rz - wz * ry; O[1] = wz * rx - wx * rz; O[2] = wx * ry - wy * rx; };
      at(p[A], p[A + 1], p[A + 2], ax, ay, az, s.x[bc], s.x[bc + 1], s.x[bc + 2]);
      s.v[bc] += O[0]; s.v[bc + 1] += O[1]; s.v[bc + 2] += O[2]; s.w[bc] += ax; s.w[bc + 1] += ay; s.w[bc + 2] += az;
      at(p[A], p[A + 1], p[A + 2], ax, ay, az, p[K], p[K + 1], p[K + 2]); const kx = O[0], ky = O[1], kz = O[2];
      at(p[K], p[K + 1], p[K + 2], -ax, -ay, -az, s.x[tc], s.x[tc + 1], s.x[tc + 2]);
      s.v[tc] += kx + O[0]; s.v[tc + 1] += ky + O[1]; s.v[tc + 2] += kz + O[2]; s.w[tc] -= ax; s.w[tc + 1] -= ay; s.w[tc + 2] -= az;
      at(p[K], p[K + 1], p[K + 2], -ax, -ay, -az, p[9 + k * 3], p[10 + k * 3], p[11 + k * 3]);
      hx += (kx + O[0]) * 0.5; hy += (ky + O[1]) * 0.5; hz += (kz + O[2]) * 0.5;
    }
    for (let b = 0; b < 6; b++) { const c = b * 3; s.v[c] += hx; s.v[c + 1] += hy; s.v[c + 2] += hz; }
  }
  /* ..and all of him over them comes down with it, never quite straight: a little forward or to one side, now and
     then back, his chest ahead of his hips because nothing in his back holds it up either. */
  function crumple(s, rate, how) {
    const a = rate + 0.9 * rnd(s), sk = (rnd(s) - 0.5) * 1.2; fold(s, a + sk, a - sk);
    const th = rnd(s) < 0.8 ? (rnd(s) + rnd(s) - 1) * 2.0 : 3.14 + (rnd(s) - 0.5) * 1.2, c = Math.cos(th), n = Math.sin(th);
    const ux = s.fwx * c + s.fwz * n, uz = s.fwz * c - s.fwx * n, go = (0.25 + 0.3 * rnd(s)) * how, tip = (1.5 + 0.9 * rnd(s)) * how, yaw = n * 0.7 + sk * 0.6;
    turn(s.r, TRK, 0, -s.com0, 0); const hx = s.x[0] + O[0], hy = s.x[1] + O[1], hz = s.x[2] + O[2], wx = uz * tip, wz = -ux * tip;
    for (let b = 0; b < 6; b++) {
      const q = b * 3, rx = s.x[q] - hx, ry = s.x[q + 1] - hy, rz = s.x[q + 2] - hz;
      s.v[q] += ux * go + yaw * rz - wz * ry; s.v[q + 1] += wz * rx - wx * rz; s.v[q + 2] += uz * go + wx * ry - yaw * rx;
      s.w[q] += wx; s.w[q + 1] += yaw; s.w[q + 2] += wz;
    }
    for (let b = 6; b < 8; b++) { s.v[b * 3] += ux * go * 0.5; s.v[b * 3 + 2] += uz * go * 0.5; }
  }
  function stage(d, ph, T) { d.ph = ph; d.t = 0; d.T = T; d.from = d.hy; d.fx = d.hx; d.fz = d.hz; d.ph0 = d.age; }
  /* HOW THIS MAN GOES DOWN, from where he was hit, how hard, how fast he was going, and his own dice. */
  function manner(s, zone, m, speed) {
    const r = rnd(s), big = m >= 10;
    if (zone === "head" || zone === "limp") return CUT;
    if (zone === "leg") return speed > 2.2 ? REEL : LEG;
    if (zone === "neck") return r < 0.4 ? CUT : r < 0.8 ? SINK : REEL;
    if (speed > 2.2) return r < 0.3 ? DROP : REEL;
    if (zone === "bled") return r < 0.55 ? SINK : r < 0.85 ? SIT : DROP;
    if (zone === "belly") return r < 0.36 ? SINK : r < 0.66 ? REEL : r < 0.88 ? SIT : DROP;
    if (big) return r < 0.42 ? DROP : r < 0.72 ? SINK : r < 0.88 ? REEL : SIT;
    return r < 0.16 ? DROP : r < 0.48 ? SINK : r < 0.82 ? REEL : SIT;
  }
  /* o = { zone, m (the round, 1..20), dx, dz (the way it went), px, py, pz (where it went in), how, side } */
  let _crowd = 0;                                            // bodies solving when he was hit
  /* WHAT HE HAS LOST (systems/gore.js severBody): the bones that are not there any more, a bit each. Nothing of him
     rests on them, and he does not stand on them either. GONE: his head, or all of it that mattered. */
  const GONE = 1024;
  function losses(s) {
    const K = s.ped && s.ped._severedKeys, n = K ? K.length : 0; if (n === s.lostN) return;
    s.lostN = n; let m = 0;
    for (let i = 0; i < n; i++) {
      const key = K[i], low = key.length > 2, c = key.charCodeAt(0) === 114 ? 1 : 0;       // ("r")
      if (key === "head") { if (s.ped._decapped) m |= s.ped._cuts && s.ped._cuts.head && s.ped._cuts.head.broke ? GONE : GONE | 2; } else if (key.charAt(1) === "a") m |= 1 << (4 + c); else m |= low ? 1 << (8 + c) : (1 << (8 + c)) | (1 << (6 + c));
    }
    s.lost = m;
  }
  function beginDying(s, o) {
    const d = s.dy, k = s.k, p = s.p;
    const vx = s.v[0], vz = s.v[2], speed = Math.hypot(vx, vz), small = !!s.ch && eye(s.ch) < 14;
    s.gf = G_BODY;
    losses(s);
    let how = s.lost & GONE ? CUT : o.how || manner(s, o.zone, o.m, speed);
    d.lost = 0;
    if (how !== CUT && (small || _crowd > (PHONE ? 1 : 9) + rnd(s) * 8)) how = DROP;       // (too far off to see, or one of a whole rank going down at once)
    d.how = how; d.on = false; d.age = 0; d.run = speed;
    if (how === CUT) {
      crumple(s, 2.2, 1); if (o.zone !== "limp") { s.w[3] += o.dz * 2.5; s.w[5] -= o.dx * 2.5; }      // the head goes the way the round went, the rest of him just goes
      return;
    }
    d.on = true; d.mass = 0; for (let b = 0; b < NB; b++) d.mass += 1 / s.im[b];
    const g0 = groundUnder(s.x[0], s.x[2], s.x[1] + 0.3);
    d.h0 = d.hy = (p[10] + p[13]) * 0.5 - g0; d.hx = (p[9] + p[12]) * 0.5; d.hz = (p[11] + p[14]) * 0.5; d.vx = vx; d.vz = vz; d.vy = 0;
    d.dx = o.dx; d.dz = o.dz; d.yaw = Math.atan2(s.fwx, s.fwz); d.spin = 0; d.lx = d.lz = d.tx = d.tz = 0;
    d.legs = 1; d.back = 1; d.arms = 1; d.reach = 0; d.sw = -1; d.gone = 0; d.lame = -1; d.brk = 0; d.draw = 0; d.slow = 1; d.turnd = (rnd(s) - 0.5) * 0.8;
    const bent = o.zone === "belly" || o.zone === "stab"; d.curl = (bent ? 0.52 : 0.26) + 0.16 * rnd(s); d.nod = 0.35 + 0.4 * rnd(s);
    for (let f = 0; f < 2; f++) { const A = (11 + f) * 3, q = f * 6; d.foot[q] = d.foot[q + 2] = d.foot[q + 4] = p[A]; d.foot[q + 1] = d.foot[q + 3] = d.foot[q + 5] = p[A + 2]; d.plant[f] = true; }
    d.ankle = Math.max(0.03, Math.min(p[34], p[37]) - g0);
    // his hands go to it: the near one to a shoulder or a leg, both to a belly or a throat
    d.hand[0] = d.hand[1] = false; d.cb = TRK;
    if (o.px === o.px && o.px != null && o.zone !== "arm") {
      const lame = o.zone === "leg" ? (d2p(s, 9, o) < d2p(s, 10, o) ? 0 : 1) : -1;
      if (o.zone === "leg") { d.lame = lame; d.cb = 6 + lame; }
      const b = d.cb, i = b * 3; back(s.r, b, o.px - s.x[i], o.py - s.x[i + 1], o.pz - s.x[i + 2]);
      let cx = O[0], cy = O[1], cz = O[2];
      const D = s.dim, front = b === TRK ? D.fz[1] : D.thigh;
      if (cz < 0.3 * front) { cz = front; if (b === TRK) cy -= 0.05 * k; } cz = Math.min(cz, front * 1.2) + 0.012 * k;       // (hit from behind, what he holds is where it came out)
      if (b === TRK) { cx = cl(cx, -0.13 * k, 0.13 * k); cy = cl(cy, -s.com0 + 0.02 * k, s.len[0] - s.com0 + (o.zone === "neck" ? 0.06 : -0.06) * k); }
      const both = bent || o.zone === "neck" || o.zone === "leg" || rnd(s) < 0.45, near = cx >= 0 ? 1 : 0;       // (the hand from the other side reaches across; +x is his left, hand 0)
      d.hand[near] = true; if (both) d.hand[1 - near] = true;
      for (let n = 0; n < 2; n++) {
        const e = n ? -1 : 1, H = (7 + n) * 3; back(s.r, b, p[H] - s.x[i], p[H + 1] - s.x[i + 1], p[H + 2] - s.x[i + 2]);
        d.c0[n * 3] = O[0]; d.c0[n * 3 + 1] = O[1]; d.c0[n * 3 + 2] = O[2];
        d.c[n * 3] = cx + (both ? e * 0.035 * k : 0); d.c[n * 3 + 1] = cy + (both ? -e * 0.03 * k : 0); d.c[n * 3 + 2] = cz + (both && n !== near ? 0.022 * k : 0);
      }
    }
    // the way he will go over, once nothing holds him
    const face = rnd(s), sd = rnd(s) < 0.5 ? -1 : 1, fw = how === SIT ? (face < 0.55 ? -1 : 0.1) : face < 0.42 ? 1 : face < 0.86 ? 0.35 : -0.8, sw = Math.abs(fw) > 0.7 ? 0.35 * sd : sd;
    d.ox = s.fwx * fw + s.fwz * sw; d.oz = s.fwz * fw - s.fwx * sw;
    const ol = Math.hypot(d.ox, d.oz); d.ox /= ol; d.oz /= ol;
    if (speed > 1.6) { d.ox = vx / speed; d.oz = vz / speed; d.hand[0] = d.hand[1] = false; d.brk = 1; }
    if (how === LEG) overLame(s, d, o.dx, o.dz);
    if (how === DROP) { d.legs = 0; d.back = 0.12; d.arms = 0.55; crumple(s, 1.8, 0.8); stage(d, OVER, 1.2); return; }
    if (how === REEL) {
      const go = speed > 1.6 ? 0 : 0.55 + 0.5 * rnd(s), a = (rnd(s) - 0.5) * 1.5, c = Math.cos(a), n = Math.sin(a);
      d.vx = vx * 0.92 + (o.dx * c - o.dz * n) * go; d.vz = vz * 0.92 + (o.dx * n + o.dz * c) * go; d.steps = speed > 2.2 ? 1 + (rnd(s) * 2.4 | 0) : 2 + (rnd(s) * 3 | 0);
    } else if (how === SIT) { d.vx = -s.fwx * 0.6 + o.dx * 0.2; d.vz = -s.fwz * 0.6 + o.dz * 0.2; d.steps = 1 + (rnd(s) * 2 | 0); }
    else { d.vx = vx * 0.6 + o.dx * 0.18; d.vz = vz * 0.6 + o.dz * 0.18; d.steps = 0; }
    d.slow = o.zone === "bled" ? 1.5 : o.m >= 10 ? 0.72 : 1;
    stage(d, FLINCH, (how === LEG ? 0.16 : 0.10) + 0.10 * rnd(s));
  }
  function overLame(s, d, dx, dz) {
    const e = d.lame ? 1 : -1; d.plant[d.lame] = false;     // (leg 0 is on his -x)
    d.ox = s.fwz * e * 0.8 + s.fwx * 0.35 + dx * 0.3; d.oz = -s.fwx * e * 0.8 + s.fwz * 0.35 + dz * 0.3; const l = Math.hypot(d.ox, d.oz) || 1; d.ox /= l; d.oz /= l;
  }
  function d2p(s, i, o) { const k = i * 3; return (s.p[k] - o.px) ** 2 + (s.p[k + 1] - o.py) ** 2 + (s.p[k + 2] - o.pz) ** 2; }
  // the next foot goes down where his weight is going
  function takeStep(s, d, lead) {
    const F = d.foot, k = s.k, vl = Math.hypot(d.vx, d.vz) || 1, ux = d.vx / vl, uz = d.vz / vl;
    const a0 = F[0] * ux + F[1] * uz, a1 = F[6] * ux + F[7] * uz; let f = a0 < a1 ? 0 : 1;
    if (Math.abs(a0 - a1) < 0.05) f = rnd(s) < 0.5 ? 0 : 1;
    if (d.gone && f === d.last && Math.abs(a0 - a1) < 0.3 * k) f = 1 - f;
    d.last = f; d.gone++; d.sw = f; d.swT = 0; d.swD = cl(0.34 - 0.035 * vl, 0.17, 0.36) * (0.9 + 0.25 * rnd(s));
    const q = f * 6, e = f ? 1 : -1, wide = (0.10 + 0.09 * rnd(s)) * k, sx = Math.cos(d.yaw), sz = -Math.sin(d.yaw), reach = Math.min(0.62 * k, vl * d.swD * 1.05 + lead);
    F[q + 2] = F[q]; F[q + 3] = F[q + 1];
    F[q + 4] = d.hx + ux * reach + sx * e * wide; F[q + 5] = d.hz + uz * reach + sz * e * wide;
  }
  const quad = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t), mid = (a, b, t) => a + (b - a) * t;
  function dying(s, dt) {
    const d = s.dy, k = s.k, F = d.foot; d.t += dt; d.age += dt;
    if (s.lost !== d.lost) {
      d.lost = s.lost; const a = s.lost >> 8 & 1, b = s.lost >> 9 & 1;
      if (s.lost & GONE || (a && b)) { crumple(s, 2.2, 1); d.on = false; return; }
      if ((a || b) && d.ph < KNEEL && d.how !== LEG) { d.how = LEG; d.lame = b; overLame(s, d, 0, 0); stage(d, OVER, 1.4); }
    }
    const u = d.T > 0 ? d.t / d.T : 1, cx = (F[0] + F[6]) * 0.5, cz = (F[1] + F[7]) * 0.5, fx = Math.sin(d.yaw), fz = Math.cos(d.yaw), kneel = s.len[6] + 0.055 * k;
    // Use the fixed body seed. Steps draw random numbers, which used to
    // change the phase of the torso sway under the neck in a single frame.
    const wob = Math.sin(d.age * 5.1 + s.rd % 7) * 0.06, was = d.hy;
    d.reach = Math.min(1, d.reach + dt / 0.3);
    let lx = 0, lz = 0;                                      // how far his chest is out over his hips
    if (d.ph === FLINCH) {
      d.hx += d.vx * dt; d.hz += d.vz * dt; d.hy = d.h0 - 0.035 * k * quad(u); lx = d.dx * 0.10 + fx * d.curl * 0.5; lz = d.dz * 0.10 + fz * d.curl * 0.5;
      if (d.how === LEG) { const e = d.lame ? 1 : -1; d.legs = 0.75; d.hy = d.h0 - 0.14 * k * u; d.hx += fz * e * 0.5 * dt; d.hz -= fx * e * 0.5 * dt; lx = fz * e * 0.22 + fx * 0.2; lz = -fx * e * 0.22 + fz * 0.2; }
      if (u >= 1) {
        if (d.how === LEG) stage(d, OVER, 1.4);
        else if (d.how === REEL || d.how === SIT) stage(d, STEPS, 9);
        else stage(d, KNEES, (0.62 + 0.3 * rnd(s)) * d.slow);
      }
    } else if (d.ph === STEPS) {
      const sp = Math.hypot(d.vx, d.vz), n = d.how === SIT ? 0.4 : 1;
      d.hx += d.vx * dt; d.hz += d.vz * dt; const drag = Math.exp(-(sp > 2 ? 0.9 : 0.5) * dt); d.vx *= drag; d.vz *= drag;
      d.yaw += d.turnd * dt; d.legs = Math.max(0.55, 1 - 0.09 * d.gone);
      d.hy += (d.h0 - (0.045 + 0.022 * d.gone + 0.02 * Math.min(4, sp)) * k - d.hy) * (1 - Math.exp(-9 * dt));
      const lean = Math.min(1.1, d.curl + 0.07 * d.gone); lx = fx * lean + d.vx * 0.13 * n + fz * wob; lz = fz * lean + d.vz * 0.13 * n - fx * wob;
      if (d.sw >= 0) {
        const q = d.sw * 6; d.swT += dt; const w = Math.min(1, d.swT / d.swD), e = w * w * (3 - 2 * w);
        F[q] = mid(F[q + 2], F[q + 4], e); F[q + 1] = mid(F[q + 3], F[q + 5], e);
        if (w >= 1) d.sw = -1;
      } else {
        const off = (d.hx - cx) * d.vx + (d.hz - cz) * d.vz;
        if (d.gone < d.steps && (off > 0.05 * k * sp || d.gone === 0)) takeStep(s, d, 0.05 * k);
        else if (d.gone >= d.steps && off > (0.03 + 0.05 * rnd(s)) * k * sp) {
          if (d.how === SIT) stage(d, SEAT, 0.55 + 0.2 * rnd(s));
          else if (sp > 1.5 || rnd(s) < 0.22) { d.ox = d.vx / (sp || 1); d.oz = d.vz / (sp || 1); stage(d, OVER, 1.6); }
          else stage(d, KNEES, 0.55 + 0.25 * rnd(s));
        }
      }
    } else if (d.ph === KNEES) {
      // the thighs give: faster and faster, his knees out in front of his feet, until they are on the floor
      const w = quad(u); d.hy = mid(d.from, kneel, w); d.hx = mid(d.fx, cx + fx * 0.26 * k, Math.min(1, u)); d.hz = mid(d.fz, cz + fz * 0.26 * k, Math.min(1, u));
      d.vx = d.vz = 0; d.legs = mid(1, 0.8, u); lx = fx * d.curl * (0.6 + 0.5 * u) + fz * wob; lz = fz * d.curl * (0.6 + 0.5 * u) - fx * wob;
      if (u >= 1 || s.cy - s.g0 < kneel + 0.02 * k) {
        d.plant[0] = d.plant[1] = false; d.hy = Math.min(d.hy, s.cy - s.g0);
        if (rnd(s) < 0.3) stage(d, OVER, 1.4); else stage(d, KNEEL, (0.35 + 1.1 * rnd(s) * rnd(s) * 1.6) * d.slow);
      }
    } else if (d.ph === KNEEL) {
      // on his knees: he sags back towards his heels, and sways further over each time
      const p = s.p, mx = (p[27] + p[30]) * 0.5, mz = (p[29] + p[32]) * 0.5;
      d.hx = mid(d.fx, mx - fx * 0.13 * k * u, Math.min(1, u * 3)); d.hz = mid(d.fz, mz - fz * 0.13 * k * u, Math.min(1, u * 3)); d.hy = mid(d.from, kneel * 0.86, u); d.legs = mid(0.95, 0.6, u); d.back = mid(1, 0.6, u);
      const g = 0.35 * u * u; lx = fx * (d.curl * 1.1 + 0.15 * u) + d.ox * g + fz * wob * (1 + 1.5 * u); lz = fz * (d.curl * 1.1 + 0.15 * u) + d.oz * g - fx * wob * (1 + 1.5 * u); d.nod = Math.min(0.9, d.nod + 0.35 * dt);
      if (u >= 1) stage(d, OVER, 1.6);
    } else if (d.ph === SEAT) {
      const w = quad(u); d.hy = mid(d.from, 0.10 * k, w); d.hx = mid(d.fx, cx - fx * 0.40 * k, Math.min(1, u)); d.hz = mid(d.fz, cz - fz * 0.40 * k, Math.min(1, u)); d.vx = d.vz = 0;
      d.legs = mid(0.95, 0.4, u); lx = fx * (d.curl + 0.2 * Math.sin(Math.min(1, u) * 3.14)); lz = fz * (d.curl + 0.2 * Math.sin(Math.min(1, u) * 3.14));
      if (s.cy - s.g0 < 0.17 * k || u > 1.6) { d.plant[0] = d.plant[1] = false; stage(d, SEATED, (0.5 + 1.3 * rnd(s)) * d.slow); }
    } else if (d.ph === SEATED) {
      d.legs = 0; d.back = mid(0.75, 0.35, u); const g = 0.45 * u * u; lx = fx * (d.curl * 0.8) + d.ox * g + fz * wob * 1.4; lz = fz * (d.curl * 0.8) + d.oz * g - fx * wob * 1.4; d.nod = Math.min(0.95, d.nod + 0.4 * dt);
      if (u >= 1) stage(d, OVER, 1.4);
    } else if (d.ph === OVER) {
      if (d.legs > 0) d.legs = Math.max(0, d.legs - dt / 0.12); d.plant[0] = d.plant[1] = false;
      if (d.t <= dt * 1.5 && d.how !== DROP) { const go = 0.7 + 0.5 * rnd(s) + 0.25 * Math.min(4, Math.hypot(s.v[0], s.v[2])); s.w[0] += d.oz * go; s.w[2] -= d.ox * go; s.w[1] += (rnd(s) - 0.5) * 1.2; }
      d.back = Math.max(0, d.back - dt / 0.4); lx = d.lx + d.ox * dt * 3; lz = d.lz + d.oz * dt * 3; d.hy = s.cy - s.g0;
      if (d.brk > 0) d.brk = Math.max(0, d.brk - dt / 0.9);
      d.arms = Math.max(0.3, d.arms - dt * 0.35);
      if ((s.onT && s.down) || u >= 1) { d.back = 0; d.draw = rnd(s) < 0.6 ? (rnd(s) < 0.5 ? 1 : 2) : 0; stage(d, EBB, d.how === DROP ? 0.35 + 0.5 * rnd(s) : 0.8 + 1.9 * rnd(s)); d.from = d.arms; }
    } else {
      // on the ground: what is left of him goes out of his hands and his legs
      d.legs = d.back = 0; d.arms = d.from * Math.max(0, 1 - u);
      if (u >= 1) { d.on = false; s.life = Math.min(s.life, 1.4); }
    }
    d.vy = d.legs > 0 && dt > 0 ? cl((d.hy - was) / dt, -4, 1) : 0;
    const e = 1 - Math.exp(-10 * dt); d.lx += (lx - d.lx) * e; d.lz += (lz - d.lz) * e;
  }
  // what is left of his strength, as forces, a substep at a time
  function holdUp(s, h) {
    const d = s.dy, x = s.x, v = s.v, w = s.w, k = s.k, m = d.mass, W = m * G_BODY;
    if (d.legs > 0) {
      turn(s.r, TRK, 0, -s.com0, 0); const rx = O[0], ry = O[1], rz = O[2];
      const vx = v[0] + w[1] * rz - w[2] * ry, vy = v[1] + w[2] * rx - w[0] * rz, vz = v[2] + w[0] * ry - w[1] * rx, top = 1.8 * W * d.legs;
      let fx = m * (230 * (d.hx - x[0] - rx) + 27 * (d.vx - vx)), fz = m * (230 * (d.hz - x[2] - rz) + 27 * (d.vz - vz)), fy = cl(m * (230 * (s.g0 + d.hy - x[1] - ry) + 27 * (d.vy - vy)) + W, 0, top);
      const fh = Math.sqrt(fx * fx + fz * fz), most = 0.6 * top; if (fh > most) { fx *= most / fh; fz *= most / fh; }
      const f = Math.sqrt(fx * fx + fy * fy + fz * fz);
      if (f > 1) shove(s, TRK, rx, ry, rz, fx / f, fy / f, fz / f, f * h);
      // the knees point where he faces
      const nx = Math.sin(d.yaw), nz = Math.cos(d.yaw), L = s.pl;
      for (let n = 0; n < 2; n++) { const i = (9 + n) * 3; turn(s.r, 6 + n, L[i], L[i + 1], L[i + 2]); shove(s, 6 + n, O[0], O[1], O[2], nx, 0, nz, 26 * k * k * d.legs * h); }
    }
    if (d.back > 0) {
      const q = 1 / Math.sqrt(1 + d.lx * d.lx + d.lz * d.lz), ux = d.lx * q, uy = q, uz = d.lz * q, i5 = m * k * k / 75;
      turn(s.r, TRK, 0, 1, 0); const ax = O[0], ay = O[1], az = O[2];
      turn(s.r, TRK, 0, 0, 1); const yawE = O[2] * Math.sin(d.yaw) - O[0] * Math.cos(d.yaw);
      let tx = i5 * (820 * (ay * uz - az * uy) - 115 * w[0]), ty = i5 * (820 * (az * ux - ax * uz) + 420 * yawE - 80 * w[1]), tz = i5 * (820 * (ax * uy - ay * ux) - 115 * w[2]);
      const t = Math.sqrt(tx * tx + ty * ty + tz * tz), most = 200 * i5 * d.back; if (t > most) { const e = most / t; tx *= e; ty *= e; tz *= e; }
      invI(s, TRK, tx * h, ty * h, tz * h); w[0] += O[0]; w[1] += O[1]; w[2] += O[2];
    }
  }
  /* ON HIS BACK WITH HIS KNEES UP nothing holds them there: they go over, both to one side or one each way, and the
     feet slide out from under. (Left to friction and two flat soles a dead man lay like a man in the sun.) Nor does
     a dead arm prop him: the elbow gives. */
  function slack(s, h, h2) {
    const L = s.pl, k = s.k, side = s.rd & 1 ? 1 : -1, apart = s.rd & 2;
    for (let n = 0; n < 2; n++) {
      // (a prop: a forearm standing on its hand with him above it. One lying under his back would lift him.)
      const b = 4 + n, i = (7 + n) * 3; turn(s.r, b, 0, 1, 0); const stands = O[1] > 0.45; turn(s.r, b, L[i], L[i + 1], L[i + 2]);
      if (stands && s.x[b * 3 + 1] + O[1] - s.supportY < 0.09 * k && s.x[(2 + n) * 3 + 1] > s.x[b * 3 + 1] + 0.05 * k && s.x[1] - s.supportY > 0.22 * k) pull(s, 3 + n, 1.35, 0, 16 * k, h2);
      // chest down on an elbow: the upper arm is a post under him, and it goes out from under
      const u = 2 + n, e = (5 + n) * 3; turn(s.r, u, L[e], L[e + 1], L[e + 2]); const ex = O[0], ey = O[1], ez = O[2], ground = s.x[u * 3 + 1] + ey - s.supportY;
      if (ground < 0.09 * k && -ey > 0.07 * k && s.x[1] - s.supportY > 0.18 * k) {
        turn(s.r, TRK, n ? -1 : 1, 0.8, 0); const l = Math.hypot(O[0], O[2]) || 1, f = Math.min(1, (-ey - 0.07 * k) / (0.06 * k)) * 60 * k * k * k;
        shove(s, u, ex, ey, ez, O[0] / l, 0, O[2] / l, f * h);
      }
    }
    turn(s.r, TRK, 0, 1, 0); const bent = Math.abs(O[1]) < 0.6 && s.cy - s.supportY > 0.26 * k;
    if (!s.onT && !bent) return;
    turn(s.r, TRK, 1, 0, 0); const ax = O[0], az = O[2], al = Math.hypot(ax, az); if (al < 0.4) return;
    // chest down and his seat still up on his knees: they go out from under him, both to one side
    if (bent) for (let n = 0; n < 2; n++) {
      const b = 6 + n, i = (9 + n) * 3; turn(s.r, b, L[i], L[i + 1], L[i + 2]);
      if (-O[1] < 0.1 * k || s.x[b * 3 + 1] + O[1] - s.supportY > 0.2 * k) continue;
      shove(s, b, O[0], O[1], O[2], ax / al * side, 0, az / al * side, 75 * k * k * k * h); shove(s, TRK, 0, 0, 0, -ax / al * side, 0, -az / al * side, 40 * k * k * k * h);
    }
    if (!s.onT) return;
    // nor do they lie shut: his feet roll out and the legs go with them, more on one man than on the next
    if (s.floorT < 1.6) {
      turn(s.r, 8, L[33], L[34], L[35]); const fx = O[0], fz = O[2]; turn(s.r, 9, L[36], L[37], L[38]);
      const gap = (s.x[27] + O[0] - s.x[24] - fx) * ax / al + (s.x[29] + O[2] - s.x[26] - fz) * az / al, wide = (0.26 + 0.1 * (s.rd >> 2 & 3)) * k;
      if (gap < wide) for (let n = 0; n < 2; n++) {
        const i = (9 + n) * 3, f = Math.min(1, (wide - gap) / (0.12 * k)) * (n ? 95 : -95) * k * k * k * h / al; turn(s.r, 6 + n, L[i], L[i + 1], L[i + 2]); shove(s, 6 + n, O[0], O[1], O[2], ax * f, 0, az * f, 1);
      }
    }
    for (let n = 0; n < 2; n++) {
      const b = 6 + n, i = (9 + n) * 3; turn(s.r, b, L[i], L[i + 1], L[i + 2]);
      const up = s.x[b * 3 + 1] + O[1] - s.supportY; if (up < 0.2 * k) continue;
      const e = apart ? (n ? 1 : -1) : side, f = Math.min(1, (up - 0.2 * k) / (0.15 * k)) * 42 * (1 + 3 * cl(s.life - 0.9, 0, 1)) * k * k * k;
      if (up > 0.25 * k) s.kneesUp = true;
      shove(s, b, O[0], O[1], O[2], ax / al * e, 0, az / al * e, f * h);
    }
  }
  // his feet where he put them, his hands where it hurts
  function holdOn(s, h2) {
    const d = s.dy, x = s.x, L = s.pl, k = s.k;
    if (d.legs > 0) for (let f = 0; f < 2; f++) {
      if (!d.plant[f]) continue;
      const b = 8 + f, c = b * 3, i = (11 + f) * 3, q = f * 6; turn(s.r, b, L[i], L[i + 1], L[i + 2]);
      const rx = O[0], ry = O[1], rz = O[2]; let nx = d.foot[q] - x[c] - rx, nz = d.foot[q + 1] - x[c + 2] - rz, ny = 0;
      if (d.sw === f) { const w = Math.min(1, d.swT / d.swD); ny = s.g0 + d.ankle + 0.085 * k * Math.sin(Math.PI * w) - x[c + 1] - ry; }
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l < 1e-5) continue;
      nx /= l; ny /= l; nz /= l;
      shift(s, b, rx, ry, rz, nx, ny, nz, Math.min(l / give(s, b, rx, ry, rz, nx, ny, nz), 520 * k * k * h2));
    }
    if (d.arms > 0 && d.cb >= 0) for (let n = 0; n < 2; n++) {
      if (!d.hand[n]) continue;
      const a = 4 + n, i = (7 + n) * 3, c = a * 3, B = d.cb, o = B * 3, e = d.reach * d.reach * (3 - 2 * d.reach), j = n * 3;
      turn(s.r, a, L[i], L[i + 1], L[i + 2]); const rx = O[0], ry = O[1], rz = O[2];
      turn(s.r, B, mid(d.c0[j], d.c[j], e), mid(d.c0[j + 1], d.c[j + 1], e), mid(d.c0[j + 2], d.c[j + 2], e)); const bx = O[0], by = O[1], bz = O[2];
      let nx = x[o] + bx - x[c] - rx, ny = x[o + 1] + by - x[c + 1] - ry, nz = x[o + 2] + bz - x[c + 2] - rz;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l < 1e-5) continue;
      nx /= l; ny /= l; nz /= l;
      const J = Math.min(l / (give(s, a, rx, ry, rz, nx, ny, nz) + give(s, B, bx, by, bz, nx, ny, nz)), 85 * k * k * d.arms * h2);
      shift(s, a, rx, ry, rz, nx, ny, nz, J); shift(s, B, bx, by, bz, nx, ny, nz, -J);
    }
  }
  // the joints nothing above speaks for
  const NOD_TORQUE = 9;
  function tone(s, j, K, h2) {
    const d = s.dy, k = s.k, n = JS[j] > 0 ? 0 : 1;          // (arms: 0 on his +x)
    // The initial impulse moves the head first. The chin drops as the
    // shoulders fold, without yanking straight to the full nod at impact.
    if (K === NECK) { if (d.arms > 0.02) pull(s, j, d.nod * quad(d.age / 0.18), 0, NOD_TORQUE * d.arms * k, h2); }
    else if (K === SHOULDER || K === ELBOW) {
      if (d.hand[n] && d.brk <= 0) { if (K === ELBOW) pull(s, j, EASE[K][0], 0, SLACK[K], h2); return; }
      const e = d.brk > 0 ? d.brk : 0; if (d.arms < 0.02) return;
      if (e) pull(s, j, K === SHOULDER ? 1.25 + 0.2 * JS[j] : 0.75, 0.3, (K === SHOULDER ? 30 : 20) * e * k, h2);
      else pull(s, j, K === SHOULDER ? 0.25 + 0.25 * Math.sin(d.age * 6 + n * 2) : 0.55, 0.42, (K === SHOULDER ? 9 : 6) * d.arms * k, h2);
    } else if (d.ph === EBB && d.draw && (j === (d.draw === 1 ? (K === HIP ? 5 : 7) : (K === HIP ? 6 : 8)))) pull(s, j, K === HIP ? 0.95 : 1.5, 0.1, (K === HIP ? 46 : 30) * d.arms * k, h2);
  }
  /* ---- ONE FRAME OF ONE BODY ---- */
  const _wf = { x: 0, z: 0, f: 0 }, _we = {};
  function solve(s, dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    const x = s.x, r = s.r, v = s.v, w = s.w, xo = s.xo, ro = s.ro, sk = s.k;
    losses(s); s.solid = solidNear(s, dt); wallScan(s, dt);
    _sea = s.sea; floorScan(s, dt); _sea = false;
    // small steps are for landing: a man in clear air, one who has as good as
    // stopped, and one whose head is a dozen pixels tall (twenty, on a phone) have no use for them
    const small = !!s.ch && eye(s.ch) < (PHONE ? 22 : 12);
    const fast = s.nW ? 0.12 / (Math.hypot(v[0], v[2]) + 0.1) : 1;       // (never so far in one that a partition is behind him)
    let n = 2 * Math.ceil(dt / (s.clear && !s.wet && s.wallT <= 0 ? Math.min(HAIR, fast) : small || s.calm > 0.25 ? HLIE : HMAX) / 2);
    if (n > 6) n = 6;
    const h = dt / n, h2 = h * h, hh = dt * 0.5, G = s.gf || GRAV(), dy = s.dy;
    // the current he is in (a river, a flood, the water behind a wave)
    let cux = 0, cuz = 0;
    if (s.wet) {
      if (CBZ.waterFlowAt) { CBZ.waterFlowAt(x[0], x[2], _wf); cux += _wf.x || 0; cuz += _wf.z || 0; }
      if (CBZ.waterEventSample) { try { CBZ.waterEventSample(x[0], x[2], null, _we); if (_we.active && _we.wet) { cux += _we.currentX || 0; cuz += _we.currentZ || 0; } } catch (e) { /* no event */ } }
    }
    s.life += dt;
    // (grip is his weight times a number, and he weighs here what the page's gravity says: going along the road he drags as he would on a real one, 0.65 g)
    s.slip = 1 - (1 - Math.min(1, 8.8 / G)) * cl((Math.hypot(v[0], v[2]) - 0.8) / 1.6, 0, 1);
    for (let k = 0; k < 2; k++) if (!s.on[s.tc[k] + 1] && Math.abs(s.ft[k] - FOOT_SLACK) > 0.002) { s.ft[k] += (FOOT_SLACK - s.ft[k]) * (1 - Math.exp(-7 * dt)); footAt(s, s.dim, k); }
    if (dy.on) { if (s.live || s.wet || s.pin || s.strike) dy.on = false; else dying(s, dt); }
    if (s.bkV > 0 && !s.live && s.onT && !(s.slump > 0)) { breaks(s, s.bkV); s.bkV = 0; } else if (s.bkT > 0 && (s.bkT -= dt) <= 0) setBroken(s);
    const live = s.live && s.airT < 9;
    if (live && s.strike) CBZ.carStrike.letDown(s, dt);
    const high = live && s.airT > 0.12 && x[1] - s.supportY > 1.5 * sk, soon = high && x[1] - s.supportY - 0.8 * sk < -v[1] * 0.2;
    const kj = 1 - Math.exp(-(live || s.pin || (dy.on && dy.ph < OVER) ? 6 : s.airT > 0.05 ? 1.6 : s.lain ? 4 + 8 * s.calm : 2.2) * h);          // flesh: a joint's own turning dies away
    // The small head inertia makes the active neck spring ring at several
    // cycles per second with limb damping. Estimate its critical rate from
    // pull's stiffness (4 * torque) and inverse nod inertia. Keep the same
    // passive damping as a carried body once the neck loses its tone.
    // A living throw uses HOLD even after wall contact. Damping it like
    // an arm leaves the small head oscillating long after its first nod.
    const neckTorque = live ? HOLD[NECK] * 0.45 : dy.on ? NOD_TORQUE * dy.arms : 0;
    // At least one e-fold per 9.5 ms for an actively braced neck,
    // including high refresh rates where floor contacts are more frequent.
    const neckRate = Math.max(live ? 105 : 40, 2 * Math.sqrt(4 * neckTorque * sk * s.ii[HED * 3]));
    const kn = live || s.pin || s.gf ? 1 - Math.exp(-neckRate * h) : kj;
    // Floor impulses feed relative spin back into the lightest joint.
    // Dissipate that spin through the joint while the upper body rests.
    const contactNeck = 1 - Math.exp(-120 * h);
    const brace = live && s.flung && !s.pin && !s.wet ? 1 - Math.exp(-240 * h) : 0;
    /* LYING, his hips turn on his chest: his legs go over to one side and his shoulders stay where they are. The trunk is one
       bone here, so the turn of the spine is given to the thighs. */
    s.twist = cl(s.twist + (s.onT && !s.live && !s.pin ? 2.5 : -1.2) * dt, 0, 0.12);
    const flat = 1 - Math.exp(-6 * h), dead = Math.exp(-22 * h), soft = Math.exp(-9 * h), lie = Math.exp(-(1.2 + 7 * s.calm) * h), settle = Math.min(0.94, 0.30 * s.calm * s.calm), grip = Math.exp(-5 * h);
    let hard = 0; s.kneesUp = false;
    if (s.live && s.ped && s.ped.dead) s.live = false;        // he died in the air, or of the landing: nobody holds on any more
    if (s.airT > 0.3) s.thud = false;                         // (off the ledge he touched: the street is still to come)
    const came = Math.max(0, -v[1]), cameAt = Math.hypot(v[0], v[2]);
    if (!(s.slump > 0)) { s.v0x = v[0]; s.v0z = v[2]; } if (s.airT > 0.4) s.again = false;
    const pin = s.pin && holdAt(s, s.pin, 0) ? s.pin : null;
    let gone = 1; if (s.out && !s.out.side) { const P = CBZ.carStrike.poseOf(s.out.car, _lp0, 0); gone = cl(1 - (P.vx * P.s + P.vz * P.c) / Math.max(1, s.out.vz0), 0.08, 1.4); }      // (the car goes on folding under him: he gets ahead of it only by what it has lost)
    for (let sub = 0; sub < n; sub++) {
      if (pin && sub) holdAt(s, pin, h);
      xo.set(x); ro.set(r);
      floorBefore(s);
      going(s); const hx = _all[0], hy = _all[1], hz = _all[2], slides = !pin && !dy.on && !s.wet && !s.out && hx * hx + hz * hz > 0.64;
      if (dy.on) holdUp(s, h);
      if (s.onN && !s.live && !pin && !(dy.on && dy.ph < OVER)) slack(s, h, h2);
      for (let b = 0; b < NB; b++) {
        const c = b * 3;
        let g = G;
        if (s.wet) {
          // water carries him: lift by how much of this bone is under, drag toward the current
          const R = b === TRK ? 0.13 * sk : 0.07 * sk, u = cl((s.seaY - x[c + 1] + R) / (2 * R), 0, 1);
          if (u > 0) {
            g = G * (1 - (b === TRK || b === HED ? 1.32 : 1.10) * u);
            const k = 1 - Math.exp(-3.4 * u * h), kw = Math.exp(-3.0 * u * h);
            v[c] += (cux - v[c]) * k; v[c + 1] -= v[c + 1] * k; v[c + 2] += (cuz - v[c + 2]) * k;
            w[c] *= kw; w[c + 1] *= kw; w[c + 2] *= kw;
          }
        }
        v[c + 1] -= g * h;
        x[c] += v[c] * h; x[c + 1] += v[c + 1] * h; x[c + 2] += v[c + 2] * h;
        spinBy(r, b, w[c] * h, w[c + 1] * h, w[c + 2] * h);
      }
      if (s.out) { s.out.t = Math.min(s.out.T, s.out.t + h * gone); led(s, (sub + 1) * h); }
      inertias(s);
      // ---- muscle: letting go, or (a living man in the air) holding on
      for (let j = 0; j < NJ; j++) {
        const K = JK[j];
        if (high) {
          aloft(s, j, K, soon);
          pull(s, j, _air[0], _air[1], HOLD[K] * 0.45 * sk, h2);
        } else if (live) {
          const f = K === NECK ? 0.35 : K === SHOULDER ? 0.95 : K === ELBOW ? 1.15 : K === HIP ? 0.75 : 0.95;
          pull(s, j, f + (j & 1 ? 0.12 : -0.08), K === SHOULDER ? 0.42 : 0.10, HOLD[K] * 0.45 * sk, h2);
        } else if (dy.on) tone(s, j, K, h2);
        else if (s.bk && s.bk.m >> j & 1) { if (s.bkT > 0 || sub === j % n) pull(s, j, s.bk.f[j], s.bk.o[j], s.bkT > 0 ? 34 * sk : 4 * n * sk, h2); }
        else if (sub === j % n) pull(s, j, EASE[K][0], EASE[K][1], SLACK[K] * n * (s.airT > 0.05 || !s.lain ? 0.25 : 1 + 2 * s.calm) * sk, h2);   // (slack flesh: once a frame, for the whole frame)
      }
      let out = 0;
      for (let j = 0; j < NJ; j++) { if (s.tolN >= NJ && s.tol[j] > 0) s.tol[j] = Math.max(0, s.tol[j] - 9 * h); if (limits(s, j)) out |= 1 << j; pinJoint(s, j); }
      if (pin) hang(s, pin); else if (dy.on) holdOn(s, h2);
      floorPush(s, h); if (s.nW) wallPush(s, h);
      for (let j = NJ - 1; j >= 0; j--) { pinJoint(s, j); if (out & (1 << j)) limits(s, j); }
      if (pin) hang(s, pin);
      /* A LANDING IS HEAVY. Thirty-seven kilos of trunk come down through one
         thigh, and one round of give and take leaves the knee under the floor
         and the hip out of its socket. While the joints still disagree, ask
         again; a body in the air or at rest never does. */
      if (s.onN || s.nH) for (let it = 0; it < 7; it++) {
        let gap = 0;
        for (let j = 0; j < NJ; j++) gap = Math.max(gap, pinJoint(s, j));
        if (gap < 0.004) break;
        floorPush(s, h); if (s.nW) wallPush(s, h);
        for (let j = NJ - 1; j >= 0; j--) { pinJoint(s, j); limits(s, j); }
      }
      // After the first upper-body contact the shoulders briefly lift
      // between bounces, even while the limbs are still on the ground.
      /* The floor and the walls have the last word: what the joints just moved, they grip. (What they do to the head
         the neck hands on to the shoulders, so the two are asked in turn until they agree.) */
      const nk = brace && (s.onT || (s.floorT && s.onN)) ? brace : 0;
      for (let it = 0; it < 6; it++) {
        const held = !pin && holdNeck(s, h, it ? 0 : nk);
        if (it && !held) break;
        floorPush(s, h); if (s.nW) wallPush(s, h);
      }
      if (settle > 0) {
        // lying down: what is left of the motion goes, a little more every substep
        for (let c = 0; c < 30; c++) x[c] += (xo[c] - x[c]) * settle;
        for (let c = 0; c < 40; c++) r[c] += (ro[c] - r[c]) * settle;
      }
      if (s.out) led(s, (sub + 1) * h);
      // ---- what they did, as velocities
      inertias(s);
      const ih = 1 / h;
      for (let b = 0; b < NB; b++) {
        const c = b * 3, i = b * 4;
        v[c] = (x[c] - xo[c]) * ih; v[c + 1] = (x[c + 1] - xo[c + 1]) * ih; v[c + 2] = (x[c + 2] - xo[c + 2]) * ih;
        if ((s.press > 0.2 || s.slump > 0) && v[c + 1] > 0.6) v[c + 1] = 0.6;       // (under a car, or just out from under it; or down from a height)
        if (b === TRK && s.slump > 0.2 && !s.whip && v[1] > -s.drop) v[1] = -s.drop;                   // (his own weight, still coming down on his legs)
        const ax = -ro[i], ay = -ro[i + 1], az = -ro[i + 2], aw = ro[i + 3], bx = r[i], by = r[i + 1], bz = r[i + 2], bw = r[i + 3];
        const qw = bw * aw - bx * ax - by * ay - bz * az, k = (qw >= 0 ? 2 : -2) * ih;
        w[c] = (bw * ax + bx * aw + by * az - bz * ay) * k;
        w[c + 1] = (bw * ay - bx * az + by * aw + bz * ax) * k;
        w[c + 2] = (bw * az + bx * ay - by * ax + bz * aw) * k;
        // the fastest a limb of a person whips round, however it was hit
        // (but what the street or a wall stops while the rest of him is still going folds as fast as that makes it: held
        // to a thrown man's pace, a hand went half a metre into the road first)
        const rush = Math.max(s.onN ? came : 0, s.nH ? cameAt : 0) - 5;
        const top = s.out ? 40 : b === TRK ? (s.slump > 0 && !s.whip ? 6 : s.sag && !s.flung ? 7.4 : 11) : rush > 0 ? 16 + (b === HED ? 1.2 : 3.2) * rush : b > 5 && s.slump > 0 ? 24 : 16, l = Math.sqrt(w[c] * w[c] + w[c + 1] * w[c + 1] + w[c + 2] * w[c + 2]);
        if (l > top) {
          const e = top / l; w[c] *= e; w[c + 1] *= e; w[c + 2] *= e;
          r[i] = ro[i]; r[i + 1] = ro[i + 1]; r[i + 2] = ro[i + 2]; r[i + 3] = ro[i + 3];
          spinBy(r, b, w[c] * h, w[c + 1] * h, w[c + 2] * h);
        }
      }
      const im = floorStop(s); if (im < hard) hard = im;
      if (slides && s.onN && !s.nH) dragged(s, hx, hy, hz, G, h);
      if (s.nH) wallStop(s);
      if (im < -HARD_LANDING && s.slump <= 0 && !s.again) { s.slump = 0.45; s.drop = Math.min(8, -im * 0.36); s.hitV = came; if (!s.wet) s.bkV = Math.max(s.bkV || 0, came); s.hitX = s.v0x; s.hitZ = s.v0z; s.again = true; s.whip = false; }
      if (s.slump > 0 && (s.trunkOn || s.slump < 0.38) && whip(s)) rebound(s);
      else if (s.flatT > 0) {                                // (no arm under him holds up what is coming down at that speed)
        s.flatT -= h; turn(r, TRK, 0, 1, 0); const up = O[1], l = Math.hypot(O[0], O[2]) || 1;
        if (Math.abs(up) > 0.1 && s.onN) { const go = up > 0 ? 9 : -9, k = 0.3; w[0] += (O[2] / l * go - w[0]) * k; w[2] += (-O[0] / l * go - w[2]) * k; if (v[1] > -1.5) v[1] -= 0.4; }
      }
      else if (s.slump > 0) { s.slump -= h; if (s.onT) s.drop = 0; else if (s.sunk > 0.012) s.drop *= 0.7; }        // (his own foot is under him: he sits down on it, he does not drive it into the road)
      if (s.sag && !pin && !s.strike && !s.out && !s.wet && s.wallT <= 0 && !(dy.on && dy.ph < OVER)) sags(s);
      for (let j = 0; j < NJ; j++) {
        const P = JP[j] * 3, C = JC[j] * 3;
        const dx = w[C] - w[P], dy = w[C + 1] - w[P + 1], dz = w[C + 2] - w[P + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (l < 1e-6) continue;
        const ux = dx / l, uy = dy / l, uz = dz / l;
        invI(s, JP[j], ux, uy, uz); const px = O[0], py = O[1], pz = O[2], gp = O[0] * ux + O[1] * uy + O[2] * uz;
        invI(s, JC[j], ux, uy, uz); const gc = O[0] * ux + O[1] * uy + O[2] * uz, J = l * (JK[j] === NECK ? (s.onT && !pin ? Math.max(kn, contactNeck) : kn) : kj) / (gp + gc);
        w[C] -= O[0] * J; w[C + 1] -= O[1] * J; w[C + 2] -= O[2] * J;
        w[P] += px * J; w[P + 1] += py * J; w[P + 2] += pz * J;
      }
      // a body on the floor stops rolling, and lies still in the end: a back is broad and flat, it does not go over and over like a log
      if (s.onT || s.corpseT > 0.3 || s.calm > 0.4) {
        w[0] *= lie; w[1] *= lie; w[2] *= lie;
        // ..and nothing in it lifts again: what the fall had left goes into the flesh, not into a hip or a knee swinging up
        if (!s.live && !pin && v[0] * v[0] + v[2] * v[2] < 6) {
          turn(r, TRK, 0, 1, 0); const a = (w[0] * O[0] + w[1] * O[1] + w[2] * O[2]) * flat; w[0] -= O[0] * a; w[1] -= O[1] * a; w[2] -= O[2] * a;
          if (s.lain) { w[0] *= soft; w[1] *= soft; w[2] *= soft; }
          for (let c = 1; c < 30; c += 3) if (v[c] > 0) v[c] *= dead;
        }
      }
      if (s.out && s.out.t >= s.out.T) loose(s);
      if (pin) { const c = PB[pin.pts[0]] * 3, k = Math.exp(-5 * h); w[c] *= k; w[c + 1] *= k; w[c + 2] *= k; }      // (hands on him: he swings, and stops)
      // ..and nothing he meets on the way down turns him like a top: shoes and cloth drag on the ground he turns over
      if (s.wallT > 0) w[1] *= grip * grip; else if (s.onN) w[1] *= grip;
      // ---- twice a frame the points meet the walls, the car, the holder and the other dead
      if (sub === (n >> 1) - 1 || sub === n - 1) meet(s, sub === n - 1 ? 1 : 0, hh, dt);
    }
    pullPoints(s, hh);
    s.cx = (s.p[9] + s.p[12]) * 0.5; s.cy = (s.p[10] + s.p[13]) * 0.5; s.cz = (s.p[11] + s.p[14]) * 0.5;
    if (!s.thud && hard < -4) {
      s.thud = true;
      const cm = CBZ.camera && CBZ.camera.position;
      // A wrist whipping into the floor can hit twice as fast as the
      // torso. Use the body's incoming speed for the single landing injury.
      met(s, Math.max(came, Math.hypot(s.v[0], s.v[2]) * 0.6), 0, 1, 0, false);
      if (cm) sound(s, cm, Math.min(1.3, 0.35 + came * 0.06));
      if (came > 7 && !s.wet) grit(s, came, cm);
    } else if (s.second && s.onT) {                          // down again after the rebound: a softer one
      s.second = false; if (CBZ.camera) sound(s, CBZ.camera.position, 0.4);
    }
    rest(s, dt);
  }
  function sound(s, cm, volume) {
    if (!CBZ.sfx || !cm) return;
    const d = Math.hypot(s.cx - cm.x, s.cy - cm.y, s.cz - cm.z);
    if (d < 60) CBZ.sfx("hit", { dist: d, volume: volume, force: true });
  }
  // what lay on the road goes out from under him, low, all round, and is gone in a second and a half
  function grit(s, sp, cm) {
    const GP = CBZ.gpuParticles; if (!GP || !GP.emit || (cm && (s.cx - cm.x) ** 2 + (s.cz - cm.z) ** 2 > 3600)) return;
    const k = Math.min(1, (sp - 5) / 15);
    GP.emit("dust", { x: s.cx, y: s.supportY + 0.06, z: s.cz, n: Math.round(3 + 4 * k), r: 0.35, rUp: 0.04, vx: 0, vy: 0.12 + 0.2 * k, vz: 0, vr: 1.2 + 1.8 * k, life: 1.1 + 0.6 * k, size: 0.16, grow: 0.7 + 0.5 * k, color: 0x9a948a, op: 0.12 + 0.12 * k, drag: 3.2, buoy: 0 });
  }
  /* A MAN WHO WAS THROWN MEETS THE GROUND, OR A WALL, AT A SPEED: that speed is
     the injury (systems/trauma.js decides what it opens). A body shot or blown
     up in the street has its wounds already. */
  const _md = { x: 0, y: 0, z: 0 }, _mo = { wall: false, dir: _md, y: null };
  function met(s, speed, nx, ny, nz, wall) {
    if (!s.flung || !CBZ.trauma || !CBZ.trauma.slam) return;
    if (s.isPlayer && !wall && CBZ.game.mode === "city" && !CBZ.player.dead && CBZ.cityFallLand) { CBZ.cityFallLand(speed); return; }
    const who = s.isPlayer ? (CBZ.surv && CBZ.surv.playerActor && !CBZ.player.dead ? CBZ.surv.playerActor : null) : s.ped;
    if (!who) return;
    _md.x = nx; _md.y = ny; _md.z = nz; _mo.wall = wall; _mo.y = null;               // (slam writes the height it chose into this)
    CBZ.trauma.slam(who, speed, _mo);
  }
  function intoWall(s, speed, nx, nz) {
    if (!s.flung || !(speed > 1)) return;
    met(s, speed, nx, 0, nz, true);
    if (speed < 4) return;
    const cm = CBZ.camera && CBZ.camera.position;
    if (cm && CBZ.sfx && (s.cx - cm.x) ** 2 + (s.cz - cm.z) ** 2 < 400) CBZ.sfx("hit");
    if (s.isPlayer && CBZ.shake) CBZ.shake(Math.min(0.8, 0.15 + speed * 0.04));
  }
  // is there anything solid within his reach this frame? (most men go down in the open)
  function solidNear(s, dt) {
    if (!CBZ.solidNear) return true;
    const v = s.v, r = 1.3 * s.k + 0.35 + Math.hypot(v[0], v[2]) * dt * 1.5;
    return CBZ.solidNear(s.x[0], s.x[1], s.x[2], r, r + Math.abs(v[1]) * dt * 1.5, s.strike ? s.strike.car : null);
  }
  /* The rest of the world, through the points. */
  function meet(s, half, hh, dt) {
    const p = s.p, q = s.q, sk = s.k, p0 = s.p0;
    p0.set(p);                                               // where the points were at the last of these
    pullPoints(s, hh);
    s.pw.set(p); s.qw.set(q);
    let any = false;
    if (s.strike && CBZ.carStrike) { CBZ.carStrike.substep(s, p, q, p0, hh, half, dt, RAD); any = true; }
    if (corpsePass(s, p, q, sk, hh)) any = true;
    if (any && pushPoints(s, hh)) pullPoints(s, hh);
    if (s.nearWall > 0) s.nearWall -= hh;
    if (s.strike && CBZ.carStrike) offTheCar(s, hh);
  }
  /* A BODY BENT ROUND A BONNET. One push moves a point; the bones it hangs on
     pull it back into the metal. So hull and joints are asked in turn until
     they agree: nothing here strikes him again (the strike is
     carStrike.substep's), it only takes him out of the shape it left. */
  const _cr = { fit: true, cab: 0, led: false, touch: 0, jx: 0, jy: 0, jz: 0, contacts: 0, under: 0, lift: 0, liftF: 0, liftR: 0, close: [0, 0, 0, 0, 0, 0, 0], ev: [], sweep: false };
  function offTheCar(s, hh) {
    const CS = CBZ.carStrike, st = s.strike;
    if (st.quiet && st.R && st.R.under) {
      /* RUN OVER WHERE HE LIES: he is pressed flat, the tyres climb him
         (carstrike.js rideUp) and nothing under a car goes up. Pushing his
         bones out of the car's shape as well would push them up through it. */
      s.press = 1;
      const flat = Math.max(s.p[1], s.p[4], s.p[7], s.p[10], s.p[13]) - s.supportY < 0.5 * s.k;
      if (flat) { CS.measure(s, RAD); return; }
    }
    for (let it = 0; it < 12; it++) {
      inertias(s);
      for (let j = 0; j < NJ; j++) pinJoint(s, j);
      pullPoints(s, hh);
      s.pw.set(s.p); s.qw.set(s.q);
      _cr.contacts = _cr.under = 0; _cr.ev.length = 0;
      if (it) _cr.sweep = false;                             // what the car drags along it drags once
      _cr.cab = st.cab; _cr.led = !!s.out;
      CS.core.pass(st.S, st.b, st.b, s.p, s.q, s.pw, RAD, s.k, hh, groundUnder, _cr);
      if (!_cr.contacts && !_cr.under) break;
      if (!pushPoints(s, hh)) break;
      pullPoints(s, hh);
    }
    CS.measure(s, RAD);
  }
  /* HE DOES NOT COME UP AGAIN. Where he folds to the end of a joint, or his head meets the ground, the give of flesh and
     bone takes the blow; here it came back at him, and he sat up. A man who drops where he stood only ever goes down. */
  function sags(s) {
    const v = s.v, w = s.w; if (v[1] > 0.2) { const d = v[1] - 0.2; for (let c = 1; c < 30; c += 3) v[c] -= d; }
    turn(s.r, TRK, 0, 1, 0); const l2 = O[0] * O[0] + O[2] * O[2], up = w[2] * O[0] - w[0] * O[2]; if (up < 0.4 || l2 < 0.03) return;
    const q = (up - 0.4) / l2; w[2] -= O[0] * q; w[0] += O[2] * q;
  }
  /* NOTHING HOLDS A DEAD BACK UP. The trunk is one rod here, and a rod on its end balances; a spine folds. Sat up on his
     heels, a step or somebody else, he goes over at once, the way he leans. */
  function goOver(s, dt) {
    if (s.wallT > 0 || s.wet || s.out || s.strike || s.life < 0.2 || Math.abs(s.v[1]) > 1.2 || !(s.onN || s.touchT > 0)) return;
    turn(s.r, TRK, 0, 1, 0); const up = O[1]; if (up < 0.3) return;
    let dx = O[0], dz = O[2]; const l = Math.hypot(dx, dz);
    if (l < 0.12) { if (!s.pushSd) s.pushSd = rnd(s) < 0.5 ? -1 : 1; turn(s.r, TRK, 0.8 * s.pushSd, 0, 0.6); const m = Math.hypot(O[0], O[2]) || 1; dx = O[0] / m; dz = O[2] / m; } else { dx /= l; dz /= l; }
    turn(s.r, TRK, 0, -s.com0, 0);
    const hx = s.x[0] + O[0], hy = s.x[1] + O[1], hz = s.x[2] + O[2], a = 11 * Math.min(1, (up - 0.3) / 0.4) * dt, wx = dz * a, wz = -dx * a;
    for (let b = 0; b < 6; b++) {
      const c = b * 3, rx = s.x[c] - hx, ry = s.x[c + 1] - hy, rz = s.x[c + 2] - hz;
      s.w[c] += wx; s.w[c + 2] += wz; s.v[c] -= wz * ry; s.v[c + 1] += wz * rx - wx * rz; s.v[c + 2] += wx * ry;
    }
  }
  /* AT REST. A limp body has nothing to hold its chest up but what it leans on:
     the chest's height over the floor says whether he is DOWN; one held up by
     a wall, a car or another body keeps its lean. Once he is down the flesh
     takes the last of the motion out (calm, 0..2 over a second and a half), so he lies
     still instead of being switched off mid-twitch. */
  function rest(s, dt) {
    if (s.wallT > 0) s.wallT -= dt;
    if (s.press > 0) s.press = Math.max(0, s.press - dt * 3);
    if (s.corpseT > 0) s.corpseT -= dt;
    if (s.touchT > 0) s.touchT -= dt;
    turn(s.r, TRK, 0, 1, 0);
    const chest = s.x[1] + O[1] * (s.len[0] * 0.8 - s.com0) - s.supportY, pel = s.cy - s.supportY;
    s.down = s.wet || (s.corpseT > 0 && (s.life > 3 || ((Math.abs(O[1]) < 0.55 || chest < 0.36 * s.k) && pel < 0.40 * s.k))) || (chest < 0.34 * s.k && pel < 0.31 * s.k);        // (0.17 flat; an arm or a knee can be under him)
    s.airT = s.onN ? 0 : s.airT + dt;
    if (s.onT) s.floorT += dt;
    // sat against a wall is a rest too, once his seat is on the floor; halfway down it is not
    const held = s.lain = s.down || (s.wallT > 0 && pel < 0.30 * s.k) || (s.life > 4.2 && chest < 0.5 * s.k && pel > 0.2 * s.k) || s.props > 6;   // (draped over his own leg; sat up on his seat is not a rest)
    let e = 0;
    for (let b = 0; b < NB; b++) {
      const c = b * 3, l = s.len[b] * 0.5;
      // (a bone turning about its own length takes nothing of him anywhere)
      turn(s.r, b, 0, 1, 0); const own = s.w[c] * O[0] + s.w[c + 1] * O[1] + s.w[c + 2] * O[2];
      e = Math.max(e, s.v[c] * s.v[c] + s.v[c + 1] * s.v[c + 1] + s.v[c + 2] * s.v[c + 2], (s.w[c] * s.w[c] + s.w[c + 1] * s.w[c + 1] + s.w[c + 2] * s.w[c + 2] - own * own) * l * l);
    }
    /* HE MAY BE STOPPED WHERE HE IS (somebody else needs the place): low and
       slow. `down` is not that: it is also anybody who touches another body,
       and in a crowd men were stopped on their feet. */
    s.lies = e < 1.2 && (s.corpseT > 0 ? chest < 0.75 * s.k && pel < 0.7 * s.k : chest < 0.42 * s.k && pel < 0.42 * s.k);
    const heap = s.corpseT > 0;
    s.calm = s.wet || s.dy.on || (s.kneesUp && !heap && s.life < 3.5) ? 0 : cl(s.calm + (held && (s.onN || heap) && e < (heap ? 6 : 2.2) ? dt / (heap ? (e < 0.4 ? 0.18 : 0.3) : e < 0.4 ? 0.25 : 0.55) : -dt * 3), 0, 2);
    /* STILL is a question about places, not speeds: has any part of him gone
       anywhere in the last SLEEP_T? (An arm pressed between the floor and its
       own shoulder shimmers a tenth of a millimetre for ever, and its speed
       never says so.) */
    s.still += dt;
    if (s.still >= SLEEP_T) {
      let far = 0; const p = s.p, z = s.ps;
      for (let i = 0; i < 39; i++) { const d = Math.abs(p[i] - z[i]); if (d > far) far = d; z[i] = p[i]; }
      s.quiet = far < SLEEP_D * (1 + 1.5 * cl((s.life - (heap ? 0.8 : 1.2)) / 0.8, 0, 1)); s.still = 0;
    }
    if (s.pin || s.dy.on) return;
    if (!held && !s.live) goOver(s, dt);
    if (s.live) {
      // in the water he swims; the rest of it is the swimmer's
      if (s.wet && s.life > 0.45) { intoWater(s); return; }
      // a living man does not wait to be still: once he is down and slow he starts to get up
      // Let the limbs settle over the rim before get-up takes the pose.
      const settleTime = s.supportY > s.g0 + 0.15 ? 0.78 : 0.25;
      if (((held || s.life > 2.2) && s.floorT > settleTime && (Math.sqrt(e) < 0.9 || s.quiet)) || s.life > MAX_LIFE) liveHandoff(s);
      return;
    }
    /* PROPPED ON HIS OWN ARM, half up, or sat bolt upright between two of them:
       no muscle holds that. He goes over the way he already leans (straight up:
       onto his back), arms and all, harder each time he has to be told. */
    if (!held && !(heap && s.life < 2.5) && ((s.quiet && s.life > 0.8) || (s.onN && e < 0.25 && s.life > 1.3 + 0.45 * s.props))) {
      turn(s.r, TRK, 0, 1, 0);
      const l = Math.hypot(O[0], O[2]), up = l < 0.3; let dx = up ? 0 : O[0] / l, dz = up ? 0 : O[2] / l;
      if (up) { turn(s.r, TRK, s.props & 1 ? (rnd(s) < 0.5 ? -0.8 : 0.8) : 0, 0, -1); const m = Math.hypot(O[0], O[2]) || 1; dx = O[0] / m; dz = O[2] / m; }
      const go = 1.6 + 1.3 * Math.min(4, s.props++), px = s.x[0], pz = s.x[2], py = s.cy;
      turn(s.r, TRK, 0, -s.com0, 0); const hx = px + O[0], hz = pz + O[2];
      /* FACE DOWN WITH HIS SEAT IN THE AIR, folded over his own knees: nobody lies like that, his hips go over to one side
         and take the knees with them */
      const fold = chest < 0.42 * s.k && pel > 0.30 * s.k && !up, sd = fold ? (Math.abs(s.pushSd || 0) === 1 ? s.pushSd : (s.pushSd = rnd(s) < 0.5 ? -1 : 1)) : 0;
      if (fold) for (const b of [0, 6, 7, 8, 9]) { const c = b * 3, h = Math.max(0, s.x[c + 1] - s.supportY), q = 4.2 * sd * (1 + 0.25 * s.props); s.v[c] += -dz * q * h; s.v[c + 2] += dx * q * h; s.w[c] += dx * q; s.w[c + 2] += dz * q; }
      else for (let b = 0; b < 6; b++) {
        const c = b * 3, rx = s.x[c] - hx, ry = s.x[c + 1] - py, rz = s.x[c + 2] - hz, wx = dz * go, wz = -dx * go;
        s.w[c] += wx; s.w[c + 2] += wz; s.v[c] -= wz * ry; s.v[c + 1] += wz * rx - wx * rz; s.v[c + 2] += wx * ry;
      }
      for (let b = 2; b < NB; b++) { turn(s.r, b, (b < 6 ? -1 : 1) * 2.2, 0, 0); s.w[b * 3] += O[0]; s.w[b * 3 + 1] += O[1]; s.w[b * 3 + 2] += O[2]; }
      s.quiet = false; s.ps.fill(1e9);
    }
    if ((s.quiet && s.press <= 0 && held && !(s.kneesUp && !heap && pel > 0.2 * s.k && s.life < 3)) || (s.life > MAX_LIFE && !s.wet)) { s.asleep = true; s.v.fill(0); s.w.fill(0); restFit(s); }
  }
  function makeSlot(idx) {
    return {
      idx, used: false, ped: null, ch: null, isPlayer: false, lost: 0, lostN: 0,
      age: 0, still: 0, asleep: false, life: 0, thud: false,
      cx: 0, cy: 0, cz: 0,                  // pelvis (death cam follows this)
      // the thirteen points, now and a half step ago (p - q is a velocity), and
      // as they were before the world had its say (pw, qw) and at the last half (p0)
      p: new Float32Array(39), q: new Float32Array(39), pw: new Float32Array(39), qw: new Float32Array(39), p0: new Float32Array(39), ps: new Float32Array(39), quiet: false,
      kv: new Float32Array(39), kicked: false,               // (city/carstrike.js clears these; nothing is banked here any more)
      // the bones: place, turn, speed, spin, and where they were a substep ago
      x: new Float64Array(30), r: new Float64Array(40), v: new Float64Array(30), w: new Float64Array(30), xo: new Float64Array(30), ro: new Float64Array(40),
      im: new Float64Array(10), ii: new Float64Array(30), iw: new Float64Array(60), len: new Float64Array(10), ja: new Float64Array(54), pl: new Float64Array(39),
      com0: 0.2, headR: 0.1,
      // where he meets the floor (contacts)
      tops: new Uint16Array(WMAX), nTops: 0, wasOnFurniture: false,
      W: new Float64Array(WMAX * 8), nW: 0, wh: new Float64Array(WHITS * 4), nH: 0,
      nc: 0, nb: 0, nf: 0, rough: false, ux: 0, uz: 0, sunk: 0, cb: new Uint8Array(NC), cl: new Float64Array(NC * 3), cr: new Float64Array(NC), cm: new Float64Array(NC),
      gx: new Float64Array(NC), gy: new Float64Array(NC), gz: new Float64Array(NC), vn: new Float64Array(NC), on: new Uint8Array(NC), sl: new Float64Array(NC),
      tc: [0, 0], ft: [0, 0], hc: [0, 0], hw: [0, 0], hs: [0, 0], hp: new Float64Array(8), hr: [new THREE.Quaternion(), new THREE.Quaternion()], dim: null, fresh: true, solid: true, gcx: 0, gcz: 0, slip: 1, nearWall: 0, tol: new Float64Array(9), tolN: 0,        // the heels' places in that list, the ankles, his measures
      gn: [0, 1, 0], g0: 0, supportY: 0, onN: 0, onT: 0, airT: 0, floorT: 0, calm: 0,
      dy: newDying(), kneesUp: false, twist: 0, rd: 0, gf: 0,                                 // what is left of his strength, and the gravity he falls at (0: the game's)
      rs: 1, slump: 0, drop: 0, hitV: 0, hitX: 0, hitZ: 0, v0x: 0, v0z: 0, again: false, second: false, whip: false, wgx: 0, wgz: 0, trunkOn: false,
      k: 1, fwx: 0, fwz: 1, hk: 0.95, noBeat: false,         // his size, the way he faced, his hip height
      pin: null, wet: false, sea: false, seaY: 0, seaDy: 0,
      down: false, lies: false, lain: false, press: 0, owed: 0, wallT: 0, corpseT: 0, touchT: 0, inIt: 0, inOut: 0, inNew: false, props: 0, pushSd: 0,     // chest on the floor / wall / resting on another corpse
      live: false,                           // a LIVING body: gets up after (liveHandoff)
      strike: null,                          // the car this body is in contact with (city/carstrike.js)
      bk: null, bkT: 0, bkV: 0, flatT: 0,              // his broken joints, and how hard he came down on them
      out: null, fit: 0,                               // on his way out of a car, and how much of his own size he has back (0: all of it)
      lift: 0, liftN: 0,                     // the last of the fit to the ground, eased in (restFit)
    };
  }
  const slots = [];
  /* THE POOL IS GROWN, NEVER PRE-PAID. Every slot carries several Float32
     arrays, so a page that raises the ceiling for the deaths it MIGHT see
     would otherwise pay for all of them the moment this file parses. The list
     starts at the seed and only reaches for the ceiling when a body actually
     arrives and no free slot is left (see start()). */
  const POOL_SEED = 10;
  function grow(n) {
    const want = Math.min(POOL_N(), n);
    while (slots.length < want) slots.push(makeSlot(slots.length));
    return slots;
  }
  grow(POOL_SEED);
  let seq = 0;

  const _a = new THREE.Vector3();
  const _qt = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _qa = new THREE.Quaternion();
  const _np = { x: 0, y: 0, z: 0 }, _nd = { x: 0, y: 0, z: 0 };

  function charOf(t) { return t.char || (t.isPlayer ? CBZ.playerChar : null); }
  // platform-aware support under a point (stairs are ramps, roofs count) —
  // this is what lets a body drape over a ledge and slide down a stairwell.
  /* OVER THE SEA groundAt says 0 out to the horizon, half a metre above the water: a man blown off a quay came down on
     that, two metres out, and lay in the air on nothing. Whoever is over water asks what is built there (a pier, a
     deck, a slipway) and then the seabed (city/waterfield.js, the one seabed). */
  let _sea = false;
  function groundUnder(x, z, y) {
    const g = CBZ.groundAt ? CBZ.groundAt(x, z, y) : CBZ.floorAt ? CBZ.floorAt(x, z) : 0;
    if (!_sea || g > 0 || !(CBZ.citySeaBedDepth && CBZ.citySeaBedDepth(x, z) > 0)) return g;
    const b = CBZ.builtTopAt ? CBZ.builtTopAt(x, z, y == null ? 0.3 : y) : -Infinity;
    return b > -Infinity ? b : CBZ.citySeaBedY(x, z);
  }
  // grounded-corpse contract: down=9999 keeps CBZ.body.busy true forever (peds.js
  // skips the body), and the fling is zeroed so grapple never moves it under us.
  function bumpPhys(t) {
    if (t.isPlayer && t.netKind !== "player") return;      // physics.js owns the player body
    const ph = CBZ.body && CBZ.body.phys ? CBZ.body.phys(t) : t._phys;
    if (!ph) return;
    ph.air = false; ph.vx = ph.vy = ph.vz = 0; ph.kx = ph.kz = 0;
    ph.spin = ph.spinZ = 0; ph.shock = 0; ph.settle = 1;
    ph.down = Math.max(ph.down, 9999);
  }

  function releaseSlot(s) {
    if (s.ped) {
      if (s.fit && s.ped.group) s.ped.group.scale.setScalar(1);      // (thrown out of a seat, and his place taken before he had grown to his own size)
      angles(s.ch); for (let n = 0; n < 2; n++) if (s.hw[n]) handBack(s, n);
      if (s.ped._ragSlot === s.idx) s.ped._ragSlot = null;
      s.ped._ragActive = false;
      if (s.ch && s.ch.parts && s.ch.parts.la) s.ch.parts.la._solved = s.ch.parts.ra._solved = s.ch.neck._solved = false;
      if (s.isPlayer && CBZ.player) CBZ.player._ragOn = false;
      // facial.js owns neck yaw additively on the player — don't leave our twist
      if (s.isPlayer && s.ch && s.ch.neck) s.ch.neck.rotation.y = 0;
    }
    s.used = false; s.ped = null; s.ch = null; s.isPlayer = false;
    s.asleep = false; s.still = 0; s.life = 0; s.thud = false;
    s.kicked = false; s.v.fill(0); s.w.fill(0);
    s.dy.on = false; s.gf = 0; s.calm = 0; s.airT = 0; s.floorT = 0; s.onN = s.onT = 0;
    s.out = null; s.fit = 0;
    s.pin = null; s.wet = s.sea = false; s.seaY = 0; s.seaDy = 0;
    s.owed = 0; s.down = s.lies = s.lain = false; s.press = 0; s.wallT = 0; s.corpseT = 0; s.liftN = 0;
    s.live = false; s.strike = null; s.anyMode = false;
  }

  // something moved him: he is nobody's still life any more
  function wake(s) { s.lies = false; s.props = 0; s.asleep = false; s.quiet = false; s.still = 0; s.calm = 0; s.liftN = 0; s.airT = 0; s.floorT = 0; s.life = 0; s.ps.fill(1e9); }
  /* THE DICE ARE THE BODY'S OWN. Where a body ends up is a place other systems
     (and, one day, other machines) agree on, so nothing here draws from
     Math.random: every slot runs a small stream seeded from who and where. */
  function rnd(s) { s.rs = (Math.imul(s.rs, 1664525) + 1013904223) >>> 0; return s.rs / 4294967296; }
  function seedDice(s, t) {
    if (t._deathSeed == null) t._deathSeed = ((Math.imul((s.x[0] * 512) | 0, 73856093) ^ Math.imul((s.x[2] * 512) | 0, 19349663) ^ Math.imul(seq + 7, 83492791)) >>> 0) % 6283 / 1000;
    s.rs = (Math.imul((t._deathSeed * 1e6) | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
    rnd(s); s.rd = rnd(s) * 256 | 0;
  }
  // his whole mass, moving as one: v everywhere, turning at w about his middle
  function heave(s, vx, vy, vz, wx, wy, wz) {
    let mx = 0, my = 0, mz = 0, m = 0;
    for (let b = 0; b < NB; b++) { const k = 1 / s.im[b]; mx += s.x[b * 3] * k; my += s.x[b * 3 + 1] * k; mz += s.x[b * 3 + 2] * k; m += k; }
    mx /= m; my /= m; mz /= m;
    for (let b = 0; b < NB; b++) {
      const c = b * 3, dx = s.x[c] - mx, dy = s.x[c + 1] - my, dz = s.x[c + 2] - mz;
      s.v[c] += vx + wy * dz - wz * dy; s.v[c + 1] += vy + wz * dx - wx * dz; s.v[c + 2] += vz + wx * dy - wy * dx;
      s.w[c] += wx; s.w[c + 1] += wy; s.w[c + 2] += wz;
    }
  }
  /* THE LIMBS GO THEIR OWN WAY. An arm weighs a twentieth of him: whatever took
     his body took his arms and legs harder, and each a little differently, so
     they are flung out ahead of the trunk and trail it for the rest of the
     flight. `sp` = how much faster than him their far ends leave (m/s). */
  const _end = new Float64Array(30);
  function flail(s, dx, dz, sp, wild) {
    const v = s.v, w = s.w;
    for (let b = 2; b < NB; b++) {
      turn(s.r, b, 0, -s.len[b], 0);                         // the bone, from its joint to its end
      const rx = O[0], ry = O[1], rz = O[2], l2 = rx * rx + ry * ry + rz * rz || 1, c = b * 3, near = b === 4 || b === 5 || b > 7 ? c - 6 : -1;
      const k = sp * (0.85 + (wild == null ? 1 : wild) * (0.9 * rnd(s) - 0.45)) * (b < 6 ? 1 : 0.7) * (near >= 0 ? 0.6 : 1), a = (rnd(s) - 0.5) * 2 * (wild == null ? 1 : wild);
      const ux = (dx * Math.cos(a) - dz * Math.sin(a)) * k, uz = (dx * Math.sin(a) + dz * Math.cos(a)) * k, uy = (rnd(s) * 1.1 - 0.15) * k;
      let wx = (ry * uz - rz * uy) / l2, wy = (rz * ux - rx * uz) / l2, wz = (rx * uy - ry * ux) / l2;
      if (near >= 0) {
        // an elbow or a knee can only be flung the way it bends
        turn(s.r, b, 1, 0, 0); const f = wx * O[0] + wy * O[1] + wz * O[2], m = Math.min(14, Math.abs(f)) * (b < 6 ? -1 : 1);
        wx = O[0] * m; wy = O[1] * m; wz = O[2] * m;
      }
      const ex = wy * rz - wz * ry, ey = wz * rx - wx * rz, ez = wx * ry - wy * rx;       // how fast its far end goes for that
      const px = near >= 0 ? _end[near] : 0, py = near >= 0 ? _end[near + 1] : 0, pz = near >= 0 ? _end[near + 2] : 0;
      w[c] += wx; w[c + 1] += wy; w[c + 2] += wz;
      v[c] += px + ex * 0.5; v[c + 1] += py + ey * 0.5; v[c + 2] += pz + ez * 0.5;
      _end[c] = px + ex; _end[c + 1] = py + ey; _end[c + 2] = pz + ez;
    }
  }
  // which part of him a place on him belongs to
  function zoneAt(s, pt) {
    const p = s.p, d = (i, j, u) => { const a = i * 3, b = j * 3; return Math.hypot(p[a] + (p[b] - p[a]) * u - pt.x, p[a + 1] + (p[b + 1] - p[a + 1]) * u - pt.y, p[a + 2] + (p[b + 2] - p[a + 2]) * u - pt.z); };
    turn(s.r, TRK, 0, 1, 0); const up = (pt.x - s.x[0]) * O[0] + (pt.y - s.x[1]) * O[1] + (pt.z - s.x[2]) * O[2] + s.com0;       // over his hips, along his spine
    if (d(0, 0, 0) < 0.17 * s.k) return "head";
    const leg = Math.min(d(3, 9, 0.6), d(9, 11, 0.1), d(9, 11, 0.6), d(4, 10, 0.6), d(10, 12, 0.1), d(10, 12, 0.6)), arm = Math.min(d(1, 5, 0.6), d(5, 7, 0.3), d(7, 7, 0), d(2, 6, 0.6), d(6, 8, 0.3), d(8, 8, 0));
    if (up < 0.02 * s.k && leg < 0.24 * s.k) return "leg";
    if (up > s.len[0] - 0.02 * s.k) return "neck";
    if (arm < 0.075 * s.k) return "arm";
    return up < 0.24 * s.k ? "belly" : "chest";
  }
  /* WHAT HIT HIM. A bullet weighs a few grams: it moves a body by a hand's
     breadth a second, the part it struck by a little more, and what brings him
     down is what it broke. A blast or a car moves all of him, and turns him
     slowly: the ground was under his feet and the push is above or below his middle.
       under 14       a round (~6 a pistol, ~11 a rifle, 13 a close shotgun)
       14 .. 19       a shove (an animal, a wing, a fender): limp as it takes him
       20 .. 34       a blast: out more than up. */
  let _why = null;                                           // what the caller of ragdollDie knows of it
  function kick(s, point, dir, imp) {
    let dx = dir ? (dir.x || 0) : 0, dy = dir ? (dir.y || 0) : 0, dz = dir ? (dir.z || 0) : 0;
    const dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dl < 0.001) { dx = -s.fwx; dz = -s.fwz; dy = 0; }   // no line at all: he folds back where he stands
    else { dx /= dl; dy /= dl; dz /= dl; }
    const m = Math.max(1, Math.min(34, imp || 6)), boom = m >= 20, why = _why; _why = null;
    turn(s.r, TRK, 0, 1, 0);
    const standing = O[1] > 0.55 && s.x[1] - groundUnder(s.x[0], s.x[2], s.x[1] + 0.3) > 0.62 * s.k;
    if (boom) {
      // (a blast comes back up off the ground under a man who is lying on it)
      const flat = !standing && s.x[1] - groundUnder(s.x[0], s.x[2], s.x[1] + 0.3) < 0.4 * s.k, near = Math.min(1, (m - 20) / 14);
      const out = (1.5 + near * 7.3) * (flat ? 1.25 : 1), vary = 0.85 + 0.3 * rnd(s), up = (flat ? 2.2 + near * 5.4 : 1.6 + near * 4.8) * (0.85 + 0.3 * rnd(s));
      /* A hand grenade knocks a man over and little more; a rocket at his feet
         turns him over once: so much of a turn in the time he is off the ground,
         over backward as often as not, or his legs are taken first. */
      const air = (up + Math.sqrt(up * up + 2 * GRAV() * 0.7 * s.k)) / GRAV();
      const tip = (rnd(s) < 0.35 ? -1 : 1) * Math.min(10.5, 6.283 * (0.16 + 0.90 * near * near) * (0.85 + 0.3 * rnd(s)) / air), roll = (rnd(s) - 0.5) * 3;
      s.sag = false; heave(s, dx * out * vary, Math.max(0, dy) * out * 0.5 + up, dz * out * vary, dz * tip + dx * roll, (rnd(s) - 0.5) * 1.6, -dx * tip + dz * roll);
      flail(s, dx, dz, out * 0.55, 1);
      s.dy.on = false; s.gf = 0; wake(s);
      return;
    }
    if (m >= 14 && standing && !s.live) {
      s.sag = true;
      const go = 0.115 * m, tip = 0.10 * m * (0.8 + 0.4 * rnd(s));
      fold(s, 2.4 + 0.6 * rnd(s), 1.8 + 0.6 * rnd(s)); heave(s, dx * go, 0, dz * go, dz * tip, 0, -dx * tip); flail(s, dx, dz, go * 0.3, 0.7);
      s.dy.on = false; s.gf = 0; wake(s);
      return;
    }
    const base = Math.min(0.42, 0.028 * m); if (standing) s.sag = true;
    heave(s, dx * base, Math.min(0, dy) * base * 0.3, dz * base, 0, 0, 0);
    if (point) {                                             // ..and into the part it went into
      let bi = TRK, bd = 1e9;
      for (let b = 0; b < NB; b++) { const c = b * 3, d = (s.x[c] - point.x) ** 2 + (s.x[c + 1] - point.y) ** 2 + (s.x[c + 2] - point.z) ** 2 - (b === TRK ? 0.03 : 0); if (d < bd) { bd = d; bi = b; } }
      const c = bi * 3, px = point.x - s.x[c], py = point.y - s.x[c + 1], pz = point.z - s.x[c + 2];
      const pl = Math.sqrt(px * px + py * py + pz * pz) || 1, q = Math.min(1, 0.25 * s.k / pl), rx = px * q, ry = py * q, rz = pz * q;
      // N s, and never more than flicks a hand
      const J = Math.min(1.1 * m, 2.6 / Math.max(1e-6, give(s, bi, rx, ry, rz, dx, dy, dz)));
      shove(s, bi, rx, ry, rz, dx, dy, dz, J);
    }
    if (!s.live) {
      const zone = why && why.zone || (point && point.y === point.y ? zoneAt(s, point) : ""), d = s.dy;
      if (d.on) {                                            // hit again on his way down: less is left of him each time
        if (zone === "head") { d.on = false; if (d.ph < OVER) fold(s, 2.4, 2); }
        else { if (d.ph < OVER && (m > 8 || rnd(s) < 0.4)) stage(d, OVER, 1.2); d.arms *= 0.6; d.steps = 0; }
      } else if (standing && !s.noBeat && !s.flung && !(s.hitV > 0) && !(s.slump > 0) && !(s.flatT > 0) && Math.abs(s.v[1]) < 4) {   // (on his feet, and not on his way down from somewhere)
        _o.zone = zone; _o.m = m; _o.dx = dx; _o.dz = dz; _o.how = why && why.how || 0;
        _o.px = point ? point.x : NaN; _o.py = point ? point.y : NaN; _o.pz = point ? point.z : NaN;
        beginDying(s, _o);
      }
    }
    wake(s);
  }
  const _o = { zone: "", m: 6, dx: 0, dz: 0, px: 0, py: 0, pz: 0, how: 0 };
  // HE WAS MOVING: every bone keeps the run he died in.
  function carry(s, vx, vz) { if (vx || vz) heave(s, vx, 0, vz, 0, 0, 0); }
  /* THROWN AT A SPEED somebody else worked out (a shove off a roof, a wave, a
     gorilla): that speed, and the slow turn a push that is not dead centre
     gives a person: under a turn a second, over the way he is going. */
  function thrown(s, vel, point) {
    s.sag = false; const vx = vel.vx || 0, vy = vel.vy || 0, vz = vel.vz || 0, h = Math.hypot(vx, vz), dx = h > 0.01 ? vx / h : -s.fwx, dz = h > 0.01 ? vz / h : -s.fwz;
    const sp = Math.min(12, Math.hypot(h, vy)), arm = point ? cl((point.y - s.x[1]) / (0.5 * s.k), -1, 1) : (rnd(s) < 0.72 ? 0.7 : -0.6);
    const tip = Math.min(3.6, 0.30 * sp) * arm * (0.7 + 0.6 * rnd(s)), roll = (rnd(s) - 0.5) * 0.22 * sp;
    heave(s, vx, vy, vz, dz * tip + dx * roll, (rnd(s) - 0.5) * 0.14 * sp, -dx * tip + dz * roll);
    flail(s, dx, dz, 0.4 * sp);
  }

  function eye(ch) { return CBZ.rigEyePx ? CBZ.rigEyePx(ch) : 99; }
  /* SOMEBODY NEARER NEEDS HIS PLACE. He goes on exactly as he is, on the cheap
     flight if he is off the ground and into the keyed fall if he is not, eased
     out of the pose he is in (CBZ.rigEase): nobody is stopped in the air. */
  function toCheap(s) {
    const t = s.ped, g = t.group, ch = s.ch, ph = CBZ.body && CBZ.body.phys ? CBZ.body.phys(t) : t._phys;
    if (s.lies || !ph) { s.asleep = true; restFit(s); return; }
    const vx = s.v[0], vy = s.v[1], vz = s.v[2], off = s.clear || (s.life === 0 && vy > 1);      // (given a place and thrown out of it in one frame: he has not left the pose he was hit in)
    if (!off) { liveHandoff(s, vx, vz); return; }
    writePose(s);
    if (CBZ.rigEase) CBZ.rigEase(ch, g);
    turn(s.r, TRK, 0, 0, 1);
    const yaw = Math.hypot(O[0], O[2]) > 0.2 ? Math.atan2(O[0], O[2]) : Math.atan2(s.fwx, s.fwz), x = s.cx, y = s.cy - s.hk, z = s.cz;
    releaseSlot(s);
    g.rotation.set(0, yaw, 0); g.position.set(x, y, z);
    ph.air = ph.cheap = true; ph.vx = vx; ph.vy = vy; ph.vz = vz; ph.turn = ph.rollA = 0; ph.tip = vy > 0 ? 2.2 : 1.4;
    ph.settle = 0; ph.down = t.dead ? 9999 : Math.max(ph.down < 9000 ? ph.down : 0, 0.9);
    if (CBZ.rigEaseStep) CBZ.rigEaseStep(ch, g, 1e-4);       // this very frame is drawn, and it is still his old pose
  }
  function start(target, point, dir, imp, fromNet, live, anyMode, vel) {
    if (!anyMode && !allowed()) return false;
    const zone = _why && _why.zone;                          // (kick() below takes _why for its own)
    if (vel) vel = { vx: vel.vx || 0, vy: vel.vy || 0, vz: vel.vz || 0, wx: vel.wx, wz: vel.wz, loose: vel.loose || 0 };      // (often his own _phys, which bumpPhys is about to clear)
    if (!target) return false;
    if (fromNet) target.dead = true;          // the host's word is law — the rag ev beats the snapshot row
    else if (!target.dead && !live) return false;   // the living only by a car strike or a throw
    const ch = charOf(target);
    if (!ch || !ch.parts || !target.group || target.inCar || target._npcAttached) return false;      // (out of the seat first: cityUnseat)
    const cam = CBZ.camera && CBZ.camera.position;
    if (cam && !target.isPlayer && !fromNet) { // host gated by ITS camera already; guests trust the ev
      const gdx = target.pos.x - cam.x, gdz = target.pos.z - cam.z;
      if (gdx * gdx + gdz * gdz > RANGE2()) return false;   // far kills keep the cheap path
    }
    // already ours → re-kick and wake (shooting a settled corpse stirs it)
    let s = target._ragSlot != null ? slots[target._ragSlot] : null;
    if (s && s.ped === target) {
      if (target.dead) s.live = false;
      if (vel) heave(s, vel.vx || 0, vel.vy || 0, vel.vz || 0, 0, 0, 0); else kick(s, point, dir, imp);
      wake(s); target._ragActive = true;
      bumpPhys(target);
      return true;
    }
    /* OVER THE SOLVE BUDGET → freeze the oldest body that is already DOWN
       (its chest on the floor, see solve), fitted like any other rest. What
       was here froze the oldest body past half a second of life wherever it
       was: in the air, or halfway through sitting up off a car bonnet, and
       it stayed there. When nobody is down yet, the budget stretches (a
       13-point body is cheap; a corpse frozen sitting in mid-air is not) up
       to twice the ceiling, and only then does a kill keep the legacy
       fling. */
    let active = 0, oldest = null;
    const N = slots.length;
    for (let i = 0; i < N; i++) {
      const t = slots[i];
      if (t.used && !t.asleep) { active++; if (t.lies && !t.pin && t.life > 0.5 && (!oldest || t.age < oldest.age)) oldest = t; }
    }
    _crowd = active;
    if (active >= MAX_ACTIVE()) {
      if (oldest) { oldest.asleep = true; restFit(oldest); }
      else if (PHONE) {
        // nobody is down yet: the biggest on the screen keep the places
        let least = null, px = target.isPlayer ? 1e4 : eye(ch);
        for (let i = 0; i < N; i++) { const t = slots[i]; if (t.used && !t.asleep && !t.isPlayer && !t.pin && (!least || eye(t.ch) < eye(least.ch))) least = t; }
        if (!least || px <= eye(least.ch) * 1.2) return false;
        toCheap(least);
      }
      else if (active >= 2 * MAX_ACTIVE()) return false;   // everyone's still flying: this kill keeps the legacy fling
    }
    // a free slot, else retire the stalest frozen corpse back to the stock sprawl
    s = null; let stale = null;
    for (let i = 0; i < N; i++) {
      const t = slots[i];
      if (!t.used) { s = t; break; }
      if (t.asleep && (!stale || t.age < stale.age)) stale = t;
    }
    // every slot is spoken for: reach for the ceiling ONE step at a time, and
    // only now, with a real body waiting. Recycling a frozen corpse stays the
    // fallback once the ceiling is genuinely reached.
    if (!s && slots.length < POOL_N()) { grow(slots.length + 6); s = slots[N] || null; }
    // (into the keyed lie, eased out of the way he lay. Left to nobody he was tipped over on his heels: the first of the
    // dead sat up, a metre high, when the forty-first man died)
    if (!s && stale) { if (stale.ped && stale.ped.dead && !stale.wet && CBZ.bodyFall && !stale.isPlayer) liveHandoff(stale, 0, 0); else releaseSlot(stale); s = stale; }
    if (!s) return false;

    const grp = target.group;
    if (PHONE && grp) grp.traverse(function (o) { if (o.isMesh && o.castShadow) o.castShadow = false; });
    /* HIS SIZE, and the bones as they are THIS frame (standing, mid-stride,
       prone behind a rifle, already lying in his collapse): seedFromRig. */
    const sm = CBZ.charSeatMetrics ? CBZ.charSeatMetrics(ch) : null;
    s.hk = sm && sm.hipY > 0 ? sm.hipY : HIP_Y * ((grp.userData && grp.userData.humanScale) || 0.7) / 0.7;
    s.k = cl(s.hk / HIP_Y, 0.35, 1.5);
    if (ch._seatShinScaled && ch.low) { if (ch.low.ll) ch.low.ll.scale.y = 1; if (ch.low.rl) ch.low.rl.scale.y = 1; ch._seatShinScaled = 0; }
    if (!seedFromRig(s, ch, grp)) return false;
    if (ch._carry && CBZ.carry) CBZ.carry.spill(ch, vel ? { x: vel.vx, z: vel.vz } : null);
    turn(s.r, TRK, 0, 0, 1);
    { const fl = Math.hypot(O[0], O[2]); if (fl > 0.2) { s.fwx = O[0] / fl; s.fwz = O[2] / fl; } else { const ry = grp.rotation.y || 0; s.fwx = Math.sin(ry); s.fwz = Math.cos(ry); } }
    // a body already down in its collapse (systems/bodyfall.js) hands over
    // here: the rig's keyed lie is replaced by the points, so its model drop
    // goes, and it does not get a second dying beat on the floor
    const wasDown = !!(target._bf && target._bf.on);
    if (wasDown && CBZ.bodyFall) CBZ.bodyFall.clear(target);
    s.noBeat = wasDown;
    s.used = true; s.lost = 0; s.lostN = 0; s.ped = target; s.ch = ch; s.isPlayer = !!target.isPlayer && target.netKind !== "player";      // (another player's body is a body like any other: only mine goes with CBZ.player)
    s.live = !target.dead; s.flung = s.sag = false; s.strike = null; s.anyMode = !!anyMode;
    s.age = ++seq; s.still = 0; s.asleep = false; s.life = 0; s.thud = false;
    s.dy.on = false; s.gf = 0; s.twist = 0; s.slump = 0; s.again = s.whip = s.second = false; s.bkT = s.bkV = s.flatT = 0; s.byCar = false; if (!target.dead) target._bk = null; s.bk = target._bk || null; s.calm = 0; s.airT = 0; s.floorT = 0; s.liftN = 0; s.wallT = 0; s.corpseT = 0; s.inIt = 0; s.inNew = true; s.props = 0; s.quiet = false; s.nearWall = 0; s.ps.fill(1e9);
    seedDice(s, target);
    s.cx = grp.position.x; s.cy = grp.position.y; s.cz = grp.position.z;
    target._ragSlot = s.idx; target._ragActive = true;
    if (s.isPlayer) CBZ.player._ragOn = true;
    // strip pose extras once so our absolute writes sit on a clean rig
    const P = ch.parts;
    if (CBZ.charArmTo && CBZ.charArmTo.plantRelease) CBZ.charArmTo.plantRelease(ch, "both");
    if (P.la) P.la.position.z = 0;
    if (P.ra) P.ra.position.z = 0;
    // (his legs hang from his hips. Sitting, leaning or swimming they were moved to wherever those were, and stayed there)
    for (const L of [P.ll, P.rl]) if (L) { L.scale.y = 1; if (L.userData._rootX != null && ch.hipY > 0) L.position.set(L.userData._rootX, ch.hipY, 0); }
    ch._legRootsMoved = false; s.out = null; s.fit = 0;
    ch._mMy = ch._mMz = ch._mMx = ch._mMr = ch._ffY = 0; ch._ease = null;
    if (ch.fall && ch.fall.on) { ch.fall.on = false; ch.fall.phase = ""; }
    if (ch.hitReact) ch.hitReact.on = false;
    ch.punchT = 0; ch.kickT = 0;
    bumpPhys(target);
    if (vel && vel.wx != null) { heave(s, vel.vx, vel.vy, vel.vz, vel.wx, 0, vel.wz); if (vel.loose) { const h = Math.hypot(vel.vx, vel.vz) || 1; flail(s, vel.vx / h, vel.vz / h, vel.loose, 1); } }     // tipping as he was (a fall), or as it took him (a blast)
    else if (vel) thrown(s, vel, point);
    else {
      const mv = target._mv, run = target.vel;
      if (mv && (mv.vx || mv.vz)) carry(s, mv.vx || 0, mv.vz || 0);
      else if (run && (run.x || run.z)) carry(s, run.x || 0, run.z || 0);
      kick(s, point, dir, imp);
    }
    if (!fromNet && !s.live && CBZ.netRagEmit) CBZ.netRagEmit(target, point, dir, imp, zone);
    if (!fromNet && CBZ.netFell && CBZ.city && target === CBZ.city.playerActor && CBZ.player.dead) CBZ.netFell(point, dir, imp, zone, target);
    return true;
  }

  // ============================================================
  //  PIN: one place on him is somebody else's (a shoulder, a jaw, a trunk).
  //
  //  It is a joint like his own, asked in the same substep as they are: the held
  //  bone hangs from the hold by that place and turns about it, and what that
  //  does to the rest of him comes out as speeds he can have. It was a push at
  //  his points twice a frame instead, two centimetres of it at a walk, which the
  //  next substep took for six metres a second at every joint: a dead man on a
  //  medic's shoulder kicked, and about one in thirty flew apart, every bone of
  //  him over the whole town.
  //
  //  TAKEN UP, NOT SNATCHED: the hold goes where its holder goes at once, and
  //  what is between them when it takes hold is made up at `pull` metres a second.
  //  (He was on the shoulder in the next picture, folded backwards.)
  // ============================================================
  const _pinAt = { x: 0, y: 0, z: 0 };
  function heldPlace(s, pin) {                               // the middle of the held points, from the middle of their bone
    const L = s.pl, n = pin.pts.length; let x = 0, y = 0, z = 0;
    for (let k = 0; k < n; k++) { const i = pin.pts[k] * 3; x += L[i]; y += L[i + 1]; z += L[i + 2]; }
    turn(s.r, PB[pin.pts[0]], x / n, y / n, z / n);
  }
  // where the hold is now (h: this substep's time); false = its holder says nowhere
  function holdAt(s, pin, h) {
    if (!pin.at) return true;
    // (another system's callback, a jaw that moves every substep: it may not allocate, and it may not take the frame down with it)
    _pinAt.x = pin.x; _pinAt.y = pin.y; _pinAt.z = pin.z;
    try { pin.at(_pinAt); } catch (e) { return false; }
    if (!(isFinite(_pinAt.x) && isFinite(_pinAt.y) && isFinite(_pinAt.z))) return false;
    if (!pin.took) {
      heldPlace(s, pin); const c = PB[pin.pts[0]] * 3;
      pin.took = true; pin.gx = s.x[c] + O[0] - _pinAt.x; pin.gy = s.x[c + 1] + O[1] - _pinAt.y; pin.gz = s.x[c + 2] + O[2] - _pinAt.z;
    }
    const l = Math.hypot(pin.gx, pin.gy, pin.gz), k = l > 1e-4 ? Math.max(0, 1 - pin.pull * h / l) : 0;
    pin.x = _pinAt.x + (pin.gx *= k); pin.y = _pinAt.y + (pin.gy *= k); pin.z = _pinAt.z + (pin.gz *= k);
    return true;
  }
  function hang(s, pin) {
    heldPlace(s, pin);
    const b = PB[pin.pts[0]], c = b * 3, rx = O[0], ry = O[1], rz = O[2], x = s.x;
    let nx = pin.x - x[c] - rx, ny = pin.y - x[c + 1] - ry, nz = pin.z - x[c + 2] - rz;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-6) return;
    nx /= l; ny /= l; nz /= l;
    shift(s, b, rx, ry, rz, nx, ny, nz, l * pin.stiff / give(s, b, rx, ry, rz, nx, ny, nz));
  }

  // ============================================================
  //  OUT OF A CAR, at the speed it no longer has.
  //
  //  There is one way for his trunk: up out of the seat, under the header and
  //  over the foot of the screen, head first (or over the sill of a side
  //  window). It is laid down for that tenth of a second; his arms and legs
  //  hang on it and come after as they can, and the cabin lets go of each part
  //  of him as it gets outside (city/carstrike.js). Then he is anybody who was
  //  thrown.
  // ============================================================
  const _o1 = { x: 0, y: 0, z: 0 }, _oe = new THREE.Euler(), _ox = new THREE.Vector3(), _oq = new THREE.Quaternion(), _oh = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const LOOSE = 1e-5;                                         // what is laid down gives this much
  function outOf(s, car, o) {
    const CS = CBZ.carStrike, W = CS.leave(s, car, o.pane), S = s.strike.S, P = CS.poseOf(car, {}, 0), side = o.pane === "windshield" || !o.pane ? 0 : o.side, k = s.k;
    const ax = {}, C = CS.core; C.toLocal(P, s.x[0], s.x[1], s.x[2], ax);
    // his speed along the car. (It is still folding, a tenth of a second from now it stands: he is not measured against what it has left)
    const ux = o.vx * P.c - o.vz * P.s, uz = o.vx * P.s + o.vz * P.c;
    _oh.setFromAxisAngle(UP, P.h).invert(); _oq.set(s.r[0], s.r[1], s.r[2], s.r[3]).premultiply(_oh);
    turn(s.r, TRK, 0, 1, 0); _ox.set(O[0], O[1], O[2]).applyQuaternion(_oh);
    const lean = side ? Math.atan2(_ox.x * side, _ox.y) : Math.atan2(_ox.z, _ox.y), to = side ? 1.25 : W ? 1.36 : 0.8, keep = o.pane ? 0.86 : 0.95;
    const e = { car, t: 0, T: 0.1, x0: ax.x, y0: ax.y, z0: ax.z, x1: 0, y1: 0, z1: 0, vx0: ux, vz0: uz, vx1: ux * keep, vy1: 1.5, vz1: uz * keep, q: _oq.clone(), side, turn: to - lean, roll: (rnd(s) - 0.5) * 0.5, yaw: (rnd(s) - 0.5) * 0.7, im: s.im[0], ii: [s.ii[0], s.ii[1], s.ii[2]] };
    const c = Math.cos(to) * s.com0, d = Math.sin(to) * s.com0;            // the middle of him, from his hips, once he is over
    if (side) { const v = Math.max(4.5, ux * side); e.x1 = side * (S.hw + 0.12 + d); e.y1 = (W ? W.y0 : 0.95 * k) + 0.2 * k + c; e.T = cl(Math.abs(e.x1 - e.x0) / v, 0.09, 0.22); e.z1 = e.z0 + uz * e.T; e.vx1 = side * v; }
    else if (W) { e.z1 = Math.max(e.z0 + 0.35, W.z0 - 0.12 + d); e.y1 = W.y0 + 0.17 * k + c; e.T = cl((e.z1 - e.z0) / Math.max(4, uz * (1 + keep) / 2), 0.05, 0.2); const lim = S.hw - 0.42; e.x1 = cl(e.x0 + ux * e.T, -lim, lim); }
    else { e.z1 = e.z0 + 0.75 * k; e.y1 = e.y0 + 0.3 * k; e.T = cl(0.75 * k / Math.max(3, uz), 0.05, 0.25); e.x1 = e.x0 + ux * e.T; e.vy1 = 2.2; }
    // his legs, from under the wheel to nearly straight behind him
    e.legs = [5, 6, 7, 8].map((j) => {
      const P4 = JP[j] * 4, C4 = JC[j] * 4, bent = j < 7 ? -0.12 - 0.35 * rnd(s) : 0.25 + 0.6 * rnd(s);
      const from = new THREE.Quaternion(s.r[P4], s.r[P4 + 1], s.r[P4 + 2], s.r[P4 + 3]).invert().multiply(_oq.set(s.r[C4], s.r[C4 + 1], s.r[C4 + 2], s.r[C4 + 3]));
      return { from, to: new THREE.Quaternion().setFromEuler(_oe.set(bent, 0, j === 5 ? -0.1 : j === 6 ? 0.1 : 0)) };
    });
    s.im[0] = LOOSE; s.ii[0] = s.ii[1] = s.ii[2] = LOOSE; s.out = e;
    s.fit = o.fit > 0.3 && o.fit < 0.995 ? o.fit : 0;
  }
  function led(s, at) {                                       // his trunk's place now (at: how far into the frame)
    const e = s.out, P = CBZ.carStrike.poseOf(e.car, _lp0, at), T = e.T;
    const u = e.t / T, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = 1 - a, c = (u3 - 2 * u2 + u) * T, d = (u3 - u2) * T, over = 1 - (1 - u) * (1 - u);
    CBZ.carStrike.core.toWorld(P, a * e.x0 + b * e.x1 + c * e.vx0 + d * e.vx1, a * e.y0 + b * e.y1 + d * e.vy1, a * e.z0 + b * e.z1 + c * e.vz0 + d * e.vz1, _o1);
    s.x[0] = _o1.x; s.x[1] = _o1.y; s.x[2] = _o1.z;
    _oq.copy(e.q); if (e.side) _ox.set(0, 0, -e.side); else _ox.set(1, 0, 0);
    _oq.premultiply(_oh.setFromAxisAngle(_ox, e.turn * over));
    if (e.side) _ox.set(1, 0, 0); else _ox.set(0, 0, 1);
    _oq.premultiply(_oh.setFromAxisAngle(_ox, e.roll * u2)).premultiply(_oh.setFromAxisAngle(UP, P.h + e.yaw * u2));
    s.r[0] = _oq.x; s.r[1] = _oq.y; s.r[2] = _oq.z; s.r[3] = _oq.w;
    for (let n = 0; n < 4; n++) {
      const j = 5 + n, p = JP[j], c1 = JC[j], L = e.legs[n], A = s.ja, k = j * 6, x = s.x, r = s.r;
      _oh.set(r[p * 4], r[p * 4 + 1], r[p * 4 + 2], r[p * 4 + 3]).multiply(_oq.copy(L.from).slerp(L.to, u2 * (3 - 2 * u)));
      r[c1 * 4] = _oh.x; r[c1 * 4 + 1] = _oh.y; r[c1 * 4 + 2] = _oh.z; r[c1 * 4 + 3] = _oh.w;
      turn(r, p, A[k], A[k + 1], A[k + 2]); const jx = x[p * 3] + O[0], jy = x[p * 3 + 1] + O[1], jz = x[p * 3 + 2] + O[2];
      turn(r, c1, A[k + 3], A[k + 4], A[k + 5]); x[c1 * 3] = jx - O[0]; x[c1 * 3 + 1] = jy - O[1]; x[c1 * 3 + 2] = jz - O[2];
    }
  }
  const _lp0 = {};
  function loose(s) {
    const e = s.out, P = _lp0; s.out = null; s.im[0] = e.im; s.ii[0] = e.ii[0]; s.ii[1] = e.ii[1]; s.ii[2] = e.ii[2];
    for (let b = 0; b < NB; b++) if (b < 1 || b > 5) { const c = b * 3; s.v[c] = e.vx1 * P.c + e.vz1 * P.s; s.v[c + 1] = e.vy1; s.v[c + 2] = e.vz1 * P.c - e.vx1 * P.s; s.w[c] *= 0.2; s.w[c + 1] *= 0.2; s.w[c + 2] *= 0.2; }
  }

  // ONE water query per body per frame — never per point, never per substep.
  // Taken 3m BELOW the pelvis on purpose: a probe at the pelvis reads "dry"
  // the moment a floating body's hips clear the surface, the body sinks, the
  // probe reads "wet" again, and the corpse oscillates at the waterline. From
  // under the surface the query always finds the column, and every per-point
  // test is a comparison against the ONE surface height it returns (exact to
  // well under a centimetre across a 2m body).
  //
  // CBZ.waterSubmergence (systems/gore.js) is the single shared water query —
  // guarded, coerced, and 0 rather than NaN when the water system is absent or
  // mid-rebuild, so a bad read degrades to the dry land path instead of
  // poisoning p[] with NaN and taking out computeBoundingSphere downstream.
  function waterProbe(s) {
    s.seaDy = 0;
    s.sea = false;
    if (!buoyOn() || !CBZ.waterSubmergence) { s.wet = false; return; }
    const py = s.cy - 3;
    const d = CBZ.waterSubmergence(s.cx, py, s.cz);
    if (!(d > 0)) { s.wet = false; return; }
    const ny = py + d;
    s.sea = true;                                            // there is water below him..
    const was = s.wet; s.wet = ny > s.cy - (was ? 0.8 : 0.3);           // ..and this is him in it (on a pier, a boat, still in the air over it, he is not)
    if (was) { const dy = ny - s.seaY; if (dy > -1 && dy < 1) s.seaDy = dy; }
    s.seaY = ny;
  }
  // a FROZEN body still has to ride the swell. Its pose is locked, but the sea
  // it settled on keeps rolling, and a corpse pinned at a fixed Y while the
  // surface moves under it is the same tell world/water_buoyancy.js fixed for
  // boat hulls. Only a body actually at the waterline moves; one resting on
  // the seabed stays exactly where it fell.
  function bobAsleep(s) {
    const dy = s.seaDy;
    if (!dy || Math.abs(s.cy - s.seaY) > FLOAT_BAND) return;
    moveAll(s, 0, dy, 0);
  }

  /* THE BODY AS IT FROZE, fitted to the world once. He came to rest on two
     dozen measured places; the drawn body has a few thousand vertices. When he
     sleeps we ask them once: whatever is still under the ground lifts him by
     that much (a centimetre or two), over a fifth of a second and not in one
     frame. (The walls have had their say all along, point by point.) */
  const _fp = { x: 0, y: 0, z: 0 };
  /* HOW FAR UNDER ITS OWN GROUND. lowestUnder answers "what is the lowest
     vertex", and restFit compared that with the ground under the body's
     CENTRE. On a street that is the same question. On a slope it is not: a
     body lying down a dune has its downhill end well below the ground under
     its middle while resting exactly on the sand, and the fit hoisted the
     whole man up to 35 cm to "clear" it (measured on NPC War's dunes: a
     third of the dead more than 12 cm off the ground, hanging over their
     own shadows; tools/npcwar-ground-contact.mjs). This asks every vertex
     about the ground under THAT vertex and returns the deepest it is in
     (<= 0: nothing is under). Once per body, at the moment it sleeps. */
  function deepestUnder(root, yRef, flat) {                  // flat: the height of the ground if it is one height under all of him
    let deep = -Infinity;
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      for (let q = o; q && q !== root; q = q.parent) if (q.visible === false) return;
      const pos = o.geometry.attributes.position, e = o.matrixWorld.elements;
      // a dense mesh is asked every few vertices, and the ground only about one
      // that could be the deepest: it is a height query each
      const stride = pos.count > 240 ? Math.ceil(pos.count / 240) : 1;
      for (let i = 0; i < pos.count; i += stride) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), wy = e[1] * x + e[5] * y + e[9] * z + e[13];
        const d = (flat === flat ? flat : groundUnder(e[0] * x + e[4] * y + e[8] * z + e[12], e[2] * x + e[6] * y + e[10] * z + e[14], yRef)) - wy;
        if (d > deep) deep = d;
      }
    });
    return deep;
  }
  // the ground as his last look at it found it: one height, or NaN
  function flatUnder(s) {
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < s.nc; i++) { const g = s.gy[i]; if (g < -1e8) continue; if (g < lo) lo = g; if (g > hi) hi = g; }
    return hi - lo < 0.004 ? hi : NaN;
  }
  function moveAll(s, dx, dy, dz) {
    for (let c = 0; c < 30; c += 3) { s.x[c] += dx; s.x[c + 1] += dy; s.x[c + 2] += dz; }
    for (let i = 0; i < 39; i += 3) { s.p[i] += dx; s.q[i] += dx; s.p[i + 1] += dy; s.q[i + 1] += dy; s.p[i + 2] += dz; s.q[i + 2] += dz; }
    s.cx += dx; s.cy += dy; s.cz += dz;
  }
  function restFit(s) {
    const ch = s.ch, g = s.ped && s.ped.group;
    if (!ch || !g) return;
    writePose(s, 1/60);
    rigWorld(g);
    angles(ch);
    _sea = s.sea; const low = deepestUnder(g, s.cy + 0.5, flatUnder(s)); _sea = false;
    s.lift = Number.isFinite(low) && low > 0.004 ? Math.min(0.12, low - 0.002) : 0;
    s.liftN = s.lift ? 12 : 0; s.lift /= 12;
  }

  /* ---- 3D CORPSE-VS-CORPSE COLLISION (ragdoll vs ragdoll & ragdoll vs bodyfall) ----
     Every one of this ragdoll's 13 mass points collides in full 3D against:
       1. Every other used ragdoll slot's 14 body capsule segments (head, torso
          quad, arms, legs) — draping cleanly over settled corpses or sharing
          momentum with other falling corpses;
       2. Every nearby bodyfall / lying corpse's 13 mesh-fitted bodyParts capsules
          (CBZ.bodyParts.sphereVsCorpses) — so thrown corpses pile ON TOP OF or
          slide cleanly OFF lying corpses instead of interpenetrating! */
  const _crHit = { depth: 0, nx: 0, ny: 1, nz: 0, sx: 0, sy: 0, sz: 0, part: -1, actor: null };
  /* ONE POINT ON ANOTHER BODY. It is stopped as far as it came in this half frame; what was in there already goes out
     at a walk, down to the three centimetres that flesh gives. Cloth holds cloth: he does not slide off him,
     up to a slope of some forty degrees. A part that was in him when this one died (he stood over him) stays as it is
     until it is out. -> did it touch */
  function onBody(s, p, q, i, dep, nx, ny, nz, w, hh) {
    const bit = 1 << i;
    if (s.inNew && dep > 0.012) s.inIt |= bit;
    if (s.inIt & bit) { s.inOut &= ~bit; return false; }
    const x = i * 3, y = x + 1, z = x + 2, vx = p[x] - q[x], vy = p[y] - q[y], vz = p[z] - q[z], vn = vx * nx + vy * ny + vz * nz;
    const push = Math.min(0.05, dep, (vn < 0 ? -vn : 0) + Math.min(0.8 * hh, 0.25 * Math.max(0, dep - 0.03))) * w;
    let tx = vx - nx * vn, ty = vy - ny * vn, tz = vz - nz * vn;
    const lt = Math.sqrt(tx * tx + ty * ty + tz * tz), f = lt > 1e-7 ? Math.min(1, 0.9 * push / lt) : 0;
    p[x] += nx * push - tx * f; p[y] += ny * push - ty * f; p[z] += nz * push - tz * f;
    const up = vn > 0 ? vn : 0, k = 0.55 * (1 - f);         // (being moved clear is not a speed)
    q[x] = p[x] - tx * k - nx * up * 0.55; q[y] = p[y] - ty * k - ny * up * 0.55; q[z] = p[z] - tz * k - nz * up * 0.55;
    return true;
  }
  function corpsePass(s, p, q, sk, hh) {
    let hit = false, supported = false; s.inOut = 0x1fff;
    const scx = (p[9] + p[12]) * 0.5, scy = (p[10] + p[13]) * 0.5, scz = (p[11] + p[14]) * 0.5;
    const sink = s.live ? 1 : 1 - cl((s.life - 0.35) / 0.45, 0, 1) * cl((s.cy - s.supportY - 0.2 * sk) / (0.1 * sk), 0, 1);      // (high on a heap he goes down in between them)
    // 1) Against all other live/frozen ragdoll slots
    for (let j = 0; j < slots.length; j++) {
      const t = slots[j];
      if (!t.used || t === s || !t.ped) continue;
      const dx0 = scx - t.cx, dy0 = scy - t.cy, dz0 = scz - t.cz;
      if (dx0 * dx0 + dy0 * dy0 + dz0 * dz0 > 2.6 * 2.6) continue;
      // (a heap does not stack like bricks: whoever lies on others gives way, and the next one comes to lie among them)
      const tp = t.p, tk = t.k || 1, tsk = t.asleep ? tk * cl(1 - (t.cy - t.supportY - 0.14 * tk) / (0.17 * tk), 0, 1) * sink : tk;
      if (tsk <= 0) { if (t.asleep && dx0 * dx0 + dz0 * dz0 < 0.6 * sk * sk) s.corpseT = Math.max(s.corpseT, 0.6); continue; }
      // two bodies still falling each give half; one that has settled lies there
      const wS = !t.asleep && !t.pin ? 0.55 : 1;
      for (let i = 0; i < 13; i++) {
        const ix = i * 3, iy = ix + 1, iz = ix + 2;
        const px = p[ix], py = p[iy], pz = p[iz];
        const rA = CAP_RAD[i] * sk;
        let bestDep = 0, bnx = 0, bny = 1, bnz = 0, bA = 0, bB = 0, bT = 0;
        for (let c = 0; c < BODY_CAPS.length; c++) {
          const ia = BODY_CAPS[c][0], ib = BODY_CAPS[c][1];
          const ax = tp[ia * 3], ay = tp[ia * 3 + 1], az = tp[ia * 3 + 2];
          const ex = tp[ib * 3] - ax, ey = tp[ib * 3 + 1] - ay, ez = tp[ib * 3 + 2] - az;
          const l2 = ex * ex + ey * ey + ez * ez;
          let u = l2 > 1e-8 ? ((px - ax) * ex + (py - ay) * ey + (pz - az) * ez) / l2 : 0;
          if (u < 0) u = 0; else if (u > 1) u = 1;
          const cx = ax + ex * u, cy = ay + ey * u, cz = az + ez * u;
          const dx = px - cx, dy = py - cy, dz = pz - cz;
          const rB = (CAP_RAD[ia] + (CAP_RAD[ib] - CAP_RAD[ia]) * u) * tsk;
          const rr = rA + rB;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2), dep = rr - d;
          if (dep <= bestDep) continue;
          bestDep = dep; bA = ia * 3; bB = ib * 3; bT = u;
          if (d > 1e-4) { bnx = dx / d; bny = dy / d; bnz = dz / d; }
          else { bnx = 0; bny = 1; bnz = 0; }
        }
        if (bestDep <= 0.002) continue;
        if (!onBody(s, p, q, i, bestDep, bnx, bny, bnz, wS, hh)) continue;
        hit = true;
        if (i <= 4 && bny > 0.45) supported = true;
      }
    }
    // 2) Against nearby non-ragdoll (bodyfall / lying) corpses via CBZ.bodyParts
    const BP = CBZ.bodyParts;
    if (BP && BP.sphereVsCorpses) {
      for (let i = 0; i < 13; i++) {
        const ix = i * 3, iy = ix + 1, iz = ix + 2;
        const rA = CAP_RAD[i] * sk;
        if (!BP.sphereVsCorpses(p[ix], p[iy], p[iz], rA, s.ped, _crHit)) continue;
        // Skip ragdolls already resolved above
        if (_crHit.actor && _crHit.actor._ragSlot != null) continue;
        if (_crHit.depth <= 0.002) continue;
        if (!onBody(s, p, q, i, _crHit.depth, _crHit.nx, _crHit.ny, _crHit.nz, 1, hh)) continue;
        hit = true;
        if (i <= 4 && _crHit.ny > 0.45) supported = true;
      }
    }
    s.inIt &= ~s.inOut; s.inNew = false; if (hit) s.touchT = 0.1;
    if (supported) s.corpseT = 1.2;
    return hit;
  }

  /* A LIVING MAN WHO WAS THROWN comes to rest and is handed back: the slot is
     freed, his rig goes into the collapse's last beat (bodyfall.js) the way he
     actually landed, on his back or his face with his head where his head is,
     and the knockdown / KO clock already running gets him up. The two poses are
     not the same pose, so his joints ease from where they lay to where the
     keyed lie has them (CBZ.rigEase, systems/bodyfall.js). */
  const _ho = { dirX: 0, dirZ: 0, vx: 0, vz: 0, force: 0, landed: true, dead: false, hold: true, ko: true };
  const _hoMv = { posture: "down", baseY: 0, cars: false, out: { hit: false, nx: 0, nz: 0, c: null, pushed: false, landed: false, y: 0, floor: 0 } };
  function intoWater(s) {
    const g = s.ped.group, me = s.isPlayer, t = s.ped;
    writePose(s);
    if (CBZ.rigEase) CBZ.rigEase(s.ch, g);
    turn(s.r, TRK, 0, 0, 1);
    const yaw = Math.hypot(O[0], O[2]) > 0.2 ? Math.atan2(O[0], O[2]) : Math.atan2(s.fwx, s.fwz), x = s.cx, y = s.cy - s.hk, z = s.cz;
    releaseSlot(s);
    g.rotation.set(0, yaw, 0); g.position.set(x, y, z);
    const P = me ? CBZ.player : null;
    if (P) { P.pos.copy(g.position); P.vy = 0; }
    const ph = me ? P._phys : t._phys;
    if (ph) { ph.down = 0; ph.air = false; ph.vx = ph.vy = ph.vz = 0; ph.kx = ph.kz = 0; ph.settle = 0; }
    if (CBZ.sfx) { const cm = CBZ.camera && CBZ.camera.position; if (cm && (x - cm.x) ** 2 + (z - cm.z) ** 2 < 256) CBZ.sfx("splash"); }
  }
  function liveHandoff(s, vx, vz) {                          // (vx, vz: a dead man, still moving, giving up his place)
    const t = s.ped, g = t && t.group, ch = s.ch, me = s.isPlayer, passed = vx != null;
    if (!t || !g || (t.dead && !passed)) { s.live = false; return; }
    writePose(s);
    if (CBZ.rigEase) CBZ.rigEase(ch, g, true);
    turn(s.r, TRK, 0, 1, 0);
    let hx = O[0], hz = O[2];
    const hl = Math.hypot(hx, hz);
    if (hl > 0.15) { hx /= hl; hz /= hl; } else { hx = s.fwx; hz = s.fwz; }
    turn(s.r, TRK, 0, 0, 1);
    const onBack = O[1] > 0, mhx = s.cx, mhy = s.cy, mhz = s.cz;    // chest up = he is on his back
    releaseSlot(s);
    if (g.rotation.order !== "YXZ") g.rotation.order = "YXZ";
    g.rotation.set(0, onBack ? Math.atan2(-hx, -hz) : Math.atan2(hx, hz), 0);
    // his root to his hips, which are on his side of every wall. (While the solver had him it stood where his soles
    // would be, a leg's length past his hips: with his feet to a partition that is the next room, the mover took
    // him from there to here and stopped him at the wall's far face, and he got up on the other side of it.)
    g.position.x = mhx; g.position.z = mhz;
    if (CBZ.bodyMove) { _hoMv.baseY = mhy - 0.3; CBZ.bodyMove(g.position, 0, 0, 0, _hoMv); }
    g.position.y = groundUnder(g.position.x, g.position.z, mhy + 0.3);
    if (ch.body) ch.body.rotation.set(0, 0, 0);
    if (CBZ.gait) CBZ.gait.reset(ch);
    if (ch._gv) ch._gv.w = 0;                                // (the walk he was thrown out of has no hold on his feet: it turned them half round to where they had stood)
    const P = me ? CBZ.player : null;
    if (P) { P.pos.copy(g.position); P.vy = 0; }
    const ph = me ? P._phys : (CBZ.body && CBZ.body.phys ? CBZ.body.phys(t) : t._phys);
    if (ph) { ph.down = t.dead ? 9999 : Math.max(me ? 0.5 : 0.6, t.ko || 0); ph.air = false; ph.vx = ph.vy = ph.vz = 0; ph.kx = ph.kz = 0; ph.settle = 1; ph._downEl = 0; }
    if (!CBZ.bodyFall) return;
    _ho.dirX = hx; _ho.dirZ = hz; _ho.dead = !!t.dead; _ho.ko = _ho.dead || !CBZ.vitals || CBZ.vitals.state(t) === "ko" || (!me && t.ko > 4); _ho.vx = passed ? vx : hx * 0.01; _ho.vz = passed ? vz : hz * 0.01;
    // and his new owner poses him NOW: this frame is drawn, and his joints are
    // still the ones that went with the root he no longer has
    try {
      if (me) { CBZ.bodyFall.floorOnly(ch, { dirX: hx, dirZ: hz, landed: true, ko: false }); P._ragOn = false; if (CBZ.animChar) CBZ.animChar(ch, 0, 1e-4); }
      else if (CBZ.bodyFall.start(t, _ho)) CBZ.bodyFall.tick(t, 1e-4);
    } catch (e) { /* he is just down */ }
  }

  // the EXISTING rig, posed from the bones (assigned outright: a rig we own shows nothing else)
  // Use the same local floor plane and nearby furniture as the rigid solver.
  // A panel hanging below a desktop slides around its edge. Projecting the
  // whole garment to the top would stretch the cloth across empty space.
  function clothContact(s, p) {
    const n=s.gn;
    const ground=s.g0-(n[0]*(p.x-s.x[0])+n[2]*(p.z-s.x[2]))/n[1];
    if (!s.wet && p.y<ground+.004) {
      const y=s.rough && ground-p.y>.10 ? groundUnder(p.x,p.z,p.y+.15) : ground;
      p.y=Math.max(p.y,y+.004);
    }
    const W=s.W;
    for(let j=0;j<s.nTops;j++) {
      const k=s.tops[j], top=W[k+7]+.005;
      if(p.y>=top || p.y<W[k+6]) continue;
      const co=W[k+2], si=W[k+3], dx=p.x-W[k], dz=p.z-W[k+1];
      const x=dx*co-dz*si, z=dx*si+dz*co;
      const ex=W[k+4]+.005-Math.abs(x), ez=W[k+5]+.005-Math.abs(z);
      if(ex<=0 || ez<=0) continue;
      if(top-p.y<=Math.min(ex,ez)+.018) p.y=top;
      else if(ex<ez) { const d=x<0?-ex:ex; p.x+=co*d; p.z-=si*d; }
      else { const d=z<0?-ez:ez; p.x+=si*d; p.z+=co*d; }
    }
  }
  function writePose(s, clothDt) {
    const ch = s.ch, grp = s.ped.group;
    if (!ch || !grp) return;
    const r = s.r, x = s.x;
    turn(r, TRK, 0, -s.com0, 0);
    const mhx = x[0] + O[0], mhy = x[1] + O[1], mhz = x[2] + O[2];       // the hips
    const own = s.fit || 1; turn(r, TRK, 0, s.hk * own, 0);
    if (s.fit) { if (s.fit >= 1) s.fit = 0; grp.scale.setScalar(own); }
    grp.quaternion.set(r[0], r[1], r[2], r[3]);     // syncs .rotation — grapple/busy read it fine
    grp.position.set(mhx - O[0], mhy - O[1], mhz - O[2]);
    s.cx = mhx; s.cy = mhy; s.cz = mhz;
    if (ch.model) { ch.model.position.set(0, 0, 0); ch.model.rotation.set(0, 0, 0); }
    if (ch.body) { ch.body.rotation.set(0, 0, 0); ch.body.position.y = 0; }
    // the torso sits on the hips at rest: re-solve the hip socket for the
    // zeroed torso, or whatever lean translation it last carried stays in
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    const P = ch.parts, L = ch.low;
    P.la._solved = P.ra._solved = ch.neck._solved = true;
    L.la._broken = !!s.bk && (s.bk.m & 8) > 0; L.ra._broken = !!s.bk && (s.bk.m & 16) > 0;
    poseNode(r, ch.neck, HED, TRK);
    poseNode(r, P.la, 2, TRK); poseNode(r, P.ra, 3, TRK); poseNode(r, P.ll, 6, TRK); poseNode(r, P.rl, 7, TRK);
    poseNode(r, L.la, 4, 2); poseNode(r, L.ra, 5, 3); poseNode(r, L.ll, 8, 6); poseNode(r, L.rl, 9, 7);
    for (let n = 0; n < 2; n++) { const f = (n ? P.rl : P.ll).userData.foot; if (f) f.rotation.set(s.ft[n], 0, f.rotation.z * 0.85); }
    if (clothDt && !s.asleep) layHands(s, clothDt);
    if (clothDt && CBZ.drapeClothing && (ch._skirtMesh?.visible || ch._wornKit?.visible) && eye(ch) >= 6.5)
      CBZ.drapeClothing(ch, s, clothDt, clothContact);
  }
  /* A DEAD HAND LIES FLAT. The solver's arm ends at the wrist, and the hand beyond it stayed as it hangs from a standing
     man: on its edge, three centimetres in the floor. Coming down it rolls onto its palm or its back, whichever is
     nearer, and the wrist gives until the fingers touch: curled under it, or open to the sky. */
  const _hq = new THREE.Quaternion(), _hv = new THREE.Vector3(), _hy = new THREE.Vector3(), REACH = new WeakMap();
  function handOf(s, n, ch) { ch = ch || s.ch; const p = ch && ch.parts && (n ? ch.parts.ra : ch.parts.la), c = p && p.userData.cap; return c && c.userData.fit ? c : null; }
  // how far its fingers point up (+) or down when the lowest of this hand is `h` below its wrist (palm down: sg 1; up: -1)
  function handTilt(geo, sg, h) {
    let T = REACH.get(geo);
    if (!T) {
      T = new Float32Array(20).fill(9); const P = geo.attributes.position;
      for (let j = 0; j < 10; j++) { const c = Math.cos((j - 4) * 0.175), d = Math.sin((j - 4) * 0.175); for (let i = 0; i < P.count; i++) { const y = P.getY(i) * c, f = -P.getZ(i) * d; if (f + y < T[j]) T[j] = f + y; if (f - y < T[10 + j]) T[10 + j] = f - y; } }
      REACH.set(geo, T);
    }
    const o = sg > 0 ? 0 : 10;
    for (let j = 1; j < 8; j++) if (T[o + j] >= -h) return (j - 4 - cl((T[o + j] + h) / Math.max(1e-4, T[o + j] - T[o + j - 1]), 0, 1)) * 0.175;
    return 0.6;
  }
  // how far a point is off the floor under contact i: square to a slope, not straight up from it
  function offFloor(s, i, x, y, z) { const n = s.gn; return (x - s.gx[i]) * n[0] + (y - s.gy[i]) * n[1] + (z - s.gz[i]) * n[2]; }
  function layHands(s, dt) {
    for (let n = 0; n < 2; n++) {
      const cap = handOf(s, n), i = s.hc[n]; if (!cap || cap.userData._planted || s.lost >> (4 + n) & 1) continue;
      const m = (7 + n) * 3, high = s.gy[i] > -1e8 ? offFloor(s, i, s.p[m], s.p[m + 1], s.p[m + 2]) - s.cr[i] : 9, want = 1 - cl((high - 0.02) / 0.09, 0, 1), w0 = s.hw[n];
      const w = s.hw[n] = w0 + cl(want - w0, -9 * dt, 9 * dt); if (!w) { if (w0) handBack(s, n); continue; }
      if (!w0) { s.hs[n] = 0; s.hr[n].copy(cap.quaternion); }
      // the ground's way up in the forearm's frame, and the back of the hand as it hangs
      const q = (4 + n) * 4, r = s.r; _hq.set(-r[q], -r[q + 1], -r[q + 2], r[q + 3]); _hv.set(s.gn[0], s.gn[1], s.gn[2]).applyQuaternion(_hq); _hy.set(0, 1, 0).applyQuaternion(s.hr[n]);
      const across = Math.hypot(_hv.x, _hv.z); if (across < 0.25) continue;                 // (the forearm stands on end)
      if (!s.hs[n]) s.hs[n] = _hy.x * _hv.x + _hy.z * _hv.z < 0 ? -1 : 1;
      let roll = Math.atan2(_hv.x * s.hs[n], _hv.z * s.hs[n]) - Math.atan2(_hy.x, _hy.z); roll -= 2 * Math.PI * Math.round(roll / (2 * Math.PI));
      _hq.setFromAxisAngle(_hy.set(0, 1, 0), cl(roll, -1.9, 1.9) * w); cap.quaternion.copy(s.hr[n]).premultiply(_hq);
      // the fingers go down the forearm: up or down by so much, about the hand's own width
      turn(r, 4 + n, s.hp[n * 4], s.hp[n * 4 + 1], s.hp[n * 4 + 2]);
      const c = (4 + n) * 3, off = offFloor(s, i, s.x[c] + O[0], s.x[c + 1] + O[1], s.x[c + 2] + O[2]), lean = handTilt(cap.geometry, s.hs[n], off / (s.hp[n * 4 + 3] || 1));
      const tip = cl(Math.asin(cl(-_hv.y, -1, 1)) - lean, -1.1, 1.1) * w * s.hs[n]; _hq.setFromAxisAngle(_hy.set(1, 0, 0), -tip); cap.quaternion.multiply(_hq);
      if (CBZ.charWristTwist) CBZ.charWristTwist(s.ch, n ? "r" : "l");
    }
  }
  function handBack(s, n) {
    s.hw[n] = 0; const cap = handOf(s, n); if (!cap || cap.userData._planted) return;
    cap.quaternion.copy(s.hr[n]); const f = (n ? s.ch.parts.ra : s.ch.parts.la).userData.lower; if (f) f.rotation.y = 0;
  }
  // the same turns as angles, for whoever has him next
  function angles(ch) {
    const P = ch && ch.parts, L = ch && ch.low;
    if (!P || !L || !ch.neck) return;
    for (const n of [ch.neck, P.la, P.ra, P.ll, P.rl, L.la, L.ra, L.ll, L.rl]) if (n) n.rotation.setFromQuaternion(n.quaternion, n.rotation.order, false);
  }
  function poseNode(r, node, b, pb) {
    if (!node) return;
    const i = b * 4, j = pb * 4;
    // straight into the fields: setting them the usual way also works out three
    // angles nobody reads while he is falling (angles(), below, does it once)
    const ax = -r[j], ay = -r[j + 1], az = -r[j + 2], aw = r[j + 3], bx = r[i], by = r[i + 1], bz = r[i + 2], bw = r[i + 3], q = node.quaternion;
    q._x = ax * bw + aw * bx + ay * bz - az * by; q._y = ay * bw + aw * by + az * bx - ax * bz;
    q._z = az * bw + aw * bz + ax * by - ay * bx; q._w = aw * bw - ax * bx - ay * by - az * bz;
  }

  /* ---- THE STEP, public because the frame this advances by is not always
     the frame the browser drew. games/battle.html runs a sim clock the viewer
     controls (pause, quarter speed, up to eight times) and the corpses on that
     field belong to that clock — a paused battle with bodies still folding is
     a page arguing with itself. A page that owns a clock sets
     CBZ.ragdollDriven = true and calls this with its own dt; the city keeps
     the updater below and never knows this exists. */
  let _ragCursor = 0;
  CBZ.ragdollStep = function (dt) {
    const live = allowed();
    const nSlots = slots.length;
    if (!nSlots) return;
    const t0 = performance.now();
    const budget = PHONE ? 4 : 3; let late = -1, stepped = 0;
    for (let k = 0; k < nSlots; k++) {
      const i = (_ragCursor + k) % nSlots;
      const s = slots[i];
      if (!s.used) continue;
      // out of time this frame: he is owed it, and has it next frame, first
      if (stepped > 0 && !s.asleep && (performance.now() - t0) >= budget) { s.owed = Math.min(0.05, s.owed + dt); if (late < 0) late = i; continue; }
      if (!live && !s.anyMode) { releaseSlot(s); continue; }
      const t = s.ped;
      if (!t) { releaseSlot(s); continue; }
      if (s.isPlayer) {
        if (!CBZ.player || (!CBZ.player.dead && !s.live)) { releaseSlot(s); continue; }  // respawned
      } else if ((!t.dead && !s.live) || t.culled || (t.group && !t.group.parent)) {
        releaseSlot(s); continue;                   // culled/picked-up → timeline owns it
      }
      if (s.live && t.dead) s.live = false;         // the strike killed him after all: a corpse now
      // the pin's clock runs on frame time, not substep time, and a held body
      // is never allowed to be asleep (the thing holding it is still moving).
      if (s.pin) {
        s.pin.t -= dt;
        if (s.pin.t <= 0) s.pin = null;
        else { s.asleep = false; s.still = 0; }
      }
      waterProbe(s);
      if (s.fit) s.fit = Math.min(1, s.fit + dt * 0.9);
      const clothDt = !s.asleep || s.liftN > 0 || s.wet ? Math.min(0.05, dt + s.owed) : 0;
      if (!s.asleep) {
        const airborne = !s.onT;
        solve(s, dt + s.owed); s.owed = 0; stepped++;
        if (s.used && CBZ.playLog?.enabled()) {
          const w = s.w;
          CBZ.playLog.body(airborne && s.onT, Math.sqrt((w[3]-w[0])**2 + (w[4]-w[1])**2 + (w[5]-w[2])**2));
        }
      }
      else {
        if (s.wet) bobAsleep(s);
        if (s.liftN > 0) { s.liftN--; moveAll(s, 0, s.lift, 0); }
        t._ragActive = s.liftN > 0 || s.wet;           // (pedinstance.js: nothing about him changes now)
      }
      if (!s.used) continue;                         // a living man handed back to his rig (liveHandoff)
      writePose(s, clothDt);
      // the death cam orbits player.pos — follow the pelvis down the stairs
      if (s.isPlayer && CBZ.player && CBZ.player.pos) CBZ.player.pos.set(s.cx, s.live ? Math.max(s.g0, s.cy - s.hk) : s.cy, s.cz);
    }
    if (late >= 0) _ragCursor = late;
  };

  /* EVERYBODY IS MEASURED BEFORE HE NEEDS IT, one a frame, while he is walking
     about: his size does not change, and a blast asked for thirty people's in
     the one frame that had no time for it. A phone in a full street never has
     the time, and the first man shot there was measured as he was hit (6 ms of
     that frame): with a gun out, every fourth frame the nearest to you who is
     not measured yet, however full it is. */
  let _mi = 0, _ml = 0, _mw = 0;
  const ofWhom = (k) => (k === 0 ? CBZ.bots : k === 1 ? CBZ.cityPeds : CBZ.cityCops);
  const unmeasured = function (a) {
    const ch = a && a.char;
    if (!ch || a.dead || !ch.body || !ch.parts || !ch.low || !ch.neck || !ch.parts.ll || !a.group || !a.group.parent || a.group.visible === false) return false;
    return !(ch._ragDim && ch._ragDim.key === bodyKey(ch));
  };
  function measureAhead() {
    if ((CBZ.frameWorkMs || 0) > 12) {
      const P = CBZ.player && CBZ.player.pos;
      if (!P || !(CBZ.playerArmed && CBZ.playerArmed()) || ++_mw & 3) return;
      let who = null, near = 45 * 45;
      for (let k = 0; k < 3; k++) {
        const L = ofWhom(k);
        for (let i = 0; L && i < L.length; i++) {
          const p = L[i] && L[i].pos, d = p ? (p.x - P.x) * (p.x - P.x) + (p.z - P.z) * (p.z - P.z) : 1e9;
          if (d < near && unmeasured(L[i])) { near = d; who = L[i]; }
        }
      }
      if (who) measure(who.char);
      return;
    }
    for (let tries = 0; tries < 6; tries++) {
      const L = ofWhom(_ml);
      if (!L || _mi >= L.length) { _mi = 0; _ml = (_ml + 1) % 3; continue; }
      const a = L[_mi++];
      if (!unmeasured(a)) continue;
      a.group.updateMatrixWorld(true);
      measure(a.char);
      return;
    }
  }
  CBZ.onUpdate(25, function (dt) {
    measureAhead();
    if (CBZ.ragdollDriven) return;      // the page owns the clock (see above)
    CBZ.ragdollStep(dt);
  });

  /* THE CAR'S LAST WORD (city/carstrike.js): every car has moved by now
     (the driven car at 11, traffic at 37, resolveCars at 37.6), so the
     bodies still touching one are fitted to where it actually ended the
     frame and redrawn. Only struck bodies; nothing else pays. */
  /* A SHOT MAN IS SOLID TO A CAR TOO. Whoever was thrown lies here, and a car that comes to him meets him (lyingInPath);
     whoever was shot lies in his own fall (systems/bodyfall.js), and every car in the city drove through him as if he
     were painted on the road. One that is about to be reached is taken over as he lies, and is under the car like any
     other. No place for him: he is shoved along where he lies. */
  const _under = [], LIE_AT = [0, 0.5, 0.95, -0.35, -0.6];
  function wakeUnder(CS, dt) {
    const BP = CBZ.bodyParts, M = CS.movingCars ? CS.movingCars() : null;
    if (!M || !M.length || !BP || !BP.corpsesNear) return;
    for (let m = 0; m < M.length; m++) {
      const car = M[m], D = CS.dims(car), half = (D.length || 4.4) * 0.5, hw = (D.width || 2) * 0.5 + 0.2, v = car.v || 0, lead = Math.abs(v) * dt * 1.5 + 0.15;
      const h = car.heading != null ? car.heading : car.group ? car.group.rotation.y : 0, sn = Math.sin(h), cs = Math.cos(h), go = v < 0 ? -1 : 1, cy = car.group ? car.group.position.y : car.pos.y || 0;
      BP.corpsesNear(car.pos.x, car.pos.z, half + 1.6 + lead, null, _under);
      for (let i = 0; i < _under.length; i++) {
        const a = _under[i], R = a._bf, p = a.group && a.group.position;
        if (!p || !a.dead || a._ragSlot != null || !R || !R.on || Math.abs(p.y - cy) > 1.2 || (a._phys && a._phys.heldBy)) continue;
        let on = false;
        for (let k = 0; k < LIE_AT.length && !on; k++) {
          const dx = p.x + R.hx * LIE_AT[k] - car.pos.x, dz = p.z + R.hz * LIE_AT[k] - car.pos.z, lz = (dx * sn + dz * cs) * go;
          on = Math.abs(dx * cs - dz * sn) < hw && lz < half + lead && lz > -half;
        }
        if (!on) continue;
        if (start(a, null, null, 1, false, false, true, { vx: 0, vy: 0, vz: 0, wx: 0, wz: 0 })) continue;
        if (CBZ.bodyFall && !((a._shoveT || 0) > (CBZ.now || 0))) { a._shoveT = (CBZ.now || 0) + 400; CBZ.bodyFall.poke(a, sn * go, cs * go, Math.min(10, 2 + Math.abs(v))); }
      }
    }
  }
  CBZ.ragdollCarPost = function (dt) {
    const CS = CBZ.carStrike;
    if (!CS) return;
    wakeUnder(CS, dt);
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (!s.used) continue;
      if (!s.strike && !CS.lyingInPath(s, RAD)) continue;   // a body lying where a car is going is still solid
      const hh = Math.max(1e-3, Math.min(dt, 0.05) * 0.5);
      pullPoints(s, hh); s.pw.set(s.p); s.qw.set(s.q);
      CS.post(s, Math.min(dt, 0.05), RAD);
      if (pushPoints(s, hh)) pullPoints(s, hh);
      if (s.strike) offTheCar(s, hh);
      writePose(s);
    }
  };
  CBZ.onUpdate(37.9, function (dt) {
    if (CBZ.ragdollDriven) return;
    CBZ.ragdollCarPost(dt);
  });

  /* A CAR HITS HIM: CBZ.ragdollStrike(target, car, info) -> bool. Dead or
     alive (the living get up after, see liveHandoff); the slot is engaged
     with the car so its real shape is solid to him every substep. A body
     already in a slot (the kill just ragdolled him) is engaged as it is. */
  // the car contact a body is in, if any (city/carstrike.js's record)
  CBZ.ragdollStrikeOf = function (target) {
    const s = target && target._ragSlot != null ? slots[target._ragSlot] : null;
    return s && s.used && s.ped === target ? s.strike : null;
  };
  CBZ.ragdollStrike = function (target, car, info) {
    if (!target || !car || !CBZ.carStrike) return false;
    let s = target._ragSlot != null ? slots[target._ragSlot] : null;
    if (!s || !s.used || s.ped !== target) {
      if (target === ME) ME._deathSeed = null;
      if (!start(target, info && info.x != null ? info : null, null, 1, false, !target.dead, target === ME)) return false;
      s = target._ragSlot != null ? slots[target._ragSlot] : null;
      if (!s || !s.used || s.ped !== target) return false;
    }
    s.asleep = false; s.still = 0; s.life = 0; s.age = ++seq;
    bumpPhys(target);
    // the car's own moving shape is the push now: the kill's throw is dropped,
    // and if he was seeded inside the hull all of him goes back to its face
    s.v.fill(0); s.w.fill(0); s.dy.on = false; s.gf = 0; wake(s);
    pullPoints(s, 1 / 120);
    const ax = s.p[0], az = s.p[2];
    if (!CBZ.carStrike.engage(s, car, info, RAD)) return false;
    for (let c = 0; c < 30; c += 3) { s.x[c] += s.p[0] - ax; s.x[c + 2] += s.p[2] - az; }
    // ..and he keeps the walk he was in
    const mv = target._mv, vel = target.vel;
    if (mv && (mv.vx || mv.vz)) carry(s, mv.vx || 0, mv.vz || 0);
    else if (vel && (vel.x || vel.z)) carry(s, vel.x || 0, vel.z || 0);
    // a bumper breaks the leg it meets, and he lies on it that way (breaks)
    s.byCar = true; s.bkV = Math.max(s.bkV || 0, Math.hypot(s.strike.cur.vx, s.strike.cur.vz));
    return true;
  };

  /* HAND A SLOT BACK EARLY. The step releases a slot when the body leaves the
     world, which is the right default and one frame too late for a caller that
     RETIRES a corpse deliberately (battle.html sinks its oldest bodies out of
     shot, and for those seconds a frozen pose held a slot a fresh death could
     have used — and the solver would go on writing that rig's transform
     against the sink). Idempotent, and safe on a body this file never saw. */
  CBZ.ragdollStill = function (t) { const s = t && t._ragSlot != null ? slots[t._ragSlot] : null; return !!(s && s.used && s.ped === t && s.asleep); };       // he has come to rest
  CBZ.ragdollDrop = function (target) {
    if (!target || target._ragSlot == null) return false;
    const s = slots[target._ragSlot];
    if (!s || !s.used || s.ped !== target) return false;
    releaseSlot(s);
    return true;
  };

  // somebody takes hold of a dead man: he lies as he lay, and is nobody's but theirs (systems/verbs.js)
  CBZ.ragdollLay = function (t) {
    const s = t && t._ragSlot != null ? slots[t._ragSlot] : null; if (!s || !s.used || s.ped !== t || !t.dead) return false;
    liveHandoff(s, 0, 0); return true;
  };
  // where a dead man lies: his hips (cx, cz). His root stands at his soles for as long as the solver has him. null: his own position is right
  CBZ.ragdollHips = function (t) { const s = t && t.dead && t._ragSlot != null ? slots[t._ragSlot] : null; return s && s.used && s.ped === t ? s : null; };

  // the same body, kept under another record while he comes back in a new one (systems/bodyfall.js keep)
  CBZ.ragdollGive = function (from, to) {
    const s = from && from._ragSlot != null ? slots[from._ragSlot] : null;
    if (!s || !s.used || s.ped !== from) return false;
    s.ped = to; to._ragSlot = s.idx; to._ragActive = from._ragActive; from._ragSlot = null; from._ragActive = false;
    return true;
  };

  /* WHAT THE SOLVER IS ACTUALLY DOING — the same shape quadRagdollAudit
     returns, so a probe can read both skeletons the same way. */
  CBZ.ragdollSlot = function (t) { return t && t._ragSlot != null ? slots[t._ragSlot] : null; };
  CBZ.ragdollAudit = function () {
    let act = 0, sleep = 0, pinned = 0;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i]; if (!s.used) continue;
      if (s.asleep) sleep++; else act++;
      if (s.pin) pinned++;
    }
    return { solving: act, frozen: sleep, pinned, pool: slots.length, cap: MAX_ACTIVE(), anyMode: CBZ.CONFIG.RAGDOLL_ANY_MODE === true };
  };

  CBZ.cityRagdoll = function (target, point, dir, imp) { return start(target, point, dir, imp, false); };
  /* KILLED WHERE HE STOOD, in any game. o = { zone head|neck|chest|belly|arm|leg|bled (or none: the point says),
     point, dir, imp (~6 a pistol, ~11 a rifle, 13 a close shotgun), how } */
  CBZ.ragdollDie = function (target, o) {
    if (!target || !target.group || !target.group.parent) return false;
    // on a deck that sails (systems/platforms_moving.js): the solver keeps to the world and the boat would leave him in the air.
    // The keyed fall goes by where he is on it.
    const q = target.group.position; if (CBZ.mpSails && CBZ.mpSails(q.x, q.z, q.y)) return false;
    _why = o || null;
    const ok = start(target, o && o.point || null, o && o.dir || null, Math.min(13, o && o.imp || 6), false, false, true);
    _why = null;
    return ok;
  };
  /* THROWN, DEAD OR ALIVE, IN ANY GAME: the one way a person flies.
     systems/grapple.js sends every body that leaves the ground here with the
     speed it left at. vel = {vx, vy, vz} m/s; point (optional) = where the push
     was, which decides whether his head or his feet lead. The living come back
     to their own rig where they land, and get up. false = no rig, or out of
     RAGDOLL_RANGE: the caller keeps its cheap flight. */
  function flung(t, ok) { if (ok && t._ragSlot != null) slots[t._ragSlot].flung = true; return ok; }
  /* THIRTY PEOPLE IN ONE FRAME, FIVE PLACES. Asked one by one, each bigger man
     took a place from a smaller one who had only just been given it, and most of
     the worst frame of the match went on bodies nobody was to see solved. So
     whoever has a list of them asks first (grapple.js): how small may a man be
     and still have a place? */
  const _px = [];
  CBZ.ragdollLeast = function (list, n) {                    // list[0..n): the bodies about to be thrown. 0 = room for them all
    if (!PHONE) return 0;
    const cap = MAX_ACTIVE(); let room = cap;
    _px.length = 0;
    for (let i = 0; i < slots.length; i++) { const s = slots[i]; if (!s.used || s.asleep) continue; if (s.isPlayer || s.pin) room--; else if (!s.lies) _px.push(eye(s.ch)); }
    for (let i = 0; i < n; i++) _px.push(eye(list[i].char));
    if (_px.length <= room) return 0;
    _px.sort((a, b) => b - a);
    return room > 0 ? _px[room - 1] : 1e9;
  };
  CBZ.ragdollEye = eye;
  /* THE FIRST BLAST OF A MATCH ran code the browser had never run: for a second
     and a half it was being compiled while thirty people were in the air, the
     dearest frames there are. So somebody falls before anybody is looking (the
     title screen, survivorbot.js): a body in no scene, silent, hurting nobody.
     Returns true when he is down and done with. */
  CBZ.ragdollRehearse = function (a, frames, dt) {
    let s = a._ragSlot != null ? slots[a._ragSlot] : null;
    if (!s) {
      if (!start(a, null, null, 1, false, true, true, { vx: 3.4, vy: 5, vz: 4.2 })) return true;
      s = slots[a._ragSlot]; s.thud = true;
    }
    for (let i = 0; i < frames && s.used && s.ped === a && !s.asleep; i++) {
      waterProbe(s); solve(s, dt);
      if (s.used && s.ped === a) writePose(s);
    }
    if (s.used && s.ped === a && !s.asleep) return false;
    if (s.used && s.ped === a) releaseSlot(s);
    return true;
  };
  CBZ.ragdollThrow = function (target, vel, point) {
    if (!target || !vel) return false;
    return flung(target, start(target, point || null, null, 1, false, !target.dead, true, vel));
  };
  /* THE REST OF A FALL (systems/bodyfall.js, over a stair or an edge): vel is
     how he is going, wx and wz how he is tipping. Nobody threw him, so nothing
     is charged for where he lands. */
  CBZ.ragdollTake = function (target, vel) { return !!target && start(target, null, null, 1, false, !target.dead, true, vel); };
  /* ..and you. player._ragOn while the solver has your body (physics.js stands
     by for as long). Every mode has its own player actor; this is only a body. */
  const ME = { isPlayer: true, get char() { return CBZ.playerChar; }, get group() { return CBZ.playerChar && CBZ.playerChar.group; }, get pos() { return CBZ.player.pos; }, get dead() { return !!CBZ.player.dead; } };
  CBZ.playerBody = ME;
  CBZ.playerThrow = function (vel) {
    if (!CBZ.player || !CBZ.playerChar) return false;
    if (!CBZ.player.dead && CBZ.cityJump && CBZ.cityJump.shoved(vel)) return true;      // (falling already, under a parachute or not: it pushes him)
    ME._deathSeed = null;
    return flung(ME, start(ME, null, null, 1, false, !CBZ.player.dead, true, vel));
  };
  /* THROUGH THE SCREEN (or a side window, or over the bars): target sits in the car, let go by his seat; o: pane
     ("windshield", "door_FL".., null = nothing over his head), side (+-1, a side window), vx vz (the speed he still has,
     world), fit (the scale his seat had him at). From where he is, and head first. */
  CBZ.ragdollOut = function (target, car, o) {
    const t = target && target.isPlayer ? ME : target;
    if (!t || !car || !CBZ.carStrike || !CBZ.carStrike.leave || (t === ME && (!CBZ.player || !CBZ.playerChar))) return false;
    if (t === ME) ME._deathSeed = null;
    if (!flung(t, start(t, null, null, 1, false, !t.dead, true, { vx: o.vx, vy: 0, vz: o.vz, wx: 0, wz: 0 }))) return false;
    const s = slots[t._ragSlot];
    // (over the bars there is no roof to get him out under: he flies as he sat, and the first thing in his way stops him. Laid on a
    // path like the others he came through the wall his bike had stopped at)
    if (o.pane) outOf(s, car, o); else { CBZ.carStrike.leave(s, car, null); for (let b = 0; b < NB; b++) s.v[b * 3 + 1] += 3; }
    return true;
  };
  /* THE BODY ARRIVES WITH ITS OWN VELOCITY. A man who hits the street from
     a height is not standing still with a shove to come: every point of him
     is still moving at the speed he fell, and only the parts that touch the
     ground stop. Seed that velocity (all 13 points, vertical included) on a
     body cityRagdoll just took, and drop the on-his-feet dying buckle (a fall
     has no standing beat). The ground clamp does the rest: feet stop, the
     knees and hips fold, the trunk and head go on down. Returns true if the
     body is ours. */
  CBZ.ragdollVelocity = function (target, vx, vy, vz) {
    const s = target && target._ragSlot != null ? slots[target._ragSlot] : null;
    if (!s || s.ped !== target) return false;
    if (Math.abs(vy || 0) > 1) { s.dy.on = false; s.gf = 0; s.noBeat = true; }     // whoever falls has no legs under him to go down on
    heave(s, vx || 0, vy || 0, vz || 0, 0, 0, 0);
    wake(s);
    return true;
  };
  /* YOUR OWN BODY, IN ANY MODE. The mode gate above is about who else gets a
     solved corpse; the player's death is one body, always near the camera,
     and the prison's was a plank tipped over on its heels (capture.js rotated
     the whole group about the feet). A mode that kills you hands the dead
     player actor here (isPlayer, group, pos, dead) and the body is thrown by
     the blow; the slot lets go the moment you are alive again. */
  CBZ.playerRagdoll = function (target, point, dir, imp) {
    if (!target || !target.isPlayer) return false;
    return start(target, point, dir, imp, false, false, true);
  };
  // the 13 solver points of a body this file owns (head, shoulders, hips,
  // elbows, hands, knees, feet; x,y,z each), or null. A live view, not a
  // copy: probes read it, nothing should write it.
  CBZ.ragdollPoints = function (target) {
    const s = target && target._ragSlot != null ? slots[target._ragSlot] : null;
    return s && s.used && s.ped === target ? s.p : null;
  };
  // Move a whole body (used by humancontact when
  // separating frozen corpses so writePose() never snaps them back).
  CBZ.ragdollShift = function (target, dx, dy, dz) {
    const s = target && target._ragSlot != null ? slots[target._ragSlot] : null;
    if (!s || !s.used || s.ped !== target) return false;
    moveAll(s, dx, dy, dz);
    writePose(s);
    return true;
  };

  // ============================================================
  //  PUBLIC PIN API — "something else owns this point of the body now".
  //
  //  CBZ.ragdollPin(target, {point, at, until, stiff}) -> bool
  //     point : "head"|"torso"|"hips"|"la"|"ra"|"ll"|"rl"   (default "torso")
  //     at    : function(out){ out.x=..; out.y=..; out.z=..; } — called every
  //             substep, MUST NOT allocate. Omitted → the body is held exactly
  //             where it is right now (a snag, not a carry).
  //     until : seconds (default 3, hard max PIN_MAX)
  //     pull  : metres a second the hold makes up the way to `at` (default 6)
  //     stiff : 0..1, 1 = the hold always wins (default 1)
  //  A target with no live slot gets one spun up through the SAME start()
  //  path as any other kill, so RANGE2 / MAX_ACTIVE / LRU still bound the
  //  solve budget — a hundred things grabbing corpses can't blow it open.
  //  Returns false rather than throwing when no body can be given.
  // ============================================================
  CBZ.ragdollPin = function (target, opts) {
    if (!target) return false;
    opts = opts || {};
    let s = target._ragSlot != null ? slots[target._ragSlot] : null;
    if (!s || !s.used || s.ped !== target) {
      // imp 1 = the smallest legal kick: spinning the body up must not add an
      // impulse the caller never asked for.
      if (!start(target, null, null, 1, false)) return false;
      s = target._ragSlot != null ? slots[target._ragSlot] : null;
      if (!s || !s.used || s.ped !== target) return false;
    }
    const pts = PIN_PTS[opts.point] || PIN_PTS.torso;
    const p = s.p;
    let mx = 0, my = 0, mz = 0;
    for (let k = 0; k < pts.length; k++) { const i = pts[k] * 3; mx += p[i]; my += p[i + 1]; mz += p[i + 2]; }
    const inv = 1 / pts.length, was = s.pin && s.pin.at && s.pin.pts === pts ? s.pin : null;      // (asked again every frame, it is one hold)
    s.pin = {
      pts, pull: opts.pull > 0 ? opts.pull : 6,
      took: !!was && was.took, gx: was ? was.gx : 0, gy: was ? was.gy : 0, gz: was ? was.gz : 0,
      at: typeof opts.at === "function" ? opts.at : null,
      t: Math.max(0.05, Math.min(PIN_MAX, opts.until == null ? 3 : opts.until)),
      stiff: Math.max(0, Math.min(1, opts.stiff == null ? 1 : opts.stiff)),
      x: mx * inv, y: my * inv, z: mz * inv,       // where it is held if there's no at()
    };
    s.asleep = false; s.still = 0; s.age = ++seq;  // freshen LRU: a held body is the interesting one
    return true;
  };
  CBZ.ragdollUnpin = function (target) {
    if (!target) return;
    const s = target._ragSlot != null ? slots[target._ragSlot] : null;
    if (s && s.used && s.ped === target) s.pin = null;
  };
  CBZ.ragdollPinned = function (target) {
    if (!target) return false;
    const s = target._ragSlot != null ? slots[target._ragSlot] : null;
    return !!(s && s.used && s.ped === target && s.pin);
  };

  // ============================================================
  //  WAKE-ON-HIT: a DOWNED body shouldn't lose physics. When the hitscan
  //  (or a blast / a car) strikes an already-settled corpse, this un-sleeps
  //  its verlet slot, banks the impulse so it JERKS + reacts, stamps a wound
  //  where the round landed, then lets the EXISTING solver re-sleep after the
  //  jolt (SLEEP_T) — so only the struck body wakes, briefly, never all
  //  corpses always-on. A corpse with no slot yet (died on the cheap far path)
  //  gets one spun up via start() so it becomes reactive too (start() honours
  //  RANGE2 / MAX_ACTIVE / LRU). Player corpse included: NPCs can keep
  //  shooting your body in the WASTED / spectate window and it keeps reacting.
  //
  //  Signature the HITSCAN agent calls:
  //      CBZ.cityCorpseHit(actorOrChar, point, dir, force) -> bool
  //  point/dir are {x,y,z} (world hit point + travel direction), force is the
  //  impulse magnitude (same scale as cityRagdoll's imp: ~6 pistol, ~14 shotgun,
  //  ~20+ blast). Returns true if a reactive body took the hit.
  // ============================================================
  // o.wound === false: a boot or a fist into the body — it moves, no mark
  CBZ.cityCorpseHit = function (target, point, dir, force, o) {
    if (!allowed()) return false;          // the city, or any page that opted into real bodies (warlord)
    if (!target) return false;
    // accept an actor (has .group) or a bare char → climb back to its actor
    if (!target.group && target.actor) target = target.actor;
    if (!target.group) return false;
    if (!target.isPlayer && !target.dead) return false;   // only DOWNED bodies wake this way
    if (target._npcAttached) return false;                // (dead in a seat: the round marks him there, bodyfall.js corpseHit)
    const imp = Math.max(1, force || 6);
    // a body still solving (or asleep) and already ours → re-kick + un-sleep in place
    let s = target._ragSlot != null ? slots[target._ragSlot] : null;
    if (s && s.used && s.ped === target) {
      kick(s, point, dir, imp);
      s.asleep = false; s.still = 0; s.life = 0; s.age = ++seq;   // freshen LRU so the jolt isn't instantly re-frozen
      bumpPhys(target);
      if (!o || o.wound !== false) stampWound(target, point, dir, o);
      return true;
    }
    // a body lying in its collapse (systems/bodyfall.js) takes the round as a
    // nudge where it lies; it does not get stood back up into a new skeleton
    if (target._bf && target._bf.on && CBZ.bodyFall && imp < 14) {
      const hLen = dir ? Math.hypot(dir.x || 0, dir.z || 0) : 0;
      const tLen = dir ? Math.hypot(dir.x || 0, dir.y || 0, dir.z || 0) : 0;
      const hShare = tLen > 1e-4 ? Math.max(0.2, hLen / tLen) : 1;
      CBZ.bodyFall.poke(target, dir ? dir.x : 0, dir ? dir.z : 0, imp * hShare, point);
      if (!o || o.wound !== false) stampWound(target, point, dir, o);
      return true;
    }
    // no live slot (cheap far-kill, picked-up-then-reshot, or never ragdolled) →
    // spin a reactive body up. start() re-uses an existing slot if present and
    // honours range / MAX_ACTIVE / LRU, so this stays perf-bounded.
    const ok = start(target, point, dir, imp, false);
    if (ok && (!o || o.wound !== false)) stampWound(target, point, dir, o);
    return ok;
  };
  /* ============================================================
     A BLAST THROWS THE DEAD TOO. CBZ.ragdollBlast(x, z, R, power) -> count
     The one explosion (city/crashfx.js applyBlastDamage) only ever swept the
     LIVING: its kill loops `continue` past anyone already dead, and the one
     way a corpse could take a blast (cityCorpseHit) turned anything lying in
     its collapse into a nudge. So an RPG into a street full of bodies moved
     none of them. Now every body already dead within R (the city rosters,
     the bodies the corpse keeper holds, and anything already in a slot) is
     thrown by the same verlet body a fresh blast kill gets: out of its
     bodyfall collapse (start() clears it and seeds the points from the pose
     it lies in), radially away from the seat, harder near it (m 14 at the
     rim, a full lift inside ~70% of R), and it lands, settles and freezes
     lying like any other. It stays dead: start() only takes the dead,
     bumpPhys pins the grounded-corpse contract, and a cleared bodyfall
     record has nothing to stand up. Call it BEFORE the kill sweep so a body
     this blast killed is not thrown twice. A corpse past the ragdoll's
     camera range keeps the old nudge in its collapse. */
  // how hard a blast that reaches R metres throws a man: a hand grenade (6) 0.43, a rocket (25) 1
  CBZ.blastHeft = function (R) { return R > 0 ? Math.min(1, 0.22 + R * 0.0355) : 1; };
  let blastSeq = 0;
  const _bd = { x: 0, y: 0, z: 0 };
  function blastOne(t, x, z, R, power) {
    if (!t || t._blastSeq === blastSeq) return 0;
    t._blastSeq = blastSeq;
    if (!t.dead || t.isPlayer || t.culled || t.collected || t.inCar || !t.group || !t.group.parent) return 0;
    if (t._npcAttached || t._propSeat) return 0;
    const own = t._ragSlot != null ? slots[t._ragSlot] : null;
    const s = own && own.used && own.ped === t ? own : null;
    if (s && s.pin) return 0;                               // carried (a medic, a jaw): the holder has it
    if (t._phys && t._phys.heldBy) return 0;
    const bx = s ? s.cx : t.group.position.x, bz = s ? s.cz : t.group.position.z;
    let dx = bx - x, dz = bz - z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= R) return 0;
    if (d > 1e-3) { dx /= d; dz /= d; } else { const a = (blastSeq * 2.4) % 6.283; dx = Math.cos(a); dz = Math.sin(a); }
    const f = 1 - d / R;
    const imp = Math.max(f > 0.5 ? 20 : 0, Math.min(34, 14 + (6 + 14 * CBZ.blastHeft(R)) * f * Math.min(1.5, Math.sqrt(Math.max(0.25, power || 1)))));
    _bd.x = dx; _bd.y = 0.3; _bd.z = dz;
    if (s) {
      kick(s, null, _bd, imp);
      s.asleep = false; s.still = 0; s.life = 0; s.age = ++seq;
      bumpPhys(t);
      return 1;
    }
    if (start(t, null, _bd, imp, false)) return 1;
    // out of the solver's reach: the collapse takes it as a shove where it lies
    if (t._bf && t._bf.on && CBZ.bodyFall) { CBZ.bodyFall.poke(t, dx, dz, imp); return 1; }
    return 0;
  }
  CBZ.ragdollBlast = function (x, z, R, power) {
    if (!allowed() || !(R > 0)) return 0;
    blastSeq++;
    let n = 0;
    for (let i = 0; i < slots.length; i++) { const s = slots[i]; if (s.used) n += blastOne(s.ped, x, z, R, power); }
    const lists = [CBZ.cityPeds, CBZ.cityCops, CBZ.cityMedics, CBZ.corpses && CBZ.corpses.list];
    for (let l = 0; l < lists.length; l++) {
      const L = lists[l];
      if (!L) continue;
      for (let i = 0; i < L.length; i++) { const t = L[i]; if (t && t.dead) n += blastOne(t, x, z, R, power); }
    }
    return n;
  };

  // accumulate a wound disc on the downed body where the round struck (pass
  // exact raycast hit point, direction, caliber & mesh directly so post-mortem
  // shots never get scrambled 45 cm off-target by synthetic fromX/fromZ).
  const _wp = { x: 0, y: 0, z: 0 };
  function stampWound(target, point, dir, o) {
    if (!CBZ.bodyWound) return;
    const grp = target.group;
    if (PHONE && grp) {
      grp.traverse(function (o) { if (o.isMesh && o.castShadow) o.castShadow = false; });
    } if (!grp) return;
    if (point && point.x != null) { _wp.x = point.x; _wp.y = point.y != null ? point.y : grp.position.y + 0.35; _wp.z = point.z; }
    else { _wp.x = grp.position.x; _wp.y = grp.position.y + 0.35; _wp.z = grp.position.z; }
    const hasDir = !!(dir && (dir.x || dir.y || dir.z));
    const wo = {
      dir: hasDir ? dir : null,
      cal: o && o.cal != null ? o.cal : 1,
      head: !!(o && o.head),
      wkey: o && o.wkey ? o.wkey : undefined,
      part: o && o.part ? o.part : undefined,
      exact: !!(o && o.exact),
    };
    if (!hasDir && !wo.exact && point && point.x != null) {
      wo.fromX = _wp.x; wo.fromZ = _wp.z;
    }
    try { CBZ.bodyWound(target, _wp, wo); } catch (e) {}
  }
  // guest-side entry: the net layer maps the id (accepts a resolved actor too)
  CBZ.cityRagdollNet = function (id, p, d, imp, zone) {
    const look = CBZ.netPuppetByNid || CBZ.netPedById;
    const t = (id && typeof id === "object") ? id : (look ? look(id) : null);
    if (!t) return false;
    let pt = null, dr = null;
    if (p) { _np.x = p[0] != null ? p[0] : (p.x || 0); _np.y = p[1] != null ? p[1] : (p.y || 0); _np.z = p[2] != null ? p[2] : (p.z || 0); pt = _np; }
    if (d) { _nd.x = d[0] != null ? d[0] : (d.x || 0); _nd.y = d[1] != null ? d[1] : (d.y || 0); _nd.z = d[2] != null ? d[2] : (d.z || 0); dr = _nd; }
    _why = zone ? { zone: zone } : null;
    const ok = start(t, pt, dr, imp || 6, true);
    _why = null;
    return ok;
  };
})();
