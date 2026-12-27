/* ============================================================
   modes/gungame_poses.js: HOW NINE PEOPLE STAND WHEN IT IS OVER, Gun Game.

   Rows for CBZ.charPoses (entities/poses.js), used by the end of a match
   (modes/gungame_match.js):

     ggWin     the one who did it. His chest is still going; the fist goes up,
               stays up, comes down, he looks round at them, and up it goes
     ggClap    palms that really meet, each pair in its own time, and tires
     ggSpent   bent over with both hands on his thighs, getting his breath
     ggHead    both hands on the top of his head, looking up: so close
     ggHips    hands on his hips, shaking his head at the ground
     ggNod     arms down, a nod to the winner now and then

   Hands are SOLVED onto what they touch (charArmTo.plant), in metres from the
   body's own feet, so they land on every build. ch._ggT is the pose's clock,
   ch._ggPh (0..1) makes two men with the same row not twins.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, R = CBZ && CBZ.charPoses;
  if (!CBZ || !THREE || !R) return;
  const damp = (c, t, r, dt) => c + (t - c) * (1 - Math.exp(-r * dt));
  const ease = (u) => { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); };
  const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _s = new THREE.Vector3();

  function clock(ch, dt) { return (ch._ggT = (ch._ggT || 0) + dt); }
  /* AFTER animChar, NOT IN IT. animChar works out the arms first and stands the
     body up after them, so a row that bends the trunk is straightened the same
     frame and the hands it put on his thighs end up behind him. The rows in
     CBZ.charPoses only keep the arms free; the work is here, and whoever shows
     these people calls CBZ.ggStand(ch, dt) after animChar: trunk about the hips
     (the legs under him stay where they are), then the hands onto what they hold. */
  const S = {}, RATE = [6, 6, 7, 5, 5];
  function trunk(ch, dt, lean, yaw, nod, turn, roll) {
    const T = ch._ggTr || (ch._ggTr = [0, 0, 0, 0, 0]), w = [lean, yaw || 0, nod || 0, turn || 0, roll || 0], b = ch.body; if (!b) return;
    for (let i = 0; i < 5; i++) T[i] = damp(T[i], w[i], RATE[i], dt);
    b.rotation.set((ch.lean || 0) + T[0], T[1], (ch.sway || 0) + T[4]);      // (said outright, not added: a held frame runs this twice)
    if (ch.neck) { ch.neck.rotation.x = T[2]; ch.neck.rotation.y = T[3]; }
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    ch.group.updateMatrixWorld(true);
  }
  CBZ.ggStand = function (ch, dt) {
    const f = ch && ch.pose && S[ch.pose]; if (!f) return;
    if (ch._ggName !== ch.pose) { ch._ggName = ch.pose; ch._ggT = 0; ch._ggK = 0; ch._ggC = 0; }
    ch._ggK = Math.min(1, (ch._ggK || 0) + dt * 2.6);
    f(ch, dt);
  };
  function hang(ch, dt, la, ra, rate) {                    // shoulder x, twist, z and the elbow, for either arm or none
    const J = ch.low || {}, P = ch.parts || {}, r = rate || 9;
    const one = function (p, j, t) { if (!p || !t) return; p.rotation.x = damp(p.rotation.x, t[0], r, dt); p.rotation.y = damp(p.rotation.y, t[1], r, dt); p.rotation.z = damp(p.rotation.z, t[2], r, dt); if (j) j.rotation.x = damp(j.rotation.x, Math.min(0, t[3]), r + 2, dt); };
    one(P.la, J.la, la); one(P.ra, J.ra, ra);
  }
  // a palm onto a world point: n its surface's outward normal, f the way the fingers lie (both turned with frame `o`)
  function lay(ch, arm, o, p, n, f, w, shape) {
    const A = CBZ.charArmTo; if (!A || !A.plant) return false;
    o.getWorldQuaternion(_q); _n.set(n[0], n[1], n[2]).normalize().applyQuaternion(_q); _f.set(f[0], f[1], f[2]).normalize().applyQuaternion(_q);
    ch._ikPose = ch.pose || ch._ikPose || "grip";
    return A.plant(ch, p, arm, _n, _f, w, shape || "plant") != null;
  }
  // a point in metres from the trunk's own origin (his feet, when he is upright)
  function onBody(ch, x, y, z) { ch.body.updateWorldMatrix(true, false); const k = 1 / (ch.body.getWorldScale(_s).y || 1); return ch.body.localToWorld(_p.set(x * k, y * k, z * k)); }

  S.ggWin = function (ch, dt) {
    const t = clock(ch, dt), CY = 5.2, c = t % CY, first = t < CY;
    // up in a quarter second with a little too much in it, held, down slowly
    const up = c < 0.12 ? 0 : c < 0.42 ? ease((c - 0.12) / 0.30) : c < 2.5 ? 1 : 1 - ease((c - 2.5) / 0.7), over = c > 0.12 && c < 0.75 ? Math.sin((c - 0.12) / 0.63 * Math.PI) * 0.13 : 0;
    const wind = c < 0.16 ? Math.sin(c / 0.16 * Math.PI) * 0.18 : 0, br = Math.sin(t * (first ? 7.4 : 5.6)) * (first ? 0.035 : 0.022);
    const look = up > 0.5 ? 0 : Math.sin(t * 0.9 + 0.6) * 0.55;             // between, he looks at them, one side and the other
    trunk(ch, dt, -0.07 * up + 0.05 * (1 - up) + br, 0.10 * up + look * 0.25, -0.20 * up + 0.04, look, 0.03 * up);
    hang(ch, dt, [-0.10 + br, 0, 0.17, -0.42], [-0.22 + wind - up * 2.42 - over, 0, -0.14 - up * 0.02, -1.05 + up * 0.80], 13);
    if (ch.setHandPose) { ch.setHandPose("r", "fist"); ch.setHandPose("l", up > 0.5 ? "fist" : "relaxed"); }
  };
  S.ggClap = function (ch, dt) {
    const ph = ch._ggPh || 0, t = clock(ch, dt), tired = Math.max(0.35, 1 - t * 0.035), hz = (2.35 + ph * 0.8) * (0.72 + 0.28 * tired);
    ch._ggC = (ch._ggC || ph * 6) + hz * dt;
    const u = ch._ggC % 1, open = u < 0.62 ? Math.sin(u / 0.62 * Math.PI) : 0;          // apart and back, and a beat together
    const gap = 0.012 + open * (0.07 + 0.09 * tired), y = 1.13 + ph * 0.07 + open * 0.02, z = 0.36;
    trunk(ch, dt, 0.03, 0, 0.02 + 0.05 * Math.sin(t * 0.7 + ph * 9), Math.sin(t * 0.33 + ph * 7) * 0.12, 0);
    for (const s of [1, -1]) lay(ch, s > 0 ? "l" : "r", ch.body, onBody(ch, s * gap - 0.02, y, z), [s, s > 0 ? 0.25 : -0.1, -0.12], [-0.12 * s, s > 0 ? 0.72 : 0.85, 0.62], ease(ch._ggK));
  };
  S.ggSpent = function (ch, dt) {
    const ph = ch._ggPh || 0, t = clock(ch, dt), br = Math.sin(t * (4.3 - Math.min(1.6, t * 0.12)) + ph * 6), up = ease((Math.sin(t * 0.55 + ph * 5) - 0.72) / 0.2);
    trunk(ch, dt, 0.86 + br * 0.03 - 0.10 * up, 0, -0.18 - br * 0.05 - 0.42 * up, 0, 0);
    const L = ch.low || {}, P = ch.parts || {}; ch.group.updateWorldMatrix(true, false);
    for (const s of [1, -1]) {
      const leg = s > 0 ? "rl" : "ll", hip = P[leg], knee = L[leg]; if (!hip || !knee) continue;
      hip.updateWorldMatrix(true, false); knee.updateWorldMatrix(true, false); hip.getWorldPosition(_a); knee.getWorldPosition(_b);
      const side = Math.sign(ch.group.worldToLocal(_s.copy(_a)).x) || s;                      // (which hip is which side is the rig's own business)
      _p.lerpVectors(_a, _b, 0.60); _f.set(0, 0, 0.082); ch.group.getWorldQuaternion(_q); _p.add(_f.applyQuaternion(_q));
      lay(ch, side > 0 ? "l" : "r", ch.group, _p, [side * 0.25, 0.22, 1], [-side * 0.42, -1, 0.1], ease(ch._ggK));
    }
  };
  S.ggHead = function (ch, dt) {
    const ph = ch._ggPh || 0, t = clock(ch, dt), off = ease((t - 5.5 - ph * 2) / 0.8), sh = Math.sin(t * 2.1 + ph * 6) * ease((Math.sin(t * 0.5 + ph * 4) - 0.2) / 0.5) * 0.16;
    trunk(ch, dt, -0.05 + 0.10 * off, 0, -0.26 + 0.44 * off, sh, 0);
    const hold = off > 0.02 ? 0 : 1; if (!ch.head || !hold) { hang(ch, dt, [-0.10, 0, 0.16, -0.30], [-0.10, 0, -0.16, -0.30], 5); return; }     // he lets them drop
    ch.head.updateWorldMatrix(true, false); ch.head.getWorldPosition(_a);
    for (const s of [1, -1]) { ch.body.getWorldQuaternion(_q); _p.copy(_a).add(_f.set(s * 0.055, 0.128, -0.02).applyQuaternion(_q)); lay(ch, s > 0 ? "l" : "r", ch.body, _p, [s * 0.35, 1, -0.05], [-s, 0.12, -0.35], ease(ch._ggK) * hold); }
  };
  S.ggHips = function (ch, dt) {
    const ph = ch._ggPh || 0, t = clock(ch, dt), sh = Math.sin(t * 3.4 + ph * 6) * ease((Math.sin(t * 0.6 + ph * 5) - 0.1) / 0.5);
    trunk(ch, dt, 0.05, 0, 0.26 - 0.2 * ease((Math.sin(t * 0.42 + ph * 3) - 0.3) / 0.4), sh * 0.24, 0.02);
    for (const s of [1, -1]) lay(ch, s > 0 ? "l" : "r", ch.body, onBody(ch, s * 0.165, 0.985, 0.035), [s, 0.12, 0.25], [-s * 0.1, -0.42, 0.9], ease(ch._ggK));
  };
  S.ggNod = function (ch, dt) {
    const ph = ch._ggPh || 0, t = clock(ch, dt), c = (t + ph * 3) % 3.6, nod = c < 0.7 ? Math.sin(c / 0.7 * Math.PI * 2) * 0.16 : 0;
    trunk(ch, dt, 0.02, Math.sin(t * 0.3 + ph * 8) * 0.05, 0.03 + Math.max(0, nod) * 1.3, 0, Math.sin(t * 0.4 + ph * 5) * 0.025);
    hang(ch, dt, [-0.06, 0, 0.12, -0.22], [-0.06, 0, -0.12, -0.24], 7);
  };
  for (const k in S) { R[k] = function () { }; R[k].twist = true; }
})();
