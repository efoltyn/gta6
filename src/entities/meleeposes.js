/* ============================================================
   entities/meleeposes.js — CBZ.meleePoses: every strike, guard, slip,
   hit reaction, fall and get-up the character rig can do.

   These used to be ~650 lines inside character.js animChar: hand-typed
   Euler angles per punch that happened to put a fist near a same-size
   chin, a knockdown that was a torso pitched back while the actor's GROUP
   was shoved into the floor, a stagger that was a wobble with no feet.
   This file replaces them with a body that fights from the ground up:

     · A STANCE with the lead foot forward, knees soft, weight on the balls
       of the feet, both fists up (lead at eye line, rear at the jaw), chin
       tucked, torso bladed. Feet are solved by two-bone IK onto the floor,
       so when the hips drop (level change, uppercut dip, a buckle) the knees
       bend and the shoes stay planted instead of sinking into the street.
     · EVERY PUNCH IS A WRIST PATH, solved by two-bone IK with an elbow
       pole — the same idea as the first-person arms (systems/fphands.js),
       which is why the two can land on the same frame: both run the same
       prog → drive envelope off ch.punchT/punchDur (BEAT below; the fist
       is fully out at prog 0.43 in both views). The body does the work:
       the rear heel turns, the hips lead, the shoulder protracts, the fist
       rolls over, the elbow extends through the target and the guard hand
       stays at the jaw. A straight goes out and comes back ON THE SAME
       LINE; a hook travels a flat arc with the elbow up at 90 degrees and
       pivots on the lead foot; an uppercut dips the knees and rises
       through the legs on a short vertical path; body shots change level
       (knees bend, the torso drops the fist to rib height).
     · The aim is a WORLD POINT (ch.punchAim, written by systems/
       verbs_strike.js from the target's live rig), so a jab reaches a tall
       man's chin and a short man's chin; with no aim it throws at a
       same-size opponent's chin.
     · Kicks (front, round, low, knee) are foot/knee paths on the same leg
       IK, with the plant foot pivoting under the hips.
     · Hit reactions by WHERE it landed (ch.hitReact): a straight drives the
       head back, a hook turns it sideways, an uppercut lifts the chin; a
       body shot folds the torso over the fist; a liver shot is a delayed
       fold into a knee drop; a leg kick buckles; a stagger takes a real
       step (ch.footStep — verbs_strike moves the root on the same curve).
     · A FALL (ch.fall) is keyframed in the rig, not a group topple: the
       knees buckle, the hips land first, the torso and head follow, and a
       KO'd man's arms do not break the fall; the get-up rolls to a knee,
       plants a hand and stands. Legacy ch.koT/koPose (games/boxing.js,
       city/arena_fights.js) drive the same fall.
     · HITSTOP: ch.freezeT pauses every clock here for its duration (wall
       time), which is what makes two bodies stop together on contact.

   Two hooks, called from character.js animChar (the only coupling):
     CBZ.meleePoses.strike(ch, dt, moving, J, yGait)  — stance, strikes,
         kicks, guard, slips, footwork, and the upper-body half of hit
         reactions. Runs where the old punch block ran.
     CBZ.meleePoses.react(ch, dt, moving, J)  — falls/get-ups, the head
         snap, the taser lock. Runs where the old KO block ran (last).

   Rig conventions (entities/character.js): the model faces +Z; physical
   LEFT is +X (arm la, leg rl), physical RIGHT is -X (arm ra, leg ll);
   negative rotation.x swings a limb forward; elbows fold negative, knees
   positive; body.rotation.y > 0 brings the RIGHT shoulder forward;
   body.rotation.z > 0 leans right; neck.rotation.x > 0 is chin down.
   Everything here is written absolute or damped, per-frame cost is ~zero
   for a rig that is not fighting, and nothing allocates after load.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const MP = CBZ.meleePoses = CBZ.meleePoses || {};

  const damp = (c, t, r, dt) => c + (t - c) * (1 - Math.exp(-r * dt));
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* ---- THE BEAT — shared with the first-person fist (systems/fpsmode.js
     animFists runs MP.drive off the same punchT/punchDur). The fist is fully
     out at prog 0.43 in both views.
     THE LIMB IS NOT A SINE. A half sine leaves the guard at its top speed and
     is slowest where it lands: a punch that floats into the man. A real one
     is the other way round: it starts from rest, is still accelerating at
     full reach, snaps back as fast as it went out, and then settles into the
     guard slowly. And the body goes first: hips and shoulders are half way
     round when the arm is a fifth of the way out (bodyOf), and they hold a
     moment after the fist has gone before they come back. */
  // bounce: where a blocked arm's clock is put (it comes off the guard, it does not hang on it)
  const BEAT = MP.BEAT = { driveStart: 0.16, driveLen: 0.54, impact: 0.43, recover: 0.62, bounce: 0.50 };
  const OUT_LEN = BEAT.impact - BEAT.driveStart, BACK_LEN = 0.39;
  function limbOf(u, r) {            // u: 0..1 going out, r: 0..1 coming back
    if (u < 1) return u <= 0 ? 0 : u * u * (1.5 - 0.5 * u);
    if (r >= 1) return 0;
    const q = 1 - r;
    return q * q * (0.25 + 0.75 * q);
  }
  function driveOf(p) { return limbOf((p - BEAT.driveStart) / OUT_LEN, (p - BEAT.impact) / BACK_LEN); }
  MP.drive = driveOf;
  /* FROM THE FLOOR UP: the rear heel, the hips over it, the chest over the hips,
     and only then the arm. Each starts before the one above it has got anywhere
     and each is home later than the fist. */
  function hipOf(p) { return sstep(0.02, 0.33, p) * (1 - sstep(0.52, 0.96, p)); }
  function bodyOf(p) { return sstep(0.10, BEAT.impact, p) * (1 - sstep(0.52, 0.94, p)); }
  MP.bodyDrive = bodyOf;
  // kicks: chamber first, so the foot arrives a touch later in the timer
  const KICK_START = 0.22, KICK_LEN = 0.50, KICK_OUT = 0.25, KICK_BACK = 0.30;
  function kickDriveOf(p) { return limbOf((p - KICK_START) / KICK_OUT, (p - KICK_START - KICK_OUT) / KICK_BACK); }
  MP.kickDrive = kickDriveOf;
  MP.kickImpactP = KICK_START + KICK_LEN / 2;
  MP.impactP = BEAT.impact;

  /* ---- THE BLOW VOCABULARY ------------------------------------------------
     dur   seconds, there and back (it lands at 0.43 of it: a jab in 0.17 s,
           a cross in 0.24, a hook in 0.26); the heavy variant is 15% slower
     hand  which fist by default (lead = the side the lead foot is on)
     path  how the wrist travels
     level "head" | "body" — where it goes on a man
     hip   hip/shoulder rotation through the drive (rad) — a jab barely turns,
           a cross turns the hips a full ~40 degrees
     wind  counter-rotation loaded before it (rad)
     fwd   hips travel forward over the lead leg (weight transfer, local u.)
     lean  torso pitch into it; dip = level change (local units of hip drop)
     pro   shoulder protraction (the shoulder drives through)
     roll  forearm roll at full extension (the fist turns over)
     heel  the rear heel turns (rear-hand power punches)
     pivot the lead foot pivots (hooks) */
  const KIND = MP.KINDS = {
    jab:          { dur: 0.40, hand: "lead", path: "straight", level: "head", hip: 0.26, wind: 0.05, fwd: 0.09, lean: 0.06, pro: 0.15, roll: 1.30 },
    cross:        { dur: 0.56, hand: "rear", path: "straight", level: "head", hip: 0.98, wind: 0.12, fwd: 0.15, lean: 0.10, pro: 0.15, roll: 1.30, heel: 1, side: 0.10 },
    hook:         { dur: 0.60, hand: "lead", path: "hook", level: "head", hip: 1.02, wind: 0.30, fwd: 0.03, lean: 0.03, pro: 0.04, roll: 0.25, pivot: 1, ext: -1.30, side: -0.08 },
    upper:        { dur: 0.58, hand: "rear", path: "upper", level: "head", hip: 0.66, wind: 0.20, fwd: 0.05, lean: 0.0, pro: 0.05, roll: -0.35, dip: 0.20, heel: 1, ext: -1.0 },
    body:         { dur: 0.60, hand: "lead", path: "hook", level: "body", hip: 0.92, wind: 0.26, fwd: 0.04, lean: 0.34, pro: 0.04, roll: 0.25, dip: 0.24, pivot: 1, ext: -1.15, side: -0.10 },
    bodyStraight: { dur: 0.56, hand: "rear", path: "straight", level: "body", hip: 0.80, wind: 0.10, fwd: 0.09, lean: 0.36, pro: 0.10, roll: 1.30, dip: 0.26, heel: 1, side: 0.08 },
    overhand:     { dur: 0.66, hand: "rear", path: "over", level: "head", hip: 1.05, wind: 0.26, fwd: 0.12, lean: 0.36, pro: 0.12, roll: 1.00, heel: 1, side: 0.20 },
    elbow:        { dur: 0.48, hand: "lead", path: "elbow", level: "head", hip: 0.92, wind: 0.34, fwd: 0.06, lean: 0.04, pro: 0.02, roll: 0, ext: -2.2 },
    headbutt:     { dur: 0.54, hand: "both", path: "clinch", level: "head", hip: 0, wind: 0, fwd: 0.10, lean: 0, pro: 0.04, roll: 0 },
    stab:         { dur: 0.42, hand: "rear", path: "stab", level: "body", hip: 0.52, wind: 0.18, fwd: 0.12, lean: 0.12, pro: 0.12, roll: 0.2, dip: 0.05, heel: 1 },
    shove:        { dur: 0.52, hand: "both", path: "shove", level: "body", hip: 0, wind: 0, fwd: 0.14, lean: 0.20, pro: 0.14, roll: 0 },
    // GROUND AND POUND, thrown from the mount (ch.mount, see THE MOUNT below):
    // a short punch cocked by the ear and driven DOWN through his face with
    // the hips posting behind it; the elbow, raised and dropped with the
    // whole torso falling on its point; the hammerfist, overhead and down,
    // pinky side first. level "ground" = his head where it lies.
    gnp:          { dur: 0.44, hand: "lead", path: "ground", level: "ground", hip: 0.42, wind: 0.24, fwd: 0, lean: 0.30, pro: 0.10, roll: 1.10 },
    gnpElbow:     { dur: 0.58, hand: "rear", path: "groundElbow", level: "ground", hip: 0.50, wind: 0.30, fwd: 0, lean: 0.50, pro: 0.04, roll: 0, ext: -2.3 },
    hammer:       { dur: 0.54, hand: "rear", path: "hammer", level: "ground", hip: 0.30, wind: 0.12, fwd: 0, lean: 0.34, pro: 0.06, roll: -1.20 },
    // WEAPONS IN THE HAND (systems/melee.js picks them off what is held).
    // bat: both hands on the handle, loaded behind the rear ear, the hips and
    // shoulders sling it flat through his head (path "swing"); slash: a blade
    // drawn right across him, there and next time back again; butt: the rifle's stock driven
    // straight out off the rear hip with the whole body behind it.
    bat:          { dur: 0.70, hand: "rear", path: "swing", level: "head", hip: 1.05, wind: 0.50, fwd: 0.10, lean: 0.08, pro: 0.06, roll: 0.20, heel: 1, pivot: 1, ext: -0.30 },
    slash:        { dur: 0.52, hand: "rear", path: "slash", level: "head", hip: 0.80, wind: 0.36, fwd: 0.08, lean: 0.12, pro: 0.06, roll: 0.30, heel: 1 },
    // the body under a rifle used as a weapon (entities/riflefight.js has the gun
    // and both arms): the long point off the back leg, the butt stroke off the
    // hips, both ends driven down into a man on the ground
    /* WITH A RIOT SHIELD (entities/shieldarm.js moves the arm and the sheet, this the body behind it): its face
       into him, its upper edge up into his face, swept back across him, at a run, its lower edge down on a man on the ground. */
    shieldFace:   { dur: 0.58, hand: "lead", path: "shield", level: "body", hip: 0.34, wind: 0.22, fwd: 0.22, lean: 0.22, pro: 0.10, roll: 0, heel: 1 },
    shieldEdge:   { dur: 0.56, hand: "lead", path: "shield", level: "head", hip: 0.46, wind: 0.14, fwd: 0.15, lean: 0.04, pro: 0.10, roll: 0, dip: 0.12, heel: 1 },
    shieldSweep:  { dur: 0.64, hand: "lead", path: "shield", level: "body", hip: -0.62, wind: -0.34, fwd: 0.10, lean: 0.08, pro: 0.06, roll: 0 },
    shieldCharge: { dur: 0.66, hand: "lead", path: "shield", level: "body", hip: 0.42, wind: 0.10, fwd: 0.26, lean: 0.34, pro: 0.12, roll: 0, heel: 1 },
    shieldDrop:   { dur: 0.70, hand: "lead", path: "shield", level: "floor", hip: 0.06, wind: 0.04, fwd: 0.12, lean: 0.46, pro: 0.02, roll: 0, dip: 0.30 },
    rifleThrust:  { dur: 0.66, hand: "rear", path: "straight", level: "body", hip: 0.62, wind: 0.24, fwd: 0.26, lean: 0.20, pro: 0.10, roll: 0, heel: 1 },
    rifleButt:    { dur: 0.72, hand: "rear", path: "straight", level: "head", hip: 0.95, wind: 0.38, fwd: 0.18, lean: 0.06, pro: 0.08, roll: 0, heel: 1 },
    rifleDown:    { dur: 0.74, hand: "rear", path: "straight", level: "body", hip: 0.10, wind: 0.05, fwd: 0.12, lean: 0.34, pro: 0.06, roll: 0, dip: 0.14 },
    butt:         { dur: 0.60, hand: "rear", path: "straight", level: "head", hip: 0.62, wind: 0.18, fwd: 0.16, lean: 0.14, pro: 0.14, roll: 0, heel: 1 },
  };
  // legacy spellings other files write into punchKind
  function kindKey(k) {
    if (k && KIND[k]) return k;
    if (k === "upper" || k === "uppercut") return "upper";
    if (k === "roundKick" || k === "kick") return "cross";
    return "cross";                                   // "", "straight", unknown → a straight
  }
  MP.kindKey = kindKey;
  const KICK = MP.KICKS = {
    front: { dur: 0.55, leg: "rear", level: "body" },
    round: { dur: 0.65, leg: "rear", level: "body" },
    low:   { dur: 0.55, leg: "rear", level: "legs" },
    knee:  { dur: 0.50, leg: "rear", level: "body" },
    // at a man on the floor (systems/verbs_strike.js V.groundKick; level
    // "floor" = his trunk where it lies)
    stomp:  { dur: 0.72, leg: "rear", level: "floor" },
    soccer: { dur: 0.62, leg: "rear", level: "floor" },
  };
  function kickKey(k) { return k === "round" || k === "roundKick" ? "round" : k === "low" ? "low" : k === "knee" ? "knee" : k === "stomp" ? "stomp" : k === "soccer" ? "soccer" : "front"; }
  MP.kickKey = kickKey;
  MP.durOf = function (kind, heavy) {
    const kk = KICK[kind] ? KICK[kind] : (kind === "kick" || kind === "roundKick") ? KICK[kickKey(kind)] : KIND[kindKey(kind)];
    return kk.dur * (heavy ? 1.15 : 1);
  };
  MP.isKick = function (kind) { return kind === "kick" || kind === "roundKick" || kind === "knee" || kind === "front" || kind === "round" || kind === "low" || kind === "lowKick" || kind === "stomp" || kind === "soccer"; };
  // "l" | "r" (the rig's arm/leg letters). Orthodox by default: lead = left.
  MP.leadSide = function (ch) { return ch && ch.southpaw ? "r" : "l"; };
  MP.armFor = function (ch, kind) {
    const k = KIND[kindKey(kind)], lead = MP.leadSide(ch);
    return k.hand === "rear" ? (lead === "l" ? "r" : "l") : lead;
  };
  MP.legFor = function (ch, kind) {
    const lead = MP.leadSide(ch), k = KICK[kickKey(kind)];
    return k.leg === "rear" ? (lead === "l" ? "r" : "l") : lead;
  };
  MP.levelOf = function (kind) { return MP.isKick(kind) ? KICK[kickKey(kind === "lowKick" ? "low" : kind)].level : KIND[kindKey(kind)].level; };

  /* ---- RIG DIMENSIONS (read once per rig off the live skeleton) ---------- */
  function dims(ch) {
    let D = ch._mD;
    if (D) return D;
    const P = ch.profile || {};
    const la = ch.parts.la, ll = ch.parts.ll;
    const armUp = P.armUp || 0.46, armLo = P.armLo || 0.46, legUp = P.legUp || 0.48, legLo = P.legLo || 0.47;
    const l1 = Math.max(0.12, armUp - 0.02), fy = -(armLo + 0.01), fz = 0.035, l2 = Math.hypot(fy, fz);
    const hipY = ch.hipY > 0 ? ch.hipY : (legUp + legLo);
    // the DRAWN head (character.js HEAD_DRAW scales the neck pivot)
    const hk = P.headK || 1, hs = (P.headSize || 0.6) * hk;
    const headY = (ch.neck ? ch.neck.position.y : hipY + 0.93) + (ch.head ? ch.head.position.y * hk : 0.3);
    D = ch._mD = {
      hs, headY, chinY: headY - 0.40 * hs, faceZ: 0.5 * hs,
      shY: la ? la.position.y : headY - 0.34, shX: la ? Math.abs(la.position.x) : 0.62,
      hipY, hipX: ll ? Math.abs(ll.position.x) : 0.23,
      l1, fy, fz, l2, tilt: Math.atan2(fz, -fy), maxR: (l1 + l2) * 0.985, minR: Math.abs(l1 - l2) + 0.06,
      g1: Math.max(0.12, legUp - 0.02), g2: legLo, footY: hipY - Math.max(0.12, legUp - 0.02) - legLo,
      torsoW: P.torsoW || 0.92, torsoD: P.torsoD || 0.5, legW: P.legW || 0.34, armW: P.armW || 0.3,
      scale: (ch.group && ch.group.userData && ch.group.userData.humanScale) || (ch.model ? ch.model.scale.y : 1) || 1,
      keys: null,
    };
    return D;
  }
  MP.dims = dims;

  /* ---- TWO-BONE IK WITH A POLE ---------------------------------------------
     Orients a limb so its end effector lies along the target direction and
     its middle joint (elbow/knee) swings toward the pole. `u` is the end
     effector in the limb's own frame for the chosen joint angle, `j` the
     joint point in that frame; `t` and `p` are in the PARENT frame. */
  const _a1 = new THREE.Vector3(), _a2 = new THREE.Vector3(), _a3 = new THREE.Vector3();
  const _b1 = new THREE.Vector3(), _b2 = new THREE.Vector3(), _b3 = new THREE.Vector3();
  const _mA = new THREE.Matrix4(), _mB = new THREE.Matrix4(), _q = new THREE.Quaternion();
  function orient(part, uy, uz, jy, tx, ty, tz, px, py, pz, k) {
    _a1.set(0, uy, uz).normalize();
    _a2.set(0, jy, 0).addScaledVector(_a1, -jy * _a1.y);
    if (_a2.lengthSq() < 1e-10) _a2.set(0, -_a1.z, _a1.y);
    _a2.normalize(); _a3.crossVectors(_a1, _a2);
    _b1.set(tx, ty, tz).normalize();
    _b2.set(px, py, pz); _b2.addScaledVector(_b1, -_b2.dot(_b1));
    if (_b2.lengthSq() < 1e-8) { _b2.set(0, 0, 1).addScaledVector(_b1, -_b1.z); if (_b2.lengthSq() < 1e-8) _b2.set(1, 0, 0).addScaledVector(_b1, -_b1.x); }
    _b2.normalize(); _b3.crossVectors(_b1, _b2);
    _mA.makeBasis(_a1, _a2, _a3).transpose();
    _mB.makeBasis(_b1, _b2, _b3).multiply(_mA);
    _q.setFromRotationMatrix(_mB);
    if (k >= 0.999) part.quaternion.copy(_q); else part.quaternion.slerp(_q, k);
  }
  // T, P in BODY space. pz = shoulder protraction. Returns nothing.
  function solveArm(ch, side, T, P, roll, pz, k, eMax, up) {
    const part = side === "L" ? ch.parts.la : ch.parts.ra;
    const low = part && part.userData.low;
    if (!low || k <= 0.001) return;
    const D = dims(ch);
    part.position.z = lerp(part.position.z, pz, k);
    if (up) shrug(ch, part, side, up * k);
    let dx = T.x - part.position.x, dy = T.y - part.position.y, dz = T.z - part.position.z;
    let d = Math.hypot(dx, dy, dz);
    if (d > D.maxR) {               // out of reach: the shoulder leads a little further
      const ex = Math.min(0.10, d - D.maxR) * k;
      part.position.z += ex; dz -= ex; d = Math.hypot(dx, dy, dz);
    }
    const dc = clamp(d, D.minR, D.maxR);
    const cosE = clamp((dc * dc - D.l1 * D.l1 - D.l2 * D.l2) / (2 * D.l1 * D.l2), -1, 1);
    // eMax: a hook and an uppercut keep their bend — they never straighten
    // out to chase a man who is too far away; they come up short
    const e = Math.min(eMax == null ? 0.02 : eMax, D.tilt - Math.acos(cosE));
    const uy = -D.l1 + D.fy * Math.cos(e) - D.fz * Math.sin(e);
    const uz = D.fy * Math.sin(e) + D.fz * Math.cos(e);
    orient(part, uy, uz, -D.l1, dx, dy, dz, P.x, P.y, P.z, k);
    low.rotation.x = lerp(low.rotation.x, e, k);
    low.rotation.y = lerp(low.rotation.y, roll, k);
    low.rotation.z = lerp(low.rotation.z, 0, k);
  }
  // a shoulder lifted to the jaw: on top of where the arm hangs, given back at the next frame's start
  function shrug(ch, part, side, y) {
    const was = side === "L" ? ch._mShL || 0 : ch._mShR || 0;
    part.position.y += y - was;
    if (side === "L") ch._mShL = y; else ch._mShR = y;
  }
  // T, P in MODEL space (the legs' parent). Knee bends positive.
  function solveLeg(ch, side, T, P, k) {
    const part = side === "L" ? ch.parts.rl : ch.parts.ll;
    const low = part && part.userData.low;
    if (!low || k <= 0.001) return;
    const D = dims(ch);
    const dx = T.x - part.position.x, dy = T.y - part.position.y, dz = T.z - part.position.z;
    const d = clamp(Math.hypot(dx, dy, dz), 0.16, (D.g1 + D.g2) * 0.999);
    const cosK = clamp((d * d - D.g1 * D.g1 - D.g2 * D.g2) / (2 * D.g1 * D.g2), -1, 1);
    const kn = Math.acos(cosK);
    orient(part, -D.g1 - D.g2 * Math.cos(kn), -D.g2 * Math.sin(kn), -D.g1, dx, dy, dz, P.x, P.y, P.z, k);
    low.rotation.x = lerp(low.rotation.x, kn, k);
    low.rotation.y = lerp(low.rotation.y, 0, k);
    low.rotation.z = lerp(low.rotation.z, 0, k);
    part.scale.y = lerp(part.scale.y, 1, k);
  }
  MP.solveArm = solveArm;
  MP.solveLeg = solveLeg;

  // Start a combination from the actual resting pose, or the last blow's
  // recoil. Reuse the snapshot and finish blending before contact.
  const _chainEuler = new THREE.Euler();
  MP.beginCombo = function (ch) {
    const l = ch.parts?.la, r = ch.parts?.ra;
    if (!l?.userData.low || !r?.userData.low || !ch.body) return;
    const m = ch._mChain || (ch._mChain = {
      joints: [ch.body, l, r, l.userData.low, r.userData.low].map(part => ({ part, q: new THREE.Quaternion() })),
    });
    for (const j of m.joints) j.q.copy(j.part.quaternion);
    // animChar applies the gait balance after this layer. Strip last
    // frame's balance from the captured chest so it cannot be added twice.
    if (ch._gv?.jOn) {
      const b = ch.body.rotation, g = ch._gv;
      m.joints[0].q.setFromEuler(_chainEuler.set(b.x - (g.jx || 0), b.y - (ch._jyD || 0), b.z - (g.jz || 0), b.order));
    }
    m.n = (ch._mSwingN || 0) + 1;
    m.idle = !(ch._mK > 0.5);
    m.lz = l.position.z; m.rz = r.position.z;
    m.liftL = ch._mShL || 0; m.liftR = ch._mShR || 0;
    m.hip = ch.hipYaw || 0;
    m.x = ch._mMx || 0; m.y = ch._mMy || 0; m.z = ch._mMz || 0; m.yaw = ch._mMr || 0;
  };

  /* ---- MODEL CHANNELS (hip drop / hip shift / pivot yaw) ------------------
     The model node is the rig's own local frame under the actor's group, and
     in the standing path nothing but the chair sit writes it. Delta-tracked,
     so a drop never compounds and is refunded exactly when it goes to zero.
     dl/mZ/mX are in rig (model-local) units. */
  function setModel(ch, dl, mZ, mX, mYaw) {
    const m = ch.model;
    if (!m) return;
    const s = dims(ch).scale;
    const y = -dl * s, z = mZ * s, x = mX * s;
    m.position.y += y - (ch._mMy || 0); ch._mMy = y;
    m.position.z += z - (ch._mMz || 0); ch._mMz = z;
    m.position.x += x - (ch._mMx || 0); ch._mMx = x;
    m.rotation.y += mYaw - (ch._mMr || 0); ch._mMr = mYaw;
  }
  function modelIdle(ch) { return !ch._mMy && !ch._mMz && !ch._mMx && !ch._mMr; }
  // ...given back, for whoever writes the model's place outright from here
  const letModel = MP.letModel = function (ch) {
    const m = ch.model;
    if (!m || modelIdle(ch)) return;
    m.position.y -= ch._mMy || 0; m.position.z -= ch._mMz || 0; m.position.x -= ch._mMx || 0; m.rotation.y -= ch._mMr || 0;
    ch._mMy = ch._mMz = ch._mMx = ch._mMr = 0;
  };

  // ---- per-frame scratch (the whole pose target lives here) ----
  // hy: where the hips face, apart from the chest (by). hL hR: how much of each hand is still at its
  // guard, which is a place by the FACE: the chest turns under it (homeHands). upL upR: shoulders lifted
  const GUARD0 = { deep: 0.08, wide: 0, low: 0, pace: 1 };    // a fighting stance nobody has made his own: how deep, how open the arms, how low the hands, how restless
  const S = { dl: 0, mZ: 0, mX: 0, mYaw: 0, bx: 0, by: 0, bz: 0, hy: 0, nx: 0, ny: 0, pzL: 0, pzR: 0, upL: 0, upR: 0, hL: 0, hR: 0, rollL: 0, rollR: 0, wk: 0, w2: 0, wl: 0, wf: 0, armK: 1, legK: 1, kickSide: null, aL: 1, aR: 1, _ah: 0, _ahK: 0, prL: 0, prR: 0 };
  const G0L = new THREE.Vector3(), G0R = new THREE.Vector3(), _hq = new THREE.Quaternion();
  function homeHands(ch, D) {
    if (!(S.hL > 0.01 || S.hR > 0.01) || !ch.neck) return;
    const n = ch.neck.position;
    _hq.copy(ch.body.quaternion).invert();
    for (let i = 0; i < 2; i++) {
      const h = i ? S.hR : S.hL, G = i ? G0R : G0L;
      if (h <= 0.01) continue;
      _t.copy(G).sub(n).applyQuaternion(_hq).add(n).sub(G);
      (i ? WR : WL).addScaledVector(_t, h);
    }
  }
  // no two blows alike: six numbers in -1..1 for this swing of this man
  function varOf(ch) {
    const v = ch._mV || (ch._mV = new Float32Array(6)), n = ch._mSwingN || 0;
    if (ch._mVn !== n) {
      ch._mVn = n;
      for (let i = 0; i < 6; i++) { const q = Math.sin((n + 1) * 12.9898 + (ch.phase || 0) * 3.7 + i * 78.233) * 43758.5453; v[i] = (q - Math.floor(q)) * 2 - 1; }
    }
    return v;
  }
  const WL = new THREE.Vector3(), WR = new THREE.Vector3(), PL = new THREE.Vector3(), PR = new THREE.Vector3();
  const FL = new THREE.Vector3(), FR = new THREE.Vector3(), QL = new THREE.Vector3(), QR = new THREE.Vector3();
  const _A = new THREE.Vector3(), _C = new THREE.Vector3(), _t = new THREE.Vector3(), _t2 = new THREE.Vector3();

  /* WHAT HE SWINGS IS AIMED BY ITS FAR END (ch.armedR: 1 it is in his right fist, 2 both go on it;
     entities/carry.js has it there, ch._wield). WD: the way it should point, in the chest's frame, and
     S.wk how much that matters now; S.w2 how much of the second hand is on it; S.wl how far from his
     fist the part that does the work is, and S.wf how much that part has to be at WT. The hand goes
     where that puts it, the forearm turns over and the wrist gives until the thing lies that way. */
  const WD = new THREE.Vector3(), WT = new THREE.Vector3();
  const _w0 = new THREE.Vector3(), _w1 = new THREE.Vector3(), _w2 = new THREE.Vector3(), _w3 = new THREE.Vector3(), _h0 = new THREE.Vector3(), _h1 = new THREE.Vector3(), _h2 = new THREE.Vector3(), _qh = new THREE.Quaternion();
  function heldOf(ch) { const W = ch.armedR ? ch._wield : null; return W && W.prop.visible && W.prop.parent ? W : null; }
  // the forearm turned over (low's y) so that what the fist holds comes as near w as it can. -> how far across at the wrist that takes, rad
  function turnOver(part, az, square, w, k) {
    const low = part.userData.low, e = low.rotation.x, c = Math.cos(e), s = Math.sin(e);
    _h2.copy(w).applyQuaternion(_qh.copy(part.quaternion).invert());
    const y = _h2.y * c + _h2.z * s, z = _h2.z * c - _h2.y * s, off = Math.acos(clamp(-y, -1, 1));
    let r = Math.atan2(_h2.x, z) - az; if (r > Math.PI) r -= 2 * Math.PI; else if (r < -Math.PI) r += 2 * Math.PI;
    low.rotation.y = lerp(low.rotation.y, clamp(r, -1.5, 1.5), k * sstep(0.08, 0.35, Math.sin(off)));      // (in line with the forearm its turn is nothing to it)
    return clamp(square - off, -0.80, 0.95);
  }
  // a point in the forearm's frame, in the chest's
  function ofArm(part, v) { const low = part.userData.low; return v.applyEuler(low.rotation).add(low.position).applyQuaternion(part.quaternion).add(part.position); }
  function layHeld(ch, D, W, k) {
    const C = CBZ.carry, part = ch.parts.ra, ext = S._k && S._k.ext != null && S._side === "R" ? S._k.ext : null;
    for (let i = 0; ; i++) {
      W.over = lerp(W.F.rest, turnOver(part, W.az, W.square, WD, k * S.wk), k * S.wk);
      C.wield(ch, W.prop);
      if (i > 1 || !(S.wf > 0.01)) break;
      C.held(ch, S.wl * D.scale, _h0); ofArm(part, _h0);   // (held() takes metres, S.wl is the rig's own units)
      WR.addScaledVector(_h0.sub(WT), -S.wf);
      solveArm(ch, "R", WR, PR, 0, S.pzR, k * S.aR, ext, S.upR);
    }
    if (S.w2 < 0.01) return;
    // the second fist, under the first: its middle is out past the wrist and in the palm, so it is solved, looked at and solved again
    const pl = ch.parts.la; C.held(ch, -W.F.two, _h0); ofArm(part, _h0);
    _w3.set(0, 0, -1).applyQuaternion(W.prop.quaternion).applyEuler(part.userData.low.rotation).applyQuaternion(part.quaternion);
    _h1.copy(_h0); _w2.copy(PL).lerp(_w1.set(0.75, -0.75, -0.15), S.w2);
    for (let i = 0; i < 3; i++) {
      _w0.copy(WL).lerp(_h1, S.w2);
      solveArm(ch, "L", _w0, _w2, 0, S.pzL, k, null, S.upL);
      const o = turnOver(pl, -W.az, W.square, _w3, k * S.w2); if (!C.second(ch, o, k * S.w2, _w1)) return;
      if (i < 2) _h1.add(_h0).sub(ofArm(pl, _w1));
    }
  }

  function isOn(o) { return !!(o && o.on); }
  function fallActive(ch) { return isOn(ch.fall); }
  MP.fallActive = fallActive;

  /* ---- AIM: a world point → this body's frame. With no aim, a same-size
     opponent's chin (or ribs) at conversational fighting distance. */
  function aimLocal(ch, level, side, world, out) {
    if (world) {
      out.copy(world);
      ch.body.worldToLocal(out);
      return out;
    }
    const D = dims(ch);
    const sx = side === "L" ? 1 : -1;
    // default aim in the unrotated model frame, then into body space
    if (level === "ground") out.set(sx * 0.04, D.footY + 0.24, 0.62);
    else out.set(sx * 0.10, level === "body" ? D.hipY + 0.40 : D.chinY - 0.03, level === "body" ? 1.42 : 1.52);
    ch.model.localToWorld(out);
    ch.body.worldToLocal(out);
    return out;
  }

  /* ============================================================
     HOOK 1 — MP.strike: stance, strikes, kicks, guard, slips, footwork.
     ============================================================ */
  const own = (ch) => ch._own || (ch._own = 0.01 + 0.98 * ((1.7 * (ch.phase || 0) + 0.31) % 1));      // (0..1, his for good: what keeps two men out of step)
  MP.strike = function (ch, dt, moving, J, yGait) {
    // HITSTOP: freezeT runs on wall time and stops every melee clock below
    const wall = CBZ.wallDt != null ? Math.min(0.1, CBZ.wallDt) : dt;
    let mdt = dt;
    if (ch.freezeT > 0) { ch.freezeT = Math.max(0, ch.freezeT - wall); mdt = 0; }
    ch._mdt = mdt;
    // last frame this layer solved the legs, or read the gait's feet (see _mFt)
    const hadFeet = !!(ch._mOwn || ch._mFtS);
    ch._mOwn = ch._mFtS = false;
    // back out last frame's additive head-snap offsets (added by MP.react)
    if (ch._rNx || ch._rNy || ch._rNz) {
      if (ch.neck) { ch.neck.rotation.x -= ch._rNx; ch.neck.rotation.y -= ch._rNy; ch.neck.rotation.z -= ch._rNz; }
      ch._rNx = ch._rNy = ch._rNz = 0;
    }
    // ...and last frame's PASSIVE neck counter-turn (see APPLY): the neck's
    // yaw is a channel nothing else re-anchors, so this layer must read the
    // clean neck, never its own previous write
    if (ch._mPnx || ch._mPny) {
      if (ch.neck) { ch.neck.rotation.x -= ch._mPnx; ch.neck.rotation.y -= ch._mPny; }
      ch._mPnx = ch._mPny = 0;
    }
    ch.body.rotation.y = damp(ch.body.rotation.y, yGait, 10, dt);
    if (ch._mShL) shrug(ch, ch.parts.la, "L", 0);
    if (ch._mShR) shrug(ch, ch.parts.ra, "R", 0);

    // ---- clocks ----
    const punching = ch.punchT > 0, kicking = ch.kickT > 0;
    if (punching) ch.punchT -= mdt;
    if (kicking) ch.kickT -= mdt;
    if (ch.blockT > 0) { ch.blockT -= mdt; ch.blockK = Math.min(1, (ch.blockK || 0) + mdt * 12); }
    else if (ch.blockK) { ch.blockK = damp(ch.blockK, 0, 10, dt); if (ch.blockK < 0.01) ch.blockK = 0; }
    if (ch.blockHitT > 0) ch.blockHitT -= mdt;
    const dodging = ch.dodgeT > 0;
    if (dodging) ch.dodgeT -= mdt;
    const fs = ch.footStep;
    if (fs && fs.on) { fs.t += mdt; if (fs.t >= fs.dur) fs.on = false; }
    const hr = ch.hitReact;
    if (hr && hr.on) { hr.t += mdt; if (hr.t >= hr.dur) hr.on = false; }
    if (ch.staggerT > 0) ch.staggerT -= mdt;
    if (ch.clutchT > 0) ch.clutchT -= mdt;
    if (ch.tauntT > 0) ch.tauntT -= mdt;
    // (ch._hurt: a hole in his trunk that is still open, systems/vitals.js)
    const HT = ch._hurt, open = HT && HT.on && !ch.sitting && !ch.lying && !ch.cuffed ? Math.max(HT.gut || 0, HT.chest || 0) : 0;
    const holds = ch.clutchT > 0 || open > 0.05;
    const first = hr && hr.on ? hr.kind === "shot" || hr.kind === "arm" ? hr.t < hr.dur * 0.55 : hr.t < 0.22 && !(ch.clutchW > 0.8) : false;       // (the reaction has him)
    ch._clK = damp(ch._clK || 0, holds && !first ? 1 : 0, holds ? 8 : 4, mdt);
    ch._clU = damp(ch._clU || 0, ch.clutchT > 0 ? 1 : 0.3 + 0.45 * open, ch.clutchT > 0 ? 8 : 1.6, mdt);
    if (ch._clK < 0.01 && !holds) ch._clK = ch._clU = ch._clO = 0;

    /* HANDS BEHIND THE BACK IS NOT A BODY THAT CANNOT MOVE. `cuffed` used to
       switch this whole layer off, so the kick and the headbutt a cuffed man
       is allowed (combat.js picks them) set their clocks, drew nothing and,
       with no foot or forehead ever reaching anybody, never landed: the
       button did nothing you could see. A cuffed man who is striking gets
       the layer for his legs, hips, torso and head; his ARMS stay where the
       cuffs hold them (armK below). Standing in cuffs is still no stance. */
    const cuffStrike = !!ch.cuffed && (punching || kicking) && !ch.verbHold;
    const hard = ch.surrender || ch.handsUp || (ch.cuffed && !cuffStrike) || ch.verbHold || fallActive(ch);
    /* THE HANDS STAY UP BETWEEN BLOWS. A body nobody had told to guard (the
       player: his fightStance is only the held block) squared up for the
       0.3 s of each punch and dropped out of it again before the next: fists
       to the chin and down to the thighs, feet apart and together, once per
       tap. A man who has just thrown, or just been hit in a fight he is in,
       keeps his guard for the same 2.5 s the first-person fists keep theirs
       (fpsmode guardHold). Walking off drops it in under a second. */
    if (((punching && ch.punchKind !== "shove") || kicking) && !ch.cuffed) ch._mHold = 2.5;   // (a shove is not a fight)
    else if (ch._mHold > 0) {
      if (hr && hr.on && !hr.shot && hr.t < 0.1) ch._mHold = 2.5;
      ch._mHold -= dt * (moving && (ch._mMv || 0) > 0.9 ? 4 : 1);
    }
    const held = ch._mHold > 0 && !ch.cuffed;
    /* AND WHEN IT IS OVER (whoever drove him has taken ch.fightStance off him) they come
       down: he stands there getting his breath, looks at the man on the floor, shakes
       out the hand he hit him with, looks round. Walking off ends it, or a new fight. */
    if (ch.fightStance) ch._afT = 0.01;
    else if (ch._afT > 0) {
      ch._afT = punching || kicking || (held && ch === CBZ.playerChar) ? 0.01 : ch._afT + dt;      // (your own guard is up as long as it was)
      if (hard || (moving && (ch._abSpd || 0) > 1 && ch._afT > 0.6) || ch._afT > 4.2 + 1.8 * own(ch)) ch._afT = 0;
    }
    const after = !ch.fightStance && ch._afT > 0.01;
    const stanceOK = (ch.fightStance || held || after) && !ch.aimingPose && !ch.carryPose;
    // THE MOUNT blends in and out on its own clock: on top of a downed man
    // the stance below kneels astride him (ch.mount is written by
    // systems/verbs_strike.js V.groundStrike, cleared when he gets up or you
    // leave him)
    ch._mountK = damp(ch._mountK || 0, ch.mount && !hard ? 1 : 0, ch.mount ? 9 : 6, dt);
    if (ch._mountK < 0.004 && !ch.mount) ch._mountK = 0;
    const mounted = ch._mountK > 0;
    const act = punching || kicking || ch.blockT > 0 || ch.blockK > 0 || dodging || (fs && fs.on) ||
      (hr && hr.on) || ch.staggerT > 0 || ch._clK > 0 || mounted || !!(ch._mStep && ch._mStep.on) || !!ch.tie || ch.tauntT > 0 || !!(ch.haul && ch.haul.k > 0) || !!(ch.pin && ch.pin.k > 0) || !!(ch.knf && ch.knf.k > 0) || !!(ch.ward && ch.ward.k > 0);
    let mStepOn = false;
    /* A MAN WHO IS NOT FIGHTING DOES NOT SQUARE UP TO BE HIT. A reaction or
       a step on a body with no guard up (a bystander shot in the street, a
       guard shoved by an inmate) used to pull the whole boxing stance in
       under it for the length of the beat: lead foot out, rear foot back,
       torso bladed 17 degrees, fists at the chin, then all of it easing back
       out. On a walking man that read as his feet swapping under him while
       his shoulders swung round, the "stuck foot, spinning" the owner saw.
       A passive body reacts from the pose it was already in: every channel
       below starts at its current value and the reaction adds deltas. */
    // (latched at rest, so a guard that drops still fades out of its stance)
    const fighting = ch.fightStance || held || punching || kicking || ch.blockT > 0 || ch.blockK > 0 || dodging || mounted || !!ch.tie || !!(ch.haul && ch.haul.on) || !!(ch.pin && ch.pin.on) || !!(ch.knf && ch.knf.on) || !!(ch.ward && ch.ward.on);
    if (fighting) ch._mPas = false;
    else if (!(ch._mK > 0.01)) ch._mPas = true;
    const passive = !!ch._mPas;
    const want = !hard && (act || stanceOK) ? 1 : 0;
    /* THE STANCE'S FEET ARE PLANTED FEET. This layer used to hold both feet
       at fixed spots in the body's own frame, so every turn to keep facing
       the other man swung them round on the floor like a compass, and
       squaring up or standing down slid them 20 cm apart and together. The
       spots are now where entities/gait.js plants and re-steps the feet
       (ch._gSt: the lead side's sign; 0 = stand normally): turning or
       drifting in the stance is taken in steps, a foot at a time. The leg
       solve below only runs when the gait cannot have the legs (a kick, a
       footwork step, the mount, a rig with no gait). */
    /* (NOT WHILE HE IS GETTING ON A DOWNED MAN, ch._mountGo. He stands
       across the man at a distance worked out for feet under the hips
       (systems/verbs_strike.js, 28 cm off his side). Squared up, the lead
       foot is 21 cm AHEAD of the root: toward the man, its ankle 7 cm from
       his side, and that shin leaned into his ribs as the hips went over.
       Always the lead leg, so always the left.) */
    ch._gSt = want && !passive && !mounted && !ch._mountGo && !ch.cuffed && (ch.fightStance || held) ? (ch.southpaw ? -1 : 1) : 0;
    ch._gHeel0 = ch._gHeel1 = ch._gTurn0 = ch._gTurn1 = 0;
    if (want && hr && hr.on && hr.t < 0.05) ch._mK = Math.max(ch._mK || 0, 0.85);   // a hit does not fade in
    ch._mK = damp(ch._mK || 0, want, want ? 16 : 7, dt);
    // (the ground a footwork step covers is that step's, not a walk: read as one, every step he took in a fight let his knees up)
    ch._mMv = damp(ch._mMv || 0, moving && !(fs && fs.on && (ch._abSpd || 0) < 2.6) ? 1 : 0, 9, dt);
    // THE HANDS CLOSE. A guard and a punch are fists (a shove is two open
    // palms); when the fight is over they open back to the relaxed hang. An
    // armed hand belongs to the weapon code, so a carried gun or blade is
    // never touched here.
    const kn = ch.knf && ch.knf.k > 0 ? ch.knf : null, wd = ch.ward && ch.ward.k > 0 ? ch.ward : null;
    if (typeof ch.setHandPose === "function") {
      const armed = ch.aimingPose || ch.carryPose || ch.bladeCarry || ch.armedR;
      const off = hard || ch.cuffed || passive || ch._mK < 0.25;
      let hand = off ? null : (punching && ch.punchKind === "shove") || (ch.haul && ch.haul.on && !ch.haul.pull) ? "open" : ch.tauntT > 0 && !punching && !(ch.blockT > 0) ? TAUNTS[ch.taunt].hand : "fist";
      // the hand without the knife in it is a hand, and so are both of a man who has one coming at him
      if (!off && wd) hand = wd.over ? "grip" : "open";
      if (!off && (ch.knifeOut || ch.wary) && hand === "fist") hand = kn && (kn.atk ? kn.grab : kn.hands) > 0.8 ? "grip" : "open";
      if (hand === "fist" && !punching && ch._looseK > 0.6 && ch._looseV < 0.3) hand = "relaxed";
      if (ch._2h > 0.5 && ch._wield && ch._wield.G2 && hand) hand = ch._wield.G2.pose;
      if (hand !== (ch._mHand || null)) {
        if (hand) { ch.setHandPose("l", hand); if (!armed) ch.setHandPose("r", hand); }
        else if (!fallActive(ch)) { ch.setHandPose("l", "relaxed"); if (!armed) ch.setHandPose("r", "relaxed"); }
        ch._mHand = hand;
      }
    }
    if (ch._press && (hard || ch._mK < 0.003) && !(ch.fall && ch.fall.on && ch.fall.prs)) letGo(ch, 3);
    const HW = heldOf(ch);
    if (ch._mK < 0.003) {
      ch._mK = 0;
      if (ch._wield && ch._wield.over != null) { ch._wield.over = null; ch._2h = ch._arK = 0; CBZ.carry.wield(ch, ch._wield.prop); }
      if (!modelIdle(ch) && !fallActive(ch)) setModel(ch, 0, 0, 0, 0);
      return;
    }
    const K = ch._mK, mv = ch._mMv;
    const D = dims(ch);
    const lead = ch.southpaw ? "R" : "L", lx = lead === "L" ? 1 : -1;
    const rear = lead === "L" ? "R" : "L";

    // ================= STANCE (the base everything overlays) ==============
    const gas = after ? Math.max(clamp01(ch.winded || 0), 0.6 * sstep(5.5, 1.8, ch._afT)) : clamp01(ch.winded || 0);
    const leadF = lead === "L" ? FL : FR, rearF = lead === "L" ? FR : FL;
    if (passive) {
      // the NEUTRAL base: the rig as animChar left it, feet under the hips,
      // arms hanging; reactions below add to this and nothing else moves
      const b0 = ch.body.rotation, n0 = ch.neck ? ch.neck.rotation : null;
      S.dl = 0; S.mZ = 0; S.mX = 0; S.mYaw = 0;
      // b0.y still contains the last reaction, only partly damped away.
      // Anchor this frame's twist to gait so a single round cannot wind the
      // shoulders up a little further on each render.
      S.bx = b0.x - ch.lean * mv; S.by = hr?.on && hr.shot ? yGait : b0.y; S.bz = b0.z - ch.sway * mv;
      S.nx = (n0 ? n0.x : 0) + S.bx * 0.5; S.ny = (n0 ? n0.y : 0) + S.by * 0.8;
      S.pzL = ch.parts.la ? ch.parts.la.position.z : 0; S.pzR = ch.parts.ra ? ch.parts.ra.position.z : 0;
      S.hy = 0.55 * S.by; S.hL = S.hR = S.upL = S.upR = 0; S.wk = S.w2 = S.wf = 0;
      S.rollL = 0; S.rollR = 0;
      S.armK = 0; S.legK = 1 - mv; S.kickSide = null; S.aL = S.aR = 1; S._ah = 0; S.prL = S.prR = 0;
      const hang = D.shY - (D.l1 + D.l2) * 0.93;
      WL.set(D.shX + 0.04, hang, 0.05); WR.set(-(D.shX + 0.04), hang, 0.05);
      PL.set(0.25, -0.3, -1); PR.set(-0.25, -0.3, -1);
      FL.set(D.hipX, D.footY, 0.02); FR.set(-D.hipX, D.footY, 0.02);
      QL.set(0.05, 0, 1); QR.set(-0.05, 0, 1);
    } else {
    const gd = ch.gd || GUARD0;
    // (every man starts somewhere else in it and goes at his own pace: no two are in step)
    const ph = ch.fightPh = (ch.fightPh || 11 * own(ch)) + mdt * (1 - gas * 0.45) * (gd.pace || 1);
    /* NEVER STILL. His weight goes from one foot to the other and never the same way twice,
       he bounces for a few beats and stops, the shoulders ride on his breath, the
       hands drift and the lead one paws at the air. */
    const w1 = 0.62 * Math.sin(ph * 2.1) + 0.38 * Math.sin(ph * 3.7 + 1.1), w2 = Math.sin(ph * 5.2 + 1.3), w3 = Math.sin(ph * 1.7 + 0.6);
    const pant = gas * Math.sin(ch.breath * 4.6), air = (1 - gas) * Math.sin(ch.breath * 3.3 + (ch.phase || 0));
    const hop = Math.max(0, Math.sin(ph * 0.83)) * (1 - gas) * Math.sin(ph * 11), paw = Math.pow(Math.max(0, Math.sin(ph * 1.23 + 0.4)), 16);
    // on the balls of his feet with the knees soft, as deep as he was taught to
    // (ch.gd, systems/melee.js); a gassed man stands up and heaves
    S.dl = gd.deep + (0.014 * w2 + 0.011 * hop) * (1 - gas * 0.7) - gas * 0.03;
    S.mZ = 0.016 * w3 + 0.012 * w1; S.mX = 0.050 * w1 * lx; S.mYaw = 0;
    // bladed: the hips as the feet stand, the chest a little more, the back rounded over the guard
    S.bx = 0.20 - 0.07 * gd.wide + 0.014 * w2 + 0.018 * air + gas * 0.12 + pant * 0.055;
    S.by = -0.42 * lx + 0.075 * w1;
    S.hy = -0.34 * lx + 0.055 * w1;
    S.bz = 0.030 * w1 * lx;
    S.nx = 0.22 - 0.06 * gd.wide - gas * 0.14 + 0.03 * w3; S.ny = 0.05 * Math.sin(ph * 1.31);     // chin on the chest, eyes under the brows
    S.pzL = 0.06; S.pzR = 0.06; S.upL = S.upR = 0.035 * (1 - gas) + 0.02 * pant + 0.014 * air; S.rollL = 0; S.rollR = 0;
    S.hL = S.hR = 1;
    S.armK = 1; S.legK = 1 - mv; S.kickSide = null; S.aL = S.aR = 1; S._ah = 0; S.prL = S.prR = 0;
    // guard: the lead fist at the eye line a hand's length out, the rear one on the
    // jaw, elbows on the ribs; they drift, and a gassed guard sags to the collarbones
    const gy = gas * 0.36, leadW = lead === "L" ? WL : WR, rearW = lead === "L" ? WR : WL;
    leadW.set(lx * (0.15 + 0.07 * gd.wide + 0.022 * w3 - 0.05 * paw), D.chinY + 0.055 - 0.17 * gd.low - gy + 0.034 * Math.sin(ph * 2.6 + 2) - 0.02 * paw, D.faceZ + 0.25 + 0.05 * gd.low - gas * 0.08 + 0.030 * Math.sin(ph * 2.05) + 0.13 * paw);
    rearW.set(-lx * (0.145 + 0.06 * gd.wide + 0.012 * w1), D.chinY + 0.025 - 0.09 * gd.low - gy * 0.8 + 0.024 * Math.sin(ph * 1.9 + 0.5) + 0.02 * paw, D.faceZ + 0.105 + 0.05 * gd.wide + 0.018 * w2);
    PL.set(0.20 + 0.40 * gd.wide, -1, 0.02); PR.set(-0.20 - 0.40 * gd.wide, -1, 0.02);
    // feet (group frame, rig units): lead foot forward, rear back and out, rear heel up
    // (the same spots gait.js plants: STANCE there)
    leadF.set(lx * (D.hipX + 0.03), D.footY, 0.30);
    rearF.set(-lx * (D.hipX + 0.10), D.footY + 0.025, -0.30);
    /* A MAN FIGHTING FOR HIS LIFE IS NOT BOXING (ch.fightLow, 0..1). A ring
       stance is tall and narrow because there is a rule against everything
       below the belt and nobody is trying to get hold of anybody. Men who are
       (combatives films, wrestlers, knife men) get DOWN: hips a hand and a half
       lower, feet wide, the trunk pitched over the lead knee with the chin
       behind the shoulder, the hands out in front at chest height to catch,
       parry and grab. The feet are gait.js's (restSpot reads the same number). */
    const low = clamp01(ch.fightLow || 0);
    if (low > 0) {
      S.dl += (0.15 - 0.05 * gas) * low;
      S.bx += 0.33 * low; S.nx -= 0.20 * low;
      S.bz += 0.05 * Math.sin(ch.fightPh * 1.3) * low;
      S.mX += 0.035 * Math.sin(ch.fightPh * 1.3) * low;          // weight from foot to foot
      S.mZ += 0.03 * low;
      const hx = 0.03 * Math.sin(ch.fightPh * 1.9), hy = 0.03 * Math.cos(ch.fightPh * 2.3);
      leadW.x += lx * 0.09 * low; leadW.y -= (0.20 + hy) * low; leadW.z += (0.20 + hx) * low;
      rearW.x -= lx * 0.05 * low; rearW.y -= (0.16 - hy) * low; rearW.z += (0.16 - hx) * low;
      PL.x += 0.35 * low; PR.x -= 0.35 * low;
      leadF.x += lx * 0.07 * low; leadF.z += 0.08 * low;
      rearF.x -= lx * 0.09 * low; rearF.z -= 0.10 * low;
    }
    /* NOT IN IT YET (ch.loose, 0..1, systems/melee.js: the ones round the outside
       of a crowd, a man who has been pulled off): up off his haunches, going from foot to
       foot, his hands anywhere between hanging at his sides and half up in front of him:
       each man his own way, and another way every few seconds. */
    const lo = ch._looseK = damp(ch._looseK || 0, punching || kicking || ch.blockT > 0 || dodging ? 0 : after ? 1 : ch.loose || 0, 4, mdt);
    if (lo > 0.01) {
      const q1 = Math.sin(ph * 1.55), q2 = Math.sin(ph * 2.3 + 0.7), n = Math.floor(ph / 6.5), v0 = after ? 0.1 : (n * 0.618 + own(ch)) % 1;
      const v = ch._looseV = damp(ch._looseV == null ? v0 : ch._looseV, v0, 2.2, mdt), hg = 1 - sstep(0.15, 0.55, v), hi = sstep(0.55, 0.9, v);
      S.dl -= (0.075 + 0.02 * hg) * lo; S.bx -= (0.13 + 0.05 * hg) * lo; S.nx -= 0.16 * lo; S.by *= 1 - (0.45 + 0.3 * hg) * lo; S.hy *= 1 - (0.45 + 0.3 * hg) * lo;
      S.mX += 0.055 * q1 * lo; S.bz -= 0.05 * q1 * lo; S.upL -= 0.03 * lo; S.upR -= 0.03 * lo;
      const down = D.shY - (D.l1 + D.l2) * 0.94;
      _t.set(lx * lerp(0.27, D.shX + 0.07, hg), lerp(D.hipY + 0.36 + 0.16 * hi + 0.03 * q2, down, hg), lerp(D.faceZ + 0.28, 0.12, hg) + 0.03 * q1); leadW.lerp(_t, lo);
      _t.set(-lx * lerp(0.27, D.shX + 0.08, hg), lerp(D.hipY + 0.30 + 0.20 * hi - 0.03 * q1, down, hg), lerp(D.faceZ + 0.22, 0.07, hg) - 0.03 * q2); rearW.lerp(_t, lo);
      const bt = lo * (1 - hg), bk = lo * hg;
      PL.x += 0.45 * bt - 0.10 * bk; PR.x -= 0.45 * bt - 0.10 * bk; PL.z -= 1.6 * bk; PR.z -= 1.6 * bk;
    }
    let look = ch.glance || 0;
    if (after) {
      const u = ch._afT, sd = own(ch) < 0.5 ? 1 : -1, sh = own(ch) > 0.35 ? sstep(0.9, 1.05, u) * sstep(1.75, 1.5, u) : 0;
      S.nx += 0.24 * sstep(0.2, 0.5, u) * sstep(1.9, 1.6, u);
      look = ch === CBZ.playerChar ? 0 : u > 1.9 && u < 2.6 ? 0.75 * sd : u > 3.0 && u < 3.8 ? -0.65 * sd : 0;
      if (sh > 0) { rearW.x += 0.040 * sh * Math.sin(u * 36); rearW.y += 0.10 * sh; rearW.z += 0.13 * sh + 0.025 * sh * Math.sin(u * 36 + 1); }
    }
    // his eyes off the man for a moment (ch.glance, rad to his left; whoever drives him says when)
    const gl = ch._glK = damp(ch._glK || 0, punching || kicking || ch.blockT > 0 || dodging ? 0 : look, 8, mdt);
    if (gl > 0.01 || gl < -0.01) { S.ny += gl; S.nx -= 0.14 * Math.min(1, Math.abs(gl)); S.by += 0.18 * gl; }
    /* A KNIFE IN THE HAND (ch.knifeOut) IS NOT CARRIED BY THE FACE. It stays back beside the
       hip with the elbow behind it, point first, where nobody can get hold of it; the empty
       hand lies across his own throat and heart, and only leaves them to catch hold of something. */
    const kf = ch._knK = damp(ch._knK || 0, ch.knifeOut ? 1 : 0, 7, mdt);
    if (kf > 0.01) {
      const q = Math.sin(ch.fightPh * 2.2 + 1), j = Math.pow(Math.max(0, Math.sin(ch.fightPh * 3.7)), 6);
      S.bx += 0.15 * kf; S.dl += 0.07 * kf; S.nx -= 0.10 * kf;
      _t.set(lx * (0.03 + 0.05 * w1), D.shY - 0.13 + 0.05 * q, D.torsoD * 0.5 + 0.17 + 0.05 * w3 + 0.10 * paw); leadW.lerp(_t, kf);
      _t.set(-lx * 0.33, D.shY - 0.45 + 0.02 * w2, 0.43 + 0.08 * j); rearW.lerp(_t, kf);
      (lead === "L" ? PL : PR).lerp(_t2.set(lx * 0.8, -0.8, -0.1), kf); (lead === "L" ? PR : PL).lerp(_t2.set(-lx * 0.18, -0.25, -1), kf);
      if (lead === "L") { S.hL *= 1 - 0.6 * kf; S.hR *= 1 - kf; } else { S.hR *= 1 - 0.6 * kf; S.hL *= 1 - kf; }
      S.upL *= 1 - 0.6 * kf; S.upR *= 1 - 0.6 * kf;
    }
    /* A CLUB OR A LONG BLADE waits over the shoulder on its own side, clear of his head, the elbow
       under it, both hands on it if it is that long; else the empty one is out in front. Round the
       outside he lets it hang, or it lies on his shoulder. */
    const cb = HW && !ch.knifeOut ? 1 : 0, ar = ch._arK = damp(ch._arK || 0, cb, 7, mdt);
    const on2 = cb && ch.armedR > 1 && lo < 0.5 && !(hr && hr.on) && !(ch.staggerT > 0) && !(ch._clK > 0.2) && !(ch.tauntT > 0) && !kn && !wd && !(ch.haul && ch.haul.on) && !(ch.pin && ch.pin.on) && !ch.tie;
    S.w2 = ch._2h = damp(ch._2h || 0, on2 ? 1 : 0, 11, mdt); S.wf = 0; S.wl = HW ? (ch._wLen || HW.tip) / D.scale : 0;
    S.wk = HW ? Math.max(ar * (1 - lo), kf) : 0;
    if (S.wk > 0.01) {
      if (ar > kf) {
        const two = ch.armedR > 1, q1 = Math.sin(ch.fightPh * 1.9 + 2), q2 = Math.sin(ch.fightPh * 2.7 + 1);
        _t.set((two ? -0.26 : -0.43) - 0.02 * q1, D.shY + (two ? 0 : 0.14) + 0.03 * q2, (two ? 0.40 : 0.27) + 0.02 * q1); WR.lerp(_t, S.wk);
        PR.lerp(two ? _t2.set(-0.70, -0.90, -0.10) : _t2.set(-0.45, -1, -0.10), S.wk); S.hR *= 1 - S.wk; if (two) S.hL *= 1 - S.wk;
        WD.set(-0.10 + 0.05 * q1, 0.88, -0.42 + 0.09 * q2).normalize();
      } else WD.set(0.12 + 0.05 * w1, 0.16 + 0.06 * w2, 1).normalize();
    }
    /* ...AND ONE COMING AT HIM (ch.wary). Nobody boxes that either: both hands open and out
       where they can catch the arm, everything that can be cut held back behind them,
       and he bends at the waist to keep his belly away from it. */
    const wa = ch._waK = damp(ch._waK || 0, ch.wary && !punching && !kicking && !kn ? 1 : 0, 7, mdt);
    if (wa > 0.01) {
      const q = Math.sin(ch.fightPh * 2.7), r = Math.sin(ch.fightPh * 2.1 + 2);
      S.bx += 0.20 * wa; S.dl += 0.06 * wa; S.mZ -= 0.13 * wa; S.nx -= 0.08 * wa; S.by *= 1 - 0.45 * wa; S.hy *= 1 - 0.45 * wa;
      _t.set(lx * (0.25 + 0.05 * r), D.shY - 0.34 + 0.06 * q, 0.54 + 0.06 * r); leadW.lerp(_t, wa);
      _t.set(-lx * (0.24 - 0.04 * q), D.shY - 0.44 + 0.06 * r, 0.43 + 0.06 * q); rearW.lerp(_t, wa);
      PL.lerp(_t2.set(0.75, -0.8, -0.2), wa); PR.lerp(_t2.set(-0.75, -0.8, -0.2), wa);
      S.hL *= 1 - 0.7 * wa; S.hR *= 1 - 0.7 * wa;
    }
    /* ROCKED (his daze, systems/verbs_strike.js CONDITION): the legs are not his,
       the head rolls on its neck, one hand is still up and the other feels for
       something to hold. */
    const dz = ch._mCond ? sstep(0.30, 0.85, ch._mCond.daze) : 0;
    if (dz > 0) {
      const t1 = Math.sin(ch.fightPh * 3.3), t2 = Math.sin(ch.fightPh * 2.1 + 1.9);
      S.dl += (0.10 + 0.05 * t1) * dz;
      S.mX += 0.09 * t2 * dz; S.mZ += 0.05 * t1 * dz;
      S.bx += (0.10 + 0.08 * t2) * dz; S.bz += 0.13 * t2 * dz; S.by += 0.12 * t1 * dz;
      S.nx += 0.16 * dz; S.ny += 0.22 * t2 * dz;
      leadW.z += 0.20 * dz; leadW.y -= (0.16 + 0.05 * t1) * dz; leadW.x += lx * 0.08 * dz;
      rearW.y -= 0.05 * dz;
    }
    if (ch.tauntT > 0 && !punching && !kicking && !(ch.blockT > 0) && !dodging) tauntPose(ch, D, lx, leadW, rearW);
    if (lx > 0) ch._gHeel0 = 0.16; else ch._gHeel1 = 0.16;      // the rear heel is light
    QL.set(0.25, 0.1, 1); QR.set(-0.25, 0.1, 1);                 // knees track over the toes
    G0L.copy(WL); G0R.copy(WR);
    }
    /* THE FEET START WHERE THEY STAND. When this layer takes the legs (a
       kick, a footwork step) it used to put both feet on its own spots at
       once: a man kicking from a square stand had his plant foot slide 20 cm
       forward under him during the chamber. While the gait has the legs its
       planted feet are sampled here every frame (group frame, rig units),
       and those are the spots this layer works from when it takes over; the
       gait takes them back where this layer leaves them (gait.js plantInit
       reads _mFt while _mOwn) and steps them home. */
    const GV = ch._gv;
    const FT = ch._mFt || (ch._mFt = new Float32Array(4));       // [Lx, Lz, Rx, Rz], made once per rig
    // (GV.adopt: the gait has already let go to this layer, its plants are void)
    if (CBZ.gait && ch._gOn && GV && GV.init && GV.w > 0.5 && !GV.adopt && ch.group) {
      const g = ch.group, yaw = g.rotation.y, c = Math.cos(yaw), sn = Math.sin(yaw), inv = 1 / D.scale;
      for (let i = 0; i < 2; i++) {
        const F = GV.feet[i];
        const dx = (F.sw ? F.tx : F.x) - g.position.x - (GV.ox || 0), dz = (F.sw ? F.tz : F.z) - g.position.z - (GV.oz || 0);
        const o = i ? 0 : 2;                                      // gait foot 1 is the leg on +X ("L" here)
        FT[o] = (dx * c - dz * sn) * inv; FT[o + 1] = (dx * sn + dz * c) * inv;
      }
      ch._mFtV = ch._mFtS = true;
    } else if (!hadFeet) ch._mFtV = false;
    /* ...AND THEY STAY THERE WHEN THE ROOT TURNS. The spots are kept in the
       body's frame, so a root turning while this layer has the legs (the
       turn to face a man now takes the wind-up, systems/verbs_strike.js)
       swung both feet round with it like the legs of a compass. The turn is
       taken back out of them: they stay where they are on the floor and
       the body turns over them; the gait steps them round afterward. */
    {
      const gyaw = ch.group ? ch.group.rotation.y : 0;
      if (ch._mFtV && !ch._mFtS && hadFeet && ch._mYawP != null) {
        let da = (gyaw - ch._mYawP) % (Math.PI * 2);
        if (da > Math.PI) da -= Math.PI * 2; else if (da < -Math.PI) da += Math.PI * 2;
        if (da && Math.abs(da) < 1.2) {
          const c = Math.cos(da), sn = Math.sin(da);
          for (let o = 0; o < 4; o += 2) {
            const lx = FT[o], lz = FT[o + 1];
            FT[o] = lx * c - lz * sn; FT[o + 1] = lx * sn + lz * c;
          }
        }
      }
      ch._mYawP = gyaw;
    }
    /* THE STANDING FOOT OF A KICK IS A SPOT ON THE FLOOR, not a spot under
       the body. The feet above are kept in the body's frame, so anything
       that moved or turned the root while the leg was out (the last of a
       walk the kick was thrown from, a shove, the turn to face him) dragged
       the one foot that was on the ground along with it. While a kick has
       the legs and no footwork step is moving the root on purpose, the
       plant foot is held where it stands in the world and the hips ride
       over it; a root that has gone further than the leg can stand on
       drags it (that is a slide, and it is one). */
    const PLn = ch._mPl || (ch._mPl = { on: false, x: 0, z: 0, n: -1, at: 0 });
    if (ch.kickT > 0 && ch._mFtV && ch.group && !(fs && fs.on)) {
      const g = ch.group, yaw = g.rotation.y, c = Math.cos(yaw), sn = Math.sin(yaw);
      const o = ch.kickLeg === "l" ? 2 : 0;                       // kicking with the +X leg: the -X foot stands
      // (a spot kept from another kick, or from before this rig sat out some
      // frames on the floor, is not this kick's foot)
      const nowMs = CBZ.now || 0, swingN = ch._mSwingN || 0;
      if (PLn.n !== swingN || Math.abs(nowMs - PLn.at) > 250) PLn.on = false;
      PLn.n = swingN; PLn.at = nowMs;
      if (!PLn.on) {
        PLn.on = true;
        PLn.x = g.position.x + (FT[o] * c + FT[o + 1] * sn) * D.scale;
        PLn.z = g.position.z + (-FT[o] * sn + FT[o + 1] * c) * D.scale;
      } else {
        const dx = PLn.x - g.position.x, dz = PLn.z - g.position.z;
        let px = (dx * c - dz * sn) / D.scale, pz = (dx * sn + dz * c) / D.scale;
        const far = Math.hypot(px, pz), lim = 0.62 * (D.g1 + D.g2);
        if (far > lim) {
          px *= lim / far; pz *= lim / far;
          PLn.x = g.position.x + (px * c + pz * sn) * D.scale;
          PLn.z = g.position.z + (-px * sn + pz * c) * D.scale;
        }
        FT[o] = px; FT[o + 1] = pz;
      }
    } else PLn.on = false;
    /* ...AND NEVER IN ANOTHER MAN. The spots this layer holds (a kick's
       standing foot, where a lunge or a stagger step comes down) are tested
       against the drawn parts of whoever is near (CBZ.bodyParts) and moved
       to the nearest free floor: the kicker stood in the arm of the man he
       was stomping. */
    const BPm = CBZ.bodyParts;
    if (BPm && ch._mFtV && !ch._mFtS && ch.group && BPm.near(ch)) {
      const g = ch.group, yaw = g.rotation.y, c = Math.cos(yaw), sn = Math.sin(yaw);
      for (let o = 0; o < 4; o += 2) {
        const wx = g.position.x + (FT[o] * c + FT[o + 1] * sn) * D.scale, wz = g.position.z + (-FT[o] * sn + FT[o + 1] * c) * D.scale;
        if (!BPm.footSpot(ch, wx, g.position.y, wz, yaw, _bfs)) continue;
        const dx = _bfs.x - g.position.x, dz = _bfs.z - g.position.z;
        FT[o] = (dx * c - dz * sn) / D.scale; FT[o + 1] = (dx * sn + dz * c) / D.scale;
        if (PLn.on && o === (ch.kickLeg === "l" ? 2 : 0)) { PLn.x = _bfs.x; PLn.z = _bfs.z; }
        BPm.count("feet");
      }
    }
    if (ch._mFtV) { FL.x = FT[0]; FL.z = FT[1]; FR.x = FT[2]; FR.z = FT[3]; }
    else { FT[0] = FL.x; FT[1] = FL.z; FT[2] = FR.x; FT[3] = FR.z; }   // nobody had them: this layer's own spots
    /* STEPPING OVER A MAN (ch._mStep, written by systems/verbs_strike.js for
       the climb onto a downed man): one foot is carried from where it
       stands (sx, sz) to a spot on the far side of him (tx, tz), world
       metres, and the whole way it is `h` above the floor (his highest
       part under the path, and a hand's width): up in the first quarter,
       across at that height, down in the last. The knee leads, high; the
       weight goes onto the foot that stays. When it is down the foot
       belongs where it landed (this layer's spot for it). */
    const ms = ch._mStep;
    if (ms && ms.on && ch.group) {
      ms.t += mdt;
      const u = clamp01(ms.t / ms.dur), e = sstep(0.12, 0.88, u);
      const g = ch.group, yaw = g.rotation.y, c = Math.cos(yaw), sn = Math.sin(yaw);
      const wx = lerp(ms.sx, ms.tx, e) - g.position.x, wz = lerp(ms.sz, ms.tz, e) - g.position.z;
      const F = ms.leg ? FR : FL, Q = ms.leg ? QR : QL, O = ms.leg ? FL : FR, o = ms.leg ? 2 : 0, oo = ms.leg ? 0 : 2;
      // (the root comes across and turns during this step: the foot that is
      // not stepping is a spot on the floor, not a spot under the body)
      if (!ms.init) {
        ms.init = true;
        ms.ox = g.position.x + (FT[oo] * c + FT[oo + 1] * sn) * D.scale;
        ms.oz = g.position.z + (-FT[oo] * sn + FT[oo + 1] * c) * D.scale;
      }
      {
        const qx = ms.ox - g.position.x, qz = ms.oz - g.position.z;
        O.x = (qx * c - qz * sn) / D.scale; O.z = (qx * sn + qz * c) / D.scale;
        FT[oo] = O.x; FT[oo + 1] = O.z;
      }
      F.x = (wx * c - wz * sn) / D.scale; F.z = (wx * sn + wz * c) / D.scale;
      F.y = D.footY + (ms.h / D.scale) * (sstep(0, 0.25, u) * (1 - sstep(0.75, 1, u)));
      Q.set((ms.leg ? -1 : 1) * 0.3, 0.55, 1);
      S.legK = 1;
      S.mX += clamp(O.x, -0.3, 0.3) * 0.45 * Math.sin(Math.PI * u);
      mStepOn = true;
      if (u >= 1) { ms.on = false; FT[o] = F.x; FT[o + 1] = F.z; }
    }
    if (mounted) mountPose(ch, D, ch._mountK);
    const tie = ch.tie, tieK = tie && tie.k > 0 ? tie.k : 0;
    if (tieK > 0) tiePose(ch, D, tie, tieK);
    const hl = ch.haul && ch.haul.k > 0 ? ch.haul : null, pn = ch.pin && ch.pin.k > 0 ? ch.pin : null;
    if (hl) haulPose(hl);
    if (pn) pinPose(ch, pn);
    if (kn) knifePose(kn, lx);
    if (wd) wardPose(wd);

    // ================= PUNCH ===============================================
    if (punching) {
      const key = kindKey(ch.punchKind), k = KIND[key];
      const dur = ch.punchDur || k.dur;
      const p = clamp01(1 - Math.max(0, ch.punchT) / dur);
      let d = driveOf(p);
      // a blow that landed stops ON the man, it does not go through him
      if (ch.punchLandP >= 0 && p > ch.punchLandP) d = Math.min(d, ch._mLandD != null ? ch._mLandD : d);
      // db: the chest's share, dh: the hips' (and the heel under them), each ahead of what it carries
      const db = bodyOf(p), dh = hipOf(p), V = varOf(ch);
      const w = sstep(0, 0.12, p) * (1 - sstep(0.12, 0.32, p)) * (1 + 0.5 * gas);
      const lvl = sstep(0, 0.30, p) * (1 - sstep(0.66, 1, p));
      const both = k.hand === "both";
      const side = ch.punchArm === "l" ? "L" : "R";
      const sx = side === "L" ? 1 : -1, byDir = -sx, hv = 1 + 0.12 * V[1];
      // ---- from the ground up ----
      const bh = k.path === "slash" && !((ch._mSwingN || 0) & 1) ? -0.55 : 1;      // (a cut from across him unwinds the other way)
      S.by += byDir * (k.hip * hv * db - k.wind * w) * bh;
      S.hy += byDir * (k.hip * hv * 0.86 * dh - 0.55 * k.wind * w) * bh;
      if (both) { const q = Math.max(w, db); S.by = lerp(S.by, 0, q); S.hy = lerp(S.hy, 0, q); }     // two hands square the shoulders
      S.mZ += k.fwd * dh;                                         // the weight rolls onto the lead leg
      if (k.side) {                                               // and the head leaves the line it was on
        S.bz -= lx * k.side * (1 + 0.5 * V[2]) * db;
        S.mX += lx * 0.5 * k.side * dh;
      } else S.bz += 0.04 * V[2] * db;
      S.nx += 0.06 * db;                                          // chin down behind the shoulder that goes
      if (k.level === "ground") {
        // from the mount the hips drive forward and down into him: a punch
        // posts the weight over his face, the elbow DIVES the whole torso on him
        const dive = k.path === "groundElbow";
        S.mZ += (dive ? 0.40 : 0.12) * db;
        // (the hips stay ON him: they used to drop 3 cm into his chest with each punch)
      }
      if (k.path === "upper") {
        const dip = sstep(0, 0.20, p) * (1 - sstep(0.20, 0.46, p));
        S.dl += (k.dip || 0) * dip - 0.05 * db;                   // sink, then drive up through the legs
        S.bx += 0.14 * dip - 0.06 * db;
        S.bz += -sx * 0.10 * dip;                                 // the punching shoulder drops to load
      } else if (k.dip) {
        S.dl += k.dip * lvl;                                      // level change: the fist goes to rib height
        S.bx += k.lean * lvl;
        S.bz += -sx * 0.16 * lvl * (k.path === "hook" ? 1 : 0.4);
      } else {
        S.bx += k.lean * db;
      }
      if (k.path === "clinch") {                                  // headbutt: cock back, then through him
        S.bx += -0.36 * sstep(0, 0.25, p) * (1 - d) + 0.50 * d;
        S.nx += -0.45 * sstep(0, 0.25, p) * (1 - d) + 0.70 * d;
      }
      if (k.path === "shove") S.bx += -0.14 * w;                  // rock back before the push
      // rear heel turns / lead foot pivots: heel up, knee turns in. A planted
      // foot does it on its own ball (entities/gait.js reads _gHeel/_gTurn:
      // 0 = the leg on -X, 1 = the leg on +X); the pole and the lift are for
      // a frame this layer solves the legs itself.
      if (k.heel) {
        rearF.y += 0.05 * dh;
        (rear === "L" ? QL : QR).x = lerp((rear === "L" ? QL : QR).x, (rear === "L" ? -0.7 : 0.7), dh);
        if (rear === "L") { ch._gHeel1 += 0.50 * dh; ch._gTurn1 -= 0.75 * dh; }
        else { ch._gHeel0 += 0.50 * dh; ch._gTurn0 += 0.75 * dh; }
      }
      if (k.pivot) {
        leadF.y += 0.03 * dh;
        (lead === "L" ? QL : QR).x = lerp((lead === "L" ? QL : QR).x, (lead === "L" ? -0.8 : 0.8), dh);
        if (lead === "L") { ch._gHeel1 += 0.36 * dh; ch._gTurn1 -= 0.75 * dh; }
        else { ch._gHeel0 += 0.36 * dh; ch._gTurn0 += 0.75 * dh; }
      }
      // ---- the wrist path ----
      const O = side === "L" ? WR : WL;                           // the other (guard) hand
      // the aim is resolved AFTER the body is posed (see below); stash the
      // parameters for the arm pass
      S._p = p; S._d = d; S._w = w; S._k = k; S._side = side; S._sx = sx; S._both = both;
      if (HW && side === "R" && (k.path === "swing" || k.path === "slash" || k.path === "stab")) { S.wk = 1; if (k.path === "stab") S.wl = HW.tip / D.scale; }
      if (!both) {
        // the guard hand comes in to the jaw as the other goes (a tired man's comes down instead)
        O.z -= (0.03 + 0.05 * (k.hip > 0.5 ? 1 : 0)) * db;
        O.y += (0.02 - 0.14 * gas) * db + 0.02 * V[3] * db;
      }
      // the shoulder drives through behind the fist and comes up under the chin; the other gives way to it
      const sh = Math.max(d, 0.6 * db);
      if (side === "L") { S.pzL = 0.06 + k.pro * sh; S.pzR = 0.06 - 0.06 * db; S.upL += 0.05 * sh; S.rollL = sx * (k.roll || 0) * d; }
      else { S.pzR = 0.06 + k.pro * sh; S.pzL = 0.06 - 0.06 * db; S.upR += 0.05 * sh; S.rollR = sx * (k.roll || 0) * d; }
      if (both) { S.pzL = S.pzR = 0.04 + k.pro * d; }
    } else {
      S._k = null;
    }

    // ================= A BLOW THAT MET NOTHING ===============================
    /* Everything that went into it is still going: the shoulders swing on past
       where he was, the trunk falls after the arm, the guard is wide open, and
       he catches himself on the step verbs_strike.js takes for him. */
    const ob = ch.offBal;
    if (ob && ob.on) {
      ob.t += mdt;
      if (ob.t >= ob.dur) ob.on = false;
      else {
        const u = ob.t / ob.dur, e = sstep(0, 0.28, u) * (1 - sstep(0.45, 1, u)) * ob.k, sx = ob.side;
        S.by -= sx * 0.42 * e; S.hy -= sx * 0.22 * e;
        S.bx += 0.36 * e; S.bz += sx * 0.18 * e; S.mZ += 0.12 * e; S.dl += 0.10 * e; S.nx -= 0.16 * e;
        const W = sx > 0 ? WL : WR, O = sx > 0 ? WR : WL;
        W.y -= 0.22 * e; W.x -= sx * 0.22 * e; O.y -= 0.24 * e; O.x -= sx * 0.14 * e; O.z += 0.06 * e;
      }
    }

    // ================= KICK ================================================
    let kickK = null, kp = 0, ke = 0, kch = 0, kSide = "R";
    if (kicking) {
      const key = kickKey(ch.kickKind);
      kickK = key;
      const dur = ch.kickDur || KICK[key].dur;
      kp = clamp01(1 - Math.max(0, ch.kickT) / dur);
      ke = kickDriveOf(kp);
      if (ch.kickLandP >= 0 && kp > ch.kickLandP) ke = Math.min(ke, ch._mKLandE != null ? ch._mKLandE : ke);
      kch = sstep(0, 0.26, kp) * (1 - sstep(0.74, 1, kp));
      kSide = ch.kickLeg === "l" ? "L" : "R";
      S.kickSide = kSide;
      S.legK = 1;                                                 // a kick owns the legs even mid-step
      const sx = kSide === "L" ? 1 : -1;
      /* THE WEIGHT GOES ONTO THE STANDING LEG, THE STANDING FOOT STAYS PUT.
         The plant foot used to be dragged back under the hips while it bore
         the whole body (18 cm along the floor on the chamber, and out again
         on the way down). The hips travel over the foot instead: `over` is
         how far the plant foot is in front of them. */
      const plantF = kSide === "L" ? FR : FL;
      const plantZ = plantF.z;
      const over = plantZ * kch;
      /* ...AND SIDEWAYS OVER IT TOO. The hips stayed on the centre line, a
         hand's width inside the one foot that was on the floor: a man on one
         leg with his weight where there was no leg. They go across until
         the standing hip is over its foot (a round kick, whose trunk leans
         away over that foot as well, goes a little less far). */
      S.mX += plantF.x * (key === "round" || key === "low" ? 0.55 : 0.75) * kch;
      /* HE STANDS UP ON THE LEG HE STANDS ON. The stance's own crouch (7% of
         the hip height) plus a "soft knee" stayed on through the kick; with
         the hips brought over the foot there is nothing left for that drop
         to be but knee, and the standing knee was bent 50 degrees: a kick
         thrown from a half squat. A standing leg is all but straight (about
         15 to 20 degrees); a low kick sits into it a little more. */
      const standDl = key === "low" || key === "soccer" ? 0.05 : 0.025;
      S.dl = lerp(S.dl, standDl, kch);
      // the kicking-side hand and the other one (body frame)
      const kW = kSide === "L" ? WL : WR, oW = kSide === "L" ? WR : WL;
      const kP = kSide === "L" ? PL : PR;
      if (key === "front") {
        S.bx += -0.26 * ke + 0.06 * kch;                          // lean back as the foot drives out
        // over the plant foot, then the hips thrust through the teep (from a
        // square stand there is no foot in front to come over: the thrust is all of it)
        S.mZ += 0.75 * over + (0.08 + 0.5 * Math.max(0, 0.22 - 0.75 * plantZ)) * ke;
        // the hands stay home; the kicking side's drops a little to balance the leg
        kW.y -= 0.14 * ke; kW.x += sx * 0.08 * ke; kW.z -= 0.04 * ke;
      } else if (key === "round" || key === "low") {
        const high = key === "round";
        const turn = sstep(0.06, 0.42, kp) * (1 - sstep(0.72, 1, kp));
        const yaw = -sx * (high ? 1.05 : 0.70) * turn;            // the plant foot pivots, the hip turns over
        S.mYaw = yaw;
        // the shoulders stay behind the hips and the eyes stay on him: the
        // whole body used to turn as one block, face and all, 60 degrees off the man
        S.by += -0.40 * yaw; S.hy += 0.15 * yaw; S.ny += -0.70 * yaw;
        S.bz += sx * (high ? 0.30 : 0.18) * ke;                   // counter-lean off the kicking side
        S.bx += (high ? -0.10 : -0.18) * ke;
        S.mZ += 0.75 * over + (0.06 + 0.5 * Math.max(0, 0.22 - 0.75 * plantZ)) * ke;
        // the arm on the kicking side swings down and back against the leg;
        // the other glove stays on the jaw
        _t.set(sx * 0.46, D.shY - 0.46, -0.16);
        kW.lerp(_t, (high ? 0.85 : 0.55) * ke); if (kSide === "L") S.hL *= 1 - ke; else S.hR *= 1 - ke;
        kP.lerp(_t2.set(sx * 0.5, -0.3, -1), ke);
        oW.x += sx * 0.05 * ke; oW.y += 0.03 * ke;
      } else if (key === "stomp") {
        /* THE STOMP: the knee comes up over him, he looks down at where it
           is going, and the heel is driven straight down with the body's
           weight dropping behind it (the standing knee gives as it lands).
           The arms come out and down: a man on one leg over a body. */
        S.bx += 0.14 * kch + 0.10 * ke;
        S.nx += 0.32 * kch;
        S.mZ += 0.75 * over + 0.04 * kch;
        S.dl += 0.05 * ke;
        kW.y -= 0.18 * kch; kW.x += sx * 0.16 * kch; kW.z += 0.04 * kch;
        oW.y -= 0.12 * kch; oW.x -= sx * 0.14 * kch;
      } else if (key === "soccer") {
        /* THE SOCCER KICK: the leg goes back from the hip with the knee
           folding (the trunk a little over him, the kicking side's
           shoulder forward), then swings through low and straightens into
           his side; the trunk rocks back off it and the shoulders turn
           against the leg, the opposite arm coming across. */
        const bsw = kch * (1 - ke);
        S.bx += 0.12 * bsw - 0.14 * ke;
        S.nx += 0.26 * kch;
        S.by += sx * (0.26 * ke - 0.16 * bsw);
        S.bz += sx * 0.08 * ke;
        S.mZ += 0.75 * over + 0.06 * ke;
        _t.set(sx * 0.44, D.shY - 0.44, -0.18);
        kW.lerp(_t, 0.7 * ke); if (kSide === "L") S.hL *= 1 - ke; else S.hR *= 1 - ke;
        kP.lerp(_t2.set(sx * 0.5, -0.3, -1), ke);
        oW.x += sx * 0.10 * ke; oW.z += 0.10 * ke; oW.y -= 0.06 * ke;
      } else {                                                    // knee: curl over it, rise onto the plant toe
        S.bx += 0.24 * ke;
        S.dl += -0.02 * ke;                                       // (the standing leg is nearly straight already: see standDl)
        S.mZ += 0.5 * over + 0.10 * ke;
      }
    }

    // ================= GUARD (high block) ==================================
    const bk = ch.blockK || 0;
    ch._cvK = damp(ch._cvK || 0, bk > 0 && ch.coverT > 0 ? 1 : 0, 9, mdt);
    if (ch.coverT > 0) ch.coverT -= mdt;
    if (bk > 0) {
      let jit = 0;
      if (ch.blockHitT > 0) jit = Math.sin(ch.blockHitT * 55) * Math.max(0, ch.blockHitT) * 0.9;
      /* A GUARD, and further than a guard: COVERED UP (cv: he has taken too many,
         or there are too many of them). A guard is the forearms upright in front
         of the face; a man covering has his forearms along the sides of his skull, the
         hands on the crown, the elbows together in front of his jaw, and is
         bent double behind them. */
      const cv = ch._cvK || 0;
      _t.set(lerp(0.12, 0.13, cv), lerp(D.headY + 0.03, D.headY + 0.17, cv), D.faceZ + lerp(0.13 - 0.10 * Math.abs(jit), -0.02, cv));
      WL.lerp(_t, bk); G0L.lerp(_t, bk); _t.x = -_t.x; WR.lerp(_t, bk); G0R.lerp(_t, bk);
      PL.lerp(_t2.set(lerp(0.12, 0.05, cv), -1, lerp(0.45, 1.1, cv)), bk); PR.lerp(_t2.set(lerp(-0.12, -0.05, cv), -1, lerp(0.45, 1.1, cv)), bk);
      S.upL += 0.05 * bk; S.upR += 0.05 * bk; S.pzL += 0.05 * bk; S.pzR += 0.05 * bk;
      S.bx += (lerp(0.12, 0.62, cv) - 0.08 * jit) * bk;
      S.dl += lerp(0.04, 0.17, cv) * bk;
      S.by = lerp(S.by, S.by * 0.4, bk * cv); S.hy = lerp(S.hy, S.hy * 0.4, bk * cv);
      S.mZ -= 0.06 * cv * bk;
      S.nx += lerp(0.14, 0.42, cv) * bk;                          // chin down behind the forearms
    }

    // ================= SLIP / DUCK / PULL ==================================
    if (dodging) {
      const dd = ch.dodgeDur || 0.35;
      const env = Math.sin(clamp01(1 - Math.max(0, ch.dodgeT) / dd) * Math.PI);
      const dir = ch.dodgeDir || 1;                               // +1 = to his right
      const kind = ch.dodgeKind || "slip";
      if (kind === "duck") {
        S.dl += 0.34 * env; S.bx += 0.44 * env; S.nx -= 0.24 * env; S.bz += dir * 0.10 * env;
      } else if (kind === "pull") {
        S.bx -= 0.50 * env; S.mZ -= 0.14 * env; S.nx += 0.10 * env; S.dl += 0.04 * env;
      } else {
        // head off the centre line: bend at the knees and waist to the side,
        // the shoulders roll with it, weight onto that foot
        S.bz += dir * 0.46 * env; S.by += dir * 0.22 * env; S.hy += dir * 0.10 * env;
        S.bx += 0.12 * env; S.dl += 0.11 * env; S.mX += -dir * 0.09 * env;
      }
    }

    // ================= HIT REACTIONS (the body half) =======================
    if (hr && hr.on) reactBody(ch, hr, D, lead, passive);
    else if (ch.staggerT > 0) legacyStagger(ch, D);
    if (ch._clK > 0) {
      clutch(ch, D, ch._clK, passive, mv, mdt);
      // (hunched, wary and hurt all at once is still a man on his feet: it does not add up to a squat)
      if (S.dl > 0.17 && !dodging && !(hr && hr.on && hr.kind === "buckle")) S.dl = lerp(S.dl, 0.17 + 0.3 * (S.dl - 0.17), ch._clK);
    }

    // ================= FOOTWORK (a real step) ==============================
    if (fs && fs.on && S.legK > 0) {
      const p = clamp01(fs.t / fs.dur);
      const sr = stepRootOf(p);
      const s1 = sstep(0, 0.55, p), s2 = sstep(0.40, 1, p);
      const first = fs.lead === "L" ? FL : FR, second = fs.lead === "L" ? FR : FL;
      // (a step given as a line on the floor, fs.world, is read in the body's
      // frame as it is THIS frame: the root may be turning while it steps)
      let stx = fs.x, stz = fs.z;
      if (fs.world && ch.group) {
        const gy = ch.group.rotation.y, c = Math.cos(gy), sn = Math.sin(gy);
        stx = fs.wx * c - fs.wz * sn; stz = fs.wx * sn + fs.wz * c;
      }
      first.x += stx * (s1 - sr); first.z += stz * (s1 - sr); first.y += 0.08 * Math.sin(Math.PI * s1);
      second.x += stx * (s2 - sr); second.z += stz * (s2 - sr); second.y += 0.06 * Math.sin(Math.PI * s2);
    }
    if (kicking) {
      // the standing leg of a kick is nearly straight (standDl), but never so
      // straight that it cannot reach its foot (the hips still arriving off
      // the step in, a root that has drifted): the hips stay as low as the
      // leg needs, and the sole stays on the floor
      const pf = kSide === "L" ? FR : FL;
      const phx = (kSide === "L" ? -1 : 1) * D.hipX + S.mX - pf.x, phz = S.mZ - pf.z;
      const pr = (D.g1 + D.g2) * 0.985;
      S.dl = Math.max(S.dl, D.hipY - pf.y - Math.sqrt(Math.max(0.01, pr * pr - phx * phx - phz * phz)));
    }

    // ================= APPLY ==============================================
    const legK = K * S.legK;
    // model: hips drop / shift / pivot — only while the legs are ours
    const chain = punching && ch._mChain?.n === ch._mSwingN && ch._mChain;
    const carry = !chain ? 0 : chain.idle
      ? 1 - lerp(clamp01(S._p / 0.33), sstep(0, 0.33, S._p), 0.45)
      : 1 - sstep(0, 0.24, S._p);
    if (carry > 0) {
      setModel(ch, lerp(S.dl * legK, -chain.y / D.scale, carry), lerp(S.mZ * legK, chain.z / D.scale, carry),
        lerp(S.mX * legK, chain.x / D.scale, carry), lerp(S.mYaw * legK, chain.yaw, carry));
    } else setModel(ch, S.dl * legK, S.mZ * legK, S.mX * legK, S.mYaw * legK);
    const b = ch.body;
    b.rotation.x = lerp(b.rotation.x, ch.lean * mv + S.bx, K);
    b.rotation.y = lerp(b.rotation.y, S.by, K);
    b.rotation.z = lerp(b.rotation.z, ch.sway * mv + S.bz, K);
    if (carry > 0) b.quaternion.slerp(chain.joints[0].q, carry);
    if (CBZ.spine) {
      CBZ.spine.ask(ch, K); ch.hipYaw = lerp(0.55 * b.rotation.y, S.hy, K);
      if (carry > 0) ch.hipYaw = lerp(ch.hipYaw, chain.hip, carry);
    }
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    // eyes stay on the man: the neck counter-turns the torso
    /* THE HEAD THAT TURNED BACKWARD. A passive body's base is the neck as
       it found it (S.ny = n0.y + 0.8 * b0.y), and the counter-turn below
       takes 0.8 of the torso's FINAL yaw off it. Whenever a reaction turned
       the torso (an arm shot: "the hurt shoulder turns away"; a hook; the
       legacy wobble) the target was n0.y - 0.8 * delta, and next frame n0.y
       was that target: the neck integrated the delta every frame with
       nothing to stop it. A man shot through the arm screwed his head round
       143 degrees in 1.1 s (tools/neck-limit-check.mjs). Passive writes are
       now an offset on the clean neck, stored and backed out at the top of
       MP.strike like the head snap, so the counter-turn is a turn, not a
       winding. */
    if (ch.neck) {
      const n = ch.neck.rotation, nx0 = n.x, ny0 = n.y;
      n.x = lerp(n.x, S.nx - S.bx * 0.5, K);
      n.y = lerp(n.y, -S.by * 0.8 + S.ny, K);
      if (passive) { ch._mPnx = n.x - nx0; ch._mPny = n.y - ny0; }
    }
    ch._mNeckK = K;

    // arms: needs this frame's body matrix (the aim is a world point)
    b.updateWorldMatrix(true, false);
    homeHands(ch, D);
    if (tieK > 0) tieArms(ch, D, tie, tieK);
    if (hl) haulArms(ch, D, hl);
    if (pn) pinArms(ch, D, pn);
    if (S._k) punchArms(ch, D);
    if (kn) knifeArms(ch, D, kn);
    if (wd) wardArms(ch, D, wd);
    if (kickK === "knee" && !(tieK > 0.3)) {                                       // the collar tie: both hands on his neck, hauling down
      aimLocal(ch, "head", "L", ch.kickAim || null, _A);
      WL.set(0.22, _A.y - 0.22 - 0.22 * ke, Math.max(D.faceZ + 0.30, _A.z - 0.30) - 0.08 * ke);
      WR.set(-0.22, WL.y, WL.z);
      PL.set(0.5, -1, 0); PR.set(-0.5, -1, 0);
    }
    /* A REELING MAN'S HANDS GO OUT, NOT INTO THE MAN WHO HIT HIM. A
       stagger throws the arms out for balance and a fold brings them in to
       cover, to spots in his own frame; with the other man a forearm away
       those spots are inside him, every frame of the reaction, and the
       part pass pushed them out again every frame (85-157 re-solves a
       blow, 2-5 cm left on the worst frame). The spot is taken to the
       surface of whoever is there before the arm is solved. Not the arm
       that is punching: its hand is aimed, and stops, by the strike. */
    const BPc = CBZ.bodyParts;
    if (BPc && BPc.clearPoint && !kn && BPc.near(ch) && !ch.cuffed && ((hr && hr.on) || ch.staggerT > 0)) {
      // (12 cm, not 7: the hand cleared him and the forearm behind it still lay across the arm that hit him)
      const rH = 0.12 * D.scale / 0.7;
      if (!(S._k && S._side === "L")) { _t.copy(WL); b.localToWorld(_t); if (BPc.clearPoint(ch, _t, rH)) { b.worldToLocal(_t); WL.copy(_t); } }
      if (!(S._k && S._side === "R")) { _t.copy(WR); b.localToWorld(_t); if (BPc.clearPoint(ch, _t, rH)) { b.worldToLocal(_t); WR.copy(_t); } }
    }
    const armK = ch.cuffed ? 0 : (carry && chain.idle ? 1 : K) * S.armK;     // wrists locked behind him: the strike never moves them
    if (armK > 0.002) {
      const ext = S._k && S._k.ext != null && !S._both ? S._k.ext : null;
      // (one arm holding the other: the one that is held goes first; and the one with the club, that the other fist is to join)
      const lays = !!HW && S.wk > 0.01, l1st = S._ah >= 0 && !lays;
      if (l1st) solveArm(ch, "L", WL, PL, S.rollL, S.pzL, armK * S.aL, S._side === "L" ? ext : null, S.upL);
      else solveArm(ch, "R", WR, PR, S.rollR, S.pzR, armK * S.aR, S._side === "R" ? ext : null, S.upR);
      if (lays) layHeld(ch, D, HW, armK);
      if (S._ah) holdOn(ch, D, b);
      if (l1st) solveArm(ch, "R", WR, PR, S.rollR, S.pzR, armK * S.aR, S._side === "R" ? ext : null, S.upR);
      else if (!(lays && S.w2 > 0.01)) solveArm(ch, "L", WL, PL, S.rollL, S.pzL, armK * S.aL, S._side === "L" ? ext : null, S.upL);
      if (S._ah || S.prL > 0 || S.prR > 0 || ch._press) pressHands(ch, b, K);
      if (carry > 0) {
        for (let i = 1; i < chain.joints.length; i++) {
          const j = chain.joints[i];
          j.part.quaternion.slerp(j.q, carry);
        }
        const l = ch.parts.la, r = ch.parts.ra;
        l.position.z = lerp(l.position.z, chain.lz, carry);
        r.position.z = lerp(r.position.z, chain.rz, carry);
        shrug(ch, l, "L", lerp(ch._mShL || 0, chain.liftL, carry));
        shrug(ch, r, "R", lerp(ch._mShR || 0, chain.liftR, carry));
      }
    }

    // legs: feet planted by IK (group frame → model frame). Not while the
    // gait has them outright: it plants the same spots in the world.
    const gaitLegs = !kickK && !(fs && fs.on) && !mounted && !mStepOn && !!CBZ.gait && !!ch._gOn && !!GV && GV.w >= 0.999;
    if (legK > 0.002 && !gaitLegs) {
      ch._mOwn = true;
      if (kickK) kickLegs(ch, D, kickK, kSide, kp, ke, kch);
      toModel(ch, FL); toModel(ch, FR);
      _poleYaw = ch._mMr || 0;                                    // knees turn with the pivoting hips
      rotPole(QL); rotPole(QR);
      solveLeg(ch, "L", FL, QL, S.kickSide === "L" ? K : legK);
      solveLeg(ch, "R", FR, QR, S.kickSide === "R" ? K : legK);
    }
  };

  // group-frame (rig units, root at the feet) → model frame, given this
  // frame's model drop/shift/yaw (read back from what setModel applied)
  function toModel(ch, v) {
    const s = dims(ch).scale;
    v.x -= (ch._mMx || 0) / s; v.y -= (ch._mMy || 0) / s; v.z -= (ch._mMz || 0) / s;
    const r = -(ch._mMr || 0);
    if (r) { const c = Math.cos(r), sn = Math.sin(r), x = v.x, z = v.z; v.x = x * c + z * sn; v.z = -x * sn + z * c; }
    return v;
  }
  const _bfs = { x: 0, z: 0 };
  let _poleYaw = 0;
  function rotPole(v) {
    const r = -_poleYaw;
    if (r) { const c = Math.cos(r), sn = Math.sin(r), x = v.x, z = v.z; v.x = x * c + z * sn; v.z = -x * sn + z * c; }
  }

  /* WHAT IS SWUNG GOES ROUND FIVE PLACES: cocked, coming round with the far end trailing, on him, past
     him, and spent. Each: where the fist is (y over the shoulders), the way the thing points, the way the
     elbow points; the chest's frame, in the right hand. The one on him is worked out from where he is:
     its first three say from where on the chest it is aimed, the next two how the far end lies off that line. */
  const ROUNDS = {
    two: [[-0.40, 0.08, 0.24, -0.16, 0.84, -0.52, -0.85, -0.45, -0.30], [-0.25, -0.12, 0.46, -0.96, 0.20, -0.10, -0.50, -1, -0.10], [-0.16, -0.18, 0.06, -0.10, 0.04, 0, -0.40, -1, 0.10],
      [0.16, -0.08, 0.50, 0.88, 0.14, 0.42, -0.45, -0.60, 0.50], [0.26, 0.06, 0.34, 0.55, 0.55, -0.62, -0.45, -0.20, 0.80]],
    one: [[-0.48, 0.24, 0.14, 0.20, 0.70, -0.68, -0.80, -0.55, -0.45], [-0.38, 0.27, 0.40, -0.08, 0.90, -0.36, -0.75, -0.55, 0], [-0.24, 0.02, 0.06, -0.10, 0.30, 0, -0.60, -0.80, 0.05],
      [0.04, -0.24, 0.54, 0.42, -0.42, 0.80, -0.60, -0.55, 0.30], [0.20, -0.46, 0.40, 0.80, -0.55, 0.22, -0.65, -0.30, 0.40]],
    cut: [[-0.52, 0.15, 0.18, -0.34, 0.74, -0.58, -0.80, -0.50, -0.50], [-0.43, 0.06, 0.44, -0.82, 0.55, 0.08, -0.85, -0.50, -0.20], [-0.24, -0.10, 0.06, -0.26, 0.20, 0, -0.75, -0.75, -0.10],
      [0.04, -0.22, 0.56, 0.62, -0.10, 0.78, -0.65, -0.65, 0.20], [0.20, -0.42, 0.42, 0.92, -0.32, 0.22, -0.65, -0.45, 0.40]],
    back: [[0.12, 0.05, 0.38, 0.55, 0.78, -0.30, -0.65, -0.30, 0.70], [0.00, 0.03, 0.50, 0.86, 0.44, 0.25, -0.70, -0.30, 0.60], [-0.24, -0.10, 0.06, 0.24, 0.16, 0, -0.80, -0.50, 0.20],
      [-0.32, -0.16, 0.58, -0.60, 0.00, 0.80, -0.75, -0.65, -0.10], [-0.52, -0.32, 0.42, -0.92, -0.14, 0.36, -0.80, -0.55, -0.40]],
  };
  const _rk = new Float32Array(9);
  // s of the way round (0 cocked .. 2 on him .. 4 spent), R.ld of the way out of his guard: into WR, WD and PR
  function roundTo(R, D, s) {
    const i = s >= 3.999 ? 3 : s | 0, t = clamp01(s - i), t2 = t * t, t3 = t2 * t, K = R.K, at = (n) => (n === 2 ? R.m : K[n < 0 ? 0 : n > 4 ? 4 : n]);
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    for (let j = 0; j < 9; j++) _rk[j] = lerp(R.g[j], 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3), R.ld);
    WR.set(_rk[0], D.shY + _rk[1], _rk[2]); WD.set(_rk[3], _rk[4], _rk[5]).normalize(); PR.set(_rk[6], _rk[7], _rk[8]);
  }
  /* The blow has met him part of the way through this frame, at drive d of it (systems/verbs_strike.js swept
     it there): what he swings is drawn where it met him, and stays there. */
  MP.meet = function (ch, d) {
    const HW = heldOf(ch), R = ch._sw; if (!HW || !R || !R.K || R.K === ROUNDS.cut || R.K === ROUNDS.back || !(ch._mK > 0.5)) return;
    const D = dims(ch); roundTo(R, D, 2 * Math.pow(d, 0.72));
    S._k = null; S._side = "R"; S.wk = 1; S.wf = 0; S.w2 = ch._2h || 0; S.wl = ch._wLen / D.scale; S.aR = S.aL = 1; S.upR = S.upL = R.up; S.pzR = S.pzL = R.pz;
    if (S.w2 < 0.01) { solveArm(ch, "R", WR, PR, 0, R.pz, 1, null, R.up); layHeld(ch, D, HW, 1); return; }
    WL.copy(WR); PL.set(0.5, -1, 0);
    solveArm(ch, "R", WR, PR, 0, R.pz, 1, null, R.up); layHeld(ch, D, HW, 1);
  };

  // ---- the punching arm(s), once the body is posed ----
  function punchArms(ch, D) {
    const k = S._k, p = S._p, d = S._d, w = S._w, side = S._side, sx = S._sx;
    const aim = aimLocal(ch, k.level, side, ch.punchAim || null, _A);
    const W = side === "L" ? WL : WR, P = side === "L" ? PL : PR;
    const chamber = sstep(0, 0.2, p), V = varOf(ch), wide = (1 + 0.28 * V[0]) * (1 + 0.55 * clamp01(ch.winded || 0));      // a tired man's arms swing
    switch (k.path) {
      case "straight": {
        // chamber a touch back and down, then out along one line and back on it
        _C.copy(W); _C.z -= k.wind * 0.45 * w; _C.y -= (0.02 + 0.03 * V[4]) * w;
        W.copy(_C).lerp(aim, d);
        const bow = Math.sin(Math.PI * d) * (wide - 0.9);         // straight, near enough
        W.x += sx * 0.09 * bow; W.y += 0.03 * V[0] * Math.sin(Math.PI * d);
        P.set(sx * (0.35 + 0.35 * d), -1, -0.35);                 // elbow behind the fist, turning out as the fist turns over
        break;
      }
      case "hook": {
        // raise the elbow to the fist's height, then the body slings the bent
        // arm round on a FLAT arc: the height is lerped straight, the bulge is
        // purely sideways
        _C.copy(W); _C.x += sx * 0.16 * chamber; _C.z -= 0.06 * chamber;
        W.copy(_C).lerp(aim, d);
        const bulge = Math.sin(Math.PI * d);
        W.x += sx * 0.30 * wide * bulge; W.z -= 0.10 * bulge; W.y += 0.05 * V[4] * bulge;
        // Keep the pole behind the fist through the torso turn. A nearly
        // parallel pole can flip the elbow 180 degrees on the way back.
        P.lerp(_t.set(sx, 0.30 * chamber + (0.10 + 0.16 * V[4]) * d, -1.15), chamber * (1 - sstep(0.65, 0.94, p)));      // elbow out behind the fist, level with it, at ~90 degrees
        break;
      }
      case "upper": {
        // the fist drops to the chest on the dip and rises up the centre line:
        // vertical leads, horizontal follows — a short, rising path
        _C.copy(W); _C.y -= 0.30 * chamber; _C.x -= sx * 0.06 * chamber; _C.z -= 0.04 * chamber;
        const dv = Math.pow(d, 0.65), dh = Math.pow(d, 1.5);
        W.set(lerp(_C.x, aim.x, dh), lerp(_C.y, aim.y, dv), lerp(_C.z, aim.z, dh));
        P.set(sx * 0.25, -1, 0.05);                               // elbow under the fist
        break;
      }
      case "over": {
        _C.copy(W); _C.y += 0.04 * chamber; _C.z -= 0.08 * chamber;
        W.copy(_C).lerp(aim, d);
        const arc = Math.sin(Math.PI * d);
        W.y += 0.24 * wide * arc; W.x += sx * 0.10 * wide * arc; // loops over the top of his guard
        P.set(sx * 0.8, 0.7, -0.3);
        break;
      }
      case "swing": case "slash": {
        // a cut goes the one way and the next one back; a club always comes round off his own shoulder
        const cut = k.path === "slash", met = ch.punchLandP >= 0 && !cut, two = ch.armedR > 1;
        const R = ch._sw || (ch._sw = { g: new Float32Array(9), m: new Float32Array(9), K: null, ld: 0, up: 0, pz: 0 });
        const ks = R.K = cut && ((ch._mSwingN || 0) & 1) === 0 ? ROUNDS.back : two ? ROUNDS.two : cut ? ROUNDS.cut : ROUNDS.one;
        R.g[0] = W.x; R.g[1] = W.y - D.shY; R.g[2] = W.z; R.g[3] = WD.x; R.g[4] = WD.y; R.g[5] = WD.z; R.g[6] = PR.x; R.g[7] = PR.y; R.g[8] = PR.z;
        // the third place: the line from his chest to the mark, the far end a little behind it still, the hands short of it by the length of the thing
        const c = ks[2];
        _h0.set(c[0], D.shY + c[1], c[2]); _w2.copy(aim).sub(_h0).normalize(); _w2.x += c[3]; _w2.y += c[4] + 0.10 * V[4]; _w2.normalize();
        _h1.copy(aim).addScaledVector(_w2, -S.wl); if (_h1.z < 0.38) _h1.z = 0.38;
        R.m[0] = _h1.x; R.m[1] = _h1.y - D.shY; R.m[2] = _h1.z; R.m[3] = _w2.x; R.m[4] = _w2.y; R.m[5] = _w2.z; R.m[6] = c[6]; R.m[7] = c[7]; R.m[8] = c[8];
        const x = clamp01((p - BEAT.impact) / 0.24), home = sstep(0.68, 1, p);
        R.ld = sstep(0, 0.18, p) * (1 - home); R.up = S.upR; R.pz = S.pzR;
        // (one that landed stays where it met him a moment, and is thrown back off him)
        const q = met ? ch._mLandD * Math.min(1, driveOf(p) / driveOf(BEAT.bounce)) : driveOf(p), out = met || p < BEAT.impact;
        roundTo(R, D, out ? 2 * Math.pow(q, 0.72) : 2 + 2 * x * (2 - x));
        S.wf = met ? 0 : out ? Math.pow(q, 6) : Math.pow(1 - x, 4); WT.copy(aim);
        // (and it comes home round the front of him, not through his own face)
        if (home > 0) { const o = Math.sin(Math.PI * home); W.z += 0.08 * o; WD.z += 0.95 * o; WD.normalize(); }
        if (!two) { WL.lerp(_t.set(0.20, D.shY - 0.24, 0.42), 0.75 * R.ld); PL.lerp(_t2.set(0.45, -1, -0.10), R.ld); }          // (the empty hand in front of his own chest)
        break;
      }
      case "elbow": {
        // the fist never leaves the shoulder line: it folds against the face and
        // the turning body swings the POINT of the elbow through
        _t.set(-sx * 0.12, D.chinY + 0.04, D.faceZ + 0.20);
        W.lerp(_t, Math.max(d, chamber * 0.6));
        P.set(sx * 1.0, 0.25, 0.55);
        break;
      }
      case "stab": {
        /* from beside the hip with the elbow right back, in along the line of the forearm, and out the way it came. The point is
           what is aimed: it meets his shirt a third of the way short of the end of the arm and goes on in */
        _C.set(sx * 0.32, D.shY - 0.38, 0.23);
        const bk = chamber * (1 - d) * (1 - sstep(0.80, 1, p));
        W.lerp(_C, bk);
        _w0.set(sx * 0.20, D.shY - 0.36, 0.1); _w2.copy(aim).sub(_w0).normalize();
        const dd = S.wk > 0.9 ? driveOf(p) : d;                     // (it does not stop at his skin)
        if (S.wk > 0.9) {
          _t.copy(aim).addScaledVector(_w2, 0.10 / D.scale - S.wl); if (_t.z < 0.30) _t.z = 0.30;
          _w3.copy(WD); WD.copy(_w3).lerp(_w2, Math.max(0.7 * chamber * (1 - sstep(0.80, 1, p)), dd)).normalize();
          S.wf = Math.pow(dd, 4); WT.copy(aim).addScaledVector(_w2, 0.10 / D.scale);
        } else _t.copy(aim);
        W.lerp(_t, Math.pow(dd, 1.15));
        W.y -= 0.05 * Math.sin(Math.PI * dd);
        P.set(sx * lerp(0.20, 0.5, dd), -0.40, -1);
        // the free hand is already out there, hooking him onto it
        const O = side === "L" ? WR : WL, by = 1 - sstep(0.62, 0.82, aim.z);
        _t2.set(-sx * lerp(0.04, 0.16, by), lerp(D.shY - 0.12, Math.max(aim.y + 0.28, D.shY - 0.30), by), lerp(D.torsoD * 0.5 + 0.13, aim.z - 0.12, by));
        O.lerp(_t2, Math.max(d, 0.7 * chamber));
        break;
      }
      case "shove": {
        // both palms chamber at the sternum, then snap out on the same beat
        _t.set(0, D.shY - 0.30, 0.30);
        WL.lerp(_t2.set(0.22, _t.y, _t.z), chamber * (1 - d)); WR.lerp(_t2.set(-0.22, _t.y, _t.z), chamber * (1 - d));
        _t.copy(aim); _t.y = Math.min(_t.y, D.shY - 0.10);
        WL.lerp(_t2.set(_t.x + 0.24, _t.y, _t.z), d); WR.lerp(_t2.set(_t.x - 0.24, _t.y, _t.z), d);
        PL.set(0.6, -1, -0.2); PR.set(-0.6, -1, -0.2);
        break;
      }
      case "ground": {
        // cocked by the ear, elbow up and back, then down the short line
        // through his face: the guard hand stays posted on his chest
        _t.set(sx * 0.24, D.shY + 0.06, 0.12);
        _C.copy(W).lerp(_t, chamber * (1 - d));
        W.copy(_C).lerp(aim, d);
        P.set(sx * 0.75, 0.55 - 0.45 * d, -0.55 - 0.35 * d);
        postHand(ch, D, side, aim, d);
        break;
      }
      case "groundElbow": {
        // the arm folds, the elbow goes up past the ear, then the torso falls
        // on its point: the fist ends by the far collarbone, the elbow in him
        _t.set(sx * 0.16, D.shY + 0.18, 0.06);
        W.lerp(_t, chamber * (1 - d));
        // the wrist stays high over the target, the elbow hangs under it
        // and is what arrives
        _t2.set(aim.x - sx * 0.04, aim.y + 0.30, aim.z - 0.04);
        W.lerp(_t2, d);
        P.set(sx * 0.4 * (1 - d), 1 - 1.5 * d, 0.2 + 1.1 * d);
        postHand(ch, D, side, aim, d);
        break;
      }
      case "hammer": {
        // overhead, then down like a mallet, pinky side first
        _t.set(sx * 0.16, D.headY + 0.22, -0.04);
        _C.copy(W).lerp(_t, chamber * (1 - d));
        W.copy(_C).lerp(aim, d);
        W.y += 0.10 * Math.sin(Math.PI * d);
        P.set(sx * 0.85, 0.35 - 0.5 * d, -0.45);
        postHand(ch, D, side, aim, d);
        break;
      }
      case "clinch": {
        // headbutt: both fists take his collar and PULL while the head drives
        const grab = sstep(0, 0.28, p);
        _t.set(0.20, aim.y - 0.34, aim.z - 0.24);
        WL.lerp(_t, grab); _t.x = -0.20; WR.lerp(_t, grab);
        WL.z -= 0.14 * d; WR.z -= 0.14 * d;
        PL.set(0.8, -1, 0); PR.set(-0.8, -1, 0);
        break;
      }
    }
  }

  const _ks = { kx: 0, kneeY: 0, hipH: 0, clear: false, kz: 0.12 };
  function kneelSolve(ch, D) {
    let kx = D.hipX + 0.26, kneeY = D.footY + 0.07, clear = false;
    const kz = 0.12;
    let thighY = Math.sqrt(Math.max(0.03, D.g1 * D.g1 - (kx - D.hipX) * (kx - D.hipX) - kz * kz));
    let hipH = D.footY + 0.07 + thighY + 0.04;               // knee pad + thigh, posted a touch up
    if (ch._mountTop != null && ch._mountR > 0 && ch.group) {
      const top = (ch._mountTop - ch.group.position.y) / D.scale, rT = ch._mountR / D.scale;
      const cT = Math.max(0, ch._mountHalfW / D.scale - rT), yT = top - rT;           // his trunk's nearer axis, in the rider's frame
      hipH = Math.max(hipH, top + 0.06 + D.torsoD * 0.5 + 0.012);
      // (4 cm, not 1.5: measured 2 cm IN him at 1.5. The hips ride his breathing, the trunk
      // under the seat is not level, the rider's pelvis turns with each punch: the sum is that much)
      const rr = rT + D.legW * 0.5 + 0.057;
      for (let y = D.footY + 0.09; y <= hipH - 0.12; y += 0.02) {
        const out = Math.sqrt(Math.max(0.0004, D.g1 * D.g1 - (hipH - y) * (hipH - y) - kz * kz));
        // the trunk's axis to the thigh's line, hip joint -> knee, in the plane across him
        const ex = out, ey = y - hipH, l2 = ex * ex + ey * ey;
        let t = l2 > 1e-8 ? ((cT - D.hipX) * ex + (yT - hipH) * ey) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = cT - D.hipX - ex * t, qy = yT - hipH - ey * t;
        kx = D.hipX + out; kneeY = y;
        if (qx * qx + qy * qy >= rr * rr) { clear = true; break; }
      }
    }
    _ks.kx = kx; _ks.kneeY = kneeY; _ks.hipH = hipH; _ks.clear = clear; _ks.kz = kz;
    return _ks;
  }
  /* how far out from the middle of the man the kneel's foot is (m): systems/verbs_strike.js
     lands the leg that steps over him there, so the foot comes down once, where it kneels */
  MP.mountFootOut = function (ch) { const D = dims(ch); return (kneelSolve(ch, D).kx + 0.03) * D.scale; };
  /* ---- THE MOUNT: kneeling astride a man on his back ---------------------
     Knees on the floor either side of his ribs, shins lying back along the
     floor, hips posted over his belly, torso over him, chin down on him,
     hands up and in front of the chest. Blended over the stance by `m`, so
     getting on and off him is a body moving, not a cut. The hip height comes
     from the thigh length: a kneeling man's hips sit a thigh above his
     knees, and the knees here are out wide. Root placement (where the actor
     is on him, which way he faces) is verbs_strike.js's job. */
  function mountPose(ch, D, m) {
    /* THE SEAT IS HIS TRUNK, AND THE KNEEL IS SOLVED ROUND IT.
       systems/verbs_strike.js reads the downed man's drawn trunk where the
       rider sits and publishes its top (ch._mountTop, world y), its half
       width on the floor (ch._mountHalfW) and its radius (ch._mountR), m.
         - the hips: the bottom of the rider's pelvis on that top;
         - each knee: the thigh is a fixed length, so from that hip the
           knee can only be so far out for a given height. It is put as
           low as it goes with the thigh still CLEAR of the side of the
           trunk (the thigh's own thickness and 1.5 cm), and the foot is
           put where the shin then reaches the floor behind it.
       On this body (a 40 cm thigh, 19 cm thick, over a trunk 29 cm wide
       and 29 cm high) the knee cannot be on the floor without the thigh
       cutting the corner of his ribs by ~4 cm: that corner was what the
       limb pass was re-solving on every frame of the mount. The knee
       comes out wider and rides about 10 cm higher than it did (its
       underside just off the floor), beside him, the shin running down
       and back to a foot on the floor. With no trunk published (a body with
       no rig): the old kneel, knees on the floor. */
    const KS = kneelSolve(ch, D), kx = KS.kx, kneeY = KS.kneeY, hipH = KS.hipH, clear = KS.clear, kz = KS.kz;
    /* OUT, THEN DOWN. Hips, knees and feet all went to the kneel on one
       blend, so half way down the knees were half way out: inside his
       width, at the height of his ribs, and the shins came down through
       the side of his trunk (9 cm, every time). The knees and feet go out
       to their final width over the first half; the hips come down and
       the feet go back over the second, with the legs already outside him. */
    const mOut = sstep(0, 0.5, m), mDn = sstep(0.35, 1, m);
    const breath = 0.012 * Math.sin((ch.breath || 0) * 3.1);
    S.dl = lerp(S.dl, D.hipY - hipH + breath, mDn);
    S.mZ = lerp(S.mZ, 0, m); S.mX = lerp(S.mX, 0, m); S.mYaw = lerp(S.mYaw, 0, m);
    S.bx = lerp(S.bx, 0.40, m); S.by = lerp(S.by, 0, m); S.bz = lerp(S.bz, 0, m);
    S.nx = lerp(S.nx, 0.55, m); S.ny = lerp(S.ny, 0, m);
    S.legK = lerp(S.legK, 1, m);
    // hands: up, in front of the chest, ready to post or punch
    _t.set(0.20, D.shY - 0.18, 0.30); WL.lerp(_t, m);
    _t.x = -0.20; WR.lerp(_t, m);
    S.hL *= 1 - m; S.hR *= 1 - m; S.hy = lerp(S.hy, 0, m); S.upL *= 1 - m; S.upR *= 1 - m;
    PL.lerp(_t2.set(0.6, -1, -0.2), m); PR.lerp(_t2.set(-0.6, -1, -0.2), m);
    if (clear) {
      // the knee is where it was solved to be: the foot a shin's length from
      // it, on the floor behind; the leg's pole is the knee itself, from the hip
      const drop = Math.max(0, kneeY - (D.footY + 0.06)), back = Math.sqrt(Math.max(0.01, D.g2 * D.g2 - drop * drop));
      const fx = kx + 0.03, fy = D.footY + 0.06, fz = kz - back;
      // (a hand's width wider on the way down than where they end: a shin coming down
      // beside his trunk clipped its far side by 3-4 cm half way)
      const wide = 0.08 * Math.sin(Math.PI * mDn);
      FL.set(lerp(FL.x, fx, mOut) + wide, lerp(FL.y, fy, mDn), lerp(FL.z, fz, mDn));
      FR.set(lerp(FR.x, -fx, mOut) - wide, lerp(FR.y, fy, mDn), lerp(FR.z, fz, mDn));
      // (the knee turns out first: its pole goes sideways with the feet, and down with the hips)
      /* (THE KNEE IS OUT BEFORE IT IS DOWN. The knee goes where the leg's
         pole points, and the pole's forward part came round with the DROP:
         half way down it still pointed mostly ahead, so the knee was in
         front of the hip, 21 cm out, inside his width (his trunk's half
         width and the shin's own thickness are 23), and the shin from it
         back to the foot ran through the near side of his trunk. Widening
         the foot did not move the knee. The pole swings out sideways with
         the FEET, in the first half: by the time the hips start down the
         knee is over its own spot, 35 cm out, and the whole shin comes
         down outside him.) */
      QL.set(lerp(QL.x, kx - D.hipX, mOut) + wide, lerp(QL.y, kneeY - hipH, mDn), lerp(QL.z, kz, mOut));
      QR.set(lerp(QR.x, -(kx - D.hipX), mOut) - wide, lerp(QR.y, kneeY - hipH, mDn), lerp(QR.z, kz, mOut));
    } else {
    // feet: behind the knees, shins on the floor, toes pointed back
    _t.set(kx + 0.04, D.footY + 0.06, kz - D.g2 * 0.96); FL.lerp(_t, m);
    _t.x = -(kx + 0.04); FR.lerp(_t, m);
    QL.lerp(_t2.set(0.55, -0.1, 1), m); QR.lerp(_t2.set(-0.55, -0.1, 1), m);
    }
  }
  /* ---- HOLD OF EACH OTHER (ch.tie, written by systems/wrestle.js) ---------
     Two men chest to chest: one arm over his shoulder and round the back of
     his neck, the other under his arm and up his back; heads past each other,
     each man's on his own left; hips back, feet wide, both leaning the whole of
     themselves in. tie = { foe (his rig), k (0..1 how far they have closed),
     adv (-1..1: who is winning; the loser is bent and driven up onto his heels),
     heave (0..1: a pull or a drive going through him now), hook (0..1: the leg
     going behind his for the trip), shoot (0..1: down at his thighs instead) }. */
  function tiePose(ch, D, T, k) {
    S.hL *= 1 - k; S.hR *= 1 - k; S.hy *= 1 - k; S.upL *= 1 - k; S.upR *= 1 - k;
    const adv = T.adv || 0, hv = T.heave || 0, sh = T.shoot || 0, u = k * (1 - sh);
    const sw = Math.sin((ch.fightPh || 0) * 3.1);
    S.dl = lerp(S.dl, 0.17 + 0.05 * hv - 0.04 * adv, u);
    S.bx = lerp(S.bx, 0.52 + 0.10 * adv + 0.12 * hv - (adv < 0 ? -0.16 * adv : 0), u);
    S.by = lerp(S.by, 0.10 * sw + 0.22 * hv, u);
    S.bz = lerp(S.bz, -0.17 + 0.05 * sw, u);
    S.nx = lerp(S.nx, 0.10, u); S.ny = lerp(S.ny, 0.30, u);
    S.mZ = lerp(S.mZ, -0.07 + 0.06 * hv, u);
    S.mX = lerp(S.mX, 0.03 * sw, u);
    if (T.hook > 0) {                                            // the leg goes behind his, the hips turn in
      const h = T.hook;
      S.by -= 0.45 * h; S.bx += 0.10 * h; S.legK = 1; S.mZ += 0.10 * h;
      FR.x = lerp(FR.x, 0.16, h); FR.z = lerp(FR.z, 0.62, h); FR.y += 0.10 * Math.sin(Math.PI * h);
      QR.set(-0.1, 0.3, 1);
    }
    if (sh > 0) {                                                 // the level change: head to his hip, trunk nearly flat
      const s = sh * k;
      S.dl = lerp(S.dl, 0.42, s); S.bx = lerp(S.bx, 1.02, s); S.by = lerp(S.by, 0, s); S.bz = lerp(S.bz, -0.10, s);
      S.nx = lerp(S.nx, -0.42, s); S.ny = lerp(S.ny, 0, s); S.mZ = lerp(S.mZ, 0.10, s);
      S.legK = 1;
      FL.z = lerp(FL.z, 0.42, s); FR.z = lerp(FR.z, -0.46, s);
    }
  }
  const _tw = new THREE.Vector3();
  function tieArms(ch, D, T, k) {
    const foe = T.foe;
    if (!foe || !foe.body || !foe.parts) return;
    const E = dims(foe), sh = T.shoot || 0, back = -E.torsoD * 0.5 - 0.02;
    foe.body.updateWorldMatrix(true, false);
    // (facing: his left is across from this man's right)
    const reach = (x, y, z, W) => { _tw.set(x, y, z); foe.body.localToWorld(_tw); ch.body.worldToLocal(_tw); W.lerp(_tw, k); };
    if (sh > 0.5) {
      const P = foe.parts;
      if (P.rl) { _tw.set(0.02, -E.g1 * 0.75, -E.legW * 0.6); P.rl.updateWorldMatrix(true, false); P.rl.localToWorld(_tw); ch.body.worldToLocal(_tw); WR.lerp(_tw, k); }
      if (P.ll) { _tw.set(-0.02, -E.g1 * 0.75, -E.legW * 0.6); P.ll.updateWorldMatrix(true, false); P.ll.localToWorld(_tw); ch.body.worldToLocal(_tw); WL.lerp(_tw, k); }
      PL.lerp(_t2.set(0.9, -0.3, 0), k); PR.lerp(_t2.set(-0.9, -0.3, 0), k);
      return;
    }
    const pull = 0.05 * (T.heave || 0);
    reach(0.02, E.shY + 0.05 - pull, back + 0.02, WR);           // over his left shoulder, on the back of the neck
    reach(-E.torsoW * 0.30, E.shY - 0.34 + pull, back, WL);      // under his right arm, flat on the shoulder blade
    PR.lerp(_t2.set(-0.9, 0.25, -0.1), k); PL.lerp(_t2.set(0.9, -0.55, -0.1), k);
  }
  /* WHAT HE THINKS OF HIM, with his arms (MP.taunt): a man squaring up, or on the
     outside of it. what: both arms flung wide, chest and chin out. point: a finger
     jabbed at his face. come: both hands calling him on. calm: palms out, enough. */
  const TAUNTS = { what: { hand: "open", dur: 1.3 }, point: { hand: "point", dur: 1.5 }, come: { hand: "open", dur: 1.4 }, calm: { hand: "open", dur: 1.9 } };
  MP.taunt = function (ch, kind, dur) {
    if (!TAUNTS[kind]) kind = "what";
    ch.taunt = kind; ch.tauntD = ch.tauntT = dur || TAUNTS[kind].dur;
  };
  const _tl = new THREE.Vector3(), _tr = new THREE.Vector3();
  function tauntPose(ch, D, lx, leadW, rearW) {
    const p = clamp01(1 - ch.tauntT / ch.tauntD), k = sstep(0, 0.16, p) * (1 - sstep(0.80, 1, p)), u = p * ch.tauntD, kind = ch.taunt;
    const j = Math.max(0, Math.sin(u * 9.5));
    if (kind === "what") {
      _tl.set(D.shX + 0.46 + 0.05 * j, D.hipY + 0.40 + 0.10 * j, 0.34); _tr.set(-_tl.x, _tl.y - 0.04, 0.30);
      S.bx = lerp(S.bx, -0.10 - 0.05 * j, k); S.nx = lerp(S.nx, -0.08, k); S.by *= 1 - k; S.hy *= 1 - k; S.upL += 0.05 * j * k; S.upR += 0.05 * j * k; S.mZ += 0.05 * k;
    } else if (kind === "come") {
      const c = 0.5 - 0.5 * Math.cos(u * 11);
      _tl.set(0.30, D.hipY + 0.46 + 0.20 * c, 0.62 - 0.22 * c); _tr.set(-0.30, D.hipY + 0.42 + 0.18 * c, 0.58 - 0.20 * c);
      S.bx = lerp(S.bx, 0.02, k); S.nx = lerp(S.nx, -0.10 - 0.08 * c, k); S.by *= 1 - 0.7 * k; S.hy *= 1 - 0.7 * k;
    } else if (kind === "calm") {
      _tl.set(0.24, D.shY - 0.10 + 0.03 * j, 0.62); _tr.set(-0.24, D.shY - 0.16 + 0.03 * j, 0.58);
      S.bx = lerp(S.bx, 0.04, k); S.nx = lerp(S.nx, 0.02, k); S.by *= 1 - 0.8 * k; S.hy *= 1 - 0.8 * k; S.dl -= 0.03 * k;
    } else {
      const a = lx > 0 ? _tr : _tl, b = lx > 0 ? _tl : _tr;             // the rear hand is the one he points with
      a.set(-lx * 0.10, D.shY + 0.05 - 0.03 * j, 0.74 + 0.16 * j); b.set(lx * (D.shX + 0.16), D.hipY + 0.24, 0.10);
      S.bx = lerp(S.bx, 0.16 + 0.05 * j, k); S.nx = lerp(S.nx, 0.04, k); S.by = lerp(S.by, lx * 0.34, k); S.hy = lerp(S.hy, lx * 0.14, k);
    }
    WL.lerp(_tl, k); WR.lerp(_tr, k);
    PL.lerp(_t2.set(0.6, -1, -0.3), k); PR.lerp(_t2.set(-0.6, -1, -0.3), k);
    void leadW; void rearW;
  }
  /* A FISTFUL OF HIS CLOTHES (ch.haul, systems/wrestle.js V.haul): in over his grip, then
     everything he has leaning back against it. `side`: which of the other man's arms is
     nearest; `back`: he has him from behind */
  function haulPose(H) {
    const k = H.k, p = H.pull, s = H.s;
    S.bx = lerp(S.bx, 0.40 - 0.72 * p, k); S.by = lerp(S.by, s * (0.10 + 0.42 * p), k); S.hy = lerp(S.hy, s * 0.30 * p, k);
    S.bz += s * 0.12 * p * k; S.dl = lerp(S.dl, 0.12 + 0.12 * p, k); S.mZ = lerp(S.mZ, 0.10 - 0.26 * p, k);
    S.nx = lerp(S.nx, 0.10 + 0.25 * p, k);
    if (H.deep > 0) { const q = k * H.deep; S.bx = lerp(S.bx, 1.02, q); S.by = lerp(S.by, s * 0.24, q); S.dl = lerp(S.dl, 0.40, q); S.mZ = lerp(S.mZ, 0.02, q); S.nx = lerp(S.nx, 0.40, q); }      // (down to a man on the floor)
    S.hL *= 1 - k; S.hR *= 1 - k; S.pzL = S.pzR = 0.12;
  }
  function haulArms(ch, D, H) {
    const foe = H.foe;
    if (!foe || !foe.body) return;
    const E = dims(foe), k = H.k, sd = H.side;
    foe.body.updateWorldMatrix(true, false);
    _t.set(sd * (E.shX + 0.13), E.shY - 0.24, 0.02); foe.body.localToWorld(_t); ch.body.worldToLocal(_t);                         // the sleeve
    if (H.back) _tw.set(-sd * 0.06, E.shY + 0.10, -E.torsoD * 0.5 - 0.05); else _tw.set(-sd * 0.02, E.shY - 0.16, E.torsoD * 0.5 + 0.05);
    foe.body.localToWorld(_tw); ch.body.worldToLocal(_tw);                                                                          // the collar
    const a = _t.x >= _tw.x ? _t : _tw, b = a === _t ? _tw : _t;
    WL.lerp(a, k); WR.lerp(b, k);
    PL.lerp(_t2.set(0.7, -0.9, -0.2), k); PR.lerp(_t2.set(-0.7, -0.9, -0.2), k);
  }
  /* HELD FROM BEHIND (ch.pin, V.pin): the holder has an arm hooked under each of his and is
     sat back on his heels; the man he has is stretched open, twisting to get out of it */
  function pinPose(ch, N) {
    const k = N.k, h = N.h || 0;
    if (N.holder) {
      S.bx = lerp(S.bx, -0.06, k); S.by = lerp(S.by, 0.22 * h, k); S.hy = lerp(S.hy, 0.10 * h, k); S.bz = lerp(S.bz, 0.16 * h, k);
      S.dl = lerp(S.dl, 0.16, k); S.nx = lerp(S.nx, 0.12, k); S.ny = lerp(S.ny, 0.45, k); S.mZ = lerp(S.mZ, 0.05, k);
    } else {
      S.bx = lerp(S.bx, -0.10 + 0.26 * Math.abs(h), k); S.by = lerp(S.by, 0.46 * h, k); S.hy = lerp(S.hy, -0.20 * h, k); S.bz = lerp(S.bz, 0.20 * h, k);
      S.dl = lerp(S.dl, 0.10 + 0.05 * Math.abs(h), k); S.nx = lerp(S.nx, 0.20 + 0.2 * h, k); S.ny = lerp(S.ny, -0.35 * h, k);
    }
    S.hL *= 1 - k; S.hR *= 1 - k;
  }
  function pinArms(ch, D, N) {
    const k = N.k, h = N.h || 0, foe = N.foe;
    if (!N.holder) {                                                // drawn out and back, the fists shut
      _t.set(D.shX + 0.26, D.shY - 0.34 + 0.08 * h, 0.16); WL.lerp(_t, k); _t.set(-D.shX - 0.26, D.shY - 0.34 - 0.08 * h, 0.16); WR.lerp(_t, k);
      PL.lerp(_t2.set(0.6, -0.2, -1), k); PR.lerp(_t2.set(-0.6, -0.2, -1), k);
      return;
    }
    if (!foe || !foe.body) return;
    const E = dims(foe);
    foe.body.updateWorldMatrix(true, false);
    for (let i = 0; i < 2; i++) {                                   // round under his arms and up onto the front of his shoulders
      const s = i ? -1 : 1;
      _t.set(s * (E.shX + 0.02), E.shY - 0.06, E.torsoD * 0.5 + 0.04); foe.body.localToWorld(_t); ch.body.worldToLocal(_t);
      (i ? WR : WL).lerp(_t, k); (i ? PR : PL).lerp(_t2.set(s * 0.9, -0.8, 0), k);
    }
  }
  /* GOT OUT FROM UNDER FIRE (ch.ward, V.guardOver). The one over him is bent along his back,
     head up to see where they are going; the man under him is folded at the waist, chin in,
     an arm over his head. low: neither of them is going anywhere, they are down on their
     haunches under it. up: nobody is shooting: he walks as himself, his hands his own, and the
     other is close behind his shoulder with a hand on it and one on his back. */
  function wardPose(N) {
    const k = N.k, q = N.low, s = N.side, u = N.up || 0;
    if (N.over) {
      S.bx = lerp(S.bx, lerp(0.56 + 0.20 * q, 0.13, u), k); S.by = lerp(S.by, -0.26 * s, k); S.hy = lerp(S.hy, -0.10 * s, k); S.bz = lerp(S.bz, -0.10 * s * (1 - u), k);
      S.nx = lerp(S.nx, lerp(-0.16 + 0.16 * q, 0, u), k); S.ny = lerp(S.ny, 0.35 * s * u, k); S.dl = lerp(S.dl, lerp(0.12 + 0.34 * q, 0.04, u), k); S.mZ = lerp(S.mZ, 0.04, k);
    } else {
      const f = k * (1 - u);
      S.bx = lerp(S.bx, 0.96 + 0.10 * q, f); S.by = lerp(S.by, 0.10 * s, f); S.hy = lerp(S.hy, 0, f); S.bz = lerp(S.bz, 0, f);
      S.nx = lerp(S.nx, 0.86, f); S.ny = lerp(S.ny, 0, f); S.dl = lerp(S.dl, 0.14 + 0.40 * q, f); S.mZ = lerp(S.mZ, -0.06, f);
      S.hL *= 1 - f; S.hR *= 1 - f; S.armK = Math.max(S.armK, f); return;
    }
    S.hL *= 1 - k; S.hR *= 1 - k;
    S.armK = Math.max(S.armK, k);
  }
  function wardArms(ch, D, N) {
    const u = N.up || 0, k = N.over ? N.k : N.k * (1 - u), q = N.low, s = N.side;
    if (!N.over) { if (k < 0.01) return;
      // the arm away from him over the crown, the other reaching for the ground ahead (both over his head once he is down)
      _t.set(s * 0.07, D.headY + 0.02, D.faceZ + 0.02); _tw.set(-s * 0.24, D.shY - 0.44, 0.40);
      _t2.set(-s * 0.07, D.headY - 0.02, D.faceZ - 0.02); _tw.lerp(_t2, q);
      (s > 0 ? WL : WR).lerp(_t, k); (s > 0 ? WR : WL).lerp(_tw, k);
      PL.lerp(_t2.set(0.7, 0.1, 0.8), k); PR.lerp(_t2.set(-0.7, 0.1, 0.8), k);
      return;
    }
    const foe = N.foe;
    if (!foe || !foe.body) return;
    const E = dims(foe);
    foe.body.updateWorldMatrix(true, false);
    _t.set(lerp(s * 0.02, s * E.shX * 0.8, u), E.shY + lerp(0.13, 0.05, u), lerp(-0.13, -0.10, u)); foe.body.localToWorld(_t); ch.body.worldToLocal(_t);      // the nape; the near shoulder
    _tw.set(-s * lerp(0.13, 0.05, u), lerp(E.hipY + 0.06, E.shY - 0.24, u), -E.torsoD * 0.5 - 0.04); foe.body.localToWorld(_tw); ch.body.worldToLocal(_tw);             // the belt
    (s > 0 ? WL : WR).lerp(_t, k); (s > 0 ? WR : WL).lerp(_tw, k);
    PL.lerp(_t2.set(0.9, -0.5, -0.1), k); PR.lerp(_t2.set(-0.9, -0.5, -0.1), k);
  }
  /* A KNIFE GOING IN AND OUT OF ANOTHER MAN (ch.knf, systems/wrestle.js V.knife). The one who
     has it is bent in over it with a fistful of the other's collar, or of the back of his neck
     once he is doubled up; the other has his belly as far off it as his feet let him and
     both hands at the wrist that keeps coming.
       grab hands   0..1: that hold taken       fold   how much of it he has had
       lock         0..1: he has got the wrist  jolt   1 as one goes in, wearing off
       tw           the way he is turning off it */
  function knifePose(N, lx) {
    const k = N.k, sh = Math.sin(N.t * 21) * N.lock;
    if (N.atk) {
      S.bx = lerp(S.bx, 0.46 + 0.08 * N.lock, k); S.by = lerp(S.by, (-0.46 + 0.10 * sh) * lx, k); S.hy = lerp(S.hy, -0.34 * lx, k); S.bz = lerp(S.bz, 0.10 * lx, k);
      S.dl = lerp(S.dl, 0.20 + 0.04 * N.lock, k); S.nx = lerp(S.nx, 0.02, k); S.mZ = lerp(S.mZ, 0.10, k);
      return;
    }
    S.bx = lerp(S.bx, 0.18 + 0.44 * N.fold + 0.16 * N.jolt, k); S.by = lerp(S.by, N.tw * (0.22 + 0.25 * N.fold) + 0.10 * sh, k); S.hy = lerp(S.hy, 0.30 * N.tw, k);
    S.bz = lerp(S.bz, N.tw * 0.16 * N.fold, k);
    S.dl = lerp(S.dl, 0.07 + 0.09 * N.fold - 0.05 * N.jolt, k); S.mZ = lerp(S.mZ, -0.12 - 0.06 * N.jolt, k); S.nx = lerp(S.nx, 0.30 + 0.16 * N.fold, k);
    S.hL *= 1 - k; S.hR *= 1 - k; S.upL = lerp(S.upL, 0.07, k); S.upR = lerp(S.upR, 0.07, k);
    S.armK = Math.max(S.armK, k);
  }
  function knifeArms(ch, D, N) {
    const foe = N.foe;
    if (!foe || !foe.body || !foe.low) return;
    const E = dims(foe), k = N.k, sh = N.lock * Math.sin(N.t * 19);
    if (N.atk) {
      const b = clamp01(foe.body.rotation.x * 1.15 - 0.2);
      foe.body.updateWorldMatrix(true, false);
      _t.set(-lerp(0.17, 0.03, b), E.shY + lerp(0.03, 0.13, b), lerp(0.15, -0.09, b));
      foe.body.localToWorld(_t); ch.body.worldToLocal(_t);
      WL.lerp(_t, k * N.grab); PL.lerp(_t2.set(0.75, -0.7, -0.1), k * N.grab);
      if (N.lock > 0.01) { _t.set(-0.17 - 0.05 * sh, D.hipY + 0.36 + 0.05 * sh, 0.46); WR.lerp(_t, k * N.lock); PR.lerp(_t2.set(-0.8, -0.4, -0.7), k * N.lock); }
      return;
    }
    const lo = foe.low.ra;
    lo.updateWorldMatrix(true, false);
    for (let i = 0; i < 2; i++) {                                   // his left at the wrist, his right behind it on the forearm
      const s = i ? -1 : 1, W = i ? WR : WL, P = i ? PR : PL, q = k * N.hands * (i ? 0.92 : 1);
      _t.set(0, E.fy * (i ? 0.66 : 0.95), E.fz); lo.localToWorld(_t); ch.body.worldToLocal(_t);
      const dx = _t.x - s * D.shX, dy = _t.y - D.shY, dz = _t.z, d = Math.hypot(dx, dy, dz) || 1, cut = Math.min(0.13, d - 0.1) / d;
      _t.x -= dx * cut; _t.y -= dy * cut; _t.z -= dz * cut;          // (a palm's length short of it: it is the wrist that is sent)
      // drawn back out of his reach it is let go: the hands wait for it over his belly
      const got = Math.max(N.lock, 1 - sstep(0.62, 0.88, d));
      _t2.set(s * 0.10 + 0.04, D.hipY + (i ? 0.36 : 0.47), lerp(0.44, D.torsoD * 0.5 + 0.07, N.fold)); _t.lerpVectors(_t2, _t, got);
      W.lerp(_t, q); P.lerp(_t2.set(s * 0.85, -0.6, -0.25), q);
    }
  }
  // the other hand on a ground strike: posted on his chest, pinning him
  function postHand(ch, D, side, aim, d) {
    const O = side === "L" ? WR : WL, OP = side === "L" ? PR : PL, ox = side === "L" ? -1 : 1;
    _t2.set(aim.x + ox * 0.16, aim.y - 0.05, aim.z - 0.30);
    O.lerp(_t2, 0.55 + 0.35 * d);
    /* ON HIM, NOT IN HIM. The spot is measured off his face (a hand's
       breadth to the side, a forearm toward the rider), which on most
       bodies is inside the top of his chest or the root of his arm: the
       posting hand was authored 5 cm into him and pushed out again by the
       part pass on every frame of the mount. It is put on the surface of
       whatever of his is there (CBZ.bodyParts.pushOut; ch._mountOn is the
       man under him, written by systems/verbs_strike.js). */
    const BP = CBZ.bodyParts, on = ch._mountOn;
    if (BP && BP.pushOut && on && on.group && on.group.visible !== false) {
      _t2.copy(O); ch.body.localToWorld(_t2);
      if (BP.pushOut(on, _t2, 0.065 * D.scale / 0.7)) { ch.body.worldToLocal(_t2); O.copy(_t2); }
    }
    OP.set(ox * 0.7, -0.6, -0.3);
  }

  // ---- kicks: foot/knee paths on the leg IK (writes FL/FR/QL/QR) ----
  function kickLegs(ch, D, key, side, p, e, ch01) {
    const F = side === "L" ? FL : FR, Q = side === "L" ? QL : QR;
    const plant = side === "L" ? FR : FL, PQ = side === "L" ? QR : QL;
    const sx = side === "L" ? 1 : -1;
    // (the plant foot stays where it stands: the hips came over it, MP.strike)
    const aimW = ch.kickAim || null;
    if (key === "front") {
      _C.set(sx * D.hipX * 0.7, D.footY + 0.55, S.mZ + 0.12);    // knee up, foot under it (the hips have come forward)
      if (aimW) { _A.copy(aimW); ch.group.worldToLocal(_A); _A.divideScalar(D.scale); }
      else _A.set(sx * 0.10, D.hipY + 0.10, 1.05);
      F.lerp(_C, ch01); F.lerp(_A, e);
      Q.set(sx * 0.15, 0.7, 1);
    } else if (key === "stomp") {
      // the leg's end (this solve's foot point is 2 cm above the sole) goes
      // to the spot, heel first; the chamber is over it, knee to the chest
      if (aimW) { _A.copy(aimW); ch.group.worldToLocal(_A); _A.divideScalar(D.scale); }
      else _A.set(sx * D.hipX * 0.6, D.footY + 0.22, 0.62);
      _A.y += 0.02; _A.z -= 0.03;
      _C.set(lerp(sx * D.hipX * 0.8, _A.x, 0.6), D.footY + 0.85, lerp(S.mZ + 0.30, _A.z, 0.6));
      F.lerp(_C, ch01); F.lerp(_A, e);
      Q.set(sx * 0.2, 0.6, 1);
    } else if (key === "soccer") {
      // back behind the hip with the knee folded, then through, low, to a
      // foot's length short of the spot (the instep is what lands)
      if (aimW) { _A.copy(aimW); ch.group.worldToLocal(_A); _A.divideScalar(D.scale); }
      else _A.set(sx * D.hipX * 0.5, D.footY + 0.16, 0.95);
      // (the instep is 14 cm ahead of and above the leg's end with the shin
      // raked forward as it is at contact: MP.strikePoint)
      const al = Math.hypot(_A.x, _A.z) || 1;
      _A.x -= _A.x / al * 0.14; _A.z -= _A.z / al * 0.14;
      _A.y = Math.max(_A.y - 0.14, D.footY + 0.04);
      _C.set(sx * D.hipX * 0.9, D.footY + 0.50, S.mZ - 0.50);
      F.lerp(_C, ch01); F.lerp(_A, e);
      // the foot comes through low, under the hip, clear of the floor
      F.y = Math.max(F.y - 0.06 * Math.sin(Math.PI * e), Math.min(_A.y, D.footY + 0.07));
      Q.set(sx * 0.1, 0.3, 1);
    } else if (key === "knee") {
      // the foot comes up behind as the knee drives up and forward
      // (measured from the HIPS, which have come forward over the standing
      // foot: left at fixed spots the foot stayed 15 cm behind them and the
      // shin was flung up at his own backside)
      _C.set(sx * D.hipX * 0.6, D.footY + 0.20, S.mZ - 0.20);
      F.lerp(_C, ch01);
      _A.set(sx * D.hipX * 0.5, D.footY + 0.78, S.mZ + 0.02);
      F.lerp(_A, e);
      Q.set(0, 0.35, 1);
    } else {
      // round / low: chamber out to the side, then the shin sweeps across
      const high = key === "round";
      _C.set(sx * 0.62, D.footY + (high ? 0.62 : 0.46), -0.10);
      if (aimW) { _A.copy(aimW); ch.group.worldToLocal(_A); _A.divideScalar(D.scale); }
      else _A.set(-sx * 0.05, high ? D.hipY + 0.28 : D.hipY - 0.30, 1.0);
      // the SHIN lands, so the foot goes on past the point (sent to the
      // point itself, the knee had to fold to a right angle to get it there).
      // The low one is a leg swung nearly straight from the hip, through his thigh
      const hx = sx * D.hipX + S.mX, hy = D.hipY - S.dl, hz = S.mZ, len = D.g1 + D.g2;
      if (high) { _A.z += 0.12; _A.x -= sx * 0.10; }
      else { const q = Math.max(1, 0.95 * len / (Math.hypot(_A.x - hx, _A.y - hy, _A.z - hz) || 1)); _A.set(hx + (_A.x - hx) * q - sx * 0.05, hy + (_A.y - hy) * q, hz + (_A.z - hz) * q); }
      F.lerp(_C, ch01);
      const sweep = e;
      F.set(lerp(F.x, _A.x, sweep), lerp(F.y, _A.y, Math.min(1, sweep * 1.4)), lerp(F.z, _A.z, sweep));
      F.x += sx * 0.25 * Math.sin(Math.PI * sweep);              // the arc
      // a low kick CHOPS: the shin comes over the top and down into the
      // thigh (it used to rise into it from shin height)
      if (high) Q.set(-sx * 0.2, 1, 0.35);                        // the knee turns over
      else {
        // round on the end of a long leg: the foot never comes in toward the hip, which would fold the knee up to his chest
        F.y += 0.16 * Math.sin(Math.PI * sweep);
        const r = Math.hypot(F.x - hx, F.y - hy, F.z - hz) || 1, q = Math.max(1, lerp(0.74, 0.95, Math.sqrt(sweep)) * len / r);
        F.set(hx + (F.x - hx) * q, Math.max(D.footY + 0.06, hy + (F.y - hy) * q), hz + (F.z - hz) * q);
        Q.set(sx * 0.45, 0.35, 0.8);
      }
      // THE STANDING FOOT PIVOTS with the hips, on its ball: toes out the way
      // the hip turned, heel off the floor while it turns
      const a = (ch._mMr || 0) * 1.15;
      PQ.set(Math.sin(a), 0.1, Math.cos(a));
      plant.y += 0.035 * Math.min(1, Math.abs(a));
    }
  }

  // ---- the body half of a hit reaction (inside the stance frame) ----
  function reactBody(ch, hr, D, lead, passive) {
    const t = hr.t, amt = hr.amt == null ? 1 : hr.amt;
    const lx = hr.lx || 0, lz = hr.lz == null ? -1 : hr.lz;      // push direction in HIS frame
    if (hr.kind === "snap") {
      /* THE HEAD GOES FIRST (MP.react), the shoulders are taken along by it a
         moment later, the hips later still, and then the legs answer: a good one
         takes the spring out of the knees for a beat. */
      const h2 = impulse(t - 0.035, 0.06, 4.6), h3 = impulse(t - 0.10, 0.08, 4.2);
      const heavy = sstep(0.75, 1.15, amt), kn = sstep(0.05, 0.16, t) * (1 - sstep(0.22, hr.dur, t));
      if (hr.blow === "hook") {                                   // the shoulders go round after the chin
        S.by += lx * 0.62 * amt * h2; S.hy += lx * 0.24 * amt * h3;
        S.bz += -lx * 0.26 * amt * h2; S.bx += 0.10 * amt * h2;
        S.mX += lx * 0.09 * amt * h3;
      } else if (hr.blow === "upper") {                           // stood up by it, bent back
        S.bx -= 0.40 * amt * h2; S.dl -= 0.05 * amt * h2;
      } else {
        S.bx += lz * 0.42 * amt * h2; S.bz += -lx * 0.20 * amt * h2;
        S.by += lx * 0.20 * amt * h2;
      }
      S.mZ += lz * 0.11 * amt * h3;
      S.dl += (0.05 + 0.13 * heavy) * kn * amt;
      // the hands are shaken loose from the guard and hang a beat behind him
      const lose = amt * Math.max(0, h2);
      WL.x += (lx * 0.05 + 0.07) * lose; WR.x += (lx * 0.05 - 0.07) * lose;
      WL.z += 0.10 * lose; WR.z += 0.12 * lose; WL.y -= (0.10 + 0.10 * heavy) * lose; WR.y -= (0.14 + 0.10 * heavy) * lose;
      if (passive) {                                              // hanging arms are left behind by a trunk that is knocked away
        const a = Math.min(1, lose), out = 1 + 0.4 * lx;
        _t.set(D.shX + 0.20 * out, D.shY - 0.72, 0.44 * -lz + 0.10); WL.lerp(_t, a);
        _t.set(-D.shX - 0.14 * (2 - out), D.shY - 0.64, 0.50 * -lz + 0.10); WR.lerp(_t, a);
        PL.lerp(_t2.set(0.5, -0.8, -0.6), a); PR.lerp(_t2.set(-0.5, -0.8, -0.6), a);
        S.armK = Math.max(S.armK, a);
      }
    } else if (hr.kind === "fold") {
      const f = sstep(0, 0.085, t) * (1 - sstep(0.34, hr.dur, t)), late = sstep(0.05, 0.22, t) * (1 - sstep(0.42, hr.dur, t));
      S.bx += 0.86 * amt * f;
      S.bz -= lx * 0.22 * amt * f;                                // bent round the fist, toward the side it came from
      S.dl += 0.05 * amt * f + 0.13 * amt * late;                 // the breath goes, then the knees
      S.mZ -= 0.17 * amt * f;                                     // his seat goes back as his chest comes down
      S.nx += 0.26 * amt * f; S.upL += 0.06 * f; S.upR += 0.06 * f;
      // one arm clamps across the belly, the other fist drops to guard it
      _t.set(-0.02, D.hipY + 0.34, 0.27); WL.lerp(_t, 0.85 * f); _t.set(-0.13, D.hipY + 0.50, 0.30); WR.lerp(_t, 0.75 * f);
      PL.lerp(_t2.set(0.7, -0.7, -0.2), f); PR.lerp(_t2.set(-0.5, -1, -0.1), f);
      S.hL *= 1 - 0.85 * f; S.hR *= 1 - 0.75 * f;
      if (passive) S.armK = Math.max(S.armK, f);
    } else if (hr.kind === "shot") {
      shotBody(ch, hr, D, passive, t, amt, lx, lz);
    } else if (hr.kind === "arm") {
      /* SHOT THROUGH THE ARM: it is flung the way the round was going and hangs, the shoulder
         goes back with it and he ducks away from it; then he has hold of it (armHeld).
         `side` "L" = his left (+X). */
      const f = sstep(0, 0.05, t) * (1 - sstep(hr.dur * 0.62, hr.dur, t)), j = sstep(0, 0.045, t) * (1 - sstep(0.08, 0.30, t));
      const sg = hr.side === "L" ? 1 : -1;
      S.bx += (0.14 * f + 0.10 * j) * amt; S.dl += (0.04 * f + 0.05 * j) * amt;
      S.bz += -sg * 0.12 * amt * f - lx * 0.10 * amt * j;          // dips onto the hurt side
      S.by += sg * 0.10 * amt * f + (hr.tw || 0) * f + sg * 0.12 * amt * j;              // the hurt shoulder turns away
      S.nx += 0.18 * f + 0.20 * j * amt; S.ny += sg * 0.25 * f;    // looks down at it
      if (sg > 0) S.upL += 0.09 * j; else S.upR += 0.09 * j;
      armHeld(ch, D, sg, f, 1 - sstep(0.30, 0.62, t), lz);
      S.armK = Math.max(S.armK, f);
    } else if (hr.kind === "buckle") {
      const f = sstep(0, 0.06, t) * (1 - sstep(0.25, hr.dur, t));
      const sgn = hr.side === "L" ? 1 : -1;                        // the leg that was kicked
      S.dl += 0.20 * amt * f; S.mX += sgn * 0.08 * amt * f;
      S.bz += -sgn * 0.20 * amt * f;                              // he dips onto the hurt side
      const F = hr.side === "L" ? FL : FR;
      F.z += 0.06 * f; F.y += 0.03 * f;
      // (planted by the gait: that knee gives forward over a lifted heel)
      if (hr.side === "L") ch._gHeel1 += 0.35 * f * amt; else ch._gHeel0 += 0.35 * f * amt;
      S.bx += 0.20 * amt * f; S.nx += 0.10 * f;
    } else if (hr.kind === "stagger" || hr.kind === "liver") {
      const s = sstep(0, 0.06, t) * (1 - sstep(0.22, Math.max(0.3, hr.dur), t));
      if (hr.kind === "liver") {
        S.bx += 0.24 * s; S.dl += 0.05 * s;                       // the first beat: it has not hit him yet
      } else {
        // thrown one way, he comes back over his feet by bending the other: a man
        // who has lost his balance is never one straight line
        const back = sstep(0.10, 0.45, t) * (1 - sstep(0.5, hr.dur, t)), sw = Math.sin(t * 11);
        const bent = ch.clutchW > 0.8 ? 1 - 0.75 * (ch._clK || 0) : 1;             // (doubled over a wound: he goes back doubled over)
        S.bx += (lz * 0.46 * s - lz * 0.34 * back) * amt * bent;
        S.bz += (-lx * 0.24 * s + lx * 0.16 * back + 0.07 * sw * back) * amt;
        S.by += (hr.tw || 0) * s + 0.14 * sw * back * amt; S.hy += 0.3 * (hr.tw || 0) * s;
        S.mZ += lz * 0.12 * amt * s; S.mX += lx * 0.10 * amt * s;
        S.dl += 0.10 * amt * back;
        S.nx += (0.20 * s + 0.10 * back) * amt;
        // the arms go out for balance, not together: the one he falls away from high, the other low
        const hi = lx >= 0 ? 1 : -1, ko = Math.min(1, 0.85 * s * amt);
        _t.set(0.52, D.shY + (hi > 0 ? -0.36 : 0.02) + 0.10 * sw, lz < 0 ? 0.34 : -0.05); WL.lerp(_t, ko);
        _t.set(-0.52, D.shY + (hi > 0 ? 0.02 : -0.36) - 0.10 * sw, lz < 0 ? 0.34 : -0.05); WR.lerp(_t, ko);
        PL.lerp(_t2.set(0.6, -0.7, -0.6), ko); PR.lerp(_t2.set(-0.6, -0.7, -0.6), ko);
        S.hL *= 1 - ko; S.hR *= 1 - ko;
        if (passive) S.armK = Math.max(S.armK, Math.min(1, 0.7 * s * amt));
      }
    }
  }
  /* A ROUND DOES NOT PUSH HIM, HE JERKS. For a tenth of a second everything pulls tight
     round the place it went in (ch.hole): shoulders up, chin down, elbows in, that side
     knocked back with it. Then the breath is gone and he curls over the hole: low in the
     belly he is bent double, high in the chest it is the shoulders that close. From
     behind he arches away from it first, arms out, and then his knees go. */
  function shotBody(ch, hr, D, passive, t, amt, lx, lz) {
    const H = ch.hole && !ch.hole.arm ? ch.hole : null, tw = hr.tw || 0;
    const j = sstep(0, 0.045, t) * (1 - sstep(0.08, 0.26, t)), c = sstep(0.08, 0.30, t) * (1 - sstep(hr.dur * 0.62, hr.dur, t)), late = sstep(0.16, 0.42, t) * (1 - sstep(hr.dur * 0.6, hr.dur, t));
    const low = H ? 1 - sstep(0.30, 0.68, (H.y - D.hipY) / (D.shY - D.hipY)) : 0.6, sx = H ? clamp(H.x / (D.torsoW * 0.46), -1, 1) : 0, back = sstep(0.35, 0.8, lz), fr = 1 - back;
    S.bx += ((0.04 + lz * 0.26) * fr - 0.46 * back) * amt * j + (0.40 + 0.40 * low) * amt * c * (1 - 0.45 * back);
    S.bz -= lx * 0.20 * amt * j + sx * 0.24 * amt * c;
    S.by += tw * Math.max(j, 0.7 * c) - sx * 0.08 * amt * c; S.hy += 0.4 * tw * Math.max(j, 0.7 * c);
    S.dl += 0.05 * amt * j + (0.03 + 0.05 * low) * amt * c + 0.07 * amt * late;             // the breath goes, then the knees, one before the other
    const kn = sx > 0 || (sx === 0 && ch.phase % 2 < 1) ? 1 : -1; S.mX += kn * 0.05 * amt * late; S.bz -= kn * 0.05 * amt * late;
    if (kn > 0) ch._gHeel0 += 0.4 * late; else ch._gHeel1 += 0.4 * late;
    S.mZ -= (0.03 + 0.13 * low) * amt * c * fr; S.mZ += 0.10 * back * amt * j;
    S.nx += (0.52 * fr - 0.60 * back) * amt * j + 0.20 * amt * c; S.ny += lx * 0.18 * amt * j;
    S.upL += 0.11 * j * amt + 0.04 * c; S.upR += 0.11 * j * amt + 0.04 * c;
    // the arms jump in front of him (or out, if he never saw where it came from), then find the place
    const a = Math.min(1, j * 1.1) * (1 - c);
    _t.set(0.15 + 0.42 * back, D.shY - 0.36 + 0.22 * back, 0.34 - 0.44 * back); WL.lerp(_t, a);
    _t.set(-0.17 - 0.38 * back, D.shY - 0.42 + 0.10 * back, 0.32 - 0.40 * back); WR.lerp(_t, a);
    PL.lerp(_t2.set(0.6, -1, -0.2), a); PR.lerp(_t2.set(-0.6, -1, -0.2), a);
    S.hL *= 1 - a; S.hR *= 1 - a;
    const L1 = handFirst(ch, sx), k1 = sstep(0.09, 0.24, t) * (1 - sstep(hr.dur * 0.7, hr.dur, t)), k2 = sstep(0.18, 0.38, t) * (1 - sstep(hr.dur * 0.7, hr.dur, t));
    toHole(ch, D, H, L1 ? k1 : k2, L1 ? k2 : k1);
    if (passive) S.armK = Math.max(S.armK, a, k1);
  }
  const inHand = (o) => o.visible && !(o.userData && o.userData.isSocket);
  function rightFull(ch) {
    if (ch.armedR || ch.bladeCarry || ch.aimingPose || ch.carryPose) return true;
    const s = ch.sockets && ch.sockets.rightHand;
    if (s) for (let i = 0; i < s.children.length; i++) if (inHand(s.children[i])) return true;
    return false;
  }
  // which hand is on it first (true: his left): the one from the other side, unless that one is holding something
  function handFirst(ch, sx) { return sx < -0.2 || rightFull(ch); }
  /* The palms on the hole. The arms are sent there first (toHole: each wrist a hand's length
     short of it, on the side its arm comes from) and the hands are laid flat on him when they
     arrive (pressHands, character.js charArmTo.plant); the second goes over the first. */
  function toHole(ch, D, H, kL, kR) {
    const x = H ? H.x : 0, y = clamp(H ? H.y : D.hipY + 0.32, D.hipY + 0.10, D.shY - 0.14), z = (H && H.z > 0 ? H.z : D.torsoD * 0.5) + 0.06;
    if (kL > 0) { _t.set(clamp(x + 0.13, -0.06, 0.36), y - 0.02, z); WL.lerp(_t, kL); PL.lerp(_t2.set(0.95, -0.7, -0.15), kL); S.hL *= 1 - kL; S.prL = Math.max(S.prL, kL); }
    if (kR > 0) { _t.set(clamp(x - 0.13, -0.36, 0.06), y + 0.03, z); WR.lerp(_t, kR); PR.lerp(_t2.set(-0.95, -0.7, -0.15), kR); S.hR *= 1 - kR; S.prR = Math.max(S.prR, kR); }
  }
  const _pp = new THREE.Vector3(), _pn = new THREE.Vector3(), _pf = new THREE.Vector3();
  function pressHands(ch, b, K) {
    const CA = CBZ.charArmTo, H = ch.hole, D = dims(ch);
    if (!CA || !CA.plant || ch.cuffed) return;
    if (S._ah) {
      // (the hole is in one arm: the other hand is round it)
      const sg = S._ah, arm = sg > 0 ? ch.parts.la : ch.parts.ra, H2 = H && H.arm === sg ? H : null, n = H2 && H2.low ? arm.userData.low : arm, k = K * sstep(0.5, 0.95, S._ahK), bit = sg > 0 ? 2 : 1;
      if (n && k > 0.02) { n.updateWorldMatrix(true, false); clamped(ch, n, H2 ? H2.y : -D.l1 * 0.6, 0.01, sg > 0 ? "r" : "l", k, b, sg, sg * 0.9, 1); }
      else if (ch._press & bit) letGo(ch, bit);
      return;
    }
    const under = S.prL >= S.prR ? "L" : "R";
    for (let i = 0; i < 2; i++) {
      const L = (i === 0) === (under === "L"), k = K * sstep(0.45, 0.95, L ? S.prL : S.prR), bit = L ? 1 : 2, sg = L ? 1 : -1;
      if (k < 0.02) { if (ch._press & bit) letGo(ch, bit); continue; }
      _pp.set(H && !H.arm ? H.x : 0, clamp(H && !H.arm ? H.y : D.hipY + 0.32, D.hipY + 0.08, D.shY - 0.12), (H && !H.arm && H.z > 0 ? H.z : D.torsoD * 0.5) + 0.012);
      _pn.set(H && !H.arm ? H.nx : 0, 0, 1).normalize();
      // (the one on top a little lower or higher, its fingers across the other's)
      if (i) { _pp.addScaledVector(_pn, 0.034); _pp.y += 0.03; _pp.x += sg * 0.03; }
      if (H && H.neck && ch.neck) {
        // his throat: the palm round it from the front, the fingers to the back of his neck
        const N = ch.neck.position, a = clamp(H.nx, -0.9, 0.9) - sg * 0.25;
        _pn.set(Math.sin(a), 0, Math.cos(a)); _pp.set(N.x, N.y + (i ? 0.02 : 0.05), N.z).addScaledVector(_pn, 0.095 + 0.03 * i);
        _pf.set(-sg * _pn.z, 0.25, sg * _pn.x);
      } else {
        if (CBZ.spine) CBZ.spine.place(ch, _pp, _pn);
        _pf.set(-sg * _pn.z, i ? 0.10 : 0.32, sg * _pn.x);
      }
      b.localToWorld(_pp); _pn.transformDirection(b.matrixWorld); _pf.transformDirection(b.matrixWorld);
      CA.plant(ch, _pp, L ? "l" : "r", _pn, _pf, k, "press");
      if (k > 0.9 && ch._hurt && ch._hurt.on && CBZ.bloodHand) CBZ.bloodHand(ch, L ? "l" : "r");
      ch._press |= bit;
    }
  }
  function letGo(ch, bits) {
    const CA = CBZ.charArmTo;
    for (let bit = 1; bit < 3; bit++) if (bits & bit & ch._press) CA.contactRelease(ch, bit === 1 ? "l" : "r", ch._mHand || "relaxed");
    ch._press &= ~bits;
  }
  /* AN ARM WITH A HOLE IN IT: it hangs, nobody's (hang 1); then the other hand has got hold
     of it over the place and carries it in against his belly (hang 0). */
  function armHeld(ch, D, sg, k, hang, lz) {
    const W = sg > 0 ? WL : WR, P = sg > 0 ? PL : PR;
    _t.set(sg * (D.shX + 0.08), D.shY - (D.l1 + D.l2) * 0.96, 0.02 + 0.20 * (lz || 0));
    _t2.set(sg * 0.06, D.hipY + 0.40, D.torsoD * 0.5 + 0.10); _t2.lerp(_t, hang); W.lerp(_t2, k);
    P.lerp(_t.set(sg * (0.9 - 0.65 * hang), -0.5 + 0.3 * hang, -0.3 - 0.7 * hang), k);
    S._ahK = S._ah === sg ? Math.max(S._ahK, k) : k; S._ah = sg; S.hL *= 1 - k; S.hR *= 1 - k;
  }
  // ...the other hand, once the hurt arm is where it is going: round it, over the hole
  function holdOn(ch, D, b) {
    const sg = S._ah, H = ch.hole && ch.hole.arm === sg ? ch.hole : null, arm = sg > 0 ? ch.parts.la : ch.parts.ra, n = H && H.low ? arm.userData.low : arm;
    if (!n) return;
    _t.set(0, H ? H.y : -D.l1 * 0.6, 0); n.updateWorldMatrix(true, false); n.localToWorld(_t); b.worldToLocal(_t);
    // (round the front of his own chest: the elbow leads, and nothing goes through him)
    _t.x -= sg * 0.12; _t.z = Math.max(_t.z + 0.085, D.torsoD * 0.5 + 0.05);
    (sg > 0 ? WR : WL).lerp(_t, S._ahK); (sg > 0 ? PR : PL).lerp(_t2.set(-sg * 0.35, -0.7, 1), S._ahK);
  }
  // his hand closes round a limb of his own (n: the joint it hangs on; y: how far down it;
  // nx nz: which way the back of the hand looks in f's frame, and the fingers go off to the ox side of that)
  function clamped(ch, n, y, z, arm, k, f, ox, nx, nz) {
    const CA = CBZ.charArmTo;
    if (!CA || !CA.plant || k < 0.02) return false;
    _pp.set(0, y, z); n.localToWorld(_pp);
    _pn.set(nx, 0, nz).normalize(); _pf.set(ox * _pn.z, 0.12, -ox * _pn.x).normalize();
    _pn.transformDirection(f.matrixWorld); _pf.transformDirection(f.matrixWorld);
    CA.plant(ch, _pp, arm, _pn, _pf, k, "hold58");
    ch._press |= arm === "l" ? 1 : 2;
    return true;
  }
  /* SHOT THROUGH THE LEG, down on that knee: the hand of that side clamped on the hole in
     it, the other on top or on the knee in front of him. */
  function legHeld(ch, f, mdt) {
    const H = ch.hole, on = f.variant === "kneel" && H && H.leg && !f.dead && !ch.cuffed && f.phase !== "getup";
    f.lgK = damp(f.lgK || 0, on && (f.phase === "down" || f.t > 0.2) ? 1 : 0, 9, mdt);
    if (f.lgK < 0.02) { if (ch._press) letGo(ch, 3); return; }
    if (!H || !H.leg) return;
    const D = dims(ch), sg = H.leg, leg = sg > 0 ? ch.parts.rl : ch.parts.ll, n = H.low ? leg.userData.low : leg, k = f.lgK, b = ch.body;
    if (!n) return;
    b.rotation.x += 0.20 * k; b.rotation.z -= sg * 0.16 * k; if (ch.neck) ch.neck.rotation.x += 0.10 * k;
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);          // (the shoulders are where they will be drawn before the hands are laid on anything)
    b.updateWorldMatrix(true, false); n.updateWorldMatrix(true, false);
    const y = H.low ? -0.10 : H.y, second = (H.n & 1) === 0;
    if (sg > 0 || !rightFull(ch)) clamped(ch, n, y, 0.01, sg > 0 ? "l" : "r", k, n, -sg, sg * 0.5, 1);
    if (sg < 0 || !rightFull(ch)) {
      if (second) clamped(ch, n, y + 0.12, 0.02, sg > 0 ? "r" : "l", k, n, sg, -sg * 0.2, 1);
      else {
        // braced on the knee that is up
        const o = sg > 0 ? ch.parts.ll : ch.parts.rl, lo = o.userData.low;
        if (lo && CBZ.charArmTo && CBZ.charArmTo.plant) {
          lo.updateWorldMatrix(true, false); _pp.set(0, 0.01, D.legW * 0.42); lo.localToWorld(_pp);
          _pn.set(0, 0.8, 0.6).transformDirection(b.matrixWorld); _pf.set(-sg * -0.15, -0.5, 1).normalize().transformDirection(b.matrixWorld);
          CBZ.charArmTo.plant(ch, _pp, sg > 0 ? "r" : "l", _pn, _pf, k); ch._press |= sg > 0 ? 2 : 1;
        }
      }
    }
  }
  /* HE HOLDS WHERE IT HURT. ch.clutchT (s) and ch.clutchZ ("hole": where a round or a blade
     went in, ch.hole; "face" | "gut" | "l" | "r": the side of the ribs), written by whoever
     hurt him; clutchW: how much of it shows on a man who is still in the fight (0.5).
     Doubled over it, his knees going every few breaths; when the worst is past he keeps one
     hand on it for as long as it bleeds (ch._hurt). */
  function clutch(ch, D, k, passive, mv, mdt) {
    const U = ch._clU == null ? 1 : ch._clU, H = ch.hole, z = ch.clutchZ || (ch._hurt && H && !H.leg ? "hole" : "gut"), u = (passive ? k : k * (ch.clutchW || 0.5)) * U, sw = Math.sin((ch.breath || 0) * 3.4);
    if (z === "hole" && H) {
      const sag = Math.pow(Math.max(0, Math.sin((ch.breath || 0) * 0.9 + (ch.phase || 0))), 6) * (1 - mv);
      const free = passive && !(ch.hitReact && ch.hitReact.on);
      if (H.arm) {
        const c = ch.clutchT > 0 || !passive ? k * Math.min(1, U * 1.2) : k * U;
        S.bx += 0.12 * u; S.bz -= H.arm * 0.10 * u; S.dl += (0.03 + 0.06 * sag) * u; S.nx += 0.16 * u; S.ny += H.arm * 0.2 * u;
        if (passive) S.armK = Math.max(S.armK, c);
        armHeld(ch, D, H.arm, c, 0, 0);
        return;
      }
      const low = 1 - sstep(0.30, 0.68, (H.y - D.hipY) / (D.shY - D.hipY)), sx = clamp(H.x / (D.torsoW * 0.46), -1, 1);
      S.bx += (0.17 + 0.30 * low + 0.03 * sw) * u * (1 - 0.4 * mv); S.bz -= sx * 0.20 * u; S.by -= sx * 0.07 * u;
      S.dl += (0.03 + 0.04 * low + 0.07 * sag) * u; S.mZ -= 0.05 * low * u; S.nx += (0.10 + 0.14 * low + 0.10 * sag) * u;
      S.mX += 0.03 * Math.sin((ch.breath || 0) * 1.3) * u;
      S.upL += 0.03 * u; S.upR += 0.03 * u;
      // both hands while it is all there is; then one, and the other is his own again
      const L1 = handFirst(ch, sx), k2 = passive ? k * sstep(0.62, 0.92, U) * (1 - 0.9 * mv) * (rightFull(ch) ? 0 : 1) : 0;
      ch._clO = damp(ch._clO == null ? 1 : ch._clO, free ? k2 : 1, 7, mdt);
      toHole(ch, D, H, L1 ? k : k2, L1 ? k2 : k);
      if (passive) { S.armK = Math.max(S.armK, k); if (free) { if (L1) S.aR = Math.min(1, ch._clO / Math.max(0.01, S.armK)); else S.aL = Math.min(1, ch._clO / Math.max(0.01, S.armK)); } }
      return;
    }
    if (z === "face") {
      S.bx += (0.24 + 0.03 * sw) * u; S.nx += 0.34 * u; S.dl += 0.05 * u;
      const s = ch.clutchS < 0 ? -1 : 1, W = s > 0 ? WL : WR, O = s > 0 ? WR : WL, P = s > 0 ? PL : PR, Q = s > 0 ? PR : PL;
      _t.set(s * 0.05, D.chinY + 0.05, D.faceZ + 0.06); W.lerp(_t, u); P.lerp(_t2.set(s * 0.6, -1, 0.1), u);
      _t.set(-s * 0.16, D.shY - 0.42, 0.36); O.lerp(_t, 0.8 * u); Q.lerp(_t2.set(-s * 0.7, -1, -0.2), u);
      G0L.lerp(WL, u); G0R.lerp(WR, u);                            // (they go with the face)
      if (passive) S.hL = S.hR = 0;
    } else {
      const s = z === "l" ? 1 : z === "r" ? -1 : 0;
      S.bx += (0.40 + 0.04 * sw) * u; S.bz -= s * 0.22 * u; S.dl += 0.07 * u; S.mZ -= 0.05 * u; S.nx += 0.20 * u;
      // (both hands; or, if he is still in it, the one on that side and the other stays up)
      const uL = passive || s >= 0 ? k : 0, uR = passive || s < 0 ? k : 0;
      _t.set(-0.03 + s * 0.13, D.hipY + 0.34, D.torsoD * 0.5 + 0.06); WL.lerp(_t, uL);
      _t.set(0.02 + s * 0.10, D.hipY + 0.24, D.torsoD * 0.5 + 0.07); WR.lerp(_t, uR);
      PL.lerp(_t2.set(0.9, -0.5, -0.2), uL); PR.lerp(_t2.set(-0.9, -0.5, -0.2), uR);
      S.hL *= 1 - uL; S.hR *= 1 - uR;
    }
    if (passive) S.armK = Math.max(S.armK, u);
  }
  function legacyStagger(ch, D) {
    const sd = ch.staggerDur || 0.55;
    const sk = clamp01(ch.staggerT / sd);                          // 1 at impact → 0
    const wob = Math.sin((1 - sk) * 18) * sk;
    S.bx += -(0.40 * sk * sk + 0.08 * wob);
    S.by += wob * 0.18; S.bz += wob * 0.12;
    S.dl += 0.06 * sk;
    _t.set(0.40, D.shY - 0.32, 0.22); WL.lerp(_t, 0.6 * sk);
    _t.x = -0.40; WR.lerp(_t, 0.6 * sk);
    S.hL *= 1 - 0.6 * sk; S.hR *= 1 - 0.6 * sk;
  }
  // a hit's time response: ~instant rise, springy decay (peaks ~1 at `rise`)
  function impulse(t, rise, decay) {
    if (t <= 0) return 0;
    if (t < rise) return t / rise;
    const u = t - rise;
    return Math.exp(-u * decay) * Math.cos(u * 7);
  }
  MP.impulse = impulse;

  /* ---- FOOTWORK: ch.footStep = { on, t, dur, x, z, lead } — (x, z) is the
     ROOT displacement in rig units (group frame); `lead` ("L"|"R") is the
     foot that moves first. The root travels on stepRoot(p); verbs_strike.js
     moves the actor by the same curve, so the feet land where the body goes. */
  function stepRootOf(p) { return sstep(0.08, 0.85, p); }
  MP.stepRoot = function (ch) {
    const fs = ch && ch.footStep;
    if (!fs) return 1;
    if (fs.plank) return ch.fall && ch.fall.on ? ch.fall.trav : 1;      // (a stiff man goes over his heels: shocked())
    return stepRootOf(clamp01(fs.t / fs.dur));
  };
  MP.startStep = function (ch, x, z, dur, lead) {
    let fs = ch.footStep;
    if (!fs) fs = ch.footStep = { on: false, t: 0, dur: 0.4, x: 0, z: 0, lead: "L" };
    fs.on = true; fs.t = 0; fs.dur = dur || 0.4; fs.x = x; fs.z = z; fs.lead = lead || "L";
    fs.world = false; fs.wx = 0; fs.wz = 0; fs.plank = false;
    return fs;
  };

  /* ============================================================
     FALLS AND GET-UPS — keyframed, in the rig.
     A key is a whole-body pose:
       h      hip height above the floor (rig units) → the model drop
       mZ     hips fore/aft
       bx by bz  torso; nx ny nz  neck
       L R    legs: { f: ankle fore/aft from the hip, lift: ankle height, z: splay }
              (solved to thigh/knee angles per rig by a planar two-bone IK)
       aL aR  arms: [shoulder x, shoulder z (+ = out), elbow]
     Keys are authored for the LEFT side; `side` -1 mirrors them.
     ============================================================ */
  const KEYS = {
    // (lift on a buckling leg is the HEEL coming up: an ankle folds 20 degrees,
    //  a knee driven further forward than that takes him up onto his toes)
    // ---- falling backward ----
    buckle:  { h: 0.66, mZ: -0.02, bx: 0.18, by: 0, bz: 0.04, nx: 0.42, ny: 0.10, nz: 0.05,
               L: { f: 0.16, lift: 0.05, z: 0.05 }, R: { f: 0.02, lift: 0.09, z: -0.02 }, aL: [-0.10, 0.18, -0.40], aR: [-0.05, 0.14, -0.35] },
    seat:    { h: 0.20, mZ: -0.10, bx: -0.34, by: 0, bz: 0.08, nx: 0.30, ny: 0.12, nz: 0.05,
               L: { f: 0.62, lift: 0.04, z: 0.10 }, R: { f: 0.50, lift: 0.02, z: 0.02 }, aL: [0.10, 0.36, -0.30], aR: [0.18, 0.30, -0.28] },
    seatBrace: { h: 0.20, mZ: -0.10, bx: -0.42, by: 0, bz: 0.06, nx: 0.18, ny: 0.05, nz: 0.02,
               L: { f: 0.60, lift: 0.04, z: 0.10 }, R: { f: 0.50, lift: 0.02, z: 0.02 }, aL: [0.95, 0.30, -0.10], aR: [0.90, 0.26, -0.12] },
    // on his back the head is deeper than the chest, so the chin comes forward
    // to rest the skull on the floor; the arms lie out on the ground (+x = toward it).
    // The legs slide out flat: nothing holds a knee up in a man who is out (the
    // limp pass leaves one up now and then). Both used to stay propped, always.
    lieBack: { h: 0.27, mZ: -0.16, bx: -1.50, by: 0, bz: 0.06, nx: 0.38, ny: 0.40, nz: 0.10,
               L: { f: 0.92, lift: 0.0, z: 0.16 }, R: { f: 0.89, lift: 0.0, z: 0.07 }, aL: [0.22, 0.95, -0.30], aR: [0.26, 0.60, -0.55] },
    // ---- falling forward (face down) ----
    buckleF: { h: 0.62, mZ: 0.04, bx: 0.40, by: 0, bz: 0.04, nx: 0.45, ny: 0.05, nz: 0.02,
               L: { f: 0.10, lift: 0.07, z: 0.04 }, R: { f: -0.02, lift: 0.11, z: -0.02 }, aL: [-0.05, 0.14, -0.30], aR: [-0.02, 0.12, -0.28] },
    knees:   { h: 0.55, mZ: 0.02, bx: 0.60, by: 0, bz: 0.05, nx: 0.35, ny: 0.10, nz: 0.02,
               L: { f: -0.42, lift: 0.07, z: 0.04 }, R: { f: -0.40, lift: 0.07, z: -0.02 }, aL: [-0.20, 0.20, -0.30], aR: [-0.15, 0.18, -0.30] },
    // face down the thighs lie on the floor (ankles a touch under hip height)
    // and the arms lie along the ground by the ribs (-x = toward it)
    lieFace: { h: 0.27, mZ: 0.10, bx: 1.50, by: 0, bz: 0.04, nx: -0.40, ny: 1.36, nz: 0.06,   // cheek on the floor (inside the neck's ~80 degree turn, CBZ.human.neckLimits)
               L: { f: -0.93, lift: 0.03, z: 0.12 }, R: { f: -0.93, lift: 0.035, z: -0.02 }, aL: [-0.10, 0.45, -0.15], aR: [-0.12, 0.30, -0.20] },
    lieFaceBrace: { h: 0.27, mZ: 0.10, bx: 1.45, by: 0, bz: 0.04, nx: -0.55, ny: 0.40, nz: 0.05,
               L: { f: -0.93, lift: 0.03, z: 0.12 }, R: { f: -0.93, lift: 0.035, z: -0.02 }, aL: [-0.10, 0.35, -0.25], aR: [-0.10, 0.35, -0.25] },
    // ---- getting up ----
    sitUp:   { h: 0.21, mZ: -0.08, bx: 0.24, by: 0.10, bz: -0.06, nx: 0.20, ny: 0.10, nz: 0,
               L: { f: 0.40, lift: 0.0, z: 0.08 }, R: { f: 0.72, lift: 0.03, z: 0.04 }, aL: [-0.55, 0.10, -0.95], aR: [0.70, 0.40, -0.12] },
    // knees drawn up under him, one hand planted behind, turning onto that side
    tuck:    { h: 0.24, mZ: -0.02, bx: 0.36, by: 0.26, bz: -0.10, nx: 0.25, ny: 0.20, nz: 0,
               L: { f: 0.30, lift: 0, z: 0.10 }, R: { f: 0.12, lift: 0, z: 0.04 }, aL: [-0.40, 0.15, -1.00], aR: [0.55, 0.45, -0.10] },
    pushUp:  { h: 0.52, mZ: 0.06, bx: 0.95, by: 0, bz: 0, nx: -0.10, ny: 0, nz: 0,
               L: { f: -0.44, lift: 0.07, z: 0.04 }, R: { f: -0.44, lift: 0.07, z: -0.02 }, aL: [-0.95, 0.12, -0.10], aR: [-0.95, 0.12, -0.10] },
    // the leg he will stand on, on its way through from behind him: the foot is
    // picked up and passes under the hip (it was dragged through the floor)
    stepUp:  { h: 0.58, mZ: 0.05, bx: 0.72, by: -0.06, bz: 0, nx: -0.05, ny: 0.05, nz: 0,
               L: { f: 0.04, lift: 0.17, z: 0.07 }, R: { f: -0.42, lift: 0.07, z: -0.02 }, aL: [-0.90, 0.12, -0.35], aR: [-0.85, 0.12, -0.10] },
    kneel:   { h: 0.58, mZ: 0.02, bx: 0.30, by: -0.12, bz: 0, nx: 0.08, ny: 0.10, nz: 0,
               L: { f: 0.40, lift: 0, z: 0.06 }, R: { f: -0.40, lift: 0.07, z: -0.02 }, aL: [-0.65, 0.05, -1.05], aR: [-0.08, 0.14, -0.35] },
    rise:    { h: 0.80, mZ: 0.02, bx: 0.26, by: -0.10, bz: 0, nx: 0.10, ny: 0.05, nz: 0,
               L: { f: 0.26, lift: 0, z: 0.04 }, R: { f: -0.22, lift: 0.03, z: -0.02 }, aL: [-0.55, 0.05, -1.60], aR: [-0.45, -0.05, -1.80] },
    // ---- the liver: folds onto the hurt side, drops to that knee ----
    liverFold: { h: 0.80, mZ: -0.04, bx: 0.52, by: 0.18, bz: -0.30, nx: 0.30, ny: -0.10, nz: -0.10,
               L: { f: -0.10, lift: 0, z: -0.02 }, R: { f: 0.14, lift: 0, z: 0.02 }, aL: [-0.10, 0.30, -0.60], aR: [-0.70, -0.20, -1.60] },
    liverKneel: { h: 0.58, mZ: 0.02, bx: 0.48, by: 0.20, bz: -0.20, nx: 0.35, ny: -0.10, nz: -0.08,
               L: { f: -0.40, lift: 0.07, z: -0.02 }, R: { f: 0.40, lift: 0, z: 0.06 }, aL: [-0.55, 0.05, -0.90], aR: [-0.55, -0.25, -1.65] },
    // ---- shot through the RIGHT leg (mirrored for the left): that knee
    //      gives, he drops onto it, the good foot planted in front, the
    //      right hand clamped on the thigh and the left braced on the knee ----
    legGive:  { h: 0.74, mZ: -0.02, bx: 0.20, by: 0, bz: 0.10, nx: 0.30, ny: 0, nz: 0.04,
               L: { f: 0.12, lift: 0, z: 0.05 }, R: { f: -0.18, lift: 0.06, z: -0.02 }, aL: [-0.25, 0.25, -0.40], aR: [-0.30, 0.10, -0.70] },
    shotKneel: { h: 0.56, mZ: 0.02, bx: 0.26, by: 0, bz: 0.08, nx: 0.32, ny: 0, nz: 0.04,
               L: { f: 0.46, lift: 0, z: 0.07 }, R: { f: -0.44, lift: 0.08, z: -0.02 }, aL: [-0.55, 0.08, -0.55], aR: [-0.30, 0.06, -0.85] },
    // ---- THE LEGS GO AT ONCE (a head shot, the spine): no buckle, no step.
    //      Both knees fold together and the hips drop almost straight down
    //      under him, the torso still upright and the head already gone
    //      forward; the arms are just hanging. From here he topples. ----
    crumple: { h: 0.50, mZ: -0.02, bx: 0.22, by: 0, bz: 0.06, nx: 0.62, ny: 0.08, nz: 0.10,
               L: { f: 0.10, lift: 0.13, z: 0.08 }, R: { f: -0.06, lift: 0.16, z: 0.02 }, aL: [0.05, 0.10, -0.15], aR: [0.08, 0.06, -0.20] },
    // ---- FOLDED OVER IT (a heavy round through the chest or the gut): the
    //      trunk doubles over the hole while the knees give, before he sits ----
    foldGut: { h: 0.60, mZ: -0.08, bx: 0.62, by: 0.04, bz: 0.05, nx: 0.40, ny: 0.05, nz: 0.04,
               L: { f: 0.20, lift: 0.06, z: 0.06 }, R: { f: 0.06, lift: 0.10, z: -0.02 }, aL: [-0.34, -0.16, -1.85], aR: [-0.28, -0.18, -1.95] },
    // ---- SAT DEAD AGAINST THE WALL HE WAS SHOT IN FRONT OF: hips on the
    //      floor, back on the wall, chin on the chest, legs out, one knee up a
    //      little, the hands in the lap and on the floor beside him ----
    seatWall: { h: 0.20, mZ: -0.12, bx: -0.30, by: 0.04, bz: 0.12, nx: 0.62, ny: 0.22, nz: 0.18,
               L: { f: 0.78, lift: 0.04, z: 0.14 }, R: { f: 0.58, lift: 0.10, z: 0.04 }, aL: [0.20, 0.32, -0.25], aR: [-0.25, 0.12, -0.70] },
    // ---- KNOCKED OUT ON HIS FEET. A fist does not take the legs, it takes the
    //      head, and the body follows it. Off a hook (here from his right, the head
    //      thrown to his LEFT; mirrored) he turns after his chin, the knees go out
    //      of line and he drops over that shoulder. Off a straight he goes over
    //      backward in one piece, the legs still locked, the arms stiff in front of him ----
    spunHead: { h: 0.90, mZ: 0.0, bx: -0.04, by: 0.46, bz: -0.16, nx: -0.16, ny: 1.22, nz: -0.26,
               L: { f: 0.05, lift: 0, z: 0.05 }, R: { f: -0.08, lift: 0.03, z: 0.0 }, aL: [0.25, 0.34, -0.30], aR: [-0.42, 0.10, -0.45] },
    spunGo:  { h: 0.66, mZ: -0.02, bx: 0.02, by: 0.80, bz: -0.50, nx: 0.20, ny: 1.0, nz: -0.34,
               L: { f: 0.14, lift: 0.03, z: 0.10 }, R: { f: -0.16, lift: 0.14, z: 0.04 }, aL: [0.50, 0.62, -0.20], aR: [-0.40, 0.16, -0.30] },
    spunSide: { h: 0.32, mZ: -0.08, bx: -0.62, by: 0.62, bz: -0.62, nx: 0.10, ny: 0.8, nz: -0.30,
               L: { f: 0.52, lift: 0.05, z: 0.14 }, R: { f: 0.36, lift: 0.10, z: 0.05 }, aL: [0.35, 0.95, -0.25], aR: [-0.20, 0.35, -0.40] },
    stiffHead: { h: 0.92, mZ: -0.02, bx: -0.14, by: 0.04, bz: 0.03, nx: -0.72, ny: 0.10, nz: 0.04,
               L: { f: 0.06, lift: 0, z: 0.05 }, R: { f: -0.03, lift: 0, z: 0.0 }, aL: [-0.30, 0.30, -0.70], aR: [-0.22, 0.26, -0.80] },
    stiffLean: { h: 0.80, mZ: -0.30, bx: -0.56, by: 0.06, bz: 0.05, nx: -0.36, ny: 0.14, nz: 0.06,
               L: { f: 0.50, lift: 0.01, z: 0.07 }, R: { f: 0.42, lift: 0.0, z: 0.02 }, aL: [-0.75, 0.40, -0.95], aR: [-0.62, 0.34, -1.10] },
    stiffLow: { h: 0.44, mZ: -0.34, bx: -1.10, by: 0.06, bz: 0.06, nx: 0.10, ny: 0.22, nz: 0.08,
               L: { f: 0.84, lift: 0.04, z: 0.10 }, R: { f: 0.80, lift: 0.02, z: 0.04 }, aL: [-0.70, 0.55, -0.80], aR: [-0.55, 0.45, -0.95] },
    // ---- SAT DOWN HURT, AWAKE: he has let himself down against a wall, one
    //      hand on the floor, the good leg out, the shot one (the RIGHT; mirrored)
    //      drawn up with a hand clamped on it. His head is up: he is looking who comes ----
    seatHurt: { h: 0.20, mZ: -0.12, bx: -0.16, by: 0.03, bz: 0.05, nx: 0.16, ny: 0.16, nz: 0.05,
               L: { f: 0.84, lift: 0.03, z: 0.12 }, R: { f: 0.50, lift: 0.0, z: 0.02 }, aL: [0.34, 0.34, -0.12], aR: [-0.62, 0.0, -0.42] },
  };
  // the sequences: [key, t_end] — the first segment blends from whatever the
  // body was doing, the last hands back to it (weight → 0)
  const SEQ = {
    back:     [["buckle", 0.20], ["seat", 0.42], ["lieBack", 0.72]],
    backC:    [["buckle", 0.18], ["seatBrace", 0.42], ["lieBack", 0.74]],     // conscious: hands go back and catch
    face:     [["buckleF", 0.20], ["knees", 0.40], ["lieFace", 0.66]],
    faceC:    [["buckleF", 0.18], ["knees", 0.38], ["lieFaceBrace", 0.62]],
    liver:    [["liverFold", 0.55], ["liverKneel", 0.85]],
    upBack:   [["sitUp", 0.40], ["tuck", 0.75], ["kneel", 1.15], ["rise", 1.45], [null, 1.75]],
    upFace:   [["pushUp", 0.45], ["stepUp", 0.72], ["kneel", 0.98], ["rise", 1.30], [null, 1.60]],
    upKneel:  [["rise", 0.40], [null, 0.72]],
    kneel:    [["legGive", 0.14], ["shotKneel", 0.36]],
    // the styled deaths (STYLES below picks one for a variant)
    // (nothing falls faster than falling: hips from 0.87 m to the floor are a
    //  quarter of a second at this game's gravity. It was a tenth.)
    dropBack: [["crumple", 0.23], ["seat", 0.40], ["lieBack", 0.68]],
    dropFace: [["crumple", 0.23], ["knees", 0.36], ["lieFace", 0.62]],
    foldBack: [["foldGut", 0.26], ["seat", 0.52], ["lieBack", 0.86]],
    wallBack: [["buckle", 0.20], ["seat", 0.46], ["seatWall", 0.66]],
    sitHurt:  [["legGive", 0.45], ["seat", 1.15], ["seatHurt", 1.60]],     // (nobody drops him: he lets himself down)
    spunBack: [["spunHead", 0.10], ["spunGo", 0.36], ["spunSide", 0.58], ["lieBack", 0.80]],
    stiffBack: [["stiffHead", 0.09], ["stiffLean", 0.42], ["stiffLow", 0.62], ["lieBack", 0.76]],
    tipBack:  [["seat", 0.26], ["lieBack", 0.58]],                          // off one knee, over backward
    legBack:  [["legGive", 0.17], ["seat", 0.46], ["lieBack", 0.77]],
    legFace:  [["legGive", 0.17], ["knees", 0.38], ["lieFace", 0.65]],
    // the taser: no keys on the way (shocked() below poses it), only how long it takes and what he comes to lie in
    shockBack: [["lieBack", 1.18]],
    shockFace: [["lieFaceBrace", 1.18]],
  };
  /* HOW he died picks how he goes down (systems/bodyfall.js chooses): `drop`
     the legs go at once (head), `fold` doubled over a heavy round in the
     trunk, `leg` the shot leg gives and he goes over it with a hand on it,
     `wall` sat down against the wall behind him. A style has a
     sequence per variant (a variant it does not list falls the plain way)
     and may lie in its own last key. */
  const STYLES = {
    drop: { back: "dropBack", face: "dropFace" },
    fold: { back: "foldBack" },
    leg: { back: "legBack", face: "legFace" },
    wall: { back: "wallBack", lie: "seatWall" },
    hurt: { back: "sitHurt", lie: "seatHurt" },
    spun: { back: "spunBack" },
    stiff: { back: "stiffBack" },
    tip: { back: "tipBack" },
    tased: { back: "shockBack", face: "shockFace" },
  };
  function seqName(f, FR) {
    const st = f.style && STYLES[f.style];
    const n = st && st[f.variant === "face" ? "face" : "back"];
    if (n && (f.variant === "back" || f.variant === "face")) return n;
    return f.ko ? FR.fall : FR.fallC;
  }
  function lieName(f, FR) {
    const st = f.style && STYLES[f.style];
    if (st && st.lie && st[f.variant === "face" ? "face" : "back"]) return st.lie;
    return f.ko ? FR.lie : FR.lieC;
  }
  /* one row per way of going down: its fall (KO'd / conscious), the key it
     lies (or kneels) in, how it gets up, and a beat before anything moves */
  const FALLS = {
    back:  { fall: "back", fallC: "backC", lie: "lieBack", lieC: "lieBack", up: "upBack", getup: "roll", delay: 0 },
    face:  { fall: "face", fallC: "faceC", lie: "lieFace", lieC: "lieFaceBrace", up: "upFace", getup: "push", delay: 0 },
    liver: { fall: "liver", fallC: "liver", lie: "liverKneel", lieC: "liverKneel", up: "upKneel", getup: "knee", delay: 0.22 },
    kneel: { fall: "kneel", fallC: "kneel", lie: "shotKneel", lieC: "shotKneel", up: "upKneel", getup: "knee", delay: 0 },
  };
  function fallRow(variant) { return FALLS[variant] || FALLS.back; }
  const CH = 20;   // resolved channel count
  // resolved key: [dl, mZ, bx, by, bz, nx, ny, nz, LLx, LLz, LLk, RLx, RLz, RLk, LAx, LAz, LAe, RAx, RAz, RAe]
  /* A BODY LIES ON ITS OWN BACK. The lying keys had one hip height for everybody, off the old block bodies; a real one is not that
     thick, and every man on the floor hung a hand's breadth over it. How thick he is there, measured on him (his back, or his
     front, along the line he lies in); the leg from that hip lies flat too, and need not hang down from it. */
  function lieH(ch, D, face) {
    const k = face ? "lieF" : "lieB"; if (D[k]) return D[k];
    const fn = face ? ch.torsoFrontZ : ch.torsoBackZ, T = ch.torsoShape; if (!fn || !T) return 0.27;
    let h = 0; const tilt = Math.cos(1.5), P = ch.profile || {}, W = (P.torsoW || 0.48) / 2;
    for (let i = 0; i <= 8; i++) { const y = T.base + (T.yN - T.base) * i / 8 * 0.94; for (const x of [0, 0.4, -0.4]) { const z = Math.abs(fn(x * W, y)); if (isFinite(z)) h = Math.max(h, z - (y - D.hipY) * tilt); } }
    return D[k] = h > 0.06 ? Math.min(0.27, h + (face ? 0.014 : 0.022)) : 0.27;
  }
  function legAngles(D, h, spec, out, o) {
    const v = Math.max(h < 0.262 ? -0.09 : 0.05, h - D.footY - spec.lift), f = spec.f;
    const d = clamp(Math.hypot(v, f), 0.16, (D.g1 + D.g2) * 0.999);
    const kn = Math.acos(clamp((d * d - D.g1 * D.g1 - D.g2 * D.g2) / (2 * D.g1 * D.g2), -1, 1));
    const a = Math.acos(clamp((D.g1 * D.g1 + d * d - D.g2 * D.g2) / (2 * D.g1 * d), -1, 1));
    const phi = Math.atan2(f, v);
    out[o] = -(phi + a); out[o + 1] = spec.z; out[o + 2] = kn;
  }
  /* THE KEYS ARE AUTHORED ON A 0.93 u LEG (thigh + shin): a foot "0.93
     behind" or a kneel "0.55 up" is a leg length, so it scales with this
     body's leg (character.js's real-proportions pass made the adult's 1.12).
     A lying key's hip height (<= 0.35, the body's own thickness) does not. */
  const KEY_LEG = 0.93;
  function legKey(spec, k) { return k === 1 ? spec : { f: spec.f * k, lift: spec.lift, z: spec.z }; }
  function resolveKey(D, key, ch) {
    const r = new Float32Array(CH);
    const k = (D.g1 + D.g2) / KEY_LEG;
    const h = key.h > 0.35 ? D.footY + (key.h - D.footY) * k : key.h === 0.27 ? lieH(ch, D, key.bx > 0) : key.h;
    r[0] = D.hipY - h; r[1] = key.mZ; r[2] = key.bx; r[3] = key.by; r[4] = key.bz;
    r[5] = key.nx; r[6] = key.ny; r[7] = key.nz;
    legAngles(D, h, legKey(key.L, k), r, 8);
    legAngles(D, h, legKey(key.R, k), r, 11);
    r[14] = key.aL[0]; r[15] = key.aL[1]; r[16] = key.aL[2];
    r[17] = key.aR[0]; r[18] = key.aR[1]; r[19] = key.aR[2];
    return r;
  }
  function keysOf(ch) {
    const D = dims(ch);
    if (!D.keys) {
      D.keys = {};
      for (const n in KEYS) D.keys[n] = resolveKey(D, KEYS[n], ch);
    }
    return D.keys;
  }
  MP.keyPose = function (ch, name) { return keysOf(ch)[name] || null; };

  const CUR = new Float32Array(CH), OUT = new Float32Array(CH), MIR = new Float32Array(CH);
  function readCur(ch, out) {
    const s = dims(ch).scale;
    out[0] = -(ch._mMy || 0) / s; out[1] = (ch._mMz || 0) / s;
    const b = ch.body.rotation;
    out[2] = b.x; out[3] = b.y; out[4] = b.z;
    const n = ch.neck ? ch.neck.rotation : null;
    out[5] = n ? n.x : 0; out[6] = n ? n.y : 0; out[7] = n ? n.z : 0;
    const P = ch.parts, L = ch.low || {};
    out[8] = P.rl.rotation.x; out[9] = P.rl.rotation.z; out[10] = L.rl ? L.rl.rotation.x : 0;
    out[11] = P.ll.rotation.x; out[12] = P.ll.rotation.z; out[13] = L.ll ? L.ll.rotation.x : 0;
    out[14] = P.la.rotation.x; out[15] = P.la.rotation.z; out[16] = L.la ? L.la.rotation.x : 0;
    out[17] = P.ra.rotation.x; out[18] = -P.ra.rotation.z; out[19] = L.ra ? L.ra.rotation.x : 0;
  }
  // keys store the RIGHT-side arm/leg abduction as "+ = out"; the rig's right
  // limbs abduct with negative z (and the left leg is parts.rl, the right ll)
  function mirrorInto(src, side, out) {
    if (side >= 0) { for (let i = 0; i < CH; i++) out[i] = src[i]; return out; }
    out[0] = src[0]; out[1] = src[1]; out[2] = src[2]; out[3] = -src[3]; out[4] = -src[4];
    out[5] = src[5]; out[6] = -src[6]; out[7] = -src[7];
    out[8] = src[11]; out[9] = src[12]; out[10] = src[13];
    out[11] = src[8]; out[12] = src[9]; out[13] = src[10];
    out[14] = src[17]; out[15] = src[18]; out[16] = src[19];
    out[17] = src[14]; out[18] = src[15]; out[19] = src[16];
    return out;
  }
  const KA = new Float32Array(CH), KB = new Float32Array(CH);
  function writePose(ch, v, w) {
    // model (w < 1 only as he lets go of a get-up, and standing is an offset of
    // none: blended from where it was last frame it never let go, and he rose
    // the last hand's breadth in a single frame)
    setModel(ch, v[0] * w, v[1] * w, (ch._mMx || 0) / dims(ch).scale * (1 - w), (ch._mMr || 0) * (1 - w));
    const b = ch.body.rotation;
    b.x = lerp(b.x, v[2], w); b.y = lerp(b.y, v[3], w); b.z = lerp(b.z, v[4], w);
    if (ch.neck) { const n = ch.neck.rotation; n.x = lerp(n.x, v[5], w); n.y = lerp(n.y, v[6], w); n.z = lerp(n.z, v[7], w); }
    const P = ch.parts, L = ch.low || {};
    limb(P.rl, L.rl, v[8], v[9], v[10], w, false);
    limb(P.ll, L.ll, v[11], -v[12], v[13], w, false);
    limb(P.la, L.la, v[14], v[15], v[16], w, true);
    limb(P.ra, L.ra, v[17], -v[18], v[19], w, true);
    if (w > 0.5) { P.la.position.z = lerp(P.la.position.z, 0, w); P.ra.position.z = lerp(P.ra.position.z, 0, w); }
  }
  function limb(part, low, x, z, j, w, arm) {
    if (!part) return;
    const r = part.rotation;
    r.set(lerp(r.x, x, w), r.y * (1 - w), lerp(r.z, z, w));
    part.scale.y = lerp(part.scale.y, 1, w);
    if (low) {
      const lr = low.rotation;
      lr.set(lerp(lr.x, arm ? Math.min(0, j) : Math.max(0, j), w), lr.y * (1 - w), lr.z * (1 - w));
    }
  }

  /* ch.fall = { on, t, dur, dirF (+1 backward / -1 forward), side (+1/-1),
                 phase "fall"|"down"|"getup", getup "roll"|"push"|"knee",
                 ko, variant "back"|"face"|"liver", hold, gt (getup clock) } */
  /* WHAT BLOW PUT HIM DOWN. The strike leaves it on the rig (verbs_strike.js
     resolveOn: ch._blow), whoever then decides that he falls (the fist itself,
     vitals, the prison, your own knockdown) asks here: which way he goes over,
     and to which side. Null: it was no blow to the head, or not just now. */
  const ROUND = { hook: 1, overhand: 1, elbow: 1, roundKick: 1, round: 1, bat: 1, swing: 1, slap: 1 };
  MP.blowFall = function (ch) {
    const b = ch && ch._blow;
    if (!b || !(CBZ.now - b.at < 260) || (b.zone !== "head" && b.zone !== "jaw")) return null;
    return ROUND[b.kind] ? { style: "spun", side: b.arm === "l" ? 1 : -1 } : { style: "stiff", side: b.arm === "l" ? -1 : 1 };
  };
  MP.startFall = function (ch, o) {
    if (ch._carry && CBZ.carry) CBZ.carry.spill(ch);
    // A second knockdown reuses the fall object. Discard the old request to rise.
    if (ch._searchTake) ch._searchTake.rise = null;
    o = o || {};
    let f = ch.fall;
    if (!f || typeof f !== "object") f = ch.fall = {};
    const variant = FALLS[o.variant] ? o.variant : ((o.dirF != null ? o.dirF : 1) < 0 ? "face" : "back");
    f.on = true; f.t = 0; f.gt = 0; f.variant = variant;
    f.dirF = variant === "face" ? -1 : 1;
    f.side = o.side < 0 ? -1 : 1;
    f.ko = o.ko !== false;
    f.dur = o.dur != null ? o.dur : 2.0;
    f.hold = !!o.hold;
    f.phase = "fall";
    f.getup = fallRow(variant).getup;
    // THE CLOCK RUNS ON THE ENERGY: a head shot drops a man in under half a
    // second, a man bleeding out sags down slowly (bodyfall.js picks it)
    f.rate = o.rate > 0 ? clamp(o.rate, 0.5, 2.2) : 1;
    f.style = STYLES[o.style] ? o.style : "";
    f.seed = Number.isFinite(o.seed) ? o.seed : Math.random() * 6.28;
    f.snap = false;                 // the first frame records where the fall starts from
    const bl = ch._blow;
    f.sore = bl && CBZ.now - bl.at < 500 ? bl.zone : null;      // (awake, that is what he holds)
    f.age = 0; f.ease = 0; f.trav = 0;
    f.ride = f.style === "tased" ? (o.ride > 0 ? o.ride : 3) : 0;      // s the current runs, from the darts landing
    if (f.aw) f.aw.t = f.aw.hand = f.aw.knee = 0;
    f.shown = null; f.from = null;
    const L = ch._limp;
    if (L) { L.init = false; L.sleep = false; }
    // the fall owns the whole body: every strike and reaction on it ends
    ch.punchT = 0; ch.kickT = 0; ch.blockT = 0; ch.dodgeT = 0;
    if (ch.hitReact) ch.hitReact.on = false;
    if (ch.footStep) ch.footStep.on = false;
    ch._mPnx = ch._mPny = 0;   // the fall writes the neck outright: nothing of the stance's to back out
    return f;
  };
  MP.getUp = function (ch) {
    const f = ch.fall;
    if (!f || !f.on) return false;
    if (f.phase === "getup") return true;
    if (ch._searchTake && !ch._searchTake.done && !f.dead) { ch._searchTake.rise = f; return true; }
    // up again before he was down: out of the pose he is drawn in, not the one he was falling to
    if (f.phase === "fall" && ch.group && window.CBZ.rigEase) window.CBZ.rigEase(ch, ch.group);
    f.hold = false;
    f.land0 = MP.landed(ch);
    f.phase = "getup"; f.gt = 0; f.from = null;
    return true;
  };
  /* HOW MUCH OF HIM THE FLOOR HAS, 0..1: it comes on over the last third of the
     fall, is all of him while he lies, and lets go in the first third of a
     second of the get-up, from as much as it had (up again half way down, it
     never had him). One answer for the crowd (bodyfall.js tick) and for you. */
  MP.landed = function (ch) {
    const f = ch.fall;
    if (!f || !f.on) return 0;
    if (f.phase === "down") return 1;
    if (f.phase === "getup") return (f.land0 == null ? 1 : f.land0) * Math.max(0, 1 - (f.gt || 0) / 0.35);
    const sq = SEQ[seqName(f, fallRow(f.variant))], k = f.t / sq[sq.length - 1][1];
    return clamp01((k - 0.62) / 0.38);
  };
  // the last beat of a get-up: he is on his feet, and that beat is a blend into
  // his own standing pose (so something has to be posing him standing)
  MP.standing = function (ch) {
    const f = ch.fall;
    if (!f || !f.on || f.phase !== "getup") return false;
    const up = SEQ[fallRow(f.variant).up];
    return up.length > 1 && f.gt >= up[up.length - 2][1];
  };
  // style / rate optional: the fall's length in SECONDS for that death
  MP.fallTimes = function (variant, style, rate) {
    const F = fallRow(variant), up = SEQ[F.up];
    const st = style && STYLES[style];
    const sn = st && st[variant === "face" ? "face" : "back"];
    const fall = (sn && (variant === "back" || variant === "face")) ? SEQ[sn] : SEQ[F.fall];
    return { fall: fall[fall.length - 1][1] / (rate > 0 ? rate : 1), getup: up[up.length - 1][1], delay: F.delay };
  };
  /* grav: a body with no muscle in it (out cold, dead) does not ease onto
     the floor, it lands: the last segment accelerates the whole way (u^2)
     and stops on the floor key. The stop is the impact the limp springs
     below feel; a conscious man's fall still eases in (he catches himself). */
  function seqSample(ch, seq, t, side, cur, out, grav) {
    const keys = keysOf(ch);
    let t0 = 0;
    for (let i = 0; i < seq.length; i++) {
      const t1 = seq[i][1];
      if (t <= t1 || i === seq.length - 1) {
        let u = sstep(t0, t1, t);
        if (grav && i === seq.length - 1 && i > 0) { const q = clamp01((t - t0) / (t1 - t0)); u = q * q; }
        const a = i === 0 ? cur : mirrorInto(keys[seq[i - 1][0]], side, KA);
        const bName = seq[i][0];
        const bk = bName ? mirrorInto(keys[bName], side, KB) : cur;
        for (let c = 0; c < CH; c++) out[c] = lerp(a[c], bk[c], u);
        return seq[i][0] ? 1 : 1 - u;
      }
      t0 = t1;
    }
    return 1;
  }

  /* ---- THE TASER: EVERY MUSCLE AT ONCE ------------------------------------
     It was an ordinary knockdown: the knees folded and he sat down on the air.
     A shocked man does the opposite. Nothing folds, because everything that
     could fold him and everything that could hold him up are pulling as hard as
     they can: the knees lock, the back arches, the fists come in to the ribs (or
     go down rigid at his sides, the darts in his back), and what stands there is
     a post. A post falls about its foot, slowly at first and then not slowly:
     lean = A0 * cosh(K t), which is what a falling post does. He cannot put a hand
     out. He lies as he stood, shaking nineteen times a second (the pulses of the
     thing), until the current stops; then it all goes out of him together, he
     breathes, a hand finds the darts, and he gets up when he can.
     The feet stay where they were: the root goes back by what the lean takes
     (MP.shockTravel metres, on f.trav), so nothing skates. */
  const SHOCK = { LOCK: 0.22, A0: 0.13, K: 3.3, END: 1.5, SOFT: 0.75, TOE: 0.24 };
  SHOCK.FALL = SHOCK.LOCK + Math.acosh(SHOCK.END / SHOCK.A0) / SHOCK.K;      // 1.18 s: SEQ.shockBack
  const SK = new Float32Array(CH);
  function shockLean(t) { return t <= SHOCK.LOCK ? SHOCK.A0 * sstep(0, SHOCK.LOCK, t) : Math.min(SHOCK.END, SHOCK.A0 * Math.cosh(SHOCK.K * (t - SHOCK.LOCK))); }
  function plank(ch, th, face, out) {
    const D = dims(ch), L = (D.g1 + D.g2) * 0.996, s = Math.sin(th), c = Math.cos(th);
    // (backward he goes over his heels; forward over his toes, the ankle rising off the floor with the sole behind it)
    const lift = face ? D.footY * (c - 1) + SHOCK.TOE * s : 0.10 * s;
    const h = (D.footY + L) * c + (lieH(ch, D, face) - (D.footY + L) * Math.cos(SHOCK.END)) * s, v = Math.max(-0.09, h - D.footY - lift), f = Math.sqrt(Math.max(0, L * L - v * v)) * (face ? -1 : 1);
    const q = s * s * s;
    out[0] = D.hipY - h; out[1] = (face ? 0.10 : -0.16) * s;
    out[2] = face ? th * (1.45 / SHOCK.END) - 0.05 * (1 - s) : -th;                      // (one line from the heels to the neck)
    out[3] = 0; out[4] = 0.03;
    out[5] = lerp(-0.34, face ? -0.42 : 0.30, q); out[6] = face ? 0.95 * q : 0.10; out[7] = 0.05;
    legAngles(D, h, { f: f, lift: lift, z: 0.05 }, out, 8); legAngles(D, h, { f: f * 0.998, lift: lift, z: 0.03 }, out, 11);
    if (face) { out[14] = 0.10 + 0.12 * q; out[15] = 0.13; out[16] = -0.34 + 0.16 * q; out[17] = 0.06 + 0.16 * q; out[18] = 0.16; out[19] = -0.24 + 0.08 * q; }      // rigid down his sides
    else { out[14] = -0.34; out[15] = 0.03; out[16] = -2.24; out[17] = -0.22; out[18] = 0.07; out[19] = -2.02; }        // the fists in at the ribs
    return f * dims(ch).scale;
  }
  // m his root goes over the ground while he goes down with his feet where they are
  MP.shockTravel = function (ch, variant) { const face = variant === "face", f = plank(ch, SHOCK.END, face, SK); return Math.abs(f + SK[1] * dims(ch).scale); };
  function shocked(ch, f, mdt, side, out) {
    const face = f.variant === "face", down = f.phase === "down", s0 = f.seed || 0;
    f.age += mdt;
    if (f.style0 !== f.variant) { f.style0 = f.variant; f.shockD = MP.shockTravel(ch, f.variant) || 1; }
    const lean = down ? SHOCK.END : shockLean(f.t), z = plank(ch, lean, face, SK);
    f.trav = down ? 1 : clamp01(Math.abs(z + SK[1] * dims(ch).scale) / f.shockD);
    // the current stops: it lets go of him over half a second
    const t = f.age, on = clamp01(t / 0.05) * (1 - sstep(f.ride, f.ride + 0.28, t));
    f.ease = f.dead ? 1 : sstep(f.ride, f.ride + SHOCK.SOFT, t);
    if (side < 0) mirrorInto(SK, side, out); else for (let c = 0; c < CH; c++) out[c] = SK[c];
    // nineteen pulses a second, and under them a slower heave that never repeats
    const p = Math.sin(t * 119.4) * on, h = Math.sin(t * 8.3 + s0) * Math.sin(t * 3.7 + s0 * 2.1) * on, g = down ? 1 : 0.7;
    out[2] += (0.014 * p + (face ? -0.05 : 0.05) * Math.max(0, h)) * g; out[3] += 0.035 * h * g; out[4] += 0.012 * p * g;
    out[5] += (0.045 * p - 0.10 * Math.max(0, h)) * g; out[6] += 0.05 * h; out[7] += 0.03 * p;
    out[8] += (0.016 * p - 0.05 * Math.max(0, h)) * g; out[11] += (-0.016 * p - 0.05 * Math.max(0, -h)) * g; out[9] += 0.012 * p; out[12] -= 0.012 * p;
    out[14] += 0.05 * p + 0.09 * h; out[17] += -0.05 * p + 0.07 * h; out[16] += 0.09 * p - 0.10 * Math.abs(h); out[19] -= 0.09 * p + 0.10 * Math.abs(h);
    // the lock takes him in a twentieth of a second out of whatever he was doing
    const w = down ? 1 : sstep(0, 0.07, f.t);
    if (w < 1) for (let c = 0; c < CH; c++) out[c] = lerp(f.cur0[c], out[c], w);
    if (f.ease > 0) { const lie = mirrorInto(keysOf(ch)[lieName(f, fallRow(f.variant))], side, KB); for (let c = 0; c < CH; c++) out[c] = lerp(out[c], lie[c], f.ease); }
    if (ch.setHandPose && !(ch._shockFist === f.ease < 0.4)) { ch._shockFist = f.ease < 0.4; ch.setHandPose("both", ch._shockFist ? "fist" : "relaxed"); }
  }

  /* ---- TAKING IT ON THE FLOOR (ch.gHit = { on, t, lx, amt }) -------------
     A man punched where he lies has nowhere for his head to go: it turns off
     the blow, hits the floor and comes back, and the whole body jolts. A
     conscious man's arms come up over his face and stay there a while (he
     covers, the way every fighter does under ground and pound); a man out
     cold just takes it. Written over the lying key each frame, never stored. */
  function groundHit(ch, f, mdt) {
    const g = ch.gHit;
    if (!g) return;
    if (g.on) { g.t += mdt; if (g.t > 1.6) g.on = false; }
    const t = g.on ? g.t : 9, free = 1 - (ch.curl ? ch.curl.k : 0);
    const h = impulse(t, 0.035, 9) * (g.amt || 1) * free;
    const back = f.variant !== "face";
    if (g.trunk) {
      // a boot into the body: the trunk rocks off it and curls round it, the
      // head only follows
      if (ch.neck && h) { ch.neck.rotation.y += g.lx * 0.18 * h; ch.neck.rotation.x += 0.16 * Math.abs(h); }
      ch.body.rotation.z += g.lx * 0.12 * h;
      ch.body.rotation.x += (back ? 0.10 : -0.06) * Math.abs(h);
    } else {
    if (ch.neck && h) {
      ch.neck.rotation.y += g.lx * 0.70 * h;                   // turned by it
      ch.neck.rotation.x += (back ? -0.22 : 0.18) * Math.abs(h); // into the floor and back up
    }
    ch.body.rotation.x += (back ? 0.05 : -0.05) * Math.abs(h);
    }
    // covering up: decays over a second and a half after the last one
    const cover = f.ko ? 0 : clamp01(1.6 - t) * Math.min(1, t * 12) * free;
    if (cover > 0) {
      const P = ch.parts, L = ch.low || {};
      if (P.la) { P.la.rotation.x = lerp(P.la.rotation.x, -2.3, cover); P.la.rotation.z = lerp(P.la.rotation.z, 0.25, cover); }
      if (P.ra) { P.ra.rotation.x = lerp(P.ra.rotation.x, -2.3, cover); P.ra.rotation.z = lerp(P.ra.rotation.z, -0.25, cover); }
      if (L.la) L.la.rotation.x = lerp(L.la.rotation.x, -2.1, cover);
      if (L.ra) L.ra.rotation.x = lerp(L.ra.rotation.x, -2.1, cover);
    }
  }
  /* ---- CURLED UP UNDER THEIR BOOTS (MP.curl) -----------------------------
     On his side, knees to his chest, chin down and both arms round his head, for
     as long as they keep coming. Awake, and with nobody sitting on him. */
  const _cqP = new THREE.Quaternion(), _cqC = new THREE.Quaternion(), _cqL = new THREE.Quaternion(), _cq0 = new THREE.Quaternion(), _cE = new THREE.Euler();
  const _cX = new THREE.Vector3(1, 0, 0), _cZ = new THREE.Vector3(0, 0, 1);
  MP.curl = function (ch, hold, side) {
    const C = ch.curl || (ch.curl = { t: 0, k: 0, side: 1 });
    if (!(C.t > 0) && C.k < 0.05) C.side = side ? (side < 0 ? -1 : 1) : Math.sin((ch.phase || 0) * 7.3) < 0 ? -1 : 1;
    C.t = Math.max(C.t, hold == null ? 1.4 : hold);
  };
  function curlPose(ch, f, mdt) {
    const C = ch.curl;
    if (!C || !(C.k > 0 || C.t > 0)) return;
    const un = ch.under;
    if (C.t > 0) C.t -= mdt;
    const on = C.t > 0 && f.phase === "down" && !f.ko && !f.dead && (f.variant === "back" || f.variant === "face") && !(un && un.k > 0.05);
    C.k = on ? Math.min(1, C.k + mdt * 3.2) : Math.max(0, C.k - mdt * 3.6);
    if (C.k <= 0) return;
    const D = dims(ch), k = C.k * C.k * (3 - 2 * C.k), back = f.variant !== "face", sd = C.side, P = ch.parts, L = ch.low || {};
    const g = ch.gHit, h = g && g.on ? impulse(g.t, 0.04, 8) * (g.amt || 1) : 0, br = Math.sin((ch.breath || 0) * 3.4);
    _cE.set((back ? -1 : 1) * (Math.PI / 2 - 0.12), sd * ((back ? 1.16 : 1.98) + 0.12 * h), 0, "XYZ");
    _cqP.setFromEuler(_cE);                                                  // the pelvis, on that hip
    _cqC.copy(_cqP).multiply(_cqL.setFromAxisAngle(_cX, 0.74 + 0.04 * br + 0.16 * Math.abs(h)));      // the ribs folded in toward the knees
    _cq0.copy(ch.body.quaternion);
    ch.body.quaternion.slerpQuaternions(_cq0, _cqC, k);
    _cq0.slerp(_cqP, k);
    if (window.CBZ.spine) window.CBZ.spine.pelvis(ch, _cq0);
    for (let i = 0; i < 2; i++) {
      const leg = i ? P.ll : P.rl, low = i ? L.ll : L.rl, top = (i ? -1 : 1) !== sd;     // (the hip that is uppermost)
      if (!leg) continue;
      _cqC.copy(_cqP).multiply(_cqL.setFromAxisAngle(_cX, -(top ? 1.98 : 1.72) - 0.16 * Math.abs(h) - 0.03 * br)).multiply(_cqL.setFromAxisAngle(_cZ, (i ? 1 : -1) * (top ? -0.10 : 0.05)));
      leg.quaternion.slerp(_cqC, k);
      if (low) low.rotation.x = lerp(low.rotation.x, top ? 2.20 : 2.02, k);
    }
    if (ch.neck) { const n = ch.neck.rotation; n.x = lerp(n.x, 0.58 + 0.10 * Math.abs(h), k); n.y = lerp(n.y, -0.10 * sd, k); n.z = lerp(n.z, 0, k); }
    _t.set(0.09, D.headY + 0.20 * D.hs / 0.372 * 0.45, 0.0); _t2.set(0.55, 0.10, 1); solveArm(ch, "L", _t, _t2, 0, 0.06, k, null, 0.05);
    _t.set(-0.07, D.headY + 0.26 * D.hs / 0.372 * 0.45, 0.05); _t2.set(-0.55, 0.10, 1); solveArm(ch, "R", _t, _t2, 0, 0.06, k, null, 0.05);
  }
  /* DOWN AND AWAKE. The lying key puts his arms wherever he fell, and an elbow folds toward
     his front, which on his back is the sky: a forearm stood up off the floor with nothing holding it.
     A dazed man's arms come down with him and lie where they drop, along the floor. Half a
     second on, a hand has found what hurts (his jaw, his belly, the hole in him), a heel is
     drawn up, his head rolls and comes up to see who is standing over him. Face down he
     has his hands under him and tries to get his chest up off the ground. */
  const _wT = new THREE.Vector3(), _wU = new THREE.Vector3();
  function onGround(ch, x, y, h, out) {
    // a spot in his chest's frame, let down onto the floor he lies on (h rig units clear of it)
    out.set(x, y, 0); ch.body.localToWorld(out); ch.group.worldToLocal(out); out.y = h * dims(ch).scale; ch.group.localToWorld(out); return ch.body.worldToLocal(out);
  }
  function awake(ch, f, mdt) {
    const st = STYLES[f.style], P = ch.parts, LO = ch.low || {}, b = ch.body;
    f.prs = false;
    if (f.style === "tased" && f.phase !== "getup" && !(f.ease > 0.02)) { if (f.aw) f.aw.t = f.aw.hand = f.aw.knee = 0; return; }      // (nothing of him is his yet)
    // (the cuffs close: he gives it up and sinks, in a third of a second. His chest dropped eight centimetres in one picture)
    f.cu = !ch.cuffed ? 0 : f.cu == null ? 1 : Math.min(1, f.cu + mdt / 0.35);
    // and lays his cheek down on the ground: he held his chin up off it for as long as he lay there
    if (f.cu > 0 && f.variant === "face" && ch.neck && !f.dead && f.phase !== "fall") {
      const c = sstep(0, 1, f.cu) * (f.phase === "getup" ? 1 - clamp01((f.gt || 0) / 0.35) : 1), F = KEYS.lieFace, n = ch.neck.rotation;
      b.rotation.x += (F.bx - b.rotation.x) * c;
      if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
      n.x += (F.nx - n.x) * c; n.y += (F.ny - n.y) * c; n.z += (F.nz - n.z) * c;
      if (CBZ.layFlat) CBZ.layFlat(ch, c, 1);
    }
    if (f.ko || f.dead || f.cu >= 1 || !ch.group || (f.variant !== "back" && f.variant !== "face") || (st && st.lie)) return;
    const A = f.aw || (f.aw = { t: 0, hand: 0, knee: 0 }), sq = SEQ[seqName(f, fallRow(f.variant))], C = ch.curl, un = ch.under, g = ch.gHit;
    let k = f.phase === "fall" ? sstep(0.52, 0.96, f.t / sq[sq.length - 1][1]) : f.phase === "getup" ? 1 - clamp01((f.gt || 0) / 0.32) : 1;
    if (f.style === "tased" && f.phase !== "getup") k = f.ease;
    k *= (1 - f.cu * f.cu * (3 - 2 * f.cu)) * (1 - (C ? C.k : 0)) * (1 - (un ? un.k : 0)) * (ch._drag && ch._drag.on ? 0 : 1) * (g && g.on ? clamp01((g.t - 1.1) * 2) : 1);
    if (f.phase === "down") {
      A.t += mdt;
      A.hand = Math.min(1, A.hand + (A.t > 0.22 ? mdt * 2.4 : 0)); A.knee = Math.min(1, A.knee + (A.t > 0.45 ? mdt * 1.5 : 0));
    }
    if (k < 0.01) return;
    const D = dims(ch), s0 = f.seed || 0, r1 = Math.sin(s0 * 3.1), r2 = Math.sin(s0 * 5.7 + 1), r3 = Math.sin(s0 * 1.9 + 2), t = A.t, HT = ch._hurt, H = ch.hole;
    const hole = !!(H && !H.arm && !H.leg && HT && HT.on && Math.max(HT.gut || 0, HT.chest || 0) > 0.05), lg = !hole && H && H.leg && ch.legHurt && ch.legHurt.sev > 0.25 ? H.leg : 0;
    const body = hole || f.sore === "body" || f.sore === "liver", head = !body && (f.sore === "head" || f.sore === "jaw"), one = lg || (r1 < 0 ? -1 : 1);
    // he tries to do something about it, and gives it up again
    const up = Math.pow(Math.max(0, Math.sin(t * 0.95 + r3)), 5) * sstep(0.7, 1.4, t);
    const e = A.hand * A.hand * (3 - 2 * A.hand), kn = A.knee * A.knee * (3 - 2 * A.knee);
    if (f.variant === "face") {
      b.rotation.x -= (0.20 * up + 0.012 * Math.sin((ch.breath || 0) * 2.7)) * k;
      if (ch.neck) { ch.neck.rotation.x -= 0.30 * up * k; ch.neck.rotation.y *= 1 - 0.75 * Math.max(up, 0.4 * kn) * k; }
      const q = r2 > 0 ? P.rl : P.ll, lo = r2 > 0 ? LO.rl : LO.ll;           // one knee works its way up beside him
      if (q && lo) { q.rotation.z += (r2 > 0 ? 1 : -1) * 0.42 * kn * k; lo.rotation.x += 0.75 * kn * (0.7 + 0.3 * up) * k; }
      if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
      b.updateWorldMatrix(true, false);
      // his forearms on the floor; to push they come in under his chest and the elbows go up
      const in1 = Math.max(sstep(0.05, 0.7, Math.sin(t * 0.95 + r3 + 0.3)) * sstep(0.5, 1.1, t), f.phase === "getup" ? sstep(0, 0.14, f.gt || 0) : 0);
      for (let i = 0; i < 2; i++) {
        const s = i ? -1 : 1, hi = s === one;
        onGround(ch, s * (D.shX + lerp(hi ? 0.24 : 0.30, 0.08, in1)), D.shY + lerp(hi ? 0.34 : -0.16, -0.04, in1) + 0.05 * r3, 0.07, _wT);
        if (body && !hi) _wT.lerp(_wU.set(s * 0.10, D.hipY + 0.34, D.torsoD * 0.5 + 0.03), e);
        solveArm(ch, i ? "R" : "L", _wT, _t2.set(s * 0.9, hi ? -0.55 : 0.10 - 0.55 * in1, lerp(0.30, -0.9, in1)), 0, 0, k, null);
      }
      return;
    }
    b.rotation.x += (0.13 * up + 0.014 * Math.sin((ch.breath || 0) * 2.7)) * k; b.rotation.y += 0.07 * Math.sin(t * 0.8 + r1) * kn * k;
    if (ch.neck) { ch.neck.rotation.y += (0.30 * Math.sin(t * 1.15 + r1 * 3) - 0.35) * kn * k; ch.neck.rotation.x += (0.38 * up + 0.05 * Math.sin(t * 1.7)) * k; }
    // the knees: one up, its foot flat; both and tighter when it is his belly
    const flip = lg ? -one : one, kl = flip > 0 ? P.ll : P.rl, kj = flip > 0 ? LO.ll : LO.rl, ol = flip > 0 ? P.rl : P.ll, oj = flip > 0 ? LO.rl : LO.ll;
    if (lg) b.rotation.x += 0.26 * e * k;
    const a1 = (body ? 0.86 : lg ? 1.05 : 0.58) * kn * (0.86 + 0.14 * Math.sin(t * 1.3 + r2)) * k, a2 = (body ? 0.62 : 0.05) * kn * (0.75 + 0.25 * Math.sin(t * 0.9 + r1)) * k;
    if (kl) { kl.rotation.x -= a1; if (kj) kj.rotation.x += 2 * a1; }
    if (ol) { ol.rotation.x -= a2; if (oj) oj.rotation.x += 2 * a2; }
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    b.updateWorldMatrix(true, false);
    if (head && ch.head) ch.head.updateWorldMatrix(true, false);
    S._ah = 0; S.prL = S.prR = 0;
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, W = i ? WR : WL, Q = i ? PR : PL, eh = lg ? 0 : (s === one || body ? 1 : 0) * e;
      // where it fell: out from him, the hand down by his hip or up beside his head
      const hi = s === one ? r2 : r3;
      onGround(ch, s * (D.shX + 0.33 + 0.06 * hi), D.shY + (hi > 0.45 ? 0.30 : -0.40 - 0.10 * hi), 0.06, W);
      Q.set(s, hi > 0.45 ? -0.35 : 0.05, -0.30);
      if (eh > 0) {
        if (head) { _wT.set(s * 0.20 * D.hs, -0.26 * D.hs, 0.52 * D.hs); ch.head.localToWorld(_wT); b.worldToLocal(_wT); _wU.set(s, -0.55, -0.10); }
        else if (body) { _wT.set(s * 0.06, D.hipY + 0.30 + s * 0.05, D.torsoD * 0.5 + 0.07); _wU.set(s, -0.55, -0.25); }
        else { _wT.set(s * 0.02, D.shY - 0.36 + 0.06 * r2, D.torsoD * 0.5 + 0.07); _wU.set(s, -0.45, -0.30); }
        W.lerp(_wT, eh); W.z += (hi > 0.45 ? 0.48 : 0.22) * Math.sin(Math.PI * eh); Q.lerp(_wU, eh); Q.z += 0.9 * Math.sin(Math.PI * eh);      // (up over his ribs, not through them, and the elbow off the floor with it)
      }
    }
    if (hole) toHole(ch, D, H, e, rightFull(ch) ? 0 : e);
    solveArm(ch, "L", WL, PL, 0, 0.03 * e, k, null);
    solveArm(ch, "R", WR, PR, 0, 0.03 * e, k, null);
    if (hole && k > 0.4) { pressHands(ch, b, k); f.prs = true; }
    else if (lg && e * k > 0.05) {
      const leg = lg > 0 ? P.rl : P.ll, n = H.low ? leg.userData.low : leg, y = H.low ? -0.10 : H.y;
      n.updateWorldMatrix(true, false);
      if (lg > 0 || !rightFull(ch)) f.prs = clamped(ch, n, y, 0.01, lg > 0 ? "l" : "r", e * k, n, -lg, lg * 0.5, 1);
      if (lg < 0 || !rightFull(ch)) f.prs = clamped(ch, n, y + 0.12, 0.02, lg > 0 ? "r" : "l", e * k, n, lg, -lg * 0.2, 1) || f.prs;
    }
  }
  /* HIS HANDS ON THE MAN KNEELING ON HIM: the heel of one in his face and
     jaw, the other hauling at the arm that is hitting him; they come back over
     his own face for the beat after a blow lands (groundHit's cover). */
  function underArms(ch, un, falling) {
    const R = un.foe;
    if (!R || !R.body || !R.head) return;
    const g = ch.gHit, cov = g && g.on ? 1 - sstep(0.35, 0.75, g.t) : 0;
    const k = un.k * (1 - 0.85 * cov), D = dims(ch), b = ch.body;
    if (k < 0.02) return;
    b.updateWorldMatrix(true, false); R.head.updateWorldMatrix(true, false);
    const E = dims(R), wob = 0.05 * Math.sin(un.t * 7.1);
    if (falling) {                                                // both hands full of the man who is taking him down
      R.body.updateWorldMatrix(true, false);
      _t.set(-E.shX * 0.7, E.shY + 0.02, 0.05); R.body.localToWorld(_t); b.worldToLocal(_t); _t2.set(0.8, -0.6, 0); solveArm(ch, "L", _t, _t2, 0, 0.05, k, null);
      _t.set(E.shX * 0.8, E.shY - 0.16, 0.02); R.body.localToWorld(_t); b.worldToLocal(_t); _t2.set(-0.8, -0.6, 0); solveArm(ch, "R", _t, _t2, 0, 0.05, k, null);
      return;
    }
    _t.set(0.02 + wob, -0.24 * E.hs, 0.34 * E.hs); R.head.localToWorld(_t); b.worldToLocal(_t);
    _t2.set(0.5, -0.8, 0.2); solveArm(ch, "L", _t, _t2, 0, 0.08, k, null);
    const low = R.low && (R.punchArm === "l" ? R.low.la : R.low.ra);
    if (low) { low.updateWorldMatrix(true, false); _t.set(0, -0.12, 0.05); low.localToWorld(_t); b.worldToLocal(_t); }
    else _t.set(-0.25, D.shY, 0.6);
    _t2.set(-0.5, -0.8, 0.2); solveArm(ch, "R", _t, _t2, 0, 0.08, k, null);
  }
  MP.groundHit = function (ch, lx, amt, trunk) {
    let g = ch.gHit;
    if (!g) g = ch.gHit = { on: false, t: 0, lx: 0, amt: 1, trunk: false };
    g.on = true; g.t = 0; g.lx = lx < 0 ? -1 : 1; g.amt = amt == null ? 1 : amt; g.trunk = !!trunk;
  };

  /* ============================================================
     LIMP WEIGHT — a body with no muscle in it (out cold, dead).
     The keyed fall says where the hips and the trunk go; nothing in it moved
     the arms, the head or a leg except to the next key, so every body landed
     with its limbs exactly where a key put every other body's, and arrived
     there as stiff as a mannequin. Once the muscles go, a limb is loose mass
     on a joint: it trails the trunk while the trunk is moving, flops when the
     trunk stops on the floor, swings past where it will lie, and settles.
       · one damped spring per loose degree of freedom (both shoulders, both
         elbows, the neck three ways, the trunk's twist, both hips' splay);
       · driven by what the trunk is doing, read off the pose the fall just
         wrote: its pitch acceleration (a limb lags a turning trunk), the
         hips' vertical acceleration (the floor stopping the body is the
         biggest of them: the keyed fall now lands under gravity) and the
         root's acceleration in his frame;
       · each spring rests where gravity and the floor leave that limb, a
         seeded sprawl per body (an arm thrown out, a head turned, one knee
         fallen up and over), and has joint limits: an arm stops on the floor
         it lies on and bounces a little off it;
       · a round into the body is a kick to the springs of the part it hit
         (MP.limpKick: bodyfall's poke, and the killing round itself).
     Written ABSOLUTELY on top of the pose the fall wrote this frame (the
     fall writes every channel outright, and its first segment blends from a
     snapshot, not the live pose), so nothing winds up: the additive spring
     writes that exploded in grapple.js have nothing to feed on here.
     Cost per falling body: 12 springs, a few dozen flops each, for about two
     seconds; then asleep (rest offsets only, no integration), and a body
     bodyfall.js has put to sleep is not posed at all.
     ============================================================ */
  const LN = 12;
  // 0 left shoulder flex (x, + = back) 1 left arm out 2 right flex 3 right out
  // 4 left elbow 5 right elbow 6 neck x (+ = chin down) 7 neck y 8 neck z
  // 9 trunk twist 10 left leg out 11 right leg out
  const LK = new Float32Array([46, 46, 46, 46, 38, 38, 64, 56, 56, 50, 80, 80]);
  const LZETA = [0.22, 0.25, 0.22, 0.25, 0.30, 0.30, 0.30, 0.34, 0.34, 0.40, 0.50, 0.50];
  const LC = new Float32Array(LN);
  for (let i = 0; i < LN; i++) LC[i] = 2 * LZETA[i] * Math.sqrt(LK[i]);
  const LMIN = new Float32Array([-1.7, -0.30, -1.7, -0.30, -1.1, -1.1, -0.55, -0.60, -0.40, -0.40, -0.18, -0.18]);
  const LMAX = new Float32Array([0.95, 1.25, 0.95, 1.25, 0.35, 0.35, 0.55, 0.60, 0.40, 0.40, 0.45, 0.45]);
  const LD = new Float32Array(LN);           // this frame's drive (scratch)
  const G_ARM = 1.5, G_HEAD = 1.1;
  function limpRec(ch) {
    return ch._limp || (ch._limp = { x: new Float32Array(LN), v: new Float32Array(LN), r: new Float32Array(LN),
      bendL: 0, bendR: 0, init: false, sleep: false, kick: false, quiet: 0,
      pP: 0, wP: 0, pR: 0, wR: 0, hy: 0, vy: 0, gx: 0, gz: 0, vx: 0, vz: 0 });
  }
  // where each limb comes to rest: seeded per body, smaller for a man only out cold
  function limpRest(L, f) {
    const s = f.seed || 0, m = f.dead ? 1 : 0.55, face = f.variant === "face";
    const j = (k) => Math.sin(s * k + k);
    const r = L.r;
    r[0] = (face ? 1 : -1) * 0.12 * Math.abs(j(1.7)) * m;   // off the floor, never into it
    r[2] = (face ? 1 : -1) * 0.12 * Math.abs(j(2.9)) * m;
    r[1] = 0.30 * j(2.3) * m;  r[3] = 0.30 * j(3.1) * m;
    r[4] = -0.25 * Math.abs(j(4.4)) * m;  r[5] = -0.25 * Math.abs(j(5.2)) * m;
    r[6] = 0.10 * j(0.9) * m;
    r[7] = face ? 0 : 0.45 * j(1.3) * m;                    // face down the cheek is already on the floor
    r[8] = 0.15 * j(2.7) * m;
    r[9] = 0.10 * j(6.1) * m;
    r[10] = 0.04 + 0.10 * j(3.7) * m;  r[11] = 0.04 + 0.10 * j(4.1) * m;
    // on his back one knee may have fallen up: thigh off the floor by a, the
    // knee bent 2a, so the foot stays flat on the floor (thigh ~ shin)
    const b = !face && f.style !== "wall" ? 0.32 * Math.max(0, j(5.3)) * m : 0;
    if (j(7.7) >= 0) { L.bendL = b; L.bendR = 0; } else { L.bendL = 0; L.bendR = b; }
  }
  const _rollQ = new THREE.Quaternion();
  function limp(ch, f, mdt) {
    if (!f.ko) return;
    const L = limpRec(ch), g = ch.group;
    if (!g) return;
    let fade = 1;
    if (f.phase === "getup") {
      // a man coming round takes his limbs back over a third of a second
      fade = 1 - clamp01((f.gt || 0) / 0.3);
      if (fade <= 0) { L.init = false; return; }
    }
    const dt = Math.min(0.05, Math.max(0, mdt || 0));
    const x = L.x, v = L.v;
    if (!L.init) {
      L.init = true; L.sleep = false; L.quiet = 0;
      if (!L.kick) { x.fill(0); v.fill(0); }
      L.kick = false;
      limpRest(L, f);
      L.pP = ch.body.rotation.x; L.wP = 0; L.pR = ch.body.rotation.z; L.wR = 0;
      L.hy = g.position.y + (ch._mMy || 0); L.vy = 0;
      L.gx = g.position.x; L.gz = g.position.z; L.vx = 0; L.vz = 0;
    }
    // how far through the fall (the rest offsets come in with it) and how
    // much of him is on the floor
    const FR = fallRow(f.variant), sq = SEQ[seqName(f, FR)];
    const wr = f.phase === "fall" ? clamp01(f.t / sq[sq.length - 1][1]) : 1;
    const wd = f.phase === "fall" ? clamp01((wr - 0.7) / 0.3) : 1;
    if (!L.sleep && dt > 0) {
      const idt = 1 / dt;
      const pitch = ch.body.rotation.x, roll = ch.body.rotation.z;
      const hy = g.position.y + (ch._mMy || 0);
      const jump = Math.abs(hy - L.hy) + Math.abs(g.position.x - L.gx) + Math.abs(g.position.z - L.gz) > 0.4;
      const wp = (pitch - L.pP) * idt, wrl = (roll - L.pR) * idt;
      const vy = (hy - L.hy) * idt, vx = (g.position.x - L.gx) * idt, vz = (g.position.z - L.gz) * idt;
      let ap = (wp - L.wP) * idt, ar = (wrl - L.wR) * idt, ay = (vy - L.vy) * idt;
      let ax = (vx - L.vx) * idt, az = (vz - L.vz) * idt;
      L.pP = pitch; L.wP = wp; L.pR = roll; L.wR = wrl; L.hy = hy; L.vy = vy;
      L.gx = g.position.x; L.gz = g.position.z; L.vx = vx; L.vz = vz;
      if (jump) { ap = ar = ay = ax = az = 0; L.wP = L.wR = L.vy = L.vx = L.vz = 0; }   // moved on purpose, not fallen
      ap = clamp(ap, -260, 260); ar = clamp(ar, -200, 200); ay = clamp(ay, -70, 70);
      ax = clamp(ax, -70, 70); az = clamp(az, -70, 70);
      const ya = g.rotation.y || 0, sy = Math.sin(ya), cy = Math.cos(ya);
      const afw = ax * sy + az * cy, alt = ax * cy - az * sy;  // his front / his left (+x)
      const sP = Math.sin(pitch), cP = Math.cos(pitch);
      // the acceleration along the trunk's front: a limb hanging below its
      // joint lags it (+), the head above its joint the other way
      const lin = afw * cP - ay * sP;
      const dArm = -ap + G_ARM * lin;
      const float = -0.5 * ay * cP;                           // the hips dropping away: the arms float up and out
      LD[0] = dArm; LD[2] = dArm;
      LD[1] = G_ARM * (-0.8 * alt + float); LD[3] = G_ARM * (0.8 * alt + float);
      LD[4] = -0.4 * dArm; LD[5] = -0.4 * dArm;
      LD[6] = -1.2 * ap - G_HEAD * lin;
      LD[7] = 0;
      LD[8] = 0.7 * G_HEAD * alt - ar;
      LD[9] = 0;
      const splay = ay > 0 && wd > 0.5 ? 0.06 * ay : 0;       // the floor stops him: the legs bounce apart
      LD[10] = splay; LD[11] = splay;
      const face = f.variant === "face", wall = f.style === "wall";
      /* A LIMB LYING ON THE FLOOR DRAGS ON IT. These springs are loose on
         purpose while he falls (a limb trails, flops, overshoots), but with the
         same damping on the floor they rang for four seconds, and a body that
         wobbles is not dead. The floor takes the swing out of them over half
         a second. */
      L.lieT = f.phase === "down" ? (L.lieT || 0) + dt : 0;
      const drag = 1 + 4.5 * clamp01((L.lieT - 0.12) / 0.5);
      const n = dt > 0.022 ? 2 : 1, h = dt / n;
      for (let s = 0; s < n; s++) {
        for (let i = 0; i < LN; i++) {
          const a = LD[i] - LK[i] * (x[i] - L.r[i] * wr) - LC[i] * drag * v[i];
          v[i] += a * h; x[i] += v[i] * h;
          let lo = LMIN[i], hi = LMAX[i];
          // an arm lying on the floor stops on it (back: + is toward the
          // floor, face down: -)
          if ((i === 0 || i === 2) && !wall) { if (face) lo = lerp(lo, -0.10, wd); else hi = lerp(hi, 0.10, wd); }
          // the head on the floor: it bounces off it, it does not nod into it
          // (back: extension is toward the floor; face down: flexion)
          else if (i === 6 && !wall) { if (face) hi = lerp(hi, 0.10, wd); else lo = lerp(lo, -0.08, wd); }
          if (x[i] < lo) { x[i] = lo; if (v[i] < 0) v[i] *= -0.25; }
          else if (x[i] > hi) { x[i] = hi; if (v[i] > 0) v[i] *= -0.25; }
        }
      }
      // asleep once he is down and nothing is moving
      if (f.phase === "down") {
        // (by how fast they still move: an arm the floor stops short of where its
        // spring would rest is as still as any, and used to keep him awake)
        let e = Math.abs(ap) * 0.01;
        for (let i = 0; i < LN; i++) e += 0.2 * Math.abs(v[i]);
        if (e < 0.03) { L.quiet += dt; if (L.quiet > 0.25) L.sleep = true; } else L.quiet = 0;
      }
    }
    // ---- write it over the fall's pose ----
    const P = ch.parts, LO = ch.low || {}, k = fade;
    // his hands are on the hole while he folds over it (loose from there on):
    // the forearms turned in across the belly, not held out in front of him
    const grip = f.phase === "fall" && (f.style === "fold" || f.style === "leg") ? 1 - clamp01((wr - 0.3) / 0.3) : 0, ka = k * (1 - 0.8 * grip);
    if (P.la) { P.la.rotation.x += x[0] * ka; P.la.rotation.z += x[1] * ka; }
    if (P.ra) { P.ra.rotation.x += x[2] * ka; P.ra.rotation.z -= x[3] * ka; }
    if (LO.la) LO.la.rotation.x = Math.min(0, LO.la.rotation.x + x[4] * ka);
    if (LO.ra) LO.ra.rotation.x = Math.min(0, LO.ra.rotation.x + x[5] * ka);
    /* ON HIS BACK A LOOSE ARM ROLLS OPEN. An elbow folds toward his front, and
       lying down his front is the sky: the forearm of every man on his back
       stood up off the floor with the hand in the air. The upper arm turns out
       about its own length as it comes to the floor, and the forearm lies. */
    const roll = k * ((f.variant !== "face" && f.style !== "wall" ? 1.38 * clamp01((wr - 0.55) / 0.45) : 0) - (f.style === "fold" ? 1.05 * grip * clamp01(wr / 0.16) : 0));
    if (roll) {
      const tk = ch._armTuck, rl = 0.5 * roll * (tk ? 1 - tk.L : 1), rr = 0.5 * roll * (tk ? 1 - tk.R : 1);      // (an arm folded in off a wall stays folded over him)
      if (P.la) P.la.quaternion.multiply(_rollQ.set(0, Math.sin(rl), 0, Math.cos(rl)));
      if (P.ra) P.ra.quaternion.multiply(_rollQ.set(0, -Math.sin(rr), 0, Math.cos(rr)));
    }
    if (ch.neck) { const nr = ch.neck.rotation; nr.x += x[6] * k; nr.y += x[7] * k; nr.z += x[8] * k; }
    ch.body.rotation.y += x[9] * k;
    if (P.rl) P.rl.rotation.z += x[10] * k;        // parts.rl is his LEFT leg
    if (P.ll) P.ll.rotation.z -= x[11] * k;
    const bL = L.bendL * wr * k, bR = L.bendR * wr * k;
    if (bL > 0 && P.rl) { P.rl.rotation.x -= bL; if (LO.rl) LO.rl.rotation.x += 2 * bL; }
    if (bR > 0 && P.ll) { P.ll.rotation.x -= bR; if (LO.ll) LO.ll.rotation.x += 2 * bR; }
    if (ch.neck && CBZ.human && CBZ.human.clampNeck) CBZ.human.clampNeck(ch.neck);
  }
  /* a round (or a boot) into a limp body: velocity into the springs of the
     part it struck. part "la"|"ra" (arms), "rl"|"ll" (his left | right leg,
     the rig's names), "head", "core"; s +1 = the round going toward his left;
     amt ~0.3 (a pistol into a corpse) .. 1.5 (a close shotgun); fwd = the
     round along his front (+ = it pushes him forward); tw = trunk twist
     velocity (the round's line across his shoulders). */
  MP.limpKick = function (ch, part, s, amt, fwd, tw) {
    if (!ch || !ch.parts) return false;
    const L = limpRec(ch), v = L.v;
    const a = clamp(amt || 0, 0, 2.5);
    s = s < 0 ? -1 : 1; fwd = fwd || 0;
    L.sleep = false; L.quiet = 0; L.lieT = 0;                  // (a kick swings free again, for a moment)
    if (!L.init) L.kick = true;
    if (part === "la" || part === "ra") {
      const i = part === "la" ? 0 : 2;
      v[i] += -fwd * 6 * a;
      v[i + 1] += (part === "la" ? s : -s) * 9 * a;           // along the round: out on the side it goes to
      v[i === 0 ? 4 : 5] -= 5 * a;
      v[7] += s * 1.5 * a;
    } else if (part === "rl" || part === "ll") {
      v[part === "rl" ? 10 : 11] += (part === "rl" ? s : -s) * 5 * a;
      v[part === "rl" ? 11 : 10] += 1.2 * a;
    } else if (part === "head") {
      v[6] += fwd * 7 * a;                                     // driven back (extension) or forward
      v[7] += s * 7 * a; v[8] += s * 3 * a;
      v[1] += 2 * a; v[3] += 2 * a;
    } else {
      // the trunk is driven along the round; the head and the arms lag it
      v[6] += -fwd * 3 * a; v[7] += s * 3 * a;
      v[0] += fwd * 4 * a; v[2] += fwd * 4 * a;
      v[1] += 3.5 * a; v[3] += 3.5 * a;
    }
    if (tw) v[9] += clamp(tw, -6, 6);
    return true;
  };
  // true while the limp springs are still moving (bodyfall.js does not let a body sleep under them)
  /* a limp arm moved aside and LEFT there: where it comes to rest is shifted
     (arm 0 = his left; d radians, + = out from the body), so the springs
     carry it out of the way and it lies where it was put. For the rider's
     knee coming down on it (systems/humancontact.js): pushed off every
     frame and keyed back every frame, it never settled. */
  MP.limpNudge = function (ch, arm, d) {
    const L = ch && ch._limp;
    if (!L || !L.init) return false;
    const i = arm ? 3 : 1;
    L.r[i] = clamp(L.r[i] + d, LMIN[i], LMAX[i]);
    L.sleep = false; L.quiet = 0;
    return true;
  };
  MP.limpBusy = function (ch) { const L = ch && ch._limp; return !!(L && L.init && !L.sleep); };

  /* ---- DRAGGING HIMSELF (bodyfall.js moves the root; ch._drag = { on, t }):
     face down the arms take turns reaching out along the floor (abduction,
     which stays IN the floor plane) and pulling him up to the hand, the
     head up to see; on his back the knees come up, the heels dig in and the
     legs drive him along head first. Lerped toward targets over the lying
     key the fall writes outright, so it is bounded. */
  function dragPose(ch, f, mdt) {
    const d = ch._drag;
    if (!d || !d.on || f.ko) return;
    const P = ch.parts, LO = ch.low || {};
    const cyc = 1.5, ph = (d.t % cyc) / cyc, n = Math.floor(d.t / cyc);
    const reach = ph < 0.45 ? sstep(0, 0.45, ph) : 1 - sstep(0.45, 1, ph);
    if (f.variant === "face") {
      const lead = n % 2 ? P.la : P.ra, other = n % 2 ? P.ra : P.la;
      const lo = n % 2 ? LO.la : LO.ra;
      const out = n % 2 ? 1 : -1;                              // la out = +z, ra out = -z
      if (lead) lead.rotation.z = lerp(lead.rotation.z, out * 2.5, 0.85 * reach);
      if (lo) lo.rotation.x = lerp(lo.rotation.x, -1.2, 1 - reach);   // bent while it pulls
      // (rolled so that the bend lies ALONG the floor: face down an elbow folds into it)
      if (lead) { const q = out * 0.7 * (1 - reach); lead.quaternion.multiply(_rollQ.set(0, Math.sin(q), 0, Math.cos(q))); }
      if (other) other.rotation.z = lerp(other.rotation.z, -out * 0.9, 0.6);
      if (ch.neck) ch.neck.rotation.x -= 0.30;                   // the head up off the floor
      const knee = n % 2 ? LO.ll : LO.rl;                          // the opposite knee comes up and pushes
      if (knee) knee.rotation.x += 0.7 * reach;
    } else {
      const push = 1 - reach;                                    // reach = knees up, then the legs drive
      if (P.rl) P.rl.rotation.x -= 0.75 * reach;
      if (P.ll) P.ll.rotation.x -= 0.75 * reach;
      if (LO.rl) LO.rl.rotation.x += 1.5 * reach;
      if (LO.ll) LO.ll.rotation.x += 1.5 * reach;
      if (LO.la) LO.la.rotation.x = Math.min(0, lerp(LO.la.rotation.x, -1.3, 0.6 * push));   // elbows dig in
      if (LO.ra) LO.ra.rotation.x = Math.min(0, lerp(LO.ra.rotation.x, -1.3, 0.6 * push));
      if (ch.neck) ch.neck.rotation.x += 0.25;                   // the head lifted to see where he goes
    }
  }

  /* ============================================================
     THE HURT BODY — a man who was hit and lives moves like it, all the time,
     not for one beat. ch._hurt is written every tick by systems/vitals.js
     from his open wounds: { on, gut, chest, armL, armR, weak, flinch } (0..1).
       · a hole in the gut or the chest: he hunches over it and one hand is
         pressed on it (the hand on the other side when an arm is hit too);
       · a hole in an arm: that arm hangs, the hand is useless;
       · blood loss: the head droops, the arms go slack, the trunk sags;
       · flinch: rounds going past him, or a fresh one in him: the shoulders
         come up, the head goes down, the hands come in.
     (A leg wound is character.js's limp, ch.legHurt, which wounds.js and
     vitals already drive.) The trunk is written outright by the gait every
     frame, so it takes a plain offset; the arms and the neck are damped by
     the gait from where they were, so they are LERPED toward a target here
     (a fixed point between the gait's pose and the hurt one: bounded). A
     gun hold (systems/actorweapons.js, after this) keeps the arms it needs. */
  function hurtPose(ch, mdt, moving) {
    const H = ch._hurt;
    if (!H || !H.on || ch.sitting || ch.lying || ch.mount || ch.cuffed) return;
    const P = ch.parts, LO = ch.low || {};
    const busy = ch.punchT > 0 || ch.kickT > 0 || ch.blockT > 0 || !!(ch.hitReact && ch.hitReact.on);
    const cl = ch._clK || 0, gut = H.gut || 0, chest = H.chest || 0, weak = H.weak || 0, fl = H.flinch || 0;
    ch.body.rotation.x += (0.22 * gut + 0.10 * chest) * (1 - cl) + 0.12 * weak + 0.14 * fl;
    if (ch.neck) ch.neck.rotation.x = lerp(ch.neck.rotation.x, 0.4, Math.min(0.8, 0.35 * weak + 0.25 * gut * (1 - cl) + 0.6 * fl));
    if (busy || cl > 0.3) return;                                // (his hands are on it: clutch)
    const aL = H.armL || 0, aR = H.armR || 0;
    // a dead arm hangs
    if (aL > 0 && P.la) { P.la.rotation.x = lerp(P.la.rotation.x, 0.06, 0.75 * aL); P.la.rotation.z = lerp(P.la.rotation.z, 0.04, 0.75 * aL); if (LO.la) LO.la.rotation.x = lerp(LO.la.rotation.x, -0.1, 0.75 * aL); }
    if (aR > 0 && P.ra) { P.ra.rotation.x = lerp(P.ra.rotation.x, 0.06, 0.75 * aR); P.ra.rotation.z = lerp(P.ra.rotation.z, -0.04, 0.75 * aR); if (LO.ra) LO.ra.rotation.x = lerp(LO.ra.rotation.x, -0.1, 0.75 * aR); }
    // the hand pressed on the hole in the trunk
    const trunk = Math.max(gut, chest);
    const useL = aL < 0.3, useR = aR < 0.3 && !useL;
    if (trunk > 0.05 && (useL || useR)) {
      const arm = useL ? P.la : P.ra, lo = useL ? LO.la : LO.ra, inS = useL ? -1 : 1;
      const hi = chest > gut;
      const k = Math.min(0.85, 0.3 + 0.6 * trunk) * (moving ? 0.8 : 1);
      if (arm) { arm.rotation.x = lerp(arm.rotation.x, hi ? -1.0 : -0.72, k); arm.rotation.z = lerp(arm.rotation.z, inS * (hi ? 0.38 : 0.30), k); }
      if (lo) lo.rotation.x = lerp(lo.rotation.x, hi ? -1.85 : -1.55, k);
    }
    // slack with the blood going
    if (weak > 0.05) {
      const k = 0.35 * weak;
      if (P.la && aL <= 0 && !(trunk > 0.05 && useL)) { P.la.rotation.x = lerp(P.la.rotation.x, 0.05, k); if (LO.la) LO.la.rotation.x = lerp(LO.la.rotation.x, -0.12, k); }
      if (P.ra && aR <= 0 && !(trunk > 0.05 && useR)) { P.ra.rotation.x = lerp(P.ra.rotation.x, 0.05, k); if (LO.ra) LO.ra.rotation.x = lerp(LO.ra.rotation.x, -0.12, k); }
    }
    // the flinch: hands in, shoulders up
    if (fl > 0.05) {
      const k = 0.7 * fl;
      if (P.la && aL <= 0) { P.la.rotation.x = lerp(P.la.rotation.x, -0.55, k); P.la.rotation.z = lerp(P.la.rotation.z, -0.12, k); if (LO.la) LO.la.rotation.x = lerp(LO.la.rotation.x, -1.7, k); }
      if (P.ra && aR <= 0) { P.ra.rotation.x = lerp(P.ra.rotation.x, -0.55, k); P.ra.rotation.z = lerp(P.ra.rotation.z, 0.12, k); if (LO.ra) LO.ra.rotation.x = lerp(LO.ra.rotation.x, -1.7, k); }
    }
  }

  /* ============================================================
     HOOK 2 — MP.react: falls, the head snap, the taser. Runs LAST.
     ============================================================ */
  const HS = { x: 0, y: 0, z: 0 };
  function headSnap(hr) {
    const amt = hr.amt == null ? 1 : hr.amt, t = hr.t, lx = hr.lx || 0, lz = hr.lz == null ? -1 : hr.lz;
    HS.x = HS.y = HS.z = 0;
    if (hr.kind === "snap") {
      const h = impulse(t, 0.045, 6.5) * amt;
      if (hr.blow === "hook") { HS.y = lx * 1.15 * h; HS.z = -lx * 0.32 * h; HS.x = -0.16 * h; }
      else if (hr.blow === "upper") { HS.x = -1.00 * h; HS.z = -lx * 0.10 * h; }
      else { HS.x = lz * 0.92 * h; HS.y = lx * 0.42 * h; HS.z = -lx * 0.20 * h; }       // a straight drives the head back along the line
    } else if (hr.kind === "fold") {
      HS.x = 0.25 * sstep(0, 0.08, t) * (1 - sstep(0.3, hr.dur, t)) * amt;
    } else if (hr.kind === "stagger") {
      const s = sstep(0, 0.05, t) * (1 - sstep(0.2, hr.dur, t));
      HS.x = lz * 0.35 * s * amt; HS.y = lx * 0.2 * s * amt;
    }
    return !!(HS.x || HS.y || HS.z);
  }
  /* A BODY SOME OTHER POSE HAS WHOLE (on one knee, prone: character.js returns before the
     strike layer). What this layer had left on it is given back and its clocks run on; what
     a blow or a round is doing to his trunk just now comes back for that pose to add
     (bx by bz, nx ny nz; null: nothing). */
  const CLOCKS = ["punchT", "kickT", "blockT", "dodgeT", "staggerT", "clutchT", "tauntT"];
  MP.still = function (ch, dt) {
    letModel(ch);
    if (ch.neck) {
      const n = ch.neck.rotation;
      n.x -= (ch._rNx || 0) + (ch._mPnx || 0); n.y -= (ch._rNy || 0) + (ch._mPny || 0); n.z -= ch._rNz || 0;
    }
    ch._rNx = ch._rNy = ch._rNz = ch._mPnx = ch._mPny = 0;
    if (ch._press) letGo(ch, 3);
    ch._mK = 0; ch._mOwn = ch._mFtS = false;
    let mdt = dt;
    if (ch.freezeT > 0) { ch.freezeT = Math.max(0, ch.freezeT - (CBZ.wallDt != null ? Math.min(0.1, CBZ.wallDt) : dt)); mdt = 0; }
    for (let i = 0; i < CLOCKS.length; i++) if (ch[CLOCKS[i]] > 0) ch[CLOCKS[i]] -= mdt;
    if (ch.footStep) ch.footStep.on = false;
    const hr = ch.hitReact;
    if (!hr || !hr.on) return null;
    hr.t += mdt;
    if (hr.t >= hr.dur) { hr.on = false; return null; }
    S.dl = S.mZ = S.mX = S.mYaw = S.bx = S.by = S.bz = S.hy = S.nx = S.ny = S.nz = S.pzL = S.pzR = S.upL = S.upR = 0;
    S.hL = S.hR = S.rollL = S.rollR = S.armK = S._ah = S.prL = S.prR = 0; S.legK = 0; S.aL = S.aR = 1;
    reactBody(ch, hr, dims(ch), "L", true);
    if (headSnap(hr)) { S.nx += HS.x; S.ny += HS.y; S.nz = HS.z; }
    return S;
  };
  MP.react = function (ch, dt, moving, J) {
    const mdt = ch._mdt != null ? ch._mdt : dt;
    ch._mdt = null;
    // LEGACY KO (boxing / arena): koT/koPose drive the same real fall
    if ((ch.koT > 0 || ch.koPose) && !(ch.fall && ch.fall.on && ch.fall.legacy)) {
      MP.startFall(ch, { dirF: 1, side: (ch.phase || 0) % 2 < 1 ? 1 : -1, ko: true, hold: true });
      ch.fall.legacy = true;
    }
    if (ch.koT > 0) ch.koT -= mdt;
    const f = ch.fall;
    if (f && f.on) {
      if (f.legacy && !ch.koPose && !(ch.koT > 0) && f.phase !== "getup") MP.getUp(ch);
      const variant = f.variant;
      const side = f.side;
      readCur(ch, CUR);
      let w = 1;
      const FR = fallRow(variant);
      if (f.phase === "fall") {
        /* THE FIRST SEGMENT BLENDS FROM WHERE HE WAS, recorded once on the
           fall's first frame. It used to re-read the live pose every frame,
           so anything written over the fall (the limp below, a jolt) was fed
           back into its own source and wound up. */
        if (!f.snap || !f.cur0) {
          if (!f.cur0) f.cur0 = new Float32Array(CH);
          for (let c = 0; c < CH; c++) f.cur0[c] = CUR[c];
          f.snap = true;
        }
        f.t += mdt * (f.rate || 1);
        const seq = SEQ[seqName(f, FR)];
        // the liver: a beat where nothing happens yet, then the fold
        const tt = Math.max(0, f.t - FR.delay);
        if (f.style === "tased") shocked(ch, f, mdt, side, OUT);
        else w = seqSample(ch, seq, tt, side, f.cur0, OUT, f.ko);
        /* ONTO HIS CHEEK ALL THE WAY DOWN. The turn of his head was in the last key alone, so he fell looking ahead and it
           went round through eighty degrees in the last few frames. */
        if (variant === "face" && f.style !== "tased") {
          mirrorInto(keysOf(ch)[lieName(f, FR)], side, KA);
          OUT[6] = lerp(f.cur0[6], KA[6], sstep(0, seq[seq.length - 1][1], tt));
        }
        if (tt >= seq[seq.length - 1][1]) { f.phase = "down"; f.t = 0; }
      } else if (f.phase === "down") {
        f.t += mdt;
        const key = keysOf(ch)[lieName(f, FR)];
        if (f.style === "tased") shocked(ch, f, mdt, side, OUT); else
        mirrorInto(key, side, OUT);
        if (!f.dead) OUT[2] += (variant === "face" ? -1 : 1) * 0.025 * Math.sin(ch.breath * 2.4);   // he is still breathing
        if (!f.hold && f.t >= f.dur) MP.getUp(ch);
      } else {
        f.gt += mdt;
        const seq = SEQ[FR.up];
        // the first get-up segment starts from the lying key, not the live base
        // (..or from wherever he has got to, if he is up again before he was
        // down: a man who caught himself used to be flat for one frame first)
        if (!f.from) { f.from = f.at0 || (f.at0 = new Float32Array(CH)); if (f.shown) f.from.set(f.shown); else mirrorInto(keysOf(ch)[lieName(f, FR)], side, f.from); }
        for (let c = 0; c < CH; c++) MIR[c] = f.from[c];
        w = seqSample(ch, seq, f.gt, side, MIR, OUT);
        // the final segment returns to the live standing base: blend by w
        if (f.gt >= seq[seq.length - 1][1]) { f.on = false; f.phase = ""; w = 0; }   // "" = standing (CORE's down() reads phase)
        if (seq[seq.length - 1][0] === null && f.gt > seq[seq.length - 2][1]) {
          // OUT currently = lerp(rise, MIR); rebuild as lerp(rise, CUR) so the
          // hand-back lands on the real standing pose
          const keys = keysOf(ch);
          mirrorInto(keys[seq[seq.length - 2][0]], side, KA);
          for (let c = 0; c < CH; c++) OUT[c] = KA[c];
          w = 1 - sstep(seq[seq.length - 2][1], seq[seq.length - 1][1], f.gt);
          // he is on his feet: the gait plants them where they are drawn and
          // solves the legs over them while this pose lets go (gait.js plantInit)
          ch._gFeetNow = true;
        }
      }
      const un = ch.under;
      if (un) {                                                   // (a rider on him: systems/wrestle.js)
        un.t += mdt;
        un.k = damp(un.k, un.on && f.on && f.phase !== "getup" && !f.ko ? 1 : 0, 9, mdt);
        un.buck = Math.max(0, un.buck - mdt * 2.6);
        if (un.k > 0.01 && f.phase === "down") {
          const b = Math.sin(Math.PI * clamp01(un.buck)), wr = Math.sin(un.t * 5.3) * un.k;
          OUT[0] -= 0.15 * b; OUT[2] += 0.10 * b;                 // the hips drive up off the floor under the man
          OUT[3] += 0.12 * wr; OUT[4] += 0.07 * wr;               // squirming
          OUT[5] += 0.30 * un.k; OUT[6] += 0.25 * wr;
          for (let o = 8; o < 14; o += 3) { const g = un.k * (0.55 + 0.35 * b + (o === 8 ? 0.2 : -0.2) * Math.sin(un.t * 3.1)); OUT[o] -= 0.75 * g; OUT[o + 2] += 1.5 * g; }   // knees up, heels digging
        }
      }
      if (f.on || w > 0) writePose(ch, OUT, f.on ? w : 0);
      if (f.on && f.phase !== "getup") (f.shown || (f.shown = new Float32Array(CH))).set(OUT);     // the pose he has got to (the limp on top fades by itself)
      if (!f.on) { setModel(ch, 0, 0, 0, 0); }
      // the pose above is written outright every frame, so whatever goes on
      // top of it is too, and nothing winds up
      if (f.on) { limp(ch, f, mdt); awake(ch, f, mdt); if (!f.prs && ch._press && f.variant !== "kneel") letGo(ch, 3); }
      if (f.on && f.phase !== "fall") curlPose(ch, f, mdt); else if (ch.curl) ch.curl.k = 0;
      if (f.on && f.phase === "down") { groundHit(ch, f, mdt); dragPose(ch, f, mdt); }
      if (f.on && f.variant === "kneel") legHeld(ch, f, mdt); else if (f.lgK) { f.lgK = 0; if (ch._press) letGo(ch, 3); }
      if (f.on && un && un.k > 0.01 && f.phase !== "getup") underArms(ch, un, f.phase === "fall");
    } else if (ch._limp && ch._limp.init) ch._limp.init = false;

    // ---- HEAD SNAP: additive, backed out next frame by MP.strike ----
    const hr = ch.hitReact;
    if (hr && hr.on && ch.neck && !(f && f.on) && headSnap(hr)) {
      ch.neck.rotation.x += HS.x; ch.neck.rotation.y += HS.y; ch.neck.rotation.z += HS.z;
      ch._rNx = HS.x; ch._rNy = HS.y; ch._rNz = HS.z;
    }

    if (!(f && f.on)) hurtPose(ch, mdt, moving);

    // ---- THE CURRENT IN A MAN WHO IS NOT GOING DOWN (belted in a car, held up
    // by somebody): the same lock where he is. On his way down it is shocked()'s. ----
    if (ch.taserT > 0) {
      const td = Math.max(0.18, ch.taserDur || 0.72);
      ch.taserT = Math.max(0, ch.taserT - dt);
      if (!ch.taserT) ch.taserDur = 0;
      if (!(f && f.on)) {
        const k = Math.min(1, ch.taserT / Math.min(0.16, td), (td - ch.taserT) / 0.05), p = Math.sin((td - ch.taserT) * 119.4) * k, P = ch.parts, b = ch.body.rotation;
        b.x -= 0.07 * k; b.z += 0.014 * p;
        for (let i = 0; i < 2; i++) {
          const A = i ? P.ra : P.la, E = i ? J.ra : J.la, q = i ? -1 : 1;
          if (A) { A.rotation.x = lerp(A.rotation.x, -0.42, k) + 0.05 * p * q; A.rotation.z = lerp(A.rotation.z, 0.09 * q, k); }
          if (E) E.rotation.x = lerp(E.rotation.x, -1.75, k) + 0.08 * p * q;
        }
        if (ch.neck) { ch.neck.rotation.x -= 0.26 * k; ch.neck.rotation.z += 0.05 * p; }
      }
    }
  };

  /* ============================================================
     WHERE A BODY CAN BE HIT, AND WHAT HITS IT — world-space geometry read
     off the live rig (call after it is posed; matrices are refreshed here).
       head {c, r}, jaw {c, r}, liver {c, r},
       chest: two capsules (left/right half of the torso) cA..cB / dA..dB, r
       legs: thigh capsules lA..lB (his left), rA..rB (his right), r
       forearms: fL (elbow) → wL (wrist), fR → wR, r   (what a guard blocks with)
     ============================================================ */
  MP.newZones = function () {
    const V = () => new THREE.Vector3();
    return {
      head: { c: V(), r: 0 }, jaw: { c: V(), r: 0 }, liver: { c: V(), r: 0 }, belly: { c: V(), r: 0 },
      cA: V(), cB: V(), dA: V(), dB: V(), chestR: 0,
      lA: V(), lB: V(), rA: V(), rB: V(), legR: 0,
      fL: V(), wL: V(), fR: V(), wR: V(), armR: 0, scale: 1,
    };
  };
  MP.zones = function (ch, Z) {
    const D = dims(ch);
    ch.group.updateMatrixWorld(true);
    const s = ch.body.matrixWorld.getMaxScaleOnAxis() || D.scale;
    Z.scale = s;
    const hs = D.hs;
    if (ch.head) {
      ch.head.getWorldPosition(Z.head.c);
      Z.jaw.c.set(0, -0.32 * hs, 0.30 * hs); ch.head.localToWorld(Z.jaw.c);
    } else {
      Z.head.c.set(0, D.headY, 0); ch.body.localToWorld(Z.head.c);
      Z.jaw.c.set(0, D.chinY, 0.2); ch.body.localToWorld(Z.jaw.c);
    }
    Z.head.r = 0.47 * hs * s; Z.jaw.r = 0.20 * hs * s;
    const x = Math.max(0, D.torsoW * 0.5 - D.torsoD * 0.5);
    Z.cA.set(x, D.hipY + 0.10, 0); ch.body.localToWorld(Z.cA);
    Z.cB.set(x, D.shY - 0.12, 0); ch.body.localToWorld(Z.cB);
    Z.dA.set(-x, D.hipY + 0.10, 0); ch.body.localToWorld(Z.dA);
    Z.dB.set(-x, D.shY - 0.12, 0); ch.body.localToWorld(Z.dB);
    Z.chestR = D.torsoD * 0.5 * s;
    // the liver sits under his right lower ribs (his right = -X)
    Z.liver.c.set(-D.torsoW * 0.30, D.hipY + 0.26, D.torsoD * 0.22); ch.body.localToWorld(Z.liver.c);
    Z.liver.r = 0.17 * s;
    // the solar plexus / belly: where a straight to the body goes
    Z.belly.c.set(0, D.hipY + 0.36, D.torsoD * 0.30); ch.body.localToWorld(Z.belly.c);
    Z.belly.r = 0.16 * s;
    ch.parts.rl.getWorldPosition(Z.lA); ch.low.rl.getWorldPosition(Z.lB);
    ch.parts.ll.getWorldPosition(Z.rA); ch.low.ll.getWorldPosition(Z.rB);
    Z.legR = D.legW * 0.5 * s;
    ch.low.la.getWorldPosition(Z.fL); ch.sockets.leftHand.getWorldPosition(Z.wL);
    ch.low.ra.getWorldPosition(Z.fR); ch.sockets.rightHand.getWorldPosition(Z.wR);
    Z.armR = D.armW * 0.55 * s;
    return Z;
  };
  // the striking surface of a blow, world space (refreshes its own chain:
  // call after the rig is posed this frame)
  function at(obj, out) { obj.updateWorldMatrix(true, false); return out.applyMatrix4(obj.matrixWorld); }
  MP.strikePoint = function (ch, kind, arm, out) {
    const D = dims(ch);
    const L = arm === "l";
    if (MP.isKick(kind)) {
      const leg = L ? ch.parts.rl : ch.parts.ll, low = leg && leg.userData.low;
      const kk = kickKey(kind === "lowKick" ? "low" : kind);
      if (kk === "stomp") out.set(0, -D.g2 - 0.02, 0.03);         // the heel side of the sole
      else if (kk === "soccer") out.set(0, -D.g2 + 0.03, 0.20);   // the instep
      else if (kk === "knee") out.set(0, 0, D.legW * 0.4);
      else if (kk === "front") {                                  // the ball of the foot, as the ankle holds it
        const foot = leg.userData.foot; if (foot) return at(foot, out.set(0, -D.g2 - foot.position.y - 0.03, 0.10));      // (its shoe under it)
        out.set(0, -D.g2 + 0.02, 0.10);
      }
      else if (kk === "low" && ch.kickAim) {                    // whatever of the shin comes to his thigh
        low.updateWorldMatrix(true, false); _t.copy(ch.kickAim); low.worldToLocal(_t);
        out.set(0, Math.max(-D.g2 * 0.95, Math.min(-D.g2 * 0.2, _t.y)), 0.06);
      } else out.set(0, -D.g2 * 0.72, 0.06);                    // the shin
      return at(low, out);
    }
    const k = kindKey(kind);
    if (KIND[k].path === "shield" && ch._rsh) { const K = ch._rsh.K; out.set(k === "shieldSweep" ? -K.w * 0.42 : 0, k === "shieldEdge" ? K.h * 0.47 : k === "shieldDrop" ? -K.h * 0.48 : 0.06, 0.01); return at(ch._rsh.obj, out); }
    if (k === "headbutt") { out.set(0, 0.08 * D.hs, 0.5 * D.hs); return at(ch.head, out); }
    if (k === "elbow" || k === "gnpElbow") {
      out.set(0, 0.02, -0.08);
      return at(L ? ch.low.la : ch.low.ra, out);
    }
    out.set(0, D.fy - (k === "stab" ? 0.16 : 0.02), D.fz + 0.02);
    return at(L ? ch.low.la : ch.low.ra, out);
  };
})();
