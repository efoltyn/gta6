/* ============================================================
   entities/survivorposes.js: WHAT A BODY DOES IN A DISASTER.

   Two kinds of pose, both on the one rig (entities/character.js):

   ROWS (CBZ.charPoses, the shared table): arms and lean over legs that go on
   walking (sv...). The walk writes the trunk after a row has run, so what a row
   wants of the back, and every hand that is ON something, is done afterwards:
   CBZ.bodyPose.finish(ch, dt), called right behind CBZ.animChar.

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

   A HAND THAT TOUCHES SOMETHING IS THERE. The palms on the back of the neck,
   the shins, the bad knee, the floor: a pose names the place (hand()) in the
   frame of the thing it is on, and the arm is solved to it, for every build.

     CBZ.bodyPose(ch, name, dt, o)   one step of a whole-body pose. o: { speed,
                                     rate, seed, t, k, side, lh, rh } (lh / rh:
                                     world points the hands are on)
     CBZ.bodyPose.release(ch)        hand the body back to the walk
     CBZ.bodyPose.on(ch)             is one on
     CBZ.bodyPose.finish(ch, dt)     the back and the hands of a row
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const damp = CBZ.damp || function (a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); };
  const R = CBZ.charPoses || (CBZ.charPoses = {});
  const PI = Math.PI;

  // ---- the target frame: one record, filled by the pose, spent by apply() ----
  // (the rig's `ll` hangs at -x and `rl` at +x; `la` is the arm at +x, `ra` the one at -x)
  const L = { x: 0, y: 0, z: 0, e: 0 }, A = { x: 0, y: 0, z: 0, e: 0 };
  const T = { bx: 0, by: 0, bz: 0, nx: 0, ny: 0, nz: 0, tl: 0, tr: 0, kl: 0, kr: 0, al: 0, ar: 0, yl: 0, yr: 0, rate: 8 };
  // where the hand at +x (HL) and the one at -x (HR) are, when they are on something. f: the frame
  const HL = { f: 0, x: 0, y: 0, z: 0, ex: 0, ey: 0, ez: 0 }, HR = { f: 0, x: 0, y: 0, z: 0, ex: 0, ey: 0, ez: 0 };
  const NONE = 0, BODY = 1, HEAD = 2, KNEEL = 3, KNEER = 4, FLOOR = 5, THIGHL = 6, THIGHR = 7, ELSE = 9;      // (KNEEL / THIGHL: the leg at -x; ELSE: that arm is somebody else's work)
  function hand(H, f, x, y, z, ex, ey, ez) { H.f = f; H.x = x; H.y = y; H.z = z; H.ex = ex || 0; H.ey = ey || 0; H.ez = ez || 0; }
  function blank() {
    T.bx = T.by = T.bz = T.nx = T.ny = T.nz = 0;
    T.tl = T.tr = T.kl = T.kr = T.al = T.ar = T.yl = T.yr = 0;
    L.x = L.y = L.z = L.e = A.x = A.y = A.z = A.e = 0;
    HL.f = HR.f = NONE;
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
  function armBy(part, low, q, r, dt) {
    if (!part) return;
    turn(part, q.x, q.y, q.z, r, dt);
    part.position.z = damp(part.position.z, part.userData._armRestZ || 0, r, dt);      // (the shoulder that went out with a reach comes back)
    if (low) low.rotation.x = damp(low.rotation.x, Math.min(0, q.e), r, dt);
  }
  function apply(ch, dt, o) {
    const P = ch.parts, J = ch.low || {}, B = ch.body, r = o && o.rate || T.rate;
    // the hip compensation comes off, the joints are written, the walk's own lock puts it back
    B.position.x -= ch._hipCompX || 0; B.position.y -= ch._hipCompY || 0; B.position.z -= ch._hipCompZ || 0;
    ch._hipCompX = ch._hipCompY = ch._hipCompZ = 0;
    B.position.x = damp(B.position.x, 0, r, dt); B.position.y = ch.bob = damp(B.position.y, 0, r, dt); B.position.z = damp(B.position.z, 0, r, dt);
    turn(B, T.bx, T.by, T.bz, r, dt);
    ch.lean = B.rotation.x; ch.sway = B.rotation.z;
    if (ch.neck) turn(ch.neck, T.nx, T.ny, T.nz, r, dt);
    if (!HL.f && !(o && o.lh)) armBy(P.la, J.la, L, r * 1.25, dt);
    if (!HR.f && !(o && o.rh)) armBy(P.ra, J.ra, A, r * 1.25, dt);
    if (P.ll) { turn(P.ll, -T.tl, -T.yl, -T.al, r, dt); if (J.ll) J.ll.rotation.x = damp(J.ll.rotation.x, Math.max(0, T.kl), r, dt); }
    if (P.rl) { turn(P.rl, -T.tr, T.yr, T.ar, r, dt); if (J.rl) J.rl.rotation.x = damp(J.rl.rotation.x, Math.max(0, T.kr), r, dt); }
    if (ch.model) { ch.model.position.y = -(hipOf(ch) - Math.min(hipOf(ch), under(ch))) * scaleOf(ch) + (o && o.lift || 0); ch._seatSunk = 1; }
  }
  // ---- the hand on the thing ----
  const _p = new THREE.Vector3(), _e = new THREE.Vector3(), _q = new THREE.Quaternion();
  function touch(ch, H, side, k) {
    if (H.f === ELSE) return;
    const J = ch.low || {}, P = ch.parts;
    const n = H.f === BODY ? ch.body : H.f === HEAD ? ch.head : H.f === KNEEL ? J.ll : H.f === KNEER ? J.rl : H.f === THIGHL ? P.ll : H.f === THIGHR ? P.rl : ch.group;
    if (!n) return;
    n.updateWorldMatrix(true, false);
    _p.set(H.x, H.y, H.z); n.localToWorld(_p);
    const S = CBZ.charArmTo;
    if (!S) return;
    if (S.wrist && (H.ex || H.ey || H.ez)) own(ch, H, side, k, S); else S(ch, _p, side, k);
  }
  /* A HAND ON HIS OWN BODY IS IN THE SAME PLACE EVERY FRAME. The exact arm
     (charArmTo.wrist: the crease on the spot, the elbow walked round until it is
     out of his chest) costs a third of a millisecond, and a blizzard has ninety
     people with their arms round themselves. So it is worked out now and then,
     six arms a frame at most between all of them, kept on him, and eased to; the
     first one starts from what the last of his build found. */
  const BOOK = new Map(), _sq = new THREE.Quaternion();
  let stamp = -1, left = 0, solved = 0;
  const memo = () => ({ f: -1, x: 0, y: 0, z: 0, has: false, wait: 0, n: 0, q: new THREE.Quaternion(), pz: 0, e: 0, at: 0 });
  function own(ch, H, side, k, S) {
    const part = side === "l" ? ch.parts.la : ch.parts.ra, low = part && part.userData.low;
    if (!low) return;
    const mem = ch._svMem || (ch._svMem = { l: memo(), r: memo() }), M = mem[side], now = CBZ.now || 0;
    if (M.f !== H.f || Math.abs(M.x - H.x) + Math.abs(M.y - H.y) + Math.abs(M.z - H.z) > 0.09) {
      M.f = H.f; M.x = H.x; M.y = H.y; M.z = H.z; M.n = 0; M.wait = 0;
      M.key = Math.round((ch.profile && ch.profile.armUp || 0) * 1000) + side + H.f + "," + Math.round(H.x * 20) + "," + Math.round(H.y * 20) + "," + Math.round(H.z * 20);
      const B = BOOK.get(M.key); M.has = !!B;
      if (B) { M.q.copy(B.q); M.pz = B.pz; M.e = B.e; }
    }
    if (now !== stamp) { stamp = now; left = 6; }
    M.wait -= Math.min(200, Math.abs(now - M.at)); M.at = now;
    if (M.wait <= 0 && (left > 0 || !M.has)) {
      left--; solved++;
      ch.body.updateWorldMatrix(true, false); ch.body.getWorldQuaternion(_q); _e.set(H.ex, H.ey, H.ez).applyQuaternion(_q);
      _sq.copy(part.quaternion); const pz = part.position.z, x = low.rotation.x, y = low.rotation.y, z = low.rotation.z;
      if (S.wrist(ch, _p, side, _e, 1) != null) {
        M.q.copy(part.quaternion); M.pz = part.position.z; M.e = low.rotation.x; M.has = true;
        // (settled into it: once a second will do. On his way down into it the back is still moving)
        if (++M.n > 6) { M.wait = 800 + 500 * ((ch._svP || 0) % 1); let B = BOOK.get(M.key); if (!B) { if (BOOK.size > 200) BOOK.clear(); BOOK.set(M.key, B = { q: new THREE.Quaternion() }); } B.q.copy(M.q); B.pz = M.pz; B.e = M.e; } else M.wait = 90;
      }
      part.quaternion.copy(_sq); part.position.z = pz; low.rotation.set(x, y, z);
    }
    if (!M.has) return;
    part.quaternion.slerp(M.q, k); part.position.z += (M.pz - part.position.z) * k;
    low.rotation.set(low.rotation.x + (M.e - low.rotation.x) * k, low.rotation.y * (1 - k), low.rotation.z * (1 - k));
  }

  // ---- the poses --------------------------------------------------------------
  const KNEEL_T = 0.18;                                          // the thighs of somebody up on his knees
  function kneel(fold) {                                          // fold 0 = up on the knees, 1 = sat back on the heels
    const t = KNEEL_T + fold * 1.0;
    T.tl = T.tr = t; T.kl = T.kr = Math.min(2.72, t + 1.50); T.al = T.ar = 0.14;
  }
  // both hands clasped on the back of the neck, the forearms along the face, the elbows forward
  function nape(up) { hand(HL, HEAD, 0.13, 0.02 + (up || 0), -0.16, 0.30, 0.10, 1); hand(HR, HEAD, -0.13, 0.05 + (up || 0), -0.20, -0.30, 0.10, 1); }
  const W = {
    /* DROP, COVER, HOLD ON: down on the knees and folded over them, the head
       tucked, the hands clasped over the back of the neck. o.k (how hard the
       ground shakes) goes through the whole back. */
    cover(ch, o) {
      const q = Math.sin(o.t * 31 + o.seed * 9) * 0.03 * (o.k || 0);
      kneel(1.05);
      T.bx = 1.42 + q; T.bz = q * 0.8; T.nx = 0.55;
      nape(q * 0.4);
      T.rate = 10;
    },
    // the same, one hand on the leg of the table he is under (o.lh / o.rh is on it) and his eyes open
    coverHold(ch, o) { W.cover(ch, o); T.bx = 1.18 + Math.sin(o.t * 31 + o.seed * 9) * 0.03 * (o.k || 0); T.nx = 0.10; T.ny = o.look || 0; },
    /* HANDS AND KNEES, under the smoke. The hand and the knee of opposite sides
       go together; a hand stands on the floor while the body goes over it. */
    crawl(ch, o) {
      const p = ch.profile, a = (p && p.legUp) || 0.6, s = scaleOf(ch), arm = ((p && p.armUp) || 0.46) + ((p && p.armLo) || 0.57) + 0.02, tor = ((p && p.torsoH) || 0.9) - 0.16;
      const w = o.phase || 0, sn = Math.sin(w), cs = Math.cos(w), go = Math.min(1, (o.speed || 0) / 0.35);
      const tl = 0.10 + sn * 0.34 * go, tr = 0.10 - sn * 0.34 * go;
      T.tl = tl; T.tr = tr; T.kl = tl + 1.50 + Math.max(0, cs) * 0.16 * go; T.kr = tr + 1.50 + Math.max(0, -cs) * 0.16 * go;
      T.al = T.ar = 0.08;
      const hip = a * Math.cos(Math.min(Math.abs(tl), Math.abs(tr))) + 0.085, cough = (o.k || 0) * Math.max(0, Math.sin(o.t * 9)) * 0.12;
      T.bx = Math.acos(Math.max(0.05, Math.min(0.85, (arm * 0.93 - hip) / tor))) + cough;
      T.by = sn * 0.10 * go; T.bz = cs * 0.05 * go; T.nx = -0.62 + cough * 3;
      const z = (Math.sin(T.bx) * tor + 0.06) * s, up = 0.055;
      // (the arm at +x goes with the leg at -x)
      hand(HL, FLOOR, 0.15, up + Math.max(0, cs) * 0.09 * go, z + sn * 0.155 * go); hand(HR, FLOOR, -0.15, up + Math.max(0, -cs) * 0.09 * go, z - sn * 0.155 * go);
      T.rate = 13;
    },
    /* ROUND A TREE OR A POLE. The hands are put on the far side of it (lh, rh);
       the cheek is against it, one leg is braced behind. o.k = how hard he is
       being pulled: the hips go out from under him. */
    cling(ch, o) {
      const k = o.k || 0, q = Math.sin(o.t * 5.3 + o.seed * 7) * 0.05 * k;
      leg(ch, 0.10 - 0.10 * k, hipOf(ch) - 0.10 - 0.10 * k); T.tl = _t; T.kl = _k;
      leg(ch, -0.34 - 0.22 * k, hipOf(ch) - 0.12 - 0.12 * k); T.tr = _t; T.kr = _k;
      T.al = 0.14; T.ar = 0.16;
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
      const br = Math.sin(o.t * 1.5 + o.seed * 6), sob = o.k ? Math.max(0, Math.sin(o.t * 7.5)) * Math.max(0, Math.sin(o.t * 0.9 + o.seed * 5)) * 0.05 * o.k : 0;
      leg(ch, 0.66, 0.13); T.tl = _t; T.kl = _k; leg(ch, 0.60, 0.13); T.tr = _t; T.kr = _k; T.al = T.ar = 0.10;
      T.bx = 0.58 + br * 0.018 + sob; T.nx = 0.46 + sob * 2;
      hand(HL, HEAD, 0.21, 0.10, 0.17, 0.12, -1, 0.42); hand(HR, HEAD, -0.21, 0.12, 0.15, -0.12, -1, 0.42);
      T.rate = 5;
    },
    // sat, the knees pulled in and the arms round them, one wrist in the other hand; o.k = shivering
    knees(ch, o) {
      const k = o.k || 0, sh = Math.sin(o.t * 26 + o.seed * 8) * 0.018 * k, br = Math.sin(o.t * 1.4 + o.seed * 6) * 0.02;
      leg(ch, 0.50, 0.13); T.tl = T.tr = _t; T.kl = T.kr = _k; T.al = T.ar = -0.02;
      T.bx = 0.46 + br + sh + 0.12 * k; T.bz = sh; T.nx = 0.26 + 0.22 * k + br; T.ny = (o.look || 0);
      hand(HL, KNEER, -0.09, -0.24 + 0.05 * k, 0.17, 1, 0.1, -0.7); hand(HR, KNEEL, 0.07, -0.30 + 0.05 * k, 0.20, -1, 0.1, -0.7);
      T.rate = 5;
    },
    /* SAT, one leg out in front of him and both hands round the knee of it.
       o.side: which leg (the rig's own word, ch.legHurt.side: 1 = the one at +x). He rocks over it. */
    hurt(ch, o) {
      const s = o.side < 0 ? -1 : 1, rock = Math.sin(o.t * 2.1 + o.seed * 5) * 0.06, wince = Math.max(0, Math.sin(o.t * 0.8 + o.seed * 9) - 0.75) * 0.5;
      leg(ch, 1.10, 0.12); const st = _t, sk = _k; leg(ch, 0.60, 0.13);
      if (s > 0) { T.tr = st; T.kr = sk; T.tl = _t; T.kl = _k; } else { T.tl = st; T.kl = sk; T.tr = _t; T.kr = _k; }
      T.al = s > 0 ? 0.34 : 0.05; T.ar = s > 0 ? 0.05 : 0.34;
      T.bx = 0.50 + rock + wince; T.by = -s * 0.10; T.nx = 0.24 + wince; T.ny = (o.look || 0);
      hand(HL, s > 0 ? KNEER : KNEEL, 0.13, 0.12, 0.06, 0.7, 0.5, -0.8); hand(HR, s > 0 ? KNEER : KNEEL, -0.13, -0.02, 0.07, -0.7, 0.5, -0.8);
      T.rate = 5.5;
    },
    /* ON THE KNEES BESIDE SOMEBODY. o.k 0 = both hands on him, working; 1 = bent
       right over, a hand on his chest and the shoulders going. (lh / rh: where on him) */
    beside(ch, o) {
      const k = o.k || 0, w = Math.sin(o.t * 5.2 + o.seed * 3) * (1 - k), sob = k * Math.max(0, Math.sin(o.t * 8.2)) * Math.max(0.25, Math.sin(o.t * 0.7 + o.seed * 5)) * 0.07;
      kneel(0.75 + 0.25 * k);
      T.bx = 0.66 + 0.30 * k + w * 0.04 + sob; T.nx = 0.36 + 0.14 * k + sob; T.by = w * 0.06;
      hand(HL, FLOOR, 0.10, 0.20 + w * 0.03, 0.52 - w * 0.03);
      if (k > 0.5) hand(HR, HEAD, -0.13, 0.12, 0.24, -0.3, -1, 0.5); else hand(HR, FLOOR, -0.10, 0.20 - w * 0.03, 0.52 + w * 0.03);
      T.rate = 6;
    },
    /* DIGGING: both hands go down into it, take hold, and throw it out to one
       side with the whole back. o.t runs the stroke: 1.15 s. */
    dig(ch, o) {
      const n = o.t / 1.15 + o.seed, u = n % 1, s = (Math.floor(n) & 1) ? 1 : -1;
      const down = u < 0.45 ? Math.sin(u / 0.45 * PI / 2) : Math.max(0, 1 - (u - 0.45) / 0.25), out = u > 0.45 ? Math.sin((u - 0.45) / 0.55 * PI) : 0;
      kneel(0.45 - 0.15 * down);
      T.bx = 0.62 + 0.40 * down; T.by = s * 0.75 * out; T.nx = 0.30 - 0.15 * out;
      const x = s * 0.44 * out, y = 0.46 - 0.20 * down + 0.16 * out, z = 0.50 + 0.10 * down - 0.10 * out;
      hand(HL, FLOOR, x + 0.12, y, z); hand(HR, FLOOR, x - 0.12, y, z);
      T.rate = 12;
    },
    /* CAUGHT BY THE LEGS: on his front, up on the elbows, one arm out to whoever
       is coming. o.k = how much he is still fighting it. */
    pinned(ch, o) {
      const k = o.k == null ? 1 : o.k, s = Math.sin(o.t * 2.3 + o.seed * 4), reach = Math.max(0, Math.sin(o.t * 0.9 + o.seed * 7)) * k;
      T.tl = -1.47 + s * 0.03 * k; T.tr = -1.52 - s * 0.03 * k; T.kl = 0.04; T.kr = 0.05; T.al = 0.12; T.ar = 0.20;
      T.bx = 1.30 - 0.06 * s * k; T.by = s * 0.08 * k; T.nx = -0.72 - 0.10 * reach;
      arms(-1.42, 0.05, 0.10, -1.25, -1.50 - 1.0 * reach, 0, -0.16, -1.25 + 1.05 * reach);
      T.rate = 6;
    },
    /* LOW IN THE WIND: down on the haunches, one hand on the ground, the other
       arm across the eyes. */
    low(ch, o) {
      const q = Math.sin(o.t * 7.7 + o.seed * 6) * 0.03 * (o.k || 0);
      leg(ch, 0.26, 0.42); T.tl = _t; T.kl = _k; leg(ch, -0.10, 0.40); T.tr = _t; T.kr = _k; T.al = 0.20; T.ar = 0.20;
      T.bx = 0.88 + q; T.bz = q; T.nx = 0.10; T.ny = -0.25;
      hand(HL, FLOOR, 0.24, 0.10, 0.44);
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
    // the sheet goes over him: from the knees, both hands out and along (o.rh / o.lh: the hem of it)
    drape(ch, o) {
      const k = o.k || 0;
      kneel(0.45 - 0.2 * Math.sin(k * PI));
      T.bx = 0.46 + 0.42 * k; T.by = -0.35 + 0.70 * k; T.nx = 0.38;
      const x = 0.34 - 0.68 * k, y = 0.40 + 0.16 * Math.sin(k * PI) - 0.10 * k;
      hand(HL, FLOOR, x + 0.16, y, 0.52); hand(HR, FLOOR, x - 0.16, y, 0.52);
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
      if (v < 0.6) hand(HR, KNEEL, 0, 0.10, 0.10, -0.7, 0.7, -0.5);
      arms(-0.92 * (1 - v), 0, 0.10, -0.55 * (1 - v), -0.30 * (1 - v), 0, -0.10, -0.30 * (1 - v));
      T.rate = 9;
    },
    // sat back on nothing, spent: the forearms on the knees, the hands hanging, the chin down
    spent(ch, o) {
      const br = Math.sin(o.t * 2.6 + o.seed * 6);
      leg(ch, 0.82, 0.13); T.tl = _t; T.kl = _k; leg(ch, 0.60, 0.13); T.tr = _t; T.kr = _k; T.al = 0.20; T.ar = 0.16;
      T.bx = 0.34 + br * 0.035; T.nx = 0.36 + br * 0.03; T.nz = 0.08; T.ny = (o.look || 0);
      hand(HL, KNEER, 0.02, -0.05, 0.24, 0.35, 0.5, -1); hand(HR, KNEEL, 0, 0.02, 0.26, -0.35, 0.5, -1);
      T.rate = 4.5;
    },
    /* SAT CLOSE TO SOMEBODY, an arm round the shoulders (that hand is o.lh or
       o.rh), leaned in to them, the other hand on their arm. o.side: +1 they
       are at his +x. */
    comfort(ch, o) {
      const s = o.side < 0 ? -1 : 1, rock = Math.sin(o.t * 1.3 + o.seed * 4) * 0.025;
      leg(ch, 0.74, 0.13); T.tl = _t; T.kl = _k; leg(ch, 0.62, 0.13); T.tr = _t; T.kr = _k; T.al = T.ar = 0.10;
      T.bx = 0.34 + rock; T.bz = -s * (0.13 + rock); T.by = s * 0.22; T.nx = 0.24; T.ny = s * 0.55; T.nz = -s * 0.10;
      if (s > 0) hand(HR, KNEER, 0.10, 0.06, 0.18, -0.6, 0.4, -0.8); else hand(HL, KNEEL, -0.10, 0.06, 0.18, 0.6, 0.4, -0.8);
      T.rate = 5;
    },
    // sat with a phone at the ear, the other arm round the knees (CBZ.human.phoneHold has that hand)
    phone(ch, o) {
      const br = Math.sin(o.t * 1.5 + o.seed * 6);
      leg(ch, 0.62, 0.13); T.tl = _t; T.kl = _k; leg(ch, 0.70, 0.13); T.tr = _t; T.kr = _k; T.al = T.ar = 0.08;
      T.bx = 0.36 + br * 0.02; T.nx = 0.30 + br * 0.03; T.ny = -0.12 + Math.sin(o.t * 0.5 + o.seed) * 0.15;
      hand(HL, KNEER, -0.04, -0.10, 0.20, 0.8, 0.2, -0.7); HR.f = ELSE;
      T.rate = 5;
    },
    /* DRAGGED: on his back, pulled along by the wrists (o.lh, o.rh: where they
       are held), the heels trailing, the head hanging. o.k = how far gone he is. */
    dragged(ch, o) {
      const q = Math.sin(o.t * 5.4 + o.seed) * Math.min(1, (o.speed || 0) * 2);
      T.tl = 1.52 + q * 0.03; T.tr = 1.48 - q * 0.03; T.kl = 0.06; T.kr = 0.12; T.al = 0.16; T.ar = 0.20;
      T.bx = -1.16 + q * 0.03; T.bz = q * 0.05; T.nx = -0.16; T.nz = 0.22 + q * 0.12;
      arms(-2.75, 0, 0.10, -0.12, -2.75, 0, -0.10, -0.12);
      T.rate = 7;
    },
  };

  const IDLE = Object.freeze({ t: 0, seed: 0 });
  const OWN = { own: true };
  function bodyPose(ch, name, dt, o) {
    const f = W[name];
    if (!f || !ch || !ch.parts || !ch.body || !ch.model) return false;
    o = o || IDLE;
    if (ch.riding !== OWN) { ch.riding = OWN; ch.pose = null; ch._svLk = 0; }
    blank(); f(ch, o); apply(ch, dt, o);
    CBZ.animChar(ch, o.speed || 0, dt);
    const k = 1 - Math.exp(-Math.max(8, T.rate * 1.5) * dt);
    if (o.lh) { if (CBZ.charArmTo) CBZ.charArmTo(ch, o.lh, "l", k); } else if (HL.f) touch(ch, HL, "l", k);
    if (o.rh) { if (CBZ.charArmTo) CBZ.charArmTo(ch, o.rh, "r", k); } else if (HR.f) touch(ch, HR, "r", k);
    return true;
  }
  bodyPose.on = function (ch) { return !!ch && ch.riding === OWN; };
  bodyPose.release = function (ch) { if (ch && ch.riding === OWN) { ch.riding = null; ch._seatSunk = 1; } };
  // (a rig going back in the closet, or handed to the fall: nothing of the pose left on it)
  bodyPose.wipe = function (ch) {
    if (!ch) return;
    if (ch.riding === OWN) ch.riding = null;
    if (ch._seatSunk && ch.model) { ch.model.position.y = 0; ch.model.position.z = 0; ch._seatSunk = 0; }
    for (const a of [ch.parts && ch.parts.la, ch.parts && ch.parts.ra]) if (a) a.position.z = a.userData._armRestZ || 0;
    ch._svLk = 0;
  };
  bodyPose.names = Object.keys(W);
  bodyPose.audit = () => ({ armsSolved: solved, kept: BOOK.size });
  CBZ.bodyPose = bodyPose;

  // ============================================================
  //  THE ROWS: ARMS[name](ch, dt, speed) writes the arms inside the walk;
  //  BACK[name] says what the trunk and the hands do once the walk is written.
  // ============================================================
  function el(j, v, r, dt) { if (j) j.rotation.x = damp(j.rotation.x, Math.min(0, v), r, dt); }
  function arm1(ch, side, x, y, z, e, r, dt) {
    const P = ch.parts, J = ch.low || {}, a = side === "l" ? P.la : P.ra;
    if (!a) return;
    turn(a, x, y, z, r, dt); a.position.z = damp(a.position.z, a.userData._armRestZ || 0, r, dt); el(side === "l" ? J.la : J.ra, e, r, dt);
  }
  function both(ch, dt, r, lx, ly, lz, le, rx, ry, rz, re) { arm1(ch, "l", lx, ly, lz, le, r, dt); arm1(ch, "r", rx, ry, rz, re, r, dt); }
  // what he does over the walk: a clock of his own, and the wanted trunk
  const clockOf = (ch, dt) => (ch._svT = (ch._svT || 0) + dt);
  const B0 = { f: 0, s: 0, n: 0, y: 0, l: null, r: null };           // forward, to the side (+ = his +x), nod, look; the hands' own work
  const BACK = Object.create(null), ARMS = Object.create(null);
  const beatOf = (ch) => (ch._svT || 0);
  function row(name, armsFn, backFn, o) {
    ARMS[name] = armsFn; BACK[name] = backFn;
    const f = function (ch, dt, speed) { clockOf(ch, dt); armsFn(ch, dt, speed || 0); };
    f.carry = !o || o.carry !== false; f.twist = true;
    if (o && o.oneArm) f.oneArm = o.oneArm;
    R[name] = f;
  }
  function reach(ch, side, r, dt) { const p = side === "l" ? ch._svL : ch._svR; if (p && CBZ.charArmTo) CBZ.charArmTo(ch, p, side, 1 - Math.exp(-(r || 14) * dt)); return !!p; }
  /* THE BACK, AFTER THE WALK. The walk's own lean is still under it: how much of
     the row's is on (ch._svLk) comes in and goes out over a third of a second,
     so nobody straightens up between two frames. */
  function finish(ch, dt) {
    if (!ch || !ch.body || ch.riding) return;
    const f = ch.pose && ch._aa === "held pose" ? BACK[ch.pose] : null;
    if (!f && !(ch._svLk > 0.01)) { ch._svLk = 0; return; }
    const d = Math.min(0.1, dt), k = ch._svLk = damp(ch._svLk || 0, f ? 1 : 0, 9, d);
    if (f) { B0.f = B0.s = B0.n = 0; B0.y = null; B0.l = B0.r = null; f(ch, d, ch._abSpd || 0, B0); ch._svLf = damp(ch._svLf || 0, B0.f, 9, d); ch._svLs = damp(ch._svLs || 0, B0.s, 9, d); ch._svLn = damp(ch._svLn || 0, B0.n, 9, d); ch._svLy = damp(ch._svLy || 0, B0.y || 0, 8, d); }
    const B = ch.body, N = ch.neck;
    B.rotation.x += (ch._svLf - B.rotation.x) * k; B.rotation.z += (-ch._svLs - B.rotation.z) * k;       // (+z turns the head to -x)
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    if (N) { N.rotation.x += (ch._svLn - N.rotation.x) * k; if (!f || B0.y != null) N.rotation.y += (ch._svLy - N.rotation.y) * k; }
    if (f) { if (B0.l) B0.l(ch, d); if (B0.r) B0.r(ch, d); }
  }
  bodyPose.finish = finish;
  const toL = (ch, dt) => { reach(ch, "l", 18, dt); }, toR = (ch, dt) => { reach(ch, "r", 18, dt); };
  const wave = (ch, w, a) => Math.sin(beatOf(ch) * w + (ch._svP || 0)) * a;
  // the hand at a place on his own body (the frames of the whole-body poses)
  function onto(H, side, f, x, y, z, ex, ey, ez) { return function (ch, dt) { hand(H, f, x, y, z, ex, ey, ez); touch(ch, H, side, 1 - Math.exp(-16 * dt)); }; }

  // COLD: the arms wrapped round himself, the shoulders up, the chin in, and a shiver that comes in runs
  const shiver = (ch) => Math.sin(beatOf(ch) * 29) * 0.03 * Math.max(0, Math.sin(beatOf(ch) * 0.9 + (ch._svP || 0))) * (ch._svK == null ? 0.6 : ch._svK);
  const coldL = onto(HL, "l", BODY, -0.14, 1.60, 0.27, 1, -0.55, -0.35), coldR = onto(HR, "r", BODY, 0.12, 1.72, 0.33, -1, -0.55, -0.35);
  row("svCold", function () {}, function (ch, dt, v, o) { const k = ch._svK == null ? 0.6 : ch._svK, q = shiver(ch); o.f = 0.22 + 0.16 * k + q; o.s = q * 0.6; o.n = 0.30 + 0.12 * k; o.l = coldL; o.r = coldR; });
  /* INTO THE WIND: the whole body leaned on it, whichever side it comes from
     (ch._svWf / _svWs: the wind along and across him, + = from behind / pushing
     him to his +x), one forearm up in front of the eyes. */
  row("svWind", function (ch, dt) {
    const k = ch._svK || 0, q = wave(ch, 6.1, 0.05 * k);
    arm1(ch, "r", -1.95 + q, 0.85, 0.05, -1.75, 11, dt); arm1(ch, "l", -0.35 - 0.25 * k + q, 0, 0.42 + 0.35 * k, -0.55, 9, dt);
  }, function (ch, dt, v, o) { const k = ch._svK || 0, f = ch._svWf || 0, s = ch._svWs || 0; o.f = -f * (0.16 + 0.44 * k) + 0.06 + wave(ch, 6.1, 0.05 * k); o.s = -s * (0.10 + 0.32 * k); o.n = 0.22; o.y = 0.15; });
  // THINGS ARE COMING DOWN: bent, both forearms over the skull
  const skullL = onto(HL, "l", HEAD, 0.17, 0.30, 0.02, 0.35, -0.35, 1), skullR = onto(HR, "r", HEAD, -0.17, 0.34, -0.04, -0.35, -0.35, 1);
  row("svDuck", function () {}, function (ch, dt, v, o) { o.f = v > 0.3 ? 0.50 : 0.74; o.n = 0.30 + wave(ch, 11, 0.02); o.l = skullL; o.r = skullR; });
  /* THE SAME, WITH SOMEBODY UNDER THE OTHER ARM: over the head of whoever he is
     with (ch._svL or ch._svR: their far shoulder), and turned over them. */
  const shield = (s) => [function () {}, function (ch, dt, v, o) { o.f = v > 0.3 ? 0.44 : 0.62; o.s = 0.16 * s; o.n = 0.26; o.y = 0.35 * s; if (s > 0) { o.l = toL; o.r = skullR; } else { o.r = toR; o.l = skullL; } }];
  row("svShieldL", ...shield(1)); row("svShieldR", ...shield(-1));
  // IN THE PRESS AT A DOOR: the forearms up between him and the back in front
  row("svPress", function (ch, dt) { const q = wave(ch, 4.2, 1); both(ch, dt, 12, -1.02, -0.18, 0.12, -1.55 + q * 0.08, -1.10, 0.18, -0.12, -1.48 - q * 0.08); }, function (ch, dt, v, o) { const q = wave(ch, 4.2, 1); o.f = 0.16 + q * 0.05; o.s = q * 0.06; o.n = -0.16; o.y = q * 0.35; });
  // LOOK: the arm out at it (ch._svR a world point), the body turned with it
  row("svPoint", function (ch, dt) { if (!ch._svR) arm1(ch, "r", -1.50, 0, -0.10, -0.08, 9, dt); arm1(ch, "l", -0.12, 0, 0.10, -0.25, 7, dt); }, function (ch, dt, v, o) { o.f = 0.02; o.n = -0.08; o.r = pointR; }, { carry: false });
  function pointR(ch, dt) { reach(ch, "r", 9, dt); }
  /* THIS WAY: he knows where, and says so. One arm out at it (ch._svR) beckoning,
     the other hand at his mouth. */
  row("svLead", function (ch, dt) { arm1(ch, "l", -1.38, -0.42, 0.22, -2.10, 10, dt); }, function (ch, dt, v, o) { const q = Math.max(0, wave(ch, 5.2, 1)); o.f = 0.06 + 0.10 * q; o.n = -0.10; o.y = 0.35; o.r = pointR; });
  // CALLING A NAME: the hands round the mouth, the breath behind it
  const callL = onto(HL, "l", HEAD, 0.17, -0.20, 0.31, 0.55, -1, 0.15), callR = onto(HR, "r", HEAD, -0.17, -0.20, 0.31, -0.55, -1, 0.15);
  const shout = (ch) => { const u = (beatOf(ch) * 0.55 + (ch._svP || 0) * 0.16) % 1; return u < 0.5 ? Math.sin(u / 0.5 * PI) : 0; };
  row("svCall", function () {}, function (ch, dt, v, o) { const k = shout(ch); o.f = -0.03 + 0.14 * k; o.n = -0.12 - 0.10 * k; o.y = Math.sin(beatOf(ch) * 0.7) * 0.5; o.l = callL; o.r = callR; });
  // OVER HERE: one arm right up and swung, come on
  row("svWave", function (ch, dt) { const s = wave(ch, 7.4, 1); arm1(ch, "r", -2.75, 0, -0.30 + s * 0.34, -0.45 - s * 0.30, 13, dt); arm1(ch, "l", -0.20, 0, 0.16, -0.35, 7, dt); }, function (ch, dt, v, o) { o.f = 0.02; o.s = wave(ch, 7.4, 0.05); o.n = -0.10; });
  // LOOKING FOR SOMEBODY: a hand over the eyes against the light, the head going slowly from side to side
  const browR = onto(HR, "r", HEAD, -0.27, 0.13, 0.25, -0.8, -0.75, -0.1);
  row("svSearch", function (ch, dt, v) { if (!(v > 0.2)) arm1(ch, "l", -0.06, 0, 0.10, -0.25, 7, dt); }, function (ch, dt, v, o) { o.f = 0.05; o.n = -0.06; o.y = Math.sin(beatOf(ch) * 0.8 + (ch._svP || 0)) * 0.75; o.r = browR; }, { oneArm: "r" });
  // HAND IN HAND: the hand is where the other one's hand is (ch._svL / _svR)
  // (the free one swings with the stride: sin(phase) > 0 is his right arm forward)
  row("svHandL", function (ch, dt, v) { const m = Math.min(1, v / 1.6); arm1(ch, "r", -0.04 - Math.sin(ch.phase || 0) * 0.34 * m, 0, -0.10, -0.22 - 0.5 * Math.max(0, m * (v - 2.5) / 2), 12, dt); }, function (ch, dt, v, o) { o.f = ch.lean || 0; o.s = -(ch.sway || 0); o.l = toL; });
  row("svHandR", function (ch, dt, v) { if (!(v > 0.2)) arm1(ch, "l", -0.04, 0, 0.10, -0.22, 8, dt); }, function (ch, dt, v, o) { o.f = ch.lean || 0; o.s = -(ch.sway || 0); o.r = toR; }, { oneArm: "r" });
  // SMOKE: the crook of the arm over nose and mouth, and he keeps going (poses.js sleeve lets go when he walks)
  row("svSleeve", function (ch, dt) { arm1(ch, "l", -2.07, -1.35, 0.10, -1.86, 11, dt); arm1(ch, "r", -0.42 - Math.max(0, wave(ch, 2.3, 0.3)), 0, -0.22, -0.9, 9, dt); }, function (ch, dt, v, o) { const c = (ch._svK || 0) * Math.max(0, Math.sin(beatOf(ch) * 10)) * Math.max(0, wave(ch, 1.1, 1)); o.f = 0.24 + 0.14 * c + 0.14 * (ch._svK || 0); o.n = 0.28 + 0.2 * c; });
  /* HELD UP: his arm is over the other's shoulders and his weight is on it. L / R =
     the side the other one is on. The trunk hangs to that side, the head is down. */
  const lean = (s) => [function (ch, dt) { if (!(s > 0 ? ch._svL : ch._svR)) arm1(ch, s > 0 ? "l" : "r", -1.2, 0, 1.2 * s, -0.4, 12, dt); arm1(ch, s > 0 ? "r" : "l", -0.42, 0, 0.36 * s, -1.25, 8, dt); }, function (ch, dt, v, o) { o.f = 0.26 + wave(ch, 5, 0.02); o.s = 0.17 * s; o.n = 0.34 + wave(ch, 0.7, 0.10); o.y = 0.12 * s; if (s > 0) o.l = toL; else o.r = toR; }];
  row("svLeanL", ...lean(1)); row("svLeanR", ...lean(-1));
  // HOLDING HIM UP: one arm round his back, the other hand on the wrist that is over the shoulder
  const holdUp = (s) => [function (ch, dt) { if (!(s > 0 ? ch._svL : ch._svR)) arm1(ch, s > 0 ? "l" : "r", -0.5, 0, 0.5 * s, -0.6, 12, dt); if (!(s > 0 ? ch._svR : ch._svL)) arm1(ch, s > 0 ? "r" : "l", -1.30, 0, 0.30 * s, -1.80, 10, dt); }, function (ch, dt, v, o) { o.f = 0.18; o.s = -0.09 * s; o.n = 0.04; o.y = 0.30 * s; o.l = toL; o.r = toR; }];
  row("svHoldL", ...holdUp(1)); row("svHoldR", ...holdUp(-1));
  // FILMING IT: the phone up in front of the eyes, following the thing
  function filmR(ch, dt) { const H = CBZ.human && CBZ.human.phoneHold; if (!H || H(ch, "film", { arm: "r", k: Math.min(1, dt * 9) }) == null) arm1(ch, "r", -1.55, 0, 0.10, -0.55, 8, dt); }
  row("svFilm", function (ch, dt) { arm1(ch, "l", -0.95 + wave(ch, 0.8, 0.05), 0, -0.10, -1.45, 6, dt); }, function (ch, dt, v, o) { o.f = -0.02; o.s = wave(ch, 0.6, 0.03); o.n = -0.04; o.r = filmR; }, { carry: false });
  // "I'M ALRIGHT": a phone at the ear, a hand over the other one
  function earR(ch, dt) { const H = CBZ.human && CBZ.human.phoneHold; if (!H || H(ch, "ear", { arm: "r", k: Math.min(1, dt * 9) }) == null) arm1(ch, "r", -0.55, -0.55, -0.35, -2.35, 8, dt); }
  row("svTell", function (ch, dt) { arm1(ch, "l", -0.42, 0.62, 0.02, -1.55 + wave(ch, 1.7, 0.10), 7, dt); }, function (ch, dt, v, o) { o.f = 0.10; o.n = 0.20 + wave(ch, 1.3, 0.05); o.y = -0.10 + wave(ch, 0.5, 0.15); o.r = earR; });
  /* HOLDING ON TO EACH OTHER: both arms round (ch._svL / _svR on the other's back),
     the head down on the shoulder, and rocking. */
  const hugL = (ch, dt) => { reach(ch, "l", 10, dt); }, hugR = (ch, dt) => { reach(ch, "r", 10, dt); };
  row("svHug", function (ch, dt) { if (!ch._svL) both(ch, dt, 9, -1.35, 0, -0.30, -0.95, -1.35, 0, 0.30, -0.95); }, function (ch, dt, v, o) { const q = wave(ch, 1.7, 1); o.f = 0.10 + q * 0.015; o.s = q * 0.035 - 0.07; o.n = 0.30; o.y = 0.45; if (ch._svL) { o.l = hugL; o.r = hugR; } });
  // ON GROUND THAT WILL NOT HOLD STILL: the knees give, the arms out like a man on a log (ch._svK how much)
  row("svBalance", function (ch, dt) { const k = ch._svK || 0, a = wave(ch, 5.7, 1), b = wave(ch, 7.9, 1); both(ch, dt, 10, -0.30 + 0.30 * a * k, 0, 0.75 + 0.35 * b * k, -0.55, -0.30 - 0.30 * a * k, 0, -0.75 + 0.35 * b * k, -0.55); }, function (ch, dt, v, o) { const k = ch._svK || 0; o.f = 0.20 + wave(ch, 7.9, 0.07 * k); o.s = wave(ch, 5.7, 0.14 * k); o.n = 0.16; });
  // THROUGH THE WATER: it is up his thighs; the elbows high and out of it, the shoulders working (ch._svK how deep)
  row("svWade", function (ch, dt) { const k = ch._svK || 0, w = Math.sin(ch.phase || 0) * 0.30; both(ch, dt, 9, -0.55 - 0.45 * k + w, 0, 0.62 + 0.35 * k, -0.95, -0.55 - 0.45 * k - w, 0, -0.62 - 0.35 * k, -0.95); }, function (ch, dt, v, o) { o.f = 0.16 + 0.10 * (ch._svK || 0); o.s = Math.sin(ch.phase || 0) * 0.09; o.n = 0.04; });
  /* HE CATCHES HIS FOOT: thrown forward, the arms going round, three short steps
     and he has it back (ch._svU 0..1 through it) */
  row("svStumble", function (ch, dt) { const u = ch._svU || 0, k = 1 - u, a = Math.sin(u * 13) * k; both(ch, dt, 18, -1.15 * k - 0.6 * a, 0, 0.55 * k + 0.12, -0.35 - 0.3 * u, -1.35 * k + 0.6 * a, 0, -0.65 * k - 0.12, -0.35 - 0.3 * u); }, function (ch, dt, v, o) { const u = ch._svU || 0, e = Math.sin(Math.min(1, u * 1.6) * PI) * (1 - 0.4 * u); o.f = 0.16 + 0.75 * e; o.s = Math.sin(u * 9) * 0.10 * (1 - u); o.n = -0.25 * e; });
  // OUT OF BREATH: bent, the hands on the knees, the back going up and down
  const kneeL = onto(HL, "l", THIGHR, 0.05, -0.33, 0.15, 0.75, 1, 0.1), kneeR = onto(HR, "r", THIGHL, -0.05, -0.33, 0.15, -0.75, 1, 0.1);
  row("svBlown", function () {}, function (ch, dt, v, o) { const q = wave(ch, 5.6, 1); o.f = 0.98 + q * 0.035; o.n = -0.30 + q * 0.06 + Math.max(0, wave(ch, 0.5, 0.35)); o.l = kneeL; o.r = kneeR; }, { carry: false });
  // GOING BACKWARDS, somebody by the wrists (ch._svL / _svR), all his weight in it
  row("svDrag", function (ch, dt) { if (!ch._svL) both(ch, dt, 10, -0.75, 0, 0.04, -0.12, -0.75, 0, -0.04, -0.12); }, function (ch, dt, v, o) { const q = Math.abs(Math.sin(ch.phase || 0)); o.f = 0.66 - 0.14 * q; o.n = -0.10; o.y = wave(ch, 0.9, 0.5); o.l = toL; o.r = toR; });
  // BENT TO SOMETHING on the ground and putting his back into it (ch._svL / _svR: where the hands are)
  row("svHeave", function (ch, dt) { if (!ch._svL) both(ch, dt, 10, -0.95, 0, 0.05, -0.25, -0.95, 0, -0.05, -0.25); }, function (ch, dt, v, o) { const q = wave(ch, 5.4, 1); o.f = 0.96 - 0.10 * q; o.n = -0.22; o.l = toL; o.r = toR; });
  // AN OLD MAN'S WALK: a hand to the small of the back
  const backR = onto(HR, "r", BODY, -0.20, 1.40, -0.20, -1, 0.35, 0.2);
  row("svOld", function (ch, dt, v) { if (!(v > 0.2)) arm1(ch, "l", -0.16, 0, 0.10, -0.42, 7, dt); }, function (ch, dt, v, o) { o.f = 0.26; o.n = -0.14; o.r = backR; }, { oneArm: "r" });
  bodyPose.rows = Object.keys(ARMS);
})();
