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
              sheet      a door, a hood: at his side by its lower edge
              shoulder   on one shoulder, that hand on it
              sling      across the back on a strap, a hand on the strap
              back       on the back, on two straps
              pull       on its wheels behind him
              cup tray clip card show present horn rod brolly phone play   in front of him
              hand       fixed in the fist, the arm his own
              cig        between the first two fingers
              fist palm  what has a shape of its own (hold.feel): upright in one fist, or lying on one palm
     o.side   "l" | "r" (else the hand that is free, the left first)
     o.hold   numbers over the thing's own; o.scale how large it is drawn (else obj.userData.size: one number or three)
     o.now    no easing into it; o.keep: never let go of by himself
     o.onDrop(obj, v)   he has let go of it; return true to have seen to it
     o.wear(how)        called as it goes on him that way: a thing that has another shape there takes it
   CBZ.carry.drop(ch, obj | "l" | "r" | "all", o) -> the thing, off his body, where it was
   CBZ.carry.spill(ch, v)     whatever he carries falls (a blow, a fall, a death: meleeposes.js startFall, ragdoll.js, verbs_strike.js)
   CBZ.carry.clear(ch)        nothing of it stays on him (he is put away, or is to be somebody else)
   CBZ.carry.of(ch, side)     what is in that hand   .has(ch, obj)
   CBZ.carry.busy(ch, side)   that arm is taken
   CBZ.carry.as(ch, obj, how, o)   the same thing held another way (a case held out, a phone to the ear)
   CBZ.carry.open(ch, obj, k)      its lid (userData.lid / hinge), 0 .. 1
   CBZ.carry.raise(ch, obj, k)     that hand at his mouth with it (a cigarette), 0 .. 1 of the way there
   CBZ.carry.hands(ch)        which hands are taken: 0, 1 the left, -1 the right, 2 both
   CBZ.carry.give(a, b, obj, o)    from one person's hands into another's   .giving(obj)
   CBZ.carry.put(obj, root, x, y, z, yaw)   it stands there, on nobody   .who(obj)  who has it
   CBZ.carry.player(obj, o)   every tick: the player has this with him (in his hand while it is free)
   CBZ.carry.model(kind, o)   the thing itself, one mesh (city/itemassets.js)
   CBZ.carry.fp(...)          what the player carries, in first person (systems/fpsmode.js)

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
  const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), _box = new THREE.Box3();
  const _a = new V3(), _b = new V3(), _c = new V3(), _n = new V3(), _f = new V3(), _x = new V3(), _z = new V3(), _w = new V3(), _s = new V3();
  const _q = new QT(), _q2 = new QT(), _q3 = new QT(), _m = new M4(), _m2 = new M4(), _e = new THREE.Euler(0, 0, 0, "YXZ");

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
  const _sf = new V3(), _sn = new V3(), _sd = new V3(), _sh = new QT(), _sw = [0, 0, 0, 0, 0, 0, 0];
  const armOf = () => ({ q: new QT(), e: 0, pz: 0, h: new QT(), pose: "", bend: 0 });
  function solveArm(B, s, C, into) {
    const ch = B.ch, key = s > 0 ? "la" : "ra", part = ch.parts[key], low = ch.low[key], cap = part && part.userData.cap, F = CBZ.fpHands;
    if (!part || !low || !cap || !cap.userData.fit || !F || part.visible === false) return null;
    const S = B.hand, c = C.c || pointOf(C.pose), mir = cap.userData.side < 0 ? -1 : 1;
    const r = part.rotation, e = low.rotation, was = _sw, used = ch._ikUsed; was[0] = r.x; was[1] = r.y; was[2] = r.z; was[3] = e.x; was[4] = e.y; was[5] = e.z; was[6] = part.position.z;
    const f = _sf.fromArray(C.f).normalize(), n = _sn, hq = _sh, d = _sd, out = into || armOf(); out.pose = C.pose;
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
  // a box in his arms: its long side across them, or as he found it lying (h.turn, quarters round), so that it need not turn between his hands
  const wideX = (h) => (h.turn != null ? !(h.turn & 1) : h.box[0] > h.box[2] + 0.005), layOf = (h) => (h.turn != null ? turn(Y, h.turn * Math.PI / 2) : wideX(h) ? new QT() : LONG_ACROSS);
  function quarter(ch, h, q) {
    if (h.tray || h.disc) return null; ch.group.getWorldQuaternion(_q).invert().multiply(q); if (_a.set(0, 1, 0).applyQuaternion(_q).y < 0.9) return null;
    const n = Math.round(_e.setFromQuaternion(_q, "YXZ").y / (Math.PI / 2)) & 3, w = h.box[n & 1 ? 2 : 0], d = h.box[n & 1 ? 0 : 2]; return d > 0.62 || d > 1.7 * w ? null : n;
  }
  const hookOf = (B, r) => CBZ.fpHands.hookPose(r / B.hand), wrapOf = (B, r) => CBZ.fpHands.holdPose("hold", r / B.hand);

  const HOLDS = {
    /* A box: low against the belly, the fingers under its two sides, the palms on them, the
       back leaning away from it. Heavy ones hang lower, on straight arms. */
    arms(B, h) {
      const b = h.box, wx = wideX(h), d = wx ? b[2] : b[0], H = b[1], w = wx ? b[0] : b[2], q = layOf(h), hv = cl(h.kg / 16, 0, 1);
      if (h.tray) {                     // a tray: at the elbows, by its two ends
        const y = B.hip + 0.15, z = B.front(y, y + 0.05, w / 2) + 0.05 + d / 2, sl = CBZ.fpHands.slabHold(0.020 / B.hand), P = CBZ.fpHands.registerPose(sl.pose), hand = (s) => ({ p: [s * w / 2, y, z - d * 0.12], n: [0, -1, 0], f: [-s * 0.45, 0, 0.9], c: [sl.edge, sl.back, -0.075], pose: P, e: [s * 0.35, -0.10, -0.9] });
        return { c: [0, y + H / 2, z], q, la: hand(1), ra: hand(-1), lean: -0.02 };
      }
      let y0 = B.hip + 0.03 - 0.075 * hv; if (y0 + H > B.sh - 0.04) y0 = Math.max(B.hip - 0.17, B.sh - 0.04 - H);
      const f = B.front(y0, Math.min(y0 + H, B.sh - 0.03), w / 2), z = f + d / 2 + 0.006;
      // (round ones: a wheel held up on its tread, a drum with the palms on its curve)
      const R = w / 2, wheel = h.disc && Math.abs(H - w) < 0.06 * w && d < 0.7 * w, hand = (s) => (wheel ? { p: [s * R * 0.80, y0 + R * 0.40, z], n: [s * 0.80, -0.60, 0], f: [-s * 0.42, -0.56, 0.71], pose: "plant", e: [s * 0.30, 0.35, -0.88], give: 0.8 }
        : h.disc ? { p: [s * R * 0.95, y0, z + 0.14 * d], n: [s * 0.95, 0, 0.31], f: [-s * 0.18, -0.80, 0.55], pose: "ledge", e: [s * 0.22, 0.66, -0.72], give: 0.5 }
        : w > 0.70 ? { p: [s * 0.27, y0, z + 0.05 * d], n: [0, -1, 0], f: [-s * 0.30, 0.10, 0.95], pose: "plant", e: [s * 0.3, 0.2, -0.9] }
        : { p: [s * w / 2, y0 + (h.edge || 0), z + s * 0.06 * d], n: [s, 0, 0], f: [-s * 0.04, -0.82, 0.57], pose: "ledge", e: [s * 0.22, 0.66, -0.72], give: 0.5 });
      return { c: [0, y0 + H / 2, z], q, la: hand(1), ra: hand(-1), lean: -Math.min(0.14, h.kg * 0.0062 + (f + d / 2) * 0.06) };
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
      const b = h.box, i = sorted(b), T = b[i[0]], M = b[i[1]], L = b[i[2]];
      // as low as his arm hangs nearly straight round it, its top under his armpit
      let y0 = B.hip - 0.10, x = 0; for (let n = 0; n < 2; n++) { x = B.side(s, y0, y0 + M) + T / 2 + 0.004; const r = 0.972 * (B.arm + B.fore), dx = Math.max(0, x + T / 2 + 0.012 - B.ax); y0 = cl(B.sh - Math.sqrt(Math.max(0.01, r * r - dx * dx)) - 0.078 * B.hand, B.hip - 0.20, B.sh - 0.13 - M); }
      return one(s, { p: [s * (x + T / 2), y0 + (h.edge || 0), 0.035], n: [s, 0, 0], f: [-s * 0.03, -0.97, 0.24], pose: "ledge", e: [s * 0.12, 0.97, -0.20], give: 0.45 },
        { c: [s * x, y0 + M / 2, Math.min(0.03, L * 0.1)], q: laid(i[0], i[1], i[2]), sway: s * Math.min(0.05, h.kg * 0.006) });
    },
    /* A BIG FLAT THING (a door, a hood) at his side, standing on its edge: the arm straight down
       inside it, the fingers under its lower edge, its top leaning in to him. */
    sheet(B, h, s) {
      const b = h.box, i = sorted(b), T = b[i[0]], iy = i[0] !== 1 && b[1] < 1.3 ? 1 : i[1], iz = i[0] + i[1] + i[2] - i[0] - iy, H = b[iy], roll = s * 0.035;
      const x = Math.max(B.ax + 0.092, B.side(s, B.hip - 0.05, B.hip + 0.05) + 0.075) + T / 2, y0 = Math.max(0.14, B.sh - 0.955 * (B.arm + B.fore) - 0.078 * B.hand);
      return one(s, { p: [s * (x - T * 0.15), y0 + 0.006, 0.02], n: [-s, 0, 0], f: [s * 0.10, -0.98, 0.12], pose: hookOf(B, Math.min(0.020, T / 2)), e: [-s * 0.10, 0.99, 0], give: 0.6 },
        { c: [s * x - Math.sin(roll) * H / 2, y0 + H / 2, -0.06], q: mul(turn(AXES[2], roll), laid(i[0], iy, iz)), sway: s * Math.min(0.10, h.kg * 0.0056) });
    },
    // on the shoulder, against the neck, that hand flat on its outer side
    shoulder(B, h, s) {
      const b = h.box, i = sorted(b), H = Math.min(b[i[0]], b[1]) === b[1] ? b[1] : b[i[0]], w = H === b[i[0]] ? b[i[1]] : b[i[0]], hi = H === b[i[0]] ? i[0] : 1, wi = i.find((k) => k !== hi && k !== i[2]);
      const roll = -s * 0.10, x = s * (0.092 * B.hk + w / 2), y0 = B.sh + 0.085;
      return one(s, { p: [s * (0.092 * B.hk + w + 0.004), y0 + Math.min(H * 0.5, 0.13) - 0.03, 0.07], n: [s, -0.12, 0.05], f: [-s * 0.06, 0.90, 0.40], pose: "plant", e: [s * 0.18, -0.95, -0.20] },
        { c: [x, y0 + H / 2, 0.0], q: mul(turn(AXES[2], roll), laid(wi, hi, i[2])), sway: s * Math.min(0.09, 0.03 + h.kg * 0.004), lean: 0.03, tilt: s * 0.10 });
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
    // a card, a note, a key: offered between thumb and finger, the thumb on top of it
    card(B, h, s) {
      const y = B.hip + 0.25, p = [s * 0.135, y, B.front(y) + 0.26], n = [s * 0.93, 0.36, 0.05], f = [-s * 0.20, 0.10, 0.97];
      return one(s, { p, n, f, pose: "card", e: [s * 0.34, -0.42, -0.84] }, { c: p, q: null, inHand: [0, 0, -0.02] });
    },
    // held up to be looked at by whoever stands in front of him
    show(B, h, s) {
      const L = h.box[2], y = B.sh - 0.07, z = B.front(y, y + 0.05) + 0.30, q = mul(turn(X, Math.PI / 2 - 0.12), new QT());
      return one(s, { p: [s * 0.10, y - L * 0.40, z], n: [s * 0.35, -0.10, -0.93], f: [-s * 0.42, 0.86, 0.16], pose: "card", c: [-0.030, -0.022, -0.104], e: [s * 0.46, -0.72, -0.52], give: 0.8 }, { c: [s * 0.09, y, z], q });
    },
    // a picture in its frame, before his chest in both hands: the palms on its sides, the fingertips on the frame
    present(B, h) {
      const T = h.box[0], H = h.box[1], W = h.box[2], y = B.sh - 0.27, z = B.front(y - H * 0.4, y + H * 0.5, W / 2) + 0.050 + T / 2;
      const hand = (s) => ({ p: [s * W / 2, y - H * 0.18, z + T / 2], n: [s, 0, 0], f: [0, 0.46, 0.89], pose: "ledge", e: [s * 0.52, -0.72, -0.46], give: 0.75 });
      return { c: [0, y, z], q: mul(turn(X, -0.10), LONG_ACROSS), la: hand(1), ra: hand(-1) };
    },
    // a bullhorn: the fist round its handle, its mouthpiece at his mouth
    horn(B, h, s) {
      const M = mouth(B), p = [M[0] + s * 0.02, M[1] - 0.105, M[2] + 0.075];
      return one(s, { p, n: [s * 0.94, 0, 0.30], f: [-s * 0.45, 0.10, 0.88], pose: hookOf(B, h.r), e: [s * 0.42, -0.78, -0.46] }, { at: h.grip, c: p, q: turn(X, -0.04) });
    },
    /* An umbrella: its handle upright in the fist before the breast, the shaft past that side of his head and leaning
       back, the cloth a hand's breadth over his hair. */
    brolly(B, h, s) {
      const E = eyes(B), N = B.ch.neck; N.updateWorldMatrix(true, true); const hair = _box.setFromObject(N).max.y - B.ch.group.matrixWorld.elements[13], back = 0.22;
      const y = cl(hair, E[1] + 0.10, E[1] + 0.26) + 0.095 - (h.top - h.grip[1]) * Math.cos(back), p = [s * 0.170, y, Math.max(0.235, B.front(y, y + 0.05, 0.16) + 0.12)], q = mul(turn(X, -back), turn(AXES[2], s * 0.05));
      const go = (a) => new V3().fromArray(a).applyQuaternion(q).toArray();
      return one(s, { p, n: go([s * 0.90, 0, 0.44]), f: go([-s * 0.52, 0, 0.85]), pose: hookOf(B, h.r), e: [s * 0.40, -0.74, -0.54], give: 0.8 }, { at: h.grip, c: p, q });
    },
    // a fishing rod, tip up and out over the water, the reel under it; the other hand on its crank
    rod(B, h, s) {
      const y = B.hip + 0.16, p = [s * 0.13, y, B.front(y, y + 0.08) + 0.16], q = turn(X, h.lean), K = new V3(-s * h.crank[0], h.crank[1], h.crank[2]).applyQuaternion(q);
      const o = one(s, { p, n: [s * 0.86, 0.10, 0.10], f: [-s * 0.35, -0.42, 0.62], pose: hookOf(B, h.r), e: [s * 0.35, 0.10, -0.93], give: 0.9 }, { at: h.grip, c: p, q });
      return one(-s, { p: [p[0] + K.x - s * 0.012, p[1] + K.y, p[2] + K.z], n: [-s * 0.34, 0.86, 0.06], f: [s * 0.30, -0.30, 0.82], pose: hookOf(B, 0.010), e: [-s * 0.46, 0.02, -0.88], give: 0.9 }, o);
    },
    /* A GUITAR AS IT IS PLAYED (h.play: the places on it): its back against his belly, the neck up and away to the other
       side with that hand round it from below, this arm over its body and the hand before the strings. */
    play(B, h, s) {
      const P = h.play || { neck: [0, 0.03, -0.35], r: 0.021, rest: [0, 0, 0.18], strings: [0, 0.06, 0.17] }, g = -s, flat = (v, n) => v.addScaledVector(n, -v.dot(n)).normalize();
      const N = new V3(g * 0.90, 0.40, 0.16).normalize(), F = flat(new V3(0, 0.14, 1), N), z = N.clone().negate(), q = new QT().setFromRotationMatrix(_m.makeBasis(new V3().crossVectors(F, z), F, z));
      const y = B.hip + 0.165, c = [s * 0.055, y, B.front(y - 0.10, y + 0.12, 0.16) + 0.008], at = (p, dz) => new V3(p[0] - P.rest[0], p[1] - P.rest[1], p[2] - P.rest[2] + (dz || 0)).applyQuaternion(q).add(_a.fromArray(c));
      const f = flat(new V3(0, 0.62, 0.78), N), n = new V3().crossVectors(N, f); if (n.y > 0) n.negate(); const pose = wrapOf(B, P.r), fret = (dz) => ({ p: at(P.neck, dz).toArray(), n: n.toArray(), f: f.toArray(), pose, e: [g * 0.42, -0.90, -0.10], give: 0.85 });
      const o = one(s, { p: at(P.strings).addScaledVector(F, 0.036).toArray(), n: F.toArray(), f: flat(new V3(g * 0.84, -0.52, 0.06), F).toArray(), pose: "card", e: [s * 0.84, 0.22, -0.46], give: 0.6 }, { at: P.rest, c, q, look: 0.10, tilt: s * 0.03, lean: -0.01, alt: { side: g, C: fret(0.085) } });
      return one(g, fret(0), o);
    },
    /* ON THE BACK, on two straps (they are part of what he wears: entities/wornkit.js) */
    back(B, h) {
      const y = B.sh - 0.02 - h.box[1] / 2, z = -(B.rear(y - h.box[1] * 0.3, y + h.box[1] * 0.35) + h.box[0] / 2 - 0.004);
      return { c: [0, y, z], q: turn(Y, Math.PI / 2), lean: Math.min(0.10, 0.02 + h.kg * 0.005), strap: h.pack ? { pack: 1, H: h.box[1], D: h.box[0], W: h.box[2], y, z } : null };
    },
    /* A LONG BAG ACROSS THE BACK, one end up at the shoulder its strap goes over, the other
       down at the far hip; the hand of that shoulder has hold of the strap on his chest. */
    sling(B, h, s) {
      const b = h.box, i = sorted(b), L = b[i[2]], H = b[1], D = b[0] === L ? b[2] : b[0], tip = s * 0.50, y = B.hip + 0.155, z = -(B.rear(y - 0.14, y + 0.20, 0.14) + D / 2 + 0.002);
      const q = mul(turn(AXES[2], tip), turn(Y, Math.PI / 2));
      const o = { c: [0, y, z], q, lean: Math.min(0.13, 0.03 + h.kg * 0.0055), sway: 0, strap: { s, L, H, D, tip, y, z } };
      // where the strap crosses his chest, and the way it runs there
      const t = 0.27, x0 = B.ax * 0.57, y0 = B.sh + 0.070, x1 = -B.side(-s, B.hip + 0.13) * 0.93, y1 = B.hip + 0.13, dx = x0 - x1, dy = y0 - y1, dl = Math.hypot(dx, dy), cx = s * lerp(x0, x1, t), cy = lerp(y0, y1, t);
      return one(s, { p: [cx, cy, B.front(cy, cy, 0.06) + 0.026], n: [s * 0.16, 0, 0.98], f: [-s * dy / dl, dx / dl, 0.06], pose: hookOf(B, 0.0065), e: [s * 0.60, -0.78, 0.0], give: 0.95 }, o);
    },
    // a case held out flat before the belt, its hinge to him: open, whoever stands before him looks into it
    out(B, h) {
      const b = h.box, i = sorted(b), T = b[i[0]], up = new V3().fromArray(h.up || [0, 1, 0]), th = AXES[i[0]].clone(), sd = new V3().crossVectors(up, th), H = Math.abs(up.x * b[0]) + Math.abs(up.y * b[1]) + Math.abs(up.z * b[2]), L = Math.abs(sd.x * b[0]) + Math.abs(sd.y * b[1]) + Math.abs(sd.z * b[2]);
      const y = B.hip + 0.075, z = B.front(y, y + 0.12, L / 2) + 0.035 + H / 2, q = new QT().setFromRotationMatrix(_m.makeBasis(AXES[2], AXES[1], _c.set(-1, 0, 0))).multiply(new QT().setFromRotationMatrix(_m2.makeBasis(up, th, sd)).invert());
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
    /* A TELEPHONE: read, the thumb on the glass; at the ear; up before the eyes to film, or lying across, a hand
       at each end; its lamp held out before him. */
    read(B, h, s) { const c = [s * 0.050, B.sh - 0.135, B.front(B.sh - 0.20, B.sh - 0.05, 0.06) + 0.250]; return inPalm(B, h, s, "face", c, facing(B, c, s * 0.10, 0.06), [s * 0.41, -0.46, -0.79], { look: 0.34 }); },
    ear(B, h, s) {
      const A = atEar(B, h, s), N = B.ch.neck; if (!A) return HOLDS.read(B, h, s); N.updateMatrix(); N.matrix.decompose(_a, _q, _s);
      return inPalm(B, h, s, "ear", _b.copy(A.c).applyQuaternion(_q).addScaledVector(_a, B.k).toArray(), _q.clone().multiply(A.q), [s * 0.42, -0.68, 0.56], { tilt: -s * 0.15, head: 1 });
    },
    film(B, h, s) {
      const E = eyes(B), wide = h.both, c = [E[0] + (wide ? 0 : s * 0.045), E[1] - 0.115, E[2] + 0.30]; if (!wide) return inPalm(B, h, s, "rim", c, facing(B, c, s * 0.04, 0.07), [s * 0.44, -0.72, -0.54], { look: 0.05 });
      const q = facing(B, c, -Math.PI / 2, 0.07), o = inPalm(B, h, s, "end", c, q, [s * 0.52, -0.74, -0.42], { look: 0.05 }); return inPalm(B, h, -s, "end", c, q, [-s * 0.52, -0.74, -0.42], o);
    },
    // upright in the fist before him; on the flat of the hand, the fingers up its far side
    fist(B, h, s) { const y = B.hip + 0.235, c = [s * 0.165, y, B.front(y, y + 0.05) + 0.20]; return inGrip(B, h, s, c, stood(h, s, 0.12, -0.10), [s * 0.28, -0.30, -0.91]); },
    palm(B, h, s) { const y = B.hip + 0.205, c = [s * 0.150, y + h.thick, B.front(y, y + 0.06) + 0.10 + h.reach]; return inGrip(B, h, s, c, stood(h, s, 0, 0.16), [s * 0.34, -0.20, -0.92]); },
    // a cigarette (its filter at its origin), out of the palm between the first two fingers, that hand low beside him
    cig(B, h, s) {
      const S = B.hand, m = s > 0 ? -1 : 1, a = pointOf("cig"), y = B.hip + 0.13, p = [s * 0.25, y, B.front(y, y, 0.1) + 0.05];
      return one(s, { p, n: [s * 0.86, 0.42, 0.28], f: [-s * 0.16, -0.36, 0.92], pose: "cig", e: [s * 0.14, 0.38, -0.91], give: 0.7 }, { c: p, q: null, seat: { p: new V3(a[0] * m * S, a[1] * S - h.grip[1], a[2] * S), q: new QT() } });
    },
    lamp(B, h, s) { const y = B.sh - 0.10, c = [s * 0.12, y, B.front(y, y + 0.05) + 0.30], q = facing(B, c, 0, 0); return inPalm(B, h, s, "rim", c, q, [s * 0.40, -0.72, -0.57], {}); },
  };
  /* THE SAME HAND WITH THE SAME THING IN IT AT HIS MOUTH, as his head is turned now (carry.raise). */
  const RAISE = {
    // (a case on its wheels stands: his hand lies on its handle)
    pull(B, h, s) { return { p: [s * (B.ax + 0.085), h.grip[1], 0.05], n: [0, 0.80, 0.60], f: [-s * 0.06, -0.58, 0.81], pose: hookOf(B, h.r), e: [s * 0.32, 0.10, -0.94], give: 0.9 }; },
    cig(B, h, s) {
      const S = B.hand, a = pointOf("cig"); CBZ.charMouthAt(B.ch, _c); const M = [_c.x * B.k, _c.y * B.k, _c.z * B.k]; _q3.copy(B.ch.neck.quaternion); const n = _a.set(s * 0.30, -0.10, 1).applyQuaternion(_q3).toArray(), f = _a.set(-s * 0.52, 0.80, 0.10).applyQuaternion(_q3).toArray();
      return { p: M, n, f, pose: "cig", c: [a[0], a[1] - h.grip[1] / S, a[2]], e: [s * 0.55, -0.80, -0.12], give: 0.8 };
    },
  };
  // where his eyes are, the head up and straight
  function eyes(B) { const N = B.ch.neck, R = B.ch.faceRest || {}, P = N.position, S = N.scale; return [0, (P.y + (0.30 + (R.eyeY || 0)) * S.y) * B.k, (P.z + (R.eyeZ || 0.21) * S.z) * B.k]; }      // (character.js counts eyeY from 0.30 up)
  // a flat thing standing at c with its face to his eyes (they are `nod` lower by then), leaning over by `roll`
  function facing(B, c, roll, nod) { const E = eyes(B), z = new V3(E[0] * 0.5 - c[0] * 0.5, E[1] - nod - c[1], E[2] + nod * 0.5 - c[2]).normalize(), x = new V3().crossVectors(Y, z).normalize(); return new QT().setFromRotationMatrix(_m.makeBasis(x, new V3().crossVectors(z, x), z)).multiply(turn(AXES[2], -roll)); }
  /* ANYTHING IN ONE HAND. Where it lies there is said here, in the right hand's own metres: its point o at c, turned by q
     in the real one. How the hand closes on it there is the hands' own business (systems/fphands.js grasp).
     feel: what of it a hand feels, in its own frame: { box: half sizes }, { r, h, ax: round about that axis } or { ball },
     `at` there, tipped ahead by `tip`; the first is the part he has hold of. */
  const CLASPS = Object.create(null), FLIP = new M4().makeScale(-1, 1, 1), NIL = new V3(), ORIGIN = [0, 0, 0], PALM_AT = [0, -14, -60];
  function clasp(...a) { const was = CLASPS[a[0]]; if (was) return was; const it = claspSteps(...a); let r; while (!(r = it.next()).done); return r.value; }
  function* claspSteps(key, S, s, feel, o, c, q, thumb) {
    const F = CBZ.fpHands, k = s > 0 ? -1 : 1, z = 1 / S;
    const M = new M4().compose(new V3(c[0] * k, c[1], c[2]), q, new V3(z, z, z)).multiply(new M4().makeTranslation(-o[0], -o[1], -o[2])); if (k < 0) M.premultiply(FLIP);
    const own = feel.map((f) => { const m = new M4().makeTranslation(...(f.at || ORIGIN)); if (f.tip) m.multiply(new M4().makeRotationX(f.tip)); return m.premultiply(M); }), half = (f) => f.box || [0, 1, 2].map((i) => f.ball || (i === (f.ax == null ? 1 : f.ax) ? f.h : f.r)), lies = thumb !== "wrap";
    const solids = feel[0].ball ? null : feel.map((f, i) => Object.assign({ k: z, inv: own[i].clone().invert().elements, c: NIL }, f.box ? { kind: 0, hx: f.box[0], hy: f.box[1], hz: f.box[2] } : { kind: 1, ax: f.ax == null ? 1 : f.ax, hy: f.h, r: f.r }));
    // (the part he has hold of, as a bar across his fingers)
    const ax = [0, 1, 2].map((i) => new V3().setFromMatrixColumn(own[0], i).normalize()), i0 = [0, 1, 2].sort((i, j) => Math.abs(ax[j].x) - Math.abs(ax[i].x))[0], i1 = (i0 + 1) % 3, i2 = (i0 + 2) % 3, H = half(feel[0]), hw = H[i1] * z, hh = H[i2] * z, at = new V3().setFromMatrixPosition(own[0]), to = new V3(PALM_AT[0], PALM_AT[1] - (lies ? 0 : 4), PALM_AT[2]).multiplyScalar(0.001);
    const G = yield* F.graspSteps({ side: 1, k: 1, name: key, thumb, solids, flat: lies, prism: { o: at, axis: ax[i0], u: ax[i1], hw, hh, rc: feel[0].ball || (feel[0].r && i0 === (feel[0].ax == null ? 1 : feel[0].ax)) ? hw : 0.002, hl: H[i0] * z }, n: Y, heading: new V3(0, 0, -1), at, pins: [[PALM_AT, to, Y, 1], [PALM_AT, to, X, 1], [PALM_AT, to, new V3(0, 0, 1), 1]] });
    const cc = [c[0] - G.p.x, c[1] - G.p.y, c[2] - G.p.z], p = new V3(cc[0] * k, cc[1], cc[2]).multiplyScalar(S);
    return (CLASPS[key] = { c: cc, pose: F.registerPose(G.pose), q, seat: { p: p.clone().sub(_a.fromArray(o).applyQuaternion(q)), q }, how: G });
  }
  /* A FLAT THING across the palm: how far it is turned to the thumb and tipped, a point of its near edge under the hand,
     how far that is above its foot; for a small hand (0.827) and a large one (0.973). The thumb goes over that edge on to
     its face, or along it. */
  const LIES = {
    face: [[0.939, 0.053, -0.0286, -0.0243, -0.0314, 0.0300], [0.791, 0.057, -0.0363, -0.0255, -0.0436, 0.0302]],
    ear: [[0.140, 0.200, -0.0457, -0.0140, -0.0877, 0.0244], [0.240, 0.089, -0.0324, -0.0154, -0.0778, 0.0239]],
    rim: [[0.818, 0.001, -0.0567, -0.0277, -0.0447, 0.0342], [0.839, 0.078, -0.0302, -0.0233, -0.0413, 0.0150]],
    end: [[0.623, 0.412, -0.0271, -0.0131, -0.0981, 0.0105], [0.556, 0.282, -0.0314, -0.0156, -0.1109, 0.0189]],
  };
  // (hands come in fiftieths, as in fistGrip: a street of people does not need a grip each)
  // (known ones by one number, as the key of flatOf says it: hand, side and box in millimetres)
  const KNOWN = new Map(), LIE = { face: 0, ear: 1, rim: 2, end: 3 };
  function flatGrip(S, s, b, lies) {
    const w = Math.round(b[0] * 1000), l = Math.round(b[1] * 1000), d = Math.round(b[2] * 1000), fits = w >= 0 && w < 1024 && l >= 0 && l < 1024 && d >= 0 && d < 1024;
    const n = fits ? (((Math.round(S * 50) * 2 + (s > 0 ? 1 : 0)) * 4 + LIE[lies]) * 1024 + w) * 1048576 + l * 1024 + d : 0, was = fits ? KNOWN.get(n) : undefined; if (was) return was;
    const g = flatOf(S, s, b, lies), G = Array.isArray(g) ? clasp(...g) : g; if (fits) KNOWN.set(n, G); return G;
  }
  /* IS HIS HAND ON A TELEPHONE KNOWN YET? The first of a size of hand to take one was 50 to 100 ms in the step he took it out:
     its fingers are closed one at a time first, and he takes it out then, a second later at the most. */
  const flatJobs = new Map();
  function flatReady(S, s, b, lies) {
    const g = flatOf(S, s, b, lies); if (!Array.isArray(g) || !CBZ.inPieces || CBZ.cardUp || !CBZ.waited) return true;
    let w = flatJobs.get(g[0]); if (!w) flatJobs.set(g[0], w = { t: CBZ.waited(), J: CBZ.inPieces(claspSteps(...g), { name: "a hand on a phone", near: true }) });
    if (!w.J.done && CBZ.waited() - w.t < 1000) return false; flatJobs.delete(g[0]); return true;
  }
  // (what is known of it, or what clasp is to be asked)
  function flatOf(S, s, b, lies) {
    S = Math.round(S * 50) / 50;
    const end = lies === "end", key = lies + (s > 0 ? "l" : "r") + [S, b[0], b[1], b[2]].map((v) => ":" + Math.round(v * 1000)).join(""), was = CLASPS[key]; if (was) return was;
    const k = s > 0 ? -1 : 1, L = LIES[lies], u = cl((S - 0.827) / 0.146, -0.2, 1.3), p = L[0].map((v, i) => lerp(v, L[1][i], u)), w = (end ? b[1] : b[0]) / S, l = (end ? b[0] : b[1]) / S, d = b[2] / S;
    // t up it from its foot, m across it to the far edge, n out of its back
    const sa = Math.sin(p[0]), ca = Math.cos(p[0]), sb = Math.sin(p[1]), cb = Math.cos(p[1]), t = [-sa, 0, -ca], m = [ca * cb, -sb, -sa * cb], n = [ca * sb, cb, -sa * sb], v = (a, z) => new V3(a[0] * k * z, a[1] * z, a[2] * z);
    const c = [0, 1, 2].map((i) => p[2 + i] + m[i] * w / 2 + t[i] * (l / 2 - p[5]) - n[i] * d / 2), q = new QT().setFromRotationMatrix(_m.makeBasis(v(m, -k), v(t, 1), v(n, -1))); if (end) q.multiply(turn(AXES[2], Math.PI / 2));
    return [key, S, s, [{ box: [b[0] / 2, b[1] / 2, b[2] / 2] }], ORIGIN, c, q, lies === "rim" || lies === "ear" ? "rim" : "face"];
  }
  // the frame with a's direction along `up` and b's along `side`; and the turn that lays a thing's own `up` and `back` on two such
  const axes = (up, side) => { const u = _a.copy(up).normalize(), v = _b.copy(side).addScaledVector(u, -u.dot(side)).normalize(); return new QT().setFromRotationMatrix(_m.makeBasis(u, v, _c.crossVectors(u, v))); };
  const layTo = (h, up, side) => { const q = axes(_n.fromArray(h.up), _f.fromArray(h.back)).invert(); return axes(up, side).multiply(q); };
  // up, its back to the palm of the hand beside it (fist), or its long side across him (palm): tipped ahead by tip, turned in to him by yaw
  function stood(h, s, tip, yaw) { const q = _q3.setFromAxisAngle(Y, -s * yaw).multiply(_q2.setFromAxisAngle(X, tip)).clone(); return layTo(h, new V3(0, 1, 0).applyQuaternion(q), new V3(h.how === "palm" ? -s : s, 0, 0).applyQuaternion(q)); }
  /* A THING WITH A SHAPE (h.feel). h.up: to the thumb (fist), or away from the palm (palm); h.back: into the palm, or across
     it to the little finger; h.thick: from h.grip to the side the palm is on; h.reach (palm): from h.grip to the edge at
     the heel of the hand. */
  function shapeGrip(S, h, s) {
    S = Math.round(S * 50) / 50;
    const key = h.id + (s > 0 ? "l:" : "r:") + Math.round(S * 1000), was = CLASPS[key]; if (was) return was; const k = s > 0 ? -1 : 1, flat = h.how === "palm";
    return clasp(key, S, s, h.feel, h.grip || h.mid, flat ? [h.slide || 0, -(0.0145 + h.thick / S), -(0.055 + h.reach / S)] : [-0.005, -(0.0145 + h.thick / S), -0.083 + 0.10 * Math.max(0, h.thick / S - 0.030)],
      layTo(h, flat ? new V3(0, -1, 0) : new V3(-k, 0, 0), flat ? new V3(k, 0, 0) : new V3(0, 1, 0)), "wrap");
  }
  // the hand that goes with what is to stand at c, turned so
  function handAt(G, c, q, e, give) { const hq = q.clone().multiply(_q3.copy(G.q).invert()); return { p: c, n: new V3(0, 1, 0).applyQuaternion(hq).toArray(), f: new V3(0, 0, -1).applyQuaternion(hq).toArray(), c: G.c, pose: G.pose, e, give }; }
  function inPalm(B, h, s, lies, c, q, e, o) { const G = flatGrip(B.hand, s, h.box, lies); if (!o.seat) o.seat = G.seat; if (!o.c) { o.c = c; o.q = q; } return one(s, handAt(G, c, q, e, 0.85), o); }
  function inGrip(B, h, s, c, q, e, o) { const G = shapeGrip(B.hand, h, s); return one(s, handAt(G, c, q, e, 0.75), Object.assign({ c, q, seat: G.seat }, o)); }
  /* AGAINST THE SIDE OF HIS HEAD: how a flat glass lies on the ear and the cheek of this very head, its upper end at
     the ear, its foot by the jaw. In metres from the neck's pivot, the head straight. */
  const LAID = new WeakMap();
  // (the same head, the same glass, the same size of it: one number. A head new to this is measured in rooms that are kept)
  let _seen = new Uint8Array(0), _near = new Float64Array(3072);
  function atEar(B, h, s) {
    const ch = B.ch, g = ch.head && ch.head.geometry, lm = CBZ.charHeadLandmarks && CBZ.charHeadLandmarks(ch); if (!g || !lm || !ch.neck) return null;
    let K = LAID.get(g); if (!K) LAID.set(g, K = new Map()); const L = h.box[1], W = h.box[0], D = h.box[2], sc = ch.neck.scale;
    const key = (s > 0 ? 1 : 0) + 2 * (Math.round(sc.x * 1000 * lm.hk) + 16384 * (Math.round(D * 2000) + 16384 * Math.round((h.cup || 0) * 2000))), was = K.get(key); if (was) return was;
    const kx = sc.x * B.k, ky = sc.y * B.k, kz = sc.z * B.k, E0 = Math.abs(lm.lobe[0]) * kx, E1 = (lm.lobe[1] + 0.050 * lm.hk) * ky, E2 = lm.lobe[2] * kz, P = g.attributes.position, ix = g.index;
    if (_seen.length < P.count) _seen = new Uint8Array(P.count + 512); else _seen.fill(0, 0, P.count); if (_near.length < P.count * 3) _near = new Float64Array(P.count * 3 + 1536); const seen = _seen, V = _near; let nv = 0;
    ch.head.updateMatrix(); for (let i = 0, n = ix ? ix.count : P.count; i < n; i++) { const j = ix ? ix.getX(i) : i; if (seen[j]) continue; seen[j] = 1; _a.fromBufferAttribute(P, j).applyMatrix4(ch.head.matrix); const x = _a.x * s * kx, y = _a.y * ky, z = _a.z * kz; if (x > 0.015 && y > E1 - 0.17 && y < E1 + 0.06) { V[nv] = x; V[nv + 1] = y; V[nv + 2] = z; nv += 3; } }
    const up = 0.86, cu = Math.cos(up), su = Math.sin(up); let found = false, best = 0, m0 = 0, m1 = 0, m2 = 0, p0 = 0, p1 = 0, p2 = 0, q0 = 0, q1 = 0, q2 = 0;      // (the best: its middle m, out of his head p, up the glass q)
    for (let yaw = 0; yaw < 0.62; yaw += 0.05) for (let tip = -0.10; tip < 0.13; tip += 0.05) {
      // o out of his head, a up the glass to the ear, b across it; x is out to that side
      const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tip), st = Math.sin(tip), o0 = cy * ct, o1 = -st, o2 = sy * ct, e0 = sy * cu, e1 = su, e2 = -cy * cu, ao = e0 * o0 + e1 * o1 + e2 * o2, al = Math.sqrt(1 - ao * ao), a0 = (e0 - o0 * ao) / al, a1 = (e1 - o1 * ao) / al, a2 = (e2 - o2 * ao) / al, b0 = o1 * a2 - o2 * a1, b1 = o2 * a0 - o0 * a2, b2 = o0 * a1 - o1 * a0;
      let far = -1; for (let i = 0; i < nv; i += 3) { const x = V[i] - E0, y = V[i + 1] - E1, z = V[i + 2] - E2, v = x * a0 + y * a1 + z * a2, w = x * b0 + y * b1 + z * b2; if (v > 0.026 || v < 0.022 - L || w > W / 2 || w < -W / 2) continue; const q = x * o0 + y * o1 + z * o2; if (q > far) far = q; }
      far += (h.cup || 0) - 0.004; const r0 = E0 + o0 * (far + D / 2) - a0 * (L / 2 - 0.024), cost = r0 * 2 + (r0 - a0 * L / 2) + Math.max(0, far) * 0.6;      // (an ear gives a little)
      if (!found || cost < best) { found = true; best = cost; m0 = r0; m1 = E1 + o1 * (far + D / 2) - a1 * (L / 2 - 0.024); m2 = E2 + o2 * (far + D / 2) - a2 * (L / 2 - 0.024); p0 = o0; p1 = o1; p2 = o2; q0 = a0; q1 = a1; q2 = a2; }
    }
    _b.set(q0 * s, q1, q2); _c.set(-p0 * s, -p1, -p2); const at = { c: new V3(m0 * s, m1, m2), q: new QT().setFromRotationMatrix(_m.makeBasis(_a.crossVectors(_b, _c), _b, _c)) };
    K.set(key, at); return at;
  }
  /* THE HAND AT HIS EAR as HOLDS.ear has it, for whoever has it there already: he turns his head every picture, and the whole
     hold was made again each time to read four rows of it. Filled in place (solveArm keeps none of it). */
  const _EC = { p: [0, 0, 0], n: [0, 0, 0], f: [0, 0, 0], c: null, pose: "", e: [0, -0.68, 0.56], give: 0.85 }, _eq = new QT();
  function earAgain(B, h, s) {
    const A = atEar(B, h, s), N = B.ch.neck; if (!A) return null; N.updateMatrix(); N.matrix.decompose(_a, _q, _s);
    _b.copy(A.c).applyQuaternion(_q).addScaledVector(_a, B.k).toArray(_EC.p); _eq.copy(_q).multiply(A.q);
    const G = flatGrip(B.hand, s, h.box, "ear"); _eq.multiply(_q3.copy(G.q).invert());
    _a.set(0, 1, 0).applyQuaternion(_eq).toArray(_EC.n); _a.set(0, 0, -1).applyQuaternion(_eq).toArray(_EC.f);
    _EC.c = G.c; _EC.pose = G.pose; _EC.e[0] = s * 0.42; return _EC;
  }
  function mouth(B) { const ch = B.ch; if (!CBZ.charMouthAt || !ch.faceRest || !ch.neck) return [0, B.sh + 0.20, 0.12]; const x = ch.neck.rotation.x, y = ch.neck.rotation.y, z = ch.neck.rotation.z; ch.neck.rotation.set(0, 0, 0); CBZ.charMouthAt(ch, _c); ch.neck.rotation.set(x, y, z); ch.neck.updateMatrix(); return [_c.x * B.k, _c.y * B.k, _c.z * B.k]; }

  const LIVE = { hang: 1, neck: 1, pull: 1 }, LAP = { hang: 1, arms: 1, one: 1, under: 1, sheet: 1, shoulder: 1, pull: 1, sling: 1, out: 1 };      // (LAP: what he takes on his knees when he sits)
  /* A THING THAT HANGS. How far out the arm must go for it to clear his leg, how much of the
     walk's swing is left in that arm, how the thing is turned under the fist. */
  function hangOf(B, h, s, how) {
    const T = h.long && Math.abs(h.long[0]) > 0.9 ? h.box[2] : h.up && Math.abs(h.up[0]) > 0.9 ? h.box[1] : h.box[0];
    const pose = how === "neck" ? "neck" : hookOf(B, h.r), c = pointOf(pose), reach = B.arm + B.fore - c[2] * B.hand;
    // (the bag's own middle is not always under its handle)
    const wide = how === "neck" ? h.r : T / 2, clear = B.side(s, B.hip - 0.05, B.hip + 0.03) + wide + 0.012;
    const out = how === "pull" ? 0.10 : cl(Math.asin(cl((clear - c[1] * B.hand - B.ax) / reach, -0.2, 0.6)), 0.06, 0.40);
    const up = new V3().fromArray(h.up || [0, 1, 0]), fw = new V3().fromArray(h.long || [0, 0, 1]), sd = new V3().crossVectors(up, fw);
    const q0 = new QT().setFromRotationMatrix(_m.makeBasis(sd, up, fw)).invert(); if (s < 0 !== !!h.about) q0.premultiply(turn(Y, Math.PI));
    const G = how === "neck" ? h.neck : h.grip, low = up.x ? G[0] : G[1];
    return { pose, c, out, q0, G, low, swing: how === "neck" ? 0.30 : h.light ? 0.24 : lerp(0.17, 0.07, cl(h.kg / 14, 0, 1)), bend: how === "neck" ? 0.20 : 0.05, sway: s * Math.min(0.115, h.kg * 0.0068), slack: h.soft ? 0.7 : 1, wheel: h.wheel || null };
  }

  // ---- slots ---------------------------------------------------------------------------
  const WHO = new WeakMap(), other = (s) => (s === "l" ? "r" : "l"), keyOf = (s) => (s === "l" ? "la" : "ra");
  function taken(ch, side) { const L = ch._carry; if (L) for (let i = 0; i < L.length; i++) if (L[i].on[keyOf(side)]) return L[i]; return null; }
  function armLost(ch, side) { const p = ch.parts && ch.parts[keyOf(side)]; return !p || p.visible === false || !(ch.low && ch.low[keyOf(side)]); }
  function boxOf(obj) {
    const g = obj.geometry; if (g) { if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox; }
    const b = new THREE.Box3(), p = obj.parent, m = new M4(); if (!obj.children.length) return null;
    obj.updateWorldMatrix(true, true); m.copy(obj.matrixWorld).invert(); b.makeEmpty(); void p;
    obj.traverse((o) => { if (o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.union(new THREE.Box3().copy(o.geometry.boundingBox).applyMatrix4(_m2.multiplyMatrices(m, o.matrixWorld))); } });
    return b.isEmpty() ? null : b;
  }
  // (a hat with a brim leaves no room for a crate beside the head)
  const brim = (ch) => { const a = ch._hw && ch._hw.active; return !!(a && /^(fedora|trilby|cowboy|bucket|sun|campaign|straw)/.test(a.key || "")); };
  const sizeOf = (z, out) => (Array.isArray(z) ? out.fromArray(z) : out.setScalar(z));
  function numbers(obj, o) {
    const h = Object.assign({}, obj.userData.hold || (CBZ.itemHold && CBZ.itemHold(obj.userData.itemAsset || "", boxOf(obj))) || { kg: 1, how: "hand", box: [0.1, 0.1, 0.1] }, o.hold || null);
    if (!h.box) { const b = boxOf(obj); h.box = b ? [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z] : [0.3, 0.3, 0.3]; if (b && !h.mid) h.mid = [(b.max.x + b.min.x) / 2, (b.max.y + b.min.y) / 2, (b.max.z + b.min.z) / 2]; }
    if (!h.mid) h.mid = [0, h.box[1] / 2, 0];
    if (!h.kg) h.kg = 1;
    const z = sizeOf((o && o.scale) || obj.userData.size || 1, _w); if (!h.sized && (z.x !== 1 || z.y !== 1 || z.z !== 1)) for (const k of ["box", "mid", "grip", "neck", "ear", "wheel", "out"]) if (h[k]) h[k] = h[k].map((v, i) => v * z.getComponent(i));
    h.sized = 1; return h;      // (his slot's numbers are given back to him for the set-down)
  }
  const worldScale = (o) => { o.updateWorldMatrix(true, false); o.getWorldScale(_s); return (Math.abs(_s.x) + Math.abs(_s.y) + Math.abs(_s.z)) / 3 || 1; };

  // by its handle, a thing whose two ends are alike hangs the way round it stood (h.about: not as hangOf has it)
  const foremost = (ch, h, q) => { ch.group.getWorldQuaternion(_q).invert().multiply(q); return _a.fromArray(h.long || [0, 0, 1]).applyQuaternion(_q).z >= 0; };
  // which way, and in which hand
  function wayOf(ch, h, o, H) {
    let how = o.how || h.how; if (how === "arms" && h.one) how = "one"; if (how === "shoulder" && brim(ch)) how = "arms"; if (!HOLDS[how] && !LIVE[how] && how !== "hand") how = h.grip ? "hang" : "hand";
    let side = o.side || (H && H.side) || (!taken(ch, "l") && !armLost(ch, "l") ? "l" : "r"); if (armLost(ch, side)) { side = other(side); if (armLost(ch, side)) return null; }
    return { how, side };
  }
  function carry(ch, obj, o) {
    if (!ch || !obj || !ch.body || !ch.parts || !ch.low) return null;
    o = o || {}; const L = ch._carry; let H = L && L.find((q) => q.obj === obj);
    let h = numbers(obj, o); const way = wayOf(ch, h, o, H); if (!way) return null; const how = way.how, side = way.side;
    if (o.wear) { o.wear(how); h = numbers(obj, o); }
    if (how === "arms") h.turn = o.grab ? quarter(ch, h, o.grab.q) : H && H.kind === "arms" ? H.h.turn : h.turn;
    if (LIVE[how] && h.plain) h.about = o.grab ? foremost(ch, h, o.grab.q) !== (side === "l") : !!(H && H.h.about);
    if (!H) {
      H = { ch, obj, h, how, side, kg: h.kg, keep: !!o.keep, onDrop: o.onDrop || null, on: { la: null, ra: null }, from: null, k: 1, T: 0.4, live: null, fit: null, par: null, size: sizeOf(o.scale || obj.userData.size || 1, new V3()),
        th: 0, thv: 0, ph: 0, phv: 0, px: null, pz: 0, vx: 0, vz: 0, rx: 0, rz: 0, rl: 0, e: 0, lift: 0, head: null, lid: 0, lidTo: 0, round: null, via: null, wx: null, wz: 0, state: "", sway: 0, lean: 0, look: 0, tilt: 0, strap: null, pen: null, alt: null, lev: null, stand: null, tame: null, t: 0, own: false, bent: 0, bent0: 0, eye: null, vm: null, vmParts: null, near: null, move: null, pose: "" };
      const list = L || (ch._carry = []); list.push(H); WHO.set(obj, ch);
    } else { H.h = h; H.how = how; H.side = side; H.kg = h.kg; sizeOf(o.scale || obj.userData.size || 1, H.size); if (o.keep != null) H.keep = !!o.keep; if (o.onDrop) H.onDrop = o.onDrop; }
    H.state = "";
    if (!settle(H, how, !!o.now, o.grab)) { off(H); return null; }
    if (o.T) H.T = o.T;
    if (ch.group) ch.group._cbzInstancedAll = false;                    // (pedinstance.js: something of his is new)
    return H;
  }

  /* The thing taken into this way of holding it, from wherever it and the arms are. */
  function settle(H, how, at, grab) {
    const ch = H.ch, B = measure(ch); if (!B) return false;
    const s = H.side === "l" ? 1 : -1, o = H.obj, h = H.h, off0 = o.parent === ch.body ? VIA[H.kind] : null, worn = off0 && WORN[H.kind], hung = H.live && H.kind !== "pull" && o.parent === H.par ? H.live : null;
    strapOff(H); H.on.la = H.on.ra = null; H.live = H.fit = H.C = H.glue = H.via = H.round = H.eye = H.up = H.alt = H.lev = H.stand = H.tame = null; H.dir = 1; H.kind = how; H.sway = H.lean = H.look = H.tilt = 0;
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
      H.lean = F.lean || 0; H.sway = F.sway || 0; H.look = F.look || 0; H.tilt = F.tilt || 0; H.alt = F.alt ? { key: F.alt.side > 0 ? "la" : "ra", A: solveArm(B, F.alt.side, F.alt.C) } : null;
      H.head = null; if (F.seat && H.on[keyOf(H.side)]) { par = ch.parts[keyOf(H.side)].userData.cap; H.fit = F.seat; if (F.head) H.head = { q: ch.neck.quaternion.clone(), look: 0, tilt: 0 }; }
      else if (F.inHand) { par = ch.parts[keyOf(H.side)].userData.cap; H.fit = inFist(B, h, s, "card", H.side); }
      else { // (its middle, or the point of it that is named, comes to c)
        const q = F.q, at0 = F.at || h.mid, k = keyOf(H.side); _a.fromArray(at0).applyQuaternion(q); H.fit = { p: new V3().fromArray(F.c).sub(_a), q }; H.C = F;
        // (out of nowhere it comes up in the hand, and is in it from then on)
        if (RISES[how] && !at && !o.parent && H.on[k]) { par = ch.parts[k].userData.cap; H.fit = inHand(ch, B, k, H.on[k], H.fit); H.C = null; }
      }
      if (how === "clip" && h.pen !== 0 && H.on[keyOf(other(H.side))]) H.pen = penIn(B, ch, other(H.side)); if (F.strap && CBZ.wornKit && CBZ.wornKit.sling) { H.strap = CBZ.wornKit.sling(ch, F.strap, h.strapHex || 0x1d1e21); if (H.strap) { H.strap.userData.noBodyVolume = true; ch.body.add(H.strap); } }
    }
    // what was held in that hand only for as long as it was asked for (a telephone, an umbrella) goes away first
    for (const q of ch._carry.slice()) if (q !== H && q.ask && (q.on.la && H.on.la || q.on.ra && H.on.ra)) pocket(ch, q.ask);
    // from where it is
    o.updateWorldMatrix(true, false); _m.copy(o.matrixWorld); const far = !o.parent;
    if (grab && H.C) { const x = new V3().setFromMatrixPosition(_m), q = new QT(); _m.decompose(_a, q, _s); H.glue = glueOf(H, grab, x, q); }
    const ps = worldScale(par); par.updateWorldMatrix(true, false);
    if (o.parent !== par) { if (o.parent) o.parent.remove(o); par.add(o); }
    o.userData.noBodyVolume = true; o.visible = true; H.par = par; H.ps = ps;
    if (H.fit) { H.P = H.fit.p.clone().multiplyScalar(1 / ps); H.Q = H.fit.q; }
    H.from = { P: new V3(), Q: new QT(), S: new V3(), la: grabArm(ch, "la"), ra: grabArm(ch, "ra") };
    _m2.copy(par.matrixWorld).invert().multiply(_m).decompose(H.from.P, H.from.Q, H.from.S);
    // (too far to have been in his hands: it is there, it does not fly in)
    if (far || H.from.P.length() * ps > 3.2) { H.from.P = null; }
    if (grab && H.live && how !== "pull") level(H, _q.setFromRotationMatrix(_m2.extractRotation(_m)));
    H.T = 0.34 + Math.min(0.30, H.kg * 0.018); H.k = at ? 1 : 0;
    const by = VIA[how] || off0, key = keyOf(H.side);
    if (H.from.P && !grab && (worn ? how === "hang" || how === "neck" : WORN[how] && hung)) { H.round = roundOf(H, B, s, hung); H.T = 0.60 + Math.min(0.25, H.kg * 0.012); if (!H.on[key]) H.on[key] = { until: true, q: new QT(), e: 0, pz: 0, h: REST[key].clone(), pose: "relaxed" }; }      // (until: this arm has nothing more to do with it once it is there)
    else if (by && H.from.P && H.P) H.via = by(B, s).multiplyScalar(2 / ps).addScaledVector(H.from.P, -0.5).addScaledVector(H.P, -0.5);
    for (const k of ["la", "ra"]) { const A = H.on[k], F = H.from[k]; if (!A || (H.round && k === key)) continue; CBZ.charSetHandPose(ch, k === "la" ? "l" : "r", A.pose); if (F && H.k < 1) ch.parts[k].userData.cap.quaternion.copy(F.h); }      // (new fingers put the wrist straight; it is still as it was)
    if (H.on.la || H.on.ra) { const c = ch._stA; if (ch._stHk > 0 && CBZ.stands && c) CBZ.stands.clear(ch, 0); }
    if (H.live) hangThing(ch, H, 1); else place(H);
    weigh(ch); ch._tierN = (ch._tierN | 0) + 1;                 // (there is something new on him: entities/pedinstance.js)
    return true;
  }
  function grabArm(ch, k) { const p = ch.parts[k], l = ch.low[k], c = p && p.userData.cap; return p && l ? { q: p.quaternion.clone(), e: l.rotation.x, pz: p.position.z, h: c ? c.quaternion.clone() : new QT() } : null; }
  // the same place of a thing, told from the hand that has it there
  const RISES = { cup: 1, horn: 1, brolly: 1 };
  function inHand(ch, B, k, A, fit) {
    const cap = ch.parts[k].userData.cap, was = grabArm(ch, k); poseArm(ch, k, A); cap.updateWorldMatrix(true, false);
    _m.compose(_a.copy(fit.p).multiplyScalar(B.u), fit.q, _s.set(1, 1, 1)).premultiply(ch.body.matrixWorld).premultiply(_m2.copy(cap.matrixWorld).invert()); const p = new V3(), q = new QT(); _m.decompose(p, q, _s); p.multiplyScalar(worldScale(cap)); poseArm(ch, k, was); return { p, q };
  }
  // fixed in the fist: its grip on the hand's own axis, its long way along it (or, a flat thing, in the pinch)
  function inFist(B, h, s, pose, side) {
    const c = pointOf(pose), mir = side === "l" ? -1 : 1, S = B.hand, G = h.grip || h.mid, q = new QT();
    if (h.turn) q.setFromEuler(new THREE.Euler(h.turn[0], h.turn[1] * mir, h.turn[2] * mir));
    else if (pose === "card") { const i = sorted(h.box); q.copy(new QT().setFromRotationMatrix(_m.makeBasis(new V3(0, 0, h.away ? 1 : -1), new V3(0, 1, 0), new V3(h.away ? -1 : 1, 0, 0)))).multiply(laid(i[2], i[0], i[1])); }      // (away: its far end to the fingertips)
    else { const up = new V3().fromArray(h.long || (h.box[1] >= h.box[0] && h.box[1] >= h.box[2] ? [0, 1, 0] : h.box[2] > h.box[0] ? [0, 0, 1] : [1, 0, 0])), fw = new V3().fromArray(h.up || (Math.abs(up.y) > 0.5 ? [0, 0, 1] : [0, 1, 0])), sd = new V3().crossVectors(up, fw);
      // the thing's grip axis to the thumb, its `up` out over the knuckles
      q.setFromRotationMatrix(_m.makeBasis(new V3().crossVectors(new V3(-mir, 0, 0), new V3(0, 0, -1)), new V3(-mir, 0, 0), new V3(0, 0, -1))).multiply(_q.setFromRotationMatrix(_m2.makeBasis(sd, up, fw)).invert()); }
    _a.fromArray(G).applyQuaternion(q);
    return { p: new V3(c[0] * mir * S, c[1] * S, c[2] * S).sub(_a), q: q.clone() };
  }
  // what goes up on to the back or the shoulder goes round him, not through him
  const VIA = { sling: (B, s) => new V3(s * 0.52, B.sh * 0.90, 0.16), back: (B) => new V3(0.50, B.sh * 0.95, 0.10), shoulder: (B, s) => new V3(s * 0.36, B.sh + 0.10, 0.44) };
  /* FROM THE HAND ON TO HIS BACK, OR OFF IT INTO THE HAND: round that side of him and lying along him all the way. The hand
     has it by its handle where it is beside him: he swings it back and it goes on round, or it comes round to where his hand
     waits for it. from, to: where its middle is about his spine (an angle from right behind him, how far out, how high) and
     how it is turned, in his own frame. */
  const WORN = { sling: 1, back: 1 };
  function roundOf(H, B, s, hung) {
    const h = H.h, L = H.live || hung, at = (c, q) => ({ a: Math.atan2(s * c.x, -c.z), r: Math.hypot(c.x, c.z), y: c.y, q });
    _m2.copy(H.ch.body.matrixWorld).invert().multiply(_m).decompose(_a, _q, _s); const from = at(_a.multiplyScalar(B.k).add(_b.fromArray(h.mid).applyQuaternion(_q)), _q.clone()); let to;
    if (H.live) { const R = B.arm + B.fore - L.c[2] * B.hand; to = at(_b.fromArray(h.mid).sub(_c.fromArray(L.G)).applyQuaternion(L.q0).add(_c.set(s * (B.ax + Math.sin(L.out) * R), B.sh - Math.cos(L.out) * R, 0.02)), L.q0); }
    else to = at(_b.fromArray(H.C.c), H.fit.q);
    const y = Math.min(from.y, to.y), wide = B.side(s, y, y + 0.25) + h.box[sorted(h.box)[0]] / 2 + 0.10;
    return { from, to, s, off: !!H.live, bulge: Math.max(0, wide - (from.r + to.r) / 2), G: L.G, c: L.c, pose: L.pose, was: H.ch.parts[keyOf(H.side)].userData.cap.userData.handPose, hold: { p: [0, 0, 0], n: [0, 0, 0], f: [0, -1, 0], e: [0, 0.8, -0.2], c: L.c, pose: L.pose, give: 0.95 } };
  }
  // -> its middle (_rc) and its turn (_rq) now, and where its handle is then (_rg), metres in his own frame
  const _rc = new V3(), _rq = new QT(), _rg = new V3();
  function roundAt(H, k) {
    const W = H.round, F = W.from, T = W.to, v = sm(cl(k, 0, 1)), a = lerp(F.a, T.a, v), r = lerp(F.r, T.r, v) + W.bulge * Math.sin(Math.PI * v), low = W.off ? cl((v - 0.10) / 0.90, 0, 1) : cl(v / 0.90, 0, 1);
    _rc.set(W.s * r * Math.sin(a), lerp(F.y, T.y, low), -r * Math.cos(a)); _rq.copy(F.q).slerp(T.q, v);
    _rg.fromArray(W.G).sub(_b.fromArray(H.h.mid)).applyQuaternion(_rq).add(_rc); return a;
  }
  // how much of it hangs from the hand
  const MEET = 0.70, inHandNow = (H) => (H.round.off ? sm(cl((H.k - MEET + 0.04) / 0.10, 0, 1)) : 1 - sm(cl((H.k - 0.94 + MEET) / 0.10, 0, 1)));
  // its place in the world (_m)
  function roundPlace(H) {
    const ch = H.ch, B = measure(ch), cap = ch.parts[keyOf(H.side)].userData.cap, w = cap ? inHandNow(H) : 0; roundAt(H, H.k); ch.body.updateWorldMatrix(true, false);
    if (w > 0) { cap.updateWorldMatrix(true, false); const W = H.round; ch.body.worldToLocal(_a.set(W.c[0] * (cap.userData.side < 0 ? -1 : 1), W.c[1], W.c[2]).applyMatrix4(cap.matrixWorld)).multiplyScalar(B.k).sub(_rg); _rc.addScaledVector(_a, w * (1 - sm(cl((_a.length() - 0.10) / 0.22, 0, 1)))); }      // (a hand that is off with a gun does not take it along)
    _rc.sub(_b.fromArray(H.h.mid).applyQuaternion(_rq)).multiplyScalar(B.u); return _m.compose(_rc, _rq, _s.copy(H.size).multiplyScalar(B.u)).premultiply(ch.body.matrixWorld);
  }
  // his arm meanwhile: to the handle where he meets it, with that, and on to how it is to be
  function roundArm(H, key, A, e, pz) {
    const ch = H.ch, W = H.round, B = measure(ch), k = H.k, a = roundAt(H, W.off ? Math.max(k, MEET) : Math.min(k, 1 - MEET)), C = W.hold, F = H.from[key], sa = W.s * Math.sin(a), ca = -Math.cos(a);
    _rg.toArray(C.p); C.n[0] = sa * 0.95; C.n[1] = 0.12; C.n[2] = ca * 0.95; C.e[0] = W.s * 0.30; const S = solveArm(B, W.s, C, _GO[key]), w1 = W.off ? sm(cl((k - 0.20) / (MEET - 0.20), 0, 1)) : sm(cl(k / 0.15, 0, 1)), w2 = W.off ? sm(cl((k - MEET) / (1 - MEET), 0, 1)) : sm(cl((k - 0.34) / 0.50, 0, 1));
    const O = _RA; O.q.copy(F.q); O.e = F.e; O.pz = F.pz; O.h.copy(F.h); if (S) { O.q.slerp(S.q, w1); O.e = lerp(O.e, S.e, w1); O.pz = lerp(O.pz, S.pz, w1); O.h.slerp(S.h, w1); }
    O.q.slerp(A.q, w2); O.e = lerp(O.e, e, w2); O.pz = lerp(O.pz, pz, w2); O.h.slerp(A.h, w2); return O;
  }
  const _RA = armOf();
  // where it is, of the way from where he took it to how he holds it, in the frame it hangs in
  const _wq = new QT();
  function way(H, p, q) {
    const F = H.from, u = H.k >= 1 || !F || !F.P ? 1 : sm(cl(H.k, 0, 1)), i = 1 - u; if (u >= 1) { p.copy(H.P); q.copy(H.Q); return 1; }
    if (H.via) p.set(0, 0, 0).addScaledVector(F.P, i * i).addScaledVector(H.via, 2 * i * u).addScaledVector(H.P, u * u); else p.copy(F.P).lerp(H.P, u);
    if (!H.own) { q.copy(F.Q).slerp(H.Q, u); return u; }
    // (bent over it, he keeps it level: F.Q is as it lay under a back at H.bent0, now that back is at H.bent)
    q.setFromAxisAngle(X, H.bent0).multiply(F.Q).slerp(H.Q, u).premultiply(_wq.setFromAxisAngle(X, -H.bent)); return u;
  }
  function place(H) {
    if (H.live) return; const o = H.obj;
    if (H.round && H.k < 1) { roundPlace(H); o.parent.updateWorldMatrix(true, false); _m2.copy(o.parent.matrixWorld).invert().multiply(_m).decompose(o.position, o.quaternion, o.scale); if (H.strap) H.strap.visible = H.k > 0.8; return; }
    const u = way(H, o.position, o.quaternion); _s.copy(H.size).multiplyScalar(1 / H.ps);
    if (u >= 1) o.scale.copy(_s); else o.scale.copy(H.from.S).lerp(_s, u);
    if (H.strap) H.strap.visible = u > 0.86;
    if (H.kind === "brolly" && H.k < 1) { const w = lerp(0.14, 1, sm(cl((H.k - 0.45) / 0.55, 0, 1))); o.scale.x *= w; o.scale.z *= w; }        // (shut until his arm is up)
  }
  /* THE HANDS STAY ON IT while it goes from the one place to the other: each hold in the thing's own
     frame, where it lay (a) and as he carries it (b). */
  function onIt(C, x, q) { const i = new QT().copy(q).invert(), v = (a, n) => { const w = a.isVector3 ? a.clone() : new V3().fromArray(a); if (!n) w.sub(x); return w.applyQuaternion(i); }; return { p: v(C.p), n: v(C.n, 1), f: v(C.f, 1), e: C.e ? v(C.e, 1) : null, c: C.c || pointOf(C.pose), pose: C.pose, give: C.give, h: handQ(v(C.n, 1), v(C.f, 1)) }; }
  // a hand whose back looks n and whose fingers go f
  function handQ(n, f) { f = f.clone().normalize(); n = n.clone().addScaledVector(f, -f.dot(n)).normalize(); const z = f.clone().negate(); return new QT().setFromRotationMatrix(new M4().makeBasis(new V3().crossVectors(n, z), n, z)); }
  function glueOf(H, G, x, q) { const g = {}; for (const k of ["la", "ra"]) { const a = G[k], b = H.C[k]; if (a && b) g[k] = { a: onIt(a, x, q), b: onIt(b, H.fit.p, H.fit.q) }; else if (a || b) g[k] = null; } return g; }
  const _gp = new V3(), _gq = new QT(), _gh = new QT(), _GC = { p: [0, 0, 0], n: [0, 0, 0], f: [0, 0, 0], e: [0, 0, 0], c: [0, 0, 0], pose: "", give: 0.8 };
  function along(ch, H, key, g) {
    const B = measure(ch), a = g.a, b = g.b, u = sm(cl((H.k - 0.12) / 0.62, 0, 1)); way(H, _gp, _gq); _gp.multiplyScalar(H.ps);
    const mix = (x, y, at, out) => { _a.copy(x).lerp(y, u).applyQuaternion(_gq); if (at) _a.add(_gp); _a.toArray(out); };
    mix(a.p, b.p, 1, _GC.p); _gh.copy(a.h).slerp(b.h, u).premultiply(_gq); _a.set(0, 1, 0).applyQuaternion(_gh).toArray(_GC.n); _a.set(0, 0, -1).applyQuaternion(_gh).toArray(_GC.f); _b.copy(a.f).negate(); _w.copy(b.f).negate(); mix(a.e || _b, b.e || _w, 0, _GC.e);
    for (let i = 0; i < 3; i++) _GC.c[i] = lerp(a.c[i], b.c[i], u); _GC.pose = u < 0.5 ? a.pose : b.pose; _GC.give = 0.95;
    return solveArm(B, key === "la" ? 1 : -1, _GC, _GO[key]);
  }
  const _GO = { la: armOf(), ra: armOf() };
  // the pen he writes with, between thumb and finger, its point down on the paper
  function penIn(B, ch, side) {
    const cap = ch.parts[keyOf(side)].userData.cap, o = cap && carry.model("pen"); if (!o) return null; const c = pointOf("card"), mir = side === "l" ? -1 : 1, z = 1 / worldScale(cap);
    o.quaternion.setFromUnitVectors(AXES[2], _a.set(-mir * 0.18, 0.70, 0.69).normalize()); o.scale.setScalar(z); o.position.set(c[0] * mir, c[1], c[2]).addScaledVector(_a, 0.028 * z); cap.add(o); return o;
  }
  function strapOff(H) { if (H.pen) { if (H.pen.parent) H.pen.parent.remove(H.pen); H.pen = null; } if (H.strap) { if (H.strap.parent) H.strap.parent.remove(H.strap); H.strap = null; } }

  // what it does to his back, his step and his pace (entities/gait.js reads these)
  const NONE = [], AHEAD = { arms: 1, tray: 1, show: 1, present: 1, sheet: 1, out: 1, lap: 1, play: 1, back: -1, sling: -1 };
  function weigh(ch) {
    const L = ch._carry || NONE, W = ch._wornLoad; if (!L.length && !W) { ch.loadKg = ch.loadSide = ch.loadFore = ch.loadLean = ch.loadTip = 0; return; }
    let kg = 0, side = 0, fore = 0, lean = 0, tip = 0; if (L.length) L.look = L.tilt = 0;
    if (W) { kg = W.kg; if (W.side) side = W.side * W.kg; else fore = -W.kg; lean = W.side ? 0 : 0.015 + 0.005 * W.kg; }          // (what he wears: entities/wornkit.js)
    for (const H of L) {
      const w = H.kind === "pull" ? H.kg * 0.12 : H.kg, f = AHEAD[H.kind] || 0;        // (on wheels it is the floor's)
      kg += w; if (f) fore += f * w; else side += H.side === "l" ? w : -w;
      lean += H.lean; tip += H.sway; L.look = Math.max(L.look, H.look || 0); L.tilt += H.tilt || 0;
    }
    ch.loadKg = kg; ch.loadSide = Math.abs(side) > 0.35 * kg ? Math.sign(side) : 0; ch.loadFore = Math.abs(fore) > 0.5 * kg ? Math.sign(fore) : 0;
    ch.loadLean = cl(lean, -0.15, 0.16); ch.loadTip = cl(tip, -0.13, 0.13);
  }

  // (from: the body he has now. One let go in his sleep is built again, city/peds.js rigRebuild, and H.ch is the one before)
  function off(H, from) {
    const ch = from || H.ch, L = ch._carry; if (!L) return; const i = L.indexOf(H); if (i >= 0) L.splice(i, 1); strapOff(H); lensOff(H); const w = WHO.get(H.obj); if (w === ch || w === H.ch) WHO.delete(H.obj);   // (somebody else may have it by now)
   
    for (const k of ["la", "ra"]) if (H.on[k]) {
      const p = ch.parts && ch.parts[k]; if (!p) continue; const cap = p.userData.cap, now = grabArm(ch, k), was = H.on[k].free ? null : now;
      if (cap && !cap.userData._planted) { CBZ.charSetHandPose(ch, k === "la" ? "l" : "r", "relaxed"); if (now) cap.quaternion.copy(now.h); }      // (the thing may still hang on that wrist)
      if (was) { was.k = 0; (ch._carryHome || (ch._carryHome = {}))[k] = was; }
    }
    if (!L.length) ch._carry = null; weigh(ch); ch._tierN = (ch._tierN | 0) + 1;
  }
  // what moves of him besides his joints because he holds something, for whoever draws a crowd by its joints (entities/pedinstance.js)
  const _moves = new Set();
  carry.joints = function (ch) {
    const L = ch._carry || NONE, home = ch._carryHome; _moves.clear(); let la = !!(home && home.la), ra = !!(home && home.ra);
    for (let i = 0; i < L.length; i++) { const H = L[i]; _moves.add(H.obj); if (H.pen) _moves.add(H.pen); if (H.on.la) la = true; if (H.on.ra) ra = true; }
    if (la) { const u = ch.parts.la.userData; _moves.add(u.cap); if (u.lower) _moves.add(u.lower); }
    if (ra) { const u = ch.parts.ra.userData; _moves.add(u.cap); if (u.lower) _moves.add(u.lower); }
    return _moves;
  };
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
    const H = pick(ch, w); if (!H) return null; off(H, ch);
    if (o && o.leave) return H.obj;                                      // (whoever asks has it already)
    return free(H);
  };
  /* A blow, a fall, a death: it leaves his hands with the speed he had, and falls as itself. */
  const _go = { x: 0, z: 0 };
  carry.spill = function (ch, v, only) {
    const L = ch && ch._carry; if (!L) return 0; let n = 0; if (!v) { const G = ch._gv; v = _go; v.x = G && G.init ? G.vx || 0 : 0; v.z = G && G.init ? G.vz || 0 : 0; }
    for (const H of L.slice()) {
      if (only ? H.obj !== only : H.keep || H.how === "back" || H.how === "sling") continue;
      const fn = H.onDrop; off(H); const o = free(H); n++;
      if (fn && fn(o, v) === true) continue;
      loose(o, H.h, v, ch);
    }
    return n;
  };
  carry.clear = function (ch) {
    if (!ch) return; if (ch._phone) pocket(ch, ch._phone); if (ch._brolly) pocket(ch, ch._brolly, 1);
    while (ch._carry && ch._carry.length) { const o = ch._carry[ch._carry.length - 1].obj; off(ch._carry[ch._carry.length - 1]); if (o.parent) o.parent.remove(o); }
    ch._carryHome = null;
  };
  // (what it is made of, as the debris has it: how it bounces and slides)
  const FALLS = (h) => (h.soft ? "dirt" : h.kg > 5 ? "wood" : "plastic");
  function loose(o, h, v, ch) {
    const vx = v ? v.x || 0 : 0, vz = v ? v.z || 0 : 0;
    if (CBZ.debris && CBZ.debris.adopt) {
      try { const r = CBZ.debris.adopt(o, { whole: "all", kind: FALLS(h), snap: false, owner: "carried", solid: h.kg > 3, velocity: { x: vx, y: 0.3, z: vz }, angular: { x: vz * 0.8, y: 0.6, z: -vx * 0.8 } }); if (r && r.pieces > 0) { if (o.parent) o.parent.remove(o); return; } } catch (e) { /* it lies where he stood */ }
    }
    const y = CBZ.floorAt ? CBZ.floorAt(o.position.x, o.position.z, o.position.y) : null, g = ch && ch.group ? ch.group.position.y : 0; o.rotation.set(0, o.rotation.y, 0); o.position.y = Number.isFinite(y) && y > g - 2 ? y : g;
    carry.leave(o, 90);
  }
  // it lies about for a while and is cleared away when nobody looks
  carry.leave = function (o, s) {
    setTimeout(function go() {
      if (!o.parent || WHO.get(o)) return; const p = o.getWorldPosition(new V3()), U = CBZ.leave && CBZ.leave.unseen;
      if (U && !U({ x: p.x, y: p.y, z: p.z })) setTimeout(go, 9000); else o.parent.remove(o);
    }, s * 1000);
  };
  carry.as = function (ch, obj, how, o) { return ch && ch._carry && ch._carry.some((H) => H.obj === obj) ? carry(ch, obj, Object.assign({ how }, o)) : null; };
  // it stands (or lies, as it is made to) somewhere in the world, on nobody
  carry.put = function (obj, root, x, y, z, yaw) {
    if (!obj) return null; const ch = carry.who(obj); if (ch) carry.drop(ch, obj, { leave: true }); if (obj.parent !== root) { if (obj.parent) obj.parent.remove(obj); if (root) root.add(obj); }
    obj.visible = true; obj.userData.noBodyVolume = false; obj.position.set(x, y, z); obj.rotation.set(0, yaw || 0, 0); sizeOf(obj.userData.size || 1, obj.scale); obj.updateMatrixWorld(true); return obj;
  };
  carry.who = function (obj) { return (obj && WHO.get(obj)) || null; };
  /* WHAT THE PLAYER HAS WITH HIM, asked every tick for as long as he has it: in his hand while that is
     free; a bag with a strap goes over his shoulder for a gun or a fight, anything else is put away. */
  carry.player = function (obj, o) {
    const p = CBZ.player, ch = CBZ.playerChar; if (!ch || !p || !obj) return false; const H = pick(ch, obj), h = obj.userData.hold || {}, sits = p.dead || p.driving, busy = sits || (p._fighting || 0) > 0 || !!(CBZ.cityHasGun && CBZ.cityHasGun()), how = (o && o.how) || h.how;
    if (busy && (sits || !h.rings)) { if (H) { carry.drop(ch, obj, { leave: true }); if (obj.parent) obj.parent.remove(obj); } return false; }
    const as = busy ? "sling" : how; if (!H || H.want !== as) { const N = carry(ch, obj, Object.assign({ keep: true }, o, { how: as })); if (N) N.want = as; return !!N; }
    return true;
  };
  // his body was bent after animChar had it (a take, a set-down): what hangs, hangs from where he is now
  carry.again = function (ch) { if (!ch || !ch._carry) return; carry.arms(ch, 0, 0, true); carry.frame(ch, 0); };
  carry.open = function (ch, obj, k) { const H = pick(ch, obj); if (H) H.lidTo = cl(+k || 0, 0, 1); return !!H; };
  carry.raise = function (ch, obj, k) {
    const H = pick(ch, obj), R = H && RAISE[H.kind]; if (!R || !CBZ.charMouthAt || !ch.faceRest || !ch.neck) return false; const U = H.up || (H.up = { A: null, q: new QT(), k: 0 });
    if (k > 0 && (!U.A || Math.abs(U.q.dot(ch.neck.quaternion)) < 0.99996)) { U.q.copy(ch.neck.quaternion); const B = measure(ch), s = H.side === "l" ? 1 : -1; U.A = B && solveArm(B, s, R(B, H.h, s), U.A || undefined); }
    U.k = cl(k, 0, 1); return !!U.A;
  };
  carry.of = function (ch, side) { const H = ch && ch._carry ? taken(ch, side) : null; return H ? H.obj : null; };
  carry.has = function (ch, obj) { return !!(ch && ch._carry && ch._carry.some((H) => H.obj === obj)); };
  carry.slot = pick;
  carry.busy = function (ch, side) { return !!(ch && ch._carry && taken(ch, side)); };
  carry.hands = function (ch) { const l = ch && ch._carry && taken(ch, "l"), r = ch && ch._carry && taken(ch, "r"); return l ? r ? 2 : 1 : r ? -1 : 0; };
  carry.model = function (kind, o) { return CBZ.itemAssetBaked ? CBZ.itemAssetBaked(null, null, null, Object.assign({ kind }, o)) : null; };
  carry.state = function (ch, obj) { const H = pick(ch, obj); return H ? { how: H.kind, side: H.side, pitch: +H.th.toFixed(3), roll: +H.ph.toFixed(3), open: +H.lid.toFixed(2), k: +H.k.toFixed(2) } : null; };
  carry._shape = shapeGrip; carry._flat = flatGrip; carry.grip = (ch, h, side) => shapeGrip(measure(ch).hand, h, side === "l" ? 1 : -1);
  carry.weigh = weigh; carry.measure = measure; carry.solve = solveArm; carry.HOLDS = HOLDS; carry.numbers = numbers;

  // ---- taken up, set down (systems/verbs_pickup.js bends him to it) ------------------------------
  const BOXY = { arms: 1, one: 1, under: 1, shoulder: 1, sheet: 1, out: 1, present: 1, lap: 1, play: 1 };
  /* WHERE HE TAKES HOLD OF IT where it lies (world, at x turned q), he looking along d (level, from him
     to it): by its handle, its two sides, or a small thing in one hand. */
  carry.grips = function (ch, obj, o, x, q, d) {
    const B = measure(ch), h = numbers(obj, o || {}), way = B && wayOf(ch, h, o || {}, pick(ch, obj)); if (!way) return null;
    const how = way.how, s = way.side === "l" ? 1 : -1, lat = new V3(d.z, 0, -d.x), at = (a) => new V3().fromArray(a).applyQuaternion(q).add(x), ax = AXES.map((a) => a.clone().applyQuaternion(q));
    const iu = [0, 1, 2].sort((i, j) => Math.abs(ax[j].y) - Math.abs(ax[i].y))[0], flat = [0, 1, 2].filter((i) => i !== iu).sort((i, j) => Math.abs(ax[j].dot(lat)) - Math.abs(ax[i].dot(lat))); if (h.box[flat[0]] > 0.95 && h.box[flat[1]] < 0.95) flat.reverse();
    const ia = flat[0], c = at(h.mid), hi = h.box[iu], wide = h.box[ia], G = { how, side: way.side, kg: h.kg, la: null, ra: null, mid: c, low: c.y - hi / 2, high: c.y + hi / 2, deep: h.box[flat[1]], x: x.clone(), q: q.clone() };
    const grip = how === "neck" ? h.neck : BOXY[how] || how === "cup" ? null : h.grip, set = (z, C) => { G[z > 0 ? "la" : "ra"] = C; };
    if (grip && how !== "card" && how !== "hand" && how !== "clip") {
      const run = new V3().fromArray(h.long || [0, 0, 1]).applyQuaternion(q), n = how === "neck" ? d.clone() : new V3().crossVectors(run, Y); if (n.lengthSq() < 0.05) n.copy(d); n.setY(0).normalize(); if (n.dot(_a.copy(d).multiplyScalar(0.8).addScaledVector(lat, 0.6 * s)) < 0) n.negate();
      set(s, { p: at(grip), n, f: new V3(0, -1, 0).addScaledVector(d, 0.28).normalize(), pose: how === "neck" ? "neck" : hookOf(B, h.r), give: 0.9 }); G.deep = Math.min(G.deep, 0.34);
    } else if ((BOXY[how] || h.tray || how === "sling" || how === "back") && (wide > 0.15 || h.kg > 3)) {
      const a = ax[ia].clone().setY(0).normalize(); if (a.dot(lat) < 0) a.negate(); const w = Math.min(wide / 2, 0.42), y = G.low + Math.min(0.10, hi * 0.5);
      for (const z of [1, -1]) set(z, { p: c.clone().addScaledVector(a, z * w).setY(y), n: a.clone().multiplyScalar(z), f: d.clone().multiplyScalar(0.62).add(_a.set(0, -0.78, 0)), pose: "plant", give: 0.9, e: d.clone().multiplyScalar(-0.75).add(_a.set(0, 0.66, 0)).addScaledVector(a, z * 0.2) });
    } else {
      const thin = Math.min(h.box[0], h.box[1], h.box[2]) < 0.022, lies = hi < 0.03;
      set(s, thin || lies ? { p: at(h.grip || h.mid), n: new V3(0, 0.86, 0).addScaledVector(d, -0.50), f: d.clone().multiplyScalar(0.80).add(_a.set(0, -0.60, 0)), pose: "card", give: 0.9 }
        : { p: at(h.grip || h.mid), n: lat.clone().multiplyScalar(s * 0.96).addScaledVector(d, -0.10), f: d.clone().multiplyScalar(0.92).add(_a.set(0, -0.36, 0)), pose: wrapOf(B, h.r || Math.min(h.box[0], h.box[2]) / 2), give: 0.9 });
    }
    return G;
  };
  /* The rig stands, for this moment, as he will when he has hold of it: his arms on it, and where it is
     then in the frame it is to ride in. */
  carry.aim = function (ch, obj, G) {
    const B = measure(ch), R = { la: null, ra: null, G, P: new V3(), Q: new QT(), S: new V3() }, b = ch.body; b.updateWorldMatrix(true, false);
    for (const k of ["la", "ra"]) if (G[k]) { const C = G[k]; b.getWorldQuaternion(_q).invert(); const v = (w) => w.clone().applyQuaternion(_q).toArray(), p = b.worldToLocal(C.p.clone()).multiplyScalar(B.k).toArray(); R[k] = solveArm(B, k === "la" ? 1 : -1, { p, n: v(C.n), f: v(C.f), e: C.e ? v(C.e) : null, pose: C.pose, c: C.c, give: C.give }); }
    let par = b; const was = {}, H = pick(ch, obj), k = keyOf(G.side), cap = ch.parts[k].userData.cap, inCap = !!(H && H.par === cap);
    if (inCap || (LIVE[G.how] && G.how !== "pull")) { const A = R[k]; par = inCap ? cap : (G.side === "l" ? ch.sockets.leftHand : ch.sockets.rightHand) || ch.low[k]; if (A) { was.k = k; was.a = grabArm(ch, k); poseArm(ch, k, A); } }
    else if (G.how === "pull") par = ch.group;
    par.updateWorldMatrix(true, false); _m.copy(par.matrixWorld).invert().multiply(_m2.compose(G.x, G.q, worldS(obj))).decompose(R.P, R.Q, R.S); if (was.k) poseArm(ch, was.k, was.a);
    return R;
  };
  const worldS = (o) => sizeOf(o.userData.size || 1, _s);
  function poseArm(ch, k, A) { const p = ch.parts[k], c = p.userData.cap; p.quaternion.copy(A.q); ch.low[k].rotation.set(A.e, 0, 0); p.position.z = A.pz; if (c) c.quaternion.copy(A.h); }
  carry.poseArm = function (ch, side, A, k) {                               // part of the way there from wherever that arm is
    const key = keyOf(side), p = ch.parts[key], l = ch.low[key], c = p && p.userData.cap; if (!p || !l) return; p.quaternion.slerp(A.q, k); l.rotation.set(Math.min(0, lerp(l.rotation.x, A.e, k)), 0, 0); p.position.z = lerp(p.position.z, A.pz, k); if (c && !c.userData._planted) { c.quaternion.copy(REST[key]).slerp(A.h, k); CBZ.charWristTwist(ch, side); }
  };
  // from how he holds it back to where it is to lie (R: aim), T seconds; it is still his until he is told to drop it
  carry.lower = function (ch, obj, R, T) {
    const H = pick(ch, obj); if (!H || !R) return false; H.from = { P: R.P, Q: R.Q, S: R.S, la: R.la || grabArm(ch, "la"), ra: R.ra || grabArm(ch, "ra") }; H.dir = -1; H.T = T; H.k = 1; H.eye = H.round = H.lev = H.tame = null; H.stand = H.live && H.kind !== "pull" ? R.G.q.clone() : null;
    H.glue = H.C ? glueOf(H, R.G, R.G.x, R.G.q) : null; const by = VIA[H.kind]; H.via = by && H.P ? by(measure(ch), H.side === "l" ? 1 : -1).multiplyScalar(2 / H.ps).addScaledVector(R.P, -0.5).addScaledVector(H.P, -0.5) : null; return true;
  };

  /* HELD OUT to where it is to go (G: its place there, x and q in the world, and his hands on it, as grips has them),
     k of the way: asked for on every step, after animChar. No G: it comes back to him. */
  carry.toward = function (ch, obj, G, k, lens) {
    const H = pick(ch, obj); if (!H) return false; if (!G) { H.near = null; if (H.own) { H.own = false; H.T = 0.3; } return true; }
    const i = 1 - k; H.near = { H, G, k: i, W: new M4().compose(G.x, G.q, worldS(obj)) }; if (lens) return true;              // (nobody sees his body)
    const R = carry.aim(ch, obj, G); H.from = { P: R.P, Q: R.Q, S: R.S, la: R.la || grabArm(ch, "la"), ra: R.ra || grabArm(ch, "ra") }; H.glue = H.via = H.round = null; H.own = true; H.dir = 1; H.bent = H.bent0 = 0; H.k = i; if (H.live && H.kind !== "pull") level(H, G.q);
    for (const key of ["la", "ra"]) if (R[key]) { const side = key === "la" ? "l" : "r"; if (k > 0.5) CBZ.charSetHandPose(ch, side, R[key].pose); carry.poseArm(ch, side, R[key], sm(k)); }      // (new fingers put the wrist straight)
    place(H); return true;
  };

  /* AS HE HOLDS IT, BUT MOVED, in his own frame about the hand that has it: m { x, y, z metres to his left, up, ahead;
     tipped ahead by pitch, turned to his left by yaw }. Asked for on every step, after animChar; no m: as he held it. */
  const _sw3 = new QT(), _swb = new QT();
  carry.sway = function (ch, obj, m, lens) {
    const H = pick(ch, obj), C = H && H.C; if (!C || C.inHand || !H.fit) return false; H.move = m || null; if (!m || lens) return carry.toward(ch, obj, null);
    const B = measure(ch), b = ch.body, v = (a) => a.isVector3 ? a.clone() : new V3().fromArray(a), c = v(C.c); b.updateWorldMatrix(true, false); b.getWorldQuaternion(_swb); _sw3.setFromEuler(_e.set(m.pitch || 0, m.yaw || 0, m.roll || 0, "YXZ"));
    const at = (p) => b.localToWorld(p.sub(c).applyQuaternion(_sw3).add(c).add(_a.set(m.x || 0, m.y || 0, m.z || 0)).multiplyScalar(1 / B.k)), to = (a) => v(a).applyQuaternion(_sw3).applyQuaternion(_swb);
    const G = { how: H.kind, side: H.side, x: at(H.fit.p.clone()), q: _swb.clone().multiply(_sw3).multiply(H.fit.q), la: null, ra: null };
    for (const k of ["la", "ra"]) if (C[k] && H.on[k]) G[k] = { p: at(v(C[k].p)), n: to(C[k].n), f: to(C[k].f), e: C[k].e ? v(C[k].e).applyQuaternion(_swb) : null, pose: C[k].pose, c: C[k].c, give: C[k].give };
    return carry.toward(ch, obj, G, 1);
  };

  /* FROM HAND TO HAND. a has obj and gives it to b (people: { char, pos }; the player is CBZ.player). He turns to him and
     holds it out between them: a thing with a handle in both his hands by its two ends, so that its handle is free for
     the other. The other's hands come to it, both have it for a moment, and the first lets go.
     o: how, side, keep as carry's (for b); wait: for how many seconds he holds it out to somebody who is not near enough
     (then b has it all the same); onTaken(H), onDone(). -> its entry { done, cancel() }, or null: there was nothing to see */
  const GIVES = [], OUT = { x: 0, y: 0, z: 0, pitch: 0 }, REACH = 0.42, BOTH = 0.13, _d = new V3();
  const person = (p) => (p === CBZ.player || (p && p.isPlayer) ? { ch: CBZ.playerChar, pos: CBZ.player.pos, me: true, gone: CBZ.player.dead || CBZ.player.driving } : { ch: p && (p.char || p.ch || (p.parts ? p : null)), pos: p && (p.pos || (p.group && p.group.position)), me: false, gone: !p || p.dead || p.ko > 0 });
  const turnTo = (ch, d, k) => { let r = Math.atan2(d.x, d.z) - ch.group.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r)); ch.group.rotation.y += r * k; };
  carry.give = function (a, b, obj, o) {
    o = o || {}; const A = person(a), W = { a, b, obj, o, A: A.ch, B: person(b).ch, t: 0, u: 0, r: 0, both: 0, R: null, from: null, x: null, q: null, h: null, two: false, done: false, cancel() { hand(W, null); } };
    const H = pick(A.ch, obj); if (!H || !W.B || !W.B.body || A.gone || person(b).gone || !A.pos || !measure(A.ch) || !measure(W.B)) { hand(W, null); return null; }
    const h = W.h = H.h, way = wayOf(W.B, h, o, null); if (!way) { hand(W, null); return null; }
    W.way = way; W.grip = !!(h.grip && LIVE[way.how] && way.how !== "neck"); W.two = BOXY[H.kind] || H.kind === "arms" || h.tray || (W.grip && Math.max(h.box[0], h.box[2]) > 0.20);
    if (W.two && H.kind !== "arms") carry(A.ch, obj, { how: "arms", T: 0.45 }); GIVES.push(W); return W;
  };
  // it is b's (GB: his hands are on it already, and both straighten up after it)
  function hand(W, GB) {
    if (W.done) return; const o = W.o; if (W.A && carry.has(W.A, W.obj)) carry.drop(W.A, W.obj, { leave: true });
    const H = W.B && !person(W.b).gone ? carry(W.B, W.obj, { how: o.how, side: W.way ? W.way.side : o.side, keep: o.keep, grab: GB, T: GB ? 0.62 : 0 }) : null;
    W.done = true; W.out = GB && H ? 1 : 0; if (W.A) W.A._nod = 0; if (W.B) W.B._nod = 0; const i = GIVES.indexOf(W); if (!W.out && i >= 0) GIVES.splice(i, 1); if (o.onTaken) o.onTaken(H); if (!W.out && o.onDone) o.onDone();
  }
  function parting(W, i, dt) {
    W.out = Math.max(0, W.out - dt / 0.45); const v = sm(W.out); if (!v || !person(W.b).ch || person(W.b).ch !== W.B || !carry.has(W.B, W.obj)) { GIVES.splice(i, 1); W.B._nod = 0; if (W.o.onDone) W.o.onDone(); return; }
    if (person(W.a).ch === W.A) bow(W.A, 0.10 * v, 0); bow(W.B, 0.12 * v, 0.40 * v); carry.again(W.B);
  }
  carry.giving = (obj) => GIVES.some((W) => W.obj === obj);
  carry.giveTick = function (dt) {
    for (let i = GIVES.length - 1; i >= 0; i--) {
      const W = GIVES[i]; if (W.done) { parting(W, i, dt); continue; } const a = person(W.a), b = person(W.b), H = pick(W.A, W.obj); if (!H) { W.done = true; W.A._nod = W.B._nod = 0; GIVES.splice(i, 1); continue; }                 // (it is not his to give any more)
      if (a.gone || b.gone || a.ch !== W.A || b.ch !== W.B || wanted(W.A)) { hand(W, null); continue; }
      const M = measure(W.A), lens = b.me && !!(CBZ.fpsActive && CBZ.fpsActive()), h = W.h; W.t += dt; _d.set(b.pos.x - a.pos.x, 0, b.pos.z - a.pos.z); const D = _d.length(); if (D < 0.05) { hand(W, null); continue; } _d.divideScalar(D);
      // turned to each other, and near enough: whoever is not the player walks the rest
      const k = 1 - Math.exp(-9 * dt), deep = W.two ? Math.min(h.box[0], h.box[2]) : 0.06, base = W.two && H.C ? H.C.c[2] : 0.30, near = base + 0.62 + (W.grip ? 0 : deep / 2 - 0.02), go = !a.me ? a : !b.me ? b : null;
      if (!a.me || !(CBZ.player.speed > 0.3)) turnTo(W.A, _d, k); if (!b.me) { _c.copy(_d).negate(); turnTo(W.B, _c, k); } else if (!lens && W.r > 0 && !(CBZ.player.speed > 0.3)) { _c.copy(_d).negate(); turnTo(W.B, _c, k); }
      if (go && D > near && D < near + 1.6) { const s = Math.min(1.05 * dt, D - near) * (go === a ? 1 : -1), g = go.ch.group.position; go.pos.x += _d.x * s; go.pos.z += _d.z * s; if (g !== go.pos) { g.x += _d.x * s; g.z += _d.z * s; } }
      // held out
      const ready = W.two ? H.k >= 1 || H.own : true; if (ready) W.u = Math.min(1, W.u + dt / (W.two ? 0.42 : 0.62)); const u = sm(W.u), z = cl(D - base - 0.44, 0.03, 0.24); W.z = W.z == null ? z : damp(W.z, z, 8, dt);
      if (W.u >= 1) W.s = Math.min(1, (W.s || 0) + dt / 0.25); bow(W.A, 0.10 * u, 0.42 * u * (1 - 0.8 * (W.s || 0)));
      if (W.two) { if (ready) { OUT.y = 0.10 * u; OUT.z = W.z * u; OUT.pitch = 0.04 * u; carry.sway(W.A, W.obj, OUT); } }
      else { if (!W.r || !W.GA) place1(W, M, a.pos, H); carry.toward(W.A, W.obj, W.GA, W.u); if (H.live) carry.again(W.A); }
      if (W.u < 1) continue;
      if (D > near + 0.14 && !W.r) { if (W.t > (W.o.wait != null ? W.o.wait : 5) || D > 7) hand(W, null); continue; }
      // the other one takes it
      W.r = Math.min(1, W.r + dt / REACH); if (lens) { if (W.r >= 1) hand(W, null); continue; }
      const C = W.B, r = sm(W.r); bow(C, 0.12 * r, 0.40 * r); W.obj.updateWorldMatrix(true, false); W.obj.matrixWorld.decompose(W.x || (W.x = new V3()), W.q || (W.q = new QT()), _s); _c.copy(_d).negate(); const G = takes(W, measure(C), _c.clone()), R = G && carry.aim(C, W.obj, G); if (!R) { hand(W, null); continue; }
      for (const key of ["la", "ra"]) {
        const S = R[key], p = C.parts[key], l = C.low[key], cap = p.userData.cap, side = key === "la" ? "l" : "r"; if (!S) continue; const F = W.from || (W.from = {}), f = F[key] || (F[key] = grabArm(C, key)), hm = C._carryHome || (C._carryHome = {});
        if (W.r < 0.75) CBZ.charSetHandPose(C, side, "open"); else CBZ.charSetHandPose(C, side, S.pose);
        p.quaternion.copy(f.q).slerp(S.q, r); l.rotation.set(Math.min(0, lerp(f.e, S.e, r)), 0, 0); p.position.z = lerp(f.pz, S.pz, r); if (cap) { cap.quaternion.copy(f.h).slerp(S.h, r); CBZ.charWristTwist(C, side); }
        const n = hm[key] || (hm[key] = grabArm(C, key)); n.q.copy(p.quaternion); n.e = l.rotation.x; n.pz = p.position.z; if (cap) n.h.copy(cap.quaternion); n.k = 0;      // (should it come to nothing, his arm goes home from here)
      }
      if (W.r >= 1 && (W.both += dt) >= BOTH) { C._carryHome = null; hand(W, G); }
    }
  };
  // he leans to it (on this step's body: animChar writes it anew) and looks at it
  function bow(ch, lean, nod) { ch.body.rotation.x += lean; ch._nod = nod; ch._carryLook = 1; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); ch.group.updateMatrixWorld(true); }
  // a small thing in one hand: where it is held out to him, and the giver's hand on his own end of it
  function place1(W, B, at, H) {
    const x = W.x || (W.x = new V3()), q = W.q || (W.q = new QT()), z = 0.30 + W.z; q.setFromAxisAngle(Y, Math.atan2(_d.x, _d.z)); x.set(at.x + _d.x * z, at.y + B.sh - 0.30, at.z + _d.z * z).sub(_a.fromArray(W.h.mid).applyQuaternion(q));
    W.GA = carry.grips(W.A, W.obj, { how: H.how, side: H.side }, x, q, _d.clone()); ends(W, W.GA, -1);
  }
  function ends(W, G, way) { const b = W.h.box, lies = b[1] < 0.03; for (const k of ["la", "ra"]) if (G && G[k]) { if (lies) G[k].p.addScaledVector(_d, way * Math.max(b[0], b[2]) * 0.30); else G[k].p.y += way * Math.min(0.030, b[1] * 0.2); } }
  // the other's hands on it: over its handle, or flat on its two ends on his own side of it
  function takes(W, B, d) {
    const h = W.h, C = W.B, s = W.way.side === "l" ? 1 : -1;
    if (W.grip) {
      const run = _w.fromArray(h.long || [0, 0, 1]).applyQuaternion(W.q), f = new V3().crossVectors(Y, run).setY(0).normalize(); if (f.dot(d) < 0) f.negate(); const lat = new V3(d.z, 0, -d.x), p = new V3().fromArray(h.grip).applyQuaternion(W.q).add(W.x), G = { how: W.way.how, side: W.way.side, kg: h.kg, la: null, ra: null, x: W.x.clone(), q: W.q.clone() };
      G[keyOf(W.way.side)] = { p, n: new V3(0, 0.80, 0).addScaledVector(f, 0.60), f: f.clone().multiplyScalar(0.80).add(_a.set(0, -0.60, 0)), pose: hookOf(B, h.r), give: 0.9, e: d.clone().multiplyScalar(-0.86).add(_a.set(0, -0.30, 0)).addScaledVector(lat, s * 0.40) }; return G;
    }
    const G = carry.grips(C, W.obj, { how: W.way.how, side: W.way.side }, W.x, W.q, d); if (!G) return null;
    if (W.two) for (const k of ["la", "ra"]) { if (G[k]) G[k].p.addScaledVector(d, -Math.max(0, G.deep / 2 - 0.05)).setY(Math.min(G.high - 0.05, G[k].p.y + 0.05)); } else ends(W, G, 1);
    return G;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(91.52, (dt) => { if (GIVES.length) carry.giveTick(Math.min(0.1, dt || 0)); });

  // ---- every step ------------------------------------------------------------------------
  // his hands are wanted for something else altogether
  const wanted = (ch) => ch.aimingPose || ch.carryPose || ch.cuffed || ch.surrender || ch.handsUp || ch.swimming || ch.traversePose || ch.skydiving || (ch.fall && ch.fall.on);
  // LET GO: an arm goes home from how it held the thing, the hand back in line with it
  function home(ch, dt) {
    const R = ch._carryHome; let any = false;
    for (const key of ["la", "ra"]) {
      const A = R[key], part = ch.parts[key], low = ch.low[key], cap = part && part.userData.cap, side = key === "la" ? "l" : "r"; if (!A) continue;
      if (!part || !low || taken(ch, side)) { R[key] = null; continue; }
      A.k += dt / 0.30; const i = A.k >= 1 || wanted(ch) ? 0 : 1 - sm(A.k);
      if (i > 0) { part.quaternion.slerp(A.q, i); low.rotation.set(Math.min(0, lerp(low.rotation.x, A.e, i)), low.rotation.y * (1 - i), low.rotation.z * (1 - i)); part.position.z = lerp(part.userData._armRestZ || 0, A.pz, i); any = true; } else { part.position.z = part.userData._armRestZ || 0; R[key] = null; }
      if (cap && !cap.userData._planted) { cap.quaternion.copy(REST[key]).slerp(A.h, i); CBZ.charWristTwist(ch, side); }
    }
    if (!any) ch._carryHome = null;
  }
  /* WHAT IS SWUNG (weapons/appearances/handtools.js; its model's userData.fist), on the right hand's socket. The handle
     slants through the closed fist from the heel of the hand to the root of the index, the working end out past the
     thumb, its edge the way the knuckles look. With a blow the wrist goes over and it comes into line with the forearm.
     W.over says how far (rad: 0 as the fist holds it, W.square in line), when whoever moves the arm has a say in where the
     thing points (entities/meleeposes.js); az: which side of the forearm it is on before that turns over. */
  const SLANT = 0.62, OVER = 0.55, SLIP = 0.40, SLANTED = new QT().setFromRotationMatrix(new M4().makeBasis(new V3(0, 1, 0), new V3(-Math.sin(SLANT), 0, Math.cos(SLANT)), new V3(Math.cos(SLANT), 0, Math.sin(SLANT))));
  const SLANTED2 = new QT().setFromRotationMatrix(new M4().makeBasis(new V3(0, 1, 0), new V3(-Math.sin(SLANT), 0, -Math.cos(SLANT)), new V3(-Math.cos(SLANT), 0, Math.sin(SLANT)))), PRE = 0.08;
  function fistGrip(prop, S, u, s) {
    const F = prop.userData.fist, b = F.box.map((v) => v * u), z = Math.round(S * 50) / 50, a = F.at || ORIGIN, o = [a[0] * u, a[1] * u, (a[2] + (s > 0 ? F.two : 0)) * u], t = (F.roll ? b[1] : b[0]) / z;
    return clasp((s > 0 ? "w2:" : "w:") + (prop.userData.weaponId || prop.name) + ":" + Math.round(z * 100) + ":" + Math.round(u * 100), z, s > 0 ? 1 : -1, [F.round ? { r: b[0], h: b[2], ax: 2, at: o } : { box: b, at: o }], o, [0, -(0.0145 + t), -0.083 + 0.10 * Math.max(0, t - 0.030)], s > 0 ? SLANTED2 : F.roll ? mul(SLANTED, turn(AXES[2], F.roll)) : SLANTED, "wrap");
  }
  carry.wield = function (ch, prop) {
    const cap = ch && ch.parts && ch.parts.ra && ch.parts.ra.userData.cap, F = prop && prop.userData.fist; if (!F || !prop.parent || !cap || !cap.userData.fit || !CBZ.fpHands || !CBZ.fpHands.grasp) return false;
    let W = ch._wield; if (!W || W.prop !== prop || W.z !== prop.scale.x) { const k = (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.7, S = cap.userData.fit.s, u = prop.scale.x; W = ch._wield = { prop, z: u, G: fistGrip(prop, S * k, u * k, -1), G2: null, F, over: null, square: Math.PI / 2 - SLANT, az: 0, tip: 0 };
      wielded(ch, W); _a.set(0, 0, -1).applyQuaternion(prop.quaternion); W.az = Math.atan2(_a.x, _a.z); const t = prop.userData.meleeTip; W.tip = t ? Math.abs(t.z - (F.at || ORIGIN)[2]) * u * k : 0.3; }
    wielded(ch, W); return true;
  };
  // the pose his fist has round it, if it is his fist's now
  carry.wielding = function (ch) { const W = ch && ch._wield; return W && W.prop.visible && W.prop.parent ? W.G.pose : null; };
  function wielded(ch, W) {
    const prop = W.prop, cap = ch.parts.ra.userData.cap; if (!prop.parent || !prop.visible || !cap) { ch._wield = null; return; }
    const MP = CBZ.meleePoses, p = ch.punchT > 0 && ch.punchArm !== "l" && ch.punchKind !== "shove" ? 1 - ch.punchT / (ch.punchDur || 0.5) : -1, go = p >= 0 && MP && MP.drive ? MP.drive(p) : 0;
    if (!cap.userData._planted && !carry.busy(ch, "r")) {
      if (cap.userData.handPose !== W.G.pose) CBZ.charSetHandPose(ch, "r", W.G.pose);
      const back = p >= 0 && p < 0.30 ? 0.30 * Math.sin(p / 0.30 * Math.PI) : 0;
      cap.position.set(0, cap.userData.fit.wristY, 0); cap.quaternion.copy(BASE.ra).premultiply(_q.setFromAxisAngle(Y, -PRE)).multiply(_q.setFromAxisAngle(Y, W.over != null ? -bend(W.over) : back - W.F.rest - (OVER - W.F.rest) * go));
    }
    const s = cap.userData.fit.s, o = W.F.at || ORIGIN; _q3.copy(cap.quaternion).multiply(_q.setFromAxisAngle(Y, W.over != null ? bend(W.over) - W.over : -SLIP * go)); prop.quaternion.copy(_q3).multiply(W.G.q);
    prop.position.fromArray(W.G.c).multiplyScalar(s).applyQuaternion(cap.quaternion).add(cap.position).sub(_a.fromArray(o).multiplyScalar(prop.scale.x).applyQuaternion(prop.quaternion));
    for (let n = prop.parent; n && n !== cap.parent; n = n.parent) prop.position.sub(n.position);
  }
  // the wrist's share of it; what is left the handle gives in the fist
  const bend = (o) => cl(o, -0.42, 0.65);
  /* THE OTHER FIST, under the first on a handle long enough for both (userData.fist.two: how far down, m): turned `over` at
     the wrist like the first, by k of the way. -> where the middle of it is in the forearm's frame, or null when there is
     no room for it. */
  carry.second = function (ch, over, k, out) {
    const W = ch._wield, cap = W && W.F.two && ch.parts.la && ch.parts.la.userData.cap; if (!cap || !cap.userData.fit) return null;
    if (!W.G2) { const h = (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.7; W.G2 = fistGrip(W.prop, cap.userData.fit.s * h, W.z * h, 1); }
    cap.position.set(0, cap.userData.fit.wristY, 0); _q3.copy(BASE.la).premultiply(_q.setFromAxisAngle(Y, PRE)).multiply(_q.setFromAxisAngle(Y, bend(over)));
    if (k >= 1) cap.quaternion.copy(_q3); else cap.quaternion.copy(REST.la).slerp(_q3, k);
    return out.set(-W.G2.c[0], W.G2.c[1], W.G2.c[2]).multiplyScalar(cap.userData.fit.s).applyQuaternion(cap.quaternion).add(cap.position);
  };
  // a point on what he wields, m metres up it from his fist (less than none: down it), in the forearm's frame or in the world; false when there is nothing in it
  carry.held = function (ch, m, out) {
    const W = ch && ch._wield, p = W && W.prop; if (!p || !p.visible || !p.parent) return false;
    const a = W.F.at || ORIGIN, u = p.scale.x * ((ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.7);
    out.set(a[0], a[1], a[2] - m / u).multiplyScalar(p.scale.x).applyQuaternion(p.quaternion).add(p.position); for (let n = p.parent, l = ch.low.ra; n && n !== l; n = n.parent) out.add(n.position); return true;
  };
  carry.along = function (ch, m, out) { if (!carry.held(ch, m, out)) return false; ch.low.ra.localToWorld(out); return true; };
  /* animChar, when everything else has had the arms: the ones that hold something. */
  carry.arms = function (ch, dt, speed, again) {
    if (ch._carryHome && !again) home(ch, dt);
    const L = ch._carry; if (!L) return; if (again) speed = ch._carryV || 0; else ch._carryV = speed;
    const no = wanted(ch), sit = !!ch.sitting;
    for (let i = L.length - 1; i >= 0; i--) {
      const H = L[i];
      // he sits: on his lap; at a wheel: beside him, out of sight
      const st = sit && H.kind !== "back" && !no ? (ch.driveSteer != null ? "gone" : "lap") : "";
      if (st !== H.state) { H.state = st; if (st === "gone") { H.obj.visible = false; } else { H.obj.visible = true; if (LAP[H.how]) settle(H, st === "lap" ? "lap" : H.how, false); } }
      if (again && H.kind === "back") continue;
      if (no || st === "gone") {
        H.gone = (H.gone || 0) + dt; if (H.gone < 0.12 || !no) continue;
        if (H.ask) { pocket(ch, H.ask); continue; }                       // (there is time for that)
        if (!H.keep && H.kind !== "back" && H.kind !== "sling") { carry.spill(ch); return; }
        continue;
      }
      H.gone = 0;
      if (H.on.la) arm(ch, H, "la", H.on.la, dt, speed); if (H.on.ra) arm(ch, H, "ra", H.on.ra, dt, speed);
    }
  };
  const _aq = new QT(), _hq = new QT(), _ae = new THREE.Euler(), BASE = { la: new QT().setFromRotationMatrix(new M4().makeBasis(new V3(0, 0, 1), new V3(1, 0, 0), new V3(0, 1, 0))), ra: new QT().setFromRotationMatrix(new M4().makeBasis(new V3(0, 0, -1), new V3(-1, 0, 0), new V3(0, 1, 0))) };
  // (as a hanging hand is: character.js placeBodyHand)
  const REST = { la: turn(Y, -0.30).multiply(BASE.la), ra: turn(Y, 0.30).multiply(BASE.ra) };
  /* On its way from one hold to another an arm turns no faster than an arm can: half a turn of the hand has two ways round,
     and would go over from the one to the other between two pictures. */
  const _aimQ = new QT(), _elbQ = new QT(), aimed = (part, low, cap) => _aimQ.copy(part.quaternion).multiply(_elbQ.setFromAxisAngle(X, low.rotation.x)).multiply(cap.quaternion);
  function tame(H, key, part, low, cap, dt) {
    if (H.k >= 1 || dt >= 1) { H.tame = null; return; } const M = H.tame || (H.tame = { la: null, ra: null }), L = M[key], q = aimed(part, low, cap);
    if (!L) { M[key] = { q: part.quaternion.clone(), Q: q.clone(), h: cap.quaternion.clone(), e: low.rotation.x, pz: part.position.z }; return; }
    const a = Math.max(L.q.angleTo(part.quaternion), L.Q.angleTo(q)) / (18 * Math.max(dt, 0.008));
    if (a > 1) { const k = 1 / a; part.quaternion.copy(L.q.slerp(part.quaternion, k)); cap.quaternion.copy(L.h.slerp(cap.quaternion, k)); low.rotation.x = lerp(L.e, low.rotation.x, k); part.position.z = lerp(L.pz, part.position.z, k); aimed(part, low, cap); }
    L.q.copy(part.quaternion); L.Q.copy(q); L.h.copy(cap.quaternion); L.e = low.rotation.x; L.pz = part.position.z;
  }
  function arm(ch, H, key, A, dt, speed) {
    const part = ch.parts[key], low = ch.low[key], cap = part && part.userData.cap; if (!part || !low || part.visible === false) return;
    const W0 = H.round && H.k < 1 && key === keyOf(H.side) && H.from ? H.round : null, side = key === "la" ? "l" : "r";
    const pose = W0 ? (W0.off ? (H.k > 0.34 ? A.pose : W0.was) : H.k < 0.36 ? W0.pose : A.pose) : H.pose || A.pose;
    if (cap && cap.userData.handPose !== pose && !cap.userData._planted && !(H.k < 1 && H.glue && H.glue[key])) CBZ.charSetHandPose(ch, side, pose);
    if (A.free) { const F = H.own && H.k < 1 && H.from && H.from[key]; if (F) carry.poseArm(ch, side, F, 1 - sm(cl(H.k * 1.15, 0, 1))); return; }      // (his own arm, but on its way from where the thing lies, or to it)
    if (A.until) { if (!W0) { H.on[key] = null; return; } A.q.copy(part.quaternion); A.e = low.rotation.x; A.pz = part.position.z; }
    const writes = H.pen && cap === H.pen.parent && speed < 0.3;
    let e = A.e, pz = A.pz;
    if (A.hang) {
      const W = H.live, sg = key === "la" ? 1 : -1, run = cl((speed - 2) / 3, 0, 1), go = cl(speed / 1.2, 0, 1), pull = H.kind === "pull";
      const sw = pull ? 0.34 + 0.03 * Math.sin(ch.phase || 0) * go : sg * Math.sin(ch.phase || 0) * W.swing * go * (1 - 0.2 * run);
      // (it hangs from the shoulder: whatever the trunk does the arm stays plumb)
      const g = W.gain = H.lift > 0 ? Math.min(2.2, Math.sqrt(H.lift / 0.067)) : 0;
      const back = ch.body.rotation.x, tip = ch.body.rotation.z, rx = sw + g * 0.42, rz = sg * (W.out + 0.05 * run), eb = W.bend + 0.07 * run + g;
      if (H.k >= 1 && dt < 1) { H.rx = damp(H.rx, rx, 16, dt); H.rz = damp(H.rz, rz, 9, dt); H.e = damp(H.e, eb, 12, dt); } else { H.rx = rx; H.rz = rz; H.e = eb; }
      const px = H.rx - back * 0.92; A.q.setFromEuler(_ae.set(px, 0, H.rz - tip * 0.9)); e = -H.e; pz = 0;
      // the fist turns at the wrist until the handle in it is as the thing hangs
      A.h.copy(BASE[key]); if (pull) A.h.premultiply(_hq.setFromAxisAngle(Y, -sg * 1.42)); A.h.premultiply(_hq.setFromAxisAngle(X, cl(H.th - (px - H.e + back), -0.6, 0.6)));
      if (pull) {                                                         // (he stands: it stands too, his hand on its handle)
        const U = H.up || (H.up = { A: null, q: new QT(), k: 0 }), k = speed < 0.15 ? 1 : 0; U.k = dt >= 1 ? k : damp(U.k, k, 5, dt); if (U.k < 0.004) U.k = 0;
        if (k && !U.A) { const B = measure(ch); U.A = B && solveArm(B, sg, RAISE.pull(B, H.h, sg)); }
      }
    }
    const g = H.k < 1 && H.glue ? H.glue[key] : null, go = g ? along(ch, H, key, g) : null;
    if (go) { part.quaternion.copy(go.q); low.rotation.set(go.e, 0, 0); part.position.z = go.pz; if (cap) { if (cap.userData.handPose !== go.pose) CBZ.charSetHandPose(ch, side, go.pose); cap.quaternion.copy(go.h); tame(H, key, part, low, cap, dt); CBZ.charWristTwist(ch, side); } return; }
    if (W0 && H.from[key]) { const O = roundArm(H, key, A, e, pz); part.quaternion.copy(O.q); low.rotation.set(Math.min(0, O.e), 0, 0); part.position.z = O.pz; if (cap) { cap.quaternion.copy(O.h); CBZ.charWristTwist(ch, side); } return; }
    const F = H.from && H.from[key], u = H.k >= 1 || !F ? 1 : sm(cl(H.k * 1.15, 0, 1));
    if (u < 1) { _aq.copy(F.q).slerp(A.q, u); part.quaternion.copy(_aq); e = lerp(F.e, e, u); pz = lerp(F.pz, pz, u); } else part.quaternion.copy(A.q);
    const chord = H.alt && H.alt.key === key && H.k >= 1 && H.alt.A, U = chord || (H.up && H.up.k > 0 ? H.up.A : null), ui = chord ? fretAt(H.t) : U ? sm(H.up.k) : 0; if (U) { part.quaternion.slerp(U.q, ui); e = lerp(e, U.e, ui); pz = lerp(pz, U.pz, ui); }
    const r = part.rotation; if (Math.abs(r.x) > Math.PI / 2 && Math.abs(r.z) > Math.PI / 2) r.set(r.x - Math.sign(r.x) * Math.PI, Math.sign(r.y || 1) * Math.PI - r.y, r.z - Math.sign(r.z) * Math.PI);
    low.rotation.set(Math.min(0, e), 0, 0); part.position.z = pz;
    if (writes) { const t = H.t = (H.t || 0) + dt, on = Math.sin(t * 0.7) > -0.55 ? 1 : 0; part.rotation.y += (0.012 * Math.sin(t * 8.3) + 0.045 * Math.sin(t * 0.9)) * (key === "la" ? 1 : -1) * on; low.rotation.x += 0.010 * Math.sin(t * 13.1) * on; }
    // (he strikes the strings down and up, some harder than others)
    if (H.alt && H.alt.key !== key && H.k >= 1) { const t = H.t += dt; low.rotation.x = Math.min(0, low.rotation.x + 0.085 * Math.sin(t * 13.4) * (0.62 + 0.38 * Math.sin(t * 3.35))); }
    if (cap) { cap.position.set(0, cap.userData.fit ? cap.userData.fit.wristY : cap.position.y, 0); if (u < 1) cap.quaternion.copy(F.h).slerp(A.h, u); else cap.quaternion.copy(A.h); if (U) cap.quaternion.slerp(U.h, ui); tame(H, key, part, low, cap, dt); CBZ.charWristTwist(ch, side); }
  }
  // the hand on the neck: a while here, a while three frets on
  const fretAt = (t) => { const c = t / 1.8, i = Math.floor(c), f = sm(cl((c - i) * 10, 0, 1)); return i & 1 ? f : i ? 1 - f : 0; };
  /* A TELEPHONE is his for as long as it is asked for, on every step he has it out: in the hand that is free (the
     right first), at the `ear`, to `read`, up to `film` (o.both: across, in both hands), out for its `lamp`. Nobody
     asks any more: the arm goes down with it, and it is in his pocket.
     o: side, screen (what is lit on it: city/carryitems.js), prop (another handset than the walkers' own), keep. */
  const TEL = { ear: "call", read: "chat", film: "film", lamp: "off" }, LAY = { ear: "ear", read: "face", film: "rim", lamp: "rim" }, IDLE = [], TELL = { kg: 0.2, how: "read", box: [0.0741, 0.1501, 0.0118], mid: [0, 0, 0] };
  // the receiver of a telephone on a cord (o.prop above): its grip so wide, long and thick, its cups so far out of it. +Y the ear's end, +Z to the ear
  carry.receiver = (w, l, d, cup) => ({ kg: 0.3, how: "read", box: [w, l, d], mid: [0, 0, 0], cup });
  carry.phone = function (ch, how, o) {
    if (!ch || !ch.body || !ch.parts || !TEL[how] || wanted(ch)) return null; o = o || NONE; let P = ch._phone; const lit = o.screen || TEL[how];
    if (P && !(ch._carry && ch._carry.indexOf(P.H) >= 0)) P = ch._phone = null;                       // (it was knocked out of his hand)
    if (P && o.prop && P.obj !== o.prop) { pocket(ch, P); P = null; }
    const X = o.both && how === "film" ? taken(ch, P && P.H.side === "l" ? "r" : "l") : 1, both = !X || !!(P && X === P.H);
    if (!o.prop && !(P && P.how === how && P.both === both)) {
      const B = measure(ch), s = (P ? P.side : o.side || (!taken(ch, "r") && !armLost(ch, "r") ? "r" : "l")) === "l" ? 1 : -1, lies = both ? "end" : LAY[how];
      if (B && !(flatReady(B.hand, s, TELL.box, lies) & (!both || flatReady(B.hand, -s, TELL.box, lies)))) { if (P) P.miss = 0; return P ? P.obj : null; }
    }
    if (!P) {
      const side = o.side || (!taken(ch, "r") && !armLost(ch, "r") ? "r" : "l"); if (taken(ch, side) || armLost(ch, side)) return null;
      const obj = o.prop || IDLE.pop() || carry.model("phone", { hand: 1, screen: lit }); if (!obj) return null; if (obj.parent) obj.parent.remove(obj);
      P = { at: "_phone", obj, own: !o.prop, how: "", lit: "", both: false, miss: 0, side, H: null };
    }
    P.miss = 0;
    if (P.own && P.lit !== lit) { P.lit = lit; const m = carry.model("phone", { hand: 1, screen: lit }); if (m) { P.obj.geometry = m.geometry; P.obj.material = m.material; if (ch.group) ch.group._cbzInstancedAll = false; } }
    if (P.how !== how || P.both !== both) {
      const H = carry(ch, P.obj, { how, side: P.side, keep: !!o.keep, T: 0.46, hold: both ? Object.assign({ both: 1 }, TELL) : P.own ? TELL : null }); if (!H) { if (ch._phone === P) ch._phone = null; return null; }
      P.H = H; H.ask = P; P.how = how; P.both = both; ch._phone = P;
    } else if (P.H.dir < 0) { P.H.dir = 1; if (P.H.k >= 1) P.H.k = 0.999; }
    return P.obj;
  };
  /* THE SAME UMBRELLA SHUT, and on its way open: the ribs turned down along the shaft with the cloth drawn in between them, the
     shaft pushed together. Five pictures of it, made once for each cloth out of the open one's own points. */
  const FOLDS = new WeakMap(), SHUT = 5;
  function foldsOf(geo, h) {
    let L = FOLDS.get(geo); if (L) return L; L = []; FOLDS.set(geo, L); const p = geo.attributes.position, n = geo.attributes.normal, T = h && h.top; if (!p || !n || !T || !p.count || !(p.array && p.array.length)) return L;
    for (let s = 0; s < SHUT; s++) {
      const P = new Float32Array(p.count * 3), N = new Float32Array(p.count * 3), u = [0, 0, 0.25, 0.55, 0.82][s], in1 = Math.min(1, 0.4 + 0.3 * s);
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = n.getX(i), b = n.getY(i), c = n.getZ(i); const r = Math.hypot(x, z);
        if (y > 0.178) {
          if (r > 0.016) {
            const cx = x / r, cz = z / r, l = Math.hypot(r, T - y), was = Math.atan2(r, T - y), to = lerp(0.05, was, u), d = to - was, q = l * Math.sin(to) * (1 - (1 - u) * 0.5 * (1 - Math.abs(Math.cos(4 * Math.atan2(z, x)))));
            const o = a * cx + c * cz, o2 = o * Math.cos(d) - b * Math.sin(d); b = o * Math.sin(d) + b * Math.cos(d); a += (o2 - o) * cx; c += (o2 - o) * cz; x = q * cx; z = q * cz; y = T - l * Math.cos(to);
          }
          y = 0.178 + (y - 0.178) * in1;
        }
        P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; N[i * 3] = a; N[i * 3 + 1] = b; N[i * 3 + 2] = c;
      }
      const g = new THREE.BufferGeometry(); for (const k in geo.attributes) if (k !== "position" && k !== "normal") g.setAttribute(k, geo.attributes[k]);
      g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g._shared = true; L.push(g);
    }
    return L;
  }
  function folds(ch, P, dt) {
    const H = P.H, shut = P.miss > 3; if (!P.folds.length) { P.f = shut ? 0 : SHUT; return; }
    if (shut ? P.f > 0 : H.k > 0.6 && H.dir > 0 && P.f < SHUT) P.f = cl(P.f + (shut ? -9 : 9) * dt, 0, SHUT);
    const g = P.folds[Math.floor(P.f + 1e-6)] || P.open; if (P.obj.geometry !== g) { P.obj.geometry = g; if (ch.group) ch.group._cbzInstancedAll = false; }
  }
  /* AN UMBRELLA, asked for in the same way for as long as it rains on him: it comes up shut in a free hand (the left first) and
     opens over him; nobody asks, and it is shut, and goes down and away. hex: its cloth. */
  carry.umbrella = function (ch, hex) {
    if (!ch || !ch.body || !ch.parts || wanted(ch)) return null; let P = ch._brolly; if (P && !(ch._carry && ch._carry.indexOf(P.H) >= 0)) P = ch._brolly = null;
    if (P) { P.miss = 0; if (P.H.dir < 0) { P.H.dir = 1; P.H.T = 0.8; if (P.H.k >= 1) P.H.k = 0.999; } return P.obj; }
    const side = ["l", "r"].find((s) => !taken(ch, s) && !armLost(ch, s)), obj = side && carry.model("umbrella", { hex }); if (!obj) return null;
    const H = carry(ch, obj, { side, T: 0.8 }); if (!H) return null; H.ask = ch._brolly = { at: "_brolly", obj, own: false, miss: 0, side, H, open: obj.geometry, folds: foldsOf(obj.geometry, H.h), f: 0 }; folds(ch, ch._brolly, 0); return obj;
  };
  function pocket(ch, P, all) {
    const o = P.obj; ch[P.at] = null;
    // (an open umbrella goes into no pocket: he needs the hand, and lets go of it)
    if (!all && P.f > 1 && o.visible && ch._carry && ch._carry.indexOf(P.H) >= 0 && CBZ.unseen && !CBZ.unseen(ch.group)) { off(P.H, ch); loose(free(P.H), P.H.h, null, ch); return; }
    if (ch._carry && ch._carry.indexOf(P.H) >= 0) off(P.H, ch); if (o.parent) o.parent.remove(o); if (P.own && IDLE.length < 24) IDLE.push(o);
  }
  function rings(ch, P) { if (!ch._carry || ch._carry.indexOf(P.H) < 0) { ch[P.at] = null; return; } if (++P.miss > 3 && P.H.dir > 0 && !(P.f > 0)) { P.H.dir = -1; P.H.T = 0.34; } }
  // he turns his head: it stays against it
  function toHead(ch, H) {
    const N = ch.neck, A = H.on[keyOf(H.side)], W = H.head, u = N.userData; if (!A || (Math.abs(W.q.dot(N.quaternion)) > 0.999995 && Math.abs((u.tiltX || 0) - W.look) + Math.abs((u.tiltZ || 0) - W.tilt) < 0.004)) return;
    W.q.copy(N.quaternion); W.look = u.tiltX || 0; W.tilt = u.tiltZ || 0; const B = measure(ch), s = H.side === "l" ? 1 : -1; if (!B) return;
    const C = H.kind === "ear" ? earAgain(B, H.h, s) : null; if (C) { solveArm(B, s, C, A); return; }
    const F = HOLDS[H.kind](B, H.h, s); if (F) solveArm(B, s, F[keyOf(H.side)], A);
  }
  /* Only the arms of it, at once and with nothing in them (the far crowd's picture of him: entities/crowdgpu.js).
     -> where the thing's middle would be, in the world */
  const _still = new V3();
  carry.still = function (ch, how, side, h, up) {
    const B = measure(ch), s = side === "l" ? 1 : -1; if (!B || !HOLDS[how]) return null; const F = HOLDS[how](B, h || TELL, s), H = ch._carryHome || (ch._carryHome = {}); if (!F) return null;
    for (const k of ["la", "ra"]) if (F[k]) { const A = solveArm(B, k === "la" ? 1 : -1, F[k]); if (!A) continue; CBZ.charSetHandPose(ch, k === "la" ? "l" : "r", A.pose); const U = up > 0 && RAISE[how] && CBZ.charMouthAt && ch.faceRest ? solveArm(B, s, RAISE[how](B, h, s)) : null; if (U) { A.q.slerp(U.q, up); A.e = lerp(A.e, U.e, up); A.pz = lerp(A.pz, U.pz, up); A.h.slerp(U.h, up); } poseArm(ch, k, A); A.k = 0; H[k] = A; }
    ch.body.updateWorldMatrix(true, false); return ch.body.localToWorld(_still.fromArray(F.c).multiplyScalar(B.u));
  };
  // the last thing of all: what hangs, hangs; what is on its way, comes
  const HC_L = 0.24, HC_G = 9.8, HC_DAMP = 15, HC_DRIVE = 0.45;
  // (between: only a picture more between two of his steps, entities/gait.js borrow: nobody asks in it for what he has out)
  carry.frame = function (ch, dt, between) {
    if (ch._wield) wielded(ch, ch._wield);
    if (!between) { if (ch._phone) rings(ch, ch._phone); if (ch._brolly) { rings(ch, ch._brolly); if (ch._brolly) folds(ch, ch._brolly, dt || 0); } }
    const L = ch._carry || NONE;
    for (let i = 0; i < L.length; i++) {
      const H = L[i]; if (H.obj.parent !== H.par) { off(H, ch); i--; if (!ch._carry) return; continue; }        // (somebody took it off him)
      if (H.lid !== H.lidTo) { H.lid += cl(H.lidTo - H.lid, -dt * 2.4, dt * 2.4); const l = H.obj.userData.lid || H.obj.userData.hinge; if (l) l.rotation.z = -H.lid * (H.obj.userData.lidOpen || 1.92); }
      if (H.state === "gone") continue;
      if (H.head) toHead(ch, H);
      if (H.live && H.kind !== "lap") hangThing(ch, H, dt); else if (H.k < 1 || H.fresh) place(H);
      H.fresh = H.k < 1;
      if (H.own) continue;                                                 // (a take or a set-down has the time of it: systems/verbs_pickup.js)
      if (H.dir < 0) { H.k = Math.max(0, H.k - dt / H.T); if (H.k <= 0 && H.ask) { pocket(ch, H.ask); i--; if (!ch._carry) break; } } else if (H.k < 1) H.k = dt >= 1 ? 1 : Math.min(1, H.k + dt / H.T);
    }
    const W = ch._carry, nu = ch.neck && ch.neck.userData; if (!nu) return;
    const nod = ch._nod || 0; if (nod || (W && (W.look || W.tilt))) { nu.tiltX = damp(nu.tiltX || 0, Math.max(nod, (W && W.look) || 0), 9, dt); nu.tiltZ = damp(nu.tiltZ || 0, (W && W.tilt) || 0, 7, dt); ch._carryLook = 1; }
    else if (ch._carryLook) { nu.tiltX = damp(nu.tiltX || 0, 0, 7, dt); nu.tiltZ = damp(nu.tiltZ || 0, 0, 7, dt); if (Math.abs(nu.tiltX) + Math.abs(nu.tiltZ) < 0.004 || dt >= 1) { ch._carryLook = 0; nu.tiltX = nu.tiltZ = 0; } }
  };
  function hangThing(ch, H, dt) {
    const W = H.live, par = H.par, key = H.on.la ? "la" : "ra", cap = ch.parts[key] && ch.parts[key].userData.cap; if (!cap) return;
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
    const gy = ch.group.matrixWorld.elements[13], under = _a.y - W.low - gy, need = under < 0.03 ? 0.03 - under : 0; H.lift = cl(damp(H.lift, H.lift + (need > 0 ? need : Math.max(-H.lift, 0.03 - under)), 7, h), 0, 0.42);
    _q2.setFromEuler(_e.set(H.th, yaw, H.ph, "YXZ")).multiply(W.q0);
    _b.fromArray(W.G).applyQuaternion(_q2).negate().add(_a);
    into(H, par, _b, _q2);
  }
  // a world place and turn, into its parent's frame; part of the way while it is still coming
  const _rq2 = new QT(), _lq = new QT(), _lt = new QT();
  // (H.lev: how it was turned, in his own frame, when he took it by its handle. It goes from that to how it hangs, however the hand turns meanwhile)
  function level(H, q) { H.ch.group.getWorldQuaternion(_lq).invert(); (H.lev || (H.lev = new QT())).copy(_lq).multiply(q); }
  function into(H, par, p, q) {
    const o = H.obj, F = H.from; par.updateWorldMatrix(true, false); _m.copy(par.matrixWorld).invert(); _c.copy(p).applyMatrix4(_m);
    par.getWorldQuaternion(_q3); _q3.invert().multiply(q); const u = H.k >= 1 || !F || !F.P ? 1 : sm(cl(H.k, 0, 1));
    if (u >= 1) { o.position.copy(_c); o.quaternion.copy(_q3); o.scale.copy(H.size).multiplyScalar(1 / H.ps); return; }
    if (H.round) { _rq2.copy(_q3); roundPlace(H); _m2.copy(par.matrixWorld).invert().multiply(_m).decompose(o.position, o.quaternion, o.scale); const w = sm(cl((H.k - 0.62) / 0.38, 0, 1)); o.quaternion.slerp(_rq2, w); o.position.lerp(_c, w); return; }
    // (its handle stays in the fist: the rest of it swings under that)
    _s.fromArray(H.live.G).multiplyScalar(1 / H.ps); _c.add(_b.copy(_s).applyQuaternion(_q3)); _a.copy(_s).applyQuaternion(F.Q).add(F.P);
    _a.lerp(_c, u);
    if (H.stand) level(H, H.stand);
    if (H.lev) { H.ch.group.getWorldQuaternion(_lq); _lt.copy(_lq).invert().multiply(q); _lq.multiply(_lt.slerp(H.lev, 1 - u)); par.getWorldQuaternion(o.quaternion).invert().multiply(_lq); } else o.quaternion.copy(F.Q).slerp(_q3, u);
    o.position.copy(_a).sub(_b.copy(_s).applyQuaternion(o.quaternion)); o.scale.copy(F.S).lerp(_s.copy(H.size).multiplyScalar(1 / H.ps), u);
  }
  /* ON ITS WHEELS: they stay on the ground and follow the hand, as a trailer follows. */
  function pullThing(ch, H, yaw, dt) {
    const W = H.live, G = W.G, wh = W.wheel || [0, 0, 0], gy = ch.group.matrixWorld.elements[13], len = Math.hypot(G[1] - wh[1], G[0] - wh[0]), up = cl((_a.y - gy) / len, 0.2, 0.995), run = Math.sqrt(1 - up * up) * len;
    if (H.wx == null || dt >= 1 || Math.hypot(H.wx - _a.x, H.wz - _a.z) > run + 1.5) { H.wx = _a.x - Math.sin(yaw) * run; H.wz = _a.z - Math.cos(yaw) * run; }
    let dx = _a.x - H.wx, dz = _a.z - H.wz; const d = Math.hypot(dx, dz) || 1e-4; dx /= d; dz /= d; H.wx = _a.x - dx * run; H.wz = _a.z - dz * run;
    // its handle's side (-X of it) toward him, leaning after him
    _b.set(dx * run, up * len, dz * run).normalize(); const lean0 = Math.atan2(G[0] - wh[0], G[1] - wh[1]);
    _x.set(-dx, 0, -dz); _z.crossVectors(_x, Y).normalize();                 // (x: back, away from him)
    _q2.setFromRotationMatrix(_m2.makeBasis(_x, Y, _z)); const tip = Math.acos(cl(_b.y, -1, 1)); _q2.multiply(_q3.setFromAxisAngle(AXES[2], tip + lean0));
    _c.fromArray(G).applyQuaternion(_q2).negate().add(_a); _w.copy(_c); into(H, H.par, _w, _q2);
  }

  // ---- down the lens ---------------------------------------------------------------------
  /* FIRST PERSON. The same hold, seen from his own eyes and brought up into the picture. systems/fpsmode.js
     asks for it in its viewmodel pass, just before it solves its arms: the thing is drawn there and the hands
     that hold it are set on it. Everything is in metres from the eye (+X his left, +Y up, +Z ahead), then
     drawn at the size of the hands, U camera units to a metre. */
  const eyeAt = (x, y, z) => new V3(x, y, z);
  const EYE = {
    // a box: its top under his chin, a hand on each side of it
    arms(B, h, s, C) {
      const b = h.box, wx = wideX(h), d = wx ? b[2] : b[0], H = b[1], w = wx ? b[0] : b[2]; if (h.tray) return { c: eyeAt(0, -0.265, 0.27 + d / 2) };
      const top = H > 0.5 ? -0.24 : -0.285, z = 0.25 + d / 2, wheel = h.disc && Math.abs(H - w) < 0.06 * w && d < 0.7 * w, x = Math.min(w / 2, 0.40);
      const hand = (k) => (wheel ? { p: [k * w * 0.47, top - H * 0.33, z], n: [k * 0.94, 0.34, 0], f: [-k * 0.05, -0.20, 0.97], pose: "plant" }
        : w > 0.86 ? { p: [k * 0.27, top - H, z], n: [0, -1, 0], f: [-k * 0.30, 0.10, 0.95], pose: "plant" }
        : { p: [k * x, top - Math.min(0.050, H * 0.4), z + 0.05], n: [k * 0.98, 0.20, 0], f: [-k * 0.04, -0.20, 0.97], pose: "plant" });
      return { c: eyeAt(0, top - H / 2, z), la: hand(1), ra: hand(-1), q: C.q };
    },
    // a bag of shopping on one forearm, the other hand on its side
    one(B, h, s, C) {
      const H = h.box[1], w = h.box[2], top = -0.195, z = 0.25 + h.box[0] / 2, x = s * 0.05, o = { c: eyeAt(x, top - H / 2, z), q: C.q };
      one(s, { p: [x + s * 0.02, top - H, z], n: [0, -1, 0], f: [-s * 0.62, 0.02, 0.78], pose: "plant" }, o);
      return one(-s, { p: [x - s * w * 0.47, top - 0.13, z + 0.01], n: [-s * 0.98, 0.05, 0.12], f: [s * 0.10, -0.06, 0.99], pose: "plant" }, o);
    },
    // what he has under his arm, held out from it: its front end, his hand along its outer side
    under(B, h, s, C) {
      const b = h.box, i = sorted(b), T = b[i[0]], M = b[i[1]], L = b[i[2]], x = s * 0.185, top = -0.215, z = 0.20 + L / 2;
      return one(s, { p: [x + s * T / 2, top - Math.min(0.055, M * 0.4), z + L * 0.10], n: [s * 0.98, 0.20, 0], f: [-s * 0.04, -0.16, 0.98], pose: "plant" }, { c: eyeAt(x, top - M / 2, z), q: C.q });
    },
    shoulder: (B, h, s) => ({ by: [s * 0.05, -0.03, 0.08] }), sheet: () => ({ by: [0, 0, 0.05] }),
    cup: (B, h, s) => ({ to: [s * 0.185, -0.215, 0.42] }), card: (B, h, s) => ({ to: [s * 0.13, -0.195, 0.42] }), tray: (B, h, s) => ({ to: [s * 0.23, -0.16, 0.42] }), show: (B, h, s) => ({ to: [s * 0.12, -0.17, 0.42] }),
    fist: (B, h, s) => inGrip(B, h, s, [s * 0.150, -0.170, 0.44], stood(h, s, 0.02, 0.10)), palm: (B, h, s) => inGrip(B, h, s, [s * 0.160, -0.205, 0.34 + h.reach], stood(h, s, -0.40, 0.16)),
    clip: () => ({ c: eyeAt(0, -0.245, 0.40) }), present: () => ({ c: eyeAt(0, -0.17, 0.46) }), out: () => ({ c: eyeAt(0, -0.36, 0.46) }), horn: (B, h, s) => ({ to: [s * 0.06, -0.185, 0.27] }), rod: (B, h, s) => ({ to: [s * 0.15, -0.255, 0.42] }),
  };
  /* -> { c, ref: this point of the thing is there, q its turn, la, ra the hands in the thing's own frame,
          inHand: the thing goes where the hand is } ; null: nothing of it in the picture */
  function eyeOf(ch, H) {
    const B = measure(ch), h = H.h, s = H.side === "l" ? 1 : -1, key = keyOf(H.side), how = H.kind, sh = CBZ.fpHands.bodyShoulder && CBZ.fpHands.bodyShoulder(1, ch), ey = B.sh - (sh ? sh[1] : -0.27), ez = sh ? sh[2] : 0.09;
    if (how === "pull" || how === "sling" || how === "back" || how === "lap" || TEL[how]) return null;
    const own = (o, x, q) => { for (const k of ["la", "ra"]) if (o[k]) o[k] = onIt(o[k], x, q); return o; };
    if (how === "neck" && h.grip && h.r) {
      // a bottle: up in the picture he has it round the body, not hanging by its neck
      const p = [s * 0.165, -0.215, 0.43], q = turn(X, 0.16), x = new V3().fromArray(p).sub(_a.fromArray(h.grip).applyQuaternion(q));
      return own({ c: eyeAt(p[0], p[1], p[2]), ref: h.grip, q, [key]: { p, n: [s * 0.90, 0.10, -0.42], f: [-s * 0.40, 0.06, 0.91], pose: CBZ.fpHands.holdPose("hold", h.r / B.hand), give: 0.7 } }, x, q);
    }
    if (H.live) {
      // it hangs from the fist held out over it, the knuckles up, turned with the hand
      const p = [s * 0.225, -0.205, 0.45], n = [s * 0.06, 0.94, 0.33], f = [-s * 0.52, -0.36, 0.77], a = new V3().fromArray(n).cross(new V3().fromArray(f).negate()); if (a.z < 0) a.negate();
      const q = turn(Y, Math.atan2(a.x, a.z)).multiply(H.live.q0), x = new V3().fromArray(p).sub(_a.fromArray(H.live.G).applyQuaternion(q)); return own({ c: eyeAt(p[0], p[1], p[2]), ref: H.live.G, q, hangs: 1, [key]: { p, n, f, pose: H.live.pose, give: 0.55 } }, x, q);
    }
    if (how === "fist" || how === "palm") { const C = EYE[how](B, h, s)[key], v = (a) => new V3().fromArray(a); return { inHand: H.fit, [key]: { p: v(C.p), n: v(C.n), f: v(C.f), c: C.c, pose: C.pose, give: 0.7 } }; }
    if (how === "hand" || (H.on[key] && !H.C)) return { inHand: H.fit, [key]: { p: new V3(s * 0.155, -0.195, 0.43), n: new V3(s * 0.84, 0.42, -0.12), f: new V3(-s * 0.24, 0.10, 0.96), pose: H.on[key].pose, c: pointOf(H.on[key].pose), give: 0.6 } };
    const C = H.C, e = EYE[how] ? EYE[how](B, h, s, C) : { by: [0, 0.12, 0.18] }, q = e.q || C.q, ref = C.at || h.mid, c = e.c || new V3().fromArray(C.c).sub(_a.set(0, ey, ez)); let by = _b.set(0, 0, 0);
    if (e.by) c.add(_c.fromArray(e.by)); else if (e.to) c.add(_c.fromArray(e.to)).sub(_w.fromArray(C[key].p).sub(_a.set(0, ey, ez)));
    const o = { c, ref, q, la: e.la || null, ra: e.ra || null }, x = c.clone().sub(_a.fromArray(ref).applyQuaternion(q)); by.fromArray(C.c).sub(c);
    if (!e.la && !e.ra) for (const k of ["la", "ra"]) if (C[k] && H.on[k]) o[k] = Object.assign({}, C[k], { p: new V3().fromArray(C[k].p).sub(by).toArray() });
    if (C.inHand) { const A = C[key], v = (a) => new V3().fromArray(a); return { inHand: H.fit, [key]: { p: v(e.to), n: v(A.n), f: v(A.f), pose: A.pose, c: pointOf(A.pose), give: 0.6 } }; }
    return own(o, x, q);
  }
  // the viewmodel's own copy of it (the same geometry; the hands' late queue)
  const TWIN = new WeakMap(), SHOWN = new Set();
  const twin = (m) => { let t = TWIN.get(m); if (!t) { t = m.clone(); t.transparent = true; t.depthTest = true; t.depthWrite = m.opacity >= 1; TWIN.set(m, t); } return t; };
  // (what is drawn elsewhere, instanced, has userData.forEyes: a function that makes one of it for his own eyes)
  function lens(H) {
    const f = H.obj.userData.forEyes, src = f ? f() : H.obj; if (!src) return null;
    const copy = (o) => { let c = null; if (o.isMesh && !o.isInstancedMesh) { c = new THREE.Mesh(o.geometry, Array.isArray(o.material) ? o.material.map(twin) : twin(o.material)); c.renderOrder = 1000; c.frustumCulled = false; } else if (o.isMesh || o.isLight || o.isCamera || o.isPoints || o.isLine || o.isSprite) return null; else c = new THREE.Group(); if (o !== src) { c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale); c.visible = o.visible; parts.push([o, c]); } for (const k of o.children) { const n = copy(k); if (n) c.add(n); } return c; };
    const parts = [], g = copy(src); H.vmParts = parts; if (!g) return null; g.name = "carried"; SHOWN.add(H); return (H.vm = g);
  }
  function lensOff(H) { if (H.vm) { if (H.vm.parent) H.vm.parent.remove(H.vm); H.vm = H.vmParts = null; SHOWN.delete(H); } }
  const _cm = new M4(), _vi = new M4(), _vq = new QT(), _cq = new QT(), _tq = new QT(), _hq2 = new QT(), _E = { p: new V3(), q: new QT(), s: 1 }, _F0 = { p: new V3(), q: new QT(), s: 1 }, _A0 = [0, 0, 0], _B0 = [0, 0, 0], _C0 = [0, 0, 0], HALF = turn(Y, Math.PI);
  // the camera and the viewmodel as they stand now
  function lensFrame(vm, hand) { const cam = CBZ.camera; cam.updateWorldMatrix(true, false); _cm.copy(cam.matrixWorld).invert(); cam.getWorldQuaternion(_cq); vm.updateMatrix(); _vi.copy(vm.matrix).invert(); _vq.copy(vm.quaternion).invert(); return hand.scale.x / (CBZ.fpHands.bodyHandK ? CBZ.fpHands.bodyHandK() : 1); }
  /* one hand on its point of the thing at M (p, q, s camera units to a metre), as far as w. wrist, turn left in _hp, _hq2 */
  const _hp = new V3();
  function lensHand(T, hand, key, M, C, w) {
    const F = CBZ.fpHands, side = key === "la" ? -1 : 1, S = hand.scale.x, U = S / (F.bodyHandK ? F.bodyHandK() : 1), c = C.c || pointOf(C.pose), b = F.bodyShoulder && F.bodyShoulder(side), L = F.bodyArmLens(U, undefined, side), most = C.give != null ? Math.max(0.5, C.give) : 0.6;
    const p = _a.copy(C.p).multiplyScalar(M.s).applyQuaternion(M.q).add(M.p), f = _f.copy(C.f).applyQuaternion(M.q).normalize(); _b.copy(C.n).applyQuaternion(M.q);
    _A0[0] = (b ? b[0] : side * 0.2) * U; _A0[1] = (b ? b[1] : -0.27) * U; _A0[2] = (b ? b[2] : 0.09) * U; _C0[0] = side * 0.45; _C0[1] = -1; _C0[2] = 0.15;
    for (let i = 0; i < 3; i++) {
      _n.copy(_b).addScaledVector(f, -f.dot(_b)).normalize(); _z.copy(f).negate(); _x.crossVectors(_n, _z); _hq2.setFromRotationMatrix(_m.makeBasis(_x, _n, _z));
      _hp.copy(p).addScaledVector(_x, -c[0] * side * S).addScaledVector(_n, -c[1] * S).addScaledVector(_z, -c[2] * S); _hp.toArray(_B0);
      const e = F.math.solveElbow(_A0, _B0, _C0, L[0], L[1]); _w.set(_B0[0] - e[0], _B0[1] - e[1], _B0[2] - e[2]).normalize(); const a = Math.acos(cl(_w.dot(f), -1, 1)); if (a <= most + 0.03) break;
      _q3.setFromUnitVectors(_w, f); _q.identity().slerp(_q3, most / a); f.copy(_w).applyQuaternion(_q);
    }
    _c.copy(_hp).applyMatrix4(_vi); T.x += (_c.x - T.x) * w; T.y += (_c.y - T.y) * w; T.z += (_c.z - T.z) * w; T.vis = true; T.hook = 0; if (w > 0.35) T.curl = C.pose;
    _q.copy(_vq).multiply(_hq2); if (!T.handQ) T.handQ = new QT(); if (T.handW > 0 && w < 1) { T.handQ.slerp(_q, w); T.handW += (1 - T.handW) * w; } else { T.handQ.copy(_q); T.handW = w; }
  }
  // a thing in the world as the lens has it, brought in along his sight until his hands reach it (the same pixels)
  function lensAt(W, G, U, out) {
    let k = U; for (const key of ["la", "ra"]) if (G && G[key]) { const b = CBZ.fpHands.bodyShoulder && CBZ.fpHands.bodyShoulder(key === "la" ? -1 : 1), x = (b ? b[0] : 0.2) * U, y = (b ? b[1] : -0.27) * U, z = (b ? b[2] : 0.09) * U; _a.copy(G[key].p).applyMatrix4(_cm); const D = _a.length() || 1; _a.multiplyScalar(1 / D); if (_a.z > -0.3) continue; const us = _a.x * x + _a.y * y + _a.z * z, r = 0.50 * U, disc = us * us - (x * x + y * y + z * z) + r * r; k = Math.min(k, cl(disc > 0 ? us + Math.sqrt(disc) : 0.42 * U, 0.29 * U, 0.60 * U) / D); }
    _m2.multiplyMatrices(_cm, W).decompose(out.p, out.q, _s); out.p.multiplyScalar(k); out.s = k; return out;
  }
  /* on: { H, W, G, k } a take or a set-down has the time of it: that one is k of the way from where it lies
     (W, held as G says) to how he carries it. skip: "l" | "r", a hand that is wanted elsewhere: a thing in both his
     hands stays in the other. */
  carry.fp = function (vm, T, handR, handL, on, skip) {
    const ch = CBZ.playerChar, L = ch && ch._carry; if (SHOWN.size) for (const H of SHOWN) H.vm.visible = false;
    if (!vm || !L || !L.length || !handR || !CBZ.camera || !CBZ.fpHands) return false;
    const U = lensFrame(vm, handR), go = cl((ch._carryV || 0) / 1.2, 0, 1), sn = Math.sin(ch.phase || 0) * go; let any = false;
    _a.set(0, 0, -1).applyQuaternion(_cq); const pitch = Math.asin(cl(_a.y, -1, 1));
    const not = skip === "both" ? "both" : skip ? keyOf(skip) : "";
    for (const H of L) {
      if (H.state === "gone" || not === "both" || (not && H.on[not] && !H.on[not === "la" ? "ra" : "la"])) continue; const e = H.eye || (H.eye = eyeOf(ch, H) || { none: 1 }); if (e.none || !(H.vm || lens(H))) continue;
      const g = H.vm, near = on && on.H === H ? on : H.near, k = near ? sm(cl(near.k, 0, 1)) : 1; if (g.parent !== vm) vm.add(g); g.visible = H.obj.visible; any = true;
      for (const [a, b] of H.vmParts) { b.quaternion.copy(a.quaternion); b.visible = a.visible; }          // (a lid, a lever, a ring)
      // level, and a little up to the eye as he looks down at it
      _tq.setFromAxisAngle(X, -pitch).multiply(HALF); _E.s = U;
      if (e.inHand) { const key = e.la ? "la" : "ra", C = H.move || H.pose ? moved(e[key], H.move || NONE, H.pose) : e[key], i = key === "la" ? 1 : 0; _E.q.setFromAxisAngle(X, -pitch * 0.25).multiply(HALF); _E.p.set(0, -0.006 * Math.abs(sn), 0).applyQuaternion(_E.q).multiplyScalar(U);
        lensHand(T[i], i ? handL : handR, key, _E, C, k); _E.p.copy(e.inHand.p).multiplyScalar(U).applyQuaternion(_hq2).add(_hp); _E.q.copy(_hq2).multiply(e.inHand.q);
      } else {
        _E.q.copy(_tq); if (e.hangs) _E.q.multiply(_q.setFromAxisAngle(X, sn * 0.055)).multiply(_q2.setFromAxisAngle(AXES[2], Math.cos((ch.phase || 0) * 2) * go * 0.018)); if (H.move) _E.q.multiply(_q.setFromEuler(_e.set(H.move.pitch || 0, H.move.yaw || 0, 0, "YXZ"))); _E.q.multiply(e.q);
        _E.p.copy(e.c); if (H.move) { _E.p.x += H.move.x || 0; _E.p.y += H.move.y || 0; _E.p.z += H.move.z || 0; } _E.p.x += sn * 0.007; _E.p.y -= (e.hangs ? 0.014 : 0.009) * Math.abs(sn); if (e.hangs) _E.p.z += sn * 0.022 * (H.side === "l" ? 1 : -1);
        _E.p.applyQuaternion(_q.setFromAxisAngle(X, cl(-pitch * 0.35, -0.42, 0.42)).multiply(HALF)).multiplyScalar(U).sub(_a.fromArray(e.ref).multiplyScalar(U).applyQuaternion(_E.q));
      }
      let from = null; if (near) { from = lensAt(near.W, near.G, U, _F0); if (k < 1) { _E.p.lerpVectors(from.p, _b.copy(_E.p), k); _E.q.slerpQuaternions(from.q, _q2.copy(_E.q), k); _E.s = lerp(from.s, _E.s, k); } }
      if (!e.inHand || near) for (const key of ["la", "ra"]) {
        if (key === not) continue; const i = key === "la" ? 1 : 0, b = e[key], a = near && near.G ? (near.on || (near.on = {}))[key] || (near.G[key] ? (near.on[key] = onIt(near.G[key], near.G.x, near.G.q)) : null) : null; if (!a && (!b || e.inHand)) continue;
        if (!a) lensHand(T[i], i ? handL : handR, key, _E, b, near ? k : 1); else if (!b || e.inHand) { if (k < 1) lensHand(T[i], i ? handL : handR, key, _E, a, 1 - k); } else lensHand(T[i], i ? handL : handR, key, _E, lensMix(a, b, sm(cl((k - 0.1) / 0.7, 0, 1))), 1);
      }
      g.position.copy(_E.p).applyMatrix4(_vi); g.quaternion.copy(_vq).multiply(_E.q); g.scale.copy(H.size).multiplyScalar(_E.s);
    }
    return any;
  };
  // held where it is, but for this (metres left, up, ahead of there; tipped ahead, turned to his left, over to his right)
  const _MV = { p: new V3(), n: new V3(), f: new V3(), c: null, pose: "", give: 1 };
  function moved(C, m, pose) { _q.setFromEuler(_e.set(m.pitch || 0, m.yaw || 0, m.roll || 0, "YXZ")); _MV.p.copy(C.p); _MV.p.x += m.x || 0; _MV.p.y += m.y || 0; _MV.p.z += m.z || 0; _MV.n.copy(C.n).applyQuaternion(_q); _MV.f.copy(C.f).applyQuaternion(_q); _MV.c = C.c; _MV.pose = pose || C.pose; return _MV; }
  const _MX = { p: new V3(), n: new V3(), f: new V3(), c: [0, 0, 0], pose: "", give: 0.8 };
  function lensMix(a, b, u) { _MX.p.lerpVectors(a.p, b.p, u); _MX.n.lerpVectors(a.n, b.n, u); _MX.f.lerpVectors(a.f, b.f, u); for (let i = 0; i < 3; i++) _MX.c[i] = lerp(a.c[i], b.c[i], u); _MX.pose = u < 0.5 ? a.pose : b.pose; _MX.give = 0.9; return _MX; }
  // one hand of his to a point of what the lens shows (C: n, f, pose as he looks along; at: the point in that node)
  carry.fpTo = function (vm, T, handR, handL, side, node, at, C, w) {
    const U = lensFrame(vm, handR), i = side === "l" ? 1 : 0; node.updateWorldMatrix(true, false); _F0.p.copy(at).applyMatrix4(node.matrixWorld).applyMatrix4(_cm); _F0.q.copy(HALF); _F0.s = U; lensHand(T[i], i ? handL : handR, i ? "la" : "ra", _F0, C, w);
  };
  // the lens's own copy of what he holds, or of a part of it
  carry.fpPart = function (ch, obj, part) { const H = pick(ch, obj); if (!H || !H.vm || !H.vm.visible) return null; const q = part ? H.vmParts.find((x) => x[0] === part) : null; return part ? (q ? q[1] : null) : H.vm; };
  // the hands on their way to it where it lies, or back from it
  carry.fpReach = function (vm, T, handR, handL, on, w) {
    const G = on.G, U = lensFrame(vm, handR), M = lensAt(on.W, G, U, _F0); for (const key of ["la", "ra"]) if (G[key]) { const i = key === "la" ? 1 : 0, C = (on.on || (on.on = {}))[key] || (on.on[key] = onIt(G[key], G.x, G.q)); lensHand(T[i], i ? handL : handR, key, M, C, w); if (w < 0.8) T[i].curl = "open"; }
  };

  CBZ.carry = carry;
  (CBZ.human = CBZ.human || {}).carry = carry;
})();
