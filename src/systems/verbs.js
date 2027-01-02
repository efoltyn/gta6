/* ============================================================
   systems/verbs.js — CBZ.verbs: ONE LIBRARY OF WHAT TWO PEOPLE DO TO
   EACH OTHER WITH THEIR HANDS.

   Owner: "All the interactions between players connect across games. In
   Natural Disaster the grab and throw commands change based on the world,
   and they're cool, but they don't look good when it happens. You get
   handcuff logic from jail... all the logic comes together."

   Before this file every game had its own: survival's grab was a position
   lerp 1.5 m in front of the camera with a hang pose, the city's clinch and
   escort were a position attach 0.9 m ahead with no hands on anybody, the
   hostage WALKED 1.2 m behind you, the zip ties were a hand-rolled IK with
   typed bone lengths, and none of them knew what was behind the person they
   were throwing. Here there is one of each:

     body(a)        the actor adapter: every actor shape in the game (player,
                    survival bot, city ped/cop, prison inmate/guard, soldier)
                    answers the same questions.
     contacts(ch)   where on a body a hand goes: collar, nape, throat, upper
                    arm, wrist crease, pocket, thigh... read off the rig's LIVE
                    joint matrices and its own profile, so a woman's collar and
                    a child's wrist are their own.
     sessions       every two-person verb is a CHOREOGRAPHY through the same
                    phases — approach, align, contact, drive, outcome, hold,
                    release — with hands actually ON the contact points (the
                    late pass solves them there with CBZ.charArmTo and checks
                    the residual), a drive where the grabber braces and the
                    target's body reacts, and an outcome the WORLD picks.
     context()      what is in front of a body: a wall, a waist-high rail with
                    a drop behind it, a ledge, water, a bed, a table, or open
                    ground. A shove near a ledge is a fall; a throw at a rail
                    goes over it; a throw at a wall is a slam.
     cuffs          any game can cuff anyone: a real pair of handcuffs
                    (entities/handcuffs.js) closed ON the wrists, the hands
                    behind the back side by side, solved every frame after the
                    gait. A man who is DOWN is cuffed where he lies (the
                    officer kneels on his back) and left lying: V.cuffDown.

   Late pass: CBZ.onUpdate(91) — after animChar (the actors' own updaters),
   reactions.js (89) and grapple.js (90). It moves roots, writes the hold
   poses (entities/verbposes.js), solves the grabber's hands onto the
   partner's contact points, the partner's hands onto the grabber's wrists or
   forearm where the verb calls for it, then CBZ.lockCharacterHips.

   Loads in any order, feature-detects everything, allocates nothing per
   frame once a session is running. STRIKE (systems/verbs_strike.js) hangs its
   own functions on the same namespace; nothing here overwrites a key it does
   not own.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const V = CBZ.verbs = CBZ.verbs || {};

  const PI = Math.PI, TAU = PI * 2;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };
  const lerp = (a, b, t) => a + (b - a) * t;
  function angDiff(a, b) { let d = (b - a) % TAU; if (d > PI) d -= TAU; else if (d < -PI) d += TAU; return d; }
  function lerpAngle(a, b, t) { return a + angDiff(a, b) * t; }
  function wrap(a) { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; }
  const G = () => (CBZ.TUNE && CBZ.TUNE.gravity) || 22;
  const mode = () => (CBZ.game && CBZ.game.mode) || "";
  const VP = () => CBZ.verbPoses || null;

  /* ============================================================
     THE ACTOR ADAPTER
     ============================================================ */
  function isPlayerA(a) { return !!a && (a.isPlayer === true || a === CBZ.player); }
  let _pa = null;
  function playerActor() {
    const m = mode();
    if (m === "city" && CBZ.city && CBZ.city.playerActor) return CBZ.city.playerActor;
    if (m === "survival" && CBZ.surv && CBZ.surv.playerActor) return CBZ.surv.playerActor;
    if (!_pa) {
      _pa = {
        isPlayer: true,
        get pos() { return CBZ.player ? CBZ.player.pos : null; },
        get group() { return CBZ.playerChar ? CBZ.playerChar.group : null; },
        get dead() { return !!(CBZ.player && CBZ.player.dead); },
        get hp() { return CBZ.player ? CBZ.player.hp : 100; },
        set hp(v) { if (CBZ.player) CBZ.player.hp = v; },
      };
    }
    return _pa;
  }
  // every entry point takes whatever shape of "the player" a caller holds
  function norm(a) { return isPlayerA(a) ? playerActor() : a; }
  function rigOf(a) {
    if (!a) return null;
    if (isPlayerA(a)) return CBZ.playerChar || a.char || null;
    if (a.char && a.char.parts) return a.char;
    if (a.ch && a.ch.parts) return a.ch;
    if (a.parts && a.group) return a;                 // a bare rig
    return null;
  }
  function posOf(a) {
    if (isPlayerA(a)) return (CBZ.player && CBZ.player.pos) || a.pos || null;
    if (a.parts && a.group && !a.pos) return a.group.position;
    return a.pos || (a.group && a.group.position) || (a.char && a.char.group && a.char.group.position) || null;
  }
  function scaleOf(ch) {
    const g = ch && ch.group;
    const hs = g && g.userData && g.userData.humanScale;
    if (hs > 0) return hs;
    return (ch && ch.model && ch.model.scale && ch.model.scale.x) || 1;
  }
  function measure(B) {
    const ch = B.ch;
    if (!ch || B._dimCh === ch) return;
    B._dimCh = ch;
    const P = ch.profile || {}, s = scaleOf(ch);
    B.scale = s;
    B.depth = Math.max(P.torsoD || 0.5, P.pelvisD || 0.48, P.waistD || 0) * 0.5 * s;
    /* THE BODY'S REAL EXTENT (entities/character.js TORSO block): the profile
       numbers are the boxes the shape is lofted from, but a heavy man's belly
       stands 5 cm proud of them and a muscular chest 2 cm. Every working
       distance below is built on depth, so it is read off the surface itself:
       the deepest point front and back along the centre line. */
    B.front = B.back = B.depth;
    if (ch.torsoShape && typeof ch.torsoFrontZ === "function") {
      const TS = ch.torsoShape, y0 = TS.base, y1 = TS.yN != null ? TS.yN : TS.base + (P.torsoH || 0.95);
      let fr = 0, bk = 0;
      for (let i = 0; i <= 16; i++) {
        const y = y0 + (y1 - y0) * i / 16;
        const f = ch.torsoFrontZ(0, y), b = -ch.torsoBackZ(0, y);
        if (f > fr) fr = f; if (b > bk) bk = b;
      }
      if (fr > 0 && isFinite(fr)) B.front = Math.max(B.depth, fr * s);
      if (bk > 0 && isFinite(bk)) B.back = Math.max(B.depth, bk * s);
      B.depth = Math.max(B.front, B.back);
    }
    // how much deeper than the AVERAGE body of his sex and age he is, front
    // and back (0 for average and slim): the verbs tuned on the average body
    // add exactly this where one body rests against another
    const ref = CBZ.charProfile ? CBZ.charProfile(P.fem ? "f" : "m", P.child ? P.ageYears : null, "average") : P;
    const refHalf = Math.max(ref.torsoD || 0.5, ref.pelvisD || 0.48, ref.waistD || 0) * 0.5 * s;
    B.frontX = Math.max(0, B.front - refHalf);
    B.backX = Math.max(0, B.back - refHalf);
    B.widthX = Math.max(0, B.width - Math.max(ref.torsoW || 0.92, ref.pelvisW || 0.84) * 0.5 * s);
    B.width = Math.max(P.torsoW || 0.92, P.pelvisW || 0.84) * 0.5 * s;
    B.radius = Math.max(B.depth, B.width);
    B.height = (ch.metric && ch.metric.height) || 2.6 * (P.statureMul || 1) * s;
    const hipY = ch.hipY || 0.95;
    B.hipY = hipY * s;
    B.shoulderY = (hipY - 0.005 + (P.torsoH || 0.95) - 0.055) * s;
    B.arm = (CBZ.charArmTo && CBZ.charArmTo.span) ? CBZ.charArmTo.span(ch, "r")
      : ((P.armUp || 0.46) + (P.armLo || 0.46)) * 0.985 * s;
    if (!(B.arm > 0.2)) B.arm = ((P.armUp || 0.46) + (P.armLo || 0.46)) * 0.985 * s;
  }
  function makeBody(a) {
    const B = {
      a: a, ch: null, pos: null, isPlayer: false,
      radius: 0.32, depth: 0.18, width: 0.32, height: 1.82, arm: 0.63, scale: 0.7,
      hipY: 0.665, shoulderY: 1.29, front: 0.18, back: 0.18, frontX: 0, backX: 0, widthX: 0, _dimCh: null, _yawLock: null,
    };
    B.yaw = function () {
      if (B._yawLock != null) return B._yawLock;
      const ch = B.ch;
      return ch && ch.group ? ch.group.rotation.y : (a.yaw || 0);
    };
    B.face = function (yaw, k) {
      const ch = B.ch;
      if (!ch || !ch.group) return;
      ch.group.rotation.y = k >= 1 ? yaw : lerpAngle(ch.group.rotation.y, yaw, k);
    };
    B.dead = function () { return B.isPlayer ? !!(CBZ.player && CBZ.player.dead) : !!a.dead; };
    B.down = function () {
      const o = B.isPlayer ? CBZ.player : a;
      const p = o && o._phys;
      if (p && (p.down > 0 || p.air)) return true;
      if (!B.isPlayer && a.ko > 0) return true;
      if (a._verbDown) return true;
      const ch = B.ch;
      // STRIKE's rig fall (entities/meleeposes.js) is on until he is back up
      if (ch && (ch.koPose || (ch.fall && ch.fall.on))) return true;
      return false;
    };
    B.hpRatio = function () {
      const o = B.isPlayer ? CBZ.player : a;
      const hp = o && o.hp, mx = (o && (o.maxHp || o.hpMax)) || 100;
      return hp == null ? 1 : clamp01(hp / mx);
    };
    return B;
  }
  function body(a) {
    if (!a) return null;
    let B = a._vb;
    if (!B || B.a !== a) {
      B = makeBody(a);
      try { a._vb = B; } catch (e) { /* frozen adapter: still works, just uncached */ }
    }
    B.isPlayer = isPlayerA(a);
    B.ch = rigOf(a);
    B.pos = posOf(a);
    measure(B);
    return B;
  }
  // write an actor's root. The player's rig follows CBZ.player.pos, so both move.
  function setPos(B, x, y, z) {
    const p = B.pos;
    if (!p) return;
    p.x = x; if (y != null) p.y = y; p.z = z;
    if (B.isPlayer && B.ch && B.ch.group && B.ch.group.position !== p) {
      B.ch.group.position.x = x; if (y != null) B.ch.group.position.y = y; B.ch.group.position.z = z;
    }
  }
  /* MOVE a body to (x, y, z) through THE ONE MOVER (systems/bodymove.js
     CBZ.bodyMove): swept from where it is, stopped on the first face it
     meets (a wall, a shut door leaf), the rest of the step slid along it,
     overlap cleared. setPos is the RELOCATION (an authored spot); this is
     every move a verb makes. o: the mover's options ({posture, radius,
     feet, height, clear}); returns its result (hit/pushed + normal). */
  const _mvRes = { hit: false, nx: 0, nz: 0, c: null, pushed: false, landed: false, y: 0, floor: 0 };
  const _mvO = { posture: "stand", radius: 0.3, feet: 0.42, height: 1.7, cars: true, clear: true, out: _mvRes };
  const _holdO = { posture: "stand", radius: 0.3, feet: 0.42, height: 1.7, cars: true, clear: true, out: _mvRes };
  function moveBody(B, x, y, z, posture, radius, feet, clear) {
    const p = B.pos;
    if (!p) return _mvRes;
    if (!CBZ.bodyMove) { _mvRes.hit = _mvRes.pushed = false; setPos(B, x, y, z); return _mvRes; }
    _mvO.posture = posture || "stand";
    _mvO.radius = radius || (B.isPlayer ? 0.38 : B.radius * 0.9);
    _mvO.feet = feet != null ? feet : (_mvO.posture === "stand" ? 0.42 : 0.2);
    _mvO.height = _mvO.posture === "stand" ? 1.7 : 0.7;
    _mvO.clear = clear !== false;
    CBZ.bodyMove(p, x - p.x, 0, z - p.z, _mvO);
    setPos(B, p.x, y, p.z);
    return _mvRes;
  }
  function groundY(x, z, fromY) {
    if (CBZ.groundAt) { const g = CBZ.groundAt(x, z, fromY); if (isFinite(g)) return g; }
    if (CBZ.floorAt) { const g = CBZ.floorAt(x, z, fromY); if (isFinite(g)) return g; }
    return fromY != null ? fromY : 0;
  }
  /* THE HELD MAN'S FLOOR ON A STAIR. A body held, walked or dragged by A sits
     up to a metre ahead of or behind him; on a flight that is up to 0.7 m of
     rise, past groundAt's 0.45 step from A's feet — so the ramp under him
     read as "too high", groundAt answered the landing below, and he dropped
     through the treads going up (and hung in the air going down). On a
     flight the reach grows with the offset (a stair is never steeper than
     ~40°); off one it stays a step, so he never pops onto a table top. */
  function heldGround(x, z, A) {
    let reach = 0.45;
    const ST = CBZ.stairs;
    if (ST && ST.flightAt && (ST.flightAt(x, z, A.pos.y) || ST.flightAt(A.pos.x, A.pos.z, A.pos.y))) {
      reach += Math.min(1.0, Math.hypot(x - A.pos.x, z - A.pos.z) * 0.9);
    }
    return groundY(x, z, A.pos.y + reach);
  }

  /* ============================================================
     CONTACT POINTS — world space, off the live joint matrices
     ============================================================ */
  const F_BODY = 0, F_NECK = 1, F_LA = 2, F_RA = 3, F_LOWLA = 4, F_LOWRA = 5, F_LEGL = 6, F_LEGR = 7;
  const CP = [
    // the contract's set
    "collarL", "collarR", "nape", "throat", "chest", "back", "upperArmL", "upperArmR",
    "wristL", "wristR", "waistL", "waistR", "hipL", "hipR", "headCenter", "jaw", "liver",
    "ribsL", "ribsR", "belt",
    // what the verbs below also put hands on
    "chestL", "chestR", "backCollar", "shoulderTopL", "shoulderTopR", "lowBackL", "lowBackR",
    "neckSideL", "neckSideR", "napeL", "napeR", "forearmL", "forearmR", "elbowL", "elbowR", "cuffGripL", "cuffGripR",
    "pocketL", "pocketR", "seatL", "seatR", "thighL", "thighR", "thighBackL", "thighBackR",
  ];
  const CPI = Object.create(null);
  for (let i = 0; i < CP.length; i++) CPI[CP[i]] = i;
  V.CONTACTS = CP;

  /* WHERE HIS JOINTS ARE NOW, seen or not. updateMatrixWorld leaves a body that is not drawn with the matrices it had last
     (core/matrixskip.js), and yours is not drawn when the camera is close. Carried through a low door he was measured where
     he hung instead of at the origin, was to be held at (0, 0, 0), and every second frame threw the two of them ten metres
     across the house. */
  const world = function (o) { if (CBZ.rigWorld) CBZ.rigWorld(o); else o.updateMatrixWorld(true); };

  // Local coordinates (model units) of every point in its joint frame, built
  // once per rig from ITS profile. [frame, x, y, z] per point.
  function localTable(ch) {
    if (ch._vcl && ch._vclP === ch.profile) return ch._vcl;
    const P = ch.profile || {};
    const hipY = ch.hipY || 0.95;
    const base = hipY - 0.005, torsoH = P.torsoH || 0.95;
    const neckY = base + torsoH - 0.015, shY = neckY - 0.04;
    const hd = (P.torsoD || 0.5) / 2, hw = (P.torsoW || 0.92) / 2;
    const waistH = (P.waistShare || 0) * torsoH, chestBot = base + waistH;
    const wd = waistH > 0 ? (P.waistD || P.torsoD || 0.5) / 2 : hd;
    const ww = waistH > 0 ? (P.waistW || P.torsoW || 0.92) / 2 : hw;
    const pd = (P.pelvisD || 0.48) / 2, pw = (P.pelvisW || 0.84) / 2;
    const hs = P.headSize || 0.6, armW = P.armW || 0.3, armUp = P.armUp || 0.46, armLo = P.armLo || 0.46;
    const legW = P.legW || 0.34, legUp = P.legUp || 0.48, armX = P.armX || 0.62;
    const collarTop = neckY - 0.04 + (P.collarH || 0.18) / 2;
    const yoke = Math.max(P.collarD || 0.52, (P.torsoD || 0.5) + 0.02) / 2;
    const lm = CBZ.charArmLandmarks ? CBZ.charArmLandmarks(ch) : null;
    const wristY = lm ? lm.wrist : (P.handH || 0.2) - armLo + 0.04;
    const waistY = waistH > 0 ? base + waistH * 0.5 : base + 0.18;
    const back = Math.max(wd, pd);
    const T = new Float32Array(CP.length * 4);
    function put(name, f, x, y, z) { const i = CPI[name] * 4; T[i] = f; T[i + 1] = x; T[i + 2] = y; T[i + 3] = z; }
    put("collarL", F_BODY, 0.15, neckY - 0.11, hd + 0.035);
    put("collarR", F_BODY, -0.15, neckY - 0.11, hd + 0.035);
    put("nape", F_NECK, 0, hs * 0.22, -hs * 0.5 - 0.01);
    put("throat", F_NECK, 0, 0.02, hs * 0.34);
    put("chest", F_BODY, 0, shY - 0.30, hd + 0.01);
    put("back", F_BODY, 0, shY - 0.24, -hd - 0.01);
    put("upperArmL", F_LA, armW / 2 + 0.01, -armUp * 0.5, 0);
    put("upperArmR", F_RA, -(armW / 2 + 0.01), -armUp * 0.5, 0);
    put("wristL", F_LOWLA, 0, wristY, 0);
    put("wristR", F_LOWRA, 0, wristY, 0);
    put("waistL", F_BODY, ww + 0.01, waistY, 0);
    put("waistR", F_BODY, -(ww + 0.01), waistY, 0);
    put("hipL", F_BODY, pw * 0.6, hipY - 0.02, pd + 0.01);
    put("hipR", F_BODY, -pw * 0.6, hipY - 0.02, pd + 0.01);
    put("headCenter", F_NECK, 0, hs * 0.5, 0);
    put("jaw", F_NECK, 0, hs * 0.1, hs * 0.5 + 0.005);
    put("liver", F_BODY, -(hw + 0.01), chestBot + 0.10, hd * 0.35);
    put("ribsL", F_BODY, hw + 0.01, shY - 0.38, 0.03);
    put("ribsR", F_BODY, -(hw + 0.01), shY - 0.38, 0.03);
    put("belt", F_BODY, 0, base + 0.06, back + 0.01);
    put("chestL", F_BODY, 0.20, shY - 0.26, hd + 0.015);
    put("chestR", F_BODY, -0.20, shY - 0.26, hd + 0.015);
    put("backCollar", F_BODY, 0, neckY - 0.02, -yoke - 0.015);
    put("shoulderTopL", F_BODY, armX * 0.62, collarTop + 0.005, 0);
    put("shoulderTopR", F_BODY, -armX * 0.62, collarTop + 0.005, 0);
    put("lowBackL", F_BODY, 0.15, base + 0.14, -back - 0.01);
    put("lowBackR", F_BODY, -0.15, base + 0.14, -back - 0.01);
    put("neckSideL", F_NECK, hs * 0.5 + 0.01, hs * 0.06, hs * 0.08);
    put("neckSideR", F_NECK, -(hs * 0.5 + 0.01), hs * 0.06, hs * 0.08);
    put("napeL", F_NECK, hs * 0.28, hs * 0.38, -hs * 0.5 - 0.01);          // back of the head, one side
    put("napeR", F_NECK, -hs * 0.28, hs * 0.38, -hs * 0.5 - 0.01);
    put("forearmL", F_LOWLA, 0, -armLo * 0.72, 0);
    put("forearmR", F_LOWRA, 0, -armLo * 0.72, 0);
    put("elbowL", F_LOWLA, 0, -armLo * 0.22, 0);
    put("elbowR", F_LOWRA, 0, -armLo * 0.22, 0);
    put("cuffGripL", F_LOWLA, 0, wristY + 0.12, 0);
    put("cuffGripR", F_LOWRA, 0, wristY + 0.12, 0);
    put("pocketL", F_BODY, pw + 0.01, hipY - 0.06, 0.03);
    put("pocketR", F_BODY, -(pw + 0.01), hipY - 0.06, 0.03);
    put("seatL", F_BODY, pw * 0.52, hipY + 0.03, -pd - 0.012);             // the back pockets
    put("seatR", F_BODY, -pw * 0.52, hipY + 0.03, -pd - 0.012);
    // anatomical left leg is parts.rl (+X), right is parts.ll (-X)
    put("thighL", F_LEGL, legW / 2 + 0.01, -legUp * 0.45, 0);
    put("thighR", F_LEGR, -(legW / 2 + 0.01), -legUp * 0.45, 0);
    put("thighBackL", F_LEGL, 0, -legUp * 0.55, -legW / 2 - 0.01);
    put("thighBackR", F_LEGR, 0, -legUp * 0.55, -legW / 2 - 0.01);
    /* THE SHAPED BODY (entities/character.js TORSO block): the collar, the
       shoulder tops and the chest/back are a real surface now, not the old
       box faces + the slab. Re-seat the points that sit ON the torso so a hand
       lands on cloth, not a few centimetres in front of it (or inside it). */
    const TS = ch.torsoShape;
    if (TS && typeof ch.torsoFrontZ === "function") {
      const fz = (x, y) => ch.torsoFrontZ(x, y), bz = (x, y) => ch.torsoBackZ(x, y);
      const topAt = (x) => {                      // the shoulder's top surface over |x|
        let y = TS.shoulderY;
        for (let k = 0; k < 40; k++) { const yy = TS.shoulderY + (TS.yN - TS.shoulderY) * k / 40; if (TS.at(yy).a >= Math.abs(x)) y = yy; }
        return y;
      };
      const cy = TS.yN - TS.tf - 0.05 * TS.vs;
      put("collarL", F_BODY, 0.15, cy, fz(0.15, cy) + 0.03);
      put("collarR", F_BODY, -0.15, cy, fz(-0.15, cy) + 0.03);
      put("chest", F_BODY, 0, shY - 0.30, fz(0, shY - 0.30) + 0.01);
      put("back", F_BODY, 0, shY - 0.24, bz(0, shY - 0.24) - 0.01);
      put("chestL", F_BODY, 0.20, shY - 0.26, fz(0.20, shY - 0.26) + 0.015);
      put("chestR", F_BODY, -0.20, shY - 0.26, fz(-0.20, shY - 0.26) + 0.015);
      put("backCollar", F_BODY, 0, TS.yN - 0.02, bz(0, TS.yN - 0.02) - 0.015);
      // (a body carried over the shoulder still rests on the old column top: the
      // grip and the two torsos stay where the carry solve was tuned)
      put("shoulderTopL", F_BODY, armX * 0.62, Math.max(topAt(armX * 0.62) + 0.01, neckY + 0.02), 0);
      put("shoulderTopR", F_BODY, -armX * 0.62, Math.max(topAt(armX * 0.62) + 0.01, neckY + 0.02), 0);
    }
    ch._vcl = T; ch._vclP = ch.profile;
    return T;
  }
  function frameOf(ch, f) {
    switch (f) {
      case F_BODY: return ch.body;
      case F_NECK: return ch.neck || ch.body;
      case F_LA: return ch.parts && ch.parts.la;
      case F_RA: return ch.parts && ch.parts.ra;
      case F_LOWLA: return ch.low && ch.low.la;
      case F_LOWRA: return ch.low && ch.low.ra;
      case F_LEGL: return ch.parts && ch.parts.rl;
      case F_LEGR: return ch.parts && ch.parts.ll;
    }
    return ch.body;
  }
  // one point, world space. `fresh` = the caller already updated the matrices.
  function contactPoint(ch, name, out, fresh) {
    const i = CPI[name];
    if (i == null || !ch || !ch.body) return null;
    const T = localTable(ch), j = i * 4;
    const fr = frameOf(ch, T[j]);
    if (!fr) return null;
    if (!fresh) world(ch.group);
    return out.set(T[j + 1], T[j + 2], T[j + 3]).applyMatrix4(fr.matrixWorld);
  }
  // every point, into a reused object of Vector3s
  function contacts(ch, out) {
    if (!ch || !ch.body) return null;
    out = out || ch._vc;
    if (!out) {
      out = ch._vc = {};
      for (let i = 0; i < CP.length; i++) out[CP[i]] = new THREE.Vector3();
    }
    world(ch.group);
    const T = localTable(ch);
    for (let i = 0; i < CP.length; i++) {
      const j = i * 4, fr = frameOf(ch, T[j]);
      const v = out[CP[i]] || (out[CP[i]] = new THREE.Vector3());
      if (fr) v.set(T[j + 1], T[j + 2], T[j + 3]).applyMatrix4(fr.matrixWorld);
    }
    return out;
  }

  /* THE HAND THAT TOUCHES. Bodies wear the first-person hand now (character.js
     HANDS block): it hangs from the wrist crease and a HOLD pose slides it so
     its grip centre sits near the socket. What must land on a collar is the
     closed hand's grip centre (or the palm of an open hand), not the socket
     charArmTo places, so the solve walks the socket until THAT point lands. */
  const HOLD = { pistol: 1, grip: 1, support: 1, cupover: 1, wheel: 1 };
  function handMesh(ch, arm) {
    const part = ch && ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra);
    const m = part && part.userData && part.userData.cap;
    return m && m.userData && m.userData.fit ? m : null;
  }
  function handPoint(ch, arm, out) {
    const m = handMesh(ch, arm), H = CBZ.fpHands;
    if (!m || !H) {
      const s = ch.sockets && (arm === "l" ? ch.sockets.leftHand : ch.sockets.rightHand);
      if (!s) return null;
      s.updateWorldMatrix(true, false);
      return s.getWorldPosition(out);
    }
    const pose = m.userData.handPose;
    if (HOLD[pose] && H.gripCentre) { H.gripCentre(pose, out); if (m.userData.side < 0) out.x = -out.x; }
    // a planted palm / a pressing finger touches with its own contact point (fphands.contactOf)
    else if ((pose === "plant" || pose === "point") && H.contactOf) { H.contactOf(pose, out); if (m.userData.side < 0) out.x = -out.x; }
    else { const L = (H.PALM && H.PALM.len) || 0.096; out.set(0, 0, -L * (pose === "fist" ? 0.75 : 0.62)); }
    m.updateWorldMatrix(true, false);
    return out.applyMatrix4(m.matrixWorld);
  }
  function setHand(ch, arm, pose) {
    if (!ch || !pose) return;
    if (typeof ch.setHandPose === "function") ch.setHandPose(arm, pose);
    else if (CBZ.charSetHandPose) CBZ.charSetHandPose(ch, arm, pose);
  }
  function handPoseOf(ch, arm) { const m = handMesh(ch, arm); return m ? m.userData.handPose : null; }
  /* THE SHOULDER STAYS IN ITS SOCKET.
     OWNER: "When grabbing someone, my arms fully detach from my body."
     A shoulder can lead a reach by about 8 cm. It was given 17, and measured
     from wherever the last solve had left it, so each picture put some more
     on top: 27 cm in front of his own coat and still going. Now it is LEAD,
     all told, from the joint the arm is built on. What is out of reach after
     that the two BODIES close (closeUp, below); if they cannot, the hand
     stops short. Body units: the 8 cm are an average man's. */
  const LEAD = 0.115;
  // (cuffed behind the back the joints themselves sit further back: verbposes cuffArms)
  const socketZ = (ch, ud) => ch.cuffed && ud._armRestZ < 0 ? ud._armRestZ : 0;
  const leadOf = (ud) => ud.pushMax > 0 ? Math.min(LEAD, ud.pushMax) : LEAD;
  // how far past this arm's easy reach a point lies, its shoulder in its socket (body units; < 0: within it); _gP.z: how far ahead of him, of 1
  const _gH = new THREE.Vector3(), _gP = new THREE.Vector3();
  function armGap(ch, arm, point) {
    const part = arm === "l" ? ch.parts.la : ch.parts.ra, low = part && part.userData.low;
    if (!low || !ch.body || !handPoint(ch, arm, _gH)) return 0;
    low.updateWorldMatrix(true, false); low.worldToLocal(_gH);
    ch.body.worldToLocal(_gP.copy(point));
    _gP.sub(part.position); _gP.z += part.position.z - socketZ(ch, part.userData);
    const d = _gP.length() || 1; _gP.multiplyScalar(1 / d);
    return d - (_gH.length() - low.position.y) * 0.97;
  }

  /* PUT THIS HAND THERE. CBZ.charArmTo first, aimed so the HAND POINT lands,
     not the socket.
     Its closed form has two limits a two-person verb runs into: no roll on the
     upper arm (the elbow always hangs in the vertical plane through the
     shoulder, so an arm cannot go AROUND a neck) and a shoulder roll capped
     short of 90 degrees (so a hand cannot cross the body's midline at chest
     height: a hostage's hand to his own throat). When a verb names an elbow
     POLE, or charArmTo leaves the hand off target, solveArm below does it
     exactly. Returns the hand point's residual in metres. */
  const _hp = new THREE.Vector3(), _hs = new THREE.Vector3(), _ht = new THREE.Vector3();
  function handTo(ch, arm, point, k, pole, steady) {
    if (!ch.parts) return null;
    const part = arm === "l" ? ch.parts.la : ch.parts.ra;
    if (!part) return null;
    if (!steady && !pole && CBZ.charArmTo) {
      const sock = ch.sockets && (arm === "l" ? ch.sockets.leftHand : ch.sockets.rightHand);
      const ud = part.userData, old = ud._armRestZ, max = ud.pushMax;
      ud._armRestZ = socketZ(ch, ud); ud.pushMax = leadOf(ud);
      _ht.copy(point);
      let r = null;
      const iters = k >= 0.999 ? 3 : 1;
      for (let i = 0; i < iters; i++) {
        if (sock && handPoint(ch, arm, _hp)) {
          sock.updateWorldMatrix(true, false);
          sock.getWorldPosition(_hs);
          _ht.copy(point).sub(_hp).add(_hs);          // where the socket must go
        }
        r = CBZ.charArmTo(ch, _ht, arm, k);
        if (r == null) break;
      }
      ud._armRestZ = old; ud.pushMax = max;
      if (r != null && handPoint(ch, arm, _hp)) {
        const res = _hp.distanceTo(point);
        if (res < 0.012 || k < 0.999) return res;
      }
    }
    solveArm(ch, arm, point, k, pole);
    return handPoint(ch, arm, _hp) ? _hp.distanceTo(point) : null;
  }
  /* The exact two-bone solve, in quaternions (no Euler limits): the elbow
     angle from the triangle shoulder / elbow / HAND POINT (which is rigid in
     the elbow frame, whatever the hand pose), then the one shoulder rotation
     that points the chain at the target, then a twist about the shoulder->hand
     line that puts the elbow toward the pole (default: down, out, a little
     back, the way a relaxed elbow hangs). */
  const _sT = new THREE.Vector3(), _sF = new THREE.Vector3(), _sU = new THREE.Vector3(), _sE = new THREE.Vector3();
  const _sP = new THREE.Vector3(), _sW = new THREE.Vector3(), _sC = new THREE.Vector3();
  const _sQ = new THREE.Quaternion(), _sQ2 = new THREE.Quaternion(), _sQb = new THREE.Quaternion();
  function solveArm(ch, arm, point, k, pole) {
    const part = arm === "l" ? ch.parts.la : ch.parts.ra;
    const low = part && part.userData && part.userData.low;
    if (!low || !ch.body || !handPoint(ch, arm, _hp)) return;
    const side = arm === "l" ? 1 : -1;
    const kk = k == null ? 1 : Math.max(0, Math.min(1, k));
    // the hand point, rigid in the ELBOW frame
    low.updateWorldMatrix(true, false);
    _sF.copy(_hp); low.worldToLocal(_sF);
    // the target, in the shoulder's parent (body) frame, from the shoulder
    ch.body.updateWorldMatrix(true, false);
    _sT.copy(point); ch.body.worldToLocal(_sT);
    const z0 = socketZ(ch, part.userData);
    _sW.set(_sT.x - part.position.x, _sT.y - part.position.y, _sT.z - z0);
    let d = _sW.length();
    if (d < 1e-4) return;
    const L1 = -low.position.y;
    const fy = _sF.y, fz = _sF.z, R = Math.hypot(fy, fz);
    const Fn2 = _sF.lengthSq();
    // out of reach: lead with the shoulder, from its socket, LEAD at the most
    const dMax = Math.sqrt(L1 * L1 + Fn2 + 2 * L1 * R) * 0.998;
    const push = _sW.z > 0 ? Math.max(0, Math.min(leadOf(part.userData), d - dMax)) : 0;
    part.position.z += (z0 + push - part.position.z) * kk;
    _sW.copy(_sT).sub(part.position); d = _sW.length();
    if (d < 1e-4) return;
    const dMin = Math.sqrt(Math.max(1e-6, L1 * L1 + Fn2 - 2 * L1 * R)) * 1.02;
    const dd = Math.max(dMin, Math.min(dMax, d));
    // |e0 + Rx(t) f|^2 = dd^2  ->  fy cos t - fz sin t = c
    const c = (L1 * L1 + Fn2 - dd * dd) / (2 * L1);
    const phi = Math.atan2(fz, fy);
    const ac = Math.acos(Math.max(-1, Math.min(1, c / (R || 1e-6))));
    let t1 = ac - phi, t2 = -ac - phi;
    t1 = wrap(t1); t2 = wrap(t2);
    // the elbow folds FORWARD only (x <= 0): take the solution that does
    let th = (t1 <= 0.02 && (t2 > 0.02 || t1 > t2)) ? t1 : t2;
    if (th > 0.02) th = 0.02;
    // the chain, shoulder to hand, in the upper arm's frame
    const ct = Math.cos(th), st = Math.sin(th);
    _sU.set(_sF.x, -L1 + fy * ct - fz * st, fy * st + fz * ct).normalize();
    _sW.normalize();
    _sQ.setFromUnitVectors(_sU, _sW);
    // twist about the target line so the elbow faces the pole
    _sE.set(0, -L1, 0).applyQuaternion(_sQ);
    if (pole) { _sP.copy(pole); ch.body.worldToLocal(_sP); _sP.sub(part.position); }
    else _sP.set(side * 0.45, -1, -0.35);
    _sE.addScaledVector(_sW, -_sE.dot(_sW));
    _sP.addScaledVector(_sW, -_sP.dot(_sW));
    if (_sE.lengthSq() > 1e-8 && _sP.lengthSq() > 1e-8) {
      _sE.normalize(); _sP.normalize();
      let ang = Math.acos(Math.max(-1, Math.min(1, _sE.dot(_sP))));
      if (_sC.crossVectors(_sE, _sP).dot(_sW) < 0) ang = -ang;
      _sQ2.setFromAxisAngle(_sW, ang);
      _sQ.premultiply(_sQ2);
    }
    if (kk >= 0.999) part.quaternion.copy(_sQ);
    else { _sQb.copy(part.quaternion); _sQb.slerp(_sQ, kk); part.quaternion.copy(_sQb); }
    low.rotation.x += (th - low.rotation.x) * kk;
    low.rotation.y += (0 - low.rotation.y) * kk;
    low.rotation.z += (0 - low.rotation.z) * kk;
    world(part);
  }

  /* ============================================================
     WORLD CONTEXT — what is in front of this body
     ============================================================ */
  const _cols = [];
  const _ctx = { kind: "open", point: { x: 0, y: 0, z: 0 }, dist: 0, drop: 0, surfaceY: 0, obj: null, top: 0 };
  function isWater(x, y, z) {
    if (CBZ.waterSubmergence) {
      const d = CBZ.waterSubmergence(x, y + 0.05, z);
      if (d > 0.45) return true;
    }
    if (mode() === "city" && CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)) return true;
    return false;
  }
  // ray (px,pz)+(dx,dz)t vs a collider footprint padded by `pad`; entry t or -1
  // (physics.js's per-box primitive: oriented boxes in their own frame)
  // (studio pages run without physics.js — the local slab below is the same math)
  function rayHit(c, px, pz, dx, dz, pad) {
    if (CBZ.colliderRayT2) return CBZ.colliderRayT2(c, px, pz, dx, dz, pad, 1e9);
    let ox = px, oz = pz, vx = dx, vz = dz, minX, maxX, minZ, maxZ;
    if (c.yaw && c.hw != null) {
      const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
      const rx = px - c.cx, rz = pz - c.cz;
      ox = rx * co - rz * si; oz = rx * si + rz * co;
      vx = dx * co - dz * si; vz = dx * si + dz * co;
      minX = -c.hw - pad; maxX = c.hw + pad; minZ = -c.hd - pad; maxZ = c.hd + pad;
    } else {
      if (c.minX == null) return -1;
      minX = c.minX - pad; maxX = c.maxX + pad; minZ = c.minZ - pad; maxZ = c.maxZ + pad;
    }
    let t0 = -1e9, t1 = 1e9;
    if (Math.abs(vx) < 1e-9) { if (ox < minX || ox > maxX) return -1; }
    else { let a = (minX - ox) / vx, b = (maxX - ox) / vx; if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
    if (Math.abs(vz) < 1e-9) { if (oz < minZ || oz > maxZ) return -1; }
    else { let a = (minZ - oz) / vz, b = (maxZ - oz) / vz; if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
    if (t1 < t0 || t1 < 0) return -1;
    return t0 < 0 ? 0 : t0;
  }
  function setCtx(o, kind, px, pz, dx, dz, t, feetY) {
    o.kind = kind; o.dist = t;
    o.point.x = px + dx * t; o.point.z = pz + dz * t; o.point.y = feetY;
  }
  /* context(pos, dir, reach, out) -> { kind, point, dist, drop, surfaceY, obj }
     kind: "wall" | "rail" | "ledge" | "water" | "bed" | "table" | "open" —
     the NEAREST of them along dir within reach wins. */
  function context(pos, dir, reach, out) {
    const o = out || _ctx;
    const px = pos.x, pz = pos.z, feetY = pos.y || 0;
    let dx = dir.x, dz = dir.z;
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    reach = reach > 0 ? reach : 1.5;
    o.kind = "open"; o.dist = reach; o.drop = 0; o.surfaceY = feetY; o.obj = null; o.top = 0;
    o.point.x = px + dx * reach; o.point.z = pz + dz * reach; o.point.y = feetY;
    let best = reach + 1e-3;
    const cityOn = mode() === "city";
    const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    // 1) SOLIDS along the line: a wall, or something waist-high
    if (CBZ.queryCollidersNear) {
      const list = CBZ.queryCollidersNear(px + dx * reach * 0.5, pz + dz * reach * 0.5, reach * 0.5 + 1.2, _cols);
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c || (c._city && !cityOn) || (c._prison && !prisonOn)) continue;
        if (c.noVerb || c.walkable) continue;
        const t = rayHit(c, px, pz, dx, dz, 0.28);
        if (t < 0 || t >= best) continue;
        const y0 = c.y0 != null ? c.y0 : -1e9, y1 = c.y1 != null ? c.y1 : 1e9;
        if (y0 > feetY + 1.5) continue;                    // overhead: an awning, a sill above
        const top = y1 - feetY;
        if (top < 0.42) continue;                          // a kerb, a step: walked over, not hit
        let kind;
        if (top > 1.3) kind = "wall";
        else {
          // waist-high: what is BEYOND it decides rail / table / low wall
          const bx = px + dx * (t + 0.9), bz = pz + dz * (t + 0.9);
          const gB = groundY(bx, bz, feetY + 0.3);
          const drop = feetY - gB;
          if (drop > 0.5 || isWater(bx, gB, bz)) { kind = "rail"; o.drop = Math.max(0, drop); }
          else if (top <= 1.0) { kind = "table"; o.surfaceY = y1; }
          else kind = "wall";
        }
        best = t;
        setCtx(o, kind, px, pz, dx, dz, t, feetY);
        o.obj = c; o.top = y1;
        if (kind !== "table") o.surfaceY = feetY;
      }
    }
    // 2) THE GROUND along the line: a drop is a ledge, water is water
    const step = 0.2;
    let prevG = feetY;
    for (let s = step; s < best + 1e-4 && s <= reach + 1e-4; s += step) {
      const x = px + dx * s, z = pz + dz * s;
      const g = groundY(x, z, feetY + 0.3);
      if (isWater(x, Math.min(g, feetY), z)) {
        best = s; setCtx(o, "water", px, pz, dx, dz, s, feetY);
        o.drop = Math.max(0, feetY - g); o.obj = null;
        o.surfaceY = CBZ.waterSubmergence ? g + CBZ.waterSubmergence(x, g, z) : g;
        break;
      }
      if (feetY - g > 1.0) {
        best = s - step * 0.5; setCtx(o, "ledge", px, pz, dx, dz, best, feetY);
        o.drop = feetY - g; o.surfaceY = g; o.obj = null;
        break;
      }
      prevG = g;
    }
    // 3) A BED within reach, roughly on the line
    if (CBZ.propNearestBed) {
      const mx = px + dx * reach * 0.5, mz = pz + dz * reach * 0.5;
      const b = CBZ.propNearestBed(mx, mz, reach * 0.5 + 1.2, feetY);
      if (b) {
        const rx = b.x - px, rz = b.z - pz;
        const along = rx * dx + rz * dz, side = Math.abs(rx * dz - rz * dx);
        const t = Math.max(0, along - 0.45);
        if (along > 0 && t < best && side < 1.1) {
          best = t; setCtx(o, "bed", px, pz, dx, dz, t, feetY);
          o.point.x = b.x; o.point.z = b.z; o.surfaceY = b.top != null ? b.top : feetY + 0.55;
          o.obj = b; o.drop = 0;
        }
      }
    }
    // 4) A TABLE-HEIGHT deck (a platform top 0.45..1.0 over the feet, small)
    const plats = CBZ.platforms;
    if (plats && plats.length && plats.length < 4000) {
      for (let i = 0; i < plats.length; i++) {
        const p = plats[i];
        if (!p || p.ramp || p.minX == null) continue;
        const top = p.top - feetY;
        if (top < 0.45 || top > 1.0) continue;
        if (p.maxX - p.minX > 4 || p.maxZ - p.minZ > 4) continue;
        const t = rayHit(p, px, pz, dx, dz, 0.2);
        if (t < 0 || t >= best) continue;
        best = t; setCtx(o, "table", px, pz, dx, dz, t, feetY);
        o.surfaceY = p.top; o.obj = p; o.drop = 0;
      }
    }
    void prevG;
    return o;
  }

  /* ============================================================
     OWNERSHIP + HANDOFFS
     ============================================================ */
  function grappleSteps(a) {
    // grapple.js integrates CBZ.bots / cityPeds / cityCops / cityMedics outside the prison
    if (!CBZ.body || !a || mode() === "escape") return false;
    return (CBZ.bots && CBZ.bots.indexOf(a) >= 0) ||
      (CBZ.cityPeds && CBZ.cityPeds.indexOf(a) >= 0) ||
      (CBZ.cityCops && CBZ.cityCops.indexOf(a) >= 0) ||
      (CBZ.cityMedics && CBZ.cityMedics.indexOf(a) >= 0);
  }
  // the prison cast: entities/npc.js + guards.js skip a body V.held() names
  function prisonCast(a) {
    return mode() === "escape" && ((CBZ.npcs && CBZ.npcs.indexOf(a) >= 0) || (CBZ.guards && CBZ.guards.indexOf(a) >= 0));
  }
  /* OWN a body: its own game stops moving and animating it while a verb has it,
     and the verb animates it instead. Bodies grapple.js steps are owned through
     its _phys.heldBy (every mover already skips CBZ.body.busy); the prison cast
     through V.held(), which entities/npc.js and entities/guards.js ask. The
     player is never owned (his controller is his). */
  function own(a, tok) {
    if (!a || isPlayerA(a)) return false;
    if (grappleSteps(a) && CBZ.body.phys) {
      const p = CBZ.body.phys(a);
      p.heldBy = tok; p.down = 0; p.air = false; p.kx = p.kz = 0; p.vx = p.vy = p.vz = 0;
      return true;
    }
    return prisonCast(a);
  }
  /* a STRIKE fall (entities/meleeposes.js) ends the instant a verb picks the
     body up: the carry / drag pose owns every joint from here, and the fall's
     model offsets are refunded the way its own getup refunds them */
  function endFall(ch) {
    const f = ch && ch.fall;
    if (!f || !f.on) return;
    f.on = false; f.phase = ""; f.hold = false;
    if (CBZ.meleePoses) CBZ.meleePoses.letModel(ch);
  }
  function disown(a, tok) {
    const p = a && a._phys;
    if (p && p.heldBy === tok) p.heldBy = null;
  }
  // put the group upright again, keeping its yaw
  function uprightGroup(B) {
    const g = B.ch && B.ch.group;
    if (!g) return;
    const yaw = B._yawLock != null ? B._yawLock : g.rotation.y;
    g.rotation.order = "XYZ";
    g.rotation.set(0, yaw, 0);
    B._yawLock = null;
  }
  const _eul = new THREE.Euler(0, 0, 0, "YXZ");
  // orient a root: pitch about the body's OWN right axis after the yaw
  function orient(B, yaw, pitch, roll) {
    const g = B.ch && B.ch.group;
    if (!g) return;
    if (!pitch && !roll) {
      if (g.rotation.order !== "XYZ") g.rotation.order = "XYZ";
      g.rotation.set(0, yaw, 0);
      B._yawLock = null;
      return;
    }
    _eul.set(pitch, yaw, roll || 0, "YXZ");
    g.quaternion.setFromEuler(_eul);
    B._yawLock = yaw;
  }

  /* KNOCKDOWN HANDOFF: STRIKE's fall if it has shipped, else grapple's
     physics knockdown for the bodies grapple integrates, else our own lie +
     get-up for everybody else (prison, studio pages). */
  // lying: he is ALREADY on his back (a landing, a tackle, a body set down),
  // so the fall starts at "down" instead of standing him up to fall again
  /* A BODY TIPPED OVER ABOUT ITS FEET lies with its root at the heels; the fall that takes
     it over lies with the root under the hips. Handed over as it was, he shot two thirds
     of a metre along the floor and up out of it in the frame he was let go. The root goes
     to where his hips are, and the pose is eased out of the one he had. */
  const _kh = new THREE.Vector3(), _kh2 = new THREE.Vector3();
  function rootToHips(B) {
    const g = B.ch.group, P = B.ch.parts;
    if (!P || !P.ll || !P.rl || Math.cos(g.rotation.x) * Math.cos(g.rotation.z) > 0.7) { uprightGroup(B); return; }
    world(g); P.ll.getWorldPosition(_kh).add(P.rl.getWorldPosition(_kh2)).multiplyScalar(0.5);
    const x = _kh.x, y = _kh.y, z = _kh.z;
    if (CBZ.rigEase) CBZ.rigEase(B.ch, g);
    // (the pose he was held in goes with the hands: let fade after them, it was written over his fall every frame
    // for a third of a second, and his legs stood sixty centimetres down in the road)
    if (VP() && VP().kill) VP().kill(B.ch);
    uprightGroup(B);
    moveBody(B, x, groundY(x, z, y + 0.3), z, "lie");
  }
  /* ..AND THE OTHER WAY ABOUT, when hands take hold of a man who lies in his own fall (the lie is in his rig, his root
     is level under his hips). A hold turns him about his heels: taken as he was he stood up straight in the frame he
     was touched, and was leaned back from there. His root goes to his heels, tipped flat, and his joints are eased
     out of the lie. */
  function rootToHeels(B) {
    const ch = B.ch, g = ch && ch.group, f = ch && ch.fall, P = ch && ch.parts;
    if (!g || !f || !f.on || !P || !P.ll || !P.rl || !ch.head || Math.cos(g.rotation.x) * Math.cos(g.rotation.z) < 0.7) return false;
    world(g); P.ll.getWorldPosition(_kh).add(P.rl.getWorldPosition(_kh2)).multiplyScalar(0.5);
    ch.head.getWorldPosition(_kh2).sub(_kh);
    const l = Math.hypot(_kh2.x, _kh2.z); if (l < 0.35) return false;               // (kneeling, or sat up: he is not lying)
    const hx = _kh2.x / l, hz = _kh2.z / l, x = _kh.x - hx * B.hipY, z = _kh.z - hz * B.hipY, y = groundY(_kh.x, _kh.z, _kh.y + 0.3);
    if (CBZ.rigEase) CBZ.rigEase(ch, g);
    endFall(ch);
    orient(B, Math.atan2(-hx, -hz), -PI / 2, 0);
    setPos(B, x, y, z);
    return true;
  }
  function knock(a, dir, dur, lying) {
    if (!a) return;
    const B = body(a), g0 = B.ch && B.ch.group;
    // set down on his feet he is not lying, whatever he was when he was picked up: he goes down from there
    if (lying && g0 && Math.cos(g0.rotation.x) * Math.cos(g0.rotation.z) > 0.7) { lying = false; uprightGroup(B); if (a._bf && a._bf.on && CBZ.bodyFall) CBZ.bodyFall.clear(a);
      if (grappleSteps(a) && CBZ.body.knockdown) { CBZ.body.knockdown(a, { dir: dir, t: Math.max(dur || 0, a.ko || 0), force: 1.5 }); return; }
    }
    if (a.dead && CBZ.bodyFall && B.ch) {                                  // let go of, he lies there; nobody gets up from it
      if (lying) rootToHips(B); else { uprightGroup(B); CBZ.bodyFall.clear(a); }
      if (CBZ.bodyFall.start(a, { dead: true, hold: true, force: lying ? 0 : 1, alreadyLying: !!lying, dirX: dir ? dir.x : 0, dirZ: dir ? dir.z : 0 })) {
        const f = B.ch.fall, MP = CBZ.meleePoses, R = a._bf;
        if (lying && f && MP && MP.fallTimes) { f.t = MP.fallTimes(f.variant || "back").fall; f.phase = "down"; if (R) { R.t = R.fallT; R.held = false; } }
        const ph = a._phys; if (ph) { ph.down = 9999; ph.heldBy = null; }
        CBZ.bodyFall.tick(a, 1e-4);
        return;
      }
    }
    if (lying && !B.isPlayer && layDown(a, B, dur)) return;
    if (typeof V.knockdown === "function" && V.knockdown !== ownKnock && B.ch) {
      try {
        if (lying) world(g0);
        const lie = lying ? (g0.matrixWorld.elements[9] > 0 ? "back" : "face") : undefined;      // (chest up or chest down, as he lies)
        if (lying) rootToHips(B);
        // (thrown, tackled, set down: he has had the wind knocked out of him, he is not out cold.
        // Long counts are: choked out, dropped from a height)
        V.knockdown(a, { dir: dir, dur: dur, variant: lie, ko: dur >= 2.2 });
        const f = B.ch.fall, MP = CBZ.meleePoses;
        if (lying && f && f.on && MP && MP.fallTimes) { f.t = MP.fallTimes(f.variant || "back").fall; f.phase = "down"; }
        // (and he is posed lying NOW: this frame is drawn, and between the hands that let go of him and the fall
        // that takes him over he stood up in it)
        const R = a._bf, yaw = B.yaw();
        if (lying && R && R.on && f && CBZ.bodyFall) {
          CBZ.bodyFall.resume(a); R.held = false; R.dead = !!a.dead; R.variant = f.variant; R.style = ""; R.hx = -Math.sin(yaw); R.hz = -Math.cos(yaw); R.vx = R.vz = 0;
          CBZ.bodyFall.tick(a, 1e-4);
        } else if (lying && CBZ.animChar) CBZ.animChar(B.ch, 0, 1e-4);
        return;
      } catch (e) { /* fall through */ }
    }
    if (grappleSteps(a) && CBZ.body.knockdown) {
      CBZ.body.knockdown(a, { dir: dir, t: dur, force: 2 });
      return;
    }
    ownKnock(a, dir, dur, B);
  }
  /* HE LIES, AND STAYS LYING. A man let go of on the ground was given a fall that had already ended and nobody posed him in it:
     he stood up straight in the frame the hands left him (his head from 12 cm to 1.68 m), and stood there till the next
     thing laid him down again. He is handed over as the solver hands a body over (city/ragdoll.js liveHandoff): his root to
     his hips, his head where his head is, on his back or his face as he lies, and posed at once out of the pose he is in. */
  const _ld = { dirX: 0, dirZ: 0, vx: 0, vz: 0, force: 0, landed: true, dead: false, hold: true, ko: false };
  function layDown(a, B, dur) {
    const BF = CBZ.bodyFall, ch = B.ch, g = ch && ch.group, P = ch && ch.parts;
    if (!BF || !BF.start || !g || !P || !P.ll || !P.rl || !ch.head || !CBZ.body || !CBZ.body.phys || !grappleSteps(a)) return false;
    world(g);
    P.ll.getWorldPosition(_kh).add(P.rl.getWorldPosition(_kh2)).multiplyScalar(0.5);
    ch.head.getWorldPosition(_kh2).sub(_kh);
    const l = Math.hypot(_kh2.x, _kh2.z); if (l < 0.3) return false;
    const hx = _kh2.x / l, hz = _kh2.z / l, x = _kh.x, y = _kh.y, z = _kh.z, onBack = g.matrixWorld.elements[9] > 0;
    if (CBZ.rigEase) CBZ.rigEase(ch, g);
    if (VP() && VP().kill) VP().kill(ch);
    endFall(ch); if (a._bf && a._bf.on) BF.clear(a);
    uprightGroup(B); g.rotation.y = onBack ? Math.atan2(-hx, -hz) : Math.atan2(hx, hz);
    setPos(B, x, groundY(x, z, y + 0.3), z);
    if (g.position !== B.pos) g.position.set(B.pos.x, B.pos.y, B.pos.z);
    if (CBZ.gait && CBZ.gait.reset) CBZ.gait.reset(ch); if (ch._gv) ch._gv.w = 0;
    a.ko = Math.max(a.ko || 0, dur || 1.5);
    const ph = CBZ.body.phys(a); ph.heldBy = null; ph.down = Math.max(ph.down || 0, a.ko); ph.air = false; ph.vx = ph.vy = ph.vz = 0; ph.kx = ph.kz = 0; ph.settle = 1; ph._downEl = 0;
    _ld.dirX = hx; _ld.dirZ = hz; _ld.vx = hx * 0.01; _ld.vz = hz * 0.01; _ld.ko = (dur || 0) >= 2.2;
    if (!BF.start(a, _ld)) return false;
    BF.tick(a, 1e-4);
    return true;
  }
  function ownKnock(a, dir, dur, B) {
    B = B || body(a);
    const f = flightOf(a) || newFlight(a, B);
    f.mode = "down"; f.t = 0; f.dur = dur || 1.4;
    f.yaw = dir ? Math.atan2(dir.x, dir.z) + PI : B.yaw();
    f.surface = f.surface || null;
  }

  /* ============================================================
     BALLISTIC BODIES the verbs threw (and our own down/get-up)
     ============================================================ */
  const flights = [];
  const FLIGHT_TOK = { verb: "flight" };      // grapple.js leaves a body held by a verb to the verb
  function flightOf(a) { for (let i = 0; i < flights.length; i++) if (flights[i].a === a) return flights[i]; return null; }
  function newFlight(a, B) {
    const f = {
      a: a, B: B, mode: "air", t: 0, dur: 0, vx: 0, vy: 0, vz: 0, spin: 0, roll: 0,
      pitch: 0, rollA: 0, yaw: B.yaw(), surface: null, kind: "open", seed: Math.random(),
      slammed: false, landed: false, onLand: null,
    };
    flights.push(f);
    own(a, FLIGHT_TOK);
    a._verbDown = true;
    return f;
  }
  function endFlight(f, i) {
    flights.splice(i, 1);
    disown(f.a, FLIGHT_TOK);
    f.a._verbDown = false;
  }
  const _fp = new THREE.Vector3();
  function stepFlights(dt) {
    const vp = VP();
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i], a = f.a, B = body(a);
      if (!B.pos || !B.ch) { endFlight(f, i); continue; }
      f.t += dt;
      if (f.mode === "air") {
        f.vy -= G() * dt;
        const n = Math.max(1, Math.ceil(Math.hypot(f.vx, f.vy, f.vz) * dt / 0.25));
        const sdt = dt / n;
        let landed = false;
        for (let s = 0; s < n && !landed; s++) {
          // the flight goes through the one mover: swept, so a thrown man
          // stops on the face he meets instead of leaving by its far side.
          // Over a RAIL he pivots on it: only his hips' line (a thin core)
          // has to clear the top, the legs and shoulders fold round it
          const y0 = B.pos.y;
          const sw = moveBody(B, B.pos.x + f.vx * sdt, y0 + f.vy * sdt, B.pos.z + f.vz * sdt, "stand", f.kind === "rail" ? 0.12 : B.radius * 0.9, f.clearY || 0.25);
          _fp.set(B.pos.x, B.pos.y, B.pos.z);
          {
            if (sw.hit || sw.pushed) {
              const nx = sw.nx, nz = sw.nz;
              const into = -(f.vx * nx + f.vz * nz);
              if (into > 1) {
                if (CBZ.trauma && CBZ.trauma.slam) CBZ.trauma.slam(a, into, { wall: true, dir: { x: nx, z: nz } });
                if (into > 4 && CBZ.goreImpact) CBZ.goreImpact(_fp.x - nx * B.radius, _fp.y + 1.1, _fp.z - nz * B.radius, { dir: { x: -nx, y: 0, z: -nz }, amount: Math.min(1.2, 0.25 + into * 0.08), wall: true });
                if (CBZ.sfx && into > 3) CBZ.sfx("hit");
                f.vx += nx * into * 1.25; f.vz += nz * into * 1.25;
                f.slammed = true;
              }
            }
          }
          // a bed / table surface catches a body over it
          let floor;
          if (f.surface && Math.hypot(_fp.x - f.surface.x, _fp.z - f.surface.z) < f.surface.r) floor = f.surface.y;
          else floor = groundY(_fp.x, _fp.z, Math.max(_fp.y, y0) + 0.05);
          if (_fp.y <= floor && f.vy <= 0) { _fp.y = floor; landed = true; setPos(B, _fp.x, _fp.y, _fp.z); }
        }
        f.pitch += f.spin * dt;
        f.rollA += f.roll * dt;
        orient(B, f.yaw, f.pitch, f.rollA);
        if (vp) { _pp.k = 1; _pp.t = f.t; _pp.seed = f.seed; _pp.phase = "hold"; _pp.moving = false; vp.set(B.ch, "t.flight", _pp, 14); vp.write(B.ch, dt); }
        if (landed) {
          const impact = -f.vy, speed = Math.hypot(f.vx, f.vz);
          f.landed = true;
          const water = isWater(B.pos.x, B.pos.y, B.pos.z);
          if (!water && CBZ.trauma && CBZ.trauma.slam) CBZ.trauma.slam(a, Math.max(impact, speed * 0.6) * (f.surface && f.kind === "bed" ? 0.3 : 1), { dir: { x: 0, y: 1, z: 0 } });
          if (CBZ.sfx && impact > 6) CBZ.sfx(water ? "splash" : "hit");
          if (water && CBZ.splash) { try { CBZ.splash(B.pos.x, B.pos.y, B.pos.z, 1); } catch (e) {} }
          const dirv = speed > 0.3 ? _dirOut(f.vx / speed, f.vz / speed) : _dirOut(Math.sin(f.yaw + PI), Math.cos(f.yaw + PI));
          const onLand = f.onLand;
          f.onLand = null;
          if (f.surface) {
            // a bed or a table: he lies on IT, we keep him there
            f.mode = "down"; f.t = 0; f.dur = f.kind === "bed" ? 2.4 : 1.6;
            f.vx = f.vy = f.vz = 0;
          } else if (water) {
            // IN THE WATER: no knockdown on a sea bed. He comes up and the
            // mode's own swimmer takes him (survivorbot / city swim, the
            // shared poseSwimmer) the moment nothing owns the body.
            endFlight(f, i);
            uprightGroup(B);
            if (vp) vp.kill(B.ch);
          } else {
            endFlight(f, i);
            orient(B, f.yaw, -PI / 2 * 0.98, 0);
            if (vp) vp.clear(B.ch);
            knock(a, dirv, 1.4 + Math.min(1.2, impact * 0.05), true);
          }
          if (onLand) { try { onLand(f); } catch (e) {} }
        }
        continue;
      }
      // DOWN: on his back where he landed, then up again
      const up = f.t > f.dur;
      const k = up ? smooth((f.t - f.dur) / 0.7) : 1;
      const lie = -PI / 2 * 0.98;
      if (!up) f.pitch = lerp(f.pitch, lie, 1 - Math.exp(-12 * dt));
      else f.pitch = lie * (1 - k);
      let sy = B.pos.y;
      if (f.surface) sy = f.surface.y + B.depth * Math.min(1, Math.abs(f.pitch) / (PI / 2));
      else sy = groundY(B.pos.x, B.pos.z, B.pos.y + 0.3) + B.depth * Math.min(1, Math.abs(f.pitch) / (PI / 2)) * 0.2;
      if (up && f.surface) {
        // off the bed: stand beside it
        sy = lerp(sy, groundY(B.pos.x, B.pos.z, f.surface.y - 0.2), k);
      }
      setPos(B, B.pos.x, sy, B.pos.z);
      orient(B, f.yaw, f.pitch, 0);
      if (vp) {
        _pp.k = 1; _pp.t = f.t; _pp.seed = f.seed; _pp.phase = "hold"; _pp.moving = false;
        if (!up || k < 0.6) { vp.set(B.ch, "t.down", _pp, 8); }
        vp.write(B.ch, dt);
      }
      if (up && k >= 1) {
        endFlight(f, i);
        uprightGroup(B);
        if (!f.surface) { /* on his feet where he lay */ }
        if (vp) vp.clear(B.ch);
      }
    }
  }
  const _dv = { x: 0, z: 0 };
  function _dirOut(x, z) { _dv.x = x; _dv.z = z; return _dv; }

  /* LAUNCH a body with a world outcome. Bodies grapple integrates go through
     CBZ.body.hit/fling (its landing is groundAt-aware now); a rail, a bed or a
     table need a controlled arc, and every body grapple does not integrate
     (prison, studio) flies here. */
  function launch(a, kind, ctx, dir, power, S) {
    const B = body(a);
    if (!B.pos) return;
    let dx = dir.x, dz = dir.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    power = power == null ? 1 : power;
    const gy = G();
    let vh = 3.4 * power, vy = 1.8, surface = null;
    const dist = ctx ? Math.max(0.1, ctx.dist) : 1;
    switch (kind) {
      case "wall": vh = 5.2 * power + 1.5; vy = 0.9; break;
      case "rail": {
        // clear the top: hips go over, the tumble tips him
        const h = Math.max(0.3, (ctx.top || (B.pos.y + 1.1)) - B.pos.y) + 0.12;
        vh = Math.max(3.2, 3.8 * power);
        const tr = Math.max(0.12, (dist + 0.15) / vh);
        vy = (h + 0.5 * gy * tr * tr) / tr;
        break;
      }
      case "ledge": vh = 3.2 * power + 1.0; vy = 1.6; break;
      case "water": vh = 3.6 * power + 0.8; vy = 2.4; break;
      case "bed": case "table": {
        const T = 0.5;
        const tx = ctx.point.x - B.pos.x, tz = ctx.point.z - B.pos.z;
        const d = Math.hypot(tx, tz);
        vh = d / T;
        if (d > 0.01) { dx = tx / d; dz = tz / d; }
        vy = ((ctx.surfaceY - B.pos.y) + 0.5 * gy * T * T) / T;
        surface = { x: ctx.point.x, z: ctx.point.z, y: ctx.surfaceY, r: 1.2 };
        break;
      }
      default: vh = 3.2 * power + 0.6; vy = 1.5 + 1.2 * power;
    }
    if (S && S.verb === "throw") { vh *= 1.45; vy += kind === "bed" || kind === "table" || kind === "rail" ? 0 : 1.2; }
    if (B.isPlayer) {
      // THE PLAYER'S FLIGHT IS HIS OWN CONTROLLER'S (systems/physics.js flies
      // CBZ.player._phys.air and lands it on groundAt, then puts him on his
      // back): a verb only hands it the launch. A rail or a bed is just the air.
      const P = CBZ.player;
      const ph = P._phys || (CBZ.body && CBZ.body.phys ? CBZ.body.phys(a) : (P._phys = { kx: 0, kz: 0, fl: 0, air: false, vx: 0, vy: 0, vz: 0, spin: 0, down: 0 }));
      ph.air = true; ph.vx = dx * vh; ph.vz = dz * vh; ph.vy = Math.min(vy, 6);
      ph.spin = -2.4 * (0.8 + 0.4 * power);
      return;
    }
    // A solid desk is a finite surface. Launch the torso toward its near
    // half and let each limb find the edge, or miss it. The old trajectory
    // targeted the feet and locked the entire actor to a 1.2 m disc.
    if (kind === "table" && mode() === "city" && CBZ.ragdollThrow && grappleSteps(a) && B.ch) {
      const shove = S && S.verb === "shove", time = shove ? 0.38 : 0.48;
      const reach = dist + (shove ? 0.37 : 0.57);
      const speed = Math.min(7.5, reach / time) * Math.min(1.15, 0.85 + power * 0.15);
      const gravity = CBZ.PHYS && CBZ.PHYS.G_ACTOR || G();
      const rise = ctx.surfaceY + 0.16 - (B.pos.y + B.hipY);
      const lift = Math.max(0, Math.min(6, rise / time + gravity * time * 0.5));
      const tip = (shove ? 1.12 : 1.43) / time;
      if (CBZ.ragdollThrow(a, { vx: dx * speed, vz: dz * speed, vy: lift,
        wx: dz * tip, wz: -dx * tip, loose: 0.55 + 0.25 * power })) return;
    }
    const own = !surface && kind !== "rail" && grappleSteps(a);
    if (own && CBZ.body.hit) {
      const p = CBZ.body.phys(a);
      if (p.heldBy === S) p.heldBy = null;
      CBZ.body.hit(a, { dir: { x: dx, z: dz }, force: vh, fling: vy });
      return;
    }
    const f = flightOf(a) || newFlight(a, B);
    f.mode = "air"; f.t = 0; f.kind = kind; f.surface = surface; f.clearY = kind === "rail" ? 0.8 : 0.25;
    f.vx = dx * vh; f.vz = dz * vh; f.vy = vy;
    f.yaw = B.yaw();
    // tumble ABOUT HIS OWN right axis, backward when shoved from the front
    const facing = Math.sin(f.yaw) * dx + Math.cos(f.yaw) * dz;
    f.spin = (facing > 0 ? 1 : -1) * (kind === "rail" ? 5.5 : kind === "bed" || kind === "table" ? 2.6 : 3.2) * (0.8 + 0.4 * power);
    if (kind === "bed" || kind === "table") f.spin = -Math.abs(f.spin);
    f.roll = (f.seed - 0.5) * 1.6;
    f.pitch = 0; f.rollA = 0;
  }

  /* ============================================================
     SESSIONS
     ============================================================ */
  const PH = ["approach", "align", "contact", "drive", "outcome", "hold", "release"];
  // verbs done standing in one spot (an NPC grabber is held there, see enterPhase)
  const STILL = { cuff: 1, uncuff: 1, frisk: 1, mug: 1, menace: 1, shove: 1, throw: 1, grab: 1, carry: 1 };
  // the verbs a man who gave up stands still for, from the first step (S.stand)
  const STAND = { cuff: 1, uncuff: 1, frisk: 1 };
  const sessions = [];
  const _pp = { k: 0, t: 0, phase: "", moving: false, sag: 0, crouch: 0, seed: 0, ground: false, verb: "", strain: 0, writhe: 0, knee: null, kneeSide: 1, twist: 0 };
  const _W = new THREE.Vector3(), _C = new THREE.Vector3(), _R = new THREE.Vector3(), _V = new THREE.Vector3();
  const _UPV = new THREE.Vector3(0, 1, 0), _PLN = new THREE.Vector3();

  // hands-on weight for the ordinary shape of a verb
  function kIn(S) {
    switch (S.phase) {
      case "contact": return smooth(S.k);
      case "drive": case "outcome": case "hold": return 1;
      case "release": return 1 - smooth(S.k / 0.6);
    }
    return 0;
  }
  function kGrip(S) {
    switch (S.phase) {
      case "drive": return smooth(S.k / 0.45);
      case "outcome": case "hold": return 1;
      case "release": return 1 - smooth(S.k / 0.5);
    }
    return 0;
  }
  function fwdX(yaw) { return Math.sin(yaw); }
  function fwdZ(yaw) { return Math.cos(yaw); }

  /* THE VERBS. Each is a small table the engine below drives:
       face     how the target ends up facing: "face" (face to face) or "same"
                (his back to the grabber)
       work(S)  working distance, root to root, from BOTH bodies' real depth
                and the grabber's real reach — never a typed constant
       dur(S,p) seconds per phase (approach is by distance, hold until released)
       hold     persistent verb (carry, drag, escort, shield, choke, grab)
       poseA/poseT(S)  which verbposes body each side wears this beat
       hands(S) who puts which hand on which contact point, and how hard
       place(S,o) where the target's root goes, in the grabber's frame
       outcome(S)  what happens when the world gets its say */
  const DEF = {};

  // One hand stays planted through the whole blow. Time contact in seconds
  // and solve it once even when a slow frame spans the whole impact beat.
  const GRIP_HIT = 0.215;
  function punchHold(a, onLand) {
    const S = sessionOf(a);
    if (!S || S.a !== norm(a) || S.verb !== "grab" || S.phase !== "hold" || S.tFree ||
        S.gripHit || S.T.dead() || S.A.dead() || S.t.ko > 0 ||
        (S.t.restraint && S.t.restraint.state !== "grappled")) return false;
    S.gripHit = { t:0, contact:false, landed:false, load:0, drive:0, recoil:0, onLand };
    return true;
  }
  function windGrip(S, dt) {
    const b = S.gripHit;
    if (S.phase !== "hold" || S.tFree) { S.gripHit = null; return; }
    b.contact = !b.landed && b.t < GRIP_HIT && b.t + dt >= GRIP_HIT;
    b.t += dt;
    const t = b.contact ? GRIP_HIT : b.t;
    b.load = smooth(t / 0.12) * (1 - smooth((t - 0.12) / 0.095)) + 0.52 * smooth((t - GRIP_HIT) / 0.10) * (1 - smooth((t - 0.32) / 0.18));
    b.drive = smooth((t - 0.10) / 0.115) * (1 - smooth((t - GRIP_HIT) / 0.15));
    b.recoil = b.landed ? smooth((t - GRIP_HIT) / 0.065) * (1 - smooth((t - 0.29) / 0.25)) : 0;
    if (t > 0.55) S.gripHit = null;
  }

  DEF.grab = {
    face: "face", hold: true, speed: 2.6, close: 1.0,
    work: (S) => S.A.depth + S.T.depth + 0.34 * S.A.arm,
    dur(S, ph) { return ph === "align" ? 0.16 : ph === "contact" ? 0.2 : ph === "drive" ? 0.42 : ph === "release" ? 0.3 : 0; },
    poseA: (S) => (S.phase === "drive" || S.phase === "hold" || S.phase === "outcome") ? "a.grip" : "a.reach",
    poseT: () => "t.collared",
    hands(S) {
      S.handsA[0] = "collarR"; S.handsA[1] = "collarL"; S.kA[0] = S.kA[1] = kIn(S);
      S.handsT[0] = "wristR"; S.handsT[1] = "wristL"; S.kT[0] = S.kT[1] = kGrip(S);
      const b = S.gripHit;
      if (b) {
        // Release the striking wrist. His other hand still pulls at the grip.
        S.handsA2[1] = "jaw"; S.mixA[1] = b.drive;
        if (b.t < 0.43) S.gA[1] = "fist";
        // Move his freed hand up to protect the cheek. Blending the wrist
        // IK out to idle here used to fling the whole arm to his side.
        b.guard = smooth(b.t / 0.115) * (1 - smooth((b.t - 0.38) / 0.17));
      }
    },
    place(S, o) {
      o.lz = S.work - (S.phase === "drive" ? 0.05 * Math.sin(PI * S.k) : 0);
      o.lx = 0; o.relYaw = PI;
    },
  };

  /* ---- THE ROBBERY: ONE HAND-OVER, HOWEVER HE IS HAD ----------------------
     It was a second grab: chest to chest, a hand somewhere at his belt and the
     money in the corner of the screen. Nothing ever came out of a pocket. Now
     the man gives it up: one hand stays in the air, the other goes into his
     own pocket, comes out with the wallet and holds it out; the robber's free
     hand takes it there and puts it away. The money is his on that frame.
       how   fist    a fist in his collar, the other one cocked; then a shove
             gun     the gun stays on him from a pace off, the left hand takes
             ask     nobody touches him, a hand held out (Shake down)
             held    out of a collar grab that is already on (V.rob)
             shield  a hostage reaches back and puts it in your pocket (V.rob)
     Seconds on the hand-over's own clock (S.rob.t). */
  const ROB = { dig: 0.30, in: 0.56, out: 0.92, reach: 0.78, take: 1.08, home: 1.44, end: 1.56 };
  const _r0 = new THREE.Vector3(), _r1 = new THREE.Vector3(), _r2 = new THREE.Vector3();
  function robOn(S, how, onTake, run) {
    const gun = how === "gun", sh = how === "shield";
    return S.rob = { how: how, t: 0, run: !!run, taken: false, prop: null, fp: false, onTake: onTake,
      give: gun || sh ? 1 : 0, take: sh ? -1 : gun ? 0 : 1, cock: 0, reach: 0, dig: 0, hold: 0 };
  }
  function robStep(S, dt) {
    const R = S.rob; if (R.run) R.t += dt;
    const t = R.t, base = R.how === "held" || R.how === "shield";
    // he will not: his arm knocks yours away, and what comes next is the caller's (opts.refuse)
    if (S.opts.refuse && R.run && t >= 0.22) { S.result = { outcome: "refused" }; if (CBZ.sfx) CBZ.sfx("punch"); finish(S, false); return; }
    // whom nobody holds, and who is left standing there, keeps his wallet
    if (!R.taken && !base && R.how !== "fist" && Math.hypot(S.T.pos.x - S.A.pos.x, S.T.pos.z - S.A.pos.z) > S.work + 1.3) { finish(S, true); return; }
    R.dig = smooth((t - ROB.dig) / (ROB.in - ROB.dig)) * (1 - smooth((t - ROB.in - 0.10) / 0.24));
    R.hold = smooth((t - ROB.in) / (ROB.out - ROB.in)) * (1 - smooth((t - ROB.take) / 0.22));
    R.reach = smooth((t - ROB.reach) / (ROB.take - ROB.reach)) * (1 - smooth((t - ROB.take) / 0.30));
    R.cock = R.how === "fist" || R.how === "held" ? 1 - smooth((t - ROB.reach) / 0.2) : 0;
    if (!R.prop && !R.taken && t >= ROB.in + 0.06 && V.inHand) R.prop = V.inHand(S.T.ch, R.give ? "r" : "l", "cash");
    // through his own eyes: the hand that comes into the picture is the one that takes it
    if (!R.fp && R.take >= 0 && t >= ROB.take - 0.22 && S.A.isPlayer && CBZ.fpsActive && CBZ.fpsActive() && V.pickup) {
      R.fp = true;
      V.pickup(CBZ.player, { x: S.qA[R.take].x, y: S.qA[R.take].y, z: S.qA[R.take].z, kind: "cash" }, { hand: R.take ? "r" : "l", keepGun: R.how === "gun", over: true, dur: 0.62 });
    }
    if (!R.taken && t >= ROB.take) {
      R.taken = true;
      if (R.prop && R.take >= 0) R.prop.to(S.A.ch, R.take ? "r" : "l");
      if (R.onTake) { try { R.onTake(S); } catch (e) {} }
      if (S.done) return;
    }
    if (R.prop && t >= ROB.home - 0.06) { R.prop.drop(); R.prop = null; }
    if (base && t > ROB.end + 0.3) robOff(S);
  }
  function robOff(S) { const R = S.rob; if (R && R.prop) { R.prop.drop(); R.prop = null; } S.rob = null; }
  // where the two hands are to be (after both bodies have been posed this frame)
  function robAim(S) {
    const R = S.rob, t = R.t, g = R.give, r = R.take;
    contactPoint(S.T.ch, g ? "hipR" : "hipL", _r0, true); _r0.y += 0.07;
    if (r < 0) { contactPoint(S.A.ch, "pocketR", _r1, true); _r1.y += 0.05; }
    else {
      contactPoint(S.T.ch, "chest", _r1, true);
      const y = S.T.yaw(), f = Math.min(0.36, 0.40 * S.work), side = g ? -0.10 : 0.10;
      _r1.x += Math.sin(y) * f + Math.cos(y) * side; _r1.z += Math.cos(y) * f - Math.sin(y) * side; _r1.y += R.how === "gun" ? 0.07 : -0.08;      // (over the sights one looks no lower)
    }
    S.qT[g].lerpVectors(_r0, _r1, smooth((t - ROB.in - 0.08) / (ROB.out - ROB.in - 0.08)));
    S.wT[g] = smooth((t - ROB.dig) / (ROB.in - ROB.dig)) * (1 - smooth((t - ROB.take - 0.05) / 0.30));
    if (t > ROB.dig + 0.1 && t < ROB.take) S.gT[g] = "card";
    if (r < 0) return;
    const base = R.how === "held";
    contactPoint(S.A.ch, r ? "hipR" : "hipL", _r2, true); _r2.y += 0.07;
    S.qA[r].lerpVectors(_r1, _r2, smooth((t - ROB.take) / (ROB.home - ROB.take)));
    S.wA[r] = smooth((t - ROB.reach) / (ROB.take - ROB.reach - 0.03)) * (1 - smooth(base ? (t - ROB.home) / 0.36 : (t - ROB.home + 0.10) / (ROB.end - ROB.home + 0.08)));
    S.gA[r] = t < ROB.take - 0.05 ? "open" : "card";
  }
  const stays = (S) => !!S.rob && (S.rob.how === "gun" || S.rob.how === "ask");
  DEF.mug = { deed: true, onExplicit: 14,
    face: "face", hold: false, speed: 2.6, close: 1.0,
    // (a fist is an arm's length off, not chest to chest; a gun a pace further)
    work: (S) => { const h = S.opts && S.opts.how; return S.A.depth + S.T.depth + (h === "gun" || h === "ask" ? 1.05 : 0.56) * S.A.arm; },
    dur(S, ph) { const f = S.rob && S.rob.how === "fist"; return ph === "align" ? 0.14 : ph === "contact" ? (f ? 0.18 : 0.12) : ph === "drive" ? ROB.end : ph === "outcome" ? 0.05 : ph === "release" ? (f ? 0.46 : 0.16) : 0; },
    poseA: (S) => S.phase === "align" ? "a.reach" : "a.mug",
    poseT: () => "t.mugged",
    enter(S, ph) {
      if (ph === "align") robOn(S, S.opts.how || "fist", function () { S.result = { outcome: "took" }; if (S.opts.onOutcome && !S._cbDone) { S._cbDone = true; S.opts.onOutcome(S, "took"); } });
      else if (ph === "drive") S.rob.run = true;
      else if (ph === "release" && S.rob.how === "fist" && CBZ.sfx) CBZ.sfx("whoosh");
    },
    hands(S) { if (S.rob.how === "fist") { S.handsA[0] = "collarR"; S.kA[0] = S.phase === "release" ? 1 - smooth((S.k - 0.12) / 0.2) : kIn(S); if (S.rob.cock > 0.4) S.fist = 1; } },
    stays: stays,
    // the yank when the fist closes, and the shove that sends him off
    place(S, o) {
      o.relYaw = PI; o.lx = 0;
      o.lz = S.work - (S.phase === "drive" ? 0.06 * Math.sin(PI * clamp01(S.pt / 0.32)) : 0) + (S.phase === "release" ? 0.42 * smooth(S.k / 0.8) : 0);
    },
    outcome(S) { S.result = S.result || { outcome: "took" }; },
  };
  /* OUT OF THE HOLD THAT IS ALREADY ON. The other fist stays where it is. */
  V.rob = function (a, onTake) {
    const S = sessionOf(a);
    if (!S || S.a !== norm(a) || S.done || S.phase === "release" || S.tFree || S.rob || S.T.dead()) return false;
    if (S.verb !== "grab" && S.verb !== "shield") return false;
    // (the word stands there while the hands are still closing, or in the middle of a blow: it waits for them)
    if (S.phase !== "hold" || S.gripHit) { S.robNext = onTake || true; return true; }
    robOn(S, S.verb === "grab" ? "held" : "shield", onTake, true); return true;
  };

  /* ---- THE DIP: PICKPOCKET ------------------------------------------------
     Nobody has hold of anybody. The mark goes on with what he was doing; the
     thief comes up beside or behind him, keeps his step, looks the other way
     and two fingers go into the nearest pocket, wait, and come out with what
     was in it. opts.caught: the fingers are felt, and nothing comes out. */
  const DIP = { feel: 0.34, out: 0.34 };
  DEF.dip = { deed: true, noOwn: true, onExplicit: 3,
    face: "face", hold: false, speed: 2.0, close: 1.4,
    work: (S) => S.A.depth + S.T.depth + 0.36 * S.A.arm,
    dur(S, ph) { return ph === "align" ? 0.14 : ph === "contact" ? 0.36 : ph === "drive" ? (S.opts.caught ? DIP.feel : DIP.feel + DIP.out) : ph === "release" ? (S.opts.caught ? 0.24 : 0.44) : 0; },
    poseA: () => "a.dip",
    enter(S, ph) {
      if (ph !== "align") return;
      // the pocket nearest to the hand
      world(S.T.ch.group); world(S.A.ch.group);
      contactPoint(S.A.ch, "shoulderTopR", _r2, true); let bd = 1e9;
      for (const n of ["seatL", "seatR", "pocketL", "pocketR"]) { contactPoint(S.T.ch, n, _r0, true); const d = _r0.distanceTo(_r2); if (d < bd) { bd = d; S.pocket = n; } }
      S.off = { x: S.A.pos.x - S.T.pos.x, z: S.A.pos.z - S.T.pos.z };
    },
    hands() {},
    // he keeps his place beside whoever strolls on, and his eyes off him
    track(S, dt) {
      const A = S.A, T = S.T, o = S.off, d = Math.hypot(o.x, o.z) || 1;
      if (S.phase !== "release") {
        const k = 1 - Math.exp(-9 * dt); o.x += (o.x / d * S.work - o.x) * k; o.z += (o.z / d * S.work - o.z) * k;
        moveBody(A, T.pos.x + o.x, A.pos.y, T.pos.z + o.z, "stand");
        // (his right shoulder to the pocket, not his nose)
        A.face(Math.atan2(-o.x, -o.z) + 0.32, 1 - Math.exp(-10 * dt));
        if (Math.hypot(A.pos.x - T.pos.x, A.pos.z - T.pos.z) > S.work + 0.7) { S.result = { outcome: "missed" }; finish(S, false); }
      }
    },
    aim(S) {
      contactPoint(S.T.ch, S.pocket, _r0, true);
      const A = S.A, y = A.yaw(), ph = S.phase; contactPoint(A.ch, "hipR", _r2, true); _r2.y += 0.06;
      _r1.copy(_r0); _r1.x -= Math.sin(y) * 0.17; _r1.z -= Math.cos(y) * 0.17; _r1.y += 0.12;
      const q = S.qA[1]; let w = 1;
      if (ph === "contact") { w = smooth(S.k); q.copy(_r0); q.y += 0.07 * (1 - smooth((S.k - 0.55) / 0.45)); }
      else if (ph === "drive") q.copy(_r0).lerp(_r1, S.opts.caught ? 0 : smooth((S.pt - DIP.feel) / DIP.out));
      else if (ph === "release") { q.copy(S.opts.caught ? _r0 : _r1).lerp(_r2, smooth(S.k / 0.72)); w = 1 - smooth((S.k - 0.62) / 0.38); }
      else w = 0;
      S.wA[1] = w; S.gA[1] = ph === "contact" && S.k < 0.7 ? "open" : "card";
      // (or on the way home: at a low frame rate the drive is over between two frames)
      if ((ph === "drive" && S.pt >= DIP.feel - 0.02 || ph === "release") && !S._cbDone) {
        S._cbDone = true; S.result = { outcome: S.opts.caught ? "caught" : "took" };
        if (!S.opts.caught && V.inHand) S.prop = V.inHand(A.ch, "r", "cash");
        if (S.opts.onOutcome) { try { S.opts.onOutcome(S, S.result.outcome); } catch (e) {} }
      }
      if (S.prop && ph === "release" && S.k > 0.66) { S.prop.drop(); S.prop = null; }
    },
    place() {},
  };

  /* ---- A THREAT IS A STEP AND A FINGER IN HIS FACE ------------------------
     (or the gun coming up). opts.flinch: he leans away from it, hands half up;
     whoever is not afraid of you stands there and looks at it. */
  DEF.menace = { deed: true, onExplicit: 15,
    face: "face", hold: false, speed: 2.4, close: 2.6,
    work: (S) => S.A.depth + S.T.depth + 0.80 * S.A.arm,
    dur(S, ph) { return ph === "align" ? 0.10 : ph === "contact" ? 0.16 : ph === "drive" ? 0.62 : ph === "release" ? 0.26 : 0; },
    poseA: () => "a.menace",
    poseT: (S) => S.opts.flinch ? "t.menaced" : null,
    hands(S) { if (S.phase === "drive" || S.phase === "contact") S.point = 1; },
    stays: () => true,
    place() {},
    outcome(S) { S.result = { outcome: "said" }; },
  };

  DEF.shove = { onExplicit: 3, from: ["grab"], palm: true,
    face: "face", hold: false, speed: 2.8, close: 1.0,
    work: (S) => S.A.depth + S.T.depth + 0.42 * S.A.arm,
    dur(S, ph) { return ph === "align" ? 0.1 : ph === "contact" ? 0.12 : ph === "drive" ? 0.42 : ph === "release" ? 0.45 : 0; },
    poseA: (S) => S.phase === "release" ? "a.follow" : (S.phase === "contact" || S.phase === "drive") ? "a.shove" : "a.reach",
    poseT: () => "t.shoved",
    hands(S) {
      S.handsA[0] = "chestR"; S.handsA[1] = "chestL"; S.gA[0] = S.gA[1] = "plant";
      // the palms are flat on his chest (charArmTo.plant, def.palm) until he
      // leaves them: past half the drive he is going faster than a locked-out
      // arm can follow, and a planted palm does not chase a chest that has gone
      const k = S.phase === "drive" ? 1 - smooth((S.k - 0.50) / 0.14) : S.phase === "contact" ? smooth(S.k) : 0;
      S.kA[0] = S.kA[1] = k;
      S.onA[0] = S.onA[1] = S.phase === "drive" && S.k < 0.5 || (S.phase === "contact" && S.k >= 1);
    },
    place(S, o) {
      const push = S.phase === "drive" ? 0.12 * smooth((S.k - 0.3) / 0.35) : 0;
      o.lz = S.work + push; o.lx = 0; o.relYaw = PI;
    },
    enter(S, ph) {
      if (ph === "drive") S.ctx = copyCtx(S, context(S.T.pos, S.dir, 1.6));
    },
    outcome(S) { worldOutcome(S, 1.6); },
  };

  DEF.throw = { onExplicit: 15, from: ["grab", "carry"],
    face: "face", hold: false, speed: 2.6, close: 1.0,
    work: (S) => S.A.depth + S.T.depth + 0.34 * S.A.arm,
    dur(S, ph) {
      if (S.from === "carry") return ph === "drive" ? 0.4 : ph === "release" ? 0.45 : 0;
      if (S.from === "grab") return ph === "drive" ? 0.55 : ph === "release" ? 0.45 : 0;
      return ph === "align" ? 0.14 : ph === "contact" ? 0.18 : ph === "drive" ? 0.58 : ph === "release" ? 0.45 : 0;
    },
    poseA: (S) => S.phase === "release" ? "a.follow" : S.phase === "drive" ? (S.from === "carry" ? "a.carry" : "a.heave") : "a.reach",
    poseT: (S) => S.from === "carry" && S.phase === "drive" ? "t.draped" : S.phase === "drive" ? "t.heaved" : "t.collared",
    hands(S) {
      if (S.from === "carry") {
        S.handsA[0] = "thighBackR"; S.handsA[1] = "thighBackL"; S.gA[0] = S.gA[1] = "cupover";
        S.kA[0] = S.kA[1] = S.phase === "drive" ? 1 - smooth((S.k - 0.55) / 0.3) : 0;
        S.onA[0] = S.onA[1] = S.phase === "drive" && S.k < 0.5;
        return;
      }
      S.handsA[0] = "collarR"; S.handsA[1] = "collarL";
      const k = S.phase === "drive" ? 1 - smooth((S.k - 0.66) / 0.14) : kIn(S);
      S.kA[0] = S.kA[1] = S.phase === "release" ? 0 : k;
      S.onA[0] = S.onA[1] = (S.phase === "drive" && S.k < 0.64) || (S.phase === "contact" && S.k >= 1);
      S.handsT[0] = "wristR"; S.handsT[1] = "wristL";
      S.kT[0] = S.kT[1] = S.phase === "drive" ? (S.from === "grab" ? 1 : smooth(S.k / 0.3)) * (1 - smooth((S.k - 0.7) / 0.2)) : 0;
      S.onT[0] = S.onT[1] = S.phase === "drive" && S.k > (S.from === "grab" ? 0 : 0.3) && S.k < 0.7;
    },
    place(S, o) {
      o.relYaw = PI;
      if (S.from === "carry") { placeCarry(S, o, 1 - 0.55 * smooth(S.k)); o.liftUp = 0.25 * smooth(S.k); return; }
      // he swings WITH the grabber's shoulders (the same twist a.heave puts in
      // the torso), then is driven out along the line as the arms extend
      const k = S.phase === "drive" ? S.k : 0;
      const wind = smooth(k / 0.45), whip = smooth((k - 0.45) / 0.4);
      const tw = 0.8 * (0.42 * wind - 0.9 * whip);
      const r = S.work + 0.06 * whip;
      o.lx = r * Math.sin(tw);
      o.lz = r * Math.cos(tw);
      o.dy = 0.08 * Math.sin(PI * k) + 0.06 * whip;
      o.relYaw = PI + tw;
    },
    enter(S, ph) { if (ph === "drive") S.ctx = copyCtx(S, context(S.T.pos, S.dir, 3.2)); },
    outcome(S) { worldOutcome(S, 3.2); },
  };

  DEF.tackle = { onExplicit: 3, feetRel: true,
    face: "face", hold: false, speed: 6.5, close: 3.2,
    work: (S) => S.T.depth + Math.sin(1.0) * (S.A.shoulderY - S.A.hipY) + Math.cos(1.0) * S.A.depth + 0.03,
    dur(S, ph) {
      if (ph === "align") return 0.06;
      if (ph === "contact") return 0.12;
      if (ph === "drive") return 0.45;
      // on the player it is a PIN: he is on top of you for a beat and you can
      // buck him (the struggle runs through it at the pinned odds)
      if (ph === "outcome") return S.result && S.result.outcome === "open" ? (S.T.isPlayer ? 1.35 : 0.9) : 0.2;
      if (ph === "release") return 0.5;
      return 0;
    },
    poseA: () => "a.tackle",
    poseT: () => "t.tackled",
    hands(S) {
      const ground = S.phase === "outcome" && S.result && S.result.outcome === "open";
      const b = !!S.behind;                       // (behind him your left hand is on his left)
      if (ground || (S.phase === "release" && S.result && S.result.outcome === "open")) {
        S.handsA[0] = b ? "shoulderTopL" : "collarR"; S.handsA[1] = b ? "shoulderTopR" : "collarL";
      } else { S.handsA[0] = b ? "thighBackL" : "thighBackR"; S.handsA[1] = b ? "thighBackR" : "thighBackL"; }   // a double-leg: arms round his thighs
      S.gA[0] = S.gA[1] = "open";
      const k = S.phase === "contact" ? smooth(S.k) : S.phase === "drive" ? 1
        : S.phase === "outcome" ? (S.result && S.result.outcome === "open" ? smooth((S.pt - 0.18) / 0.20) : 0)      // (they let go of his legs, he lands, they take his collar)
          : S.phase === "release" ? 1 - smooth(S.k / 0.4) : 0;
      S.kA[0] = S.kA[1] = k;
      // (they have his legs when his own shoulder is down there with them: it was said from the first picture of the dive, and
      // his shoulders came 40 cm out of his coat to make it so)
      S.onA[0] = S.onA[1] = (S.phase === "drive" && S.k > 0.45) || (S.phase === "outcome" && S.result && S.result.outcome === "open" && S.pt > 0.40);
    },
    place(S, o) {
      /* HIT AS HE STANDS. He was turned to face whoever hit him, half round in five frames, and always went down on his
         back. Taken from behind he goes down on his face, and that is how most men are taken. And whoever dives closes the
         gap: he is not pulled to him. */
      o.relYaw = S.behind ? 0 : PI; o.lx = 0; o.lz = S.work;
      const fw = S.behind ? 1 : -1;
      if (S.phase === "align" || S.phase === "contact") o.lz = Math.max(S.work, Math.hypot(S.T.pos.x - S.A.pos.x, S.T.pos.z - S.A.pos.z));
      if (S.phase === "drive") { o.pitch = fw * (S.result && S.result.outcome === "wall" ? 0.12 : 0.55) * smooth(S.k); o.pitchA = (S.result && S.result.outcome === "wall" ? 0.05 : 0.25) * smooth(S.k); }
      else if ((S.phase === "outcome" || S.phase === "release") && S.result && S.result.outcome === "open") {
        placeTackleGround(S, o);
      }
    },
    enter(S, ph) {
      if (ph === "align") {
        const dx = S.T.pos.x - S.A.pos.x, dz = S.T.pos.z - S.A.pos.z, d = Math.hypot(dx, dz);
        if (d > 0.05 && !S.opts.dir) { S.dir.x = dx / d; S.dir.z = dz / d; }          // (he has run on since: where he is NOW)
        S.behind = !S.T.isPlayer && fwdX(S.T.yaw()) * S.dir.x + fwdZ(S.T.yaw()) * S.dir.z > 0;
      }
      if (ph === "drive") {
        S.ctx = copyCtx(S, context(S.T.pos, S.dir, 1.4));
        S.result = S.result || {};
        S.result.outcome = S.ctx.kind === "bed" || S.ctx.kind === "table" ? "open" : S.ctx.kind;
        // the player is not launched off a ledge by a verb (his controller owns
        // his flight): a tackle on him is the ground or the wall
        if (S.T.isPlayer && S.result.outcome !== "wall") S.result.outcome = "open";
        // the drive goes as far as the world lets it
        S.travel = S.ctx.kind === "wall" ? Math.max(0, S.ctx.dist - 0.05) : S.ctx.kind === "open" || S.ctx.kind === "bed" || S.ctx.kind === "table" ? 0.9 : Math.min(0.9, S.ctx.dist);
        S.travelDone = 0;
      }
      if (ph === "outcome") {
        const kind = S.result.outcome;
        if (kind === "open") {
          // he goes down HERE; everything after is placed off this spot
          S._gx = S.T.pos.x; S._gz = S.T.pos.z;
          if (S.opts.onOutcome) { try { S.opts.onOutcome(S, kind); } catch (e) {} }
          S._cbDone = true;
          return;
        }
        if (kind === "wall") {
          // driven into it: the body stops on the wall and folds there
          const sp = 4.5;
          if (CBZ.trauma && CBZ.trauma.slam) CBZ.trauma.slam(S.t, sp, { wall: true, dir: { x: -S.dir.x, z: -S.dir.z } });
          if (CBZ.goreImpact) CBZ.goreImpact(S.ctx.point.x, S.T.pos.y + 1.1, S.ctx.point.z, { dir: { x: S.dir.x, y: 0, z: S.dir.z }, amount: 0.5, wall: true });
          if (CBZ.sfx) CBZ.sfx("hit");
          if (CBZ.shake && (S.A.isPlayer || S.T.isPlayer)) CBZ.shake(0.35);
          S.tFree = true;
          endTargetHold(S);
          knock(S.t, S.dir, 1.6);
        } else {
          // off a ledge, over a rail, into the water: he goes, you stop
          S.tFree = true;
          endTargetHold(S);
          launch(S.t, kind, S.ctx, S.dir, 1, S);
        }
      }
    },
  };

  /* THE CUFFS TAKE TIME. align: he turns you and takes your arm (hands on:
     from here it is a struggle); contact: the first wrist behind your back;
     drive: the first cuff ratchets on (the click at a third of the way), the
     second wrist is brought round to it and closes at the end. ~2.5 s, and
     a man fighting it holds the drive up (the struggle rewinds it).

     ON THE FLOOR (S.ground: he is down — tased, knocked down, tackled, KO'd)
     he is NOT stood up for it. He stays where he lies, face down (rolled
     over first if he is on his back), and the officer comes to him: down
     beside his back, a knee on his shoulder blade (a.kneelCuff), one wrist
     taken behind him and cuffed (the click), the other brought round to it.
     ~3.4 s: align 0.6 (the knee goes down), contact 0.6 (the first wrist),
     drive 1.6, outcome, release 0.5 (the officer comes up). He is LEFT
     LYING, cuffed: whoever cuffed him hauls him up (V.getUp) after.

     UP BY THE ARM (opts.lift, 2026-11-22: the prison's arrest). The release
     is the lift: the moment the second cuff closes the officer's head-side
     hand slides off the wrists onto the man's near upper arm, the man's own
     get-up plays (meleeposes.js, pushed up off his face with his hands
     behind him), and the officer comes up off his knee WITH him, hand on
     the arm the whole way, over the get-up's own length. He hands over to
     the escort standing, not lying. */
  function liftDur(S) {
    const MP = CBZ.meleePoses, f = S.T.ch && S.T.ch.fall;
    return MP && MP.fallTimes ? MP.fallTimes(f && f.variant ? f.variant : "face").getup : 1.6;
  }
  function lifting(S) { return S.verb === "cuff" && S.ground && !!S.opts.lift && !!(S.T.ch && S.T.ch.cuffed); }
  DEF.cuff = {
    face: "same", hold: false, speed: 2.4, close: 1.0, allowDown: true, onExplicit: 3,
    work: (S) => S.A.front + S.T.back + 0.27 * S.A.arm,            // (behind him: his belly is on the other side)
    dur(S, ph) {
      if (S.verb === "uncuff") return ph === "align" ? 0.45 : ph === "contact" ? 0.32 : ph === "drive" ? 0.6 : ph === "outcome" ? 0.12 : ph === "release" ? 0.35 : 0;
      // (2026-11: ~25% longer than it was; a pair of cuffs is not a snap of the fingers)
      if (S.ground) return ph === "align" ? 0.75 : ph === "contact" ? (S.opts.fights ? 1.9 : 0.75) : ph === "drive" ? (S.opts.fights ? 2.5 : 2.0) : ph === "outcome" ? 0.1 : ph === "release" ? (lifting(S) ? liftDur(S) : 0.5) : 0;
      return ph === "align" ? 0.8 : ph === "contact" ? 0.6 : ph === "drive" ? 2.0 : ph === "outcome" ? 0.12 : ph === "release" ? 0.35 : 0;
    },
    poseA: (S) => S.ground ? "a.kneelCuff" : S.phase === "approach" || S.phase === "align" ? "a.reach" : "a.cuff",
    // on the floor his body is STRIKE's own face-down lie (meleeposes.js
    // lieFace, the one lying pose in the game); only his arms are the verb's
    poseT: (S) => S.ground ? null : "t.cuffed",
    selfT(S) {       // his arms come behind his back as he is turned
      const k = S.phase === "align" ? 0.7 * smooth(S.k) : S.phase === "approach" ? 0 : 1;
      return k;
    },
    /* STANDING, ONE WRIST AND THEN THE OTHER. Both arms used to come behind
       him together at the align (selfT above), so the "first cuff, then the
       second wrist brought round" the officer's hands play was done to two
       wrists already side by side. The first (his RIGHT, under the officer's
       right hand) is drawn back as he is turned and is there by the end of
       the contact; the other hangs half back until the first ratchet clicks
       (drive 0.34) and is then brought round to it. Uncuffing keeps selfT. */
    selfArms(S, vp) {
      if (S.verb !== "cuff" || S.ground) return false;
      const ph = S.phase, k = S.k;
      const first = ph === "approach" ? 0 : ph === "align" ? 0.55 * smooth(k) : ph === "contact" ? 0.55 + 0.45 * smooth(k) : 1;
      const second = ph === "approach" || ph === "align" || ph === "contact" ? 0 : ph === "drive" ? smooth((k - 0.40) / 0.48) : 1;      // (till then on the back of his head: verbposes t.cuffed)
      vp.cuffArms(S.T.ch, second, first);           // (left, right): the right goes first
      S.T.ch._vcufF = cuffFrame;
      return true;
    },
    hands(S) {
      if (S.ground) groundHands(S);
      else {
        // the first cuff goes on his RIGHT wrist, under the officer's right hand
        S.handsA[0] = "cuffGripL"; S.handsA[1] = "wristR"; S.gA[0] = "support";
        S.kA[0] = S.kA[1] = kIn(S);
        S.onA[0] = S.onA[1] = S.kA[0] >= 0.999 && (S.phase !== "contact" || S.k >= 1);
        S.first = -1;
      }
      // the first ratchet: one wrist is in, the other is still coming round
      if (S.verb === "cuff" && S.phase === "drive" && S.k >= 0.34 && !S._click1) {
        S._click1 = true;
        if (CBZ.sfx) CBZ.sfx("reload");
        handCuffsOff(S);
        setCuffs(S.t, "half", { side: S.first || -1, hand: handSocket(S.A.ch), handK: rigCuffK(S.A.ch) });
      }
    },
    place(S, o) { o.lz = S.work; o.lx = 0; o.relYaw = 0; },
    enter(S, ph) {
      // the open cuffs come out in his right hand as his hands go on
      if (ph === "contact" && S.ground) groundFirst(S);
      if (ph === "contact" && S.verb === "cuff") handCuffsOn(S);
      if (ph === "align" && S.ground) groundAlign(S);
      // the lift: his own get-up starts as the officer's hand takes the arm
      if (ph === "release" && lifting(S) && CBZ.meleePoses && CBZ.meleePoses.getUp) {
        S.lifting = true;
        if (S.roll && !S.roll.sw) rollSwitch(S);
        CBZ.meleePoses.getUp(S.T.ch);
      }
    },
    outcome(S) {
      setCuffs(S.t, S.verb === "cuff");
      S.result = S.result || {}; S.result.outcome = S.verb === "cuff" ? "cuffed" : "uncuffed";
      if (CBZ.sfx) CBZ.sfx("reload");
      // off a man: the officer has them in his hand again
      if (S.verb === "uncuff") handCuffsOn(S);
    },
  };
  DEF.uncuff = Object.assign({}, DEF.cuff, { allowDown: false });

  const FRISK_L = ["ribsL", "ribsL", "waistL", "pocketL", "thighL"];
  const FRISK_R = ["ribsR", "ribsR", "waistR", "pocketR", "thighR"];
  DEF.frisk = { onExplicit: 3,
    face: "same", hold: false, speed: 2.4, close: 1.0,
    work: (S) => S.A.depth + S.T.depth + 0.24 * S.A.arm,
    dur(S, ph) { return ph === "align" ? 0.4 : ph === "contact" ? 0.18 : ph === "drive" ? 2.0 : ph === "release" ? 0.35 : 0; },
    poseA: (S) => S.phase === "approach" || S.phase === "align" ? "a.reach" : "a.frisk",
    poseT: () => "t.frisked",
    hands(S) {
      let seg = 0, sub = 1;
      if (S.phase === "drive") { const f = S.k * 5; seg = Math.min(4, f | 0); sub = f - seg; }
      else if (S.phase === "release") seg = 4;
      S.handsA[0] = FRISK_L[seg]; S.handsA[1] = FRISK_R[seg]; S.gA[0] = S.gA[1] = "open";
      if (S.phase === "drive") {
        // travel to the next pair, then press: pat, pat
        const k = sub < 0.3 && seg > 0 ? 0.55 + 0.45 * smooth(sub / 0.3) : 1;
        S.kA[0] = S.kA[1] = k;
        S.onA[0] = S.onA[1] = sub >= 0.3 || seg === 0;
        S.press = sub >= 0.3 ? Math.abs(Math.sin((sub - 0.3) / 0.7 * PI * 2)) * 0.025 : 0;
      } else { S.kA[0] = S.kA[1] = kIn(S); S.press = 0; }
      S.crouch = S.phase === "drive" ? clamp01((S.k * 5 - 0.3) / 4) : S.phase === "release" ? 1 - smooth(S.k) : 0;
    },
    place(S, o) { o.lz = S.work; o.lx = 0; o.relYaw = 0; },
    outcome(S) { S.result = S.result || {}; S.result.outcome = "frisked"; },
  };

  DEF.drag = {
    face: "none", hold: true, speed: 2.4, close: 1.2, allowDown: true, needDown: true,
    work: (S) => 0,
    dur(S, ph) { return ph === "align" ? 0.45 : ph === "contact" ? 0.25 : ph === "drive" ? 0.35 : ph === "release" ? 0.55 : 0; },
    poseA: () => "a.drag",
    poseT: () => "t.dragged",
    hands(S) { S.handsA[0] = null; S.handsA[1] = "backCollar"; S.kA[1] = kIn(S); },
    place(S, o) { placeDrag(S, o); },
  };

  DEF.escort = {
    face: "same", hold: true, speed: 2.4, close: 1.0,
    work: (S) => S.A.depth + S.T.depth + 0.30 * S.A.arm,
    dur(S, ph) { return ph === "align" ? 0.35 : ph === "contact" ? 0.25 : ph === "drive" ? 0.15 : ph === "release" ? 0.3 : 0; },
    poseA: (S) => S.phase === "approach" ? "a.reach" : "a.escort",
    poseT: () => "t.cuffed",
    selfT(S) { return S.phase === "approach" ? 0 : S.phase === "align" ? smooth(S.k) : S.phase === "release" ? 1 - smooth(S.k) : 1; },
    hands(S) {
      S.handsA[0] = "upperArmL"; S.handsA[1] = "wristR"; S.gA[0] = "support";
      S.kA[0] = S.kA[1] = kIn(S);
    },
    place(S, o) { o.lz = S.work; o.lx = 0; o.relYaw = 0; },
  };

  DEF.choke = { onExplicit: 15,
    face: "same", hold: true, speed: 2.2, close: 1.0,
    work: (S) => S.A.front + S.T.back + 0.05,       // your chest (or belly) to his back
    dur(S, ph) { return ph === "align" ? 0.3 : ph === "contact" ? 0.35 : ph === "drive" ? 0.55 : ph === "release" ? (S.how === "ko" ? 0.9 : 0.35) : 0; },
    poseA: () => "a.choke",
    poseT: () => "t.choked",
    hands(S) {
      // FOREARM CHOKE from behind: the right forearm across the front of his
      // throat (the elbow out at his right jaw, see pole), the left hand
      // pinning his left arm. (The rig's shoulders are 0.87 m apart against
      // an arm of 0.56 m, so the true rear-naked grip, a hand at the FAR side
      // of the neck, is out of any arm's reach.)
      S.handsA[0] = "shoulderTopL"; S.handsA[1] = "throat"; S.gA[0] = "grip"; S.gA[1] = "open"; S.gT[0] = S.gT[1] = "open";
      S.kA[0] = S.kA[1] = S.phase === "release" && S.how === "ko" ? 1 - smooth((S.k - 0.5) / 0.5) : kIn(S);
      S.onA[0] = S.onA[1] = S.phase === "drive" || S.phase === "hold" || (S.phase === "contact" && S.k >= 1);
      // he claws at the arm across his throat: the wrist at his windpipe,
      // the elbow under his right jaw
      S.handsT[0] = "forearmR"; S.handsT[1] = "elbowR";
      const claw = S.phase === "hold" ? 1 - smooth((S.sag - 0.75) / 0.25) : kGrip(S);
      S.kT[0] = S.kT[1] = claw;
      S.onT[0] = S.onT[1] = (S.phase === "drive" && S.k > 0.5) || (S.phase === "hold" && S.sag < 0.7);
    },
    place(S, o) {
      // he sits to the choker's RIGHT so the choking shoulder is behind his
      // neck and the free hand can reach behind his head: half a shoulder
      // width, from the choker's own body
      o.lz = S.work + 0.12 * S.sag; o.lx = -0.5 * S.A.width; o.relYaw = 0;
      if (S.phase === "release" && S.how === "ko") o.dy = -0.35 * smooth(S.k);
    },
    // the choking elbow sits out in front of his right jaw
    pole(S, h, out) {
      if (h !== 1) return false;
      contactPoint(S.T.ch, "neckSideR", out, true);
      const y = S.A.yaw();
      out.x += fwdX(y) * 0.2 - Math.cos(y) * 0.15; out.z += fwdZ(y) * 0.2 + Math.sin(y) * 0.15; out.y -= 0.05;
      return true;
    },
    holdEnd(S) {
      const ko = S.opts.ko > 0 ? S.opts.ko : 5.5;
      S.sag = clamp01(S.pt / ko);
      if (S.pt >= ko) {
        S.how = "ko";
        S.result = S.result || {}; S.result.outcome = "ko";
        if (S.opts.onOutcome) { try { S.opts.onOutcome(S, "ko"); } catch (e) {} }
        return true;
      }
      return false;
    },
  };

  DEF.shield = {
    face: "same", hold: true, speed: 2.2, close: 1.0, pull: true, pullReach: 8,
    work: (S) => S.A.depth + S.T.depth + 0.04,
    dur(S, ph) { return ph === "align" ? 0.35 : ph === "contact" ? 0.25 : ph === "drive" ? 0.25 : ph === "release" ? 0.35 : 0; },
    poseA: () => "a.shield",
    poseT: () => "t.shield",
    hands(S) {
      // the left forearm across his throat from behind, the gun hand free;
      // he holds on to the arm at his neck by its elbow
      S.handsA[0] = "throat"; S.handsA[1] = null; S.kA[0] = kIn(S);
      S.handsT[0] = "elbowL"; S.handsT[1] = null; S.kT[0] = kGrip(S);
    },
    // he stands a little to the gunman's LEFT, the arm around him is that side
    place(S, o) { o.lz = S.work; o.lx = 0.42 * S.A.width; o.relYaw = 0; },
    // the forearm lies across his collar: the elbow out at his left, forward
    pole(S, h, out) {
      if (h !== 0) return false;
      contactPoint(S.T.ch, "neckSideL", out, true);
      const y = S.A.yaw();
      out.x += Math.cos(y) * 0.25 + fwdX(y) * 0.12; out.z += -Math.sin(y) * 0.25 + fwdZ(y) * 0.12; out.y -= 0.08;
      return true;
    },
  };

  DEF.carry = { onExplicit: 3, from: ["grab"], reachHold: true,
    face: "face", hold: true, speed: 2.4, close: 1.0, allowDown: true,
    work: (S) => S.A.depth + S.T.depth + 0.12,
    dur(S, ph) {
      if (ph === "align") return S.wasDown ? 0.6 : 0.2;
      if (ph === "contact") return 0.28;
      if (ph === "drive") return 0.95;
      if (ph === "release") return S.how === "drop" ? 0.2 : 0.8;
      return 0;
    },
    poseA(S) {
      if (S.phase === "hold") return "a.carry";
      if (S.phase === "release" && S.how === "drop") return "a.carry";
      if (S.phase === "contact" || S.phase === "drive" || S.phase === "release") return "a.lift";
      return "a.reach";
    },
    poseT(S) {
      if (S.phase === "hold") return "t.draped";
      if (S.phase === "drive") return S.k > 0.55 ? "t.draped" : "t.lifted";
      if (S.phase === "release") return S.k < 0.45 ? "t.draped" : "t.lifted";
      return "t.lifted";
    },
    liftK(S) {      // 0 = he stands in front, 1 = he is over the shoulder
      if (S.phase === "drive") return S.k;
      if (S.phase === "hold") return 1;
      if (S.phase === "release") return S.how === "drop" ? 1 : 1 - S.k;
      return 0;
    },
    hands(S) {
      S.handsA[0] = "thighBackR"; S.handsA[1] = "thighBackL"; S.gA[0] = S.gA[1] = "cupover";
      const k = S.phase === "release" ? (S.how === "drop" ? 0 : 1 - smooth((S.k - 0.75) / 0.25)) : kIn(S);
      S.kA[0] = S.kA[1] = k;
      S.onA[0] = S.onA[1] = S.phase === "hold" || (S.phase === "drive" && S.k > 0.02) || (S.phase === "contact" && S.k >= 1);
    },
    place(S, o) {
      o.relYaw = PI;
      placeCarry(S, o, DEF.carry.liftK(S));
    },
  };

  // PLACEMENT HELPERS ------------------------------------------------------
  // carry: blend "standing in front" -> "belly on the right shoulder"
  /* THE FIREMAN LIFT, as one path: the carrier squats with his shoulder in
     the man's belly (contact), and from there the belly STAYS on that
     shoulder while the carrier stands (drive): the man folds over it, his
     pelvis rolls from the front of the shoulder to the back of it, and his
     torso ends hanging down the carrier's back. lk 0..1 walks that path (a
     set-down walks it backwards). */
  const ANY_WALL = { any: true };
  function placeCarry(S, o, lk) {
    const C = (VP() && VP().CARRY) || { pitch: 1.6, back: 0.24 };
    o.lz = S.work; o.lx = 0; o.pitch = S.phase === "contact" ? 0.08 * smooth(S.k) : 0;
    // set down, he finds his feet a half step off the carrier's chest
    if (S.phase === "release") o.lz += 0.06 * (1 - smooth(lk / 0.35));
    o.anchor = lk > 0 ? "belt" : null;
    o.anchorK = smooth(lk / 0.22);
    o.anchorPitch = lerp(0.35, C.pitch, smooth((lk - 0.08) / 0.85));
    // his belly on YOUR back: a deeper back or a deeper belly than the average
    // pair this was tuned on sits him that much further behind the shoulder
    o.anchorBack = lerp(-0.08, C.back + S.A.backX + S.T.frontX, smooth((lk - 0.1) / 0.6));
    // the heave: his hips ride up over the top of the shoulder mid-roll
    // (a broader carrier's shoulder is that much more to roll him over)
    o.liftUp = (0.12 + S.A.widthX) * Math.sin(PI * clamp01((lk - 0.1) / 0.8));
  }
  // tackle: both on the deck, him on his back, you on top of him
  function placeTackleGround(S, o) {
    o.lz = S.work; o.lx = 0;
    // HE FALLS, he is not laid flat: from where the drive has tipped him, faster and faster.
    // (It was one frame: his head was at a metre thirty-six and in the next at thirty centimetres.)
    const u = S.phase === "outcome" ? clamp01(S.pt / TACKLE_FALL) : 1;
    o.pitch = (S.behind ? 1 : -1) * lerp(0.55, PI / 2 * 0.98, u * u * (1.35 - 0.35 * u));
    o.ground = true;
    o.pitchA = 1.2;
  }
  const TACKLE_FALL = 0.42;      // s, over backwards off his own feet with a man on his thighs
  // drag: his collar in your right hand behind you, heels on the ground
  function placeDrag(S, o) {
    o.drag = true;
    o.relYaw = PI;
    // the root is solved from the collar point and the heels (placeTarget)
  }

  /* ---- THE GROUND CUFF ----------------------------------------------------
     Where the officer goes: beside the man's back, facing across it, the
     knee on his head side over the near shoulder blade (GROUND.kneeIn off
     the spine toward the officer), that hip GROUND.hipBack straight behind
     the knee. Read off the lying body's LIVE contact points every frame of
     the approach (he may still be going down). Pure of the session except
     for which side of him the officer took (kept once chosen). */
  const GROUND = { kneeIn: 0.10, hipBack: 0.30, twist: 0.2, kneeUp: 0.5 };
  const _gB = new THREE.Vector3(), _gL = new THREE.Vector3(), _gR = new THREE.Vector3();
  function groundSpot(S, out) {
    const A = S.A, T = S.T;
    out = out || S.gs || (S.gs = { x: 0, z: 0, yaw: 0, side: 1, twist: 0, nx: 0, nz: 1, ux: 1, uz: 0, kx: 0, ky: 0, kz: 0 });
    contactPoint(T.ch, "back", _gB, false);
    contactPoint(T.ch, "lowBackL", _gL, true);
    contactPoint(T.ch, "lowBackR", _gR, true);
    const mx = (_gL.x + _gR.x) * 0.5, mz = (_gL.z + _gR.z) * 0.5;
    // his spine, lower back -> shoulder blades, on the floor plane
    let ux = _gB.x - mx, uz = _gB.z - mz, ul = Math.hypot(ux, uz);
    if (ul < 0.05) { ux = _gB.x - T.pos.x; uz = _gB.z - T.pos.z; ul = Math.hypot(ux, uz); }
    if (ul < 1e-4) { ux = fwdX(T.yaw()); uz = fwdZ(T.yaw()); ul = 1; }
    ux /= ul; uz /= ul;
    // the side of him the officer is on (kept once chosen)
    let nx = uz, nz = -ux;
    if (S._gn == null) S._gn = ((A.pos.x - (mx + _gB.x) * 0.5) * nx + (A.pos.z - (mz + _gB.z) * 0.5) * nz) >= 0 ? 1 : -1;
    nx *= S._gn; nz *= S._gn;
    const P = A.ch.profile || {};
    const kx = _gB.x + nx * GROUND.kneeIn, kz = _gB.z + nz * GROUND.kneeIn;
    // the knee JOINT rides a leg's half-thickness above his back
    const ky = _gB.y + (P.legW || 0.34) * GROUND.kneeUp * A.scale;
    // the officer faces across him (-n); his own +x in the world
    const yaw = Math.atan2(-nx, -nz), xwx = Math.cos(yaw), xwz = -Math.sin(yaw);
    const side = ux * xwx + uz * xwz >= 0 ? 1 : -1;          // the knee leg is the head-side one
    const hipXm = (P.hipX || 0.2) * A.scale * side;
    const hx = kx + nx * GROUND.hipBack, hz = kz + nz * GROUND.hipBack;
    out.x = hx - xwx * hipXm; out.z = hz - xwz * hipXm;
    out.yaw = yaw; out.side = side; out.twist = -side * GROUND.twist;
    out.nx = nx; out.nz = nz; out.ux = ux; out.uz = uz;
    out.kx = kx; out.ky = ky; out.kz = kz;
    return out;
  }
  // the knee target in the officer's own group frame (a.kneelCuff's p.knee)
  const _gk = { x: 0, y: 0, z: 0 };
  function groundKnee(S) {
    const gs = groundSpot(S), A = S.A, y = A.yaw();
    const dx = gs.kx - A.pos.x, dz = gs.kz - A.pos.z;
    _gk.x = dx * Math.cos(y) - dz * Math.sin(y);
    _gk.z = dx * Math.sin(y) + dz * Math.cos(y);
    _gk.y = gs.ky - A.pos.y;
    return _gk;
  }
  /* how he goes down for it. A man who went down on his face stays so; on
     his knees (the kneel / liver fall) he is put down on his face as the
     officer comes (STRIKE's conscious face fall, from where he kneels); a
     body down some other way (a legacy KO count, grapple's knockdown, the
     player's physics tumble) is laid face down at the knee (align). On his
     BACK he is rolled over during the align (groundTarget). */
  function groundPrep(S) {
    const MP = CBZ.meleePoses, ch = S.T.ch, f = ch.fall;
    if (f && f.on && f.phase !== "getup" && (f.variant === "kneel" || f.variant === "liver")) {
      MP.startFall(ch, { variant: "face", ko: false, side: f.side || 1, dur: 3 });
    }
  }
  function groundAlign(S) {
    const MP = CBZ.meleePoses, T = S.T, ch = T.ch;
    if (!T.down()) { S._gMiss = true; return; }
    if (T.isPlayer && CBZ.player && CBZ.player._phys) CBZ.player._phys.down = 0;   // the verb has his body now
    let f = ch.fall;
    if (!f || !f.on || f.phase === "getup" || (f.variant !== "face" && f.variant !== "back")) {
      uprightGroup(T);
      f = MP.startFall(ch, { variant: "face", ko: !!(f && f.on && f.ko), side: (f && f.side) || 1, hold: true, dur: 2 });
      f.phase = "down"; f.t = 0;
    }
    f.hold = true;
    S.gTyaw = T.yaw();
    if (f.variant === "back") {
      // on his back: he is rolled over onto his face, toward the officer
      const gs = groundSpot(S), yaw0 = T.yaw();
      const front = -(Math.cos(yaw0) * gs.nx - Math.sin(yaw0) * gs.nz);
      S.roll = { yaw0: yaw0, sw: false, rs: front >= 0 ? 1 : -1 };
    }
  }
  function rollSwitch(S) {
    const R = S.roll, ch = S.T.ch, f0 = ch.fall, MP = CBZ.meleePoses;
    const f = MP.startFall(ch, { variant: "face", ko: !!(f0 && f0.ko), side: (f0 && f0.side) || 1, hold: true, dur: (f0 && f0.dur) || 2 });
    f.phase = "down"; f.t = 0;
    R.sw = true;
    S.gTyaw = wrap(R.yaw0 + PI);
  }
  // he stays down while the officer is on him (the fall's own clock is held)
  function holdFall(S) {
    const f = S.T.ch && S.T.ch.fall;
    if (!f || !f.on || S.lifting) return;           // (being lifted: his get-up plays)
    f.hold = true;
    if (f.phase === "getup" && (f.gt || 0) < 0.4) { f.phase = "down"; f.gt = 0; }
  }
  // where he lies is where he stays: the verb pins the root and the yaw (the
  // player's controller would otherwise turn a lying body with the camera)
  function groundTarget(S) {
    const T = S.T;
    S.tSpeed = 0;
    if (S.opts.noMove || !S.x0.set) return;
    /* WHERE THE WALL PUT HIM IS WHERE HE LIES. He was laid back on the first spot every step and the wall (bodyfall.js unwall)
       pushed him out of itself every step, half a metre each way. */
    if (S._gX != null) {
      const ux = T.pos.x - S._gX, uz = T.pos.z - S._gZ;
      if (ux * ux + uz * uz < 1.5) { S.x0.x += ux; S.x0.z += uz; }
    }
    S._gX = S.x0.x; S._gZ = S.x0.z;
    const R = S.roll;
    let yaw = S.gTyaw, roll = 0, lift = 0;
    let turned = false;
    if (R && S.phase === "align") {
      const th = PI * smooth((S.k - 0.2) / 0.8);            // (his arms come in first: groundTuck)
      if (!R.sw && th >= PI / 2) { if (CBZ.rigEase && T.ch.group) CBZ.rigEase(T.ch, T.ch.group); rollSwitch(S); turned = true; }
      roll = R.sw ? R.rs * (PI - th) : R.rs * th;
      yaw = R.sw ? S.gTyaw : R.yaw0;
      lift = rolledUp(T, th);                              // on his side for a moment: up on his shoulder
    } else if (R && !R.sw) { rollSwitch(S); yaw = S.gTyaw; }
    setPos(T, S.x0.x, S.x0.y + lift, S.x0.z);
    orient(T, yaw, 0, roll);
    /* FROM ON HIS BACK TO ON HIS FACE, half way over: the two lies are two poses and two sides of him, and the root of
       the one is on the other side of his hips from the root of the other. He was drawn once with the one under the
       root of the other: turned right round, half a metre to the side. He is posed in the new one at once and eased
       out of how he lay (bodyfall.js rigEase). */
    if (turned && CBZ.animChar && !T.isPlayer) CBZ.animChar(T.ch, 0, 1e-4);
  }
  // rolling over, his arms are at his sides: thrown out, the one on that side went down through the floor to the shoulder
  function groundTuck(S) {
    if (!S.roll || S.phase !== "align") return;
    const t = smooth(S.k / 0.2) * (1 - smooth((S.k - 0.86) / 0.14)), P = S.T.ch.parts, L = S.T.ch.low || {};
    if (!(t > 0) || !P || !P.la || !P.ra) return;
    const one = (a, l, sd) => { const r = a.rotation; r.set(lerp(r.x, 0.02, t), r.y * (1 - t), lerp(r.z, sd * 0.07, t)); if (l) l.rotation.x = lerp(l.rotation.x, -0.12, t); };
    one(P.la, L.la, 1); one(P.ra, L.ra, -1);
  }
  /* A BODY TIPPED BACK ABOUT ITS SOLES goes under them with its heels, its seat and its back; one turned about its
     long axis, with a shoulder. By his own measures (city/ragdoll.js bodyDims) that is how far he is raised. */
  const DIMS = { rear: 0.153, front: 0.178, wide: 0.241, heel: 0.097 };
  function dimsOf(T) { return (CBZ.bodyDims && T.ch && T.ch.parts && T.ch.parts.ll && CBZ.bodyDims(T.ch)) || DIMS; }
  function tippedUp(T, p) { const D = dimsOf(T), s = Math.sin(p); return Math.max(0, D.heel * s, D.rear * s - T.hipY * Math.cos(p)); }
  // (LIE: his middle over the ground as he lies, and the root is that far under it)
  const LIE = 0.19;
  function rolledUp(T, th) { const D = dimsOf(T), c = Math.abs(Math.cos(th)); return Math.max(0, Math.sin(th) * D.wide + c * (LIE - 0.01) - LIE * c); }
  // which wrist is taken first: the one nearest the officer
  const _gw = new THREE.Vector3();
  function groundFirst(S) {
    const b = S.T.ch.body;
    b.updateWorldMatrix(true, false);
    _gw.set(S.A.pos.x, S.A.pos.y + S.A.hipY, S.A.pos.z);
    b.worldToLocal(_gw);
    S.first = _gw.x >= 0 ? 1 : -1;
  }
  /* his hands on the man on the floor: the left on the forearm of the first
     arm (drawing it behind his back), the right at that wrist with the cuffs;
     after the first click the left goes to the other forearm and brings it
     round (the grip slides across, it does not jump). */
  function groundHands(S) {
    const f = S.first || 1, sec = -f;
    const gF = f > 0 ? "cuffGripL" : "cuffGripR", wF = f > 0 ? "wristL" : "wristR", gS = sec > 0 ? "cuffGripL" : "cuffGripR";
    S.gA[0] = "support"; S.gA[1] = "grip";
    S.handsA[0] = gF; S.handsA[1] = wF;
    S.kA[0] = S.kA[1] = kIn(S);
    const mix = S.phase === "drive" ? smooth((S.k - 0.3) / 0.15) : S.phase === "outcome" || S.phase === "release" ? 1 : 0;
    if (mix >= 0.999) S.handsA[0] = gS;
    else if (mix > 0) { S.handsA2[0] = gS; S.mixA[0] = mix; }
    const on = (h) => S.kA[h] >= 0.999 && (S.phase !== "contact" || S.k >= 1);
    S.onA[0] = on(0) && !(mix > 0 && mix < 0.999);
    S.onA[1] = on(1);
    if (S.lifting && S.phase === "release") {
      // UP BY THE ARM: the head-side hand slides to his near upper arm and
      // stays on it while he rises; the other lets go of the wrists
      const h = S.gs && S.gs.side < 0 ? 1 : 0, o = 1 - h;
      const arm = f > 0 ? "upperArmL" : "upperArmR";
      const slide = smooth(S.k / 0.3);
      if (slide >= 0.999) { S.handsA[h] = arm; S.handsA2[h] = null; S.mixA[h] = 0; }
      else { S.handsA2[h] = arm; S.mixA[h] = slide; }
      S.gA[h] = "grip";
      S.kA[h] = 1 - smooth((S.k - 0.88) / 0.12);
      S.onA[h] = slide >= 0.999 && S.kA[h] >= 0.999;
      S.kA[o] = 1 - smooth(S.k / 0.25);
      S.onA[o] = false;
    }
  }
  // his own arms, one then the other (the first by contact, the second by drive)
  /* HE DOES NOT WANT TO (opts.fights: he ran, or swung, and is on his face now). He
     keeps his arms under him, gives one up and pulls it back, twists, kicks; it goes out of him with the
     first cuff. 0..1, and nothing of it from a man who is out cold. */
  function fightK(S) {
    if (!S.opts.fights || outCold(S)) return 0;
    return S.phase === "align" ? smooth((S.k - 0.6) / 0.4) : S.phase === "contact" ? 1 - 0.3 * S.k : S.phase === "drive" ? 0.7 * (1 - smooth(S.k / 0.4)) : 0;
  }
  function groundFight(S) {
    const k = fightK(S), ch = S.T.ch, g = ch.group; if (!(k > 0.01) || !g || S.opts.noMove) return;
    const t = (S._ft = (S._ft || 0) + S._fdt), P = ch.parts, L = ch.low || {};
    const heave = Math.sin(t * 7.3) * (0.6 + 0.4 * Math.sin(t * 2.1));
    g.rotation.y += 0.07 * k * heave;                                             // the hips thrown over, and back
    const leg = function (up, lo, ph) { const c = Math.max(0, Math.sin(t * 6.1 + ph)); if (lo) lo.rotation.x += 0.95 * k * c; if (up) up.rotation.x += 0.10 * k * c; };
    leg(P.ll, L.ll, 0); leg(P.rl, L.rl, 2.6);
    if (ch.neck) { ch.neck.rotation.y += 0.35 * k * Math.sin(t * 4.4); ch.neck.rotation.x -= 0.18 * k * (0.5 + 0.5 * Math.sin(t * 3.1)); }
  }
  function groundArms(S, vp) {
    const T = S.T;
    if (T.ch.cuffed) { vp.cuffArms(T.ch, 1); T.ch._vcufF = cuffFrame; return; }
    const ph = S.phase;
    const fk = fightK(S), k1 = ph === "contact" ? (fk > 0 ? clamp01(smooth(S.k * 1.05) * (1 - 0.55 * fk * Math.max(0, Math.sin(S.k * 15)))) : smooth(S.k)) : ph === "approach" || ph === "align" ? 0 : 1;
    const k2 = ph === "drive" ? smooth((S.k - 0.3) / 0.55) : ph === "outcome" || ph === "release" ? 1 : 0;
    if (k1 <= 0 && k2 <= 0) return;
    const f = S.first || 1;
    vp.cuffArms(T.ch, f > 0 ? k1 : k2, f > 0 ? k2 : k1);
    T.ch._vcufF = cuffFrame;
  }
  // out cold: nothing in him fights it (a KO, not a knockdown he is awake for)
  function outCold(S) {
    const Vt = CBZ.vitals;
    if (Vt && typeof Vt.state === "function") { try { const s = Vt.state(S.t); if (s) return s === "ko"; } catch (e) {} }
    const ch = S.T.ch, f = ch && ch.fall;
    return !!(ch && (ch.koPose || (f && f.on && f.ko)));
  }
  // the session is over: he is left where he lies. Cuffed, he lies a beat
  // (whoever cuffed him hauls him up with V.getUp; left alone he gets up on
  // his own clock); not cuffed, his own down clock takes him again.
  function groundEnd(S) {
    const T = S.T, ch = T.ch, f = ch && ch.fall;
    if (S.roll && !S.roll.sw && S.phase !== "align" && S.phase !== "approach") rollSwitch(S);
    if (ch && ch.group && S.x0.set && !S.opts.noMove) {
      setPos(T, S.x0.x, S.x0.y, S.x0.z);
      orient(T, S.roll && !S.roll.sw ? S.roll.yaw0 : (S.gTyaw != null ? S.gTyaw : T.yaw()), 0, 0);
    }
    T._yawLock = null;
    if (f && f.on) {
      f.hold = false;
      if (ch.cuffed) { f.t = 0; f.dur = Math.max(1.5, Math.min(f.dur || 0, 4), S.t.ko || 0); }
    }
  }

  /* THE CUFFS IN THE OFFICER'S HAND: out of the case as his hands go on (the
     contact beat), gone from the hand when the first one closes on a wrist
     (the pair is then half on the man: setCuffs "half"). */
  function handSocket(ch) { return ch && ch.sockets ? ch.sockets.rightHand || null : null; }
  function rigCuffK(ch) {
    const cap = ch && ch.parts && ch.parts.ra && ch.parts.ra.userData && ch.parts.ra.userData.cap;
    return cap && cap.scale && cap.scale.x > 0 ? cap.scale.x : 1 / scaleOf(ch);
  }
  function handCuffsOn(S) {
    if (S.hc || !CBZ.handcuffs || !S.A.ch) return;
    const sock = handSocket(S.A.ch);
    if (!sock) return;
    const p = CBZ.handcuffs.buildOpen();
    p.scale.setScalar(rigCuffK(S.A.ch));
    // the first cuff's lock box in the fist, the rest hanging below it
    p.rotation.set(0, 0, -PI / 2);
    p.position.set(0, -0.02, 0.03);
    sock.add(p);
    S.hc = p;
  }
  function handCuffsOff(S) {
    if (!S.hc) return;
    if (S.hc.parent) S.hc.parent.remove(S.hc);
    S.hc = null;
  }

  function copyCtx(S, c) {
    const o = S._ctxBuf || (S._ctxBuf = { kind: "open", point: { x: 0, y: 0, z: 0 }, dist: 0, drop: 0, surfaceY: 0, obj: null, top: 0 });
    o.kind = c.kind; o.point.x = c.point.x; o.point.y = c.point.y; o.point.z = c.point.z;
    o.dist = c.dist; o.drop = c.drop; o.surfaceY = c.surfaceY; o.obj = c.obj; o.top = c.top;
    return o;
  }
  // THE WORLD PICKS: a shove or a throw goes where the world sends it
  /* TWO PALMS ON OPEN GROUND. A shoved man used to leave the floor: a hop
     with a backward tumble, flat in the air at knee height, then lying there
     knocked out, whatever the shove was. A push in the chest drives a man
     BACK ON HIS FEET: he reels two or three steps catching his weight; only a
     shove with a run behind it (or into a much lighter man) puts him down,
     and then he goes down in his own rig, driven back along the push. Walls,
     rails, ledges and water keep their own outcomes (launch). */
  function shovedOnFeet(S, power, hard) {
    const d = _dirOut(S.dir.x, S.dir.z);
    try {
      if (hard) {
        if (typeof V.knockdown !== "function") return false;
        return !!V.knockdown(S.t, { dir: d, power: power, travel: 0.7 + 0.9 * power, dur: 1.1, ko: false });
      }
      if (typeof V.react !== "function") return false;
      return !!V.react(S.t, { reaction: "stagger", zone: "body", dir: d, power: 0.45 + 0.5 * power, stagger: true, heavy: true, mass: 1.1 + 0.9 * power });
    } catch (e) { return false; }
  }
  function worldOutcome(S, reach) {
    // asked NOW, from where the drive left him (a shove moved him a step)
    const ctx = copyCtx(S, context(S.T.pos, S.dir, reach));
    S.result = S.result || {};
    S.result.outcome = ctx.kind;
    S.result.ctx = ctx;
    S.tFree = true;
    endTargetHold(S);
    // The grab pose is shared. At release, the thrower's strength sets launch speed.
    const power = S.power * (S.A.isPlayer && S.verb === "throw" && CBZ.game.mode === "city" && CBZ.careerBuild ? CBZ.careerBuild.stats().strength : 1);
    if (S.verb === "throw" && S.A.isPlayer && mode() === "city") CBZ.cityThrowStart?.(S.t, ctx.kind);
    const BIw = CBZ.bodyImpact;
    if (S.verb === "shove" && ctx.kind === "wall" && !grappleSteps(S.t) && BIw && BIw.intoWall &&
        BIw.intoWall(S.t, S.T.pos, S.dir.x, S.dir.z, 1.5 + 4 * power, power < 0.75 ? 0.8 : 0.7 + 0.9 * power, power >= 0.75)) {
      // SHOVED INTO A WALL (systems/humancontact.js intoWall): driven back
      // into it on his feet, slammed, and what is left of the push decides
      // whether he comes off it dazed or goes down in front of it. (He used
      // to be launched at it in a hop and lie down.)
    } else if (ctx.kind === "wall" && ctx.dist < 0.35) {
      // already against it: the shove IS the slam
      const sp = 3.5 + 3.5 * power;
      if (CBZ.trauma && CBZ.trauma.slam) CBZ.trauma.slam(S.t, sp, { wall: true, dir: { x: -S.dir.x, z: -S.dir.z } });
      if (sp > 5.5 && CBZ.goreImpact) CBZ.goreImpact(ctx.point.x, S.T.pos.y + 1.15, ctx.point.z, { dir: { x: S.dir.x, y: 0, z: S.dir.z }, amount: 0.4 + 0.3 * power, wall: true });
      if (CBZ.sfx) CBZ.sfx("hit");
      if (power > 0.6 || S.verb === "throw") knock(S.t, _dirOut(-S.dir.x, -S.dir.z), 1.3);
      else if (CBZ.body && CBZ.body.hit && grappleSteps(S.t)) CBZ.body.hit(S.t, { dir: { x: -S.dir.x, z: -S.dir.z }, force: 1.5 });
    } else if (ctx.kind === "open" && S.verb === "shove" && power < 0.75) {
      // a stumble, not a fall: grapple's slide takes it, or a short hop here
      if (CBZ.body && CBZ.body.hit && grappleSteps(S.t)) CBZ.body.hit(S.t, { dir: S.dir, force: 4 + 6 * power });
      else if (!shovedOnFeet(S, power, false)) launch(S.t, "open", ctx, S.dir, power * 0.6, S);
    } else if (ctx.kind === "open" && S.verb === "shove" && !grappleSteps(S.t) && shovedOnFeet(S, power, true)) {
      // (a full-weight shove on open ground: he goes over in his own rig)
    } else {
      launch(S.t, ctx.kind, ctx, S.dir, power, S);
    }
    if (CBZ.sfx) CBZ.sfx(S.verb === "throw" ? "ko" : "punch");
    if (CBZ.shake && (S.A.isPlayer || S.T.isPlayer)) CBZ.shake(S.verb === "throw" ? 0.3 : 0.14);
    if (S.opts.onOutcome && !S._cbDone) { S._cbDone = true; try { S.opts.onOutcome(S, ctx.kind); } catch (e) {} }
  }

  // the target stops being held (outcome launched him, or the hold ended)
  function restoreHands(ch, saved) {
    if (!ch || !saved) return;
    if (saved[0] !== undefined) setHand(ch, "l", saved[0] || "relaxed");
    if (saved[1] !== undefined) setHand(ch, "r", saved[1] || "relaxed");
  }
  function endTargetHold(S) {
    restoreHands(S.T.ch, S.hpT);
    if (S.ownT) { disown(S.t, S); S.ownT = false; }
    S.T._yawLock = null;
    S.t._verbS = null;
    if (S.T.ch) { S.T.ch.verbHold = null; const vp = VP(); if (vp) vp.clear(S.T.ch); }
  }

  /* ============================================================
     THE STRUGGLE: a held man can fight his way out, and it is a CONTEST.
     Owner: "I'm getting handcuffed too easily" — the old struggle was a
     timed press against a grip that lost by default. Now every frame your
     PULL goes against his HOLD (systems/arrest.js A.contest): your wind and
     your strength against his size, his trade, how many hands are on you,
     whether you are pinned or cuffed, and how tired holding you has made him.
     His brace tightens and eases on a beat you can SEE; a wrench in the ease
     is worth four in the brace. Nothing on screen names it: the bodies do.
       player  hold a direction (away from him pulls hardest) = a steady pull;
               Space / W / a click / a tap = a wrench; crouch = dead weight
       NPC     opts.struggle 0..1: how hard and how well he fights (opt-in)
     Breaking free: he staggers a step, you are loose. Cuffs, once on, only
     let you tear away from the man walking you (you are still in them).
     ============================================================ */
  const STRUGGLE_VERBS = { grab: 1, tackle: 1, choke: 1, shield: 1, escort: 1, cuff: 1, carry: 1, drag: 1, mug: 1 };
  let pressAt = -1, pressSeen = -1, clockS = 0;
  function markPress() { pressAt = clockS; }
  function playerHeld() {
    for (let i = 0; i < sessions.length; i++) {
      const S = sessions[i];
      if (!S.done && S.T.isPlayer && S.phase !== "approach" && !S.tFree) return true;
    }
    return false;
  }
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("keydown", function (e) {
      if (!e || e.repeat) return;
      const k = e.key ? String(e.key).toLowerCase() : "";
      if ((k === " " || k === "w" || k === "spacebar") && playerHeld()) markPress();
    }, true);
    // a click or tap only counts while somebody actually has you
    window.addEventListener("mousedown", function (e) {
      if (!(e && e.button === 0 && playerHeld())) return;
      // walked in cuffs, the attack button is the headbutt (systems/melee.js
      // CBZ.melee.butt hands it to the game); anything else held, a wrench
      if (CBZ.melee && CBZ.melee.butt && CBZ.melee.butt()) return;
      markPress();
    }, true);
    window.addEventListener("touchstart", function () { if (playerHeld()) markPress(); }, { passive: true, capture: true });
  }
  function gripOf(S) {
    if (S.opts.grip > 0) return S.opts.grip;
    let k = CBZ.meleeScale ? CBZ.meleeScale(S.a, S.t) : 1;
    if (!(k > 0)) k = 1;
    const a = S.a;
    const trade = a.kind === "guard" || a.kind === "warden" || a.kind === "cop" || a.swat || a.lawTier ? 1.4
      : S.A.isPlayer ? 1.2 : 1.0;
    return Math.max(0.45, Math.min(3.2, k * trade * (a.gripSkill || 1)));
  }
  function canStruggle(S) {
    if (!STRUGGLE_VERBS[S.verb] || S.tFree || S.opts.noStruggle || S.def.stays && S.def.stays(S)) return false;
    const AR = CBZ.arrest;
    if (!AR || !AR.contest) return false;
    // the cuffs hold, not the man: in cuffs you can only tear away from the
    // one walking you (and you are still in them)
    if (S.T.ch && S.T.ch.cuffed && S.verb !== "escort") return false;
    if (S.verb === "cuff" && S.phase !== "align" && S.phase !== "contact" && S.phase !== "drive") return false;   // before they close
    if (S.phase !== "align" && S.phase !== "contact" && S.phase !== "drive" && S.phase !== "hold" && S.phase !== "outcome") return false;
    if (S.sag > 0.7) return false;                             // a choke that far in has him
    if (S.ground && outCold(S)) return false;                  // knocked out cold: nothing in him fights it
    return S.T.isPlayer || S.opts.struggle > 0;
  }
  // the held player's side of it, off the same keys the controller reads
  // (touch sticks and pads write CBZ.keys too)
  function playerInput(S, inp) {
    const keys = CBZ.keys || {};
    const yaw = CBZ.cam && typeof CBZ.cam.yaw === "number" ? CBZ.cam.yaw : 0;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let mx = 0, mz = 0;
    if (keys.w) { mx += fx; mz += fz; }
    if (keys.s) { mx -= fx; mz -= fz; }
    if (keys.d) { mx += rx; mz += rz; }
    if (keys.a) { mx -= rx; mz -= rz; }
    const len = Math.hypot(mx, mz);
    let effort = 0;
    if (len > 0.01) {
      // straight away from the hands on you pulls hardest
      let ax = S.T.pos.x - S.A.pos.x, az = S.T.pos.z - S.A.pos.z;
      const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
      effort = 0.55 + 0.45 * Math.max(0, (mx * ax + mz * az) / len);
    }
    if (keys.c || keys.control) effort = Math.max(effort, 0.35);   // dead weight
    let wrench = false;
    if (pressAt > pressSeen && pressAt >= S.age0) wrench = true;
    pressSeen = pressAt;
    inp.effort = effort; inp.wrench = wrench;
  }
  // an NPC who opted in fights as hard and as well as opts.struggle says
  function npcInput(S, inp, dt) {
    const k = S.opts.struggle;
    const AR = CBZ.arrest;
    S._npcT = (S._npcT || 0) - dt;
    let wrench = false;
    if (S._npcT <= 0) {
      S._npcT = 0.22 + Math.random() * 0.5;
      const good = AR.contest.inEase(S.cst);
      wrench = good ? Math.random() < 0.3 + 0.7 * k : Math.random() < 0.15;
    }
    inp.effort = 0.35 + 0.55 * k;
    inp.wrench = wrench;
  }
  function struggle(S, dt) {
    S.writhe = Math.max(0, (S.writhe || 0) - dt * 3.2);
    const AR = CBZ.arrest;
    const st = S.cst || (AR && AR.contest ? (S.cst = AR.contest.begin(S.opts.seed)) : null);
    if (!st) return;
    if (S.opts.prog0 > 0 && !S._p0) { S._p0 = true; st.prog = Math.min(0.8, S.opts.prog0); }      // (what he had won before he was thrown down: arrest.js)
    if (!canStruggle(S)) {
      // his brace still shows (a man re-setting his grip), nothing is fought
      st.beat = (st.beat + dt * AR.CONTEST.BEAT) % 1;
      const brace = st.beat < 0.5 ? Math.sin(st.beat * 2 * PI) : 0;
      S.strain = Math.max(brace * 0.6, S.strain > 0 ? S.strain - dt * 2.5 : 0);
      return;
    }
    if (S.grip0 == null) { S.grip0 = gripOf(S); S.grip = S.grip0; }
    const inp = S._inp || (S._inp = { effort: 0, wrench: false, hold: 1, pullMul: 1, strength: 1 });
    if (S.T.isPlayer) playerInput(S, inp); else npcInput(S, inp, dt);
    // what state HE is in: tased is jelly, winded is winded (arrest.js)
    const pm = S.opts.pullMulFn ? S.opts.pullMulFn() : 1;
    inp.pullMul = (pm > 0 ? pm : 1) * (S.opts.pullMul > 0 ? S.opts.pullMul : 1);
    // tased on the floor with nobody passing his state in: jelly all the same
    if (!S.opts.pullMulFn && S.T.isPlayer && AR.subduedWhy && AR.subduedWhy() === "tased") inp.pullMul *= 0.2;
    inp.strength = 1;
    const cuffedT = !!(S.T.ch && S.T.ch.cuffed);
    inp.hold = AR.holdOf(S.grip0, {
      tierHold: S.opts.tierHold,
      backup: S.opts.backupN | 0,
      pinned: !!S.opts.pinned || (S.verb === "tackle" && S.phase === "outcome") || !!S.ground,
      cuffed: cuffedT,
      behind: S.def.face === "same",
      hpRatio: S.A.hpRatio ? S.A.hpRatio() : 1,
    });
    const r = AR.contest.step(st, dt, inp, S.T.isPlayer ? AR.wind : null);
    S.grip = S.grip0 * (1 - st.prog);
    S.beat = st.beat; S.cycle = st.cycle;
    // what you see: his brace tightening on the beat, clamping when you fight
    const brace = AR.contest.brace(st);
    S.strain = Math.max(brace * 0.6, S.strain > 0 ? S.strain - dt * 2.5 : 0);
    if (inp.effort > 0.01) { S.writhe = Math.max(S.writhe, 0.4 + 0.6 * inp.effort); S.strain = Math.max(S.strain, 0.8); }
    if (inp.wrench) {
      S.writhe = 1; S.strain = 1;
      if (S.T.isPlayer && CBZ.shake) CBZ.shake(st.lastGood ? 0.16 : 0.07);
    }
    // A MAN FIGHTING IT HOLDS THE VERB UP: the second cuff will not close,
    // the mount will not settle, while he is out-pulling the hands on him
    if (S.phase !== "hold" && isFinite(S.dur) && (st.pullNow > AR.CONTEST.HOLD_K * st.holdNow || (inp.wrench && st.lastGood))) {
      S.pt = Math.max(0, S.pt - dt * (inp.wrench && st.lastGood ? 6 : 1));
    }
    if (r === "escaped") escape(S);
  }
  // BROKE FREE: he staggers back a step, you are loose
  function escape(S) {
    const A = S.A, T = S.T;
    S.result = S.result || {}; S.result.outcome = "escaped";
    S.leaveDown = false; S.how = null;
    if (S.opts.onOutcome && !S._escCb) { S._escCb = true; try { S.opts.onOutcome(S, "escaped"); } catch (e) {} }
    const dx = A.pos.x - T.pos.x, dz = A.pos.z - T.pos.z, d = Math.hypot(dx, dz) || 1;
    finish(S, false);
    if (typeof V.step === "function") { try { V.step(S.a, dx / d, dz / d, 0.45, 0.4); } catch (e) {} }
    else moveBody(A, A.pos.x + dx / d * 0.3, A.pos.y, A.pos.z + dz / d * 0.3, "stand");
    if (CBZ.sfx) CBZ.sfx("punch");
    if (CBZ.shake && T.isPlayer) CBZ.shake(0.3);
  }
  /* HANDS KNOCKED OFF YOU. The man holding you is hit, dropped or jumped:
     a blow on him loosens his grip, a real one (or him going down) ends it.
     Returns true when the session is over. */
  function grabberHit(S) {
    const A = S.A;
    if (S.phase === "approach" || S.tFree) return false;
    const down = S.verb !== "tackle" && A.down();
    const hp = A.isPlayer ? (CBZ.player && CBZ.player.hp) : S.a.hp;
    let drop = 0;
    if (typeof hp === "number") {
      if (S._ahp != null && hp < S._ahp) drop = S._ahp - hp;
      S._ahp = hp;
    }
    // CUFFING TAKES BOTH HANDS AND HIS EYES ON THE WRISTS: a blow that lands
    // on him (a fresh hit reaction on his rig, or 5+ hp off him) ends it,
    // and the cuffs are not on
    let struck = false;
    if (S.verb === "cuff" || S.verb === "uncuff") {
      const hr = A.ch && A.ch.hitReact;
      const on = !!(hr && hr.on), ht = hr ? hr.t : 0;
      const working = S.phase === "align" || S.phase === "contact" || S.phase === "drive";
      struck = working && ((on && (!S._hrOn || ht < S._hrT - 1e-4)) || drop >= 5);
      S._hrOn = on; S._hrT = ht;
    }
    if (!down && drop < 22 && !struck) {
      if (drop >= 5 && S.cst) S.cst.prog = Math.min(0.97, S.cst.prog + 0.3 + drop * 0.02);
      return false;
    }
    S.result = S.result || {}; S.result.outcome = "interrupted";
    finish(S, false);
    return true;
  }

  /* THE LUNGE (a tackle on the player). He commits to where he reads you'll
     be (arrest.js A.lungeAim) and goes, flat out, along that line: no
     homing. You within reach of his arms before the lunge is spent = caught;
     not = he goes full length on the floor (STRIKE's knockdown), and that is
     your head start. Caught while braced and fresh, you can keep your feet. */
  function lungeBegin(S) {
    const AR = CBZ.arrest, A = S.A, T = S.T;
    const t = AR.tier ? AR.tier(S.a) : { lungeSkill: 0.5 };
    const pv = V._pv;
    const aim = AR.lungeAim(A.pos.x, A.pos.z, T.pos.x, T.pos.z, pv.x, pv.z, S.opts.skill != null ? S.opts.skill : t.lungeSkill, S.opts.rng ? S.opts.rng() : Math.random());
    S.lunge = { dx: aim.dx, dz: aim.dz, t: 0, travel: 0, reach: aim.reach };
    S.dir.x = aim.dx; S.dir.z = aim.dz;
  }
  function lungeStep(S, dt) {
    const AR = CBZ.arrest, LU = AR.LUNGE, L = S.lunge, A = S.A, T = S.T;
    const step = Math.min(LU.SPEED * dt, Math.max(0, L.reach - L.travel));
    const lx0 = A.pos.x, lz0 = A.pos.z;
    moveBody(A, lx0 + L.dx * step, A.pos.y, lz0 + L.dz * step, "stand", A.radius * 0.9);
    const moved = Math.hypot(A.pos.x - lx0, A.pos.z - lz0);
    setPos(A, A.pos.x, groundY(A.pos.x, A.pos.z, A.pos.y + 0.45), A.pos.z);
    A.face(Math.atan2(L.dx, L.dz), 1 - Math.exp(-20 * dt));
    L.t += dt; L.travel += step;
    S.aSpeed = moved / Math.max(dt, 1e-4);
    const dx = T.pos.x - A.pos.x, dz = T.pos.z - A.pos.z;
    const d = Math.hypot(dx, dz);
    // his arms close on what is in front of him, not behind his shoulder
    const ahead = (dx * L.dx + dz * L.dz) / (d || 1);
    if (d <= S.work + LU.CATCH && ahead > -0.2) {
      // CONTACT. A braced, fresh man can keep his feet (the stumble clear)
      const P = CBZ.player, keys = CBZ.keys || {};
      const braced = (keys.w || keys.a || keys.s || keys.d || clockS - pressAt < 0.35) ? 1 : 0.4;
      const wind = AR.wind ? AR.wind.get() : 1;
      const backup = Math.max(AR.backup ? AR.backup(S.a, 2.6) : 0, S.opts.backup | 0);      // (opts.backup: they run beside him, city/protection.js)
      const keep = Math.max(0, Math.min(0.42, (0.06 + 0.32 * wind * braced) * (P && P.speed > 3 ? 0.8 : 1) - 0.12 * backup));
      if ((S.opts.rng ? S.opts.rng() : Math.random()) < keep) {
        /* AND IT COSTS HIM. Whoever pushed the stick kept his feet four times in ten, every time, for nothing: four
           guards of the White House dived at one man and he walked on (page, r47). A third of his breath goes on it. */
        if (AR.wind) AR.wind.spend(34);
        S.result = { outcome: "shrugged" };
        finish(S, false);
        lungeSprawl(S, 0.9);
        if (V.react) { try { V.react(S.t, { reaction: "stagger", zone: "body", power: 0.6, stagger: true, dir: { x: L.dx, z: L.dz } }); } catch (e) {} }
        return false;
      }
      return true;
    }
    if (L.t >= LU.TIME + 0.14 || L.travel >= L.reach - 1e-3 || moved < step * 0.3) {
      S.result = { outcome: "missed" };
      finish(S, false);
      lungeSprawl(S, 1.25);
      return false;
    }
    return false;
  }
  // he goes full length where the lunge ran out
  function lungeSprawl(S, dur) {
    if (typeof V.knockdown === "function") {
      try { V.knockdown(S.a, { dir: { x: S.lunge.dx, z: S.lunge.dz }, variant: "face", dur: dur, ko: false, power: 0.8 }); return; } catch (e) {}
    }
    S.a.ko = Math.max(S.a.ko || 0, dur + 1);
  }

  /* ---- START ------------------------------------------------------------ */
  function start(verb, a, t, opts) {
    const def = DEF[verb];
    if (!def) return null;
    a = norm(a); t = norm(t);
    if (!a || !t || a === t) return null;
    // A press while the same throw is winding up used to cancel the
    // session and start another approach, indefinitely delaying release.
    const prev = sessionOf(a);
    if (verb === "throw" && prev?.verb === verb && prev.a === a && prev.t === t) return null;
    opts = opts || {};
    const A = body(a), T = body(t);
    if (!A.pos || !T.pos || !A.ch || !T.ch) return null;
    // THE DEAD are moved like anybody who lies there: dragged, taken over the shoulder, thrown. Nothing else is done to them
    if (A.dead() || (T.dead() && !(verb === "drag" || verb === "carry" || verb === "throw"))) return null;
    // THE RULE (systems/arrest.js): cuffs go on a man who is down or gave up
    if (verb === "cuff" && !opts.force && CBZ.arrest && typeof CBZ.arrest.cuffable === "function") {
      let ok = true;
      try { ok = !!CBZ.arrest.cuffable(t); } catch (e) { ok = true; }
      if (!ok) return null;
    }
    // an existing hold between the same two people is handed over (throw
    // from a grab, carry from a grab, shove out of a clinch)
    let from = null;
    if (prev) {
      const same = prev.a === a && prev.t === t && !prev.done;
      if (same && def.from && def.from.indexOf(prev.verb) >= 0 && (prev.phase === "hold" || prev.phase === "drive")) {
        // the hands are already on him: the new verb starts at its drive
        from = prev.verb;
        prev._handover = true;
        finish(prev, true);
      } else if (same || opts.force) {
        // a different grip (cuffing a man you hold by the collar): let go of
        // that one and do this one properly, turn and all
        cancel(prev);
      } else return null;
    }
    const tprev = sessionOf(t);
    if (tprev && !tprev.done) { if (!opts.force) return null; cancel(tprev); }
    const tf = flightOf(t);
    if (tf && tf.mode === "air") return null;
    if (t._apeHeld || t._apeFlying) return null;          // in an ape's fist / thrown by one
    const down = T.down() || T.dead() || (tf && tf.mode === "down");
    if (def.needDown && !down) return null;
    if (down && !def.allowDown && !from) return null;
    if (A.down()) return null;
    // cuffed where he lies: STRIKE's falls are what lay him there (a page
    // without them has no lying body to cuff), and not a body in the air
    const ground = verb === "cuff" && !!down && !from;
    if (ground) {
      const MP = CBZ.meleePoses;
      if (!MP || typeof MP.startFall !== "function") return null;
      const ph = T.isPlayer && CBZ.player ? CBZ.player._phys : t._phys;
      if (ph && ph.air) return null;
    }
    if (tf) { const i = flights.indexOf(tf); if (i >= 0) endFlight(tf, i); }
    if (CBZ.ragdollLay) CBZ.ragdollLay(t);               // (a dead man the solver still held tore back to where he was shot when he was let go of)

    const S = {
      verb, def, a, t, A, T, opts, from,
      phase: "approach", pt: 0, age: 0, dur: Infinity, k: 0, done: false, result: null, ctx: null,
      // a shove or a tackle hits as hard as the two bodies make it (their
      // masses, his run, where it lands on the man): the same momentum model
      // as walking into somebody (systems/humancontact.js)
      work: 0, dir: { x: 0, z: 1 }, power: opts.power != null ? clamp01(opts.power)
        : ((verb === "shove" || verb === "tackle") && CBZ.bodyImpact ? CBZ.bodyImpact.verbPower(a, t, verb) : 1),
      ownT: false, tFree: false, how: null, sag: 0, crouch: 0, press: 0, wasDown: !!down,
      handsA: [null, null], handsT: [null, null], kA: [0, 0], kT: [0, 0],
      gA: ["grip", "grip"], gT: ["support", "support"],
      poleA: [new THREE.Vector3(), new THREE.Vector3()],
      // the hand shapes each of them had before (given back when they let go)
      hpA: [handPoseOf(A.ch, "l"), handPoseOf(A.ch, "r")], hpT: [handPoseOf(T.ch, "l"), handPoseOf(T.ch, "r")],
      onA: [false, false], onT: [false, false], resA: [-1, -1], resT: [-1, -1],
      pA: [new THREE.Vector3(), new THREE.Vector3()], pT: [new THREE.Vector3(), new THREE.Vector3()],
      x0: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, set: false },
      pl: { lx: 0, lz: 0, dy: 0, relYaw: 0, pitch: 0, pitchA: 0, anchor: null, anchorK: 0, anchorPitch: 0, liftUp: 0, ground: false, drag: false },
      t0: CBZ.now || 0, tSpeed: 0, _tx: 0, _tz: 0, _off: new THREE.Vector3(), _offOk: false,
      travel: 0, travelDone: 0, seed: Math.random(), _cbDone: false, _handover: false,
      handsA2: [null, null], mixA: [0, 0],
      // a hand on its way to a spot that is no contact point (the robbery, the dip): how much of it, and where
      wA: [0, 0], wT: [0, 0], qA: [new THREE.Vector3(), new THREE.Vector3()], qT: [new THREE.Vector3(), new THREE.Vector3()],
      rob: null, prop: null, fist: 0, point: 0,
      ground: ground, first: 0, hc: null, roll: null, gs: null, _gn: null, gTyaw: null, _gMiss: false,
      cancel: null,
    };
    // a blow already landing on him before this began is not a new one
    const hr0 = A.ch.hitReact;
    S._hrOn = !!(hr0 && hr0.on); S._hrT = hr0 ? hr0.t : 0;
    S.cancel = function () { cancel(S); };
    /* A MAN WHO GAVE UP STANDS FOR THE HANDS. Hands up (or already in cuffs),
       he does not walk on while the officer closes the last step: his own
       game used to keep him wandering through the approach (he was only
       the verb's from the align on), so the officer chased a man who had
       surrendered, ran out of approach and the cuffs never went on. From
       the press, he is the verb's (heldBy), standing where he gave up. */
    S.stand = !!STAND[verb] && !T.isPlayer && !down && !from &&
      (!!T.ch.cuffed || !!(CBZ.arrest && CBZ.arrest.surrendered && CBZ.arrest.surrendered(t)));
    S.work = def.work(S);
    // direction: the caller's, or the grabber's line to the target
    const lx = T.pos.x - A.pos.x, lz = T.pos.z - A.pos.z, ll = Math.hypot(lx, lz);
    if (opts.dir) { const d = Math.hypot(opts.dir.x, opts.dir.z) || 1; S.dir.x = opts.dir.x / d; S.dir.z = opts.dir.z / d; }
    else if (ll > 1e-3) { S.dir.x = lx / ll; S.dir.z = lz / ll; }
    else { S.dir.x = fwdX(A.yaw()); S.dir.z = fwdZ(A.yaw()); }
    // reach: the verb only closes the last step itself; the caller walks
    // (opts.far: a menu verb picked a few steps away; the grabber walks it)
    // A TACKLE ON THE PLAYER IS A LUNGE (arrest.js): committed, from arm's
    // reach plus one dive, never a homing run from across the street
    const lunge = verb === "tackle" && T.isPlayer && !from && !opts.homing && !!(CBZ.arrest && CBZ.arrest.lungeAim);
    const reachMax = lunge ? S.work + CBZ.arrest.LUNGE.REACH
      : def.pull ? (def.pullReach || 8) : S.work + (def.close || 1.0) + (def.needDown || ground ? 1.8 : 0) + (opts.far ? (opts.far > 1 ? +opts.far : 2.6) : 0);
    if (!from && ll > reachMax) return null;
    if (verb === "grab" && V.strikeOf?.(a)) V.cancelStrike(a);
    if (lunge) lungeBegin(S);
    if (ground) groundPrep(S);
    // the ring line on his wrists, measured once, so the arms are solved to
    // where the cuffs will close from the first beat
    if (verb === "cuff" && T.ch.low) cuffFit(T.ch);
    if (from) {
      // straight into the drive from the hold that was already there
      S.phase = "drive";
      enterPhase(S, "drive");
      S.x0.set = true;
      S.ownT = own(t, S);
    } else {
      enterPhase(S, "approach");
    }
    S.loose = !!(def.noOwn || opts.loose);      // (he knows nothing of it, or cares nothing, and stays his own man)
    if (S.loose) S.tFree = true;
    a._verbS = S; if (!S.loose) t._verbS = S;
    S.age0 = clockS;                 // presses from before the grab are not a struggle
    sessions.push(S);
    return S;
  }

  function enterPhase(S, ph) {
    if (S.A?.isPlayer || S.T?.isPlayer) CBZ.playLog?.verb(S.verb, ph, S.A?.isPlayer);
    S.phase = ph; S.pt = 0;
    S.dur = ph === "approach" || ph === "hold" ? Infinity : S.def.dur(S, ph);
    if (ph === "align" || (ph === "drive" && S.from)) {
      // from here on the verb has him: capture where he was so align can blend
      const T = S.T;
      if (S.verb === "grab" && V.strikeOf?.(S.t)) V.cancelStrike(S.t);
      if (S.wasDown && !S.ground) rootToHeels(T);
      S.x0.x = T.pos.x; S.x0.y = T.pos.y; S.x0.z = T.pos.z; S.x0.yaw = T.yaw();
      const g = T.ch.group;
      S.x0.pitch = 0;
      if (g && S.wasDown) {
        // a body on the ground: read how far over it is from the rig itself
        world(g);
        const e = g.matrixWorld.elements;
        S.x0.pitch = -Math.acos(Math.max(-1, Math.min(1, e[5])));
      }
      S.x0.set = true;
      if (!S.ownT && !S.loose) S.ownT = own(S.t, S);
      if (S.wasDown && S.T.ch && !S.ground) endFall(S.T.ch);
      // a riot shield: torn off the arm of whoever is taken hold of; whoever takes hold has his on his back
      const RS = CBZ.riotShield; if (RS && STRUGGLE_VERBS[S.verb] && !(S.opts.how === "ask" || S.opts.how === "gun")) { if (S.T.ch && RS.held(S.T.ch)) RS.drop(S.T.ch, { speed: 1.5 }); if (S.A.ch && RS.held(S.A.ch)) RS.sling(S.A.ch, true); }
      if (S.T.ch && !S.loose) S.T.ch.verbHold = { verb: S.verb, role: "t", k: 0, phase: ph };
      if (S.A.ch) S.A.ch.verbHold = { verb: S.verb, role: "a", k: 0, phase: ph };
    }
    if (S.def.enter) S.def.enter(S, ph);
    if (ph === "contact" && S.opts.onContact) { try { S.opts.onContact(S); } catch (e) {} }
    // AN NPC GRABBER STANDS HIS GROUND while his hands work: his own brain may
    // want to walk on (a cop picking his next target mid-cuff), and a body
    // placed off him would be dragged along. The player's feet stay his own.
    if (ph === "contact" && !S.A.isPlayer && STILL[S.verb]) {
      S.aLock = S.aLock || { x: 0, y: 0, z: 0, yaw: 0 };
      S.aLock.x = S.A.pos.x; S.aLock.y = S.A.pos.y; S.aLock.z = S.A.pos.z; S.aLock.yaw = S.A.yaw();
    }
    if (ph === "hold" || ph === "release") S.aLock = S.verb === "grab" || S.verb === "carry" ? null : S.aLock;
    if (ph === "outcome" && S.def.outcome && S.verb !== "tackle") {
      S.def.outcome(S);
      if (S.opts.onOutcome && !S._cbDone) { S._cbDone = true; try { S.opts.onOutcome(S, S.result && S.result.outcome); } catch (e) {} }
    }
    if (S.A.ch && S.A.ch.verbHold) S.A.ch.verbHold.phase = ph;
    if (S.T.ch && S.T.ch.verbHold && !S.loose) S.T.ch.verbHold.phase = ph;
  }
  function nextPhase(S) {
    let i = PH.indexOf(S.phase) + 1;
    while (i < PH.length) {
      const ph = PH[i];
      if (ph === "hold") { if (S.def.hold && !S.tFree && !S.how) break; i++; continue; }
      if (ph === "outcome" && !S.def.outcome && S.verb !== "tackle") { i++; continue; }
      break;
    }
    if (i >= PH.length) { finish(S, false); return; }
    enterPhase(S, PH[i]);
    // zero-length beats pass straight through (their hooks still ran)
    if (S.dur <= 0 && S.phase !== "hold" && !S.done) nextPhase(S);
  }

  function cancel(S) {
    if (!S || S.done) return;
    finish(S, true);
  }
  // end the session. `quiet` = hand over / cancel (no onEnd side effects on the body)
  function finish(S, quiet) {
    if (S.done) return;
    S.done = true;
    const i = sessions.indexOf(S);
    if (i >= 0) sessions.splice(i, 1);
    if (S.a._verbS === S) S.a._verbS = null;
    if (S.t._verbS === S) S.t._verbS = null;
    if (S.rob) robOff(S);
    if (S.prop) { S.prop.drop(); S.prop = null; }
    S.A._yawLock = null;
    handCuffsOff(S);
    // the pair half on him (one wrist closed) comes off with the officer's hands
    if (S.verb === "cuff" && S.T.ch && !S.T.ch.cuffed && halfCuffed(S.T.ch)) setCuffs(S.t, false);
    const vp = VP();
    if (!S._handover) {
      restoreHands(S.A.ch, S.hpA);
      if (!S.tFree) restoreHands(S.T.ch, S.hpT);
    }
    if (S.A.ch) { S.A.ch.verbHold = null; if (vp && !S._handover) vp.clear(S.A.ch); }
    if (!S.tFree) {
      if (S.T.ch) { S.T.ch.verbHold = null; if (vp && !S._handover) vp.clear(S.T.ch); }
      if (!S._handover && S.ground) {
        // left where he lies (cuffed or not): no knockdown, no stand-up
        disown(S.t, S);
        groundEnd(S);
      } else if (!S._handover) {
        disown(S.t, S);
        // a body we were holding off the ground goes back to standing — or,
        // if it was down / knocked out, lies back down through the handoff
        const g = S.T.ch && S.T.ch.group;
        if (g && (S.T._yawLock != null || Math.abs(g.rotation.x) > 0.01 || Math.abs(g.rotation.z) > 0.01)) {
          if (S.wasDown || S.how === "ko" || S.verb === "drag" || S.leaveDown) {
            knock(S.t, _dirOut(-S.dir.x, -S.dir.z), S.how === "ko" ? 6 : 1.5, true);
          } else uprightGroup(S.T);
        } else if (S.how === "ko" || (S.wasDown && S.verb === "carry")) {
          knock(S.t, _dirOut(-S.dir.x, -S.dir.z), S.how === "ko" ? 6 : 1.5);
        }
      } else {
        // the next session inherits ownership
        disown(S.t, S);
      }
    }
    if (S.A.ch && S.A.ch.group && S.A._yawLock == null && Math.abs(S.A.ch.group.rotation.x) > 0.01) uprightGroup(S.A);
    if (!quiet && S.opts.onEnd) { try { S.opts.onEnd(S); } catch (e) {} }
    else if (quiet && S.opts.onEnd && !S._handover) { try { S.opts.onEnd(S); } catch (e) {} }
  }

  /* ---- THE REAR HEADBUTT -------------------------------------------------
     OWNER: "If I hit with hands behind my back, headbutt should be an
     option." Walked in cuffs, the man holding you is right behind you: the
     one weapon you have left is the back of your skull. Chin down and
     forward (the cock), then the head and the shoulders thrown back into his
     face, your weight going back into him with it (the snap). It lands only
     if his face is really there (the two heads, on the live rigs, right
     behind you); the game's own landing (opts.onLand(res), the punch-on-an-
     officer consequences) runs, he takes the blow on his rig (V.react) and a
     man with a broken nose lets go: you tear out of the hold, still cuffed.
     It hurts you too.
       V.headbuttHold(a, { onLand(res), onWhiff() }) -> session | null
       (a held from behind in an escort; null when he is not) */
  const BUTT = { DUR: 0.62, HIT: 0.58, IN: 0.24, REACH: 0.58, SELF: 4 };
  V.BUTT = BUTT;
  function buttCock(b) { const u = b.t / BUTT.DUR; return smooth(u / 0.45) * (1 - smooth((u - 0.45) / 0.13)); }
  function buttSnap(b) { const u = b.t / BUTT.DUR; return smooth((u - 0.45) / 0.13) * (1 - smooth((u - 0.7) / 0.3)); }
  V.headbuttHold = function (a, opts) {
    a = norm(a);
    const S = sessionOf(a);
    if (!S || S.t !== a || S.tFree || S.verb !== "escort" || S.phase === "approach" || S.ground) return null;
    if (S.butt) return S;
    S.butt = { t: 0, done: false, opts: opts || {} };
    return S;
  };
  const _bh = new THREE.Vector3(), _bf = new THREE.Vector3();
  const _bres = { landed: false, blocked: false, slipped: false, zone: "head", dmgMul: 1, reaction: "stagger", point: null,
    dir: { x: 0, z: 0 }, power: 0.85, kind: "headbutt", target: null, attacker: null, heavy: true, weapon: null, stagger: true,
    force: 0, counter: false, blind: true, parried: false, guardBroken: false, ko: false };
  function stepButt(S, dt) {
    const b = S.butt, A = S.A, T = S.T;
    const was = b.t;
    b.t += dt;
    if (was < BUTT.HIT * BUTT.DUR && b.t >= BUTT.HIT * BUTT.DUR) {
      // where his face is, against where the back of your head went
      const th = T.ch.head || (T.ch.parts && T.ch.parts.head);
      let hit = false;
      if (th && contactPoint(A.ch, "headCenter", _bf, true)) {
        th.getWorldPosition(_bh);
        const yaw = T.yaw(), bx = -Math.sin(yaw), bz = -Math.cos(yaw);
        const dx = _bf.x - _bh.x, dy = _bf.y - _bh.y, dz = _bf.z - _bh.z;
        const d = Math.hypot(dx, dy, dz), behind = (dx * bx + dz * bz) / (Math.hypot(dx, dz) || 1);
        hit = d < BUTT.REACH * (A.scale / 0.7 || 1) && behind > 0.4 && Math.abs(dy) < 0.35;
      }
      const o = b.opts;
      if (!hit) { if (o.onWhiff) { try { o.onWhiff(); } catch (e) {} } return; }
      const r = _bres;
      r.landed = true; r.zone = "head"; r.dmgMul = 1; r.reaction = "stagger"; r.point = _bf;
      const yaw = T.yaw();
      r.dir.x = -Math.sin(yaw); r.dir.z = -Math.cos(yaw);
      r.target = S.a; r.attacker = S.t;
      if (o.onLand) { try { o.onLand(r); } catch (e) { if (CBZ.CONFIG && CBZ.CONFIG.DEBUG) console.error("[verbs] butt", e); } }
      if (S.done) return;
      const off = S.a;
      escape(S);                       // a broken nose lets go: out of his hands (still in the cuffs)
      if (r.reaction === "knockdown" && typeof V.knockdown === "function") {
        try { V.knockdown(off, { dir: r.dir, dur: 1.6, ko: false }); } catch (e) {}
      } else if (r.reaction !== "none" && r.reaction !== "dead" && typeof V.react === "function") {
        try { V.react(off, { zone: "head", kind: "headbutt", power: 0.85, dir: r.dir, reaction: "stagger", heavy: true }); } catch (e) {}
      }
      // it hurts you too: the skull that did it rings
      if (T.isPlayer && CBZ.player && typeof CBZ.player.hp === "number" && CBZ.player.hp > BUTT.SELF + 1) CBZ.player.hp -= BUTT.SELF;
      if (T.isPlayer && CBZ.shake) CBZ.shake(0.45);
      return;
    }
    if (b.t >= BUTT.DUR) S.butt = null;
  }

  /* ---- THE PER-FRAME STEP OF ONE SESSION -------------------------------- */
  function stepSession(S, dt) {
    const A = body(S.a), T = body(S.t), def = S.def;
    if (!A.pos || !T.pos || !A.ch || !T.ch) { finish(S, true); return; }
    // a body that died or went down mid-verb (shot, blast) ends it
    if (A.dead() || ((!S.tFree || S.loose) && T.dead() && S.verb !== "drag" && S.verb !== "carry")) { finish(S, true); return; }
    if (S.loose && A.down()) { finish(S, true); return; }
    S.pt += dt; S.age += dt;
    // opts.holdFor / opts.then: hold him that long, then "throw" | "set" | "drop"
    if (S.phase === "hold" && S.opts.holdFor > 0 && S.pt >= S.opts.holdFor && !S.how) {
      release(S, S.opts.then || "set");
      if (S.done) return;
    }

    // A delayed collapse can start between the request and first contact.
    // Replan the approach before choosing the standing/ground pose layers.
    if (S.verb === "cuff" && !S.ground && (S.phase === "approach" || S.phase === "align") &&
        T.ch.fall?.on && T.ch.fall.phase !== "getup" && CBZ.meleePoses?.startFall) {
      S.ground = S.wasDown = true;
      S.stand = false;
      if (S.phase === "align") {
        // The pair already squared up standing. Discard that anchor and
        // walk around to the shoulder before taking either wrist.
        S.x0.set = false;
        enterPhase(S, "approach");
      }
      groundPrep(S);
    }
    // ---- timeline
    for (let guard = 0; guard < 8 && !S.done; guard++) {
      if (S.phase === "approach") {
        if (!approach(S, dt)) break;
        nextPhase(S); continue;
      }
      if (S.phase === "hold") {
        if (!S.how && !(def.holdEnd && def.holdEnd(S))) break;
        nextPhase(S); continue;
      }
      if (S.pt < S.dur) break;
      nextPhase(S);
    }
    if (S.done) return;
    S.k = S.dur > 0 && isFinite(S.dur) ? clamp01(S.pt / S.dur) : 1;
    // how far the two of them are in it: once, as he is squared up; whoever comes out of another hold is in it already
    if (S.inK == null) { const q = T.ch._vp; S.inK = S.from ? 1 : q && q.active ? Math.max(q.w[0], q.w[3]) : 0; }
    if (S.phase === "align") S.inK = Math.max(S.inK, smooth(S.k)); else if (S.phase !== "approach") S.inK = Math.min(1, S.inK + dt / 0.35);
    /* THE HOLDER'S LEGS WALK. A man the verb moves (the walk up to you, V.walk:
       an escort, a march to the cell or the car) has been handed over by his
       own game (police.js skips an officer who is _arresting, guards.js a
       screw on _escort): nobody stepped his legs, so the hold pose left them
       frozen and he slid across the floor. A rig nobody animated this frame,
       the verb animates, at the ground he covered (entities/gait.js measures
       it; the _verbWalk stamp keeps a "stand" call from treating it as
       being carried). */
    if (!A.isPlayer && CBZ.animChar && A.ch._animAt !== CBZ.now) CBZ.animChar(A.ch, S.aSpeed || 0, dt);
    if (!S.ground) A.ch._verbWalk = CBZ.now;
    // the man standing for the hands (S.stand) is the verb's from the press:
    // nobody else animates him while the officer steps in, so the verb does
    if (S.phase === "approach" && S.stand && CBZ.animChar && T.ch._animAt !== CBZ.now) CBZ.animChar(T.ch, 0, dt);
    if (S.phase === "approach") return;
    // on the floor: he got up before the knee went down (his own clock ran
    // out on the walk over), or something else stood him up: not cuffed
    if (S.ground && (S._gMiss || (S.phase !== "release" && !(T.ch.fall && T.ch.fall.on)))) {
      S.result = { outcome: "missed" }; finish(S, false); return;
    }
    if (grabberHit(S)) return;
    struggle(S, dt);
    if (S.done) return;
    if (S.butt) { stepButt(S, dt); if (S.done) return; }
    if (S.gripHit) windGrip(S, dt);
    if (S.robNext && S.phase === "hold" && !S.gripHit) { const f = S.robNext; S.robNext = null; V.rob(S.a, f === true ? null : f); }
    if (S.rob) { robStep(S, dt); if (S.done) return; }
    if (def.track) { def.track(S, dt); if (S.done) return; }

    const vp = VP();
    pullUp(S, dt);
    if (S.aLock && S.phase !== "approach" && S.phase !== "align") {
      setPos(A, S.aLock.x, S.aLock.y, S.aLock.z);
      if (A._yawLock == null) A.face(S.aLock.yaw, 1);
    }
    const yawA = A.yaw();

    // ---- the grabber squares up to him until the hands are on (on the
    // floor: across his back, where the approach turned him)
    if (S.phase === "align" && S.ground) {
      if (S.gs) A.face(S.gs.yaw, 1 - Math.exp(-14 * dt));
    } else if (S.phase === "align" && def.face !== "none") {
      const ty = Math.atan2(T.pos.x - A.pos.x, T.pos.z - A.pos.z);
      A.face(ty, 1 - Math.exp(-14 * dt));
    }
    // ---- he runs in the last of the way: the dive does not stop short and draw the man to it
    if (S.verb === "tackle" && (S.phase === "align" || S.phase === "contact") && !S.opts.noMove) {
      const gap = Math.hypot(T.pos.x - A.pos.x, T.pos.z - A.pos.z) - S.work, d = Math.min(Math.max(0, gap), Math.max(3, Math.min(6.5, S.aSpeed || 0)) * dt);
      if (d > 0) moveBody(A, A.pos.x + S.dir.x * d, A.pos.y, A.pos.z + S.dir.z * d, "stand");
    }
    // ---- the tackle's drive carries both of them
    if (S.verb === "tackle" && S.phase === "drive" && !S.opts.noMove) {
      const want = S.travel * smooth(S.k);
      const d = want - S.travelDone;
      S.travelDone = want;
      moveBody(A, A.pos.x + S.dir.x * d, A.pos.y, A.pos.z + S.dir.z * d, "stand");
    }

    // ---- poses. The grabber's body first: HIS chest (where his lean put it)
    // is what the target is held off, so a man bending in to the wrists does
    // not drive his chest through the other man's back. Then the target is
    // placed, posed, and his own arms solved, before any hand goes on him.
    poseSide(S, A, def.poseA(S), dt);
    if (!S.tFree && S.ground) {
      // ON THE FLOOR: his body is his fall's (held down), his root stays
      // where he lies, only his arms are taken
      holdFall(S);
      groundTarget(S);
      if (S.ownT && CBZ.animChar && !T.isPlayer) CBZ.animChar(T.ch, 0, dt);
      groundTuck(S);
      S._fdt = dt; groundFight(S);
      if (vp) groundArms(S, vp);
    } else if (!S.tFree) {
      if (S.ownT && CBZ.animChar && !T.isPlayer) CBZ.animChar(T.ch, S.tSpeed, dt);
      placeTarget(S, A, T, dt, yawA);
      // walked on his own feet (not lifted, not dragged): his legs follow the
      // ground covered even while his own controller says "stand" (gait.js)
      if (!S.pl.anchor && !S.pl.drag && !S.pl.ground) T.ch._verbWalk = CBZ.now;
      poseSide(S, T, def.poseT(S), dt);
      // his own arms: behind the back for the cuff / escort
      const selfK = def.selfT ? def.selfT(S) : 0;
      if (T.ch.cuffed) { if (vp) vp.cuffArms(T.ch, 1); T.ch._vcufF = cuffFrame; }
      else if (def.selfArms && vp && def.selfArms(S, vp)) { /* one wrist, then the other */ }
      else if (selfK > 0 && vp) {
        if (S.verb === "escort") vp.wristTo(T.ch, -1, cuffWorld(T.ch, -1), selfK);
        else vp.cuffArms(T.ch, selfK);
      }
      // how far HIS lean carries his torso toward the grabber (next frame's placement)
      S._tLean = Math.max(0, -torsoLean(T, fwdX(yawA), fwdZ(yawA)));
    }

    // ---- hands on
    S.handsT[0] = S.handsT[1] = null;
    S.onA[0] = S.onA[1] = false; S.onT[0] = S.onT[1] = false;
    S.kA[0] = S.kA[1] = S.kT[0] = S.kT[1] = 0;
    S.gA[0] = S.gA[1] = "grip"; S.gT[0] = S.gT[1] = "support";
    S.handsA2[0] = S.handsA2[1] = null; S.mixA[0] = S.mixA[1] = 0;
    S.wA[0] = S.wA[1] = S.wT[0] = S.wT[1] = 0; S.fist = S.point = 0;
    def.hands(S);
    // (the bodies are posed: what is reached for lies where it lies now)
    if (S.rob || def.aim) {
      world(A.ch.group); world(T.ch.group);
      if (S.rob) robAim(S); else def.aim(S);
      if (S.done) return;
    }
    const hasT = !S.tFree || S.loose;
    // the fingers close on what they hold, and open again when they let go
    // (set every frame: an armed body's weapon sync rewrites the right hand)
    for (let h = 0; h < 2; h++) {
      const arm = h === 0 ? "l" : "r";
      if (hasT && (S.wA[h] > 0.35 || S.handsA[h] && S.kA[h] > 0.35)) setHand(A.ch, arm, S.gA[h]);
      else if (h === 1 && (S.fist || S.point) && S.hpA[1] !== "pistol") setHand(A.ch, arm, S.fist ? "fist" : "point");
      else if (S.hpA[h] !== undefined) setHand(A.ch, arm, S.hpA[h] || "relaxed");
      if (!S.tFree) {
        if (S.wT[h] > 0.35 || S.handsT[h] && S.kT[h] > 0.35) setHand(T.ch, arm, S.gT[h]);
        else if (S.hpT[h] !== undefined) setHand(T.ch, arm, S.hpT[h] || "relaxed");
      }
    }
    // default "in contact" = fully weighted and past the contact beat
    // (a verb that times its own touches says so with onExplicit)
    for (let h = 0; h < 2; h++) {
      if (!(def.onExplicit & (1 << h)) && S.handsA[h] && S.kA[h] >= 0.999 && (S.phase !== "contact" || S.k >= 1)) S.onA[h] = true;
      if (!(def.onExplicit & (4 << h)) && S.handsT[h] && S.kT[h] >= 0.999) S.onT[h] = true;
    }
    if (S.tFree) { S.onA[0] = S.onA[1] = S.onT[0] = S.onT[1] = false; }
    world(A.ch.group);
    world(T.ch.group);
    for (let h = 0; h < 2; h++) {
      const name = S.handsA[h], w = S.wA[h];
      S.resA[h] = -1;
      if (!hasT || !(name && S.kA[h] > 0.001 || w > 0.001)) continue;
      if (w > 0.001) {
        if (name && S.kA[h] > 0.5) { contactPoint(T.ch, name, S.pA[h], true); S.pA[h].lerp(S.qA[h], w); } else S.pA[h].copy(S.qA[h]);
        S.onA[h] = false;
        S.resA[h] = handTo(A.ch, h === 0 ? "l" : "r", S.pA[h], name && S.kA[h] > 0.5 ? S.kA[h] : w, null);
        continue;
      }
      contactPoint(T.ch, name, S.pA[h], true);
      // a grip sliding from one point to another (the ground cuff's left hand)
      if (S.mixA[h] > 0 && S.handsA2[h]) { contactPoint(T.ch, S.handsA2[h], _V, true); S.pA[h].lerp(_V, S.mixA[h]); }
      if (h === 1 && S.gripHit) {
        const b = S.gripHit, yaw = A.yaw(), co = Math.cos(yaw), si = Math.sin(yaw);
        const back = 0.24 * b.load + 0.036 * b.drive, out = 0.13 * b.load;
        S.pA[h].x -= si * back + co * out;
        S.pA[h].z -= co * back - si * out;
        S.pA[h].y -= 0.055 * b.load;
      }
      if (S.press) {
        // a pat presses IN toward his centre line
        _C.set(T.pos.x, S.pA[h].y, T.pos.z).sub(S.pA[h]);
        const l = _C.length(); if (l > 1e-4) S.pA[h].addScaledVector(_C, S.press / l);
      }
      const pole = def.pole && def.pole(S, h, S.poleA[h]) ? S.poleA[h] : null;
      if (def.palm && CBZ.charArmTo && CBZ.charArmTo.plant) {
        // A SHOVE IS TWO PALMS FLAT ON HIS CHEST, not two fists poking it:
        // the same plant solver as every hand on the world (systems/
        // verbs_pickup.js CBZ.verbs.touch), the palm facing back along the
        // line between the two bodies, fingers up
        _PLN.set(A.pos.x - T.pos.x, 0, A.pos.z - T.pos.z);
        if (_PLN.lengthSq() < 1e-6) _PLN.set(0, 0, 1);
        _PLN.normalize();
        const ud = (h === 0 ? A.ch.parts.la : A.ch.parts.ra).userData, max = ud.pushMax;
        ud.pushMax = leadOf(ud);
        const r = CBZ.charArmTo.plant(A.ch, S.pA[h], h === 0 ? "l" : "r", _PLN, _UPV, S.kA[h], "plant");
        ud.pushMax = max;
        S.resA[h] = r == null ? -1 : r;
        continue;
      }
      S.resA[h] = handTo(A.ch, h === 0 ? "l" : "r", S.pA[h], S.kA[h], pole);
    }
    if (S.gripHit?.contact) {
      const b = S.gripHit;
      if (handPoint(A.ch, "r", _hp) && _hp.distanceTo(S.pA[1]) < 0.12) {
        b.landed = true;
        b.onLand?.(S.t, S.pA[1]);
        if (S.done) return;
        if (T.dead() || S.t.ko > 0 || S.t.char?.fall?.on) { finish(S, true); return; }
      }
    }
    if (S.handsT[0] || S.handsT[1] || S.wT[0] > 0 || S.wT[1] > 0) {
      world(A.ch.group);
      for (let h = 0; h < 2; h++) {
        const name = S.handsT[h], w = S.wT[h];
        S.resT[h] = -1;
        if (S.tFree || !(name && S.kT[h] > 0.001 || w > 0.001)) continue;
        if (w > 0.001) {
          const on = name && S.kT[h] > 0.5;
          if (on) { contactPoint(A.ch, name, S.pT[h], true); S.pT[h].lerp(S.qT[h], w); } else S.pT[h].copy(S.qT[h]);
          S.onT[h] = false;
          S.resT[h] = handTo(T.ch, h === 0 ? "l" : "r", S.pT[h], on ? S.kT[h] : w, null);
          continue;
        }
        contactPoint(A.ch, name, S.pT[h], true);
        if (h === 0 && S.gripHit?.guard) {
          const yaw = T.yaw(), co = Math.cos(yaw), si = Math.sin(yaw);
          contactPoint(T.ch, "collarL", _V, true);
          _V.x += co * 0.16 + si * 0.09;
          _V.y += 0.10;
          _V.z += co * 0.09 - si * 0.16;
          S.pT[h].lerp(_V, S.gripHit.guard);
          S.onT[h] = false;
        }
        S.resT[h] = handTo(T.ch, h === 0 ? "l" : "r", S.pT[h], S.kT[h], null, S.verb === "grab");
      }
    }
    if (vp) closeUp(S, A, T, dt, vp);
    if (CBZ.lockCharacterHips) { CBZ.lockCharacterHips(A.ch); if (!S.tFree) CBZ.lockCharacterHips(T.ch); }
    // The contact pose twists the waist after locomotion has placed the
    // thighs. Reattach both sides to the final pelvis before rendering.
    if (CBZ.charLegRoots && (S.verb === "grab" || A.ch._vp && (A.ch._vp.turn || A.ch._vp.tilt))) {
      CBZ.charLegRoots(A.ch);
      if (!S.tFree) CBZ.charLegRoots(T.ch);
    }
    if (A.ch.verbHold) { A.ch.verbHold.k = Math.max(S.kA[0], S.kA[1]); }
    if (T.ch.verbHold) { T.ch.verbHold.k = Math.max(S.kA[0], S.kA[1]); }
  }

  /* THE BACK DOES THE REST OF THE REACH. Two men pulling away from each other,
     both leaning back, and the collar was 15 cm past the end of the arms that
     held it. An arm at its end takes the trunk with it: the man holding comes
     in over his hips, turned and tilted to whichever arm is short, and the man
     held by the front of his coat leans back no further than the arms on it
     let him. (Read off this picture, carried by the pose layer in the next
     one: entities/verbposes.js reach.) */
  const EASE = 0.03, LEAN_MAX = 0.42, ACROSS = 0.78;
  function closeUp(S, A, T, dt, vp) {
    if (S.tFree || S.pl.ground || S.pl.drag || S.pl.anchor) return;      // (nobody reaches: it goes out by itself)
    const k = 1 - Math.exp(-12 * dt), dive = S.def.feetRel;
    let on = false, rx = 0, ry = 0, rz = 0, most = 0;
    for (let h = 0; h < 2; h++) {
      if (S.resA[h] < 0 || S.wA[h] > 0.001 || !(S.kA[h] > 0.05) || h === 1 && S.gripHit) continue;
      on = true;
      const sd = h === 0 ? 1 : -1, short = armGap(A.ch, h === 0 ? "l" : "r", S.pA[h]) - EASE;
      // (an arm goes 45 degrees across the chest and stops: for what is further round he turns to it)
      const over = dive ? 0 : Math.min(0.5, Math.atan2(-sd * _gP.x, Math.max(0.05, _gP.z)) - ACROSS);
      if (over > 0) { ry -= sd * over * k; most = Math.max(most, 1e-4); }
      if (short <= 0) continue;
      // what a little of each turn about the hips (bend, turn, tilt) brings THIS shoulder nearer, and each in that proportion
      const at = (h === 0 ? A.ch.parts.la : A.ch.parts.ra).position, up = at.y - (A.ch.hipY || 1.2);
      const jx = up * _gP.z, jy = dive ? 0 : -at.x * _gP.z, jz = dive ? 0 : at.x * _gP.y - up * _gP.x, q = short * k / (jx * jx + jy * jy + jz * jz + 0.03);
      rx += jx * q; ry += jy * q; rz += jz * q; most = Math.max(most, short);
    }
    if (!on) return;
    // (face to face there are two chests in it: he comes in to 17 degrees past upright and no further, the other man to upright.
    // Behind a man, down beside him or diving at his legs he bends as far as he must; and who is held from behind leans back INTO the arms)
    const facing = !S.ground && !dive && Math.cos(angDiff(A.yaw(), T.yaw())) < -0.5, ease = most ? 1 : Math.exp(-4 * dt);
    vp.reach(A.ch, rx, ry, rz, ease, LEAN_MAX, facing ? 0.3 : S.ground ? 1.45 : 9);
    if (facing && S.handsA[0] && S.handsA[1]) vp.reach(T.ch, most * 1.5 * k, 0, 0, ease, LEAN_MAX, 0);
  }

  // how far the middle of this body's torso sits along (fx,fz) from its feet
  const _tl0 = new THREE.Vector3(), _tl1 = new THREE.Vector3();
  function torsoLean(B, fx, fz) {
    if (!contactPoint(B.ch, "chest", _tl0, false)) return 0;
    contactPoint(B.ch, "back", _tl1, true);
    const mx = (_tl0.x + _tl1.x) * 0.5 - B.pos.x, mz = (_tl0.z + _tl1.z) * 0.5 - B.pos.z;
    return mx * fx + mz * fz;
  }

  // (and how much of that is only his reaching for the man: it must not push him away again)
  function reachLean(B) { const s = B.ch._vp; return s && s.active && s.lean ? Math.max(0, (_tl0.y + _tl1.y) * 0.5 - B.pos.y - B.hipY) * Math.sin(s.lean * s.w[0]) : 0; }

  // an arm-barred (uncuffed) escort's right wrist goes where a cuff would put it
  const _cw = new THREE.Vector3();
  function cuffWorld(ch, side) { return VP().cuffTarget(ch, side, _cw); }

  function poseSide(S, B, name, dt) {
    const vp = VP();
    if (!vp || !name) return;
    _pp.k = S.k; _pp.in = S.inK; _pp.t = S.age; _pp.phase = S.phase; _pp.seed = S.seed; _pp.verb = S.verb;
    _pp.sag = S.sag; _pp.crouch = S.crouch;
    // the fight inside the hold: his brace strains, the held man writhes
    _pp.strain = B === S.A ? S.strain : 0;
    _pp.writhe = B === S.T ? S.writhe : 0;
    _pp.moving = B === S.A ? S.aSpeed > 0.4 : S.tSpeed > 0.4;
    _pp.knee = null;
    _pp.fold = B === S.T && S.carryFold != null ? S.carryFold : null;      // (how far a carried man's trunk hangs: placeTarget, from the two bodies)
    _pp.gripHit = S.gripHit || null; _pp.rob = S.rob;
    _pp.buttF = 0; _pp.buttS = 0;
    if (S.butt && B === S.T) { _pp.buttF = buttCock(S.butt); _pp.buttS = buttSnap(S.butt); }
    if (S.ground && B === S.A && S.gs) { _pp.knee = groundKnee(S); _pp.kneeSide = S.gs.side; _pp.twist = S.gs.twist; }
    _pp.ground = S.verb === "tackle" && (S.phase === "outcome" || S.phase === "release") && S.result && S.result.outcome === "open" && (B === S.T || S.phase === "outcome" || S.k < 0.5);
    _pp.behind = !!S.behind;
    _pp.fall = _pp.ground && S.phase === "outcome" ? clamp01(S.pt / TACKLE_FALL) : 1; _pp.fallen = _pp.ground && S.phase === "outcome" ? clamp01((S.pt - TACKLE_FALL * 0.8) / 0.22) : 1;
    if (S.verb === "carry" && B === S.A && (S.phase === "drive" || S.phase === "contact" || S.phase === "release")) {
      _pp.k = S.phase === "contact" ? 0.3 * smooth(S.k) : S.phase === "drive" ? S.k : 1 - S.k;
    }
    if (S.verb === "carry" && B === S.T && S.phase === "release") _pp.k = 1 - S.k;
    vp.set(B.ch, name, _pp, S.gripHit ? 28 : S.butt && B === S.T ? 26 : S.verb === "tackle" || S.verb === "shove" || S.verb === "throw" ? 16 : 11);
    vp.write(B.ch, dt);
  }

  /* ---- ROOTS -------------------------------------------------------------
     approach: the grabber closes the last step to where the verb is done
     from (or, for a shield, the hostage is walked back into him). A downed
     man is dragged from his HEAD end: the grabber goes round to beyond his
     head and turns his back on the body. Walks through CBZ.moves (the one
     locomotion layer) when it is loaded; a plain capped step otherwise.
     Returns true when he is there. */
  // strafe: step sideways / back while holding `face` (the last half metre)
  function stepTo(S, B, mover, gx, gz, face, speed, dt, strafe) {
    const M = CBZ.moves;
    if (M && M.motor && M.step) {
      const m = M.motor(mover);
      M.step(m, B.pos, B.yaw(), gx, gz, { speed: speed, stop: 0.03, face: face, lod: 1, accel: 12, decel: 12, strafe: !!strafe }, dt);
      setPos(B, B.pos.x, groundY(B.pos.x, B.pos.z, B.pos.y + 0.45), B.pos.z);
      if (m.yaw != null) B.face(m.yaw, 1);
      return m.gs || 0;
    }
    const dx = gx - B.pos.x, dz = gz - B.pos.z, d = Math.hypot(dx, dz);
    if (d < 1e-4) return 0;
    const st = Math.min(d, speed * dt);
    moveBody(B, B.pos.x + dx / d * st, B.pos.y, B.pos.z + dz / d * st, "stand");
    setPos(B, B.pos.x, groundY(B.pos.x, B.pos.z, B.pos.y + 0.45), B.pos.z);
    B.face(face != null ? face : Math.atan2(dx, dz), 1 - Math.exp(-12 * dt));
    return st / Math.max(dt, 1e-4);
  }
  function approach(S, dt) {
    if (S.opts.noMove) return true;
    if (S.lunge) return lungeStep(S, dt);
    const A = S.A, T = S.T, def = S.def;
    let gx, gz, face = null, settling = false, chase = 0;
    if (S.ground) {
      // beside his back, facing across it (read off where he lies NOW: he
      // may still be going down)
      const gs = groundSpot(S);
      gx = gs.x; gz = gs.z; face = gs.yaw;
      const f = T.ch.fall;
      settling = !!(f && f.on && f.phase === "fall");
    } else if (def.needDown) {
      // beyond his head, facing away from his feet
      contactPoint(T.ch, "backCollar", _W, false);
      let vx = _W.x - T.pos.x, vz = _W.z - T.pos.z;
      const vl = Math.hypot(vx, vz) || 1; vx /= vl; vz /= vl;
      gx = _W.x + vx * (A.depth + 0.28); gz = _W.z + vz * (A.depth + 0.28);
      face = Math.atan2(vx, vz);
    } else {
      const dx = T.pos.x - A.pos.x, dz = T.pos.z - A.pos.z, d = Math.hypot(dx, dz) || 1;
      if (def.pull) {
        // the hostage is walked back into you
        if (d <= S.work + 0.34) return true;       // (two standing bodies push each other off sooner than that: the align brings him in)
        if (S.age > 4) return true;
        const w = S.work;
        S.tSpeed = stepTo(S, T, S.t, A.pos.x + dx / d * w, A.pos.z + dz / d * w, null, def.speed || 2.2, dt);
        A.face(Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
        return false;
      }
      gx = T.pos.x - dx / d * S.work; gz = T.pos.z - dz / d * S.work;
      face = Math.atan2(dx, dz);
      /* A GRAB IS HANDS, NOT A PARKING SPOT. The approach used to end only
         with the grabber's feet inside 4 cm of a point in front of the man,
         walked at 2.6 m/s with a braking motor: a second and more of
         shuffling after a man who had not stopped walking, and "missed" at
         1.6 s if he kept going. The hands go on the moment he is in arm's
         reach and roughly in front; the align squares the pair up. And a man
         walking off is run down, not strolled after. */
      // (and a tackle: at a man who does not stand still the four centimetres never came, and nobody was brought down)
      const dive = S.verb === "tackle";
      // (a shove goes right up to him, and from where it is when his own body stops it there: it stood before him till the time was up)
      if (dive || S.verb === "grab" || S.verb === "shove" && S.age > 0.4 || def.deed) {
        // (whoever already stands nearer than he needs to does not step back for it. And a man who runs is caught at seventy
        // centimetres: two bodies push each other off before they are any nearer, and the hands stayed out behind him till it was over)
        if (d <= S.work + (dive || S.verb === "grab" ? 0.34 : S.verb === "dip" ? 0.12 : 0.22) && Math.abs(angDiff(A.yaw(), face)) < 0.75) { S.aSpeed = 0; return true; }
        const tv = S._apX != null && dt > 1e-4 ? Math.hypot(T.pos.x - S._apX, T.pos.z - S._apZ) / dt : 0;
        S._apX = T.pos.x; S._apZ = T.pos.z;
        S._apV = (S._apV || 0) + (Math.min(8, tv) - (S._apV || 0)) * (1 - Math.exp(-10 * dt));
        chase = S.verb === "dip" ? Math.min(4.8, S._apV + def.speed) : Math.min(dive ? 7.4 : 6.2, Math.max(def.speed || 2.5, S._apV + 2.6, d > S.work + 0.9 ? 4.4 : 0));
      }
    }
    const rem = Math.hypot(gx - A.pos.x, gz - A.pos.z);
    const turned = face == null || Math.abs(angDiff(A.yaw(), face)) < 0.3;
    if (rem <= 0.04 && turned && !settling) { S.aSpeed = 0; return true; }
    /* BLOCKED IN ARM'S REACH. A man standing for the hands (S.stand) with the
       last step to him blocked (a bunk, a table, his own shoulder): the
       grabber stopped gaining and used to stand there until the approach ran
       out and the verb was "missed". Within reach, the hands go on from here;
       the align squares him up and brings the man the rest of the way. */
    if (S.stand && !S.ground) {
      if (S._apRem == null || rem < S._apRem - 0.01) { S._apRem = rem; S._apT = 0; } else S._apT += dt;
      if (S._apT > 0.3 && Math.hypot(T.pos.x - A.pos.x, T.pos.z - A.pos.z) <= S.work + 0.6) { S.aSpeed = 0; return true; }
    }
    if (S.age > (S.opts.far ? (S.opts.far > 1 ? 1.6 + S.opts.far / 2.2 : 2.6) : 1.6) + (S.ground ? 1.4 : 0)) {
      // could not get there (blocked, or he backed off faster than we walk)
      if (rem > 0.35) { S.result = { outcome: "missed" }; finish(S, false); return false; }
      return true;
    }
    if (S.ground) {
      // walk to him facing where he goes; the last step taken square to his back
      const near = rem < 0.6;
      S.aSpeed = stepTo(S, A, S.a, gx, gz, near ? face : null, def.speed || 2.5, dt, near);
      return false;
    }
    S.aSpeed = stepTo(S, A, S.a, gx, gz, face, chase || def.speed || 2.5, dt);
    return false;
  }

  /* ONE OWNER. From the walk up to him until he has him, the holder is this file's, and nobody else steps or turns him (his own
     brain asks here first: city/peds.js move). Holding him he walks by his own errand again, and letting go he is his own. */
  function owns(a) {
    const S = a && a._verbS;
    return !!S && !S.done && S.a === a && !S.opts.noMove && !S.A.isPlayer && S.phase !== "hold" && S.phase !== "release";
  }
  // and he comes to a stand on his own legs, out of the walk he came in
  const _puO = { speed: 0, stop: 0.03, lod: 1, face: null };
  function pullUp(S, dt) {
    const M = CBZ.moves, a = S.a, m = a && a._mv;
    if (!m || !M || !M.step || S.verb === "tackle" || S.aLock || !owns(a)) return;
    if (!((m.vx || 0) * (m.vx || 0) + (m.vz || 0) * (m.vz || 0) > 1e-4)) return;
    M.step(m, S.A.pos, S.A.yaw(), S.A.pos.x, S.A.pos.z, _puO, dt);
    setPos(S.A, S.A.pos.x, S.A.pos.y, S.A.pos.z);
  }

  const _hcO = { x: 0, y: 0, z: 0 };
  function placeTarget(S, A, T, dt, yawA) {
    if (S.opts.noMove) {
      // the caller owns both roots (a cutscene, a netted body): poses and hands only
      const mv = Math.hypot(T.pos.x - (S._tx || T.pos.x), T.pos.z - (S._tz || T.pos.z)) / Math.max(dt, 1e-4);
      S._tx = T.pos.x; S._tz = T.pos.z;
      S.tSpeed += (Math.min(8, mv) - S.tSpeed) * (1 - Math.exp(-10 * dt));
      return;
    }
    if (S.def.stays && S.def.stays(S)) {
      // nobody has his hands on him: he stands where he stood, and looks at whoever it is
      T.face(Math.atan2(A.pos.x - T.pos.x, A.pos.z - T.pos.z), 1 - Math.exp(-9 * dt)); S.tSpeed = 0;
      setPos(T, T.pos.x, groundY(T.pos.x, T.pos.z, T.pos.y + 0.45), T.pos.z);
      return;
    }
    /* YOU TURN AS FAST AS A THUMB; the man at the end of your arm comes round a tenth of a second behind, not bolted to it */
    if (A.isPlayer && (S.verb === "escort" || S.verb === "grab") && !S.butt && !S.gripHit) {
      const q = S._yw || (S._yw = { y: yawA, v: 0 }), x = angDiff(yawA, q.y), m = (q.v + 26 * x) * dt, e = Math.exp(-26 * dt);
      q.v = (q.v - 26 * m) * e; q.y = yawA + (x + m) * e; yawA = q.y;
    } else S._yw = null;
    const o = S.pl;
    o.lx = 0; o.lz = S.work; o.dy = 0; o.relYaw = 0; o.pitch = 0; o.pitchA = 0;
    o.anchor = null; o.anchorK = 0; o.anchorPitch = 0; o.anchorBack = null; o.liftUp = 0; o.ground = false; o.drag = false;
    S.def.place(S, o);
    if (S.butt) o.lz -= BUTT.IN * buttSnap(S.butt) - 0.05 * buttCock(S.butt);
    const fx = fwdX(yawA), fz = fwdZ(yawA);
    // a man fighting the grip wrenches away from it
    if (S.writhe > 0 && !o.ground && !o.drag && !o.anchor) o.lz += 0.05 * S.writhe;
    // held off the grabber's CHEST, not his feet (see stepSession), and off
    // his own lean toward the grabber
    if (!S.def.feetRel && !o.ground && !o.drag) {
      const lean = torsoLean(A, fx, fz) - reachLean(A) + (S._tLean || 0);
      const r = Math.hypot(o.lx, o.lz) || 1;
      o.lx += lean * o.lx / r; o.lz += lean * o.lz / r;
    }
    // local +X of the grabber in world: (cos, -sin)
    const rx = Math.cos(yawA), rz = -Math.sin(yawA);
    let x = A.pos.x + rx * o.lx + fx * o.lz;
    let z = A.pos.z + rz * o.lx + fz * o.lz;
    let y = heldGround(x, z, A) + o.dy;
    let yaw = yawA + o.relYaw, pitch = o.pitch;

    // the grabber's own pitch (the tackle drive / mount)
    if (o.pitchA) orient(A, yawA, o.pitchA, 0);
    else if (A._yawLock != null) orient(A, yawA, 0, 0);

    if (o.ground) {
      // THE MOUNT: him flat on his back where he went down; you kneeling
      // astride his hips, knees on the deck, leaning over his chest. The hip
      // height is YOUR thigh plus YOUR shin, the spot is HIS hip line.
      if (S._gx != null) { x = S._gx; z = S._gz; }
      const gy = groundY(x, z, A.pos.y + 0.45);
      pitch = o.pitch;
      y = gy + (S.behind ? T.front : T.back) * 0.92 * Math.max(0, Math.sin(Math.abs(pitch)) - 0.5) * 2;      // (ON the floor: laid out about the middle of his feet he was half in it)
      S.leaveDown = true;
      const P = A.ch.profile || {};
      const MT = (VP() && VP().MOUNT) || { pitch: 0.45, along: 0.35, spread: 0.3 };
      const th = MT.pitch;
      const kneel = (((P.legUp || 0.48) - 0.02) * Math.cos(MT.spread) + (P.legW || 0.34) * 0.45) * A.scale;
      // a HIGH mount: astride his belly. Either man thicker through the middle
      // than average: the rider sits that much further up, off the belly
      const up0 = T.hipY + MT.along * (T.shoulderY - T.hipY), fat = (S.behind ? T.backX : T.frontX) + A.frontX;
      const up = up0 + fat;
      const hx = x + S.dir.x * up, hz = z + S.dir.z * up;
      const mx = hx - S.dir.x * A.hipY * Math.sin(th), mz = hz - S.dir.z * A.hipY * Math.sin(th);
      const my = gy + kneel - A.hipY * Math.cos(th);
      if (S.phase === "outcome") {
        if (S._m0x == null) { S._m0x = A.pos.x; S._m0y = A.pos.y; S._m0z = A.pos.z; }
        const kk = smooth(S.pt / (TACKLE_FALL + 0.08));          // (over him as he goes down, not before)
        moveBody(A, lerp(S._m0x, mx, kk), lerp(S._m0y, my, kk), lerp(S._m0z, mz, kk), "stand");
        orient(A, yawA, th * kk, 0);
      } else {
        // getting up off him: back onto your feet where your hips were (behind
        // a thicker belly by however much thicker, so your hips do not rise
        // through it)
        const kk = smooth(S.k), bk = 0.15 + fat + (S.behind ? T.frontX : T.backX) + (up - up0);
        moveBody(A, lerp(mx, hx - S.dir.x * bk, kk), lerp(my, groundY(hx, hz, gy + 0.45), kk), lerp(mz, hz - S.dir.z * bk, kk), "stand");
        orient(A, yawA, th * (1 - kk), 0);
      }
    }

    if (o.drag) {
      // the collar is where your hand hangs behind you (it rode above your hip, and
      // he hung there nearly upright, like a plank on its end); his heels on the deck
      // (off the grabber's ROOT, not his shoulder: his lean must not drag the man into him)
      // (a broader or deeper pair than the average one this was tuned on: the
      // collar rides that much further off his back)
      const off = A.depth + 0.2 + A.widthX + A.backX + Math.max(T.frontX, T.backX);
      _W.set(A.pos.x - fx * off - Math.cos(yawA) * 0.12, A.pos.y + A.hipY * 0.92, A.pos.z - fz * off + Math.sin(yawA) * 0.12);
      const gy = heldGround(_W.x - fx * 1.0, _W.z - fz * 1.0, A);
      const T0 = localTable(T.ch), j = CPI.backCollar * 4;
      const L = Math.max(0.5, T0[j + 2] * T.scale);                 // feet -> collar, standing
      const h = Math.min(L * 0.98, Math.max(0.1, _W.y - gy));
      const lean = Math.acos(h / L);                                  // back from vertical
      const k = S.phase === "release" ? 1 - smooth(S.k) : S.phase === "align" ? smooth(S.k) : 1;
      // his collar stays under the hand while he goes up (align) or down
      // (release): the heels slide, so his head never sweeps the grabber's legs
      const p = lerp(PI / 2 * 0.98, lean, k);
      const horiz = L * Math.sin(p);
      x = _W.x - fx * horiz; z = _W.z - fz * horiz; y = gy + tippedUp(T, p);
      pitch = -p;
    }

    if (o.anchor && o.anchorK > 0) {
      // (his parts as last drawn are taken NOW: the measuring below stands his rig at the
      // origin for a moment, and a set built after that, by the fit test further down,
      // was a set of parts at the origin: it compared the carrier with nothing)
      const BPk = CBZ.bodyParts;
      if (BPk && BPk.partsOf) BPk.partsOf(T.ch, 0);
      // closed loop: put HIS contact point on the grabber's shoulder
      contactPoint(A.ch, "shoulderTopR", _W, false);
      const CY = (VP() && VP().CARRY) || { back: 0.24, up: 0.03 };
      const back = o.anchorBack != null ? o.anchorBack : CY.back;
      _W.y += CY.up + o.liftUp;
      _W.x -= fx * back; _W.z -= fz * back;
      const ap = o.anchorPitch;
      // orient first, then measure the offset root -> anchor on the posed rig
      orient(T, yaw, ap, 0);
      /* THE 20 m JUMP. To measure root -> anchor the held man's rig is stood
         at the origin for a moment. For an NPC, T.pos IS that rig's
         position (one object), and it was left there: a dozen lines on,
         the wall sweep takes him "from where he is to where the hold puts
         him", and where he was had just become (0, 0, 0). Every frame of a
         carry in the hall swept a body 24 m down the block from the world's
         origin to the carrier's shoulder. While he was low the way was
         open; once the lift had him a metre up the sweep's band met the
         head of the cell-block doorway, stopped there, and "the pair moves
         as one" moved the CARRIER by the 20 m the sweep fell short. The
         position is put back as soon as the rig has been measured (the
         measuring reads the matrices, which keep the origin pose until
         the next update, as before). */
      const gp0 = T.ch.group.position, gx0 = gp0.x, gy0 = gp0.y, gz0 = gp0.z;
      gp0.set(0, 0, 0);
      world(T.ch.group);
      gp0.set(gx0, gy0, gz0);
      contactPoint(T.ch, o.anchor, _C, true);
      /* THE FIREMAN CARRY, FROM THE TWO BODIES. The table put the front of
         his belt 26 cm BEHIND the top of the shoulder and folded his trunk
         52 degrees further down the back. So his hips hung behind the
         shoulder and his thighs came forward THROUGH the carrier's shoulder
         and chest to reach the front; his arms (75 degrees forward of a
         trunk that points back and down) went into the carrier's back; and
         his head ended at the height of the carrier's hip, where the thigh
         swings back. All of it re-solved every frame of the carry.
           He is a V folded at the HIPS over the carrier's shoulder: trunk
         down the back, legs down the front, a right angle between them.
         The round top of the carrier's trunk on that side (its drawn
         capsule: centre c, radius rA) sits inside the V, touching both
         arms of it: the hip joints are on the V's own middle line at
         (rA + his thickness + 1 cm) x sqrt 2 from c. The V leans so the
         trunk is 30 degrees below level behind and the legs 60 below
         level in front. Sideways his hips are far enough out that they
         clear the carrier's head (its radius, half his width, 1.5 cm).
         How far the trunk hangs is cut back if his head would come down
         to the carrier's hip height (a tall man on a short one): it stays
         above it, out behind, clear of the thighs' swing. On the way up
         the same construction is walked from "belly against the front of
         the shoulder" to this. */
      let fit = false, ax0 = 0, az0 = 0, rxw = 0, rzw = 0;
      const PAk = o.anchor === "belt" && BPk && BPk.partsOf && T.ch.parts && T.ch.parts.ll && T.ch.parts.rl ? BPk.partsOf(A.ch, 0) : null;
      if (PAk && PAk.ok) {
        const fa = PAk.f, tp = T.ch.profile || {}, ts = T.scale || 0.7;
        const mAx = S._ax != null ? A.pos.x - S._ax : 0, mAz = S._az != null ? A.pos.z - S._az : 0;
        const cx = fa[10] + mAx, cy = fa[11], cz = fa[12] + mAz, rA = fa[13];           // the top of his right trunk half, as drawn
        const rT = Math.max((tp.torsoD || 0.29) * 0.5, (tp.legW || 0.268) * 0.5) * ts, halfT = (tp.torsoW || 0.412) * 0.5 * ts;
        const CP0 = (VP() && VP().CARRY) || { pitch: 1.6 };
        const sk = smooth((ap - 0.35) / Math.max(0.2, CP0.pitch - 0.35));               // 0 standing in front .. 1 over the shoulder
        const D = (rA + rT + 0.012) * lerp(1, 1.414, sk);
        let dF = lerp(0.98, 0.259, sk), dU = lerp(0.2, 0.966, sk);
        const dl = Math.hypot(dF, dU); dF /= dl; dU /= dl;
        rxw = -Math.cos(yawA); rzw = Math.sin(yawA);                                     // the carrier's right
        const latC = (cx - A.pos.x) * rxw + (cz - A.pos.z) * rzw;
        const latH = (fa[14] + mAx - A.pos.x) * rxw + (fa[16] + mAz - A.pos.z) * rzw;
        /* (SIDEWAYS FROM THE START. The offset that clears the carrier's head
           came in with the roll, so for the first half of the lift he was
           still centred on the carrier and went up and over with his trunk
           where the carrier's head is: 19 cm of head in trunk. It is the
           carrier's SHOULDER that goes into his belly: he is drawn across to
           it while he is still upright in front (the first fifth of the
           lift, the blend onto the anchor), and comes up beside the head.) */
        const lat = Math.max(latC + 0.03, latH + fa[20] + halfT + 0.015);
        const wx = cx + rxw * (lat - latC) + fx * dF * D, wy = cy + dU * D + 0.4 * o.liftUp, wz = cz + rzw * (lat - latC) + fz * dF * D;
        // his hip joints, on the rig stood at the origin above
        const e1 = T.ch.parts.ll.matrixWorld.elements, e2 = T.ch.parts.rl.matrixWorld.elements;
        _C.set((e1[12] + e2[12]) * 0.5, (e1[13] + e2[13]) * 0.5, (e1[14] + e2[14]) * 0.5);
        _W.set(wx, wy, wz);
        // how far his trunk hangs: 30 degrees below level, less if his head would reach the carrier's hips
        const Lth = Math.max(0.3, (T.shoulderY - T.hipY) + 0.30 * ts / 0.7), rHt = 0.2 * ts / 0.7;
        const sn = Math.max(0.09, Math.min(0.5, (wy - (A.pos.y + A.hipY + rHt + 0.03)) / Lth));
        S.carryFold = PI / 2 + Math.asin(sn) - CP0.pitch;
        fit = true;
      }
      let ax = _W.x - _C.x, ay = _W.y - _C.y, az = _W.z - _C.z;
      ax0 = ax; az0 = az;
      /* HIS LEGS COME TO YOUR HANDS. The shoulder rest is tuned on the
         average body, but a heavy or muscular carrier's arms hang further out
         (a wider chest) and the far hand reaches across to the far thigh: 7 cm
         short mid-lift. Whatever grip THIS carrier's arms cannot span, the
         load is drawn in toward that shoulder by, so the hands close on his
         thighs for every body type. */
      if (S.def.reachHold && CBZ.charArmTo && CBZ.charArmTo.span) {
        world(A.ch.group);
        for (let h = 0; h < 2; h++) {
          const name = S.handsA[h], part = h === 0 ? A.ch.parts.la : A.ch.parts.ra;
          if (!name || !part || !contactPoint(T.ch, name, _R, true)) continue;
          part.getWorldPosition(_V);
          const gx = _R.x + ax - _V.x, gy = _R.y + ay - _V.y, gz = _R.z + az - _V.z;
          const d = Math.hypot(gx, gy, gz), reach = CBZ.charArmTo.span(A.ch, h === 0 ? "l" : "r") * 0.97;
          if (!(d > reach && d > 1e-4)) continue;
          // ACROSS only: in (forward) or down would drive the load through the
          // carrier's own chest and shoulder, so only the sideways span closes
          const lx = Math.cos(yawA), lz = -Math.sin(yawA), lat = gx * lx + gz * lz;
          const keep = Math.sqrt(Math.max(0, reach * reach - (d * d - lat * lat)));
          const sh = lat - Math.sign(lat) * Math.min(Math.abs(lat), keep);
          ax -= lx * sh; az -= lz * sh;
        }
      }
      // (the hands may draw the load ALONG the shoulder to close a grip, never in toward the carrier's head)
      if (fit && (ax - ax0) * rxw + (az - az0) * rzw < 0) { ax = ax0; az = az0; }
      const k = smooth(o.anchorK);
      x = lerp(x, ax, k); y = lerp(y, ay, k); z = lerp(z, az, k);
      pitch = lerp(pitch, ap, k);
    }

    // ALIGN: blend from where he was to where the verb holds him
    if (S.verb === "tackle" && !o.ground) {
      const q = S._ty || (S._ty = { y: T.yaw(), v: 0 }), g = angDiff(yaw, q.y), m = (q.v + 13 * g) * dt, e = Math.exp(-13 * dt);
      q.v = (q.v - 13 * m) * e; q.y = yaw + (g + m) * e; yaw = q.y;
    } else if (S.phase === "align" && S.x0.set) {
      const k = smooth(S.k);
      const yb = lerpAngle(S.x0.yaw, yaw, k);
      x = lerp(S.x0.x, x, k); z = lerp(S.x0.z, z, k); y = lerp(S.x0.y, y, k);
      if (!o.anchor && !o.drag) {
        // a body turning in front of you is WIDER than it is deep: whatever
        // he presents along the line past his depth, he is held that much
        // further out, so his shoulder never sweeps your chest
        const phi = angDiff(yawA, yb);
        const extra = Math.max(0, T.width * Math.abs(Math.sin(phi)) + T.depth * Math.abs(Math.cos(phi)) - T.depth);
        const lx = x - A.pos.x, lz = z - A.pos.z, ll = Math.hypot(lx, lz) || 1;
        x += lx / ll * extra * 1.15; z += lz / ll * extra * 1.15;
      }
      yaw = yb;
      pitch = lerp(S.x0.pitch, pitch, k);
    }
    /* HE IS PLACED WHERE THE TWO BODIES FIT. The table above puts a grabbed
       man 0.44 m in front (the holder's thigh was in his trunk) and a
       carried man's belly on the shoulder (his head was in the carrier's
       trunk on the way up, and against the carrier's thigh on the walk),
       whatever the two bodies are. The part solver is asked, on the two
       rigs as drawn, how far along which line that spot has to move for
       his trunk and head (standing: his thighs too) to clear the holder's
       trunk, head and thighs (systems/humancontact.js holdClear), and he
       is placed there. Out at once; back in no faster than 12 cm/s, so a
       carrier's swinging thigh does not pump him. Not a man on the floor
       (the pin, the drag): those are placed off the floor's own points. */
    if (!o.ground && !o.drag && CBZ.bodyParts && CBZ.bodyParts.holdClear && T.pos && T.ch && A.ch) {
      const HV = S._hc || (S._hc = { x: 0, y: 0, z: 0 });
      const mAx = S._ax != null ? A.pos.x - S._ax : 0, mAz = S._az != null ? A.pos.z - S._az : 0;
      let wx = x - A.pos.x, wz = z - A.pos.z;
      const wl = Math.hypot(wx, wz);
      if (wl > 1e-3) { wx /= wl; wz /= wl; } else { wx = fx; wz = fz; }
      const moved = CBZ.bodyParts.holdClear(A.ch, T.ch, x - T.pos.x - mAx, y - T.pos.y, z - T.pos.z - mAz, !!(o.anchor && o.anchorK > 0), wx, wz, _hcO);
      const nl = moved ? Math.hypot(_hcO.x, _hcO.y, _hcO.z) : 0, pl = Math.hypot(HV.x, HV.y, HV.z);
      if (nl >= pl) { HV.x = _hcO.x; HV.y = _hcO.y; HV.z = _hcO.z; }
      else if (pl > 1e-5) { const k = Math.max(nl / pl, 1 - 0.12 * dt / pl); HV.x *= k; HV.y *= k; HV.z *= k; }
      x += HV.x; y += HV.y; z += HV.z;
    }
    /* WHERE HE IS HELD MOVES LIKE A BODY. Every line above says where he belongs NOW, and he was there now: taken hold of, or
       turned, he was 10 cm somewhere else in the next picture. What he follows is his place AS THE HOLDER SEES IT (so walking
       and turning with him cost nothing), from where he was, setting off from rest. */
    if (!o.ground && !o.drag && !o.anchor && S.verb !== "shove" && S.verb !== "throw") {
      const q = S._at || (S._at = { x: (T.pos.x - A.pos.x) * rx + (T.pos.z - A.pos.z) * rz, z: (T.pos.x - A.pos.x) * fx + (T.pos.z - A.pos.z) * fz, vx: 0, vz: 0 });
      const lx = (x - A.pos.x) * rx + (z - A.pos.z) * rz, lz = (x - A.pos.x) * fx + (z - A.pos.z) * fz, w = S.butt || S.gripHit || S.verb === "tackle" ? 60 : 22, e = Math.exp(-w * dt);
      const ax = q.x - lx, az = q.z - lz, mx = (q.vx + w * ax) * dt, mz = (q.vz + w * az) * dt;
      let ux = (q.vx - w * mx) * e - q.vx, uz = (q.vz - w * mz) * e - q.vz; const u = Math.hypot(ux, uz), top = 28 * dt;
      if (u > top && w < 30) { ux *= top / u; uz *= top / u; q.vx += ux; q.vz += uz; q.x += q.vx * dt; q.z += q.vz * dt; }      // (pulled as hard as an arm pulls: 28 m/s2)
      else { q.vx += ux; q.vz += uz; q.x = lx + (ax + mx) * e; q.z = lz + (az + mz) * e; }
      x = A.pos.x + rx * q.x + fx * q.z; z = A.pos.z + rz * q.x + fz * q.z;
      // (and down a kerb as legs take it: he was 13 cm lower in the next picture)
      const h = S._ay || (S._ay = { y: T.pos.y, v: 0 }), g = h.y - y;
      if (Math.abs(g) > 0.7) { h.y = y; h.v = 0; }
      else { const m = (h.v + 18 * g) * dt, j = Math.exp(-18 * dt); h.v = (h.v - 18 * m) * j; h.y = y + (g + m) * j; y = h.y; }
    } else S._at = S._ay = null;
    // bodies do not go through walls: THE ONE MOVER takes him from where he
    // is to where the hold puts him, swept (a wall or a shut door between
    // stops him on its near face, the rest slides along it), and the pair
    // moves as one. A body on the floor (drag, pin, mount) sweeps low; one
    // on the shoulder sweeps thin and is not shoved for overlap (he lies
    // across the carrier's reach by design: only a crossing stops him).
    if (CBZ.bodyMove && T.pos) {
      _R.set(T.pos.x, y, T.pos.z);
      _holdO.posture = o.ground || o.drag ? "down" : "stand";
      _holdO.radius = o.anchor ? 0.15 : T.radius * 0.85;
      _holdO.feet = o.ground || o.drag ? 0.2 : 0.42;
      _holdO.height = o.ground || o.drag ? 0.7 : 1.7;
      // (ACROSS A SHOULDER he lies: as thick as a body, not as tall as one. He was swept standing up there, from two metres to
      // three and a half, and no door has room for that: whoever carried somebody stood before the lintel and got no further)
      if (o.anchor && o.anchorK > 0) { _holdO.feet = lerp(0.42, -0.2, o.anchorK); _holdO.height = lerp(1.7, 0.3, o.anchorK); }
      _holdO.clear = !o.anchor && !o.ground;
      CBZ.bodyMove(_R, x - T.pos.x, 0, z - T.pos.z, _holdO);
      // (ON A SHOULDER his place is a metre ahead of the carrier's feet, and round a door post that metre stayed outside: he slid on into the
      // flat next door, and the wall between kept him there and held the carrier against it. With a wall between the two he is brought
      // from the carrier's side instead)
      if (o.anchor && o.anchorK > 0.5 && CBZ.rayColliders && CBZ.rayColliders(A.pos.x, y, A.pos.z, _R.x - A.pos.x, 0, _R.z - A.pos.z, 1, null, ANY_WALL)) {
        _R.set(A.pos.x, y, A.pos.z);
        CBZ.bodyMove(_R, x - A.pos.x, 0, z - A.pos.z, _holdO);
      }
      const ddx = _R.x - x, ddz = _R.z - z;
      if (Math.abs(ddx) + Math.abs(ddz) > 1e-4) {
        x = _R.x; z = _R.z;
        if (S.phase !== "align" && !o.ground) moveBody(A, A.pos.x + ddx, A.pos.y, A.pos.z + ddz, "stand");
      }
    }
    // how fast he is being walked (his legs walk at it)
    const mv = Math.hypot(x - T.pos.x, z - T.pos.z) / Math.max(dt, 1e-4);
    S.tSpeed = S.tSpeed + (Math.min(8, mv) - S.tSpeed) * (1 - Math.exp(-10 * dt));
    const amv = Math.hypot(A.pos.x - (S._ax != null ? S._ax : A.pos.x), A.pos.z - (S._az != null ? S._az : A.pos.z)) / Math.max(dt, 1e-4);
    S.aSpeed = (S.aSpeed || 0) + (Math.min(8, amv) - (S.aSpeed || 0)) * (1 - Math.exp(-10 * dt));
    S._ax = A.pos.x; S._az = A.pos.z;
    setPos(T, x, y, z);
    orient(T, yaw, pitch, 0);
  }

  /* ============================================================
     CUFFS: a real pair of handcuffs (entities/handcuffs.js), ON the wrists,
     on anybody.

     Each cuff closes round ITS wrist: the ring sits at the waist of the
     wrist (the narrowest the forearm and hand are, just above the hand,
     measured off this rig's own meshes, clear of the watch), sized to it,
     scaled with this body's hand. The chain is re-seated between the two
     swivels every frame at its own fixed length: the wrists lie side by side
     (verbposes cuffLocal: a ring's width apart) and the cuffs turn on the
     wrists, lock boxes out from his back, just far enough toward each other
     that the swivels sit a chain apart. Nothing is ever stretched.

     setCuffs(a, true | false | "half", opts)
       "half"  the first cuff closed on one wrist (opts.side +1 left / -1
               right), the other still in the officer's hand (opts.hand, an
               Object3D, opts.handK its rig scale): a cuff verb mid-drive
       true    both closed (completes a half pair where it is)
       opts.whileKo: they come off by themselves when his count (a.ko) runs out
     ============================================================ */
  const cuffed = [];         // { a, ch, cuffs: [L, R], chain, fit, k, whileKo, half, hand, handK }
  let cuffFrame = 0;
  const HC = () => CBZ.handcuffs || null;
  /* where on the forearm the ring goes and how big: the elbow frame (rig
     units). The hand hangs from the wrist crease (character.js HANDS) and
     the forearm loft ends there in a dome: between the two is the waist a
     ratchet cuff closes on. Once per rig (and per profile). */
  const _fv = new THREE.Vector3(), _fm = new THREE.Matrix4(), _fi = new THREE.Matrix4();
  function cuffFit(ch) {
    if (ch._cuffFit && ch._cuffFitP === ch.profile) return ch._cuffFit;
    const H = HC(), P = ch.profile || {};
    const k = rigCuffK(ch);
    const lm = CBZ.charArmLandmarks ? CBZ.charArmLandmarks(ch) : null;
    const top = lm && isFinite(lm.handTop) ? lm.handTop : (P.handH || 0.2) - (P.armLo || 0.46);
    const D = H ? H.DIM : { R_IN: 0.0325, R_MIN: 0.026, R_MAX: 0.043, SWING: 0.0026, LOCK_Y: 0.012 };
    let bestY = top, bestR = D.R_IN * k;
    const low = ch.low && ch.low.la, part = ch.parts && ch.parts.la;
    const meshes = [];
    if (part && part.userData) { if (part.userData.lower) meshes.push(part.userData.lower); if (part.userData.cap) meshes.push(part.userData.cap); }
    if (low && meshes.length) {
      low.updateWorldMatrix(true, true);
      _fi.copy(low.matrixWorld).invert();
      const n = 24, y0 = top - 0.02, y1 = top + 0.012, band = D.LOCK_Y * 0.5 * k;
      const rr = new Float32Array(n + 1);
      for (let mi = 0; mi < meshes.length; mi++) {
        const m = meshes[mi];
        const pos = m.geometry && m.geometry.attributes && m.geometry.attributes.position;
        if (!pos) continue;
        m.updateWorldMatrix(true, false);
        _fm.multiplyMatrices(_fi, m.matrixWorld);
        // the forearm is a loft (rings of vertices): its radius BETWEEN the
        // rings is interpolated; the hand is not, so its vertices count
        // across the ring's own width
        const lvY = [], lvR = [];
        for (let i = 0; i < pos.count; i++) {
          _fv.fromBufferAttribute(pos, i).applyMatrix4(_fm);
          if (_fv.y < y0 - 0.05 || _fv.y > y1 + 0.05) continue;
          const r = Math.hypot(_fv.x, _fv.z);
          if (mi === 0) {
            let j = 0;
            while (j < lvY.length && Math.abs(lvY[j] - _fv.y) > 1e-4) j++;
            if (j === lvY.length) { lvY.push(_fv.y); lvR.push(r); } else if (r > lvR[j]) lvR[j] = r;
          } else {
            for (let j = 0; j <= n; j++) {
              const y = y0 + (y1 - y0) * j / n;
              if (Math.abs(_fv.y - y) <= band && r > rr[j]) rr[j] = r;
            }
          }
        }
        if (mi === 0 && lvY.length > 1) {
          const ord = lvY.map((y, i) => i).sort((p, q) => lvY[p] - lvY[q]);
          for (let j = 0; j <= n; j++) {
            const y = y0 + (y1 - y0) * j / n;
            for (let q = 0; q + 1 < ord.length; q++) {
              const a0 = ord[q], a1 = ord[q + 1];
              if (y < lvY[a0] || y > lvY[a1]) continue;
              const t = (y - lvY[a0]) / Math.max(1e-6, lvY[a1] - lvY[a0]);
              const r = lvR[a0] + (lvR[a1] - lvR[a0]) * t;
              if (r > rr[j]) rr[j] = r;
              break;
            }
          }
        }
      }
      let bj = -1;
      for (let j = n; j >= 0; j--) if (rr[j] > 0 && (bj < 0 || rr[j] < rr[bj] - 1e-4)) bj = j;
      if (bj >= 0) { bestY = y0 + (y1 - y0) * bj / n; bestR = rr[bj]; }
    }
    // a ratchet cuff closes down onto the wrist: snug (it takes up the last
    // few percent of a soft forearm), never looser than it has to be
    const rIn = Math.max(D.R_MIN * k, Math.min(D.R_MAX * k, bestR * 0.96));
    const f = { y: bestY, rIn: rIn, rOut: rIn + 2 * D.SWING * k, k: k };
    ch._cuffFit = f; ch._cuffFitP = ch.profile;
    return f;
  }
  function entryOf(ch) { for (let i = 0; i < cuffed.length; i++) if (cuffed[i].ch === ch) return cuffed[i]; return null; }
  function halfCuffed(ch) { const e = entryOf(ch); return !!(e && e.half); }
  function lowOf(ch, side) { return ch.low ? (side > 0 ? ch.low.la : ch.low.ra) : null; }
  function seatOnWrist(e, cuff, side) {
    const low = lowOf(e.ch, side);
    low.add(cuff);
    cuff.position.set(0, e.fit.y, 0);
    cuff.scale.setScalar(e.fit.k);
    if (HC()) HC().setOpen(cuff, 0);
  }
  function dropEntry(e) {
    for (const o of [e.cuffs[0], e.cuffs[1], e.chain]) if (o && o.parent) o.parent.remove(o);
    const i = cuffed.indexOf(e);
    if (i >= 0) cuffed.splice(i, 1);
  }
  function setCuffs(a, on, opts) {
    a = norm(a);
    const ch = rigOf(a);
    if (!ch || !ch.low || !ch.low.la || !ch.low.ra) return false;
    let e = entryOf(ch);
    if (!on) {
      ch.cuffed = false;
      if (VP() && VP().unretract) VP().unretract(ch);
      if (e) dropEntry(e);
      return true;
    }
    const half = on === "half";
    if (!half) ch.cuffed = true;
    if (e) {
      if (opts && opts.whileKo) e.whileKo = true;
      // the second cuff closes on the other wrist
      if (!half && e.half) {
        if (e.cuffs[1]) seatOnWrist(e, e.cuffs[1], -e.half);
        // from here [0] is the one on his LEFT wrist, [1] his right
        if (e.half < 0) { const c = e.cuffs[0]; e.cuffs[0] = e.cuffs[1]; e.cuffs[1] = c; }
        e.half = 0; e.hand = null;
      }
      return true;
    }
    const fit = cuffFit(ch);
    e = { a: a, ch: ch, cuffs: [null, null], chain: null, fit: fit, k: 0, whileKo: !!(opts && opts.whileKo), half: 0, hand: null, handK: 1 };
    const H = HC();
    if (H) {
      const pair = H.build({ r: fit.rIn / fit.k });
      const hc = pair.userData.handcuffs;
      e.chain = hc.chain;
      ch.group.add(hc.chain);
      if (half) {
        // [0] closed on the first wrist, [1] still open in the officer's hand
        e.half = opts && opts.side > 0 ? 1 : -1;
        e.cuffs[0] = hc.cuffs[0]; e.cuffs[1] = hc.cuffs[1];
        seatOnWrist(e, e.cuffs[0], e.half);
        const hand = opts && opts.hand;
        if (hand) {
          e.hand = hand; e.handK = (opts.handK > 0 ? opts.handK : fit.k);
          hand.add(e.cuffs[1]);
          e.cuffs[1].scale.setScalar(e.handK);
          e.cuffs[1].position.set(0, -0.02, 0.03);
          e.cuffs[1].rotation.set(0, 0, PI / 2);          // swivel up out of the fist, toward the chain
          H.setOpen(e.cuffs[1], 0.6);
        } else seatOnWrist(e, e.cuffs[1], -e.half);
      } else {
        // [0] on the LEFT wrist, [1] on the right
        e.cuffs[0] = hc.cuffs[0]; e.cuffs[1] = hc.cuffs[1];
        seatOnWrist(e, e.cuffs[0], 1);
        seatOnWrist(e, e.cuffs[1], -1);
      }
    }
    cuffed.push(e);
    return true;
  }
  function isCuffed(a) { const ch = rigOf(norm(a)); return !!(ch && ch.cuffed); }

  /* TURN A CUFF ON ITS WRIST so its lock box (and swivel) points along
     `u` (world), square round the forearm. */
  const _u = new THREE.Vector3(), _ax = new THREE.Vector3(0, 1, 0), _bz = new THREE.Vector3(), _mb = new THREE.Matrix4();
  const _qi = new THREE.Quaternion();
  function aimCuff(cuff, low, u) {
    low.getWorldQuaternion(_qi).invert();
    _u.copy(u).applyQuaternion(_qi);
    _u.y = 0;
    const l = _u.length();
    if (l < 1e-5) _u.set(1, 0, 0); else _u.multiplyScalar(1 / l);
    _bz.crossVectors(_u, _ax);
    _mb.makeBasis(_u, _ax, _bz);
    cuff.quaternion.setFromRotationMatrix(_mb);
  }
  const _w0 = new THREE.Vector3(), _w1 = new THREE.Vector3(), _p0 = new THREE.Vector3(), _q0 = new THREE.Vector3();
  const _g0 = new THREE.Vector3(), _g1 = new THREE.Vector3();
  // both cuffs turned th from "out of his back" (_q0) toward each other
  // (_p0, left -> right); returns how far apart that leaves the swivels
  function cuffGapAt(A, B, lowL, lowR, th) {
    const H = HC(), c = Math.cos(th), s = Math.sin(th);
    _u.copy(_q0).multiplyScalar(c).addScaledVector(_p0, s);
    _g0.copy(_u); aimCuff(A, lowL, _g0);
    _u.copy(_q0).multiplyScalar(c).addScaledVector(_p0, -s);
    _g1.copy(_u); aimCuff(B, lowR, _g1);
    H.swivel(A, _g0); H.swivel(B, _g1);
    return _g0.distanceTo(_g1);
  }
  const _s0 = new THREE.Vector3(), _s1 = new THREE.Vector3(), _dn = new THREE.Vector3(), _gq = new THREE.Quaternion();
  function poseEntry(e) {
    const H = HC(), ch = e.ch;
    if (!H || !e.chain || !e.cuffs[0] || !e.cuffs[1]) return;
    const hs = scaleOf(ch);
    const kw = e.fit.k * hs;                                  // world metres per real metre on this body
    const A = e.cuffs[0], B = e.cuffs[1];
    if (e.half) {
      // the one on his wrist turns toward the one in the officer's hand
      const lowA = lowOf(ch, e.half);
      lowA.updateWorldMatrix(true, false);
      _w0.set(0, e.fit.y, 0).applyMatrix4(lowA.matrixWorld);
      B.getWorldPosition(_w1);
      _p0.subVectors(_w1, _w0);
      aimCuff(A, lowA, _p0);
    } else {
      const lowL = ch.low.la, lowR = ch.low.ra;
      lowL.updateWorldMatrix(true, false); lowR.updateWorldMatrix(true, false);
      _w0.set(0, e.fit.y, 0).applyMatrix4(lowL.matrixWorld);
      _w1.set(0, e.fit.y, 0).applyMatrix4(lowR.matrixWorld);
      // lock boxes out from his back (the body's -Z), turned toward each other
      // by just what brings the swivels a chain's length apart (a little slack)
      ch.body.getWorldQuaternion(_gq);
      _q0.set(0, 0, -1).applyQuaternion(_gq);
      _p0.subVectors(_w1, _w0);
      const d = _p0.length();
      if (d > 1e-6) _p0.multiplyScalar(1 / d);
      _q0.addScaledVector(_p0, -_q0.dot(_p0));
      if (_q0.lengthSq() < 1e-8) _q0.set(0, -1, 0);
      _q0.normalize();
      // the turn that leaves the swivels 0.9 of a chain apart (bisected: the
      // forearms are not parallel, so no closed form holds); none if the
      // wrists already sit closer than that
      const want = 0.9 * H.CHAIN_LEN * kw;
      let lo = 0, hi = PI / 2, th = 0;
      if (cuffGapAt(A, B, lowL, lowR, 0) > want) {
        for (let it = 0; it < 7; it++) {
          th = (lo + hi) * 0.5;
          if (cuffGapAt(A, B, lowL, lowR, th) > want) lo = th; else hi = th;
        }
        th = (lo + hi) * 0.5;
      }
      cuffGapAt(A, B, lowL, lowR, th);
    }
    // the chain, swivel to swivel, in the rig's group frame
    H.swivel(A, _s0); H.swivel(B, _s1);
    const g = ch.group;
    g.updateWorldMatrix(true, false);
    g.worldToLocal(_s0); g.worldToLocal(_s1);
    g.getWorldQuaternion(_gq).invert();
    _dn.set(0, -1, 0).applyQuaternion(_gq);
    H.seatChain(e.chain, _s0, _s1, _dn, kw / (g.scale.x || 1));
  }
  // every rig a script cuffed with just the flag (a jail cutscene, a prison
  // brain, the city's arrest scenes) wears the pair too: a slow roster sweep
  let rosterT = 0;
  function cuffRoster(dt) {
    rosterT -= dt;
    if (rosterT > 0) return;
    rosterT = 0.3;
    const pc = CBZ.playerChar;
    if (pc && pc.cuffed && !entryOf(pc)) setCuffs(playerActor(), true);
    const lists = [CBZ.npcs, CBZ.guards, CBZ.cityPeds, CBZ.cityCops, CBZ.cityMedics, CBZ.bots];
    for (let li = 0; li < lists.length; li++) {
      const L = lists[li];
      if (!L || !L.length) continue;
      for (let i = 0; i < L.length; i++) {
        const a = L[i], ch = a && (a.char || a.ch);
        if (ch && ch.cuffed && ch.parts && !entryOf(ch)) setCuffs(a, true);
      }
    }
  }
  function poseCuffs(dt) {
    const vp = VP();
    if (!vp) return;
    cuffRoster(dt);
    for (let i = cuffed.length - 1; i >= 0; i--) {
      const e = cuffed[i], ch = e.ch;
      if (e.half) {
        // the pair half on him belongs to a cuff verb: gone with it
        if (!e.a._verbS || e.a._verbS.done) { dropEntry(e); continue; }
      } else if (!ch.cuffed || (e.whileKo && !(e.a.ko > 0))) { setCuffs(e.a, false); continue; }
      if (!ch.group || ch.group.visible === false) continue;
      if (!e.half) {
        e.k = Math.min(1, e.k + dt * 4);
        if (ch._vcufF !== cuffFrame) vp.cuffArms(ch, smooth(e.k));
      }
      // the steel is 5 mm: past 40 m nobody sees the cuffs turn on the wrists
      const cam = CBZ.camera;
      if (cam && cam.position && ch.group.position.distanceToSquared(cam.position) > 1600 && e.posed) continue;
      e.posed = true;
      poseEntry(e);
    }
  }

  /* ============================================================
     A SECOND PAIR OF HANDS — V.assist(a, S)

     An arrest with two officers in reach used to be one officer working and
     the other standing off at the order distance, watching. Now the second
     one joins the session's TARGET:
       on the floor (a ground cuff)   he goes down on the other side of the
                                      man and puts his knee across the backs
                                      of the man's thighs (the same knee-down
                                      body as the cuffer, a.kneelCuff, the
                                      knee aimed at the legs), a hand flat on
                                      the small of his back: the legs are
                                      pinned while the wrists are taken
       on his feet (a standing cuff,  he takes the man's other arm: at his
       the escort walk)               right shoulder, his hand on the upper
                                      arm, walking with him
     He closes the last metres himself (CBZ.moves, the same stepTo every
     grabber uses; the caller brings him from further off), he counts as one
     of the session for the contact solver (a._verbS: humancontact.js does
     not push him off the man he is kneeling on or off his partner), and he
     lets go the frame the session ends. His being there is what the
     struggle's backup count reads (arrest.js A.backup): two men on you hold
     harder, and you can see why.
       V.assist(a, S) -> record | null   V.unassist(a)   V.assisting(a) -> S | null
     ============================================================ */
  const assists = [];
  const _aP = { k: 0, t: 0, phase: "hold", moving: false, sag: 0, crouch: 0, seed: 0, ground: false, verb: "assist",
    strain: 0, writhe: 0, knee: null, kneeSide: 1, twist: 0, buttF: 0, buttS: 0 };
  const _aK = { x: 0, y: 0, z: 0 };
  const _aL = new THREE.Vector3(), _aR = new THREE.Vector3(), _aH = new THREE.Vector3();
  function assistOf(a) { for (let i = 0; i < assists.length; i++) if (assists[i].a === a) return assists[i]; return null; }
  V.assist = function (a, S) {
    a = norm(a);
    if (!a || !S || S.done || isPlayerA(a) || a === S.a || a === S.t) return null;
    if (S.verb !== "cuff" && S.verb !== "escort") return null;
    const A = body(a);
    if (!A.pos || !A.ch || A.dead() || A.down()) return null;
    const own = sessionOf(a);
    if (own && own !== S) return null;                 // his hands are already on somebody
    let R = assistOf(a);
    if (R && R.S === S) return R;
    if (R) dropAssist(R);
    R = { a, S, state: "go", t: 0, k: 0, gx: 0, gz: 0, yaw: 0, side: 1, ground: false, hand: null, arm: "l", speed: 0,
      hp: [handPoseOf(A.ch, "l"), handPoseOf(A.ch, "r")] };
    assists.push(R);
    a._verbS = S;
    return R;
  };
  function dropAssist(R) {
    const i = assists.indexOf(R);
    if (i >= 0) assists.splice(i, 1);
    if (R.a._verbS === R.S) R.a._verbS = null;
    const A = body(R.a);
    if (A && A.ch) { const vp = VP(); if (vp) vp.clear(A.ch); restoreHands(A.ch, R.hp); }
  }
  V.unassist = function (a) { const R = assistOf(norm(a)); if (R) dropAssist(R); };
  V.assisting = function (a) { const R = assistOf(norm(a)); return R && !R.S.done ? R.S : null; };
  // where he goes and what he puts his hands on, read off the man as he is now
  function assistSpot(R, A, T) {
    const S = R.S;
    R.ground = S.verb === "cuff" && !!S.ground && !S.lifting;
    if (R.ground) {
      const gs = S.gs;
      if (!gs) return false;                           // the cuffer has not picked his side yet
      // the far side of him, kneeling across the backs of his thighs
      const nx = -gs.nx, nz = -gs.nz;
      contactPoint(T.ch, "thighBackL", _aL, true);
      contactPoint(T.ch, "thighBackR", _aR, true);
      const P = A.ch.profile || {};
      const kx = (_aL.x + _aR.x) * 0.5 + nx * 0.06, kz = (_aL.z + _aR.z) * 0.5 + nz * 0.06;
      const ky = Math.max(_aL.y, _aR.y) + (P.legW || 0.34) * GROUND.kneeUp * A.scale;
      const yaw = Math.atan2(-nx, -nz), xwx = Math.cos(yaw), xwz = -Math.sin(yaw);
      const side = gs.ux * xwx + gs.uz * xwz >= 0 ? 1 : -1;     // the knee leg on his head side
      const hipXm = (P.hipX || 0.2) * A.scale * side;
      const hx = kx + nx * GROUND.hipBack, hz = kz + nz * GROUND.hipBack;
      R.gx = hx - xwx * hipXm; R.gz = hz - xwz * hipXm; R.yaw = yaw; R.side = side;
      _aK.x = kx; _aK.y = ky; _aK.z = kz;
      // the hand on the small of his back, the side nearest him
      contactPoint(T.ch, "lowBackL", _aL, true);
      contactPoint(T.ch, "lowBackR", _aR, true);
      const dl = Math.hypot(_aL.x - R.gx, _aL.z - R.gz), dr = Math.hypot(_aR.x - R.gx, _aR.z - R.gz);
      R.hand = dl <= dr ? "lowBackL" : "lowBackR";
      R.arm = side > 0 ? "l" : "r";
      return true;
    }
    // on his feet: at his right shoulder, facing where he faces, his left
    // hand on the man's right upper arm (the escort has the left arm)
    const ty = T.yaw(), fx = fwdX(ty), fz = fwdZ(ty);
    const rx = -Math.cos(ty), rz = Math.sin(ty);           // the man's right (his +x is his left)
    const off = T.width * 0.5 + A.width * 0.5 + 0.12;
    R.gx = T.pos.x + rx * off - fx * 0.12; R.gz = T.pos.z + rz * off - fz * 0.12;
    R.yaw = ty; R.side = 1; R.hand = "upperArmR"; R.arm = "l";
    return true;
  }
  function stepAssist(R, dt) {
    const S = R.S, A = body(R.a), T = S.T;
    if (S.done || !A || !A.pos || !A.ch || A.dead() || A.down() || !T || !T.ch || S.tFree) { dropAssist(R); return; }
    if (sessionOf(R.a) !== S) { dropAssist(R); return; }          // taken by another verb
    R.t += dt;
    const vp = VP();
    const ok = assistSpot(R, A, T);
    let speed = 0;
    if (ok) {
      const rem = Math.hypot(R.gx - A.pos.x, R.gz - A.pos.z);
      if (R.state === "go") {
        const near = rem < 0.6;
        speed = stepTo(R, A, R.a, R.gx, R.gz, near ? R.yaw : null, rem > 2.2 ? 4.2 : 2.4, dt, near);
        if (rem < 0.08 && Math.abs(angDiff(A.yaw(), R.yaw)) < 0.25) { R.state = "on"; R.t = 0; }
        else if (R.t > 7) { dropAssist(R); return; }               // could not get round to him
      } else {
        // on him: keep the spot (he walks with a walked man, stays put on a lying one)
        if (rem > 1.6) { R.state = "go"; R.t = 0; R.k = 0; }
        else if (rem > 0.02) speed = stepTo(R, A, R.a, R.gx, R.gz, R.yaw, Math.max(2.4, (S.tSpeed || 0) * 1.4), dt, true);
        else A.face(R.yaw, 1 - Math.exp(-12 * dt));
        R.k = Math.min(1, R.k + dt / (R.ground ? 0.6 : 0.35));
      }
    }
    R.speed = speed;
    if (CBZ.animChar && A.ch._animAt !== CBZ.now) CBZ.animChar(A.ch, speed, dt);
    if (!ok || R.state !== "on" || !vp) return;
    // the body
    _aP.k = R.k; _aP.t = R.t; _aP.phase = R.k < 1 ? "align" : "hold"; _aP.seed = S.seed;
    _aP.moving = speed > 0.4; _aP.strain = S.strain || 0; _aP.writhe = 0;
    if (R.ground) {
      const y = A.yaw(), dx = _aK.x - A.pos.x, dz = _aK.z - A.pos.z;
      _aK.x = dx * Math.cos(y) - dz * Math.sin(y);
      _aK.z = dx * Math.sin(y) + dz * Math.cos(y);
      _aK.y = _aK.y - A.pos.y;
      _aP.knee = _aK; _aP.kneeSide = R.side; _aP.twist = 0;
      vp.set(A.ch, "a.kneelCuff", _aP, 11);
    } else {
      _aP.knee = null;
      vp.set(A.ch, "a.escort", _aP, 11);
    }
    vp.write(A.ch, dt);
    // the hand
    world(A.ch.group);
    world(T.ch.group);
    if (contactPoint(T.ch, R.hand, _aH, true)) {
      setHand(A.ch, R.arm, R.ground ? "plant" : "grip");
      handTo(A.ch, R.arm, _aH, smooth(R.k));
    }
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(A.ch);
  }
  function stepAssists(dt) {
    for (let i = assists.length - 1; i >= 0; i--) {
      const R = assists[i];
      try { stepAssist(R, dt); } catch (e) { dropAssist(R); if (CBZ.CONFIG && CBZ.CONFIG.DEBUG) console.error("[verbs] assist", e); }
    }
  }

  /* ============================================================
     THE LATE PASS (order 91)
     ============================================================ */
  let lastMode = null;
  function update(dt) {
    if (!(dt > 0)) return;
    if (dt > 0.1) dt = 0.1;
    clockS += dt;
    // a mode change drops every hold and every body in flight: the next world
    // has different people in it
    const m = mode();
    if (m !== lastMode) {
      if (lastMode !== null) {
        for (let i = sessions.length - 1; i >= 0; i--) cancel(sessions[i]);
        for (let i = flights.length - 1; i >= 0; i--) endFlight(flights[i], i);
        for (let i = assists.length - 1; i >= 0; i--) dropAssist(assists[i]);
      }
      lastMode = m;
    }
    const vp = VP();
    if (vp) vp.tick();
    cuffFrame++;
    trackPlayer(dt);
    stepFlights(dt);
    for (let i = sessions.length - 1; i >= 0; i--) {
      const S = sessions[i];
      if (!S || S.done) continue;
      try { stepSession(S, dt); } catch (e) { finish(S, true); if (CBZ.CONFIG && CBZ.CONFIG.DEBUG) console.error("[verbs]", e); }
    }
    // the second pairs of hands, after the sessions they join have placed the man
    if (assists.length) stepAssists(dt);
    if (vp) vp.fade(dt);
    // (his heels trail on the road and not in it: the floor's own fit, limb by limb, after the last who posed him)
    if (CBZ.fallFloorFit) for (const S of sessions) if (S.verb === "drag" && !S.done && !S.tFree && S.phase !== "approach" && S.phase !== "align" && S.T.ch) CBZ.fallFloorFit(S.T.ch, S.T.ch.group, 0.001, dt);
    poseCuffs(dt);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(91, update);
  // the player's measured ground velocity (what a man lunging at him reads)
  V._pv = { x: 0, z: 0, lx: null, lz: null };
  function trackPlayer(dt) {
    const P = CBZ.player, pv = V._pv;
    if (!P || !P.pos) return;
    if (pv.lx != null && dt > 0) {
      let vx = (P.pos.x - pv.lx) / dt, vz = (P.pos.z - pv.lz) / dt;
      const sp = Math.hypot(vx, vz);
      if (sp > 14) { vx = vz = 0; }                    // a teleport, not a run
      const k = Math.min(1, dt * 12);
      pv.x += (vx - pv.x) * k; pv.z += (vz - pv.z) * k;
    }
    pv.lx = P.pos.x; pv.lz = P.pos.z;
  }

  /* ============================================================
     QUERIES + RELEASE
     ============================================================ */
  function sessionOf(a) {
    a = norm(a);
    const S = a && a._verbS;
    return S && !S.done ? S : null;
  }
  function holding(a) {
    const S = sessionOf(a);
    return S && S.a === norm(a) && !S.tFree && !S.def.deed && S.phase !== "approach" ? S.t : null;
  }
  /* A DEED IS RUNNING: the robbery, the dip, the threat. It takes its two seconds and is over; nobody is "in his hands"
     meanwhile (the thumb offered Throw, Carry and Drop in the middle of a robbery, and a robbery at gunpoint threw the view
     out of his eyes and back). -> the session | null */
  function deed(a) { const S = sessionOf(a); return S && S.a === norm(a) && (S.def.deed || S.rob) ? S : null; }
  // one question for "who has him": a verb's grabber, or an ape's fist
  // (systems/ape_combat.js keeps its own swing; the answer is shared)
  function heldBy(t) {
    t = norm(t);
    const S = sessionOf(t);
    if (S && S.t === t && !S.tFree && (S.phase !== "approach" || S.stand)) return S.a;
    return (t && t._apeHeld) || null;
  }
  function busy(a) {
    a = norm(a);
    if (!a) return false;
    if (sessionOf(a)) return true;
    if (flightOf(a)) return true;
    if (a._apeHeld || a._apeFlying) return true;
    const B = body(a);
    return B.down();
  }
  /* release(aOrS, how): "set" (put him down / let go gently, the default),
     "drop" (let go now), "throw" (heave him where you face). */
  function release(x, how) {
    let S = x && x.def && x.verb ? x : sessionOf(x);
    if (!S || S.done) return false;
    how = how || "set";
    if (how === "throw") {
      if (S.verb === "throw") return false;
      const A = S.A;
      const dir = { x: fwdX(A.yaw()), z: fwdZ(A.yaw()) };
      return !!start("throw", S.a, S.t, { dir: dir, power: 1, onOutcome: S.opts.onOutcome, onEnd: S.opts.onEnd });
    }
    if (S.phase === "release") { if (how === "drop") S.how = "drop"; return true; }
    if (S.phase === "hold" || S.phase === "drive" || S.phase === "outcome") {
      S.how = how;
      if (how === "drop" && S.verb === "carry") {
        // he slides off the shoulder and hits the deck
        const A = S.A;
        S.tFree = true;
        endTargetHold(S);
        const dir = { x: -Math.cos(A.yaw()), z: Math.sin(A.yaw()) };  // off the right side
        launch(S.t, "open", null, dir, 0.3, S);
        enterPhase(S, "release");
        return true;
      }
      enterPhase(S, "release");
      return true;
    }
    cancel(S);
    return true;
  }

  // who the player (or anyone) would reach with this verb right now
  const _cand = [];
  function reach(verb, A, T) {
    const def = DEF[verb] || DEF.grab;
    const a = A ? body(A) : null, t = T ? body(T) : null;
    const dA = a ? a.depth : 0.18, dT = t ? t.depth : 0.18, arm = a ? a.arm : 0.63;
    const fake = { A: { depth: dA, arm: arm, shoulderY: a ? a.shoulderY : 1.29, hipY: a ? a.hipY : 0.665 }, T: { depth: dT } };
    if (def.pull) return def.pullReach || 8;
    return def.work(fake) + (def.close || 1) + (def.needDown ? 1.8 : 0);
  }
  function pick(a, verb, opts) {
    a = norm(a);
    const A = body(a);
    if (!A || !A.pos) return null;
    opts = opts || {};
    const r = opts.reach || reach(verb || "grab", a);
    const cone = opts.cone != null ? opts.cone : V.CONE;
    let dx0, dz0;
    if (opts.dir) { dx0 = opts.dir.x; dz0 = opts.dir.z; }
    else if (A.isPlayer && CBZ.cam && typeof CBZ.cam.yaw === "number") { dx0 = -Math.sin(CBZ.cam.yaw); dz0 = -Math.cos(CBZ.cam.yaw); }
    else { dx0 = fwdX(A.yaw()); dz0 = fwdZ(A.yaw()); }
    let list = opts.candidates;
    if (typeof list === "function") { _cand.length = 0; list(_cand); list = _cand; }
    if (!list) {
      if (CBZ.worldActors) list = CBZ.worldActors(_cand);
      else list = CBZ.bots || [];
    }
    // opts.look: the man you LOOK at wins, not the one at your elbow — the
    // distance is weighted by how far off your view line he stands, so a man
    // dead ahead at 4 m beats one at 2 m off your shoulder
    const look = !!opts.look;
    let best = null, bd = look ? Infinity : r;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || t === a || isPlayerA(t) || t.dead) continue;
      if (sessionOf(t) || flightOf(t)) continue;
      const T = body(t);
      if (!T.pos || !T.ch) continue;
      const dn = T.down();
      if (opts.down === true && !dn) continue;
      if (opts.down !== true && !opts.anyDown && dn) continue;
      const dx = T.pos.x - A.pos.x, dz = T.pos.z - A.pos.z, d = Math.hypot(dx, dz);
      if (d > r || d < 0.05) continue;
      if (Math.abs(T.pos.y - A.pos.y) > 1.2) continue;
      const dot = (dx / d) * dx0 + (dz / d) * dz0;
      if (dot < cone) continue;
      const w = look ? d * (1 + 6 * (1 - dot)) : d;
      if (w > bd) continue;
      // no verbs through a wall
      _wbY = A.pos.y || 0; _wbX = A.pos.x; _wbZ = A.pos.z; _wbDX = dx / d; _wbDZ = dz / d; _wbL = d;
      if (CBZ.segmentHitsCollider && CBZ.segmentHitsCollider(A.pos.x, A.pos.z, T.pos.x, T.pos.z, 0, wallBetween)) continue;
      bd = w; best = t;
    }
    return best;
  }
  let _wbY = 0;
  let _wbX = 0, _wbZ = 0, _wbDX = 0, _wbDZ = 0, _wbL = 0;
  function wallBetween(c) {
    if (c._city && mode() !== "city") return false;
    if (c._prison && CBZ.prisonRoot && CBZ.prisonRoot.visible === false) return false;
    if (!(c.y1 == null || c.y1 > _wbY + 1.3)) return false;   // a waist-high rail you reach over
    const t = rayHit(c, _wbX, _wbZ, _wbDX, _wbDZ, 0);
    return t >= 0 && t < _wbL;
  }
  // IS THERE SOMETHING SOLID BETWEEN TWO PEOPLE? (arrest.js asks before any
  // hands go on: no cuffs through a wall, a door, a floor). A waist-high
  // rail is reached over; a slab wholly above head height is not between.
  function wallOrSlab(c) {
    if (c.y0 != null && c.y0 > _wbY + 1.8) return false;
    return wallBetween(c);
  }
  function lineBlocked(ax, ay, az, bx, bz) {
    if (!CBZ.segmentHitsCollider) return false;
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
    if (d < 0.05) return false;
    _wbY = ay || 0; _wbX = ax; _wbZ = az; _wbDX = dx / d; _wbDZ = dz / d; _wbL = d;
    return !!CBZ.segmentHitsCollider(ax, az, bx, bz, 0, wallOrSlab);
  }

  /* ============================================================
     THE NAMESPACE (only CORE's keys; STRIKE adds its own)
     ============================================================ */
  V.body = body;
  V.lineBlocked = lineBlocked;
  V.isPlayer = isPlayerA;
  V.playerActor = playerActor;
  V.contacts = contacts;
  V.contactPoint = contactPoint;
  V.context = context;
  V.start = start;
  V.release = release;
  V.sessionOf = sessionOf;
  /* (and while V.walk takes him somewhere with somebody in his hands: his own errand stepped the same legs in the same
     picture, every turn began again from rest, and he carried you down a hall sideways at twenty degrees a second) */
  V.owns = function (a) { const S = a && a._verbS; return owns(a) || !!S && !S.done && S.a === a && S.phase === "hold" && (CBZ.now || 0) - (S.walkAt || -1e9) < 90; };
  V.punchHold = punchHold;
  V.holding = holding;
  V.deed = deed;
  V.heldBy = heldBy;
  // a body its own game must leave alone right now: held by a verb, or in a
  // verb's flight / on-the-floor beat (entities/npc.js, guards.js ask this)
  V.held = function (a) { a = norm(a); return !!(a && (heldBy(a) || flightOf(a))); };
  /* WALK A HOLD. The grabber of a session walks to (x,z) through CBZ.moves
     (the one locomotion layer) and the held body goes with him, hands on. For
     a scripted march (a screw walking a prisoner to his cell, a cop to the car).
     Returns the distance still to go. */
  V.walk = function (x, S, gx, gz, speed, dt, face) {
    S = S && S.def ? S : sessionOf(x);
    if (!S || S.done || !(dt > 0)) return 0;
    const A = body(S.a);
    if (!A.pos) return 0;
    S.walkAt = CBZ.now || 0;
    const d = Math.hypot(gx - A.pos.x, gz - A.pos.z);
    if (d < 0.05) return 0;
    stepTo(S, A, S.a, gx, gz, face == null ? Math.atan2(gx - A.pos.x, gz - A.pos.z) : face, speed || 1.4, dt);
    return Math.hypot(gx - A.pos.x, gz - A.pos.z);
  };
  V.endFall = endFall;
  // the struggle input (tools/verbs-check.mjs presses it by hand); gripOf(S) for a read
  V.press = markPress;
  V.playerHeld = playerHeld;
  V.grip = function (S) { return S && S.grip != null ? S.grip : null; };
  V.busy = busy;
  V.setCuffs = setCuffs;
  V.cuffed = isCuffed;
  // THE GROUND CUFF is in (a caller may cuff a man where he lies: V.cuff on
  // a downed target kneels on him and leaves him lying, cuffed)
  V.cuffDown = true;
  V.GROUND = GROUND;
  V.groundSpot = function (S) { return S && S.def ? groundSpot(S, {}) : null; };
  V.cuffFit = function (a) { const ch = rigOf(norm(a)); return ch ? cuffFit(ch) : null; };
  V.reach = reach;
  V.pick = pick;
  V.CONE = 0.3;
  V.launch = function (a, kind, dir, power) { const B = body(norm(a)); const c = context(B.pos, dir, 3); launch(norm(a), kind || c.kind, c, dir, power); };
  V.update = update;               // the late pass (tools/verbs-check.mjs drives it by hand)
  V.sessions = sessions;
  V.flights = flights;
  V.handTo = handTo;
  V.handPoint = handPoint;
  V.DEFS = DEF;
  ["grab", "carry", "throw", "shove", "tackle", "cuff", "uncuff", "frisk", "drag", "escort", "choke", "shield", "mug", "dip", "menace"]
    .forEach(function (verb) { V[verb] = function (a, t, opts) { return start(verb, a, t, opts); }; });
})();
