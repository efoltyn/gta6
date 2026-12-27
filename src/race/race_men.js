/* ============================================================
   race/race_men.js — THE MEN IN THE CARS, and what they think of each
   other. No THREE, no DOM. The race page only (race_session create
   {real:true}); Gang City's field is driven by race_ai.js alone.

   race_ai.js still owns the line, the lanes, the hands on the wheel and
   the way out of a spin. This file decides.

   WHO THEY ARE   five numbers a man (WHO): how quick to anger, how clean,
       how much nerve in a hole three wide, how calm with somebody on his
       bumper, how he looks after a tyre.
   WHAT HE REMEMBERS   regard[a][b], -1..1. A knock costs what it did and
       whose it was (the one who came across, or ran in the back). Being
       turned round costs most, and it is charged to whoever started it,
       not to the last car in the pile. Racing door to door for a while
       without touching earns some back. It cools slowly and carries, by
       half, into the next race tonight. You are one of the field: raced
       clean you get room, put a man in the wall and he knows your number.
   WHAT HE DOES ABOUT IT   gives room or does not; uses the bumper on a
       man he has been stuck behind; hangs back for a man he owes one and
       puts a nose in his left rear; after the flag comes alongside and
       leans on his door. Once it is even he is done.
   WHAT HE SEES   a wreck in front is not known the moment it happens. It
       takes him his own reaction, longer behind another car's bumper. Then
       he picks the hole that will be there when he arrives, not the one
       there now (a spinning car comes down the hill), and lifts for what
       is left. The nervous ones stand on the brake.
   WHERE HE RUNS   the line, or a lane if the lane is quicker tonight
       (race_wear.js groove). Two and three wide holds because the lanes
       are as fast as each other: nobody gives it up until he is beaten.
   HIS CAR         he feels the tyres go and drives to what is left; saves
       them or does not; gets out of the tow when the water climbs; brings
       a flat home on the apron; a car that is done he gets off the track.

   Published for the cabin (race_cabin.js): car.eyes {yaw}, car.hand {kind,t,side}
   and for pit road: driver.wants = car.needs(), refreshed once a second.
============================================================ */
(function (root) {
  "use strict";
  const R = root && root.CBZ && root.CBZ.race;
  const node = typeof require === "function";
  const core = (R && R.core) || (node ? require("./race_core.js") : null);
  const AI = (R && R.ai) || (node ? require("./race_ai.js") : null);
  const D = core.DIMS, L = D.L, PIT = core.PIT;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sgn = (v) => (v < 0 ? -1 : 1);

  const WHO = {
    //          temper clean nerve calm  care
    Harlan:    [.35, .75, .50, .92, .85],
    Okafor:    [.45, .55, .78, .60, .50],
    Brandt:    [.95, .08, .95, .35, .12],
    Castillo:  [.30, .85, .55, .75, .88],
    Kessler:   [.55, .50, .60, .65, .45],
    Lindqvist: [.15, .82, .45, .92, .60],
    Marchetti: [.85, .30, .82, .42, .28],
    Pryce:     [.38, .96, .40, .85, .95],
    Tanaka:    [.25, .70, .72, .80, .62],
    Doyle:     [.90, .22, .70, .28, .18],
    Keane:     [.20, .90, .32, .32, .50],
    Sorensen:  [.50, .60, .60, .62, .50],
  };
  // what they already have between them before tonight
  const HISTORY = [["Brandt", "Marchetti", -.30], ["Marchetti", "Brandt", -.34], ["Doyle", "Brandt", -.22], ["Harlan", "Pryce", .42], ["Pryce", "Harlan", .42], ["Castillo", "Tanaka", .25], ["Kessler", "Doyle", -.18], ["Lindqvist", "Keane", .3], ["Keane", "Lindqvist", .3]];
  const LOW = D.INNER + 2.0, HIGH = D.WALL_U - 2.6;        // the lowest and the highest a car is held
  const HOLES = [D.INNER - 3.4, -7.2, -4.4, -1.4, 1.8, 4.6, HIGH];

  function paddock(world) {
    const P = { world, men: [], byCar: new Map(), regard: {}, pairs: {}, onFeeling: null };
    const _o = {}; let lineG = 0, lineGT = -1, _w = 0;
    const pairKey = (a, b) => (a < b ? a * 64 + b : b * 64 + a);
    P.like = (a, b) => (P.regard[a] && P.regard[a][b]) || 0;
    function feel(a, b, d) {
      if (a === b) return;
      const r = P.regard[a] || (P.regard[a] = {});
      r[b] = clamp((r[b] || 0) + d, -1, 1);
    }
    P.reset = function () {
      P.men.length = 0; P.byCar.clear(); P.pairs = {};
      for (const a in P.regard) for (const b in P.regard[a]) P.regard[a][b] *= 0.5;       // slept on it, half
      P.fresh = !Object.keys(P.regard).length;
    };
    P.join = function (d) {
      const w = WHO[d.name] || [.5, .5, .5, .6, .5];
      d.temper = w[0]; d.clean = w[1]; d.nerve = clamp(w[2] * 0.7 + d.aggression * 0.3, 0, 1); d.calm = w[3]; d.care = w[4];
      d.m = { t: 0, sense: d.rand() * 0.1, press: 0, stuck: 0, known: {}, saw: {}, pass: null, noPass: 0, home: null, homeT: 1 + d.rand() * 2, hold: null, evade: null, evadeT: 0,
        shove: null, shoveT: 0, shoves: 0, coolT: 6 + d.rand() * 6, bump: 0, wants: null, hitBy: -1, hitT: 99, lostT: 99, words: 0, savesT: 0, save: 0, panic: 0, fist: 0, lookT: 0, look: 0, tow: 0, sideT: 0 };
      /* HOW GOOD HE IS TONIGHT: what he can do, and what the car came off the truck
         like. .945 of the limit is all there is (past it the tyres go away faster
         than the lap comes); a tenth down is half a second a lap. */
      const form = P.world.rand() * 0.6 + P.world.rand() * 0.4;
      d.base = 0.892 + 0.053 * clamp(0.42 * (d.skill - 0.45) / 0.55 + 0.64 * form, 0, 1);
      if (d.car.real) d.car.real.wedge = (d.rand() - 0.5) * 1.2;
      d.wants = null; d.car.eyes = { yaw: 0 }; d.car.hand = { kind: "", t: 0, side: 1 };
      P.men.push(d); P.byCar.set(d.car, d);
      if (P.fresh) for (const h of HISTORY) if (h[0] === d.name) d.m.past = (d.m.past || []).concat([h]);
      if (d.m.past) for (const o of P.men) for (const h of HISTORY) { if (h[0] === d.name && h[1] === o.name) feel(d.car.id, o.car.id, h[2]); if (h[0] === o.name && h[1] === d.name) feel(o.car.id, d.car.id, h[2]); }
    };

    /* every impulse between two cars comes here (race_physics). One knock is
       many of them: they are added up until the cars have been apart 0.6 s. */
    const fA = {}, fB = {};
    P.touch = function (A, B, mag, nx, nz, j) {
      const k = pairKey(A.id, B.id), p = P.pairs[k] || (P.pairs[k] = { t: -9, mag: 0, side: 0 }), now = A.t;
      if (now - p.t > 0.6) p.mag = 0;
      p.t = now; p.side = 0;
      if (mag <= p.mag + 0.25) return;
      const add = mag - p.mag; p.mag = mag;
      // who came across: each one's speed into the other just before it (j is the shove that has been given), over the road as each of them has it
      const ax = A.vel.x + j * nx / A.spec.mass, az = A.vel.z + j * nz / A.spec.mass, bx = B.vel.x - j * nx / B.spec.mass, bz = B.vel.z - j * nz / B.spec.mass;
      core.frame(A.s, fA); core.frame(B.s, fB);
      const va = ax * fA.tx + az * fA.tz, vb = bx * fB.tx + bz * fB.tz, vm = Math.min(va, vb);
      const inA = Math.max(0, (ax - fA.tx * vm) * nx + (az - fA.tz * vm) * nz), inB = Math.max(0, -((bx - fB.tx * vm) * nx + (bz - fB.tz * vm) * nz));
      const share = inA / (inA + inB + 0.2); if (P.onTouch) P.onTouch(A, B, mag, share);
      blame(A, B, add, 1 - share - 0.08); blame(B, A, add, share - 0.08);
      const a = P.byCar.get(A), b = P.byCar.get(B);
      if (a) { a.m.hitBy = B.id; a.m.hitT = 0; } if (b) { b.m.hitBy = A.id; b.m.hitT = 0; }
      A._hitBy = B.id; A._hitAt = now; B._hitBy = A.id; B._hitAt = now;
    };
    // `who` was hit by `by`, whose fault it was by `share`
    function blame(who, by, mag, share) {
      const d = P.byCar.get(who); if (!d || share <= 0.25) return;
      // was he himself knocked into me? then it is the other fellow's
      let src = by.id; if (by._hitAt != null && by._hitBy !== who.id && by.t - by._hitAt < 2.2 && Math.abs(by.latSpeed) > 4) src = by._hitBy;
      feel(who.id, src, -clamp((mag - 0.4) * 0.045, 0, 0.3) * (0.35 + d.temper) * share * 1.6);
    }
    /* a man turned round: he is charged to whoever touched him last */
    P.lost = function (d) {
      const m = d.m; if (m.hitT < 2.4 && m.hitBy >= 0) { feel(d.car.id, m.hitBy, -(0.42 + 0.5 * d.temper)); m.lostT = 0; }
    };

    P.drive = drive; P.pits = true;
    world.touch = P.touch;
    return P;

    // ======================================================================
    /* HOW OFTEN HE COMES IN is the car's business (car.needs()); this is the
       driving: down onto the apron into three, under the wall, to his own stall
       (his number on the grid), and away when the car is ready. race_session's
       service() does the work while he stands on the brake. P.pits=false hands
       this to somebody else. */
    function box(d, car, cars, dt, v, fr, headErr, A) {
      const m = d.m, inp = d.input, p = m.pit, sd = core.ds(0, car.s), at = PIT.boxS(car.id % PIT.boxes), to = at - sd;
      p.t += dt; d.tactic = "pit"; inp.hold = false;
      A.uMin = PIT.u - PIT.w / 2 + 1.2; A.uMax = D.WALL_U - 2; A.flinch = 0; A.roomUp = false; A.vCap = 1e9;
      let lane = PIT.fastU, vt = PIT.speed, rate = 9;
      if (p.go) { if (sd > PIT.s1 + 8 || sd < PIT.s0 - 20) { lane = D.INNER - 4; vt = sd > 205 && sd < 380 ? 42 : 26; rate = 5; } if (sd > 210 || sd < -200 || p.t > 60) { m.pit = null; d.laneU = car.u; d.w = 1; } }
      else if (sd < -172 || sd > 200) { const q = Math.max(0, sd > 200 ? 90 : -308 - sd); lane = q > 45 ? D.INNER + 1.4 : D.INNER - 3.3; vt = sd > -308 && sd < -215 ? 30 : q ? Math.sqrt(30 * 30 + 2 * 5.5 * q) : 24; rate = 4.5; }
      else if (sd > PIT.s0 - 12 && to < 46) { if (to < 17) lane = PIT.boxU; vt = Math.min(PIT.speed, Math.sqrt(Math.max(0, 2 * 5 * (to - 0.3)))); rate = 5 + v * 0.35; }
      if (!p.go && Math.abs(to) < 2.6 && Math.abs(car.u - PIT.boxU) < 2.4 && (v < 5 || to < 0.4)) {
        inp.throttle = 0; inp.brake = 1; inp.hold = true; inp.steer = 0;
        if (car.pit && car.pit.done || p.t > 90) p.go = 1;
        return inp;
      }
      if (!p.go && sd > PIT.s0 + 4 && sd < PIT.s1 && car.u > PIT.wallU + 0.4) p.go = 1;                   // came in the wrong side of the wall: round again
      p.idle = Math.abs(v) < 0.6 && !p.go ? (p.idle || 0) + dt : 0; if (p.idle > 5) p.go = 1;
      if (!p.go && sd > PIT.s0 && to < -3 && sd < 200) p.go = 1;                                       // slid through it: round again
      // down from the groove only when there is nobody there; too late for it, next time round
      if (!p.go && car.u > D.INNER + 2.2) {
        let shut = false; for (let i = 0; i < cars.length; i++) { const o = cars[i]; if (o === car || o.u > car.u - 1) continue; const g = core.ds(car.s, o.s); if (g < 6.5 && g > -7 - Math.max(0, o.speed - v) * 1.2) shut = true; }
        if (shut) { lane = d.laneU; vt = Math.max(vt, Math.min(v, AI.mayDo(car.s, car.u, 1))); }
        if (sd > -262 && sd < 0) { m.pit = null; return drive(d, car, cars, dt, v, fr, headErr); }
      }
      // whoever is in front of him on pit road
      for (let i = 0; i < cars.length; i++) { const o = cars[i]; if (o === car) continue; const g = core.ds(car.s, o.s); if (g > 0 && g < 30 && Math.abs(o.u - car.u) < 2.6 && Math.abs(o.u - (Math.abs(lane - car.u) < 3 ? lane : car.u)) < 2.6) vt = Math.min(vt, Math.sqrt(Math.max(0, Math.max(0, o.speed) ** 2 + 14 * (g - 6.2)))); }
      d.laneU += clamp(lane - d.laneU, -rate * dt, rate * dt); d.w = Math.min(1, d.w + dt * 3);
      if (Math.abs(lane - d.laneU) < 1 && Math.abs(d.laneU - car.u) > 6) d.laneU = car.u + sgn(lane - car.u) * 6;
      A.vt = vt; AI.follow(d, car, v, fr, headErr, A); if (car.u > PIT.wallU) { inp.brake = Math.min(inp.brake, car.u < D.INNER ? 0.42 : 0.6); if (Math.abs(car.latSpeed) > 2.5) inp.brake *= 0.4; } return inp;
    }
    function wantsBox(d, car) {
      const m = d.m, n = d.wants, w = P.world, left = w.laps - car.lapS / L; if (!n || left < 1.3 || car.finished || d.cruise < 1) return false;
      if (n.flat) return true;
      if (n.fuelLaps < left + 0.15) { if (n.fuelLaps < 2.1 || (d.yellow > 0 && n.fuelLaps < left * 0.8 && left > 4)) return true; }
      if (left > 3 && (n.tires > 0.86 + 0.06 * d.care || (d.yellow > 0 && n.tires > 0.42 && left > 6))) return true;
      return n.body > 0.55 && left > 3 && !m.bodied && (m.bodied = 1);
    }

    function drive(d, car, cars, dt, v, fr, headErr) {
      const m = d.m, inp = d.input, A = d.aim || (d.aim = { uMin: 0, uMax: 0, flinch: 0, roomUp: false, vCap: 0, vt: 0 });
      m.t += dt; m.hitT += dt; m.lostT += dt; m.coolT -= dt;
      if (car.hand.t > 0) { car.hand.t -= dt; if (car.hand.t <= 0) car.hand.kind = ""; }

      if (car.out) return park(d, car, dt, v, fr, headErr, A);
      if (d.state === "parked") { d.state = "race"; car.stopped = false; m.outT = m.waved = 0; m.pit = { t: 0, go: 1 }; }      // they have put her right: out he goes
      // ---- a spin: race_ai's way out of it, but he knows who to thank
      if (d.state === "race") {
        const gone = Math.abs(headErr) > 1.25 || v < -1 || (v > 12 && headErr > .52 && car.u < 0 && car.yawRate > .62);
        if (gone) { d.state = "recover"; d.recover = 0; P.lost(d); m.pass = null; m.shove = null; }
        else if (v < 2 && inp.throttle > 0.4) { d.stuckT += dt; if (d.stuckT > 1.2) { d.state = "recover"; d.recover = 0; } }
        else d.stuckT = 0;
      }
      if (d.state === "recover") { d.tactic = "recover"; car.eyes.yaw = clamp(headErr, -1, 1); m.home = null; const way = AI.recover(d, car, cars, dt, headErr); return heave(d, car, dt, headErr) || way; }
      m.wedgedT = 0;

      m.sense -= dt;
      const think = m.sense <= 0; if (think) { m.sense = 0.1; sense(d, car, cars, v); }
      mistakes(d, car, dt);
      const green = !(d.yellow > 0) && d.cruise >= 1;
      if (P.pits && !m.pit && think && car.lap >= 1) { const sd = core.ds(0, car.s); if ((sd > 370 || sd < -350) && wantsBox(d, car)) { m.pit = { t: 0, go: 0 }; m.pass = m.shove = null; } }
      if (m.pit) { eyes(d, car, null, null, null, 0, headErr, v, dt); return box(d, car, cars, dt, v, fr, headErr, A); }

      // ---- the ground he has: neighbours, the car ahead, the man behind ------
      let uMin = D.INNER + 1.1, uMax = D.WALL_U - 2.0, vCap = Infinity, flinch = 0, roomUp = false;
      const pit = car.u < PIT.wallU && core.ds(0, car.s) > PIT.s0 - 3 && core.ds(0, car.s) < PIT.s1;
      if (pit) { vCap = PIT.speed; uMin = PIT.u - PIT.w / 2 + 1.2; uMax = PIT.wallU - 1.4; }
      else if (car.u < D.INNER + 1.1) { uMin = car.u - 1; if (car.u < D.APRON_IN) vCap = PIT.speed; }
      const mine = car.vel.x * fr.nx + car.vel.z * fr.nz, plan = (s) => AI.lineU(s) * (1 - d.w) + d.laneU * d.w;
      let ahead = null, gapA = 1e9, back = null, gapB = -1e9, below = null, above = null;
      for (let i = 0; i < cars.length; i++) {
        const o = cars[i]; if (o === car) continue;
        const gap = core.ds(car.s, o.s); if (gap < -20 || gap > 130) continue;
        const du0 = o.u - car.u, of = core.frame(o.s, _o);
        const du1 = du0 + (o.vel.x * of.nx + o.vel.z * of.nz - mine) * .4;
        const du = Math.abs(du1) < Math.abs(du0) && sgn(du1) === sgn(du0) ? du1 : du0;
        const shoving = m.shove === o;
        // somebody slowing for pit road at the bottom of three: leave him the bottom
        if (gap > -5 && gap < 75 && car.u > -5.5 && (o.u < -5.5 && o.speed < v - 5 && !o.out || boxing(o))) uMin = Math.max(uMin, -4.0);
        if (!shoving && Math.abs(gap) < 6.0 + Math.max(0, v - o.speed) * 0.4 && Math.abs(du) < 3.9) {
          const rm = 2.42 + 0.35 * d.clean + room(d, o) * 0.3;
          if (du > 0) { uMax = Math.min(uMax, o.u - rm); roomUp = true; } else uMin = Math.max(uMin, o.u + rm);
          const c = rm - 0.05 - Math.abs(du); if (c > 0) flinch += (du > 0 ? -1 : 1) * c;
        }
        // beside me. A man who has had him there gives the lane back only when he is clear of him: the clean ones by a car and a half, the others by a coat of paint
        const near = o === m.mate ? (gap < 0 ? 7 + 4 * d.clean + 2 * P.like(car.id, o.id) : 6.5) : 5.8;
        if (Math.abs(gap) < near && Math.abs(du0) < (o === m.mate ? 9 : 6.2) && o.speed > 12) { if (du0 > 0) { if (!above || o.u < above.u) above = o; } else if (!below || o.u > below.u) below = o; }
        const slow = o.speed < 25, seen = !slow || m.known[o.id] || o.hazard;      // a car stopped round the corner is only stopped once he knows it
        if (gap > 0 && gap < (slow && seen ? 130 : 45) && Math.abs(plan(o.s) - o.u) < (slow ? 3.6 : 2.4) && gap < gapA) { ahead = o; gapA = gap; }
        if (gap < -4.8 && gap > -18 && o.speed > v - 1.5 && gap > gapB) { back = o; gapB = gap; }
      }
      if (uMin > uMax) uMin = uMax = (uMin + uMax) / 2;
      // too hot into the corner, he is busy with his own car: it washes up into whoever is out there
      if (d.mistake === "late" || d.mistake === "wide") { uMax = D.WALL_U - 2.0; roomUp = false; if (flinch < 0) flinch = 0; }
      m.mate = above || below; m.sideT = m.mate ? m.sideT + dt : 0; m.over = above;

      // ---- what the car has left, and how much of it he will use -------------
      const pace = paceNow(d, car, ahead, gapA, dt, green);

      // ---- where to be ---------------------------------------------------------
      let laneT = null, wT = null, rate = 2.3 + d.aggression * 1.4;
      d.tactic = d.yellow ? "caution" : "line";
      const lim = AI.mayDo(car.s + Math.max(v, 0) * 0.15, d.laneU, d.w), corner = lim < 64, hazard = ahead && (ahead.hazard || ahead.speed < 12 || ahead.finished || ahead.out);
      if (ahead && gapA < 14 && car.draft > .2) m.stuck += dt; else m.stuck = Math.max(0, m.stuck - dt * 2);

      if (car.lapS < 110 && car.lap === 0) { laneT = d.gridU; d.w = 1; }                       // his column until the field has strung out
      else if (pit) laneT = PIT.fastU;
      else if (car.u < D.INNER - 0.5 && !m.limp) laneT = car.u < D.INNER && !clearToJoin(car, cars, v) ? car.u : car.u + 2.5;
      else if (m.limp) { laneT = D.INNER - 3.2; uMin = D.APRON_IN + 1.5; vCap = Math.min(vCap, car.wheels.some((t) => t.flat) ? 21 : 30); d.tactic = "limp"; rate = 3; }
      else {
        if (green && !d.cruising) { m.shoveT = Math.max(0, m.shoveT - dt); if (m.shoveT <= 0) m.shove = null; }
        if (green && think && !m.shove && m.coolT <= 0 && car.lap >= 1 && v > 28) owe(d, car, cars, corner);
        // passing: decided once, held until it is made or lost
        const pass = m.pass;
        if (pass) {
          const o = pass.o, g = core.ds(car.s, o.s); pass.t += dt;
          if (g < -7.5) { m.pass = null; m.stuck = 0; if (car.id !== o.id && pass.t > 1) thank(d, o); }
          else if (g > 17 || !green || o.speed < 14 || (pass.t > 7 && g > 3 && o.speed > v + 0.5) || pass.t > 34) { m.pass = null; m.noPass = 2 + d.rand() * 5 * (1.3 - d.attack); }
          else {
            // beside him the lane is his own business; getting there, it is a car's width off the other fellow
            const side = pass.side;
            if (Math.abs(g) < 5 && Math.abs(o.u - car.u) > 2.4) { laneT = half(d, side < 0 ? below ? 0 : -1 : above ? 0 : 1, !!(below && above)); wT = _w; }
            else laneT = o.u + side * (o.speed < 25 ? 4.5 : 3.3);
            d.tactic = side < 0 ? "inside" : "outside";
          }
        } else if (ahead && !d.yellow) {
          const closing = v - ahead.speed, quick = AI.mayDo(ahead.s, ahead.u, 1) * pace;
          const wants = hazard || quick > ahead.speed + .7 - .6 * d.attack || closing > 1.2 || m.stuck > .5 + 2.2 * d.patience - (d.last ? 1 : 0);
          const near = gapA - 5 < 4.5 + Math.max(0, closing) * 1.3 || (m.stuck > 1 && gapA < 15);
          if (wants && near && (m.noPass <= 0 || hazard)) {
            const side = choose(d, car, ahead, cars, uMin, uMax);
            if (side) { m.pass = { o: ahead, side, t: 0 }; laneT = ahead.u + side * 3.3; d.tactic = side < 0 ? "inside" : "outside"; }
            else m.noPass = 0.3;
          }
          if (laneT == null && !corner && v > 32 && gapA > 7 && gapA < 26 && Math.abs(ahead.u - car.u) < 1.9 && car.motor.water < 113) { laneT = clamp(ahead.u, car.u - 1.4, car.u + 1.4); d.tactic = "draft"; }
          else if (laneT == null && !corner && car.motor.water > 113 && gapA < 14) { laneT = car.u + (car.u > 0 ? -1.8 : 1.8); d.tactic = "air"; }           // out of the tow: she is boiling
          if (laneT == null && gapA < 9 && Math.abs(ahead.u - car.u) > 1.0) laneT = ahead.u > car.u ? Math.min(car.u + 0.3, ahead.u - AI.ROOM) : Math.max(car.u - 0.3, ahead.u + AI.ROOM);
        }
        m.noPass -= dt;
        // two wide, and it is not my pass: I have a lane and I keep it
        if (laneT == null && (below || above) && green) { laneT = half(d, below ? (above ? 0 : 1) : -1, wide3(cars, car, below || above)); wT = _w; d.tactic = above ? "inside" : "outside"; }
        // somebody coming
        const lapped = back && back.lapS > car.lapS + L * .8;
        if (laneT == null && lapped && green && gapB < -9) { laneT = Math.min(uMax, car.u + 1.7); d.tactic = "yield"; }
        else if (laneT == null && back && green && !lapped) {
          const hold = d.attack * (d.last ? 1.25 : 0.85) - 0.4 * P.like(car.id, back.id);
          if (P.like(car.id, back.id) > 0.45 && d.last && !corner && d.rand() < 0.5) laneT = Math.max(car.u, car.u + 1);
          else if (hold > 0.35 && back.u < car.u - 1.1 && gapB < -7.5 && back.speed > v + 0.3) { laneT = Math.max(back.u + AI.ROOM, car.u - 3 * hold); d.tactic = "cover"; }
          else if (hold > 0.7 && back.u > car.u + 1.1 && gapB < -7.5 && back.speed > v + 0.3) { laneT = Math.min(back.u - AI.ROOM, car.u + 2.4 * hold); d.tactic = "cover"; }
        }
        // nothing to do: where the track is quickest tonight
        if (laneT == null && m.home != null && green) { laneT = m.home; wT = 0.55; d.tactic = "line"; rate *= 0.7; }
        // the finger he owes somebody
        if (m.shove) {
          const o = m.shove, g = core.ds(car.s, o.s);
          if (g < -3.5 || g > 14 || o.speed < 14 || d.yellow) { m.shove = null; m.shoveT = 0; }
          else if (m.bump) { laneT = o.u - 0.25; rate = 4; d.tactic = "bump"; }                               // straight into the back of him, as he lifts
          else { laneT = g > 2.2 ? o.u - 1.75 : o.u - 0.6; rate = 6; d.w = Math.min(1, d.w + dt * 3); d.tactic = "bump"; }   // a nose in the left rear, and up
        }
        // a bumper lying in the road
        const db = P.world.debris;
        for (let i = 0; i < db.length; i++) {
          const q = db[i], g = core.ds(car.s, q.s); if (g < 4 || g > 25 + v * 1.3 || q.y > car.pos.y + 1.4) continue;
          if (v * 0.45 > g) continue;                                                                              // too late to have seen it
          const path = plan(q.s), off = q.u - path; if (Math.abs(off) > 1 + q.half + 0.4) continue;
          const side = off > 0 ? -1 : 1, t = q.u + side * (1.5 + q.half);
          laneT = t > uMin && t < uMax ? t : q.u - side * (1.5 + q.half); rate = Math.max(rate, 5); d.w = Math.min(1, d.w + dt * 3); break;
        }
      }
      // ---- the car ahead, in his lane -------------------------------------------
      if (ahead && ahead !== m.shove && Math.abs(ahead.u - car.u) < (ahead.speed < 25 ? 3.6 : 2.4)) {
        const tight = hazard ? 3.2 : d.yellow ? 5 : clamp(1.9 - 1.2 * d.nerve + (corner ? 0.9 : 0) + 1.1 * room(d, ahead) - (d.last ? .3 : 0), 0.45, 3.4);
        const rm = Math.max(0, gapA - 4.95 - tight);
        vCap = Math.min(vCap, Math.sqrt(Math.max(0, ahead.speed) ** 2 + 2 * 9 * rm) - 0.25 + (rm > 0 ? 0 : (gapA - 4.95 - tight) * 1.5));
      }
      // ---- trouble in front ------------------------------------------------------
      if (m.evade && !pit) {
        const E = m.evade; laneT = E.u; rate = 7.5; d.w = Math.min(1, d.w + dt * 4); d.tactic = "dodge"; vCap = Math.min(vCap, E.v);
        if (E.u < D.INNER) uMin = Math.min(uMin, E.u - 1);
      }
      if (d.cruise < 1) words(d, car, cars, v, (q) => { laneT = q.u; vCap = Math.min(vCap, q.v); rate = 4; d.w = 1; });

      if (d.force) { laneT = d.force[0]; wT = d.force[1]; }
      AI.steerLane(d, car, laneT, rate, dt, wT);
      A.uMin = uMin; A.uMax = uMax; A.flinch = flinch; A.roomUp = roomUp; A.vCap = vCap;
      A.vt = lim * pace * (d.cruise < 1 && !m.words ? 1 : 1);
      if (d.yellow > 0) A.vt = Math.min(A.vt, 62 * d.yellow * (m.nose < 500 && m.nose > 11 ? 1.45 : 1));          // everybody closes up on the man in front of him; the first one sets the pace
      else if (d.cruise < 1) A.vt = Math.min(A.vt, m.words ? 48 : 42);
      if (m.shove && m.shoveT > 0) A.vt = Math.max(A.vt, Math.min(m.shove.speed + (m.bump ? 2.2 : 3.4), lim * 1.03));
      AI.follow(d, car, v, fr, headErr, A);
      // ---- what goes wrong
      if (m.panic > 0) { m.panic -= dt; inp.throttle = 0; inp.brake = 1; inp.steer = clamp(inp.steer + m.jerk, -1, 1); }
      eyes(d, car, below, above, back, gapB, headErr, v, dt);
      return inp;
    }

    // how much more (+) or less (-) room than usual he gives that car
    function room(d, o) {
      if (o.hazard) return 0.6;
      const q = P.like(d.car.id, o.id), h = P.byCar.get(o);
      return clamp((d.clean - 0.5) * 0.7 + q * 0.9 + (h && h.clean < 0.3 && d.calm > 0.5 ? 0.25 : 0), -0.9, 1);
    }
    function thank(d, o) { /* a clean pass costs nobody anything */ if ((P.pairs[pairKey(d.car.id, o.id)] || { t: -9 }).t < d.car.t - 6) feel(o.id, d.car.id, 0.03); }

    /* HIS SHARE OF THE TRACK with a car beside him: side -1 he is inside, +1
       outside, 0 in the middle. The line, squeezed into it (race_ai steerLane):
       returns the lane and leaves how hard it is squeezed in _w. */
    function half(d, side, three) {
      if (side < 0) { _w = three ? 0.62 : 0.42; return -7.5; }
      if (side > 0) { _w = three ? 0.47 : 0.27; return 7.8; }
      _w = 0.62; return -1.6;
    }
    function boxing(o) { const h = P.byCar.get(o); return !!(h && h.m.pit && !h.m.pit.go); }
    // coming back up from the apron: not under the nose of somebody
    function clearToJoin(car, cars, v) {
      if (core.ds(0, car.s) > 330 || car.speed < 14) return true;                                          // no more apron to wait on
      for (let i = 0; i < cars.length; i++) { const o = cars[i]; if (o === car || o.u < car.u + 0.8 || o.u > -1) continue; const g = core.ds(car.s, o.s); if (g < 7 && g > -8 - Math.max(0, o.speed - v) * 2) return false; }
      return true;
    }
    // is there a third one out there, the other side of him?
    function wide3(cars, car, o) {
      for (let i = 0; i < cars.length; i++) { const q = cars[i]; if (q !== car && q !== o && q.speed > 12 && Math.abs(core.ds(car.s, q.s)) < 6 && Math.abs(q.u - car.u) < 8) return true; }
      return false;
    }

    // ---- ten times a second: look round -----------------------------------------
    function sense(d, car, cars, v) {
      const m = d.m, id = car.id;
      m.home2 = (m.home2 || 0) - 0.1;
      // pressure: a man on the bumper, lap after lap
      let on = 0, tail = 1e9, nose = 1e9;
      for (let i = 0; i < cars.length; i++) {
        const o = cars[i]; if (o === car || o.hazard) continue;
        const g = core.ds(car.s, o.s), du = Math.abs(o.u - car.u);
        if (g < 0) tail = Math.min(tail, -g); else if (!o.out && o.lapS > car.lapS - 40) nose = Math.min(nose, g);
        if (g < 0 && g > -11 && o.speed > 25) on = Math.max(on, 1 + g / 14);
        if (Math.abs(g) < 4.6 && du > 1.7 && du < 4.8 && v > 25) {                             // door to door, and nobody has touched
          const p = P.pairs[pairKey(id, o.id)] || (P.pairs[pairKey(id, o.id)] = { t: -9, mag: 0, side: 0 });
          p.side += 0.05; if (p.side > 3 && car.t - p.t > 3) { p.side = 0; feel(id, o.id, 0.05 + 0.04 * d.clean); if (!P.byCar.get(o)) feel(o.id, id, 0.05); else feel(o.id, id, 0.05); }
        }
        // is he in trouble, and do I know it yet?
        const trouble = !o.finished && v > 15 && (o.speed < 20 && !(o.lapS < 60 && o.lap === 0) || Math.abs(o.latSpeed) > 9 && o.speed < 45);
        if (trouble && g > 0 && g < 230) {
          if (!m.known[o.id]) {
            const screened = cars.some((q) => q !== car && q !== o && core.ds(car.s, q.s) > 2 && core.ds(car.s, q.s) < 13 && Math.abs(q.u - car.u) < 1.6);
            if (m.saw[o.id] == null) m.saw[o.id] = 0.18 + (d.profile ? d.profile.reaction : .18) * 1.5 + (1 - d.skill) * 0.35 + (screened ? 0.35 : 0) + (g > 120 ? 0.7 : 0) + d.rand() * 0.2;
            m.saw[o.id] -= d.yellow ? 0.3 : 0.1;
            if (m.saw[o.id] <= 0) { m.known[o.id] = 1; if (g < 75 && d.rand() > 0.35 + d.calm * 0.75) { m.panic = 0.35 + d.rand() * 0.5; m.jerk = (d.rand() - 0.5) * 0.5; } }
          }
        } else if (!trouble) { m.known[o.id] = 0; m.saw[o.id] = null; }
      }
      for (let i = 0; i < cars.length; i++) if (cars[i].hazard) m.known[cars[i].id] = 1;
      m.press = clamp(m.press + (on > 0 ? on * 0.0032 * (1.25 - d.calm) : -0.006), 0, 1);
      m.tail = tail; m.nose = nose; evade(d, car, cars, v);
      // the home lane: is there anywhere quicker than the line?
      m.homeT -= 0.1;
      if (m.homeT <= 0) { m.homeT = 3 + d.rand() * 3; m.home = home(d, car); }
      m.wantT = (m.wantT || 0) - 0.1;
      if (m.wantT <= 0) { m.wantT = 1; d.wants = car.needs(); const w = car.wheels; m.limp = w.some((t) => t.flat || (t.leak > 0 && t.cold < 22)); }
      if (m.lostT < 6 && m.lostT > 2.5 && !m.fist && d.temper > 0.4) { m.fist = 1; gesture(car, "fist", 2.6); }
      if (m.lostT > 20) m.fist = 0;
      // it cools
      const rg = P.regard[id]; if (rg) for (const k in rg) if (rg[k] < 0) rg[k] = Math.min(0, rg[k] + 0.1 * 0.0016 * (1.2 - d.temper)); else rg[k] = Math.max(0, rg[k] - 0.1 * 0.0004);
    }
    function gesture(car, kind, t, side) { car.hand.kind = kind; car.hand.t = t; car.hand.side = side || 1; }

    /* THE FASTEST WAY ROUND TONIGHT. The line goes everywhere from the wall to
       the bottom, so it is worth the mean of what it crosses; a lane is worth
       its own strip. Everybody has the same track and his own idea of it. */
    function home(d, car) {
      const g = P.world.groove, Q = AI.lanes(), PL = AI.plan();
      if (car.t !== lineGT) { lineGT = car.t; let q = 0, n = 0; for (let s = 0; s < L; s += 14) { if (Math.abs(core.frame(s, _o).k) < .006) continue; q += g.at(s, AI.lineU(s)); n++; } lineG = q / n; }
      const cost = (t, gr) => t * (1 - 0.62 * (gr - 1));
      let best = cost(PL.t, lineG) - 0.02, at = null;
      for (const q of Q) { if (q.u > HIGH + .1 || q.u < LOW - .5) continue; const c = cost(q.t, g.lane(q.u)) + 0.10 - 0.05 * d.groove * (q.u / 7) - (d.m.home === clamp(q.u, LOW, HIGH) ? 0.05 : 0); if (c < best) { best = c; at = clamp(q.u, LOW, HIGH); } }
      return at;
    }

    // ---- how fast ---------------------------------------------------------------
    function paceNow(d, car, ahead, gapA, dt, green) {
      const m = d.m, r = car.real, W = car.wheels, w = P.world;
      let p = d.base;
      // he drives to the grip he has: the tyres' own, and the strip he is on
      const strip = w.groove.at(car.s + car.speed * 0.5, car.u);
      p *= 1 + 1.05 * (r.gT - 0.965) + 0.9 * (Math.min(1.03, strip) - 1.01);
      // the ones who look after them ease off when the right front is hot, and more when it is going away too soon
      const hot = Math.max(0, W[1].temp - 108, W[3].temp - 110), worst = Math.max(W[1].wear, W[3].wear);
      const plan = 0.06 + 0.78 * clamp((car.lapS / L + 1) / Math.min(w.stint, w.laps * 1.05), 0, 1);
      m.save = d.last || !green ? 0 : clamp((worst - plan) * 0.12, 0, 0.022) * d.care + Math.min(0.02, hot * 0.0011) * (0.35 + d.care);
      if (d.profile && !d.last && worst < 0.5) m.save += 0.007 * d.profile.closer;
      // nobody near him: he rides, and keeps the car under him for when it counts
      if (green && !d.last && m.tail > 10 && m.nose > 45) m.save += (0.022 + 0.018 * d.care) * clamp((m.tail - 10) / 18, 0, 1) * clamp(1.7 - car.lapS / L / w.laps * 1.6, 0, 1);
      p -= m.save; if (d.last) p += 0.006 * (d.profile ? d.profile.closer : .3) + 0.004;
      p *= 1 - 0.03 * r.fatigue * (1.2 - d.calm);
      p *= 1 - 0.04 * (car.damage.aero + car.damage.front * .5) - Math.min(0.03, Math.abs(car.bent) * 1.6);
      if (m.over && green) p -= 0.008 + 0.010 * d.clean;                    // a man on his right: he cannot let it wash up
      for (const t of W) if (t.rub > 0.35) p -= 0.012 * d.care;
      if (car.motor.water > 126) p -= 0.03 * d.care;
      // a man with something to settle finds a little; one waiting for him loses a lot
      let worstMan = 0; const rg = P.regard[car.id]; if (rg) for (const k in rg) worstMan = Math.min(worstMan, rg[k]);
      if (worstMan < -0.5) p += 0.006 * d.temper;
      if (d.mistake === "late") p = Math.min(1.03, p * 1.05);
      return clamp(p, 0.6, 1.03);
    }

    function mistakes(d, car, dt) {
      const m = d.m;
      if (d.mistake) { d.mistakeT -= dt; if (d.mistakeT <= 0) d.mistake = null; return; }
      if (d.yellow || car.lapS < 120) return;
      const f = 1 + 3.2 * m.press + 1.5 * car.real.fatigue + (m.lostT < 40 ? d.temper * 1.5 : 0);
      if (d.rand() < dt * f * (0.0055 + 0.034 * (1 - d.skill) * (1 - d.skill))) {
        const r = d.rand();
        d.mistake = r < 0.34 ? "late" : r < 0.55 ? "lift" : r < 0.8 ? "wide" : "wiggle";
        d.mistakeT = d.mistake === "late" ? 2.2 : d.mistake === "wide" ? 1.5 : d.mistake === "lift" ? 0.5 : 0.8;
        d.wigPhase = d.rand() * 6.28;
        if (d.mistake === "wide") d.laneU = Math.min(HIGH + 0.8, car.u + 2.2);
        m.press *= 0.4;
      }
    }

    // ---- which side of him ---------------------------------------------------------
    function choose(d, car, o, cars, uMin, uMax) {
      const g = P.world.groove, rm = o.speed < 25 ? 4.5 : 3.3; let best = 1e9, win = 0;
      for (let side = 1; side >= -1; side -= 2) {
        const u = o.u + side * rm; if (u < D.INNER + 1.1 || u > D.WALL_U - 1.9 || u < uMin - .2 || u > uMax + .2) continue;
        let bad = false, wide = 0;
        for (let i = 0; i < cars.length && !bad; i++) {
          const q = cars[i]; if (q === car || q === o) continue;
          const gp = core.ds(car.s, q.s), soon = gp + clamp(q.speed - car.speed, -18, 18) * .65;
          if ((gp > -6 && gp < 16 || soon > -6 && soon < 9) && Math.abs(q.u - u) < AI.ROOM - .3) bad = true;
          else if (gp > -5.5 && gp < 14 && q.u > Math.min(car.u, u) - 2.2 && q.u < Math.max(car.u, u) + 2.2) bad = true;
          if (Math.abs(core.ds(o.s, q.s)) < 5 && Math.abs(q.u - o.u) < 5) wide++;
        }
        if (bad || (wide && d.nerve + (d.last ? .3 : 0) < .52)) continue;                       // three wide is not for everybody
        let c = Math.abs(u - car.u) * 0.5 - (g.lane(u) - 1) * 55 + wide * 1.2 * (1 - d.nerve);
        c -= side * d.groove * 1.6; if (side < 0) c -= 0.7;
        if (c < best) { best = c; win = side; }
      }
      return win;
    }

    // ---- trouble in front: which hole -------------------------------------------------
    function evade(d, car, cars, v) {
      const m = d.m; let any = false, near = 1e9;
      for (let i = 0; i < cars.length; i++) { const o = cars[i]; if (!m.known[o.id] || o === car) continue; const g = core.ds(car.s, o.s); if (g > -3 && g < 40 + v * 2.2) { any = true; near = Math.min(near, g); } }
      if (!any || v < 8) { m.evade = null; return; }
      let best = 1e9, bu = car.u, bc = 0;
      for (const u of HOLES) {
        let cost = Math.abs(u - car.u) * 0.28 + (u < D.INNER ? 1.1 : 0) + (u > 5 ? 0.6 : 0), clear = 9;
        for (let i = 0; i < cars.length; i++) {
          const o = cars[i]; if (o === car) continue;
          const g = core.ds(car.s, o.s);
          if (m.known[o.id]) {
            if (g < -3 || g > 40 + v * 2.2) continue;
            const t = Math.max(0, g - 4) / Math.max(6, v - o.speed * 0.6), of = core.frame(o.s, _o), ud = o.vel.x * of.nx + o.vel.z * of.nz;
            // where he will be: still going the way he is going, and down the hill as he slows
            const pu = clamp(o.u + ud * Math.min(t, 1.1) * 0.8 - (o.speed > 5 && Math.abs(o.latSpeed) > 4 ? Math.min(2.6, t * 1.5) : 0), D.APRON_IN, D.WALL_U - 1);
            const c = Math.abs(u - pu); clear = Math.min(clear, c); if (c < 4.2) cost += (4.2 - c) * 5 / (0.5 + t * 0.35);
          } else if (g > -6 && g < 9 && Math.abs(o.u - u) < 2.8 && Math.abs(o.u - car.u) > 1.6) cost += 6;                       // there is somebody there already
          else if (g > -6 && g < 9 && (o.u - car.u) * (o.u - u) < 0) cost += 5;                                                    // or in the way of it
        }
        if (m.evade && Math.abs(m.evade.u - u) < 0.1) cost -= 1.6;
        if (cost < best) { best = cost; bu = u; bc = clear; }
      }
      const stop = bc < 3.3 ? Math.sqrt(2 * 9.5 * Math.max(0, near - 7)) : near < 70 ? Math.max(20, v - 6) : v;
      m.evade = { u: bu, v: stop }; m.pass = null; m.shove = null;
    }

    // ---- what he owes somebody ---------------------------------------------------------
    function owe(d, car, cars, corner) {
      const m = d.m; if (m.shoves >= 3) return;
      const late = car.lapS / L > P.world.laps * 0.6;
      for (let i = 0; i < cars.length; i++) {
        const o = cars[i]; if (o === car || o.hazard || o.out || o.speed < 22) continue;
        const g = core.ds(car.s, o.s); if (g < 3.5 || g > 12) continue;
        const q = P.like(car.id, o.id), line = Math.abs(o.u - car.u);
        // the hot ones do it now; the others remember until it matters
        if (q < -0.42 + 0.14 * d.temper + (late ? 0.08 : 0) && line < 3.4 && d.rand() < 0.10 * (0.25 + d.temper) && d.clean < 0.8) {
          m.shove = o; m.bump = 0; m.shoveT = 2.4; m.shoves++; m.coolT = 14; m.pass = null; feel(car.id, o.id, 0.45); return;
        }
        // stuck behind a slower man who will not move, coming to the corner: the bumper
        if (g < 7.5 && line < 1.5 && m.stuck > 1.0 + 2.6 * d.patience && q < 0.25 && d.clean + 0.25 * d.rand() < 0.8 && AI.mayDo(car.s + 45, car.u, 1) < 60 && d.rand() < 0.3 * d.nerve * (d.last ? 2 : 1)) {
          m.shove = o; m.bump = 1; m.shoveT = 1.1; m.shoves++; m.coolT = 9; m.stuck = 0; return;
        }
      }
    }

    /* AFTER THE FLAG. A man who was put in the wall drives up alongside whoever
       did it and leans on him twice; a man who was raced clean puts a hand out. */
    function words(d, car, cars, v, go) {
      const m = d.m; m.words = 0; if (m.said) return;
      let o = null, q = 0; for (let i = 0; i < cars.length; i++) { const c = cars[i], r = c === car ? 0 : P.like(car.id, c.id); if (Math.abs(r) > Math.abs(q)) { q = r; o = c; } }
      if (!o || o.out || (q > -0.34 && q < 0.4)) return;
      const g = core.ds(car.s, o.s); if (Math.abs(g) > 260 || o.speed < 12) return;
      m.words = 1; m.wordT = (m.wordT || 0) + 0;
      const side = o.u > 0 ? -1 : 1;
      if (g > 5) return go({ u: o.u + side * 3.4, v: o.speed + clamp(g * 0.35, 0.5, 9) });
      if (g < -5) return go({ u: o.u + side * 3.4, v: Math.max(18, o.speed - 6) });
      m.wordT += 1 / 60; if (car.hand.t <= 0) gesture(car, q < 0 ? "fist" : "wave", 2.4, car.u < o.u ? -1 : 1);
      const lean = q < 0 && Math.sin(m.wordT * 3) > 0.55 ? 1.2 : 3.2;
      if (m.wordT > 4.2) { m.said = 1; if (q < 0) feel(car.id, o.id, 0.3); }
      go({ u: o.u + side * lean, v: Math.max(15, o.speed + clamp(g * 0.6, -2, 2)) });
    }

    /* wedged against something and going nowhere: rock it, first one way, then the other */
    function heave(d, car, dt, headErr) {
      const m = d.m, inp = d.input;
      if (m.heave > 0) m.heave -= dt;
      else {
        m.wedgedT = Math.abs(car.speed) < 1.2 && Math.abs(car.latSpeed) < 1.2 && !(inp.brake && !inp.throttle && d.revT > 0) ? (m.wedgedT || 0) + dt : 0;
        if (m.wedgedT < 3.2) return null;
        m.wedgedT = 1.6; m.heave = 1.7; m.heaveD = m.heaveD > 0 ? -1 : 1; d.revT = 0;
      }
      inp.hold = false; inp.throttle = m.heaveD > 0 ? 0.95 : 0; inp.brake = m.heaveD > 0 ? 0 : 1; inp.steer = -sgn(headErr) * m.heaveD * 0.9;
      return inp;
    }

    // ---- she is done: down off the banking, and stop -----------------------------------------
    function park(d, car, dt, v, fr, headErr, A) {
      const inp = d.input, m = d.m; d.tactic = "out"; inp.hold = false;
      m.outT = (m.outT || 0) + dt;
      const off = D.INNER - 4.4;
      if (Math.abs(headErr) > 0.9 && (Math.abs(v) > 3 || Math.abs(car.latSpeed) > 3)) { inp.hold = true; inp.brake = 1; inp.throttle = 0; inp.steer = clamp(-car.yawRate * .18, -.5, .5); return inp; }
      if (car.u < D.INNER - 2.2 && (v < 16 || car.u < D.APRON_IN - 1)) {                 // clear of it
        inp.hold = true; inp.brake = clamp(0.25 + (12 - v) * 0.02, 0.2, 1); inp.throttle = 0; inp.steer = clamp(headErr * -1, -.4, .4);
        if (v < 0.3) { inp.brake = 1; d.state = "parked"; car.stopped = true; if (!m.waved) { m.waved = 1; gesture(car, d.temper > 0.6 ? "fist" : "net", 4); } }
        return inp;
      }
      // coast or crawl down to the apron on what is left of her
      d.laneU = Math.max(off, Math.min(d.laneU, car.u) - dt * 4.5); d.w = 1;
      A.uMin = D.APRON_IN + 1; A.uMax = D.WALL_U - 2; A.flinch = 0; A.roomUp = false; A.vCap = 1e9; A.vt = car.motor.blown || car.wheels.some((t) => t.broke) ? 9 : 16;
      if (Math.abs(headErr) > 0.9) { inp.hold = false; inp.brake = 0; inp.throttle = 0.7; inp.steer = -sgn(headErr) * 0.8; return inp; }
      AI.follow(d, car, v, fr, headErr, A); if (v > A.vt) { inp.brake = v > 30 ? 0.12 : 0.05; } else inp.throttle = Math.max(inp.throttle, 0.6);
      return inp;
    }

    /* where his head is: into the corner, the mirror, the car on his door */
    function eyes(d, car, below, above, back, gapB, headErr, v, dt) {
      const m = d.m; m.lookT -= dt;
      if (m.lookT <= 0) {
        const r = d.rand(); m.lookT = 0.35 + d.rand() * 0.9;
        m.look = above && r < 0.35 ? -1.0 : below && r < 0.5 ? 0.95 : back && gapB > -12 && r < 0.45 ? -0.42 : 0;
      }
      const k = core.frame(car.s + 28, _o).k;
      car.eyes.yaw += ((m.look || clamp(k * 26, -0.1, 0.42)) - car.eyes.yaw) * Math.min(1, dt * 9);
    }
  }

  const api = { paddock, WHO };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) { const CBZ = root.CBZ = root.CBZ || {}; CBZ.race = CBZ.race || {}; CBZ.race.men = api; }
})(typeof window !== "undefined" ? window : null);
