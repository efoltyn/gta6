/* ============================================================
   entities/shieldarm.js   the riot shield (entities/riotshield.js) ON AN ARM: how it is held, what it
   stops, how it breaks, how it falls. The list of calls is at the top of entities/riotshield.js.

   THE ARM IS WORKED OUT, NOT AIMED: which way his upper arm goes and which way the shield looks
   give the elbow, the wrist and the sheet at once, so the forearm lies in the strap and the fist is
   round the bar in every pose, and going from one pose to another is five numbers going over.
     fl    upper arm forward (rad, 0 hangs)      ab    out to his left
     yaw   the shield turned to his left         pitch its top forward      roll  its left side up
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, RS = CBZ && CBZ.riotShield;
  if (!RS || RS.take) return;
  const V3 = THREE.Vector3, QT = THREE.Quaternion, M4 = THREE.Matrix4;
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x), sm = (k) => k * k * (3 - 2 * k), lerp = (a, b, t) => a + (b - a) * t;
  const step = (a, b, x) => sm(cl((x - a) / (b - a), 0, 1)), damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
  const FORE = RS.FORE, LIVE = RS.live = [], LYING = RS.lying = [];

  // ---- how he has it -----------------------------------------------------------------
  //                fl    ab    yaw    pitch  roll
  const UP =      [0.74, 0.24, -0.03, -0.05, 0.02], LOW =   [0.06, 0.20, 1.16, 0.02, 0.40], RUN = [0.34, 0.16, 0.72, 0.10, 0.20],
        CROUCH =  [1.30, 0.20, -0.02, -0.08, 0.00], GUN =   [0.61, 0.62, 0.10, -0.04, 0.02], LOWGUN = [0.10, 0.24, 1.02, 0.02, 0.34], LAY = [0.12, 0.08, 0.04, 0.02, 0.02];
  /* THE BLOWS (p 0..1, the shared clock of entities/meleeposes.js: it arrives at 0.43). Each: wound up, out, and
     what the body does with it is its row there. pz: the shoulder goes with it (m). */
  const BLOWS = RS.BLOWS = {
    shieldFace:   { wind: [-0.34, 0.04, 0.05, -0.16, 0.00], out: [0.62, -0.02, -0.06, 0.10, 0.02], pz: 0.10 },
    shieldEdge:   { wind: [-0.42, 0.06, 0.00, -0.42, 0.00], out: [0.78, 0.00, 0.00, 0.86, 0.02], pz: 0.10 },
    shieldSweep:  { wind: [0.10, -0.30, -0.86, 0.04, 0.10], out: [0.52, 0.62, 0.78, 0.06, -0.06], pz: 0.06 },
    shieldCharge: { wind: [-0.14, 0.02, -0.04, -0.10, 0.04], out: [0.30, 0.00, -0.02, 0.16, 0.04], pz: 0.08 },
    shieldDrop:   { wind: [0.92, 0.10, 0.00, -0.22, 0.00], out: [-0.10, 0.06, 0.00, -0.44, 0.00], pz: 0.02 },
  };
  RS.isBlow = (k) => !!BLOWS[k];
  const _P = new Float64Array(5), _u = new V3(), _f = new V3(), _n = new V3(), _x = new V3(), _z = new V3(), _y = new V3(), _g = new V3(), _g0 = new V3();
  const _q2 = new QT(), _q3 = new QT(), _m = new M4(), _m2 = new M4(), _e = new THREE.Euler(0, 0, 0, "YXZ"), X = new V3(1, 0, 0);
  let POSE = null; const _pt = new V3();
  const poseOf = (B) => { const F = CBZ.fpHands, p = F.hookPose(0.0160 / B.hand); if (p !== POSE) { POSE = p; F.contactOf(p, _pt); } return p; };
  /* arm + shield for the five numbers. S: his left shoulder (metres, body frame), l1 l2 his bones there, hand its size.
     out: { q upper arm, e elbow, h hand in the forearm, c, sq the shield, W, E, hq } */
  function solve(K, P, S, l1, l2, hand, mir, out, turn) {
    const sa = Math.sin(P[1]), ca = Math.cos(P[1]); _u.set(sa * Math.cos(P[0]), -ca * Math.cos(P[0]), Math.sin(P[0])).normalize(); out.sq.setFromEuler(_e.set(P[3], P[2], P[4]));
    if (turn) { _u.applyQuaternion(turn); out.sq.premultiply(turn); }                  // (turn: his trunk is turned and bent, the shield still looks where he does)
    out.E.copy(S).addScaledVector(_u, l1);
    _f.copy(FORE).negate().applyQuaternion(out.sq); out.W.copy(out.E).addScaledVector(_f, l2);
    // the fist on the end of the forearm, the back of it to the sheet
    _n.set(0, 0, 1).applyQuaternion(out.sq).addScaledVector(_f, -_n.dot(_f)).normalize(); _z.copy(_f).negate(); _x.crossVectors(_n, _z); out.hq.setFromRotationMatrix(_m.makeBasis(_x, _n, _z));
    _g.copy(out.W).addScaledVector(_x, _pt.x * mir * hand).addScaledVector(_n, _pt.y * hand).addScaledVector(_z, _pt.z * hand);
    out.c.copy(K.grip).applyQuaternion(out.sq).negate().add(_g);
    // the upper arm: down its own bone, its elbow opening the way the forearm goes
    _y.copy(_u).negate(); _z.copy(_f).addScaledVector(_u, -_f.dot(_u)); if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1); _z.normalize(); _x.crossVectors(_y, _z); out.q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    out.e = -Math.acos(cl(_f.dot(_u), -1, 1)); _q2.setFromAxisAngle(X, out.e); out.h.copy(out.q).multiply(_q2).invert().multiply(out.hq);
    return out;
  }
  const solved = () => ({ E: new V3(), W: new V3(), c: new V3(), sq: new QT(), q: new QT(), h: new QT(), hq: new QT(), e: 0, pz: 0 });
  RS.solve = solve; RS.solved = solved; RS.gripPose = poseOf;

  const chOf = (a) => (a ? a.isPlayer || a === CBZ.player ? CBZ.playerChar : a.parts ? a : a.char && a.char.parts ? a.char : null : null);
  RS.of = (a) => { const ch = chOf(a); return (ch && ch._rsh) || null; };
  // held on the arm (not slung): the hand is taken
  RS.held = (a) => { const H = RS.of(a); return H && !H.slung && !H.S.dead ? H : null; };
  // how much of what is shot at him from x z meets the sheet: 1 from before him, 0 from the side and from behind
  RS.faces = (a, x, z) => { const H = RS.held(a); if (!H || H.up < 0.4 || !H.ch.group) return 0; const g = H.ch.group, dx = x - g.position.x, dz = z - g.position.z; return cl(((dx * Math.sin(g.rotation.y) + dz * Math.cos(g.rotation.y)) / (Math.hypot(dx, dz) || 1) - 0.45) / 0.4, 0, 1); };
  RS.up = (a) => { const H = RS.held(a); return !!H && H.up > 0.5; };

  RS.take = function (a, obj, o) {
    const ch = chOf(a); if (!ch || !ch.body || !ch.parts.la || ch.parts.la.visible === false) return null; o = o || {};
    if (ch._rsh) { if (ch._rsh.obj === obj) { ch._rsh.slung = !!o.sling; return ch._rsh; } RS.drop(ch); }
    if (typeof obj === "string" || !obj) obj = RS.model(obj || "clear", o); const S = RS.rec(obj); if (!S) return null;
    const i = LYING.findIndex((L) => L.obj === obj); if (i >= 0) LYING.splice(i, 1);
    if (CBZ.carry && CBZ.carry.of(ch, "l")) CBZ.carry.drop(ch, "l");
    let from = null; if (obj.parent && obj.parent !== ch.body && !o.now) { obj.updateWorldMatrix(true, false); ch.body.updateWorldMatrix(true, false); from = { p: new V3(), q: new QT(), k: 0 }; _m2.copy(ch.body.matrixWorld).invert().multiply(obj.matrixWorld).decompose(from.p, from.q, _g); }
    obj.userData.noBodyVolume = true; if (obj.parent !== ch.body) { obj.removeFromParent(); ch.body.add(obj); } obj.visible = true;      // (what he holds is none of his own width, as with everything carried: carry.js)
    const H = { ch, obj, S, K: S.K, up: o.up ? 1 : 0, want: !!o.up, slung: !!o.sling, back: o.sling ? 1 : 0, k: o.now ? 1 : 0, gun: 0, cr: 0, run: 0, br: 0, rt: 0, P: new Float64Array(5), A: solved(), key: 1e9, kick: new Float64Array(6), yaw0: null, turn: 0, lean: 0, own: a, far: false, from, hid: false, lay: -1, t: 0, solveN: 0 };
    ch._rsh = H; LIVE.push(H); if (ch.setHandPose && !H.slung) ch.setHandPose("l", CBZ.fpHands && CBZ.carry && CBZ.carry.measure(ch) ? poseOf(CBZ.carry.measure(ch)) : "grip"); arms(ch, 0, 0); return H;
  };
  RS.guard = function (a, on) { const H = RS.of(a); if (H) H.want = !!on; return !!H; };
  RS.sling = function (a, on) { const H = RS.of(a); if (!H) return false; if (H.slung !== !!on) { H.slung = !!on; H.S.want = 0; const ch = H.ch; if (ch.setHandPose) ch.setHandPose("l", on ? "relaxed" : poseOf(CBZ.carry.measure(ch))); if (CBZ.sfx && ch === CBZ.playerChar) CBZ.sfx("cloth", { volume: 0.5 }); } return true; };
  function off(H) { const i = LIVE.indexOf(H); if (i >= 0) LIVE.splice(i, 1); const ch = H.ch, lean = ch._rsLean || 0; if (ch._rsh === H) ch._rsh = null; if (H.belt) { H.belt.removeFromParent(); H.belt = null; } if (ch._rsLean) { ch.body.rotation.x -= ch._rsLean; ch._rsLean = 0; } if (ch.parts && ch.parts.la) { ch.parts.la.position.z = ch.parts.la.userData._armRestZ || 0; const c = ch.parts.la.userData.cap; if (c && !H.slung) ch._rsHome = { q: ch.parts.la.quaternion.clone(), e: ch.low ? ch.low.la.rotation.x : 0, k: 0, lean }; } if (ch.setHandPose && !H.slung) ch.setHandPose("l", "relaxed"); }
  // set down before him: he bends, it stands on its edge, and leans on the wall that is there or goes over
  RS.setDown = function (a) { const H = RS.held(a); if (!H || H.lay >= 0 || H.S.letGo > 0) return false; H.lay = 0; return true; };
  // not drawn, and still his (he sits in a car)
  RS.hide = function (a, on) { const H = RS.of(a); if (!H || H.hid === !!on) return; H.hid = !!on; H.obj.visible = !on; if (H.belt) H.belt.visible = !on; };
  // gone from him without falling (he is put away, or is to be somebody else)
  RS.clear = function (a) { const H = RS.of(a); if (!H) return null; off(H); H.obj.removeFromParent(); return H.obj; };

  /* before(ch): what was added to him last step comes off first (character.js animChar) */
  RS.before = function (ch) { if (ch._rsLean) { ch.body.rotation.x -= ch._rsLean; ch._rsLean = 0; } };

  function aim5(H, ch, dt, speed) {
    const sp = Math.abs(speed || 0), P = _P, up = sm(H.up), gun = H.gun, cr = sm(cl(H.cr, 0, 1)), run = H.run;
    for (let i = 0; i < 5; i++) { let u = lerp(UP[i], CROUCH[i], cr), l = lerp(LOW[i], RUN[i], run); u = lerp(u, GUN[i], gun); l = lerp(l, LOWGUN[i], gun * (1 - run)); P[i] = lerp(l, u, up); }
    if (H.lay >= 0) { const k = sm(cl(H.lay / 0.34, 0, 1)); for (let i = 0; i < 5; i++) P[i] = lerp(P[i], LAY[i], k); }
    if (cr > 0 && up < 1) for (let i = 0; i < 5; i++) P[i] = lerp(P[i], CROUCH[i], cr * (1 - up) * 0.9);
    // the walk is in it: the shoulder swings a little, the weight comes round after the step
    const ph = ch.phase || 0, go = cl(sp / 1.4, 0, 1.4), s1 = Math.sin(ph), s2 = Math.cos(ph * 2), wt = H.K.kg > 6 ? 0.7 : 1;
    P[0] += go * (s1 * lerp(0.075, 0.018, up) + s2 * 0.012) * wt; P[2] += go * s1 * lerp(0.05, 0.022, up); P[3] += go * s2 * 0.014; P[4] += go * lerp(0.045, 0.016, up) * Math.cos(ph) + Math.sin((ch.breath || 0) * 1.6) * 0.006;
    // it is late into a turn, and overshoots
    const g = ch.group; if (g) { const y = g.rotation.y; if (H.yaw0 != null && dt > 0) { let d = y - H.yaw0; d = Math.atan2(Math.sin(d), Math.cos(d)) / dt; H.turn = damp(H.turn, cl(d, -5, 5), 9, dt); } H.yaw0 = y; }
    P[2] -= H.turn * 0.035 * lerp(0.5, 1, up);
    // knocked back by what hit it: three springs
    const k = H.kick; if (dt > 0) for (let i = 0; i < 3; i++) { const n = 2; for (let j = 0; j < n; j++) { const h = dt / n; k[i + 3] += (-190 * k[i] - 17 * k[i + 3]) * h; k[i] += k[i + 3] * h; } k[i] = cl(k[i], -0.7, 0.7); }
    P[0] -= k[0]; P[2] += k[1]; P[3] += k[2];
    return P;
  }
  // through a blow: how far wound up, how far out
  function blow5(H, ch, P) {
    const B = ch.punchT > 0 ? BLOWS[ch.punchKind] : null; H.pz = 0; if (!B) return; const MP = CBZ.meleePoses, dur = ch.punchDur || 0.6, p = cl(1 - ch.punchT / dur, 0, 1);
    let d = MP ? MP.drive(p) : 0; if (ch.punchLandP >= 0 && p > ch.punchLandP && ch._mLandD != null) d = Math.min(d, ch._mLandD);
    const w = step(0, 0.20, p) * (1 - step(0.20, 0.42, p)), all = step(0, 0.10, p) * (1 - step(0.72, 1, p));
    // (every one of them starts and ends at the ready, whatever way he had it)
    for (let i = 0; i < 5; i++) P[i] = lerp(P[i], UP[i], all) + B.wind[i] * w + B.out[i] * d; H.pz = B.pz * d; H.blow = d;
  }
  const _eb = new THREE.Euler(), _tn = new QT(), _sh = new V3(), REST_Q = new QT().setFromRotationMatrix(new M4().makeBasis(new V3(0, 0, 1), new V3(1, 0, 0), new V3(0, 1, 0)));
  // how far its lowest corner is over the floor under his feet
  function overFloor(H, B) {
    const K = H.K, A = H.A, b = H.ch.body; let low = 1e9; for (let s = -1; s < 2; s += 2) { _g.set(s * K.w * 0.46, -K.h / 2, 0).applyQuaternion(A.sq).add(A.c).applyQuaternion(b.quaternion); if (_g.y < low) low = _g.y; }
    return low + b.position.y * B.k;
  }
  /* A KNEE THAT COMES UP AGAINST IT, running or down on one: how far it would be through the sheet (m), and in _knee how far below the bar */
  const LEGS = ["ll", "rl"]; let _knee = 0;
  function knees(H, B) {
    const ch = H.ch, A = H.A, K = H.K, low = ch.low; let m = 0; _q2.copy(A.sq).invert();
    for (const k of LEGS) {
      const p = ch.parts[k], l = low && low[k]; if (!p || !l || p.visible === false) continue; _g.copy(l.position).applyQuaternion(p.quaternion).add(p.position);
      if (p.parent !== ch.body) _g.sub(ch.body.position).applyQuaternion(_q3.copy(ch.body.quaternion).invert());
      _g.multiplyScalar(B.k).sub(A.c).applyQuaternion(_q2); if (Math.abs(_g.x) > K.w / 2 + 0.03 || _g.y < -K.h / 2 - 0.04 || _g.y > K.h / 2 || _g.z > 0.35) continue;
      const n = _g.z + _g.x * _g.x / (2 * K.R) + K.t + 0.078; if (n > m) { m = n; _knee = Math.max(0.18, K.grip.y - _g.y); }
    }
    return m;
  }
  function arms(ch, dt, speed, again) {
    const H = ch._rsh; if (!H) return; const part = ch.parts.la, low = ch.low && ch.low.la, cap = part && part.userData.cap, B = CBZ.carry && CBZ.carry.measure(ch);
    if (!part || !low || !cap || !cap.userData.fit || !B) return;
    const S = H.S; H.t += dt || 0;
    if (dt > 0) {
      if (H.out && ch.group && ch.group.parent) { H.out = false; LIVE.push(H); }        // (he was built before he was wanted, or put away: back in the world)
      const fell = (ch.fall && ch.fall.on) || ch.koPose || ch.koT > 0; if (fell && !H.slung) { RS.drop(ch, H.own); return; }
      const aimed = ch.aimingPose || H.gunT > H.t - 0.25, full = !!gunIn(ch);
      const sp = Math.abs(speed || 0), wantUp = H.want || aimed || ch.blockT > 0 || H.alarm > H.t || blowing(ch) ? 1 : 0;
      H.up = damp(H.up, wantUp, wantUp ? 13 : 5.5, dt); if (H.up < 0.002) H.up = 0; if (H.up > 0.998) H.up = 1;
      H.gun = damp(H.gun, full ? 1 : 0, 9, dt); H.cr = damp(H.cr, ch._cb || 0, 14, dt); H.run = damp(H.run, sp > 3.0 && !wantUp ? 1 : 0, 6, dt); H.back = damp(H.back, H.slung ? 1 : 0, 7, dt); if (H.back > 0.995) H.back = 1; if (H.back < 0.005) H.back = 0; H.k = Math.min(1, H.k + dt / 0.24); if (H.from && (H.from.k += dt / 0.34) >= 1) H.from = null;
      if (H.lay >= 0) H.lay += dt;
      if (H.S.letGo > 0 && (H.S.letGo -= dt) <= 0) { RS.drop(ch); return; }
      const cam = CBZ.camera; if (cam && ch.group) { const p = ch.group.position, dx = cam.position.x - p.x, dz = cam.position.z - p.z, d2 = dx * dx + dz * dz; RS.lod(S, d2 > 26 * 26); H.far = d2 > 40 * 40; }
    }
    const P = aim5(H, ch, dt, speed); blow5(H, ch, P);
    const bend = H.lay >= 0 ? 0.80 * sm(cl(H.lay / 0.4, 0, 1)) : 0; _q3.copy(ch.body.quaternion); if (bend) { _eb.copy(ch.body.rotation); _eb.x += bend; _q3.setFromEuler(_eb); }
    const turn = _tn.identity().slerp(_q3.invert(), Math.max(lerp(0.5, 0.94, H.up), H.lay >= 0 ? sm(cl(H.lay / 0.3, 0, 1)) : 0));
    H.P.set(P);
    const key = P[0] * 3 + P[1] * 5 + P[2] * 7 + P[3] * 11 + P[4] * 13 + (H.pz || 0) * 17 + turn.x * 21 + turn.y * 19 + turn.z * 15 + (H.far || !ch.low.ll ? 0 : ch.parts.ll.rotation.x * 9 + ch.parts.rl.rotation.x * 8 + ch.low.ll.rotation.x * 6 + ch.low.rl.rotation.x * 5), tol = H.far ? 0.12 : 0.004;
    if (H.back < 1) {
      if (!(Math.abs(key - H.key) < tol) || H.vkey !== B.key) {
        H.key = key; H.vkey = B.key; H.solveN++; poseOf(B); const mir = cap.userData.side < 0 ? -1 : 1, rest = part.userData._armRestZ || 0; H.A.pz = rest + (H.pz || 0) * B.u;
        _sh.set(part.position.x * B.k, part.position.y * B.k, H.A.pz * B.k); solve(H.K, P, _sh, B.arm, B.fore, B.hand, mir, H.A, turn);
        // his elbow does not go into his ribs, nor his fist: the whole arm comes forward until it is clear
        // and the sheet not into the ground: the arm comes up with it
        for (let i = 0; i < 2; i++) { const low = overFloor(H, B); if (low > 0.03) break; P[0] += Math.min(0.5, (0.035 - low) * 2.6); solve(H.K, P, _sh, B.arm, B.fore, B.hand, mir, H.A, turn); }
        // his knee pushes the foot of it out before him
        if (!H.far) for (let i = 0; i < 3; i++) { const n = knees(H, B); if (n < 0.004) break; P[3] -= Math.min(0.26, 0.75 * n / _knee); P[0] += Math.min(0.22, n * 1.1); solve(H.K, P, _sh, B.arm, B.fore, B.hand, mir, H.A, turn); }
        const need = clearOf(H, B); if (need > 0.002) { H.A.pz += Math.min(0.12, need) * B.u; _sh.z = H.A.pz * B.k; solve(H.K, P, _sh, B.arm, B.fore, B.hand, mir, H.A, turn); }
      }
      const k = again ? 1 : sm(H.k) * (1 - H.back);
      if (k > 0.001 && !H.slung) {
        if (k >= 1) { part.quaternion.copy(H.A.q); low.rotation.set(H.A.e, 0, 0); part.position.z = H.A.pz; cap.quaternion.copy(H.A.h); }
        else { part.quaternion.slerp(H.A.q, k); low.rotation.set(lerp(low.rotation.x, H.A.e, k), 0, 0); part.position.z = lerp(part.position.z, H.A.pz, k); cap.quaternion.copy(REST_Q).slerp(H.A.h, k); }
        if (CBZ.charWristTwist) CBZ.charWristTwist(ch, "l");
      }
    }
    seat(H, B); if (dt > 0) H.br = damp(H.br, handFree(ch) && !H.slung && (blowing(ch) ? ch.punchKind !== "shieldSweep" : ch.blockT > 0 || ch.fightStance) ? 1 : 0, 16, dt); if (H.br > 0.02) brace(H, B, sm(H.br));
    if (dt > 0) H.rt = damp(H.rt, blowing(ch) && !handFree(ch) && gunIn(ch) ? 1 : 0, 24, dt); if (H.rt > 0.02) retain(H, B, sm(H.rt));
    // the blow of what hit it goes on into his trunk
    if (dt > 0 && !again) { const l = cl(-H.kick[0] * 0.30 - H.kick[2] * 0.05, -0.16, 0.05) + bend; if (Math.abs(l) > 0.002) { ch.body.rotation.x += l; ch._rsLean = l; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); } }
  }
  const blowing = (ch) => ch.punchT > 0 && !!BLOWS[ch.punchKind];
  /* HIS OTHER HAND, with nothing in it, goes against the back of the sheet, knuckles first: two arms behind it. */
  const handFree = (ch) => !gunIn(ch) && !(CBZ.carry && CBZ.carry.of(ch, "r")) && !ch.cuffed && !ch.verbHold && ch.parts.ra.visible !== false;
  const PALM = { c: [0, 0.004, -0.098], p: [0, 0, 0], n: [0, 0, 0], f: [0, 0, 0], e: null, pose: "fist", give: 0.55 };
  function brace(H, B, k) {
    const A = H.A, K = H.K; RS.at(K, -0.175, 0.06, -K.t - 0.002, _g).applyQuaternion(A.sq).add(A.c).toArray(PALM.p); const ra = H.ch.parts.ra.position; k *= step(0.43, 0.55, Math.hypot(_g.x - ra.x * B.k, _g.y - ra.y * B.k, _g.z)); if (k < 0.01) return; _g.set(-0.75, 0.66, 0).applyQuaternion(A.sq).toArray(PALM.n); _g.set(0.10, 0.12, 1).normalize().applyQuaternion(A.sq).toArray(PALM.f);
    H.A2 = CBZ.carry.solve(B, -1, PALM, H.A2); if (!H.A2) return; CBZ.carry.poseArm(H.ch, "r", H.A2, k); if (k > 0.5 && H.ch.setHandPose) H.ch.setHandPose("r", "fist");
  }
  /* A PISTOL IN IT: back beside his ribs, past the right edge of the sheet, the muzzle ahead. It does not go through the shield. */
  const RIB = { c: [0, 0.004, -0.098], p: [0, 0, 0], n: [-1, 0, 0], f: [0, 0, 1], e: null, pose: null, give: 0.4 };
  function retain(H, B, k) {
    const r = H.ch.parts.ra.position; RIB.p[0] = r.x * B.k - 0.05; RIB.p[1] = r.y * B.k - 0.27; RIB.p[2] = 0.07; H.A3 = CBZ.carry.solve(B, -1, RIB, H.A3); if (H.A3) CBZ.carry.poseArm(H.ch, "r", H.A3, k);
  }
  const gunIn = (ch) => { const s = ch.sockets && ch.sockets.thirdPersonWeapon; if (ch === CBZ.playerChar && CBZ.fpsArmed) return CBZ.fpsArmed(); const o = s && s.children[0]; return o && o.visible ? o : null; };
  const RIBS = [0.15, 0.45, 0.75, 1];
  function clearOf(H, B) { const CA = CBZ.charArmTo, A = H.A; if (!CA || !CA.bodyPen) return 0; let m = 0; for (const t of RIBS) { _g.lerpVectors(A.E, A.W, t).multiplyScalar(B.u); const p = CA.bodyPen(H.ch, _g, 0.052 * B.u, B.V); if (p > m) m = p; } return m * B.k; }
  /* WHERE THE SHEET IS: on the arm; on its way over his shoulder; flat on his back, its bar to him. */
  const _bp = new V3(), _bq = new QT(), TURN = new QT().setFromAxisAngle(new V3(0, 1, 0), Math.PI);
  function seat(H, B) {
    const o = H.obj, u = B.u; o.scale.setScalar(u);
    const arm = H.back < 0.6; if (o.userData.onArm !== arm) { o.userData.onArm = arm; if (H.ch._sp) H.ch._sp.kids = -1; }      // (entities/spine.js: with the arm, or with the back)
    if (H.back > 0) { if (H.rear == null || H.bkey !== B.key) { H.bkey = B.key; H.rear = B.rear(B.sh - 0.42, B.sh - 0.02, 0.12); } _bp.set(0.02, B.sh - 0.30, -(H.rear + 0.112)); _bq.copy(TURN).multiply(_q3.setFromEuler(_e.set(-0.06, 0, 0.10))); belt(H, B); } else if (H.belt) H.belt.visible = false;
    if (H.back >= 1) { o.position.copy(_bp).multiplyScalar(u); o.quaternion.copy(_bq); return; }
    o.position.copy(H.A.c); o.quaternion.copy(H.A.sq);
    if (H.back > 0) { const k = sm(H.back), arc = Math.sin(Math.PI * k); o.position.lerp(_bp, k); o.position.x += arc * 0.42; o.position.y += arc * 0.16; o.quaternion.slerp(_bq, k); }
    o.position.multiplyScalar(u); if (H.from) { const k = sm(H.from.k); o.position.lerpVectors(H.from.p, _bp.copy(o.position), k); o.quaternion.slerpQuaternions(H.from.q, _bq.copy(o.quaternion), k); }
  }
  // the webbing it hangs by, over his right shoulder and across his chest
  function belt(H, B) {
    const W = CBZ.wornKit; if (!H.belt || H.beltKey !== B.key) { if (H.belt) H.belt.removeFromParent(); H.beltKey = B.key; H.belt = W && W.sling ? W.sling(H.ch, { s: -1, L: 0.76, H: 0, D: 0.02, tip: -1.25, y: B.sh - 0.30, z: -(H.rear + 0.104) }, 0x1d1e21) : null; if (H.belt) { H.belt.userData.dynamic = true; H.ch.body.add(H.belt); } }
    if (H.belt) H.belt.visible = H.back > 0.8 && !H.far && !H.hid;
  }
  RS.arms = arms;
  // one who never moves (a shop's form): held as he stands, and no work after that
  RS.still = function (ch) { const H = ch._rsh; if (!H) return; for (let i = 0; i < 3; i++) arms(ch, 0.2, 0, true); const k = LIVE.indexOf(H); if (k >= 0) LIVE.splice(k, 1); };
  // the pistol has just been put in its hand (actorweapons.js): the left arm is the shield's again
  RS.again = function (ch) { const H = ch._rsh; if (!H || H.slung) return; arms(ch, 0, 0, true); };
  // the arm goes home when it has been let go
  RS.homeward = function (ch, dt) { const R = ch._rsHome; if (!R) return; R.k += dt / 0.3; if (R.k >= 1 || ch._rsh || (ch.fall && ch.fall.on)) { ch._rsHome = null; return; } const i = 1 - sm(R.k), p = ch.parts.la, l = ch.low.la; p.quaternion.slerp(R.q, i); l.rotation.x = lerp(l.rotation.x, R.e, i); if (R.lean) { ch._rsLean = R.lean * i; ch.body.rotation.x += ch._rsLean; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); } };

  // ---- WHAT IT STOPS ---------------------------------------------------------------------
  const _o = new V3(), _d = new V3(), _hit = { H: null, S: null, t: 0, s: 0, y: 0, front: true, point: new V3(), normal: new V3() };
  /* a line against the curved sheet: o, d (unit) in the world; the nearest crossing within reach. pad: a fist is wide */
  function cross(S, o, d, reach, pad, out) {
    const obj = S.obj; if (!obj.parent || !obj.visible || S.stage > 3) return null; const M = obj.matrixWorld; _m.copy(M).invert(); _o.copy(o).applyMatrix4(_m); _d.copy(d).transformDirection(_m); const sc = _m.getMaxScaleOnAxis(), K = S.K, L = reach * sc;
    const oz = _o.z + K.R, a = _d.x * _d.x + _d.z * _d.z, b = _o.x * _d.x + oz * _d.z, c = _o.x * _o.x + oz * oz - K.R * K.R; if (a < 1e-9) return null; const D = b * b - a * c; if (D < 0) return null; const r = Math.sqrt(D);
    for (const t of [(-b - r) / a, (-b + r) / a]) {
      if (t < 0 || t > L) continue; const x = _o.x + _d.x * t, z = oz + _d.z * t, y = _o.y + _d.y * t; if (z <= 0) continue; const s = Math.atan2(x, z) * K.R; if (Math.abs(s) > K.w / 2 + pad || Math.abs(y) > K.h / 2 + pad) continue;
      if (S.gone && (S.gone >> RS.pieceAt(S.G.C, s, y) & 1)) continue;
      out.S = S; out.t = t / sc; out.s = cl(s, -K.w / 2, K.w / 2); out.y = cl(y, -K.h / 2, K.h / 2); out.front = _d.x * x + _d.z * z < 0; out.point.copy(o).addScaledVector(d, out.t); out.normal.set(x / K.R, 0, z / K.R).transformDirection(M); return out;
    }
    return null;
  }
  const near = (H, o, d, reach) => { const p = H.ch.group.position, x = p.x - o.x, y = p.y + 1.1 - o.y, z = p.z - o.z, t = cl(x * d.x + y * d.y + z * d.z, 0, reach); return (x - d.x * t) ** 2 + (y - d.y * t) ** 2 + (z - d.z * t) ** 2 < 2.2; };
  const _best = { H: null, S: null, t: 0, s: 0, y: 0, front: true, point: new V3(), normal: new V3() };
  /* man: whoever the round would meet at reach. A gun's idea of a body is wider than the body and stands out before his
     sheet, so his own is looked for as far as the middle of him. */
  RS.ray = function (o, d, far, skip, man) {
    let got = null; for (const H of LIVE) { if (H.ch === skip || !H.ch.group) continue; let reach = far;
      if (man && (H.own === man || H.ch === man.char)) { const p = H.ch.group.position, w = d.x * d.x + d.z * d.z; if (w > 0.01) reach = Math.max(far, ((p.x - o.x) * d.x + (p.z - o.z) * d.z) / w); }
      if (!near(H, o, d, reach)) continue; H.ch.group.updateWorldMatrix(true, false); H.obj.updateWorldMatrix(true, false); const h = cross(H.S, o, d, got ? Math.min(got.t, reach) : reach, 0, _hit); if (h) { got = _best; got.H = H; got.S = h.S; got.t = h.t; got.s = h.s; got.y = h.y; got.front = h.front; got.point.copy(h.point); got.normal.copy(h.normal); } }
    return got;
  };
  // the step a fist, a bat's end, a bottle has just made (a to b), r wide
  const _dd = new V3(), _oo = new V3();
  RS.meets = function (x, a, b, r) {
    const H = x && x.S ? x : RS.of(x); if (!H) return null; H.obj.updateWorldMatrix(true, false); _dd.subVectors(b, a); const l = _dd.length(); if (l < 1e-5) return null; _dd.multiplyScalar(1 / l); _oo.copy(a).addScaledVector(_dd, -0.02);
    const h = cross(H.S, _oo, _dd, l + r + 0.02, r * 0.5, _hit); if (h) h.H = H; return h;
  };

  /* something flung, a dog's jaws, a fist nobody follows: at x y z, going the way d; what = its row in BLUNT. True: the shield had it. */
  const _sa = new V3(), _sb = new V3();
  RS.stops = function (a, x, y, z, dx, dy, dz, what, force) {
    const H = RS.held(a); if (!H) return false; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; _sa.set(x - dx * 1.3, y - dy * 1.3, z - dz * 1.3); _sb.set(x + dx * 0.5, y + dy * 0.5, z + dz * 0.5);
    const h = RS.meets(H, _sa, _sb, 0.06); if (!h || !h.front) return false; RS.hit(H, { s: h.s, y: h.y, melee: what || "rock", force: force == null ? 1 : force, dir: _sb.set(dx, dy, dz) }); return true;
  };

  /* HURT BY SOMETHING THAT WAS DECIDED, NOT FOLLOWED (every mode's damage calls ask here first): what of it reaches him, 0..1.
     what: the cause as the game writes it ("gunned down", "shot", "explosion", "hit by a bottle"); by: whoever did it, his
     gun prices the round; o: { point, origin, wkey, kind, pellets }. A blow that landed by contact has asked already. */
  const SHOT = /shot|gunned|bullet|drive-by|raked|cut down|hail|sniper/i, BLAST = /explo|blast|airstrike|grenade|rocket|mortar/i, TEETH = /dog|hound|maul|bitten/i, FLUNG = /bottle|brick|rock|thrown/i, _ar = dice(77), _from = { x: 0, y: 0, z: 0 };
  const roundIn = (by, o) => { const w = (o && o.wkey) || (by && by.weapon) || ""; if (w && CBZ.armour && CBZ.armour.roundOf(w)) return w; return /sniper|marksman/i.test(w) ? "300wm" : /rifle|carbine|ak|m4|lmg|machine ?gun/i.test(w) ? "556" : /shotgun/i.test(w) ? "buck" : "9mm"; };
  RS.against = function (a, x, z, what, by, o) {
    const H = RS.held(a); if (!H || x == null || !isFinite(x) || !what) return 1; const g = H.ch.group.position, dx = g.x - x, dz = g.z - z;
    if (SHOT.test(what) || (o && o.kind === "bullet")) {
      const from = o && o.origin, at = o && (o.point || o.impact), rd = roundIn(by, o), n = rd === "buck" || /shotgun/i.test(rd) ? 5 : 1; _from.x = from ? from.x : x; _from.z = from ? from.z : z; _from.y = from && from.y != null ? from.y : by && by.pos && by.pos.y != null ? by.pos.y + 1.45 : g.y + 1.45;
      if (at && at.y != null) { _cf.set(_from.x, _from.y, _from.z); _cd.set(at.x, at.y, at.z).sub(_cf); const far = _cd.length() || 1; _cd.multiplyScalar(1 / far); const st = Math.max(0, far - 2.2); _cf.addScaledVector(_cd, st); H.obj.updateWorldMatrix(true, false); const h = cross(H.S, _cf, _cd, far - st + 0.3, 0, _hit); return h ? RS.hit(H, { s: h.s, y: h.y, round: rd, pellets: n, dir: _cd }) : 1; }
      return RS.cover(a, _from, rd, _ar(), _ar(), { pellets: n });
    }
    if (BLAST.test(what) || (o && o.kind === "blast")) return RS.shock(a, dx, dz, 1 / (1 + Math.hypot(dx, dz) * 0.18));
    const it = TEETH.test(what) ? "dog" : FLUNG.test(what) ? "bottle" : null; if (!it) return 1;
    return RS.stops(a, g.x - dx * 0.2, g.y + (it === "dog" ? 0.95 : 1.2), g.z - dz * 0.2, dx, 0, dz, it, 1) ? 0 : 1;
  };

  /* WHAT GOES THROUGH. threat and energy are the round's own (systems/armour.js). Clear sheet stops a pistol; a rifle and
     a load of buckshot go through it and lose some of their force. The ballistic one takes pistols all day, a rifle for a while. */
  const THREAT = { threat: 1, energy: 500, pellets: 1 };
  const roundOf = (id) => (typeof id === "object" && id ? id : (CBZ.armour && CBZ.armour.roundOf && CBZ.armour.roundOf(id)) || THREAT);
  const BLUNT = { fist: 0.5, kick: 1.2, baton: 3, bat: 6.5, pipe: 6, club: 6, crowbar: 7, pickaxe: 11, hatchet: 9, machete: 6, sword: 5, katana: 5, gladius: 5, knife: 1.4, shank: 1, rifle: 4, bottle: 2.5, tray: 2.5, rock: 4, dog: 1.5, shield: 3, blast: 60 };
  const CUTS = { knife: 1, shank: 1, machete: 1, sword: 1, katana: 1, gladius: 1, hatchet: 1 }, _wp = new V3(), _wn = new V3();
  const worldAt = (S, s, y, p, n) => { RS.at(S.K, s, y, 0, p).applyMatrix4(S.obj.matrixWorld); const a = s / S.K.R; n.set(Math.sin(a), 0, Math.cos(a)).transformDirection(S.obj.matrixWorld); };
  const sound = (name, p, o) => { if (CBZ.worldSfx) CBZ.worldSfx(name, p.x, p.z, Object.assign({ y: p.y }, o)); };
  RS.hit = function (x, h) {
    const S = RS.rec(x) || (x && x.S) || (RS.of(x) || {}).S; if (!S || S.dead) return 1; const H = LIVE.find((q) => q.S === S) || null, K = S.K, rnd = S.rnd || (S.rnd = dice(S.seed)), clear = !K.win, s = h.s || 0, y = h.y || 0;
    let dmg = 0, thru = 0, push = 0.2; worldAt(S, s, y, _wp, _wn); S.last[0] = s; S.last[1] = y;
    if (h.melee) {
      const name = h.melee, f = h.force || 1; dmg = (BLUNT[name] || 2) * f * (clear ? 1 : 0.3); push = cl(0.10 + 0.05 * (BLUNT[name] || 1) * f, 0.08, 0.7); const cut = CUTS[name];
      if (cut) RS.mark(S, s, y, 0.16 + rnd() * 0.12, 6, h.rot != null ? h.rot : (rnd() - 0.5) * 2.2, 1.3); else if (dmg > 0.8) { RS.mark(S, s, y, 0.13 + 0.012 * (BLUNT[name] || 1), 7, rnd() * 6); if (clear && (BLUNT[name] || 0) * f > 5) RS.mark(S, s, y, 0.12, 0, rnd() * 6); }
      sound(name === "fist" || name === "kick" || name === "dog" ? "thud" : "metal_hit", _wp, { volume: cl(0.3 + push, 0.3, 0.9), pitch: clear ? 0.72 + rnd() * 0.12 : 0.55 + rnd() * 0.1 });
    } else {
      const R = roundOf(h.round), n = h.pellets || 1, T = R.threat, E = R.energy / (R.pellets || 1), buck = (R.pellets || 1) > 1, weak = S.hp < 22;
      if (clear) { if (T > 1.75) thru = cl(0.42 + 0.10 * (T - 1.75), 0.42, 0.8); else if (buck) thru = 0.45; else if (weak && rnd() < 0.5) thru = 0.45; dmg = buck ? 6.5 : cl(E / 500 * 12, 9, 46); }
      else { if (T > 5) thru = 0.6; else if (S.hp < 14 && T > 2.4) thru = 0.45; dmg = T <= 2.6 ? cl(E / 500 * 1.6, 0.4, 8) : cl(E / 1300 * 13, 12, 60); if (buck) dmg = 0.8; }
      dmg *= n; push = cl(0.05 + E * n / 3600, 0.06, 0.62);
      for (let i = 0; i < Math.min(n, 4); i++) { const s1 = s + (i ? (rnd() - 0.5) * 0.18 : 0), y1 = y + (i ? (rnd() - 0.5) * 0.18 : 0); RS.mark(S, s1, y1, clear ? (buck ? 0.075 : 0.135 + 0.021 * T + rnd() * 0.04) : T > 2.6 ? 0.075 : buck ? 0.035 : 0.052 + rnd() * 0.012, clear ? (thru ? 2 : rnd() < 0.5 ? 0 : 1) : T > 2.6 || thru ? 5 : 4, rnd() * 6.28); }
      if (CBZ.bulletImpact && !h.quiet) { try { CBZ.bulletImpact(_wp, _wn, { kind: "spark", surface: clear ? "glass" : "metal", power: 0.6, dir: h.dir }); } catch (e) { /* no sparks here */ } }
      sound(clear ? "glass" : "armor_hit", _wp, { volume: clear ? 0.34 : 0.6, pitch: clear ? 1.5 + rnd() * 0.3 : 0.9 + rnd() * 0.2 }); if (clear) sound("thud", _wp, { volume: 0.4, pitch: 1.3 });
    }
    if (H && RS.onHit) RS.onHit(H, h, s, y);
    if (h.noDamage) return thru; if (h.dmg != null) dmg = h.dmg;
    // the arm is driven in, and round, by where it was hit
    if (H) { const f = push * (K.kg > 6 ? 0.75 : 1); H.kick[3] += f * 6.5; H.kick[4] -= f * cl(s / 0.3, -1, 1) * 5; H.kick[5] -= f * cl(y / 0.45, -1, 1) * 5; H.alarm = H.t + 2.2; if (H.ch === CBZ.playerChar && CBZ.shake) CBZ.shake(0.10 + 0.35 * push); }
    wear(S, dmg, h);
    // a heavy one may take it out of his hand, a worn one sooner
    if (H && !H.slung && !S.dead && h.melee && push > 0.40 && !h.quiet && rnd() < 0.07 + 0.10 * (1 - S.hp / 100)) RS.drop(H.ch, { x: (h.dir ? h.dir.x : 0) * 1.6, y: 1.2, z: (h.dir ? h.dir.z : 0) * 1.6 });
    return thru;
  };
  function dice(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  /* AS IT WEARS OUT: scuffed; cracked from where it was hit; a corner off; in pieces. */
  function wear(S, dmg, h) {
    S.hp = Math.max(0, S.hp - dmg); const rnd = S.rnd || (S.rnd = dice(S.seed)), c = !S.K.win, [s, y] = S.last;
    const to = S.hp <= 0 ? 4 : S.hp < 26 ? 3 : S.hp < 50 ? 2 : S.hp < 74 ? 1 : 0;
    while (S.stage < to) {
      S.stage++;
      if (S.stage === 1) RS.mark(S, s, y, c ? 0.40 : 0.16, c ? 3 : 7, rnd() * 3, 1);
      else if (S.stage === 2) { for (let i = 0; i < 3; i++) RS.mark(S, s + (rnd() - 0.5) * 0.1, y + (rnd() - 0.5) * 0.12, c ? 0.44 + rnd() * 0.14 : 0.14, c ? 3 : 5, i * 1.1 + rnd(), 1.15); sound("glass", _wp, { volume: 0.45, pitch: 0.9 }); }
      else if (S.stage === 3) { const i = s >= 0 ? (y >= 0 ? 0 : 3) : y >= 0 ? 1 : 2; let bits = 0; for (const p of S.G.corner[i]) bits |= 1 << p; lose(S, bits, h, 1.6); sound("glass", _wp, { volume: 0.7, pitch: 0.95 }); }
      else shatter(S, h);
    }
  }
  function lose(S, bits, h, v) { S.obj.updateWorldMatrix(true, false); for (let i = 0; i < S.G.C.length; i++) if ((bits >> i & 1) && !(S.gone >> i & 1)) fly(S, i, h && h.dir, v); S.gone |= bits; S.broken = true; RS.reshape(S); if (S.marks) clipMarks(S); }
  // a mark on a piece that is gone goes with it
  function clipMarks(S) { const g = S.marks.geometry, P = g.attributes.position, n = 16, R = S.K.R; for (let q = 0; q < Math.min(S.n, 30); q++) for (let j = 0; j < n; j++) { const v = q * n + j, s = Math.atan2(P.getX(v), P.getZ(v) + R) * R; if (S.gone >> RS.pieceAt(S.G.C, s, P.getY(v)) & 1) { const b = q * n; for (let i = 0; i < n; i++) P.setXYZ(b + i, 0, 0, 0); break; } } P.needsUpdate = true; }
  function shatter(S, h) {
    let bits = 0; const C = S.G.C; for (let i = 0; i < C.length; i++) if (!S.G.keep[i]) bits |= 1 << i; S.obj.updateWorldMatrix(true, false); lose(S, bits, h, 3.2); S.dead = true; if (S.pane) S.pane.visible = false; if (S.marks) S.marks.visible = false;
    const p = S.obj.getWorldPosition(new V3()), d = h && h.dir; sound("glass", p, { volume: 1 }); sound("crash", p, { volume: 0.45, pitch: 1.4 });
    if (CBZ.debris && CBZ.debris.glassSpray && !S.K.win) for (let i = 0; i < 3; i++) { try { CBZ.debris.glassSpray(p.x, p.y + (i - 1) * 0.24, p.z, { style: "laminated", color: 0xdff0f2, dir: d ? { x: d.x, y: 0.1, z: d.z } : { x: 0, y: 0.2, z: 0 }, power: 1.0, spread: 0.34 }); } catch (e) { break; } }
    S.letGo = 1.1;                                                  // (left with the bar and a jagged rest in his fist, he looks at it, and drops it)
    const H = LIVE.find((q) => q.S === S); if (H && RS.onBreak) RS.onBreak(H);
  }
  // worn as far as his own machine says it is
  RS.wearTo = (H, hp) => { const S = H.S; if (S.dead || !(hp < S.hp)) return; worldAt(S, S.last[0], S.last[1], _wp, _wn); wear(S, S.hp - Math.max(0.5, hp), {}); };
  // it is to be broken now, whatever it can still take
  RS.shatter = (x, h) => { const S = RS.rec(x) || (RS.of(x) || {}).S; if (S && !S.dead) { S.hp = 0; S.last[0] = (h && h.s) || 0; S.last[1] = (h && h.y) || 0; worldAt(S, S.last[0], S.last[1], _wp, _wn); wear(S, 0, h || {}); } };

  // ---- THE PIECES: a pool of them, each its own shape, that fly, bounce and lie flat -------
  const SHARDS = [], MOST = 64; let next = 0;
  const rootOf = (o) => { let r = o; while (r.parent) r = r.parent; return r; };
  const floorAt = (x, z, y) => { const f = CBZ.floorAt ? CBZ.floorAt(x, z, y) : null; return Number.isFinite(f) && f <= y + 0.4 ? f : RS.ground != null ? RS.ground : 0; };
  const _sp = new V3(), _sq = new QT();
  function fly(S, i, d, v) {
    let R = SHARDS[next % MOST]; if (!R) { R = SHARDS[next % MOST] = { m: new THREE.Mesh(), v: new V3(), w: new V3(), q: new QT(), on: false }; R.m.castShadow = false; R.m.userData.dynamic = true; } next++;
    const G = RS.pieceGeo(S.G, i), m = R.m, M = S.obj.matrixWorld, rnd = S.rnd || (S.rnd = dice(S.seed)); m.geometry = G.g; m.material = S.M.sheet; m.position.copy(G.o).applyMatrix4(M); S.obj.getWorldQuaternion(m.quaternion); const root = rootOf(S.obj); if (m.parent !== root) root.add(m); m.visible = true; m.matrixAutoUpdate = true;
    _sp.set(G.o.x, G.o.y, 0.1).transformDirection(M); const f = d ? 1 : 0; R.v.set(_sp.x * v * 0.5 + (d ? d.x * v * 0.8 : 0) * f + (rnd() - 0.5) * v * 0.6, 0.4 + _sp.y * v * 0.4 + rnd() * v * 0.5, _sp.z * v * 0.5 + (d ? d.z * v * 0.8 : 0) * f + (rnd() - 0.5) * v * 0.6); R.w.set((rnd() - 0.5) * 14, (rnd() - 0.5) * 9, (rnd() - 0.5) * 14); R.on = true; R.t = 0; R.hits = 0; R.lies = S.K.t / 2 + 0.003;
  }
  const _ax = new V3(), _up = new V3(0, 1, 0), _dq = new QT();
  function stepShards(dt) {
    for (const R of SHARDS) {
      if (!R || !R.m.visible) continue; R.t += dt; if (!R.on) { if (R.t > 90 && CBZ.unseenAge(R, R.m)) R.m.visible = false; continue; } const m = R.m; R.v.y -= 9.8 * dt; m.position.addScaledVector(R.v, dt); const w = R.w.length(); if (w > 0.01) m.quaternion.premultiply(_dq.setFromAxisAngle(_ax.copy(R.w).multiplyScalar(1 / w), w * dt));
      const y = floorAt(m.position.x, m.position.z, m.position.y + 0.3) + R.lies, r = R.hits ? 0 : 0.05; if (m.position.y > y + r) continue;
      if (!R.hits && CBZ.worldSfx && next % 3 === 0) CBZ.worldSfx("glass", m.position.x, m.position.z, { y, volume: 0.14, pitch: 1.7 });
      R.hits++; m.position.y = Math.max(m.position.y, y); if (R.v.y < 0) R.v.y *= -0.22; R.v.x *= 0.5; R.v.z *= 0.5; R.w.multiplyScalar(0.35);
      // down on its flat: whichever face is nearer
      _ax.set(0, 0, 1).applyQuaternion(m.quaternion); if (_ax.y < 0) _ax.negate(); _dq.setFromUnitVectors(_ax, _up); m.quaternion.premultiply(_sq.identity().slerp(_dq, R.hits > 3 ? 1 : 0.5)); if (R.hits > 3 && R.v.lengthSq() < 0.25) { R.on = false; m.position.y = y; }
    }
  }

  // ---- LET GO OF: it falls on its edge, goes over on its face and rocks still ---------------
  RS.drop = function (a, v) {
    const H = RS.of(a); if (!H) return null; if (RS.onDrop) RS.onDrop(H); const o = H.obj, ch = H.ch; o.updateWorldMatrix(true, false); const root = rootOf(ch.group), M = new M4().copy(o.matrixWorld), s = new V3(); off(H); o.removeFromParent(); M.decompose(o.position, o.quaternion, s); o.scale.setScalar(1); root.add(o); RS.lod(H.S, false); return fall(o, v, a);
  };
  function fall(o, v, a) {
    const S = RS.rec(o), yaw = Math.atan2(_g.set(0, 0, 1).applyQuaternion(o.quaternion).x, _g.z), sp = (v && v.speed) || 0, L = { obj: o, S, v: new V3((v && v.x) || Math.sin(yaw) * (0.4 + sp * 0.3), (v && v.y) || 0, (v && v.z) || Math.cos(yaw) * (0.4 + sp * 0.3)), t: 0, on: true, yaw, q0: o.quaternion.clone(), tip: 0, w: 0, hits: 0, from: a };
    L.fl = floorAt(o.position.x, o.position.z, o.position.y); L.lean = leanAt(o.position, yaw, L); LYING.push(L); CBZ.unseenThin(LYING, 14, (q) => q.obj.parent && q.obj, (q) => q.obj.removeFromParent()); return o;
  }
  // out of the hands of somebody who was only drawn (a crowd's far officer): upright at x y z, let go of
  RS.fall = function (obj, root, x, y, z, yaw, v) { obj.removeFromParent(); root.add(obj); obj.position.set(x, y, z); obj.quaternion.setFromAxisAngle(Yax, yaw || 0); obj.scale.setScalar(1); return fall(obj, v, null); };
  // set down against a wall that is right before it
  function leanAt(p, yaw) { const C = CBZ.colliders; if (!C || !C.length) return null; const x = Math.sin(yaw), z = Math.cos(yaw), far = 0.55; for (const c of C) { if (c.y1 != null && c.y1 < p.y + 0.3) continue; for (let d = 0.1; d <= far; d += 0.09) { const px = p.x + x * d, pz = p.z + z * d; if (px > c.minX && px < c.maxX && pz > c.minZ && pz < c.maxZ && (c.y0 == null || c.y0 < p.y)) return { d }; } } return null; }
  /* lying: the middle of the sheet and how it is turned, on its face (the bar up, to be taken hold of), or tipped against a wall */
  const _qy = new QT(), _qx = new QT(), Yax = new V3(0, 1, 0);
  function rest(L, tip) { return _dq.copy(_qy.setFromAxisAngle(Yax, L.yaw)).multiply(_qx.setFromAxisAngle(X, tip)); }
  function stepLying(dt) {
    for (const L of LYING) {
      if (!L.on) continue; const o = L.obj, K = L.S.K; L.t += dt; if (o.parent == null) { L.on = false; continue; }
      const most = L.lean ? 0.24 : Math.PI / 2, hh = K.h / 2;
      if (L.phase !== 1) {                                          // falling, coming upright as it goes
        L.v.y -= 9.8 * dt; o.position.addScaledVector(L.v, dt); o.quaternion.slerp(rest(L, 0.12), 1 - Math.exp(-7 * dt)); const low = o.position.y - hh * Math.abs(_g.set(0, 1, 0).applyQuaternion(o.quaternion).y) - 0.02;
        if (low <= L.fl) { L.phase = 1; const f = _g.set(0, 1, 0).applyQuaternion(o.quaternion); L.tip = cl(Math.atan2(f.x * Math.sin(L.yaw) + f.z * Math.cos(L.yaw), f.y), 0.05, 1.2); L.w = 0.8 + Math.abs(L.v.y) * 0.25; L.bx = o.position.x - Math.sin(L.yaw) * Math.sin(L.tip) * hh; L.bz = o.position.z - Math.cos(L.yaw) * Math.sin(L.tip) * hh; sound("crash", o.position, { volume: 0.35, pitch: 1.5 }); }
      } else {                                                      // over its lower edge on to its face
        L.w += 10.5 * Math.sin(Math.max(0.1, L.tip)) * dt; L.tip += L.w * dt; if (L.tip >= most) { L.tip = most; L.hits++; const loud = cl(L.w / 5, 0.1, 0.8); sound("metal_hit", o.position, { volume: loud * 0.6, pitch: 0.7 }); L.w *= -0.26; if (L.hits > 3 || Math.abs(L.w) < 0.35) { L.on = false; L.t = 0; } }
      }
      if (L.phase === 1) { const c = Math.cos(L.tip), s = Math.sin(L.tip); o.quaternion.slerp(rest(L, L.tip), 1 - Math.exp(-20 * dt)); if (!L.on) o.quaternion.copy(rest(L, L.tip)); o.position.set(L.bx + Math.sin(L.yaw) * s * hh, L.fl + Math.max(0.014, c * hh + 0.012), L.bz + Math.cos(L.yaw) * s * hh); }
      o.updateMatrixWorld(true);
    }
    // cleared away when nobody looks
    for (let i = LYING.length - 1; i >= 0; i--) { const L = LYING[i]; if (!L.obj.parent) { LYING.splice(i, 1); continue; } if (L.on) continue; L.t += dt; const U = CBZ.leave && CBZ.leave.unseen; if (L.t > (L.S.dead ? 30 : 240) && (!U || U(L.obj.position))) { L.obj.removeFromParent(); LYING.splice(i, 1); } }
  }
  /* standing or lying where somebody put it */
  RS.put = function (obj, root, x, y, z, yaw, tip) { obj.removeFromParent(); root.add(obj); obj.scale.setScalar(1); const L = { obj, S: RS.rec(obj), v: new V3(), t: 0, on: false, yaw: yaw || 0, tip: tip == null ? Math.PI / 2 : tip, fl: y, phase: 1 }; const hh = L.S.K.h / 2, c = Math.cos(L.tip), s = Math.sin(L.tip); obj.quaternion.copy(rest(L, L.tip)); obj.position.set(x + Math.sin(L.yaw) * s * hh, y + Math.max(0.014, c * hh + 0.012), z + Math.cos(L.yaw) * s * hh); LYING.push(L); obj.updateMatrixWorld(true); return obj; };
  /* A RACK OF THEM: drawn all at once until somebody takes one. list: where the middle of each stands in root's frame (M4). */
  const RACKS = [];
  RS.rack = function (root, kind, word, list) {
    const G = RS.lib(kind), M = RS.matOf(kind, word), n = list.length, sheet = new THREE.InstancedMesh(RS.shaped(G, 0, false).sheet, M.sheet, n), parts = new THREE.InstancedMesh(G.low, M.solid, n), all = [parts, sheet];
    if (G.pane) { const p = new THREE.InstancedMesh(G.pane, M.pane, n); p.renderOrder = 2; all.push(p); }
    const lay = (i, m) => { for (const q of all) { q.setMatrixAt(i, m); q.instanceMatrix.needsUpdate = true; } };
    const R = { root, kind, word, list, out: 0, n, reset() { this.out = 0; for (let i = 0; i < n; i++) lay(i, list[i]); }, left() { let c = 0; for (let i = 0; i < n; i++) if (!(this.out >> i & 1)) c++; return c; },
      take(i) { if (i == null) { for (i = n - 1; i >= 0 && this.out >> i & 1; i--); } if (i < 0 || this.out >> i & 1) return null; this.out |= 1 << i; lay(i, _m.makeScale(0, 0, 0));
        const o = RS.model(kind, { word, seed: 11 + i * 7 }); root.add(o); list[i].decompose(o.position, o.quaternion, o.scale); o.updateMatrixWorld(true); return o; } };
    parts.castShadow = true; sheet.renderOrder = 2; for (const m of all) { m.userData.dynamic = true; root.add(m); } R.reset(); for (const m of all) m.computeBoundingSphere(); RACKS.push(R); return R;
  };
  // the nearest one there is to take up: { obj, at } lying or leaning, or { rack, i, at } in a rack
  const _near = { obj: null, rack: null, i: 0, at: new V3(), kind: "clear", S: null }, _na = new V3();
  RS.nearest = function (x, y, z, r) {
    const L = RS.nearestLying(x, y, z, r); let bd = r, got = false; if (L) { bd = Math.hypot(L.obj.position.x - x, L.obj.position.z - z); _near.obj = L.obj; _near.S = L.S; _near.kind = L.S.kind; _near.rack = null; _near.at.copy(L.obj.position); got = true; }
    for (let q = RACKS.length - 1; q >= 0; q--) { const R = RACKS[q]; let up = R.root; while (up.parent) up = up.parent; if (!up.isScene) { if (!R.root.parent) RACKS.splice(q, 1); continue; } for (let i = 0; i < R.n; i++) { if (R.out >> i & 1) continue; _na.setFromMatrixPosition(R.list[i]).applyMatrix4(R.root.matrixWorld); const d = Math.hypot(_na.x - x, _na.z - z); if (d >= bd || Math.abs(_na.y - y) > 1.8) continue; bd = d; got = true; _near.obj = null; _near.S = null; _near.rack = R; _near.i = i; _near.kind = R.kind; _near.at.copy(_na); } }
    return got ? _near : null;
  };
  RS.racks = RACKS;
  RS.nearestLying = function (x, y, z, r) { let b = null, bd = r * r; for (const L of LYING) { if (L.on || L.S.dead) continue; const p = L.obj.position, d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd && Math.abs(p.y - y) < 1.4) { bd = d; b = L; } } return b; };
  RS.tick = function (dt) { if (SHARDS.length) stepShards(dt); if (LYING.length) stepLying(dt); for (let i = LIVE.length - 1; i >= 0; i--) { const H = LIVE[i], a = H.own; if (!H.obj.parent) RS.clear(H.ch); else if (H.ch.group && !H.ch.group.parent) { LIVE.splice(i, 1); H.out = true; } else if (H.lay > 0.5) RS.drop(H.ch, { x: 0, y: 0, z: 0, speed: 0 }); else if (a && a.pos && (a.dead || a.ko > 0) && !H.slung) RS.drop(H.ch); } };
  if (CBZ.onUpdate) CBZ.onUpdate(91.45, RS.tick);

  // a blast: he is thrown with it, and it takes the worst of it
  RS.shock = function (a, dx, dz, k) { const H = RS.held(a); if (!H) return 1; const g = H.ch.group, yaw = g.rotation.y, l = Math.hypot(dx, dz) || 1, f = -(dx * Math.sin(yaw) + dz * Math.cos(yaw)) / l; if (f < 0.35 || H.up < 0.4) return 1; H.kick[3] += 6 * k; const S = H.S; worldAt(S, 0, 0, _wp, _wn); S.last[0] = S.last[1] = 0; wear(S, 70 * k * (S.K.win ? 0.6 : 1), { dir: { x: dx / l, z: dz / l } }); return 0.45; };

  /* A SHOT AT A MAN THAT IS DECIDED BY CHANCE (nobody's bullet is followed): where on him it was going, and whether the
     shield is in the way of it from there. from: the muzzle {x,y,z}; u, v: 0..1. -> what of it reaches him: 0..1 */
  const _cf = new V3(), _ct = new V3(), _cd = new V3();
  RS.cover = function (a, from, round, u, v, o) {
    const H = RS.of(a); if (!H || H.S.dead || !H.ch.group) return 1; const ch = H.ch, g = ch.group, k = 1 - 0.36 * (ch._cb || 0), dx = g.position.x - from.x, dz = g.position.z - from.z, l = Math.hypot(dx, dz) || 1;
    // most of them at his trunk, some at his head, a few at his legs
    const hgt = (v < 0.80 ? 0.90 + 0.60 * (v / 0.80) : v < 0.90 ? 1.52 + 1.4 * (v - 0.80) : 0.25 + 5.4 * (v - 0.90)) * k, side = (u - 0.5) * 0.34;
    _cf.set(from.x, from.y != null ? from.y : g.position.y + 1.4, from.z); _ct.set(g.position.x - dz / l * side, g.position.y + hgt, g.position.z + dx / l * side); _cd.subVectors(_ct, _cf); const far = _cd.length(); _cd.multiplyScalar(1 / (far || 1));
    g.updateWorldMatrix(true, false); H.obj.updateWorldMatrix(true, false); const start = Math.max(0, far - 2.2); _cf.addScaledVector(_cd, start); const h = cross(H.S, _cf, _cd, far - start, 0, _hit); if (!h) return 1;
    const th = RS.hit(H, { s: h.s, y: h.y, round, pellets: o && o.pellets, dir: _cd }); if (o) { o.shield = true; o.point = h.point; } return th;
  };
})();
