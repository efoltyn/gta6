/* ============================================================
   race/race_ai.js — THE DRIVERS. No THREE, no DOM.

   An AI driver presses the same three inputs the player does
   (steer, throttle, brake) into the same race_physics car. No rails,
   no teleport, no speed writes: if it goes fast, the tyres let it.

   PLAN (once, shared by the field):
     LINE   a minimum-curvature line u(s) relaxed inside the racing
            surface: high on the straights, down to the bottom groove at
            mid-turn, back up to the wall on exit (the bullring line).
     SPEED  per 2 m of line: the cornering limit from curvature, bank
            and downforce (the same tyre friction the physics uses,
            physics.gripEstimate), then a forward pass with the engine
            (physics.maxDriveForce) and a backward pass with the brakes
            (physics.brakeDecel), both inside the friction circle. The
            backward pass puts the brake points where the car can
            actually stop.

   DRIVE (per frame): pure pursuit on u(s) + a lane offset with a
   speed-scaled lookahead, a speed controller on the profile scaled by
   the driver's pace, and racecraft that moves the offset:
     - a car ahead in my lane: sit in its draft, pull out high or low
       when the tow has closed the gap, commit to the side;
     - side by side: never steer into an overlapping car (hard room
       limit on my lane), lift if boxed in behind;
     - defend: a car closing behind on the inside gets the inside
       taken away before it overlaps (aggression scales it);
     - somebody he cannot stand (opts.grudge 1 | 2: the player): he waits for him,
       and once he has him alongside he gives no room and drives up into
       him, twice a race at most; somebody he likes (opts.friend: the player
       again) gets his tow, and on the last lap (d.last) an open door;
     - mistakes ∝ (1 - skill): a late brake, a lift, running wide, a
       wiggle. Overdriven entries can spin the car for real;
     - recovery: spun or stopped → reverse off the wall if pointed at
       it, turn back to the race direction, wait for a gap in traffic,
       rejoin.

   Each driver brings a preferred groove, reaction time, patience in the
   draft, willingness to defend and a choice of when to push. The car
   ahead earns its gaps. Only established friends and rivals care who
   the player is.

   ON THE RACE PAGE the same men have a memory and a temper: opts.men
   (race_men.js, the paddock) takes the decisions over from here. The plan,
   the hands on the wheel (follow) and the way out of a spin (recover) are
   this file's for both.

   FIELD: ai.field(n, seed) → [{skill, aggression, seed}] spreading 9
   cars over ~1.0-1.5 s a lap (measured in tools/race-check-physics.mjs).
============================================================ */
(function (root) {
  "use strict";

  const core = (root && root.CBZ && root.CBZ.race && root.CBZ.race.core) ||
    (typeof require === "function" ? require("./race_core.js") : null);
  const physics = (root && root.CBZ && root.CBZ.race && root.CBZ.race.physics) ||
    (typeof require === "function" ? require("./race_physics.js") : null);
  const D = core.DIMS, L = D.L, G = physics.G, PIT = core.PIT;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sgn = (v) => (v < 0 ? -1 : 1);

  const ROOM = 3.0;                        // centre-to-centre lateral room a driver leaves alongside (car 1.99 m wide)

  // ---- the plan ------------------------------------------------------------
  const SP = 2.0;                         // line sample spacing (m of centreline)
  const U_LO = D.INNER + 1.5;             // bottom groove: 0.5 m off the apron edge with a 2 m car
  const U_HI = D.WALL_U - 2.1;             // top: a car's width off the wall face (the body swings out on exit)
  let PLAN = null;

  function buildPlan() {
    const M = Math.round(L / SP), ds = L / M;
    const cx = new Float64Array(M), cz = new Float64Array(M), nx = new Float64Array(M), nz = new Float64Array(M);
    const bank = new Float64Array(M), U = new Float64Array(M);
    const f = {};
    for (let i = 0; i < M; i++) {
      core.frame(i * ds, f);
      cx[i] = f.x; cz[i] = f.z; nx[i] = f.nx; nz[i] = f.nz; bank[i] = f.bank;
    }
    /* minimum-curvature relaxation: Gauss-Seidel on the second difference
       (sum |P[i-1] - 2P[i] + P[i+1]|^2 → min), each point moving only along
       its own normal inside [U_LO, U_HI]. Midpoint averaging would minimise
       LENGTH (the string hugs the infield); the bi-harmonic stencil minimises
       CURVATURE, which on an oval is the high-low-high line. Coarse to fine. */
    const px = (i) => cx[i] + nx[i] * U[i], pz = (i) => cz[i] + nz[i] * U[i];
    for (const stride of [12, 6, 3, 2, 1]) {
      const iters = stride === 1 ? 900 : 500;
      for (let it = 0; it < iters; it++) {
        for (let i = 0; i < M; i++) {
          const a = (i - stride + M) % M, b = (i + stride) % M;
          const a2 = (i - 2 * stride + 2 * M) % M, b2 = (i + 2 * stride) % M;
          const tx = (4 * (px(a) + px(b)) - px(a2) - px(b2)) / 6;
          const tz = (4 * (pz(a) + pz(b)) - pz(a2) - pz(b2)) / 6;
          const du = (tx - px(i)) * nx[i] + (tz - pz(i)) * nz[i];
          U[i] = clamp(U[i] + du * 0.9, U_LO, U_HI);
        }
      }
    }
    const G0 = { M, ds, cx, cz, nx, nz, bank };
    PLAN = Object.assign(G0, speeds(G0, U), { U });
    return PLAN;
  }

  /* speeds(g, U) → how fast that path can be driven round the lap: curvature,
     cornering limit, then the engine and the brakes. t is its lap time at the
     limit, so two paths can be compared. */
  function speeds(g, U) {
    const spec = physics.SPEC, { M, cx, cz, nx, nz, bank } = g;
    // curvature of the line + its own length per sample
    const K = new Float64Array(M), SEG = new Float64Array(M);
    for (let i = 0; i < M; i++) {
      const a = (i - 2 + M) % M, b = (i + 2) % M, j = (i + 1) % M;
      const ax = cx[a] + nx[a] * U[a], az = cz[a] + nz[a] * U[a];
      const px = cx[i] + nx[i] * U[i], pz = cz[i] + nz[i] * U[i];
      const bx = cx[b] + nx[b] * U[b], bz = cz[b] + nz[b] * U[b];
      const d1x = px - ax, d1z = pz - az, d2x = bx - px, d2z = bz - pz;
      const cross = d1x * d2z - d1z * d2x;        // x east, z south: a LEFT turn is negative here
      const la = Math.hypot(d1x, d1z), lb = Math.hypot(d2x, d2z), lc = Math.hypot(bx - ax, bz - az);
      K[i] = -2 * cross / (la * lb * lc || 1);
      SEG[i] = Math.hypot(cx[j] + nx[j] * U[j] - px, cz[j] + nz[j] * U[j] - pz);
    }
    // smooth curvature a little (the relaxation leaves sample noise)
    const K2 = new Float64Array(M);
    for (let i = 0; i < M; i++) { let s = 0; for (let j = -3; j <= 3; j++) s += K[(i + j + M) % M]; K2[i] = s / 7; }

    // cornering limit
    /* The tyre's mu falls with load, and a 24 deg bank at speed loads the car
       to ~2.3 g, so the planner asks physics.gripAt(normal load) instead of
       assuming one friction number: fixed point on v. */
    const m = spec.mass, kA = 0.5 * physics.RHO * spec.cla / m, VTOP = 90;
    const muAt = (i, v) => {
      const k = Math.abs(K2[i]), b = K2[i] >= 0 ? bank[i] : -bank[i];
      const nG = Math.max(0.2, Math.cos(b) + v * v * k * Math.sin(b) / G + kA * v * v / G);   // normal load in g
      return physics.gripAt(nG);
    };
    const VLIM = new Float64Array(M);
    for (let i = 0; i < M; i++) {
      const k = Math.abs(K2[i]), b = K2[i] >= 0 ? bank[i] : -bank[i];
      const cb = Math.cos(b), sb = Math.sin(b);
      let v = 50;
      for (let it = 0; it < 12; it++) {
        const mu = muAt(i, v);
        const den = k * (cb - mu * sb) - mu * kA;
        v = den <= 1e-6 ? VTOP : Math.min(VTOP, Math.sqrt(G * (sb + mu * cb) / den));
      }
      VLIM[i] = v;
    }
    function latUse(i, v) {
      const k = Math.abs(K2[i]), b = K2[i] >= 0 ? bank[i] : -bank[i];
      const need = Math.abs(v * v * k * Math.cos(b) - G * Math.sin(b));
      const have = muAt(i, v) * (G * Math.cos(b) + v * v * k * Math.sin(b) + kA * v * v);
      return clamp(need / have, 0, 1);
    }
    // forward (engine) and backward (brakes) passes, twice round the loop
    const V = Float64Array.from(VLIM);
    const VB = Float64Array.from(VLIM);                 // brakes alone: the most this spot allows if the next corner is to be made
    for (let i0 = 2 * M - 1; i0 >= 0; i0--) {
      const i = i0 % M, j = (i + 1) % M, v = VB[j], lu = latUse(j, v);
      VB[i] = Math.min(VB[i], Math.sqrt(v * v + 2 * physics.brakeDecel(v) * Math.sqrt(1 - lu * lu) * 0.8 * SEG[i]));
    }
    for (let lapPass = 0; lapPass < 3; lapPass++) {
      for (let i0 = 0; i0 < M; i0++) {
        const i = i0, j = (i + 1) % M, v = V[i];
        const q = 0.5 * physics.RHO * v * v;
        const lu = latUse(i, v);
        const grip = muAt(i, v) * (m * G + q * spec.cla) * Math.sqrt(1 - lu * lu);
        const a = (Math.min(physics.maxDriveForce(v) * 0.97, grip) - q * spec.cda - spec.crr * m * G) / m;
        V[j] = Math.min(V[j], Math.sqrt(Math.max(0, v * v + 2 * a * SEG[i])));
      }
      for (let i0 = M - 1; i0 >= 0; i0--) {
        const i = i0, j = (i + 1) % M, v = V[j];
        const lu = latUse(j, v);
        const a = physics.brakeDecel(v) * Math.sqrt(1 - lu * lu) * 0.97;
        V[i] = Math.min(V[i], Math.sqrt(v * v + 2 * a * SEG[i]));
      }
    }
    let t = 0; for (let i = 0; i < M; i++) t += SEG[i] / Math.max(5, V[i]);
    return { K: K2, V, VB, VLIM, t };
  }

  /* THE LANES (the race page's men, race_men.js): the same sums for a car that
     holds one height on the banking all the way round, so a man on the outside
     knows how fast the outside goes. Built the first time anybody asks. */
  const LANES = [-7.4, -4.4, -1.4, 1.8, 5.0, 7.4];
  function lanes() {
    const P = PLAN || buildPlan();
    if (!P.lanes) P.lanes = LANES.map((u) => Object.assign({ u }, speeds(P, new Float64Array(P.M).fill(u))));
    return P.lanes;
  }
  // the most a car may do at s if it is to make the next corner: on the line (w = 0), at height u (w = 1), or between
  function mayDo(s, u, w) {
    const Q = lanes(), a = w < 1 ? sample(PLAN.VB, s) : 0;
    if (w <= 0) return a;
    let i = 0; while (i < Q.length - 2 && u > Q[i + 1].u) i++;
    const f = clamp((u - Q[i].u) / (Q[i + 1].u - Q[i].u), 0, 1);
    return a * (1 - w) + (sample(Q[i].VB, s) * (1 - f) + sample(Q[i + 1].VB, s) * f) * w;
  }

  function sample(arr, s) {
    const f = core.wrapS(s) / PLAN.ds;
    const i = Math.floor(f) % PLAN.M, j = (i + 1) % PLAN.M, a = f - Math.floor(f);
    return arr[i] * (1 - a) + arr[j] * a;
  }
  const lineU = (s) => sample(PLAN.U, s);
  // clamp with a 1 m easing band at each bound: the path never kinks into a limit,
  // so a car following it never arrives at the wall pointing outward
  function softClamp(u, lo, hi) {
    if (hi - lo < 2) return clamp(u, lo, hi);
    if (u > hi - 1) return hi - 1 + Math.tanh(u - (hi - 1));
    if (u < lo + 1) return lo + 1 - Math.tanh(lo + 1 - u);
    return u;
  }
  const lineV = (s) => sample(PLAN.V, s);

  // ---- rng -----------------------------------------------------------------
  function rng(seed) {
    let t = (seed >>> 0) || 1;
    return function () {
      t = (t + 0x6D2B79F5) >>> 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- a driver ------------------------------------------------------------
  const _fr = {}, _tp = {}, _other = {};

  // Positive groove means round the outside. Patient drafters wait
  // behind another car before pulling out. Closers conserve on early laps.
  const style = (groove, patience, defend, closer, reaction) =>
    Object.freeze({groove,patience,defend,closer,reaction});
  const styles = {
    Harlan:    style(-.50,.74,.78,.82,.215),
    Okafor:    style( .70,.37,.50,.33,.134),
    Brandt:    style(-.94,.15,.95,.05,.149),
    Castillo:  style( .38,.90,.46,.88,.205),
    Kessler:   style(-.28,.49,.65,.17,.160),
    Lindqvist: style( .08,.45,.52,.40,.183),
    Marchetti: style( .95,.29,.68,.14,.158),
    Pryce:     style( .34,.85,.31,.92,.192),
    Tanaka:    style(-.71,.66,.37,.69,.144),
    Doyle:     style(-.22,.22,.87,.03,.185),
    Keane:     style( .57,.72,.14,.57,.250),
    Sorensen:  style( .47,.55,.48,.32,.177),
  };
  function create(car, opts) {
    if (!PLAN) buildPlan();
    opts = opts || {};
    const skill = clamp(opts.skill == null ? 0.8 : opts.skill, 0, 1);
    const aggression = clamp(opts.aggression == null ? 0.5 : opts.aggression, 0, 1);
    const profile=styles[opts.name];
    const drv = {
      car, skill, aggression, rand: rng(opts.seed == null ? car.id * 7919 + 17 : opts.seed),
      pace: opts.pace == null ? paceOf(skill) : opts.pace,   // fraction of the limit speed
      laneU: car.u, w: 0, passSide: 0, passT: 0, gridU: car.u,
      mistake: null, mistakeT: 0,
      recover: 0, revT: 0, stuckT: 0, t: 0,
      grudge: opts.grudge | 0, friend: !!opts.friend, last: false, shoveT: 0, coolT: 3, shoves: 0,
      input: { steer: 0, throttle: 0, brake: 0 },
      state: "race", profile, tactic:"line", towT:0, towId:null, launch:0,
      attack:profile ? .40*aggression+.60*profile.defend : aggression,
      groove:profile ? profile.groove : 0,
      patience:profile ? profile.patience : .5,
      cruise: 1,            // the game sets ~0.7 after the flag: a cool-down lap that stays out of the way
      yellow: 0,            // the caution's pace cap (race_session), 0 = green
      name: opts.name || "", men: opts.men || null,
      drive(c, cars, dt) { return driveOne(this, c || this.car, cars || [], dt); },
    };
    if (profile) drv.launch=profile.reaction+(1-skill)*.075+(drv.rand()-.5)*.055;
    if (drv.men) drv.men.join(drv);
    return drv;
  }

  /* skill → pace (fraction of the planner's limit speed). Measured alone, clean
     (tools/race-check-physics.mjs): 0.95-0.975 → 14.02 s (the plateau: past it
     the car slides and loses what it gains), 0.94 → 14.10, 0.86 → 14.98,
     0.84 → 15.32. skill 1 = PACE_MAX, skill 0.45 = 0.85: ~1.1 s a lap. */
  const PACE_MAX = 0.96;
  function paceOf(skill) { return PACE_MAX - (1 - skill) * 0.20; }

  function driveOne(d, car, cars, dt) {
    const inp = d.input;
    d.t += dt;
    if (d.t < d.launch && Math.abs(car.speed)<1) {
      d.tactic="launch"; inp.hold=true; inp.throttle=0; inp.brake=1; inp.steer=0;
      return inp;
    }
    inp.hold=false;
    d.tactic=d.yellow ? "caution" : "line";
    const v = car.speed;
    const fr = core.frame(car.s, _fr);
    const fwdx = Math.sin(car.yaw), fwdz = Math.cos(car.yaw);
    // heading error vs the race direction (+ = nose pointing left of the tangent / toward the infield)
    const cosE = fwdx * fr.tx + fwdz * fr.tz;
    const sinE = -(fwdx * fr.nx + fwdz * fr.nz);
    const headErr = Math.atan2(sinE, cosE);
    if (d.men) return d.men.drive(d, car, cars, dt, v, fr, headErr);

    // ---- recovery -------------------------------------------------------
    if (d.state === "race") {
      if (Math.abs(headErr) > 1.25 || v < -1 || (v>12 && headErr>.52 && car.u<0 && car.yawRate>.62)) { d.state = "recover"; d.recover = 0; }
      // stuck = asking for power and not moving (so a car held on the grid never trips it)
      else if (v < 2 && d.input.throttle > 0.4) { d.stuckT += dt; if (d.stuckT > 1.2) { d.state = "recover"; d.recover = 0; } }
      else d.stuckT = 0;
    }
    if (d.state === "recover") {d.tactic="recover"; return recover(d, car, cars, dt, headErr);}

    // ---- mistakes ---------------------------------------------------------
    if (d.mistake) { d.mistakeT -= dt; if (d.mistakeT <= 0) d.mistake = null; }
    else if (d.rand() < dt * (0.004 + 0.035 * (1 - d.skill) * (1 - d.skill))) {
      const r = d.rand();
      d.mistake = r < 0.3 ? "late" : r < 0.55 ? "lift" : r < 0.8 ? "wide" : "wiggle";
      d.mistakeT = d.mistake === "late" ? 2.5 : d.mistake === "wide" ? 1.6 : d.mistake === "lift" ? 0.5 : 0.8;
      d.wigPhase = d.rand() * 6.28;
    }

    // ---- the player, for the two who have an opinion of him ------------------
    let him = null, himGap = 0, shove = null;
    if ((d.grudge || d.friend) && d.cruise >= 1 && !(d.yellow > 0)) for (let i = 0; i < cars.length; i++) if (cars[i].isPlayer && cars[i] !== car) { him = cars[i]; himGap = core.ds(car.s, him.s); break; }
    if (d.grudge) {
      d.coolT -= dt; d.shoveT = Math.max(0, d.shoveT - dt);
      const w = him ? Math.abs(him.u - car.u) : 0;
      if (him && d.shoveT <= 0 && d.coolT <= 0 && d.shoves < 2 && car.lap >= 1 && v > 25 && him.speed > 20 && Math.abs(himGap) < 6.5 && w > 1.6 && w < 5.5) { d.shoveT = 2; d.coolT = 9; d.shoves++; }
      if (d.shoveT > 0 && him && Math.abs(himGap) < 9) shove = him;
    }
    // pace applies to the speed profile; the limit is 1.0
    const tyre = car.wheels[1];
    const reserve = d.profile ? d.profile.closer * (d.last ? .014 : -.009) : 0;
    const hot = Math.max(0,tyre.temp-105)*.001;
    let pace = Math.min(PACE_MAX + .01, d.pace + reserve - hot - .014*tyre.wear) * d.cruise;
    if (d.grudge && him && d.shoves < 2) { if (himGap > 5 && himGap < 160) pace = PACE_MAX * d.cruise; else if (himGap < -8 && himGap > -160) pace *= d.grudge > 1 ? 0.88 : 0.965; }      // (he comes, or he waits; 2: today he has come for nothing else)
    if (d.friend && d.last && him && himGap < -4 && himGap > -40) pace *= 0.965;
    if (d.mistake === "late") pace = Math.min(1.04, pace * 1.045);   // overdriving: the one way past the limit
    // damage slows a sensible driver down
    pace *= 1 - 0.05 * car.damage.aero;
    // under the caution (race_session: somebody on the track) everybody backs off
    if (d.yellow > 0) pace = Math.min(pace, d.yellow);

    // ---- racecraft: where do I want to be across the track -----------------
    /* The path is a blend of the racing line and an absolute LANE (a groove at
       constant height on the banking): pathU(s) = mix(lineU(s), laneU, w).
       Passing, defending and running wide set the lane and push w to 1; with
       nothing to do w decays and the car flows back onto the line. A lane is
       absolute on purpose: an offset riding the line would swing the car into
       the wall on exit where the line itself climbs to the top. */
    let uMin = D.INNER + 1.1, uMax = D.WALL_U - 2.0;
    let vCap = Infinity, flinch = 0, roomUp = false;
    const myUdot = car.vel.x * fr.nx + car.vel.z * fr.nz;
    // below the racing surface (apron, grass, behind the pit wall): climb back gently
    const behindPitWall = pitSide(car);
    if (behindPitWall) { vCap=PIT.speed; uMin = PIT.u - PIT.w / 2 + 1.2; uMax = PIT.wallU - 1.4; }
    else if (car.u < D.INNER + 1.1) { uMin = car.u - 1; if(car.u<D.APRON_IN)vCap=PIT.speed; }
    let ahead = null, aheadGap = 1e9;
    let threat = null, threatGap = -1e9;
    const plannedU = (s) => softClamp(lineU(s) * (1 - d.w) + d.laneU * d.w, uMin, uMax);
    for (let i = 0; i < cars.length; i++) {
      const o = cars[i];
      if (o === car || o === shove) continue;
      const gap = core.ds(car.s, o.s);                  // + = o ahead
      // lateral gap now and 0.4 s from now (on corner exit the line climbs ~10 m/s: now is too late)
      const duNow = o.u - car.u;
      // Measure lateral velocity relative to each car's *own* tangent.
      // On a 64 m turn the next car's forward speed points into our lane
      // in our frame even if both are following perfectly parallel arcs.
      if (gap < -20 || gap > 130) continue;
      const ofr=core.frame(o.s,_other);
      const duSoon = duNow + (o.vel.x*ofr.nx + o.vel.z*ofr.nz - myUdot) * .4;
      const du = Math.abs(duSoon) < Math.abs(duNow) && sgn(duSoon) === sgn(duNow) ? duSoon : duNow;
      // overlapping (or about to): give room (hard)
      if (Math.abs(gap) < 6.0 + Math.max(0, v - o.speed) * 0.4 && Math.abs(du) < 3.8) {
        if (du > 0) { uMax = Math.min(uMax, o.u - ROOM); roomUp = true; } else uMin = Math.max(uMin, o.u + ROOM);
        // flinch: already closer than a car's width plus a hand → ease away now
        const c = ROOM - Math.abs(du);
        if (c > 0) flinch += (du > 0 ? -1 : 1) * c;
      }
      // a crawling / spun car is seen from much further (a stopped car needs ~80 m at 50 m/s)
      const slow = o.speed < 25;
      if (gap > 0 && gap < (slow ? 130 : 45) && Math.abs(plannedU(o.s) - o.u) < (slow ? 3.6 : 2.4) && gap < aheadGap) { ahead = o; aheadGap = gap; }
      if (gap < -4.8 && gap > -18 && o.speed > v - 1 && gap > threatGap) { threat = o; threatGap = gap; }
    }
    if (uMin > uMax) { const mid = (uMin + uMax) / 2; uMin = uMax = mid; }

    let laneT = null;
    if (d.mistake === "wide") laneT = car.u + 2.5;
    // the start: hold your column until the field has strung out into turn 1
    if (car.lapS < 110 && car.lap === 0) { laneT = d.gridU; d.w = 1; }
    if (behindPitWall) laneT = PIT.fastU;
    else if (car.u < D.INNER - 0.5) laneT = car.u + 2.5;
    if (d.towId!==ahead?.id || car.draft<.2) d.towT=0;
    d.towId=ahead?.id;
    if (ahead) {
      const vMine = lineV(ahead.s) * pace;
      const closing = v - ahead.speed;
      if (car.draft>.2 && Math.abs(car.u-ahead.u)<1.6) d.towT+=dt;
      const obstacle=ahead.hazard || ahead.speed<12 || ahead.finished;
      const release=d.towT>(d.last ? .22 : .36+1.02*d.patience);
      const wantsPass = obstacle || (!d.yellow && (vMine > ahead.speed + .65-.6*d.attack ||
        ahead.speed < 30 || closing > 1.5 || release));
      const tooClose = aheadGap - 5 < 5 + Math.max(0, closing) * 1.2;   // the draft has closed the gap: pull out now
      if (wantsPass && (tooClose || d.passSide !== 0 || ahead.speed < 30 ||
          (release && aheadGap<15) || (d.last && aheadGap<13 && closing>.3))) {
        const side = chooseSide(d, car, ahead, cars, uMin, uMax);
        if (side !== 0) { d.passSide = side; d.passT = 1.8 + d.attack*.7; laneT = ahead.u + side * passRoom(ahead); }
      }
      if (laneT==null && !d.passSide && !d.yellow && !obstacle && v>32 && aheadGap>9 &&
          aheadGap<25 && Math.abs(ahead.u-car.u)<1.8 && Math.abs(fr.k)<.005) {
        // Catch a tow on the straight, then move out before corner entry.
        laneT=clamp(ahead.u,car.u-1.3,car.u+1.3); d.tactic="draft";
      }
      // not passing and it sits just ahead, a little above or below: hold my side of it
      // instead of following the line into its door
      if (laneT == null && aheadGap < 9 && Math.abs(ahead.u - car.u) > 1.0) {
        laneT = ahead.u > car.u ? Math.min(car.u + 0.3, ahead.u - ROOM) : Math.max(car.u - 0.3, ahead.u + ROOM);
      }
      if (Math.abs(ahead.u - car.u) < (ahead.speed < 25 ? 3.6 : 2.4)) {
        // still in its lane: never faster than I could stop to its speed a car length behind it
        const room = Math.max(0, aheadGap - 4.9 - (obstacle ? 3.2 : 2.9 - d.attack*.8));
        vCap = Math.min(vCap, Math.sqrt(Math.max(0, ahead.speed) ** 2 + 2 * 9 * room) - 0.3);
      }
    }
    if (d.passT > 0) { d.passT -= dt; if (d.passT <= 0) d.passSide = 0; }
    if (laneT == null && d.passSide !== 0) laneT = d.laneU;           // hold the lane until clear
    // defend: a car closing behind to the inside, not yet alongside → take the inside away
    // only while the attacker is still more than a car length back: once its nose is
    // near my bumper the move is over and I hold my lane (a late block is a wreck)
    const lapped = threat && threat.lapS > car.lapS + D.L*.8;
    if (laneT==null && lapped && !d.yellow && threatGap<-10 && threat.u<car.u+1) {
      laneT=Math.min(uMax,car.u+1.5); d.tactic="yield";
    }
    if (laneT == null && threat && !lapped && !d.yellow && !(d.friend && threat === him) && d.attack > 0.25 && threat.u < car.u - 1.2) {
      // squeeze, never chop: cover the inside but leave the attacker its own lane below
      laneT = threatGap < -9 ? Math.max(threat.u + ROOM + 0.3, car.u - 2.5 * d.attack) : d.laneU;
      if (threatGap >= -9 && d.w < 0.5) laneT = null;
      if (laneT!=null) d.tactic="cover";
    }
    if (d.friend && d.last && him && himGap < -4 && himGap > -25) laneT = Math.max(laneT == null ? car.u : laneT, car.u + 2.5);     // up, out of his way
    if (d.passSide) d.tactic=d.passSide<0?"inside":"outside";
    if (shove) { d.tactic="bump"; laneT = shove.u + (shove.u > car.u ? 1.6 : -1.6); d.w = 1; }
    steerLane(d, car, laneT, shove ? 7 : 2.2 + d.aggression * 1.3, dt);
    const A = d.aim || (d.aim = {});
    A.uMin = uMin; A.uMax = uMax; A.flinch = flinch; A.roomUp = roomUp; A.vCap = vCap; A.vt = lineV(car.s + Math.max(v, 0) * 0.15) * pace;
    return follow(d, car, v, fr, headErr, A);
  }

  /* move the lane he is aiming at toward laneT (null: back onto the line), at `rate` m/s.
     wT: how much of a lane it is. 1 is one height all the way round; between 0 and 1
     is the line squeezed toward that lane, which is what two cars side by side drive:
     each still goes high, low, high, inside his own half of the track. */
  function steerLane(d, car, laneT, rate, dt, wT) {
    // the blend weight moves no faster than the lane rate in metres: a lane 6 m off the
    // line fades in over ~2 s, never as a 5 m step that would snap the car sideways
    const wRate = (r) => dt * Math.min(r, rate / Math.max(0.5, Math.abs(d.laneU - lineU(car.s))));
    if (laneT != null) {
      d.laneU += clamp(laneT - d.laneU, -rate * dt, rate * dt);
      if (wT == null) d.w = Math.min(1, d.w + wRate(2.5));
      else d.w += clamp(wT - d.w, -wRate(1.2), wRate(2.5));
    } else {
      d.laneU += clamp(car.u - d.laneU, -rate * dt, rate * dt);       // a free lane follows me: no snap when the weight fades
      d.w = Math.max(0, d.w - wRate(0.7));
    }
  }

  /* THE HANDS AND THE FEET. A: { uMin, uMax the room he has, flinch, roomUp a car
     over him, vCap the most he may do for the car ahead, vt what he wants to do } */
  function follow(d, car, v, fr, headErr, A) {
    const inp = d.input, { uMin, uMax, flinch, roomUp, vCap } = A;
    // ---- steer: path-following (feed-forward curvature + Stanley heading/cross-track) ----
    /* Pure pursuit overshoots the swing from the bottom groove up to the wall
       on exit (it aims at a point, arrives pointing outward). This follows the
       PATH: the line's curvature as feed-forward, the heading error to the
       path's own direction (the line's slope du/ds), and the cross-track error
       through atan(k e / v), plus yaw-rate feedback, which is also what
       counter-steers a stepping rear. */
    const sp = car.spec;
    const pathU = (s) => softClamp(lineU(s) * (1 - d.w) + d.laneU * d.w, uMin, uMax);
    const uP = pathU(car.s);
    const slope = (pathU(car.s + 3) - pathU(car.s - 3)) / 6;          // du/ds, + = heading outward (right)
    const kFF = sample(PLAN.K, car.s + Math.max(v, 0) * 0.12);
    const kC = fr.k;
    const kappa = kFF * (1 - d.w) + d.w * kC / Math.max(0.5, 1 + kC * d.laneU);   // a lane is a constant-height arc
    const psiErr = -Math.atan(slope) - headErr;                         // + = the path wants the nose further left
    const eCT = car.u - uP;                                             // + = I am outside (right) of the path
    let delta = Math.atan(sp.wb * kappa) + kappa * v * v / G * 0.010
      + psiErr * 0.9
      + Math.atan(1.6 * eCT / (Math.abs(v) + 6))
      + (kappa * v - car.yawRate) * (0.05 + 0.06 * clamp((v - 20) / 30, 0, 1));
    // a driver never asks the fronts for more than their peak slip angle: steering past it
    // only slides them (the pursuit loop would wind on lock as the car runs wide)
    const vfw = Math.max(Math.abs(v), 5);
    const aF = sp.wb * (1 - sp.frontW);
    const betaF = Math.atan2(car.latSpeed + aF * car.yawRate, vfw);
    const aMax = physics.slipPeak() * 1.05;
    if (v > 8) delta = clamp(delta, betaF - aMax, betaF + aMax);
    let steer = clamp(delta / sp.maxSteer, -1, 1);
    // the wall: steer down off it before the body touches (steer + = left = toward -u)
    if (D.WALL_U - 1.0 - car.u < 0.9 && v > 8) steer += clamp((0.9 - (D.WALL_U - 1.0 - car.u)) * 0.12, 0, 0.12);
    // flinch away from a car that is too close alongside
    if (flinch !== 0) steer += clamp(-flinch * 0.10, -0.15, 0.15) * (v > 20 ? 1 : 0.5);
    if (d.mistake === "wiggle") steer += Math.sin(d.t * 9 + d.wigPhase) * 0.10;
    steer += (d.rand() - 0.5) * 0.02 * (1 - d.skill);

    // ---- speed --------------------------------------------------------------
    let vt = A.vt;
    // running wide of where I meant to be: lift until the nose comes back
    // a car alongside on my outside: if I am drifting up toward it, lift until I can hold my lane
    // (d.men: a man racing somebody lifts for it, he does not stand on the brake because he is a yard off his line)
    const wideErr = car.u - pathU(car.s), over = car.u - (uMax - (d.men ? 0.35 : 0.6));
    if (roomUp && over > 0) vt = Math.min(vt, d.men ? v + 0.3 - 1.6 * over : v - 1 - 2 * over);
    if (d.men) { if (wideErr > 1.3) vt -= Math.min(2.5, (wideErr - 1.3) * 0.9); }
    else if (wideErr > 0.8) vt -= (wideErr - 0.8) * 2.5;
    // the wall: a car that is drifting up into it lifts
    const wallGap = D.WALL_U - 1.0 - car.u;                        // m between my flank and the wall face
    if (wallGap < 0.9) vt -= (0.9 - wallGap) * 4;
    vt = Math.min(vt, vCap);
    let thr = 0, brk = 0;
    const e = vt - v;
    if (e < -0.5) { brk = clamp(-e * 0.22 + 0.15, 0, 1); }
    else thr = clamp(0.35 + e * 0.5, 0, 1);
    if (d.mistake === "lift") thr = Math.min(thr, 0.25);
    if (d.mistake === "late") brk *= 0.6;
    // don't power on while the rear is already gone
    const rearSlip = Math.max(car.wheels[2].slip, car.wheels[3].slip);
    if (rearSlip > 0.5) thr *= 0.5;

    inp.steer = clamp(steer, -1, 1); inp.throttle = thr; inp.brake = brk;
    return inp;
  }

  // true when the car is on the pit-road side of the pit wall
  function pitSide(car) {
    const sd = core.ds(0, car.s);
    return car.u < PIT.wallU && sd > PIT.s0 - 3 && sd < PIT.s1;
  }

  // a crawling or sideways car takes more room than one at speed
  function passRoom(o) { return o.speed < 25 ? 4.5 : 3.2; }

  function chooseSide(d, car, ahead, cars, uMin, uMax) {
    const loBound = D.INNER + 1.1, hiBound = D.WALL_U - 2.0;
    let best=Infinity, winner=0;
    for (let side=1; side>=-1; side-=2) {
      const u = ahead.u + side * passRoom(ahead);
      if (u < loBound || u > hiBound) continue;
      if (u < uMin - 0.2 || u > uMax + 0.2) continue;
      let blocked = false;
      for (let i = 0; i < cars.length; i++) {
        const o = cars[i];
        if (o === car || o === ahead) continue;
        const g = core.ds(car.s, o.s);
        // A fast third car can fill a gap during the lane change.
        const soon=g+clamp(o.speed-car.speed,-18,18)*.65;
        if ((g > -6 && g < 18 || soon > -6 && soon < 10) && Math.abs(o.u - u) < ROOM - 0.3) { blocked = true; break; }
        // and nobody in the way while I cross to it
        const lo = Math.min(car.u, u) - ROOM * 0.75, hi = Math.max(car.u, u) + ROOM * 0.75;
        if (g > -5.5 && g < 14 && o.u > lo && o.u < hi) { blocked = true; break; }
      }
      if (blocked) continue;
      let cost = Math.abs(u - lineU(car.s));
      if (side === d.passSide) cost -= 4;                  // commitment
      if (side === -1) cost -= 0.8 * d.aggression;         // the bottom is the shorter way round
      cost-=side*d.groove*1.95;
      if(cost<best){best=cost;winner=side;}
    }
    return winner;
  }

  function recover(d, car, cars, dt, headErr) {
    const inp = d.input;
    d.recover += dt;
    const v = car.speed;
    inp.throttle = 0; inp.brake = 0; inp.steer = 0;
    const pointedOut = headErr < -0.9 && car.u > D.WALL_U - 3;       // nose into the wall
    // Slow a spin with the brake pedal held down. The car can travel
    // sideways faster than its signed dash speed while crossing the apron.
    const angle=Math.abs(headErr);
    if (Math.abs(car.latSpeed)>5 || (angle>.52 && Math.abs(v)>8)) {
      inp.hold=true; inp.brake=1;
      inp.steer=clamp(-car.yawRate*.18,-.54,.54);
      d.revT=0;
      return inp;
    }
    // If facing infield beside the outside wall, backing up would drive
    // the tail straight into the wall. Commit to a forward turn instead.
    const tailBlocked=car.u>D.WALL_U-4 && headErr>0;
    if(tailBlocked)d.revT=0;
    const backing = d.revT > 0;
    if (backing) {
      d.revT -= dt;
      inp.brake = 1;                                                // stopped + brake = reverse
      inp.steer = clamp(headErr * 2, -1, 1);                        // reversing: steer toward the error swings the nose back
      if (Math.abs(headErr) < 0.5) d.revT = 0;
      return inp;
    }
    if (!tailBlocked && (angle > 1.9 || pointedOut)) {
      // stop first (in reverse gear the throttle pedal is the brake)
      if (v > 1.5) { inp.brake = 1; return inp; }
      if (v < -1.5) { inp.throttle = 0.6; return inp; }
      d.revT = 1.6; d.recover = 0; inp.brake = 1; return inp;
    }
    // pointed roughly right: steer back to the race direction, low line, wait for a gap
    let wait = false;
    for (let i = 0; i < cars.length; i++) {
      const o = cars[i];
      if (o === car) continue;
      const g = core.ds(car.s, o.s);
      if (g < 0 && g > -35 && Math.abs(o.u - car.u) < 3 && o.speed > v + 8) { wait = true; break; }
    }
    // a spun car gets down out of the groove: the apron, then rejoin from the bottom
    const tgtU = pitSide(car) ? PIT.fastU : D.INNER - 2.5;
    const Ld = 10 + Math.max(v, 0) * 0.3;
    core.toWorld(car.s + Ld, clamp(tgtU, car.u - 6, car.u + 4), 0, _tp);
    const dx = _tp.x - car.pos.x, dz = _tp.z - car.pos.z;
    const lx = dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw);
    const kappa = 2 * lx / Math.max(dx * dx + dz * dz, 1);
    inp.steer = clamp(Math.atan(car.spec.wb * kappa) / car.spec.maxSteer, -1, 1);
    if (wait && v < 10 && angle<1) { inp.brake = 0.4; inp.hold=true; }
    else {
      if (angle>1.15) inp.steer=-Math.sign(headErr);
      inp.throttle = v<0 ? .85 : angle>.85 ? .42 : v < 25 ? .65 : .3;
    }
    if (Math.abs(headErr) < 0.25 && (v > 25 || (v > 12 && car.u < D.INNER))) { d.state = "race"; d.stuckT = 0; d.laneU = car.u; d.w = 1; }
    if (d.recover > 12) { d.state = "race"; d.stuckT = 0; }
    return inp;
  }

  /* field(n, seed) → n driver presets, fastest first, spread so the field
     covers ~1.0-1.5 s a lap. */
  function field(n, seed) {
    const r = rng(seed == null ? 12345 : seed);
    const out = [];
    for (let i = 0; i < n; i++) {
      const f = n > 1 ? i / (n - 1) : 0;
      const skill = clamp(1.0 - f * 0.55 + (r() - 0.5) * 0.04, 0.3, 1);
      out.push({ skill, aggression: clamp(0.25 + r() * 0.7, 0, 1), seed: (r() * 1e9) | 0 });
    }
    return out;
  }

  const ai = {
    create, field, paceOf, buildPlan,
    plan() { return PLAN || buildPlan(); },
    lineU(s) { if (!PLAN) buildPlan(); return lineU(s); },
    lineV(s) { if (!PLAN) buildPlan(); return lineV(s); },
    lanes, mayDo, follow, steerLane, recover, softClamp, ROOM, PACE_MAX,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = ai;
  if (root) {
    const CBZ = root.CBZ = root.CBZ || {};
    CBZ.race = CBZ.race || {};
    CBZ.race.ai = ai;
  }
})(typeof window !== "undefined" ? window : null);
