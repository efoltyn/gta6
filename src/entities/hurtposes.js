/* ============================================================
   entities/hurtposes.js — WHAT A HURT MAN'S BODY DOES, AND THE HANDS OF THE
   PEOPLE ROUND HIM.

   Two halves, both generic (any rig, any game), nothing here knows a prison:

   1. ROWS in the held-pose registry (CBZ.charPoses, entities/poses.js):
        handsknees   blown: bent over, both palms on the thighs, chest heaving
        standoff     squared up, nobody has swung: chest out, arms off the body
        ringpump / ringpoint / ringhold   the men round a fight
        backup       palms out, moving people back
        radiocall    the shoulder mic
        litterhold   arms down on a stretcher's handles (kept while walking)
        liftover     bent forward with both arms under something heavy
        pulloff / strain    a man dragging his friend out of it, and the friend
        whistle      two fingers in his mouth
        palmed       walking with one hand kept behind his thigh
        shoulderin / haulback / slingtray   weight on a thing, dragging it, slinging a tray

   2. LATE LAYERS, solved onto the live rig after every other owner of the
      arms has had its say, and taken off again before the next frame's gait
      (animChar eases each joint from where it finds it, so a layer left in
      place would be eased toward and drift):
        ch.ribs  = { side, k }   a hand clamped on his own ribs, bent to it
        ch.sling = { side }      an arm carried in a cloth sling (a real one)
        ch.grips = { l:V3, r:V3, dir:V3, k }  both fists on two bars
      CBZ.hurtPoses.wrapHead(ch) / unwrapHead(ch): a bandage round the head.
      CBZ.hurtPoses.clear(ch) takes the lot off.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.charPoses) return;
  const damp = (c, t, r, dt) => c + (t - c) * (1 - Math.exp(-r * dt));
  const V3 = () => new THREE.Vector3();
  const _a = V3(), _b = V3(), _c = V3(), _n = V3(), _f = V3(), _q = new THREE.Quaternion();

  function sideOf(ch, arm) { const p = ch.parts && ch.parts[arm === "l" ? "la" : "ra"]; return p && p.position.x >= 0 ? 1 : -1; }
  function arm(ch, which, x, z, el, r, dt) {
    const p = ch.parts && ch.parts[which], J = ch.low && ch.low[which];
    if (p) { p.rotation.x = damp(p.rotation.x, x, r, dt); p.rotation.z = damp(p.rotation.z, z, r, dt); }
    if (J) J.rotation.x = damp(J.rotation.x, Math.min(0, el), r, dt);
  }
  function trunk(ch, dt, lean, nod, r) {
    if (!ch.body) return;
    ch.lean = damp(ch.lean || 0, lean, r || 9, dt); ch.body.rotation.x = ch.lean;
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, nod, r || 9, dt);
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
  }
  const clock = (ch, dt) => (ch._hpzT = (ch._hpzT || (ch._pubPh || 0)) + dt);
  function dirOf(ch, x, y, z, out) { ch.body.getWorldQuaternion(_q); return out.set(x, y, z).normalize().applyQuaternion(_q); }

  /* ============================================================ 1. THE ROWS */
  const P = CBZ.charPoses;

  // the palms go on the thighs just above the knees of the legs as they stand
  P.handsknees = function (ch, dt) {
    const t = clock(ch, dt), puff = Math.sin(t * 5.2);
    trunk(ch, dt, 0.74 + 0.035 * puff, -0.18 + 0.05 * puff, 6);
    const A = CBZ.charArmTo, L = ch.low;
    if (!A || !A.plant || !L || !L.ll || !L.rl) { arm(ch, "la", -0.95, 0.12, -0.25, 9, dt); arm(ch, "ra", -0.95, -0.12, -0.25, 9, dt); return; }
    ch.group.updateWorldMatrix(true, true);
    const yaw = ch.group.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw), k = 1 - Math.exp(-7 * dt);
    for (const w of ["l", "r"]) {
      const s = sideOf(ch, w), leg = (ch.parts.ll.position.x >= 0 ? 1 : -1) === s ? L.ll : L.rl;
      leg.getWorldPosition(_a);
      _a.x += fx * 0.075; _a.z += fz * 0.075; _a.y += 0.085;
      _n.set(fx * 0.8, 0.6, fz * 0.8);
      _f.set(fx * 0.35, -0.85, fz * 0.35);
      A.plant(ch, _a, w, _n, _f, k, "plant");
    }
    ch._ikPose = "handsknees";
  };

  P.standoff = function (ch, dt) {
    const t = clock(ch, dt), s = 0.03 * Math.sin(t * 2.6);
    trunk(ch, dt, -0.055 + s * 0.4, -0.06, 7);
    arm(ch, "la", 0.10 + s, 0.27, -0.55, 9, dt); arm(ch, "ra", 0.10 - s, -0.27, -0.55, 9, dt);
  };

  // the men round a fight: one drives a fist with every blow, one points and
  // yells through the other hand, one holds the men beside him back
  P.ringpump = function (ch, dt) {
    const t = clock(ch, dt), burst = Math.sin(t * 0.9) > -0.35 ? 1 : 0.25;
    const p = Math.max(0, Math.sin(t * 11.5)) * burst;
    trunk(ch, dt, 0.13 + 0.07 * p, -0.10, 9);
    arm(ch, "ra", -1.75 + 0.75 * p, -0.16, -1.85 + 1.0 * p, 18, dt);
    arm(ch, "la", -0.45, 0.16, -1.15, 10, dt);
  };
  P.ringpoint = function (ch, dt) {
    const t = clock(ch, dt), j = Math.max(0, Math.sin(t * 6.1)) * (Math.sin(t * 0.7) > -0.2 ? 1 : 0);
    trunk(ch, dt, 0.10 + 0.05 * j, -0.12, 9);
    arm(ch, "ra", -1.42 - 0.12 * j, 0.02, -0.30 + 0.24 * j, 16, dt);
    arm(ch, "la", -1.35, -0.30, -2.05, 12, dt);
  };
  P.ringhold = function (ch, dt) {
    const t = clock(ch, dt), s = 0.06 * Math.sin(t * 3.4);
    trunk(ch, dt, 0.03, 0.02, 8);
    arm(ch, "la", -0.55 + s, 0.85, -0.35, 10, dt); arm(ch, "ra", -0.55 - s, -0.85, -0.35, 10, dt);
  };

  P.backup = function (ch, dt) {
    const t = clock(ch, dt), p = 0.5 + 0.5 * Math.sin(t * 4.2);
    trunk(ch, dt, 0.05 + 0.04 * p, 0, 9);
    arm(ch, "la", -1.12 - 0.16 * p, 0.10, -0.95 + 0.7 * p, 12, dt); arm(ch, "ra", -1.12 - 0.16 * p, -0.10, -0.95 + 0.7 * p, 12, dt);
  };

  // the mic is clipped high on the left of his chest; he brings his chin to it
  P.radiocall = function (ch, dt) {
    const A = CBZ.charArmTo, S = ch.torsoShape, pf = ch.profile || {};
    arm(ch, "la", 0.02, 0.12, -0.15, 9, dt);
    trunk(ch, dt, 0.02, 0.24, 7);
    if (!A || !A.plant || !S || !ch.torsoFrontZ) { arm(ch, "ra", -1.1, 0.5, -2.0, 9, dt); return; }
    const s = sideOf(ch, "r"), x = -s * 0.17 * (pf.torsoW || 0.9), y = S.shoulderY - 0.10;
    ch.body.updateWorldMatrix(true, false);
    ch.body.localToWorld(_a.set(x, y, ch.torsoFrontZ(x, y) + 0.055));
    A.plant(ch, _a, "r", dirOf(ch, s * 0.55, -0.05, 0.85, _n), dirOf(ch, -s * 0.85, 0.5, 0.15, _f), 1 - Math.exp(-9 * dt), "grip");
    ch._ikPose = "radiocall";
  };

  P.litterhold = function (ch, dt) {
    arm(ch, "la", 0.03, 0.10, -0.10, 12, dt); arm(ch, "ra", 0.03, -0.10, -0.10, 12, dt);
  };
  P.litterhold.carry = true;

  // on a knee, reaching out and under: the back goes with the arms (the hands are CBZ.hurtPoses.grips)
  P.liftover = function (ch, dt) {
    trunk(ch, dt, 0.66, -0.30, 7);
    arm(ch, "la", -1.25, 0.06, -0.15, 12, dt); arm(ch, "ra", -1.25, -0.06, -0.15, 12, dt);
  };

  // both arms round the man in front of him, his weight back against him
  P.pulloff = function (ch, dt) {
    const t = clock(ch, dt), h = Math.max(0, Math.sin(t * 5.3));
    trunk(ch, dt, 0.10 - 0.16 * h, -0.05, 9);
    arm(ch, "la", -1.12, -0.34, -1.05 - 0.15 * h, 13, dt); arm(ch, "ra", -1.02, 0.34, -1.15 - 0.15 * h, 13, dt);
  };
  // the man in those arms, still going: leaning on them, one arm out over the top at the other fellow
  P.strain = function (ch, dt) {
    const t = clock(ch, dt), h = Math.max(0, Math.sin(t * 6.7)), j = Math.max(0, Math.sin(t * 2.3));
    trunk(ch, dt, 0.13 + 0.12 * h, -0.14, 9);
    arm(ch, "ra", -1.20 - 0.35 * j, -0.10, -0.75 + 0.6 * h, 15, dt); arm(ch, "la", -0.35, 0.30, -1.25, 11, dt);
  };
  // two fingers in his mouth
  P.whistle = function (ch, dt) {
    const t = clock(ch, dt), b = Math.max(0, Math.sin(t * 4.2));
    trunk(ch, dt, -0.03 - 0.04 * b, -0.12 - 0.08 * b, 9);
    arm(ch, "ra", -1.72, 0.30, -2.12, 14, dt); arm(ch, "la", 0.05, 0.14, -0.35, 9, dt);
  };
  // his weight into something: a mattress on a door, a table across a floor
  P.shoulderin = function (ch, dt) {
    const t = clock(ch, dt), h = Math.max(0, Math.sin(t * 3.4));
    trunk(ch, dt, 0.40 + 0.08 * h, -0.32, 9);
    arm(ch, "la", -1.62, 0.08, -0.55 + 0.35 * h, 12, dt); arm(ch, "ra", -1.62, -0.08, -0.55 + 0.35 * h, 12, dt);
  };
  // hands low in front on the edge of something he is hauling along with him
  P.haulback = function (ch, dt) {
    trunk(ch, dt, 0.34, -0.22, 8);
    arm(ch, "la", -0.86, 0.02, -0.22, 12, dt); arm(ch, "ra", -0.86, -0.02, -0.22, 12, dt);
  };
  // something flat along the back of his thigh where only the man behind him could see it, chin down
  P.palmed = function (ch, dt) {
    trunk(ch, dt, 0.07, 0.10, 8);
    const s = ch.phase ? 0.10 * Math.sin(ch.phase) : 0;
    arm(ch, "ra", 0.26, -0.03, -0.10, 10, dt); arm(ch, "la", -0.12 + s, 0.10, -0.35, 9, dt);
  };
  haul(P.palmed);
  // behind a shield: a wide low stance, chin on the rim (the fists are planted on it: systems/prisonriotkit.js)
  P.riotline = function (ch, dt) {
    const t = clock(ch, dt), s = 0.02 * Math.sin(t * 2.2);
    trunk(ch, dt, 0.17 + s, -0.12, 9);
    arm(ch, "la", -1.05, 0.10, -1.05, 11, dt); arm(ch, "ra", -0.95, -0.12, -1.25, 11, dt);
  };
  haul(P.riotline);
  haul(P.shoulderin); haul(P.haulback); haul(P.pulloff); haul(P.strain);
  function haul(f) { f.carry = true; }                  // kept while his feet are moving
  // a flat thing slung sidearm. ch._slingK: 0 wound up over the far hip, 1 gone
  P.slingtray = function (ch, dt) {
    const k = Math.max(0, Math.min(1, ch._slingK || 0)), e = k * k * (3 - 2 * k);
    trunk(ch, dt, 0.12 + 0.10 * e, -0.05, 16);
    arm(ch, "ra", -1.05 - 0.45 * e, 0.62 - 1.35 * e, -1.75 + 1.6 * e, 26, dt); arm(ch, "la", -0.35 + 0.5 * e, 0.22, -0.8, 12, dt);
  };

  /* ====================================================== 2. THE LATE LAYERS */
  const live = new Set();
  const save = (ch) => {
    const L = ch.low || {}, Q = ch._hpzS || (ch._hpzS = new Float32Array(16));
    const la = ch.parts.la.rotation, ra = ch.parts.ra.rotation, b = ch.body.rotation;
    Q[0] = la.x; Q[1] = la.y; Q[2] = la.z; Q[3] = ra.x; Q[4] = ra.y; Q[5] = ra.z;
    Q[6] = L.la ? L.la.rotation.x : 0; Q[7] = L.ra ? L.ra.rotation.x : 0;
    Q[8] = L.la ? L.la.rotation.y : 0; Q[9] = L.ra ? L.ra.rotation.y : 0;
    Q[10] = b.x; Q[11] = b.z; Q[12] = ch.neck ? ch.neck.rotation.x : 0; Q[13] = ch.neck ? ch.neck.rotation.z : 0;
    ch._hpzOn = true;
  };
  const back = (ch) => {
    if (!ch._hpzOn) return;
    ch._hpzOn = false;
    const L = ch.low || {}, Q = ch._hpzS;
    ch.parts.la.rotation.set(Q[0], Q[1], Q[2]); ch.parts.ra.rotation.set(Q[3], Q[4], Q[5]);
    if (L.la) { L.la.rotation.x = Q[6]; L.la.rotation.y = Q[8]; }
    if (L.ra) { L.ra.rotation.x = Q[7]; L.ra.rotation.y = Q[9]; }
    ch.body.rotation.x = Q[10]; ch.body.rotation.z = Q[11];
    if (ch.neck) { ch.neck.rotation.x = Q[12]; ch.neck.rotation.z = Q[13]; }
  };
  function letGo(ch, w) { if (CBZ.charArmTo && CBZ.charArmTo.contactRelease) CBZ.charArmTo.contactRelease(ch, w); }

  // his hands belong to something else this frame
  function taken(ch) {
    return ch.punchT > 0 || ch.kickT > 0 || ch.blockT > 0 || ch.fightStance || ch.aimingPose || ch.cuffed || ch.handsUp || ch.surrender ||
      ch.verbHold || ch.carryPose || ch.handCarry || ch.lying || (ch.fall && ch.fall.on) || (ch.hitReact && ch.hitReact.on);
  }

  function ribs(ch, R, dt) {
    const S = ch.torsoShape, A = CBZ.charArmTo, pf = ch.profile || {};
    const want = taken(ch) || ch.pose || ch.sitting ? 0 : (R.k == null ? 1 : R.k);
    R.w = damp(R.w || 0, want, want ? 3.5 : 8, dt);
    if (R.w < 0.02 || !S || !A || !A.plant || !ch.torsoFrontZ) { if (R.held) { letGo(ch, R.held); R.held = null; } return; }
    const t = clock(ch, dt), wince = 0.02 * Math.sin(t * 3.1);
    ch.body.rotation.x += (0.13 + wince) * R.w; ch.body.rotation.z += -0.075 * R.side * R.w;
    if (ch.neck) { ch.neck.rotation.x += 0.10 * R.w; ch.neck.rotation.z += 0.05 * R.side * R.w; }
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    // the hand on that side: over the front of the short ribs, elbow tucked out
    const w = sideOf(ch, "l") === R.side ? "l" : "r";
    if (ch.sling && ch.sling.side === R.side) return;
    const x = R.side * 0.15 * (pf.torsoW || 0.9), y = S.hipY + (S.shoulderY - S.hipY) * 0.40;
    ch.body.updateWorldMatrix(true, false);
    ch.body.localToWorld(_a.set(x, y, ch.torsoFrontZ(x, y) + 0.012));
    if (R.held && R.held !== w) letGo(ch, R.held);
    R.held = w;
    A.plant(ch, _a, w, dirOf(ch, R.side * 0.35, 0.05, 0.93, _n), dirOf(ch, -R.side * 0.95, -0.12, 0.25, _f), R.w, "plant");
  }

  /* THE SLING. The forearm lies across the belly and a square of cotton folded
     to a triangle carries it: a trough under the forearm from the elbow to the
     knuckles, and its two tails up the chest to the back of the neck. Cut once
     from this man's own arm and chest, then it rides his body. */
  let cloth = null;
  function clothMat() { return cloth || (cloth = Object.assign(new THREE.MeshLambertMaterial({ color: 0xe6dfcd, side: THREE.DoubleSide }), { _shared: true })); }
  function ribbon(pos, idx, pts, half) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)];
      _c.set(q[0] - o[0], q[1] - o[1], q[2] - o[2]).normalize();
      _n.set(p[3], p[4], p[5]);                         // out of the chest there
      _f.crossVectors(_c, _n).normalize().multiplyScalar(half);
      const b = pos.length / 3;
      pos.push(p[0] + _f.x, p[1] + _f.y, p[2] + _f.z, p[0] - _f.x, p[1] - _f.y, p[2] - _f.z);
      if (i) idx.push(b - 2, b - 1, b, b - 1, b + 1, b);
    }
  }
  function cutSling(ch, side, E, H) {
    const pos = [], idx = [], N = 9, M = 9, S = ch.torsoShape, pf = ch.profile || {}, W = pf.torsoW || 0.9;
    const ax = _c.subVectors(H, E).normalize().clone(), out = new THREE.Vector3(0, 0, 1).addScaledVector(ax, -ax.z).normalize(), up = new THREE.Vector3().crossVectors(ax, out).normalize();
    if (up.y < 0) up.negate();
    const len = E.distanceTo(H) * 1.10;
    for (let i = 0; i <= N; i++) {
      const u = i / N, r = 0.105 + 0.018 * Math.sin(u * Math.PI) - 0.012 * u;
      _a.copy(E).addScaledVector(ax, -0.07 + u * (len + 0.05));
      for (let j = 0; j <= M; j++) {
        // from the lip in front, under the arm, to the lip against his belly
        const g = -0.62 + (j / M) * (Math.PI + 1.0), c = Math.cos(g), s = -Math.sin(g);
        const lip = j === 0 ? 0.018 * Math.sin(i * 2.3) : 0;
        pos.push(_a.x + out.x * c * r + up.x * (s * r + lip), _a.y + out.y * c * r + up.y * (s * r + lip), _a.z + out.z * c * r + up.z * (s * r + lip));
        if (i && j) { const b = i * (M + 1) + j; idx.push(b, b - 1, b - M - 2, b, b - M - 2, b - M - 1); }
      }
    }
    // the tails: up the front of the chest, over each shoulder's root, behind the neck
    const nk = 0.135 * W, top = S.shoulderY + 0.045;
    const tail = (x0, y0, x1) => {
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const u = i / 8, x = x0 + (x1 - x0) * u, y = y0 + (S.shoulderY - 0.03 - y0) * u, z = ch.torsoFrontZ(x, y) + 0.016;
        pts.push([x, y, z, x * 0.4, 0.1, 1]);
      }
      const z1 = ch.torsoFrontZ(x1, S.shoulderY - 0.03), zb = ch.torsoBackZ ? ch.torsoBackZ(x1, S.shoulderY - 0.03) : -z1;
      pts.push([x1, top, z1 * 0.45, 0, 1, 0.3], [x1, top + 0.012, zb * 0.35, 0, 1, -0.2], [x1 * 0.5, top - 0.03, zb - 0.02, 0, 0.3, -1]);
      ribbon(pos, idx, pts, 0.032);
    };
    tail(E.x - side * 0.02, E.y + 0.09, side * nk);
    tail(H.x, H.y + 0.08, -side * nk);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, clothMat());
    m.castShadow = false; m.receiveShadow = false; m.name = "sling";
    return m;
  }
  function sling(ch, R, dt) {
    const S = ch.torsoShape, A = CBZ.charArmTo, pf = ch.profile || {};
    if (!S || !A || !A.plant || !ch.torsoFrontZ) return;
    const off = ch.fall && ch.fall.on;
    R.w = damp(R.w || 0, off ? 0 : 1, 7, dt);
    const w = sideOf(ch, "l") === R.side ? "l" : "r", W = pf.torsoW || 0.9;
    const x = -R.side * 0.12 * W, y = S.hipY + (S.shoulderY - S.hipY) * 0.44;
    ch.body.updateWorldMatrix(true, false);
    ch.body.localToWorld(_a.set(x, y, ch.torsoFrontZ(x, y) + 0.05));
    A.plant(ch, _a, w, dirOf(ch, 0, 0.02, 1, _n), dirOf(ch, -R.side, 0.10, 0.05, _f), R.w, "plant");
    if (!R.mesh && R.w > 0.97) {
      const low = ch.low && ch.low[w === "l" ? "la" : "ra"];
      if (!low) return;
      low.updateWorldMatrix(true, true);
      low.getWorldPosition(_b); ch.body.worldToLocal(_b);
      const E = _b.clone(), H = new THREE.Vector3(x, y + 0.005, ch.torsoFrontZ(x, y) + 0.05);
      R.mesh = cutSling(ch, R.side, E, H); ch.body.add(R.mesh);
    }
  }

  // two fists round two bars: a stretcher's poles, a barrow
  function grips(ch, G) {
    const A = CBZ.charArmTo;
    if (!A || !A.plant || !ch.group) return;
    ch.group.updateWorldMatrix(true, false); ch.body.updateWorldMatrix(true, false);
    for (const w of ["l", "r"]) {
      const p = G[w]; if (!p) continue;
      const s = sideOf(ch, w);
      // knuckles outboard, fingers curled under: the back of the hand faces out
      dirOf(ch, s, 0.05, 0, _n); _f.set(0, -1, 0);
      A.plant(ch, p, w, _n, _f, G.k == null ? 1 : G.k, "grip");
    }
    G.held = true;
  }

  function late(dt) {
    for (const ch of live) {
      if (!ch.parts || !ch.parts.la || !ch.group || !ch.group.parent) { live.delete(ch); continue; }
      if (!ch.ribs && !ch.sling && !ch.grips) { live.delete(ch); continue; }
      if (!ch.group.visible) continue;
      save(ch);
      if (ch.grips) { grips(ch, ch.grips); continue; }
      if (ch.sling) sling(ch, ch.sling, dt);
      if (ch.ribs) ribs(ch, ch.ribs, dt);
    }
  }
  function early() { for (const ch of live) back(ch); }

  let wrapG = null;
  function wrapHead(ch) {
    if (!ch || !ch.neck || ch._headWrap) return;
    if (!wrapG) {                                      // two laps of crepe, the second lap cocked over the first
      const U = THREE.BufferGeometryUtils || {}, mg = U.mergeGeometries || U.mergeBufferGeometries;
      const a = new THREE.CylinderGeometry(1.0, 1.02, 0.34, 18, 1, true), b = new THREE.CylinderGeometry(1.025, 1.035, 0.26, 18, 1, true);
      b.rotateX(0.16); b.rotateZ(0.12); b.translate(0, 0.06, 0);
      wrapG = mg ? mg([a, b]) : a; wrapG._shared = true;
    }
    const m = new THREE.Mesh(wrapG, clothMat()); m.name = "headwrap"; m.castShadow = false;
    // the crown of THIS head, in the neck's frame
    ch.neck.updateWorldMatrix(true, true);
    const box = new THREE.Box3(), inv = new THREE.Matrix4().copy(ch.neck.matrixWorld).invert();
    const h = ch.head;
    if (h && h.geometry) { if (!h.geometry.boundingBox) h.geometry.computeBoundingBox(); box.copy(h.geometry.boundingBox).applyMatrix4(inv.multiply(h.matrixWorld)); }
    else box.set(new THREE.Vector3(-0.27, 0.05, -0.28), new THREE.Vector3(0.27, 0.7, 0.28));
    const hx = (box.max.x - box.min.x) / 2, hz = (box.max.z - box.min.z) / 2, hh = box.max.y - box.min.y;
    m.position.set((box.max.x + box.min.x) / 2, box.min.y + hh * 0.74, (box.max.z + box.min.z) / 2);
    m.scale.set(hx * 1.0, hh * 0.42, hz * 1.0);
    ch.neck.add(m); ch._headWrap = m;
  }
  function unwrapHead(ch) { const m = ch && ch._headWrap; if (m) { if (m.parent) m.parent.remove(m); ch._headWrap = null; } }

  function drop(ch, key) {
    const R = ch && ch[key];
    if (!R) return;
    back(ch);
    if (R.mesh) { if (R.mesh.parent) R.mesh.parent.remove(R.mesh); R.mesh.geometry.dispose(); }
    ch[key] = null; letGo(ch, "both");
  }
  CBZ.hurtPoses = {
    ribs(ch, side, k) { if (ch && ch.parts && ch.body) { if (ch.ribs) { ch.ribs.k = k; } else { ch.ribs = { side: side || 1, k: k == null ? 1 : k, w: 0 }; } live.add(ch); } },
    sling(ch, side) { if (ch && ch.parts && ch.body && !ch.sling) { ch.sling = { side: side || 1, w: 0, mesh: null }; live.add(ch); } },
    grips(ch, G) { if (!ch) return; if (!G) { drop(ch, "grips"); return; } ch.grips = G; live.add(ch); },
    drop, wrapHead, unwrapHead,
    clear(ch) { if (!ch) return; drop(ch, "ribs"); drop(ch, "sling"); drop(ch, "grips"); unwrapHead(ch); live.delete(ch); },
    count() { return live.size; },
  };
  if (CBZ.onUpdate) { CBZ.onUpdate(5.5, early); CBZ.onUpdate(91.9, late); }
})();
