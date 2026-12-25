/* ============================================================
   entities/riflefight.js — CBZ.rifleFight, A RIFLE AS A WEAPON IN THE HANDS.

   Two men with empty rifles used to stand half a metre apart AIMING at each
   other's faces while the simulation settled who had been stabbed: the blow was a
   fist's animation, and the aim laid the rifle back in the shoulder over it on
   the same frame. This is the fight itself, off the bayonet films (guard low and
   forward, the point at his throat; a long point driven off the back leg; the
   butt brought up and round into his jaw; the high port to knock his away).

     CBZ.rifleFight.engage(m, foe)      he is in it: guard up, the point on foe
     CBZ.rifleFight.swing(m, kind, foe, t)  "thrust" | "butt" (down at a man on
                                        the ground), arriving t seconds from now
     CBZ.rifleFight.parry(m, side)      he knocks it aside
     CBZ.rifleFight.leave(m)
   m: { char, group, _weaponProp }. The legs, hips and trunk are the shared fight
   layer's (meleeposes.js: ch.fightStance, ch.fightLow, KINDS.rifle*); this pass
   runs last and puts the gun where a key pose says, both hands solved onto it
   (CBZ.gunHold.free). A man on his back holds it across him with both arms.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ss = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* KEY POSES. g: where the pistol grip is, off the middle of the shoulders, in
     arm's lengths, in the trunk's frame (x his left, y up, z ahead of him). d: which
     way the muzzle points (x left, y up, z ahead of him, level whatever the trunk
     does; lying, in the trunk's frame). aim: the point goes at the foe, by this share. */
  const POSE = {
    guard:   { g: [-0.34, -0.62, 0.30], d: [0.30, 0.34, 1.0], aim: 0.35 },
    thrust0: { g: [-0.42, -0.56, 0.02], d: [0.26, 0.20, 1.0], aim: 0.55 },
    thrust1: { g: [-0.12, -0.30, 0.86], d: [0.10, 0.10, 1.0], aim: 1 },
    butt0:   { g: [-0.44, -0.66, 0.06], d: [0.62, 0.55, 0.62], aim: 0 },
    butt1:   { g: [-0.06, -0.06, 0.58], d: [0.50, 0.62, -0.62], aim: 0 },
    down0:   { g: [-0.22, 0.06, 0.34], d: [0.10, -0.62, 0.78], aim: 0.6 },
    down1:   { g: [-0.16, -0.52, 0.66], d: [0.04, -0.85, 0.5], aim: 1 },
    club0:   { g: [-0.20, 0.12, 0.36], d: [0.12, 1.0, 0.10], aim: 0 },
    club1:   { g: [-0.10, -0.70, 0.66], d: [0.10, 0.92, -0.38], aim: 0 },
    parryL:  { g: [0.02, -0.40, 0.52], d: [0.72, 0.62, 0.55], aim: 0 },
    parryR:  { g: [-0.42, -0.36, 0.50], d: [-0.42, 0.72, 0.60], aim: 0 },
    floor:   { g: [-0.34, -0.42, 0.48], d: [1.0, 0.42, 0.10], aim: 0 },
  };
  const KIND = { thrust: ["thrust0", "thrust1", "rifleThrust"], butt: ["butt0", "butt1", "rifleButt"], down: ["down0", "down1", "rifleDown"], club: ["club0", "club1", "rifleDown"] };
  const live = [];

  /* THE BAYONET. A fighting knife's blade under the muzzle: 17 cm, one piece of
     geometry for every rifle there is. */
  let bladeGeo = null, bladeMat = null;
  function fixBayonet(prop) {
    if (!prop || prop.userData._bay) return;
    const A = prop.userData.anchors, mz = A && A.muzzle;
    if (!mz || !mz.pos) return;
    if (!bladeGeo) {
      const L = 0.175, w = 0.0125, t = 0.0024, v = [], idx = [];
      // the section: a flat diamond, clipped to a point over the last third
      const ring = (z, k, drop) => v.push(0, w * k - drop, z, t * k, -drop, z, 0, -w * k - drop, z, -t * k, -drop, z);
      ring(0.035, 0.8, 0); ring(0, 1, 0); ring(-L * 0.62, 1, 0); ring(-L * 0.86, 0.6, 0.002); ring(-L, 0.02, 0.004);
      for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) { const a = r * 4 + i, b = r * 4 + (i + 1) % 4; idx.push(a, b, a + 4, b, b + 4, a + 4); }
      // the handle along the barrel
      const o = v.length / 3, hw = 0.011, hz0 = 0.13, hz1 = 0.03;
      for (const z of [hz0, hz1]) v.push(-hw, hw, z, hw, hw, z, hw, -hw, z, -hw, -hw, z);
      for (let i = 0; i < 4; i++) { const a = o + i, b = o + (i + 1) % 4; idx.push(a, a + 4, b, b, a + 4, b + 4); }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3, o + 4, o + 6, o + 5, o + 4, o + 7, o + 6);
      bladeGeo = new THREE.BufferGeometry();
      bladeGeo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); bladeGeo.setIndex(idx);
      const flat = bladeGeo.toNonIndexed(); flat.computeVertexNormals(); bladeGeo.dispose(); bladeGeo = flat;
      bladeMat = new THREE.MeshStandardMaterial({ color: 0x70757a, roughness: 0.34, metalness: 0.75, side: THREE.DoubleSide });
      bladeGeo._shared = bladeMat._shared = true;
    }
    const b = new THREE.Mesh(bladeGeo, bladeMat), k = 1 / (prop.scale.x || 1);
    b.name = "bayonet"; b.castShadow = true;
    b.scale.setScalar(k); b.position.copy(mz.pos); b.position.y -= 0.026 * k;
    prop.add(b); prop.userData._bay = b;
  }

  function engage(m, foe) {
    const ch = m && m.char;
    if (!ch || !ch.parts || !m._weaponProp || !CBZ.gunHold || !CBZ.gunHold.free) return false;
    let R = ch.rf;
    if (!R) R = ch.rf = { on: false, k: 0, m, foe: null, kind: null, t: 0, hit: 0.3, side: 1, par: 0, g: new THREE.Vector3(), q: new THREE.Quaternion(), has: false, ph: Math.random() * 6.28 };
    R.m = m; R.foe = foe || R.foe;
    if (!R.on) {
      R.on = true; R.has = false; R.kind = null; R.par = 0;
      if (live.indexOf(R) < 0) live.push(R);
      fixBayonet(m._weaponProp);
    }
    ch.fightStance = true; ch.fightLow = 0.62;
    return true;
  }
  function leave(m) {
    const ch = m && m.char, R = ch && ch.rf;
    if (!R || !R.on) return;
    R.on = false; ch.fightStance = false; ch.fightLow = 0;
    const i = live.indexOf(R); if (i >= 0) live.splice(i, 1);
  }
  function swing(m, kind, foe, inS) {
    if (!engage(m, foe)) return false;
    const ch = m.char, R = ch.rf, fc = foe && foe.char && foe.char.fall;
    const flat = foe && (foe.downed || (fc && fc.on && fc.phase !== "getup"));
    R.kind = flat ? (kind === "butt" ? "club" : "down") : kind;
    R.t = 0; R.hit = Math.max(0.16, inS || 0.3); R.par = 0;
    const MK = CBZ.meleePoses && CBZ.meleePoses.KINDS, key = KIND[R.kind][2];
    // the hips' own blow peaks on the frame the rifle arrives
    const imp = (CBZ.meleePoses && CBZ.meleePoses.impactP) || 0.45;
    R.dur = MK && MK[key] ? R.hit / imp : 0.66;
    ch.punchKind = key; ch.punchArm = "rear"; ch.punchDur = ch.punchT = R.dur; ch.punchLandP = -1;
    return true;
  }
  function parry(m, side) {
    const R = m && m.char && m.char.rf;
    if (!R || !R.on || R.kind) return false;
    R.par = 0.001; R.side = side < 0 ? -1 : 1;
    return true;
  }

  const _g = new THREE.Vector3(), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _gq = new THREE.Quaternion(),
    _m = new THREE.Matrix4(), _o = new THREE.Vector3(), _up = new THREE.Vector3(), _w = new THREE.Vector3(), _bq = new THREE.Quaternion(), _s = new THREE.Vector3();
  // a pose as (grip in the trunk's frame, the gun's turn in the frame `fq` gives), blended in
  function key(ch, name, lying, yawQ, bodyQ, outG, outQ, tgt, lim, gw) {
    const P = POSE[name];
    outG.set(P.g[0], P.g[1], P.g[2]);
    _d.set(P.d[0], P.d[1], P.d[2]).normalize().applyQuaternion(lying ? bodyQ : yawQ);
    if (P.aim && tgt) {
      ch.body.localToWorld(_w.copy(gw).addScaledVector(outG, lim));
      _a.subVectors(tgt, _w); if (_a.lengthSq() > 0.02) { _a.normalize(); _d.lerp(_a, P.aim).normalize(); }
    }
    // the sights up, or off to the side when the barrel itself is upright
    _up.set(0, 1, 0);
    if (Math.abs(_d.y) > 0.75) { _w.set(0, 0, -1).applyQuaternion(yawQ); if (_d.y < 0) _w.negate(); _up.lerp(_w, ss(0.75, 0.97, Math.abs(_d.y))); }
    if (lying) { _up.set(0, 0, 1).applyQuaternion(bodyQ); }
    _m.lookAt(_o.set(0, 0, 0), _d, _up);
    outQ.setFromRotationMatrix(_m);
  }
  const _kg = new THREE.Vector3(), _kq = new THREE.Quaternion(), _tg = new THREE.Vector3(), _mid = new THREE.Vector3();
  function mix(ch, name, k, lying, yawQ, bodyQ, tgt, lim) {
    if (k <= 0.001) return;
    key(ch, name, lying, yawQ, bodyQ, _kg, _kq, tgt, lim, _mid);
    _g.lerp(_kg, k); _q.slerp(_kq, k);
  }
  function pose(R, dt) {
    const m = R.m, ch = m.char, prop = m._weaponProp;
    if (!prop || !prop.parent || prop.visible === false || m.dead || m.ragdoll) { leave(m); return; }
    const ra = ch.parts.ra, la = ch.parts.la, low = ra.userData.low, f = ch.fall, lying = !!(f && f.on && f.phase !== "getup" && f.variant !== "kneel");
    R.ph += dt;
    ch.body.updateWorldMatrix(true, false);
    _mid.addVectors(ra.position, la.position).multiplyScalar(0.5); _mid.z = 0;
    const arm = -low.position.y * 2;
    _bq.setFromRotationMatrix(_m.extractRotation(ch.body.matrixWorld));
    const yaw = m.group.rotation.y; _q2.setFromAxisAngle(_up.set(0, 1, 0), yaw); const yq = _gq.copy(_q2);
    // what he is stabbing at: the middle of the man, where he is drawn
    let tgt = null; const o = R.foe;
    if (o && o.char && o.char.body && !lying) { o.char.body.updateWorldMatrix(true, false); tgt = _tg.set(0, (o.char.parts.la.position.y || 0.8) * 0.8, 0); o.char.body.localToWorld(tgt); }
    else if (o && o.pos && !lying) tgt = _tg.set(o.pos.x, (o.pos.y || 0) + 1.1, o.pos.z);
    key(ch, lying ? "floor" : "guard", lying, yq, _bq, _g, _q, tgt, arm, _mid);
    if (!lying) {                                            // the point is never still
      _g.x += 0.035 * Math.sin(R.ph * 2.1); _g.y += 0.03 * Math.sin(R.ph * 3.3 + 1); _g.z += 0.03 * Math.sin(R.ph * 1.7);
    }
    let rate = 14;
    if (R.kind && !lying) {
      R.t += dt; const K = KIND[R.kind], h = R.hit, t = R.t;
      const back = ss(0, h * 0.62, t), out = Math.pow(clamp01((t - h * 0.58) / (h * 0.42)), 1.6), home = ss(h * 1.35, h * 2.3, t);
      mix(ch, K[0], back * (1 - home), false, yq, _bq, tgt, arm);
      mix(ch, K[1], out * (1 - home), false, yq, _bq, tgt, arm);
      rate = 42;
      if (t >= h * 2.3) R.kind = null;
    } else if (lying) R.kind = null;
    if (R.par > 0 && !lying) {
      R.par += dt; const k = ss(0, 0.13, R.par) * (1 - ss(0.26, 0.55, R.par));
      mix(ch, R.side > 0 ? "parryL" : "parryR", k, false, yq, _bq, tgt, arm); rate = 34;
      if (R.par > 0.55) R.par = 0;
    }
    /* carried over from wherever the gun was: his aim, his carry, the last key */
    if (!R.has) {
      R.has = true;
      prop.updateWorldMatrix(true, false);
      prop.matrixWorld.decompose(_w, _q2, _s); R.q.copy(_q2).premultiply(_kq.copy(yq).invert());
      ch.body.worldToLocal(_w).sub(_mid).multiplyScalar(1 / arm); R.g.copy(_w);
    }
    const a = 1 - Math.exp(-rate * dt);
    R.g.lerp(_g, a);
    _q.premultiply(_q2.copy(yq).invert()); R.q.slerp(_q, a);
    _w.copy(_mid).addScaledVector(R.g, arm); ch.body.localToWorld(_w);
    _kq.copy(yq).multiply(R.q);
    CBZ.gunHold.free(ch, prop, _w, _kq);
  }
  function update(dt) {
    for (let i = live.length - 1; i >= 0; i--) { const R = live[i]; try { pose(R, dt); } catch (e) { CBZ.rifleFight.err = String(e && e.stack || e); leave(R.m); } }
  }
  // (update: the host's last word on the pose, after its own animation pass: battle/tick.js animFrame)
  CBZ.rifleFight = { engage, leave, swing, parry, update, POSE, live, fixBayonet, err: null };
})();
