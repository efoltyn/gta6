/* ============================================================
   entities/bladefight.js — CBZ.bladeFight, THE KNIFE AND THE PISTOL IN THE HAND, AT ARM'S LENGTH.

   A stab used to be a fist's jab with an empty hand; a man with a dry pistol punched. Off the
   combatives films: a man with a knife does not fence. His empty hand gets hold of the other
   man (his collar, his arm) and the knife goes in low, again and again; at a step's distance he
   cuts at the hands and the face; over a man on the ground it comes down in both hands. A dry
   pistol is a hammer: up by the ear, across the temple, and the arm carried through.

     CBZ.bladeFight.engage(m, foe, tool)        tool "knife" | "whip": the guard
     CBZ.bladeFight.swing(m, kind, foe, inS)    "knife" | "slash" | "whip" (each comes down at a
                                                man on his back), arriving inS seconds from now
     CBZ.bladeFight.landed(m)                   it went in: the blade is wet, the grip closes
     CBZ.bladeFight.parry(m, side) / leave(m) / update(dt)
   The same contract as entities/riflefight.js (the hips and legs are the shared fight layer's:
   KINDS; this runs after everybody who poses an arm). A long gun hangs at his hip meanwhile.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ss = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  /* KEY POSES. h: the weapon hand, off the middle of the shoulders in arm's lengths (x his left, y up,
     z ahead). d: where the blade (the muzzle) points. o: the empty hand. at: the hand goes to the foe by
     this share, to his "gut", his "head" or his "back" */
  const POSE = {
    guard:  { h: [-0.30, -0.50, 0.44], d: [0.18, 0.42, 1.0], o: [0.20, -0.16, 0.50] },
    stab0:  { h: [-0.42, -0.66, 0.02], d: [0.10, 0.12, 1.0], o: [0.12, -0.14, 0.72] },
    stab1:  { h: [-0.04, -0.42, 0.90], d: [0.10, 0.30, 1.0], o: [0.18, -0.14, 0.78], at: "gut", k: 0.8 },
    cut0:   { h: [-0.62, 0.10, 0.30], d: [-0.55, 0.80, 0.30], o: [0.16, -0.22, 0.46] },
    cut1:   { h: [-0.02, 0.00, 0.90], d: [0.55, 0.25, 0.80], o: [0.26, -0.34, 0.34], at: "head", k: 0.55 },
    cut2:   { h: [0.44, -0.34, 0.52], d: [0.95, -0.10, 0.25], o: [0.36, -0.40, 0.28] },
    pick0:  { h: [-0.16, 0.36, 0.40], d: [0.05, -0.60, 0.70], o: [0.06, -0.52, 0.72] },
    pick1:  { h: [-0.04, -0.62, 0.72], d: [0.02, -1.0, 0.25], o: [0.14, -0.66, 0.66], at: "gut", k: 0.7 },
    whip0:  { h: [-0.44, 0.40, 0.10], d: [0.05, 0.95, 0.35], o: [0.18, -0.10, 0.70] },
    whip1:  { h: [-0.06, 0.12, 0.80], d: [0.80, 0.40, 0.50], o: [0.22, -0.18, 0.62], at: "head", k: 0.75 },
    whip2:  { h: [0.34, -0.30, 0.58], d: [0.95, -0.25, 0.25], o: [0.30, -0.40, 0.30] },
    ward:   { h: [-0.28, -0.42, 0.34], d: [0.10, 0.60, 0.80], o: [0.02, 0.04, 0.66] },
    floor:  { h: [-0.20, -0.20, 0.55], d: [0.10, 0.70, 0.60], o: [0.18, -0.06, 0.62] },
  };
  // back, through, on; the hips' kind; does the empty hand take hold of him
  const KIND = { knife: ["stab0", "stab1", null, "stab", 1], slash: ["cut0", "cut1", "cut2", "slash", 0], pick: ["pick0", "pick1", null, "rifleDown", 1], whip: ["whip0", "whip1", "whip2", "overhand", 1] };
  const live = [];

  /* THE KNIFE: seventeen centimetres of clip point, a guard, a ribbed grip with a pommel. The origin is
     the middle of the grip, the blade runs up +y, its edge to +z. Clean and used share the shape. */
  let geoB = null, geoH = null, steel = null, wet = null, grip = null;
  function knife() {
    if (!geoB) {
      const v = [], tri = (a, b, c) => v.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      // stations up the blade: y, back (z), belly (z), half thickness at the back
      const S = [[0.066, -0.013, 0.015, 0.0021], [0.150, -0.014, 0.016, 0.0021], [0.190, -0.012, 0.0145, 0.0018], [0.216, -0.004, 0.0095, 0.0012], [0.236, 0.003, 0.0034, 0.0002]];
      for (let i = 0; i < S.length - 1; i++) { const p = S[i], q = S[i + 1], mp = p[1] + (p[2] - p[1]) * 0.42, mq = q[1] + (q[2] - q[1]) * 0.42;
        for (const s of [1, -1]) { const A = [s * p[3], p[0], p[1]], B = [s * p[3], p[0], mp], C = [0, p[0], p[2]], a = [s * q[3], q[0], q[1]], b = [s * q[3], q[0], mq], c = [0, q[0], q[2]], f = s > 0 ? tri : (x, y, z) => tri(x, z, y); f(A, a, B); f(B, a, b); f(B, b, C); f(C, b, c); }
        tri([p[3], p[0], p[1]], [-p[3], p[0], p[1]], [q[3], q[0], q[1]]); tri([-p[3], p[0], p[1]], [-q[3], q[0], q[1]], [q[3], q[0], q[1]]); }
      geoB = new THREE.BufferGeometry(); geoB.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); geoB.computeVertexNormals();
      const P = [[0, -0.062], [0.0125, -0.060], [0.0135, -0.052], [0.0105, -0.046]]; for (let i = 0; i < 6; i++) P.push([0.0128, -0.038 + i * 0.015], [0.0108, -0.031 + i * 0.015]); P.push([0.011, 0.054], [0.021, 0.056], [0.021, 0.064], [0, 0.066]);
      geoH = new THREE.LatheGeometry(P.map((p) => new THREE.Vector2(p[0], p[1])), 9); geoH.scale(0.82, 1, 1.12);
      steel = new THREE.MeshStandardMaterial({ color: 0x8b9197, roughness: 0.3, metalness: 0.75, side: THREE.DoubleSide, name: "knife" });
      wet = new THREE.MeshStandardMaterial({ color: 0x5a0d0c, roughness: 0.16, metalness: 0.35, side: THREE.DoubleSide, name: "knife wet" });
      grip = new THREE.MeshLambertMaterial({ color: 0x1d1c1a, name: "knife grip" });
      geoB._shared = geoH._shared = steel._shared = wet._shared = grip._shared = true;
    }
    const g = new THREE.Group(), b = new THREE.Mesh(geoB, steel), h = new THREE.Mesh(geoH, grip);
    g.name = "fighting knife"; b.castShadow = true; g.add(b, h); g.userData.blade = b;
    return g;
  }
  CBZ.fightingKnife = knife;

  /* THE GUN IS SLUNG; a pistol goes in its holster */
  function sling(m, R) {
    const p = m._weaponProp, ch = m.char; if (!p || R.slung || !p.parent) return;
    R.slung = { p: p, parent: p.parent, pos: p.position.clone(), q: p.quaternion.clone(), s: p.scale.clone() };
    const la = ch.parts.la, y = la.position.y, long = R.long;
    p.parent.updateWorldMatrix(true, false); ch.body.updateWorldMatrix(true, false);
    const k = _s.setFromMatrixScale(p.parent.matrixWorld).x / (_s2.setFromMatrixScale(ch.body.matrixWorld).x || 1);
    ch.body.add(p); p.scale.multiplyScalar(k);
    // (let go on its sling it falls to his left hip, muzzle down along the leg)
    if (long) { _z.set(-0.10, 0.97, 0.20).normalize(); _x.set(-1, 0, 0.1).addScaledVector(_z, -_z.x * -1).normalize(); _n.crossVectors(_z, _x).normalize(); _x.crossVectors(_n, _z); _m.makeBasis(_x, _n, _z); p.quaternion.setFromRotationMatrix(_m); p.position.set(la.position.x + 0.07, y - 0.40, 0.03); }
    else p.visible = false;
  }
  function unsling(m, R) { const S = R.slung; if (!S) return; R.slung = null; if (m._weaponProp === S.p && S.p.parent) { S.parent.add(S.p); S.p.position.copy(S.pos); S.p.quaternion.copy(S.q); S.p.scale.copy(S.s); S.p.visible = true; } }

  function engage(m, foe, tool) {
    const ch = m && m.char, A = CBZ.charArmTo;
    if (!ch || !ch.parts || !ch.parts.ra || !A || !A.plant || !A.wrist) return false;
    let R = ch.bf;
    if (!R) R = ch.bf = { on: false, m, foe: null, tool: null, kind: null, t: 0, hit: 0.3, par: 0, held: 0, wet: 0, ph: Math.random() * 6.28, h: new THREE.Vector3(), d: new THREE.Vector3(), o: new THREE.Vector3(), has: false, knife: null, slung: null };
    R.m = m; R.foe = foe || R.foe;
    if (R.on && tool && tool !== R.tool) leave(m);
    if (!R.on) {
      if (CBZ.rifleFight && ch.rf && ch.rf.on) CBZ.rifleFight.leave(m);
      R.tool = tool || "knife"; R.on = true; R.has = false; R.kind = null; R.par = 0; R.held = 0;
      R.long = !!(m._weaponProp && m._weaponProp.userData.grips && m._weaponProp.userData.grips.support !== null && !/pistol|glock|deagle|revolver|sidearm/i.test(m.wid || m.weapon || ""));
      if (R.tool === "whip" && (!m._weaponProp || !CBZ.gunHold || !CBZ.gunHold.free)) R.tool = "knife";
      if (R.tool === "knife") { sling(m, R); if (!R.knife) R.knife = knife(); ch.body.add(R.knife); R.knife.userData.blade.material = R.wet ? wet : steel; }
      live.push(R);
    }
    ch.fightStance = true; ch.fightLow = 0.55;
    return true;
  }
  function leave(m) {
    const ch = m && m.char, R = ch && ch.bf;
    if (!R || !R.on) return;
    R.on = false; ch.fightStance = false; ch.fightLow = 0;
    if (R.knife && R.knife.parent) R.knife.parent.remove(R.knife);
    if (!m.dead) unsling(m, R); else if (R.slung) { R.slung = null; }
    try { CBZ.charArmTo.contactRelease(ch, "both", "relaxed"); } catch (e) {}
    const i = live.indexOf(R); if (i >= 0) live.splice(i, 1);
  }
  const lies = (o) => { const f = o && o.char && o.char.fall; return !!(o && (o.downed || (f && f.on && f.phase !== "getup"))); };
  function swing(m, kind, foe, inS) {
    if (!engage(m, foe, kind === "whip" ? "whip" : "knife")) return false;
    const ch = m.char, R = ch.bf;
    R.kind = lies(foe) && R.tool === "knife" ? "pick" : R.tool === "whip" ? "whip" : kind === "slash" ? "slash" : "knife";
    R.t = 0; R.hit = Math.max(0.14, inS || 0.26); R.par = 0;
    const imp = (CBZ.meleePoses && CBZ.meleePoses.impactP) || 0.45;
    ch.punchKind = KIND[R.kind][3]; ch.punchArm = "rear"; ch.punchDur = ch.punchT = R.hit / imp; ch.punchLandP = -1;
    return true;
  }
  function landed(m) { const R = m && m.char && m.char.bf; if (!R || !R.on) return; R.held = R.kind === "slash" ? 0 : 0.9; if (R.tool === "knife") { R.wet = 1; if (R.knife) R.knife.userData.blade.material = wet; } }
  function parry(m) { const R = m && m.char && m.char.bf; if (!R || !R.on || R.kind) return false; R.par = 0.001; return true; }

  const _h = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3(), _w = new THREE.Vector3(), _v = new THREE.Vector3(), _f = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _t = new THREE.Vector3(), _mid = new THREE.Vector3(),
    _s = new THREE.Vector3(), _s2 = new THREE.Vector3(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _yq = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _UP = new THREE.Vector3(0, 1, 0), _h2 = new THREE.Vector3(), _x = new THREE.Vector3(), _z = new THREE.Vector3();
  // where on him it is meant to go, world
  function spot(foe, where, out) {
    const c = foe && foe.char; if (!c || !c.body) return null;
    const L = c.parts, sy = (L.la && L.la.position.y) || 0.8; c.body.updateWorldMatrix(true, false);
    if (where === "head" && L.head) { L.head.updateWorldMatrix(true, false); return out.set(0, 0.1, 0).applyMatrix4(L.head.matrixWorld); }
    return c.body.localToWorld(out.set(0.05, sy * (where === "head" ? 1.2 : 0.55), 0.12));
  }
  function pose(R, dt) {
    const m = R.m, ch = m.char;
    if (m.dead || m.ragdoll || m.downed || (R.tool === "whip" && (!m._weaponProp || !m._weaponProp.parent))) { leave(m); return; }
    const ra = ch.parts.ra, la = ch.parts.la, A = CBZ.charArmTo, lying = lies(m);
    R.ph += dt; R.held = Math.max(0, R.held - dt);
    ch.body.updateWorldMatrix(true, false);
    _mid.addVectors(ra.position, la.position).multiplyScalar(0.5); _mid.z = 0;
    const arm = -ra.userData.low.position.y * 2;
    _yq.setFromAxisAngle(_UP, m.group.rotation.y);
    const G = POSE[lying ? "floor" : "guard"];
    _h.fromArray(G.h); _d.fromArray(G.d); _o.fromArray(G.o);
    if (!lying) { _h.x += 0.05 * Math.sin(R.ph * 2.3); _h.y += 0.035 * Math.sin(R.ph * 3.1 + 1); _o.x += 0.03 * Math.sin(R.ph * 1.9 + 2); _o.y += 0.03 * Math.sin(R.ph * 2.6); }
    let rate = 14, grab = 0;
    const foe = R.foe, near = foe && foe.pos && m.pos ? Math.hypot(foe.pos.x - m.pos.x, foe.pos.z - m.pos.z) : 9;
    const mix = (name, k) => {
      if (k <= 0.001) return; const P = POSE[name];
      _h2.fromArray(P.h);
      if (P.at && near < 1.9 && spot(foe, P.at, _w)) { ch.body.worldToLocal(_w).sub(_mid).multiplyScalar(1 / arm); const l = _w.length(); if (_w.z > 0.1) { if (l > 1.02) _w.multiplyScalar(1.02 / l); _h2.lerp(_w, P.k); } }
      _h.lerp(_h2, k); _d.lerp(_v.fromArray(P.d), k); _o.lerp(_v.fromArray(P.o), k);
    };
    if (R.kind && !lying) {
      R.t += dt; const K = KIND[R.kind], h = R.hit, t = R.t, end = K[2] ? 2.1 : 1.9;
      const back = ss(0, h * 0.55, t), out = Math.pow(clamp01((t - h * 0.52) / (h * 0.48)), 1.5), on = K[2] ? ss(h, h * 1.5, t) : 0, home = ss(h * (K[2] ? 1.5 : 1.25), h * end, t);
      mix(K[0], back * (1 - home)); mix(K[1], out * (1 - home)); if (K[2]) mix(K[2], on * (1 - home));
      if (K[4] && near < 1.35) grab = ss(h * 0.2, h * 0.75, t) * (1 - home);
      rate = 46; if (t >= h * end) R.kind = null;
    } else if (lying) R.kind = null;
    if (R.par > 0 && !lying) { R.par += dt; mix("ward", ss(0, 0.12, R.par) * (1 - ss(0.25, 0.5, R.par))); rate = 34; if (R.par > 0.5) R.par = 0; }
    if (!lying && near < 1.3 && !lies(foe)) grab = Math.max(grab, ss(0, 0.25, R.held));           // he does not let go of him between two
    if (!R.has) { R.has = true; R.h.copy(_h); R.d.copy(_d); R.o.copy(_o); }
    const a = 1 - Math.exp(-rate * dt); R.h.lerp(_h, a); R.d.lerp(_d, a).normalize(); R.o.lerp(_o, 1 - Math.exp(-16 * dt)); R.g = (R.g || 0) + (grab - (R.g || 0)) * (1 - Math.exp(-18 * dt));
    // the weapon hand
    ch.body.localToWorld(_w.copy(_mid).addScaledVector(R.h, arm)); const W = _t.copy(_w);
    _d.copy(R.d).normalize().applyQuaternion(_yq);
    if (R.tool === "whip") {
      _m.lookAt(_v.set(0, 0, 0), _d, Math.abs(_d.y) > 0.9 ? _n.set(0, 0, -1).applyQuaternion(_yq) : _UP); _q.setFromRotationMatrix(_m);
      CBZ.gunHold.free(ch, m._weaponProp, W, _q);
    } else {
      // the way the forearm comes: from an elbow hanging under and behind the shoulder
      ch.body.localToWorld(_f.set(ra.position.x * 1.25, ra.position.y - arm * 0.42, ra.position.z - arm * 0.08)); _f.subVectors(W, _f).normalize();
      _b.copy(_d).addScaledVector(_f, -_d.dot(_f)); if (_b.lengthSq() < 0.09) _b.addScaledVector(_v.copy(_UP).addScaledVector(_f, -_f.y), 0.4 * (_d.y < -0.3 ? -1 : 1)); _b.normalize();
      _n.crossVectors(_f, _b);
      A.rest && A.rest(ch, "r", 0.03);
      A.plant(ch, W, "r", _n, _f, 1, "grip");
      // the blade out of the fist: across it, leaning along the arm as far as a wrist goes
      const c = Math.max(-1, Math.min(1, _d.dot(_b))), lean = Math.min(1.0, Math.acos(c)) * (_d.dot(_f) < 0 ? -1 : 1);
      _v.copy(_b).multiplyScalar(Math.cos(lean)).addScaledVector(_f, Math.sin(lean)).normalize();
      _x.crossVectors(_v, _f); if (_x.lengthSq() < 1e-5) _x.copy(_n); _x.normalize(); _z.crossVectors(_x, _v);
      _m.makeBasis(_x, _v, _z); _q.setFromRotationMatrix(_m);
      const K = R.knife; ch.body.updateWorldMatrix(true, false); ch.body.matrixWorld.decompose(_s2, _q2, _s);
      const cap = ra.userData.cap; if (cap && CBZ.fpHands && A.contactOf) { const pc = A.contactOf("grip"); cap.updateWorldMatrix(true, false); _w.set(pc[0], pc[1], pc[2]); cap.localToWorld(_w); }
      K.position.copy(_w); ch.body.worldToLocal(K.position); K.quaternion.copy(_q2.invert()).multiply(_q); K.scale.setScalar(1.12 / _s.x);
    }
    // the empty one: up in front of his throat, or full of the other man's collar
    ch.body.localToWorld(_w.copy(_mid).addScaledVector(R.o, arm));
    if (R.g > 0.02 && foe && foe.char && foe.char.parts) {
      const S = foe.char.parts.ra; S.updateWorldMatrix(true, false); _v.set(0, -0.03, 0.06).applyMatrix4(S.matrixWorld);
      if (lies(foe)) spot(foe, "gut", _v);
      _w.lerp(_v, R.g);
    }
    _f.set(la.position.x * (1.2 + 0.5 * R.g), la.position.y - arm * (0.34 + 0.32 * R.g), la.position.z - arm * 0.05); ch.body.localToWorld(_f); _f.subVectors(_w, _f).normalize();
    _n.set(0.35, 0.55, -0.75).applyQuaternion(_yq).lerp(_v.set(0.2, 1, 0).applyQuaternion(_yq), R.g);
    A.rest && A.rest(ch, "l", 0.03);
    A.plant(ch, _w, "l", _n, _f, 1, "grip");
  }
  function update(dt) { for (let i = live.length - 1; i >= 0; i--) { const R = live[i]; try { pose(R, dt); } catch (e) { CBZ.bladeFight.err = String(e && e.stack || e); leave(R.m); } } }
  CBZ.bladeFight = { engage, leave, swing, parry, landed, update, POSE, live, err: null };
})();
