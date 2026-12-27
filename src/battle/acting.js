/* ============================================================
   src/battle/acting.js — NPC WAR: WHAT A MAN'S BODY DOES WHILE HE DOES IT.

   core/human.js decides (his act, when he began it, with whom); this draws it
   on the rigs near the lens. The animator (entities/character.js), the
   soldier layer and the falls own a man who walks, aims, crawls and is shot
   down; these are the things none of them has: the hands on a wound, on a
   collar, on the back of his own head; a man sitting on the ground; a man
   across another's shoulders.

   HOW IT SITS ON TOP. The animator damps from its own last pose, so it may
   never see ours: undo() puts its pose back before it runs, and late() (the
   last thing in tick.js animFrame, after the aim, the prone hold and the
   lie of the ground) reads what it drew, writes the act over it and blends
   from whatever was on the screen when the act began. So a man goes from any
   posture into any act and out again without a jump, and a joint an act does
   not touch is still the animator's.

   The hands go where the thing is: a point on the other man's body
   (CBZ.verbs.contactPoint), solved with the shared arm (CBZ.charArmTo).
   Everything is timed on the battle's clock, so it holds at any speed.

   Not one of the files Gang City compiles into its realm: it is reached
   through CBZ.warActing (tick.js, mass.js, ai/squad.js ask if it is there).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.battleHuman) return;
  const ACT = CBZ.battleHuman.ACT, SIGN = CBZ.battleHuman.SIGN;
  // what the page adds to the core's acts, read off its aid columns
  const PATIENT = 40, AIDER = 41, DRAGGED = 42, DRAGGER = 43, SUPINE = 44;
  const V3 = THREE.Vector3, A1 = new V3(), A2 = new V3(), A3 = new V3(), A4 = new V3(), P1 = new V3(), E1 = new THREE.Euler(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), M1 = new THREE.Matrix4();
  const RANGE = 75;                                        // m: past it the posture alone says it
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const ss = function (a, b, t) { const u = clamp((t - a) / (b - a || 1e-6), 0, 1); return u * u * (3 - 2 * u); };
  const lerp = function (a, b, k) { return a + (b - a) * k; };
  const hash = function (r, s) { const x = Math.sin(r * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };

  /* ------------------------------------------------------------ the rig, in metres
     la is his left arm (+X), but ll is the leg at -X: the legs are taken by the side they are on */
  function R_(ch) {
    let R = ch._warR;
    if (R) return R;
    const g = CBZ.gait && CBZ.gait.geo && CBZ.gait.geo(ch), P = ch.parts;
    if (!g || !P || !P.ll || !P.rl || !P.la || !P.ra || !ch.body || !ch.low) return null;
    const lf = P.ll.position.x > 0 ? "ll" : "rl", rt = lf === "ll" ? "rl" : "ll";
    R = ch._warR = { s: g.s, hip: g.hipY * g.s, hipM: g.hipY, T: g.T * g.s, S: g.S * g.s, ha: g.ha * g.s, lf: lf, rt: rt, J: null, model: ch.body.parent && ch.body.parent !== ch.group ? ch.body.parent : null };
    const L = ch.low, out = [];
    [R.model, ch.body, ch.neck, P.la, P.ra, P.ll, P.rl, L.la, L.ra, L.ll, L.rl, P.ll.userData.foot, P.rl.userData.foot].forEach(function (o) { if (o && o.isObject3D) out.push(o); });
    R.J = out;
    return R;
  }
  function read(J, B) { for (let i = 0, k = 0; i < J.length; i++) { const o = J[i], q = o.quaternion, p = o.position; B[k++] = q.x; B[k++] = q.y; B[k++] = q.z; B[k++] = q.w; B[k++] = p.x; B[k++] = p.y; B[k++] = p.z; B[k++] = o.scale.y; } }
  function write(J, B) { for (let i = 0, k = 0; i < J.length; i++, k += 8) { const o = J[i]; o.quaternion.set(B[k], B[k + 1], B[k + 2], B[k + 3]); o.position.set(B[k + 4], B[k + 5], B[k + 6]); o.scale.y = B[k + 7]; } }
  function mix(J, A, w) {
    for (let i = 0, k = 0; i < J.length; i++, k += 8) {
      const o = J[i], p = o.position;
      Q1.set(A[k], A[k + 1], A[k + 2], A[k + 3]); Q2.copy(o.quaternion);
      o.quaternion.copy(Q1.slerp(Q2, w));
      p.set(lerp(A[k + 4], p.x, w), lerp(A[k + 5], p.y, w), lerp(A[k + 6], p.z, w));
      o.scale.y = lerp(A[k + 7], o.scale.y, w);
    }
  }
  /* THE TRUNK: his hips h metres over the ground, the chest leaned from there (+ forward), turned, rolled */
  function trunk(ch, R, h, lean, yaw, roll, back) {
    if (R.model) { R.model.position.y = h - R.hip; R.model.position.z = back || 0; R.model.rotation.set(0, 0, 0); }
    const b = ch.body;
    b.rotation.set(lean, yaw || 0, roll || 0);
    P1.set(0, R.hipM, 0).applyEuler(b.rotation);
    b.position.set(-P1.x, R.hipM - P1.y, -P1.z);
  }
  // one leg from the hip to an ankle x metres ahead of it and y over the ground; out: the knee let fall outward
  function leg(ch, R, left, x, y, out, turn) {
    const k0 = left ? R.lf : R.rt, p = ch.parts[k0], l = ch.low[k0], f = p.userData.foot, h = R.hip + (R.model ? R.model.position.y : 0), sd = left ? 1 : -1;
    const dy = h - y, T = R.T, S = R.S, D = clamp(Math.hypot(x, dy), Math.abs(T - S) + 0.03, 0.999 * (T + S));
    const k = Math.acos(clamp((D * D - T * T - S * S) / (2 * T * S), -0.95, 1)), a = Math.atan2(x, dy) + Math.atan2(S * Math.sin(k), T + S * Math.cos(k));
    p.rotation.set(-a, (turn || 0) * sd, (out || 0) * sd); p.scale.y = 1;
    if (l) { l.rotation.set(k, 0, 0); l.scale.y = 1; }
    if (f) f.rotation.set(clamp(a - k, -0.5, 0.9), 0, 0);
  }
  // the shin laid back along the ground from a knee under him
  function shin(ch, R, left, a, out) {
    const k0 = left ? R.lf : R.rt, p = ch.parts[k0], l = ch.low[k0], f = p.userData.foot, sd = left ? 1 : -1;
    p.rotation.set(-a, 0, (out || 0) * sd); p.scale.y = 1;
    if (l) { l.rotation.set(a + 1.5, 0, 0); l.scale.y = 1; }
    if (f) f.rotation.set(0.75, 0, 0);
  }
  function arm(ch, left, x, z, e, y) { const p = left ? ch.parts.la : ch.parts.ra, l = left ? ch.low.la : ch.low.ra, sd = left ? 1 : -1; p.rotation.set(x, (y || 0) * sd, z * sd); p.position.z = 0; if (l) l.rotation.set(e, 0, 0); }
  // a hand to a point in the world; k: how much of the way
  function hand(ch, left, at, k) { try { return CBZ.charArmTo(ch, at, left ? "l" : "r", k == null ? 1 : k); } catch (e) { return null; } }
  function grip(m, left, pose) {
    const ch = m.char; if (!ch.setHandPose) return;
    const A = m._act, k = left ? "hl" : "hr", p = left ? ch.parts.la : ch.parts.ra, cap = p.userData && p.userData.cap;
    if (A[k] == null) A[k] = (cap && cap.userData.handPose) || "relaxed";
    if (cap && cap.userData.handPose !== pose) ch.setHandPose(left ? "l" : "r", pose);
  }
  // a point on his own ground, metres: x to his left, y up, z ahead
  function loc(ch, x, y, z, out) { return out.set(x, y, z).applyMatrix4(ch.group.matrixWorld); }
  function on(ch, name, out) { return CBZ.verbs && CBZ.verbs.contactPoint ? CBZ.verbs.contactPoint(ch, name, out, true) : null; }
  function up(ch) { ch.group.updateMatrixWorld(true); }
  // on one knee, bent over what is in front of him
  function kneel(ch, R, lean, yaw) { trunk(ch, R, R.T * 0.985 + 0.03, lean, yaw); shin(ch, R, true, 0.06, 0.05); leg(ch, R, false, 0.30, R.ha, 0.12); }
  // sat on the ground
  function sit(ch, R, lean, r, open) {
    trunk(ch, R, 0.115, lean, 0, 0);
    const w = hash(r, 3);
    if (open || w < 0.4) { leg(ch, R, true, 0.40, R.ha, 0.16); leg(ch, R, false, 0.44, R.ha, 0.16); }
    else if (w < 0.7) { leg(ch, R, true, 0.56, R.ha + 0.02, 0.14); leg(ch, R, false, 0.38, R.ha, 0.10); }
    else { leg(ch, R, true, 0.37, R.ha, 0.12); leg(ch, R, false, 0.60, R.ha + 0.02, 0.18); }
  }
  function knee(ch, R, left, out) { const l = ch.low[left ? R.lf : R.rt]; return l.getWorldPosition(out); }
  // where the hole is, on him: the contact names of core/infantry.js's zones (1 head .. 7 right leg)
  const HOLE = ["ribsL", "neckSideL", "chestR", "liver", "upperArmL", "upperArmR", "thighL", "thighR"];
  function hole(ch, z, out) { return on(ch, HOLE[z] || "liver", out); }

  /* ------------------------------------------------------------ what he holds that is not his rifle */
  function prop(kind) {
    const g = new THREE.Group(), add = function (w, h, d, c, x, y, z) { const b = new THREE.Mesh(CBZ.boxGeom(w, h, d), CBZ.cmat(c)); b.position.set(x || 0, y || 0, z || 0); g.add(b); };
    if (kind === "water") { add(0.085, 0.17, 0.055, 0x4d5238); add(0.035, 0.035, 0.035, 0x20221b, 0, 0.1, 0); }
    else if (kind === "mag") { add(0.026, 0.11, 0.062, 0x24262a); add(0.026, 0.06, 0.056, 0x24262a, 0, -0.075, 0.012); }
    else add(0.07, 0.045, 0.05, 0xd9d3c4);                    // (a dressing)
    g.name = "npcwar-" + kind; g.visible = false;
    return g;
  }
  const _s = new V3(), _s2 = new V3();
  function inHand(m, left, kind) {
    const A = m._act, ch = m.char, key = "p_" + kind;
    let p = A[key];
    if (!p) { p = A[key] = prop(kind); const s = ch.sockets && (left ? ch.sockets.leftHand : ch.sockets.rightHand); if (!s) return; s.add(p); s.updateWorldMatrix(true, false); p.scale.setScalar(1 / (_s.setFromMatrixScale(s.matrixWorld).x || 1)); A.props.push(p); }
    p.visible = true; A.held = key;
  }
  /* HIS RIFLE, WHEN HE NEEDS BOTH HANDS: on his back by its sling, or on the ground at his side. */
  function stow(m, how) {
    const A = m._act, p = m._weaponProp, ch = m.char;
    if (A.gun === how && (!how || (A.gp && A.gp.p === p))) return;
    unstow(m);
    if (!how || !p || !p.parent) return;
    A.gun = how; A.gp = { p: p, parent: p.parent, pos: p.position.clone(), q: p.quaternion.clone(), s: p.scale.clone() };
    const to = how === "back" ? ch.body : ch.group;
    p.parent.updateWorldMatrix(true, false); to.updateWorldMatrix(true, false);
    const k = _s.setFromMatrixScale(p.parent.matrixWorld).x / (_s2.setFromMatrixScale(to.matrixWorld).x || 1);
    to.add(p); p.scale.multiplyScalar(k);
    // (the bore is -Z, the sights +Y)
    if (how === "back") { A1.set(0.42, 0.9, 0.06).normalize(); A2.set(0, 0, -1); A3.crossVectors(A2, A1).normalize(); A2.crossVectors(A1, A3); M1.makeBasis(A3, A2, A1); p.quaternion.setFromRotationMatrix(M1); p.position.set(-0.02, ch.parts.la.position.y - 0.28, -0.30); }
    else { p.rotation.set(0.02, Math.PI + 0.25, Math.PI / 2 - 0.12); p.position.set(-0.42, 0.05, -0.05); }
  }
  function unstow(m) {
    const A = m._act, G = A && A.gp;
    if (A) { A.gun = null; A.gp = null; }
    if (!G) return;
    if (m._weaponProp === G.p && G.p.parent) { G.parent.add(G.p); G.p.position.copy(G.pos); G.p.quaternion.copy(G.q); G.p.scale.copy(G.s); }
  }
  /* WHAT IS TIED STAYS TIED: a strap round the limb it was put on, a pad on the place it was packed. */
  function band(m, z) {
    const ch = m.char, P = ch.parts;
    if (!P || m._band === z) return;
    m._band = z;
    const R = R_(ch), lim = z === 4 ? P.la : z === 5 ? P.ra : R && z === 6 ? P[R.lf] : R && z === 7 ? P[R.rt] : null;
    if (!lim) return;
    const S = ch.skinSlots, L = S && (z < 6 ? S.arms : S.legs); let w = z < 6 ? 0.2 : 0.27, d = w;
    const g = L && L[0] && L[0].geometry; if (g) { if (!g.boundingBox) g.computeBoundingBox(); const B = g.boundingBox; if (B.max.x - B.min.x < 0.5) { w = Math.max(w, B.max.x - B.min.x); d = Math.max(d, B.max.z - B.min.z); } }
    w = Math.round(w * 50) / 50 + 0.03; d = Math.round(d * 50) / 50 + 0.03;
    const b = new THREE.Group(), y = -(R ? R.T / R.s : 0.46) * (z < 6 ? 0.42 : 0.40);
    b.add(new THREE.Mesh(CBZ.boxGeom(w, 0.055, d), CBZ.cmat(0x1d1f1c)));
    const bar = new THREE.Mesh(CBZ.boxGeom(0.022, 0.022, 0.15), CBZ.cmat(0x0f100f)); bar.position.set(0, 0.0, d / 2 + 0.015); bar.rotation.set(0, Math.PI / 2, 0.5); b.add(bar);
    b.position.y = y; b.name = "npcwar-band"; lim.add(b);
  }

  /* ------------------------------------------------------------ the sounds and the words */
  function snd(m, name, vol) { if (CBZ.warActing.mute || !m.pos) return; const c = CBZ.camera.position, d = Math.hypot(c.x - m.pos.x, c.z - m.pos.z); if (d < 40) try { CBZ.sfx(name, { dist: d, ghost: true, volume: vol }); } catch (e) {} }
  let saidAt = -9;
  function say(m, L, gap) {
    const now = CBZ.now || 0;
    if (CBZ.warActing.mute || !m || !m.group || !m.group.visible || !CBZ.speech || !CBZ.speech.say || now - saidAt < (gap == null ? 2600 : gap)) return;
    const c = CBZ.camera.position; if (Math.hypot(c.x - m.pos.x, c.z - m.pos.z) > 32) return;
    try { if (CBZ.speech.say(m, L[(m.row * 7 + (now | 0)) % L.length], { ear: 40, secs: 1.8, important: true }) !== false) saidAt = now; } catch (e) {}
  }
  // once at each beat of an act: true the first time t has passed it
  function beat(A, i, t, at) { if (t < at || (A.beats & (1 << i))) return false; A.beats |= 1 << i; return true; }

  /* ============================================================ THE ACTS
     (m, ch, R, r, t since it began, T how long it lasts or 0, o the other man or null) */
  const POSE = {};
  POSE[ACT.rest] = function (m, ch, R, r, t) {
    stow(m, "ground");
    const br = Math.sin(t * 1.5 + r) * 0.02;
    sit(ch, R, 0.34 + br, r);
    ch.neck.rotation.set(0.05 + 0.18 * Math.sin(t * 0.21 + r), 0.55 * Math.sin(t * 0.17 + r * 2), 0);
    up(ch);
    // the forearms over the knees, the hands hanging
    for (let i = 0; i < 2; i++) { const l = !i; knee(ch, R, l, A1); loc(ch, l ? 0.03 : -0.03, 0, 0.13, A2).sub(ch.group.position); A1.add(A2); A1.y += 0.02; hand(ch, l, A1); }
  };
  POSE[ACT.drink] = function (m, ch, R, r, t) {
    stow(m, "ground");
    const u = t % 9, out = ss(0.1, 0.8, u), raise = ss(1.0, 1.7, u) * (1 - ss(4.0, 4.7, u)), away = ss(5.9, 6.7, u), wipe = ss(4.7, 5.0, u) * (1 - ss(5.5, 5.9, u));
    const gulp = raise > 0.95 ? Math.max(0, Math.sin(t * 7)) * 0.05 : 0;
    sit(ch, R, 0.26 - 0.22 * raise, r);
    ch.neck.rotation.set(0.12 - 0.62 * raise + gulp, 0.25 * (1 - raise) * Math.sin(t * 0.3 + r), 0);
    up(ch);
    knee(ch, R, false, A1); loc(ch, -0.02, 0, 0.13, A2).sub(ch.group.position); A1.add(A2); A1.y += 0.02;
    if (wipe > 0) { on(ch, "jaw", A3); loc(ch, -0.02, 0.02, 0.05, A2).sub(ch.group.position); A3.add(A2); A1.lerp(A3, wipe); }
    hand(ch, false, A1);
    // the left hand: the belt, his mouth, his knee, the belt again
    on(ch, "hipL", A3); knee(ch, R, true, A1); A1.y += 0.05; on(ch, "jaw", A2); loc(ch, 0.02, 0.045, 0.115, A4).sub(ch.group.position); A2.add(A4);
    A3.lerp(A1, out * (1 - away)); A3.lerp(A2, raise);
    grip(m, true, out > 0.4 && away < 0.8 ? "grip" : "relaxed"); hand(ch, true, A3);
    if (out > 0.5 && away < 0.7) { inHand(m, true, "water"); const p = m._act.p_water; if (p) p.rotation.set(-0.3 - 1.5 * raise, 0, 0); } else if (m._act.p_water) m._act.p_water.visible = false;
  };
  POSE[ACT.stare] = function (m, ch, R, r, t) {
    stow(m, "ground");
    const u = (t + hash(r, 5) * 9) % 17, face = ss(6, 7.4, u) * (1 - ss(12, 13.5, u)), rock = Math.sin(t * 0.9 + r) * 0.025;
    sit(ch, R, 0.5 + rock + 0.12 * face, r, true);
    ch.neck.rotation.set(0.30 + 0.28 * face, 0.06 * Math.sin(t * 0.31), 0.05);
    up(ch);
    for (let i = 0; i < 2; i++) {
      const l = !i; knee(ch, R, l, A1); loc(ch, l ? -0.05 : 0.05, -0.03, 0.12, A2).sub(ch.group.position); A1.add(A2);
      // (now and then his face goes into his hands)
      if (face > 0) { on(ch, "jaw", A3); loc(ch, l ? 0.05 : -0.05, 0.07, 0.09, A2).sub(ch.group.position); A3.add(A2); A1.lerp(A3, face); }
      hand(ch, l, A1);
    }
  };
  // seen to, and out of it: back on one arm, the other hand on the place
  POSE[ACT.prop] = function (m, ch, R, r, t, T, o, C) {
    const z = C.hz[r], legHurt = z >= 6, br = Math.sin(t * 2.1 + r) * 0.02, armL = z !== 4;      // (the arm he leans on is the one that works)
    trunk(ch, R, 0.115, -0.50 + br, 0, armL ? 0.06 : -0.06);
    leg(ch, R, true, z === 7 ? 0.40 : 0.62, R.ha + 0.015, 0.12); leg(ch, R, false, z === 6 ? 0.40 : legHurt ? 0.62 : 0.52, R.ha + 0.015, 0.12);
    ch.neck.rotation.set(0.42 + 0.16 * Math.sin(t * 0.37 + r), 0.3 * Math.sin(t * 0.23 + r), 0.08);
    up(ch);
    loc(ch, armL ? 0.24 : -0.24, 0.03, -0.42, A1); hand(ch, armL, A1); grip(m, armL, "open");
    hole(ch, z, A1); hand(ch, !armL, A1); grip(m, !armL, "open");
  };
  /* HE TIES IT OFF HIMSELF. The strap out of its pouch, round the limb, pulled
     (twice, with his back in it), the bar turned till it stops, tucked. */
  POSE[ACT.tq] = function (m, ch, R, r, t, T, o, C) {
    const z = m._act.v || 2, u = T > 0 ? t / T : 0.5, low = C.down[r] === 1 || C.post[r] === 2, legW = z >= 6, left = z === 4 || z === 6;
    if (m.armed) stow(m, "ground");
    const pull = ss(0.30, 0.34, u) * (1 - ss(0.36, 0.40, u)) + ss(0.42, 0.46, u) * (1 - ss(0.49, 0.53, u)), turn = ss(0.55, 0.60, u) * (1 - ss(0.88, 0.94, u)), done = ss(0.93, 1, u), hurt = (pull + turn * 0.5) * Math.sin(t * 23) * 0.012;
    const lean = (low ? -0.42 : legW ? 0.42 : 0.18) + (low ? 0.10 : -0.16) * pull - 0.25 * done + hurt;
    trunk(ch, R, 0.115, lean, (left ? 1 : -1) * 0.10, 0);
    // the hurt leg drawn up to him, the other out flat and pushing
    leg(ch, R, true, z === 6 ? 0.36 : 0.60, R.ha + 0.01, z === 6 ? 0.05 : 0.18); leg(ch, R, false, z === 7 ? 0.36 : 0.60, R.ha + 0.01, z === 7 ? 0.05 : 0.18);
    ch.neck.rotation.set((low ? 0.75 : 0.42) - 0.75 * pull * (low ? 0.6 : 1) + 0.1 * done, (legW ? 0 : left ? 0.55 : -0.55) * (1 - done), 0);
    up(ch);
    // the place: the upper third of the limb, by its bones, not the hole
    const top = legW ? ch.parts[z === 6 ? R.lf : R.rt] : z === 4 ? ch.parts.la : z === 5 ? ch.parts.ra : null;
    if (top) { top.getWorldPosition(A4); (legW ? ch.low[z === 6 ? R.lf : R.rt] : z === 4 ? ch.low.la : ch.low.ra).getWorldPosition(A3); A4.lerp(A3, 0.42); } else hole(ch, z, A4);
    if (z === 4 || z === 5) {
      // his arm: held in against him; the other hand does it all, his teeth on the end of the strap
      const l = z === 4; arm(ch, l, -0.42, 0.10, -1.35, 0.3); ch.parts.la.updateWorldMatrix(true, true); ch.parts.ra.updateWorldMatrix(true, true);
      (l ? ch.parts.la : ch.parts.ra).getWorldPosition(A4); (l ? ch.low.la : ch.low.ra).getWorldPosition(A3); A4.lerp(A3, 0.42);
      ch.neck.rotation.z = (l ? -0.25 : 0.25) * pull;
      on(ch, l ? "waistR" : "waistL", A1);
      A1.lerp(A4, ss(0.13, 0.24, u)); if (pull > 0) { on(ch, "jaw", A2); A1.lerp(A2, 0.55 * pull); }
      const w = t * 5.2; A1.y += Math.sin(w) * 0.035 * turn; loc(ch, 0, 0, 0.05 + Math.cos(w) * 0.035 * turn, A2).sub(ch.group.position); A1.add(A2);
      hand(ch, !l, A1); grip(m, !l, "grip");
    } else {
      // both hands: one holds, one works
      for (let i = 0; i < 2; i++) {
        const l = !i, near = l === left;
        on(ch, l ? "waistL" : "waistR", A1);
        A2.copy(A4); loc(ch, (l ? 0.045 : -0.045), 0.05, 0.02, A3).sub(ch.group.position); A2.add(A3);
        A1.lerp(A2, near ? ss(0.02, 0.10, u) : ss(0.13, 0.25, u));                     // (the near hand is clamped on it from the first)
        const wrap = ss(0.2, 0.24, u) * (1 - ss(0.29, 0.31, u));
        A1.y += Math.sin(t * 7 + i * 3.1) * 0.05 * wrap;
        if (!near) { A1.y += 0.17 * pull; loc(ch, l ? 0.10 : -0.10, 0, -0.05, A3).sub(ch.group.position); A1.addScaledVector(A3, pull); const w = t * 5.2; A1.y += Math.sin(w) * 0.04 * turn; loc(ch, 0, 0, Math.cos(w) * 0.04, A3).sub(ch.group.position); A1.addScaledVector(A3, turn); }
        if (done > 0 && !near) { loc(ch, l ? 0.30 : -0.30, 0.03, low ? -0.38 : -0.25, A3); A1.lerp(A3, done); }
        hand(ch, l, A1); grip(m, l, done > 0.5 ? "open" : "grip");
      }
    }
    if (beat(m._act, 0, u, 0.14)) snd(m, "cloth", 0.5);
    if (beat(m._act, 1, u, 0.33)) snd(m, "cloth", 0.7);
    if (beat(m._act, 2, u, 0.56)) snd(m, "click", 0.35);
    if (u > 0.3) band(m, z);
  };
  /* FACE DOWN. The rifle under his hand, the other arm over the back of his
     neck; he shakes. When he is got hold of his whole back moves with it, and
     then his head comes up and he looks at who it is. */
  POSE[ACT.frozen] = function (m, ch, R, r, t, T, o, C) {
    const A = m._act, h = C.actO[r], he = h >= 0 && C.act[h] === ACT.rouse && C.actE[h] > 0 ? MS.t() - C.actT[h] : -1, shake = he >= 0 ? ss(0.35, 0.6, he) * (1 - ss(1.7, 2.0, he)) : 0, look = he >= 0 ? ss(1.7, 2.3, he) : 0;
    const tr = Math.sin(t * 34 + r) * 0.007 + Math.sin(t * 27) * 0.005, b = ch.body.rotation;
    b.z += tr + Math.sin(t * 19) * 0.07 * shake; b.y += Math.sin(t * 19 + 0.6) * 0.09 * shake;
    ch.neck.rotation.set(lerp(0.22, -0.55, look), lerp(0.1, C.actV[r] ? -0.8 : 0.8, look), tr * 2);
    up(ch);
    if (on(ch, "nape", A1)) { on(ch, "headCenter", A2); A1.lerp(A2, 0.35); A1.y += 0.10; if (look > 0) { loc(ch, 0.30, 0.04, 0.55, A2); A1.lerp(A2, look); } hand(ch, true, A1); grip(m, true, "open"); }
    void A;
  };
  POSE[ACT.rouse] = function (m, ch, R, r, t, T, o) {
    if (!T || !o || !o.char) return;                        // (on his way there: the animator's)
    const shake = ss(0.35, 0.6, t) * (1 - ss(1.7, 2.0, t)), let_ = ss(2.05, 2.4, t);
    kneel(ch, R, 0.72 + Math.sin(t * 19) * 0.03 * shake, 0);
    ch.neck.rotation.set(0.35, 0.1, Math.sin(t * 19) * 0.04 * shake);
    up(ch); on(o.char, "backCollar", A1);
    A1.y += 0.04 + Math.sin(t * 19) * 0.03 * shake;
    loc(ch, 0.26, 0.42, 0.24, A2); A1.lerp(A2, Math.max(1 - ss(0, 0.35, t), let_ * 0.8));
    hand(ch, true, A1); grip(m, true, t > 0.3 && let_ < 0.5 ? "grip" : "open"); ground(m, A1);
    if (beat(m._act, 0, t, 0.35)) { snd(m, "cloth", 0.7); say(m, ["Come on! On your feet!", "Look at me! We're moving!", "Get up! I'm right here!", "You can't stay here! Move!"], 0); }
  };
  /* THE MAN WHO HAS COME TO HIM. His weight goes onto the wound first; then the
     strap or the dressing goes round it, pulled off to the side each turn; then
     it is tied and his hand stays on the man a moment. */
  POSE[AIDER] = function (m, ch, R, r, t, T, o, C) {
    const u = T > 0 ? clamp(t / T, 0, 1) : 0, p = C.aidOn[r], z = p >= 0 ? C.hz[p] : 2;
    if (m.armed) stow(m, "back");
    const press = 1 - ss(0.40, 0.46, u), wrap = ss(0.44, 0.50, u) * (1 - ss(0.84, 0.88, u)), tie = ss(0.86, 0.90, u), pump = Math.sin(t * 5.4) * 0.03 * press, roll = 1 - ss(0.5, 1.1, t);
    trunk(ch, R, R.T * 0.96 + 0.03, 0.80 + pump * 1.2 - 0.12 * wrap, 0.04 * Math.sin(t * 2.6) * wrap); shin(ch, R, true, 0.02, 0.10); shin(ch, R, false, 0.10, 0.10);
    ch.neck.rotation.set(0.42 - 0.55 * ss(0.62, 0.65, u) * (1 - ss(0.70, 0.73, u)), 0.5 * ss(0.62, 0.65, u) * (1 - ss(0.70, 0.73, u)), 0);      // (he looks up once, to see what is coming)
    up(ch);
    if (!o || !o.char || !hole(o.char, z, A4)) { loc(ch, 0, 0.18, 0.42, A4); }
    // (rolled onto his back by the shoulder and the hip before anything else)
    for (let i = 0; i < 2; i++) {
      const l = !i, sd = l ? 1 : -1; A1.copy(A4); loc(ch, sd * 0.035, 0.05 + pump, -0.02, A2).sub(ch.group.position); A1.add(A2);
      if (wrap > 0) { const w = t * 3.1 + (l ? 0 : Math.PI); A1.y += (0.03 + 0.05 * Math.sin(w)) * wrap; loc(ch, sd * (0.05 + 0.09 * Math.max(0, Math.cos(w))), 0, 0, A2).sub(ch.group.position); A1.addScaledVector(A2, wrap); }
      if (tie > 0 && l && o && o.char && on(o.char, "chest", A2)) { A2.y += 0.05; A1.lerp(A2, tie); }
      if (roll > 0 && o && o.char) { on(o.char, l ? "shoulderTopR" : "waistR", A2); A1.lerp(A2, roll); }
      hand(ch, l, A1); grip(m, l, wrap > 0.4 && tie < 0.3 ? "grip" : "open");
      if (l) A3.copy(A1);
    }
    ground(m, A4, 0.8);
    if (wrap > 0.5 && !l_(m)) inHand(m, false, "pad"); else if (m._act.p_pad) m._act.p_pad.visible = false;
    if (beat(m._act, 0, t, 0.6)) say(m, ["I've got you.", "Stay with me!", "Look at me. You're all right.", "Hold still. Hold still."], 1200);
    if (beat(m._act, 1, u, 0.47) || beat(m._act, 2, u, 0.62) || beat(m._act, 3, u, 0.86)) snd(m, "cloth", 0.6);
    if (u > 0.75 && o && o.puppet) band(o, z);
  };
  function l_(m) { return !m.char.sockets; }
  POSE[PATIENT] = function (m, ch, R, r, t, T, o, C) {
    const u = T > 0 ? clamp(t / T, 0, 1) : 0, z = C.hz[r], pain = (1 - ss(0.5, 1, u)) * (0.6 + 0.4 * Math.sin(t * 1.7 + r)), w = Math.sin(t * 5.4) * 0.03 * pain;
    trunk(ch, R, 0.115 + 0.02 * pain, -1.36 + 0.05 * pain + w, 0.05 * Math.sin(t * 1.1) * pain, 0);
    const kick = 0.10 * pain * Math.sin(t * 2.3 + r);
    leg(ch, R, true, z === 6 ? 0.60 : 0.42 + kick, R.ha + 0.02 + Math.max(0, kick) * 0.4, 0.14); leg(ch, R, false, z === 7 ? 0.60 : 0.56 - kick, R.ha + 0.02 + Math.max(0, -kick) * 0.4, 0.14);
    ch.neck.rotation.set(0.10 + 0.25 * pain, 0.45 * Math.sin(t * 0.8 + r), 0.1);
    up(ch);
    // one hand in the dirt, the other has hold of the man who came
    const l = z !== 4 && z !== 6;
    if (o && o.char && on(o.char, l ? "forearmR" : "forearmL", A1)) { hand(ch, l, A1, 0.95); grip(m, l, "grip"); }
    loc(ch, l ? -0.40 : 0.40, 0.04, -0.30 + 0.06 * Math.sin(t * 1.3), A1); hand(ch, !l, A1); grip(m, !l, "open");
  };
  // left on his back, seen to: he breathes, and looks at the sky
  POSE[SUPINE] = function (m, ch, R, r, t, T, o, C) {
    const z = C.hz[r], b = Math.sin(t * 1.9 + r) * 0.012;
    trunk(ch, R, 0.115, -1.40 + b, 0, 0);
    leg(ch, R, true, z === 6 ? 0.60 : 0.46, R.ha + 0.02, 0.14); leg(ch, R, false, 0.58, R.ha + 0.02, 0.20);
    ch.neck.rotation.set(0.12, 0.5 * Math.sin(t * 0.16 + r * 1.7), 0.05);
    up(ch);
    const l = z !== 4; hole(ch, z, A1); hand(ch, l, A1); grip(m, l, "open");
    arm(ch, !l, 0.15, 0.42, -0.35); grip(m, !l, "relaxed");
  };
  /* DRAGGED BY THE BACK OF HIS VEST: his head and shoulders off the ground, his heels cutting two lines */
  POSE[DRAGGED] = function (m, ch, R, r, t) {
    const j = Math.sin(t * 6.2);
    trunk(ch, R, 0.115, -1.02 + 0.03 * j, 0.05 * j, 0.04 * Math.sin(t * 3.1));
    leg(ch, R, true, 0.60, R.ha + 0.01, 0.10); leg(ch, R, false, 0.57, R.ha + 0.015, 0.22);
    ch.neck.rotation.set(0.42 + 0.05 * j, 0.25 * Math.sin(t * 1.4), 0.2);
    arm(ch, true, 0.55, 0.42, -0.25); arm(ch, false, 0.30, 0.55, -0.45);
    up(ch);
  };
  POSE[DRAGGER] = function (m, ch, R, r, t, T, o) {
    const b = ch.body.rotation, j = Math.sin(t * 6.2);
    trunk(ch, R, R.hip + (R.model ? R.model.position.y : 0) - 0.05, Math.max(b.x, 0) + 0.52 + 0.05 * j, 0.42, 0);
    ch.neck.rotation.set(-0.35, -0.5 - 0.5 * ss(0.4, 0.6, Math.sin(t * 0.9)), 0);
    up(ch);
    if (o && o.char && on(o.char, "backCollar", A1)) { hand(ch, true, A1); grip(m, true, "grip"); }
    if (beat(m._act, 0, t, 0.1)) snd(m, "cloth", 0.8);
  };
  /* ACROSS HIS SHOULDER. Down on a knee over him, both arms under him, the
     heave (his legs do it, not his back), a step to catch the weight, and he
     stands up into the walk with the man's belly on his left shoulder, one arm
     round the backs of his knees and his rifle in the other hand. */
  function loadK(A, t, T) { return A.k === ACT.lift ? ss(0.38, 0.86, t / (T || 2.4)) : A.k === ACT.set ? 1 - ss(0.12, 0.66, t / (T || 1.7)) : 1; }
  function bearer(m, ch, R, r, t, T, o) {
    const A = m._act, k = loadK(A, t, T), u = T > 0 ? t / T : 1, walk = A.k === ACT.carry;
    if (!walk) {
      const down = A.k === ACT.lift ? 1 - ss(0.52, 0.95, u) : ss(0.05, 0.5, u) * (1 - ss(0.8, 1, u) * 0.6), h = lerp(R.hip - 0.03, R.T * 0.985 + 0.03, down);
      trunk(ch, R, h, lerp(0.22, 0.95 - 0.35 * k, down), 0, -0.05 * k);
      if (down > 0.75) { shin(ch, R, true, 0.06, 0.05); leg(ch, R, false, 0.30, R.ha, 0.14); }
      else { leg(ch, R, true, -0.16 * down, R.ha + 0.05 * down, 0.08); leg(ch, R, false, 0.22 * down + 0.05, R.ha, 0.12); }
      ch.neck.rotation.set(lerp(-0.1, 0.35, down), 0, 0);
    } else {
      const s = Math.sin(ch.phase || 0);
      trunk(ch, R, R.hip + (R.model ? R.model.position.y : 0) - 0.03, 0.24, 0.04 * s, -0.07 + 0.03 * s);
      ch.neck.rotation.set(-0.12, -0.12, 0.05);
    }
    if (beat(A, 0, u, A.k === ACT.lift ? 0.4 : 0.05)) snd(m, "cloth", 0.8);
    if (A.k === ACT.set && beat(A, 1, u, 0.6)) snd(m, "thud", 0.35);
    up(ch);
  }
  POSE[ACT.lift] = POSE[ACT.carry] = POSE[ACT.set] = bearer;
  // after the man on him has been put where he is: the arm round his legs (both under him, on the way up)
  function bearerHands(m, o) {
    const ch = m.char, A = m._act, t = A.t, T = A.T, k = loadK(A, t, T);
    if (!o || !o.char) return;
    up(o.char); ch.body.updateWorldMatrix(true, false);
    on(o.char, "thighBackL", A1); on(o.char, "thighBackR", A2); A1.lerp(A2, 0.5); loc(ch, 0, 0, 0.05, A2).sub(ch.group.position); A1.add(A2);
    if (k < 1) { on(o.char, "waistL", A2); A2.lerp(A1, k); A1.copy(A2); }
    hand(ch, true, A1); grip(m, true, "grip");
    if (k < 0.85) { on(o.char, "ribsR", A1); A1.y -= 0.04; hand(ch, false, A1, 1 - ss(0.6, 0.85, k)); }
  }
  POSE[ACT.carried] = function (m, ch, R, r, t, T, o, C) {
    // (o: the man under him, posed already this frame)
    if (!o || !o.char || !o._act) return;
    const B = o._act, k = loadK(B, B.t, B.T), g = m.group, og = o.group, sway = Math.sin((o.char.phase || 0)) * 0.04;
    trunk(ch, R, lerp(0.115, R.hip, k), lerp(-1.36, 1.95 + sway, k), 0, 0);
    if (k < 0.5) { leg(ch, R, true, 0.55, R.ha + 0.02, 0.12); leg(ch, R, false, 0.50, R.ha + 0.02, 0.12); }
    else { const p = ch.parts, l = ch.low; [R.lf, R.rt].forEach(function (q, i) { p[q].rotation.set(-0.30 + 0.05 * i + sway, 0, (i ? -1 : 1) * 0.06); p[q].scale.y = 1; l[q].rotation.set(0.62 - 0.08 * i, 0, 0); const f = p[q].userData.foot; if (f) f.rotation.set(0.5, 0, 0); }); }
    ch.neck.rotation.set(0.5 * k + 0.1, 0.2, 0.1);
    // where he is: from the ground beside him, up and over, with his hips on the shoulder
    og.updateMatrixWorld(true);
    (o.char.parts.la).getWorldPosition(A1);
    const yaw = og.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw);
    A1.y += 0.10; A1.x += fx * 0.03; A1.z += fz * 0.03;
    g.rotation.order = "YXZ";
    const lift = Math.sin(Math.PI * k) * 0.10, A = m._act, set = B.k === ACT.set, y0 = set ? yaw + Math.PI / 2 + A.yT : m.yaw + A.yo;
    // (where he lay; or where he is being put, which is where the core will have him: a stride ahead, across)
    const x0 = set ? og.position.x + fx * 0.7 : A.g[0], z0 = set ? og.position.z + fz * 0.7 : A.g[2], y1 = A.g[1];
    g.position.set(lerp(x0, A1.x, k), lerp(y1, A1.y - R.hip, k) + lift, lerp(z0, A1.z, k));
    let dy = yaw + Math.PI - y0; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    g.rotation.set(0, y0 + dy * ss(0, 0.6, k), 0);
    // his arms hang straight down, whichever way up he is
    const a = -ch.body.rotation.x * k; arm(ch, true, a + 0.10 + sway * 2, 0.10, -0.15); arm(ch, false, a - 0.05 - sway * 2, 0.12, -0.22);
    up(ch);
  };
  /* ------------------------------------------------------------ PUTTING HIS HANDS UP, and after */
  // both hands on the back of his head
  function headHands(m, ch, wob) { on(ch, "headCenter", A3); for (let i = 0; i < 2; i++) { const l = !i; A1.copy(A3); loc(ch, l ? 0.055 : -0.055, 0.055 + wob, -0.085, A2).sub(ch.group.position); A1.add(A2); hand(ch, l, A1); grip(m, l, "open"); } }
  POSE[ACT.yield] = function (m, ch, R, r, t, T, o, C) {
    void C;
    // (the arms are the rig's own hands-up; he keeps his eyes on the muzzle, and his knees are not steady)
    ch.neck.rotation.y += 0.05 * Math.sin(t * 1.3 + r);
    if (beat(m._act, 0, t, 0.3)) say(m, ["Don't shoot! Don't shoot!", "I surrender!", "Okay! Okay! I'm done!"], 0);
  };
  POSE[ACT.kneel] = function (m, ch, R, r, t) {
    const b = Math.sin(t * 2.4 + r) * 0.015;
    trunk(ch, R, R.T * 0.985 + 0.03, 0.04 + b, 0, 0); shin(ch, R, true, 0.02, 0.07); shin(ch, R, false, 0.02, 0.07);
    ch.neck.rotation.set(0.28, 0.10 * Math.sin(t * 0.9 + r), 0);
    up(ch); headHands(m, ch, b);
  };
  POSE[ACT.marched] = function (m, ch, R, r, t) { ch.body.rotation.x += 0.07; ch.neck.rotation.set(0.30, 0.12 * Math.sin(t * 0.6 + r), 0); up(ch); headHands(m, ch, 0); };
  POSE[ACT.seated] = function (m, ch, R, r, t, T, o, C) {
    const down = ss(6, 9, t);                                  // (after a while nobody minds where his hands are)
    sit(ch, R, 0.28 + 0.14 * down + Math.sin(t * 1.3 + r) * 0.015, r, true);
    ch.neck.rotation.set(0.32 + 0.12 * down, 0.35 * Math.sin(t * 0.19 + r) * down, 0);
    up(ch); headHands(m, ch, 0);
    if (down > 0) for (let i = 0; i < 2; i++) { const l = !i; knee(ch, R, l, A1); loc(ch, l ? -0.06 : 0.06, 0.02, 0.06, A2).sub(ch.group.position); A1.add(A2); hand(ch, l, A1, down); }
    void C;
  };
  POSE[ACT.cover] = POSE[ACT.guard] = function (m, ch, R, r, t, T, o, C) {
    const p = C.actO[r], a = p >= 0 ? C.act[p] : 0;
    if (a === ACT.yield && beat(m._act, 0, t, 0.4)) say(m, ["Hands! Let me see your hands!", "Drop it! Drop it!", "Hands up! Don't move!"], 0);
    if (a === ACT.yield && beat(m._act, 1, t, 3.6)) say(m, ["On your knees!", "Get down! Knees!"], 0);
    if (a === ACT.marched && beat(m._act, 2, t, 0.8)) say(m, ["Up. Walk.", "Move. That way."], 0);
    if (a === ACT.seated && beat(m._act, 3, t, 0.5)) say(m, ["Sit. Stay there."], 0);
  };
  /* HE IS SEARCHED: from behind, both hands down both sides, ribs, belt, pockets, legs, a pat and a squeeze at each */
  const FEEL = [["ribsL", "ribsR"], ["waistL", "waistR"], ["pocketL", "pocketR"], ["thighL", "thighR"]];
  POSE[ACT.search] = function (m, ch, R, r, t, T, o) {
    stow(m, "back");
    if (!T || !o || !o.char) return;
    const u = clamp(t / T, 0, 0.999), q = Math.max(0, (u - 0.08) / 0.84) * FEEL.length, i0 = Math.min(FEEL.length - 1, q | 0), f = q - i0, in_ = ss(0, 0.10, u) * (1 - ss(0.92, 1, u));
    trunk(ch, R, R.hip - 0.10 - 0.05 * q / 4, 0.62 + 0.09 * q, 0, 0);
    leg(ch, R, true, 0.16, R.ha, 0.12); leg(ch, R, false, -0.16, R.ha + 0.02, 0.12);
    ch.neck.rotation.set(0.12, 0.2 * Math.sin(t * 1.6), 0);
    up(ch);
    for (let i = 0; i < 2; i++) {
      const l = !i; on(o.char, FEEL[i0][i], A1);
      if (i0 + 1 < FEEL.length && f > 0.72) { on(o.char, FEEL[i0 + 1][i], A2); A1.lerp(A2, ss(0.72, 1, f)); }
      const pat = Math.max(0, Math.sin(f * Math.PI * 4)) * 0.035 * (f < 0.72 ? 1 : 0);
      loc(ch, (l ? 1 : -1) * (0.035 + pat), 0, -0.02, A2).sub(ch.group.position); A1.add(A2);
      loc(ch, l ? 0.24 : -0.24, 0.72, 0.26, A2); A2.lerp(A1, in_);
      hand(ch, l, A2); grip(m, l, "open");
    }
    const n = (q * 2) | 0; if (n !== m._act.n) { m._act.n = n; snd(m, "cloth", 0.4); }
  };
  POSE[ACT.walk] = function (m, ch, R, r, t, T, o, C) {
    const z = C.hz[r], l = z !== 4;                              // (the hand that holds it)
    ch.body.rotation.x += 0.16; ch.neck.rotation.set(0.24, 0.1 * Math.sin(t * 0.7), z === 5 ? 0.08 : -0.08);
    if (z === 4 || z === 5) arm(ch, !l, -0.55, 0.05, -1.45, 0.35);
    up(ch); hole(ch, z, A1); hand(ch, l, A1); grip(m, l, "open");
  };
  /* ------------------------------------------------------------ THE HAND SIGNALS: his left arm, whole, so the last man sees it */
  POSE[ACT.sign] = function (m, ch, R, r, t, T) {
    const k = m._act.v, u = T > 0 ? t / T : 0, w = ss(0, 0.22, u) * (1 - ss(0.82, 1, u)), P = ch.parts.la, L = ch.low.la;
    let x = -2.9, z = 0.2, e = -0.1, by = 0, ny = 0;
    if (k === SIGN.go) { const c = ss(0.34, 0.46, u) - ss(0.52, 0.60, u) + ss(0.64, 0.76, u); x = lerp(-3.0, -1.45, c); e = -0.15; ny = 0.7 * (1 - ss(0.3, 0.42, u)); }
    else if (k === SIGN.down) { const c = 0.5 - 0.5 * Math.cos(u * Math.PI * 6); x = -0.75 - 0.35 * c; z = 1.1; e = -0.1; ny = 0.6; }
    else if (k === SIGN.left) { x = -1.35; z = 1.45; ny = 0.9 * (0.5 + 0.5 * Math.sin(u * 9)); by = 0.25; }
    else if (k === SIGN.right) { x = -1.55; z = -0.95; e = -0.25; ny = -0.8; by = -0.45; }
    else if (k === SIGN.back) { const c = ss(0.3, 0.44, u) - ss(0.5, 0.6, u) + ss(0.62, 0.76, u); x = lerp(-2.7, -0.6, c); z = 0.55; e = lerp(-0.5, -1.7, c); ny = 0.9; by = 0.35; }
    else if (k === SIGN.there) { x = -1.55; z = 0.05; e = -0.05 - 0.12 * Math.max(0, Math.sin(u * 14)); ny = 0.55 * ss(0.5, 0.6, u) * (1 - ss(0.72, 0.8, u)); }
    const y0 = ch.body.rotation.y; ch.body.rotation.y = y0 + by * w;
    P.rotation.set(lerp(P.rotation.x, x, w), lerp(P.rotation.y, 0, w), lerp(P.rotation.z, z, w)); if (L) L.rotation.set(lerp(L.rotation.x, e, w), 0, 0);
    ch.neck.rotation.y = lerp(ch.neck.rotation.y, ny, w);
    grip(m, true, k === SIGN.there ? "point" : "open");
    if (beat(m._act, 0, u, 0.25)) say(m, k === SIGN.go ? ["Moving! Go!", "On me! Go!"] : k === SIGN.back ? ["Fall back! Fall back!", "Back! Get back!"] : k === SIGN.there ? ["Contact! There!", "There! In front!"] : k === SIGN.down ? ["Hold here! Get down!"] : k === SIGN.left ? ["Left! Go left!"] : ["Right! Go right!"], 1500);
  };
  /* IT HAS STOPPED. He looks at it, hits the magazine home from underneath, pulls the
     handle back and lets it go; or strips the magazine out and starts again. */
  POSE[ACT.jam] = function (m, ch, R, r, t, T, o, C) {
    const u = T > 0 ? t / T : 0, full = m._act.v === 2, s = ch.sockets && ch.sockets.rightHand;
    if (!s) return;
    if (full && beat(m._act, 5, u, 0)) try { CBZ.soldier.reload(ch, { dur: T * 0.6 }); } catch (e) {}
    const k = full ? clamp((u - 0.58) / 0.42, 0, 1) : u;
    if (full && k <= 0) return;
    const env = ss(0, 0.1, k) * (1 - ss(0.92, 1, k));
    ch.parts.ra.rotation.x -= 0.18 * env; ch.neck.rotation.x = lerp(ch.neck.rotation.x, 0.42, env);
    up(ch);
    A4.setFromMatrixPosition(s.matrixWorld); const e = ch.body.matrixWorld.elements, n = 1 / (Math.hypot(e[8], e[9], e[10]) || 1);
    const tap = ss(0.20, 0.28, k) * (1 - ss(0.28, 0.36, k)), to = ss(0.38, 0.52, k), rack = ss(0.55, 0.66, k) * (1 - ss(0.70, 0.74, k));
    // under the magazine, then the handle at the top rear
    A1.set(A4.x + (e[8] * 0.11 - e[4] * (0.24 - 0.09 * tap)) * n, A4.y + (e[9] * 0.11 - e[5] * (0.24 - 0.09 * tap)) * n, A4.z + (e[10] * 0.11 - e[6] * (0.24 - 0.09 * tap)) * n);
    A2.set(A4.x + (e[4] * 0.12 - e[8] * (0.05 + 0.11 * rack)) * n, A4.y + (e[5] * 0.12 - e[9] * (0.05 + 0.11 * rack)) * n, A4.z + (e[6] * 0.12 - e[10] * (0.05 + 0.11 * rack)) * n);
    A1.lerp(A2, to); hand(ch, true, A1, env); grip(m, true, to > 0.5 ? "grip" : "open");
    if (beat(m._act, 0, t, 0.02)) { snd(m, "empty", 0.6); say(m, ["Stoppage!", "It's jammed!"], 1500); }
    if (beat(m._act, 1, k, 0.28)) snd(m, "click", 0.7);
    if (beat(m._act, 2, k, 0.62)) snd(m, "rack", 0.7);
    void C;
  };
  /* TWO MAGAZINES OFF A MATE, or whatever a dead man had left */
  POSE[ACT.take] = function (m, ch, R, r, t, T, o, C) {
    if (!T && m._act.v !== 3) return;
    const mate = m._act.v !== 2, p = C.actO[r], u = (t % 1.7) / 1.7, get = ss(0.05, 0.35, u) * (1 - ss(0.45, 0.80, u));
    if (!mate) kneel(ch, R, 0.74, 0); else ch.body.rotation.x += 0.12;
    ch.neck.rotation.set(0.32 * (mate ? 0.5 : 1), 0, 0);
    up(ch);
    if (mate && o && o.char) { on(o.char, "chest", A1); on(ch, "chest", A2); A1.lerp(A2, 0.45); A1.y -= 0.05; }
    else if (o && o.char && on(o.char, u < 0.5 && ((t / 1.7) | 0) % 2 ? "liver" : "chestL", A1)) A1.y += 0.04;
    else A1.set(C.x[p], C.y[p] + 0.22, C.z[p]);
    on(ch, "waistL", A2); loc(ch, 0.02, 0.02, 0.05, A3).sub(ch.group.position); A2.add(A3);
    const at = A2.lerp(A1, get); hand(ch, true, at); grip(m, true, get > 0.6 || u > 0.4 ? "grip" : "open"); if (!mate) ground(m, A1);
    if (u > 0.38 && u < 0.84) inHand(m, true, "mag"); else if (m._act.p_mag) m._act.p_mag.visible = false;
    const n = (t / 1.7) | 0; if (n !== m._act.n && u > 0.8) { m._act.n = n; snd(m, "click", 0.35); }
    if (beat(m._act, 0, t, 0.1) && mate) say(m, ["I'm out! Give me a mag!", "Need ammo!", "Last mag!"], 800);
  };
  POSE[ACT.give] = function (m, ch, R, r, t, T, o) {
    const u = (t % 1.7) / 1.7, out = ss(0.02, 0.32, u) * (1 - ss(0.50, 0.75, u));
    ch.body.rotation.y += 0.12 * out; up(ch);
    on(ch, "waistL", A2); if (o && o.char) { on(o.char, "chest", A1); on(ch, "chest", A3); A1.lerp(A3, 0.55); } else loc(ch, 0.05, 0.95, 0.45, A1);
    A2.lerp(A1, out); hand(ch, true, A2); grip(m, true, "grip");
    if (u > 0.08 && u < 0.46) inHand(m, true, "mag"); else if (m._act.p_mag) m._act.p_mag.visible = false;
  };
  /* ------------------------------------------------------------ AFTER: a hand on a neck, on a shoulder */
  POSE[ACT.check] = function (m, ch, R, r, t, T, o, C) {
    if (!T) return;
    const u = t / T, p = C.actO[r], in_ = ss(0.05, 0.25, u) * (1 - ss(0.62, 0.78, u)), no = ss(0.66, 0.72, u) * (1 - ss(0.92, 1, u));
    kneel(ch, R, 0.80 - 0.25 * ss(0.62, 0.8, u), 0);
    ch.neck.rotation.set(0.34, 0.26 * Math.sin(t * 6.5) * no * 0.6, 0.12 * in_);
    up(ch);
    if (!(o && o.char && on(o.char, "neckSideL", A1))) A1.set(C.x[p], C.y[p] + 0.18, C.z[p]);
    knee(ch, R, false, A2); A2.y += 0.06; loc(ch, 0.03, 0, 0.06, A3).sub(ch.group.position); A2.add(A3);
    A2.lerp(A1, in_); hand(ch, true, A2); grip(m, true, "open"); if (in_ > 0.2) ground(m, A1);
  };
  POSE[ACT.count] = function (m, ch, R, r, t, T, o, C) {
    if (!T) return;
    const u = t / T, in_ = ss(0.05, 0.30, u) * (1 - ss(0.72, 0.95, u)), low = o && (C.post[C.actO[r]] > 0 || C.down[C.actO[r]]);
    if (low) kneel(ch, R, 0.42, 0); else ch.body.rotation.x += 0.05;
    ch.neck.rotation.set(low ? 0.2 : 0.06, 0, 0); ch.neck.rotation.x += 0.13 * Math.max(0, Math.sin(t * 5)) * ss(0.45, 0.5, u) * (1 - ss(0.75, 0.8, u));
    up(ch);
    if (o && o.char) { on(o.char, "shoulderTopR", A1); on(o.char, "shoulderTopL", A2); const s = ch.group.position; if (A2.distanceToSquared(s) < A1.distanceToSquared(s)) A1.copy(A2); A1.y += 0.03; loc(ch, 0.22, 0.55, 0.20, A3); A3.lerp(A1, in_); hand(ch, true, A3); grip(m, true, "open"); if (in_ > 0.3) ground(m, A1); }
    if (beat(m._act, 0, u, 0.25)) say(m, C.down[C.actO[r]] ? ["We'll get you out of here.", "You're going home."] : ["You good?", "You hit?", "How many mags you got?", "You all right?"], 1500);
  };

  /* HIS HANDS HAVE TO GET THERE. The core leaves a man seven or eight tenths of a
     metre from the one he is with; bent over him that is a hand short on some
     bodies. What is missing he leans in by, a little at a time: his whole body
     slides that way (never more than a foot), the way anybody shuffles closer. */
  function ground(m, at, most) {
    const g = m.group.position, A = m._act, x = at.x - g.x + A.dx, z = at.z - g.z + A.dz, h = Math.hypot(x, z), d = h > 1e-3 ? clamp(h - 0.50, 0, most || 0.34) / h : 0;
    A.sx += (x * d - A.sx) * 0.12; A.sz += (z * d - A.sz) * 0.12;
  }

  /* ============================================================ EVERY FRAME */
  const MS = { t: function () { return 0; }, C: null, ref: null };
  const LIVE = [], FIRST = [], THEN = [], LAST = [];
  // what he is doing, for the page: the core's act, or his side of an aid
  const THERE = {}; [ACT.rouse, ACT.search, ACT.check, ACT.count].forEach(function (k) { THERE[k] = 1; });      // (only once he has got to where it is done)
  function kindOf(C, r, m) {
    const a = C.act[r];
    if (a) return a === ACT.sweep || (THERE[a] || a === ACT.take) && !(C.actE[r] > 0) ? 0 : a;
    const p = C.aidOn[r];
    if (p >= 0) return C.drg[r] === 1 ? DRAGGER : C.aidEnd[r] > 0 && C.postT[r] <= 0 ? AIDER : 0;
    if (C.down[r] !== 1) return 0;
    const b = C.aidBy[r];
    if (b >= 0 && C.aidOn[b] === r) { if (C.drg[b] === 1) return DRAGGED; if (C.aidEnd[b] > 0 && C.postT[b] <= 0) return PATIENT; }
    return m && m._back && C.spd[r] < 0.05 ? SUPINE : 0;
  }
  const PLUMB = {}; [ACT.tq, ACT.prop, ACT.carried, ACT.rest, ACT.drink, ACT.stare, ACT.seated, ACT.kneel, ACT.walk, ACT.yield, ACT.marched, ACT.rouse, ACT.give, ACT.take, ACT.check, ACT.count, ACT.lift, ACT.set, ACT.carry, ACT.search, AIDER, DRAGGER].forEach(function (k) { PLUMB[k] = 1; });
  const SUP = {}; [PATIENT, DRAGGED, SUPINE, ACT.prop, ACT.tq].forEach(function (k) { SUP[k] = 1; });
  const HANDS = {}; [ACT.tq, ACT.rest, ACT.drink, ACT.stare, ACT.search, AIDER].forEach(function (k) { HANDS[k] = 1; });
  const W = CBZ.warActing = {
    mute: false,
    ACT: ACT,
    // (mass.js begin: the battle's clock, its columns, its rows' bodies)
    open: function (o) { MS.t = o.t; MS.C = o.C; MS.ref = o.ref; MS.ghost = o.ghost; W.drop = o.drop; for (let i = LIVE.length - 1; i >= 0; i--) W.clear(LIVE[i]); LIVE.length = 0; },
    // is this row lying there shot (as against on his feet with his hands up, or walking himself out)
    lies: function (C, r) { return C.down[r] === 1 && !(C.act && C.act[r] === ACT.walk); },
    /* THE BODY FOR HIS ROW, before the animator (mass.js puppetSync, after its own): his hands up, his rifle down, not lying in a fall any more */
    sync: function (m, C, r) {
      if (!C.act) return;
      const a = C.act[r], ch = m.char;
      m._hands = !!HANDS[kindOf(C, r, m)];
      if (C.down[r] === 2) {
        m.downed = false; m.routed = false; m.tgt = null; m.sees = false; m.inCover = false;
        if (m._weaponProp && W.drop) W.drop(m);
        m.armed = false;
        if (ch) ch.surrender = a === ACT.yield;
      } else if (ch && ch.surrender) ch.surrender = false;
      if (!m.downed && ch && ch.fall && ch.fall.on && C.down[r]) { ch.fall.on = false; }
      if (a === ACT.cover || a === ACT.guard) {
        const p = C.actO[r], o = p >= 0 ? MS.ref(p) || MS.ghost(p) : null;
        if (o && C.supp[r] < 1) { m.tgt = o; m.sees = C.postT[r] <= 0; }
      } else if (a && a !== ACT.sign && a !== ACT.sweep && !(THERE[a] && !(C.actE[r] > 0)) || C.aidOn[r] >= 0) { m.sees = false; m.tgt = null; }
    },
    // before the animator: its own pose, not ours
    undo: function (m) {
      const A = m._act; if (!A || !A.has) return;
      write(A.R.J, A.a); A.has = false;
      const g = m.group; g.position.set(A.g[0], A.g[1], A.g[2]); g.rotation.set(A.g[3], A.g[4], A.g[5], A.go); A.dx = A.dz = 0;
    },
    // the last thing on the rigs this frame
    late: function (list, dt) {
      const C = MS.C(); if (!C || !C.act) return;
      const cam = CBZ.camera.position, now = MS.t();
      FIRST.length = THEN.length = LAST.length = 0;
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (!m.puppet || !m.char || !m.group) continue;
        const r = m.row; let A = m._act;
        const near = !m.dead && m.group.visible && Math.abs(m.pos.x - cam.x) < RANGE && Math.abs(m.pos.z - cam.z) < RANGE;
        const k = near && C.life[r] !== 4 ? kindOf(C, r, m) : 0;
        if (!k && !(A && (A.k || A.f < 1))) { m._plumb = false; continue; }
        if (m.dead) { W.clear(m, true); continue; }
        if (!A) { const R = R_(m.char); if (!R) continue; const n = R.J.length * 8; A = m._act = { R: R, a: new Float32Array(n), p: new Float32Array(n), d: new Float32Array(n), has: false, drawn: false, k: 0, f: 1, T0: 0.5, t0: 0, t: 0, T: 0, v: 0, beats: 0, n: -1, sx: 0, sz: 0, dx: 0, dz: 0, yo: 0, yT: 0, ro: 0, g: [0, 0, 0, 0, 0, 0], go: "XYZ", props: [], held: null, gun: null, gp: null, hl: null, hr: null, o: -1 }; LIVE.push(m); }
        const o = k === AIDER || k === DRAGGER ? C.aidOn[r] : k === PATIENT || k === DRAGGED ? C.aidBy[r] : k ? C.actO[r] : -1;
        if (k !== A.k) change(m, A, k, C, r, now);
        A.o = o;
        // its clock: from when the hands got there (actE set), else from when he began
        A.t = k >= 40 ? now - A.t0 : k ? now - C.actT[r] : 0;
        A.T = k === AIDER ? Math.max(1, C.aidEnd[r] - A.t0) : k === PATIENT ? Math.max(1, C.aidEnd[o] - A.t0) : k && k < 40 && C.actE[r] > 0 ? C.actE[r] - C.actT[r] : 0;
        if (k && k < 40) A.v = C.actV[r];
        m._plumb = !!PLUMB[k];
        read(A.R.J, A.a); A.has = true;
        const g = m.group, q = A.g; q[0] = g.position.x; q[1] = g.position.y; q[2] = g.position.z; q[3] = g.rotation.x; q[4] = g.rotation.y; q[5] = g.rotation.z; A.go = g.rotation.order;
        (k === ACT.carried ? LAST : k === PATIENT || k === ACT.frozen || k === ACT.kneel || k === ACT.seated || k === DRAGGED ? FIRST : THEN).push(m);
      }
      for (let i = 0; i < FIRST.length; i++) draw(FIRST[i], C, dt);
      for (let i = 0; i < THEN.length; i++) draw(THEN[i], C, dt);
      for (let i = 0; i < LAST.length; i++) { const m = LAST[i]; draw(m, C, dt); const b = MS.ref(m._act.o); if (b && b.puppet && b._act && b._act.k) { bearerHands(b, m); read(b._act.R.J, b._act.d); } }
    },
    // he is put away, killed, or given to somebody else: nothing of ours stays on him
    clear: function (m, dead) {
      const A = m._act; m._plumb = false; m._hands = false; m._back = false;
      if (!A) return;
      if (!dead) W.undo(m); unstow(m);
      for (let i = 0; i < A.props.length; i++) if (A.props[i].parent) A.props[i].parent.remove(A.props[i]);
      hands(m, A); m._act = null;
      if (m.char) m.char.surrender = false;
      const i = LIVE.indexOf(m); if (i >= 0) LIVE.splice(i, 1);
    },
    live: function () { return LIVE; },
    pose: POSE,
    rig: R_,
  };
  function hands(m, A) { const ch = m.char; if (ch && ch.setHandPose) { if (A.hl != null) ch.setHandPose("l", A.hl); if (A.hr != null) ch.setHandPose("r", A.hr); } A.hl = A.hr = null; }
  // from one act into the next: from the picture as it stands
  const SLOW = {}; SLOW[ACT.prop] = 1.3; SLOW[PATIENT] = 1.0; SLOW[ACT.tq] = 0.9; SLOW[ACT.rest] = SLOW[ACT.drink] = SLOW[ACT.stare] = 1.1; SLOW[ACT.kneel] = 0.8; SLOW[ACT.seated] = 1.1; SLOW[ACT.sign] = 0.12; SLOW[ACT.jam] = 0.2; SLOW[ACT.yield] = 0.35; SLOW[ACT.walk] = 1.4; SLOW[DRAGGED] = 0.6; SLOW[ACT.marched] = 0.9;
  function change(m, A, k, C, r, now) {
    const was = A.k;
    if (A.drawn) A.p.set(A.d); else read(A.R.J, A.p);
    A.k = k; A.f = 0; A.beats = 0; A.n = -1; A.t0 = now;
    A.T0 = SLOW[k] || (k ? 0.45 : SLOW[was] ? Math.min(1, SLOW[was]) : 0.45);
    // (off the shoulder and onto the ground, or picked up off it: he is where the other man's arms had him already)
    if ((was === ACT.lift && k === ACT.carry) || (was === ACT.carry && k === ACT.set)) A.T0 = 0.18;
    if (k === ACT.carried) A.T0 = 0.5;
    if (was === ACT.carried) A.T0 = 0.3;
    /* WHICH WAY UP HE IS. Lying on his face his head is ahead of him; on his back it is
       behind him. From one to the other a man rolls over along his own length, he does not
       sit up and spin: the same picture is written down again the other way round, and the
       roll is taken out of the whole body while the limbs find their places. */
    const face = chestUp(A), want = SUP[k] ? 1 : !k && m.downed ? -1 : 0;
    if (want && face * want < -0.5) { overturn(A); A.yT = A.yT ? 0 : Math.PI; A.yo += A.yT ? Math.PI : -Math.PI; A.ro = hash(r, 9) < 0.5 ? Math.PI : -Math.PI; A.T0 = Math.max(A.T0, 1.0); }
    else if (k === DRAGGED) A.yT = Math.PI;
    else if (!SUP[k] && k !== ACT.carried) A.yT = 0;
    if (k === PATIENT || k === DRAGGED || k === ACT.prop) m._back = true; else if (!m.downed) m._back = false;
    for (let i = 0; i < A.props.length; i++) A.props[i].visible = false;
    hands(m, A); unstow(m);
  }
  // 1 on his back, -1 on his face, 0 upright: in the picture he starts from
  function chestUp(A) { const i = A.R.model ? 8 : 0, B = A.p; Q1.set(B[i], B[i + 1], B[i + 2], B[i + 3]); if (A.R.model) { Q2.set(B[0], B[1], B[2], B[3]); Q1.premultiply(Q2); } return P1.set(0, 0, 1).applyQuaternion(Q1).y; }
  const QX = new THREE.Quaternion(1, 0, 0, 0);
  function overturn(A) {
    const B = A.p, J = A.R.J, top = A.R.model, s = A.R.s, H = A.R.hipM * 2;
    for (let i = 0, k = 0; i < J.length; i++, k += 8) {
      if (J[i] === top) { B[k + 5] = -B[k + 5] - H * s; B[k + 6] = -B[k + 6]; Q1.set(B[k], B[k + 1], B[k + 2], B[k + 3]); Q1.premultiply(QX); Q2.copy(QX).invert(); Q1.multiply(Q2); B[k] = Q1.x; B[k + 1] = Q1.y; B[k + 2] = Q1.z; B[k + 3] = Q1.w; continue; }
      if (J[i].parent !== top) continue;
      Q1.set(B[k], B[k + 1], B[k + 2], B[k + 3]).premultiply(QX); B[k] = Q1.x; B[k + 1] = Q1.y; B[k + 2] = Q1.z; B[k + 3] = Q1.w;
      B[k + 5] = H - B[k + 5]; B[k + 6] = -B[k + 6];
    }
  }
  const HP = 0.115;                                       // (the line he rolls about: his own middle, lying)
  function draw(m, C, dt) {
    const A = m._act, g = m.group, r = m.row, f = POSE[A.k];
    A.f = Math.min(1, A.f + dt / A.T0);
    // the shuffle in, and out again when there is nobody there
    if (!f || A.k === ACT.carry || A.k === ACT.carried || A.k === ACT.walk || A.k === ACT.marched) { const d = Math.max(0, 1 - dt * 4); A.sx *= d; A.sz *= d; if (Math.abs(A.sx) + Math.abs(A.sz) < 0.002) A.sx = A.sz = 0; }
    A.dx = A.sx; A.dz = A.sz; g.position.x += A.dx; g.position.z += A.dz;
    // which way round he lies, and the roll that is left
    if (A.yo !== A.yT) { const d = A.yT - A.yo, st = dt * 4.2; A.yo = Math.abs(d) <= st ? A.yT : A.yo + Math.sign(d) * st; }
    if (A.ro) { const u = A.f; A.rn = A.ro * (1 - u * u * (3 - 2 * u)); if (u >= 1) { A.ro = 0; A.rn = 0; } }
    if (A.k !== ACT.carried && (A.yo || A.ro)) {
      const c = Math.cos(A.yo); g.rotation.set(g.rotation.x * c, g.rotation.y + A.yo, g.rotation.z * c, "YXZ");
      if (A.ro) { Q1.setFromAxisAngle(P1.set(0, 0, 1), A.rn); P1.set(HP * Math.sin(A.rn), HP - HP * Math.cos(A.rn) + 0.10 * Math.abs(Math.sin(A.rn)), 0).applyQuaternion(g.quaternion); g.position.add(P1); g.quaternion.multiply(Q1); }
    }
    if (f) f(m, m.char, A.R, r, A.t, A.T, A.o >= 0 ? body(A.o) : null, C);
    if (A.f < 1) mix(A.R.J, A.p, A.f * A.f * (3 - 2 * A.f));
    read(A.R.J, A.d); A.drawn = true;
    if (!A.k && A.f >= 1) A.drawn = false;
  }
  function body(r) { const m = MS.ref(r); return m && m.char && m.group && (m.puppet || m.dead) && !m.ghost ? m : null; }
})();
