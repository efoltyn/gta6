/* ============================================================
   entities/carry.js   CBZ.carry: HOW A PERSON HOLDS A THING.

   One way for everybody who has something in his hands, on his shoulder or on his
   back that is not a gun. The THING says how it is held (userData.hold, made with it
   in city/carryitems.js: where its handle is, how thick, how big and how heavy it is);
   the BODY says where that comes to on it, from its own measures and what it wears;
   the arms are solved onto it (character.js charArmTo.wrist) once per body and thing,
   and the fingers close to the handle's own thickness (systems/fphands.js hookNN, ledge).

   CBZ.carry(ch, obj, o) -> its slot, or null
     o.how    hang       by its handle, plumb under the fist
              neck       a bottle by its neck, under the fingertips
              arms       in both arms, low against the belly, fingers under it
              under      under one arm, the hand below it
              shoulder   on one shoulder, that hand on it
              sling      across the back on a strap, a hand on the strap
              back       on the back, on two straps
              pull       on its wheels behind him
              cup tray clip card show present horn rod phone   in front of him
              hand       fixed in the fist, the arm his own
     o.side   "l" | "r" (else the hand that is free, the left first)
     o.hold   numbers over the thing's own
     o.now    no easing into it; o.keep: never let go of by himself
     o.onDrop(obj, v)   he has let go of it; return true to have seen to it
   CBZ.carry.drop(ch, obj | "l" | "r" | "all", o) -> the thing, off his body, where it was
   CBZ.carry.spill(ch, v)     whatever he carries falls (a blow, a fall, a death)
   CBZ.carry.of(ch, side)     what is in that hand   .has(ch, obj)
   CBZ.carry.busy(ch, side)   that arm is taken
   CBZ.carry.as(ch, obj, how, o)   the same thing held another way (a case held out, a phone to the ear)
   CBZ.carry.open(ch, obj, k)      its lid (userData.lid / hinge), 0 .. 1
   CBZ.carry.slow(ch)         what the weight leaves of his speed
   CBZ.carry.model(kind, o)   the thing itself, one mesh (city/itemassets.js)

   Units: a thing is made in metres. Everything here is in metres in the frame of the
   upper body (character.js `body`: his feet, +Z ahead, +X his left) until it is written.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.carry) return;

  const V3 = THREE.Vector3, QT = THREE.Quaternion, M4 = THREE.Matrix4;
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x), sm = (k) => k * k * (3 - 2 * k), lerp = (a, b, t) => a + (b - a) * t;
  const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
  const X = new V3(1, 0, 0), Y = new V3(0, 1, 0);
  const _a = new V3(), _b = new V3(), _c = new V3(), _n = new V3(), _f = new V3(), _x = new V3(), _z = new V3(), _w = new V3(), _s = new V3();
  const _q = new QT(), _q2 = new QT(), _q3 = new QT(), _m = new M4(), _m2 = new M4(), _e = new THREE.Euler(0, 0, 0, "YXZ");
  const now = () => CBZ.now || 0;

  // ---- the body ------------------------------------------------------------------
  /* His measures in what he wears, in metres. front/rear/side: how far out he is there. */
  function measure(ch) {
    const CA = CBZ.charArmTo, V = CA && CA.bodyVolume && ch && ch.body && CA.bodyVolume(ch), S = ch && ch.torsoShape, P = ch && ch.profile;
    if (!V || !S || !P) return null;
    const was = ch._carryM; if (was && was.key === V.key && was.V === V) return was;
    const k = (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.7, u = 1 / k;
    const edge = (put) => { let d = 0.62; while (d > 0.04 && !(CA.bodyPen(ch, put(d), 0.004, V) > 0)) d -= 0.04; for (let i = 0; i < 4; i++) { d += 0.01; if (!(CA.bodyPen(ch, put(d), 0.004, V) > 0)) break; } return d * k; };
    const lowest = S.hipY - 0.06, thigh = (P.hipX + P.legW / 2) * k;
    const over = (y0, y1, fn) => { let m = 0; const n = Math.max(1, Math.ceil((y1 - y0) / 0.07)); for (let i = 0; i <= n; i++) m = Math.max(m, fn(Math.max(lowest, (y0 + (y1 - y0) * i / n) * u))); return m; };
    const B = {
      ch, V, key: V.key, k, u, hip: S.hipY * k, sh: S.shoulderY * k, ax: S.AX * k, hk: (P.headSize || 0.6) / 0.6,
      thigh, hand: ((ch.parts.la.userData.cap && ch.parts.la.userData.cap.userData.fit) || { s: 1.43 }).s * k,
      arm: 0, fore: 0,
      // between two heights: how far the front of him comes, as wide as w each side of the middle
      front(y0, y1, w) { return over(y0, y1 == null ? y0 : y1, (y) => { let m = 0; for (const x of [0, 0.075, 0.15]) if (x === 0 || x <= (w || 0.1) * u) m = Math.max(m, edge((d) => _b.set(x, y, d))); return m; }); },
      rear(y0, y1, w) { return over(y0, y1 == null ? y0 : y1, (y) => { let m = 0; for (const x of [0, 0.075, 0.15]) if (x === 0 || x <= (w || 0.1) * u) m = Math.max(m, edge((d) => _b.set(x, y, -d))); return m; }); },
      side(s, y0, y1) { const m = over(y0, y1 == null ? y0 : y1, (y) => Math.max(edge((d) => _b.set(s * d, y, 0)), edge((d) => _b.set(s * d, y, 0.06)))); return y0 < S.hipY * k + 0.02 ? Math.max(m, thigh) : m; },
    };
    const la = ch.parts.la, cap = la.userData.cap; B.arm = -ch.low.la.position.y * k; B.fore = -((cap && cap.userData.fit) ? cap.userData.fit.wristY : -0.37) * k;
    return (ch._carryM = B);
  }

  // ---- one hand on one point ---------------------------------------------------------
  /* C: { p the point, n the way the back of the hand looks, f the way its fingers go,
     pose, c the point of the hand that lies on p (its own metres; else the pose's),
     e from the wrist up the forearm, give how far the wrist bends }
     -> the arm as quaternions: { q, e, pz, h, pose } ; the rig is left as it was. */
  function solveArm(B, s, C) {
    const ch = B.ch, key = s > 0 ? "la" : "ra", part = ch.parts[key], low = ch.low[key], cap = part && part.userData.cap, F = CBZ.fpHands;
    if (!part || !low || !cap || !cap.userData.fit || !F || part.visible === false) return null;
    const S = B.hand, c = C.c || pointOf(C.pose), mir = cap.userData.side < 0 ? -1 : 1;
    const r = part.rotation, e = low.rotation, was = [r.x, r.y, r.z, e.x, e.y, e.z, part.position.z], used = ch._ikUsed;
    const f = new V3().fromArray(C.f).normalize(), n = new V3().fromArray(C.n), hq = new QT(), d = new V3(), out = { q: new QT(), e: 0, pz: 0, h: new QT(), pose: C.pose, bend: 0 };
    let ok = false;
    for (let pass = 0; pass < 3; pass++) {
      n.fromArray(C.n).addScaledVector(f, -f.dot(n)).normalize(); _z.copy(f).negate(); _x.crossVectors(n, _z);
      hq.setFromRotationMatrix(_m.makeBasis(_x, n, _z));
      _w.fromArray(C.p).addScaledVector(_x, -c[0] * mir * S).addScaledVector(n, -c[1] * S).addScaledVector(_z, -c[2] * S).multiplyScalar(B.u);
      ch.body.updateWorldMatrix(true, false); ch.body.getWorldQuaternion(_q); ch.body.localToWorld(_w);
      if (C.e) _a.fromArray(C.e); else _a.copy(f).negate();
      r.set(was[0], was[1], was[2]); e.set(was[3], was[4], was[5]); part.position.z = 0;
      if (CBZ.charArmTo.wrist(ch, _w, s > 0 ? "l" : "r", _a.normalize().applyQuaternion(_q), 1) == null) break;
      ok = true;
      out.q.copy(part.quaternion); out.e = low.rotation.x; out.pz = part.position.z;
      _q2.copy(part.quaternion).multiply(low.quaternion); out.h.copy(_q2).invert().multiply(hq);
      // a wrist only bends so far: the fingers come round to the forearm and it is done again
      d.set(0, -1, 0).applyQuaternion(_q2); const a = Math.acos(cl(d.dot(f), -1, 1)), most = C.give != null ? C.give : 0.62; out.bend = a;
      if (a <= most + 0.03) break;
      _q3.setFromUnitVectors(d, f); _q.identity().slerp(_q3, most / a); f.copy(d).applyQuaternion(_q);
    }
    r.set(was[0], was[1], was[2]); e.set(was[3], was[4], was[5]); part.position.z = was[6]; ch._ikUsed = used;
    return ok ? out : null;
  }
  const POINTS = Object.create(null);
  function pointOf(pose) { const p = POINTS[pose]; if (p) return p; CBZ.fpHands.contactOf(pose, _c); return (POINTS[pose] = [_c.x, _c.y, _c.z]); }

  // ---- the holds ---------------------------------------------------------------------
  /* (B the body, h the thing's numbers, s +1 his left, -1 his right) ->
     { c the middle of the thing, q how it is turned, la, ra the hands on it,
       lean, sway what his back does about it } ; live: it hangs, see hangArm / hangThing */
  const turn = (ax, a) => new QT().setFromAxisAngle(ax, a), LONG_ACROSS = turn(Y, -Math.PI / 2);
  const mul = (a, b) => a.clone().multiply(b);
  // a box laid with these of its own axes to his left, up and ahead
  const AXES = [new V3(1, 0, 0), new V3(0, 1, 0), new V3(0, 0, 1)];
  function laid(ix, iy, iz) { const a = AXES[ix], b = AXES[iy].clone(), c = AXES[iz].clone(); if (_c.crossVectors(a, b).dot(c) < 0) c.negate(); return new QT().setFromRotationMatrix(_m.makeBasis(a, b, c)).invert(); }
  const sorted = (b) => [0, 1, 2].sort((i, j) => b[i] - b[j]);
  const one = (s, C, o) => { o[s > 0 ? "la" : "ra"] = C; return o; };
  const hookOf = (B, r) => CBZ.fpHands.hookPose(r / B.hand), wrapOf = (B, r) => CBZ.fpHands.holdPose("hold", r / B.hand);

  const HOLDS = {
    /* A box: low against the belly, the fingers under its two sides, the palms on them, the
       back leaning away from it. Heavy ones hang lower, on straight arms. */
    arms(B, h) {
      const b = h.box, d = b[0], H = b[1], w = b[2], hv = cl(h.kg / 16, 0, 1);
      if (h.tray) {                     // a tray: at the elbows, by its two ends
        const y = B.hip + 0.15, z = B.front(y, y + 0.05, w / 2) + 0.05 + d / 2, sl = CBZ.fpHands.slabHold(0.020 / B.hand), P = CBZ.fpHands.registerPose(sl.pose), hand = (s) => ({ p: [s * w / 2, y, z - d * 0.12], n: [0, -1, 0], f: [-s * 0.45, 0, 0.9], c: [sl.edge, sl.back, -0.075], pose: P, e: [s * 0.35, -0.10, -0.9] });
        return { c: [0, y + H / 2, z], q: LONG_ACROSS, la: hand(1), ra: hand(-1), lean: -0.02 };
      }
      let y0 = B.hip + 0.03 - 0.075 * hv; if (y0 + H > B.sh - 0.04) y0 = Math.max(B.hip - 0.17, B.sh - 0.04 - H);
      const f = B.front(y0, Math.min(y0 + H, B.sh - 0.03), w / 2), z = f + d / 2 + 0.006;
      const hand = (s) => (w > 0.70 ? { p: [s * 0.27, y0, z + 0.05 * d], n: [0, -1, 0], f: [-s * 0.30, 0.10, 0.95], pose: "plant", e: [s * 0.3, 0.2, -0.9] }
        : { p: [s * w / 2, y0 + (h.edge || 0), z + s * 0.06 * d], n: [s, 0, 0], f: [-s * 0.04, -0.82, 0.57], pose: "ledge", e: [s * 0.22, 0.66, -0.72], give: 0.5 });
      return { c: [0, y0 + H / 2, z], q: LONG_ACROSS, la: hand(1), ra: hand(-1), lean: -Math.min(0.14, h.kg * 0.0062 + (f + d / 2) * 0.06) };
    },
    /* A bag of shopping: on one forearm, that hand under it, the other on its side. */
    one(B, h, s) {
      const d = h.box[0], H = h.box[1], w = h.box[2], y0 = B.hip + 0.08, x = s * 0.055, f = B.front(y0, Math.min(y0 + H, B.sh - 0.05), w / 2 + 0.05), z = f + d / 2 + 0.004;
      const o = { c: [x, y0 + H / 2, z], q: LONG_ACROSS, lean: -Math.min(0.08, h.kg * 0.007) };
      one(s, { p: [x + s * 0.01, y0 + 0.004, z + 0.01], n: [0, -1, 0], f: [-s * 0.62, 0.02, 0.78], pose: "plant", e: [s * 0.55, 0.10, -0.83] }, o);
      return one(-s, h.round ? { p: [x - s * w * 0.40, y0 + H * 0.40, z + d * 0.30], n: [-s * 0.80, 0.05, 0.60], f: [s * 0.58, 0.30, 0.76], pose: "plant", e: [-s * 0.55, -0.35, -0.76] }
        : { p: [x - s * w / 2, y0 + H * 0.42, z + 0.02], n: [-s, 0, 0.1], f: [s * 0.16, 0.42, 0.9], pose: "plant", e: [-s * 0.35, -0.6, -0.7] }, o);
    },
    // under the arm: the thin way across, the long way fore and aft, the hand below its outer edge
    under(B, h, s) {
      const b = h.box, i = sorted(b), T = b[i[0]], M = b[i[1]], L = b[i[2]], y0 = B.hip - 0.06 + Math.max(0, 0.26 - M) * 0.45, x = B.side(s, y0, y0 + M) + T / 2 + 0.004;
      return one(s, { p: [s * (x + T / 2), y0 + (h.edge || 0), 0.05], n: [s, 0, 0], f: [-s * 0.05, -0.95, 0.30], pose: "ledge", e: [s * 0.16, 0.93, -0.30], give: 0.45 },
        { c: [s * x, y0 + M / 2, Math.min(0.03, L * 0.1)], q: laid(i[0], i[1], i[2]), sway: s * Math.min(0.05, h.kg * 0.006) });
    },
    // on the shoulder, against the neck, that hand flat on its outer side
    shoulder(B, h, s) {
      const b = h.box, i = sorted(b), L = b[i[2]], H = Math.min(b[i[0]], b[1]) === b[1] ? b[1] : b[i[0]], w = H === b[i[0]] ? b[i[1]] : b[i[0]], hi = H === b[i[0]] ? i[0] : 1, wi = i.find((k) => k !== hi && k !== i[2]);
      const roll = -s * 0.10, x = s * (0.092 * B.hk + w / 2), y0 = B.sh + 0.085;
      return one(s, { p: [s * (0.092 * B.hk + w + 0.004), y0 + Math.min(H * 0.5, 0.13) - 0.03, 0.07], n: [s, -0.12, 0.05], f: [-s * 0.06, 0.90, 0.40], pose: "plant", e: [s * 0.18, -0.95, -0.20] },
        { c: [x, y0 + H / 2, 0.0], q: mul(turn(AXES[2], roll), laid(wi, hi, i[2])), sway: s * Math.min(0.09, 0.03 + h.kg * 0.004), lean: 0.03 });
    },
    // a cup, a can, a mug by its ear: in front of him, the forearm level
    cup(B, h, s) {
      const y = B.hip + 0.21, p = [s * 0.185, y, B.front(y, y + 0.05) + 0.17], n = [s * 0.96, 0, 0.05], f = [-s * 0.34, 0, 0.94], G = h.grip, e = [s * 0.26, -0.24, -0.93];
      if (h.ear) { const a = new V3(-s * 0.95, 0, 0.30).normalize(); return one(s, { p, n, f, pose: hookOf(B, 0.0065), e }, { at: h.ear, c: p, q: new QT().setFromUnitVectors(AXES[2], a.negate()) }); }
      return one(s, { p, n, f, pose: wrapOf(B, h.r), e }, { at: G, c: p, q: new QT() });
    },
    // a round tray, on the fingertips of one hand beside the shoulder
    tray(B, h, s) {
      const y = B.sh - 0.10, p = [s * 0.27, y, B.front(y) + 0.20];
      return one(s, { p, n: [0, -1, 0], f: [-s * 0.10, 0.05, 1], c: [0, -0.030, -0.110], pose: "open", e: [s * 0.22, -0.92, -0.32], give: 1.15 }, { c: [p[0], y + h.box[1] / 2, p[2]], q: new QT() });
    },
    // a board to write on: it lies along the forearm, that hand round its edge; the other has the pen on it
    clip(B, h, s) {
      const W = h.box[0], T = 0.008, L = h.box[2], y = B.hip + 0.20, tip = 0.62, z = B.front(y - 0.05, y + 0.12, 0.10) + 0.05 + L * 0.5 * Math.cos(tip), q = mul(turn(X, -tip), turn(Y, Math.PI)), sl = CBZ.fpHands.slabHold(T / B.hand);
      const on = (x, zz, up) => { const v = _a.set(x, up || 0, zz).applyQuaternion(turn(X, -tip)); return [v.x, y + v.y, z + v.z]; }, N = [0, -Math.cos(tip), Math.sin(tip)];
      const o = one(s, { p: on(s * W / 2, -L * 0.06), n: N, f: [-s * 0.72, 0.36, 0.59], c: [sl.edge, sl.back, -0.080], pose: CBZ.fpHands.registerPose(sl.pose), e: [s * 0.45, -0.42, -0.80], give: 0.8 }, { c: [0, y, z], q, look: 0.30 });
      if (h.pen !== 0) one(-s, { p: on(-s * 0.03, -0.02, 0.055), n: [-s * 0.55, 0.62, -0.35], f: [s * 0.55, -0.50, 0.66], pose: "card", e: [-s * 0.55, -0.35, -0.75], give: 0.9 }, o);
      return o;
    },
    // a card, a note, a key: offered between thumb and finger
    card(B, h, s) {
      const y = B.hip + 0.27, p = [s * 0.155, y, B.front(y) + 0.24], n = [s * 0.55, 0.75, -0.25], f = [-s * 0.22, 0.02, 0.97];
      return one(s, { p, n, f, pose: "card", e: [s * 0.30, -0.35, -0.88] }, { c: p, q: null, inHand: [0, 0, -0.02] });
    },
    // held up to be looked at by whoever stands in front of him
    show(B, h, s) {
      const L = h.box[2], y = B.sh - 0.07, z = B.front(y, y + 0.05) + 0.30, q = mul(turn(X, Math.PI / 2 - 0.12), new QT());
      return one(s, { p: [s * 0.10, y - L * 0.40, z], n: [s * 0.35, -0.10, -0.93], f: [-s * 0.42, 0.86, 0.16], pose: "card", c: [-0.030, -0.022, -0.104], e: [s * 0.46, -0.72, -0.52], give: 0.8 }, { c: [s * 0.09, y, z], q });
    },
    // a picture in its frame, before his chest in both hands
    present(B, h) {
      const H = h.box[1], W = h.box[2], y = B.sh - 0.30, z = B.front(y - H * 0.4, y + H * 0.5, W / 2) + 0.055 + h.box[0] / 2, sl = CBZ.fpHands.slabHold(h.box[0] / B.hand), P = CBZ.fpHands.registerPose(sl.pose);
      const hand = (s) => ({ p: [s * W / 2, y - H * 0.16, z - h.box[0] / 2], n: [0, 0, -1], f: [-s * 0.72, 0.68, 0], c: [sl.edge, sl.back, -0.080], pose: P, e: [s * 0.66, -0.68, -0.30], give: 0.9 });
      return { c: [0, y, z], q: LONG_ACROSS, la: hand(1), ra: hand(-1) };
    },
    // a bullhorn: the fist round its handle, its mouthpiece at his mouth
    horn(B, h, s) {
      const M = mouth(B), p = [M[0] + s * 0.02, M[1] - 0.105, M[2] + 0.075];
      return one(s, { p, n: [s * 0.94, 0, 0.30], f: [-s * 0.45, 0.10, 0.88], pose: hookOf(B, h.r), e: [s * 0.42, -0.78, -0.46] }, { at: h.grip, c: p, q: turn(X, -0.04) });
    },
    // a fishing rod, tip up and out over the water; the other hand at the reel
    rod(B, h, s) {
      const y = B.hip + 0.16, p = [s * 0.13, y, B.front(y, y + 0.08) + 0.16], tilt = 0.62, q = turn(X, tilt), up = new V3(0, 1, 0).applyQuaternion(q);
      const o = one(s, { p, n: [s * 0.86, 0.10, 0.10], f: [-s * 0.35, -0.42, 0.62], pose: hookOf(B, h.r), e: [s * 0.35, 0.10, -0.93], give: 0.9 }, { at: h.grip, c: p, q });
      return one(-s, { p: [p[0] + up.x * -0.12, p[1] - up.y * 0.12 + 0.012, p[2] - up.z * 0.12 + 0.052], n: [-s * 0.80, -0.35, 0.05], f: [s * 0.60, 0.05, 0.72], pose: hookOf(B, 0.010), e: [-s * 0.40, 0.05, -0.92], give: 0.9 }, o);
    },
    /* ON THE BACK, on two straps (they are part of what he wears: entities/wornkit.js) */
    back(B, h) {
      const y = B.sh - 0.02 - h.box[1] / 2, z = -(B.rear(y - h.box[1] * 0.3, y + h.box[1] * 0.35) + h.box[0] / 2 - 0.004);
      return { c: [0, y, z], q: turn(Y, Math.PI / 2), lean: Math.min(0.10, 0.02 + h.kg * 0.005) };
    },
    /* A LONG BAG ACROSS THE BACK, one end up at the shoulder its strap goes over, the other
       down at the far hip; the hand of that shoulder has hold of the strap on his chest. */
    sling(B, h, s) {
      const b = h.box, i = sorted(b), L = b[i[2]], H = b[1], D = b[0] === L ? b[2] : b[0], tip = s * 0.50, y = B.hip + 0.155, z = -(B.rear(y - 0.14, y + 0.20, 0.14) + D / 2 + 0.002);
      const q = mul(turn(AXES[2], tip), mul(turn(Y, Math.PI / 2 * -s), new QT()));
      const o = { c: [0, y, z], q, lean: Math.min(0.13, 0.03 + h.kg * 0.0055), sway: 0, strap: { s, L, H, D, tip, y, z } };
      // where the strap crosses his chest, and the way it runs there
      const t = 0.27, x0 = B.ax * 0.57, y0 = B.sh + 0.070, x1 = -B.side(-s, B.hip + 0.13) * 0.93, y1 = B.hip + 0.13, dx = x0 - x1, dy = y0 - y1, dl = Math.hypot(dx, dy), cx = s * lerp(x0, x1, t), cy = lerp(y0, y1, t);
      return one(s, { p: [cx, cy, B.front(cy, cy, 0.06) + 0.026], n: [s * 0.16, 0, 0.98], f: [-s * dy / dl, dx / dl, 0.06], pose: hookOf(B, 0.0065), e: [s * 0.60, -0.78, 0.0], give: 0.95 }, o);
    },
    // a football-field's worth of launch codes, held out flat before the belt with its lid to him
    out(B, h) {
      const T = h.box[0], H = h.box[1], L = h.box[2], y = B.hip + 0.075, z = B.front(y, y + 0.12, L / 2) + 0.035 + H / 2, q = new QT().setFromRotationMatrix(_m.makeBasis(new V3(0, 1, 0), new V3(0, 0, -1), new V3(-1, 0, 0)));
      const hand = (s) => ({ p: [s * L * 0.36, y, z - H * 0.08], n: [0, -1, 0], f: [-s * 0.16, 0.04, 0.98], pose: "plant", e: [s * 0.35, 0.05, -0.93] });
      return { c: [0, y + T / 2, z], q, la: hand(1), ra: hand(-1), lean: -0.05, look: 0.12 };
    },
    /* SITTING: what he carried lies across his lap, flat if it is a flat thing, his hands on it. */
    lap(B, h) {
      const b = h.box, i = sorted(b), flat = b[i[0]] < 0.20, H = flat ? b[i[0]] : b[1], L = b[i[2]], iy = flat ? i[0] : 1, iz = [0, 1, 2].find((k) => k !== iy && k !== i[2]), D = b[iz];
      const y0 = B.hip + 0.085, z = B.front(y0, y0 + H, L / 2) + D / 2 + 0.012, x = Math.min(L * 0.32, 0.17);
      const hand = (s) => ({ p: [s * x, y0 + H, z - D * 0.10], n: [0, 1, 0], f: [-s * 0.45, -0.05, 0.89], pose: "plant", e: [s * 0.55, 0.12, -0.83] });
      return { c: [0, y0 + H / 2, z], q: laid(i[2], iy, iz), la: hand(1), ra: hand(-1) };
    },
  };
  function mouth(B) { const ch = B.ch; if (!CBZ.charMouthAt || !ch.faceRest || !ch.neck) return [0, B.sh + 0.20, 0.12]; const x = ch.neck.rotation.x, y = ch.neck.rotation.y, z = ch.neck.rotation.z; ch.neck.rotation.set(0, 0, 0); CBZ.charMouthAt(ch, _c); ch.neck.rotation.set(x, y, z); ch.neck.updateMatrix(); return [_c.x * B.k, _c.y * B.k, _c.z * B.k]; }

  const LIVE = { hang: 1, neck: 1, pull: 1 }, LAP = { hang: 1, arms: 1, one: 1, under: 1, shoulder: 1, pull: 1, sling: 1, out: 1 };      // (LAP: what he takes on his knees when he sits)
  /* A THING THAT HANGS. How far out the arm must go for it to clear his leg, how much of the
     walk's swing is left in that arm, how the thing is turned under the fist. */
  function hangOf(B, h, s, how) {
    const T = h.long && Math.abs(h.long[0]) > 0.9 ? h.box[2] : h.up && Math.abs(h.up[0]) > 0.9 ? h.box[1] : h.box[0];
    const pose = how === "neck" ? "neck" : hookOf(B, h.r), c = pointOf(pose), reach = B.arm + B.fore - c[2] * B.hand;
    // (the bag's own middle is not always under its handle)
    const wide = how === "neck" ? h.r : T / 2, clear = B.side(s, B.hip - 0.05, B.hip + 0.03) + wide + 0.012;
    const out = how === "pull" ? 0.10 : cl(Math.asin(cl((clear - c[1] * B.hand - B.ax) / reach, -0.2, 0.6)), 0.06, 0.40);
    const up = new V3().fromArray(h.up || [0, 1, 0]), fw = new V3().fromArray(h.long || [0, 0, 1]), sd = new V3().crossVectors(up, fw);
    const q0 = new QT().setFromRotationMatrix(_m.makeBasis(sd, up, fw)).invert(); if (s < 0) q0.premultiply(turn(Y, Math.PI));
    const G = how === "neck" ? h.neck : h.grip, low = up.x ? G[0] : G[1];
    return { pose, c, out, q0, G, low, swing: how === "neck" ? 0.30 : h.light ? 0.24 : lerp(0.17, 0.07, cl(h.kg / 14, 0, 1)), bend: how === "neck" ? 0.20 : 0.05, sway: s * Math.min(0.115, h.kg * 0.0068), slack: h.soft ? 0.7 : 1, wheel: h.wheel || null };
  }

  // ---- slots ---------------------------------------------------------------------------
  const other = (s) => (s === "l" ? "r" : "l"), keyOf = (s) => (s === "l" ? "la" : "ra");
  function listOf(ch) { return ch._carry || null; }
  function taken(ch, side) { const L = ch._carry; if (L) for (let i = 0; i < L.length; i++) if (L[i].on[keyOf(side)]) return L[i]; return null; }
  function armLost(ch, side) { const p = ch.parts && ch.parts[keyOf(side)]; return !p || p.visible === false || !(ch.low && ch.low[keyOf(side)]); }
  function boxOf(obj) {
    const g = obj.geometry; if (g) { if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox; }
    const b = new THREE.Box3(), p = obj.parent, m = new M4(); if (!obj.children.length) return null;
    obj.updateWorldMatrix(true, true); m.copy(obj.matrixWorld).invert(); b.makeEmpty(); void p;
    obj.traverse((o) => { if (o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.union(new THREE.Box3().copy(o.geometry.boundingBox).applyMatrix4(_m2.multiplyMatrices(m, o.matrixWorld))); } });
    return b.isEmpty() ? null : b;
  }
  function numbers(obj, o) {
    const h = Object.assign({}, obj.userData.hold || (CBZ.itemHold && CBZ.itemHold(obj.userData.itemAsset || "", boxOf(obj))) || { kg: 1, how: "hand", box: [0.1, 0.1, 0.1] }, o.hold || null);
    if (!h.box) { const b = boxOf(obj); h.box = b ? [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z] : [0.3, 0.3, 0.3]; if (b && !h.mid) h.mid = [(b.max.x + b.min.x) / 2, (b.max.y + b.min.y) / 2, (b.max.z + b.min.z) / 2]; }
    if (!h.mid) h.mid = [0, h.box[1] / 2, 0];
    if (!h.kg) h.kg = 1;
    return h;
  }
  const worldScale = (o) => { o.updateWorldMatrix(true, false); o.getWorldScale(_s); return (Math.abs(_s.x) + Math.abs(_s.y) + Math.abs(_s.z)) / 3 || 1; };

  function carry(ch, obj, o) {
    if (!ch || !obj || !ch.body || !ch.parts || !ch.low) return null;
    o = o || {}; const L = ch._carry; let H = L && L.find((q) => q.obj === obj);
    const h = numbers(obj, o); let how = o.how || h.how; if (how === "arms" && h.one) how = "one";
    if (!HOLDS[how] && !LIVE[how] && how !== "hand") how = h.grip ? "hang" : "hand";
    let side = o.side || (H && H.side);
    if (!side) side = !taken(ch, "l") && !armLost(ch, "l") ? "l" : "r";
    if (armLost(ch, side)) { side = other(side); if (armLost(ch, side)) return null; }
    if (!H) {
      H = { ch, obj, h, how, side, kg: h.kg, keep: !!o.keep, onDrop: o.onDrop || null, on: { la: null, ra: null }, from: null, k: 1, T: 0.4, live: null, fit: null, par: null, size: o.scale || 1,
        th: 0, thv: 0, ph: 0, phv: 0, px: null, pz: 0, vx: 0, vz: 0, rx: 0, rz: 0, rl: 0, e: 0, lift: 0, lid: 0, lidTo: 0, wx: null, wz: 0, state: "", sway: 0, lean: 0, strap: null };
      const list = L || (ch._carry = []); list.push(H);
    } else { H.h = h; H.how = how; H.side = side; H.kg = h.kg; if (o.keep != null) H.keep = !!o.keep; if (o.onDrop) H.onDrop = o.onDrop; }
    H.state = "";
    if (!settle(H, how, !!o.now)) { off(H); return null; }
    if (ch.group) ch.group._cbzInstancedAll = false;                    // (pedinstance.js: something of his is new)
    return H;
  }

  /* The thing taken into this way of holding it, from wherever it and the arms are. */
  function settle(H, how, at) {
    const ch = H.ch, B = measure(ch); if (!B) return false;
    const s = H.side === "l" ? 1 : -1, o = H.obj, h = H.h;
    H.on.la = H.on.ra = null; H.live = null; H.fit = null; H.kind = how; H.sway = 0; H.lean = 0; H.look = 0;
    let par = ch.body;
    if (LIVE[how]) {
      H.live = hangOf(B, h, s, how); par = how === "pull" ? ch.group : (H.side === "l" ? ch.sockets.leftHand : ch.sockets.rightHand) || ch.low[keyOf(H.side)];
      H.on[keyOf(H.side)] = { hang: true, q: new QT(), e: 0, pz: 0, h: new QT(), pose: H.live.pose }; if (how !== "pull") H.sway = H.live.sway; H.wx = null;
    } else if (how === "hand") {
      const cap = ch.parts[keyOf(H.side)].userData.cap; if (!cap) return false; par = cap;
      const r = h.r || Math.min(h.box[0], h.box[1], h.box[2]) / 2, pose = h.pose || (r < 0.006 ? "card" : r <= 0.022 * B.hand ? hookOf(B, r) : wrapOf(B, r));
      H.on[keyOf(H.side)] = { free: true, pose }; H.fit = inFist(B, h, s, pose, H.side);
    } else {
      const F = HOLDS[how](B, h, s); if (!F) return false;
      for (const k of ["la", "ra"]) if (F[k]) { if (armLost(ch, k === "la" ? "l" : "r")) continue; const A = solveArm(B, k === "la" ? 1 : -1, F[k]); if (A) H.on[k] = A; }
      H.lean = F.lean || 0; H.sway = F.sway || 0; H.look = F.look || 0;
      if (F.inHand) { par = ch.parts[keyOf(H.side)].userData.cap; H.fit = inFist(B, h, s, "card", H.side); }
      else { // (its middle, or the point of it that is named, comes to c)
        const q = F.q, at0 = F.at || h.mid; _a.fromArray(at0).applyQuaternion(q).multiplyScalar(H.size); H.fit = { p: new V3().fromArray(F.c).sub(_a), q };
      }
      strapOff(H); if (how === "clip" && h.pen !== 0 && H.on[keyOf(other(H.side))]) H.pen = penIn(B, ch, other(H.side)); if (F.strap && CBZ.wornKit && CBZ.wornKit.sling) { H.strap = CBZ.wornKit.sling(ch, F.strap, h.strapHex || 0x1d1e21); if (H.strap) { H.strap.userData.noBodyVolume = true; ch.body.add(H.strap); } }
    }
    // from where it is
    o.updateWorldMatrix(true, false); _m.copy(o.matrixWorld); const far = !o.parent;
    const ps = worldScale(par); par.updateWorldMatrix(true, false);
    if (o.parent !== par) { if (o.parent) o.parent.remove(o); par.add(o); }
    o.userData.noBodyVolume = true; o.visible = true; H.par = par; H.ps = ps;
    if (H.fit) { H.P = H.fit.p.clone().multiplyScalar(1 / ps); H.Q = H.fit.q; }
    H.from = { P: new V3(), Q: new QT(), S: new V3(), la: grabArm(ch, "la"), ra: grabArm(ch, "ra") };
    _m2.copy(par.matrixWorld).invert().multiply(_m).decompose(H.from.P, H.from.Q, H.from.S);
    // (too far to have been in his hands: it is there, it does not fly in)
    if (far || H.from.P.length() * ps > 3.2) { H.from.P = null; }
    H.T = 0.34 + Math.min(0.30, H.kg * 0.018); H.k = at ? 1 : 0;
    for (const k of ["la", "ra"]) { const A = H.on[k]; if (A) CBZ.charSetHandPose(ch, k === "la" ? "l" : "r", A.pose); }
    if (H.on.la || H.on.ra) { const c = ch._stA; if (ch._stHk > 0 && CBZ.stands && c) CBZ.stands.clear(ch, 0); }
    if (!H.live) place(H);
    weigh(ch);
    return true;
  }
  function grabArm(ch, k) { const p = ch.parts[k], l = ch.low[k], c = p && p.userData.cap; return p && l ? { q: p.quaternion.clone(), e: l.rotation.x, pz: p.position.z, h: c ? c.quaternion.clone() : new QT() } : null; }
  // fixed in the fist: its grip on the hand's own axis, its long way along it (or, a flat thing, in the pinch)
  function inFist(B, h, s, pose, side) {
    const c = pointOf(pose), mir = side === "l" ? -1 : 1, S = B.hand, G = h.grip || h.mid, q = new QT();
    if (h.turn) q.setFromEuler(new THREE.Euler(h.turn[0], h.turn[1] * mir, h.turn[2] * mir));
    else if (pose === "card") { const i = sorted(h.box); q.copy(new QT().setFromRotationMatrix(_m.makeBasis(new V3(0, 0, -1), new V3(0, 1, 0), new V3(1, 0, 0)))).multiply(laid(i[2], i[0], i[1])); }
    else { const up = new V3().fromArray(h.long || (h.box[1] >= h.box[0] && h.box[1] >= h.box[2] ? [0, 1, 0] : h.box[2] > h.box[0] ? [0, 0, 1] : [1, 0, 0])), fw = new V3().fromArray(h.up || (Math.abs(up.y) > 0.5 ? [0, 0, 1] : [0, 1, 0])), sd = new V3().crossVectors(up, fw);
      // the thing's grip axis to the thumb, its `up` out over the knuckles
      q.setFromRotationMatrix(_m.makeBasis(new V3().crossVectors(new V3(-mir, 0, 0), new V3(0, 0, -1)), new V3(-mir, 0, 0), new V3(0, 0, -1))).multiply(_q.setFromRotationMatrix(_m2.makeBasis(sd, up, fw)).invert()); }
    _a.fromArray(G).applyQuaternion(q);
    return { p: new V3(c[0] * mir * S, c[1] * S, c[2] * S).sub(_a), q: q.clone() };
  }
  function place(H) {
    const o = H.obj, F = H.from, u = sm(cl(H.k, 0, 1)), z = H.size / H.ps;
    if (H.live) return;
    if (u >= 1 || !F.P) { o.position.copy(H.P); o.quaternion.copy(H.Q); o.scale.setScalar(z); }
    else { o.position.copy(F.P).lerp(H.P, u); o.quaternion.copy(F.Q).slerp(H.Q, u); o.scale.copy(F.S).lerp(_s.set(z, z, z), u); }
  }
  // the pen he writes with, between thumb and finger, its point down on the paper
  function penIn(B, ch, side) {
    const cap = ch.parts[keyOf(side)].userData.cap, o = cap && carry.model("pen"); if (!o) return null; const c = pointOf("card"), mir = side === "l" ? -1 : 1, z = 1 / worldScale(cap);
    o.quaternion.setFromUnitVectors(AXES[2], _a.set(-mir * 0.18, 0.70, 0.69).normalize()); o.scale.setScalar(z); o.position.set(c[0] * mir, c[1], c[2]).addScaledVector(_a, 0.028 * z); cap.add(o); return o;
  }
  function strapOff(H) { if (H.pen) { if (H.pen.parent) H.pen.parent.remove(H.pen); H.pen = null; } if (H.strap) { if (H.strap.parent) H.strap.parent.remove(H.strap); H.strap = null; } }

  // what it does to his back and his pace
  function weigh(ch) {
    const L = ch._carry; if (!L || !L.length) { ch._load = null; return; }
    const W = ch._load || (ch._load = { kg: 0, sway: 0, lean: 0, slow: 1, look: 0 }); W.kg = W.sway = W.lean = W.look = 0;
    for (const H of L) { W.kg += H.kg; W.sway += H.sway; W.lean += H.lean; W.look = Math.max(W.look, H.look || 0); }
    W.sway = cl(W.sway, -0.13, 0.13); W.lean = cl(W.lean, -0.15, 0.16); W.slow = 1 - 0.36 * cl((W.kg - 1.5) / 34, 0, 1);
  }

  function off(H) {
    const ch = H.ch, L = ch._carry; if (!L) return; const i = L.indexOf(H); if (i >= 0) L.splice(i, 1); strapOff(H);
    for (const k of ["la", "ra"]) if (H.on[k]) { const p = ch.parts && ch.parts[k]; if (!p) continue; const cap = p.userData.cap; if (cap && cap.userData.handPose === H.on[k].pose) { CBZ.charSetHandPose(ch, k === "la" ? "l" : "r", "relaxed"); } }
    if (!L.length) ch._carry = null; weigh(ch);
  }
  // off his body, where it was in the world
  function free(H) {
    const o = H.obj, sc = CBZ.scene; o.updateWorldMatrix(true, false); _m.copy(o.matrixWorld);
    if (o.parent) o.parent.remove(o); if (sc) { sc.add(o); _m.decompose(o.position, o.quaternion, o.scale); }
    o.visible = true; if (o.userData.noBodyVolume) o.userData.noBodyVolume = false;
    return o;
  }
  function pick(ch, w) { const L = ch && ch._carry; if (!L || !L.length) return null; if (w === "l" || w === "r") return taken(ch, w); if (w && w.isObject3D) return L.find((H) => H.obj === w) || null; return L[L.length - 1]; }
  carry.drop = function (ch, w, o) {
    if (w === "all") { let x = null; while (ch && ch._carry && ch._carry.length) x = carry.drop(ch, ch._carry[ch._carry.length - 1].obj, o); return x; }
    const H = pick(ch, w); if (!H) return null; off(H);
    if (o && o.leave) return H.obj;                                      // (whoever asks has it already)
    return free(H);
  };
  /* A blow, a fall, a death: it leaves his hands with the speed he had, and falls as itself. */
  carry.spill = function (ch, v) {
    const L = ch && ch._carry; if (!L) return 0; let n = 0;
    for (const H of L.slice()) {
      if (H.keep || H.how === "back" || H.how === "sling") continue;
      const fn = H.onDrop; off(H); const o = free(H); n++;
      if (fn && fn(o, v) === true) continue;
      loose(o, H.h, v, ch);
    }
    return n;
  };
  function loose(o, h, v, ch) {
    const vx = v ? v.x || 0 : 0, vz = v ? v.z || 0 : 0;
    if (CBZ.debris && CBZ.debris.adopt) {
      try { const r = CBZ.debris.adopt(o, { whole: "all", kind: h.soft ? "cloth" : "wood", snap: false, owner: "carried", solid: h.kg > 3, velocity: { x: vx, y: 0.3, z: vz }, angular: { x: vz * 0.8, y: 0.6, z: -vx * 0.8 } }); if (r && r.pieces > 0) { if (o.parent) o.parent.remove(o); return; } } catch (e) { /* it lies where he stood */ }
    }
    const y = CBZ.floorAt ? CBZ.floorAt(o.position.x, o.position.z, o.position.y) : null, g = ch && ch.group ? ch.group.position.y : 0; o.rotation.set(0, o.rotation.y, 0); o.position.y = Number.isFinite(y) && y > g - 2 ? y : g;
    if (CBZ.disposeLater) CBZ.disposeLater(o, 90); else setTimeout(() => { if (o.parent) o.parent.remove(o); }, 90000);
  }
  carry.as = function (ch, obj, how, o) { return ch && ch._carry && ch._carry.some((H) => H.obj === obj) ? carry(ch, obj, Object.assign({ how }, o)) : null; };
  carry.open = function (ch, obj, k) { const H = pick(ch, obj); if (H) H.lidTo = cl(+k || 0, 0, 1); return !!H; };
  carry.of = function (ch, side) { const H = ch && ch._carry ? taken(ch, side) : null; return H ? H.obj : null; };
  carry.has = function (ch, obj) { return !!(ch && ch._carry && ch._carry.some((H) => H.obj === obj)); };
  carry.slot = pick;
  carry.busy = function (ch, side) { return !!(ch && ch._carry && taken(ch, side)); };
  carry.slow = function (ch) { return ch && ch._load ? ch._load.slow : 1; };
  carry.model = function (kind, o) { return CBZ.itemAssetBaked ? CBZ.itemAssetBaked(null, null, null, Object.assign({ kind }, o)) : null; };
  carry.state = function (ch, obj) { const H = pick(ch, obj); return H ? { how: H.kind, side: H.side, pitch: +H.th.toFixed(3), roll: +H.ph.toFixed(3), open: +H.lid.toFixed(2), k: +H.k.toFixed(2) } : null; };
  carry.measure = measure; carry.solve = solveArm; carry.HOLDS = HOLDS;

  // ---- every step ------------------------------------------------------------------------
  // his hands are wanted for something else altogether
  const wanted = (ch) => ch.aimingPose || ch.carryPose || ch.cuffed || ch.surrender || ch.handsUp || ch.swimming || ch.traversePose || ch.skydiving;
  /* animChar, when everything else has had the arms: the ones that hold something. */
  carry.arms = function (ch, dt, speed) {
    const L = ch._carry; if (!L) return;
    const no = wanted(ch), sit = !!ch.sitting;
    for (let i = L.length - 1; i >= 0; i--) {
      const H = L[i];
      // he sits: on his lap; at a wheel: beside him, out of sight
      const st = sit && H.kind !== "back" && !no ? (ch.driveSteer != null ? "gone" : "lap") : "";
      if (st !== H.state) { H.state = st; if (st === "gone") { H.obj.visible = false; } else { H.obj.visible = true; if (LAP[H.how]) settle(H, st === "lap" ? "lap" : H.how, false); } }
      if (no || st === "gone") { H.gone = (H.gone || 0) + dt; if (H.gone > 0.12 && !H.keep && no && H.kind !== "back" && H.kind !== "sling") { const v = ch.group && ch._gv && ch._gv.vel; carry.spill(ch, v || null); return; } continue; }
      H.gone = 0;
      if (H.on.la) arm(ch, H, "la", H.on.la, dt, speed); if (H.on.ra) arm(ch, H, "ra", H.on.ra, dt, speed);
    }
  };
  const _aq = new QT(), _hq = new QT(), _ae = new THREE.Euler(), BASE = { la: new QT().setFromRotationMatrix(new M4().makeBasis(new V3(0, 0, 1), new V3(1, 0, 0), new V3(0, 1, 0))), ra: new QT().setFromRotationMatrix(new M4().makeBasis(new V3(0, 0, -1), new V3(-1, 0, 0), new V3(0, 1, 0))) };
  function arm(ch, H, key, A, dt, speed) {
    const part = ch.parts[key], low = ch.low[key], cap = part && part.userData.cap; if (!part || !low || part.visible === false) return;
    const side = key === "la" ? "l" : "r";
    if (cap && cap.userData.handPose !== A.pose && !cap.userData._planted) CBZ.charSetHandPose(ch, side, A.pose);
    if (A.free) return;
    const writes = H.pen && cap === H.pen.parent && speed < 0.3;
    let e = A.e, pz = A.pz;
    if (A.hang) {
      const W = H.live, sg = key === "la" ? 1 : -1, run = cl((speed - 2) / 3, 0, 1), go = cl(speed / 1.2, 0, 1), pull = H.kind === "pull";
      const sw = pull ? 0.34 + 0.03 * Math.sin(ch.phase || 0) * go : sg * Math.sin(ch.phase || 0) * W.swing * go * (1 - 0.2 * run);
      // (it hangs from the shoulder: whatever the trunk does the arm stays plumb)
      const g = W.gain = H.lift > 0 ? Math.min(2.2, Math.sqrt(H.lift / 0.067)) : 0;
      const rx = sw - (ch.lean || 0) * 0.85 + g * 0.42, rz = sg * (W.out + 0.05 * run) - (ch.sway || 0) * 0.9, eb = W.bend + 0.07 * run + g;
      if (H.k >= 1 && dt < 1) { H.rx = damp(H.rx, rx, 16, dt); H.rz = damp(H.rz, rz, 9, dt); H.e = damp(H.e, eb, 12, dt); } else { H.rx = rx; H.rz = rz; H.e = eb; }
      A.q.setFromEuler(_ae.set(H.rx, 0, H.rz)); e = -H.e; pz = 0;
      // the fist turns at the wrist until the handle in it is as the thing hangs
      A.h.copy(BASE[key]).premultiply(_hq.setFromAxisAngle(X, cl(H.th - (H.rx - H.e + (ch.lean || 0)), -0.6, 0.6)));
    }
    const F = H.from && H.from[key], u = H.k >= 1 || !F ? 1 : sm(cl(H.k * 1.15, 0, 1));
    if (u < 1) { _aq.copy(F.q).slerp(A.q, u); part.quaternion.copy(_aq); e = lerp(F.e, e, u); pz = lerp(F.pz, pz, u); } else part.quaternion.copy(A.q);
    const r = part.rotation; if (Math.abs(r.x) > Math.PI / 2 && Math.abs(r.z) > Math.PI / 2) r.set(r.x - Math.sign(r.x) * Math.PI, Math.sign(r.y || 1) * Math.PI - r.y, r.z - Math.sign(r.z) * Math.PI);
    low.rotation.set(Math.min(0, e), 0, 0); part.position.z = pz;
    if (writes) { const t = H.t = (H.t || 0) + dt, on = Math.sin(t * 0.7) > -0.55 ? 1 : 0; part.rotation.y += (0.012 * Math.sin(t * 8.3) + 0.045 * Math.sin(t * 0.9)) * (key === "la" ? 1 : -1) * on; low.rotation.x += 0.010 * Math.sin(t * 13.1) * on; }
    if (cap) { cap.position.set(0, cap.userData.fit ? cap.userData.fit.wristY : cap.position.y, 0); if (u < 1) cap.quaternion.copy(F.h).slerp(A.h, u); else cap.quaternion.copy(A.h); CBZ.charWristTwist(ch, side); }
  }
  // the last thing of all: what hangs, hangs; what is on its way, comes
  const HC_L = 0.24, HC_G = 9.8, HC_DAMP = 15, HC_DRIVE = 0.45;
  carry.frame = function (ch, dt) {
    const L = ch._carry; if (!L) return;
    for (let i = 0; i < L.length; i++) {
      const H = L[i]; if (H.obj.parent !== H.par) { if (!H.obj.parent) { off(H); i--; } continue; }        // (somebody took it off him)
      if (H.lid !== H.lidTo) { H.lid += cl(H.lidTo - H.lid, -dt * 2.4, dt * 2.4); const l = H.obj.userData.lid || H.obj.userData.hinge; if (l) l.rotation.z = -H.lid * (H.obj.userData.lidOpen || 1.92); }
      if (H.state === "gone") continue;
      if (H.live && H.kind !== "lap") hangThing(ch, H, dt); else if (H.k < 1 || H.fresh) place(H);
      H.fresh = H.k < 1;
      if (H.k < 1) H.k = dt >= 1 ? 1 : Math.min(1, H.k + dt / H.T);
    }
    if (ch._load && ch._load.look && ch.neck && ch.neck.userData && !ch._phoneHold) ch.neck.userData.tiltX = ch._load.look, ch._carryLook = 1;
    else if (ch._carryLook) { ch._carryLook = 0; if (ch.neck && ch.neck.userData) ch.neck.userData.tiltX = 0; }
  };
  function hangThing(ch, H, dt) {
    const o = H.obj, W = H.live, par = H.par, key = H.on.la ? "la" : "ra", cap = ch.parts[key] && ch.parts[key].userData.cap; if (!cap) return;
    // where the fist is
    cap.updateWorldMatrix(true, false); _a.set(W.c[0] * (cap.userData.side < 0 ? -1 : 1), W.c[1], W.c[2]).applyMatrix4(cap.matrixWorld);
    ch.group.getWorldQuaternion(_q); _e.setFromQuaternion(_q, "YXZ"); const yaw = _e.y, sy = Math.sin(yaw), cy = Math.cos(yaw), h = cl(dt || 0, 1e-4, 0.1);
    if (H.kind === "pull") return pullThing(ch, H, yaw, dt);
    let af = 0, al = 0;
    if (H.px != null && dt > 1e-4 && dt < 1) {
      const vx = (_a.x - H.px) / h, vz = (_a.z - H.pz) / h; let ax = (vx - H.vx) / h, az = (vz - H.vz) / h; const am = Math.hypot(ax, az);
      if (am > 30) { ax *= 30 / am; az *= 30 / am; }                      // (a teleport is not a jolt)
      af = ax * sy + az * cy; al = ax * cy - az * sy; H.vx = vx; H.vz = vz;
    } else H.vx = H.vz = 0;
    H.px = _a.x; H.pz = _a.z;
    // a damped pendulum under the grip: th about his x (+ the bottom swings back), ph about his z (+ to his left)
    const n = Math.max(1, Math.ceil(h / 0.008)), t = h / n, w2 = HC_G / HC_L, D = HC_DAMP * W.slack;
    for (let i = 0; i < n; i++) { H.thv += (-w2 * Math.sin(H.th) + HC_DRIVE * af / HC_L * Math.cos(H.th) - D * H.thv) * t; H.phv += (-w2 * Math.sin(H.ph) - HC_DRIVE * al / HC_L * Math.cos(H.ph) - D * H.phv) * t; H.th += H.thv * t; H.ph += H.phv * t; }
    if (!Number.isFinite(H.th + H.ph + H.thv + H.phv)) H.th = H.ph = H.thv = H.phv = 0;
    H.th = cl(H.th, -0.55, 0.55);
    if (key === "la") { if (H.ph < -0.05) { H.ph = -0.05; H.phv = Math.max(0, H.phv); } H.ph = Math.min(0.4, H.ph); } else { if (H.ph > 0.05) { H.ph = 0.05; H.phv = Math.min(0, H.phv); } H.ph = Math.max(-0.4, H.ph); }
    // low over the ground (he crouches, a step): the arm takes it up
    const gy = ch.group.matrixWorld.elements[13], under = _a.y - W.low * H.size - gy, need = under < 0.03 ? 0.03 - under : 0; H.lift = cl(damp(H.lift, H.lift + (need > 0 ? need : Math.max(-H.lift, 0.03 - under)), 7, h), 0, 0.42);
    _q2.setFromEuler(_e.set(H.th, yaw, H.ph, "YXZ")).multiply(W.q0);
    _b.fromArray(W.G).multiplyScalar(H.size).applyQuaternion(_q2).negate().add(_a);
    into(H, par, _b, _q2);
  }
  // a world place and turn, into its parent's frame; part of the way while it is still coming
  function into(H, par, p, q) {
    const o = H.obj, F = H.from; par.updateWorldMatrix(true, false); _m.copy(par.matrixWorld).invert(); _c.copy(p).applyMatrix4(_m);
    par.getWorldQuaternion(_q3); _q3.invert().multiply(q); const z = H.size / H.ps, u = H.k >= 1 || !F || !F.P ? 1 : sm(cl(H.k, 0, 1));
    if (u >= 1) { o.position.copy(_c); o.quaternion.copy(_q3); o.scale.setScalar(z); }
    else { o.position.copy(F.P).lerp(_c, u); o.quaternion.copy(F.Q).slerp(_q3, u); o.scale.copy(F.S).lerp(_s.set(z, z, z), u); }
  }
  /* ON ITS WHEELS: they stay on the ground and follow the hand, as a trailer follows. */
  function pullThing(ch, H, yaw, dt) {
    const W = H.live, G = W.G, wh = W.wheel || [0, 0, 0], gy = ch.group.matrixWorld.elements[13], len = Math.hypot(G[1] - wh[1], G[0] - wh[0]) * H.size, up = cl((_a.y - gy) / len, 0.2, 0.995), run = Math.sqrt(1 - up * up) * len;
    if (H.wx == null || dt >= 1 || Math.hypot(H.wx - _a.x, H.wz - _a.z) > run + 1.5) { H.wx = _a.x - Math.sin(yaw) * run; H.wz = _a.z - Math.cos(yaw) * run; }
    let dx = _a.x - H.wx, dz = _a.z - H.wz; const d = Math.hypot(dx, dz) || 1e-4; dx /= d; dz /= d; H.wx = _a.x - dx * run; H.wz = _a.z - dz * run;
    // its handle's side (-X of it) toward him, leaning after him
    _b.set(dx * run, up * len, dz * run).normalize(); const lean0 = Math.atan2(G[0] - wh[0], G[1] - wh[1]);
    _x.set(-dx, 0, -dz); _z.crossVectors(_x, Y).normalize();                 // (x: back, away from him)
    _q2.setFromRotationMatrix(_m2.makeBasis(_x, Y, _z)); const tip = Math.acos(cl(_b.y, -1, 1)); _q2.multiply(_q3.setFromAxisAngle(AXES[2], tip + lean0));
    _c.fromArray(G).multiplyScalar(H.size).applyQuaternion(_q2).negate().add(_a); _w.copy(_c); into(H, H.par, _w, _q2);
  }

  CBZ.carry = carry;
  (CBZ.human = CBZ.human || {}).carry = carry;
})();
