/* ============================================================
   entities/custodyposes.js: A BODY IN THE HANDS OF AN INSTITUTION.

   What men do with their arms while a prison takes them in, moves them,
   judges them and lets them go. Rows for CBZ.charPoses (ch.pose, or
   ch.sitPose on a chair), every hand SOLVED onto the thing it is on:

     custChained   both fists at the belly chain, standing or shuffling
     custLap       the same, seated (a bench on the bus)
     custWall      palms flat on the wall in front, feet back (ch._custWall)
     custPat       the officer behind him: shoulders, ribs, waist, legs
     custCounter   one hand holds the form down, the other signs (ch._custAt)
     custStill     arms at the sides, chin level: the photograph
     custCarry     a bedroll in both arms
     custBag       a property bag held out in front by its neck
     custTray      a tray held out level (and through a door slot)
     custRead      a sheet of paper held up by its bottom corners
     custClip      reading from a clipboard
     custTable     seated: forearms on the table
     custWrite     seated: writing on it
     custPipe      down by the pipe, one hand on the wall, listening
     custEat       seated: a tray on the knees, hand to mouth
     custPhone     seated: a handset at the ear, a hand on the counter
     custSlot      both hands out through the slot in his own door
     custSalute    a hand up: he has seen you (a visitor, a man at a window)

   THE CHAINS are drawn here too: CBZ.custodyIrons.on(ch) puts a belly chain,
   wrist cuffs in front (entities/handcuffs.js, the one pair of cuffs) and leg
   irons on a rig. The links between the ankles hang on a real sag and are
   laid every frame from where the feet are, so they drag and lift with the
   shuffle. .off(ch) takes them off. One instanced mesh draws every link.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const POSES = CBZ.charPoses || (CBZ.charPoses = {});
  const damp = CBZ.damp || function (a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); };
  const sin = Math.sin, abs = Math.abs;

  const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion();
  function sideOf(ch, arm) { const p = ch.parts && ch.parts[arm === "l" ? "la" : "ra"]; return p && p.position.x >= 0 ? 1 : -1; }
  function dims(ch) {
    const S = ch.torsoShape, P = ch.profile || {};
    return S ? { hip: S.hipY, sh: S.shoulderY, D: S.D, W: S.W } : { hip: -0.9, sh: 0, D: P.torsoD || 0.5, W: 0.8 };
  }
  function scaleOf(ch) { const u = ch.group && ch.group.userData; return u && u.humanScale || 0.7; }
  /* SITTING, the chair has his arms: it draws them to its own rest every frame
     before the pose runs (character.js), and a hand that only goes part of the
     way each frame hangs in the air between the two, a hand's length off what
     it is on. So a seated hand is smoothed by where it is GOING, in his own
     frame (a seat on a bus moves), and is put there outright. */
  const _l = new THREE.Vector3(), _ln = new THREE.Vector3(), _lf = new THREE.Vector3(), _gq = new THREE.Quaternion();
  function seatedHand(ch, arm, rate, dt, shape) {
    const G = ch.group, now = CBZ.game && CBZ.game.elapsed || 0, H = ch._cuH || (ch._cuH = { l: { p: new THREE.Vector3(), n: new THREE.Vector3(), f: new THREE.Vector3(), k: 0, at: -9 }, r: { p: new THREE.Vector3(), n: new THREE.Vector3(), f: new THREE.Vector3(), k: 0, at: -9 } }), s = H[arm];
    G.getWorldQuaternion(_gq).invert();
    _l.copy(_p); G.worldToLocal(_l); _ln.copy(_n).applyQuaternion(_gq); _lf.copy(_f).applyQuaternion(_gq);
    if (now - s.at > 0.3 || now < s.at) {                               // (from wherever that hand is now)
      s.k = 0; s.n.copy(_ln); s.f.copy(_lf);
      if (CBZ.charGripAt && CBZ.charGripAt(ch, arm, s.p)) G.worldToLocal(s.p); else s.p.copy(_l);
    }
    s.at = now; s.k = Math.min(1, s.k + dt / 0.3);
    const u = 1 - Math.exp(-(rate || 10) * dt); s.p.lerp(_l, u); s.n.lerp(_ln, u); s.f.lerp(_lf, u);
    G.getWorldQuaternion(_gq);
    _p.copy(s.p); G.localToWorld(_p); _n.copy(s.n).applyQuaternion(_gq).normalize(); _f.copy(s.f).applyQuaternion(_gq).normalize();
    return CBZ.charArmTo.plant(ch, _p, arm, _n, _f, s.k * s.k * (3 - 2 * s.k), shape || "grip");
  }
  // his head, down or up by that much (seated, the chair is at it too: same cure)
  function nod(ch, v, rate, dt) {
    if (!ch.neck) return;
    if (!ch.sitting) { ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, v, rate, dt); return; }
    const now = CBZ.game && CBZ.game.elapsed || 0; if (ch._cuNt == null || now - ch._cuNt > 0.3 || now < ch._cuNt) ch._cuNod = ch.neck.rotation.x || 0;
    ch._cuNt = now; ch.neck.rotation.x = ch._cuNod = damp(ch._cuNod, v, rate, dt);
  }
  // a hand onto a WORLD point: n the way the palm looks away from, f the fingers
  function handTo(ch, arm, px, py, pz, nx, ny, nz, fx, fy, fz, rate, dt, shape) {
    const A = CBZ.charArmTo;
    if (!A || !A.plant || !ch.body) return false;
    ch.body.updateWorldMatrix(true, false);
    if (ch.sitting) {
      _p.set(px, py, pz); _n.set(nx, ny, nz).normalize(); _f.set(fx, fy, fz).normalize();
      const q = seatedHand(ch, arm, rate, dt, shape); ch._ikPose = ch.sitPose || ch._ikPose || "grip"; ch._ikUsed = true; return q != null;
    }
    const r = A.plant(ch, _p.set(px, py, pz), arm, _n.set(nx, ny, nz).normalize(), _f.set(fx, fy, fz).normalize(), 1 - Math.exp(-(rate || 10) * dt), shape || "grip");
    ch._ikPose = ch.pose || ch._ikPose || "grip";
    ch._ikUsed = true;
    return r != null;
  }
  const _bp = new THREE.Vector3(), _bn = new THREE.Vector3(), _bf = new THREE.Vector3();
  // the same, to a point of his own body frame (rig units)
  function handBody(ch, arm, x, y, z, nx, ny, nz, fx, fy, fz, rate, dt, shape) {
    if (!ch.body) return false;
    ch.body.updateWorldMatrix(true, false);
    ch.body.localToWorld(_bp.set(x, y, z));
    ch.body.getWorldQuaternion(_q);
    _bn.set(nx, ny, nz).applyQuaternion(_q); _bf.set(fx, fy, fz).applyQuaternion(_q);
    return handTo(ch, arm, _bp.x, _bp.y, _bp.z, _bn.x, _bn.y, _bn.z, _bf.x, _bf.y, _bf.z, rate, dt, shape);
  }
  function lean(ch, dt, x, bow, yaw) {
    if (!ch.body) return;
    ch.lean = damp(ch.lean || 0, x, 9, dt);
    ch.body.rotation.x = ch.lean;
    if (yaw != null) ch.body.rotation.y = damp(ch.body.rotation.y || 0, yaw, 9, dt);
    if (bow != null) nod(ch, bow, 9, dt);
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
  }
  function arm(ch, k, dt, x, y, z, e, r) {
    const p = ch.parts && ch.parts[k], j = ch.low && ch.low[k]; r = r || 11;
    if (p) { p.rotation.x = damp(p.rotation.x, x, r, dt); p.rotation.y = damp(p.rotation.y, y, r, dt); p.rotation.z = damp(p.rotation.z, z, r, dt); }
    if (j) { j.rotation.x = damp(j.rotation.x, e, r, dt); }
  }
  const clock = function (ch, dt) { return (ch._cuT = (ch._cuT || 0) + dt); };
  const own = function (name, flags, fn) { for (const k of flags) fn[k] = true; POSES[name] = fn; };

  /* THE BELLY CHAIN. The wrists cannot leave the waist: each fist hangs a hand
     off the buckle, rocking with the short step. */
  function belly(ch, dt, speed) {
    const m = dims(ch), t = clock(ch, dt), w = speed > 0.15 ? sin((ch.phase || 0)) * 0.018 : sin(t * 0.9) * 0.006;
    const y = m.hip + 0.30, z = m.D * 0.5 + 0.13;
    for (const a of ["l", "r"]) { const s = sideOf(ch, a); handBody(ch, a, s * 0.105, y + s * w, z, s * 0.35, 0.25, 1, -s * 0.9, -0.25, 0.35, 12, dt); }
  }
  own("custChained", ["carry", "twist"], function (ch, dt, speed) {
    belly(ch, dt, speed || 0);
    const h = ch._custHead == null ? 0.16 : ch._custHead;              // (his eyes on the feet in front of him)
    if (ch.neck && !(speed > 0.15)) ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, h, 4, dt);
  });
  own("custLap", ["twist"], function (ch, dt) {
    const m = dims(ch), t = clock(ch, dt), j = ch._custJolt || 0;
    for (const a of ["l", "r"]) { const s = sideOf(ch, a); handBody(ch, a, s * 0.10, m.hip + 0.22 + sin(t * 1.1) * 0.005 + j * 0.05, m.D * 0.5 + 0.22, s * 0.3, 0.6, 0.8, -s * 0.8, 0, 0.6, 10, dt); }
    nod(ch, (ch._custHead == null ? 0.2 : ch._custHead) + j * 0.12, 6, dt);
  });

  /* HANDS ON THE WALL. ch._custWall = { x, z, nx, nz }: a point on its face in
     front of him and the way it faces. He leans his weight onto it. */
  own("custWall", ["twist"], function (ch, dt) {
    const W = ch._custWall; if (!W) return;
    const t = clock(ch, dt), g = ch.group.position, s0 = scaleOf(ch) / 0.7;
    ch._custIn = damp(ch._custIn || 0, 1, 3.2, dt);
    lean(ch, dt, 0.24 * ch._custIn, 0.12 + (ch._custHead || 0));
    const tx = W.nz, tz = -W.nx, y = (g.y || 0) + 1.52 * s0;
    for (const a of ["l", "r"]) {
      ch.body.updateWorldMatrix(true, false);
      const p = ch.parts[a === "l" ? "la" : "ra"], w = p.getWorldPosition(_bp);
      const u = (w.x - W.x) * tx + (w.z - W.z) * tz, out = u > 0 || (u === 0 && a === "l") ? 0.09 : -0.09;
      const c = (g.x - W.x) * tx + (g.z - W.z) * tz, uu = u + (u > c ? abs(out) : -abs(out));
      handTo(ch, a, W.x + tx * uu + W.nx * 0.012, y + sin(t * 0.8) * 0.003, W.z + tz * uu + W.nz * 0.012, W.nx, 0, W.nz, (u > c ? tx : -tx) * 0.22, 1, (u > c ? tz : -tz) * 0.22, 9, dt, "plant");
    }
  });
  /* THE PAT-DOWN. ch._custPat = { who: rig, k: 0..1 }: over the cloth, both
     hands, top to bottom, a press at each place; he goes down with his hands. */
  const PAT = [[1.44, 0.21, 0.02], [1.24, 0.215, 0.0], [1.05, 0.19, 0.02], [0.84, 0.185, 0.0], [0.55, 0.15, 0.0], [0.30, 0.13, 0.0]];
  own("custPat", ["twist"], function (ch, dt) {
    const S = ch._custPat; if (!S || !S.who) return;
    const T = S.who.group, k = Math.max(0, Math.min(0.9999, S.k || 0)) * (PAT.length - 1), i = k | 0, u = k - i;
    const e = u < 0.45 ? 0 : (u - 0.45) / 0.55, s = e * e * (3 - 2 * e), A = PAT[i], B = PAT[Math.min(PAT.length - 1, i + 1)];
    const press = u < 0.45 ? abs(sin(u / 0.45 * Math.PI * 2)) * 0.02 : 0, sc = scaleOf(S.who) / 0.7;
    const y = (A[0] + (B[0] - A[0]) * s) * sc, x = (A[1] + (B[1] - A[1]) * s) * sc - press, z = A[2] + (B[2] - A[2]) * s;
    const yaw = T.rotation.y, cx = Math.cos(yaw), sx = sin(yaw), low = Math.max(0, Math.min(1, (1.12 - y) / 0.8));
    ch._custLow = damp(ch._custLow || 0, low, 7, dt);
    ch.crouch = low > 0.42;                                             // (his knees fold: the crouch is the rig's own)
    lean(ch, dt, 0.16 + 0.34 * ch._custLow, 0.25);
    // (the point is on HIS body: right of his is right of mine, we face the same way)
    for (const a of ["l", "r"]) {
      const sg = sideOf(ch, a), px = T.position.x + cx * sg * x + sx * z, pz = T.position.z - sx * sg * x + cx * z;
      handTo(ch, a, px, (T.position.y || 0) + y, pz, cx * sg, 0, -sx * sg, sx, -0.15, cx, 11, dt, "plant");
    }
  });
  /* AT THE COUNTER. ch._custAt = { x, y, z, fx, fz } the form on the counter
     and the way he faces it; ch._custSign 0..1 how far the name has got. */
  own("custCounter", ["twist"], function (ch, dt) {
    const C = ch._custAt; if (!C) return;
    const t = clock(ch, dt), sg = ch._custSign, on = sg > 0 && sg < 1, rx = -C.fz, rz = C.fx, S = sideOf(ch, "r");
    const low = Math.max(0, Math.min(0.62, (0.98 - (C.y - (ch.group.position.y || 0))) * 1.9));      // (a bunk is lower than a counter: he bends to it)
    lean(ch, dt, (on ? 0.20 : 0.10) + low, on ? 0.42 : 0.12 + low * 0.3);
    const u = on ? -0.05 + 0.12 * sg : 0.12, v = on ? sin(t * 17) * 0.008 : 0, up = on ? 0.03 + abs(sin(t * 8.5)) * 0.006 : 0.012;
    const sr = S * (rx * 0 + 1);
    // his right is -x of his own frame: along r it is the same way whatever he faces
    handTo(ch, "r", C.x + rx * u * -sr * -1 + C.fx * v, C.y + up, C.z + rz * u * -sr * -1 + C.fz * v, -C.fx * 0.35, 0.8, -C.fz * 0.35, C.fx, -0.25, C.fz, on ? 18 : 9, dt, on ? "grip" : "plant");
    handTo(ch, "l", C.x - rx * 0.15, C.y + 0.012, C.z - rz * 0.15, 0, 1, 0, C.fx + rx * 0.4, 0, C.fz + rz * 0.4, 9, dt, "plant");
  });
  own("custStill", ["wait"], function (ch, dt) {
    arm(ch, "la", dt, 0.02, 0, 0.05, -0.10, 9); arm(ch, "ra", dt, 0.02, 0, -0.05, -0.10, 9);
    if (ch.neck) { ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, -0.02, 8, dt); ch.neck.rotation.y = damp(ch.neck.rotation.y || 0, 0, 8, dt); }
  });
  own("custCarry", ["carry", "twist"], function (ch, dt, speed) {
    const m = dims(ch), b = speed > 0.15 ? abs(sin(ch.phase || 0)) * 0.012 : 0;
    for (const a of ["l", "r"]) { const s = sideOf(ch, a); handBody(ch, a, s * 0.22, m.hip + 0.40 - b, m.D * 0.5 + 0.34, 0, -1, 0.1, -s * 0.55, 0, 0.85, 12, dt, "plant"); }
  });
  own("custBag", ["carry", "twist"], function (ch, dt) {
    const m = dims(ch), k = ch._custOut == null ? 0 : ch._custOut;
    for (const a of ["l", "r"]) { const s = sideOf(ch, a); handBody(ch, a, s * 0.05, m.hip + 0.52 + 0.06 * k, m.D * 0.5 + 0.26 + 0.24 * k, s * 0.8, 0.1, 0.4, -s * 0.8, 0.2, 0.6, 10, dt); }
  });
  /* A TRAY, LEVEL. ch._custTrayAt = a world point it is being passed to (the
     slot in a door); without one he holds it before him. */
  own("custTray", ["carry", "twist"], function (ch, dt) {
    const m = dims(ch), T = ch._custTrayAt;
    if (T) {
      const g = ch.group, yaw = g.rotation.y, fx = sin(yaw), fz = Math.cos(yaw);
      lean(ch, dt, 0.26, ch._custLook ? -0.06 : 0.46);                  // (his eyes on the man, or on what he is doing)
      for (const a of ["l", "r"]) { const s = sideOf(ch, a); handTo(ch, a, T.x + fz * s * 0.13, T.y, T.z - fx * s * 0.13, fz * s, 0.15, -fx * s, fx, 0, fz, 9, dt); }
    } else for (const a of ["l", "r"]) { const s = sideOf(ch, a); handBody(ch, a, s * 0.20, m.hip + 0.44, m.D * 0.5 + 0.30, s, 0.1, 0, 0, 0, 1, 11, dt); }
  });
  // a sheet of paper by its bottom corners, tipped to his eyes
  own("custRead", ["carry", "twist"], function (ch, dt) {
    const m = dims(ch), t = clock(ch, dt), b = sin(t * 1.1) * 0.004;
    lean(ch, dt, 0.04, 0.34);
    for (const a of ["l", "r"]) { const s = sideOf(ch, a); handBody(ch, a, s * 0.145, m.hip + 0.485 + b, m.D * 0.5 + 0.23, s * 0.2, -0.75, 0.6, -s * 0.7, 0.5, 0.5, 10, dt); }
  });
  own("custClip", ["carry", "twist"], function (ch, dt, speed) {
    const m = dims(ch), t = clock(ch, dt), tick = speed > 0.15 ? 0 : Math.max(0, sin(t * 0.9)) * 0.03;
    const l = sideOf(ch, "l"), r = sideOf(ch, "r");
    handBody(ch, "l", l * 0.10, m.hip + 0.46, m.D * 0.5 + 0.24, l * 0.9, 0.2, 0.2, -l * 0.6, 0.35, 0.6, 9, dt);
    handBody(ch, "r", r * 0.03, m.hip + 0.60 + tick, m.D * 0.5 + 0.27, r * 0.3, 0.6, 0.6, -r * 0.7, -0.4, 0.4, 9, dt);
    if (ch.neck && !(speed > 0.15)) ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, ch._custLook ? 0.02 : 0.36, 4, dt);
  });
  // seated at a table: ch._custAt = { x, y, z, fx, fz } the edge in front of him
  function tableHands(ch, dt, write) {
    const C = ch._custAt; if (!C) return;
    const t = clock(ch, dt), rx = -C.fz, rz = C.fx, g = write ? 0.06 : 0.0;
    lean(ch, dt, write ? 0.24 : ch._custLook === false ? 0.18 : 0.13, null); nod(ch, write || ch._custLook === false ? 0.40 : -0.06, 4, dt);
    handTo(ch, "l", C.x - rx * 0.16 + C.fx * 0.10, C.y + 0.014, C.z - rz * 0.16 + C.fz * 0.10, 0, 1, 0, C.fx * 0.7 + rx * 0.7, 0, C.fz * 0.7 + rz * 0.7, 8, dt, "plant");
    const wx = write ? sin(t * 3.1) * 0.05 : 0, wz = write ? sin(t * 15) * 0.006 : 0;
    handTo(ch, "r", C.x + rx * (0.13 + wx * 0.6) + C.fx * (0.10 + wz), C.y + 0.014 + g * 0.5, C.z + rz * (0.13 + wx * 0.6) + C.fz * (0.10 + wz), -rx * 0.2, 0.9, -rz * 0.2, C.fx * 0.8 - rx * 0.5, -0.1, C.fz * 0.8 - rz * 0.5, write ? 14 : 8, dt, write ? "grip" : "plant");
  }
  own("custTable", ["twist"], function (ch, dt) { tableHands(ch, dt, false); });
  own("custWrite", ["twist"], function (ch, dt) { tableHands(ch, dt, true); });
  // where his mouth and his right ear are, in the body frame
  const _mo = new THREE.Vector3();
  function headAt(ch, x, y, z) { ch.neck.updateMatrix(); return _mo.set(x, y, z).applyMatrix4(ch.neck.matrix); }
  /* EATING OFF HIS KNEES. Down to the tray, a moment there, up to the mouth,
     and the head comes to meet it: nobody sits up straight over a tray. */
  own("custEat", ["twist"], function (ch, dt) {
    const m = dims(ch), t = clock(ch, dt), R = ch.faceRest, l = sideOf(ch, "l"), r = sideOf(ch, "r"); if (!R || !ch.neck) return;
    const u = (t * 0.46) % 1, e = u < 0.30 ? 0 : u < 0.52 ? (u - 0.30) / 0.22 : u < 0.68 ? 1 : 1 - (u - 0.68) / 0.32, k = e * e * (3 - 2 * e);
    lean(ch, dt, 0.20, 0.34 - 0.10 * k);
    handBody(ch, "l", l * 0.24, m.hip + 0.26, m.D * 0.5 + 0.36, l, 0.1, 0, 0, 0, 1, 10, dt);
    const M = headAt(ch, 0, R.mouthY, R.lipZ + 0.07), sc = u < 0.30 ? sin(u * 42) * 0.018 : 0;
    handBody(ch, "r", r * 0.10 * (1 - k) + (M.x + r * 0.03) * k + sc, (m.hip + 0.34) * (1 - k) + (M.y - 0.02) * k, (m.D * 0.5 + 0.36) * (1 - k) + M.z * k, r * 0.7, 0.5, 0.3, -r * 0.7, 0.1 + 0.4 * k, 0.5 * (1 - k) - 0.3 * k, 13, dt);
  });
  own("custPhone", ["twist"], function (ch, dt) {
    const C = ch._custAt; if (!ch.neck) return;
    // the left hand on the counter, or flat on the glass: ch._custGlass = { x, y, z, nx, nz }, nx/nz off it toward him
    const L = ch._custGlass;
    lean(ch, dt, L ? 0.34 : 0.10, null); nod(ch, (L ? -0.18 : 0.02) + (ch._custHead || 0), 4, dt);
    if (L) handTo(ch, "l", L.x + L.nx * 0.012, L.y, L.z + L.nz * 0.012, L.nx, 0, L.nz, 0, 1, 0, 7, dt, "plant");
    else if (C) handTo(ch, "l", C.x + C.fz * 0.14 + C.fx * 0.05, C.y + 0.014, C.z - C.fx * 0.14 + C.fz * 0.05, 0, 1, 0, C.fx * 0.8, 0, C.fz * 0.8, 8, dt, "plant");
    // the handset along his jaw: the rig's own telephone hold, eased up to it
    const now = CBZ.game && CBZ.game.elapsed || 0; if (ch._cuEarT == null || now - ch._cuEarT > 0.3 || now < ch._cuEarT) ch._cuEar = 0;
    ch._cuEarT = now; const k = ch._cuEar = Math.min(1, ch._cuEar + dt / 0.55);
    if (CBZ.human && CBZ.human.phoneHold) { CBZ.human.phoneHold(ch, "ear", { arm: "r", k: k * k * (3 - 2 * k) }); ch._ikUsed = true; ch._ikPose = ch.sitPose || "custPhone"; }
  });
  // ch._custAt = the slot's sill and the way out through it; ch._custOut 0..1 how far his hands have gone
  own("custSlot", ["twist"], function (ch, dt) {
    const C = ch._custAt; if (!C) return; const rx = -C.fz, rz = C.fx, o = -0.10 + 0.20 * (ch._custOut == null ? 1 : ch._custOut);
    lean(ch, dt, 0.22, 0.3);
    for (const a of ["l", "r"]) { const s = a === "r" ? 1 : -1; handTo(ch, a, C.x + rx * s * 0.075 + C.fx * o, C.y + 0.03, C.z + rz * s * 0.075 + C.fz * o, rx * s, 0.1, rz * s, C.fx, 0, C.fz, 10, dt); }
  });
  own("custPipe", ["twist"], function (ch, dt) {
    const W = ch._custWall, t = clock(ch, dt); if (!W) return;
    lean(ch, dt, 0.34, 0.1 + sin(t * 0.7) * 0.02, 0.25);
    const g = ch.group.position;
    handTo(ch, "l", W.x + W.nx * 0.012, (g.y || 0) + 0.98, W.z + W.nz * 0.012, W.nx, 0, W.nz, 0, 1, 0, 8, dt, "plant");
    arm(ch, "ra", dt, -0.5, 0, 0.05, -0.7, 9);
  });
  own("custSalute", ["twist"], function (ch, dt) {
    const t = clock(ch, dt), w = sin(t * 5.2) * 0.12;
    arm(ch, "ra", dt, -1.75, 0, -0.35, -1.5 + w, 9);
  });

  /* ==========================================================
     THE IRONS
     ========================================================== */
  const LEG = 0.36;               // m of chain between the ankles
  const N_LEG = 13, N_BELLY = 5, MAX = 8;
  const worn = [];                // { ch, wrists:[A,B], legs:[A,B], belt }
  let links = null;
  const _m = new THREE.Matrix4(), _qq = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(),
    _d = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0), _roll = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0);
  function steel() { return CBZ.handcuffs && CBZ.handcuffs.material ? CBZ.handcuffs.material() : CBZ.cmat(0xb9c0c7); }
  function linkMesh() {
    if (links) return links;
    const g = new THREE.TorusGeometry(0.0125, 0.0034, 5, 9); g.scale(1.5, 1, 1);      // an oval link, its length along +x
    links = new THREE.InstancedMesh(g, steel(), MAX * (N_LEG + N_BELLY * 2));
    links.frustumCulled = false; links.castShadow = false; links.count = 0; links.userData.dynamic = true;
    return links;
  }
  // a cuff round a limb: on the lower segment, at the end's own joint
  function ring(low, end, r, up, s, turn) {
    const p = CBZ.handcuffs.build({ r: r }).userData.handcuffs, A = p.cuffs[0];
    if (A.parent) A.parent.remove(A);
    low.add(A); A.scale.setScalar(Math.max(1, r / p.r) / s);          // (a leg iron is a bigger ring than a wrist's biggest)
    A.position.copy(end.position); A.position.y += up / s; A.rotation.set(0, turn || 0, 0);
    return A;
  }
  function on(ch) {
    if (!ch || !ch.parts || !CBZ.handcuffs || find(ch) || worn.length >= MAX) return false;
    const s = scaleOf(ch), P = ch.parts, L = ch.low || {}, m = dims(ch), w = { ch: ch, wrists: [], legs: [], belt: null };
    for (const k of ["la", "ra"]) { const cap = P[k] && P[k].userData.cap; if (cap && L[k]) w.wrists.push(ring(L[k], cap, 0.036, 0.025, s, k === "la" ? Math.PI : 0)); }
    for (const k of ["ll", "rl"]) { const ft = P[k] && P[k].userData.foot; if (ft && L[k]) w.legs.push(ring(L[k], ft, 0.062, 0.07, s, k === "ll" ? Math.PI : 0)); }
    if (ch.body) {
      const g = new THREE.TorusGeometry(1, 0.03, 4, 30); g.rotateX(Math.PI / 2);
      const b = new THREE.Mesh(g, steel()), hw = (ch.profile && ch.profile.waistW || ch.profile && ch.profile.pelvisW || m.W * 0.8) * 0.5 + 0.03, hd = m.D * 0.5 + 0.035;
      b.scale.set(hw, 0.35, hd); b.position.set(0, m.hip + 0.17, 0); b.castShadow = false; ch.body.add(b); w.belt = b;
    }
    worn.push(w);
    const M = linkMesh(), root = CBZ.prisonRoot || CBZ.scene;
    if (M.parent !== root) root.add(M);
    return true;
  }
  function find(ch) { for (let i = 0; i < worn.length; i++) if (worn[i].ch === ch) return worn[i]; return null; }
  function off(ch) {
    const w = find(ch); if (!w) return false;
    for (const l of [w.wrists, w.legs]) for (const A of l) if (A.parent) A.parent.remove(A);
    if (w.belt) { if (w.belt.parent) w.belt.parent.remove(w.belt); w.belt.geometry.dispose(); }
    worn.splice(worn.indexOf(w), 1);
    if (!worn.length && links) links.count = 0;
    return true;
  }
  let n = 0;
  // links from a to b on a sag; `floor` = how low they may hang
  function run(a, b, count, len, floor) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const slack = Math.max(0, len * len - d * d), sag = Math.sqrt(slack) * 0.46;
    let px = a.x, py = a.y, pz = a.z;
    for (let i = 0; i < count; i++) {
      const u = (i + 1) / (count + 1), y = Math.max(floor, a.y + dy * u - sag * 4 * u * (1 - u)), x = a.x + dx * u, z = a.z + dz * u;
      _d.set(x - px, y - py, z - pz); if (_d.lengthSq() < 1e-9) _d.set(1, 0, 0); _d.normalize();
      _qq.setFromUnitVectors(_x, _d); _roll.setFromAxisAngle(_x, i & 1 ? Math.PI / 2 : 0); _qq.multiply(_roll);
      links.setMatrixAt(n++, _m.compose(_c.set(x, y, z), _qq, _one));
      px = x; py = y; pz = z;
    }
  }
  CBZ.onAlways(53.4, function () {
    if (!worn.length || !links) return;
    n = 0;
    for (let i = worn.length - 1; i >= 0; i--) {
      const w = worn[i], ch = w.ch, g = ch.group;
      if (!g || !g.parent) { off(ch); continue; }
      if (!g.visible) continue;
      if (w.legs.length === 2) { w.legs[0].getWorldPosition(_a); w.legs[1].getWorldPosition(_b); run(_a, _b, N_LEG, LEG, (g.position.y || 0) + 0.012); }
      if (w.belt && w.wrists.length === 2) for (let k = 0; k < 2; k++) {
        w.wrists[k].getWorldPosition(_a);
        const s = Math.sign(ch.parts[k ? "ra" : "la"].position.x) || 1, m = dims(ch);
        ch.body.localToWorld(_b.set(s * 0.05, m.hip + 0.17, m.D * 0.5 + 0.045)); run(_a, _b, N_BELLY, 0.16, -1e9);
      }
    }
    // the mesh sits in the prison's own frame
    links.count = n; links.instanceMatrix.needsUpdate = true;
  });
  CBZ.custodyIrons = { on: on, off: off, has: function (ch) { return !!find(ch); }, clear: function () { while (worn.length) off(worn[0].ch); }, count: function () { return worn.length; } };
  CBZ.custodyHand = { to: handTo, body: handBody, dims: dims, sideOf: sideOf };
})();
