/* ============================================================
   entities/survivorposes.js: WHAT A BODY DOES IN A DISASTER.

   Two kinds of pose, both on the one rig (entities/character.js):

   ROWS (CBZ.charPoses, the shared table): arms and lean over legs that go on
   walking. svCold, svWind, svDuck, svPress, svPoint, svCall, svWave, svHandL,
   svHandR, svLeanL, svLeanR, svHoldL, svHoldR, svFilm, svHug.

   WHOLE BODIES (CBZ.bodyPose): the ones that are not standing. On the knees
   with the hands over the neck, on hands and knees under the smoke, wrapped
   round a tree, sitting with the head in the hands, digging. The walk must not
   run under these, so while one is on, the rig's `riding.own` seam is up (the
   seam city/tack.js uses for a rider) and every joint is written here.

   NOBODY FLOATS AND NOBODY SINKS. No pose says how low the hips are. The
   joints say it: after every step the lowest of the knees, the soles and the
   seat is worked out from the leg angles and the body is set down on it
   (ground()). So a man halfway down to his knees is on the floor all the way
   down, and getting up is the same thing backwards.

     CBZ.bodyPose(ch, name, dt, o)   one step of a whole-body pose. o: { speed,
                                     rate, seed, t, k, side, lh, rh } (lh / rh:
                                     world points the hands are on)
     CBZ.bodyPose.release(ch)        hand the body back to the walk
     CBZ.bodyPose.on(ch)             is one on
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const damp = CBZ.damp || function (a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); };
  const R = CBZ.charPoses || (CBZ.charPoses = {});
  const PI = Math.PI;

  // ---- the target frame: one record, filled by the pose, spent by apply() ----
  const L = { x: 0, y: 0, z: 0, e: 0 }, A = { x: 0, y: 0, z: 0, e: 0 };
  const T = { bx: 0, by: 0, bz: 0, nx: 0, ny: 0, nz: 0, tl: 0, tr: 0, kl: 0, kr: 0, al: 0, ar: 0, yl: 0, yr: 0, l: L, r: A, rate: 8 };
  function blank() {
    T.bx = T.by = T.bz = T.nx = T.ny = T.nz = 0;
    T.tl = T.tr = T.kl = T.kr = T.al = T.ar = T.yl = T.yr = 0;
    L.x = L.y = L.z = L.e = A.x = A.y = A.z = A.e = 0;
    T.rate = 8;
  }
  function arms(lx, ly, lz, le, rx, ry, rz, re) { L.x = lx; L.y = ly; L.z = lz; L.e = le; A.x = rx; A.y = ry; A.z = rz; A.e = re; }
  // a leg solved to a sole `dz` in front of the hip and `dy` under it (model units)
  let _t = 0, _k = 0;
  function leg(ch, dz, dy) {
    const p = ch.profile, a = (p && p.legUp) || 0.6, b = (p && p.legLo) || 0.67;
    const d = Math.max(Math.abs(a - b) + 0.05, Math.min(a + b - 0.01, Math.hypot(dz, dy)));
    const c = Math.max(-1, Math.min(1, (a * a + b * b - d * d) / (2 * a * b)));
    const h = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
    _k = Math.min(2.55, PI - Math.acos(c));
    _t = Math.atan2(dz, dy) + Math.acos(h);
  }

  function hipOf(ch) { return ch.hipY > 0 ? ch.hipY : 0.95; }
  function scaleOf(ch) { return (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.7; }
  // how far under the hip joint the lowest thing he rests on is (model units)
  function under(ch) {
    const p = ch.profile, a = (p && p.legUp) || 0.6, b = (p && p.legLo) || 0.67, J = ch.low || {};
    let low = 0.17;                                             // the seat
    for (let i = 0; i < 2; i++) {
      const th = i ? ch.parts.rl : ch.parts.ll, sh = i ? J.rl : J.ll;
      if (!th) continue;
      const t = -th.rotation.x, k = sh ? sh.rotation.x : 0, c = Math.cos(th.rotation.z);
      const knee = a * Math.cos(t) * c, s = t - k, sole = knee + b * Math.cos(s) * c;
      // (a shin laid along the floor rests on its own thickness and on the toes)
      const flat = Math.max(0, 1 - Math.max(0, Math.cos(s)) * 2.2);
      low = Math.max(low, knee + 0.085, sole + 0.07 * flat);
    }
    return low;
  }
  function turn(o, x, y, z, r, dt) { o.rotation.x = damp(o.rotation.x, x, r, dt); o.rotation.y = damp(o.rotation.y, y, r, dt); o.rotation.z = damp(o.rotation.z, z, r, dt); }
  function apply(ch, dt, o) {
    const P = ch.parts, J = ch.low || {}, B = ch.body, r = o && o.rate || T.rate;
    // the hip compensation comes off, the joints are written, the walk's own lock puts it back
    B.position.x -= ch._hipCompX || 0; B.position.y -= ch._hipCompY || 0; B.position.z -= ch._hipCompZ || 0;
    ch._hipCompX = ch._hipCompY = ch._hipCompZ = 0;
    B.position.x = damp(B.position.x, 0, r, dt); B.position.y = ch.bob = damp(B.position.y, 0, r, dt); B.position.z = damp(B.position.z, 0, r, dt);
    turn(B, T.bx, T.by, T.bz, r, dt);
    ch.lean = B.rotation.x; ch.sway = B.rotation.z;
    if (ch.neck) turn(ch.neck, T.nx, T.ny, T.nz, r, dt);
    if (P.la && !(o && o.lh)) { turn(P.la, L.x, L.y, L.z, r * 1.25, dt); if (J.la) J.la.rotation.x = damp(J.la.rotation.x, Math.min(0, L.e), r * 1.25, dt); }
    if (P.ra && !(o && o.rh)) { turn(P.ra, A.x, A.y, A.z, r * 1.25, dt); if (J.ra) J.ra.rotation.x = damp(J.ra.rotation.x, Math.min(0, A.e), r * 1.25, dt); }
    if (P.ll) { turn(P.ll, -T.tl, T.yl, T.al, r, dt); if (J.ll) J.ll.rotation.x = damp(J.ll.rotation.x, Math.max(0, T.kl), r, dt); }
    if (P.rl) { turn(P.rl, -T.tr, T.yr, -T.ar, r, dt); if (J.rl) J.rl.rotation.x = damp(J.rl.rotation.x, Math.max(0, T.kr), r, dt); }
    if (ch.model) { ch.model.position.y = -(hipOf(ch) - Math.min(hipOf(ch), under(ch))) * scaleOf(ch) + (o && o.lift || 0); ch._seatSunk = 1; }
  }

  // ---- the poses --------------------------------------------------------------
  const KNEEL_T = 0.18;                                          // the thighs of somebody up on his knees
  function kneel(fold) {                                          // fold 0 = up on the knees, 1 = sat back on the heels
    const t = KNEEL_T + fold * 1.0;
    T.tl = T.tr = t; T.kl = T.kr = Math.min(2.5, t + 1.42); T.al = T.ar = 0.12;
  }
  const W = {
    /* DROP, COVER, HOLD ON: down on the knees and folded over them, the head
       tucked, the hands clasped over the back of the neck. o.k (how hard the
       ground shakes) goes through the whole back. */
    cover(ch, o) {
      const q = Math.sin(o.t * 31 + o.seed * 9) * 0.03 * (o.k || 0);
      kneel(0.82);
      T.bx = 1.12 + q; T.bz = q * 0.8; T.nx = 0.52;
      arms(-2.62, 0.35, -0.72, -1.95, -2.62, -0.35, 0.72, -1.95);
      T.rate = 10;
    },
    // the same with one hand free for the table leg (rh / lh is set to it)
    coverHold(ch, o) { W.cover(ch, o); T.bx = 0.98; },
    /* HANDS AND KNEES, under the smoke. The arm and the knee of opposite sides
       go together; the back is as level as the arms are long. */
    crawl(ch, o) {
      const p = ch.profile, a = (p && p.legUp) || 0.6, arm = ((p && p.armUp) || 0.46) + ((p && p.armLo) || 0.57) + 0.07, tor = ((p && p.torsoH) || 0.9) - 0.16;
      const w = o.phase || 0, s = Math.sin(w), go = Math.min(1, (o.speed || 0) / 0.35);
      const tl = 0.10 + s * 0.34 * go, tr = 0.10 - s * 0.34 * go;
      T.tl = tl; T.tr = tr; T.kl = tl + 1.50 + Math.max(0, Math.cos(w)) * 0.16 * go; T.kr = tr + 1.50 + Math.max(0, -Math.cos(w)) * 0.16 * go;
      T.al = T.ar = 0.08;
      const hip = a * Math.cos(Math.min(Math.abs(tl), Math.abs(tr))) + 0.085;
      T.bx = Math.acos(Math.max(0.05, Math.min(0.85, (arm * 0.96 - hip) / tor)));
      T.by = s * 0.10 * go; T.bz = Math.cos(w) * 0.05 * go;
      const cough = (o.k || 0) * Math.max(0, Math.sin(o.t * 9)) * 0.12;
      T.bx += cough; T.nx = -0.62 + cough * 3;
      const la = -T.bx - s * 0.42 * go, ra = -T.bx + s * 0.42 * go;
      arms(la, 0, 0.06, -0.10 - Math.max(0, -Math.cos(w)) * 0.5 * go, ra, 0, -0.06, -0.10 - Math.max(0, Math.cos(w)) * 0.5 * go);
      T.rate = 13;
    },
    /* ROUND A TREE OR A POLE. The hands are put on the far side of it (lh, rh);
       the cheek is against it, one leg is braced behind. o.k = how hard he is
       being pulled: the hips go out from under him. */
    cling(ch, o) {
      const k = o.k || 0, q = Math.sin(o.t * 5.3 + o.seed * 7) * 0.05 * k;
      leg(ch, 0.10 - 0.10 * k, hipOf(ch) - 0.10 - 0.10 * k); T.tl = _t; T.kl = _k;
      leg(ch, -0.34 - 0.22 * k, hipOf(ch) - 0.12 - 0.12 * k); T.tr = _t; T.kr = _k;
      T.al = 0.10; T.ar = 0.14;
      T.bx = 0.12 + 0.26 * k + q; T.bz = q; T.ny = 0.95; T.nx = 0.18;
      arms(-1.45, 0.55, -0.12, -0.75, -1.45, -0.55, 0.12, -0.75);
      T.rate = 9;
    },
    // the same in the flood: the legs are off the bottom and stream away with the water
    clingWater(ch, o) {
      const s = Math.sin(o.t * 4.1 + o.seed * 6), c = Math.cos(o.t * 3.3 + o.seed * 4);
      T.tl = -0.42 + s * 0.20; T.tr = -0.62 - s * 0.24; T.kl = 0.45 + c * 0.25; T.kr = 0.62 - c * 0.25; T.al = 0.16; T.ar = 0.16;
      T.bx = 0.30 + s * 0.05; T.bz = c * 0.06; T.ny = 0.85 + s * 0.12; T.nx = -0.10 + c * 0.08;
      arms(-1.55, 0.55, -0.12, -0.75, -1.55, -0.55, 0.12, -0.75);
      T.rate = 9;
    },
    /* SAT ON THE GROUND, the head in the hands: the elbows are on the knees. */
    head(ch, o) {
      const br = Math.sin(o.t * 1.5 + o.seed * 6), sob = o.k ? Math.max(0, Math.sin(o.t * 7.5)) * Math.max(0, Math.sin(o.t * 0.9 + o.seed * 5)) * 0.05 : 0;
      leg(ch, 0.70, 0.13); T.tl = _t; T.kl = _k; leg(ch, 0.64, 0.13); T.tr = _t; T.kr = _k; T.al = 0.16; T.ar = 0.16;
      T.bx = 0.50 + br * 0.018 + sob; T.nx = 0.50 + sob * 2;
      arms(-1.55, 0.18, 0.02, -2.18, -1.55, -0.18, -0.02, -2.18);
      T.rate = 5;
    },
    // sat, the knees pulled in and the arms round them; o.k = shivering
    knees(ch, o) {
      const k = o.k || 0, sh = Math.sin(o.t * 26 + o.seed * 8) * 0.018 * k, br = Math.sin(o.t * 1.4 + o.seed * 6) * 0.02;
      leg(ch, 0.50, 0.13); T.tl = T.tr = _t; T.kl = T.kr = _k; T.al = T.ar = 0.04;
      T.bx = 0.42 + br + sh + 0.12 * k; T.bz = sh; T.nx = 0.26 + 0.22 * k + br; T.ny = (o.look || 0);
      arms(-1.02, -0.35, -0.20, -0.92, -1.02, 0.35, 0.20, -0.92);
      T.rate = 5;
    },
    /* SAT, one leg out in front of him and both hands round the thigh of it.
       o.side: which leg (1 = his left). He rocks over it. */
    hurt(ch, o) {
      const s = o.side < 0 ? -1 : 1, rock = Math.sin(o.t * 2.1 + o.seed * 5) * 0.06, wince = Math.max(0, Math.sin(o.t * 0.8 + o.seed * 9) - 0.75) * 0.5;
      leg(ch, 1.14, 0.12); const st = _t, sk = _k; leg(ch, 0.62, 0.13);
      if (s > 0) { T.tl = st; T.kl = sk; T.tr = _t; T.kr = _k; } else { T.tr = st; T.kr = sk; T.tl = _t; T.kl = _k; }
      T.al = 0.12; T.ar = 0.12;
      T.bx = 0.40 + rock + wince; T.by = s * 0.10; T.nx = 0.24 + wince; T.ny = (o.look || 0);
      arms(-0.80, s > 0 ? 0 : 0.30, s > 0 ? 0.04 : -0.34, -0.62, -0.80, s > 0 ? -0.30 : 0, s > 0 ? 0.34 : -0.04, -0.62);
      T.rate = 5.5;
    },
    /* ON THE KNEES BESIDE SOMEBODY. o.k 0 = both hands on him, working; 1 = bent
       right over, a hand on his chest and the shoulders going. */
    beside(ch, o) {
      const k = o.k || 0, w = Math.sin(o.t * 5.2 + o.seed * 3) * (1 - k), sob = k * Math.max(0, Math.sin(o.t * 8.2)) * Math.max(0.25, Math.sin(o.t * 0.7 + o.seed * 5)) * 0.07;
      kneel(0.55 + 0.35 * k);
      T.bx = 0.62 + 0.22 * k + w * 0.04 + sob; T.nx = 0.36 + 0.14 * k + sob; T.by = w * 0.06;
      arms(-1.18 + w * 0.16, 0, 0.04, -0.42 - w * 0.16, -1.18 - w * 0.16 - 0.25 * k, 0, -0.04, -0.42 + w * 0.16 - 1.25 * k);
      T.rate = 6;
    },
    /* DIGGING: both hands go down into it, take hold, and throw it out to one
       side with the whole back. o.t runs the stroke: 1.15 s. */
    dig(ch, o) {
      const u = ((o.t / 1.15 + o.seed) % 1), s = (Math.floor(o.t / 1.15 + o.seed) & 1) ? 1 : -1;
      const down = u < 0.45 ? Math.sin(u / 0.45 * PI / 2) : Math.max(0, 1 - (u - 0.45) / 0.25), out = u > 0.45 ? Math.sin((u - 0.45) / 0.55 * PI) : 0;
      kneel(0.38);
      T.bx = 0.55 + 0.42 * down; T.by = s * 0.75 * out; T.nx = 0.30 - 0.15 * out;
      arms(-1.05 - 0.10 * down - 0.35 * out, 0, 0.02, -0.75 + 0.62 * down - 0.25 * out, -1.05 - 0.10 * down - 0.35 * out, 0, -0.02, -0.75 + 0.62 * down - 0.25 * out);
      T.rate = 12;
    },
    /* CAUGHT BY THE LEGS: on his front, up on the elbows, one arm out to whoever
       is coming. o.k = how much he is still fighting it. */
    pinned(ch, o) {
      const k = o.k == null ? 1 : o.k, s = Math.sin(o.t * 2.3 + o.seed * 4), reach = Math.max(0, Math.sin(o.t * 0.9 + o.seed * 7)) * k;
      T.tl = -0.04; T.tr = 0.02; T.kl = 0.10; T.kr = 0.06; T.al = 0.10; T.ar = 0.16;
      T.bx = 1.16 - 0.10 * s * k; T.by = s * 0.08 * k; T.nx = -0.72 - 0.10 * reach;
      arms(-1.42, 0.05, 0.10, -1.25, -1.50 - 1.0 * reach, 0, -0.16, -1.25 + 1.05 * reach);
      T.rate = 6;
    },
    /* LOW IN THE WIND: down on the haunches, one hand on the ground, the other
       arm across the eyes. */
    low(ch, o) {
      const q = Math.sin(o.t * 7.7 + o.seed * 6) * 0.03 * (o.k || 0);
      leg(ch, 0.26, 0.42); T.tl = _t; T.kl = _k; leg(ch, -0.10, 0.40); T.tr = _t; T.kr = _k; T.al = 0.20; T.ar = 0.20;
      T.bx = 0.88 + q; T.bz = q; T.nx = 0.10; T.ny = -0.25;
      arms(-1.05, 0, 0.20, -0.10, -2.05, 0.95, 0.10, -1.75);
      T.rate = 9;
    },
    /* REACHING DOWN TO SOMEBODY in the water, one knee on the edge. o.k 0..1 =
       how far he has pulled him up. */
    reach(ch, o) {
      const k = o.k || 0;
      leg(ch, 0.42, 0.60); T.tl = _t; T.kl = _k; T.tr = 0.10; T.kr = 1.48; T.al = 0.14; T.ar = 0.10;
      T.bx = 1.02 - 1.00 * k; T.nx = -0.10 + 0.25 * k;
      arms(-1.55 + 0.25 * k, 0, 0.02, -0.12 - 1.1 * k, -1.62 + 0.25 * k, 0, -0.02, -0.06 - 1.1 * k);
      T.rate = 9;
    },
    // the sheet goes over him: from the knees, both hands out and along
    drape(ch, o) {
      const k = o.k || 0;
      kneel(0.40 - 0.2 * Math.sin(k * PI));
      T.bx = 0.42 + 0.42 * k; T.by = -0.35 + 0.70 * k; T.nx = 0.38;
      arms(-1.30 - 0.25 * Math.sin(k * PI), 0, 0.10, -0.50 + 0.35 * k, -1.30 - 0.25 * Math.sin(k * PI), 0, -0.10, -0.50 + 0.35 * k);
      T.rate = 7;
    },
    /* GETTING UP: one foot under him, a hand on that knee, and he pushes. o.k
       0..1; the last third is standing. */
    rise(ch, o) {
      const k = o.k || 0, u = Math.min(1, k / 0.5), v = Math.max(0, (k - 0.45) / 0.55);
      const h = 0.62 + (hipOf(ch) - 0.03 - 0.62) * v * v * (3 - 2 * v);
      leg(ch, 0.34 * (1 - v), h); T.tl = _t; T.kl = _k;
      leg(ch, -0.40 * (1 - v), v > 0 ? h : 0.60); T.tr = _t; T.kr = Math.max(_k, 1.45 * (1 - v) * u); T.al = T.ar = 0.08;
      T.bx = 0.62 * (1 - v); T.nx = 0.10 * (1 - v);
      arms(-0.92 * (1 - v), 0, 0.02, -0.55 * (1 - v), -0.30 * (1 - v), 0, -0.10, -0.30 * (1 - v));
      T.rate = 9;
    },
    // sat back on nothing, spent: the forearms on the knees, the chin down
    spent(ch, o) {
      const br = Math.sin(o.t * 2.6 + o.seed * 6);
      leg(ch, 0.82, 0.13); T.tl = _t; T.kl = _k; leg(ch, 0.60, 0.13); T.tr = _t; T.kr = _k; T.al = 0.24; T.ar = 0.20;
      T.bx = 0.24 + br * 0.035; T.nx = 0.42 + br * 0.03; T.nz = 0.08; T.ny = (o.look || 0);
      arms(-0.72, 0, 0.10, -0.70, -0.78, 0, -0.08, -0.66);
      T.rate = 4.5;
    },
  };

  const IDLE = Object.freeze({});
  const OWN = { own: true };
  function bodyPose(ch, name, dt, o) {
    const f = W[name];
    if (!f || !ch || !ch.parts || !ch.body || !ch.model) return false;
    o = o || IDLE;
    if (ch.riding !== OWN) { ch.riding = OWN; ch.pose = null; }
    blank(); f(ch, o); apply(ch, dt, o);
    CBZ.animChar(ch, o.speed || 0, dt);
    if ((o.lh || o.rh) && CBZ.charArmTo) {
      const k = 1 - Math.exp(-12 * dt);
      if (o.lh) CBZ.charArmTo(ch, o.lh, "l", k);
      if (o.rh) CBZ.charArmTo(ch, o.rh, "r", k);
    }
    return true;
  }
  bodyPose.on = function (ch) { return !!ch && ch.riding === OWN; };
  bodyPose.release = function (ch) { if (ch && ch.riding === OWN) { ch.riding = null; ch._seatSunk = 1; } };
  // (a rig going back in the closet, or handed to the fall: nothing of the pose left on it)
  bodyPose.wipe = function (ch) { if (!ch) return; if (ch.riding === OWN) ch.riding = null; if (ch._seatSunk && ch.model) { ch.model.position.y = 0; ch.model.position.z = 0; ch._seatSunk = 0; } };
  bodyPose.names = Object.keys(W);
  CBZ.bodyPose = bodyPose;

  // ============================================================
  //  THE ROWS
  // ============================================================
  function el(j, v, r, dt) { if (j) j.rotation.x = damp(j.rotation.x, Math.min(0, v), r, dt); }
  function arm1(ch, side, x, y, z, e, r, dt) {
    const P = ch.parts, J = ch.low || {}, a = side === "l" ? P.la : P.ra;
    if (!a) return;
    turn(a, x, y, z, r, dt); el(side === "l" ? J.la : J.ra, e, r, dt);
  }
  function both(ch, dt, r, lx, ly, lz, le, rx, ry, rz, re) { arm1(ch, "l", lx, ly, lz, le, r, dt); arm1(ch, "r", rx, ry, rz, re, r, dt); }
  // the trunk over legs that go on: forward, to a side, and the head
  function trunk(ch, dt, fwd, side, nod, look) {
    const B = ch.body; if (!B) return;
    ch.lean = damp(ch.lean || 0, fwd, 9, dt); ch.sway = damp(ch.sway || 0, side || 0, 9, dt);
    B.rotation.x = ch.lean; B.rotation.z = ch.sway;
    if (ch.neck) { ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, nod || 0, 10, dt); if (look != null) ch.neck.rotation.y = damp(ch.neck.rotation.y || 0, look, 8, dt); }
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
  }
  const clockOf = (ch, dt) => (ch._svT = (ch._svT || 0) + dt);
  function reach(ch, side, k, dt) { const p = side === "l" ? ch._svL : ch._svR; if (p && CBZ.charArmTo) CBZ.charArmTo(ch, p, side, 1 - Math.exp(-(k || 14) * dt)); return !!p; }

  // COLD: the arms wrapped round himself, the shoulders up, the chin in, and a shiver that comes in runs
  R.svCold = function (ch, dt) {
    const t = clockOf(ch, dt), k = ch._svK == null ? 0.6 : ch._svK, run = Math.max(0, Math.sin(t * 0.9 + (ch._svP || 0))) * k, q = Math.sin(t * 29) * 0.03 * run;
    both(ch, dt, 14, -0.78 + q, 0, -0.42, -1.72, -0.86 - q, 0, 0.46, -1.60);
    trunk(ch, dt, 0.20 + 0.16 * k + q, q * 0.6, 0.30 + 0.12 * k);
  };
  /* INTO THE WIND: the whole body leaned on it, whichever side it comes from
     (ch._svWf / _svWs: the wind along and across him, + = from behind / pushing
     him to his left), one forearm up in front of the eyes. */
  R.svWind = function (ch, dt) {
    const t = clockOf(ch, dt), k = ch._svK || 0, f = ch._svWf || 0, s = ch._svWs || 0, q = Math.sin(t * 6.1 + (ch._svP || 0)) * 0.05 * k;
    arm1(ch, "r", -1.95 + q, 0.85, 0.05, -1.75, 11, dt);
    arm1(ch, "l", -0.35 - 0.25 * k + q, 0, 0.42 + 0.35 * k, -0.55, 9, dt);
    trunk(ch, dt, -f * (0.16 + 0.42 * k) + 0.06 + q, s * (0.10 + 0.30 * k), 0.22, 0.15);
  };
  // THINGS ARE COMING DOWN: running or standing bent, both forearms over the skull
  R.svDuck = function (ch, dt, speed) {
    const t = clockOf(ch, dt), q = Math.sin(t * 11 + (ch._svP || 0)) * 0.05;
    both(ch, dt, 15, -2.38 + q, 0.2, -0.86, -1.25, -2.38 - q, -0.2, 0.86, -1.25);
    trunk(ch, dt, speed > 0.3 ? 0.46 : 0.62, 0, 0.30);
  };
  // IN THE PRESS AT A DOOR: the forearms up between him and the back in front
  R.svPress = function (ch, dt) {
    const t = clockOf(ch, dt), q = Math.sin(t * 4.2 + (ch._svP || 0));
    both(ch, dt, 12, -1.02, -0.18, 0.12, -1.55 + q * 0.08, -1.10, 0.18, -0.12, -1.48 - q * 0.08);
    trunk(ch, dt, 0.16 + q * 0.05, q * 0.05, -0.16, q * 0.35);
  };
  // LOOK: the arm out at it (ch._svR a world point), the body turned with it
  R.svPoint = function (ch, dt) {
    clockOf(ch, dt);
    if (!reach(ch, "r", 9, dt)) arm1(ch, "r", -1.50, 0, -0.10, -0.08, 9, dt);
    arm1(ch, "l", -0.12, 0, 0.10, -0.25, 7, dt);
    trunk(ch, dt, 0.02, 0, -0.08);
  };
  // CALLING A NAME: the hands round the mouth, the breath behind it
  R.svCall = function (ch, dt) {
    const t = clockOf(ch, dt), u = (t * 0.55 + (ch._svP || 0) * 0.16) % 1, k = u < 0.5 ? Math.sin(u / 0.5 * PI) : 0;
    both(ch, dt, 10, -1.32 - 0.18 * k, -0.42, 0.30 - 0.45 * k, -2.12, -1.32 - 0.18 * k, 0.42, -0.30 + 0.45 * k, -2.12);
    trunk(ch, dt, -0.03 + 0.14 * k, 0, -0.12 - 0.10 * k, Math.sin(t * 0.7) * 0.5);
  };
  // OVER HERE: one arm right up and swung, come on
  R.svWave = function (ch, dt) {
    const t = clockOf(ch, dt), s = Math.sin(t * 7.4 + (ch._svP || 0));
    arm1(ch, "r", -2.75, 0, -0.30 + s * 0.34, -0.45 - s * 0.30, 13, dt);
    arm1(ch, "l", -0.20, 0, 0.16, -0.35, 7, dt);
    trunk(ch, dt, 0.02, s * 0.04, -0.10);
  };
  // HAND IN HAND: the hand is where the other one's hand is (ch._svL / _svR)
  // (the free one swings with the stride: sin(phase) > 0 is his right arm forward)
  R.svHandL = function (ch, dt, speed) { reach(ch, "l", 16, dt); const m = Math.min(1, (speed || 0) / 1.6); arm1(ch, "r", -0.04 - Math.sin(ch.phase || 0) * 0.34 * m, 0, -0.08, -0.22 - 0.5 * Math.max(0, m * ((speed || 0) - 2.5) / 2), 12, dt); };
  R.svHandR = function (ch, dt, speed) { reach(ch, "r", 16, dt); if (!(speed > 0.2)) arm1(ch, "l", -0.04, 0, 0.08, -0.22, 8, dt); };
  // the crook of the arm over nose and mouth, and he keeps going (poses.js sleeve lets go when he walks)
  R.svSleeve = function (ch, dt, speed) { if (R.sleeve) R.sleeve(ch, dt, speed); };
  /* HELD UP: his arm is over the other's shoulders and his weight is on it. L / R =
     the side the other one is on. The trunk hangs to that side, the head is down. */
  function lean(side) {
    const s = side === "l" ? 1 : -1;
    return function (ch, dt) {
      const t = clockOf(ch, dt), q = Math.sin(t * 5.0);
      if (!reach(ch, side, 16, dt)) arm1(ch, side, -1.2, 0, 1.2 * s, -0.4, 12, dt);
      arm1(ch, side === "l" ? "r" : "l", -0.42, 0, 0.36 * s, -1.25, 8, dt);
      trunk(ch, dt, 0.24 + q * 0.02, -0.16 * s, 0.34, 0.12 * s);
    };
  }
  R.svLeanL = lean("l"); R.svLeanR = lean("r");
  // HOLDING HIM UP: one arm round his back, the other hand on the wrist that is over the shoulder
  function hold(side) {
    const s = side === "l" ? 1 : -1, off = side === "l" ? "r" : "l";
    return function (ch, dt) {
      if (!reach(ch, side, 16, dt)) arm1(ch, side, -0.5, 0, 0.5 * s, -0.6, 12, dt);
      if (!reach(ch, off, 14, dt)) arm1(ch, off, -1.30, 0, 0.30 * s, -1.80, 10, dt);
      trunk(ch, dt, 0.16, 0.10 * s, 0.04, 0.30 * s);
    };
  }
  R.svHoldL = hold("l"); R.svHoldR = hold("r");
  // FILMING IT: the phone up in front of the eyes, following the thing
  R.svFilm = function (ch, dt) {
    const t = clockOf(ch, dt);
    const H = CBZ.human && CBZ.human.phoneHold;
    if (!H || H(ch, "film", { arm: "r", k: Math.min(1, dt * 9) }) == null) arm1(ch, "r", -1.55, 0, 0.10, -0.55, 8, dt);
    arm1(ch, "l", -0.95 + Math.sin(t * 0.8) * 0.05, 0, -0.10, -1.45, 6, dt);
    trunk(ch, dt, -0.02, Math.sin(t * 0.6) * 0.03, -0.04);
  };
  /* HOLDING ON TO EACH OTHER: both arms round (ch._svL / _svR on the other's back),
     the head down on the shoulder, and rocking. */
  R.svHug = function (ch, dt) {
    const t = clockOf(ch, dt), q = Math.sin(t * 1.7 + (ch._svP || 0));
    if (!reach(ch, "l", 10, dt)) arm1(ch, "l", -1.35, 0, -0.30, -0.95, 9, dt);
    if (!reach(ch, "r", 10, dt)) arm1(ch, "r", -1.35, 0, 0.30, -0.95, 9, dt);
    trunk(ch, dt, 0.10 + q * 0.015, q * 0.035, 0.34, ch._svP > 3 ? 0.45 : -0.45);
  };
  for (const k of ["svCold", "svWind", "svDuck", "svPress", "svSleeve", "svHandL", "svHandR", "svLeanL", "svLeanR", "svHoldL", "svHoldR", "svHug", "svWave", "svCall"]) { R[k].carry = true; R[k].twist = true; }
  R.svPoint.twist = R.svFilm.twist = true;
  R.svHandR.oneArm = "r";                                           // (the left one swings on)
})();
