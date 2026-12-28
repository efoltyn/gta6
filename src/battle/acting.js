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
  // (three and the rigs come after this file has been read: src/battle/state.js)
  if (window.CBZ && CBZ.npcwar && CBZ.npcwar.onBoot) CBZ.npcwar.onBoot(acting); else acting();
  function acting() {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.battleHuman) return;
  const ACT = CBZ.battleHuman.ACT, SIGN = CBZ.battleHuman.SIGN;
  // what the page adds to the core's acts, read off its aid columns
  const PATIENT = 40, AIDER = 41, DRAGGED = 42, DRAGGER = 43, SUPINE = 44, HURT = 45, CLING = 46, LINE = 47;
  const V3 = THREE.Vector3, A1 = new V3(), A2 = new V3(), A3 = new V3(), A4 = new V3(), P1 = new V3(), E1 = new THREE.Euler(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), M1 = new THREE.Matrix4();
  const RANGE = 130;                                       // m: as far as the crowd's own drawing begins (core/lod.js FULL_R and what a zoomed lens adds)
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
  /* THE TRUNK: his hips h metres over the ground, the chest leaned from there (+ forward), turned, rolled.
     SLOPE: how far the ground under him tips him (draw, below): his seat goes with it, his chest does not */
  let SLOPE = 0;
  function trunk(ch, R, h, lean, yaw, roll) {
    if (R.model) { R.model.position.y = h - R.hip; R.model.position.z = 0; R.model.rotation.set(0, 0, 0); }
    const b = ch.body;
    b.rotation.set(lean + SLOPE, yaw || 0, roll || 0);
    ch.parts.la.position.z = ch.parts.ra.position.z = 0;
    P1.set(0, R.hipM, 0).applyEuler(b.rotation);
    b.position.set(-P1.x, R.hipM - P1.y, -P1.z);
  }
  // (a crouch slides the legs about under the hips: ours hang where they are made)
  function root(R, p) { p.position.y = R.hipM; p.position.z = 0; p.scale.y = 1; }
  // one leg from the hip to an ankle x metres ahead of it and y over the ground; out: the knee let fall outward
  function leg(ch, R, left, x, y, out, turn) {
    const k0 = left ? R.lf : R.rt, p = ch.parts[k0], l = ch.low[k0], f = p.userData.foot, h = R.hip + (R.model ? R.model.position.y : 0), sd = left ? 1 : -1;
    const dy = h - y, T = R.T, S = R.S, D = clamp(Math.hypot(x, dy), Math.abs(T - S) + 0.03, 0.999 * (T + S));
    const k = Math.acos(clamp((D * D - T * T - S * S) / (2 * T * S), -0.95, 1)), a = Math.atan2(x, dy) + Math.atan2(S * Math.sin(k), T + S * Math.cos(k));
    p.rotation.set(-a, (turn || 0) * sd, (out || 0) * sd); root(R, p);
    if (l) { l.rotation.set(k, 0, 0); l.scale.y = 1; }
    if (f) f.rotation.set(clamp(a - k, -0.5, 0.9), 0, 0);
  }
  // the shin laid back along the ground from a knee under him
  function shin(ch, R, left, a, out) {
    const k0 = left ? R.lf : R.rt, p = ch.parts[k0], l = ch.low[k0], f = p.userData.foot, sd = left ? 1 : -1;
    p.rotation.set(SLOPE - a, 0, (out || 0) * sd); root(R, p);        // (the thigh stands up straight whatever the ground does)
    if (l) { l.rotation.set(a + 1.5 - SLOPE, 0, 0); l.scale.y = 1; }
    if (f) f.rotation.set(0.75, 0, 0);
  }
  function arm(ch, left, x, z, e, y) { const p = left ? ch.parts.la : ch.parts.ra, l = left ? ch.low.la : ch.low.ra, sd = left ? 1 : -1; p.rotation.set(x, (y || 0) * sd, z * sd); p.position.z = 0; if (l) l.rotation.set(e, 0, 0); }
  function grip(m, left, pose) {
    const ch = m.char; if (!ch.setHandPose) return;
    const A = m._act, k = left ? "hl" : "hr", p = left ? ch.parts.la : ch.parts.ra, cap = p.userData && p.userData.cap;
    if (A[k] == null) A[k] = (cap && cap.userData.handPose) || "relaxed";
    if (cap && cap.userData.handPose !== pose) ch.setHandPose(left ? "l" : "r", pose);
  }
  /* A HAND TO A POINT IN THE WORLD, in this shape; k: how much of the way. The
     palm lands there, not the wrist (CBZ.verbs.handTo). (ex, ey, ez) is where
     the elbow goes, from the shoulder, in his own chest's frame, ex outward:
     always said, so the same solver answers every frame and nothing flickers. */
  const POLE = new V3();
  function touch(m, left, at, pose, k, ex, ey, ez) {
    const ch = m.char, a = left ? "l" : "r";
    if (pose) grip(m, left, pose);
    if (k == null) k = 1;
    try {
      if (CBZ.verbs && CBZ.verbs.handTo && m._act.near) {
        const s = (left ? ch.parts.la : ch.parts.ra).position; ch.body.updateWorldMatrix(true, false);
        POLE.set(s.x + (left ? 1 : -1) * (ex == null ? 0.45 : ex), s.y + (ey == null ? -1 : ey), s.z + (ez == null ? -0.35 : ez)).applyMatrix4(ch.body.matrixWorld);
        CBZ.verbs.handTo(ch, a, at, k, POLE);
      } else CBZ.charArmTo(ch, at, a, k);
    } catch (e) {}
  }
  // a point on his own ground, metres: x to his left, y up, z ahead
  function loc(ch, x, y, z, out) { return out.set(x, y, z).applyMatrix4(ch.group.matrixWorld); }
  // the same as a direction: add it to a point
  function off(ch, at, x, y, z) { const e = ch.group.matrixWorld.elements; at.x += e[0] * x + e[4] * y + e[8] * z; at.y += e[1] * x + e[5] * y + e[9] * z; at.z += e[2] * x + e[6] * y + e[10] * z; return at; }
  function on(ch, name, out) { return CBZ.verbs && CBZ.verbs.contactPoint ? CBZ.verbs.contactPoint(ch, name, out, true) : null; }
  function up(ch) { ch.group.updateMatrixWorld(true); }
  // before his own face: metres to his left, up his face, out from it (the mouth is 7 cm under the middle of his head)
  function face(ch, x, y, z, out) { const e = ch.neck.matrixWorld.elements, n = 1 / (Math.hypot(e[8], e[9], e[10]) || 1); on(ch, "headCenter", out); out.x += (e[0] * x + e[4] * y + e[8] * z) * n; out.y += (e[1] * x + e[5] * y + e[9] * z) * n; out.z += (e[2] * x + e[6] * y + e[10] * z) * n; return out; }
  // on one knee, bent over what is in front of him; low: both knees
  function kneel(ch, R, lean, yaw, both) { trunk(ch, R, R.T * 0.985 + 0.03, lean, yaw); shin(ch, R, true, both ? 0.02 : 0.06, both ? 0.10 : 0.05); if (both) shin(ch, R, false, 0.10, 0.10); else leg(ch, R, false, 0.30, R.ha, 0.12); }
  // sat on the ground, three ways (his own)
  function sit(ch, R, lean, r, open) {
    trunk(ch, R, 0.115, lean, 0, 0);
    const w = hash(r, 3);
    if (open || w < 0.4) { leg(ch, R, true, 0.38, R.ha, 0.16); leg(ch, R, false, 0.42, R.ha, 0.16); }
    else if (w < 0.7) { leg(ch, R, true, 0.56, R.ha + 0.02, 0.14); leg(ch, R, false, 0.36, R.ha, 0.10); }
    else { leg(ch, R, true, 0.35, R.ha, 0.12); leg(ch, R, false, 0.60, R.ha + 0.02, 0.18); }
  }
  // a man on his feet, bent a little further: his hips stay over his legs
  function bow(ch, a) { ch.body.rotation.x += a; CBZ.lockCharacterHips(ch); }
  function knee(ch, R, left, out) { return out.setFromMatrixPosition(ch.low[left ? R.lf : R.rt].matrixWorld); }
  function joint(o, out) { return out.setFromMatrixPosition(o.matrixWorld); }
  // where the hole is, on him: the contact names of core/infantry.js's zones (1 head .. 7 right leg)
  const HOLE = ["ribsL", "neckSideL", "chestR", "liver", "upperArmL", "upperArmR", "thighL", "thighR"];
  function hole(ch, z, out) { return on(ch, HOLE[z] || "liver", out); }
  // the front of a thigh, half way down it, whichever way up he is
  function thigh(ch, R, left, out) { const k = left ? R.lf : R.rt, e = ch.body.matrixWorld.elements, n = 0.09 / (Math.hypot(e[8], e[9], e[10]) || 1); joint(ch.parts[k], out); joint(ch.low[k], P1); out.lerp(P1, 0.5); out.x += e[8] * n; out.y += e[9] * n; out.z += e[10] * n; return out; }
  // the nearer of two places on the other man (his own side of him)
  function nearer(ch, o, a, b, out) { const g = ch.group.position; if (!on(o, a, out)) return null; const d = out.distanceToSquared(g); on(o, b, P1); if (P1.distanceToSquared(g) < d) out.copy(P1); return out; }

  /* ------------------------------------------------------------ what he holds that is not his rifle */
  function prop(kind) {
    const g = new THREE.Group(), add = function (w, h, d, c, x, y, z) { const b = new THREE.Mesh(CBZ.boxGeom(w, h, d), CBZ.cmat(c)); b.position.set(x || 0, y || 0, z || 0); g.add(b); };
    if (kind === "water") { add(0.085, 0.17, 0.055, 0x4d5238); add(0.035, 0.035, 0.035, 0x20221b, 0, 0.1, 0); }
    else if (kind === "mag") { add(0.026, 0.11, 0.062, 0x24262a); add(0.026, 0.06, 0.056, 0x24262a, 0, -0.075, 0.012); }
    else if (kind === "belt") for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(CBZ.boxGeom(0.052, 0.014, 0.020), CBZ.cmat(i % 5 === 4 ? 0x8a4a2c : 0xa98a45)); g.add(l); }      // (one link in five is tracer)
    else add(0.09, 0.05, 0.07, 0xd9d3c4);                    // (a dressing)
    g.name = "npcwar-" + kind; g.visible = false;
    return g;
  }
  const _s = new V3(), _s2 = new V3();
  function inHand(m, left, kind, yes) {
    const A = m._act, ch = m.char, key = "p_" + kind;
    let p = A[key];
    if (!yes) { if (p) p.visible = false; return null; }
    if (!p) {
      const cap = left ? ch.parts.la.userData.cap : ch.parts.ra.userData.cap, s = ch.sockets && (left ? ch.sockets.leftHand : ch.sockets.rightHand);
      if (!s) return null;
      p = A[key] = prop(kind); s.add(p); s.updateWorldMatrix(true, false);
      const k = 1 / (_s.setFromMatrixScale(s.matrixWorld).x || 1);
      p.scale.setScalar(k); p.position.set(0, -0.075 * k, 0.012 * k); A.props.push(p);      // (in the palm: the socket is his wrist)
    }
    p.visible = true;
    return p;
  }
  /* HIS RIFLE, WHEN HE NEEDS BOTH HANDS: on his back by its sling, muzzle down at his right side, or on the ground beside him. */
  function stow(m, how) {
    const A = m._act, p = m._weaponProp, ch = m.char;
    if (A.gun === how && A.gp && A.gp.p === p) return;
    unstow(m);
    if (!p || !p.parent || !m.armed) return;
    A.gun = how; A.gp = { p: p, parent: p.parent, pos: p.position.clone(), q: p.quaternion.clone(), s: p.scale.clone() };
    const to = how === "ground" ? ch.group : ch.body;
    p.parent.updateWorldMatrix(true, false); to.updateWorldMatrix(true, false);
    const k = _s.setFromMatrixScale(p.parent.matrixWorld).x / (_s2.setFromMatrixScale(to.matrixWorld).x || 1);
    to.add(p); p.scale.multiplyScalar(k);
    // (the bore is -Z, the sights +Y)
    if (how === "back") { A1.set(0.42, 0.9, 0.06).normalize(); A2.set(0, 0, -1); A3.crossVectors(A2, A1).normalize(); A2.crossVectors(A1, A3); M1.makeBasis(A3, A2, A1); p.quaternion.setFromRotationMatrix(M1); p.position.set(-0.02, ch.parts.la.position.y - 0.28, -0.30); }
    else if (how === "side") { p.rotation.set(-Math.PI / 2 - 0.12, 0, 0.10); p.position.set(-0.40, ch.parts.la.position.y - 0.62, 0.02); }
    else { p.rotation.set(0.02, Math.PI + 0.25, Math.PI / 2 - 0.12); p.position.set(-0.42, 0.05, 0.05); }
  }
  function unstow(m) {
    const A = m._act, G = A && A.gp;
    if (A) { A.gun = null; A.gp = null; }
    if (!G) return;
    if (m._weaponProp === G.p && G.p.parent) { G.parent.add(G.p); G.p.position.copy(G.pos); G.p.quaternion.copy(G.q); G.p.scale.copy(G.s); }
  }
  /* WHAT IS TIED STAYS TIED: the strap round the limb it was put on, for as long as he
     lives. A trained army's is a tourniquet, black, with its bar; everybody else's is
     whatever he had (a scarf, a rifle sling, a stick to turn it with). */
  function band(m, z) {
    const ch = m.char, P = ch.parts;
    if (!P || m._band === z) return;
    m._band = z;
    const R = R_(ch), lim = z === 4 ? P.la : z === 5 ? P.ra : R && z === 6 ? P[R.lf] : R && z === 7 ? P[R.rt] : null;
    if (!lim || !R) return;
    const S = ch.skinSlots, L = S && (z < 6 ? S.arms : S.legs), g = L && L[0] && L[0].geometry; let w = z < 6 ? 0.2 : 0.27, d = w;
    if (g) { if (!g.boundingBox) g.computeBoundingBox(); const B = g.boundingBox; if (B.max.x - B.min.x < 0.5) { w = Math.max(w, B.max.x - B.min.x); d = Math.max(d, B.max.z - B.min.z); } }
    w = Math.round(w * 50) / 50 + 0.03; d = Math.round(d * 50) / 50 + 0.03;
    const issued = trained(m), b = new THREE.Group(), tall = issued ? 0.055 : 0.10;
    b.add(new THREE.Mesh(CBZ.boxGeom(w, tall, d), CBZ.cmat(issued ? 0x1d1f1c : 0x7c7462)));
    const bar = new THREE.Mesh(CBZ.boxGeom(0.022, 0.022, issued ? 0.15 : 0.22), CBZ.cmat(issued ? 0x0f100f : 0x5b4630)); bar.position.set(0, 0, d / 2 + 0.015); bar.rotation.set(0, Math.PI / 2, 0.5); b.add(bar);
    b.position.y = -(z < 6 ? 0.42 * 0.46 : 0.40 * R.T / R.s); b.name = "npcwar-band"; lim.add(b);
  }
  // (an army that issues them: teams.js trainings, regular and up)
  function trained(m) { const t = MS.kit(m.row); return t === "pro" || t === "elite" || t === "swat"; }

  /* ------------------------------------------------------------ the sounds and the words */
  function snd(m, name, vol) { if (W.mute || !m.pos) return; const c = CBZ.camera.position, d = Math.hypot(c.x - m.pos.x, c.z - m.pos.z); if (d < 40) try { CBZ.sfx(name, { dist: d, ghost: true, volume: vol }); } catch (e) {} }
  // one man at a time, and nobody across the field: gap, seconds since anybody last spoke
  let saidAt = -9;
  function say(m, L, gap) {
    const now = MS.t(); if (now < saidAt) saidAt = -9;
    if (W.mute || !m || !m.group || !m.group.visible || m.dead || !CBZ.speech || !CBZ.speech.say || now - saidAt < (gap == null ? 2.6 : gap)) return false;
    const c = CBZ.camera.position; if (Math.hypot(c.x - m.pos.x, c.y - m.pos.y, c.z - m.pos.z) > 32) return false;
    try { if (CBZ.speech.say(m, L[((m.puppet ? m.row : m.i) * 7 + ((now * 3) | 0)) % L.length], { ear: 40, secs: 1.8, important: true }) !== false) saidAt = now; } catch (e) {}
    return true;
  }
  // once at each beat of an act: true the first time t has passed it
  function beat(A, i, t, at) { if (t < at || (A.beats & (1 << i))) return false; A.beats |= 1 << i; return true; }

  /* ============================================================ THE ACTS
     (m, ch, R, r, t since it began, T how long it lasts or 0, o the other man or null, C the columns) */
  const POSE = {};
  // a hand hanging off the knee on its own side
  function overKnee(m, ch, R, l, x, y, z) { knee(ch, R, l, A1); off(ch, A1, (l ? 1 : -1) * x, y, z); }
  POSE[ACT.rest] = function (m, ch, R, r, t) {
    stow(m, "ground");
    sit(ch, R, 0.34 + Math.sin(t * 1.5 + r) * 0.02, r);
    ch.neck.rotation.set(0.05 + 0.18 * Math.sin(t * 0.21 + r), 0.55 * Math.sin(t * 0.17 + r * 2), 0);
    up(ch);
    for (let i = 0; i < 2; i++) { overKnee(m, ch, R, !i, 0, -0.03, 0.12); touch(m, !i, A1, "relaxed", 1, 0.6, -0.8, 0.1); }
  };
  POSE[ACT.drink] = function (m, ch, R, r, t) {
    stow(m, "ground");
    const u = t % 9, raise = ss(1.0, 1.8, u) * (1 - ss(4.0, 4.8, u)), belt = ss(0.05, 0.55, u) * (1 - ss(0.7, 1.2, u)) + ss(5.9, 6.5, u) * (1 - ss(6.9, 7.7, u)), wipe = ss(4.7, 5.0, u) * (1 - ss(5.5, 5.9, u));
    const gulp = raise > 0.95 ? Math.max(0, Math.sin(t * 7)) * 0.05 : 0;
    sit(ch, R, 0.26 - 0.22 * raise, r);
    ch.neck.rotation.set(0.12 - 0.50 * raise + gulp, 0.25 * (1 - raise) * Math.sin(t * 0.3 + r), 0);
    up(ch);
    overKnee(m, ch, R, false, 0, -0.03, 0.12);
    if (wipe > 0) A1.lerp(face(ch, -0.02, -0.07, 0.13, A3), wipe);              // (the back of his hand across his mouth)
    touch(m, false, A1, "relaxed", 1, 0.6, -0.8, 0.1);
    // the left hand: his knee, the belt, his mouth, the belt again
    overKnee(m, ch, R, true, 0, 0.06, 0.04); on(ch, "hipL", A3); A1.lerp(A3, belt);
    face(ch, 0.01, -0.02, 0.21, A2); A1.lerp(A2, raise);
    touch(m, true, A1, u > 0.5 && u < 6.6 ? "grip" : "relaxed", 1, 0.7, -0.8, 0);
    // (its neck at his lips, its foot in the air; the right way up everywhere else)
    const p = inHand(m, true, "water", u > 0.5 && u < 6.6);
    if (p) { p.parent.updateWorldMatrix(true, false); face(ch, 0, -0.07, 0.10, A4); p.getWorldPosition(A2); A4.sub(A2).normalize(); P1.set(0, 1, 0).lerp(A4, raise).normalize(); Q1.setFromUnitVectors(A3.set(0, 1, 0), P1); p.quaternion.copy(p.parent.getWorldQuaternion(Q2).invert().multiply(Q1)); }
  };
  POSE[ACT.stare] = function (m, ch, R, r, t) {
    stow(m, "ground");
    const u = (t + hash(r, 5) * 9) % 17, hide = ss(6, 7.4, u) * (1 - ss(12, 13.5, u)), rock = Math.sin(t * 0.9 + r) * 0.025;
    sit(ch, R, 0.5 + rock + 0.12 * hide, r, true);
    ch.neck.rotation.set(0.30 + 0.28 * hide, 0.06 * Math.sin(t * 0.31), 0.05);
    up(ch);
    for (let i = 0; i < 2; i++) {
      const l = !i; overKnee(m, ch, R, l, -0.05, -0.03, 0.12);
      if (hide > 0) A1.lerp(face(ch, l ? 0.045 : -0.045, 0.02, 0.13, A3), hide);      // (now and then his face goes into his hands)
      touch(m, l, A1, hide > 0.5 ? "open" : "relaxed", 1, 0.5, -0.9, 0.2);
    }
  };
  // seen to, and out of it: back on one arm, the other hand on the place
  POSE[ACT.prop] = function (m, ch, R, r, t, T, o, C) {
    const z = C.hz[r], armL = z !== 4;      // (the arm he leans on is the one that works)
    trunk(ch, R, 0.115, -0.50 + Math.sin(t * 2.1 + r) * 0.02, 0, armL ? 0.06 : -0.06);
    leg(ch, R, true, z === 7 ? 0.40 : 0.62, R.ha + 0.015, 0.12); leg(ch, R, false, z === 6 ? 0.40 : 0.60, R.ha + 0.015, 0.12);
    ch.neck.rotation.set(0.42 + 0.16 * Math.sin(t * 0.37 + r), 0.3 * Math.sin(t * 0.23 + r), 0.08);
    up(ch);
    loc(ch, armL ? 0.24 : -0.24, 0.03, -0.42, A1); touch(m, armL, A1, "open", 1, 0.5, 0, -1);
    hole(ch, z, A1); touch(m, !armL, A1, "open");
  };
  /* HE TIES IT OFF HIMSELF. The strap out of its pouch, round the limb, pulled
     (twice, with his back in it), the bar turned till it stops, tucked. */
  POSE[ACT.tq] = function (m, ch, R, r, t, T, o, C) {
    const A = m._act, z = A.v || 2, u = T > 0 ? t / T : 0.5, low = C.down[r] === 1 || C.post[r] === 2, legW = z >= 6, left = z === 4 || z === 6;
    if (m.armed) stow(m, "ground");
    const pull = ss(0.30, 0.34, u) * (1 - ss(0.36, 0.40, u)) + ss(0.42, 0.46, u) * (1 - ss(0.49, 0.53, u)), turn = ss(0.55, 0.60, u) * (1 - ss(0.88, 0.94, u)), done = ss(0.93, 1, u), hurt = (pull + turn * 0.5) * Math.sin(t * 23) * 0.012;
    // on a leg he has to come up to it whoever is shooting; an arm or his side he can do lying back
    const lean = (legW ? (low ? 0.30 : 0.42) : low ? -0.42 : 0.18) + (legW ? -0.16 : 0.08) * pull - (legW ? 0.55 : 0.2) * done + hurt;
    trunk(ch, R, 0.115, lean, (left ? 1 : -1) * 0.10, 0);
    // the hurt leg drawn up to him, the other out flat and pushing
    leg(ch, R, true, z === 6 ? 0.36 : 0.58 + 0.03 * pull, R.ha + 0.01, z === 6 ? 0.05 : 0.18); leg(ch, R, false, z === 7 ? 0.36 : 0.58 + 0.03 * pull, R.ha + 0.01, z === 7 ? 0.05 : 0.18);
    ch.neck.rotation.set((low && !legW ? 0.70 : 0.42) - 0.75 * pull * (low ? 0.6 : 1) - 0.25 * done, (legW ? 0 : left ? 0.55 : -0.55) * (1 - done), 0);
    up(ch);
    if (z === 4 || z === 5) {
      // his arm: held in against him; the other hand does it all, his teeth on the end of the strap
      const l = z === 4, p = l ? ch.parts.la : ch.parts.ra, q = l ? ch.low.la : ch.low.ra;
      arm(ch, l, -0.42, 0.10, -1.35, 0.3); p.updateWorldMatrix(true, true); grip(m, l, "fist");
      joint(p, A4); joint(q, A3); A4.lerp(A3, 0.45);
      ch.neck.rotation.z = (l ? -0.25 : 0.25) * pull; ch.neck.updateWorldMatrix(true, true);
      on(ch, l ? "waistR" : "waistL", A1);
      off(ch, A4, l ? -0.07 : 0.07, 0.02, 0.05); A1.lerp(A4, ss(0.13, 0.24, u));
      if (pull > 0) { on(ch, "jaw", A2); off(ch, A2, 0, -0.02, 0.05); A1.lerp(A2, 0.6 * pull); }
      const w = t * 5.2; off(ch, A1, 0, Math.sin(w) * 0.035 * turn, Math.cos(w) * 0.035 * turn);
      if (done > 0) { on(ch, l ? "forearmL" : "forearmR", A2); A1.lerp(A2, done); }      // (and he holds the arm)
      touch(m, !l, A1, "grip", 1, 0.5, -0.9, 0.2);
    } else {
      // the place: the upper third of the thigh, by its bones, not the hole; or a dressing leaned on where a strap will not go
      if (legW) { const q = z === 6 ? R.lf : R.rt; joint(ch.parts[q], A4); joint(ch.low[q], A3); A4.lerp(A3, 0.45); } else hole(ch, z, A4);
      for (let i = 0; i < 2; i++) {
        const l = !i, near = l === left, w = t * 5.2;
        on(ch, l ? "waistL" : "waistR", A1);
        A2.copy(A4); off(ch, A2, (l ? 1 : -1) * (legW ? 0.075 : 0.03), legW ? 0.05 : 0.03 - 0.03 * i, legW ? 0.03 : 0.05);
        A1.lerp(A2, near ? ss(0.02, 0.10, u) : ss(0.13, 0.25, u));                     // (the near hand is clamped on it from the first)
        A1.y += Math.sin(t * 7 + i * 3.1) * 0.05 * ss(0.2, 0.24, u) * (1 - ss(0.29, 0.31, u));
        if (!near) { off(ch, A1, (l ? 0.10 : -0.10) * pull, 0.17 * pull + Math.sin(w) * 0.04 * turn, -0.05 * pull + Math.cos(w) * 0.04 * turn); }
        if (done > 0 && !near) { loc(ch, l ? 0.30 : -0.30, 0.03, -0.30, A3); A1.lerp(A3, done); }        // (he lets himself back on that hand)
        touch(m, l, A1, done > 0.5 ? "open" : "grip", 1, 0.55, -0.7, -0.5 * done);
      }
    }
    if (beat(A, 0, u, 0.14)) snd(m, "cloth", 0.5);
    if (beat(A, 1, u, 0.33)) { snd(m, "cloth", 0.7); }
    if (beat(A, 2, u, 0.56)) snd(m, "click", 0.35);
    if (u > 0.3 && legW || u > 0.3 && z >= 4) band(m, z);
  };
  /* FACE DOWN. The rifle under his hand, the other arm over the back of his
     neck; he shakes. When he is got hold of his whole back moves with it, and
     then his head comes up and he looks at who it is. */
  POSE[ACT.frozen] = function (m, ch, R, r, t, T, o, C) {
    const h = C.actO[r], he = h >= 0 && C.act[h] === ACT.rouse && C.actE[h] > 0 ? MS.t() - C.actT[h] : -1, shake = he >= 0 ? ss(0.35, 0.6, he) * (1 - ss(1.7, 2.0, he)) : 0, look = he >= 0 ? ss(1.7, 2.3, he) : 0;
    const tr = Math.sin(t * 34 + r) * 0.007 + Math.sin(t * 27) * 0.005, b = ch.body.rotation, g = m.group.position;
    b.z += tr + Math.sin(t * 19) * 0.07 * shake; b.y += Math.sin(t * 19 + 0.6) * 0.09 * shake;
    // (which side of him the other man is: he looks up that way)
    let s = 1; if (o && look > 0) { const y = m.group.rotation.y; s = (o.group.position.x - g.x) * Math.cos(y) - (o.group.position.z - g.z) * Math.sin(y) >= 0 ? 1 : -1; }
    ch.neck.rotation.set(lerp(0.22, -0.55, look), lerp(0.1, 0.8 * s, look), tr * 2);
    up(ch);
    if (on(ch, "nape", A1)) { on(ch, "napeL", A2); A1.lerp(A2, 0.6); if (look > 0) { loc(ch, 0.30, 0.04, 0.55, A2); A1.lerp(A2, look); } touch(m, true, A1, "open", 1, 1, 0.4, 0.3); }
  };
  POSE[ACT.rouse] = function (m, ch, R, r, t, T, o) {
    if (!o) return;
    const shake = ss(0.35, 0.6, t) * (1 - ss(1.7, 2.0, t)), let_ = ss(2.05, 2.4, t);
    kneel(ch, R, 0.72 + Math.sin(t * 19) * 0.03 * shake, 0);
    ch.neck.rotation.set(0.35, 0.1, Math.sin(t * 19) * 0.04 * shake);
    up(ch); on(o.char, "backCollar", A1);
    A1.y += 0.02 + Math.sin(t * 19) * 0.03 * shake;
    ground(m, A1);
    loc(ch, 0.26, 0.42, 0.24, A2); A1.lerp(A2, Math.max(1 - ss(0, 0.35, t), let_ * 0.8));
    touch(m, true, A1, t > 0.3 && let_ < 0.5 ? "grip" : "open", 1, 0.7, -0.6, -0.4);
    if (beat(m._act, 0, t, 0.35)) { snd(m, "cloth", 0.7); say(m, ["Come on! On your feet!", "Look at me! We're moving!", "Get up! I'm right here!", "You can't stay here! Move!"], 0); }
  };
  /* THE MAN WHO HAS COME TO HIM. He turns him over by the shoulder and the hip;
     his weight goes onto the wound; then the strap or the dressing goes round it,
     pulled off to the side each turn; then it is tied and his hand stays on the
     man a moment. */
  POSE[AIDER] = function (m, ch, R, r, t, T, o, C) {
    const A = m._act, u = T > 0 ? clamp(t / T, 0, 1) : 0, p = C.aidOn[r], z = p >= 0 ? C.hz[p] : 2;
    if (m.armed) stow(m, "back");
    const press = 1 - ss(0.40, 0.46, u), wrap = ss(0.44, 0.50, u) * (1 - ss(0.84, 0.88, u)), tie = ss(0.86, 0.90, u), pump = Math.sin(t * 5.4) * 0.03 * press, roll = 1 - ss(0.6, 1.1, t), eye = ss(0.62, 0.65, u) * (1 - ss(0.70, 0.73, u));
    kneel(ch, R, 0.80 + pump * 1.2 - 0.12 * wrap - 0.1 * eye, 0.04 * Math.sin(t * 2.6) * wrap, true);
    ch.neck.rotation.set(0.42 - 0.55 * eye, 0.5 * eye, 0);      // (he looks up once, to see what is coming)
    up(ch);
    if (!o || !hole(o.char, z, A4)) loc(ch, 0, 0.18, 0.42, A4);
    ground(m, A4, 0.8);
    for (let i = 0; i < 2; i++) {
      const l = !i, sd = l ? 1 : -1; A1.copy(A4); off(ch, A1, sd * 0.03, 0.035 + pump + 0.02 * i, -0.01);
      if (wrap > 0) { const w = t * 3.1 + (l ? 0 : Math.PI); off(ch, A1, sd * (0.05 + 0.09 * Math.max(0, Math.cos(w))) * wrap, (0.03 + 0.05 * Math.sin(w)) * wrap, 0); }
      if (tie > 0 && l && o) { on(o.char, "chest", A2); A2.y += 0.03; A1.lerp(A2, tie); }
      if (roll > 0 && o) {
        // (his near shoulder and his near hip: each hand to the one on its own side)
        nearer(ch, o.char, "shoulderTopL", "shoulderTopR", A2); nearer(ch, o.char, "waistL", "waistR", A3);
        const e = ch.group.matrixWorld.elements, d = (A2.x - A3.x) * e[0] + (A2.z - A3.z) * e[2];
        A1.lerp((d > 0) === l ? A2 : A3, roll);
      }
      touch(m, l, A1, wrap > 0.4 && tie < 0.3 ? "grip" : "open", 1, 0.6, -0.7, -0.2);
    }
    inHand(m, false, "pad", wrap > 0.5);
    if (beat(A, 0, t, 0.6)) { snd(m, "cloth", 0.6); say(m, ["I've got you.", "Stay with me!", "Look at me. You're all right.", "Hold still. Hold still."], 1.2); }
    if (beat(A, 1, u, 0.47) || beat(A, 2, u, 0.62) || beat(A, 3, u, 0.86)) snd(m, "cloth", 0.6);
    if (u > 0.75 && o && o.puppet && z >= 4) band(o, z);
  };
  POSE[PATIENT] = function (m, ch, R, r, t, T, o, C) {
    const u = T > 0 ? clamp(t / T, 0, 1) : 0, z = C.hz[r], pain = (1 - ss(0.5, 1, u)) * (0.6 + 0.4 * Math.sin(t * 1.7 + r)) * ss(0.05, 0.25, C.cap[r]), w = Math.sin(t * 5.4) * 0.03 * pain, kick = 0.10 * pain * Math.sin(t * 2.3 + r);
    trunk(ch, R, 0.115 + 0.02 * pain, -1.36 + 0.05 * pain + w, 0.05 * Math.sin(t * 1.1) * pain, 0);
    leg(ch, R, true, z === 6 ? 0.60 : 0.42 + kick, R.ha + 0.02 + Math.max(0, kick) * 0.4, 0.14); leg(ch, R, false, z === 7 ? 0.60 : 0.56 - kick, R.ha + 0.02 + Math.max(0, -kick) * 0.4, 0.14);
    ch.neck.rotation.set(0.10 + 0.25 * pain, 0.45 * Math.sin(t * 0.8 + r), 0.1);
    up(ch);
    // one hand has hold of the man who came, the other is in the dirt
    const l = z !== 4 && z !== 6;
    arm(ch, true, 0.15, 0.40, -0.3); arm(ch, false, 0.15, 0.40, -0.3);
    ch.parts.la.updateWorldMatrix(false, true); ch.parts.ra.updateWorldMatrix(false, true);
    if (o && o._act && o._act.f > 0.6 && nearer(ch, o.char, "forearmL", "forearmR", A1) && C.cap[r] > 0.12) touch(m, l, A1, "grip", ss(1, 1.8, t), 0.7, -0.4, 0.2);
    loc(ch, l ? -0.40 : 0.40, 0.03, -0.30 + 0.06 * Math.sin(t * 1.3), A1); touch(m, !l, A1, "open", 1, 0.8, -0.2, -0.6);
  };
  /* HIT, AND NOBODY WITH HIM. The fall leaves him where it leaves him; in a breath
     or two he has rolled over onto his side round it, his knees come up, both his
     hands go to the place, and he rocks. Less and less, as there is less of him. */
  POSE[HURT] = function (m, ch, R, r, t, T, o, C) {
    const z = C.hz[r], w = ss(0.12, 0.45, C.cap[r]), sp = 1.1 + hash(r, 2) * 0.8, k = Math.sin(t * sp * 2 + r) * w, writhe = Math.sin(t * sp * 0.63 + r * 3) * w;
    trunk(ch, R, 0.125, -1.12 + 0.07 * k, 0.10 * writhe, 0);
    const up_ = z >= 6 ? 0.06 : 0;
    leg(ch, R, true, (z === 7 ? 0.52 : 0.36) + 0.05 * writhe, R.ha + 0.03 + up_ + 0.03 * Math.max(0, k), 0.05); leg(ch, R, false, (z === 6 ? 0.54 : 0.40) - 0.07 * writhe, R.ha + 0.03 + up_, 0.02);
    ch.neck.rotation.set(0.45 - 0.55 * Math.max(0, writhe), 0.25 * k, 0.12);
    up(ch);
    if (z === 4 || z === 5) {                      // (the arm: held against him by the other one)
      arm(ch, z === 4, -0.7, 0.05, -1.5, -0.4); (z === 4 ? ch.parts.la : ch.parts.ra).updateWorldMatrix(false, true);
      hole(ch, z, A1); touch(m, z !== 4, A1, "grip", 1, 0.1, -0.8, 0.6); grip(m, z === 4, "fist");
    } else {
      if (z === 1) on(ch, "jaw", A1); else if (z >= 6) thigh(ch, R, z === 6, A1); else hole(ch, z, A1);
      for (let i = 0; i < 2; i++) {
        const l = !i, under = m._act.side1 < 0 === l;
        if (under && z >= 6) { arm(ch, l, -1.15, 0.05, -1.95, -0.25); grip(m, l, "fist"); continue; }      // (the arm he lies on does not reach his leg: it is doubled up in front of his face)
        A2.copy(A1); off(ch, A2, l ? 0.04 : -0.04, 0.02, i ? 0.03 : -0.02); touch(m, l, A2, "grip", 1, under ? -0.1 : 0.55, -0.6, under ? 0.9 : 0.1);
      }
    }
  };
  // left on his back, seen to or past caring: he breathes, and looks at the sky
  POSE[SUPINE] = function (m, ch, R, r, t, T, o, C) {
    const z = C.hz[r], awake = ss(0.10, 0.2, C.cap[r]), b = Math.sin(t * (1.9 - 0.7 * awake) + r) * 0.012;
    trunk(ch, R, 0.115, -1.40 + b, 0, 0);
    leg(ch, R, true, z === 6 || !(awake > 0.5) ? 0.60 : 0.46, R.ha + 0.02, 0.14); leg(ch, R, false, 0.58, R.ha + 0.02, 0.20);
    ch.neck.rotation.set(0.12, (0.5 * Math.sin(t * 0.16 + r * 1.7)) * awake + 0.5 * (1 - awake), 0.05);
    const l = z !== 4; arm(ch, !l, 0.15, 0.42, -0.35); arm(ch, l, 0.10, 0.35, -0.5);
    up(ch); grip(m, !l, "relaxed");
    if (awake > 0) { hole(ch, z, A1); touch(m, l, A1, "open", awake); } else grip(m, l, "relaxed");
  };
  /* DRAGGED BY THE BACK OF HIS VEST: his head and shoulders off the ground, his heels cutting two lines */
  POSE[DRAGGED] = function (m, ch, R, r, t, T, o) {
    const j = Math.sin(o && o.char.phase ? o.char.phase * 2 : t * 6.2);
    trunk(ch, R, 0.115, -0.66 + 0.03 * j, 0.05 * j, 0.04 * Math.sin(t * 3.1));
    leg(ch, R, true, 0.60, R.ha + 0.01, 0.10); leg(ch, R, false, 0.57, R.ha + 0.015, 0.22);
    ch.neck.rotation.set(0.42 + 0.05 * j, 0.25 * Math.sin(t * 1.4), 0.2);
    arm(ch, true, 0.35, 0.42, -0.25); arm(ch, false, 0.20, 0.55, -0.45); grip(m, true, "relaxed"); grip(m, false, "relaxed");
    up(ch);
  };
  POSE[DRAGGER] = function (m, ch, R, r, t, T, o) {
    const j = Math.sin(ch.phase ? ch.phase * 2 : t * 6.2);
    trunk(ch, R, R.hip + (R.model ? R.model.position.y : 0), 0.74 + 0.04 * j, 0.52, -0.10);
    ch.neck.rotation.set(-0.40, -0.55 - 0.6 * ss(0.4, 0.6, Math.sin(t * 0.9)), 0.1);        // (forward, where he is taking him; now and then back at the ones shooting)
    up(ch);
    if (o && on(o.char, "backCollar", A1)) touch(m, true, A1, "grip", 1, 0.4, -0.3, -1);
    if (beat(m._act, 0, t, 0.1)) { snd(m, "cloth", 0.8); say(m, ["I've got you! I've got you!", "Come on! Come on!", "Cover me! I've got him!"], 1); }
  };
  /* ACROSS HIS SHOULDER. Down on a knee over him, both arms under him, the
     heave (his legs do it, not his back), a step to catch the weight, and he
     stands up into the walk with the man's belly on his left shoulder, one arm
     round the backs of his knees and his rifle in the other hand. */
  function loadK(A, t, T) { return A.k === ACT.lift ? ss(0.38, 0.86, t / (T || 2.4)) : A.k === ACT.set ? 1 - ss(0.12, 0.66, t / (T || 1.7)) : 1; }
  POSE[ACT.lift] = POSE[ACT.carry] = POSE[ACT.set] = function (m, ch, R, r, t, T) {
    const A = m._act, k = loadK(A, t, T), u = T > 0 ? t / T : 1;
    stow(m, "side");
    if (A.k !== ACT.carry) {
      const down = A.k === ACT.lift ? 1 - ss(0.52, 0.95, u) : ss(0.05, 0.5, u) * (1 - ss(0.8, 1, u) * 0.6), h = lerp(R.hip - 0.03, R.T * 0.985 + 0.03, down);
      trunk(ch, R, h, lerp(0.22, 0.95 - 0.35 * k, down), 0, -0.05 * k);
      if (down > 0.75) { shin(ch, R, true, 0.06, 0.05); leg(ch, R, false, 0.30, R.ha, 0.14); }
      else { leg(ch, R, true, -0.16 * down, R.ha + 0.05 * down, 0.08); leg(ch, R, false, 0.22 * down + 0.05, R.ha, 0.12); }
      ch.neck.rotation.set(lerp(-0.1, 0.35, down), 0, 0);
    } else {
      const s = Math.sin(ch.phase || 0);
      trunk(ch, R, R.hip + (R.model ? R.model.position.y : 0), 0.24, 0.04 * s, -0.07 + 0.03 * s);
      ch.neck.rotation.set(-0.12, -0.12, 0.05);
    }
    if (beat(A, 0, u, A.k === ACT.lift ? 0.4 : 0.05)) { snd(m, "cloth", 0.8); if (A.k === ACT.lift) say(m, ["Up you come.", "I've got him. Moving!", "Hold on to me."], 1); }
    if (A.k === ACT.set && beat(A, 1, u, 0.6)) snd(m, "thud", 0.35);
    up(ch);
  };
  // after the man on him has been put where he is: the arm round his legs (both under him, on the way up)
  function bearerHands(m, o) {
    const ch = m.char, A = m._act, k = loadK(A, A.t, A.T);
    if (A.k !== ACT.lift && A.k !== ACT.carry && A.k !== ACT.set) return;
    up(o.char); ch.body.updateWorldMatrix(true, false);
    on(o.char, "thighBackL", A1); on(o.char, "thighBackR", A2); A1.lerp(A2, 0.5); off(ch, A1, 0, 0, 0.05);
    if (k < 1) { nearer(ch, o.char, "waistL", "waistR", A2); A2.lerp(A1, k); A1.copy(A2); }
    touch(m, true, A1, "grip", 1, 0.9, -0.3, 0.5);
    // the other hand under his back, then on the rifle, so it does not swing
    if (k < 0.85) { nearer(ch, o.char, "ribsL", "ribsR", A1); A1.y -= 0.03; }
    loc(ch, -0.30, 0.80, 0.10 + 0.05 * Math.sin(ch.phase || 0), A2); A1.lerp(A2, k < 0.85 ? ss(0.5, 0.85, k) : 1);
    if (k >= 0.85) A1.copy(A2);
    touch(m, false, A1, "grip", 1, 0.6, -0.5, -0.4);
  }
  POSE[ACT.carried] = function (m, ch, R, r, t, T, o) {
    // (o: the man under him, posed already this frame)
    if (!o || !o._act) { POSE[SUPINE].apply(null, arguments); return; }
    const A = m._act, B = o._act, k = loadK(B, B.t, B.T), g = m.group, og = o.group, sway = Math.sin(o.char.phase || 0) * 0.04, p = ch.parts, l = ch.low;
    trunk(ch, R, lerp(0.115, R.hip, k), lerp(-1.36, 1.95 + sway, k), 0, 0);
    // his legs, from bent on the ground to hanging down the other man's front
    leg(ch, R, true, 0.55, R.ha + 0.02, 0.12); leg(ch, R, false, 0.50, R.ha + 0.02, 0.12);
    const hang = ss(0.15, 0.7, k);
    for (let i = 0; i < 2; i++) { const q = i ? R.rt : R.lf, f = p[q].userData.foot, sd = i ? -1 : 1; p[q].rotation.set(lerp(p[q].rotation.x, 0.10 + 0.05 * i + sway, hang), 0, sd * lerp(0.12, 0.05, hang)); if (l[q]) l[q].rotation.x = lerp(l[q].rotation.x, 0.50 - 0.08 * i, hang); if (f) f.rotation.x = lerp(f.rotation.x, 0.5, hang); }
    if (k > 0 && k < 1) footing(ch, R);
    ch.neck.rotation.set(0.5 * k + 0.1, 0.2, 0.1);
    // where he is: from the ground beside him, up and over, with his hips just ahead of the shoulder
    og.updateMatrixWorld(true); joint(o.char.parts.la, A1);
    const yaw = og.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw), set = B.k === ACT.set;
    A1.y += 0.11; A1.x += fx * 0.15; A1.z += fz * 0.15;
    // (where he lay; or where he is being put, which is where the core will have him: a stride ahead, across)
    const x0 = set ? og.position.x + fx * 0.7 : A.g[0], z0 = set ? og.position.z + fz * 0.7 : A.g[2], y1 = set ? MS.ground(x0, z0) : A.g[1], y0 = set ? yaw + Math.PI / 2 + A.yT : A.y0;
    // (up in front of him first, leant on him, and then over)
    const kx = ss(0.35, 1, k), ky = ss(0, 0.85, k);
    g.position.set(lerp(x0, A1.x, kx) + fx * 0.22 * Math.sin(Math.PI * k), lerp(y1, A1.y - R.hip, ky) + Math.sin(Math.PI * k) * 0.08, lerp(z0, A1.z, kx) + fz * 0.22 * Math.sin(Math.PI * k));
    A.wy = y0 + turn_(yaw + Math.PI - y0) * ss(0, 0.6, k);
    g.rotation.set(0, A.wy, 0, "YXZ");
    // his arms hang straight down, whichever way up he is
    const a = -(ch.body.rotation.x) * k; arm(ch, true, a + 0.10 + sway * 2, 0.10, -0.15); arm(ch, false, a - 0.05 - sway * 2, 0.12, -0.22); grip(m, true, "relaxed"); grip(m, false, "relaxed");
    up(ch);
  };
  function turn_(d) { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
  /* ------------------------------------------------------------ PUTTING HIS HANDS UP, and after */
  // both hands on the back of his head, his elbows out
  function headHands(m, ch, k) { for (let i = 0; i < 2; i++) { const l = !i; on(ch, l ? "napeL" : "napeR", A1); touch(m, l, A1, "open", k, 1, 0.25, -0.15); } }
  POSE[ACT.yield] = function (m, ch, R, r, t) {
    // (the arms are the rig's own hands-up; he keeps his eyes on the muzzle, and his knees are not steady)
    ch.neck.rotation.y += 0.05 * Math.sin(t * 1.3 + r); ch.body.rotation.z += 0.012 * Math.sin(t * 9 + r);
    if (beat(m._act, 0, t, 0.3)) say(m, ["Don't shoot! Don't shoot!", "I surrender!", "Okay! Okay! I'm done!", "No! No! Please!"], 0);
  };
  POSE[ACT.kneel] = function (m, ch, R, r, t) {
    const b = Math.sin(t * 2.4 + r) * 0.015;
    kneel(ch, R, 0.04 + b, 0, true);
    ch.neck.rotation.set(0.28, 0.10 * Math.sin(t * 0.9 + r), 0);
    up(ch); headHands(m, ch, 1);
  };
  POSE[ACT.marched] = function (m, ch, R, r, t) { bow(ch, 0.07); ch.neck.rotation.set(0.30, 0.12 * Math.sin(t * 0.6 + r), 0); up(ch); headHands(m, ch, 1); };
  POSE[ACT.seated] = function (m, ch, R, r, t) {
    const down = ss(6, 9, t);                                  // (after a while nobody minds where his hands are)
    sit(ch, R, 0.28 + 0.14 * down + Math.sin(t * 1.3 + r) * 0.015, r, true);
    ch.neck.rotation.set(0.32 + 0.12 * down, 0.35 * Math.sin(t * 0.19 + r) * down, 0);
    up(ch);
    for (let i = 0; i < 2; i++) {
      const l = !i; on(ch, l ? "napeL" : "napeR", A1);
      if (down > 0) { A2.copy(A1); overKnee(m, ch, R, l, -0.06, 0.02, 0.06); A1.lerp(A2, 1 - down); if (down < 1) off(ch, A1, (l ? 1 : -1) * 0.18 * Math.sin(Math.PI * down), 0, 0.2 * Math.sin(Math.PI * down)); }     // (round his head, not through it)
      touch(m, l, A1, down > 0.5 ? "relaxed" : "open", 1, lerp(1, 0.5, down), lerp(0.25, -0.9, down), lerp(-0.15, 0.1, down));
    }
  };
  POSE[ACT.cover] = POSE[ACT.guard] = function (m, ch, R, r, t, T, o, C) {
    const A = m._act, p = C.actO[r], a = p >= 0 ? C.act[p] : 0;
    if (a === ACT.yield && beat(A, 0, t, 0.4)) say(m, ["Hands! Let me see your hands!", "Drop it! Drop it!", "Hands up! Don't move!"], 0);
    if (a === ACT.kneel && beat(A, 1, t, 0)) say(m, ["On your knees!", "Get down! Knees!"], 0.6);
    if (a === ACT.marched && beat(A, 2, t, 0.8)) say(m, ["Up. Walk.", "Move. That way."], 1);
    if (a === ACT.seated && beat(A, 3, t, 0.5)) say(m, ["Sit. Stay there.", "Down. Don't get up."], 1);
  };
  /* HE IS SEARCHED: from behind, both hands down both sides, ribs, belt, pockets, legs, a pat and a squeeze at each */
  const FEEL = [["ribsL", "ribsR"], ["waistL", "waistR"], ["pocketL", "pocketR"], ["thighL", "thighR"]];
  POSE[ACT.search] = function (m, ch, R, r, t, T, o) {
    if (!o) return;
    stow(m, "back");
    const u = clamp(t / (T || 3.6), 0, 0.999), q = Math.min(FEEL.length - 0.001, Math.max(0, (u - 0.08) / 0.84) * FEEL.length), i0 = q | 0, f = q - i0, in_ = ss(0, 0.10, u) * (1 - ss(0.92, 1, u));
    // (the man is on his knees: he goes down after his hands, onto one of his own, his head to the side of him)
    const low = ss(1.6, 2.6, q), h = lerp(R.hip - 0.12, R.T * 0.985 + 0.03, low);
    trunk(ch, R, h, lerp(0.62, 0.42, low), 0, -0.20);
    if (low > 0.9) { shin(ch, R, true, 0.06, 0.06); leg(ch, R, false, 0.26, R.ha, 0.22); }
    else { leg(ch, R, true, lerp(0.12, -0.30, low), R.ha + 0.06 * low, 0.10); leg(ch, R, false, lerp(-0.16, 0.26, low), R.ha + 0.05 * Math.sin(Math.PI * low), lerp(0.12, 0.22, low)); }
    ch.neck.rotation.set(0.12, 0.2 * Math.sin(t * 1.6), 0);
    up(ch); on(o.char, "back", A4); ground(m, A4, 0.34, 0.60);
    for (let i = 0; i < 2; i++) {
      const l = !i; on(o.char, FEEL[i0][i], A1);
      if (i0 + 1 < FEEL.length && f > 0.72) { on(o.char, FEEL[i0 + 1][i], A2); A1.lerp(A2, ss(0.72, 1, f)); }
      off(ch, A1, (l ? 1 : -1) * (0.02 + Math.max(0, Math.sin(f * Math.PI * 4)) * 0.035 * (f < 0.72 ? 1 : 0)), 0, -0.02);
      loc(ch, l ? 0.24 : -0.24, 0.72, 0.26, A2); A2.lerp(A1, in_);
      touch(m, l, A2, "open", 1, 0.9, -0.5, -0.2);
    }
    const n = (q * 2) | 0; if (n !== m._act.n) { m._act.n = n; snd(m, "cloth", 0.4); }
  };
  POSE[ACT.walk] = function (m, ch, R, r, t, T, o, C) {
    const z = C.hz[r], l = z !== 4;                              // (the hand that holds it)
    stow(m, "back");
    bow(ch, 0.16); ch.neck.rotation.set(0.24, 0.1 * Math.sin(t * 0.7), z === 5 ? 0.08 : -0.08);
    if (z === 4 || z === 5) { arm(ch, !l, -0.35, 0.05, -1.45, -0.85); grip(m, !l, "fist"); }
    up(ch); hole(ch, z, A1); touch(m, l, A1, "grip", 1, 0.4, -0.9, 0.2);
  };
  /* ------------------------------------------------------------ THE HAND SIGNALS: his left arm, whole, so the last man sees it */
  POSE[ACT.sign] = function (m, ch, R, r, t, T) {
    const k = m._act.v, u = T > 0 ? t / T : 0, w = ss(0, 0.22, u) * (1 - ss(0.82, 1, u)), P = ch.parts.la, L = ch.low.la;
    let x = -2.9, z = 0.2, e = -0.1, by = 0, ny = 0;
    if (k === SIGN.go) { const c = ss(0.34, 0.46, u) - ss(0.52, 0.60, u) + ss(0.64, 0.76, u); x = lerp(-3.0, -1.45, c); e = -0.15; ny = 0.7 * (1 - ss(0.3, 0.42, u)); }
    else if (k === SIGN.down) { const c = 0.5 - 0.5 * Math.cos(u * Math.PI * 6); x = -0.75 - 0.35 * c; z = 1.1; ny = 0.6; }
    else if (k === SIGN.left) { x = -1.35; z = 1.45; ny = 0.9 * (0.5 + 0.5 * Math.sin(u * 9)); by = 0.25; }
    else if (k === SIGN.right) { x = -1.55; z = -0.95; e = -0.25; ny = -0.8; by = -0.45; }
    else if (k === SIGN.back) { const c = ss(0.3, 0.44, u) - ss(0.5, 0.6, u) + ss(0.62, 0.76, u); x = lerp(-2.7, -0.6, c); z = 0.55; e = lerp(-0.5, -1.7, c); ny = 0.9; by = 0.35; }
    else if (k === SIGN.there) { x = -1.55; z = 0.05; e = -0.05 - 0.12 * Math.max(0, Math.sin(u * 14)); ny = 0.55 * ss(0.5, 0.6, u) * (1 - ss(0.72, 0.8, u)); }
    // (flat on his face the arm goes up off the ground from the shoulder, not down through it)
    x -= ch.body.rotation.x * ss(0.7, 1.2, ch.body.rotation.x);
    ch.body.rotation.y += by * w;
    P.rotation.set(lerp(P.rotation.x, x, w), lerp(P.rotation.y, 0, w), lerp(P.rotation.z, z, w)); if (L) L.rotation.set(lerp(L.rotation.x, e, w), 0, 0);
    P.position.z *= 1 - w;
    ch.neck.rotation.y = lerp(ch.neck.rotation.y, ny, w);
    grip(m, true, k === SIGN.there ? "point" : "open");
    if (beat(m._act, 0, u, 0.25)) say(m, k === SIGN.go ? ["Moving! Go!", "On me! Go!"] : k === SIGN.back ? ["Fall back! Fall back!", "Back! Get back!"] : k === SIGN.there ? ["Contact! There!", "There! In front!"] : k === SIGN.down ? ["Hold here! Get down!"] : k === SIGN.left ? ["Left! Go left!"] : ["Right! Go right!"], 1.5);
  };
  /* IT HAS STOPPED. He looks at it, hits the magazine home from underneath, pulls the
     handle back and lets it go; or strips the magazine out and starts again. */
  POSE[ACT.jam] = function (m, ch, R, r, t, T) {
    const A = m._act, u = T > 0 ? t / T : 0, full = A.v === 2, s = ch.sockets && ch.sockets.rightHand;
    if (!s) return;
    if (full && beat(A, 5, u, 0)) try { CBZ.soldier.reload(ch, { dur: T * 0.6 }); } catch (e) {}
    if (beat(A, 0, t, 0.02)) { snd(m, "empty", 0.6); say(m, ["Stoppage!", "It's jammed!"], 1.5); }
    const k = full ? clamp((u - 0.58) / 0.42, 0, 1) : u;
    if (full && k <= 0) return;
    const env = ss(0, 0.1, k) * (1 - ss(0.92, 1, k));
    ch.neck.rotation.x = lerp(ch.neck.rotation.x, 0.42, env);
    up(ch);
    joint(s, A4); const e = ch.body.matrixWorld.elements, n = 1 / (Math.hypot(e[8], e[9], e[10]) || 1);
    const tap = ss(0.20, 0.28, k) * (1 - ss(0.28, 0.36, k)), to = ss(0.38, 0.52, k), rack = ss(0.55, 0.66, k) * (1 - ss(0.70, 0.74, k));
    // under the magazine, then the handle at the top rear
    A1.set(A4.x + (e[8] * 0.11 - e[4] * (0.24 - 0.09 * tap)) * n, A4.y + (e[9] * 0.11 - e[5] * (0.24 - 0.09 * tap)) * n, A4.z + (e[10] * 0.11 - e[6] * (0.24 - 0.09 * tap)) * n);
    A2.set(A4.x + (e[4] * 0.12 - e[8] * (0.05 + 0.11 * rack)) * n, A4.y + (e[5] * 0.12 - e[9] * (0.05 + 0.11 * rack)) * n, A4.z + (e[6] * 0.12 - e[10] * (0.05 + 0.11 * rack)) * n);
    A1.lerp(A2, to); touch(m, true, A1, to > 0.5 ? "grip" : "open", env, 0.7, -0.7, -0.2);
    if (beat(A, 1, k, 0.28)) snd(m, "click", 0.7);
    if (beat(A, 2, k, 0.62)) snd(m, "rack", 0.7);
  };
  /* TWO MAGAZINES OFF A MATE, or whatever a dead man had left */
  POSE[ACT.take] = function (m, ch, R, r, t, T, o, C) {
    const A = m._act, mate = A.v !== 2, p = C.actO[r], u = (t % 1.7) / 1.7, get = ss(0.05, 0.35, u) * (1 - ss(0.45, 0.80, u)), n = (t / 1.7) | 0;
    if (p < 0) return;
    if (!mate) kneel(ch, R, 0.74, 0); else bow(ch, 0.12);
    ch.neck.rotation.set(mate ? 0.16 : 0.32, 0, 0);
    up(ch);
    if (mate && o) { on(o.char, "chest", A1); on(ch, "chest", A2); A1.lerp(A2, 0.45); A1.y -= 0.05; }
    else if (o && on(o.char, n % 2 ? "liver" : "chestL", A1)) A1.y += 0.03;
    else A1.set(C.x[p], C.y[p] + 0.22, C.z[p]);
    if (!mate) ground(m, A1);
    on(ch, "waistL", A2); off(ch, A2, 0.02, 0.02, 0.05);
    A2.lerp(A1, get); touch(m, true, A2, get > 0.6 || u > 0.4 ? "grip" : "open");
    inHand(m, true, "mag", u > 0.42 && u < 0.84);
    if (n !== A.n && u > 0.8) { A.n = n; snd(m, "click", 0.35); }
    if (mate && beat(A, 0, t, 0.1)) say(m, ["I'm out! Give me a mag!", "Need ammo!", "Last mag!"], 0.8);
  };
  POSE[ACT.give] = function (m, ch, R, r, t, T, o) {
    const u = (t % 1.7) / 1.7, out = ss(0.02, 0.32, u) * (1 - ss(0.50, 0.75, u));
    ch.body.rotation.y += 0.12 * out; up(ch);
    on(ch, "waistL", A2); if (o) { on(o.char, "chest", A1); on(ch, "chest", A3); A1.lerp(A3, 0.55); } else loc(ch, 0.05, 0.95, 0.45, A1);
    A2.lerp(A1, out); touch(m, true, A2, "grip");
    inHand(m, true, "mag", u > 0.08 && u <= 0.42);
  };
  /* ------------------------------------------------------------ HOLD OF AN ANIMAL (melee.js mobHold: what he has hold of, where it is, how far through a blow he is)
     On its back with a forearm across its throat and his feet round its ribs; down at a
     hind leg with his shoulder in it; on a foreleg, or in its ribs with a hand full of
     hide and the other one hitting. When it is over, on his knees on it with both. */
  POSE[CLING] = function (m, ch, R, r, t) {
    const G = m._grab, A = m._act, H = G.b.bodyH || 1.2, jolt = 0.05 * Math.sin(t * 8.3 + r) + 0.035 * Math.sin(t * 13.1 + r * 2);
    const flat = A.flat, low = G.at === "leg" || G.at === "rump";
    A4.set(G.hx, G.hy, G.hz);
    if (flat) {
      const back = ss(0.30, 0.72, G.p) * (1 - ss(0.86, 1, G.p));
      if (G.at === "neck") trunk(ch, R, R.T * 0.985 + 0.03, 0.95 + jolt, 0, jolt); else trunk(ch, R, R.T * 0.985 + 0.03, 0.62 - 0.42 * back + jolt * 0.5, 0.22 * back);
      shin(ch, R, true, 0.10, 0.14); if (G.at === "leg" || G.at === "rump") leg(ch, R, false, 0.34, R.ha, 0.2); else shin(ch, R, false, 0.10, 0.14);
    } else if (G.at === "neck") {
      const h = Math.max(R.hip * 0.95, H * 0.70 + 0.10);
      trunk(ch, R, h, 0.92 + jolt, jolt, jolt * 1.6);
      leg(ch, R, true, 0.20 + jolt, h - 0.52, 0.62); leg(ch, R, false, 0.12 - jolt, h - 0.55, 0.62);
    } else if (G.at === "leg" || G.at === "rump") {
      trunk(ch, R, R.T * 0.985 + 0.05, 0.95 + jolt, 0, jolt); shin(ch, R, true, 0.12, 0.1); leg(ch, R, false, -0.10 + jolt, R.ha, 0.25);
    } else {
      const cock = G.at === "rib" ? ss(0.30, 0.75, G.p) * (1 - ss(0.86, 1, G.p)) : 0;
      trunk(ch, R, R.hip * 0.84, 0.50 + jolt, -0.45 * cock + 0.2 * ss(0.86, 1, G.p), jolt);
      leg(ch, R, true, 0.26, R.ha, 0.12); leg(ch, R, false, -0.34, R.ha + 0.03, 0.16);
    }
    ch.neck.rotation.set(low && !flat ? 0.30 : -0.18 + jolt, G.at === "rib" || flat ? 0 : 0.55, 0);
    up(ch);
    // the hand that hits: up behind his ear, down into it, and it stays in it a moment
    if (G.at === "neck") {
      A1.copy(A4); A2.copy(A4); off(ch, A1, -0.10, 0.02, 0.06); off(ch, A2, 0.06, -0.05, 0.02);
      touch(m, true, A1, "grip", 1, 0.8, -0.5, 0.1); touch(m, false, A2, "fist", 1, 0.8, -0.6, 0);
    } else {
      A1.copy(A4); off(ch, A1, G.at === "rump" ? 0.20 : 0.10, low ? -0.06 : 0.04, low ? 0.05 : -0.04);
      touch(m, true, A1, "grip", 1, 0.7, -0.6, 0);
      const p = G.p, holds = !flat && G.at !== "rib", in_ = ss(0.84, 1, p), cock = (holds && low ? 0 : ss(holds ? 0.5 : 0.22, 0.74, p)) * (1 - in_);
      // where it lands, where it holds on between (a foreleg, a hind leg), and where it is drawn back to
      A3.copy(A4); off(ch, A3, -0.06, 0, 0.04);
      if (holds) { A2.copy(A4); off(ch, A2, G.at === "rump" ? -0.20 : -0.08, low ? 0.10 : -0.08, 0.02); A3.lerp(A2, low ? 1 : ss(0, 0.25, p) * (1 - in_)); }
      const slam = flat && (G.n & 1) === 0;                            // (every other one he comes down on it with the side of his fist)
      joint(ch.parts.ra, A2); off(ch, A2, -0.10, flat ? (slam ? 0.44 : 0.22) : 0.02, flat ? -0.04 : -0.22);
      A3.lerp(A2, cock);
      touch(m, false, A3, holds && cock < 0.2 ? "grip" : "fist", 1, 0.7, flat ? 0.1 : -0.3, -0.6);
    }
    if (G.n !== A.n) { if (A.n >= 0 && G.n > 0) snd(m, "punch", 0.5); A.n = G.n; }
    if (beat(A, 0, t, 0.15)) { snd(m, "cloth", 0.7); say(m, low ? ["I've got its leg!", "Pull it over!"] : G.at === "neck" ? ["Get on it! Get on it!", "I've got its neck!"] : ["Hold it! Hold it!", "Get hold of it!"], 2); }
    if (G.down && !(A.beats & 2)) { A.beats |= 2; snd(m, "thud", 0.7); say(m, ["It's down! Get on it!", "Keep it down!", "Hold it down!"], 1.2); }
    if (!G.down) A.beats &= ~2;
  };
  /* ------------------------------------------------------------ THE GUNNER'S MATE
     Down on the side the belt goes in, holding it up level with the tray so
     it runs, looking out over the gun for where they fall. The gun runs dry:
     he has the next belt out of his pouch and laid across, and slaps the
     gunner on the shoulder: it is loaded. The gunner is hit: he rolls him
     off it and gets his own hands on it. */
  const FAR = ["fifty", "one hundred", "one fifty", "two hundred", "two fifty", "three hundred", "three fifty", "four hundred", "four fifty", "five hundred"];
  POSE[ACT.feed] = function (m, ch, R, r, t, T, o, C) {
    const A = m._act, p = C.actO[r], flat = m.stance === "prone", now = MS.t(), oc = o && o.char;
    if (p < 0) return;
    if (m.armed) stow(m, "back");
    if (!flat) kneel(ch, R, 0.42, -0.2);
    // the left side of the gun, a hand ahead of the grip
    up(ch);
    if (oc && oc.sockets && oc.sockets.rightHand && !o.dead && !o.downed) { joint(oc.sockets.rightHand, A4); off(oc, A4, 0.07, 0.06, 0.13); }
    else { const h = C.heading[p], q = C.post[p] === 2, d = q ? 1.05 : 0.45; A4.set(C.x[p] + Math.sin(h) * d, C.y[p] + (q ? 0.26 : 0.85), C.z[p] + Math.cos(h) * d); }
    if (A.v === 9) {
      // it is his now: both hands on it, and it comes out from under the man
      const u = clamp(t / (T || 1.8), 0, 1), pull = ss(0.35, 0.85, u), get = ss(0, 0.25, u);
      A4.y = MS.ground(A4.x, A4.z) + 0.16 + 0.12 * pull;
      ch.neck.rotation.set(flat ? -0.25 : 0.35, -0.5 * (1 - pull), 0); up(ch);
      if (flat) { joint(ch.neck, A3); off(ch, A3, 0, 0, 0.36); A3.y = MS.ground(A3.x, A3.z) + 0.17; } else loc(ch, 0, 0.62, 0.38, A3);
      A4.lerp(A3, pull * 0.8);
      if (!flat) ground(m, A4);
      A1.copy(A4); off(ch, A1, 0.17, 0.02, 0.08); off(ch, A4, -0.08, 0, -0.10);
      if (A.hL) { A1.lerpVectors(A.hL, P1.copy(A1), get); A4.lerpVectors(A.hR, P1.copy(A4), get); }      // (from the belt he was holding)
      touch(m, true, A1, "grip", 1, 0.7, -0.6, 0.1); touch(m, false, A4, "grip", 1, 0.5, -0.5, 0.2);
      if (beat(A, 1, u, 0.12)) say(m, ["Gunner's hit! I've got the gun!", "I'm on the gun!"], 0.4);
      if (beat(A, 2, u, 0.7)) snd(m, "rack", 0.8);
      if (A.p_belt) A.p_belt.visible = false;
      return;
    }
    // loading: reloadT is what the gunner has left to wait
    const wait = C.reloadT[p]; if (wait > 0) { if (!(A.rl > 0) || wait > A.rl) A.rT = wait; A.rl = wait; A.up = now; } else { if (A.rl > 0) { A.rl = 0; A.up = now; } }
    const u = wait > 0 ? 1 - wait / Math.max(0.5, A.rT) : 1, dry = wait > 0, slap = !dry && A.rT > 0 ? ss(0, 0.12, now - A.up) * (1 - ss(0.24, 0.5, now - A.up)) : 0;
    const shot = now - C.flashT[p], run = shot < 0.5 ? 1 : 0, look = dry ? 1 : 0.5 + 0.5 * Math.sin(now * 0.5 + r) > 0.62 ? 1 : 0;
    A.lk = A.lk == null ? look : A.lk + (look - A.lk) * Math.min(1, STEP * 7);
    ch.neck.rotation.set(flat ? lerp(-0.52, -0.16, A.lk) : lerp(-0.18, 0.26, A.lk), lerp(0.28, -0.42, A.lk), 0);
    up(ch);
    // (his own pouch, then the tray)
    on(ch, "waistL", A2); if (flat) off(ch, A2, 0.10, 0.02, 0.12);
    const over = dry ? ss(0.45, 0.72, u) : 1, bag = dry ? 1 - ss(0.20, 0.45, u) : 0;
    A.bag = A.bag == null ? bag : A.bag + (bag - A.bag) * Math.min(1, STEP * 9);
    const out = 1 - A.bag;
    A1.copy(A4); off(ch, A1, 0.21, -0.04 + 0.012 * run * Math.sin(now * 70), 0.02); A3.copy(A2).lerp(A1, out);
    if (!flat) ground(m, A4, 0.34, 0.55);
    touch(m, true, A3, "grip", 1, 0.7, -0.7, 0.1);
    if (!A.hL) { A.hL = new V3(); A.hR = new V3(); }
    A.hL.copy(A3);
    // his right: under the belt by the tray; closes the cover on it; then the man's shoulder
    A1.copy(A4); off(ch, A1, 0.045, dry ? 0.07 * (1 - ss(0.72, 0.86, u)) : -0.035, 0.01);
    if (slap > 0 && oc && on(oc, "shoulderTopL", P1)) { P1.y += 0.03; A1.lerp(P1, slap); }
    A.hR.copy(A1);
    touch(m, false, A1, slap > 0.3 ? "open" : "grip", 1, 0.5, -0.5, 0.2);
    belt(m, ch, dry ? u > 0.2 : true, over);
    if (dry && beat(A, 3, u, 0.05)) { say(m, ["Belt! Belt!", "Loading!"], 1.2); snd(m, "empty", 0.4); }
    if (dry && beat(A, 4, u, 0.45)) snd(m, "cloth", 0.5);
    if (dry && beat(A, 5, u, 0.84)) snd(m, "click", 0.8);
    if (!dry && A.beats & 32 && slap > 0.8) { A.beats &= ~(8 | 16 | 32); say(m, ["Loaded!", "You're up!", "Loaded! Go!"], 0.5); }
    // what he sees, called to the man who has his eye on the sight
    const tg = C.tgt[p];
    if (!dry && run && tg >= 0 && now > (A.call || 0)) {
      A.call = now + 9 + 8 * hash(r, (now * 3) | 0);
      const d = Math.hypot(C.x[tg] - C.x[p], C.z[tg] - C.z[p]), i = Math.round(d / 50) - 1;
      if (i >= 0 && i < FAR.length) { const w = FAR[i].charAt(0).toUpperCase() + FAR[i].slice(1); say(m, C.spd[tg] > 1.5 ? [w + "! They're moving!", w + "! Running!"] : [w + "! Keep it on them!", w + "! Low! Stay low!"], 2.6); }
    }
  };
  /* the belt between his left hand and the tray, hanging by its own weight */
  function belt(m, ch, yes, over) {
    const A = m._act; let b = A.p_belt;
    if (!yes || !A.near) { if (b) b.visible = false; return; }
    if (!b) { b = A.p_belt = prop("belt"); ch.group.add(b); A.props.push(b); }
    b.visible = true;
    const s = ch.sockets && ch.sockets.leftHand; if (!s) return;
    // from his palm to the gun (over: how much of the way it has been laid; what has not been hangs off his hand), in his own group's metres
    P1.copy(A4); ch.group.worldToLocal(P1); joint(s, A2); ch.group.worldToLocal(A2); A2.y -= 0.02;
    const n = b.children.length, dx = P1.x - A2.x, dy = P1.y - A2.y, dz = P1.z - A2.z;
    for (let i = 0; i < n; i++) {
      const l = b.children[i], q = i / (n - 1), a = q * over;
      l.position.set(A2.x + dx * a, A2.y + dy * a - 0.20 * q * (1 - over) - 0.16 * q * (1 - q) * over, A2.z + dz * a);
      l.rotation.set(0, Math.PI / 2, 1.3 * (1 - over) + 0.5 * (q - 0.5) * over);
    }
  }
  /* ------------------------------------------------------------ AFTER: a hand on a neck, on a shoulder */
  POSE[ACT.check] = function (m, ch, R, r, t, T, o, C) {
    const u = t / (T || 4.2), p = C.actO[r], in_ = ss(0.05, 0.25, u) * (1 - ss(0.62, 0.78, u)), no = ss(0.66, 0.72, u) * (1 - ss(0.92, 1, u));
    if (p < 0) return;
    kneel(ch, R, 0.80 - 0.25 * ss(0.62, 0.8, u), 0);
    ch.neck.rotation.set(0.34, 0.16 * Math.sin(t * 6.5) * no, 0.12 * in_);
    up(ch);
    if (!(o && nearer(ch, o.char, "neckSideL", "neckSideR", A1))) A1.set(C.x[p], C.y[p] + 0.18, C.z[p]);
    ground(m, A1);
    overKnee(m, ch, R, false, 0, 0.06, 0.06); A2.copy(A1); if (!(o && nearer(ch, o.char, "neckSideL", "neckSideR", A1))) A1.set(C.x[p], C.y[p] + 0.18, C.z[p]);
    A2.lerp(A1, in_); touch(m, true, A2, "open", 1, 0.5, -0.8, -0.2);
  };
  POSE[ACT.count] = function (m, ch, R, r, t, T, o, C) {
    const u = t / (T || 2.4), q = C.actO[r], in_ = ss(0.05, 0.30, u) * (1 - ss(0.72, 0.95, u)), low = q >= 0 && (C.post[q] > 0 || C.down[q]), nod = Math.max(0, Math.sin(t * 5)) * ss(0.45, 0.5, u) * (1 - ss(0.75, 0.8, u));
    if (low) kneel(ch, R, 0.26, 0); else bow(ch, 0.05);
    ch.neck.rotation.set((low ? 0.2 : 0.06) + 0.13 * nod, 0, 0);
    up(ch);
    if (o && nearer(ch, o.char, "shoulderTopR", "shoulderTopL", A1)) { A1.y += 0.02; ground(m, A1, 0.34, 0.60); loc(ch, 0.22, 0.55, 0.20, A3); A3.lerp(A1, in_); touch(m, true, A3, "open", 1, 0.6, -0.8, -0.2); }
    if (beat(m._act, 0, u, 0.25)) say(m, q >= 0 && C.down[q] ? ["We'll get you out of here.", "You're going home."] : ["You good?", "You hit?", "How many mags you got?", "You all right?"], 1.5);
  };

  /* HIS HANDS HAVE TO GET THERE. The core leaves a man seven or eight tenths of a
     metre from the one he is with; bent over him that is a hand short on some
     bodies. What is missing he leans in by, a little at a time: his whole body
     slides that way (never more than a foot; most: more, for a man who has to
     come round to the wound), the way anybody shuffles closer. */
  let STEP = 0.03;
  function ground(m, at, most, reach) {
    const g = m.group.position, A = m._act, x = at.x - g.x + A.dx, z = at.z - g.z + A.dz, h = Math.hypot(x, z), d = h > 1e-3 ? clamp(h - (reach || 0.50), 0, most || 0.34) / h : 0, k = Math.min(1, STEP * 5);
    A.sx += (x * d - A.sx) * k; A.sz += (z * d - A.sz) * k;
  }

  /* ============================================================ EVERY FRAME */
  const MS = { t: function () { return 0; }, C: null, ref: null, ghost: null, ground: function () { return 0; }, kit: function () { return "pro"; } };
  const LIVE = [], FIRST = [], THEN = [], LAST = []; let TURN = 0;
  const set_ = function (L) { const o = {}; L.forEach(function (k) { o[k] = 1; }); return o; };
  const THERE = set_([ACT.rouse, ACT.search, ACT.check, ACT.count, ACT.take, ACT.feed]);      // (only once he has got to where it is done)
  // on his back, or his seat: which way round he lies is ours to say
  const SUP = set_([PATIENT, DRAGGED, SUPINE, HURT, ACT.prop, ACT.tq]);
  /* A MAN OF THE LINE OF BATTLE (an ancient army, src/battle/legion.js): his shield, his spear, his sword */
  POSE[LINE] = function (m, ch, R, r, t, T, o, C) { CBZ.warLegion.pose(m, ch, R, C, m.row, m._act.a, STEP, MS.t()); };
  // his posture is not the one tick.js lieOnGround lays along the ground
  const PLUMB = set_([ACT.tq, ACT.prop, ACT.carried, ACT.rest, ACT.drink, ACT.stare, ACT.seated, ACT.kneel, ACT.walk, ACT.yield, ACT.marched, ACT.rouse, ACT.take, ACT.check, ACT.count, ACT.lift, ACT.set, ACT.carry, ACT.search, AIDER, DRAGGER]);
  // sat or knelt on it: his seat and his knees follow the slope, his back does not
  const SEAT = set_([ACT.tq, ACT.prop, ACT.rest, ACT.drink, ACT.stare, ACT.seated, ACT.kneel, ACT.rouse, ACT.check, AIDER]);
  // both his hands are at something else: no rifle in them
  const HANDS = set_([ACT.tq, ACT.rest, ACT.drink, ACT.stare, ACT.search, ACT.walk, ACT.lift, ACT.carry, ACT.set, AIDER, ACT.feed]);
  // off the ground he gets by way of one knee
  const LOW = set_([PATIENT, SUPINE, HURT, AIDER, ACT.kneel, ACT.tq, ACT.prop, ACT.rest, ACT.drink, ACT.stare, ACT.seated]), FEET = set_([ACT.walk, ACT.yield, ACT.marched, ACT.count, ACT.cover, ACT.guard, LINE]);
  // posed before whoever has his hands on them
  const PASSIVE = set_([PATIENT, HURT, SUPINE, DRAGGED, ACT.frozen, ACT.kneel, ACT.seated, ACT.prop]);
  // what he is doing, for the page: the core's act, or his side of an aid, or how he lies
  function kindOf(C, r, m) {
    const a = C.act[r];
    if (a) return a === ACT.sweep || THERE[a] && !(C.actE[r] > 0) ? 0 : a;
    const p = C.aidOn[r];
    if (p >= 0) return C.drg[r] === 1 ? DRAGGER : C.aidEnd[r] > 0 && C.postT[r] <= 0 ? AIDER : 0;
    if (C.down[r] !== 1) return m && m._leg && !C.down[r] && C.life[r] === 1 ? LINE : 0;
    const b = C.aidBy[r];
    if (b >= 0 && C.aidOn[b] === r) { if (C.drg[b] === 1) return DRAGGED; if (C.aidEnd[b] > 0 && C.postT[b] <= 0) return PATIENT; }
    if (!m || C.spd[r] > 0.05) return 0;
    if (C.tied[r] !== 1 && C.cap[r] > 0.13 && MS.t() - (m._fellAt || -99) > 1.6 + 1.8 * hash(r, 11)) return HURT;
    return m._back ? SUPINE : 0;
  }
  const W = CBZ.warActing = {
    mute: false, drop: null, ACT: ACT,
    // (mass.js begin: the battle's clock, its columns, its rows' bodies)
    open: function (o) {
      for (let i = LIVE.length - 1; i >= 0; i--) W.clear(LIVE[i]);
      LIVE.length = 0; saidAt = -9;
      MS.t = o.t; MS.C = o.C; MS.ref = o.ref; MS.ghost = o.ghost; MS.ground = o.ground; MS.kit = o.kit; W.drop = o.drop;
    },
    // a battle with no infantry core in it (bare hands and animals): there are only the page's own men
    alone: function (t, ground) { MS.t = t; MS.C = null; MS.ground = ground; },
    // is this row lying there shot (as against on his feet with his hands up, or walking himself out)
    lies: function (C, r) { return C.down[r] === 1 && !(C.act && C.act[r] === ACT.walk); },
    /* THE BODY FOR HIS ROW, before the animator (mass.js puppetSync, after its own): his hands up, his rifle down, not lying in a fall any more */
    sync: function (m, C, r) {
      if (!C.act) return;
      const a = C.act[r], ch = m.char, k = kindOf(C, r, m);
      m._hands = !!HANDS[k];
      if (C.down[r] === 2) {
        m.downed = false; m.routed = false; m.tgt = null; m.sees = false; m.inCover = false;
        if (m._weaponProp) {
          // (he lets it go in front of you; a man taken before you came near has none)
          if (a === ACT.yield && MS.t() - C.actT[r] < 1.5 && m.group.visible && W.drop) { W.drop(m); snd(m, "metal_hit", 0.35); }
          else { if (m._weaponProp.parent) m._weaponProp.parent.remove(m._weaponProp); m._weaponProp = null; m._weaponPropId = null; }
        }
        m.armed = false;
        if (ch) ch.surrender = a === ACT.yield;
      } else if (ch && ch.surrender) ch.surrender = false;
      // (up off the ground, whatever he fell in: it is not holding him there any more)
      if (!m.downed && ch && ch.fall && ch.fall.on && C.down[r]) ch.fall.on = false;
      if (a === ACT.cover || a === ACT.guard) {
        const p = C.actO[r], o = p >= 0 ? MS.ref(p) || MS.ghost(p) : null;
        if (o && C.supp[r] < 1) { m.tgt = o; m.sees = C.postT[r] <= 0; }
      } else if (k && k !== ACT.sign && k !== LINE) { m.sees = false; m.tgt = null; }
    },
    // before the animator: its own pose, not ours
    undo: function (m) {
      const A = m._act; if (!A || !A.has) return;
      A.has = false;
      if (m.dead) { W.clear(m, true); return; }                 // (the fall has him: it goes on from the picture as it stood)
      write(A.R.J, A.a);
      const g = m.group;
      if (m.puppet) { g.position.set(A.g[0], A.g[1], A.g[2]); g.rotation.set(A.g[3], A.g[4], A.g[5], A.go); }
      else g.rotation.set(A.g[3], g.rotation.y, A.g[5], A.go);        // (one of the page's own: where he stands and faces is the step's to say, and it has)
    },
    // he has just been given a body, and has been at this for a while: no getting into it
    settle: function (m) { m._snap = true; },
    // the last thing on the rigs this frame
    late: function (list, dt) {
      const C = MS.C ? MS.C() : null; if (C && !C.act) return;
      const cam = CBZ.camera.position, now = MS.t();
      FIRST.length = THEN.length = LAST.length = 0; STEP = dt; TURN++;
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (!m.puppet && m.char && m.group) { mine(m, cam, now); continue; }
        if (!C || !m.puppet || !m.char || !m.group) { if (m._act) W.clear(m, m.dead); continue; }
        const r = m.row; let A = m._act;
        if (m.dead) { if (A) W.clear(m, true); continue; }
        const dx = m.pos.x - cam.x, dz = m.pos.z - cam.z, d2 = dx * dx + dz * dz, k = m.group.visible && d2 < RANGE * RANGE && C.life[r] !== 4 ? kindOf(C, r, m) : 0;
        if (k && C.tied[r] === 1 && m._band === undefined && C.hz[r] > 3) band(m, C.hz[r]);
        if (m._cry > 0 && now > m._cry) cry(m, C, r, now);
        if (!k && !(A && (A.k || A.f < 1 || A.yo))) { m._plumb = false; m._snap = false; if (m._leg) CBZ.warLegion.aside(m, C, r, false); continue; }
        if (!A) { A = fresh(m); if (!A) continue; LIVE.push(m); }
        A.near = d2 < (k === LINE ? 16 * 16 : 34 * 34);      // (there are sixty of those before the lens: the exact arm for the nearest)
        if (m._leg && k !== LINE) CBZ.warLegion.aside(m, C, r, !!LOW[k]);
        const o = k === AIDER || k === DRAGGER ? C.aidOn[r] : k === PATIENT || k === DRAGGED ? C.aidBy[r] : k && k < 40 ? C.actO[r] : -1;
        read(A.R.J, A.a); A.has = true;
        const g = m.group, q = A.g; q[0] = g.position.x; q[1] = g.position.y; q[2] = g.position.z; q[3] = g.rotation.x; q[4] = g.rotation.y; q[5] = g.rotation.z; A.go = g.rotation.order;
        if (k !== A.k) change(m, A, k, C, r, now);
        A.o = o;
        // (a rank farther off is drawn every other frame, half of it at a time)
        if (k === LINE && A.f >= 1 && A.drawn && d2 > 30 * 30 && (TURN + r & 1)) { write(A.R.J, A.d); continue; }
        // its clock: from when the hands got there (actE set), else from when he began
        A.t = k >= 40 ? now - A.t0 : k ? now - C.actT[r] : 0;
        A.T = k === AIDER ? Math.max(1, C.aidEnd[r] - A.t0) : k === PATIENT ? Math.max(1, C.aidEnd[o] - A.t0) : k && k < 40 && C.actE[r] > 0 ? C.actE[r] - C.actT[r] : 0;
        if (k && k < 40) A.v = C.actV[r];
        m._plumb = !!PLUMB[k]; m._snap = false;
        (k === ACT.carried ? LAST : PASSIVE[k] ? FIRST : THEN).push(m);
      }
      for (let i = 0; i < FIRST.length; i++) { draw(FIRST[i], C, dt); up(FIRST[i].char); }
      for (let i = 0; i < THEN.length; i++) draw(THEN[i], C, dt);
      for (let i = 0; i < LAST.length; i++) { const m = LAST[i]; draw(m, C, dt); const b = body(m._act.o); if (b && b._act && b._act.has) { bearerHands(b, m); read(b._act.R.J, b._act.d); } }
      if (CBZ.warLegion) CBZ.warLegion.cloth(list, cam);
    },
    /* WHAT THE CORE SAID (mass.js massEvents): somebody near the lens has gone down. His
       mate calls it, and he does, for as long as nobody comes. */
    event: function (what, a, b) {
      const m = MS.ref(a);
      if (what === "down" && m && m.puppet) { m._fellAt = MS.t(); m._cry = MS.t() + 2.2 + 3 * hash(a, 4); m._cries = 0; }
    },
    /* WHERE HE IS LOOKING, for a lens in his head (camera/ride.js): his own hands, or the
       man he is with. False when this is no business of ours. */
    eyes: function (m, out) {
      const A = m && m._act;
      if (!A || !A.k || A.f < 0.3 || !A.has) return false;
      if (A.k === ACT.tq || A.k === ACT.jam) { joint((m.char.sockets && m.char.sockets.leftHand) || m.char.low.la, out); return true; }
      const o = A.o >= 0 ? body(A.o) : null;
      if (o && (A.k === AIDER || A.k === ACT.rouse || A.k === ACT.search || A.k === ACT.check || A.k === ACT.count || A.k === ACT.take || A.k === ACT.lift)) { on(o.char, "chest", out); return true; }
      return false;
    },
    // the lens in his head has put his rifle back up in front of him: the hand that clears it goes on it again
    over: function (m) { const A = m && m._act, C = MS.C && MS.C(); if (A && C && A.has && A.k === ACT.jam) POSE[ACT.jam](m, m.char, A.R, m.row, A.t, A.T, null, C); },
    // he is put away, killed, or given to somebody else: nothing of ours stays on him (but what is tied on)
    clear: function (m, dead) {
      const A = m._act; m._plumb = false; m._hands = false; if (!dead) m._back = false; m._cry = 0;
      if (!A) return;
      if (!dead) W.undo(m); A.has = false; unstow(m);
      for (let i = 0; i < A.props.length; i++) if (A.props[i].parent) A.props[i].parent.remove(A.props[i]);
      if (!dead) hands(m, A); m._act = null;
      if (m.char && m.puppet) m.char.surrender = false;
      const i = LIVE.indexOf(m); if (i >= 0) LIVE.splice(i, 1);
    },
    live: function () { return LIVE; },
    /* FOR THE CROWD'S BAKE (massdraw.js): frame t (0..1) of a rig held in one of these, nobody
       else there. Its own animator's pose goes back on first, every time (undo's reason). */
    still: function (ch, what, t) {
      const R = R_(ch); if (!R) return false;
      const line = what.slice(0, 3) === "leg", gait = line ? CBZ.warLegion.pace(what) : what === "march" ? 1.3 : 0;      // (how fast his own animator walks him under it)
      const n = R.J.length * 8, first = t <= 0, go = function (v, dt) { write(R.J, ch._warAnim); CBZ.animChar(ch, v, dt); read(R.J, ch._warAnim); };
      if (!ch._warClean) { ch._warClean = new Float32Array(n); ch._warAnim = new Float32Array(n); read(R.J, ch._warClean); }
      if (first) { ch._warAnim.set(ch._warClean); ch.surrender = what === "hands"; ch.group.position.set(0, 0, 0); ch.group.rotation.set(0, 0, 0); for (let i = 0; i < 60; i++) go(gait, 1 / 60); }
      if (gait) {
        // (one step of the bake is a sixteenth of a stride, from where the phase is nought)
        if (first) { const p0 = ch.phase; go(gait, 1 / 60); ch._warDt = Math.PI * 2 / 16 / Math.max(1e-4, ch.phase - p0) / 60; ch.phase = 0; for (let i = 0; i < 16; i++) go(gait, ch._warDt); }
        else go(gait, ch._warDt);
      } else go(0, 1 / 60);
      const m = { char: ch, group: ch.group, row: 1, _act: null, armed: false, _weaponProp: null, pos: ch.group.position }; fresh(m); m._act.near = true; m._act.k = -1; SLOPE = 0;
      const C = { hz: [0, 7], cap: [1, 0.6], down: [0, 1], post: [0, 0], act: [0, 0], actO: [-1, -1] }, s = Math.sin(t * Math.PI * 2);
      if (line) CBZ.warLegion.still(m, ch, R, what, t, ch._warAnim);
      else if (what === "hang") {
        // over somebody's left shoulder: the bearer stands at the origin and faces +Z (POSE carried)
        trunk(ch, R, R.hip, 1.95 + 0.03 * s, 0, 0);
        for (let i = 0; i < 2; i++) { const q = i ? R.rt : R.lf, p = ch.parts[q], f = p.userData.foot; p.rotation.set(0.10 + 0.05 * i + 0.03 * s, 0, (i ? -1 : 1) * 0.05); root(R, p); if (ch.low[q]) ch.low[q].rotation.set(0.50 - 0.08 * i, 0, 0); if (f) f.rotation.set(0.5, 0, 0); }
        ch.neck.rotation.set(0.6, 0.2, 0.1);
        for (let i = 0; i < 2; i++) arm(ch, !i, -ch.body.rotation.x + 0.1 - 0.15 * i, 0.10, -0.18);
        ch.group.rotation.set(0, Math.PI, 0); ch.group.position.set(0.17, 0.655, 0.30);
      } else if (what !== "hands") {
        const k = what === "sit" ? ACT.stare : what === "captive" ? ACT.seated : what === "kneel" ? ACT.kneel : ACT.marched;
        POSE[k](m, ch, R, 1, (k === ACT.seated ? 12 : 2) + 1.2 * s, 0, null, C);
      }
      m._act = null;
      return true;
    },
    // the tools, for whoever poses a body in a file of his own (src/battle/legion.js)
    rig: { of: R_, trunk: trunk, leg: leg, grip: grip, touch: touch, loc: loc, up: up, joint: joint, mix: mix, ss: ss, lerp: lerp, clamp: clamp, hash: hash, say: say, snd: snd },
  };
  function fresh(m) {
    const R = R_(m.char); if (!R) return null;
    const n = R.J.length * 8;
    return (m._act = { R: R, a: new Float32Array(n), p: new Float32Array(n), d: new Float32Array(n), has: false, drawn: false, near: true, k: 0, f: 1, T0: 0.5, t0: 0, t: 0, T: 0, v: 0, beats: 0, n: -1, o: -1,
      sx: 0, sz: 0, dx: 0, dz: 0, wy: 0, y0: 0, yT: 0, yo: 0, turn: false, ro: 0, rn: 0, side: 0, slope: 0, tp: 0, tr: 0, tx: 1e9, tz: 0, via: 0,
      g: [0, 0, 0, 0, 0, 0], go: "XYZ", props: [], gun: null, gp: null, hl: null, hr: null });
  }
  function hands(m, A) { const ch = m.char; if (ch && ch.setHandPose) { if (A.hl != null) ch.setHandPose("l", A.hl); if (A.hr != null) ch.setHandPose("r", A.hr); } A.hl = A.hr = null; }
  // he calls for somebody: what is wrong, or for whoever sees to it; less of it each time
  const CRY = { 4: ["My arm!", "I'm hit! My arm!"], 5: ["My arm!", "I'm hit! My arm!"], 6: ["My leg!", "I'm hit! My leg!"], 7: ["My leg!", "I'm hit! My leg!"] };
  function cry(m, C, r, now) {
    m._cry = 0;
    if (C.down[r] !== 1 || C.cap[r] < 0.15 || C.tied[r] === 1 || C.act[r] || (C.aidBy[r] >= 0 && C.aidOn[C.aidBy[r]] === r) || m._cries > 3) return;
    if (say(m, m._cries === 0 && CRY[C.hz[r]] || (m._cries & 1 ? (C.anc && C.anc[r] ? ["Brothers! Here!", "Get me up!"] : ["Medic!", "Medic! Over here!"]) : ["I'm hit!", "Somebody help me!", "Don't leave me here!"]), 2.2)) m._cries++;
    m._cry = now + 5 + 6 * hash(r, 20 + m._cries);
  }
  // from one act into the next: from the picture as it stands
  const SLOW = {}; SLOW[ACT.prop] = 1.3; SLOW[PATIENT] = 1.0; SLOW[HURT] = 1.5; SLOW[SUPINE] = 1.4; SLOW[ACT.tq] = 0.9; SLOW[ACT.rest] = SLOW[ACT.drink] = SLOW[ACT.stare] = 1.1; SLOW[ACT.kneel] = 0.8; SLOW[ACT.seated] = 1.1; SLOW[ACT.sign] = 0.12; SLOW[ACT.jam] = 0.2; SLOW[ACT.yield] = 0.35; SLOW[DRAGGED] = 0.6; SLOW[ACT.marched] = 0.9;
  function change(m, A, k, C, r, now) {
    const was = A.k, y = m.group.rotation.y;
    if (A.drawn) A.p.set(A.d); else { read(A.R.J, A.p); A.wy = y; A.yT = 0; }
    A.k = k; A.f = 0; A.beats = 0; A.n = -1; A.t0 = now; A.y0 = A.wy; A.turn = true;
    // up off the ground by way of one knee; and down onto both of them the same way (0 neither, 1 up, 2 down)
    A.via = LOW[was] && (FEET[k] || !k && !m.downed && m.stance !== "prone") ? 1 : (k === ACT.kneel || k === AIDER) && A.R.model && A.p[5] > -0.2 ? 2 : 0;
    A.T0 = A.via ? (m.speed > 1 ? 0.6 : was === AIDER || A.via > 1 ? 0.9 : was === ACT.kneel ? 1.1 : 1.5) : SLOW[k] || (k ? 0.45 : SLOW[was] ? Math.min(1, SLOW[was]) : 0.45);
    // (off the shoulder and onto the ground, or picked up off it: he is where the other man's arms had him already)
    if ((was === ACT.lift && k === ACT.carry) || (was === ACT.carry && k === ACT.set)) A.T0 = 0.18;
    if (k === ACT.carried) A.T0 = 0.5;
    /* WHICH WAY UP HE IS. Lying on his face his head is ahead of him; on his back it is
       behind him. From one to the other a man rolls over along his own length, he does not
       sit up and spin: the same picture is written down again the other way round, and the
       roll is taken out of the whole body while the limbs find their places. */
    const face = chestUp(A), want = SUP[k] ? 1 : !k && m.downed ? -1 : 0;
    if (want && face * want < -0.5) { overturn(A); A.wy += Math.PI; A.yT = A.yT ? 0 : Math.PI; A.ro = hash(r, 9) < 0.5 ? Math.PI : -Math.PI; A.T0 = Math.max(A.T0, 1.0); }
    if (k === DRAGGED) A.yT = Math.PI;                          // (his head to the man who has him by the collar)
    else if (!SUP[k] && k !== ACT.carried && !(want < 0)) A.yT = 0;
    // curled up round it: over on one side or the other
    A.side0 = A.side; A.side1 = k === HURT ? (C.hz[r] === 4 || C.hz[r] === 6 ? -1 : C.hz[r] === 5 || C.hz[r] === 7 ? 1 : hash(r, 9) < 0.5 ? 1 : -1) * 1.05 : 0;
    m._back = !!SUP[k] && k !== ACT.tq || (!!m._back && m.downed && !!k);
    // (given a body in the middle of it: he is in it)
    if (m._snap || now - (!k || k >= 40 ? A.t0 : C.actT[r]) > 4 && was === 0 && !A.drawn && k && k < 40 && !m._seen) { A.f = 1; A.via = 0; A.ro = 0; A.turn = false; A.side = A.side1; A.slope = SEAT[k] ? 1 : 0; }
    m._seen = true;
    for (let i = 0; i < A.props.length; i++) A.props[i].visible = false;
    hands(m, A); unstow(m);
  }
  // 1 on his back, -1 on his face, 0 upright: in the picture he starts from
  function chestUp(A) { const i = A.R.model ? 8 : 0, B = A.p; Q1.set(B[i], B[i + 1], B[i + 2], B[i + 3]); if (A.R.model) { Q2.set(B[0], B[1], B[2], B[3]); Q1.premultiply(Q2); } return P1.set(0, 0, 1).applyQuaternion(Q1).y; }
  /* The picture p, written for a body whose group is turned about: half a turn round
     and half a turn over. X is that (a half turn about his own side-to-side line, at
     the height of his middle): the model keeps upright, its children take X. */
  const HP = 0.115, QX = new THREE.Quaternion(1, 0, 0, 0);     // (HP: the line he rolls about, lying)
  function overturn(A) {
    const B = A.p, J = A.R.J, top = A.R.model, H = A.R.hipM * 2;
    for (let i = 0, k = 0; i < J.length; i++, k += 8) {
      if (J[i] === top) {
        Q1.set(B[k], B[k + 1], B[k + 2], B[k + 3]).premultiply(QX).multiply(QX); P1.set(0, -H * A.R.s, 0).applyQuaternion(Q1);
        B[k] = Q1.x; B[k + 1] = Q1.y; B[k + 2] = Q1.z; B[k + 3] = Q1.w; B[k + 4] += P1.x; B[k + 5] = 2 * HP - B[k + 5] + P1.y; B[k + 6] = -B[k + 6] + P1.z;
      } else if (J[i].parent === top) {
        Q1.set(B[k], B[k + 1], B[k + 2], B[k + 3]).premultiply(QX); B[k] = Q1.x; B[k + 1] = Q1.y; B[k + 2] = Q1.z; B[k + 3] = Q1.w;
        B[k + 5] = H - B[k + 5]; B[k + 6] = -B[k + 6];
      }
    }
  }
  /* HALF WAY FROM ONE POSTURE TO ANOTHER HIS LEGS GO THROUGH THE FLOOR: each joint is
     between its two ends and the foot is not. He is as high as his feet and his knees make him. */
  function footing(ch, R) {
    if (!R.model || Math.abs(R.model.quaternion.x) > 0.05) return;
    const h = R.hip + R.model.position.y; let up_ = 0;
    for (let i = 0; i < 2; i++) {
      const p = ch.parts[i ? R.rt : R.lf], l = ch.low[i ? R.rt : R.lf]; if (!l) return;
      const kn = h + P1.set(0, -R.T, 0).applyQuaternion(p.quaternion).y, sh = P1.set(0, -R.S, 0).applyQuaternion(l.quaternion).applyQuaternion(p.quaternion).y;
      up_ = Math.max(up_, 0.02 - kn, 0.004 + (R.ha - 0.012) * clamp(-sh / R.S, 0, 1) - kn - sh);
    }
    R.model.position.y += up_;
  }
  /* ONE OF THE PAGE'S OWN (bare hands, or the man you are): what he does of ours is hang on to an animal, or stand in the line of battle */
  function mine(m, cam, now) {
    const G = m._grab, hang = !!G && !m.dead && G.b && now - G.t < 0.2 && G.t <= now, line = !hang && m._leg && !m.dead && !m.downed && !m.fled && m.row >= 0 && MS.C, on_ = hang || line; let A = m._act;
    if (!on_ && !A) return;
    const x = m.pos.x - cam.x, z = m.pos.z - cam.z, d2 = x * x + z * z;
    // (thrown off, or down: he is falling, and that is somebody else's)
    if (m.dead || !hang && (m.ko > 0 || m._tossed || m._apeHeld || m._apeFlying || m.char.koPose || (m.char.fall && m.char.fall.on)) || d2 > RANGE * RANGE || !m.group.visible) { if (A) W.clear(m, m.dead); return; }
    if (!A) { A = fresh(m); if (!A) return; LIVE.push(m); }
    const k = hang ? CLING : line ? LINE : 0;
    if (!k && !A.k && A.f >= 1) { W.clear(m); return; }
    A.near = d2 < 34 * 34; A.o = -1;
    read(A.R.J, A.a); A.has = true;
    const g = m.group, q = A.g; q[3] = g.rotation.x; q[4] = g.rotation.y; q[5] = g.rotation.z; A.go = g.rotation.order;
    if (k !== A.k) { change(m, A, k, null, m.i, now); A.T0 = 0.35; if (hang) A.flat = G.down; }
    else if (hang && G.down !== A.flat) { A.flat = G.down; if (A.drawn) { A.p.set(A.d); A.f = 0; A.T0 = 0.4; A.via = 0; } }      // (over it goes, and him with it: down onto his knees on it, or up off them)
    A.t = k ? now - A.t0 : 0; A.T = 0;
    THEN.push(m);
  }
  let TMP = null, TMQ = null;
  function draw(m, C, dt) {
    const A = m._act, g = m.group, r = m.puppet ? m.row : m.i, k = A.k, f = POSE[k], ch = m.char, J = A.R.J, y = SUP[k] ? C.heading[r] : g.rotation.y;
    A.f = Math.min(1, A.f + dt / A.T0);
    const w = A.f * A.f * (3 - 2 * A.f);
    // the shuffle in, and out again when there is nobody there
    if (!SEAT[k] && k !== ACT.take && k !== ACT.search && k !== ACT.count && k !== ACT.feed || k === ACT.prop || k === ACT.tq) { const d = Math.max(0, 1 - dt * 4); A.sx *= d; A.sz *= d; if (Math.abs(A.sx) + Math.abs(A.sz) < 0.002) A.sx = A.sz = 0; }
    A.dx = A.sx; A.dz = A.sz;
    if (A.dx || A.dz) { const y0 = MS.ground(g.position.x, g.position.z); g.position.x += A.dx; g.position.z += A.dz; g.position.y += clamp(MS.ground(g.position.x, g.position.z) - y0, -0.3, 0.3); }
    if (k !== ACT.carried) {
      // which way round he is: ours while it is catching up with the core's, or he lies the other way about
      const d = turn_(y + A.yT - A.wy), st = dt * 4.2;
      if (A.turn && Math.abs(d) > st) A.wy += Math.sign(d) * st; else { A.wy = y + A.yT; A.turn = false; }
      A.yo = turn_(A.wy - g.rotation.y); if (Math.abs(A.yo) < 1e-3) A.yo = 0;
      // the ground under a man sitting or kneeling on it
      A.slope += ((SEAT[k] ? 1 : 0) - A.slope) * Math.min(1, dt * 4); if (A.slope < 0.01) A.slope = 0;
      if (A.slope) {
        const x = g.position.x, z = g.position.z;
        if (Math.abs(x - A.tx) + Math.abs(z - A.tz) > 0.05 || A.ty !== A.wy) { const fx = Math.sin(A.wy), fz = Math.cos(A.wy); A.tx = x; A.tz = z; A.ty = A.wy;
          A.tp = clamp(Math.atan2(MS.ground(x + fx * 0.4, z + fz * 0.4) - MS.ground(x - fx * 0.2, z - fz * 0.2), 0.6), -0.45, 0.45); A.tr = clamp(Math.atan2(MS.ground(x - fz * 0.2, z + fx * 0.2) - MS.ground(x + fz * 0.2, z - fx * 0.2), 0.4), -0.35, 0.35); }
      }
      if (A.ro) { A.rn = A.ro * (1 - w); if (A.f >= 1) A.ro = A.rn = 0; }
      A.side += (A.side1 - A.side) * Math.min(1, dt * 3); if (Math.abs(A.side) < 0.01 && !A.side1) A.side = 0;
      const lean = A.rn + A.side + (A.side1 ? 0.07 * Math.sin(A.t * 1.7 + r) * ss(0.12, 0.45, C.cap[r]) : 0);
      if (A.yo || A.slope || lean) {
        const c = Math.cos(A.yo);
        g.rotation.set(g.rotation.x * c - A.tp * A.slope, A.wy, g.rotation.z * c - A.tr * A.slope, "YXZ");
        // (on his side he is as deep as his shoulders are wide)
        if (lean) { const sn = Math.sin(lean); Q1.setFromAxisAngle(P1.set(0, 0, 1), lean); P1.set(HP * sn, HP - HP * Math.cos(lean) + 0.09 * Math.abs(sn), 0).applyQuaternion(g.quaternion); g.position.add(P1); g.quaternion.multiply(Q1); }
      }
    }
    SLOPE = A.slope ? A.tp * A.slope * 0.8 : 0;
    if (f) f(m, ch, A.R, r, A.t, A.T, A.o >= 0 ? body(A.o) : null, C);
    if (A.f < 1) {
      if (A.via) {
        // by way of one knee: (up) a hand on the other, and then his legs
        if (!TMP || TMP.length < A.a.length) { TMP = new Float32Array(A.a.length); TMQ = new Float32Array(A.a.length); }
        read(J, TMP); kneel(ch, A.R, A.via > 1 ? 0.12 : 0.45, 0); if (A.via < 2 && k !== ACT.marched && k !== ACT.yield) { ch.neck.rotation.set(0.05, 0, 0); arm(ch, true, 0.1, 0.25, -0.2); }
        if (A.f < 0.55) mix(J, A.p, ss(0, 0.55, A.f)); else { read(J, TMQ); write(J, TMP); mix(J, TMQ, ss(0.55, 1, A.f)); }
      } else mix(J, A.p, w);
      if (!A.ro && !A.side && k !== ACT.carried) footing(ch, A.R);
    }
    SLOPE = 0;
    read(J, A.d); A.drawn = !!A.k || A.f < 1 || !!A.yo;
  }
  function body(r) { const m = MS.ref(r); return m && m.char && m.group && (m.puppet || m.dead) && !m.ghost ? m : null; }
  }
})();
