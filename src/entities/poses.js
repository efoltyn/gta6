/* ============================================================
   entities/poses.js — SHARED STATIC-POSE REGISTRY for character rigs.

   character.js's animChar owns the LIVE animation (gait, aim, surrender/
   hands-up, punch, KO). This file adds the small library of HELD,
   non-locomotor poses a planted actor strikes at a post — a dealer's
   hands over the felt, a guard's folded arms, a croupier's hands resting
   on the table. ONE registry so BOTH the city ped brain (peds.js sets
   ped.char.pose) AND game packages (core/packages.js ctx.npc) drive the
   same poses — no per-game arm-animation code, no duplicate rigs.

   HOW IT LAYERS (the coexistence contract, verified against animChar):
     - animChar's ARM chain calls CBZ.charPoses[ch.pose](ch, dt) as a
       branch that sits AFTER aiming/cuffed/surrender/carry and BEFORE the
       default idle counter-swing. So every "owns the rig" state OUTRANKS
       a pose (HANDS-UP wins), and a WALK falls straight through to the
       gait (walk/panic override the pose) — exactly the spec precedence.
       Because the pose OWNS the arms in that frame (not a post-pass), it
       reaches its target cleanly instead of equilibrating half-way with
       the idle damp (the character.js "half-raised 40°" tug-of-war note).
     - Poses write ROTATION ONLY (upper-arm rotation.x/z + the elbow
       joint), never position.z — animChar's post-arm reset owns position.z
       and rotation.y, so a rotation-only pose composes with it conflict-free.
     - Poses damp toward their target each frame (frame-rate-independent,
       same math as animChar) so entering/leaving eases in/out and the idle
       damps reclaim the arms the instant ch.pose clears.
   "sit" is NOT here: animChar already owns a full seated pose via
   ch.sitting (office-jobs), so setCharPose maps "sit" -> ch.sitting and
   the registry never sees it.
   Determinism: pure pose math, no rng, zero allocation on the hot path.
   Revert: CBZ.CONFIG.CHAR_POSES = false (setCharPose/charPoses no-op; the
   animChar branch also self-guards on CBZ.charPoses[ch.pose] existing).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.CHAR_POSES == null) CBZ.CONFIG.CHAR_POSES = true;

  // frame-rate-independent approach (identical to character.js's damp)
  function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }
  // elbow joints only bend one way (<=0), like animChar's setElbow
  function elbow(J, x, dt, rate) { if (J) J.rotation.x = damp(J.rotation.x, Math.min(0, x), rate || 14, dt); }
  // both shoulders (x = swing, z = out) and both elbows, damped at 12
  function crowdArms(ch, dt, lx, lz, rx, rz, el, er) {
    const la = ch.parts && ch.parts.la, ra = ch.parts && ch.parts.ra, J = ch.low || {};
    if (la) { la.rotation.x = damp(la.rotation.x, lx, 12, dt); la.rotation.z = damp(la.rotation.z, lz, 12, dt); }
    if (ra) { ra.rotation.x = damp(ra.rotation.x, rx, 12, dt); ra.rotation.z = damp(ra.rotation.z, rz, 12, dt); }
    elbow(J.la, el, dt, 12); elbow(J.ra, er, dt, 12);
  }
  // rhythmic body weight shift for dance/groove poses: bob (negative = knee dip),
  // lateral hip/torso sway, forward lean, slight shoulder yaw, and subtle head nod.
  // Works for both live rigs (animChar calls lockCharacterHips at the end) and
  // crowdgpu.js bake (snapPose passes dt = 10 right before record()).
  function crowdWeight(ch, dt, bob, sway, lean, yaw, headNod) {
    if (!ch || !ch.body) return;
    const baking = dt >= 1;
    if (baking) {
      if (ch._hipCompX) { ch.body.position.x -= ch._hipCompX; ch._hipCompX = 0; }
      if (ch._hipCompY) { ch.body.position.y -= ch._hipCompY; ch._hipCompY = 0; }
      if (ch._hipCompZ) { ch.body.position.z -= ch._hipCompZ; ch._hipCompZ = 0; }
    }
    ch.bob = damp(ch.bob || 0, bob, 16, dt);
    ch.sway = damp(ch.sway || 0, sway, 14, dt);
    ch.lean = damp(ch.lean || 0, lean, 12, dt);
    ch.body.position.y = ch.bob;
    ch.body.rotation.z = ch.sway;
    ch.body.rotation.x = ch.lean;
    ch.body.rotation.y = damp(ch.body.rotation.y || 0, yaw, 14, dt);
    if (ch.neck && headNod != null) {
      ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, headNod, 14, dt);
    }
    if (baking && !ch.sitting && !ch.crouch) {
      const dip = Math.max(0, -ch.bob);
      const theta = dip > 1e-4 ? Math.min(0.45, Math.sqrt(2 * dip / 0.84)) : 0;
      const p = ch.parts, J = ch.low || {};
      if (p && p.ll) p.ll.rotation.x = -theta;
      if (p && p.rl) p.rl.rotation.x = -theta;
      if (J.ll) J.ll.rotation.x = theta * 2;
      if (J.rl) J.rl.rotation.x = theta * 2;
      if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    }
  }

  /* ---- ARMS THAT KNOW WHAT THEY ARE DOING ---------------------------------
     Owner: "people just have no control over their arms, they're being
     stupid with their arms. Especially protesters, the chef outside the
     White House." Measured on the rig (tools/arm-limit-check.mjs prints the
     same numbers): the counter pose ("table" — every vendor, cashier and the
     chef at his cart) held both fists out at SHOULDER height 60 cm in front
     of the chest, a sleepwalker; folded arms put both hands up at the CHIN
     (an elbow flexed on an untwisted shoulder swings the forearm UP, never
     across); the dealer worked at chest height; the placard's board floated
     30 cm over the hands holding it, the flag 14 cm off the fist on its
     stick. These rows now put the hands where the job is — on the counter
     at waist height, forearms ACROSS the ribs (the humerus turns in: rows
     may own shoulder twist, `twist: true`, which animChar then leaves
     alone), the board and the flag ON the fists that hold them — and every
     arm is held to its range (character.js THE ARMS HAVE A RANGE). This rig
     has broad shoulders and short forearms: a hand cannot reach a front
     pocket or the far elbow, so no pose asks it to. */
  const _ikW = new THREE.Vector3(), _ikF = new THREE.Vector3(), _ikN = new THREE.Vector3(), _ikQ = new THREE.Quaternion();
  function bodyPt(ch, x, y, z, out) { return ch.body.localToWorld(out.set(x, y, z)); }
  function bodyDir(ch, x, y, z, out) { ch.body.getWorldQuaternion(_ikQ); return out.set(x, y, z).normalize().applyQuaternion(_ikQ); }
  function sideOf(ch, arm) { const p = ch.parts && ch.parts[arm === "l" ? "la" : "ra"]; return p && p.position.x >= 0 ? 1 : -1; }
  // a fist round a pole at body-local (x, y, z): defaults to upright stick with
  // natural palm/finger vectors so elbows sit below shoulders
  function gripPole(ch, arm, x, y, z, rate, dt, nx, ny, nz, fx, fy, fz) {
    const A = CBZ.charArmTo;
    if (!A || !A.plant || !ch.body) return false;
    ch.body.updateWorldMatrix(true, false);
    const s = sideOf(ch, arm);
    if (nx == null) { nx = 0.65 * s; ny = 0; nz = 1.0; }
    if (fx == null) { fx = -1.0 * s; fy = 0; fz = 0.25; }
    const r = A.plant(ch, bodyPt(ch, x, y, z, _ikW), arm, bodyDir(ch, nx, ny, nz, _ikN), bodyDir(ch, fx, fy, fz, _ikF), 1 - Math.exp(-(rate || 10) * dt), "grip");
    ch._ikPose = ch.pose || ch._ikPose || "grip";
    return r != null;
  }
  // bent forward over legs that go on walking (crowdWeight is for who stands)
  function crowdLean(ch, dt, lean, nod) {
    if (!ch || !ch.body) return;
    ch.lean = damp(ch.lean || 0, lean, 12, dt); ch.body.rotation.x = ch.lean; if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, nod, 14, dt);
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
  }
  // shoulder x / y (twist) / z and the elbow, both arms mirrored, damped
  function armsTo(ch, dt, r, lx, ly, lz, le, rx, ry, rz, re) {
    const J = ch.low || {};
    const la = ch.parts && ch.parts.la, ra = ch.parts && ch.parts.ra;
    if (la) { la.rotation.x = damp(la.rotation.x, lx, r, dt); la.rotation.y = damp(la.rotation.y, ly, r, dt); la.rotation.z = damp(la.rotation.z, lz, r, dt); }
    if (ra) { ra.rotation.x = damp(ra.rotation.x, rx, r, dt); ra.rotation.y = damp(ra.rotation.y, ry, r, dt); ra.rotation.z = damp(ra.rotation.z, rz, r, dt); }
    elbow(J.la, le, dt, r); elbow(J.ra, re, dt, r);
  }
  // where a fist's grip actually is (world), after the solve
  const _gc = new THREE.Vector3();
  function gripAt(ch, arm, out) {
    const part = ch.parts && ch.parts[arm === "l" ? "la" : "ra"], cap = part && part.userData.cap;
    const A = CBZ.charArmTo;
    if (!cap || !A || !A.contactOf) return false;
    const pc = A.contactOf("grip");
    cap.updateMatrixWorld(true);
    return !!cap.localToWorld(out.set(pc[0] * (cap.userData.side < 0 ? -1 : 1), pc[1], pc[2]));
  }
  // the placard's grip in the body frame (rig units): the stick a forearm out
  // in front of the chest, the left fist below shoulder line, the right above it
  const PLACARD = { z: 0.50, lo: -0.32, hi: -0.04 };
  const _plA = new THREE.Quaternion(), _plB = new THREE.Quaternion(), _Z = new THREE.Vector3(0, 0, 1);
  /* ---- A CIGARETTE. People outside an office and by a wall raised a hand to their
     faces every five seconds, two hands' breadth from the mouth and with nothing in
     it. The fist goes to the mouth itself (the lips of THIS face), and the first time it
     is there the cigarette is laid into it, filter at the lips: so the filter is at
     his mouth every time his hand is. (He begins with his hand on its way up.) */
  // the right arm with the fist at the lips (shoulder x, twist, out; elbow) and with it at the waist. The first was searched
  // for on the drawn body: the grip 4.6 cm in front of the lips, no skin in the face, the elbow 9 cm under the shoulder.
  const SMK_UP = [-1.386, 0.447, 0.317, -2.134], SMK_LOW = [-0.30, 0.06, -0.20, -0.95];
  const CIG = 0.125, _mo = new THREE.Vector3(), _mA = new THREE.Vector3(), _mX = new THREE.Vector3(), _mY = new THREE.Vector3(), _mM = new THREE.Matrix4(), _mI = new THREE.Matrix4();
  function mouthAt(ch, out) { const R = ch.faceRest; ch.neck.updateMatrix(); return out.set(0, R.mouthY, R.lipZ + 0.004).applyMatrix4(ch.neck.matrix); }
  function smokeArm(ch, dt, up) {
    const s = sideOf(ch, "r"); if (!ch.neck || !ch.faceRest || !ch.body || !ch.parts) return false;
    const la = ch.parts && ch.parts.la, J = ch.low || {}, u = up * up * (3 - 2 * up);
    if (la) { la.rotation.x = damp(la.rotation.x, -0.05, 12, dt); la.rotation.z = damp(la.rotation.z, 0.08, 12, dt); } elbow(J.la, -0.2, dt, 12);
    const ra = ch.parts.ra; if (!ra) return false;
    const L = function (k) { return SMK_LOW[k] + (SMK_UP[k] - SMK_LOW[k]) * u; };
    ra.rotation.x = damp(ra.rotation.x, L(0), 16, dt); ra.rotation.y = damp(ra.rotation.y, L(1) * -s, 16, dt); ra.rotation.z = damp(ra.rotation.z, L(2) * -s, 16, dt); elbow(J.ra, L(3), dt, 16);
    return true;
  }
  let cigG = null, cigM = null, embG = null, embM = null;
  function light(ch) {
    const sock = ch.sockets && ch.sockets.rightHand, ra = ch.parts && ch.parts.ra, lo = ch.low && ch.low.ra; if (!sock || !ra || !lo) return null;
    if (!cigG) {
      const part = function (r, y0, y1, c) { const g = new THREE.CylinderGeometry(r, r, y1 - y0, 6, 1, false); g.translate(0, (y0 + y1) / 2, 0); const n = g.attributes.position.count, C = new Float32Array(n * 3); for (let i = 0; i < n; i++) { C[i * 3] = c[0]; C[i * 3 + 1] = c[1]; C[i * 3 + 2] = c[2]; } g.setAttribute("color", new THREE.BufferAttribute(C, 3)); return g; };
      const a = [part(0.0066, 0, 0.034, [0.62, 0.33, 0.12]), part(0.0064, 0.034, CIG - 0.012, [0.93, 0.92, 0.88]), part(0.0062, CIG - 0.012, CIG - 0.003, [0.30, 0.29, 0.28])], U = THREE.BufferGeometryUtils || CBZ.BGU;
      const mg = U && (U.mergeGeometries || U.mergeBufferGeometries); cigG = mg ? mg(a) : a[1]; cigM = new THREE.MeshLambertMaterial({ vertexColors: true }); cigM._shared = true;
      embG = new THREE.SphereGeometry(0.0068, 6, 4); embM = new THREE.MeshBasicMaterial({ color: 0xff5a1c }); embM._shared = true;
    }
    // (his fist is at his mouth now, as it was drawn: the arm's range has had its say)
    ch.body.updateWorldMatrix(true, true); sock.updateWorldMatrix(true, false);
    mouthAt(ch, _mo); const w = ch.body.matrixWorld; _mo.applyMatrix4(w); _mA.set(0.34 * sideOf(ch, "r"), -0.12, 1).transformDirection(w);
    // (from the lips out through the hand that holds it)
    if (gripAt(ch, "r", _mX)) { _mX.sub(_mo).normalize(); const a = _mX.dot(_mA); if (a > 0.2) _mA.lerp(_mX, a > 0.6 ? 1 : 0.6).normalize(); } _mX.set(0, 1, 0).cross(_mA).normalize(); _mY.crossVectors(_mX, _mA).normalize();
    const k = w.getMaxScaleOnAxis(); _mM.makeBasis(_mX.multiplyScalar(k), _mA.multiplyScalar(k), _mY.multiplyScalar(k)).setPosition(_mo); _mI.copy(sock.matrixWorld).invert().multiply(_mM);
    const root = new THREE.Group(), body = new THREE.Mesh(cigG, cigM), ember = new THREE.Mesh(embG, embM); body.name = "cigarette"; ember.name = "ember"; ember.position.y = CIG - 0.003; body.castShadow = ember.castShadow = false; root.add(body, ember); _mI.decompose(root.position, root.quaternion, root.scale); sock.add(root);
    return (ch._cig = { root: root, ember: ember, n: null });
  }
  // (animChar: he does something else with that hand)
  CBZ.cigOut = function (ch) { const c = ch && ch._cig; if (ch) ch._cigA = null; if (!c) return; if (c.root.parent) c.root.parent.remove(c.root); ch._cig = null; };
  // the body's own measures (rig units, body frame)
  function M(ch) {
    const S = ch.torsoShape, P = ch.profile || {};
    if (!S) return null;
    return { S, P, hip: S.hipY, sh: S.shoulderY, W: S.W, D: S.D, AX: S.AX, hk: (P.headSize || 0.6) / 0.6 };
  }

  // Each pose writes arm targets on a rig `ch`, using the SAME surface
  // animChar uses: ch.parts.{la,ra} (upper-arm pivots) + ch.low.{la,ra}
  // (elbow joints). Rates sit at/above animChar's arm rate (~14) so the pose
  // dominates the frame it owns.
  const TAU_PUSH = Math.PI * 2 / 1.7, TAU_JEER = Math.PI * 2 / 1.4, TAU_COVER = (Math.PI * 2) / 4.0;  // one breath per crowdgpu bake loop (4 s)
  const DANCE_P = 0.9375;                 // 2 beats at 128 BPM so left/right sway wraps cleanly
  const TAU_DANCE = (Math.PI * 2) / DANCE_P;
  const _gp = new window.THREE.Vector3();
  const POSES = {
    // hands low and forward over the felt (table height, not the chest) —
    // dealing / croupier; the right hand works the cards a little
    deal(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      const w = Math.sin(ch._pubT * 2.1 + (ch._pubPh || 0)) * 0.06;
      armsTo(ch, dt, 15, -0.80, 0, -0.06, -0.60, -0.80 - w, 0, 0.06, -0.60 + w);
    },
    // hands resting on the counter at waist height, arms easy, a slow weight
    // shift between them — the vendor, the cashier, the pitboss, the chef at
    // his cart (was: fists out at shoulder height, a sleepwalker)
    table(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      const s = Math.sin(ch._pubT * 0.6 + (ch._pubPh || 0)) * 0.04;
      armsTo(ch, dt, 12, -0.70 + s, 0, -0.10, -0.35, -0.70 - s, 0, 0.10, -0.35);
    },
    // arms folded: the humerus turned in so each forearm lies ACROSS the
    // ribs, level, one a hand's depth over the other (was: both fists at the
    // chin — an elbow flexed on an untwisted shoulder swings the forearm up)
    foldarms(ch, dt) {
      armsTo(ch, dt, 14, -0.75, -1.20, -0.10, -1.60, -0.82, 1.20, 0.14, -1.66);
    },
    // both hands reaching down and forward, elbows well bent — somebody
    // WORKING with their hands at knee height on the thing in front of them.
    // The paramedic's beat over a body (city/medics.js) and the shape any
    // future kneeling repair/treat verb wants; it is a row here rather than
    // arm math inside medics.js precisely so the next one is also a row.
    tend(ch, dt) {
      const J = ch.low || {}, r = 14;
      const la = ch.parts && ch.parts.la, ra = ch.parts && ch.parts.ra;
      if (la) { la.rotation.x = damp(la.rotation.x, -0.62, r, dt); la.rotation.z = damp(la.rotation.z, 0.26, r, dt); }
      if (ra) { ra.rotation.x = damp(ra.rotation.x, -0.62, r, dt); ra.rotation.z = damp(ra.rotation.z, -0.26, r, dt); }
      elbow(J.la, -1.35, dt, r); elbow(J.ra, -1.35, dt, r);
    },
    // ---- THE CROWD'S ARMS (rallies, protests, marches, a stadium). These
    // lived inside city/president_public.js; they are rows here because the
    // instanced crowd (entities/crowdgpu.js) BAKES them from this registry, so
    // a person far away and the same person as a full rig hold the same pose.
    // ch._pubT is the pose clock, ch._pubPh a per-body offset, ch._pubHype a
    // timed burst, ch._pubProp the held prop (a sign board rides the pump).
    // THE PLACARD (owner: "the way they are held and dropped is dumb"). A
    // real one is a board stapled to the top of a wooden stick, and the STICK
    // is what the hands hold: both fists round it upright in front of the
    // chest, right over left, a forearm's reach out from the body. The board
    // then rides above the head and a hand's width in front of the face, so
    // it never cuts the head, the arms or the fists. A chant (ch._pubHype)
    // pumps the whole thing up on the beat; otherwise it bobs and sways a
    // little. Both fists are SOLVED onto the stick (charArmTo grip), and the
    // prop (president_public.js giveSign: its origin is the lower grip, its
    // +y the stick) is placed on that same line every frame.
    // THE PLACARD (standing & marching). Both fists are SOLVED onto the stick
    // (charArmTo grip); character.js:syncPubProp aligns the prop after hip-lock.
    pubPlacard(ch, dt, speed) {
      ch._pubT = (ch._pubT || 0) + dt;
      const hype = (ch._pubHype || 0) > 0;
      if (hype) ch._pubHype -= dt;
      const m = M(ch);
      if (!m || !ch.body) {
        // a rig without its measures: arms up, nothing placed
        crowdArms(ch, dt, -2.4, -0.25, -2.4, 0.25, -0.6, -0.6);
        return;
      }
      const t = ch._pubT, ph = ch._pubPh || 0;
      let y0, sway, z, gap;
      if (speed > 0.2) {
        y0 = m.sh - 0.34 + 0.015 * Math.sin((ch.phase || 0) * 2);
        sway = Math.sin(ch.phase || 0) * 0.025;
        z = 0.52;
        gap = 0.28;
      } else {
        const lift = hype ? 0.14 * Math.max(0, Math.sin(t * 4.6 + ph)) : 0.02 * Math.sin(t * 1.4 + ph);
        sway = hype ? 0.06 * Math.sin(t * 2.3 + ph) : 0.03 * Math.sin(t * 0.7 + ph * 1.7);
        y0 = m.sh + PLACARD.lo + lift;
        z = PLACARD.z;
        gap = PLACARD.hi - PLACARD.lo;
      }
      // the stick leans with the sway: the upper fist rides off the line
      gripPole(ch, "l", 0, y0, z, 14, dt);
      gripPole(ch, "r", Math.sin(sway) * gap, y0 + Math.cos(sway) * gap, z, 14, dt);
    },
    // a little flag on a stick in the right hand: waved when standing, carried
    // steadily when walking, tucked back at a natural rake when running;
    // character.js:syncPubProp aligns the prop after hip-lock.
    pubFlag(ch, dt, speed) {
      ch._pubT = (ch._pubT || 0) + dt;
      const hype = (ch._pubHype || 0) > 0;
      if (hype) ch._pubHype -= dt;
      const m = M(ch);
      if (!m || !ch.body) return;
      const t = ch._pubT, ph = ch._pubPh || 0, s = sideOf(ch, "r");
      if (speed > 2.6) {
        gripPole(ch, "r", s * 0.34, m.sh - 0.22, 0.44, 14, dt,
          0.95 * s, 0.15, 0.25, -0.20 * s, 0.42, 0.88);
      } else if (speed > 0.2) {
        gripPole(ch, "r", s * 0.34, m.sh - 0.02 + 0.02 * Math.sin((ch.phase || 0) * 2), 0.52, 12, dt,
          0.95 * s, 0.08, 0.28, -0.26 * s, 0.14, 0.95);
      } else {
        const w = Math.sin(t * (hype ? 7.0 : 2.2) + ph) * (hype ? 0.22 : 0.08);
        const gx = s * (0.34 - w * 0.12);
        const gy = m.sh + 0.08 + (hype ? 0.08 * Math.abs(Math.sin(t * 7.0 + ph)) : 0);
        gripPole(ch, "r", gx, gy, 0.52, 12, dt,
          0.95 * s * Math.cos(w) - 0.08 * Math.sin(w),
          0.08 * Math.cos(w) + 0.95 * s * Math.sin(w),
          0.28, -0.26 * s, 0.16, 0.95);
        const la = ch.parts && ch.parts.la, J = ch.low || {};
        if (la) { la.rotation.x = damp(la.rotation.x, -0.1, 10, dt); la.rotation.z = damp(la.rotation.z, ch.armOutZ != null ? ch.armOutZ : 0.105, 10, dt); la.rotation.y = damp(la.rotation.y, 0, 10, dt); }
        elbow(J.la, -0.25, dt, 10);
      }
    },
    // lowered walk carry of a hand flag at the side (replaces lowerProp)
    pubFlagCarry(ch, dt, speed) {
      ch._pubT = (ch._pubT || 0) + dt;
      const m = M(ch);
      if (!m || !ch.body) return;
      const s = sideOf(ch, "r");
      gripPole(ch, "r", s * 0.36, m.sh - 0.62, 0.24, 12, dt,
        0.96 * s, 0.05, 0.25, -0.22 * s, -0.45, 0.86);
      if (!(speed > 0.2)) {
        const la = ch.parts && ch.parts.la, J = ch.low || {};
        if (la) { la.rotation.x = damp(la.rotation.x, -0.1, 10, dt); la.rotation.z = damp(la.rotation.z, ch.armOutZ != null ? ch.armOutZ : 0.105, 10, dt); la.rotation.y = damp(la.rotation.y, 0, 10, dt); }
        elbow(J.la, -0.25, dt, 10);
      }
    },
    // both arms up in a V, pumping
    pubCheer(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      const p = Math.sin(ch._pubT * 8 + (ch._pubPh || 0)) * 0.25;
      crowdArms(ch, dt, -2.55 + p, 0.45, -2.55 - p, -0.45, -0.25, -0.25);
    },
    // the chant: one fist punched up on the beat, the other arm at the side
    pubFist(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      const b0 = Math.max(0, Math.sin(ch._pubT * 5 + (ch._pubPh || 0)));
      const beat = b0 * b0 * (3 - 2 * b0);              // eased, no kink at the bottom of the beat
      crowdArms(ch, dt, -0.15, ch.armOutZ || 0.08, -2.25 - beat * 0.6, -0.12, -0.35, -1.1 + beat * 0.9);
    },
    // THE BULLHORN (a protest's leaders, city/mob.js): the right fist round
    // the handle at the mouth, the horn out in front of the face; the free
    // arm punches the beat of the chant. The prop (president_public.js
    // giveBullhorn: origin = the grip, +z = the horn's mouth) rides the fist.
    pubBullhorn(ch, dt, speed) {
      ch._pubT = (ch._pubT || 0) + dt;
      const m = M(ch);
      const b0 = Math.max(0, Math.sin(ch._pubT * 5 + (ch._pubPh || 0)));
      const beat = b0 * b0 * (3 - 2 * b0);
      const J = ch.low || {};
      if (!(speed > 0.2)) {
        const la = ch.parts && ch.parts.la;
        if (la) { la.rotation.x = damp(la.rotation.x, -1.55 - beat * 0.75, 12, dt); la.rotation.z = damp(la.rotation.z, 0.14, 12, dt); la.rotation.y = damp(la.rotation.y, 0, 12, dt); }
        elbow(J.la, -1.0 + beat * 0.8, dt, 12);
      }
      if (!m || !ch.body) { const ra = ch.parts && ch.parts.ra; if (ra) { ra.rotation.x = damp(ra.rotation.x, -1.5, 12, dt); ra.rotation.z = damp(ra.rotation.z, -0.35, 12, dt); } elbow(J.ra, -2.0, dt, 12); return; }
      gripPole(ch, "r", sideOf(ch, "r") * 0.05, m.sh + 0.24, 0.30, 14, dt);
      const pr = ch._pubProp;
      if (pr && pr.parent && gripAt(ch, "r", _ikW)) {
        pr.parent.updateWorldMatrix(true, false);
        pr.position.copy(pr.parent.worldToLocal(_ikW));
        ch.body.getWorldQuaternion(_plA); pr.parent.getWorldQuaternion(_plB);
        pr.quaternion.copy(_plB.invert().multiply(_plA));
      }
    },
    // FILMING: a phone held up in front of the face, screen to the eyes,
    // the other arm easy (a fight in the street, a crowd's ring round it)
    film(ch, dt) {
      const m = M(ch), J = ch.low || {};
      const la = ch.parts && ch.parts.la;
      if (la) { la.rotation.x = damp(la.rotation.x, -0.1, 10, dt); la.rotation.z = damp(la.rotation.z, 0.08, 10, dt); }
      elbow(J.la, -0.3, dt, 10);
      if (!m || !ch.body) { const ra = ch.parts && ch.parts.ra; if (ra) { ra.rotation.x = damp(ra.rotation.x, -1.45, 12, dt); ra.rotation.z = damp(ra.rotation.z, -0.2, 12, dt); } elbow(J.ra, -1.1, dt, 12); return; }
      gripPole(ch, "r", sideOf(ch, "r") * 0.08, m.sh + 0.16, 0.44, 12, dt);
    },
    // ---- THE STREET'S ARMS (city/streetlife.js). People on a pavement talk
    // with their hands, hold a phone to the ear, smoke outside the office.
    // Rows here for the same reason as the crowd's: crowdgpu.js BAKES them, so
    // a person across the street and the same person promoted to a full rig
    // make the same gesture. ch._pubT is the pose clock, ch._pubPh the offset.
    // talking: the right hand comes up and turns over at chest height on the
    // beat of a sentence, the left forearm lifts a little with it
    talk(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      // one loop is 5.6 s (crowdgpu bakes exactly one): a sentence, a beat
      const t = ch._pubT + (ch._pubPh || 0), w = (Math.PI * 2) / 5.6;
      const s = Math.sin(t * w * 2), b = Math.max(0, Math.sin(t * w));
      crowdArms(ch, dt, -0.12 - b * 0.18, 0.1, -0.55 - b * 0.35 - s * 0.12, -0.18 - s * 0.06, -0.35 - b * 0.4, -1.25 - s * 0.25);
    },
    // walking and talking: ONLY the right arm, held up mid-sentence; the left
    // keeps the gait's swing (a gait overlay: animChar has written the left)
    talkWalk(ch, dt) {
      const ra = ch.parts && ch.parts.ra, J = ch.low || {};
      if (ra) { ra.rotation.x = damp(ra.rotation.x, -0.62, 12, dt); ra.rotation.z = damp(ra.rotation.z, -0.16, 12, dt); }
      elbow(J.ra, -1.2, dt, 12);
    },
    // a phone held to the right ear, the left arm easy
    // the right fist up beside the shoulder, its back to whoever it is meant for
    finger(ch, dt) {
      const ra = ch.parts && ch.parts.ra, J = ch.low || {};
      if (ra) { ra.rotation.x = damp(ra.rotation.x, -1.42, 13, dt); ra.rotation.y = damp(ra.rotation.y, 0, 13, dt); ra.rotation.z = damp(ra.rotation.z, -0.34, 13, dt); }
      elbow(J.ra, -1.72, dt, 13);
    },
    phone(ch, dt) {
      crowdArms(ch, dt, -0.05, 0.08, -0.55, -0.42, -0.15, -2.35);
    },
    // walking on the phone: the right hand stays at the ear, the left swings (readWalk: before his chest, his eyes on it)
    phoneWalk(ch, dt) {
      const ra = ch.parts && ch.parts.ra, J = ch.low || {}, hold = CBZ.human && CBZ.human.phoneHold;
      if (hold && hold(ch, "ear") != null) return;
      if (ra) { ra.rotation.x = damp(ra.rotation.x, -0.55, 12, dt); ra.rotation.z = damp(ra.rotation.z, -0.42, 12, dt); }
      elbow(J.ra, -2.35, dt, 12);
    },
    readWalk(ch, dt) {
      const ra = ch.parts && ch.parts.ra, J = ch.low || {}, hold = CBZ.human && CBZ.human.phoneHold;
      if (hold && hold(ch, "read") != null) return;
      if (ra) { ra.rotation.x = damp(ra.rotation.x, -0.5, 12, dt); ra.rotation.z = damp(ra.rotation.z, 0.1, 12, dt); }
      elbow(J.ra, -1.75, dt, 12);
    },
    // DEAF: something went off beside him. Both hands flat on the ears, elbows
    // out, walking or standing (city/peds.js cityDeafen)
    ears(ch, dt) {
      const la = ch.parts && ch.parts.la, ra = ch.parts && ch.parts.ra, J = ch.low || {}; if (!la || !ra) return;
      // (the walk has just written these arms: once the hands are up they are this pose's outright, or the two meet halfway)
      if (!(CBZ.now - ch._earAt < 200)) ch._earK = 0;
      ch._earAt = CBZ.now; const k = ch._earK = dt >= 1 ? 1 : Math.min(1, (ch._earK || 0) + dt * 4), u = k * k * (3 - 2 * k), to = (r, x, y, z) => r.set(r.x + (x - r.x) * u, r.y + (y - r.y) * u, r.z + (z - r.z) * u);
      // (solved on both builds: a palm on each ear, the elbows out)
      to(la.rotation, -1.60, -0.46, 1.29); to(ra.rotation, -1.60, 0.46, -1.29);
      if (J.la) J.la.rotation.x += (-2.26 - J.la.rotation.x) * u; if (J.ra) J.ra.rotation.x += (-2.26 - J.ra.rotation.x) * u;
      if (ch.neck && dt < 1) ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.3, 8, dt);
    },
    // the hand over the mouth: what he sees there (city/brain_city.js gasp). The other one hangs
    gasp(ch, dt) {
      const ra = ch.parts && ch.parts.ra, J = ch.low || {}; if (!ra) return;
      if (!(CBZ.now - ch._earAt < 200)) ch._earK = 0;
      ch._earAt = CBZ.now; const k = ch._earK = dt >= 1 ? 1 : Math.min(1, (ch._earK || 0) + dt * 3.2), u = k * k * (3 - 2 * k), to = (r, x, y, z) => r.set(r.x + (x - r.x) * u, r.y + (y - r.y) * u, r.z + (z - r.z) * u);
      to(ra.rotation, -0.95, 0, 0.16);
      if (J.ra) J.ra.rotation.x += (-2.25 - J.ra.rotation.x) * u;
      const N = ch.neck, w = N && ch.group && CBZ.charArmTo; if (w) { ch.group.updateMatrixWorld(true); const hs = (ch.profile && ch.profile.headSize) || 0.6; _gp.set(-0.02, hs * 0.13, hs * 0.52).applyMatrix4(N.matrixWorld); try { CBZ.charArmTo(ch, _gp, "r", u); } catch (e) { /* the arm as it is */ } }
    },
    // a cigarette: the hand comes up to the mouth for a draw every few
    // seconds, rests at the waist between
    smoke(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      const t = ((ch._pubT + (ch._pubPh || 0)) % 5.2) / 5.2;
      const up = t < 0.12 ? t / 0.12 : t < 0.32 ? 1 : t < 0.44 ? 1 - (t - 0.32) / 0.12 : 0;
      if (dt < 1 && !ch._cig) { if (ch._cigA !== ch.pose) { ch._cigA = ch.pose; ch._pubT = -(ch._pubPh || 0); } else if (t > 0.20 && t < 0.31) light(ch); }
      if (!smokeArm(ch, dt, up)) { crowdArms(ch, dt, -0.05, 0.08, -0.35 - up * 0.45, -0.2 - up * 0.2, -0.2, -0.85 - up * 1.45); return; }
      if (dt >= 1) return;                                 // (the crowd's bake: the arm, not the cigarette)
      const c = ch._cig; if (!c) return;
      c.ember.scale.setScalar(t > 0.14 && t < 0.31 ? 1.45 : 1);                       // (it glows while he draws on it)
      const cam = CBZ.camera; c.root.getWorldPosition(_ikW); const near = !cam || cam.position.distanceToSquared(_ikW) < 20 * 20; c.root.visible = near;
      // and out it comes, a breath after the hand is down
      const n = Math.floor((ch._pubT + (ch._pubPh || 0)) / 5.2 + 0.52);
      if (c.n == null) c.n = n; else if (n !== c.n) { c.n = n; if (near && CBZ.breathSmoke && ch.neck && ch.faceRest) { mouthAt(ch, _ikW); ch.body.localToWorld(_ikW); bodyDir(ch, 0, 0, 1, _ikN); CBZ.breathSmoke(_ikW.x + _ikN.x * 0.05, _ikW.y, _ikW.z + _ikN.z * 0.05, _ikN.x, _ikN.z); } }
    },
    // TAKING COVER (a civilian at the first shots: city/mob.js's cover-takers,
    // full rig or baked into the crowd by crowdgpu.js): down on the heels
    // (the row's `crouch` folds the legs, animChar's own crouch), both hands
    // over the head, the elbows in round the face; the shoulders shake a
    // little with the breath.
    coverHead(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      const s = Math.sin(ch._pubT * TAU_COVER + (ch._pubPh || 0)) * 0.035;
      // (measured on the rig, crouched: the elbows beside the face and a hand
      // in front of it, each forearm up over the ear to the crown)
      armsTo(ch, dt, 14, -2.5 + s, 0.2, -1.0, -0.8, -2.5 - s, -0.2, 1.0, -0.8);
    },
    // CLUB DANCE (city/club.js, baked into crowdgpu.js): 128 BPM 2-beat cycle
    // (0.9375 s). `dance` pumps both hands up on the beat with knee bounce and
    // hip sway; `danceB` is a cooler chest-height two-step groove with shoulder
    // twist; `dj` works the decks with the left hand and pumps with the right.
    dance(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      const w = (ch._pubT + (ch._pubPh || 0)) * TAU_DANCE;
      const sw = Math.sin(w), beat = 0.5 - 0.5 * Math.cos(w * 2);
      crowdArms(ch, dt,
        -1.48 - beat * 0.74 + sw * 0.26, 0.34 + beat * 0.14 + sw * 0.08,
        -1.48 - beat * 0.74 - sw * 0.26, -0.34 - beat * 0.14 + sw * 0.08,
        -1.42 + beat * 0.94, -1.42 + beat * 0.94);
      crowdWeight(ch, dt, -0.055 * beat, sw * 0.10, 0.04 + beat * 0.05, sw * 0.16, 0.04 + beat * 0.08);
    },
    danceB(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      const w = (ch._pubT + (ch._pubPh || 0)) * TAU_DANCE;
      const sw = Math.sin(w), cw = Math.cos(w), beat = 0.5 - 0.5 * Math.cos(w * 2);
      const lUp = Math.max(0, sw), rUp = Math.max(0, -sw);
      crowdArms(ch, dt,
        -0.78 - lUp * 0.44 - beat * 0.18, 0.26 + sw * 0.08,
        -0.78 - rUp * 0.44 - beat * 0.18, -0.26 + sw * 0.08,
        -1.48 + lUp * 0.34, -1.48 + rUp * 0.34);
      crowdWeight(ch, dt, -0.048 * beat, sw * 0.11, 0.05 + beat * 0.04, cw * 0.17, 0.04 + beat * 0.08);
    },
    dj(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      const w = (ch._pubT + (ch._pubPh || 0)) * TAU_DANCE;
      const sw = Math.sin(w), beat = 0.5 - 0.5 * Math.cos(w * 2);
      crowdArms(ch, dt,
        -0.82 - sw * 0.08, 0.08,
        -1.75 - beat * 0.38, -0.34 - sw * 0.08,
        -0.62 + sw * 0.08, -1.02 + beat * 0.42);
      crowdWeight(ch, dt, -0.042 * beat, sw * 0.075, 0.06 + beat * 0.035, sw * 0.11, 0.07 + beat * 0.08);
    },
    /* IN A CROWD (city/mob.js; baked into entities/crowdgpu.js): leaning into the backs before him, both hands on them, the
       weight coming and going; the forearm over nose and mouth in the gas, the head down; two hands under somebody's arms. */
    pubPush(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      const w = Math.sin(ch._pubT * TAU_PUSH + (ch._pubPh || 0)), k = 0.5 + 0.5 * w;
      crowdArms(ch, dt, -1.42 - 0.1 * k, 0.16, -1.36 - 0.12 * k, -0.18, -0.75 + 0.42 * k, -0.62 + 0.36 * k);
      crowdWeight(ch, dt, -0.035 - 0.02 * k, 0.03 * w, 0.2 + 0.1 * k, 0.09 * w, 0.12);
    },
    // at the others: the arm out at them again and again, the body behind it
    pubJeer(ch, dt) {
      ch._pubT = (ch._pubT || 0) + dt;
      const w = Math.max(0, Math.sin(ch._pubT * TAU_JEER + (ch._pubPh || 0))), k = w * w;
      crowdArms(ch, dt, -0.3 - 0.3 * k, 0.32, -1.15 - 0.62 * k, -0.12, -0.7, -1.0 + 0.85 * k);
      crowdWeight(ch, dt, -0.03 * k, 0.02, 0.05 + 0.15 * k, 0.16 * k, -0.04);
    },
    // overarm: back behind the ear, and over (ch._pubThrow 0..1)
    pubThrow(ch, dt) {
      const t = ch._pubThrow || 0, S = function (a, b) { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u); }, up = S(0, 0.42), go = S(0.46, 0.66), end = S(0.72, 1), k = 1 - end;
      crowdArms(ch, dt, -0.15 - 1.15 * up * (1 - go) * k, 0.25 * up * k + 0.08, (-2.75 * up + 1.5 * go) * k - 0.1 * end, (-0.5 * up + 0.35 * go) * k - 0.08, -0.3, (-1.75 * up + 1.45 * go) * k - 0.2 * end);
      crowdWeight(ch, dt, -0.05 * go * k, 0, (-0.16 * up + 0.46 * go) * k, (0.55 * up - 0.95 * go) * k, 0);
    },
    // over somebody who lies there, on one's knees: one fist and the other (ch._pubThrow 0..1 round)
    pubPummel(ch, dt) {
      const t = ch._pubThrow || 0, hit = function (o) { const u = (t + o) % 1; return u < 0.28 ? Math.sin(u / 0.28 * Math.PI * 0.5) : u < 0.4 ? 1 - (u - 0.28) / 0.12 * 1.7 : Math.min(0, -0.7 + (u - 0.4) / 0.35 * 0.7); }, a = hit(0), b = hit(0.5);      // (1 drawn back, -0.7 landed)
      crowdArms(ch, dt, -0.75 - 0.95 * a, 0.12, -0.75 - 0.95 * b, -0.12, -0.55 - 1.15 * Math.max(0, a), -0.55 - 1.15 * Math.max(0, b));
    },
    pubCough(ch, dt, speed) {
      ch._pubT = (ch._pubT || 0) + dt;
      const h = Math.max(0, Math.sin(ch._pubT * 7 + (ch._pubPh || 0)));
      armsTo(ch, dt, 12, -0.35, 0, 0.1, -0.7, -1.40 - 0.05 * h, 0.60, 0.08, -2.12);
      if (speed > 0.2) crowdLean(ch, dt, 0.22 + 0.08 * h, 0.3 + 0.12 * h); else crowdWeight(ch, dt, -0.03 - 0.02 * h, 0, 0.2 + 0.1 * h, 0, 0.3 + 0.12 * h);
    },
    // the crook of the arm over nose and mouth, chin in it, shoulders up: smoke, gas, dust (systems/smokelungs.js; ch._fit 0..1 a cough)
    sleeve(ch, dt, speed) {
      const f = ch._fit || 0, h = f > 0 ? Math.abs(Math.sin((ch._fitT = (ch._fitT || 0) + dt) * 10)) * f : 0;
      armsTo(ch, dt, 11, -2.07 - 0.05 * h, -1.35, 0.10, -1.86, speed > 0.2 ? -0.45 : -0.12, 0, -0.10, speed > 0.2 ? -0.9 : -0.35);
      if (speed > 0.2) crowdLean(ch, dt, 0.24 + 0.10 * h, 0.30 + 0.14 * h); else crowdWeight(ch, dt, -0.04 - 0.03 * h, 0, 0.20 + 0.16 * h, 0, 0.26 + 0.16 * h);
    },
    pubDrag(ch, dt, speed) {
      crowdArms(ch, dt, -0.95, 0.1, -0.95, -0.1, -0.25, -0.25);
      if (speed > 0.2) crowdLean(ch, dt, 0.7, -0.2); else crowdWeight(ch, dt, -0.12, 0, 0.62, 0, -0.1);
    },
    pubDuck(ch, dt, speed) {
      armsTo(ch, dt, 14, -2.3, 0.2, -0.8, -1.3, -2.3, -0.2, 0.8, -1.3);
      if (speed > 0.2) crowdLean(ch, dt, 0.5, 0.15); else crowdWeight(ch, dt, -0.08, 0, 0.46, 0, 0.2);
    },
    // explicit neutral (defensive no-op; setCharPose maps "stand" -> null so the
    // idle gait owns the arms instead of freezing them here).
    stand(ch, dt) {},
  };
  POSES.coverHead.crouch = true;         // the legs fold under him (character.js reads it)
  POSES.coverHead.twist = true;          // owns shoulder twist (held level at 0)
  POSES.smoke.twist = true;
  POSES.pubCough.twist = POSES.pubDuck.twist = POSES.sleeve.twist = true;
  POSES.foldarms.twist = true;           // owns shoulder twist (animChar leaves rotation.y to it)
  POSES.pubPlacard.twist = true;
  POSES.ears.carry = true; POSES.gasp.carry = true;
  for (const p of [POSES.talkWalk, POSES.phoneWalk, POSES.readWalk]) { p.carry = true; p.oneArm = "r"; }
  POSES.pubPlacard.carry = true;
  POSES.pubFlag.twist = true;
  POSES.pubFlag.carry = true;
  POSES.pubFlag.oneArm = "r";
  POSES.pubFlagCarry.twist = true;
  POSES.pubFlagCarry.carry = true;
  POSES.pubFlagCarry.oneArm = "r";
  POSES.pubBullhorn.twist = true;
  POSES.pubBullhorn.carry = true;
  POSES.pubBullhorn.oneArm = "r";

  /* ---- HOW SOMEBODY STANDS WHO ONLY WAITS ----------------------------------
     Everybody who stood about stood the same: both feet level, both knees
     straight, both arms down his sides. Nobody stands like that who is not on
     parade. The weight goes over ONE leg; that hip comes up and out over the
     foot, the other knee gives and its foot stands a little in front, turned
     out; and after a while he changes legs. What the hands do meanwhile is the
     man himself: ch.standWay names a row of STANDS, dealt once a person (wayOf:
     city/tells.js in the city, CBZ.walkStyle.know everywhere else).
       w      how much of the weight goes over (1 = all of it)
       still  seconds until he changes legs, about
       out    each foot that much further out, body units
       pose   what the arms do: a row of POSES (none: they hang)
     The legs are entities/gait.js's (restSpot, the shift), the hips animChar's.
     Nothing here is asked of a body that walks. */
  const STANDS = {
    easy: { w: 1, still: 13 },
    pockets: { w: 0.8, still: 20, pose: "pockets" },
    pocket: { w: 1, still: 14, pose: "pocket" },
    folded: { w: 1, still: 16, pose: "foldarms" },
    hip: { w: 1, still: 11, pose: "handHip" },
    front: { w: 0.55, still: 24, pose: "handsFront" },
    back: { w: 0.35, still: 26, pose: "handsBack" },
    wide: { w: 0.25, still: 17, out: 0.07, pose: "swagger" },
    you: { w: 0.8, still: 18, from: 2.5 },
    belt: { w: 0.7, still: 22, out: 0.03, pose: "handsBelt" },
  };
  // WHO STANDS HOW, by his years, sex, temper and purse (h: his own dice, 0..1)
  const WHO = {
    kid:     [["easy", 0.62], ["pocket", 0.14], ["back", 0.14], ["front", 0.10]],
    oldMan:  [["back", 0.46], ["front", 0.18], ["pocket", 0.14], ["folded", 0.10], ["easy", 0.12]],
    oldWoman:[["front", 0.50], ["folded", 0.20], ["easy", 0.20], ["back", 0.10]],
    broke:   [["pockets", 0.60], ["folded", 0.22], ["easy", 0.18]],
    hot:     [["wide", 0.40], ["folded", 0.28], ["hip", 0.14], ["pockets", 0.18]],
    manMid:  [["folded", 0.28], ["pocket", 0.24], ["pockets", 0.18], ["easy", 0.16], ["hip", 0.14]],
    womanMid:[["folded", 0.30], ["hip", 0.28], ["easy", 0.22], ["pocket", 0.20]],
    manMild: [["easy", 0.28], ["pocket", 0.24], ["pockets", 0.18], ["front", 0.14], ["back", 0.16]],
    womanMild:[["easy", 0.28], ["front", 0.28], ["folded", 0.16], ["hip", 0.14], ["pocket", 0.14]],
  };
  function wayOf(h, q) {
    const age = q.age || 0, hot = q.hot || 0, f = q.f;
    const row = q.kid || (age > 0 && age < 13) ? "kid" : age >= 55 ? (f ? "oldWoman" : "oldMan") : hot >= 0.55 ? "hot" : q.broke ? "broke" : hot >= 0.3 ? (f ? "womanMid" : "manMid") : (f ? "womanMild" : "manMild");
    for (const w of WHO[row]) if ((h -= w[1]) < 0) return w[0];
    return "easy";
  }
  // HANDS THAT ARE PUT SOMEWHERE ON HIMSELF. Where the wrist goes (body units; m: his
  // measures, s: +1 the left arm, -1 the right), the way from there up the forearm, and
  // how the hand lies: [its back, its fingers]. Solved once per body (charArmTo: his own
  // arms, round what he wears), then it is four numbers an arm.
  const POCKET = { at: (m, s) => [s * (m.side(s, m.hip, 0) - 0.03), m.hip + 0.03, 0.005], fore: (s) => [s * 0.16, 0.90, -0.34], hand: (s) => [[s, -0.10, 0.05], [-s * 0.10, -1, 0.02]] };
  const BELT = { at: (m, s) => [s * (m.side(s, m.hip + 0.14, 0.05) - 0.035), m.hip + 0.17, m.front(m.hip + 0.12) - 0.03], fore: (s) => [s * 0.72, 0.40, -0.55], hand: (s) => [[s * 0.55, 0.20, 1], [s * 0.06, -1, 0.02]] };
  const HANDS = {
    // arms folded: each forearm across the ribs, one over the other, the hands on the other arm
    foldarms: {
      l: { at: (m, s) => [s * -0.04, m.hip + 0.43, m.front(m.hip + 0.42) + 0.105], fore: (s) => [s, -0.10, -0.02], hand: (s) => [[0.10, 0.10, 1], [-s, 0.12, -0.25]] },
      r: { at: (m, s) => [s * -0.02, m.hip + 0.38, m.front(m.hip + 0.40) + 0.055], fore: (s) => [s, -0.16, -0.02], hand: (s) => [[0, 0.10, 1], [-s, 0.16, -0.35]] } },
    pockets: { l: POCKET, r: POCKET },
    pocket: { one: POCKET },
    handHip: { one: { at: (m, s) => [s * (m.side(s, m.hip + 0.16, -0.03) + 0.05), m.hip + 0.19, -0.06], fore: (s) => [s * 0.72, 0.42, -0.50], hand: (s) => [[s * 0.9, 0.42, 0.12], [-s * 0.12, -0.42, 1]] } },
    handsFront: {
      l: { at: (m, s) => [s * 0.085, m.hip + 0.005, m.front(m.hip) + 0.075], fore: (s) => [s * 0.62, 0.78, -0.12] },
      r: { at: (m, s) => [s * 0.075, m.hip - 0.02, m.front(m.hip) + 0.04], fore: (s) => [s * 0.62, 0.78, -0.12] } },
    handsBack: {
      l: { at: (m, s) => [s * 0.075, m.hip + 0.10, -m.rear(m.hip + 0.08) - 0.075], fore: (s) => [s * 0.80, 0.55, 0.12], hand: (s) => [[s * 0.10, 0.15, 1], [-s * 0.75, -0.66, 0.02]] },
      r: { at: (m, s) => [s * 0.075, m.hip + 0.075, -m.rear(m.hip + 0.08) - 0.04], fore: (s) => [s * 0.80, 0.55, 0.12], hand: (s) => [[s * 0.10, 0.15, 1], [-s * 0.75, -0.66, 0.02]] } },
  };
  HANDS.handsBelt = { l: BELT, r: BELT };
  const _st = new THREE.Vector3(), _sf = new THREE.Vector3(), _sn = new THREE.Vector3(), _sx = new THREE.Vector3(), _sq = new THREE.Quaternion(), _sm = new THREE.Matrix4();
  let solvedAt = -1;
  // the same turn, said without going over the top: whoever eases these numbers home takes the arm down, not round
  function shortEuler(r) {
    if (Math.abs(r.x) > Math.PI / 2 && Math.abs(r.z) > Math.PI / 2) r.set(r.x - Math.sign(r.x) * Math.PI, Math.sign(r.y || 1) * Math.PI - r.y, r.z - Math.sign(r.z) * Math.PI);
  }
  // his measures, and how far out he is there in what he wears: from the side, the front, the back
  function measured(ch) {
    const m = M(ch), CA = CBZ.charArmTo, P = ch.parts, J = ch.low;
    if (!m || !CA || !P || !P.la || !P.ra || !J || !J.la || !J.ra) return null;
    const edge = (fn) => { let d = 0.5; while (d > 0.05 && !(CA.bodyPen(ch, fn(d), 0.005) > 0)) d -= 0.01; return d; };
    m.side = (s, y, z) => edge((d) => _sn.set(s * d, y, z));
    m.front = (y) => edge((d) => _sn.set(0.06, y, d));
    m.rear = (y) => edge((d) => _sn.set(0.06, y, -d));
    return m;
  }
  // one arm (s: +1 left, -1 right) put where R says -> [x, y, z, elbow, quaternion, the hand on it or null]; the rig is left as it was
  function armSolve(ch, m, s, R) {
    const k = s > 0 ? "la" : "ra", B = ch.body, arm = ch.parts[k], low = ch.low[k], cap = arm.userData.cap, r = arm.rotation, e = low.rotation, was = [r.x, r.y, r.z, e.x, e.y, e.z, arm.position.z], used = ch._ikUsed; let out = null;
    B.updateWorldMatrix(true, false); B.getWorldQuaternion(_sq); B.localToWorld(_st.fromArray(R.at(m, s)));
    if (CBZ.charArmTo.wrist(ch, _st, s > 0 ? "l" : "r", _sf.fromArray(R.fore(s)).normalize().applyQuaternion(_sq), 1) != null) {
      const q = arm.quaternion.clone(); shortEuler(r); out = [r.x, r.y, r.z, e.x, q, null];
      if (R.hand && cap) {
        // (the hand's own frame: +Y its back, -Z its fingers)
        const [n, f] = R.hand(s); _sf.fromArray(f).normalize(); _sn.fromArray(n).addScaledVector(_sf, -_sf.dot(_sn)).normalize(); _sf.negate(); _sx.crossVectors(_sn, _sf);
        out[5] = q.clone().multiply(low.quaternion).invert().multiply(new THREE.Quaternion().setFromRotationMatrix(_sm.makeBasis(_sx, _sn, _sf)));
      }
    }
    r.set(was[0], was[1], was[2]); e.set(was[3], was[4], was[5]); arm.position.z = was[6]; ch._ikUsed = used;
    return out;
  }
  function handsSolve(ch, name) {
    const m = measured(ch), H = HANDS[name]; if (!m) return null;
    const A = { name, body: ch.body, la: null, ra: null, hands: [] };
    for (const k of ["la", "ra"]) {
      const s = k === "la" ? 1 : -1, R = H[s > 0 ? "l" : "r"] || ((ch.standSide || 1) === s ? H.one : null), cap = ch.parts[k].userData.cap, q = R && armSolve(ch, m, s, R); if (!q) continue;
      A[k] = q; if (q[5]) A.hands.push({ cap, q: q[5], q0: cap.quaternion.clone(), pose: cap.userData.handPose });
    }
    return (ch._stA = A);
  }
  // (whatever takes his body off this pose all at once — a blow, a fall, a seat — finds hands, not hooks)
  const TURNED = [];
  if (CBZ.onUpdate) CBZ.onUpdate(0.06, function () {
    for (let i = TURNED.length - 1; i >= 0; i--) { const ch = TURNED[i]; if (ch._stHk > 0 && CBZ.now - ch._stHf < 300) continue; TURNED.splice(i, 1); if (ch._stHk > 0) handsTurn(ch, ch._stA, 0); }
  });
  // the hands turned at the wrist, k of the way; a hand something else has taken up meanwhile is let go
  function handsTurn(ch, A, k) {
    if (k > 0 && !(ch._stHk > 0) && TURNED.indexOf(ch) < 0) TURNED.push(ch);
    ch._stHk = k; const u = k * k * (3 - 2 * k);
    for (const h of A.hands) if (h.cap.userData.handPose === h.pose && !h.cap.userData._planted) h.cap.quaternion.copy(h.q0).slerp(h.q, u);
  }
  for (const name in HANDS) {
    POSES[name] = function (ch, dt) {
      let A = ch._stA;
      if (!A || A.name !== name || A.body !== ch.body) {
        if (ch._stHk > 0) handsTurn(ch, A, 0);
        if (dt < 1 && solvedAt === CBZ.now) return false;                 // (one body a frame works out where its hands go)
        solvedAt = CBZ.now; A = handsSolve(ch, name); if (!A) return false;
      }
      const br = Math.sin((ch.breath || 0) * 1.3) * 0.012, P = ch.parts, J = ch.low;
      // (from wherever the arms are, in most of a second: picked up, carried there, laid down)
      let K = ch._stGo; const fresh = !K || K.name !== name || CBZ.now - ch._stHf > 250;
      if (fresh) K = ch._stGo = { name, k: 0, la: P.la.quaternion.clone(), ra: P.ra.quaternion.clone(), el: J.la.rotation.x, er: J.ra.rotation.x };
      K.k = dt >= 1 ? 1 : Math.min(1, K.k + dt * 1.3); const u = K.k * K.k * (3 - 2 * K.k);
      for (const k of ["la", "ra"]) {
        const q = A[k], r = P[k].rotation; if (!q) { armRest(ch, k, dt); continue; }
        if (u < 1) { P[k].quaternion.slerpQuaternions(K[k], q[4], u); shortEuler(r); r.x += br * u; } else r.set(q[0] + br, q[1], q[2]);
        const e0 = k === "la" ? K.el : K.er; J[k].rotation.set(Math.min(0, e0 + (q[3] - br - e0) * u), 0, 0);
      }
      ch._stHf = CBZ.now; if (A.hands.length && !(ch._stHk >= 1)) handsTurn(ch, A, Math.min(1, (ch._stHk || 0) + dt * 2.5));
      return true;
    };
    POSES[name].twist = true;
  }
  // the arm that has nothing to do hangs
  function armRest(ch, k, dt) {
    const s = k === "la" ? 1 : -1, r = ch.parts[k].rotation, br = Math.sin((ch.breath || 0) * 1.9 + (s < 0 ? 0.7 : 0));
    r.x = damp(r.x, -0.04 + br * 0.014, 12, dt); r.y = damp(r.y, -0.07 * s, 12, dt); r.z = damp(r.z, s * ((ch.armOutZ != null ? ch.armOutZ : 0.105) + br * 0.006), 12, dt);
    elbow(ch.low[k], -0.22 - br * 0.016, dt, 14);
  }
  /* The shoulders rolled back a few degrees, the arms carried off the ribs, the elbows
     soft, going hip to hip: a man who stands wide, not one who poses. */
  POSES.swagger = function (ch, dt) {
    const roll = Math.sin((ch.breath || 0) * 0.85) * 0.035;
    armsTo(ch, dt, 12, 0.07, -0.05, 0.215 + roll, -0.38 - roll * 0.4, 0.07, 0.05, -0.215 + roll, -0.38 + roll * 0.4);
  };
  POSES.swagger.twist = true;
  /* EXERCISE (entities/npclife.js work): knee bends, ten of them and a breather, the arms
     coming up in front as he goes down; and stretching: over to one side and the other with
     an arm overhead, the arms round in circles, the trunk turned left and right. His own
     dice (ch._wsR) say where in it he is, so no two are at the same count. */
  const _ez = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
  POSES.squats = function (ch, dt) {
    ch._pubT = (ch._pubT || 0) + dt;
    const T = 2.5, t = (ch._pubT + (ch._wsR || 0) * 60) % (T * 10 + 7), on = t < T * 10, k = on ? 0.5 - 0.5 * Math.cos(t / T * 2 * Math.PI) : 0, puff = on ? 0 : Math.sin((t - T * 10) * 3.4) * 0.03;
    ch._sqK = _ez(k);
    armsTo(ch, dt, 11, -0.06 - 1.34 * k, -0.05, 0.11 - 0.06 * k, -0.24 + 0.1 * k + puff, -0.06 - 1.34 * k, 0.05, -0.11 + 0.06 * k, -0.24 + 0.1 * k + puff);
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, -0.16 * k, 10, dt);
  };
  POSES.squats.twist = true;
  POSES.squats.crouch = (ch) => ch._sqK || 0;
  POSES.stretch = function (ch, dt) {
    ch._pubT = (ch._pubT || 0) + dt;
    const t = (ch._pubT + (ch._wsR || 0) * 60) % 19;
    if (t < 8) {                                  // side to side, one arm over the head, the other on the hip
      const u = (t % 4) / 4, s = t < 4 ? 1 : -1, k = _ez(Math.min(u / 0.28, (1 - u) / 0.22)), up = -3.0 * k, tw = 1.35 * k, over = -0.22 - 0.62 * k, back = 0.46 * k - 0.05, out = 0.12 + 0.46 * k, bent = -0.24 - 1.30 * k;
      if (s > 0) armsTo(ch, dt, 7, up, -tw, 0.1 - 0.1 * k, over, back, 0.5 * k, -out, bent);
      else armsTo(ch, dt, 7, back, -0.5 * k, out, bent, up, tw, 0.1 * k - 0.1, over);
      crowdWeight(ch, dt, 0, s * 0.36 * k, 0.02, 0, 0.05);
    } else if (t < 13) {                          // round and round
      const w = (t - 8) * 3.6, k = _ez(Math.min((t - 8) / 0.7, (13 - t) / 0.7)), c = Math.cos(w) * 0.30, q = Math.sin(w) * 0.30;
      armsTo(ch, dt, 10, q * k - 0.05, 0, (1.42 + c) * k + 0.1, -0.16, q * k - 0.05, 0, -(1.42 + c) * k - 0.1, -0.16);
      crowdWeight(ch, dt, 0, 0, 0, 0, 0);
    } else {                                      // the trunk turned, the arms before the chest
      const w = (t - 13) / 6, k = _ez(Math.min(w / 0.14, (1 - w) / 0.14)), y = Math.sin(w * 6 * Math.PI) * 0.62 * k;
      armsTo(ch, dt, 9, -1.05 * k, -0.5 * k, 0.42 * k + 0.1, -1.75 * k - 0.2, -1.05 * k, 0.5 * k, -0.42 * k - 0.1, -1.75 * k - 0.2);
      crowdWeight(ch, dt, 0, 0, 0.02, y, 0);
    }
  };
  POSES.stretch.twist = true;
  // (held by people who only wait: their weight is on one leg as well)
  for (const k of ["foldarms", "phone", "smoke", "talk", "film", "pockets", "pocket", "handHip", "handsFront", "handsBack", "handsBelt", "swagger"]) POSES[k].wait = true;

  // the weight: on which leg, how much of it by now, and when he has had enough of that leg.
  // Returns the row whose arms he wears, when nothing else wants them (free)
  const frac = (x) => x - Math.floor(x);
  function standStep(ch, dt, idle, free) {
    if (CBZ.now - ch._wtAt > 250) standClear(ch, 0);                    // (he was sitting, down, or carried since: he begins again)
    ch._wtAt = CBZ.now;
    const W = STANDS[ch.standWay] || STANDS.easy, t = ch._stT = idle ? (ch._stT || 0) + dt : 0;
    if (!(t > (W.from || 0.45))) ch._wtS = 0;
    else if (!ch._wtS || (ch._wtN -= dt) < 0) { ch._wtS = ch._wtL = -(ch._wtL || ch.standSide || 1); ch._wtN = W.still * (0.6 + 0.8 * frac((ch.breath || 0) * 7.13)); }
    const to = ch._wtS * W.w, was = ch._wt || 0, most = (idle ? 0.95 : 5) * dt;
    ch._wt = dt >= 1 ? to : was + Math.max(-most, Math.min(most, to - was));
    ch._wtO = ch._wtS ? W.out || 0 : 0;
    return free && W.pose && ch.standWay && t > 0.6 ? POSES[W.pose] : null;
  }
  // his hands are his own again (animChar, once a frame while they are not)
  function handsBackAgain(ch, dt) { if (CBZ.now !== ch._stHf && ch._stA) handsTurn(ch, ch._stA, ch.aimingPose || ch.carryPose ? 0 : Math.max(0, ch._stHk - dt * 5)); }
  // put to rest at once (now: side = already standing on that leg, as the far crowd's picture of him does)
  function standClear(ch, side) {
    if (ch._stHk > 0 && ch._stA) handsTurn(ch, ch._stA, 0);
    const W = side ? STANDS[ch.standWay] : null;
    ch._stT = W ? 1 : 0; ch._wtS = W ? side : 0; ch._wtL = side || ch._wtL; ch._wtN = W ? W.still : 0; ch._wt = W ? side * W.w : 0; ch._wtO = W ? W.out || 0 : 0;
  }
  /* ---- ONE HAND GOES WITH THE WORDS ---------------------------------------------
     Whoever speaks near you uses a hand (systems/speech.js says what kind of thing it
     is, sentence by sentence): the open palm of an offer, the flat hand that goes from
     side to side with a no, the finger of a threat, a hand to the face when somebody is
     dead. It is laid over whatever the arm was doing after everything else has written
     it, and taken off again before the next step reads it (as character.js holdLeg is),
     so nobody's pose is lost by it: the other hand stays in the pocket.
       a, b   where the wrist is at rest in the gesture, and on the beat (as HANDS)
       beat   0 .. 1 of the way from a to b, u seconds into the sentence
       hand   the fingers (systems/fphands.js), lo: how small a quiet man makes it
       len    seconds it is held before the arm goes down again, whatever he still says
              (nobody holds a palm out for the length of a sentence) */
  const pulse = (u, at, len) => { const q = (u - at) / len; return q > 0 && q < 1 ? Math.sin(q * Math.PI) : 0; };
  const K = (x, y, z, fore, hand) => ({ at: (m, s) => [s * x, m.hip + y, m.front(m.hip + Math.min(y, 0.5)) + z], fore: (s) => [s * fore[0], fore[1], fore[2]], hand: (s) => [[s * hand[0], hand[1], hand[2]], [s * hand[3], hand[4], hand[5]]] });
  const PALM = [0.15, -1, 0.10, -0.10, 0.12, 1], ASKS = [0.10, -1, 0.05, 0.35, 0.12, 1], FLAT = [0.05, 0.10, -1, 0.05, 1, 0.12], EDGE = [0.90, 0.10, 0.05, -0.12, 0.05, 1];
  const FACE = (y) => ({ at: (m, s) => [s * 0.085, m.sh + y, m.front(m.hip + 0.5) + 0.075], fore: (s) => [s * 0.50, -0.86, 0.02], hand: (s) => [[s * 0.35, 0.05, 1], [-s * 0.20, 1, 0.02]] });
  const SAYING = {
    offer:    { hand: "open", len: 2.2, a: K(0.25, 0.34, 0.17, [0.42, -0.12, -0.9], PALM), b: K(0.21, 0.40, 0.31, [0.35, -0.25, -0.9], PALM), beat: (u) => Math.min(1, u * 2.2) * (0.72 + 0.28 * Math.sin(u * 5.2)) },
    ask:      { hand: "open", len: 1.9, a: K(0.31, 0.27, 0.12, [0.25, 0.10, -0.95], ASKS), b: K(0.37, 0.37, 0.20, [0.15, -0.10, -0.95], ASKS), beat: (u) => pulse(u, 0, 0.9) * 0.6 + Math.min(1, u * 1.8) * 0.5 },
    you:      { hand: "open", len: 1.6, a: K(0.20, 0.40, 0.22, [0.42, -0.30, -0.85], EDGE), b: K(0.15, 0.50, 0.36, [0.38, -0.45, -0.8], EDGE), beat: (u) => Math.min(1, u * 3.2) },
    refuse:   { hand: "open", len: 1.7, a: K(0.12, 0.45, 0.20, [0.50, -0.70, -0.4], FLAT), b: K(0.36, 0.45, 0.17, [0.40, -0.80, -0.35], FLAT), beat: (u) => 0.5 - 0.5 * Math.cos(u * 11) },
    stop:     { hand: "open", len: 2.6, a: K(0.17, 0.52, 0.24, [0.35, -0.75, -0.55], FLAT), b: K(0.15, 0.60, 0.40, [0.30, -0.62, -0.72], FLAT), beat: (u) => Math.min(1, u * 5) },
    go:       { hand: "open", len: 2.3, a: K(0.26, 0.38, 0.20, [0.35, -0.30, -0.85], [0.1, -1, 0.05, 0.3, 0.05, 1]), b: K(0.52, 0.48, 0.12, [-0.55, -0.25, -0.6], [0.05, -0.9, 0.3, 1, 0.12, 0.25]), beat: (u) => 0.5 - 0.5 * Math.cos(Math.min(u, 2.1) * 6) },
    threaten: { hand: "point", a: K(0.17, 0.56, 0.24, [0.45, -0.62, -0.6], EDGE), b: K(0.12, 0.60, 0.38, [0.40, -0.55, -0.7], EDGE), beat: (u) => Math.min(1, u * 3) * (0.45 + 0.55 * Math.max(pulse(u % 0.62, 0, 0.30), 0)), lo: 0.7 },
    grieve:   { hand: "relaxed", a: FACE(0.115), b: FACE(0.135), beat: (u) => 0.5 + 0.5 * Math.sin(u * 2.2), lo: 1 },
    thanks:   { hand: "open", len: 1.3, a: K(0.10, 0.47, 0.135, [0.95, -0.30, 0.05], [0.05, 0, 1, -1, 0.28, 0]), b: K(0.10, 0.48, 0.12, [0.95, -0.30, 0.05], [0.05, 0, 1, -1, 0.28, 0]), beat: (u) => pulse(u, 0.1, 0.6), lo: 1 },
    greet:    { hand: "open", len: 1.25, a: K(0.30, 0.52, 0.14, [0.20, -0.92, -0.3], FLAT), b: K(0.38, 0.56, 0.13, [0.02, -0.95, -0.3], FLAT), beat: (u) => 0.5 - 0.5 * Math.cos(Math.min(u, 1.05) * 12), lo: 0.6 },
    tell:     { hand: "open", a: K(0.27, 0.29, 0.13, [0.35, 0.05, -0.93], [0.75, -0.62, 0.05, -0.1, 0.12, 1]), b: K(0.23, 0.39, 0.22, [0.38, -0.20, -0.9], [0.75, -0.62, 0.05, -0.1, 0.18, 1]), beat: (u) => 0.15 + 0.85 * Math.max(pulse(u % 0.95, 0.05, 0.38), 0.6 * pulse(u % 0.95, 0.50, 0.30)) },
  };
  // which arm: not the one that is full, in a pocket or in plaster; else the right
  const ARM_HAS = { phone: -1, smoke: -1, film: -1, showPicture: -1, pubBullhorn: -1, tend: 2, deal: 2, table: 0, ears: 2, gasp: -1, coverHead: 2, carryBox: 2, carryPart: 2, pubPlacard: 2, pubFlag: -1, pubFlagCarry: -1 };
  function speakArm(ch) {
    const p = ch.pose && ARM_HAS[ch.pose], one = ch._stHk > 0 && ch._stA && !(ch._stA.la && ch._stA.ra) ? (ch._stA.la ? 1 : -1) : 0;
    if (p === 2) return 0;
    let no = p || one; const H = ch.handCarry; if (H) no = H.side === "r" ? -1 : 1;
    if (ch.badArm) no = ch.badArm;
    return no === -1 ? 1 : -1;
  }
  /* on(ch, dt): after the arms are written; off(ch): before they are read again. ch._say is
     what he is saying (systems/speech.js); ch._sy the hand at it: { s, k, key .. }. */
  const _yq = new THREE.Quaternion(), _yh = new THREE.Quaternion(), YOU_FAR2 = 12 * 12;
  function sayOn(ch, dt) {
    const S = CBZ.saying ? CBZ.saying(ch) : null, cam = CBZ.camera; let Y = ch._sy;
    let G = S && SAYING[S.kind]; if (G && S.t > G.len) G = null;
    if (G && (ch.aimingPose || ch.carryPose || ch.cuffed || ch.handsUp || ch.surrender || ch.verbHold || ch._mK > 0.05 || ch.swimming || (ch.sitting && ch.driveSteer != null) || (ch.fall && ch.fall.on) || (ch.hitReact && ch.hitReact.on) || (ch._abSpd || 0) > 2.6)) G = null;
    if (G && !(Y && Y.k > 0) && cam) { const e = ch.group.matrixWorld.elements, c = cam.matrixWorld.elements, x = e[12] - c[12], z = e[14] - c[14]; if (x * x + z * z > YOU_FAR2) G = null; }
    if (!Y) { if (!G) return; const s = speakArm(ch); if (!s) return; Y = ch._sy = { s, k: 0, key: "", A: null, B: null, from: null, mix: 1, on: false, arm: null, was: [0, 0, 0, 0, 0, 0], hq: new THREE.Quaternion(), pose: "" }; }
    const arm = ch.parts[Y.s > 0 ? "la" : "ra"], low = ch.low[Y.s > 0 ? "la" : "ra"], cap = arm.userData.cap;
    // a quiet man says some of it without his hands; a hot one never does
    const hot = ch._temper != null ? ch._temper : 0.3, n = S ? ch._say.n * 7.13 + S.at * 0.37 + (ch.standSide || 1) : 0;
    if (G && (S.kind === "tell" || S.kind === "greet" || S.kind === "ask") && frac(Math.sin(n) * 43758.5) > 0.62 + hot * 0.6) G = null;
    if (G && Y.key !== S.kind + S.at + "|" + ch._say.n) {
      const m = measured(ch); if (!m) return;
      Y.key = S.kind + S.at + "|" + ch._say.n;
      if (Y.k > 0.05 && Y.A) { Y.from = { q: (Y.lq || Y.A[4]).clone(), e: Y.le, h: Y.lh ? Y.lh.clone() : null }; Y.mix = 0; }     // (out of the last gesture, not by way of his pocket)
      Y.A = armSolve(ch, m, Y.s, G.a); Y.B = armSolve(ch, m, Y.s, G.b); if (!Y.A || !Y.B) { Y.key = ""; return; }
      Y.G = G; const big = G.lo != null ? G.lo : 0.45; Y.amp = Math.min(1.05, big + (1 - big) * Math.min(1, hot * 1.7));
      if (cap && G.hand !== cap.userData.handPose && !cap.userData._planted && CBZ.charSetHandPose) { CBZ.charSetHandPose(ch, Y.s > 0 ? "l" : "r", G.hand); Y.pose = G.hand; }
    }
    Y.k = Math.max(0, Math.min(1, Y.k + (G ? 2.8 : -2.0) * dt)); Y.mix = Math.min(1, Y.mix + dt * 3.6);
    if (!G && Y.k <= 0) { sayDone(ch, Y, cap); return; }
    const u = Y.k * Y.k * (3 - 2 * Y.k), b = Math.max(0, Math.min(1, Y.G.beat(S && G ? S.t : (Y.t = (Y.t || 0) + dt)) * Y.amp)); if (S && G) Y.t = S.t;
    Y.b = Y.b == null || dt >= 1 ? b : damp(Y.b, b, 16, dt);
    _yq.copy(Y.A[4]).slerp(Y.B[4], Y.b); let e = Y.A[3] + (Y.B[3] - Y.A[3]) * Y.b; if (Y.A[5] && Y.B[5]) _yh.copy(Y.A[5]).slerp(Y.B[5], Y.b);
    if (Y.mix < 1 && Y.from) { const q = Y.mix * Y.mix * (3 - 2 * Y.mix); _yq.copy(_yq2.copy(Y.from.q).slerp(_yq, q)); e = Y.from.e + (e - Y.from.e) * q; if (Y.from.h) _yh.copy(_yq2.copy(Y.from.h).slerp(_yh, q)); }
    (Y.lq || (Y.lq = new THREE.Quaternion())).copy(_yq); Y.le = e; (Y.lh || (Y.lh = new THREE.Quaternion())).copy(_yh);
    const r = arm.rotation, w = Y.was; w[0] = r.x; w[1] = r.y; w[2] = r.z; w[3] = low.rotation.x; w[4] = low.rotation.y; w[5] = low.rotation.z; if (cap) Y.hq.copy(cap.quaternion);
    arm.quaternion.slerp(_yq, u); low.rotation.set(w[3] + (e - w[3]) * u, w[4] * (1 - u), w[5] * (1 - u)); if (cap && !cap.userData._planted) cap.quaternion.slerp(_yh, u);
    Y.arm = arm; Y.low = low; Y.on = true;
  }
  const _yq2 = new THREE.Quaternion();
  function sayOff(ch) {
    const Y = ch._sy; if (!Y || !Y.on) return; const w = Y.was, cap = Y.arm.userData.cap;
    Y.arm.rotation.set(w[0], w[1], w[2]); Y.low.rotation.set(w[3], w[4], w[5]); if (cap && !cap.userData._planted) cap.quaternion.copy(Y.hq); Y.on = false;
  }
  function sayDone(ch, Y, cap) {
    if (Y.pose && cap && cap.userData.handPose === Y.pose && CBZ.charSetHandPose) CBZ.charSetHandPose(ch, Y.s > 0 ? "l" : "r", "relaxed");
    if (ch._stHk > 0.6) ch._stHk = 0.6;                       // (it was in his pocket: back in it, turned as a hand in a pocket is)
    ch._sy = null;
  }
  CBZ.sayHand = { on: sayOn, off: sayOff, KINDS: SAYING };

  CBZ.stands = { WAYS: STANDS, wayOf, step: standStep, handsOff: handsBackAgain, clear: standClear };

  // contract-vocabulary aliases so packages/ped brains can name poses naturally
  POSES.handsOnTable = POSES.table;
  POSES.croupier = POSES.deal;
  POSES.dealer = POSES.deal;
  POSES.clubDance = POSES.dance;
  POSES.groove = POSES.danceB;

  CBZ.charPoses = POSES;
  // where a rig's fist grip is, world (crowdgpu.js measures a held prop's
  // place from the bake rig with it, so the instanced copy holds it there)
  CBZ.charGripAt = function (ch, arm, out) { return gripAt(ch, arm, out) ? out : null; };

  // THE ONE ENTRY POINT both peds.js and packages.js use to set a rig's held
  // pose. Translates the verb vocabulary onto the rig flags animChar reads:
  //   "sit"           -> ch.sitting (animChar's native seated pose). An INSTANT
  //                      flag flip: right for a body placed seated at spawn,
  //                      wrong for a body anyone can watch. A person sitting
  //                      DOWN (or lying down, kneeling, getting up) in front
  //                      of the camera goes through CBZ.moves.sit / lie /
  //                      kneel / stand (entities/moves_posture.js), which walk,
  //                      turn and lower the body instead of popping the pose.
  //   "stand"/null    -> clears the pose (idle gait owns the arms)
  //   anything else   -> ch.pose = verb (looked up in CBZ.charPoses by animChar)
  CBZ.setCharPose = function (ch, verb) {
    if (!ch) return;
    if (!CBZ.CONFIG.CHAR_POSES) { ch.sitting = (verb === "sit"); ch.pose = null; return; }
    verb = verb || "stand";
    if (verb === "sit") { ch.sitting = true; ch.pose = null; return; }
    ch.sitting = false;
    ch.pose = (verb === "stand") ? null : verb;
  };
})();
