/* ============================================================
   entities/gait.js — CBZ.gait, HOW A HUMAN FOOT MEETS THE GROUND.

   The human legs were two sine waves: the thigh swung +-A about the hip, the
   knee folded on a cosine, and the stride was tuned so that ON AVERAGE a step
   covered the ground the body travelled. On average is not at every instant:
   a sinusoidal hip moves the planted foot fastest at mid-stance and not at
   all at the ends, the knee's own fold moved it again, and every joint was a
   damp chasing its target a few frames late. The planted foot skated. The
   dog (city/dogmodel.js) has planted its feet for real since it shipped; this
   is the same law for people, with the parts a person has that a dog doesn't.

   EVERY FOOT PLANTS. At touchdown its world contact is recorded; for the whole
   stance the leg is SOLVED onto that point (closed-form two-bone IK with hip
   roll, in the rig's own segment lengths), so a foot on the floor cannot
   slide whatever the body does — speed up, stop, turn, strafe, step down a
   kerb. A swinging foot arcs from where it lifted to a landing predicted from
   the body's MEASURED velocity (Raibert: half a stance's travel ahead of the
   hip), so the next stance starts under the body and ends behind it.

   THE FOOT ROLLS, IT DOES NOT SLIDE. A real stance is three rockers: the heel
   strikes with the toes up and the foot rolls down about the HEEL; it lies
   flat while the shin passes over it; the heel rises and the foot rolls up
   about the BALL to toe-off. The contact point is the pivot of whichever
   rocker is running, and the ankle is placed from it, so the pivot is the
   thing that stays put. The heel rise is not timed, it is FORCED: when the
   shin leans past what the ankle can dorsiflex (the shoe's own range,
   foot.userData.flex) the heel has to come up, exactly as it does in a body.

   THE NUMBERS ARE A PERSON'S (gait literature, scaled by Froude similarity):
     cadence  walk 1.3 steps/s at 0.5 m/s .. 2.2 at 2.4; run 2.75 at 2.5 m/s ..
              3.9 at 8 m/s (Cavanagh & Kram 1989, Dorn 2012); scaled by
              sqrt(0.92 / leg) for this body's stature (dynamic similarity:
              a child's patter is a short leg's pendulum, not a style)
     duty     walk 0.64 .. 0.58 of the cycle on the ground (double support
              shrinking with speed); run 0.38 .. 0.20 (a sprinter is in the
              air most of the time)
     walk-run the transition at ~2.1-2.7 m/s for an adult (Fr ~0.5)
   …then held to what THIS rig can reach: the stance sweep (the ground a
   planted foot passes under the hip) is capped at a share of the real leg
   (the voxel legs are a stylised 37% of stature), and cadence rises to meet
   the cap rather than let a foot be dragged.

   THE BODY OVER THE FEET. The hips drop exactly as far as the planted legs
   need to reach their feet (the double-support dip of a walk falls out of
   the geometry), a running body is lowest at mid-stance (spring-mass), the
   weight shifts over the stance foot, starts lean in and stops lean back off
   the measured acceleration, a slope leans the body into it and shortens the
   step, a body aiming a rifle walks soft and level (the "Groucho" walk), and
   a turn on the spot is taken in PIVOT STEPS: the planted feet twist on their
   balls until the hip can't, then the worse foot steps round.

   API (character.js animChar is the only caller in the game; tools call the
   same functions):
     CBZ.gait.mix(v, o, out)       pure: cadence/duty/stride for a speed
     CBZ.gait.pre(ch, speed, dt)   measure the root, return the speed the legs
                                   should animate (the MEASURED one)
     CBZ.gait.phaseDelta(ch, speed, dt)  radians of ch.phase this frame
     CBZ.gait.body(ch, out)        bob / lean / shift targets for animChar
     CBZ.gait.post(ch, dt)         plant, swing, solve the legs (after the
                                   leg roots follow the pelvis)
     CBZ.gait.footPitch(ch, i)     the stance/swing foot pitch ankleSolve uses
     CBZ.gait.LEG_LIMITS, legInRange(ch)  the leg's anatomical range
   Rig conventions (entities/character.js): model faces +Z, ll is the leg on
   -X (physical right), rl on +X; negative rotation.x swings a thigh forward,
   knees fold positive; feet pitch + toes down.
============================================================ */
(function () {
  "use strict";
  const W = typeof window !== "undefined" ? window : globalThis;
  const CBZ = W.CBZ;
  if (!CBZ) return;

  const PI = Math.PI, TAU = PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
  const frac = (x) => x - Math.floor(x);
  /* Math.hypot of two, to the last bit (checked against both engines), without what it costs: it takes any number
     of numbers, so each call makes a list of them, and each of them an object. */
  function hypot2(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    const m = a > b ? a : b; if (!(m > 0) || m === Infinity) return m === Infinity || a === b ? m : NaN;
    a /= m; b /= m; return Math.sqrt(a * a + b * b) * m;
  }
  function wrap(a) { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; }
  function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }

  const LIMB_TUCK = 0.02;            // character.js: the knee pivot sits this far above the thigh box end
  const REF_LEG = 0.92;              // the adult leg the literature's numbers are measured on (m)
  // touchdown of each leg in the cycle (fraction of ch.phase / 2pi). These are
  // the legacy sine's own extremes (ll most forward at sin(phase) = -1), so
  // every layer that still reads ch.phase — the arm counter-swing, the
  // shoulder counter-rotation, meleeposes' gait yaw — stays in step with feet.
  const TD = [0.75, 0.25];
  const SIDE = [-1, 1];              // ll on -X, rl on +X
  const LEGS = ["ll", "rl"];
  const TOE_OUT = 0.10;              // each foot's toes turned out from the heading (+yaw turns toes to +X)
  const FAR_OUT = 62, FAR_IN = 52;   // metres from the camera: past FAR_OUT the far body walks the sine legs
  const HIP_YAW = 0.85;              // how far the legs turn under the pelvis toward a sideways travel (~49 deg)

  /* ---- THE LEG'S RANGE (radians, rig channels) -----------------------------
     hip flexion (thigh forward) to ~125 deg, extension ~35 deg past vertical,
     abduction ~45 / adduction ~25, knee 0..150 deg, never backward. The IK
     clamps its own output into this; tools/gait-check.mjs holds every clip
     to it. (The arms' range is character.js's ARM_LIMITS.) */
  const LEG_LIMITS = Object.freeze({ flex: 2.20, ext: 0.62, abd: 0.78, add: 0.44, knee: 2.62, kneeExt: 0.0 });
  function legInRange(ch, eps) {
    const e = eps || 1e-3, bad = [];
    for (let i = 0; i < 2; i++) {
      const leg = ch && ch.parts && ch.parts[i ? "rl" : "ll"];
      if (!leg) continue;
      const k = leg.userData.low ? leg.userData.low.rotation.x : 0;
      const x = leg.rotation.x, z = leg.rotation.z * SIDE[i];   // + = abduction (outward)
      if (x < -LEG_LIMITS.flex - e) bad.push((i ? "rl" : "ll") + " hip over-flexed");
      if (x > LEG_LIMITS.ext + e) bad.push((i ? "rl" : "ll") + " hip over-extended");
      if (z > LEG_LIMITS.abd + e) bad.push((i ? "rl" : "ll") + " hip abduction");
      if (z < -LEG_LIMITS.add - e) bad.push((i ? "rl" : "ll") + " hip adduction");
      if (k > LEG_LIMITS.knee + e) bad.push((i ? "rl" : "ll") + " knee over-flexed");
      if (k < LEG_LIMITS.kneeExt - e) bad.push((i ? "rl" : "ll") + " knee backward");
    }
    return bad.length ? bad : true;
  }

  // hip to ankle, squared, over a knee bent by k
  function hipAnkle2(T, S, k) { return T * T + S * S + 2 * T * S * Math.cos(k); }
  /* ---- THE MIX (pure) --------------------------------------------------------
     v      ground speed, m/s (measured)
     o.L    this rig's hip-to-sole leg, m     o.H  stature, m
     o.crouch 0..1  o.aim 0..1  o.lat 0..1 (share of the motion that is sideways)
     o.back 0..1 (share that is backward)  o.grad slope (rise / run, along travel)
     o.step  the body's stride multiplier (profile gait.step: a woman's shorter stride)
     o.wr0, o.wrK  how much of a run it was a frame ago, and how far it goes from there in this one
     out: { wRun, duty, fc (cycles/s), steps (steps/s), step (m), sweep (m),
            lift, clear (m), hTop, hTD, soft (m under standing height), psiTD, psiLO (rad) } */
  function mix(v, o, out) {
    out = out || {};
    o = o || {};
    const H = o.H > 0.5 ? o.H : 1.82;
    const L = o.L > 0.2 ? o.L : 0.488 * H;
    // the timing (walk or run, cadence) goes by the leg: half way between the one a
    // body this tall has and the shorter one that is drawn
    const Le = 0.5 * (0.53 * H + L);
    const k = Math.sqrt(REF_LEG / Le);                // Froude time scaling
    const vr = Math.abs(v) / k;                        // the same Froude number on the reference leg
    const crouch = clamp01(o.crouch || 0), aim = clamp01(o.aim || 0);
    const lat = clamp01(o.lat || 0), back = clamp01(o.back || 0);
    // a crouch, a raised rifle, sideways and backward all RUN later
    // (...except backward: a backward WALK runs out of leg early, the front
    // foot can only leave off its heel, so a quick backpedal is a short
    // bounding step sooner than a forward walk would break into a run)
    const tr = 2.1 + 0.5 * crouch + 0.6 * aim + 0.5 * lat - 0.4 * back;
    let wRun = sstep(tr, tr + 0.6, vr);
    if (o.wr0 != null && is(o.wr0)) wRun = o.wr0 + (wRun - o.wr0) * o.wrK;         // (a walk turns into a run over a step, not inside a frame of one)
    // natural cadence (steps/s on the reference leg)
    const vw = Math.min(vr, 2.6);
    const fWalk = 0.88 + 0.89 * vw - 0.112 * vw * vw;
    const fRun = 2.45 + 0.09 * vr + 0.012 * vr * vr;
    let steps = lerp(fWalk, fRun, wRun) * k;
    const stepMul = o.step > 0 ? o.step : 1;
    steps /= stepMul;
    // shorter, quicker steps: crouched, aiming, sideways, backward, on a slope
    const grad = Math.abs(o.grad || 0);
    steps *= 1 + 0.16 * crouch + 0.12 * aim + 0.30 * lat + 0.18 * back + 0.55 * Math.min(0.6, grad);
    let duty = lerp(0.68 - 0.05 * Math.min(vr, 2.4), Math.max(0.20, 0.47 - 0.035 * vr), wRun);
    // what THIS leg can sweep under the hip while planted (contact to
    // contact). Sideways the hip abducts/adducts, which reaches far less far
    // than it swings fore and aft: a side-step is a short step.
    /* (2026-11-24) THE WALK PLUNGED. The cap was 1.22 leg lengths at the
       jail's 2 m/s walk: a foot 43 cm ahead of the hip at heel strike and
       60 cm behind it at toe-off, on a leg that is 80 cm hip to ankle. A
       straight leg only spans that with the hip 17 cm lower, so every step
       dropped the body into a 60 degree knee bend on the front leg and
       popped it back up (11 cm at an inmate's 1.4 m/s). A brisk walk on
       this leg sweeps about 1.1 of it, gives up double support before it
       gives up cadence (the walk that is nearly a run), and the trailing
       foot rolls up onto its toe to make the reach (ankleFrom, post). */
    const sMax = L * (lerp(0.99 + 0.11 * sstep(1.4, 2.3, vr) + 0.20 * crouch, 1.00 - 0.08 * crouch, wRun)) * (1 - 0.60 * lat) * (1 - 0.30 * back);
    let fc = steps / 2;
    // (one tread a step; still coming in at his street pace he brakes, he does not patter)
    if (o.tread > 0 && wRun < 0.5) fc = Math.max(fc, Math.min(1.25 + 0.45 * sstep(1.2, 1.6, Math.abs(v)), Math.abs(v) / (2 * o.tread)));
    if (v > 1e-3) {
      let sweep = duty * Math.abs(v) / fc;
      if (sweep > sMax) {
        // a run gives up ground time first (more flight), a walk can't (it
        // would stop being a walk): it steps quicker
        // (a fast walk's double support shrinks to a few percent before the step quickens)
        const dMin = wRun > 0.5 ? 0.20 : Math.min(duty, 0.56);
        duty = Math.max(dMin, sMax * fc / Math.abs(v));
        sweep = duty * Math.abs(v) / fc;
        if (sweep > sMax) { fc = duty * Math.abs(v) / sMax; sweep = sMax; }
      }
      out.sweep = sweep;
    } else out.sweep = 0;
    out.wRun = wRun; out.duty = duty; out.fc = fc; out.steps = fc * 2;
    /* THE RUN IS A BOUNCE, AND ITS SIZE IS NOT A STYLE. The hips used to ride
       a cosine with stance and flight given equal halves: highest a moment
       before the foot came down, so the foot was reached for with a locked
       leg (the hips dropping 4-6 cm onto it at the instant of landing), and
       HIGHER at mid-stance than at touchdown. A runner is a mass on a
       spring: in the air he is a projectile (the rise is g t^2 / 8 for the
       time he is off the ground), he lands at the height he left at with
       the knee already bent, sinks to mid-stance and is thrown back up; the
       sink that matches the flight (same vertical speed at the two ends of
       the stance) is g t_flight t_stance / 2 pi. Both come out of the
       cadence and ground time above: ~4 cm of sink at a 3 m/s jog with 1 cm
       of flight, ~3 cm with 3 cm of flight at a sprint. */
    {
      const tSt = duty / fc, tFl = Math.max(0, 0.5 - duty) / fc;
      const q = wRun * (1 - 0.6 * aim) * (1 - 0.4 * crouch);
      out.runF = q * 9.81 * tFl * tFl / 8;
      out.runA = q * 9.81 * tFl * tSt / TAU;
    }
    out.step = v > 1e-3 ? Math.abs(v) / (fc * 2) : 0;
    const sprint = sstep(4.5, 7.0, vr);
    // swing clearance at the ankle: crisp athletic knee-drive & heel recovery
    // without extreme 125-degree butt-kick folding
    out.lift = L * (lerp(0.06 + 0.025 * clamp01(vr / 2), 0.16 + 0.20 * sprint, wRun) * (1 - 0.35 * crouch) * (1 - 0.3 * aim));
    out.liftPeak = lerp(0.45, 0.38, wRun);           // where in the swing the foot is highest
    // how clear of the floor a walking foot is carried once it is past the other one
    out.clear = L * 0.026 * (o.clear > 0 ? o.clear : 1);
    // the foot's rockers (+ toes down): heel strike / midfoot / forefoot
    const a = clamp01(vr / 1.4), ps = o.toes > 0 ? o.toes : 1;
    out.psiTD = lerp(-0.36 * a * ps, lerp(-0.10, 0.12, sprint), wRun) * (1 - 0.5 * crouch);
    out.psiLO = lerp(0.22 + 0.88 * a * (0.5 + 0.5 * ps), 0.80, wRun);
    /* HOW FAR UNDER STANDING HEIGHT THE HIPS ARE AT FOOT STRIKE, on this leg (o.T, o.S,
       o.ha, o.hb: thigh, shin, ankle over the sole, heel behind it). A runner meets the
       ground bent (15 degrees at a jog, 23 at a sprint). A walker meets it with the leg
       all but straight, out on his heel: how low that brings him is how far ahead it is
       (share: the part of the stance's sweep that is ahead of the hip). hTop: as the
       legs pass each other, over a knee that is 12 degrees bent and a pelvis that hangs. */
    const T = o.T > 0 ? o.T : 0.456 * L, S = o.S > 0 ? o.S : 0.466 * L, ha = o.ha > 0 ? o.ha : 0.078 * L, hb = o.hb > 0 ? o.hb : 0.08 * L;
    const share = lerp(0.39, 0.33, wRun), soft = o.soft || 0;
    const kTD = lerp(0.075 + 0.6 * soft, 0.26 + 0.14 * sprint, wRun);
    const st = -Math.sin(out.psiTD), ct = Math.cos(out.psiTD), heel = out.psiTD < 0;
    const xf = Math.max(0, share * out.sweep - (heel ? hb * (1 - ct) + ha * st : 0.02 * L)), up = heel ? ha * ct + hb * st : ha;
    const hTD = L - (Math.sqrt(Math.max(0.05 * L * L, hipAnkle2(T, S, kTD) - xf * xf)) + up);
    out.hTop = T + S - Math.sqrt(hipAnkle2(T, S, 0.20 + soft)) + 0.0085 * L * a;
    out.hTD = Math.max(out.hTop, Math.min(hTD, 0.085 * L));
    if (o.bounce > 0) { const d = (o.bounce - 1) * (out.hTD - out.hTop); if (d > 0) out.hTD += 0.6 * d; out.hTop -= d > 0 ? Math.min(0.2 * d, 0.5 * out.hTop) : 0.8 * d; }
    out.soft = clamp(hTD, 0.02 * L, 0.075 * L);
    out.runA = Math.min(out.runA, Math.max(0, 0.092 * L - out.soft));   // (mid-stance knee stays under ~50 degrees)
    out.share = share;
    // going BACKWARD the toe lands first (heel up ~17 degrees) and the foot
    // leaves flat off its heel, toes barely up: not the forward roll mirrored
    // (that pitched the toes up 50 degrees on a foot out in front)
    out.psiTDb = 0.30 * a * (1 - 0.5 * crouch);
    out.psiLOb = -0.14 * a;
    out.heelRise = lerp(0.50, 0.30, wRun);            // stance share where a free heel would rise
    out.vr = vr; out.k = k;
    return out;
  }

  /* ---- THIS RIG'S LEG (model units: the rig is authored at 1/humanScale) ---- */
  function geo(ch) {
    let g = ch._gG;
    const ll = ch.parts && ch.parts.ll, rl = ch.parts && ch.parts.rl;
    const foot = ll && ll.userData && ll.userData.foot;
    if (g && g.foot === foot) return g;
    if (!ll || !rl || !foot || !ll.userData.low) return null;
    const P = ch.profile || {};
    const dims = foot.userData.dims || {};
    const T = Math.max(0.1, -ll.userData.low.position.y || ((P.legUp || 0.48) - LIMB_TUCK));
    const S = Math.max(0.1, -foot.position.y);
    const ha = Math.max(0.02, foot.position.y - (dims.sole != null ? dims.sole : -(S + 0.1)));
    const D = dims.D || 0.5;
    const hipY = ch.hipY > 0 ? ch.hipY : 0.95;
    const s = (ch.group && ch.group.userData && ch.group.userData.humanScale) || (ch.model ? ch.model.scale.y : 0.7) || 0.7;
    const met = ch.metric || (ch.group && ch.group.userData && ch.group.userData.characterMetric);
    g = ch._gG = {
      foot, T, S, ha, D,
      hb: 0.27 * D,                 // heel contact behind the ankle (footwear: ankle at -0.20 D, heel at -0.50 D, rounded)
      bf: 0.40 * D,                 // the ball ahead of it
      tf: 0.60 * D,                 // the front edge of the sole the shoe rolls up onto (it is rigid: no toe joint)
      W: dims.W || 0.3,
      hipX: Math.abs(ll.userData._rootX != null ? ll.userData._rootX : ll.position.x) || (P.hipX || 0.23),
      hipY, s,
      Lw: hipY * s,                 // hip -> sole, metres
      Hw: met && met.height > 0.5 ? met.height : 2.6 * s * (P.statureMul || 1),
      dmax: (T + S) * 0.999,
    };
    return g;
  }

  /* ---- PER-RIG STATE -------------------------------------------------------
     A NUMBER THAT IS NOT KNOWN YET IS NaN HERE, NOT null (is(v): it is known). A field
     that has held null is a box for anything, and Chrome's engine then makes a new little
     object for every number put in it: 190 people at a gate were megabytes of those a
     second. And every field stands here from the start, so all bodies' records are of one
     shape. (F.gy0: Infinity, the floor there not asked yet; NaN, asked and none.) */
  const is = (v) => v === v;
  function footRec() {
    return { sw: false, u: 0, ur: 3, dur: 0.3, x: 0, y: 0, z: 0, yaw: 0,
      ax: 0, ay: 0, az: 0, sx: 0, sy: 0, sz: 0, syaw: 0, spsi: 0, tx: 0, ty: 0, tz: 0, tyaw: 0,
      tyOk: false, ex: 0, ey: 0, ez: 0, tyL: NaN, kx: 0, kz: 0, psi: 0, psiW: 0, idle: false, tw: 0, gy: NaN, cl0: NaN, pcl: NaN, over: false,
      cx: 0, cz: 0, cyaw: 0, psL: 0,                         // this frame's contact (a planted foot turned on its ball)
      hx: NaN, hz: NaN, kn: NaN, klo: 0.1, th: NaN, ab: NaN, knAt: -1, turnAt: -1, turnX: NaN, turnZ: NaN, top: NaN, psT: NaN, gy0: Infinity, py0: NaN,
      tsx: 0, tsz: 0, lx: 0, ly: 0, lz: 0, fl: 0, travelX: 0, travelZ: 0, stopped: false, bp: false, tyAsk: false };
  }
  function state(ch) {
    let G = ch._gv;
    if (!G) {
      G = ch._gv = {
        px: NaN, pz: NaN, py: 0, pyaw: 0, vx: 0, vz: 0, v: 0, vf: 0, acc: 0, yawRate: 0, bend: 0,
        tread: false, still: 0, ox: 0, oz: 0, carried: false, grad: 0,
        moving: false, init: false, w: 0, drop: 0, shx: 0, shy: 0, restT: 0,
        jx: 0, jz: 0, jy: 0, jxv: 0, jzv: 0, jyv: 0, jOn: false, acL: 0, acS: 0, vl0: 0, vs0: 0,
        lat: 0, back: 0, aim: 0, aimK: 0, M: mix(0, null, {}),
        clk: NaN, dtB: 0, dtN: 0, cT: 0, hy: 0, hill: 0, gR: 0, gN: 0, load: 0, tl: 0, tlag: 0, tdp: 0, lag: 0, wk: 0, look: 0, pivot: 0,
        ry: NaN, ry0: 0, rv: 0, rf: 0, re: 0, dip: 0, dropV: 0, shxT: 0, skx: NaN, skz: NaN, sinkTo: 0, sunk: 0,
        wg: 0, wx: 0, wy: 0, wz: 0, wt: 0, stair: false, sees: false, slope: false, far: false, adopt: false,
        feet: [footRec(), footRec()],
      };
    }
    return G;
  }

  /* ---- WHAT HE CARRIES, AS HIS WALK FEELS IT ------------------------------------
     ch.loadKg    kilograms on him (0 or unset: nothing worth the name)
     ch.loadSide  +1 in the hand of the arm on +X (la), -1 the other (ra), 0 both or neither
     ch.loadFore  -1 on his back, +1 in his arms in front of him, 0 hanging
     ch.loadLean  rad his trunk leans for it, + ahead;  ch.loadTip  rad to the side, away
                  from it, + his head to -X (entities/carry.js gives all five)
     Shorter, lower, wider steps, the trunk leant against the weight, the other arm held
     out. loadMul: how much slower than his usual pace he goes under it. */
  function loadK(ch) { const kg = ch.loadKg; return kg > 2 ? Math.min(1, (kg - 2) / 38) : 0; }
  function loadMul(ch) { return 1 - 0.38 * loadK(ch); }

  /* ---- HIS BALANCE ---------------------------------------------------------------
     The trunk stands on the hips like a stalk on a spring: setting off it goes ahead of
     him, stopping it comes on over his feet and rocks back, a shoulder caught in passing
     turns it and it swings back. Three small springs (lean, tip, turn; rad), driven by
     the root's own acceleration and by whoever touches him:
       CBZ.gait.jolt(ch, side, fore, turn)   rad/s, in his own frame: + side tips his head
                                             to +X, + fore throws it forward, + turn takes
                                             his chest toward +X
     Nothing is worked out for a body at rest. */
  const SWAY_W = 8.5, SWAY_Z = 0.42;
  function jolt(ch, side, fore, turn) {
    const G = state(ch);
    G.jzv = clamp((G.jzv || 0) - side, -7, 7); G.jxv = clamp((G.jxv || 0) + fore, -7, 7); G.jyv = clamp((G.jyv || 0) + turn, -9, 9);
    G.jOn = true;
  }
  // A DRUNK HAS NO UPRIGHT: his trunk wanders off it, slowly and never twice the same, and his way goes after it
  // (entities/moves.js). -1..1, + his head toward -X; the walk's own `reel`
  // (the numbers this file keeps between its functions, in a record: a `let` up here is a box too)
  const _n = { reelT: 0, clock: 0, sink: 0, nz: 0, nyaw: 0, wallGap: 0, cH: 1, sH: 0 };
  function reelOf(ch) {
    const R = ch.gait && ch.gait.reel; if (!R) return 0;
    _n.reelT = _n.clock + (ch._wsR || 0) * 40; return R * (0.62 * Math.sin(_n.reelT * 1.55) + 0.38 * Math.sin(_n.reelT * 2.63 + 1.3));
  }
  function balance(ch, G, dt) {
    // (a start and a stop as the root did them: a walk's 3 m/s2 is ~7 degrees)
    // (a shoulder turned to slip by somebody: entities/moves.js says how close and which side.
    // Most turn the near one back and their chest to him, many women the near one forward)
    let sp = ch._slip ? -ch._slip * 0.62 * (ch.profile && ch.profile.fem && (ch._wsR || 0) > 0.35 ? -1 : 1) * (1 - G.aimK) * (1 - (ch._cb || 0)) : 0; ch._slip = 0;
    const tc = ch._jos; if (tc && tc.on) sp += tc.twist;       // (round to who it was: entities/jostle.js)
    const rl = ch.gait && ch.gait.reel ? reelOf(ch) * (1 - G.aimK) : 0;
    const sl = Math.abs(G.acL) + Math.abs(G.acS) > 0.35 || sp !== 0 || rl !== 0;
    if (!G.jOn && !sl) return;
    G.jOn = true;
    const W2 = SWAY_W * SWAY_W, D = 2 * SWAY_Z * SWAY_W, n = dt > 0.024 ? 3 : 1, h = Math.min(dt, 0.08) / n;
    const tx = clamp(G.acL * (G.acL > 0 ? 0.045 : 0.036), -0.14, 0.16) + (rl ? 0.05 * ch.gait.reel + 0.10 * Math.sin(_n.reelT * 1.13 + 2) : 0), tz = clamp(-G.acS * 0.022, -0.09, 0.09) + 0.17 * rl;
    if (rl) sp -= 0.22 * rl;
    for (let i = 0; i < n; i++) {
      G.jxv += ((tx - G.jx) * W2 - G.jxv * D) * h; G.jx += G.jxv * h;
      G.jzv += ((tz - G.jz) * W2 - G.jzv * D) * h; G.jz += G.jzv * h;
      G.jyv += ((sp - G.jy) * W2 * 0.8 - G.jyv * (sp ? 1.6 : 1) * D) * h; G.jy += G.jyv * h;
    }
    G.jx = clamp(G.jx, -0.42, 0.5); G.jz = clamp(G.jz, -0.42, 0.42); G.jy = clamp(G.jy, -0.95, 0.95);
    if (!sl && Math.abs(G.jx) + Math.abs(G.jz) + Math.abs(G.jy) < 0.004 && Math.abs(G.jxv) + Math.abs(G.jzv) + Math.abs(G.jyv) < 0.03) { G.jx = G.jz = G.jy = G.jxv = G.jzv = G.jyv = 0; G.jOn = false; }
  }

  /* ---- PRE: what the root actually did -------------------------------------
     Called at the very top of animChar, every frame, whatever pose follows.
     Returns the speed the body's legs should be animated with: the MEASURED
     ground speed (a man held on a wall does not run on the spot), unless the
     root does not move at all and the caller still says it walks (a baked
     crowd clip, a turntable), when the ground runs under him instead. */
  /* THE GAME'S OWN CLOCK, for the time since a body was last animated. Whoever is
     behind the camera walks on and is not animated (city/peds.js), a second or
     three; the frame he came back into view all that ground was divided by one
     frame, he was a man running at thirty metres a second, and his feet were sent
     three metres ahead of him and his legs after them, for a quarter of a second:
     everybody who ran past you. (Sim time, not the wall's: slow motion is no gap.) */
  if (CBZ.onUpdate) CBZ.onUpdate(0.04, function (dt) { if (dt > 0) _n.clock += dt; });
  function pre(ch, speed, dt) {
    const g = ch && ch.group;
    if (!g) return speed;
    const G = state(ch);
    const gone = is(G.clk) && dt > 0 ? _n.clock - G.clk : 0, away = gone > 1.6 * dt + 0.001;
    G.clk = _n.clock;
    if (gone > 0.25) G.cut = true;                       // (nobody saw him for a while: he stands as he stands, and does not get up out of an old squat as you look at him)
    const seen = dt; if (away) dt = gone;                // (every rate below is over the time that passed)
    // back out last frame's shift of the hips (post's weight shift / reach drop)
    if (ch.body && (G.shx || G.shy)) { ch.body.position.x -= G.shx; ch.body.position.y -= G.shy; }
    G.shx = G.shy = 0;
    const x = g.position.x, z = g.position.z, y = g.position.y, yaw = g.rotation.y;
    if (!is(G.px) || !(dt > 0)) {
      G.px = x; G.pz = z; G.py = y; G.pyaw = yaw;
      return speed;
    }
    let dx = x - G.px, dz = z - G.pz;
    const d2 = dx * dx + dz * dz;
    // A grab snap, respawn or network correction can be well under 3 m.
    // Carry both contact histories through the correction instead of turning
    // it into a one-frame sprint. Keep actual elapsed travel on a slow tick.
    const limit = Math.max(0.33, dt * Math.max(13, (speed || 0) * 1.6));
    if (d2 > limit * limit || Math.abs(y - G.py) > 2.5) {
      if (d2 > 9 || Math.abs(y - G.py) > 0.45) {
        G.init = false; dx = dz = 0; G.vx = G.vz = G.bend = 0;
      } else {
        const px = speed > 0.2 ? G.vx * dt : 0, pz = speed > 0.2 ? G.vz * dt : 0;
        for (let i = 0; i < 2; i++) {
          const F = G.feet[i];
          F.x += dx - px; F.z += dz - pz;
          F.sx += dx - px; F.sz += dz - pz;
          F.tx += dx - px; F.tz += dz - pz;
          F.ax += dx - px; F.az += dz - pz;
          F.tyOk = false;
          if (is(F.hx)) { F.hx += dx - px; F.hz += dz - pz; }
        }
        dx = px; dz = pz;
      }
    }
    if (gone > 0.12 && d2 > 0.04) G.init = false;        // (nor is a walk nobody drew: his feet are put down under him where he is now)
    const dyaw = wrap(yaw - G.pyaw);
    G.yawRate = damp(G.yawRate, clamp(dyaw / dt, -9, 9), 14, dt);
    const meas = Math.sqrt(dx * dx + dz * dz) / dt;
    const told = speed > 0.2 ? speed : 0;
    /* WALKED BY A HOLD (systems/verbs.js stamps ch._verbWalk on both bodies a
       standing hold moves: an escort, a march, a man led by the arm). His own
       controller still says "stand" (the player's stick is the struggle, the
       officer's AI is off duty), but the root goes where the hands send it:
       those legs walk the ground covered, they are not carried like a deck. */
    const led = told === 0 && ch._verbWalk != null && Math.abs((CBZ.now || 0) - ch._verbWalk) < 250;
    // A ROOT THAT NEVER MOVES BUT IS TOLD TO WALK: the ground runs under him
    // (several zero-motion frames in a row, so a body animated twice in one
    // frame does not flip into it on the second call)
    if (meas < 1e-5 && told > 0) G.still++; else G.still = 0;
    // In the city, input can stay held against a solid wall indefinitely.
    // Reserve the virtual treadmill for clips, never a blocked live body.
    const live = CBZ.game?.mode === "city" && CBZ.game.state === "playing" && !ch.gaitDir;
    const tread = !live && told > 0 && G.still >= 4;
    if (tread !== G.tread) { G.tread = tread; G.init = false; G.ox = G.oz = 0; }
    let vx, vz;
    if (tread) {
      // the direction a baked clip walks in (local), default straight ahead
      const gd = ch.gaitDir;
      const lx = gd ? gd.x || 0 : 0, lz = gd ? (gd.z == null ? 1 : gd.z) : 1;
      const ll = hypot2(lx, lz) || 1;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      vx = (lx * c + lz * s) / ll * told; vz = (-lx * s + lz * c) / ll * told;
      G.ox += vx * dt; G.oz += vz * dt;
    } else if (meas < 1e-5 && G.v > 0.2 && G.still > 0 && (!live || G.still === 1)) {
      vx = G.vx; vz = G.vz;                     // a duplicate call this frame: nothing new
    } else {
      vx = dx / dt; vz = dz / dt;
    }
    // CARRIED: told to stand, yet the root moves (a deck, a lift, a mount, a
    // shove): the planted feet ride with it instead of being left behind
    // (the rig is told of a start two or three frames after the root has begun it:
    // that is a man setting off, not a man on a deck, and his feet were dragged
    // along with him for those frames, at every start)
    G.cT = !tread && told === 0 && !led && meas > 0.35 ? (G.cT || 0) + dt : 0;
    G.carried = G.cT > 0 && (G.carried || G.cT > 0.075 || meas > 1.5);
    if (G.carried) {
      for (let i = 0; i < 2; i++) {
        const F = G.feet[i];
        F.x += dx; F.z += dz; F.y += y - G.py;
        F.sx += dx; F.sz += dz; F.sy += y - G.py;
      }
      vx = vz = 0;
    }
    if (away) dt = seen;
    G.dtB = dt;
    const k = away ? 1 : 1 - Math.exp(-22 * dt);
    // Estimate path curvature from travel, independent of camera yaw.
    // A strafe with the camera rotating still travels along a straight line.
    const bend = !away && G.v > 0.45 && vx*vx + vz*vz > 0.20 ?
      Math.atan2(vx*G.vz - vz*G.vx, vx*G.vx + vz*G.vz) * k / dt : 0;
    G.bend = damp(G.bend, clamp(bend, -9, 9), 18, dt);
    G.vx += (vx - G.vx) * k; G.vz += (vz - G.vz) * k;
    const v = hypot2(G.vx, G.vz);
    // the share of the motion that is forward / sideways / backward (body frame)
    /* THE HIPS TURN TOWARD THE TRAVEL. Nobody side-shuffles at a walk: a man
       moving sideways while he faces (a rifle on a target) turns his pelvis
       and legs toward where he is going and keeps his shoulders where he
       looks. The legs carry that yaw (outermost, about the vertical at the
       hip); what is left sideways in the hips' own frame is a diagonal step
       the hip can actually make. A backward diagonal turns them the other
       way (it becomes a backpedal). */
    let hyT = 0;
    if (v > 0.15) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const f = (G.vx * s + G.vz * c) / v, r = (G.vx * c - G.vz * s) / v;
      const rel = Math.atan2(r, f);
      let relH = rel;
      if (relH > PI / 2) relH -= PI; else if (relH < -PI / 2) relH += PI;
      hyT = clamp(relH * 0.78, -HIP_YAW, HIP_YAW) * sstep(0.2, 0.7, v);
      G.hy = damp(G.hy || 0, hyT, 6, dt);
      const rh = rel - G.hy;
      G.lat = damp(G.lat, Math.abs(Math.sin(rh)), 8, dt);
      G.back = damp(G.back, Math.max(0, -Math.cos(rh)), 8, dt);
    } else {
      G.hy = damp(G.hy || 0, 0, 3, dt);
      G.lat = damp(G.lat, 0, 4, dt); G.back = damp(G.back, 0, 4, dt);
    }
    // acceleration along the facing (starts lean in, stops lean back)
    const vfNow = G.vx * Math.sin(yaw) + G.vz * Math.cos(yaw);
    G.acc = damp(G.acc, away ? 0 : clamp((vfNow - G.vf) / dt, -12, 12), 6, dt);
    G.vf = vfNow;
    // (...and as quick as his trunk feels it, in his own frame)
    const vs = G.vx * Math.cos(yaw) - G.vz * Math.sin(yaw), ka = away ? 1 : 1 - Math.exp(-13 * dt);
    G.acL += ((away || G.carried ? 0 : clamp((vfNow - G.vl0) / dt, -14, 14)) - G.acL) * ka; G.acS += ((away || G.carried ? 0 : clamp((vs - G.vs0) / dt, -14, 14)) - G.acS) * ka;
    G.vl0 = vfNow; G.vs0 = vs;
    balance(ch, G, dt);
    // the slope under the travel, from the root's own rise
    const run = Math.sqrt(d2);
    if (run > 0.004 && !tread) G.grad = damp(G.grad, clamp((y - G.py) / run, -0.8, 0.8), 5, dt);
    else G.grad = damp(G.grad, 0, 1.5, dt);
    // a stair under him: the mean of the last stride (a tread comes in one frame, so
    // no frame's own slope knows it). One tread a step: mix is told how long a step is
    if (tread) G.stair = false;
    else if (run > 1e-4) {
      const kk = Math.exp(-run / 0.70); G.gR = (G.gR || 0) * kk + y - G.py; G.gN = (G.gN || 0) * kk + run;
      const gr = Math.abs(G.gR) / Math.max(G.gN, 0.45);
      G.stair = G.sees || !G.slope && (G.stair ? gr > 0.22 : gr > 0.36);
    }
    // (the hill his body leans to: a stair's is the mean of its treads)
    G.hill = damp(G.hill || 0, G.stair ? clamp(G.gR / Math.max(G.gN, 0.45), -0.7, 0.7) : G.grad, 5, dt);
    G.px = x; G.pz = z; G.py = y; G.pyaw = yaw;
    G.v = v;
    // a rifle at the shoulder (actorweapons' ready pose stamps ch._aimHold)
    if (ch._aimHold > 0) { ch._aimHold -= dt; G.aim = 1; } else G.aim = ch.aimingPose ? 1 : 0;
    G.aimK = damp(G.aimK, G.aim, 6, dt);
    const eff = tread ? told : v;
    const gg = geo(ch), mo = _mo;
    mo.L = gg ? gg.Lw : 0; mo.H = gg ? gg.Hw : 0; mo.crouch = ch._cb || 0; mo.aim = G.aimK;
    mo.lat = G.lat; mo.back = G.back; mo.grad = G.grad;
    if (gg) { mo.T = gg.T * gg.s; mo.S = gg.S * gg.s; mo.ha = gg.ha * gg.s; mo.hb = gg.hb * gg.s; }
    const st = ch.gait || WALK0, ld = G.load = loadK(ch);
    mo.step = (st.step || 1) * (1 - 0.24 * ld); mo.toes = st.toes || 0; mo.soft = (st.soft || 0) + (st.stanceKnee || 0) * 0.5 + 0.08 * ld + 0.3 * clamp(-G.hill - 0.04, 0, 0.5); mo.clear = st.clear || 0; mo.bounce = (st.bounce || 1) * (1 - 0.3 * ld);
    // (as long as this stair's treads are, once he has set a foot on two of them; and a
    // little quicker while his feet are behind him, slower while they are ahead)
    if (!G.stair) G.tl = 0;
    mo.tread = G.stair ? (G.tl || 0.30) * clamp(1 + (G.tlag || 0) * 0.9, 0.70, 1.12) : 0;
    mo.wr0 = G.moving && !away ? G.M.wRun : NaN; mo.wrK = 1 - Math.exp(-11 * dt);
    G.M = mix(eff, mo, G.M);
    // STARTING: the first step is taken by the foot that is further behind,
    // at once (the phase is set so that leg is at the start of its swing)
    const movingNow = eff > 0.2;
    if (movingNow && !G.moving && G.init && ch.phase != null) {
      const F0 = G.feet[0], F1 = G.feet[1];
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const vxn = v > 0.05 ? G.vx / v : fx, vzn = v > 0.05 ? G.vz / v : fz;
      const b0 = (F0.x - x) * vxn + (F0.z - z) * vzn, b1 = (F1.x - x) * vxn + (F1.z - z) * vzn;
      const lead = b0 < b1 ? 0 : 1;                       // the foot further back lifts first
      if (!F0.sw && !F1.sw) ch.phase = (TD[lead] + G.M.duty + 0.001) * TAU;
      else {
        /* SETTING OFF WITH A FOOT IN THE AIR (he turned round, he was shoved, he
           had just stopped): the clock starts from that foot. It was left where it
           stood, so the foot in the air came down and was told it had been stood
           on for half a second (heel up, knee folded, in one frame), and the other
           one lifted "at two thirds of its swing", fifteen centimetres further on. */
        const i = F0.sw ? 0 : 1, F = i ? F1 : F0;
        ch.phase = (TD[i] + G.M.duty + (1 - G.M.duty) * Math.min(0.98, F.u)) * TAU;
        if (F.idle) { F.idle = false; F.stopped = false; F.cl0 = G.M.duty; F.pcl = NaN; F.hx = NaN; }
      }
    }
    if (movingNow && ch._ws === undefined) know(ch);
    G.moving = movingNow;
    return tread ? told : v;
  }

  // radians of ch.phase for this frame: PI per step, at the mix's cadence
  function phaseDelta(ch, speed, dt) {
    const G = ch && ch._gv;
    if (!G) return mixPhaseFallback(speed, dt);
    if (!G.moving) return 0;
    return G.M.fc * TAU * dt * catchUp(G);
  }
  /* HIS FEET KEEP UP WITH HIM. A foot put down while he was slow is behind him sooner than
     the clock has it when he speeds up (the second step of every start, the one out of
     every turn): he hung on it with his hips going down. He steps quicker until his feet
     are under him again (post: G.lag, shares of a stance the planted foot is behind). */
  function catchUp(G) { return clamp(1 + 1.2 * (G.lag || 0), 0.88, 1.8); }
  function mixPhaseFallback(speed, dt) {
    if (!(speed > 0.2)) return 0;
    const M = mix(speed, null, _mf);
    return M.fc * TAU * dt;
  }
  const _mf = {}, _mo = {};

  /* ---- BODY TARGETS for animChar's locomotion branch ------------------------
     Returns model-unit offsets/angles: bob (the hips' vertical), lean (pitch),
     roll, and the gait clock fraction. animChar damps toward them. */
  function body(ch, out) {
    out = out || {};
    const G = ch._gv, g = geo(ch);
    out.bob = 0; out.lean = 0; out.roll = 0; out.yaw = 0; out.aim = 0; out.c = 0; out.run = 0; out.w = 0; out.pace = 0; out.walk = 0; out.on = 0; out.look = 0; out.jx = 0; out.jz = 0; out.jy = 0; out.tip = 0;
    if (!G || !g) return out;
    const M = G.M, c = frac((ch.phase || 0) / TAU);
    out.c = c;
    const s = g.s;
    // (walk: how much of a walk this is, for the parts of the body that go with one; pace: how brisk)
    out.run = M.wRun; out.w = G.moving ? M.fc * TAU : 0; out.pace = clamp01(M.vr / 1.4);
    G.wk = damp(G.wk || 0, G.moving ? 1 : 0, G.moving ? 9 : 6, G.dtB || 0);
    out.on = G.wk;
    out.walk = G.wk * (1 - M.wRun) * (1 - 0.7 * G.lat) * (1 - 0.6 * G.aimK);
    if (G.wk > 0.002) {
      const x = frac((c - TD[1]) * 2);                        // through the half cycle that starts at a touchdown
      // a walk is a pendulum stood on its end: the hips go up over the leg he stands on
      // and are lowest as the next heel strikes, in one smooth wave
      const q = TAU * (x - 0.06);
      let y = -(M.hTop + (M.hTD - M.hTop) * (0.5 + 0.5 * Math.cos(q + 0.27 * Math.sin(q))) * (G.stair ? 0.4 : 1) * (1 - 0.7 * (ch._cb || 0)));
      if (M.wRun > 0) {
        // a run sinks into each stance and flies between them (mix: runA / runF)
        let r = -M.soft;
        if (M.duty < 0.5) {
          const d2 = 2 * M.duty;
          if (x < d2) r -= M.runA * Math.sin(PI * x / d2);
          else { const u = (x - d2) / (1 - d2); r += M.runF * 4 * u * (1 - u); }
        }
        y = lerp(y, r, M.wRun);
      }
      out.bob = y * G.wk / s;
    }
    // a raised rifle walks soft: the hips ride lower, the knees take the bumps
    out.bob -= 0.025 * G.aimK * (G.moving ? 1 : 0.5) / s;
    // lean: into the run, into a start, back off a stop, into a hill; a body
    // going backward leans the other way
    const fwd = 1 - 2 * G.back;
    // (the start's and the stop's own: jx, his balance, which the caller adds as it is)
    // (up a hill or a stair he leans into it; down a hill back; down a stair he stays over his feet and looks at them)
    const hill = G.hill || 0, onStair = G.stair && G.moving;
    out.lean = hill * (!G.moving ? 0.15 : onStair ? hill < 0 ? -0.05 : 0.42 : hill < 0 ? 0.32 : 0.56) * fwd;
    out.look = damp(G.look || 0, G.moving ? (hill < 0 ? -hill * (onStair ? 0.55 : 0.35) : hill * 0.2) : 0, 5, G.dtB || 0); G.look = out.look;
    out.jx = G.jx; out.jz = G.jz; out.jy = G.jy;
    out.lean += ch.loadLean || 0; out.tip = ch.loadTip || 0;
    out.aim = G.aimK;
    // sideways travel rolls the body into the side it is going (a strafe)
    if (G.moving && G.lat > 0.2) {
      const yaw = ch.group.rotation.y;
      const r = (G.vx * Math.cos(yaw) - G.vz * Math.sin(yaw));
      out.roll = clamp(-r * 0.025, -0.08, 0.08);
    }
    return out;
  }

  /* ---- FOOT GEOMETRY ---------------------------------------------------------
     The ankle from a contact. (px, py, pz): the sole point under the ankle when
     the foot lies flat; yaw: the foot's heading; psi: its pitch (+ toes down).
     Toes up rolls about the heel, toes down about the FRONT EDGE of the
     sole (g.tf). The shoe is one rigid piece: pitched about the ball, as it
     was, the 7 cm of sole ahead of the ball went 4 cm under the floor at
     toe-off, and the pivot being that far back cost the trailing leg 5 cm
     of reach, which the hips paid for. World metres. */
  const _ank = { x: 0, y: 0, z: 0 };
  function ankleFrom(g, px, py, pz, yaw, psi, out) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const s = g.s, ha = g.ha * s;
    const c = Math.cos(psi), sn = Math.sin(psi);
    let up, fw, ox;
    if (psi < 0) { const hb = g.hb * s; ox = -hb; up = ha * c - hb * sn; fw = ha * sn + hb * c; }
    else { const tf = g.tf * s; ox = tf; up = ha * c + tf * sn; fw = ha * sn - tf * c; }
    out.x = px + fx * (ox + fw); out.z = pz + fz * (ox + fw); out.y = py + up;
    return out;
  }

  /* SAND AND SNOW GIVE. The floor a foot is asked down to is the ground less what he goes into it where he is (city/groundgrip.js
     sink: a finger's breadth on a packed dune, five or six on a fresh slip face and in powder): the shoe is cut by the ground, the
     hips come down with it, and the print lies round it. One number a body, asked every half metre he goes and eased. */
  function sinkOf(ch, G, dt) {
    const p = ch.group.position, R = CBZ.ground, g = CBZ.game; if (!R || !R.sink || !g || g.mode !== "city" || G.tread || ch === learner) return (G.sunk = 0);      // (the walks lent out are learnt on firm ground)
    if (!(abs2(p.x - G.skx, p.z - G.skz) < 0.25)) { G.skx = p.x; G.skz = p.z; G.sinkTo = R.sink(p.x, p.z, p.y); }
    return (G.sunk = damp(G.sunk || 0, G.sinkTo || 0, 9, dt));
  }
  function abs2(a, b) { return a * a + b * b; }
  function groundY(x, z, fromY) {
    const M = CBZ.moves;
    if (M && M.ground) { const y = M.ground(x, z, fromY); if (y != null) return y - _n.sink; }
    return null;
  }

  /* ---- THE LEG IK (closed form, model units) ---------------------------------
     t: the ankle relative to the hip root, in the model frame (the legs'
     parent). The thigh hangs along -Y; leg.rotation = (theta, 0, phi) in Euler
     XYZ (Rx(theta) Rz(phi)), the knee folds k about the thigh's own X. */
  const _ik = { th: 0, ph: 0, k: 0, reach: 0 };
  function legIK(tx, ty, tz, T, S, out) {
    let d = Math.sqrt(tx * tx + ty * ty + tz * tz);
    const dmax = (T + S) * 0.9995, dmin = Math.abs(T - S) + 0.08;
    out.reach = 0;
    if (d > dmax) { const f = dmax / d; out.reach = d - dmax; tx *= f; ty *= f; tz *= f; d = dmax; }
    else if (d < dmin) { const f = dmin / Math.max(d, 1e-6); tx *= f; ty *= f; tz *= f; d = dmin; }
    const ck = clamp((d * d - T * T - S * S) / (2 * T * S), -1, 1);
    let k = Math.acos(ck);
    const a = T + S * Math.cos(k), b = S * Math.sin(k);
    const sp = clamp(tx / Math.max(a, 1e-6), -0.92, 0.92);
    const ph = Math.asin(sp), c = a * Math.cos(ph);
    const th = wrap(Math.atan2(tz, ty) - Math.atan2(-b, -c));
    out.th = th; out.ph = ph; out.k = k;
    return out;
  }

  // world -> model (the legs' parent), metres in, model units out
  function toModel(ch, G, wx, wy, wz, out) {
    const g = ch.group, m = ch.model, s = geo(ch).s;
    const yaw = g.rotation.y, c = Math.cos(yaw), sn = Math.sin(yaw);
    const dx = wx - (g.position.x + G.ox), dz = wz - (g.position.z + G.oz), dy = wy - g.position.y;
    const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
    out.x = (lx - (m ? m.position.x : 0)) / s;
    out.y = (dy - (m ? m.position.y : 0)) / s;
    out.z = (lz - (m ? m.position.z : 0)) / s;
    return out;
  }
  // foot F's ankle -> model. (The record goes in and not its three numbers: a number handed from one function to another is a box too)
  function ankleModel(ch, G, F, out) { return toModel(ch, G, F.ax, F.ay, F.az, out); }
  // model -> world (metres)
  function toWorld(ch, G, mx, my, mz, out) {
    const g = ch.group, m = ch.model, s = geo(ch).s;
    const yaw = g.rotation.y, c = Math.cos(yaw), sn = Math.sin(yaw);
    const lx = mx * s + (m ? m.position.x : 0), ly = my * s + (m ? m.position.y : 0), lz = mz * s + (m ? m.position.z : 0);
    out.x = g.position.x + G.ox + lx * c + lz * sn;
    out.y = g.position.y + ly;
    out.z = g.position.z + G.oz - lx * sn + lz * c;
    return out;
  }

  // where a foot belongs at rest / under a stride, body frame (metres)
  function neutralLat(ch, G, g) {
    const base = g.hipX * g.s;
    const stZ = ch.stanceZ || 0;                       // + narrows (a woman's walk), - widens (a toddler's)
    const moving = G.moving ? 1 : 0;
    // (a walker's ankles pass 12 cm apart, middle to middle; a heavy or an unsure one's further)
    const k = lerp(0.98, 0.66 + 0.10 * G.M.wRun + 0.45 * G.lat + (ch.gait && ch.gait.wide || 0) + 0.18 * (G.load || 0), moving) + 0.22 * (ch._cb || 0) + 0.10 * G.aimK + 0.9 * Math.min(0.35, Math.abs(G.grad));
    return Math.max(0.055, base * k - stZ * g.Lw * 0.55);
  }
  const _p = { x: 0, y: 0, z: 0 }, _q = { x: 0, y: 0, z: 0 };

  /* ---- WHERE A STANDING FOOT BELONGS (body frame, metres) --------------------
     Under the hip, a touch of toe-out. In a FIGHTING STANCE (ch._gSt, written
     by entities/meleeposes.js: the sign of the lead side, 0 = none) the lead
     foot is a foot's length forward and the rear one back and out, turned
     out, heel light. They are the same spots meleeposes holds the feet at
     when it solves the legs itself (a kick, a footwork step), so handing the
     legs between the two moves nothing. Because they are ordinary rest
     spots, squaring up, standing down and turning to face a man are all
     taken in steps by the rest logic in post, never slid. */
  const _rs = { lat: 0, fore: 0, toe: 0 };
  const _bs = { x: 0, z: 0 };
  function restSpot(ch, G, g, i) {
    const st = G.moving ? 0 : (ch._gSt || 0);
    if (st) {
      const lead = SIDE[i] === st;
      const low = ch.fightLow || 0;                      // (the wide, low base: meleeposes.js stance)
      _rs.lat = SIDE[i] * (g.hipX + (lead ? 0.03 + 0.07 * low : 0.10 + 0.09 * low)) * g.s;
      _rs.fore = (lead ? 0.30 + 0.08 * low : -0.30 - 0.10 * low) * g.s;
      _rs.toe = SIDE[i] * (lead ? 0.12 : 0.50);
    } else {
      _rs.lat = SIDE[i] * neutralLat(ch, G, g); _rs.fore = 0; _rs.toe = SIDE[i] * (TOE_OUT + (ch.gait && ch.gait.toe || 0));
      // WAITING, HIS WEIGHT ON ONE LEG (ch._wtS: which; entities/poses.js): that foot
      // is in under him, the other a little in front and turned out
      const S = G.moving ? 0 : ch._wtS || 0;
      if (S) {
        const o = SIDE[i] * (ch._wtO || 0) * g.s, K = ch._wornKit && ch._wornKit.geometry.userData.round ? 0.3 : ch._skirtMesh && ch._skirtMesh.visible || ch._wornKit && (ch._wornKit.geometry.userData.low || ch._wornKit.userData.own) ? 0.65 : 1;      // (in a skirt: as far as the skirt goes)
        if (SIDE[i] === S) { _rs.lat = _rs.lat * 0.86 + o; _rs.fore = -0.02 * g.s; }
        else { _rs.lat = _rs.lat * 1.06 + o; _rs.fore = 0.17 * K * g.s; _rs.toe = SIDE[i] * 0.36; }
      }
    }
    return _rs;
  }

  function plantInit(ch, G, g) {
    const grp = ch.group, yaw = grp.rotation.y + (G.hy || 0);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // meleeposes was solving the legs: its feet (group frame, rig units;
    // [+X leg x, z, -X leg x, z]) are where they are planted, not the rest spots
    const mf = ch._mOwn && ch._mFt ? ch._mFt : null;
    /* STANDING UP OFF THE FLOOR (entities/meleeposes.js sets ch._gFeetNow for
       the last beat of a get-up): the feet are planted where the get-up has
       them, one forward and one back, read off the drawn legs. They used to
       be planted side by side under him while the keyed pose faded out, so
       both feet slid ~15 cm together along the floor as he straightened. Now
       he stands up over the feet he rose on and steps them in. */
    const drawn = ch._gFeetNow && W.THREE && ch.parts.ll.userData.foot && ch.parts.rl.userData.foot;
    if (drawn) grp.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const F = G.feet[i], R = restSpot(ch, G, g, i);
      const lat = mf ? mf[i ? 0 : 2] * g.s : R.lat, fore = mf ? mf[i ? 1 : 3] * g.s : R.fore;
      F.x = grp.position.x + G.ox + lat * c + fore * s;
      F.z = grp.position.z + G.oz - lat * s + fore * c;
      if (drawn) {
        const e = (i ? ch.parts.rl : ch.parts.ll).userData.foot.matrixWorld.elements;
        // (only a foot that is near the body and near the floor: a pose that
        // has it somewhere else is not a foot to stand on)
        if (hypot2(e[12] - grp.position.x, e[14] - grp.position.z) < 0.7 * g.Lw && e[13] - grp.position.y < 0.35 * g.Lw) { F.x = e[12]; F.z = e[14]; }
      }
      if (!G.tread && CBZ.bodyParts && CBZ.bodyParts.near(ch) && CBZ.bodyParts.footSpot(ch, F.x, grp.position.y, F.z, yaw + R.toe, _bs)) { F.x = _bs.x; F.z = _bs.z; }
      const gy = G.tread ? null : groundY(F.x, F.z, grp.position.y + 0.6);
      F.y = gy != null && Math.abs(gy - grp.position.y) < 0.6 ? gy : grp.position.y;
      F.yaw = yaw + (G.hy || 0) + R.toe;                // a touch of toe-out
      F.sw = false; F.u = 0; F.psi = 0; F.idle = false; F.over = false;
      ankleFrom(g, F.x, F.y, F.z, F.yaw, 0, _ank);
      F.ax = _ank.x; F.ay = _ank.y; F.az = _ank.z;
    }
    G.init = true; G.restT = 0;
    if (G.moving && !mf && !drawn) strideInit(ch, G, g);
  }

  /* IN MID-STRIDE (he comes into view walking, or his walk is his own again after a lent
     one): his feet are where that moment of the stride has them, one on the ground under
     or behind him and the other on its way, not side by side under a walking man. */
  function strideInit(ch, G, g) {
    const M = G.M, v = hypot2(G.vx, G.vz);
    if (!(v > 0.25) || !(M.fc > 0.1) || G.lat > 0.4 || G.back > 0.4) return;
    const hx = G.vx / v, hz = G.vz / v, c = frac((ch.phase || 0) / TAU), y0 = ch.group.position.y;
    for (let i = 0; i < 2; i++) {
      const F = G.feet[i], cl = frac(c - TD[i]), DU = M.duty, air = cl >= DU, u = air ? (cl - DU) / (1 - DU) : 0;
      const d = air ? (M.share - 1) * M.sweep - v * u * (1 - DU) / M.fc : (M.share - cl / DU) * M.sweep;
      F.x += hx * d; F.z += hz * d; F.pcl = cl;
      const gy = G.tread ? null : groundY(F.x, F.z, y0 + 0.6);
      F.y = gy != null && Math.abs(gy - y0) < 0.6 ? gy : y0;
      const psi = air ? lerp(0.85 * Math.min(1, M.psiLO), M.psiLO, M.wRun) : stancePsi(M, cl / DU, 1);
      ankleFrom(g, F.x, F.y, F.z, F.yaw, psi, _ank); F.ax = _ank.x; F.ay = _ank.y; F.az = _ank.z; F.psi = psi;
      if (air) { F.kn = lerp(0.6, KR[0], M.wRun); liftFoot(F, (1 - DU) / M.fc, psi); F.cl0 = DU; F.u = u; F.kn = NaN; }
    }
  }

  function liftFoot(F, dur, psi) {
    F.sw = true; F.u = 0; F.dur = Math.max(0.12, dur); F.klo = F.kn || 0.1;
    F.sx = F.ax; F.sy = F.ay; F.sz = F.az; F.syaw = F.yaw; F.spsi = psi;
    F.hx = NaN; F.stopped = false;
    F.tyOk = false; F.gy = NaN; F.gy0 = Infinity; F.over = false; F.bp = false; F.top = NaN; F.tsx = 0; F.tsz = 0; F.tyAsk = false;
    F.ex = F.ey = F.ez = 0; F.tyL = NaN;
  }

  /* HE SEES THE STAIR. It was a stair to him once he had climbed two treads of it:
     the first two were taken as a man trips up them. Asked once a step, when a foot
     leaves the ground: two treads, one behind the other, in the metre ahead. */
  function seesStair(ch, G) {
    const v = hypot2(G.vx, G.vz), g = ch.group; if (v < 0.25 || G.back > 0.5 || G.M.wRun > 0.4 || G.tread) return false;
    const hx = G.vx / v, hz = G.vz / v, y0 = g.position.y; let last = null, n = 0, way = 0, flat = 0, lo = 9, hi = -9; G.slope = false;
    for (let d = 0.10; d < 1.0; d += 0.11) {
      const q = groundY(g.position.x + hx * d, g.position.z + hz * d, (last != null ? last : y0) + 0.6); if (q == null) return false;
      if (last != null) { const s = q - last; if (Math.abs(s) > 0.30) return false; if (s < lo) lo = s; if (s > hi) hi = s; if (Math.abs(s) < 0.02) flat++; if (Math.abs(s) > 0.07) { if (way && (s > 0) !== (way > 0)) return false; way = s; n++; } }
      last = q;
    }
    // (a stair lies level between its rises; a hillside goes on rising)
    G.slope = !flat && lo * hi > 0 && hi - lo < 0.045;
    return n >= 2 && flat > 0;
  }
  // the landing: contact under the predicted hip, half a stance ahead of it
  function swingTarget(ch, G, g, i, F, tRem) {
    const grp = ch.group, M = G.M;
    const yaw0 = grp.rotation.y;
    const yawP = yaw0 + clamp(G.yawRate, -4, 4) * Math.min(tRem, 0.5) + (G.hy || 0);
    const c = Math.cos(yawP), s = Math.sin(yawP);
    // a foot stepping at rest goes to its rest spot (a stance's is fore or aft)
    const R = restSpot(ch, G, g, i);
    const lat = R.lat, fore = R.fore, toe = R.toe;
    let ahead = 0, vx = 0, vz = 0;
    if (G.moving && !F.idle) {
      const tSt = M.duty / M.fc;                        // the stance this foot is about to start
      vx = G.vx; vz = G.vz;
      // a little short of half: the trailing foot reaches further (it rolls
      // up onto its ball) than a stiff-ankled heel strike can in front
      // (0.42 put a walking heel 43 cm out in front of the hip, further than
      // the straight front leg reaches without the hips coming down for it)
      // (...and a run's symmetric 0.5 put a sprinter's foot 43 cm out in
      // front of him, braking on a locked leg: a runner lands a third of the
      // sweep ahead of his hips and leaves the rest behind. Backward the
      // toe-first landing reaches well and the foot in front does not, so
      // more of the sweep is behind the hips at the start.)
      ahead = lerp(M.share || 0.36, 0.56, G.back) * tSt;
    }
    // the predicted root, plus the Raibert lead along the velocity
    // (braking, he is slower by the time it lands and gets less far until then)
    let go = G.moving ? tRem : 0;
    if (G.acc < -0.4 && G.moving && G.back < 0.5) {
      const v0 = Math.max(0.05, hypot2(G.vx, G.vz)), a = Math.min(8, -G.acc), t = Math.min(tRem, v0 / a);
      go = t - 0.5 * a * t * t / v0; ahead *= clamp01(1 - a * tRem / v0);
    }
    // Integrate the tangent to touchdown as a circular arc. The smoothed
    // velocity trails the turn by (1-k)/k samples. Compensate that delay,
    // then lead along the tangent at landing instead of across the bend.
    let dx = G.vx * go, dz = G.vz * go;
    if (G.moving && Math.abs(G.bend) > 0.25) {
      const arc = clamp(G.bend * go, -2.4, 2.4), a = 0.5 * arc;
      const lag = G.bend * 0.043;
      const scale = go * (a ? Math.sin(a) / a : 1);
      const ca = Math.cos(a+lag), sa = Math.sin(a+lag);
      dx = (G.vx * ca + G.vz * sa) * scale;
      dz = (G.vz * ca - G.vx * sa) * scale;
      const cb = Math.cos(arc+lag), sb = Math.sin(arc+lag);
      vx = G.vx * cb + G.vz * sb; vz = G.vz * cb - G.vx * sb;
    }
    F.travelX = dx; F.travelZ = dz;
    let rx = grp.position.x + G.ox + dx + vx * ahead;
    let rz = grp.position.z + G.oz + dz + vz * ahead;
    // sideways travel is less of a lead (a side-step does not reach as far)
    if (G.moving && G.lat > 0.05) {
      const lr = (vx * c - vz * s) * ahead;               // lateral share of the lead
      rx -= lr * 0.35 * c; rz += lr * 0.35 * s;
    }
    let tx = rx + lat * c + fore * s, tz = rz - lat * s + fore * c;
    /* A FOOT ON ITS WAY DOWN COMES DOWN WHERE IT WAS GOING. The landing is worked
       out from the speed of the moment, so a man who brakes had it run back from
       in front of him: his foot flew backwards in the air, and in the frame he
       stood still it was thrown the last twelve centimetres to under his hips.
       Past the middle of the swing the spot may still move on, not back (as far
       as he can stand on it: a foot's length in front of him), and a man who has
       stopped puts it down there and brings the other one up to it. */
    if (F.u > 0.5 && is(F.hx) && !F.bp && (!F.idle || F.stopped)) {
      if (F.idle) { tx = F.hx; tz = F.hz; }
      else {
        const vl = hypot2(G.vx, G.vz), hx = vl > 0.25 ? G.vx / vl : s, hz = vl > 0.25 ? G.vz / vl : c;
        const back = (F.hx - tx) * hx + (F.hz - tz) * hz, lead = (tx - grp.position.x - G.ox - G.vx * go) * hx + (tz - grp.position.z - G.oz - G.vz * go) * hz;
        const k = Math.min(back, 0.15 * g.Lw - lead);
        if (k > 0) { tx += hx * k; tz += hz * k; }
      }
    }
    // (and it does not jump: whoever is nudged as his foot comes down puts it down there)
    if (F.u > 0.5 && is(F.hx) && !F.bp && G.dtN > 0) {
      const ex = tx - F.hx, ez = tz - F.hz, d = hypot2(ex, ez), m = (0.6 + 9 * (1 - F.u)) * G.dtN;
      if (d > m && d < 0.6) { tx = F.hx + ex * m / d; tz = F.hz + ez * m / d; }
    }
    F.hx = tx; F.hz = tz;
    // NO CROSSOVER: the swing foot lands on its own side of the planted one
    const O = G.feet[1 - i];
    const minSep = Math.max(0.06, g.W * g.s * 0.55);
    const olx = (O.x - (grp.position.x + G.ox)) * c - (O.z - (grp.position.z + G.oz)) * s;
    const tlx = (tx - (grp.position.x + G.ox)) * c - (tz - (grp.position.z + G.oz)) * s;
    // (turning over the foot he stands on it is past him the wrong way: he steps round it, not out to beyond it)
    const most = 0.16 * g.Lw * (1 - 0.75 * sstep(1.2, 3.2, Math.abs(G.yawRate)));
    if (SIDE[i] > 0 && tlx < olx + minSep) { const d = Math.min(most, olx + minSep - tlx); tx += d * c; tz -= d * s; }
    if (SIDE[i] < 0 && tlx > olx - minSep) { const d = Math.min(most, tlx - (olx - minSep)); tx -= d * c; tz += d * s; }
    /* NOT IN A MAN. The landing is tested against the drawn parts of whoever
       is near (systems/humancontact.js CBZ.bodyParts: a lying man's arm, a
       standing man's foot) and moved to the nearest floor where the sole is
       in nobody; the stride comes out shorter, longer or wider by that. */
    const BP = G.tread ? null : CBZ.bodyParts;
    if (BP && BP.near(ch) && BP.footSpot(ch, tx, is(F.gy) ? F.gy : grp.position.y, tz, yawP + toe, _bs)) { tx = _bs.x; tz = _bs.z; F.bp = true; }
    // (the landing's move onto one tread, decided once a step below; on a stair as he lifts
    // the foot, and looked at once more on its way down)
    if (F.tyOk === 1 && F.u > 0.5) F.tyOk = false;
    // (the tread he chose stays where it is: braking, his landing ran back from it onto the floor he was leaving)
    const held = G.stair && F.tyAsk && !F.idle && hypot2(F.kx - tx, F.kz - tz) < 0.62 * g.Lw;
    if (held) { F.tsx = F.kx - tx; F.tsz = F.kz - tz; }
    const wsx = F.tsx || 0, wsz = F.tsz || 0;
    if (held || F.tyOk) { tx += wsx; tz += wsz; }
    F.tx = tx; F.tz = tz;
    F.tyaw = yawP + toe;
    // the ground there: asked once the foot is on its way down (one query a step)
    if (!F.tyOk && F.u > (G.stair && !F.tyAsk ? -1 : 0.45)) {
      const ry = grp.position.y + 0.6;
      let gy = G.tread ? null : groundY(tx, tz, ry);
      /* A FOOT LANDS ON ONE TREAD. The landing was a point under the ankle;
         the shoe runs its toe ahead of it and its heel behind. On a stair the
         point could sit at the back of one tread with the front of the shoe
         across the riser: the toe stood 15-20 cm inside the next step for the
         whole stance. Feel along the sole for a riser (the floor a step
         higher ahead of the heel's tread) and put the whole foot on one side
         of it: back on this tread or up on the next, whichever is nearer. */
      F.tsx = held ? wsx : 0; F.tsz = held ? wsz : 0;
      if (gy != null) {
        const fx = Math.sin(F.tyaw), fz = Math.cos(F.tyaw);
        const tfW = g.tf * g.s, hbW = g.hb * g.s;
        /* ONE TREAD AT A TIME. A landing two treads under the foot he stands on
           is a lunge (the hips come down 35 cm for it and the back knee folds to
           the floor); walking, he puts it on the tread before. */
        if (M.wRun < 0.5 && !F.idle && Math.abs(gy - O.y) > 0.24) {
          for (let k = 1; k <= 8; k++) {
            const q = groundY(tx - fx * 0.05 * k, tz - fz * 0.05 * k, ry);
            if (q != null && Math.abs(q - O.y) <= 0.24) { F.tsx = -fx * 0.05 * k; F.tsz = -fz * 0.05 * k; tx += F.tsx; tz += F.tsz; gy = q; break; }
          }
        }
        let d0 = 0, d1 = -1;
        for (let k = 1; k <= 4; k++) {
          const d = tfW * k / 4;
          const q = groundY(tx + fx * d, tz + fz * d, ry);
          if (q != null && q > gy + 0.04 && q - gy < 0.35) { d1 = d; break; }
          d0 = d;
        }
        if (d1 >= 0) {
          const back = tfW - d0 + 0.02, fwd = d1 + hbW + 0.02, top = groundY(tx + fx * fwd, tz + fz * fwd, ry);
          const sh = back <= fwd || (M.wRun < 0.5 && !F.idle && top != null && top - O.y > 0.24) ? -back : fwd;
          F.tsx += fx * sh; F.tsz += fz * sh;
          tx += fx * sh; tz += fz * sh; F.tx = tx; F.tz = tz;
          gy = groundY(tx, tz, ry);
        } else {
          // (going down it is his heel that is inside the step he comes from: out from under it, the toes may stand over the edge)
          for (let k = 1; k <= 3; k++) {
            const d = hbW * k / 3, q = groundY(tx - fx * d, tz - fz * d, ry);
            if (q == null || !(q > gy + 0.04) || q - gy > 0.35) continue;
            const sh = hbW - hbW * (k - 1) / 3 + 0.01, q2 = groundY(tx + fx * sh, tz + fz * sh, ry);
            if (q2 != null && Math.abs(q2 - gy) < 0.03) { F.tsx += fx * sh; F.tsz += fz * sh; tx += fx * sh; tz += fz * sh; }
            break;
          }
          // (nor is he stood on the nosing: the ball of the foot is on the tread, as far back as his heel has room)
          if (gy < O.y - 0.06 && !F.idle) for (let k = 0; k < 7; k++) {
            const b = groundY(tx + fx * tfW * 0.6, tz + fz * tfW * 0.6, ry), h = groundY(tx - fx * (hbW + 0.02), tz - fz * (hbW + 0.02), ry);
            if (b == null || b > gy - 0.04 || h == null || h > gy + 0.04) break;
            F.tsx -= fx * 0.02; F.tsz -= fz * 0.02; tx -= fx * 0.02; tz -= fz * 0.02;
          }
        }
        // ...and either side of it: a foot set across the stair's edge (a man
        // standing side-on at the foot of a flight) steps off the higher side
        if (gy != null) {
          const HW = 0.06, bx = tx + fx * tfW * 0.4, bz = tz + fz * tfW * 0.4;
          for (let sd = -1; sd <= 1; sd += 2) {
            const q = groundY(bx + fz * HW * sd, bz - fx * HW * sd, ry);
            if (q != null && q > gy + 0.04 && q - gy < 0.35) {
              const ox = -fz * (HW + 0.03) * sd, oz = fx * (HW + 0.03) * sd;
              F.tsx += ox; F.tsz += oz; tx += ox; tz += oz; F.tx = tx; F.tz = tz;
              gy = groundY(tx, tz, ry);
              break;
            }
          }
        }
      }
      F.gy = gy != null && Math.abs(gy - grp.position.y) < 0.7 ? gy : NaN;
      F.tx = F.kx = tx; F.tz = F.kz = tz;
      if (G.stair && gy != null && !F.idle) {
        const hx = Math.sin(yawP), hz = Math.cos(yawP), up = Math.abs(gy - O.y), run = Math.abs((tx - O.x) * hx + (tz - O.z) * hz);
        if (up > 0.06 && up < 0.26 && run > 0.18 && run < 0.42) G.tl = G.tl ? G.tl + (run - G.tl) * 0.4 : run;
        G.tlag = F.tsx * hx + F.tsz * hz;
      }
      F.tyAsk = true; F.tyOk = F.u > 0.45 ? 2 : 1;
    }
    const along = (tx - (grp.position.x + G.ox)) * Math.sin(yaw0) + (tz - (grp.position.z + G.oz)) * Math.cos(yaw0);
    /* UNTIL THE LANDING IS ASKED (half way down), the swing aims at the floor
       where it was headed when it left, not at the root's slope run on: a
       slope read off a root that had just stepped down a slab edge put a
       level-floor landing 20 cm under the floor, and the foot cut through
       the floor for the first half of the swing. */
    if (!F.tyOk && F.gy0 === Infinity) {
      const q = G.tread ? null : groundY(tx, tz, grp.position.y + 0.6);
      F.gy0 = q != null && Math.abs(q - grp.position.y) < 0.7 ? q : NaN;
    }
    F.ty = is(F.gy) ? F.gy : is(F.gy0) && F.gy0 !== Infinity ? F.gy0 : grp.position.y + G.grad * along;
    /* WHAT HE FINDS OUT ON THE WAY IS SPREAD OVER THE REST OF THE STEP. The tread was
       asked half way through the swing, and the frame it was known the landing was a
       step higher and a hand further back: the ankle went up 17 cm in that frame, the
       knee 25 degrees, on every stair. */
    if (is(F.tyL)) F.ey += F.tyL - F.ty;
    F.ex += wsx - F.tsx; F.ez += wsz - F.tsz; F.tyL = F.ty;
    const q = G.dtN > 0 ? Math.max(0, 1 - G.dtN / Math.max(G.dtN, 0.5 * tRem)) : 1;
    F.ex *= q; F.ey *= q; F.ez *= q;
    F.tx += F.ex; F.tz += F.ez; F.ty += F.ey;
  }

  /* the stance foot's pitch at stance progress sp (0 touchdown .. 1 toe-off),
     forward travel; mirrored for a body going backward */
  function tdPsi(M, dirK) { return dirK >= 0 ? M.psiTD * dirK : -M.psiTDb * dirK; }
  function stancePsi(M, sp, dir) {
    if (dir < 0) {
      if (sp < 0.22) return M.psiTDb * (1 - ease(sp / 0.22));
      if (sp < 0.70) return 0;
      return M.psiLOb * Math.pow((sp - 0.70) / 0.30, 1.5);
    }
    let p;
    if (sp < 0.16) p = M.psiTD * Math.pow(1 - sp / 0.16, 1.6);
    else if (sp < M.heelRise) p = 0;
    else p = M.psiLO * Math.pow(clamp01((sp - M.heelRise) / (1 - M.heelRise)), 3.0 - 1.3 * M.wRun);     // (at least: a walker's knee says how far, see post)
    return p * dir;
  }
  function swingPsi(M, F, u, dir, walk) {
    const mid = -0.10 * dir, to = F.idle ? 0 : is(F.psT) ? F.psT : tdPsi(M, dir);
    const r = u < 0.4 ? lerp(F.spsi, mid, ease(u / 0.4)) : lerp(mid, to, ease((u - 0.4) / 0.6));
    return walk > 0 ? lerp(r, F.spsi * along(WP, u) + to * along(WT, u), walk) : r;
  }

  /* ---- A WALKING FOOT'S WAY THROUGH THE AIR (measured walks: Winter 1991) -------
     by ninths of the swing, toe-off to heel strike.
     WX  how far along it is: already moving as the toe leaves
     WY  the height its ankle left with, as a share of it: up a little more as the knee
         goes on folding, then down past the other leg
     WC  what it is carried clear of the floor by on the way out to the landing
     WE  the height the raised toes give the ankle as the heel comes down
     WP  the toes that hung down come up; WT the heel is put out in front */
  const WX = [0, 0.095, 0.211, 0.337, 0.483, 0.658, 0.842, 0.967, 1];
  const WY = [1, 1.46, 1.38, 1.10, 0.66, 0.25, 0.05, 0, 0], WC = [0, 0, 0, 0.14, 0.42, 0.78, 1, 0.70, 0], WE = [0, 0, 0, 0.10, 0.25, 0.50, 0.80, 0.95, 1];
  const WP = [1, 0.98, 0.74, 0.38, 0.12, 0, 0, 0, 0], WT = [0, 0, 0, 0.02, 0.12, 0.42, 0.72, 0.95, 1];
  // ...and a foot that stood flat (the first step from standing): the heel comes up before anything
  // goes forward (FY, FX), the toe leaves last
  const FY = [0, 0.60, 1.06, 1.02, 0.64, 0.25, 0.05, 0, 0], FX = [0, 0.024, 0.105, 0.236, 0.402, 0.602, 0.812, 0.960, 1];
  // through the points without a corner (Catmull-Rom)
  function along(A, u) {
    const f = clamp01(u) * 8, i = Math.min(7, f | 0), t = f - i, b = A[i], c = A[i + 1], a = i ? A[i - 1] : 2 * b - c, d = i < 7 ? A[i + 2] : 2 * c - b;
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }

  /* ---- THE KNEE'S OWN CURVE ---------------------------------------------------
     A leg at full stretch is a corner of the solve: a millimetre of hip is ten
     degrees of knee there, so a leg that was simply reached to its foot twitched
     in the middle of every step (seven, eight changes of direction a stride; a
     person's knee has four) and left the ground dead straight, to fold in one
     frame. A person's leg is never locked: it carries him a little bent, begins
     to fold while the toe is still down (the heel comes up BECAUSE the knee
     bends) and leaves the ground at ~35 degrees (Winter; a runner ~18). These are
     the least bends: a stair, a crouch, a deep step bend it further by themselves.
     sp stance 0..1, u swing 0..1, radians. */
  const KR = [0.31, 0.52, 0.82, 1.08, 1.15, 0.95, 0.60, 0.32, 0.24];
  function stanceKnee(M, sp) {
    const a = 0.45 + 0.55 * clamp01(M.vr / 1.4), x = clamp01((sp - 0.60) / 0.40);
    return lerp(0.12 + (0.62 * a - 0.12) * Math.pow(x, 2.2), 0.12 + (KR[0] - 0.12) * x * x, M.wRun);
  }
  function swingKnee(u) {
    const f = clamp01(u) * 8, i = Math.min(7, f | 0);
    return lerp(KR[i], KR[i + 1], f - i);
  }
  // the larger of two bends, without a corner where they cross
  const more = (a, b, w) => { const d = a - b; return d > w ? a : d < -w ? b : b + (d + w) * (d + w) / (4 * w); };
  const reachAt = (g, k) => Math.sqrt(g.T * g.T + g.S * g.S + 2 * g.T * g.S * Math.cos(k));

  /* ---- POST: plant, swing, solve --------------------------------------------
     After animChar's pose writers and legRootsFollow (the leg roots are where
     the pelvis draws its hip joints), before the ankle solve. Owns the legs at
     weight ch._gv.w: 1 whenever the body is on its feet and no other system
     claims them (a fight stance's own foot IK, a fall, a kick). */
  const _t = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
  const _hip = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
  // how far the hips must come down for foot i's ankle to be in the straight
  // leg's reach (model units; <= 0: it reaches). _nz: the ankle's fore/aft
  // from its hip (model frame, - = behind)
  function needOf(ch, G, g, i, F, ahead) {
    if (ahead) toModel(ch, G, F.lx, F.ly, F.lz, _p); else ankleModel(ch, G, F, _p);
    const tx = _p.x - _hip[i].x, ty = _p.y - _hip[i].y, tz = _p.z - _hip[i].z;
    const R = g.dmax * g.dmax - tx * tx - tz * tz;
    // (along the FOOT's heading: rolling up on the toe only brings the ankle
    // toward a hip that is ahead of the foot the way the foot points)
    const fa = (F.sw ? F.yaw : F.cyaw) - _n.nyaw;
    _n.nz = tx * Math.sin(fa) + tz * Math.cos(fa);
    return R > 0 ? -ty - Math.sqrt(R) : -ty - 0.05;
  }
  /* THE BODY RISES, IT IS NOT PUT UP. The root takes a kerb or a tread in the
     frame it is over it (it has to: what is solid under him is asked at his
     root), and the whole man went up 14 or 18 cm with it in a sixtieth of a
     second, at every kerb on every street. His feet are solved onto the ground
     whatever his hips do, so the drawn body follows the root the way a climber's
     does: the front knee takes the step bent and lifts him. A spring with the
     climb's own mean speed fed forward, so a long flight is not climbed in a
     crouch. -> metres the body still is under (+) or over (-) its root. */
  /* ON A STAIR HE GOES FROM TREAD TO TREAD WITH HIS FEET. The root is on the lower
     tread as soon as his middle is over it, and the body followed the root: going
     down, he came down a whole step while the foot he stood on was still up there,
     its knee bent past a hundred degrees, squatting from step to step; going up, he
     was lifted in a fifth of a second with the knee folding out under him. A
     climber is as high as the lower of his two feet and gets to the next by the
     time the foot in the air is down: up over the leg he stands on, down on it. */
  function treadY(G) {
    const A = G.feet[0], B = G.feet[1];
    if (!G.stair || !G.moving || G.M.wRun > 0.5 || A.idle || B.idle || (A.sw && B.sw)) return NaN;
    const F = A.sw ? A : B.sw ? B : null, O = F === A ? B : A;
    if (!F) return Math.min(A.y, B.y);
    const a = Math.min(F.y, O.y), b = is(F.tyL) ? Math.min(O.y, F.tyL) : a;
    // (down: he is let down the last of it by the leg he lands on)
    return lerp(a, clamp(b, a - 0.26, a + 0.26), ease(F.u) * (b < a ? 0.74 : 1));
  }
  function risen(G, y, dt) {
    const yT = dt > 0 && G.init && is(G.ry) ? treadY(G) : NaN;
    if (Math.abs(yT - y) < 0.42 && Math.abs(yT - G.ry) < 0.42) {
      const r = damp(G.ry, yT, 14, dt); G.rv = (r - G.ry) / dt; G.rf = damp(G.rf, G.rv, 6, dt); G.ry = r; G.ry0 = y; G.re = y - r;
      return y - r;
    }
    if (!is(G.ry) || !G.init || Math.abs(y - G.ry) > 0.45 || !(dt > 0)) { if (!(dt > 0) && is(G.ry) && Math.abs(y - G.ry) <= 0.45) return clamp(y - G.ry, -0.10, 0.24); G.ry = G.ry0 = y; G.rv = G.rf = 0; return 0; }
    G.rf = damp(G.rf, (y - G.ry0) / dt, 2.2, dt); G.ry0 = y;
    let e = y - G.ry;
    if (Math.abs(e) < 1e-5 && Math.abs(G.rv) < 1e-4 && Math.abs(G.rf) < 1e-4) { G.ry = y; G.rv = G.rf = 0; return 0; }
    const w = 11, n = dt > 0.034 ? 3 : 1, h = dt / n;
    for (let i = 0; i < n; i++) { G.rv += (w * w * (y - G.ry) + 2 * w * (G.rf - G.rv)) * h; G.ry += G.rv * h; }
    e = clamp(y - G.ry, -Math.max(0.10, -G.re || 0), 0.24); G.ry = y - e; G.re = e;            // (he comes off a stair from where he is on it)
    return e;
  }
  // pitch a planted foot about this frame's contact and re-place its ankle
  function rollTo(g, F, psi) {
    F.psi = psi;
    ankleFrom(g, F.cx, F.y, F.cz, F.cyaw, psi, _ank);
    F.ax = _ank.x; F.ay = _ank.y; F.az = _ank.z;
  }
  // Sweep both ends of the shoe from the body (always on the near side
  // of a thin wall). Keep tangential travel when striding along a face.
  // HOW FAR THE NEAREST FACE IS (wallGap): most of a pavement walks within a stride of a
  // house front and never touches it, and each of them had four sweeps a step for his two
  // feet and two more for his knees. What reaches less far than that needs no sweep: the
  // sweep would find nothing.
  // AND HE REMEMBERS IT (G.wg from G.wx, wy, wz): a face three metres off is not within his step
  // before he has gone the difference. Everybody asked the grid in every picture, a third of a
  // millisecond on a street; now a man in the open asks every metre and a half, or twice a second
  // (a door may have opened meanwhile), and one beside a wall as ever.
  const ASK_ON = 1.5;
  const end = {}, hit = {}, wallCandidates = [];
  function nearWall(G, p, radius) {
    _n.wallGap = 0;
    if (!CBZ.queryCollidersInto) return true;
    if (G.wg > radius && CBZ.now - G.wt < 500 && CBZ.now >= G.wt && Math.abs(p.y - G.wy) < 0.2) {
      const mx = p.x - G.wx, mz = p.z - G.wz, d = G.wg - radius; if (mx * mx + mz * mz < d * d) return false;
    }
    const n = CBZ.queryCollidersInto(p.x, p.z, radius + ASK_ON, wallCandidates);
    let found = false, g2 = Infinity;
    for (let i = 0; i < n; i++) {
      const c = wallCandidates[i];
      if (c.y1 <= p.y-0.7 || c.y0 > p.y+1.7) continue;      // (half a metre under him and more: a foot on the stair below, and a step he has taken since he asked)
      const dx = c.minX > p.x ? c.minX-p.x : c.maxX < p.x ? p.x-c.maxX : 0, dz = c.minZ > p.z ? c.minZ-p.z : c.maxZ < p.z ? p.z-c.maxZ : 0;
      const d2 = dx*dx + dz*dz;
      if (d2 < g2) g2 = d2;
      if (dx <= radius && dz <= radius && !(c.y1 <= p.y)) found = true;
    }
    _n.wallGap = Math.sqrt(g2) - 0.002;
    G.wg = Math.min(_n.wallGap, radius + ASK_ON); G.wx = p.x; G.wy = p.y; G.wz = p.z; G.wt = CBZ.now;
    return found;
  }
  const outOfReach = (o, r) => { const x = end.x-o.x, z = end.z-o.z, d = _n.wallGap-r; return d > 0 && x*x + z*z < d*d; };
  function clearWall(origin, F, g) {
    const yaw = F.sw ? F.yaw : F.cyaw;
    const x = Math.sin(yaw), z = Math.cos(yaw), r = g.W * g.s * 0.54;
    const base = F.ay - g.ha * g.s + 0.045;
    for (let i = 0; i < 2; i++) {
      const d = (i ? -0.13 : 0.51) * g.D * g.s;
      end.x = F.ax + x * d; end.z = F.az + z * d;
      if (outOfReach(origin, r)) continue;
      if (!CBZ.sweepCircle(origin, end, r, base, base + 0.16, hit)) continue;
      const push = Math.max(0, (hit.x-end.x)*hit.nx + (hit.z-end.z)*hit.nz + 0.006);
      F.ax += push * hit.nx; F.az += push * hit.nz;
      if (!F.sw) { F.cx += push * hit.nx; F.cz += push * hit.nz; }
    }
  }

  // A high knee can reach past a safe toe. Shorten that stride and
  // fold the shin back enough to preserve the ankle's landing height.
  function clearKnee(ch, leg, low, g) {
    if ((g.T + g.hipX + 0.25 + g.W*0.55) * g.s < _n.wallGap) return;      // (a knee is a thigh from its hip)
    low.updateWorldMatrix(true, false);
    const e = low.matrixWorld.elements, origin = ch.group.position;
    end.x = e[12]; end.z = e[14];
    if (outOfReach(origin, g.W*g.s*0.55)) return;
    if (!CBZ.sweepCircle(origin, end, g.W*g.s*0.55, e[13]-0.06, e[13]+0.08, hit)) return;
    const push = (hit.x-end.x)*hit.nx + (hit.z-end.z)*hit.nz;
    if (push <= 0) return;
    const r = leg.rotation, yaw = ch.group.rotation.y + r.y;
    const c = Math.cos(yaw), s = Math.sin(yaw), d = push / (g.T * g.s);
    const x = Math.sin(r.z) + d*(hit.nx*c - hit.nz*s);
    const z = -Math.sin(r.x)*Math.cos(r.z) + d*(hit.nx*s + hit.nz*c);
    const ab = Math.asin(clamp(x, -0.9, 0.9));
    const th = -Math.asin(clamp(z / Math.cos(ab), -1, 1));
    const k = low.rotation.x;
    const drop = (g.T + g.S*Math.cos(k))*Math.cos(r.z)*Math.cos(r.x) - g.S*Math.sin(k)*Math.sin(r.x);
    const a = Math.cos(th)*Math.cos(ab), b = Math.sin(th);
    const bend = Math.acos(clamp((drop-g.T*a)/(g.S*hypot2(a,b)), -1, 1)) - Math.atan2(b,a);
    r.set(th, r.y, ab);
    low.rotation.x = clamp(bend, 0, LEG_LIMITS.knee);
  }

  // A fall or a late restraint pose owns the hips, so lifting the model
  // would also lift the torso and break hand contacts. Fold each leg to
  // the floor instead. Measure the rotated shoe, including a prone toe.
  function settlePose(ch) {
    if (CBZ.game?.mode !== "city") return;
    const g = geo(ch);
    if (!g) return;
    const rootY = ch.group.position.y; _n.sink = 0;
    for (let li = 0; li < 2; li++) {
      const leg = li ? ch.parts.rl : ch.parts.ll, low = leg.userData.low, foot = leg.userData.foot;
      if (!low || !foot) continue;
      foot.updateWorldMatrix(true, false);
      const e = foot.matrixWorld.elements;
      const bottom = e[13] - g.ha * e[5] - Math.abs(e[1]) * g.W * 0.46
        + Math.min(0, e[5]) * (foot.userData.dims?.H || 0.15) * 1.17
        + e[9] * (e[9] > 0 ? -0.29 : 0.68) * g.D;
      const ground = groundY(e[12], e[14], rootY + 0.28);
      const floor = ground != null && Math.abs(ground - rootY) < 0.32 ? ground : rootY;
      const lift = (floor - bottom) / g.s;
      if (lift < 0.003) continue;
      const th = leg.rotation.x, ph = leg.rotation.z, k = low.rotation.x;
      const a = g.T + g.S * Math.cos(k), b = g.S * Math.sin(k), c = a * Math.cos(ph);
      const y = -c*Math.cos(th) + b*Math.sin(th), z = -c*Math.sin(th) - b*Math.cos(th);
      // Near horizontal, preserve the bend and rotate about the hip.
      // Otherwise keep the ankle over its mark and bend the knee.
      const pitch = Math.atan2(z, -y);
      const blend = clamp((Math.abs(pitch) - 0.75) / 0.55, 0, 1);
      /* FACE DOWN the toes touch first, and the whole leg was swung up off the ground at the hip for them: he lay like a boat, his feet
         twenty centimetres in the air. The foot points, then the knee gives the rest, and his thigh stays where it lies. */
      if (z < 0 && blend > 0.5) {
        const lf = 0.68 * g.D, f0 = foot.rotation.x, ph0 = th + k + f0, s0 = Math.sin(ph0);
        let f1 = Math.PI - Math.asin(clamp(s0 - lift / lf, 0, 1)) - th - k; f1 = Math.max(f0, Math.min(0.9, f1));
        let need = lift - lf * (s0 - Math.sin(th + k + f1)), k1 = k;
        for (let n = 0; n < 3 && need > 0.002; n++) {
          const q = th + k1, d = Math.max(0.15, g.S * Math.sin(q) - lf * Math.cos(q + f1)), k2 = Math.min(LEG_LIMITS.knee, k1 + need / d);
          need -= g.S * (Math.cos(q) - Math.cos(th + k2)) + lf * (Math.sin(q + f1) - Math.sin(th + k2 + f1)); k1 = k2;
        }
        const fx = foot.userData.contact || (foot.userData.contact = { before: 0, after: 0 });
        if (fx.after !== foot.rotation.x || !fx.active) fx.before = foot.rotation.x;
        low.rotation.x = k1; foot.rotation.x = f1; fx.after = f1; fx.active = true;
        continue;
      }
      const swing = -Math.sign(z) * lift / Math.max(Math.abs(z), 0.3);
      legIK(a * Math.sin(ph), y + lift, z, g.T, g.S, _ik);
      const dx = clamp(wrap(_ik.th - th) * (1 - blend) + swing * blend, -0.85, 0.85);
      const dk = (clamp(_ik.k, 0, LEG_LIMITS.knee) - k) * (1 - blend);
      // The ankle is damped from last frame. Never feed a temporary
      // correction back into that spring or the next pose's blend.
      if (!foot.userData.contact) foot.userData.contact = { before: 0, after: 0 };
      const fix = foot.userData.contact;
      if (fix.after !== foot.rotation.x || !fix.active) fix.before = foot.rotation.x;
      leg.rotation.x += dx;
      low.rotation.x += dk;
      foot.rotation.x -= dx + dk;
      fix.after = foot.rotation.x;
      fix.active = true;
    }
  }

  // The cheap stride and a blend between two strides have no planted
  // ankle. Measure the lowest edge of the rotated soles in model space.
  // Only the vertical row of each rotation is needed, even on a turn.
  // No ground queries or world-matrix walks for a distant crowd.
  let soleQ;
  function soleY(leg, g) {
    const low = leg.userData.low, foot = leg.userData.foot;
    if (!low || !foot) return Infinity;
    const q = soleQ || (soleQ = new W.THREE.Quaternion());
    q.copy(leg.quaternion);
    let y = leg.position.y - g.T * (1 - 2 * (q.x*q.x + q.z*q.z));
    q.multiply(low.quaternion);
    y -= g.S * (1 - 2 * (q.x*q.x + q.z*q.z));
    q.multiply(foot.quaternion);
    const x = 2 * (q.x*q.y + q.w*q.z), z = 2 * (q.y*q.z - q.w*q.x);
    return y - g.ha * (1 - 2 * (q.x*q.x + q.z*q.z))
      - Math.abs(x) * g.W * 0.46 + z * (z > 0 ? -g.hb : g.tf);      // (the edges he rolls over, ankleFrom's: with a toe 3 cm longer than the shoe every runner was lifted 2 cm at each push-off and let fall)
  }
  function strideFloor(ch, borrowed) {
    const G = ch._gv;
    if (!G || !ch._gOn || ch._ab !== "locomotion" || ch.kickT > 0 || ch._sKeepLegs || ch._mountK > 0 ||
        ch.fall?.on || ch.legGone || ch._mStep?.on || ch.footStep?.on) return;
    if (!borrowed && (!(ch._abSpd > 0.2) || G.carried || G.stair || Math.abs(G.grad) > 0.04 ||
        (G.w >= 0.999 && !ch._ease && ch._abSpd < 2.2))) return;
    const g = geo(ch);
    if (!g) return;
    const L = ch.parts.ll, R = ch.parts.rl;
    const lift = -Math.min(soleY(L, g), soleY(R, g)) - ch.model.position.y / g.s;
    if (!(lift > 0.002)) return;
    // Move the pelvis with both hips. Pre/reset remove this frame's lift
    // before the next step, so it can never change the physical root.
    ch.body.position.y += lift; L.position.y += lift; R.position.y += lift;
    G.shy += lift;
  }

  // (made once, not for every body in every step: each closure here cost a box for all it looks at)
  const FLEX = [-0.35, 0.7];
  function dutyOf(M, i, hurtI, lsev) { return hurtI < 0 ? M.duty : i === hurtI ? M.duty * (1 - 0.30 * lsev) : Math.min(0.86, M.duty * (1 + 0.14 * lsev)); }
  // the leg solved to _p, in the hips' yawed frame (_n.cH, _n.sH: that yaw)
  function ikTo(i, g) {
    const cH = _n.cH, sH = _n.sH, tx = _p.x - _hip[i].x, ty = _p.y - _hip[i].y, tz = _p.z - _hip[i].z;
    legIK(tx * cH - tz * sH, ty, tx * sH + tz * cH, g.T, g.S, _ik);
  }
  // the planted foot pitched to `to` about its contact, and the leg solved to it again
  function rollOn(ch, G, g, F, i, to) {
    rollTo(g, F, to); ankleModel(ch, G, F, _p); ikTo(i, g); return to;
  }
  // how far the line hip-ankle lies off the thigh when the knee is bent by k
  function ankleLine(g, k) { return Math.atan2(g.S * Math.sin(k), g.T + g.S * Math.cos(k)); }
  function post(ch, dt) {
    const G = ch && ch._gv, g = ch && geo(ch);
    if (!G || !g || !ch.group || !ch.model || !ch.body) return;
    G.dtN = dt;
    const grp = ch.group, mdl = ch.model;
    // who else has the legs
    const MP = CBZ.meleePoses;
    let want = ch._gOn ? 1 : 0;
    if (want) {
      if (Math.abs(grp.rotation.x) + Math.abs(grp.rotation.z) > 0.25 || Math.abs(grp.scale.y - 1) > 0.02) want = 0;
      else if (Math.abs(mdl.rotation.x) + Math.abs(mdl.rotation.z) > 0.05) want = 0;
      // (ch._gFeetNow: the last beat of a get-up, see plantInit)
      else if (ch.koT > 0 || ch.koPose || (MP && MP.fallActive && MP.fallActive(ch) && !ch._gFeetNow)) want = 0;
      else if (ch.kickT > 0 || (ch.footStep && ch.footStep.on) || (ch._mStep && ch._mStep.on)) want = 0;
      else if (ch._sKeepLegs) want = 0;                // a soldier move that keys its own legs (a dive, a crawl)
      else if (ch._mountK > 0) want = 0;               // kneeling astride a man (meleeposes' mount)
      // (a fight stance's feet are planted here like any others: restSpot)
      /* DISTANCE LOD. The solve costs ~10 us a body; past ~60 m a planted
         foot's centimetres are under a pixel, so a far body walks the cheap
         sine legs at the same cadence (blended, with hysteresis: no pop). */
      const cam = CBZ.camera && CBZ.camera.position;
      if (G.tread || ch === learner) {  // the stride library always needs the full solve
        G.far = false;
      } else if (cam && want > 0) {
        const dx = grp.position.x - cam.x, dz = grp.position.z - cam.z, d2 = dx * dx + dz * dz;
        G.far = G.far ? d2 > FAR_IN * FAR_IN : d2 > FAR_OUT * FAR_OUT;
        if (G.far) want = 0;
      }
    }
    if (!(dt > 0)) dt = 0;                           // a paused frame re-poses, it does not step
    G.w = want > G.w ? Math.min(want, damp(G.w, want, 9, dt) + (dt > 0 ? 0.004 : 0)) : damp(G.w, want, 18, dt);
    if (want === 0 && G.w < 0.02) G.w = 0;
    const W0 = G.w;
    if (W0 <= 0) {
      G.init = false; G.ry = NaN; G.drop = 0; ch._gFootW = 0; ch._gFeetNow = false;
      for (let i = 0; i < 2; i++) {
        const leg = ch.parts[LEGS[i]];
        if (leg && leg.rotation.order !== "XYZ") { leg.rotation.y = 0; leg.rotation.order = "XYZ"; }
      }
      return;
    }
    // meleeposes had the legs (a kick, a footwork step, the mount): the old
    // plants are void, the feet are taken back where it leaves them
    const mel = ch.kickT > 0 || (ch.footStep && ch.footStep.on) || ch._mountK > 0 || (ch._mStep && ch._mStep.on);
    if (mel) G.adopt = true;
    else if (G.adopt) { G.adopt = false; G.init = false; }
    _n.sink = sinkOf(ch, G, dt);
    if (!G.init) plantInit(ch, G, g);
    const M = G.M, yaw = grp.rotation.y;
    const c = frac((ch.phase || 0) / TAU);
    const moving = G.moving;
    const dir = G.back > 0.5 ? -1 : 1;
    const alongK = 1 - G.lat;                          // a side-step keeps its foot flat
    let swinging = 0;
    for (let i = 0; i < 2; i++) if (G.feet[i].sw) swinging++;

    /* A LIMP IS TIME, NOT A POSE: an antalgic gait spends as little of the
       cycle as it can on the hurt leg and hurries the good one through
       (character.js legHurt: side < 0 is ll). The body's dip onto the hurt
       side is animChar's; the feet stay planted through it. */
    const lh = ch.legHurt || ch.limp, hurtI = lh && lh.sev > 0.02 ? (lh.side < 0 ? 0 : 1) : -1;
    const lsev = hurtI >= 0 ? Math.min(1, lh.sev) : 0;
    const duty0 = dutyOf(M, 0, hurtI, lsev), duty1 = dutyOf(M, 1, hurtI, lsev);
    // ---- the clock decides who is on the ground (moving) ----
    for (let i = 0; i < 2; i++) {
      const F = G.feet[i];
      const DU = i ? duty1 : duty0;
      if (moving) {
        const cl = frac(c - TD[i]);
        const wrapped = cl + 0.5 < F.pcl;    // the cycle came round: touchdown is due
        F.pcl = cl;
        const inStance = cl < DU;
        if (F.sw) {
          if (F.idle) { F.u += dt / F.dur; }   // (dt 0: no progress)
          else {
            const u = wrapped ? 1 : clamp01((cl - (F.cl0 || 0)) / Math.max(0.05, 1 - (F.cl0 || 0)));
            const nu = Math.max(F.u, u);
            if (dt > 0) F.ur = (nu - F.u) / dt || F.ur;
            F.u = nu;
          }
          if (F.u >= 1 || wrapped) touchdown(ch, G, g, F, i);
        } else if (!inStance) {
          // its swing window: lift (late in it only if there is still time
          // to get the foot through, else it waits for the next one)
          const u0 = (cl - DU) / (1 - DU);
          if ((1 - u0) * (1 - DU) / M.fc > 0.07) {
            // (late: its swing is what is left of it, from where it stands)
            if ((G.sees = seesStair(ch, G))) G.stair = true;
            liftFoot(F, (1 - DU) * (1 - (u0 > 0.03 ? u0 : 0)) / M.fc, F.psi);
            F.idle = false;
            if (u0 > 0.03) { F.cl0 = cl; F.u = 0; } else { F.cl0 = DU; F.u = u0; }
          }
        } else if (cl > 0.45 * DU) {
          /* EARLY TOE-OFF. A trailing foot whose knee has folded deep or whose
             foot stands on its toes (a low crouch-run, a steep step down) is
             not pushing any more: it leaves now, and its swing is timed from
             here to the next footfall. (A walk keeps one foot down: only if
             the other one is.) */
          const leg = i ? ch.parts.rl : ch.parts.ll;
          const knee = leg.userData.low ? leg.userData.low.rotation.x : 0;
          const other = G.feet[1 - i];
          // (F.over: up on its toe and the leg still cannot reach it, see REACH below)
          if ((F.psi > 1.12 || knee > 1.95 || F.over) && (!other.sw || other.u > 0.82 || M.wRun > 0.5)) {
            if ((G.sees = seesStair(ch, G))) G.stair = true;
            liftFoot(F, (1 - cl) / M.fc, F.psi);
            F.idle = false; F.cl0 = cl; F.u = 0;
          }
        }
      } else if (F.sw) {
        // stopping mid-swing: the foot finishes its step, where it was going if it was nearly there
        if (!F.idle) F.stopped = F.u > 0.5;
        F.idle = true; F.pcl = NaN;
        F.u += dt * Math.max(F.ur || 0, 1 / 0.32);
        if (F.u >= 1) touchdown(ch, G, g, F, i);
      } else F.pcl = NaN;
    }

    let lag = 0;
    if (moving && !G.stair && M.sweep > 0.1 && G.lat < 0.5 && G.back < 0.5) {
      const v = hypot2(G.vx, G.vz) || 1, hx = G.vx / v, hz = G.vz / v;
      for (let i = 0; i < 2; i++) {
        const F = G.feet[i]; if (F.sw || F.idle || !is(F.pcl)) continue;
        const e = (M.share - F.pcl / (i ? duty1 : duty0)) - ((F.x - grp.position.x - G.ox) * hx + (F.z - grp.position.z - G.oz) * hz) / M.sweep;
        if (Math.abs(e) > Math.abs(lag)) lag = e;
      }
      lag = lag > 0.04 ? lag - 0.04 : lag < -0.04 ? lag + 0.04 : 0;
    }
    G.lag = damp(G.lag || 0, clamp(lag, -0.2, 0.7), 14, dt);
    const wR = M.wRun;

    // ---- at rest: the worst-placed foot steps back under the body ----
    if (!moving) {
      G.restT += dt;
      swinging = (G.feet[0].sw ? 1 : 0) + (G.feet[1].sw ? 1 : 0);
      // (a man squared up moves his feet quicker than one standing about)
      const stance = !!ch._gSt;
      if (!swinging && G.restT > (stance ? 0.03 : 0.07)) {
        const yH = yaw + (G.hy || 0);
        const cy = Math.cos(yH), sy = Math.sin(yH);
        let worst = -1, ws = 1;
        for (let i = 0; i < 2; i++) {
          const F = G.feet[i], R = restSpot(ch, G, g, i);
          let nx = grp.position.x + G.ox + R.lat * cy + R.fore * sy, nz = grp.position.z + G.oz - R.lat * sy + R.fore * cy;
          // (where it would be put down: beside a body that lies on its rest spot, not stepping at it for ever)
          if (!G.tread && CBZ.bodyParts && CBZ.bodyParts.near(ch) && CBZ.bodyParts.footSpot(ch, nx, grp.position.y, nz, yH + R.toe, _bs)) { nx = _bs.x; nz = _bs.z; }
          let off = hypot2(F.x - nx, F.z - nz) / (0.085 * g.Lw / 0.665);
          // (a man who has pulled up stands as he came to stand, one foot half a step in front: he does not take it back)
          if (!stance && !ch._wtS && (F.x - nx) * sy + (F.z - nz) * cy > 0.72 * hypot2(F.x - nx, F.z - nz)) {
            const O = G.feet[1 - i];
            if (Math.abs((O.x - grp.position.x - G.ox) * sy + (O.z - grp.position.z - G.oz) * cy) < 0.10) off *= 0.42;
          }
          const tw = Math.abs(wrap(F.yaw - (yH + R.toe))) / 0.40;
          const sc = Math.max(off, tw);
          if ((ch._wt || 0) * SIDE[i] > 0.25 && sc < 2.5) continue;       // (he stands on it: first the weight goes over)
          if (sc > ws) { ws = sc; worst = i; }
        }
        if (worst >= 0) {
          const F = G.feet[worst];
          const pivot = sstep(1.5, 6, Math.abs(G.yawRate));
          liftFoot(F, lerp(stance ? 0.22 : 0.30, 0.135, pivot) * Math.sqrt(g.Lw / 0.665), F.psi);
          F.idle = true; F.ur = 1 / F.dur;
          G.restT = 0;
        }
      }
    } else G.restT = 0;

    // ---- where each ankle is this frame (world) ----
    const lift = Math.max(M.lift, 0.035 * g.Lw / 0.665, (ch.wade || 0) * 0.34 * g.Lw);      // (each foot up out of the water and over)
    for (let i = 0; i < 2; i++) {
      const F = G.feet[i];
      if (F.sw) {
        const tRem = F.idle ? (1 - F.u) * F.dur : (1 - F.u) * (1 - (is(F.cl0) ? F.cl0 : M.duty)) / Math.max(0.2, M.fc * catchUp(G));
        swingTarget(ch, G, g, i, F, tRem);
        /* UP A STAIR HE LANDS ON THE BALL OF HIS FOOT. The knee is far out over the
           tread and no ankle folds that far, so the heel stands up the moment there
           is weight on it (THE ANKLE DECIDES THE ROLL, below): the foot came in flat
           and was on its toes in the next frame. It comes in the way the last one on
           this stair came to stand. */
        // (down a stair too: toes first over the edge, onto the ball, and the heel comes down after)
        const O = G.feet[1 - i], sd = F.idle || !G.stair || dir < 0 ? 0 : clamp01((F.y - F.ty - 0.03) / 0.06) * alongK * (1 - wR);
        const psi0 = tdPsi(M, dir * alongK), psiT = F.idle ? 0 : sd > 0 ? lerp(psi0, 0.36, sd) : G.stair ? Math.max(psi0, G.tdp || 0) : psi0; F.psT = psiT; F.psL = sd > 0.5 ? psiT : 0;
        ankleFrom(g, F.tx, F.ty, F.tz, F.tyaw, psiT, _ank);
        // (the landing as it will lie under the hips when they get there: REACH lets them down to it in good time)
        F.lx = _ank.x - (F.idle ? 0 : F.travelX); F.ly = _ank.y; F.lz = _ank.z - (F.idle ? 0 : F.travelZ);
        // a run's foot stays back early in the swing (the heel folds up
        // behind) and whips through late; a walk carries it evenly
        const dly = F.idle ? 0 : 0.14 * wR, walk = F.idle || dir < 0 ? 0 : (1 - wR) * alongK;
        const ha = g.ha * g.s, rose = Math.max(0, F.sy - F.y - ha); F.fl = walk > 0 ? clamp01(1 - rose / (0.10 * g.Lw)) : 0;
        let e = ease(clamp01((F.u - dly) / (1 - dly)));
        if (walk > 0) e = lerp(e, F.fl > 0 ? lerp(along(WX, F.u), along(FX, F.u), F.fl) : along(WX, F.u), walk);
        F.ax = lerp(F.sx, _ank.x, e); F.az = lerp(F.sz, _ank.z, e);
        const pk = F.idle ? 0.5 : M.liftPeak;
        // (a foot that lies flat is picked up, it is not off the floor at once: a millimetre is five degrees of a straight knee)
        const arc = Math.sin(PI * Math.pow(clamp01(F.u), Math.log(0.5) / Math.log(pk))) * (F.spsi < 0.5 ? lerp(ease(F.u / 0.22), 1, Math.max(0, F.spsi) * 2) : 1);
        /* A STEP UP IS TAKEN EARLY, A STEP DOWN LATE. Height went with
           distance on one ease: half way across to a tread 18 cm up the
           ankle was only half way up, toes through the riser; half way to a
           tread below it was already half way down, heel through the
           nosing. The foot is up to the height of a higher landing by ~60%
           of the swing. Down it goes in two: past the edge to the tread he
           stands on, then past that one's. On the flat they are all the same. */
        /* ...AND OVER WHOEVER IS LYING IN THE WAY: the top of any body
           under the foot's path (looked up once a swing, a little after it
           leaves) is cleared by the sole, a step over him, not through. */
        if (!is(F.top) && F.u > 0.08) {
          F.top = 0;
          const BPs = G.tread ? null : CBZ.bodyParts;
          if (BPs && BPs.near(ch)) {
            for (let q = 1; q <= 3; q++) {
              const tp = BPs.topAt(ch, lerp(F.sx, F.tx, q * 0.25), lerp(F.sz, F.tz, q * 0.25), 0, grp.position.y + 0.45) - grp.position.y;
              if (tp > F.top) F.top = tp;
            }
          }
        }
        const over = F.top > 0.02 ? Math.min(F.top + 0.05, 0.55 * g.Lw) : 0;
        const dyv = F.ty - F.y, kv = clamp01((Math.abs(dyv) - 0.03) / 0.06);
        const half = dyv < 0 ? clamp01((F.y - O.y) / Math.max(0.01, -dyv)) : 0;
        const ev = lerp(ease(F.u), dyv > 0 ? ease(clamp01(F.u * 1.6)) : half * ease((F.u - 0.12) / 0.50) + (1 - half) * ease((F.u - 0.48) / 0.52), kv);
        const flat = walk * (1 - kv) * (over > 0 ? 0 : 1);
        F.ay = lerp(F.sy, _ank.y, ev) + Math.max(F.idle ? 0.045 * g.Lw / 0.665 : lift, over) * arc;
        if (flat > 0) F.ay = lerp(F.ay, lerp(F.y, F.ty, ease(F.u)) + ha + rose * along(WY, F.u) + (F.fl > 0 ? F.fl * 0.10 * g.Lw * along(FY, F.u) * ease(F.u / 0.14) : 0) + M.clear * along(WC, F.u) + (_ank.y - F.ty - ha) * along(WE, F.u), flat);
        F.yaw = F.syaw + wrap(F.tyaw - F.syaw) * e;
        F.psi = swingPsi(M, F, F.u, dir * alongK, walk);
        if (sd > 0) F.psi = lerp(F.psi, lerp(F.spsi, psiT, ease(F.u / 0.5)), sd);
        F.psiW = F.idle ? 0.6 : 1;
      } else {
        // TURNING ON THE SPOT: a planted foot pivots on its ball once the hip
        // has turned it as far as it goes
        const yH = yaw + (G.hy || 0);
        const tw = wrap(F.yaw - yH), TW = 0.55;
        if (Math.abs(tw) > TW) {
          const ny = yH + (tw > 0 ? TW : -TW);
          const bf = g.bf * g.s;
          const bx = F.x + Math.sin(F.yaw) * bf, bz = F.z + Math.cos(F.yaw) * bf;
          F.x = bx - Math.sin(ny) * bf; F.z = bz - Math.cos(ny) * bf; F.yaw = ny;
        }
        let psi = 0, cx = F.x, cz = F.z, cyaw = F.yaw;
        if (moving && !F.idle) {
          const cl = frac(c - TD[i]);
          const sp = clamp01(cl / (i ? duty1 : duty0));
          psi = stancePsi(M, sp, dir) * alongK;
          if (F.psL > 0) psi = Math.max(0, psi, F.psL * (1 - ease(sp / 0.26)));
        } else if (ch._gSt) {
          // a punch thrown off this foot: the heel comes up and the foot
          // turns on its ball (meleeposes asks; the ball stays where it is)
          psi = (i ? ch._gHeel1 : ch._gHeel0) || 0;
          const dy = (i ? ch._gTurn1 : ch._gTurn0) || 0;
          if (dy) {
            const bf = g.tf * g.s;                      // (the point the raised heel pivots on: ankleFrom)
            const bx = F.x + Math.sin(F.yaw) * bf, bz = F.z + Math.cos(F.yaw) * bf;
            cyaw = F.yaw + dy;
            cx = bx - Math.sin(cyaw) * bf; cz = bz - Math.cos(cyaw) * bf;
          }
        } else if (Math.abs(F.psi) > 0.004) {
          // STOPPED MID-STRIDE: the heel that was up comes down, it does not
          // snap flat the frame the body stops (the hips dropped with it)
          psi = dt > 0 ? damp(F.psi, 0, 12, dt) : F.psi;
        }
        F.psi = psi; F.psiW = 1; F.cx = cx; F.cz = cz; F.cyaw = cyaw;
        /* A FOOT DOES NOT STAND IN THE FLOOR. A planted foot keeps the height
           it touched down at until its next step. The body's root takes a
           rise the frame it is over it (moves.feet: onto a 14 cm slab, up a
           tread, lifted onto a storey), so a foot planted before that stood
           UNDER the new floor and the hips came down to reach it: the legs
           sunk to the shins in a lobby floor, and for a man standing still
           (a guard holding a gun on you does not step) it never ended. When
           the root has moved up or down, the floor under each planted foot
           is asked again and a foot found inside it is stood on top of it.
           (Only up, and only to a step above the root: a foot planted on a
           lower tread stays on its tread, and a table top is not a floor.) */
        if (!G.tread && (!is(F.py0) || Math.abs(grp.position.y - F.py0) > 0.02)) {
          F.py0 = grp.position.y;
          const gy = groundY(F.x, F.z, grp.position.y + 0.6);
          if (gy != null && gy > F.y + 0.005 && gy <= grp.position.y + 0.25) F.y = gy;
        }
        ankleFrom(g, cx, F.y, cz, cyaw, psi, _ank);
        F.ax = _ank.x; F.ay = _ank.y; F.az = _ank.z;
      }
    }

    // A turn tighter than one stride can carry the outside ankle across
    // the standing leg. Pivot on the ball at the limit of a natural stance.
    // Move the contact with it so the rocker and wall solves agree.
    // During a figure eight, instantaneous yaw passes through zero while
    // the foot is still swinging across the old arc. Release the constraint
    // over a step, not in the middle of the direction change.
    const turning = Math.max(Math.abs(G.yawRate), Math.abs(G.bend));
    G.pivot = Math.max(turning, (G.pivot || 0) - 9 * dt);
    const pivot = sstep(1.3, 3.3, G.pivot);
    if (pivot > 0 && !G.stair) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      for (let i = 0; i < 2; i++) {
        const F = G.feet[i], side = SIDE[i];
        const dx = F.ax - grp.position.x - G.ox, dz = F.az - grp.position.z - G.oz;
        const lateral = dx * cy - dz * sy, fore = dx * sy + dz * cy;
        let x = lerp(lateral, clamp(lateral * side, 0.065*g.Lw, 0.245*g.Lw) * side, pivot), z = fore;
        // Reaching for a rapidly moving target can put the whole step into
        // the last two samples. Limit the ankle path before solving the
        // knee, keeping the contact height for the stance and floor checks.
        if (dt > 0 && F.turnAt === ch._gvN && is(F.turnX)) {
          const vx = x - F.turnX, vz = z - F.turnZ;
          const len2 = vx*vx + vz*vz, maxStep = dt * (4 + Math.min(G.v, 8) * 1.23);
          if (len2 > maxStep * maxStep) {
            const scale = maxStep / Math.sqrt(len2);
            x = F.turnX + vx * scale; z = F.turnZ + vz * scale;
          }
        }
        F.turnAt = (ch._gvN | 0) + 1; F.turnX = x; F.turnZ = z;
        const mx = cy * (x - lateral) + sy * (z - fore);
        const mz = cy * (z - fore) - sy * (x - lateral);
        F.ax += mx; F.az += mz;
        if (!F.sw) {
          F.cx += mx; F.cz += mz;
          F.x += mx; F.z += mz;
        }
      }
    }
    const cam = CBZ.camera?.position;
    const walls = CBZ.game?.mode === "city" && CBZ.sweepCircle && want && !G.tread &&
      (ch === CBZ.playerChar || !cam || grp.position.distanceToSquared(cam) < 24 * 24) &&
      nearWall(G, grp.position, g.Lw + g.D*g.s + 0.35);
    if (walls) for (let i = 0; i < 2; i++) clearWall(grp.position, G.feet[i], g);

    // ---- the hips come down as far as the planted legs need ----
    // (any travel: a side-step's and a backpedal's trailing foot comes up on
    // its toe like a walk's, where the foot points the way the hips went)
    const canRoll = true;
    _n.nyaw = yaw;
    // the weight over the stance foot (sideways), metres -> model units
    let shift = 0;
    if (!G.carried) {
      let n = 0, sx = 0, on = 0; const wt = moving ? 0 : ch._wt || 0, own = wt < 0 ? 0 : 1;
      for (let i = 0; i < 2; i++) {
        if (G.feet[i].sw) continue;
        ankleModel(ch, G, G.feet[i], _q);
        sx += _q.x; n++; if (i === own) on = _q.x;
      }
      let tgt = n ? (sx / n) * (n === 1 ? lerp(0.30, 0.10, M.wRun) : 0.12) * (1 - 0.5 * G.aimK) : 0;
      if (wt) tgt = lerp(tgt, on * 0.80, Math.abs(wt));       // (waiting: right over the leg he stands on)
      // walking it is over that foot in the middle of the stance, not at the end of it
      const wS = moving ? (1 - M.wRun) * (1 - G.lat) : 0;
      if (wS > 0) tgt = lerp(tgt, -Math.cos(TAU * (c - 0.05)) * neutralLat(ch, G, g) / g.s * 0.25 * (1 + 0.3 * (ch.gait && ch.gait.rock || 0)) * (1 - 0.5 * G.aimK), wS);
      G.shxT = damp(G.shxT || 0, tgt, moving ? lerp(9, 30, wS) : 5, dt);
      shift = G.shxT;
    }
    const shW = shift * W0;
    for (let i = 0; i < 2; i++) {
      const leg = i ? ch.parts.rl : ch.parts.ll;
      _hip[i].x = leg.position.x + shW; _hip[i].y = leg.position.y; _hip[i].z = leg.position.z;
    }
    let low0 = ((G.tread || G.carried ? (G.ry = NaN, 0) : risen(G, grp.position.y, dt)) + _n.sink) / g.s * W0;
    if (ch._gDip > 0 || G.dip > 0) {                 // (a blow has his knees give: systems/reactions.js kneesGive)
      const d = ch._gDip > 0 ? (g.T + g.S) * (1 - Math.cos(0.5 * Math.min(1.6, ch._gDip + 0.15))) : 0;
      G.dip = damp(G.dip || 0, d, d > (G.dip || 0) ? 26 : 14, dt); if (!d && G.dip < 0.001) G.dip = 0;
      ch._gDip = 0; low0 += G.dip * W0;
    }
    if (low0) { ch.body.position.y -= low0; ch.parts.ll.position.y -= low0; ch.parts.rl.position.y -= low0; _hip[0].y -= low0; _hip[1].y -= low0; }
    /* REACH: THE HEEL COMES UP BEFORE THE HIPS COME DOWN. A trailing foot
       the straight leg can no longer reach used to be reached by lowering
       the whole body to it. A person's trailing foot rolls up onto its toe
       instead (that is what the heel rise is for) and, when even that runs
       out, it leaves the ground. So: the feet that cannot help themselves
       (the front foot, a foot coming in to land) say how far the hips must
       drop; the planted trailing foot is rolled up just far enough to need
       no more than that or a small allowance (5% of the leg: the dip a walk
       really has at double support); if it cannot make it at full pitch it
       is marked `over` and the clock above lifts it early. */
    // (the walk's own wave brings them down to the landing by itself: only what is under that is asked for early)
    const wave = moving && M.wRun < 1 ? Math.max(0, M.hTD * (G.wk || 0) / g.s + ch.bob) * (1 - M.wRun) : 0;
    let need = 0, rollI = -1, rollN = 0;
    for (let i = 0; i < 2; i++) {
      const F = G.feet[i];
      F.over = false;
      if (F.sw) {
        /* A STEP IS SAT INTO, NOT FALLEN INTO. The hips waited until the foot was
           nearly down and then came down for it in three frames, two centimetres
           a frame, twice a second. Where the foot will land is known from the
           moment it leaves, and so is how low the hips must be by then: they are
           let down over the second half of the swing. */
        const w1 = ease((F.u - 0.68) / 0.31), a1 = w1 > 0 ? (needOf(ch, G, g, i, F, true) - wave) * w1 : 0, w2 = sstep(0.80, 1, F.u), a2 = w2 > 0 ? needOf(ch, G, g, i, F) * w2 : 0;
        need = Math.max(need, a1, a2);
        continue;
      }
      let dn = needOf(ch, G, g, i, F);
      /* A FOOT THE HIPS CANNOT REACH IS NOT STOOD ON. The hips come down for
         a planted foot as far as 45% of the hip height. A foot that asks for
         most of that on level ground is not a foot on a lower tread, it is a
         foot left somewhere it should not be (under the floor, or behind a
         body that was shoved or slid without stepping), and the drop drew a
         man with straight legs sunk to the shins in a lobby floor. Such a
         foot is first stood back on the floor under it; if it still cannot
         be reached it is picked up and put down under him, the way a person
         does, instead of the hips sinking to it. */
      if (dn > 0.22 * g.hipY) {
        const q = G.tread ? null : groundY(F.x, F.z, grp.position.y + 0.6);
        if (q != null && q > F.y + 0.02 && q <= grp.position.y + 0.25) {
          F.y = q;
          ankleFrom(g, F.cx != null ? F.cx : F.x, F.y, F.cz != null ? F.cz : F.z, F.cyaw != null ? F.cyaw : F.yaw, F.psi || 0, _ank);
          F.ax = _ank.x; F.ay = _ank.y; F.az = _ank.z;
          dn = needOf(ch, G, g, i, F);
        }
        if (dn > 0.40 * g.hipY && !G.feet[1 - i].sw) {
          liftFoot(F, 0.26 * Math.sqrt(g.Lw / 0.665), F.psi);
          F.idle = true; F.ur = 1 / F.dur;
          continue;
        }
      }
      // (the planted foot furthest behind the hip, flat or already rolling up)
      if (canRoll && !F.idle && F.psi >= 0 && _n.nz < -0.10 * g.hipY && dn > rollN) {
        if (rollI >= 0) need = Math.max(need, rollN);
        rollI = i; rollN = dn;
        continue;
      }
      if (dn > 0) need = Math.max(need, dn);
    }
    if (rollI >= 0) {
      const F = G.feet[rollI], leg = rollI ? ch.parts.rl : ch.parts.ll;
      const allow = Math.max((moving && dir > 0 && alongK > 0.6 ? 0.05 : 0.016) * g.hipY, need);          // (pulled up or turning: up on that toe until he brings it to the other)
      let dn = rollN;
      if (moving && dir > 0 && alongK > 0.6) {
        // (how far it rolls is the knee's to say, below, over the hips as they then stand)
        const fl = (leg.userData.foot && leg.userData.foot.userData.flex) || FLEX, p0 = F.psi;
        rollTo(g, F, Math.max(p0, 1.00));
        dn = needOf(ch, G, g, rollI, F);
        F.over = dn > allow + 0.012 * g.hipY;
        rollTo(g, F, p0);
      } else if (dn > allow) {
        const fl = (leg.userData.foot && leg.userData.foot.userData.flex) || FLEX;
        const pMax = Math.min(1.15, Math.max(fl[1], 0.30) + 0.45);
        const p0 = F.psi;
        if (p0 < pMax) {
          rollTo(g, F, pMax);
          dn = needOf(ch, G, g, rollI, F);
          if (dn > allow) F.over = dir > 0 && dn > allow + 0.012 * g.hipY;
          else {
            // the least pitch that makes the reach (the need falls as the heel rises)
            let lo = p0, hi = pMax;
            for (let it = 0; it < 7; it++) {
              const mid = (lo + hi) * 0.5;
              rollTo(g, F, mid);
              if (needOf(ch, G, g, rollI, F) > allow) lo = mid; else hi = mid;
            }
            rollTo(g, F, hi);
            dn = needOf(ch, G, g, rollI, F);
          }
        } else F.over = dir > 0 && dn > allow + 0.012 * g.hipY;
      }
      /* A RUNNER'S FOOT LEAVES. At push-off the straight leg is a centimetre or two short in its last picture on the ground, and
         the hips, on their way up, were pulled down to it for that one picture: everybody who ran was jerked at every step. */
      if (moving && dir > 0) dn *= 1 - M.wRun;
      if (dn > 0) need = Math.max(need, dn);
    }
    // (on the level no foot is worth a squat, walking or running: past that it comes away, on its toe. Level is as deep as he goes into sand or snow)
    const lay = grp.position.y - _n.sink, level = !G.stair && Math.abs(G.grad) < 0.12 && Math.abs(G.feet[0].y - lay) < 0.06 && Math.abs(G.feet[1].y - lay) < 0.06;
    need = Math.min(need, g.hipY * (level && moving ? 0.06 : 0.45));
    // (he is let down, never dropped: 0.8 m/s, as a man going down on a bent knee)
    // (and sets off and stops as a weight does: it went from nothing to 0.8 m/s in one picture)
    if (dt > 0 && !G.cut) {
      const w = 40, x = G.drop - need, e = Math.exp(-w * dt), q = ((G.dropV || 0) + w * x) * dt, top = 0.8 / g.s;
      G.dropV = clamp(((G.dropV || 0) - w * q) * e, -top, top); G.drop = Math.max(0, clamp(need + (x + q) * e, G.drop - top * dt, G.drop + top * dt));
    } else { G.drop = need; G.dropV = 0; G.cut = false; }
    const dropW = G.drop * W0;
    ch.body.position.y -= dropW; ch.body.position.x += shW;
    G.shy = -dropW - low0; G.shx = shW;
    for (let i = 0; i < 2; i++) _hip[i].y -= dropW;
    ch.parts.ll.position.y -= dropW; ch.parts.rl.position.y -= dropW;
    ch.parts.ll.position.x += shW; ch.parts.rl.position.x += shW;

    // ---- solve the legs (in the hips' yawed frame) ----
    ch._gvN = (ch._gvN | 0) + 1;
    const HY = G.hy || 0; _n.cH = Math.cos(HY); _n.sH = Math.sin(HY);
    for (let i = 0; i < 2; i++) {
      const F = G.feet[i], leg = i ? ch.parts.rl : ch.parts.ll, low = leg.userData.low;
      let psi = F.psi;
      ankleModel(ch, G, F, _p);
      ikTo(i, g);
      /* THE ANKLE DECIDES THE ROLL. A planted foot's pitch must be one the
         ankle can make over this shin (the shoe's own range: a work boot
         barely flexes): when the shin leans past it the HEEL HAS TO RISE (late
         stance), and a foot planted far ahead of a stiff ankle lands with
         its toes higher (heel strike). The ankle solve draws exactly this
         pitch, so the pivot the ankle was placed from is the pivot drawn. */
      if (!F.sw) {
        // (a boot's authored range is how far its shaft lets the foot HANG;
        // the ankle inside it still dorsiflexes ~17 degrees under a stance)
        const fl = (leg.userData.foot && leg.userData.foot.userData.flex) || FLEX;
        const dorsi = Math.min(fl[0], -0.29), plant = Math.max(fl[1], 0.30);
        /* (The shin was taken as it stood, and that is a circle: the heel rises,
           the ankle comes nearer, the knee bends, the shin leans further, the heel
           must rise. Under ~26 degrees of knee it has no rest, and the leg jumped
           between two answers. The line from hip to ankle does not care about the
           knee; what the knee adds to it is taken only where the circle closes.) */
        for (let it = 0; it < 3; it++) {
          const ln = Math.atan2(g.S * Math.sin(_ik.k), g.T + g.S * Math.cos(_ik.k)), kk = _ik.k - ln;
          const shin = _ik.th + ln + Math.max(0.12, kk - 0.12 * (1 - sstep(0.7, 1.3, _ik.k))) + (mdl.rotation.x || 0);
          const lo = shin + dorsi + 0.012, hi = shin + plant + (F.psL > 0 ? 0.24 : 0) - 0.012;
          const want = lo > hi ? (lo + hi) / 2 : clamp(psi, lo, hi);
          if (Math.abs(want - psi) < 1e-4) break;
          psi = rollOn(ch, G, g, F, i, want);
        }
        if (!G.stair) G.tdp = 0; else if (moving && !F.idle && F.pcl < 0.06) G.tdp = psi;
        if (moving && !F.idle && dir > 0 && alongK > 0.6 && is(F.pcl)) {
          const least = stanceKnee(M, clamp01(F.pcl / (i ? duty1 : duty0))) * alongK;
          if (_ik.k < least && _p.z < _hip[i].z) {
            // (up on his toe as far as an ankle pushes off over a shin that leans that far: ~60 degrees at a walk)
            const ln = Math.atan2(g.S * Math.sin(_ik.k), g.T + g.S * Math.cos(_ik.k));
            let lo = psi, hi = Math.max(psi, clamp(_ik.th + ln + plant + 0.12, plant + 0.30, 1.10));
            psi = rollOn(ch, G, g, F, i, hi);
            if (_ik.k > least) { for (let it = 0; it < 7; it++) { const mid = (lo + hi) * 0.5; psi = rollOn(ch, G, g, F, i, mid); if (_ik.k < least) lo = mid; else hi = mid; } psi = rollOn(ch, G, g, F, i, hi); }
            // (as far up on his toe as a foot goes and the leg still at a stretch: it leaves now, he does not hang on it)
            else if (_ik.k < 0.75 * least && F.pcl > 0.82 * (i ? duty1 : duty0)) F.over = true;
          }
          // A KNEE THAT HAS BEGUN TO FOLD GOES ON FOLDING: he speeds up and is off this foot sooner than it
          // was timed, and the leg was drawn out straight after it for the last two frames, to fold in the next
          const hold = Math.min(F.kn || 0, least) * (1 - M.wRun);
          if (_ik.k < hold - 0.002 && F.pcl > 0.6 * (i ? duty1 : duty0) && _p.z < _hip[i].z) {
            const tx = _p.x - _hip[i].x, ty = _p.y - _hip[i].y, tz = _p.z - _hip[i].z, f = reachAt(g, hold) / Math.max(1e-6, Math.sqrt(tx * tx + ty * ty + tz * tz));
            _p.x = _hip[i].x + tx * f; _p.y = _hip[i].y + ty * f; _p.z = _hip[i].z + tz * f; ikTo(i, g);
            toWorld(ch, G, _p.x, _p.y, _p.z, _q); F.ax = _q.x; F.ay = _q.y; F.az = _q.z; F.over = true;
          }
        }
      } else if (moving && !F.idle && dir > 0) {
        // in the air: no straighter than a swinging leg is
        // (from the bend he left the ground with)
        const tx = _p.x - _hip[i].x, ty = _p.y - _hip[i].y, tz = _p.z - _hip[i].z, d = Math.sqrt(tx * tx + ty * ty + tz * tz);
        // (a walker's shin swings out and is caught before the knee is straight: it is, as the heel comes down)
        const least = (lerp(F.klo, swingKnee(F.u), ease(F.u / 0.40)) * wR + Math.max((F.klo - 0.07) * (1 - ease(F.u / 0.35)), 0.19 * (1 - ease((F.u - 0.76) / 0.24))) * (1 - wR)) * alongK + 0.07, k2 = more(_ik.k, least, F.u < 0.5 ? 0.14 * wR + 0.02 : 0.14 * (1 - 0.8 * ease((F.u - 0.76) / 0.24) * (1 - wR)));
        if (k2 > _ik.k + 1e-4) { const f = reachAt(g, k2) / Math.max(d, 1e-6); _p.x = _hip[i].x + tx * f; _p.y = _hip[i].y + ty * f; _p.z = _hip[i].z + tz * f; ikTo(i, g); }
      }
      let th = clamp(_ik.th, -LEG_LIMITS.flex, LEG_LIMITS.ext);
      const fresh = is(F.kn) && dt > 0 && dt < 0.12 && F.knAt === ch._gvN - 1;
      /* A THIGH AT THE END OF ITS RANGE STAYS AT THAT END. A foot somewhere no leg
         goes to (up behind him, for the frames until it is picked up and put down)
         asks for an angle the other side of straight up, and one frame's answer
         was "all the way back", the next one's "all the way forward": a hundred
         and sixty degrees apart. He keeps the end he is at. */
      if (fresh && is(F.th) && (_ik.th > LEG_LIMITS.ext || _ik.th < -LEG_LIMITS.flex)) {
        const back = Math.abs(wrap(_ik.th - LEG_LIMITS.ext)) + (F.th > -0.79 ? 0 : 0.7), fore = Math.abs(wrap(_ik.th + LEG_LIMITS.flex)) + (F.th > -0.79 ? 0.7 : 0);
        th = back < fore ? LEG_LIMITS.ext : -LEG_LIMITS.flex;
      }
      let ab = clamp(_ik.ph * SIDE[i], -LEG_LIMITS.add, LEG_LIMITS.abd) * SIDE[i];
      // A short-radius reversal can flip the requested abduction in a
      // single sample, even though the knee and forward swing have limits.
      if (pivot && fresh && is(F.ab)) ab = clamp(ab, F.ab - 13 * dt, F.ab + 13 * dt);
      F.ab = ab;
      let kn = clamp(_ik.k, 0, LEG_LIMITS.knee);
      /* A KNEE HAS A TOP SPEED. A leg at full stretch is a corner of the solve:
         the foot goes three centimetres and the knee has to go thirty degrees,
         so at every toe-off of a run it was dead straight in one frame and
         fifty degrees bent in the next. It bends as fast as a sprinter's; until
         it has caught up the leg is a little long along the same line from hip
         to ankle, and the foot trails its path by a frame. */
      if (fresh) {
        const most = (F.sw ? 24 : 34) * dt, d = kn - F.kn;
        if (Math.abs(d) > most) {
          const k2 = F.kn + Math.sign(d) * most;
          th = clamp(th + ankleLine(g, kn) - ankleLine(g, k2), -LEG_LIMITS.flex, LEG_LIMITS.ext); kn = k2;
        }
      }
      // (and a hip its own: a sprinter's thigh goes ~14 rad/s, this is twice that)
      const thighStep = 28 * dt;
      if (fresh && is(F.th)) th = clamp(th, F.th - thighStep, F.th + thighStep);
      F.kn = kn; F.knAt = ch._gvN; F.th = th;
      // the hip's yaw is outermost (about the vertical at the joint): YXZ.
      // With no yaw the two orders are the same rotation, so a writer that
      // assumes XYZ is unaffected; the order goes back when the gait lets go.
      if (leg.rotation.order !== "YXZ") leg.rotation.order = "YXZ";
      // (one Euler write per joint: each channel write re-derives the quaternion)
      if (W0 >= 0.999) {
        leg.rotation.set(th, HY, ab);
        low.rotation.set(kn, 0, 0);
      } else {
        const lr = leg.rotation, kr = low.rotation;
        lr.set(lerp(lr.x, th, W0), lerp(lr.y, HY, W0), lerp(lr.z, ab, W0));
        kr.set(lerp(kr.x, kn, W0), lerp(kr.y, 0, W0), lerp(kr.z, 0, W0));
      }
      leg.scale.y = 1;
      if (walls && W0 >= 0.98) clearKnee(ch, leg, low, g);
      // THE FOOT, EXACTLY: its heading on the ground (a planted foot keeps it
      // through a turn), its rocker pitch, its sole level across. Composed as
      // a world orientation and brought into the shin's frame, because an
      // Euler "undo the hip roll" about a foot pitched up on its ball swings
      // the ball sideways along the floor. (At partial weight the ankle solve
      // blends it, see footPitch.)
      const foot = leg.userData.foot;
      let pitch = F.psi;
      if (F.sw && foot) {
        /* A SWINGING FOOT HANGS FROM ITS SHIN. It was held level with the ground
           through the whole swing, with the shin laid back sixty degrees behind
           the knee: an ankle folded up to eighty-five, and the leg came out
           through the back of the shoe. It goes with the shin (an ankle pulls the
           toes up ~28 degrees and no further, in a boot ~19), as far as the toes clear the floor. */
        const shin = th + kn + (mdl.rotation.x || 0), free = (F.ay - lerp(F.y, F.ty, F.u)) / g.s - g.ha - 0.028 * Math.min(1, F.u * 5);
        const give = clamp(0.20 - ((foot.userData.flex || FLEX)[0]), 0.30, 0.49) * (F.fl > 0 ? 1 - F.fl * (1 - ease(F.u / 0.4)) : 1);      // (a boot's shaft gives less than a sandal)
        const hang = Math.min(shin - give, Math.asin(clamp(free / g.tf, -1, 1)));
        if (hang > pitch) pitch = more(hang, pitch, 0.12);
      }
      if (foot && W0 >= 0.98 && THREE()) footOrient(foot, yaw, leg, low, F.sw ? F.yaw : F.cyaw, pitch);
    }
    ch._gFootW = W0;
    ch._gFeetNow = false;
  }
  // foot local = (shin world)^-1 * (heading, pitch); the rig's group and
  // model carry only a yaw and a scale while the gait owns the legs
  let _fq = null;
  function THREE() { return W.THREE; }
  function footOrient(foot, yaw, leg, low, fyaw, psi) {
    const T3 = W.THREE;
    if (!_fq) _fq = { p: new T3.Quaternion(), w: new T3.Quaternion(), e: new T3.Euler(), y: new T3.Vector3(0, 1, 0), x: new T3.Vector3(1, 0, 0), t: new T3.Quaternion() };
    const Q = _fq;
    // parent (the knee group) in the world: yaw * leg * knee
    Q.p.setFromAxisAngle(Q.y, yaw);
    Q.p.multiply(leg.quaternion).multiply(low.quaternion);
    // wanted: heading, then pitch about the foot's own lateral axis (+ toes down)
    Q.w.setFromAxisAngle(Q.y, fyaw);
    Q.t.setFromAxisAngle(Q.x, psi);
    Q.w.multiply(Q.t);
    foot.quaternion.copy(Q.p.invert().multiply(Q.w));
  }
  /* WHAT THE FOOT LEAVES IN THE GROUND (systems/ground_marks.js), at the very
     place it came down: x, y, z the middle of the sole. */
  function mark(ch, g, i, x, y, z, yaw, v) {
    const M = CBZ.marks, foot = (i ? ch.parts.rl : ch.parts.ll).userData.foot;
    if (!M || y < -100) return;                                    // (the bodies walks are practised on stand far below)
    M.print(foot && foot.userData.style === "bare" ? "bare" : "shoe", x, y, z, yaw, 0.95 * g.D * g.s,
      1 + 0.3 * clamp01((v - 3) / 3), ch === CBZ.playerChar ? 0 : 1, -SIDE[i]);
  }
  function touchdown(ch, G, g, F, i) {
    const step = !F.idle || G.moving;                              // (else he only sorts his feet out)
    // the swing's own last target is the contact (no pop)
    F.sw = false; F.u = 0; F.idle = false; F.over = false;
    if (F.bp) { F.bp = false; if (CBZ.bodyParts) CBZ.bodyParts.count("feet"); }
    F.x = F.tx; F.z = F.tz; F.y = F.ty; F.yaw = F.tyaw;
    // a landing that came before the swing asked the floor (the cycle came
    // round early) took the slope's guess: the sole lands ON the floor there
    const ry = ch.group.position.y;
    const gy = G.tread ? null : groundY(F.x, F.z, ry + 0.6);
    if (gy != null && Math.abs(gy - ry) < 0.7 && (!F.tyOk || gy > F.y)) F.y = gy;
    F.py0 = ry;
    if (step) { G.steps = (G.steps | 0) + 1; G.stepSide = SIDE[i]; }
    if (!G.tread) { const c = (g.tf - g.hb) / 2 * g.s; mark(ch, g, i, F.x + Math.sin(F.yaw) * c, F.y, F.z + Math.cos(F.yaw) * c, F.yaw, G.v); }
  }
  // the foot pitch for ankleSolve: { psi (world, + toes down), w } or null
  const _fp = { psi: 0, w: 0 };
  function footPitch(ch, i) {
    const G = ch && ch._gv;
    if (!G || !(ch._gFootW > 0)) return null;
    const F = G.feet[i];
    _fp.psi = F.psi; _fp.w = ch._gFootW * F.psiW;
    return _fp;
  }
  // which feet are on the ground (tools, footstep sounds)
  function contacts(ch) {
    const G = ch && ch._gv;
    if (!G || !(ch._gFootW > 0)) return null;
    return G.feet;
  }
  // forget the feet (teleport, spawn, clip bake): the next frame plants them under the body
  function reset(ch) {
    const G = ch && ch._gv;
    if (!G) return;
    if (ch.body && (G.shx || G.shy)) { ch.body.position.x -= G.shx; ch.body.position.y -= G.shy; }
    G.shx = G.shy = 0;
    G.init = false; G.px = NaN; G.vx = 0; G.vz = 0; G.v = 0; G.vf = 0; G.pivot = G.bend = G.yawRate = 0;
    G.still = 0; G.tread = false; G.ox = 0; G.oz = 0; G.moving = false; G.drop = 0; G.far = false;
  }

  /* ---- HOW THIS ONE WALKS: CBZ.walkStyle --------------------------------------
     What a body is built like comes with it (character.js profile.gait: a woman's
     hips, a child's patter). What the years, the weight, the shoes, the trade and
     the day have made of it is one of the walks below, laid over that. The list is
     finite and every record is made once (ch.gait), so people who walk alike still
     share one walk (share, below, goes by that record).
       CBZ.walkStyle.know(ch, { age, tough, tired, posh, hurry, drunk, soldier, style, seed })
                                 what somebody who knows him can say (0..1, years, a name)
       CBZ.walkStyle.pace(ch)    the speed he walks at when nobody hurries him, m/s
       CBZ.walkStyle.stroll(ch, v)   the same for a game that has a speed of its own for him:
                                 v says how brisk he is among its people, never more than v
     With it comes how he stands (ch.standWay, entities/poses.js), if nobody has dealt that.
     Nobody has to say anything: a body nobody introduced is read off its build, its
     shoes and its years when it takes its first step.
     step armAmp sway yaw hipYaw toes clear bounce multiply the build's own; the rest are
     added: soft (knees, rad), wide (feet apart), toe (turned out, rad), rock (the chest
     over each foot), armOut elbow bend look (rad: arms off the body, elbows, stoop, chin
     down), armL armR (one arm that hangs), reel (he cannot hold a line). */
  const WALK0 = { toes: 1, clear: 1, soft: 0, wide: 0, toe: 0, rock: 0, hipYaw: 1, armOut: 0, armL: 1, armR: 1, elbow: 0, bend: 0, look: 0, bounce: 1, reel: 0 };
  const WALKS_LIKE = {
    easy: { pace: 1.36 },
    brisk: { pace: 1.62, step: 1.05, armAmp: 1.2, elbow: 0.16, bend: 0.045, yaw: 1.1, toes: 1.05 },
    amble: { pace: 1.10, armAmp: 0.8, soft: 0.03, toe: 0.05, rock: 0.35, toes: 0.85, bend: 0.01, look: 0.05 },
    loose: { pace: 1.36, bounce: 1.35, yaw: 1.35, armAmp: 1.15, rock: 0.6, soft: 0.03, toe: 0.05, armOut: 0.02 },
    prim: { pace: 1.32, step: 0.97, armAmp: 0.72, bend: -0.04, look: -0.04, sway: 0.85, yaw: 0.8, elbow: 0.08 },
    tough: { pace: 1.24, rock: 1.1, yaw: 1.7, armOut: 0.13, armAmp: 0.92, elbow: 0.14, toe: 0.10, wide: 0.18, bend: -0.025, look: -0.03, bounce: 1.1 },
    heavy: { pace: 1.08, step: 0.94, wide: 0.34, toe: 0.13, rock: 1.35, sway: 0.75, yaw: 1.35, armOut: 0.10, armAmp: 0.78, elbow: 0.14, clear: 0.8, toes: 0.8, soft: 0.015, bounce: 0.8, bend: -0.02 },
    heels: { pace: 1.18, step: 0.93, wide: -0.20, toes: 0.45, sway: 1.3, hipYaw: 1.55, yaw: 1.1, toe: -0.07, clear: 1.2, soft: 0.02, bend: -0.035 },
    elder: { pace: 1.06, step: 0.93, toes: 0.65, clear: 0.6, soft: 0.06, bend: 0.08, look: 0.07, armAmp: 0.7, yaw: 0.72, sway: 0.75, elbow: 0.14, wide: 0.06, toe: 0.04, bounce: 0.85 },
    old: { pace: 0.78, step: 0.84, toes: 0.30, clear: 0.30, soft: 0.14, bend: 0.20, look: 0.15, armAmp: 0.45, yaw: 0.5, sway: 0.5, elbow: 0.30, wide: 0.14, toe: 0.07, bounce: 0.6, rock: 0.3 },
    tired: { pace: 1.00, step: 0.95, toes: 0.6, clear: 0.45, soft: 0.06, bend: 0.11, look: 0.20, armAmp: 0.55, yaw: 0.7, rock: 0.5, elbow: -0.05, bounce: 1.15, armOut: -0.01 },
    march: { pace: 1.50, step: 1.05, armAmp: 1.25, elbow: -0.05, sway: 0.65, yaw: 0.95, bend: -0.035, look: -0.05, wide: -0.04, toes: 1.05 },
    boots: { pace: 1.20, toe: 0.09, wide: 0.18, rock: 0.55, soft: 0.03, armOut: 0.07, sway: 0.8, toes: 0.8, step: 0.98, yaw: 1.1 },
    drunk: { pace: 0.92, step: 0.86, wide: 0.44, toe: 0.12, rock: 1.5, soft: 0.07, bend: 0.05, look: 0.12, armOut: 0.13, armAmp: 0.7, elbow: 0.12, toes: 0.6, clear: 0.8, reel: 1 },
  };
  // ...and within a walk nobody's is quite the next man's: the reach of the arms, the
  // turn of the shoulders, the feet, the one arm that swings less
  const OWN = [{ armAmp: 0.86, yaw: 0.9, toe: -0.03, armR: 0.72 }, { }, { armAmp: 1.15, yaw: 1.12, toe: 0.04, armL: 0.8 }];
  const _walkIds = new WeakMap(), _likes = new Map(); let _walkId = 0, _met = 0;
  function walkLike(base, id, own) {
    if (!_walkIds.has(base)) _walkIds.set(base, ++_walkId);
    const key = _walkIds.get(base) + id + own;
    let R = _likes.get(key);
    if (!R) {
      const S = WALKS_LIKE[id], O = OWN[own]; R = Object.assign({}, WALK0, base);
      for (const L of [S, O]) for (const k in L) R[k] = k === "pace" ? L[k] : k in WALK0 && WALK0[k] === 0 ? (R[k] || 0) + L[k] : (R[k] != null ? R[k] : 1) * L[k];
      R.id = id; R.own = own; R.plain = id === "easy" ? null : walkLike(base, "easy", 1); _likes.set(key, R);
      const kin = _walkIds.get(base) + id; if (!_likes.has(kin)) _likes.set(kin, ++_walkId); _walkIds.set(R, _likes.get(kin));          // (from 20 m off the three are one walk: share)
    }
    return R;
  }
  // (nobody's is worse than his body: a lone player is an ordinary walker, whatever the dice say)
  function yearsOf(ch, f) {
    const L = ch.look || NOTHING, h = L.hair | 0, a = h >> 16 & 255, b = h & 255;
    return f.age || L.age || ch.ageYears || (a > 125 && b > 105 && a - b < 45 ? 61 : 0);      // (grey hair, when nobody says)
  }
  function likeOf(ch, f, r) {
    const L = ch.look || {}, age = yearsOf(ch, f), ph = ch.physique || L.physique, shoe = ch._fw && ch._fw.style;
    if (f.style && WALKS_LIKE[f.style]) return f.style;
    if (f.drunk > 0.5) return "drunk";
    if (age >= 70) return "old";
    if (age >= 58) return "elder";
    if (ph === "obese" || ph === "heavy" || (ph === "big" || ph === "stocky") && r < 0.4) return "heavy";
    if (shoe === "court" || shoe === "platform") return "heels";
    if (f.soldier > 0.5) return "march";
    if (f.tired > 0.5) return "tired";
    if (f.tough > 0.55) return "tough";
    if (f.hurry > 0.5) return "brisk";
    if (f.posh > 0.6) return "prim";
    if (shoe === "combat") return "march";
    if (shoe === "cowboy") return "boots";
    if (ph === "muscular" && r < 0.5) return "tough";
    if (age && age < 27 && r < 0.45) return "loose";
    return r < 0.36 ? "easy" : r < 0.56 ? "amble" : r < 0.76 ? "brisk" : r < 0.86 ? "tired" : r < 0.94 ? "loose" : "prim";
  }
  const NOTHING = {};
  function know(ch, f) {
    if (!ch || !ch.parts) return null;
    f = f || NOTHING;
    const base = (ch.profile && ch.profile.gait) || ch._ws0 || (ch._ws0 = ch.gait) || WALK0;
    if (ch === CBZ.playerChar) ch._wsR = 0.2;
    else if (ch._wsR == null || f.seed != null) { const h = Math.sin((f.seed != null ? f.seed : ++_met) * 12.9898 + (ch.skinTone || 0) * 1e-5) * 43758.5453; ch._wsR = h - Math.floor(h); }
    const r = ch._wsR;
    if (ch.standWay === undefined && CBZ.stands) {
      const L = ch.look || NOTHING, d = Math.sin(r * 917.3) * 43758.5453;
      ch.standWay = ch === CBZ.playerChar ? "you" : f.soldier > 0.5 ? "easy" : CBZ.stands.wayOf(d - Math.floor(d), { kid: ch.child, age: yearsOf(ch, f), f: L.build === "f", hot: f.tough || 0, broke: f.tired > 0.5 });
      if (!ch.standSide) ch.standSide = r < 0.62 ? -1 : 1;
    }
    if (ch.child) { ch._ws = "child"; return ch.gait; }                     // (a child's walk is its years': the build has it)
    ch._ws = likeOf(ch, f, r);
    return (ch.gait = walkLike(base, ch._ws, ch === CBZ.playerChar ? 1 : Math.floor(r * 97) % 3));
  }
  function pace(ch) {
    if (!ch) return 1.36;
    if (ch._ws === undefined) know(ch);
    const g = ch.gait || WALK0, G = geo(ch);
    return (g.pace || 1.36) * (ch.child && G ? Math.max(0.45, Math.sqrt(G.Lw / 0.89)) * 0.95 : 1) * (0.95 + 0.1 * (ch._wsR || 0.5));
  }
  function stroll(ch, v) { return Math.min(v, pace(ch) * (ch.child ? 1 : 0.55 + 0.225 * v)); }
  CBZ.walkStyle = { know, pace, stroll, loadMul, list: WALKS_LIKE };

  /* ---- ONE WALK, MANY WALKERS: CBZ.gait.share(ch, speed, dt, small) --------
     A hundred people in the picture were a hundred walks worked out from
     nothing, sixty times a second, most of them at the same speed and many at
     the same point of the same stride. The walk is still animChar's, every
     pose of it: a spare body of his build walks it through once, on nobody's
     screen (below), and it is kept, by build, way of walking, speed and phase.
     Whoever is too small on the screen for it to matter whose stride it was
     takes it: the walk of his own kind, and until somebody has walked that one
     the plain one of his build. His own legs hang from his own hips and his own
     clock runs at his own speed.
     Only a plain walk is lent, and only to a plain walker: what he was doing
     when his own animChar last ran (ch._ab, ch._aa: which branch it took) and
     every flag that could change it since (PLAIN: tools/walk-share-check.mjs
     reads the pose code and fails if one is missing).
       share(ch, speed, dt, small)  one picture of him. small = false: his own
                                    walk, always. True when it was borrowed.
       borrow(ch, speed, dt, true)  the borrowed stride or nothing: for the
                                    pictures in which his mover does not step him.
       lendable(ch, speed)          would borrow() have one? (and if nobody has
                                    walked it yet, somebody goes and does)        */
  const PH = 28, DV = 0.3, TAKE_T = 0.25, WALKS = new Map();
  const PLAIN = ["pose", "sitting", "leanAt", "_lnK", "_wt", "seatRef", "surrender", "handsUp", "cuffed", "aimingPose", "aimLong", "aimHands", "adsK", "carryPose", "reachKind", "reachT", "typing",
    "pronePose", "lying", "airPose", "landPose", "slidePose", "skydiving", "riding", "mount", "driveSteer", "traversePose", "punchT", "kickT", "blockT", "blockHitT", "dodgeT",
    "staggerT", "freezeT", "koT", "koPose", "taserT", "swimming", "legGone", "legHurt", "kneelB", "kneelBoth", "crouch", "_carry", "_carryHome", "verbHold", "postureSink", "stanceZ", "armWear", "gait",
    "gaitDir", "_verbWalk", "_mountGo", "_mStep", "_mOwn", "_traverseRecover", "_proneFast", "limp", "stoop", "loadKg", "loadSide", "loadFore", "loadLean", "loadTip"];
  const BUSY = ["fall", "hitReact", "footStep", "gHit", "_hurt", "_jos"];                                       // (records that say `on`)
  /* (asked of everybody in every picture, so it is written out from the two lists: a name taken out of a list is looked up
     anew in every man it is read from. Where a page may not make functions, by the lists) */
  const made = (args, body, other) => { try { return new Function(...args, body); } catch (e) { return other; } };
  const noted = made(["ch", "w"], PLAIN.map((k, i) => "w[" + i + "]=ch." + k).join(";"), (ch, w) => { for (let i = 0; i < PLAIN.length; i++) w[i] = ch[PLAIN[i]]; });
  const asNoted = made(["ch", "w"], "return " + PLAIN.map((k, i) => "ch." + k + "===w[" + i + "]").join("&&"), (ch, w) => PLAIN.every((k, i) => ch[k] === w[i]));
  const notBusy = made(["ch"], "let r;" + BUSY.map((k) => "r=ch." + k + ";if(r&&r.on)return false;").join("") + "return true", (ch) => !BUSY.some((k) => ch[k] && ch[k].on));
  const idOf = (gk) => { if (!_walkIds.has(gk)) _walkIds.set(gk, ++_walkId); return _walkIds.get(gk); };
  function keyOf(ch, gk) { return (ch.headForm || "m") + (ch._wornLoad ? "~" + ch._wornLoad.id : "") + "|" + idOf(gk) + "|" + Math.round((ch.armOutZ || 0) * 50) + "|" + Math.round((ch.armWear || 0) * 50) + "|"; }
  function walkOf(ch) {
    if (ch._ws === undefined) know(ch);
    if (ch._walk && ch._walk.gait === ch.gait) return ch._walk;
    const P = ch.parts, L = ch.low, gk = ch.gait || PLAIN;
    if (!P || !L || !L.ll || !L.rl || !L.la || !L.ra || !ch.body) return null;
    // (the neck is not in it: who he looks at is his own, systems/facial.js)
    return (ch._walk = { nodes: [ch.body, P.la, P.ra, P.ll, P.rl, L.la, L.ra, L.ll, L.rl, P.ll.userData.foot, P.rl.userData.foot].filter(Boolean),
      key: keyOf(ch, gk), plain: gk.plain ? keyOf(ch, gk.plain) : null, was: new Array(PLAIN.length), gait: ch.gait,
      ok: false, on: false, from: null, left: 0, sp: -1, T: null, P: null, L: null, of: null, ofSp: -1 });
  }
  function plainly(ch) {
    if (ch.crouch || ch._cb > 0.01) return false;             // stable crouches also pass the flag-change test below
    if (ch.limp || ch.stoop || ch.gait && ch.gait.reel) return false;      // (a man bent by years outside, lame or drunk: his walk is not lent and he borrows none)
    if (ch._ease) return false;                              // (being blended out of something: his own until that is over)
    if (ch._say || ch._sy || ch.armGone || ch._hsK > 0.02) return false;       // (a hand that goes with his words, or on a stump)
    return notBusy(ch) && !(ch._mounts && ch._mounts.length);
  }
  // his walk at this pace (W.T) and the plain one (W.P). He keeps the pace he is in until he is well into the next.
  function paceOf(W, speed) {
    if (W.sp > 0 && Math.abs(speed / DV - W.sp) < 0.65 && speed > 0.25) return W.T;
    const sp = W.sp = Math.round(speed / DV), goes = speed > 0.25 && speed < 9;
    W.P = goes && W.plain ? walkAt(W.plain, sp) : null;
    return (W.T = goes ? walkAt(W.key, sp) : null);
  }
  function walkAt(key, sp) {
    let T = WALKS.get(key + sp); if (!T) WALKS.set(key + sp, T = { key, sp, fc: 0, at: new Array(PH), full: false, no: false, asked: 0, due: false, stays: false, t: 0 });
    return T;
  }
  // (a run that somebody has practised within half a metre a second of his: his own clock takes up the difference, no foot slides)
  function nearRun(key, sp) {
    for (let d = 1; d < 3; d++) for (let s = -d; s <= d; s += 2 * d) { const T = WALKS.get(key + (sp + s)); if (T && T.full) return T; }
    return null;
  }
  function lendable(ch, speed) {
    const W = walkOf(ch); if (!W || !W.ok) return false;
    const T = paceOf(W, speed), P = W.P; if (!T || !plainly(ch) || !asNoted(ch, W.was)) return false;
    if (T.full) { W.L = T; return true; }
    if (P && !P.full) ask(ch, P, ch.gait.plain, null, 1);
    ask(ch, T, ch.gait, null, P ? WANTED : 1);
    W.L = P && P.full ? P : W.sp >= RUN0 - 2 ? nearRun(W.plain || W.key, W.sp) : null; return !!W.L;
  }
  // (between: a picture between two of his steps, in which nobody has asked for the telephone at his ear)
  function borrow(ch, speed, dt, between) {
    if (!lendable(ch, speed)) return false;
    const W = ch._walk, T = W.L; T.t = CBZ.now;
    // (taken up, or another's at the same pace: out of the pose he is in)
    if (!W.on || W.of !== T && W.sp === W.ofSp) {
      W.from = keep(ch, W, ch._gv || W, W.from); W.left = TAKE_T; W.on = true; reset(ch);
      if (ch._hsY && ch.neck) ch.neck.rotation.y -= ch._hsY;
      ch._hsY = ch._jyD = 0;
    }
    W.of = T; W.ofSp = W.sp;
    const was = frac((ch.phase || 0) / TAU), phase = ch.phase = (ch.phase || 0) + T.fc * TAU * dt * speed / (T.sp * DV), is = frac(phase / TAU), c = is * PH, i = Math.floor(c) % PH, g = ch.group && ch._gG;
    if (g) for (let k = 0; k < 2; k++) if (is >= was ? was < TD[k] && is >= TD[k] : was < TD[k] || is >= TD[k]) {      // (his feet are lent, what they leave is his)
      const p = ch.group.position, yaw = ch.group.rotation.y, sx = Math.sin(yaw), cx = Math.cos(yaw), o = SIDE[k] * 0.10, f = 0.24 * g.s / 0.7;
      mark(ch, g, k, p.x + sx * f + cx * o, p.y, p.z + cx * f - sx * o, yaw, speed);
    }
    ch.breath += dt; ch._animAt = CBZ.now;
    if (!ch._lodExt && ch._autoLod) ch._autoLod();
    W.left = Math.max(0, W.left - dt);
    lend(ch, W, T.at[i], T.at[(i + 1) % PH], c - Math.floor(c), W.left / TAKE_T);
    if (ch._carry || ch._carryHome) CBZ.carry.arms(ch, dt, speed);       // (the arms that hold something hold it)
    strideFloor(ch, true);
    if (ch._skirtMesh && CBZ.skirtFollow) CBZ.skirtFollow(ch, dt);
    if (ch._wornKit && CBZ.wornKit && CBZ.wornKit.follow) CBZ.wornKit.follow(ch, dt);
    if (ch._carry || ch._carryLook) CBZ.carry.frame(ch, dt, between);
    return true;
  }
  function share(ch, speed, dt, small) {
    if (small && borrow(ch, speed, dt)) return true;
    const W = walkOf(ch);
    if (!W) { CBZ.animChar(ch, speed, dt); return false; }
    if (W.on) {
      // his own again: out of the pose he is drawn in (bodyfall.js rigEase), his feet planted where he is now
      if (CBZ.rigEase && ch.group) CBZ.rigEase(ch, ch.group);
      W.on = false; reset(ch);
    }
    CBZ.animChar(ch, speed, dt);
    W.ok = ch._ab === "locomotion" && ch._aa === "free swing" && plainly(ch);
    if (W.ok) noted(ch, W.was);
    return false;
  }
  // a pose, off the joints: each turn both ways it is written down, and where the hips are carried
  // (into: the sheet he wrote his last one on. A walk's own poses are kept for good, each on its own)
  function keep(ch, W, G, into) {
    const N = W.nodes, a = into && into.length === N.length * 8 + 7 ? into : new Float32Array(N.length * 8 + 7), b = ch.body.position; let k = 0;
    for (let n = 0; n < N.length; n++) {
      const q = N[n].quaternion, r = N[n].rotation;
      a[k++] = q.x; a[k++] = q.y; a[k++] = q.z; a[k++] = q.w; a[k++] = r.x; a[k++] = r.y; a[k++] = r.z; a[k++] = r.order === "YXZ" ? 1 : 0;
    }
    a[k++] = b.x - (ch._hipCompX || 0) - (G.shx || 0); a[k++] = b.y - (ch._hipCompY || 0) - (G.shy || 0); a[k++] = b.z - (ch._hipCompZ || 0);
    a[k++] = ch._pelvYaw || 0; a[k++] = G.shx || 0; a[k++] = G.shy || 0; a[k] = ch._pelvR || 0;     // (the hips dropped and shifted over the foot: the legs were solved for it)
    return a;
  }
  function _at(A, B, S, k, g, f, m, i) { const v = A[k + i] * g + B[k + i] * f; return S ? v * (1 - m) + S[k + i] * m : v; }
  function lend(ch, W, A, B, f, own) {                       // own: how much of the pose he came in is left
    const N = W.nodes, g = 1 - f, S = own > 0 && W.from && W.from.length === A.length ? W.from : null, m = S ? own * own * (3 - 2 * own) : 0; let k = 0;
    for (let n = 0; n < N.length; n++, k += 8) {
      const q = N[n].quaternion, r = N[n].rotation;
      const h = A[k] * B[k] + A[k + 1] * B[k + 1] + A[k + 2] * B[k + 2] + A[k + 3] * B[k + 3] < 0 ? -f : f;
      let x = A[k] * g + B[k] * h, y = A[k + 1] * g + B[k + 1] * h, z = A[k + 2] * g + B[k + 2] * h, w = A[k + 3] * g + B[k + 3] * h;
      let l = 1 / Math.sqrt(x * x + y * y + z * z + w * w), ex = A[k + 4] * g + B[k + 4] * f, ey = A[k + 5] * g + B[k + 5] * f, ez = A[k + 6] * g + B[k + 6] * f;
      if (S) {
        x *= l; y *= l; z *= l; w *= l;
        const s = S[k] * x + S[k + 1] * y + S[k + 2] * z + S[k + 3] * w < 0 ? -m : m, o = 1 - m;
        x = x * o + S[k] * s; y = y * o + S[k + 1] * s; z = z * o + S[k + 2] * s; w = w * o + S[k + 3] * s;
        l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
        ex = ex * o + S[k + 4] * m; ey = ey * o + S[k + 5] * m; ez = ez * o + S[k + 6] * m;
      }
      // (into the fields: the usual way works each out again from the other)
      q._x = x * l; q._y = y * l; q._z = z * l; q._w = w * l;
      r._order = A[k + 7] ? "YXZ" : "XYZ"; r._x = ex; r._y = ey; r._z = ez;
    }
    ch._hipCompX = ch._hipCompY = ch._hipCompZ = 0;
    const V = ch._gv, sx = _at(A, B, S, k, g, f, m, 4), sy = _at(A, B, S, k, g, f, m, 5);
    if (V) { V.shx = sx; V.shy = sy; }                       // (his to take out again: pre, reset)
    ch.body.position.set(_at(A, B, S, k, g, f, m, 0) + sx, _at(A, B, S, k, g, f, m, 1) + sy, _at(A, B, S, k, g, f, m, 2));
    ch._pelvYaw = _at(A, B, S, k, g, f, m, 3); ch._pelvR = _at(A, B, S, k, g, f, m, 6); CBZ.charPelvis(ch);
    CBZ.lockCharacterHips(ch); CBZ.charLegRoots(ch);
  }

  /* ..AND SOMEBODY HAS PRACTISED. Only the storm's crowd ever rehearsed. In the
     city and on the frontier every walk was waited for until somebody chanced to
     walk it for a second and a half at one even pace, which nobody does: of 48
     walks not one was ever lent, and everybody far off was worked out whole or
     his legs were held still to save it. Now whoever wants a walk nobody has
     walked asks for it, and a spare body goes and walks it: a hundredth of a
     second's work each, a little in every step, the most wanted first. One spare body a build (man,
     woman, boy or girl, child) walks all the ways of walking there are for it.
       expect(ch)   somebody is about. The third of one build, and the paces of a
                    street are walked for it, the plain way: on the spot behind the
                    loading card (a tenth of a second a build, three or four builds
                    a town; it was two milliseconds of every picture of the first
                    quarter of a minute), in pieces otherwise. A child has a build
                    of his own, and his walk is made if he is seen walking.
       practise(ch, gait) / practiseStep(n)   for whoever does the work himself, in
                    his own time (gait: the record of the man he practises for). */
  /* A WALK IS LEARNT WHEN IT IS KEPT TO, AND FORGOTTEN WHEN NOBODY WALKS IT. Whoever sets off goes through four or five
     paces in a second, and every one of them was practised his own way and kept for good, 13 KB apiece: of two minutes in two towns
     740 walks, for 180 people (2 Jan 2027). Now his own way of a pace is practised when it has been
     wanted for forty pictures, one man's or several's together; till then he has the plain one, as before. And one that
     nobody has borrowed for two minutes (half a minute when memory is short) goes, and is practised again when it is
     wanted. The plain walks of a street and the storm's own (expect, practise) stay. */
  const WANTED = 40; let swept = 0;
  function forget() {
    const now = CBZ.now; if (Math.abs(now - swept) < 10000) return; swept = now;
    const old = CBZ.memory && CBZ.memory.tight ? 30000 : 120000;
    for (const T of WALKS.values()) if (T.full && !T.stays && now - T.t > old) { T.full = false; T.at = new Array(PH); T.asked = 0; }
  }
  const asks = [], SP0 = 2, SP1 = 22;                                  // (practise: 0.6 to 6.6 m/s)
  const practised = new Set(), bodies = new Map(), STEPS = 16, ROUND = PH * 3;
  const expected = new Map(), STREET = 10, RUN0 = 12, RUN1 = 27;       // (a street: up to 3 m/s; who runs asks when he runs)
  let learner = null, walked = null, turn = null;
  function ask(ch, T, gait, body, late) {
    if (!body && !ch.look || T.full || T.no || ++T.asked < late || T.due) return;
    T.due = true; asks.push({ T, form: ch.headForm || "m", look: ch.look, gait, load: ch._wornLoad, armOutZ: ch.armOutZ, armWear: ch.armWear, body: body || null, n: 0, dt: 1 / 60, keep: 0 });
  }
  /* A SHARE OF ITS OWN IN EVERY STEP. It stood in the line of the pieces (core/loop.js) with whatever is only better made beforehand, behind
     every body, gun and shelf of a town coming in: after twenty seconds on the spot not one walk was there, and when the crowd
     ran, a hundred were worked out whole in every picture to save the millisecond that would have spared them. */
  CBZ.onUpdate && CBZ.onUpdate(0.065, function () {
    if (!turn && !asks.length) return;
    const t = performance.now(), ms = CBZ.cardUp ? 12 : 1.6; while (practiseStep(3) && performance.now() - t < ms);
  });
  function expect(ch) {
    if (!ch.look || !ch.parts) return;
    // (the plain walk of his build: which way he goes himself is dealt when he is dressed and takes his first step)
    const gait = ch.child ? ch.gait || PLAIN : walkLike((ch.profile && ch.profile.gait) || ch._ws0 || ch.gait || WALK0, "easy", 1), key = keyOf(ch, gait);
    const n = (expected.get(key) || 0) + 1; expected.set(key, n); if (n !== 3 && n !== 12) return;
    // (a dozen of one build is a crowd, and a crowd may have to run, all of it in the same moment: a run for every 0.75 m/s.
    //  Nobody had practised one when the first shot fell, so each of a hundred was worked out whole)
    const known = (sp) => { const T = walkAt(key, sp); T.stays = true; ask(ch, T, gait, null, 1); };
    if (n === 12) for (let sp = RUN0; sp <= RUN1; sp += 3) known(sp); else for (let sp = 1; sp <= STREET; sp++) known(sp);
    if (CBZ.cardUp) while (practiseStep(160));
  }
  function shareKey(ch) { const W = walkOf(ch); return W && !practised.has(W.key) ? W.key : null; }
  function practise(ch, gait) {
    if (gait) { ch.gait = gait; ch._ws = gait.id || "own"; }
    const W = walkOf(ch); if (!W || practised.has(W.key)) return ch;
    practised.add(W.key); ch._lodExt = true;
    for (let sp = SP0; sp <= SP1; sp++) { const T = walkAt(W.key, sp); T.stays = true; ask(ch, T, ch.gait, ch, 1); }
    return ch;
  }
  // a body for it: the one that walks for this build, put into this one's arms, load and way of walking
  function bodyFor(A) {
    let b = A.body || bodies.get(A.form);
    if (!b) { b = CBZ.makeCharacter && CBZ.makeCharacter(A.look); if (!b) { A.T.no = true; return null; } b._lodExt = true; bodies.set(A.form, b); }
    if (!A.body) {
      b.gait = A.gait === PLAIN ? undefined : A.gait; b._ws = A.gait.id || "own"; b.armOutZ = A.armOutZ; b.armWear = A.armWear;
      if (CBZ.wornKit && CBZ.wornKit.bear) CBZ.wornKit.bear(b, A.load);
      b._walk = null;
    }
    if (walkOf(b).key !== A.T.key) { A.T.no = true; return null; }      // (not the same walker after all)
    return b;
  }
  const warm = (A) => !!walked && walked.T.key === A.T.key && (A.body || bodies.get(A.form)) === walked.body;
  function weight(A) { return A.T.asked * (warm(A) ? 3 : 1); }       // (his warm body goes first)
  function next() {
    while (asks.length) {
      let k = 0; for (let i = 1; i < asks.length; i++) if (weight(asks[i]) > weight(asks[k])) k = i;
      const A = asks[k]; asks.splice(k, 1); if (A.T.full || A.T.no) continue;
      A.warm = warm(A); A.body = bodyFor(A); if (A.body) return A;
    }
    return null;
  }
  function done(T, no) { walked = no ? null : turn; turn = null; T.full = !no; T.no = !!no; T.due = false; T.t = CBZ.now; forget(); }
  function practiseStep(steps) {
    const A = turn || (turn = next()); if (!A) return asks.length > 0;
    const ch = A.body, T = A.T, g = ch.group, speed = T.sp * DV;
    // (one who has just walked another pace is warm: he only has to fall into this one)
    if (!A.n) { if (A.warm) A.n = 20; else { ch._gOn = 0; reset(ch); g.rotation.set(0, 0, 0); ch.phase = 0; } g.position.y = -500; A.keep = 40 + ROUND * (A.warm ? 1 : 2); }
    learner = ch;
    try {
      // at the pace of a real frame (its springs settle elsewhere in long steps), and
      // in time with the stride, so that every third step is one that is kept
      for (let i = 0; i < (steps || STEPS); i++) {
        if (A.n === 40) {
          const fc = ch._gv ? ch._gv.M.fc : 0; if (!(fc > 0)) { done(T, true); break; }
          A.dt = 1 / (fc * ROUND); ch.phase = Math.round(frac(ch.phase / TAU) * PH) / PH * TAU;
        }
        g.position.z += speed * A.dt; CBZ.animChar(ch, speed, A.dt); A.n++;
        if (A.n <= A.keep) continue;                            // (a man getting into his stride is not walking it yet)
        const G = ch._gv, c = frac((ch.phase || 0) / TAU) * PH, k = Math.round(c) % PH;
        if (!G || G.w < 0.999 || !G.moving || ch._ab !== "locomotion" || ch._aa !== "free swing") { if (A.n > A.keep + ROUND * 3) { done(T, true); break; } continue; }
        T.fc = G.M.fc; if (!T.at[k] && Math.abs(c - Math.round(c)) < (A.n > A.keep + ROUND + 2 ? 0.5 : 0.17)) T.at[k] = keep(ch, ch._walk, G);
        let all = true; for (let q = 0; q < PH && all; q++) all = !!T.at[q];
        if (all) { done(T); break; }
        if (A.n > A.keep + ROUND * 3) { done(T, true); break; }
      }
    } finally { learner = null; }
    return !!turn || asks.length > 0;
  }

  CBZ.gait = {
    shareKey, expect, practise, practiseStep,
    share, borrow, lendable, sharePlain: PLAIN, shareBusy: BUSY, shareWalks: WALKS,
    mix, pre, phaseDelta, body, post, settlePose, strideFloor, jolt, reelOf, loadK, loadMul, footPitch, contacts, reset, geo, legIK, ankleFrom,
    LEG_LIMITS, legInRange, TD, SIDE,
  };
})();
