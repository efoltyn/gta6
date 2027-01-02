/* ============================================================
   city/aircraftphysics.js — SHARED flight-model core for every aircraft in
   the city: the police gunship + fighter jets (aircraft.js) AND the player's
   missile chopper + F-22 (playeraircraft.js). Both used to run two totally
   disconnected scripted-kinematics styles (lerp-to-target for the AI,
   velocity+drag with a hard min-speed floor for the player) with NO lift,
   drag, stall, ground-effect or ETL model anywhere. This file gives them ONE
   small, cheap, shared aero core so "realistic" means the same thing on both
   sides of the fight.

   WHY a separate file instead of duplicating the math in each consumer: the
   stall curve / ETL ramp / ground-effect falloff are exactly the kind of
   tunable that drifts out of sync if hand-copied twice — one bug fix here
   fixes the gunship AND the player heli at once. It's pure math (no THREE
   scene objects touched), so it's trivially headless-safe and dirt cheap
   (a handful of multiplies + one small table lookup per aircraft per frame).

   WHAT'S IN HERE
   --------------
   • localVelocity(vx,vy,vz, heading, pitch, roll) — world→body-frame velocity
     via plain trig (NOT THREE.Quaternion: the headless harness's THREE stub
     has no setFromEuler/applyQuaternion, and r128's Euler order here is the
     same XYZ convention every consumer already uses via group.rotation.set
     (pitch, heading, roll) — so three scalar rotations reproduce the same
     transform without a hard three.js dependency).
   • liftCoeff(aoaDeg) — samples a small hardcoded Cl(alpha) keypoint table:
     rises from 0, peaks ~16-18deg, then DROPS HARD past ~20deg — the stall.
   • aeroForces(local, opts) — given a body-frame velocity, returns the lift
     (perpendicular to velocity in the pitch plane) and a 6-directional drag
     vector (separate coefficient per local axis SIGN, so sideways/backwards
     motion bleeds off faster than streamlined forward flight), plus the AoA
     and a `stalled` flag.
   • groundEffectMul(heightAboveGround, span) — lift bonus ramping up as the
     aircraft gets within ~1-1.25x rotor-diameter/wingspan of the ground.
   • etlMul(forwardSpeed, loSpd, hiSpd) — helicopter effective-translational-
     lift ramp: ~0.85 hovering → 1.0 once forward airspeed clears the band.
   • homingSteer(dir, toTargetX, toTargetY, toTargetZ, turnRateRad, dt) —
     proportional-nav-lite missile guidance: blends the missile's current
     heading toward the target bearing at a capped turn rate, so a
     manoeuvring target can out-turn it but a straight-flying one gets run
     down. Pure direction math, no scene access.

   • heliStep / planeStep — the player's helicopter and EVERY player
     fixed-wing (jets, airliners, props, the B-2): pure state-in/state-out
     flight steps, flown headless by tools/heli-flight-check.mjs and
     tools/plane-flight-check.mjs. Attitude convention for both: pitch + =
     nose up, roll + = right wing down, heading increasing = turning left.

   Nothing here owns state — every consumer keeps its own craft object and
   passes scalars in, scalars out. Load this BEFORE aircraft.js (which is the
   first consumer) and before playeraircraft.js.
   ============================================================ */
(function () {
  const CBZ = window.CBZ;
  if (!CBZ) return;          // pure-math module — no THREE/scene dependency at all

  // ---- Cl(alpha) stall curve --------------------------------------------
  // (angleDeg, Cl) keypoints for the POSITIVE half only — rises through the
  // linear region, peaks around 16-18deg (the real-world ballpark for a
  // simple wing/rotor section before separation), then collapses hard past
  // 20deg (the stall), and tapers toward a small residual at 90deg (flat
  // plate / fully-stalled drag-dominated regime). liftCoeff() mirrors this
  // table by SIGN for negative AoA, so the curve is odd-symmetric about 0 —
  // nose-down flight stalls and recovers exactly the same way nose-up does.
  const CL_CURVE = [
    [0, 0.05], [4, 0.55], [8, 0.95], [12, 1.25], [16, 1.42], [18, 1.46],
    [20, 1.30], [24, 0.75], [30, 0.45], [40, 0.30], [60, 0.18], [90, 0.05],
  ];
  function liftCoeff(aoaDeg) {
    const neg = aoaDeg < 0;
    const a = neg ? -aoaDeg : aoaDeg;
    let v;
    if (a >= 90) v = CL_CURVE[CL_CURVE.length - 1][1];
    else {
      v = CL_CURVE[0][1];
      for (let i = 0; i < CL_CURVE.length - 1; i++) {
        const p0 = CL_CURVE[i], p1 = CL_CURVE[i + 1];
        if (a >= p0[0] && a <= p1[0]) {
          const t = (p1[0] - p0[0]) > 0.0001 ? (a - p0[0]) / (p1[0] - p0[0]) : 0;
          v = p0[1] + (p1[1] - p0[1]) * t;
          break;
        }
      }
    }
    return neg ? -v : v;
  }
  const STALL_AOA = 20;   // |AoA| beyond this = stalled (lift has already collapsed in the curve)

  // ---- world → body-frame velocity (plain trig, no THREE.Quaternion) ----
  // Order matches every consumer's group.rotation.set(pitch, heading, roll)
  // (THREE's default Euler order 'XYZ' applied as world rotations X then Y
  // then Z). To go world→local we undo it in reverse: un-yaw (heading) about
  // world Y, then un-pitch about the resulting local X, then un-roll about
  // the resulting local Z. Returns {x (right+), y (up+), z (forward+)}.
  function localVelocity(vx, vy, vz, heading, pitch, roll) {
    // undo heading (yaw about Y)
    const ch = Math.cos(-heading), sh = Math.sin(-heading);
    let x1 = vx * ch + vz * sh;
    let z1 = -vx * sh + vz * ch;
    let y1 = vy;
    // undo pitch (rotation about local X)
    const cp = Math.cos(-(pitch || 0)), sp = Math.sin(-(pitch || 0));
    let y2 = y1 * cp - z1 * sp;
    let z2 = y1 * sp + z1 * cp;
    // undo roll (rotation about local Z)
    const cr = Math.cos(-(roll || 0)), sr = Math.sin(-(roll || 0));
    let x3 = x1 * cr - y2 * sr;
    let y3 = x1 * sr + y2 * cr;
    return { x: x3, y: y3, z: z2 };
  }

  // ---- body-frame → world velocity (the EXACT inverse of localVelocity) ----
  // Needed wherever a consumer integrates a force (thrust/lift/drag) that was
  // computed in the body frame and has to be added back into a world-space
  // velocity. Hand-deriving this inline (undo each of localVelocity's three
  // rotations in reverse, each inverted) is easy to get subtly wrong (a sign
  // flip silently produces a "flyable but physically nonsense" craft) — this
  // is verified to round-trip localVelocity(worldVelocity(local)) === local
  // for arbitrary heading/pitch/roll, so every consumer should call THIS
  // rather than re-deriving its own inverse.
  function worldVelocity(lx, ly, lz, heading, pitch, roll) {
    const ch = Math.cos(-heading), sh = Math.sin(-heading);
    const cp = Math.cos(-(pitch || 0)), sp = Math.sin(-(pitch || 0));
    const cr = Math.cos(-(roll || 0)), sr = Math.sin(-(roll || 0));
    // undo step 3 (roll rotation applied to x1,y2 in the forward transform)
    const x1 = lx * cr + ly * sr;
    const y2 = -lx * sr + ly * cr;
    // undo step 2 (pitch rotation applied to y1,z1)
    const y1 = cp * y2 + sp * lz;
    const z1 = -sp * y2 + cp * lz;
    // undo step 1 (yaw rotation applied to vx,vz)
    const wx = ch * x1 - sh * z1;
    const wz = sh * x1 + ch * z1;
    return { x: wx, y: y1, z: wz };
  }

  // ---- six-directional drag ------------------------------------------------
  // dragCoef = {px,nx, py,ny, pz,nz} — one coefficient per local axis SIGN.
  // Streamlined forward (+z) flight gets the smallest coefficient; sideways
  // (x) and backwards (-z)/vertical (y) motion bleed off much faster — a heli
  // pirouette or a sideways slide scrubs speed quickly, exactly like the real
  // thing, while a clean forward dash stays efficient.
  function axisDrag(local, coef) {
    const dx = -Math.sign(local.x) * (local.x * local.x) * (local.x >= 0 ? coef.px : coef.nx);
    const dy = -Math.sign(local.y) * (local.y * local.y) * (local.y >= 0 ? coef.py : coef.ny);
    const dz = -Math.sign(local.z) * (local.z * local.z) * (local.z >= 0 ? coef.pz : coef.nz);
    return { x: dx, y: dy, z: dz };
  }

  // ---- full aero step --------------------------------------------------
  // local: body-frame velocity {x,y,z} (z=forward). opts:
  //   liftScale  — overall lift force scalar (rotor disc area / wing area proxy)
  //   dragCoef   — {px,nx,py,ny,pz,nz} six-axis drag coefficients
  //   groundMul  — ground-effect multiplier (1 = none, see groundEffectMul)
  //   etl        — ETL/efficiency multiplier (1 = full authority)
  //   incidenceDeg — fixed WING INCIDENCE added to the measured AoA before the
  //     Cl lookup (does NOT affect the reported/returned aoaDeg, which stays
  //     the true relative-wind angle for stall/HUD purposes). A real wing is
  //     mounted at a few degrees relative to the fuselage specifically so
  //     trimmed cruise flight doesn't need constant back-pressure on the
  //     stick — without it, level flight at a sane liftScale either can't
  //     hold altitude (too little lift) or floats away the instant you
  //     accelerate (too much). Default 0 (no behaviour change for any
  //     existing caller — only the player jet opts in).
  // Returns { liftLocal:{x,y,z}, dragLocal:{x,y,z}, aoaDeg, speed, stalled }.
  // Lift acts perpendicular to the velocity vector IN THE PITCH PLANE (the
  // local y/z plane) — i.e. it pushes toward local +y when AoA is positive,
  // scaled by Cl * speed^2, which is the standard "perpendicular to relative
  // wind, magnitude grows with the square of airspeed" lift law.
  function aeroForces(local, opts) {
    opts = opts || {};
    const liftScale = opts.liftScale != null ? opts.liftScale : 1;
    const dragCoef = opts.dragCoef || { px: 0.05, nx: 0.05, py: 0.05, ny: 0.05, pz: 0.012, nz: 0.06 };
    const groundMul = opts.groundMul != null ? opts.groundMul : 1;
    const etl = opts.etl != null ? opts.etl : 1;
    const incidenceDeg = opts.incidenceDeg || 0;
    const speed = Math.hypot(local.x, local.y, local.z);
    // AoA: angle between the forward axis and the velocity vector in the
    // pitch (y/z) plane. atan2(localY, localZ) — nose-up relative wind (sinking
    // through the air faster than flying forward) reads as a positive AoA.
    const aoaRad = Math.atan2(local.y, Math.max(0.0001, Math.abs(local.z)));
    const aoaSigned = local.z < 0 ? (Math.PI - aoaRad) * Math.sign(aoaRad || 1) : aoaRad;
    const aoaDeg = aoaSigned * 180 / Math.PI;
    const cl = liftCoeff(aoaDeg + incidenceDeg);
    const liftMag = cl * speed * speed * 0.5 * liftScale * groundMul * etl;
    // perpendicular-to-velocity direction within the local y/z plane, tipped
    // toward +y (up) — i.e. rotate the (y,z) velocity direction by +90deg.
    const planeLen = Math.hypot(local.y, local.z) || 1;
    const py = local.z / planeLen, pz = -local.y / planeLen;   // 90° CCW in (y,z)
    // keep lift pointing broadly "up" relative to the nose (flip if the
    // perpendicular came out pointing down for this velocity quadrant)
    const sgn = py >= 0 ? 1 : -1;
    const liftLocal = { x: 0, y: py * sgn * liftMag, z: pz * sgn * liftMag };
    const dragLocal = axisDrag(local, dragCoef);
    // stall threshold is on the CURVE input (aoaDeg+incidence — where Cl
    // actually collapses), not the raw relative-wind angle, so `stalled`
    // matches the lift that was actually computed above.
    return { liftLocal, dragLocal, aoaDeg, speed, stalled: Math.abs(aoaDeg + incidenceDeg) > STALL_AOA };
  }

  // ---- ground effect -----------------------------------------------------
  // heightAboveGround in metres, span = rotor diameter / wingspan. Ramps the
  // multiplier from 1 (no bonus) up to ~1.18 as the aircraft sinks under
  // ~1.25x span, peaking right at the ground (real ground effect is strongest
  // within about half a rotor/wing span). Smoothstep, clamped, cheap.
  function groundEffectMul(heightAboveGround, span) {
    const s = Math.max(1, span || 10);
    const thresh = s * 1.25;
    if (heightAboveGround >= thresh || heightAboveGround < 0) return 1;
    const t = 1 - Math.max(0, heightAboveGround) / thresh;     // 0 at threshold, 1 at the ground
    const smooth = t * t * (3 - 2 * t);
    return 1 + smooth * 0.18;
  }

  // ---- helicopter ETL (effective translational lift) --------------------
  // forwardSpeed in m/s (use the body-frame +z component). Smoothsteps from
  // ~0.85 (mushy hover, rotor working in its own disturbed downwash) up to
  // 1.0 once airspeed clears hiSpd (clean air, full efficiency). Defaults
  // roughly match 16-24kt (~8.2-12.3 m/s).
  function etlMul(forwardSpeed, loSpd, hiSpd) {
    const lo = loSpd != null ? loSpd : 8.2, hi = hiSpd != null ? hiSpd : 12.3;
    const sp = Math.max(0, forwardSpeed);
    if (sp <= lo) return 0.85;
    if (sp >= hi) return 1.0;
    const t = (sp - lo) / (hi - lo);
    const smooth = t * t * (3 - 2 * t);
    return 0.85 + smooth * 0.15;
  }

  // ---- proportional-navigation-LITE missile homing -----------------------
  // dir: current unit travel direction {x,y,z}. toTargetX/Y/Z: vector FROM the
  // missile TO the target (not normalized — pass the raw delta). turnRateRad
  // is the max radians/sec the missile can re-aim. Returns a NEW unit
  // direction nudged toward the target bearing, capped by the turn rate — so
  // a target that breaks hard (the bearing swings faster than turnRateRad)
  // keeps out-running the correction, but anything flying straight gets
  // tracked down. Pure vector math, intentionally simple (this is "lite" nav,
  // not true PN with closing-velocity gain) so it stays predictable/tunable.
  const _hs_tl = { x: 0, y: 0, z: 0 };
  function homingSteer(dir, toTargetX, toTargetY, toTargetZ, turnRateRad, dt) {
    const tl = Math.hypot(toTargetX, toTargetY, toTargetZ);
    if (tl < 0.0001) return dir;
    const tx = toTargetX / tl, ty = toTargetY / tl, tz = toTargetZ / tl;
    // angle between current dir and the target bearing
    let dot = dir.x * tx + dir.y * ty + dir.z * tz;
    dot = Math.max(-1, Math.min(1, dot));
    const angle = Math.acos(dot);
    const maxStep = turnRateRad * dt;
    if (angle <= maxStep || angle < 1e-5) return { x: tx, y: ty, z: tz };
    // slerp-lite: lerp then renormalize (cheap, good enough at these small
    // per-frame angles and avoids a full quaternion slerp dependency)
    const k = maxStep / angle;
    _hs_tl.x = dir.x + (tx - dir.x) * k;
    _hs_tl.y = dir.y + (ty - dir.y) * k;
    _hs_tl.z = dir.z + (tz - dir.z) * k;
    const l = Math.hypot(_hs_tl.x, _hs_tl.y, _hs_tl.z) || 1;
    return { x: _hs_tl.x / l, y: _hs_tl.y / l, z: _hs_tl.z / l };
  }

  // ---- THE PLAYER HELICOPTER, one pure step ------------------------------
  // Pure state in, state out (no scene, no keys), so a node check can fly it.
  //
  // Frame: heading h, nose = (sin h, cos h). The camera sits behind the nose,
  // so screen-RIGHT is (-cos h, sin h) and a LEFT turn is h INCREASING (the
  // planes' A/D and Q/E already turn that way). The old heli had both signs
  // backwards (A turned right, E slid left) AND an un-trimmable torque yaw
  // that turned the nose whenever W or UP was held, so hands-on-the-stick it
  // flew circles.
  //
  // inp: { cycF, cycR, pedal, coll } each -1..1
  //   cycF  cyclic fore/aft (+ forward)      cycR  lateral cyclic (+ right)
  //   pedal + = nose LEFT                    coll  collective (+ up)
  // env: { top, vlift, authority, onGround, autorotating, sink, spin (rad/s), noTail }
  // st (mutated): vx, vy, vz, heading, yawRate, bank, pitch, roll
  //   pitch/roll are the attitude the airframe SHOWS, in the one convention
  //   every craft shares: pitch + = nose UP, roll + = RIGHT wing down
  //   (playeraircraft.js setCraftRotation turns that into the group's
  //   rotation).
  const HELI_PEDAL_RATE = 1.15;    // rad/s at full pedal (a full turn in ~5.5 s)
  const HELI_BANK_MAX = 0.42;      // rad of commanded bank at full lateral cyclic
  const HELI_BANK_TURN = 0.75;     // rad/s turn at full bank in cruise
  const HELI_BACK_TOP = 12;        // m/s flying backwards
  const HELI_SIDE_TOP = 14;        // m/s sideways at the hover
  // Keep elevator, bank and throttle response consistent at phone and desktop
  // frame rates. Only the small dynamics step is sliced. Terrain, broadphase,
  // networking and the airframe rig still run once per rendered frame.
  function flightStep(step, st, inp, dt, env, row) {
    const n = Math.min(12, Math.max(1, Math.ceil(dt * 120 - 1e-7)));
    let dx = 0, dy = 0, dz = 0;
    for (let i = 0; i < n; i++) {
      step(st, inp, dt / n, env, row);
      dx += st.vx; dy += st.vy; dz += st.vz;
    }
    // Integrate the curved track. The final velocity remains instantaneous
    // for the other players, HUD, damage and touchdown.
    st.travelX = dx / n; st.travelY = dy / n; st.travelZ = dz / n;
    return st;
  }
  function heliStep(st, inp, dt, env) {
    return flightStep(heliTick, st, inp, dt, env);
  }
  function heliTick(st, inp, dt, env) {
    const response = env.response || 1;
    const auth = env.authority != null ? env.authority : 1;
    const top = env.top || 40;
    const cycF = (inp.cycF || 0) * auth, cycR = (inp.cycR || 0) * auth;
    const pedal = (inp.pedal || 0) * auth, coll = inp.coll || 0;
    const h0 = st.heading || 0;
    let fx = Math.sin(h0), fz = Math.cos(h0), rx = -fz, rz = fx;
    // body-frame horizontal velocity
    let vf = st.vx * fx + st.vz * fz, vr = st.vx * rx + st.vz * rz;
    const parked = env.onGround && coll <= 0;
    // forward speed decides how much a sideways stick banks-and-turns (cruise)
    // versus slides (hover): 0 below 4 m/s, 1 above 14
    const t = Math.max(0, Math.min(1, (vf - 4) / 10)), cruise = t * t * (3 - 2 * t);
    // bank follows the lateral stick, levels itself hands-off
    const bankCmd = parked ? 0 : cycR * HELI_BANK_MAX;
    st.bank = (st.bank || 0) + (bankCmd - (st.bank || 0)) * Math.min(1, dt * 3 * response);
    // yaw: the pedals, plus the coordinated turn a bank makes at speed. The
    // rate EASES to its target and the target is exactly 0 with hands off, so
    // nothing can spin the nose on its own.
    const pedalRate = parked ? 0 : pedal * HELI_PEDAL_RATE * response;
    // (g*tan(bank)/v is the true rate, but at 50 m/s that is a 70-second
    // circle; a game heli turns on the bank it shows, full stick ~8 s round)
    // no tail rotor: the engine turns the cabin round; speed over the fin holds it straight again, less power too
    const spin = env.spin && !env.onGround ? env.spin * (env.autorotating ? 0.15 : 1) * (1 - 0.88 * cruise) * (0.75 + 0.45 * coll) : 0;
    const bankRate = (!parked && cruise > 0) ? -HELI_BANK_TURN * response * (st.bank / HELI_BANK_MAX) * cruise : 0;
    st.yawRate = (st.yawRate || 0) + (pedalRate * (env.noTail ? 0.12 : 1) + bankRate + spin - (st.yawRate || 0)) * Math.min(1, dt * 5 * response);
    if (Math.abs(st.yawRate) < 1e-4 && !pedalRate && !bankRate) st.yawRate = 0;
    const dh = st.yawRate * dt;
    st.heading = h0 + dh;
    // a banked turn carries the flight path round with the nose (the rotor's
    // lift is what turns it); a pedal turn at speed is a skid the side drag
    // below straightens out
    const share = Math.abs(st.yawRate) > 1e-6 ? Math.max(0, Math.min(1, bankRate / st.yawRate)) : 0;
    const carry = dh * share;
    if (carry) {
      const c = Math.cos(carry), s = Math.sin(carry);
      const x = st.vx * c + st.vz * s, z = -st.vx * s + st.vz * c;
      st.vx = x; st.vz = z;
    }
    fx = Math.sin(st.heading); fz = Math.cos(st.heading); rx = -fz; rz = fx;
    vf = st.vx * fx + st.vz * fz; vr = st.vx * rx + st.vz * rz;
    // cyclic: each body axis eases toward the speed the stick asks for; hands
    // off that is zero, the trimmed hover holds still
    const wantF = parked ? 0 : (cycF >= 0 ? cycF * top : cycF * HELI_BACK_TOP);
    const wantR = parked ? 0 : cycR * HELI_SIDE_TOP * (1 - cruise);
    const kF = parked ? 6 : (Math.abs(wantF) > Math.abs(vf) ? 0.55 : 0.8);
    const kR = parked ? 6 : 1.6;
    // A full reversal has to arrest the existing motion first. Bound the
    // cyclic acceleration instead of permitting a 60 m/s² pitch reversal.
    const accel = (parked ? 26 : 16 * response) * dt;
    vf += Math.max(-accel, Math.min(accel, (wantF - vf) * Math.min(1, dt * kF * response)));
    vr += Math.max(-accel, Math.min(accel, (wantR - vr) * Math.min(1, dt * kR * response)));
    if (!cycF && Math.abs(vf) < 0.02) vf = 0;
    if (!cycR && Math.abs(vr) < 0.02) vr = 0;
    st.vx = fx * vf + rx * vr; st.vz = fz * vf + rz * vr;
    if (Math.hypot(st.vx, st.vz) > top) { const s = top / Math.hypot(st.vx, st.vz); st.vx *= s; st.vz *= s; }
    // collective
    if (env.autorotating) {
      st.vy += ((env.sink != null ? env.sink : -6) - st.vy) * Math.min(1, dt * 3);
    } else {
      st.vy += (coll * (env.vlift || 14) - st.vy) * Math.min(1, dt * 3);
      if (!coll && Math.abs(st.vy) < 0.02) st.vy = 0;
    }
    // what the airframe SHOWS: nose down to accelerate and a little in cruise,
    // nose up to flare; bank into the turn, a smaller lean for a hover slide
    const tp = -Math.max(-0.35, Math.min(0.35, (wantF - vf) * 0.012 + vf * 0.0035));
    const tr = Math.max(-0.5, Math.min(0.5, st.bank * (0.45 + 0.55 * cruise) + (wantR - vr) * 0.012));
    st.pitch = (st.pitch || 0) + (tp - (st.pitch || 0)) * Math.min(1, dt * 4);
    st.roll = (st.roll || 0) + (tr - (st.roll || 0)) * Math.min(1, dt * 4);
    st.forward = vf;
    return st;
  }

  // ---- EVERY FIXED-WING THE PLAYER FLIES, one pure step --------------------
  // The F-22, a stolen base jet, the airliners, the prop planes and the B-2
  // all fly through here; the per-class row C is the personality.
  //
  // Same frame as heliStep: nose = (sin h, cos h), a RIGHT turn is h
  // DECREASING. pitch + = nose up, roll + = right wing down.
  //
  // inp: { pitch, roll, yaw, thr } each -1..1
  //   pitch + = pull back (nose up)      roll + = stick right (bank right)
  //   yaw   + = right rudder             thr  + = throttle up, - = down/brakes
  // env: { onGround, agl, authority, groundMul, thrustMul, rollPull, yawPull (rad/s), shake 0..1, glide (rad) }
  //   the last four are what damage does (city/airbreak.js effects): a dead engine drags that side round
  // C:   { vmax, thrust, dragK, vstall, vminfly, vr, gacc, rollMax, rollRate,
  //        rollGain, turnK, pitchMax, pitchRate, bleed, span,
  //        corner (m/s, best turn), cornerK (how much better there), turnBleed (m/s^2 lost in the hardest turn) }
  //   rollRate / pitchRate are rad/s at full stick. rollGain tracks the
  //   target bank (per s). turnK is the turn rate per sin(bank).
  // st (mutated): airspeed, thr, heading, pitch, roll, yawRate, sag, stalled,
  //   vx, vy, vz
  //
  // The stick flies the attitude: roll asks for a bank (proportional, rate
  // limited), pitch moves the nose at a rate and the nose STAYS where you
  // left it. Hands off, bank and pitch fade gently back to level, and with
  // wings level nothing turns the nose, so the plane flies straight. A bank
  // turns the plane its way (coordinated: the nose follows the lift), pulling
  // in a bank tightens the turn instead of only lifting the nose. The flight
  // path IS the nose (plus the stall sag), so what the airframe shows is
  // where it goes.
  const PLANE_PITCH_LEVEL = 0.35;   // per s: how gently a released nose eases to the horizon
  const PLANE_THR_RATE = 0.6;       // throttle travel per s (idle to full in ~1.7 s)
  const PLANE_ROTATE_MAX = 0.28;    // rad of nose-up the gear allows on the runway
  function clamp1(v) { return v > 1 ? 1 : (v < -1 ? -1 : (v || 0)); }
  function planeStep(st, inp, dt, env, C) {
    return flightStep(planeTick, st, inp, dt, env, C);
  }
  // Harrier. A vertical-speed hold uses the thrust left after accelerating
  // forward. Feed lift back to the wing as it picks up airspeed. Reversing
  // the transition deploys the speed brakes before the nozzles swing down.
  function vectorTick(st, inp, dt, env, C) {
    const ground = env.onGround && (env.agl || 0) < .015;
    const auth = env.authority ?? 1;
    const up = clamp1(inp.thr), forward = -clamp1(inp.pitch) * auth;
    const side = clamp1(inp.roll + inp.yaw) * auth;
    const approach = (x, to, rate) => x + Math.max(-rate * dt, Math.min(rate * dt, to - x));
    const start = st.hover && ground && up <= 0;
    const v = st._vtReverse ? -st.airspeed : st.airspeed || 0;
    const wing = Math.min(1, Math.max(0, v / (C.vstall * 1.24))) ** 2;
    const transition = !st.hover;
    // Nozzle angle leads wing lift during acceleration. On the way back
    // start rotating before lift falls off, leaving time for the actuators.
    const demand = transition ? .67 * (1 - wing) :
      Math.min(1, Math.max(0, (C.vstall * 2 - v) / C.vstall));
    st.vector = approach(st.vector ?? 0, demand, .72);
    const angle = st.vector * Math.PI / 2;
    const turn = -side * (.86 - .45 * wing);
    st.yawRate = ground && Math.abs(v) < .5 ? 0 : turn;
    st.heading = (st.heading || 0) + st.yawRate * dt;
    st.pitch = approach(st.pitch || 0, (ground ? 0 : -.18 * forward * (1 - wing)), .84);
    st.roll = approach(st.roll || 0, ground ? 0 : side * (.11 + .34 * wing), 1.25);
    const climb = up < 0 ? -Math.min(8, 1.45 + (env.agl || 0) * .28) : up * 10;
    const vy = st.vy || 0, needed = 9.81 * (1 - wing);
    const accWant = Math.max(-6, Math.min(5, (climb - vy) * 2.3));
    const full = C.thrust * (env.thrustMul ?? 1);
    const upMax = full * Math.sin(angle) * Math.cos(st.pitch) * Math.cos(st.roll);
    const target = start ? 0 : transition ? 1 : Math.max(.1, Math.min(1, (needed + accWant) / Math.max(1, upMax)));
    st.thr = approach(st.thr || 0, target, 1.65);
    const thrust = full * st.thr;
    // The wings retain ordinary pitch authority during the handover.
    // The controller cannot create lift after damage or while spooling up.
    const acc = Math.min(accWant, st.thr * upMax + 5 * wing - needed);
    st.vy = ground ? Math.max(0, vy + acc * dt) : vy + acc * dt;
    let speed;
    if (transition) speed = Math.max(0, v + (thrust * Math.cos(angle) - C.dragK * v * v) * dt);
    else {
      // Speed brakes above wing speed. At walking speed the jet leans
      // into an input, and eases to station keeping on release.
      const want = ground ? 0 : forward * (forward < 0 ? 6 : 17);
      speed = approach(v, want, 3.2 + wing * 9 + (v > 60 ? Math.min(20, (v - 60) * .09) : 0));
    }
    st._vtReverse = speed < 0;
    st.airspeed = Math.abs(speed);
    st.vx = Math.sin(st.heading) * speed;
    st.vz = Math.cos(st.heading) * speed;
    st.sag = 0; st.stalled = false;
    return st;
  }
  function planeTick(st, inp, dt, env, C) {
    if (C.vtol) {
      if (!env.dead && (st.hover || st.vector > .001 && (!env.onGround || env.agl > .015))) return vectorTick(st, inp, dt, env, C);
      st.vector = 0;
      st._vtReverse = false;
    }
    const mass = 1 + (env.load || 0);
    const vr = C.vr * Math.sqrt(mass);
    const auth = env.authority != null ? env.authority : 1;
    const onGround = !!env.onGround, agl = env.agl || 0;
    let pIn = clamp1(inp.pitch) * auth; const rIn = clamp1(inp.roll) * auth;
    const yIn = clamp1(inp.yaw) * auth, tIn = clamp1(inp.thr);
    // throttle
    st.thr = Math.max(0, Math.min(1, (st.thr || 0) + tIn * PLANE_THR_RATE * dt));
    // airspeed: engine against drag, a climb bleeds it, a dive builds it
    let v = st.airspeed || 0;
    let pitch = st.pitch || 0, roll = st.roll || 0;
    // Dry power ends at the detent. Thrust, cockpit annunciation and
    // nozzle effects all read the same burner demand, even on the runway.
    let rated = st.thr;
    if (C.burner) {
      const hot = !env.dead && (env.thrustMul ?? 1) > .45;
      st.afterburner = hot ? Math.max(0, (st.thr - .88) / .12) : 0;
      rated = Math.min(1, st.thr / .88) * (1 - C.burner) + C.burner * st.afterburner;
    }
    const thrust = env.dead ? 0 : rated * C.thrust * (env.thrustMul != null ? env.thrustMul : 1);
    // A flying wing yaws by opening the split flaps on one side.
    // Leave nosewheel steering and straight, trimmed cruise untouched.
    const split = C.splitDrag && !onGround ? C.splitDrag * Math.abs(yIn) : 0;
    const drag = C.dragK * v * v * (1 + (env.ramp || 0) * 0.5 + split);
    v += (thrust - drag) * dt / mass;
    v -= C.bleed * Math.sin(pitch) * dt;
    if (onGround) {
      v -= 0.4 * dt;                               // rolling friction
      if (tIn < 0) v -= C.gacc * 0.6 * dt / mass;         // wheel brakes on throttle-down
      else if (tIn === 0 && st.thr < 0.02) v -= C.gacc * 0.3 * dt / mass;      // the lever at idle: the automatic brakes, half as hard as his feet
      if (tIn <= 0 && v < 0.6) v = 0;              // parked stays parked
    } else if (tIn < 0 && st.thr <= 0) {
      // speed brakes: keep holding THR- at idle. Plates in the wind: twice the speed, four times the pull (they were the
      // same at any speed, and a fighter took a minute and eight kilometres to get down to landing speed)
      v -= (C.gacc * 0.3 + C.dragK * (C.corner ? 3.2 : 1.2) * v * v) * dt / mass;
    }
    v = Math.max(0, Math.min(C.vmax * 1.05, v));

    // ROLL: the stick asks for a bank, reached at up to rollRate
    if (onGround) roll += (0 - roll) * Math.min(1, dt * 6);
    else {
      // Centre commands level wings with the same roll limit as a reversal.
      // A separate slow decay made letting go less effective than an almost
      // centred stick and carried a fighter another 50 degrees past its mark.
      const d = rIn * C.rollMax - roll;
      roll += Math.max(-C.rollRate, Math.min(C.rollRate, d * (C.rollGain || 3))) * dt;
    }
    if (!onGround) { if (env.rollPull) roll += env.rollPull * dt; if (env.shake) { st.shakeT = (st.shakeT || 0) + dt; roll += Math.sin(st.shakeT * 31) * env.shake * 0.35 * dt; pitch += Math.sin(st.shakeT * 23 + 1) * env.shake * 0.22 * dt; } }
    roll = Math.max(-C.rollMax, Math.min(C.rollMax, roll));
    const sr = Math.sin(roll), cr = Math.cos(roll);
    // A bank tilts the lift vector. A heavier or banked plane needs more
    // airspeed to carry its weight. Ground runs rotate on level wings.
    const liftScale = Math.sqrt(mass / Math.max(0.5, cr));
    const stallSpeed = C.vstall * liftScale, minSpeed = C.vminfly * liftScale;
    if (!onGround && !C.corner) v = Math.max(0, v - sr * sr * 2.4 * dt);

    // PITCH: the stick moves the nose at a rate; hands off it holds, easing
    // gently to the horizon. On the runway the nosewheel holds it down until
    // rotate speed, and the tail limits how far you can lift it.
    if (onGround) {
      if (v >= vr && pIn > 0) pitch += pIn * C.pitchRate * dt;
      else pitch += (0 - pitch) * Math.min(1, dt * 3);
      pitch = Math.max(0, Math.min(PLANE_ROTATE_MAX, pitch));
    } else {
      /* THE WING HAS ONLY WHAT THE SPEED GIVES IT (a row that names a fighting speed). Slow and
         high up, the stick has less and less to pull with and the nose comes down by itself, until
         the speed is back: the jet's own computer does that. Whoever pulled and pulled used to
         stand on his engine at forty metres a second. Near the ground it lets you: that is a landing. */
      if (C.fight) {
        const slow = Math.max(0, Math.min(1, (C.fight - v) / (C.fight * 0.35))) * Math.max(0, Math.min(1, (agl - 120) / 180));
        if (slow > 0) { const cap = C.pitchMax * (1 - slow) - (env.dead ? 0.34 : 0.2) * slow; if (pIn > 0) pIn *= 1 - 0.85 * slow; if (pitch > cap) pitch += (cap - pitch) * Math.min(1, dt * 1.8); }
      }
      if (pIn > 0 && v < stallSpeed) pIn *= Math.max(0, (v - minSpeed) / (stallSpeed - minSpeed));
      if (pIn) pitch += pIn * C.pitchRate * (pIn > 0 ? Math.abs(cr) : 1) * dt;
      else pitch += (-(env.glide || 0) - pitch) * Math.min(1, PLANE_PITCH_LEVEL * dt);      // (nothing pushes: hands off, she glides down, not along)
      pitch = Math.max(-C.pitchMax, Math.min(C.pitchMax, pitch));
    }

    // STALL: under vstall the wing cannot hold the nose; it drops and the
    // bank wallows out. Flying speed back = control back.
    const stalled = !onGround && v < stallSpeed && agl > 2;
    if (stalled) {
      pitch += (-0.5 - pitch) * Math.min(1, dt * 1.2);
      roll *= Math.max(0, 1 - 0.5 * dt);
    }

    // YAW: a coordinated bank turn (the nose follows the lift), a pull in the
    // bank tightens it, the rudder adds a flat yaw. A right bank turns right
    // (heading decreasing). On the ground the rudder and the stick both steer
    // the nosewheel.
    let yawRate = 0;
    if (!onGround && v > minSpeed) {
      const pull = pIn > 0 ? pIn * C.pitchRate * 0.9 * Math.abs(sr) : 0;
      // the rudder: a flat yaw, weaker than the class's own bank turn
      yawRate = -(C.turnK * sr + pull * Math.sign(sr)) - yIn * C.turnK * (C.corner ? .8 : .4);
      // A TURN HAS A PRICE, AND A SPEED IT LIKES BEST (a row that names them: the
      // fighter). Pulling hard burns speed faster than the engine makes it, a bank
      // alone does not; at the corner speed the nose comes round quickest, faster
      // or slower it comes round wider. Whoever turns hard for long is slow, and
      // slow is where the other one wants him.
      if (C.corner) {
        const c = v / C.corner; yawRate *= C.cornerK * (c < 1 ? Math.max(0.42, Math.pow(c, 0.75)) : Math.pow(c, -0.35));      // (below it, what the wing can pull falls with the speed; it used to keep two thirds of it standing still)
        const load = yawRate / (C.turnK * 1.58);      // (1 = the hardest turn there is)
        st.airspeed = v = Math.max(C.vminfly, v - C.turnBleed * load * load * dt);
      } else {
        // Distance travelled per second already widens the circle at speed.
        // Applying the full inverse-speed penalty as well made turn radius
        // grow quadratically. Blend in 30% to keep a wider cruise turn while
        // preserving the advantage of slowing down and shedding payload.
        const agility = Math.min(1, (2.15 * C.vstall) / v);
        yawRate *= 1.2 * (.7 + .3 * agility) / Math.sqrt(mass);
      }
    } else if (onGround && v > 0.5) {
      /* THE NOSEWHEEL. It turned by 0.9 * v / vr: at every speed the same circle, sixty metres round for a fighter, with
         the runway forty-five metres behind the taxiway. Nobody could roll one out of the fort: over the runway and into
         the bunkers behind it. At a walk it turns in its own length (C.wheel, m); fast, only as hard as the tyres hold. */
      yawRate = -clamp1(yIn + rIn) * Math.min(v / (C.wheel || 11), 7 / v + 0.03);
    }
    if (env.yawPull && !onGround) yawRate += env.yawPull;
    st.heading = (st.heading || 0) + yawRate * dt;

    // SAG: under the lift band gravity wins; it fades once flying speed returns
    const liftFrac = onGround ? 1
      : Math.max(0, Math.min(1, (v - minSpeed) / Math.max(1, stallSpeed - minSpeed)));
    let sag = Math.min(25, (st.sag || 0) + (1 - liftFrac) * 9.8 * dt);
    sag *= Math.max(0, 1 - (0.8 + 3.2 * liftFrac) * dt);

    // the flight path is the nose
    const cp = Math.cos(pitch);
    st.vx = Math.sin(st.heading) * cp * v;
    st.vz = Math.cos(st.heading) * cp * v;
    st.vy = Math.sin(pitch) * v * (pitch > 0 ? liftFrac : 1) - sag;
    const gm = env.groundMul || 1;
    // Ground effect softens a descent but cannot launch a level wing or
    // support a stopped engine over the runway.
    if (!onGround && gm > 1 && st.vy < 0) st.vy *= 1 - Math.min(0.33, gm - 1) * liftFrac;
    st.airspeed = v; st.pitch = pitch; st.roll = roll; st.sag = sag;
    st.yawRate = yawRate; st.stalled = stalled;
    return st;
  }

  CBZ.aeroPhysics = {
    liftCoeff, localVelocity, worldVelocity, aeroForces, groundEffectMul, etlMul, homingSteer,
    heliStep, planeStep, STALL_AOA,
  };
})();
