/* ============================================================
   entities/character.js — the human body + a layered PROCEDURAL
   animation rig: TWO-SEGMENT LOFTED LIMBS (tapered, rounded, a ball at
   every elbow and knee — see the LIMBS block) with real hands.

     root (g)            ← world transform (position / facing / KO)
      ├─ ll, rl          ← leg pivots at the HIPS
      │    └─ low        ← KNEE pivot (shin + shoe cap live here)
      └─ body            ← hip-locked pelvis + upper body; bob / sway / lean
          ├─ pelvis, torso, collar
          ├─ la, ra      ← arm pivots at the SHOULDERS
          │    └─ low    ← ELBOW pivot (forearm + the real hand + hand socket)
          └─ neck → head ← head pivot for look / bob

   Joint conventions (facing +z):
     negative rotation.x on a hip/shoulder swings the limb FORWARD.
     KNEE only folds BACKWARD  → knee rotation.x >= 0.
     ELBOW only folds FORWARD  → elbow rotation.x <= 0.

   Compatibility contract kept for every other system:
     rig.parts.{ll,rl,la,ra}    = the TOP pivots (hip/shoulder), as before
     part.userData.main         = the UPPER segment mesh
     part.userData.cap          = the hand mesh (arms: fphands body LOD) / shoe cap
     part.userData.low          = the NEW joint pivot group
     part.userData.lower        = the NEW lower segment mesh
     rig.low.{ll,rl,la,ra}      = the joint pivots (same objects as .low)
     rig.sockets.*              = same objects as before (now parented at the
                                  real wrist inside the elbow group)
     rig.skinSlots.arms/legs    = STILL length-2 upper meshes (wounds.js
                                  indexes [0]/[1] and checks length===2)
     rig.skinSlots.armsLower/legsLower = the new lower meshes
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const boxGeom = CBZ.boxGeom;
  // Every material on a body is marked to show its authored colour on screen
  // (the look curve, world/materials.js). Pages without that file get the
  // plain materials they always had.
  const lookMat = CBZ.lookMat || function (m) { return m; };
  const cmat = CBZ.bodyMat || CBZ.cmat;
  const mat = function (color, opts) { return lookMat(CBZ.mat(color, opts)); };
  let _headBase = null;

  CBZ.CONFIG = CBZ.CONFIG || {};
  /* CHAR_SLEEP_POSE — a body in a bed used to be the STANDING rig rolled 90°
     about Z, i.e. the exact pose a KO'd corpse holds on the pavement: straight
     legs, standing-idle arms, chin level. Every bedroom in the game therefore
     contained a plank. On → `ch.lying` (city/propuse.js publishes it) runs a
     real sleep pose inside that same roll: knees drawn up, spine curled, one
     arm folded in, head settled, chest breathing. Flip false (or
     ?cfg_CHAR_SLEEP_POSE=0) and the branch never runs — the plank comes back,
     which is the one-line revert.
     CHAR_SEAT_POSTURE — a sofa, a throne, a bar stool and an office chair all
     produced ONE identical upright chair pose. On → the seat's own `kind`
     (carried through CBZ.propSeatRef as seatRef.kind) picks a posture family.
     Off → every seat gets today's single pose, byte-identical. */
  if (CBZ.CONFIG.CHAR_SLEEP_POSE == null) CBZ.CONFIG.CHAR_SLEEP_POSE = true;
  if (CBZ.CONFIG.CHAR_SEAT_POSTURE == null) CBZ.CONFIG.CHAR_SEAT_POSTURE = true;
  if (CBZ.CONFIG.CHAR_PELVIS_FOLLOW == null) CBZ.CONFIG.CHAR_PELVIS_FOLLOW = true;
  /* CHAR_PRONE_GUN_POSE — the prone arms. Off → the shipped -1.32/-1.40
     shoulders, which drive both arms (and the weapon) through the floor.
     CHAR_GUN_GROUND_REST — the held weapon's ground contact solve (below).
     Off → the weapon socket never moves and a gun may sit in the dirt.
     CHAR_HEAVY_CARRY — weapon-data.js `hold.heavy` blending in the low-ready
     and present poses. Off → every gun is carried identically, as before. */
  if (CBZ.CONFIG.CHAR_PRONE_GUN_POSE == null) CBZ.CONFIG.CHAR_PRONE_GUN_POSE = true;
  // PORT ARMS long-gun carry (see the LONG-GUN carry note in animChar); false
  // = the round-2 thigh-hang pose and holsterprops' hanging barrel direction.
  if (CBZ.CONFIG.CHAR_PORT_ARMS_CARRY == null) CBZ.CONFIG.CHAR_PORT_ARMS_CARRY = true;
  if (CBZ.CONFIG.CHAR_GUN_GROUND_REST == null) CBZ.CONFIG.CHAR_GUN_GROUND_REST = true;
  if (CBZ.CONFIG.CHAR_HEAVY_CARRY == null) CBZ.CONFIG.CHAR_HEAVY_CARRY = true;

  /* ==== LIMBS — TAPERED, ROUNDED, JOINTED ==================================
     Owner, 2026-09-28: "make the arms and legs much more realistic." Every
     limb segment was a plain box (boxGeom), kept that way for two reasons the
     human lead wrote down: the painted-clothes atlas mapped a box's six faces,
     and pedinstance.js drew every box from one shared unit cube. Both are
     answered here instead of by keeping the box:

     SHAPE. Each segment is a lofted tube through a short table of cross
     sections (LIMB_SHAPES): a deltoid that caps the shoulder, a bicep that
     bulges forward, an elbow that narrows, a forearm whose belly sits high and
     whose wrist is wider front-to-back than side-to-side (the hand's own wrist
     stub fits inside it); a full upper thigh, a quad that bulges forward, a
     knee, a calf whose belly sits BEHIND the shin, an ankle that disappears
     into the shoe collar. A clothed segment is its own, smoother section
     (fabric does not show a bicep): a sleeve with a cuff lip at the wrist, a
     trouser leg that falls straight and breaks over the shoe.

     JOINTS. Each segment is closed by a dome centred ON its joint pivot, and
     the upper segment's section at the joint is at least as wide as the lower
     one's. So the upper segment alone holds a whole ball round the elbow /
     knee, and the lower segment rotates inside that ball: a bend can never
     open a gap, and because nothing is skinned there is no vertex blending to
     collapse into a candy wrapper. tools/limb-check.mjs sweeps the pose range
     and measures it.

     PAINT. The tube's circumference is split into four quadrants at 45°
     (front / side / back / side, the same order and u direction as a
     BoxGeometry's faces), with duplicated seam vertices, so city/clothes.js
     hands its sleeve / trouser atlas rows to CBZ.humanLimbGeometry and the
     garment lands where it did on the box — v runs along the segment's old
     box span, so a cuff painted low in the row is still at the wrist.

     INSTANCING. Every segment is baked from a CANONICAL shape (per segment,
     variant, LOD and width:length aspect) scaled by one affine matrix L. A
     flat-coloured segment carries `_cbzUnit = {geo: canonical, L}`, which
     pedinstance.js pools exactly like the unit box: shape by instance matrix,
     so a child's arm and a guard's arm share one pool. Painted segments pool
     by geometry, as the painted boxes always did.

     COMPAT. geometry.parameters still reports the old box (width/height/
     depth) so everything that sizes itself off a limb box (wounds.js decals,
     warlord pads, clothes.js geomOk) keeps working; the mesh sits where the
     box sat. CBZ.humanLimbHalfAt(geometry, y) answers the real half-extent
     at a height for anything that must sit ON the surface.

     LOD. rig.setHandLod(2) (peds.js, past ~30 m) also swaps the limbs to the
     8-sided far loft (~90 tris a segment vs ~230 near). */
  const LIMB_TUCK = 0.02;       // the joint pivot sits this far above the upper segment's box end
  const LIMB_OVERLAP = 0.06;    // the lower segment's box reaches this far above its joint
  // rows: [t, rx, rz, cz] — t 0 = the segment's top joint .. 1 = its bottom end;
  // rx / rz = half-extent across / front-back as a share of the box's half
  // width / depth; cz = the section centre's forward shift (share of half depth).
  // top / bot = end-dome height as a share of that end's radius.
  /* MUSCLE. A limb is a slim base loft plus a list of MUSCLES laid on it:
     [t, su, sd, angle, sa, amp0, amp1] — a mound (or a groove, amp < 0)
     centred at t, fading over su above and sd below it, at `angle` degrees
     round the limb (0 = the front, 90 = the side, 180 = the back; anything
     between is mirrored left and right, so one loft serves both arms), sa
     radians wide, standing amp0 + def * amp1 half-widths proud. `def` is the
     body's definition (LIMB_DEF): the same anatomy, soft on a child or a
     heavy man, plain on a fit one, cut deep on a man who trains.
     The arm: three deltoid heads that end in a notch half way down the side,
     the biceps in front below it, the two triceps heads behind and higher,
     the groove between them, the point of the elbow; the forearm's
     brachioradialis and extensors high up, then tendon. The leg: the quads'
     outer sweep, the teardrop over the knee, the hamstrings, the kneecap and
     the two heads of the calf with the edge under them. */
  const LIMB_DEF = [0.10, 0.36, 0.62, 1.0, 1.4];
  const ARM_UP_MUS = [
    [0.10, 0.15, 0.20, 90, 0.70, 0.035, 0.085], [0.15, 0.13, 0.17, 36, 0.40, 0.020, 0.060], [0.13, 0.13, 0.16, 144, 0.42, 0.015, 0.055],
    [0.47, 0.10, 0.10, 90, 0.42, -0.015, -0.075],
    [0.64, 0.17, 0.14, 0, 0.60, 0.040, 0.130], [0.42, 0.16, 0.19, 150, 0.44, 0.030, 0.115], [0.62, 0.10, 0.14, 128, 0.30, 0.010, 0.050],
    [0.80, 0.12, 0.10, 180, 0.42, 0.000, -0.045], [0.66, 0.18, 0.18, 93, 0.26, -0.005, -0.055],
    [0.90, 0.05, 0.08, 0, 0.45, 0.000, -0.030], [1.00, 0.07, 0.10, 180, 0.40, 0.030, 0.006]];
  const ARM_LO_MUS = [
    [0.00, 0.10, 0.08, 180, 0.40, 0.0333, 0.0067], [0.20, 0.09, 0.19, 50, 0.44, 0.025, 0.085], [0.28, 0.12, 0.20, 142, 0.44, 0.020, 0.075],
    [0.08, 0.035, 0.06, 0, 0.40, -0.010, -0.020], [0.55, 0.16, 0.20, 96, 0.30, 0.000, -0.030], [0.74, 0.14, 0.12, 0, 0.24, -0.010, -0.020]];
  const LEG_UP_MUS = [
    [0.42, 0.24, 0.24, 64, 0.46, 0.015, 0.070], [0.40, 0.20, 0.24, 0, 0.34, 0.012, 0.055], [0.84, 0.09, 0.07, 40, 0.36, 0.018, 0.075],
    [0.90, 0.07, 0.06, 0, 0.26, -0.010, -0.045], [0.56, 0.24, 0.20, 154, 0.40, 0.020, 0.065], [0.56, 0.26, 0.24, 103, 0.22, -0.008, -0.045],
    [0.99, 0.07, 0.08, 180, 0.42, -0.045, -0.015]];
  const LEG_LO_MUS = [
    [0.00, 0.05, 0.045, 0, 0.34, 0.045, 0.010], [0.10, 0.035, 0.05, 0, 0.26, -0.012, -0.020],
    [0.25, 0.10, 0.13, 153, 0.38, 0.030, 0.105], [0.43, 0.06, 0.07, 180, 0.52, -0.008, -0.038], [0.24, 0.12, 0.14, 180, 0.14, -0.008, -0.035],
    [0.32, 0.15, 0.28, 32, 0.34, 0.008, 0.040], [0.80, 0.12, 0.10, 180, 0.32, -0.020, -0.015], [0.935, 0.025, 0.025, 90, 0.34, 0.035, 0]];
  const LIMB_SHAPES = {
    // AN ARM IS DEEPER THAN IT IS WIDE below the shoulder, and at the shoulder
    // it is a BALL: rx = rz at t 0 and a dome as tall, centred on the pivot, so
    // however the arm turns the shoulder it shows is the same shoulder, and the
    // chest's fillet (THE SHOULDER IS ONE BODY) meets it in every pose.
    // P.armW is the ball's depth: every jacket pad, armhole and sleeve head is
    // cut to it. Real sections on a 1.79 m man (R = 7.2 cm): a 13.5 cm deltoid,
    // a 10.5 x 12 cm upper arm, a 9 cm elbow; the last section of the upper arm
    // IS the first of the forearm (x0.9: limb() lowK), so a straight elbow has
    // no step and no ring.
    armUp: {
      bare: { top: 1, bot: 1, mus: ARM_UP_MUS, rows: [
        [0.00, 0.95, 0.95, 0.00], [0.10, 0.92, 0.95, 0.00], [0.22, 0.85, 0.89, 0.00], [0.36, 0.75, 0.80, 0.00],
        [0.50, 0.68, 0.74, 0.01], [0.66, 0.64, 0.71, 0.02], [0.80, 0.605, 0.655, 0.02], [0.92, 0.592, 0.60, 0.00], [1.00, 0.594, 0.594, 0.00]] },
      cloth: { top: 0.97, bot: 1, mus: ARM_UP_MUS, musK: 0.40, rows: [
        [0.00, 0.93, 0.95, 0.00], [0.10, 0.90, 0.95, 0.00], [0.24, 0.86, 0.95, 0.00], [0.45, 0.80, 0.89, -0.012], [0.65, 0.72, 0.81, 0.02],
        [0.82, 0.64, 0.69, 0.01], [1.00, 0.63, 0.65, 0.00]] },
    },
    // THE WRIST: the crease is the hand's own wrist plus a hair (rx 0.34 /
    // rz 0.50 of the box = 2.2 x 3.2 cm on a man round a hand's 2.0 x 2.9;
    // x across the palm's thickness, z along its width). A sleeve ends looser
    // (a hem hangs round a wrist) in a flat cuff band that rolls in at the
    // edge. tools/wrist-seam-check.mjs measures the fit in every hand pose.
    armLo: {   // the elbow (t 0) .. the wrist crease (t 1), where the hand's stub enters
      bare: { top: 1, bot: 0.20, mus: ARM_LO_MUS, rows: [
        [0.00, 0.66, 0.66, 0.00], [0.05, 0.662, 0.661, 0.00], [0.14, 0.692, 0.682, 0.01], [0.24, 0.71, 0.71, 0.01], [0.42, 0.63, 0.66, 0.01],
        [0.62, 0.52, 0.60, 0.00], [0.82, 0.415, 0.55, 0.00], [0.94, 0.36, 0.52, 0.00], [1.00, 0.348, 0.508, 0.00]] },
      cloth: { top: 1, bot: 0.22, rows: [
        [0.00, 0.70, 0.722, 0.00], [0.22, 0.74, 0.775, 0.01], [0.76, 0.59, 0.68, 0.00],
        [0.90, 0.49, 0.635, 0.00], [0.965, 0.49, 0.635, 0.00], [1.00, 0.455, 0.60, 0.00]] },
    },
    /* THE THIGHS MEET (owner 2026-11-22: "middle crotch ... still looks like
       diaper"). Two ROUND thighs side by side leave a deep V between them
       front and back, so the hips above had to bridge it with a flat panel,
       and that panel over two round legs is what read as a brief. A thigh at
       the top is not round: pressed against the other one it is a rounded
       square. Rows may carry a 5th value, the section's squareness (2 = an
       ellipse, the default; 3.4 = a rounded square): the top of the thigh is
       square and turns round by mid-thigh, so the two legs make one flat
       front with a seam down the middle, and the hips lie flush on them. */
    legUp: {
      bare: { top: 0.92, bot: 1, mus: LEG_UP_MUS, rows: [
        [0.00, 0.96, 0.96, 0.00, 2.0], [0.16, 0.98, 0.99, 0.02, 2.15], [0.45, 0.87, 0.92, 0.05, 2.1],
        [0.66, 0.77, 0.82, 0.04, 2.04], [0.82, 0.69, 0.74, 0.03, 2], [1.00, 0.66, 0.68, 0.01, 2]] },
      cloth: { top: 0.92, bot: 1, rows: [
        [0.00, 0.96, 0.96, 0.00, 2.0], [0.18, 0.98, 0.99, 0.01, 2.15], [0.55, 0.88, 0.90, 0.02, 2.1],
        [1.00, 0.75, 0.77, 0.00, 2]] },
      shorts: { top: 0.92, bot: 0.03, rows: [
        [0.00, 0.96, 0.96, 0.00, 2.0], [0.18, 0.98, 0.99, 0.01, 2.15], [0.55, 0.89, 0.92, 0.02, 2.1],
        [0.86, 0.80, 0.83, 0.02, 2], [0.93, 0.80, 0.83, 0.02, 2]] },
    },
    legLo: {   // the knee (t 0) .. the sole line inside the shoe (t 1)
      bare: { top: 1, bot: 0.22, mus: LEG_LO_MUS, rows: [
        [0.00, 0.72, 0.75, 0.01], [0.10, 0.725, 0.77, -0.02], [0.28, 0.76, 0.83, -0.09],
        [0.46, 0.66, 0.72, -0.08], [0.64, 0.52, 0.57, -0.06], [0.82, 0.41, 0.47, -0.05], [1.00, 0.44, 0.50, 0.02]] },
      cloth: { top: 1, bot: 0.3, rows: [
        [0.00, 0.832, 0.855, 0.00], [0.14, 0.828, 0.862, -0.01], [0.40, 0.815, 0.86, -0.03], [0.84, 0.745, 0.79, -0.02],
        [1.00, 0.77, 0.80, 0.00]] },
    },
  };
  // Cloth bunches on the flexor side (front of elbow, back of knee).
  // The opposing lobes of each fold ride on separate bones, closing as
  // they bend. Keep the pivot itself smooth. Use the existing loft rings
  // and surface derivatives so lighting and crowd instances follow suit.
  function clothRelief(kind, shorts, t, a) {
    const front = Math.cos(a), side = 1 - front * front;
    if (kind === "armUp") {
      return (1 + front) * (0.030 * gss(t - 0.77 + 0.08 * side, 0.070)
                          - 0.017 * gss(t - 0.85 + 0.07 * side, 0.046));
    }
    if (kind === "armLo") {
      return 0.024 * (1 + front) * gss(t - 0.21 - 0.07 * side, 0.085)
           + 0.065 * (0.65 + 0.35 * side) * gss(t - 0.76 + 0.05 * front, 0.082);
    }
    if (kind === "legUp") {
      if (shorts) return 0.030 * gss(t - 0.86 + 0.035 * front, 0.043);
      return 0.028 * (1 - front) * gss(t - 0.60 + 0.09 * side, 0.13);
    }
    return 0.026 * (1 - front) * gss(t - 0.13 - 0.06 * side, 0.079)
         + 0.075 * (0.6 + 0.4 * front) * gss(t - 0.84 + 0.05 * side, 0.085);
  }
  /* GROWN LIMBS, in centimetres of the drawn body (a man of 1.79 m, a woman of
     1.69 m): [t, half width, front, back, squareness], front and back measured
     from the line between the joints. A leg is an S from the side: the thigh
     full in front, the calf well behind the shin. The hem of a sleeve or a pair
     of shorts, and of a trouser leg, is an open edge (open). Every table of a
     sex has the same first rows (the hips are cut to them, hipNet) and hands
     over to the next segment at the same section. */
  const loft = (T, R, o) => Object.assign({ top: 1, bot: 1, grown: true, rows: R.map((r) => [r[0], r[1] / T, (r[2] + r[3]) / 2 / T, (r[2] - r[3]) / 2 / T, r[4] || 2]) }, o);
  // muscles of a grown limb: the 8th number says which side: 1 the outer, -1 the inner, unsaid both
  const M_ARM_UP = [
    [0.14, 0.14, 0.19, 90, 0.66, 0.015, 0.075, 1], [0.15, 0.13, 0.20, 34, 0.42, 0.010, 0.060], [0.14, 0.13, 0.20, 146, 0.44, 0.010, 0.060],
    [0.47, 0.10, 0.11, 88, 0.42, -0.010, -0.050, 1], [0.38, 0.13, 0.12, 58, 0.26, -0.004, -0.024, 1],
    [0.64, 0.18, 0.15, 8, 0.56, 0.030, 0.120, -1], [0.76, 0.13, 0.12, 64, 0.30, 0.008, 0.045, 1], [0.64, 0.17, 0.16, 82, 0.20, -0.008, -0.048],
    [0.42, 0.16, 0.17, 138, 0.42, 0.024, 0.105, 1], [0.48, 0.20, 0.18, 150, 0.44, 0.024, 0.090, -1], [0.44, 0.18, 0.14, 180, 0.16, -0.004, -0.030],
    [0.78, 0.13, 0.09, 180, 0.40, -0.004, -0.050],
    [0.985, 0.045, 0.06, 180, 0.34, 0.075, 0.010], [0.955, 0.04, 0.05, 97, 0.30, 0.060, 0, -1], [0.965, 0.04, 0.05, 80, 0.30, 0.030, 0, 1], [0.95, 0.05, 0.05, 142, 0.22, -0.030, -0.020]];
  const M_ARM_LO = [
    [0.00, 0.06, 0.055, 180, 0.34, 0.080, 0.010], [0.14, 0.11, 0.22, 34, 0.44, 0.022, 0.080, 1], [0.22, 0.12, 0.22, 96, 0.46, 0.012, 0.060, 1],
    [0.21, 0.13, 0.24, 118, 0.60, 0.028, 0.060, -1], [0.05, 0.035, 0.06, 0, 0.46, -0.020, -0.020], [0.42, 0.24, 0.30, 158, 0.18, -0.006, -0.030, 1],
    [0.46, 0.16, 0.24, 66, 0.22, -0.004, -0.030, 1], [0.80, 0.16, 0.12, 70, 0.20, 0.008, 0.020, -1],
    [0.925, 0.035, 0.035, 148, 0.30, 0.075, 0, 1], [0.955, 0.04, 0.04, 14, 0.34, 0.020, 0]];
  const M_LEG_UP = [
    [0.44, 0.22, 0.26, 68, 0.48, 0.010, 0.055, 1], [0.40, 0.20, 0.26, 4, 0.36, 0.006, 0.042, 1], [0.44, 0.20, 0.24, 36, 0.13, -0.002, -0.022],
    [0.835, 0.085, 0.060, 40, 0.38, 0.030, 0.070, -1], [0.765, 0.10, 0.075, 44, 0.34, 0.014, 0.050, 1],
    [0.885, 0.05, 0.045, 0, 0.26, -0.014, -0.030], [0.955, 0.036, 0.045, 0, 0.30, 0.046, 0.004], [0.955, 0.05, 0.05, 52, 0.20, -0.022, -0.022],
    [0.56, 0.24, 0.22, 150, 0.42, 0.014, 0.060], [0.66, 0.18, 0.18, 180, 0.15, -0.006, -0.028], [0.56, 0.24, 0.24, 104, 0.20, -0.006, -0.042, 1],
    [0.52, 0.24, 0.24, 70, 0.22, -0.004, -0.026, -1], [0.94, 0.10, 0.08, 146, 0.18, 0.018, 0.024], [0.97, 0.07, 0.08, 180, 0.36, -0.040, -0.020]];
  const M_LEG_LO = [
    [0.00, 0.05, 0.030, 0, 0.30, 0.040, 0.006], [0.095, 0.030, 0.035, 0, 0.26, 0.020, 0.006], [0.050, 0.03, 0.03, 40, 0.24, -0.018, -0.012],
    [0.275, 0.115, 0.115, 148, 0.42, 0.030, 0.095, -1], [0.225, 0.105, 0.105, 146, 0.40, 0.024, 0.080, 1], [0.25, 0.12, 0.13, 180, 0.13, -0.008, -0.034],
    [0.475, 0.055, 0.080, 180, 0.60, -0.010, -0.034], [0.50, 0.15, 0.17, 104, 0.30, 0.006, 0.020],
    [0.30, 0.16, 0.24, 30, 0.30, 0.008, 0.036, 1], [0.34, 0.20, 0.26, 0, 0.10, 0.008, 0.024], [0.36, 0.20, 0.26, 40, 0.26, -0.008, -0.018, -1],
    [0.88, 0.16, 0.08, 180, 0.20, 0.018, 0.012], [0.90, 0.10, 0.07, 140, 0.22, -0.026, -0.016],
    [0.955, 0.030, 0.034, 82, 0.34, 0.075, 0, -1], [0.975, 0.030, 0.034, 98, 0.32, 0.068, 0, 1]];
  const M_CREASE = [[0.5, 1, 1, 0, 0.19, 0.036, 0], [0.5, 1, 1, 180, 0.19, 0.036, 0]];      // pressed trousers: an edge down the front and the back
  const HEAD_M = [[0, 6.36, 6.81, 6.81]], HEAD_F = [[0, 4.46, 4.755, 4.755]];      // (the shoulder is widest a hand under its point)
  const SEAT_M = [[0, 8.90, 8.95, 8.95, 2.1], [0.12, 9.03, 9.32, 9.40, 2.15], [0.23, 8.95, 9.60, 8.95, 2.15]], SEAT_F = [[0, 9.20, 8.55, 10.20, 2.1], [0.07, 9.38, 8.55, 10.60, 2.12], [0.17, 9.34, 8.70, 10.32, 2.12]];
  const GROWN = {
    armUp: {
      bareM: loft(7.175, HEAD_M.concat([[0.08, 6.74, 6.80, 6.84], [0.17, 6.38, 6.50, 6.74], [0.28, 5.78, 5.98, 6.42], [0.40, 5.14, 5.50, 6.10], [0.52, 4.70, 5.24, 5.74], [0.64, 4.48, 5.24, 5.24], [0.75, 4.36, 5.10, 4.78], [0.86, 4.26, 4.62, 4.34], [0.94, 4.20, 4.30, 4.22], [1, 4.20, 4.20, 4.20]]), { mus: M_ARM_UP }),
      bareF: loft(5.005, HEAD_F.concat([[0.10, 4.66, 4.76, 4.86], [0.22, 4.36, 4.58, 4.84], [0.36, 3.98, 4.28, 4.64], [0.50, 3.72, 4.06, 4.42], [0.64, 3.55, 3.98, 4.20], [0.78, 3.43, 3.82, 3.92], [0.90, 3.38, 3.54, 3.60], [1, 3.40, 3.40, 3.40]]), { mus: M_ARM_UP, musK: 0.72 }),
      clothM: loft(7.175, HEAD_M.concat([[0.10, 6.72, 6.84, 6.90], [0.25, 6.32, 6.58, 6.82], [0.45, 5.76, 6.12, 6.40], [0.65, 5.32, 5.86, 5.80], [0.82, 5.04, 5.36, 5.20], [1, 4.92, 4.98, 5.00]]), { mus: M_ARM_UP, musK: 0.30 }),
      clothF: loft(5.005, HEAD_F.concat([[0.10, 4.70, 4.84, 4.94], [0.25, 4.50, 4.74, 4.98], [0.45, 4.24, 4.58, 4.84], [0.65, 4.04, 4.48, 4.58], [0.82, 3.92, 4.24, 4.20], [1, 3.92, 3.96, 3.96]]), { mus: M_ARM_UP, musK: 0.22 }),
      teeM: loft(7.175, HEAD_M.concat([[0.10, 6.84, 6.94, 6.98], [0.22, 6.66, 6.90, 7.10], [0.36, 6.44, 6.80, 7.10], [0.50, 6.30, 6.72, 7.02], [1, 6.30, 6.72, 7.02]]), { mus: M_ARM_UP, musK: 0.30, open: true }),
      teeF: loft(5.005, HEAD_F.concat([[0.10, 4.80, 4.92, 5.02], [0.22, 4.74, 4.90, 5.14], [0.36, 4.66, 4.84, 5.14], [0.50, 4.62, 4.80, 5.08], [1, 4.62, 4.80, 5.08]]), { mus: M_ARM_UP, musK: 0.22, open: true }),
    },
    armLo: {
      bareM: loft(6.4575, [[0, 4.20, 4.20, 4.20], [0.07, 4.34, 4.34, 4.12], [0.16, 4.56, 4.50, 4.16], [0.26, 4.46, 4.36, 4.16], [0.38, 4.06, 4.06, 4.00], [0.50, 3.60, 3.76, 3.74], [0.62, 3.10, 3.52, 3.48], [0.74, 2.66, 3.36, 3.30], [0.85, 2.36, 3.30, 3.24], [0.94, 2.28, 3.32, 3.28], [1, 2.247, 3.28, 3.28]], { bot: 0.20, mus: M_ARM_LO }),
      bareF: loft(5.4825, [[0, 3.40, 3.40, 3.40], [0.08, 3.50, 3.50, 3.36], [0.18, 3.64, 3.60, 3.42], [0.30, 3.50, 3.42, 3.36], [0.44, 3.16, 3.12, 3.12], [0.58, 2.76, 2.88, 2.86], [0.72, 2.32, 2.72, 2.70], [0.85, 2.02, 2.70, 2.68], [0.94, 1.94, 2.76, 2.72], [1, 1.908, 2.785, 2.785]], { bot: 0.20, mus: M_ARM_LO, musK: 0.70 }),
      clothM: loft(6.4575, [[0, 4.92, 4.98, 5.00], [0.12, 5.02, 5.12, 5.00], [0.25, 5.00, 5.02, 4.96], [0.45, 4.62, 4.72, 4.74], [0.65, 4.06, 4.34, 4.38], [0.80, 3.60, 4.12, 4.16], [0.90, 3.30, 4.10, 4.10], [0.955, 3.16, 4.06, 4.06], [1, 3.12, 4.02, 4.02]], { open: true }),
      clothF: loft(5.4825, [[0, 3.92, 3.96, 3.96], [0.12, 4.02, 4.06, 3.92], [0.25, 4.00, 3.96, 3.90], [0.45, 3.70, 3.72, 3.72], [0.65, 3.26, 3.50, 3.52], [0.80, 2.92, 3.42, 3.42], [0.90, 2.72, 3.42, 3.42], [0.955, 2.64, 3.40, 3.40], [1, 2.60, 3.36, 3.36]], { open: true }),
    },
    legUp: {
      bareM: loft(9.03, SEAT_M.concat([[0.34, 8.68, 9.56, 8.24, 2.1], [0.45, 8.28, 9.16, 7.78, 2.1], [0.56, 7.60, 8.44, 7.34, 2.05], [0.675, 6.80, 7.54, 6.74], [0.79, 6.26, 6.84, 6.30], [0.89, 5.90, 6.28, 6.10], [1, 5.62, 5.86, 6.00]]), { top: 0.92, mus: M_LEG_UP }),
      bareF: loft(9.38, SEAT_F.concat([[0.27, 9.10, 8.96, 9.30, 2.1], [0.375, 8.74, 9.10, 8.22, 2.1], [0.475, 8.14, 9.06, 7.44, 2.05], [0.576, 7.36, 8.62, 7.00], [0.68, 6.70, 7.92, 6.58], [0.78, 6.16, 7.16, 6.12], [0.88, 5.80, 6.46, 5.76], [1, 5.62, 5.82, 5.64]]), { top: 0.92, mus: M_LEG_UP, musK: 0.62 }),
      clothM: loft(9.03, SEAT_M.concat([[0.34, 8.80, 9.72, 8.74, 2.1], [0.45, 8.50, 9.46, 8.50, 2.1], [0.56, 8.02, 8.96, 8.28, 2.05], [0.675, 7.44, 8.34, 8.10], [0.79, 6.92, 7.76, 7.98], [0.89, 6.60, 7.30, 7.92], [1, 6.40, 6.94, 7.92]]), { top: 0.92 }),
      clothF: loft(9.38, SEAT_F.concat([[0.27, 9.16, 9.06, 9.62, 2.1], [0.375, 8.86, 9.32, 9.04, 2.1], [0.475, 8.32, 9.34, 8.56, 2.05], [0.576, 7.66, 8.98, 8.20], [0.68, 7.02, 8.36, 7.92], [0.78, 6.50, 7.70, 7.70], [0.88, 6.16, 7.12, 7.54], [1, 5.98, 6.66, 7.46]]), { top: 0.92 }),
      suitM: loft(9.03, SEAT_M.concat([[0.34, 8.88, 9.78, 8.96, 2.1], [0.45, 8.68, 9.62, 8.96, 2.1], [0.56, 8.34, 9.28, 8.94, 2.05], [0.675, 7.92, 8.84, 8.90], [0.79, 7.48, 8.36, 8.84], [0.89, 7.16, 7.94, 8.78], [1, 6.94, 7.52, 8.74]]), { top: 0.92, mus: M_CREASE }),
      suitF: loft(9.38, SEAT_F.concat([[0.27, 9.22, 9.10, 9.90, 2.1], [0.375, 9.02, 9.42, 9.62, 2.1], [0.475, 8.62, 9.52, 9.40, 2.05], [0.576, 8.10, 9.26, 9.18], [0.68, 7.56, 8.78, 8.96], [0.78, 7.12, 8.24, 8.76], [0.88, 6.80, 7.70, 8.60], [1, 6.58, 7.18, 8.48]]), { top: 0.92, mus: M_CREASE }),
      closeM: loft(9.03, SEAT_M.concat([[0.34, 8.84, 9.74, 8.62, 2.1], [0.45, 8.58, 9.46, 8.28, 2.1], [0.56, 8.08, 8.92, 7.94, 2.05], [0.675, 7.46, 8.20, 7.50], [0.79, 6.96, 7.58, 7.10], [0.89, 6.66, 7.14, 6.90], [1, 6.50, 6.80, 6.85]]), { top: 0.92 }),
      closeF: loft(9.38, SEAT_F.concat([[0.27, 9.18, 9.06, 9.48, 2.1], [0.375, 8.94, 9.32, 8.58, 2.1], [0.475, 8.44, 9.36, 7.90, 2.05], [0.576, 7.80, 9.00, 7.48], [0.68, 7.16, 8.40, 7.08], [0.78, 6.62, 7.74, 6.62], [0.88, 6.30, 7.10, 6.28], [1, 6.15, 6.50, 6.25]]), { top: 0.92 }),
      shortsM: loft(9.03, SEAT_M.concat([[0.34, 8.95, 9.80, 8.80, 2.1], [0.50, 8.84, 9.70, 8.76, 2.05], [0.66, 8.72, 9.46, 8.76], [0.82, 8.70, 9.36, 8.80], [1, 8.70, 9.36, 8.80]]), { top: 0.92, open: true }),
      shortsF: loft(9.38, SEAT_F.concat([[0.27, 9.24, 9.12, 9.66, 2.1], [0.40, 9.10, 9.42, 8.90, 2.1], [0.55, 8.76, 9.40, 8.40], [0.70, 8.52, 9.14, 8.22], [1, 8.52, 9.14, 8.22]]), { top: 0.92, open: true }),
    },
    legLo: {
      bareM: loft(8.127, [[0, 5.62, 5.86, 6.00], [0.05, 5.52, 5.84, 6.42], [0.10, 5.56, 5.08, 7.22], [0.18, 5.84, 4.26, 8.44], [0.27, 6.02, 3.78, 8.98], [0.36, 5.96, 3.52, 8.62], [0.45, 5.58, 3.36, 7.82], [0.54, 4.94, 3.22, 6.96], [0.635, 4.26, 3.08, 6.16], [0.725, 3.66, 3.04, 5.52], [0.81, 3.22, 3.16, 4.98], [0.89, 3.10, 3.42, 4.62], [0.96, 3.28, 3.80, 4.46], [1, 3.36, 3.90, 4.30]], { bot: 0.22, mus: M_LEG_LO }),
      bareF: loft(7.504, [[0, 5.62, 5.82, 5.64], [0.05, 5.42, 5.72, 5.90], [0.10, 5.36, 4.94, 6.44], [0.18, 5.52, 4.12, 7.56], [0.28, 5.62, 3.74, 8.14], [0.38, 5.50, 3.50, 8.02], [0.477, 5.06, 3.28, 7.36], [0.576, 4.38, 3.08, 6.48], [0.675, 3.66, 2.94, 5.54], [0.772, 3.08, 2.90, 4.74], [0.863, 2.82, 3.08, 4.26], [0.96, 3.00, 3.45, 4.02], [1, 3.06, 3.50, 3.95]], { bot: 0.22, mus: M_LEG_LO, musK: 0.62 }),
      clothM: loft(8.127, [[0, 6.40, 6.94, 7.92], [0.045, 6.36, 6.94, 7.98], [0.10, 6.34, 6.72, 8.18], [0.20, 6.34, 6.40, 8.80], [0.30, 6.34, 6.16, 9.26], [0.38, 6.30, 6.04, 9.30], [0.50, 6.16, 5.92, 9.00], [0.62, 5.96, 5.88, 8.46], [0.74, 5.78, 5.96, 7.94], [0.89, 5.66, 6.24, 7.46], [1, 5.72, 6.56, 7.30]], { open: true }),
      clothF: loft(7.504, [[0, 5.98, 6.66, 7.46], [0.045, 5.92, 6.64, 7.50], [0.10, 5.88, 6.32, 7.62], [0.20, 5.86, 5.84, 8.12], [0.30, 5.84, 5.50, 8.48], [0.38, 5.76, 5.32, 8.46], [0.50, 5.52, 5.16, 8.04], [0.62, 5.24, 5.10, 7.48], [0.74, 5.02, 5.16, 6.98], [0.89, 4.90, 5.42, 6.58], [1, 4.98, 5.80, 6.44]], { open: true }),
      suitM: loft(8.127, [[0, 6.94, 7.52, 8.74], [0.10, 6.86, 7.34, 8.88], [0.20, 6.80, 7.10, 9.14], [0.30, 6.76, 6.92, 9.38], [0.40, 6.68, 6.80, 9.38], [0.52, 6.56, 6.72, 9.16], [0.65, 6.42, 6.70, 8.86], [0.78, 6.32, 6.78, 8.58], [0.90, 6.26, 7.00, 8.36], [1, 6.28, 7.20, 8.24]], { mus: M_CREASE, open: true }),
      suitF: loft(7.504, [[0, 6.58, 7.18, 8.48], [0.10, 6.50, 6.98, 8.54], [0.20, 6.44, 6.70, 8.72], [0.30, 6.40, 6.48, 8.84], [0.40, 6.34, 6.34, 8.78], [0.52, 6.22, 6.24, 8.54], [0.65, 6.08, 6.22, 8.22], [0.78, 5.98, 6.30, 7.92], [0.90, 5.92, 6.50, 7.70], [1, 5.94, 6.72, 7.58]], { mus: M_CREASE, open: true }),
      closeM: loft(8.127, [[0, 6.50, 6.80, 6.85], [0.045, 6.44, 6.80, 7.10], [0.092, 6.40, 6.40, 7.46], [0.197, 6.40, 6.02, 8.52], [0.308, 6.44, 5.78, 9.36], [0.432, 6.38, 5.64, 9.16], [0.58, 6.14, 5.56, 8.36], [0.737, 5.94, 5.66, 7.46], [0.895, 5.88, 5.94, 6.86], [1, 6.02, 6.40, 6.62]], { open: true }),
      closeF: loft(7.504, [[0, 6.15, 6.50, 6.25], [0.045, 6.06, 6.46, 6.50], [0.095, 6.00, 6.02, 6.86], [0.203, 5.98, 5.40, 7.98], [0.311, 5.98, 5.04, 8.56], [0.422, 5.88, 4.84, 8.42], [0.557, 5.54, 4.74, 7.66], [0.72, 5.16, 4.76, 6.62], [0.892, 5.02, 5.02, 6.00], [1, 5.16, 5.50, 5.84]], { open: true }),
    },
  };
  // the end of a trouser leg that is tucked into a boot
  const BOOT = { M: [5.80 / 8.127, 6.30 / 8.127, -0.20 / 8.127], F: [5.00 / 7.504, 5.53 / 7.504, -0.23 / 7.504] };
  // (the round end of the upper segment fills a bent joint; the lower one's stays inside it)
  for (const k of ["armLo", "legLo"]) for (const n in GROWN[k]) GROWN[k][n].top = 0.45;
  for (const n in GROWN.armUp) if (!GROWN.armUp[n].open) GROWN.armUp[n].bot = 1.09;
  /* THE KNEE OF A TROUSER LEG IS THE SHIN'S. The thigh ended in a whole ball and the shin came out from
     under it: bent, everybody wore a hood over the kneecap, dark below, its edge a row of teeth. The shin's
     round top is as high as the thigh is deep and runs into it flat; the thigh's own end stays inside. */
  for (const n in GROWN.legLo) if (!/^bare/.test(n)) { GROWN.legLo[n].top = 0.97; GROWN.legLo[n].knee = 1; }
  for (const n in GROWN.legUp) if (!/^bare/.test(n) && !GROWN.legUp[n].open && !/horts/.test(n)) { GROWN.legUp[n].bot = 0.80; GROWN.legUp[n].knee = 1; }
  for (const k in GROWN) Object.assign(LIMB_SHAPES[k], GROWN[k]);
  // where a grown limb's rings lie: close together where it bends, folds or has bones
  const GROWN_TS = {
    armUp: [0, 0.07, 0.14, 0.21, 0.29, 0.37, 0.45, 0.53, 0.61, 0.69, 0.77, 0.84, 0.90, 0.95, 1], armLo: [0, 0.05, 0.11, 0.18, 0.26, 0.35, 0.45, 0.56, 0.67, 0.77, 0.85, 0.90, 0.945, 1],
    legUp: [0, 0.07, 0.15, 0.24, 0.33, 0.42, 0.51, 0.60, 0.68, 0.75, 0.81, 0.86, 0.905, 0.95, 1], legLo: [0, 0.045, 0.09, 0.145, 0.21, 0.28, 0.35, 0.43, 0.51, 0.60, 0.69, 0.78, 0.86, 0.915, 0.96, 1],
    legUpCloth: [0, 0.07, 0.15, 0.24, 0.33, 0.42, 0.52, 0.62, 0.70, 0.755, 0.80, 0.84, 0.88, 0.92, 0.96, 1], legLoCloth: [0, 0.035, 0.07, 0.105, 0.145, 0.20, 0.29, 0.40, 0.52, 0.62, 0.70, 0.755, 0.80, 0.84, 0.88, 0.92, 0.96, 1],
    armUpCloth: [0, 0.08, 0.16, 0.25, 0.35, 0.45, 0.55, 0.65, 0.73, 0.79, 0.84, 0.89, 0.94, 1], armLoCloth: [0, 0.05, 0.10, 0.16, 0.24, 0.35, 0.48, 0.60, 0.70, 0.77, 0.82, 0.87, 0.915, 0.955, 1],
  };
  /* CLOTH ON A GROWN LIMB gathers where the limb bends and where it lands: behind
     the knee, in the crook of the elbow, over the wrist and on the shoe; it is drawn
     smooth over the front of the thigh and the kneecap. A fold runs round the limb
     at a slant, and no two are alike (nothing here is mirrored: the same cloth hangs
     differently on either leg). a: the angle round it, 0 the front. */
  // a row of folds: broad round backs, narrow furrows between them (x: 1 a fold)
  const folds = (x) => { const c = Math.cos(2 * Math.PI * x); return c + 0.22 - 0.44 * c * c; };
  const whiskers = (t, s2) => 0.030 * sm01((t + 0.02) / 0.10) * sm01((0.36 - t) / 0.16) * folds(t / 0.13 + 0.62 * s2);      // (over the groin: the hips wear them too, hipNet)
  function drape(kind, shorts, tee, cut, t, a) {
    const f = Math.cos(a), s = Math.sin(a), back = 0.5 - 0.5 * f, front = 0.5 + 0.5 * f, W = 2 * Math.PI;
    if (kind === "armUp") {
      if (tee) return 0.016 * Math.cos(3 * a + 1.1 + 5 * t) * sm01((t - 0.14) / 0.30) + 0.012 * Math.cos(5 * a - 0.6 - 4 * t) * sm01((t - 0.2) / 0.3);
      return sm01((t - 0.70) / 0.16) * sm01((1 - t) / 0.05) * (0.35 + 0.65 * front) * 0.032 * Math.cos(W * (t / 0.115 + 0.18 * s + 0.10 * Math.sin(2 * a))) + 0.012 * Math.cos(2 * a + 7 * t) * sm01((t - 0.1) / 0.2) * sm01((0.8 - t) / 0.2);
    }
    if (kind === "armLo") {
      return sm01((0.20 - t) / 0.14) * (0.35 + 0.65 * front) * 0.030 * Math.cos(W * (t / 0.115 - 0.16 * s)) * sm01(t / 0.03)
        + 0.042 * sm01((t - 0.66) / 0.12) * sm01((0.945 - t) / 0.04) * Math.cos(W * (t / 0.095 + 0.22 * s + 0.12 * Math.cos(2 * a + 0.7)));
    }
    if (kind === "legUp") {
      const crotch = whiskers(t, s * s) * front;
      if (shorts) return crotch + 0.014 * Math.cos(3 * a + 0.8 + 4 * t) * sm01((t - 0.20) / 0.30) + 0.012 * Math.cos(5 * a + 2.1 - 3 * t) * sm01((t - 0.3) / 0.3);
      if (cut === "close") return crotch + 0.018 * back * Math.cos(W * (t / 0.16 + 0.20 * s)) * sm01((t - 0.16) / 0.08) * sm01((0.46 - t) / 0.16)
        + 0.022 * sm01((t - 0.72) / 0.12) * sm01((1 - t) / 0.05) * (0.12 + 0.88 * back) * Math.cos(W * (t / 0.115 + 0.14 * s + 0.07 * Math.sin(2 * a)));
      // (it hangs from the seat: slack behind the thigh, two folds that run down and round it)
      const k = cut === "suit" ? 0.55 : 1;
      // (and gathers in the hollow of the knee)
      return crotch + k * (0.030 * back * folds(t / 0.21 + 0.30 * s) * sm01((t - 0.16) / 0.12) * sm01((0.70 - t) / 0.30) + 0.046 * (0.16 + 0.84 * back) * folds(t / 0.128 - 0.26 * s + 0.08 * Math.sin(2 * a)) * sm01((t - 0.70) / 0.14) * sm01((1 - t) / 0.05));
    }
    // over the shoe: a pressed leg breaks once in front, a pair of jeans twice and all round
    if (cut === "suit") { const y = t + 0.020 * s; return 0.008 * Math.cos(2 * a + 1.9 + 5 * t) * sm01((t - 0.2) / 0.2) * sm01((0.8 - t) / 0.2) + (0.15 + 0.85 * front * front) * (0.040 * gss(y - 0.800, 0.052) - 0.074 * gss(y - 0.875, 0.030) + 0.036 * gss(y - 0.935, 0.030)) + 0.020 * back * folds(t / 0.13 - 0.16 * s) * sm01((0.22 - t) / 0.12) * sm01(t / 0.03); }
    const close = cut === "close", brk = sm01((t - 0.64) / 0.16);
    return (close ? 0.026 : 0.044) * sm01((0.24 - t) / 0.13) * (0.12 + 0.88 * back) * folds(t / (close ? 0.105 : 0.118) - 0.16 * s) * sm01(t / 0.03)
      + (close ? 0.010 : 0.018) * Math.cos(2 * a + 1.9 + 6 * t) * sm01((t - 0.2) / 0.2) * (1 - brk)
      + brk * sm01((1.01 - t) / 0.06) * 0.064 * (close ? 0.35 : 0.50 + 0.50 * front) * folds(t / 0.145 + 0.20 * s + 0.12 * Math.cos(2 * a + 0.5));
  }
  /* WHERE CLOTH ENDS. Every sleeve was one tube cut off at the wrist, with a loose ring hung on it, and every trouser leg
     one cut off at the shoe. Each end is made the way it is sewn now, in the limb's own shape (no mesh of its own):
       hem   turned up and stitched: a jersey, plain trousers       jean  the same, in thick cloth and a thread of its own colour
       rib   knitted: the sleeve hangs over it, it grips the wrist  elas  gathered on a band: a wind jacket, a puffer
       cuff  a shirt's: the sleeve is taken in to a stiff band, open at the back, with a button; jcuff a denim jacket's
       coat  a tailored sleeve: wide, short of the wrist (band, the shirt's own cuff, looks out of it), four buttons
       hide  a leather jacket's: straight, two seams                press a pressed leg: nothing sewn that one sees
     z: where the band begins, k: [t, across, front to back] of what the table says, over it (up) and in it; ts: rings from the
     last one that is anybody's; fold: how much of the folds is left there; end: a shorter sleeve; id: what world/materials.js
     draws on it (cbzHem), by the pixel. */
  const ENDS = {
    armLo: { L: 0.26, ts0: 0.62,
      hem: { id: 1, z: 0.915, ts: [0.70, 0.77, 0.82, 0.865], up: [[0.80, 1, 1], [0.915, 1.01, 1.005]], k: [[0.915, 1.035, 1.02], [1, 1.05, 1.03]] },
      rib: { id: 3, z: 0.80, ts: [0.67, 0.72, 0.76, 0.785], up: [[0.58, 1, 1], [0.685, 1.06, 1.03], [0.75, 1.10, 1.06], [0.785, 1.03, 1.00], [0.80, 0.91, 0.92]], k: [[0.80, 0.85, 0.88], [0.90, 0.875, 0.875], [1, 0.90, 0.89]], fold: 1.3 },
      elas: { id: 7, z: 0.845, ts: [0.68, 0.735, 0.785, 0.825], up: [[0.58, 1, 1], [0.72, 1.08, 1.04], [0.81, 1.13, 1.05], [0.845, 0.97, 0.95]], k: [[0.845, 0.94, 0.93], [1, 0.99, 0.955]], fold: 1.2 },
      cuff: { id: 4, z: 0.80, ts: [0.67, 0.715, 0.755, 0.785], up: [[0.58, 1, 1], [0.69, 1.05, 1.03], [0.75, 1.06, 1.04], [0.80, 0.915, 0.955]], k: [[0.80, 0.955, 0.985], [0.90, 1.00, 0.995], [1, 1.03, 1.01]], fold: 1.15 },
      jcuff: { id: 5, z: 0.80, ts: [0.67, 0.715, 0.755, 0.785], up: [[0.58, 1, 1], [0.69, 1.04, 1.02], [0.75, 1.05, 1.03], [0.80, 0.96, 0.985]], k: [[0.80, 1.01, 1.02], [0.90, 1.05, 1.03], [1, 1.09, 1.045]], fold: 1, th: 0.10 },
      coat: { id: 6, z: 0.66, ts: [0.72, 0.79, 0.86, 0.915], up: [[0.30, 1, 1], [0.66, 1.03, 1.02]], k: [[0.66, 1.03, 1.02], [0.80, 1.09, 1.055], [0.945, 1.20, 1.12]], fold: 0.35, end: 0.945, th: 0.10 },
      hide: { id: 8, z: 0.80, ts: [0.68, 0.73, 0.77, 0.90], up: [[0.60, 1, 1], [0.80, 1.05, 1.03]], k: [[0.80, 1.05, 1.03], [1, 1.12, 1.06]], fold: 0.9, th: 0.10 },
      band: { id: 4, z: 0.80, ts: [0.93], up: [[0, 0.95, 0.975]], k: [[0.80, 0.945, 0.975], [0.93, 0.965, 0.975], [1, 0.975, 0.975]], fold: 0 } },
    armUp: { L: 0.29, ts0: 0.37,
      hem: { id: 1, z: 0.425, ts: [], up: [[0.30, 1, 1], [0.425, 1.005, 1.005]], k: [[0.425, 1.018, 1.018], [0.50, 1.03, 1.03]] } },
    legUp: { L: 0.43, ts0: 0.72,
      hem: { id: 1, z: 0.785, ts: [], up: [[0.60, 1, 1], [0.785, 1.005, 1.005]], k: [[0.785, 1.014, 1.014], [0.84, 1.022, 1.022]] },
      jean: { id: 2, z: 0.785, ts: [], up: [[0.60, 1, 1], [0.785, 1.005, 1.005]], k: [[0.785, 1.018, 1.018], [0.84, 1.03, 1.03]] } },
    legLo: { L: 0.43, ts0: 0.71,
      hem: { id: 1, z: 0.955, ts: [0.755, 0.80, 0.84, 0.88, 0.92], up: [[0, 1, 1]], k: [[0.955, 1.016, 1.016], [1, 1.03, 1.03]] },
      jean: { id: 2, z: 0.963, ts: [0.755, 0.80, 0.84, 0.88, 0.92], up: [[0, 1, 1]], k: [[0.963, 1.022, 1.022], [1, 1.036, 1.036]], th: 0.085 },
      press: { ts: [0.755, 0.80, 0.84, 0.88, 0.92, 0.96], th: 0.055 },
      rib: { id: 3, z: 0.875, ts: [0.755, 0.80, 0.835, 0.862], up: [[0.60, 1, 1], [0.76, 1.00, 1.00], [0.83, 0.98, 0.98], [0.86, 0.90, 0.88], [0.875, 0.80, 0.77]], k: [[0.875, 0.765, 0.735], [0.94, 0.76, 0.72], [1, 0.78, 0.73]], fold: 1.2 },
      elas: { id: 7, z: 0.925, ts: [0.755, 0.80, 0.84, 0.88, 0.905], up: [[0.60, 1, 1], [0.86, 1.02, 1.02], [0.925, 0.84, 0.82]], k: [[0.925, 0.81, 0.79], [1, 0.83, 0.80]], fold: 1.1 } },
  };
  // (the shape record of a limb's end, built with it: at(t, how, under) says how far the table is stretched, how much folds)
  function endOf(kind, id) {
    const T = ENDS[kind], E = T && T[id]; if (!E) return null; const run = (r) => { const t = r.map((x) => x[0]), a = r.map((x) => x[1]), b = r.map((x) => x[2]); return r.length < 2 ? [() => a[0], () => b[0]] : [pchip(t, a), pchip(t, b)]; };
    const up = E.up ? run(E.up) : null, k = E.k ? run(E.k) : null, z = E.z != null ? E.z : 9, t0 = E.up ? E.up[0][0] : 0;
    // (byte: the kind of end, and on a leg 16 more; row(t): how far it is to the edge, world/materials.js cbzHem)
    return { z, flat: E.z != null && id !== "coat", end: E.end, th: E.th, ts: E.ts, ts0: T.ts0, L: T.L, code: E.id ? (E.id + (/^leg/.test(kind) ? 16 : 0)) * 8 + 4 : 0, fold: E.fold == null ? 1 : E.fold,
      wide: (t, i) => t >= z ? k[i](t) : up && t > t0 ? up[i](t) : 1 };
  }
  const _limbSh = Object.create(null);
  // the shape record of (kind, name): name = a table above, "+n" = its
  // definition level (LIMB_DEF). at(t) -> [rx, rz, cz, squareness] smoothly
  // between the rows, mus(t, a) -> the relief at angle a, in half-widths.
  function limbShape(kind, name) {
    const id = kind + "|" + name;
    let S = _limbSh[id];
    if (S) return S;
    // ("@112": the top of the segment is that much % wider than its table and
    // eases back to it: a shin drawn narrower than its box (P.shinK) still
    // starts at the width the thigh ends at. "@84", a woman's forearm: it
    // starts at her slim elbow and is itself by the belly of the muscle)
    // ("#115": a trouser leg cut wider, or closer, below the knee: that much % at its hem. "#98,92": a forearm that ends in
    // the wrist of its hand, that much % of its table's thickness and width; one that must grow grows over its lower half.
    // "#100,100,54,3,2,1,0,0": a trouser leg that falls over a shoe, its front that far out over the instep, its hem that many
    // hundredths of the shin higher at 0, 30, 60, 90, 120 degrees round from the front, where the shoe holds it up. "~rib": how the cloth ends, ENDS)
    const whole = name.split("~"), end = whole[1] ? endOf(kind, whole[1]) : null, cutAt = whole[0].split("#"), hems = cutAt[1] ? cutAt[1].split(",") : null, hemK = hems ? hems[0] / 100 : 1, hemW = hems && hems[1] ? hems[1] / 100 : hemK, at = cutAt[0].split("@"), fit = at[1] ? at[1] / 100 : 1, q = at[0].replace("!", "").split("+"), boot = at[0].indexOf("!") > 0 ? BOOT[at[0].indexOf("F") > 0 ? "F" : "M"] : null, T = LIMB_SHAPES[kind][q[0]], lv = q[1] ? +q[1] : 0, r = T.rows;
    const cloth = !/^bare/.test(q[0]), shorts = /horts/.test(q[0]), tee = /^tee/.test(q[0]), legCut = (/^(suit|close)/.exec(q[0]) || [])[1];
    const ts = r.map((x) => x[0]), f = [1, 2, 3, 4].map((k) => pchip(ts, r.map((x) => (k === 4 ? x[4] || 2 : x[k]))));
    // (a sleeve is loose on a thin arm; a trained one fills it, and what is under it shows)
    const snug = kind === "armUp" && T.grown && cloth ? [0, 0, 0.15, 0.55, 0.85][lv] * (tee ? 1 : 0.6) : 0, under = snug ? limbShape(kind, "bare" + q[0].slice(-1) + "+" + lv) : null, musK = lerpN(T.musK || 1, 0.95, snug);
    const M = (T.mus || []).map((m) => [m[0], m[1], m[2], m[3] * Math.PI / 180, m[4], (m[5] + LIMB_DEF[lv] * m[6]) * musK, m[7] || 0]);
    const PI = Math.PI, lobe = (d, s) => { if (d > PI) d -= 2 * PI; else if (d < -PI) d += 2 * PI; d /= s; return d > 2.6 || d < -2.6 ? 0 : Math.exp(-d * d); };
    const lifts = kind === "legLo" && hems && hems.length > 3 && hems.slice(3).some((v) => +v) ? hems.slice(3).map((v) => v / 100) : null;
    S = _limbSh[id] = {
      top: T.top, bot: T.bot, over: kind === "legLo" && hems && hems[2] ? hems[2] / 100 : 0, end, lift: lifts && ((al) => { const x = Math.min(4, Math.abs(Math.atan2(Math.sin(al), Math.cos(al))) * 6 / PI), i = Math.min(3, x | 0); return lerpN(lifts[i] || 0, lifts[i + 1] || 0, sm01(x - i)); }), rows: r, smooth: !M.length, grown: !!T.grown, open: !!T.open, knee: !!T.knee, ts: T.grown ? GROWN_TS[kind + (cloth ? "Cloth" : "")] : null,
      at: function (t) { const w = (fit === 1 ? 1 : lerpN(fit, 1, sm01(t / (fit < 1 ? 0.32 : 0.45)))), grow = (k) => k === 1 ? 1 : lerpN(1, k, sm01(kind === "armLo" && k > 1 ? (t - 0.5) / 0.5 : t / 0.8)); const R = [f[0](t) * w * grow(hemK), f[1](t) * w * grow(hemW), f[2](t), f[3](t)]; if (boot && t > 0.66) { const b = sm01((t - 0.66) / 0.27), puff = 1 + 0.035 * gss(t - 0.80, 0.055); for (let k = 0; k < 3; k++) R[k] = lerpN(R[k] * (k < 2 ? puff : 1), boot[k], b); }
        if (under && t > 0.12) { const b = under.at(t), k = snug * sm01((t - 0.12) / 0.2); for (let i = 0; i < 3; i++) R[i] = lerpN(R[i], b[i] + (i < 2 ? 0.055 : 0), k); }
        if (end) { R[0] *= end.wide(t, 0); R[1] *= end.wide(t, 1); }
        return R; },
      // (side: which way the outer side of the limb lies, 1 or -1; unsaid, both halves are the mean of the two)
      mus: function (t, a, side) {
        let v = !cloth ? 0 : T.grown ? drape(kind, shorts, tee, legCut, t, a) * (boot ? 1 - sm01((t - 0.72) / 0.12) : 1) * (end && t > 0.5 ? end.fold * (end.flat ? sm01((end.z - t) / 0.05) : 1) : 1) : clothRelief(kind, shorts, t, a);
        for (const m of M) {
          const d = (t - m[0]) / (t < m[0] ? m[1] : m[2]);
          if (d > 2.6 || d < -2.6) continue;
          const mid = m[3] < 0.01 || m[3] > 3.14, k = m[5] * Math.exp(-d * d);
          if (m[6] && side) v += k * lobe(a - m[3] * m[6] * side, m[4]);
          else v += k * (m[6] ? 0.5 : 1) * (mid ? lobe(a - m[3], m[4]) : lobe(a - m[3], m[4]) + lobe(a + m[3], m[4]));
        }
        return v;
      },
    };
    return S;
  }
  // which definition a body's bare limbs wear (LIMB_DEF index)
  function limbDef(P) {
    const ph = P.physique || "average";
    if (P.child || ph === "heavy" || ph === "obese") return 0;
    const lifts = ph === "muscular" || ph === "big", fit = lifts || ph === "athletic";
    return (fit ? 2 : ph === "stocky" ? 0 : 1) + (P.fem ? 0 : 1) + (lifts ? 1 : 0);
  }
  const LIMB_FACE = ["front", "side", "back", "side"];     // quadrant -> clothes atlas column
  const LIMB_GEO = Object.create(null);
  // All cuts with the same number of rings and columns have one topology.
  // Faces and horizontal coordinates are also immutable, unlike heights.
  const LIMB_GRID = new Map();
  function limbGrid(n, rows) {
    const key = rows * 8 + n, old = LIMB_GRID.get(key);
    if (old) return old;
    const stride = (n + 1) * 4, nv = stride * rows, F = new Uint8Array(nv), Q = new Float32Array(nv);
    const Index = nv > 65535 ? Uint32Array : Uint16Array;
    const idx = new Index((rows - 2) * 4 * n * 6);
    let j = 0;
    for (let i = 0; i < rows; i++) for (let f = 0; f < 4; f++) for (let k = 0; k <= n; k++) {
      const c = i * stride + f * (n + 1) + k, b = c + stride;
      F[c] = f; Q[c] = k / n;
      if (i === rows - 1 || k === n) continue;
      // Skip the degenerate half of each quad at the two apexes.
      if (i < rows - 2) { idx[j++] = b; idx[j++] = b + 1; idx[j++] = c; }
      if (i > 0) { idx[j++] = b + 1; idx[j++] = c + 1; idx[j++] = c; }
    }
    const grid = { F, Q, index: new THREE.BufferAttribute(idx, 1) };
    LIMB_GRID.set(key, grid);
    return grid;
  }
  // section heights of a loft: far, the top, the fullest section and the bottom;
  // near, enough of them to carry the muscles
  function limbTs(sh, lod) {
    const r = sh.rows;
    if (lod >= 2) {
      let bi = 1, bw = -1;
      for (let i = 1; i < r.length - 1; i++) { const w = r[i][1] + r[i][2]; if (w > bw) { bw = w; bi = i; } }
      return [0, r[bi][0], r[r.length - 1][0]];
    }
    if (sh.ts) return sh.ts;
    if (sh.smooth) return r.map((x) => x[0]);
    const out = [];
    for (let i = 0; i <= 13; i++) out.push(i / 13);
    return out;
  }
  /* cut = null (the whole segment) or [t0, t1, scale]: only that stretch of
     the loft, its top dome only if t0 is 0 and its bottom dome only if t1 is
     1, open at a cut end (the SHORT SLEEVE and the bare arm below it).
     Normals are the loft SURFACE's own (central differences on the whole
     segment), so two pieces cut from one arm meet with one shading, and the
     muscles shade at more than the mesh's own resolution. */
  /* THE SHOULDER FALLS. An arm's round top stood as high outside its pivot as inside, and a broad
     man's shoulders were a shelf from the neck to the arm. Everything over the pivot is pulled down by
     this much of its height, more the further out: the trapezius slopes and the deltoid rounds off.
     xi: how far out from the pivot, in arm half-widths; a: the arm's half-width over its length. The
     arm, the trunk and a jacket's sleeve head all go through it, so what lay on what still does. */
  function shoulderFall(xi, a) {
    return 1 - 0.08 * sm01((xi + 1.2) / 0.7) - 0.46 * sm01((xi + 0.45) / 1.75) - Math.max(-0.06, Math.min(0.13, 1.75 * (a - 0.235))) * sm01((xi + 1.0) / 0.8);
  }
  const ARM_HANG = { M: 0.115, F: 0.155 };       // (the arm hangs that far out from upright: armOutZ)
  // skin: bare skin or cloth, for the light on it (world/materials.js); a grown limb's shape says the same, a child's need not
  function limbCanon(kind, variant, lod, aq, cut, side, skin) {
    const key = "C|" + kind + "|" + variant + "|" + lod + "|" + aq + (cut ? "|" + cut.join(",") : "") + (side ? "|" + side : "") + (skin ? "|skin" : "");
    let g = LIMB_GEO[key];
    if (g) return g;
    if (ASK) wantFirst(function () { limbCanon(kind, variant, lod, aq, cut, side, skin); });
    const sh = limbShape(kind, variant);
    const E = lod < 2 ? sh.end : null, t0 = cut ? cut[0] : 0, t1 = cut ? cut[1] : E && E.end || sh.rows[sh.rows.length - 1][0], sc = cut ? cut[2] : 1;      // (shorts end above the joint)
    // (a band has an edge of its own: two rings at one height, the first still the sleeve's)
    const zone = E && E.code && E.z > t0 && E.z < t1 ? E.z : E && E.code && E.z <= t0 ? t0 : 9, SEAM = 1e-4;
    const ts = [t0].concat((E ? limbTs(sh, lod).filter((t) => t <= E.ts0).concat(E.ts, zone > t0 && zone < 9 ? [zone - SEAM, zone] : []) : limbTs(sh, lod)).filter((t) => t > t0 + 0.015 && t < t1 - 0.015).sort((a, b) => a - b), [t1]);
    const n = lod >= 2 ? 2 : sh.grown ? (/^(bare|suit)/.test(variant) ? 6 : 5) : (sh.smooth ? 4 : 5);     // segments per quadrant
    const nd = lod >= 2 ? 1 : 2, nt = cut && cut[0] > 0 ? 0 : sh.grown && lod < 2 && (kind === "armUp" || kind === "legLo" && sh.knee) ? (lod && sh.knee ? 4 : 6) : nd;      // dome rings between the end section and the apex (nt: the top's; a shoulder and a bent knee are seen)
    const a = aq / 100;
    const domeH = (row, k) => k * Math.max(row[0], row[1]) * a;
    const r0 = sh.at(t0), rN = sh.at(t1);
    // a cut end is closed by a near-flat cap (the other piece covers it)
    const topK = t0 > 0 ? 0.03 : sh.top, botK = cut && t1 < 1 ? 0.03 : sh.bot, open = sh.open && lod < 2, nb = open ? 3 : nd, thick = E && E.th || 0.075;
    const hang = sh.grown && kind === "armUp" && side && !(t0 > 0) ? ARM_HANG[/^[a-z]+F/.test(variant) ? "F" : "M"] : 0, hc = Math.cos(hang), hs = Math.sin(hang);
    // the surface: p = 0..1 down the segment, < 0 up the top dome (-1 = its
    // apex), > 1 down the bottom one (2)
    /* A TROUSER LEG LANDS ON THE SHOE: in front it goes out over the laces and stops there, behind it
       hangs on down past the heel's upper edge (sh.over: how far out in front, in half-widths). */
    const land = (t, al, o3, k) => {
      if (sh.lift && t > 0.76) o3[1] += sh.lift(k ? al : 1.57) * Math.pow((t - 0.76) / 0.24, 1.5);
      if (!sh.over || t < 0.6) return o3; const c = Math.cos(al), w = Math.max(0, (t - 0.70) / 0.30);
      o3[2] += (sh.over * Math.pow(w, 1.35) * Math.pow(Math.max(0, c), 1.3) - 0.27 * sm01((t - 0.62) / 0.24) * Math.max(0, -c)) * k + (1 - k) * 0.3 * sh.over;
      o3[1] -= 0.092 * sm01((t - 0.72) / 0.28) * (0.5 - 0.5 * c * k); return o3;
    };
    const surf = function (p, al, o3) {
      const t = p < 0 ? t0 : p > 1 ? t1 : p, R = p < 0 ? r0 : p > 1 ? rN : sh.at(t);
      const th = p < 0 ? -p * Math.PI / 2 : p > 1 ? (p - 1) * Math.PI / 2 : 0, c = Math.max(0, Math.cos(th)) * (p > 1 && sh.knee && kind === "legUp" ? 1 - 0.08 * sm01((p - 1) / 0.3) : 1);
      let sx = Math.sin(al), cx = Math.cos(al);
      // (R[3]: the section's squareness — a superellipse, 2 = the plain ellipse)
      if (R[3] !== 2) { const e = 2 / R[3]; sx = Math.sign(sx) * Math.pow(Math.abs(sx), e); cx = Math.sign(cx) * Math.pow(Math.abs(cx), e); }
      const m = lod >= 2 ? 0 : sh.mus(t, al, side);
      // an open hem: the edge of the cloth, as thick as it is folded, its inside, and the dark up in it
      if (open && p > 1) { const j = p > 1.9 ? 0 : 1 - thick * (p < 1.3 ? 0.42 : p < 1.6 ? 1 : 1.25); o3[0] = (R[0] * sx + m * Math.sin(al)) * j * sc; o3[1] = -t1 + (p < 1.3 ? -0.0065 : p < 1.6 ? -0.001 : 0.060); o3[2] = R[2] + (R[1] * cx + m * Math.cos(al)) * j * sc; return land(1, al, o3, j); }
      o3[0] = (R[0] * sx + m * Math.sin(al)) * c * sc;
      o3[1] = p < 0 ? -t0 + domeH(r0, topK) * Math.sin(th) : p > 1 ? -t1 - domeH(rN, botK) * Math.sin(th) : -t;
      o3[2] = R[2] + (R[1] * cx + m * Math.cos(al)) * c * sc;
      if (hang && p < 0.2) {
        const x = o3[0] * side * a, y = o3[1], u = x * hc - y * hs, v = (y * hc + x * hs); if (v > 0) { const w = v * shoulderFall(u / a, a); o3[0] = side * (u * hc + w * hs) / a; o3[1] = w * hc - u * hs; }
      }
      return lod < 2 ? land(t, al, o3, 1) : o3;
    };
    const ps = [];
    for (let k = nt + 1; k >= 1; k--) ps.push(-k / (nt + 1));       // top dome: apex first
    if (sh.knee && kind === "legLo" && lod < 2 && t0 === 0) ps.push(-0.012);      // (a stripe down the leg ends here, in a hair's breadth)
    for (const t of ts) ps.push(t);
    for (let k = 1; k <= nb + 1; k++) ps.push(1 + k / (nb + 1));    // bottom dome: apex last
    const RV = 4 * (n + 1), nv = ps.length * RV;
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2);
    const { F, Q, index } = limbGrid(n, ps.length);
    /* ONE ARM, ONE SKIN CHART. A flat arm segment's canonical v is packed
       into its half of the arm chart (entities/tattoo.js): the upper arm
       into [1 - split, 1] (shoulder at the top), the forearm into
       [0, 1 - split] — so a single texture covers shoulder to wrist and a
       mark can run across the elbow. Only flat segments sample these UVs
       (a painted garment bakes its own), and a flat segment has no map
       until tattoo.js gives it one. */
    const split = (CBZ.tattoo && CBZ.tattoo.ARM_SPLIT) || 0.6;
    const vA = kind === "armUp" ? split : kind === "armLo" ? 1 - split : 1;
    const vB = kind === "armUp" ? 1 - split : 0;
    const q = [0, 0, 0], u0 = [0, 0, 0], u1 = [0, 0, 0], v0 = [0, 0, 0], v1 = [0, 0, 0];
    let o = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i], apex = i === 0 || i === ps.length - 1;
      for (let f = 0; f < 4; f++) for (let k = 0; k <= n; k++) {
        const al = -Math.PI / 4 + f * Math.PI / 2 + (k / n) * Math.PI / 2;
        surf(p, al, q);
        P[o * 3] = q[0]; P[o * 3 + 1] = q[1]; P[o * 3 + 2] = q[2];
        if (apex) N[o * 3 + 1] = i === 0 ? 1 : -1;
        else if (open && p > 1) { const e = p < 1.3 ? 0.45 : p < 1.6 ? -0.55 : -0.95, y = p < 1.3 ? -0.89 : p < 1.6 ? -0.83 : -0.3; N[o * 3] = e * Math.sin(al); N[o * 3 + 1] = y; N[o * 3 + 2] = e * Math.cos(al); }
        else {
          // (a section at a cut end shades as if the loft ran on; an end
          // section shades with the dome that closes it only on the dome side)
          const e = 0.012, over = p < zone, pa = p >= 0 && p <= 1 ? Math.max(over ? 0 : zone, p - e) : p - 0.02, pb = p >= 0 && p <= 1 ? Math.min(over ? Math.min(1, zone - SEAM) : 1, p + e) : p + 0.02;
          surf(p, al - 0.04, u0); surf(p, al + 0.04, u1); surf(pa, al, v0); surf(pb, al, v1);
          // (the real shape's aspect: x and z are half-widths, y a length)
          const ax = (u1[0] - u0[0]) * a, ay = u1[1] - u0[1], az = (u1[2] - u0[2]) * a, bx = (v1[0] - v0[0]) * a, by = v1[1] - v0[1], bz = (v1[2] - v0[2]) * a;
          let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
          if (nx * Math.sin(al) + nz * Math.cos(al) + ny * (p < 0 ? 1 : p > 1 ? -1 : 0) < 0) { nx = -nx; ny = -ny; nz = -nz; }
          // back to the canonical frame: a normal scales by the inverse (x a, 1, x a)
          nx *= a; nz *= a;
          const l = Math.hypot(nx, ny, nz) || 1;
          // (a thigh tapers to the knee and a calf swells from it: lit from above, one was dark and
          // the other light at the very line they meet at. Toward a joint both are shaded upright.)
          const jt = /Up$/.test(kind) ? sm01((p - 0.62) / 0.38) : 1 - sm01(p / 0.34), kj = p >= 0 && p <= 1 ? 1 - jt : p < 0 && sh.knee ? sm01(-p / 0.4) : 1;
          // (and nobody stands on a straight knee: each is shaded half way to where the other one points)
          { const bend = (/^leg/.test(kind) ? 0.20 : -0.22) / 2 * (1 - kj) * (/Up$/.test(kind) ? 1 : -1), y2 = ny * kj - nz * bend / a, m = Math.hypot(nx, y2, nz) || 1; N[o * 3] = nx / m; N[o * 3 + 1] = y2 / m; N[o * 3 + 2] = nz / m; }
        }
        const uq = k / n;
        U[o * 2] = (f + uq) / 4; U[o * 2 + 1] = vB + vA * Math.min(1, Math.max(0, 1 + q[1]));
        o++;
      }
    }
    g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    g.setIndex(index);
    {
      // the surface record. The loft's own frame is a unit one, so the crease
      // comes off the muscles' relief (a groove is where it dips), not off the
      // squashed mesh; t is how far down the segment, al the angle round it
      const cloth = !skin, sd = side, fur = skin && /^bareM/.test(variant), D = new Uint8Array(nv * 4), by = (v) => Math.round(255 * (v < 0 ? 0 : v > 1 ? 1 : v));
      for (let i = 0; i < nv; i++) {
        const p = ps[(i / RV) | 0], t = p < 0 ? 0 : p > 1 ? 1 : p, al = Math.atan2(P[i * 3], P[i * 3 + 2]), back = Math.cos(al), side = Math.abs(Math.sin(al));
        const m = lod >= 2 ? 0 : sh.mus(t, al, sd), avg = lod >= 2 ? 0 : (sh.mus(t, al - 0.5, sd) + sh.mus(t, al + 0.5, sd) + sh.mus(Math.max(0, t - 0.09), al, sd) + sh.mus(Math.min(1, t + 0.09), al, sd)) / 4;
        let occ = Math.max(0, avg - m) * (cloth ? 5 : sh.grown ? 7 : 9), red = 0, fold = 0, dry = 0, hair = 0;      // (dry: the lines over an elbow and a knee; hair: a man's forearms and shins)
        if (kind === "armUp") {
          if (!sh.grown) occ += 0.30 * gss(t - 0.22, 0.16) * side * (P[i * 3] !== 0 ? 0.5 : 0);           // toward the ribs
          else if (sd) occ += 0.16 * gss(t - 0.30, 0.17) * Math.max(0, -sd * Math.sin(al));
          occ = lerpN(occ, 0.05 * sm01(back), gss(t - 1, 0.10));
          red = cloth ? 0 : 0.16 * gss(t - 1, 0.10) * sm01(-back);
          dry = 0.55 * gss(t - 0.985, 0.05) * sm01(-1.6 * back - 0.2);
          fold = cloth ? 0.40 * gss(t - 0.95, 0.20) + 0.35 * gss(t - 0.14, 0.14) + 0.03 : 0;
        } else if (kind === "armLo") {
          occ = lerpN(occ, 0.05 * sm01(back), gss(t, 0.12)) * (cloth ? 1 : 1 - sm01((t - 0.86) / 0.13));      // (as light as the hand it meets)
          red = cloth ? 0 : 0.16 * gss(t, 0.12) * sm01(-back);
          dry = 0.55 * gss(t, 0.05) * sm01(-1.6 * back - 0.2) + 0.30 * gss(t - 0.985, 0.02); hair = 0.17 * sm01((t - 0.14) / 0.2) * sm01((0.96 - t) / 0.12) * (0.45 + 0.55 * sm01(0.5 - back));
          fold = cloth ? 0.42 * gss(t - 0.04, 0.20) + 0.40 * gss(t - 0.92, 0.09) + 0.03 : 0;
        } else if (kind === "legUp") {
          occ = lerpN(occ + (sh.grown ? 0 : 0.22) * gss(t - 0.06, 0.10), 0.07 * sm01(-back), gss(t - 1, 0.08));
          red = cloth ? 0 : 0.13 * gss(t - 1, 0.09) * sm01(back);
          dry = 0.40 * gss(t - 0.96, 0.05) * sm01(1.6 * back - 0.4); hair = 0.09 * sm01((t - 0.45) / 0.3) * sm01((0.88 - t) / 0.1);
          fold = cloth ? (/horts/.test(variant) ? 0.15 : 0.26) * gss(t - 0.98, 0.17) + (sh.grown ? 0 : 0.22) * gss(t - 0.02, 0.10) + 0.03 : 0;
        } else {
          occ = lerpN(occ, 0.07 * sm01(-back), gss(t, 0.08));
          red = cloth ? 0 : 0.13 * gss(t, 0.09) * sm01(back) + 0.06 * sm01((t - 0.88) / 0.1);
          dry = 0.40 * gss(t - 0.01, 0.05) * sm01(1.6 * back - 0.4); hair = 0.19 * sm01((t - 0.10) / 0.15) * sm01((0.93 - t) / 0.1);
          fold = cloth ? 0.26 * gss(t - 0.03, 0.17) + 0.60 * gss(t - 0.93, 0.13) + 0.03 : 0;
        }
        if (open && p > 1) occ = p < 1.3 ? Math.min(occ, 0.1) : p < 1.6 ? 0.35 : 0.7;
        if (skin) { D.set(CBZ.skinRec(Math.min(0.7, occ), red - (fur ? hair : 0), sh.grown ? -dry : 0), i * 4); continue; }
        D[i * 4] = by(Math.min(0.7, occ)); D[i * 4 + 1] = by(red); D[i * 4 + 2] = by(fold); D[i * 4 + 3] = 128;
        // (what is sewn on it: which kind of end, and how far from the edge this is, a nine-hundredth of 4 bytes a metre)
        if (p >= zone) { D[i * 4 + 1] = E.code; D[i * 4 + 3] = Math.round(255 * (0.502 - (0.97 - 9 * Math.min(0.1, Math.max(0, t1 - t) * E.L)) / 4)); if (E.flat) D[i * 4 + 2] = 0; if (p <= 1) D[i * 4] = Math.round(D[i * 4] * 0.35); }
      }
      g.setAttribute("bodyFx", new THREE.BufferAttribute(D, 4, true));
    }
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.userData.limbFace = F; g.userData.limbU = Q; g.userData.limbShape = sh;   // (the WHOLE segment's: humanLimbHalfAt)
    g.name = "limb~" + key;
    g._shared = true;
    return (LIMB_GEO[key] = g);
  }
  /* ONE SHAPE FOR EVERYBODY IT FITS. A light body's parts are 80 triangles of
     flat colour, and each physique had its own: a crowd of a hundred was 24
     sets of chests, 23 of hips, 14 of thighs, one draw call each, for people
     whose chests differ by less than a pixel at the size a body goes light. So
     a light part is drawn as an earlier one of the same make, stretched to its
     own height, width and depth, wherever that puts its surface within a
     centimetre of his own. Measured at every corner when it is baked (how far
     the skin moves in or out; a corner sliding along a flat colour is nothing);
     one that is further off than that starts a set of its own. (Painted cloth too, held
     to its own painter: a painter lays its cloth out by the part, not in metres, so the
     pattern goes with the stretch.) The mesh keeps its own
     geometry: this is only what the crowd's sets draw (pedinstance.js _cbzUnit). */
  const KIN = new Map(), KIN_TOL = 0.0143;       // (rig units: a centimetre on the drawn body, two thirds of a phone's pixel at the size he goes light)
  // (corner i of g against the same corner of C stretched by s and o; what
  // counts is how far the skin moves in or out, a corner sliding along it is nothing)
  // (the corners by the array, not one by one through getX: a coat held against forty others was 60 to 90 ms in one step. Written
  // small, they are written out once for all that is compared in this step)
  const CORN = new Map();
  function corners(a) {
    if (a.array instanceof Float32Array && a.itemSize === 3 && !a.isInterleavedBufferAttribute) return a.array;
    let o = CORN.get(a); if (o) return o;
    CORN.set(a, o = new Float32Array(a.count * 3)); for (let i = 0, k = 0; i < a.count; i++) { o[k++] = a.getX(i); o[k++] = a.getY(i); o[k++] = a.getZ(i); }
    return o;
  }
  function offBy(g, C, s, o, stop) {
    const P = corners(g.attributes.position), M = corners(g.attributes.normal), Q = corners(C.attributes.position);
    let worst = 0;
    for (let i = 0, n = g.attributes.position.count * 3; i < n && worst <= stop; i += 3) {
      const x = Q[i] * s[0] + o[0] - P[i], y = Q[i + 1] * s[1] + o[1] - P[i + 1], z = Q[i + 2] * s[2] + o[2] - P[i + 2];
      worst = Math.max(worst, Math.abs(x * M[i] + y * M[i + 1] + z * M[i + 2]), Math.sqrt(x * x + y * y + z * z) / 3.5);
    }
    return worst;
  }
  /* A TRUNK PIECE is a stack of rings, each physique's own number of them, with
     the same columns round every one: each corner is held against the other
     one's column at that height. (Not the rim of the armhole: the arm is on it.) */
  function ringsOffBy(g, C, s, o, stop) {
    const P = corners(g.attributes.position), M = corners(g.attributes.normal), Q = corners(C.attributes.position), a = g.userData.torso, b = C.userData.torso, V = a.nq * 4 + 4;
    const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0, rim = a.part === "chest";
    let worst = 0;
    for (let c = 0; c < V && worst <= stop; c++) {
      const side = rim && ((c / (a.nq + 1)) | 0) % 2 === 1;
      for (let r = 0; r < a.rings; r++) {
        const i = (r * V + c) * 3, x0 = P[i], y = P[i + 1], z0 = P[i + 2], mx = M[i], mz = M[i + 2];
        if (side && y - y0 > 0.76 * h && y - y0 < 0.95 * h) continue;
        let best = -1;
        for (let k = 0; k < b.rings - 1; k++) {
          const u = (k * V + c) * 3, w = u + V * 3, ya = Q[u + 1] * s[1] + o[1], yb = Q[w + 1] * s[1] + o[1];
          if ((y - ya) * (y - yb) > 1e-9) continue;
          const t = Math.abs(yb - ya) < 1e-6 ? 0 : (y - ya) / (yb - ya);
          const x = (Q[u] + (Q[w] - Q[u]) * t) * s[0] + o[0] - x0, z = (Q[u + 2] + (Q[w + 2] - Q[u + 2]) * t) * s[2] + o[2] - z0;
          const e = Math.abs(x * mx + z * mz);
          if (best < 0 || e < best) best = e;
        }
        if (best > worst) worst = best;
      }
    }
    return worst;
  }
  const _ks = [0, 0, 0], _ko = [0, 0, 0], _kb = [0, 0, 0], _kc = [0, 0, 0], AX3 = ["x", "y", "z"];
  function kin(g, make, tol) {
    if (g._kinAsked) return g;
    g._kinAsked = true;
    const T = g.userData.torso, own = g._cbzUnit ? g._cbzUnit.geo : g;
    const sig = make + (T ? "|" + T.nq : "|" + g.attributes.position.count + "|" + (g.index ? g.index.count : 0)), list = KIN.get(sig) || (KIN.set(sig, []), KIN.get(sig));
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox;
    let best = null, bw = tol || KIN_TOL;
    for (const C of list) {
      if (C === own) { CORN.clear(); return g; }
      if (!C.boundingBox) C.computeBoundingBox();
      const c = C.boundingBox;
      if (AX3.some((k) => !(c.max[k] - c.min[k] > 1e-6 && b.max[k] - b.min[k] > 1e-6))) continue;
      for (let i = 0; i < 3; i++) {
        const k = AX3[i];
        _ks[i] = (b.max[k] - b.min[k]) / (c.max[k] - c.min[k]); _ko[i] = b.min[k] - c.min[k] * _ks[i];
        _kb[i] = 1 / _ks[i]; _kc[i] = c.min[k] - b.min[k] * _kb[i];
      }
      // (a ring the other has and he has not is looked at from its side as well, in his size)
      let e = T ? ringsOffBy(g, C, _ks, _ko, bw) : offBy(g, C, _ks, _ko, bw);
      if (T && e <= bw) e = Math.max(e, ringsOffBy(C, g, _kb, _kc, bw) * Math.max(_ks[0], _ks[2]));
      if (e <= bw) { bw = e; best = { geo: C, L: new THREE.Matrix4().makeScale(_ks[0], _ks[1], _ks[2]).setPosition(_ko[0], _ko[1], _ko[2]) }; }
    }
    CORN.clear();
    if (best) { g._cbzUnit = best; g._cbzPinL = undefined; } else list.push(own);
    return g;
  }
  CBZ.bodyKin = kin;
  /* spec = {kind, variant, w, d, len, y0, boxH}: w/d the old box's width and
     depth, len the pivot-to-end length, y0 the top pivot's mesh-local height,
     boxH the old box's height (the painted v span). paint = {key, fn(face,u,v)
     -> [U,V]} from city/clothes.js, or null for a flat-coloured segment. */
  // a segment's half width over its length, in hundredths. It only rounds the end domes, so it goes
  // in steps of 4 (every build having its own must not mean a crowd pool each); a grown arm's near
  // shape in steps of 2, its dome is the shoulder and the chest is cut to it (armAt)
  const limbAspect = (spec, lod) => { const q = lod < 2 && spec.kind === "armUp" && /[MF]/.test(spec.shape || "") ? 2 : 4; return Math.round(Math.min(0.8, Math.max(0.05, spec.w / 2 / spec.len)) * 100 / q) * q; };
  function limbBake(spec, lod, paint) {
    lod = lod >= 2 ? 2 : 1;
    const aq = limbAspect(spec, lod);
    // a FLAT upper arm is only the sleeve (spec.cut); the bare arm below it is
    // its own piece wearing the forearm's colour (limb()). Painted, the atlas
    // draws the sleeve hem itself, so the whole segment bakes.
    if (spec.wrist && lod < 2) {      // (wristFit: skin ends on the hand's own outline, a sleeve only closes on it)
      const nm = spec.shape || spec.variant, R = limbShape(spec.kind, nm).at(1), k = spec.wrist * 101.5, part = Math.min(100, Math.round(90 * HAND_ARM * spec.wrist / (HAND_LIFE * spec.w)));
      const end = /^bare/.test(nm) ? Math.round(k * 0.0234 / (R[0] * spec.w / 2)) + "," + Math.round(k * 0.0320 / (R[1] * spec.d / 2)) : part < 100 ? String(part) : "";
      if (end) spec = Object.assign({}, spec, { shape: nm + "#" + end });
    }
    if (spec.end && lod < 2 && ENDS[spec.kind] && ENDS[spec.kind][spec.end] && (spec.cut ? !paint || paint.short : !/Up$/.test(spec.kind)) && !/^bare|!|[~]/.test(spec.shape || spec.variant)) spec = Object.assign({}, spec, { shape: (spec.shape || spec.variant) + "~" + spec.end });
    const cut = paint && !paint.short ? null : (spec.cut || null);      // (paint.short: a sleeve of a printed cloth, the arm under it his own)
    // (spec.shape: a table of its own for the same variant — the trained arm)
    // (far, every definition is one shape: one crowd pool per segment)
    // (a painted leg is a trouser's: shorts are a flat colour over a bare shin)
    let shp = spec.shape ? (lod >= 2 ? spec.shape.replace(/\+\d/, "") : spec.shape) : spec.variant;
    if (paint) shp = shp.replace(paint.short ? /^shorts/ : /^(shorts|tee)/, "cloth");
    const side = spec.side && (spec.kind === "armUp" || (lod < 2 && /^bare/.test(shp))) ? spec.side : 0;      // (but for the shoulder, cloth and anything far is the same on either side)
    const skin = !paint && !!spec.skin;
    const key = "B|" + spec.kind + "|" + shp + "|" + lod + "|" + aq + "|" +
      [spec.w, spec.d, spec.len, spec.y0, spec.boxH].map((x) => x.toFixed(4)).join(",") + "|" + (paint ? paint.key : "-") + (cut ? "|" + cut.join(",") : "") + (side ? "|" + side : "") + (skin ? "|skin" : "");
    let g = LIMB_GEO[key];
    if (g) return g;
    const C = limbCanon(spec.kind, shp, lod, aq, cut, side, skin);
    const sx = spec.w / 2, sy = spec.len, sz = spec.d / 2, y0 = spec.y0;
    const cp = C.attributes.position.array, cn = C.attributes.normal.array, nv = cp.length / 3;
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      P[i * 3] = cp[i * 3] * sx; P[i * 3 + 1] = cp[i * 3 + 1] * sy + y0; P[i * 3 + 2] = cp[i * 3 + 2] * sz;
      const nx = cn[i * 3] / sx, ny = cn[i * 3 + 1] / sy, nz = cn[i * 3 + 2] / sz;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
    }
    g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    if (paint) {
      const U = new Float32Array(nv * 2), F = C.userData.limbFace, Q = C.userData.limbU, hb = spec.boxH / 2;
      // THE END DOMES WEAR THE CLOTH, NOT THE ROW'S EDGE: a dome past the
      // segment's top joint (the ball over the hip, the shoulder) takes the
      // cloth a little way down the span — v clamped to the end itself is the
      // waistband / sleeve-head line at best and the NEIGHBOURING garment row
      // at worst (clothes.js rowInset).
      const vTop = 1 - 0.07, H = C.userData.limbShape, vBot = lod < 2 && H.end && H.end.end ? 0.11 : 0.02,      // (a sleeve that ends over a shirt's cuff: what is painted for one from afar is not on it)
        leg = /^leg/.test(spec.kind), hind = {};
      if (leg) for (let i = 0, zb = {}; i < nv; i++) if (!(P[i * 3 + 2] >= zb[F[i]])) { zb[F[i]] = P[i * 3 + 2]; hind[F[i]] = Q[i] < 0.5 ? 0.03 : 0.97; }
      for (let i = 0; i < nv; i++) {
        const y = P[i * 3 + 1];
        const v = y > y0 - 1e-5 ? vTop : Math.min(vTop, Math.max(vBot, (y + hb) / spec.boxH));
        // (and a stripe down the leg stops at the knee's own round end: over it, it crossed the kneecap of everybody who sat down)
        const end = leg && LIMB_FACE[F[i]] === "side" && (y > y0 + (C.userData.limbShape.knee && spec.kind === "legLo" ? 0.004 : 0.2) * sz || !(lod < 2 && H.open) && y < y0 - sy - 0.2 * sz);
        const uv = paint.fn(LIMB_FACE[F[i]], end ? hind[F[i]] : Q[i], v);
        U[i * 2] = uv[0]; U[i * 2 + 1] = uv[1];
      }
      g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    } else {
      g.setAttribute("uv", C.attributes.uv);     // the canonical's own: pedinstance's pool samples the same
      g._cbzUnit = { geo: C, L: new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(0, y0, 0) };
    }
    g.setIndex(C.index);
    g.setAttribute("bodyFx", C.attributes.bodyFx);
    g.computeBoundingBox(); g.computeBoundingSphere();
    // the box this segment replaced, for everything that sizes itself off one
    g.parameters = { width: spec.w, height: spec.boxH, depth: spec.d };
    g.userData.limb = { rows: C.userData.limbShape.rows, shape: C.userData.limbShape, sx, sy, sz, y0 };
    g.name = "limb~" + spec.kind + "~" + spec.variant + "~" + lod;
    g._shared = true;
    if (lod >= 2) kin(g, spec.kind + (cut ? " cut" : "") + (skin ? " skin" : "") + (paint ? "|" + paint.key : ""));
    return (LIMB_GEO[key] = g);
  }
  // Real half-extents of a limb geometry at mesh-local height y: {hx, hz, cz}
  // (null for anything that is not a limb loft — callers keep their box maths).
  function limbHalfAt(g, y) {
    const L = g && g.userData && g.userData.limb;
    if (!L) return null;
    const t = Math.min(1, Math.max(0, (L.y0 - y) / L.sy)), R = L.shape.at(t), m = L.shape.mus;
    const f = R[2] + R[1] + m(t, 0), k = R[2] - R[1] - m(t, Math.PI);          // the front and the back of the section
    return { hx: (R[0] + m(t, Math.PI / 2)) * L.sx, hz: (f - k) / 2 * L.sz, cz: (f + k) / 2 * L.sz };
  }
  function limbMesh(spec, color, lod) {
    spec.lod = lod;
    const m = new THREE.Mesh(limbBake(spec, lod, null), cmat(color));
    m.userData.limb = spec;
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  // the segment's geometry for its current LOD and paint (clothes.js calls this
  // on dress with a painter, on strip with null; omitted = keep the paint)
  function limbGeometry(mesh, paint) {
    const spec = mesh && mesh.userData && mesh.userData.limb;
    if (!spec) return null;
    if (paint !== undefined) mesh.userData.limbPaint = paint || null;
    return limbBake(spec, spec.lod, mesh.userData.limbPaint || null);
  }
  function setLimbLod(rig, lod) {
    lod = lod >= 2 ? 2 : 1;
    const s = rig && rig.skinSlots;
    if (!s) return;
    if (CBZ.footwear) CBZ.footwear.lod(rig, lod);
    if (CBZ.combatKit && rig._combatKit) CBZ.combatKit.lod(rig, lod);   // entities/combatkit.js: the carrier swaps with the limbs
    // (far off a jacket's sleeve is the plain tube, with the shirt's cuff painted on)
    if (rig._cuffs) for (const m of rig._cuffs) if (m.geometry.userData.limb) m.visible = lod < 2;
    const lists = [s.arms, s.armsLower, s.legs, s.legsLower];
    for (let j = 0; j < lists.length; j++) {
      const list = lists[j];
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const m = list[i], spec = m && m.userData.limb;
        if (!spec || spec.lod === lod) continue;
        spec.lod = lod;
        const flat = m.userData._cbzFlat;
        if (flat && flat.g && flat.g.userData && flat.g.userData.limb)
          flat.g = rig.inCrowd && m.userData.limbPaint ? null : limbBake(spec, lod, null);
        // swap only a geometry this file baked (a synthesised repair box is left alone)
        if (m.geometry && m.geometry.userData && m.geometry.userData.limb) m.geometry = limbGeometry(m);
      }
    }
  }
  /* Two-segment limb. Pivot group at the hip/shoulder; the upper loft hangs to
     the joint; a `low` pivot group sits AT the joint with the lower loft
     inside it. `kind` "arm" | "leg"; vUp / vLo "bare" | "cloth"; side: which way
     its outer side lies (x). The boxes these replaced are still the spec
     (w x upperH, 0.9w x lowerH+0.06). */
  function limb(kind, w, upperH, lowerH, d, color, lowerColor, vUp, vLo, lowK, P, side, lod) {
    const grp = new THREE.Group(), arm = kind === "arm", sex = P.child ? "" : P.fem ? "F" : "M", lv = "+" + limbDef(P);
    const bu = vUp === "bare", bl = vLo === "bare", kid = { up: arm || bu ? vUp + lv : bl ? "shorts" : undefined, lo: vLo + (bl ? lv : "") };
    const N = sex ? limbNames(arm, sex, lv, bu, bl) : kid;
    const us = { kind: kind + "Up", variant: vUp, shape: N.up, end: "hem", skin: bu, side: sex ? side : 0, w, d, len: upperH - LIMB_TUCK, y0: upperH / 2, boxH: upperH };
    if (sex) Object.assign(us, { sex, lv, cut: N.cut || undefined }); else if (arm) us.cut = [0, KID_SLEEVE_T, 1];
    const upper = limbMesh(us, color, lod);
    upper.position.y = -upperH / 2;
    grp.add(upper);
    grp.userData.main = upper;

    const low = new THREE.Group();
    low.position.y = -(upperH - LIMB_TUCK);     // the joint pivot
    grp.add(low);
    grp.userData.low = low;

    const lw = w * (lowK || 0.9), ld = d * (lowK || 0.9);     // (lowK: a slimmer shin, P.shinK)
    const fitK = sex ? 100 : Math.round(90 / (lowK || 0.9));  // (a child's tables are authored at 0.9)
    const lower = limbMesh({ kind: kind + "Lo", variant: vLo, end: "hem", shape: N.lo + (fitK !== 100 ? "@" + fitK : ""), lv, skin: bl, side: sex ? side : 0, w: lw, d: ld, len: lowerH, y0: (lowerH - LIMB_OVERLAP) / 2, boxH: lowerH + LIMB_OVERLAP },
      lowerColor != null ? lowerColor : color, lod);
    lower.position.y = (LIMB_OVERLAP - lowerH) / 2;
    low.add(lower);
    grp.userData.lower = lower;
    if (us.cut) below(upper, lower);
    return grp;
  }
  // the tables a grown limb's two segments are cut from, by which of them is bare; cut: a short sleeve, a pair of shorts
  const KID_SLEEVE_T = 0.45, SLEEVE_T = 0.50, SHORTS_T = 0.84;
  // the cut of a trouser leg (spec.as: "suit" pressed, "close" tights, "hose" stockings: the leg's own shape; unsaid, jeans), in a boot ("!", spec.tuck) or over the shoe, and how its hem opens (spec.hem)
  const legName = (sp, name) => { const q = name.split("#")[0], m = /^(?:cloth|suit|close)([MF])!?$/.exec(q) || (sp.variant === "cloth" && /^leg/.test(sp.kind) ? /^bare([MF])\+/.exec(q) : null); return m && sp.as === "hose" ? "bare" + m[1] + sp.lv : m ? (sp.as || "cloth") + m[1] + (sp.kind === "legLo" ? (sp.tuck ? "!" : "") + (sp.over && !sp.tuck && sp.as !== "close" ? (sp.hem || "#100") + "," + (sp.hem ? sp.hem.slice(1) : 100) + "," + sp.over + (sp.lift ? "," + sp.lift : "") : sp.hem || "") : "") : sp.kind === "legLo" && !/^bare/.test(q) ? q + (sp.hem || "") : q; };
  // cuts both segments of a leg again, if that changes anything
  function legCut(leg, how) {
    for (const m of [leg.userData.main, leg.userData.lower]) {
      const sp = m && m.userData.limb, was = sp && [sp.shape || sp.variant, sp.end, sp.len].join(); if (!sp || !/^leg/.test(sp.kind)) continue; const low = m === leg.userData.lower;
      for (const k in how) if (k === "lift" ? low : k !== "len" || low) sp[k] = k === "lift" ? null : how[k];      // (len: where the shin ends under the knee; lift: asked when the rest of the hem is known)
      const cut = () => (sp.shape = legName(sp, String(sp.shape || sp.variant))); cut(); if (low && how.lift && sp.over) { sp.lift = how.lift(leg); cut(); }
      if (was !== [sp.shape, sp.end, sp.len].join()) recutLimb(m);
    }
  }
  function recutLimb(m) {
    const sp = m.userData.limb, flat = m.userData._cbzFlat;
    if (flat && flat.g && flat.g.userData && flat.g.userData.limb) flat.g = limbBake(sp, sp.lod, null);
    if (m.geometry && m.geometry.userData && m.geometry.userData.limb) m.geometry = limbGeometry(m);
  }
  CBZ.humanLegCut = legCut;
  // how a sleeve is finished (ENDS; null: cut off), on the segment it ends in
  CBZ.humanSleeveEnd = function (m, end) { const sp = m && m.userData.limb; if (!sp || (sp.end || null) === (end || null)) return; sp.end = end || undefined; recutLimb(m); };
  // the shirt's own cuff, that looks out of a jacket's sleeve: a ring of the same arm
  CBZ.humanShirtCuff = (m) => { const sp = m && m.userData.limb; return sp && sp.kind === "armLo" && !sp.skin ? limbBake(Object.assign({}, sp, { end: "band", cut: [0.90, 1, 1] }), 1, null) : null; };
  // where the hem of a trouser leg lies, al round from the front (as if no shoe held it up): in the knee's own axes
  CBZ.humanHemAt = function (leg, al, out) {
    const m = leg && leg.userData.lower, sp = m && m.userData.limb; if (!sp) return null; const S = limbShape(sp.kind, String(sp.shape || sp.variant).split(",").slice(0, 3).join(",")), R = S.at(1), c = Math.cos(al), k = S.over || 0;
    out[0] = R[0] * Math.sin(al) * sp.w / 2; out[2] = (R[2] + R[1] * c + (k ? k * Math.pow(Math.max(0, c), 1.3) - 0.27 * Math.max(0, -c) : 0)) * sp.d / 2; out[1] = m.position.y + sp.y0 - sp.len * (1 + (k ? 0.092 * (0.5 - 0.5 * c) : 0)); return out;
  };
  function limbNames(arm, sex, lv, up, lo) {
    const short = !up && lo;
    return { up: (up ? "bare" : short ? (arm ? "tee" : "shorts") : "cloth") + sex + (arm || up ? lv : ""), lo: (lo ? "bare" : "cloth") + sex + (lo ? lv : ""), cut: short ? [0, arm ? SLEEVE_T : SHORTS_T, 1] : null };
  }
  /* A SHORT SLEEVE ENDS MID-UPPER-ARM, SHORTS OVER THE KNEE. A flat-coloured limb is one
     colour per segment (the crowd instancer tints each pooled part by ONE instance
     colour), so the upper segment bakes only what is covered (spec.cut) and a bare
     piece hangs below it in the same pivot wearing the LOWER segment's material, read
     live. Painted (clothes.js atlas), the whole segment bakes and the piece hides: the
     atlas draws its own hem. The piece pools like any flat limb. */
  function below(upper, lower) {
    const us = upper.userData.limb, ls = lower.userData.limb, T = us.cut[1], arm = us.kind === "armUp";
    // (under a child's long sleeve it is the sleeve's other half; under a short one, the arm)
    const ps = Object.assign({}, us, us.sex || (ls.variant === "bare" && us.variant !== "bare") ? { variant: "bare", shape: ls.shape, cut: [T - (us.sex ? 0.10 : 0.04), 1, 1] } : { cut: us.variant === "bare" ? [T, 1, 1] : [T - 0.04, 1, 0.985] });
    ps.skin = ls.skin;
    const bare = new THREE.Mesh(limbBake(ps, us.lod || 1, null), lower.material);
    bare.name = arm ? "armBare" : "legBare";
    bare.position.copy(upper.position);
    bare.castShadow = bare.receiveShadow = true;
    bare.userData.limbPiece = true;                   // (overlap-audit: this IS the upper limb; no back-ref: Object3D.copy JSON-clones userData)
    let shown = true, gLod = us.lod || 1, g = bare.geometry;
    Object.defineProperty(bare, "material", { get() { return lower.material; }, set() {}, configurable: true });
    Object.defineProperty(bare, "geometry", {                  // follows the upper segment's LOD (setLimbLod), and what the lower one is in
      get() { const lod = upper.userData.limb.lod, skin = lower.userData.limb.skin; if (lod !== gLod || ps.skin !== skin) { gLod = lod; ps.skin = skin; g = limbBake(ps, gLod, null); } const f = bare._fleshGeo; return f && f._fleshOf === g ? f : g; }, set() {}, configurable: true,
    });
    Object.defineProperty(bare, "visible", {
      get() { return shown && !!upper.userData.limb.cut && upper.visible !== false && (!upper.userData.limbPaint || !!upper.userData.limbPaint.short) && !!(upper.geometry && upper.geometry.userData && upper.geometry.userData.limb); },
      set(v) { shown = v !== false; }, configurable: true,
    });
    upper.parent.add(bare);
    upper.userData.bare = bare;
  }
  // in the wearer's own skin colour (or his skin with ink on it), and not under a painter
  const inSkin = (m, skin) => { const M = !m.userData.limbPaint && m.material; return !!(M && M.color && (M.userData && M.userData.cbzInkSkin != null || !M.map && M.color.getHex() === skin)); };
  /* SOMEBODY HAS BEEN DRESSED. Whether a segment is bare or in cloth is read off the colours
     it now has (as a chest's is, bareSpec): built in a tee and put in a suit, a man wore a
     sleeve in the shape and the light of his bare forearm. A grown limb takes the shape
     of what it is in; a child's keeps its own, only the light on it changes. */
  function dressed(ch) {
    const p = ch && ch.parts, s = ch && ch.skinSlots; if (!p || !s) return;
    const skin = CBZ.tattoo && CBZ.tattoo.rigSkin ? CBZ.tattoo.rigSkin(ch) : ch.skinTone;
    if (skin == null) return;
    for (const k of ["la", "ra", "ll", "rl"]) {
      const grp = p[k], up = grp && grp.userData.main, lo = grp && grp.userData.lower, us = up && up.userData.limb, ls = lo && lo.userData.limb;
      if (!us || !ls) continue;
      const bu = inSkin(up, skin), bl = inSkin(lo, skin);
      if (bu === !!us.skin && bl === !!ls.skin) continue;
      const turned = us.sex && bl !== !!ls.skin;
      us.skin = bu; ls.skin = bl;
      if (us.sex) {
        const N = limbNames(us.kind === "armUp", us.sex, us.lv, bu, bl);
        us.variant = bu ? "bare" : "cloth"; us.shape = legName(us, N.up); us.cut = N.cut || undefined;
        ls.variant = bl ? "bare" : "cloth"; ls.shape = legName(ls, N.lo);
        if (us.cut && !up.userData.bare) below(up, lo);
      }
      for (const m of [up, lo]) {
        const flat = m.userData._cbzFlat, sp = m.userData.limb;
        if (flat && flat.g && flat.g.userData && flat.g.userData.limb) flat.g = limbBake(sp, sp.lod, null);
        if (m.geometry && m.geometry.userData && m.geometry.userData.limb) m.geometry = limbGeometry(m);
      }
      if (turned && us.kind === "legUp" && CBZ.footwear) CBZ.footwear.shin(grp);      // (a bare shin ends at the ankle, a trouser on the shoe)
    }
    // the top of the trousers, or a brief over bare thighs (or over cloth of another colour)
    const pv = s.pelvis && s.pelvis[0], ps = pv && pv.userData.torsoPart, lg = s.legs && s.legs[0];
    if (ps && !ps.S.kid && lg) {
      const hex = (m) => (m.userData.limbPaint || !m.material || m.material.map || !m.material.color ? null : m.material.color.getHex()), a = hex(pv), b = hex(lg);
      recut(pv, { brief: a != null && (inSkin(lg, skin) || (b != null && a !== b && a !== skin)) });
    }
    // a neck that shows its skin has a neckline under it; a top without sleeves its own armholes
    const co = s.collar && s.collar[0], ch0 = s.torso && s.torso[0], ts = ch0 && ch0.userData.torsoPart, bareNeck = !!(co && inSkin(co, skin));
    if (ts && !ts.S.kid) {
      recut(co, { bare: bareNeck });
      const close = !!(p.la && inSkin(p.la.userData.main, skin) && !inSkin(ch0, skin)); if (s.torso[1]) recut(s.torso[1], { close: close && !inSkin(s.torso[1], skin) });
      recut(ch0, { crew: bareNeck && co.visible !== false, close, open: close && !!ch._topOpen, crop: !!(s.torso[1] && inSkin(s.torso[1], skin) && !inSkin(ch0, skin)) });
    }
    for (const m of (s.torso || []).concat(s.collar || [])) {
      const sp = m && m.userData.torsoPart;
      if (!sp || sp.skin == null) continue;
      sp.skin = skin;
      if (!m.userData.limbPaint && m.geometry && m.geometry.userData && m.geometry.userData.torso) wearPart(m);
    }
  }
  CBZ.humanDressed = dressed;
  CBZ.humanLimbGeometry = partGeometry;      // limbs AND torso parts (TORSO block)
  CBZ.humanLimbHalfAt = limbHalfAt;

  // arm 0.92 (+0.2 hand); leg 1.07 (+ the shoe). THE REAL-PROPORTIONS PASS
  // (2026-10-31, owner: "real anatomy proportions"): the leg was 0.95, the
  // head 0.60, so an adult stood 3.9 heads tall with his hip joint at 37% of
  // his height (a real man: ~7.5 heads, hip at ~50%) — the stubby toy read.
  // The head is now DRAWN at HEAD_DRAW of its nominal size (see HEAD_DRAW) and
  // the leg takes the height it gave back, so the stature, the eye line and
  // the crown are where they were. Every joint is still read off the profile
  // (gait, seats, ragdoll, prone, poses), which is why this is two numbers.
  /* THE ANATOMY PASS (2026-11-21, owner: "shoulders and overall character should
     just look more real"). Measured against a real 1.78 m man the last pass
     still left a toy: shoulders 69 cm across (a man's are 49), a head as wide
     as it was tall, an 18 cm forearm (26), a hip joint at 45% of his height
     (52%) and a crotch at 40% (47%). The segments are a real person's now,
     head to foot, in rig units (x 0.70 = metres):
       leg   hip joint 0.89 m, knee 0.47 m            (was 0.80 / 0.40)
       arm   shoulder to elbow 0.31 m, elbow to wrist 0.26 m, fingertips at
             mid-thigh                                 (the forearm was 0.18)
       head  7.3 heads tall, and narrower than it is high (HEAD_DRAW, HEAD_SX)
     The crown stays where it was (1.79 m), so the eye line, the cameras and
     every hit height keep their numbers. */
  const ARM_UP = 0.46, ARM_LO = 0.57;
  const LEG_UP = 0.60, LEG_LO = 0.67;
  /* HEAD_DRAW: the head, face, hair and everything worn on it are drawn at
     this share of P.headSize. Applied as ONE scale on the neck pivot, so every
     consumer that places itself in the neck frame off headSize/0.60 (hats,
     glasses, earrings, goggles, the face, the hair and its child fit) stays
     right without knowing, and every absolute headSize threshold in the hair
     and child code (S < 0.53 = a child's head) keeps meaning what it meant.
     0.58 stands a grown man or woman at ~7.4 of their own heads, which is
     what people are (7.5); a child's share comes from HEADS_TALL.
     Revert: ?cfg_CHAR_HEAD_DRAW=1 (and LEG_* back). */
  const HEAD_DRAW = (CBZ.CONFIG && CBZ.CONFIG.CHAR_HEAD_DRAW > 0) ? +CBZ.CONFIG.CHAR_HEAD_DRAW : 0.58;
  /* THE HEAD IS NOT A CUBE. It is authored in a 0.60 cube (the face, the hair,
     every hat and pair of glasses are fitted to that skull), so drawn as built
     it is as wide and as deep as it is tall; a real head is 2/3 as wide as it
     is high and 0.85 as deep. The neck pivot's scale is therefore a VECTOR:
     (HEAD_DRAW x headX, HEAD_DRAW, HEAD_DRAW x headZ), on the profile (a small
     child's head is rounder: childProfile). Everything on the head rides the
     same pivot, so the face, hair and headwear narrow together. The eyeball's
     iris is painted wider by the same ratio (eyeballGeometry) so it draws
     round, and the neck column is authored wider (HEAD_FORMS.neck) so a real
     neck comes out the other side of the squeeze. */
  // (0.76 x 0.90 while the skull was a rounded box as wide at the temple as at
  // the cheek: 18.5 cm across. It has a head's own sections now, HEAD_ROWS.)
  const HEAD_SX = 0.74, HEAD_SZ = 0.87, HEAD_SX_C = 0.80;      // (a child's is rounder)

  /* ==== HANDS — EVERY BODY WEARS THE FIRST-PERSON HAND ====================
     systems/fphands.js draws it: one skin, one shared geometry per (side,
     pose, lod, kind), so pedinstance pools it; sized per body by mesh.scale.
     kind = whose hand (fphands KINDS): man, woman, child, old, or a glove.
     lod 0 (3.4k triangles) within an arm's reach of the lens, 1 (1.2k) near,
     2 (70) far.

     WHERE IT HANGS. The forearm stops at the WRIST CREASE (handH above the old
     wrist line), and the hand hangs from there in the ELBOW group: fingers down
     (-Y), palm to the thigh, thumb forward, turned a little back like a relaxed
     arm.

     SIZE. The hand is authored in metres; this rig is authored in 1/0.70
     units (model.scale = HUMAN_SCALE), so life size is x1/0.70 (bodyHandFit).

     HOLDING. rig.sockets.* are what the arm solves reach with and what things
     hang from: out by the fingers of an open hand; in a HOLD pose (pistol /
     grip / support / cupover / wheel) at the middle of the closed fist, so
     what hangs there is in it and what is reached for ends up in it.
     A GUN or a BLADE is held properly instead: systems/actorweapons.js
     CBZ.gunHold closes the hand on that thing's own grip and seats the thing
     in it; the hand's local transform is then the hold's, until the next
     setHandPose change resets it here.

     API: rig.setHandPose("l" | "r" | "both", pose)  pose = a fpHands.POSES name
          rig.setHandLod(0 | 1 | 2)                  (default 1)
          CBZ.charGloves(rig, hex | null)            gloves on, or off again
     Dependency: systems/fphands.js must load before a body is BUILT (it is in
     the studio `people` pack and ahead of this file in index/disaster.html). */
  const HAND_LIFE = 1 / 0.70;          // rig units per metre
  // LIFE SIZE at the reference wrist: a man's 19 cm hand on the wrist of an
  // average arm (P.armW 0.205). A grown body's wrist is bone (P.wristW:
  // applyPhysique), so a big man's hand is a big hand and not an arm's worth
  // of muscle; a child's still goes by the arm it hangs from.
  const HAND_ARM = 0.205;
  const HAND_REST_YAW = 0.30;          // a hanging palm turns a little back toward the thigh
  const HAND_HOLD = { pistol: 1, grip: 1, support: 1, cupover: 1, wheel: 1 };
  let _handWarned = false;
  let _footWarned = false;
  // the forearm ends in the wrist its hand was cut for, whatever is on it
  function wristFit(arm, fit) {
    const m = arm.userData.lower, ls = m && m.userData.limb;
    if (ls) { ls.wrist = fit.s; m.geometry = limbGeometry(m); }
  }
  function bodyHandFit(P) {
    // (a child's forearm is thick for its hand: never smaller than the wrist it hangs from)
    const a = P.foreW || P.armW || HAND_ARM;
    const s = HAND_LIFE * (P.wristW ? P.wristW / HAND_ARM : Math.max((P.handH / 0.20) * Math.pow(a / HAND_ARM, 0.85), 6.8 * a / HAND_LIFE));
    return {
      s,
      wristY: P.handH - P.armLo,                         // the crease = the forearm box's bottom
      socketY: -P.armLo - 0.01, socketZ: 0.035,          // rig.sockets.leftHand/rightHand, the hand open
    };
  }
  const _hq = new THREE.Quaternion(), _hyq = new THREE.Quaternion(), _hm4 = new THREE.Matrix4();
  const _hY = new THREE.Vector3(0, 1, 0), _hgc = new THREE.Vector3();
  const _hbx = new THREE.Vector3(), _hby = new THREE.Vector3(), _hbz = new THREE.Vector3();
  function placeBodyHand(m) {
    const side = m.userData.side, fit = m.userData.fit, pose = m.userData.handPose;
    const hold = !!HAND_HOLD[pose];
    // hand frame -> elbow frame: fingers (-Z_h) down, palm (-Y_h) inward,
    // thumb forward. Right arm (semantic right, at -X): palm faces +X.
    if (side > 0) { _hbx.set(0, 0, -1); _hby.set(-1, 0, 0); }
    else { _hbx.set(0, 0, 1); _hby.set(1, 0, 0); }
    _hbz.set(0, 1, 0);
    _hm4.makeBasis(_hbx, _hby, _hbz);
    _hq.setFromRotationMatrix(_hm4);
    if (!hold) _hq.premultiply(_hyq.setFromAxisAngle(_hY, side > 0 ? HAND_REST_YAW : -HAND_REST_YAW));
    m.quaternion.copy(_hq);
    m.position.set(0, fit.wristY, 0);
    const sk = m._socket;
    if (!sk) return;
    if (hold) {
      CBZ.fpHands.gripCentre(pose, _hgc); if (side < 0) _hgc.x = -_hgc.x;
      _hgc.multiplyScalar(fit.s).applyQuaternion(_hq);
      sk.position.set(0, fit.wristY + _hgc.y, _hgc.z);
    } else sk.position.set(0, fit.socketY, fit.socketZ);
    if (m._held) m._held.position.set(hold ? _hgc.x : 0.02, hold ? 0 : -0.03, hold ? 0 : 0.06);
  }
  // (not userData: Object3D.copy JSON-clones that)
  function ownSockets(m, socket, held) {
    Object.defineProperty(m, "_socket", { value: socket, writable: true, configurable: true, enumerable: false });
    if (held) Object.defineProperty(m, "_held", { value: held, writable: true, configurable: true, enumerable: false });
  }
  function handKind(P, c) { return P.child ? "child" : c.age >= 60 ? "old" : P.fem ? "woman" : "man"; }
  function drawHand(m) {
    const u = m.userData;
    m.geometry = CBZ.fpHands.bodyHandGeometry(u.side, u.handPose, u.handLod, u.handKind);
  }
  function makeBodyHand(side, fit, color, kind, lod) {
    const H = CBZ.fpHands;
    if (!H || !H.bodyHandGeometry) {
      if (!_handWarned && typeof console !== "undefined") console.warn("character.js: systems/fphands.js not loaded before makeCharacter — bodies have no hands");
      _handWarned = true;
      return null;
    }
    const m = new THREE.Mesh(H.bodyHandGeometry(side, "relaxed", lod, kind), cmat(color != null ? color : 0xc99b80));
    m.name = side < 0 ? "hand_l" : "hand_r";
    m.userData.side = side < 0 ? -1 : 1;
    m.userData.fit = fit;
    m.userData.handPose = "relaxed";
    m.userData.handLod = lod;
    m.userData.handKind = m.userData.bareKind = kind;
    m.scale.setScalar(fit.s);
    m.castShadow = false;
    m.receiveShadow = true;
    placeBodyHand(m);
    return m;
  }
  function handsOf(rig, side) {
    const la = rig.parts && rig.parts.la, ra = rig.parts && rig.parts.ra;
    const l = la && la.userData.cap, r = ra && ra.userData.cap;
    if (side === "l" || side === -1) return [l];
    if (side === "r" || side === 1) return [r];
    return [l, r];
  }
  function setBodyHandPose(rig, side, pose) {
    const H = CBZ.fpHands;
    if (!H) return;
    pose = pose && H.POSES[pose] ? pose : "relaxed";
    const hs = handsOf(rig, side);
    for (let i = 0; i < hs.length; i++) {
      const m = hs[i];
      if (!m || !m.userData.fit || m.userData.handPose === pose) continue;
      m.userData.handPose = pose;
      m.userData._planted = false;
      m.userData._plantedPose = null;
      drawHand(m); rig._tierN = (rig._tierN | 0) + 1;
      placeBodyHand(m);
      wristTwist(rig, m.userData.side);
    }
  }
  function foreOf(rig, hand) {
    const part = rig.parts && rig.parts[hand.userData.side < 0 ? "la" : "ra"];
    return part && part.userData.cap === hand ? part.userData.lower : null;
  }
  /* PRONATION. The hand hangs in the elbow group, the forearm loft is rigid
     and flatter across than front-to-back (so is the wrist). A gun hold
     orients the hand ON the grip and the arm IK owns the elbow's roll, so the
     hand could sit up to ~90 deg rolled against its forearm: the wrist's long
     axis across the forearm's short one, the forearm's end sticking out of
     both sides of the hand. A real forearm twists with the hand; so does this
     one: the lower loft turns about its own axis (+Y, through the crease) to
     the hand's roll, mod 180 (the section is symmetric under a half turn, so
     the twist never exceeds a quarter turn). Called for every pose a hand takes
     and by whoever turns a hand itself (systems/actorweapons.js). The elbow
     end is near round, so the elbow does not visibly turn with it. */
  const _twx = new THREE.Vector3();
  function wristTwist(rig, side) {
    const hs = handsOf(rig, side == null ? "both" : side);
    for (let i = 0; i < hs.length; i++) {
      const m = hs[i], fore = m && foreOf(rig, m);
      if (!fore) continue;
      _twx.set(1, 0, 0).applyQuaternion(m.quaternion);        // the hand's width, elbow frame
      if (_twx.x * _twx.x + _twx.z * _twx.z < 0.04) continue;  // width along the arm: no roll to read
      let th = Math.atan2(_twx.x, _twx.z);                     // rest (hold basis): width along +-Z = 0
      th = th - Math.PI * Math.round(th / Math.PI);
      fore.rotation.y = th;
    }
  }
  CBZ.charWristTwist = wristTwist;
  function setBodyHandLod(rig, lod) {
    const H = CBZ.fpHands;
    if (!H) return;
    lod = Math.max(0, Math.min(2, lod | 0));
    const hs = handsOf(rig, "both");
    for (let i = 0; i < hs.length; i++) {
      const m = hs[i];
      if (!m || !m.userData.fit || m.userData.handLod === lod) continue;
      m.userData.handLod = lod;
      drawHand(m);
    }
  }
  /* GLOVES: a glove's own shape and colour on both hands, or (null) his own
     bare ones again. Every uniform puts them on here, and the hands down the
     player's own lens follow his body's. The material is the shared one of that
     colour, so a gloved squad still pools into one batch. */
  function wearGloves(rig, hex) {
    const hs = handsOf(rig, "both");
    if (hex == null && rig._gloved == null) return;
    rig._gloved = hex == null ? null : hex;
    for (const m of hs) {
      if (!m || !m.userData.fit) continue;
      m.material = cmat(hex != null ? hex : rig.skinTone != null ? rig.skinTone : 0xc99b80);
      const kind = hex != null ? "glove" : m.userData.bareKind;
      if (kind !== m.userData.handKind) { m.userData.handKind = kind; drawHand(m); }
    }
  }
  CBZ.charGloves = wearGloves;
  CBZ.charSetHandPose = setBodyHandPose;

  /* ============================================================
     BODY PROFILE — the ONE place a body's proportions live.

     Before this, every dimension in makeCharacter was a `fem ? a : b`
     ternary scattered through 200 lines of geometry, which is why the
     only two bodies this game could ever build were "man" and "slightly
     smaller man". A profile is a flat record of every authored number;
     makeCharacter now READS one instead of branching. Adding a body
     (child, toddler, a heavier build later) is a table row, not new
     geometry code, and all ~15 makeCharacter call sites get it for free.

     ADOPTION IS ONE FIELD: `makeCharacter({..., age: 7})`. Omit it and
     you get the adult profile for c.build, which is byte-identical to
     the pre-profile rig for "m" (every male number below is the literal
     that used to be inline). Degrade-safe: an unknown build/age clamps
     into the table, never throws.

     WHY WOMEN DIDN'T READ AS WOMEN (owner: "women look like men with
     different colours"). The old fem path scaled EVERY box down by the
     same ~0.85: shoulders 0.85x, hips 0.857x. Shoulder:hip therefore
     stayed 1.10 — a MALE ratio — so the silhouette was a small man.
     Real anthropometry (ANSUR II): female biacromial breadth is ~0.87x
     male, but bi-iliac/hip breadth is ~0.95x — hips barely shrink. Male
     shoulder:hip runs ~1.15-1.20, female ~0.95-1.05. Fixed below: the
     shoulders keep their 0.85, the hips come back OUT (pelvisW 0.72 ->
     0.80, depth 0.43 -> 0.46), and a real WAIST box (WHR ~0.7-0.8 in
     women vs ~0.85-0.95 in men) tapers between them. Chest/hip/waist,
     not size, is what reads female at 30m.

     CHILDREN ARE NOT SCALED ADULTS. The old child (births.js/family.js)
     was `group.scale.setScalar(0.62)` — a shrunken adult, wrong in every
     ratio. Real children carry a near-adult head on a short torso and
     much shorter legs: sitting-height/stature runs 0.63 at age 2 vs 0.52
     adult, so legs are ~37% of a toddler's height and ~48% of an adult's.
     GROWTH below encodes stature, head fraction, leg share, shoulder and
     hip growth per age; every segment is derived from it.
  ============================================================ */

  // Authored (pre-humanScale) height of the reference adult male rig:
  // neck socket 1.88 + head 0.60. Every stature number below is a
  // fraction of this, so the whole table stays unit-free.
  // (2.60 since the real-proportions pass: the head is drawn at HEAD_DRAW and
  // the legs carry the difference, so a grown child must reach the same crown)
  const ADULT_TOP = 2.60;
  const WAIST_TUCK = 0.06;      // waist box tucks UP into the chest box (limb-joint trick)
  // THE ONE Z-FIGHT CLEARANCE. Minimum distance between any two parallel faces
  // of this rig that overlap and are both visible — 0.01 authored is 7mm at
  // HUMAN_SCALE 0.70, which is the clearance the shipped adult-male rig already
  // held everywhere it did NOT z-fight. Published so city/clothes.js's jacket
  // shell measures against the same number instead of typing a second one.
  const YOKE_CLEAR = 0.01;
  // THE PRONE PLANK'S OWN ANGLES. Named because physics.js has to drop the rig
  // group by exactly the amount that puts this pose's LOWEST SURFACE on the
  // floor, and it cannot solve that against literals buried in animChar — a
  // sink and a pose that disagree is a body sunk into the terrain (owner: "the
  // player [goes] a tiny bit [under ground]"). One place, both consumers.
  const PRONE_PITCH = 1.42;       // torso hinge at the hips: chest to the deck
  const PRONE_LEG_PITCH = 1.49;   // legs sweep back level (±0.03 alternation)

  /* ---- THE PRONE ARMS, SOLVED AGAINST THE FLOOR --------------------------
     OWNER, 2026-08-03: "when player lies down, right now the gun goes
     UNDERGROUND. It's dumb physics. The gun should respect the ground too."

     The gun was the SYMPTOM; the arms were the bug, and it is arithmetic, not
     taste. A limb hangs along its own -Y, so after the shoulder's own pitch
     `a` and the torso's PRONE_PITCH the segment points, in world,
         (0, -cos(a + PRONE_PITCH), -sin(a + PRONE_PITCH)).
     The shipped pose used a = -1.32 / -1.40, i.e. a + PRONE_PITCH ≈ +0.1 rad,
     which is (0, -0.995, -0.10): BOTH ARMS DRIVEN VERTICALLY DOWNWARD through
     the deck. Measured on the shipped adult male, the weapon socket sat
     **0.446 m BELOW the floor** — no direction-only muzzle solve can rescue
     that, and holsterprops.js's one honestly rotated the barrel 80° at the sky
     trying to (measured: gun 0.83 m under the surface).

     So the angles are now read off the posture a prone shooter actually
     holds, and both are solved from ONE equation instead of typed:
     let φ = a + PRONE_PITCH be the segment's world pitch, so
         a = φ − PRONE_PITCH,   world dir = (0, −cos φ, −sin φ).
       · UPPER ARM: shoulder → elbow, 30° BELOW horizontal and forward, which
         is what puts the elbow ON the deck (φ = −60°, elbow lands 0.065 m over
         the floor on the shipped body — the plant you can see).
       · FOREARM, ARMED: elbow → hand, 48° ABOVE horizontal, which carries the
         weapon socket to ≈ 0.35 m over the floor. That number is not a taste
         either: the M249's belly (ammo box under the receiver, bipod feet) is
         0.267 m below its own barrel axis at the drawn scale, so anything less
         buries the box. Every other long gun's belly is shallower, so one
         posture covers the class.
       · FOREARM, UNARMED: flat forward on the deck (φ = −90°), because empty
         hands held up at gun height read as a mime.
     The elbow value is the same subtraction one level down: e = φ2 − a − PITCH.
     Nothing here is per-weapon; the last centimetres — this gun's belly, this
     slope — are the ground-rest solve's job (CBZ.charGunRestAudit). */
  const PRONE_ARM_PITCH = -2.467;      // φ = −60°: shoulder → elbow, elbow on the deck
  const PRONE_FORE_ARMED = -1.362;     // φ2 = −138°: elbow → hand, up to the gun
  const PRONE_FORE_EMPTY = -0.524;     // φ2 = −90°: forearm flat on the ground
  const PRONE_NECK_ARMED = -1.38;      // chin off the chest, eyes over the sights
  const PRONE_NECK_EMPTY = -1.05;      // the shipped head-down crawl

  /* HOW HEAVY THE THING IN THE HANDS IS. The number is the WEAPON's
     (weapon-data.js `hold`), published onto the rig by systems/fpsmode.js
     exactly like `aimLong`; the POSE built from it is this file's. Both read 0
     for anything that declares no `hold`, so every weapon shipped before this
     is posed byte-for-byte as it was. Kept as two one-line readers so the
     three pose branches that consume them cannot drift apart. */
  function heavyHold(ch) {
    if (CBZ.CONFIG && CBZ.CONFIG.CHAR_HEAVY_CARRY === false) return 0;
    const h = ch && ch.aimHeavy;
    return h > 0 ? (h > 1 ? 1 : h) : 0;
  }
  function heavySupport(ch) {
    if (CBZ.CONFIG && CBZ.CONFIG.CHAR_HEAVY_CARRY === false) return 0;
    const s = ch && ch.aimSupport;
    return s > 0 ? (s > 0.5 ? 0.5 : s) : 0;
  }

  // A gait style is a set of MULTIPLIERS on animChar's existing literals.
  // All 1 = the motion this game has always had; nothing here adds a new
  // animation state, so a rig with no style is bit-for-bit unchanged.
  function gaitStyle(o) {
    return {
      step: 1,        // stride length (smaller -> higher cadence for the same speed)
      hipAmp: 1,      // hip swing amplitude
      knee: 1,        // knee flexion amplitude
      stanceKnee: 0,  // ADDED stance-phase knee flexion (toddlers never straighten)
      armAmp: 1,      // arm counter-swing amplitude
      sway: 1,        // lateral body sway (pelvic obliquity)
      yaw: 1,         // shoulder counter-rotation
      bob: 1,         // vertical CoM bob
      guard: 0,       // 0..1 "high guard" toddler arms (raised + out to the sides)
      ...o,
    };
  }

  const GAIT_NEUTRAL = gaitStyle({});

  function profileBase() {
    return {
      key: "m", fem: false, child: false, ageYears: null, band: "adult",
      statureMul: 1,
      // segments
      // WIDTHS. (History: 1.08 m shoulders on the box rig, 0.71 m after the
      // 2026-10-31 pass; the numbers below are the anatomy pass's.)
      // THE ANATOMY PASS (see ARM_UP): a 50 cm deltoid span over a 32 cm
      // chest (was 69 over 37), the arm pivot on the acromion (19.7 cm out,
      // was 27), an 11 cm deltoid and a 9.5 cm bicep (was 16 / 14), hips 36 cm
      // with the thighs meeting at the top (was 39.5 with a gap), and the arm
      // hangs AGAINST the ribs instead of a hand's breadth outside them. armW
      // is the arm's DEPTH; the loft is narrower across than it is deep
      // (LIMB_SHAPES.armUp), as an arm is.
      // (2026-11-22, owner: "way too thin ... google proportions of attractive
      // humans". Men rate best at a shoulder-to-waist ratio near 1.57 round the
      // tape, BMI 23-27, ~13% fat (Aberdeen 2025): a 52 cm shoulder over a 34 cm
      // chest and an 81 cm waist, an 11 cm upper arm, an 18 cm thigh. The first
      // anatomy pass was a 32 cm chest with 9.5 cm arms: a thin man.)
      legUp: LEG_UP, legLo: LEG_LO, legW: 0.258, hipX: 0.1285, shoeH: 0.20,
      armUp: ARM_UP, armLo: ARM_LO, armW: 0.205, armX: 0.283, handH: 0.20,
      pelvisW: 0.50, pelvisH: 0.19, pelvisD: 0.34,
      torsoH: 0.914, torsoW: 0.49, torsoD: 0.36,
      waistShare: 0, waistW: 0, waistD: 0,   // waistShare 0 = no waist box at all
      collarW: 0.50, collarH: 0.17, collarD: 0.37,
      headSize: 0.60, neckDrop: 0, headK: HEAD_DRAW, headX: HEAD_SX, headZ: HEAD_SZ,
      jacketW: 0.55, jacketH: 0.93, jacketD: 0.46,
      // posture
      stanceZ: 0,      // per-leg z-splay: + converges the knees (narrow step width), - splays (toddler wide base)
      // Idle arm carry, SIGNED: POSITIVE swings la (+X) outward clear of the ribs/hip
      // (ra at -X receives -armOutZ). 0.115 rad (~6.6 deg) leaves crisp natural daylight
      // beside the waist/hip without clipping the torso volume (0.05 penetrated 2.1 cm).
      armOutZ: 0.115,
      gait: GAIT_NEUTRAL,
    };
  }

  // ---- ADULT MALE: every number is the literal that used to be inline ----
  // wristW: the arm width (P.armW) whose wrist and hand these are, bone and
  // not muscle (bodyHandFit, limb): 19 cm of hand on a man, 17 on a woman
  const ADULT_M = Object.assign(profileBase(), { wristW: 0.205 });

  // ---- ADULT FEMALE -----------------------------------------------------
  /* THE ANATOMY PASS (owner 2026-11-21: "women should look more like women").
     She was a smaller man: shoulders 63 cm across against 40 cm hips (1.57 to
     1; a woman's are about 1.2 to 1), a 33 cm ribcage, arms 14 cm thick. Now
     the numbers are a woman's: shoulders 44 cm, ribcage 28, a 23.5 cm waist
     that sits high, hips 36.5 cm (waist to hip 0.67 round the tape), a slim
     arm and neck, the thighs meeting at the top. The bust, the seat and the
     small of the back are the TORSO block's (torsoSpec fem rows, featZ). */
  const ADULT_F = Object.assign(profileBase(), {
    key: "f", fem: true,
    statureMul: 0.946,                       // 1.69 m beside the male 1.79 m
    // (longer in the leg than the man for her height, a slimmer lower leg, a
    // longer neck, a head a touch narrower: the second pass, "much more real
    // and attractive")
    // (third pass, owner: "way too thin". A waist-to-hip ratio of 0.7 round
    // the tape is the figure the research keeps finding (Singh), at a healthy
    // weight, not a thin one: a 68 cm waist under a 29 cm ribcage, 100 cm
    // hips, a 19 cm thigh, a 9 cm upper arm. She was a 62 cm waist.)
    legUp: 0.585, legLo: 0.655, legW: 0.268, hipX: 0.134, shinK: 0.80, neckK: 1.12,
    // (2026-12-21, "too heavy ... athletic and toned, not broad": the upper arm
    // 18% slimmer and the shoulders 7% narrower than the pass before; her
    // forearm tapers to the same wrist and the same hand, foreW)
    armUp: 0.435, armLo: 0.54, armW: 0.143, foreW: 0.174, wristW: 0.1835, armX: 0.235,
    pelvisW: 0.50, pelvisH: 0.19, pelvisD: 0.37,
    torsoH: 0.836, torsoW: 0.412, torsoD: 0.29,
    waistShare: 0.325, waistW: 0.350, waistD: 0.262,
    collarW: 0.43, collarH: 0.16, collarD: 0.31,
    headSize: 0.55,
    jacketW: 0.472, jacketH: 0.87, jacketD: 0.39,
    // Step width: male stance sits ~12-15% of hip breadth off the midline,
    // female ~4-8% — the "walks on one line" read (Cho 2004: women walk with a
    // significantly narrower step width). stanceZ converges the knees toward
    // that line. (0.03 on a real-width pelvis: 0.055 crossed the feet.)
    stanceZ: 0.03,
    // HONEST NOTE: the folk claim that women carry a wider elbow angle does NOT
    // survive the literature — studies disagree on the direction and one
    // measured men LARGER (14.2° vs 8.2°). This number is therefore a deliberate
    // ART CHEAT, not biomechanics: a wider hip needs the hands to hang clear of
    // it, and that gap between arm and body silhouette is what reads at 30m.
    armOutZ: 0.155,
    /* GAIT (Cho 2004, Clin Biomech 19(2):145-152, 98 adults; Bruening 2015,
       Gait & Posture 41(2)). What the data actually says, which is NOT the
       folklore: cadence is essentially the SAME between sexes at preferred
       speed — women take SHORTER STRIDES, and cadence simply falls out of
       speed/stride, which is exactly how gaitPhaseDelta already works, so
       `step` alone buys the correct quicker footfall. The genuinely
       sex-inherent differences are in the joint pattern: women carry more
       PELVIC obliquity while keeping a MORE STABLE torso and head, and men
       recruit the shoulders and arms more. So sway goes UP while yaw and arm
       swing go DOWN — the earlier guess had the upper body backwards. */
    gait: gaitStyle({ step: 0.95, hipAmp: 0.94, armAmp: 0.88, sway: 1.35, yaw: 0.82 }),
  });

  // what a girl grows toward (childProfile): the measures her chart was drawn
  // on. The woman's arm and waist were slimmed after it, and that is a grown
  // figure's business: no child's body moves when it does.
  const GIRL = Object.assign({}, ADULT_F, { armW: 0.174, armX: 0.243, waistW: 0.365, waistD: 0.27 });

  /* ---- GROWTH CURVE -----------------------------------------------------
     a   age in years
     h   stature as a fraction of the adult rig (CDC/WHO growth charts,
         normalised against a 175.7cm adult male)
     hf  head as a fraction of TOTAL height. NOTE this is not the real-world
         "heads tall" figure: this rig's adult head is already 24% of its
         height (a real adult's is 13%), i.e. the avatar is stylised
         big-headed to start with. Applying the real curve on top would
         make a bobblehead, so hf moves ~55% of the way toward the real
         relative change (real head fraction rises 1.50x from adult to
         toddler; here it rises 1.28x). Direction right, stylisation kept.
     ls  legs' share of (legs + torso), from sitting-height ratio by age
     sw  shoulder width vs adult   hw  hip width vs adult
     gw  limb girth vs adult       bl  belly depth multiplier (toddler pot belly)
     nk  neck development 0..1 (a toddler has no visible neck at all)
     st  step length as a fraction of leg length vs the adult ratio
  ------------------------------------------------------------------------ */
  const GROWTH = [
    { a: 0,    h: 0.30, hf: 0.400, ls: 0.300, sw: 0.32, hw: 0.36, gw: 0.60, bl: 1.35, nk: 0.00, st: 0.55 },
    { a: 1,    h: 0.43, hf: 0.345, ls: 0.365, sw: 0.37, hw: 0.41, gw: 0.66, bl: 1.30, nk: 0.05, st: 0.62 },
    { a: 2.5,  h: 0.53, hf: 0.309, ls: 0.418, sw: 0.45, hw: 0.50, gw: 0.70, bl: 1.24, nk: 0.15, st: 0.72 },
    { a: 4,    h: 0.60, hf: 0.292, ls: 0.440, sw: 0.52, hw: 0.56, gw: 0.73, bl: 1.14, nk: 0.35, st: 0.86 },
    { a: 7,    h: 0.683, hf: 0.275, ls: 0.472, sw: 0.60, hw: 0.62, gw: 0.78, bl: 1.05, nk: 0.62, st: 0.95 },
    { a: 10,   h: 0.780, hf: 0.264, ls: 0.487, sw: 0.68, hw: 0.71, gw: 0.84, bl: 1.00, nk: 0.82, st: 0.98 },
    { a: 12,   h: 0.848, hf: 0.257, ls: 0.498, sw: 0.75, hw: 0.78, gw: 0.88, bl: 1.00, nk: 0.90, st: 1.00 },
    { a: 15,   h: 0.950, hf: 0.250, ls: 0.500, sw: 0.90, hw: 0.90, gw: 0.95, bl: 1.00, nk: 0.97, st: 1.00 },
    { a: 18,   h: 1.000, hf: 0.242, ls: 0.500, sw: 1.00, hw: 1.00, gw: 1.00, bl: 1.00, nk: 1.00, st: 1.00 },
  ];
  const CHILD_ADULT_AGE = 18;

  function growthAt(age) {
    const a = age < 0 ? 0 : age;
    let i = 0;
    while (i < GROWTH.length - 1 && GROWTH[i + 1].a <= a) i++;
    const lo = GROWTH[i], hi = GROWTH[Math.min(i + 1, GROWTH.length - 1)];
    const span = hi.a - lo.a;
    const t = span > 0.0001 ? Math.min(1, Math.max(0, (a - lo.a) / span)) : 0;
    const out = {};
    for (const k in lo) out[k] = lo[k] + (hi[k] - lo[k]) * t;
    return out;
  }

  function bandOf(age) {
    if (age == null || age >= CHILD_ADULT_AGE) return "adult";
    if (age < 1.1) return "baby";
    if (age < 4) return "toddler";
    if (age < 10) return "child";
    if (age < 13) return "preteen";
    return "teen";
  }

  /* Build a child profile at `age`, optionally blended toward an adult
     female shape. Sexual dimorphism does not exist before puberty, so a
     6-year-old girl and boy share one body — the read comes from hair and
     dress, which is exactly how it works in life. From ~11 the female
     deltas (hips, waist, narrower shoulders, Q-angle, gait) fade in. */
  // the skull's crown over the soles for a profile, authored units: the same
  // stack torsoSpec builds (hip, column, the neck showing, the head as drawn)
  function crownOf(p) {
    const nk = p.headSize > 0 ? Math.max(0, Math.min(1, 1 - p.neckDrop / (p.headSize * 0.17))) : 1;
    return p.legUp + p.legLo - 0.02 + p.torsoH * (1 + NECK_LEN * nk * (p.headK || 1) * (p.neckK || 1) / 0.95) - 0.6 * p.neckDrop + p.headSize * (p.headK || 1);
  }
  /* HOW BIG A CHILD'S HEAD IS: heads tall at an age (chin to crown into stature),
     as real children measure. (It was one share of the nominal head at every age
     until it was measured: a girl of seventeen wore a bigger head than the woman
     she becomes, six to her height.) `crown`: his height, authored units. */
  const HEADS_TALL = [[0, 4.1], [1, 4.4], [3, 5.3], [5, 5.8], [7, 6.15], [9, 6.55], [11, 6.9], [13, 7.2], [15, 7.4], [18, 7.45]];
  function headKAt(age, crown, headSize) {
    let i = 1; while (i < HEADS_TALL.length - 1 && HEADS_TALL[i][0] < age) i++;
    const a = HEADS_TALL[i - 1], b = HEADS_TALL[i];
    return crown / (headSize * lerpN(a[1], b[1], cl01((age - a[0]) / (b[0] - a[0]))));
  }
  function childProfile(build, age) {
    const G = growthAt(age);
    const fem = build === "f";
    /* NOBODY UNDER EIGHTEEN HAS ANY SHARE of the grown woman's or the grown man's figure: a girl
       and a boy of an age are one body, taller and broader in the shoulder with the years. All she
       has of the woman she will be is her HEIGHT (tall: so 17.9 and 18 stand level). */
    const fb = 0, tall = fem ? Math.min(1, Math.max(0, (age - 11) / 5)) : 0;
    const mix = (m, f) => m + (f - m) * fb;

    const total = G.h * ADULT_TOP;
    const headSize = G.hf * total;
    const neckDrop = headSize * 0.17 * (1 - G.nk);
    const stack = total - headSize;                 // feet -> neck socket
    // the adult leg grew in the real-proportions passes (LEG_UP): the share
    // ramps toward it through childhood so 17.9 and 18 are the same body
    let legLen = G.ls * (1 + 0.18 * Math.min(1, age / 18)) * stack;
    let torsoTotal = stack - legLen, headK = HEAD_DRAW;
    /* THE CROWN IS THE GROWTH CHART'S, whatever the head is drawn at. The
       split above is made on the nominal head; the head is DRAWN smaller
       (headKAt) and the neck shows, so legs and torso are scaled together until the
       crown (torsoSpec's own stack, crownOf) lands on G.h of the adult this
       child is growing into: a girl's blends to the woman's stature with her
       shape, so 17.9 and 18 are the same height. */
    {
      const adult = crownOf(ADULT_M) * (1 + (GIRL.statureMul - 1) * tall);
      headK = headKAt(age, G.h * adult, headSize);
      const neckUp = 1 + NECK_LEN * G.nk * headK * (1 + (GIRL.neckK - 1) * tall) / 0.95;
      const f = (G.h * adult + 0.02 - headSize * headK + 0.6 * neckDrop) / (legLen + torsoTotal * neckUp);
      legLen *= f; torsoTotal *= f;
    }

    const p = profileBase();
    p.key = "c" + (Math.round(age * 10) / 10);
    p.child = true; p.fem = fem; p.ageYears = age; p.band = bandOf(age);
    p.statureMul = G.h;

    p.legUp = legLen * LEG_UP / (LEG_UP + LEG_LO); p.legLo = legLen - p.legUp;
    p.legW = mix(ADULT_M.legW, GIRL.legW) * G.gw;
    p.hipX = mix(ADULT_M.hipX, GIRL.hipX) * G.hw;
    p.shoeH = 0.20 * (0.55 + 0.45 * G.h);           // feet shrink slower than legs

    const armLen = mix(ADULT_M.armUp + ADULT_M.armLo, GIRL.armUp + GIRL.armLo) * (0.40 + 0.60 * G.h) * (0.55 + 0.45 * G.ls / 0.5);
    p.armUp = armLen * ARM_UP / (ARM_UP + ARM_LO); p.armLo = armLen - p.armUp;
    p.armW = mix(ADULT_M.armW, GIRL.armW) * G.gw;
    p.armX = mix(ADULT_M.armX, GIRL.armX) * G.sw;
    p.handH = 0.20 * (0.60 + 0.40 * G.h);

    p.pelvisW = mix(ADULT_M.pelvisW, GIRL.pelvisW) * G.hw;
    p.pelvisH = 0.20 * (0.45 + 0.55 * G.h);
    p.pelvisD = mix(ADULT_M.pelvisD, GIRL.pelvisD) * G.hw * (0.85 + 0.15 * G.bl);

    p.torsoW = mix(ADULT_M.torsoW, GIRL.torsoW) * G.sw;
    p.torsoD = mix(ADULT_M.torsoD, GIRL.torsoD) * G.gw * (0.55 + 0.45 * G.bl);
    // Every child gets a waist box: on a toddler it is the pot belly (wider
    // and much deeper than the chest), on a pre-teen it is the beginning of
    // a real waist. Same two boxes either way — the numbers do the work.
    /* The waist box has to LAND on the adult it is growing into, or a 16-year-
       old boy keeps a pot belly (the child waist is authored WIDER than the
       chest — that is the toddler belly — and adult males have no waist box at
       all). So the childhood share fades into whichever adult this body is
       becoming across roughly 10 -> 18: zero for a man, 0.325 for a woman. */
    const childWaist = 0.30 + 0.14 * Math.max(0, Math.min(1, (5 - age) / 5));
    const adultWaist = fb * GIRL.waistShare;          // male adult carries none
    const grown = Math.max(0, Math.min(1, (age - 10) / 8));
    p.waistShare = childWaist + (adultWaist - childWaist) * grown;
    // torsoH is the WHOLE hip→neck column (chest + waist), exactly as it is for
    // the adults above; waistShare then splits it. Keeping one meaning for the
    // field is what lets makeCharacter run a single un-branched stacking pass.
    p.torsoH = torsoTotal;
    p.waistW = p.torsoW * mix(1.02, GIRL.waistW / GIRL.torsoW) * (0.90 + 0.10 * G.bl);
    p.waistD = p.torsoD * (0.86 + 0.30 * (G.bl - 1)) * mix(1.10, GIRL.waistD / GIRL.torsoD / 0.86);

    p.collarW = mix(ADULT_M.collarW, GIRL.collarW) * G.sw;
    p.collarH = 0.18 * (0.5 + 0.5 * G.h);
    p.collarD = mix(ADULT_M.collarD, GIRL.collarD) * G.gw;

    p.headSize = headSize;
    // A young child has no neck: the head sits straight on the shoulders.
    p.neckDrop = neckDrop;
    p.headK = headK;
    // ...and a rounder head: the skull narrows to the adult's through childhood
    // (in step with headForm: the lids are built for the form's)
    if (age < 12) { p.headX = HEAD_SX_C; p.headZ = 0.94; }
    else if (fem) p.headX = HEAD_SX;
    p.neckK = 1 + (GIRL.neckK - 1) * tall;
    p.shinK = 0.9 + (GIRL.shinK - 0.9) * fb;

    p.jacketW = p.torsoW + 0.06; p.jacketD = p.torsoD + 0.10;
    p.jacketH = torsoTotal * 1.05;

    // Toddlers walk with a wide base of support that narrows to an adult
    // line by ~3 yrs; the female knee-converge fades in with the hips.
    const splay = -0.13 * Math.max(0, Math.min(1, (3.2 - age) / 2.4));
    p.stanceZ = splay + GIRL.stanceZ * fb;
    // Small children carry the arms visibly away from the body (the tail end of
    // the toddler high guard); gait.guard below owns the full raised pose.
    p.armOutZ = mix(ADULT_M.armOutZ, GIRL.armOutZ) + 0.16 * Math.max(0, Math.min(1, (4 - age) / 3));

    // GAIT (Sutherland 1980, "The Development of Mature Gait"): cadence runs
    // ~175 steps/min in a new walker vs ~115 adult, step length is only
    // ~30-35% of leg length at gait onset vs ~48% adult, new walkers never
    // extend the knee through stance, reciprocal arm swing does not appear
    // until ~18 months (before that the arms ride in "high guard"), and
    // trunk sway is pronounced and damps out over the first year of walking.
    // Gait is visually adult-like by ~4 and fully mature by ~7.
    const young = Math.max(0, Math.min(1, (4.5 - age) / 3.5));   // 1 at ~1yr, 0 by 4.5
    const legMul = (p.legUp + p.legLo) / (LEG_UP + LEG_LO);
    p.gait = gaitStyle({
      step: legMul * G.st,
      hipAmp: 1 - 0.18 * young,
      knee: 1 - 0.25 * young,
      stanceKnee: 0.22 * young,
      // fb terms track ADULT_F's corrected direction: as the female shape
      // fades in, arm swing and shoulder counter-rotation go DOWN and pelvic
      // sway goes UP (see the ADULT_F gait note).
      armAmp: (1 - 0.62 * young) * (1 - 0.12 * fb),
      sway: 1 + 0.55 * young + 0.35 * fb,
      yaw: (1 - 0.5 * young) * (1 - 0.18 * fb),
      bob: 1 + 0.25 * young,
      guard: Math.max(0, Math.min(1, (2.0 - age) / 1.2)),
    });
    return p;
  }

  /* ---- PHYSIQUE: a body type is PROPORTIONS, not a scale ------------------
     Owner: body types vary (slim, average, heavy, muscular). Every row is a set
     of multipliers on the profile's own segment numbers plus the shape weights
     the TORSO block reads (pecs, bust, belly, shoulder blades, spine). The arm
     pivot moves out with a wider chest (ax) so a heavy man's arms hang beside
     his ribs instead of inside them. "average" is the identity, and is the SAME
     profile object as before this table existed. */
  /* THE ANATOMY PASS: a body type is in the LIMBS too (aw / lw were 1 for
     everyone: a heavy man and a slim one wore the same arms and legs). The
     arm pivot and the hip joint are no longer typed offsets: they move out by
     what the chest and the thigh actually grew (applyPhysique), so the arm
     still hangs against the ribs and the thighs still meet. ax / hx are what
     is left over: a little extra spread. */
  /* A SPECTRUM (owner 2026-11-22: "make scale so some can be much taller and
     bigger arms or fatter etc in a spectrum", every game, the jail included).
     Eight builds instead of four, from thin to very fat and from lean to very
     big, plus a HEIGHT per person (statureOf: one scale on the model node, so
     it costs the crowd nothing). Builds are a finite list on purpose: a body
     shape is a shared geometry (one chest per build per sex), and a
     continuous slider would be a geometry per person. */
  const PHYSIQUE = {
    average:  { tw: 1, td: 1, pw: 1, pd: 1, aw: 1, lw: 1, ax: 0, hx: 0, waist: 0.88, pec: 1, bust: 1, belly: 0.15, scap: 1, spine: 1, soft: 0, def: 0.5, lat: 0.35, trap: 0.25, fat: 0.12, mus: 0.35 },
    slim:     { tw: 0.93, td: 0.90, pw: 0.96, pd: 0.93, aw: 0.88, lw: 0.90, ax: 0, hx: 0, waist: 0.86, pec: 0.5, bust: 0.8, belly: 0, scap: 1.35, spine: 1.15, soft: 0, def: 0.5, lat: 0.1, trap: 0.0, fat: 0, mus: 0.1 },
    athletic: { tw: 1.03, td: 1.00, pw: 0.98, pd: 1.00, aw: 1.07, lw: 1.04, ax: 0.003, hx: 0, waist: 0.82, pec: 1.3, bust: 0.95, belly: 0, scap: 1.2, spine: 1.3, soft: 0, def: 0.85, lat: 0.8, trap: 0.55, fat: 0.03, mus: 0.65 },
    muscular: { tw: 1.08, td: 1.08, pw: 1.00, pd: 1.02, aw: 1.18, lw: 1.10, ax: 0.004, hx: 0, waist: 0.82, pec: 1.7, bust: 0.95, belly: 0, scap: 1.3, spine: 1.4, soft: 0, def: 1.0, lat: 1.0, trap: 0.9, fat: 0, mus: 1 },
    big:      { tw: 1.17, td: 1.16, pw: 1.06, pd: 1.08, aw: 1.38, lw: 1.20, ax: 0.006, hx: 0.002, waist: 0.88, pec: 2.0, bust: 1.0, belly: 0.2, scap: 1.2, spine: 1.2, soft: 0, def: 0.85, lat: 0.9, trap: 1.0, fat: 0.15, mus: 0.95 },
    stocky:   { tw: 1.08, td: 1.12, pw: 1.06, pd: 1.08, aw: 1.12, lw: 1.12, ax: 0.004, hx: 0.002, waist: 1.00, pec: 0.9, bust: 1.1, belly: 0.6, scap: 0.6, spine: 0.6, soft: 1, def: 0.22, lat: 0.2, trap: 0.5, fat: 0.45, mus: 0.45 },
    heavy:    { tw: 1.12, td: 1.20, pw: 1.10, pd: 1.14, aw: 1.16, lw: 1.16, ax: 0.004, hx: 0.004, waist: 1.08, pec: 0.7, bust: 1.25, belly: 1, scap: 0.3, spine: 0.35, soft: 1, def: 0.06, lat: 0, trap: 0.3, fat: 0.75, mus: 0.2 },
    obese:    { tw: 1.22, td: 1.38, pw: 1.20, pd: 1.26, aw: 1.28, lw: 1.28, ax: 0.006, hx: 0.006, waist: 1.20, pec: 0.6, bust: 1.4, belly: 1.6, scap: 0.1, spine: 0.1, soft: 1, def: 0.0, lat: 0, trap: 0.2, fat: 1.15, mus: 0.1 },
  };
  // what a build is on somebody grown, where that is more than the table (which a child's share is taken from)
  const GROWN_BUILD = {
    slim: { tw: 0.91, td: 0.88, aw: 0.86, lw: 0.88, waist: 0.84, pec: 0.35, lat: 0, mus: 0.05 },
    athletic: { tw: 1.045, td: 1.03, aw: 1.09, lw: 1.05, waist: 0.80, pec: 1.45, lat: 1.1, trap: 0.6, mus: 0.7 },
    muscular: { tw: 1.10, td: 1.11, aw: 1.24, lw: 1.14, waist: 0.78, pec: 2.1, lat: 1.6, trap: 1.05 },
    big: { pec: 2.2, lat: 1.5, trap: 1.15 },
    heavy: { fat: 0.92 }, obese: { fat: 1.3 },
  };
  for (const k in PHYSIQUE) GROWN_BUILD[k] = Object.assign({}, PHYSIQUE[k], GROWN_BUILD[k]);
  const PHYSIQUE_IDS = ["average", "slim", "athletic", "muscular", "big", "stocky", "heavy", "obese"];
  function applyPhysique(P0, ph) {
    const M = (P0.child ? PHYSIQUE : GROWN_BUILD)[ph];
    // before puberty a body type is half as pronounced, and a child is never "muscular"
    const s = !P0.child ? 1 : ((ph === "muscular" || ph === "big" || ph === "athletic") ? 0 : (P0.ageYears < 13 ? 0.5 : 0.8));
    const m = (k) => 1 + (M[k] - 1) * s;
    const p = { ...P0, key: P0.key + "~" + ph, physique: ph };           // (spread, not Object.assign onto {}: forty fields added one by one make a slow record, and every step reads it)
    const jw = P0.jacketW - P0.torsoW, jd = P0.jacketD - P0.torsoD;
    p.torsoD = P0.torsoD * m("td");
    if (P0.waistShare > 0) { p.waistW = P0.waistW * m("tw") * (1 + (M.waist / PHYSIQUE.average.waist - 1) * s); p.waistD = P0.waistD * m("td") * (1 + 0.22 * M.belly * M.soft * s); }
    p.pelvisW = P0.pelvisW * m("pw"); p.pelvisD = P0.pelvisD * m("pd");
    // (a woman who trains gets the tone, limbDef, and about half the bulk; what
    // a heavy one carries is on her hips more than her arms)
    const g = !P0.fem || P0.child ? 1 : M.def > 0.8 ? 0.5 : 0.7, aw = 1 + (m("aw") - 1) * g;
    p.torsoW = P0.torsoW * (1 + (m("tw") - 1) * (g < 0.6 ? g : 1));
    p.armW = P0.armW * aw; if (P0.foreW) p.foreW = P0.foreW * aw;
    // bone grows a quarter of what the muscle on it does, a third of the fat
    if (P0.wristW) p.wristW = P0.wristW * (1 + (aw - 1) * (M.soft ? 0.35 : 0.25));
    p.legW = P0.legW * m("lw");
    // the arm rides the chest wall and the thigh the midline: each joint moves
    // out by what the part beside it grew
    p.armX = P0.armX + 0.85 * (p.torsoW - P0.torsoW) / 2 + 0.5 * (p.armW - P0.armW) / 2 + M.ax * s + (g < 1 && M.soft ? 0.009 : 0);
    p.hipX = P0.hipX + (p.legW - P0.legW) / 2 + M.hx * s;
    p.collarW = P0.collarW * m("tw"); p.collarD = P0.collarD * m("td");
    p.jacketW = p.torsoW + jw; p.jacketD = p.torsoD + jd;
    return p;
  }

  const profileCache = Object.create(null);
  // CBZ.charProfile(build, age, physique) — the public read. Cached: the crowd
  // asks this per body, and a profile is pure data derived from three values.
  function charProfile(build, age, physique) {
    const b = build === "f" ? "f" : "m";
    let a = (age == null || !isFinite(age)) ? null : +age;
    if (a != null) {
      a = Math.max(0, Math.min(40, a));
      if (a >= CHILD_ADULT_AGE) a = null;
      else a = Math.round(a * 4) / 4;              // quantised: 160 possible child bodies, not infinite
    }
    const ph = PHYSIQUE[physique] && physique !== "average" ? physique : null;
    const key = b + "|" + (a == null ? "A" : a) + (ph ? "|" + ph : "");
    let p = profileCache[key];
    if (p) return p;
    p = a == null ? (b === "f" ? ADULT_F : ADULT_M) : childProfile(b, a);
    if (ph) p = applyPhysique(p, ph);
    profileCache[key] = p;
    return p;
  }
  // c.physique wins; otherwise a stable pick off the look (skin x hair), so a
  // crowd varies and the same person is always the same shape.
  // what else tells two people apart, for the body's own draw (pure: the same person is always the same body)
  function bodySalt(c) {
    const str = (c.hairStyle || "") + "|" + (c.beard || "") + "|" + (c.heritage || "");
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return h ^ ((c.eye | 0) * 7) ^ ((c.face | 0) << 9) ^ (c.bodySeed | 0);
  }
  function physiqueOf(c) {
    if (c.physique && PHYSIQUE[c.physique]) return c.physique;
    if (c.age != null && c.age < 16) return "average";       // a child is a child; the look carries it
    const h = hashN((c.skin != null ? c.skin : 0xc99b80) ^ 0x2f6b1d3 ^ bodySalt(c), (c.hair != null ? c.hair : 0x4a3526) + (c.build === "f" ? 7 : 0)) % 100;
    return h < 30 ? "average" : h < 44 ? "slim" : h < 58 ? "athletic" : h < 68 ? "muscular" : h < 72 ? "big" : h < 84 ? "stocky" : h < 95 ? "heavy" : "obese";
  }
  /* HEIGHT, per person: c.stature (1 = the profile's own height) or a draw off
     the look, humped round the middle: most people within a few centimetres
     of average, a few short, a few tall (a man 1.66 to 1.93 m). The player is
     built at 1 (entities/player.js): the cameras are set for that. */
  function statureOf(c) {
    if (c.stature > 0) return Math.max(0.85, Math.min(1.2, +c.stature));
    if (c.age != null && c.age < 18) return 1;
    const h = hashN((c.skin != null ? c.skin : 0xc99b80) ^ 0x51d7a3 ^ bodySalt(c), (c.hair != null ? c.hair : 0x4a3526) + 0x1b3) >>> 0;
    const bell = ((h & 255) + ((h >> 8) & 255) + ((h >> 16) & 255)) / 765;
    return 0.93 + 0.15 * bell;
  }

  /* ============================================================
     SHAPED PARTS — A PERSON, NOT A STACK OF CUBES.

     The head was a 0.60 cube with four flat boxes on the front (two 0.13 x
     0.16 black blocks for eyes, a brow bar, a mouth bar), no nose, no ears, no
     jaw, no neck — the chin sat straight on the shoulder yoke. The feet were a
     box cap. Hair was a stack of hard boxes around the cube. At street distance
     that is a robot; up close it is a robot with no face.

     What replaces it, and what it costs:
       · HEAD — see THE HEAD below: one measured surface, skin from the scalp to
         the collarbones, his own from near by, one of a crowd's from farther
         off. ONE mesh in the shared tint of his skin (CBZ.tintOf: reactions.js,
         gore.js and crowd.js recolour it through paintMesh). Its UVs ARE the
         heritage.js ink atlas (front / side / back columns, the neck at the
         bottom of it): an inked head only gets a `map`.
       · EYES, BROWS, LASHES, TEETH — meshes of their own on a near face only.
       · HAIR — every piece is a ROUNDED box now (one merged shell as before),
         with fringes, a tapered ponytail, a round bun, and three heritage
         textures: afro, curly, locs.
       · BEARDS — one merged mesh per style, laid on the jaw and the lip, in the hair's material.
       · SHOES — one shared unit shoe (sole, heel, a toe that drops and
         narrows), scaled per body. Same slot, same colour, same planted sole.

     Face meshes per body: near, 2 balls, brows and lashes (and the teeth while the
     mouth is open); in a crowd one small mesh for the eyes; far, none.
     All but a near face is cached and shared (see SHAPE).
  ============================================================ */
  const SHAPE = Object.create(null);
  /* A BODY BEGUN, AND GIVEN UP AT THE FIRST THING THAT IS NOT THERE YET (CBZ.characterTry, below). The first of a kind of face, of
     hair, of a cut of coat is cut from nothing, five to twenty milliseconds each, and a new man wanted three or four of them in one step.
     While ASK is set, the first heavy one that is missing is thrown instead of cut: whoever asked cuts it between two steps and
     begins again. Nothing of a body given up stays anywhere: it is counted and listed only when it is whole. */
  let ASK = null; const HEAVY = /^(head|hair|hairU|beard)\|/;
  function wantFirst(f) { ASK.f = f; throw ASK; }
  // (the parts of a near face, his spectacles, what a strap does to a beard, a hat and the hair pressed under it are asked for one at a
  // time as well, by whoever asks for anything: a man given a cowboy hat had it cut and his hair laid under it in the one step he was dressed in, 40 to 140 ms.
  // steps: a generator of the same, where it is long)
  CBZ.cutFirst = function (f, steps) { if (!ASK) return; if (steps) f.steps = steps; wantFirst(f); };
  CBZ.cutAsked = () => !!ASK;
  // make(): a generator that gives back at once what is on its shelf, and else pauses before it cuts it. -> the thing, whole; whoever
  // is dressing somebody in pieces is given the generator to go through between his steps instead (own: his alone, on no shelf)
  CBZ.cutWhole = function (make, own) {
    const it = make(); let r = it.next(); if (r.done) return r.value;
    if (!own) CBZ.cutFirst(() => CBZ.cutWhole(make), make);
    while (!r.done) r = it.next(); return r.value;
  };
  function shared(key, build) {
    let g = SHAPE[key];
    if (!g && ASK && HEAVY.test(key)) wantFirst(function () { shared(key, build); });
    if (!g) { g = build(); g._shared = true; SHAPE[key] = g; }
    g._cbzWornAt = performance.now();      // (asked for is as good as worn: what was cut for somebody lay unworn till all the rest of him was there, and was forgotten first: geoForget)
    return g;
  }
  // sm01 (smoothstep) is the hoisted one the swim pose uses, further down.
  const cl01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
  const lerpN = (a, b, t) => a + (b - a) * t;

  /* rbox(w, h, d, r, n, flatBottom) — a rounded box as an indexed
     BufferGeometry (a segmented BoxGeometry whose outer grid row is pushed out
     onto the rounding, so every edge arc actually has vertices on it). n is a
     segment count or [nx, ny, nz]; r is clamped per axis, so r >= half an axis
     turns that axis elliptical (n=2 with r at the half extents is a ball).
     Returns positions only reshaped: its normals are still the BoxGeometry's
     per-face normals (callers read them to pick an atlas column), and
     finishGeo() recomputes smooth ones after any further sculpting. */
  function rbox(w, h, d, r, n, flatBottom, rs) {
    const ns = Array.isArray(n) ? n : [n || 4, n || 4, n || 4];
    const g = new THREE.BoxGeometry(2, 2, 2, ns[0], ns[1], ns[2]);
    const half = [w / 2, h / 2, d / 2];
    const rad = [Math.min(r, half[0]), Math.min(r, half[1]), Math.min(r, half[2])];
    const core = [half[0] - rad[0], half[1] - rad[1], half[2] - rad[2]];
    // rs: rounding segments per side per axis (default 1 for k<=4, else 2) —
    // the near head spends more of its grid on the rounding so the eye socket
    // at the skull's front corner has vertices to carve.
    const fi = ns.map((k, i) => Math.max(0, 1 - 2 * (rs ? rs[i] : (k <= 4 ? 1 : 2)) / k));
    const pos = g.attributes.position;
    const p = [0, 0, 0], q = [0, 0, 0];
    for (let i = 0; i < pos.count; i++) {
      const c = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      for (let a = 0; a < 3; a++) {
        const ac = Math.abs(c[a]), s = c[a] < 0 ? -1 : 1;
        if (flatBottom && a === 1 && c[a] < 0) { p[a] = c[a] * half[a]; q[a] = p[a]; continue; }
        const v = ac <= fi[a] ? (fi[a] > 0 ? ac / fi[a] * core[a] : 0) : core[a] + (ac - fi[a]) / (1 - fi[a]) * rad[a];
        p[a] = s * v;
        q[a] = Math.max(-core[a], Math.min(core[a], p[a]));
      }
      let e = 0;
      for (let a = 0; a < 3; a++) if (rad[a] > 1e-9) { const t = (p[a] - q[a]) / rad[a]; e += t * t; }
      e = Math.sqrt(e);
      if (e > 1e-9) for (let a = 0; a < 3; a++) p[a] = q[a] + (p[a] - q[a]) / e;
      pos.setXYZ(i, p[0], p[1], p[2]);
    }
    return g;
  }
  // per-vertex reshape: fn(v) mutates v = {x, y, z} in place
  const _sv = { x: 0, y: 0, z: 0 };
  function sculpt(g, fn) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      _sv.x = pos.getX(i); _sv.y = pos.getY(i); _sv.z = pos.getZ(i);
      fn(_sv);
      pos.setXYZ(i, _sv.x, _sv.y, _sv.z);
    }
    return g;
  }
  /* Smooth normals ACROSS the box's per-face vertex seams (area-weighted,
     welded by position), leaving the seams themselves in place so the atlas
     UVs stay per face. A plain computeVertexNormals would crease every rounded
     edge down its middle. */
  function plain3(at) {
    if (at.itemSize === 3 && !at.isInterleavedBufferAttribute && !at.normalized && at.array && at.array.length >= at.count * 3) return at.array;
    const A = new Float32Array(at.count * 3); for (let i = 0; i < at.count; i++) { A[i * 3] = at.getX(i); A[i * 3 + 1] = at.getY(i); A[i * 3 + 2] = at.getZ(i); } return A;
  }
  /* WHICH CORNERS ARE THE SAME POINT (to 1/20000): key[i] = the number of the point corner i
     sits on, in the order the points are met; returns how many there are. It wrote a
     string a corner ("123,-45,678") and there were two of these to every part of every
     body baked: a fifth of the 15 to 30 ms a man's new coat cost in one step (phone
     profile, 2026-12-22). The same three whole numbers, as one. */
  function weld(P, n, key) {
    const map = new Map();
    for (let i = 0; i < n; i++) {
      const x = Math.round(P[i * 3] * 2e4), y = Math.round(P[i * 3 + 1] * 2e4), z = Math.round(P[i * 3 + 2] * 2e4);
      const k = x > -65536 && x < 65536 && y > -65536 && y < 65536 && z > -65536 && z < 65536 ? ((x + 65536) * 131072 + y + 65536) * 131072 + z + 65536 : x + "," + y + "," + z;
      let id = map.get(k);
      if (id === undefined) { id = map.size; map.set(k, id); }
      key[i] = id;
    }
    return map.size;
  }
  function finishGeo(g) {
    const pos = g.attributes.position, idx = g.index ? g.index.array : null, n = pos.count, P = plain3(pos);
    const key = new Int32Array(n), m = weld(P, n, key), acc = new Float64Array(m * 3);
    const tri = idx ? g.index.count : n;
    for (let t = 0; t < tri; t += 3) {
      const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
      const vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      let o = key[a] * 3; acc[o] += fx; acc[o + 1] += fy; acc[o + 2] += fz;
      o = key[b] * 3; acc[o] += fx; acc[o + 1] += fy; acc[o + 2] += fz;
      o = key[c] * 3; acc[o] += fx; acc[o + 1] += fy; acc[o + 2] += fz;
    }
    const nrm = g.attributes.normal;
    for (let i = 0; i < n; i++) {
      const o = key[i] * 3, x = acc[o], y = acc[o + 1], z = acc[o + 2];
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      nrm.setXYZ(i, x / l, y / l, z / l);
    }
    nrm.needsUpdate = true; pos.needsUpdate = true;
    return g;
  }
  /* THE SURFACE RECORD (world/materials.js SKIN AND CLOTH HAVE A SURFACE):
     bodyFx = [crease, blush, fold, 128 + 63 x gloss] as bytes. The crease is MEASURED off
     the shape: how far a vertex's neighbours stand over its tangent plane,
     smoothed once — so every groove a loft, a skull or a head of hair has
     shades itself. gain scales it; fn(i, x, y, z, out) adds what a
     neighbourhood cannot see (the armpit, under the jaw) and the blush. */
  const _fx = [0, 0, 0, 0];
  function bakeFx(g, gain, fn) {
    const pos = g.attributes.position, idx = g.index ? g.index.array : null, n = pos.count, P = plain3(pos), N = plain3(g.attributes.normal), key = new Int32Array(n);
    const m = weld(P, n, key), A = new Float32Array(m), W = new Float32Array(m), tri = idx ? g.index.count : n;
    const edge = function (a, b) {
      const a3 = a * 3, b3 = b * 3, ka = key[a], kb = key[b], dx = P[b3] - P[a3], dy = P[b3 + 1] - P[a3 + 1], dz = P[b3 + 2] - P[a3 + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l < 1e-7) return;
      A[ka] += (dx * N[a3] + dy * N[a3 + 1] + dz * N[a3 + 2]) / l; W[ka]++;
      A[kb] -= (dx * N[b3] + dy * N[b3 + 1] + dz * N[b3 + 2]) / l; W[kb]++;
    };
    for (let t = 0; t < tri; t += 3) { const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2; edge(a, b); edge(b, c); edge(c, a); }
    for (let i = 0; i < m; i++) A[i] = W[i] ? A[i] / W[i] : 0;
    const B = new Float32Array(m), C = new Float32Array(m), near = function (a, b) { const ka = key[a], kb = key[b]; B[ka] += A[kb]; C[ka]++; B[kb] += A[ka]; C[kb]++; };
    for (let t = 0; t < tri; t += 3) { const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2; near(a, b); near(b, c); near(c, a); }
    const D = new Uint8Array(n * 4), by = (v) => Math.round(255 * (v < 0 ? 0 : v > 1 ? 1 : v));
    for (let i = 0; i < n; i++) {
      const k = key[i], c = 0.55 * A[k] + 0.45 * (C[k] ? B[k] / C[k] : 0);
      _fx[0] = Math.max(0, c - 0.012) * (gain || 0); _fx[1] = _fx[2] = _fx[3] = 0;
      if (_fx[0] > 0.8) _fx[0] = 0.8;
      if (fn) fn(i, pos.getX(i), pos.getY(i), pos.getZ(i), _fx);
      D[i * 4] = by(_fx[0]); D[i * 4 + 1] = by(_fx[1]); D[i * 4 + 2] = by(_fx[2]); D[i * 4 + 3] = 128 + Math.round(63 * Math.max(0, Math.min(1, _fx[3])));
    }
    g.setAttribute("bodyFx", new THREE.BufferAttribute(D, 4, true));
    return g;
  }

  /* ---- THE HEAD ATLAS ----------------------------------------------------
     heritage.js paints head ink into a 128x64 canvas: front [0,64), side
     [64,96) (both sides run front -> back), back [96,128). Atlas y 0 is the
     crown; the HEAD's surface fills y [0, headV] (chin at headV) and the NECK
     fills [headV, 1], so throat script lands on the throat instead of across
     the chin. The crown, the ears and the inside of the mouth read one plain
     texel. heritage.js reads this record (CBZ.human.headAtlas) to place its
     marks; entities/faces.js lays the head's corners out on it. */
  const HEAD_ATLAS = { W: 128, H: 64, front: [0, 64], side: [64, 96], back: [96, 128], headV: 0.80,
    // face-space y (0 chin .. 0.60 crown) -> atlas y
    faceY: function (y) { return (1 - y / 0.60) * 0.80; } };

  /* ==== THE HEAD (2026-12-27, owner: "make the characters of each race look
     much much realer", "head shape hair and hats and sunglasses should be looked
     into as well") =========================================================
     It was a stack of egg-shaped sections with a face pushed out of the front of
     it, the same skull for all sixteen heritages, a tube for a neck and lips,
     lids, brows and nose of their own laid on top. It is a measured head now,
     one surface from the scalp to the collarbones with the lids, the nostrils,
     the lips and the ears in it, and everybody has a face of his own:
     entities/faces.js says how, tools/face/build.mjs where the shapes come from.
     This file says who wears which, and when.
       A FACE is a number (R.id, faceIdOf): form, heritage, brother or sister,
       weight, years, paint. NEAR it is his own and moves; MIDDLE it is one of a
       couple of dozen heads a crowd shares; FAR one of six.
     FORMS (HEAD_FORMS): m a man's, f a woman's, t twelve to seventeen, c a
     child's. The scalp, the ears and the neck are the form's, the same on
     everyone, so hair, hats and collars are made for a form and fit all of it:
       face, plain   the head as a solid, with its features and without
       sdf, lev      the same as a distance (entities/headwear.js fits hats to it)
       neck          the column's half width at the top and at the base; column
                     its half width, half depth and middle at the base
     Head units: x across, u 0 the chin .. 0.60 the crown, z forward. */
  const FC = CBZ.faces, FD = FC.D, HEAD_FORMS = {}, lerp1 = FC.lerp;
  const headUnit = (id, column) => { const F = { id, neck: [column[0] * 0.90, column[0]], column, ear: 1 }; for (const k of ["face", "plain"]) Object.defineProperty(F, k, { configurable: true, get() { const v = FC.solid(id)[k]; Object.defineProperty(F, k, { value: v }); return v; } }); return F; };
  for (const f of ["m", "f", "t", "c"]) HEAD_FORMS[f] = headUnit(f, FD.column[f]);
  // a small head's hair is fitted to the head that holds both young forms
  const HEAD_KID = headUnit("kid", FD.column.c);
  // how high the skull's underside stands at depth z: the chin's edge at the
  // front, the angle of the jaw under the ear, the nape behind
  function jawLift(z) { return 0.070 * sm01((0.21 - z) / 0.24) + 0.080 * sm01((-0.03 - z) / 0.19); }
  /* The skull's level set: < 0 inside, 0 on the skin, smooth all round. face: 1
     = with the face on it, nose and lips and all (what brows and beards lie on),
     0 = the plain skull. The gradient near the skin is about 3.6 a unit. */
  const skullG = (F, x, u, z, face) => FC.level(face ? F.face : F.plain, x, u, z);
  function skullIn(F, x, u, z, face) { return !(x > 0.32 || x < -0.32 || z < -0.36 || z > 0.42 || u <= -0.03 || u >= 0.62) && FC.level(face ? F.face : F.plain, x, u, z) < 0; }
  // the ray's stations, added up as the walks out along it always added them
  const walkOf = (t0, step, end) => { const W = []; for (let t = t0; t <= end; t += step) W.push(t); return new Float64Array(W); };
  const WALK_FACE = walkOf(0.05, 0.05, 0.70), WALK_HAIR = walkOf(0.01, 0.01, 0.76);
  // the first of them worth asking from outside: past it the ray has left the box a head and its ears lie in
  function walkFrom(W, x, y, z, dx, dy, dz) {
    let t = W[W.length - 1];
    if (dx) t = Math.min(t, ((dx > 0 ? 0.45 : -0.45) - x) / dx);
    if (dy) t = Math.min(t, ((dy > 0 ? 0.63 : -0.04) - y) / dy);
    if (dz) t = Math.min(t, ((dz > 0 ? 0.45 : -0.45) - z) / dz);
    return Math.min(W.length - 1, Math.max(0, Math.ceil(t / W[0])));
  }
  // (12 to 17 wear a face of their own, between the child's and the grown one:
  // no brow ridge or cut jaw on a boy, no lash line or painted lip on a girl)
  function headForm(P) { return P.child ? (P.ageYears == null || P.ageYears < 12 ? "c" : "t") : (P.fem ? "f" : "m"); }
  // a solid as a (first-order) signed distance
  function solidSdf(T, x, u, z) {
    const e = 0.004, g = FC.level(T, x, u, z), gx = FC.level(T, x + e, u, z) - g, gy = FC.level(T, x, u + e, z) - g, gz = FC.level(T, x, u, z + e) - g;
    return g * e / Math.max(e * 1.2, Math.sqrt(gx * gx + gy * gy + gz * gz));
  }
  for (const fk in HEAD_FORMS) { const F = HEAD_FORMS[fk]; F.sdf = (x, u, z) => solidSdf(F.face, x, u, z); F.lev = (x, u, z) => FC.level(F.face, x, u, z); }
  // where a ray from o (inside the head) along unit d leaves it: writes the
  // surface point and its outward normal into out = {p:[3], n:[3]}
  function solidHit(T, o, d, out) {
    const ox = o[0], oy = o[1], oz = o[2], dx = d[0], dy = d[1], dz = d[2], at = (t) => FC.level(T, ox + dx * t, oy + dy * t, oz + dz * t);
    let last = 0;                                            // (the last station still inside: from the outside in, the first)
    for (let k = walkFrom(WALK_FACE, ox, oy, oz, dx, dy, dz); k >= 0; k--) if (at(WALK_FACE[k]) < 0) { last = WALK_FACE[k]; break; }
    let lo = last, hi = last + 0.05;
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (at(m) < 0) lo = m; else hi = m; }
    const t = (lo + hi) / 2, p = out.p, n = out.n, e = 0.003;
    p[0] = ox + dx * t; p[1] = oy + dy * t; p[2] = oz + dz * t;
    n[0] = FC.level(T, p[0] + e, p[1], p[2]) - FC.level(T, p[0] - e, p[1], p[2]);
    n[1] = FC.level(T, p[0], p[1] + e, p[2]) - FC.level(T, p[0], p[1] - e, p[2]);
    n[2] = FC.level(T, p[0], p[1], p[2] + e) - FC.level(T, p[0], p[1], p[2] - e);
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n[0] /= l; n[1] /= l; n[2] /= l;
    return out;
  }
  const skullHit = (F, o, d, out) => solidHit(F.face, o, d, out);
  // the skin's front at (x, u): z of the form's head with its face on
  const _fz = { p: [0, 0, 0], n: [0, 0, 0] };
  function faceZ(form, x, u) { return skullHit(HEAD_FORMS[form] || HEAD_FORMS.m, [x, u, 0], [0, 0, 1], _fz).p[2]; }
  // a cheap deterministic 1-D value noise in [-1, 1] (edge raggedness, clumps)
  function vnoise(x, seed) {
    const i = Math.floor(x), f = x - i, h = (k) => { const s = Math.sin((k + seed * 17.13) * 127.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
    const w = f * f * (3 - 2 * f);
    return h(i) + (h(i + 1) - h(i)) * w;
  }
  /* WHERE AN EAR IS, off the measured one: x0 the side of the head there, x1 how
     far it stands out, yc zc its middle, H W how tall and how long; lobe the
     flesh an earring goes through. alpha: it swings out from its front edge. */
  function earSpot(F) {
    if (F.earAt) return F.earAt;
    const f = F.id === "kid" ? "c" : F.id, S = HEAD_FORMS[f], P = FC.FORM[f], U = FD.unit[f], lo = [9, 9, 9], hi = [-9, -9, -9]; let lobe = null;
    for (let v = 0; v < FC.N; v++) {
      if (FC.KIND[v] !== 3) continue; const q = [P[v * 3] / U[0], P[v * 3 + 1] / U[1], P[v * 3 + 2] / U[2]]; if (skullG(S, q[0], q[1], q[2], 0) < 0.05) continue;
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], q[a]); hi[a] = Math.max(hi[a], q[a]); } if (!lobe || q[1] < lobe[1]) lobe = q;
    }
    const yc = (lo[1] + hi[1]) / 2, zc = (lo[2] + hi[2]) / 2, h = skullHit(F, [0, yc, zc], [1, 0, 0], { p: [0, 0, 0], n: [0, 0, 0] });
    return (F.earAt = { x0: h.p[0] - 0.004, x1: hi[0], yc, zc, H: hi[1] - lo[1], W: hi[2] - lo[2], bf: 0.040, alpha: 0.45, beta: 0.20, lobe });
  }

  /* WHOSE FACE. What the look says of him decides it, so the same look is the
     same man on every machine: his heritage (heritage.js rolls it, and `face`,
     which of the brothers he is), his age, how heavy he is. A look that names no
     heritage is read off its skin and hair. */
  /* WHOSE CHILD HE IS: his heritage by its name, else his face's, else one of those
     that such skin and hair are found in (entities/heritage.js; the ladder below is
     for a page that has not got it). The same look is the same person everywhere. */
  function kinOf(c, skinHex, hairHex) {
    if (c.heritage) return c.heritage; if (c.faceId != null) return FC.HER[FC.partsOf(c.faceId).her];
    const h = hashN(skinHex ^ bodySalt(c), hairHex ^ 0x3b1), L = lumOf(skinHex); if (CBZ.heritageLike) return CBZ.heritageLike(skinHex, hairHex, h);
    return L < 0.42 ? "black" : L < 0.56 ? "mixed" : L < 0.68 ? "latino" : "white";
  }
  function faceIdOf(c, form, P, skinHex, hairHex) {
    if (c.faceId != null) return c.faceId;
    const h = hashN(skinHex ^ bodySalt(c), hairHex ^ 0x3b1), her = kinOf(c, skinHex, hairHex);
    const weight = { slim: -1, athletic: 0, muscular: 0, big: 1, stocky: 1, heavy: 1 + (h >>> 16 & 1), obese: 2 }[P.physique], lean = weight != null ? weight : [0, 0, -1, 0, 1][(h >>> 16) % 5];
    return FC.idOf({ form, heritage: her, seed: c.face != null ? (c.face | 0) % 61 : (h >>> 20) % 61, weight: lean, years: c.years != null ? c.years | 0 : c.age >= 55 ? 2 : c.age >= 38 ? 1 : 0, paint: form !== "f" ? 0 : c.lip != null ? 2 + (lumOf(c.lip) < 0.22 ? 1 : 0) : [0, 0, 1, 1, 1, 2][(h >>> 5) % 6] });
  }
  const formId = (form) => FC.idOf({ form: HEAD_FORMS[form] ? form : "m", heritage: "white", seed: 61 });
  /* A NEAR FACE IS ONE PERSON'S OWN, with all it can do: a megabyte on the card,
     some 300 KB here. Whoever turned about in a crowd had twenty of them a second
     cut again, each one he had just seen. The card keeps the last FACES_DRAWN that
     were seen; here they stay up to FACE_BYTES (a rally of 140 fits), those
     longest unseen go first. Where memory is short (CBZ.memory.tight 2) they stay
     up to half of that. One he can see is never let go of. */
  const PHONE = CBZ.deviceClass === "phone", NEAR_FACES = new Map(), FACES_DRAWN = PHONE ? 14 : 40, FACE_BYTES = (PHONE ? 44 : 96) * 1048576, clockMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  let faceLook = 0;
  function nearFace(id) {
    let E = NEAR_FACES.get(id); if (E) { E.seen = clockMs(); return E; }      // (being made for somebody is being seen: a face whose turn in the queue came late was the longest unseen, was let go of half done, and begun again)
    if (ASK && !ASK.face) wantFirst(function () { nearFace(id).skin(0); });
    E = { id, K: FC.solve(id), seen: clockMs(), drawn: false, bytes: -1, own: {}, get(k, make) {
        if (E.own[k]) return E.own[k];
        const cut = function () { if (!E.own[k]) { const g = make(); g._shared = true; g._cbzFace = E; E.own[k] = g; E.bytes = -1; } };
        CBZ.cutFirst(cut, () => CBZ.charParts(cut)); cut(); return E.own[k]; },
      skin: (shade) => E.get("skin" + shade, () => FC.head(id, 0, shade, 0)), brow: () => E.get("brow", () => FC.brows(id)), lash: () => E.get("lash", () => FC.lashes(id)),
      beard: (style) => E.get("beard" + style, () => beardOn(style, E.K.form, 0, id, true)) };
    NEAR_FACES.set(id, E); facesTrim(); return E;
  }
  // (warned: the phone itself has said it is short, core/playlog.js: only those of the last few seconds stay)
  function facesTrim(warned) {
    const now = clockMs(); if (!warned && now - faceLook < 500) return; faceLook = now;
    const most = warned ? 0 : FACES_DRAWN, room = FACE_BYTES * (warned ? 0.25 : PHONE && CBZ.memory && CBZ.memory.tight > 1 ? 0.5 : 1);
    const all = [...NEAR_FACES.values()].sort((a, b) => b.seen - a.seen); let drawn = 0, bytes = 0;
    for (const E of all) {
      const idle = now - E.seen >= 4000;
      if (E.drawn && ++drawn > most && idle) { for (const n in E.own) E.own[n].dispose(); E.drawn = false; }      // (off the card: the next draw sends it again)
      if (E.bytes < 0) E.bytes = faceBytes(E);
      if ((bytes += E.bytes) > room && idle) { bytes -= E.bytes; if (E.drawn) for (const n in E.own) E.own[n].dispose(); NEAR_FACES.delete(E.id); }
    }
  }
  // what one face holds that nobody else does
  function faceBytes(E) {
    const met = new Set(); let n = 0; const add = (b) => { if (b && !met.has(b)) { met.add(b); n += b.byteLength; } };
    for (const k in E.own) {
      const g = E.own[k]; add(g.attributes.position.array); if (/^skin|^under/.test(k)) { add(g.attributes.normal.array); add(g.attributes.bodyFx.array); }      // (a beard, a hat and hair wear the shelf's own)
      for (const w in g.morphAttributes) for (const a of g.morphAttributes[w]) if (a._cbzDelta) { add(a._cbzDelta.idx); add(a._cbzDelta.half); } else add(a.array);
    }
    return n;
  }
  CBZ.facesTrim = facesTrim;
  CBZ.facesHeld = () => { let n = 0, d = 0; for (const E of NEAR_FACES.values()) { n += E.bytes < 0 ? faceBytes(E) : E.bytes; if (E.drawn) d++; } return { faces: NEAR_FACES.size, drawn: d, mb: n / 1048576 }; };
  function faceSeen() { const E = this.geometry && this.geometry._cbzFace; if (E) { E.seen = clockMs(); E.drawn = true; if (!NEAR_FACES.has(E.id)) NEAR_FACES.set(E.id, E); } }      // (let go of while he wore it, behind your back: it is on the list again)
  /* The skin of a head. tier: 0 near, 1 far, 2 middle; shade: what his life has
     painted into it: 1 a day's growth on the jaw (men only), 2 hard living, 3 that
     in the shadow of a hood, 4 years, 5 an old scar, 6 both; and 8 more for a
     week's growth, 16 under a beard; 32 a time what is left on the scalp and 256 a time the colour of it (scalpTop).
     look: 1 eyes shut, 2 mouth open (a middle or
     far head has no moving parts: another head says it). */
  /* The shade of the roots on the scalp: a straight slope across the line, half on it (the shader makes the edge). ear: a
     corner of the ear's own, or of the skin it stands on. top: 1 the line gone back, 2 bare but for a horseshoe, 3 fair or
     grey hair, whose roots hardly show. (A child's head is a boy's or a girl's: behind the line of both.) */
  FC.hooks.scalp = function (f, x, u, z, ear, top) {
    if (ear && skullG(HEAD_FORMS[f], x, u, z, 0) > 0.05) return 0;
    const E = earBox(HEAD_FORMS[f]), line = f === "m" || f === "f" ? (b) => scalpEdge(f, b, E) : (b) => 0.016 + Math.max(scalpEdge("m", b, E), scalpEdge("f", b, E)), a = Math.abs(Math.atan2(x, z)), y = line(a), k = (line(a + 0.03) - line(a - 0.03)) / (0.06 * 0.25);
    const g = cl01(0.5 + (u - y - ((top & 3) === 1 ? goneBack(a) : 0)) / (0.085 * Math.sqrt(1 + k * k)));       // (how far from the line, where it climbs too)
    const cut = top & 3; return g * (cut === 2 ? 1 - sm01((u - horseshoe(a) + 0.02) / 0.10) : cut === 3 ? lerpN(0.22, 1, sm01((u - 0.22) / 0.22)) : 1) * (top & 4 ? 0.30 : cut === 1 ? 0.75 : 1);
  };
  // the colour the roots have through the skin: 0 black and grey, 1 brown, 2 red, 3 fair
  const rootTone = (hex) => { const r = (hex >> 16 & 255) / 255, g = (hex >> 8 & 255) / 255, b = (hex & 255) / 255, l = lumOf(hex); return r - Math.min(g, b) < 0.2 * r || l < 0.12 ? 0 : l < 0.34 ? 1 : g - b < 0.40 * (r - b) ? 2 : 3; };
  // (0 all of it, 1 gone back, 2 a horseshoe, 3 clipped to nothing at the sides; 4 more: fair hair, which hardly shows)
  const scalpTop = (styleId, hex) => (styleId === "balding" ? 2 : styleId === "receding" ? 1 : styleId === "fade" || !styleId ? 3 : 0) + (lumOf(hex) > 0.42 ? 4 : 0) + 8 * rootTone(hex);
  /* WHERE A MAN'S FACE GROWS HAIR, by the angle round from the front about a line through the middle of the head
     (JAW_C): up to CHEEK, which sinks from the sideburn over the cheek to the corner of the mouth; down to THROAT, an
     angle under the horizon; back to the ear and on under its lobe; and the lip under the nose. The shade of it on the
     skin (straight slopes over the edges, half on the line, like the scalp's) and the beards are cut to the same lines. */
  const JAW_C = [0, 0.22, 0.02];
  const CHEEK = [[0, 0.150], [0.50, 0.150], [0.62, 0.153], [0.80, 0.168], [0.96, 0.194], [1.08, 0.230], [1.18, 0.284], [1.27, 0.360], [1.32, 0.420], [2.2, 0.420]];
  const THROAT = [[0, -1.23], [0.35, -1.22], [0.65, -1.17], [0.92, -1.08], [1.20, -0.94], [1.42, -0.80], [1.60, -0.62], [1.74, -0.48]];
  const jawBack = (u) => lerp1(1.74, 1.45, sm01((u - 0.165) / 0.030));
  FC.hooks.grown = function (f, ax, u, z) {
    const r = Math.hypot(ax, z - JAW_C[2]), ap = Math.atan2(ax, z - JAW_C[2]), low = (Math.atan2(u - JAW_C[1], r) - hairKeys(THROAT, ap)) * 9;
    const cheek = 0.5 + Math.min((hairKeys(CHEEK, ap) - u) / 0.075, (jawBack(u) - ap) * 4, low), lip = 0.5 + Math.min(0.177 - 0.5 * Math.max(0, ax - 0.056) - u, u - 0.126, (0.130 - ax) * 0.8) / 0.040;
    return cl01(Math.max(cheek * (1 - 0.45 * gss(ax - 0.052, 0.024) * gss(u - 0.072, 0.014)), z > 0 ? 0.92 * Math.min(1, lip) : 0));
  };
  function headGeometry(id, tier, shade, look) {
    if (typeof id === "string") id = formId(id);
    tier = tier === true ? 1 : tier | 0; shade = shade | 0;
    if (!tier) return nearFace(id).skin(shade);
    const st = shade & 7, sh = (st === 2 || st === 3 || st === 6 ? (tier === 1 ? 2 : st === 6 ? 2 : st) : st === 1 && tier === 2 ? 1 : 0) + 8 * (shade >> 3 & (tier === 1 ? 31 : 127)), k = tier === 1 ? FC.farOf(id) : FC.midOf(id);
    return shared("head|" + k + "|" + (tier === 1 ? "far" : "mid") + "|" + sh + "|" + (look | 0), () => FC.head(k, tier, sh, look));
  }
  const eyeballGeometry = () => shared("eye|ball", FC.eyeball), browGeometry = (id) => nearFace(typeof id === "string" ? formId(id) : id).brow();
  const crowdEyes = (light) => shared("farEyes|" + (light ? 1 : 0), () => FC.crowdEyes(light));
  const teethGeometry = (form, low, kind) => shared("teeth|" + form + "|" + (low ? "L" : "U") + "|" + (kind || ""), () => FC.teeth(form, low, kind === "gold" ? [0.88, 0.66, 0.20] : kind === "bad" ? [0.60, 0.50, 0.30] : [0.86, 0.825, 0.74], kind === "bad"));
  // the hairs of a brow in the hair's own tone, on a clear strip; the lashes and the shade under the lid (faces.js hairs)
  const _hairMats = Object.create(null);
  function browMat(hex) {
    if (_hairMats[hex]) return _hairMats[hex]; let map = null; try { map = typeof document !== "undefined" ? FC.hairs() : null; } catch (e) { map = null; }
    if (map) map._shared = true;
    const m = lookMat(new THREE.MeshLambertMaterial({ color: hex, map: map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, side: THREE.DoubleSide, forceSinglePass: true })); m._shared = true;      // (both sides: lashes turn over when the lid comes down, and one eye had none)
    return (_hairMats[hex] = m);
  }
  const LASH = 0x15100d;
  const _eyeMats = Object.create(null);
  // raw: a drinker's eye, the white gone yellow and the veins up; "blind": a skin of milk over it
  function eyeMat(hex, raw) {
    const ek = raw ? hex + "|" + (raw === true ? "raw" : raw) : hex;
    if (_eyeMats[ek]) return _eyeMats[ek];
    let map = null; try { if (typeof document !== "undefined") { map = CBZ.lazyCanvasTexture ? CBZ.lazyCanvasTexture(256, 256, (g, c) => { FC.eyeCanvas(hex, raw, c); }, { keepSize: true, name: "eye" }) : new THREE.CanvasTexture(FC.eyeCanvas(hex, raw)); map.anisotropy = 4; map._shared = true; } } catch (e) { map = null; }
    const m = (CBZ.eyeLook || lookMat)(new THREE.MeshLambertMaterial({ color: map ? 0xffffff : 0xcfc6bb, map: map })); m._shared = true;
    return (_eyeMats[ek] = m);
  }

  /* THE FACE'S POSE — the ONE writer of every face transform (facial.js calls
     it; tools/face-check.mjs proves it). p:
       blink 0..1 (1 = shut)    lidU  rad, + lowers the upper lid (squint), - widens
       lidL  rad, + raises the lower lid        yaw / pitch  gaze (rad, + left / up)
       open  lip gap in face units (0 = closed) mouth  n|smile|snarl|grimace|fear|down
       round 0..1 lips drawn together (o, u)    brow  n|a|f     browY  brow lift (face units)
       dt    seconds since the last one: the brows and the mouth take a moment (none: at once)
       still he keeps this face (dead, asleep): a crowd's head may be changed for it
     Near, all of it is the head's own moving parts (faces.js DO: one influence is
     one thing on the skin, the brows, the lashes and the beard alike). */
  const REST_POSE = { blink: 0, lidU: 0, lidL: 0, yaw: 0, pitch: 0, open: 0, mouth: "n", brow: "n", browY: 0 };
  const MOUTHS = ["smile", "snarl", "grimace", "fear", "down"], MOUTH_K = [0.80, 0.85, 0.90, 0.80, 0.85], AT = FC.AT, NDO = FC.DO.length, _infl = new Float32Array(NDO + 3), CARRY0 = AT[FC.CARRY[0]];
  // (at rest the eyes look a little down, so the lid covers the top of the iris and the lower one meets it)
  const EYE_DOWN = FC.DOWN, JAW_OPEN = 0.083;
  function facePose(rig, p) {
    const f = rig && rig.face, R = rig && rig.faceRest, M = rig && rig.mouthIn;
    if (!f || !R || !R.v2) return false;
    p = p || REST_POSE;
    const blink = cl01(p.blink || 0), open = Math.max(0, Math.min(0.055, p.open || 0));
    if (p.still || R.look) { const look = p.still ? (blink > 0.7 ? 1 : 0) | (open > 0.010 ? 2 : 0) : 0; if (look !== (R.look | 0)) { R.look = look; if (R.mid || !R.near) faceDress(rig); } }
    if (R.mid || !R.near) return true;
    const K = R.K, yaw = Math.max(-0.55, Math.min(0.55, p.yaw || 0)), pitch = Math.max(-0.38, Math.min(0.38, p.pitch || 0)), verge = p.verge || 0;
    const E = R.ease || (R.ease = new Float32Array(NDO + 3)), k = p.dt > 0 ? 1 - Math.exp(-13 * p.dt) : 1, W = _infl, L0 = FC.lidRest(K);
    // the lids: how much of the open eye the upper one covers
    const c = blink + (1 - blink) * Math.max(-0.12, Math.min(1, L0[0] + ((p.lidU || 0) + (R.heavy || 0) - pitch * 0.55) / 0.80));
    W[AT.half] = c < 0.5 ? 2 * c : 2 * (1 - c); W[AT.shut] = c < 0.5 ? 0 : 2 * c - 1;
    // (from half shut to shut the lid takes the straight way and the ball is round: it gives way by what lies between, or its pupil looked out through the skin)
    const back = 2.8 * W[AT.shut] * (1 - W[AT.shut]);
    FC.ballAt(f.eyeL.matrix, K, -1, yaw + verge, pitch - EYE_DOWN, back); FC.ballAt(f.eyeR.matrix, K, 1, yaw - verge, pitch - EYE_DOWN, back);
    f.eyeL.matrixWorldNeedsUpdate = f.eyeR.matrixWorldNeedsUpdate = true;
    W[AT.squint] = E[AT.squint] += (Math.min(1, Math.max(-0.2, L0[1] + (p.lidL || 0) / 0.28 - pitch * 0.25)) - E[AT.squint]) * k;
    W[AT.browA] = E[AT.browA] += ((p.brow === "a" ? 1 : 0) - E[AT.browA]) * k; W[AT.browF] = E[AT.browF] += ((p.brow === "f" ? 1 : 0) - E[AT.browF]) * k;
    W[AT.browUp] = E[AT.browUp] += (Math.max(-0.45, Math.min(1, (p.browY || 0) * 62)) - E[AT.browUp]) * k;
    for (let i = 0; i < 5; i++) { const a = AT[MOUTHS[i]]; W[a] = E[a] += ((p.mouth === MOUTHS[i] ? MOUTH_K[i] : 0) - E[a]) * k; }
    W[AT.jaw] = open / JAW_OPEN; W[AT.pucker] = E[AT.pucker] += (cl01(p.round || 0) - E[AT.pucker]) * k;
    for (const m of [rig.head, f.brow, f.lashes]) { const I = m && m.morphTargetInfluences; if (I && I.length >= NDO + 3) for (let i = 3; i < NDO + 3; i++) I[i] = W[i]; }
    const bd = rig.skinSlots && rig.skinSlots.beard && rig.skinSlots.beard[0], B = bd && bd.morphTargetInfluences; if (B && B.length === FC.CARRY.length) for (let i = 0; i < B.length; i++) B[i] = W[CARRY0 + i];
    if (rig.faceHang) for (const m of rig.faceHang) { const I = m.morphTargetInfluences; if (I) for (let i = 0; i < FC.CARRY.length; i++) I[i] = W[CARRY0 + i]; }      // (a mask, a chin strap: headwear.js)
    if (M) {
      const jaw = W[AT.jaw], up = jaw > 0.03 || W[AT.snarl] > 0.12 || W[AT.grimace] > 0.12 || W[AT.fear] > 0.2 || W[AT.smile] > 0.45, low = jaw > 0.03 || W[AT.snarl] > 0.3 || W[AT.grimace] > 0.12 || W[AT.fear] > 0.3;
      if (M.teethUp.visible !== up || M.teethLow.visible !== low) { M.teethUp.visible = up; M.teethLow.visible = low; rig._tierN = (rig._tierN | 0) + 1; }      // (pedinstance.js: walk him, his parts changed)
      if (low) { FC.jawTurn(M.teethLow.matrix, K, jaw).multiply(_jawM.makeTranslation(0, 0, FC.teethZ(K))); M.teethLow.matrixWorldNeedsUpdate = true; }
    }
    return true;
  }
  const _jawM = new THREE.Matrix4(), _noFace = new THREE.BufferGeometry(); _noFace.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3)); _noFace.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(9), 3)); _noFace.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(6), 2)); _noFace._shared = true;
  /* EVERYBODY IS MADE IN A CROWD'S HEAD where systems/facial.js looks after faces: he gets his own, a megabyte of it, when somebody is
     near enough to see it (asked for before that very picture is drawn). A booth with a camera of its own asks itself: faceMid(rig, false). */
  function facesLater() { return !!CBZ.rigTiers; }
  /* WHICH HEAD HE WEARS, all of it: near his own, with eyes, brows, lashes and
     teeth that move; middle one of the crowd's (its brows are in the skin, its
     eyes one small mesh everybody shares); far with nothing on it at all. */
  // (put on inside the scene's before-render hook, after the matrices are done: what comes into the picture there finds its place itself)
  function showNow(o, on) { if (on && !o.visible) o.updateWorldMatrix(false, true); o.visible = on; }
  function faceDress(rig) {
    const R = rig.faceRest, f = rig.face, N = rig.faceNodes, t = !R.near ? 1 : R.mid ? 2 : 0, h = rig.head, fit = (m, g) => { if (m.geometry !== g) { m.geometry = g; m.updateMorphTargets(); if (!g.morphAttributes.position) m.morphTargetInfluences = undefined; } };
    if (h && h.geometry && h.geometry._shared) { fit(h, headGeometry(R.id, t, headShade(R), t ? R.look : 0)); if (rig.neck) neckWeights(rig.neck); }
    if (N) { showNow(N.near, t === 0); showNow(N.far, t === 2 && !(R.look & 1)); }
    if (t === 0) { const E = nearFace(R.id); fit(f.brow, E.brow()); fit(f.lashes, E.lash()); }
    else { facesTrim(); fit(f.brow, _noFace); fit(f.lashes, _noFace); } // hidden brows otherwise pin the entire private face after cache eviction
    beardFit(rig);
    if (t === 0) facePose(rig, REST_POSE);
    if (rig._hw && CBZ.headwear) CBZ.headwear.faceDress(rig);
    if (rig._ew && CBZ.eyewear) CBZ.eyewear.faceDress(rig);
    rig._tierN = (rig._tierN | 0) + 1;             // (pedinstance.js: his parts changed, walk him)
  }
  /* ANOTHER MAN IN THE SAME BODY. A street has a few dozen bodies and lends one to
     whoever walks up (city/streetlife.js paintRig, entities/crowd.js): his skin
     and hair went over it, and the face of the last one stayed. c: a look
     (skin, hair, and heritage, face, faceId, eye where he has them). What KIND of
     hair he has, tight coils or straight, is his as well: written down here, and
     cut by charHairSoon, which whoever lends the body calls after painting it. */
  function faceAs(rig, c) {
    const R = rig && rig.faceRest, f = rig && rig.face, M = rig && rig.mouthIn, N = rig && rig.faceNodes; if (!R || !R.v2 || !f || !N) return false;
    const skin = c.skin != null ? c.skin : rig.skinTone, hair = c.hair != null ? c.hair : 0x2a2018, id = faceIdOf(c, R.form, rig.profile, skin, hair), her = kinOf(c, skin, hair), coils = coilyHair("", skin, her);
    for (const m of rig.skinSlots.hair || []) if (m && m.isMesh && m.userData.hairS != null) m.userData.hairCoils = coils;
    R.coily = coilyHair(CBZ.charHairStyle(rig) || "", skin, her); let other = false;
    if (R.beard) { const st = R.beard.replace("+", ""), b = beardStyle(st, R.coily), g = R.form === "m" ? beardGrown(st, hair) : 0; other = b !== R.beard || g !== (R.grown | 0); R.beard = b; R.grown = g; }
    if (id === R.id) { if (other) faceDress(rig); return other; }
    const K = FC.solve(id), eye = c.eye != null ? c.eye : defaultEye(skin, hair, c), was = R.look;
    R.id = id; R.K = K; R.eyeX = K.eye[0] / K.U[0]; R.eyeY = K.eye[1] / K.U[1] - 0.30; R.eyeZ = K.eye[2] / K.U[2]; R.look = was;
    f.eyeL.material = f.eyeR.material = eyeMat(eye); f.brow.material = browMat(browTone(hair, skin));
    N.farEyes.geometry = crowdEyes(lumOf(eye) > 0.33); FC.eyesAt(N.farEyes, FC.solve(FC.midOf(id)));
    if (M && M.teethUp) M.teethUp.position.z = FC.teethZ(K);
    if (R.near && facesLater()) R.mid = true;
    faceDress(rig); return true;
  }
  function crowdBeard(style, id, form, tier) { const k = tier === 1 ? FC.farOf(id) : FC.midOf(id), st = beardStyle(style); return shared("beard|" + st + "|" + k + (tier === 1 ? "|far" : "|mid"), () => beardOn(st, form, tier, k, false)); }
  /* THE HEAD OF SOMEBODY SEEN THROUGH A WINDOW: one of the crowd's (the middle tier), as shapes for whoever writes a person
     into one mesh (city/vehicles.js occGeo). c: a look as makeCharacter takes it. In the head mesh's own space, .30 over the
     neck's; the head and the eyes carry what they are in bodyFx, and the eyes their colours. */
  function headParts(c) {
    const form = c.build === "f" ? "f" : "m", id = faceIdOf(c, form, {}, c.skin, c.hair), K = FC.solve(FC.midOf(id)), at = { position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1) }; FC.eyesAt(at, K);
    const coily = coilyHair(c.hairStyle, c.skin, c.heritage), st = beardHas(c.beard) ? beardStyle(c.beard, coily) : null, shade = headShade({ shade: c.age >= 55 ? 4 : c.beard === "stubble" ? 1 : 0, grown: form === "m" ? beardGrown(c.beard, c.hair) : 0, top: scalpTop(c.hairStyle, c.hair) });
    return { id, form, cut: cutOn(c.hairStyle || "short", coily), head: headGeometry(id, 2, shade, 0), eyes: crowdEyes(lumOf(c.eye != null ? c.eye : defaultEye(c.skin, c.hair, c)) > 0.33), eyesAt: at, beard: st && crowdBeard(st, id, form, 1), beardHex: beardTone(c.hair, c.age >= 55 ? 1 : 0), eyeY: K.eye[1] / K.U[1], sx: HEAD_SX, sz: HEAD_SZ };
  }
  /* The tier. near: a head with eyes in it; far: the light one, face at rest.
     Only ever called on a CHANGE. */
  function faceLod(rig, near) {
    const R = rig && rig.faceRest;
    if (!R || !rig.faceNodes || !R.v2 || R.near === !!near) return false;
    R.near = !!near; faceDress(rig); return true;
  }
  /* HIS OWN FACE, WHEN IT IS THERE. Skin, brows, lashes, beard, spectacles and the beard under a chin strap are cut for one person:
     10 to 60 ms the first time, and whoever turned round in a crowd paid for five of them in one picture. What he lacks is cut
     between the steps, a piece at a time, and he keeps the crowd's head until all of it is there. -> may he have it now? */
  // (near, mid: which of his heads. The way back to a lighter one lays his hair again too, 50 to 60 ms: he keeps his own till that is there)
  function faceSoon(rig, enqueue = CBZ.inPieces, near = true, mid = false) {
    const R = rig.faceRest, id = R.id; if (rig._faceNext) return false;
    if (!R.v2 || !rig.face || !rig.faceNodes || !enqueue || !CBZ.game || CBZ.game.state !== "playing") return true;
    const miss = function () {
      // Only resolve the pieces. Dressing the actor and dressing him again to
      // undo it rebuilt hair under a cap, outside ASK, on the camera turn.
      // The hat and glasses read the prospective skull through head.geometry.
      const A = ASK = { f: null, face: true }, near0 = R.near, mid0 = R.mid, h = rig.head, saved = h && h.geometry;
      try {
        R.near = near; R.mid = mid;
        const tier = !near ? 1 : mid ? 2 : 0;
        if (saved && saved._shared) h.geometry = headGeometry(R.id, tier, headShade(R), tier ? R.look : 0);
        if (!tier) { const E = nearFace(R.id); E.brow(); E.lash(); }
        if (rig._hw && CBZ.headwear) CBZ.headwear.faceDress(rig, true);
        else beardFit(rig, true);
        if (rig._ew && CBZ.eyewear) CBZ.eyewear.faceDress(rig, true);
      } catch (e) { if (e !== A) throw e; }
      finally { ASK = null; R.near = near0; R.mid = mid0; if (h) h.geometry = saved; }
      return A.f;
    };
    let f = miss(); if (!f) return true;
    rig._faceNext = true;
    const job = enqueue((function* () {
      try {
        for (let n = 0; f && n < 40 && R.id === id; n++) {
          yield;
          if (f.steps) yield* f.steps(); else f();
          yield;
          f = miss();
        }
      } finally { rig._faceNext = false; rig._faceJob = null; }
    })(), { name: "a face", soon: true });
    // Some callers run this iterator inline and own its completion.
    if (rig._faceNext && job?.drop && !job.done) rig._faceJob = job;
    return false;
  }
  /* THE SAME MAN IN A CROWD'S HEAD: still the near tier. For a head too small to
     show the difference; systems/facial.js says which. */
  function faceMid(rig, mid) {
    const R = rig && rig.faceRest;
    if (!R || !R.v2 || !rig.face || !!R.mid === !!mid) return false;
    R.mid = !!mid; if (R.near) faceDress(rig); return true;
  }
  /* BEARDS. One merged mesh per (style, form) in the hair's own material, made as a
     head of hair is (THE LOOM, below). Three things grow:
       the GROWTH  short hair on the skin of the jaw, from the throat up to the cheek
                   line, which falls from the sideburn to the corner of the mouth and
                   passes under the lower lip; thin toward every border. Stubble is
                   this alone, and sparse
       the LOCKS   rooted all over it, out of the skin and down: its depth and its edge
       the LIP     the moustache, its hair running out and down from the middle; in a
                   full beard and a goatee on round the corners of the mouth.
     The skin under it lies in its shade (skullGeometry `grown`). Under the lower lip
     the hair stays thinner than the lip stands out, so a mouth that opens opens in
     front of it. */
  const BEARD_PHI = [0, 0.07, 0.14, 0.21, 0.27, 0.33, 0.39, 0.46, 0.54, 0.63, 0.73, 0.84, 0.95, 1.06, 1.16, 1.25, 1.33, 1.40, 1.46, 1.54, 1.63, 1.72];
  const BEARD_ROWS = [0, 0.08, 0.18, 0.29, 0.40, 0.51, 0.62, 0.73, 0.83, 0.915, 0.965, 1];
  // under the lower lip and round the corner of the mouth, by |phi|; past that a beard has a cheek line of its own
  const UNDER_LIP = [[0, 0.0715], [0.07, 0.0725], [0.14, 0.0770], [0.20, 0.0855], [0.25, 0.0945], [0.29, 0.1025], [0.33, 0.1110]];
  const beardTop = (lift, side) => UNDER_LIP.concat([[0.38, 0.136], [0.44, 0.152]], CHEEK.filter((k) => k[0] > 0.45 && k[0] < 1.26).map((k) => [k[0], k[1] + lift]), [[1.31, side], [1.40, side], [1.46, side - 0.03], [1.50, 0.196], [1.60, 0.172], [1.74, 0.150]]);
  //   top, low  its borders by |phi|: a height, and an angle under the horizon; soft how wide it fades out on the cheek (metres)
  //   thin  how sparse the growth is; long how long its locks are, by |phi| (metres); n how many
  //   out   how much they stand out of the skin before they fall; wild: never cut, never combed
  //   chin  how many more hang from the chin, all to `drop` metres under it
  const BEARDS = {
    full: { top: beardTop(0.012, 0.345), low: THROAT, soft: 0.020, thin: 0.04, long: [[0, 0.032], [0.45, 0.028], [0.9, 0.019], [1.2, 0.011], [1.46, 0.007], [1.72, 0.008]], n: 215, chin: 120, drop: 0.013, out: 0.48, lip: "round" },
    boxed: { top: beardTop(0.004, 0.335), low: [[0, -1.13], [0.35, -1.12], [0.65, -1.05], [0.92, -0.95], [1.20, -0.83], [1.42, -0.70], [1.60, -0.54], [1.74, -0.42]], soft: 0.009, thin: 0.05, long: [[0, 0.014], [0.6, 0.011], [1.1, 0.008], [1.72, 0.005]], n: 190, out: 0.40, lip: "round" },
    goatee: { phi: 0.58, top: UNDER_LIP.concat([[0.38, 0.124], [0.46, 0.122], [0.58, 0.104]]), low: [[0, -0.98], [0.30, -0.94], [0.58, -0.74]], soft: 0.006, thin: 0.05, long: [[0, 0.022], [0.32, 0.017], [0.58, 0.008]], n: 110, chin: 60, drop: 0.010, out: 0.42, lip: "round" },
    // (high on the cheeks, no line to it anywhere, hanging in locks)
    matted: { top: beardTop(0.045, 0.350), low: THROAT, soft: 0.030, thin: 0.05, long: [[0, 0.110], [0.30, 0.100], [0.60, 0.078], [0.95, 0.046], [1.25, 0.018], [1.72, 0.010]], n: 190, chin: 130, drop: 0.066, out: 0.55, lip: "wild", wild: 1 },
  };
  BEARDS.stubble = { top: BEARDS.full.top, low: THROAT, soft: 0.024, thin: 0.60, lip: "bare" };
  //   along the strip from the middle: [x, y, half its height], from under the nose to the edge of the lip; th how thick
  const MOUSTACHES = {
    plain: { at: [[0, 0.1640, 0.0190], [0.034, 0.1645, 0.0200], [0.064, 0.1510, 0.0200], [0.088, 0.1330, 0.0165], [0.106, 0.1165, 0.0070]], th: 0.0130, n: 36 },
    round: { at: [[0, 0.1640, 0.0190], [0.034, 0.1645, 0.0205], [0.066, 0.1515, 0.0215], [0.095, 0.1320, 0.0215], [0.112, 0.1040, 0.0210], [0.113, 0.0780, 0.0170]], th: 0.0125, n: 40 },
    // (down past the corners to the jaw: the Frontier's)
    long: { at: [[0, 0.1625, 0.0200], [0.036, 0.1625, 0.0215], [0.072, 0.1480, 0.0225], [0.102, 0.1250, 0.0195], [0.117, 0.0940, 0.0160], [0.120, 0.0660, 0.0120], [0.118, 0.0460, 0.0060]], th: 0.0185, n: 50 },
    wild: { at: [[0, 0.1590, 0.0230], [0.036, 0.1580, 0.0250], [0.074, 0.1440, 0.0250], [0.104, 0.1180, 0.0240], [0.118, 0.0880, 0.0230], [0.119, 0.0600, 0.0170]], th: 0.0200, n: 50 },
  };
  MOUSTACHES.bare = { at: MOUSTACHES.round.at, th: 0, n: 0 };
  /* the skin a beard lies on: the outline of the form's mean head cut by a plane at each angle round, from the throat (s 0)
     up to the border (s 1), read off the measured mesh. at(phi, s) [place, normal] in metres, and how long the way is */
  const JAW_A0 = -1.34, JAW_A1 = 0.62, JAW_N = 44, JAW_CUTS = Object.create(null); let _jawTri = null;
  function jawCut(form, phi) {
    const key = form + phi; if (JAW_CUTS[key]) return JAW_CUTS[key];
    const T = _jawTri || (_jawTri = new Uint16Array(FC.bytes(FD.tri[0]).buffer)), P = FC.FORM[form], U = FD.unit[form], n = JAW_CUTS[form] || (JAW_CUTS[form] = FC.normals(P, T, FC.N)), s = Math.sin(phi), c = Math.cos(phi), on = [0, 1, 2].map(() => [0, 0, 0, 0, 0]), E = [], out = [];
    const X = (v) => P[v * 3] / U[0], Z = (v) => P[v * 3 + 2] / U[2] - JAW_C[2], off = (v) => X(v) * c - Z(v) * s;
    for (let t = 0; t < T.length; t += 3) {
      if (P[T[t] * 3 + 1] > 160) continue; const d = [off(T[t]), off(T[t + 1]), off(T[t + 2])]; if ((d[0] < 0) === (d[1] < 0) && (d[1] < 0) === (d[2] < 0)) continue; if (FC.KIND[T[t]] === 1 || FC.KIND[T[t]] === 3) continue; let k = 0;
      for (let e = 0; e < 3; e++) { const i = e, j = (e + 1) % 3; if ((d[i] < 0) === (d[j] < 0)) continue; const f = d[i] / (d[i] - d[j]), a = T[t + i], b = T[t + j], q = on[k++], N3 = (o) => { const la = Math.hypot(n[a * 3], n[a * 3 + 1], n[a * 3 + 2]) || 1, lb = Math.hypot(n[b * 3], n[b * 3 + 1], n[b * 3 + 2]) || 1; return lerpN(n[a * 3 + o] / la, n[b * 3 + o] / lb, f); };
        q[0] = lerpN(X(a), X(b), f) * s + lerpN(Z(a), Z(b), f) * c; q[1] = lerpN(P[a * 3 + 1], P[b * 3 + 1], f) / U[1] - JAW_C[1]; q[2] = N3(0); q[3] = N3(1); q[4] = N3(2); }
      if (k === 2 && on[0][0] > 0.01 && on[1][0] > 0.01) E.push([on[0].slice(), on[1].slice()]);
    }
    for (let k = 0; k < JAW_N; k++) {
      const th = lerpN(JAW_A0, JAW_A1, k / (JAW_N - 1)), ct = Math.cos(th), st = Math.sin(th); let far = 0, hit = null;
      for (const [a, b] of E) { const da = a[0] * st - a[1] * ct, db = b[0] * st - b[1] * ct; if ((da < 0) === (db < 0)) continue; const f = da / (da - db), r = lerpN(a[0], b[0], f) * ct + lerpN(a[1], b[1], f) * st; if (r > far) { far = r; hit = [f, a, b]; } }
      if (!hit) { out.push(out[k - 1] || null); continue; } const [f, a, b] = hit, r = far * ct;
      out.push({ th, u: JAW_C[1] + far * st, p: [r * s * HM[0], (JAW_C[1] + far * st) * HM[1], (JAW_C[2] + r * c) * HM[2]], n: v3unit([lerpN(a[2], b[2], f), lerpN(a[3], b[3], f), lerpN(a[4], b[4], f)]) });
    }
    return (JAW_CUTS[key] = out);
  }
  function beardSkin(F, S, seed) {
    const W = S.phi || 1.72, half = BEARD_PHI.filter((p) => p < W - 0.03).concat([W]), PH = half.slice(1).reverse().map((p) => -p).concat(half);
    const col = (phi) => {
      const ap = Math.abs(phi), top = hairKeys(S.top, ap) + (ap > 0.4 && !S.phi ? 0.005 * vnoise(phi * 7, seed) : 0), low = hairKeys(S.low, ap), Q = jawCut(F.id, ap || 1e-4), P = [], N = [], L = [0], sg = phi < 0 ? -1 : 1;
      const add = (a, b, f) => { const p = b ? v3mix(a.p, b.p, f) : a.p.slice(), n = b ? v3unit(v3mix(a.n, b.n, f)) : a.n.slice(); if (!ap) { p[0] = 0; n[0] = 0; } p[0] *= sg; n[0] *= sg; P.push(p); N.push(n); if (P.length > 1) L.push(L[L.length - 1] + v3len(p, P[P.length - 2])); };
      for (let k = 0; k < JAW_N; k++) { const a = Q[k], was = Q[k - 1]; if (!a || a.th < low) continue; if (!P.length && was) add(was, a, cl01((low - was.th) / (a.th - was.th || 1))); if (a.u > top) { if (was && P.length) add(was, a, cl01((top - was.u) / (a.u - was.u || 1))); break; } add(a); }
      if (P.length < 2) { P.push(P[0] ? P[0].slice() : [0, 0, 0]); N.push(N[0] ? N[0].slice() : [0, 0, 1]); L.push(1e-6); }
      return { P, N, L, tot: L[L.length - 1] || 1e-6 };
    }, cols = PH.map(col);
    const on = (c, s) => { const w = cl01(s) * c.tot, m = c.P.length - 1; let k = 1; while (k < m && c.L[k] < w) k++; const j = k - 1, f = cl01((w - c.L[j]) / (c.L[k] - c.L[j] || 1e-6)); return [v3mix(c.P[j], c.P[k], f), v3mix(c.N[j], c.N[k], f)]; };
    return { PH, W, cols, on, half: (i) => col((PH[i] + PH[i + 1]) / 2), at: (phi, s) => { let i = 0; while (i < PH.length - 2 && PH[i + 1] < phi) i++; const f = cl01((phi - PH[i]) / (PH[i + 1] - PH[i])), a = on(cols[i], s), b = on(cols[i + 1], s); return [v3mix(a[0], b[0], f), v3unit(v3mix(a[1], b[1], f)), lerpN(cols[i].tot, cols[i + 1].tot, f)]; } };
  }
  /* how much of it grows at (phi, s), p the place: hard against the lip, out into the cheek hair by hair, up into the
     sideburn over three centimetres; thin on both sides of the tuft under the lip */
  function beardEdge(K, S, phi, s, tot, p) {
    const ap = Math.abs(phi), w = lerpN(lerpN(0.0035, S.soft, sm01((ap - 0.34) / 0.12)), S.phi ? S.soft : 0.034, sm01((ap - 1.12) / 0.16)), u = p[1] / HM[1];
    const g = Math.min(sm01((1 - s) * tot / w), sm01(s * tot / (S.phi ? 0.008 : 0.018)), sm01((S.phi ? K.W - ap : jawBack(u) - ap) * 0.075 / (S.phi ? 0.007 : 0.009)));
    return g * (1 - (S.wild ? 0.2 : 0.5) * gss(Math.abs(p[0]) / HM[0] - 0.052, 0.022) * gss(u - 0.068, 0.013));
  }
  function beardGrowth(Y, K, S, far, coil) {
    // (far it ends where it is half grown, and is closed as far as that)
    const rows = far ? [0.09, 0.29, 0.49, 0.71, 0.95] : BEARD_ROWS, R = rows.length, base = Y.P.length / 3, C = far ? K.cols.map((c, i) => i).filter((i) => Math.abs(K.PH[i]) < (S.phi ? K.W - 0.05 : 1.44) && !(i & 1)) : K.cols.map((c, i) => i); let u = 0, way = 1;
    // (between two corners the jaw is rounder than the net: they are lifted by what that takes)
    const G = C.map((at) => rows.map((s) => K.on(K.cols[at], s))), up = new Float32Array(C.length * R), sag = (m, a, b, i, k) => { const h = v3dot(v3add(m, v3mix(a[0], b[0], 0.5), -1), a[1]); if (h > up[i]) up[i] = h; if (h > up[k]) up[k] = h; };
    for (let i = 0; i < C.length; i++) for (let j = 0; j + 1 < R; j++) sag(K.on(K.cols[C[i]], (rows[j] + rows[j + 1]) / 2)[0], G[i][j], G[i][j + 1], i * R + j, i * R + j + 1);
    if (!far) for (let i = 0; i + 1 < C.length; i++) { const m = K.half(i); for (let j = 0; j < R; j++) sag(K.on(m, rows[j])[0], G[i][j], G[i + 1][j], i * R + j, i * R + R + j); }
    C.forEach((at, i) => {
      const phi = K.PH[at], c = K.cols[at], ap = Math.abs(phi), Q = G[i], long = S.long ? hairKeys(S.long, ap) : 0;
      if (i) { const w = v3len(Q[R >> 1][0], G[i - 1][R >> 1][0]) / 0.06; if (u + way * w > 1.5 || u + way * w < -0.5) way = -way; u += way * w; }
      for (let j = 0; j < R; j++) {
        const s = rows[j], [p, n] = Q[j], g = beardEdge(K, S, phi, s, c.tot, p);
        const lie = Math.min(coil ? 0.008 : 0.011, 0.26 * long) * g * (1 - 0.8 * sm01((s - 0.62) / 0.3)) + (coil && !far ? 0.0012 * g * (0.5 + 0.5 * vnoise(phi * 9 + s * 5, 7 + j)) : 0);
        Y.put(v3add(p, n, 0.0006 + Math.min(S.long ? 9 : 0.0010, 1.1 * up[i * R + j]) + lie), n, coil ? 0.5 + phi * 0.57 : u, s * c.tot / (coil ? 0.13 : 0.25), S.long ? 0.22 * g : 0, far && S.long ? 0 : 1 - (1 - S.thin) * Math.pow(g, 0.8), v3add(Q[Math.max(0, j - 1)][0], Q[Math.min(R - 1, j + 1)][0], -1), coil ? COIL : CROPPED);
      }
    });
    hairMesh(Y, base, C.length, R, far ? null : [1, 2]);
  }
  function beardLocks(Y, K, S, dice, coil) {
    // (cut: what hangs from the chin ends together, so far under it)
    const chin = K.PH.map((phi, i) => { let y = 1; for (let s = 0.30; s < 0.9; s += 0.1) y = Math.min(y, K.on(K.cols[i], s)[0][1]); return y; }), under = (phi) => { let i = 0; while (i < K.PH.length - 2 && K.PH[i + 1] < phi) i++; return lerpN(chin[i], chin[i + 1], cl01((phi - K.PH[i]) / (K.PH[i + 1] - K.PH[i]))) - (S.drop || 1) * 0.9 * sm01((0.95 - Math.abs(phi)) / 0.6); };
    for (let i = 0; i < S.n + (S.chin || 0); i++) {                 // (two irrational steps: spread evenly, in no rows)
      const low = i >= S.n, phi = (((i * 0.7548777 + 0.31) % 1) * 2 - 1) * (low ? 0.80 : K.W * 0.98), s = low ? lerpN(0.20, 0.64, (i * 0.5698403 + 0.17) % 1) : 0.04 + 0.95 * ((i * 0.5698403 + 0.17) % 1), ap = Math.abs(phi), [p0, n, tot] = K.at(phi, s), g = beardEdge(K, S, phi, s, tot, p0); if (g < 0.10) continue;
      const lip = 1 - sm01((ap - 0.26) / 0.14), to = S.drop ? Math.max(0.006, (p0[1] - under(phi)) * dice(S.wild ? 0.45 : 0.82, 1.10)) : 1, long = Math.min(low ? 1 : hairKeys(S.long, ap) * dice(0.7, 1.2) * lerpN(1, 0.45, sm01((s - 0.55) / 0.4)) * lerpN(S.wild ? 0.40 : 0.24, 1, sm01(s / 0.40)) * (0.5 + 0.5 * g) * (coil ? 0.55 : 1), lip && s > 0.7 ? lerpN(1, 0.007, lip) : 1, to * (coil ? 0.8 : 1), S.wild ? 1 : 0.045);
      const down = v3unit(v3add(K.at(phi, s - 0.10)[0], K.at(phi, s + 0.02)[0], -1)), out = S.out * lerpN(1, 0.6, lip) * (coil ? 1.5 : 1), d0 = v3unit(v3add(v3add([0, 0, 0], n, out), down, 1 - out)), fall = v3unit([-0.12 * Math.sin(phi) + dice(-0.14, 0.14), -1, 0.10 + 1.6 * Math.max(0, long - 0.03) + dice(-0.08, 0.08)]), d1 = v3unit(v3mix(down, fall, s < 0.45 ? 1 : 0.55));
      const k = S.wild ? 6 : 4, o = { w: S.wild ? dice(0.007, 0.012) : coil ? Math.min(dice(0.009, 0.014), 0.002 + 0.8 * long) : dice(0.005, 0.010), kind: coil ? COIL : STRAND, fine: coil ? 2.3 : 1.8, thin: 0.08 + 0.45 * (1 - g), root: low ? 0.3 : 0.16, deep: 0.28, deepTip: S.wild ? dice(0.05, 0.35) : dice(0.05, 0.25), tip: 0.4, thinTip: coil ? 0.7 : 0.85, u: dice(0, 1), v0: dice(0, 0.4), roll: coil ? dice(-1.2, 1.2) : dice(-0.5, 0.5), edge: coil ? [0.55, 0.55] : i & 1 ? [0.75, 0.35] : [0.35, 0.75] }, pts = [], wv = S.wild ? 0.004 : 0.0010, ph = dice(0, 6.28);
      let p = v3add(p0, n, 0.0004); for (let q = 0; q <= k; q++) { const t = v3unit(v3mix(d0, d1, sm01(q / k * 1.3))); if (q) p = v3add(p, t, long / k); const side = v3unit(v3x(n, t)); pts.push(lockAt(o, v3add(p, side, wv * Math.sin(ph + q * 1.4) * (q / k)), n, q / k)); }
      hairLock(Y, pts, o);
    }
  }
  function beardLip(Y, F, M, thin, dice, far, coil) {
    const fk = F.id, K = M.at, L = [0]; let len = 0; for (let i = 1; i < K.length; i++) L.push(len += Math.hypot(K[i][0] - K[i - 1][0], K[i][1] - K[i - 1][1]));
    const at = (a) => { const q = a * len, o = [0, 0, 0]; let i = 1; while (i < K.length - 1 && L[i] < q) i++; const f = (q - L[i - 1]) / (L[i] - L[i - 1]), p0 = K[Math.max(0, i - 2)], p1 = K[i - 1], p2 = K[i], p3 = K[Math.min(K.length - 1, i + 1)];
      for (let k = 0; k < 3; k++) { const m1 = i > 1 ? (p2[k] - p0[k]) / 2 : k ? 0 : p2[k] - p1[k], m2 = i < K.length - 1 ? (p3[k] - p1[k]) / 2 : p2[k] - p1[k], f2 = f * f, f3 = f2 * f; o[k] = (2 * f3 - 3 * f2 + 1) * p1[k] + (f3 - 2 * f2 + f) * m1 + (3 * f2 - 2 * f3) * p2[k] + (f3 - f2) * m2; } return o; };
    const skin = (x, y) => { const z = faceZ(fk, x, y); return [z, _fz.n.slice()]; };
    // along the strip (a, 0 the middle .. 1 its end) and across it (v, 1 under the nose .. -1 at the lip), h thick over the skin
    const spot = (sg, a, v, h) => { const c = at(a), c0 = at(Math.max(0, a - 0.02)), c1 = at(Math.min(1, a + 0.02)), tx = c1[0] - c0[0], ty = c1[1] - c0[1], tl = Math.hypot(tx, ty) || 1, x = Math.max(0, c[0] - ty / tl * c[2] * v), y = c[1] + tx / tl * c[2] * v, [z, n] = skin(sg * x, y); return [[(sg * x + n[0] * h) * HM[0], (y + n[1] * h * 0.4) * HM[1], (z + n[2] * h) * HM[2]], hairUnit(n[0] / HM[0], n[1] / HM[1], n[2] / HM[2])]; };
    const NT = far ? 5 : 8, NV = far ? 2 : 4, R = NV + 1, base = Y.P.length / 3, G = []; for (let i = -NT; i <= NT; i++) for (let j = 0; j < R; j++) { const v = 1 - 2 * j / NV, a = Math.abs(i) / NT; G.push(spot(i < 0 ? -1 : 1, Math.min(1, a + 0.06 * (1 - v) * sm01(a / 0.25) * (1 - a)) * (far ? 0.92 : 1), v * (far ? 0.8 : 1), 0.0022 + M.th * 0.42 * Math.sin(Math.PI * cl01(0.12 + 0.76 * j / NV)) * (1 - 0.72 * sm01((a - 0.42) / 0.40)))); }
    for (let i = 0; i <= 2 * NT; i++) for (let j = 0; j < R; j++) { const k = i * R + j, a = Math.abs(i - NT) / NT, e = far ? (M.n ? 0 : 0.4) : Math.max([0.94, 0.22, 0, 0.12, 0.80][j], sm01((a - 0.72) / 0.28), 0.30 * (1 - sm01(a / 0.10))), t = v3add(G[i * R + Math.min(NV, j + 1)][0], G[i * R + Math.max(0, j - 1)][0], -1), o = G[(i < NT ? Math.max(0, i - 1) : Math.min(2 * NT, i + 1)) * R + j][0]; Y.put(G[k][0], G[k][1], coil ? 0.5 + (i - NT) * 0.044 : i * 0.10 - 0.3, j * (coil ? 0.062 : 0.035), M.n ? 0.3 : 0, 1 - (1 - thin) * (1 - e), v3add(t, v3add(o, G[k][0], -1), 0.5), coil ? COIL : CROPPED); }
    hairMesh(Y, base, 2 * NT + 1, R, far ? null : [2, 2]); if (far) return;
    for (let i = 0; i < 2 * M.n; i++) {
      const sg = i & 1 ? 1 : -1, a0 = 0.02 + 0.90 * Math.pow(((i >> 1) + dice(0, 1)) / M.n, 0.9), v0 = dice(-0.1, 0.95), run = lerpN(0.16, 0.10, a0) * dice(0.8, 1.4) * (len < 0.13 ? 1.4 : 1), v1 = Math.max(-1.02, v0 - dice(0.9, 1.7)), pts = [], o = { w: dice(0.0035, 0.0065), kind: coil ? COIL : STRAND, fine: coil ? 2.3 : 1.8, thin: 0.12, root: 0.2, deep: 0.28, deepTip: dice(0.05, 0.25), tip: 0.35, thinTip: 0.85, u: dice(0, 1), v0: dice(0, 0.4), roll: dice(-0.5, 0.5), edge: [0.6, 0.6] };
      const th = M.th * (0.55 + 0.45 * sm01(a0 / 0.12)) * (1 - 0.68 * sm01((a0 - 0.42) / 0.4)) * dice(0.7, 1.15);
      for (let q = 0; q <= 4; q++) { const s = q / 4, [p, n] = spot(sg, Math.min(1, a0 + run * s), lerpN(v0, v1, Math.pow(s, 1.2)), 0.001 + th * sm01(s * 2.2) * (1 - 0.35 * s)); pts.push(lockAt(o, p, n, s)); }
      hairLock(Y, pts, o);
    }
  }
  // (a "+" after it: the hair is coily; a few days of it is no coil yet)
  function beardStyle(style, coily) { const st = String(style).replace("+", ""); return (BEARDS[st] || st === "longstache" ? st : "moustache") + ((coily || st !== style) && st !== "stubble" ? "+" : ""); }
  /* (tier as a head's: 0 near, with its middle one along; 2 for a crowd's middle head, the corners that one draws and no
     others; 1 far, the growth and the lip alone: a closed shape that needs none of the hair's shader) */
  function beardGeometry(style, form, tier) {
    const fk = HEAD_FORMS[form] ? form : "m", st = beardStyle(style), name = st.replace("+", ""), coil = name !== st;
    if (tier === 2) return shared("beard|" + st + "|" + fk + "|mid", function () { const g = beardGeometry(st, fk, 0); return g._midIx ? hairOnly(g, g._midIx) : g; });
    return shared("beard|" + st + "|" + fk + (tier ? "|far" : ""), function () {
      const F = HEAD_FORMS[fk], S = BEARDS[name], seed = name.length * 7 + fk.charCodeAt(0); hairUnits(F); const Y = hairYarn(), dice = hairDice(seed), far = !!tier;
      if (S) { const K = beardSkin(F, S, seed); beardGrowth(Y, K, S, far, coil); if (S.n && !far) beardLocks(Y, K, S, dice, coil); }
      beardLip(Y, F, MOUSTACHES[S ? S.lip : name === "longstache" ? "long" : "plain"], S ? S.thin : 0.06, dice, far, coil);
      return Y.geo();
    });
  }
  // the same on one man's face
  function beardOn(style, form, tier, id, alive) { const b = beardGeometry(style, form, tier), g = FC.carry(b, form, id, alive); g._cbzFrom = b; if (b._midIx) hairMid(g, b._midIx); return g; }
  function beardFit(rig, preview = false) {
    const R = rig.faceRest, m = rig.skinSlots && rig.skinSlots.beard && rig.skinSlots.beard[0]; if (!m || !R || !R.beard || !m.geometry || !m.geometry._shared) return;
    let g = R.near && !R.mid ? nearFace(R.id).beard(R.beard) : crowdBeard(R.beard, R.id, R.form, R.near ? 2 : 1); if (rig._hairMid && g._cbzMid) g = g._cbzMid;
    if (rig._hw && CBZ.headwear) g = CBZ.headwear.beardUnder(rig, g);      // (a chin strap lies in it)
    if (preview) return;
    if (R.near && !g._cbzFace && !(g._cbzFrom && g._cbzFrom._cbzFace)) m.userData.hairCrowd = g;
    if (m.geometry !== g) { m.geometry = g; m.updateMorphTargets(); if (!g.morphAttributes.position) m.morphTargetInfluences = undefined; }
    if (beardNear(R.beard)) showNow(m, !!R.near && !R.mid && !rig._hairMid && !m.userData._cbzDetailSuppressed);
  }
  /* A beard is not quite the colour of the hair over it: warmer where hair is
     brown or fair, and it goes grey first (old: 0 .. 1) */
  function beardTone(hex, old) {
    const l = lumOf(hex), r = hex >> 16 & 255, b = hex & 255, warm = l > 0.08 && r > b * 1.25 ? 0.16 : 0; return mixHex(mixHex(hex, 0x7a3c1c, warm), 0x8e8983, l < 0.5 ? 0.45 * (old || 0) : 0);
  }
  // what a beard style is made of: the mesh (none for stubble) and the shade it lays on the skin under it
  // (grey and fair hair shows hardly any)
  const beardHas = (style) => !!style, beardNear = (style) => /^stubble/.test(style || "");
  // whose hair is coily: it says so itself, or his family's is and it is cut short
  const coilyHair = (styleId, skinHex, her) => /^(afro|curly|locs|braids|cornrows)$/.test(styleId) || (her === "black" || her === "caribbean" || (!her || her === "mixed" || her === "carlatino") && lumOf(skinHex) < 0.42);
  // the name of a cut on such a head (a "+" after it, as a beard has: HAIR_MAKE)
  const cutOn = (styleId, coily) => coily && HAIR_MAKE[styleId + "+"] ? styleId + "+" : styleId;
  const beardGrown = (style, hex) => (style && !/^(goatee|moustache|longstache)$/.test(style) && lumOf(hex) < 0.52 ? (style === "stubble" ? 1 : 2) : 0);
  const headShade = (R) => (R.shade | 0) + 8 * (R.grown | 0) + 32 * (R.top | 0);
  /* ==== THE ANKLE ===========================================================
     A leg used to end in a shoe bolted to the SHIN (no ankle), with the shin
     tube running on inside it down to the sole line — the tube's end dome
     came out through the heel and sole, which is what you saw on a man lying
     with his feet toward you. Now the leg has an ankle: a `foot` group at the
     pivot inside the knee group (leg.userData.foot, rig.feet), the shoe lives
     in it (entities/footwear.js dresses it by role), and the shin is re-baked
     to END inside the shoe (humanSetShinEnd): bare skin at the pivot, a
     trouser leg at the style's hem. animChar's ankle solve (ankleSolve,
     below) poses it. The sole's bottom sits exactly on the floor when the
     leg is straight: hip -> knee is legUp - LIMB_TUCK, knee -> sole is
     legLo + LIMB_TUCK, so hip -> sole = legUp + legLo = hipY. */
  function addFoot(leg, P, lod) {
    const lw = P.legW * (P.shinK || 0.9);
    const H = P.shoeH * 0.8 + 0.03;
    const sole = -(P.legLo + LIMB_TUCK);                   // the sole's bottom, knee frame
    const aY = CBZ.footwear ? CBZ.footwear.ANKLE_Y : 0.52;
    const foot = new THREE.Group();
    foot.name = "ankle";
    foot.position.set(0, sole + aY * H, 0);
    foot.userData.dims = { W: lw * 1.06, H: H, D: lw * 1.62, sole: sole };
    foot.userData.flex = [-0.35, 0.7];
    foot.userData.lod = lod;
    leg.userData.low.add(foot);
    leg.userData.foot = foot;
    return foot;
  }
  /* The lower leg ends `len` below the knee (its loft is re-baked; the paint
     band and the box it reports are unchanged). footwear.js calls this so
     the leg always ends INSIDE whatever shoe it wears. */
  function setShinEnd(leg, len) {
    const m = leg && leg.userData && leg.userData.lower, spec = m && m.userData.limb;
    if (!spec || !(len > 0.05)) return;
    if (Math.abs(spec.len - len) < 1e-6) return;
    spec.len = len;
    const flat = m.userData._cbzFlat;
    if (flat && flat.g && flat.g.userData && flat.g.userData.limb) flat.g = limbBake(spec, spec.lod, null);
    if (m.geometry && m.geometry.userData && m.geometry.userData.limb) m.geometry = limbGeometry(m);
  }
  CBZ.humanSetShinEnd = setShinEnd;

  /* ---- DEFAULT FEATURES (pure functions of the colours asked for) ---------
     No RNG lives in this file (see hairStyleFor), so a body built without
     heritage.js's look still gets believable features DETERMINISTICALLY from
     the skin + hair it was given: darker skin -> brown eyes, fairer skin ->
     a spread of hazel/blue/green/grey. */
  const EYE_COLOURS = { brown: 0x4a2c18, dark: 0x2a1a10, hazel: 0x6b5028, green: 0x4d6a3a, blue: 0x4a6f9a, grey: 0x6f7c86, amber: 0x7a5220 };
  function hashN(a, b) { let h = (Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35)) >>> 0; h ^= h >>> 15; return h >>> 0; }
  function lumOf(hex) { return (0.299 * ((hex >> 16) & 255) + 0.587 * ((hex >> 8) & 255) + 0.114 * (hex & 255)) / 255; }
  function mixHex(a, b, t) {
    const ar = a >> 16 & 255, ag = a >> 8 & 255, ab = a & 255, br = b >> 16 & 255, bg = b >> 8 & 255, bb = b & 255;
    return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
  }
  // his eyes: his people's (a black-haired Korean had blue ones by the lightness of his skin)
  function defaultEye(skin, hair, c) {
    const h = hashN(skin ^ (c ? bodySalt(c) : 0), hair), her = kinOf(c || {}, skin, hair);
    return EYE_COLOURS[CBZ.heritageEye ? CBZ.heritageEye(her, h) : her === "white" ? ["brown", "hazel", "blue", "green", "grey"][h % 5] : h % 5 ? "dark" : "brown"];
  }
  function browTone(hair, skin) { const h = lumOf(hair) > 0.30 ? mixHex(hair, 0x2a1f16, 0.50) : hair; return mixHex(h, skin, 0.16); }     // (the skin shows between the hairs)

  /* ---- HAIR -------------------------------------------------------------
     Every cut is ONE merged, cached, indexed geometry per (style, head size,
     tier) in the neck frame and one hair-colour material, so a crowd's hair
     pools (pedinstance.js). It is hair because of what it is made of:
       a CAP that grows out of the skin: sparse at the hairline, closed a
       centimetre in, thin where clippers went (hairCap);
       LOCKS rooted all over it, lying over one another the way the cut is
       combed, and a few loose hairs that break the outline (combLock, sweepLock,
       hairWisps);
       a DRAPE for what hangs, off the parting, over the ears, behind the
       shoulders (hairDrape), ROPES for locs, plaits, tails and buns (hairRope);
     and what each of them shows is a strand map read by the pixel, lit along
     the strands (world/materials.js hairMat): the map says where a hair is, the
     record on each corner how thin it grows there, how deep in the hair it lies
     and which way it is combed.
     A new cut is one entry in HAIR_MAKE and its name here. Everything is asked
     of the head it grows on (skullG by hairR, hairlineDir, earSpot): nothing
     knows where the skin is.
     Built at the adult unit head (face frame: skull centre (0, 0.30, 0), +z the
     face) and scaled by S/0.60. Three tiers: near, its middle one (the same
     corners, a third of the triangles: hairTier) and `far` (setHairLod), which
     is a closed shape in the same colour and outline and needs none of the
     hair's own shader (city/vehicles.js, entities/crowdgpu.js).
     HATS press a clone of this down (headwear.js compressHair); what hangs is
     attached below the crown, so it shows under a brim. */
  // (long: it stands off the head, 2 it hangs below the neck, so a tied cloth goes over it, not on it; hat: what it is worn as under a crown;
  // far: the outline it has in the crowd, on the man's body, on the woman's: entities/crowdgpu.js BODIES)
  const HAIR_STYLES = {
    buzz: { far: "buzz pixie" }, short: { far: "short pixie" }, crop: { far: "short pixie" }, fade: { far: "buzz pixie" }, messy: { far: "short pixie" }, slick: { far: "short pixie" }, swept: { far: "short pixie" },
    receding: { far: "short pixie" }, balding: { far: "balding pixie" },
    bob: { long: 1, far: "bob bob" }, pixie: { hat: "short", far: "short pixie" }, long: { long: 2, far: "long long" }, straight: { long: 2, far: "long long" }, waves: { long: 2, far: "long long" },
    pony: { long: 2, hat: "ponylow", far: "long bun" }, ponylow: { long: 2, far: "long bun" }, bun: { long: 1, hat: "knot", far: "long bun" }, lowbun: { long: 1, hat: "knot", far: "long bun" }, pigtail: { long: 1, far: "long bun" },
    afro: { long: 1, hat: "curly", far: "afro afro" }, curly: { far: "curly afro" }, curls: { long: 2, far: "long curls" }, locs: { long: 2, far: "long long" }, braids: { long: 2, far: "long long" }, cornrows: { far: "buzz bun" },
  };
  /* WHO WEARS WHAT. GROWS: how hair grows, by heritage, in parts of straight, wavy, curly, coily. WORN: the cuts it is worn in,
     by how it grows and by whom: m and f grown, 5 past fifty, 6 past sixty-five, t in their teens, c children. LIKES: what a
     people wears more than its hair alone would say. */
  const GROWS = { black: [0, 0, 1, 9], caribbean: [0, 0, 1, 9], white: [5, 4, 1, 0], easteuro: [7, 3, 0, 0], latino: [5, 4, 1, 0], centralam: [7, 3, 0, 0], carlatino: [2, 3, 4, 2], mexican: [7, 3, 0, 0],
    eastasian: [9, 1, 0, 0], seasian: [8, 2, 0, 0], filipino: [7, 3, 0, 0], native: [9, 1, 0, 0], islander: [3, 4, 3, 0], mideast: [3, 5, 2, 0], southasian: [5, 4, 1, 0], mixed: [2, 3, 4, 2] };
  const WORN = [{
    m: "short 5 crop 3 buzz 2.5 fade 2 swept 3 messy 2.5 slick 1.5 receding .8 long .3", m5: "short 4 receding 3.5 buzz 2.5 swept 1.5 crop 1.5 balding 1.5 slick 1", m6: "balding 4 receding 3.5 short 3 buzz 2 swept 1",
    mt: "messy 4 crop 3 short 3 swept 2 fade 2 buzz 1", mc: "crop 4 short 4 messy 2 buzz 1.5",
    f: "straight 4 long 3 bob 2.5 pony 3 ponylow 1.5 lowbun 1.5 bun 1 waves 1 pixie .8", f5: "bob 4 pixie 2.5 lowbun 2.5 waves 1.5 ponylow 1.5 long 1 straight 1 bun .5", f6: "bob 4 pixie 3.5 lowbun 3 curly 1 ponylow .5",
    ft: "straight 4 long 4 pony 4 ponylow 2 waves 1.5 bob 1.5 bun 1", fc: "pigtail 3 pony 3 bob 2.5 long 1.5 ponylow 1 bun .7",
  }, {
    m: "short 4 messy 3.5 swept 3 crop 2 fade 2 buzz 1.5 slick 1.2 receding .8 long .5", m5: "short 4 receding 3.5 swept 2 buzz 2 balding 1.5 messy 1 slick 1", m6: "balding 4 receding 3.5 short 3 buzz 2 swept 1",
    mt: "messy 5 short 3 swept 2 crop 2 fade 2 buzz 1", mc: "messy 4 crop 3 short 3 buzz 1",
    f: "waves 4.5 long 3 pony 2.5 bob 1.5 lowbun 1.5 ponylow 1 bun 1 pixie .6", f5: "bob 3.5 waves 2.5 pixie 2.5 lowbun 2.5 ponylow 1 long 1 bun .5", f6: "bob 3.5 pixie 3.5 lowbun 3 curly 1.5",
    ft: "waves 4 long 4 pony 4 ponylow 1.5 bun 1 bob 1", fc: "pigtail 3 pony 3 long 2 bob 2 ponylow 1 bun .7",
  }, {
    m: "curly 4 fade 3 short 1 messy 1 buzz 1.2 crop .8 afro .4", m5: "curly 2.5 receding 2.5 buzz 2.5 balding 1.5 short 1.5", m6: "balding 4 receding 2.5 buzz 2 curly 1.5",
    mt: "curly 5 fade 3 messy 1.5 buzz 1", mc: "curly 5 crop 2 buzz 1",
    f: "curls 5 bun 1.5 lowbun 1.5 pony 1.5 curly 1 waves 1 afro .5", f5: "curls 2.5 curly 2.5 lowbun 2 bob 1 pixie .8", f6: "curly 4 lowbun 2 pixie 1.5", ft: "curls 6 bun 2 pony 2 waves 1", fc: "curls 3 pigtail 2 bun 2 curly 1.5",
  }, {
    m: "fade 5 buzz 4 short 2.4 locs 1.4 curly 1.3 cornrows 1.2 afro 1 braids .4 receding .4", m5: "buzz 4.5 short 2.5 fade 2 balding 2 receding 1.2 curly .8 locs .5", m6: "balding 4 buzz 3.5 short 2.5 receding 1.2 curly .6",
    mt: "fade 5 short 2 buzz 2 curly 1.8 cornrows 1.5 locs 1.2 afro 1", mc: "buzz 3.5 short 3 fade 2 curly 1.5 cornrows 1.2",
    f: "braids 4 afro 2.2 curly 2 bun 2 curls 1.5 locs 1.2 cornrows 1 lowbun 1 bob 1 straight 1 short .8 buzz .3", f5: "curly 2.5 short 2 afro 2 braids 1.5 bun 1.5 lowbun 1.5 bob 1 locs .8", f6: "curly 3 short 3 lowbun 2 afro 1.5 bob .8",
    ft: "braids 5 afro 2 bun 2 curls 1.5 cornrows 1.5 locs 1 straight .8", fc: "braids 3 afro 2 bun 2 curly 1.5 cornrows 1.5",
  }];
  const LIKES = { caribbean: { m: "locs 5 fade 3 buzz 2.5 short 1.5 cornrows 1 afro 1 curly .7", f: "braids 4 locs 3 afro 2 bun 2 curly 1.5 cornrows 1" }, latino: { m: "fade 4 buzz 3 crop 2.5 short 2.5 slick 2.5 swept 1.5 messy 1 curly .7 receding .5" },
    centralam: { m: "crop 4 fade 3 short 3.5 buzz 2.5 slick 1.5 swept 1 messy 1" }, mexican: { m: "short 4.5 crop 3.5 fade 2 buzz 2 slick 1.5 swept 1.5 messy 1 receding .5" }, easteuro: { m: "buzz 4 crop 3 short 3 fade 2 swept 1.5 messy 1 slick 1 receding 1" },
    eastasian: { m: "messy 4 short 4 swept 3 crop 2.5 fade 2 buzz 1 slick .8 long .3" }, southasian: { m: "short 5 swept 2.5 slick 2 messy 2 fade 1.5 curly 1.2 crop 1 receding .8 buzz .6", f: "long 5 straight 4 lowbun 3 ponylow 3 waves 2 pony 1 bob 1 bun 1" },
    islander: { m: "buzz 3 fade 2.5 short 2 curly 2 lowbun .8 bun .8 crop 1" },
    native: { m: "long 2.5 straight 1.5 ponylow 3.5 braids .5 short 2 buzz 1", m5: "ponylow 3 long 2.5 short 2.5 receding .7", m6: "ponylow 3 long 2 short 3 receding 1" } };
  const wornCache = Object.create(null), wornList = (str) => wornCache[str] || (wornCache[str] = str.split(" ").reduce((L, t, i) => { if (i & 1) L[L.length - 1][1] = +t; else L.push([t, 0]); return L; }, []));
  const dealt = (list, r) => { let t = 0; for (const q of list) t += q[1]; let x = r * t; for (const q of list) if ((x -= q[1]) <= 0) return q[0]; return list[list.length - 1][0]; };
  /* CBZ.hairPick(who): a cut for somebody. who: {heritage (or skin, a colour), fem, age, roll}, roll his own stream () -> 0..1, or
     a whole number he is known by (asked twice, the same cut). long: true, false or 2 (HAIR_STYLES), if it has to be; yard: in
     a prison, where the clippers do most of it. */
  function hairPick(o) {
    let s = (o.roll | 0) >>> 0; const r = typeof o.roll === "function" ? o.roll : () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const L = o.skin != null ? lumOf(o.skin) : 0.8, G = GROWS[o.heritage] || (L < 0.42 ? [0, 0, 1, 9] : L < 0.56 ? [3, 3, 3, 1] : L < 0.68 ? [6, 4, 1, 0] : [5, 4, 1, 0]);
    const how = +dealt(G.map((w, i) => [i, w]), r()), age = o.age == null || !isFinite(o.age) ? 30 : o.age, who = (o.fem ? "f" : "m") + (age < 13 ? "c" : age < 20 ? "t" : age >= 65 ? "6" : age >= 50 || (age >= 40 && r() < 0.4) ? "5" : "");
    let list = wornList((LIKES[o.heritage] && LIKES[o.heritage][who]) || WORN[how][who]);
    if (o.long != null) { const only = list.filter((q) => { const l = HAIR_STYLES[q[0]].long | 0; return o.long === 2 ? l === 2 : !!l === !!o.long; }); if (only.length) list = only; }
    if (o.yard) list = list.map((q) => [q[0], q[1] * (q[0] === "buzz" ? 2.6 : 1)]);
    return dealt(list, r());
  }
  CBZ.hairPick = hairPick;

  // ---- the head the hair is fitted to (face frame, unit head) --------------
  const HAIR_CY = 0.30;
  // (< 0 inside; as good as a distance near the skin: the level set's gradient is ~3.6 a unit)
  // THE HEAD BEING DRESSED: hair is built per head, a man's, a woman's or a
  // child's (one for all three stood a finger off a narrow one's temples).
  // Headsize says which: 0.60 a man, 0.55 a woman, less a child.
  // (_hairKid: anyone still growing, whatever size his head is. A teenager's
  // head is as big as a grown one's, his haircut is not re-cut with theirs.)
  let _hairHead = HEAD_FORMS.m, HAIR_EAR = null, _hairKid = false;
  // (a0 .. a1 the azimuths of its front and its back where it leaves the head)
  function earBox(F) { if (F.earBox) return F.earBox; const E = earSpot(F), z0 = E.zc - E.W / 2, z1 = E.zc + E.W / 2; return (F.earBox = { x0: E.x0, x1: E.x1, y0: E.yc - E.H / 2, y1: E.yc + E.H / 2, z0, z1, a0: Math.atan2(E.x0, z1), a1: Math.atan2(E.x0, z0) }); }
  const HM = [0, 0, 0], hairUnits = (F) => { for (let a = 0; a < 3; a++) HM[a] = FD.unit[F.id === "kid" ? "c" : F.id][a] / 1000; };      // (metres to a unit of the head at hand)
  function hairFor(S) {
    _hairKid = Math.abs(S - ADULT_M.headSize) > 1e-6 && Math.abs(S - ADULT_F.headSize) > 1e-6;
    _hairHead = S >= 0.575 ? HEAD_FORMS.m : S >= 0.53 ? HEAD_FORMS.f : HEAD_KID;
    hairUnits(_hairHead); HAIR_EAR = earBox(_hairHead);
    return (S >= 0.575 ? "m" : S >= 0.53 ? "f" : "c") + (_hairKid ? "~" : "");
  }
  function hairSkullSdf(x, y, z) { return skullG(_hairHead, x, y, z, 0) * 0.27; }
  // the ear (headGeometry's EARS, largest form, flared back rim included)
  const HAIR_EAR_M = 0.014;                       // clearance hair keeps off an ear
  // (and the neck under it: the hair of a nape lies in the hollow, it is not a ledge over it)
  const hairNeck = (x, z) => { const C = _hairHead.column; return Math.hypot(x / (C[0] * 0.95), (z - C[2]) / (C[1] * 0.95)) - 1; };
  function hairIn(x, y, z, ears) {
    if (skullIn(_hairHead, x, y, z, 0) || (z < 0 && y < 0.24 && y > -0.05 && hairNeck(x, z) < 0)) return true;
    return ears && hairEar(x, y, z);
  }
  function hairEar(x, y, z) {
    const E = HAIR_EAR, m = HAIR_EAR_M, ax = x < 0 ? -x : x;
    return ax > E.x0 - m && ax < E.x1 + m && y > E.y0 - m && y < E.y1 + m && z > E.z0 - m && z < E.z1 + m;
  }
  // how far along a unit ray from o the head (+ ears) ends for good
  function hairReach(ox, oy, oz, dx, dy, dz, ears) {
    let last = 0;
    for (let k = walkFrom(WALK_HAIR, ox, oy, oz, dx, dy, dz); k >= 0; k--) { const t = WALK_HAIR[k]; if (hairIn(ox + dx * t, oy + dy * t, oz + dz * t, ears)) { last = t; break; } }
    let lo = last, hi = last + 0.01;
    const at = function (t) { const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t, s = skullG(_hairHead, x, y, z, 0); return z < 0 && y < 0.24 && y > -0.05 ? Math.min(s, hairNeck(x, z)) : s; };
    if (!ears || !(hairEar(ox + dx * lo, oy + dy * lo, oz + dz * lo) || hairEar(ox + dx * hi, oy + dy * hi, oz + dz * hi))) {
      // (the skin itself is straight over a centimetre: two lines through it, where twelve halvings stood)
      const a = at(lo), b = at(hi);
      if (a < 0 && b > 0) {
        const m = lo + 0.01 * a / (a - b), c = at(m);
        return c < 0 ? m + (hi - m) * c / (c - b) : lo + (m - lo) * a / (a - c);
      }
    }
    for (let i = 0; i < 8; i++) {                    // (to four hundredths of a millimetre)
      const m = (lo + hi) / 2;
      if (hairIn(ox + dx * m, oy + dy * m, oz + dz * m, ears)) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }
  const hairR = (d, ears) => hairReach(0, HAIR_CY, 0, d[0], d[1], d[2], ears);
  const hairRho = (a, y) => hairReach(0, y, 0, Math.sin(a), 0, Math.cos(a), true);
  function hairUnit(x, y, z) { const l = Math.sqrt(x * x + y * y + z * z) || 1e-9; return [x / l, y / l, z / l]; }
  function hairDir(a, e) { const c = Math.cos(e); return [Math.sin(a) * c, Math.sin(e), Math.cos(a) * c]; }
  function hairSlerp(d0, d1, v) {
    const dot = Math.max(-1, Math.min(1, d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2]));
    const om = Math.acos(dot);
    if (om < 1e-4) return hairUnit(lerpN(d0[0], d1[0], v), lerpN(d0[1], d1[1], v), lerpN(d0[2], d1[2], v));
    const s = Math.sin(om), a = Math.sin((1 - v) * om) / s, b = Math.sin(v * om) / s;
    return hairUnit(d0[0] * a + d1[0] * b, d0[1] * a + d1[1] * b, d0[2] * a + d1[2] * b);
  }
  // deterministic jitter (appearance is seed-pure: no Math.random in hair)
  function hairHash(i, j) { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }
  // a smooth curve through [x, y] keys (x ascending), held at both ends, that never swings past one of them
  function hairKeys(K, x) {
    const n = K.length; if (x <= K[0][0]) return K[0][1]; if (x >= K[n - 1][0]) return K[n - 1][1];
    let M = K.slope; if (!M) {
      M = K.slope = new Float64Array(n); const d = (i) => (K[i + 1][1] - K[i][1]) / (K[i + 1][0] - K[i][0]);
      for (let i = 1; i < n - 1; i++) { const a = d(i - 1), c = d(i), h0 = K[i][0] - K[i - 1][0], h1 = K[i + 1][0] - K[i][0]; M[i] = a * c <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / c); }
      M[0] = 0; M[n - 1] = 0;
    }
    let i = 0; while (x > K[i + 1][0]) i++;
    const h = K[i + 1][0] - K[i][0], t = (x - K[i][0]) / h, u = 1 - t; return u * u * (1 + 2 * t) * K[i][1] + t * t * (3 - 2 * t) * K[i + 1][1] + h * t * u * (u * M[i] - t * M[i + 1]);
  }
  /* HAIRLINES: the height of the edge of the scalp by |azimuth| (0 = the middle of
     the forehead, PI = the nape), and one line for all of it: the skin's shade
     (FC.hooks.scalp), every cut and the hats that ask. "m": a soft M, back at the
     temples, forward again at their points, a straight sideburn in front of the ear;
     "f": a rounded front, a little lower in the middle, that comes down to a wisp there. Over the ear both are led round
     the one this head has, half a centimetre off it (scalpEdge). */
  const HAIRLINES = {
    m: [[0, 0.486], [0.14, 0.490], [0.34, 0.504], [0.54, 0.514], [0.68, 0.507], [0.82, 0.482], [0.95, 0.440], [1.05, 0.392], [1.10, 0.340], [1.14, 0.288], [1.19, 0.256], [1.27, 0.247], [1.45, 0.247],
        [1.88, 0.240], [1.96, 0.204], [2.06, 0.168], [2.22, 0.138], [2.46, 0.119], [2.75, 0.111], [Math.PI, 0.108]],
    f: [[0, 0.491], [0.12, 0.496], [0.26, 0.503], [0.40, 0.504], [0.56, 0.492], [0.72, 0.466], [0.86, 0.436], [1.00, 0.402], [1.10, 0.372], [1.18, 0.328], [1.25, 0.290], [1.32, 0.272], [1.45, 0.268],
        [1.82, 0.226], [1.90, 0.192], [2.00, 0.160], [2.17, 0.135], [2.44, 0.119], [2.75, 0.111], [Math.PI, 0.108]],
  };
  function scalpEdge(line, aa, E) {
    const y = hairKeys(HAIRLINES[line], aa), a0 = E.a0 - 0.12, a1 = E.a1 + 0.10, t = (aa - a0) / (a1 - a0) * 2 - 1;
    return t <= -1 || t >= 1 ? y : Math.max(y, E.y0 + (E.y1 + 0.026 - E.y0) * Math.sqrt(1 - Math.pow(Math.abs(t), t < 0 ? 2.6 : 3.0)));
  }
  // how far it has gone back on a man who is losing it
  const goneBack = (aa) => 0.052 * sm01((aa - 0.10) / 0.40) * (1 - sm01((aa - 0.88) / 0.26)) + 0.014 * (1 - sm01(aa / 0.5));
  // and the height where a horseshoe begins to thin out upwards: low at the temple, high over the ear, lower again behind
  const HORSESHOE = [[0.85, 0.292], [1.05, 0.345], [1.30, 0.396], [1.75, 0.412], [2.40, 0.378], [3.2, 0.338]], horseshoe = (aa) => hairKeys(HORSESHOE, aa);
  // where hair begins: a few millimetres outside it, single and short
  const hairEdge = (line, aa) => scalpEdge(line, aa, HAIR_EAR) - 0.012;
  // the skull direction where the hairline crosses azimuth a
  function hairlineDir(a, yh) {
    // (halved until it is near and then drawn a line through: twenty halvings of a whole head, each with a walk to the
    // skin of its own, for every column of a haircut, were half of what a new head of hair took)
    let lo = -1.35, hi = 1.45, fl = 0, fh = 0;
    const off = function (e) { const d = hairDir(a, e); return HAIR_CY + d[1] * hairR(d, false) - yh; };
    for (let i = 0; i < 6; i++) { const e = (lo + hi) / 2, v = off(e); if (v < 0) { lo = e; fl = v; } else { hi = e; fh = v; } }
    if (!fl) fl = off(lo); if (!fh) fh = off(hi);
    for (let i = 0; i < 3 && fl < 0 && fh > 0; i++) { const e = lo + (hi - lo) * fl / (fl - fh), v = off(e); if (v < 0) { lo = e; fl = v; fh *= 0.5; } else { hi = e; fh = v; fl *= 0.5; } if (Math.abs(v) < 2e-5) return hairDir(a, e); }
    return hairDir(a, fl < 0 && fh > 0 ? lo + (hi - lo) * fl / (fl - fh) : (lo + hi) / 2);
  }

  /* ---- THE LOOM ----------------------------------------------------------
     A head of hair is laid out in METRES (HM: the head's units), a COMB at
     a time: the lines hair runs in over the scalp, from a root (the parting, the
     whorl, the tie of a tail) to the hairline and past it. On the comb lie
       the CAP    the hair next to the skin, over the whole scalp, growing out of
                  bare skin at its border
       LOCKS      strips a finger wide and less, rooted all over it, one over the
                  other, standing off it at their ends
       WISPS      a few hairs each, on edge, that break the outline
     All of it takes the normal of the whole head of hair, bent a little across
     each lock, so it shades as one mass and not as so many ribbons. */
  const HC = [0, HAIR_CY * 0.406, 0];
  const hairDice = (seed) => { let s = (seed * 7919 + 101) % 2147483647; return (a, b) => { s = s * 16807 % 2147483647; return a + (b - a) * (s / 2147483647); }; };
  const v3add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], v3x = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], v3dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], v3unit = (a) => hairUnit(a[0], a[1], a[2]), v3mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], v3len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // (NAP: hair that coils, cut close; its coils are half as wide)
  const STRAND = 1, CROPPED = 0.66, COIL = 0.33, NAP = 0.16;
  function hairYarn() {
    const P = [], N = [], U = [], F = [], I = [], M = [], nets = [], by = (v) => v < 0 ? 0 : v > 1 ? 255 : Math.round(v * 255);
    return {
      P, N, I, M, nets, locks: 0, tail: 0,      // (tail: the first corner that hangs from a tie; what comes before it grows out of the scalp)
      // a corner: place and normal in metres, its place on the hair map, how deep in the hair, how thin it grows, the way it is combed, what grows
      put: function (p, n, u, v, deep, thin, t, kind) {
        let x = n[0] * HM[0], y = n[1] * HM[1], z = n[2] * HM[2], l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l;
        let tx = t[0] / HM[0], ty = t[1] / HM[1], tz = t[2] / HM[2]; const k = tx * x + ty * y + tz * z, a = 1 / Math.max(1 + y, 0.02), b = -x * z * a; tx -= x * k; ty -= y * k; tz -= z * k;
        let q0 = tx * (1 - x * x * a) - ty * x + tz * b, q1 = tx * b - ty * z + tz * (1 - z * z * a); l = (Math.sqrt(q0 * q0 + q1 * q1) || 1) / kind; q0 /= l; q1 /= l;
        P.push(p[0] / HM[0], p[1] / HM[1], p[2] / HM[2]); N.push(x, y, z); U.push(u, v); F.push(by(deep), by(thin), Math.max(0, Math.min(255, Math.round(127.5 + 127.5 * q0))), 128 + Math.round(63 * q1));
        return P.length / 3 - 1;
      },
      quad: function (a, b, c, d) { I.push(a, b, c, b, d, c); },
      // (and of the middle tier, which draws the same corners by a shorter list: hairMid)
      quadM: function (a, b, c, d) { M.push(a, b, c, b, d, c); },
      geo: function () {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(N), 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(U), 2));
        g.setAttribute("bodyFx", new THREE.BufferAttribute(new Uint8Array(F), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(I), 1)); if (M.length) { g._midIx = new THREE.BufferAttribute(new Uint16Array(M), 1); g._nets = nets; } g._tail = this.tail; return g;
      },
    };
  }
  // the nape as it is drawn: the head's solid is a finger's breadth thicker there. How far out of the middle of the skull, 0 for a miss
  function napeAt(F) {
    const id = F.id === "kid" ? "t" : F.id, P = FC.FORM[id], U = FD.unit[id], T = _jawTri || (_jawTri = new Uint16Array(FC.bytes(FD.tri[0]).buffer)), X = [], at = (v) => [P[v * 3] / U[0], P[v * 3 + 1] / U[1] - HAIR_CY, P[v * 3 + 2] / U[2]];
    for (let t = 0; t < T.length; t += 3) { const y = P[T[t] * 3 + 1] / U[1], k = FC.KIND[T[t]]; if (y > 0.26 || P[T[t] * 3 + 2] > 0 || k === 1 || k === 3) continue; const a = at(T[t]), b = v3add(at(T[t + 1]), a, -1), c = v3add(at(T[t + 2]), a, -1); X.push([a, b, c]); }
    return (d) => { let far = 0; for (const [a, b, c] of X) { const p = v3x(d, c), det = v3dot(b, p); if (Math.abs(det) < 1e-9) continue; const u = -v3dot(a, p) / det; if (u < 0 || u > 1) continue; const q = v3x(b, a), v = v3dot(d, q) / det; if (v < 0 || u + v > 1) continue; far = Math.max(far, v3dot(c, q) / det); } return far; };
  }
  // how far the bare skin is from the middle of the skull, by direction: felt out once a head, then read (to a fifth of a millimetre)
  const SKIN_NA = 33, SKIN_NE = 34, SKIN_E0 = -1.22, HAIR_SKIN = new Map(); let _hairSkin = null;
  function hairFeel() {
    let t = HAIR_SKIN.get(_hairHead);
    if (!t) {
      HAIR_SKIN.set(_hairHead, t = new Float32Array(SKIN_NA * SKIN_NE)); const nape = napeAt(_hairHead);
      for (let i = 0; i < SKIN_NA; i++) for (let k = 0; k < SKIN_NE; k++) {
        const az = i / (SKIN_NA - 1) * Math.PI, el = SKIN_E0 + (Math.PI / 2 - SKIN_E0) * k / (SKIN_NE - 1), d = hairDir(az, el); let r = k === SKIN_NE - 1 && i ? t[k] : hairR(d, false);
        if (az > 1.85 && el < -0.36) { const n = nape(d); if (n > 0) r = Math.min(r, n + (_hairHead === HEAD_KID ? 0.004 : 0)); }
        t[i * SKIN_NE + k] = r;
      }
    }
    return (_hairSkin = t);
  }
  function skinR(d) {
    const a = Math.abs(Math.atan2(d[0], d[2])) / Math.PI * (SKIN_NA - 1), e = cl01((Math.asin(d[1] > 1 ? 1 : d[1] < -1 ? -1 : d[1]) - SKIN_E0) / (Math.PI / 2 - SKIN_E0)) * (SKIN_NE - 1);
    const i = Math.min(SKIN_NA - 2, a | 0), k = Math.min(SKIN_NE - 2, e | 0), f = a - i, g = e - k, o = i * SKIN_NE + k, t = _hairSkin;
    return (t[o] * (1 - g) + t[o + 1] * g) * (1 - f) + (t[o + SKIN_NE] * (1 - g) + t[o + SKIN_NE + 1] * g) * f;
  }
  // the way out of the head along d, and the place `off` metres over the skin there
  const hairOut = (d) => hairUnit(d[0] / HM[0], d[1] / HM[1], d[2] / HM[2]);
  function hairOver(d, off) { const r = skinR(d), x = d[0] / HM[0], y = d[1] / HM[1], z = d[2] / HM[2], l = Math.sqrt(x * x + y * y + z * z) || 1e-9; return [d[0] * r * HM[0] + x / l * off, HC[1] + d[1] * r * HM[1] + y / l * off, d[2] * r * HM[2] + z / l * off]; }
  // v3unit(v3mix(a, b, t)) and v3unit(v3add(a, b, k)) into o: hair asks for them by the hundred thousand while the first people are made
  function unitMix(o, a, b, t) { const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t, l = Math.sqrt(x * x + y * y + z * z) || 1e-9; o[0] = x / l; o[1] = y / l; o[2] = z / l; return o; }
  function unitAdd(o, a, b, k) { const x = a[0] + b[0] * k, y = a[1] + b[1] * k, z = a[2] + b[2] * k, l = Math.sqrt(x * x + y * y + z * z) || 1e-9; o[0] = x / l; o[1] = y / l; o[2] = z / l; return o; }
  function setMix(o, a, b, t) { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; }
  const _hv0 = [0, 0, 0], _hv1 = [0, 0, 0], _hvT = [0, 0, 0], _hvM = [0, 0, 0], _hvS = [0, 0, 0], _hvP = [0, 0, 0], _hvN = [0, 0, 0];
  // cropped hair and coils lie on one sheet drawn round the crown, 30 cm to the unit
  function hairSheet(d, k) { const c = Math.max(-1, Math.min(1, d[1] * 0.94 - d[2] * 0.34)), a = Math.acos(c) * 0.096 / 0.30 * (k || 1), x = d[0], z = d[2] * 0.94 + d[1] * 0.34, l = Math.hypot(x, z) || 1; return [0.5 + x / l * a, 0.5 + z / l * a]; }

  /* THE COMB. o: root(t, side) where a line starts (t 0 at the front of the parting
     .. 1 at the back of it), aPart its azimuth, line the HAIRLINES key or a
     function, path(d, d0) the way its line takes to d at the hairline (else the
     shortest), span how far round the head there are lines at all, tied (lines may
     cross over an ear: they are pulled to a tail), T(d, a)
     how high the hair stands off the skin, rise metres it takes to get there from
     the hairline, gap half the width of the parting, partW metres it takes to
     rise beside it.
     A line is a column, fraction 0 at its root .. 1 at the hairline, and on past it. */
  // straight back over the head from d at the brow or the temple, as a comb pulled front to back goes: angle t round the
  // axis through the ears, to where it meets the hairline again behind (0 there .. 1 at d)
  function backLine(line, d) {
    const x = d[0], c = Math.sqrt(1 - x * x), at = (t) => [x, c * Math.sin(t), c * Math.cos(t)], t1 = Math.atan2(d[1], d[2]); let t0 = 3.95;
    while (t0 > 1.9) { const q = at(t0); if (hairY(q) > hairEdge(line, Math.abs(Math.atan2(q[0], q[2]))) + 0.002) break; t0 -= 0.02; }
    return (v) => at(lerpN(t0, t1, v));
  }
  // brushed aside: over the brow the lines come down slantwise, all of them the same way (by: radians, + to his left), round the ears and behind straight
  const brushed = (by) => (d1, d0) => {
    const k = by * (1 - sm01(Math.abs(Math.atan2(d1[0], d1[2])) / 1.4)); if (Math.abs(k) < 0.01) return null;
    return (v) => { const d = hairSlerp(d0, d1, v), w = -k * (1 - v) * sm01(v / 0.15), c = Math.cos(w), s = Math.sin(w); return [d[0] * c + d[2] * s, d[1], d[2] * c - d[0] * s]; };
  };
  function hairComb(o) {
    const rows = o.rows, R = rows.length, aP = o.aPart || 0, TAU = 2 * Math.PI, A = [];
    const low = _hairHead === HEAD_FORMS.f && !_hairKid ? 0.015 : 0;                                      // (a woman's starts a little lower on the brow)
    const edge = typeof o.line === "function" ? o.line : ((aa) => hairEdge(o.line, aa) - low * (1 - sm01((aa - 0.35) / 0.6)));
    // (far away it ends, all of it at once, where near by it is half grown)
    const line = o.far ? (aa) => edge(aa) + FEATHER(aa) * 0.45 / HM[1] : o.ragged === 0 ? edge : (aa, a) => edge(aa, a) + (o.ragged || 0.007) * (vnoise(a * 7, 3) * 0.7 + vnoise(a * 19, 8) * 0.5) * (aa < 1.35 || aa > 2.0 ? 1 : 0);
    const span = o.span || Math.PI; for (let j = 0; j <= o.cols; j++) A.push(aP + span * (2 * j / o.cols - 1));
    // (where the border turns sharply round the ear it wants more of them)
    for (const e of o.far ? [1.47, 1.95] : [0.73, 0.94, 1.01, 1.12, 1.22, 1.33, 1.44, 1.50, 1.56, 1.66, 1.80, 1.90, 1.95, 2.02]) for (const sg of [-1, 1]) {
      let a = sg * e; while (a < aP - Math.PI) a += TAU; while (a > aP + Math.PI) a -= TAU;
      if (Math.abs(a - aP) < span && A.every((b) => Math.abs(b - a) > 0.05)) A.push(a);
    }
    A.sort((x, y) => x - y);
    const cols = A.length - 1, D = [], AZ = [], len = [];
    for (let j = 0; j <= cols; j++) {
      const a = A[j], aw = Math.atan2(Math.sin(a), Math.cos(a)), side = a < aP ? -1 : 1, q = o.root(Math.abs(a - aP) / Math.PI, side), d0 = hairUnit(q[0], q[1] - HAIR_CY, q[2]), d1 = hairlineDir(aw, line(Math.abs(aw), aw));
      AZ.push(aw);
      // (a line that would run ACROSS the ear is led over the top of it)
      let dm = null, vm = 0;
      for (let k = 1; k < 12 && !dm && !o.tied; k++) { const t = hairSlerp(d0, d1, k / 12), ta = Math.abs(Math.atan2(t[0], t[2])); if (ta > 1.42 && ta < 1.98 && HAIR_CY + t[1] * 0.31 < HAIR_EAR.y1 - 0.01) dm = hairDir(Math.abs(aw) < 1.52 ? Math.sign(aw) * 1.44 : Math.atan2(t[0], t[2]), Math.asin(cl01((HAIR_EAR.y1 + 0.005 - HAIR_CY) / 0.31))); }
      const path = o.path && o.path(d1, d0); if (path) dm = null;
      if (dm) { const l0 = Math.acos(Math.max(-1, Math.min(1, v3dot(d0, dm)))), l1 = Math.acos(Math.max(-1, Math.min(1, v3dot(dm, d1)))); vm = l0 / (l0 + l1 || 1); }
      let L = 0, was = null;
      for (let i = 0; i < R; i++) { const v = rows[i], d = path ? path(v) : !dm ? hairSlerp(d0, d1, v) : v < vm ? hairSlerp(d0, dm, v / vm) : hairSlerp(dm, d1, (v - vm) / (1 - vm)); D.push(d); const p = hairOver(d, 0); if (was) L += v3len(p, was); was = p; }
      len.push(L);
    }
    const C = { A, AZ, D, R, rows, cols, len, aP, T: o.T, kind: o.kind, rise: o.rise || 0.03, gap: o.gap || 0, reach: o.reach || 1, span };
    const partW = o.partW || 0.014;
    // how much of a parting there is at azimuth a: it runs out toward the crown
    C.part = (a) => { if (!C.gap) return 0; let x = Math.abs(a - aP); if (x > Math.PI) x = TAU - x; return 1 - sm01((x / Math.PI - C.reach * 0.50) / (C.reach * 0.45)); };
    // the share of its height hair has reached e metres in from its border, w metres from a parting (k: how much of one)
    C.up = (e, w, k) => sm01(0.10 + 0.90 * e / C.rise) * (k ? 1 - 0.92 * k * Math.exp(-w / partW) : 1);
    C.at = (a) => { let x = (a - aP + Math.PI) / TAU; x = aP - Math.PI + (x - Math.floor(x)) * TAU; let lo = 0, hi = cols; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m] <= x) lo = m; else hi = m; } return lo + (x - A[lo]) / (A[hi] - A[lo] || 1); };
    C.dir = (c, v) => {
      const j = Math.max(0, Math.min(cols - 1, Math.floor(c))), f = c - j; let i = 0; while (i < R - 2 && rows[i + 1] <= v) i++; const g = (v - rows[i]) / (rows[i + 1] - rows[i]);
      const p = j * R + i; if (g > 1) { const a = hairSlerp(D[p], D[p + 1], g); return f < 1e-4 ? a : unitMix(a, a, hairSlerp(D[p + R], D[p + R + 1], g), f); }
      return f < 1e-4 ? unitMix([0, 0, 0], D[p], D[p + 1], g) : unitMix([0, 0, 0], unitMix(_hv0, D[p], D[p + 1], g), unitMix(_hv1, D[p + R], D[p + R + 1], g), f);
    };
    C.long = (c) => { const j = Math.max(0, Math.min(cols - 1, Math.floor(c))); return lerpN(len[j], len[j + 1], c - j); };
    // (the net is flat between its corners and the skull is not: what it dips there it is lifted)
    const sag = C.sag = new Float32Array(D.length), skin = D.map((d) => hairOver(d, 0));
    const dip = (a, b, k) => { const p = skin[a], q = skin[b], x = (p[0] + q[0]) / 2 / HM[0], y = ((p[1] + q[1]) / 2 - HC[1]) / HM[1], z = (p[2] + q[2]) / 2 / HM[2], l = Math.sqrt(x * x + y * y + z * z) || 1, h = (skinR([x / l, y / l, z / l]) - l) * 0.34 * k; if (h > sag[a]) sag[a] = h; if (h > sag[b]) sag[b] = h; };
    for (let j = 0; j <= cols; j++) for (let i = 0; i < R; i++) { const a = j * R + i; if (i + 1 < R) dip(a, a + 1, 1); if (j < cols) { dip(a, a + R, 1); if (i + 1 < R) dip(a, a + R + 1, 0.8); } }
    // the normal of the whole head of hair: of the surface its height makes
    const Q = [], M = C.M = []; for (let j = 0; j <= cols; j++) for (let i = 0; i < R; i++) { const d = D[j * R + i], L = len[j]; Q.push(hairOver(d, o.T(d, AZ[j]) * C.up((1 - rows[i]) * L))); }
    for (let j = 0; j <= cols; j++) for (let i = 0; i < R; i++) {
      const d = D[j * R + i], out = hairOut(d), jm = j ? j - 1 : o.span ? 0 : cols - 1, jp = j < cols ? j + 1 : o.span ? cols : 1, im = Math.max(0, i - 1), ip = Math.min(R - 1, i + 1), a = v3add(Q[jp * R + i], Q[jm * R + i], -1), b = v3add(Q[j * R + ip], Q[j * R + im], -1); let n = v3x(a, b); const l = Math.sqrt(v3dot(n, n));
      if (l < 1e-9 || i === 0) { M.push(out); continue; } n = [n[0] / l, n[1] / l, n[2] / l]; if (v3dot(n, out) < 0) n = [-n[0], -n[1], -n[2]];
      M.push(v3unit(v3mix(out, n, 0.65)));
    }
    C.nor = (c, v) => { const j = Math.max(0, Math.min(cols - 1, Math.floor(c))), f = c - j; v = Math.min(1, Math.max(0, v)); let i = 0; while (i < R - 2 && rows[i + 1] <= v) i++; const g = (v - rows[i]) / (rows[i + 1] - rows[i]); return unitMix([0, 0, 0], setMix(_hv0, M[j * R + i], M[j * R + i + 1], g), setMix(_hv1, M[(j + 1) * R + i], M[(j + 1) * R + i + 1], g), f); };
    return C;
  }
  /* THE CAP. o: lie the share of the hair's height it lies at, mid as hairMesh has it, feather(a) the
     metres over which it grows out of the skin, thin(d, a, e) how thin it is cut
     besides, deep, kind, scale (coils drawn larger than they are: curls); far: no
     feather, a closed shape. Its hairs run along the
     comb; coils run nowhere, and lie on the sheet round the crown. */
  function hairCap(Y, C, o) {
    const R = C.R, rows = C.rows, base = Y.P.length / 3, kind = o.kind || C.kind || CROPPED, coils = kind === COIL || kind === NAP, un = coils ? 0.30 : 0.06, uv = coils ? 0.30 : 0.25;
    let u = 0, way = 1, low = 9;
    const was = [];
    for (let j = 0; j <= C.cols; j++) {
      const L = C.len[j], aw = C.AZ[j], fe = o.feather ? o.feather(Math.abs(aw)) : 0.012, part = C.part(C.A[j]);
      if (j) { const w = v3len(hairOver(C.D[j * R + (R * 0.6 | 0)], 0), hairOver(C.D[(j - 1) * R + (R * 0.6 | 0)], 0)) / un; if (u + way * w > 1.5 || u + way * w < -0.5) way = -way; u += way * w; }
      for (let i = 0; i < R; i++) {
        const v = rows[i], d = C.D[j * R + i], e = (1 - v) * L, T = C.T(d, aw), up = C.up(e, v * L, part), s = coils ? hairSheet(d, o.scale) : [u, v * L / uv];
        const dn = C.D[j * R + Math.min(R - 1, i + 1)], dp = C.D[j * R + Math.max(0, i - 1)];
        let thin = o.far ? 0 : Math.pow(1 - cl01(e / fe), 1.35); if (o.thin) thin = 1 - (1 - thin) * (1 - o.thin(d, aw, e));
        if (i === 0) thin = Math.max(thin, 0.96 * part);
        let p = hairOver(d, o.far && e < 0.002 ? -0.002 : Math.max(0.0006, T * up * (o.lie || 0.6)) + (o.lump ? o.lump(d) * up : 0) + C.sag[j * R + i] + 0.0004 + (o.off || 0));
        if (part && i === 0 && j > 0 && j < C.cols) p = v3add(p, v3unit(v3add(hairOver(C.D[j * R + 1], 0), hairOver(d, 0), -1)), C.gap * part);
        // (how near the skin the middle tier's longer steps come)
        if (i > 1 && !(i & 1) && !o.far && o.mid === undefined) { const n = hairOut(C.D[j * R + i - 1]); low = Math.min(low, v3dot(v3add(v3mix(p, was[i - 2], 0.5), hairOver(C.D[j * R + i - 1], 0), -1), n)); } was[i] = p;
        Y.put(p, C.M[j * R + i], s[0], s[1], (o.deep || 0) * (0.4 + 0.6 * up), thin, v3add(hairOver(dn, 0), hairOver(dp, 0), -1), typeof kind === "function" ? kind(d, aw, e) : kind);
      }
    }
    hairMesh(Y, base, C.cols + 1, R, o.mid === undefined && low < 0.0004 ? [1, 1] : o.mid);
  }
  // every s-th of n corners, and the last
  const hairSteps = (n, s) => { const o = []; for (let i = 0; i < n; i += s) o.push(i); if (o[o.length - 1] !== n - 1) o.push(n - 1); return o; };
  // a net of n columns of R corners each, wound to face out of the head. mid: every how many [columns, rows] the middle tier has of it, or which rows (null: none)
  function hairMesh(Y, base, n, R, mid) {
    const P = Y.P, N = Y.N, I0 = Y.I.length, M0 = Y.M.length; let vote = 0;
    const tri = (a, b, c) => { const A = a * 3, B = b * 3, D = c * 3, ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], wx = P[D] - P[A], wy = P[D + 1] - P[A + 1], wz = P[D + 2] - P[A + 2]; return (uy * wz - uz * wy) * N[A] + (uz * wx - ux * wz) * N[A + 1] + (ux * wy - uy * wx) * N[A + 2]; };
    for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < R; i++) { const a = base + j * R + i; vote += tri(a, a + R, a + 1); }
    for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < R; i++) { const a = base + j * R + i; if (vote > 0) Y.quad(a, a + R, a + 1, a + R + 1); else Y.quad(a, a + 1, a + R, a + R + 1); }
    if (mid === null) return; const J = hairSteps(n, mid ? mid[0] : 1), K = mid && mid[1].length ? mid[1] : hairSteps(R, mid ? mid[1] : 2);
    for (let j = 0; j + 1 < J.length; j++) for (let i = 0; i + 1 < K.length; i++) { const a = base + J[j] * R + K[i], b = base + J[j + 1] * R + K[i], c = base + J[j] * R + K[i + 1], d = base + J[j + 1] * R + K[i + 1]; if (vote > 0) Y.quadM(a, b, c, d); else Y.quadM(a, c, b, d); }
    Y.nets.push([I0, Y.I.length, M0, Y.M.length]);
  }
  // hair bends, it has no corners: a station more on the same curve wherever a lock turns by more than a few degrees.
  // at: where the ones it was given are in it
  function hairFine(P) {
    const n = P.length, out = [], at = [], bend = [0]; let was = null;
    for (let i = 0; i < n; i++) { const t = i + 1 < n ? unitAdd(i & 1 ? _hv1 : _hv0, P[i + 1].p, P[i].p, -1) : null; if (was && t) bend.push(1 - v3dot(was, t)); was = t; } bend.push(0);
    for (let i = 0; i < n; i++) {
      at.push(out.length); out.push(P[i]); if (i === n - 1 || Math.max(bend[i], bend[i + 1]) < 0.006) continue;
      const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n - 1, i + 2)], p = [0, 0, 0]; for (let e = 0; e < 3; e++) p[e] = (9 * (b.p[e] + c.p[e]) - a.p[e] - d.p[e]) / 16;
      out.push({ p, n: unitAdd([0, 0, 0], b.n, c.n, 1), w: (b.w + c.w) / 2, deep: (b.deep + c.deep) / 2, thin: (b.thin + c.thin) / 2 });
    }
    return { out, at };
  }
  /* A LOCK along pts, [{p, n, w, deep, thin}] in metres. o: round how far its
     normal turns to its edges, edge how thin the two of them are, roll (radians:
     0 lies on the head, PI / 2 stands on edge), u where on the map it is cut
     from, kind, fine how many times finer than there */
  function hairLock(Y, pts, o) {
    const fine = hairFine(pts); pts = fine.out; const n = pts.length, base = Y.P.length / 3, kind = o.kind || STRAND, un = (kind === COIL ? 0.30 : 0.06) / (o.fine || 1), uv = (kind === COIL ? 0.30 : 0.25) / (o.fine || 1), edge = o.edge || [0.5, 0.5], rnd = o.round == null ? 0.4 : o.round; let v = o.v0 || 0;
    for (let i = 0; i < n; i++) {
      const q = pts[i], a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(n - 1, i + 1)].p, t = unitAdd(_hvT, b, a, -1); if (i) v += v3len(q.p, pts[i - 1].p) / uv;
      const m = unitAdd(_hvM, q.n, t, -v3dot(q.n, t) * 0.8), s = _hvS, sx = m[1] * t[2] - m[2] * t[1], sy = m[2] * t[0] - m[0] * t[2], sz = m[0] * t[1] - m[1] * t[0], l = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1e-9; s[0] = sx / l; s[1] = sy / l; s[2] = sz / l;
      if (o.roll) { const c = Math.cos(o.roll), k = Math.sin(o.roll); s[0] = s[0] * c + m[0] * k; s[1] = s[1] * c + m[1] * k; s[2] = s[2] * c + m[2] * k; }
      for (let x = -1; x < 2; x += 2) { const k = x * q.w / 2, p = _hvP; p[0] = q.p[0] + s[0] * k; p[1] = q.p[1] + s[1] * k; p[2] = q.p[2] + s[2] * k; Y.put(p, unitAdd(_hvN, m, s, x * rnd), o.u + x * q.w / 2 / un, v, q.deep, Math.max(q.thin, edge[x < 0 ? 0 : 1]), t, kind); }
    }
    for (let i = 0; i + 1 < n; i++) { const a = base + i * 2; Y.quad(a, a + 1, a + 2, a + 3); }
    if (Y.locks++ % 2) return; const S = hairSteps(fine.at.length, 2); for (let i = 0; i + 1 < S.length; i++) { const a = base + fine.at[S[i]] * 2, b = base + fine.at[S[i + 1]] * 2; Y.quadM(a, a + 1, b, b + 1); }
  }
  // a smooth path through a few places: n points along a Catmull-Rom curve
  function hairPath(K, n) {
    const out = [], m = K.length - 1;
    for (let i = 0; i < n; i++) { const u = i / (n - 1) * m, k = Math.min(m - 1, Math.floor(u)), t = u - k, a = K[Math.max(0, k - 1)], b = K[k], c = K[k + 1], d = K[Math.min(m, k + 2)], q = []; for (let e = 0; e < a.length; e++) q.push(0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t)); out.push(q); }
    return out;
  }
  // how high hair stands: top / side / back / front mixed by direction
  function hairT(top, side, back, front, d) {
    const up = cl01(d[1] * 1.6 + 0.2), bk = cl01(-d[2] * 1.3), fr = cl01(d[2] * 1.4);
    return lerpN(lerpN(lerpN(side, back, bk), front, fr), top, up);
  }
  const HAIR_CROWN = [0.0, 0.60, -0.10];                    // the whorl, back of the crown
  const poleAt = (p) => () => p;
  // a parting from the front hairline (at x) back to the crown
  // (lift: so far above it that what falls to the brow has a way to go)
  function partRoot(x, line, reach, lift) {
    const aF = Math.atan2(x, 0.29), dF = hairlineDir(aF, hairKeys(HAIRLINES[line], Math.abs(aF)) + (lift || 0.004));
    const rF = hairR(dF, false), F = [dF[0] * rF, HAIR_CY + dF[1] * rF, dF[2] * rF], B = [x * 0.35, 0.60, -0.08];
    return { aPart: aF, reach, root: (t) => { const u = Math.min(1, t / reach); return [lerpN(F[0], B[0], u), lerpN(F[1], B[1], u), lerpN(F[2], B[2], u)]; } };
  }
  // how high on the head direction d comes out (face frame: 0 the chin .. 0.60 the crown)
  const hairY = (d) => HAIR_CY + d[1] * skinR(d);
  // 0 above the temples .. 1 at the ears and the nape: where clippers go
  const hairLow = (d, y1, y0) => 1 - sm01((hairY(d) - (y0 || 0.30)) / ((y1 || 0.47) - (y0 || 0.30)));
  // over how many metres hair comes up out of the skin, by azimuth: the brow, the temple, round the ear, the nape
  const FEATHER = (aa) => aa < 1.0 ? 0.013 : aa < 1.45 ? 0.014 : aa < 2 ? 0.008 : 0.024;
  const HAIR_ROWS = [0, 0.05, 0.12, 0.21, 0.31, 0.42, 0.53, 0.64, 0.74, 0.83, 0.90, 0.955, 1], HAIR_ROWS_FAR = [0, 0.18, 0.36, 0.54, 0.72, 0.89, 1];

  // what every lock has in common along its length q: it comes up through the hair it grows in strand by strand,
  // deep at its root, and draws together and thins out to its end
  function lockAt(o, p, n, q) {
    const t = o.thin || 0, up = o.root == null ? 0.34 : o.root, tip = o.tip == null ? 0.35 : o.tip;
    return { p, n, w: o.w * lerpN(1, tip, sm01((q - 0.4) / 0.6)) * lerpN(0.6, 1, sm01(q / 0.3)), deep: lerpN(o.deep == null ? 0.5 : o.deep, o.deepTip == null ? 0.05 : o.deepTip, sm01(q * 1.7)), thin: Math.max(lerpN(1, t, up ? sm01(q / up) : 1), lerpN(t, o.thinTip == null ? 0.9 : o.thinTip, sm01((q - 0.45) / 0.55))) };
  }
  // over the top of the ear, not through it
  function hairOffEar(p) {
    const E = HAIR_EAR, y = (p[1] / HM[1] - (E.y0 + E.y1) / 2) / ((E.y1 - E.y0) / 2 + 0.012), z = (p[2] / HM[2] - (E.z0 + E.z1) / 2) / ((E.z1 - E.z0) / 2 + 0.018), k = 1 - y * y - z * z;
    if (k <= 0) return p; const x = (E.x0 + (E.x1 - E.x0 + 0.012) * Math.sqrt(k)) * HM[0], ax = Math.abs(p[0]);
    return ax < x && ax > E.x0 * HM[0] * 0.8 ? [p[0] < 0 ? -x : x, p[1], p[2]] : p;
  }
  /* A lock that lies on the comb: rooted at azimuth a and fraction v of the line
     there, `long` metres the way the hair runs (way -1: back toward the root).
     from / to the share of the hair's height it rides at its root and its end,
     lift metres its end stands off besides, sway metres it wanders sideways, turn
     how far it leaves the comb (radians round the head), tip its breadth at the end. */
  function combLock(Y, C, o) {
    const K = o.k || 5, L = C.long(C.at(o.a)), way = o.way || 1, pts = [], ph = o.ph || 0, part = C.part(o.a);
    for (let i = 0; i <= K; i++) {
      const q = i / K, v = o.v + way * o.long * q / L, c = C.at(o.a + (o.turn || 0) * q), d = C.dir(c, v), az = Math.atan2(d[0], d[2]);
      const off = C.T(d, az) * C.up(Math.max(0, (1 - v) * L), v * L, part) * lerpN(o.from == null ? 0.5 : o.from, o.to == null ? 1 : o.to, sm01(q * 1.6)) + (o.lift || 0) * q * q + 0.0012;
      let p = hairOver(d, off); const n = C.nor(c, v);
      if (o.sway) { const s = v3unit(v3x(n, v3add(hairOver(C.dir(c, v + way * 0.05), 0), hairOver(d, 0), -1))); p = v3add(p, s, o.sway * Math.sin(ph + q * (o.wave || 3)) * sm01(q * 2)); }
      // (one that would lie across the ear, from the lines before it to those behind, ends above it)
      if (i && way > 0 && !C.tied && Math.abs(p[0]) > 0.19 * HM[0] && p[1] < (HAIR_EAR.y1 + 0.13) * HM[1]) { const b = pts[i - 1].p; if (b[1] - p[1] < 0.7 * Math.abs(p[2] - b[2])) break; }
      pts.push(lockAt(o, v > 0.9 ? hairOffEar(p) : p, n, q));
    }
    if (pts.length > 2) hairLock(Y, pts, o);
  }
  /* A lock that is swept over the head from one direction to the next: dirs a few
     directions out of the skull's middle, over how many metres off the skin at each. */
  function sweepLock(Y, dirs, over, o) {
    const K = o.k || 7, D = hairPath(dirs.map((d, i) => [d[0], d[1], d[2], over[i]]), K + 1), P = D.map((q) => hairOffEar(hairOver(v3unit(q), q[3]))), pts = [];
    for (let i = 0; i <= K; i++) { const t = v3unit(v3add(P[Math.min(K, i + 1)], P[Math.max(0, i - 1)], -1)), out = hairOut(v3unit(D[i])); pts.push(lockAt(o, P[i], v3unit(v3add(out, t, -v3dot(out, t))), i / K)); }
    hairLock(Y, pts, o);
  }
  // rings of locks rooted all over a comb: rings [v, how many round the head], each(a, v, d, ring) says what grows there (null: nothing).
  // (each a little on edge: seen from the side it fills the outline instead of standing off it, a wire)
  function* hairRings(Y, C, rings, dice, each) {
    for (let k = 0, n = 0; k < rings.length; k++) { const r = rings[k]; for (let i = 0; i < r[1]; i++) {
      if (++n % 16 === 0) yield;
      const a = C.aP + C.span * (Math.max(0, Math.min(1.9999, 2 * (i + (k % 2 ? 0.5 : 0) + dice(-0.35, 0.35)) / r[1])) - 1), v = Math.max(0.005, r[0] + dice(-0.05, 0.05)), d = C.dir(C.at(a), v), o = each(a, v, d, k), side = dice(0, 1) < 0.5;
      if (!o) continue; const x = { a, v, u: dice(0, 1), v0: dice(0, 0.4), ph: dice(0, 6.28), edge: side ? [0.7, 0.15] : [0.15, 0.7], roll: dice(-0.45, 0.45) };
      // (over the cropped sides it is cropped hair itself, shorter and finer, and its end is lost in it: long dark ends left standing there are flecks)
      if (C.kind) { const L = C.long(C.at(a)), k = C.kind(C.dir(C.at(a), Math.min(1, v + 0.7 * o.long / L))), l = cl01((STRAND - k) / (STRAND - CROPPED)); x.kind = k; x.thinTip = lerpN(0.9, 1.06, l); o.w *= 1 - 0.35 * l; o.deep = (o.deep || 0) * (1 - 0.75 * l); o.deepTip = (o.deepTip || 0) * (1 - 0.75 * l); }
      combLock(Y, C, Object.assign(x, o));
    } }
  }
  // the same with no rows at all, for hair that lies long and smooth: n of them from v0 to the hairline, evenly (two
  // irrational steps); every fifth starts at the line itself (each's last argument 0)
  function* hairFlow(Y, C, dice, n, v0, each) {
    for (let i = 0; i < n; i++) {
      if (i % 16 === 15) yield;
      const at = i % 5 === 0, x = (i * 0.7548777 + 0.13) % 1, a = C.aP + C.span * (2 * x - 1) * 0.998, v = at ? dice(0.93, 0.985) : lerpN(v0, 0.95, (i * 0.5698403 + 0.41) % 1), d = C.dir(C.at(a), v), o = each(a, v, d, at ? 0 : 1), side = i & 2;
      if (o) combLock(Y, C, Object.assign({ a, v, u: dice(0, 1), v0: dice(0, 0.4), ph: dice(0, 6.28), edge: side ? [0.7, 0.15] : [0.15, 0.7], roll: dice(-0.45, 0.45) }, o));
    }
  }
  // a few hairs each that lie with no lock and break the outline
  function hairWisps(Y, C, dice, n, o) {
    for (let i = 0; i < n; i++) {
      const a = C.aP + dice(-C.span, C.span), v = dice(o.v0 || 0.05, o.v1 || 0.8), d = C.dir(C.at(a), v); if (hairLow(d) > (o.low || 0.6)) continue;
      combLock(Y, C, { a, v, way: o.way, long: dice(0.6, 1.2) * (o.long || 0.045), w: dice(0.004, 0.008), k: 4, tip: 0.5, from: 0.9, to: 1, lift: dice(0.2, 1) * (o.lift || 0.006), sway: dice(-0.006, 0.006), turn: dice(-0.25, 0.25), deep: 0.2, deepTip: 0, thin: 0.55, thinTip: 0.92, edge: [0.7, 0.7], roll: dice(-1.3, 1.3), u: dice(0, 1), v0: dice(0, 0.4), ph: dice(0, 6.28) });
    }
  }
  // the fine short hair of a hairline, between two azimuths: way 1 it lies out over the skin, -1 it runs back into the rest
  function babyHairs(Y, C, dice, n, a0, a1, way, long) {
    for (let i = 0; i < n; i++) {
      const a = lerpN(a0, a1, (i + dice(0, 1)) / n), L = C.long(C.at(a)); if (L < 0.02) continue;
      combLock(Y, C, { a, v: 1 + (way > 0 ? dice(-0.014, -0.002) : dice(-0.004, 0.004)) / L, way, long: dice(0.5, 1.3) * (long || 0.012), w: dice(0.003, 0.007), k: 2, tip: 0.6, from: 1, to: 1, lift: dice(0, 0.0015), turn: dice(-0.10, 0.10), deep: 0, deepTip: 0, thin: 0.60, thinTip: 0.94, root: 0, edge: [0.85, 0.85], u: dice(0, 1), v0: dice(0, 0.4) });
    }
  }
  // curls: soft mounds a finger wide all over, a crease between each and the next
  function curlLump(n, r, h) {
    const C = []; for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) / n * 1.75, q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + 0.5 * hairHash(i, 3); C.push([Math.sin(a) * q, y, Math.cos(a) * q, 0.75 + 0.5 * hairHash(i, 9)]); }
    return (d) => { let m = 9, w = 1; for (const c of C) { const x = d[0] - c[0], y = d[1] - c[1], z = d[2] - c[2], e = (x * x + y * y + z * z) / (r * r); if (e < m) { m = e; w = c[3]; } } return h * (w * Math.sqrt(Math.max(0, 1.25 - m)) - 0.55); };
  }

  /* HAIR THAT HANGS: a net whose lines start along the parting (o.root), run over
     the skull to where it is widest and fall from there. o: n lines a side, front
     the azimuth of the ones by the face, T(d) how high it lies on the skull, hang
     how far it stands off the widest place, end(aa) the height a line ends at, under
     how far the ends turn in, flare, back (behind the shoulders below the neck),
     fall how many corners a line has below the skull, wave(c, y) [sideways, out].
     */
  // how far forward any of it still is at a height: past the jaw it goes back over the shoulder's edge and down behind it
  const AHEAD = [[-0.24, -0.335], [-0.16, -0.280], [-0.10, -0.225], [-0.060, -0.150], [-0.02, -0.055], [0.04, 0.045], [0.09, 0.120], [0.15, 0.260]];
  function hairDrape(o) {
    const low = _hairHead === HEAD_FORMS.f ? 0 : 0.05;      // (a man's shoulders sit higher)
    const N = o.far ? 7 : o.n, R1 = o.far ? 4 : 8, R2 = o.far ? 3 : o.fall || 7, R = R1 + R2, W = 2 * N + 1, G = [], M = [], az = [], w0 = [];
    for (let j = 0; j < W; j++) { const sg = j <= N ? 1 : -1, u = (j <= N ? j : 2 * N - j) / N, a = sg * lerpN(o.front, Math.PI, Math.pow(u, 0.92)); az.push([sg, u, a]); let r = 0; for (let y = 0.16; y < 0.331; y += 0.034) r = Math.max(r, hairRho(a, y)); w0.push(r); }
    // (how wide the head and its ears are under each line. Hair hangs straight from the cheek over the ear and on to
    // the back of the head, as a cloth would: the ear is behind it, from the front too)
    const wide = w0.map((r, j) => {
      const a = az[j][2], s = Math.sin(a), c = Math.cos(a); let m = r;
      for (let p = 0; p < j; p++) for (let q = j + 1; q < W; q++) { const A = az[p][2], B = az[q][2]; let d = Math.abs(A - B); if (Math.min(d, 2 * Math.PI - d) > 1.35) continue; const x0 = w0[p] * Math.sin(A), z0 = w0[p] * Math.cos(A), x1 = w0[q] * Math.sin(B) - x0, z1 = w0[q] * Math.cos(B) - z0, k = s * z1 - c * x1; if (Math.abs(k) > 1e-6) m = Math.max(m, (x0 * z1 - z0 * x1) / k); }
      return m;
    });
    const VS = o.far ? [0, 0.25, 0.5, 0.75] : [0, 0.04, 0.12, 0.25, 0.39, 0.54, 0.69, 0.85];
    for (let j = 0; j < W; j++) {
      const [sg, u, a] = az[j], aa = Math.abs(a), q = o.root(u, sg), d0 = hairUnit(q[0], q[1] - HAIR_CY, q[2]), dE = hairDir(a, 0.02), hang = o.hang / 0.31, end = o.end(aa), edge = lerpN(o.edge || 0.45, 1, sm01(u / 0.2));
      for (let i = 0; i < R; i++) {
        let x, y, z;
        if (i < R1) {
          const v = VS[i], d = hairSlerp(d0, dE, v), rr = lerpN(skinR(d) + o.T(d) * lerpN(lerpN(o.partT, 1, sm01((u - 0.45) / 0.25)), 1, sm01(v / 0.22)) / 0.34, wide[j] + hang * edge, sm01((v - 0.35) / 0.65));
          x = d[0] * rr; y = HAIR_CY + d[1] * rr; z = d[2] * rr;
        } else {
          const s = (i - R1 + 1) / R2, rr = wide[j] + hang * edge - (o.under || 0) / 0.31 * sm01((s - 0.40) / 0.60) + (o.flare || 0) / 0.31 * Math.sin(Math.PI * s), b = a + sg * (o.drift || 0) * s * (1 - u);
          y = lerpN(HAIR_CY + 0.02 * wide[j], end, s); x = Math.sin(b) * rr; z = Math.cos(b) * rr;
          if (o.back) {
            const l = -0.332 - 0.2 * low + (0.06 + low) * Math.min(0, y - 0.05), f = Math.max(l, hairKeys(AHEAD, y - low) - 0.11 * u), h = cl01(0.5 + (z - f) / 0.05); z = lerpN(z, f, h) - 0.05 * h * (1 - h);
            x = lerpN(x, sg * 0.262 * Math.pow(1 - u, 0.9), 0.55 * sm01((low - 0.02 - y) / 0.16));
          }
        }
        G.push([x * HM[0], y * HM[1], z * HM[2]]);
      }
    }
    // the place or the normal at (c, r), straight from line to line and round along them; d: which way it runs there
    const at = (A, c, r, d) => {
      const j = Math.max(0, Math.min(W - 2, Math.floor(c))), i = Math.max(0, Math.min(R - 2, Math.floor(r))), f = Math.max(0, Math.min(1, c - j)), g = r - i, o = j * R + i, q = [0, 0, 0], n3 = Math.min(R - 1, i + 2) - i;
      let k0 = 0, k1 = 1 - g, k2 = g, k3 = 0, e0 = 0, e1 = -1, e2 = 1, e3 = 0;
      if (g <= 1 && i > 0) { const g2 = g * g, g3 = g2 * g; k0 = 0.5 * (2 * g2 - g3 - g); k1 = 0.5 * (3 * g3 - 5 * g2 + 2); k2 = 0.5 * (4 * g2 - 3 * g3 + g); k3 = 0.5 * (g3 - g2); e0 = 2 * g - 1.5 * g2 - 0.5; e1 = 4.5 * g2 - 5 * g; e2 = 4 * g - 4.5 * g2 + 0.5; e3 = 1.5 * g2 - g; }
      const a = A[o], b = A[o + 1], z = i ? A[o - 1] : a, y = A[o + n3], a1 = A[o + R], b1 = A[o + R + 1], z1 = i ? A[o + R - 1] : a1, y1 = A[o + R + n3];
      for (let x = 0; x < 3; x++) { const p0 = z[x] + (z1[x] - z[x]) * f, p1 = a[x] + (a1[x] - a[x]) * f, p2 = b[x] + (b1[x] - b[x]) * f, p3 = y[x] + (y1[x] - y[x]) * f; q[x] = k0 * p0 + k1 * p1 + k2 * p2 + k3 * p3; if (d) d[x] = e0 * p0 + e1 * p1 + e2 * p2 + e3 * p3; }
      return q;
    };
    for (let j = 0; j < W; j++) for (let i = 0; i < R; i++) {
      const g = G[j * R + i], out = v3unit([g[0] / HM[0] / HM[0], (Math.max(g[1], HC[1]) - HC[1]) / HM[1] / HM[1], g[2] / HM[2] / HM[2]]), a = v3add(G[Math.min(W - 1, j + 1) * R + i], G[Math.max(0, j - 1) * R + i], -1), b = v3add(G[j * R + Math.min(R - 1, i + 1)], G[j * R + Math.max(0, i - 1)], -1); let n = v3x(a, b); const l = Math.sqrt(v3dot(n, n));
      if (l < 1e-9 || i === 0) { M.push(out); continue; } n = [n[0] / l, n[1] / l, n[2] / l]; if (v3dot(n, out) < 0) n = [-n[0], -n[1], -n[2]]; M.push(v3unit(v3mix(out, n, 0.6)));
    }
    // place, normal and the way across at line c, corner r, between them and past the end
    const D = { W, N, R, R1 };
    D.spot = (c, r) => {
      const t = [0, 0, 0], n = v3unit(at(M, c, Math.min(R - 1, r))), p = at(G, c, r, t), s = v3unit(v3x(n, t)); if (!o.wave) return [p, n, s];
      const w = o.wave(c, p[1]); return [v3add(v3add(p, s, w[0]), n, w[1]), n, s];
    };
    // the sheet itself: closed, thinning out where the locks take over
    D.sheet = function (Y, off, cut, deep, mid) {
      const base = Y.P.length / 3, G2 = [], M2 = [], S = [], kind = o.kind || STRAND, un = kind === COIL ? 0.30 / o.scale : 0.06, uv = kind === COIL ? 0.30 / o.scale : 0.25; let u = 0, way = 1;
      for (let i = 0; i < R; i++) { S.push(i); if (!o.far && i < (o.wave ? R - 1 : R1)) S.push(i + 0.5); } const RR = S.length, last = S.map((r, i) => i).filter((i) => S[i] % 1 === 0), mids = hairSteps(R, 2).map((i) => last[i]), i1 = last[R1];
      for (let j = 0; j < W; j++) for (let i = 0; i < RR; i++) { const r = S[i], q = o.far ? [G[j * R + i], M[j * R + i]] : D.spot(j, r), p = q[0], n = r % 1 ? q[1] : M[j * R + r]; M2.push(n); G2.push(off ? v3add(p, n, off * Math.min(1, 0.5 + r * 0.5) + (o.lump ? o.lump(j, r) : 0)) : p); }
      for (let j = 0; j < W; j++) {
        if (j) { const w = v3len(G2[j * RR + i1], G2[(j - 1) * RR + i1]) / un; if (u + way * w > 1.5 || u + way * w < -0.5) way = -way; u += way * w; }
        let v = 0;
        for (let i = 0; i < RR; i++) {
          const k = j * RR + i, left = R - 1 - S[i]; if (i) v += v3len(G2[k], G2[k - 1]) / uv;
          const thin = o.far ? 0 : Math.max(cut || 0, i === 0 ? 0.55 : 0, left < 1 ? lerpN(1, 0.62, left) : left < 3 ? lerpN(0.62, 0, (left - 1) / 2) : 0, (j === 0 || j === W - 1) ? 0.5 : 0);
          Y.put(G2[k], M2[k], u, v > 1.45 ? 1.45 : v, o.far ? o.farDeep || 0.22 : deep != null ? deep : o.deep == null ? 0.35 : o.deep, thin, v3add(G2[j * RR + Math.min(RR - 1, i + 1)], G2[j * RR + Math.max(0, i - 1)], -1), kind);
        }
      }
      hairMesh(Y, base, W, RR, mid === undefined && !o.far ? [1, mids] : mid);
    };
    return D;
  }
  /* A lock on it: along line c from corner r0 to r1, off(q) metres out of it, drift
     how many lines it wanders, gather lines it draws toward the middle of its bunch */
  function drapeLock(Y, D, o) {
    const K = o.k || 8, pts = [];
    for (let i = 0; i <= K; i++) {
      const q = i / K, c = o.c + (o.drift || 0) * q, [p0, n, s] = D.spot(c, lerpN(o.r0, o.r1, q)); let p = v3add(p0, n, lerpN(o.from || 0, o.to || 0, sm01(q * 1.5)));
      if (o.sway) { p = v3add(p, s, o.sway * Math.sin((o.ph || 0) + q * (o.turns || 3)) * sm01(q * 2)); }
      pts.push(lockAt(o, p, n, q));
    }
    hairLock(Y, pts, o);
  }
  // locks all over hanging hair: n of them, o(u, i) what they are like
  function* drapeLocks(Y, D, dice, n, each) {
    for (let i = 0; i < n; i++) {
      if (i % 16 === 15) yield;
      const c = (i + dice(0.1, 0.9)) / n * (D.W - 1), q = each(c, 1 - Math.abs(c - D.N) / D.N, i); if (!q) continue;
      drapeLock(Y, D, Object.assign({ c, u: dice(0, 1), v0: dice(0, 0.3), ph: dice(0, 6.28), edge: dice(0, 1) < 0.5 ? [0.7, 0.15] : [0.15, 0.7], roll: dice(-0.35, 0.35), thin: 0.05 }, q));
    }
  }

  /* A ROPE of hair along pts (metres): r(s, i) its radius, seg sides, twist turns
     its strands wind round it, flat how thick it is to how wide. */
  function hairRope(Y, pts, r, o) {
    const n = pts.length, seg = o.seg || 6, base = Y.P.length / 3, kind = o.kind || STRAND, un = kind === COIL ? 0.30 : 0.06, uv = kind === COIL ? 0.30 : 0.25; let up = o.up || null, v = o.v0 || 0, way = 1;
    for (let i = 0; i < n; i++) {
      const p = pts[i], t = v3unit(v3add(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)], -1)), s = i / (n - 1), dv = i ? v3len(p, pts[i - 1]) / uv : 0;
      if (v + way * dv > 1.45 || v + way * dv < -0.45) way = -way; v = Math.min(1.45, v + way * dv);      // (a rope longer than the map runs back over it)
      if (!up) up = Math.abs(t[0]) > 0.8 ? [0, 0, 1] : [1, 0, 0]; const A = v3unit(v3add(up, t, -v3dot(up, t))), B = v3x(t, A), R = r(s, i); up = A;
      for (let k = 0; k <= seg; k++) {
        const f = 2 * Math.PI * k / seg + (o.turn || 0), x = Math.cos(f), y = Math.sin(f), out = v3unit([A[0] * x + B[0] * y, A[1] * x + B[1] * y, A[2] * x + B[2] * y]), tw = [-A[0] * y + B[0] * x, -A[1] * y + B[1] * x, -A[2] * y + B[2] * x];
        Y.put([p[0] + (A[0] * x + B[0] * y * (o.flat || 1)) * R, p[1] + (A[1] * x + B[1] * y * (o.flat || 1)) * R, p[2] + (A[2] * x + B[2] * y * (o.flat || 1)) * R], out, (o.u || 0) + k / seg * 2 * Math.PI * R / un, v, typeof o.deep === "function" ? o.deep(s, i, k) : o.deep || 0, o.thin ? o.thin(s) : 0, v3add(t, tw, o.twist || 0), kind);
      }
    }
    for (let i = 0; i + 1 < n; i++) for (let k = 0; k < seg; k++) { const a = base + i * (seg + 1) + k; Y.quad(a, a + 1, a + seg + 1, a + seg + 2); }
    const A = hairSteps(n, o.mid || 2), B = seg === 4 ? [0, 1, 3, 4] : hairSteps(seg + 1, seg < 4 ? 1 : 2); for (let i = 0; i + 1 < A.length; i++) for (let k = 0; k + 1 < B.length; k++) { const a = base + A[i] * (seg + 1), b = base + A[i + 1] * (seg + 1); Y.quadM(a + B[k], a + B[k + 1], b + B[k], b + B[k + 1]); }
  }
  const hairPts = (axis, n) => hairPath(axis.map((p) => [p[0] * HM[0], p[1] * HM[1], p[2] * HM[2]]), n);
  // a gathered tail along axis (head units): a body, the locks round it that make it, a band at the tie. r(s) metres
  function hairTail(Y, axis, r, dice, o) {
    Y.tail = Y.tail || Y.P.length / 3;
    const n = o.far ? 5 : 9, P = hairPts(axis, n); hairRope(Y, P, (s) => r(s) * (o.far ? 1 : 0.86), { seg: o.far ? 5 : 7, twist: 0.12, deep: o.far ? 0.22 : 0.4, flat: 0.86, thin: o.far ? null : (s) => sm01((s - 0.62) / 0.34) });
    const B = hairPts(axis, 21).slice(2, 5); hairRope(Y, B, (s) => r(0.14) * 1.04 + 0.0018 * Math.sin(Math.PI * s), { seg: o.far ? 5 : 8, deep: 0.9, flat: 0.95 });
    if (o.far) return;
    const Q = hairPts(axis, 41), up = [1, 0, 0];
    for (let i = 0; i < o.locks; i++) {
      const f0 = 2 * Math.PI * (i + dice(-0.3, 0.3)) / o.locks, s0 = i % 3 ? 0.13 : dice(0.2, 0.5), s1 = dice(0.72, 1.05), tw = dice(0.2, 1.0), k = dice(0.92, 1.18), K = 8, pts = [], w = dice(0.010, 0.017), out = dice(-0.002, 0.008), O = { w, thin: 0.05, root: s0 > 0.15 ? 0.3 : 0, deep: 0.45, deepTip: dice(0, 0.2), tip: 0.3, thinTip: 0.92, edge: i & 1 ? [0.7, 0.15] : [0.15, 0.7], u: dice(0, 1), v0: dice(0, 0.3), roll: dice(-0.5, 0.5) };
      for (let q = 0; q <= K; q++) {
        const s = lerpN(s0, s1, q / K), e = Math.min(39, Math.max(0, Math.floor(s * 40))), g = s * 40 - e, p = v3mix(Q[e], Q[e + 1], g), t = v3unit(v3add(Q[e + 1], Q[e], -1)), A = v3unit(v3add(up, t, -v3dot(up, t))), B2 = v3x(t, A), f = f0 + tw * s, x = Math.cos(f), y = Math.sin(f) * 0.86, R = Math.max(0.004, r(Math.min(1, s))) * k + out * sm01((q / K - 0.5) / 0.5);
        pts.push(lockAt(O, [p[0] + (A[0] * x + B2[0] * y) * R, p[1] + (A[1] * x + B2[1] * y) * R, p[2] + (A[2] * x + B2[2] * y) * R], v3unit([A[0] * x + B2[0] * y, A[1] * x + B2[1] * y, A[2] * x + B2[2] * y]), q / K));
      }
      hairLock(Y, pts, O);
    }
  }
  // tufts that stand on a head of coils and curls, seen where its outline is: n of them over a comb, h how high; toward its rim as low as it is
  const rimOf = (C, line) => (d) => C.up((hairY(d) - line(Math.abs(Math.atan2(d[0], d[2])))) * HM[1] - 0.006);
  function hairTufts(Y, C, dice, n, o) {
    for (let i = 0; i < n; i++) {
      const y = 1 - (i + 0.5) / n * 1.5, q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + dice(-0.2, 0.2), d = [Math.sin(a) * q, y, Math.cos(a) * q], e = o.edge(d);
      if (e > 0.02) hairTuft(Y, dice, hairOver(d, (C.T(d, Math.atan2(d[0], d[2])) * o.at + (o.lump ? o.lump(d) : 0)) * e), hairOut(d), o, i, 0.35 + 0.65 * e);
    }
  }
  function hairTuft(Y, dice, p0, out, o, i, e) {
    const p1 = v3add(p0, out, o.h * (e || 1) * dice(0.7, 1.25)), f = dice(0, 3.14), s0 = v3unit(v3x(out, [Math.cos(f), 0.2, Math.sin(f)])), base = Y.P.length / 3, w = o.w * dice(0.8, 1.2) / 2, u = dice(0, 1), v = dice(0, 1), k = o.scale || 1;
    for (const [p, t, g] of [[p0, o.thin, 0], [p1, 0.93, 1]]) for (const x of [-1, 1]) Y.put(v3add(p, s0, x * w * (g ? 1.15 : 0.9)), v3unit(v3add(out, s0, x * 0.4)), u + x * w / 0.30 * k, v + g * o.h / 0.30 * k, g ? 0 : 0.3, t, out, o.kind || COIL);
    Y.quad(base, base + 1, base + 2, base + 3); if (i & 1) Y.quadM(base, base + 1, base + 2, base + 3);
  }
  // a cut's comb: 20 lines far away, `cols` near
  const cutComb = (far, cols, o) => hairComb(Object.assign({ far, cols: far ? 20 : cols, rows: far ? HAIR_ROWS_FAR : HAIR_ROWS }, o));
  /* HAIR THAT COILS, CUT CLOSE: an even nap, black to the skin on top and only toward a faded edge hair by hair. o: line, soft
     the metres over which it begins there; top
     and low, how high it stands above and where the clippers were (metres), which was from y1 down to y0; grain, how much skin
     there is between its coils; bare, how much more at the bottom; fuzz, how many tufts of it stand off the rest */
  function* napped(Y, far, o) {
    const gone = (d) => (o.bare || 0) * sm01(hairLow(d, o.b1 || 0.46, o.b0 || 0.22)), tex = curlLump(260, 0.13, o.top * 0.10), tall = o.top > 0.008;
    const C = o.C || cutComb(far, 30, { root: poleAt([0, 0.60, -0.05]), line: o.line, ragged: 0.0015, rise: Math.max(0.009, o.top * 1.5), T: (d) => lerpN(o.top, o.low, hairLow(d, o.y1 || 0.50, o.y0 || 0.36)) });
    if (far) return hairCap(Y, C, { far, lie: 1, deep: 0.05, kind: NAP, thin: (d) => 0.5 * gone(d) });
    const edge = (aa) => aa < 1.45 ? o.soft || 0.005 : FEATHER(aa), thin = (t) => (d, aw) => 1 - (1 - t) * (1 - gone(d)) * (1 - (o.sparse ? o.sparse(d, aw) : 0));
    hairCap(Y, C, { lie: tall ? 0.74 : 0.4, deep: tall ? 0.30 : 0.12, kind: NAP, feather: edge, thin: thin(o.grain), lump: tex, mid: [1, 1] });
    hairCap(Y, C, { lie: 1, deep: 0, kind: NAP, feather: (aa) => edge(aa) * 1.8, thin: thin(tall ? 0.42 : 0.36), lump: tex, mid: null });
    if (o.fuzz) fuzz(Y, C, o.fuzz, LINED, tex);
  }
  // the coils that stand off all the others: a soft rim where the head's outline is
  const fuzz = (Y, C, n, line, lump) => hairTufts(Y, C, hairDice(61), n, { edge: (d) => sm01((hairY(d) - Math.max(line(Math.abs(Math.atan2(d[0], d[2]))) + 0.02, 0.24)) / 0.05), at: 0.92, lump, h: 0.0042, w: 0.012, thin: 0.42, kind: NAP });
  // a horseshoe: bare on top, cut short round the sides and the back
  function* horseshoeCut(Y, far, nap) {
    const dice = hairDice(29), top = (aa) => horseshoe(aa) + (far ? 0.055 : 0.120);
    const C = cutComb(far, 30, { root: (t, side) => { const d = hairlineDir(side * t * Math.PI, Math.max(top(t * Math.PI), hairKeys(HAIRLINES.m, t * Math.PI) + 0.004)), r = skinR(d); return [d[0] * r, HAIR_CY + d[1] * r, d[2] * r]; }, tied: true, line: "m", rise: 0.016, T: (d) => lerpN(nap ? 0.0050 : 0.0085, nap ? 0.0030 : 0.0045, hairLow(d, 0.40, 0.16)) * sm01((horseshoe(Math.abs(Math.atan2(d[0], d[2]))) + 0.115 - hairY(d)) / 0.10) });
    const rim = (d) => { const a = Math.atan2(d[0], d[2]); return sm01((hairY(d) - horseshoe(Math.abs(a)) - 0.010 * (vnoise(a * 4, 4) - 0.5) - 0.016 * (vnoise(a * 15, 9) - 0.5)) / 0.105); };
    const thin = (t) => (d) => far ? 0 : 1 - (1 - t) * (1 - 0.24 * hairLow(d, 0.36, 0.14)) * (1 - rim(d));
    hairCap(Y, C, { far, lie: far ? 1 : nap ? 0.4 : 0.85, deep: far ? 0.14 : nap ? 0.12 : 0.22, kind: nap ? NAP : CROPPED, feather: FEATHER, thin: thin(nap ? 0.10 : 0) });
    if (nap && !far) hairCap(Y, C, { lie: 1, deep: 0, kind: NAP, feather: FEATHER, thin: thin(0.36), mid: null });
    if (far || nap) return;
    yield* hairRings(Y, C, [[0.12, 36], [0.34, 38], [0.56, 36], [0.76, 30]], dice, (a, v, d, k) => {
      const r = rim(d), L = C.long(C.at(a)); if (r > 0.75 || L < 0.05) return null; const b = Math.sign(d[0]) * lerpN(0.10, 0.02, v) * sm01((Math.PI - Math.abs(Math.atan2(d[0], d[2]))) / 1.1);
      return { long: dice(0.018, 0.032), w: dice(0.006, 0.011), k: 4, from: 0.85, to: dice(0.9, 1.15), turn: b + dice(-0.06, 0.06), deep: 0.18, deepTip: 0, thin: 0.22 + 0.6 * r, edge: [0.7, 0.5] };
    });
  }
  // a line drawn with the clippers: straight over the brow, a corner at the temple
  const LINED = (aa) => aa > 1.04 ? hairEdge("m", aa) : Math.min(hairEdge("m", aa), hairKeys([[0, 0.473], [0.62, 0.472], [0.72, 0.462], [0.84, 0.432], [1.04, 0.380]], aa));
  // the clippers' line round a head: skin under it, hair above
  const CLIPPED = (aa) => Math.max(hairEdge("m", aa), aa > 1 ? 0.335 : 0), clipSides = (Y, C, kind) => hairCap(Y, C, { off: 0.0004, lie: 0.12, deep: 0.05, kind, feather: (aa) => FEATHER(aa) * 0.5, thin: (d) => 0.10 + 0.86 * sm01(hairLow(d, 0.47, 0.22)) });
  const clipTop = (front, o) => hairComb(Object.assign({ cols: 30, rows: HAIR_ROWS, ragged: 0, line: (aa) => Math.max(front(aa), lerpN(0.39, 0.42, sm01((aa - 1.2) / 0.8))) }, o));
  // (a "+" after its name: the same cut on hair that coils)
  const HAIR_MAKE = {
    // shaved close: skin with a few millimetres of hair on it, in two storeys
    buzz: function* (Y, far) {
      const C = cutComb(far, 28, { root: poleAt(HAIR_CROWN), line: "m", rise: 0.012, T: () => 0.0024 });
      if (far) return hairCap(Y, C, { far, lie: 1, deep: 0.05, thin: (d) => 0.05 + 0.20 * hairLow(d) });
      hairCap(Y, C, { lie: 0.5, deep: 0.10, kind: CROPPED, feather: FEATHER, thin: (d) => 0.12 + 0.20 * hairLow(d), mid: [1, 1] });
      hairCap(Y, C, { lie: 1, deep: 0, kind: CROPPED, feather: (aa) => FEATHER(aa) * 1.8, thin: (d) => 0.52 + 0.25 * hairLow(d), mid: null });
    },
    "buzz+": (Y, far) => napped(Y, far, { line: "m", soft: 0.011, top: 0.0036, low: 0.0026, grain: 0.10, bare: 0.18 }),
    "crop+": (Y, far) => napped(Y, far, { line: "m", soft: 0.009, top: 0.0075, low: 0.0032, grain: 0.06, bare: 0.40 }),
    "short+": (Y, far) => napped(Y, far, { line: LINED, top: 0.0190, low: 0.0060, y1: 0.45, y0: 0.24, grain: 0.03, bare: 0.35, b1: 0.34, b0: 0.16, fuzz: 420 }),
    "receding+": (Y, far) => napped(Y, far, { line: (aa) => hairEdge("m", aa) + goneBack(aa), soft: 0.018, top: 0.0042, low: 0.0030, grain: 0.14, bare: 0.18, sparse: (d) => 0.30 * sm01((d[1] - 0.45) / 0.35) }),
    "balding+": (Y, far) => horseshoeCut(Y, far, true), "messy+": (Y, far) => HAIR_MAKE["short+"](Y, far), "slick+": (Y, far) => HAIR_MAKE["short+"](Y, far), "swept+": (Y, far) => HAIR_MAKE["short+"](Y, far), "pixie+": (Y, far) => HAIR_MAKE["short+"](Y, far),
    // clippers up the sides to nothing at the ear, a short top pushed forward
    fade: function* (Y, far) {
      const dice = hairDice(4), T = (d) => hairT(0.022, 0.012, 0.016, 0.018, d) * (1 - 0.88 * hairLow(d, 0.53, 0.42));
      const C = cutComb(far, 30, { root: poleAt(HAIR_CROWN), line: far ? CLIPPED : "m", ragged: 0.002, rise: 0.016, T });
      if (far) return hairCap(Y, C, { far, lie: 1, deep: 0.28, kind: CROPPED, thin: (d) => 0.45 * hairLow(d, 0.47, 0.33) });
      clipSides(Y, C, CROPPED);
      const low = (d) => hairLow(d, 0.53, 0.44), top = clipTop((aa) => hairKeys(HAIRLINES.m, aa), { kind: (d) => lerpN(1, 0.66, low(d)), root: poleAt(HAIR_CROWN), rise: 0.022, T: (d) => hairT(0.022, 0.012, 0.016, 0.018, d) * (1 - 0.72 * hairLow(d, 0.55, 0.43)) });
      hairCap(Y, top, { lie: 0.9, deep: 0.34, feather: (aa) => aa < 0.95 ? 0.012 : 0.028, thin: (d) => 0.25 * low(d) });
      yield* hairRings(Y, top, [[0.04, 14], [0.16, 24], [0.29, 32], [0.42, 38], [0.55, 42], [0.68, 42], [0.80, 40], [0.90, 34]], dice, (a, v, d, k) => {
        const l = low(d); if (l > 0.80) return null;
        return { long: Math.min(lerpN(0.034, 0.014, l) * dice(0.75, 1.25), d[2] > 0.05 ? (1 - v) * top.long(top.at(a)) + dice(-0.008, 0.006) : 1), w: dice(0.006, 0.012), k: 4, tip: 0.35, from: 0.88, to: dice(0.90, 1.12), lift: dice(0, 0.005) * (1 - l), sway: dice(-0.003, 0.003), turn: dice(-0.16, 0.16), deep: 0.42, deepTip: dice(0, 0.28), thin: 0.10 + 0.3 * l, edge: [0.6, 0.4] };
      });
      babyHairs(Y, top, dice, 18, -0.9, 0.9, -1, 0.009);
    },
    "fade+": function* (Y, far) {
      const tex = curlLump(260, 0.13, 0.0016), C = cutComb(far, 30, { root: poleAt([0, 0.60, -0.05]), line: far ? CLIPPED : LINED, ragged: 0.002, rise: 0.014, T: (d) => lerpN(0.0125, 0.0020, hairLow(d, 0.52, 0.40)) });
      if (far) return hairCap(Y, C, { far, lie: 1, deep: 0.05, kind: NAP, thin: (d) => 0.45 * hairLow(d, 0.47, 0.33) });
      clipSides(Y, C, NAP);
      const top = clipTop(LINED, { root: poleAt([0, 0.60, -0.05]), rise: 0.024, T: (d) => lerpN(0.0125, 0.0045, hairLow(d, 0.56, 0.42)) });
      hairCap(Y, top, { lie: 0.8, deep: 0.26, kind: NAP, feather: (aa) => aa < 0.95 ? 0.004 : 0.030, lump: tex });
      hairCap(Y, top, { lie: 1, deep: 0, kind: NAP, feather: (aa) => aa < 0.95 ? 0.007 : 0.040, thin: () => 0.42, lump: tex, mid: null });
      fuzz(Y, top, 300, (aa) => Math.max(LINED(aa), 0.42), tex);
    },
    // tapered at the sides and the nape, a few centimetres on top that go up off the brow and over to one side
    short: function* (Y, far) {
      const dice = hairDice(3), C = cutComb(far, 30, { kind: (d) => lerpN(1, 0.66, hairLow(d, 0.44, 0.34)), root: poleAt([-0.02, 0.60, -0.10]), path: brushed(0.95), line: "m", rise: 0.036, T: (d) => hairT(0.0190, 0.0100, 0.013, 0.0250, d) * (1 - 0.66 * hairLow(d)) });
      hairCap(Y, C, { far, lie: far ? 1 : 0.88, deep: far ? 0.26 : 0.34, feather: FEATHER, thin: (d) => 0.36 * hairLow(d) });
      if (far) return; yield;
      const front = (d) => sm01((d[2] - 0.30) / 0.28) * (1 - hairLow(d, 0.42, 0.36));
      yield* hairRings(Y, C, [[0.03, 14], [0.13, 24], [0.25, 32], [0.37, 36], [0.49, 38], [0.61, 38], [0.73, 36], [0.85, 32]], dice, (a, v, d, k) => {
        const l = hairLow(d); if (l > 0.97 || front(d) > 0.5) return null;
        return { long: Math.min(lerpN(0.046, 0.017, l) * dice(0.75, 1.2), d[2] > 0.05 ? (1 - v) * C.long(C.at(a)) + dice(-0.012, 0.003) : 1), w: lerpN(0.011, 0.009, l) * dice(0.7, 1.3), k: l > 0.5 ? 3 : 5, tip: 0.32, from: 0.86, to: dice(0.88, 1.06), lift: dice(-0.001, 0.003) * (1 - l), sway: dice(-0.003, 0.003), turn: dice(-0.09, 0.09), deep: k ? 0.45 : 0.25, deepTip: dice(0, 0.28), thin: lerpN(0.06, 0.32, l), edge: [0.6, 0.35] };
      });
      for (let i = 0; i < 118; i++) {
        const a = lerpN(-1.12, 1.12, (i * 0.7548777 + 0.21) % 1), L = C.long(C.at(a)), e = 0.002 + 0.062 * Math.pow((i * 0.5698403 + 0.4) % 1, 1.25), v = 1 - e / L; if (front(C.dir(C.at(a), v)) < 0.25) continue;
        combLock(Y, C, { a, v, way: -1, long: dice(0.030, 0.044), w: dice(0.008, 0.014), k: 6, tip: 0.35, from: e < 0.012 ? 0.7 : 0.86, to: dice(0.94, 1.08), lift: dice(-0.001, 0.007), sway: dice(-0.003, 0.003), turn: dice(-0.10, 0.10), deep: e < 0.012 ? 0.16 : 0.42, deepTip: dice(0, 0.24), thin: 0.06, thinTip: 0.92, root: e < 0.012 ? 0.16 : 0.34, edge: i & 1 ? [0.65, 0.3] : [0.3, 0.65], roll: dice(-0.45, 0.45), u: dice(0, 1), v0: dice(0, 0.4), ph: dice(0, 6.28) });
      }
      babyHairs(Y, C, dice, 20, -1.1, 1.1, -1, 0.012);
      hairWisps(Y, C, dice, 16, {});
    },
    // cropped sides, the top cut into and pushed forward to a short fringe
    crop: function* (Y, far) {
      const dice = hairDice(5), line = (aa) => hairEdge("m", aa) - 0.004 * cl01(1 - aa / 0.8);
      const C = cutComb(far, 30, { kind: (d) => lerpN(1, 0.66, hairLow(d, 0.50, 0.42)), root: poleAt(HAIR_CROWN), line, rise: 0.020, T: (d) => hairT(0.021, 0.010, 0.013, 0.017, d) * (1 - 0.78 * hairLow(d, 0.50, 0.38)) });
      hairCap(Y, C, { far, lie: far ? 1 : 0.92, deep: far ? 0.32 : 0.36, feather: FEATHER, thin: (d) => 0.55 * hairLow(d, 0.48, 0.24) });
      if (far) return; yield;
      yield* hairRings(Y, C, [[0.03, 14], [0.14, 24], [0.26, 32], [0.38, 38], [0.50, 42], [0.62, 42], [0.74, 40], [0.86, 34]], dice, (a, v, d, k) => {
        const l = hairLow(d, 0.49, 0.38); if (l > 0.80) return null;
        return { long: lerpN(0.036, 0.016, l) * dice(0.75, 1.25), w: dice(0.006, 0.012), k: 4, tip: 0.35, from: 0.88, to: dice(0.90, 1.10), lift: dice(0, 0.005) * (1 - l), sway: dice(-0.003, 0.003), turn: dice(-0.18, 0.18), deep: 0.45, deepTip: dice(0, 0.3), thin: 0.10 + 0.2 * l, edge: [0.6, 0.4] };
      });
    },
    // grown out on top and pushed about: nothing lies the way the next one does
    messy: function* (Y, far) {
      const dice = hairDice(11), C = cutComb(far, 30, { kind: (d) => lerpN(1, 0.66, hairLow(d, 0.40, 0.30)), root: poleAt([0.03, 0.60, -0.10]), line: "m", rise: 0.024, T: (d) => hairT(0.027, 0.015, 0.018, 0.024, d) * (1 - 0.55 * hairLow(d)) });
      hairCap(Y, C, { far, lie: far ? 1 : 0.80, deep: far ? 0.33 : 0.48, feather: FEATHER, thin: (d) => 0.25 * hairLow(d) });
      if (far) return; yield;
      // (a dozen thick ones to a ring, each its own way, bent over at the end; finer hair on them)
      yield* hairRings(Y, C, [[0.04, 9], [0.16, 15], [0.30, 19], [0.45, 21], [0.60, 21], [0.75, 20], [0.87, 22]], dice, (a, v, d, k) => {
        const l = hairLow(d), fr = sm01((d[2] - 0.45) / 0.3) * (1 - l), L = C.long(C.at(a)), over = lerpN(dice(0.010, 0.026), 0.004, sm01((Math.abs(Math.atan2(d[0], d[2])) - 0.55) / 0.35));
        return { long: Math.min(lerpN(0.060, 0.026, l) * dice(0.8, 1.2), (1 - v) * L + over), w: lerpN(dice(0.016, 0.025), 0.013, l), k: 6, tip: 0.55, from: 0.80, to: dice(0.92, 1.08), lift: dice(0.000, 0.005) * (1 - 0.7 * l), sway: dice(-0.007, 0.007), wave: dice(2, 4), turn: dice(-0.30, 0.30) * (1 - 0.5 * l) + 0.18 * fr, deep: 0.55, deepTip: dice(0, 0.25), thin: 0.04 + 0.2 * l, thinTip: 0.75, edge: [0.35, 0.35], roll: dice(-0.35, 0.35) };
      });
      yield* hairFlow(Y, C, dice, 90, 0.10, (a, v, d) => { const l = hairLow(d); return l > 0.6 ? null : { long: Math.min(0.045 * dice(0.7, 1.2), (1 - v) * C.long(C.at(a)) + 0.004), w: dice(0.005, 0.009), k: 5, tip: 0.5, from: 1.0, to: dice(1.0, 1.10), lift: dice(0, 0.004), sway: dice(-0.006, 0.006), wave: dice(2, 4), turn: dice(-0.35, 0.35), deep: 0.3, deepTip: 0, thin: 0.35, thinTip: 0.92, roll: dice(-0.8, 0.8) }; });
    },
    // combed straight back off the forehead, the sides with it, to the nape
    slick: function* (Y, far) {
      const dice = hairDice(7), rows = far ? [0, 0.14, 0.30, 0.46, 0.62, 0.77, 0.90, 1] : [0, 0.04, 0.09, 0.15, 0.22, 0.29, 0.36, 0.43, 0.50, 0.57, 0.64, 0.71, 0.78, 0.85, 0.91, 0.96, 1], line = (aa) => Math.max(hairEdge("m", aa), aa > 0.9 ? 0.352 : 0);
      const C = hairComb({ far, cols: far ? 14 : 26, rows, span: 1.36, root: poleAt([0, 0.1, -0.28]), path: (d) => backLine("m", d), line, ragged: 0.004, rise: 0.028, T: (d) => hairT(0.021, 0.0085, 0.012, 0.022, d) * (1 - 0.45 * hairLow(d, 0.44, 0.20)) });
      const nape = (d) => d[2] < 0 ? 1 - sm01((hairY(d) - 0.105) / 0.075) : 0;
      scalpHair(Y, "m", far);
      hairCap(Y, C, { far, lie: far ? 1 : 0.92, deep: far ? 0.20 : 0.30, kind: (d, aw, e) => Math.min(frontKind(d, aw, e), lerpN(1, 0.66, hairLow(d, 0.30, 0.16))), feather: (aa) => aa < 1.0 ? 0.017 : 0.014, thin: (d) => far ? 0 : Math.max(0.25 * hairLow(d, 0.40, 0.16), nape(d)) });
      if (far) return; yield;
      yield* hairFlow(Y, C, dice, 200, 0.25, (a, v, d, k) => {
        const l = hairLow(d, 0.36, 0.20); if (l > 0.95) return null;
        return { way: -1, long: lerpN(0.088, 0.040, l) * dice(0.8, 1.15), w: dice(0.009, 0.015), k: 7, tip: 0.4, from: k ? 0.90 : 0.5, to: dice(0.92, 1.03), lift: 0, sway: dice(-0.0025, 0.0025), turn: dice(-0.03, 0.03), deep: k ? 0.32 : 0.15, deepTip: dice(0.14, 0.28), thin: 0.05, root: k ? dice(0.6, 0.9) : 0.24, roll: dice(-0.2, 0.2) };
      });
      babyHairs(Y, C, dice, 40, -1.0, 1.0, -1, 0.015);
      hairWisps(Y, C, dice, 10, { way: -1, long: 0.05, lift: 0.004, v0: 0.4, v1: 0.9 });
    },
    // medium length off a low side parting, over to the other side and down the temple there, close round the ears
    swept: function* (Y, far) {
      const dice = hairDice(17), pr = partRoot(-0.110, "m", 0.62, 0.030);
      const C = cutComb(far, 32, { kind: (d) => lerpN(1, 0.66, hairLow(d, 0.36, 0.24)), aPart: pr.aPart, reach: pr.reach, root: pr.root, path: brushed(0.55), line: "m", rise: 0.024, gap: far ? 0 : 0.0003, partW: 0.020, T: (d) => hairT(0.025, 0.0125, 0.015, 0.026, d) * (1 - 0.50 * hairLow(d)) });
      hairCap(Y, C, { far, lie: far ? 1 : 0.90, deep: far ? 0.29 : 0.34, feather: FEATHER });
      if (far) return; yield;
      yield* hairRings(Y, C, [[0.02, 28], [0.15, 30], [0.29, 34], [0.43, 36], [0.57, 38], [0.71, 38], [0.84, 36]], dice, (a, v, d, k) => {
        const l = hairLow(d), aw = Math.atan2(d[0], d[2]), end = (1 - v) * C.long(C.at(a)), over = sm01((aw - 0.15) / 0.7) * (1 - sm01((aw - 1.15) / 0.3)), past = over * 0.014 + 0.002;
        return { long: Math.min(lerpN(0.085, 0.034, l) * dice(0.8, 1.15), end + past * dice(-0.6, 1.2)), w: dice(0.009, 0.015), k: 6, tip: 0.28, from: 0.86, to: dice(0.90, 1.07), lift: dice(0, 0.004) * (1 - l), sway: dice(-0.004, 0.004), wave: dice(2, 4), turn: dice(-0.07, 0.07), deep: k ? 0.45 : 0.2, deepTip: dice(0, 0.3), thin: lerpN(0.05, 0.25, l) };
      });
      hairWisps(Y, C, dice, 16, { long: 0.055 });
    },
    // the hairline gone back at the temples, what is left thinner and lying down
    receding: function* (Y, far) {
      const dice = hairDice(23), line = (aa) => hairEdge("m", aa) + goneBack(aa);
      const C = cutComb(far, 30, { kind: (d) => lerpN(1, 0.66, hairLow(d, 0.44, 0.34)), root: poleAt([0.02, 0.60, -0.10]), line, ragged: 0.012, rise: 0.034, T: (d) => hairT(0.0052, 0.0080, 0.0095, 0.0050, d) * (1 - 0.60 * hairLow(d)) });
      const bare = (d) => 0.40 * sm01((d[1] - 0.45) / 0.35);
      hairCap(Y, C, { far, lie: far ? 1 : 0.92, deep: far ? 0.18 : 0.22, feather: (aa) => FEATHER(aa) * (aa < 1 ? 1.3 : 1), thin: (d) => 1 - (1 - 0.34 * hairLow(d)) * (1 - bare(d)) });
      if (far) return; yield;
      yield* hairRings(Y, C, [[0.03, 20], [0.14, 28], [0.27, 34], [0.40, 34], [0.54, 32], [0.68, 32], [0.82, 28]], dice, (a, v, d, k) => {
        const l = hairLow(d); if (l > 0.94) return null;
        const end = (1 - v) * C.long(C.at(a)), fr = sm01((d[2] - 0.35) / 0.3) * (1 - l);
        return { long: Math.min(lerpN(0.044, 0.017, l) * dice(0.8, 1.2), fr > 0.2 ? Math.max(0.010, end - dice(0.004, 0.024)) : 1), w: dice(0.007, 0.012) * (1 - 0.3 * fr), k: 4, from: 0.84, to: dice(0.90, 1.05), sway: dice(-0.002, 0.002), turn: dice(-0.12, 0.12), deep: 0.3 - 0.2 * fr, deepTip: dice(0, 0.2) * (1 - fr), thin: 0.25 + 0.2 * bare(d) + 0.15 * fr, thinTip: 0.96, edge: [0.7, 0.5] };
      });
      for (let i = 0; i < 90; i++) {
        const a = dice(-1.05, 1.05), L = C.long(C.at(a)), e = 0.004 + 0.050 * Math.pow(dice(0, 1), 1.4);
        combLock(Y, C, { a, v: 1 - e / L, long: Math.min(e * 0.96, dice(0.014, 0.026)), w: dice(0.0035, 0.0065), k: 3, tip: 0.6, from: 0.7, to: dice(0.8, 1.2), turn: dice(-0.16, 0.16), deep: 0.06, deepTip: 0, thin: 0.30, thinTip: 0.95, root: 0.2, edge: [0.7, 0.7], roll: dice(-0.7, 0.7), u: dice(0, 1), v0: dice(0, 0.4) });
      }
      babyHairs(Y, C, dice, 26, -1.05, 1.05, 1, 0.010);
    },
    balding: (Y, far) => horseshoeCut(Y, far),
    // round, picked out: coils in every direction, light in its edge
    afro: function* (Y, far) {
      const dice = hairDice(31), tex = curlLump(170, 0.165, 0.0050), oy = HAIR_CY - 0.405, oz = 0.030, rx = 0.405, ry = 0.345, rz = 0.400;
      const T = (d) => { const a = (d[0] / rx) ** 2 + (d[1] / ry) ** 2 + (d[2] / rz) ** 2, b = 2 * (oy * d[1] / (ry * ry) + oz * d[2] / (rz * rz)), c = (oy / ry) ** 2 + (oz / rz) ** 2 - 1; return Math.max(0.009, ((-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a) - skinR(d)) * 0.335); };
      const C = cutComb(far, 36, { root: poleAt([0, 0.60, -0.04]), line: "f", rise: 0.036, T });
      if (far) return hairCap(Y, C, { far, lie: 1, deep: 0.20, kind: COIL });
      const round = (d) => tex(d);
      hairCap(Y, C, { lie: 0.86, deep: 0.45, kind: COIL, feather: () => 0.010, lump: round });
      hairCap(Y, C, { lie: 0.93, deep: 0.12, kind: COIL, feather: () => 0.016, thin: () => 0.38, lump: round });
      hairCap(Y, C, { lie: 1.0, deep: 0, kind: COIL, feather: () => 0.022, thin: () => 0.66, lump: round, mid: null });
      hairTufts(Y, C, dice, 520, { edge: rimOf(C, (aa) => hairEdge("f", aa)), at: 0.97, lump: round, h: 0.010, w: 0.019, thin: 0.42, scale: 1.5 });
    },
    // loose curls, a finger wide each
    curly: function* (Y, far) {
      const dice = hairDice(37), tex = curlLump(84, 0.235, 0.0070), C = cutComb(far, 36, { root: poleAt(HAIR_CROWN), line: "f", rise: 0.026, T: (d) => hairT(0.027, 0.016, 0.018, 0.026, d) * (1 - 0.40 * hairLow(d)) });
      if (far) return hairCap(Y, C, { far, lie: 1, deep: 0.30, kind: COIL });
      hairCap(Y, C, { lie: 0.72, deep: 0.62, kind: COIL, scale: 0.46, feather: () => 0.010, lump: tex });
      hairCap(Y, C, { lie: 0.86, deep: 0.25, kind: COIL, scale: 0.40, feather: () => 0.016, thin: () => 0.42, lump: tex });
      hairCap(Y, C, { lie: 1.0, deep: 0, kind: COIL, scale: 0.44, feather: () => 0.022, thin: () => 0.68, lump: tex, mid: null });
      hairTufts(Y, C, dice, 300, { edge: rimOf(C, (aa) => hairEdge("f", aa)), at: 0.95, lump: tex, h: 0.013, w: 0.026, thin: 0.42, scale: 0.44 });
      // (a few fall over the line of it, onto the forehead)
      for (let i = 0; i < 18; i++) {
        const a = lerpN(-1.05, 1.05, (i + dice(0, 1)) / 18), l = hairEdge("f", Math.abs(a)), y0 = l + dice(0.030, 0.060), y1 = l - dice(-0.010, 0.026), w = dice(-0.10, 0.10);
        curl(Y, (s) => { const d = hairlineDir(a + w * s, lerpN(y0, y1, s)); return [hairOver(d, lerpN(0.018, 0.004, sm01(s))), hairOut(d)]; }, { out: 0, r: dice(0.0030, 0.0050), turns: dice(1.0, 1.9), w: dice(0.005, 0.008), ph: dice(0, 6.28), u: dice(0, 1), deep: 0.30, thinTip: 0.70 });
      }
    },
    // rows plaited tight to the skin from the brow to the nape, bare skin between
    cornrows: function* (Y, far) {
      const C = cutComb(far, 28, { root: poleAt([0, 0.24, -0.285]), tied: true, line: "m", ragged: 0.002, rise: 0.010, T: () => 0.006 });
      hairCap(Y, C, { far, lie: far ? 1 : 0.10, deep: far ? 0.20 : 0, kind: CROPPED, feather: (aa) => FEATHER(aa) * 0.4, thin: () => far ? 0.30 : 0.62 });
      if (far) return; yield;
      for (let i = -5; i <= 5; i++) {
        const l = i * 0.205, x = Math.sin(l), c = Math.cos(l), at = (t) => [x, c * Math.sin(t), c * Math.cos(t)], on = (t) => { const d = at(t); return hairY(d) - hairEdge("m", Math.abs(Math.atan2(d[0], d[2]))) - 0.006; };
        let t0 = 0.2, t1 = 3.9; while (t0 < 1.6 && on(t0) < 0) t0 += 0.02; while (t1 > 1.6 && on(t1) < 0) t1 -= 0.02;
        const n = Math.max(6, Math.round((t1 - t0) * 11)) + 1, pts = []; for (let q = 0; q < n; q++) { const s = q ? (q - 0.5) / (n - 1.5) : 0; pts.push(hairOver(at(lerpN(t0, t1, s)), 0.0022 * sm01(s * 9))); }
        plait(Y, pts, 0.0062, { flat: 0.62, weave: 0.13, seg: 4, up: hairOut(at(t0)), start: 0.24, end: 0.75 });
      }
    },
    // ropes from the crown, side by side, down past the ears and the nape
    locs: function* (Y, far) {
      const dice = hairDice(43), C = cutComb(far, 28, { root: poleAt([0, 0.60, -0.04]), line: "m", rise: 0.020, T: (d) => hairT(0.012, 0.008, 0.010, 0.009, d) });
      hairCap(Y, C, { far, lie: 0.7, deep: 0.5, kind: far ? CROPPED : COIL, feather: (aa) => FEATHER(aa) * 0.6 });
      const D = hangRopes(Y, far, partRoot(0.070, "m", 0.72, 0.004).root), N = far ? 14 : 46;
      for (let i = 0; i < N; i++) {
        const c = (i + 0.5 + dice(-0.2, 0.2)) / N * (D.W - 1), t = i % 3, r = dice(0.0042, 0.0056) * (far ? 2.5 : 1), k = far ? 5 : 13, r0 = t * 1.4 + dice(0, 0.4), r1 = D.R - 1 - dice(0, 1.1), pts = [], ph = dice(0, 6.28), w = 1.2 * dice(-0.3, 0.3);
        for (let q = 0; q <= k; q++) { const s = Math.pow(q / k, 1.25), x = c + w * s, y = lerpN(r0, r1, s), [p, n] = D.spot(x, y); pts.push(v3add(v3add(p, n, (0.004 + (2 - t) * 0.0036) * sm01(s / 0.30) + 0.0015 * Math.sin(ph + s * 7)), [1, 0, 0], 0.0015 * Math.sin(ph * 2 + s * 9))); }
        hairRope(Y, pts, (s, i) => r * (0.75 + 0.25 * sm01(s / 0.2)) * (1 - 0.55 * sm01((s - 0.93) / 0.07)) * (1 + 0.10 * Math.sin(ph + i * 2.4)), { seg: far ? 3 : 4, mid: 3, kind: far ? CROPPED : COIL, twist: 0.6, u: dice(0, 0.8), v0: dice(0, 0.8), deep: (s, i, q) => 0.28 * (1 - sm01(s / 0.3)) + 0.12 });
      }
    },
    // the same head plaited: thin, even, long
    braids: function* (Y, far) {
      const dice = hairDice(47), C = cutComb(far, 28, { root: poleAt([0, 0.60, -0.04]), line: "f", ragged: 0.002, rise: 0.016, T: (d) => 0.007 });
      hairCap(Y, C, { far, lie: 0.45, deep: 0.35, kind: CROPPED, feather: (aa) => FEATHER(aa) * 0.6 });
      const D = hangRopes(Y, far, partRoot(0.002, "f", 0.72, 0.004).root, true), N = far ? 14 : 52;
      for (let i = 0; i < N; i++) {
        const c = (i + 0.5 + dice(-0.15, 0.15)) / N * (D.W - 1), t = i % 3, r = 0.0036 * (far ? 2.7 : 1), r0 = t * 1.5 + dice(0, 0.3), r1 = D.R - 1 - dice(0, 0.5), k = far ? 5 : 15, pts = [], w = dice(-0.3, 0.3), ph = dice(0, 6.28);
        for (let q = 0; q <= k; q++) { const s = q / k, x = c + w * s, y = lerpN(r0, r1, s), [p, n] = D.spot(x, y); pts.push(v3add(p, n, (0.003 + (2 - t) * 0.0030) * sm01(s / 0.26) + 0.001 * Math.sin(ph + s * 5))); }
        if (far) hairRope(Y, pts, () => r, { seg: 3, deep: 0.15 }); else plait(Y, pts, r, { flat: 0.8, end: 0.5, u: dice(0, 0.8), seg: 3, mid: 3 });
      }
    },
    // to the jaw, a full fringe, the ends turned in
    bob: function* (Y, far) {
      const dice = hairDice(53), pr = partRoot(-0.060, "f", 0.70, 0.004);
      const D = hairDrape({ far, n: 14, front: 1.02, root: pr.root, T: (d) => hairT(0.017, 0.010, 0.013, 0.010, d), partT: 0.55, hang: 0.0095, end: (aa) => lerpN(0.092, 0.118, sm01((aa - 1.4) / 1.4)), under: 0.016, flare: 0.004 });
      D.sheet(Y); hairFringe(Y, pr, far, dice); if (far) return;
      yield* drapeLocks(Y, D, dice, 74, (c, u, i) => ({ r0: dice(0.1, 0.6) + (i % 4) * 1.7, r1: D.R - 1 + dice(-0.5, 0.18), w: dice(0.010, 0.017), k: 9, from: 0.0005, to: dice(0.0005, 0.0045), drift: dice(-0.3, 0.3), sway: dice(-0.002, 0.002), deep: 0.35, deepTip: dice(0, 0.25), tip: 0.55, thinTip: 0.8 }));
      yield* drapeLocks(Y, D, dice, 30, (c, u) => ({ r0: D.R1 - 0.5, r1: D.R - 1 + dice(-0.4, 0.15), w: dice(0.012, 0.018), k: 5, from: -0.004, to: dice(-0.009, -0.004), deep: 0.65, deepTip: 0.45, tip: 0.6, thinTip: 0.7 }));
      yield* drapeLocks(Y, D, dice, 16, (c, u) => ({ r0: dice(0.5, 4), r1: D.R - 1 + dice(-1.5, 0.2), w: dice(0.004, 0.007), k: 7, from: 0.002, to: dice(0.004, 0.009), drift: dice(-0.8, 0.8), sway: dice(-0.006, 0.006), deep: 0.1, thin: 0.6, thinTip: 0.94, roll: dice(-1.3, 1.3), tip: 0.5 }));
    },
    long: function* (Y, far) { yield* longHair(Y, far, 59, { part: 0.100, end: (aa) => -0.120 - 0.135 * sm01((aa - 1.0) / 1.4) - 0.030 * sm01((aa - 2.4) / 0.7), wave: 0.004, len: 0.085, layers: 1.6, sweep: true }); },
    // a centre part, combed flat, one length
    straight: function* (Y, far) { yield* longHair(Y, far, 61, { part: 0.004, end: (aa) => -0.230 - 0.110 * sm01((aa - 1.0) / 1.4), wave: 0.0008, len: 0.2, layers: 0.35, flat: 0.8 }); },
    // to the shoulders, bent in waves
    waves: function* (Y, far) { yield* longHair(Y, far, 67, { part: 0.055, end: (aa) => 0.010 - 0.130 * sm01((aa - 1.45) / 0.9), wave: 0.0060, len: 0.070, layers: 1.3, hang: 0.015, full: 1.2 }); },
    // a mass of curls to the shoulders
    curls: function* (Y, far) {
      const dice = hairDice(71), pr = partRoot(0.060, "f", 0.70, 0.004), lump = (c, r) => 0.0035 * Math.sin(c * 2.3 + 1.7 * Math.sin(r * 1.1)) * Math.sin(r * 1.7 + c);
      const D = hairDrape({ far, farDeep: 0.31, n: 15, front: 0.86, root: pr.root, kind: far ? CROPPED : COIL, scale: 0.44, lump, T: (d) => hairT(0.020, 0.022, 0.024, 0.016, d), partT: 0.45, hang: 0.017, end: (aa) => 0.030 - 0.090 * sm01((aa - 1.45) / 0.9), flare: 0.010, edge: 0.3, drift: -0.08, fall: 6, back: true });
      D.sheet(Y, 0, 0, 0.62); if (far) return;
      D.sheet(Y, 0.0055, 0.40, 0.25);
      for (let i = 0; i < 230; i++) { const c = (i * 0.7548777 + 0.1) % 1 * (D.W - 1), r = lerpN(1.2, D.R - 2, (i * 0.5698403 + 0.4) % 1), [p, n] = D.spot(c, r); hairTuft(Y, dice, v3add(p, n, 0.004), n, { h: 0.014, w: 0.030, thin: 0.42, scale: 0.44 }, i); }
      for (let i = 0; i < 64; i++) {
        const c = (i + dice(0, 1)) / 64 * (D.W - 1), r1 = D.R - 1 + dice(-1.2, 0.7), r0 = Math.max(0.5, r1 - dice(3, 6));
        curl(Y, (s) => D.spot(c, lerpN(r0, r1, s)), { out: dice(-0.002, 0.010), r: dice(0.0035, 0.0060), turns: dice(1.6, 3.0), w: dice(0.006, 0.009), ph: dice(0, 6.28), u: dice(0, 1), deep: 0.30, thinTip: 0.75 });
      }
    },
    // close at the nape, longer over the brow and swept aside, wisps before the ear
    pixie: function* (Y, far) {
      const dice = hairDice(73), C = cutComb(far, 32, { root: poleAt([-0.045, 0.60, -0.085]), path: brushed(1.05), line: "f", rise: 0.018, T: (d) => hairT(0.027, 0.014, 0.022, 0.023, d) * (1 - 0.55 * hairLow(d)) });
      hairCap(Y, C, { far, lie: far ? 1 : 0.82, deep: far ? 0.32 : 0.42, kind: STRAND, feather: FEATHER });
      if (far) return; yield;
      yield* hairRings(Y, C, [[0.03, 14], [0.13, 26], [0.25, 34], [0.37, 38], [0.49, 42], [0.61, 44], [0.73, 44], [0.86, 40]], dice, (a, v, d, k) => {
        const l = hairLow(d), az = Math.atan2(d[0], d[2]), aw = Math.abs(az), end = (1 - v) * C.long(C.at(a)), brow = sm01((az + 0.50) / 0.9) * (1 - sm01((az - 0.95) / 0.25)), past = aw < 1.15 ? 0.006 + 0.048 * brow : aw < 1.45 ? 0.030 : aw < 2.0 ? 0.004 : 0.018;
        return { long: Math.min(lerpN(0.074, 0.034, l) * dice(0.8, 1.2), end + past * dice(0.70, 1.0)), w: dice(0.009, 0.015) * (1 - 0.3 * l), k: 7, tip: 0.40, from: 0.86, to: dice(0.90, 1.06), lift: dice(0, 0.003), sway: dice(-0.003, 0.003), turn: dice(-0.06, 0.06) + 0.42 * brow * sm01((v - 0.35) / 0.3), deep: 0.45, deepTip: dice(0.02, 0.28), thin: 0.06, thinTip: 0.88 };
      });
      hairWisps(Y, C, dice, 18, {});
    },
    pony: function* (Y, far) {
      const dice = hairDice(79); yield* pulledBack(Y, far, dice, [0, 0.40, -0.32]);
      hairTail(Y, [[0, 0.405, -0.270], [0, 0.416, -0.345], [0.006, 0.375, -0.418], [0.012, 0.250, -0.445], [0.014, 0.080, -0.432], [0.006, -0.080, -0.412], [-0.004, -0.200, -0.424]], (s) => 0.0125 + 0.0125 * sm01((s - 0.10) / 0.18) - 0.0215 * sm01((s - 0.45) / 0.55), dice, { far, locks: 34 });
    },
    ponylow: function* (Y, far) {
      const dice = hairDice(83); yield* pulledBack(Y, far, dice, [0, 0.215, -0.270]);
      hairTail(Y, [[0, 0.225, -0.262], [0, 0.212, -0.318], [0.004, 0.150, -0.352], [0.010, 0.050, -0.358], [0.012, -0.060, -0.346], [0.004, -0.150, -0.350]], (s) => 0.0120 + 0.0110 * sm01((s - 0.10) / 0.18) - 0.0200 * sm01((s - 0.45) / 0.55), dice, { far, locks: 30 });
    },
    bun: function* (Y, far) { const dice = hairDice(89), c = [0, 0.555, -0.235]; yield* pulledBack(Y, far, dice, c); coiledBun(Y, far, dice, c, 0.0210, 0.0145, 0.5); },
    // loose at the nape, strands left out by the face
    lowbun: function* (Y, far, neat) {
      const dice = hairDice(97), c = [0, 0.235, -0.280]; yield* pulledBack(Y, far, dice, c, 1.35); coiledBun(Y, far, dice, c, 0.0225, 0.0140, 1.5); if (far || neat) return;
      // (what has come loose before the ears: a few fine hairs a side, each a little its own way)
      for (const [sg, a0, lo] of [[1, 1.15, -0.80], [-1, 1.20, -0.62]]) for (let i = 0; i < 11; i++) {
        const j = dice(-0.030, 0.030), h = hairlineDir(sg * (a0 + 0.08 + j), hairEdge("f", a0 + 0.08 + j) + dice(0.020, 0.050)), e0 = Math.asin(h[1]), l = lo + dice(0, 0.55) * (i > 3 ? 1 : 0.15), b = dice(-0.02, 0.035), at = (t, a) => hairDir(sg * (a0 + a + j * (1 - 0.5 * t)), lerpN(e0, l, t));
        sweepLock(Y, [h, at(0.16, 0.03), at(0.42, 0.01 - b), at(0.70, -0.02), at(1, 0.02 + b)], [0.003, 0.0060, 0.0085, 0.0085, 0.0050 + dice(0, 0.006)], { u: dice(0, 1), v0: dice(0, 0.4), w: dice(0.0026, 0.0052), k: 14, deep: 0.16, deepTip: 0, thin: 0.34, thinTip: 0.96, root: 0.10, tip: 0.45, roll: dice(-0.6, 0.6), edge: [0.6, 0.6] });
      }
    },
    // (nothing loose: the knot worn under a hat)
    knot: function* (Y, far) { yield* HAIR_MAKE.lowbun(Y, far, true); },
    pigtail: function* (Y, far) {
      const dice = hairDice(101), pr = partRoot(0, "f", 0.95, 0.045), tie = (sg) => { const d = hairDir(sg * 1.98, 0.30), r = skinR(d) + 0.010; return [d[0] * r, HAIR_CY + d[1] * r, d[2] * r]; };
      const C = cutComb(far, 32, { aPart: 0, reach: 0.95, root: pr.root, line: "f", rise: 0.022, gap: far ? 0 : 0.0002, T: (d) => hairT(0.012, 0.009, 0.010, 0.010, d) });
      hairCap(Y, C, { far, lie: far ? 1 : 0.88, deep: far ? 0.26 : 0.32, kind: STRAND, feather: FEATHER });
      if (!far) yield* hairRings(Y, C, [[0.02, 26], [0.20, 28], [0.40, 30], [0.60, 30], [0.78, 28]], dice, (a, v, d, k) => { const end = (1 - v) * C.long(C.at(a)); return { long: Math.min(0.060 * dice(0.8, 1.2), end), w: dice(0.010, 0.016), k: 5, from: 0.9, to: dice(0.92, 1.06), turn: dice(-0.05, 0.05), deep: 0.4, deepTip: dice(0, 0.2), thin: 0.05 }; });
      if (!far) for (let i = 0; i < 30; i++) { const a = lerpN(-0.88, 0.88, (i + dice(0, 1)) / 30), h = hairDir(a * 0.8, dice(0.66, 1.15)), e = hairlineDir(a, 0.425 + dice(-0.014, 0.014)); sweepLock(Y, [h, v3unit(v3mix(h, e, 0.5)), e], [0.0085, 0.0115, 0.005], { u: dice(0, 1), v0: dice(0, 0.4), w: dice(0.009, 0.015), k: 6, deep: 0.3, thin: 0.05, root: 0.45, tip: 0.45, thinTip: 0.85, roll: dice(-0.3, 0.3) }); }
      for (const sg of [-1, 1]) { const t = tie(sg), ox = t[0], oz = t[2]; hairTail(Y, [t, [ox + sg * 0.052, t[1] + 0.012, oz - 0.024], [ox + sg * 0.104, t[1] - 0.040, oz - 0.034], [ox + sg * 0.124, t[1] - 0.140, oz - 0.032], [ox + sg * 0.120, t[1] - 0.260, oz - 0.030], [ox + sg * 0.128, t[1] - 0.360, oz - 0.034]], (s) => 0.0105 + 0.0100 * sm01((s - 0.10) / 0.20) - 0.0180 * sm01((s - 0.45) / 0.55), dice, { far, locks: 20 }); }
    },
  };
  // hair to the shoulders and past them, off a parting. part where it is, wave how far it bends every `len` metres,
  // layers how unevenly it is cut (net rows), sweep: more of it over one side of the brow
  function* longHair(Y, far, seed, o) {
    const dice = hairDice(seed), pr = partRoot(o.part, "f", 0.70, 0.004), f = o.full || 1, K = 2 * Math.PI / o.len;
    const D = hairDrape({ far, n: 14, front: 1.00, root: pr.root, T: (d) => hairT(0.0155, 0.011, 0.014, 0.010, d) * f * (o.flat || 1), partT: 0.45, hang: o.hang || 0.0105, end: o.end, under: 0.002, flare: 0.002 * f, drift: -0.05, back: true, fall: 8, wave: (c, y) => { const p = K * y * (1 + 0.10 * Math.sin(c * 0.8)) + 1.3 * Math.sin(c * 0.75) + c * 0.35, k = sm01((0.150 - y) / 0.10); return [o.wave * k * Math.sin(p), o.wave * 0.7 * k * Math.cos(p + 0.6)]; } });
    D.sheet(Y); if (far) return;
    yield* drapeLocks(Y, D, dice, 92, (c, u, i) => ({ r0: dice(0.1, 0.7) + (i % 5) * 1.9, root: i % 5 ? 0.6 : 0.2, r1: D.R - 1 + dice(-o.layers, 0.25), w: dice(0.011, 0.019) * (o.flat ? 0.9 : 1), k: 11, from: 0.0005, to: dice(0.0005, 0.0055) * f, drift: dice(-0.35, 0.35), sway: dice(-0.004, 0.004) * f, turns: dice(2, 5), deep: 0.38, deepTip: dice(0, 0.28), tip: o.layers < 0.5 ? 0.7 : 0.4, thinTip: o.layers < 0.5 ? 0.75 : 0.9 }));
    // the under side of it, seen beside the neck and at the ends
    yield* drapeLocks(Y, D, dice, 34, (c, u) => ({ r0: D.R1 - 0.5, r1: D.R - 1 + dice(-0.6 * o.layers, 0.2), w: dice(0.014, 0.022), k: 7, from: -0.004, to: dice(-0.010, -0.004), sway: dice(-0.004, 0.004), deep: 0.68, deepTip: 0.4, tip: 0.5, thinTip: 0.8 }));
    yield* drapeLocks(Y, D, dice, 20, (c, u) => ({ r0: dice(0.5, 5), r1: D.R - 1 + dice(-3, 0.3), w: dice(0.004, 0.008), k: 9, from: 0.002, to: dice(0.004, 0.011), drift: dice(-0.9, 0.9), sway: dice(-0.008, 0.008), turns: dice(2, 6), deep: 0.1, thin: 0.58, thinTip: 0.94, roll: dice(-1.3, 1.3), tip: 0.5 }));
    if (o.sweep) for (let i = 0; i < 16; i++) { const t = (i + dice(0, 1)) / 16, h = v3unit(v3add(pr.root(0.05 + 0.35 * t, -1), [0, HAIR_CY, 0], -1)), e = -lerpN(1.02, 1.12, t); sweepLock(Y, [h, hairDir(-0.45 - 0.2 * t, lerpN(0.62, 0.75, t)), hairDir(-0.92, lerpN(0.28, 0.36, t)), hairDir(e, dice(-0.35, -0.05))], [0.006, 0.013, 0.012, 0.014], { u: dice(0, 1), v0: dice(0, 0.4), w: dice(0.010, 0.016), k: 9, deep: 0.3, thin: 0.05, tip: 0.35, edge: i & 1 ? [0.7, 0.2] : [0.2, 0.7] }); }
  }
  // (over the brow it comes out of the skin as fine short hair, and is strands a finger's breadth on)
  const frontKind = (d, aw, e) => Math.abs(aw) < 1.15 ? lerpN(0.72, 1, sm01(e / 0.018)) : STRAND;
  // sleek over the skull, every line on it running to the tie. loose: how full it is left
  function* pulledBack(Y, far, dice, tie, loose) {
    const f = loose || 1, line = (aa) => Math.max(hairEdge("f", aa), aa < 1.5 ? 0.318 : 0) - 0.008 * (1 - sm01((aa - 0.35) / 0.6));
    const C = cutComb(far, 40, Object.assign(far ? {} : { rows: [0, 0.07, 0.15, 0.23, 0.31, 0.39, 0.47, 0.55, 0.63, 0.71, 0.78, 0.85, 0.91, 0.96, 1] }, { root: poleAt(tie), tied: true, line, ragged: 0.011, rise: 0.030, T: (d) => hairT(0.0085, 0.0060, 0.0085, 0.0075, d) * f }));
    scalpHair(Y, "f", far);
    hairCap(Y, C, { far, lie: far ? 1 : 0.9, deep: far ? 0.20 : 0.28, kind: frontKind, feather: (aa) => aa < 1.1 ? 0.026 : 0.012, mid: [2, 2] }); if (far) return;
    yield* hairFlow(Y, C, dice, 210, 0.16, (a, v, d, k) => { const L = C.long(C.at(a)); if (L < 0.05) return null; return { way: -1, long: Math.min(0.090 * dice(0.8, 1.2), v * L * 0.95), w: dice(0.009, 0.015), k: 7, tip: 0.45, from: k ? 0.9 : 0.4, to: dice(0.94, 1.04 + 0.12 * (f - 1)), lift: dice(0, 0.004) * (f - 1), sway: dice(-0.002, 0.002) * f, turn: dice(-0.02, 0.02) * f, deep: k ? 0.30 : 0.15, deepTip: dice(0.12, 0.26), thin: 0.05, root: k ? dice(0.6, 0.9) : 0.24, roll: dice(-0.15, 0.15) }; });
    babyHairs(Y, C, dice, 14, 2.1, 4.2, -1, 0.022); babyHairs(Y, C, dice, 54, -1.12, 1.12, -1, 0.016); babyHairs(Y, C, dice, 26, -1.12, 1.12, 1, 0.006);
    hairWisps(Y, C, dice, Math.round(8 * f), { way: -1, long: 0.05, lift: 0.004 * f, v0: 0.3, v1: 0.95, low: 1 });
  }
  // the short fine hair along the line of a head that is combed off it: the brow's first millimetres, the sideburn, the nape
  function scalpHair(Y, line, far) {
    if (far) return; const C = hairComb({ cols: 40, rows: [0, 0.35, 0.7, 1], line, ragged: 0.006, rise: 0.012, T: () => 0.0014, root: (t, side) => { const a = side * t * Math.PI, aa = Math.abs(a), d = hairlineDir(a, hairEdge(line, aa) + (aa < 1.0 ? 0.030 : aa < 1.45 ? 0.130 : aa < 1.9 ? 0.040 : 0.055)), r = skinR(d); return [d[0] * r, HAIR_CY + d[1] * r, d[2] * r]; }, tied: true });
    hairCap(Y, C, { lie: 1, deep: 0, kind: CROPPED, feather: (aa) => aa < 1.0 ? 0.024 : 0.026, thin: (d, aw, e) => Math.abs(aw) < 1.0 ? 0.46 : line === "f" && Math.abs(aw) < 1.5 ? 0.45 : 0.20 });
  }
  // a rope of it wound round itself on the head at c: R the ring's radius, r the rope's, loose how much has come out of it
  function coiledBun(Y, far, dice, c, R, r, loose) {
    const d = hairUnit(c[0], c[1] - HAIR_CY, c[2]), n = hairOut(d), O = hairOver(d, 0.004), A = [1, 0, 0], B = v3x(n, A), at = (a, rad, h) => v3add(v3add(v3add(O, A, Math.cos(a) * rad), B, Math.sin(a) * rad), n, h);
    if (far) { const pts = []; for (let i = 0; i <= 4; i++) pts.push(v3add(O, n, -0.006 + i / 4 * (R + r) * 1.35)); return hairRope(Y, pts, (s) => (R + r) * Math.sqrt(Math.max(0.02, 1 - Math.pow(Math.max(0, s * 1.25 - 0.25), 2))), { seg: 8, deep: 0.1 }); }
    const turns = 2.1, K = 34, pts = []; for (let i = 0; i <= K; i++) { const s = i / K, a = s * turns * 2 * Math.PI + 0.6; pts.push(at(a, R * lerpN(1.02, 0.34, sm01((s - 0.35) / 0.65)), 0.007 + r * 1.25 * sm01((s - 0.38) / 0.5) + 0.0012 * loose * Math.sin(a * 2.3))); }
    hairRope(Y, pts, (s, i) => r * (0.55 + 0.45 * sm01(s / 0.12)) * (1 - 0.35 * sm01((s - 0.8) / 0.2)) * (1 + 0.05 * loose * Math.sin(i * 1.7)), { seg: 8, twist: 0.35, up: n, deep: (s, i, k) => 0.12 + 0.35 * (0.5 - 0.5 * Math.cos(2 * Math.PI * (k / 8 - 0.0))) });
    for (let i = 0; i < 22; i++) { const a0 = dice(0, 6.28), l = dice(0.8, 2.0), h = dice(0.2, 1), rad = R + r * lerpN(0.95, 0.3, h), K2 = 6, P = [], O2 = { w: dice(0.006, 0.012), thin: 0.12, deep: 0.25, deepTip: 0, tip: 0.4, root: 0.25, u: dice(0, 1), roll: dice(-0.3, 0.3) }, off = dice(0.0005, 0.0025) + (i % 4 === 0 ? 0.004 * loose : 0); for (let q = 0; q <= K2; q++) { const a = a0 + l * q / K2, p = at(a, rad + off * (1 + q / K2), 0.007 + r * lerpN(0.2, 1.9, h)); P.push(lockAt(O2, p, v3unit(v3add(v3add(p, O, -1), n, -0.004)), q / K2)); } hairLock(Y, P, O2); }
  }
  // what locs and braids hang on
  const hangRopes = (Y, far, root, long) => (Y.tail = Y.P.length / 3, hairDrape({ far, n: 12, front: 0.98, root, T: (d) => hairT(0.008, 0.007, 0.009, 0.007, d), partT: 0.15, hang: 0.004, end: (aa) => long ? -0.170 - 0.14 * sm01((aa - 1.0) / 1.4) : 0.060 - 0.21 * sm01((aa - 1.30) / 1.0), back: true, fall: 7 }));
  // three strands over and under: a rope whose waist wanders from side to side
  function plait(Y, pts, r, o) {
    const n = pts.length; hairRope(Y, pts.map((p, i) => { const t = v3unit(v3add(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)], -1)), u = o.up || hairUnit(p[0], 0, p[2]), s = v3unit(v3x(t, u)); return v3add(p, s, (i & 1 ? 1 : -1) * r * (o.weave || 0.24) * (o.start ? sm01(i / 3) : 1)); }), (s, i) => r * (1 + 0.12 * (i & 1)) * (1 - o.end * sm01((s - 0.86) / 0.14)) * (o.start ? lerpN(o.start, 1, sm01(s / 0.10)) : 1), { seg: o.seg || 5, mid: o.mid, flat: o.flat, u: o.u, twist: 0, deep: (s, i, k) => 0.10 + 0.30 * ((i + k) & 1) });
  }
  // one curl: a ribbon wound round the line at(s) [place, normal]
  function curl(Y, at, o) {
    const K = Math.max(5, Math.min(22, Math.round(o.turns * 5))), pts = [], C = []; for (let i = 0; i <= K; i++) C.push(at(i / K));
    for (let i = 0; i <= K; i++) {
      const q = i / K, [p, n] = C[i], t = v3unit(v3add(C[Math.min(K, i + 1)][0], C[Math.max(0, i - 1)][0], -1)), s = v3unit(v3x(n, t)), a = o.ph + q * o.turns * 2 * Math.PI, R = o.r * sm01(q / 0.25) * (1 - 0.25 * q), e = [s[0] * Math.cos(a) + n[0] * Math.sin(a), s[1] * Math.cos(a) + n[1] * Math.sin(a), s[2] * Math.cos(a) + n[2] * Math.sin(a)], b = 0.5 - 0.5 * Math.sin(a);
      pts.push({ p: v3add(v3add(p, n, o.out + o.r * 0.6), e, R), n: v3unit(v3add(n, e, 0.9)), w: o.w * lerpN(0.6, 1, sm01(q * 4)) * lerpN(1, 0.5, sm01((q - 0.6) / 0.4)), deep: Math.min(1, lerpN(o.deep, 0, sm01(q * 1.6)) + 0.45 * b), thin: Math.max(q === 0 ? 0.6 : 0.04, lerpN(0, o.thinTip, sm01((q - 0.6) / 0.4))) });
    }
    hairLock(Y, pts, { u: o.u, edge: [0.35, 0.35], round: 0.5 });
  }
  // a fringe to the brows, from the front of the crown down the forehead
  function hairFringe(Y, pr, far, dice) {
    const N = far ? 6 : 12, VS = far ? [0, 0.4, 0.75, 1] : [0, 0.25, 0.48, 0.67, 0.82, 0.93, 1], R = VS.length, base = Y.P.length / 3, b = pr.root(0.40, 1), side = (u, v) => sm01((Math.abs(u) - 0.45) / 0.5) * (1 - sm01((v - 0.40) / 0.35)), d0 = hairUnit(b[0], b[1] - HAIR_CY, b[2]);
    const at = (u, v, h) => { const a = u * 1.24, e = hairlineDir(a, 0.372 - 0.075 * Math.pow(Math.abs(u), 3)), d = v <= 1 ? hairSlerp(d0, e, v) : hairSlerp(d0, e, v), T = lerpN(0.0145, 0.0075, sm01((v - 0.35) / 0.65)) * (1 - 0.45 * sm01((Math.abs(u) - 0.8) / 0.2)); return [hairOver(d, T + h), v3unit(v3add(hairOut(d), [0, 1, 0], 0.15 * v)), d]; };
    for (let j = 0; j <= N; j++) for (let i = 0; i < R; i++) { const u = j / N * 2 - 1, q = at(u, VS[i], 0), n = at(u, Math.min(1, VS[i] + 0.05), 0)[0], p = at(u, Math.max(0, VS[i] - 0.05), 0)[0]; Y.put(q[0], q[1], j / N * 1.9 - 0.45, VS[i] * 0.5, far ? 0.15 : 0.35, far ? 0 : Math.max([0.8, 0.15, 0, 0, 0.1, 0.5, 1][i], side(u, VS[i]), j === 0 || j === N ? 0.7 : 0), v3add(n, p, -1), STRAND); }
    hairMesh(Y, base, N + 1, R); if (far) return;
    for (let i = 0; i < 40; i++) {
      const u = lerpN(-1, 1, (i + dice(0, 1)) / 40), v0 = Math.max((i % 3) * 0.22 + 0.03, 0.62 * sm01((Math.abs(u) - 0.35) / 0.5) * dice(0.7, 1.1)), v1 = dice(0.93, 1.05), K = 7, pts = [], O = { w: dice(0.007, 0.013), thin: 0.05, deep: 0.55, deepTip: dice(0, 0.2), tip: 0.45, thinTip: 0.85, root: v0 > 0.1 ? 0.3 : 0.1, u: dice(0, 1), v0: dice(0, 0.4), roll: dice(-0.3, 0.3), edge: i & 1 ? [0.7, 0.2] : [0.2, 0.7] }, w = dice(-0.05, 0.05);
      for (let q = 0; q <= K; q++) { const s = q / K, p = at(Math.max(-1, Math.min(1, u + w * s)), lerpN(v0, v1, s), lerpN(0.0008, dice(0.001, 0.0035), s)); pts.push(lockAt(O, p[0], p[1], s)); }
      hairLock(Y, pts, O);
    }
  }
  // (in pieces: the first of a cut was 14 to 30 ms. Another head may have been measured in a pause, so his is measured again after each)
  function* hairCut(styleId, far, S) {
    hairFor(S); hairFeel();
    const Y = hairYarn(), it = HAIR_MAKE[styleId](Y, far);
    if (it && it.next) while (!it.next().done) { yield; hairFor(S); hairFeel(); }
    yield; hairFor(S); hairFeel(); return Y.geo();
  }
  /* hairGeometry(styleId, S, far, yoke): the public builder. The unit hair is
     built once per (style, tier) and scaled per head size. `yoke` (optional,
     makeCharacter passes it; rig hair meshes carry it as userData.hairYoke) is
     the shoulder yoke MEASURED on the rig, in the unit head frame: see
     hairChildFit. The near one carries its middle tier along (_cbzMid): the
     same corners by a shorter list, a third of the triangles (hairTier). */
  function hairMid(g, index) {
    const m = new THREE.BufferGeometry(); for (const k in g.attributes) m.setAttribute(k, g.attributes[k]);
    m.setIndex(index); m.morphAttributes = g.morphAttributes; m.morphTargetsRelative = g.morphTargetsRelative; m.userData = g.userData; m._shared = true; m.boundingBox = g.boundingBox; m.boundingSphere = g.boundingSphere; m._cbzFrom = g;
    g.addEventListener("dispose", () => m.dispose()); return (g._cbzMid = m);
  }
  // the middle tier's list for hair pressed onto the scalp by a hat: there a net drawn in long steps would cut through the skin,
  // so its nets are drawn whole, and only the locks by the shorter list
  function hairMidFlat(g) {
    const I = g.index.array, M = g._cbzMid.index.array, out = []; let m = 0;
    for (const n of g._nets || []) { while (m < n[2]) out.push(M[m++]); if (n[3] > n[2]) for (let i = n[0]; i < n[1]; i++) out.push(I[i]); m = n[3]; }
    while (m < M.length) out.push(M[m++]); return out;
  }
  // a shape of only the corners a list draws
  function hairOnly(g, index) {
    const to = new Int32Array(g.attributes.position.count).fill(-1), I = index.array, J = new Uint16Array(I.length), from = [], m = new THREE.BufferGeometry(); for (let i = 0; i < I.length; i++) { const v = I[i]; if (to[v] < 0) { to[v] = from.length; from.push(v); } J[i] = to[v]; }
    for (const k in g.attributes) { const A = g.attributes[k], q = A.itemSize, a = new A.array.constructor(from.length * q); for (let i = 0; i < from.length; i++) for (let e = 0; e < q; e++) a[i * q + e] = A.array[from[i] * q + e]; m.setAttribute(k, new THREE.BufferAttribute(a, q, A.normalized)); }
    m.setIndex(new THREE.BufferAttribute(J, 1)); return m;
  }
  hairGeometry.steps = hairCut;
  function hairGeometry(styleId, S, far, yoke) {
    const id = HAIR_MAKE[styleId] ? styleId : HAIR_MAKE[String(styleId).replace("+", "")] ? String(styleId).replace("+", "") : "short", head = hairFor(S);
    const uk = "hairU|" + id + "|" + head + (far ? "|far" : ""), unit = CBZ.cutWhole(function* () {
      if (SHAPE[uk]) return SHAPE[uk]; yield;
      const g = yield* hairCut(id, !!far, S); if (SHAPE[uk]) return SHAPE[uk]; g._shared = true; return (SHAPE[uk] = g);
    });
    hairFor(S);
    const yk = S < 0.53 && yoke ? "|" + [yoke.top, yoke.back, yoke.half, yoke.armX || 0, yoke.armY || 0, yoke.armR || 0].map((v) => v.toFixed(3)).join(",") : "";
    return shared("hair|" + id + "|" + S.toFixed(3) + (far ? "|far" : "") + yk, function () {
      // (a head's size moves its corners and nothing else about them)
      const g = new THREE.BufferGeometry(), k = S / 0.60, U = unit.attributes, pos = U.position.clone(), P = pos.array;
      g.setAttribute("position", pos); g.setAttribute("normal", U.normal); g.setAttribute("uv", U.uv); g.setAttribute("bodyFx", U.bodyFx); g.setIndex(unit.index);
      if (S < 0.53) hairChildFit(g, S, yk ? yoke : null);
      for (let i = 0; i < P.length; i++) P[i] *= k;
      const moves = far ? 0 : hairFollowMorph(g, k, yk ? yoke : null, unit._tail);
      const one = S >= 0.53 && !g.morphAttributes.position, M = unit._midIx ? hairMid(g, unit._midIx) : null;
      FC.bounds(g, moves); if (M) { M.boundingBox = g.boundingBox; M.boundingSphere = g.boundingSphere; }
      // (that is the only thing between two grown people's cut: the crowd's sets draw the one shape, pedinstance.js _cbzUnit,
      // and a hat presses it once, headwear.js _cbzSize)
      if (S >= 0.53) { const L = new THREE.Matrix4().makeScale(k, k, k), mid = M && (unit._cbzMid || hairMid(unit, unit._midIx)); g._cbzSize = { geo: unit, L }; if (one) { g._cbzUnit = g._cbzSize; if (M) M._cbzUnit = { geo: mid, L }; } }
      g._nets = unit._nets; return g;
    });
  }

  /* ==== HAIR FOLLOW — the hanging length stays on the back ==================
     OWNER: long hair passed into the shoulders at ~45 degree head turns. The
     hair is one mesh on the NECK pivot, so a head yaw swung the whole hanging
     length with it — at 0.85 rad a shoulder-length curtain went 6-8 cm into
     the trapezius and upper arm (tools/overlap-audit.mjs, before this).
     Real hair below the nape lies on the back and stays there while the head
     turns. That is a DEFORMATION, not a second rigid piece: cutting the
     length off and counter-rotating it opens a crack r*theta wide at the cut
     (~19 cm at 45 degrees for a curtain 0.35 behind the neck axis).

     So the near hair carries EIGHT MORPH TARGETS (relative position deltas), six for this and two for the sway:
     the lower-back hair counter-rotated about the neck's own yaw axis by
     +-HAIR_FOLLOW.max/2 and +-max, and about its pitch axis for the head
     tipped BACK by pitch/2 and pitch (tipped forward the length lifts off the
     back by itself). No normal targets: r128 draws 8 position targets but
     only 4 with normals, and a turn about the vertical keeps a normal's y,
     which is what the overhead sun reads. Weighted by a smooth field (below)
     — 1 on the length hanging behind the nape and on everything down at the
     shoulders, 0 on the scalp, the ears and the face-framing locks above the
     shoulders, so those follow the face and nothing tears. hairFollowSync
     reads the neck's actual yaw and pitch right before the mesh draws
     (onBeforeRender — facial.js, reactions.js and the aim head-track all add
     yaw AFTER animChar) and sets the influences (at most four non-zero); a
     yaw past `max` just turns the rest. A forward-nod pair was tried and
     REMOVED: the rig nods about the BODY's x axis after the yaw (Euler XYZ),
     so a nod target built in the head frame swings a turned head's curtains
     sideways into the shoulder (the audit measured it worse, not better).
     Cost: eight numbers per long-haired rig per frame, zero geometry work.
     Only styles whose hair comes down to the shoulders get targets (long,
     locs, braids, pony, pigtail...: measured by hairFollowMorph, not
     listed), the FAR tier never does, and pedinstance.js refuses a morph
     geometry, so a near long-haired rig draws its own hair (one call) and a
     far one, and every shorter cut, pools. headwear.js swaps in its own (morph-free)
     compressed geometry under a hat: hairFollowSync sees no targets and holds
     the influences at 0 (a stale influence on a morph-free geometry would
     SHRINK it — r128 scales the base by 1 - sum for absolute morphs). */
  /* THE FIELD: w = 1 on hair that has LEFT THE SKULL (further than `d1` off
     the analytic skull every style is fitted to, hairSkullSdf), 0 on the scalp
     layer (nearer than `d0`) — scalp hair sits on the head and must turn with
     it — and only below the skull's equator (y) and behind the ears (z), so
     face-framing locks, fringes and every short cut follow the face exactly.
     Distance, not height, is what separates "on the head" from "hanging":
     the nape of a crop is low but on the skin; a curtain at jaw height is
     centimetres off the skull. `hangs` decides whether a style gets targets at
     all: only hair that comes down to the shoulders, off the neck, needs them.
     Every other cut stays poolable. */
  const HAIR_FOLLOW = { d0: 0.015, d1: 0.04, full: 0.05, fade: 0.20, scalp: 0.18, zFront: -0.06, zBack: -0.22, max: 0.90, pitch: 0.50 };
  // the yoke top in the unit head frame: 0.05 over the neck pivot on an adult,
  // higher on a young body whose head sinks into the shoulders (the measured
  // line hairChildFit uses: 0.137 -> 0.085 as the head grows 0.37 -> 0.47)
  function hairYokeTop(S) { return S >= 0.53 ? 0.05 : Math.max(0.05, 0.137 - Math.max(0, S - 0.368) * 0.53); }
  function hairFollowW(x, y, z, S, yoke) {    // unit head frame (neck pivot origin, skull centre y 0.30)
    const F = HAIR_FOLLOW, yT = yoke ? yoke.top : hairYokeTop(S);
    // at and below the yoke top ALL of it stays with the body, in front as
    // well as behind (a lock lying on the chest stays on the chest) — and so
    // does whatever lies near a SHOULDER: on a small body the arm tops sit up
    // beside the jaw (the measured yoke carries the arm pivots)
    // (grown shoulders are well under it: there the turn is spread over the length of the neck)
    let below = yoke ? sm01((yT + 0.05 - y) / 0.06) : sm01((yT + 0.09 - y) / 0.20);
    if (yoke && yoke.armR > 0) {
      const d = Math.hypot(Math.abs(x) - yoke.armX, y - yoke.armY, z);
      below = Math.max(below, sm01((yoke.armR + 0.10 - d) / 0.06));
    }
    // BEHIND the ears the hanging length stays with the body from a lock
    // segment above the shoulders down (a 13 cm lock segment interpolated
    // across a partial weight would chord into the yoke), fading out up the
    // back of the skull — where only hair standing OFF the scalp moves
    const wz = sm01((F.zFront - z) / (F.zFront - F.zBack));
    if (!(wz > 0)) return below;
    const wy = sm01((yT + F.full + F.fade - y) / F.fade);
    if (!(wy > 0)) return below;
    const off = Math.max(sm01((yT + F.scalp - y) / 0.08), sm01((hairHeadDist(x, y, z) - F.d0) / (F.d1 - F.d0)));
    return Math.max(below, wy * wz * off);
  }
  // distance off the head (skull + neck column): hairSkullSdf answers a flat
  // 0.05 under the lifted skull base, so below it the skull's own base line
  // (0.12 b^2, the lift headGeometry applies) stands in, and the neck column
  // (the head mesh's neck, ~0.16 round the pivot) keeps nape hair on the skin
  function hairHeadDist(x, y, z) {
    const b = cl01(-z / 0.30), base = jawLift(z);
    const skull = y < base ? base - y + 0.02 : hairSkullSdf(x, y, z);
    const neck = Math.hypot(x, z + 0.025) - 0.185;
    return Math.min(skull, y < 0.20 ? neck : 1);
  }
  // (how far any of it is moved by them, 0 for hair that does not hang)
  function hairFollowMorph(g, k, yoke, tail) {
    const P = g.attributes.position.array, n = P.length / 3, W = new Float32Array(n), S = k * 0.60, yT = yoke ? yoke.top : hairYokeTop(S), F = HAIR_FOLLOW; let hangs = false, top = -9, far = 0;
    for (let i = tail; i < n; i++) {
      const x = P[i * 3] / k, y = P[i * 3 + 1] / k, z = P[i * 3 + 2] / k, w = W[i] = hairFollowW(x, y, z, S, yoke); if (w <= 0.5) continue;
      if (y > top) top = y; if (!hangs && y < yT + 0.03 && hairHeadDist(x, y, z) > 0.035) hangs = true;
    }
    if (!hangs) return 0;
    const T = [0, 1, 2, 3, 4, 5, 6, 7].map(() => new Float32Array(n * 3)), sl = Math.sin(SWAY.lift), cl = 1 - Math.cos(SWAY.lift);
    for (let i = 0, j = 0; i < n; i++, j += 3) {
      const w = W[i]; if (!w) continue; const x = P[j], y = P[j + 1], z = P[j + 2];
      // a neck turned by a is turned back by -a * w; tipped back by b, forward by b * w
      for (let h = 0; h < 4; h++) { const a = F.max * [-0.5, -1, 0.5, 1][h] * w, c = Math.cos(a), s = Math.sin(a), dx = c * x + s * z - x, dz = c * z - s * x - z; T[h][j] = dx; T[h][j + 2] = dz; far = Math.max(far, dx * dx + dz * dz); }
      // (the back of the head comes down as it tips: what hangs from it slides down the back by as much, and does not fold up at the nape)
      for (let h = 0; h < 2; h++) {
        const B = F.pitch * (h ? 1 : 0.5), c = Math.cos(B * w), s = Math.sin(B * w), C = Math.cos(B), S1 = Math.sin(B), dn = -w * ((1 - C) * 0.28 * k + S1 * Math.max(0, -z)), dy = c * y - s * z - y + dn * (C - 0.4 * S1), dz = s * y + c * z - z + dn * (S1 + 0.4 * C);
        T[4 + h][j + 1] = dy; T[4 + h][j + 2] = dz; far = Math.max(far, dy * dy + dz * dz);
      }
      // off the body by SWAY.lift, turning on the place where it leaves the head: every other lock of it, and the ones between (what hangs by the face stays there)
      const r = Math.sqrt(x * x + z * z) || 1, a = Math.atan2(x, z), d = Math.max(0, top * k - y), m = w * d * sm01(d / (0.10 * k)) * sm01((0.04 - z / k) / 0.18), q = 0.5 * Math.sin(a * 5 + 2.2 * Math.sin(a * 2 + 1));
      for (let h = 0; h < 2; h++) { const l = m * (h ? 0.5 - q : 0.5 + q); T[6 + h][j] = x / r * sl * l; T[6 + h][j + 1] = cl * l; T[6 + h][j + 2] = z / r * sl * l; }
      far = Math.max(far, SWAY.most * SWAY.most * m * m * (sl * sl + cl * cl));
    }
    g.morphAttributes.position = T.map(FC.delta); g.morphTargetsRelative = true; g.userData.hairFollow = true; return Math.sqrt(far);
  }
  /* AND IT SWAYS. The length that hangs is two weights on strings behind the neck, moved on by the game's own clock when the
     mesh is drawn (CBZ.now): where he goes they come after, so it lifts off the back when he runs, drops or stands in the
     wind, and swings round after a turn. w2 how stiff, c how soon it is quiet, air what the wind has on it (all per kg);
     back, low, reach in metres: where the weights hang when nothing moves, and how far under the head that is. */
  const SWAY = { w2: [84, 52], c: [5.0, 4.0], air: 0.13, back: 0.20, low: 0.15, reach: 0.22, lift: 0.55, most: 1.7, turn: 0.24 };
  // out: [the clock, 1-3 the place behind the neck, 4-15 the weights, where and how fast, 16 17 the lifts, 18 the turn]
  function hairSway(mesh, neck) {
    const now = CBZ.now || 0, s = mesh._sway || (mesh._sway = new Float64Array(19).fill(-1e9)), dt = (now - s[0]) / 1000; if (dt === 0) return s;
    const b = (neck.parent || neck).matrixWorld.elements, e = neck.matrixWorld.elements, kx = 1 / (Math.hypot(b[0], b[1], b[2]) || 1), ky = 1 / (Math.hypot(b[4], b[5], b[6]) || 1), kz = 1 / (Math.hypot(b[8], b[9], b[10]) || 1), S = SWAY;
    const px = e[12] - b[8] * kz * S.back - b[4] * ky * S.low, py = e[13] - b[9] * kz * S.back - b[5] * ky * S.low, pz = e[14] - b[10] * kz * S.back - b[6] * ky * S.low;
    const ox = s[1], oy = s[2], oz = s[3]; s[0] = now; s[1] = px; s[2] = py; s[3] = pz;
    // (first seen, seen again, or put somewhere else: it hangs still)
    if (!(dt > 0 && dt < 0.25) || Math.abs(px - ox) + Math.abs(py - oy) + Math.abs(pz - oz) > 0.3 + 60 * dt) { for (let k = 0; k < 2; k++) { const i = 4 + k * 6; s[i] = px; s[i + 1] = py; s[i + 2] = pz; s[i + 3] = s[i + 4] = s[i + 5] = 0; } s[16] = s[17] = s[18] = 0; return s; }
    const N = Math.ceil(dt / 0.034), h = dt / N, vx = (px - ox) / dt, vy = (py - oy) / dt, vz = (pz - oz) / dt, fast = Math.hypot(vx, vz), foot = 1 - sm01((fast - 9) / 5);      // (faster than a man runs he is in or on something)
    const wind = CBZ.weatherWind ? CBZ.weatherWind() : null, wk = wind ? wind.speed / (Math.hypot(wind.x, wind.z) || 1) : 0, t = now / 1000 + mesh.id;
    let side = 0;
    for (let k = 0; k < 2; k++) {
      const i = 4 + k * 6, gust = 0.7 + 0.3 * Math.sin(t * (4.3 + 1.9 * k)) + 0.25 * Math.sin(t * (9.1 + 2.7 * k) + k), ax = (wind ? wind.x * wk * gust : 0) - vx * foot, ay = -vy, az = (wind ? wind.z * wk * gust : 0) - vz * foot, A = S.air * Math.min(20, Math.hypot(ax, ay, az));
      for (let q = 1; q <= N; q++) {
        const f = q / N; s[i + 3] += (S.w2[k] * (ox + (px - ox) * f - s[i]) + S.c[k] * (vx - s[i + 3]) + A * ax) * h; s[i + 4] += (S.w2[k] * (oy + (py - oy) * f - s[i + 1]) + S.c[k] * (vy - s[i + 4]) + A * ay) * h; s[i + 5] += (S.w2[k] * (oz + (pz - oz) * f - s[i + 2]) + S.c[k] * (vz - s[i + 5]) + A * az) * h;
        s[i] += s[i + 3] * h; s[i + 1] += s[i + 4] * h; s[i + 2] += s[i + 5] * h;
      }
      const dx = s[i] - px, dy = s[i + 1] - py, dz = s[i + 2] - pz, back = -(dx * b[8] + dy * b[9] + dz * b[10]) * kz, up = (dx * b[4] + dy * b[5] + dz * b[6]) * ky;
      side += (dx * b[0] + dy * b[1] + dz * b[2]) * kx;
      s[16 + k] = foot * Math.min(S.most, Math.max(0, Math.max(0, back) + 1.1 * up) / (S.reach * S.lift));
    }
    s[18] = foot * Math.max(-S.turn, Math.min(S.turn, side / 2 / S.reach)); return s;
  }
  // piecewise-linear pair of influences for |v| / max through the half and full targets
  function hairPair(v, max, out, i0) {
    const a = Math.min(1, Math.abs(v) / max);
    out[i0] = a <= 0.5 ? 2 * a : 2 - 2 * a; out[i0 + 1] = a <= 0.5 ? 0 : 2 * a - 1;
  }
  // the influences for a neck pose: [yaw +half, +full, -half, -full, back half, back full]
  function hairFollowInfluences(yaw, pitch, out) {
    const F = HAIR_FOLLOW;
    for (let i = 0; i < 6; i++) out[i] = 0;
    if (yaw > 0) hairPair(yaw, F.max, out, 0); else if (yaw < 0) hairPair(yaw, F.max, out, 2);
    if (pitch < 0) hairPair(pitch, F.pitch, out, 4);
    return out;
  }
  /* ============================================================
     THE NECK HAS A RANGE. Owner: "when shot, people's head turns backward,
     which would break the neck." A dozen systems write rig.neck.rotation
     (look-at, stare, the hit snap, the fall keys, the corpse sprawl and
     jolt, the ragdoll), most of them as ADDITIVE offsets backed out the next
     frame, and nothing anywhere said how far a neck turns. One feedback bug
     (meleeposes' passive counter-turn reading its own last write) ran the
     yaw up to 143 degrees on an arm shot, and a face-down corpse took the
     keyed 81-degree cheek-on-the-floor turn PLUS its sprawl PLUS a jolt per
     round to 132. A real cervical spine turns about 80 degrees each way,
     nods about 60 (chin to chest), tips back about 50 and tilts about 40.

     So the limit lives in the body, once, for every human in every game:
       · RENDER: every rig's neck composes its matrix from the clamped
         angles (neckUpdateMatrix). Whatever any writer leaves in
         .rotation, the head that draws and the head the hit zones read
         (matrixWorld) are inside the range. The stored value is NOT
         touched, so additive writers still back out exactly what they put
         on (clamping their storage would break their bookkeeping).
       · ABSOLUTE writers (a fall pose, a corpse) call
         CBZ.human.clampNeck(neck) to keep their storage in range too.
     Conventions (facing +z): rotation.x > 0 chin down, < 0 looks up;
     rotation.y turns the face; rotation.z tilts the ear to the shoulder.
     tools/neck-limit-check.mjs fires rounds from every side and holds both
     the drawn and the stored neck to these numbers. */
  const NECK_LIMITS = Object.freeze({
    yaw: 1.40,        // ~80 deg each way
    flex: 1.05,       // ~60 deg chin to chest (+x)
    ext: 0.87,        // ~50 deg looking up / head thrown back (-x)
    roll: 0.70,       // ~40 deg ear to shoulder
  });
  function clampNeckValue(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function neckInRange(r) {
    const L = NECK_LIMITS;
    return r.x <= L.flex && r.x >= -L.ext && r.y <= L.yaw && r.y >= -L.yaw && r.z <= L.roll && r.z >= -L.roll;
  }
  // in place: for writers that own the channel outright every frame
  function clampNeck(neck) {
    if (!neck || !neck.rotation) return false;
    const r = neck.rotation, L = NECK_LIMITS;
    if (r.x === r.x && r.y === r.y && r.z === r.z && neckInRange(r)) return false;
    r.set(clampNeckValue(r.x || 0, -L.ext, L.flex), clampNeckValue(r.y || 0, -L.yaw, L.yaw), clampNeckValue(r.z || 0, -L.roll, L.roll));
    return true;
  }
  const _neckE = new THREE.Euler(), _neckQ = new THREE.Quaternion();
  // The base of the neck stays in the body while the head turns on it: the torso's down axis, seen from the head as it is
  // drawn, less the head's own down, is what the skin's first three moving parts are worth (faces.js head).
  function neckWeights(neck) {
    const weights = neck._columnHead && neck._columnHead.morphTargetInfluences, s = neck.scale;
    if (!weights || weights.length < 3 || !s.x || !s.y || !s.z) return;
    const m = neck.matrix.elements, reach = 1 + 0.64 * (1 - m[5] / s.y);      // (and the rim that comes up as the section tilts is buried)
    weights[0] = -reach * m[1] * s.y / (s.x * s.x);
    weights[1] = 1 - reach * m[5] / s.y;
    weights[2] = -reach * m[9] * s.y / (s.z * s.z);
    // and how far the head is turned about its own upright, which the last two take out of the neck again (faces.js twist)
    const n = weights.length, a = m[0] / s.x + m[10] / s.z, b = m[8] / s.z - m[2] / s.x, h = Math.hypot(a, b), turn = n >= 5 && h > 1e-6;
    if (turn) { weights[n - 2] = a / h - 1; weights[n - 1] = b / h; }
    // (cloth on that neck has the same five, last: headwear.js onNeck)
    if (neck._cloth) for (const c of neck._cloth) { const I = c.morphTargetInfluences, k = I.length - 5; for (let i = 0; i < 3; i++) I[k + i] = weights[i]; if (turn) for (let i = 0; i < 2; i++) I[k + 3 + i] = weights[n - 2 + i]; }
  }
  // the drawn neck: Object3D.updateMatrix with the angles held to the range
  // (userData.tiltX / tiltZ: a DRAWN-only nod/tilt a holder lays over whatever
  // the animation stored — the phone read's chin-down — set and cleared by
  // its owner, so no damped channel ever integrates it)
  function neckUpdateMatrix() {
    const r = this.rotation, L = NECK_LIMITS, ud = this.userData;
    const tx = (ud && ud.tiltX) || 0, tz = (ud && ud.tiltZ) || 0;
    if (this._solved || (!tx && !tz && neckInRange(r))) {   // (_solved: see armRoot's updateMatrix)
      this.matrix.compose(this.position, this.quaternion, this.scale);
    } else {
      _neckE.set(clampNeckValue((r.x || 0) + tx, -L.ext, L.flex), clampNeckValue(r.y || 0, -L.yaw, L.yaw),
        clampNeckValue((r.z || 0) + tz, -L.roll, L.roll), r.order);
      _neckQ.setFromEuler(_neckE);
      this.matrix.compose(this.position, _neckQ, this.scale);
    }
    /* A HEAD WITHOUT THOSE PARTS (the grades a crowd wears) turns about the middle of the neck where the collar takes it:
       its neck goes with it in one piece, and about the head's own middle it swung out through the collar, a centimetre
       of torn edge on everybody who looked round. */
    const H = this._columnHead, I = H && H.morphTargetInfluences;
    if (H && !(I && I.length >= 3) && H.userData.neckAt) { const [y, z] = H.userData.neckAt, m = this.matrix.elements, s = this.scale; m[12] -= y * m[4] + z * m[8]; m[13] += y * s.y - y * m[5] - z * m[9]; m[14] += z * s.z - y * m[6] - z * m[10]; }
    neckWeights(this);
    this.matrixWorldNeedsUpdate = true;
  }
  /* ============================================================
     THE ARMS HAVE A RANGE (shoulder, elbow, wrist) — the neck's law, for the
     arms. Owner (iPad): "when the player's holding the phone, their arm looks
     really stupid. It contorts weirdly." Measured: the third-person phone
     hold solved the shoulder to x -8, z +87 degrees with the elbow at 96 —
     the upper arm lay HORIZONTAL ACROSS THE CHEST at shoulder height, the
     elbow 13 cm off the sternum, the forearm swinging forward off it like a
     door. charArmTo's closed form keeps the shoulder's twist at zero, and
     with a deeply bent elbow the wrist's offset from the upper arm's line is
     almost all forward, so the sideways swing it needs is asin(dx / |uy|)
     with |uy| near zero: any hand a little inboard of the shoulder throws
     the upper arm across the body. Nothing anywhere said that was not a
     shoulder.

     So every arm joint has a range, in ANATOMICAL terms (not Euler
     components, which mean different things after a quaternion writer —
     charArmTo.wrist, a plant, a gun hold — has been through them):
       SHOULDER  the upper arm's direction in the body: at most ~60 degrees
                 behind the body line, and across the front only as far as
                 the arm is raised forward (a hanging arm crosses ~25
                 degrees; one raised in front may reach the far shoulder);
                 humeral twist within ~100 degrees either way.
       ELBOW     a hinge: 0..150 degrees of flexion, never backward (3
                 degrees of slack for a locked arm), ~11 degrees of side
                 play; the forearm's own twist lives in the forearm loft.
       WRIST     ~80 degrees toward the palm, ~80 back, ~40 sideways.
     Like the neck, the DRAWN pose composes from the clamped angles (the
     joint's updateMatrix), so whatever any writer leaves, what renders and
     what the hit zones read is a joint a person has; the stored rotation is
     untouched (blend-from-current writers keep their state). Writers that
     own the channel outright clamp their storage: CBZ.human.clampArm(rig).
     tools/arm-limit-check.mjs holds every pose (and the phone holds) to it. */
  const ARM_LIMITS = Object.freeze({
    back: 0.87,         // sin(~60 deg): how far behind the body line the upper arm goes
    across: 0.42,       // how far across the front a hanging upper arm swings (inward x)…
    acrossFwd: 0.62,    // …plus this much per unit of forward raise
    twist: 1.75,        // ~100 deg humeral rotation either way
    elFlex: 2.62,       // ~150 deg elbow flexion
    elExt: 0.05,        // ~3 deg past straight, no further
    elSide: 0.20,       // ~11 deg of side play at the elbow
    elTwist: 1.60,      // the elbow group's own twist (pronation is the forearm loft's)
    wrFlex: 1.40,       // ~80 deg toward the palm
    wrExt: 1.40,        // ~80 deg back of the hand
    wrDev: 0.88,        // ~50 deg radial / ulnar
  });
  const _alQ = new THREE.Quaternion(), _alS = new THREE.Quaternion(), _alT = new THREE.Quaternion();
  const _alD = new THREE.Vector3(), _alA = new THREE.Vector3(), _alB = new THREE.Vector3();
  const AL_DOWN = new THREE.Vector3(0, -1, 0);
  function wrapPi(a) { return a > Math.PI ? a - 2 * Math.PI : (a < -Math.PI ? a + 2 * Math.PI : a); }
  // twist of q about local +Y (swing-twist), radians
  function twistY(q) { return wrapPi(2 * Math.atan2(q.y, q.w)); }
  // q = swing(dir from -Y) * twist(about Y); rebuilt into `out`
  function swingTwist(dir, tw, out) {
    _alS.setFromUnitVectors(AL_DOWN, dir);
    _alT.set(0, Math.sin(tw / 2), 0, Math.cos(tw / 2));
    return out.copy(_alS).multiply(_alT);
  }
  /* TWIST IS MEASURED FROM A HANGING ARM, and the higher the arm goes the less
     that means: straight up it is undefined, and near it the number runs through
     180 degrees while the arm hardly moves. The limit was full until 26 degrees
     short of straight up and then gone, so a raised arm passing that line was
     flicked round on its own axis, up to 160 degrees in one frame. It opens up
     smoothly instead, from an arm a little over level to one by the ear. */
  function twistMax(up) {
    const k = up <= 0.2 ? 0 : up >= 0.85 ? 1 : (up - 0.2) / 0.65;
    return ARM_LIMITS.twist + (Math.PI - ARM_LIMITS.twist) * k * k * (3 - 2 * k);
  }
  /* SHOULDER. q: the arm group's quaternion in the body frame; sg: +1 for the
     arm on +x, -1 on -x. Writes the in-range quaternion to `out`; returns
     true if it had to move. */
  function shoulderLimit(q, sg, out) {
    const L = ARM_LIMITS;
    // the upper arm's direction: q * (0,-1,0)
    let dx = -2 * (q.x * q.y - q.w * q.z), dy = -(1 - 2 * (q.x * q.x + q.z * q.z)), dz = -2 * (q.y * q.z + q.w * q.x);
    const tw = twistY(q);
    let o = dx * sg, moved = false;
    /* BACK TO THE NEAREST WAY IT CAN POINT. The part of the direction that is out
       of range is held at its limit and the rest keeps its own proportions. (The
       rest used to go wholly to the vertical, up or down by the sign of a height
       that is about nothing for an arm held level: one hair either side of level
       flicked the drawn arm 150 degrees, in any pose, in any game.) */
    if (dz < -L.back) {
      dz = -L.back; moved = true;
      const k = Math.sqrt(1 - dz * dz) / (Math.hypot(o, dy) || 1); o *= k; dy *= k;
    }
    for (let n = 0; n < 3; n++) {
      const lim = -(L.across + L.acrossFwd * Math.max(0, dz) + 0.5 * Math.max(0, dy));
      if (o >= lim - 1e-6) break;
      o = Math.max(-0.999, lim); moved = true;
      const h = Math.hypot(dy, dz), k = Math.sqrt(Math.max(0, 1 - o * o)) / (h || 1);
      if (h > 1e-6) { dy *= k; dz = Math.max(dz * k, -L.back); } else dy = -Math.sqrt(1 - o * o);
    }
    const twMax = twistMax(dy), twOk = Math.abs(tw) <= twMax;
    if (!moved && twOk) return false;
    if (moved) {
      _alD.set(o * sg, dy, dz).normalize();
    } else _alD.set(dx, dy, dz).normalize();
    swingTwist(_alD, Math.max(-twMax, Math.min(twMax, tw)), out);
    return true;
  }
  /* ELBOW. q: the elbow group's quaternion in the upper arm's frame. The
     forearm (-Y) may swing only forward (+Z) up to elFlex, a hair back, and a
     little sideways; its own twist within elTwist. */
  function elbowLimit(q, out) {
    const L = ARM_LIMITS;
    const fx = -2 * (q.x * q.y - q.w * q.z), fy = -(1 - 2 * (q.x * q.x + q.z * q.z)), fz = -2 * (q.y * q.z + q.w * q.x);
    const flex = Math.atan2(fz, -fy), side = Math.asin(Math.max(-1, Math.min(1, fx)));
    const tw = twistY(q);
    if (flex <= L.elFlex && flex >= -L.elExt && Math.abs(side) <= L.elSide && Math.abs(tw) <= L.elTwist) return false;
    // a forearm folded "past" 180 is a backward bend: it clamps to straight
    const f = flex > L.elFlex ? (flex > (L.elFlex + Math.PI) / 2 + 0.5 ? -L.elExt : L.elFlex) : Math.max(-L.elExt, flex);
    const s = Math.max(-L.elSide, Math.min(L.elSide, side)), cs = Math.cos(s);
    _alD.set(Math.sin(s), -cs * Math.cos(f), cs * Math.sin(f));
    swingTwist(_alD, Math.max(-L.elTwist, Math.min(L.elTwist, tw)), out);
    return true;
  }
  /* WRIST. q: the hand's quaternion in the elbow frame; rest = the hand frame
     placeBodyHand builds (fingers -Z_h down the forearm's -Y). The forearm's
     axis seen from the hand, A = q^-1 (0,-1,0), is (0,0,-1) at rest; flexion
     tips it toward +Y_h (fingers to the palm), deviation toward +-X_h. */
  function wristLimit(q, out) {
    const L = ARM_LIMITS;
    _alQ.copy(q).invert();
    _alA.copy(AL_DOWN).applyQuaternion(_alQ);
    const ax = _alA.x, ay = _alA.y, az = _alA.z;
    const fl = Math.atan2(ay, -az), dv = Math.atan2(ax, -az);
    if (fl <= L.wrFlex && fl >= -L.wrExt && Math.abs(dv) <= L.wrDev && az < 0) return false;
    const f2 = Math.max(-L.wrExt, Math.min(L.wrFlex, fl)), d2 = Math.max(-L.wrDev, Math.min(L.wrDev, dv));
    _alB.set(Math.tan(d2), Math.tan(f2), -1).normalize();     // the in-range forearm axis, hand frame
    // q' = q * R(B -> A): then q'^-1 (0,-1,0) = B
    _alS.setFromUnitVectors(_alB, _alA);
    out.copy(q).multiply(_alS);
    return true;
  }
  function armRoot(o) { return !!o._armBody && o.parent === o._armBody; }
  // the drawn joints: Object3D.updateMatrix with the joint held to its range
  function shoulderUpdateMatrix() {
    // (_solved: city/ragdoll.js has this body, and its joints have a person's range already)
    if (!this._solved && armRoot(this) && shoulderLimit(this.quaternion, this.position.x >= 0 ? 1 : -1, _neckQ)) this.matrix.compose(this.position, _neckQ, this.scale);
    else this.matrix.compose(this.position, this.quaternion, this.scale);
    this.matrixWorldNeedsUpdate = true;
  }
  function elbowUpdateMatrix() {
    // (_broken: city/ragdoll.js, a fall broke it)
    if (!this._broken && elbowLimit(this.quaternion, _neckQ)) this.matrix.compose(this.position, _neckQ, this.scale);
    else this.matrix.compose(this.position, this.quaternion, this.scale);
    this.matrixWorldNeedsUpdate = true;
  }
  function wristUpdateMatrix() {
    if (wristLimit(this.quaternion, _neckQ)) this.matrix.compose(this.position, _neckQ, this.scale);
    else this.matrix.compose(this.position, this.quaternion, this.scale);
    this.matrixWorldNeedsUpdate = true;
  }
  // in place, for writers that own the arms outright: true if anything moved
  const _alO = new THREE.Quaternion();
  function clampArm(rig, arm) {
    let any = false;
    for (const k of arm === "l" ? ["la"] : arm === "r" ? ["ra"] : ["la", "ra"]) {
      const part = rig && rig.parts && rig.parts[k];
      if (!part) continue;
      const low = part.userData.low, cap = part.userData.cap;
      if (shoulderLimit(part.quaternion, part.position.x >= 0 ? 1 : -1, _alO)) { part.quaternion.copy(_alO); any = true; }
      if (low && elbowLimit(low.quaternion, _alO)) { low.quaternion.copy(_alO); any = true; }
      if (cap && cap.userData.fit && wristLimit(cap.quaternion, _alO)) { cap.quaternion.copy(_alO); any = true; }
    }
    return any;
  }
  // tools: the anatomical angles of one arm as drawn-from-storage (radians)
  function armAngles(rig, arm) {
    const part = rig && rig.parts && rig.parts[arm === "l" ? "la" : "ra"];
    if (!part) return null;
    const q = part.quaternion, sg = part.position.x >= 0 ? 1 : -1;
    const d = _alD.copy(AL_DOWN).applyQuaternion(q);
    const lq = part.userData.low.quaternion;
    const f = _alA.copy(AL_DOWN).applyQuaternion(lq);
    const out = { out: d.x * sg, fwd: d.z, up: d.y, twist: twistY(q), flex: Math.atan2(f.z, -f.y), side: Math.asin(Math.max(-1, Math.min(1, f.x))), elTwist: twistY(lq) };
    const cap = part.userData.cap;
    if (cap && cap.userData.fit) {
      _alQ.copy(cap.quaternion).invert();
      const a = _alB.copy(AL_DOWN).applyQuaternion(_alQ);
      out.wrFlex = Math.atan2(a.y, -a.z); out.wrDev = Math.atan2(a.x, -a.z); out.wrAz = a.z;
    }
    return out;
  }
  function armInRange(rig, arm, eps) {
    const L = ARM_LIMITS, e = eps || 1e-3, A = armAngles(rig, arm);
    if (!A) return true;
    const lim = -(L.across + L.acrossFwd * Math.max(0, A.fwd) + 0.5 * Math.max(0, A.up));
    const bad = [];
    if (A.fwd < -L.back - e) bad.push("shoulder behind");
    if (A.out < lim - e) bad.push("shoulder across");
    if (Math.abs(A.twist) > twistMax(A.up) + e) bad.push("shoulder twist");
    if (A.flex > L.elFlex + e) bad.push("elbow over-flexed");
    if (A.flex < -L.elExt - e) bad.push("elbow backward");
    if (Math.abs(A.side) > L.elSide + e) bad.push("elbow sideways");
    if (Math.abs(A.elTwist) > L.elTwist + e) bad.push("elbow twist");
    if (A.wrFlex != null && (A.wrFlex > L.wrFlex + e || A.wrFlex < -L.wrExt - e || Math.abs(A.wrDev) > L.wrDev + e || A.wrAz >= 0)) bad.push("wrist");
    return bad.length ? bad : true;
  }
  // per hair mesh, right before it draws (and callable by tools): neck pose -> influences
  function hairFollowSync(mesh) {
    const inf = mesh.morphTargetInfluences;
    if (!inf || inf.length < 8) return;
    const g = mesh.geometry, on = g && g.morphAttributes && g.morphAttributes.position && g.morphAttributes.position.length >= 8;
    const neck = mesh.parent;
    if (!on || !neck) { for (let i = 0; i < inf.length; i++) inf[i] = 0; return; }
    const L = NECK_LIMITS;
    const w = hairSway(mesh, neck), nod = clampNeckValue(neck.rotation.x, -L.ext, L.flex), down = 0.85 * Math.min(0.5, Math.max(0, nod)) / SWAY.lift;      // (the chin down: the length does not stand off behind, it drops)
    hairFollowInfluences(clampNeckValue(neck.rotation.y, -L.yaw, L.yaw) + w[18], nod, inf); inf[6] = w[16] - down; inf[7] = w[17] - down;
    // a painter that swapped the material in (crowd.js paint, heritage) must
    // still read the targets; the flag is harmless on any mesh without them
    const m = mesh.material;
    if (m && !Array.isArray(m) && !m.morphTargets) { m.morphTargets = true; m.needsUpdate = true; }
  }
  function hairFollowRender() { hairFollowSync(this); }
  /* A CHILD'S HEAD SITS DOWN IN THE SHOULDERS (charProfile's neckDrop) and the
     yoke is deeper than the head, so hair hung for an adult would sit inside a
     small child's back. Measured off the profiles (unit-head frame): the yoke
     top runs 0.137 -> 0.085 and its back -0.322 -> -0.270 as the head grows
     0.37 -> 0.47. Whatever HANGS (not what hugs the skull) behind the neck is
     eased back behind that yoke — one smooth displacement field, so nothing
     tears. Adults (S >= 0.53) are never touched. */
  function hairChildFit(g, S, yoke) {
    // the yoke top / back face: MEASURED on the rig when it is known (it is
    // whatever the torso build says it is), else the profile fit above
    const t = Math.max(0, S - 0.368) * 0.53;
    const top = yoke ? yoke.top : 0.137 - t, back = yoke ? yoke.back : -0.322 + t;
    const yTop = top + 0.03, zBack = back - 0.016;
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (y > yTop + 0.06 || z > zBack + 0.06) continue;
      const hang = sm01((hairSkullSdf(x, y, z) - 0.012) / 0.03) * sm01((yTop + 0.06 - y) / 0.06);
      const zt = Math.min(z, zBack - 0.06 * cl01((yTop - y) / 0.3));
      if (hang > 0 && zt < z) pos.setZ(i, lerpN(z, zt, hang));
    }
    /* THE NAPE SITS ON THE YOKE, NOT IN IT (tools/overlap-audit.mjs: a
       toddler's buzz cut went 13 mm into the yoke standing still). The
       displacement above only moves hair that stands OFF the skull; a young
       head is sunk so deep in the shoulders that the scalp layer at the nape
       is already below the yoke top. Whatever is left inside the yoke's
       measured footprint is lifted onto a ledge just above it — the hairline
       reads as sitting on the collar, which is what a small child's does. */
    if (yoke) {
      const ledge = yoke.top + 0.02;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        if (y >= ledge || Math.abs(x) > yoke.half + 0.004 || z > 0.05) continue;   // (the chin is the jaw's business)
        // just behind the back face: stand off it, so an edge from the ledge
        // down the back cannot cut the yoke's top-back corner
        if (z < yoke.back - 0.004) { if (z > yoke.back - 0.06) pos.setZ(i, yoke.back - 0.06); continue; }
        pos.setY(i, lerpN(y, ledge, sm01((ledge - y) / 0.02 + 0.5)));
      }
      // …and off the SHOULDERS: a small body's side hair falls onto arm tops
      // that sit right under the jaw. Anything inside the ball round either
      // arm pivot (+ a clearance) is pushed out along its radius.
      if (yoke.armR > 0) {
        const R = yoke.armR + 0.02;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          const dx = x - Math.sign(x) * yoke.armX, dy = y - yoke.armY, d = Math.hypot(dx, dy, z);
          if (d >= R || d < 1e-6) continue;
          const s = R / d;
          pos.setXYZ(i, Math.sign(x) * yoke.armX + dx * s, yoke.armY + dy * s, z * s);
        }
      }
    }
    pos.needsUpdate = true;
  }
  /* The hair's LOD, swapped with the body's (a beard's goes with the head: beardFit): userData.hairLods
     holds the pair (headwear may replace them with hat-compressed versions), and
     the near one of a pair its own middle tier (_cbzMid), which is what is drawn
     of it on a head too small to show the locks: hairTier, asked by
     systems/facial.js with how tall that head is to the eye. */
  function setHairLod(rig, lod) {
    if (rig && rig._hw && CBZ.headwear) CBZ.headwear.setLod(rig, lod);   // the hat swaps with the hair
    if (rig && rig.skinSlots) { rig._hairLod = lod; wearHair(rig, rig.skinSlots.hair); }
  }
  function wearHair(rig, hs) {
    if (hs) for (let i = 0; i < hs.length; i++) {
      const m = hs[i], L = m && m.userData.hairLods;
      if (!L) continue;
      const g = rig._hairLod >= 2 ? L.far : (rig._hairMid && L.near && L.near._cbzMid) || L.near;
      if (g && m.geometry !== g) { m.geometry = g; hairFollowSync(m); }   // a morph-free tier holds 0 influence
    }
  }
  function hairTier(rig, mid) {
    if (!rig || !rig.skinSlots || !!rig._hairMid === !!mid) return;
    rig._hairMid = !!mid; rig._tierN = (rig._tierN | 0) + 1;
    if (!(rig._hairLod >= 2)) wearHair(rig, rig.skinSlots.hair); beardFit(rig);
  }

  /* The cut of whoever is built. c.hairStyle says it; whoever says nothing wears what his kind wears (hairPick), and which of
     it goes by the rest of his look: the same look has the same head everywhere, on every machine. c.longHair, where a
     caller still says so, long or not. */
  function hairStyleFor(c, P) {
    if (c.hairStyle && HAIR_STYLES[c.hairStyle]) return c.hairStyle;
    if (c.bald || P.band === "baby") return "buzz";
    return hairPick({ heritage: kinOf(c, c.skin != null ? c.skin : 0xc99b80, c.hair != null ? c.hair : 0x4a3526), fem: P.fem, age: c.age != null ? c.age : c.years ? 30 + 15 * c.years : null, long: P.fem && c.longHair != null ? !!c.longHair : null, roll: hashN((c.skin | 0) ^ bodySalt(c), (c.hair | 0) ^ (c.torso | 0) ^ 0x51f) });
  }

  /* ==== TORSO — NECK, SHOULDERS, CHEST, BACK, WAIST, PELVIS =================
     Owner, 2026-09-28: "like a little kid drew everything there and you're
     redrawing it." The limbs, hands and face had been redrawn; the body they
     hung off was still four painted boxes: a chest box, an optional waist box,
     a flat shoulder SLAB (the "yoke") laid across the top of the chest with the
     chin sitting in it, and a pelvis box. No shoulders, no neck showing, no
     chest, no back, no waist on a man.

     WHAT IT IS NOW. One continuous body SHAPE per (profile, physique, head
     form, age) — a stack of rounded cross sections (superellipses) from inside
     the pelvis up to the neck — that every torso part SAMPLES:
       · CHEST (skinSlots.torso[0]) — ribcage taper, a pectoral shelf (men) or a
         bust (women, modest: a lobe with a soft underside, a natural cleavage
         dip, no exaggeration), shoulder blades and a spine groove on the back,
         lats into the armpit, then the SHOULDER: the section widens out to the
         arm pivot and the TRAPEZIUS slopes from there up to the neck, the top
         ring tipping forward (the collarbone notch sits lower than C7).
       · WAIST (torso[1], women and children) — the same surface below the
         chest, its top tucked a hair inside the chest so the seam is hidden.
       · PELVIS — hips out to the thighs, glutes and a cleft behind, the crotch
         bridging the legs, and a waistband ledge the torso tucks into.
       · COLLAR (skinSlots.collar, was the slab) — a real collar band standing
         round the base of the neck, dressed with the yoke atlas (shirt collar,
         the tie knot at the throat).
       · NECK (in headGeometry) — a lofted column: sternocleidomastoid ridges
         from behind the ear to the collarbone notch, an Adam's apple on men,
         the suprasternal notch, the nape. The HEAD RIDES NECK_LEN higher and
         the ARM PIVOTS sit SHOULDER_DROP below the column top (was 0.04), so
         there is neck between the chin and the collar instead of a chin in a
         slab, and the trapezius has somewhere to slope to.

     SHOULDER SEAM. The body ends in its own shoulder POINT, just inside the
     arm pivot and level with the arm's top dome (torsoSpec: THE SHOULDER
     GIRDLE), so neck, shoulder and arm read as one line. The tip of that
     point lies inside the ball the arm's top dome always covers round its
     pivot (limb(): every segment's end dome is centred on its joint), so
     whatever the arm does — raised, forward, behind the back in cuffs — no
     gap can open. tools/torso-check.mjs sweeps it.

     PAINT. Each ring's circumference is four faces at 45° like a box
     (front / side / back / side, BoxGeometry's u directions), u is a PLANAR
     projection across the face (so a lapel painted 30% across the front lands
     30% across the chest) and v runs the OLD box span, so city/clothes.js's
     atlas rows land where they always did. geometry.parameters still reports
     the box each part replaced (armor, wounds, warlord kits size off it).
     CLOTHES FOLLOW THE BODY: CBZ.humanShellSpec builds the jacket shell, the
     prison stripes and armour as offset shells of the same surface.

     INSTANCING. The shape is a pure function of the profile key, so every
     adult average man shares ONE chest geometry object (one per LOD), and
     pedinstance.js pools it by geometry exactly like the hair shells.
     LOD: rig.setHandLod(2) swaps the torso parts to their 12-around far lofts
     together with the limbs. */
  // (the anatomy pass: a chin 8 cm over the collarbone notch and a shoulder
  // joint 8 cm under the neck root, so the trapezius slopes ~22 degrees from
  // the neck to the shoulder point; they were 0.09 / 0.10 under a bigger head)
  // (2026-12-21: the jaw rises to its angle now, which showed 11 cm of neck
  // under the chin; 2.4 cm of it went into the chest, 0.034 of torsoH)
  const NECK_LEN = 0.045;          // the head rides this far above the column top (adult, x vs x headK)
  // (the shoulders come DOWN off the neck, 2026-12-21: at 0.119 the top of the
  // deltoid stood level with the neck's root, a coat hanger. A grown man's
  // acromion is ~4 cm under it, and that drop is what the trapezius slopes
  // down. A small child's shoulders do sit up by his neck: he keeps 0.119.)
  const SHOULDER_DROP = 0.128, SHOULDER_DROP_ADULT = 0.196;    // the arm pivot sits this far below the column top
  const TORSO_SPECS = Object.create(null), TORSO_GEO = Object.create(null);
  const SQH = Math.SQRT1_2;
  const TORSO_FACE = ["front", "side", "back", "side", "cap"];
  const gss = (x, s) => { x /= s; return x > 3.5 || x < -3.5 ? 0 : Math.exp(-x * x); };
  const winK = (k, a, b) => sm01((k - a) / 0.08) * sm01((b - k) / 0.08);
  // Monotone cubic (Fritsch-Carlson) through keyed rows: smooth, no overshoot.
  function pchip(xs, ys) {
    const n = xs.length, h = [], dl = [], m = new Float64Array(n);
    for (let i = 0; i < n - 1; i++) { h[i] = xs[i + 1] - xs[i]; dl[i] = (ys[i + 1] - ys[i]) / h[i]; }
    m[0] = dl[0]; m[n - 1] = dl[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (dl[i - 1] * dl[i] <= 0) m[i] = 0;
      else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / dl[i - 1] + w2 / dl[i]); }
    }
    return function (x) {
      if (x <= xs[0]) return ys[0];
      if (x >= xs[n - 1]) return ys[n - 1];
      let i = 0;
      while (i < n - 2 && xs[i + 1] < x) i++;
      const t = (x - xs[i]) / h[i], t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
    };
  }
  const RING_FIELDS = ["a", "zf", "zb", "zc", "n", "tw"];
  function ringTable(rows) {
    for (let i = 1; i < rows.length; i++) if (rows[i].y < rows[i - 1].y + 0.002) rows[i].y = rows[i - 1].y + 0.002;
    const ys = rows.map((r) => r.y), f = {};
    for (const k of RING_FIELDS) f[k] = pchip(ys, rows.map((r) => r[k]));
    return function (y) { const r = { y }; for (const k of RING_FIELDS) r[k] = f[k](y); return r; };
  }

  /* The body's shape record. Everything is in BODY-local authored units (the
     frame the old boxes were placed in), derived from the profile. Under
     eighteen it is one body for a boy and a girl (kidSpec); a grown one is
     drawn from landmarks and masses (grownSpec). */
  function torsoSpec(P, form, elder, headZ) {
    // (the sex is its own word here: twelve to seventeen share ONE head form,
    //  and a boy must never be handed the girl's body built before him)
    const key = P.key + "|" + form + (P.fem ? "f" : "m") + "|" + elder + "|" + (headZ || 0).toFixed(3);
    return TORSO_SPECS[key] || (TORSO_SPECS[key] = (P.child ? kidSpec : grownSpec)(P, form, elder, headZ, key));
  }
  function kidSpec(P, form, elder, headZ, key) {
    const hipY = P.legUp + P.legLo, base = hipY - 0.005;
    const neckY = base + P.torsoH - 0.015;
    const vs = P.torsoH / 0.95;                                 // column scale
    const nk = P.headSize > 0 ? cl01(1 - P.neckDrop / (P.headSize * 0.17)) : 1;
    // the neck column is drawn at HEAD_DRAW with the head (the neck pivot's scale)
    const hk = P.headSize / 0.60 * (P.headK || 1);
    const F = HEAD_FORMS[form] || HEAD_FORMS.m;
    const W = P.torsoW / 2, D = P.torsoD / 2, R = P.armW / 2, AX = P.armX;
    // the head first (a young child still carries it low, half the old sink),
    // then the shoulders: never so high that the trapezius cannot pass under the chin
    const pivotY = neckY + NECK_LEN * vs * nk * (P.headK || 1) * (P.neckK || 1) - 0.6 * P.neckDrop;
    const drop = lerpN(SHOULDER_DROP, SHOULDER_DROP_ADULT, cl01((P.ageYears - 1) / 12));
    const shoulderY = Math.min(neckY - drop * vs * (0.4 + 0.6 * nk), pivotY - 0.075 * vs - 0.43 * R,
      // (and never so high that the ball at the end of the arm stands level
      // with the neck's root: his shoulders were a shelf under his ears)
      Math.min(neckY, pivotY - 0.07 * vs * (P.headK || 1)) - 0.95 * R - 0.034 * vs);
    const ph = PHYSIQUE[P.physique] || PHYSIQUE.average;
    const kidK = cl01((P.ageYears - 2) / 14);
    const hx = P.headX || 1, hz = P.headZ || 1;
    const nRx = F.column[0] * 0.98 * hk * hx, nRz = F.column[1] * 0.98 * hk * hz, nZc = F.column[2] * hk * hz + (headZ || 0);
    const yN = Math.max(Math.min(neckY, pivotY - 0.07 * vs * (P.headK || 1)), shoulderY + 0.30 * R + 0.05 * vs);
    const tb = 0.018 * vs;
    const sp = shoulderY - base;
    const kY = (k) => base + k * sp;
    // ---- the PELVIS: the widest section is the thigh's own outer line
    const pw = P.pelvisW / 2, pd = P.pelvisD / 2, pk = P.pelvisH / 0.20;
    const thighOut = P.hipX + P.legW / 2, thighF = P.legW / 2, hipOut = thighOut;
    const pTop = hipY + 0.03 + P.pelvisH / 2, pBot = hipY - 0.062 * pk;
    const wZ0 = (P.waistD / 2) / D, bW0 = 0.76 + 0.14 * ph.soft;
    const topF = Math.min(0.90 * pd, lerpN(wZ0, 0.85, 0.45) * D + 0.003 * vs);
    const topB = Math.min(0.92 * pd, lerpN(bW0, 0.86, 0.45) * D + 0.006 * vs);
    const seatB = thighF + 0.012 * pk, topA = lerpN(0.955, 0.905, kidK) * hipOut, lowA = 0.970 * hipOut, midA = 0.985 * hipOut;
    const pel = ringTable([
      { y: pBot,                a: Math.min(Math.max(0.22 * pw, P.hipX - P.legW / 2 + 0.02), 0.24 * thighOut), zf: 0.36 * thighF, zb: 0.38 * thighF, zc: 0, n: 2.0, tw: 0 },
      { y: hipY - 0.044 * pk,   a: 0.68 * thighOut, zf: 0.68 * thighF, zb: 0.84 * thighF, zc: 0, n: 2.0, tw: 0 },
      { y: hipY - 0.022 * pk,   a: 0.86 * thighOut, zf: 0.88 * thighF, zb: thighF + 0.005 * pk, zc: 0, n: 2.02, tw: 0 },
      { y: hipY - 0.004 * pk,   a: lowA, zf: thighF + 0.001, zb: seatB, zc: 0, n: 2.04, tw: 0 },
      { y: hipY + 0.028 * pk,   a: midA, zf: lerpN(thighF + 0.002, topF, 0.28), zb: lerpN(seatB, topB, 0.14), zc: 0, n: 2.14, tw: 0 },
      { y: hipY + 0.068 * pk,   a: lerpN(midA, topA, 0.24), zf: lerpN(thighF + 0.002, topF, 0.62), zb: lerpN(seatB, topB, 0.44), zc: 0, n: 2.24, tw: 0 },
      { y: hipY + 0.110 * pk,   a: lerpN(midA, topA, 0.62), zf: lerpN(thighF + 0.002, topF, 0.86), zb: lerpN(seatB, topB, 0.78), zc: 0, n: 2.32, tw: 0 },
      { y: pTop,                a: topA, zf: topF, zb: topB, zc: 0, n: 2.34, tw: 0 },
    ]);
    // ---- the COLUMN (chest + waist + shoulders), rows in D/W units
    const waistA = (P.waistW / 2) / W, waistZ = (P.waistD / 2) / D, aTip = (AX - 0.25 * R) / W;
    const kTk = (pTop + 0.035 - base) / sp, kW = Math.max(lerpN(0.24, 0.37, kidK), kTk + 0.10);
    const aTk = Math.max(waistA, (pel(pTop).a - 0.002 * vs) / W);
    const backW = 0.76 + 0.14 * ph.soft, bTk = Math.max(backW, (pel(pTop).zb - 0.002 * vs) / D);
    // [k, half width /W, front /D, back /D, squareness]
    const body = [
      [-0.05, Math.max(0.90, aTk), 0.86, Math.max(0.86, bTk), 2.3],
      [0.08, Math.max(lerpN(0.90, waistA, 0.35), aTk), 0.86, Math.max(0.84, bTk), 2.3],
      [kTk, aTk, lerpN(waistZ, 0.88, 0.5), lerpN(backW, bTk, 0.65), 2.3],
      [lerpN(kTk, kW, 0.5), lerpN(aTk, waistA, 0.62), lerpN(waistZ, 0.88, 0.2), lerpN(backW, bTk, 0.25), 2.32],
      [kW, waistA, waistZ, backW, 2.35],
      [lerpN(kW, 0.62, 0.5), lerpN(waistA, 0.965, 0.52), lerpN(waistZ, 0.92, 0.55), lerpN(backW, 0.90, 0.6), 2.45],
      [0.62, 0.965, 0.93, 0.92, 2.55],
      [0.74, 1.00, 0.96, 0.97, 2.6],
      [0.83, 0.985, 0.96 - 0.02, 0.99, 2.55],
      [0.90, lerpN(0.985, aTip, 0.35), 0.905, 0.975, 2.4],
      [0.96, lerpN(0.985, aTip, 0.8), 0.855, 0.935, 2.2],
      [1.00, aTip, 0.81, 0.90, 2.05],
    ];
    // (the shoulder end lives inside the ball of the arm: those rows thin to the arm, and close up toward the pivot)
    const Rg = P.foreW ? P.foreW / 2 : R, shK = Math.min(1, (Rg / D) / 0.6), shS = Math.min(1, Rg / (0.17 * vs));
    const rows = [];
    for (const r of body) {
      const y = kY(r[0] >= 0.8 ? 1 - (1 - r[0]) * shS : r[0]);
      const tk = r[0] >= 0.95 ? shK : r[0] >= 0.86 ? lerpN(1, shK, 0.6) : 1;
      const row = { y, a: r[1] * W, zf: r[2] * D * tk, zb: r[3] * D * tk, zc: 0, n: r[4], tw: 0 };
      if (y < pTop + 0.024) {                                   // smooth tuck into pelvis without a harsh step
        const p = pel(Math.min(y, pTop));
        const cl = (y <= pTop ? 0.0022 : 0.0022 * (1 - (y - pTop) / 0.024)) * vs;
        row.a = Math.min(row.a, p.a - cl); row.zf = Math.min(row.zf, p.zf - cl); row.zb = Math.min(row.zb, p.zb - cl);
      }
      rows.push(row);
    }
    // the trapezius: from the shoulder end up and in to the neck
    const yT0 = shoulderY + Math.sqrt(0.9025 - HOLE_C * HOLE_C) * R, aT0 = AX - HOLE_C * R;
    const tf = Math.min(0.07 * vs * (0.4 + 0.6 * nk), 0.8 * (yN - yT0 - 0.95 * (Rg - R)));
    const str = 0.58, slope = (u) => yT0 + (yN - yT0) * (str * u + (1 - str) * u * u * u);
    for (const u of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      rows.push({
        y: slope(u),
        a: lerpN(aT0, nRx + 0.001 * vs, u),
        zf: lerpN(0.70 * D * shK, nRz + 0.001 * vs, u), zb: lerpN(0.83 * D * shK, nRz + 0.002 * vs, u),
        zc: lerpN(0, nZc, u), n: lerpN(1.9, 2.0, u), tw: u * u,
      });
    }
    leanFront(rows, kY(0.70), yN, nRz + nZc + 0.015 * vs);
    const full = carryNeck(rows, { nRz, nZc, hk, hz, vs, pivotY, yT0, yN, tf }), at = trunkOf(full, AX, R, shoulderY);
    const waistH = P.waistShare * P.torsoH;
    const gluteW = 0.6;                                         // (flat, and it stays so till eighteen)
    const gluteDomeY = function (y, ax) {
      const outerLift = sm01((ax - 0.54) / 0.38), innerLift = 0.24 * gss(ax, 0.15);
      const yFold = hipY - 0.066 * (1 - 0.38 * outerLift - innerLift) * pk, yPeak = hipY + 0.008 * pk, yUpper = pTop + 0.018 * pk;
      if (y <= yFold || y >= yUpper) return 0;
      if (y >= yPeak) {
        const u = (y - yPeak) / Math.max(1e-4, yUpper - yPeak);
        return Math.pow(0.5 * (1 + Math.cos(Math.PI * Math.pow(u, 1.06))), 0.85);
      }
      const u = (yPeak - y) / Math.max(1e-4, yPeak - yFold);
      return Math.pow(0.5 * (1 + Math.cos(Math.PI * Math.pow(u, 1.38))), 0.80);
    };
    const gluteBack = function (y) { return gluteW * 0.075 * pd * gluteDomeY(y, 0.44); };
    return {
      key, P, vs, base, hipY, neckY, shoulderY, pivotY, yN, tf, tb, sp, W, D, R, AX,
      nRx, nRz, nZc, pTop, pBot, hipOut, pw, pd, pk, at, pel,
      full, pelTf: 0, pelTb: 0, thighF, thighOut,
      pelYs: [hipY - 0.094 * pk, hipY - 0.074 * pk, hipY - 0.044 * pk, hipY - 0.012 * pk, hipY + 0.024 * pk, hipY + 0.068 * pk, hipY + 0.110 * pk],
      yBot: kY(-0.05), yTop: yN, chestBot: base + waistH, waistH,
      fem: 0, kW, adultF: false, Rg,
      arm: LIMB_DEF[0], def: 0, kid: true, soft: ph.soft,
      pec: 0, pecK: ph.soft ? 0.62 : 0.68, bust: 0, bustK: 0.665 - 0.05 * elder,
      belly: 0, scap: ph.scap * (0.4 + 0.6 * kidK), spine: ph.spine * (0.4 + 0.6 * kidK), elder,
      glute: gluteW, gluteDomeY, gluteBack, slope,
    };
  }
  /* THE FRONT LEANS BACK FROM THE CHEST TO THE THROAT IN ONE LINE (yA: from which height). */
  function leanFront(rows, yA, yB, zB) {
    const rA = rows.reduce((q, r) => (Math.abs(r.y - yA) < Math.abs(q.y - yA) ? r : q)), zA = rA.zf;
    for (const r of rows) if (r.y > rA.y && r.y < yB) { const t = (r.y - rA.y) / (yB - rA.y); r.zf = Math.max(0.6 * r.zf, zA + (zB - zA) * (0.45 * t + 0.55 * t * t) - r.zc); }
  }
  /* THE NECK IS CARRIED BY THE BACK: wherever the neck column is buried, the
     section's back lies behind it, or the nape pokes out through the top of the
     back (and in front of it, below the collarbone notch: a head thrown back
     swings the throat forward). Every ring from just under the column's end up
     to the notch carries it. -> the table of the finished rows */
  function carryNeck(rows, o) {
    const vs = o.vs, yNotch = o.yN - o.tf, neckL = (-0.30 - NECK_BOT) * o.hk;
    const neckBot = o.pivotY - neckL, needBack = -o.nZc + o.nRz * 1.02 + 0.03 * vs;
    const needFront = o.nZc - 0.009 * o.hk * o.hz + 0.66 * o.nRz + (o.swing || 0.36) * neckL + 0.008 * vs;
    for (let i = 0; i < rows.length - 1; i++) {
      const r = rows[i];
      if (r.y > neckBot - 0.05) {
        const bt = cl01((r.y - o.yT0) / Math.max(0.01, o.yN - o.yT0));
        r.zb = Math.max(r.zb, lerpN(needBack + r.zc, o.nRz + 0.022 * vs, bt * bt));
      }
      if (r.y > neckBot - 0.05 && r.y <= yNotch + 1e-6) r.zf = Math.max(r.zf, needFront - r.zc);
    }
    return ringTable(rows);
  }
  /* OVER THE COLLAR BONES the front turns back to the neck. In front of the throat all the
     rings of the shoulder meet in one level line, and the turn was an edge drawn from
     shoulder to shoulder: down each column the slope is spread over two fingers' breadth. */
  function rollOver(S, g, face, u, oy) {
    const P = g.attributes.position.array, N = g.attributes.normal.array, n = N.length / 3, cols = new Map(), y0 = S.slope(0), sg = 2.3 * CM, out = [];
    for (let i = 0; i < n; i++) if (face[i] !== 2 && face[i] < 4 && P[i * 3 + 1] + oy > y0 - 12 * CM) { const k = face[i] + Math.round(u[i] * 4096) * 4, L = cols.get(k); if (L) L.push(i); else cols.set(k, [i]); }
    cols.forEach((L) => {
      const s = [0]; for (let j = 1; j < L.length; j++) { const a = L[j - 1] * 3, b = L[j] * 3; s.push(s[j - 1] + Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2])); }
      for (let j = 0; j < L.length; j++) {
        const i = L[j] * 3, y = P[i + 1] + oy, w = sm01((y - y0 + 7 * CM) / (3.5 * CM)) * sm01((P[i + 2] - S.nZc * 0.4 + 3 * CM) / (3.5 * CM)) * (1 - sm01((Math.abs(P[i]) / S.AX - 0.66) / 0.28)); if (w <= 0) continue;
        let a = 0, b = 0, c = 0; for (let q = 0; q < L.length; q++) { const d = s[q] - s[j]; if (Math.abs(d) > 3 * sg) continue; const h = Math.exp(-0.5 * d * d / (sg * sg)) * ((s[Math.min(L.length - 1, q + 1)] - s[Math.max(0, q - 1)]) / 2 + 1e-5), k = L[q] * 3; a += h * N[k]; b += h * N[k + 1]; c += h * N[k + 2]; }
        const l = Math.hypot(a, b, c) || 1; out.push(i, lerpN(N[i], a / l, w), lerpN(N[i + 1], b / l, w), lerpN(N[i + 2], c / l, w));
      }
    });
    for (let q = 0; q < out.length; q += 4) { const i = out[q], l = Math.hypot(out[q + 1], out[q + 2], out[q + 3]) || 1; N[i] = out[q + 1] / l; N[i + 1] = out[q + 2] / l; N[i + 2] = out[q + 3] / l; }
  }
  /* TWO READINGS OF ONE BODY. `full` is the skin's own table: its top rows run
     OUT over the arm to the point of the shoulder (THE SHOULDER IS ONE BODY).
     This is the TRUNK, for everything fitted round it (a jacket's shell, a
     vest, a belt kit, a harness): the same, but never wider at the shoulder
     than the trunk is, since what is out there turns with the arm. */
  function trunkOf(full, AX, R, shoulderY) {
    const trunkA = AX - 0.40 * R;
    return function (y) { const r = full(y); if (y > shoulderY - 1.2 * R && r.a > trunkA) r.a = trunkA; return r; };
  }
  /* ==== THE GROWN BODY =====================================================
     The trunk is a smooth barrel (rows of sections, like a child's) and the
     body's own MASSES stand on it: a chest, a belly, shoulder blades, the long
     muscles of the back, a seat. A mass is a MOUND: a middle, how far it reaches
     each way, how high it stands, and how round it turns over above and below.
     So a breast starts high on the ribs and turns under, a pectoral ends in an
     edge, a belly hangs over a belt. Written in centimetres of the drawn body,
     measured up from the hip line, on a man of 1.79 m and a woman of 1.69 m. */
  const CM = 1 / 70;
  // M = [x, y, reach in, out, up, down, height, tilt (the middle line climbs outward), roundness above, below, lean (its upper part runs outward)]
  function mound(M, ax, y) {
    let dy = y - M[1], dx = ax - M[0]; dy -= M[7] * dx;
    if (M[10] && dy > 0) dx -= M[10] * dy;
    const u = dx / (dx < 0 ? M[2] : M[3]), v = dy / (dy < 0 ? M[5] : M[4]), q2 = u * u + v * v;
    if (q2 >= 1) return 0;
    const q = Math.sqrt(q2), low = q > 1e-4 ? sm01(0.5 - 0.85 * v / q) : 0.5, k = M[8] + (M[9] - M[8]) * low, soft = 0.5 + 0.5 * Math.cos(Math.PI * q);
    return M[6] * (soft + (Math.pow(1 - Math.pow(q, 2.3), 0.62) - soft) * k);
  }
  const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
  const section = (a, z, n, ax) => { const e = ax / a; return e >= 1 ? 0 : z * Math.pow(1 - Math.pow(e, n), 1 / n); };
  // how the end of the shoulder lies on the ball of the arm: the slope the trapezius lands at
  const LAND = 0.245, LAND_X = 0.95 * LAND, LAND_Y = 0.95 * Math.sqrt(1 - LAND * LAND);
  function grownSpec(P, form, elder, headZ, key) {
    const hipY = P.legUp + P.legLo, base = hipY - 0.005, neckY = base + P.torsoH - 0.015, vs = P.torsoH / 0.95;
    const hk = P.headSize / 0.60 * (P.headK || 1), F = HEAD_FORMS[form] || HEAD_FORMS.m, hx = P.headX || 1, hz = P.headZ || 1;
    const W = P.torsoW / 2, D = P.torsoD / 2, R = P.armW / 2, AX = P.armX, fem = P.fem ? 1 : 0, ph = GROWN_BUILD[P.physique] || GROWN_BUILD.average;
    const pivotY = neckY + NECK_LEN * vs * (P.headK || 1) * (P.neckK || 1);
    const shoulderY = Math.min(neckY - SHOULDER_DROP_ADULT * vs, pivotY - 0.075 * vs - 0.43 * R, Math.min(neckY, pivotY - 0.07 * vs * (P.headK || 1)) - 0.95 * R - 0.034 * vs);
    const nRx = F.column[0] * 0.98 * hk * hx, nRz = F.column[1] * 0.98 * hk * hz, nZc = F.column[2] * hk * hz + (headZ || 0);
    const yN = Math.max(Math.min(neckY, pivotY - 0.07 * vs * (P.headK || 1)), shoulderY + 0.30 * R + 0.05 * vs), tb = 0.018 * vs, sp = shoulderY - base;
    const m = CM * vs / (fem ? 0.88 : 0.9621), Y = (cm) => base + cm * m;      // heights
    const kx = W / ((fem ? 14.42 : 17.15) * CM), kz = D / ((fem ? 10.15 : 12.6) * CM);
    const fat = ph.fat + 0.22 * elder, mus = ph.mus * (1 - 0.45 * elder), def = ph.def * (fem ? 0.62 : 1) * (1 - 0.6 * elder), lat = fem ? 0.25 * ph.lat : ph.lat, trap = fem ? 0.2 * ph.trap : ph.trap;
    // ---- THE HIPS: a core between and over the two thighs; the thighs carry the outline from the joint down (hipZ)
    const pw = P.pelvisW / 2, pd = P.pelvisD / 2, pk = P.pelvisH / 0.20, T = P.legW / 2, H = P.hipX + T;
    const wa = (fem ? P.waistW / 2 * 1.015 : W * 0.875 * ph.waist / 0.88) * (1 + 0.04 * elder);      // the waist
    const aB = Math.min(wa + (fem ? 0.40 : 0.30) * (H - wa), 0.925 * H), fB = (fem ? 9.75 : 10.2) * CM * lerpN(kz, 1, 0.25), bB = (fem ? 8.75 : 10.2) * CM * lerpN(kz, 1, 0.25);
    const pTop = hipY + (fem ? 12.6 : 11.7) * m, pBot = hipY - (fem ? 10.2 : 9.4) * m;
    const hip = (dy, a, zf, zb, n) => ({ y: hipY + dy * m, a, zf, zb, zc: 0, n, tw: 0 });
    const aH = (fem ? 0.965 : 0.985) * H;
    const pel = ringTable([
      { y: pBot, a: 0.15 * H, zf: 0.26 * T, zb: 0.34 * T, zc: 0, n: 2, tw: 0 },
      hip(-7.0, 0.32 * H, 0.48 * T, 0.64 * T, 2), hip(-4.0, 0.66 * H, 0.76 * T, 0.92 * T, 2.05), hip(-1.0, 0.93 * H, 0.91 * T, 1.02 * T, 2.1),
      hip(2.5, aH, lerpN(0.94 * T, fB, 0.30), lerpN(1.03 * T, bB, 0.40), 2.2),
      hip(6.0, lerpN(aH, aB, 0.34), lerpN(T, fB, 0.66), lerpN(1.03 * T, bB, 0.78), 2.3),
      hip(9.0, lerpN(aH, aB, 0.68), lerpN(T, fB, 0.90), lerpN(1.03 * T, bB, 0.95), 2.38),
      { y: pTop, a: aB, zf: fB, zb: bB, zc: 0, n: 2.42, tw: 0 },
    ]);
    // the seat: two masses with the cleft between them, fullest a hand under the belt on a man, at the hip joint on a woman
    const firm = cl01(mus) - 0.5 * elder, hh = H / ((fem ? 18.76 : 18.03) * CM), seatK = (fem ? 0.80 + 0.42 * ph.fat + 0.22 * mus : 0.78 + 0.30 * ph.fat + 0.38 * mus) * (1 - 0.22 * elder);
    const seat = fem ? [8.7 * hh * CM, hipY + (0.4 + 1.5 * firm - 1.4 * ph.fat) * m, 10.4 * hh * CM, 9.3 * hh * CM, 13.2 * m, 10.6 * m, 4.35 * seatK * CM, 0, 0.32, 0.82, 0]
      : [8.0 * hh * CM, hipY + (3.4 + 1.2 * firm - 0.8 * ph.fat) * m, 9.4 * hh * CM, 9.0 * hh * CM, 10.4 * m, 12.4 * m, 2.95 * seatK * CM, 0, 0.35, 0.80, 0];
    const paunch = [0, hipY + 6.8 * m, 13 * CM, 13 * CM, 6.2 * m, 9 * m, 1.7 * fat * CM, 0, 0.3, 0.3, 0];      // (under the belt)
    // ---- THE COLUMN: [cm over the hip line, half width, front, back (cm), squareness]
    const cz = kz * CM, mid = (t) => lerpN(wa, W, t);
    const body = fem ? [
      [16.5, lerpN(aB, wa, 0.52), 9.35, 8.1, 2.35], [19.5, lerpN(aB, wa, 0.87), 9.05, 7.5, 2.35], [22.5, wa, 9.0, 7.3, 2.35], [25.5, mid(0.10), 9.1, 7.55, 2.4],
      [28.5, mid(0.30), 9.25, 8.0, 2.45], [32, mid(0.56), 9.25, 8.55, 2.5], [35.5, mid(0.82), 8.8, 9.1, 2.5], [39.5, W, 7.95, 9.55, 2.5], [43, 1.01 * W, 6.8, 9.7, 2.45],
    ] : [
      [18, lerpN(aB, wa, 0.62), 10.55, 9.55, 2.45], [22.5, wa, 10.55, 9.25, 2.5], [27.5, mid(0.20), 10.7, 9.65, 2.55], [32.5, mid(0.55), 11.0, 10.35, 2.6],
      [37.5, mid(0.87 + 0.10 * lat), 10.95, 10.9, 2.7], [41.5, (1 + 0.042 * lat) * W, 10.4, 11.15, 2.75], [45.5, (1.008 + 0.052 * lat) * W, 9.2, 11.1, 2.65],
    ];
    const rows = [];
    const tuck = 0.003 * vs;                                     // (under the belt it is the hips' own section, a cloth inside them)
    for (const dy of [-6, -1, 4, 8]) { const p = pel(hipY + dy * m); p.a -= tuck; p.zf -= tuck; p.zb -= tuck; p.tw = 0; rows.push(p); }
    { const p = pel(pTop); p.a -= tuck; p.zf -= tuck; p.zb -= tuck; rows.push(p); }
    for (const r of body) rows.push({ y: Y(r[0]), a: r[1], zf: r[2] * cz, zb: r[3] * cz, zc: 0, n: r[4], tw: 0 });
    /* THE SHOULDER GIRDLE. The trapezius comes down off the neck and lands on the
       ball of the arm at the ball's own slope, a little outside the arm's pivot: one
       line from the neck to the arm. From the armpit up the sections run out to it,
       and the front goes back over the collar bones to the pit of the throat. */
    const Rg = P.foreW ? P.foreW / 2 : R, shK = Math.min(1, (Rg / D) / 0.6);
    const yT0 = shoulderY + LAND_Y * R, aT0 = AX + LAND_X * R, ax = rows[rows.length - 1];
    const endB = 0.83 * D * shK, throat = nRz + nZc, endF = throat + 1.1 * CM;
    // (the chest rolls over the collar bones: its front leans back faster and faster up to them, and on over them to the throat)
    for (const [g, s, n] of [[0.36, 0.30, 2.42], [0.70, 0.72, 2.15], [0.88, 0.91, 2.0]]) rows.push({ y: lerpN(ax.y, yT0, g), a: lerpN(ax.a, aT0, s), zf: lerpN(ax.zf, endF, Math.pow(g, 1.35)), zb: lerpN(ax.zb, endB, g * g), zc: 0, n, tw: 0 });
    const rise = yN - yT0, out = aT0 - nRx - 0.001 * vs, str = Math.min(0.82 + 0.22 * trap * trap, LAND * out / rise + 0.10 * trap + 0.20 * trap * trap);      // (a thick neck muscle carries more of the fall straight)
    const tf = Math.min(0.07 * vs, 0.8 * (yN - yT0 - 0.95 * (Rg - R)));
    const slope = (u) => yT0 + rise * (str * u + (1 - str) * u * u * u);      // (u: 0 the shoulder's point .. 1 the neck)
    for (const u of [0, 0.2, 0.4, 0.6, 0.8, 1]) rows.push({ y: slope(u), a: lerpN(aT0, nRx + 0.001 * vs, u), zf: lerpN(endF, throat + 0.001 * vs, 1 - Math.pow(1 - u, 1.9)) - nZc * u, zb: lerpN(endB, nRz + 0.002 * vs, u), zc: lerpN(0, nZc, u), n: lerpN(1.9, 2.0, u), tw: u * u });
    // an older back rounds and the shoulders roll forward
    if (elder > 0) for (const r of rows) r.zc += 0.05 * elder * D * sm01(((r.y - base) / sp - 0.7) / 0.4);
    const full = carryNeck(rows, { nRz, nZc, hk, hz, vs, pivotY, yT0, yN, tf, swing: 0.22 }), at = trunkOf(full, AX, R, shoulderY);
    // ---- THE MASSES (cm; the front's, then the back's)
    const Mf = [], Mb = [], put = (L, x, y, i, o, u, d, h, tilt, r0, r1, lean) => { if (h > 0.02) L.push([x * CM * lerpN(1, kx, 0.8), Y(y), i * CM * kx, o * CM * kx, u * m, d * m, h * CM, tilt || 0, r0, r1, lean || 0]); };
    const bust = fem ? ph.bust : 0, bustY = 34.9 - 3.4 * elder - 1.1 * Math.max(0, bust - 1);
    if (fem) {
      const s = Math.pow(bust, 0.38);
      // THE BREAST: from high on the chest wall in one long slope, fullest below its middle, a little outward, turning under into its fold
      put(Mf, 8.4, bustY, 7.2 * s, 7.4 * s, 13.4 + 1.6 * elder, 6.3 * s, 4.7 * bust * (1 - 0.12 * elder), 0, 0.10 - 0.10 * elder, 0.95, 0.10);
      if (mus > 0.5) put(Mf, 8.4, 43.5, 7, 7.5, 8, 9, 0.8 * mus, 0.1, 0.2, 0.2);
      put(Mf, 0, 17.2 - 0.8 * fat, 10.5, 10.5, 9 + 3 * fat, 5.6 + 0.6 * fat, 0.40 + 4.5 * fat, 0, 0.25, 0.55);
      if (fat > 0.5) put(Mf, 0, 24.5, 11, 11, 6.5, 6, 2.2 * (fat - 0.4), 0, 0.4, 0.5);
    } else {
      // THE CHEST: two plates off the breastbone, fullest over a lower edge that climbs to the armpit; soft on a heavy man
      const soft = cl01(1.25 * fat - 0.25), pec = ph.pec * (1 - 0.25 * elder);
      put(Mf, 8.5, lerpN(40.2, 38.2, soft), 7.4, 9.0, 14, lerpN(5.4, 6.0, soft), lerpN(0.75 + 1.20 * pec, 1.5 + 1.7 * fat, soft), lerpN(0.20, 0.06, soft), lerpN(0.20 + 0.30 * mus, 0.15, soft), lerpN(0.55 + 0.40 * mus, 0.95, soft), 0.12);
      put(Mf, 0, 18.4 - 1.4 * fat, 14.5, 14.5, 16 + 3 * fat, 7.4, 0.25 + 6.6 * fat, 0, 0.22 + 0.3 * cl01(fat), 0.80);
    }
    {
      const sc = ph.scap * (fem ? 0.85 : 1) * (1 - 0.5 * cl01(fat));
      put(Mb, fem ? 8.0 : 9.5, fem ? 37 : 42.5, 5.8, 7.4, 8.4, 10.5, 0.45 + 0.50 * sc, 0, 0.25, 0.35);
      put(Mb, fem ? 10.2 : 12.0, fem ? 31.5 : 35.5, 8, 6.5, 10.5, 17, (fem ? 0.2 : 0.35) + 1.45 * lat, 0.35, 0.2, 0.2);
      put(Mb, 2.8, fem ? 42 : 47, 3.2, 8, 12, 21, 0.30 + 0.85 * trap, 0, 0.2, 0.2);
      put(Mb, 3.4, fem ? 17.5 : 19, 3.2, 3.6, 21, 9, (fem ? 0.40 : 0.55) + 0.60 * def, 0, 0.3, 0.3);
      if (elder > 0) put(Mb, 0, fem ? 42 : 47, 12, 12, 9, 14, 1.6 * elder, 0, 0.2, 0.2);
      if (fat > 0.3) { put(Mb, 10.5, fem ? 17 : 17.5, 10.4, 7, 7.5, 5.2, 2.3 * (fat - 0.2), 0, 0.5, 0.7); put(Mb, 9, fem ? 28.5 : 31.5, 8.9, 8, 6, 5.5, 1.2 * (fat - 0.3), 0, 0.4, 0.6); }
    }
    const bk = (Y(bustY) - base) / sp;
    const S = {
      key, P, vs, base, hipY, neckY, shoulderY, pivotY, yN, tf, tb, sp, W, D, R, AX, nRx, nRz, nZc, pTop, pBot, hipOut: H, pw, pd, pk, at, pel, full, thighF: T, thighOut: H, m,
      yBot: hipY - 6 * m, yTop: yN, chestBot: base + (P.waistShare > 0 ? P.waistShare * P.torsoH : 0), waistH: P.waistShare > 0 ? P.waistShare * P.torsoH : 0,
      fem, kW: (22.5 * m) / sp, adultF: !!fem, Rg, arm: LIMB_DEF[limbDef(P)], def, fat, mus, kid: false, soft: ph.soft, pec: fem ? 0 : ph.pec, pecK: ((ph.soft ? 38.4 : 40.2) * m) / sp,
      bust, bustK: bk, belly: Math.max(0, fat), scap: ph.scap, spine: ph.spine, elder, Mf, Mb, seat, paunch, cmY: Y, navel: Y(fem ? 16.8 : 18.9), xiph: Y(fem ? 30 : 35), kx, slope, sheets: Object.create(null),
    };
    // how far the seat stands out of the hips' section at y; the hips' own surface: how far out at |x| = ax, how wide
    S.hipRelief = (ax, y, side) => { const v = Math.min(y, pTop), q = S.pel(v), x = Math.min(ax, q.a); return hipZ(S, x, v, side) - section(q.a, side > 0 ? q.zf : q.zb, q.n, x); };
    S.gluteBack = (y) => Math.max(0, hipZ(S, seat[0], Math.min(y, pTop), -1) - S.pel(Math.min(y, pTop)).zb);
    S.hipZ = (ax, y, side) => hipZ(S, ax, y, side); S.hipA = (y) => hipA(S, y);
    // how high his shirt lies over the shoulder at (x, z)
    S.topAt = (x, z) => {
      let lo = S.shoulderY, hi = S.yN + 0.02; const mid = S.full(S.slope(0.5)).zc, sd = z >= mid ? 1 : -1;
      for (let i = 0; i < 16; i++) { const y = (lo + hi) / 2, r = ringOf(S, x, y, sd); if (Math.abs(x) < r.a && sd * (chestZ(S, r, x, r.y, sd, 0.5) - z) > 0) lo = y; else hi = y; }
      return S.shoulderY + ((lo + hi) / 2 - S.shoulderY) * fallAt(S, x);
    };
    return S;
  }
  /* THE SKIN of a grown trunk, as how far it stands off the barrel at |x| = ax:
     the masses, then the lines between them. Heights in cm over the hip line. */
  function skinRelief(S, ax, y, side) {
    const M = side > 0 ? S.Mf : S.Mb, d = S.def, x = ax / (CM * S.kx), h = (y - S.base) / S.m, lean = cl01(1 - 2.2 * S.fat);
    let z = 0;
    for (let i = 0; i < M.length; i++) z += mound(M[i], ax, y);
    let c = 0;                                                    // (cm)
    if (side > 0) {
      const f = S.fem ? 1 : 0, X0 = f ? 30 : 35, b0 = f ? 12.95 : 12.05;
      // the belly wall under the ribs: two columns, the line down the middle, the groove outside them
      if (lean > 0) {
        const win = sm01((h - b0) / 5) * sm01((X0 + 1 - h) / 4), k = win * lean;
        c -= k * (0.10 + 0.42 * d) * gss(x, 0.95);
        c -= k * (0.08 + 0.48 * d) * gss(x - lerpN(5.6, 7.4, cl01((h - b0) / 14)), 1.25);
        // three bands across them on a man who trains
        if (d > 0.35 && !f) { const q = k * (d - 0.35) * 1.15 * sm01((6.6 - x) / 1.4) * sm01((x - 0.5) / 0.9); if (q) c -= q * (gss(h - 22.7, 0.75) + gss(h - 28.0, 0.75) + 0.7 * gss(h - 17.6, 0.7)) * 0.62 - q * 0.18; }
        // the rib arch, and the hollow under it
        const arch = X0 - 0.62 * x - 0.012 * x * x;
        c += lean * (0.10 + 0.34 * d) * sm01((h - arch + 1.6) / 3.2) * sm01((x - 1.2) / 3) * sm01((13 - x) / 4) * sm01((X0 + 5 - h) / 6);
        // the serratus: fingers of rib muscle under the arm; the oblique over the hip bone
        if (d > 0.6 && !f) c += 0.36 * (d - 0.4) * gss(x - 14.2, 1.7) * Math.cos((h + 0.55 * x) * 2 * Math.PI / 3.7) * sm01((h - 27) / 3) * sm01((39 - h) / 3);
        c += 0.55 * d * gss(x - 11.3, 3.0) * gss(h - (f ? 15.5 : 16.5), 3.6);
      }
      c -= (0.45 + 0.6 * cl01(S.fat)) * gss(x, 0.75) * gss((y - S.navel) / S.m, 0.95);
      // between the pectorals: the breastbone
      if (!f) c -= (0.12 + 0.50 * S.mus) * gss(x, 1.15) * sm01((h - 34) / 4) * sm01((54 - h) / 6);
      // the collarbones, the notch between them and the hollow under
      const hc = (S.yN - 0.8 * S.tf - 0.02 * S.vs - S.base) / S.m + 0.05 * x;
      c += (S.soft ? 0.20 : 0.40) * gss(h - hc, 1.45) * sm01((x - 1.2) / 2.4) * sm01((16 - x) / 7);
      c -= (S.soft ? 0.08 : 0.24) * lean * gss(h - hc + 3.6, 2.1) * gss(x - 9.5, 4.2);
    } else {
      const dk = 0.35 + 0.65 * d, low = S.fem ? 10 : 11, top = S.fem ? 46 : 52;
      // the furrow of the spine, deepest in the small of the back; the inner edge of the shoulder blade
      c -= S.spine * (S.fem ? 0.85 : 1) * (0.34 + 0.62 * d) * gss(x, 1.9) * sm01((h - low) / 6) * sm01((top - h) / 12) * (0.72 + 0.28 * gss(h - 22, 9));
      c -= (0.12 + 0.42 * dk) * lean * gss(x - 4.6 - 0.05 * (h - 38), 1.35) * gss(h - (S.fem ? 36 : 41.5), 6);
      // the top edge of the lat under the blade
      c -= 0.55 * dk * lean * S.mus * gss(h - (S.fem ? 30 : 34) - 0.16 * (x - 8), 1.5) * sm01((x - 4) / 3) * sm01((16 - x) / 3);
    }
    return z + c * CM;
  }
  /* CLOTH OVER A BODY. A shirt does not go down into every hollow: it lies
     across from one side to the other and hangs from the fullest point. The skin
     is laid on a net once per body, the net is drawn toward the straight line
     ACROSS and then toward the straight line DOWN, and what stands off the barrel
     after that is the shirt. fit 0: tucked in; 1: a close one (a tank, sports wear); 2: hanging out,
     where it falls from the fullest place above it, a little in toward him on the way down: from a
     belly almost straight, from a chest or the shoulder blades less so. */
  const FALL = 0.26, NET_X = 18, NET_Y = 46, _hx = new Float32Array(64), _hz = new Float32Array(64), _ho = new Float32Array(64), _hi = new Int16Array(64);
  // the upper hull of n points (x rising in _hx, z in _hz) -> _ho
  function hull(n) {
    let k = 0;
    for (let i = 0; i < n; i++) {
      while (k > 1) { const a = _hi[k - 2], b = _hi[k - 1]; if ((_hz[b] - _hz[a]) * (_hx[i] - _hx[a]) <= (_hz[i] - _hz[a]) * (_hx[b] - _hx[a])) k--; else break; }
      _hi[k++] = i;
    }
    for (let s = 0; s < k - 1; s++) { const a = _hi[s], b = _hi[s + 1]; for (let i = a; i <= b; i++) _ho[i] = _hz[a] + (_hz[b] - _hz[a]) * (_hx[i] - _hx[a]) / (_hx[b] - _hx[a] || 1); }
    if (k === 1) _ho[0] = _hz[0];
  }
  // across: the net's row j, mirrored at the middle line, `t` of the way to its hull
  function drawAcross(Z, X, j, nx, t) {
    let top = 0; for (let i = 1; i <= nx; i++) if (Z[j * (nx + 1) + i] > Z[j * (nx + 1) + top]) top = i;
    for (let i = 0; i <= nx; i++) { _hx[i] = X[j * (nx + 1) + i]; _hz[i] = i < top ? Z[j * (nx + 1) + top] : Z[j * (nx + 1) + i]; }
    hull(nx + 1);
    for (let i = 0; i <= nx; i++) { const q = j * (nx + 1) + i; Z[q] += (_ho[i] - Z[q]) * t; }
  }
  // down: column i, between rows j0 and j1, `t(j)` of the way to its hull
  function drawDown(Z, Yv, i, nx, j0, j1, t) {
    for (let j = j0; j <= j1; j++) { _hx[j - j0] = Yv[j]; _hz[j - j0] = Z[j * (nx + 1) + i]; }
    hull(j1 - j0 + 1);
    for (let j = j0; j <= j1; j++) { const q = j * (nx + 1) + i; Z[q] += (_ho[j - j0] - Z[q]) * t(j); }
  }
  function soften(Z, nx, ny) {
    const w = nx + 1, C = Z.slice();
    for (let j = 1; j < ny; j++) for (let i = 0; i <= nx; i++) { const q = j * w + i, l = i ? C[q - 1] : C[q + 1], r = i < nx ? C[q + 1] : C[q]; Z[q] = 0.40 * C[q] + 0.15 * (l + r + C[q - w] + C[q + w]); }
  }
  function netAt(G, xn, y) {
    let u = xn * G.nx, v = (y - G.y0) / G.dy; u = u < 0 ? 0 : u > G.nx - 1e-4 ? G.nx - 1e-4 : u; v = v < 0 ? 0 : v > G.ny - 1e-4 ? G.ny - 1e-4 : v;
    const i = u | 0, j = v | 0, q = j * (G.nx + 1) + i, Z = G.Z; u -= i; v -= j;
    return (Z[q] * (1 - u) + Z[q + 1] * u) * (1 - v) + (Z[q + G.nx + 1] * (1 - u) + Z[q + G.nx + 2] * u) * v;
  }
  const offBelt = (S, y) => sm01((y - S.pTop) / (1.1 * S.m));
  function shirtNet(S, side, fit) {
    const id = (side > 0 ? "f" : "b") + fit; let G = S.sheets[id]; if (G) return G;
    const nx = NET_X, ny = NET_Y, w = nx + 1, y0 = S.pTop, dy = (S.yN - y0) / ny, Z = new Float32Array(w * (ny + 1)), B = new Float32Array(w * (ny + 1)), X = new Float32Array(w * (ny + 1)), Yv = [];
    const f = S.fem > 0, apex = f ? S.cmY(35) : S.cmY(41), fr = side > 0;
    for (let j = 0; j <= ny; j++) {
      const y = y0 + j * dy, r = S.full(y), zz = fr ? r.zf : r.zb, up = fit === 2 ? 1 : offBelt(S, y); Yv.push(y);
      for (let i = 0; i <= nx; i++) {
        const e = i / nx, q = j * w + i, c = Math.sqrt(Math.max(0, 1 - Math.pow(e, r.n)));
        X[q] = e * r.a; B[q] = section(r.a, zz, r.n, X[q]); Z[q] = B[q] + skinRelief(S, X[q], y, side) * Math.pow(c, 0.6) * up;
      }
    }
    const full = S.mus * (f ? 0.4 : 1), close = fit === 1, across = close ? (fr ? 0.50 : 0.62) : lerpN(fr ? 0.86 : 0.82, fr ? 0.70 : 0.62, full), hang = close ? 0.16 : lerpN(f ? 0.60 : 0.62, 0.24, full);      // (full: how much of it he fills)
    for (let j = 1; j < ny; j++) drawAcross(Z, X, j, nx, across);
    let j1 = 0; while (j1 < ny && Yv[j1] < S.shoulderY) j1++;
    for (let i = 0; i <= nx; i++) drawDown(Z, Yv, i, nx, 0, j1, (j) => hang * (Yv[j] < apex ? 1 : lerpN(1, 0.35, sm01((Yv[j] - apex) / (6 * S.m)))));
    if (fit === 2) { const k = (fr ? lerpN(0.52, FALL, cl01(1.2 * S.fat)) : 0.50) * dy; for (let i = 0; i <= nx; i++) { const t = 1 - Math.pow(i / nx, 4); for (let j = j1 - 1; j >= 0; j--) { const q = j * w + i, h = Z[q + w] - k * t; if (h > Z[q]) Z[q] += (h - Z[q]) * t; } } }
    soften(Z, nx, ny); if (!close) soften(Z, nx, ny);
    // tucked in, it gives a little over the belt
    if (!fit) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const h = (Yv[j] - y0) / S.m, e = i / nx; if (h < 6) Z[j * w + i] += CM * (0.34 + 0.16 * Math.sin(e * 9 + (fr ? 1 : 4))) * sm01(h / 1.6) * sm01((6 - h) / 4) * Math.sqrt(Math.max(0, 1 - e * e)); }
    const yS = S.slope(0.35), yE = S.slope(0.70);
    for (let q = 0; q < Z.length; q++) Z[q] = (Z[q] - B[q]) * (1 - sm01((Yv[(q / w) | 0] - yS) / (yE - yS)));      // (and round the neck it is the body's own section)
    return (S.sheets[id] = { nx, ny, y0, dy, Z });
  }
  /* THE RELIEF on a section of the column, as a z offset (front +): k the height
     (0 the hip joint, 1 the shoulder's), xn = x / a, c the front-ness, sk = 1 on
     bare skin, 0.75 under a close top, less (or unsaid) under a shirt. */
  function featZ(S, k, xn, c, sk) {
    if (S.kid) return featKid(S, k, xn, c);
    const y = S.base + k * S.sp;
    return trunkRelief(S, sk === 1 ? S.full(y).a : 0, Math.abs(xn), y, c, sk);
  }
  function trunkRelief(S, a, e, y, c, sk) {
    const side = c < 0 ? -1 : 1;
    if (sk === 1) return side * skinRelief(S, e * a, y, side) * Math.pow(Math.abs(c), 0.6) * offBelt(S, y) * (1 - sm01((y - S.slope(0.35)) / (S.slope(0.70) - S.slope(0.35))));
    const out = sk < 0.45; return side * Math.max(0, netAt(shirtNet(S, side, sk > 0.7 ? 1 : out ? 2 : 0), e, y) - (out && y < S.pTop ? FALL * (S.pTop - y) : 0));
  }
  // a child's: the shoulder blades and the spine
  function featKid(S, k, xn, c) {
    if (c >= 0) return 0;
    const ax = Math.abs(xn), D = S.D, bw = Math.pow(-c, 0.8);
    let dz = 0;
    if (S.scap > 0) dz -= S.scap * 0.07 * D * gss(k - 0.78, k > 0.78 ? 0.08 : 0.12) * gss(ax - 0.42, 0.22) * bw;
    if (S.spine > 0) dz += S.spine * 0.035 * D * gss(xn, 0.07) * winK(k, 0.10, 0.95) * bw;
    return dz;
  }
  /* THE SHOULDER IS ONE BODY (owner, again and again: "shoulders"). The arm is
     a ball on the pivot (LIMB_SHAPES.armUp); the chest used to be a barrel
     beside it, so a tee or a bare back showed two sausages bolted to a trunk
     with a step at the armhole. Now the chest runs OUT ONTO the ball: its
     front and back are the smooth union of the barrel and the ball (one fillet
     GIRDLE_K wide: the chest into the front of the shoulder, the back over the
     blade), the trapezius comes down the neck and lands on the ball at its own
     slope (a line coming down outward touches a ball on its OUTER side: stopping
     short of the top left a notch in every shoulder; running on to where the
     slopes match exactly, 15 degrees past it, left a point like a cap sleeve), and it all ends at an ARMHOLE: a clean edge a cloth's thickness
     proud of the arm, from the point of the shoulder in down the front of it
     and under the arm, with the rim tucked under. A sleeveless shirt has its armhole there; on a tee
     or bare skin both sides are one colour with one slope, and there is no
     line. A ball is the same ball however the arm is turned, so the join
     holds from arms down to overhead; whoever is near is moved with the arm as
     well (THE FLESH GOES WITH THE ARM). */
  const GIRDLE_K = 0.075, GIRDLE_BALL = 0.95, HOLE_C = -0.08, HOLE_LOW = 1.75, HOLE_LIP = 0.0022, HOLE_TOP = Math.sqrt(GIRDLE_BALL * GIRDLE_BALL - HOLE_C * HOLE_C);   // the fillet (x vs), the ball (x R), the hole's top (x R medial of the pivot: it is OUT over the point of the shoulder), the lip
  // the armhole at body height y: {x: how far out the front runs, w: 0 (below
  // the arm) .. 1}, or null where the section is the plain one
  const _hole = { x: 0, w: 0 };
  // (GROWN BODIES: under the pivot the edge used to run on in, to the inner
  // contour of the arm and past it, then back out to the ribs below: the arm
  // showed a POINT stabbing at the chest at mid-chest height. Now it turns
  // over at the pivot and comes gently back out, so the edge of the shirt
  // hands over to the arm's own inner line without a corner.)
  // a grown one's edge, in arm half-widths out from the pivot by height over it: over the shoulder's point, down its front, and in to the armpit
  const HOLE_X = pchip([-1.75, -1.3, -0.9, -0.45, 0, 0.5, HOLE_TOP], [-0.32, -0.44, -0.38, -0.16, -0.03, 0.04, 0.08]);
  // a sleeveless top's lies in the groove between the chest and the shoulder, off the part of the arm that turns
  const HOLE_BARE = pchip([-1.75, -1.3, -0.9, -0.45, 0, 0.5, HOLE_TOP], [-0.34, -0.52, -0.64, -0.62, -0.50, -0.30, -0.02]);
  // (what a chest wears, sk: 0.5 a shirt, 0.75 a top without sleeves, 0.9 one on straps, the shoulder his own, 1 nothing)
  const sleeveless = (sk) => sk > 0.7 && sk < 0.8, bareShoulder = (sk) => sk > 0.8;
  function armhole(S, y, sk) {
    const d = (y - S.shoulderY) / S.R;
    if (d < -HOLE_LOW || d > HOLE_TOP + 0.006) return null;
    if (!S.kid) {
      _hole.x = S.AX + (sleeveless(sk) ? HOLE_BARE : HOLE_X)(d) * S.R;
      _hole.w = sm01((d + HOLE_LOW) / (HOLE_LOW - 0.35));
      return _hole;
    }
    if (d < -1.55) return null;
    _hole.x = S.AX - (d > 0 ? lerpN(0.40, HOLE_C, Math.pow(d / HOLE_TOP, 1.8)) : lerpN(0.40, 0.86, sm01(-d / 1.2))) * S.R;
    _hole.w = sm01((d + 1.55) / 0.55);
    return _hole;
  }
  // the front (side > 0) or the back of the chest at (x, y): the section, its
  // relief, and the shoulder's ball blended in. R = S.at(y) or a ring of it.
  /* THE ARM AS IT HANGS: how far it stands out in front (sd 1) or behind where
     |x| = ax, y; null past its edge. The edge of the armhole lies on this, so chest
     and arm are one surface and not a shell over a ball. */
  function armAt(S, y, ax, sd, sk) {
    const P = S.P, len = P.armUp - LIMB_TUCK, dy = y - S.shoulderY, bare = sk > 0.7, id = bare ? "armB" : "armC", sh = S[id] || (S[id] = limbShape("armUp", (bare ? "bare" : "tee") + (S.fem ? "F" : "M") + "+" + limbDef(P)));
    const t = dy < 0 ? -dy / len : 0, r = sh.at(t), T = S.R; let c = 1;
    if (dy > 0) { const h = dy / (S.ballH || (S.ballH = armK(S) * Math.max(r[0], r[1]) * len)); if (h >= 1) return null; c = Math.sqrt(1 - h * h); }
    const dx = ax - S.AX - (dy < 0 ? -dy * (P.armOutZ || 0) : 0), rx = r[0] * T * c, e = Math.abs(dx) / rx; if (e >= 1) return null;
    const z = r[1] * T * c * Math.sqrt(1 - e * e);
    return z + sd * r[2] * T * c + sh.mus(t, Math.atan2(dx, sd * z), 1) * T * c * z / Math.hypot(z, dx);
  }
  function chestZ(S, R, x, y, side, sk) {
    const xr = Math.min(1, Math.abs(x) / Math.max(1e-6, R.a)), q = Math.pow(xr, R.n), sg = side < 0 ? -1 : 1;
    const c = Math.sqrt(Math.max(0, 1 - q));                         // cos of the section's own angle
    let z = (side < 0 ? R.zb : R.zf) * Math.pow(Math.max(0, 1 - q), 1 / R.n) + sg * featZ(S, (y - S.base) / S.sp, x / Math.max(1e-6, R.a), sg * c, sk);
    const dy = y - S.shoulderY, dx = Math.abs(x) - S.AX, rb = GIRDLE_BALL * S.R + (bareShoulder(sk) ? 0.0009 : HOLE_LIP) * S.vs, K = GIRDLE_K * S.vs;
    if (dy < rb + 0.4 * K && dy > -rb - K && dx > -rb - K) {
      // (below the pivot the arm is a tube, and a trained one has the deltoid's
      // front and rear heads on it: the fillet runs a little further down and
      // stands that much further out, so the arm never comes through the edge)
      const e = dy < 0 ? (S.kid ? 0.74 : 0.62) * dy : dy, r = rb * (1 + 0.075 * (S.arm || 0) * sm01(-dy / (0.6 * S.R)));
      const d2 = r * r - e * e - dx * dx, b = (d2 > 0 ? Math.sqrt(d2) : -Math.sqrt(-d2)) - sg * R.zc;
      const h = Math.max(K - Math.abs(z - b), 0) / K;
      z = Math.max(z, b) + h * h * K / 4 * sm01((dx + rb + K) / K);
    }
    if (!S.kid) {
      const hl = armhole(S, y, sk), w = hl ? hugArm(S, Math.abs(x), y, hl.x) : 0;
      if (w > 0) { const q = armAt(S, y, Math.abs(x), sg, sk); if (q != null) { const on = q - sg * R.zc + (bareShoulder(sk) ? 0.0006 + 0.0026 * (S.arm || 0) : sleeveless(sk) ? 0.0034 + 0.0030 * (S.arm || 0) : 0.0016) * S.vs; z = lerpN(z, on < z ? z + (on - z) * foldAt(S, y) : on, w); } }
    }
    return R.zc + sg * z;
  }
  /* ROUND THE NECK. A neckline: a finger's breadth off the neck at the sides and the nape, a round U
     in front. The band of ribbing on it, and the skin inside it, lie at so much of the way to it
     (k) and so many cm past it (d), measured down the body; `up`: how far off the body. */
  const NECK_OFF = 2.0, NECK_DIP = 2.5, _np = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  function neckLine(S, f, u) {
    const id = "n" + f + "|" + u; let L = S.sheets[id]; if (L) return L;
    const P = []; let l = 0;                                      // (measured on the plain column: a hem does not go down into the notch of the throat)
    for (let i = 0; i <= 26; i++) {
      const y = i <= 10 ? S.slope(1 - i / 10) : S.slope(0) - (i - 10) * 0.75 * CM, R = S.full(y); R.tf = S.tf; R.tb = S.tb;
      const p = ringPoint(R, f, u), q = P[P.length - 1];
      if (q) { const dl = Math.hypot(p.x - q[1], p.y - q[2], p.z - q[5]); if (dl < 1e-6) continue; l += dl; }
      P.push([l, p.x, p.y, y, p.c < 0 ? -1 : 1, p.z]);
    }
    return (S.sheets[id] = P);
  }
  // which ring of the body passes through (x, y): over the shoulders they dip in front and rise behind
  function ringOf(S, x, y, side) {
    let q = y; if (y < S.slope(0) - 0.25 * S.tf) return S.full(y);
    let R = null; for (let i = 0; i < 5; i++) { R = S.full(Math.min(S.yN, q)); const e = Math.min(1, Math.abs(x) / R.a), c = Math.sqrt(1 - Math.pow(e, R.n)); q = y + (R.tw || 0) * (side > 0 ? S.tf : -S.tb) * Math.pow(c, 1.5); }
    return R;
  }
  // how far from the neck it lies on a column (cm)
  function hemAt(S, f, u) {
    const id = "h" + f + "|" + u; if (S.sheets[id] != null) return S.sheets[id];
    const pt = (L, d) => { let i = 1; const l = d * CM; while (i < L.length - 1 && L[i][0] < l) i++; const a = L[i - 1], b = L[i], t = (l - a[0]) / (b[0] - a[0]); return [Math.abs(a[1] + (b[1] - a[1]) * t), a[2] + (b[2] - a[2]) * t]; };
    const N = S.sheets.neckU || (S.sheets.neckU = { s: pt(neckLine(S, 1, 0.5), NECK_OFF), c: pt(neckLine(S, 0, 0.5), NECK_DIP) }), L = neckLine(S, f, u); let d = NECK_OFF;
    if (L[Math.min(3, L.length - 1)][4] > 0 && !((f === 1 || f === 3) && Math.abs(u - 0.5) < 1e-6)) {
      const out = (q) => q[0] * q[0] / (N.s[0] * N.s[0]) + Math.pow(Math.max(0, N.s[1] - q[1]) / (N.s[1] - N.c[1]), 2) - 1;
      let a = 0, b = 5; for (let i = 0; i < 18; i++) { d = (a + b) / 2; if (out(pt(L, d)) < 0) a = d; else b = d; }
    }
    return (S.sheets[id] = d);
  }
  const _na = [0, 0, 0], _nb = [0, 0, 0], _nc = [0, 0, 0], _nd = [0, 0, 0], _ne = [0, 0, 0];
  function neckAt(S, f, u, k, d, up, sk, o) {
    const at = (uu, dd, q) => {
      const L = neckLine(S, f, uu), l = Math.max(0, (k * hemAt(S, f, uu) + dd) * CM); let i = 1; while (i < L.length - 1 && L[i][0] < l) i++;
      const a = L[i - 1], b = L[i], t = (l - a[0]) / (b[0] - a[0]), y = a[3] + (b[3] - a[3]) * t;
      q[0] = a[1] + (b[1] - a[1]) * t; q[1] = a[2] + (b[2] - a[2]) * t; q[2] = chestZ(S, S.full(y), q[0], y, a[4], sk); return q;
    };
    const p = at(u, d, _na), a = at(u, d - 0.35, _nb), b = at(u, d + 0.35, _nc), c = at(Math.max(0, u - 0.04), d, _nd), e = at(Math.min(1, u + 0.04), d, _ne);
    const vx = a[0] - b[0], vy = a[1] - b[1], vz = a[2] - b[2], ux = e[0] - c[0], uy = e[1] - c[1], uz = e[2] - c[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    o.x = p[0] + nx * up; o.y = p[1] + ny * up; o.z = p[2] + nz * up; o.nx = nx; o.ny = ny; o.nz = nz; return o;
  }
  // how far a point near the edge of the armhole (hx) has come down onto the arm
  // the fold in front of the armpit, and the one behind it: low down the chest goes past the arm, higher up it runs into it
  const foldAt = (S, y) => lerpN(0.12, 1, sm01(((y - S.shoulderY) / S.R + 1.0) / 0.75));
  const hugArm = (S, ax, y, hx) => sm01((ax - hx + 0.42 * S.R) / (0.33 * S.R)) * sm01((y - S.shoulderY + 1.45 * S.R) / (0.55 * S.R));
  /* THE HIPS AND THE THIGHS ARE ONE GARMENT. The hips used to be a block laid over
     the tops of two tubes, and its edge was a pair of briefs drawn over every pair
     of trousers. Now the hips' own surface IS the thighs' where they overlap (the
     smooth union of a core and the two legs as they stand, limbShape), with the
     seat on it behind, and it goes in under the leg's surface along the LEG LINE,
     where the two agree in place and in shading. hipSkin carries it with the leg. */
  const _th = { x: 0, rx: 0, rz: 0, cz: 0, n: 2, t: 0 };
  function thighAt(S, y) {
    const sh = S.legSh || (S.legSh = limbShape("legUp", S.fem ? "clothF" : "clothM")), T = S.thighF, dy = y - S.hipY, R = sh.at(Math.max(0, -dy / (S.P.legUp - LIMB_TUCK))); let c = 1;
    if (dy > 0) { const h = dy / (sh.top * Math.max(R[0], R[1]) * T); if (h >= 1) return null; c = Math.sqrt(1 - h * h); }
    _th.t = -dy / (S.P.legUp - LIMB_TUCK); _th.x = S.P.hipX + (S.P.stanceZ || 0) * dy; _th.rx = R[0] * T * c; _th.rz = R[1] * T * c; _th.cz = R[2] * T; _th.n = R[3]; return _th;
  }
  // the leg line's height at |x| = ax: from the crotch up to the side of the hip, and behind along the fold under the seat
  function legLine(S, ax, side) {
    const e = cl01(ax / S.hipOut), lo = S.fem ? 9.2 : 8.4;
    return S.hipY + (side > 0 ? -lo + (lo - 0.5) * Math.pow(e, 1.5) : -lo - 0.5 + lo * sm01((e - 0.50) / 0.50)) * S.m;
  }
  // over the leg line the hips lie on the thigh, under it they are inside it (cm)
  const overLeg = (S, y, line) => lerpN(-0.26, 0.20, sm01((y - line) / (2.6 * S.m) + 0.5)) - 0.35 * sm01((line - y) / (4 * S.m));
  const BRIEF = 0.26;      // (a brief lies this much over the thigh down to its own hem, which is the leg line)
  function hipOutline(S, y, p, t, fit) { return t ? smax(p.a, t.x + t.rx + (fit ? BRIEF : overLeg(S, y, S.hipY - 0.5 * S.m)) * CM, 0.9 * CM) : p.a; }
  const HIP_X = 20, HIP_Y = 34;
  // how far out the hips stand, front or back, as a net: fit 0 trousers, 1 something close
  function hipNet(S, side, fit) {
    const id = (side > 0 ? "hf" : "hb") + fit; let G = S.sheets[id]; if (G) return G;
    const nx = HIP_X, ny = HIP_Y, w = nx + 1, y0 = S.pBot, dy = (S.pTop - y0) / ny, Z = new Float32Array(w * (ny + 1)), X = new Float32Array(w * (ny + 1)), A = new Float32Array(ny + 1), Yv = [], fr = side > 0, m = S.m, zs = S.pel(S.hipY).zb;
    for (let j = 0; j <= ny; j++) {
      const y = y0 + j * dy, p = S.pel(y), t = thighAt(S, y), a = hipOutline(S, y, p, t, fit); A[j] = a; Yv.push(y);
      for (let i = 0; i <= nx; i++) {
        const ax = a * i / nx, q = j * w + i; X[q] = ax;
        let z = section(p.a, fr ? p.zf : p.zb, p.n, ax);
        if (fr) z += mound(S.paunch, ax, y);
        else z = Math.max(z, section(0.97 * S.hipOut, zs * sm01((y - S.hipY + 12.5 * m) / (6 * m)), 2.1, ax)) + mound(S.seat, ax, y);
        if (t) {
          const e = Math.abs(ax - t.x) / t.rx, tz = (fr ? t.cz : -t.cz) + (e < 1 ? t.rz * Math.pow(1 - Math.pow(e, t.n), 1 / t.n) + (fr && !fit ? whiskers(t.t, e * e) * (1 - e * e) * S.thighF : 0) : -(e - 1) * t.rx) + (fit ? BRIEF : overLeg(S, y, legLine(S, ax, side))) * CM;
          z = smax(z, tz, ((fr ? 2.0 : 1.3) * sm01((y - S.pBot) / (5 * m)) + 0.2) * CM);
        }
        Z[q] = z;
      }
    }
    // the cloth goes across from one side to the other, and down from the seat onto the leg
    const L = S.hipY - (S.fem ? 7.4 : 6.6) * m, C = Z.slice();
    for (let j = 0; j <= ny; j++) drawAcross(Z, X, j, nx, (fr ? (fit ? 0.5 : 0.66) : fit ? 0.60 : 0.80) * sm01((Yv[j] - L) / (4.5 * m)));
    if (!fr) for (let i = 0; i <= nx; i++) drawDown(Z, Yv, i, nx, 0, ny, () => (fit ? 0.14 : 0.38));
    soften(Z, nx, ny);
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const q = j * w + i; Z[q] = lerpN(C[q], Z[q], sm01((Yv[j] - legLine(S, X[q], side) - 0.4 * m) / (3.2 * m))); }
    return (S.sheets[id] = { nx, ny, y0, dy, Z, A });
  }
  function hipA(S, y, fit) { const G = hipNet(S, 1, fit || 0), v = Math.max(0, Math.min(G.ny - 1e-4, (y - G.y0) / G.dy)), j = v | 0; return G.A[j] + (G.A[j + 1] - G.A[j]) * (v - j); }
  function hipZ(S, ax, y, side, fit) { return netAt(hipNet(S, side, fit || 0), ax / hipA(S, y, fit), y); }
  // which way the thigh's own surface faces there (the two are lit as one)
  const _tn = [0, 0, 0];
  function thighNormal(S, x, y, z) {
    const t = thighAt(S, y), T = S.thighF, len = S.P.legUp - LIMB_TUCK; if (!t) return null;
    // (read off the very corners the leg is lit by: its folds are finer than its rings, so its light is not what its outline says, and
    //  hips lit by the outline were as much as 17 degrees off it where the two meet: the hem of a pair of shorts, on every pair of trousers)
    const C = S.legCn || (S.legCn = limbCanon("legUp", S.fem ? "clothF" : "clothM", 1, limbAspect({ kind: "legUp", w: 2 * T, len }, 1), null, 0, false)), P = C.attributes.position, N = C.attributes.normal, F = C.userData.limbFace;
    let n = 0; while (F[n + 1] === 0) n++; const RV = 4 * (n + 1), rows = P.count / RV, yl = (y - S.hipY) / len; let i = 0; while (i < rows - 2 && P.getY((i + 1) * RV) > yl) i++;
    const ya = P.getY(i * RV), yb = P.getY((i + 1) * RV), v = cl01((ya - yl) / Math.max(1e-6, ya - yb)), X = (Math.abs(x) - t.x) * (x < 0 ? -1 : 1) / t.rx, Z = (z - t.cz) / t.rz, e = t.n / 2;
    // (a squarer section's corners do not lie at their own angle)
    let q = (Math.atan2(Math.sign(X) * Math.pow(Math.abs(X), e), Math.sign(Z) * Math.pow(Math.abs(Z), e)) + Math.PI / 4) / (Math.PI / 2); if (q < 0) q += 4;
    const f = Math.min(3, Math.floor(q)), u = (q - f) * n, k = Math.min(n - 1, Math.floor(u)), a = i * RV + f * (n + 1) + k, w = u - k, b = a + RV; let nx = 0, ny = 0, nz = 0;
    for (const [o, h] of [[a, (1 - v) * (1 - w)], [a + 1, (1 - v) * w], [b, v * (1 - w)], [b + 1, v * w]]) { nx += N.getX(o) * h; ny += N.getY(o) * h; nz += N.getZ(o) * h; }
    nx /= T; ny /= len; nz /= T; const l = Math.hypot(nx, ny, nz) || 1; _tn[0] = nx / l; _tn[1] = ny / l; _tn[2] = nz / l; return _tn;
  }
  function pelvisFeatZ(S, y, xn, c) {
    if (!S.kid) { const sd = c < 0 ? -1 : 1, R = S.pel(y), ax = Math.abs(xn) * R.a; return sd * (hipZ(S, ax, y, sd) - section(R.a, sd > 0 ? R.zf : R.zb, R.n, ax)); }
    if (c >= 0) return 0;
    // two rounded cheeks fading before the outer hip, and the cleft
    const ax = Math.abs(xn), pd = S.pd, pk = S.pk, bw = Math.pow(-c, 0.72);
    const vDome = S.gluteDomeY(y, ax), cheekLat = (0.34 + 0.66 * gss(ax - 0.43, 0.32)) * sm01((0.88 - ax) / 0.34);
    const cleftP = Math.exp(-Math.pow(ax / 0.11, 1.85));
    const cleftV = sm01((S.hipY + 0.095 * pk - y) / (0.075 * pk)) * sm01((y - (S.pBot - 0.012 * pk)) / (0.025 * pk));
    let dz = 0;
    dz -= S.glute * 0.075 * pd * vDome * cheekLat * (1 - 0.32 * cleftP) * bw;
    dz += 0.014 * pd * cleftP * cleftV * bw;
    return dz;
  }
  // how much wider than the hips' own section he is at y (the thighs), at xn of the way out
  function pelvisFeatX(S, y, xn) { return S.kid ? 0 : xn * Math.max(0, hipA(S, y) - S.pel(y).a); }
  /* One point of a section: face 0 front (u -x -> +x), 1 +x side (front ->
     back), 2 back (+x -> -x), 3 -x side (back -> front) — BoxGeometry's own u
     directions. u is uniform across the face's PLANAR projection. */
  const _rp = { x: 0, y: 0, z: 0, c: 0, xn: 0 };
  function ringPoint(R, f, u) {
    const e = 2 / R.n, q = Math.pow(SQH, e);
    let s, c;
    if (f === 0 || f === 2) {
      const xr = (f === 0 ? 2 * u - 1 : 1 - 2 * u) * q;          // x / a
      s = Math.sign(xr) * Math.pow(Math.abs(xr), 1 / e);
      c = Math.sqrt(Math.max(0, 1 - s * s)) * (f === 0 ? 1 : -1);
    } else {
      const zt = R.zf * q, zm = -R.zb * q;
      const z = f === 1 ? zt + (zm - zt) * u : zm + (zt - zm) * u;
      c = z >= 0 ? Math.pow(z / R.zf, 1 / e) : -Math.pow(-z / R.zb, 1 / e);
      s = Math.sqrt(Math.max(0, 1 - c * c)) * (f === 1 ? 1 : -1);
    }
    const x = R.a * Math.sign(s) * Math.pow(Math.abs(s), e);
    _rp.x = x; _rp.xn = R.a > 1e-6 ? x / R.a : 0; _rp.c = c;
    _rp.z = R.zc + (c >= 0 ? R.zf : R.zb) * Math.sign(c) * Math.pow(Math.abs(c), e);
    // (R.vx: a tilt laid out ACROSS the body instead of by front-ness — a V
    // from the side down to the front centre, a shallow bowl behind: the
    // pelvis's hem along the groin and under the seat)
    if (R.vx) {
      const ax = Math.min(1, Math.abs(_rp.xn) / R.vx);
      // (behind: an arc under EACH cheek, lifting at the cleft and at the hip — a seat is two)
      const fold = (1 - ax * ax * ax * ax) * (0.62 + 0.38 * (1 - Math.pow(1 - Math.min(1, ax / 0.5), 2)));
      _rp.y = R.y + (R.tw || 0) * (c > 0 ? -(R.tf || 0) * Math.pow(1 - ax, 1.25) : (R.tb || 0) * fold);
    } else _rp.y = R.y + (R.tw || 0) * (c > 0 ? -(R.tf || 0) * Math.pow(c, 1.5) : (R.tb || 0) * Math.pow(-c, 1.5));
    return _rp;
  }
  // Ring heights for [y0, y1] spaced by ARC LENGTH through the shape (width,
  // depth and relief), so the shoulders and the chest get the rings.
  function sampleYs(ringAt, reliefAt, y0, y1, count) {
    const N = 96, cum = [0], ys = [y0];
    let pr = ringAt(y0), pf = reliefAt ? reliefAt(y0) : 0, acc = 0;
    for (let i = 1; i <= N; i++) {
      const y = y0 + (y1 - y0) * i / N, r = ringAt(y), fz = reliefAt ? reliefAt(y) : 0;
      acc += Math.sqrt((y - ys[i - 1]) * (y - ys[i - 1]) + (r.a - pr.a) * (r.a - pr.a) +
        0.5 * ((r.zf - pr.zf) * (r.zf - pr.zf) + (r.zb - pr.zb) * (r.zb - pr.zb)) + 4 * (fz - pf) * (fz - pf));
      cum.push(acc); ys.push(y); pr = r; pf = fz;
    }
    const out = [];
    let j = 0;
    for (let i = 0; i <= count; i++) {
      const target = acc * i / count;
      while (j < N - 1 && cum[j + 1] < target) j++;
      const t = cum[j + 1] > cum[j] ? (target - cum[j]) / (cum[j + 1] - cum[j]) : 0;
      out.push(ys[j] + (ys[j + 1] - ys[j]) * Math.min(1, Math.max(0, t)));
    }
    return out;
  }
  const TORSO_COLS = {
    even: {},
    front: [0, 0.09, 0.18, 0.26, 0.325, 0.38, 0.43, 0.47, 0.5, 0.53, 0.57, 0.62, 0.675, 0.74, 0.82, 0.91, 1],
    back: [0, 0.10, 0.20, 0.29, 0.36, 0.42, 0.465, 0.5, 0.535, 0.58, 0.64, 0.71, 0.80, 0.90, 1],
    side: [0, 0.2, 0.4, 0.6, 0.8, 1],
    round: [0, 0.05, 0.12, 0.21, 0.33, 0.5, 0.67, 0.79, 0.88, 0.95, 1],      // (a brief's: its hem goes round the outside of the thigh)
  };
  const TORSO_COUNTS = {   // [near, far] rings
    chest: [32, 10], chestTop: [22, 8], waist: [10, 4], pelvis: [22, 7], jacket: [20, 10], band: [3, 2], vest: [12, 6],
  };
  const JACKET_HUG = 0.003;    // the least a jacket stands off the body (model units): under the 4 mm cloth tolerance, clear of a z-fight
  // x of the arm's INNER surface at body height y: below the shoulder pivot
  // the pivot at AX, tilted in by the idle carry (walk/run keep it), the
  // upper loft's fullest section (0.99 R), 1.25x the drop for a swung arm
  // reaching the same height from further down its length; above it the
  // loft's top dome (~0.81 R high), which a swing turns about the pivot.
  /* THE SHOULDER OF A JACKET. The pad and the sleeve head were spheres round
     the arm's pivot, a pad's thickness bigger than the arm's top dome — a
     BALL as tall above the pivot as it was wide (1.1 arm radii), so its top
     stood 6 cm (model) above the neck base and every suit wore two inflated
     balloons. Worse, the shell's rings in that band were widened to the
     ball's width ALL THE WAY UP TO THE NECK (partRings), so the shell's top
     ring and the stand collar on it were as wide as the shoulders: the flat
     plank across the back with the neck poking out of the middle.
     Now ONE tailored shoulder shape, about the same pivot, serves the pad (on
     the shell), the armhole and the sleeve head (on the arm):
       - a superellipsoid, squared in the front view (SH_N) so the top runs
         out level and turns down at a crisp shoulder point;
       - its TOP is only a cloth layer and a thin pad over the arm's own dome
         (~0.81 R), its SIDE and depth a cloth layer over the arm (R) —
         structure, not bulk;
       - the shell above it is a ROOF (jacketShoulderRings) from the pad top
         in to the collar, rising a little to the neck, and the collar stands
         against the neck.
     The section across a swing (y-z) is no longer a circle, so a swung or
     raised arm turns its sleeve head a little out through the pad: the
     cloth bunching at a lifted shoulder, the same cloth on both. */
  const SH_N = 2.6;                     // front-view squareness of the shoulder (2 = round)
  const PAD_GROW = 0.003;               // the shell's pad stands this far (x vs) outside the sleeve head
  const ROOF_RISE = 0.048;              // the shoulder line rises this much (x vs) from the sleeve head to the neck
  const SH_SLOPE = 0.34;                // ...and falls this much per unit out over the sleeve head (the arm's dome still clears)
  const SH_TOP_N = 1.6;                 // the section across the top of the shoulders (2 = ellipse, lower = a lens)
  // semi-axes of the shoulder about the arm pivot, `g` (x vs) further out:
  // g = 0 the sleeve head, PAD_GROW the shell's pad
  function shAxes(S, g) {
    const R = S.R, v = S.vs, c = g * v;
    // (out: the arm is 0.86 R across since the anatomy pass, R deep: a sleeve
    // head cut to R across stood a centimetre into the ribs on a seated body)
    return { out: 0.915 * R + 0.005 * v + c, up: 0.93 * R + 0.006 * v + c, dz: 0.945 * R + 0.004 * v + c, down: 0.95 * R + 0.004 * v + c };      // (it was a ball standing on the arm)
  }
  // the shape's level set (1 on the surface; homogeneous of degree 2, so a
  // point p projects onto the surface along its ray as p / sqrt(F))
  function shF(A, dx, dy, z) {
    if (dx > 0) dy += SH_SLOPE * dx;     // the shoulder line runs on DOWN over the sleeve head
    const ay = dy >= 0 ? A.up : A.down;
    return Math.pow(Math.pow(Math.abs(dx) / A.out, SH_N) + Math.pow(Math.abs(dy) / ay, SH_N), 2 / SH_N) + (z / A.dz) * (z / A.dz);
  }
  const PAD_LO = -0.15;                 // the pad's underside, as a share of its down axis below the pivot
  function jacketPad(S, x, y, z, out) {
    const A = shAxes(S, PAD_GROW), dy = y - S.shoulderY;
    if (dy < PAD_LO * A.down) return false;
    const dx = Math.abs(x) - S.AX, F = shF(A, dx, dy, z);
    if (F >= 1 || F < 1e-9) return false;
    // medial of the pivot the pad merges into the roof: a vertex there is
    // never pushed toward the neck (it would go in through the body)
    if (dx < -0.3 * A.out && dy < 0.6 * A.up) return false;
    const k = 1 / Math.sqrt(F);
    out[0] = Math.sign(x || 1) * (S.AX + dx * k); out[1] = S.shoulderY + dy * k; out[2] = z * k;
    return true;
  }
  /* THE TOP OF THE JACKET, from the pad's underside to the collar, top
     first: the pad band (rings as wide as the shoulder shape at their own
     height) and then the ROOF — the shoulder seam's line from the pad top
     over the pivot in to the neck point, rising ROOF_RISE, steepening only
     near the neck (a real shoulder seam curves up into the collar). The
     roof's depth goes from the shell's own at the pad top to a collar's
     clearance round the neck; partRings drops the column's rings above the
     band's bottom and the stand collar goes on top of the last ring. */
  /* HOW HIGH THE TOP MAY GO: the roof's rise and the stand collar share the
     room between the pad top and the head's pivot (an adult has ~6 cm, a
     child's head sits down on its shoulders and has ~1); a body without the
     room wears a level shoulder line and a lower collar, never a collar up
     through its jaw. */
  function jacketTop(S) {
    const yTop = S.shoulderY + shAxes(S, PAD_GROW).up, room = Math.max(0, S.pivotY - yTop - 0.006 * S.vs);
    const collar = Math.min(0.02 * S.vs, Math.max(0.008 * S.vs, 0.4 * room));
    // (at least up to the neck's own root: the trapezius is under this roof)
    return { rise: Math.max(0, Math.min(Math.max(ROOF_RISE * S.vs, S.yN + 0.010 * S.vs - yTop), room - collar)), collar };
  }
  function jacketShoulderRings(S, ringAt, far) {
    const A = shAxes(S, PAD_GROW), yP = S.shoulderY, yTop = yP + A.up;
    // the collar seam clears the shirt's collar (its band is the neck + 2.2 cm,
    // flaring 7% at its foot) and, behind, the body's own nape (the column's
    // back is held behind the buried neck: torsoSpec THE NECK IS CARRIED BY THE BACK)
    const nk = S.at(S.yTop);
    const xN = S.nRx + 0.016 * S.vs, zN = S.nRz + 0.016 * S.vs, zbN = Math.max(zN, nk.zb + 0.010 * S.vs);
    const yNk = yTop + jacketTop(S).rise;
    // the shirt collar's band (partRings "collar": neck + 2.2 cm, x1.07 at its
    // foot 5 cm under the neck ring, x0.99 at its top): no ring cuts into it
    const cRx = S.nRx + 0.008 * S.vs, cRz = S.nRz + 0.008 * S.vs, cl = 0.006 * S.vs;
    const clearCollar = function (r) {
      const t = cl01((r.y - (S.yN - 0.05 * S.vs)) / (0.088 * S.vs)), k = r.y > S.yN + 0.045 * S.vs ? 0 : 1.07 - 0.08 * t;
      if (!k) return;
      r.a = Math.max(r.a, cRx * k + cl);
      r.zf = Math.max(r.zf, S.nZc + cRz * k + cl - r.zc);
      r.zb = Math.max(r.zb, r.zc - S.nZc + cRz * k + cl);
    };
    const xIn = S.AX - 0.28 * S.R;         // just over the sleeve head's medial edge (CAP_IN)
    // THE BAND: level sections across the shoulders (no neck tilt), only out
    // to xIn — lateral of that the shell is the armhole (cut) or the pad
    // (jacketPad puts the vertices on the shape). A ring as wide as the
    // whole shoulder is a superellipse that bulges its front and back out
    // over the arm: the slab with a shelf under it that every jacket wore.
    // Front and back ROLL OVER onto the top of the shoulder (the section
    // through a shoulder is round fore and aft; only the front view is square).
    const band = [];
    for (const f of (far ? [1, 0.75, 0.4, 0, PAD_LO] : [1, 0.95, 0.88, 0.78, 0.66, 0.52, 0.35, 0.15, -0.05, PAD_LO])) {
      const dy = f >= 0 ? f * A.up : f * A.down, y = yP + dy;
      const r = ringAt(y);
      r.y = y;
      r.a = Math.min(Math.max(r.a, xIn), Math.max(xIn, S.at(yP - 1.2 * S.R).a + 0.03 * S.vs));      // (the body's own shoulder runs out over the arm; the shell's is the sleeve's)
      r.tw = 0;
      const q = Math.max(0, dy) / A.up, m = 0.5 + 0.5 * Math.sqrt(1 - q * q);
      r.zf *= m; r.zb = Math.max(r.zb * m, nk.zb + 0.014 * S.vs);   // (never in through the nape)
      clearCollar(r);
      // seen from above a shoulder is deep at the neck and thin at its point:
      // the top sections turn from a box toward a lens (jacketFit still holds
      // every vertex off the body)
      r.n = r.n + (SH_TOP_N - r.n) * sm01(q);
      band.push(r);
    }
    // THE ROOF: from the band's top in to the collar, rising to the neck
    const ref = band[0], out = [];
    for (const s of (far ? [1, 0.6, 0.25] : [1, 0.85, 0.7, 0.55, 0.4, 0.25, 0.12])) {
      const y = yTop + (yNk - yTop) * Math.pow(s, 1.15);
      const r = ringAt(Math.min(y, S.yTop));
      r.y = y;
      r.a = xIn - (xIn - xN) * s;
      r.zf = ref.zf + (zN - ref.zf) * s; r.zb = ref.zb + (zbN - ref.zb) * s;
      r.zc = ref.zc + (nk.zc - ref.zc) * s;
      // the neck ring's tilt (front down to the collarbone notch, back up the
      // nape) belongs to the collar, not to the whole width of the shoulders
      r.tw = s * s;
      // (the roof already rises to the neck: the nape's own rise on top of it
      // put the back of the collar into the back of the head)
      r.tb = (r.tb || 0) * 0.4;
      r.n = SH_TOP_N + (2 - SH_TOP_N) * s * s;                   // the lens of the shoulders, round at the collar
      clearCollar(r);
      out.push(r);
    }
    return out.concat(band);
  }
  // the inner side of the hanging arm at height y (a grown one's hangs away from him from the armpit down)
  function jacketArmIn(S) {
    const tilt = Math.min(0, S.P.armOutZ || 0) - 0.02, R = S.R, pad = 0.004 * S.vs, lo = PAD_LO * shAxes(S, PAD_GROW).down, away = S.AX - 0.36 * R;
    return function (y) {
      const h = y - S.shoulderY;
      if (h >= lo) return Infinity;                    // the pad (jacketPad) owns it
      if (h <= 0) return S.kid ? S.AX - 0.88 * R + 1.25 * tilt * -h - pad : Math.min(away, S.AX - 0.88 * R - 0.145 * h) - pad;      // (the arm is 0.86 R across)
      // (an arm held out — armour pushes it, ch.armWear — tips the dome in)
      const q = h / R;
      return q >= 1 ? Infinity : S.AX - 0.88 * R * Math.sqrt(1 - q * q) - 0.35 * h - pad;
    };
  }
  /* The last word on a jacket VERTEX, at its own (lifted) height. A ring is
     one superellipse, so a ring held to the hug at the flank but a full
     offset deeper front and back bulges at its flank CORNERS (1 cm on a
     child's waist) — right where a hanging arm is. So, per vertex:
       1. within an arm's depth of the flank, no further out than the body +
          hug, or the arm's inner line (armIn), whichever is further;
       2. at least the hug off the body (column and pelvis sections, with the
          body's relief), pushed straight out from the section centre if not —
          a lifted front or a squarer body ring above can bring a vertex onto
          the body, and a coplanar patch there z-fights. */
  /* …and the ring itself is rounded first (lower n) until its flank, out to
     about an arm's depth, stays within `gap` of the body without touching it,
     so the per-vertex cap is only a last trim. */
  const _flank = new Float64Array(34);
  // (how far out a round of roundness n is, at seventeenths of its depth: front and back and every ring ask the same)
  const ROUNDS = new Map();
  function roundAt(n) {
    let T = ROUNDS.get(n);
    if (!T) { if (ROUNDS.size > 4000) ROUNDS.clear(); T = new Float64Array(17); for (let k = 1; k <= 16; k++) T[k] = Math.pow(1 - Math.pow(k / 17, n), 1 / n); ROUNDS.set(n, T); }
    return T;
  }
  function jacketFlankN(S, y, r, gap) {
    const t = S.at(y), p = (y >= S.pBot && y <= S.pTop + 0.03) ? S.pel(Math.min(y, S.pTop)) : null;
    const sx = (a, zz, n, z) => (z >= zz ? 0 : a * Math.pow(1 - Math.pow(z / zz, n), 1 / n));
    // (the seat: the glutes stand out of the pelvis section, pelvisFeatZ)
    const seat = p ? (S.gluteBack ? S.gluteBack(y) : S.glute * 0.16 * S.pd * gss(y - (S.hipY - 0.015 * S.pk), 0.055 * S.pk)) : 0;
    const body = (z, fr) => Math.max(sx(t.a, fr ? t.zf : t.zb, t.n, z), p ? sx(p.a, fr ? p.zf : p.zb + seat, p.n, z) : 0);
    const zArm = 1.3 * S.R, B = _flank;                            // (the body there is the same for every roundness tried: asked once)
    for (let fr = 0; fr < 2; fr++) for (let k = 1; k <= 16; k++) B[fr * 17 + k] = body((fr ? r.zf : r.zb) * k / 17, fr);
    let best = r.n, bestBad = Infinity;
    for (let n = r.n; n >= 1.5; n -= 0.05) {
      let bad = 0, ok = true;
      const out = roundAt(n);
      for (let fr = 0; fr < 2 && ok; fr++) {
        const zz = fr ? r.zf : r.zb;
        for (let k = 1; k <= 16; k++) {
          const z = zz * k / 17, xs = r.a * out[k], xb = B[fr * 17 + k];
          if (xb > 0 && xs < xb + 0.7 * JACKET_HUG) { ok = false; break; }   // would touch the body: z-fight
          if (z <= zArm) bad = Math.max(bad, xs - xb - gap);
        }
      }
      if (!ok) break;                                          // rounder only gets closer
      if (bad < bestBad) { bestBad = bad; best = n; }
      if (bad <= 0) break;
    }
    return best;
  }
  const _jc = [0, 0], _jp = [0, 0, 0];
  // twice the hug under the shoulder flare: the surfaces there slope steeply,
  // so a horizontal gap is a much thinner one along the normal
  // (at the belt the hips turn under it with every step: a coat 3 mm off them there let the trousers look through at the side)
  function jacketHug(S, y) { return y > S.shoulderY - 1.3 * S.R ? 2 * JACKET_HUG : JACKET_HUG + 0.013 * S.vs * sm01((S.pTop + 0.09 - y) / 0.07); }
  function jacketFit(S, y, out, armIn) {
    const k = (y - S.base) / S.sp, m = jacketHug(S, y);
    const secs = [S.at(y)];
    if (y >= S.pBot && y <= S.pTop) secs.push(S.pel(y));
    const zv = out[1];
    // the arms hang between the thigh tops (below them the thighs set the hem)
    // and the shoulder flare (where the body itself meets the arm)
    if (Math.abs(zv) < S.R && y > S.hipY + 0.25 * S.P.legW && y < S.shoulderY - 1.3 * S.R) {
      let xb = 0;
      for (const R of secs) {
        const zz = zv - R.zc >= 0 ? R.zf : R.zb, q = Math.abs(zv - R.zc) / zz;
        if (q < 1) xb = Math.max(xb, R.a * Math.pow(1 - Math.pow(q, R.n), 1 / R.n));
      }
      // the arm is round: off its axis its inner face stands further out
      const round = S.R - Math.sqrt(Math.max(0, S.R * S.R - zv * zv));
      const cap = Math.max(xb + 1.3 * m, armIn(y) + 0.6 * round);
      if (Math.abs(out[0]) > cap) out[0] = Math.sign(out[0]) * cap;
    }
    for (let pass = 0; pass < 2; pass++) for (const R of secs) {
      const hip = R === secs[0] ? 0 : pelvisFeatX(S, y, Math.max(-1, Math.min(1, out[0] / R.a)), Math.max(-1, Math.min(1, out[1] / R.zb))), x = out[0] - hip, zr = out[1] - R.zc;      // (her hips are rounder behind than their outline)
      const zz = zr >= 0 ? R.zf : R.zb;
      const cz = Math.max(-1, Math.min(1, zr / zz));
      const zb = zr - (R === secs[0] ? featZ(S, k, x / R.a, cz) : pelvisFeatZ(S, y, x / R.a, cz));   // the body's own relief at this spot (the pelvis: its seat)
      const F = Math.pow(Math.abs(x) / R.a, R.n) + Math.pow(Math.abs(zb) / zz, R.n);
      const rho = Math.pow(F, 1 / R.n), rad = Math.hypot(x, zb);
      const need = 1 + m / Math.max(rad, 1e-4);
      if (rho < need) { const s = need / Math.max(rho, 1e-4); out[0] = x * s + hip; out[1] = R.zc + zb * s + (zr - zb); }
    }
  }
  /* The rings of a part, TOP first, each a section record plus the relief
     function the surface wears. Shells (jacket / band / vest) are the column
     inflated off the body: the section is widened by `off`, never tucks in
     below the pelvis or (a jacket) below a straight drape from the chest, and
     the shoulder top rises by the same offset. */
  function partRings(spec, lod) {
    const S = spec.S, far = lod >= 2 ? 1 : 0, part = spec.part;
    const rings = [];
    if (part === "pelvis") {
      let ys;
      // a grown one's go down inside the thighs, where they can follow them (hipSkin); without that, only a short way
      if (!S.kid) ys = far ? [-4.4, -1.4, 1.8, 5.2, 8.6].map((c) => S.hipY + c * S.m).concat(S.pTop)
        : Array.from({ length: hipsFollow() ? 22 : 15 }, (_, i, y0 = hipsFollow() ? S.pBot : S.hipY - 4.6 * S.m) => lerpN(y0, S.pTop, i / (hipsFollow() ? 21 : 14)));
      // Strictly monotonic vertical rings from pBot to pTop for silky-smooth glute curves
      else ys = sampleYs(S.pel, null, S.pBot, S.pTop, TORSO_COUNTS.pelvis[far]).concat(S.pelYs).sort((a, b) => a - b);
      if (S.kid) {
        ys = ys.filter((y, i) => i === 0 || y - ys[i - 1] > 0.003 * S.pk || S.pelYs.indexOf(y) >= 0);
        ys = ys.filter((y, i) => i === ys.length - 1 || ys[i + 1] - y > 0.003 * S.pk || S.pelYs.indexOf(y) >= 0);
      }
      const up = spec.brief && !S.kid ? (far ? [0, 0.35, 0.7, 1] : [-1, 0, 0.03].concat(Array.from({ length: 15 }, (_, i) => 0.03 + 0.97 * (i + 1) / 15))) : null;
      if (up) ys = up.map((q) => lerpN(S.hipY - 5 * S.m, S.pTop, Math.max(0, q)));
      for (let i = ys.length - 1; i >= 0; i--) {
        const r = S.pel(ys[i]); r.k = -1; if (up) r.q = up[i];
        r.tf = 0; r.tb = 0; r.vx = 0;
        rings.push(r);
      }
      // Follow the lower waist's own tangent right into the tuck so pTop's
      // normal never tilts upward into a bright horizontal seam band.
      const wUp = S.at(S.pTop + 0.006 * S.vs);
      const t = S.pel(S.pTop);
      rings.unshift({
        y: S.pTop + 0.006 * S.vs,
        a: Math.min(t.a, wUp.a) - 0.0008 * S.vs,
        zf: Math.min(t.zf, wUp.zf) - 0.0008 * S.vs,
        zb: Math.min(t.zb, wUp.zb) - 0.0008 * S.vs,
        zc: 0, n: t.n, tw: 0, k: -1,
      });
      return rings;
    }
    if (part === "collar") {
      // A ring of the collar is never PROUD of the chest it stands in: where it
      // sits below the neck root its front (which dips tf with the notch) is
      // held just inside the body's own front there. The flare was typed off
      // the neck alone and stood out of a real chest as a lip under the throat.
      const tuck = function (r) {
        if (r.y >= S.yN) return r;
        const b = S.at(Math.max(S.yBot, r.y - S.tf));
        // Keep the lower edge of the skin fillet under the shirt at
        // the nape. A flared rim here draws a second patch below the collar.
        if (spec.bare) r.zb = Math.min(r.zb, S.nRz + 0.004 * S.vs);
        r.zf = Math.min(r.zf, Math.max(S.nRz, b.zc + b.zf - S.nZc - 0.003 * S.vs));
        return r;
      };
      if (spec.bare && !S.kid) {
        // skin from the neck out over the shoulders, and on in under the edge of what he wears
        const c = S.at(S.yN), n = (nk, nd, up, v) => ({ y: S.yN, a: c.a, zf: c.zf, zb: c.zb, zc: c.zc, n: 2, tw: 0, k: 2, nk, nd, up, v }), top = (y, m, v) => ({ y, a: (S.nRx + 0.0012) * m, zf: (S.nRz + 0.0012) * m, zb: (S.nRz + 0.0012) * m, zc: S.nZc, n: 2, tw: 1, tf: S.tf, tb: S.tb, k: 2, v });
        return far ? [top(S.yN + 0.022 * S.vs, 0.95, 1), n(0.25, 0, 0.0040, 0.7), n(1, 0, 0, 0.3), n(1, 1.6, -0.008, 0)]
          : [top(S.yN + 0.024 * S.vs, 0.95, 1), top(S.yN + 0.013 * S.vs, 1, 0.9), n(0.17, 0, 0.0048, 0.8), n(0.47, 0, 0.0016, 0.65), n(0.73, 0, 0.0003, 0.5), n(1, 0, 0, 0.35), n(1, 0.7, -0.003, 0.2), n(1, 1.6, -0.008, 0)];
      }
      if (spec.bare) {                 // no garment: the neck FLARES into the trapezius (a fillet, tucked under the neck)
        // (it goes down INSIDE the shirt's neckline — THE NECKLINE, below — or
        // on a bare chest under the chest's own top ring)
        const mk = (y, add, m, v, fr) => ({ y, a: (S.nRx + add) * m, zf: (S.nRz + (fr != null ? fr : add)) * m, zb: (S.nRz + add) * m, zc: S.nZc, n: 2, tw: 1, tf: S.tf, tb: S.tb, k: 2, v });
        const r = [mk(S.yN + 0.022 * S.vs, 0, 0.95, 1), mk(S.yN + 0.006 * S.vs, 0.005 * S.vs, 1, 0.6), mk(S.yN - 0.006 * S.vs, 0.013 * S.vs, 1, 0.3, 0.010 * S.vs), mk(S.yN - 0.032 * S.vs, 0.021 * S.vs, 1, 0, 0.004 * S.vs)];
        return far ? [r[0], r[2], r[3]] : r;
      }
      const off = (S.kid ? 0.008 : S.fem ? 0.0122 : 0.0108) * S.vs, rx = S.nRx + off, rz = S.nRz + off, h = 0.027 * S.vs;      // (a grown neck is broader behind the ear than the oval: 3 mm clear of it there)
      const mk = (y, m, v, dtf) => tuck({ y, a: rx * m, zf: rz * m, zb: rz * m, zc: S.nZc, n: 2, tw: 1, tf: S.tf + (dtf || 0), tb: S.tb, k: 2, v });
      const r = [mk(S.yN + h, 0.99, 1, 0.012 * S.vs), mk(S.yN + 0.5 * h, 1.0, 0.62, 0.006 * S.vs), mk(S.yN - 0.012 * S.vs, 1.02, 0.25), mk(S.yN - 0.05 * S.vs, 1.07, 0)];
      return far ? [r[0], r[2], r[3]] : r;
    }
    const shell = part === "jacket" || part === "band" || part === "vest";
    // The torso / waist mesh only tucks a short collar into the top of the
    // pelvis above the hip-follow morph zone: extending it down to S.yBot
    // (~12 cm below the waistband, through the glutes) made the rigid lower
    // shirt pop out through the buttocks whenever pelvisFollowMorphs or
    // counter-rotating pelvis yaw animated a run stride.
    const yTuck = Math.max(S.yBot, S.pTop - 0.022 * S.vs);
    let y0, y1, n;
    /* A SHIRT WORN OUT. Every loose shirt was a tucked one with a second piece of cloth
       hung round the belt: a seam at the waist and a little skirt under it. A shirt
       that hangs out IS longer (spec.hem: how far under the waistband): the same cloth
       from the shoulder down over the hips, straight from the chest. */
    const loose = spec.hem > 0 && (part === "waist" || part === "chest" && !(S.chestBot > S.base + 0.001)), hangs = spec.hem > 0 && (loose || part === "chest");
    const hangR = hangs ? S.at(S.base + (S.adultF ? 0.56 : 0.62) * S.sp) : null, hangK = S.adultF ? 0.90 : 0.955, hangIn = hangs ? jacketArmIn(S) : null;
    // (and it does not go in at the waist with him: its side hangs partly on the line from the ribs to the hip)
    const ribs = hangs && !S.kid ? S.full(S.base + 0.82 * S.sp) : null, hipSide = ribs ? { y: S.hipY + 3 * S.m, a: S.hipA(S.hipY + 3 * S.m) + 1.4 * S.m } : null, slack = ribs ? lerpN(0.46, 0.34, S.mus) : 0;
    if (part === "chest") { y0 = S.chestBot > S.base + 0.001 ? S.chestBot : yTuck; y1 = S.yTop; n = TORSO_COUNTS[S.chestBot > S.base + 0.001 ? "chestTop" : "chest"][far]; }
    else if (part === "waist") { y0 = Math.min(yTuck, S.chestBot - 0.02 * S.vs); y1 = S.chestBot + WAIST_TUCK; n = TORSO_COUNTS.waist[far]; }
    else { y0 = spec.y0; y1 = Math.min(spec.y1, S.yTop); n = TORSO_COUNTS[part][far]; }
    if (loose) y0 = S.pTop - spec.hem;
    const off = shell ? spec.off : 0;
    /* THE JACKET COVERS THE SEAT. A suit jacket hangs to about the bottom of
       the seat; the shell stopped at the hip joint at the back and was swept
       up to the WAIST at the front (so a seated thigh could not pass through
       it), and what the camera saw below was a skirt PAINTED onto the pelvis
       — a jacket-coloured pair of briefs over the trousers. Now the shell
       itself hangs to the seat all round, straight down from the hips (the
       drape below), open at the front between the quarters (the paint's
       cut), and only a SEATED body (spec.seated: jacketPosture swaps it)
       wears the old swept front. */
    if (part === "jacket") y0 = spec.short ? S.pTop - 0.085 * S.vs : Math.min(y0, S.hipY - 0.085 * S.pk);      // (short: over a skirt it ends on the hip bone)
    const drapeR = part === "jacket" ? S.at(S.base + 0.60 * S.sp) : null;
    const fitted = part === "jacket" && spec.off < 0.028, drapeK = part === "jacket" ? (fitted ? (S.adultF ? 0.76 : 0.85) : S.adultF ? 0.95 : 0.96) : 0;      // (a tailored one goes in at the waist)
    const armIn = part === "jacket" ? jacketArmIn(S) : null;
    const ringAt = function (y) {
      const r = part === "chest" ? S.full(y) : S.at(y);
      r.tf = S.tf; r.tb = S.tb; r.k = (y - S.base) / S.sp;
      if (part === "jacket" && y >= S.pTop + 0.03 && y < S.pTop + 0.15) { const p = S.pel(S.pTop), w = sm01((S.pTop + 0.15 - y) / 0.12); r.a = Math.max(r.a, lerpN(r.a, p.a, w)); r.zf = Math.max(r.zf, lerpN(r.zf, p.zf, w)); r.zb = Math.max(r.zb, lerpN(r.zb, p.zb, w)); }      // (it goes out over the hips from the waist down; it stepped out over them at the belt)
      if (shell && y < S.pTop + 0.03) {                         // never inside the pelvis (nor, a jacket, its seat)
        const p = S.pel(Math.max(S.pBot, Math.min(y, S.pTop)));
        const seat = part === "jacket" ? (S.gluteBack ? S.gluteBack(y) : S.glute * 0.16 * S.pd * gss(y - (S.hipY - 0.015 * S.pk), 0.055 * S.pk)) : 0;
        r.a = Math.max(r.a, p.a); r.zf = Math.max(r.zf, p.zf); r.zb = Math.max(r.zb, p.zb + seat);
        if (part === "jacket" && y < S.hipY + 0.03) { const q = S.pel(S.hipY + 0.03); r.a = Math.max(r.a, q.a); r.zf = Math.max(r.zf, q.zf); r.zb = Math.max(r.zb, q.zb + (S.gluteBack ? S.gluteBack(S.hipY + 0.03) : 0)); }      // (and falls from there: it does not go in again under the seat)
        if (spec.short) { const w = 0.012 * S.vs * sm01((S.pTop + 0.03 - y) / 0.05); r.a += w; r.zf += w; r.zb += w; }
      }
      const aHere = r.a;
      if (shell) {
        if (drapeR && y < drapeR.y) { r.a = Math.max(r.a, drapeR.a * drapeK); r.zf = Math.max(r.zf, drapeR.zf * drapeK); r.zb = Math.max(r.zb, drapeR.zb * drapeK); }
        if (spec.flat) { r.n = Math.max(r.n, spec.flat); }
        r.a += off; r.zf += off; r.zb += part === "jacket" ? off * (1 - 0.42 * sm01((r.k - 0.45) / 0.25)) : off;      // (over the shoulder blades it lies closer: it was a hump)
        // THE JACKET HANGS INSIDE THE ARMS: the sleeves are painted on the arm
        // lofts, so the shell's flank stops short of the arm's inner surface
        // (the idle carry tilts the arm in; a swing only moves it in z), never
        // closer to the body than JACKET_HUG (a coplanar shell would z-fight).
        if (armIn) {                                            // (+ per vertex: jacketFit)
          const aFree = r.a;
          r.a = Math.max(aHere + jacketHug(S, y), Math.min(r.a, armIn(y)));
          if (r.a < aFree - 1e-6) r.n = jacketFlankN(S, y, r, r.a - aHere);
          // (over the shoulder the section is jacketShoulderRings')
        }
        /* AND OVER THE THIGHS. The section is one oval round both legs, and a
           leg is round on its own side of the middle: its front outer quarter
           stood out through the oval, so the hem of every jacket in the city
           ended in steps, cloth and trouser by turns. Square the oval until
           each thigh is inside it. */
        if (part === "jacket" && !spec.seated && y < S.hipY + 0.15 * S.pk) {
          const w = sm01((S.hipY + 0.15 * S.pk - y) / (0.10 * S.pk)), R = S.thighF + 0.014, h = S.P.hipX;
          r.zf = Math.max(r.zf, lerpN(r.zf, R + 0.004, w)); r.a = Math.max(r.a, lerpN(r.a, S.thighOut + 0.010, w));
          for (const g of [0.35, 0.6, 0.9]) { const x = (h + Math.sin(g) * R) / Math.max(r.a, h + R * 0.96), z = Math.cos(g) * R / r.zf; let k = r.n; while (k < 7 && Math.pow(x, k) + Math.pow(z, k) > 1) k += 0.15; r.n = lerpN(r.n, k, w); }
        }
        // the shoulder top rises with the shell (a jacket's rise eases in: a
        // step in ring height would stretch one band across the shoulder cap)
        if (part === "jacket") r.y += off * 0.9 * sm01((r.k - 0.9) / 0.2);
        else if (r.k > 1) r.y += off * 0.9;
      }
      if (hangs && y < (ribs || hangR).y) {
        const w = sm01((hangR.y - y) / (0.10 * S.sp)), a0 = r.a, low = y < S.pTop + 0.03, p = low ? S.pel(Math.max(S.pBot, Math.min(y, S.pTop))) : null, seat = low && S.gluteBack ? S.gluteBack(y) : 0;
        if (p) { r.a = Math.max(r.a, p.a); r.zf = Math.max(r.zf, p.zf); r.zb = Math.max(r.zb, p.zb + seat); }
        const body = r.a, cl = (0.016 + 0.010 * sm01((S.pTop + 0.02 - y) / 0.06)) * S.vs;
        r.a = Math.max(r.a + cl * w, lerpN(a0, hangR.a * hangK, w)); r.zf = Math.max(r.zf + cl * w, lerpN(r.zf, hangR.zf * (S.adultF ? 1.02 : 0.97), w)); r.zb = Math.max(r.zb + cl * w, lerpN(r.zb, hangR.zb * 0.93, w));
        if (ribs && y > hipSide.y) r.a += Math.max(0, lerpN(hipSide.a, ribs.a, cl01((y - hipSide.y) / (ribs.y - hipSide.y))) - r.a) * (slack + (S.fem ? 0.30 : 0.12) * gss(y - S.hipY - 8 * S.m, 6 * S.m)) * sm01((ribs.y - y) / (7 * S.m));
        if (y > S.hipY + 0.10 * S.pk) r.a = Math.max(body + 0.006 * S.vs, Math.min(r.a, hangIn(y)));      // (the arm hangs beside it)
        { const v = sm01((S.hipY + 0.24 * S.pk - y) / (0.17 * S.pk)); if (v > 0) { r.a = Math.max(r.a, lerpN(r.a, S.thighOut + 0.012 * S.vs, v)); r.zf = Math.max(r.zf, lerpN(r.zf, S.thighF + 0.020 * S.vs, v)); r.n = Math.max(r.n, lerpN(r.n, 2.8, v)); } }
      }
      if (part === "chest" && spec.crop) { const w = 0.0036 * (1 - sm01((y - y0) / (4 * S.m))); r.a += w; r.zf += w; r.zb += w; }      // (over a bare middle its hem stands off the skin)
      if (part === "waist" && !hangs) {                          // tuck only the overlapped top inside the chest
        const m = 1 - (S.adultF ? 0.036 : 0.025) * cl01((y - S.chestBot - 0.002) / 0.03);
        r.a *= m; r.zf *= m; r.zb *= m;
      }
      return r;
    };
    const relief = function (y) { const k = (y - S.base) / S.sp; return featZ(S, k, 0.42, 1) - featZ(S, k, 0.42, -1); };
    let ys = sampleYs(ringAt, relief, y0, y1, n);
    if (part === "waist" && !S.kid && !hangs) ys = ys.filter((y) => Math.abs(y - S.chestBot) > 0.006 * S.vs).concat(S.chestBot).sort((a, b) => a - b);
    if (part === "chest") {                                       // the shoulder band has its own ring heights
      const lo = S.shoulderY - (far ? 1.0 : 1.4) * Math.max(S.R, S.Rg), hi = S.shoulderY + HOLE_TOP * S.R;
      ys = ys.filter((y) => y < lo - (S.adultF ? 0.34 : 0.10) * Math.max(S.R, S.Rg) || y > hi + (S.kid ? 0.05 : 0.12) * S.R);
      if (!far && spec.skinny && S.def > 0.35 && !S.fem) {       // and the abs have rings on their bands
        const ks = [15.4, 16.6, 17.6, 18.6, 20.1, 21.5, 22.7, 23.9, 25.4, 26.8, 28, 29.2].map(S.cmY);
        ys = ys.filter((y) => y < ks[0] - 0.012 * S.vs || y > ks[11] + 0.012 * S.vs).concat(ks);
      }
      if (!far && !S.kid) { const at = [0.72, 0.83, 0.93].map(S.slope); ys = ys.filter((y) => y < at[0] - 0.1 * (at[1] - at[0]) || y >= y1 - 1e-6).concat(at); }      // (the neckline)
      for (const d of far ? [-1, -0.4, 0.3, 0.75, HOLE_TOP] : [-1.4, -1.2, -1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.58, 0.72, 0.82, 0.89, HOLE_TOP]) ys.push(S.shoulderY + d * S.R);
      ys.sort((a, b) => a - b);
    }
    if (loose) { for (const k of [0.33, 0.66]) ys.push(S.pTop - spec.hem * k); ys.push(y0 + 0.004 * S.vs); ys.sort((a, b) => a - b); ys = ys.filter((y, i) => i === 0 || y - ys[i - 1] > 0.002 * S.vs); }
    else if ((part === "chest" || part === "waist") && y0 < S.pTop + 0.005 * S.vs) {
      // Explicit waistband seam rings so the shirt meets pTop cleanly without
      // chord-cutting across the pelvis rim or poking out during run twist.
      const seamYs = far
        ? [y0, S.pTop - 0.002 * S.vs, S.pTop + 0.005 * S.vs]
        : [y0, S.pTop - 0.010 * S.vs, S.pTop - 0.002 * S.vs, S.pTop + 0.005 * S.vs];
      for (const sy of seamYs) if (sy >= y0 - 1e-6 && sy <= y1 + 1e-6) ys.push(sy);
      ys.sort((a, b) => a - b);
      ys = ys.filter((y, i) => i === 0 || i === ys.length - 1 || y - ys[i - 1] > 0.002 * S.vs);
    }
    if (part === "jacket") {
      // A JACKET HUGGING THE BODY HAS ITS RINGS WHERE THE BODY HAS ITS RINGS:
      // two lofts sampled at different heights are two different chords of the
      // same curve, and a 4 mm offset between chords is not an offset (it
      // crosses the chest flare and the hip bulge). So the shell takes the
      // chest's, the waist's and the pelvis's ring heights in its span.
      const at = [y0, y1];
      const take = (p) => { for (const r of partRings({ S, part: p }, lod)) if (r.y > y0 && r.y < y1) at.push(r.y); };
      take("chest"); take("pelvis");
      if (S.chestBot > S.base + 0.001) take("waist");
      for (const k of [0.25, 0.5, 0.75]) at.push(y0 + k * (S.hipY - y0));   // the skirt
      at.sort((a, b) => a - b);
      ys = at.filter((y, i) => i === 0 || y - at[i - 1] > 0.002 * S.vs);
    }
    // THE FRONT OF A JACKET IS CUT AWAY ABOVE THE LAP: seated, the thighs come
    // up level with the hip joint plus their own radius, so the hem sweeps up
    // at the front and hangs to y0 at the sides and back: a low ring's front
    // vertices move onto the shell's own ring at the height they rise to
    // (ring.lift, blended by front-ness in torsoBake), so they stay the right
    // distance off the belly and the arms there.
    const liftTop = part === "jacket" && spec.seated ? Math.max(y0, S.hipY + 0.5 * S.P.legW + 0.02 * S.vs) : y0;
    const liftZ = liftTop + 0.12 * S.vs;
    for (let i = ys.length - 1; i >= 0; i--) {
      const y = ys[i], r = ringAt(y);
      if (liftTop > y0 && y < liftZ) {
        const t = (y - y0) / (liftZ - y0), yl = y + (liftTop - y0) * (1 - t);
        for (let j = 1; j <= 8; j++) {                           // as big as every height the front sweeps past (the hips)
          const q = ringAt(y + (yl - y) * j / 8);
          r.a = Math.max(r.a, q.a); r.zf = Math.max(r.zf, q.zf); r.zb = Math.max(r.zb, q.zb);
        }
        r.lift = yl - y;
      }
      rings.push(r);
    }
    if (part === "chest") {
      // Smoothly curve the trapezius up and into the neck column so the top
      // cap stays buried inside the neck (zero crater rim or bright step on
      // bare-neck looks like tank tops and swimwear).
      const tuckH = Math.min(0.020 * S.vs, Math.max(0.008 * S.vs, (S.pivotY - S.yN) * 0.32));
      const mkTuck = (dy, k, fK, bK) => ({
        y: S.yN + dy, a: S.nRx * k, zf: S.nRz * k, zb: S.nRz * k, zc: S.nZc,
        n: 2, tw: 1, tf: S.tf * fK, tb: S.tb * bK, k: 2,
      });
      if (spec.crew && !S.kid) {
        // it stops at the neckline: bare, edge to edge with the skin of the neck; in cloth, at a band of ribbing with a thickness
        const hi = S.shoulderY + HOLE_TOP * S.R + 1e-4; while (rings.length && rings[0].y > hi) rings.shift();
        rings.unshift(...(far ? [0.5] : [0.24, 0.5, 0.77]).map((t) => Object.assign(S.at(rings[0].y), { fan: t, tw: 0, k: 1.1 })));
        const n = (nd, up) => Object.assign(S.at(S.slope(0.6)), { nk: 1, nd, up, tw: 0, k: 1.2 });
        rings.unshift(...(spec.skinny ? (far ? [[0, 0], [2.6, 0]] : [[0, 0], [0.6, 0], [1.2, 0], [1.9, 0], [2.7, 0]])
          : far ? [[0, 0.0008], [0, 0.0040], [2.6, 0.0014]]
            : [[1.1, 0.0008], [0.05, 0.0009], [0, 0.0026], [0.14, 0.0042], [0.95, 0.0044], [1.75, 0.0036], [1.95, 0.0018], [2.9, 0.0014]]).map((q) => n(q[0], q[1])));
      } else if (spec.skinny) {
        if (!far) rings.unshift(mkTuck(tuckH * 0.45, 0.975, 0.72, 0.65));
        rings.unshift(mkTuck(tuckH, 0.85, 0.45, 0.35));
      } else {
        // THE NECKLINE of a shirt is an EDGE: a clean ring round the base of
        // the neck, a finger clear of it, turned in under the skin (it used to
        // graze the neck's own flare, and where two shallow surfaces cross the
        // line is a sawtooth). A shirt with a collar wears that over it.
        const t = rings[0], w = 0.007 * S.vs;
        t.a = S.nRx + w; t.zf = Math.max(S.nRz + w, 0); t.zb = S.nRz + w; t.y -= 0.004 * S.vs;
        rings.unshift(Object.assign({}, t, { y: t.y - 0.012 * S.vs, a: S.nRx + 0.004 * S.vs, zf: S.nRz + 0.004 * S.vs, zb: S.nRz + 0.004 * S.vs }));
        if (!far) rings.unshift(Object.assign({}, rings[0], { y: t.y - 0.014 * S.vs, a: S.nRx * 0.85, zf: S.nRz * 0.85, zb: S.nRz * 0.85 }));
      }
    }
    if (part === "jacket") {
      // the shoulders and the roof to the collar (jacketShoulderRings), in
      // place of the column's rings above the pad's underside
      const top = jacketShoulderRings(S, ringAt, far), yCut = top[top.length - 1].y + 0.002 * S.vs;
      while (rings.length && rings[0].y >= yCut) rings.shift();
      rings.unshift.apply(rings, top);
      // the stand collar, against the neck, higher at the back
      const t = rings[0];
      const ch = jacketTop(S).collar;
      rings.unshift(Object.assign({}, t, { y: t.y + ch, a: t.a - 0.002, zf: t.zf - 0.002, zb: t.zb - 0.002, tf: t.tf + ch }));
    }
    return rings;
  }
  /* Bake a part: rings (top first) x 4 faces x (nq+1) verts (seams duplicated
     so each face owns its atlas column), optional fan caps. `paint` = {key,
     fn(face, u, v) -> [U, V]} from city/clothes.js, or null (flat). */
  /* OVER THE TOPS OF THE THIGHS. The hips are drawn round each hip joint, fuller there than
     their outline says; a coat or a loose shirt cut to the outline had a square of the
     trousers looking through it at the front of either hip. (out: x, z of its point at y) */
  function overThigh(S, y, out, clr) {
    if (!S.kid) {
      const t = thighAt(S, y); if (!t || y < S.hipY - 0.30 * S.vs) return;
      clr += 0.10 * Math.max(0, S.hipY + 0.05 - y);
      const dx = Math.abs(out[0]) - t.x, dz = out[1] - t.cz, q = Math.hypot(dx / (t.rx + clr), dz / (t.rz + clr)); if (q >= 1 || q < 1e-4) return;
      if (dx > 0) { out[0] = Math.sign(out[0]) * (t.x + dx / q); out[1] = t.cz + dz / q; } else out[1] = t.cz + (dz < 0 ? -1 : 1) * (t.rz + clr) * Math.sqrt(1 - dx * dx / (t.rx + clr) / (t.rx + clr));
      return;
    }
    const r = S.thighF, up = y - S.hipY, h = up > 0 ? 1 - (up * up) / (0.92 * 0.92 * r * r) : 1; if (h <= 0 || y < S.hipY - 0.30 * S.vs) return;
    clr += 0.30 * Math.max(0, S.hipY + 0.05 - y);      // (a leg put forward, or out to the side)
    const R = 0.99 * r * Math.sqrt(h) + clr, ax = Math.abs(out[0]), dx = ax - S.P.hipX, d = Math.hypot(dx, out[1]); if (d >= R) return;
    if (dx > 0 && d > 1e-4) { out[0] = Math.sign(out[0]) * (S.P.hipX + dx * R / d); out[1] *= R / d; } else out[1] = (out[1] < 0 ? -1 : 1) * Math.sqrt(R * R - dx * dx);
  }
  /* WHAT HANGS OVER THE HIPS of a grown body goes straight across every hollow: round him at each
     height (the hull of the ring), and down from the widest place to the hem. */
  function hangDown(S, rings, ringStart, RV, Pp, oy) {
    const at = [], X = [], Z = []; for (let i = 0; i < rings.length; i++) if (rings[i].y < S.pTop + 0.02 * S.vs) at.push(i);
    if (at.length < 3) return;
    const w = at.findIndex((i) => rings[i].y < S.hipY + 0.05 * S.pk), a = ringStart[at[Math.max(0, w)]] * 3, y0 = Pp[a + 1], yn = Pp[ringStart[at[at.length - 1]] * 3 + 1];
    for (const i of at) {
      const o = ringStart[i] * 3, I = []; for (let j = 0; j < RV; j++) { X[j] = Pp[o + j * 3]; Z[j] = Pp[o + j * 3 + 2]; I.push(j); }
      I.sort((p, q) => X[p] - X[q] || Z[p] - Z[q]);
      const side = (L) => { const H = []; for (const j of L) { while (H.length > 1) { const p = H[H.length - 2], q = H[H.length - 1]; if ((X[q] - X[p]) * (Z[j] - Z[p]) - (Z[q] - Z[p]) * (X[j] - X[p]) <= 0) H.pop(); else break; } H.push(j); } return H; };
      const L = side(I), U = side(I.slice().reverse()), H = L.slice(0, -1).concat(U.slice(0, -1)), n = H.length;
      for (let j = 0; j < RV; j++) {
        let k = 0;                                               // (out along the ray from the middle, to the hull)
        for (let e = 0; e < n; e++) { const p = H[e], q = H[(e + 1) % n], ex = X[q] - X[p], ez = Z[q] - Z[p], det = X[j] * ez - Z[j] * ex; if (det < 1e-9) continue; const u = (X[p] * ez - Z[p] * ex) / det, v = (X[p] * Z[j] - Z[p] * X[j]) / det; if (u > k && v > -1e-6 && v < 1 + 1e-6) k = u; }
        if (k > 1 && k < 1.6) { Pp[o + j * 3] = X[j] * k; Pp[o + j * 3 + 2] = Z[j] * k; }
      }
    }
    const b = ringStart[at[at.length - 1]] * 3;
    for (let m = Math.max(0, w) + 1; m < at.length - 1; m++) {
      const o = ringStart[at[m]] * 3;
      for (let j = 0; j < RV; j++) {
        const q = j * 3, t = cl01((y0 - Pp[o + q + 1]) / Math.max(1e-6, y0 - yn)), x = lerpN(Pp[a + q], Pp[b + q], t), z = lerpN(Pp[a + q + 2], Pp[b + q + 2], t), r = Math.hypot(Pp[o + q], Pp[o + q + 2]), l = Math.hypot(x, z);
        if (l > r) { Pp[o + q] = x; Pp[o + q + 2] = z; }
      }
    }
    // and over the belt in one line, not in at the waist and out at the hip bone
    const near = [], s2 = 2 * Math.pow(0.026 * S.vs, 2); for (let i = 0; i < rings.length; i++) if (Math.abs(rings[i].y - S.pTop - 0.04 * S.vs) < 0.15 * S.vs) near.push(i);
    const lo = S.pTop - 0.05 * S.vs, hi = S.pTop + 0.12 * S.vs, W = near.map((i) => near.map((k) => { const d = rings[k].y - rings[i].y, a = near.indexOf(k); return Math.exp(-d * d / s2) * Math.abs((a > 0 ? rings[near[a - 1]].y : rings[k].y) - (a < near.length - 1 ? rings[near[a + 1]].y : rings[k].y)); }));
    const to = new Float32Array(near.length * 2);
    for (let j = 0; j < RV; j++) {
      near.forEach((i, m) => { let sx = 0, sz = 0, sw = 0; near.forEach((k, n) => { const q = (ringStart[k] + j) * 3, w = W[m][n]; sx += w * Pp[q]; sz += w * Pp[q + 2]; sw += w; }); to[m * 2] = sx / sw; to[m * 2 + 1] = sz / sw; });
      near.forEach((i, m) => { const y = rings[i].y, w = sm01((y - lo) / (0.03 * S.vs)) * sm01((hi - y) / (0.03 * S.vs)), q = (ringStart[i] + j) * 3; Pp[q] = lerpN(Pp[q], to[m * 2], w); Pp[q + 2] = lerpN(Pp[q + 2], to[m * 2 + 1], w); });
    }
  }
  // a loose shirt never goes through the seat or the hip under it
  function overHips(S, rings, ringStart, RV, Pp) {
    for (let i = 0; i < rings.length; i++) {
      const y = rings[i].y, up = Math.max(0, y - S.pTop) / (5 * S.m); if (up >= 1) continue;      // (and off the waistband, which tilts and turns under it with every step)
      const o = ringStart[i] * 3, A = S.hipA(Math.min(y, S.pTop)), clr = (S.fem ? 2.0 : 1.5) * S.m;
      for (let j = 0; j < RV; j++) {
        const q = o + j * 3, x = Pp[q], z = Pp[q + 2], ax = Math.abs(x), sd = z < 0 ? -1 : 1; if (ax >= A + clr) continue;
        const e = ax / (A + clr), to = Math.max(0, S.hipZ(Math.min(ax, A), Math.min(y, S.pTop), sd)) + clr * Math.sqrt(1 - e * e); if (Math.abs(z) < to) Pp[q + 2] = sd * lerpN(to, Math.abs(z), up);
      }
    }
  }
  const lapWide = (S) => (ax) => 1 - 0.5 * sm01((ax - 0.55 * S.W) / (0.35 * S.W));
  const torsoKey = (spec, lod, paint) => spec.key + "|" + (lod >= 2 ? 2 : 1) + "|" + (paint ? paint.key : "-");
  function torsoBake(spec, lod, paint) {
    const g = TORSO_GEO[torsoKey(spec, lod, paint)]; if (g) { g._cbzWornAt = clockMs(); return g; }
    // (a coat is 12 to 30 ms: whoever dresses him in pieces has it cut a few rings at a time, and begins again: ASK, CBZ.charTry)
    if (ASK) { const s = Object.assign({}, spec), f = function () { torsoBake(s, lod, paint); }; f.steps = function () { return torsoSteps(s, lod, paint); }; wantFirst(f); }
    const it = torsoSteps(spec, lod, paint); let r; do r = it.next(); while (!r.done); return r.value; }
  /* CUT A FEW RINGS AT A TIME, for whoever can wait a frame or two: a coat is 12 to 20 ms in one piece.
     Three milliseconds a frame shared by all, five during a mass promotion. -> true when it lies ready */
  const BAKES = new Map();
  let _cutAt = -1, _cutMs = 0;
  const cutLeft = (ms) => { const f = CBZ._matrixOwnStamp; if (f !== _cutAt) { _cutAt = f; _cutMs = 0; } return ms - _cutMs; };
  function torsoReady(spec, lod, paint, ms = 3) {
    const key = torsoKey(spec, lod, paint); if (TORSO_GEO[key]) { TORSO_GEO[key]._cbzWornAt = clockMs(); BAKES.delete(key); return true; }
    if (cutLeft(ms) <= 0) return false;
    let it = BAKES.get(key), at = key;
    if (!it) {
      // A new crowd crossing the camera mustn't cancel every partial coat: with as many begun as may
      // be, the oldest is finished first. (It was thrown away: turning round before a crowd changes
      // who is nearest, and the same coats were begun again and again.)
      for (const k of BAKES.keys()) { if (BAKES.size < 24) break; if (TORSO_GEO[k]) BAKES.delete(k); else { at = k; it = BAKES.get(k); break; } }
      // Snapshot the mutable skin/garment selection while the work yields.
      if (!it) BAKES.set(key, it = torsoSteps(Object.assign({}, spec), lod, paint));
    }
    const t = performance.now(); let done = false;
    do done = it.next().done; while (!done && performance.now() - t < ms - _cutMs);
    _cutMs += performance.now() - t; if (done) BAKES.delete(at);
    return done && at === key;
  }
  /* THE ARMHOLE OF A GROWN MAN'S JACKET is a clean edge that lies on the sleeve, as his shirt's
     does (armhole): front and back run out to it, the flank goes in under the arm. (A child's is
     a hole cut out of the shell, jacketArmhole.) */
  const JACKET_EDGE = pchip([-1.75, -1.3, -0.9, -0.45, 0, 0.5, 1.1], [-0.28, -0.38, -0.31, -0.08, 0.04, 0.06, 0]);      // (a little past the shirt's)
  // how far the sleeve and its head stand out at (|x|, y)
  function sleeveZ(S, ax, y, sd) {
    const q = armAt(S, y, ax, sd, 0.5); return q ? q + headPad(S, y - S.shoulderY, (ax - S.AX) / S.R) : 0;
  }
  function sleeveEdge(S, rings, ringStart, cols, fo, Pp, oy) {
    const top = S.shoulderY + 1.02 * shAxes(S, PAD_GROW).up, lip = 0.0036 * S.vs;
    for (let i = 0; i < rings.length; i++) {
      const y = rings[i].y, d = (y - S.shoulderY) / S.R; if (d <= -1.75 || y > top || rings[i].tw) continue;
      const w = sm01((d + 1.75) / 1.2), at = (f, k) => (ringStart[i] + fo[f] + k) * 3, n = cols.map((c) => c.length - 1), mid = S.AX + JACKET_EDGE(d) * S.R, ends = [];
      // each quarter's outline as it is, from the middle out
      const quarter = (sd, sg) => {
        const f = sd > 0 ? 0 : 2, g = sg > 0 ? 1 : 3, L = [], put = (o) => { const x = Math.abs(Pp[o]); if (Pp[o] * sg > -1e-6 && (!L.length || x > L[L.length - 1][0] + 1e-6)) L.push([x, Pp[o + 2]]); };
        const out = (f === 0) === (sg > 0); for (let k = 0; k <= n[f]; k++) put(at(f, out ? k : n[f] - k));
        const fwd = (g === 1) === (sd > 0); for (let k = 0; k <= n[g] / 2; k++) put(at(g, fwd ? k : n[g] - k));
        return L;
      };
      const read = (L, x) => { let k = 1; while (k < L.length - 1 && L[k][0] < x) k++; const a = L[k - 1], b = L[k], t = cl01((x - a[0]) / Math.max(1e-6, b[0] - a[0])); return a[1] + (b[1] - a[1]) * t; };
      const Q = {}; for (const sd of [1, -1]) for (const sg of [1, -1]) Q[sd + "," + sg] = quarter(sd, sg);
      const side = [1, 3].map((g) => { const L = []; for (let k = 0; k <= n[g]; k++) { const o = at(g, k); L.push([Pp[o], Pp[o + 2]]); } return L; });
      for (const f of [0, 2]) {
        const sd = f === 0 ? 1 : -1, x0 = Math.abs(Pp[at(f, 0)]), xe = lerpN(x0, mid, w);
        for (let k = 0; k <= n[f]; k++) {
          const o = at(f, k), e = (f === 0 ? 2 * cols[f][k] - 1 : 1 - 2 * cols[f][k]), x = e * xe, ax = Math.abs(x), sg = x < 0 ? -1 : 1; let z = read(Q[sd + "," + sg], ax);
          const h = w * sm01((ax - mid + 0.20 * S.R) / (0.17 * S.R)), on = sd * (sleeveZ(S, ax, y, sd) + lip);
          z = lerpN(z, sd * on < sd * z ? z + (on - z) * foldAt(S, y) : on, h);
          // (and over the shirt all the way)
          if (ax > 0.55 * S.AX && d < 0.9) { const r = ringOf(S, x, y, sd); z = sd * Math.max(sd * z, sd * chestZ(S, r, x, r.y, sd, 0.5) + 0.0080 * S.vs); }
          Pp[o] = x; Pp[o + 2] = z;
        }
        ends.push(xe);
      }
      for (const g of [1, 3]) {
        const sg = g === 1 ? 1 : -1, L = side[(g - 1) / 2], a = at(g === 1 ? 0 : 0, g === 1 ? n[0] : 0), b = at(2, g === 1 ? 0 : n[2]), zf = Pp[a + 2], zb = Pp[b + 2], xf = Math.abs(Pp[a]), xb = Math.abs(Pp[b]);
        for (let k = 0; k <= n[g]; k++) {
          const o = at(g, k), u = cols[g][k], t = g === 1 ? u : 1 - u, e = 4 * t * (1 - t);
          if (t < 1e-6 || t > 1 - 1e-6) { Pp[o] = sg * (t < 0.5 ? xf : xb); Pp[o + 2] = t < 0.5 ? zf : zb; continue; }
          const flank = sm01((-d - 0.35) / 0.6), xt = lerpN(xf, xb, t) + lerpN(0.10 * S.R * e, Math.max(0.10 * S.R, Math.abs(L[n[g] >> 1][0]) - mid) * Math.sqrt(e), flank), zt = lerpN(zf, zb, t) - (t < 0.5 ? 1 : -1) * Math.min(0.10 * S.R, 0.35 * Math.max(0, zf - zb)) * (1 - e * 0.6);
          Pp[o] = sg * lerpN(Math.abs(L[k][0]), xt, w); Pp[o + 2] = lerpN(L[k][1], zt, w);
        }
      }
    }
  }
  function* torsoSteps(spec, lod, paint) {
    lod = lod >= 2 ? 2 : 1;
    const key = torsoKey(spec, lod, paint);
    let g = TORSO_GEO[key];
    if (g) return g;
    if (ASK) wantFirst(function () { torsoBake(spec, lod, paint); });
    const S = spec.S, part = spec.part;
    const rings = partRings(spec, lod);
    yield;
    // Even column counts keep a dedicated centerline vertex loop right on u=0.5 (xn=0)
    // so the gluteal cleft, lumbar spine and sternum sculpt cleanly without flat straddle quads.
    const nq = lod >= 2 ? 4 : (part === "pelvis" ? 12 : (part === "jacket" ? 12 : part === "collar" ? 6 : 8)), grownHips = part === "pelvis" && !S.kid;
    // THE CHEST AND THE WAIST spend their columns where the body is: the
    // breastbone, the edges of the abs and the armpits in front, the spine and
    // the blades behind, few down the flank the arm hangs against
    const fine = lod < 2 && (part === "chest" || part === "waist" || part === "pelvis" || (part === "collar" && spec.bare)) && !S.kid;
    const flank = grownHips && spec.brief ? TORSO_COLS.round : TORSO_COLS.side, FC = fine ? [TORSO_COLS.front, flank, TORSO_COLS.back, flank] : null;
    if (!FC) TORSO_COLS.even[nq] = TORSO_COLS.even[nq] || Array.from({ length: nq + 1 }, (_, k) => k / nq);
    const cols = FC || [0, 1, 2, 3].map(() => TORSO_COLS.even[nq]);
    const fo = [0];                                               // where each face's columns start in a ring
    for (let f = 0; f < 4; f++) fo.push(fo[f] + cols[f].length);
    const RV = fo[4], faceU = [];
    for (let f = 0; f < 4; f++) for (const u of cols[f]) faceU.push(u);
    const skinK = spec.skinny ? 1 : spec.close ? spec.open ? 0.9 : 0.75 : spec.hem > 0 && !S.kid ? 0.4 : 0.5;      // bare skin shows the muscle; a shirt softens it, a close one less
    const capTop = part === "chest" || part === "waist" || part === "pelvis" || (part === "collar" && !spec.bare);
    const capBot = part === "chest" || part === "waist" || (part === "pelvis" && !(grownHips && spec.brief));
    const nv = rings.length * RV + 2 * (2 * RV + 1);              // rings + room for either cap kind
    const Pp = new Float32Array(nv * 3), Fc = new Uint8Array(nv), Uq = new Float32Array(nv), Vq = new Float32Array(nv);
    const box = spec.box, bh = box.h, bb = box.y - bh / 2, oy = spec.origin;
    const shellRelief = part === "jacket" ? 0.8 : (part === "vest" ? (spec.flat ? 0.35 : 0.7) : 1);
    const lap = part === "jacket" && spec.lapel && spec.lapel.xr > 0 ? spec.lapel : null;
    const armIn = part === "jacket" ? jacketArmIn(S) : null;
    const hole = new Uint8Array(nv);
    /* Under a neckline the armhole's level rows dip in front of the throat (low), and between the
       two lies a fan of rows (R.fan), each so much of the way from the one to the other. */
    const crew = part === "chest" && spec.crew && !S.kid, neckSk = part === "collar" ? 1 : skinK, yc = S.shoulderY - 0.6 * S.R;
    const top = crew ? rings.findIndex((r) => r.nd == null) : 0, dips = crew ? rings.filter((r) => r.nd == null && r.y > yc).length + 1 : 1, mid = crew ? neckAt(S, 0, 0.5, 1, rings[top - 1].nd, 0, skinK, _np).y : 0;
    const dipAt = (i, y, x, xe) => y - (y - lerpN(mid, yc, (i - top + 1) / dips)) * (1 - sm01(Math.abs(x) / xe));
    let o = 0;
    const put = function (x, y, z, f, u, v) { Pp[o * 3] = x; Pp[o * 3 + 1] = y - oy; Pp[o * 3 + 2] = z; Fc[o] = f; Uq[o] = u; Vq[o] = v; return o++; };
    const ringStart = [];
    const fan = function (iH) {
      const over = (x) => { let a = S.yN, b = S.shoulderY + 0.6 * S.R; if (x <= S.full(a).a) return a; if (x >= S.full(b).a) return b; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (S.full(m).a > x) b = m; else a = m; } return (a + b) / 2; };
      const at = (i, f, k) => (ringStart[i] + fo[f] + k) * 3, last = (f) => cols[f].length - 1;
      for (let i = top; i < iH; i++) {
        const t = rings[i].fan, edge = (f, k, wide) => {          // on the front or the back of him; wide: how far out toward the shoulder's edge
          const n = at(top - 1, f, k), h = at(iH, f, k), e = Pp[n] < 0 || Pp[h] < 0 ? 0 : last(f), ne = at(top - 1, f, f === 0 ? e : last(f) - e), he = at(iH, f, f === 0 ? e : last(f) - e);
          const xe = lerpN(Pp[ne], Pp[he], t), x = lerpN(Pp[n], Pp[h], t), y = oy + lerpN(Pp[n + 1], Pp[h + 1], t) + wide * (over(Math.abs(xe)) - lerpN(over(Math.abs(Pp[ne])), over(Math.abs(Pp[he])), t)), sd = f === 0 ? 1 : -1, r = ringOf(S, x, y, sd);
          return [x, y, chestZ(S, r, x, r.y, sd, skinK)];
        };
        for (let f = 0; f < 4; f++) for (let k = 0; k <= last(f); k++) {
          let p; const q = at(i, f, k) / 3;
          if (f === 0 || f === 2) p = edge(f, k, Math.pow(Math.abs(2 * cols[f][k] - 1), 3));
          else {
            const n0 = at(top - 1, f, 0), n1 = at(top - 1, f, last(f)), h0 = at(iH, f, 0), h1 = at(iH, f, last(f)), n = at(top - 1, f, k), h = at(iH, f, k), A = f === 1 ? edge(0, last(0), 1) : edge(2, last(2), 1), B = f === 1 ? edge(2, 0, 1) : edge(0, 0, 1);
            if (k === 0) p = A; else if (k === last(f)) p = B;
            else {
              const w = lerpN((Pp[n + 2] - Pp[n0 + 2]) / (Pp[n1 + 2] - Pp[n0 + 2]), (Pp[h + 2] - Pp[h0 + 2]) / (Pp[h1 + 2] - Pp[h0 + 2]), t), x = lerpN(Pp[n], Pp[h], t);
              p = [x, over(Math.abs(x)) - lerpN(over(Math.abs(Pp[n])) - Pp[n + 1] - oy, over(Math.abs(Pp[h])) - Pp[h + 1] - oy, t), lerpN(A[2], B[2], w)];
            }
          }
          Pp[q * 3] = p[0]; Pp[q * 3 + 1] = p[1] - oy; Pp[q * 3 + 2] = p[2]; Vq[q] = 0.01 + 0.98 * cl01((p[1] - bb) / bh);
        }
      }
    };
    for (let i = 0; i < rings.length; i++) {
      if (i % 3 === 0) yield;
      const R = rings[i];
      ringStart.push(o);
      const hl = part === "chest" && R.nd == null ? armhole(S, R.y, skinK) : null;
      const run = part === "chest" && !S.kid && R.nd == null && !hl && R.y > S.shoulderY && R.y < S.slope(0.99) ? 1 - sm01((R.y - S.shoulderY - HOLE_TOP * S.R) / (3.4 * S.m)) : 0;
      for (let f = 0; f < 4; f++) for (const u of cols[f]) {
        const p = ringPoint(R, f, u);
        let z = p.z;
        // v never sits ON the row edge (the next atlas row is a cut jacket);
        // taken before the lift, so the painted hem follows the cutaway.
        // Pelvis maps cleanly over its full [pBot, pTop] anatomical span.
        const v = 0.01 + 0.98 * (R.v != null ? R.v : (part === "pelvis" ? cl01((p.y - S.pBot) / Math.max(1e-4, S.pTop - S.pBot)) : cl01((p.y - bb) / bh)));
        let x = p.x, y = p.y;
        if (R.fan) { put(0, 0, 0, f, u, 0); continue; }
        if (R.nd != null) {
          neckAt(S, f, u, R.nk, R.nd, R.up, neckSk, _np);
          put(_np.x, _np.y, _np.z, f, u, part === "collar" ? v : 0.01 + 0.98 * cl01((_np.y - bb) / bh)); continue;
        }
        if (grownHips) {
          const sd = p.c < 0 ? -1 : 1, xn = Math.abs(p.xn);
          if (R.q != null) {
            // a brief: from its hem along the groin and under the seat (R.q 0) up to the belt (1); -1 the hem turned in
            let ax = xn * S.hipOut; for (let k = 0; k < 3; k++) { y = lerpN(legLine(S, ax, sd), S.pTop, Math.max(0, R.q)); ax = xn * hipA(S, y, 1); }
            // (round the thigh it stands off it every way, not only forward)
            const t = thighAt(S, y), e = t ? Math.abs(ax - t.x) / (t.rx + BRIEF * CM) : 9;
            z = sd * Math.max(hipZ(S, ax, y, sd, 1), e < 1 ? sd * t.cz + (t.rz + BRIEF * CM) * Math.pow(1 - Math.pow(e, t.n), 1 / t.n) : -9);
            if (R.q < 0) {
              const w = sm01((ax / CM - 1.2) / 3), k = lerpN(1, 0.09, w), yc = S.hipY - (S.fem ? 9.9 : 9.1) * S.m;
              if (t) { ax += (lerpN(ax, t.x, w) - ax) * k; z += (t.cz * w - z) * k; y = lerpN(yc, y - 0.0015, w); }
            }
            x = ax * Math.sign(p.xn);
          } else if (y <= S.pTop) { x = p.xn * hipA(S, y); z = sd * hipZ(S, Math.abs(x), y, sd); }
        }
        else if (part === "pelvis") {
          z += pelvisFeatZ(S, p.y, p.xn, p.c);
          // Unified C1-continuous capsule blend over legUp (ellipsoid hip dome
          // above hipY + vertical thigh cylinder below hipY): zero discontinuity
          // or horizontal trench at y = hipY, zero muscular-build dome notch on
          // the swimsuit strap, and a silky continuous outer-hip-to-thigh curve.
          if (S.thighF > 0) {
            const cW = sm01((Math.abs(p.c) - 0.06) / 0.22);
            const botSpan = Math.max(0.03, (S.hipY - 0.004 * S.pk) - (S.pBot + 0.006 * S.pk));
            const botW = sm01((p.y - (S.pBot + 0.006 * S.pk)) / botSpan);
            const wCap = cW * botW;
            if (wCap > 0) {
              const dxD = Math.abs(x) - S.P.hipX;
              const dyD = Math.max(0, p.y - S.hipY);
              const rxy = 0.99 * S.thighF, ry = 0.92 * rxy;
              const q2 = (dxD * dxD) / (rxy * rxy) + (dyD * dyD) / (ry * ry);
              if (q2 < 1) {
                // Gentle positive clearance above hipY (clears dome), easing
                // smoothly slightly inside legUp below hipY so bare thigh takes
                // over at a grazing tangent with zero horizontal crease/shelf.
                const clr = p.c < 0
                  ? lerpN(-0.005, 0.007, sm01((p.y - (S.hipY - 0.034 * S.pk)) / (0.068 * S.pk)))
                  : lerpN(-0.006, 0.001, sm01((p.y - (S.hipY - 0.026 * S.pk)) / (0.062 * S.pk)));
                const zD = 0.98 * S.thighF * Math.sqrt(Math.max(0, 1 - q2)) + clr;
                const k = 0.014;
                if (p.c < 0) {
                  const target = -zD;
                  const h = Math.max(0, k - Math.abs(z - target)) / k;
                  const zClr = Math.min(z, target) - h * h * k * 0.25;
                  z = lerpN(z, zClr, wCap);
                } else {
                  const target = zD;
                  const h = Math.max(0, k - Math.abs(z - target)) / k;
                  const zClr = Math.max(z, target) + h * h * k * 0.25;
                  z = lerpN(z, zClr, wCap);
                }
              }
            }
          }
        }
        else if (hl) {
          // THE SHOULDER BAND (armhole): the front and back faces run out to
          // the hole's edge; the side face is the rim, tucked under the arm
          const w = hl.w, sx = f === 1 ? 1 : -1;
          const xe = lerpN(Math.pow(SQH, 2 / R.n) * R.a, hl.x, w);
          const low = (xx, sd) => { if (crew && sd > 0 && R.y > yc) y = dipAt(i, R.y, xx, xe); if (y === R.y) return chestZ(S, R, xx, y, sd, skinK); const r = ringOf(S, xx, y, sd); return chestZ(S, r, xx, r.y, sd, skinK); };
          if (f === 0 || f === 2) { x = (f === 0 ? 2 * u - 1 : 1 - 2 * u) * xe; z = low(x, f === 0 ? 1 : -1); }
          else {
            const t = f === 1 ? u : 1 - u, zb = low(xe, -1), yb = y, zf = low(xe, 1); if (t > 0.5) y = yb;
            const e = 4 * t * (1 - t), rim = t < 0.01 || t > 0.99;
            // (below the pivot the flank goes on up under the arm: it stepped in there, and a dark notch showed beside it)
            const fl = S.kid ? 0 : sm01((S.shoulderY - R.y) / S.R / 0.6 - 0.35), xt = (S.kid ? xe : hl.x) + lerpN(0.10 * S.R * e, Math.max(0.10 * S.R, 0.985 * R.a - hl.x) * Math.sqrt(e), fl), zt = lerpN(zf, zb, t) - (t < 0.5 ? 1 : -1) * Math.min(0.10 * S.R, 0.35 * Math.max(0, zf - zb)) * (rim ? 0 : 1) * (1 - e * 0.6);
            const ax = Math.abs(x), z1 = z + featZ(S, R.k, p.xn, p.c, skinK), up = y - S.shoulderY;
            x = sx * (rim ? xe - 0.0004 * w : lerpN(ax, S.kid || up < 0 ? xt : Math.min(xt, S.AX + Math.sqrt(Math.max(0, 0.86 * S.R * S.R - up * up - zt * zt))), w)); z = rim ? (t < 0.5 ? zf : zb) : lerpN(z1, zt, w);
          }
        }
        else if (run > 0) {
          // over the shoulder's point the front and the back run out to the ridge, as they do to the armhole under it
          const xc = lerpN(Math.pow(SQH, 2 / R.n), 0.97, run), t = f === 1 ? u : 1 - u, sd = f === 0 ? 1 : f === 2 ? -1 : t <= 0.5 ? 1 : -1;
          const e = f === 0 || f === 2 ? Math.abs(2 * u - 1) * xc : 1 - (1 - xc) * Math.pow(Math.abs(1 - 2 * t), 2), sx = f === 1 ? 1 : f === 3 ? -1 : (f === 0 ? 1 : -1) * Math.sign(2 * u - 1);
          x = sx * e * R.a; y = R.y + (R.tw || 0) * (sd > 0 ? -S.tf : S.tb) * Math.pow(Math.max(0, 1 - Math.pow(e, R.n)), 0.75);
          z = chestZ(S, R, x, R.y, sd, skinK);
        }
        else if (part !== "collar") {
          z += featZ(S, R.k, p.xn, p.c, skinK) * shellRelief * (S.kid && spec.hem > 0 ? 1 - 0.85 * sm01((S.base + 0.60 * S.sp - p.y) / (0.12 * S.sp)) : 1);
          if (part === "chest" && y > S.shoulderY) {                // over the armhole: the shoulder's ball stays under the cloth
            const dx = Math.abs(x) - S.AX, dy = y - S.shoulderY, rb = GIRDLE_BALL * S.R + (S.kid ? 0.004 : 0.0016) * S.vs, d2 = rb * rb - dx * dx - dy * dy;
            if (d2 > 0 && Math.abs(z) < Math.sqrt(d2)) z = (z < 0 ? -1 : 1) * Math.sqrt(d2);
          }
          // Keep the tucked shirt/waist skirt strictly inside the pelvis across
          // standing rest, gluteal cleft indentation, running pelvis yaw
          // (±0.25 rad), and pelvisFollowMorphs hip articulation.
          if (!spec.hem && (part === "chest" || part === "waist") && y < S.pTop + 0.003 * S.vs) {
            const rr = Math.hypot(x, z);
            if (rr > 1e-5) {
              const P = S.pel(Math.max(S.pBot, Math.min(y, S.pTop)));
              const dx = x / rr, dz = z / rr;
              const pelRad = (yaw) => {
                const cs = Math.cos(yaw), sn = Math.sin(yaw);
                const rx = dx * cs + dz * sn, rz = -dx * sn + dz * cs;
                const zz = rz >= 0 ? P.zf : P.zb;
                let rp = 1 / Math.pow(Math.pow(Math.abs(rx) / P.a, P.n) + Math.pow(Math.abs(rz) / zz, P.n), 1 / P.n);
                if (rz < 0 && S.kid) {
                  const fz = pelvisFeatZ(S, Math.min(y, S.pTop), (rx * rp) / P.a, rz);
                  if (fz > 0) rp -= fz * Math.abs(rz);
                }
                return rp;
              };
              const rpRest = pelRad(0);
              const rpRot = Math.min(rpRest, pelRad(0.25), pelRad(-0.25));
              const wRot = sm01((S.pTop + 0.003 * S.vs - y) / (0.005 * S.vs));
              const tIn = cl01((S.pTop - y) / (0.022 * S.vs));
              const pad = (0.002 + 0.004 * wRot + 0.014 * tIn) * S.vs;
              const rMax = lerpN(rpRest, rpRot, wRot) - pad;
              if (rr > rMax && rMax > 0.01) {
                const sc = rMax / rr;
                x *= sc; z *= sc;
              }
            }
          }
        }
        if (lap && p.c > 0.15) z += lapelRoll(S, lap, p.x, 1 - v) * Math.min(1, (p.c - 0.15) / 0.3);
        if (R.lift) y += R.lift * sm01((p.c + 0.15) / 0.55);   // the jacket's cutaway front (partRings)
        if (armIn) { _jc[0] = x; _jc[1] = z; jacketFit(S, y, _jc, armIn); overThigh(S, y, _jc, 0.012 * S.vs); x = _jc[0]; z = _jc[1]; }
        else if (spec.hem > 0 && y < S.pTop + 0.02) { _jc[0] = x; _jc[1] = z; overThigh(S, y, _jc, 0.012 * S.vs); x = _jc[0]; z = _jc[1]; }
        // THE SHIRT STAYS UNDER IT. The rings over the shoulder blades and the collar bones are the
        // shoulder pad's, rounder than the man in them: his own chest and back came out through
        // the cloth there, a patch with a torn edge on every jacket.
        if (armIn && y > S.shoulderY - 2.6 * S.R && Math.abs(x) < S.AX - 0.25 * S.R) {
          let yy = y, q = null; const fr = p.c >= 0; for (let it = 0; it < 3; it++) { q = S.full(Math.min(yy, S.yN)); yy = y + (q.tw || 0) * (fr ? S.tf : -S.tb) * Math.pow(Math.max(0, 1 - Math.min(1, Math.abs(x) / Math.max(q.a, 1e-3))), 0.8); }
          const e = Math.abs(x) / Math.max(q.a, 1e-3); if (e < 1 && y < S.yN + 0.02 * S.vs) { const b = (fr ? q.zf : q.zb) * Math.pow(1 - Math.pow(e, q.n), 1 / q.n) + lerpN((fr ? 0.92 : lerpN(0.56, 0.40, sm01((Math.abs(x) / S.AX - 0.42) / 0.26))) * (spec.off || 0.026), 0.009 * S.vs, sm01((y - S.shoulderY - 0.1 * S.R) / Math.max(0.02, S.yN - S.tf * 0.5 - S.shoulderY))), k = (y - S.base) / S.sp, ft = Math.abs(featZ(S, k, x / Math.max(S.at(y).a, 1e-3), fr ? 1 : -1, 0.5)); const w = sm01((y - S.shoulderY + 2.6 * S.R) / (1.2 * S.R)); z = lerpN(z, fr ? Math.max(z, q.zc + b + ft) : Math.min(z, q.zc - b - ft), w);  if (!fr && y > S.shoulderY - 0.2 * S.R) z = lerpN(z, Math.max(z, q.zc - b), sm01((Math.abs(x) / S.AX - 0.60) / 0.14)); }      // (at the armhole it lies down on him: its edge stood off behind the shoulder and the sky was in it)
        }
        // (the open neck is cut in the cloth of the front; what came round the side of the neck into it stood there as a loose corner inside the lapel)
        if (lap && (f === 1 || f === 3) && z > S.nZc + 0.1 * S.nRz && Math.abs(x) < lap.g0 * 2 * lap.xr && y > bb + 0.86 * bh) hole[o] = 1;
        if (armIn && !S.kid) { /* its armholes: sleeveEdge, below */ }
        else if (armIn && jacketArmhole(S, x, y, z, _jp)) hole[o] = 1;
        else if (armIn && jacketPad(S, x, y, z, _jp)) { const z0 = z; x = _jp[0]; y = _jp[1]; z = _jp[2]; if (Math.abs(x) < S.AX - 0.55 * S.R && Math.abs(z) < Math.abs(z0) && z * z0 > 0) z = z0;  else if (z < 0) { const w = sm01((-z / S.R - 0.35) / 0.35) * sm01((y - S.shoulderY + 0.3 * S.R) / (0.5 * S.R)); z *= 1 - 0.13 * w; y -= 0.05 * S.R * w; } }      // (its hind edge goes in under the sleeve head)
        put(x, y, z, f, u, crew && y !== p.y ? 0.01 + 0.98 * cl01((y - bb) / bh) : v);
      }
      if (i > top && rings[i - 1].fan && !R.fan) fan(i);
    }
    /* A COAT GOES STRAIGHT OVER A HOLLOW. The shell followed the man at every height, a finger
       off him: in under the breast, in at the waist, out at the belt in a step, in again at the
       small of the back. Cloth hangs from where it touches: down each column it is brought
       toward the straight line between the places that hold it out. (front, back, side: how far) */
    yield;
    if (part === "jacket" && lod < 2) {
      const n = rings.length, yHi = [S.shoulderY + 0.2 * S.R, S.shoulderY - 1.35 * S.R], K = S.adultF ? [0.80, 0.36, 0.42] : [0.55, 0.36, 0.34];
      const wide = lapWide(S);
      for (let f = 0; f < 4; f++) for (let k = 0; k < cols[f].length; k++) {
        const q = []; for (let i = 0; i < n; i++) q.push(ringStart[i] + fo[f] + k);
        const e4 = f === 0 || f === 2 ? Math.pow(Math.abs(cols[f][k] - 0.5) * 2, 4) : 1;      // (at the seam both faces do the same, or it opens)
        for (const ax of f === 0 || f === 2 ? [2, 0] : [0]) {
          const top = ax === 2 ? yHi[0] : yHi[1], amt = ax === 0 ? K[2] : f === 0 ? K[0] : K[1], P = q.filter((v) => !hole[v] && Pp[v * 3 + 1] + oy < top); if (P.length < 4) continue;
          const sg = ax === 2 ? (f === 0 ? 1 : -1) : Math.sign(Pp[P[P.length >> 1] * 3]) || 0; if (!sg) continue;
          // the hull of the profile, top to bottom
          const H = []; for (const v of P) { const y = Pp[v * 3 + 1], d = Pp[v * 3 + ax] * sg; while (H.length > 1) { const a = H[H.length - 2], b = H[H.length - 1]; if ((b[1] - a[1]) * (a[0] - y) <= (d - a[1]) * (a[0] - b[0])) H.pop(); else break; } H.push([y, d]); }
          let h = 0; for (const v of P) { const y = Pp[v * 3 + 1]; while (h < H.length - 2 && H[h + 1][0] > y) h++; const a = H[h], b = H[h + 1] || a, t = a[0] - b[0] > 1e-6 ? (a[0] - y) / (a[0] - b[0]) : 0, d = Pp[v * 3 + ax] * sg, to = a[1] + (b[1] - a[1]) * cl01(t); if (to > d) Pp[v * 3 + ax] = (d + (to - d) * amt * (ax === 2 ? wide(Math.abs(Pp[v * 3])) * (1 - e4) : e4)) * sg; }
        }
      }
    }
    if (!S.kid && (part === "jacket" || spec.hem > 0)) hangDown(S, rings, ringStart, RV, Pp, oy);
    if (!S.kid && spec.hem > 0) overHips(S, rings, ringStart, RV, Pp);
    if (armIn && !S.kid) sleeveEdge(S, rings, ringStart, cols, fo, Pp, oy);
    yield;
    const idx = [];
    const lining = [];                                            // (drawn, but no part of the shape its shading comes from)
    const tri = (a, b, c) => { if (!(hole[a] || hole[b] || hole[c])) idx.push(a, b, c); };   // the armholes stay open
    for (let i = 0; i < rings.length - 1; i++) for (let f = 0; f < 4; f++) for (let k = 0; k < cols[f].length - 1; k++) {
      const c = ringStart[i] + fo[f] + k, b = c + RV;
      tri(b, b + 1, c); tri(b + 1, c + 1, c);
      // (at the edge of an armhole one looks at the inside of the cloth too: with nothing there the sky was in it)
      if (part === "jacket" && lod < 2 && Math.abs(Pp[c * 3]) > 0.58 * S.AX && Math.abs(Pp[c * 3 + 1] + oy - S.shoulderY - 0.3 * S.R) < 0.9 * S.R) for (const q of [[b, c, b + 1], [b + 1, c, c + 1]]) if (!(hole[q[0]] || hole[q[1]] || hole[q[2]])) lining.push(q[0], q[1], q[2]);
    }
    // FAN CAPS on duplicated rims (shrunk a hair so the smooth-normal weld
    // leaves the visible rim's normals alone)
    const cap = function (ri, top) {
      const s0 = ringStart[ri], rim = o, to = top && crew && spec.skinny ? lining : idx;
      let cx = 0, cy = 0, cz = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let j = 0; j < RV; j++) {
        const q = s0 + j;
        const x = Pp[q * 3], y = Pp[q * 3 + 1] + oy, z = Pp[q * 3 + 2];
        cx += x; cy += y; cz += z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
      cx /= RV; cy /= RV; cz /= RV;
      for (let j = 0; j < RV; j++) {
        const q = s0 + j, x = Pp[q * 3], y = Pp[q * 3 + 1] + oy, z = Pp[q * 3 + 2];
        const ux = cl01((x - x0) / (x1 - x0 || 1)), vz = cl01((z - z0) / (z1 - z0 || 1));
        put(cx + (x - cx) * 0.998, y, cz + (z - cz) * 0.998, 4, 0.01 + 0.98 * ux, 0.01 + 0.98 * (top ? 1 - vz : vz));
      }
      const ctr = put(cx, cy + (top ? -0.02 : 0.004) * S.vs, cz, 4, 0.5, 0.5);
      for (let f = 0; f < 4; f++) for (let k = 0; k < cols[f].length - 1; k++) {
        const a = rim + fo[f] + k;
        if (top) to.push(ctr, a, a + 1); else to.push(ctr, a + 1, a);
      }
    };
    if (capTop) {
      if (part === "collar") {                                   // the collar's top edge folds in to the neck
        const s0 = ringStart[0], rim = o;
        for (let j = 0; j < RV; j++) { const q = s0 + j; put(Pp[q * 3] * 0.999, Pp[q * 3 + 1] + oy, S.nZc + (Pp[q * 3 + 2] - S.nZc) * 0.999, 4, faceU[j], 0.99); }
        const inner = o;
        for (let j = 0; j < RV; j++) { const q = s0 + j; put(Pp[q * 3] * 0.78, Pp[q * 3 + 1] + oy - 0.012 * S.vs, S.nZc + (Pp[q * 3 + 2] - S.nZc) * 0.78, 4, faceU[j], 0.01); }
        for (let f = 0; f < 4; f++) for (let k = 0; k < nq; k++) {
          const a = rim + fo[f] + k, b = inner + fo[f] + k;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      } else cap(0, true);
    }
    if (capBot) cap(rings.length - 1, false);
    let nUsed = o;
    // the armholes' vertices are not part of the garment: compact them away
    // (a vertex no triangle uses still exists for every tool that reads one)
    if (part === "jacket") {
      for (const q of lining) idx.push(q);
      const used = new Int32Array(nUsed).fill(-1);
      for (let i = 0; i < idx.length; i++) used[idx[i]] = 0;
      let n2 = 0;
      for (let i = 0; i < nUsed; i++) if (used[i] === 0) {
        used[i] = n2;
        Pp[n2 * 3] = Pp[i * 3]; Pp[n2 * 3 + 1] = Pp[i * 3 + 1]; Pp[n2 * 3 + 2] = Pp[i * 3 + 2];
        Fc[n2] = Fc[i]; Uq[n2] = Uq[i]; Vq[n2] = Vq[i]; n2++;
      }
      for (let i = 0; i < idx.length; i++) idx[i] = used[idx[i]];
      nUsed = n2;
    }
    g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(Pp.slice(0, nUsed * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nUsed * 3), 3));
    const U = new Float32Array(nUsed * 2);
    // (a print goes round him: how far along the cloth from the middle, not how far to the side. On
    // the flank, where the surface runs away from the eye, a sequin was a dash a hand long)
    let along = null;
    if (paint && paint.along) {
      along = new Float32Array(nUsed); let edgeL = 0, edgeR = 0;
      for (let a = 0, b; a < nUsed; a = b) {
        for (b = a + 1; b < nUsed && Fc[b] === Fc[a] && Uq[b] > Uq[b - 1]; b++) { /* one ring's points on this side of him */ }
        // (the flank goes on from the front's edge, forward or back round him)
        const f = Fc[a], len = (i, j) => Math.hypot(Pp[i * 3] - Pp[j * 3], Pp[i * 3 + 2] - Pp[j * 3 + 2]);
        if (f === 1) { along[a] = edgeR; for (let i = a + 1; i < b; i++) along[i] = along[i - 1] + len(i, i - 1); continue; }
        if (f === 3) { along[b - 1] = edgeL; for (let i = b - 2; i >= a; i--) along[i] = along[i + 1] - len(i, i + 1); continue; }
        let mid = a; for (let i = a; i < b; i++) if (Math.abs(Pp[i * 3]) < Math.abs(Pp[mid * 3])) mid = i;
        along[mid] = Pp[mid * 3];
        for (const s of [1, -1]) for (let i = mid + s; i >= a && i < b; i += s) { const dx = Pp[i * 3] - Pp[(i - s) * 3], dz = Pp[i * 3 + 2] - Pp[(i - s) * 3 + 2]; along[i] = along[i - s] + Math.sign(dx) * Math.hypot(dx, dz * 0.9); }
        if (f === 0) { edgeL = along[a]; edgeR = along[b - 1]; }
      }
    }
    for (let i = 0; i < nUsed; i++) {
      // (x: the vertex's body-local x, for a painter that lays the FRONT out in
      // body units rather than across the face — city/clothes.js tailoring)
      if (paint) { const uv = paint.fn(TORSO_FACE[Fc[i]], Uq[i], Vq[i], along ? along[i] : Pp[i * 3]); U[i * 2] = uv[0]; U[i * 2 + 1] = uv[1]; }
      else { U[i * 2] = Fc[i] < 4 ? (Fc[i] + Uq[i]) / 4 : Uq[i]; U[i * 2 + 1] = Vq[i]; }
    }
    g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    if (part !== "jacket" && lining.length) for (const q of lining) idx.push(q);
    const whole = idx.length - lining.length, ixOf = (a) => new THREE.BufferAttribute(nUsed > 65535 ? new Uint32Array(a) : new Uint16Array(a), 1);
    g.setIndex(ixOf(lining.length ? idx.slice(0, whole) : idx));
    yield;
    finishGeo(g);
    yield;
    if (part === "collar" && spec.bare) {
      // the skin fillet starts as the neck's own side (upright) and turns into
      // the slope of the shoulders: no ring of light where the two cross
      const N = g.attributes.normal, k = S.kid ? [0, 0.12, 0.55, 1] : lod >= 2 ? [0, 0.5, 1, 1, 1] : [0, 0, 0.35, 0.8, 1, 1, 1, 1];
      for (let i = 0; i < rings.length; i++) for (let j = 0; j < RV; j++) {
        const q = ringStart[i] + j, w = far2(i), x = Pp[q * 3], z = Pp[q * 3 + 2] - S.nZc, l = Math.hypot(x, z) || 1;
        const nx = lerpN(x / l, N.getX(q), w), ny = lerpN(0.05, N.getY(q), w), nz = lerpN(z / l, N.getZ(q), w), m = Math.hypot(nx, ny, nz) || 1;
        N.setXYZ(q, nx / m, ny / m, nz / m);
      }
      function far2(i) { return k[Math.min(k.length - 1, rings.length < 4 && i ? i + 1 : i)]; }
    }
    const seam = part === "collar" && spec.bare && !S.kid || crew && spec.skinny ? new Uint8Array(nUsed) : null;
    if (seam) {
      // (the two pieces of skin meet with one slope)
      const N = g.attributes.normal; if (lining.length) for (const q of lining) N.setXYZ(q, 0, 1, 0);
      for (let i = 0; i < rings.length; i++) if (rings[i].nk === 1 && rings[i].nd === 0) for (let f = 0; f < 4; f++) for (let k = 0; k < cols[f].length; k++) { const q = ringStart[i] + fo[f] + k; neckAt(S, f, cols[f][k], 1, 0, 0, 1, _np); N.setXYZ(q, _np.nx, _np.ny, _np.nz); seam[q] = 1; }
    }
    if ((part === "chest" || part === "waist") && !S.kid && S.adultF && lod < 2) {
      // a woman's chest and waist meet in a ring of one surface: its own slope on both sides
      const N = g.attributes.normal, e = 0.006, at = (y, f, u, q) => { const R = S.full(y), p = ringPoint(R, f, u); q[0] = p.x; q[1] = p.y; q[2] = p.z + featZ(S, (y - S.base) / S.sp, p.xn, p.c, skinK); return q; }, a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], d = [0, 0, 0];
      for (let i = 0; i < nUsed; i++) {
        if (Fc[i] > 3 || Math.abs(Pp[i * 3 + 1] + oy - S.chestBot) > 1e-4) continue;
        at(S.chestBot + e, Fc[i], Uq[i], a); at(S.chestBot - e, Fc[i], Uq[i], b); at(S.chestBot, Fc[i], Math.min(1, Uq[i] + 0.02), c); at(S.chestBot, Fc[i], Math.max(0, Uq[i] - 0.02), d);
        const vx = a[0] - b[0], vy = a[1] - b[1], vz = a[2] - b[2], ux = c[0] - d[0], uz = c[2] - d[2]; let nx = -uz * vy, ny = uz * vx - ux * vz, nz = ux * vy; const l = (Math.hypot(nx, ny, nz) || 1) * (nx * Pp[i * 3] + nz * Pp[i * 3 + 2] < 0 ? -1 : 1);
        N.setXYZ(i, nx / l, ny / l, nz / l);
      }
    }
    if (lod < 2 && part !== "pelvis" && part !== "collar" && part !== "waist") rollOver(S, g, Fc, Uq, oy);
    if (armIn && !S.kid && lod < 2) {
      // (a jacket's front and back are lit as the sleeve head where they lie on it)
      const N = g.attributes.normal;
      for (let i = 0; i < nUsed; i++) {
        const x = Pp[i * 3], dy = Pp[i * 3 + 1] + oy - S.shoulderY, d = dy / S.R; if ((Fc[i] !== 0 && Fc[i] !== 2) || d < -1.75) continue;
        const dx = Math.abs(x) - S.AX, w = sm01((dx / S.R - JACKET_EDGE(Math.min(1.1, d)) + 0.42) / 0.38) * sm01((d + 1.75) / 1.2); if (w <= 0) continue;
        const z = Pp[i * 3 + 2], ex = dx + Math.min(0, dy) * (S.P.armOutZ || 0), l = Math.hypot(ex, Math.max(0, dy), z) || 1;
        const a = lerpN(N.getX(i), ex / l * (x < 0 ? -1 : 1), w), b = lerpN(N.getY(i), Math.max(0, dy) / l, w), c = lerpN(N.getZ(i), z / l, w), m = Math.hypot(a, b, c) || 1; N.setXYZ(i, a / m, b / m, c / m);
      }
    }
    if (part === "chest" && !S.kid && lod < 2) {
      const N = g.attributes.normal;
      // the edge of the armhole is lit as the cloth it is the edge of, not as the turn under the arm
      for (let i = 1; i < rings.length - 1; i++) if (rings[i].nd == null && !rings[i].fan && armhole(S, rings[i].y, skinK)) for (const f of [0, 2]) for (const e of [0, cols[f].length - 1]) {
        const o = fo[f] + e, q = ringStart[i] + o, a = (ringStart[i - 1] + o) * 3, b = (ringStart[i + 1] + o) * 3, c = (q + (e ? -1 : 1)) * 3, d = q * 3, s = e ? 1 : -1;
        const vx = Pp[a] - Pp[b], vy = Pp[a + 1] - Pp[b + 1], vz = Pp[a + 2] - Pp[b + 2], ux = (Pp[d] - Pp[c]) * s, uy = (Pp[d + 1] - Pp[c + 1]) * s, uz = (Pp[d + 2] - Pp[c + 2]) * s;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); if (l > 1e-9) N.setXYZ(q, nx / l, ny / l, nz / l);
      }
      // where it lies on the arm it is lit as the arm
      for (let i = 0; i < nUsed; i++) {
        if (Fc[i] !== 0 && Fc[i] !== 2) continue;
        const x = Pp[i * 3], y = Pp[i * 3 + 1] + oy, z = Pp[i * 3 + 2], hl = armhole(S, y, skinK), w = hl ? hugArm(S, Math.abs(x) + 0.12 * S.R, y, hl.x) * foldAt(S, y) : 0;
        if (w <= 0) continue;
        const dy = y - S.shoulderY, dx = Math.abs(x) - S.AX + Math.min(0, dy) * (S.P.armOutZ || 0), l = Math.hypot(dx, Math.max(0, dy), z) || 1;
        const a = lerpN(N.getX(i), dx / l * (x < 0 ? -1 : 1), w), b = lerpN(N.getY(i), Math.max(0, dy) / l, w), c = lerpN(N.getZ(i), z / l, w), m = Math.hypot(a, b, c) || 1; N.setXYZ(i, a / m, b / m, c / m);
      }
    }
    if (grownHips) {
      // under the leg line, and a hand's breadth over it, the hips are lit as the thigh they lie on
      const N = g.attributes.normal;
      for (let i = 0; i < nUsed; i++) {
        const x = Pp[i * 3], y = Pp[i * 3 + 1] + oy, z = Pp[i * 3 + 2], ax = Math.abs(x), sd = z < 0 ? -1 : 1, d = (y - legLine(S, ax, sd)) / S.m, w = (1 - sm01((d - 1.3) / 3.6)) * sm01((ax / CM - 1.2) / 2.4);
        if (w <= 0 || Fc[i] > 3) continue;
        const t = thighNormal(S, x, y, z); if (!t) continue;
        const a = lerpN(N.getX(i), t[0], w), b = lerpN(N.getY(i), t[1], w), c = lerpN(N.getZ(i), t[2], w), l = Math.hypot(a, b, c) || 1; N.setXYZ(i, a / l, b / l, c / l);
      }
    } else if (part === "pelvis") {
      /* HIPS, CROTCH AND THIGHS ARE ONE FORM. The hips lay over the tops of the thighs
         with a shading of their own, so their lower edge was drawn across both legs: a
         pair of briefs over the trousers. Where the two overlap the hips are shaded as
         the thigh that lies under them, and turn into themselves over a hand's breadth
         above it. */
      const N = g.attributes.normal, r = S.thighF, hx = S.P.hipX;
      for (let i = 0; i < nUsed; i++) {
        const x = Pp[i * 3], y = Pp[i * 3 + 1] + oy, z = Pp[i * 3 + 2], ax = Math.abs(x), w = 1 - sm01((y - S.hipY + 0.03 * S.pk) / (0.12 * S.pk));
        if (w <= 0 || Fc[i] > 3) continue;
        const mid = sm01(ax / (0.55 * r)), nx = (ax - hx) * mid * Math.sign(x), nz = z, l = Math.hypot(nx, nz) || 1, ny = 0.06;
        let a = lerpN(N.getX(i), nx / l, w), b = lerpN(N.getY(i), ny, w), c = lerpN(N.getZ(i), nz / l, w); const m = Math.hypot(a, b, c) || 1;
        N.setXYZ(i, a / m, b / m, c / m);
      }
    }
    if (!S.kid && part !== "pelvis") shoulderSlope(S, g, oy, (part === "jacket" ? 0.0066 : part !== "chest" || bareShoulder(skinK) ? 0 : sleeveless(skinK) ? 0.0050 : 0.0014) * S.vs);
    if (part === "pelvis" && lod === 1 && hipsFollow()) (S.kid ? pelvisFollowMorphs : hipSkin)(g, S, oy);
    {
      const bareSkin = !!spec.skinny && !paint, cloth = !bareSkin && part !== "collar", R = S.R;
      bakeFx(g, bareSkin ? 2.4 : 1.8, function (i, x, y, z, out) {
        const Y = y + oy, k = (Y - S.base) / S.sp, ax = Math.abs(x);
        if (grownHips) {
          const dn = (S.hipY - Y) / S.m, k = sm01((Y - legLine(S, ax, z < 0 ? -1 : 1)) / (4 * S.m));      // (at the leg line it is the thigh's own)
          out[0] = out[0] * k + (z < 0 ? 0.26 : 0.16) * sm01((dn - 4) / 5) * gss(ax, 1.8 * CM) + (z < 0 ? 0.08 * gss(ax, 1.6 * CM) * sm01((S.pTop - 0.05 - Y) / 0.05) : 0);
          out[2] = 0.03 + 0.40 * k * gss(dn + 3, 4.5) * (z > 0 ? 1 : 0.35) * sm01(ax / (4 * CM));
          return;
        }
        if (part === "pelvis") {
          out[0] += 0.40 * sm01((S.hipY - Y) / 0.08) * gss(x, 0.07) + 0.12 * gss(Y - S.hipY, 0.05);
          out[2] = 0.55 * gss(Y - S.hipY - 0.01, 0.05) * (z > 0 ? 1 : 0.4) + 0.03;
          return;
        }
        if (seam && seam[i]) out[0] = 0;
        // (a grown shirt's edge is lit as the arm beside it, which measures as a groove it has not got)
        if (!S.kid && ax > S.AX - 1.2 * R && Math.abs(Y - S.shoulderY + 0.6 * R) < 1.6 * R) out[0] = Math.min(out[0], 0.15);
        if (part === "collar" && !S.kid && spec.bare) return;
        // the armpit and the flank the arm hangs against; under the chest or the bust
        const da = Math.hypot(ax - (S.AX - 0.80 * R), 0.8 * (Y - (S.shoulderY - 1.55 * R)));
        out[0] += (S.kid ? 0.24 : 0.10) * gss(da, 0.60 * R) + (S.kid ? 0.20 : 0.12) * sm01((ax - 0.80 * S.W) / (0.2 * S.W)) * sm01((S.shoulderY - 1.2 * R - Y) / 0.05) * sm01((k - 0.25) / 0.2);
        if (z > 0) out[0] += (S.bust > 0.5 ? 0.055 : 0.12 * Math.min(1.4, S.pec)) * gss(k - (S.bust > 0.5 ? S.bustK - 0.125 : 0.70), S.bust > 0.5 ? 0.050 : 0.028) * sm01((0.88 * S.W - ax) / 0.08) * sm01((ax - 0.02) / 0.05);
        if (bareSkin) { out[0] += 0.35 * gss(x, 0.012) * gss(k - 0.375, 0.012) * (z > 0 ? 1 : 0); if (S.kid) out[1] = 0.10 * gss(k - 1.1, 0.2); }
        else if (cloth) out[2] = Math.min(1, 0.75 * gss(k - 0.20, 0.12) * (0.35 + 0.65 * sm01(ax / S.W)) + 0.60 * gss(Math.hypot(ax - (S.AX - 0.7 * R), Y - (S.shoulderY - 1.0 * R)), 0.85 * R) + 0.02) * (S.bust > 0.5 ? 0.7 : 1);
      });
    }
    if (!paint && (spec.skinny || (part === "collar" && spec.bare))) {
      // (the fillet under the neck starts as the neck itself)
      const D = g.attributes.bodyFx.array, C = part === "collar";
      for (let i = 0; i < nUsed; i++) { const q = i * 4; D.set(CBZ.skinRec(C ? 0.35 * D[q] / 255 : Math.min(0.7, D[q] / 255), D[q + 1] / 255, 0), q); }
    }
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.parameters = { width: box.w, height: box.h, depth: box.d };   // the box this part replaced
    if (lining.length) g.setIndex(ixOf(idx));
    g.userData.torso = { part, box, sk: skinK, origin: oy, face: Fc.slice(0, nUsed), u: Uq.slice(0, nUsed), v: Vq.slice(0, nUsed), rings: rings.length, nq };
    g.name = "torso~" + part + "~" + lod;
    g._shared = true;
    if (lod >= 2) kin(g, part + (!paint && (spec.skinny || spec.bare) ? " skin" : "") + (paint ? "|" + paint.key : ""), KIN_TOL * 1.2);
    if (TORSO_GEO[key]) return TORSO_GEO[key];                     // (somebody could not wait for it)
    return (TORSO_GEO[key] = g);
  }
  // over the shoulders' level a grown trunk, and what is worn on it, falls outward as the arm does
  const armK = (S) => S.armK || (S.armK = limbAspect({ kind: "armUp", shape: "M", w: 2 * S.R, len: S.P.armUp - LIMB_TUCK }, 1) / 100);
  const fallAt = (S, x) => shoulderFall((Math.abs(x) - S.AX) / S.R, armK(S));
  // (proud: over the arm's round top a shirt lies on it and not in it)
  function shoulderSlope(S, g, oy, proud) {
    const P = g.attributes.position, N = g.attributes.normal, y0 = S.shoulderY - oy, e = 0.004;
    for (let i = 0; i < P.count; i++) {
      const dy = P.getY(i) - y0, x = P.getX(i); if (dy <= 0 || Math.abs(x) < S.AX - 1.2 * S.R) continue;
      const k = fallAt(S, x), dk = (fallAt(S, x + e) - fallAt(S, x - e)) / (2 * e), ny = N.getY(i) / k, nx = N.getX(i) - dy * dk * ny, nz = N.getZ(i), l = Math.hypot(nx, ny, nz) || 1;
      P.setY(i, y0 + dy * k + proud * sm01((Math.abs(x) - S.AX) / S.R + 1.1) * sm01(dy / (0.6 * S.R))); N.setXYZ(i, nx / l, ny / l, nz / l);
    }
  }
  /* THE HIPS GO WITH THE LEGS. A grown body's are skinned to them: each point follows
     each thigh by a share w, all of it under the leg line (there it lies inside the
     thigh), none of it at the belt. A turn about the hip joint is the same two shapes
     for every angle (one weighed by cos - 1, one by sin), so two morphs a leg are the
     exact skinning, however far it bends: a stride, a squat, a chair. */
  const hipsFollow = () => CBZ.deviceClass !== "phone" && CBZ.CONFIG.CHAR_PELVIS_FOLLOW !== false;
  function hipShare(S, x, y, side) {
    const line = legLine(S, Math.abs(x), side), top = S.pTop - 0.8 * S.m;
    return 1 - sm01((y - line) / Math.max(0.02, top - line));
  }
  function hipSkin(g, S, oy) {
    const P = g.attributes.position, N = g.attributes.normal, n = P.count, tp = [], tn = [];
    for (const s of [-1, 1]) {
      const A = new Float32Array(n * 3), B = new Float32Array(n * 3), An = new Float32Array(n * 3), Bn = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const x = P.getX(i), y = P.getY(i) + oy, z = P.getZ(i), w = hipShare(S, x, y, z < 0 ? -1 : 1) * sm01((s * x / CM + 1.4) / 4.6);
        if (w < 1e-4) continue;
        const dy = y - S.hipY, k = i * 3, ny = N.getY(i), nz = N.getZ(i);
        A[k + 1] = w * dy; A[k + 2] = w * z; B[k + 1] = -w * z; B[k + 2] = w * dy;
        An[k + 1] = w * ny; An[k + 2] = w * nz; Bn[k + 1] = -w * nz; Bn[k + 2] = w * ny;
      }
      tp.push(new THREE.BufferAttribute(A, 3), new THREE.BufferAttribute(B, 3)); tn.push(new THREE.BufferAttribute(An, 3), new THREE.BufferAttribute(Bn, 3));
    }
    g.morphAttributes.position = tp; g.morphAttributes.normal = tn; g.morphTargetsRelative = true; g.userData.pelvisFollow = 2;
  }
  /* ---- PELVIS HIP-FOLLOW ARTICULATION (glute/hip skinning via 4 morphs) ----
     A rigid pelvis detaches from flexing thighs (leaving a hanging cheek lump)
     and lets extending thighs stab through the lower back of swimwear/pants.
     Baking 4 relative morph targets on near-LOD pelvis geometries (left/right
     flex forward & extend backward around the hip pivot) lets each cheek and
     outer hip deform smoothly with its own femur in walk, run, crouch and sit
     — while far-LOD (lod>=2) stays unmorphed so distant crowds keep pooling. */
  const PELV_MAX_FWD = 0.85, PELV_MAX_BACK = 0.62;
  function pelvisFollowMorphs(g, S, oy) {
    const pos = g.attributes.position, nor = g.attributes.normal;
    if (!pos || !nor) return;
    const n = pos.count, hy = S.hipY - oy, pk = S.pk || 1;
    const hipSpan = Math.max(0.05, S.hipOut || (S.pw || 0.25));
    const yTopLock = S.pTop - 0.012 * pk;
    const yBotFull = S.hipY - 0.072 * pk;
    const ySpan = Math.max(0.05, yTopLock - yBotFull);
    const defs = [
      { side: -1, ang: -PELV_MAX_FWD },
      { side: -1, ang: PELV_MAX_BACK },
      { side: 1, ang: -PELV_MAX_FWD },
      { side: 1, ang: PELV_MAX_BACK },
    ];
    const tp = [], tn = [];
    for (let d = 0; d < defs.length; d++) {
      const side = defs[d].side, ang = defs[d].ang;
      const dp = new Float32Array(n * 3), dn = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const x = pos.getX(i), py = pos.getY(i), z = pos.getZ(i);
        const y = py + oy;
        const u = (side * x) / hipSpan;
        const sw = sm01((u + 0.14) / 0.42);
        if (sw <= 1e-4) continue;
        const tY = cl01((yTopLock - y) / ySpan);
        if (tY <= 1e-4) continue;
        // Gentle, natural anatomical glute follow:
        // - Back extension (ang > 0): broad lift keeping lower hem cleanly over extending thigh
        // - Forward flexion (ang < 0): pivot near upper glute origin (hy + 0.052*pk) so the
        //   entire cheek stretches smoothly forward/downward without peaking backward at hipY
        let vw;
        if (ang > 0) {
          vw = Math.pow(tY, 1.02) * (z < 0 ? 0.54 : 0.34);
        } else {
          vw = Math.pow(tY, 1.10) * (z < 0 ? 0.52 : 0.62);
        }
        const th = ang * sw * vw;
        const cs = Math.cos(th), sn = Math.sin(th);
        const pivY = (ang < 0 && z < 0) ? (hy + 0.052 * pk * sm01(-z / (0.08 * pk))) : hy;
        const dy = py - pivY;
        let ny = pivY + dy * cs - z * sn;
        let nz = dy * sn + z * cs;
        // Volume-conserving glute stretch on hip flexion (softens cheek projection
        // evenly across the dome as gluteus maximus lengthens over the flexed hip)
        if (z < -0.01 && ang < 0) {
          const backK = sm01(-z / (0.13 * pk));
          nz += 0.022 * pk * sw * Math.pow(tY, 1.05) * backK;
        }
        dp[i * 3] = 0;
        dp[i * 3 + 1] = ny - py;
        dp[i * 3 + 2] = nz - z;
        const nx0 = nor.getX(i), ny0 = nor.getY(i), nz0 = nor.getZ(i);
        dn[i * 3] = 0;
        dn[i * 3 + 1] = (ny0 * cs - nz0 * sn) - ny0;
        dn[i * 3 + 2] = (ny0 * sn + nz0 * cs) - nz0;
      }
      tp.push(new THREE.BufferAttribute(dp, 3));
      tn.push(new THREE.BufferAttribute(dn, 3));
    }
    g.morphAttributes.position = tp;
    g.morphAttributes.normal = tn;
    g.morphTargetsRelative = true;
    g.userData.pelvisFollow = true;
  }
  /* A CUT IS PUT ON WITH ITS WEIGHTS. A body built far off has hips without the four shapes; dressed again up close it was
     handed the ones that have them, and a mesh whose geometry has shapes and which has no weights throws in the renderer:
     one such man in sight and the whole frame was not drawn. */
  function wearPart(m) {
    const g = m.geometry = partGeometry(m), MA = g && g.morphAttributes && g.morphAttributes.position;
    if (!MA || !MA.length) { if (m.morphTargetInfluences) m.morphTargetInfluences = undefined; return; }
    if (!m.morphTargetInfluences || m.morphTargetInfluences.length !== MA.length) m.updateMorphTargets();
    if (g.userData.pelvisFollow && m._cbzPelvRig) m.onBeforeRender = pelvisFollowRender;
  }
  function pelvisFollowSync(mesh) {
    const g = mesh && mesh.geometry;
    const has = !!(g && g.morphAttributes && g.morphAttributes.position && g.morphAttributes.position.length >= 4);
    if (!has || CBZ.CONFIG.CHAR_PELVIS_FOLLOW === false) {
      if (mesh && mesh.morphTargetInfluences) {
        for (let i = 0; i < mesh.morphTargetInfluences.length; i++) mesh.morphTargetInfluences[i] = 0;
      }
      return;
    }
    if (!mesh.morphTargetInfluences || mesh.morphTargetInfluences.length < 4) mesh.updateMorphTargets();
    const inf = mesh.morphTargetInfluences;
    if (!inf || inf.length < 4) return;
    const pr = mesh._cbzPelvRig;
    if (!pr || !pr.ll || !pr.rl || !pr.body) { inf[0] = inf[1] = inf[2] = inf[3] = 0; return; }
    const bx = pr.body.rotation.x || 0;
    const aL = (pr.ll.rotation.x || 0) - bx;
    const aR = (pr.rl.rotation.x || 0) - bx;
    if (g.userData.pelvisFollow === 2) { inf[0] = Math.cos(aL) - 1; inf[1] = Math.sin(aL); inf[2] = Math.cos(aR) - 1; inf[3] = Math.sin(aR); return; }
    inf[0] = aL < 0 ? Math.min(1.15, -aL / PELV_MAX_FWD) : 0;
    inf[1] = aL > 0 ? Math.min(1.15, aL / PELV_MAX_BACK) : 0;
    inf[2] = aR < 0 ? Math.min(1.15, -aR / PELV_MAX_FWD) : 0;
    inf[3] = aR > 0 ? Math.min(1.15, aR / PELV_MAX_BACK) : 0;
  }
  function pelvisFollowRender(renderer, scene, camera) { pelvisFollowSync(this); fleshSeen(this, camera); }
  /* THE FLESH GOES WITH THE ARM. Trunk and arm are two stiff shapes that meet at rest: held
     forward or up, the arm's round top stood out of the shoulder as a ball, and the edge of
     the sleeve stayed where it had been. Whoever is near and has an arm away from his side
     gets shapes of his own, moved point by point. A point takes a share of the arm's turn,
     none of it on the trunk, all of it a hand down the arm, and shirt, sleeve and jacket
     take the same, so what lay on what still does. The side the arm goes to takes more and
     sooner, and stays round (the shoulder closes over the chest); the side it leaves is
     drawn straight (the fold of the armpit, the edge of the back). With it the shoulder
     rises, the shoulder blade swings out, the chest is drawn up, the biceps thickens as the
     elbow bends, and what is soft comes after the body by some millimetres.
     The shapes are worn for the one drawing and no longer: nothing else in the game ever
     finds them on him. Grown bodies only. */
  const FLESH = { near: 12, most: CBZ.deviceClass === "phone" ? 3 : 6, on: [], seen: [], stamp: 0, lists: new Map(), made: 0, scene: null };
  const BRAWN = { slim: 0.7, average: 0.85, athletic: 1.15, muscular: 1.45, big: 1.35, stocky: 0.9, heavy: 0.6, obese: 0.45 };
  // the share: what every point has, more further out, more further down (and more so below the pivot), more on the side the arm goes to (lengths in shoulder radii)
  // (level: with the arm up to there; high: straight up. The round between the top and the side the arm goes to is pushed together: these leave it a third of its length, or it runs over itself)
  const TAKE = { level: [0.38, 0.08, 0.16, 0.27, 0.20], high: [0.34, 0.06, 0.10, 0.27, 0.08] };
  const RIBS = 0.62;
  /* WITH THE ARM UP PAST THE HEAD the outline runs from the arm down into the flank (the broad
     muscle of the back, the side seam of a shirt). OVERHEAD is that line, how far out from the
     pivot by height (both in shoulder radii); what stands out past it is drawn in, what lies
     inside it is drawn out, arm and trunk by the same rule. */
  const OVERHEAD = pchip([-4.6, -3.2, -2.0, -1.1, -0.4, 0.3, 1.0, 1.6], [-0.37, -0.27, -0.10, 0.12, 0.42, 0.72, 0.92, 1.0]);
  const _ov = [0, 0, 0];
  // how far a point goes out (o: how far out it is, h: how high), and how that changes with the one and the other
  function overhead(o, h, tilt) {
    const v = _ov; v[0] = v[1] = v[2] = 0; if (h > 1.6 || h < -4.6 || o < -1.35) return v;
    const a = h > -0.7 ? (h + 0.7) / 2.3 : (-0.7 - h) / 3.9, k = 0.85 * (1 - sm01(a)), dk = -0.85 * 6 * a * (1 - a) / (h > -0.7 ? 2.3 : -3.9), b = o + 1.35, m = b >= 1 ? 1 : sm01(b), dm = b >= 1 ? 0 : 6 * b * (1 - b);
    const e = 0.02, O = OVERHEAD(h) + Math.max(0, h) * tilt, dO = (OVERHEAD(Math.min(1.6, h + e)) - OVERHEAD(Math.max(-4.6, h - e))) / (2 * e) + (h > 0 ? tilt : 0), g = O - o;
    v[0] = k * m * g; v[1] = k * (dm * g - m); v[2] = m * (dk * g + k * dO); return v;
  }
  // how a small shift of points E(x, y, z, out), d there, turns a slope n
  const _e0 = [0, 0, 0];
  function shiftTurn(E, x, y, z, d, nx, ny, nz, o, k) {
    const e = 0.004;
    _e0[0] = _e0[1] = _e0[2] = 0; E(x + e, y, z, _e0); o[k] = -((_e0[0] - d[0]) * nx + (_e0[1] - d[1]) * ny + (_e0[2] - d[2]) * nz) / e;
    _e0[0] = _e0[1] = _e0[2] = 0; E(x, y + e, z, _e0); o[k + 1] = -((_e0[0] - d[0]) * nx + (_e0[1] - d[1]) * ny + (_e0[2] - d[2]) * nz) / e;
    _e0[0] = _e0[1] = _e0[2] = 0; E(x, y, z + e, _e0); o[k + 2] = -((_e0[0] - d[0]) * nx + (_e0[1] - d[1]) * ny + (_e0[2] - d[2]) * nz) / e;
  }
  // the shoulder itself as the arm goes up: it rises, and the muscle over it thickens (from the pivot, in the trunk's frame; the arm's points and the trunk's alike)
  const shoulderUp = (R, side, brawn) => (x, y, z, o) => {
    const dx = side * x / R, dy = y / R, l = Math.hypot(x, z) || 1, k = 0.24 * R * sm01((dy + 0.9) / 1.3) * gss(dx + 0.35, 1.5) * sm01((dx + 1.75) / 0.9), m = 0.085 * brawn * R * gss(dy + 0.45, 0.85) * sm01((dx + 0.6) / 1.0);
    o[0] = m * x / l; o[1] = k; o[2] = m * z / l; return k + m > 1e-4;
  };
  // what moves of a shape: which points, where they lie from the arm's pivot and how they are turned; how far the arm may take them and how that runs out; two ways of their own (each a shift and a turn)
  function fleshList(key, g, ox, oy, side, lim, E1, E2, own, share) {
    const P = g.attributes.position, N = g.attributes.normal, I = [], F = [], e = 0.004, two = new Array(12), d = [0, 0, 0];
    for (let i = 0; i < P.count; i++) {
      const X = P.getX(i), x = X - ox, y = P.getY(i) - oy, z = P.getZ(i), nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
      if (side && (side > 0 ? X < 0 : X >= 0)) continue;
      const w = lim(x, y), a = E1 && E1(x, y, z, d); two.fill(0);
      if (a) { two[0] = d[0]; two[1] = d[1]; two[2] = d[2]; shiftTurn(E1, x, y, z, d, nx, ny, nz, two, 3); }
      const b = E2 && E2(x, y, z, d); if (b) { two[6] = d[0]; two[7] = d[1]; two[8] = d[2]; shiftTurn(E2, x, y, z, d, nx, ny, nz, two, 9); }
      const c = own && own(x, y, z, nx, ny, nz, two);
      if (w < 0.002 && !a && !b && !c && !(side && side * x > -1.35 * lim.R && y > -4.6 * lim.R)) continue;
      I.push(i); F.push(x, y, z, nx, ny, nz, w, (lim(x + e, y) - lim(x - e, y)) / (2 * e), (lim(x, y + e) - lim(x, y - e)) / (2 * e), 0, ...two);
    }
    const L = { g, i: new Uint16Array(I), f: new Float32Array(F), ox, oy }; if (share) ownSlopes(L, g, share);
    return fleshKeep(key, L);
  }
  // (six bodies, a dozen shapes each)
  function fleshKeep(key, L) { FLESH.made++; if (FLESH.lists.size > 120) FLESH.lists.delete(FLESH.lists.keys().next().value); FLESH.lists.set(key, L); return L; }
  // at rest the edge of a shirt is lit as the arm beside it. With the arm gone it has the slopes of its own cloth, measured off the faces as the first way leaves them
  function ownSlopes(L, g, share) {
    const P0 = g.attributes.position.array, P = Float32Array.from(P0), N = g.attributes.normal.array, I = g.index.array, F = L.f, n = P.length / 3, key = new Int32Array(n), m = weld(P0, n, key), A = new Float32Array(m * 3), on = new Uint8Array(m), W = new Float32Array(L.i.length);
    for (let j = 0, o = 0; j < L.i.length; j++, o += 22) { const k = L.i[j] * 3; W[j] = share(F[o], F[o + 1]); P[k] += F[o + 10]; P[k + 1] += F[o + 11]; P[k + 2] += F[o + 12]; if (W[j] > 0) on[key[L.i[j]]] = 1; }
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; if (!on[key[I[t]]] && !on[key[I[t + 1]]] && !on[key[I[t + 2]]]) continue;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = 0.25 * Math.hypot(x, y, z);
      for (let q = 0; q < 3; q++) { const i = I[t + q], k = i * 3, w = key[i] * 3; if (x * N[k] + y * N[k + 1] + z * N[k + 2] > l) { A[w] += x; A[w + 1] += y; A[w + 2] += z; } }      // (the rim inside the armhole is another surface)
    }
    for (let j = 0, o = 0; j < L.i.length; j++, o += 22) {
      const w = W[j], k = L.i[j] * 3, q = key[L.i[j]] * 3, l = Math.hypot(A[q], A[q + 1], A[q + 2]); if (w <= 0 || l < 1e-9) continue;
      for (let r = 0; r < 3; r++) F[o + 13 + r] += (A[q + r] / l - N[k + r] - F[o + 13 + r]) * w;
    }
    return L;
  }
  // an arm's: the biceps, and the shoulder
  function armFlesh(g, oy, S, len, side, hang) {
    const key = "a|" + g.id + "|" + side, had = FLESH.lists.get(key); if (had && had.g === g) return had;
    const R = S.R, c = Math.cos(hang), s = Math.sin(hang) * side, brawn = (BRAWN[S.P.physique] || 0.85) * (S.fem ? 0.6 : 1), up = shoulderUp(R, side, brawn);
    const E1 = (x, y, z, o) => { const t = -y / len, l = Math.hypot(x, z); if (t < 0 || l < 1e-5) return false; const a = Math.atan2(x, z), v = (0.125 * gss(t - 0.50, t < 0.50 ? 0.26 : 0.20) * gss(a, 1.15) - 0.035 * gss(t - 0.50, 0.24) * gss(Math.abs(a) - Math.PI, 1.1)) * R * brawn; o[0] = v * x / l; o[1] = 0; o[2] = v * z / l; return t > 0.70 || Math.abs(v) > 1e-5; };
    const E2 = (x, y, z, o) => { const on = up(c * x - s * y, s * x + c * y, z, o), a = o[0], b = o[1]; o[0] = c * a + s * b; o[1] = -s * a + c * b; return on; };
    return fleshList(key, g, 0, -oy, 0, (x, y) => (y > -3.4 * R ? 1 : 0), E1, E2);
  }
  // the trunk's, one side of it: it runs out under the armpit and toward the middle; the shoulder, the blade and the chest as the arm goes up; what is soft on it, by height
  // (under: he has a jacket over it. It goes the jacket's way and keeps inside it)
  function trunkFlesh(g, S, side, under) {
    const key = "t|" + g.id + "|" + side + (under ? "u" : ""), had = FLESH.lists.get(key); if (had && had.g === g) return had;
    const R = S.R, oy = g.userData.torso.origin, brawn = (BRAWN[S.P.physique] || 0.85) * (S.fem ? 0.6 : 1), up = shoulderUp(R, side, brawn), T = g.userData.torso, coat = T.part === "jacket", sk = T.sk || 0.5;
    const cx = (S.fem ? 8.4 : 8.8) * CM * S.kx, cy = S.base + (S.bust > 0.5 ? S.bustK : S.pecK) * S.sp - S.shoulderY, bx = 9 * CM * S.kx, by = 9 * S.m, front = (z) => sm01((z - S.nZc) / (0.35 * S.D));
    const lift = (S.fem ? 1.4 : 0.5) * CM, flat = (S.fem ? 0.80 * S.bust : 0.35) * CM, hang = S.fem ? Math.min(1.15, S.bust) : cl01(1.1 * S.fat - 0.2) * 0.7, paunch = S.fem ? 0 : cl01(S.fat) * 0.9, py = S.base + 17 * S.m - S.shoulderY;
    const blade = (x, y, z) => (S.fem ? 0.13 : 0.17) * R * gss(y / R + 0.55, 0.85) * gss(side * x / R + 0.72, 0.52) * (1 - sm01((z / S.D + 0.30) / 0.22));
    // (b the foot of the shoulder blade, k its outer edge and the muscle that runs from it into the arm)
    const E1 = (x, y, z, o) => {
      const on = up(x, y, z, o), ax = side * x + S.AX, k = blade(x, y, z), w = front(z) * gss(ax - cx, bx) * gss(y - cy, by), b = (S.fem ? 0.15 : 0.24) * R * gss(y / R + 2.5, 1.5) * sm01((ax / S.W - 0.35) / 0.5) * (1 - sm01((z / S.D + 0.1) / 0.8));
      const c = !bareShoulder(sk) ? 0.0055 * S.vs * sm01((y / R + 0.2) / 0.5) * sm01((side * x / R + 1.2) / 0.6) / (Math.hypot(x, y, z) || 1) : 0;      // (cloth over a rounder shoulder)
      o[0] += side * 0.85 * b + c * x; o[1] += lift * w + c * y; o[2] += c * z - flat * w - 0.45 * b - k; return on || w > 0.01 || b > 1e-4 || k > 1e-4;
    };
    const E2 = (x, y, z, o) => { const f = front(z), v = f <= 0 ? 0 : Math.min(1, f * (hang * gss(side * x + S.AX - cx, bx) * gss(y - cy, by) + paunch * gss(y - py, 9 * S.m))); o[0] = o[2] = 0; o[1] = v; return v > 0.01; };
    // (the arm goes with its sleeve; out of a top with none it goes alone. And where it hung before the edge of his shirt, front and back stood off it: they come down on the arm that leaves)
    const none = !coat && sleeveless(sk), low = none ? 1.15 : bareShoulder(sk) ? 2.1 : 2.6, over = none ? 1.2 : bareShoulder(sk) ? 1.5 : 1.9, out = (x, y) => sm01((y / R + low) / over) * sm01((2.0 + side * x / R) / 1.3); out.R = R;
    const shell = coat || under;
    const close = (x, y, z, nx, ny, nz, o) => {
      const d = y / R, ax = side * x + S.AX, sd = z < 0 ? -1 : 1, Y = y + S.shoulderY;
      if (under) { const h = 0.6 * CM * Math.max(1 - front(z), sm01((ax - 0.55 * S.W) / (0.2 * S.W))); o[0] -= h * nx + side * Math.max(0, ax - S.AX - (JACKET_EDGE(Math.max(-1.75, Math.min(1.1, d))) - 0.35) * R) * sm01((d + 2.9) / 0.9) * (1 - sm01((d - 0.4) / 0.6)); o[1] -= h * ny; o[2] -= h * nz; }
      if (d < -1.9 || d > 0.9 || ax < S.AX - 1.7 * R) return under;
      const hl = shell ? null : armhole(S, Y, sk), hx = shell ? S.AX + JACKET_EDGE(d) * R : hl ? hl.x : S.AX - 0.32 * R, reach = sd > 0 ? 0.95 : 0.50, w = sm01((ax - hx + reach * R) / ((reach - 0.10) * R)) * sm01((d + 1.9) / 0.9); if (w <= 0) return under;
      const at = Math.max(ax, hx - 0.12 * R), q = (shell ? sleeveZ(S, at, Y, sd) + (under ? -0.0080 : 0.0036) * S.vs : (armAt(S, Y, at, sd, sk) || 0) + 0.0016 * S.vs) * (sd > 0 ? 0.985 : 0.95); if (q < 0.02 || sd * z <= q) return under;
      const dx = at - S.AX + Math.min(0, y) * (S.P.armOutZ || 0), l = Math.hypot(dx, Math.max(0, y), q) || 1;
      o[2] += (sd * q - z + blade(x, y, z)) * w; o[3] += (side * dx / l - nx) * w; o[4] += (Math.max(0, y) / l - ny) * w; o[5] += (sd * q / l - nz) * w; return true;
    };
    return fleshList(key, g, side * S.AX, S.shoulderY - oy, side, out, E1, E2, close, (x, y) => sm01((side * x / R + 2.1) / 0.7) * sm01((y / R + 2.7) / 0.9) * (1 - sm01((y / R - 0.25) / 0.45)));
  }
  /* THE ELBOW is one piece: toward the joint each half of the arm is turned to meet the other
     at half the bend, on the outer side; in the crook they press together as they are. (dn: how
     far a point is from the joint along its own half, sg: which half) */
  const ELBOW = 8.5 * CM, _el = [0, 0, 0, 0];
  function elbowTurn(dn, sg, y, z, ny, nz, bend) {
    const o = _el; o[0] = y; o[1] = z; o[2] = ny; o[3] = nz; if (dn >= ELBOW) return o;
    if (dn < -1e-4) { const k = 0.40 * sm01(bend / 0.7); o[0] = y - k * dn * sg; o[1] = z - k * z; return o; }      // (the round end inside)
    if (z >= 0) return o;
    const f = 0.5 * bend * (dn <= 0 ? 1 : 1 - Math.sqrt(dn / ELBOW)), s = Math.sin(f) * sg, c = Math.cos(f), e = 1 + 0.06 * Math.sin(f);
    o[0] = y + z * s * e; o[1] = z * c * e - 0.55 * Math.max(0, dn) * s * sg * Math.min(1, -z / (4 * CM)); o[2] = ny * c + nz * s; o[3] = nz * c - ny * s; return o;
  }
  // the lower half's
  function foreFlesh(g, oy) {
    const key = "f|" + g.id, had = FLESH.lists.get(key); if (had && had.g === g) return had;
    const P = g.attributes.position, N = g.attributes.normal, I = [], F = [];
    for (let i = 0; i < P.count; i++) { const y = P.getY(i) - oy; if (y > -ELBOW) { I.push(i); F.push(P.getX(i), y, P.getZ(i), N.getX(i), N.getY(i), N.getZ(i)); } }
    return fleshKeep(key, { g, i: new Uint16Array(I), f: new Float32Array(F), oy });
  }
  function foreMove(L, g, H) {
    const F = L.f, I = L.i, P = g.attributes.position.array, N = g.attributes.normal.array, c = Math.cos(H.turn), s = Math.sin(H.turn);
    for (let j = 0, o = 0; j < I.length; j++, o += 6) { const k = I[j] * 3, x = F[o], z = F[o + 2], nx = F[o + 3], nz = F[o + 5], X = c * x + s * z, M = c * nx + s * nz, e = elbowTurn(-F[o + 1], -1, F[o + 1], c * z - s * x, F[o + 4], c * nz - s * nx, H.bend); P[k] = c * X - s * e[1]; P[k + 1] = e[0] + L.oy; P[k + 2] = s * X + c * e[1]; N[k] = c * M - s * e[3]; N[k + 1] = e[2]; N[k + 2] = s * M + c * e[3]; }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  }
  /* moves them. Every point turns about one line through the pivot by its share of the
     arm's angle. The turn is mixed from two: one that keeps the point's distance from the
     line (what is pushed together stays round) and one straight across (what is drawn out
     is taut). The arm's own points are given what is LEFT to the trunk, turned back. */
  function fleshMove(L, g, H, arm, f1, f2) {
    const F = L.f, I = L.i, P = g.attributes.position.array, N = g.attributes.normal.array, ox = L.ox, oy = L.oy, A = H.a;
    const X = arm ? H.Y : H.X, M = arm ? H.mA : H.m, G = arm ? H.gA : H.g, t = arm ? H.U : H.T, sg = arm ? -1 : 1;
    const x0 = X[0], x1 = X[1], x2 = X[2], m0 = M[0], m1 = M[1], m2 = M[2], g0 = G[0], g1 = G[1], g2 = G[2], t0 = t[0], t1 = t[1], t2 = t[2], c1 = H.c - 1, s1 = H.s * sg, c2 = H.c2 - 1, s2 = H.s2 * sg, iR = 1 / H.r, all = H.all, dn = H.dn, v0 = arm ? H.v[0] : 0, v1 = arm ? H.v[1] : iR;
    const top = H.over, B = arm ? H.BA : H.B, b0 = B[0], b1 = B[1], b2 = B[2], b3 = B[3], u0 = B[4], u1 = B[5], u2 = B[6], u3 = B[7];
    for (let j = 0, o = 0, n = I.length; j < n; j++, o += 22) {
      let x = F[o], y = F[o + 1], z = F[o + 2], nx = F[o + 3], ny = F[o + 4], nz = F[o + 5]; const p = 0.45 - v0 * x - v1 * y, q = all + g0 * x + g1 * y + g2 * z + dn * (p <= 0 ? 0 : p >= 0.9 ? p - 0.45 : p * p / 1.8), lead = m0 * x + m1 * y + m2 * z, lim = F[o + 6] * A;
      if (f1 !== 0) { x += f1 * F[o + 10]; y += f1 * F[o + 11]; z += f1 * F[o + 12]; nx += f1 * F[o + 13]; ny += f1 * F[o + 14]; nz += f1 * F[o + 15]; }
      if (f2 !== 0) { x += f2 * F[o + 16]; y += f2 * F[o + 17]; z += f2 * F[o + 18]; nx += f2 * F[o + 19]; ny += f2 * F[o + 20]; nz += f2 * F[o + 21]; }
      if (lim > 0) {
        let w = q <= 0 ? 0 : q >= 1 ? 1 : q * q * (3 - 2 * q), d = q <= 0 || q >= 1 ? 0 : 6 * q * (1 - q); if (arm) { w = 1 - w; d = -d; }
        // (there are ribs under it. The arm comes out THROUGH the side it goes to: under the collar bone the chest stays where it is; on the side it leaves, what lies under the armpit gives half as much)
        let r = 1, r0 = 0, r1 = 0; if (!arm) { const go = lead > 0, sp = go ? 0.6 : -0.6, a = lead / sp > 1 ? 1 : lead / sp, e = (F[o + 1] * iR + (go ? -0.25 : 1.45)) / (go ? 0.75 : 1.1), b = e <= 0 ? 0 : e >= 1 ? 1 : e * e * (3 - 2 * e), f = (go ? 1 : RIBS) * a * a * (3 - 2 * a); r = 1 - f * (1 - b); r0 = a < 1 ? -(go ? 6 : 6 * RIBS) * a * (1 - a) / sp * (1 - b) : 0; r1 = e > 0 && e < 1 ? f * 6 * e * (1 - e) / (go ? 0.75 : 1.1) * iR : 0; }
        const v = w * lim * r;
        if (v > 1e-4) {
          d *= lim * r; const z0 = w * lim, dp = dn * (p <= 0 ? 0 : p >= 0.9 ? 1 : p / 0.9), k0 = d * (g0 - dp * v0) + w * r * A * F[o + 7] + z0 * r0 * m0, k1 = d * (g1 - dp * v1) + w * r * A * F[o + 8] + z0 * (r0 * m1 + r1), k2 = d * g2 + z0 * r0 * m2;
          const kp = lead > 0.89 ? 1 : lead < -1.1 ? 0.1 : 0.6 + 0.45 * lead, kl = 1 - kp, hc = 1 + v * c2, hs = v * s2, l2 = hc * hc + hs * hs, cp = (hc * hc - hs * hs) / l2, sp = 2 * hc * hs / l2, r2 = 2 * s2 / l2;
          const C = kl * (1 + v * c1) + kp * cp, Q = kl * v * s1 + kp * sp, dC = kl * c1 - kp * sp * r2, dQ = kl * s1 + kp * cp * r2, h = x * x0 + y * x1 + z * x2;
          const ax = x - h * x0, ay = y - h * x1, az = z - h * x2, bx = x1 * z - x2 * y, by = x2 * x - x0 * z, bz = x0 * y - x1 * x, ux = dC * ax + dQ * bx + t0, uy = dC * ay + dQ * by + t1, uz = dC * az + dQ * bz + t2;
          x = h * x0 + C * ax + Q * bx + v * t0; y = h * x1 + C * ay + Q * by + v * t1; z = h * x2 + C * az + Q * bz + v * t2;
          let ss = C * C + Q * Q; if (ss < 0.06) ss = 0.06; const ci = C / ss, qi = Q / ss, nh = nx * x0 + ny * x1 + nz * x2, kh = k0 * x0 + k1 * x1 + k2 * x2;
          const ex = nx - nh * x0, ey = ny - nh * x1, ez = nz - nh * x2, rx = nh * x0 + ci * ex + qi * (x1 * nz - x2 * ny), ry = nh * x1 + ci * ey + qi * (x2 * nx - x0 * nz), rz = nh * x2 + ci * ez + qi * (x0 * ny - x1 * nx);
          const fx = k0 - kh * x0, fy = k1 - kh * x1, fz = k2 - kh * x2, ix = kh * x0 + ci * fx + qi * (x1 * k2 - x2 * k1), iy = kh * x1 + ci * fy + qi * (x2 * k0 - x0 * k2), iz = kh * x2 + ci * fz + qi * (x0 * k1 - x1 * k0);
          let den = 1 + ix * ux + iy * uy + iz * uz; if (den < 0.4) den = 0.4; const e = (rx * ux + ry * uy + rz * uz) / den;
          nx = rx - ix * e; ny = ry - iy * e; nz = rz - iz * e;
        }
      }
      if (top > 0) {
        const vo = overhead((b0 * x + b1 * y + b2 * z + b3) * iR, (u0 * x + u1 * y + u2 * z + u3) * iR, H.tilt), s = top * vo[0] * H.r;
        if (s !== 0) { const go = top * vo[1], gh = top * vo[2], e = (b0 * nx + b1 * ny + b2 * nz) / Math.max(0.12, 1 + go); x += b0 * s; y += b1 * s; z += b2 * s; nx -= e * (go * b0 + gh * u0); ny -= e * (go * b1 + gh * u1); nz -= e * (go * b2 + gh * u2); }
      }
      if (arm && y < H.fore + ELBOW && H.bend > 0) { const e = elbowTurn(y - H.fore, 1, y, z, ny, nz, H.bend); y = e[0]; z = e[1]; ny = e[2]; nz = e[3]; }
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1), k = I[j] * 3;
      P[k] = x + ox; P[k + 1] = y + oy; P[k + 2] = z; N[k] = nx * l; N[k + 1] = ny * l; N[k + 2] = nz * l;
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  }
  // a shape of his own over a shared one: the same cloth, faces and record, points and slopes to move
  function fleshOf(base) {
    const g = new THREE.BufferGeometry();
    for (const k in base.attributes) { const A = base.attributes[k]; if (k !== "position" && k !== "normal") { g.setAttribute(k, A); continue; } const B = new THREE.BufferAttribute(new Float32Array(A.array), 3); if (THREE.DynamicDrawUsage) B.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, B); }
    g.setIndex(base.index); g.name = base.name; g.userData = base.userData; g._shared = true; g._fleshOf = base;
    if (base.morphTargetsRelative) { g.morphTargetsRelative = true; for (const k in base.morphAttributes) g.morphAttributes[k] = base.morphAttributes[k]; }      // (a jacket's skirt over the thighs)
    if (!base.boundingSphere) base.computeBoundingSphere(); g.boundingSphere = base.boundingSphere.clone(); g.boundingSphere.radius += 0.35;
    return g;
  }
  // (what is shared stays with the shape it is from: disposed of with it, its buffers would go too)
  function fleshFree(g) { if (!g) return; for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k); g.setIndex(null); g.morphAttributes = {}; g.dispose(); }
  // an arm: how far it has turned and about which line, which way it goes, how much its elbow is bent
  const _fq = new THREE.Matrix4(), _fD = new Float32Array(9);
  function armHas(rig, S, side, H) {
    const G = side > 0 ? rig.parts.la : rig.parts.ra, e = _fq.makeRotationFromQuaternion(G.quaternion).elements, hang = ARM_HANG[S.fem ? "F" : "M"] * side, c = Math.cos(hang), s = Math.sin(hang), D = _fD, X = H.X;
    for (let r = 0; r < 3; r++) { const x = e[r], y = e[4 + r]; D[r * 3] = x * c - y * s; D[r * 3 + 1] = x * s + y * c; D[r * 3 + 2] = e[8 + r]; }      // (from hanging to where it is)
    let co = (D[0] + D[4] + D[8] - 1) / 2, a0 = D[7] - D[5], a1 = D[2] - D[6], a2 = D[3] - D[1]; co = co < -1 ? -1 : co > 1 ? 1 : co;
    let ang = Math.acos(co); const l = Math.hypot(a0, a1, a2); if (l > 1e-3) { a0 /= l; a1 /= l; a2 /= l; } else { a0 = X[0]; a1 = X[1]; a2 = X[2]; }
    if (ang > 2.2 && a2 * side - a0 < 0) { a0 = -a0; a1 = -a1; a2 = -a2; ang = 2 * Math.PI - ang; }      // (past straight up it is still the way it came, forward or out)
    X[0] = a0; X[1] = a1; X[2] = a2; H.c = Math.cos(ang); H.s = Math.sin(ang); H.c2 = Math.cos(ang / 2); H.s2 = Math.sin(ang / 2);
    // the way the arm sets out, and with it the slope of the share
    const R = H.r = S.R, m = H.m, g = H.g; m[0] = a2 * c / R; m[1] = a2 * s / R; m[2] = (-a0 * c - a1 * s) / R; const hi = sm01((ang - 1.6) / 1.5), tk = (i) => lerpN(TAKE.level[i], TAKE.high[i], hi), ld = tk(4); H.all = tk(0); H.dn = tk(3); g[0] = tk(1) * side / R + ld * m[0]; g[1] = -tk(2) / R + ld * m[1]; g[2] = ld * m[2];
    for (const [v, w] of [[X, H.Y], [m, H.mA], [g, H.gA]]) { w[0] = c * v[0] + s * v[1]; w[1] = -s * v[0] + c * v[1]; w[2] = v[2]; }      // (the same in the arm's own frame)
    H.v[0] = s / R; H.v[1] = c / R;
    const tx = G.position.x - side * S.AX, ty = G.position.y - S.shoulderY, tz = G.position.z; H.T[0] = tx; H.T[1] = ty; H.T[2] = tz;
    for (let r = 0; r < 3; r++) H.U[r] = -(e[r * 4] * tx + e[r * 4 + 1] * ty + e[r * 4 + 2] * tz);
    const cs = c * e[5] - s * e[4], th = Math.acos(cs < -1 ? -1 : cs > 1 ? 1 : cs), bend = Math.max(0, -(G.userData.low ? G.userData.low.rotation.x : 0));
    H.a = Math.max(sm01((ang - 0.40) / 0.40), sm01((Math.hypot(tx, ty, tz) - 0.02) / 0.05)); H.elbow = sm01((bend - 0.45) / 1.5); H.bend = bend; H.fore = LIMB_TUCK - S.P.armUp; H.up = sm01((th - 0.35) / 1.15); H.G = G;
    const out = -side * e[4], B = H.B, C = H.BA; H.over = sm01((th - 1.75) / 0.65) * (1 - sm01((out - 0.28) / 0.42)); H.tilt = Math.max(0, out) / Math.max(0.3, -e[5]);
    B[0] = side; B[5] = 1; C[0] = side * e[0]; C[1] = side * e[4]; C[2] = side * e[8]; C[3] = side * tx; C[4] = e[1]; C[5] = e[5]; C[6] = e[9]; C[7] = ty;      // (out and up, on the trunk and in the arm's own frame)
    const L = H.L, turn = H.turn = G.userData.lower && G.userData.low ? G.userData.lower.rotation.y + G.userData.low.rotation.y : 0; let k = Math.abs(tx - L[9]) + Math.abs(ty - L[10]) + Math.abs(tz - L[11]) + 0.5 * (Math.abs(bend - L[12]) + Math.abs(turn - L[13])); for (let i = 0; i < 9; i++) k += Math.abs(D[i] - L[i]);
    H.moved = k; if (k > 0.012) { for (let i = 0; i < 9; i++) L[i] = D[i]; L[9] = tx; L[10] = ty; L[11] = tz; L[12] = bend; L[13] = turn; }
    return H;
  }
  const fleshBody = (ch) => ({ ch, d2: 0, at: -1, parts: [], L: fleshArm(), R: fleshArm(), s: 0, s0: 0, v: 0, y: null, vy: 0, rest: 0 });
  const fleshArm = () => ({ X: [1, 0, 0], Y: [1, 0, 0], m: [0, 0, 0], mA: [0, 0, 0], g: [0, 0, 0], gA: [0, 0, 0], T: [0, 0, 0], U: [0, 0, 0], L: new Float32Array(14).fill(9), turn: 0, r: 1, all: 0, dn: 0, v: [0, 0], B: [1, 0, 0, 0, 0, 1, 0, 0], BA: [1, 0, 0, 0, 0, 1, 0, 0], over: 0, tilt: 0, bend: 0, fore: 0, c: 1, s: 0, c2: 1, s2: 0, a: 0, elbow: 0, up: 0, moved: 1, G: null });
  function fleshSeen(mesh, camera) {
    const p = mesh._cbzPelvRig, ch = p && p.ch; if (!ch || !ch.torsoShape || ch.torsoShape.kid || CBZ.CONFIG.CHAR_FLESH === false || (CBZ.camera && camera !== CBZ.camera) || !camera) return;
    const a = mesh.matrixWorld.elements, c = camera.matrixWorld.elements, dx = a[12] - c[12], dy = a[13] - c[13], dz = a[14] - c[14], d2 = dx * dx + dy * dy + dz * dz; if (d2 > FLESH.near * FLESH.near) return;
    let f = ch._flesh; if (!f) f = ch._flesh = fleshBody(ch);
    f.d2 = d2; if (f.at !== FLESH.stamp) { f.at = FLESH.stamp; FLESH.seen.push(f); }
  }
  // what he has on that moves, as pairs: a mesh, and the arm it is on or null
  const KITPART = { lod: 1 };
  // what lies on the shirt goes with it: not what follows the legs in its own copy (wornkit.js follow), nor what is wider than the shirt and hangs over the arm
  function onShirt(ch) {
    const k = ch._wornKit, g = k && k.geometry, S = ch.torsoShape; if (!g || !g.attributes.position) return null; const u = g.userData || (g.userData = {}); if (u.low) return null;
    if (u.reach == null) { const P = g.attributes.position, y0 = S.shoulderY - 1.5 * S.R - k.position.y; let x = 0; for (let i = 0; i < P.count; i++) if (P.getY(i) > y0) x = Math.max(x, Math.abs(P.getX(i))); u.reach = (x - S.AX) / S.R; }
    return u.reach < 0.25 ? k : null;      // (the shirt itself: 0.17)
  }
  function fleshParts(ch, l, r) {
    const M = _fMesh; M.length = 0; const put = (m, H) => { if (!m || m.visible === false || !m.geometry) return; const g = m.geometry, tp = H ? null : m === ch._dutyKit || m === ch._wornKit ? (g.userData.torso || (g.userData.torso = { origin: 0, part: "kit", sk: 0.5 }), KITPART) : m.userData.torsoPart, sp = H ? H.G.userData.main.userData.limb : tp;
      if ((g.morphAttributes.position && !g.morphTargetsRelative) || g._cutOwn || !sp || sp.lod >= 2 || (tp && !(g.userData && g.userData.torso))) return; M.push(m, H); };
    for (const H of [l, r]) { const m = H.G.userData.main; if (m) { put(m, H); put(m.userData.bare, H); put(H.G.userData.lower, H); for (const c of m.children) if (c.name === "cuff") put(c, H); } }
    if (ch._sleeveHeads) for (const m of ch._sleeveHeads) put(m, m.parent === l.G ? l : r);
    put(ch.skinSlots.torso && ch.skinSlots.torso[0], null); put(ch._jacketMesh, null); put(ch._dutyKit, null); put(onShirt(ch), null); return M;
  }
  const fleshUnder = (ch, m) => m !== ch._jacketMesh && !!ch._jacketMesh && ch._jacketMesh.visible !== false;
  const armList = (ch, m, H, l) => { const S = ch.torsoShape; return armFlesh(m.geometry, m.name === "cuff" ? m.parent.position.y + m.position.y : m.position.y, S, S.P.armUp - LIMB_TUCK, H === l ? 1 : -1, ARM_HANG[S.fem ? "F" : "M"]); };
  // his lists, two milliseconds a frame -> true when they lie ready
  function fleshReady(f) {
    const ch = f.ch, S = ch.torsoShape, M = fleshParts(ch, f.L, f.R), t = performance.now(), n = FLESH.made, late = () => FLESH.made > n && performance.now() - t > 2;
    for (let i = 0; i < M.length; i += 2) {
      const m = M[i], H = M[i + 1]; if (late()) return false;
      if (H) { if (m === H.G.userData.lower) foreFlesh(m.geometry, -m.position.y); else armList(ch, m, H, f.L); } else { const u = fleshUnder(ch, m); trunkFlesh(m.geometry, S, 1, u); if (late()) return false; trunkFlesh(m.geometry, S, -1, u); }
    }
    return true;
  }
  // his shapes for this frame; soft: how far what is soft on him is behind (rig units) -> false: he needs none
  function fleshWear(f, soft) {
    fleshOff(f);
    const ch = f.ch, S = ch.torsoShape, l = armHas(ch, S, 1, f.L), r = armHas(ch, S, -1, f.R), still = l.moved < 0.012 && r.moved < 0.012 && Math.abs(soft - f.s0) < 0.0006;
    if (l.a === 0 && r.a === 0 && l.elbow < 0.25 && r.elbow < 0.25 && Math.abs(soft) < 0.0012) { if (++f.rest > 45) { fleshDrop(f); return false; } } else f.rest = 0;
    f.s0 = still ? f.s0 : soft;
    const M = fleshParts(ch, l, r), P = f.parts, n = M.length / 2;
    for (let i = 0; i < n; i++) {
      const m = M[i * 2], H = M[i * 2 + 1], g = m.geometry;
      let q = P[i]; if (!q || q.m !== m || q.base !== g) { if (q) { fleshBack(q, ch); fleshFree(q.live); } q = P[i] = { m, base: g, live: fleshOf(g), fresh: true, bare: !!m.userData.limbPiece }; }
      if (!still || q.fresh) {
        q.fresh = false;
        if (H && m === H.G.userData.lower) foreMove(q.a || (q.a = foreFlesh(g, -m.position.y)), q.live, H);
        else if (H) fleshMove(q.a || (q.a = armList(ch, m, H, l)), q.live, H, true, H.elbow, H.up);
        else { const u = fleshUnder(ch, m); if (q.u !== u) { q.u = u; q.a = q.b = null; } fleshMove(q.a || (q.a = trunkFlesh(g, S, 1, u)), q.live, l, false, l.up, soft); fleshMove(q.b || (q.b = trunkFlesh(g, S, -1, u)), q.live, r, false, r.up, soft); }
      }
    }
    for (const q of P) {
      if (q.bare) q.m._fleshGeo = q.live; else q.m.geometry = q.live; marks(q, true);
      if (!q.m.userData.pedInstSkip) { q.m.userData.pedInstSkip = q.skip = true; ch._tierN = (ch._tierN | 0) + 1; }
    }
    for (let i = n; i < P.length; i++) { fleshBack(P[i], ch); if (P[i].m.geometry === P[i].live) P[i].m.geometry = P[i].base; fleshFree(P[i].live); }
    P.length = n;
    return true;
  }
  const _fMesh = [];
  function fleshBack(q, ch) { if (q.skip) { q.m.userData.pedInstSkip = false; q.skip = false; ch._tierN = (ch._tierN | 0) + 1; } }
  // back into the shared shapes everybody else in the game knows him by
  function marks(q, on) {
    const C = q.m.children, B = q.base.attributes.position, L = q.live.attributes.position;
    for (let i = 0; i < C.length; i++) {
      const c = C[i]; if (!c._baseGeo) continue; let k = c._fleshK, p = c.position;
      if (k && k.on) { p.set(k.x, k.y, k.z); k.on = false; if (!c.matrixAutoUpdate) c.updateMatrix(); }
      if (!on) continue;
      if (!k || k.g !== q.base || k.x !== p.x || k.y !== p.y || k.z !== p.z) { k = c._fleshK = { g: q.base, i: 0, on: false, x: 0, y: 0, z: 0 }; let d = 1e9; for (let j = 0; j < B.count; j++) { const e = Math.hypot(B.getX(j) - p.x, B.getY(j) - p.y, B.getZ(j) - p.z); if (e < d) { d = e; k.i = j; } } }
      k.x = p.x; k.y = p.y; k.z = p.z; k.on = true; const j = k.i; p.set(p.x + L.getX(j) - B.getX(j), p.y + L.getY(j) - B.getY(j), p.z + L.getZ(j) - B.getZ(j)); if (!c.matrixAutoUpdate) c.updateMatrix(); if (c._wset && CBZ.woundRedraw) CBZ.woundRedraw(c);
    }
  }
  function marksHome(q) { for (const c of q.m.children) if (c._fleshK && c._wset && CBZ.woundRedraw) CBZ.woundRedraw(c); }
  function fleshOff(f) { for (const q of f.parts) { marks(q, false); if (q.bare) q.m._fleshGeo = null; else if (q.m.geometry === q.live) q.m.geometry = q.base; } }
  function fleshDrop(f) { fleshOff(f); for (const q of f.parts) { marksHome(q); fleshBack(q, f.ch); fleshFree(q.live); } f.parts.length = 0; f.rest = 0; f.L.L.fill(9); f.R.L.fill(9); }
  // what is soft on him comes after the body: a weight on a spring, driven by the body's own rise and fall
  function softLag(f, dt) {
    const m = f.ch.skinSlots.torso && f.ch.skinSlots.torso[0], y = m ? m.matrixWorld.elements[13] : null; if (y == null || !(dt > 0)) return 0;
    if (f.y == null || Math.abs(y - f.y) > 0.6) { f.y = y; f.vy = f.v = f.s = 0; return 0; }
    const h = Math.min(0.05, dt), vy = (y - f.y) / h, acc = Math.max(-40, Math.min(40, (vy - f.vy) / h)); f.y = y; f.vy = vy;
    f.v += (-acc * 0.10 - 330 * f.s - 15 * f.v) * h; f.s += f.v * h; if (f.s > 0.011) { f.s = 0.011; f.v = 0; } else if (f.s < -0.013) { f.s = -0.013; f.v = 0; }
    return Math.abs(f.s) < 0.0004 ? 0 : f.s;
  }
  function fleshFrame(dt) {
    const A = FLESH.seen, on = FLESH.on; let fresh = 0; A.sort(fleshNearer); if (A.length > FLESH.most) A.length = FLESH.most;
    for (let i = on.length - 1; i >= 0; i--) if (A.indexOf(on[i]) < 0) { const f = on[i]; if (++f.rest > 6) { fleshDrop(f); f.y = null; on.splice(i, 1); } }
    for (let i = 0; i < A.length; i++) { const f = A[i], soft = f.d2 < 81 ? softLag(f, dt) / (f.ch.group.userData.humanScale || 0.7) : 0; if (!f.parts.length && (fresh > 0 || !fleshNeeds(f, soft) || !++fresh || !fleshReady(f))) continue;      // (one new body a frame)
      if (fleshWear(f, soft)) { fleshHook(CBZ.scene); if (on.indexOf(f) < 0) on.push(f); } else { const k = on.indexOf(f); if (k >= 0) on.splice(k, 1); } }
    A.length = 0; FLESH.stamp++;
  }
  const fleshNearer = (a, b) => a.d2 - b.d2;
  const fleshNeeds = (f, soft) => { const l = armHas(f.ch, f.ch.torsoShape, 1, f.L), r = armHas(f.ch, f.ch.torsoShape, -1, f.R), n = l.a > 0 || r.a > 0 || l.elbow > 0.25 || r.elbow > 0.25 || Math.abs(soft) > 0.0012; f.L.L.fill(9); f.R.L.fill(9); return n; };
  function fleshRest() { if (FLESH.on.length && CBZ.spine) CBZ.spine.restore(); for (const f of FLESH.on) fleshOff(f); }
  // off again as soon as the picture is drawn (and, where somebody else has that hook, before the next step)
  function fleshHook(scene) {
    if (FLESH.scene === scene || !scene) return; FLESH.scene = scene; const was = scene.onAfterRender;
    scene.onAfterRender = function (r, s, camera) { if (was) was.apply(this, arguments); if (camera === CBZ.camera) fleshRest(); };
  }
  if (CBZ.onUpdate) CBZ.onUpdate(-1000, fleshRest);
  if (CBZ.onAlways) { CBZ.onAlways(-101, fleshRest); CBZ.onAlways(95, fleshFrame); }
  // (for whoever draws one figure by hand: pictures, checks)
  CBZ.humanFlesh = function (rig, soft) { const S = rig && rig.torsoShape; if (!S || S.kid) return null; const f = rig._flesh || (rig._flesh = fleshBody(rig)); fleshWear(f, soft || 0); return f; };
  CBZ.humanFleshOff = function (rig) { if (rig && rig._flesh) fleshDrop(rig._flesh); };
  /* MODELLED LAPELS. A painted lapel on a smooth shell is a flat sticker; a
     real one ROLLS: the cloth turns back along the V and stands proud of the
     chest, highest at the roll line and settling into the front toward its
     outer edge. The tailored atlas (city/clothes.js formalTorso) lays the V
     out in body units — X = x / (2 xr) across the front, row r down the
     jacket row, the gorge at (g0, 0.1) running to the fastening at (0, yb)
     — so the shell lifts exactly the band the paint calls lapel: up to
     ~5 mm at the roll, nothing past the lapel's width. Geometry, not a new
     draw call: the same shell, the same atlas. */
  function lapelRoll(S, L, x, r) {
    const r0 = 0.1, r1 = L.yb;
    if (r < r0 || r > r1) return 0;
    const t = (r - r0) / (r1 - r0);
    const X = Math.abs(x) / (2 * L.xr), Xe = L.g0 * (1 - t), wl = 0.15 - 0.12 * t;
    const q = (X - Xe) / wl;
    if (q < -0.15 || q > 1) return 0;
    const k = q < 0 ? sm01((q + 0.15) / 0.15) : Math.pow(1 - q, 0.6);
    return 0.0075 * S.vs * k * (1 - 0.5 * t);
  }
  /* A part's spec: which slice of which body, in which mesh frame. box = the
     box it replaces {w, h, d, y (body-local centre)}, origin = the mesh's
     body-local y (geometry is baked relative to it). */
  function partSpec(S, part, box, origin, extra) {
    const sp = Object.assign({ S, part, box, origin, lod: 1 }, extra || {});
    // a collar is the NECK's, not the body's (bare skin lies on the shoulders, and is his own): every physique of a form shares it
    // (baked relative to its own origin at the neck ring), which keeps the
    // painted-collar pools one per neck, not one per body type
    const who = part === "collar" && (S.kid || !sp.bare) ? (S.kid ? "N" : "M") + [S.nRx, S.nRz, S.nZc, S.tf, S.tb, S.vs].map((x) => x.toFixed(4)).join(",") : S.key;
    if (part === "collar") sp.key = who + "|collar|" + (sp.bare ? 1 : 0) + "|" + [box.w, box.h, box.d].map((x) => (+x).toFixed(4)).join(",");
    else sp.key = who + "|" + part + "|" + [box.w, box.h, box.d, box.y, origin, sp.y0 || 0, sp.y1 || 0, sp.off || 0, sp.flat || 0, sp.bare ? 1 : 0, sp.seated ? 1 : 0, sp.brief ? 1 : 0, sp.hem || 0, sp.short ? 1 : 0].map((x) => (+x).toFixed(4)).join(",") + (sp.crop ? "|crop" : "") + (sp.close ? "|close" : "") + (sp.open ? "|open" : "") + (sp.crew ? "|crew" : "") + (sp.skinny ? "|skin" : "") +
      (sp.lapel ? "|L" + [sp.lapel.xr, sp.lapel.yb, sp.lapel.g0].map((x) => (+x).toFixed(4)).join(",") : "");
    return sp;
  }
  // the same part cut another way (`how`: hem, brief, close, crew, bare ..), in the paint it has on
  function recut(m, how) {
    const sp = m && m.userData.torsoPart; if (!sp) return;
    let same = true; for (const k in how) if ((sp[k] || 0) !== (how[k] || 0) && !!sp[k] + !!how[k] !== 0) same = false;
    if (same) return;
    const n = partSpec(sp.S, sp.part, sp.box, sp.origin, Object.assign({ skin: sp.skin, skinny: sp.skinny, hem: sp.hem, brief: sp.brief, bare: sp.bare, close: sp.close, open: sp.open, crew: sp.crew, crop: sp.crop }, how)); n.lod = sp.lod;
    m.userData.torsoPart = n;
    const flat = m.userData._cbzFlat; if (flat && flat.g && flat.g.userData && flat.g.userData.torso) flat.g = torsoBake(n, n.lod, null);
    if (m.geometry && m.geometry.userData && m.geometry.userData.torso) wearPart(m);
  }
  function partMesh(spec, material, lod) {
    spec.lod = lod;
    const m = new THREE.Mesh(torsoBake(spec, lod, null), material);
    m.userData.torsoPart = spec;
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  /* how far a shirt hangs under the waistband (model units; 0: tucked in). His chest and
     waist are baked again in the paint they have on; seated: it stops at the lap. */
  function shirtHem(ch, len) {
    const s = ch && ch.skinSlots; if (!s) return;
    len = len > 0 ? len : 0; ch._shirtHem = len || undefined;
    for (const m of s.torso || []) {
      const sp = m && m.userData.torsoPart; if (sp && !sp.jacketOnly) recut(m, { hem: len });
    }
  }
  CBZ.humanShirtHem = shirtHem;
  // the shirt over his chest as one plain shape, for what is sewn to its neckline (entities/wornkit.js): columns round the neck, rings down from it
  CBZ.humanChestCloth = function (ch) {
    const m = ch && ch.skinSlots && ch.skinSlots.torso && ch.skinSlots.torso[0], sp = m && m.userData.torsoPart; if (!sp || sp.part !== "chest") return null;
    const g = torsoBake(partSpec(sp.S, "chest", sp.box, sp.origin, { skin: -1 }), 1, null), T = g.userData.torso;
    return { g, y: sp.origin, first: 2, rings: T.rings, cols: TORSO_COLS.front.length + TORSO_COLS.back.length + 2 * TORSO_COLS.side.length };
  };
  // BARE OR CLOTHED: a chest in the wearer's own skin colour shows the muscle
  // whole; cloth over it bridges the grooves (featZ sk). Read off the mesh's
  // colour whenever its geometry is asked for, so stripping a shirt bares it.
  function bareSpec(mesh, spec) {
    if (spec.skin == null) return;
    const m = mesh.material, bare = !mesh.userData.limbPaint && !!(m && !m.map && m.color && m.color.getHex() === spec.skin);
    if (bare === !!spec.skinny) return;
    spec.skinny = bare;
    spec.key = bare ? spec.key + "|skin" : spec.key.replace("|skin", "");
  }
  // the geometry of ANY shaped body part (limb loft or torso part) for its
  // current LOD and paint — city/clothes.js calls this with a painter on
  // dress and with null on strip; omitted = keep the paint.
  function partGeometry(mesh, paint) {
    const ud = mesh && mesh.userData;
    if (!ud) return null;
    if (ud.limb) return limbGeometry(mesh, paint);
    const spec = ud.torsoPart;
    if (!spec) return null;
    if (paint !== undefined) ud.limbPaint = paint || null;
    bareSpec(mesh, spec);
    return torsoBake(spec, spec.lod, ud.limbPaint || null);
  }
  /* ==== THE ARMHOLE AND THE SLEEVE HEAD ===================================
     A jacket is a body with two ARMHOLES and two sleeves sewn into them. The
     shell was one closed loft round the torso, so between the pad (then a sphere
     round the arm's pivot, jacketPad) and the flank under the arm its rings
     had to cross the top of the arm to get round it: a membrane through the
     sleeve 10-14 mm deep STANDING STILL (tools/overlap-audit.mjs), more as the
     arm swung, and the shoulder that looked broken from above.
     Now each side has a real armhole: the SLEEVE HEAD (sleeveCapGeometry) is
     the tailored shoulder shape round the arm's own pivot (THE SHOULDER OF A
     JACKET: shAxes / shF), hung on the ARM, covering its lateral side out to
     a plane x = AX - CAP_IN R. The torso shell STOPS at the armhole: every
     shell vertex inside the shape grown by the hole's margin lateral of
     HOLE_IN (and medial of it, whatever lies inside the arm at rest) is in
     the hole, every triangle touching one is dropped and the vertices are
     compacted away (torsoBake), so no shell surface is left where the arm
     can be. The sleeve below is the arm's own painted loft: the cap's lower
     band narrows onto it (a sleeve head eased into the sleeve, not a ledge
     standing proud of it); the pad's medial part is still the shell's
     (jacketPad), PAD_GROW outside the cap, so the seam is covered from above.
     Nothing to sync per frame, no morph targets on the shell. */
  const CAP_IN = 0.30;               // the cap's medial edge, in arm radii medial of the pivot
  const HOLE_IN = 0.25;              // the shell's armhole: lateral of this, inside the shape
  const HOLE_GROW = PAD_GROW + 0.025;   // the hole reaches this far (x vs) outside the sleeve head
  // a shell vertex in the armhole: true, and `out` is where it sits on the
  // hole's rim (just outside the cap). torsoBake drops every triangle whose
  // three corners are all in the hole, so the shell really is OPEN there.
  function jacketArmhole(S, x, y, z, out) {
    const dx = Math.abs(x) - S.AX, dy = y - S.shoulderY, R = S.R;
    const F = shF(shAxes(S, HOLE_GROW), dx, dy, z);
    if (F >= 1 || F < 1e-9) return false;
    // medial of the cap's edge the hole still takes whatever lies INSIDE the
    // arm at rest (the shell over the body's own shoulder end, which is
    // buried in the deltoid): there the sleeve and the body show, both the
    // garment's cloth (city/clothes.js THE BODY UNDER A SHELL)
    if (dx < -HOLE_IN * R) {
      const q = dy <= 0 ? (dx * dx) / (0.97 * R * 0.97 * R) + (z * z) / (0.92 * R * 0.92 * R)
        : (dx * dx + z * z) / (R * R) + (dy * dy) / (0.9 * R * 0.9 * R);
      if (q >= 1) return false;
    }
    const k = 1 / Math.sqrt(shF(shAxes(S, 0.003), dx, dy, z));
    out[0] = Math.sign(x || 1) * (S.AX + dx * k); out[1] = S.shoulderY + dy * k; out[2] = z * k;
    return true;
  }
  /* The sleeve head of one arm, in that ARM's frame (its group origin is the
     pivot; its rest carry rotation.z = side * armOutZ is undone so the cap's
     edge plane is the body's x plane). Laid out like the arm's own loft —
     rings down the arm, four faces round it with their seams duplicated — so
     it wears the SLEEVE'S cloth (`paint`: the arm row's painter, stripes and
     all, running on down the sleeve), not one flat texel: the dome from the
     top of the shape, the shoulder point, then the band below the pivot
     easing in onto the loft (0.97 R at its hem, inside the sleeve). */
  const SLEEVE_CAP_GEO = Object.create(null);
  /* A GROWN MAN'S is the top of his own sleeve, ring for ring and face for face, a coat's
     thickness further out: the pad over the shoulder's point, nothing left where it goes in
     under the sleeve's cloth. */
  const headPad = (S, up, xi) => (0.0030 + 0.0034 * sm01(up / S.R)) * (0.25 + 0.75 * sm01((xi + 0.35) / 0.6)) * S.vs;      // (up: how far over the pivot; xi: how far out from it, in arm half-widths)
  function sleeveHead(S, side, armOutZ, paint, fixed) {
    const R = S.R, len = S.P.armUp - LIMB_TUCK, C = limbCanon("armUp", S.fem ? "clothF" : "clothM", 1, Math.round(armK(S) * 100), null, side, false);
    const cp = C.attributes.position.array, cn = C.attributes.normal.array, n = 5, RV = 4 * (n + 1), P = [], N = [], U = [], I = [], keep = [], hang = Math.cos(armOutZ), out = Math.sin(armOutZ) * side;
    let rows = 1; while (cp[rows * RV * 3 + 1] * len > -0.62 * R) rows++;
    for (let i = 0; i < rows; i++) for (let j = 0; j < RV; j++) {
      const o = (i * RV + j) * 3, y = cp[o + 1] * len, last = i === rows - 1, d = last ? -0.0035 * S.vs : headPad(S, y, side * (hang * cp[o] - out * y / R));
      const x = cp[o] * R + cn[o] * d, z = cp[o + 2] * R + cn[o + 2] * d; P.push(x, y + cn[o + 1] * d, z);
      const nx = cn[o] / R, ny = cn[o + 1] / len, nz = cn[o + 2] / R, nl = Math.hypot(nx, ny, nz) || 1; N.push(nx / nl, ny / nl, nz / nl);      // (the arm is cut one long and one wide: its slopes are the drawn arm's, or the shoulder is lit as if it lay flatter than the sleeve)
      keep.push(side * (hang * x - out * P[P.length - 2]) >= -CAP_IN * R ? 1 : 0);
      const uv = fixed || (paint ? paint.fn(CAP_FACE[(j / (n + 1)) | 0], (j % (n + 1)) / n, 0.88) : [0, 0]); U.push(uv[0], uv[1]);
    }
    for (let i = 0; i < rows - 1; i++) for (let f = 0; f < 4; f++) for (let k = 0; k < n; k++) {
      const a = i * RV + f * (n + 1) + k, b = a + RV; if (!(keep[a] && keep[a + 1] && keep[b] && keep[b + 1])) continue;
      I.push(b, b + 1, a); if (i) I.push(b + 1, a + 1, a);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    if (C.attributes.bodyFx) g.setAttribute("bodyFx", new THREE.BufferAttribute(C.attributes.bodyFx.array.slice(0, rows * RV * 4), 4, true));
    g.computeBoundingBox(); g.computeBoundingSphere(); g.name = "sleeve-cap"; g._shared = true;
    return g;
  }
  const CAP_FACE = ["front", "side", "back", "side"];
  function sleeveCapGeometry(S, side, armOutZ, paint, lod) {
    if (lod >= 2) {
      // (the light body's: the same cap, drawn as the first one it fits)
      const n = sleeveCapGeometry(S, side, armOutZ, paint);
      if (!n._light) { const l = n._light = new THREE.BufferGeometry(); for (const k in n.attributes) l.setAttribute(k, n.attributes[k]); l.setIndex(n.index); l.boundingBox = n.boundingBox; l.boundingSphere = n.boundingSphere; l.name = n.name; l._shared = true; kin(l, "sleeve cap " + side + "|" + (Array.isArray(paint) ? paint.join() : (paint && paint.key) || "-"), KIN_TOL * 1.2); }
      return n._light;
    }
    const fixed = Array.isArray(paint) ? paint : null;
    const pkey = fixed ? fixed[0].toFixed(5) + "," + fixed[1].toFixed(5) : (paint && paint.key) || "-";
    const key = S.key + "|" + side + "|" + (+armOutZ).toFixed(4) + "|" + pkey;
    let g = SLEEVE_CAP_GEO[key];
    if (g) return g;
    if (!S.kid) return (SLEEVE_CAP_GEO[key] = sleeveHead(S, side, armOutZ, paint, fixed));
    const A = shAxes(S, 0), R = S.R, edge = -CAP_IN * R;
    const c = Math.cos(-side * armOutZ), sn = Math.sin(-side * armOutZ);
    const nq = 6, RV = 4 * (nq + 1);
    // ring heights over the pivot: the dome (cos-spaced to the top), then the
    // band below easing onto the sleeve
    const hs = [];
    for (let i = 0; i <= 7; i++) hs.push(A.up * Math.cos((Math.PI / 2) * i / 7));
    for (const f of [0.12, 0.25, 0.38, 0.5]) hs.push(-f * R);
    const rHem = 0.86 * R;               // inside the sleeve: the band crosses it steeply (no coplanar z-fight)
    // the horizontal radius of the shape at height dy in direction (sx, cz)
    const rho = function (dy, sx, cz) {
      if (dy >= A.up) return 0;
      let lo = 0, hi = 2.5 * R;
      for (let it = 0; it < 30; it++) { const m = 0.5 * (lo + hi); if (shF(A, m * sx, dy, m * cz) < 1) lo = m; else hi = m; }
      return lo;
    };
    const P = [], U = [], I = [], keep = [];
    for (let i = 0; i < hs.length; i++) {
      const dy = hs[i];
      // below the pivot the band narrows onto the arm's own loft
      const w = dy < 0 ? sm01(-dy / (0.4 * R)) : 0;
      for (let f = 0; f < 4; f++) for (let k = 0; k <= nq; k++) {
        const al = -Math.PI / 4 + f * Math.PI / 2 + (k / nq) * Math.PI / 2;
        const sx = Math.sin(al), cz = Math.cos(al);
        let r = rho(Math.max(dy, -0.999 * A.down), sx, cz);
        if (w > 0) r = r + (rHem - r) * w;
        const bx = r * sx, by = dy, bz = r * cz;       // body orientation, about the pivot
        keep.push(side * bx >= edge - 1e-6 ? 1 : 0);
        P.push(c * bx - sn * by, sn * bx + c * by, bz);
        const uv = fixed ? fixed : (paint ? paint.fn(CAP_FACE[f], k / nq, 0.93) : [0, 0]);
        U.push(uv[0], uv[1]);
      }
    }
    // the medial side past the edge plane is the shell's (the pad): a quad
    // with a corner past it is dropped, the rest stays
    for (let i = 0; i < hs.length - 1; i++) for (let f = 0; f < 4; f++) for (let k = 0; k < nq; k++) {
      const a0 = i * RV + f * (nq + 1) + k, a1 = a0 + 1, b0 = a0 + RV, b1 = b0 + 1;
      if (!(keep[a0] && keep[a1] && keep[b0] && keep[b1])) continue;
      I.push(a0, b0, a1, a1, b0, b1);
    }
    g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(P.length).fill(0), 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I);
    finishGeo(g);
    // (below the pivot it is shaded as the sleeve it goes into: the crossing of the two was a torn line round the arm)
    { const N = g.attributes.normal; for (let i = 0; i < hs.length; i++) { const w = hs[i] < 0.2 * R ? sm01((0.2 * R - hs[i]) / (0.32 * R)) : 0; if (w) for (let j = 0; j < RV; j++) { const q = i * RV + j, al = -Math.PI / 4 + ((j / (nq + 1)) | 0) * Math.PI / 2 + ((j % (nq + 1)) / nq) * Math.PI / 2, x = lerpN(N.getX(q), Math.sin(al), w), y = lerpN(N.getY(q), 0.06, w), z = lerpN(N.getZ(q), Math.cos(al), w), l = Math.hypot(x, y, z) || 1; N.setXYZ(q, x / l, y / l, z / l); } } }
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.name = "sleeve-cap";
    g._shared = true;
    return (SLEEVE_CAP_GEO[key] = g);
  }
  // CBZ.humanSleeveCap(rig, side, paint) -> the sleeve head for the arm on
  // `side` (+1 = the +x arm), or null on a rig with no shaped torso. paint:
  // the sleeve's painter {key, fn(face, u, v)} (or one [u, v] texel)
  CBZ.humanSleeveCap = function (rig, side, uv) {
    const S = rig && rig.torsoShape;
    if (!S || !uv) return null;
    const t = rig.skinSlots && rig.skinSlots.torso && rig.skinSlots.torso[0], spec = t && t.userData.torsoPart;
    return sleeveCapGeometry(S, side, S.P.armOutZ || 0, uv, spec ? spec.lod : 1);
  };
  const torsoParts = (rig, s) => [].concat(s.torso || [], s.collar || [], s.pelvis || [], s.stripes || [], rig._jacketMesh ? [rig._jacketMesh] : []);
  /* CUT BEFORE HE PUTS IT ON. Whoever came inside thirty metres had his near coat, shirt,
     collar and hips cut in that one step, 6 to 14 ms for each new cut of clothes (phone
     profile, downtown, 2026-12-22): walking down a street was a hitch every few people.
     -> true when every piece for that distance lies ready. If not, this frame's three
     milliseconds go to the next piece, whoever's it is, and he keeps what he has on. */
  function lodReady(rig, lod, ms = 3) {
    lod = lod >= 2 ? 2 : 1;
    const s = rig && rig.skinSlots, f = CBZ._matrixOwnStamp;
    if (!s || f == null) return true;
    cutLeft(ms);
    const list = torsoParts(rig, s);
    for (let i = 0; i < list.length; i++) {
      const m = list[i], spec = m && m.userData && m.userData.torsoPart;
      if (!spec || spec.lod === lod) continue;
      const flat = m.userData._cbzFlat, worn = m.geometry && m.geometry.userData && m.geometry.userData.torso;
      bareSpec(m, spec);
      // A clothed crowd member needs only the worn geometry. restore() builds
      // the unpainted version at the then-current tier on a wardrobe change.
      const spare = flat && !(rig.inCrowd && m.userData.limbPaint);
      for (const paint of [worn ? m.userData.limbPaint || null : undefined, spare && flat.g?.userData?.torso ? null : undefined]) {
        if (paint === undefined || torsoReady(spec, lod, paint, ms)) continue;
        return false;
      }
    }
    if (rig._hw && CBZ.headwear && CBZ.headwear.lodReady) { const t = performance.now(), ok = CBZ.headwear.lodReady(rig, lod, ms - _cutMs); _cutMs += performance.now() - t; if (!ok) return false; }
    return true;
  }
  function setTorsoLod(rig, lod) {
    lod = lod >= 2 ? 2 : 1;
    const s = rig && rig.skinSlots;
    if (!s) return;
    const list = torsoParts(rig, s);
    for (let i = 0; i < list.length; i++) {
      const m = list[i], spec = m && m.userData && m.userData.torsoPart;
      if (!spec || spec.lod === lod) continue;
      spec.lod = lod;
      const flat = m.userData._cbzFlat;
      if (flat && flat.g && flat.g.userData && flat.g.userData.torso)
        flat.g = rig.inCrowd && m.userData.limbPaint ? null : torsoBake(spec, lod, null);
      if (m.geometry && m.geometry.userData && m.geometry.userData.torso) wearPart(m);
    }
    if (rig._sleeveHeads && CBZ.citySleeveHeads) { const c = rig._sleeveHeads[0]; if (c && c.visible) CBZ.citySleeveHeads(rig, c.material); }
  }
  // The body's FRONT (side > 0) or BACK (side < 0) surface z at body-local
  // (x, y) — where a badge, a tie or a strap should sit.
  function torsoSurfaceZ(S, x, y, side) {
    const R = S.full(y);
    return chestZ(S, R, Math.min(Math.abs(x), 0.999 * R.a), y, side < 0 ? -1 : 1);
  }
  /* CBZ.humanShellSpec(rig, kind, opts) — a garment/armour SHELL that follows
     this body: kind "jacket" | "band" | "vest"; opts {y0, y1 (body-local
     span; a jacket runs to the neck), off (clearance), flat (a stiffer, boxier
     section for plate armour), box: {w,h,d,y} for the paint's v span,
     origin: the mesh's body-local y}. Returns the spec to hang on the mesh as
     userData.torsoPart; CBZ.humanLimbGeometry(mesh, painter) then bakes it. */
  function shellSpec(rig, kind, opts) {
    const S = rig && rig.torsoShape;
    if (!S) return null;
    opts = opts || {};
    const y0 = opts.y0 != null ? opts.y0 : S.base, y1 = opts.y1 != null ? opts.y1 : S.yTop;
    const box = opts.box || { w: S.W * 2, h: y1 - y0, d: S.D * 2, y: (y0 + y1) / 2 };
    return partSpec(S, kind, box, opts.origin != null ? opts.origin : 0,
      { lod:kind === "jacket" && rig._hairLod === 2 ? 2 : 1, y0, y1, off: opts.off != null ? opts.off : 0.03 * S.vs, flat: opts.flat || 0, lapel: opts.lapel || null, short: !!opts.short });
  }
  CBZ.humanShellSpec = shellSpec;

  // ---- c.badge: a thin metal shield laid on the chest (see makeCharacter) ----
  let _badgeGeo = null;
  function badgeGeometry() {
    if (_badgeGeo) return _badgeGeo;
    const s = 0.074, pts = [[0, 0.62], [-0.26, 0.5], [-0.5, 0.58], [-0.5, 0.12], [-0.34, -0.32], [0, -0.62], [0.34, -0.32], [0.5, 0.12], [0.5, 0.58], [0.26, 0.5]];
    const sh = new THREE.Shape();
    pts.forEach((p, i) => (i ? sh.lineTo(p[0] * s, p[1] * s) : sh.moveTo(p[0] * s, p[1] * s)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: false, curveSegments: 1 });
    g.computeBoundingSphere();
    g._shared = true;
    return (_badgeGeo = g);
  }
  // seat a badge mesh (userData.badgeAt {x, y}) on the body surface, `off`
  // further out (a jacket shell's clearance), tilted to the surface normal and
  // lifted until no corner of the plate sinks into the chest
  const _bn = new THREE.Vector3(), _bz = new THREE.Vector3(0, 0, 1);
  function seatBadgeMesh(S, mesh, off) {
    const at = mesh && mesh.userData && mesh.userData.badgeAt;
    if (!S || !at) return;
    const f = (x, y) => torsoSurfaceZ(S, x, y, 1), e = 0.01, x = at.x, y = at.y;
    const fx = (f(x + e, y) - f(x - e, y)) / (2 * e), fy = (f(x, y + e) - f(x, y - e)) / (2 * e);
    _bn.set(-fx, -fy, 1).normalize();
    let lift = 0;
    for (const dx of [-0.037, 0, 0.037]) for (const dy of [-0.046, 0, 0.046]) {
      const planeZ = f(x, y) + fx * dx + fy * dy;                 // the plate's plane through the centre
      lift = Math.max(lift, (f(x + dx, y + dy) - planeZ) * _bn.z);
    }
    mesh.quaternion.setFromUnitVectors(_bz, _bn);
    const d = lift + (off || 0) + 0.002;
    mesh.position.set(x + _bn.x * d, y + _bn.y * d, f(x, y) + _bn.z * d);
  }
  // CBZ.humanSeatBadge(rig, off): re-seat the rig's c.badge on its outermost
  // layer (city/clothes.js calls it with the jacket shell's clearance, or 0)
  CBZ.humanSeatBadge = function (rig, off) {
    const list = rig && rig.skinSlots && rig.skinSlots.badge;
    if (!list || !rig.torsoShape) return;
    for (let i = 0; i < list.length; i++) seatBadgeMesh(rig.torsoShape, list[i], off);
  };

  /* THE NECK is the head's own skin (entities/faces.js: eight rings under the jaw down
     to y -0.54 in the head's frame, buried under the collarbones). torsoSpec closes
     the shoulders on its base. */
  const NECK_BOT = -0.54;
  /* ONE SHAPE FOR EVERY BODY'S RECORD. A script engine is fast with records whose fields
     were made in the same order, and slow with a hundred that each grew their own way:
     every read of a field is looked up then. The rigs were the slowest kind there is,
     each with a getter of its own (armOutZ), and of a hundred people no two were alike:
     half of what a step spent on people was finding their fields (own bench with the real
     peds.js, 2026-12-22: a third of the time gone by this alone). So the fields a body gets
     sooner or later stand here from the start, empty; that reads the same as not there.
     A new field needs no place here to work; one that many bodies get belongs here. */
  function Rig() {
    this._aa = this._ab = this._abSpd = this._aimHold = this._animAt = this._armCarry = this._armGear = this._armGearZ = this._armP = this._armT =
    this._armV = this._armW = this._autoLod = this._badTeeth = this._bareNeck = this._topOpen = this._bladeNeck = this._bodyVol = this._bp = this._bpLp = this._bpN =
    this._bpNf = this._bpNn = this._cb = this._cbY = this._clothFitDone = this._clothesKey = this._clothesMat = this._combatKit = this._compMeshes =
    this._compRecipe = this._detailKit = this._detailShades = this._dutyKit = this._earAt = this._earK = this._fa = this._faceActor = this._faceIx =
    this._faceOrphan = this._faceOv = this._facePoseP = this._faceReg = this._ffY = this._fitOn = this._fw = this._gFeetNow = this._gFootW =
    this._gG = this._gHeel0 = this._gHeel1 = this._gOn = this._gSt = this._gTurn0 = this._gTurn1 = this._gloved = this._groom0 = this._groomed =
    this._gv = this._gvN = this._handAt = this._hipCompX = this._hipCompY = this._hipCompZ = this._hpName = this._hpOn = this._hpT = this._hurt =
    this._hw = this._ikUsed = this._inkFor = this._inkProfile = this._jacketMesh = this._legRootsMoved = this._legacySeat = this._limp =
    this._lodExt = this._lookNeck = this._mD = this._mFt = this._mFtS = this._mFtV = this._mK = this._mMr = this._mMv = this._mMx = this._mMy =
    this._mMz = this._mNeckK = this._mOwn = this._mPas = this._mPl = this._mPnx = this._mPny = this._mSwingN = this._mYawP = this._mdt =
    this._mountK = this._pelv = this._pelvR = this._pelvRd = this._pelvT = this._pelvYaw = this._planted = this._prevYaw = this._proneB =
    this._proneFast = this._pubT = this._px = this._pxAt = this._rNx = this._rNy = this._rNz = this._readyAt = this._sCovK = this._sPeek =
    this._seatShinScaled = this._seatSol = this._seatSunk = this._shotR = this._skirtMesh = this._sleeveHeads = this._stA = this._stGo = this._stHf =
    this._stHk = this._stT = this._stanceNk = this._sy = this._tierAt = this._tierWait = this._tierN = this._traverseRecover = this._vzS = this._wornKit = this._wt =
    this._wtAt = this._wtL = this._wtN = this._wtO = this._wtS = this._ww = this.ageYears = this.armWear = this.bakeLight = this.band = this.blockT =
    this.bob = this.body = this.breath = this.child = this.crouch = this.detail = this.dodgeT = this.face = this.faceNodes = this.faceRest =
    this.fall = this.feet = this.fightStance = this.footStep = this.gait = this.group = this.handFit = this.handsUp = this.head = this.headForm =
    this.headYaw = this.hipY = this.hitReact = this.kickAim = this.kickDur = this.kickKind = this.kickLandP = this.kickLeg = this.kickT =
    this.kneelB = this.landPose = this.lean = this.limp = this.limpSpeedMul = this.lodReady = this.look = this.low = this.lying = this.metric =
    this.model = this.mouthIn = this.neck = this.parts = this.personId = this.phase = this.physique = this.pose = this.postureSink = this.profile =
    this.pronePose = this.punchAim = this.punchArm = this.punchDur = this.punchKind = this.punchLandP = this.punchLevel = this.punchT =
    this.seatBlend = this.seatLean = this.seatRef = this.setHandLod = this.setHandPose = this.sitting = this.skinSlots = this.skinTone =
    this.slidePose = this.sockets = this.stanceZ = this.standSide = this.standWay = this.stature = this.stoop = this.surrender = this.sway =
    this.torsoBackZ = this.torsoFrontZ = this.torsoShape = this.traversePose = this.typing = this.winded = this._armTuck = this._bpId = this._ffOf =
    this._ffQ = this._ragDim = this._lookWear = this._lookWR = this.working = this._ease = this._tellK = this.driveSteer = this._say = this._slingAt =
    this._temper = this._adsNeck = this._armorArmBase = this._bandana = this._cig = this._clothesIso = this._drag = this._gDip =
    this._gunPoseK = this._gunRestY = this._hat = this._hg = this._hgK = this._hgS = this._hoodMesh = this._huHands = this._huNeck = this._huT =
    this._ikPose = this._inkFam = this._inkFrom = this._inkSeed = this._inkSeed2 = this._jew = this._jewKey = this._jewLocked = this._kneelSol =
    this._lieAim = this._lnK = this._lnN = this._lnPose = this._lnV = this._mHand = this._mHold = this._mKLandE = this._mLandD = this._mountGo =
    this._mountHalfW = this._mountOn = this._mountR = this._mountTop = this._mounts = this._people = this._peopleBrowY = this._peopleHeadBox =
    this._phone = this._brolly = this._pubHype = this._pubPh = this._pubProp = this._reached = this._sAct = this._sArmHurt = this._sBlind = this._sCrawlK =
    this._sDL = this._sLegsGone = this._sLies = this._sNeckY = this._sTorsoHurt = this._saluting = this._stick = this._stickHead = this._stickHint = this._stickJ =
    this._swimHat = this._swims = this._treated = this._vp = this._walk = this.airPose = this.beardStyle = this.blockAt = this.blockHitT =
    this.blockK = this.clean = this.dodgeDir = this.dodgeDur = this.dodgeKind = this.fightPh = this.freezeT = this.gHit = this.gaitDir =
    this._wornLoad = this._carry = this._carryHome = this._carryM = this._carryLook = this._nod = this.loadLean = this.loadTip = this.heritage = this.ink = this.koT = this.leanAt = this.leanTilt = this.legGone = this.legHurt = this.mount = this.reachAmt =
    this.reachArm = this.reachDur = this.reachHigh = this.reachKind = this.reachSide = this.reachT = this.reachTarget = this.selfDrawn =
    this.soldier = this.staggerT = this.taserT = this.windup = this.yardCar = this._blow = this._inkBy =
    this._ws = this._wsR = this._wsWho = this._hsY = this._hsT = this._jyD = this._turnTo = this._slip = this.loadKg = this.loadSide = this.loadFore = this._jos = this._sqK = this._flesh = undefined;
  }
  Object.defineProperties(Rig.prototype, {
    // THE ARMS HANG CLEAR OF WHAT IS WORN (CBZ.humanArmGear): the idle carry is
    // whatever was set, never less than the widest gear claim on this rig
    armOutZ: { get: function () { const z = this._armGearZ, c = this._armCarry; return z > c ? z : c; }, set: function (v) { if (isFinite(v)) this._armCarry = +v; } },
    // A hat comes off in the water: whoever has one hides it with this flag (makeCharacter)
    swimming: { get: function () { return this._swims; }, set: function (v) {
      if (!this._swimHat) { this._swims = v; return; }
      v = !!v; if (v === this._swims) return;
      this._swims = v; CBZ.headwear.setHidden(this, "swim", v);
    } },
  });
  function rigRecord(o) { const r = new Rig(); for (const k in o) r[k] = o[k]; return r; }
  function makeCharacter(c, initialLod) {
    // A city pedestrian first seen in the distance can use the normal
    // second tier from the first cut. Keep this off the appearance record:
    // the same person may be right beside a different player's camera.
    const lod = initialLod === 2 ? 2 : 1;
    if (CBZ.stickLook && CBZ.stickSpec) c = CBZ.stickSpec(c);   // STICK CITY (entities/stickman.js): the skeleton without the look
    const g = new THREE.Group();
    // Keep the world/physics root at scale 1: ragdoll, KO, child rigs and mode
    // reset code legitimately animate `group.scale`. The authored voxel model
    // lives under a stable metre conversion node, so those systems compose with
    // the 1.82m body instead of accidentally erasing the conversion.
    const model = new THREE.Group();
    // HUMAN-RATIO PASS (owner: "make ratios right to human size"). The authored
    // voxel rig is ~2.60u tall; render it at HUMAN_SCALE so an adult stands
    // ~1.82m beside the real-scaled cars/aircraft (audit: player was 4.65u, TALLER
    // than the parked fighter jet). One-line revert: CBZ.CONFIG.CHAR_SCALE_REAL=false
    // restores the legacy 2.60u rig. The eye/camera/aim/hit/mount constants are
    // co-tuned for the ON path (fpsmode eye 1.65, camera pivot 1.7, hit HEAD_Y 1.50,
    // combat aim ~1.5–1.8) — a full revert flips them back too; see the report.
    const charReal = !CBZ.CONFIG || CBZ.CONFIG.CHAR_SCALE_REAL !== false;
    // (x this person's own height: statureOf — one scale on the model node, published as the rig's scale)
    const tall = statureOf(c);
    const humanScale = (!charReal ? 1.0 : ((CBZ.HUMAN_SCALE > 0) ? CBZ.HUMAN_SCALE : 0.70)) * tall;
    model.name = "character-model";
    model.userData.characterModel = true;
    g.userData.humanScale = humanScale;
    /* ---- A BODY IS NOT SCENERY (owner, 2026-07-29) -------------------------
       "there's some weird NPCs that have no outfit, and it's like invisible
       where the outfit should be."

       This one missing tag is how a person loses their clothes. TWO shared
       build-time passes walk the city root and treat everything under it as
       static: core/batch.js's `batchStaticUnder` (merges eligible meshes into
       one buffer and REMOVES the originals from the graph) and
       core/staticfreeze.js's `freezeStaticUnder` (flips matrixAutoUpdate off).
       Both skip a subtree on exactly one condition — `userData.dynamic` —
       and city/mode.js:518-522 runs the pair over `A.root`.

       Its comment claims the pass happens "BEFORE spawnCityPeds/Traffic add
       dynamic rigs to it", and for the ambient crowd that is true. It is NOT
       true for the world builders: biome_forest / biome_farmland / biome_desert
       / biome_snow / marina / bunkers / island_military / island_airport all
       call cityMakePed DURING build(), and peds.js parents every one of them
       to A.root. The ANIMALS already knew — wildlife.js:229 says in so many
       words "BEFORE city/mode.js runs CBZ.batchStaticUnder + CBZ.freezeStaticUnder"
       and tags itself; dogs.js:162 does the same and calls the alternative
       "the statue bug". The file that builds every HUMAN never did.

       What the batcher then takes is decided by userData, and that is why the
       damage looks like clothes: batch.js:429 spares any mesh carrying userData,
       and the limb segments carry clothDims/clothBand from tagCloth below — so
       SLEEVES AND TROUSERS SURVIVE while the untagged chest (an adult male has
       no waist box, so nothing tags his torso), the shoulder yoke and the pelvis
       are merged away at their build-time transform and never draw on the body
       again. A DRESSED mesh carries _cbzFlat and is spared too, so the exposure
       is precisely the PLAIN civilian — the shipping default.

       And it is invisible to the obvious check: a merged-away mesh is still in
       skinSlots, still `visible === true`, still holding a valid material. The
       only tell is that its `.parent` is gone, which is what
       CBZ.cityClothMeshRenders (city/clothes.js) now tests.

       A character animates every frame; there has never been a case where
       baking or freezing one was correct. Revert: CHAR_RIG_DYNAMIC = false. */
    if (CBZ.CONFIG && CBZ.CONFIG.CHAR_RIG_DYNAMIC == null) CBZ.CONFIG.CHAR_RIG_DYNAMIC = true;
    if (!CBZ.CONFIG || CBZ.CONFIG.CHAR_RIG_DYNAMIC !== false) g.userData.dynamic = true;
    g.add(model);

    // ---- BODY PROFILE (c.build: "m" default | "f"; c.age: years | null) ----
    // ONE table read replaces the ~20 `fem ? a : b` ternaries that used to be
    // smeared through this function — the reason the only two bodies this rig
    // could ever build were "man" and "slightly smaller man". Every dimension
    // below now comes from the profile record and NOTHING here branches on sex
    // or age again. ADULT_M holds the exact literals this rig has always used,
    // so the untouched default path (c.build undefined/"m", no c.age) is
    // byte-identical to before this change: same widths, same offsets, same
    // leg height. Adding a body is a row in GROWTH, not new geometry code.
    const physique = physiqueOf(c);
    const P = charProfile(c.build, c.age, physique);
    // Stamped on the ROOT so any system holding only an Object3D can ask what
    // it is looking at — systems/childsafe.js reads exactly these to keep
    // children out of weapons, gore and the kill feed.
    g.userData.charBand = P.band;
    g.userData.charAge = P.ageYears;
    g.userData.charChild = !!P.child;
    const metric = {
      height: 2.60 * P.statureMul * humanScale,
      width: (P.armX * 2 + P.armW) * humanScale,
      depth: (Math.max(P.torsoD, P.pelvisD) + 0.20) * humanScale,
    };
    g.userData.characterMetric = metric;

    // ---- legs (children of root: feet stay planted) ----
    // The hip pivot is wherever the legs actually END. It used to be the
    // constant 0.95, which is precisely why a child could only ever be a
    // shrunken adult: short legs had nowhere to put the hips. Everything above
    // is stacked off this, so a toddler's hips sit at a toddler's height.
    const hipY = P.legUp + P.legLo;
    // c.shins: a different colour below the knee (bare legs under shorts or a
    // swimsuit). Absent = the whole leg is c.legs, exactly as before.
    // BARE OR CLOTHED picks the loft (LIMBS block): a segment the colour of
    // the skin is a bare limb (muscle, knee, calf, ankle); anything else is
    // cloth over it (a trouser leg that falls straight and breaks on the shoe).
    const skinC = c.skin != null ? c.skin : 0xc99b80;
    const vOf = (hex) => (hex != null && hex === skinC ? "bare" : "cloth");
    const shinC = c.shins != null ? c.shins : c.legs;
    const ll = limb("leg", P.legW, P.legUp, P.legLo, P.legW, c.legs, c.shins, vOf(c.legs), vOf(shinC), P.shinK, P, -1, lod);
    const rl = limb("leg", P.legW, P.legUp, P.legLo, P.legW, c.legs, c.shins, vOf(c.legs), vOf(shinC), P.shinK, P, 1, lod);
    // the ANKLE (addFoot): the shoe itself is entities/footwear.js's, fitted
    // once the rig exists (CBZ.footwear.dress below), by role
    addFoot(ll, P, lod); addFoot(rl, P, lod);
    ll.position.set(-P.hipX, hipY, 0); rl.position.set(P.hipX, hipY, 0);
    // STEP WIDTH, from frame zero. animChar damps this channel toward the same
    // value every frame, but a rig that never animates (the charpanel portrait,
    // a paused cinematic) would otherwise stand in a stance it never had.
    ll.rotation.z = P.stanceZ; rl.rotation.z = -P.stanceZ;
    model.add(ll, rl);

    // ---- hip-locked body (pelvis and everything above it) ----------------
    const body = new THREE.Group();
    body.position.y = 0; // bob/sway/lean applied here
    model.add(body);

    // A pelvis overlaps both hip joints and the bottom of the torso. It MUST
    // live on `body`, not beside it on `model`: walking rotates and bobs body
    // round the hip socket, and sharing that transform keeps the overlap rigid.
    // THE BODY SHAPE (TORSO block): one surface per profile/physique/form/age
    // that the pelvis, chest, waist and collar all sample, so they meet.
    const form = headForm(P);
    const elder = (c.age != null && isFinite(c.age) && c.age >= 50) ? Math.round(cl01((c.age - 50) / 30) * 4) / 4 : 0;
    const headZ = 0.035 * elder * (P.torsoH / 0.95);            // an older head carries forward
    const TS = torsoSpec(P, form, elder, headZ);
    // c.pelvis: the hips in their own colour (swim briefs over bare thighs).
    const pelvisY = hipY + 0.03;
    // A BRIEF or the top of the trousers (torsoSpec: WHERE THE HIPS END): bare
    // thighs, or hips in a cloth of their own, wear the brief's cut
    const briefCut = c.legs === skinC || (c.pelvis != null && c.pelvis !== c.legs && c.pelvis !== skinC);
    const pelvis = partMesh(partSpec(TS, "pelvis", { w: P.pelvisW, h: P.pelvisH, d: P.pelvisD, y: pelvisY }, pelvisY, { brief: briefCut }),
      cmat(c.pelvis != null ? c.pelvis : c.legs), lod);
    pelvis.position.set(0, pelvisY, 0);
    pelvis._cbzPelvRig = { body, ll, rl };
    if (pelvis.geometry && pelvis.geometry.userData && pelvis.geometry.userData.pelvisFollow) {
      pelvis.updateMorphTargets();
      pelvis.onBeforeRender = pelvisFollowRender;
    }
    body.add(pelvis);

    // Stature is BAKED INTO THE SEGMENTS (a female rig is shorter because her
    // femur and torso are shorter, a toddler because all of them are), so this
    // node does nothing but the metre conversion.
    model.scale.setScalar(humanScale);

    // ---- the torso column: CHEST, plus a WAIST part on women and children ----
    // base sits a whisker below the hip pivot so the column overlaps the pelvis.
    // neckY is the column's nominal top; the shoulders and the neck pivot fall
    // out of the body shape (TS.shoulderY / TS.pivotY).
    const base = hipY - 0.005;
    const neckY = base + P.torsoH - 0.015;
    const waistH = P.waistShare > 0 ? P.waistShare * P.torsoH : 0;
    const chestBot = base + waistH;
    const chestH = P.torsoH - waistH;
    const chestY = chestBot + chestH / 2;
    const bareX = (hex) => ({ skin: skinC, skinny: hex === skinC });
    const neckBare = (c.collar != null ? c.collar : c.torso) === skinC && !TS.kid;
    const torso = partMesh(partSpec(TS, "chest", { w: P.torsoW, h: chestH, d: P.torsoD, y: chestY }, chestY, Object.assign(bareX(c.torso), { crew: neckBare, close: !TS.kid && c.arms === skinC && c.torso !== skinC, crop: !TS.kid && c.waist === skinC && c.torso !== skinC })), cmat(c.torso), lod);
    torso.position.y = chestY;
    body.add(torso);
    // THE WAIST is the highest-value cheap female cue at gameplay distance, and
    // the SAME part is a toddler's pot belly (the profile numbers do the work).
    let waist = null;
    if (waistH > 0) {
      // c.waist: the midriff in its own colour (a bikini top's bare middle).
      const wy = base + (waistH + WAIST_TUCK) / 2;
      waist = partMesh(partSpec(TS, "waist", { w: P.waistW, h: waistH + WAIST_TUCK, d: P.waistD, y: wy }, wy, bareX(c.waist != null ? c.waist : c.torso)),
        cmat(c.waist != null ? c.waist : c.torso), lod);
      waist.position.y = wy;
      body.add(waist);
    }
    /* ---- the COLLAR (rig.skinSlots.collar) --------------------------------
       This slot was the SHOULDER YOKE: a flat slab laid across the top of the
       chest, bridging it to the arm sockets, with the chin sitting in it (and
       two rounds of z-fight clamps holding its faces off the chest's). The
       body now has real shoulders, so the slab is gone and the slot is what a
       garment actually has there: a COLLAR BAND standing round the base of the
       neck, bottom buried in the trapezius, top folded in to the neck.
       city/clothes.js dresses it with the yoke atlas (shirt collar, the tie
       knot at the throat); flat, it is c.collar (a jumpsuit's lighter collar). */
    const collarBox = { w: 2 * (TS.nRx + 0.022 * TS.vs) * 1.07, h: 0.108 * TS.vs, d: 2 * (TS.nRz + 0.022 * TS.vs) * 1.07, y: TS.yN };
    const collarHex = c.collar != null ? c.collar : c.torso;
    const collar = partMesh(partSpec(TS, "collar", collarBox, TS.yN, { bare: collarHex === skinC }), cmat(c.collar || c.torso), lod);
    collar.castShadow = false;
    collar.position.y = TS.yN;
    body.add(collar);

    // short-sleeve opt-in: the forearm reads as bare skin (peds.js tees).
    // The arm pivots sit inside the shoulder the body shape ends in.
    const shoulderY = TS.shoulderY;
    // The forearm box stops at the WRIST CREASE (handH above the old wrist
    // line, exactly where the box hand used to start), and the real hand
    // hangs from there — see the HANDS block (bodyHandFit / makeBodyHand).
    const foreH = P.armLo - P.handH;
    const foreC = c.shortSleeve ? c.skin : null;
    const vFore = vOf(foreC != null ? foreC : c.arms);
    const la = limb("arm", P.armW, P.armUp, foreH, P.armW, c.arms, foreC, vOf(c.arms), vFore, P.foreW ? 0.9 * P.foreW / P.armW : undefined, P, 1, lod);
    const ra = limb("arm", P.armW, P.armUp, foreH, P.armW, c.arms, foreC, vOf(c.arms), vFore, P.foreW ? 0.9 * P.foreW / P.armW : undefined, P, -1, lod);
    // The chase camera sees the old +X "right" socket on the player's visible
    // left flank. Mirror the arm roots so the semantic right hand — and every
    // weapon attached to it — is actually on the player's right in third person.
    la.position.set(P.armX, shoulderY, 0); ra.position.set(-P.armX, shoulderY, 0);
    la.rotation.z = P.armOutZ; ra.rotation.z = -P.armOutZ;   // idle carry, frame zero
    body.add(la, ra);
    const leftHand = new THREE.Group();
    const rightHand = new THREE.Group();
    // wrist, in the ELBOW group's frame (the upper segment is spent above it)
    leftHand.position.set(0, -P.armLo - 0.01, 0.035);
    rightHand.position.set(0, -P.armLo - 0.01, 0.035);
    leftHand.userData.isSocket = rightHand.userData.isSocket = true;
    la.userData.low.add(leftHand); ra.userData.low.add(rightHand);
    const thirdPersonWeapon = new THREE.Group();
    thirdPersonWeapon.position.set(0.02, -0.03, 0.06);
    thirdPersonWeapon.userData.isSocket = true;
    rightHand.add(thirdPersonWeapon);
    // HANDS: the first-person hand, hung at the wrist crease (HANDS block).
    const handFit = bodyHandFit(P);
    const handL = makeBodyHand(-1, handFit, c.skin, handKind(P, c), lod);
    const handR = makeBodyHand(1, handFit, c.skin, handKind(P, c), lod);
    wristFit(la, handFit); wristFit(ra, handFit);
    if (handL) { la.userData.low.add(handL); la.userData.cap = handL; ownSockets(handL, leftHand); }
    if (handR) { ra.userData.low.add(handR); ra.userData.cap = handR; ownSockets(handR, rightHand, thirdPersonWeapon); }
    // THE ARMS HAVE A RANGE: the drawn shoulder / elbow / wrist hold to it
    // (a shoulder only while it hangs on THIS body: a severed arm tumbles free)
    for (const a of [la, ra]) {
      Object.defineProperty(a, "_armBody", { value: body, writable: true, configurable: true, enumerable: false });   // (not userData: Object3D.copy JSON-clones that)
      a.updateMatrix = shoulderUpdateMatrix;
      a.userData.low.updateMatrix = elbowUpdateMatrix;
      if (a.userData.cap) a.userData.cap.updateMatrix = wristUpdateMatrix;
    }

    // neck pivot so the head can turn/tilt independently. neckDrop sinks the
    // head toward the shoulders for the young: a toddler has no visible neck at
    // all, and that "head sitting straight on the shoulders" read is half of
    // what makes a small body look like a CHILD instead of a distant adult.
    const neck = new THREE.Group();
    neck.updateMatrix = neckUpdateMatrix;   // THE NECK HAS A RANGE (drawn inside it, whoever wrote it)
    // The pivot rides NECK_LEN above the column top (TORSO block), so the
    // neck shows between the chin and the collar; an older head carries forward.
    neck.position.set(0, TS.pivotY, headZ);
    // HEAD_DRAW and the head's own shape (narrower than it is high): the head and all it wears
    neck.scale.set((P.headK || 1) * (P.headX || 1), P.headK || 1, (P.headK || 1) * (P.headZ || 1));
    // head keeps a FRESH (unshared) material — reactions.js / gore.js /
    // crowd.js tint it per actor, so it must not be a shared cache entry. Its
    // GEOMETRY is shared (see SHAPED PARTS): one per form + nose, sized by
    // scale, and it carries the neck, nose and ears in the same skin.
    const headSize = P.headSize;
    const hk = headSize / 0.60;
    const skinHex = c.skin != null ? c.skin : 0xc99b80;
    const hairHex = c.hair != null ? c.hair : 0x4a3526;
    const faceId = faceIdOf(c, form, P, skinHex, hairHex), K = FC.solve(faceId), later = facesLater();
    // the head wears the SHARED tint for its skin tone (world/materials.js
    // CBZ.tintOf): writers go through CBZ.paintMesh / CBZ.ownMaterial
    if (!_headBase) _headBase = mat(0xc99b80);
    // (a day's growth on two men in five: painted into the skin, no beard mesh)
    const jawShade = elder > 0 && (form === "m" || form === "f") ? 4 : form === "m" && (!c.beard || c.beard === "stubble") && (c.beard === "stubble" ? true : c.stubbleShade != null ? !!c.stubbleShade : hashN(skinHex ^ bodySalt(c), hairHex + 0x71) % 5 < 2);
    const grown = form === "m" ? beardGrown(c.beard, hairHex) : 0, top = scalpTop(!c.bald ? hairStyleFor(c, P) : elder > 0 ? "balding" : "", hairHex);
    const head = new THREE.Mesh(headGeometry(faceId, later ? 2 : 0, headShade({ shade: jawShade, grown, top })), CBZ.tintOf(_headBase, skinHex) || mat(skinHex));
    head.position.y = headSize / 2; head.scale.setScalar(hk); head.castShadow = true;
    head.name = "head";
    neck.add(head);
    neck._columnHead = head; head.userData.neckAt = [-0.11 * hk, HEAD_FORMS[headForm(P)].column[2] * hk + head.position.z];      // (where the collar holds it, in the neck's own frame)
    // FACE SCALE NODES. `face` has its origin at the chin (a beard, what hangs
    // in a mouth's corner); `eyesNear` (balls, brows, lashes, teeth) and
    // `eyesFar` (a crowd's eyes) have the head's own. All are scaled by
    // headSize/0.60, so a toddler's face is a toddler's face. The tier
    // (faceDress) toggles only the two EYE GROUPS, never a member mesh, so the
    // per-mesh LODs elsewhere (npc.js ch.detail, warlord campaign faces) and
    // this one can never fight over the same `visible` flag.
    const face = new THREE.Group();
    face.scale.setScalar(hk);
    face.name = "face";
    neck.add(face);
    const eyesNear = new THREE.Group(), eyesFar = new THREE.Group();
    for (const g of [eyesNear, eyesFar]) { g.position.y = headSize / 2; g.scale.setScalar(hk); }
    eyesNear.name = "eyesNear"; eyesFar.name = "eyesFar"; eyesNear.visible = !later; eyesFar.visible = later;
    neck.add(eyesNear, eyesFar);
    const eyeHex = c.eye != null ? c.eye : defaultEye(skinHex, hairHex, c), em = eyeMat(eyeHex), ball = eyeballGeometry(), E = later ? null : nearFace(faceId);
    const le = new THREE.Mesh(ball, em), re = new THREE.Mesh(ball, em);      // (le at -x)
    le.matrixAutoUpdate = re.matrixAutoUpdate = false;                       // (facePose writes them: a true ball in a head drawn narrow, faces.js ballAt)
    FC.ballAt(le.matrix, K, -1, 0, -EYE_DOWN); FC.ballAt(re.matrix, K, 1, 0, -EYE_DOWN);
    le.name = re.name = "eye"; le.matrixWorldNeedsUpdate = re.matrixWorldNeedsUpdate = true;
    const brow = new THREE.Mesh(E ? E.brow() : _noFace, browMat(c.brow != null ? c.brow : browTone(hairHex, skinHex)));
    const lashes = new THREE.Mesh(E ? E.lash() : _noFace, browMat(LASH));
    brow.name = "brow"; lashes.name = "lashes"; brow.renderOrder = lashes.renderOrder = 1; brow.onBeforeRender = faceSeen;
    // the teeth and the tongue: there only while the mouth is open
    const teethM = cmat(0xffffff, { vc: true }), teethUp = new THREE.Mesh(teethGeometry(form, false), teethM), teethLow = new THREE.Mesh(teethGeometry(form, true), teethM);
    teethUp.name = teethLow.name = "teeth"; teethUp.visible = teethLow.visible = false; teethUp.position.z = FC.teethZ(K); FC.jawTurn(teethLow.matrix, K, 0).multiply(_jawM.makeTranslation(0, 0, FC.teethZ(K))); teethLow.matrixAutoUpdate = false; teethLow.matrixWorldNeedsUpdate = true;
    eyesNear.add(le, re, brow, lashes, teethUp, teethLow);
    const farEyes = new THREE.Mesh(crowdEyes(lumOf(eyeHex) > 0.33), cmat(0xffffff, { vc: true }));
    farEyes.name = "farEyes"; FC.eyesAt(farEyes, FC.solve(FC.midOf(faceId)));
    eyesFar.add(farEyes);
    for (const m of [le, re, lashes, farEyes, brow, teethUp, teethLow]) m.castShadow = false;
    /* ---- FACIAL HAIR (entities/heritage.js) --------------------------------
       c.beard: "full" | "boxed" (cut short) | "goatee" | "moustache" |
       "longstache" | "matted" | "stubble". ONE merged mesh per (style, form),
       laid on the skull in the hair's own material (see beardGeometry), over a
       shade painted into the skin; stubble is the shade alone. */
    const beardParts = [];
    const kin = kinOf(c, skinHex, hairHex), coily = coilyHair(hairStyleFor(c, P), skinHex, kin), beardId = beardHas(c.beard) ? beardStyle(c.beard, coily) : null;
    if (beardId) {
      const bd = new THREE.Mesh(later ? crowdBeard(beardId, faceId, form, 2) : E.beard(beardId), cmat(beardTone(hairHex, elder), { hair: true }));
      bd.castShadow = false; bd.name = "beard"; bd.visible = !(later && beardNear(beardId));
      face.add(bd); beardParts.push(bd);
    }
    body.add(neck);

    // ---- accessories (all on the body so they move with it) ----
    // Jumpsuit STRIPES were three 0.94-wide slabs round a box; now each is a
    // band of the body's own surface, held 1 cm off it (TORSO block shells).
    if (c.stripes) for (let i = 0; i < 3; i++) {
      const yc = base + (1.18 + i * 0.28 - 0.945) / 0.95 * P.torsoH, hh = 0.06 * TS.vs;
      const sp = partSpec(TS, "band", { w: P.torsoW + 0.03, h: 2 * hh, d: P.torsoD + 0.03, y: yc }, yc, { y0: yc - hh, y1: yc + hh, off: 0.012 * TS.vs });
      const s = partMesh(sp, cmat(c.stripes), lod);
      s.castShadow = false;
      s.position.y = yc; body.add(s);
      (body.userData.stripes || (body.userData.stripes = [])).push(s);
    }
    const beltParts = [], badgeParts = [], capParts = [], hairParts = [];
    // BELTS ARE PAINTED, NOT GEOMETRY (owner). With CHAR_BELT_PAINTED on
    // (default) the geometric band+buckle is skipped entirely — no hidden
    // meshes, beltParts stays empty (so every skinSlots.belt recolor call site
    // safely no-ops) — and the belt read comes from the painted garment
    // textures in city/clothes.js. Flip CHAR_BELT_PAINTED false to rebuild the
    // geometric belt: CHAR_BELT_V2 then chooses the build-aware band (default)
    // or the legacy fixed band, exactly as before.
    if (c.belt && CBZ.CONFIG.CHAR_BELT_PAINTED === false) {
      if (CBZ.CONFIG.CHAR_BELT_V2 !== false) {
        // Build-aware waist band straddling the torso→pelvis seam, so it is
        // sized off BOTH boxes of the CURRENT build: a hair NARROWER than the
        // shirt (torso W 0.92/0.78) so it tucks in instead of shelving past the
        // silhouette, and PROUD of the hips (pelvis W 0.84/0.72, D 0.48/0.43) so
        // it hugs the waist. Every offset is 0.01–0.03 — nothing coplanar with
        // the torso/pelvis faces it overlaps (TBDR z-fight guard) — and the band
        // follows the collar/stripe grammar (H 0.14) instead of a fat 0.16 slab.
        // The old fixed 0.96 band ignored `fem` entirely (see CHAR_BELT_V2).
        // Sized off the CURRENT build's boxes: a hair narrower than the shirt so
        // it tucks in, proud of the hips so it hugs. Profile-driven now, so a
        // child's belt is a child's belt instead of a hula hoop.
        const beltW = (waist ? P.waistW : P.torsoW) * 0.98;
        const beltD = (waist ? P.waistD : P.torsoD) * 1.04;
        const beltY = base + Math.max(0.06, waistH * 0.45);
        const belt = new THREE.Mesh(boxGeom(beltW, 0.14 * P.statureMul, beltD), cmat(c.belt));
        belt.position.y = beltY; body.add(belt); beltParts.push(belt);
        // Buckle plate: shorter than the band (H 0.10, seated within it) and
        // straddling the band's front face (beltD/2 → half its depth buried in
        // the band, half proud) so it reads raised and never floats off.
        // Derived from the band, not from sex — the last `fem ?` in this
        // function is gone, which was the whole point of the profile table.
        const buckle = new THREE.Mesh(boxGeom(beltW * 0.20, 0.10, 0.06), cmat(0xffd451));
        buckle.position.set(0, beltY, beltD / 2); body.add(buckle); beltParts.push(buckle);
      } else {
        const belt = new THREE.Mesh(boxGeom(0.96, 0.16, 0.54), cmat(c.belt));
        belt.position.y = 1.02; body.add(belt); beltParts.push(belt);
        const buckle = new THREE.Mesh(boxGeom(0.18, 0.16, 0.06), cmat(0xffd451));
        buckle.position.set(0, 1.02, 0.29); body.add(buckle); beltParts.push(buckle);
      }
    }
    /* THE BADGE was a 16 cm gold CUBE on the wearer's RIGHT. It is a thin
       metal shield now (~5 x 6 cm), on the LEFT chest (+x: the rig faces +z,
       its right arm is at -x) just above where a pocket flap sits, laid on the
       real surface and tilted to its normal. Police/CO/sheriff rigs carry
       their badge in entities/dutykit.js's merged kit instead; this one is
       for rigs built with c.badge (warlord rank badges). When a jacket shell
       goes on, city/clothes.js re-seats it onto the shell (CBZ.humanSeatBadge). */
    if (c.badge) {
      const badge = new THREE.Mesh(badgeGeometry(), cmat(0xffd451));
      badge.castShadow = false;
      const by = base + P.torsoH * 0.73, bx = 0.40 * TS.at(by).a;
      badge.userData.badgeAt = { x: bx, y: by };
      body.add(badge); badgeParts.push(badge);
      seatBadgeMesh(TS, badge, 0);
    }
    /* HEADWEAR (entities/headwear.js, CBZ.headwear) is fitted AFTER the rig
       exists — c.cap (a role's uniform hat: c.capKind picks which) and c.hat
       (a civilian's sun hat or cap) both go through CBZ.headwear.wear below.
       The HAIR IS ALWAYS BUILT now (a cap no longer deletes it): headwear
       compresses it under the crown, and whatever hangs below the band (a
       ponytail, long hair under a helmet) still falls out from under it. */
    if (!c.bald) {
      // c.bald (entities/heritage.js): a SHAVED head is no hair mesh at all —
      // the scalp is the skull's own skin, not a skin-coloured cap.
      // ONE MERGED SHELL — see the HAIR SHELL block above for the owner bug and
      // why a skull-cap-plus-back-plank can never be fixed by tucking. The
      // boxes are merged into a single cached BufferGeometry, so the seam
      // cannot exist (there is no seam) and a long-haired woman now costs ONE
      // draw call where she used to cost two.
      let styleId = hairStyleFor(c, P);
      // the shoulder yoke as THIS rig built it, in the unit head frame (the
      // neck pivot, scaled by the head): a young body's hair is fitted to it
      const hairYoke = {
        // (the torso merge: the collar is now a band round the neck base, so the
        // yoke's reach is the profile's shoulder yoke, its top the band's top)
        // (body lengths over the neck pivot's own scale, per axis: the hair is
        // built in the head's frame, which is drawn at HEAD_DRAW and squeezed)
        top: Math.round((collar.position.y + collarBox.h / 2 - neck.position.y) / (hk * neck.scale.y) * 200) / 200,
        back: Math.round(-(TS.at(TS.yN - 0.05 * TS.vs).zb + 0.01) / (hk * neck.scale.z) * 200) / 200,
        half: Math.round((TS.nRx + 0.03 * TS.vs) / (hk * neck.scale.x) * 200) / 200,
        // the shoulder: each upper arm's top dome is centred ON its pivot, so a
        // ball there is the shoulder in every arm pose
        armX: Math.round(P.armX / (hk * neck.scale.x) * 200) / 200,
        armY: Math.round((shoulderY - neck.position.y) / (hk * neck.scale.y) * 200) / 200,
        armR: Math.round(P.armW / 2 / (hk * neck.scale.y) * 200) / 200,
      };
      const cut = cutOn(styleId, coily), hairMesh = new THREE.Mesh(hairGeometry(cut, headSize, false, hairYoke), cmat(c.hair || 0x4a3526, { hair: true }));
      hairMesh.userData.hairYoke = hairYoke;    // headwear.js: pass it as hairGeometry's 4th argument
      hairMesh.castShadow = true;
      hairMesh.userData.hairStyle = styleId; hairMesh.userData.hairCut = cut; hairMesh.userData.hairCoils = coilyHair("", skinHex, kin);
      hairMesh.userData.hairS = headSize;       // headwear.js rebuilds the style (afro -> curly) under a crown
      // the near/far pair setHairLod swaps between (headwear may replace both)
      hairMesh.userData.hairLods = { near: hairMesh.geometry, far: hairGeometry(cut, headSize, true, hairYoke) };
      // HAIR FOLLOW (above): a style that hangs behind the nape keeps its
      // length on the back while the head turns
      if (hairMesh.geometry.userData.hairFollow) {
        hairMesh.material.morphTargets = true;
        hairMesh.updateMorphTargets();
        hairMesh.userData.hairFollow = true;
        hairMesh.onBeforeRender = hairFollowRender;
      }
      neck.add(hairMesh); hairParts.push(hairMesh);
    }

    // painted-clothing atlas metadata: which vertical band of the garment row
    // each segment shows (0=hem/wrist, 1=shoulder/waist). city/clothes.js
    // reads these to UV-map split limbs; absent tags = whole row (legacy).
    // Profile-driven, so a painted sleeve lands on a child's short arm in the
    // same place it lands on an adult's instead of running off the end of it.
    // At adult-male numbers every value below is the literal that was here.
    const tagCloth = (mesh, dims, band) => { mesh.userData.clothDims = dims; mesh.userData.clothBand = band; };
    // THE TORSO COLUMN IS TWO BOXES NOW for any body with a waist, and a
    // garment row painted across it must be SPLIT or every horizontal feature
    // in it (hem, belt, waistband, print) draws twice — once on the chest and
    // again on the waist, which is exactly the doubled belt line you would see.
    // Tagged here, at the only place that knows the real split, so city/
    // clothes.js never has to re-derive it from a copy of WAIST_TUCK that can
    // silently drift out of step with this file.
    if (waist) {
      const wh = waistH + WAIST_TUCK;
      tagCloth(torso, [P.torsoW, chestH, P.torsoD], [waistH / P.torsoH, 1]);          // TOP of the row
      tagCloth(waist, [P.waistW, wh, P.waistD], [0, Math.min(1, wh / P.torsoH)]);     // BOTTOM of the row
    }
    // the sleeve is shoulder -> wrist crease (the hand is skin, not garment)
    const armLen = P.armUp + foreH, legLen = P.legUp + P.legLo;
    const alw = (P.foreW || P.armW) * 0.9, llw = P.legW * (P.shinK || 0.9);
    tagCloth(la.userData.main, [P.armW, P.armUp, P.armW], [1 - P.armUp / armLen, 1]);
    tagCloth(ra.userData.main, [P.armW, P.armUp, P.armW], [1 - P.armUp / armLen, 1]);
    tagCloth(la.userData.lower, [alw, foreH + 0.06, alw], [0, (foreH + 0.06) / armLen]);
    tagCloth(ra.userData.lower, [alw, foreH + 0.06, alw], [0, (foreH + 0.06) / armLen]);
    tagCloth(ll.userData.main, [P.legW, P.legUp, P.legW], [1 - P.legUp / legLen, 1]);
    tagCloth(rl.userData.main, [P.legW, P.legUp, P.legW], [1 - P.legUp / legLen, 1]);
    tagCloth(ll.userData.lower, [llw, P.legLo + 0.06, llw], [0, (P.legLo + 0.06) / legLen]);
    tagCloth(rl.userData.lower, [llw, P.legLo + 0.06, llw], [0, (P.legLo + 0.06) / legLen]);

    const rig = rigRecord({
      group: g, model, metric, body, neck, head,
      parts: { ll, rl, la, ra },
      low: { ll: ll.userData.low, rl: rl.userData.low, la: la.userData.low, ra: ra.userData.low },
      sockets: { leftHand, rightHand, weapon: rightHand, thirdPersonWeapon },
      // The body this rig was BUILT from. Every downstream system that used to
      // guess an adult constant (seated hip height, mount points, gait
      // multipliers, child protection) reads it from here instead.
      profile: P, hipY, band: P.band, child: !!P.child, ageYears: P.ageYears,
      stanceZ: P.stanceZ, _armCarry: P.armOutZ, gait: P.gait || GAIT_NEUTRAL,
      skinSlots: {
        // torso[0] stays the CHEST box — clothes.js and wounds.js both index
        // [0] and would otherwise start painting/bleeding on a waistband.
        torso: waist ? [torso, waist] : [torso],
        collar: [collar],
        legs: [ll.userData.main, rl.userData.main],
        legsLower: [ll.userData.lower, rl.userData.lower],
        pelvis: [pelvis],
        shoes: [ll.userData.cap, rl.userData.cap].filter(Boolean),
        arms: [la.userData.main, ra.userData.main],
        armsLower: [la.userData.lower, ra.userData.lower],
        hands: [la.userData.cap, ra.userData.cap].filter(Boolean),
        head: [head],
        stripes: body.userData.stripes || [],
        belt: beltParts,
        badge: badgeParts,
        cap: capParts,
        hair: hairParts,
        beard: beardParts,
      },
      // posed ONLY through CBZ.human.facePose (systems/facial.js animates it):
      // eyeL/eyeR the balls (their matrices are the gaze); everything else a
      // face does is the head's own moving parts, and the brows' and lashes'
      // that lie on it. The teeth (mouthIn) are not in this record: they stay
      // hidden while the mouth is shut.
      face: { eyeL: le, eyeR: re, lashes, brow },
      mouthIn: { teethUp, teethLow },
      faceNodes: { near: eyesNear, far: eyesFar, farEyes },
      // id: his face (faces.js); K: its shape; eye*: a ball's middle in faceNodes.near's
      // frame, mouthY and lipZ the middle of the lips in `face`'s (y up from the chin)
      faceRest: { v2: true, id: faceId, K, eyeX: K.eye[0] / K.U[0], eyeY: K.eye[1] / K.U[1] - 0.30, eyeZ: K.eye[2] / K.U[2], mouthY: 45 / K.U[1], lipZ: (FC.M0[0 + FD.seam[0][0] * 3 + 2] + 4) / K.U[2] + FC.teethZ(K),
                  form: form, shade: jawShade, grown: grown, top: top, beard: beardId, coily: coily, look: 0, near: true, mid: later },
      headForm: form,
      detail: [le, re, farEyes, brow, lashes].concat(hairParts, beardParts, capParts, body.userData.stripes || [], badgeParts),
      phase: Math.random() * 6.28,  // desync gaits between actors
      bob: 0, breath: Math.random() * 6.28,
      lean: 0, sway: 0, headYaw: 0,
      // the tone this rig was BUILT with — skin-showing painted garments
      // (clothes.js wifebeater etc.) read it so a bare shoulder matches the
      // face instead of a hard-coded shared-atlas tan.
      skinTone: c.skin != null ? c.skin : 0xc99b80,
      // THE BODY SHAPE (TORSO block): garment shells, badges and ties read it
      torsoShape: TS, physique: physique, stature: tall,
      torsoFrontZ: function (x, y) { return torsoSurfaceZ(TS, x, y, 1); },
      torsoBackZ: function (x, y) { return torsoSurfaceZ(TS, x, y, -1); },
    });
    // HANDS: rig.setHandPose / rig.setHandLod (HANDS block above makeCharacter)
    // the look this body was built from (entities/people.js builds the same
    // person as a real skinned body from it: skin, hair, beard, heritage, age)
    rig.look = c;
    if (!later) facePose(rig, REST_POSE);      // (his lids at rest from the first picture on, not only once systems/facial.js has seen him)
    rig.handFit = handFit;
    wristTwist(rig);
    rig.setHandPose = function (side, pose) { setBodyHandPose(rig, side, pose); };
    // one distance LOD for the whole body: the hands (fphands body LODs) and
    // the limb lofts (LIMBS block) swap together
    rig.setHandLod = function (lod) { rig._lodExt = true; rig._tierN = (rig._tierN | 0) + 1; setBodyHandLod(rig, lod); setLimbLod(rig, lod); setHairLod(rig, lod); setTorsoLod(rig, lod); };
    rig.lodReady = function (lod, ms) { return lodReady(rig, lod, ms); };
    /* A rig no system LODs (every mode but the city crowd) checks every 24th
       animChar whether it is still worth its fine hands, limbs and hair: by
       how tall his head is on the screen that draws him (systems/facial.js
       rigHeadPx, with hysteresis), or, on a page without faces, by the old
       26/30 m from the camera. The player's own rig stays near.
       WHO ASKS: facial.js's tick, once it is there. It was animChar's 24th call
       alone, and a body thrown or dead has no animChar, a far walker one in
       three: they kept the full body for seconds, or for good. */
    /* HIS LIGHT BODY, MADE WHILE HE IS. Its geometry is baked the first time it is
       worn, and a crowd puts theirs on together, in the first second anybody
       sees them. Worn once and taken off again, it is there. `keep`: he goes on
       in it (one of a crowd: the near few put on the full one when they are
       first seen, not the other ninety the light one). */
    let lodTick = (Math.random() * 24) | 0, lodNow = lod, handNow = lod;
    rig.bakeLight = function (keep) {
      setBodyHandLod(rig, 2); setLimbLod(rig, 2); setHairLod(rig, 2); setTorsoLod(rig, 2); faceMid(rig, true);
      if (keep) { lodNow = handNow = 2; return; }
      setBodyHandLod(rig, 1); setLimbLod(rig, 1); setHairLod(rig, 1); setTorsoLod(rig, 1); faceMid(rig, false);
    };
    // (a phone's crowd on one set of parts, two sets are twice the draws: there a
    // light body's own error, a centimetre, is still under one point of the screen)
    const LIGHT = CBZ.deviceClass === "phone" ? 22 : 13;
    pelvis._cbzPelvRig.ch = rig;
    rig._autoLod = function (asked) {
      if (!asked && (CBZ.rigTiers || ++lodTick < 24)) return;      // (facial.js asks, where it measures: rigTiers)
      lodTick = 0;
      const cam = CBZ.camera;
      if (!cam || rig === CBZ.playerChar) return;
      let want, hand;
      if (CBZ.rigHeadPx) {
        // (as big as he is to the eye: a phone's two pixels in every point show no more of him)
        const px = CBZ.rigEyePx ? CBZ.rigEyePx(rig) : CBZ.rigHeadPx(rig);
        if (px <= 0) return;                         // on nobody's screen: no reason to touch him
        want = lodNow === 2 ? (px > LIGHT + 2 ? 1 : 2) : (px < LIGHT ? 2 : 1);
        // two hands are a third of a body's vertices, and smaller than his head
        hand = handNow === 2 ? (px > 20 ? 1 : 2) : (px < 17 ? 2 : 1);
      } else {
        const e = g.matrixWorld.elements, c = cam.matrixWorld.elements, dx = e[12] - c[12], dy = e[13] - c[13], dz = e[14] - c[14];
        const d2 = dx * dx + dy * dy + dz * dz;
        hand = want = lodNow === 2 ? (d2 < 26 * 26 ? 1 : 2) : (d2 > 30 * 30 ? 2 : 1);
      }
      rig._tierAt = want; rig._handAt = hand;
      if (hand !== handNow) { handNow = hand; rig._tierN = (rig._tierN | 0) + 1; setBodyHandLod(rig, hand); }
      // (what he has on for that distance is cut first, a piece a frame; close before the eye there is no waiting)
      if (want !== lodNow && (rig._tierWait = (rig._tierWait | 0) + 1) < 90 && !lodReady(rig, want)) return;
      rig._tierWait = 0;
      if (want !== lodNow) { lodNow = want; rig._tierN = (rig._tierN | 0) + 1; setLimbLod(rig, want); setHairLod(rig, want); setTorsoLod(rig, want); }
    };
    // HEADWEAR: the role's uniform hat (c.cap = its colour, c.capKind the kind,
    // "peaked" when unsaid — the police/guard cap every c.cap caller wanted)
    // and a civilian's hat over the hair (c.hat "sun" | "cap", c.hatColor).
    // skinSlots.cap is kept filled with the role hat's meshes (headwear.js).
    if (lod === 2) setHairLod(rig, lod);
    const HW = CBZ.headwear;
    if (HW) {
      if (c.cap) HW.wear(rig, c.capKind || "peaked:police", { owner: "outfit", color: c.cap, accent: c.capAccent,
        metal: c.capMetal || (/police/.test(c.capKind || "peaked:police") ? "silver" : undefined) });
      if (c.hat) HW.wear(rig, c.hat === "sun" ? "sun" : (c.hat === "cap" ? "ballcap" : c.hat), { owner: "beach", color: c.hatColor, backward: !!c.hatBack });
    }
    // A c.hat comes off in the water: every swimmer's pose (poseSwimmer) sets
    // rig.swimming true and the caller clears it on landing, so the hat rides
    // that one flag — no caller has to remember it, and it costs a compare.
    // The hair under it springs back (headwear.js un-compresses it).
    if (c.hat && HW) { rig._swimHat = true; rig._swims = false; }
    if (c.clothes && CBZ.applyClothes) CBZ.applyClothes(rig, c.clothes);
    // THE SHOES (entities/footwear.js): by role, on the ankle pivots; the
    // wardrobe re-rolls them against the outfit (CBZ.footwear.restyle)
    if (CBZ.footwear) CBZ.footwear.dress(rig, c);
    else if (!_footWarned && typeof console !== "undefined") { _footWarned = true; console.warn("character.js: entities/footwear.js not loaded before makeCharacter — bodies have no shoes"); }
    rig.feet = { ll: ll.userData.foot, rl: rl.userData.foot };
    if (CBZ.wristwatch) CBZ.wristwatch.fit(rig, c);   // entities/watch.js: the watch on the left wrist, by role
    // every face on the page lives (blinks, looks, talks, LODs) through
    // systems/facial.js; a page without it keeps a still, near-tier face
    if (typeof CBZ.faceRegister === "function") CBZ.faceRegister(rig);
    if (CBZ.stickLook && CBZ.stickify) CBZ.stickify(rig, c);   // STICK CITY: every part becomes a stick, the hat goes on
    return rig;
  }

  // shortest-arc angle lerp
  function lerpAngle(a, b, t) {
    let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  // frame-rate-independent approach: x → target by `rate` (per second)
  function damp(cur, target, rate, dt) {
    return cur + (target - cur) * (1 - Math.exp(-rate * dt));
  }
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth01 = (v) => {
    v = clamp01(v);
    return v * v * (3 - 2 * v);
  };
  const smoother01 = (v) => {
    v = clamp01(v);
    return v * v * v * (v * (v * 6 - 15) + 10);
  };
  /* ---- HANDS ON THE OBSTACLE (vault / mantle) ------------------------------
     OWNER: "vaulting things, just like use of hands in physical world and
     code behind that." The vault poses were Euler tables: a shoulder swung to
     -1.8 rad and an elbow to -0.5 whatever the wall was, so the "planted"
     hand hung in the air half a metre over a waist-high wall (and a metre
     over a car roof), and the mantle's own solve was sagittal-only. A hand
     that carries the body over something is ON it: the palm flat on the top,
     at a real point a hand's width in from the near edge, fingers pointing
     the way the body goes, held there in the WORLD while the body swings over
     it, and let go when the shoulder has passed out of the arm's reach.

     Two things make that true instead of a pose:
       · the palm is solved onto the point every frame (charArmTo.plant: the
         exact arm IK plus the palm laid on the surface);
       · the body COMES DOWN TO its hands. The trajectory (physics.js) carries
         the feet over the top; a real vaulter's hips skim the obstacle with
         the legs tucked or swung aside, which puts the shoulders an arm's
         length over the plant. The rig is lowered (ch.model, the node the
         legs and torso hang from) by exactly what the planted arm needs,
         never so far that the pelvis or a foot goes into the obstacle or the
         ground under it. What cannot be reached stays reached-for, measured
         (tp._plantRes), never faked.
     Plants per move: mantle both hands at the lip; kong both hands out on the
     top; speed and spin one hand (the left, the side the legs swing past). */
  const _tpP = new THREE.Vector3(), _tpS = new THREE.Vector3(), _tpUp = new THREE.Vector3(0, 1, 0);
  const _tpDir = new THREE.Vector3(), _tpA = new THREE.Vector3(), _tpB = new THREE.Vector3(), _tpM = new THREE.Vector3();
  const _plantW = { l: 0, r: 0 }, _spinP = new THREE.Vector3();
  const TRAV_PLANTS = {
    // [arm, lateral share (+ = left), inset from near edge (m or negative = frac of span), finger turn (+ = left/+X, - = right/-X)]
    mantle: [["l", 0.88, 0.07, 0.10], ["r", 0.88, 0.07, 0.10]],
    kong:   [["l", 0.96, 0.16, 0.0],  ["r", 0.96, 0.16, 0.0]],
    speed:  [["l", 1.38, 0.14, -0.18]],
    lazy:   [["l", 1.34, 0.14, -0.18], ["r", 1.42, -0.84, 0.18]],
    spin:   [["l", 1.34, 0.14, -0.18], ["r", 1.42, -0.84, 0.18]],
  };
  function travPlantPoints(ch, tp) {
    const key = tp.kind === "mantle" ? "mantle" : (TRAV_PLANTS[tp.style] ? tp.style : "speed");
    const spec = TRAV_PLANTS[key];
    if (!spec || tp.ledgeX == null || tp.top == null) return null;
    if (tp._plants && tp._plantsCh === ch) return tp._plants;
    const sc = (ch.model && ch.model.scale && ch.model.scale.x) || 0.7;
    const shHalf = ch.parts && ch.parts.la ? Math.abs(ch.parts.la.position.x) * sc : 0.20;
    const halfW = Math.min(0.26, Math.max(shHalf + 0.02, ((ch.metric && ch.metric.width) || 0.9) * 0.28));
    const span = Math.max(0.08, tp.span || 0.3);
    const deep = Math.max(0.03, span * 0.5);
    const out = [];
    for (let i = 0; i < spec.length; i++) {
      const sd = spec[i], side = sd[0] === "l" ? 1 : -1;
      let inset;
      if (sd[2] < 0) {
        // Far-side second beat (lazy/hood-slide push-off hand): sits on the far half of the surface
        inset = Math.max(Math.min(span - 0.08, span * (-sd[2])), Math.min(span - 0.06, 0.22));
      } else {
        inset = Math.min(deep, tp.car ? Math.max(sd[2], 0.24) : sd[2]);
      }
      const lat = halfW * sd[1] * side;
      // Outward finger turn (about world +Y): +side turns left hand toward +X (left),
      // right hand toward -X (right) — natural anatomical palm placement on a vault.
      const turn = (sd[3] || 0) * side;
      const ct = Math.cos(turn), st = Math.sin(turn);
      // Local +X (left) in world is (dirZ, 0, -dirX); forward is (dirX, 0, dirZ)
      const fx = tp.dirX * ct + tp.dirZ * st;
      const fz = tp.dirZ * ct - tp.dirX * st;
      out.push({
        arm: sd[0],
        p: new THREE.Vector3(tp.ledgeX + tp.dirX * inset + tp.dirZ * lat, tp.top, tp.ledgeZ + tp.dirZ * inset - tp.dirX * lat),
        fg: new THREE.Vector3(fx, 0, fz).normalize(),
        res: 0,
      });
    }
    tp._plants = out; tp._plantsCh = ch;
    return out;
  }
  // what is under a world point during the move: the obstacle's top inside
  // its footprint (along the move line), the ground either side of it
  // (ramped over the last 15 cm either side: a foot about to cross the face
  // has to be over the top already, or the body would pop up the frame it did)
  function travSupportY(tp, x, z) {
    const t = (x - tp.ledgeX) * tp.dirX + (z - tp.ledgeZ) * tp.dirZ, span = tp.span || 0;
    if (t >= -0.02 && t <= span + 0.02) return tp.top;
    const ground = t < 0 ? (tp.startY != null ? tp.startY : 0) : (tp.endY != null ? tp.endY : 0);
    const out = t < 0 ? -t : t - span;
    return ground + (tp.top - ground) * (1 - smooth01((out - 0.02) / 0.14));
  }
  /* weight = how much this plant carries the arm this frame (the move's own
     envelope). Gently settles model height so loaded arms stay in their strong
     weight-bearing range (~72-92% of arm length, NEVER crushing shoulders to
     25 cm above the wall where elbows fold 125 deg and wrists break), keeps
     both feet cleanly above the obstacle top, and solves palms flat on the
     real surface without abrupt 1-frame pops. */
  function traversePlants(ch, tp, weights, lower, pivotY, dt) {
    const plants = travPlantPoints(ch, tp);
    const CA = CBZ.charArmTo;
    if (!plants || !CA || !CA.plant || !ch.model || !ch.group) return false;
    ch.group.updateMatrixWorld(true);
    const scale = ch.model.matrixWorld.getMaxScaleOnAxis() || 0.7;
    pivotY = pivotY || 0;
    const gs = scale / (ch.model.scale.y || 1);
    const cur = lower ? (tp._drop || 0) : 0;
    if (!ch._seatSunk) { ch.model.position.y = pivotY - cur / gs; ch.group.updateMatrixWorld(true); }
    // Measure how much gentle vertical settle (if any) keeps loaded shoulders
    // inside arm reach (~86% of palmSpan) without ever crushing the arm.
    let need = 0, any = false;
    for (let i = 0; i < plants.length; i++) {
      const w = weights[plants[i].arm] || 0;
      if (w <= 0.01) continue;
      any = true;
      const part = plants[i].arm === "l" ? ch.parts.la : ch.parts.ra;
      part.getWorldPosition(_tpS);
      const reach = CA.palmSpan(ch, plants[i].arm) * 0.88;
      const P = plants[i].p;
      const h = Math.hypot(_tpS.x - P.x, _tpS.z - P.z);
      if (h >= reach * 0.96) continue;
      const wantY = Math.sqrt(Math.max(0, reach * reach - h * h));
      // Only settle downward when the shoulder is HIGHER than natural arm reach;
      // never shove shoulders closer than 58% of arm length above the palm.
      const minClear = CA.palmSpan(ch, plants[i].arm) * 0.58;
      const targetH = Math.max(minClear, wantY);
      const baseShY = _tpS.y + cur;
      const wantDrop = baseShY - (P.y + targetH);
      if (wantDrop > 0) need = Math.max(need, wantDrop * w);
    }
    const hy = hipYOf(ch);
    // Measure the ACTUAL tilted/dropped pelvis world position on ch.body so
    // the pelvis/butt ALWAYS keeps >= 24 cm clearance above the obstacle top
    // (real daylight under the hips — never sitting inside the concrete!).
    _tpP.set(0, hy, 0);
    if (ch.body) ch.body.localToWorld(_tpP); else ch.model.localToWorld(_tpP);
    const pelvClear = tp.kind === "mantle" ? 0.15 : 0.26;
    const allow = cur + _tpP.y - (travSupportY(tp, _tpP.x, _tpP.z) + pelvClear);
    const wantTotal = lower ? Math.max(-0.32, Math.min(Math.max(0, need), allow, 0.46)) : 0;
    let total = (dt && dt > 0) ? damp(cur, wantTotal, 28, dt) : wantTotal;
    if (!ch._seatSunk) { ch.model.position.y = pivotY - total / gs; ch.group.updateMatrixWorld(true); }
    /* ---- FULL-BODY OBSTACLE CLEARANCE (PELVIS, THIGHS, KNEES, SHINS, FEET) --
       Test ALL segments along both legs (mid-thigh, knee, mid-shin, and foot)
       against travSupportY so NO part of either leg ever slices through a
       wall or car corner. */
    let lift = 0;
    const feet = ch.feet, knees = ch.low;
    const sideVault = tp.kind === "vault" && (tp.style === "speed" || tp.style === "lazy" || tp.style === "spin");
    if (feet && knees) {
      for (let li = 0; li < 2; li++) {
        const side = li ? "rl" : "ll";
        const leg = ch.parts[side], knee = knees[side], foot = feet[side];
        if (!leg || !knee || !foot) continue;
        const shortOf = function () {
          leg.updateMatrixWorld(true);
          leg.getWorldPosition(_tpB);       // hip socket
          knee.getWorldPosition(_tpM);      // knee
          foot.getWorldPosition(_tpA);      // foot / ankle
          let s = travSupportY(tp, _tpA.x, _tpA.z) + 0.10 - _tpA.y;
          // Knee clearance (strict across all vaults and mantles)
          const kMargin = tp.kind === "mantle" ? 0.08 : 0.095;
          const sk = travSupportY(tp, _tpM.x, _tpM.z) + kMargin - _tpM.y;
          if (sk > s) s = sk;
          // Mid-shin clearance
          const sx = (_tpM.x + _tpA.x) * 0.5, sy = (_tpM.y + _tpA.y) * 0.5, sz = (_tpM.z + _tpA.z) * 0.5;
          const ss = travSupportY(tp, sx, sz) + (tp.kind === "mantle" ? 0.065 : 0.085) - sy;
          if (ss > s) s = ss;
          // Mid-thigh clearance (prevents thighs slicing through top edge)
          const tx = (_tpB.x + _tpM.x) * 0.5, ty = (_tpB.y + _tpM.y) * 0.5, tz = (_tpB.z + _tpM.z) * 0.5;
          const st = travSupportY(tp, tx, tz) + (tp.kind === "mantle" ? 0.05 : 0.10) - ty;
          if (st > s) s = st;
          return s;
        };
        let sh = shortOf();
        for (let it = 0; it < 14 && sh > 0.004; it++) {
          const hx = leg.rotation.x, hz = leg.rotation.z, kx = knee.rotation.x;
          let best = sh, bh = hx, bhz = hz, bk = kx;
          const tries = sideVault
            ? [[-0.22, -0.14, 0.24], [-0.22, 0, -0.22], [0, -0.22, 0.24], [0, -0.22, 0], [-0.24, 0, 0], [0, 0, 0.30], [0.22, -0.14, 0.30]]
            : [[-0.24, 0, 0.28], [-0.24, 0, 0], [0, 0, 0.32], [0.22, 0, 0.32], [-0.24, 0, -0.26]];
          for (let t = 0; t < tries.length; t++) {
            leg.rotation.x = Math.max(-2.15, Math.min(1.15, hx + tries[t][0]));
            leg.rotation.z = Math.max(-1.05, Math.min(0.45, hz + tries[t][1]));
            knee.rotation.x = Math.max(0.08, Math.min(2.45, kx + tries[t][2]));
            const v = shortOf();
            if (v < best - 1e-4) { best = v; bh = leg.rotation.x; bhz = leg.rotation.z; bk = knee.rotation.x; }
          }
          leg.rotation.x = bh; leg.rotation.z = bhz; knee.rotation.x = bk;
          if (best >= sh - 1e-4) { sh = shortOf(); break; }
          sh = best;
        }
        if (sh > lift) lift = sh;
      }
    }
    if (lower && lift > 0.004) {
      total = Math.max(-0.48, total - lift);
      if (!ch._seatSunk) { ch.model.position.y = pivotY - total / gs; ch.group.updateMatrixWorld(true); }
    }
    tp._dropNeed = need; tp._dropAllow = allow; tp._drop = total;
    if (!any) return false;
    ch.group.updateMatrixWorld(true);
    // ---- the palms, flat on the obstacle with anatomical outward splay ----
    let on = false;
    let plantedL = false, plantedR = false;
    for (let i = 0; i < plants.length; i++) {
      const pl = plants[i];
      const fg = pl.fg || _tpDir.set(tp.dirX, 0, tp.dirZ);
      const share = CA.plantShare(ch, pl.p, pl.arm, _tpUp, fg);
      // Release naturally once the shoulder has carried past the hand along the
      // finger line (proportional to arm length so shorter woman/teen arms lift
      // off cleanly before hitting the 80-deg anatomical wrist limit).
      const part = pl.arm === "l" ? ch.parts.la : ch.parts.ra;
      part.getWorldPosition(_tpS);
      const past = (_tpS.x - pl.p.x) * fg.x + (_tpS.z - pl.p.z) * fg.z;
      const armL = CA.palmSpan(ch, pl.arm) || 0.60;
      const pastFrac = tp.kind === "mantle" ? 0.40
        : (tp.style === "kong" ? 0.36
          : ((tp.style === "lazy" || tp.style === "spin") && pl.arm === "r" ? 0.32 : 0.16));
      const pastLim = armL * pastFrac;
      const pastGate = 1 - smooth01((past - pastLim) / 0.12);
      const reachGate = 1 - smooth01((share - 0.99) / 0.10);
      const envGate = smooth01(((weights[pl.arm] || 0) - 0.08) / 0.22);
      const w = envGate * reachGate * pastGate;
      pl.w = w;
      if (w <= 0.01) { if (CA.plantRelease) CA.plantRelease(ch, pl.arm); pl.res = null; continue; }
      if (pl.arm === "l") plantedL = true; else plantedR = true;
      pl.res = CA.plant(ch, pl.p, pl.arm, _tpUp, fg, w);
      if (pl.res != null && pl.res < 0.03 && w > 0.5) on = true;
    }
    // Keep ANY non-planted arm (including a hand that has already pushed off
    // and released while still crossing the obstacle!) strictly above the
    // surface so no elbow or hand ever clips through a wall or car top.
    if (tp.kind === "vault") {
      for (const side of ["l", "r"]) {
        if (side === "l" ? plantedL : plantedR) continue;
        const part = side === "l" ? ch.parts.la : ch.parts.ra;
        const low = part && part.userData && part.userData.low;
        const cap = part && part.userData && part.userData.cap;
        if (!part || !low || !cap) continue;
        const sg = side === "l" ? 1 : -1;
        for (let it = 0; it < 10; it++) {
          part.updateMatrixWorld(true);
          low.getWorldPosition(_tpM);
          cap.getWorldPosition(_tpA);
          const se = travSupportY(tp, _tpM.x, _tpM.z) + 0.085 - _tpM.y;
          const sh = travSupportY(tp, _tpA.x, _tpA.z) + 0.085 - _tpA.y;
          const needArm = Math.max(se, sh);
          if (needArm <= 0.004) break;
          part.rotation.z = Math.max(-1.6, Math.min(1.6, part.rotation.z + sg * Math.min(0.32, needArm * 1.4)));
          part.rotation.x = Math.max(-2.3, Math.min(1.1, part.rotation.x - Math.min(0.26, needArm * 1.1)));
        }
      }
    }
    return on;
  }
  const _reachMountGrip = new THREE.Vector3();
  // The holster target already exists as a live rig mount. Solve the same
  // shoulder/elbow chain used by mantle grips against that point instead of
  // guessing one pose for every torso and arm length. Because the mount and
  // shoulder are siblings under `body`, body lean/bob cancels out naturally.
  function reachMountArmSolve(ch, target, arm) {
    const P = ch && ch.profile;
    const part = ch && ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra);
    if (!P || !part || !target || !target.parent || !ch.body || !ch.group ||
        typeof target.getWorldPosition !== "function" || typeof ch.body.worldToLocal !== "function") return null;
    ch.group.updateMatrixWorld(true);
    target.getWorldPosition(_reachMountGrip);
    ch.body.worldToLocal(_reachMountGrip);
    const dx = _reachMountGrip.x - part.position.x;
    let dy = _reachMountGrip.y - part.position.y;
    let dz = _reachMountGrip.z - part.position.z;
    const l1 = Math.max(0.12, P.armUp - 0.02);
    const l2 = Math.max(0.12, P.armLo + 0.01);
    let reach = Math.hypot(dy, dz);
    const maxReach = (l1 + l2) * 0.965;
    const minReach = Math.abs(l1 - l2) + 0.035;
    if (reach > maxReach) {
      const k = maxReach / reach;
      dy *= k; dz *= k; reach = maxReach;
    } else if (reach < minReach) {
      const k = minReach / Math.max(0.001, reach);
      dy *= k; dz *= k; reach = minReach;
    }
    const elbow = Math.acos(Math.max(-1, Math.min(1,
      (reach * reach - l1 * l1 - l2 * l2) / (2 * l1 * l2))));
    const fromDown = Math.atan2(dz, -dy);
    const shoulder = fromDown - Math.atan2(l2 * Math.sin(elbow), l1 + l2 * Math.cos(elbow));
    const lateral = Math.atan2(dx, Math.max(0.16, reach));
    return {
      shoulder: -shoulder,
      elbow: -elbow,
      roll: Math.max(-0.72, Math.min(0.72, lateral)),
    };
  }

  /* ---- CBZ.charArmTo — PUT THIS HAND EXACTLY THERE ------------------------

     The two solvers above are the older, deliberately approximate pair: both
     flatten the problem into the sagittal plane (reach = hypot(dy, dz)) and
     hand the sideways component to a clamped `roll`, which is fine for a grab
     that only has to look plausible and wrong the moment the target has to be
     HIT — a support hand on a handguard is off by however much dx there was.

     This one is exact, and it is exact for THIS rig rather than for an
     idealised two-link chain, because what is reached with is not at the end
     of the forearm: the hand socket sits in the elbow group at (0, y, z), out
     by the fingers or in the closed fist (placeBodyHand). Fold that offset
     into the second link as a length l2 with a built-in tilt t and the closed
     form survives:

       hand, in the upper arm's own frame, with the elbow at angle e
         u = (0, -l1, 0) + Rx(e)·f,      f = (0, -l2·cos t, l2·sin t)
         |u|² = l1² + l2² + 2·l1·l2·cos(e - t)
       so the elbow that puts the wrist at distance d is
         e = t - acos( (d² - l1² - l2²) / (2·l1·l2) )
       and with Euler order XYZ (three.js default) the shoulder that swings û
       onto the unit target v is, exactly,
         sin z = v.x / |û.y|
         x     = atan2(v.z, v.y) - atan2(û.z, û.y·cos z)

     Out of reach, the shoulder PROTRACTS (position.z) instead of the arm
     silently giving up — that is the real joint that lets a person reach the
     front of a rifle, and it is why a long gun's support hand can land at all.

       CBZ.charArmTo(ch, worldPoint, arm, k)
         arm  "l" | "r"        k  0..1 blend against the pose already there
       Returns the residual metres between wrist and target (0 = landed), or
       null if the rig can't be solved. Writes rotations only. */
  const _armT = new THREE.Vector3(), _armV = new THREE.Vector3();
  const _armWrist = new THREE.Vector3();
  /* NaN FIREWALL. Every arm solve blends INTO the pose already there
     (rot += (target - rot) * k), so one non-finite input (a NaN weight, a
     target read off a missing anchor, a target ON the shoulder -> 1/0) would
     poison the shoulder for good: every later frame blends from NaN. So the
     solvers refuse non-finite inputs, never write a non-finite answer, and
     an arm that is already poisoned is put back to rest before solving. */
  const finite3 = (v) => !!v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
  function armWeight(k) {
    if (k == null) return 1;
    return Number.isFinite(k) ? Math.max(0, Math.min(1, k)) : 0;
  }
  function qOk(q) {
    const l = q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w;
    return Number.isFinite(l) && l > 1e-12;
  }
  const rotOk = (o) => qOk(o.quaternion);
  function healArm(part, low) {
    if (!rotOk(part)) part.rotation.set(0, 0, 0);
    // the solvers only ever move the shoulder along z (protraction)
    if (!Number.isFinite(part.position.z)) part.position.z = part.userData._armRestZ || 0;
    if (!rotOk(low)) low.rotation.set(0, 0, 0);
  }
  function charArmTo(ch, worldPoint, arm, k) {
    const P = ch && ch.profile;
    const part = ch && ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra);
    const low = part && part.userData && part.userData.low;
    if (!P || !part || !low || !ch.body || !finite3(worldPoint)) return null;
    const blend = armWeight(k);
    if (blend <= 0) return null;
    healArm(part, low);

    // body space — the frame both the shoulder root and the pose live in
    ch.body.updateWorldMatrix(true, false);
    _armT.copy(worldPoint);
    ch.body.worldToLocal(_armT);

    const l1 = Math.max(0.12, P.armUp - 0.02);          // shoulder → elbow pivot
    const sock = ch.sockets && (arm === "l" ? ch.sockets.leftHand : ch.sockets.rightHand);
    const fy = sock ? sock.position.y : -(P.armLo + 0.01), fz = sock ? sock.position.z : 0.035;           // elbow → socket (a closed fist's middle, an open hand's fingers)
    const l2 = Math.hypot(fy, fz);
    const t = Math.atan2(fz, -fy);                      // the wrist's forward tilt

    // SCAPULAR PROTRACTION: reach past the arm's length by leading with the
    // shoulder, capped, before the bone solve — the same degree of freedom a
    // person spends getting a hand to the front of a rifle.
    const rest = part.userData._armRestZ != null ? part.userData._armRestZ : 0;
    let push = Math.hypot(_armT.x - part.position.x, _armT.y - part.position.y,
                          _armT.z - rest) - (l1 + l2) * 0.985;
    push = Math.max(0, Math.min(part.userData.pushMax || 0.24, push));
    part.position.z += (rest + push - part.position.z) * blend;

    _armV.set(_armT.x - part.position.x, _armT.y - part.position.y, _armT.z - part.position.z);
    const d0 = _armV.length();
    const maxR = (l1 + l2) * 0.985;
    const minR = Math.abs(l1 - l2) + 0.06;
    const d = Math.max(minR, Math.min(maxR, d0));
    if (!(d0 > 1e-4)) return null;                      // a target ON the shoulder has no direction
    _armV.multiplyScalar(1 / d0);                       // unit direction to the target

    const cosE = Math.max(-1, Math.min(1, (d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2)));
    const e = Math.min(0.02, t - Math.acos(cosE));      // elbows bend one way only
    const uy = -l1 + fy * Math.cos(e) - fz * Math.sin(e);
    const uz = fy * Math.sin(e) + fz * Math.cos(e);
    const un = Math.hypot(uy, uz) || 1e-6;
    const uyN = uy / un, uzN = uz / un;

    const sinZ = Math.max(-0.999, Math.min(0.999, _armV.x / -uyN));
    const rz = Math.asin(sinZ);
    const rx = Math.atan2(_armV.z, _armV.y) - Math.atan2(uzN, uyN * Math.cos(rz));

    const wrap = (a) => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);
    if (!Number.isFinite(rx + rz + e)) return null;
    part.rotation.x +=(wrap(rx) - part.rotation.x) * blend;
    part.rotation.y += (0 - part.rotation.y) * blend;
    part.rotation.z += (rz - part.rotation.z) * blend;
    low.rotation.x += (e - low.rotation.x) * blend;
    low.rotation.y += (0 - low.rotation.y) * blend;
    low.rotation.z += (0 - low.rotation.z) * blend;

    // residual, measured off the real socket rather than trusted from the math
    if (!sock) return Math.max(0, d0 - maxR);
    part.updateMatrixWorld(true);
    sock.getWorldPosition(_armWrist);
    return _armWrist.distanceTo(worldPoint);
  }
  /* Remember the pose's own shoulder-forward value so protraction is measured
     against it instead of accumulating. Callers that drive an arm every frame
     (systems/gunhands.js) latch this once per pose change. */
  charArmTo.rest = function (ch, arm, z) {
    const part = ch && ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra);
    if (part) part.userData._armRestZ = z || 0;
  };
  /* HOW FAR THIS ARM CAN ACTUALLY REACH, IN WORLD METRES — and it lives here
     because the two ends of that question are in different units and a caller
     that guesses the conversion gets a plausible, wrong number. The solve
     above runs in BODY-LOCAL units (the rig is authored at ~1.3 and scaled to
     human size on the group), so its own clamp is 0.898-ish local; a consumer
     comparing that against a world-metre distance to a weapon is out by the
     whole rig scale. Read the scale off the live matrix instead of assuming
     it: a child, a scaled prop rig or a future HUMAN_SCALE change all just
     work.

     BONE ONLY, and deliberately: protraction is NOT included even though the
     solve spends it, because protraction pushes the shoulder FORWARD and
     nothing else. A caller testing a target that is mostly SIDEWAYS — which
     is the whole job of a support hand crossing to the other side of the
     body — would be told it can reach 0.17 m further than it can. The
     reachable set is an ellipsoid; this returns its minor axis, so a
     reachability test built on it is conservative rather than wrong. If you
     need the truth for a specific point, solve to it and read the residual. */
  charArmTo.span = function (ch, arm) {
    const P = ch && ch.profile;
    if (!P || !ch.body) return 0;
    const l1 = Math.max(0.12, P.armUp - 0.02);
    const l2 = Math.hypot(P.armLo + 0.01, 0.035);
    ch.body.updateWorldMatrix(true, false);
    const s = ch.body.matrixWorld.getMaxScaleOnAxis() || 1;
    return (l1 + l2) * 0.985 * s;
  };
  /* ---- charArmTo.wrist — PUT THE WRIST THERE, WITH THE FOREARM THAT WAY ----
     charArmTo lands the SOCKET (a point out by the fingertips) and fixes the
     shoulder's twist at zero, so the elbow goes wherever that closed form puts
     it. A hand that has to actually hold something needs the other two
     things: the WRIST CREASE on a point (the hand hangs from the crease, so
     that is the joint a grip is solved to), and the FOREARM arriving from the
     direction the hand wants it — a wrist only bends so far, and a support
     hand under a handguard wants its forearm coming up from below-behind,
     not across at whatever angle the swivel happened to be.

     Two bones, full 3D: the elbow is the point on the reach circle nearest
     the IDEAL elbow (wrist + fore x forearm length), biased DOWN and OUT on
     the arm's own side so an elbow never flips up or crosses the midline;
     then the shoulder takes the whole rotation (swing AND twist, so the
     bicep faces the bend the way a real one does) and the elbow the hinge.
     Shoulder protraction for out-of-reach targets as charArmTo.

       charArmTo.wrist(ch, worldPoint, arm, fore, k)
         fore  world unit vector, wrist -> elbow, or null for "any, elbow down"
       Returns the residual metres between the crease and the target. */
  const _awT = new THREE.Vector3(), _awD = new THREE.Vector3(), _awE = new THREE.Vector3();
  const _awU = new THREE.Vector3(), _awF = new THREE.Vector3(), _awP = new THREE.Vector3();
  const _awDef = new THREE.Vector3(), _awX = new THREE.Vector3(), _awY = new THREE.Vector3();
  const _awZ = new THREE.Vector3(), _awM = new THREE.Matrix4(), _awQ = new THREE.Quaternion();
  const _awPQ = new THREE.Quaternion(), _awW = new THREE.Vector3(), _awFL = new THREE.Vector3(), _awFE = new THREE.Vector3();
  const _awRef = new THREE.Vector3(), _awOut = new THREE.Vector3();
  const _awHX = new THREE.Vector3(), _awHN = new THREE.Vector3(), _awHF = new THREE.Vector3();
  const _awC1 = new THREE.Vector3(), _awTQ = new THREE.Quaternion();
  const ELBOW_IN = -0.35, ELBOW_OUT = 1.20, ELBOW_EASE = 0.55;      // rad round the shoulder-to-wrist line, from down-and-back toward the arm's own side
  function perpNorm(v, axis) {
    v.addScaledVector(axis, -v.dot(axis));
    const l = v.length();
    if (l < 1e-6) return false;
    v.multiplyScalar(1 / l);
    return true;
  }
  /* ---- THE BODY AS WORN: WHAT AN ARM MAY NOT PASS THROUGH -----------------
     The arm solves used to keep the elbow and forearm out of the RIBCAGE BOX
     the chest part was lofted from (geometry.parameters, + 4 cm). The shaped
     torso is not that box: a man's pecs and a heavy man's belly stand 3-5 cm
     proud of it, a woman's bust more, and everything strapped on the front
     (a plate carrier, warlord webbing and pouches, a heavy vest) stands
     further out again. Measured (tools/overlap-audit.mjs, the gun-hold
     poses): the solved forearms ran up to 4.5 cm INTO the kit and the
     shouldered carbine's butt 3 cm into the chest.
     So the body REPORTS its extents as drawn: every mesh hanging off the body
     except the arms and the head — the shaped torso and pelvis, clothing
     shells, and whatever kit is worn — is rasterised once into a grid of
     columns in the body frame (x 3 cm, y 2.5 cm): each column holds the front
     and back of what is drawn there and the x/y extent it covers. Rebuilt only
     when what hangs off the body changes (dressing, kit, torso LOD).
       charArmTo.bodyPen(ch, p, r)  how deep a ball of radius r at body-frame
                                    point p sits inside the worn body (0 clear)
       charArmTo.bodyFront(ch, x, y) the front of the worn body at (x, y) —
                                    the shoulder pocket a butt rests on
       charArmTo.armPen(ch, arm)    the deepest arm sample (elbow half of the
                                    upper arm, the whole forearm) inside it */
  const BV_X = 0.03, BV_Y = 0.025;
  const _bvM = new THREE.Matrix4();
  function bodyVolSig(ch) {
    const kids = ch.body.children;
    let sig = kids.length;
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      sig = (sig * 31 + k.id * 3 + (k.visible ? 1 : 2) + (k.geometry ? k.geometry.id * 7 : 0)) % 1000000007;
    }
    return sig;
  }
  /* The grid is a function of WHAT is drawn and WHERE (geometry + its matrix
     into the body), not of who wears it: every cop of one build in one plate
     carrier shares one. Keyed on exactly that, LRU-capped. */
  const BODY_VOLS = new Map();
  let bodyVolIds = 0;                          // one id per distinct worn body (cache keys read it)
  /* WHAT ONE PIECE FILLS, WORKED OUT ONCE. A body in a new jacket was gone over whole, every corner of his shirt, his belt and his hips
     again, 40 ms on a phone in the step he first drew. The piece is measured, where it sits on him; the body is what his pieces fill
     together. A cell has the furthest and nearest z, then x, then y, that anything reaches in it. */
  const PIECE_VOLS = new Map(), PIECES_KEPT = 160;
  // Volume construction is synchronous. Only the output grid survives a
  // piece. Reuse the transformed corners across garments in a burst of hits.
  let volScratch = null;
  function volWork(n) {
    if (volScratch && volScratch.ix.length >= n) return volScratch;
    const size = n > 8192 ? n : Math.min(8192, Math.max(512, n, volScratch ? 2 * volScratch.ix.length : 0));
    const work = { W: new Float64Array(size * 3), ix: new Int32Array(size), iy: new Int32Array(size), used: new Uint8Array(size) };
    if (size <= 8192) volScratch = work;
    return work;
  }
  function pieceVol(geo, M, key) {
    let R = PIECE_VOLS.get(key); if (R) { PIECE_VOLS.delete(key); PIECE_VOLS.set(key, R); return R; }
    const pos = geo.attributes.position, idx = geo.index ? geo.index.array : null, n = idx ? geo.index.count : pos.count, e = M.elements, nv = pos.count;
    const A = pos.itemSize === 3 && !pos.normalized && !pos.isInterleavedBufferAttribute && !pos.isFloat16BufferAttribute ? pos.array : null;
    const { W, ix, iy, used } = volWork(nv); used.fill(0, 0, nv);
    for (let i = 0; i < nv; i++) {
      const x = A ? A[3 * i] : pos.getX(i), y = A ? A[3 * i + 1] : pos.getY(i), z = A ? A[3 * i + 2] : pos.getZ(i);
      const a = W[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12], b = W[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      W[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; ix[i] = Math.floor(a / BV_X); iy[i] = Math.floor(b / BV_Y);
    }
    let xa = Infinity, xb = -Infinity, ya = Infinity, yb = -Infinity, zf = -Infinity, zb = Infinity;
    for (let t = 0; t < n; t++) {                       // every corner a triangle uses (one nothing uses is not drawn)
      const v = idx ? idx[t] : t, x = ix[v], y = iy[v], z = W[v * 3 + 2];
      if (x < xa) xa = x; if (x > xb) xb = x; if (y < ya) ya = y; if (y > yb) yb = y; if (z > zf) zf = z; if (z < zb) zb = z;
    }
    const any = xb >= xa, nx = any ? xb - xa + 1 : 0, ny = any ? yb - ya + 1 : 0, D = new Float32Array(nx * ny * 6).fill(NaN);
    const put = function (x, y, z, xi, yi) {
      xi = xi < 0 ? 0 : xi >= nx ? nx - 1 : xi; yi = yi < 0 ? 0 : yi >= ny ? ny - 1 : yi;
      const o = (yi * nx + xi) * 6, f = D[o];
      if (f !== f) { D[o] = D[o + 1] = z; D[o + 2] = D[o + 3] = x; D[o + 4] = D[o + 5] = y; return; }
      if (z > f) D[o] = z; if (z < D[o + 1]) D[o + 1] = z; if (x < D[o + 2]) D[o + 2] = x; if (x > D[o + 3]) D[o + 3] = x; if (y < D[o + 4]) D[o + 4] = y; if (y > D[o + 5]) D[o + 5] = y;
    };
    for (let t = 0; t + 2 < n; t += 3) {
      const va = idx ? idx[t] : t, vb = idx ? idx[t + 1] : t + 1, vc = idx ? idx[t + 2] : t + 2, a = va * 3, b = vb * 3, c = vc * 3;
      const ax = W[a], ay = W[a + 1], az = W[a + 2], bx = W[b] - ax, by = W[b + 1] - ay, bz = W[b + 2] - az, cx = W[c] - ax, cy = W[c + 1] - ay, cz = W[c + 2] - az, ex = W[b] - W[c], ey = W[b + 1] - W[c + 1], ez = W[b + 2] - W[c + 2];
      const L2 = Math.max(bx * bx + by * by + bz * bz, ex * ex + ey * ey + ez * ez, cx * cx + cy * cy + cz * cz);
      if (L2 <= 0.0009) {
        // Small triangles only contribute their corners. An indexed
        // corner already included in these extrema changes none of them.
        if (!used[va]) { used[va] = 1; put(ax, ay, az, ix[va] - xa, iy[va] - ya); }
        if (!used[vb]) { used[vb] = 1; put(W[b], W[b + 1], W[b + 2], ix[vb] - xa, iy[vb] - ya); }
        if (!used[vc]) { used[vc] = 1; put(W[c], W[c + 1], W[c + 2], ix[vc] - xa, iy[vc] - ya); }
        continue;
      }
      const m = Math.min(20, Math.ceil(Math.sqrt(L2) / 0.03));
      for (let i = 0; i <= m; i++) for (let k = 0; k <= m - i; k++) { const u = i / m, v = k / m, x = ax + bx * u + cx * v, y = ay + by * u + cy * v; put(x, y, az + bz * u + cz * v, Math.floor(x / BV_X) - xa, Math.floor(y / BV_Y) - ya); }
    }
    R = { D: D, x0: xa, y0: ya, nx: nx, ny: ny, zf: zf, zb: zb };      // (zf, zb: nothing of it is further forward or back)
    PIECE_VOLS.set(key, R); if (PIECE_VOLS.size > PIECES_KEPT) PIECE_VOLS.delete(PIECE_VOLS.keys().next().value);
    return R;
  }
  function volTogether(L) {
    let xa = Infinity, xb = -Infinity, ya = Infinity, yb = -Infinity, zf = -Infinity, zb = Infinity;
    for (const q of L) if (q.nx) { xa = Math.min(xa, q.x0); xb = Math.max(xb, q.x0 + q.nx - 1); ya = Math.min(ya, q.y0); yb = Math.max(yb, q.y0 + q.ny - 1); zf = Math.max(zf, q.zf); zb = Math.min(zb, q.zb); }
    const any = xb >= xa, nx = any ? xb - xa + 1 : 0, ny = any ? yb - ya + 1 : 0, D = new Float32Array(Math.max(1, nx * ny * 6)).fill(NaN);
    for (const q of L) for (let y = 0; y < q.ny; y++) for (let x = 0, a = y * q.nx * 6, o = ((y + q.y0 - ya) * nx + q.x0 - xa) * 6; x < q.nx; x++, a += 6, o += 6) {
      const E = q.D; if (E[a] !== E[a]) continue;
      if (D[o] !== D[o]) { for (let k = 0; k < 6; k++) D[o + k] = E[a + k]; continue; }
      for (let k = 0; k < 6; k++) if (k === 0 || k === 3 || k === 5 ? E[a + k] > D[o + k] : E[a + k] < D[o + k]) D[o + k] = E[a + k];
    }
    return { D: D, x0: xa, y0: ya, nx: nx, ny: ny, zf: zf, zb: zb };
  }
  // what is drawn on him, and where: { meshes, mats, kitOf, keys }
  function volPieces(ch) {
    const body = ch.body, skip = new Set();
    if (ch.parts) { if (ch.parts.la) skip.add(ch.parts.la); if (ch.parts.ra) skip.add(ch.parts.ra); }
    if (ch.neck) skip.add(ch.neck);
    if (ch.head) skip.add(ch.head);
    const L = [];
    // the body's own skin (chest, collar, pelvis) vs what is worn over it: the
    // shoulder end of the upper arm always sits in the torso's own shoulder,
    // but must still clear a vest's armhole
    const own = new Set([].concat((ch.skinSlots && ch.skinSlots.torso) || [], (ch.skinSlots && ch.skinSlots.collar) || [], (ch.skinSlots && ch.skinSlots.pelvis) || []));
    const stack = body.children.slice();
    while (stack.length) {
      const o = stack.pop();
      if (!o || skip.has(o) || o.visible === false || (o.userData && o.userData.noBodyVolume)) continue;
      for (let i = 0; i < o.children.length; i++) stack.push(o.children[i]);
      const g = o.isMesh && o.geometry, pos = g && g.attributes && g.attributes.position;
      if (!pos || (o.material && o.material.visible === false)) continue;
      const M = new THREE.Matrix4();
      let q = o;
      for (; q && q !== body; q = q.parent) { q.updateMatrix(); M.premultiply(q.matrix); }
      if (q !== body) continue;
      let key = g.id + ":" + g.uuid.slice(0, 8);
      const e = M.elements;
      for (let i = 0; i < 16; i++) key += "," + Math.round(e[i] * 2000);
      L.push({ geo: g, M: M, kit: !own.has(o), key: key });
    }
    return L;
  }
  function bodyVolume(ch) {
    if (!ch || !ch.body) return null;
    const sig = bodyVolSig(ch);
    const V0 = ch._bodyVol;
    if (V0 && V0.sig === sig) return V0;
    const L = volPieces(ch), key = L.map(function (q) { return q.key; }).join(";");
    let V = BODY_VOLS.get(key);
    if (V) { BODY_VOLS.delete(key); BODY_VOLS.set(key, V); }
    else {
      const kit = L.filter(function (q) { return q.kit; }), vol = function (q) { return pieceVol(q.geo, q.M, q.key); };
      const all = volTogether(L.map(vol));
      // One worn piece already has the complete read-only grid.
      const worn = kit.length === 1 ? vol(kit[0]) : kit.length ? volTogether(kit.map(vol)) : null;
      V = { D: all.D, x0: all.x0, y0: all.y0, nx: all.nx, ny: all.ny, zf: all.zf, zb: all.zb, id: ++bodyVolIds, kit: worn && worn.nx ? worn : null };
      BODY_VOLS.set(key, V);
      if (BODY_VOLS.size > 48) BODY_VOLS.delete(BODY_VOLS.keys().next().value);
    }
    ch._bodyVol = { sig: sig, D: V.D, x0: V.x0, y0: V.y0, nx: V.nx, ny: V.ny, zf: V.zf, zb: V.zb, id: V.id, kit: V.kit };
    return ch._bodyVol;
  }
  // the same a piece at a time, beforehand (systems/actorweapons.js gunSoon)
  function* bodyVolumeSteps(ch) {
    if (!ch || !ch.body || ch._bodyVol && ch._bodyVol.sig === bodyVolSig(ch)) return;
    for (const q of volPieces(ch)) if (!PIECE_VOLS.has(q.key)) { pieceVol(q.geo, q.M, q.key); yield; }
    bodyVolume(ch);
  }
  // (at0: what somebody found already. Only what goes deeper counts, and most columns are passed over with one look: an officer's first
  // grip asked this forty thousand times, 113 ms of one step)
  function bodyPen(ch, p, r, Vin, at0) {
    const V = Vin || bodyVolume(ch);
    if (!V || !V.nx) return at0 || 0;
    const x = p.x, y = p.y, z = p.z, D = V.D, nx = V.nx;
    let pen = at0 || 0, near = r - pen;
    if (z - near >= V.zf || z + near <= V.zb) return pen;          // in front of all of him, or behind
    const xi0 = Math.max(0, Math.floor((x - r) / BV_X) - 1 - V.x0), xi1 = Math.min(nx - 1, Math.floor((x + r) / BV_X) + 1 - V.x0);
    const yi0 = Math.max(0, Math.floor((y - r) / BV_Y) - 1 - V.y0), yi1 = Math.min(V.ny - 1, Math.floor((y + r) / BV_Y) + 1 - V.y0);
    for (let yi = yi0; yi <= yi1; yi++) {
      for (let xi = xi0; xi <= xi1; xi++) {
        const o = (yi * nx + xi) * 6;
        const f = D[o];
        if (!(z - f < near)) continue;                             // too far in front of it (or an empty column)
        const b = D[o + 1];
        if (b - z >= near) continue;
        const dx = x < D[o + 2] ? D[o + 2] - x : x > D[o + 3] ? x - D[o + 3] : 0;
        const dy = y < D[o + 4] ? D[o + 4] - y : y > D[o + 5] ? y - D[o + 5] : 0;
        let d;
        if (z > f) d = Math.sqrt(dx * dx + dy * dy + (z - f) * (z - f));
        else if (z < b) d = Math.sqrt(dx * dx + dy * dy + (b - z) * (b - z));
        else if (dx > 0 || dy > 0) d = Math.sqrt(dx * dx + dy * dy);
        else d = -Math.min(f - z, z - b);
        const q = r - d;
        if (q > pen) { pen = q; near = r - pen; }
      }
    }
    return pen;
  }
  // the front of the worn body at (x, y): the furthest-forward column within
  // a hand's width, or null where nothing is drawn
  function bodyFront(ch, x, y) {
    const V = bodyVolume(ch);
    if (!V || !V.nx) return null;
    let f = null;
    const xi0 = Math.max(0, Math.floor((x - 0.04) / BV_X) - V.x0), xi1 = Math.min(V.nx - 1, Math.floor((x + 0.04) / BV_X) - V.x0);
    const yi0 = Math.max(0, Math.floor((y - 0.04) / BV_Y) - V.y0), yi1 = Math.min(V.ny - 1, Math.floor((y + 0.04) / BV_Y) - V.y0);
    for (let yi = yi0; yi <= yi1; yi++) for (let xi = xi0; xi <= xi1; xi++) {
      const c = V.D[(yi * V.nx + xi) * 6];
      if (c === c && (f == null || c > f)) f = c;
    }
    return f;
  }
  // the limb radii an arm is tested with: its lofts' thinner half-extent at
  // mid-segment (the deltoid ball at the top of the upper arm is not the arm)
  function armRadii(ch, part) {
    const ud = part.userData;
    if (ud._armR && ud._armRk === ch.profile) return ud._armR;
    const half = function (m, dflt) {
      const g = m && m.geometry;
      const h = g && limbHalfAt(g, -(m.position.y || 0) * 0 + ((g.userData.limb && g.userData.limb.y0) || 0) - 0.5 * ((g.userData.limb && g.userData.limb.sy) || 0));
      return h ? Math.max(0.02, Math.min(h.hx, h.hz)) : dflt;
    };
    const P = ch.profile || {};
    ud._armR = [half(ud.main, (P.armW || 0.3) * 0.30), half(ud.lower, (P.armW || 0.3) * 0.26)];
    ud._armRk = ch.profile;
    return ud._armR;
  }
  // sample points of an arm in the body frame, given shoulder S, elbow E, wrist W
  const ARM_T_KIT = [0.3, 0.45, 0.6], ARM_T_UP = [0.7, 0.85, 1], ARM_T_LO = [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1];
  const _apS = new THREE.Vector3();
  function armSegPen(ch, S, E, W, rU, rL) {
    let pen = 0;
    const V = bodyVolume(ch);
    // the shoulder half of the upper arm, against what is WORN only
    if (V && V.kit) for (let i = 0; i < ARM_T_KIT.length; i++) { _apS.lerpVectors(S, E, ARM_T_KIT[i]); pen = bodyPen(ch, _apS, rU, V.kit, pen); }
    for (let i = 0; i < ARM_T_UP.length; i++) { _apS.lerpVectors(S, E, ARM_T_UP[i]); pen = bodyPen(ch, _apS, rU, V, pen); }
    for (let i = 0; i < ARM_T_LO.length; i++) { _apS.lerpVectors(E, W, ARM_T_LO[i]); pen = bodyPen(ch, _apS, rL, V, pen); }
    return pen;
  }
  const _acE = new THREE.Vector3(), _acX = new THREE.Vector3();
  // how deep this arm runs into the worn body with its elbow swung th round
  // its circle (S shoulder, W wrist: the arms' parent IS the body frame)
  function armInBody(ch, rU, rL, S, dir, a, h, pole, th, W) {
    _acX.crossVectors(dir, pole);
    _acE.copy(S).addScaledVector(dir, a)
      .addScaledVector(pole, h * Math.cos(th)).addScaledVector(_acX, h * Math.sin(th));
    return armSegPen(ch, S, _acE, W, rU, rL);
  }
  charArmTo.wrist = function (ch, worldPoint, arm, fore, k, strict) {
    const P = ch && ch.profile;
    const part = ch && ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra);
    const low = part && part.userData && part.userData.low;
    const parent = part && part.parent;
    if (!P || !low || !parent || !finite3(worldPoint)) return null;
    const blend = armWeight(k);
    if (blend <= 0) return null;
    if (fore && !finite3(fore)) fore = null;
    healArm(part, low);
    const cap = part.userData.cap;
    const l1 = Math.max(0.12, -low.position.y);
    const l2 = Math.max(0.10, -((cap && cap.userData.fit) ? cap.userData.fit.wristY : (P.handH - P.armLo)));
    parent.updateWorldMatrix(true, false);
    _awT.copy(worldPoint);
    parent.worldToLocal(_awT);
    // protraction, as charArmTo
    const rest = part.userData._armRestZ != null ? part.userData._armRestZ : 0;
    let push = Math.hypot(_awT.x - part.position.x, _awT.y - part.position.y, _awT.z - rest) - (l1 + l2) * 0.985;
    push = Math.max(0, Math.min(part.userData.pushMax || 0.24, push));
    part.position.z += (rest + push - part.position.z) * blend;
    // direction and (reachable) distance shoulder -> wrist
    _awD.subVectors(_awT, part.position);
    const d0 = _awD.length();
    if (d0 < 1e-5) return null;
    _awD.multiplyScalar(1 / d0);
    const d = Math.max(Math.abs(l1 - l2) + 0.04, Math.min((l1 + l2) * 0.999, d0));
    // the pole: toward the ideal elbow, biased down and out on this arm's side
    const out = part.position.x >= 0 ? 1 : -1;
    _awDef.set(out * 0.55, -1, -0.25);
    const defOk = perpNorm(_awDef, _awD);
    let poleOk = false;
    if (fore) {
      parent.getWorldQuaternion(_awPQ);
      _awP.copy(fore).applyQuaternion(_awPQ.invert()).normalize();
      _awP.multiplyScalar(l2).add(_awT).sub(part.position);        // ideal elbow, from the shoulder
      poleOk = perpNorm(_awP, _awD);
      if (poleOk && defOk) {
        _awP.addScaledVector(_awDef, strict ? 0.04 : 0.35);
        poleOk = perpNorm(_awP, _awD);
      }
    }
    if (!poleOk) {
      if (defOk) _awP.copy(_awDef);
      else { _awP.set(0, 0, -1); if (!perpNorm(_awP, _awD)) _awP.set(1, 0, 0); }
    }
    /* AN ELBOW HAS AN ARC (owner 2026-11-22: "arms when holding long guns
       contort unrealistically"). The pole came straight from the line the
       HAND asked its forearm to arrive on, and a hand on a raked stock asks
       for a forearm from above: the shotgun's firing elbow stood 30 cm over
       the shoulder, beside the ear, and a carried rifle's off elbow rode up
       in front of the throat. A shoulder does not turn an arm that far: seen
       down the shoulder-to-wrist line, the elbow lives between a little
       inboard of straight down-and-back and a little short of level out to
       its own side. The pole is held to that arc (and the walk round the
       body below stays inside it); what the hand then wants beyond it is the
       wrist's to give, and the callers cap that too. Not for a hand reaching
       steeply overhead (a ledge, a rung): there the elbow leads forward. */
    let arc = false, arcPhi = 0, arcSign = 1;
    if (!strict && _awD.y < 0.6) {
      _awRef.set(out * 0.25, -1, -0.30);
      if (perpNorm(_awRef, _awD)) {
        _awOut.crossVectors(_awD, _awRef);
        if (_awOut.x * out - _awOut.z * 0.3 < 0) _awOut.negate();
        arcPhi = Math.atan2(_awP.dot(_awOut), _awP.dot(_awRef));
        // (an ask past an end folds back toward a relaxed elbow, the further
        // past the more: the far side of the circle is not "nearly level")
        const c = arcPhi > ELBOW_OUT ? ELBOW_OUT - Math.min(ELBOW_OUT - ELBOW_EASE, (arcPhi - ELBOW_OUT) * 0.8)
          : arcPhi < ELBOW_IN ? ELBOW_IN + Math.min(ELBOW_EASE - ELBOW_IN, (ELBOW_IN - arcPhi) * 0.8) : arcPhi;
        if (c !== arcPhi) {
          arcPhi = c;
          _awP.copy(_awRef).multiplyScalar(Math.cos(c)).addScaledVector(_awOut, Math.sin(c)).normalize();
        }
        arc = true;
      }
    }
    // the elbow on the reach circle, toward the pole
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    _awW.copy(part.position).addScaledVector(_awD, d);
    /* NOT THROUGH THE BODY. A forearm led in along a hand on a gun held at
       the sternum would have its elbow INSIDE the torso (the ideal elbow is
       straight back down the bore), and a support forearm crossing to a
       handguard lies across the chest and whatever is strapped to it. Walk
       the elbow round its circle, the least way from the pole, until neither
       the elbow half of the upper arm nor the forearm is inside the body AS
       WORN (bodyPen: the shaped torso + its kit); if no angle clears it, the
       angle that leaves the least of the arm inside. A hand that is holding
       something wants its forearm along `fore`: swinging the elbow away from
       that bends the wrist, and past what a wrist gives (~36 degrees) that
       costs like being inside the body — a wrist folded at 70 degrees to keep
       a forearm off the chest is not a better hold. */
    const onBody = parent === ch.body && ch.body;
    const armR = onBody ? armRadii(ch, part) : null;
    const PEN_OK = 0.002;
    const hasFore = !!(fore && poleOk);
    if (strict && strict.x && onBody && h > 1e-4) {
      // Exact elbow-circle selection for a planted palm: simultaneously keep
      // the arm clear of the body, the wrist inside its anatomical flexion /
      // deviation cone, and the shoulder inside its twist / reach envelope.
      parent.getWorldQuaternion(_awPQ);
      _awPQ.invert();
      _awHX.copy(strict.x).applyQuaternion(_awPQ).normalize();
      _awHN.copy(strict.n).applyQuaternion(_awPQ).normalize();
      _awHF.copy(strict.f).applyQuaternion(_awPQ).normalize();
      _awX.crossVectors(_awD, _awP);
      const L = ARM_LIMITS;
      const evalPlant = function (th) {
        const pn = armInBody(ch, armR[0], armR[1], part.position, _awD, a, h, _awP, th, _awW);
        _awFE.subVectors(_awW, _acE).normalize();           // forearm (elbow -> wrist) in parent space
        const fx = _awFE.dot(_awHX);
        const fy = _awFE.dot(_awHN);
        const ff = _awFE.dot(_awHF);                         // == -az in hand frame
        let pen = pn * 14;
        if (ff < 0.10) pen += (0.10 - ff) * 20;
        const fl = Math.atan2(fy, Math.max(1e-4, ff));
        const dv = Math.atan2(fx, Math.max(1e-4, ff));
        if (fl < -L.wrExt + 0.04) pen += (-L.wrExt + 0.04 - fl) * 12;
        if (fl > L.wrFlex - 0.04) pen += (fl - (L.wrFlex - 0.04)) * 12;
        const aDv = Math.abs(dv);
        if (aDv > L.wrDev - 0.04) pen += (aDv - (L.wrDev - 0.04)) * 14;
        _awU.subVectors(_acE, part.position).normalize();
        _awY.copy(_awU).negate();
        _awZ.copy(_awFE);
        if (!perpNorm(_awZ, _awU)) { _awZ.copy(_awP).negate(); perpNorm(_awZ, _awU); }
        _awTQ.setFromRotationMatrix(_awM.makeBasis(_awC1.crossVectors(_awY, _awZ), _awY, _awZ));
        const tw = Math.abs(twistY(_awTQ));
        if (_awU.y <= 0.9 && tw > L.twist - 0.06) pen += (tw - (L.twist - 0.06)) * 12;
        const uOut = _awU.x * out;
        if (_awU.z < -L.back + 0.03) pen += (-L.back + 0.03 - _awU.z) * 12;
        const uLim = -(L.across + L.acrossFwd * Math.max(0, _awU.z) + 0.5 * Math.max(0, _awU.y));
        if (uOut < uLim + 0.03) pen += (uLim + 0.03 - uOut) * 12;
        // Soft naturalness preference once clear & legal: low wrist deviation,
        // comfortable extension, natural downward/backward elbow
        // (held: a hand shut round a gun. What a wrist does without noticing is free, more of it toward the little finger; the elbow would rather hang)
        if (strict.held) {
          const u = arm === "l" ? dv : -dv, a = Math.max(0, u - 0.30, -u - 0.14), b = Math.max(0, -fl - 0.50), c = Math.max(0, fl - 0.30), e = Math.max(0, _awU.y + 0.45);
          return pen + pn * 26 + 1.6 * a * a + 0.9 * b * b + 1.1 * c * c + 2.2 * e * e + 8 * Math.max(0, _awU.y + 0.1) + 0.25 * (1 - Math.cos(th));
        }
        return pen + 0.06 * dv * dv + 0.015 * fl * fl + 0.03 * (1 - Math.cos(th));
      };
      let best = 0, bestC = evalPlant(0);
      const N = 24;
      for (let i = 1; i < N; i++) {
        const th = -Math.PI + (2 * Math.PI * i) / N;
        const c = evalPlant(th);
        if (c < bestC) { bestC = c; best = th; }
      }
      let step = Math.PI / N;
      for (let k = 0; k < 4; k++) {
        const cL = evalPlant(best - step), cR = evalPlant(best + step);
        if (cL < bestC && cL <= cR) { bestC = cL; best -= step; }
        else if (cR < bestC) { bestC = cR; best += step; }
        step *= 0.5;
      }
      _awP.multiplyScalar(Math.cos(best)).addScaledVector(_awX, Math.sin(best)).normalize();
    } else {
      if (hasFore) { parent.getWorldQuaternion(_awPQ); _awFL.copy(fore).applyQuaternion(_awPQ.invert()).normalize(); }
      const elbowCost = function (th) {
        const pn = armInBody(ch, armR[0], armR[1], part.position, _awD, a, h, _awP, th, _awW);
        if (!hasFore) return pn;
        _awFE.subVectors(_acE, _awW).normalize();
        const bend = Math.acos(Math.max(-1, Math.min(1, _awFE.dot(_awFL))));
        return pn + Math.max(0, bend - 0.62) * 0.08;
      };
      const pen0 = onBody && h > 1e-4 ? elbowCost(0) : 0;
      if (pen0 > PEN_OK) {
        _awX.crossVectors(_awD, _awP);
        if (arc) arcSign = _awX.dot(_awOut) >= 0 ? 1 : -1;
        let best = 0, bestPen = pen0, bestI = 0;
        for (let i = 1; i <= 6; i++) {
          for (let s = -1; s <= 1; s += 2) {
            let th = s * i * Math.PI / 6;
            if (arc) {                               // the walk stays on the elbow's arc: its end, once
              const ph = arcPhi + arcSign * th;
              if (ph < ELBOW_IN - 1e-6 || ph > ELBOW_OUT + 1e-6) {
                const end = ph < ELBOW_IN ? ELBOW_IN : ELBOW_OUT;
                if (Math.abs(ph - end) >= Math.PI / 6) continue;
                th = arcSign * (end - arcPhi);
              }
            }
            const pn = elbowCost(th);
            if (pn < bestPen - 1e-4) { bestPen = pn; best = th; bestI = i; }
          }
          if (bestPen <= PEN_OK) break;
        }
        // the boundary, not the 15 degree step: refine between the last blocked
        // and the first clear angle, so the elbow moves continuously with its input
        if (bestPen <= PEN_OK && best !== 0) {
          let lo = best - Math.sign(best) * Math.PI / 6, hi = best;
          for (let k = 0; k < 5; k++) {
            const mid = (lo + hi) / 2;
            if (elbowCost(mid) > PEN_OK) lo = mid; else hi = mid;
          }
          best = hi;
        }
        _awP.multiplyScalar(Math.cos(best)).addScaledVector(_awX, Math.sin(best)).normalize();
      }
    }
    _awE.copy(part.position).addScaledVector(_awD, a).addScaledVector(_awP, h);
    _awU.subVectors(_awE, part.position).normalize();                              // upper arm
    _awW.copy(part.position).addScaledVector(_awD, d);
    _awF.subVectors(_awW, _awE).normalize();                                       // forearm
    // shoulder frame: -Y down the upper arm, +Z the side the forearm bends to
    _awY.copy(_awU).negate();
    _awZ.copy(_awF);
    if (!perpNorm(_awZ, _awU)) { _awZ.copy(_awP).negate(); perpNorm(_awZ, _awU); }
    _awX.crossVectors(_awY, _awZ);
    _awM.makeBasis(_awX, _awY, _awZ);
    _awQ.setFromRotationMatrix(_awM);
    const e = -Math.acos(Math.max(-1, Math.min(1, _awU.dot(_awF))));
    if (!Number.isFinite(e) || !qOk(_awQ)) return null;
    ch._ikUsed = true;
    if (blend >= 1) part.quaternion.copy(_awQ);
    else part.quaternion.slerp(_awQ, blend);
    low.rotation.set(low.rotation.x + (e - low.rotation.x) * blend,
      low.rotation.y * (1 - blend), low.rotation.z * (1 - blend));
    // residual, measured off the real crease (ancestors only: the arm's own
    // subtree — hand, socket, a whole gun — is not walked for one point)
    low.updateWorldMatrix(true, false);
    _awW.set(0, -l2, 0);
    low.localToWorld(_awW);
    return _awW.distanceTo(worldPoint);
  };
  /* How deep this arm (the elbow half of the upper arm and the forearm) runs
     into the body as worn, in body units (0 = clear) — a solve that has a
     choice prefers 0; tools measure it. */
  const _icS = new THREE.Vector3(), _icA = new THREE.Vector3(), _icB = new THREE.Vector3();
  charArmTo.armPen = function (ch, arm) {
    const part = ch && ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra);
    const low = part && part.userData && part.userData.low;
    if (!low || part.parent !== ch.body) return 0;
    const cap = part.userData.cap;
    const r = armRadii(ch, part);
    part.updateMatrix(); low.updateMatrix();
    _icS.copy(part.position);
    _icA.set(0, 0, 0).applyMatrix4(low.matrix).applyMatrix4(part.matrix);
    _icB.set(0, (cap && cap.userData.fit) ? cap.userData.fit.wristY : -0.26, 0).applyMatrix4(low.matrix).applyMatrix4(part.matrix);
    return armSegPen(ch, _icS, _icA, _icB, r[0], r[1]);
  };
  charArmTo.inChest = function (ch, arm) { return charArmTo.armPen(ch, arm) > 0.004 ? 1 : 0; };
  charArmTo.bodyPen = function (ch, p, r, V) { return bodyPen(ch, p, r, V); };
  charArmTo.bodyFront = function (ch, x, y) { return bodyFront(ch, x, y); };
  charArmTo.bodyVolume = bodyVolume;
  charArmTo.bodyVolumeSteps = bodyVolumeSteps;
  // the wrist crease of this arm, world
  charArmTo.crease = function (ch, arm, out) {
    const part = ch && ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra);
    const low = part && part.userData && part.userData.low;
    if (!low) return null;
    const cap = part.userData.cap;
    const P = ch.profile || {};
    low.updateWorldMatrix(true, false);
    return low.localToWorld(out.set(0, (cap && cap.userData.fit) ? cap.userData.fit.wristY : (P.handH - P.armLo), 0));
  };
  /* ---- charArmTo.plant — A PALM ON THE WORLD -------------------------------
     A hand that pushes on something is not a hand that points at it. Vault
     over a wall, haul up onto a ledge, shove a door, brace on a car roof: the
     PALM goes flat on the surface at the contact point, the fingers lie along
     the way the body is going, and the arm is solved so the wrist sits where
     that hand's wrist has to be. Everything is measured off the live rig, so
     a child's short arm and a man's long one both land on the same spot, and
     the answer is exact (charArmTo.wrist) rather than an Euler guess.

       charArmTo.plant(ch, point, arm, normal, along, k)
         point   world contact point (on the surface)
         normal  world surface normal (the palm faces against it)
         along   world direction the fingers lie along (orthogonalised)
         k       0..1 weight: the arm and the hand blend from the pose already
                 there, so a reach comes in and lets go without a snap
       Returns the metres between the palm's contact point and `point` (0 =
       planted; more = out of reach), or null if the rig can't be solved.
     The hand wears fphands' "plant" pose (fingers flat, pads and heel on one
     plane); charArmTo.plantRelease(ch, arm) hands it back.

     THE SAME SOLVE FOR EVERY TOUCH. An optional 7th argument names another
     fphands pose, and the point that goes on `point` is that pose's own
     contact (fpHands.contactOf): "point" puts the index pad on a button,
     "grip" closes the hand round a handle bar (its axis on `point`, running
     along the hand's width), "card" presses the held card's pinch onto a
     reader. `normal` is always where the BACK of the hand faces and `along`
     where the straight fingers would point; systems/verbs_pickup.js
     CBZ.verbs.touch picks those per kind. A bar is as well held from a little
     further round it: a closed hand goes round to where its wrist is easy. charArmTo.contactRelease(ch, arm,
     pose) hands any of them back. */
  const _plN = new THREE.Vector3(), _plF = new THREE.Vector3(), _plX = new THREE.Vector3(), _plZ = new THREE.Vector3();
  const _plW = new THREE.Vector3(), _plC = new THREE.Vector3(), _plS = new THREE.Vector3(), _plT = new THREE.Vector3();
  const _plM = new THREE.Matrix4(), _plQ = new THREE.Quaternion(), _plLQ = new THREE.Quaternion(), _plR = new THREE.Quaternion();
  const _plA = new THREE.Vector3(), _plB = new THREE.Vector3(), _plAim = { x: _plX, n: _plN, f: _plF };
  /* rad: a hand on a bar bends its wrist this far back (forward) before it goes round the bar instead, goes round so
     far, and has the wrist bend on to HARD before it goes further (the knuckles come to what the bar is fixed to) */
  const BAR = { back: 0.70, fwd: 0.50, round: 1.0, hard: 1.0 };
  function barTurn(u) {                      // u: the wrist's bend if it does not go round at all
    const s = u < 0 ? 1 : -1, d = s > 0 ? -u - BAR.back : u - BAR.fwd;
    return d <= 0 ? 0 : s * (d <= BAR.round ? d : Math.max(BAR.round, Math.abs(u) - BAR.hard));
  }
  charArmTo.barTurn = barTurn;
  // the planted palm's world frame (+Y = the back of the hand = the surface
  // normal, -Z = the fingers, X = Y x Z) into _plQ, and the wrist crease that
  // puts its contact point on `point` into _plW
  const _plPC = new THREE.Vector3(), _plPCs = {};
  // the contact point of `pose` (hand frame, right hand), as an array (cached per pose)
  function plantContact(pose) {
    const H = CBZ.fpHands;
    if (!pose || pose === "plant" || !H.contactOf) return H.PLANT_CONTACT;
    let c = _plPCs[pose];
    if (!c) { H.contactOf(pose, _plPC); c = _plPCs[pose] = [_plPC.x, _plPC.y, _plPC.z]; }
    return c;
  }
  charArmTo.contactOf = plantContact;
  function plantFrame(hand, low, point, normal, along, pc) {
    _plN.copy(normal).normalize();
    _plF.copy(along).addScaledVector(_plN, -along.dot(_plN));
    if (_plF.lengthSq() < 1e-8) { _plF.set(1, 0, 0).addScaledVector(_plN, -_plN.x); }
    _plF.normalize();
    _plZ.copy(_plF).negate();
    _plX.crossVectors(_plN, _plZ);
    _plM.makeBasis(_plX, _plN, _plZ);
    _plQ.setFromRotationMatrix(_plM);
    low.updateWorldMatrix(true, false);
    _plS.setFromMatrixScale(low.matrixWorld);
    const hs = hand.userData.fit.s * _plS.x;
    const side = hand.userData.side < 0 ? -1 : 1;
    pc = pc || CBZ.fpHands.PLANT_CONTACT;
    _plC.set(pc[0] * side, pc[1], pc[2]).multiplyScalar(hs).applyQuaternion(_plQ);
    return _plW.copy(point).sub(_plC);
  }
  /* How far that crease is from its shoulder as a share of the arm's two
     bones (1 = at full stretch; the plant lands exactly below 1). */
  charArmTo.plantShare = function (ch, point, arm, normal, along, pose) {
    const part = ch && ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra);
    const low = part && part.userData && part.userData.low;
    const hand = part && part.userData && part.userData.cap;
    if (!low || !hand || !hand.userData.fit || !CBZ.fpHands || !CBZ.fpHands.PLANT_CONTACT) return Infinity;
    plantFrame(hand, low, point, normal, along, plantContact(pose));
    part.getWorldPosition(_plT);
    const L = (-low.position.y - hand.userData.fit.wristY) * _plS.x;
    return L > 0 ? _plT.distanceTo(_plW) / L : Infinity;
  };
  charArmTo.plant = function (ch, point, arm, normal, along, k, pose) {
    const part = ch && ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra);
    const low = part && part.userData && part.userData.low;
    const hand = part && part.userData && part.userData.cap;
    const H = CBZ.fpHands;
    if (!low || !hand || !hand.userData.fit || !H || !H.PLANT_CONTACT || !finite3(point) || !finite3(normal) || !finite3(along)) return null;
    if (normal.lengthSq() < 1e-10) return null;
    const w = armWeight(k);
    if (w <= 0) return null;
    pose = pose && H.POSES[pose] ? pose : "plant";
    const pc = plantContact(pose);
    plantFrame(hand, low, point, normal, along, pc);   // _plQ: the palm; _plW: the crease
    if (ch.setHandPose) ch.setHandPose(arm, pose);
    else setBodyHandPose(ch, arm, pose);
    const side = hand.userData.side < 0 ? -1 : 1;
    const bar = !!H.POSES[pose].wrap, z0 = part.position.z, ex = low.rotation.x, ey = low.rotation.y, ez = low.rotation.z;
    _plR.copy(part.quaternion);
    for (let i = 0, round = 0; ; i++) {
      // Forearm arrival direction (wrist -> elbow): arrive cleanly behind the
      // palm (-_plF, opposite the fingers) with a slight downward bias (-_plN)
      // so the elbow always drops naturally beneath the shoulder-wrist line
      // (never flips overhead when reaching forward to a ledge, never shoots
      // sideways into wrist radial/ulnar deviation or 180-deg shoulder twist).
      const s = pose === "plant" ? 0.98 : 0.96;
      _plT.copy(_plF).multiplyScalar(-s).addScaledVector(_plN, pose === "plant" ? -0.20 : -0.28).normalize();
      charArmTo.wrist(ch, _plW, arm, _plT, w, _plAim);
      if (!bar || i > 1) break;
      _plA.copy(_awF).applyQuaternion(part.parent.getWorldQuaternion(_plLQ));        // the forearm of that solve, whatever w
      const d = barTurn(Math.atan2(_plA.dot(_plN), _plA.dot(_plF)) - round) - round, c = Math.cos(d), n = Math.sin(d);
      if (Math.abs(d) < 0.02) break;
      round += d;
      _plA.copy(_plN).multiplyScalar(c).addScaledVector(_plF, n); _plB.copy(_plF).multiplyScalar(c).addScaledVector(_plN, -n);
      plantFrame(hand, low, point, _plA, _plB, pc);
      part.quaternion.copy(_plR); part.position.z = z0; low.rotation.set(ex, ey, ez);
    }
    // the hand, on the surface (in the elbow frame), blended from its rest
    low.updateWorldMatrix(true, false);
    low.getWorldQuaternion(_plLQ);
    _plR.copy(_plLQ).invert().multiply(_plQ);
    if (!hand.userData._planted || hand.userData._plantedPose !== pose) {
      placeBodyHand(hand);                             // the rest frame on entry transition
      hand.userData._planted = true;
      hand.userData._plantedPose = pose;
    }
    hand.position.set(0, hand.userData.fit.wristY, 0);
    if (w >= 1) hand.quaternion.copy(_plR); else hand.quaternion.slerp(_plR, w);
    ch._ikUsed = true;
    wristTwist(ch, arm);
    // residual: the palm's contact point where it actually is
    hand.updateMatrixWorld(true);
    _plT.set(pc[0] * side, pc[1], pc[2]);
    hand.localToWorld(_plT);
    return _plT.distanceTo(point);
  };
  charArmTo.plantRelease = function (ch, arm) {
    const hs = handsOf(ch, arm || "both");
    for (let i = 0; i < hs.length; i++) {
      const m = hs[i];
      if (m && m.userData.handPose === "plant") {
        m.userData._planted = false;
        m.userData._plantedPose = null;
        setBodyHandPose(ch, m.userData.side < 0 ? "l" : "r", "relaxed");
      }
    }
  };
  // any touch (plant / point / grip / card) lets go: the hand takes `pose`
  // (default relaxed) back in its rest frame on the forearm
  charArmTo.contactRelease = function (ch, arm, pose) {
    const hs = handsOf(ch, arm || "both");
    for (let i = 0; i < hs.length; i++) {
      const m = hs[i];
      if (!m || !m.userData.fit) continue;
      const side = m.userData.side < 0 ? "l" : "r";
      m.userData._planted = false;
      m.userData._plantedPose = null;
      setBodyHandPose(ch, side, pose || "relaxed");
      placeBodyHand(m);
      wristTwist(ch, side);
    }
  };
  /* How far a PALM can get from its shoulder, world metres: the two bones to
     the wrist crease (what charArmTo.wrist solves) plus the crease-to-palm
     offset of a planted hand. charArmTo.span is the socket's reach, which
     runs a hand's length past the crease, so it over-promises a planted palm
     by ~6 cm — enough to call a hand "on" a wall it is 10 cm short of. */
  charArmTo.palmSpan = function (ch, arm) {
    const part = ch && ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra);
    const low = part && part.userData && part.userData.low;
    const hand = part && part.userData && part.userData.cap;
    if (!low || !hand || !hand.userData.fit) return charArmTo.span(ch, arm);
    low.updateWorldMatrix(true, false);
    _plS.setFromMatrixScale(low.matrixWorld);
    const l1 = -low.position.y, l2 = -hand.userData.fit.wristY;
    const pc = (CBZ.fpHands && CBZ.fpHands.PLANT_CONTACT) || [0, -0.02, -0.05];
    return ((l1 + l2) * 0.999 + Math.hypot(pc[1], pc[2]) * hand.userData.fit.s) * _plS.x;
  };
  /* How far a shoulder is from a point, as a share of what that arm's planted
     palm can reach (palmSpan). 1 = at full stretch. */
  charArmTo.reachShare = function (ch, point, arm) {
    const part = ch && ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra);
    if (!part || !point) return Infinity;
    part.getWorldPosition(_plT);
    const sp = charArmTo.palmSpan(ch, arm);
    return sp > 0 ? _plT.distanceTo(point) / sp : Infinity;
  };
  CBZ.charArmTo = charArmTo;

  // The torso and legs are siblings authored from the feet, but anatomically
  // meet at this socket. Every pose writer may rotate the torso; these two
  // helpers make that rotation happen around the hip in full 3D. Compensation
  // is delta-tracked so reaction/grapple layers can safely re-lock after they
  // add their own pitch/roll without accumulating translation frame to frame.
  // The hip socket is wherever THIS body's legs end. It was a hard 0.95 (the
  // adult male), which silently pinned every child and every shorter body to an
  // adult's hips — the rotation would pivot around a point floating above a
  // toddler's actual waist. rig.hipY carries the real value; a legacy rig with
  // no profile falls back to the old constant, so nothing can regress.
  const CHARACTER_HIP_Y = 0.95;
  // a seated arm's pivot stays IN the shoulder (was 0.06, then 0.015: the
  // pivot slid forward out of the body it hangs from, and a jacket's shoulder
  // is skinned to the arm about that pivot — THE JACKET'S SHOULDER IS SKINNED
  // TO THE ARM — so any slide is the sleeve leaving the shoulder). The lean
  // toward the lap is the torso's, not a dislocated shoulder.
  const SEAT_PROTRACT = 0;
  const hipYOf = (ch) => (ch && ch.hipY > 0 ? ch.hipY : CHARACTER_HIP_Y);
  const LEG_KEYS = ["ll", "rl"];
  const _hipPivot = new THREE.Vector3();
  /* THE LEGS HANG FROM THE PELVIS'S OWN HIP JOINTS. The pelvis rides `body`
     and the legs ride `model`; lockCharacterHips keeps the CENTRE of the hips
     on the leg line, which is exact for a pitch but not for a yaw or a roll:
     the swimmer's glance over the shoulder (body yaw ~0.5) and the thrash
     roll swing the pelvis's side joints 6-9 cm off the thighs' tops — the
     owner's "the top of my legs aren't connected to my torso". A body off
     its feet (swimming) moves the leg roots onto the joints the pelvis is
     actually drawing; anything that animates feet on a floor gets them home
     (legRootsHome, every animChar), so no planted foot ever slides. */
  const _lrP = new THREE.Vector3(), FLEX = [-0.35, 0.7];      // (FLEX: how far an ankle goes in a shoe that does not say)
  function legRootsFollow(ch) {
    if (!ch || !ch.body || !ch.parts || !ch.parts.ll || !ch.parts.rl || !ch.profile) return;
    const back = ch._sp && CBZ.spine.locks(ch);
    if (back) CBZ.spine.lock(ch);
    ch.body.updateMatrix();
    const hy = hipYOf(ch);
    for (let i = 0; i < 2; i++) {
      const leg = i ? ch.parts.rl : ch.parts.ll, sx = leg.userData._rootX != null ? leg.userData._rootX : (leg.userData._rootX = leg.position.x);
      // (the pelvis's own turn against the chest, animChar: the hip joint on
      // the side of the leading leg goes forward with it)
      const pa = ch._pelvYaw || 0;
      _lrP.set(pa ? sx * Math.cos(pa) : sx, sx * (ch._pelvR || 0), pa ? -sx * Math.sin(pa) : 0);
      if (back) CBZ.spine.hip(ch, _lrP); else { _lrP.y += hy; _lrP.applyMatrix4(ch.body.matrix); }
      leg.position.copy(_lrP);
    }
    ch._legRootsMoved = true;
  }
  function legRootsHome(ch) {
    if (!ch || !ch._legRootsMoved || !ch.parts) return;
    const hy = hipYOf(ch);
    const ll = ch.parts.ll, rl = ch.parts.rl;
    if (ll && ll.userData._rootX != null) ll.position.set(ll.userData._rootX, hy, 0);
    if (rl && rl.userData._rootX != null) rl.position.set(rl.userData._rootX, hy, 0);
    ch._legRootsMoved = false;
  }
  function beginCharacterHipFrame(ch) {
    if (!ch || !ch.body) return;
    ch.body.position.x -= ch._hipCompX || 0;
    ch.body.position.y -= ch._hipCompY || 0;
    ch.body.position.z -= ch._hipCompZ || 0;
    ch._hipCompX = ch._hipCompY = ch._hipCompZ = 0;
  }
  function lockCharacterHips(ch) {
    if (!ch || !ch.body) return;
    if (ch._sp && CBZ.spine.locks(ch)) return CBZ.spine.lock(ch);        // hips and chest apart (entities/spine.js)
    const hy = hipYOf(ch);
    _hipPivot.set(0, hy, 0).applyEuler(ch.body.rotation);
    const nx = -_hipPivot.x;
    const ny = hy - _hipPivot.y;
    const nz = -_hipPivot.z;
    ch.body.position.x += nx - (ch._hipCompX || 0);
    ch.body.position.y += ny - (ch._hipCompY || 0);
    ch.body.position.z += nz - (ch._hipCompZ || 0);
    ch._hipCompX = nx; ch._hipCompY = ny; ch._hipCompZ = nz;
  }

  /* ---- POSTURE FOLLOWS THE SEAT ---------------------------------------
     ONE table, owned here, read by everybody: city/propuse.js's audit asks
     this same function so the count and the pose can never disagree about
     what a "sofa" is. A kind that is ABSENT (or explicitly null below) gets
     the default upright chair pose — which is why the aircraft cabin, the
     gate lounge, every desk and every plain chair are listed as null rather
     than merely omitted: their uprightness is a DECISION, not an oversight,
     and a future edit that adds "waiting" to the lounge row has to delete a
     line that says otherwise.
     The vocabulary is exactly the `kind` strings SEAT_H in propuse.js already
     keys on, so no registration site has to learn a new word. */
  const SEAT_POSTURE = {
    // soft, deep, with something to fall back into
    sofa: "lounge", couch: "lounge", armchair: "lounge", lounge: "lounge",
    booth: "lounge", lounger: "lounge", recliner: "lounge",
    deck: "lounge", deckchair: "lounge",
    // a chair you sit UP in because of who is watching
    throne: "throne", boss: "throne", exec: "throne",
    // perched, no backrest, feet looking for the rail
    stool: "stool", counter: "stool", bar: "stool",
    // a plank you lean forward off, elbows toward the knees
    bench: "bench", pew: "bench", park: "bench",
    // A BOTTOM BUNK IS A BENCH WITH A CEILING. Same perch, but there is a
    // steel rack ~90 cm over the mattress, so nobody sits up straight on one:
    // they duck. world/cellblock.js declares these three for its cell poses —
    // one bed, three things to do on it (edge / back to the wall / braced
    // back on your arms), because thirteen identical perchers read as one
    // animation played thirteen times.
    bunk: "bunk", bed: "bunk", mattress: "bunk",
    "bunk-back": "bunkback", "bunk-brace": "bunkbrace",
    // BEHIND A WHEEL. A driver is not a passenger who happens to be at the
    // front: the hands leave the lap and go OUT to a rim, the shins reach
    // forward for pedals instead of hanging, and the head stays up on the
    // road. Nothing else in the game sits like that, which is exactly why
    // the car cabin reads as empty even when a body is in it.
    car: "drive", driver: "drive", wheel: "drive", helm: "drive",
    // DELIBERATELY UPRIGHT (see above) — these are not omissions.
    chair: null, seat: null, dining: null, table: null, kitchen: null,
    desk: null, office: null, work: null, terminal: null,
    patio: null, patiochair: null, cabin: null, cell: null, bedside: null,
    "aircraft-seat": null, aircraft: null, airline: null, economy: null,
    "cockpit-seat": null, cockpit: null, flightdeck: null,
    waiting: null, gate: null, lounge_gate: null,
  };
  // Degrade-safe classifier. null = "sit up straight", which is also what an
  // unknown kind and a seat that declared no kind at all get.
  CBZ.charSeatPosture = function (kind) {
    if (kind == null) return null;
    const k = String(kind).toLowerCase();
    return Object.prototype.hasOwnProperty.call(SEAT_POSTURE, k) ? SEAT_POSTURE[k] : null;
  };

  /* ---- HOW FAR A SLEEPER IS ROLLED ------------------------------------
     propuse.js parks a lying body with group.rotation.z = π/2, putting the
     rig's local +X lateral side straight up. The arm sockets are semantically
     mirrored for the chase-camera view (la is +X, ra is -X), a distinction the
     joint pose below must preserve. Rolling further is done INSIDE the rig
     (body.rotation.y, about the body's own feet→head axis) so the placement
     machinery in propuse never has to change: +y turns the chest toward local
     +X, which is up. These two numbers are the contract, and propuse reads
     them to work out how far above the mattress the rig's origin belongs —
     a side sleeper presents half a SHOULDER to the mattress, a back sleeper
     half a torso DEPTH, and that difference is ~3cm of visible float. */
  const LIE_ROLL_SIDE = 0.10;    // a hair onto the front, the way people actually lie
  const LIE_ROLL_BACK = 1.15;    // ~66°: the recovery position, not a plank
  CBZ.charLieRoll = { side: LIE_ROLL_SIDE, back: LIE_ROLL_BACK };
  const BREATH_W = Math.PI * 0.5;   // 2π × 0.25 Hz — ~4 s per breath, sleeping rate

  /* The V2 chair sit owns model.position.y (the sink onto the cushion) and
     model.position.z (the lounge slouch), and the shin scale that makes a
     short voxel shin reach the floor. NOTHING else in the game writes those
     channels, so they need an explicit refund the moment the body leaves the
     seat — otherwise a vacated chair leaves a rig walking around sunk into
     the ground with stretched shins. Hoisted into one function because there
     are now TWO exits from a seat: standing up (the blend-out below the sit
     branch) and lying down (the sleep branch, which early-returns past it). */
  function refundSeatSolve(ch, J, dt, rate) {
    rate = rate || 10;
    if (ch._seatSunk) {
      // (a fighter's own drop is on there as well: meleeposes.js setModel. That share is not the seat's to give back)
      const m = ch.model, oy = ch._mMy || 0, oz = ch._mMz || 0;
      if (m) { m.position.y = oy + damp(m.position.y - oy, 0, rate, dt); m.position.z = oz + damp(m.position.z - oz, 0, rate, dt); }
      if (!m || (Math.abs(m.position.y - oy) < 0.005 && Math.abs(m.position.z - oz) < 0.005)) {
        if (m) { m.position.y = oy; m.position.z = oz; }
        ch._seatSunk = 0;
      }
    }
    if (ch._seatShinScaled) {
      if (J.ll) J.ll.scale.y = damp(J.ll.scale.y, 1, 12, dt);
      if (J.rl) J.rl.scale.y = damp(J.rl.scale.y, 1, 12, dt);
      const lRest = !J.ll || Math.abs(J.ll.scale.y - 1) < 0.005;
      const rRest = !J.rl || Math.abs(J.rl.scale.y - 1) < 0.005;
      if (lRest && rRest) {
        if (J.ll) J.ll.scale.y = 1;
        if (J.rl) J.rl.scale.y = 1;
        ch._seatShinScaled = 0;
      }
    }
  }

  // Shared by full character rigs and the instanced jail crowd. Phase is in
  // radians; PI radians is one alternating footfall. Distance, not frame count,
  // owns cadence so a metre travelled looks the same at every refresh rate.
  function gaitPhaseDelta(speed, dt, walkRef, stepMul) {
    // the cadence is entities/gait.js's (a person's, at this speed); the
    // instanced jail crowd (entities/crowd.js) has no rig to plant, so it
    // takes the adult mix's cadence directly
    if (CBZ.gait) {
      if (!(speed > 0.2)) return dt * 0.9;
      _gpdO.step = stepMul > 0 ? stepMul : 1;
      return CBZ.gait.mix(speed, _gpdO, _gpdM).fc * Math.PI * 2 * dt;
    }
    walkRef = walkRef || ((CBZ.TUNE && CBZ.TUNE.walkSpeed) || 6.4);
    const moving = speed > 0.2;
    const norm = Math.min(speed / walkRef, 1);
    const run = clamp01((speed - walkRef) / (walkRef * 0.7));
    const stepLen = (1.15 + 0.10 * norm + 0.55 * run) * (stepMul > 0 ? stepMul : 1);
    return moving ? (speed * dt / stepLen) * Math.PI : dt * 0.9;
  }
  const _gpdO = {}, _gpdM = {};

  /* ---- SKYDIVER / PARACHUTE BODY -----------------------------------------
     city/bailout.js owns the trajectory and publishes only a small visual
     record here.  The body still belongs to the canonical character rig:
     freefall is a belly-to-earth arch (wide arms, bent knees, chin into the
     relative wind), while an open canopy hangs the hips in the harness with
     the thighs forward and both hands on the risers/toggles.  Keeping this in
     character.js means the live player, visual-comparison studio and any later
     NPC parachutist all solve the same elbows, knees and hip socket. */
  function applySkydiverPose(ch, state, dt) {
    state = state || {};
    const canopy = state.phase === "canopy" || state.phase === "opening";
    const flare = canopy ? clamp01(state.flare || 0) : 0;
    const opening = canopy ? clamp01(state.opening == null ? 1 : state.opening) : 0;
    const t = +state.t || 0;
    const wave = Math.sin(t * 2.15) * 0.035;
    const sr = canopy ? 18 : 13;
    const J = ch.low || {};
    const setKnee = (j, x) => {
      if (!j) return;
      j.rotation.x = damp(j.rotation.x, Math.max(0, x), sr, dt);
      j.rotation.y = damp(j.rotation.y, 0, sr, dt);
      j.rotation.z = damp(j.rotation.z, 0, sr, dt);
      j.scale.y = damp(j.scale.y, 1, sr, dt);
    };
    const setElbow = (j, x) => {
      if (!j) return;
      j.rotation.x = damp(j.rotation.x, Math.min(0, x), sr, dt);
      j.rotation.y = damp(j.rotation.y, 0, sr, dt);
      j.rotation.z = damp(j.rotation.z, 0, sr, dt);
    };

    // Refund transforms owned by seated/traversal poses before taking the rig.
    if (ch.model) {
      ch.model.position.y = damp(ch.model.position.y, 0, sr, dt);
      ch.model.rotation.x = damp(ch.model.rotation.x, 0, sr, dt);
      ch.model.rotation.y = damp(ch.model.rotation.y, 0, sr, dt);
      ch.model.rotation.z = damp(ch.model.rotation.z, 0, sr, dt);
    }
    ch._seatSunk = 0;

    if (!canopy && state.suit) {
      /* THE WINGSUIT: one line from the crown to the toes, lying along the way he goes (tilt: how far the nose is under the horizon),
         a little hollow in the back; the arms swept back to where the cloth is tight, palms down; the legs apart and straight.
         fill 0..1: he comes out of the door gathered and opens into it. */
      const f = clamp01(state.fill == null ? 1 : state.fill), k = 9, tilt = Math.PI / 2 + (state.tilt || 0), buz = Math.sin(t * 23) * 0.006 * f;
      const set = (o, x, y, z) => { if (!o) return; o.rotation.x = damp(o.rotation.x, x, k, dt); o.rotation.y = damp(o.rotation.y, y, k, dt); o.rotation.z = damp(o.rotation.z, z, k, dt); };
      ch.body.position.y = damp(ch.body.position.y, 0.015, k, dt); ch.body.position.z = damp(ch.body.position.z, 0, k, dt);
      set(ch.body, tilt - 0.10 + buz, 0, 0); set(ch.parts.ll, tilt + 0.06 + wave * 0.4, 0, 0.10 + 0.24 * f); set(ch.parts.rl, tilt + 0.06 - wave * 0.4, 0, -0.10 - 0.24 * f);
      for (const p of [ch.parts.ll, ch.parts.rl]) if (p) { p.position.z = damp(p.position.z, 0, k, dt); p.scale.y = damp(p.scale.y, 1, k, dt); }
      setKnee(J.ll, 0.06 + 0.5 * (1 - f)); setKnee(J.rl, 0.06 + 0.5 * (1 - f));
      set(ch.parts.la, 0.10 + buz, 0, 0.45 + 0.62 * f + wave * 0.4); set(ch.parts.ra, 0.10 - buz, 0, -0.45 - 0.62 * f + wave * 0.4); setElbow(J.la, -0.05); setElbow(J.ra, -0.05);
      if (ch.neck) { ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.72, k, dt); ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, k, dt); }
      return;
    }
    if (!canopy) {
      // Stable belly flight: chest and thighs form one shallow arch, lower legs
      // ride in the burble, and the forearms make the recognisable box position.
      ch.body.position.y = damp(ch.body.position.y, 0.015, sr, dt);
      ch.body.position.z = damp(ch.body.position.z, -0.025, sr, dt);
      ch.body.rotation.x = damp(ch.body.rotation.x, 1.16 + (state.tilt || 0) + wave, sr, dt);
      ch.body.rotation.y = damp(ch.body.rotation.y, 0, sr, dt);
      ch.body.rotation.z = damp(ch.body.rotation.z, wave * 0.45, sr, dt);
      if (ch.parts.ll) {
        ch.parts.ll.rotation.x = damp(ch.parts.ll.rotation.x, 0.92 + (state.tilt || 0) - wave, sr, dt);
        ch.parts.ll.rotation.y = damp(ch.parts.ll.rotation.y, -0.08, sr, dt);
        ch.parts.ll.rotation.z = damp(ch.parts.ll.rotation.z, 0.24, sr, dt);
        ch.parts.ll.position.z = damp(ch.parts.ll.position.z, 0, sr, dt);
        ch.parts.ll.scale.y = damp(ch.parts.ll.scale.y, 1, sr, dt);
      }
      if (ch.parts.rl) {
        ch.parts.rl.rotation.x = damp(ch.parts.rl.rotation.x, 0.98 + (state.tilt || 0) + wave, sr, dt);
        ch.parts.rl.rotation.y = damp(ch.parts.rl.rotation.y, 0.08, sr, dt);
        ch.parts.rl.rotation.z = damp(ch.parts.rl.rotation.z, -0.24, sr, dt);
        ch.parts.rl.position.z = damp(ch.parts.rl.position.z, 0, sr, dt);
        ch.parts.rl.scale.y = damp(ch.parts.rl.scale.y, 1, sr, dt);
      }
      setKnee(J.ll, 0.92 + wave);
      setKnee(J.rl, 1.02 - wave);
      if (ch.parts.la) {
        ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, -0.34 + wave, sr, dt);
        ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, -0.10, sr, dt);
        ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, 1.13, sr, dt);
        ch.parts.la.position.z = damp(ch.parts.la.position.z, 0.08, sr, dt);
      }
      if (ch.parts.ra) {
        ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, -0.38 - wave, sr, dt);
        ch.parts.ra.rotation.y = damp(ch.parts.ra.rotation.y, 0.10, sr, dt);
        ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, -1.13, sr, dt);
        ch.parts.ra.position.z = damp(ch.parts.ra.position.z, 0.08, sr, dt);
      }
      setElbow(J.la, -0.58 - wave);
      setElbow(J.ra, -0.62 + wave);
      if (ch.neck) {
        ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.82, sr, dt);
        ch.neck.rotation.z = damp(ch.neck.rotation.z, -wave * 0.6, sr, dt);
      }
    } else {
      // Harness hang: hips sit back, knees and boots come forward, hands meet
      // two riser groups beside the head. Pulling S brings both toggles down for
      // a flare instead of leaving the arms frozen overhead.
      const pl = state.bl == null ? flare : clamp01(state.bl), pr = state.br == null ? flare : clamp01(state.br), pull = flare * 1.16; void pull;
      ch.body.position.y = damp(ch.body.position.y, -0.07 - (1 - opening) * 0.05, sr, dt);
      ch.body.position.z = damp(ch.body.position.z, -0.035, sr, dt);
      ch.body.rotation.x = damp(ch.body.rotation.x, -0.16 - (1 - opening) * 0.10, sr, dt);
      ch.body.rotation.y = damp(ch.body.rotation.y, 0, sr, dt);
      ch.body.rotation.z = damp(ch.body.rotation.z, wave * 0.30, sr, dt);
      if (ch.parts.ll) {
        ch.parts.ll.rotation.x = damp(ch.parts.ll.rotation.x, -1.12 + flare * 0.12, sr, dt);
        ch.parts.ll.rotation.y = damp(ch.parts.ll.rotation.y, -0.04, sr, dt);
        ch.parts.ll.rotation.z = damp(ch.parts.ll.rotation.z, -0.16, sr, dt);
        ch.parts.ll.position.z = damp(ch.parts.ll.position.z, 0, sr, dt);
        ch.parts.ll.scale.y = damp(ch.parts.ll.scale.y, 1, sr, dt);
      }
      if (ch.parts.rl) {
        ch.parts.rl.rotation.x = damp(ch.parts.rl.rotation.x, -1.08 + flare * 0.12, sr, dt);
        ch.parts.rl.rotation.y = damp(ch.parts.rl.rotation.y, 0.04, sr, dt);
        ch.parts.rl.rotation.z = damp(ch.parts.rl.rotation.z, 0.16, sr, dt);
        ch.parts.rl.position.z = damp(ch.parts.rl.position.z, 0, sr, dt);
        ch.parts.rl.scale.y = damp(ch.parts.rl.scale.y, 1, sr, dt);
      }
      setKnee(J.ll, 1.28 + (1 - opening) * 0.12);
      setKnee(J.rl, 1.24 + (1 - opening) * 0.12);
      // the hands: up at the toggles beside his ears, and each one down to the hip as he pulls it
      const hand = (o, e, s, q) => {
        if (!o) return; const h = 1 - opening;
        o.rotation.x = damp(o.rotation.x, -2.62 + q * 2.05 + h * 0.10, sr, dt); o.rotation.y = damp(o.rotation.y, 0.10 * s, sr, dt);
        o.rotation.z = damp(o.rotation.z, s * (0.10 + 0.20 * Math.sin(Math.PI * q)), sr, dt); o.position.z = damp(o.position.z, 0.06 * (1 - q), sr, dt); setElbow(e, -0.62 - 0.85 * Math.sin(Math.PI * Math.min(1, q * 0.85)) + 0.28 * q);
      };
      hand(ch.parts.la, J.la, 1, pl); hand(ch.parts.ra, J.ra, -1, pr);
      if (ch.neck) {
        ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.08, sr, dt);
        ch.neck.rotation.z = damp(ch.neck.rotation.z, -wave * 0.5, sr, dt);
      }
    }
    ch.bob = ch.body.position.y;
    ch.lean = ch.body.rotation.x;
    ch.sway = ch.body.rotation.z;
    ch._stanceNk = 1;
    lockCharacterHips(ch);
  }

  function poseSkydiver(ch, state, dt) {
    if (!ch || !ch.parts || !ch.body) return false;
    beginCharacterHipFrame(ch);
    applySkydiverPose(ch, state, dt == null ? 1 / 60 : dt);
    return true;
  }

  /* ============================================================
     SWIMMING — ONE POSER, EVERY BODY.

     This is city/swim.js's crawl/tread pose, lifted out of it verbatim and
     made char-agnostic. It used to read CBZ.playerChar and a module-level
     phase record inside that file, which meant the only body in this game
     that could swim was the player — and in Shark Sim the beach crowd was
     therefore WALKING ON THE SEABED, land gait and all, with the water up
     over their heads.

     WHO OWNS WHAT:
       • the CALLER owns the state object (makeSwimAnim()) — one per swimmer,
         so a hundred bodies each carry their own stroke phase and their own
         glide/tread blend. Nothing here is module state.
       • swimAnimStep() ADVANCES that state and returns the tread's vertical
         pulse, which the caller adds to its own buoyancy solve before it
         writes a position. (Two calls, not one, because the bob has to be in
         the position the pose is then given — swim.js's ordering, preserved.)
       • poseSwimmer() only WRITES JOINTS. It never moves anybody.

     The player's numbers are unchanged to the last digit: st.rate defaults to
     1 and st.thrash defaults to 0, which is the code that was there.

     st.beat is the one thing that is new and it is not animation — it counts
     HALF stroke cycles, i.e. hands entering the water, so a caller can hang a
     splash off the stroke instead of guessing a timer.
     ============================================================ */
  function makeSwimAnim() {
    return {
      stroke: 0, tread: 0, mood: 0,      // phases + the glide(0)/tread(1) blend
      treading: false, bob: 0, beat: 0,
      rate: 1,                           // cadence multiplier (panic runs hot)
      thrash: 0,                         // 0 = swimming, 1 = drowning-scared
    };
  }

  function swimAnimStep(st, spd, dt) {
    if (!st) return 0;
    if (!(dt > 0)) { st.beat = 0; return st.bob || 0; }
    const rate = st.rate > 0 ? st.rate : 1;
    st.treading = spd < 0.35;
    const moodTarget = st.treading ? 1 : 0;
    st.mood += (moodTarget - st.mood) * (1 - Math.exp(-4.5 * dt));
    const was = st.stroke;
    st.stroke += dt * (2.0 + Math.min(3, spd) * 0.55) * rate;   // ~3s glide cycle
    st.tread += dt * 2.55 * rate;                               // ~2.5s tread cycle
    // one BEAT per half cycle: that is one hand going in.
    st.beat = Math.floor(st.stroke / Math.PI) - Math.floor(was / Math.PI);
    // The tread's own vertical pulse: you sink a few centimetres between
    // eggbeater kicks and pop back on each one.
    st.bob = Math.sin(st.tread * 2) * 0.055 * st.mood;
    return st.bob;
  }

  // opts: { pos } world position to stamp on the rig root (optional — a rig
  //        whose group.position IS the actor's pos needs nothing),
  //       { vy } the swimmer's vertical velocity, which pitches the body
  //        nose-down/up when it is driving through the column.
  /* ---- THE PRONE SWIMMER (st.prone) — how the CROWD swims (2026-09-27) ----
     The cycle above is an UPRIGHT body: torso leaning 17 degrees, legs hanging
     straight down, arms rocking between -1.8 and -0.6 rad. From a boat or a
     shark's-eye view that is a person standing in the sea waving — nobody was
     actually swimming. A body that sets st.prone gets real strokes instead:

       CRAWL        the body flat on the water, arms turning FULL circles half
                    a turn apart (pull under the body, high-elbow recovery out
                    to the side), the torso rolling with each pull, a breath
                    to the side every other stroke, a six-beat flutter kick.
       BREASTSTROKE (st.breast) the head and shoulders rising on an out-sweep,
                    hands together under the chin and shot forward, a frog
                    kick, then a glide — the slow, head-up swimmer.
       FLEEING      (st.flee) a frantic head-up crawl, harder kicks, and every
                    few seconds a glance back over the shoulder at the fin
                    (st.look = the threat's bearing relative to the body).
       TREADING /   the upright pose (mood) and the thrash layer are the old
       THRASH       code, blended in by max(mood, thrash): a swimmer who stops,
                    or whom the shark is ON, comes upright and goes to pieces.

     The hips are lifted (ch.model.position.y, which animChar eases back to 0
     every frame, so leaving the water is a blend) so the back rides at the
     surface given the caller's float depth (st.floatD, feet below the surface
     for an upright body). The player keeps the upright cycle (no st.prone). */
  function sm01(x) { return x <= 0 ? 0 : (x >= 1 ? 1 : x * x * (3 - 2 * x)); }
  const _swC = {}, _swB = {}, _swU = {}, _swW = { cr: 1, br: 0, P: 1, U: 0 };
  function swMix(k) { return (_swC[k] * _swW.cr + _swB[k] * _swW.br) * _swW.P + _swU[k] * _swW.U; }
  function poseSwimmerProne(ch, st, o) {
    const TAU = 6.283185307179586;
    const th = st.thrash > 0 ? Math.min(1, st.thrash) : 0;
    const fl = st.flee > 0 ? Math.min(1, st.flee) : 0;
    const U = Math.max(st.mood, th);            // upright share: tread / thrash
    const P = 1 - U;                            // prone share
    const br = Math.min(1, +st.breast || 0) * (1 - fl);          // a fleeing breaststroker crawls
    const cr = 1 - br;
    const ph = st.stroke;
    const pitchDrive = Math.max(-0.45, Math.min(0.45, -(+o.vy || 0) * 0.22));

    // ---- CRAWL -------------------------------------------------------------
    // shoulder angle A: -pi = overhead (forward, along the spine), 0 = at the
    // hip. rotation.z > 0 swings the LEFT arm out (and < 0 the right) — the
    // left limbs sit on +x for the arms and -x for the legs on this rig,
    // checked in plain node against the built character. The pull runs -pi..0 under the body, the recovery 0..pi over the
    // back with the arm swung wide and the elbow high.
    const aL = (ph % TAU + TAU) % TAU - Math.PI, aR = ((ph + Math.PI) % TAU + TAU) % TAU - Math.PI;
    const rL = aL > 0 ? Math.sin(aL) : 0, rR = aR > 0 ? Math.sin(aR) : 0;
    const kick = ph * 3;
    const kA = 0.24 * (1 + 0.9 * fl);
    // breath: to the left on every other left-arm recovery
    const breath = Math.max(0, -Math.sin(ph)) * sm01(Math.cos(ph * 0.5) * 2);
    const c = _swC;
    _swC.bx = 1.30 - 0.22 * fl + pitchDrive;
    _swC.by = -0.42 * Math.sin(ph) * (1 - 0.3 * fl);
    _swC.laX = aL;
    _swC.laZ = 0.12 + 0.62 * rL;
    _swC.raX = aR;
    _swC.raZ = -(0.12 + 0.62 * rR);
    _swC.elL = -(0.2 + 1.15 * rL);
    _swC.elR = -(0.2 + 1.15 * rR);
    _swC.llX = 1.36 + Math.sin(kick) * kA;
    _swC.rlX = 1.36 - Math.sin(kick) * kA;
    _swC.llZ = -0.05;
    _swC.rlZ = 0.05;
    _swC.knL = 0.10 + Math.max(0, Math.sin(kick)) * 0.45;
    _swC.knR = 0.10 + Math.max(0, -Math.sin(kick)) * 0.45;
    _swC.nX = -0.30 - 0.70 * fl;
    _swC.nY = 1.15 * breath * (1 - fl);
    // ---- BREASTSTROKE --------------------------------------------------------
    const u = (ph * 0.5 / Math.PI) % 1;         // one cycle per 2pi of stroke
    let bLaX, bZ, bEl;
    if (u < 0.4) { const q = u / 0.4; bLaX = -Math.PI + 1.05 * sm01(q); bZ = 0.15 + 0.85 * Math.sin(Math.PI * q); bEl = -0.15 - 0.95 * q; }
    else if (u < 0.58) { const q = (u - 0.4) / 0.18; bLaX = -2.09 - 0.25 * q; bZ = 0.15 * (1 - q); bEl = -1.1 - 0.6 * q; }
    else if (u < 0.74) { const q = sm01((u - 0.58) / 0.16); bLaX = -2.34 - 0.80 * q; bZ = 0.05; bEl = -1.7 + 1.6 * q; }
    else { bLaX = -Math.PI; bZ = 0.05; bEl = -0.1; }
    // frog kick: knees draw up while the hands come in, the heels whip round
    // and squeeze, then the legs trail in the glide.
    let bHip, bKn, bAb;
    if (u < 0.35) { bHip = 1.45; bKn = 0.1; bAb = 0.05; }
    else if (u < 0.62) { const q = sm01((u - 0.35) / 0.27); bHip = 1.45 - 0.55 * q; bKn = 0.1 + 1.6 * q; bAb = 0.05 + 0.35 * q; }
    else if (u < 0.78) { const q = sm01((u - 0.62) / 0.16); bHip = 0.90 + 0.55 * q; bKn = 1.7 - 1.6 * q; bAb = 0.40 - 0.35 * q; }
    else { bHip = 1.45; bKn = 0.1; bAb = 0.05; }
    const rise = Math.sin(Math.PI * Math.min(1, u / 0.55));
    const b = _swB;
    _swB.bx = 1.38 - 0.36 * rise + pitchDrive;
    _swB.by = 0;
    _swB.laX = bLaX;
    _swB.laZ = bZ;
    _swB.raX = bLaX;
    _swB.raZ = -bZ;
    _swB.elL = bEl;
    _swB.elR = bEl;
    _swB.llX = bHip;
    _swB.rlX = bHip;
    _swB.llZ = -bAb;
    _swB.rlZ = bAb;
    _swB.knL = bKn;
    _swB.knR = bKn;
    _swB.nX = -0.25 - 0.75 * rise;
    _swB.nY = 0;
    // ---- UPRIGHT (the tread cycle above, verbatim numbers) -----------------
    const tw = Math.sin(st.tread), t2 = Math.sin(st.tread * 2);
    const up = _swU;
    /* TREADING IS HANGING IN THE WATER, not sitting in it. With both thighs
       level and the shins straight down he sat on a chair nobody saw. The
       legs go slowly past each other, long, a little before the hips, the
       knee giving on the way forward and the shin following it; the arms lie
       out on the water and press, out and in. (On this rig a hip's NEGATIVE
       rotation.x swings the thigh forward, the left hip spreads with negative
       rotation.z and the left arm with positive.) */
    const sc = Math.sin(st.tread * 1.5), scl = Math.sin(st.tread * 1.5 - 1.15);
    _swU.bx = 0.16 + 0.03 * t2;
    _swU.by = 0.07 * sc;
    _swU.laX = -0.62 + 0.20 * Math.sin(st.tread * 1.8);
    _swU.laZ = 0.78 + 0.34 * Math.sin(st.tread * 1.8 + 1.2);
    _swU.raX = -0.62 + 0.20 * Math.sin(st.tread * 1.8 + 0.5);
    _swU.raZ = -(0.78 + 0.34 * Math.sin(st.tread * 1.8 + 1.7));
    _swU.elL = -0.50 - 0.22 * Math.sin(st.tread * 1.8);
    _swU.elR = -0.50 - 0.22 * Math.sin(st.tread * 1.8 + 0.5);
    _swU.llX = -0.24 + 0.44 * sc;
    _swU.rlX = -0.24 - 0.44 * sc;
    _swU.llZ = -0.13;
    _swU.rlZ = 0.13;
    _swU.knL = 0.48 - 0.40 * scl;
    _swU.knR = 0.48 + 0.40 * scl;
    _swU.nX = -0.1;
    _swU.nY = 0;
    _swW.cr = cr; _swW.br = br; _swW.P = P; _swW.U = U;
    // LOOK BACK: a glance over the shoulder every few seconds while fleeing,
    // and an upright, thrashing body watches the thing that is coming.
    const glance = Math.pow(Math.max(0, Math.sin(st.tread * 0.9)), 4) * fl * P;
    const look = Math.max(-1.45, Math.min(1.45, +st.look || 0));
    const lookSide = look >= 0 ? 1 : -1;
    ch.group.rotation.x = 0;
    // THE TORSO HINGES AT THE HIPS. ch.body's origin is at the feet, so a bare
    // rotation.x of 1.3 swings the chest a metre and a half forward of the
    // legs; animChar's hip lock is stripped here and re-solved at the end.
    beginCharacterHipFrame(ch);
    if (ch.body) {
      ch.body.rotation.x = swMix("bx") - glance * 0.25;
      ch.body.rotation.y = swMix("by") + glance * lookSide * 0.55;
      ch.body.position.set(0, 0, 0);
    }
    if (ch.parts) {
      if (ch.parts.la) { ch.parts.la.rotation.x = swMix("laX"); ch.parts.la.rotation.z = swMix("laZ"); ch.parts.la.rotation.y = 0; }
      if (ch.parts.ra) { ch.parts.ra.rotation.x = swMix("raX"); ch.parts.ra.rotation.z = swMix("raZ"); ch.parts.ra.rotation.y = 0; }
      if (ch.parts.ll) { ch.parts.ll.rotation.x = swMix("llX"); ch.parts.ll.rotation.z = swMix("llZ"); }
      if (ch.parts.rl) { ch.parts.rl.rotation.x = swMix("rlX"); ch.parts.rl.rotation.z = swMix("rlZ"); }
    }
    if (ch.low) {
      if (ch.low.la) ch.low.la.rotation.x = Math.min(0, swMix("elL"));
      if (ch.low.ra) ch.low.ra.rotation.x = Math.min(0, swMix("elR"));
      if (ch.low.ll) ch.low.ll.rotation.x = Math.max(0, swMix("knL"));
      if (ch.low.rl) ch.low.rl.rotation.x = Math.max(0, swMix("knR"));
    }
    if (ch.neck) {
      ch.neck.rotation.x = swMix("nX") - glance * 0.5;
      ch.neck.rotation.y = swMix("nY") + glance * look * 0.9 + look * 0.8 * th;
    }
    /* HURT (st.hurt 1..0, st.hurtPart, st.hurtSide: city/swim.js after a bite).
       A bitten leg trails and does not kick, a bitten arm is held in against
       the belly, a bitten trunk is held with one hand: he pulls on with the rest. */
    const hk = Math.min(1, st.hurt || 0);
    if (hk > 0.01 && ch.parts && ch.low) {
      const L = st.hurtSide !== -1, to = function (o, k, v) { if (o) o.rotation[k] += (v - o.rotation[k]) * hk; };
      if (st.hurtPart === "leg") {
        const p = L ? ch.parts.ll : ch.parts.rl, q = L ? ch.low.ll : ch.low.rl;
        to(p, "x", swMix("bx") * 0.9 + 0.10); to(p, "z", 0); to(q, "x", 0.28);
      } else {
        const l = st.hurtPart === "arm" ? L : false, p = l ? ch.parts.la : ch.parts.ra, q = l ? ch.low.la : ch.low.ra;
        to(p, "x", -0.50); to(p, "z", l ? -0.22 : 0.22); to(q, "x", -1.75);
      }
      if (ch.body) ch.body.rotation.z += 0.10 * hk * (L ? 1 : -1) * Math.sin(ph);
    }
    // HIPS TO THE SURFACE. Upright, the caller's float depth hangs the feet
    // st.floatD under the water; prone, the hips must ride ~0.1 m under it.
    if (ch.model) {
      // model.position is in the group's frame; the hip lives inside the
      // model's (humanScale) scale.
      const floatD = st.floatD > 0 ? st.floatD : 1.275;
      ch.model.position.y = Math.max(0, floatD - 0.12 - hipYOf(ch) * (ch.model.scale.y || 1)) * P;
    }
    // THE THRASH LAYER (the upright code's, unchanged), on top.
    if (th > 0) {
      const f = Math.sin(st.tread * 3.3), gg = Math.cos(st.tread * 2.7);
      if (ch.body) { ch.body.rotation.x += 0.20 * th * gg; ch.body.rotation.z = f * 0.26 * th; }
      const FLAIL = -2.6;
      if (ch.parts) {
        if (ch.parts.la) { ch.parts.la.rotation.x = Math.max(FLAIL, ch.parts.la.rotation.x + (-1.45 - f * 0.80) * th); ch.parts.la.rotation.z -= 0.30 * th; }
        if (ch.parts.ra) { ch.parts.ra.rotation.x = Math.max(FLAIL, ch.parts.ra.rotation.x + (-1.45 + f * 0.80) * th); ch.parts.ra.rotation.z += 0.30 * th; }
        // the legs kick harder and lower, never up behind: the thigh swings
        // round the tread's seat and a little down from it (+ is behind)
        if (ch.parts.ll) ch.parts.ll.rotation.x += (gg * 0.30 + 0.18) * th;
        if (ch.parts.rl) ch.parts.rl.rotation.x += (-gg * 0.30 + 0.18) * th;
      }
    } else if (ch.body) ch.body.rotation.z = 0;
    /* THE BODY GOES WHERE THE HEAD POINTS (st.tilt, rad, + head down; city/
       swim.js from the way he really moves through the water). Only the chest
       leaned before, so a dive was a level swimmer sinking. The whole man
       turns about his hips. */
    const tilt = +st.tilt || 0;
    ch.group.rotation.order = "YXZ"; ch.group.rotation.x = tilt;
    if (Math.abs(tilt) > 0.002) {
      const y = hipYOf(ch) * ((ch.model && ch.model.scale.y) || 1) + ((ch.model && ch.model.position.y) || 0), b = y * Math.sin(tilt), yw = ch.group.rotation.y;
      ch.group.position.y += y * (1 - Math.cos(tilt)); ch.group.position.x -= Math.sin(yw) * b; ch.group.position.z -= Math.cos(yw) * b;
    }
    lockCharacterHips(ch);
    legRootsFollow(ch);
    return true;
  }

  /* HELD IN THE JAWS. A swimmer a shark has hold of (systems/predator.js
     places and turns ch.group every frame so the bitten part sits between
     the teeth; this writes only the joints). st.part "torso": taken across
     the middle, the body folds round the bite with the legs kicking under
     it; "leg" (st.side +1 the left, -1 the right): that leg straight in the
     mouth, the free one kicking at the head, the body arched away from it.
     Either way one arm stretches for the surface and the other beats at the
     head. st.t the clock, st.k how hard it fights (0 limp .. 1 frantic). */
  function poseSeizedSwimmer(ch, st) {
    if (!ch || !ch.group || !st) return false;
    ch.swimming = true;
    legRootsHome(ch);
    beginCharacterHipFrame(ch);
    const t = st.t || 0, k = Math.max(0, Math.min(1, st.k == null ? 1 : st.k));
    const f1 = Math.sin(t * 7.3), f2 = Math.sin(t * 5.1 + 1.3), f3 = Math.sin(t * 9.7 + 0.4);
    const arm = st.part === "arm", torso = st.part !== "leg" && !arm, left = st.side !== -1;
    if (ch.body) {
      ch.body.rotation.x = torso ? 0.55 + 0.25 * k * f2 : arm ? 0.12 + 0.22 * k * f2 : -0.35 + 0.20 * k * f2;
      ch.body.rotation.y = 0.25 * k * f1;
      ch.body.rotation.z = 0.20 * k * f3;
      ch.body.position.set(0, 0, 0);
    }
    const up = -2.75 * (st.reach == null ? 1 : st.reach), beat = -1.25;
    if (ch.parts) {
      if (ch.parts.la) { ch.parts.la.rotation.x = (left ? up : beat) + 0.5 * k * f1; ch.parts.la.rotation.z = 0.35 + 0.30 * k * f3; ch.parts.la.rotation.y = 0; }
      if (ch.parts.ra) { ch.parts.ra.rotation.x = (left ? beat : up) - 0.5 * k * f2; ch.parts.ra.rotation.z = -(0.35 + 0.30 * k * f1); ch.parts.ra.rotation.y = 0; }
      if (arm) {
        // the bitten arm is drawn out straight over his head by his own weight; the other fist goes for the snout; both legs run
        const bit = left ? ch.parts.la : ch.parts.ra, free = left ? ch.parts.ra : ch.parts.la;
        if (bit) { bit.rotation.x = -2.85; bit.rotation.z = left ? 0.10 : -0.10; }
        if (free) { free.rotation.x = -2.15 + 0.75 * k * Math.sin(t * 8.1); free.rotation.z = (left ? -1 : 1) * (0.05 + 0.25 * k * f3); }
        if (ch.parts.ll) { ch.parts.ll.rotation.x = -0.10 + 0.75 * k * f1; ch.parts.ll.rotation.z = -0.10; }
        if (ch.parts.rl) { ch.parts.rl.rotation.x = -0.10 - 0.75 * k * f1; ch.parts.rl.rotation.z = 0.10; }
      } else if (torso) {
        if (ch.parts.ll) { ch.parts.ll.rotation.x = 0.90 + 0.60 * k * f2; ch.parts.ll.rotation.z = -0.10; }
        if (ch.parts.rl) { ch.parts.rl.rotation.x = 0.90 - 0.60 * k * f2; ch.parts.rl.rotation.z = 0.10; }
      } else {
        const bit = left ? ch.parts.ll : ch.parts.rl, free = left ? ch.parts.rl : ch.parts.ll;
        if (bit) { bit.rotation.x = 0.15; bit.rotation.z = left ? -0.12 : 0.12; }
        if (free) { free.rotation.x = 0.80 + 0.80 * k * f1; free.rotation.z = left ? 0.20 : -0.20; }
      }
    }
    if (ch.low) {
      if (ch.low.la) ch.low.la.rotation.x = -(0.30 + 0.60 * k * Math.max(0, f2));
      if (ch.low.ra) ch.low.ra.rotation.x = -(0.30 + 0.60 * k * Math.max(0, f1));
      if (arm) { const lo = left ? ch.low.la : ch.low.ra; if (lo) lo.rotation.x = -0.06; }
      const bitK = torso || arm ? -1 : (left ? 0 : 1);
      if (ch.low.ll) ch.low.ll.rotation.x = bitK === 0 ? 0.08 : 0.35 + 0.70 * k * Math.max(0, f3);
      if (ch.low.rl) ch.low.rl.rotation.x = bitK === 1 ? 0.08 : 0.35 + 0.70 * k * Math.max(0, -f3);
    }
    if (ch.neck) { ch.neck.rotation.x = -0.60; ch.neck.rotation.y = 0.40 * k * f3; ch.neck.rotation.z = 0; }
    /* THE SWING GOES THROUGH HIM: st.whip (-1..1) is how far his weight hangs
       behind the head that shakes him; the free ends are thrown the furthest.
       st.shock, 1 at the bite and gone in half a second: the blow itself. */
    const w = st.whip || 0, sh = st.shock || 0;
    if (w || sh) {
      const P = ch.parts || {};
      if (ch.body) ch.body.rotation.z += 0.42 * w;
      if (ch.neck) { ch.neck.rotation.z = -0.55 * w; ch.neck.rotation.x += 0.75 * sh; }
      const bL = !torso && !arm && left, bR = !torso && !arm && !left, aL = arm && left, aR = arm && !left;
      if (P.ll && !bL) P.ll.rotation.z += 0.60 * w - 0.35 * sh;
      if (P.rl && !bR) P.rl.rotation.z += 0.60 * w + 0.35 * sh;
      if (P.la && !aL) P.la.rotation.z += 0.70 * w + 0.90 * sh;
      if (P.ra && !aR) P.ra.rotation.z += 0.70 * w - 0.90 * sh;
    }
    if (ch.model) ch.model.position.y = 0;
    lockCharacterHips(ch);
    legRootsFollow(ch);
    return true;
  }

  /* HELD BY A LAND ANIMAL (systems/predator.js, THE BITE ON LAND). The seize
     turns and places ch.group every frame (upright, or rolled onto the side
     away from the held limb as st.down goes 0 -> 1) and solves the bitten
     limb itself; this writes everything else. st.part "arm": taken by the
     forearm they put up, facing it; "leg": taken by the calf, side-on to
     it. st.side +1 the limb on the rig's +x side (la / rl), -1 the other;
     st.lean -1 hauled toward it .. +1 straining away; st.twist the yaw the
     shake puts through the trunk; st.t the clock, st.k how hard they fight
     (0..1). Upright: braced, the free arm beating at the head (or both arms
     out for balance, a leg held). Down: on the side, the free arm over the
     head, the legs kicking along the ground (an arm held) or the free leg
     drawn up out of the way (a leg held). */
  function poseSeizedOnGround(ch, st) {
    if (!ch || !ch.group || !st) return false;
    ch.swimming = false;
    legRootsHome(ch);
    beginCharacterHipFrame(ch);
    const t = st.t || 0, k = Math.max(0, Math.min(1, st.k == null ? 1 : st.k));
    const dn = Math.max(0, Math.min(1, st.down || 0)), up = 1 - dn;
    const lean = Math.max(-1, Math.min(1, st.lean || 0)), tw = st.twist || 0;
    const f1 = Math.sin(t * 6.1), f2 = Math.sin(t * 4.3 + 1.1), f3 = Math.sin(t * 8.9 + 0.5);
    const arm = st.part !== "leg", s = st.side === -1 ? -1 : 1;
    if (ch.body) {
      // upright: straining away from the pull (back from an animal in front,
      // forward from one behind), lurching with each haul; down: curled
      ch.body.rotation.x = up * (0.10 + (arm ? -0.22 : 0.30) * lean) + dn * (0.30 + 0.12 * k * f2);
      ch.body.rotation.y = tw + 0.10 * k * f1;
      ch.body.rotation.z = up * (-0.10 * s * (arm ? 1 : 0.5)) + dn * 0.08 * k * f3;
      ch.body.position.set(0, 0, 0);
    }
    if (ch.parts) {
      // the free arm: beating at the head (upright); down, over the head
      // (facing the animal, an arm forward would be in its legs)
      const free = s > 0 ? ch.parts.ra : ch.parts.la, fs = s > 0 ? -1 : 1;
      if (free) {
        free.rotation.x = arm ? up * (-1.15 + 0.55 * k * f1) + dn * (-2.65 + 0.2 * k * f2)
          : up * (-1.0 - 0.45 * k * f2) + dn * (-1.9 + 0.35 * k * f1);
        free.rotation.y = 0;
        free.rotation.z = fs * (up * (0.25 + 0.15 * k * f3) + dn * 0.15);
      }
      // a held leg leaves both arms free: out for balance, then clawing
      if (!arm) {
        const other = s > 0 ? ch.parts.la : ch.parts.ra;
        if (other) { other.rotation.x = up * (-0.9 - 0.4 * k * f1) + dn * (-2.1 + 0.3 * k * f2); other.rotation.y = 0; other.rotation.z = s * (0.3 + 0.1 * dn); }
      }
      // the legs: braced and split along the pull upright; drawn up and
      // kicking down. A held leg is the seize's; the free one steps away
      // Down, an arm held: lying facing it, the legs kick out along the
      // ground, not up at it. A leg held: dragged feet first, the free leg
      // is drawn up out of its way, kicking.
      const bit = s > 0 ? ch.parts.rl : ch.parts.ll;
      const leg = function (p, ph) {
        if (!p || (!arm && p === bit)) return;
        const kick = Math.sin(t * 5.2 + ph);
        const stand = arm ? (ph ? 0.18 + 0.12 * lean : -0.28 - 0.10 * lean) : -0.30 - 0.15 * lean;
        const lie = arm ? -0.35 + 0.30 * k * kick : -1.45 + 0.30 * k * kick;
        p.rotation.x = up * stand + dn * lie;
        p.rotation.y = 0;
        p.rotation.z = (p === ch.parts.ll ? 1 : -1) * (ch.stanceZ || 0.04) * (1 + up);
      };
      leg(ch.parts.ll, 0); leg(ch.parts.rl, 2.1);
    }
    if (ch.low) {
      const lowFree = s > 0 ? ch.low.ra : ch.low.la;
      if (lowFree) lowFree.rotation.x = -(0.55 + 0.45 * k * Math.max(0, f2)) * up - (arm ? 1.5 + 0.3 * k * Math.max(0, f1) : 0.9 + 0.3 * k * Math.max(0, f1)) * dn;
      if (!arm) { const lo = s > 0 ? ch.low.la : ch.low.ra; if (lo) lo.rotation.x = -(0.5 + 0.4 * k * Math.max(0, f3)); }
      const bitK = s > 0 ? ch.low.rl : ch.low.ll;
      const knee = function (lo, ph) {
        if (!lo || (!arm && lo === bitK)) return;
        // (dragged feet first, the free leg folds heel to buttock: a bent
        // knee alone points the shin down the body, at the animal)
        const kk = Math.max(0, Math.sin(t * 5.2 + ph));
        lo.rotation.x = up * (0.22 + 0.15 * Math.max(0, lean)) + dn * (arm ? 0.55 + 0.5 * k * kk : 2.45 - 0.2 * k * kk);
      };
      knee(ch.low.ll, 0); knee(ch.low.rl, 2.1);
    }
    // the head: turned off the bite (an arm), back over the shoulder at it
    // (a leg); held up off the ground, down
    if (ch.neck) {
      ch.neck.rotation.x = up * (arm ? 0.25 : -0.1) - dn * 0.35;
      ch.neck.rotation.y = (arm ? up * (-s * 0.45) + dn * (s * 0.25) : s * 0.9) + 0.12 * k * f3;
      ch.neck.rotation.z = 0;
    }
    if (ch.model) ch.model.position.y = 0;
    lockCharacterHips(ch);
    legRootsFollow(ch);
    return true;
  }

  function poseSwimmer(ch, st, opts) {
    if (!ch || !ch.group || !st) return false;
    const o = opts || {};
    if (st.prone) {
      ch.swimming = true;
      if (o.pos) ch.group.position.copy(o.pos);
      legRootsHome(ch);
      return poseSwimmerProne(ch, st, o);
    }
    ch.swimming = true;
    if (o.pos) ch.group.position.copy(o.pos);
    legRootsHome(ch);
    /* THE TORSO HINGES AT THE HIPS here too. This branch pitched ch.body (whose
       origin is at the FEET) by up to 0.95 rad and wrote only its y: the pelvis
       swung ~0.7 m off the tops of the thighs, carrying whatever hip lock the
       last pose had left in body.position. The prone branch already strips
       the lock and re-solves it; so does this one now. */
    beginCharacterHipFrame(ch);
    const m = st.mood;                      // 0 = gliding crawl, 1 = treading
    const sw = Math.sin(st.stroke);
    const tw = Math.sin(st.tread);
    // Body attitude: flat and prone while swimming, near-vertical while
    // treading, nose-down/up when you are actively driving through the column.
    const pitchDrive = Math.max(-0.55, Math.min(0.55, -(+o.vy || 0) * 0.22));
    ch.group.rotation.x = 0;
    if (ch.body) {
      ch.body.rotation.x = (0.30 + pitchDrive) * (1 - m) + 0.20 * m;
      ch.body.position.set(0, (Math.sin(st.stroke * 2) * 0.028) * (1 - m) + (tw * 0.02) * m, 0);
    }
    if (ch.parts) {
      // crawl: big alternating overhead sweep. tread: short sculling arcs.
      const laC = -1.20 + sw * 0.62, raC = -1.20 - sw * 0.62;
      const laT = -0.35 + Math.sin(st.tread * 2) * 0.42, raT = -0.35 - Math.sin(st.tread * 2) * 0.42;
      if (ch.parts.la) { ch.parts.la.rotation.x = laC * (1 - m) + laT * m; ch.parts.la.rotation.z = -0.28 - 0.34 * m; }
      if (ch.parts.ra) { ch.parts.ra.rotation.x = raC * (1 - m) + raT * m; ch.parts.ra.rotation.z = 0.28 + 0.34 * m; }
      // crawl: flutter kick. tread: eggbeater — the legs circle out of phase.
      const llC = sw * 0.30, rlC = -sw * 0.30;
      // (the eggbeater: negative swings the thigh forward on this rig)
      const llT = -1.22 + Math.sin(st.tread * 2) * 0.14, rlT = -1.22 - Math.cos(st.tread * 2) * 0.14;
      if (ch.parts.ll) ch.parts.ll.rotation.x = llC * (1 - m) + llT * m;
      if (ch.parts.rl) ch.parts.rl.rotation.x = rlC * (1 - m) + rlT * m;
    }
    if (ch.low) {
      if (ch.low.la) ch.low.la.rotation.x = -0.45 * (1 - m) - 0.85 * m;
      if (ch.low.ra) ch.low.ra.rotation.x = -0.45 * (1 - m) - 0.85 * m;
      if (ch.low.ll) ch.low.ll.rotation.x = (0.35 + Math.max(0, -sw) * 0.25) * (1 - m) + (1.30 + (0.5 + 0.5 * Math.sin(st.tread * 2 + 1.2)) * 0.30) * m;
      if (ch.low.rl) ch.low.rl.rotation.x = (0.35 + Math.max(0, sw) * 0.25) * (1 - m) + (1.30 + (0.5 + 0.5 * Math.cos(st.tread * 2 + 1.2)) * 0.30) * m;
    }
    /* PANIC IS NOT A FASTER STROKE. Somebody who thinks they are about to be
       eaten stops swimming: the arms come clear of the water and beat OVER the
       head, the torso rolls hard side to side, and the legs stop kicking in
       any pattern at all. Layered ON TOP of the tread so it is one continuous
       body going to pieces rather than a second animation cutting in. Skipped
       entirely at thrash 0, which is the player's path and every calm body. */
    const th = st.thrash > 0 ? Math.min(1, st.thrash) : 0;
    if (th > 0) {
      const f = Math.sin(st.tread * 3.3), gg = Math.cos(st.tread * 2.7);
      if (ch.body) {
        ch.body.rotation.x += 0.20 * th * gg;
        ch.body.rotation.z = f * 0.26 * th;
      }
      if (ch.parts) {
        /* CLAMPED, because the flail is added to whatever mood the body is
           already in. A panicking swimmer is MOVING, so the base pose is the
           crawl (-1.20 ∓ 0.62) and the thrash adds another -2.25 on top: past
           -pi the shoulder rotates THROUGH vertical and the arm comes back up
           behind the body, which reads as a broken rig rather than a frightened
           one. -2.6 rad is the arm straight overhead and a little back, which
           is as far as a shoulder goes. */
        const FLAIL = -2.6;
        if (ch.parts.la) { ch.parts.la.rotation.x = Math.max(FLAIL, ch.parts.la.rotation.x + (-1.45 - f * 0.80) * th); ch.parts.la.rotation.z -= 0.50 * th; }
        if (ch.parts.ra) { ch.parts.ra.rotation.x = Math.max(FLAIL, ch.parts.ra.rotation.x + (-1.45 + f * 0.80) * th); ch.parts.ra.rotation.z += 0.50 * th; }
        if (ch.parts.ll) ch.parts.ll.rotation.x += (gg * 0.30 + 0.18) * th;
        if (ch.parts.rl) ch.parts.rl.rotation.x += (-gg * 0.30 + 0.18) * th;
      }
      if (ch.low) {
        // the shins kick round the seated bend, never folded up behind
        if (ch.low.ll) ch.low.ll.rotation.x = Math.min(1.85, Math.max(0, ch.low.ll.rotation.x + gg * 0.30 * th));
        if (ch.low.rl) ch.low.rl.rotation.x = Math.min(1.85, Math.max(0, ch.low.rl.rotation.x - gg * 0.30 * th));
      }
    } else if (ch.body) ch.body.rotation.z = 0;
    lockCharacterHips(ch);
    legRootsFollow(ch);
    return true;
  }

  /* ---- the layered animation update ----
     speed: current planar speed (units/s). dt: seconds.

     Gait model (verified frame-by-frame with tools/studio.mjs filmstrips):
       θ = ch.phase, LEFT hip = +A·sinθ  (positive x = limb swings BACK)
       left leg swings FORWARD while cosθ<0 → left knee flexes then, peaking
       mid-swing (θ≈π); right leg mirrors (cosθ>0, peak θ≈0).
       Double support ≈ θ=π/2, 3π/2 (feet apart) → CoM lowest there.
       Arms counter-swing the legs; elbows carry a base bend that deepens
       with speed (jogger's ~90° pump at sprint) and on the forward swing. */
  /* ==== THE ANKLE SOLVE — run after every animChar (and once on a corpse) ===
     The foot (leg.userData.foot, see THE ANKLE) is posed from the pose the
     rest of the rig already took, so no pose writer has to know it exists:
       UPRIGHT (the model's up within ~50 deg of the world's): the sole is laid
         flat to the world (ankle = world-up pitch in the model frame - hip -
         knee), which plants a standing, walking, sitting, crouching or
         kneeling foot on the floor. A foot that is off the floor (a strongly
         bent knee on a body that is not sitting/crouching/kneeling/riding:
         the swing of a run) hangs a little pointed instead.
       LYING (knocked down, dead, asleep, prone): the foot falls into relaxed
         plantar flexion, toes pointing away, the way a body lies, instead of
         standing straight up off the end of the leg.
     Clamped to the shoe's own range (foot.userData.flex: a cowboy boot barely
     flexes, a bare foot points), and the stance roll is undone so the sole
     stays flat across its width. Cost: a few trig ops per leg. */
  const ANKLE_LIE = 0.55, ANKLE_HANG = 0.22;
  function ankleSolve(ch, dt, forceLying) {
    const parts = ch && ch.parts;
    const ll = parts && parts.ll, rl = parts && parts.rl;
    if (!ll || !rl || !ll.userData.foot) return;
    const model = ll.parent;
    // world up, in the model's frame (the rotation's transpose times +Y)
    let wx = 0, wy = 1, wz = 0;
    if (model) {
      const e = model.matrixWorld.elements;
      const l = Math.hypot(e[1], e[5], e[9]) || 1;
      wx = e[1] / l; wy = e[5] / l; wz = e[9] / l;
    }
    const planted = !!(ch.sitting || ch.riding || (ch.kneelB || 0) > 0.3 || (ch._cb || 0) > 0.3);
    const pitch = Math.atan2(wz, wy);
    for (let i = 0; i < 2; i++) {
      const leg = i ? rl : ll, foot = leg.userData.foot, low = leg.userData.low;
      if (!foot) continue;
      const knee = low ? low.rotation.x : 0;
      const s = leg.rotation.x + knee;                      // the shin's sagittal angle in the model
      // how upright the SHIN is in the world: a lying body (on its back, its
      // face, its side, a KO keyframed with the model still upright) has a
      // shin lying along the floor, whatever the model's own frame says
      const shinUp = forceLying ? 0 : wy * Math.cos(s) + wz * Math.sin(s);
      const up = planted && !forceLying ? 1 : sm01((shinUp - 0.35) / 0.4);
      const level = pitch - s;
      const hang = planted ? 0 : sm01((knee - 0.45) / 0.6);
      let a = level + (ANKLE_HANG - level) * hang;
      const fl = foot.userData.flex || FLEX;
      // lying: slack, toes away; if that would still drive the toes into the
      // floor (face down), point them fully so the instep lies on it
      let lie = ANKLE_LIE + (i ? 0.07 : -0.04) + (ch.phase ? 0.06 * Math.sin(ch.phase * (i ? 3.1 : 2.3)) : 0);
      if (!forceLying && -wy * Math.sin(s + lie) + wz * Math.cos(s + lie) < -0.3) lie = fl[1];
      void wx;
      a = lie + (a - lie) * up;
      // THE FOOT ROLLS ON THE GROUND (entities/gait.js): heel strike, flat,
      // heel rise to toe-off. The pivot of that roll is what stays planted,
      // so the pitch is written EXACTLY while the gait owns the foot — a damp
      // here would lag the rocker and drag the pivot along the floor.
      const fp = !forceLying && CBZ.gait ? CBZ.gait.footPitch(ch, i) : null;
      if (fp && fp.w >= 0.98) continue;            // CBZ.gait.post set this foot exactly
      if (fp && fp.w > 0) a = a + (level + fp.psi - a) * fp.w;
      a = a < fl[0] ? fl[0] : (a > fl[1] ? fl[1] : a);
      let roll = Math.max(-0.2, Math.min(0.2, -leg.rotation.z * up));
      // A BOOT GOES IN SOLE FIRST (a door, a wall, a chest): the toes come up as the leg goes out, till the sole stands
      // against what it meets. Left at rest on the shin they were the first thing there, and went in.
      const boot = !forceLying && ch.kickT > 0 && ch.kickAim && ch.kickKind === "front" && (i === 1) === (ch.kickLeg === "l") && CBZ.meleePoses ? CBZ.meleePoses.kickDrive(1 - ch.kickT / ch.kickDur) : 0;
      if (boot > 0) {
        const want = Math.max(-0.62, Math.min(0.2, -Math.PI / 2 - s));
        a += (want - a) * boot; roll *= 1 - boot;
        if (boot > 0.6) { foot.rotation.x = a; foot.rotation.y = 0; foot.rotation.z = roll; continue; }
      }
      if (dt > 0 && dt < 0.25) {
        const k = 1 - Math.exp(-18 * dt);
        foot.rotation.x += (a - foot.rotation.x) * k;
        foot.rotation.z += (roll - foot.rotation.z) * k;
        // (the gait turns a planted foot against the shin. Struck in the middle of a turn he kept that twist, sixty
        // degrees of it, as he lay and as he got up, and it came out in the one frame the gait had him again)
        foot.rotation.y -= foot.rotation.y * k;
      } else { foot.rotation.x = a; foot.rotation.y = 0; foot.rotation.z = roll; }
    }
  }
  CBZ.charAnkleSolve = ankleSolve;
  /* A SEATED SUIT. The shell hangs to the seat standing (THE JACKET COVERS
     THE SEAT); a hip folded past ~45 degrees would carry the thighs up
     through its front quarters, so a seated body wears the swept-front
     variant — the jacket falls open over the lap — and gets the hanging one
     back when it stands. Hysteresis, and the geometry is cached per spec. */
  function jacketPosture(ch) {
    const jm = ch && ch._jacketMesh;
    if (!jm || !jm.visible || !ch.parts || !ch.parts.ll || !ch.parts.rl) return;
    const sp = jm.userData && jm.userData.torsoPart;
    if (!sp || sp.part !== "jacket" || !sp.S) return;
    const bx = ch.body ? ch.body.rotation.x : 0;
    const flex = Math.max(bx - ch.parts.ll.rotation.x, bx - ch.parts.rl.rotation.x);
    const want = sp.seated ? flex > 0.6 : flex > 0.8, soon = !want && !sp.seated && flex > 0.6 && !!ch.sitting;      // (on his way down: it is cut meanwhile)
    if (want === !!sp.seated && !soon) return;
    const alt = jm.userData._jacketAlt;
    let next = alt && alt.key && alt.seated === want && alt.y0 === sp.y0 && alt.S === sp.S ? alt : null;
    if (!next) {
      next = partSpec(sp.S, "jacket", sp.box, sp.origin, { y0: sp.y0, y1: sp.y1, off: sp.off, flat: sp.flat, lapel: sp.lapel, short: sp.short, seated: want });
    }
    next.lod = sp.lod;
    if (jm.geometry && jm.geometry.userData && jm.geometry.userData.torso && CBZ._matrixOwnStamp != null) {
      bareSpec(jm, next);
      const ok = torsoReady(next, next.lod, jm.userData.limbPaint || null);
      if (soon || !ok && (jm.userData._cutWait = (jm.userData._cutWait | 0) + 1) < 60) { if (next !== alt) jm.userData._jacketAlt = next; return; }
      jm.userData._cutWait = 0;
    }
    jm.userData._jacketAlt = sp;
    jm.userData.torsoPart = next;
    if (jm.geometry && jm.geometry.userData && jm.geometry.userData.torso) wearPart(jm);
  }
  // (a coat's skirts, an apron: entities/wornkit.js lays them over the lap)
  function coatPosture(ch) {
    const P = ch.parts, bx = ch.body ? ch.body.rotation.x : 0; if (!P || !P.ll || !P.rl) return;
    const flex = Math.min(bx - P.ll.rotation.x, bx - P.rl.rotation.x), on = !!ch._wornKit.userData.seated;       // (both legs: a stride lifts one)
    if (on ? flex < 0.6 : flex > 0.8) CBZ.wornKit.seat(ch, !on);
  }
  const _gaitBody = {};
  /* AN ARM GETS GOING, IT IS NOT LET GO. Every pose eases toward itself with a damp,
     and a damp is fastest in its first frame: whoever stopped dancing, put a phone
     away or took his hands off his head had his arms leave at 20 or 30 degrees a
     frame from a standstill. So when what the arms are for changes, they are held
     for the next half second to what a shoulder can do from where it is: gather
     speed (120 rad/s^2), no limit on slowing down. Outside that half second this
     is five compares a body; a blow, a fall and the player's own aim are not
     touched. */
  const ARM_ACC = 120, _ax = new Float32Array(12);
  function armsChange(ch, speed, dt) {
    const w = (ch._aa === "stands" ? speed > 0.2 ? 64 : 128 : 0) | (ch.aimingPose ? 1 : 0) | (ch.handsUp || ch.surrender ? 2 : 0) | (ch.carryPose ? 4 : 0) | (ch.cuffed ? 8 : 0) | (ch.sitting ? 16 : 0) | (ch.kneelB > 0 ? 32 : 0) | (ch.pose && speed > 0.2 ? 64 : 0);
    if (w !== ch._armW || ch.pose !== ch._armP) { if (ch._armW != null) { if (!(ch._armT > 0)) ch._armV = 0; ch._armT = 0.5; } ch._armW = w; ch._armP = ch.pose; }
    if (!(ch._armT > 0) || !(dt > 0)) return false;
    ch._armT -= dt;
    if ((ch.hitReact && ch.hitReact.on) || (ch.fall && ch.fall.on) || (ch.footStep && ch.footStep.on) || ch.punchT > 0 || ch.kickT > 0 || ch.koT > 0 || (ch === CBZ.playerChar && ch.aimingPose)) return false;
    const P = ch.parts, L = ch.low; if (!P || !L || !P.la || !P.ra || !L.la || !L.ra) return false;
    let k = 0; for (let i = 0; i < 4; i++) { const r = (i === 0 ? P.la : i === 1 ? P.ra : i === 2 ? L.la : L.ra).rotation; _ax[k++] = r.x; _ax[k++] = r.y; _ax[k++] = r.z; }
    return true;
  }
  function armsEase(ch, dt) {
    const P = ch.parts, L = ch.low, most = ((ch._armV || 0) + ARM_ACC * dt) * dt; let fast = 0;
    for (let i = 0; i < 4; i++) {
      const r = (i === 0 ? P.la : i === 1 ? P.ra : i === 2 ? L.la : L.ra).rotation, k = i * 3, x = r.x - _ax[k], y = r.y - _ax[k + 1], z = r.z - _ax[k + 2], a = Math.sqrt(x * x + y * y + z * z);
      if (a > most) { const f = most / a; r.set(_ax[k] + x * f, _ax[k + 1] + y * f, _ax[k + 2] + z * f); fast = most; } else if (a > fast) fast = a;
    }
    ch._armV = fast / dt;
  }

  /* BACK AGAINST THE WALL. Whoever leans says so every tick: ch.leanTilt (rad, how
     far his whole body tips back, about his heels) and ch.leanAt (CBZ.now). His feet
     stay where they are planted (entities/gait.js solves the legs from wherever the
     hips have gone), his chin stays level. Nobody says it any more, or he moves:
     upright in a quarter of a second. Whatever takes his body off the animator (a
     blow, a fall) finds it upright: leanersUp. */
  const LEANERS = [];
  function leanBack(ch, dt, speed) {
    const on = ch.leanAt != null && CBZ.now - ch.leanAt < 600 && speed < 0.25 && ch._ab === "locomotion" && !(ch._mK > 0.05) && !(ch.crouchK > 0.05);
    const want = on ? ch.leanTilt || 0 : 0, k0 = ch._lnK || 0;
    ch._lnV = on ? Math.min((ch._lnV || 0) + dt * 0.5, 0.26) : 1.1;                     // (down slowly, his weight arriving; up at once)
    let k = k0 + Math.max(-ch._lnV * dt, Math.min(ch._lnV * dt, (want - k0) * Math.min(1, (on ? 7 : 12) * dt)));
    if (!on && ch._lnPose) { if (ch.pose === ch._lnPose) ch.pose = null; ch._lnPose = null; }      // (his arms are his own again)
    if (!on && k < 0.004) { k = 0; ch.leanAt = null; ch._lnV = 0; const i = LEANERS.indexOf(ch); if (i >= 0) LEANERS.splice(i, 1); }
    else if (LEANERS.indexOf(ch) < 0) LEANERS.push(ch);
    ch._lnK = k;
    if (ch.model) ch.model.rotation.x = -k;
    if (ch.neck) { ch._lnN = k * 0.8; ch.neck.rotation.x += ch._lnN; }
  }
  /* A HAND ON THE BAD LEG. Whoever limps badly goes bent over it with the hand of
     that side pressed on the thigh (ch.legHurt; the side with the gun in it keeps
     the gun, a run and a pose need the arm). Laid over the walk after everything
     else has written the arm and the trunk, and taken off again before the next
     step reads them. */
  const inHand = (o) => o.visible && !o.userData.isSocket;
  function holdLeg(ch, speed, dt) {
    const lh = ch.legHurt, side = lh ? lh.side : ch._hgS || 1, P = ch.parts, J = ch.low;
    const on = lh && lh.sev > 0.3 && !ch.legGone && speed < 3 && ch._ab === "locomotion" && !ch.pose && !ch.verbHold && !(ch._carry && CBZ.carry.busy(ch, side < 0 ? "r" : "l")) && !(ch._mK > 0.05) && !(ch._lnK > 0.02) && !(ch.crouchK > 0.1) && !(side < 0 && ch.sockets && ch.sockets.rightHand && ch.sockets.rightHand.children.some(inHand));
    ch._hgS = side;
    const k = ch._hgK = damp(ch._hgK || 0, on ? Math.min(1, 0.55 + lh.sev * 0.5) : 0, 6, dt);
    if (k < 0.01) { ch._hgK = 0; return; }
    const arm = side < 0 ? P.ra : P.la, low = side < 0 ? J.ra : J.la, leg = side < 0 ? P.ll : P.rl, out = side < 0 ? -1 : 1, A = ch._hg || (ch._hg = { arm: null, low: null, x: 0, z: 0, e: 0, bx: 0, bz: 0 });
    A.arm = arm; A.low = low;
    // (in from the shoulder to the thigh: a broad man has further to reach)
    const pf = ch.profile || {}, reach = Math.asin(Math.min(0.4, Math.max(0, Math.abs(arm.position.x) - Math.abs(leg.position.x) - 0.02) / Math.max(0.4, (pf.armUp || ARM_UP) + (pf.armLo || ARM_LO))));
    A.bx = 0.24 * k; A.bz = -0.09 * out * k;                                   // over it, and toward it
    ch.body.rotation.x += A.bx; ch.body.rotation.z += A.bz;
    A.x = (Math.max(-0.95, -0.36 + leg.rotation.x * 0.45) - arm.rotation.x) * k; A.z = (-out * reach - arm.rotation.z) * k; A.e = low ? (-0.34 - low.rotation.x) * k : 0;
    arm.rotation.x += A.x; arm.rotation.z += A.z; if (low) low.rotation.x += A.e;
    lockCharacterHips(ch);
  }
  // AN ARM IS OFF: the other hand is clamped round what is left of it
  // (shoulder x, y, z and the elbow, worked out for the reach across the chest: to the other upper arm, to the other forearm)
  const HOLD_UP = [-0.6, 1.15, 0.55, -1.9], HOLD_LOW = [-1, 1.03, 1, -0.87];
  function holdStump(ch, speed, dt) {
    const st = ch._stumpAt, on = !!(st && st.parent && speed < 3.4 && ch._ab === "locomotion" && !ch.pose && !ch.verbHold && !ch._carry && !ch.aimingPose && !ch.legGone && !(ch.crouchK > 0.1));
    const other = ch.armGone < 0 ? ch.parts.ra : ch.parts.la;
    const k = ch._hsK = damp(ch._hsK || 0, on && other && other.visible !== false && !(ch.armGone < 0 && ch.sockets && ch.sockets.rightHand && ch.sockets.rightHand.children.some(inHand)) ? 1 : 0, 7, dt);
    if (k < 0.02) return;
    const s = ch.armGone < 0 ? 1 : -1, low = s > 0 ? ch.low.ra : ch.low.la, H = ch._stumpLow ? HOLD_LOW : HOLD_UP, own = s > 0 ? ch.parts.la : ch.parts.ra;
    other.rotation.x += (H[0] - other.rotation.x) * k; other.rotation.y += (s * H[1] - other.rotation.y) * k; other.rotation.z += (s * H[2] - other.rotation.z) * k;
    if (low) low.rotation.x += (H[3] - low.rotation.x) * k;
    own.rotation.x += (-0.3 - own.rotation.x) * k * 0.8;          // drawn in, a little forward
    if (ch.neck) ch.neck.rotation.x += (0.24 - ch.neck.rotation.x) * k * 0.5;
  }
  function holdLegOff(ch) {
    const A = ch._hg; if (!A || !A.arm) return;
    A.arm.rotation.x -= A.x; A.arm.rotation.z -= A.z; if (A.low) A.low.rotation.x -= A.e;
    beginCharacterHipFrame(ch); ch.body.rotation.x -= A.bx; ch.body.rotation.z -= A.bz; A.arm = null;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(0.05, function () {
    for (let i = LEANERS.length - 1; i >= 0; i--) { const ch = LEANERS[i]; if (CBZ.now - (ch._animAt || 0) < 90) continue; if (ch.model) ch.model.rotation.x = 0; ch._lnK = 0; ch._lnV = 0; ch._lnN = 0; ch.leanAt = null; LEANERS.splice(i, 1); }
  });
  // the pelvis rolled about the middle of the hips (its own origin is not there)
  CBZ.charPelvis = function (ch) { if (ch._pelv) ch._pelv.rotation.y = ch._pelvYaw || 0; pelvRoll(ch); };
  function pelvRoll(ch) {
    const pv = ch._pelv !== undefined ? ch._pelv : (ch._pelv = (ch.skinSlots && ch.skinSlots.pelvis && ch.skinSlots.pelvis[0]) || null), a = ch._pelvR; ch._pelvRd = a;
    if (!pv) return;
    if (pv.userData._x0 == null) pv.userData._x0 = pv.position.x;
    pv.rotation.z = a; pv.position.x = pv.userData._x0 - (pv.position.y - hipYOf(ch)) * a;
  }
  function animChar(ch, speed, dt) {
    if (ch._lnN && ch.neck) { ch.neck.rotation.x -= ch._lnN; ch._lnN = 0; }
    if (ch._hsY && ch.neck) { ch.neck.rotation.y -= ch._hsY; ch._hsY = 0; }
    if (ch._jyD) { ch.body.rotation.y -= ch._jyD; ch._jyD = 0; }
    if (ch._hg) holdLegOff(ch);
    if (ch._sy) CBZ.sayHand.off(ch);
    if (ch._rsLean) CBZ.riotShield.before(ch);
    ch._ikUsed = false;
    if (ch.feet) for (let i = 0; i < 2; i++) {
      const foot = i ? ch.feet.rl : ch.feet.ll;
      const fix = foot?.userData?.contact;
      if (fix?.active) {
        if (foot.rotation.x === fix.after) foot.rotation.x = fix.before;
        fix.active = false;
      }
    }
    if (ch._weldK || ch._weldL) CBZ.gunHold.weld(ch, 0);      // (the cheek on a stock)
    ch._animAt = CBZ.now;              // this rig's legs were stepped this frame (systems/verbs.js asks)
    ch._pelvT = 0; ch._pelvR = 0;
    if (ch._sp) CBZ.spine.tick(ch, dt);
    const easing = armsChange(ch, speed, dt);
    animCharBody(ch, speed, dt);
    if (easing) armsEase(ch, dt);
    if (ch._carry || ch._carryHome) CBZ.carry.arms(ch, dt, speed);                              // (what he has in his hands: entities/carry.js)
    if (ch._rsh) CBZ.riotShield.arms(ch, dt, speed); else if (ch._rsHome) CBZ.riotShield.homeward(ch, dt);      // (the riot shield on his left arm: entities/shieldarm.js)
    /* THE PELVIS TURNS AGAINST THE CHEST. The pelvis, chest, arms and neck
       are one rigid block (`body`), so the stride's counter-rotation turned
       the hips WITH the shoulders: the hip on the side of the leading leg
       went back as that leg went forward. There is no waist joint, and
       splitting the torso would re-seat every garment, wound and mount that
       hangs on `body`. The pelvis is its own mesh on that block, though:
       it takes a small yaw of its own about the spine (the locomotion
       branch sets ch._pelvT; any other pose leaves it 0 and it eases home
       here), and the leg roots turn with it (legRootsFollow). Seen from
       above the chest turns ~4 degrees one way and the hips ~4 the other
       at a walk, more at a run. What does NOT turn with it: things hung on
       `body` over the hips (a belt band, a holster, a jacket's skirt) stay
       with the chest, and the pelvis slides ~1.5 cm under them. */
    if (ch._pelvT || ch._pelvYaw) {
      const pv = ch._pelv !== undefined ? ch._pelv : (ch._pelv = (ch.skinSlots && ch.skinSlots.pelvis && ch.skinSlots.pelvis[0]) || null);
      let a = dt > 0 ? damp(ch._pelvYaw || 0, ch._pelvT, 12, dt) : (ch._pelvYaw || 0);
      if (!ch._pelvT && Math.abs(a) < 0.002) a = 0;
      ch._pelvYaw = a;
      if (pv) pv.rotation.y = a;
    }
    if (ch._pelvR || ch._pelvRd) pelvRoll(ch);
    // THE THIGHS HANG FROM THE PELVIS, IN EVERY POSE: the walk's bob, the
    // crouch's drop, the counter-rotation and every posed branch move `body`
    // (the pelvis is on it) while the legs ride `model` — a sprint's bob put
    // the tops of the thighs out through the waistband, a crouch dropped the
    // pelvis 26 cm below them. The leg roots go where the pelvis draws its
    // hip joints (THE LEGS HANG FROM THE PELVIS'S OWN HIP JOINTS).
    if (ch.legHurt || ch._hgK) holdLeg(ch, ch._abSpd || 0, dt);
    if (ch.armGone || ch._hsK > 0.02) holdStump(ch, ch._abSpd || 0, dt);
    if ((ch._say || ch._sy) && CBZ.sayHand) CBZ.sayHand.on(ch, dt);            // (one hand goes with the words: entities/poses.js SAYING)
    legRootsFollow(ch);
    if (ch.leanAt != null || ch._lnK) leanBack(ch, dt, ch._abSpd || 0);
    // THE FEET PLANT: the legs solved onto their footfalls, after every pose
    // writer has put the pelvis where it goes (entities/gait.js)
    if (CBZ.gait) CBZ.gait.post(ch, dt);
    // a held pose that closed a hand ON something (poses.js gripPole: the
    // flag) lets go the frame the pose stops driving IK
    if (ch._cig && (ch.pose !== "smoke" || ch.handsUp || ch.cuffed || ch._ab !== "locomotion") && CBZ.cigOut) CBZ.cigOut(ch);
    if (ch._ikPose && !ch._ikUsed) { charArmTo.contactRelease(ch, "both"); ch._ikPose = null; }
    else if (ch._ikPose && ch._ikPose !== ch.pose) {
      const pf = ch.pose && CBZ.charPoses && CBZ.charPoses[ch.pose];
      if (pf && pf.oneArm === "r") charArmTo.contactRelease(ch, "l");
      ch._ikPose = ch.pose || ch._ikPose;
    }
    if (ch._jacketMesh) jacketPosture(ch);
    if (ch._wornKit) coatPosture(ch);
    ankleSolve(ch, dt, false);
    if (ch._skirtMesh && CBZ.skirtFollow) CBZ.skirtFollow(ch, dt);
    if (ch._wornKit && CBZ.wornKit.follow) CBZ.wornKit.follow(ch, dt);
    // handed over from another pose system this third of a second (bodyfall.js rigEase)
    if (ch._ease && CBZ.rigEaseStep) CBZ.rigEaseStep(ch, ch.group, dt);
    if (ch._ffY && !(ch.fall && ch.fall.on)) CBZ.fallFloorDrop(ch);
    // you, off your feet: the walls and the floor keep you as they keep everybody (bodyfall.js tick)
    if (ch === CBZ.playerChar && ch.fall && ch.fall.on && CBZ.bodyFall && CBZ.bodyFall.mine) CBZ.bodyFall.mine(ch, dt);
    if (ch.fall?.on && !ch.fall.dead) CBZ.gait?.settlePose?.(ch);
    else if (ch._gOn) CBZ.gait?.strideFloor?.(ch, false);
    if (ch._mounts) slingPose(ch);     // after every pose branch: see "A SLING GIVES"
    if (ch._carry || ch._carryLook) CBZ.carry.frame(ch, dt);
    syncPubProp(ch);
  }

  const _spL = new THREE.Vector3(), _spR = new THREE.Vector3(), _spU = new THREE.Vector3();
  const _spFwd = new THREE.Vector3(), _spX = new THREE.Vector3(), _spZ = new THREE.Vector3();
  const _spQ = new THREE.Quaternion(), _spPQ = new THREE.Quaternion(), _spM = new THREE.Matrix4();
  // Sync held protest props (placard / flag) to the solved fist(s) AFTER
  // gait.post and lockCharacterHips so hip-compensation never lags behind.
  function syncPubProp(ch) {
    const pr = ch && ch._pubProp;
    if (!pr || !pr.parent || !pr.visible) return;
    const kind = ch._pubPropKind || (ch.pose === "pubPlacard" ? "sign" : (ch.pose === "pubFlag" || ch.pose === "pubFlagCarry") ? "flag" : null);
    if (!kind) return;
    // getWorldQuaternion and localToWorld update their own ancestor chains.
    const ref = ch.body || ch.group;
    if (!ref || !CBZ.charGripAt) return;
    pr.parent.getWorldQuaternion(_spPQ).invert();
    ref.getWorldQuaternion(_spQ);
    _spFwd.set(0, 0, 1).applyQuaternion(_spQ).applyQuaternion(_spPQ).normalize();
    if (kind === "sign") {
      const gL = CBZ.charGripAt(ch, "l", _spL), gR = CBZ.charGripAt(ch, "r", _spR);
      if (!gL || !gR) return;
      pr.parent.worldToLocal(gL);
      pr.parent.worldToLocal(gR);
      pr.position.copy(gL);
      _spU.subVectors(gR, gL);
      if (_spU.lengthSq() < 1e-8) return;
      _spU.normalize();
    } else if (kind === "flag") {
      const gR = CBZ.charGripAt(ch, "r", _spR);
      const handR = ch.parts && ch.parts.ra && ch.parts.ra.userData && ch.parts.ra.userData.cap;
      if (!gR || !handR) return;
      pr.parent.worldToLocal(gR);
      pr.position.copy(gR);
      const side = handR.userData.side < 0 ? -1 : 1;
      handR.getWorldQuaternion(_spQ);
      _spU.set(-side, 0, 0).applyQuaternion(_spQ).applyQuaternion(_spPQ);
      if (_spU.lengthSq() < 1e-8) return;
      // Keep the pole above the fist through gait and IK transitions. A
      // horizontal pole parallel to forward makes the cloth basis flip.
      _spU.y = Math.max(_spU.y, 1.25 * Math.hypot(_spU.x, _spU.z));
      _spU.normalize();
      const now = CBZ.now || 0, elapsed = now - pr._waveAt;
      if (!pr._waveUp) pr._waveUp = _spU.clone();
      if (elapsed >= 0 && elapsed < 250 && now) {
        pr._waveUp.lerp(_spU, 1 - Math.exp(-0.019 * elapsed)).normalize();
        _spU.copy(pr._waveUp);
      } else pr._waveUp.copy(_spU);
      pr._waveAt = now;
    } else {
      return;
    }
    _spZ.copy(_spFwd).addScaledVector(_spU, -_spFwd.dot(_spU));
    if (_spZ.lengthSq() < 1e-8) {
      _spZ.set(0, 0, 1).addScaledVector(_spU, -_spU.z);
      if (_spZ.lengthSq() < 1e-8) _spZ.set(1, 0, 0).addScaledVector(_spU, -_spU.x);
    }
    _spZ.normalize();
    _spX.crossVectors(_spU, _spZ).normalize();
    _spZ.crossVectors(_spX, _spU).normalize();
    _spM.makeBasis(_spX, _spU, _spZ);
    pr.quaternion.setFromRotationMatrix(_spM);
  }
  CBZ.syncPubProp = syncPubProp;
  /* WHAT EVERY BODY'S STEP USED TO MAKE ANEW. These were written inside animCharBody, so
     each body made them all again in every step, and with them a box for every number they
     look at: a kilobyte a body, sixty times a second, for the collector to fetch (measured
     in the iPhone's own engine). They are made once; the step's time and the rate of the
     pose are put here before they are called. */
  let _abDt = 0, _abSr = 12;
  function setKnee(j, x, rate) { if (j) { j.rotation.x = damp(j.rotation.x, Math.max(0, x), rate, _abDt); j.rotation.y = damp(j.rotation.y, 0, 12, _abDt); j.rotation.z = damp(j.rotation.z, 0, 12, _abDt); } }
  function setElbow(j, x, rate) { if (j) { j.rotation.x = damp(j.rotation.x, Math.min(0, x), rate, _abDt); j.rotation.y = damp(j.rotation.y, 0, 12, _abDt); j.rotation.z = damp(j.rotation.z, 0, 12, _abDt); } }
  function limbTo(part, x, y, z, pz) {
    if (!part) return;
    const sr = _abSr, dt = _abDt;
    part.rotation.x = damp(part.rotation.x, x, sr, dt);
    part.rotation.y = damp(part.rotation.y, y || 0, sr, dt);
    part.rotation.z = damp(part.rotation.z, z || 0, sr, dt);
    part.position.z = damp(part.position.z, pz || 0, sr, dt);
    part.scale.y = damp(part.scale.y, 1, sr, dt);
  }
  /* THE ARMS OF A WALK AND OF A RUN. armsWay works out what both share, swingArm hangs
     one of them (sd 1: the arm on +X, la; -1: ra), so an arm that is free beside one
     that holds something swings as it always does.
     AT A WALK AN ARM IS A PENDULUM THE SHOULDER KEEPS GOING: back further than it comes
     forward (20 degrees and 10), a little after the other leg, the elbow opening behind
     him and closing in front, the hand the last of all. (Written for a joint that follows
     at 14 a second: see `lead` in the body half.)
     A RUN: the elbow near a right angle and far behind him, never far in front; the hand
     from his hip up to his breastbone and a little across; furthest ahead with the other
     knee. The upper arm of a 5 m/s run goes 45 degrees back and 15 forward.
     A load (ch.loadKg, loadSide: entities/gait.js) hangs its arm straight and still and
     has him hold the other one out. */
  const _aw = { mv: 0, wRun: 0, vr: 0, sprint: 0, pace: 0, lat: 0, back: 0, yawR: 0, dir: 1, walk: 0, runA: 0, runW: 0, mid: 0, swA: 0, swE: 0, amp: 0, load: 0 };
  function armsWay(ch, speed, run2, GT, GB, GA, sinP, cosP, cb, aimK) {
    const A = _aw, G = GT && ch._gv, M = G && G.M;
    A.mv = smooth01((speed - 0.08) / 0.38);
    A.wRun = M ? M.wRun : run2; A.vr = M && M.vr != null ? M.vr : speed;
    A.sprint = smooth01((A.vr - 4.8) / 2.2); A.pace = smooth01((A.vr - 0.2) / 1.8);
    A.lat = G ? G.lat || 0 : 0; A.back = G ? G.back || 0 : 0;
    A.yawR = G ? Math.max(-4, Math.min(4, G.yawRate || 0)) : 0;
    A.dir = (1 - 0.45 * A.lat - 0.35 * A.back) * (1 - 0.38 * cb);
    A.walk = (1 - A.wRun) * (1 - 0.8 * aimK) * (1 - 0.65 * cb);
    const way = 1 - 2 * A.back, om = GB ? GB.w / 14 : 0;            // (backing up the swing is the other way)
    A.runA = way * (sinP * (0.82 - 0.57 * om) + cosP * (0.57 + 0.82 * om)); A.mid = 0.27 * (1 - A.back) * (1 - 0.6 * A.lat);
    A.runW = Math.min(0.86, 0.24 + 0.062 * A.vr + 0.17 * A.sprint) * GA.armAmp * A.dir;
    A.swA = way * (sinP * (0.99 + 0.15 * om) + cosP * (0.99 * om - 0.15)); A.swE = way * (sinP * (0.85 + 0.52 * om) + cosP * (0.85 * om - 0.52));
    A.amp = Math.min(0.44, 0.02 + 0.30 * A.vr / 1.4) * A.walk * GA.armAmp * A.dir;
    A.load = GT && GT.loadK ? GT.loadK(ch) : 0;
    return A;
  }
  function swingArm(ch, sd, J, GA, cb, ease) {
    const A = _aw, dt = _abDt, arm = sd > 0 ? ch.parts.la : ch.parts.ra, low = sd > 0 ? J.la : J.ra, mv = A.mv, wRun = A.wRun;
    const held = A.load > 0 ? A.load * (ch.loadSide ? ch.loadSide === sd ? 1 : -0.7 : 0) : 0, still = held > 0 ? 1 - 0.9 * Math.min(1, held * 2.5) : ch._wornLoad && ch._wornLoad.side === sd ? 0.4 : 1;
    const own = (sd > 0 ? GA.armL == null ? 1 : GA.armL : GA.armR == null ? 1 : GA.armR) * still;
    const raw = wRun * (sd * A.runA * A.runW * still + A.mid) + (sd * A.swA * A.amp + 0.18 * A.pace * A.walk) * own;
    const gd = GA.guard || 0, br = Math.sin(ch.breath * 1.9 + (sd > 0 ? 0 : 0.7)), fore = Math.max(0, -raw), aft = Math.max(0, raw);
    const pitch = -0.04 - ((ch.stoop || 0) + (GA.bend > 0 ? GA.bend * A.walk : 0)) * 0.85 * (1 - cb) - 0.18 * cb - 0.10 * A.lat * mv - 0.08 * A.back * mv;
    const x = (pitch + raw * mv + (1 - mv) * br * 0.013) * (1 - gd) - gd * 0.55;
    // off the ribs and the hips, a little more behind him; the outer arm flares in a sharp turn
    const out = (ch.armOutZ != null ? ch.armOutZ : 0.105) - (0.04 - (GA.armOut || 0)) * A.pace * A.walk * mv + (0.075 + 0.035 * A.sprint) * wRun * mv +
      0.085 * cb + 0.065 * (A.lat + A.back * 0.5) * mv + gd * 0.85 + aft * mv * (0.045 + 0.045 * wRun) + mv * Math.max(0, -sd * A.yawR) * 0.020 + (1 - mv) * br * 0.006 + (held < 0 ? -0.55 * held : 0);
    // the forearm comes a little across him in front, it does not run on rails
    const y = (0.07 + 0.07 * cb + mv * (0.15 * A.walk + 0.20 * wRun + fore * (0.28 + 0.62 * wRun))) * (1 - gd);
    arm.rotation.x = damp(arm.rotation.x, x, 14 * ease, dt);
    arm.rotation.y = damp(arm.rotation.y, -sd * y, 12 * ease, dt);
    arm.rotation.z = damp(arm.rotation.z, sd * out, 12 * ease, dt);
    const base = (0.22 + 0.44 * cb) * (1 - mv) + ((0.25 + 0.13 * A.pace + 0.34 * cb + (GA.elbow || 0)) * (1 - wRun) + 1.62 * wRun) * mv;
    const fold = mv * wRun * (fore * 1.25 - aft * 0.10) + (1 - mv) * br * 0.015;
    const bend = base + fold + gd * 0.55 - sd * A.swE * A.amp * 0.66 * mv * own;
    setElbow(low, -(held > 0 ? bend * still + 0.06 * (1 - still) : bend), 14 * ease);
    // a runner's hands are half shut
    const cap = arm.userData.cap, hold = cap && cap.userData.handPose, shut = wRun * mv;
    if (hold === "relaxed" ? shut > 0.7 && !cap.userData._planted : hold === "hook28" && shut < 0.3) setBodyHandPose(ch, sd > 0 ? "l" : "r", shut > 0.5 ? "hook28" : "relaxed");
  }
  function animCharBody(ch, speed, dt) {
    _abDt = dt;
    if (ch._legRootsMoved) legRootsHome(ch);           // back on its feet: the leg roots go home
    // BODY LOD for every rig nobody manages (prison, warlord, disasters...):
    // city/peds.js drives its crowd through rig.setHandLod itself.
    if (!ch._lodExt && ch._autoLod) ch._autoLod();
    /* THE HELD GUN'S GROUND CONTACT — the FIRST thing this function does, and
       the position is load-bearing in both directions.
       ABOVE beginCharacterHipFrame: that call strips the hip-pivot
       compensation off ch.body, so between it and lockCharacterHips the rig is
       0.57 m out of place on a prone body. A solve run in that window measures
       a body that is never rendered — it reported the gun 0.59 m lower than it
       is and lifted it into the air by exactly that. Here the rig is the fully
       composed one the last frame actually DREW.
       ABOVE every early return: the socket offset written below has to keep
       decaying whatever pose the rig falls into next, or a gun lifted while
       prone stays lifted through the stand-up.
       Player rig only: it is the one body that goes prone, the one
       holsterprops.js drives, and the one whose gun the camera ever gets close
       enough to judge. Both ends of the loop are damped, so reading last
       frame's barrel orientation (holsterprops writes it at onAlways 54) costs
       nothing. */
    if (ch === CBZ.playerChar && ch.sockets) gunGroundRest(ch, dt);
    /* THE LEGS ANIMATE WHAT THE ROOT DID (entities/gait.js): the measured
       ground speed, not the ordered one, so a body held on a wall stands and a
       body carried on a deck does not walk. Runs every frame whatever pose
       follows (it keeps the velocity probe fresh); the planted-foot solve
       itself runs after the pose writers (animChar -> CBZ.gait.post) and only
       while the locomotion branch below owns the body (ch._gOn). */
    ch._gOn = 0;
    if (CBZ.gait) speed = CBZ.gait.pre(ch, speed, dt);
    // WHICH BRANCH RAN, for Settings -> Debug (systems/debugview.js): _ab is
    // the body branch, _aa the arm branch, _abSpd the speed it animated.
    ch._ab = "locomotion"; ch._aa = "free swing"; ch._abSpd = speed;
    // a soldier's stance (crouch / prone / rush / cover) becomes the rig's own
    // flags before any branch reads them (entities/soldier.js)
    if (CBZ.soldier) CBZ.soldier.pre(ch, dt);
    beginCharacterHipFrame(ch);
    const moving = speed > 0.2;
    const walkRef = (CBZ.TUNE && CBZ.TUNE.walkSpeed) || 6.4;
    const norm = Math.min(speed / walkRef, 1);          // 0..1 stand→brisk
    const run2 = clamp01((speed - walkRef) / (walkRef * 0.7)); // run layer (full at a jog)
    const run3 = clamp01((speed - walkRef * 1.7) / (walkRef * 1.5)); // sprint layer (jog -> flat out)
    ch.breath += dt;
    const J = ch.low || {};

    // prone blend — physics.js reads this to sink the rig group; damped ABOVE
    // every early-return branch so it always decays once pronePose clears.
    ch._proneB = damp(ch._proneB || 0, ch.pronePose ? 1 : 0, ch._proneFast ? 16 : 9, dt);

    // A falling/chuting body is neither a walk nor a jump animation. The
    // bailout owner publishes the state; this shared rig owns the joints.
    if (ch.skydiving) {
      ch._ab = "skydiving"; ch._aa = "(body branch)";
      applySkydiverPose(ch, ch.skydiving, dt);
      return;
    }

    // ---- MOUNTED RIDER: hips planted, thighs wrapped, shins hanging -------
    // wildlife_tame.js owns the animal/root trajectory and publishes only a
    // small visual record here. The ordinary walk cycle must never run while
    // riding: a walking avatar translated above an animal reads as two actors
    // occupying the same place, not one body carried by another.
    if (ch.riding) {
      ch._ab = "riding"; ch._aa = "(body branch)";
      if (ch.riding.own) { lockCharacterHips(ch); return; }          // on a horse: city/tack.js has him, stirrups, reins and all
      const rr = ch.riding, sr = 18;
      const hs = (ch.group && ch.group.userData && ch.group.userData.humanScale) || 1;
      const pf = ch.profile;
      const thigh = Math.max(0.2, (pf ? pf.legUp : 0.48) * hs);
      const mountHalf = Math.max(0.12, (rr.width || 0.7) * 0.46);
      // Solve the hip abduction from the actual mount width and this body's
      // own thigh length. Cap at a believable deep straddle for elephants and
      // bison whose backs are wider than the stylised human femur can span.
      const spread = Math.max(0.36, Math.min(0.92,
        Math.asin(Math.max(0.18, Math.min(0.80, mountHalf / thigh)))));
      const movingK = rr.moving ? 1 : 0;
      const airK = rr.airborne ? 1 : 0;
      const beat = movingK ? Math.sin(rr.phase || 0) : 0;
      const thighForward = -1.18 - airK * 0.16;
      const kneeFold = 1.20 + airK * 0.18;

      // Any chair solve that was active before mounting is refunded here. A
      // saddle owns hip placement in wildlife_tame, never model-level sinking.
      if (ch.model) ch.model.position.y = damp(ch.model.position.y, 0, sr, dt);
      ch._seatSunk = 0;
      ch.body.position.y = damp(ch.body.position.y, -0.015 - movingK * 0.025, sr, dt);
      ch.body.position.z = damp(ch.body.position.z, 0.015, sr, dt);
      ch.body.rotation.x = damp(ch.body.rotation.x, 0.12 + movingK * 0.08 - airK * 0.04, sr, dt);
      ch.body.rotation.y = damp(ch.body.rotation.y, 0, sr, dt);
      ch.body.rotation.z = damp(ch.body.rotation.z, beat * 0.035, sr, dt);

      // Local -X is the visible left hip. Each thigh pitches forward and
      // abducts OUTWARD; each knee then folds back so boots hang down the two
      // flanks instead of pointing forward like a chair sitter's feet.
      if (ch.parts.ll) {
        ch.parts.ll.rotation.x = damp(ch.parts.ll.rotation.x, thighForward - beat * 0.035, sr, dt);
        ch.parts.ll.rotation.y = damp(ch.parts.ll.rotation.y, -0.08, sr, dt);
        ch.parts.ll.rotation.z = damp(ch.parts.ll.rotation.z, -spread, sr, dt);
        ch.parts.ll.position.z = damp(ch.parts.ll.position.z, 0, sr, dt);
        ch.parts.ll.scale.y = damp(ch.parts.ll.scale.y, 1, sr, dt);
      }
      if (ch.parts.rl) {
        ch.parts.rl.rotation.x = damp(ch.parts.rl.rotation.x, thighForward + beat * 0.035, sr, dt);
        ch.parts.rl.rotation.y = damp(ch.parts.rl.rotation.y, 0.08, sr, dt);
        ch.parts.rl.rotation.z = damp(ch.parts.rl.rotation.z, spread, sr, dt);
        ch.parts.rl.position.z = damp(ch.parts.rl.position.z, 0, sr, dt);
        ch.parts.rl.scale.y = damp(ch.parts.rl.scale.y, 1, sr, dt);
      }
      setKnee(J.ll, kneeFold + beat * 0.04, sr);
      setKnee(J.rl, kneeFold - beat * 0.04, sr);
      if (J.ll) J.ll.scale.y = damp(J.ll.scale.y, 1, sr, dt);
      if (J.rl) J.rl.scale.y = damp(J.rl.scale.y, 1, sr, dt);
      ch._seatShinScaled = false;

      // A relaxed two-hand hold toward the withers. The tiny alternating give
      // follows the animal stride; the rider never pumps arms like a runner.
      const reach = -0.72 - movingK * 0.07 + airK * 0.08;
      if (ch.parts.la) {
        ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, reach + beat * 0.025, sr, dt);
        ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, 0.04, sr, dt);
        ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, 0.24, sr, dt);
        ch.parts.la.position.z = damp(ch.parts.la.position.z, 0.05, sr, dt);
      }
      if (ch.parts.ra) {
        ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, reach - beat * 0.025, sr, dt);
        ch.parts.ra.rotation.y = damp(ch.parts.ra.rotation.y, -0.04, sr, dt);
        ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, -0.24, sr, dt);
        ch.parts.ra.position.z = damp(ch.parts.ra.position.z, 0.05, sr, dt);
      }
      setElbow(J.la, -0.62 - airK * 0.08, sr);
      setElbow(J.ra, -0.62 - airK * 0.08, sr);
      if (ch.neck) {
        ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.02 + airK * 0.05, sr, dt);
        ch.neck.rotation.z = damp(ch.neck.rotation.z, -beat * 0.02, sr, dt);
      }
      lockCharacterHips(ch);
      return;                         // the mount pose owns the whole rig
    }

    /* ---- ASLEEP: the pose a bed has never had ----------------------------
       THE LIE THIS DELETES. city/propuse.js walks a body to the bedside,
       perches it on the mattress edge and rolls it flat — a genuinely good
       arc that ended in the WORST pose in the game: the standing rig, rolled
       90° about Z. That is byte-for-byte the KO pose physics.js puts on a
       corpse in the street. Straight legs, standing-idle arms, level chin,
       and not one millimetre of movement. Every bedroom contained a plank.

       WHERE THIS SITS IN THE CHAIN. A lying body OUTRANKS a seated one: the
       lie arc holds `sitting` a beat INTO the roll (propuse's `swing`), so
       for those frames both flags are live and the horizontal body must win
       or the chair solve would sink a sideways rig into the mattress. Like
       every full-rig state here it early-returns — a later branch that got a
       frame would fight this one and the body would jitter between two poses.

       WHAT COMPOSES AND WHAT DOESN'T. The group's 90° Z-roll stays propuse's
       (it owns placement, and CBZ.propLiePlace solves the mattress clearance
       off the same roll) — this pose never touches ch.group. Everything here
       is INSIDE the rig, which is also how the side/back choice is made:
       body.rotation.y spins the torso about its own feet→head axis, and since
       local +X is world-up under that roll, +y turns the chest toward the
       ceiling. A back sleeper is therefore the same placement, rolled from
       the inside — no second transform for propuse to fight.

       THE KNEES ARE SOLVED, NOT AUTHORED. A sleeper draws the heels back
       until the ankle returns under the line of the hip: the leg stops being
       a stick and becomes a shape. That is one equation on THIS rig's own
       segments — THIGH·sin(a) + SHIN·sin(a−k) = 0 → k = a + asin(THIGH/SHIN ·
       sin a) — so a long-femured adult folds deeper than a child does, and
       nobody ever has to retune a magic angle when the profile table changes.

       Everything is an absolute damp toward a target, so entering or leaving
       mid-blend can never accumulate (the grapple brace-pose lesson). */
    // The KO/knockdown crumple is the LAST layer in this function on purpose,
    // which means every early-returning pose above it silently outranks it.
    // For a chair that is harmless; for a BED it is not — somebody shot in
    // their sleep must fall out of the sleep pose, not keep breathing through
    // it. Two flags, checked here rather than in propuse, because the rig is
    // the only thing that knows a crumple is running.
    if (ch.lying && CBZ.CONFIG.CHAR_SLEEP_POSE !== false && !(ch.koT > 0) && !ch.koPose) {
      ch._ab = "lying"; ch._aa = "(body branch)";
      const L = ch.lying, sr = 9;
      const pf = ch.profile;
      const THIGH = Math.max(0.05, pf ? pf.legUp : LEG_UP);
      const SHIN = Math.max(0.05, pf ? pf.legLo : LEG_LO);
      // Per-actor, published by propuse (stable per BODY, so the same person
      // always sleeps the same way). Absent → a sensible middle sleeper.
      const back = !!L.back;
      const vary = (L.vary != null) ? L.vary : 0.5;
      const dv = vary - 0.5;                      // −0.5..+0.5, the variance knob
      // Near arm across the chest, or laid along the side. Left to the record
      // when it says; otherwise a back sleeper lets the arm lie and a side
      // sleeper hugs it in, which is what the sleep-posture literature and
      // every photograph of a bed agree on.
      const fold = (L.fold != null) ? !!L.fold : !back;

      // BREATHING. ~0.25 Hz, i.e. one breath per four seconds — the sleeping
      // rate, not the standing one. Amplitude is a fraction of THIS torso's
      // depth so a child's chest doesn't heave like a linebacker's. The phase
      // advances here rather than in propuse so the breath keeps running even
      // if whoever published the record never touches it again.
      L.phase = (L.phase || 0) + dt * BREATH_W;
      const br = Math.sin(L.phase);
      const brAmp = (pf ? pf.torsoD : 0.50) * 0.030;

      // A seat solve that was live a beat ago (the perch on the mattress edge)
      // is refunded here — this branch early-returns past the blend-out below.
      refundSeatSolve(ch, J, dt, sr);
      // …unless CBZ.moves is carrying the hips from the perch onto the pillow:
      // then the drop is ITS number for this frame (it pivots the transform
      // about the hip, so a damp here would let the hips sink or float)
      if (ch.postureSink != null && ch.model) { ch.model.position.y = ch.postureSink; ch._seatSunk = 1; }
      if (ch.typing) ch.typing = false;

      const roll = back ? LIE_ROLL_BACK : LIE_ROLL_SIDE;
      // `tight`: curled up small on his side (a body put in a car's trunk,
      // city/cartrunk.js): knees to the chest, chin down, arms round the shins
      const tight = !!L.tight && !back;
      const curl = tight ? 0.42 : (back ? 0.05 : 0.13) + dv * 0.05;      // spine curls over the knees
      ch.body.position.x = damp(ch.body.position.x, br * brAmp, sr, dt);   // chest RISE: +x is up under the roll
      ch.body.position.y = damp(ch.body.position.y, -0.02, sr, dt);
      ch.body.position.z = damp(ch.body.position.z, 0, sr, dt);
      ch.body.rotation.x = damp(ch.body.rotation.x, curl, sr, dt);
      ch.body.rotation.y = damp(ch.body.rotation.y, roll, sr, dt);
      ch.body.rotation.z = damp(ch.body.rotation.z, br * 0.012, sr, dt);

      // LEGS. The TOP leg is rl: unlike the mirrored arm sockets, legs keep
      // semantic right on local +X. Its knee draws up and falls forward
      // across the other; the bottom leg stays long against the mattress.
      const kneeFor = (a) => Math.max(0.10, Math.min(1.95,
        a + Math.asin(Math.max(-1, Math.min(1, (THIGH / SHIN) * Math.sin(a))))));
      const hipA = tight ? 1.18 : (back ? 0.22 : 0.44) + dv * 0.10;
      const aTop = hipA * (tight ? 1.12 : 1.25), aBot = hipA * (tight ? 0.98 : 0.78);
      const twist = back ? 0.22 : 0.05;            // a back sleeper's toes fall outward
      if (ch.parts.rl) {
        ch.parts.rl.rotation.x = damp(ch.parts.rl.rotation.x, -aTop, sr, dt);
        ch.parts.rl.rotation.y = damp(ch.parts.rl.rotation.y, twist, sr, dt);
        ch.parts.rl.rotation.z = damp(ch.parts.rl.rotation.z, -0.14, sr, dt);
        ch.parts.rl.position.z = damp(ch.parts.rl.position.z, 0, sr, dt);
        ch.parts.rl.scale.y = damp(ch.parts.rl.scale.y, 1, sr, dt);
      }
      if (ch.parts.ll) {
        ch.parts.ll.rotation.x = damp(ch.parts.ll.rotation.x, -aBot, sr, dt);
        ch.parts.ll.rotation.y = damp(ch.parts.ll.rotation.y, -twist, sr, dt);
        ch.parts.ll.rotation.z = damp(ch.parts.ll.rotation.z, 0.04, sr, dt);
        ch.parts.ll.position.z = damp(ch.parts.ll.position.z, 0, sr, dt);
        ch.parts.ll.scale.y = damp(ch.parts.ll.scale.y, 1, sr, dt);
      }
      setKnee(J.rl, kneeFor(aTop), sr);
      setKnee(J.ll, kneeFor(aBot), sr);

      // ARMS. The lower-side ra is rooted on local -X; positive Z carries it
      // out of the mattress and across the chest. The upper-side la is +X and
      // uses the opposite sign to relax inward. The old signs sent both arms
      // farther OUTBOARD and left a detached-looking hand above the sleeper.
      if (ch.parts.ra) {
        ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, (L.flat ? 0.02 : tight ? -1.05 : fold ? -0.46 : -0.14) + br * 0.020, sr, dt);
        ch.parts.ra.rotation.y = damp(ch.parts.ra.rotation.y, 0, sr, dt);
        ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, (fold ? 0.68 : 0.18) + dv * 0.06, sr, dt);
        ch.parts.ra.position.z = damp(ch.parts.ra.position.z, fold ? 0.05 : 0.02, sr, dt);
      }
      setElbow(J.ra, L.flat ? -0.06 : tight ? -1.55 : fold ? -1.10 : -0.40, sr);
      if (ch.parts.la) {
        ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, (L.flat ? 0.02 : tight ? -0.95 : -0.30) + br * 0.016, sr, dt);
        ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, 0, sr, dt);
        ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, -0.18 - dv * 0.05, sr, dt);
        ch.parts.la.position.z = damp(ch.parts.la.position.z, 0.04, sr, dt);
      }
      setElbow(J.la, L.flat ? -0.06 : tight ? -1.45 : -0.58, sr);        // (flat: on his back in a hospital bed, the arms beside him)

      // HEAD. Chin tucks toward the chest (the universal sleeping curl) and
      // the crown tips toward the mattress so the cheek actually meets the
      // pillow: +z on the neck maps the head's top toward local −X, which is
      // DOWN under the roll. A back sleeper is already face-up and only needs
      // a whisker of it.
      if (ch.neck) {
        ch.neck.rotation.x = damp(ch.neck.rotation.x, (tight ? 0.38 : 0.14) + br * 0.012, sr, dt);
        ch.neck.rotation.z = damp(ch.neck.rotation.z, (back ? 0.06 : 0.20) + dv * 0.05, sr, dt);
      }
      // Publish what we wrote, exactly as slidePose/pronePose do: the KO and
      // death blends read these RELATIVELY, so a parked lean would bias a body
      // that dies in its sleep, and the neck has no locomotion owner at all.
      ch.bob = ch.body.position.y; ch.lean = ch.body.rotation.x; ch.sway = ch.body.rotation.z;
      ch._stanceNk = 1;
      lockCharacterHips(ch);
      return;   // the sleep pose owns the whole rig
    }

    /* ---- ONE KNEE DOWN (CBZ.moves.kneel) ----------------------------------
       The medic over a body, a man tying a lace, anyone tending something on
       the floor: the left knee on the ground with the shin laid back along
       it, the right foot planted ahead, hips at knee height. The angles are
       solved from THIS rig's segments by CBZ.moves.kneelLegs (the sequencer
       tracks the same hip), and written EXACTLY at the blend CBZ.moves
       publishes (`kneelB`, 0 standing .. 1 down), so going down and coming up
       are the sequencer's 0.6 s / 0.5 s curves, not a damp's guess. The arms
       are whatever held pose the caller set (`tend` by default reads as
       working hands); with none, the forearms rest over the forward knee. */
    if (ch.kneelB > 0 && !ch.sitting && !ch.lying && CBZ.moves && CBZ.moves.kneelLegs) {
      ch._ab = "kneeling"; ch._aa = "(body branch)";
      const kb = Math.min(1, ch.kneelB), sr = 14;
      const KL = CBZ.moves.kneelLegs(ch, ch._kneelSol || (ch._kneelSol = {}));
      const jolt = CBZ.meleePoses ? CBZ.meleePoses.still(ch, dt) : null;
      if (ch.model) { ch.model.position.y = ch.postureSink != null ? ch.postureSink : KL.sink * kb; ch._seatSunk = 1; }
      ch.body.position.y = damp(ch.body.position.y, 0, sr, dt);
      ch.body.rotation.x = 0.16 * kb;
      ch.body.rotation.z = damp(ch.body.rotation.z, 0, sr, dt);
      ch.body.rotation.y = damp(ch.body.rotation.y, 0, sr, dt);
      /* HIS TOES ARE TUCKED UNDER HIM, AND HIS FEET ARE PUT, NOT DRAGGED. The shin
         was laid flat on the floor with the foot hanging from its end: sixteen
         centimetres of boot in the ground. And both legs were folded in step with
         the blend, whatever that did to the feet: they ploughed through the floor
         on the way down and up. The hips are where the sequencer has them, and each
         leg is solved from there to where its ankle belongs: the front one a sole
         above the ground with the shin upright, the back one a boot's length (he is
         up on his toes there). */
      let kl = KL.kk * kb, kr = KL.kf * kb, al = KL.ak * kb, ar = KL.af * kb;
      const gg = CBZ.gait && CBZ.gait.geo ? CBZ.gait.geo(ch) : null;
      if (gg) {
        const T = gg.T, S = gg.S, hipH = (KL.hipStand + (ch.postureSink != null ? ch.postureSink : KL.sink * kb)) / gg.s + ch.body.position.y;
        if (KL.of !== gg) {
          // where the two ankles are once he is down (model units: ahead of the hip, over the ground)
          const h0 = (KL.hipStand + KL.sink) / gg.s, fl = (gg.foot.userData.flex || [-0.35, 0.7])[0], aF = Math.acos(Math.max(-0.6, Math.min(1, (h0 - gg.ha - S * Math.cos(0.06)) / T)));
          let q = 1.9, y = gg.ha;
          for (let i = 0; i < 5; i++) { const p = Math.min(1.9, q + fl); y = (gg.tf + 0.13 * gg.D) * Math.sin(p) + gg.ha * Math.cos(p); q = Math.acos(Math.max(-0.8, Math.min(1, (h0 - T * Math.cos(KL.ak) - y) / S))); }
          KL.toe = y; KL.ky = h0 - T * Math.cos(KL.ak); KL.xb = T * Math.sin(KL.ak) - S * Math.sin(q); KL.xf = T * Math.sin(aF) - S * Math.sin(0.06); KL.of = gg;
        }
        // the back foot goes first, then the front one, each through the air; a foot not yet asked stands where it stood
        const ez = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, eb = ez(kb / 0.58), ef = ez((kb - 0.36) / 0.64);
        const leg = (x, y) => { const dy = hipH - y, D = Math.min(0.9995 * (T + S), Math.sqrt(x * x + dy * dy)); KL.k = Math.acos(Math.max(-0.9, Math.min(1, (D * D - T * T - S * S) / (2 * T * S)))); KL.a = Math.atan2(x, dy) + Math.atan2(S * Math.sin(KL.k), T + S * Math.cos(KL.k)); };
        // (a shin that leans further over its foot than the ankle gives has him up on the toe, and the toe stays where it is)
        // (`tip` 1: the way ends up on the toe, the kneeling foot's does. Sent ahead by the length of its shoe as well, it lifted the knee fifteen centimetres off the floor)
        const give = -(gg.foot.userData.flex || [-0.35, 0.7])[0];
        const put = (x, y, tip) => {
          leg(x, y);
          for (let i = 0; i < 3; i++) { const p = Math.min(1.9, KL.k - KL.a - give), h = (gg.tf + 0.13 * gg.D * Math.max(0, Math.min(1, (p - 0.5) / 0.8))) * Math.sin(p) + gg.ha * Math.cos(p);      // (upright on its tip a shoe is longer than up to the ball)
            if (p <= 0 || (!i && h <= y)) return y; leg(x + (y > h ? 0 : (1 - tip) * Math.min(1, (h - y) / 0.06) * (gg.tf * (1 - Math.cos(p)) + gg.ha * Math.sin(p))), Math.max(y, h)); KL.y = Math.max(y, h); }
          return KL.y;
        };
        const yb = put(KL.xb * eb, gg.ha + (KL.toe - gg.ha) * eb + 0.20 * Math.sin(Math.PI * eb), eb); al = KL.a; kl = KL.k;
        // lower than that (behind something): the knee stays on the ground and the hips go back over the heel
        let back = 0;
        const both = Math.min(1, +ch.kneelBoth || 0);
        if (both < 0.5 && hipH - T * Math.cos(al) < KL.ky) {
          const q = Math.acos(Math.max(-1, Math.min(1, (KL.ky - yb) / S)));
          al = Math.acos(Math.max(-0.2, Math.min(1, (hipH - KL.ky) / T))); kl = al + q;
          back = Math.max(0, T * Math.sin(al) - S * Math.sin(q) - KL.xb * eb);
        }
        if (ch.model && (back > 0 || KL.back > 0)) ch.model.position.z = -back * gg.s;
        KL.back = back;
        // (the front foot comes in half of that way: a boot's shaft does not give enough to stay flat out there)
        const xf = KL.xf * ef + 0.5 * back, yf = gg.ha + 0.18 * Math.sin(Math.PI * ef) + 0.05 * Math.sin(Math.PI * Math.min(1, back / 0.36));
        // (on both knees: that foot goes back beside the other one)
        put(xf + (KL.xb * ef - xf) * both, yf + (KL.toe - gg.ha) * ef * both + (0.18 * Math.sin(Math.PI * ef) - (yf - gg.ha)) * both + 0.10 * Math.sin(Math.PI * both), ef * both);
        ar = KL.a; kr = KL.k;
      }
      if (ch.parts.ll) { ch.parts.ll.rotation.x = -al; ch.parts.ll.rotation.z = 0.04 * kb; ch.parts.ll.rotation.y = 0; ch.parts.ll.scale.y = 1; }
      if (ch.parts.rl) { ch.parts.rl.rotation.x = -ar; ch.parts.rl.rotation.z = -0.05 * kb; ch.parts.rl.rotation.y = 0; ch.parts.rl.scale.y = 1; }
      if (J.ll) { J.ll.rotation.x = kl; J.ll.rotation.y = 0; J.ll.rotation.z = 0; J.ll.scale.y = 1; }
      if (J.rl) { J.rl.rotation.x = kr; J.rl.rotation.y = 0; J.rl.rotation.z = 0; J.rl.scale.y = 1; }
      const heldArms = ch.pose && CBZ.charPoses && CBZ.charPoses[ch.pose];
      if (heldArms) heldArms(ch, dt);
      else {
        if (ch.parts.la) { ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, -0.55, sr, dt); ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, 0.14, sr, dt); }
        if (ch.parts.ra) { ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, -0.55, sr, dt); ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, -0.14, sr, dt); }
        setElbow(J.la, -0.95, sr); setElbow(J.ra, -0.95, sr);
      }
      if (ch.neck) { ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.14 * kb, sr, dt); ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, sr, dt); }
      ch.bob = ch.body.position.y; ch.lean = ch.body.rotation.x; ch.sway = ch.body.rotation.z;
      if (CBZ.soldier) CBZ.soldier.kneel(ch, dt, J, kb, jolt);       // a man with a gun on that knee, a man hit on it (entities/soldier.js)
      ch._stanceNk = 1;
      lockCharacterHips(ch);
      return;   // the kneel owns the whole rig
    }

    // ---- SEATED (office-jobs): full-rig pose that OWNS the body ----
    if (ch.sitting) {
      ch._ab = "sitting"; ch._aa = "(body branch)";
      const sr = 12;
      // CHAIR-SIT V2 (owner: plane passengers "sit like their feet are on the
      // seat instead of their feet on the ground"). Root cause is the ANCHOR
      // convention meeting a pose that can't reach: aircraft seat anchors sit
      // ON the cushion top while this legacy pose keeps the feet at the rig's
      // root plane — so the whole folded body squatted on top of the cushion.
      // The hip pivots are authored at a FIXED height above the root (legs are
      // children of the model), so no leg angle alone can ever push the feet
      // below the root plane: feet-on-the-floor REQUIRES sinking the model.
      // Seats that DECLARE their geometry (ch.seatRef = { cushion, floorBelow },
      // world units — aircraft seat records carry it; benches/desks/car
      // interiors don't and keep the legacy fake byte-identical) get the real
      // solve: sink the model so the butt lands ON the cushion, then close a
      // hip/knee chain so the soles land ON the floor. Two closed forms: shin
      // tucked back under the knee for normal chairs (airliner rows, ~90-110°
      // knee), legs stretched forward with knees above the hips for low
      // loungers (the private-jet recliners) where a tuck would demand an
      // anatomically absurd fold.
      /* A SEAT THAT DECLARED NOTHING still gets the real solve. The legacy
         fake (below, kept only for a missing CBZ.moves) dropped the BODY 0.6
         into the chair and left the legs hanging from the standing hip line:
         the pelvis drew 42 cm under the tops of its own thighs. Undeclared
         seats now sit the hips at the height the fake put them (the torso
         lands where every legacy anchor expects it) on a synthesized cushion,
         and the shared leg solve folds the legs to the floor from there. */
      const v2 = !CBZ.CONFIG || CBZ.CONFIG.CHAR_SEAT_POSE_V2 !== false;
      let ref = ch.seatRef && v2 ? ch.seatRef : null;
      if (!ref && v2) {
        const hs0 = (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.70;
        const L = ch._legacySeat || (ch._legacySeat = { cushion: 0, floorBelow: 0, kind: null, legacy: true });
        L.cushion = Math.max(0.05, (hipYOf(ch) - 0.6) * hs0 - 0.10 * hs0);
        ref = L;
      }
      if (ref && ch.model && CBZ.moves && CBZ.moves.seatLegs) {
        const pf = ch.profile;
        const post = (CBZ.CONFIG.CHAR_SEAT_POSTURE !== false && CBZ.charSeatPosture)
          ? CBZ.charSeatPosture(ref.kind) : null;
        /* THE LEG SOLVE IS SHARED (entities/moves_posture.js CBZ.moves.seatLegs):
           the hip pivot over the cushion (a whisker less than the thigh's
           half-thickness, so the thigh presses in — never a hover), the model
           sink that puts it there, the thigh/knee/shin that land the sole on
           the floor or the rail. The posture sequencer asks the SAME function
           where the hips and feet end before this branch has ever run, so the
           hip it tracks while a body sits down is the hip drawn here. */
        const SL = CBZ.moves.seatLegs(ch, ref, post, ch._seatSol || (ch._seatSol = {}));
        const hipF = SL.hipF;
        /* A TRANSITION, NOT A DAMP. While CBZ.moves is lowering or raising the
           body it publishes the fold (`seatBlend`, 0 standing .. 1 seated) and
           the hip drop (`postureSink`) it chose for this frame; both are
           written here exactly, because a damp toward the end pose is what
           made the old arc's hips arrive late and pop. Held seats (no blend)
           keep the damped approach, whose target is the same end pose. */
        // An attached car passenger is already inside the cabin. A standing
        // root here starts a head above the roof. Boarding and exit still
        // publish their own continuous fold before/after attachment.
        const blend = ch.seatBlend != null ? Math.max(0, Math.min(1, ch.seatBlend)) : ref.carSeat ? 1 : null;
        if (ch.postureSink != null) ch.model.position.y = ch.postureSink;
        else if (blend != null) ch.model.position.y = SL.sink * blend;
        else ch.model.position.y = damp(ch.model.position.y, SL.sink, sr, dt);
        ch._seatSunk = 1;

        /* ---- POSTURE FOLLOWS THE SEAT (CHAR_SEAT_POSTURE) ---------------
           A sofa, a throne, a bar stool and an office chair used to produce
           the IDENTICAL upright pose — the same body, four times, in four
           rooms that were supposed to feel different. Nothing lounged, and
           the deep soft couch a furnisher spent geometry on read exactly like
           a desk chair with the desk deleted.

           The seat already knows what it is: every registration site passes a
           `kind`, propuse.js's SEAT_H keys its cushion heights on it, and
           CBZ.propSeatRef now carries it through to seatRef.kind. So this is
           not new data — it is data that was being thrown away one function
           short of the pose that needed it. CBZ.charSeatPosture (one table,
           declared above, also read by propUseAudit) maps it to a family.

           A kind we don't recognise, a seat that declared none, and every
           anchor npclife's attach() builds (aircraft cabins, arena bowls)
           resolve to null and take the branch below UNCHANGED — the defaults
           here are the exact literals this solve has always used, so the
           airliner row, the desk worker and the typing loop are untouched.
           (`post` is resolved above, before the shared leg solve.) */
        // Per-seat variance, deterministic from the anchor's own coordinates
        // (propSeatRef hashes them) — a row of five sofa-sitters must not read
        // as one body stamped five times. Zero unless a posture claimed the
        // seat, so the default pose stays bit-for-bit what it was.
        const sv = (post && ref.vary != null) ? (ref.vary - 0.5) : 0;
        let leanX = 0.1, sitY = -0.06, slideZ = 0, yawY = 0;
        let armX = -0.34, armZ = 0.12, elb = -0.72, neckX = 0.04;
        if (post === "lounge") {
          // You do not SIT on a couch, you fall back into one: the shoulders
          // pitch ~14° behind the hips, the pelvis slides forward off the
          // backrest by a quarter of its own depth (derived, so a child
          // slouches a child's distance), and the forearms go out to where an
          // armrest is — wider and straighter than hands-on-thighs.
          leanX = -0.24 + sv * 0.06;
          sitY = -0.09;
          slideZ = (pf ? pf.pelvisD : 0.48) * 0.25 * SL.hs;
          armX = -0.20; armZ = 0.30 + sv * 0.05; elb = -0.95;
          neckX = -0.06;                       // head back against the rest
        } else if (post === "throne") {
          // The opposite reading of the same soft chair: a boss chair is worn,
          // not rested in. Spine vertical, both hands claiming the armrests.
          leanX = 0.01 + sv * 0.03;
          armX = -0.30; armZ = 0.34 + sv * 0.04; elb = -1.05;
          neckX = -0.02;
        } else if (post === "stool") {
          // Nothing to lean on, so the spine holds itself up and the forearms
          // find the counter. FEET FIND THE RAIL: a stool that a body's shins
          // cannot reach the floor from is not a body dangling in the air —
          // every counter stool in the world carries a footrail, and the
          // standard one sits at ~40% of the stool's own height. Shortening
          // the hip→sole drop by that much is the whole fix, and it falls out
          // of the declared cushion instead of a new number (the 0.42 lives
          // in CBZ.moves.seatLegs with the rest of the leg solve).
          leanX = 0.06 + sv * 0.04;
          armX = -0.44; armZ = 0.10; elb = -0.90;
        } else if (post === "bench") {
          // A bench is a plank: people perch forward on it and put their
          // elbows toward their knees, which is the difference between
          // waiting and sitting.
          leanX = 0.22 + sv * 0.05;
          armX = -0.52; armZ = 0.16; elb = -1.15;
          neckX = 0.10;
        } else if (post === "bunk") {
          /* THE BOTTOM-BUNK DUCK. A bench-sitter can straighten up whenever he
             likes; a man on a bottom bunk cannot, and every photograph of one
             shows the same body — spine pitched forward, forearms on the
             thighs, head down.

             The lean is SOLVED, not styled, whenever the seat declares what is
             overhead (`ref.ceiling`, the underside of the rack above, in world
             units — world/cellblock.js publishes it as bunk.rackUnder). Pitch
             the hips→crown segment forward by `lean` and the crown drops to
             crown x cos(lean), so the angle that just fits under a ceiling is
             acos(available / crown). Doing it from the body's OWN metric is
             the whole point: a taller inmate ducks further, a child does not
             duck at all, and neither of them has steel through his skull.

             It cannot pay for everything — beyond ~0.62 rad a man is not
             ducking, he is folded over his own knees, which photographs worse
             than the clipping did. Geometry owns the rest of the gap, which is
             why the rack in cellblock.js moved up as well. */
          leanX = 0.34 + sv * 0.05;
          sitY = -0.07;
          armX = -0.58; armZ = 0.13; elb = -1.18;
          neckX = 0.16;                        // looking at the floor, not the wall
          if (ref.ceiling > 0) {
            const met = ch.group && ch.group.userData && ch.group.userData.characterMetric;
            // crown INCLUDING hair — the same +0.15 CBZ.charHeadY hangs
            // nametags on, because the box that clips is the hair box.
            const stand = (met && met.height > 0) ? met.height + 0.15 : 1.97;
            // Crown above the SEATED hip line. Deliberately not
            // (stand - hipYOf x hs): that is the standing hip pivot, and the
            // seat solve has already moved the body onto the cushion — using
            // it measured a 1.30 m torso on a rig whose head actually rides
            // 1.07 m over its own seated hips, and the pose folded a man in
            // half to clear a rack he was 12 cm under.
            const crown = Math.max(0.40, stand - hipF);
            const avail = ref.ceiling - 0.03 - hipF;     // hips → steel, 3 cm of daylight
            const duck = Math.acos(Math.max(0.60, Math.min(1, avail / crown)));
            if (duck > leanX) {
              leanX = Math.min(0.62, duck);
              neckX = 0.16 + (leanX - 0.34) * 0.5;       // the head follows the spine down
            }
          }
        } else if (post === "bunkback" || post === "bunkbrace") {
          /* THE TWO RELAXED READS OF THE SAME MATTRESS.

             `bunkback` is a man sat INTO his bed: hips well down the
             mattress, shoulders on the wall the pillow is under, legs run out
             along the bed instead of hanging off it. `bunkbrace` keeps the
             feet on the concrete but throws the weight back onto straight
             arms planted behind the hips.

             Both lean BACKWARD, which is the whole difference the owner
             asked for — and backward is not a free direction under a steel
             rack, so the duck solve below still runs, only mirrored: the
             crown drops by crown x cos(lean) whichever way the spine goes. */
          const backward = true;
          sitY = post === "bunkback" ? -0.10 : -0.06;
          if (post === "bunkback") {
            leanX = -0.30 + sv * 0.05;
            // arms loose at the sides, forearms fallen into the lap — a
            // relaxed man's elbows stay IN, they do not fly out like a chair
            // with armrests he does not have
            armX = -0.20; armZ = 0.11; elb = -0.78;
            neckX = -0.04;                     // head back, eyes on the ceiling
          } else {
            leanX = -0.22 + sv * 0.05;
            // hands planted on the mattress BEHIND the hips: the arm swings
            // back past the shoulder and the elbow goes nearly straight,
            // which is the silhouette that says "propped up", not "reaching".
            armX = 0.62; armZ = 0.20; elb = -0.10;
            neckX = 0.02;
          }
          if (ref.ceiling > 0) {
            const met = ch.group && ch.group.userData && ch.group.userData.characterMetric;
            const stand = (met && met.height > 0) ? met.height + 0.15 : 1.97;
            const crown = Math.max(0.40, stand - hipF);
            const avail = ref.ceiling - 0.03 - hipF;
            const duck = Math.acos(Math.max(0.60, Math.min(1, avail / crown)));
            if (duck > Math.abs(leanX)) leanX = (backward ? -1 : 1) * Math.min(0.62, duck);
          }
        } else if (post === "drive") {
          // BEHIND A WHEEL. A car seat's backrest is close to vertical, so the
          // spine barely leans; what makes a driver a driver is above the
          // shoulders and in front of the chest — the head stays UP on the
          // road (negative neck pitch, unlike every other seat here, which
          // looks down at a table) and both forearms leave the lap and go OUT
          // and FORWARD to a rim about a shoulder-width ahead. `sv` is
          // deliberately unspent on the torso: a driver with per-seat yaw
          // variance reads as distracted, not as variety.
          leanX = 0.08;
          sitY = -0.05;
          armX = -0.66; armZ = 0.20; elb = -0.80;
          neckX = -0.03;
        }
        if (post) yawY = sv * 0.10;            // a hair of torso yaw, per seat
        ch.model.position.z = damp(ch.model.position.z, slideZ, sr, dt);
        // THE LEGS (CBZ.moves.seatLegs, above): a chair is read by its THIGH
        // line — near level (1.38 rad), the shin lengthened only as far as the
        // floor needs (tall benches/stools dangle; the stool's feet find the
        // rail); a low lounger puts the knees over the hips; a "bunkback" runs
        // the legs down the mattress; a driver reaches for the pedals.
        const th = SL.th, fold = SL.fold, shinScale = SL.shinScale;
        const leanT = leanX + (ch.seatLean || 0);        // + the push of getting up (CBZ.moves)
        if (blend != null) {
          // mid-transition: exactly the fold the sequencer is at (its hip curve
          // and foot plant are computed from these same angles)
          const shinB = CBZ.moves.shinAt ? CBZ.moves.shinAt(SL, blend) : 1 + (shinScale - 1) * blend;
          ch.body.position.y = sitY * blend;
          ch.body.rotation.x = leanX * blend + (ch.seatLean || 0);
          ch.body.rotation.z = damp(ch.body.rotation.z, 0, sr, dt);
          ch.body.rotation.y = damp(ch.body.rotation.y, yawY * blend, sr, dt);
          for (let li = 0; li < 2; li++) {
            const k = LEG_KEYS[li], P = ch.parts[k];
            if (P) { P.rotation.x = -th * blend; P.rotation.z = (k === "ll" ? 0.06 : -0.06) * blend; P.rotation.y = 0; P.scale.y = 1; }
            const Jk = J[k];
            if (Jk) { Jk.rotation.x = Math.max(0, (fold + (k === "ll" ? 0.03 : 0)) * blend); Jk.rotation.y = 0; Jk.rotation.z = 0; Jk.scale.y = shinB; }
          }
        } else {
          ch.body.position.y = damp(ch.body.position.y, sitY, sr, dt);  // small settle, torso stays stacked on the pelvis
          ch.body.rotation.x = damp(ch.body.rotation.x, leanT, sr, dt);
          ch.body.rotation.z = damp(ch.body.rotation.z, 0, sr, dt);
          ch.body.rotation.y = damp(ch.body.rotation.y, yawY, sr, dt);
          if (ch.parts.ll) { ch.parts.ll.rotation.x = damp(ch.parts.ll.rotation.x, -th, sr, dt); ch.parts.ll.rotation.z = damp(ch.parts.ll.rotation.z, 0.06, sr, dt); ch.parts.ll.rotation.y = damp(ch.parts.ll.rotation.y, 0, sr, dt); ch.parts.ll.scale.y = damp(ch.parts.ll.scale.y, 1, sr, dt); }
          if (ch.parts.rl) { ch.parts.rl.rotation.x = damp(ch.parts.rl.rotation.x, -th, sr, dt); ch.parts.rl.rotation.z = damp(ch.parts.rl.rotation.z, -0.06, sr, dt); ch.parts.rl.rotation.y = damp(ch.parts.rl.rotation.y, 0, sr, dt); ch.parts.rl.scale.y = damp(ch.parts.rl.scale.y, 1, sr, dt); }
          setKnee(J.ll, fold + 0.03, sr); setKnee(J.rl, fold, sr);       // hair of asymmetry so rows don't read cloned
          if (J.ll) J.ll.scale.y = damp(J.ll.scale.y, shinScale, sr, dt);
          if (J.rl) J.rl.scale.y = damp(J.rl.scale.y, shinScale, sr, dt);
        }
        ch._seatShinScaled = !!((J.ll && Math.abs(J.ll.scale.y - 1) > 0.001) ||
          (J.rl && Math.abs(J.rl.scale.y - 1) > 0.001));
        // forearms rest on the thighs/armrests (same relaxed carry as legacy;
        // armX/armZ/elb are the untouched literals unless a posture claimed
        // this seat — an armrest pushes them out and straightens the elbow,
        // a bench pulls them in over the knees).
        // STEERING. `ch.driveSteer` (-1 hard left .. +1 hard right) is written
        // by whoever owns the wheel; it modulates the two ABSOLUTE arm targets
        // in opposite directions — one hand climbs the rim while the other
        // drops — exactly the way ch.typing modulates the desk pose. Because
        // every write below is still a damp toward an absolute value, entering
        // or leaving the seat mid-turn can never accumulate. Zero for every
        // posture that is not "drive", so those are byte-identical.
        const stw = (post === "drive" && ch.driveSteer)
          ? Math.max(-1, Math.min(1, +ch.driveSteer || 0)) : 0;
        if (ch.parts.la) { ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, armX - stw * 0.18, sr, dt); ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, armZ + (ch.armWear || 0) + stw * 0.10, sr, dt); ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, 0, sr, dt); ch.parts.la.position.z = damp(ch.parts.la.position.z, SEAT_PROTRACT, sr, dt); }
        if (ch.parts.ra) { ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, armX + stw * 0.18, sr, dt); ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, -armZ - (ch.armWear || 0) + stw * 0.10, sr, dt); ch.parts.ra.rotation.y = damp(ch.parts.ra.rotation.y, 0, sr, dt); ch.parts.ra.position.z = damp(ch.parts.ra.position.z, SEAT_PROTRACT, sr, dt); }
        setElbow(J.la, elb - stw * 0.10, sr); setElbow(J.ra, elb + stw * 0.10, sr);
        if (ch.neck) { ch.neck.rotation.x = damp(ch.neck.rotation.x, neckX, sr, dt); ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, sr, dt); }
        const sat = ch.sitPose && CBZ.charPoses && CBZ.charPoses[ch.sitPose]; if (sat) sat(ch, dt);        // (what he does with his hands sitting there: city/supper.js)
        lockCharacterHips(ch);
        return;   // seated pose owns the whole rig
      }
      ch.body.position.y = damp(ch.body.position.y, -0.6, sr, dt);     // hips drop into the chair
      ch.body.rotation.x = damp(ch.body.rotation.x, 0.14, sr, dt);     // slight working lean
      ch.body.rotation.z = damp(ch.body.rotation.z, 0, sr, dt);
      ch.body.rotation.y = damp(ch.body.rotation.y, 0, sr, dt);
      // thighs fold forward, shins hang to the floor (real knees now)
      if (ch.parts.ll) { ch.parts.ll.rotation.x = damp(ch.parts.ll.rotation.x, -1.3, sr, dt); ch.parts.ll.rotation.z = damp(ch.parts.ll.rotation.z, 0.06, sr, dt); ch.parts.ll.rotation.y = damp(ch.parts.ll.rotation.y, 0, sr, dt); ch.parts.ll.scale.y = damp(ch.parts.ll.scale.y, 1, sr, dt); }
      if (ch.parts.rl) { ch.parts.rl.rotation.x = damp(ch.parts.rl.rotation.x, -1.3, sr, dt); ch.parts.rl.rotation.z = damp(ch.parts.rl.rotation.z, -0.06, sr, dt); ch.parts.rl.rotation.y = damp(ch.parts.rl.rotation.y, 0, sr, dt); ch.parts.rl.scale.y = damp(ch.parts.rl.scale.y, 1, sr, dt); }
      setKnee(J.ll, 1.42, sr); setKnee(J.rl, 1.38, sr);
      if (J.ll) J.ll.scale.y = damp(J.ll.scale.y, 1, sr, dt);
      if (J.rl) J.rl.scale.y = damp(J.rl.scale.y, 1, sr, dt);
      ch._seatShinScaled = !!((J.ll && Math.abs(J.ll.scale.y - 1) > 0.001) ||
        (J.rl && Math.abs(J.rl.scale.y - 1) > 0.001));
      // forearms rest toward the desktop — and a WORKING seat (ch.typing, set
      // only by the desk-sit paths) actually TYPES: a small alternating
      // forearm tap + a touch more head-down focus. Pure target modulation:
      // every write stays a damp toward an absolute pose, so entering/leaving
      // the loop can never accumulate (the grapple brace-pose lesson).
      const tw = ch.typing ? Math.sin(ch.breath * 9) * 0.055 : 0;
      if (ch.parts.la) { ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, -0.34 + tw, sr, dt); ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, 0.12, sr, dt); ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, 0, sr, dt); ch.parts.la.position.z = damp(ch.parts.la.position.z, SEAT_PROTRACT, sr, dt); }
      if (ch.parts.ra) { ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, -0.34 - tw, sr, dt); ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, -0.12, sr, dt); ch.parts.ra.rotation.y = damp(ch.parts.ra.rotation.y, 0, sr, dt); ch.parts.ra.position.z = damp(ch.parts.ra.position.z, SEAT_PROTRACT, sr, dt); }
      setElbow(J.la, -0.72 - tw, sr); setElbow(J.ra, -0.72 + tw, sr);
      if (ch.neck) { ch.neck.rotation.x = damp(ch.neck.rotation.x, ch.typing ? 0.11 : 0.04, sr, dt); ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, sr, dt); }
      lockCharacterHips(ch);
      return;   // seated pose owns the whole rig
    }
    // seat-sink blend-out: the V2 chair sit above owns model.position.y/z while
    // seated and nothing else ever writes those channels — recover them here (a
    // few frames of damp) the moment the actor stands, so a vacated seat can't
    // leave a rig walking around sunk into the ground. Armed only by the V2
    // sit; every other rig skips at one falsy check inside the helper.
    refundSeatSolve(ch, J, dt, 10);
    if (ch.typing) ch.typing = false;   // typing exists only while seated (stale-flag guard)

    // ---- OBSTACLE TRAVERSAL (systems/physics.js) -------------------------
    // The physics owner supplies only {kind, style, t}: this canonical animator
    // turns that one shared state into the pose for the player AND every full-rig
    // NPC. The world trajectory already puts the root over the obstacle; these
    // writes make the body explain HOW it got there — hands find the top, elbows
    // load, hips follow, and the legs either scissor over or tuck through.
    //
    // Every target is absolute and this branch owns the full rig, like seated /
    // slide / prone. That makes interruption safe and prevents a vault pose from
    // accumulating onto the next walk cycle.
    if (ch.traversePose) {
      ch._ab = "traverse (vault/climb)"; ch._aa = "(body branch)";
      const tp = ch.traversePose;
      const u = clamp01(tp.t || 0);
      // how much each hand is ON the obstacle this frame (traversePlants)
      const plantW = _plantW; plantW.l = 0; plantW.r = 0;
      let travPivotY = 0;              // the spin's hip pivot (model.position.y before any drop)
      const air = Math.sin(Math.PI * u);
      const sr = 18;
      _abSr = sr;
      ch.body.position.z = damp(ch.body.position.z, 0, sr, dt);
      ch.body.rotation.y = damp(ch.body.rotation.y, 0, sr, dt);

      if (tp.kind === "through") {
        /* ---- THREADING AN APERTURE (physics.js kind "through") -------------
           The trajectory has already pinned the root inside the hole. What the
           pose has to explain is that the body CHOSE a shape small enough to
           fit — because that is the whole difference between this and a vault,
           and the reason the owner could see that the old move was wrong: a
           man does not go through a window in the shape he walks in.

           Two silhouettes, and they are not the same move at two sizes:

           "dive"  arms spear FORWARD, chest pitches down toward horizontal,
                   legs trail and snap through last. Superman through the
                   frame. The pitch is the pose — everything else follows it.
           "step"  upright but compressed: one thigh drives high to clear the
                   sill, the head ducks under the header, a hand rides the
                   frame for balance. A tall doorway with a knee-high lip.

           Beats: 0..0.24 gather (the commitment), 0.24..0.72 pass (the shape
           is held — this is the stretch physics has pinned to the aperture, so
           it must not be animating through it), 0.72..1 emerge and reach for
           the floor. */
        const dive = tp.gapStyle !== "step";
        const gather = smoother01(u / 0.24);
        const emerge = smoother01((u - 0.68) / 0.32);
        // held through the middle: full commitment, then unwound on the way out
        const shape = Math.max(0, gather - emerge);
        /* ---- THE POSE HAS TO AGREE WITH THE ARITHMETIC ---------------------
           physics.js checked this hole against a HORIZONTAL body: 0.58 m tall,
           its bottom at the sill line. If the animator only pitches `ch.body`
           (the torso, hinged at the hips) then the legs stay standing, the rig
           is still 1.82 m tall, and the drawn body goes straight through the
           header the fit check just proved it cleared. A jackknifed torso over
           vertical legs is not a dive.

           So the DIVE lays the whole rig down, and it needs the same pivot
           trick the landing roll needs and for the same reason: `model`'s
           origin is at the FEET, so pitching it alone swings the head through
           the floor. Rotating about a point P is R plus the translation
           P - R*P; carrying one extra -P puts the body's own centre line ON
           the root instead of above it, which is what makes "the root is at
           passY" and "the body's envelope starts at passY" the same statement.
           `lay` is offset so the envelope sits just inside the 0.58 m the
           aperture was measured against, not straddling it. */
        if (dive) {
          const theta = 1.45 * shape;                 // ~83 deg: committed, not quite flat
          const h = Math.max(0.55, ((ch.metric && ch.metric.height) || 1.82) * 0.50);
          // The envelope physics.js actually measured this hole against, not a
          // second copy of the number (tp.passH; see its note in physics.js).
          const lay = (tp.passH || 0.58) * 0.5;       // centre the envelope over the sill
          if (ch.model) {
            ch.model.rotation.x = theta;
            ch.model.rotation.y = 0;
            ch.model.rotation.z = 0.10 * shape;
            if (!ch._seatSunk) {
              ch.model.position.y = -h * Math.cos(theta) + lay * shape;
              ch.model.position.z = -h * Math.sin(theta);
            }
          }
          // The torso adds only the last few degrees on top of the lay-out —
          // a chest lifted slightly against the dive line, which is what a
          // person actually does to see the landing.
          ch.body.position.y = damp(ch.body.position.y, -0.06 * shape, sr, dt);
          ch.body.rotation.x = damp(ch.body.rotation.x, -0.22 * shape + 0.18 * emerge, sr, dt);
          ch.body.rotation.z = damp(ch.body.rotation.z, 0.06 * shape, sr, dt);
          // Both arms spear cleanly ahead past the ears (+Z outward on la, -Z on ra)
          limbTo(ch.parts.la, -0.30 - 2.30 * shape, -0.06, 0.08 + 0.06 * shape, 0.16 * shape);
          limbTo(ch.parts.ra, -0.30 - 2.30 * shape, 0.06, -0.08 - 0.06 * shape, 0.16 * shape);
          setElbow(J.la, -0.10 - 0.10 * shape, sr);
          setElbow(J.ra, -0.10 - 0.10 * shape, sr);
          // Legs trail straight behind, then whip through as the hips clear.
          const trail = Math.max(0, shape - emerge * 0.4);
          const snap = smoother01((u - 0.74) / 0.26);
          limbTo(ch.parts.ll, 0.60 * trail - 1.30 * snap, 0, 0.07, 0);
          limbTo(ch.parts.rl, 0.52 * trail - 1.10 * snap, 0, -0.07, 0);
          setKnee(J.ll, 0.16 + 0.34 * trail + 1.05 * snap, sr);
          setKnee(J.rl, 0.20 + 0.42 * trail + 0.88 * snap, sr);
          if (ch.neck) {
            // Chin tucks going in (protect the head, see the landing), lifts on
            // the way out to find the floor.
            ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.30 * shape - 0.46 * emerge, sr, dt);
            ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, sr, dt);
          }
        } else {
          /* AND A STEP HAS TO ACTUALLY DUCK. physics.js measured this opening
             against height * 0.78 (1.42 m on an adult), so the rig has to lose
             ~0.40 m of stature or the drawn head is inside the lintel — the
             same disagreement the dive above has to avoid, in the upright
             case. Folding the knees does NOT do it in this rig: the legs hang
             off `model` and the hip socket never moves, so bending them
             changes the silhouette without lowering the head by a millimetre.
             ch.body.position.y is the only channel that shortens the body,
             which is why the number here is large and the leg drive below is
             expression rather than height. */
          ch.body.position.y = damp(ch.body.position.y, -0.42 * shape, sr, dt);
          ch.body.rotation.x = damp(ch.body.rotation.x, 0.50 * shape, sr, dt);
          ch.body.rotation.z = damp(ch.body.rotation.z, -0.12 * shape, sr, dt);
          // Lead hand reaches outward-forward to steady on the frame, trailing arm clears the jamb
          limbTo(ch.parts.la, -0.34 - 1.15 * shape, -0.12, 0.24 + 0.20 * shape, 0.12 * shape);
          limbTo(ch.parts.ra, -0.22 - 0.44 * shape, 0.12, -0.22 - 0.14 * shape, 0.04);
          setElbow(J.la, -0.30 - 0.44 * shape, sr);
          setElbow(J.ra, -0.44 - 0.30 * shape, sr);
          // Lead thigh drives high over the sill; the trail leg follows late.
          const follow = smoother01((u - 0.52) / 0.34);
          limbTo(ch.parts.ll, -0.16 - 1.46 * shape + 1.10 * follow, 0, 0.10, 0);
          limbTo(ch.parts.rl, -0.12 - 0.42 * shape - 0.86 * follow, 0, -0.10, 0);
          setKnee(J.ll, 0.10 + 1.52 * shape - 1.00 * follow, sr);
          setKnee(J.rl, 0.10 + 0.34 * shape + 1.18 * follow, sr);
          if (ch.neck) {
            ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.34 * shape, sr, dt);   // duck under the header
            ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, sr, dt);
          }
        }
        // The dive owns ch.model above (it is the only thing that can make the
        // rig actually horizontal); a step stays upright, so settle it.
        if (!dive && ch.model) {
          ch.model.rotation.x = damp(ch.model.rotation.x, 0, sr, dt);
          ch.model.rotation.y = damp(ch.model.rotation.y, 0, sr, dt);
          ch.model.rotation.z = damp(ch.model.rotation.z, 0, sr, dt);
          if (!ch._seatSunk) {
            ch.model.position.y = damp(ch.model.position.y, 0, sr, dt);
            ch.model.position.z = damp(ch.model.position.z, 0, sr, dt);
          }
        }
      } else if (tp.kind === "mantle" && tp.hopUp) {
        // Athletic hop-onto / step-up onto a car hood, trunk, or waist-high crate:
        // crisp lead-knee drive up over the edge, natural outward balance arms
        // (with a brief stabilizing palm touch on taller ~0.9-1.25 m hoods),
        // then clean step-down into stance — never a stiff cliff-hang on a bumper.
        const arc = Math.sin(Math.PI * clamp01(u));
        const lead = Math.sin(Math.PI * clamp01((u - 0.04) / 0.70));
        const trail = Math.sin(Math.PI * clamp01((u - 0.24) / 0.70));
        const settle = smoother01((u - 0.68) / 0.30);
        const touch = (tp.rise || 0) > 0.88
          ? smoother01((u - 0.06) / 0.14) * (1 - smoother01((u - 0.48) / 0.18))
          : 0;
        ch.body.position.y = damp(ch.body.position.y, -0.05 * Math.sin(Math.PI * clamp01(u / 0.25)) + 0.03 * arc - 0.04 * settle * (1 - settle) * 4, sr, dt);
        ch.body.rotation.x = damp(ch.body.rotation.x, 0.22 * arc, sr, dt);
        ch.body.rotation.z = damp(ch.body.rotation.z, 0.04 * (lead - trail), sr, dt);
        // Outward athletic balance arms (reaching down lightly on tall hoods)
        limbTo(ch.parts.la, -0.35 * arc - 0.55 * touch, -0.06, 0.24 + 0.18 * arc, 0.06 * arc);
        limbTo(ch.parts.ra, -0.22 * arc - 0.55 * touch, 0.06, -0.24 - 0.18 * arc, 0.06 * arc);
        setElbow(J.la, -0.34 - 0.36 * arc, sr);
        setElbow(J.ra, -0.30 - 0.32 * arc, sr);
        plantW.l = plantW.r = touch;
        // Lead knee lifts cleanly over the bumper/edge, trail leg tucks and plants beside it
        limbTo(ch.parts.ll, -0.10 - 1.18 * lead, 0, -0.08, 0);
        limbTo(ch.parts.rl, -0.08 - 0.92 * trail, 0, 0.08, 0);
        setKnee(J.ll, 0.12 + 1.32 * lead, sr);
        setKnee(J.rl, 0.10 + 1.18 * trail, sr);
        if (ch.model) {
          ch.model.rotation.x = damp(ch.model.rotation.x, 0, sr, dt);
          ch.model.rotation.y = damp(ch.model.rotation.y, 0, sr, dt);
          ch.model.rotation.z = damp(ch.model.rotation.z, 0, sr, dt);
          ch.model.position.x = damp(ch.model.position.x, 0, sr, dt);
          ch.model.position.z = damp(ch.model.position.z, 0, sr, dt);
        }
        if (ch.neck) {
          ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.14 * arc, sr, dt);
          ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, sr, dt);
        }
      } else if (tp.kind === "mantle") {
        // Real two-hand mantle: reach up to lip -> plant & pull chest up ->
        // drive lead knee onto top -> tricep press-out as hips cross -> stand.
        const reach = smoother01(u / 0.22);
        const pullPhase = smoother01((u - 0.18) / 0.48);
        const pressPhase = smoother01((u - 0.56) / 0.26) * (1 - smoother01((u - 0.84) / 0.14));
        const hold = reach * (1 - smoother01((u - 0.62) / 0.20));
        const pull = Math.sin(Math.PI * smoother01((u - 0.16) / 0.72));
        ch.body.position.y = damp(ch.body.position.y, -0.08 * hold + 0.04 * pressPhase, sr, dt);
        // Controlled athletic lean into the lip (~14-20 deg), easing upright on press-out
        ch.body.rotation.x = damp(ch.body.rotation.x, 0.18 * hold + 0.18 * pressPhase, sr, dt);
        ch.body.rotation.z = damp(ch.body.rotation.z, 0.05 * Math.sin(u * Math.PI * 2) * pull, sr, dt);
        // Base arm pose reaches forward-up with outward elbow clearance (+Z on la, -Z on ra),
        // then traversePlants solves both palms flat on the lip while in reach.
        const armLift = -0.24 - 1.72 * reach * (1 - smoother01((u - 0.46) / 0.28)) - 0.38 * pressPhase;
        limbTo(ch.parts.la, armLift, -0.06, 0.14 + 0.08 * hold, 0.06 * hold);
        limbTo(ch.parts.ra, armLift, 0.06, -0.14 - 0.08 * hold, 0.06 * hold);
        setElbow(J.la, -0.24 - 0.72 * pullPhase * (1 - pressPhase) - 0.24 * pressPhase, sr);
        setElbow(J.ra, -0.24 - 0.72 * pullPhase * (1 - pressPhase) - 0.24 * pressPhase, sr);
        plantW.l = plantW.r = smoother01((u - 0.04) / 0.16) * (1 - smoother01((u - 0.72) / 0.18));
        // Lead knee drives cleanly up onto the lip, trail leg follows to step up
        const switchLeg = smooth01((u - 0.50) / 0.34);
        limbTo(ch.parts.ll, -0.10 - pull * (1.22 - switchLeg * 0.52), 0, -0.08, 0);
        limbTo(ch.parts.rl, -0.08 - pull * (0.58 + switchLeg * 0.58), 0, 0.08, 0);
        setKnee(J.ll, 0.08 + pull * (1.26 - switchLeg * 0.56), sr);
        setKnee(J.rl, 0.08 + pull * (0.64 + switchLeg * 0.60), sr);
        if (ch.model) {
          ch.model.rotation.x = damp(ch.model.rotation.x, 0, sr, dt);
          ch.model.rotation.y = damp(ch.model.rotation.y, 0, sr, dt);
          ch.model.rotation.z = damp(ch.model.rotation.z, 0, sr, dt);
          ch.model.position.x = damp(ch.model.position.x, 0, sr, dt);
          ch.model.position.z = damp(ch.model.position.z, 0, sr, dt);
        }
        if (ch.neck) {
          ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.22 * hold - 0.10 * pressPhase, sr, dt);
          ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, sr, dt);
        }
      } else {
        // Real parkour vault poses — intentional arm placement, clean lateral clearance,
        // strong supporting pillar arms, zero fake 360-degree barrel rolls.
        const inU = tp.faceInU != null ? tp.faceInU : 0.26;
        const outU = tp.faceOutU != null ? tp.faceOutU : 0.68;
        const plant = Math.sin(Math.PI * clamp01((u - 0.04) / 0.76));
        const tuck = Math.sin(Math.PI * clamp01((u - 0.12) / 0.78));
        if (tp.style === "kong") {
          // REAL ATHLETIC KONG / MONKEY VAULT:
          // Launch dynamically forward (~58 deg horizontal dive, head UP looking
          // ahead!), plant BOTH hands shoulder-width on top while legs kick up
          // behind on takeoff, then push off explosively as both knees snap tight
          // to the chest high above the barrier (zero leg/thigh/butt clipping!).
          const kongEnv = smoother01((u - 0.03) / 0.12) * (1 - smoother01((u - Math.min(0.66, outU + 0.02)) / 0.16));
          const diveTilt = Math.sin(Math.PI * clamp01((u - 0.02) / 0.80));
          const bodyRate = 28;
          ch.body.position.y = damp(ch.body.position.y, -0.04 * diveTilt, bodyRate, dt);
          ch.body.rotation.x = damp(ch.body.rotation.x, 1.08 * diveTilt, bodyRate, dt);
          ch.body.rotation.z = damp(ch.body.rotation.z, 0, bodyRate, dt);
          plantW.l = plantW.r = kongEnv;
          const pushOff = smoother01((u - 0.54) / 0.20) * (1 - smoother01((u - 0.80) / 0.20));
          limbTo(ch.parts.la, -0.22 - 1.25 * diveTilt + 0.52 * pushOff, -0.06 * diveTilt, 0.14 + 0.12 * pushOff, 0.12 * diveTilt);
          limbTo(ch.parts.ra, -0.22 - 1.25 * diveTilt + 0.52 * pushOff, 0.06 * diveTilt, -0.14 - 0.12 * pushOff, 0.12 * diveTilt);
          setElbow(J.la, -0.20 - 0.28 * diveTilt, sr);
          setElbow(J.ra, -0.20 - 0.28 * diveTilt, sr);
          // Legs launch UP behind on takeoff, then tuck TIGHT to the chest shooting cleanly through!
          const trail = Math.sin(Math.PI * clamp01((u - 0.02) / 0.36));
          const thru = Math.sin(Math.PI * clamp01((u - 0.26) / 0.60));
          limbTo(ch.parts.ll, 0.72 * trail - 0.10 - thru * 1.96, 0, -0.10, 0);
          limbTo(ch.parts.rl, 0.68 * trail - 0.10 - thru * 1.96, 0, 0.10, 0);
          setKnee(J.ll, 0.10 + 1.15 * trail + thru * 2.18, bodyRate);
          setKnee(J.rl, 0.10 + 1.22 * trail + thru * 2.24, bodyRate);
          if (ch.model) {
            ch.model.rotation.x = damp(ch.model.rotation.x, 0, sr, dt);
            ch.model.rotation.y = damp(ch.model.rotation.y, 0, sr, dt);
            ch.model.rotation.z = damp(ch.model.rotation.z, 0, sr, dt);
            ch.model.position.x = damp(ch.model.position.x, 0, sr, dt);
            ch.model.position.z = damp(ch.model.position.z, 0, sr, dt);
          }
        } else if (tp.style === "lazy" || tp.style === "spin") {
          // REAL ATHLETIC BANKED LAZY / HOOD-SLIDE VAULT:
          // Whole body banks dynamically ~46 deg sideways over the near left pillar
          // arm (pivoted about the hip socket!) so the hips & scissoring hurdler
          // legs soar cleanly high above the car/barrier with big daylight (never
          // sitting upright on the wall!), then transfers smoothly to a far-side
          // right-hand push-off into the sprint landing.
          const spanU = Math.max(0.18, outU - inU);
          const beatL = smoother01((u - 0.04) / 0.10) * (1 - smoother01((u - (inU + spanU * 0.18)) / 0.10));
          const beatR = smoother01((u - (inU + spanU * 0.24)) / 0.10) * (1 - smoother01((u - Math.min(0.92, outU + 0.10)) / 0.10));
          const sweep = Math.sin(Math.PI * clamp01((u - 0.03) / 0.88));
          const takeoff = Math.sin(Math.PI * clamp01((u - 0.02) / 0.34));
          const bodyRate = 34;
          const bank = -0.80 * beatL + 0.84 * beatR * (1 - beatL);
          if (ch.model) {
            ch.model.rotation.x = damp(ch.model.rotation.x, 0, sr, dt);
            ch.model.rotation.y = damp(ch.model.rotation.y, 0, sr, dt);
            ch.model.rotation.z = damp(ch.model.rotation.z, bank, bodyRate, dt);
            const hs = hipYOf(ch) * (ch.model.scale.y || 1);
            _spinP.set(0, hs, 0).applyEuler(ch.model.rotation);
            ch.model.position.x = -_spinP.x;
            ch.model.position.z = -_spinP.z;
            travPivotY = hs - _spinP.y;
          }
          const yawT = 0.24 * beatL - 0.22 * beatR;
          ch.body.position.y = damp(ch.body.position.y, -0.04 * sweep, bodyRate, dt);
          ch.body.rotation.x = damp(ch.body.rotation.x, 0.50 * sweep, bodyRate, dt);
          ch.body.rotation.y = damp(ch.body.rotation.y, yawT, bodyRate, dt);
          ch.body.rotation.z = damp(ch.body.rotation.z, -0.14 * beatL + 0.14 * beatR, bodyRate, dt);
          plantW.l = beatL;
          plantW.r = beatR;
          limbTo(ch.parts.la, -0.18 - 1.05 * beatL + 0.34 * beatR, -0.08, 0.22 + 0.46 * beatR, 0.10 * beatL);
          limbTo(ch.parts.ra, 0.24 * beatL - 0.98 * beatR, 0.10, -0.72 * beatL - 0.24 * beatR - 0.16 * air, 0.10 * beatR);
          setElbow(J.la, -0.20 - 0.26 * beatL - 0.36 * beatR, sr);
          setElbow(J.ra, -0.48 * beatL - 0.24 * beatR - 0.20, sr);
          // Athletic banked hurdler scissor: outer/right leg (ll at -X) drives
          // forward with bent knee; inner/left leg (rl at +X) tucks tight trailing!
          limbTo(ch.parts.ll, -0.14 - sweep * 1.18, -0.14 * sweep, -0.28 * sweep, 0);
          limbTo(ch.parts.rl, 0.42 * takeoff - 0.12 - sweep * 0.84, -0.10 * sweep, -0.46 * sweep, 0);
          setKnee(J.ll, 0.10 + sweep * 1.02, bodyRate);
          setKnee(J.rl, 0.10 + sweep * 1.66, bodyRate);
        } else {
          // REAL ATHLETIC BANKED ONE-HAND SPEED VAULT:
          // Whole body banks dynamically ~47 deg sideways onto the planted left
          // pillar arm (pivoted about the hip socket!) so the hips & scissoring
          // hurdler legs soar cleanly high above the wall with big daylight, while
          // the free right arm throws high-outward for crisp parkour balance.
          const speedEnv = smoother01((u - 0.03) / 0.11) * (1 - smoother01((u - Math.min(0.68, outU + 0.04)) / 0.16));
          const vaultArc = Math.sin(Math.PI * clamp01((u - 0.03) / 0.84));
          const takeoff = Math.sin(Math.PI * clamp01((u - 0.02) / 0.32));
          const bodyRate = 28;
          const bank = -0.82 * vaultArc;
          if (ch.model) {
            ch.model.rotation.x = damp(ch.model.rotation.x, 0, sr, dt);
            ch.model.rotation.y = damp(ch.model.rotation.y, 0, sr, dt);
            ch.model.rotation.z = damp(ch.model.rotation.z, bank, bodyRate, dt);
            const hs = hipYOf(ch) * (ch.model.scale.y || 1);
            _spinP.set(0, hs, 0).applyEuler(ch.model.rotation);
            ch.model.position.x = -_spinP.x;
            ch.model.position.z = -_spinP.z;
            travPivotY = hs - _spinP.y;
          }
          ch.body.position.y = damp(ch.body.position.y, -0.04 * vaultArc, bodyRate, dt);
          ch.body.rotation.x = damp(ch.body.rotation.x, 0.52 * vaultArc, bodyRate, dt);
          ch.body.rotation.y = damp(ch.body.rotation.y, 0.22 * vaultArc, bodyRate, dt);
          ch.body.rotation.z = damp(ch.body.rotation.z, -0.14 * vaultArc, bodyRate, dt);
          plantW.l = speedEnv;
          const pushL = smoother01((u - 0.56) / 0.20) * (1 - smoother01((u - 0.80) / 0.20));
          limbTo(ch.parts.la, -0.20 - 1.05 * speedEnv + 0.42 * pushL, -0.08, 0.22 + 0.16 * pushL, 0.10 * speedEnv);
          limbTo(ch.parts.ra, 0.28 * vaultArc - 0.18 * (1 - speedEnv), 0.12 * vaultArc, -0.74 * vaultArc - 0.18, 0);
          setElbow(J.la, -0.18 - 0.26 * speedEnv, sr);
          setElbow(J.ra, -0.48 - 0.20 * vaultArc, sr);
          // Athletic banked hurdler scissor: outer/right leg (ll) leads bent-knee,
          // inner/left leg (rl) folds tight trailing — zero chair-sitting, zero clip!
          limbTo(ch.parts.ll, -0.14 - tuck * 1.18, -0.14 * vaultArc, -0.28 * vaultArc, 0);
          limbTo(ch.parts.rl, 0.42 * takeoff - 0.12 - tuck * 0.86, -0.10 * vaultArc, -0.46 * vaultArc, 0);
          setKnee(J.ll, 0.10 + tuck * 1.04, bodyRate);
          setKnee(J.rl, 0.10 + tuck * 1.68, bodyRate);
        }
        if (ch.neck) {
          // Head stays level & eyes locked forward on the landing spot across every vault style
          const neckPitch = tp.style === "kong" ? -0.58 * plant : -0.24 * air;
          const neckRoll = tp.style === "kong" ? 0 : (tp.style === "lazy" || tp.style === "spin" ? 0.46 * air : 0.54 * air);
          ch.neck.rotation.x = damp(ch.neck.rotation.x, neckPitch, sr, dt);
          ch.neck.rotation.z = damp(ch.neck.rotation.z, neckRoll, sr, dt);
        }
      }
      ch.bob = ch.body.position.y;
      ch.lean = ch.body.rotation.x;
      ch.sway = ch.body.rotation.z;
      ch._stanceNk = 1;                 // reuse the proven full-pose neck recovery
      ch._traverseRecover = 1;
      lockCharacterHips(ch);
      // Sync leg roots to the tilted/dropped pelvis BEFORE traversePlants checks
      // foot clearance (otherwise animChar's post-pass legRootsFollow drops the
      // feet 8-10 cm lower after clearance was solved!).
      legRootsFollow(ch);
      // THE HANDS GO ON THE OBSTACLE (after the hip lock: the shoulders are final)
      if (tp.kind !== "through") {
        traversePlants(ch, tp, plantW, true, travPivotY, dt); ch._planted = 1;
        // the plant owns the arms outright this frame: store the joint a
        // person has (what is DRAWN was already held to it)
        clampArm(ch);
      }
      return;
    }
    if (ch._planted) {
      // the move is over: the palms come off whatever they were on
      ch._planted = 0;
      if (CBZ.charArmTo && CBZ.charArmTo.plantRelease) CBZ.charArmTo.plantRelease(ch, "both");
    }
    // The model node is normally scale-only. A spy vault temporarily rolls it
    // and a landing roll pitches AND offsets it (see the pivot note below);
    // settle every channel either of them can touch after any natural finish or
    // interruption, before gait takes over. Most frames pay one falsy branch.
    if (ch._traverseRecover && ch.model) {
      const m = ch.model;
      m.rotation.x = damp(m.rotation.x, 0, 16, dt);
      m.rotation.y = damp(m.rotation.y, 0, 16, dt);
      m.rotation.z = damp(m.rotation.z, 0, 16, dt);
      if (!ch._seatSunk) {
        m.position.y = damp(m.position.y, 0, 16, dt);
        m.position.z = damp(m.position.z, 0, 16, dt);
      }
      if (Math.abs(m.rotation.x) + Math.abs(m.rotation.y) + Math.abs(m.rotation.z) +
          Math.abs(m.position.y) + Math.abs(m.position.z) < 0.01) {
        m.rotation.set(0, 0, 0);
        if (!ch._seatSunk) { m.position.y = 0; m.position.z = 0; }
        ch._traverseRecover = 0;
      }
    }

    /* ---- THE LANDING (systems/physics.js armLanding) -----------------------
       OWNER: "real parkour jumping, catching self, LANDING, catching edge".

       Physics hands over a budget — `hard` 0..1 for how much vertical energy
       arrived, and `roll` for whether the body had the forward line to convert
       it. This runs the clock itself, the same way `_traverseRecover` does, so
       no updater has to exist for an NPC that never lands.

       Owns the whole rig like every other full-body pose here, and outranks the
       air pose below (you have touched down) while yielding to traversePose
       above (a vault landing that flows straight into another vault should keep
       vaulting). */
    if (ch.landPose) {
      ch._ab = "landing"; ch._aa = "(body branch)";
      const lp = ch.landPose;
      lp.t += dt;
      const q = clamp01(lp.t / (lp.dur || 0.34));
      if (q >= 1) {
        ch.landPose = null;
        /* A COMPLETED REVOLUTION IS VISUALLY ZERO, AND MUST BE STORED AS ZERO.
           The roll finishes at rotation.x = 2π; handing that to the recovery
           damp would spend the next quarter-second numerically unwinding a
           full turn the body has already made — the rig would rotate BACKWARDS
           through 360° after landing. clearTraversalPose learned this from the
           spy vault; the same rule applies here, plus the pivot offset, which
           returns to zero on its own at 2π and is only assigned explicitly for
           the same reason. */
        if (ch.model) {
          ch.model.rotation.set(0, 0, 0);
          if (!ch._seatSunk) { ch.model.position.y = 0; ch.model.position.z = 0; }
        }
        ch._stanceNk = 1;                        // let the neck recover into gait
      } else {
        const sr = 20;
        _abSr = sr;
        ch.body.position.z = damp(ch.body.position.z, 0, sr, dt);
        ch.body.rotation.y = damp(ch.body.rotation.y, 0, sr, dt);
        if (lp.roll) {
          /* A FORWARD ROLL AROUND A PIVOT THE RIG DOES NOT HAVE.
             `model`'s origin sits at the FEET (makeCharacter stacks the legs up
             from y=0), so pitching it through 2π would swing the head a full
             body-length UNDER the floor. A roll pivots at the body's centre, so
             synthesize that pivot: rotating about a point P is the rotation plus
             the translation P - R·P, which for P = (0,h,0) about local X is
             exactly (0, h - h·cosθ, -h·sinθ). h is the radius of a tucked
             adult ball, so the body rolls over the ground instead of through it,
             and both compensation terms return to zero at θ = 2π on their own.
             (The shipped spy-spin gets away with a feet pivot because its root
             is already lifted over an obstacle; a landing's is not.) */
          const spin = 1 - Math.pow(1 - q, 2.2);   // arrives with angular momentum, loses it
          const theta = Math.PI * 2 * spin;
          const h = 0.52;
          if (ch.model) {
            ch.model.rotation.x = theta;
            ch.model.rotation.y = 0;
            ch.model.rotation.z = 0;
            if (!ch._seatSunk) {
              ch.model.position.y = h - h * Math.cos(theta);
              ch.model.position.z = -h * Math.sin(theta);
            }
          }
          // Inside the roll the body is a BALL: knees to chest, arms wrapped
          // cleanly in front of the collarbones (+Z is outward on la, -Z on ra),
          // chin tucked to the sternum.
          const ball = Math.sin(Math.PI * clamp01((q - 0.04) / 0.86));
          ch.body.position.y = damp(ch.body.position.y, -0.34 * ball, sr, dt);
          ch.body.rotation.x = damp(ch.body.rotation.x, 0.52 * ball, sr, dt);
          ch.body.rotation.z = damp(ch.body.rotation.z, 0.10 * ball, sr, dt);
          limbTo(ch.parts.la, -0.58 - 0.82 * ball, -0.32 * ball, 0.08 + 0.10 * ball, 0.12 * ball);
          limbTo(ch.parts.ra, -0.58 - 0.82 * ball, 0.32 * ball, -0.08 - 0.10 * ball, 0.12 * ball);
          setElbow(J.la, -1.36 * ball - 0.20, sr);
          setElbow(J.ra, -1.36 * ball - 0.20, sr);
          limbTo(ch.parts.ll, -0.20 - 1.62 * ball, 0, 0.12, 0);
          limbTo(ch.parts.rl, -0.16 - 1.50 * ball, 0, -0.12, 0);
          setKnee(J.ll, 0.10 + 1.86 * ball, sr);
          setKnee(J.rl, 0.10 + 1.74 * ball, sr);
          if (ch.neck) {
            ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.52 * ball, sr, dt);
            ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, sr, dt);
          }
        } else {
          /* ABSORB. One compression and one recovery — the knees and hips do
             the work, the arms come out and forward for balance (+Z is outward
             on la, -Z on ra — the old signs crossed both arms through the chest),
             and the depth scales with landing energy. */
          const dip = Math.sin(Math.PI * clamp01(q / 0.92));
          const load = dip * (0.34 + 0.66 * lp.hard);
          // Match hip drop to bent-knee shortening so shoes stay planted on y=0 (never sink underground!)
          ch.body.position.y = damp(ch.body.position.y, -0.33 * load, sr, dt);
          ch.body.rotation.x = damp(ch.body.rotation.x, 0.36 * load, sr, dt);
          ch.body.rotation.z = damp(ch.body.rotation.z, 0.04 * load, sr, dt);
          // Arms swing forward-and-OUT as an athletic counterweight (never crossing chest).
          limbTo(ch.parts.la, -0.24 - 0.72 * load, -0.12 * load, 0.22 + 0.28 * load, 0.08 * load);
          limbTo(ch.parts.ra, -0.20 - 0.68 * load, 0.12 * load, -0.22 - 0.28 * load, 0.08 * load);
          setElbow(J.la, -0.34 - 0.42 * load, sr);
          setElbow(J.ra, -0.34 - 0.42 * load, sr);
          // Thighs fold and the shins stay under the mass — a deep landing is a
          // squat, not a kneel, so the knee leads the hip.
          limbTo(ch.parts.ll, -0.14 - 0.92 * load, 0, 0.10, 0);
          limbTo(ch.parts.rl, -0.12 - 0.86 * load, 0, -0.10, 0);
          setKnee(J.ll, 0.08 + 1.62 * load, sr);
          setKnee(J.rl, 0.08 + 1.54 * load, sr);
          if (ch.neck) {
            ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.10 * load, sr, dt);
            ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, sr, dt);
          }
        }
        ch.bob = ch.body.position.y;
        ch.lean = ch.body.rotation.x;
        ch.sway = ch.body.rotation.z;
        ch._stanceNk = 1;
        lockCharacterHips(ch);
        return;
      }
    }

    /* ---- WHAT A BODY LOOKS LIKE IN THE AIR --------------------------------
       OWNER: "…what I look like in air, etc etc."

       There was no answer to that. animChar's only altitude-aware line in the
       whole file was the parachute canopy: an ordinary jump kept the walk cycle
       running, so a body crossing a rooftop gap strode through the air on
       nothing and landed mid-stride. Every full-body state here is a flag on
       the rig, and systems/physics.js publishes this one the same way.

       Three beats read off the actual velocity, not off a timer, so the pose is
       always telling the truth about what the body is doing:

         RISE   drive: hips extended from the push-off, arms thrown up and
                forward, trailing knee folding up under the body.
         APEX   the shape people recognise from a photograph — legs split, one
                knee high, arms wide, chest tall.
         FALL   prepare: both legs reach down and slightly forward to find the
                ground, knees soft and ready to fold, arms out and a little
                back, eyes down.

       Deliberately below traversePose and landPose (both of those own their
       own airborne stretch and must win) and above the stance poses, which
       cannot be true while the feet are off the ground. */
    /* …and it yields to every pose that OWNS the body for a different reason.
       updatePlayer returns early on a knockdown, a swim and a flown aircraft
       without ever reaching the branch that clears this flag, so a body that
       left the ground and then got dropped could otherwise carry a stale air
       pose over the top of its own KO. Cheapest correct guard: the states that
       cannot be true in mid-air are the states that outrank being in mid-air. */
    if (ch.airPose && !ch.pronePose && !ch.slidePose && !ch.sitting && !ch.cuffed) {
      ch._ab = "in the air"; ch._aa = "(body branch)";
      const air = ch.airPose;
      const rise = clamp01(air.rise || 0);
      const fall = clamp01(air.fall || 0);
      const apex = clamp01(1 - rise - fall);
      // Ease IN over the first fraction of a second so leaving the ground is a
      // push-off and not a snap into a new pose. Nothing eases out: the pose is
      // replaced wholesale by landPose the frame the feet touch.
      const enter = smooth01((air.t || 0) / 0.16);
      const sr = 12;
      _abSr = sr;
      const g = enter;                                   // gate every amplitude
      ch.body.position.z = damp(ch.body.position.z, 0, sr, dt);
      ch.body.rotation.y = damp(ch.body.rotation.y, 0, sr, dt);
      ch.body.position.y = damp(ch.body.position.y, g * (0.05 * rise - 0.04 * fall), sr, dt);
      // Lean into a rise, stand tall at apex, tip a touch back reaching for the
      // floor on the way down.
      ch.body.rotation.x = damp(ch.body.rotation.x, g * (0.22 * rise + 0.06 * apex - 0.14 * fall), sr, dt);
      ch.body.rotation.z = damp(ch.body.rotation.z, g * 0.06 * apex, sr, dt);
      // ARMS. Athletic takeoff drive (lead arm up-forward, opposite balanced),
      // opening cleanly OUTWARD (+Z on la, -Z on ra) at apex and descent — the old
      // inverted Z signs folded both arms across the chest like a straitjacket.
      const laX = -0.16 - g * (1.05 * rise + 0.46 * apex + 0.24 * fall);
      const raX = -0.16 - g * (0.64 * rise + 0.28 * apex + 0.20 * fall);
      const laZ = 0.14 + g * (0.14 * rise + 0.28 * apex + 0.38 * fall);
      const raZ = -0.14 - g * (0.20 * rise + 0.34 * apex + 0.38 * fall);
      limbTo(ch.parts.la, laX, -0.10 * g, laZ, g * 0.07 * rise);
      limbTo(ch.parts.ra, raX, 0.10 * g, raZ, g * 0.05 * rise);
      setElbow(J.la, -0.28 - g * (0.66 * rise + 0.46 * apex + 0.22 * fall), sr);
      setElbow(J.ra, -0.28 - g * (0.50 * rise + 0.56 * apex + 0.22 * fall), sr);
      // LEGS. A tuck that unfolds into a reach: the lead leg extends down first
      // and the trail knee stays folded longest, which is what makes a landing
      // look prepared rather than dropped.
      const tuck = g * (0.86 * rise + 0.54 * apex);
      const reach = g * fall;
      limbTo(ch.parts.ll, -0.10 - tuck * 1.05 + reach * 0.34, 0, 0.10, 0);
      limbTo(ch.parts.rl, -0.08 - tuck * 0.58 + reach * 0.10, 0, -0.10, 0);
      setKnee(J.ll, 0.10 + tuck * 1.20 - reach * 0.06 + 0.14 * reach, sr);
      setKnee(J.rl, 0.10 + tuck * 0.72 + reach * 0.40, sr);
      if (ch.model) {
        ch.model.rotation.x = damp(ch.model.rotation.x, 0, sr, dt);
        ch.model.rotation.y = damp(ch.model.rotation.y, 0, sr, dt);
        ch.model.rotation.z = damp(ch.model.rotation.z, 0, sr, dt);
      }
      if (ch.neck) {
        // Chin up on the way up, down to find the ground on the way down.
        ch.neck.rotation.x = damp(ch.neck.rotation.x, g * (-0.14 * rise + 0.26 * fall), sr, dt);
        ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, sr, dt);
      }
      ch.bob = ch.body.position.y;
      ch.lean = ch.body.rotation.x;
      ch.sway = ch.body.rotation.z;
      ch._stanceNk = 1;
      lockCharacterHips(ch);
      return;
    }

    // ---- STANCE POSES (physics.js stance machine sets slidePose/pronePose
    //      on the player rig only). Both OWN the whole rig like the seated
    //      pose: every write is a damp toward an absolute target, so entering
    //      /leaving flows and nothing can accumulate frame over frame (the
    //      grapple.js brace-pose lesson). The bob/lean/sway accumulators are
    //      kept in sync with what we wrote so the locomotion path's direct
    //      assignments resume from OUR pose instead of snapping; the neck has
    //      no locomotion owner, so _stanceNk arms a recovery damp below. ----
    if (ch.slidePose) {
      ch._ab = "sliding"; ch._aa = "(body branch)";
      // COD power slide: lean-back torso, legs thrust FEET-FIRST down the
      // travel line (lead leg long, trail leg tucked), trailing hand planted
      // behind the hip, lead arm carried forward for balance, chin up.
      const sr = 13;
      ch.body.position.y = damp(ch.body.position.y, -0.52, sr, dt);    // hips drop toward the heels
      ch.body.position.z = damp(ch.body.position.z, 0, sr, dt);
      ch.body.rotation.x = damp(ch.body.rotation.x, -0.42, sr, dt);    // shoulders pitched BACK off the hips
      ch.body.rotation.y = damp(ch.body.rotation.y, 0.14, sr, dt);     // quarter-turn onto the planted hand
      ch.body.rotation.z = damp(ch.body.rotation.z, 0.10, sr, dt);
      if (ch.parts.ll) { ch.parts.ll.rotation.x = damp(ch.parts.ll.rotation.x, -1.28, sr, dt); ch.parts.ll.rotation.z = damp(ch.parts.ll.rotation.z, 0.10, sr, dt); ch.parts.ll.rotation.y = damp(ch.parts.ll.rotation.y, 0, sr, dt); ch.parts.ll.scale.y = damp(ch.parts.ll.scale.y, 1, sr, dt); }
      setKnee(J.ll, 0.18, sr);                                         // lead leg near-straight
      if (ch.parts.rl) { ch.parts.rl.rotation.x = damp(ch.parts.rl.rotation.x, -0.82, sr, dt); ch.parts.rl.rotation.z = damp(ch.parts.rl.rotation.z, -0.08, sr, dt); ch.parts.rl.rotation.y = damp(ch.parts.rl.rotation.y, 0, sr, dt); ch.parts.rl.scale.y = damp(ch.parts.rl.scale.y, 1, sr, dt); }
      setKnee(J.rl, 0.85, sr);                                         // trail knee tucked under
      if (ch.parts.ra) { ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, 0.55, sr, dt); ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, -0.55, sr, dt); ch.parts.ra.rotation.y = damp(ch.parts.ra.rotation.y, 0, sr, dt); }
      setElbow(J.ra, -0.15, sr);                                       // planted arm long behind
      if (ch.parts.la) { ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, -0.85, sr, dt); ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, 0.15, sr, dt); ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, 0, sr, dt); }
      setElbow(J.la, -0.55, sr);                                       // balance arm reaching the line
      if (ch.neck) { ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.30, sr, dt); ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, sr, dt); }
      ch.bob = ch.body.position.y; ch.lean = ch.body.rotation.x; ch.sway = ch.body.rotation.z;
      ch._stanceNk = 1;
      lockCharacterHips(ch);
      return;   // the slide owns the whole rig
    }
    if (ch.pronePose) {
      ch._ab = "prone"; ch._aa = "(body branch)";
      // PRONE: the upper body hinges flat at the hips (chest to the deck) and
      // the legs sweep back level — a plank at hip height that physics.js
      // sinks to the ground via _proneB. Arms carry the weapon FORWARD on
      // planted elbows (the LMG firing position); a slow alternating paddle
      // sells the crawl when moving.
      const pr = ch._proneFast ? 16 : 9;
      // the crawl is entities/soldier.js's leopard crawl (knee up, opposite
      // elbow forward) when it is loaded; the old paddle otherwise
      const leopard = !!CBZ.soldier;
      if (speed > 0.2 && !leopard) ch.phase += dt * (2.2 + speed * 2.0);
      const pad = speed > 0.2 && !leopard ? Math.sin(ch.phase) : 0;
      /* AN NPC GOES DOWN TO THE GROUND TOO. physics.js sinks the PLAYER's
         group by the prone pose's own lowest surface (charProneSink); nothing
         did it for anybody else, so a soldier told to go prone hung his plank
         at hip height. The model node carries the same sink for every other
         rig (refunded by the seat-sink blend-out when he gets up). */
      if (CBZ.meleePoses) CBZ.meleePoses.still(ch, dt);
      if (ch !== CBZ.playerChar && ch.model && !ch.sitting) {
        const sink = (CBZ.charProneSink && CBZ.charProneSink(ch)) || 0.5;
        ch.model.position.y = -sink * (ch._proneB || 0);
        ch._seatSunk = 1;
      }
      ch.body.position.y = damp(ch.body.position.y, 0.02, pr, dt);
      ch.body.position.z = damp(ch.body.position.z, 0, pr, dt);
      ch.body.rotation.x = damp(ch.body.rotation.x, PRONE_PITCH, pr, dt);     // hinge flat, chest down
      ch.body.rotation.y = damp(ch.body.rotation.y, 0, pr, dt);
      ch.body.rotation.z = damp(ch.body.rotation.z, pad * 0.06, pr, dt);
      if (ch.parts.ll) { ch.parts.ll.rotation.x = damp(ch.parts.ll.rotation.x, PRONE_LEG_PITCH + 0.03 + pad * 0.14, pr, dt); ch.parts.ll.rotation.z = damp(ch.parts.ll.rotation.z, 0.10, pr, dt); ch.parts.ll.rotation.y = damp(ch.parts.ll.rotation.y, 0, pr, dt); ch.parts.ll.scale.y = damp(ch.parts.ll.scale.y, 1, pr, dt); }
      if (ch.parts.rl) { ch.parts.rl.rotation.x = damp(ch.parts.rl.rotation.x, PRONE_LEG_PITCH - 0.03 - pad * 0.14, pr, dt); ch.parts.rl.rotation.z = damp(ch.parts.rl.rotation.z, -0.10, pr, dt); ch.parts.rl.rotation.y = damp(ch.parts.rl.rotation.y, 0, pr, dt); ch.parts.rl.scale.y = damp(ch.parts.rl.scale.y, 1, pr, dt); }
      setKnee(J.ll, 0.06, pr); setKnee(J.rl, 0.12, pr);                // legs lie flat, not folded
      // ELBOWS ON THE DECK, HANDS UP AT THE GUN. See the derivation by
      // PRONE_ARM_PITCH: the shipped -1.32/-1.40 shoulders drove both arms
      // straight DOWN through the floor and took the weapon with them. `gunK`
      // eases between the empty-handed crawl (forearms flat on the ground) and
      // the firing position (forearms up to the weapon); it is published by the
      // ground-rest pass below off the actual socketed prop, so an unarmed body
      // never holds an invisible rifle.
      const rec = ch.aimRecoil || 0;
      const legacyArms = CBZ.CONFIG && CBZ.CONFIG.CHAR_PRONE_GUN_POSE === false;
      const gunK = legacyArms ? 0 : (ch._gunPoseK || 0);
      const upperA = legacyArms ? -1.32 : PRONE_ARM_PITCH;
      const foreA = legacyArms ? -0.35 : PRONE_FORE_EMPTY + (PRONE_FORE_ARMED - PRONE_FORE_EMPTY) * gunK;
      // The support side plants a touch deeper and reaches a touch further
      // under the handguard; recoil rocks the gun shoulder back, never down.
      if (ch.parts.ra) { ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, upperA + rec * 0.10 - pad * 0.05, pr, dt); ch.parts.ra.rotation.y = damp(ch.parts.ra.rotation.y, 0.10, pr, dt); ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, -0.18, pr, dt); ch.parts.ra.position.z = damp(ch.parts.ra.position.z, legacyArms ? 0.10 : 0, pr, dt); }
      setElbow(J.ra, foreA + rec * 0.10, pr);
      if (ch.parts.la) { ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, (legacyArms ? -1.40 : upperA - 0.08) + pad * 0.05, pr, dt); ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, -0.15, pr, dt); ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, 0.30, pr, dt); ch.parts.la.position.z = damp(ch.parts.la.position.z, legacyArms ? 0.14 : 0, pr, dt); }
      setElbow(J.la, legacyArms ? -0.75 : foreA + 0.06, pr);           // support elbow dug in
      if (leopard) CBZ.soldier.crawl(ch, dt, speed, J);
      // head comes UP behind the gun once there is a gun to look over
      const neckT = legacyArms ? PRONE_NECK_EMPTY
        : PRONE_NECK_EMPTY + (PRONE_NECK_ARMED - PRONE_NECK_EMPTY) * gunK;
      if (ch.neck) { ch.neck.rotation.x = damp(ch.neck.rotation.x, neckT, pr, dt); ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, pr, dt); }
      ch.bob = ch.body.position.y; ch.lean = ch.body.rotation.x; ch.sway = ch.body.rotation.z;
      ch._stanceNk = 1;
      lockCharacterHips(ch);
      return;   // prone owns the whole rig
    }
    // stance blend-out: the branches above own the neck while active and
    // nothing in the locomotion path below ever writes it — recover it here
    // (a few frames of damp) so an exited slide/prone can't park the chin.
    // Armed only by the stance poses; every other rig skips at one falsy check.
    if (ch._stanceNk) {
      if (ch.neck) { ch.neck.rotation.x = damp(ch.neck.rotation.x, 0, 8, dt); ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, 8, dt); }
      if (!ch.neck || Math.abs(ch.neck.rotation.x) < 0.01) ch._stanceNk = 0;
    }

    // Gait advances with DISTANCE TRAVELLED, not frame count. `phase` is an
    // angle in radians and alternate footfalls are PI radians apart. The old
    // code added distance/stepLength directly, accidentally treating ONE
    // radian as a complete step. Its distance term alone implied ~3.6m between
    // footfalls, which made every actor read as a slow-motion jogger at full FPS.
    // Convert travelled steps to radians, and lengthen the step modestly as a
    // run opens up so sprint cadence stays quick without turning into a buzz.
    // GAIT STYLE: a set of MULTIPLIERS on the literals below, carried by the
    // body profile the rig was built from (character profile → rig.gait).
    // Every multiplier is 1 for the adult male, so an un-profiled or legacy rig
    // is bit-for-bit the motion this game has always had. Nothing here adds an
    // animation STATE — a woman and a toddler run the same code as everyone
    // else, weighted differently. That is why all ~15 makeCharacter call sites
    // get the new motion without a line of change.
    const GA = ch.gait || GAIT_NEUTRAL;
    // THE FEET PLANT (entities/gait.js): the cadence is a person's at this
    // measured speed and stature, held to what this leg can sweep, and the
    // legs are SOLVED onto their footfalls after the pose writers
    // (CBZ.gait.post). The sine legs below remain the pose the solve blends
    // from (a fight stance taking the feet, a fall) and the fallback for a
    // page without gait.js.
    const GT = CBZ.gait;
    ch._gOn = 1;
    ch.phase += GT ? GT.phaseDelta(ch, speed, dt)
      : gaitPhaseDelta(speed, dt, walkRef, GA.step);
    const GB = GT ? GT.body(ch, _gaitBody) : null;
    const aimK = GB ? GB.aim : 0;              // a rifle at the shoulder: walk soft and level
    const sinP = Math.sin(ch.phase), cosP = Math.cos(ch.phase);
    // CROUCH is a real pose now (hips drop, knees fold, torso hinges forward),
    // not the old whole-group scale.y accordion squash. cb eases 0→1 so
    // entering/leaving a crouch flows through the same damped targets.
    // (a held pose can be a crouch: poses.js coverHead, a civilian taking
    // cover, folds the legs the same way while he stays put)
    const _pc = !moving && ch.pose && CBZ.charPoses && CBZ.charPoses[ch.pose];
    // (not while he is getting on or sitting on a downed man: the player's
    // crouch flag is only there to bring the eye down, and the crouch pose
    // dropped his hips another 27 cm THROUGH the man he was kneeling on)
    ch._cb = damp(ch._cb || 0, (ch.crouch && !ch.mount && !ch._mountGo) || (_pc && _pc.crouch === true) ? 1 : _pc && _pc.crouch ? _pc.crouch(ch) : 0, 12, dt);
    const cb = ch._cb;
    const hipAmp = (0.30 + 0.26 * norm + 0.16 * run2) * (1 - 0.35 * cb) * GA.hipAmp;
    const swing = sinP * hipAmp;

    // ---- LEG WOUND / LIMP STATE ----
    let lh = ch.legHurt;
    if (lh) {
      lh.t -= dt;
      if (lh.sev < 0.5) lh.sev = Math.max(0, lh.sev - dt * (0.5 / 20));
      if (lh.sev <= 0.001 || lh.t <= 0) { ch.legHurt = null; lh = null; }
    }
    const fresh = !!lh;
    if (!lh && ch.limp) lh = ch.limp;               // (an old one, for good: CBZ.charGroom)
    // STALE-FLAG GUARD: a pooled rig promoted with legGone still set for a
    // frame walks folded face-down; the hidden leg mesh is ground truth.
    if (ch.legGone) {
      const gonePart = ch.legGone < 0 ? ch.parts.ll : ch.parts.rl, goneShin = ch.low && (ch.legGone < 0 ? ch.low.ll : ch.low.rl);
      if (gonePart && gonePart.visible !== false && !(goneShin && goneShin.visible === false)) { ch.legGone = 0; }
    }
    const legGone = ch.legGone;                     // -1 left / +1 right / 0|undef
    const hurtSide = lh ? lh.side : 0;
    const sev = lh ? Math.min(1, lh.sev) : 0;
    ch.limpSpeedMul = legGone ? 0.2 :               // (hopping on the leg he has)
      (fresh ? 1 - sev * 0.5 : 1);

    // ---- legs: opposed hip swing + biomechanical knee flexion ----
    const legRate = 16;
    const lSwing = moving ? swing * (hurtSide < 0 ? 1 - sev * 0.62 : 1) : 0;
    const rSwing = moving ? -swing * (hurtSide > 0 ? 1 - sev * 0.62 : 1) : 0;
    const lBend = hurtSide < 0 ? sev * 0.22 : 0;
    const rBend = hurtSide > 0 ? sev * 0.22 : 0;
    // (the hips drop 0.38 in a crouch — bobTarget — and the leg roots drop
    // with them, so the fold is the one that keeps the feet on the floor:
    // legUp cos 0.95 + legLo cos(0.95 - 1.9) ~ hipY - 0.38)
    const crouchHip = cb * 0.95;                 // thighs fold toward the chest
    /* THE SINE LEGS ARE ONLY THE BLEND SOURCE. While the gait solve has had
       the legs outright (weight 1 last frame) these targets are overwritten
       before anything reads them, and every channel write re-derives a
       quaternion — skip them; they resume the frame the solve starts to
       hand the legs back (a fight stance, a fall). */
    const gaitHasLegs = !!(GT && ch._gv && ch._gv.w >= 0.999);
    if (!gaitHasLegs) {
      ch.parts.ll.rotation.x = damp(ch.parts.ll.rotation.x, lSwing - lBend - crouchHip, legRate, dt);
      ch.parts.rl.rotation.x = damp(ch.parts.rl.rotation.x, rSwing - rBend - crouchHip, legRate, dt);
      // CROSS-LEG GUARD: pose layers own z/y; recycled corpse splay must not
      // ride into a fresh walker (animChar only runs on live upright actors).
      // STEP WIDTH lives on this channel: the guard damps toward the body's OWN
      // stance instead of a flat zero, so a woman keeps her narrow near-midline
      // walk and a toddler keeps its wide base every frame. Absent (legacy rig)
      // reads 0 — the exact old behaviour.
      const stZ = ch.stanceZ || 0;
      ch.parts.ll.rotation.z = damp(ch.parts.ll.rotation.z, stZ, 12, dt);
      ch.parts.rl.rotation.z = damp(ch.parts.rl.rotation.z, -stZ, 12, dt);
      ch.parts.ll.rotation.y = damp(ch.parts.ll.rotation.y, 0, 12, dt);
      ch.parts.rl.rotation.y = damp(ch.parts.rl.rotation.y, 0, 12, dt);
      // the old scale.y foot-lift fake dies — real knees carry the clearance
      ch.parts.ll.scale.y = damp(ch.parts.ll.scale.y, 1, 16, dt);
      ch.parts.rl.scale.y = damp(ch.parts.rl.scale.y, 1, 16, dt);

      // knees: flex through the swing phase (left swings forward while cosθ<0,
      // peaking mid-swing), carry a small stance flexion so legs never look
      // hyper-extended, plus a load-response dip right after heel strike.
      const kneeAmp = (0.62 + 0.55 * norm + 0.55 * run2) * GA.knee;   // sprint kicks heels up
      // stanceKnee is ADDED, not multiplied: a new walker never straightens the
      // knee through stance at all (Sutherland 1980), which is a large part of
      // why a toddler's walk reads as a toddler's and not a small adult's.
      const stanceK = (moving ? 0.10 + 0.10 * norm : 0.04) + GA.stanceKnee;
      const kneeL = moving ? stanceK + kneeAmp * Math.pow(Math.max(0, -cosP), 1.3) * (hurtSide < 0 ? 1 - sev * 0.7 : 1) : 0.04;
      const kneeR = moving ? stanceK + kneeAmp * Math.pow(Math.max(0, cosP), 1.3) * (hurtSide > 0 ? 1 - sev * 0.7 : 1) : 0.04;
      setKnee(J.ll, kneeL + lBend * 1.4 + cb * 1.90, legRate);
      setKnee(J.rl, kneeR + rBend * 1.4 + cb * 1.90, legRate);
    }

    // ---- arms ----
    const poseFn = ch.pose && CBZ.charPoses && CBZ.charPoses[ch.pose];
    /* A POSE IS NOT DROPPED FOR A NUDGE. "Standing" was one frame under 0.2 m/s: a
       man with his arms folded whom you leaned on moved a centimetre, dropped his
       arms, stood, folded them, thirty times a second. He lets go when he really
       walks, and takes it up again once he has stood a moment. */
    let posing = false;
    if (poseFn) {
      if (ch._hpName !== ch.pose) { ch._hpName = ch.pose; ch._hpOn = !moving; ch._hpT = 0; }
      else if (ch._hpOn) { ch._hpT = moving ? ch._hpT + dt : 0; if (speed > 0.6 || ch._hpT > 0.15) { ch._hpOn = false; ch._hpT = 0; } }
      else { ch._hpT = moving ? 0 : ch._hpT + dt; if (ch._hpT > 0.25) { ch._hpOn = true; ch._hpT = 0; } }
      posing = poseFn.carry || ch._hpOn;
    } else if (ch._hpName) ch._hpName = null;
    let poseRan = false;
    /* HOW HE STANDS (entities/poses.js, HOW SOMEBODY STANDS WHO ONLY WAITS): the weight
       on one leg (ch._wt, signed; also under a held pose that is only waiting: `wait`),
       and his own thing to do with his hands when nothing else wants them. */
    const waits = ch.standWay || ch._wt ? !moving && !ch.aimingPose && !ch.cuffed && !ch.surrender && !ch.handsUp && !ch.carryPose && cb < 0.05 && !legGone && sev < 0.02 &&
      !(ch._mK > 0.02) && !ch.leanAt && (!poseFn || poseFn.wait) : false;
    const WAY = (ch.standWay || ch._wt) && CBZ.stands ? CBZ.stands.step(ch, dt, waits, waits && !poseFn && !(ch._carry && ch._carry.length)) : null;
    const wtA = Math.abs(ch._wt || 0), wtK = (ch._wt < 0 ? -1 : 1) * wtA * wtA * (3 - 2 * wtA);     // (eased; + = the leg on +X)
    if (ch.aimingPose) {
      ch._aa = "aiming";
      // present-weapon: gun arm out along the crosshair, support arm on the
      // handguard. animChar is the single owner of the arms while aiming.
      const recoil = ch.aimRecoil || 0;
      const recoilSide = ch.aimRecoilSide || 0;
      // SIGN: the arm terms below are UP-positive (a bigger `pitch` drives
      // rotation.x more negative, i.e. the gun arm RAISES), but cam.pitch is
      // DOWN-positive — see the convention note in systems/camera.js beside
      // `const cam = {...}`. Negate once here rather than at both use sites, so
      // the present-weapon pose follows the same aim fpsmode's aimForward()
      // takes off cam.pitch instead of mirroring it.
      const pitch = -((CBZ.cam && typeof CBZ.cam.pitch === "number") ? CBZ.cam.pitch : 0);
      const ar = 16;
      // WEIGHT IS THE WEAPON'S, THE POSE IS THE BODY'S (weapon-data.js `hold`,
      // published by fpsmode as aimHeavy/aimSupport). A 7.5 kg belt-fed gun is
      // not shouldered like a 9 mm: the support hand runs FORWARD onto the
      // handguard, its elbow closes under the receiver to carry the mass, and
      // the firing shoulder rides a touch lower instead of squared up at the
      // horizon. hv is 0 for every weapon that declares no `hold`, and every
      // term below is + 0 at hv = 0 — so nothing that ships today moves.
      const hv = heavyHold(ch), hsup = heavySupport(ch);
      /* HOW MANY HANDS is the hold engine's (systems/actorweapons.js
         CBZ.holds, published by systems/gunhands.js as aimHands): a handgun
         is ONE hand in third person. The two-hand pistol crossed both short
         arms into the chest and hid the gun between the fists; one hand is
         the arm out from its own shoulder down the aim (a touch inboard,
         sights under the eye), the off arm down at the side, free for a
         torch, a door, a radio. A long gun keeps the support arm on the
         handguard.
         DOWN THE SIGHTS (systems/sights.js publishes adsK 0..1): a long gun
         comes UP into the face (the firing shoulder lifts and pulls the
         stock into the pocket, the support arm rides up with it, the head
         goes down and over onto the comb: the cheek weld; +z on the neck
         tips it toward the right shoulder); a handgun's one arm comes up to
         eye height and locks. Every ADS term is 0 at adsK 0. */
      const oneHand = ch.aimHands === 1;
      const adsK = Math.max(0, Math.min(1, ch.adsK || 0));
      const adsL = oneHand ? 0 : adsK, adsP = oneHand ? adsK : 0;
      ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, -1.571 + 0.12 * hv - pitch * 0.8 - recoil * 0.16 - 0.12 * adsL - 0.10 * adsP, ar, dt);
      ch.parts.ra.rotation.y = damp(ch.parts.ra.rotation.y, (oneHand ? 0.06 : 0.18) - recoilSide * 0.22, ar, dt);
      ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, oneHand ? 0.12 - 0.06 * adsP : 0.34, ar, dt);
      ch.parts.ra.position.z = damp(ch.parts.ra.position.z, oneHand ? 0.06 : 0.14 - 0.05 * adsL, ar, dt);
      if (oneHand) {
        // the off arm hangs relaxed beside the body, clear of the hip and of
        // anything worn over the ribs (the same clearance the walk uses)
        ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, -0.04, ar - 4, dt);
        ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, -0.08, ar - 4, dt);
        ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, (ch.armOutZ != null ? ch.armOutZ : 0.105) + 0.04, ar - 4, dt);
        ch.parts.la.position.z = damp(ch.parts.la.position.z, 0, ar - 4, dt);
        setElbow(J.la, -0.24, ar - 4);
      } else {
        ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, -1.55 - 0.14 * hv - pitch * 0.8 - 0.08 * adsL, ar - 1, dt);
        ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, -0.34 - 0.10 * hv, ar - 1, dt);
        ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, -0.42, ar - 1, dt);
        ch.parts.la.position.z = damp(ch.parts.la.position.z, 0.24 + hsup * 0.5, ar - 1, dt);
        setElbow(J.la, -0.72 - 0.26 * hv, ar - 1);
      }
      // gun arm nearly locked (one hand: a soft elbow, straight down the
      // sights); recoil folds the elbow a touch — the arm absorbs the kick.
      setElbow(J.ra, ((oneHand ? -0.16 : -0.10) - recoil * 0.25) * (1 - 0.8 * adsP), ar);
      if (ch.neck && (adsK > 0.001 || ch._adsNeck)) {
        ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.06 * adsP, ar, dt);          // (a long gun's cheek weld: gunHold.weld)
        ch.neck.rotation.z = damp(ch.neck.rotation.z, 0, ar, dt);
        ch._adsNeck = adsK > 0.001 || Math.abs(ch.neck.rotation.z) > 0.005 || Math.abs(ch.neck.rotation.x) > 0.005;
      }
    } else if (ch.cuffed) {
      ch._aa = "cuffed (verbs.js owns)";
      // CUFFED ARMS BELONG TO systems/verbs.js: its late pass (order 91)
      // solves the wrists together behind the back for every cuffed rig,
      // after this. Writing here too would only be a damp for it to undo.
    } else if (ch.surrender || ch.handsUp) {
      ch._aa = "hands up";
      // the hands-up layer below OWNS the arms — if the idle counter-swing
      // also wrote them, the two damps fight and the arms equilibrate at a
      // half-raised ~40° (filmstrip-diagnosed) instead of reaching the pose.
    } else if (ch.carryPose) {
      ch._aa = "low-ready carry";
      // LOW-READY carry (player TP, armed but not presenting — systems/
      // fpsmode.js owns the flag): the gun arm hangs low-forward so the
      // weapon rides at the hip pointing down-forward (~45°, RDR2/Fortnite
      // carry) instead of squared-up at the horizon; the left arm keeps the
      // normal relaxed counter-swing so walking still reads human. A touch
      // of gait/breath bob on the gun arm keeps it alive without waving the
      // muzzle around. Cuffed/surrender above outrank the carry; the moment
      // fpsmode flips aimingPose (RMB/fire/recoil-settle) the present pose
      // branch takes over through the same damps — smooth raise/lower.
      // (rotation.y / position.z stay owned by the !aimingPose reset below.)
      const cr = 12;
      const carryBob = moving ? swing * 0.10 : Math.sin(ch.breath * 2.2) * 0.02;
      const hvC = heavyHold(ch), hsupC = heavySupport(ch);
      if (ch.aimLong === false) {
        // PISTOL carry (screenshot-diagnosed): the tucked across-the-hip arm
        // hid a holstered-size gun completely behind the torso from the chase
        // camera. Sidearms hang LOW BESIDE the thigh instead — arm nearly
        // straight, hand pushed just clear of the leg so the gun silhouettes
        // against the ground from behind (GTA/Fortnite pistol walk).
        ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, -0.18 + carryBob * 0.5, cr, dt);
        // out from the actual right thigh, and round anything worn over the ribs
        ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, Math.min(-0.16, -(ch.armOutZ != null ? ch.armOutZ : 0) - 0.04), cr, dt);
        setElbow(J.ra, -0.12, cr);
      } else {
        // LONG-GUN carry. Two generations of this pose, and the second exists
        // because the camera work measured the first into a corner:
        //
        // ROUND 2 (kept as the CHAR_PORT_ARMS_CARRY=false revert): hand beside
        // the right thigh, barrel hung down-forward past the leg. It cleared
        // the torso box — but tools/tp-gun-view-check.mjs later measured that
        // from the chase camera a thigh-hung rifle is a knife edge: 54% or 0%
        // of the barrel visible depending on where the idle breath has the arm,
        // because the gun lies exactly along the leg's silhouette, and NO
        // camera framing fixes it (every centimetre of lens offset puts more
        // hip in front of it — the sweep in src/city/camera.js's CARRY note).
        //
        // PORT ARMS (default): the answer the camera note called for. The gun
        // hand rises to the lower chest and the barrel runs diagonally UP and
        // ACROSS the body (holsterprops.js TP_LOWREADY.portLong), the way a
        // rifle is actually carried ready — so the weapon crosses the torso
        // silhouette instead of hiding inside the leg's, and both ends break
        // free of the body from the rear chase camera. The support hand needs
        // no work here: systems/gunhands.js IK-solves it onto the handguard
        // wherever the handguard is.
        // HEAVY (weapon-data.js hold.heavy): the mass still hangs — a belt-fed
        // gun ports lower and flatter than a carbine (same hvC scaling, gentler
        // raise), which also keeps its bulk from parking in front of the face.
        if (CBZ.CONFIG.CHAR_PORT_ARMS_CARRY !== false) {
          ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, -0.62 + 0.20 * hvC + carryBob * 0.4, cr, dt);
          ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, -0.10 - 0.04 * hvC, cr, dt);
          setElbow(J.ra, -0.80 + 0.24 * hvC, cr);        // forearm folds up-across
        } else {
          ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, -0.30 + 0.15 * hvC + carryBob * 0.7, cr, dt);
          ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, -0.20 - 0.05 * hvC, cr, dt);   // OUT from the actual right thigh
          setElbow(J.ra, -0.34 + 0.16 * hvC, cr);        // forearm angles the gun down-forward
        }
      }
      if (ch.aimLong === true && CBZ.CONFIG.CHAR_PORT_ARMS_CARRY === false) {
        // (Legacy thigh-hang carry only.) Rifles and shotguns remain two-hand
        // objects at the old low ready: the support forearm stays under the
        // handguard instead of swinging loose. At PORT ARMS this base pose is
        // wrong twice over — the handguard is up the diagonal, not across the
        // waist, and for the longer guns it is out of the off arm's reach
        // entirely, where systems/gunhands.js now RELEASES the arm rather than
        // stretch it. So port arms takes the relaxed counter-swing base below;
        // whenever the handguard IS reachable the IK lands on it anyway
        // (gunhands runs after this and overrides).
        // …and the heavier it is, the LOWER that hand has to go: a carbine's
        // handguard rides at chest height, a belt-fed gun's hangs beside the
        // thigh because the gun does. The shipped -0.72/-0.82 pair puts the
        // support forearm across the CHEST, which on an LMG left the left hand
        // half a metre above a gun it was supposedly holding (screenshot-
        // diagnosed, this wave). Straighten the arm down and bring it further
        // ACROSS (rotation.z is negative toward the gun side) so it meets the
        // handguard where the handguard actually is.
        ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, -0.72 + 0.58 * hvC + carryBob * 0.35, cr, dt);
        ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, -0.30 - 0.08 * hvC, cr, dt);
        ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, -0.38 - 0.22 * hvC, cr, dt);
        ch.parts.la.position.z = damp(ch.parts.la.position.z, 0.18 + hsupC * 0.5, cr, dt);
        setElbow(J.la, -0.82 + 0.52 * hvC, cr);
      } else {
        armsWay(ch, speed, run2, GT, GB, GA, sinP, cosP, cb, aimK); swingArm(ch, 1, J, GA, cb, 1);
      }
    } else if (posing) {
      ch._aa = "held pose";
      poseRan = true;
      // ---- HELD POSE (shared registry — entities/poses.js) ----
      // A planted actor's static pose, or a carried pose (`poseFn.carry`, e.g.
      // placards, flags, bullhorns). For one-arm carried poses (`oneArm === "r"`),
      // the left arm keeps natural gait locomotion while moving.
      if (moving && poseFn.oneArm === "r") { armsWay(ch, speed, run2, GT, GB, GA, sinP, cosP, cb, aimK); swingArm(ch, 1, J, GA, cb, 1); }
      poseFn(ch, dt, speed);
    } else if (WAY && WAY(ch, dt) !== false) {
      ch._aa = "stands"; poseRan = true;
    } else {
      // (hands that were in a pocket or folded come out of it, they do not fly out)
      const since = ch._stHf ? CBZ.now - ch._stHf : 9999, ease = since < 700 ? 0.3 + since / 1000 : 1;
      armsWay(ch, speed, run2, GT, GB, GA, sinP, cosP, cb, aimK);
      swingArm(ch, 1, J, GA, cb, ease); swingArm(ch, -1, J, GA, cb, ease);
    }
    // somebody has just run into him: his arms go where a man's go who is losing his balance
    if (ch._jos && ch._jos.on && CBZ.jostle && !ch.aimingPose && !ch.cuffed && !ch.surrender && !ch.handsUp && !ch.carryPose && !ch.verbHold && !(ch._mK > 0.3))
      CBZ.jostle.arms(ch, dt, ch._carry ? CBZ.carry.hands(ch) : 0);
    // a held pose that turns the humerus (poses.js `twist: true`, folded
    // arms, carried grips) or the natural locomotion branch above owns
    // rotation.y; other branches recover rotation.y and protraction (position.z) cleanly.
    if (ch._stHk > 0) CBZ.stands.handsOff(ch, dt);
    const keepTwistL = !!(poseRan && (!poseFn || poseFn.twist && poseFn.oneArm !== "r"));
    const keepTwistR = !!(poseRan && (!poseFn || poseFn.twist));
    const locoOwnsLaY = !ch.aimingPose && !ch.cuffed && !ch.surrender && !ch.handsUp &&
      !(poseRan && !(moving && poseFn && poseFn.oneArm === "r")) &&
      !(ch.carryPose && ch.aimLong === true && CBZ.CONFIG.CHAR_PORT_ARMS_CARRY === false);
    const locoOwnsRaY = !ch.aimingPose && !ch.cuffed && !ch.surrender && !ch.handsUp &&
      !poseRan && !ch.carryPose;
    if (!ch.aimingPose) {
      if (!keepTwistL && !(ch.carryPose && ch.aimLong === true && CBZ.CONFIG.CHAR_PORT_ARMS_CARRY === false)) {
        if (!locoOwnsLaY) ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, 0, 12, dt);
        ch.parts.la.position.z = damp(ch.parts.la.position.z, 0, 14, dt);
      }
      if (!keepTwistR) {
        if (!locoOwnsRaY) ch.parts.ra.rotation.y = damp(ch.parts.ra.rotation.y, 0, 12, dt);
        ch.parts.ra.position.z = damp(ch.parts.ra.position.z, 0, 14, dt);
      }
    }

    // ---- body: bob (2× stride), side sway, forward lean, counter-rotation --
    // CoM is lowest at double support (feet furthest apart, |sinθ| max).
    // (a crouched body that RUNS comes up a little off its deepest squat)
    if (cb > 0.001 || ch._cbY) { ch._cbY = damp(ch._cbY || 0, cb, 16, dt); if (cb < 0.002 && ch._cbY < 0.002) ch._cbY = 0; }      // (he goes down into it, he is not dropped)
    const bobTarget = GB ? GB.bob * GA.bob - (ch._cbY || 0) * (0.38 - 0.11 * Math.min(1, speed / 2.6))
      : (moving ? -Math.abs(sinP) * (0.03 + 0.05 * norm + 0.03 * run2) * GA.bob : 0) - cb * 0.38;
    const idleBreath = (GB ? 1 - GB.on : moving ? 0 : 1) * Math.sin(ch.breath * 2.2) * 0.003;      // (his chest breathes; hips that sank with it bent the knees 16 degrees)
    // (the gait's own path is smooth already: a slow follow would lag it and flatten it)
    ch.bob = damp(ch.bob, bobTarget, GB ? 60 : 12, dt);
    ch.body.position.y = ch.bob + idleBreath;
    // (the hip of the free leg hangs: the pelvis rolls about the one he stands on, see legRootsFollow)
    ch._pelvR = wtK * 0.075;
    if (wtK) { ch.body.position.y -= Math.abs(ch._pelvR) * (ch.profile ? ch.profile.hipX : 0.14); ch._pelvT = wtK * 0.11; }
    /* THE UPPER HALF OF A WALK. The hip of the leg in the air hangs four or five degrees
       under the other and goes forward with its leg; the chest turns the other way and
       stays level, a hair over the leg he stands on. `lead`: what is asked of a follower
       that closes 10 (12, 14) of the gap a second, so that what it draws is in time. */
    const wkK = GB ? GB.walk * (1 - cb) * (1 - Math.min(1, ch._mK || 0)) : 0, runK = GB ? GB.run * (1 - aimK) * (1 - cb) : 0, om = GB ? GB.w : 0, paceK = GB ? 0.25 + 0.75 * GB.pace : 0;
    const s10 = sinP + cosP * om / 10, c10 = cosP - sinP * om / 10, s12 = sinP + cosP * om / 12;
    const rollW = wkK * paceK * (0.010 + (GA.rock || 0) * 0.026), listW = (0.074 * wkK * paceK + 0.055 * runK) * GA.sway;
    // The upper-body group is authored in model space with its origin at the
    // feet, while the legs pivot at the hips.  Pitching that group to create a
    // run lean therefore used to swing the whole chest forward around the
    // ankles — at a sprint the torso visibly detached and ran in front of the
    // legs.  Reset the longitudinal channel every locomotion frame; after the
    // lean is known below we compensate the foot-origin transform so it behaves
    // exactly like a rotation about the shared hip socket instead.
    ch.body.position.z = 0;

    // weight shifts over the stance foot; a touch of idle sway keeps a
    // standing rig alive instead of statue-frozen. Turning while moving BANKS
    // the body into the turn like a runner rounding a corner — yaw rate is
    // derived from the root's facing so no caller has to pass anything.
    let turnBank = 0;
    if (ch.group) {
      const yaw = ch.group.rotation.y;
      if (ch._prevYaw !== undefined && dt > 0.0001) {
        let dy = yaw - ch._prevYaw;
        if (dy > Math.PI) dy -= Math.PI * 2; else if (dy < -Math.PI) dy += Math.PI * 2;
        const yawRate = Math.max(-6, Math.min(6, ch._gv?.yawRate ?? dy / dt));
        turnBank = moving ? -yawRate * 0.045 * (0.4 + 0.6 * norm) * (1 - 0.8 * aimK) : 0;
      }
      ch._prevYaw = yaw;
    }
    // (GA.sway is the pelvis's: women carry markedly more of it than men, Cho 2004;
    // GA.rock the chest's: a heavy man goes over each foot with all of himself)
    const tip = GB ? GB.tip || 0 : 0;                       // (against what hangs from one hand)
    const swayTarget = tip + (moving ? GB ? c10 * rollW + s10 * 0.02 * runK : sinP * (0.015 + 0.03 * norm) * GA.sway : Math.sin(ch.breath * 0.9) * 0.012 - wtK * 0.022) + turnBank + (GB ? GB.roll : 0);
    ch.sway = damp(ch.sway, swayTarget, 10, dt);
    ch.body.rotation.z = ch.sway;
    if (listW) ch._pelvR += listW * (0.482 * sinP - 0.876 * cosP) - cosP * rollW;

    // lean into the run / hunch the crouch: upright (~2.5 deg) at a casual walk,
    // athletic forward drive (~12-14 deg) at a run/sprint.
    const backK = GT && ch._gv ? ch._gv.back : 0;
    // (a walk leans ~4 degrees, not the 7 it had; a run keeps its 12.5)
    // (...which every pace from a 3.4 m/s jog up shared: a jog leans ~7, a
    // flat sprint ~13; the start's extra lean is the measured acceleration's)
    let leanTarget = (norm * 0.07 + runK * 0.045 + run2 * 0.06 + run3 * 0.10) * (1 - 1.4 * backK) + cb * 0.16;
    if (GB) leanTarget = leanTarget * (1 - 0.6 * aimK) + 0.05 * aimK + GB.lean;
    if (ch.stoop) leanTarget += ch.stoop * (1 - aimK) * (1 - cb) * (1 - 0.5 * run2);      // (bent by years of cold: CBZ.charGroom)
    // (as he carries himself when he walks, and half of it when he stands: CBZ.walkStyle)
    if (GA.bend) leanTarget += GA.bend * (1 - aimK) * (1 - cb) * (1 - runK) * (0.5 + 0.5 * (GB ? GB.walk : 1));
    ch.lean = damp(ch.lean, leanTarget, 8, dt);
    ch.body.rotation.x = ch.lean;
    // shoulders counter-rotate the stride (right shoulder leads the left
    // foot): subtle at a walk, athletic twist at a sprint.
    // TURNING, his head is there first, then his shoulders, and the hips come after
    const yr = GB ? Math.max(-4, Math.min(4, ch._gv.yawRate)) * (1 - aimK) : 0, yTurn = Math.max(-0.20, Math.min(0.20, yr * 0.055));
    const turnW = GB ? (0.074 * wkK * paceK + (0.13 + 0.03 * run2) * runK) * GA.yaw : 0;
    const yGait = (moving ? GB ? s10 * (1 - 2 * backK) * turnW : sinP * (0.04 + 0.03 * norm + 0.05 * run2) * GA.yaw : 0) + yTurn;
    // the pelvis's own turn, relative to the chest: the hip of the leading leg
    // forward (see animChar). Not under a fight stance, a crouch or a raised gun.
    if (moving) ch._pelvT = GB ? -s12 * (1 - 2 * backK) * (turnW + 0.070 * wkK * paceK * (GA.hipYaw || 1) + 0.075 * runK) - yTurn * 0.9 : -sinP * (0.07 + 0.07 * norm + 0.09 * run2) * GA.yaw;

    // ---- LIMP: the body dips toward the hurt leg as it bears weight ----
    if (sev > 0.02 && moving && !legGone) {
      const plant = hurtSide < 0 ? Math.max(0, -sinP) : Math.max(0, sinP);
      ch.body.position.y -= plant * sev * 0.09;
      ch.body.rotation.z += hurtSide * plant * sev * 0.16;
    }

    // ---- LEG SEVERED: up on the one he has, his arms out for balance (in the
    // city he is on the floor instead: systems/vitals.js stands) ----
    if (legGone) {
      ch._gOn = 0;
      const crawl = moving ? sinP : 0;
      ch.body.position.y = damp(ch.body.position.y, -0.85, 8, dt);
      ch.body.rotation.x = damp(ch.body.rotation.x, 0.95, 8, dt);
      ch.body.rotation.z = damp(ch.body.rotation.z, legGone * 0.45, 8, dt);
      const goodLeg = legGone < 0 ? ch.parts.rl : ch.parts.ll;
      const stumpLeg = legGone < 0 ? ch.parts.ll : ch.parts.rl;
      const goodKnee = legGone < 0 ? J.rl : J.ll;
      if (goodLeg) { goodLeg.rotation.x = damp(goodLeg.rotation.x, -0.5 + crawl * 0.5, 10, dt); goodLeg.scale.y = damp(goodLeg.scale.y, 1, 10, dt); }
      setKnee(goodKnee, 0.85 - crawl * 0.3, 10);
      if (stumpLeg) stumpLeg.rotation.x = damp(stumpLeg.rotation.x, -0.2, 10, dt);
      if (ch.parts.la) { ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, -0.35 + crawl * 0.3, 10, dt); ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, 0.5, 10, dt); }
      if (ch.parts.ra) { ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, -0.35 - crawl * 0.3, 10, dt); ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, -0.5, 10, dt); }
      setElbow(J.la, -0.7 - crawl * 0.25, 10); setElbow(J.ra, -0.7 + crawl * 0.25, 10);
      if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.5, 9, dt);
      lockCharacterHips(ch);
      return;   // a one-legged crawl owns the whole rig
    }

    // ---- MELEE: the fighting stance, every strike and kick, the guard, the
    // slip, footwork and the body half of a hit reaction live in
    // entities/meleeposes.js (CBZ.meleePoses.strike). It owns body.rotation.y
    // while it is active and hands it back to the gait counter-rotation here.
    if (CBZ.meleePoses) CBZ.meleePoses.strike(ch, dt, moving, J, yGait);
    else ch.body.rotation.y = damp(ch.body.rotation.y, yGait, 10, dt);
    const to = ch._turnTo ? Math.max(-0.85, Math.min(0.85, ch._turnTo)) * (1 - aimK) : 0; ch._turnTo = 0;      // (where he is about to face: entities/moves.js)
    ch._hsT = damp(ch._hsT || 0, yGait - yTurn * 1.4 - to * 0.75, 10, dt);
    if (GB && ch._gv.jOn) {
      // his balance (entities/gait.js): the head stays with the world while the trunk goes
      ch.body.rotation.x += GB.jx; ch.body.rotation.z += GB.jz; ch.body.rotation.y += ch._jyD = GB.jy;
    }

    /* ---- REACH: the hand that goes somewhere it should not be.
       THE GAP THIS FILLS, stated by the file that hit it (systems/economy.js's
       failed-lift comment): "there is no pickpocket ARM ANIMATION anywhere on
       the rig — punch/kick/block and nothing between idle and strike." A lift
       was therefore a sound and a number: the one physical act in the prison
       nobody could SEE happen.

       It is deliberately NOT a strike. A strike chambers, drives and snaps
       back; a reach is slow at the wrist, quiet in the torso and the head
       looks AWAY from the hand — the whole tell of a pickpocket is that he is
       looking at your face while his hand is at your hip. Envelope: extend →
       DWELL (the grab, `reachHold`) → withdraw, so the pause in the middle is
       the beat where the thing changes hands.

       Additive and flag-free like every layer above: one falsy check when the
       director sets nothing, and the gait/idle damps restore the arm by
       themselves the frame after the timer clears. Callers use CBZ.charReach.
         ch.reachT/reachDur   timer + total length (default 0.62 s)
         ch.reachArm          "l" | "r" (default "r")
         ch.reachSide         -1 across the body / +1 out to the side / 0 front
         ch.reachHigh         0 hip pocket (default) .. 1 chest/collar
         ch.reachAmt          0..1 how far the body commits (default 1) */
    if (ch.reachT > 0) {
      ch.reachT -= dt;
      const rdur = ch.reachDur || 0.62;
      const rprog = 1 - Math.max(0, ch.reachT) / rdur;
      // extend over the first 30%, hold flat through the middle, withdraw last
      const rout = Math.min(1, rprog / 0.30);
      const rback = Math.max(0, (rprog - 0.62) / 0.38);
      const renv = Math.max(0, rout - rback) * (ch.reachAmt == null ? 1 : ch.reachAmt);
      const rleft = ch.reachArm === "l";
      const rarm = rleft ? ch.parts.la : ch.parts.ra;
      const rother = rleft ? ch.parts.ra : ch.parts.la;
      const rarmJ = rleft ? J.la : J.ra;
      const rsgn = rleft ? 1 : -1;
      const high = ch.reachHigh || 0;               // 0 = hip pocket, 1 = collar
      const across = ch.reachSide == null ? -1 : ch.reachSide;
      const mountReach = (ch.reachKind === "holster-back" || ch.reachKind === "holster-hip")
        ? reachMountArmSolve(ch, ch.reachTarget, ch.reachArm) : null;
      if (rarm && mountReach) {
        // Exact target solve for this body's real arm lengths and live mount.
        // The gun remains welded to this hand during the extend/dwell phase.
        rarm.rotation.x = mountReach.shoulder * renv;
        rarm.rotation.y = 0;
        rarm.rotation.z = mountReach.roll * renv;
        rarm.position.z = 0;
        if (rarmJ) rarmJ.rotation.x = mountReach.elbow * renv;
        if (rother && ch.reachKind === "holster-back") {
          rother.rotation.x = -0.24 * renv;
          rother.rotation.z = -rsgn * 0.12 * renv;
        }
      } else if (rarm && ch.reachKind === "holster-back") {
        // Reach BEHIND and over the shoulder while the weapon prop travels to
        // the live back mount. Positive X swings this rig's arm backward;
        // positive Z lifts the right elbow away from the ribs so the hand does
        // not pass through the torso on its way to the sling.
        rarm.rotation.x = 1.18 * renv;
        rarm.rotation.y = -0.46 * renv;
        rarm.rotation.z = -0.78 * renv;
        rarm.position.z = -0.10 * renv;
        if (rarmJ) rarmJ.rotation.x = -1.68 * renv;
        if (rother) {
          rother.rotation.x = -0.24 * renv;
          rother.rotation.z = -rsgn * 0.12 * renv;
        }
      } else if (rarm && ch.reachKind === "holster-hip") {
        // The hand falls back and out to the actual right-hip mount. This is a
        // shorter, lower action than a back sling and keeps the elbow close.
        rarm.rotation.x = 0.46 * renv;
        rarm.rotation.y = -0.12 * renv;
        rarm.rotation.z = -0.34 * renv;
        rarm.position.z = -0.05 * renv;
        if (rarmJ) rarmJ.rotation.x = -0.62 * renv;
      } else if (rarm) {
        // upper arm swings forward and slightly down; the elbow stays soft so
        // the hand hangs at pocket height instead of pointing like a salute
        rarm.rotation.x = (-0.62 - 0.55 * high) * renv;
        rarm.rotation.y = rsgn * across * 0.30 * renv;
        rarm.rotation.z = rsgn * (0.20 - 0.26 * high) * renv;
        rarm.position.z = 0.16 * renv;
      }
      if (rarmJ && ch.reachKind !== "holster-back" && ch.reachKind !== "holster-hip") {
        rarmJ.rotation.x = -(0.85 - 0.30 * high) * renv;
      }
      // the OTHER hand drifts up and out — the distraction, the friendly touch
      if (rother && ch.reachKind !== "holster-back") {
        rother.rotation.x = -0.34 * renv;
        rother.rotation.z = -rsgn * 0.22 * renv;
      }
      // torso turns a little INTO the reach and leans in; nothing dramatic
      ch.body.rotation.y = rsgn * across * 0.22 * renv;
      ch.body.rotation.x = ch.lean + (0.13 + 0.06 * high) * renv;
      ch.body.position.y -= 0.05 * renv * (1 - high);
      // and the head looks the other way. This is the whole animation.
      if (ch.neck) {
        ch.neck.rotation.y = -rsgn * across * 0.42 * renv;
        ch.neck.rotation.x = -0.10 * renv;
        ch._reached = 1;
      }
    } else if (ch._reached) {
      /* THE NECK IS THE ONE CHANNEL NOTHING ELSE OWNS. Every other value the
         block above writes is pulled home by the gait/idle damps the frame
         after the timer clears — but in the ordinary standing/walking path
         `neck.rotation` is written by no one, so an interrupted reach (a KO, a
         pose that returns early mid-lift) would leave a man looking over his
         shoulder for the rest of the run. One falsy check, and it is the only
         bookkeeping this layer needs. */
      ch._reached = 0;
      if (ch.neck) { ch.neck.rotation.y = 0; ch.neck.rotation.x = 0; }
    }

    // Hands-up surrender/intimidation pose. This is a late animation layer so
    // gunpoint victims and surrendering players do not keep idle-swimming their
    // arms while frozen.
    if (ch.surrender || ch.handsUp) {
      // Track elapsed time in hands-up for staggered startled lift + living hold.
      const prevT = ch._huT || 0;
      const huT = prevT + dt;
      ch._huT = huT;
      // Deterministic per-character seed so two people never move as clones.
      const seed = (ch.breath || 0) * 0.37;
      const asym = Math.sin(seed * 7.13) * 0.04;
      // Startled lift with slight L/R stagger (~40ms) and gentle overshoot settle.
      const liftL = Math.min(1, huT / 0.16);
      const liftR = Math.min(1, Math.max(0, huT - 0.04) / 0.16);
      const overL = Math.exp(-huT * 6.5) * Math.sin(huT * 10.5) * 0.09;
      const overR = Math.exp(-Math.max(0, huT - 0.04) * 6.5) * Math.sin(Math.max(0, huT - 0.04) * 10.5) * 0.09;
      // Anxious breathing + tiny nervous micro-motion while holding hands up.
      const br = Math.sin(huT * 2.6 + seed);
      const sway = Math.sin(huT * 1.15 + seed * 1.7);
      const tremL = Math.sin(huT * 8.9 + seed) * 0.008;
      const tremR = Math.sin(huT * 9.4 + seed + 1.3) * 0.008;
      // Open palms facing forward ("hands up, don't shoot").
      if (!ch._huHands) {
        setBodyHandPose(ch, "both", "open");
        ch._huHands = true;
      }
      // Upper arms abduct outward and ~32° forward with relaxed shoulders
      // (elbows slightly below shoulder height, avoiding a stiff 90° goalpost);
      // ~102° elbow bend raises forearms upright beside the head with open palms
      // facing forward and closed shoulder sockets (position.z = 0).
      const rateL = 13 + 7 * liftL, rateR = 13 + 7 * liftR;
      if (ch.parts.la) {
        ch.parts.la.rotation.x = damp(ch.parts.la.rotation.x, -1.26 - asym * 0.6 - overL + br * 0.025 + tremL, rateL, dt);
        ch.parts.la.rotation.y = damp(ch.parts.la.rotation.y, 0.06 + sway * 0.025, 13, dt);
        ch.parts.la.rotation.z = damp(ch.parts.la.rotation.z, 1.00 + asym + overL * 0.5 + br * 0.02, rateL, dt);
        ch.parts.la.position.z = damp(ch.parts.la.position.z, 0, 16, dt);
      }
      if (ch.parts.ra) {
        ch.parts.ra.rotation.x = damp(ch.parts.ra.rotation.x, -1.24 + asym * 0.5 - overR + br * 0.022 + tremR, rateR, dt);
        ch.parts.ra.rotation.y = damp(ch.parts.ra.rotation.y, -0.06 + sway * 0.025, 13, dt);
        ch.parts.ra.rotation.z = damp(ch.parts.ra.rotation.z, -0.98 + asym * 0.8 - overR * 0.5 - br * 0.02, rateR, dt);
        ch.parts.ra.position.z = damp(ch.parts.ra.position.z, 0, 16, dt);
      }
      setElbow(J.la, -1.78 - asym * 0.5 - overL * 0.7 - br * 0.03 + tremL, rateL);
      setElbow(J.ra, -1.74 + asym * 0.5 - overR * 0.7 - br * 0.028 + tremR, rateR);
      // Upright, slightly cautious torso with subtle breathing & weight shift.
      ch.body.rotation.x = damp(ch.body.rotation.x, -0.045 + br * 0.014, 10, dt);
      ch.body.rotation.y = damp(ch.body.rotation.y, sway * 0.035, 10, dt);
      ch.body.rotation.z = damp(ch.body.rotation.z, 0.015 + sway * 0.012, 10, dt);
      // Grounded defensive stance when standing still (soft knees, slightly wider base).
      if (!moving && !gaitHasLegs && ch.parts.ll && ch.parts.rl) {
        const stZ = ch.stanceZ || 0;
        ch.parts.ll.rotation.z = damp(ch.parts.ll.rotation.z, stZ + 0.045, 10, dt);
        ch.parts.rl.rotation.z = damp(ch.parts.rl.rotation.z, -stZ - 0.045, 10, dt);
        setKnee(J.ll, 0.08 + cb * 1.90, 10);
        setKnee(J.rl, 0.11 + cb * 1.90, 10);
      }
    } else if (ch._huT || ch._huHands) {
      ch._huT = 0;
      if (ch._huHands) {
        ch._huHands = false;
        const hs = handsOf(ch, "both");
        for (let i = 0; i < hs.length; i++) {
          if (hs[i] && hs[i].userData.handPose === "open") setBodyHandPose(ch, hs[i].userData.side, "relaxed");
        }
      }
      if (ch.neck && ch._huNeck) {
        ch.neck.rotation.y = damp(ch.neck.rotation.y, 0, 10, dt);
        if (Math.abs(ch.neck.rotation.y) < 0.004) { ch.neck.rotation.y = 0; ch._huNeck = false; }
      }
    }

    // ---- head: subtle counter-bob + breathing tilt, keeps eyes level ----
    // A HEADBUTT IS THE ONE MOVE WHERE THE HEAD IS THE FIST. This damp runs
    // after the punch block and would quietly pull 14% of the skull's travel
    // back toward "eyes level" on every frame of it — the counter-bob is right
    // for a body that is walking and wrong for a body throwing its forehead
    // through someone. Nothing else in the chain needs the exemption; every
    // other strike drives an arm and leaves the neck to this line.
    if (ch.neck && !(ch.punchT > 0 && ch.punchKind === "headbutt")) {
      if (ch.surrender || ch.handsUp) {
        const huT = ch._huT || 0;
        const seed = (ch.breath || 0) * 0.37;
        // Cautious level gaze (slight chin-tuck counters torso lean) + slow nervous glance.
        ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.055 + Math.sin(huT * 2.6 + seed) * 0.012, 9, dt);
        ch.neck.rotation.y = damp(ch.neck.rotation.y, Math.sin(huT * 0.85 + seed) * 0.11, 7, dt);
        ch.neck.rotation.z = damp(ch.neck.rotation.z, -0.02 + Math.sin(huT * 1.15 + seed) * 0.018, 9, dt);
        ch._huNeck = true;
      } else {
        ch.neck.rotation.x = damp(ch.neck.rotation.x, (GA.look || 0) * (0.4 + 0.6 * wkK) * (1 - runK) + (GB ? GB.look : 0) - (ch.lean + (GB ? GB.jx * (1 - 1.5 * (GA.reel || 0)) : 0)) * 0.7 + (moving ? Math.sin(ch.phase * 2) * 0.02 * (1 - 0.6 * wkK) : 0), 9, dt);
        ch.neck.rotation.z = damp(ch.neck.rotation.z, -(ch.sway + (GB ? GB.jz * (1 - 1.9 * (GA.reel || 0)) : 0)) * 0.85, GA.reel ? 4 : 14, dt);      // (a drunk's goes over after it)
        // (the shoulders turn under it: taken off again before the next step reads the neck)
        const hs = 0.88 * ch._hsT + 0.6 * (ch._jyD || 0);
        if (hs > 0.0005 || hs < -0.0005) { ch._hsY = -hs * (1 - Math.min(1, ch._mK || 0)); ch.neck.rotation.y += ch._hsY; }
      }
    }

    // ---- A SOLDIER: the rifle carry, cover, reload, the throw, a round
    // landing, the dive (entities/soldier.js). Above the falls, below
    // everything that decides where the body is going.
    if (CBZ.soldier) CBZ.soldier.pose(ch, dt, moving, J, speed);
    // ---- FALLS AND GET-UPS, the head snap and the taser lock: the LAST pose
    // layer on purpose (CBZ.meleePoses.react, entities/meleeposes.js), so
    // nothing above pulls a man who is going down back upright.
    if (CBZ.meleePoses) CBZ.meleePoses.react(ch, dt, moving, J);
    // a held pose that has the whole of him, not his arms alone (over a rail,
    // a crate up off the ground: world/isles_goods.js trunk): his back and his
    // hips written after everything above that would stand him up again
    if (posing && poseFn.whole && !(ch.fall && ch.fall.on)) poseFn.whole(ch, dt, speed);
    // LAST inside the base animator: KO, stagger, punch and surrender all get
    // their final Euler before the shared socket is solved.
    lockCharacterHips(ch);
  }

  // ---- dramatic death sprawl (seeded variety; caller owns group topple).
  //      Real elbows/knees now sell the "broken heap": bent knees, folded
  //      arms — no more plank limbs on corpses. ----
  function deathPose(ch, seed, fall) {
    if (!ch || !ch.parts) return;
    beginCharacterHipFrame(ch);
    ch.sitting = false;
    const s = seed || 0;
    const p = ch.parts;
    const J = ch.low || {};
    const j = (k) => Math.sin(s * k);   // cheap per-corpse jitter in [-1,1]
    const knee = (g, v) => { if (g) g.rotation.set(Math.max(0, v), 0, 0); };
    const elbow = (g, v) => { if (g) g.rotation.set(Math.min(0, v), 0, 0); };
    let pick = Math.abs(j(5.1));        // 0..1
    if (fall != null) pick = pick * 0.5 + fall * 0.5;
    const tmpl = pick < 0.4 ? 0 : (pick < 0.75 ? 1 : 2);
    if (tmpl === 1) {
      // FACE-DOWN crumple: arms forward/under, legs trailing, head aside
      if (p.la) { p.la.rotation.set(-1.5 + j(1.7) * 0.4, 0.2, 0.4 + j(2.1) * 0.2); p.la.position.z = 0; }
      if (p.ra) { p.ra.rotation.set(-1.3 + j(2.9) * 0.4, -0.2, -0.5 - j(1.3) * 0.2); p.ra.position.z = 0; }
      elbow(J.la, -0.5 - Math.abs(j(3.7)) * 0.5); elbow(J.ra, -0.2 - Math.abs(j(4.1)) * 0.4);
      if (p.ll) { p.ll.rotation.set(-0.15 + j(3.3) * 0.15, 0, 0.2 + j(1.1) * 0.15); p.ll.scale.y = 1; }
      if (p.rl) { p.rl.rotation.set(0.1 + j(2.3) * 0.15, 0, -0.25 - j(2.7) * 0.15); p.rl.scale.y = 1; }
      knee(J.ll, 0.15 + Math.abs(j(6.1)) * 0.5); knee(J.rl, 0.45 + Math.abs(j(5.3)) * 0.6);
      if (ch.body) { ch.body.rotation.set(0.1 * j(1.9), 0, 0.08 * j(2.5)); ch.body.position.y = 0; }
      if (ch.neck) ch.neck.rotation.set(-0.4, 0.7 * (j(1.5) >= 0 ? 1 : -1), 0.25 * j(2.2));
    } else if (tmpl === 2) {
      // ON-THE-SIDE fold: knees drawn up, top arm flung across
      const side = j(4.3) >= 0 ? 1 : -1;
      if (p.la) { p.la.rotation.set(-0.6 + j(1.7) * 0.4, 0.25, (0.9 + j(2.1) * 0.2) * (side > 0 ? 1 : 0.4)); p.la.position.z = 0; }
      if (p.ra) { p.ra.rotation.set(-0.5 + j(2.9) * 0.4, -0.25, (-0.95 - j(1.3) * 0.2) * (side < 0 ? 1 : 0.4)); p.ra.position.z = 0; }
      elbow(J.la, -0.7 - Math.abs(j(3.1)) * 0.6); elbow(J.ra, -0.9 - Math.abs(j(2.6)) * 0.5);
      if (p.ll) { p.ll.rotation.set(-0.75 + j(3.3) * 0.25, 0, 0.30 + j(1.1) * 0.2); p.ll.scale.y = 1; }
      if (p.rl) { p.rl.rotation.set(-0.55 + j(2.3) * 0.25, 0, -0.28 - j(2.7) * 0.2); p.rl.scale.y = 1; }
      knee(J.ll, 1.1 + Math.abs(j(4.7)) * 0.5); knee(J.rl, 0.85 + Math.abs(j(3.9)) * 0.5);
      if (ch.body) { ch.body.rotation.set(0.18 * j(1.9), 0, side * 0.14); ch.body.position.y = 0; }
      if (ch.neck) ch.neck.rotation.set(-0.45, side * 0.55, side * 0.3);
    } else {
      // FACE-UP sprawl: arms flung out, legs splayed, one knee cocked
      if (p.la) { p.la.rotation.set(-0.9 + j(1.7) * 0.5, 0.25, 1.15 + j(2.1) * 0.25); p.la.position.z = 0; }
      if (p.ra) { p.ra.rotation.set(-0.7 + j(2.9) * 0.5, -0.25, -1.2 - j(1.3) * 0.25); p.ra.position.z = 0; }
      elbow(J.la, -0.35 - Math.abs(j(2.8)) * 0.55); elbow(J.ra, -0.15 - Math.abs(j(3.4)) * 0.35);
      if (p.ll) { p.ll.rotation.set(0.25 + j(3.3) * 0.2, 0, 0.4 + j(1.1) * 0.2); p.ll.scale.y = 1; }
      if (p.rl) { p.rl.rotation.set(-0.45 + j(2.3) * 0.3, 0, -0.45 - j(2.7) * 0.2); p.rl.scale.y = 1; }
      knee(J.ll, 0.1 + Math.abs(j(5.7)) * 0.3); knee(J.rl, 0.6 + Math.abs(j(6.3)) * 0.7);   // one cocked knee
      if (ch.body) { ch.body.rotation.set(0.12 * j(1.9), 0, 0.1 * j(2.5)); ch.body.position.y = 0; }
      if (ch.neck) ch.neck.rotation.set(-0.55, 0.5 * j(1.5), 0.3 * j(2.2));
    }
    lockCharacterHips(ch);
    // a corpse's feet fall slack (animChar stops running on the dead)
    ankleSolve(ch, 0, true);
  }

  /* ---- SEATED DEATH SLUMP: the body goes the way the round shoved it ----
     Applied ONCE when a seated rig dies, then held (animChar stops running
     on the dead, so the last write stands). Legs and the model sink are not
     touched: the corpse keeps its seated fold and stays in the seat.

       CBZ.charSeatSlump(ch, seed, opts)
         opts.push   {x, z}  the way the killing round was TRAVELLING (= the
                             way the body is shoved), in the rig group's frame
         opts.driver true    the body was at a steering wheel
         opts.head   true    head shot: the head goes further over
         opts.door   +1/-1   which side (sign of x) has a door/wall right
                             beside the seat. Default: +1 for a driver
                             (left-hand drive), unknown for a passenger.
       (ch, seed) alone still works: a driver falls onto the wheel, a
       passenger folds over the lap with a seeded side loll.

     FRAME (facing +z): +x is the body's LEFT (the left arm `la` is rooted at
     +armX, makeCharacter "la.position.set(P.armX, ...)"). The joint signs:
       body.rotation.x > 0  pitches the torso forward
       body.rotation.z > 0  tips the head toward -x (the body's RIGHT)
       neck.rotation.x > 0  chin down, < 0 head back (NECK_LIMITS block)
       neck.rotation.z > 0  ear toward the RIGHT shoulder (same axis as body)
       neck.rotation.y > 0  face turns toward +x (the LEFT)
       arm.rotation.x  < 0  swings a hanging arm forward
       arm.rotation.z  > 0  swings a hanging arm toward +x
     so a lean of L radians toward +x is written as rotation.z = -L.

     THE THREE PLACES A SEATED BODY CAN COME TO REST, blended by the squared
     components of the push (they sum to 1, so a diagonal round gives a
     diagonal slump):
       forward (shot from behind, or no push): the torso falls until
         something stops it. A driver's stop is the top of the wheel rim,
         found from where this body's own hands held it in the "drive" pose,
         so the brow lands ON the rim and never passes it. A passenger folds
         over the lap. The arms come off and hang outside the thighs.
       side: torso and head go over that way until the window / B-pillar
         stops the head (door side: a short lean) or further, onto the next
         seat (the open side). Arms hang plumb, the door-side one pinned.
       back (shot through the windscreen): the seat back holds the torso,
         the head goes back on the headrest and rolls off it to one side,
         hands slide into the lap. */
  function seatSlumpPose(ch, seed, opts) {
    if (!ch || !ch.parts) return;
    beginCharacterHipFrame(ch);
    const o = opts || {};
    const s = seed || 0;
    const j = (k) => Math.sin(s * k);   // cheap per-corpse jitter in [-1,1]
    const cl = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
    const driver = !!o.driver, hs = o.head ? 1 : 0;
    const seedSide = j(3.1) >= 0 ? 1 : -1;

    // ---- the shove, as three weights --------------------------------------
    let px = o.push ? +o.push.x || 0 : 0, pz = o.push ? +o.push.z || 0 : 0;
    let len = Math.hypot(px, pz);
    if (len < 0.05) {
      // nothing pushed it: dead weight goes forward, with a little side loll
      px = seedSide * (driver ? 0.22 : 0.42); pz = 1; len = Math.hypot(px, pz);
    }
    px /= len; pz /= len;
    const wS = px * px, wF = pz > 0 ? pz * pz : 0, wB = pz < 0 ? pz * pz : 0;
    const latSide = px >= 0 ? 1 : -1;                       // +1 = toward the body's left
    const side = Math.abs(px) > 0.15 ? latSide : seedSide;  // which way a loose head rolls

    // ---- what is in the way -----------------------------------------------
    // Side: the head meets the glass after ~0.39 model units of travel
    // (seat centre to window less half a head), which is a 0.22 rad torso
    // lean plus the neck's own tilt. The open side has a seat to fall onto.
    const door = o.door > 0 ? 1 : o.door < 0 ? -1 : (driver ? 1 : 0);
    // Measured on the sedan: head centre may travel 0.35 m (0.50 model units
    // at humanScale 0.70) before the skull is in the glass. Worst cases here,
    // head shot, all jitter one way, head centre 0.17 above the neck pivot:
    //   door side 0.22 -> 0.24 m, unknown side 0.28 -> 0.28 m,
    //   open side 0.44 -> 0.39 m (toward the next seat, not toward glass).
    // No case lifts the head above its upright height, so the roof is clear.
    const leanMax = (sgn) => (door === 0 ? 0.28 : sgn === door ? 0.22 : 0.44);
    // Forward: a driver's wheel. Hip-origin (y up, z forward) geometry of
    // THIS body: where the hands were in the "drive" pose (upper arm -0.66,
    // elbow -0.80, torso lean 0.08), then up the tilted wheel to its top.
    const hipY = hipYOf(ch), pf = ch.profile || {};
    const H = ch.neck ? Math.max(0.5, ch.neck.position.y - hipY) : 0.94;   // hip -> neck pivot
    const k = H / 0.94;                                                    // body size
    let foldF, neckF;
    if (driver) {
      const sh = ch.parts.la ? ch.parts.la.position.y - hipY : 0.74 * k;
      const aU = pf.armUp > 0 ? pf.armUp : ARM_UP * k, aL = pf.armLo > 0 ? pf.armLo : ARM_LO * k;
      const hy0 = sh - aU * Math.cos(0.66) - aL * Math.cos(1.46);
      const hz0 = aU * Math.sin(0.66) + aL * Math.sin(1.46);
      const rimZ = hy0 * Math.sin(0.08) + hz0 * Math.cos(0.08) + 0.11 * k;  // rim top: 0.27 radius, raked 25 deg
      const headH = (pf.headSize > 0 ? pf.headSize : 0.60) * (pf.headK > 0 ? pf.headK : HEAD_DRAW);
      const up = 0.69 * headH, fwd = 0.43 * headH;                          // neck pivot -> brow
      neckF = 0.30 + 0.18 * hs + 0.08 * j(4.3);                             // a head shot lands face-down
      // pitch the torso until the brow reaches the rim (brow z rises with the
      // pitch over this range, so bisect), never past it
      let lo = 0.30, hi = 0.95;
      for (let i = 0; i < 12; i++) {
        const t = (lo + hi) / 2, a = t + neckF;
        const z = H * Math.sin(t) + up * Math.sin(a) + fwd * Math.cos(a);
        if (z < rimZ - 0.02 * k) lo = t; else hi = t;
      }
      foldF = lo;
    } else {
      // over the lap, held to 0.71 rad: the crown then reaches ~0.67 m ahead
      // of the hips, short of a sedan's dash / windscreen base (~0.9 m)
      foldF = 0.52 + Math.abs(j(1.7)) * 0.14 + 0.05 * hs;
      neckF = 0.60 + Math.abs(j(4.3)) * 0.20 + 0.15 * hs;                   // chin to chest
    }

    // ---- torso ------------------------------------------------------------
    const fold = wF * foldF + wS * (0.14 + 0.04 * j(1.7)) + wB * -0.06;
    // lean toward +x (signed), held to whatever is on that side
    let lean = latSide * wS * leanMax(latSide) * (1 + 0.1 * hs) * (0.9 + 0.1 * Math.abs(j(2.3))) +
      side * (wF * (0.05 + 0.05 * Math.abs(j(2.3))) + wB * 0.05);
    lean = cl(lean, -leanMax(-1), leanMax(1));
    if (ch.body) {
      ch.body.rotation.x = fold;
      ch.body.rotation.y = side * (0.10 * wF + 0.06 * wB) - latSide * wS * 0.08;   // the struck shoulder goes first
      ch.body.rotation.z = -lean;
      ch.body.position.y = -0.1;                                                    // dead weight settles
    }

    // ---- head -------------------------------------------------------------
    if (ch.neck) {
      const tilt = latSide * wS * (0.42 + 0.20 * hs) +                       // onto the glass / the shoulder
        side * (wB * (0.30 + 0.12 * hs) + wF * (0.14 + 0.10 * hs)) + 0.05 * j(5.9);
      ch.neck.rotation.set(
        wF * neckF + wS * (0.26 + 0.10 * hs) - wB * (0.30 + 0.16 * hs + 0.06 * Math.abs(j(4.3))),
        side * (wB * 0.40 + wF * 0.30) + latSide * wS * 0.12,                // cheek on the rim / rolled off the headrest
        -tilt);
      clampNeck(ch.neck);
    }

    // ---- arms: nothing holds them up --------------------------------------
    // Upright or thrown back, the hands slide into the lap (elbow bent,
    // forearm along the thigh). Folded forward, the arms hang plumb outside
    // the thighs: the shoulder angle cancels the torso's pitch.
    const J = ch.low || {};
    const hang = cl(fold / 0.55, 0, 1);
    const arm = (P, lowG, sgn, jx, je) => {       // sgn: +1 the left arm (+x), -1 the right
      if (!P) return;
      const toward = cl(sgn * lean / 0.22, 0, 1);  // leaning onto this arm: pinned against the door / seat
      const away = cl(-sgn * lean / 0.44, 0, 1);   // this shoulder is the high one: the arm lies across the lap
      const lap = (1 - hang) + hang * away * 0.6;
      const ax = lap * -0.25 + (1 - lap) * -0.95 * fold + 0.06 * j(jx);
      const el = lap * -1.0 + (1 - lap) * -0.15 - 0.12 * Math.abs(j(je));
      // plumb in a rolled torso (arm z cancels the body's), out a little to
      // clear the thigh, never further across the front than the chest allows
      const out = sgn * 0.14 * (1 - toward);
      const az = sgn > 0 ? Math.max(-0.25, out + lean * 0.8) : Math.min(0.25, out + lean * 0.8);
      P.rotation.set(ax, 0, az);
      P.position.z = 0;
      if (lowG) lowG.rotation.set(Math.min(0, el), 0, 0);
    };
    arm(ch.parts.la, J.la, 1, 1.3, 3.7);
    arm(ch.parts.ra, J.ra, -1, 2.9, 4.1);
    lockCharacterHips(ch);
    return { wheel: driver && wF > 0.45 };          // his head is on the wheel: he lies on the horn
  }

  /* ---- WEAPON MOUNT POINTS (Fortnite-style stow rig) ---------------------
     Lazy + idempotent: three empty groups parented to rig.body, so mounted
     props ride the bob/sway/lean and follow every animation for free. Works
     on ANY rig from makeCharacter (player, peds, cops) — NPC systems may
     guard-call `CBZ.charMounts && CBZ.charMounts(actor.char)` and parent
     their stowed props to the returned groups.
       back  — primary long gun: diagonal across the back, muzzle up over the
               RIGHT shoulder (~40° off vertical), stock at the left hip,
               flank to the camera with a ~17° outward roll so the mag/grip
               tips off the back plane instead of burying in the spine.
       back2 — secondary long gun: the mirrored diagonal (muzzle over the
               LEFT shoulder), staggered 0.06 lower and 0.06 further out so
               two stowed rifles read as a clean X with no z-fighting where
               they cross.
       hip   — pistol holster ON the semantic right hip: muzzle down with a ~12°
               forward cant, grip to the rear, outboard of the thigh
               (|x| .46 > leg span .40) so it never buries in the leg.
     Consumers must OVERWRITE the hand-mount transform CBZ.buildActorWeapon
     ships on its props: prop.position.set(0,0,0); prop.rotation.set(0,0,0);
     then their own scale. Prop convention: barrel -Z, rail +Y, grip -Y;
     Euler order XYZ. Endpoints verified numerically: a 1.5u rifle at 0.92
     scale spans (-0.33,1.22)→(0.55,2.26) on `back` — clear of the head box
     (y 1.88..2.48, |x|≤0.3, z≥-0.3), inside the shoulder line (0.62),
     behind the torso back plane (z=-0.25). */
  /* ---- THE BODY'S REAL SECTION (CBZ.bodySection) --------------------------
     The outline of THIS body round the waist at any height, read off the
     shaped torso (rig.torsoShape: the chest column rings, the pelvis rings
     with belly and seat) and the thighs. It used to live inside
     entities/dutykit.js, which built every officer's belt and holster round
     it; the player's stowed pistol meanwhile hung off a hand-typed |x| that
     knew nothing about the body. One outline now, owned by the body:
       outline(ch, y)          48 [x, z] points from the front, +x = the
                               wearer's LEFT, model units
       span(ch, y0, y1, steps) the outermost outline over a height range
       at(list, th)            the point at any angle round it
       normal(list, th)        its outward normal there ([nx, 0, nz]) */
  const bodySection = (function () {
    // ---- the body's real section --------------------------------------------
    const gss = (x, s) => { x /= s; return x > 3.5 || x < -3.5 ? 0 : Math.exp(-x * x); };
    // radius of a superellipse ring {a, zf, zb, zc, n} along direction (dx, dz)
    function ringRay(R, dx, dz) {
      const b = dz >= 0 ? R.zf : R.zb, n = R.n || 2.5;
      const t = Math.pow(Math.pow(Math.abs(dx / R.a), n) + Math.pow(Math.abs(dz / b), n), -1 / n);
      return [t * dx, (R.zc || 0) + t * dz];
    }
    /* The body's outline at height y: 48 points round the waist from the
       front, the outermost of the chest column (with its own front/back relief
       read off rig.torsoFrontZ/BackZ), the pelvis (with belly and seat) and,
       below the hips, the two thighs. Model units. */
    const NS = 48;
    function outline(ch, y) {
      // a body that measured its own section (people.js: the real, skinned
      // body under a uniform) answers for itself, a fresh 48-point list
      if (ch._section) return ch._section(y);
      const S = ch.torsoShape, P = ch.profile, out = [];
      for (let j = 0; j < NS; j++) {
        const th = j / NS * Math.PI * 2, dx = Math.sin(th), dz = Math.cos(th);
        let best = 0, bx = 0, bz = 0;
        const take = (x, z) => { const r = Math.hypot(x, z); if (r > best) { best = r; bx = x; bz = z; } };
        if (y >= S.base - 0.01 && y <= S.yN) {
          const p = ringRay(S.at(y), dx, dz);
          let z = p[1];
          if (dz > 0.05 && ch.torsoFrontZ) z = Math.max(z, ch.torsoFrontZ(p[0], y));
          else if (dz < -0.05 && ch.torsoBackZ) z = Math.min(z, ch.torsoBackZ(p[0], y));
          take(p[0], z);
        }
        if (y >= S.pBot && y <= S.pTop + 0.005) {
          const p = ringRay(S.pel(Math.min(y, S.pTop)), dx, dz);
          let z = p[1];
          if (S.hipZ) { const yh = Math.min(y, S.pTop); p[0] *= S.hipA(yh) / S.pel(yh).a; z = (dz < 0 ? -1 : 1) * S.hipZ(Math.abs(p[0]), yh, dz < 0 ? -1 : 1); }
          else if (dz < 0) z -= (S.glute || 0) * 0.16 * S.pd * gss(y - (S.hipY - 0.015 * S.pk), 0.055 * S.pk) * Math.pow(-dz, 0.8);
          take(p[0], z);
        }
        if (y < S.hipY + 0.02 && P) {
          // the thighs: a circle round each hip joint (their outer extent does
          // not move when a leg swings — the swing is fore and aft)
          const r = P.legW / 2 + 0.01;
          for (const sx of [-1, 1]) {
            const cx = sx * P.hipX, px = cx * dx;                 // ray-circle, far root
            const disc = px * px - (cx * cx - r * r);
            if (disc >= 0) { const t = px + Math.sqrt(disc); if (t > 0) take(t * dx, t * dz); }
          }
        }
        out.push([bx, bz]);
      }
      return out;
    }
    // the outermost outline over [y0, y1]
    function span(ch, y0, y1, steps) {
      steps = steps || 4;
      let acc = null;
      for (let s = 0; s <= steps; s++) {
        const o = outline(ch, y0 + (y1 - y0) * s / steps);
        if (!acc) { acc = o; continue; }
        for (let j = 0; j < NS; j++) if (Math.hypot(o[j][0], o[j][1]) > Math.hypot(acc[j][0], acc[j][1])) acc[j] = o[j];
      }
      return acc;
    }
    function samplesAt(list, th) {                             // outline point at any angle
      const f = ((th / (Math.PI * 2)) % 1 + 1) % 1 * NS, j = Math.floor(f) % NS, k = (j + 1) % NS, w = f - Math.floor(f);
      return [list[j][0] * (1 - w) + list[k][0] * w, list[j][1] * (1 - w) + list[k][1] * w];
    }
    function outNormal(list, th) {
      const a = samplesAt(list, th - 0.06), b = samplesAt(list, th + 0.06);
      let nx = b[1] - a[1], nz = -(b[0] - a[0]);
      const p = samplesAt(list, th);
      if (nx * p[0] + nz * p[1] < 0) { nx = -nx; nz = -nz; }
      const l = Math.hypot(nx, nz) || 1;
      return [nx / l, 0, nz / l];
    }
    return { NS, outline, span, at: samplesAt, normal: outNormal };
  })();
  CBZ.bodySection = bodySection;

  /* ARMS CLEAR OF THE CARRIER. A vest the width of the chest still meets an
     arm that hangs against the ribs (the male idle carry tucks the hands IN,
     armOutZ -0.08). People in plate carry their arms a touch out from it, so
     the rig does: the smallest idle abduction (rig.armOutZ, read every frame
     by animChar's idle/walk carry) that puts every upper-arm and forearm
     section down the vest's height `clear` outside its side face, measured
     off the rig's own lofted arm (CBZ.humanLimbHalfAt) at mount time.
     Restored when the last chest piece comes off (releaseMesh). Shared by
     city/armor.js's vests, warlord/outfits.js's carrier and
     entities/combatkit.js's plate carriers (moved here from city/armor.js). */
  function humanArmClear(ch, halfW, yTop, yBot, clear) {
    const la = ch && ch.parts && ch.parts.la, P = ch && ch.profile;
    if (!la || !P || !la.userData || !la.userData.main || !CBZ.humanLimbHalfAt) return null;
    const up = la.userData.main, lo = la.userData.lower, low = la.userData.low;
    const armX = Math.abs(la.position.x), pivY = la.position.y;
    const base = P.armOutZ;
    const samples = [];
    for (const seg of [up, lo]) {
      const g = seg && seg.geometry, L = g && g.userData && g.userData.limb;
      if (!L) continue;
      // along the segment, in the SHOULDER frame (the forearm hangs straight
      // off the elbow at idle; its small bend only moves it forward)
      const off = seg === up ? up.position.y : (low ? low.position.y : 0) + seg.position.y;
      for (let t = 0; t <= 1.0001; t += 0.125) {
        const yl = L.y0 - t * L.sy, h = CBZ.humanLimbHalfAt(g, yl);
        if (h) samples.push([off + yl, h.hx]);
      }
    }
    // the first angle that clears everything; if none can (a piece reaching
    // up into the armpit, where the arm cannot swing away from its own
    // pivot), the angle that leaves the least of the arm inside it
    let best = base, bestDef = Infinity;
    for (let a = base; a <= 0.45; a += 0.01) {
      let def = 0;
      for (const [dy, hx] of samples) {
        const y = pivY + dy * Math.cos(a);                 // the section's height, arm swung out by a
        if (y > yTop || y < yBot) continue;
        const cx = armX - dy * Math.sin(a);                // dy < 0 below the pivot: out is +x
        const hw = typeof halfW === "function" ? halfW(y) : halfW;      // a width PROFILE (drawn shells) or one number
        def = Math.max(def, hw + clear - (cx - hx * Math.cos(a)));
      }
      if (def <= 0) return Math.max(base, a);
      if (def < bestDef - 1e-4) { bestDef = def; best = a; }
    }
    return Math.max(base, best);
  }
  CBZ.humanArmClear = humanArmClear;

  /* ---- THE ARMS HANG CLEAR OF WHAT IS WORN ON THE HIPS ---------------------
     The anatomy pass put the arms where arms are: against the ribs, the wrist
     beside the hip. That is also where a duty belt hangs its holster and
     radio, where a sidearm is stowed and where webbing carries its pouches —
     on the old body the arms hung 8 cm outside all of it, so nothing had to
     know. A person wearing a holster carries that arm a little out round it;
     so does the rig:

       CBZ.humanArmGear(rig, key, angle | null)   one wearer's claim on the
           idle carry, by name; null gives it back. The carry animChar reads
           (rig.armOutZ) is the widest claim, never less than the body's own.
       CBZ.humanArmGearFit(rig, key, meshes, clear)   measures the claim: the
           widest |x| of the worn meshes per 2 cm of height (body frame), and
           the smallest carry that clears it (humanArmClear, the solve armour
           already uses).
     Armour / combat kits / warlord rungs still write rig.armOutZ themselves
     (each keeps its own base); the accessor composes with them: a claim here
     is a FLOOR under whatever they set. */
  function humanArmGear(ch, key, a) {
    if (!ch || !ch.profile) return 0;
    const W = ch._armGear || (ch._armGear = {});
    if (a == null || !(a > ch.profile.armOutZ)) delete W[key]; else W[key] = +a;
    let m = -Infinity;
    for (const k in W) if (W[k] > m) m = W[k];
    ch._armGearZ = m;
    return m;
  }
  const _agM = new THREE.Matrix4(), _agV = new THREE.Vector3();
  function humanArmGearFit(ch, key, meshes, clear) {
    if (!ch || !ch.body || !ch.profile || !meshes || !meshes.length) return humanArmGear(ch, key, null);
    ch.body.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(ch.body.matrixWorld).invert();
    const bins = new Map();
    let top = -Infinity, bot = Infinity;
    // what is worn from the ribs DOWN: the hip gear the hanging forearm meets
    const TS = ch.torsoShape, yMax = TS ? TS.base + 0.5 * TS.sp : Infinity;
    for (let i = 0; i < meshes.length; i++) {
      const root = meshes[i];
      if (!root || !root.traverse) continue;
      root.updateMatrixWorld(true);
      root.traverse(function (m) {
        const pos = m.isMesh && m.geometry && m.geometry.attributes && m.geometry.attributes.position;
        if (!pos || m.visible === false) return;
        _agM.multiplyMatrices(inv, m.matrixWorld);
        const step = Math.max(1, Math.floor(pos.count / 600));          // a look, not a census: ~600 points a mesh
        for (let k = 0; k < pos.count; k += step) {
          _agV.fromBufferAttribute(pos, k).applyMatrix4(_agM);
          if (_agV.y > yMax) continue;                                   // (a shoulder mic or a badge is not in the arm's way)
          const b = Math.round(_agV.y / 0.02), ax = Math.abs(_agV.x);
          if (!(bins.get(b) >= ax)) bins.set(b, ax);
          if (_agV.y > top) top = _agV.y; if (_agV.y < bot) bot = _agV.y;
        }
      });
    }
    if (!(top > bot)) return humanArmGear(ch, key, null);
    const prof = function (y) { const b = Math.round(y / 0.02); return Math.max(bins.get(b) || 0, bins.get(b - 1) || 0, bins.get(b + 1) || 0); };
    const a = humanArmClear(ch, prof, top, bot, clear != null ? clear : 0.008);
    return humanArmGear(ch, key, a == null ? null : Math.min(a, ch.profile.armOutZ + 0.20));   // (a carry, not a pose: at most ~11 degrees more)
  }
  CBZ.humanArmGear = humanArmGear;
  CBZ.humanArmGearFit = humanArmGearFit;

  /* ---- THE HOLSTER SITS ON THE HIP -----------------------------------------
     OWNER (iPad): "the holster on the side of the player's hip is like a foot
     away from the hip. It's floating."

     The hip mount was x = -max(0.46·s, widestTorsoSlot/2 + 0.04), y 1.05·s,
     z -0.20·s, a fixed Euler. Two faults stacked on that one line:
       · "widest torso slot" is the CHEST when the body has no separate waist
         box (every adult male), so a holster at belt height was pushed out
         by the width of the ribcage plus 4 cm. Measured with the real
         sidearm: 7.4 cm of air on the average man, 9.6 on a muscular one,
         3-6 on everyone else; the gun's broad face (the slide) also stood
         canted 15° off the hip, so from behind the gap read wider still.
       · the pistol model's own origin is its grip, so even a mount ON the
         skin left the slide wherever the grip offset put it.
     Now the mount is SOLVED, per rig, from the outline above, the way the
     duty belt hangs its holster: a frame on the body's own section at the
     semantic right hip (local -X), a little behind the side seam, pushed
     out until the gun's back face clears the pelvis AND both thighs over the
     whole height it hangs. Axes: +X = the section's outward normal (the
     gun's flat lies along the hip), +Z up with a forward muzzle cant, so the
     barrel (prop -Z) points down and the grip (prop -Y) to the rear.
     userData.seat tells systems/holsterprops.js where the gun's faces go:
     its inner face `clr` off the body, its top `rise` above the belt line.
     It rides rig.body, the node the pelvis is on, so it moves with the hips;
     the thighs swing fore and aft under it (their outer extent does not move,
     which is why the solve clears them as circles round each hip joint). */
  const HIP_SEAT = {
    deg: -108,       // round the waist from the front (+x = wearer's left): right side, just behind the seam
    hang: 0.24,      // m the gun hangs below the belt line (the clear-of-body band)
    width: 0.06,     // m the gun's back face spans across the hip
    clr: 0.003,      // m of air between the gun and the body
    rise: 0.045,     // m the grip end stands above the belt line
    cant: 0.21,      // forward muzzle cant (tan): ~12°, grip to the rear
  };
  // deg: another place round the waist; off: m further out (over a duty belt); cross: the grip to the front (a cross draw)
  function hipSeatPose(rig, s, deg, off, cross) {
    const S = rig.torsoShape, P = rig.profile;
    const hs = (rig.group && rig.group.userData && rig.group.userData.humanScale) || 0.7;
    if (!S || !P || !S.pel || !S.at || !(S.pTop > 0)) return null;
    const m = 1 / hs;                                       // metres -> model units
    const top = S.pTop + 0.005 * m;                         // the belt line (the duty belt's top)
    const low = bodySection.span(rig, top - HIP_SEAT.hang * m, top, 8);
    const th = (deg == null ? HIP_SEAT.deg : deg) * Math.PI / 180;
    const p = bodySection.at(low, th), n = bodySection.normal(low, th);
    const tx = -n[2], tz = n[0];                            // horizontal tangent (u x n, u = +Y)
    // push out until every outline point under the gun's back face is behind it
    let push = 0;
    for (let j = 0; j < bodySection.NS; j++) {
      const q = low[j], dx = q[0] - p[0], dz = q[1] - p[1];
      if (Math.abs(dx * tx + dz * tz) > HIP_SEAT.width * m / 2 + 0.01) continue;
      const dn = dx * n[0] + dz * n[2];
      if (dn > push) push = dn;
    }
    push += (off || 0) * m;
    const pos = new THREE.Vector3(p[0] + n[0] * push, top, p[1] + n[2] * push);
    // front tangent: the horizontal perpendicular to n that faces +Z
    const f = new THREE.Vector3(-n[2], 0, n[0]);
    if ((f.z < 0) !== !!cross) f.negate();
    const X = new THREE.Vector3(n[0], 0, n[2]).normalize();
    const Z = new THREE.Vector3(0, 1, 0).addScaledVector(f, -HIP_SEAT.cant);   // up, butt back = muzzle forward
    Z.addScaledVector(X, -Z.dot(X)).normalize();
    const Y = new THREE.Vector3().crossVectors(Z, X).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    return { pos, q, seat: { clr: HIP_SEAT.clr * m, rise: HIP_SEAT.rise * m } };
  }
  /* ---- STOWED LONG GUNS SIT AGAINST THE BACK -------------------------------
     The old back / back2 mounts were hardcoded at z = -0.36*s and -0.42*s for
     the pre-anatomy 0.50-deep box torso (where s was 1.0). On the anatomical
     body (torsoD 0.36 male / 0.29 female, s = 1.132), those coordinates parked
     rifles 10-18 cm of air behind the back on `back` and 15-24 cm on `back2`
     — nearly a foot off the player's back.

     Now both back mounts are solved against THIS body's real back surface:
       · centered across the upper-mid back (shoulder blades), flat against the
         back plane (no 17° outward roll levering the grip/mag out into midair),
         both diagonals right-side-up (rail/optic on the upper edge, grip/mag
         hanging down, mirrored X for a clean symmetric cross);
       · charMountSeat rasterizes the rig's actual back-surface meshes (torso,
         pelvis, visible jacket, visible body armor vest) into a compact 2D
         body-space Z-buffer and seats every gun's real vertices 5 mm off the
         back — zero floating on slim/female/teen rigs, zero clipping into heavy
         shoulders, glutes, jackets, or SWAT plates;
       · back2 also clears whatever gun is currently mounted on `back` by 5 mm
         at the X crossing, so two slung rifles nest tight instead of floating
         a hardcoded extra 5 cm behind an already-floating mount. */
  const BACK_SEAT = {
    yFrac: 0.60,     // up the chest column (TS.base + yFrac * TS.sp): shoulder-blade band
    tilt: 0.52,      // rad (~30°) off vertical: clear of head above and swinging arms at the sides
    zBias: 0.35,     // balance-point blend along barrel (0.35 muzzle + 0.65 stock -> receiver sits on spine)
    clr: 0.005,      // m of air off the back / jacket / vest surface (clears 3.7 mm breathing)
    stackClr: 0.005, // m of air between back2 and back where the X crosses
  };
  const _bsStep = 0.020, _bsX0 = -0.80, _bsY0 = 0.40, _bsNX = 81, _bsNY = 111;
  const _bsGrid = new Float32Array(_bsNX * _bsNY);
  const _bsV0 = new THREE.Vector3(), _bsV1 = new THREE.Vector3(), _bsV2 = new THREE.Vector3();
  const _bsMat = new THREE.Matrix4(), _bsInvBody = new THREE.Matrix4(), _bsRestMat = new THREE.Matrix4(), _bsInvMnt = new THREE.Matrix4();
  const _bsTV = new THREE.Vector3(), _bsShift = new THREE.Vector3(), _bsInvQ = new THREE.Quaternion();
  const _bsOne = new THREE.Vector3(1, 1, 1);
  function backSeatPose(rig) {
    const S = rig && rig.torsoShape, P = rig && rig.profile;
    const hs = (rig && rig.group && rig.group.userData && rig.group.userData.humanScale) || 0.7;
    if (!S || !P || !(S.sp > 0)) return null;
    const m = 1 / hs;
    const cy = S.base + BACK_SEAT.yFrac * S.sp;
    let baseZ = typeof rig.torsoBackZ === "function" ? rig.torsoBackZ(0, cy) : -(P.torsoD || 0.36) / 2;
    if (typeof rig.torsoBackZ === "function") {
      const hw = (S.W || (P.torsoW || 0.48) / 2) * 0.45;
      for (const fx of [-1, 0, 1]) for (const fy of [0.45, 0.66, 0.80]) {
        const z = rig.torsoBackZ(fx * hw, S.base + fy * S.sp);
        if (isFinite(z) && z < baseZ) baseZ = z;
      }
    }
    const ct = Math.cos(BACK_SEAT.tilt), st = Math.sin(BACK_SEAT.tilt);
    // Natural back-slope pitch: on bodies whose lower pelvis/glutes protrude
    // further back than the shoulder blades (e.g. women), pitch the sling plane
    // slightly about body +X so the rifle hugs BOTH the shoulder blades above
    // and the glutes below instead of cantilevering 4-6 cm off the upper back.
    let slopePitch = 0;
    if (rig.skinSlots && rig.skinSlots.pelvis && rig.skinSlots.pelvis.length) {
      let pelMinZ = baseZ, pelY = S.hipY || S.pBot;
      rig.body.updateMatrixWorld(true);
      _bsInvBody.copy(rig.body.matrixWorld).invert();
      for (let m_i = 0; m_i < rig.skinSlots.pelvis.length; m_i++) {
        const pm = rig.skinSlots.pelvis[m_i];
        if (!pm || !pm.geometry || !pm.geometry.attributes || !pm.geometry.attributes.position) continue;
        pm.updateMatrixWorld(true);
        _bsMat.multiplyMatrices(_bsInvBody, pm.matrixWorld);
        const pa = pm.geometry.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          _bsV0.fromBufferAttribute(pa, i).applyMatrix4(_bsMat);
          if (_bsV0.z < pelMinZ) { pelMinZ = _bsV0.z; pelY = _bsV0.y; }
        }
      }
      if (pelMinZ < baseZ - 0.008 && cy > pelY + 0.15) {
        slopePitch = Math.min(0.18, Math.atan2(baseZ - pelMinZ, cy - pelY));
      }
    }
    const qSlope = slopePitch > 1e-4 ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), slopePitch) : null;
    // back: muzzle (-Z) up over wearer's right shoulder (-X), stock down-left (+X);
    // flat against the back (+X outward = body -Z), rail/scope (+Y) upper edge.
    const qBack = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(ct, st, 0),
      new THREE.Vector3(st, -ct, 0)
    ));
    // back2: mirrored diagonal — muzzle (-Z) up over wearer's left shoulder (+X),
    // stock down-right (-X); flat against the back (-X outward = body -Z), rail (+Y) upper edge.
    const qBack2 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(-ct, st, 0),
      new THREE.Vector3(-st, -ct, 0)
    ));
    if (qSlope) { qBack.premultiply(qSlope); qBack2.premultiply(qSlope); }
    const pos = new THREE.Vector3(0, cy, baseZ);
    return {
      back:  { pos: pos.clone(), q: qBack,  seat: { kind: "back", rig, slot: "back",  clr: BACK_SEAT.clr * m, stackClr: BACK_SEAT.stackClr * m, baseZ } },
      back2: { pos: pos.clone(), q: qBack2, seat: { kind: "back", rig, slot: "back2", clr: BACK_SEAT.clr * m, stackClr: BACK_SEAT.stackClr * m, baseZ } },
    };
  }
  function _bsStampTri(a, b, c) {
    if (a.z > 0.06 && b.z > 0.06 && c.z > 0.06) return;
    let ix = Math.round((a.x - _bsX0) / _bsStep), iy = Math.round((a.y - _bsY0) / _bsStep);
    if (ix >= 0 && ix < _bsNX && iy >= 0 && iy < _bsNY && a.z < _bsGrid[iy * _bsNX + ix]) _bsGrid[iy * _bsNX + ix] = a.z;
    ix = Math.round((b.x - _bsX0) / _bsStep); iy = Math.round((b.y - _bsY0) / _bsStep);
    if (ix >= 0 && ix < _bsNX && iy >= 0 && iy < _bsNY && b.z < _bsGrid[iy * _bsNX + ix]) _bsGrid[iy * _bsNX + ix] = b.z;
    ix = Math.round((c.x - _bsX0) / _bsStep); iy = Math.round((c.y - _bsY0) / _bsStep);
    if (ix >= 0 && ix < _bsNX && iy >= 0 && iy < _bsNY && c.z < _bsGrid[iy * _bsNX + ix]) _bsGrid[iy * _bsNX + ix] = c.z;
    const minX = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - _bsX0) / _bsStep));
    const maxX = Math.min(_bsNX - 1, Math.ceil((Math.max(a.x, b.x, c.x) - _bsX0) / _bsStep));
    const minY = Math.max(0, Math.floor((Math.min(a.y, b.y, c.y) - _bsY0) / _bsStep));
    const maxY = Math.min(_bsNY - 1, Math.ceil((Math.max(a.y, b.y, c.y) - _bsY0) / _bsStep));
    const d00 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(d00) < 1e-8) return;
    const invD = 1 / d00;
    for (let gy = minY; gy <= maxY; gy++) {
      const py = _bsY0 + gy * _bsStep;
      const row = gy * _bsNX;
      for (let gx = minX; gx <= maxX; gx++) {
        const px = _bsX0 + gx * _bsStep;
        const w1 = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) * invD;
        const w2 = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) * invD;
        const w3 = 1 - w1 - w2;
        if (w1 >= -0.05 && w2 >= -0.05 && w3 >= -0.05) {
          const z = w1 * a.z + w2 * b.z + w3 * c.z;
          const k = row + gx;
          if (z < _bsGrid[k]) _bsGrid[k] = z;
        }
      }
    }
  }
  function _bsRasterMeshes(meshes, toBody) {
    for (let m = 0; m < meshes.length; m++) {
      const o = meshes[m];
      if (!o || !o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) continue;
      o.updateMatrixWorld(true);
      _bsMat.multiplyMatrices(toBody, o.matrixWorld);
      const pa = o.geometry.attributes.position;
      const idx = o.geometry.index ? o.geometry.index.array : null;
      const n = idx ? idx.length : pa.count;
      for (let i = 0; i < n; i += 3) {
        _bsV0.fromBufferAttribute(pa, idx ? idx[i] : i).applyMatrix4(_bsMat);
        _bsV1.fromBufferAttribute(pa, idx ? idx[i + 1] : i + 1).applyMatrix4(_bsMat);
        _bsV2.fromBufferAttribute(pa, idx ? idx[i + 2] : i + 2).applyMatrix4(_bsMat);
        _bsStampTri(_bsV0, _bsV1, _bsV2);
      }
    }
  }
  function _bsSample(x, y, rad) {
    const ix = Math.round((x - _bsX0) / _bsStep), iy = Math.round((y - _bsY0) / _bsStep);
    let best = Infinity;
    for (let dy = -rad; dy <= rad; dy++) {
      const yy = iy + dy;
      if (yy < 0 || yy >= _bsNY) continue;
      const row = yy * _bsNX;
      for (let dx = -rad; dx <= rad; dx++) {
        const xx = ix + dx;
        if (xx < 0 || xx >= _bsNX) continue;
        const z = _bsGrid[row + xx];
        if (z < best) best = z;
      }
    }
    return best;
  }
  function seatBackProp(mount, prop, fit, out) {
    const rig = fit.rig;
    if (!rig || !rig.body) return out.set(0, 0, 0);
    // Always solve against the standing rest mount pose so swapping a gun while
    // prone never bakes slingPose's temporary rotation into prop.position.
    const rest = (mount.userData && mount.userData.slingRest) || { p: mount.position, q: mount.quaternion };
    prop.updateMatrixWorld(true);
    _seatInv.copy(prop.matrixWorld).invert();
    _seatBox.makeEmpty();
    const pts = [];
    const sc = prop.scale;
    const sampleStep = 0.035; // sample long box/barrel faces so no flat span bridges a curve (e.g. glutes)
    prop.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      _seatM.multiplyMatrices(_seatInv, o.matrixWorld);
      const p = o.geometry.attributes.position;
      const idx = o.geometry.index ? o.geometry.index.array : null;
      const n = idx ? idx.length : p.count;
      for (let i = 0; i < p.count; i++) {
        _seatV.fromBufferAttribute(p, i).applyMatrix4(_seatM);
        _seatBox.expandByPoint(_seatV);
        pts.push(_seatV.x, _seatV.y, _seatV.z);
      }
      for (let i = 0; i < n; i += 3) {
        _bsV0.fromBufferAttribute(p, idx ? idx[i] : i).applyMatrix4(_seatM);
        _bsV1.fromBufferAttribute(p, idx ? idx[i + 1] : i + 1).applyMatrix4(_seatM);
        _bsV2.fromBufferAttribute(p, idx ? idx[i + 2] : i + 2).applyMatrix4(_seatM);
        const e01 = Math.hypot((_bsV1.x - _bsV0.x) * sc.x, (_bsV1.y - _bsV0.y) * sc.y, (_bsV1.z - _bsV0.z) * sc.z);
        const e12 = Math.hypot((_bsV2.x - _bsV1.x) * sc.x, (_bsV2.y - _bsV1.y) * sc.y, (_bsV2.z - _bsV1.z) * sc.z);
        const e20 = Math.hypot((_bsV0.x - _bsV2.x) * sc.x, (_bsV0.y - _bsV2.y) * sc.y, (_bsV0.z - _bsV2.z) * sc.z);
        const maxE = Math.max(e01, e12, e20);
        if (maxE <= sampleStep) continue;
        const k = Math.min(12, Math.ceil(maxE / sampleStep));
        for (let a = 0; a <= k; a++) {
          for (let b = 0; b <= k - a; b++) {
            if ((a === 0 && b === 0) || (a === k && b === 0) || (a === 0 && b === k)) continue;
            const u = a / k, v = b / k, w = 1 - u - v;
            pts.push(
              u * _bsV0.x + v * _bsV1.x + w * _bsV2.x,
              u * _bsV0.y + v * _bsV1.y + w * _bsV2.y,
              u * _bsV0.z + v * _bsV1.z + w * _bsV2.z
            );
          }
        }
      }
    });
    if (_seatBox.isEmpty()) return out.set(0, 0, 0);
    const mn = _seatBox.min, mx = _seatBox.max;
    const offY = -(mn.y + mx.y) / 2 * sc.y;
    const offZ = -(mn.z * BACK_SEAT.zBias + mx.z * (1 - BACK_SEAT.zBias)) * sc.z;

    // 1) Rasterize the body's real back surface (torso + pelvis + worn jacket + armor vests).
    rig.body.updateMatrixWorld(true);
    _bsInvBody.copy(rig.body.matrixWorld).invert();
    _bsGrid.fill(Infinity);
    const bodyMeshes = [];
    if (rig.skinSlots) {
      if (rig.skinSlots.torso) for (let i = 0; i < rig.skinSlots.torso.length; i++) bodyMeshes.push(rig.skinSlots.torso[i]);
      if (rig.skinSlots.pelvis) for (let i = 0; i < rig.skinSlots.pelvis.length; i++) bodyMeshes.push(rig.skinSlots.pelvis[i]);
    }
    if (rig._jacketMesh && rig._jacketMesh.visible) bodyMeshes.push(rig._jacketMesh);
    const kids = rig.body.children;
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i], ak = c && c.isMesh && c.visible && c.userData && c.userData.armorKind;
      if (ak === "vest" || ak === "vestHi") bodyMeshes.push(c);
    }
    _bsRasterMeshes(bodyMeshes, _bsInvBody);

    let dz = Infinity, hits = 0;
    for (let i = 0; i < pts.length; i += 3) {
      _bsTV.set(pts[i] * sc.x, pts[i + 1] * sc.y + offY, pts[i + 2] * sc.z + offZ).applyQuaternion(rest.q).add(rest.p);
      const sz = _bsSample(_bsTV.x, _bsTV.y, 1);
      if (sz < Infinity) {
        hits++;
        const req = sz - fit.clr - _bsTV.z;
        if (req < dz) dz = req;
      }
    }

    // 2) For back2, also clear the primary stowed gun mounted on `back` where they cross.
    if (fit.slot === "back2" && rig._mounts && rig._mounts.back) {
      const b1Mount = rig._mounts.back;
      const b1Meshes = [];
      for (let i = 0; i < b1Mount.children.length; i++) {
        const c = b1Mount.children[i];
        if (!c || c === prop || !c.visible || (c.userData && c.userData.isMount)) continue;
        c.traverse((o) => { if (o.isMesh && o.visible) b1Meshes.push(o); });
      }
      if (b1Meshes.length) {
        b1Mount.updateMatrixWorld(true);
        const r1 = (b1Mount.userData && b1Mount.userData.slingRest) || { p: b1Mount.position, q: b1Mount.quaternion };
        _bsRestMat.compose(r1.p, r1.q, _bsOne);
        _bsInvMnt.copy(b1Mount.matrixWorld).invert();
        _bsInvMnt.premultiply(_bsRestMat);
        _bsGrid.fill(Infinity);
        _bsRasterMeshes(b1Meshes, _bsInvMnt);
        for (let i = 0; i < pts.length; i += 3) {
          _bsTV.set(pts[i] * sc.x, pts[i + 1] * sc.y + offY, pts[i + 2] * sc.z + offZ).applyQuaternion(rest.q).add(rest.p);
          const sz = _bsSample(_bsTV.x, _bsTV.y, 1);
          if (sz < Infinity) {
            hits++;
            const req = sz - fit.stackClr - _bsTV.z;
            if (req < dz) dz = req;
          }
        }
      }
    }

    if (!hits || !isFinite(dz)) {
      let maxZ = -Infinity;
      for (let i = 0; i < pts.length; i += 3) {
        _bsTV.set(pts[i] * sc.x, pts[i + 1] * sc.y + offY, pts[i + 2] * sc.z + offZ).applyQuaternion(rest.q).add(rest.p);
        if (_bsTV.z > maxZ) maxZ = _bsTV.z;
      }
      dz = isFinite(maxZ) ? fit.baseZ - fit.clr - maxZ : 0;
    }
    _bsInvQ.copy(rest.q).invert();
    _bsShift.set(0, 0, dz).applyQuaternion(_bsInvQ);
    return out.set(_bsShift.x, offY + _bsShift.y, offZ + _bsShift.z);
  }
  /* Where a prop hung on a SEATED mount goes inside it:
     · hip: inner face (min X) `clr` off the body, top end (max Z) `rise` above
       the belt line, centred across the hip.
     · back / back2: centred across the shoulder blades, inner face `clr` off
       the rig's real back surface (and `stackClr` behind `back` for `back2`).
     Measured from the prop's own vertices with its scale applied (a weapon
     added tomorrow is seated by construction); a mount with no seat leaves the
     prop at its origin. Writes and returns `out`. */
  const _seatBox = new THREE.Box3(), _seatV = new THREE.Vector3(), _seatInv = new THREE.Matrix4(), _seatM = new THREE.Matrix4();
  function charMountSeat(mount, prop, out) {
    out = out || new THREE.Vector3();
    const fit = mount && mount.userData && mount.userData.seat;
    if (!fit || !prop) return out.set(0, 0, 0);
    if (fit.kind === "back") return seatBackProp(mount, prop, fit, out);
    prop.updateMatrixWorld(true);
    _seatInv.copy(prop.matrixWorld).invert();
    _seatBox.makeEmpty();
    prop.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      _seatM.multiplyMatrices(_seatInv, o.matrixWorld);
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) _seatBox.expandByPoint(_seatV.fromBufferAttribute(p, i).applyMatrix4(_seatM));
    });
    if (_seatBox.isEmpty()) return out.set(0, 0, 0);
    const sc = prop.scale, mn = _seatBox.min, mx = _seatBox.max;
    return out.set(fit.clr - mn.x * sc.x, -(mn.y + mx.y) / 2 * sc.y, fit.rise - mx.z * sc.z);
  }
  CBZ.charMountSeat = charMountSeat;
  function charMounts(rig) {
    if (!rig || !rig.body) return null;
    if (rig._mounts) return rig._mounts;
    const mk = (px, py, pz, ex, ey, ez) => {
      const m = new THREE.Group();
      m.position.set(px, py, pz);
      m.rotation.set(ex, ey, ez);
      m.userData.isMount = true;   // non-empty userData: batching spares it
      rig.body.add(m);
      return m;
    };
    // Mount heights were authored against the adult male torso. Re-anchor them
    // on THIS body's torso column so a stowed rifle rides a shorter back
    // instead of hovering behind the head; s is 1 for the adult, so every
    // existing rig keeps the exact hand-tuned numbers above.
    const pf = rig.profile;
    const s = pf ? (pf.legUp + pf.legLo + pf.torsoH) / (0.95 + 0.95) : 1;
    rig._mounts = {
      back:  mk(-0.14 * s, 1.44 * s, -0.36 * s, 1.571, -0.698, -1.271),
      back2: mk( 0.14 * s, 1.38 * s, -0.42 * s, 1.571,  0.698, -1.271),
      // semantic right = local -X (makeCharacter's shoulder roots); the
      // fallback is only for a rig with no shaped torso to solve against
      hip:   mk(-0.46 * s, 1.05 * s, -0.20 * s, -1.781, 0.26, Math.PI),
      s,     // the torso-column scale every mount was re-anchored by (entities/keycard.js reads it)
    };
    const backSeat = backSeatPose(rig);
    if (backSeat) {
      rig._mounts.back.position.copy(backSeat.back.pos);
      rig._mounts.back.quaternion.copy(backSeat.back.q);
      rig._mounts.back.userData.seat = backSeat.back.seat;
      rig._mounts.back2.position.copy(backSeat.back2.pos);
      rig._mounts.back2.quaternion.copy(backSeat.back2.q);
      rig._mounts.back2.userData.seat = backSeat.back2.seat;
    }
    const seat = hipSeatPose(rig, s);
    if (seat) {
      rig._mounts.hip.position.copy(seat.pos);
      rig._mounts.hip.quaternion.copy(seat.q);
      rig._mounts.hip.userData.seat = seat.seat;
    }
    for (const k in SLING) {
      const m = rig._mounts[k], d = SLING[k];
      m.userData.slingRest = { p: m.position.clone(), q: m.quaternion.clone() };
      m.userData.slingFlat = {
        p: m.position.clone().add(new THREE.Vector3(d.dx * s, d.dy * s, d.dz * s)),
        q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), d.rz).multiply(m.quaternion),
      };
      m.userData.slingK = 0;
    }
    return rig._mounts;
  }
  /* ---- A SLING GIVES --------------------------------------------------------
     The back mounts above are a rifle hanging from a sling on a STANDING body:
     muzzle up past the shoulder. Go prone and the head tips ~1.4 rad back over
     those shoulders to look down-range (PRONE_NECK_ARMED), straight into the
     muzzle end — measured 14.8 mm of sniper through the back of the skull. A
     real slung rifle does not stay stood up on a man lying flat: it slides
     down and rolls to lie ACROSS the shoulder blades, muzzle out past the
     shoulder instead of over it. So both long-gun mounts swing toward
     horizontal about the back's own normal (body Z) and slide toward the
     hips, blended by how far the body is down (_proneB, damped above every
     early return in animCharBody). A STANDING head tipped back (the audit's
     lookUp / turnUp) was measured clear with the upright sling, so it does not
     move it. The hip holster is a belt, not a sling, and does not move. */
  const SLING = {
    back:  { rz:  0.62, dx: -0.02, dy: -0.10, dz: -0.02 },
    back2: { rz: -0.62, dx:  0.02, dy: -0.10, dz: -0.02 },
  };
  function slingPose(rig) {
    const M = rig._mounts;
    let k = rig._proneB || 0;
    if (k < 1e-3) k = 0;
    for (const key in SLING) {
      const m = M[key], u = m.userData;
      if (!u.slingRest || Math.abs(u.slingK - k) < 1e-4) continue;
      u.slingK = k;
      m.position.lerpVectors(u.slingRest.p, u.slingFlat.p, k);
      m.quaternion.copy(u.slingRest.q).slerp(u.slingFlat.q, k);
    }
  }

  /* ---- A HELD GUN RESTS ON THE GROUND, IT DOES NOT SINK INTO IT ----------
     OWNER: "the gun should respect the ground too."

     There was already a solve for this and it could not win, because it only
     ever rotated the barrel's DIRECTION (systems/holsterprops.js →
     CBZ.weaponPhysics.clearDirection). Two things a direction cannot fix:
       (a) A GUN IS NOT A RAY. The M249 hangs an ammo box and a pair of bipod
           legs 0.267 m BELOW its own barrel axis at the drawn scale; a sniper
           hangs a magazine and a pistol grip. Hold the axis a token 0.05 m off
           the deck and the box is still a quarter-metre in the dirt. The one
           honest question is where the model's LOWEST VERTEX is, and that is
           measured here — from the prop's own geometry, so a weapon added
           tomorrow is covered by construction and no table lists a gun.
       (b) A HAND CAN BE UNDER THE FLOOR. Prone put the socket 0.446 m below
           the surface (see PRONE_ARM_PITCH). From there the direction solve
           can only pitch the barrel at the sky — measured 80° — which is how
           a rifle ended up planted in the ground like a fence post. Position
           is the missing degree of freedom, so this pass moves the SOCKET.

     The solve, once per frame for the player's rig only:
       bottom = propWorldY + (centre·q).y − Σ|R[1][j]|·half[j]      (its real
                lowest point at this orientation — the wpMeasureSpan identity
                systems/actorweapons.js already uses on a dropped gun)
       lift   = groundUnderItsOwnFOOTPRINT + CLEAR − bottom
     Sampled at five points across the weapon's world AABB, NOT under the
     hand: a 1.4 m gun lying across a kerb or down a slope is judged at both
     ends, which is the slope case the owner asked for.

     A DEPLOYED BIPOD IS THE ONE CASE THAT ALSO PULLS DOWN. Everything else
     may only ever be LIFTED (a gun floating because its owner is on a step is
     a lesser sin than a gun in the dirt, and a two-way solve on a walking
     body would bob the weapon). When fpsmode says the legs are loaded and the
     model actually has legs, the gun is driven ONTO the surface instead — that
     is what makes a prone M249 read as deployed rather than as a rifle held
     near the floor. One notion of "supported", owned by fpsmode; this file
     only asks.

     Cost: the local bounds are measured ONCE per prop and cached on it; the
     per-frame work is one quaternion, nine multiplies and five floor samples
     (CBZ.floorAt is ~0.14 µs since the terrain match landed), for ONE rig. */
  const GUN_REST_CLEAR = 0.025;    // m of air under the lowest vertex
  const GUN_REST_FEET = 0.002;     // …but a deployed bipod's feet are ON the ground
  const GUN_FOOT_PAD = 0.010;      // model units from a bipod foot point to its sole (lmg.js foot box)
  const GUN_REST_MAX_UP = 0.60;    // never levitate a gun further than this
  // …nor bury the hand chasing a bipod. Measured: a 34% grade drops the ground
  // 0.28 m across a prone shooter's forward reach, so the cap has to clear that
  // or the steepest playable hillside clips a muzzle.
  const GUN_REST_MAX_DOWN = 0.32;
  const _grPos = new THREE.Vector3();
  const _grScale = new THREE.Vector3();
  const _grQ = new THREE.Quaternion();
  const _grHandQ = new THREE.Quaternion();
  const _grCentre = new THREE.Vector3();
  const _grHalf = new THREE.Vector3();
  const _grAxis = new THREE.Vector3();
  const _grDelta = new THREE.Vector3();
  const _grInv = new THREE.Matrix4();
  const _grRel = new THREE.Matrix4();
  const _grCorner = new THREE.Vector3();
  const _grBox = new THREE.Box3();
  const _grStats = { solves: 0, lifted: 0, rested: 0, maxLift: 0, maxDrop: 0, sunk: 0, residual: 0,
                     last: { floor: 0, bottom: 0, need: 0, deployed: false, eY: 0, prop: null, kids: 0 } };

  function gunFloorAt(x, z, fromY) {
    if (CBZ.groundAt) {
      try { const y = CBZ.groundAt(x, z, fromY); if (isFinite(y)) return y; } catch (e) {}
    }
    if (CBZ.floorAt) {
      try { const y = CBZ.floorAt(x, z); if (isFinite(y)) return y; } catch (e) {}
    }
    return 0;
  }
  // Geometry bounds in the prop's OWN unscaled local frame, measured once.
  // (Its world scale is folded in per frame, so a rig that rescales — a child
  // body, a studio turntable — never needs a re-measure.)
  function gunLocalBounds(prop) {
    let c = prop.userData && prop.userData._restBounds;
    if (c) return c;
    if (prop.userData && prop.userData._restNone) return null;
    prop.updateWorldMatrix(true, true);
    _grInv.copy(prop.matrixWorld).invert();
    _grBox.makeEmpty();
    prop.traverse(function (o) {
      const geo = o.geometry;
      if (!geo) return;
      if (!geo.boundingBox && geo.computeBoundingBox) geo.computeBoundingBox();
      const b = geo.boundingBox;
      if (!b || b.isEmpty()) return;
      _grRel.multiplyMatrices(_grInv, o.matrixWorld);
      for (let i = 0; i < 8; i++) {
        _grCorner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z);
        _grBox.expandByPoint(_grCorner.applyMatrix4(_grRel));
      }
    });
    if (_grBox.isEmpty()) {
      prop.userData = prop.userData || {};
      prop.userData._restNone = true;      // a prop with no geometry is not a gun
      return null;
    }
    _grBox.getCenter(_grCentre);
    _grBox.getSize(_grHalf);
    c = { cx: _grCentre.x, cy: _grCentre.y, cz: _grCentre.z,
          hx: _grHalf.x / 2, hy: _grHalf.y / 2, hz: _grHalf.z / 2 };
    prop.userData = prop.userData || {};
    prop.userData._restBounds = c;
    return c;
  }
  /* The drawn weapon on this rig's hand socket, or null.
     THE TEST IS `weaponId`, NOT `visible`, and that is not fussiness: the
     socket carries TWO children in city play — the prop CBZ.buildActorWeapon
     stamped with a weaponId (what holsterprops.js orients and what you SEE)
     and systems/fpsmode.js's legacy `carriedGun`, a plain Group that
     holsterprops hides at onAlways(54), i.e. AFTER this pass has already run
     for the frame. Measuring on `visible` therefore sampled the LEGACY group,
     whose 1.70 m unoriented span put its "lowest vertex" 0.7 m under the hand
     and levitated every prone gun by 0.48 m. Measured, not guessed — the
     preset dumped `[Group:hid:dy1.70 | lmg:vis:dy0.46]` and the fault fell out. */
  function heldGunProp(socket) {
    if (!socket) return null;
    const kids = socket.children;
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      if (k.visible && k.userData && k.userData.weaponId && k.children && k.children.length) return k;
    }
    return null;
  }
  function gunGroundRest(ch, dt) {
    const socket = ch.sockets && (ch.sockets.thirdPersonWeapon || ch.sockets.weapon);
    if (!socket) return;
    if (!socket.userData._restBase) socket.userData._restBase = socket.position.clone();
    const base = socket.userData._restBase;
    const drawn = heldGunProp(socket);
    // Publish what the prone pose branch keys its arms off (a body with empty
    // hands must not hold them at gun height). Deliberately read BEFORE the
    // solve's own flag: whether there is a gun in the hand is a fact about the
    // rig, not a feature of the ground solve, so CHAR_GUN_GROUND_REST=false
    // must not silently flatten the prone firing posture too.
    ch._gunPoseK = damp(ch._gunPoseK || 0, drawn ? 1 : 0, 10, dt);
    const prop = (CBZ.CONFIG && CBZ.CONFIG.CHAR_GUN_GROUND_REST === false) ? null : drawn;
    // `need` below is measured off the gun WHERE IT IS, i.e. with last frame's
    // offset already applied, so the new target is prev + need. Solving for
    // `need` alone is a feedback loop that converges on HALF the correction —
    // which reads as "the fix almost worked", the worst kind of bug to chase.
    const prevLift = ch._gunRestY || 0;
    let want = 0;
    if (prop) {
      const b = gunLocalBounds(prop);
      if (b) {
        _grStats.solves++;
        prop.updateWorldMatrix(true, false);
        prop.matrixWorld.decompose(_grPos, _grQ, _grScale);
        _grCentre.set(b.cx * _grScale.x, b.cy * _grScale.y, b.cz * _grScale.z).applyQuaternion(_grQ);
        const hx = Math.abs(b.hx * _grScale.x), hy = Math.abs(b.hy * _grScale.y), hz = Math.abs(b.hz * _grScale.z);
        // vertical / horizontal half-extents of the ORIENTED box, in world
        const eY = Math.abs(_grAxis.set(1, 0, 0).applyQuaternion(_grQ).y) * hx +
                   Math.abs(_grAxis.set(0, 1, 0).applyQuaternion(_grQ).y) * hy +
                   Math.abs(_grAxis.set(0, 0, 1).applyQuaternion(_grQ).y) * hz;
        const eX = Math.abs(_grAxis.set(1, 0, 0).applyQuaternion(_grQ).x) * hx +
                   Math.abs(_grAxis.set(0, 1, 0).applyQuaternion(_grQ).x) * hy +
                   Math.abs(_grAxis.set(0, 0, 1).applyQuaternion(_grQ).x) * hz;
        const eZ = Math.abs(_grAxis.set(1, 0, 0).applyQuaternion(_grQ).z) * hx +
                   Math.abs(_grAxis.set(0, 1, 0).applyQuaternion(_grQ).z) * hy +
                   Math.abs(_grAxis.set(0, 0, 1).applyQuaternion(_grQ).z) * hz;
        const cxW = _grPos.x + _grCentre.x, czW = _grPos.z + _grCentre.z;
        let bottom = _grPos.y + _grCentre.y - eY;
        const from = _grPos.y + _grCentre.y + eY + 0.4;
        let floor = gunFloorAt(cxW, czW, from);
        floor = Math.max(floor, gunFloorAt(cxW + eX, czW + eZ, from));
        floor = Math.max(floor, gunFloorAt(cxW - eX, czW - eZ, from));
        floor = Math.max(floor, gunFloorAt(cxW + eX, czW - eZ, from));
        floor = Math.max(floor, gunFloorAt(cxW - eX, czW + eZ, from));
        // a DEPLOYED bipod is the only case that also settles DOWN onto the
        // surface; everything else may only ever be lifted out of it.
        const bip = prop.userData && prop.userData.bipod;
        const deployed = !!(ch.aimBipod && bip);
        /* …and once lmg.js has the legs fully out, the FEET are what stand on
           the deck, judged at the feet. The oriented box above is a bound, and
           on a gun tipped even 3 degrees its "lowest corner" is a point under
           the stock that does not exist — measured, it held the real feet
           64 mm in the air. Mid-swing the box is used (re-measured as the legs
           move), so the gun rides up onto the legs as they unfold. */
        if (deployed && bip.feet && bip.deployed >= 1) {
          bottom = Infinity; floor = -Infinity;
          for (let i = 0; i < bip.feet.length; i++) {
            _grCorner.copy(bip.feet[i]).applyMatrix4(prop.matrixWorld);
            bottom = Math.min(bottom, _grCorner.y - GUN_FOOT_PAD * _grScale.y);
            floor = Math.max(floor, gunFloorAt(_grCorner.x, _grCorner.z, _grCorner.y + 0.4));
          }
        }
        const need = floor + (deployed ? GUN_REST_FEET : GUN_REST_CLEAR) - bottom;
        want = deployed ? prevLift + need : Math.max(0, prevLift + need);
        if (need > 0.02) _grStats.sunk++;
        // THE PINNABLE NUMBER. `sunk` is the raw fault rate BEFORE correction
        // and it will always be non-zero (a pose transition is allowed one
        // frame in the dirt); this is how deep the gun was still buried once
        // the offset had settled, and it is the thing that must stay at zero.
        if (Math.abs(prevLift - want) < 0.01 && need > _grStats.residual) _grStats.residual = need;
        if (want > _grStats.maxLift) _grStats.maxLift = want;
        if (-want > _grStats.maxDrop) _grStats.maxDrop = -want;
        if (deployed) _grStats.rested++; else if (want > 0) _grStats.lifted++;
        const L = _grStats.last;   // reused, never reallocated — this runs every frame
        L.floor = floor; L.bottom = bottom; L.need = need; L.deployed = deployed;
        L.eY = eY; L.prop = prop.userData.weaponId || "?"; L.kids = socket.children.length;
      }
    }
    want = Math.max(-GUN_REST_MAX_DOWN, Math.min(GUN_REST_MAX_UP, want));
    // rise fast (a gun in the dirt is a bug the eye catches), settle slower
    ch._gunRestY = damp(prevLift, want, want > prevLift ? 18 : 9, dt);
    if (Math.abs(ch._gunRestY) < 1e-4) ch._gunRestY = 0;
    /* THE LIFT RIDES THE ARM, NEVER THE SOCKET. This pass used to translate
       the weapon socket inside the hand by the lift, and every hold that
       seats the gun off its OWN cached solve (systems/actorweapons.js
       CBZ.gunHold: the low-ready and ready poses the player copies each frame)
       then wrote the gun's local transform back relative to that displaced
       socket: the rifle left the fist by the whole lift. A teen crouched at
       low ready with a long gun had the stock on the ground, the lift wound up
       to 0.5 m and the gun floated 60 cm out of both hands
       (tools/gun-hold-check.mjs, carry-crouch). The hands are what hold the
       gun up off the ground, so the lift is published here and spent on the
       WRIST (CBZ.gunHold.fire's `lift`, and gunhands.js after the cached
       hold): the fist comes up and the gun comes up in it. The socket stays
       where the rig built it. */
    if (socket.position.x !== base.x || socket.position.y !== base.y || socket.position.z !== base.z) {
      socket.position.copy(base);
    }
  }
  /* Ratchet: `sunk` counts frames the drawn weapon's lowest vertex was still
     below the ground BEFORE this pass corrected it — it is the raw fault rate
     and may only ever be read alongside `lifted`/`rested`, which are the
     corrections. `maxLift` is the deepest hole this solve had to climb out of
     (metres); anything approaching GUN_REST_MAX_UP means a POSE is wrong and
     this pass is papering over it, which is exactly what the prone arms were
     doing before PRONE_ARM_PITCH was solved. */
  CBZ.charGunRestAudit = function () {
    return {
      solves: _grStats.solves, sunk: _grStats.sunk,
      lifted: _grStats.lifted, rested: _grStats.rested,
      // metres the SETTLED gun was still below ground — pin this at 0
      residual: Math.round(_grStats.residual * 1000) / 1000,
      maxLift: Math.round(_grStats.maxLift * 1000) / 1000,
      maxDrop: Math.round(_grStats.maxDrop * 1000) / 1000,
      clear: GUN_REST_CLEAR, capUp: GUN_REST_MAX_UP, capDown: GUN_REST_MAX_DOWN,
      live: !!(CBZ.playerChar && CBZ.playerChar._gunRestY != null),
      restY: CBZ.playerChar ? (CBZ.playerChar._gunRestY || 0) : null,
      // the last solve's raw terms, so a tool can see WHICH prop was measured,
      // where its lowest vertex was and what surface it was answering to
      last: _grStats.solves ? _grStats.last : null,
    };
  };

  /* THE RATCHET for "a character is a BODY, never a resized adult" lives in
     city/childhood.js as CBZ.childBodyAudit() — `faked` counts live peds whose
     group.scale still deviates from 1, and it is pinned at zero in the math
     gate. It is deliberately NOT duplicated here: this file had a rig-level
     version of the same count for a while, and two ratchets measuring one
     invariant is precisely the parallel bookkeeping the BLOCK LAW kills. The
     rig's job is to make the real body cheap to build; childhood.js's job is to
     prove nobody is faking one. */

  /* EVERY PERSON IN ONE PLACE. Whoever builds a person (a pedestrian, a cop,
     a guard, an inmate, the warden, the player, a bot, a fighter, a medic, a
     player on the network) builds them here, so this is where a person is
     known: entities/people.js gives every one of them in the world a real
     body. Each gets an id of their own (their face is seeded from it, so two
     guards built from one uniform are two men), and is held weakly: a rig the
     game lets go of is not kept alive here. */
  const RIGS = new Set();
  let personN = 0;
  const weak = typeof WeakRef === "function" ? function (o) { return new WeakRef(o); } : function (o) { return { deref: function () { return o; } }; };
  /* A HAIRCUT (a barber's chair, city/shops.js): the rig's hair rebuilt in
     another of HAIR_STYLES, on the head it already has. Both LODs, the
     hanging-length follow, and whatever a hat was doing to the old cut. */
  CBZ.charHairStyle = function (rig) {
    const hair = rig && rig.skinSlots && rig.skinSlots.hair;
    if (hair) for (let i = 0; i < hair.length; i++) if (hair[i] && hair[i].isMesh && hair[i].userData.hairS != null) return hair[i].userData.hairStyle || null;
    return null;
  };
  // the scalp under the hair he has now
  function scalpDress(rig) {
    const R = rig.faceRest, m = rig.skinSlots.hair.find((o) => o && o.isMesh && o.userData.hairS != null); if (!R || !R.v2 || !m) return;
    const top = scalpTop(m.userData.hairStyle, m.material.color ? m.material.color.getHex() : 0); if (top !== (R.top | 0)) { R.top = top; faceDress(rig); }
  }
  CBZ.charRestyleHair = function (rig, styleId) {
    const hair = rig && rig.skinSlots && rig.skinSlots.hair;
    if (!hair || !HAIR_STYLES[styleId]) return false;
    let done = false;
    for (let i = 0; i < hair.length; i++) {
      const m = hair[i];
      if (!m || !m.isMesh || m.userData.hairS == null) continue;
      const ud = m.userData;
      const cut = cutOn(styleId, ud.hairCoils), near = hairGeometry(cut, ud.hairS, false, ud.hairYoke), far = hairGeometry(cut, ud.hairS, true, ud.hairYoke);
      m.geometry = near;
      ud.hairStyle = styleId; ud.hairCut = cut;
      ud.hairLods = { near: near, far: far };
      delete ud.hairLods0;                       // (entities/headwear.js's untouched pair: the old cut's)
      const follow = !!near.userData.hairFollow;
      if (follow) m.material.morphTargets = true;
      m.updateMorphTargets();
      ud.hairFollow = follow;
      m.onBeforeRender = follow ? hairFollowRender : function () {};
      done = true;
    }
    if (done) wearHair(rig, hair);
    if (done) scalpDress(rig);
    return done;
  };
  // ..on somebody who is being looked at: a cut nobody has worn yet is woven between the steps, and he wears it when it is whole
  CBZ.charHairSoon = function (rig, styleId) {
    if (!rig || !HAIR_STYLES[styleId]) return;
    // (the cut as it is WORN: the same name in another kind of hair is another cut)
    const m = ((rig.skinSlots && rig.skinSlots.hair) || []).find((o) => o && o.isMesh && o.userData.hairS != null), has = !m || m.userData.hairStyle === styleId && m.userData.hairCut === cutOn(styleId, m.userData.hairCoils);
    const under = rig._hairNext; rig._hairNext = has ? null : styleId; if (has && m) scalpDress(rig);
    if (!rig._hairNext || under === styleId) return;
    const it = (function* () {
      for (let n = 0; n < 40 && rig._hairNext === styleId; n++) {
        const A = ASK = { f: null };
        try { CBZ.charRestyleHair(rig, styleId); rig._hairNext = null; } catch (e) { if (e !== A) throw e; } finally { ASK = null; }
        if (rig._hairNext) { yield; if (A.f.steps) yield* A.f.steps(); else A.f(); yield; }
        // (and the hair pressed under his hat: whole it was a tenth of a second on a phone)
        else if (rig._hw && CBZ.headwear) { const back = () => CBZ.headwear.setHidden(rig, "groom", false); if (CBZ.inPieces && CBZ.game && CBZ.game.state === "playing" && !CBZ.cardUp) yield* CBZ.charParts(back); else back(); }
      }
    })();
    if (it.next().done) return;
    if (Array.isArray(CBZ.lookShapeLater)) { CBZ.lookShapeLater.push(it); return; }          // (he is being dressed unseen: his hair with the rest of it, peds.js cityTailorLook)
    if (CBZ.inPieces && CBZ.game && CBZ.game.state === "playing") CBZ.inPieces(it, { name: "hair" }); else while (!it.next().done);
  };

  /* WHAT A LIFE HAS DONE TO A BODY (the wardrobe's `groom`, city/outfits.js).
     A man who sleeps in the street is not a clean face in a dirty coat: the
     hair is matted, the beard was never cut, the teeth went, the eyes are in
     dark rings, he is bent and one leg drags. All of it is this body's own
     shapes swapped for others that are as shared as they were: no new draw but
     the beard's, on a man who had none.
       hair     a HAIR_STYLES id        hairHex, beardHex   colours
       beard    a beard style (men)     teeth  "bad"
       life     2 hard living, 3 in a hood's shadow, 6 hard living and an old scar
                (headGeometry's shade)
       blind    -1 / 1 the eye on that side has gone white
       tic      "mutter" talks to nobody, "twitch", "stare" (systems/facial.js)
       stoop    rad he is bent forward  limp   {side, sev} an old one
       lip      a painted mouth (the stage)
     null puts back what he was built with (a pooled body is somebody else now). */
  CBZ.charGroom = function (rig, g) {
    const s = rig && rig.skinSlots, R = rig && rig.faceRest, F = rig && rig.face;
    if (!s || !R || !R.v2 || !F || rig.child || R.form === "c" || R.form === "t") return false;
    let was = rig._groom0;
    if (!g && !was) return false;
    const hair = (s.hair || [])[0], bd = (s.beard || (s.beard = []))[0];
    if (!was) was = rig._groom0 = { id: R.id, eye: F.eyeL.material, hair: CBZ.charHairStyle(rig), hairMat: hair && hair.material, browMat: F.brow && F.brow.material, beard: R.beard, beardMat: bd && bd.material, shade: R.shade, grown: R.grown };
    if (rig._groomed === g) return true;
    rig._groomed = g || null;
    // hair
    const style = g && g.hair || was.hair, hex = g && g.hairHex != null ? g.hairHex : null;
    if (hair && style && CBZ.charHairStyle(rig) !== style) CBZ.charRestyleHair(rig, style);
    if (hair) { if (hex != null) hair.material = cmat(hex, { hair: true }); else if (was.hairMat) hair.material = was.hairMat; }
    if (F.brow) F.brow.material = hex != null ? browMat(browTone(hex, rig.skinTone)) : was.browMat;
    // beard (one on a man who had none is one part more)
    const want = g && g.beard && R.form === "m" ? g.beard : null;
    const beardHex = g && g.beardHex != null ? g.beardHex : hex != null ? hex : was.hairMat && was.hairMat.color ? was.hairMat.color.getHex() : 0x4a3526;
    R.beard = beardHas(want) ? beardStyle(want, R.coily) : want ? null : was.beard;
    if (R.beard && !bd) { const b = new THREE.Mesh(beardGeometry(R.beard, R.form), null); b.castShadow = false; b.name = "beard"; (rig.neck.getObjectByName("face") || rig.neck).add(b); s.beard.push(b); if (rig.detail) rig.detail.push(b); }
    if (s.beard[0]) { s.beard[0].visible = !!R.beard; s.beard[0].material = beardHas(want) || !was.beardMat ? cmat(beardHex, { hair: true }) : was.beardMat; }
    if (rig._hw && CBZ.headwear) CBZ.headwear.setHidden(rig, "groom", false);      // (under the hat he has on: the new hair is not pressed yet)
    // the skin, a painted mouth, the teeth
    R.shade = g && g.life ? g.life : want === "stubble" ? 1 : was.shade;
    R.grown = want ? beardGrown(want, beardHex) : was.grown;
    scalpDress(rig);
    R.id = g && g.lip != null && R.form === "f" ? FC.painted(was.id, lumOf(g.lip) < 0.22 ? 3 : 2) : was.id; R.K = FC.solve(R.id);
    const M = rig.mouthIn, kind = g && (g.teeth === "bad" || g.teeth === "gold") ? g.teeth : "";
    if (M && M.teethUp && (rig._teeth || "") !== kind) { rig._teeth = kind; M.teethUp.geometry = teethGeometry(R.form, false, kind); M.teethLow.geometry = teethGeometry(R.form, true, kind); }
    // the eyes under it
    const tired = !!(g && (g.life === 2 || g.life === 3 || g.life === 6)), ik = tired ? Object.keys(_eyeMats).find((k) => _eyeMats[k] === was.eye) : null;
    F.eyeL.material = F.eyeR.material = ik != null && ik.indexOf("|") < 0 ? eyeMat(+ik, true) : was.eye;
    if (g && g.blind) (g.blind < 0 ? F.eyeL : F.eyeR).material = eyeMat(0xb4c0c4, "blind");
    R.tic = g && g.tic || undefined;
    R.heavy = tired ? 0.17 : 0;
    faceDress(rig);
    // how he stands and walks
    rig.stoop = g && g.stoop || 0;
    rig.limp = g && g.limp || null;
    rig._tierN = (rig._tierN | 0) + 1;             // (pedinstance.js: his parts changed, walk him)
    return true;
  };

  CBZ.makeCharacter = function (c, initialLod) {
    const ch = makeCharacter(c, initialLod);
    if (ch) { ch.personId = ++personN; RIGS.add(weak(ch)); }
    return ch;
  };
  // -> null, all of fn is done; or a function that cuts the first thing that was missing for it (call it, or go through its .steps(),
  // and begin again: fn must be something that can be done over, as dressing somebody is)
  CBZ.charTry = function (fn) {
    const A = ASK = { f: null }; try { fn(); } catch (e) { if (e !== A) throw e; } finally { ASK = null; }
    return A.f;
  };
  // fn done over until nothing is missing for it, with a pause after each piece of what was (again: called after each try that was given up)
  CBZ.charParts = function* (fn, again) {
    for (let i = 0; i < 30; i++) {
      const f = CBZ.charTry(fn); if (!f) return;
      if (again) again(); yield; if (f.steps) yield* f.steps(); else f(); yield;
    }
    fn();
  };
  // -> the body, or a function that cuts the first thing missing for it (call it, ask again)
  CBZ.characterTry = function (c, initialLod) {
    const A = ASK = { f: null }; let ch = null;
    try { ch = makeCharacter(c, initialLod); } catch (e) { if (e !== A) throw e; } finally { ASK = null; }
    if (A.f) return A.f;                                 // (also if somebody on the way swallowed it: that body lacks a piece)
    if (ch) { ch.personId = ++personN; RIGS.add(weak(ch)); }
    return ch;
  };
  CBZ.forEachCharacter = function (fn) {
    RIGS.forEach(function (r) { const ch = r.deref(); if (ch) fn(ch); else RIGS.delete(r); });
  };
  /* THE BODY-PART CACHES FORGET WHAT NOBODY WEARS (phone). LIMB_GEO, SHAPE
     and TORSO_GEO keep every limb loft, head form and torso bake (per body
     shape, garment cut and LOD) for the page's life: ~18 MB of geometry at
     the downtown spawn, most of it for bodies long gone (the dead, the
     culled, the sleepers whose rigs were let go, the far LOD of a body now
     near). Every GEO_TRIM_EVERY s a phone walks the live rigs and drops the
     cache entries no rig has worn for GEO_IDLE s; a body that needs one again
     bakes it again (the same function of the same inputs).
     FORGOTTEN IS NOT GONE. A shape that was ever drawn is held by three for good,
     its corners in JS and on the card (its list of vertex arrays is kept by the
     geometry's number until dispose() is called), and by KIN below as somebody
     others look like. So what is forgotten is disposed. If somebody not looked at
     wears it after all, the next draw sends it up again; one whose corners were on
     the card alone cannot be, and is not drawn (core/citystream.js _cbzNoDraw).
     AND WHAT IS CUT TO A BODY ELSEWHERE: a soldier's carrier and knee pads, a belt,
     a coat to the shins. Each file kept every one it had ever cut (sixty carriers,
     twelve megabytes, at a downtown start where hardly a soldier stands: weighed
     20 Dec). It hands its shelf in: CBZ.wornShelves.push({ key: geometry }).
     ?cfg_PHONE_GEO_TRIM=0 keeps them all. */
  /* ONE LOOK ROUND, A FEW BODIES A FRAME. It walked every rig there is in the one
     frame its ten seconds were up: 36 ms, a hitch every ten seconds for as long as
     you play (phone profile, downtown, 2026-12-22). A body that changes clothes
     after it was looked at only means that a cache forgets a cut it could have
     kept, never that anybody loses what he wears. */
  const GEO_TRIM_EVERY = 10, GEO_IDLE = 45000, GEO_TRIM_RIGS = 2;
  let _geoTrimT = 0, _geoWalk = null;
  /* WHAT HE WEARS IS MORE THAN WHAT IS DRAWN. A phone draws most hair by its middle tier's list, and hair under a hat is a
     pressed copy; a beard is cut once and carried onto each face. Only the drawn one was seen here, so the cut it was made
     from was forgotten after 45 s on his head (11 when memory is short), though he held on to it all along; the next one with
     that hair had it cut, pressed under his hat and laid on his face again, and so had he when he turned his head.
     _cbzFrom: what a shape was made from */
  function geoHold(g, seen) { for (; g; g = g._cbzFrom) { seen.add(g); if (g._cbzUnit) seen.add(g._cbzUnit.geo); if (g._cbzSize) seen.add(g._cbzSize.geo); } }       // (and whose shape he is drawn with: kin)
  function geoSee(ch, seen) {
    if (ch && ch.group) ch.group.traverse(function (o) {
      if (!o.geometry) return; geoHold(o.geometry, seen); const u = o.userData;
      if (u.hairLods) { geoHold(u.hairLods.near, seen); geoHold(u.hairLods.far, seen); }
      if (u.hairLods0) { geoHold(u.hairLods0.near, seen); geoHold(u.hairLods0.far, seen); }      // (his own, for when the hat comes off)
      if (u.hairCrowd) geoHold(u.hairCrowd, seen);                                                // (and what he had on in the crowd's head, near you: he has it again whenever you look away)
      if (u._cbzFlat && u._cbzFlat.g) geoHold(u._cbzFlat.g, seen);                                // (the part unpainted, under his clothes)
    });
  }
  const shelves = CBZ.charShelves = function () { return [LIMB_GEO, SHAPE, TORSO_GEO].concat(CBZ.wornShelves || []); };
  function geoForget(seen) {
    const now = performance.now(), out = new Set();
    let n = 0;
    // (and what the faces that were lately seen were made from: whoever you turned your back on wears the crowd's head, and his own
    // is asked for as you turn round again, with the beard and the pressed hair that lie on it)
    for (const E of NEAR_FACES.values()) if (now - E.seen < GEO_IDLE) for (const k in E.own) geoHold(E.own[k], seen);
    shelves().forEach(function (C) {
      for (const k in C) {
        const g = C[k];
        if (!g) continue;
        // (one nobody has been seen in counts from when it was cut, core/heldpack.js _cbzBorn, not from the first look round: that is over half
        // a minute into play, and what the town was dressed out of behind the card, fifteen megabytes, lay there through the fullest minute there is)
        // (only while its corners are here: one that was drawn and lies on the card alone gets its whole time from now)
        if (g._cbzWornAt == null) { const p = g.attributes.position; g._cbzWornAt = p && !p._cbzGO && p._cbzBorn || now; }
        if (seen.has(g)) { g._cbzWornAt = now; continue; }
        if (now - g._cbzWornAt > (CBZ.CONFIG.PHONE_GEO_IDLE || (CBZ.memory && CBZ.memory.tight ? GEO_IDLE / 4 : GEO_IDLE))) { delete C[k]; n++; out.add(g); }
      }
    });
    // (hair laid on one face is known by the pressed cut it was made from: without that nobody can ask for it again)
    if (n) for (const E of NEAR_FACES.values()) for (const k in E.own) { const g = E.own[k]; if (!g._cbzFrom || !out.has(g._cbzFrom)) continue; if (k.startsWith("hair")) { delete E.own[k]; E.bytes = -1; g.dispose(); } else g._cbzFrom = null; }
    if (n) KIN.forEach(function (list) { let w = 0; for (let i = 0; i < list.length; i++) if (!out.has(list[i])) list[w++] = list[i]; list.length = w; });
    out.forEach(function (g) {
      let gone = false; const A = g.attributes; const off = (a) => a._cbzGO && !a._cbzArr && !a._cbzZ; for (const k in A) if (off(A[k])) gone = true; if (g.index && off(g.index)) gone = true;
      for (const q of [g._cbzTintGeo, g]) if (q) { if (gone) q._cbzNoDraw = true; q.dispose(); }
      g._cbzTintGeo = null;
    });
    return n;
  }
  // (torn limbs lie about without their bodies: systems/gore.js)
  function geoLimbs(seen) { const L = CBZ.goreLimbs; if (L) for (const q of L) geoSee(q, seen); }
  function geoTrim() { const seen = new Set(); geoLimbs(seen); CBZ.forEachCharacter(function (ch) { geoSee(ch, seen); }); _geoWalk = null; return geoForget(seen); }
  CBZ.charGeoTrim = geoTrim;
  // a step of the look round: true when it is done
  function geoTrimStep(rigs) {
    if (!_geoWalk) _geoWalk = { it: RIGS.values(), seen: new Set() };       // (a body made meanwhile is met too; one that is gone is passed over)
    for (let n = 0; n < rigs;) { const q = _geoWalk.it.next(); if (q.done) { geoLimbs(_geoWalk.seen); geoForget(_geoWalk.seen); _geoWalk = null; return true; } const ch = q.value.deref(); if (ch) { geoSee(ch, _geoWalk.seen); n++; } else RIGS.delete(q.value); }
    return false;
  }
  CBZ.charGeoTrimStep = geoTrimStep;
  if (typeof CBZ.onAlways === "function") CBZ.onAlways(97.6, function (dt) {
    facesTrim();                                       // (it was asked only when a face came or went: who stood still kept them all)
    if (!CBZ.isMobileDevice || (CBZ.CONFIG && CBZ.CONFIG.PHONE_GEO_TRIM === false)) return;
    if (!_geoWalk && (_geoTrimT -= (dt || 0.016)) > 0) return;
    try { if (geoTrimStep(CBZ.memory && CBZ.memory.tight ? GEO_TRIM_RIGS * 2 : GEO_TRIM_RIGS)) _geoTrimT = GEO_TRIM_EVERY; } catch (e) { _geoWalk = null; _geoTrimT = GEO_TRIM_EVERY; }
  });
  CBZ.charProfile = charProfile;
  // Published so city/clothes.js can stop keeping its own copy of it — a
  // duplicated geometry constant that drifts is a seam nobody notices until
  // a hemline is 6cm wrong on every woman in the city.
  CBZ.CHAR_WAIST_TUCK = WAIST_TUCK;
  CBZ.CHAR_YOKE_CLEAR = YOKE_CLEAR;
  /* ---- WHERE THE WRIST IS, in the ELBOW group's frame -------------------
     (`rig.low.la` / `part.userData.low` — the frame every forearm accessory
     in this game mounts into.)

     OWNER BUG: "watches are on HANDS now — move them up to WRISTS." THREE
     files hang hardware off the forearm (bling.js's watch + bracelet,
     charpanel.js's portrait watch, restrain.js's zip-ties) and every one of
     them had typed its OWN constant against the adult-male rig. Two of the
     three landed inside the hand box, because they were measured against the
     wrist SOCKET (`leftHand`, at -armLo - 0.01) rather than against the hand
     that is actually DRAWN — and the drawn hand is limb()'s `cap`, which is
     0.03 lower and (capH + 0.03) TALL, so it reaches up to `capH - lowerH`.
     That is 0.20 - 0.46 = -0.26 on an adult male: bling's watch at -0.36 and
     restrain's tie at -0.42 were both buried in it.

     THE HAND IS REAL NOW (HANDS block): the forearm box stops at the crease
     (handH - armLo) and the first-person hand hangs from it, so every number
     below is read off that hand — its size off bodyHandFit, its length off
     the relaxed body-LOD geometry itself. Nothing here is a taste number, and
     it is all read off THIS rig's profile, so a woman's shorter forearm and a
     child's much shorter one put their own hardware on their own wrist with
     no per-body table anywhere and no call-site edit. Degrade-safe: returns
     null with the flag off (each caller keeps its old literal as the
     fallback) and never throws on a stub rig.

     RINGS go on the HAND MESH itself (ringHand), in its own metre frame at
     the base of a finger — the knuckle point is the one spot on a finger that
     does not move when the hand closes on a gun. ringK scales a part authored
     in rig units (bling's 0.045 band) down onto a real finger. */
  let _handRestLen = null;
  function handRestLen() {
    if (_handRestLen != null) return _handRestLen;
    const H = CBZ.fpHands;
    if (!H || !H.bodyHandGeometry) return 0.177;
    const g = H.bodyHandGeometry(1, "relaxed", 1);
    if (!g.boundingBox) g.computeBoundingBox();
    return (_handRestLen = -g.boundingBox.min.z);
  }
  CBZ.charArmLandmarks = function (ch) {
    if (CBZ.CONFIG && CBZ.CONFIG.CHAR_WRIST_LANDMARK === false) return null;
    const P = ch && ch.profile;
    const armLo = (P && P.armLo > 0) ? P.armLo : ARM_LO;   // elbow -> old wrist line
    const handH = (P && P.handH > 0) ? P.handH : 0.20;
    const fit = (ch && ch.handFit) || bodyHandFit({ handH: handH, armLo: armLo, armW: (P && P.armW) || 0.30, foreW: P && P.foreW, wristW: P && P.wristW });
    const handTop = handH - armLo;                         // the wrist crease = the forearm's end
    const H = CBZ.fpHands;
    const palm = (H && H.PALM) ? H.PALM.len : 0.096;
    const rh = ch && ch.parts && ch.parts.ra && ch.parts.ra.userData && ch.parts.ra.userData.cap;
    return {
      handTop: handTop,                                    // the wrist crease
      handBottom: handTop - handRestLen() * fit.s,         // relaxed fingertips
      // A BAND GOES HERE: just proximal of the crease, on the last of the
      // forearm. The rise clears the fattest band in the game (bling's torus
      // tube is 0.028) with a millimetre of skin to spare.
      wrist: handTop + 0.04,
      // the knuckle line of the relaxed hand (elbow frame)
      hand: handTop - palm * fit.s,
      forearmTop: 0.06,                    // the lower box tucks 0.06 into the upper
      ringHand: (rh && rh.userData && rh.userData.fit) ? rh : null,
      ringFingers: (H && H.FINGERS) ? H.FINGERS : null,
      ringK: 0.0100 / 0.045,
    };
  };
  /* ---- THE HEAD'S REAL SURFACE, for anything that sits ON a face ----------
     (entities/eyewear.js fits every pair of glasses to it). One record per face,
     cached, all in the UNIT FACE FRAME: x across, u up from the chin (0) to the
     crown (0.60), z forward; the neck frame is this times hk = headSize/0.60.
       sdf(x,u,z)   how far off the skin a point is (its ears are not in it)
       hit(o,d,out) where a ray from inside the head leaves it
       nosePts      the nose's own corners [x,u,z,...]; earPts the +x ear's
       eye          {x, y, front, r} the balls; brow {y0, xi, xt, th}
       nose         the face's number: two people with one share a fit
     charHeadSurface(rig), or (form) for a form's own head. */
  const _headSurf = new Map();
  CBZ.charHeadSurface = function (a) {
    const rig = a && typeof a === "object" ? a : null, R = rig && rig.faceRest, P = rig && rig.profile, fk = rig ? (R && R.form) || rig.headForm || (P ? headForm(P) : "m") : HEAD_FORMS[a] ? a : "m";
    const id = R && R.id != null ? R.id : formId(fk), hk = P && P.headSize > 0 ? P.headSize / 0.60 : 1;
    let S = _headSurf.get(id);
    if (!S) {
      const K = FC.solve(id), U = K.U, nosePts = [], earPts = [], T = () => FC.solid(id).face;
      for (let v = 0; v < FC.N; v++) { const x = K.P[v * 3], y = K.P[v * 3 + 1], z = K.P[v * 3 + 2], k = FC.KIND[v], q = [x / U[0], y / U[1], z / U[2]]; if (k === 3) earPts.push(q[0], q[1], q[2]); else if (!k && FC.M0[v * 3] < 21 && FC.M0[v * 3 + 1] > 70 && FC.M0[v * 3 + 1] < 138 && FC.M0[v * 3 + 2] > 92) { nosePts.push(q[0], q[1], q[2]); if (x) nosePts.push(-q[0], q[1], q[2]); } }
      S = { form: K.form, nose: id, hk: 1, nosePts, earPts,
        sdf: (x, u, z) => solidSdf(T(), x, u, z), hit: (o, d, out) => solidHit(T(), o, d, out || { p: [0, 0, 0], n: [0, 0, 0] }),
        eye: { x: K.eye[0] / U[0], y: K.eye[1] / U[1], r: K.eye[3] / U[1], front: (K.eye[2] + K.eye[3]) / U[2] },
        brow: { y0: 147 / U[1], xi: 8.5 / U[0], xt: 55.5 / U[0], th: 0.004, restY: 147 / U[1] } };
      if (_headSurf.size > 120) _headSurf.delete(_headSurf.keys().next().value); _headSurf.set(id, S);
    }
    return hk === 1 ? S : Object.assign(Object.create(S), { hk: hk });
  };
  /* HEAD LANDMARKS for what hangs off a head (entities/jewelry_kit.js): the EAR
     LOBE an earring goes through, the tiara's band line, the head's scale. In the
     NECK group's frame (the head mesh sits at y = headSize/2, scaled hk). */
  CBZ.charHeadLandmarks = function (ch) {
    const P = ch && ch.profile;
    if (!P || !(P.headSize > 0)) return null;
    const F = HEAD_FORMS[ch.headForm] || HEAD_FORMS[headForm(P)] || HEAD_FORMS.m;
    const hs = P.headSize, hk = hs / 0.60;
    const E = earSpot(F), k = 1, x = E.lobe[0] - 0.006, y = E.lobe[1] + 0.012 - 0.30, z = E.lobe[2];      // (a little up into the flesh)
    return {
      lobe: [x * hk, hs / 2 + y * hk, z * hk],                // the +x (right-hand) lobe; mirror x for the other
      earYaw: E.alpha,                                         // the ear swings out about its front edge by this
      earK: 1.6 * k * hk,                                      // the drawn ear against a real one (0.150 u = 10.5 cm tall)
      crownBandY: hs / 2 + 0.20 * hk,                          // where a band crosses the forehead-top
      headZ: 0,
      hk: hk,
    };
  };
  /* ---- HOW FAR THE PRONE RIG DROPS, in METRES -----------------------------
     OWNER: "when player is laying down… the player [goes] a tiny bit [under
     ground], bad physics." physics.js dropped the rig group by a TYPED 0.62 to
     lay the hip-hinged plank down, but the plank's lowest surface is not the
     hip line — it is the underside of the pitched CHEST BOX, half a torso
     DEPTH below it, and nobody had solved for that. Worked on the shipped
     adult male: the hips land 0.045 m over the floor and the chest's underside
     0.115 m UNDER it, which is exactly the sink the owner can see.

     A box pitched by θ has vertical half-extent h·|cosθ| + d·|sinθ| — that is
     the whole derivation, applied to the two boxes that can touch down (the
     chest and the upper leg) and taken at the LOWER of the two. Read off the
     rig's own profile and the pose's own angles, so a woman's deeper chest and
     a child's shorter femur each get their own number instead of a constant
     tuned against one body. Returns metres (humanScale applied); null if it
     cannot measure, so physics.js keeps its literal. */
  CBZ.charProneSink = function (ch) {
    const P = ch && ch.profile;
    if (!P) return null;
    const hs = (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.70;
    const hipY = P.legUp + P.legLo;
    const base = hipY - 0.005;
    const waistH = P.waistShare > 0 ? P.waistShare * P.torsoH : 0;
    const chestH = P.torsoH - waistH;
    const bob = 0.02;                                     // the prone pose's body.position.y
    const cT = Math.abs(Math.cos(PRONE_PITCH)), sT = Math.abs(Math.sin(PRONE_PITCH));
    // chest: centre swings about the HIP pivot (lockCharacterHips holds it)
    const chestOff = (base + waistH + chestH / 2) - hipY;
    const chestLow = hipY + chestOff * Math.cos(PRONE_PITCH) + bob
                   - (chestH / 2 * cT + P.torsoD / 2 * sT);
    const cL = Math.abs(Math.cos(PRONE_LEG_PITCH)), sL = Math.abs(Math.sin(PRONE_LEG_PITCH));
    const legLow = hipY - (P.legUp / 2) * Math.cos(PRONE_LEG_PITCH) + bob
                 - (P.legUp / 2 * cL + P.legW / 2 * sL);
    return Math.min(chestLow, legLow) * hs;               // drop by this → lowest surface ON the floor
  };
  /* ---- HOW BIG IS THIS BODY, SEATED? ------------------------------------
     Anything that has to fit a rig into an authored HOLE — a car cabin is the
     first, a cockpit will be the second — needs three numbers this file has
     and nobody else does: where the seat solve puts the hips, and how far the
     eye and the crown sit above them once the body is folded. Every one of
     them is read off the rig's OWN profile (so a woman, a teenager and the
     shipped adult male each get their own answer) and returned in metres with
     humanScale already applied, which is the same contract charProneSink
     above already established.

     The three consumers of the seat solve's own arithmetic, mirrored exactly:
       hipFloor  the `SHIN * 0.55` low clamp on hip height
       hipPad    the `0.10 * hs` thigh-into-cushion pad
       hip       = max(cushion + hipPad, hipFloor)     [the solve, verbatim]
     …so a caller can invert it for the scale that lands the eye where the
     cabin wants it. Returns null if it cannot measure, so no caller is ever
     forced to guess from a null. */
  CBZ.charSeatMetrics = function (ch) {
    const P = ch && ch.profile;
    if (!P) return null;
    const hs = (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.70;
    // neck socket above the hip pivot: makeCharacter stacks
    // neckY = (hipY - 0.005) + torsoH - 0.015, then sinks the head by neckDrop.
    // (the TORSO block's pivot when the rig has one: the neck shows now)
    const TSh = ch.torsoShape;
    const neckOverHip = TSh ? TSh.pivotY - TSh.hipY : P.torsoH - 0.020 - (P.neckDrop || 0);
    // the eye boxes live in a face group scaled headSize/0.60, at local y 0.34
    const eyeOverNeck = 0.34 * (P.headSize / 0.60) * (P.headK || 1);
    const shin = (P.legLo + 0.03) * hs;
    return {
      hs: hs,
      hipY: (P.legUp + P.legLo) * hs,          // standing hip pivot
      hipFloor: shin * 0.55,                   // seat solve's low clamp
      hipPad: 0.10 * hs,                       // cushion -> hip pad
      eyeOverHip: (neckOverHip + eyeOverNeck) * hs,
      topOverHip: (neckOverHip + P.headSize * (P.headK || 1)) * hs,
    };
  };
  CBZ.charBands = { CHILD_ADULT_AGE, bandOf };
  // One cheap question every other system asks: "is this a child?" Answers for
  // a rig, a ped, or a bare Object3D (the root carries userData.charBand), and
  // never throws on something unexpected.
  CBZ.charIsChild = function (t) {
    if (!t) return false;
    if (t.child === true) return true;
    if (typeof t.ageYears === "number") return t.ageYears < CHILD_ADULT_AGE;
    if (t.profile && t.profile.child) return true;
    if (t.char) return CBZ.charIsChild(t.char);
    let o = t.isObject3D ? t : (t.group || null);
    for (let i = 0; o && i < 6; i++, o = o.parent) {
      const u = o.userData;
      if (u && u.charBand) return u.charBand !== "adult";
      if (u && u.charChild) return true;
    }
    return false;
  };
  /* CBZ.charReach(ch, opts) — arm the reach layer above on any rig built by
     makeCharacter (player, guard, inmate, city ped: it is one rig).
     Returns the duration so a caller can time a consequence to the DWELL —
     the grab lands at ~55% of it, not on the first frame.
       opts.arm "l"|"r"  · opts.dur seconds · opts.side -1 across / +1 out
       opts.high 0 hip .. 1 collar · opts.amt 0..1 commitment · opts.kind for
       a registered physical reach such as holster-back / holster-hip
       opts.target live Object3D mount for a physical hand-to-target solve
     No-ops on a rig that is mid-strike or down, so a lift can never cancel a
     punch and a KO'd body never reaches for anything. */
  CBZ.charReach = function (ch, opts) {
    if (!ch || !ch.parts) return 0;
    if (ch.punchT > 0 || ch.kickT > 0 || ch.koT > 0 || ch.koPose || ch.staggerT > 0) return 0;
    opts = opts || {};
    const dur = Math.max(0.2, +opts.dur || 0.62);
    ch.reachArm = opts.arm === "l" ? "l" : "r";
    ch.reachDur = dur;
    ch.reachT = dur;
    ch.reachSide = opts.side == null ? -1 : +opts.side;
    ch.reachHigh = Math.max(0, Math.min(1, +opts.high || 0));
    ch.reachAmt = opts.amt == null ? 1 : Math.max(0, Math.min(1, +opts.amt));
    ch.reachKind = opts.kind || "";
    ch.reachTarget = opts.target && opts.target.isObject3D ? opts.target : null;
    return dur;
  };
  CBZ.animChar = animChar;
  CBZ.poseSkydiver = poseSkydiver;
  // THE SWIM POSE, shared. city/swim.js drives the player with these three and
  // entities/survivorbot.js drives ninety-nine other people with the same ones.
  CBZ.makeSwimAnim = makeSwimAnim;
  CBZ.swimAnimStep = swimAnimStep;
  CBZ.poseSwimmer = poseSwimmer;
  CBZ.poseSeizedSwimmer = poseSeizedSwimmer;
  CBZ.poseSeizedOnGround = poseSeizedOnGround;
  CBZ.lockCharacterHips = lockCharacterHips;
  CBZ.charLegRoots = legRootsFollow;                         // (gait.js share: a borrowed walk hangs his own legs)
  CBZ.gaitPhaseDelta = gaitPhaseDelta;
  CBZ.deathPose = deathPose;
  CBZ.charSeatSlump = seatSlumpPose;
  CBZ.charMounts = charMounts;
  CBZ.charHipSeat = (rig, deg, off, cross) => hipSeatPose(rig, 1, deg, off, cross);
  CBZ.lerpAngle = lerpAngle;
  CBZ.damp = damp;

  /* ==== CBZ.human — THE ONE DOOR TO A PERSON ==============================
     Every system that builds, dresses, poses or audits a human goes through
     here instead of reaching into makeCharacter's internals:
       build(opts)                -> rig            (makeCharacter; CBZ.makeCharacter stays the alias)
       profile(build, age)        -> body profile   (charProfile, cached)
       dress(rig, idOrRecord)     -> bool           an outfit catalog id, a catalog record
                                                    ({colors,...}) or a bare colour object;
                                                    delegates to the city wardrobe when loaded
       setHandPose(rig, side, pose)                 rig.setHandPose (HANDS block)
       regions(rig)               -> {head, face, hair, torso, waist, pelvis, armsUpper,
                                      armsLower, hands, legsUpper, legsLower, shoes} mesh lists
       headAtlas                  the head UV layout heritage.js paints ink into
       hairStyles()               the HAIR_STYLES ids
       eyeColours                 named eye colours (heritage.js rolls from these) */
  /* ONE WAY TO CHANGE A PERSON'S SKIN. A pooled rig (a Gang City street
     ped promoted to a full body, the prison crowd's face pool) is built with
     a placeholder tone and repainted for whoever it now is. Those repaints
     wrote the head and hands but left ch.skinTone at the placeholder tan,
     and skinTone is what the hit reactions (grapple.js / reactions.js
     normalizeHead) snap the head back to, and what bare-armed garments are
     painted in. So the first punch on a Black man turned his face light.
     Paint and record together, here, always. */
  function charSetSkin(rig, hex) {
    if (!rig || hex == null) return false;
    hex = hex >>> 0;
    rig.skinTone = hex;
    const R = humanRegions(rig);
    if (CBZ.paintMesh) {
      for (const m of R.head) CBZ.paintMesh(m, hex);
      if (rig._gloved == null) for (const m of R.hands) CBZ.paintMesh(m, hex);
      if (rig.head && R.head.indexOf(rig.head) < 0) CBZ.paintMesh(rig.head, hex);
    }
    return true;
  }
  CBZ.charSetSkin = charSetSkin;
  function humanRegions(rig) {
    const s = (rig && rig.skinSlots) || {};
    const L = (a) => (a || []).filter(Boolean);
    const t = L(s.torso), f = rig && rig.face;
    return {
      head: L(s.head),
      face: f ? L([f.eyeL, f.eyeR, f.lashes, f.brow, rig.faceNodes && rig.faceNodes.farEyes]) : [],
      hair: L(s.hair).concat(L(s.beard)),
      torso: t.slice(0, 1).concat(L(s.collar)),
      waist: t.slice(1),
      pelvis: L(s.pelvis),
      armsUpper: L(s.arms), armsLower: L(s.armsLower), hands: L(s.hands),
      legsUpper: L(s.legs), legsLower: L(s.legsLower), shoes: L(s.shoes),
    };
  }
  function humanDress(rig, outfit, opts) {
    if (!rig || !rig.skinSlots || outfit == null) return false;
    let rec = null, colors = null;
    if (typeof outfit === "string") {
      let cat = null;
      try { cat = CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog() : null; } catch (e) { cat = null; }
      rec = cat && cat[outfit];
      if (!rec) return false;
      colors = rec.colors || null;
    } else if (outfit.colors) { rec = outfit; colors = outfit.colors; }
    else colors = outfit;
    if (!colors) return false;
    if (CBZ.cityRecolorRig) return CBZ.cityRecolorRig(rig, colors, rec, opts) !== false;
    // no wardrobe loaded: flat-tint the slots (never mutate a shared material)
    const s = rig.skinSlots;
    const paint = (list, hex) => {
      if (hex == null || !list) return;
      for (const m of list) if (m) CBZ.paintMesh(m, hex);
    };
    paint(s.torso, colors.torso); paint(s.collar, colors.collar != null ? colors.collar : colors.torso);
    const arms = colors.arms != null ? colors.arms : colors.torso;
    paint(s.arms, arms); paint(s.armsLower, colors.forearms != null ? colors.forearms : arms);
    paint(s.legs, colors.legs); paint(s.legsLower, colors.legs); paint(s.pelvis, colors.legs);
    paint(s.shoes, colors.shoes); dressed(rig);
    return true;
  }
  CBZ.human = {
    build: makeCharacter,
    profile: charProfile,
    dress: humanDress,
    setHandPose: function (rig, side, pose) {
      if (rig && typeof rig.setHandPose === "function") { rig.setHandPose(side, pose); return true; }
      return false;
    },
    regions: humanRegions,
    headAtlas: HEAD_ATLAS,
    hairStyles: () => Object.keys(HAIR_STYLES),
    hairInfo: (id) => HAIR_STYLES[id] || {},
    beardFit,
    // HAIR FOLLOW: sync one hair mesh's morph influences to its neck's yaw now
    // (the renderer does it in onBeforeRender; tools call it after posing)
    hairTier: hairTier, hairMid: hairMid, hairMidFlat: hairMidFlat, headShade: headShade,
    hairFollow: hairFollowSync,
    hairFollowSpec: HAIR_FOLLOW,
    // THE NECK HAS A RANGE: the limits (radians), an in-place clamp for
    // absolute writers, and the test the drawn neck uses
    neckLimits: NECK_LIMITS,
    clampNeck: clampNeck,
    neckInRange: neckInRange,
    // THE ARMS HAVE A RANGE: limits, an in-place clamp, the anatomical angles
    // of an arm and the test (true, or the list of what is out)
    armLimits: ARM_LIMITS,
    clampArm: clampArm,
    wristLimit: wristLimit,            // (hand quaternion in the elbow's frame, out) -> false, or out = the nearest a wrist can be
    armAngles: armAngles,
    armInRange: armInRange,
    // THE PHONE HOLD: ear / read / film, and the handset in the palm
    // the skull entities/headwear.js fits every hat to (read live, not copied)
    headForms: HEAD_FORMS,             // (each with sdf(x, u, z), its skull as a distance)
    earSpot: earSpot,                  // (form record) -> where that head's ears are
    eyeColours: EYE_COLOURS,
    // shared-geometry builders, for tools and previews (all cached)
    // head(whose: a rig's faceRest.id, or a form's letter for its mean face, -, tier 0 near 1 far 2 middle, shade, look)
    geometry: { head: (who, _, tier, shade, look) => headGeometry(who, tier, shade, look), hair: hairGeometry, brow: browGeometry, beard: beardGeometry, shoe: function (style, lod, side) { return CBZ.footwear ? CBZ.footwear.geometry(style || "sneaker", lod, side).upper : null; },
                eyeball: eyeballGeometry },
    faceId: faceIdOf,
    headParts: headParts,
    // THE FACE: facePose(rig, pose) is the one writer of eyes/lids/lips/brow;
    // faceLod(rig, near) the tier; facial.js drives both. faceRestPose is the
    // neutral pose object (read-only), faceExpressions the lip shapes.
    facePose: facePose,
    faceLod: faceLod,
    faceMid: faceMid, faceSoon: faceSoon,
    faceAs: faceAs,
    faceRestPose: REST_POSE,
    faceExpressions: ["n"].concat(MOUTHS),
  };
})();
