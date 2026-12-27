/* ============================================================
   systems/fphands.js — THE ONE FIRST-PERSON HAND (and the arm behind it).

   OWNER: "first person hands and first person arms, right now they look like
   they're CROSSED sometimes. Just make the hands look better too."

   There were FOUR private hand systems, all of them blocks:
     · fpsmode.js fists: a 0.19 m cube fist + a forearm box that was a RIGID
       CHILD of the fist. The forearm could only ever point wherever the fist's
       Euler said, and the guard / hook tables yawed both fists INWARD
       (ry -0.50 right, +0.55 left) — so the two forearm tails converged to
       within 7 cm of each other at the bottom of the frame and the boxes
       overlapped into an X. A right hook ended at x -0.12, inside the left
       guard at x -0.16: the right forearm went straight through the left one.
     · the gun kit's K.hand (weapons/appearances/sidearm.js): a box palm, a
       profile finger wad and a box thumb, with NO arm at all; five guns used a
       plain skin brick instead. The off hand did not exist in first person.
     · the car cabin's hands (city/playercars.js): a rounded box on the rim
       with a forearm box parented to the SPINNING wheel, so at full lock the
       whole arm swung round with the rim like a clock hand.
     · the bailout rig (city/bailout.js): two unlit boxes.

   Now one model, used by all four:
     · a real hand: a cupped, tapered palm with a thenar pad, four fingers in
       three segments with knuckles, a thumb that opposes, a wrist — one merged
       geometry per (side, pose), cached and shared, ~1.3k triangles;
     · finger curl per grip, DERIVED from the thing held: a grip is a cylinder
       of radius R and each finger's joints are the chords of that circle, so
       a pistol, a handguard, a steering rim and a fist are the same maths;
     · a tapered forearm and an upper arm SOLVED by two-bone IK from a fixed
       shoulder with the elbow pole always DOWN and OUT on its own side. That
       is what makes crossing impossible by construction: a hand may cross the
       midline (a hook, a rifle's support hand) but its elbow never does, so
       the two forearms can never pass through each other.
     · dress read off the body: hand colour from the rig's hand slot (gloves
       come through), forearm from armsLower (a tee is bare skin, a jacket is
       a sleeve with a cuff), upper arm from the shirt, skin tone from the
       character's heritage via the rig's own skinTone.

   Hand frame (RIGHT hand; the left is a true mirror with its winding fixed):
     origin = the wrist, fingers along -Z, palm faces -Y, thumb on -X.
   Pure maths (solveElbow, flexForWrap, fingerChain) is exported on
   CBZ.fpHands.math so tools/fp-hands-check.mjs can assert it in plain node.
============================================================ */
(function () {
  "use strict";
  const root = typeof window !== "undefined" ? window : globalThis;
  const CBZ = root.CBZ = root.CBZ || {};
  const THREE = root.THREE;
  if (!THREE) return;
  if (CBZ.fpHands && CBZ.fpHands.version) return;

  // ------------------------------------------------------------ anatomy
  // Adult male hand at size 1, metres. The palm is 0.084 wide at the knuckles,
  // 0.096 wrist-to-knuckle; finger segment lengths are the usual proportions.
  const PALM = { hw: 0.042, len: 0.096, th: 0.028 };
  const FINGERS = [
    { x: -0.029, z: -0.094, seg: [0.041, 0.025, 0.020], r: 0.0094, splay: -0.06 },   // index
    { x: -0.009, z: -0.098, seg: [0.046, 0.029, 0.021], r: 0.0098, splay: -0.01 },   // middle
    { x: 0.012, z: -0.095, seg: [0.043, 0.028, 0.021], r: 0.0091, splay: 0.05 },     // ring
    { x: 0.031, z: -0.086, seg: [0.034, 0.020, 0.018], r: 0.0080, splay: 0.11 },     // little
  ];
  const THUMB = { base: [-0.027, -0.007, -0.020], seg: [0.044, 0.033, 0.027], r: [0.0128, 0.0112, 0.0100] };
  const JOINT_MAX = [1.57, 1.90, 1.25];

  // ------------------------------------------------------------ pure maths
  /* Flexion that wraps a finger round a cylinder of radius R whose axis runs
     along the hand's X, tangent to the palm just behind the knuckle row. Each
     segment is a chord of the circle its centreline follows, so the joint
     angle between two chords is half the arc of each. */
  function flexForWrap(R, f) {
    if (!(R > 0) || R === Infinity) return [0.08, 0.10, 0.06];
    const cy = PALM.th * 0.5 + R, cz = 0.012;           // axis: under the palm, a hair behind the knuckle
    const Rc = Math.hypot(cy, cz);
    const phi0 = Math.atan2(cz, cy);
    const th = f.seg.map(function (L) { return 2 * Math.asin(Math.min(1, L / (2 * Rc))); });
    const out = [phi0 + th[0] * 0.5, (th[0] + th[1]) * 0.5, (th[1] + th[2]) * 0.5];
    for (let i = 0; i < 3; i++) out[i] = Math.min(JOINT_MAX[i], out[i]);
    return out;
  }
  // joint positions of one finger for flexion [mcp, pip, dip] (right-hand frame)
  function fingerChain(f, flex, splay) {
    const curl = Math.min(1, Math.max(0, flex[0]) / 1.5);
    const sp = splay != null ? splay : f.splay * (1 - 0.6 * curl);   // fingers gather as they close
    const dx = Math.sin(sp), dz = -Math.cos(sp);
    const pts = [[f.x, 0, f.z]];
    let a = 0, p = pts[0];
    for (let i = 0; i < 3; i++) {
      a += flex[i];
      const c = Math.cos(a), s = Math.sin(a), L = f.seg[i];
      p = [p[0] + dx * c * L, p[1] - s * L, p[2] + dz * c * L];
      pts.push(p);
    }
    return pts;
  }
  /* TWO-BONE IK. S shoulder, W wrist, pole = where the elbow should bulge.
     Out of reach: the forearm keeps its length and the upper arm stretches —
     the upper arm is the part the lens barely sees. */
  function solveElbow(S, W, pole, L1, L2) {
    const dx = W[0] - S[0], dy = W[1] - S[1], dz = W[2] - S[2];
    const d = Math.hypot(dx, dy, dz) || 1e-6;
    const ux = dx / d, uy = dy / d, uz = dz / d;
    if (d >= L1 + L2 - 1e-6) return [W[0] - ux * L2, W[1] - uy * L2, W[2] - uz * L2];
    const dd = Math.max(Math.abs(L1 - L2) + 1e-4, d);
    const a = (L1 * L1 - L2 * L2 + dd * dd) / (2 * dd);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const pd = pole[0] * ux + pole[1] * uy + pole[2] * uz;
    let px = pole[0] - pd * ux, py = pole[1] - pd * uy, pz = pole[2] - pd * uz;
    const pl = Math.hypot(px, py, pz) || 1;
    px /= pl; py /= pl; pz /= pl;
    return [S[0] + ux * a + px * h, S[1] + uy * a + py * h, S[2] + uz * a + pz * h];
  }
  // closest distance between segments p1-q1 and p2-q2 (for the crossing check)
  function segDist(p1, q1, p2, q2) {
    const d1 = [q1[0] - p1[0], q1[1] - p1[1], q1[2] - p1[2]];
    const d2 = [q2[0] - p2[0], q2[1] - p2[1], q2[2] - p2[2]];
    const r = [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]];
    const dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
    const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
    let s, t;
    const c = dot(d1, r), b = dot(d1, d2), den = a * e - b * b;
    s = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
    t = (b * s + f) / e;
    if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
    else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
    const x = r[0] + d1[0] * s - d2[0] * t, y = r[1] + d1[1] * s - d2[1] * t, z = r[2] + d1[2] * s - d2[2] * t;
    return Math.hypot(x, y, z);
  }

  // ------------------------------------------------------------ poses
  /* A pose: per-finger flexion (or a wrap radius), the thumb's three segment
     directions (right-hand frame), and how much the palm cups. `wrap` = the
     radius of what the hand closes round; `trigger` lays the index along a
     frame onto a trigger instead of round the grip. */
  const T_REST = [[-0.40, -0.46, -0.79], [-0.20, -0.50, -0.84], [-0.08, -0.46, -0.88]];
  const T_OPEN = [[-0.72, -0.22, -0.66], [-0.58, -0.14, -0.80], [-0.48, -0.08, -0.87]];
  const T_FIST = [[-0.26, -0.72, -0.64], [0.50, -0.42, -0.76], [0.93, 0.02, -0.36]];
  const FIST = [[1.50, 1.88, 1.10], [1.55, 1.90, 1.10], [1.57, 1.90, 1.10], [1.56, 1.88, 1.05]];
  const T_WRAP = [[-0.34, -0.66, -0.67], [-0.12, -0.96, -0.24], [0.18, -0.62, -0.76]];
  const T_ALONG = [[-0.30, -0.72, -0.62], [-0.10, -0.30, -0.95], [-0.05, -0.16, -0.99]];
  const T_PINCH = [[-0.48, -0.55, -0.68], [-0.10, -0.62, -0.78], [0.10, -0.55, -0.83]];
  const POSES = {
    open:    { flex: [[0.08, 0.10, 0.06], [0.06, 0.08, 0.05], [0.08, 0.10, 0.06], [0.12, 0.12, 0.08]], thumb: T_OPEN, cup: 0.001, stub: 0 },
    relaxed: { flex: [[0.30, 0.42, 0.22], [0.36, 0.50, 0.26], [0.44, 0.58, 0.30], [0.52, 0.66, 0.34]], thumb: T_REST, cup: 0.004, stub: 0 },
    fist:    { flex: FIST, thumb: T_FIST, cup: 0.006, stub: 0 },
    // BODY gun poses (character.js setHandPose "pistol" / "support" on
    // third-person rigs). The first-person gun hands take no table pose:
    // every one is a GRASP solved against the gun's own grip — see grasp().
    pistol:  { flex: [[0.62, 0.62, 0.30], [0.50, 1.40, 0.90], [0.52, 1.42, 0.90], [0.55, 1.45, 0.92]], thumb: T_ALONG, cup: 0.005 },
    support: { wrap: 0.030, along: true, cup: 0.006 },
    cupover: { wrap: 0.040, along: true, cup: 0.006 },
    wheel:   { wrap: 0.016, cup: 0.005 },
    grip:    { wrap: 0.019, cup: 0.006 },          // a knife / bar / riser
    card:    { flex: [[0.55, 0.55, 0.20], [0.70, 0.95, 0.45], [0.85, 1.10, 0.55], [0.95, 1.20, 0.60]], thumb: T_PINCH, cup: 0.004, stub: 0 },
    /* A PALM PLANTED ON A SURFACE (a vault, a mantle, a hand on a door): the
       fingers lie flat and spread with just enough flexion that their pads
       and the heel of the palm meet ONE plane (PLANT_Y below the palm's
       centre), the thumb out to the side for the base of support. The
       character's charArmTo.plant lays this hand on the real contact point;
       stub 0 like a gun hold: the hand bends at the crease, it does not slide. */
    plant:   { flex: [[0.10, 0.12, 0.08], [0.09, 0.11, 0.07], [0.10, 0.12, 0.08], [0.12, 0.14, 0.09]], splay: 1.6,
               thumb: [[-0.85, 0.00, -0.52], [-0.72, 0.03, -0.69], [-0.58, 0.03, -0.81]], cup: 0.0015, stub: 0 },
    /* ONE FINGER ON A BUTTON (a lift call, a floor button, a keypad): the
       index straight out, the other three closed into the palm and the thumb
       laid over them. CBZ.verbs.touch puts the index PAD (contactOf "point")
       on the button with the finger pressing along the button's normal. */
    point:   { flex: [[0.06, 0.10, 0.06], FIST[1], FIST[2], FIST[3]], thumb: T_FIST, cup: 0.005, stub: 0, lone: 0 },
    // what some people hold up to a horn (city/roadsense.js)
    finger:  { flex: [FIST[0], [0.06, 0.10, 0.06], FIST[2], FIST[3]], thumb: T_FIST, cup: 0.005, stub: 0, lone: 1 },
  };
  // the plane a planted palm rests on: under the heel and the finger pads
  // (hand metres, right-hand frame: y below the palm centre, z = the palm's middle)
  const PLANT_CONTACT = [0, -0.0224, -0.050];
  // the thumb-to-index pinch a card / a note / cash sits in (card pose)
  const CARD_PINCH = [-0.030, -0.022, -0.100];
  /* BODY GUN HOLDS, SIZED TO WHAT IS HELD (systems/gunhands.js CBZ.gunHold).
     A body hand closes round a gun drawn at 1.45-1.75x real size (weapon-
     scale.js READ) with a hand drawn at 1.1x, so the part it wraps is, in the
     hand's own metres, anything from a 2.2 cm AK grip to a 6 cm two-hand cup
     over a Desert Eagle — one fixed "pistol" curl either buries the fingers
     or leaves them in the air. So the body holds come in a small family of
     wrap radii (6 mm apart, the nearest is never more than 3 mm off) and the
     hold picks the nearest: `trigNN` = the firing hand (index laid along the
     frame to the trigger, the other three wrapped), `holdNN` = a support hand
     (all four wrapped, thumb forward). Each is an ordinary POSES entry, so
     every body with the same hold shares one cached geometry per LOD and
     pedinstance pools them by identity. */
  const HOLD_RADII = [0.022, 0.028, 0.034, 0.040, 0.046, 0.052, 0.058];
  HOLD_RADII.forEach(function (R) {
    const n = Math.round(R * 1000);
    POSES["trig" + n] = { wrap: R, along: true, index: [0.62, 0.62, 0.30], cup: 0.005, stub: 0 };
    POSES["hold" + n] = { wrap: R, along: true, cup: 0.006, stub: 0 };
  });
  /* THINGS CARRIED (entities/carry.js). hookNN: a handle, a strap, the neck of a sack, the
     hand closed right round it (NN: its radius in the hand's own mm).
     ledge: the underside of a box, the palm on its side, the fingers under it, the thumb up
     the side. neck: the neck of a bottle that hangs from thumb and two fingers. cig: a
     cigarette between the first two. */
  const HOOK_RADII = [0.006, 0.009, 0.012, 0.016, 0.021, 0.028, 0.037];
  HOOK_RADII.forEach(function (R) { POSES["hook" + Math.round(R * 1000)] = { wrap: R, cup: 0.006, stub: 0 }; });
  POSES.ledge = { flex: [[1.24, 0.20, 0.12], [1.27, 0.20, 0.12], [1.30, 0.20, 0.12], [1.32, 0.20, 0.12]], thumb: [[-0.74, -0.05, -0.67], [-0.50, -0.02, -0.86], [-0.40, 0, -0.92]], cup: 0.002, stub: 0 };
  POSES.neck = { flex: [[0.12, 0.20, 0.12], [0.14, 0.22, 0.12], [0.95, 1.25, 0.70], [1.10, 1.40, 0.75]], thumb: [[-0.017, -0.028, -0.028], [0.008, -0.018, -0.026], [0.014, -0.001, -0.023]], cup: 0.003, stub: 0 };
  POSES.cig = { flex: [[0.20, 0.26, 0.14], [0.26, 0.30, 0.16], [0.62, 0.80, 0.40], [0.72, 0.90, 0.45]], thumb: T_REST, cup: 0.003, stub: 0 };
  const LEDGE = [0, -0.0165, -0.084], NECK = [-0.020, -0.032, -0.100], CIG_AT = [-0.019, -0.015, -0.148];
  function hookPose(R) {
    let best = HOOK_RADII[0];
    for (let i = 1; i < HOOK_RADII.length; i++) if (Math.abs(HOOK_RADII[i] - R) < Math.abs(best - R)) best = HOOK_RADII[i];
    return "hook" + Math.round(best * 1000);
  }
  // the hold pose of `kind` ("trig" | "hold") whose wrap radius is nearest R (hand metres)
  function holdPose(kind, R) {
    let best = HOLD_RADII[0];
    for (let i = 1; i < HOLD_RADII.length; i++) if (Math.abs(HOLD_RADII[i] - R) < Math.abs(best - R)) best = HOLD_RADII[i];
    return (kind === "trig" ? "trig" : "hold") + Math.round(best * 1000);
  }
  function thumbChain(dirs) {
    let tp = THUMB.base.slice();
    const pts = [tp];
    for (let s = 0; s < 3; s++) {
      const d = dirs[s], dl = Math.hypot(d[0], d[1], d[2]) || 1, L = THUMB.seg[s];
      tp = [tp[0] + d[0] / dl * L, tp[1] + d[1] / dl * L, tp[2] + d[2] / dl * L];
      pts.push(tp);
    }
    return pts;
  }
  /* A FLAT THING HELD UP TO BE READ (city/phone.js). A wrap pose closes the
     fingers round a cylinder; round a slab wider than the hand they came out
     through its face. Here the fingers and the palm lie flat on its back, and
     the thumb goes round its near edge and lies along it, its end on the rim.
     d: how thick the thing is, in this hand's own metres (its thickness over
     the hand's scale). What the caller lays on the thing (right-hand frame):
       back   y of the plane its back lies on
       edge   x of the edge the thumb goes round (the thing is on +x of it)
     Kept per half millimetre of thickness, so one phone is one hand shape. */
  const SLAB = Object.create(null);
  function slabHold(d) {
    const k = Math.max(4, Math.min(48, Math.round((d || 0.009) * 2000)));
    if (SLAB[k]) return SLAB[k];
    const back = -0.0245, front = back - k / 2000;
    const step = function (a, L, x, y) {                              // L on from a: this far across and down, the rest along the edge
      const z = Math.sqrt(Math.max(1e-6, L * L - x * x - y * y)), n = Math.hypot(x, y, z) / L;
      return [a[0] + x / n, a[1] + y / n, a[2] - z / n];
    };
    const p0 = THUMB.base.slice(), p1 = step(p0, THUMB.seg[0], -0.0355, -0.0050);
    const p2 = step(p1, THUMB.seg[1], 0.0002, Math.max(-0.030, front - 0.001 - p1[1]));
    const p3 = step(p2, THUMB.seg[2], 0.0066, Math.max(-0.020, front - THUMB.r[2] * 0.86 - p2[1]));
    const fingers = FINGERS.map(function (f, i) { return fingerChain(f, POSES.plant.flex[i], f.splay * 0.7); });
    return (SLAB[k] = { back: back, edge: p1[0] + THUMB.r[1] * 1.04 + 0.001, pose: { joints: { fingers: fingers, thumb: [p0, p1, p2, p3] }, cup: 0.0015, stub: 0, name: "slab" + k } });
  }
  /* Every pose resolves to JOINT POINTS (right-hand frame): four finger chains
     and the thumb's. Table poses get them from their joint angles; a hold round
     something (wrap: its radius) is closed on it by the grasp below, the first
     time it is asked for. */
  function resolvePose(p) {
    const pose = typeof p === "string" ? (POSES[p] || POSES.relaxed) : (p || POSES.relaxed);
    if (pose._joints) return pose;
    if (!pose.joints && pose.solve) pose.solve(pose);
    else if (!pose.joints && pose.wrap && !pose.flex) wrapBar(pose);
    if (pose.joints) { pose._joints = pose.joints; return pose; }
    const flex = pose._flex = pose.flex, spk = pose.splay || 1;
    pose._joints = { fingers: FINGERS.map(function (f, i) { return fingerChain(f, flex[i], spk !== 1 ? f.splay * spk : null); }), thumb: thumbChain(pose.thumb) };
    return pose;
  }
  // the axis of what a hand is closed round, hand frame (right hand)
  function gripCentre(p, out) {
    const pose = resolvePose(p), c = pose.centre || [-0.006, -(PALM.th * 0.5 + (pose.wrap || 0.02)), FINGERS[1].z + 0.012];
    return (out || new THREE.Vector3()).set(c[0], c[1], c[2]);
  }
  /* WHERE A POSED HAND TOUCHES THE WORLD (hand frame, right hand, metres at
     size 1; mirror x for the left). One table for every contact the body
     makes (character.js charArmTo.plant lays this point on the surface):
       plant  the palm's contact plane (heel + finger pads)
       point  the index finger's pad, at the very tip of the straight finger
       card   the pinch a card is held in
       ledge  the edge of a box the fingers are under; neck  the axis of a bottle's; cig  a cigarette's
       a wrap pose (grip, wheel, support...)  the axis of what it closes round */
  let _pointTip = null;
  function contactOf(p, out) {
    out = out || new THREE.Vector3();
    if (p === "plant" || p == null) return out.set(PLANT_CONTACT[0], PLANT_CONTACT[1], PLANT_CONTACT[2]);
    if (p === "card") return out.set(CARD_PINCH[0], CARD_PINCH[1], CARD_PINCH[2]);
    if (p === "ledge") return out.set(LEDGE[0], LEDGE[1], LEDGE[2]);
    if (p === "neck") return out.set(NECK[0], NECK[1], NECK[2]);
    if (p === "cig") return out.set(CIG_AT[0], CIG_AT[1], CIG_AT[2]);
    if (p === "point") {
      if (!_pointTip) {
        const f = FINGERS[0], ch = resolvePose("point")._joints.fingers[0];
        const a = ch[2], b = ch[3];
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1;
        // the pad: the tip joint carried on by the finger's own radius
        _pointTip = [b[0] + dx / L * f.r, b[1] + dy / L * f.r, b[2] + dz / L * f.r];
      }
      return out.set(_pointTip[0], _pointTip[1], _pointTip[2]);
    }
    const pose = typeof p === "string" ? POSES[p] : p;
    if (pose && (pose.wrap || pose.centre)) return gripCentre(p, out);
    return out.set(PLANT_CONTACT[0], PLANT_CONTACT[1], PLANT_CONTACT[2]);
  }

  // ------------------------------------------------------------ geometry
  const _q = new THREE.Quaternion();
  /* A CLOSED lathe along the hand's Z: rings [z, rx, ry, cy] from the bottom
     up, each an ellipse (rx across X, ry across Y, centred at y = cy); a ring
     with rx = 0 is an apex (one vertex), so a table that starts and ends on
     an apex is a closed solid with no open end to look into. Outward winding,
     smooth shared normals. The wrist stubs (first-person and body hands) and
     nothing else. */
  function lathe(parts, rings, sides, phase) {
    const P = [], idx = [], start = [];
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      start.push(P.length / 3);
      if (!(r[1] > 0)) { P.push(0, r[3] || 0, r[0]); continue; }
      for (let s = 0; s < sides; s++) {
        const a = (phase || 0) + s / sides * Math.PI * 2;
        P.push(r[1] * Math.cos(a), (r[3] || 0) + r[2] * Math.sin(a), r[0]);
      }
    }
    const at = function (i, s) { return rings[i][1] > 0 ? start[i] + (s % sides) : start[i]; };
    for (let i = 0; i < rings.length - 1; i++) {
      const apA = !(rings[i][1] > 0), apB = !(rings[i + 1][1] > 0);
      for (let s = 0; s < sides; s++) {
        const a0 = at(i, s), a1 = at(i, s + 1), b0 = at(i + 1, s), b1 = at(i + 1, s + 1);
        if (!apA) idx.push(a0, a1, b1);
        if (!apB) idx.push(a0, b1, b0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(g);
    return g;
  }
  // ------------------------------------------------------------ the skin of the hand
  /* ---- THE SKIN CHART (entities/tattoo.js HAND layout) --------------------
     Finger columns of 1/8 width (index, middle, ring, little, thumb): u
     across one column is once round the finger with the back at its centre;
     v from the knuckle (bottom of the 3/4-high finger block) to the tip.
     The back of the hand is a planar patch in u [.625, 1]; everything else
     (the palm, the wrist, the web) reads one blank texel. */
  const INK_COL = 0.125, INK_FH = 0.75, INK_PALM = 0.625, INK_BLANK = [0.30, 0.05];
  function fingerUV(col, u, a) {
    return [(col + u) * INK_COL, 1 - INK_FH * (1 - Math.min(1, Math.max(0, a)))];
  }
  /* THE WRIST. hw x ht at the crease is the forearm's own end (character.js
     LIMB_SHAPES armLo, on every build within a millimetre). Behind it the hand
     is a ball about the pivot, so whichever way it bends the outside of the
     wrist is one round surface and the inside a fold. A pose whose hand slides
     down its wrist (`stub`) carries a straight wrist up the sleeve instead.
     BALL: how far round (radians) its rings lie. */
  const WRIST = { hw: 0.0320, ht: 0.0234, cy: 0, dome: 0.0280, heel: 0.034 };
  const BALL = [0.30, 0.62, 0.96];
  const ballAt = function (x, y, n) {               // ring n (1 .. 3) of the ball, over the crease's own (x, y): mm
    const a = BALL[n - 1], c = Math.cos(a), r = Math.hypot(x, y), m = (WRIST.hw + WRIST.ht) * 500;
    return [x * c, y * c, (n < 3 ? r : (r + m) / 2) * Math.sin(a)];
  };
  // rows [z, rx, ry, cy], metres, from the heel up
  function stubRings(back) {
    const W = WRIST, r = [[-0.010, W.hw * 1.02, W.ht * 0.95, 0], [0, W.hw, W.ht, 0]];
    if (back > W.dome) r.push([back * 0.4, W.hw * 0.97, W.ht * 0.97, 0], [back * 0.8, W.hw * 0.97, W.ht * 0.97, 0], [back, W.hw * 0.9, W.ht * 0.9, 0], [back + 0.010, 0, 0, 0]);
    else { BALL.forEach(function (a) { r.push([(W.hw + W.ht) / 2 * Math.sin(a), W.hw * Math.cos(a), W.ht * Math.cos(a), 0]); }); r.push([W.dome, 0, 0, 0]); }
    return r;
  }
  /* ONE SKIN from inside the cuff to the nails. drawSkin(lod, kind) is the hand
     with its fingers straight: a tube whose columns run from the wrist on into
     the four fingers, the thumb grown out of its side, five nails. bendSkin
     turns it to a pose by the pose's joint points: every vertex hangs on a
     joint and turns about it by its own share of the bend, so a knuckle keeps
     its flesh all the way into a fist. Right hand, millimetres. */
  const smooth = function (a, b, v) { v = (v - a) / (b - a); v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };
  const bell = function (d, s) { d /= s; return Math.exp(-d * d); };
  const mix = function (a, b, t) { return a + (b - a) * t; };
  // rows [x, a, b, ...] -> f(x, column): a smooth curve through them that never overshoots
  function through(rows) {
    const n = rows.length, w = rows[0].length, S = [];
    for (let k = 1; k < w; k++) {
      const s = new Float64Array(n), d = [];
      for (let i = 0; i < n - 1; i++) d.push((rows[i + 1][k] - rows[i][k]) / (rows[i + 1][0] - rows[i][0]));
      s[0] = d[0]; s[n - 1] = d[n - 2];
      for (let i = 1; i < n - 1; i++) s[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
      S[k] = s;
    }
    return function (x, k) {
      if (x <= rows[0][0]) return rows[0][k];
      if (x >= rows[n - 1][0]) return rows[n - 1][k];
      let i = 0;
      while (x > rows[i + 1][0]) i++;
      const h = rows[i + 1][0] - rows[i][0], t = (x - rows[i][0]) / h, t2 = t * t, t3 = t2 * t;
      return rows[i][k] * (2 * t3 - 3 * t2 + 1) + S[k][i] * h * (t3 - 2 * t2 + t) + rows[i + 1][k] * (3 * t2 - 2 * t3) + S[k][i + 1] * h * (t3 - t2);
    };
  }
  /* WHOSE HAND. w, d: how wide and how deep the flesh is on the same bones (the
     bones never change: a grasp solved for one is a grasp for all); bone: how
     far knuckles and joints stand out; cord: tendons and veins; line: skin
     creases; nail: 0 = none (a glove); shine: oily (over 0) or dry and lined; hem: mm a
     glove's end stands off the wrist. */
  const KINDS = {
    man: { w: 1, d: 1, bone: 1, cord: 1, line: 1, vein: 0.7, nail: 1, free: 0.9, shine: -0.08 },
    woman: { w: 0.925, d: 0.94, bone: 0.55, cord: 0.35, line: 0.7, vein: 0.2, nail: 0.95, free: 2.4, shine: 0.08 },
    child: { w: 1.03, d: 1.06, bone: 0, cord: 0, line: 0.6, vein: 0, nail: 0.92, free: 0.4, shine: 0.06 },
    old: { w: 0.96, d: 0.90, bone: 1.7, cord: 2.0, line: 1.6, vein: 1, nail: 1, free: 1.0, shine: -0.6 },
    glove: { w: 1.09, d: 1.10, bone: 0.45, cord: 0, line: 0.5, vein: 0, nail: 0, free: 0, shine: 0, hem: 2.2 },
  };
  // the palm, wrist crease (0) to knuckles (1): half width, back, palm side
  const PALM_ROWS = through([[0, 32.0, 23.4, 23.4], [0.10, 32.6, 21.5, 22.4], [0.24, 35.2, 18.7, 19.8], [0.42, 39.2, 16.6, 16.0], [0.62, 41.6, 15.3, 13.6], [0.82, 42.3, 14.4, 13.4], [1, 41.8, 13.6, 14.0]]);
  // the thumb where its bones lie straight, off the side of the palm
  const TH_D = (function () { const d = [-0.50, -0.44, -0.745], l = Math.hypot(d[0], d[1], d[2]); return d.map(function (v) { return v / l; }); })();
  const TH_NAIL = 145;                       // where its back faces, degrees round it (0 = the index finger, 90 = the back of the hand)
  const cross3 = function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; };
  const unit3 = function (a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const SKINS = {};
  function drawSkin(lod, kind) {
    const key = lod + kind;
    if (SKINS[key]) return SKINS[key];
    const fine = lod <= 0, K = KINDS[kind], m = fine ? 5 : 3, M = 2 * m + 2, RAD = Math.PI / 180;
    const pos = [], inf = [], amp = [], fx = [], tag = [], tris = [], zones = [];
    const FN = FINGERS.map(function (f) {
      return { o: [f.x * 1000, 0, f.z * 1000], d: [Math.sin(f.splay), 0, -Math.cos(f.splay)], l: [Math.cos(f.splay), 0, Math.sin(f.splay)],
        L: f.seg.map(function (v) { return v * 1000; }), k: f.r * 1000 / 9.4 };
    });
    const TA = THUMB.base.map(function (v) { return v * 1000; }), TL = THUMB.seg.map(function (v) { return v * 1000; });
    // influence: [joint, share of its bend, weight]; joints 0..2 index knuckle/middle/tip, 3.. middle, 6.. ring, 9.. little, 12.. thumb
    // amplitude: how far it stands out on the back (below 0: on the palm side) when its joint is bent, and when it is straight; fx: [crease, blush, palm 0..0.8 / nail 0.86 / its edge 1]
    const add = function (p, I, a, c, t) { pos.push(p[0], p[1], p[2]); inf.push(I); amp.push(a || null); fx.push(c || [0, 0, 0]); tag.push(t || null); return pos.length / 3 - 1; };
    const face = function (a, b, c, z) { tris.push(a, b, c); zones.push(z); };
    const quad = function (a0, a1, b1, b0, z) { face(a0, a1, b1, z); face(a0, b1, b0, z); };
    const round = function (v, e) { return Math.sign(v) * Math.pow(Math.abs(v), 2 / e); };
    const zAt = function (x) {              // how far down the hand the knuckle line is at x
      let i = 0;
      while (i < 2 && x > FN[i + 1].o[0]) i++;
      const a = FN[i].o, b = FN[i + 1].o, t = Math.max(-0.35, Math.min(1.35, (x - a[0]) / (b[0] - a[0])));
      return -(a[2] + (b[2] - a[2]) * t);
    };
    // ---- the palm: columns = the radial edge, 4 x m over the back, the ulnar edge, 4 x m back under the palm
    const C = 2 + 8 * m;
    const col = function (c) {
      if (c === 0) return { s: -1, i: 0, th: Math.PI };
      if (c === 4 * m + 1) return { s: 1, i: 3, th: 0 };
      const back = c <= 4 * m, n = back ? c - 1 : 8 * m + 1 - c, i = Math.floor(n / m), k = n % m;
      return { n: n, i: i, k: k, back: back, th: (back ? 1 : -1) * Math.PI * (m - k) / (m + 1) };
    };
    const TB = unit3([0 - TH_D[1] * TH_D[0], 1 - TH_D[1] * TH_D[1], 0 - TH_D[1] * TH_D[2]]), TU = cross3(TH_D, TB);      // round the thumb: the back of the hand, the index finger
    const thDir = function (deg) { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [TU[0] * c + TB[0] * s, TU[1] * c + TB[1] * s, TU[2] * c + TB[2] * s]; };
    const thB = thDir(TH_NAIL), thL = thDir(TH_NAIL - 90);
    // the ball of the thumb seen from the palm: how far down (y) its flesh reaches at x, z
    const ballY = function (x, z) {
      const r = 14.6 * K.d, wx = x - TA[0], wz = z - TA[2], d = TH_D, A = 1 - d[1] * d[1];
      const s = wx * d[0] + wz * d[2], B = -s * d[1], Q = wx * wx + wz * wz - s * s - r * r, disc = B * B - A * Q;
      const y = (-B - Math.sqrt(Math.max(0, disc))) / A + TA[1], t = s + (y - TA[1]) * d[1];
      return disc <= 0 ? 0 : mix(0, y, smooth(-22, 8, t) * (1 - smooth(TL[0] - 4, TL[0] + 16, t)));
    };
    const smin = function (a, b, k) { return 0.5 * (a + b - Math.sqrt((a - b) * (a - b) + k * k)); };
    const thumbShare = function (p) {
      const w = [p[0] - TA[0], p[1] - TA[1], p[2] - TA[2]], t = Math.max(0, Math.min(TL[0], w[0] * TH_D[0] + w[1] * TH_D[1] + w[2] * TH_D[2]));
      const q = Math.hypot(w[0] - TH_D[0] * t, w[1] - TH_D[1] * t, w[2] - TH_D[2] * t);
      return (1 - smooth(13, 33, q)) * smooth(0, 14, t + 3);
    };
    // the three lines of a palm: heart, head, life
    const palmLine = function (x, z) {
      let v = 0;
      [[[39, -70], [18, -79], [-4, -83], [-18, -93]], [[-37, -68], [-14, -66], [8, -58], [25, -44]], [[-35, -66], [-12, -58], [-5, -38], [-6, -14]]].forEach(function (L) {
        for (let k = 0; k < 3; k++) {
          const a = L[k], b = L[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
          v = Math.max(v, bell(Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t), 5.0));
        }
      });
      return v;
    };
    const onFinger = function (c, t) { const q = col(c); return { f: q.i, a: t, u: q.s != null ? 0.5 + 0.25 * q.s : (((Math.PI * 0.5 - q.th) / (2 * Math.PI) + 0.5) % 1 + 1) % 1 }; };       // (its place on the skin chart)
    const palmCol = function (u, c) {
      const q = col(c), side = q.s != null, wx = side ? q.s : Math.cos(Math.PI * (1 - (q.n + 1) / (4 * m + 1)));
      const f = FN[q.i], rw = 10.3 * f.k, off = rw * Math.cos(q.th), kx = side ? q.s * 0.985 : (f.o[0] + off) / 42;
      const hem = (K.hem || 0) * (1 - smooth(0.05, 0.35, u)), W = PALM_ROWS(u, 1) * mix(1, K.w, smooth(0.1, 0.8, u)) + hem, xi = mix(wx, kx, smooth(0.02, 0.8, u)), z = -u * zAt(W * xi);
      const x = W * xi - (xi < 0 ? 8.0 * bell(u - 0.23, 0.13) * Math.pow(-xi, 3) * (q.back ? 0.6 : 1) : 0);              // (the thumb's root already stands out beside the wrist)
      const e = mix(2, 2.7, smooth(0.1, 0.6, u)), prof = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(xi), e)), 1 / 2.05);
      let y, a = null, crease = 0, blush = 0, pad = 0;
      const own = Math.sin(Math.abs(q.th));                                     // 1 on the finger's middle line, 0 at its sides
      if (side) y = q.s < 0 ? -1.5 * u - 4 * bell(u - 0.23, 0.13) : -2.5 * u;
      else if (q.back) {
        const lean = 1 - 0.20 * smooth(0, 1, xi) * smooth(0.25, 0.9, u);
        y = (PALM_ROWS(u, 2) * lean * mix(1, K.d, u) + hem) * prof;
        const near = smooth(0.80, 1.06, u), mid = Math.pow(own, 1.6);
        y = mix(y, (y * 0.42 + 12.6 * f.k * 0.58 * K.d) * mix(0.80, 1.02, mid), near);
        // the cords to the fingers, and the hollows between them
        const run = smooth(0.12, 0.40, u) * (1 - smooth(0.86, 1.0, u));
        y += K.cord * run * (1.15 * (own > 0.99 ? 1 : 0) - 0.55 * (1 - mid));
        // the knuckle under the skin
        a = [K.bone * (1.7 * mid - 1.7 * (1 - mid)) * bell(u - 1.0, 0.10), 0.5 * K.line * mid * bell(u - 1.0, 0.05)];
        crease = 0.12 * (1 - mid) * smooth(0.7, 1, u) + 0.10 * K.cord * run * (1 - mid); blush = 0.32 * mid * bell(u - 1, 0.09) - 0.1 * K.vein * smooth(0.02, 0.16, u) * (1 - smooth(0.76, 0.92, u)) * Math.min(1, own * 1.5);
      } else {
        y = -(PALM_ROWS(u, 3) * mix(1, K.d, u) + hem) * prof;
        y -= 5.6 * K.d * bell(x - 26, 13) * bell(u - 0.40, 0.28) * prof;                              // the little finger's pad
        y -= 6.5 * K.d * bell(x + 21, 13) * bell(u - 0.34, 0.20) * Math.min(1, prof * 1.3);             // the ball of the thumb
        y += 3.4 * bell(x - 3, 11) * bell(u - 0.58, 0.24);                                             // the hollow
        y -= 1.7 * bell(u - 0.95, 0.12) * (0.4 + 0.6 * (1 - own));                                       // the pads under the fingers' gaps
        y = smin(y, ballY(x, z), 4);
        a = [-3.2 * bell(u - 0.90, 0.20), 0, q.i * 3];
        pad = 0.8 * smooth(0, 0.22, u); blush = 0.26 * bell(x - 25, 12) * bell(u - 0.35, 0.25) + 0.26 * bell(u - 0.93, 0.10);
        crease = 0.04 + 0.08 * bell(x - 2, 12) * bell(u - 0.6, 0.25) + 0.05 * K.line * palmLine(x, z);
      }
      const p = [x, y, z], tw = u > 0.04 ? thumbShare(p) : 0, t = -z + f.o[2];
      const bend = q.back || side ? smooth(-13, 11, t) : smooth(-7, 17, t);
      return { p: p, I: tw > 0.02 ? [[12, tw, 1]] : [[q.i * 3, bend, 1]], a: a, fx: [crease, blush, side ? 0.32 * smooth(0, 0.22, u) : pad] };
    };
    const rings = [], uOf = [], soft = [];
    const stub = add([0, 0, WRIST.dome * 1000], [[0, 0, 1]], null, null, { stub: 9 });
    const SR = fine ? [3, 2, 1] : [2];
    SR.forEach(function (n) {               // (the ball, or the long wrist: placed by the pose)
      const R = [];
      for (let c = 0; c < C; c++) { const v = palmCol(0, c); R.push(add(ballAt(v.p[0], v.p[1], n), [[0, 0, 1]], null, v.fx, { stub: n })); }
      rings.push(R); uOf.push(-1);
    });
    const US = fine ? [0, 0.10, 0.21, 0.33, 0.45, 0.57, 0.69, 0.81, 0.90, 0.955, 1.0] : [0, 0.20, 0.42, 0.66, 0.86, 1.0];
    const HA = fine ? [0.21, 0.69] : [0.20, 0.66], HC = [1, fine ? C - 3 : C - 2];            // the hole the thumb grows out of: first and last ring, back and palm column
    const inHole = function (c) { return c === 0 || c > HC[1]; };
    US.forEach(function (u) {
      const R = [];
      for (let c = 0; c < C; c++) {
        if (u > HA[0] && u < HA[1] && inHole(c)) { R.push(-1); continue; }
        const v = palmCol(u, c);
        R.push(add(v.p, v.I, v.a, v.fx, u === 1 ? onFinger(c, 0) : null));
      }
      rings.push(R); uOf.push(u);
    });
    // ---- the fingers: rows [t, half width, back, palm side] off the joints, for a 9.4 mm finger
    const rowsOf = function (L) {
      const a = L[0], b = L[0] + L[1], j = fine;
      return through([[0, 10.3, 12.4, 13.6], [16, 10.3, 11.0, 12.0], [a * 0.62, 9.9, 9.3, 11.0], [a - 9, 9.9, 9.0, 10.2], [a - 3.5, 10.45, 9.6, 9.3], [a, 10.6, 9.9, j ? 8.3 : 8.8], [a + 3.5, 10.4, 9.5, 9.1],
        [a + 9, 9.6, 8.3, 9.7], [a + L[1] * 0.62, 9.3, 7.9, 9.4], [b - 4, 9.25, 7.9, 8.7], [b, 9.35, 7.9, j ? 7.6 : 8.0], [b + 4, 9.2, 7.3, 8.5], [b + 9, 9.0, 6.7, 9.0], [b + 14, 8.5, 6.1, 8.8], [b + 18.5, 7.4, 5.2, 7.7], [b + 22, 5.4, 3.9, 5.7], [b + 24.2, 2.9, 2.2, 3.0]]);
    };
    const fingerRings = function (L) {
      const a = L[0], b = L[0] + L[1];
      return fine ? [a * 0.62, a - 9, a - 3.8, a, a + 3.8, a + 9, a + L[1] * 0.62, b - 4, b, b + 4, b + 9, b + 14, b + 18.5, b + 22, b + 24.2]
        : [a * 0.68, a - 3.5, a + 3.5, a + L[1] * 0.6, b, b + 9, b + 17.5, b + 22.5];
    };
    const F_END = 25.3;
    FN.forEach(function (f) { f.rows = rowsOf(f.L); f.at = fingerRings(f.L); f.end = f.L[0] + f.L[1] + F_END - (20 - f.L[2]) * 0.6; });
    const fingerPt = function (i, t, th, e) {
      const f = FN[i], s = Math.sin(th), c = Math.cos(th), k = f.k;
      const a = f.rows(t, 1) * k * K.w * round(c, e || 2.25), b = f.rows(t, s >= 0 ? 2 : 3) * k * K.d * round(s, e || 2.25);
      return [f.o[0] + f.d[0] * t + f.l[0] * a, b, f.o[2] + f.d[2] * t + f.l[2] * a];
    };
    const fingerInf = function (i, t, th) {
      const L = FN[i].L, b = L[0] + L[1], pal = Math.sin(th) < -0.1;
      if (t < L[0] * 0.5) return [[i * 3, pal ? smooth(-7, 17, t) : smooth(-13, 11, t), 1]];
      if (t < L[0] + L[1] * 0.5) return [[i * 3 + 1, smooth(L[0] - 8, L[0] + 8, t), 1]];
      return [[i * 3 + 2, smooth(b - 6.5, b + 6.5, t), 1]];
    };
    const fingerLook = function (i, t, th) {
      const L = FN[i].L, a = L[0], b = L[0] + L[1], s = Math.sin(th), back = Math.max(0, s), pal = Math.max(0, -s), mid = Math.pow(back, 2);
      const pip = t - a, dip = t - b;
      const crease = K.line * (0.15 * pal * (bell(pip, 4) + bell(dip, 3.6)) + 0.10 * mid * (bell(pip, 5) + 0.6 * bell(dip, 3)));
      const blush = 0.38 * mid * bell(pip, 6) + 0.20 * mid * bell(dip, 5) + 0.28 * smooth(12, 20, dip) * (0.35 + 0.65 * pal) - 0.1 * Math.min(1, K.line) * smooth(0.25, 0.7, pal) * (Math.abs(pip) < 1 || Math.abs(dip) < 1 ? 1 : 0);
      const palm = 0.8 * smooth(0.10, -0.55, s) + 0.25 * smooth(14, 22, dip) * (1 - smooth(0.10, -0.55, s));
      return { fx: [crease, blush, Math.min(0.8, palm)], a: [K.bone * mid * 0.9 * bell(pip, 5) - pal * (3.0 * bell(t - a * 0.52, 12) + 1.2 * bell(pip - 13, 7) + 1.0 * bell(dip - 11, 7)), K.line * mid * (Math.abs(pip) < 1 ? 0.55 : -0.25) * bell(pip, 5)] };
    };
    // one more joined ring past the knuckles, then each finger its own
    {
      const R = [], T8 = 8;
      for (let c = 0; c < C; c++) {
        const q = col(c), f = FN[q.i], v = palmCol(1, c), e = fingerPt(q.i, 16, q.th), g = q.s != null ? 0.5 : 0.52;
        const p = [mix(v.p[0], e[0], g), mix(v.p[1], e[1], g), mix(v.p[2], e[2], g)], look = fingerLook(q.i, T8, q.th), mid = Math.pow(Math.max(0, Math.sin(q.th)), 1.6), pal = Math.sin(q.th) < -0.1;
        R.push(add(p, fingerInf(q.i, T8, q.th), [q.back ? K.bone * (1.0 * mid - 1.0 * (1 - mid)) : q.s != null ? 0 : -2.0, 0], [0.12 * (1 - Math.abs(Math.sin(q.th))) + look.fx[0], look.fx[1], look.fx[2]], onFinger(c, T8)));
        void f; void pal;
      }
      rings.push(R); uOf.push(2);
    }
    for (let r = 0; r < rings.length; r++) if (uOf[r] === -1 && r === 0) for (let c = 0; c < C; c++) face(rings[0][c], stub, rings[0][(c + 1) % C], "n");
    for (let r = 0; r < rings.length - 1; r++) for (let c = 0; c < C; c++) {
      const c1 = (c + 1) % C, A = rings[r], B = rings[r + 1];
      if (A[c] < 0 || A[c1] < 0 || B[c] < 0 || B[c1] < 0) continue;
      if (uOf[r] >= HA[0] && uOf[r + 1] <= HA[1] && inHole(c) && inHole(c1)) continue;
      const back = c >= 1 && c1 <= 4 * m && c1 > c;
      quad(A[c], A[c1], B[c1], B[c], !back || uOf[r] < 0 ? "n" : uOf[r + 1] <= 1 ? "b" : col(c).i === col(c1).i ? col(c).i : "n");
    }
    const T8R = rings[rings.length - 1];
    const cOf = function (i, k, back) { const n = i * m + k; return back ? 1 + n : 8 * m + 1 - n; };
    const WEB = [15.5, 14.5, 17.0];
    const webs = [];
    for (let i = 0; i < 3; i++) {
      const a = fingerPt(i, WEB[i], 0), b = fingerPt(i + 1, WEB[i] - (FN[i + 1].o[2] - FN[i].o[2]) * -1, Math.PI);
      webs.push(add([(a[0] + b[0]) / 2, -3.0, (a[2] + b[2]) / 2], [[i * 3, 0.9, 0.5], [i * 3 + 3, 0.9, 0.5]], null, [0.30, 0.10, 0.40], { web: i, a: 15 }));
    }
    for (let i = 0; i < 4; i++) {
      const loop0 = [], loops = [];
      for (let k = 0; k < M; k++) {
        const th = Math.PI - k * 2 * Math.PI / M;
        loop0.push(k === 0 ? (i ? -1 : T8R[0]) : k === m + 1 ? (i < 3 ? -1 : T8R[4 * m + 1]) : k <= m ? T8R[cOf(i, k - 1, true)] : T8R[cOf(i, M - 1 - k, false)]);
        void th;
      }
      const put = function (t, web) {
        const R = [];
        for (let k = 0; k < M; k++) {
          const th = Math.PI - k * 2 * Math.PI / M;
          if (web && k === 0 && i > 0) { R.push(webs[i - 1]); continue; }
          if (web && k === m + 1 && i < 3) { R.push(webs[i]); continue; }
          const tt = web ? (Math.sin(th) < -0.1 ? t + 2.5 : t) : t, L = fingerLook(i, tt, th);
          R.push(add(fingerPt(i, tt, th), fingerInf(i, tt, th), L.a, L.fx, { f: i, a: tt, u: (k / M + 0.25) % 1 }));
        }
        loops.push(R);
      };
      put(16, true);
      FN[i].at.forEach(function (t) { put(t, false); });
      for (let k = 0; k < M; k++) {
        const k1 = (k + 1) % M, a0 = loop0[k], a1 = loop0[k1], b0 = loops[0][k], b1 = loops[0][k1];
        if (a0 >= 0 && a1 >= 0) quad(a0, a1, b1, b0, i); else if (a0 >= 0) face(a0, b1, b0, i); else face(b0, a1, b1, i);
      }
      if (i < 3) {
        face(T8R[cOf(i, m - 1, true)], T8R[cOf(i + 1, 0, true)], webs[i], "n");
        face(T8R[cOf(i + 1, 0, false)], T8R[cOf(i, m - 1, false)], webs[i], "n");
      }
      for (let r = 0; r < loops.length - 1; r++) for (let k = 0; k < M; k++) { const k1 = (k + 1) % M; quad(loops[r][k], loops[r][k1], loops[r + 1][k1], loops[r + 1][k], i); }
      const f = FN[i], tip = add([f.o[0] + f.d[0] * f.end, -0.6, f.o[2] + f.d[2] * f.end], [[i * 3 + 2, 1, 1]], null, [0, 0.16, 0.7], { f: i, a: f.end, u: 0.5 }), last = loops[loops.length - 1];
      for (let k = 0; k < M; k++) face(last[k], last[(k + 1) % M], tip, i);
    }
    // ---- the thumb: rows [t from its root, half width, back, pad side]
    const mcp = TL[0], ip = TL[0] + TL[1];
    const TR = through([[14, 13.4, 11.6, 14.5], [28, 14.2, 12.0, 14.8], [38, 13.4, 11.4, 13.2], [mcp, 12.9, 11.8, 12.0], [mcp + 5, 12.2, 11.0, 11.8], [mcp + 15, 11.3, 9.6, 12.0], [ip - 5, 11.7, 9.9, 10.8], [ip, 12.1, 10.4, fine ? 9.4 : 10.0], [ip + 5, 12.0, 9.5, 10.4], [ip + 11, 12.0, 8.3, 11.2], [ip + 17, 11.4, 7.3, 11.0], [ip + 23.5, 9.7, 6.2, 9.4], [ip + 28, 7.0, 4.6, 6.8], [ip + 30.8, 3.6, 2.6, 3.4]]);
    const T_END = ip + 32;
    const thumbPt = function (t, deg) {
      const th = (deg - TH_NAIL + 90) * RAD, s = Math.sin(th), c = Math.cos(th), a = TR(t, 1) * K.w * round(c, 2.2), b = TR(t, s >= 0 ? 2 : 3) * K.d * round(s, 2.2);
      return [TA[0] + TH_D[0] * t + thL[0] * a + thB[0] * b, TA[1] + TH_D[1] * t + thL[1] * a + thB[1] * b, TA[2] + TH_D[2] * t + thL[2] * a + thB[2] * b];
    };
    const thumbInf = function (t) {
      if (t < mcp - 14) return [[12, 1, 1]];
      if (t < mcp + TL[1] * 0.5) return [[13, smooth(mcp - 14, mcp + 13, t), 1]];
      return [[14, smooth(ip - 8, ip + 8, t), 1]];
    };
    const thumbLook = function (t, deg) {
      const s = Math.sin((deg - TH_NAIL + 90) * RAD), back = Math.max(0, s), pal = Math.max(0, -s), mid = back * back;
      return { fx: [K.line * (0.40 * pal * bell(t - ip, 2.8) + 0.10 * mid * bell(t - ip, 5)), 0.22 * mid * bell(t - ip, 7) + 0.14 * mid * bell(t - mcp, 8) + 0.15 * smooth(ip + 16, ip + 26, t) * (0.35 + 0.65 * pal), Math.min(0.8, 0.8 * smooth(0.10, -0.55, s) + 0.25 * smooth(ip + 18, ip + 28, t))],
        a: [K.bone * mid * (0.9 * bell(t - ip, 6) + 0.5 * bell(t - mcp, 7)), K.line * mid * 0.5 * (Math.abs(t - ip) < 1 ? 1 : -0.4) * bell(t - ip, 5)] };
    };
    {
      const ra = uOf.indexOf(HA[0]), rb = uOf.indexOf(HA[1]), rim = [], deg = [];
      const across = [1, 0]; for (let c = C - 1; c >= HC[1]; c--) across.push(c);
      const push = function (r, c, d) { rim.push(rings[r][c]); deg.push(d); };
      const n = across.length - 1, q = rb - ra;
      across.forEach(function (c, j) { push(rb, c, 45 - 90 * j / n); });
      for (let r = rb - 1; r > ra; r--) push(r, HC[1], -45 - 90 * (rb - r) / q);
      for (let j = n; j >= 0; j--) push(ra, across[j], -135 - 90 * (n - j) / n);
      for (let r = ra + 1; r < rb; r++) push(r, 1, -225 - 90 * (r - ra) / q);
      const N = rim.length, loops = [rim]; soft.push(rim);
      const put = function (tf) { const R = []; for (let k = 0; k < N; k++) { const t = tf(deg[k]), L = thumbLook(t, deg[k]); R.push(add(thumbPt(t, deg[k]), thumbInf(t), L.a, L.fx, { f: 4, a: t, u: (((deg[k] - TH_NAIL) / -360 + 0.5) % 1 + 1) % 1 })); } loops.push(R); };
      const cs = function (d) { return Math.cos(d * RAD); };
      if (fine) { put(function (d) { return 28 + 7 * cs(d); }); put(function (d) { return 36.5 + 3.5 * cs(d); }); } else put(function (d) { return 32 + 6 * cs(d); });
      (fine ? [mcp, mcp + 6, mcp + 15, ip - 6, ip - 1.5, ip + 3, ip + 8, ip + 13, ip + 19, ip + 24.5, ip + 28.5, ip + 31] : [mcp + 2, mcp + 16, ip, ip + 11, ip + 22, ip + 28.5]).forEach(function (t) { put(function () { return t; }); });
      soft.push(loops[1]);
      for (let r = 0; r < loops.length - 1; r++) for (let k = 0; k < N; k++) { const k1 = (k + 1) % N; quad(loops[r][k], loops[r][k1], loops[r + 1][k1], loops[r + 1][k], r ? 4 : "n"); }
      const e = T_END, tip = add([TA[0] + TH_D[0] * e - thB[0], TA[1] + TH_D[1] * e - thB[1], TA[2] + TH_D[2] * e - thB[2]], [[14, 1, 1]], null, [0, 0.15, 0.7], { f: 4, a: e, u: 0.5 }), last = loops[loops.length - 1];
      for (let k = 0; k < N; k++) face(last[k], last[(k + 1) % N], tip, 4);
    }
    const body = pos.length / 3;
    ease(pos, inf, tris, soft.flat(), 5);
    // ---- the nails: a plate on each last bone, its root and its sides under the skin
    if (K.nail) for (let i = 0; i < 5; i++) {
      const th = i === 4, f = th ? null : FN[i], b = th ? ip : f.L[0] + f.L[1], k = th ? 1.18 : f.k * (0.6 + 0.4 * (th ? 1 : f.L[2] / 20)), nx = fine ? 4 : 2;
      const hw = function (t) { return th ? TR(t, 1) * K.w : f.rows(t, 1) * f.k * K.w; }, hb = function (t) { return th ? TR(t, 2) * K.d : f.rows(t, 2) * f.k * K.d; };
      const t0 = b + (th ? 11.5 : 9.0 * (f.L[2] / 20) + 0.4), t1 = b + (th ? 26.5 : 21.2 - (20 - f.L[2]) * 0.6), t2 = t1 + K.free;
      const wide = hw(b + (th ? 17 : 13)) * 0.74 * K.nail, tm = mix(t0, t1, 0.62), e = 2.25;
      const skin = function (t, a) { return hb(t) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(a) / hw(t), e)), 1 / e); };
      // [along, off the skin at the middle, off it at the sides, how far the middle runs ahead of the sides, width, shade]
      const rows = fine ? [[t0 - 0.6, 0.02, 0.02, -1.9, 0.70, 0.88], [t0 + 1.3, 0.32, 0.34, -1.2, 0.90, 0.90], [tm, 0.48, 0.42, 0, 0.96, 0.86], [t1 - 0.5, 0.48, 0.36, 1.5, 0.94, 0.86], [t1, 0.48, 0.36, 1.6, 0.93, 0.98], [t2, 0.35, 0.25, 2.0, 0.87, 1], [t2 - 0.1, -0.35, -0.5, 2.0, 0.88, 0.98], [t1 - 1.5, -1.8, -1.8, 1.6, 0.86, 0.6]]
        : [[t0, 0.4, 0.5, -1.2, 0.80, 0.88], [t1 - 0.6, 0.8, 0.9, 1.4, 0.94, 0.86], [t2, 0.5, 0.6, 1.8, 0.86, 1]];
      const G = rows.map(function (r, j) {
        const R = [];
        for (let x = 0; x <= nx; x++) {
          const s = x / nx * 2 - 1, a = s * wide * r[4], t = r[0] - r[3] * k * s * s, ts = Math.min(t, tm);
          const h = skin(ts, a) + (t - ts) * (skin(tm, a) - skin(tm - 4, a)) / 4 + mix(r[1], r[2], s * s) * k;
          const p = th ? [TA[0] + TH_D[0] * t + thL[0] * a + thB[0] * h, TA[1] + TH_D[1] * t + thL[1] * a + thB[1] * h, TA[2] + TH_D[2] * t + thL[2] * a + thB[2] * h]
            : [f.o[0] + f.d[0] * t + f.l[0] * a, h, f.o[2] + f.d[2] * t + f.l[2] * a];
          R.push(add(p, [[i * 3 + 2, 1, 1]], null, [j === 0 ? 0.45 : j === 1 ? 0.06 : 0, 0, r[5]], { f: i, a: t, u: 0.5 }));
        }
        return R;
      });
      for (let j = 0; j < G.length - 1; j++) for (let x = 0; x < nx; x++) quad(G[j][x], G[j][x + 1], G[j + 1][x + 1], G[j + 1][x], "n");
    }
    return (SKINS[key] = finishSkin({ lod: lod, kind: kind, K: K, FN: FN, pos: pos, inf: inf, amp: amp, fx: fx, tag: tag, tris: tris, zones: zones, body: body, thB: thB, thL: thL, TA: TA, TL: TL }));
  }
  // the corners `V` drawn toward their neighbours, and their share of the thumb's turn with them: the web between thumb and hand
  function ease(pos, inf, tris, V, times) {
    const near = new Map(V.map(function (v) { return [v, new Set()]; }));
    for (let f = 0; f < tris.length; f += 3) for (let a = 0; a < 3; a++) { const n = near.get(tris[f + a]); if (n) { n.add(tris[f + (a + 1) % 3]); n.add(tris[f + (a + 2) % 3]); } }
    const share = function (v) { const q = inf[v][0]; return q[0] === 12 ? q[1] : q[0] > 12 ? 1 : 0; };
    for (let n = 0; n < times; n++) {
      const to = V.map(function (v) { const s = near.get(v), o = [0, 0, 0, 0]; s.forEach(function (w) { o[0] += pos[w * 3]; o[1] += pos[w * 3 + 1]; o[2] += pos[w * 3 + 2]; o[3] += share(w); }); return o.map(function (x) { return x / s.size; }); });
      V.forEach(function (v, i) { for (let a = 0; a < 3; a++) pos[v * 3 + a] += (to[i][a] - pos[v * 3 + a]) * 0.45; inf[v] = [[12, share(v) + (to[i][3] - share(v)) * 0.45, 1]]; });
    }
  }
  /* Corners split where the skin chart is cut: `place(corner, zone)` says where
     a face's corner lies on it. src: the corner behind each vertex; uv and index
     for the right hand and for its mirror. */
  function cutChart(tris, zones, place) {
    const map = new Map(), src = [], uv = [], uvL = [], idx = new Uint16Array(tris.length), idxL = new Uint16Array(tris.length);
    for (let f = 0; f < zones.length; f++) {
      const z = zones[f], v = [tris[f * 3], tris[f * 3 + 1], tris[f * 3 + 2]], q = v.map(function (i) { return place(i, z); }), finger = typeof z === "number";
      if (finger && Math.max(q[0][0], q[1][0], q[2][0]) - Math.min(q[0][0], q[1][0], q[2][0]) > 0.5) q.forEach(function (c, i) { if (c[0] < 0.5) q[i] = [c[0] + 1, c[1]]; });
      const o = v.map(function (i, k) {
        const u = finger ? fingerUV(z, q[k][0], q[k][1]) : q[k], key = i + ":" + Math.round(u[0] * 4096) + ":" + Math.round(u[1] * 4096);
        let n = map.get(key);
        if (n == null) {
          map.set(key, n = src.length); src.push(i); uv.push(u[0], u[1]);
          // (a left hand's chart runs the other way inside each patch, or its letters would read backwards)
          const ax = z === "b" ? (INK_PALM + 1) / 2 : finger ? (z + 0.5) * INK_COL : null;
          uvL.push(ax == null ? u[0] : 2 * ax - u[0], u[1]);
        }
        return n;
      });
      idx[f * 3] = o[0]; idx[f * 3 + 1] = o[1]; idx[f * 3 + 2] = o[2];
      idxL[f * 3] = o[0]; idxL[f * 3 + 1] = o[2]; idxL[f * 3 + 2] = o[1];
    }
    return { src: new Uint16Array(src), uv: { "1": new THREE.BufferAttribute(new Float32Array(uv), 2), "-1": new THREE.BufferAttribute(new Float32Array(uvL), 2) },
      index: { "1": new THREE.BufferAttribute(idx, 1), "-1": new THREE.BufferAttribute(idxL, 1) } };
  }
  const backOfHand = function (x, z) { return [INK_PALM + (1 - INK_PALM) * Math.min(1, Math.max(0, (x / 1000 + PALM.hw) / (2 * PALM.hw))), Math.min(1, Math.max(0, -z / 1000 / PALM.len))]; };
  // the drawing as flat arrays
  function finishSkin(T) {
    const nv = T.pos.length / 3, J = new Int8Array(nv * 2), S = new Float32Array(nv * 2), W = new Float32Array(nv * 2), A = new Float32Array(nv * 2), AJ = new Int8Array(nv), FI = new Int8Array(nv).fill(-1), CS = new Float32Array(nv), X = new Float32Array(nv * 3), ST = new Int8Array(nv);
    for (let i = 0; i < nv; i++) {
      const I = T.inf[i], a = T.amp[i];
      for (let k = 0; k < 2; k++) { const q = I[k] || [0, 0, 0]; J[i * 2 + k] = q[0]; S[i * 2 + k] = q[1]; W[i * 2 + k] = q[2]; }
      if (a) { A[i * 2] = a[0]; A[i * 2 + 1] = a[1]; }
      AJ[i] = a && a[2] != null ? a[2] : I[0][0];
      X[i * 3] = T.fx[i][0]; X[i * 3 + 1] = T.fx[i][1]; X[i * 3 + 2] = T.fx[i][2];
      const g = T.tag[i];
      ST[i] = g && g.stub || 0;
      if (g && g.f < 4 && g.u != null && g.a > 17) { FI[i] = g.f; CS[i] = -Math.cos(2 * Math.PI * (g.u - 0.25)); }           // (-1 the thumb's side of a finger .. 1 the little finger's)
    }
    const L5 = T.FN.map(function (f) { return f.L; }).concat([T.TL]);
    const place = function (v, z) {                      // where corner v of a face in zone z lies on the chart
      if (z === "b") return backOfHand(T.pos[v * 3], T.pos[v * 3 + 2]);
      const g = T.tag[v];
      if (z === "n" || !g) return INK_BLANK;
      const L = L5[z], t = g.a, a = t < L[0] ? t / L[0] / 3 : t < L[0] + L[1] ? (1 + (t - L[0]) / L[1]) / 3 : (2 + (t - L[0] - L[1]) / L[2]) / 3;
      return [g.web != null ? (g.web === z ? 0.75 : 0.25) : g.u, a];
    };
    const cut = cutChart(T.tris, T.zones, place);
    const Q = { lod: T.lod, kind: T.kind, K: T.K, FN: T.FN, TA: T.TA, TL: T.TL, thB: T.thB, thL: T.thL, n: nv, body: T.body, rest: new Float32Array(T.pos), J: J, S: S, W: W, A: A, AJ: AJ, FI: FI, CS: CS, X: X, ST: ST,
      tris: new Uint16Array(T.tris), src: cut.src, uv: cut.uv, index: cut.index };
    return Q;
  }
  // a rotation as a quaternion, from the axes a bone had (l0 b0 d0) to those it has (l b d)
  const _r0 = new THREE.Matrix4(), _r1 = new THREE.Matrix4(), _ax = new THREE.Vector3(), _ay = new THREE.Vector3(), _az = new THREE.Vector3();
  function turned(l0, b0, d0, l, b, d, out, o) {
    _r0.makeBasis(_ax.fromArray(l0), _ay.fromArray(b0), _az.set(-d0[0], -d0[1], -d0[2])).transpose();
    _r1.makeBasis(_ax.fromArray(l), _ay.fromArray(b), _az.set(-d[0], -d[1], -d[2])).multiply(_r0);
    _q.setFromRotationMatrix(_r1);
    out[o] = _q.x; out[o + 1] = _q.y; out[o + 2] = _q.z; out[o + 3] = _q.w;
  }
  const perp = function (v, d) { const k = v[0] * d[0] + v[1] * d[1] + v[2] * d[2]; return [v[0] - k * d[0], v[1] - k * d[1], v[2] - k * d[2]]; };
  const sub3 = function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; };
  /* every joint of a pose: where it was and is (O0, O1), the turn of the bone
     before it and after it (QA, QB), and how far it is bent */
  function jointsOf(T, joints) {
    const O0 = new Float64Array(45), O1 = new Float64Array(45), QA = new Float64Array(60), QB = new Float64Array(60), flex = new Float64Array(15), mm = function (p) { return [p[0] * 1000, p[1] * 1000, p[2] * 1000]; };
    for (let j = 0; j < 15; j++) QA[j * 4 + 3] = QB[j * 4 + 3] = 1;
    const chain = function (i, pts, l0, b0, d0, L, o0, ls, bs, ds) {
      let t = 0;
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k;
        for (let a = 0; a < 3; a++) { O0[j * 3 + a] = o0[a] + d0[a] * t; O1[j * 3 + a] = pts[k][a]; }
        t += L[k];
        turned(l0, b0, d0, ls[k], bs[k], ds[k], QB, j * 4);
        if (k) for (let a = 0; a < 4; a++) QA[j * 4 + a] = QB[(j - 1) * 4 + a];
        const p = k ? ds[k - 1] : i === 4 ? d0 : [d0[0], 0, d0[2]];
        flex[j] = Math.acos(Math.max(-1, Math.min(1, p[0] * ds[k][0] + p[1] * ds[k][1] + p[2] * ds[k][2])));
      }
    };
    const mid = [0, 0, 0];                      // what the fingers close round
    joints.fingers.forEach(function (c, i) {
      const pts = c.map(mm), f = T.FN[i], ds = [0, 1, 2].map(function (k) { return unit3(sub3(pts[k + 1], pts[k])); });
      const a = cross3(ds[0], ds[1]), b = cross3(ds[1], ds[2]);
      let n = [a[0] + b[0], a[1] + b[1], a[2] + b[2]], h = null, hl = 0;
      if (n[0] < 0) n = [-n[0], -n[1], -n[2]];
      ds.forEach(function (d) { const l = Math.hypot(d[0], d[2]); if (l > hl) { hl = l; h = d[2] <= 0 ? [-d[2] / l, 0, d[0] / l] : [d[2] / l, 0, -d[0] / l]; } });
      n = unit3([n[0] + h[0] * 0.05, n[1], n[2] + h[2] * 0.05]);
      const ls = ds.map(function (d) { return unit3(perp(n, d)); }), bs = ds.map(function (d, k) { return cross3([-d[0], -d[1], -d[2]], ls[k]); });
      chain(i, pts, f.l, [0, 1, 0], f.d, f.L, f.o, ls, bs, ds);
      if (i === 1 || i === 2) for (let k = 0; k < 4; k++) for (let x = 0; x < 3; x++) mid[x] += pts[k][x] / 8;
      if (i === 1 || i === 2) { const L = f.L[0] + f.L[1] + f.L[2], e = Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1], pts[3][2] - pts[0][2]) / L; mid[1] -= 32 * smooth(0.55, 0.95, e); }
    });
    {
      // the thumb's pad faces what the hand holds; bent, it faces the way it bends
      const pts = joints.thumb.map(mm), ds = [0, 1, 2].map(function (k) { return unit3(sub3(pts[k + 1], pts[k])); }), D0 = TH_D;
      const padAt = function (k) { return unit3(perp(sub3(mid, pts[k].map(function (v, a) { return (v + pts[k + 1][a]) / 2; })), ds[k])); };
      const bend = function (a, b, d) { const v = perp(sub3(b, a), d); return v; };
      const b12 = bend(ds[0], ds[1], ds[1]), b23 = bend(ds[1], ds[2], ds[2]), g = joints.pad;
      const pads = [null, 1, 2].map(function (k) {
        if (!k) return null;
        const p = g ? unit3(perp(g, ds[k])) : padAt(k), w1 = k === 1 ? 1.2 : 0.5, w2 = 1.6;
        const c = k === 1 ? perp(b23, ds[1]) : b23;
        return unit3(perp([p[0] * 0.8 + b12[0] * w1 + c[0] * w2, p[1] * 0.8 + b12[1] * w1 + c[1] * w2, p[2] * 0.8 + b12[2] * w1 + c[2] * w2], ds[k]));
      });
      _ax.fromArray(D0); _ay.fromArray(ds[0]); _q.setFromUnitVectors(_ax, _ay);
      const sw = _az.fromArray(T.thB).applyQuaternion(_q).toArray();
      const b1 = pads[1].map(function (v) { return -v; }), b2 = pads[2].map(function (v) { return -v; }), b0 = unit3(perp([sw[0] * 0.65 + b1[0] * 0.35, sw[1] * 0.65 + b1[1] * 0.35, sw[2] * 0.65 + b1[2] * 0.35], ds[0]));
      const bs = [b0, b1, b2], ls = ds.map(function (d, k) { return cross3(bs[k], [-d[0], -d[1], -d[2]]); });
      chain(4, pts, T.thL, T.thB, D0, T.TL, T.TA, ls, bs, ds);
    }
    const ends = new Float64Array(48);
    joints.fingers.forEach(function (c, i) { for (let k = 0; k < 4; k++) for (let a = 0; a < 3; a++) ends[(i * 4 + k) * 3 + a] = c[k][a] * 1000; });
    return { O0: O0, O1: O1, QA: QA, QB: QB, flex: flex, ends: ends };
  }
  function bendSkin(T, pose) {
    const G = jointsOf(T, pose._joints), nv = T.n, P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), R = T.rest, O0 = G.O0, O1 = G.O1, QA = G.QA, QB = G.QB;
    const bent = new Float64Array(15), flat = new Float64Array(15);
    for (let j = 0; j < 15; j++) { bent[j] = smooth(0.25, 1.45, G.flex[j]); flat[j] = 1 - smooth(0.12, 0.75, G.flex[j]); }
    const back = pose.stub != null ? pose.stub : 0.070, long = back > WRIST.dome, cup = (pose.cup || 0) * 500;
    for (let i = 0; i < nv; i++) {
      let x = R[i * 3], y = R[i * 3 + 1], z = R[i * 3 + 2];
      const st = T.ST[i];
      if (st) {
        if (long) { z = st === 9 ? (back + 0.010) * 1000 : back * 1000 * (T.lod > 0 ? 1 : [0.4, 0.8, 1][st - 1]); if (st !== 9) { const k = (st === 3 ? 0.9 : 0.97) / Math.cos(BALL[st - 1]); x *= k; y *= k; } }
        P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
        continue;
      }
      const aj = T.AJ[i], up = T.A[i * 2] * bent[aj] + T.A[i * 2 + 1] * flat[aj];
      if (up) { if (aj >= 12) { x += T.thB[0] * up; y += T.thB[1] * up; z += T.thB[2] * up; } else y += up; }
      if (cup && aj < 12 && y < -6 && z > -96) y += cup * Math.max(0, 1 - (x / 40) * (x / 40)) * Math.sin(Math.PI * Math.min(1, -z / 96));
      let px = 0, py = 0, pz = 0;
      for (let k = 0; k < 2; k++) {
        const w = T.W[i * 2 + k];
        if (!w) break;
        const j = T.J[i * 2 + k], s = T.S[i * 2 + k], a = j * 4, o = j * 3;
        const sg = QA[a] * QB[a] + QA[a + 1] * QB[a + 1] + QA[a + 2] * QB[a + 2] + QA[a + 3] * QB[a + 3] < 0 ? -s : s;
        let qx = QA[a] * (1 - s) + QB[a] * sg, qy = QA[a + 1] * (1 - s) + QB[a + 1] * sg, qz = QA[a + 2] * (1 - s) + QB[a + 2] * sg, qw = QA[a + 3] * (1 - s) + QB[a + 3] * sg;
        const l = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw); qx *= l; qy *= l; qz *= l; qw *= l;
        const vx = x - O0[o], vy = y - O0[o + 1], vz = z - O0[o + 2];
        const tx = 2 * (qy * vz - qz * vy), ty = 2 * (qz * vx - qx * vz), tz = 2 * (qx * vy - qy * vx);
        px += w * (O1[o] + vx + qw * tx + qy * tz - qz * ty); py += w * (O1[o + 1] + vy + qw * ty + qz * tx - qx * tz); pz += w * (O1[o + 2] + vz + qw * tz + qx * ty - qy * tx);
      }
      P[i * 3] = px; P[i * 3 + 1] = py; P[i * 3 + 2] = pz;
    }
    pressFingers(T, P, G);
    normalsOf(P, T.tris, N);
    // where it meets the arm, the skin is lit as the arm is: the slope of the palm's heel stops short of the crease
    for (let o = 0; o < nv * 3; o += 3) {
      const z = P[o + 2];
      if (z < -16 || z > 1 || T.FI[o / 3] >= 0) continue;
      const nz = N[o + 2] * (1 - smooth(-16, -1, z)), k = Math.sqrt((1 - nz * nz) / Math.max(1e-6, 1 - N[o + 2] * N[o + 2]));
      N[o] *= k; N[o + 1] *= k; N[o + 2] = nz;
    }
    return { P: P, N: N, G: G };
  }
  /* FINGERS SIDE BY SIDE TOUCH. Where two neighbours' flesh would overlap, or
     leave a slot of air of a few mm, the sides that face each other meet half way. */
  function pressFingers(T, P, G) {
    const E = G.ends, half = [10.0, 9.4, 8.4];
    for (let i = 0; i < T.body; i++) {
      const f = T.FI[i], c = T.CS[i];
      if (f < 0 || !c) continue;
      const g = c > 0 ? f + 1 : f - 1;
      if (g < 0 || g > 3) continue;
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      let bd = Infinity, bx = 0, by = 0, bz = 0, bk = 0, bt = 0;
      for (let k = 0; k < 3; k++) {
        const o = (g * 4 + k) * 3, ex = E[o], ey = E[o + 1], ez = E[o + 2], ax = E[o + 3] - ex, ay = E[o + 4] - ey, az = E[o + 5] - ez;
        let t = ((x - ex) * ax + (y - ey) * ay + (z - ez) * az) / (ax * ax + ay * ay + az * az); t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = ex + ax * t - x, py = ey + ay * t - y, pz = ez + az * t - z, d = px * px + py * py + pz * pz;
        if (d < bd) { bd = d; bx = px; by = py; bz = pz; bk = k; bt = k + t; }
      }
      if (bt > 2.9 || bd < 1) continue;
      bd = Math.sqrt(bd);
      const gap = bd - half[bk] * T.FN[g].k * T.K.w;
      if (gap > 4.2) continue;
      const m = 0.5 * gap * (gap > 0 ? 1 - smooth(2.4, 4.2, gap) : 1) * Math.pow(Math.abs(c), 1.5) / bd;
      P[i * 3] = x + bx * m; P[i * 3 + 1] = y + by * m; P[i * 3 + 2] = z + bz * m;
    }
  }
  function normalsOf(P, F, N) {
    N.fill(0);
    for (let f = 0; f < F.length; f += 3) {
      const a = F[f] * 3, b = F[f + 1] * 3, c = F[f + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      N[a] += nx; N[a + 1] += ny; N[a + 2] += nz; N[b] += nx; N[b + 1] += ny; N[b + 2] += nz; N[c] += nx; N[c + 1] += ny; N[c + 2] += nz;
    }
    for (let i = 0; i < N.length; i += 3) { const x = N[i], y = N[i + 1], z = N[i + 2], l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); N[i] = x * l; N[i + 1] = y * l; N[i + 2] = z * l; }
  }
  /* where skin lies against skin it is dark: how near the other bones' flesh is
     to a point 4 mm off each corner */
  function shadeSkin(T, B, joints) {
    const nv = T.n, P = B.P, N = B.N, dark = new Float32Array(nv), S = new Float64Array(15 * 8), R = [9.4, 9.0, 8.2], TR = [13, 11, 10];
    const seg = function (j, a, b, r) { const x = (b[0] - a[0]) * 1000, y = (b[1] - a[1]) * 1000, z = (b[2] - a[2]) * 1000; S.set([a[0] * 1000, a[1] * 1000, a[2] * 1000, x, y, z, 1 / (x * x + y * y + z * z), r], j * 8); };
    for (let k = 0; k < 3; k++) { joints.fingers.forEach(function (c, i) { seg(i * 3 + k, c[k], c[k + 1], R[k] * T.FN[i].k); }); seg(12 + k, joints.thumb[k], joints.thumb[k + 1], TR[k]); }
    for (let i = 0; i < T.body; i++) {
      if (T.ST[i]) continue;
      const x = P[i * 3] + N[i * 3] * 4, y = P[i * 3 + 1] + N[i * 3 + 1] * 4, z = P[i * 3 + 2] + N[i * 3 + 2] * 4;
      let o = 0;
      for (let s = 0; s < 120; s += 8) {
        const vx = x - S[s], vy = y - S[s + 1], vz = z - S[s + 2], ax = S[s + 3], ay = S[s + 4], az = S[s + 5], r = S[s + 7];
        let t = (vx * ax + vy * ay + vz * az) * S[s + 6]; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = vx - ax * t, dy = vy - ay * t, dz = vz - az * t, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < (r + 3.2) * (r + 3.2)) o += Math.min(1, (3.2 + r - Math.sqrt(d2)) / 5);
      }
      const j = T.J[i * 2];
      if (j % 3 || j === 12) { const d = -14 - y; if (d < 3.2 && d > -16 && Math.abs(x) < 38 && z < -6 && z > -92 && j < 12) o += Math.min(1, (3.2 - d) / 5); }
      dark[i] = Math.min(1, o);
    }
    return dark;
  }
  function buildSkin(side, pose, lod, kind) {
    const T = drawSkin(lod, kind), p = resolvePose(pose), B = bendSkin(T, p), dark = shadeSkin(T, B, p._joints), glove = kind === "glove";
    const X = T.X, shine = T.K.shine;
    return handGeo(side, lod, T, B.P, B.N, function (v, q) { const o = v * 3, z = X[o + 2], arm = 1 - smooth(-8, 5, B.P[o + 2]); q[0] = (X[o] + dark[v] * 0.62) * arm; q[1] = X[o + 1]; q[2] = z; q[3] = z > 0.95 ? 0.1 : z > 0.85 ? 0.35 : z > 0.5 ? side * 0.5 : shine * (1 - z); }, glove);
  }
  /* corners in mm (right hand), their normals and their look [how shut in,
     blood, palm or nail, shine] -> the mesh's geometry. A glove is cloth to the
     shader (world/materials.js), a hand is skin. */
  const _fx = [0, 0, 0, 0];
  function handGeo(side, lod, cut, P, N, look, glove) {
    const src = cut.src, n = src.length, sx = side < 0 ? -0.001 : 0.001, sn = side < 0 ? -1 : 1, q = new Float32Array(n * 3), m = new Float32Array(n * 3), F = new Uint8Array(n * 4), rec = glove ? null : CBZ.handRec;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const v = src[i], a = v * 3, o = i * 3, x = P[a] * sx, y = P[a + 1] * 0.001, z = P[a + 2] * 0.001;
      q[o] = x; q[o + 1] = y; q[o + 2] = z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      m[o] = N[a] * sn; m[o + 1] = N[a + 1]; m[o + 2] = N[a + 2];
      look(v, _fx);
      if (rec) rec(_fx[0], _fx[1], _fx[2], _fx[3], F, i * 4);
      else { F[i * 4] = _fx[0] >= 1 ? 255 : (255 * _fx[0] + 0.5) | 0; F[i * 4 + 3] = 128; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(q, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(m, 3));
    g.setAttribute("uv", cut.uv[side]);
    g.setAttribute("bodyFx", new THREE.BufferAttribute(F, 4, true));
    g.setIndex(cut.index[side]);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    let r = 0;
    for (let o = 0; o < n * 3; o += 3) { const x = q[o] - cx, y = q[o + 1] - cy, z = q[o + 2] - cz, d = x * x + y * y + z * z; if (d > r) r = d; }
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.sqrt(r));
    g._shared = true; g.userData._shared = true; g.userData.handLod = lod;
    return g;
  }
  /* A HAND ACROSS THE STREET (72 triangles): the same outline with six columns,
     the four fingers one mitten bent by their mean, the thumb three-sided. A pose
     that holds the index out (`lone` 0) keeps it apart from the mitten. */
  function farHand(side, pose, glove) {
    const p = resolvePose(pose), J = p._joints, lone = p.lone === 0, i0 = lone ? 1 : 0, P = [], X = [], F = [], Z = [];
    const add = function (x, y, z, dark, palm) { P.push(x, y, z); X.push(dark, 0, palm); return P.length / 3 - 1; };
    const ring = function (c, l, b, w, up, dn, dark) {
      return [[-1, 0.12, 0.3], [-0.62, 1, 0], [0.62, 1, 0], [1, 0.12, 0.3], [0.62, -1, 0.8], [-0.62, -1, 0.8]].map(function (q) {
        const h = q[1] > 0 ? q[1] * up : -q[1] * -dn;
        return add(c[0] + l[0] * w * q[0] + b[0] * h, c[1] + l[1] * w * q[0] + b[1] * h, c[2] + l[2] * w * q[0] + b[2] * h, q[2] > 0.5 ? dark : dark * 0.3, q[2]);
      });
    };
    const strip = function (A, B, zone) { const n = A.length; for (let k = 0; k < n; k++) { const k1 = (k + 1) % n, z = zone && k > 0 && k < 3 || zone && k === 0 ? zone : "n"; F.push(A[k], A[k1], B[k1], A[k], B[k1], B[k]); Z.push(z, z); } };
    const fan = function (A, tip, turn) { const n = A.length; for (let k = 0; k < n; k++) { const k1 = (k + 1) % n; if (turn) F.push(A[k1], A[k], tip); else F.push(A[k], A[k1], tip); Z.push("n"); } };
    const X1 = [1, 0, 0], Y1 = [0, 1, 0], back = Math.max(p.stub != null ? p.stub : 0.070, 0.012) * 1000, w = WRIST.hw * 1000, h = WRIST.ht * 1000;
    const R0 = ring([0, 0, back], X1, Y1, w * 0.88, h * 0.80, h * 0.80, 0), R1 = ring([-2, 0, -20], X1, Y1, w * 1.14, h * 0.88, h * 0.98, 0.05);
    if (!lone) { F.push(R0[0], R0[2], R0[1], R0[0], R0[3], R0[2], R0[0], R0[4], R0[3], R0[0], R0[5], R0[4]); Z.push("n", "n", "n", "n"); }
    strip(R0, R1);
    // the mitten's bones: the fingers' mean
    const c = [0, 1, 2, 3].map(function (j) { const q = [0, 0, 0]; for (let i = i0; i < 4; i++) for (let a = 0; a < 3; a++) q[a] += J.fingers[i][j][a] * 1000 / (4 - i0); return q; });
    const ds = [0, 1, 2].map(function (k) { return unit3(sub3(c[k + 1], c[k])); }), wide = [40, 0, 0, 0].map(function (v, j) { const a = J.fingers[i0][j], b = J.fingers[3][j]; return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 500 + 10.5; });
    const at = function (o, d0, d1, wd, up, dn, dark) {
      const d = unit3([d0[0] + d1[0], d0[1] + d1[1], d0[2] + d1[2]]), l = unit3(perp(X1, d)), b = cross3([-d[0], -d[1], -d[2]], l), k = 1 / Math.max(0.62, Math.sqrt((1 + d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2]) / 2));
      return ring(o, l, b, wd, up * k, dn * k, dark);
    };
    const R2 = at([0, 0, -91], [0, 0, -1], ds[0], 42, 13.4, 13.6, 0.12), R3 = at(c[1], ds[0], ds[1], wide[1], 9.6, 9.0, 0.30), R4 = at([mix(c[2][0], c[3][0], 0.45), mix(c[2][1], c[3][1], 0.45), mix(c[2][2], c[3][2], 0.45)], ds[1], ds[2], wide[2] * 0.88, 7.4, 8.4, 0.25);
    strip(R1, R2, "b"); strip(R2, R3); strip(R3, R4);
    fan(R4, add(c[3][0] + ds[2][0] * 6, c[3][1] + ds[2][1] * 6, c[3][2] + ds[2][2] * 6, 0.1, 0.5));
    const stick = function (pts, r, side) {               // a three-sided finger
      let last = null;
      for (let j = 0; j < pts.length - 1; j++) {
        const d = unit3(sub3(pts[j + 1], pts[j])), l = unit3(perp(X1, d)), b = cross3([-d[0], -d[1], -d[2]], l), R = [90, -30, 210].map(function (g) { const q = Math.cos(g * Math.PI / 180) * r[j], v = Math.sin(g * Math.PI / 180) * r[j]; return add(pts[j][0] + l[0] * q + b[0] * v, pts[j][1] + l[1] * q + b[1] * v, pts[j][2] + l[2] * q + b[2] * v, 0.05, side); });
        if (last) strip(last, R);
        last = R;
      }
      const e = pts[pts.length - 1];
      fan(last, add(e[0], e[1], e[2], 0, side));
    };
    const T = J.thumb.map(function (q) { return [q[0] * 1000, q[1] * 1000, q[2] * 1000]; }), td = unit3(sub3(T[3], T[2])), end = function (a, d, l) { return [a[0] + d[0] * l, a[1] + d[1] * l, a[2] + d[2] * l]; };
    stick([T[0], T[1], end(T[3], td, 8)], [17, 15], 0.3);
    if (lone) { const f = J.fingers[0].map(function (q) { return [q[0] * 1000, q[1] * 1000, q[2] * 1000]; }); stick([f[0], end(f[3], unit3(sub3(f[3], f[0])), 8)], [13], 0.3); }
    const N = new Float32Array(P.length);
    normalsOf(P, F, N);
    const cut = cutChart(F, Z, function (v, z) { return z === "b" ? backOfHand(P[v * 3], P[v * 3 + 2]) : INK_BLANK; });
    return handGeo(side, 2, cut, P, N, function (v, q) { q[0] = X[v * 3]; q[1] = 0.1; q[2] = X[v * 3 + 2]; q[3] = 0; }, glove);
  }
  const GEO = {};
  /* A grasp's pose carries its own solved joints and used to be keyed by a
     RANDOM name ("g:" + Math.random()), so every grasp built and cached its own
     ~90 KB hand forever: 126 identical steering-wheel hands (one pair per car
     cabin) held 11 MB at the phone boot and kept growing. A pose with joints
     is keyed by its content instead (joints to 10 microns + cup), so the same
     grasp shares one geometry and two different grasps never collide. */
  function jointsKey(pose) {
    let h = 2166136261 >>> 0;
    const J = pose.joints, mix = function (v) { h = Math.imul(h ^ (Math.round(v * 1e5) | 0), 16777619) >>> 0; };
    const chains = J.fingers.concat([J.thumb]);
    for (let c = 0; c < chains.length; c++) { const ch = chains[c]; mix(ch.length); for (let i = 0; i < ch.length; i++) { const p = ch[i]; mix(p[0]); mix(p[1]); mix(p[2]); } }
    mix(pose.cup || 0);
    return "j" + h.toString(36) + ":" + chains.length;
  }
  function poseKey(pose) {
    if (typeof pose === "string") return pose;
    if (pose.joints) return pose._key || (pose._key = jointsKey(pose));
    return "w" + Math.round((pose.wrap || 0) * 1000) + ":" + (pose.name || "custom");
  }
  /* bodyHandGeometry(side, pose, lod, kind): side -1 = left, +1 = right; pose a
     POSES name (or pose object); lod 0 = the hand down your own lens, 1 = the
     body's, 2 = a far crowd's; kind = KINDS (whose hand). Shared and cached:
     never dispose it, never mutate it; size it with mesh.scale. */
  function bodyHandGeometry(side, pose, lod, kind) {
    lod = lod == null ? 1 : Math.max(0, Math.min(2, lod | 0)); pose = pose || "relaxed"; kind = KINDS[kind] && (lod < 2 || kind === "glove") ? kind : "man"; side = side < 0 ? -1 : 1;
    const key = (side < 0 ? "L:" : "R:") + poseKey(pose) + ":" + lod + kind;
    return GEO[key] || (GEO[key] = lod >= 2 ? farHand(side, pose, kind === "glove") : buildSkin(side, pose, lod, kind));
  }
  function handGeometry(side, pose, kind) { return bodyHandGeometry(side, pose, 0, kind); }
  /* THE FIRST-PERSON FOREARM. Unit length: +Z from the wrist (z 0) to the
     elbow (z 1), laid by poseArm with scale (k, k, lf). Section (metres at
     hand scale 1): foreHalf(u). At the wrist it is the hand's own wrist
     (WRIST) plus a few percent, so the stub's pivot dome hides just inside it
     and there is no step either way; then the belly, then the elbow.

     The wrist end is CLOSED: a shallow dome (FORE_DOME deep) under the
     crease, inside the hand's stub, so a bent wrist shows skin, never the
     hollow inside of a tube. Every caller poses the forearm at lf/k 0.23 ..
     0.29 (fists 0.44/1.9, gun arms 0.265, car 0.27/1.08, bailout 0.48/1.7);
     the dome and the cuff are authored at FORE_NOM and the dome's depth
     varies with that ratio by +-15% (tools/wrist-seam-check.mjs sweeps it). */
  const FORE_NOM = 0.25, FORE_DOME = 0.012;
  function foreHalf(u) {
    const belly = Math.sin(Math.min(1, Math.max(0, u) / 0.72) * Math.PI * 0.5);
    const rx0 = WRIST.hw * 1.05, ry0 = WRIST.ht * 1.06;
    return {
      rx: rx0 + (0.046 - rx0) * belly - (u > 0.72 ? (u - 0.72) * 0.02 : 0),
      ry: ry0 + (0.041 - ry0) * belly,
    };
  }
  let FORE = null, UPPER = null, CUFF = null, ELBOW = null;
  function foreGeo() {
    if (FORE) return FORE;
    // rings bottom-up: the dome's apex, two dome rings, then the tube
    const rings = [], d = FORE_DOME / FORE_NOM;
    const w = foreHalf(0);
    rings.push([-d, 0, 0]);
    for (let k = 2; k >= 1; k--) {
      const th = Math.PI / 2 * k / 3;
      rings.push([-d * Math.sin(th), w.rx * Math.cos(th), w.ry * Math.cos(th)]);
    }
    for (let i = 0; i <= 6; i++) {
      const u = i / 6, s = foreHalf(u);
      rings.push([u, s.rx, s.ry]);
    }
    // the elbow end stays open: the elbow ball covers it
    const parts = [];
    const g = lathe(parts, rings, 12, 0);
    skinUV(g, rings, 12);
    g._shared = true; g.userData._shared = true;
    return (FORE = g);
  }
  /* THE FOREARM ON THE SKIN CHART (entities/tattoo.js "fore"): u = the
     lathe's angle / 2pi from +x, v = wrist (0) -> elbow (1). The lathe
     shares one vertex per ring position, so the u seam at +x would smear a
     strip of triangles across the whole chart: the seam column is split off
     into its own vertices (u = 1), normals kept welded. Apex rings (the
     closed wrist dome) sit at the chart's wrist edge. */
  function skinUV(g, rings, sides) {
    const pos = g.attributes.position, nrm = g.attributes.normal, idx = g.index.array;
    const nv = pos.count, uv = [], P = Array.from(pos.array), N = Array.from(nrm.array);
    const zOf = function (z) { return Math.min(1, Math.max(0, z)); };
    for (let i = 0; i < nv; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const a = (Math.atan2(y, x) + Math.PI * 2) % (Math.PI * 2);
      uv.push(Math.abs(x) + Math.abs(y) < 1e-9 ? 0.5 : a / (Math.PI * 2), zOf(z));
    }
    // duplicate every seam vertex (u 0) as a u 1 twin for triangles on the far side of it
    const twin = new Map();
    const out = Array.from(idx);
    for (let t = 0; t < out.length; t += 3) {
      const us = [uv[out[t] * 2], uv[out[t + 1] * 2], uv[out[t + 2] * 2]];
      if (Math.max(us[0], us[1], us[2]) - Math.min(us[0], us[1], us[2]) < 0.5) continue;
      for (let k = 0; k < 3; k++) {
        const vi = out[t + k];
        if (uv[vi * 2] > 0.25) continue;
        let tw = twin.get(vi);
        if (tw == null) {
          tw = P.length / 3;
          P.push(P[vi * 3], P[vi * 3 + 1], P[vi * 3 + 2]); N.push(N[vi * 3], N[vi * 3 + 1], N[vi * 3 + 2]);
          uv.push(uv[vi * 2] + 1, uv[vi * 2 + 1]);
          twin.set(vi, tw);
        }
        out[t + k] = tw;
      }
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(out);
    void rings; void sides;
    return g;
  }
  /* THE ELBOW IS ONE PIECE OF CLOTH (owner: "shirts are not going well over
     joints"). It was three surfaces of the SAME radius meeting at the joint:
     the forearm's open end (4.0-4.1 cm), the upper arm's open end (4.2 cm)
     and a 10x8 ball of 4.3 cm whose flat facets sag 2 mm inside their own
     radius. So the ball's facets dipped UNDER both tubes (the open tube ends
     showed through as see-through notches round the bend) and where they did
     not, three coincident surfaces in two materials z-fought: the torn,
     two-tone elbow. Now the body's own law (character.js JOINTS): the joint
     is a ball whose facets clear every tube end that meets it by >= 1.2 mm,
     so both open ends always sit INSIDE it and the arm reads as one sleeve
     over any bend. The upper arm is a closed solid: a dome over the shoulder
     end, nothing to look into. */
  const ELBOW_R = 0.0445, ELBOW_W = 16, ELBOW_H = 12;
  const UPPER_R0 = 0.042, UPPER_R1 = 0.048, UPPER_NOM = 0.28;
  function upperGeo() {
    if (UPPER) return UPPER;
    // rings [z, rx, ry]: the elbow end (open, inside the ball) up to the
    // shoulder, then a dome authored at UPPER_NOM (posed with scale z = lu)
    const rings = [];
    for (let i = 0; i <= 4; i++) { const r = UPPER_R0 + (UPPER_R1 - UPPER_R0) * i / 4; rings.push([i / 4, r, r]); }
    const D = UPPER_R1 * 0.8 / UPPER_NOM;
    for (let k = 1; k <= 3; k++) {
      const th = Math.PI / 2 * k / 4;
      rings.push([1 + D * Math.sin(th), UPPER_R1 * Math.cos(th), UPPER_R1 * Math.cos(th)]);
    }
    rings.push([1 + D, 0, 0]);
    const g = lathe([], rings, 12, 0);
    g._shared = true; g.userData._shared = true;
    return (UPPER = g);
  }
  /* THE SLEEVE CUFF. It was an OPEN 12-sided ring standing 4-8 mm off the
     wrist (and inside the forearm at its top end): single-sided, so from
     most angles it drew as a hollow band floating round the arm. Now it is
     a closed solid of cloth wrapped ON the forearm: a closed profile swept
     round the forearm's own section (foreHalf) — an inner wall under the
     skin, a rolled lip at the wrist whose underside is a closed annulus the
     hand comes out of, an outer band 3.5-5 mm proud, and a top edge that
     feathers back onto the sleeve. Authored in hand metres at FORE_NOM and
     posed with scale (k, k, lf / FORE_NOM), so it follows the forearm's
     section exactly for any forearm length. Profile [z, offset off the
     forearm's surface], walked inner-top -> down -> lip -> outer -> top. */
  const CUFF_PROFILE = [
    [0.058, -0.0035], [0.006, -0.0035], [0.0015, -0.0015], [0.0005, 0.0012], [0.0025, 0.0038],
    [0.0065, 0.0048], [0.020, 0.0041], [0.046, 0.0035], [0.056, 0.0013], [0.059, 0.0002],
  ];
  function cuffGeo() {
    if (CUFF) return CUFF;
    const sides = 12, n = CUFF_PROFILE.length, P = [], idx = [];
    for (let j = 0; j < n; j++) {
      const z = CUFF_PROFILE[j][0], o = CUFF_PROFILE[j][1], s = foreHalf(z / FORE_NOM);
      for (let i = 0; i < sides; i++) {
        const a = i / sides * Math.PI * 2;
        P.push((s.rx + o) * Math.cos(a), (s.ry + o) * Math.sin(a), z);
      }
    }
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % n;              // the profile is a closed loop
      for (let i = 0; i < sides; i++) {
        const i1 = (i + 1) % sides;
        const a0 = j * sides + i, a1 = j * sides + i1, b0 = j1 * sides + i, b1 = j1 * sides + i1;
        idx.push(a0, a1, b1, a0, b1, b0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g._shared = true; g.userData._shared = true;
    return (CUFF = g);
  }
  function elbowGeo() {
    if (ELBOW) return ELBOW;
    const g = new THREE.SphereGeometry(ELBOW_R, ELBOW_W, ELBOW_H);
    g._shared = true; g.userData._shared = true;
    return (ELBOW = g);
  }

  // ------------------------------------------------------------ orientation
  const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _b = new THREE.Matrix4();
  /* Orient a hand so its thumb/index side points along `thumbDir` and the back
     of the hand faces `dorsalHint` (orthogonalised). Right hand: thumb is -X;
     left (mirrored): thumb is +X. */
  function orientGrip(side, thumbDir, dorsalHint, outQ) {
    _x.copy(thumbDir).normalize().multiplyScalar(side < 0 ? 1 : -1);
    _y.copy(dorsalHint).addScaledVector(_x, -dorsalHint.dot(_x)).normalize();
    _z.crossVectors(_x, _y);
    _b.makeBasis(_x, _y, _z);
    return (outQ || new THREE.Quaternion()).setFromRotationMatrix(_b);
  }
  /* Orient a hand from its forearm: `along` = elbow->wrist direction (the
     fingers continue it), roll about that axis (positive turns the thumb UP
     for either hand), bend = wrist extension (+ = back of the hand up). */
  const _ref = new THREE.Vector3(), _t = new THREE.Vector3();
  function orientAlong(side, along, roll, bend, outQ) {
    _z.copy(along).normalize().negate();                   // hand +Z points back up the arm
    _ref.set(0, 1, 0.35);
    _y.copy(_ref).addScaledVector(_z, -_ref.dot(_z));
    if (_y.lengthSq() < 1e-6) _y.set(0, 0, 1).addScaledVector(_z, -_z.z);
    _y.normalize();
    // roll about the long axis (L = -_z); for the right hand +roll turns the thumb up
    const r = (roll || 0) * (side < 0 ? -1 : 1);
    if (r) { _t.crossVectors(_z, _y).negate(); _y.multiplyScalar(Math.cos(r)).addScaledVector(_t, Math.sin(r)).normalize(); }
    _x.crossVectors(_y, _z);
    if (bend) {
      // extension rotates the hand about its lateral (X) axis
      const c = Math.cos(bend), s = Math.sin(bend);
      _t.copy(_z).multiplyScalar(c).addScaledVector(_y, -s);
      _y.multiplyScalar(c).addScaledVector(_z, s);
      _z.copy(_t);
    }
    _b.makeBasis(_x, _y, _z);
    return (outQ || new THREE.Quaternion()).setFromRotationMatrix(_b);
  }

  // ------------------------------------------------------------ objects
  // THE PLAYER'S INK (entities/tattoo.js): every first-person hand and
  // forearm asks, as it is drawn, whether the skin under its material is bare
  // and carries ink; tattoo.js swaps in a twin of the caller's material that
  // wears the chart (next frame) and hands the caller's own back when not.
  function fpInk(kind) {
    return function () { const T = CBZ.tattoo; if (T && T.fpSync) T.fpSync(this, kind); };
  }
  const HAND_SKIN = fpInk("hand"), FORE_INK = fpInk("fore");
  // whose hands the player's body has (character.js HANDS): his own kind, or gloves
  function playerKind() {
    const c = CBZ.playerChar, p = c && c.parts && c.parts.ra, m = p && p.userData && p.userData.cap;
    return m && m.userData.handKind || "man";
  }
  function HAND_INK() {
    const k = playerKind(), u = this.userData;
    if (u.kind !== k) { u.kind = k; this.geometry = handGeometry(u.side, u.pose, k); }
    HAND_SKIN.call(this);
  }
  function makeHand(side, pose, material) {
    const kind = playerKind(), m = new THREE.Mesh(handGeometry(side, pose, kind), material);
    m.name = side < 0 ? "fp_hand_l" : "fp_hand_r";
    m.userData.side = side < 0 ? -1 : 1;
    m.userData.pose = pose;
    m.userData.kind = kind;
    m.castShadow = false;
    m.onBeforeRender = HAND_INK;
    return m;
  }
  function setPose(hand, pose) {
    if (!hand || hand.userData.pose === pose) return;
    hand.userData.pose = pose;
    hand.geometry = handGeometry(hand.userData.side, pose, hand.userData.kind);
  }
  /* Attach a hand closed round a cylinder: `center` (parent space) on the
     cylinder's axis, `axis` = the direction the index/thumb side points along
     it, `dorsal` = which way the back of the hand faces, `scale` = hand size.
     Returns the hand mesh; its origin is the wrist. */
  const _c = new THREE.Vector3();
  function attachGrip(parent, spec, material) {
    const side = spec.side < 0 ? -1 : 1;
    const pose = spec.pose || "grip";
    const h = makeHand(side, pose, material);
    placeGrip(h, spec);
    if (parent) parent.add(h);
    return h;
  }
  function placeGrip(h, spec) {
    const side = h.userData.side, k = spec.scale || 1;
    orientGrip(side, spec.axis, spec.dorsal, h.quaternion);
    gripCentre(spec.pose || h.userData.pose || "grip", _c);
    if (side < 0) _c.x = -_c.x;
    if (spec.offset) _c.add(spec.offset);
    _c.multiplyScalar(k).applyQuaternion(h.quaternion);
    h.position.copy(spec.center).sub(_c);
    h.scale.setScalar(k);
    return h;
  }

  /* ==== THE ARM IS THE BODY'S ARM ========================================
     Owner: "make hands and arms look real holding the gun. The way they look
     in third person and first person should look the same and realer."

     Every first-person arm in the game (the gun arms, the fists, the car
     cabin, the cockpit, the pickup lens, the bailout) used to be a private
     lathe: a tapered tube of ONE flat Lambert colour per segment (dressOf
     guessed the colour off the body), so down the lens a jumpsuit sleeve was
     a fat yellow sausage while the chase camera showed the same sleeve as the
     body's lofted cloth limb with its painted garment, cuff and shading.

     Now the arm down the lens IS the body's arm. makeArm() keeps two pivots,
     a shoulder (`sh`) and an elbow (`lo`), and every frame poseArm() mirrors
     whatever hangs off the PLAYER RIG's own arm into them: the upper-arm loft,
     its bare piece under a short sleeve, the forearm loft, the watch, the
     holes and blood wounds.js stamped on the limb, a cuff or an armband: the
     SAME geometry objects and a viewmodel twin of the SAME material (bodyTwin:
     the body's own material, cloned once, with only the viewmodel's render
     queue flags changed and its colour, map and opacity copied every frame,
     so a hit flash, an ink chart or a redress shows on both). The hand and
     anything in it stay the caller's (it is posed on the thing it holds).

     SCALE. The arm is drawn at its REAL size: the caller's k is its units
     per real metre (the first-person hand is a life-size hand at k), and
     the rig's own scales give metres per rig unit (mpr), so the viewmodel's
     2.56x world gets the body's arm at 2.56x, not a fatter tube — and not
     the body hand's own exaggeration either (character.js may draw the body
     hand larger than life for read at distance; the forearm loft is the
     body's real forearm, whose wrist fits a life-size hand).

     POSE. The caller still solves the arm (wrist, elbow, shoulder). The
     forearm is laid from the wrist along the caller's forearm line at the
     body's own forearm length; its loft is rolled so its front (the thumb
     side, where the body's loft has its belly) follows the hand's thumb, which
     is what character.js's wrist twist does in third person. The upper arm
     runs from that elbow to the shoulder with the bicep toward the forearm;
     where the shoulder is out of the body's reach the upper arm stretches (up
     to 40%: it is the part the lens barely sees) and is anchored AT THE
     ELBOW, so the joint never opens.

     No body (a menu, a node tool, a mode without a player rig): the lathe
     arm below draws instead, as before. */
  function makeArm(mats, side) {
    const g = new THREE.Group();
    g.name = "fp_arm";
    if (side != null) g.userData.side = side < 0 ? -1 : 1;
    const fore = new THREE.Mesh(foreGeo(), mats.fore);
    fore.onBeforeRender = FORE_INK;
    const cuff = new THREE.Mesh(cuffGeo(), mats.fore);
    const upper = new THREE.Mesh(upperGeo(), mats.upper || mats.fore);
    const elbow = new THREE.Mesh(elbowGeo(), mats.upper || mats.fore);
    [fore, cuff, upper, elbow].forEach(function (m) { m.castShadow = false; g.add(m); });
    cuff.visible = false;
    g.userData.parts = { fore, cuff, upper, elbow };
    // the body's arm: two pivots the rig's own limb pieces are mirrored into
    const sh = new THREE.Group(), lo = new THREE.Group();
    sh.name = "fp_body_shoulder"; lo.name = "fp_body_elbow";
    sh.visible = lo.visible = false;
    g.add(sh, lo);
    g.userData.body = { sh: sh, lo: lo, map: new Map(), rig: null, like: mats.fore || null, frame: 0 };
    g.userData.bodyOn = false;
    return g;
  }
  const _w = new THREE.Vector3(), _e = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3();
  const _hq = new THREE.Quaternion(), _fq = new THREE.Quaternion(), _hy = new THREE.Vector3();
  function lookQuat(dirZ, upHint, out) {
    _z.copy(dirZ).normalize();
    _y.copy(upHint).addScaledVector(_z, -upHint.dot(_z));
    if (_y.lengthSq() < 1e-8) _y.set(0, 1, 0).addScaledVector(_z, -_z.y);
    if (_y.lengthSq() < 1e-8) _y.set(1, 0, 0);
    _y.normalize();
    _x.crossVectors(_y, _z);
    _b.makeBasis(_x, _y, _z);
    return out.setFromRotationMatrix(_b);
  }
  /* wrist, elbow, shoulder: Vector3 in the arm's parent space. handQ: the
     hand's orientation there (its +Y = the back of the hand), so the forearm's
     flat face rolls with the wrist. k = the hand's scale (units per hand
     metre). With a player body the body's own arm is drawn (poseBodyArm);
     the lathe parts are still laid (tools and the watch read their frame)
     but hidden. */
  function poseArm(arm, wrist, elbow, shoulder, handQ, k, sleeved) {
    const P = arm.userData.parts;
    arm.userData.sleeved = !!sleeved;
    if (arm.userData.side == null) arm.userData.side = ((shoulder || elbow).x < 0) ? -1 : 1;
    _hy.set(0, 1, 0).applyQuaternion(handQ);
    _d.subVectors(elbow, wrist);
    const lf = _d.length();
    lookQuat(_d, _hy, _fq);
    P.fore.position.copy(wrist);
    P.fore.quaternion.copy(_fq);
    P.fore.scale.set(k, k, lf);
    P.cuff.visible = !!sleeved;
    if (sleeved) { P.cuff.position.copy(wrist); P.cuff.quaternion.copy(_fq); P.cuff.scale.set(k, k, lf / FORE_NOM); }
    P.elbow.position.copy(elbow);
    P.elbow.scale.setScalar(k);
    if (shoulder) {
      _d.subVectors(shoulder, elbow);
      const lu = _d.length();
      lookQuat(_d, _hy, _fq);
      P.upper.position.copy(elbow);
      P.upper.quaternion.copy(_fq);
      P.upper.scale.set(k, k, lu);
      P.upper.visible = true;
    } else P.upper.visible = false;
    const on = poseBodyArm(arm, wrist, elbow, shoulder, handQ, k);
    if (on !== arm.userData.bodyOn) {
      arm.userData.bodyOn = on;
      P.fore.visible = P.elbow.visible = !on;
      if (on) P.cuff.visible = false;
    }
    if (on) { P.cuff.visible = false; P.upper.visible = false; }
  }

  // ---- the body's arm, mirrored -------------------------------------------
  /* The player rig's arm on `side` (+1 right = rig.parts.ra, -1 = la):
     the shoulder pivot, the elbow pivot, the forearm loft, the hand and its
     fit, and the two bone lengths in rig units. null = no body to mirror. */
  function bodyArmSource(ch, side) {
    const part = ch && ch.parts && (side < 0 ? ch.parts.la : ch.parts.ra);
    const ud = part && part.userData;
    const low = ud && ud.low, lower = ud && ud.lower, cap = ud && ud.cap;
    const fit = cap && cap.userData && cap.userData.fit;
    if (!low || !lower || !fit || !(fit.s > 0) || !(fit.wristY < 0)) return null;
    // metres per rig unit: the rig's own scales from the arm's parent up
    // (model.scale = HUMAN_SCALE; a child's group scale) — the arm's REAL size
    let mpr = 1;
    for (let p = part.parent; p; p = p.parent) { mpr *= p.scale.x || 1; if (p === ch.group) break; }
    return { part: part, low: low, lower: lower, cap: cap, fit: fit, L1: low.position.length(), L2: -fit.wristY, mpr: mpr };
  }
  /* bodyArmLens(k, ch): the body's upper arm and forearm (shoulder -> elbow,
     elbow -> wrist crease) at hand scale k, for a caller's IK. Falls back to a
     real man's 0.30 / 0.265 m when there is no body. */
  /* bodyHandK(ch): THIS BODY'S HAND AGAINST THE STANDARD ONE. Every grasp is
     authored for one life-size hand (k = units per hand metre); a body's own
     hand is its rig hand (character.js bodyHandFit: sized off its height and
     its arm) at the rig's scale. 1 = the standard hand; a woman's or a small
     man's comes out under it. In 2% steps, so near-equal bodies share one
     solved grip; 1 with no body. */
  function bodyHandK(ch) {
    const src = bodyArmSource(ch === undefined ? CBZ.playerChar : ch, 1);
    return src ? handKOf(src) : 1;
  }
  function handKOf(src) {
    const k = src.fit.s * src.mpr;
    return isFinite(k) && k > 0 ? Math.max(0.8, Math.min(1.15, Math.round(k * 50) / 50)) : 1;
  }
  function bodyArmLens(k, ch, side, out) {
    const src = bodyArmSource(ch === undefined ? CBZ.playerChar : ch, side || 1), s = src ? k * src.mpr : k;
    out = out || [0, 0];
    out[0] = (src ? src.L1 : 0.30) * s; out[1] = (src ? src.L2 : 0.265) * s;
    return out;
  }
  /* bodyShoulder(side, ch): WHERE THIS BODY'S SHOULDER JOINT IS FROM ITS OWN
     EYES, in the first-person camera's frame (+x right, +y up, -z ahead) and
     in HAND METRES (the caller scales by its hand scale k, as it does the
     bones), measured off the rig itself: the arm pivot (rig.parts.ra / la,
     the joint the upper-arm loft hangs from) against the point between his
     two eyes (character.js charHeadSurface), through the rig's REST transforms
     (positions and scales; no animated rotation of the neck, head or arms),
     so a man, a woman and a child each see their arms from where their own
     shoulders are. null with no body (the caller keeps its constants).
     Cached per rig. */
  const _shM = new THREE.Matrix4(), _shL = new THREE.Matrix4(), _shQ = new THREE.Quaternion(), _shV = new THREE.Vector3();
  function restTo(o, root, out) {
    out.identity();
    // (an eyeball writes its own matrix: character.js facePose)
    for (let p = o; p && p !== root; p = p.parent) { if (p === o && !p.matrixAutoUpdate) _shL.copy(p.matrix); else _shL.compose(p.position, _shQ, p.scale); out.premultiply(_shL); }
    return out;
  }
  function bodyShoulder(side, ch) {
    ch = ch === undefined ? CBZ.playerChar : ch;
    const src = bodyArmSource(ch, side < 0 ? -1 : 1);
    const S = ch && ch.faceRest && CBZ.charHeadSurface ? CBZ.charHeadSurface(ch) : null, body = src && src.part.parent;
    if (!src || !S || !ch.neck || !body) return null;
    const key = "_fpShoulder" + (side < 0 ? "L" : "R");
    const c = ch[key];
    if (c && c.part === src.part && c.s === src.mpr) return c.v;
    // the point between the eyes (in the neck's frame) and the shoulder joint, both in the body's frame (rig units)
    const e = _shV.set(0, S.eye.y * S.hk, (S.eye.front - S.eye.r) * S.hk).applyMatrix4(restTo(ch.neck, body, _shM)).clone();
    const sp = src.part.position.clone();          // the arm pivot sits in the body's frame
    const d = sp.sub(e).multiplyScalar(src.mpr);        // rig units -> metres (the caller's k is per metre)
    // body frame: +X the body's left (the semantic right arm is at -X), +Z
    // forward. Camera: +x right, -z ahead.
    const v = [-d.x, d.y, -d.z];
    Object.defineProperty(ch, key, { value: { part: src.part, s: src.mpr, v: v }, writable: true, configurable: true, enumerable: false });
    return v;
  }
  /* bodyTwin(src, like): the viewmodel's copy of a body material. Cloned once
     per (material, render flags) and re-synced every call: colour, emissive,
     map, opacity, visibility follow the body's material live. `like` (the
     caller's own material) lends the render-queue flags (transparent /
     depthTest / depthWrite): the gun viewmodel draws in the late queue after
     a depth clear, a car cabin in the ordinary one. */
  const TWINS = new WeakMap();
  function bodyTwin(src, like) {
    if (!src) return like || null;
    if (Array.isArray(src)) return src.map(function (m) { return bodyTwin(m, like); });
    const tr = like ? !!(like.transparent || src.transparent) : !!src.transparent;
    const dt = like ? !!(like.depthTest && src.depthTest) : !!src.depthTest;
    const dw = src.transparent ? !!src.depthWrite : (like ? !!like.depthWrite : !!src.depthWrite);
    const key = (tr ? 1 : 0) | (dt ? 2 : 0) | (dw ? 4 : 0);
    let per = TWINS.get(src);
    if (!per) TWINS.set(src, per = {});
    let m = per[key];
    if (!m) {
      m = src.clone();
      m.userData = Object.assign({}, src.userData, { cbzBodyTwin: true });
      m.transparent = tr; m.depthTest = dt; m.depthWrite = dw;
      m.needsUpdate = true;
      per[key] = m;
    }
    if (m.color && src.color) m.color.copy(src.color);
    if (m.emissive && src.emissive) { m.emissive.copy(src.emissive); m.emissiveIntensity = src.emissiveIntensity; }
    if (m.map !== src.map) { m.map = src.map; m.needsUpdate = true; }
    m.opacity = src.opacity;
    m.visible = src.visible;
    if (m.side !== src.side) { m.side = src.side; m.needsUpdate = true; }
    return m;
  }
  /* The hand's material off the body (glove, heritage skin, ink chart) as a
     viewmodel twin, or null with no body. */
  function bodyHandMaterial(side, like, ch) {
    ch = ch === undefined ? CBZ.playerChar : ch;
    const part = ch && ch.parts && (side < 0 ? ch.parts.la : ch.parts.ra);
    const cap = part && part.userData && part.userData.cap;
    const m = cap && cap.material;
    return m && !Array.isArray(m) ? bodyTwin(m, like) : null;
  }
  const _bM = new THREE.Matrix4(), _bL = new THREE.Matrix4(), _bTw = new THREE.Matrix4(), _bQ0 = new THREE.Quaternion(), _bQ = new THREE.Quaternion();
  const _bE = new THREE.Vector3(), _bX = new THREE.Vector3(), _bY = new THREE.Vector3(), _bZ = new THREE.Vector3();
  const _bT = new THREE.Vector3();
  // the mesh's matrix relative to its pivot; the forearm loft's own twist is
  // left out (the elbow pivot here is already rolled with the hand)
  function relMatrix(o, pivot, lower, out) {
    out.identity();
    for (let p = o; p && p !== pivot; p = p.parent) {
      if (p === lower) _bL.compose(p.position, _bQ0, p.scale);
      else { p.updateMatrix(); _bL.copy(p.matrix); if (p.userData.foreTwist) _bL.premultiply(_bTw.makeRotationY(-p.userData.foreTwist)); }
      out.premultiply(_bL);
    }
    return out;
  }
  /* THE WRIST CLOSES. Whichever way the hand is cocked, its wrist ball has a widest
     line round it seen along the forearm; on a copy of the loft the forearm's last
     centimetres run out to that line and end on it, where the two surfaces lie in
     one plane: no lip, no ring. A sleeve only makes room for the ball. */
  const CLOSE_M = 0.045, HULL = 24, HULL_DIR = [], WRIST_PTS = {}, _hull = new Float32Array(HULL), _hullY = new Float32Array(HULL), _hullN = new Float32Array(HULL), _wq = new THREE.Quaternion();
  let _wp = new Float32Array(0);
  for (let j = 0; j < HULL; j++) HULL_DIR.push(Math.cos(j * 2 * Math.PI / HULL), Math.sin(j * 2 * Math.PI / HULL));
  function wristPoints(side, kind) {
    const key = side + "|" + kind;
    if (WRIST_PTS[key]) return WRIST_PTS[key];
    const P = bodyHandGeometry(side, "open", 0, kind).attributes.position, L = [];
    for (let i = 0; i < P.count; i++) if (P.getZ(i) > -0.001 && P.getZ(i) < WRIST.dome - 0.001) L.push(P.getX(i), P.getY(i), P.getZ(i));
    return (WRIST_PTS[key] = new Float32Array(L));
  }
  const CREC = 11;                                    // (what a corner of the loft's end keeps: see `at.push`)
  function closeWrist(B, px, geo, src, side, handQ) {
    if (!geo.userData.limb || !geo.attributes.normal) return;
    const ty = px.matrix.elements[13] + src.L2, m = src.mpr;          // (loft -> above the crease; its matrix is a shift)
    let W = B.wrist;
    if (!W || W.src !== geo || W.ty !== ty) {
      if (W) W.geo.dispose();
      const g = new THREE.BufferGeometry(), P = geo.attributes.position.array, N = geo.attributes.normal.array, at = [], end = [], cloth = src.lower.userData.limb;
      for (const n in geo.attributes) g.setAttribute(n, n === "position" || n === "normal" ? geo.attributes[n].clone() : geo.attributes[n]);
      g.setIndex(geo.index); g.userData = geo.userData;
      for (let i = 0; i < P.length; i += 3) if (Math.abs((P[i + 1] + ty) * m) < 0.0005) end.push(i);
      for (let i = 0; i < P.length; i += 3) {
        const d = (P[i + 1] + ty) * m, r = Math.hypot(P[i], P[i + 2]);
        if (d >= CLOSE_M || r < 1e-4) continue;
        // (the round end below the last ring keeps its share of the ring over it)
        let e = 1;
        if (d < -0.0005) { let best = -2; for (let q = 0; q < end.length; q++) { const a = end[q], l = Math.hypot(P[a], P[a + 2]), c = (P[a] * P[i] + P[a + 2] * P[i + 2]) / (l * r); if (c > best) { best = c; e = r / l; } } }
        const u = Math.max(0, d / CLOSE_M), w = 1 - smooth(0, 1, u);
        at.push(i, w, r / e, P[i] / r, P[i + 2] / r, N[i], N[i + 1], N[i + 2], e, P[i + 1], 6 * u * (1 - u) * m / CLOSE_M);
      }
      W = B.wrist = { src: geo, geo: g, ty: ty, at: new Float32Array(at), bare: !!(cloth && /^bare/.test(cloth.variant)) };
    }
    px.geometry = W.geo;
    // the ball in the forearm's frame: how far it reaches each way, and how far down that is
    const pts = wristPoints(side, src.cap.userData.handKind || "man"), q = _wq.copy(B.lo.quaternion).invert().multiply(handQ), f = handKOf(src) / m, n = pts.length;
    if (_wp.length < n) _wp = new Float32Array(n);
    const x = q.x, y = q.y, z = q.z, w = q.w;
    const a0 = (1 - 2 * (y * y + z * z)) * f, a1 = 2 * (x * y - w * z) * f, a2 = 2 * (x * z + w * y) * f, c0 = 2 * (x * z - w * y) * f, c1 = 2 * (y * z + w * x) * f, c2 = (1 - 2 * (x * x + y * y)) * f;
    const b0 = 2 * (x * y + w * z) * f, b1 = (1 - 2 * (x * x + z * z)) * f, b2 = 2 * (y * z - w * x) * f, near = 0.0012 / m;
    _hull.fill(0);
    for (let i = 0; i < n; i += 3) {
      const u = _wp[i] = a0 * pts[i] + a1 * pts[i + 1] + a2 * pts[i + 2], v = _wp[i + 2] = c0 * pts[i] + c1 * pts[i + 1] + c2 * pts[i + 2];
      _wp[i + 1] = b0 * pts[i] + b1 * pts[i + 1] + b2 * pts[i + 2];
      for (let j = 0; j < HULL; j++) { const s = u * HULL_DIR[2 * j] + v * HULL_DIR[2 * j + 1]; if (s > _hull[j]) _hull[j] = s; }
    }
    if (W.bare) {
      _hullY.fill(0); _hullN.fill(1e-9);
      for (let i = 0; i < n; i += 3) for (let j = 0; j < HULL; j++) {
        const s = 1 - (_hull[j] - _wp[i] * HULL_DIR[2 * j] - _wp[i + 2] * HULL_DIR[2 * j + 1]) / near;
        if (s > 0) { _hullY[j] += s * _wp[i + 1]; _hullN[j] += s; }
      }
      for (let j = 0; j < HULL; j++) _hullY[j] = Math.min(0, _hullY[j] / _hullN[j]);
    }
    const P = W.geo.attributes.position, N = W.geo.attributes.normal, A = W.at, skin = 0.0003 / m;
    for (let i = 0; i < A.length; i += CREC) {
      const at = A[i], w1 = A[i + 1], R0 = A[i + 2], ux = A[i + 3], uz = A[i + 4], e = A[i + 8];
      let r = 1e9, h = 0, hw = 1e-9;
      for (let j = 0; j < HULL; j++) {
        const c = ux * HULL_DIR[2 * j] + uz * HULL_DIR[2 * j + 1];
        if (c > 0.3 && _hull[j] < r * c) r = _hull[j] / c;
        if (W.bare && c > 0.9) { const s = c - 0.9; h += s * _hullY[j]; hw += s; }
      }
      const dR = W.bare ? Math.max(r + skin, 0.6 * R0) - R0 : Math.max(0, r + skin - R0), R = (R0 + w1 * dR) * e;
      const ny = A[i + 6] * (1 - w1) + dR * A[i + 10], l = Math.sqrt(A[i + 5] * A[i + 5] + ny * ny + A[i + 7] * A[i + 7]) || 1;
      P.array[at] = ux * R; P.array[at + 1] = A[i + 9] + w1 * h / hw; P.array[at + 2] = uz * R;
      N.array[at] = A[i + 5] / l; N.array[at + 1] = ny / l; N.array[at + 2] = A[i + 7] / l;
    }
    P.needsUpdate = true; N.needsUpdate = true;
  }
  function mirrorInto(B, node, pivot, target, src, ro, stamp) {
    const ch = node.children;
    for (let i = 0; i < ch.length; i++) {
      const o = ch[i];
      if (o === src.cap || o === src.low || o.visible === false) continue;
      if (o.userData && (o.userData.isSocket || o.userData.fpSkip)) continue;
      if ((o.isMesh || o.isLine) && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry) {
        let px = B.map.get(o);
        if (!px) {
          px = new THREE.Mesh(o.geometry, null);
          px.name = "fp_body_" + (o.name || "part");
          px.matrixAutoUpdate = false;
          px.castShadow = false; px.receiveShadow = false;
          px.frustumCulled = false;
          B.map.set(o, px);
        }
        if (px.parent !== target) target.add(px);
        px.geometry = o.geometry;
        px.material = bodyTwin(o.material, B.like);
        relMatrix(o, pivot, src.lower, px.matrix);
        px.renderOrder = ro + Math.max(0, Math.min(20, (o.renderOrder || 0) - (src.lower.renderOrder || 0)));
        px.visible = true;
        px.userData.seen = stamp;
      }
      if (o.children.length) mirrorInto(B, o, pivot, target, src, ro, stamp);
    }
  }
  function poseBodyArm(arm, wrist, elbow, shoulder, handQ, k) {
    const B = arm.userData.body;
    if (!B) return false;
    const side = arm.userData.side < 0 ? -1 : 1;
    const src = arm.userData.bodyOff ? null : bodyArmSource(CBZ.playerChar, side);
    if (!src) { B.sh.visible = B.lo.visible = false; return false; }
    if (B.rig !== src.part) {
      // a new body: drop every piece of the old one
      B.map.forEach(function (px) { if (px.parent) px.parent.remove(px); });
      B.map.clear();
      if (B.wrist) { B.wrist.geo.dispose(); B.wrist = null; }
      B.rig = src.part;
    }
    const s = k * src.mpr, L2 = src.L2 * s, L1 = src.L1 * s;
    // THE FOREARM: from the wrist, along the caller's forearm line, the body's length
    _bY.subVectors(elbow, wrist);
    if (_bY.lengthSq() < 1e-12) _bY.set(0, -1, 0);
    _bY.normalize();
    _bE.copy(wrist).addScaledVector(_bY, L2);
    // a wrist bends and does not twist: its front (+Z, the thumb side) is the
    // hand's own thumb side, swung over with the hand's axis onto the forearm's
    _bQ.setFromUnitVectors(_bT.set(0, 0, 1).applyQuaternion(handQ), _bY).multiply(handQ);
    _bZ.set(side > 0 ? -1 : 1, 0, 0).applyQuaternion(_bQ);
    _bX.crossVectors(_bY, _bZ);
    _bM.makeBasis(_bX, _bY, _bZ);
    B.lo.quaternion.setFromRotationMatrix(_bM);
    B.lo.position.copy(_bE);
    B.lo.scale.setScalar(s);
    B.lo.visible = true;
    // THE UPPER ARM: elbow -> shoulder, the bicep toward the forearm
    if (shoulder) {
      _bY.subVectors(shoulder, _bE);
      const d = _bY.length() || 1e-6;
      _bY.multiplyScalar(1 / d);
      _bT.subVectors(wrist, _bE);
      _bZ.copy(_bT).addScaledVector(_bY, -_bT.dot(_bY));
      if (_bZ.lengthSq() < 1e-8) { _bZ.set(0, 0, 1).applyQuaternion(B.lo.quaternion); _bZ.addScaledVector(_bY, -_bZ.dot(_bY)); }
      _bZ.normalize();
      _bX.crossVectors(_bY, _bZ);
      _bM.makeBasis(_bX, _bY, _bZ);
      B.sh.quaternion.setFromRotationMatrix(_bM);
      const st = Math.max(0.8, Math.min(1.4, d / L1));
      B.sh.scale.set(s, s * st, s);
      B.sh.position.copy(_bE).addScaledVector(_bY, L1 * st);   // anchored at the elbow
      B.sh.visible = true;
    } else B.sh.visible = false;
    // the pieces: everything the body's arm wears, this frame
    const stamp = ++B.frame;
    const ro = arm.userData.parts.fore.renderOrder;     // (a Group's own order would order its whole subtree)
    mirrorInto(B, src.part, src.part, B.sh, src, ro, stamp);
    mirrorInto(B, src.low, src.low, B.lo, src, ro, stamp);
    const fore = B.map.get(src.lower);
    if (fore && fore.visible) closeWrist(B, fore, src.lower.geometry, src, side, handQ);
    B.map.forEach(function (px, o) {
      if (px.userData.seen === stamp) return;
      px.visible = false;
      if (!o.parent) { if (px.parent) px.parent.remove(px); B.map.delete(o); }   // gone from the body for good
    });
    return true;
  }

  // ------------------------------------------------------------ GRASP
  function prismSdf(P, x, y, z) {
    const dx = x - P.o.x, dy = y - P.o.y, dz = z - P.o.z;
    const a = dx * P.u.x + dy * P.u.y + dz * P.u.z;
    const b = dx * P.v.x + dy * P.v.y + dz * P.v.z;
    const c = dx * P.axis.x + dy * P.axis.y + dz * P.axis.z;
    const qx = Math.abs(a) - (P.hw - P.rc), qy = Math.abs(b) - (P.hh - P.rc);
    const qz = P.hl === Infinity ? -1e9 : Math.abs(c) - Math.max(0, P.hl - P.rc);
    if (qx <= 0 && qy <= 0 && qz <= 0) return Math.max(qx, qy, qz) - P.rc;
    const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, oz = qz > 0 ? qz : 0;
    return Math.sqrt(ox * ox + oy * oy + oz * oz) - P.rc;                 // (asked some hundred thousand times for one grip)
  }
  function makePrism(pr) {
    const axis = pr.axis.clone().normalize();
    const u = pr.u.clone().addScaledVector(axis, -pr.u.dot(axis)).normalize();
    const v = new THREE.Vector3().crossVectors(axis, u);
    const hw = pr.hw, hh = pr.hh;
    return { o: pr.o.clone(), axis, u, v, hw, hh, rc: Math.min(pr.rc == null ? Math.min(hw, hh) * 0.35 : pr.rc, hw, hh), hl: pr.hl == null ? Infinity : pr.hl };
  }
  function prismSupport(P, n) {
    const nu = n.dot(P.u), nv = n.dot(P.v);
    return (P.hw - P.rc) * Math.abs(nu) + (P.hh - P.rc) * Math.abs(nv) + P.rc;
  }
  /* THE GUN AROUND THE GRIP, as exact solids: every part of `root` (hands
     excluded) whose shape is known exactly (a box, a cylinder, a lathe, one of
     the gun kit's extruded side profiles; a baked gun carries the parts it was
     baked from), expressed in `space` (an ancestor of the hand; usually the gun
     model). Anything else is left out rather than guessed as its bounding box. */
  const _sM = new THREE.Matrix4(), _sS = new THREE.Matrix4(), _sV = new THREE.Vector3(), _sP = new THREE.Matrix4();
  const _sT = new THREE.Matrix4(), LAID = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
  function solidOf(g, M) {
    const pr = g.parameters || {};
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox, c = bb.getCenter(new THREE.Vector3()), h = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    let s = null;
    if (g.userData && g.userData.profile) s = { kind: 2, pf: g.userData.profile };
    // a lathe: its profile (radius, height) closed on itself, turned round Y;
    // the gun kit's lie along the bore, the quarter turn in their geometry
    else if (g.type === "LatheGeometry" && pr.points && pr.points.length > 2) {
      s = { kind: 3, pts: pr.points.map(function (v) { return [v.x, v.y]; }) };
      let y1 = -Infinity; pr.points.forEach(function (v) { y1 = Math.max(y1, v.y); });
      if (Math.abs(bb.max.y - y1) > 1e-4 && Math.abs(bb.min.z + y1) < 1e-4) M = _sT.copy(M).multiply(LAID);
    }
    // a box (its geometry may have been turned by quarter turns: its bounds are still its shape)
    else if (g.type === "BoxGeometry") s = { kind: 0, c: c, hx: h.x, hy: h.y, hz: h.z };
    else if (g.type === "CylinderGeometry") {
      // the axis is whichever bound is the cylinder's height (a kit tube is rotated in its geometry)
      const H = pr.height / 2, ax = [h.x, h.y, h.z].findIndex(function (v) { return Math.abs(v - H) < 1e-4; });
      s = ax < 0 ? { kind: 0, c: c, hx: h.x, hy: h.y, hz: h.z } : { kind: 1, c: c, ax: ax, hy: H, r: Math.max(pr.radiusTop, pr.radiusBottom) };
    }
    if (!s) return null;
    _sV.setFromMatrixScale(M);
    s.k = Math.max(_sV.x, _sV.y, _sV.z) || 1;          // local units -> space units (parts are uniformly scaled)
    s.inv = M.clone().invert().elements;
    return s;
  }
  function solidsOf(root, space) {
    const toRoot = function (o, m) { m.identity(); for (let p = o; p && p !== root; p = p.parent) { p.updateMatrix(); m.premultiply(p.matrix); } return m; };
    const hand = function (o) { for (let p = o; p && p !== root; p = p.parent) if (/^fp_hand/.test(p.name)) return true; return false; };
    toRoot(space, _sS).invert();
    const out = [];
    root.traverse(function (o) {
      if (!o.isMesh || !o.geometry || hand(o)) return;
      const g = o.geometry, parts = g.userData && g.userData.parts;
      toRoot(o, _sM).premultiply(_sS);                    // mesh -> space
      if (parts) parts.forEach(function (p) { const s = solidOf(p.g, _sP.multiplyMatrices(_sM, p.m)); if (s) out.push(s); });
      else { const s = solidOf(g, _sM); if (s) out.push(s); }
    });
    return out;
  }
  /* signed distance to a closed 2D polygon (negative inside). A grasp asks this some ten thousand times (41 ms for the first hold of
     one gun): so an outline's edges and bounds are laid out once, and an outline, or a whole part, whose bounds are further off than
     what is found already is not gone round. The answer is the same number. */
  const EDGES = new WeakMap();
  function edgesOf(P) {
    let E = EDGES.get(P);
    if (E) return E;
    const n = P.length, a = new Float64Array(n * 6);
    E = { n: n, a: a, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const o = i * 6, ax = P[j][0], ay = P[j][1], ex = P[i][0] - ax, ey = P[i][1] - ay;
      a[o] = ax; a[o + 1] = ay; a[o + 2] = ex; a[o + 3] = ey; a[o + 4] = (ex * ex + ey * ey) || 1e-12; a[o + 5] = P[i][1];
      if (ax < E.x0) E.x0 = ax; if (ax > E.x1) E.x1 = ax; if (ay < E.y0) E.y0 = ay; if (ay > E.y1) E.y1 = ay;
    }
    EDGES.set(P, E);
    return E;
  }
  // no less than this far from it (0: within its bounds, nothing known)
  function atLeast(E, x, y) {
    const dx = x < E.x0 ? E.x0 - x : x > E.x1 ? x - E.x1 : 0, dy = y < E.y0 ? E.y0 - y : y > E.y1 ? y - E.y1 : 0;
    return (dx || dy) ? Math.sqrt(dx * dx + dy * dy) * (1 - 1e-9) : 0;
  }
  function polySdf(E, x, y) {
    const a = E.a, m = E.n * 6;
    let d = Infinity, sg = 1;
    for (let o = 0; o < m; o += 6) {
      const ax = a[o], ay = a[o + 1], ex = a[o + 2], ey = a[o + 3], wx = x - ax, wy = y - ay;
      let t = (wx * ex + wy * ey) / a[o + 4];
      if (!(t > 0)) t = 0; else if (t > 1) t = 1;
      const bx = wx - ex * t, by = wy - ey * t, q = bx * bx + by * by;
      if (q < d) d = q;
      if ((a[o + 5] > y) !== (ay > y) && x < ax + (y - ay) * ex / ey) sg = -sg;
    }
    return sg * Math.sqrt(d);
  }
  function profileSdf(pf, lx, ly, lz) {
    // sidearm.js prof(): shape x -> -Z (forward), extruded along X; axis "z": shape x -> -X, extruded along Z
    const sx = pf.axis === "z" ? -lx : -lz, e = pf.axis === "z" ? lz : lx;
    let d2 = Infinity;
    for (let i = 0; i < pf.list.length; i++) {
      const E = edgesOf(pf.list[i]), lb = atLeast(E, sx, ly);
      if (lb > 0 && lb >= d2) continue;
      let d = polySdf(E, sx, ly);
      if (i === 0 && pf.holes) for (let k = 0; k < pf.holes.length; k++) {
        const Q = edgesOf(pf.holes[k]);
        if (d >= -atLeast(Q, sx, ly) && atLeast(Q, sx, ly) > 0) continue;
        d = Math.max(d, -polySdf(Q, sx, ly));
      }
      d2 = Math.min(d2, d);
    }
    // the extruded walls stand `bevel` proud of the outline (three's
    // bevelSize grows the contour); the bevelled caps bring the total to `width`
    d2 -= pf.bevel || 0;
    const de = Math.abs(e) - pf.width / 2;
    return Math.hypot(Math.max(d2, 0), Math.max(de, 0)) + Math.min(Math.max(d2, de), 0);
  }
  // a part's bounds in its own space, as six numbers
  function boundsOf(s) {
    if (s.kind === 2) {
      const pf = s.pf, b = pf.bevel || 0, w = pf.width / 2;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < pf.list.length; i++) { const E = edgesOf(pf.list[i]); x0 = Math.min(x0, E.x0); x1 = Math.max(x1, E.x1); y0 = Math.min(y0, E.y0); y1 = Math.max(y1, E.y1); }
      x0 -= b; x1 += b; y0 -= b; y1 += b;
      return pf.axis === "z" ? [-x1, -x0, y0, y1, -w, w] : [-w, w, y0, y1, -x1, -x0];
    }
    if (s.kind === 3) { const E = s.E, r = Math.max(Math.abs(E.x0), Math.abs(E.x1)); return [-r, r, E.y0, E.y1, -r, r]; }
    const c = s.c, h = s.kind === 1 ? [s.r, s.r, s.r] : [s.hx, s.hy, s.hz];
    if (s.kind === 1) h[s.ax] = s.hy;
    return [c.x - h[0], c.x + h[0], c.y - h[1], c.y + h[1], c.z - h[2], c.z + h[2]];
  }
  // (cap: nobody cares for more than this; low: nor how much less than this it is)
  function solidsSdf(list, x, y, z, cap, low) {
    let best = cap == null ? Infinity : cap, near = list.near | 0;
    // (what was nearest to the last point is nearest to this one, mostly: asked first, it rules the others out)
    const n = list.length, h = list.near < n ? list.near : 0;
    for (let q = 0; q < n; q++) {
      const i = q ? (q <= h ? q - 1 : q) : h;
      const s = list[i], e = s.inv;
      const lx = e[0] * x + e[4] * y + e[8] * z + e[12], ly = e[1] * x + e[5] * y + e[9] * z + e[13], lz = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (s.kind === 3 && !s.E) s.E = edgesOf(s.pts);
      const b = s.b || (s.b = boundsOf(s));
      const gx = lx < b[0] ? b[0] - lx : lx > b[1] ? lx - b[1] : 0, gy = ly < b[2] ? b[2] - ly : ly > b[3] ? ly - b[3] : 0, gz = lz < b[4] ? b[4] - lz : lz > b[5] ? lz - b[5] : 0;
      if ((gx || gy || gz) && Math.sqrt(gx * gx + gy * gy + gz * gz) * s.k * (1 - 1e-9) >= best) continue;
      let d;
      if (s.kind === 2) d = profileSdf(s.pf, lx, ly, lz);
      else if (s.kind === 3) d = polySdf(s.E, Math.hypot(lx, lz), ly);
      else {
        const px = lx - s.c.x, py = ly - s.c.y, pz = lz - s.c.z;
        if (s.kind === 1) {
          const along = s.ax === 0 ? px : s.ax === 1 ? py : pz;
          const rad = s.ax === 0 ? Math.hypot(py, pz) : s.ax === 1 ? Math.hypot(px, pz) : Math.hypot(px, py);
          const qx = rad - s.r, qy = Math.abs(along) - s.hy;
          d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
        } else {
          const qx = Math.abs(px) - s.hx, qy = Math.abs(py) - s.hy, qz = Math.abs(pz) - s.hz;
          d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0);
        }
      }
      d *= s.k;
      if (d < best) { best = d; near = i; if (d <= low) break; }
    }
    list.near = near;
    return best;
  }
  /* A HAND CLOSED ON A REAL THING. The caller says how the hand lies on it
     (n: where its back faces; heading: where its straight fingers would point)
     and where it is drawn to (pins); the thing itself says where it stops. The
     palm's own skin comes to rest on it, each finger bends until its pads lie on
     it, the thumb lays itself along it, and what touches is pressed flat
     (pressSkin). Solved in the hand's own millimetres, a left hand as the mirror
     of a right one.
       side, k     which hand; units of the caller's space per hand metre
       prism       the held part as a rounded bar { o, axis, u, hw, hh, rc, hl }:
                   what is felt where nothing is drawn (solids: what is)
       solids      everything drawn round it (solidsOf), caps: more of it, as
                   capsules [a, b, r] (another hand's fingers)
       pins        [point of the hand (mm), where it wants to be, along which
                   line, how hard]; without them `palm` is drawn onto `at`
       from        the way it comes in from (mm, caller's space)
       bore, trigger   a firing hand: which way the barrel points, the blade's face
       thumb       "along" (forward beside the gun, along `bore`, or along `lay`) | "wrap" | "over" | "face" | "rim"
       flat        it lies on the fingers: they may be all but straight */
  const _gM = new THREE.Matrix4(), _gX = new THREE.Vector3(), _gY = new THREE.Vector3(), _gZ = new THREE.Vector3(), _gv = new THREE.Vector3();
  function feeler(spec, q, near) {
    const s = spec.k / 1000, sd = spec.side < 0 ? -1 : 1, P = makePrism(spec.prism), caps = spec.caps || null;
    const X = new THREE.Vector3(sd * s, 0, 0).applyQuaternion(q), Y = new THREE.Vector3(0, s, 0).applyQuaternion(q), Z = new THREE.Vector3(0, 0, s).applyQuaternion(q);
    let sol = null;
    if (spec.solids && spec.solids.length) {
      sol = spec.solids.filter(function (o) {                          // (what no part of this hand can reach is not asked about)
        const e = o.inv, b = o.b || (o.b = (o.kind === 3 && !o.E && (o.E = edgesOf(o.pts)), boundsOf(o)));
        const x = e[0] * near.x + e[4] * near.y + e[8] * near.z + e[12], y = e[1] * near.x + e[5] * near.y + e[9] * near.z + e[13], z = e[2] * near.x + e[6] * near.y + e[10] * near.z + e[14];
        return Math.hypot(Math.max(b[0] - x, 0, x - b[1]), Math.max(b[2] - y, 0, y - b[3]), Math.max(b[4] - z, 0, z - b[5])) * o.k < 170 * s;
      });
      if (!sol.length) sol = null;
    }
    const F = { s: s, X: X, Y: Y, Z: Z, p: new THREE.Vector3(), prism: P, sol: sol, grip: spec.kind === "fire" || spec.kind === "vgrip" };
    F.raw = function (x, y, z, cap) {                                   // caller's space
      let d = sol ? solidsSdf(sol, x, y, z, cap) : prismSdf(P, x, y, z);
      if (caps) for (let i = 0; i < caps.length; i++) d = Math.min(d, capDist(caps[i], x, y, z));
      return d;
    };
    // how far off the held part itself, whatever else is near
    F.off = function (x, y, z) {
      const a = X.x * x + Y.x * y + Z.x * z + F.p.x, b = X.y * x + Y.y * y + Z.y * z + F.p.y, c = X.z * x + Y.z * y + Z.z * z + F.p.z;
      let d = prismSdf(P, a, b, c);
      if (caps) for (let i = 0; i < caps.length; i++) d = Math.min(d, capDist(caps[i], a, b, c));
      return d / s;
    };
    F.d = function (x, y, z, cap) {                                     // the hand's own millimetres
      return F.raw(X.x * x + Y.x * y + Z.x * z + F.p.x, X.y * x + Y.y * y + Z.y * z + F.p.y, X.z * x + Y.z * y + Z.z * z + F.p.z, cap == null ? undefined : cap * s) / s;
    };
    return F;
  }
  function capDist(c, x, y, z) {
    const a = c[0], b = c[1], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], l = ux * ux + uy * uy + uz * uz;
    let t = l > 0 ? ((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    x -= a[0] + ux * t; y -= a[1] + uy * t; z -= a[2] + uz * t;
    return Math.sqrt(x * x + y * y + z * z) - c[2];
  }
  // the skin a grip is taken with: palm, heel, ball of the thumb and the web, as they lie with the thumb so
  function palmSkin(joints) {
    const T = drawSkin(1, "man"), B = bendSkin(T, { _joints: joints, cup: 0.005, stub: 0 }), out = [];
    for (let i = 0; i < T.body; i++) {
      if (T.ST[i]) continue;
      const j = T.J[i * 2], s = T.S[i * 2];
      if (j < 12 ? j % 3 || s > 0.5 || B.N[i * 3 + 1] > 0.35 : j > 13 || (j === 13 && s > 0.6)) continue;
      out.push(B.P[i * 3], B.P[i * 3 + 1], B.P[i * 3 + 2]);
    }
    return out;
  }
  // three unknowns, a symmetric matrix [xx xy xz yy yz zz]
  function solve3(H, r, out) {
    const a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5];
    const A = d * f - e * e, B = c * e - b * f, C = b * e - c * d, D = a * A + b * B + c * C || 1e-12;
    out[0] = (A * r[0] + B * r[1] + C * r[2]) / D;
    out[1] = (B * r[0] + (a * f - c * c) * r[1] + (b * c - a * e) * r[2]) / D;
    out[2] = (C * r[0] + (b * c - a * e) * r[1] + (a * d - b * b) * r[2]) / D;
    return out;
  }
  /* WHERE THE PALM COMES TO REST: drawn in by its pins from outside, stopped by
     its own skin, which gives under it like a spring. */
  const FLESH = 0.9;                                                    // a corner of skin's push for each mm it is pressed, against a pin's 1
  function seat(F, pins, skin, from) {
    const n = skin.length / 3, R = new Float64Array(n * 3), X = F.X, Y = F.Y, Z = F.Z, s = F.s, H = new Float64Array(6), r = new Float64Array(3), D = [0, 0, 0], p = F.p;
    const off = function (x, y, z, o, i) { o[i] = X.x * x + Y.x * y + Z.x * z; o[i + 1] = X.y * x + Y.y * y + Z.y * z; o[i + 2] = X.z * x + Y.z * y + Z.z * z; };
    for (let i = 0; i < n; i++) off(skin[i * 3], skin[i * 3 + 1], skin[i * 3 + 2], R, i * 3);
    const pin = pins.map(function (a) { const o = [0, 0, 0]; off(a[0][0], a[0][1], a[0][2], o, 0); return { o: o, t: a[1], d: a[2].clone().normalize(), k: a[3] == null ? 1 : a[3] }; });
    const pull = function () {
      H.fill(0); r.fill(0);
      H[0] = H[3] = H[5] = 1e-4;
      for (let i = 0; i < pin.length; i++) {
        const a = pin[i], d = a.d, e = a.k * (d.x * (a.t.x - a.o[0] - p.x) + d.y * (a.t.y - a.o[1] - p.y) + d.z * (a.t.z - a.o[2] - p.z)) / s;
        r[0] += e * d.x; r[1] += e * d.y; r[2] += e * d.z;
        H[0] += a.k * d.x * d.x; H[1] += a.k * d.x * d.y; H[2] += a.k * d.x * d.z; H[3] += a.k * d.y * d.y; H[4] += a.k * d.y * d.z; H[5] += a.k * d.z * d.z;
      }
    };
    p.set(0, 0, 0); pull(); solve3(H, r, D);
    p.set(D[0] * s, D[1] * s, D[2] * s).add(from ? _gv.copy(from).multiplyScalar(s) : _gv.set(0, 0, 0).addScaledVector(Y, 10).addScaledVector(Z, 32));
    let on = 0, deep = 0;
    for (let it = 0; it < 40; it++) {
      pull();
      on = deep = 0;
      for (let i = 0; i < n; i++) {
        const x = R[i * 3] + p.x, y = R[i * 3 + 1] + p.y, z = R[i * 3 + 2] + p.z, g = F.raw(x, y, z, 0) / s;
        if (g >= 0) continue;
        const h = 0.5 * s, gs = g * s;
        let nx = F.raw(x + h, y, z) - gs, ny = F.raw(x, y + h, z) - gs, nz = F.raw(x, y, z + h) - gs;
        const l = Math.hypot(nx, ny, nz);
        if (l < 1e-9) continue;
        nx /= l; ny /= l; nz /= l;
        const e = FLESH * Math.min(9, -g);
        r[0] += e * nx; r[1] += e * ny; r[2] += e * nz;
        H[0] += FLESH * nx * nx; H[1] += FLESH * nx * ny; H[2] += FLESH * nx * nz; H[3] += FLESH * ny * ny; H[4] += FLESH * ny * nz; H[5] += FLESH * nz * nz;
        on++; deep = Math.max(deep, -g);
      }
      solve3(H, r, D);
      const l = Math.hypot(D[0], D[1], D[2]), m = l > 5 ? 5 / l : 1;
      p.x += D[0] * m * s; p.y += D[1] * m * s; p.z += D[2] * m * s;
      if (l < 0.04) break;
    }
    return { on: on, deep: deep };
  }
  // a finger's four points, mm, for its three joints and its lean
  function curl(i, a, sp, C) {
    const f = FINGERS[i], dx = Math.sin(sp), dz = -Math.cos(sp);
    let x = f.x * 1000, y = 0, z = f.z * 1000, t = 0;
    C[0] = x; C[1] = y; C[2] = z;
    for (let j = 0; j < 3; j++) {
      t += a[j];
      const c = Math.cos(t) * f.seg[j] * 1000, s = Math.sin(t) * f.seg[j] * 1000;
      C[j * 3 + 3] = x += dx * c; C[j * 3 + 4] = y -= s; C[j * 3 + 5] = z += dz * c;
    }
    return C;
  }
  // the soft side of a finger: [segment, how far along it, how thick from the bone (a 9.4 mm finger), how much it wants to touch]
  const PADS = [[0, 0.42, 11.0, 0.08], [0, 0.75, 9.8, 0.45], [1, 0.02, 8.7, 0.35], [1, 0.5, 9.3, 1], [1, 0.95, 8.0, 0.4], [2, 0.45, 8.7, 1.1], [2, 0.9, 8.3, 1.2]];
  const DEEP = 1.1;                                                      // mm a pad sinks before it minds
  function padCost(F, own, C, k, pads, w, held) {
    let c = 0;
    for (let i = 0; i < pads.length; i++) {
      const a = pads[i], o = a[0] * 3, t = a[1], x = C[o] + (C[o + 3] - C[o]) * t, y = C[o + 1] + (C[o + 4] - C[o + 1]) * t, z = C[o + 2] + (C[o + 5] - C[o + 2]) * t, r = a[2] * k;
      let g = F.d(x, y, z, 24) - r + DEEP;
      if (g <= 0) c += 7 * g * g;
      // (a finger that has come up against another part of the gun has still to find the grip)
      if (held) g = Math.max(g, F.off(x, y, z) - r - 5);
      if (g > 0) c += a[3] * w * Math.min(g, 13) * Math.min(g, 13);
      for (let j = 0; j < own.length; j++) { const e = capDist(own[j], x, y, z) - r + 2.5; if (e < 0) c += 5 * e * e; }
    }
    return c;
  }
  // the least of f round x, a step each way on every number in turn, the steps halved `halve` times
  function descend(f, x, step, halve) {
    let best = f(x);
    for (let h = 0; h <= halve; h++) {
      const s = Math.pow(0.5, h);
      for (let n = 0, on = true; on && n < 12; n++) {
        on = false;
        for (let i = 0; i < x.length; i++) for (let g = -1; g < 2; g += 2) {
          const was = x[i];
          x[i] = was + g * step[i] * s;
          const c = f(x);
          if (c < best - 1e-6) { best = c; on = true; } else x[i] = was;
        }
      }
    }
    return best;
  }
  const CLOSE = 55;                                                      // how hard a finger closes, against its pads' wish to touch
  const past = function (v, lo, hi) { return v < lo ? lo - v : v > hi ? v - hi : 0; };
  // the palm a closing finger must not go into: a plane under it, the ball of the thumb beside it
  const PALM_FLESH = [[-22, 2, -14], [-24, 2, -80], 14], PALM_FLESH2 = [[4, 2, -14], [4, 2, -84], 14], PALM_FLESH3 = [[27, 2, -14], [27, 2, -74], 14];
  /* one finger closed: every pad as near the thing as its joints let it come.
     like: the finger beside it, which it follows where there is nothing to hold */
  function closeFinger(F, own, i, lean, like, flat) {
    const C = new Float64Array(12), k = FINGERS[i].r * 1000 / 9.4, a = [0, 0, 0];
    const cost = function (x) {
      a[0] = x[0]; a[1] = x[1]; a[2] = x[2];
      curl(i, a, x[3], C);
      let c = padCost(F, own, C, k, PADS, 1, true);
      const p0 = past(x[0], -0.25, 1.55), p1 = past(x[1], 0.02, 1.88), p2 = past(x[2], 0, 1.2), b = x[2] - 0.18 - 0.5 * x[1];
      c += 900 * (p0 * p0 + p1 * p1 + p2 * p2) + 26 * b * b + 130 * (x[3] - lean) * (x[3] - lean) - CLOSE * (x[0] + x[1]);
      // (round a grip a finger bends at its knuckle first)
      if (F.grip && x[0] < 0.8) c += 200 * (0.8 - x[0]) * (0.8 - x[0]);
      if (like) c += 14 * ((x[0] - like[0]) * (x[0] - like[0]) + (x[1] - like[1]) * (x[1] - like[1]));
      return c;
    };
    let best = null, bc = Infinity;
    for (let sp = -0.2; sp < 0.3; sp += 0.2) for (let a0 = flat ? -0.1 : 0.1; a0 < 1.55; a0 += 0.2) for (let a1 = flat ? 0.05 : 0.3; a1 < 1.85; a1 += 0.3) {
      const x = [a0, a1, 0.18 + 0.5 * a1, lean + sp], c = cost(x);
      if (c < bc) { bc = c; best = x; }
    }
    descend(cost, best, [0.12, 0.12, 0.12, 0.05], 3);
    curl(i, [best[0], best[1], best[2]], best[3], C);
    return { C: Array.from(C), x: best };
  }
  const INDEX_ALONG = [[0, 0.8, 9.6, 0], [1, 0.05, 8.7, 0.1], [1, 0.55, 9.2, 0.35], [2, 0.3, 8.6, 0.7], [2, 0.85, 8.2, 1]];
  // the index finger straight along the frame: beside it, its tip over the trigger guard (T the blade; with none, level with the bore)
  const INDEX_OVER = 13;
  function indexAlong(F, own, up, T) {
    const C = new Float64Array(12), a = [0, 0, 0];
    const cost = function (x) {
      a[0] = x[0]; a[1] = x[1]; a[2] = x[2];
      curl(0, a, x[3], C);
      const dx = C[9] - C[0], dy = C[10] - C[1], dz = C[11] - C[2], l = Math.hypot(dx, dy, dz) || 1, rise = (dx * up[0] + dy * up[1] + dz * up[2]) / l;
      const p1 = past(x[1], 0.05, 0.9), p2 = past(x[2], 0.02, 0.6);
      const over = T ? (C[9] - T[0]) * up[0] + (C[10] - T[1]) * up[1] + (C[11] - T[2]) * up[2] - INDEX_OVER : 0;
      return padCost(F, own, C, 1, INDEX_ALONG, 1) + (T ? 0.5 * over * over : 260 * (rise + 0.03) * (rise + 0.03)) + 30 * (x[1] - 0.16) * (x[1] - 0.16) + 40 * (x[2] - 0.12) * (x[2] - 0.12) +
        900 * (p1 * p1 + p2 * p2) + 60 * past(x[3], -0.35, 0.40) + 500 * past(x[0], -0.35, 1.0);
    };
    let best = null, bc = Infinity;
    for (let a0 = 0; a0 < 0.7; a0 += 0.1) for (let sp = -0.3; sp < 0.36; sp += 0.12) { const x = [a0, 0.16, 0.12, sp], c = cost(x); if (c < bc) { bc = c; best = x; } }
    descend(cost, best, [0.08, 0.08, 0.06, 0.06], 3);
    curl(0, best, best[3], C);
    return { C: Array.from(C), x: best };
  }
  // the index finger on the trigger: the pad of its last bone on the blade's face T, no part of it in the gun
  const INDEX_PULL = [[0, 0.8, 9.0, 0], [1, 0.05, 8.2, 0], [1, 0.4, 8.6, 0], [1, 0.8, 8.0, 0]];
  function indexPull(F, own, T, bore) {
    const C = new Float64Array(12), a = [0, 0, 0], M = FINGERS[0];
    let miss = 0;
    const cost = function (x) {
      a[0] = x[0]; a[1] = x[1]; a[2] = x[2];
      curl(0, a, x[3], C);
      const t = a[0] + a[1] + a[2], dx = Math.sin(x[3]), dz = -Math.cos(x[3]), st = Math.sin(t), ct = Math.cos(t), r = 8.4;
      const px = C[6] + (C[9] - C[6]) * 0.6 - dx * st * r, py = C[7] + (C[10] - C[7]) * 0.6 - ct * r, pz = C[8] + (C[11] - C[8]) * 0.6 - dz * st * r;
      const e = (px - T[0]) * (px - T[0]) + (py - T[1]) * (py - T[1]) + (pz - T[2]) * (pz - T[2]);
      // (its pad faces back along the bore)
      const face = 1 + (-dx * st * bore[0] - ct * bore[1] - dz * st * bore[2]);
      miss = Math.sqrt(e);
      const p1 = past(x[1], 0.05, 1.75), p2 = past(x[2], 0.02, 1.0), b = x[2] - 0.55 * x[1];
      return 2.2 * e + 14 * face + 0.8 * padCost(F, own, C, 1, INDEX_PULL, 1) + 900 * (p1 * p1 + p2 * p2) + 12 * b * b + 60 * past(x[3], -0.45, 0.45) + 500 * past(x[0], -0.5, 1.3);
    };
    const lean = Math.max(-0.4, Math.min(0.4, Math.atan2(T[0] - M.x * 1000, -(T[2] - M.z * 1000))));
    let best = null, bc = Infinity;
    for (let a0 = -0.2; a0 < 1.2; a0 += 0.15) for (let a1 = 0.1; a1 < 1.7; a1 += 0.2) { const x = [a0, a1, 0.55 * a1, lean], c = cost(x); if (c < bc) { bc = c; best = x; } }
    descend(cost, best, [0.08, 0.08, 0.08, 0.05], 3);
    cost(best);
    return { C: Array.from(C), x: best, miss: miss };
  }
  /* the thumb: three bones, each free to lean off its seed. want: where its last
     two bones like to point; loose: how little it minds that */
  const THUMB_PADS = [[0, 0.62, 13.2, 0], [0, 0.95, 12.0, 0.08], [1, 0.45, 10.8, 0.16], [1, 0.95, 9.8, 0.25], [2, 0.45, 9.9, 0.7], [2, 0.85, 9.6, 1]];
  function layThumb(F, own, seed, want) {
    const B = THUMB.base.map(function (v) { return v * 1000; }), L = THUMB.seg.map(function (v) { return v * 1000; }), C = new Float64Array(12);
    const ax = seed.map(function (d) { const v = unit3(d), a = unit3(cross3(v, Math.abs(v[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0])); return [v, a, cross3(v, a)]; }), D = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    C[0] = B[0]; C[1] = B[1]; C[2] = B[2];
    const at = function (x) {
      for (let j = 0; j < 3; j++) {
        const A = ax[j], u = x[j * 2], v = x[j * 2 + 1], d = D[j];
        for (let a = 0; a < 3; a++) d[a] = A[0][a] + A[1][a] * u + A[2][a] * v;
        const l = Math.hypot(d[0], d[1], d[2]);
        for (let a = 0; a < 3; a++) { d[a] /= l; C[j * 3 + 3 + a] = C[j * 3 + a] + d[a] * L[j]; }
      }
    };
    const ang = function (a, b) { return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))); };
    const cost = function (x) {
      at(x);
      const b1 = ang(D[0], D[1]), b2 = ang(D[1], D[2]), s0 = ang(D[0], ax[0][0]), n = cross3(D[0], D[1]), tw = n[0] * D[2][0] + n[1] * D[2][1] + n[2] * D[2][2];
      const w1 = ang(D[1], want[0]), w2 = ang(D[2], want[1]);
      const p1 = past(b1, 0, 0.95), p2 = past(b2, 0, 1.2), p0 = past(s0, 0, 0.55);
      return padCost(F, own, C, 1, THUMB_PADS, 1) + 700 * (p0 * p0 + p1 * p1 + p2 * p2) + 16 * s0 * s0 + 14 * b1 * b1 + 22 * b2 * b2 + 60 * tw * tw + 34 * w1 * w1 + 46 * w2 * w2;
    };
    const x = [0, 0, 0, 0, 0, 0];
    const c = descend(cost, x, [0.16, 0.16, 0.2, 0.2, 0.2, 0.2], 3);
    at(x);
    return { C: Array.from(C), cost: c };
  }
  const chainM = function (C) { return [0, 1, 2, 3].map(function (j) { return [C[j * 3] / 1000, C[j * 3 + 1] / 1000, C[j * 3 + 2] / 1000]; }); };
  const boneCap = function (C, j, r) { return [[C[j * 3], C[j * 3 + 1], C[j * 3 + 2]], [C[j * 3 + 3], C[j * 3 + 4], C[j * 3 + 5]], r]; };
  // how a thumb lies before it is asked to: forward beside a gun, round a bar to meet the fingers, over the top of a stock's wrist
  const T_LIE = { along: [[-0.42, -0.56, -0.71], [-0.10, -0.46, -0.88], [0.02, -0.34, -0.94]], wrap: [[-0.34, -0.68, -0.65], [0.22, -0.74, -0.63], [0.72, -0.34, -0.60]], over: [[-0.55, -0.42, -0.72], [0.02, -0.94, -0.34], [0.86, -0.30, -0.40]],
    // of a flat thing lying in the hand: round its near edge on to its face; along that edge
    face: [[-0.60, -0.50, -0.62], [-0.10, -0.62, -0.78], [0.55, -0.22, -0.80]], rim: [[-0.62, -0.36, -0.70], [-0.18, -0.28, -0.94], [0.04, -0.14, -0.99]] };
  function grasp(spec) {
    const side = spec.side < 0 ? -1 : 1, k = spec.k;
    _gY.copy(spec.n).normalize();
    _gZ.copy(spec.heading).addScaledVector(_gY, -spec.heading.dot(_gY)).normalize().negate();
    _gX.crossVectors(_gY, _gZ);
    const q = new THREE.Quaternion().setFromRotationMatrix(_gM.makeBasis(_gX, _gY, _gZ)), qi = q.clone().invert();
    const F = feeler(spec, q, spec.at), P = F.prism, lie = T_LIE[spec.thumb || "wrap"];
    const dirH = function (v) { _gv.copy(v).applyQuaternion(qi).normalize(); return [side * _gv.x, _gv.y, _gv.z]; };
    let pins = spec.pins;
    if (!pins) {
      const palm = (spec.palm || [0, -PALM.th * 0.5, -0.062]).map(function (v) { return v * 1000; }), on = spec.at.clone().addScaledVector(_gY, prismSupport(P, _gY) - 0.004 * k);
      pins = [[palm, on, _gY.clone(), 1], [palm, spec.at, _gX.clone(), 1], [palm, spec.at, _gZ.clone(), 0.6]];
    }
    // the palm, felt with the thumb about where it will lie; then with the thumb as it lies
    const J0 = { fingers: FINGERS.map(function (f) { return fingerChain(f, [0.6, 0.9, 0.5]); }), thumb: thumbChain(lie) };
    const lies = spec.thumb || "wrap", rest = seat(F, pins, LIE_SKIN[lies] || (LIE_SKIN[lies] = palmSkin(J0)), spec.from);
    const flesh = [PALM_FLESH, PALM_FLESH2, PALM_FLESH3];
    let th = thumbChain(lie).reduce(function (a, p) { a.push(p[0] * 1000, p[1] * 1000, p[2] * 1000); return a; }, []);
    const fing = [null, null, null, null], first = spec.bore && spec.side >= 0 ? 1 : 0;
    // (they close square across the bar: how far that is off the hand's own line)
    const aH = dirH(P.axis), across = Math.abs(aH[0]) > 0.5 ? Math.max(-0.5, Math.min(0.5, Math.atan(aH[2] / aH[0]))) : 0;
    const closeAll = function () {
      const own = flesh.concat([boneCap(th, 0, 13), boneCap(th, 1, 10.5)]);
      let like = null;
      for (let i = 1; i < 4; i++) { fing[i] = closeFinger(F, own, i, across * 0.6 + FINGER_CONVERGE * (1.5 - i), like, spec.flat); like = fing[i].x; }
      if (!first) fing[0] = closeFinger(F, own, 0, across * 0.6 + FINGER_CONVERGE * 1.5, fing[1].x, spec.flat);
    };
    const thumb = function () {
      const own = []; for (let i = first; i < 4; i++) for (let j = 0; j < 3; j++) own.push(boneCap(fing[i].C, j, 9 * FINGERS[i].r / 0.0094));
      const b = spec.lay || spec.bore ? dirH(spec.lay || spec.bore) : null, want = spec.thumb === "along" && b ? [b, b] : [lie[1], lie[2]].map(unit3);
      th = layThumb(F, own, lie, want).C;
    };
    closeAll(); thumb(); closeAll();
    const own = flesh.concat([boneCap(th, 0, 13), boneCap(fing[1].C, 0, 9.4), boneCap(fing[1].C, 1, 9.2)]);
    let pull = null;
    if (first) {
      const b = dirH(spec.bore), up = dirH(_gv.set(0, 1, 0).clone());
      const t = spec.trigger ? spec.trigger.clone().sub(F.p).applyQuaternion(qi).multiplyScalar(1000 / k) : null, T = t ? [side * t.x, t.y, t.z] : null;
      fing[0] = indexAlong(F, own, up, T);
      if (T) pull = indexPull(F, own, T, b);
    }
    // the thumb's pad faces what it lies on
    const tip = [th[6] + (th[9] - th[6]) * 0.7, th[7] + (th[10] - th[7]) * 0.7, th[8] + (th[11] - th[8]) * 0.7], g = gradAt(F, tip[0], tip[1], tip[2]);
    const joints = { fingers: fing.map(function (f) { return chainM(f.C); }), thumb: chainM(th), pad: g ? [-g[0], -g[1], -g[2]] : null };
    const feel = F.d, pose = { name: "g:" + (spec.name || "hold"), cup: spec.cup || 0.005, stub: 0, joints: joints, feel: feel };
    const gap = function (C, r) { return (F.d(C[6] + (C[9] - C[6]) * 0.7, C[7] + (C[10] - C[7]) * 0.7, C[8] + (C[11] - C[8]) * 0.7) - r) / 1000; };
    const G = { q: q, p: F.p.clone(), pose: pose, prism: P, k: k, side: side, rest: rest, fore: new THREE.Vector3(0, 0, 1).applyQuaternion(q),
      contacts: { tips: fing.map(function (f, i) { return i || !first ? gap(f.C, 8.5 * FINGERS[i].r / 0.0094) : null; }), trigger: pull ? pull.miss / 1000 : null, thumb: gap(th, 9.7) },
      toM: function (h, out) { return (out || new THREE.Vector3()).set(side * h[0], h[1], h[2]).multiplyScalar(k).applyQuaternion(q).add(F.p); } };
    if (pull) G.shot = { name: pose.name + "!", cup: pose.cup, stub: 0, joints: { fingers: [chainM(pull.C)].concat(joints.fingers.slice(1)), thumb: joints.thumb, pad: joints.pad }, feel: feel };
    return G;
  }
  const LIE_SKIN = {};
  /* the index's way from along the frame onto the trigger: the same hold in
     TRIG_STEPS + 1 poses, every bone its own length in all of them */
  const TRIG_STEPS = 3;
  function trigPoses(G) {
    if (G.trig) return G.trig;
    const out = G.trig = [G.pose];
    if (!G.shot) return out;
    const a = G.pose.joints.fingers[0], b = G.shot.joints.fingers[0];
    for (let s = 1; s < TRIG_STEPS; s++) {
      const u = s / TRIG_STEPS, c = [a[0].map(function (v, i) { return v + (b[0][i] - v) * u; })];
      for (let j = 1; j < 4; j++) {
        const da = a[j].map(function (v, i) { return v - a[j - 1][i]; }), d = da.map(function (v, i) { return v + (b[j][i] - b[j - 1][i] - v) * u; });
        const m = Math.hypot(da[0], da[1], da[2]) / (Math.hypot(d[0], d[1], d[2]) || 1);
        c.push(c[j - 1].map(function (v, i) { return v + d[i] * m; }));
      }
      out.push(Object.assign({}, G.shot, { name: G.pose.name + "~" + s, joints: Object.assign({}, G.shot.joints, { fingers: [c].concat(G.shot.joints.fingers.slice(1)) }) }));
    }
    out.push(G.shot);
    return out;
  }
  /* a table hold: the hand closed round a bar of radius pose.wrap that runs
     straight across it. centre: where that bar's axis is in the hand */
  function wrapBar(pose, o) {
    const R = pose.wrap, y = -(PALM.th * 0.5 + R), z = FINGERS[1].z + Math.min(0.020, 0.004 + R * 0.45), slide = o && o.slide || 0;
    const bar = new THREE.Vector3(-0.004, y, z);
    const G = grasp({ side: 1, k: 1, name: pose.name || "bar", cup: pose.cup, thumb: pose.along ? "along" : "wrap", bore: null,
      prism: { o: bar.clone().setX(bar.x - slide), axis: new THREE.Vector3(1, 0, 0), u: new THREE.Vector3(0, 1, 0), hw: R, hh: R, rc: R, hl: o && o.hl || Infinity },
      n: new THREE.Vector3(0, 1, 0), heading: new THREE.Vector3(0, 0, -1), at: bar, palm: [bar.x, -PALM.th * 0.5, z] });
    pose.centre = [bar.x - G.p.x, bar.y - G.p.y, bar.z - G.p.z];
    pose.joints = G.pose.joints; pose.feel = G.pose.feel;
    if (pose.index) pose.joints.fingers[0] = fingerChain(FINGERS[0], pose.index);
    return G;
  }
  function gradAt(F, x, y, z) {
    const d = F.d(x, y, z), h = 0.5, gx = F.d(x + h, y, z) - d, gy = F.d(x, y + h, z) - d, gz = F.d(x, y, z + h) - d, l = Math.hypot(gx, gy, gz);
    return l < 1e-6 ? null : [gx / l, gy / l, gz / l];
  }
  // a hand mesh closed by a grasp: at its wrist, at its size, in its pose
  function closeHand(h, spec) {
    const G = grasp(spec);
    h.scale.setScalar(G.k); h.position.copy(G.p); h.quaternion.copy(G.q);
    h.userData.grasp = G; h.userData.graspSpec = spec;
    setPose(h, G.pose);
    return h;
  }
  function graspHand(parent, spec, material) {
    const h = makeHand(spec.side < 0 ? -1 : 1, "relaxed", material);
    if (parent) parent.add(h);
    return closeHand(h, spec);
  }

  /* ==== THE GUN'S GRIPS: ONE RECIPE, BOTH VIEWS ============================
     Gun space: bore -Z, +Y up, +X the shooter's right; k gun units per hand
     metre. The hand down your own lens (fpsmode, the kit) and a body's across
     the yard (CBZ.gunHold) take the same holds.

     fireGraspSpec(h, k): the firing hand on a kit grip h = { at: [y, z] the
       middle of its top, rake, gripW, gripD, trigger: [y, z], long, stock: the
       grip is the wrist of a stock (the palm lies on its side, the thumb goes over it) }. The web is high
       on the back strap, the palm on the right panel, the index level with the
       frame over the trigger guard.
     supportGraspSpec(hold, k, fire): the off hand on userData.grips.hold
       (guard: under a handguard or a pump, fingers up its far side, the thumb
       along the near one; vgrip: round a foregrip) or, with no hold, round the
       firing hand on a pistol. null = no off hand. */
  // how far the back of the hand is turned to the rear, how far the knuckles are over the wrist, the most a grip may slope across the palm
  // (a long gun's grip hangs under the shoulder and the forearm climbs to it: the hand goes up with it as far as the grip lets it)
  const FIRE_YAW = 0.36, FIRE_RISE = -0.06, GRIP_SLOPE = 0.50, LONG_YAW = 0, LONG_RISE = 0.20, LONG_SLOPE = 0.80, STOCK_YAW = -0.25;
  const WEB = [-36, -9, -54], MID_CROSS = [-9, -12, -120], INDEX_KNUCKLE = [-29, 0, -94], MID_KNUCKLE = [0, 0, -97], FINGER_PAD = [4, -13.5, -84], PALM_MID = [2, -13, -60];
  const V3 = function (x, y, z) { return new THREE.Vector3(x, y, z); };
  function lay(side, axis, rise, yaw) {
    const heading = V3(side * Math.sin(yaw) * Math.cos(rise), Math.sin(rise), -Math.cos(yaw) * Math.cos(rise)), n = V3().crossVectors(heading, axis).multiplyScalar(side).normalize();
    return { heading: heading, n: n };
  }
  // how far down the grip's front the trigger guard comes, from the grip's top (gun units; null: nothing is there, or no
  // guard: a bullpup's hand guard goes down past the whole hand)
  const GUARD_LOW = 62;
  function guardUnder(h, solids, s) {
    if (!solids || !h.trigger) return null;
    const R = h.rake || 0, c = Math.cos(R), off = h.gripD * 0.5 / c + 5 * s, z = h.at[1] - off;
    for (let y = h.at[0] - 95 * s, i = 0; i < 60 && y < h.trigger[0]; i++) {
      const d = solidsSdf(solids, 0, y, z);
      if (d < 0.4 * s) { const u = (h.at[0] - y) * c - off * Math.sin(R); return u < GUARD_LOW * s ? u : null; }
      y += Math.max(d, 0.4 * s);
    }
    return null;
  }
  function fireGraspSpec(h, k, solids) {
    const long = !!h.long, R = h.rake || 0, s = k / 1000, axis = V3(0, Math.cos(R), -Math.sin(R)), u = V3(1, 0, 0), fwd = V3().crossVectors(axis, u);
    const top = V3(0, h.at[0], h.at[1]), hw = h.gripW * 0.5, hh = h.gripD * 0.5, under = guardUnder(h, solids, s);
    // (nor so high that the straight index passes too far over the blade to come down on it)
    const web = top.clone().addScaledVector(axis, -12 * s).addScaledVector(fwd, 7 * s - hh);
    const reach = h.trigger ? Math.atan2(h.trigger[0] + 26 * s - web.y, web.z - h.trigger[1]) : 1;
    const L = lay(1, axis, long ? Math.min(LONG_RISE, LONG_SLOPE - R, reach) : Math.min(FIRE_RISE, GRIP_SLOPE - R), h.stock ? STOCK_YAW : long ? LONG_YAW : FIRE_YAW);
    return {
      side: 1, k: k, name: "fire:" + [h.at, R.toFixed(3), h.gripW, h.gripD, h.trigger, k.toFixed(3), +long, +!!h.stock].join("/"), kind: "fire", solids: solids || null, under: under == null ? null : under / s,
      prism: { o: top, axis: axis, u: u, hw: hw, hh: hh, rc: Math.min(h.gripW, h.gripD) * 0.22 },
      n: L.n, heading: L.heading, at: top.clone().addScaledVector(axis, -0.040 * k), bore: V3(0, 0, -1), thumb: h.stock ? "over" : "along", from: V3(16, 0, 32),
      // (the pad presses the front of the blade)
      trigger: h.trigger ? V3(0, h.trigger[0], h.trigger[1] - 0.007) : null,
      pins: [
        [WEB, top.clone().addScaledVector(fwd, (h.stock ? -2 : 7) * s - hh), fwd, 1],
        under != null && !h.stock ? [MID_CROSS, top.clone().addScaledVector(axis, -under - 14 * s), axis, 0.8]
          : [INDEX_KNUCKLE, h.trigger ? V3(0, h.trigger[0] + 14 * s, h.trigger[1] + 34 * s) : top, axis, 0.8],
        [FINGER_PAD, V3(hw - 5 * s, 0, 0), u, 1],
      ],
    };
  }
  const FINGER_CONVERGE = 0.16;             // rad between neighbouring closed fingers
  const GUARD_YAW = 0.62, GUARD_NX = 0.30, GUARD_RISE = -0.30;
  function supportGraspSpec(hold, k, fire, o) {
    const s = k / 1000, u = V3(1, 0, 0), up = V3(0, 1, 0);
    o = o || {};
    const pick = function (key, d) { return o[key] != null ? o[key] : (hold && hold[key] != null ? hold[key] : d); };
    if (hold && hold.kind === "guard") {
      const yaw = pick("yaw", GUARD_YAW), z = hold.z + (hold.slide == null ? 0.03 : hold.slide);
      return {
        side: -1, k: k, name: "guard:" + [hold.y, hold.z, hold.w, hold.h].join("/") + ":" + k.toFixed(3), kind: "guard",
        prism: { o: V3(0, hold.y, hold.z), axis: V3(0, 0, -1), u: u, hw: hold.w / 2, hh: hold.h / 2, rc: hold.rc, hl: hold.len ? hold.len / 2 : Infinity },
        n: V3(pick("nx", GUARD_NX), -1, 0), heading: V3(Math.cos(yaw), pick("rise", GUARD_RISE), -Math.sin(yaw)),
        at: V3(0, hold.y, z), bore: V3(0, 0, -1), thumb: "along",
        pins: [
          [PALM_MID, V3(0, hold.y - hold.h / 2 + 4 * s, 0), up, 1],
          [MID_KNUCKLE, V3(hold.w / 2 - 4 * s, 0, 0), u, 0.8],
          [PALM_MID, V3(0, 0, z), V3(0, 0, 1), 0.8],
        ],
      };
    }
    if (hold && hold.kind === "vgrip") {
      const R = hold.rake || 0, axis = V3(0, Math.cos(R), -Math.sin(R)), fwd = V3().crossVectors(axis, u), top = V3(0, hold.y, hold.z), L = lay(-1, axis, Math.min(FIRE_RISE, GRIP_SLOPE - R), FIRE_YAW);
      return {
        side: -1, k: k, name: "vgrip:" + [hold.y, hold.z, hold.w, hold.d].join("/") + ":" + k.toFixed(3), kind: "vgrip",
        prism: { o: top, axis: axis, u: u, hw: hold.w / 2, hh: hold.d / 2, rc: Math.min(hold.w, hold.d) * 0.22 },
        n: L.n, heading: L.heading, at: top.clone().addScaledVector(axis, -0.040 * k), bore: V3(0, 0, -1), thumb: "along", from: V3(-16, 0, 32),
        pins: [
          [WEB, top.clone().addScaledVector(fwd, 7 * s - hold.d / 2), fwd, 1],
          [INDEX_KNUCKLE, V3(0, hold.y - 9 * s, 0), up, 0.6],
          [FINGER_PAD, V3(5 * s - hold.w / 2, 0, 0), u, 1],
        ],
      };
    }
    if (hold || !fire || !fire.prism) return null;
    // the cup: the palm on the bare left panel, the fingers round the firing fingers under the trigger guard
    const P = fire.prism, axis = P.axis, fwd = V3().crossVectors(axis, u), J = fire.pose.joints, mid = fire.toM(J.fingers[1][1]);
    const heading = V3(0, -Math.sin(CUP_DOWN), -Math.cos(CUP_DOWN)), n = V3(-1, -CUP_ROLL, 0).normalize();
    return {
      side: -1, k: k, name: "cup:" + fire.pose.name, kind: "cup", prism: P, caps: handCaps(fire),
      n: n, heading: heading, at: P.o.clone().addScaledVector(axis, -0.040 * k), bore: V3(0, 0, -1), thumb: "along", from: V3(-40, -10, 14),
      pins: [
        [[4, -14, -52], V3(-P.hw - 1 * s, 0, 0), u, 1],
        [INDEX_KNUCKLE, V3(0, mid.y + CUP_UP * s, 0), up, 0.8],
        [[0, -10, -90], P.o.clone().addScaledVector(fwd, P.hh + CUP_FWD * s), fwd, 0.8],
      ],
    };
  }
  const CUP_DOWN = 0.42, CUP_ROLL = 0.30, CUP_UP = 6, CUP_FWD = 8;
  // a closed hand as capsules, in the space it was closed in: what another hand closes on
  function handCaps(G) {
    const out = [], J = G.pose.joints, k = G.k, v = function (p) { return G.toM(p).toArray(); }, add = function (a, b, r) { out.push([v(a), v(b), r * k]); };
    J.fingers.forEach(function (f, i) { for (let j = 0; j < 3; j++) add(f[j], f[j + 1], FINGERS[i].r * (j < 2 ? 0.98 : 0.90)); });
    for (let j = 0; j < 3; j++) add(J.thumb[j], J.thumb[j + 1], THUMB.r[j]);
    [PALM_FLESH, PALM_FLESH2, PALM_FLESH3].forEach(function (c) { add(c[0].map(mm), c[1].map(mm), 0.0125); });
    return out;
  }
  const mm = function (v) { return v / 1000; };
  /* A solved grasp as a named pose, so a BODY hand (character.js setHandPose
     takes POSES names; bodyHandGeometry caches per name and LOD, pedinstance
     pools by geometry) can wear exactly the fingers a grasp closed. Named by
     its content: the same grasp is the same pose, the same cached geometry.
     stub 0: a gun hold hangs at the crease and bends the wrist. */
  function registerPose(pose) {
    const name = "g:" + poseKey(pose);
    if (!POSES[name]) POSES[name] = { joints: pose.joints, cup: pose.cup, stub: 0, name: name, feel: pose.feel };
    return name;
  }

  /* THE WRIST HAS LIMITS. The shoulder IK puts the elbow where the arm can
     reach; a real wrist then only bends so far off the line of the forearm.
     Pull the forearm direction (wrist -> elbow) to within `maxDev` radians of
     `want` (the grasp's straight-wrist line, or a held part's natural carry),
     keeping its length. Pure maths on arrays. */
  function clampFore(W, E, want, maxDev, L2) {
    let dx = E[0] - W[0], dy = E[1] - W[1], dz = E[2] - W[2];
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;
    const wl = Math.hypot(want[0], want[1], want[2]) || 1;
    const wx = want[0] / wl, wy = want[1] / wl, wz = want[2] / wl;
    const cos = Math.max(-1, Math.min(1, dx * wx + dy * wy + dz * wz));
    const ang = Math.acos(cos);
    if (ang <= maxDev) return [W[0] + dx * L2, W[1] + dy * L2, W[2] + dz * L2];
    // slerp from want toward the solved direction by maxDev
    let px = dx - wx * cos, py = dy - wy * cos, pz = dz - wz * cos;
    const pl = Math.hypot(px, py, pz);
    if (pl < 1e-6) { px = 0; py = -1; pz = 0; } else { px /= pl; py /= pl; pz /= pl; }
    const c = Math.cos(maxDev), s = Math.sin(maxDev);
    return [W[0] + (wx * c + px * s) * L2, W[1] + (wy * c + py * s) * L2, W[2] + (wz * c + pz * s) * L2];
  }

  // ------------------------------------------------------------ THE TORCH GRIP
  /* A hand torch is a ~3 cm tube held in the REVERSE (ice-pick / Harries)
     fist: all four fingers wrap the body, the lens comes out of the LITTLE-
     FINGER side, the tail cap sits just past the index knuckle and the
     thumb rests over the tail switch, ready to click it. This is the one
     hold that lets the thumb reach a tail switch and still leaves the beam
     free of the hand.

     Hand frame (right hand): the torch axis runs along the hand's X, lens
     toward +X (the little finger), tail toward -X; its centre is exactly
     gripCentre("torch") — the same point every other wrap pose closes on.
       · the fingers are a GRASP (curl-until-contact) on that cylinder, sized
         by the tube's real radius, cut off at the tail face;
       · the thumb cannot be a grasp: the grasp bends a thumb toward the part's
         (infinite) axis and so can only lay it along a side, never on an end
         face. Its pad is put ON the tail switch with the same two-bone solve
         the arms use (math.solveElbow), knuckle bulging out and up, the tip
         segment pressing along +X into the switch.
     torchMount() is placeGrip() inverted: where a torch goes in a hand's
     frame so its handle sits in that hand's grip. */
  const TORCH = { R: 0.015, tailX: -0.050, headX: 0.045, padR: 0.0085 };
  const _tmO = new THREE.Object3D(), _tmM = new THREE.Matrix4(), _tmS = new THREE.Vector3();
  const _tmA = new THREE.Vector3(), _tmUp = new THREE.Vector3(0, 1, 0);
  POSES.torch = { name: "torch", wrap: TORCH.R, cup: 0.006, solve: function (pose) {
    const G = wrapBar(pose, { hl: (TORCH.headX - TORCH.tailX) / 2, slide: -(TORCH.tailX + TORCH.headX) / 2 }), c = pose.centre;
    // the thumb's pad on the switch: a pad's radius off the tail face
    const T = [c[0] + TORCH.tailX - TORCH.padR, c[1] + 0.002, c[2]];
    const d3 = [0.55, -0.10, -0.83], dl = Math.hypot(d3[0], d3[1], d3[2]);
    const P2 = [T[0] - d3[0] / dl * THUMB.seg[2], T[1] - d3[1] / dl * THUMB.seg[2], T[2] - d3[2] / dl * THUMB.seg[2]];
    const B = THUMB.base.slice(), P1 = solveElbow(B, P2, [-1, 0.35, 0.1], THUMB.seg[0], THUMB.seg[1]);
    pose.joints = { fingers: pose.joints.fingers, thumb: [B, P1, P2, T] };
    pose.contacts = { tips: G.contacts.tips.slice(), thumb: T };
  } };
  /* torchMount(side, handle, outPos, outQ): the local transform (hand frame,
     hand metres) that seats a torch model whose handle is `handle` =
     { center: Vector3, axis: Vector3 (tail -> lens) } in the model's own
     metres. Parent the model to the hand and apply these: the handle's centre
     lands on the torch grip's centre, the lens out of the little-finger side. */
  function torchMount(side, handle, outPos, outQ) {
    _tmO.userData.side = side < 0 ? -1 : 1;
    _tmA.copy(handle.axis).negate();                      // the thumb side points at the tail
    placeGrip(_tmO, { pose: "torch", center: handle.center, axis: _tmA, dorsal: _tmUp, scale: 1 });
    _tmO.updateMatrix();
    _tmM.copy(_tmO.matrix).invert().decompose(outPos, outQ, _tmS);
    return outPos;
  }

  // ------------------------------------------------------------ dress
  function readHex(list) {
    if (!list) return null;
    const a = Array.isArray(list) ? list : [list];
    for (let i = 0; i < a.length; i++) {
      const o = a[i];
      const m = o && (o.material || o);
      const mm = Array.isArray(m) ? m[0] : m;
      if (mm && mm.color && (!mm.map || (mm.userData && mm.userData.cbzInk))) return mm.color.getHex();
    }
    return null;
  }
  /* What the arms are wearing, off the live body: hand (skin or glove),
     forearm (bare skin for a tee), upper arm (the shirt). Heritage reaches
     here through the rig — heritage.js paints the rig's skin, and skinTone is
     the tone it was built with. */
  function dressOf(ch, fallback) {
    ch = ch === undefined ? CBZ.playerChar : ch;
    fallback = fallback || {};
    const s = (ch && ch.skinSlots) || null;
    const arm = (CBZ.cityArmColors && CBZ.cityArmColors(ch)) || null;
    const skin = (ch && ch.skinTone != null) ? ch.skinTone : (arm && arm.skin != null ? arm.skin : (fallback.skin != null ? fallback.skin : 0xd2a68c));
    const hand = (arm && arm.skin != null) ? arm.skin : (readHex(s && s.hands) != null ? readHex(s && s.hands) : skin);
    let fore = arm && arm.sleeve != null ? arm.sleeve : readHex(s && s.armsLower);
    if (fore == null) fore = fallback.sleeve != null ? fallback.sleeve : skin;
    let upper = readHex(s && s.arms);
    if (upper == null) upper = fore;
    const near = function (a, b) {
      const dr = ((a >> 16) & 255) - ((b >> 16) & 255), dg = ((a >> 8) & 255) - ((b >> 8) & 255), db = (a & 255) - (b & 255);
      return dr * dr + dg * dg + db * db < 300;
    };
    return { hand: hand | 0, fore: fore | 0, upper: upper | 0, skin: skin | 0, sleeved: !near(fore, skin) && !near(fore, hand), gloved: !near(hand, skin) };
  }

  CBZ.fpHands = {
    version: 2,
    POSES, PALM, FINGERS, THUMB, PLANT_CONTACT, CARD_PINCH,
    handGeometry, bodyHandGeometry, makeHand, setPose, trigPoses, attachGrip, placeGrip, gripCentre, contactOf,
    orientGrip, orientAlong, makeArm, poseArm, dressOf, resolvePose,
    bodyArmLens, bodyHandK, bodyTwin, bodyHandMaterial, bodyArmSource, bodyShoulder,
    grasp, graspHand, closeHand, fireGraspSpec, supportGraspSpec, registerPose,
    solidsOf, solidsSdf, prismSdf, holdPose, hookPose, slabHold, HOLD_RADII, HOOK_RADII, TORCH, torchMount,
    math: { solveElbow, flexForWrap, fingerChain, segDist, clampFore, foreHalf, stubRings },
    WRIST, FORE_NOM, FORE_DOME, CUFF_PROFILE,
    KINDS, ELBOW: { R: ELBOW_R, W: ELBOW_W, H: ELBOW_H }, UPPER_R0, UPPER_R1,
    _geo: { upperGeo, elbowGeo, foreGeo },
  };
})();
