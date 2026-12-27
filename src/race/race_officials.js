/* ============================================================
   race/race_officials.js — RACE CONTROL: pit road, the stops, the
   cautions, the restarts, the penalties. No THREE, no DOM.

   race_session.js runs a race of laps. This is everything the officials
   and the crews do round it. A session made with {real:true} (the race
   page) needs it: R.officials.attach(session, opts), and from then on the
   session asks it what each car does whenever racing is not what that car
   is doing. race_wear.js says what state a car is in; the crews here are
   the only ones who change that. The city's Bullring has neither and runs
   exactly as it did.

   PIT ROAD. Down off the banking in turn 4, along the wall side of the
   garages at PIT.speed, into your own stall, out at turn 1. Whoever is
   over the limit where pit road begins is caught; so is whoever comes in
   while it is closed.

   A STOP is a real sequence of jobs with real times (JOBS below), done by
   five people and a man with a can. Every beat is an event on one clock
   (stop.t) and race_pit.js poses the bodies from that same clock: the
   wheels a car leaves on are the wheels the changers had finished.
   The side nearest the wall is done first, then the crew runs round. The
   car can leave whenever all four are on the ground and nobody has a nut
   off: two tires and go is simply leaving when the jack drops the first
   time. Leave with a nut loose and the wheel works its way off.
   Meanwhile one man looks at the body (bodyJob): a bumper hanging by a
   corner is taped up when there is time and torn off when there is not, a
   fender is pulled off the tire it rubs, a nose is pulled open for air.
   Nothing is mended until he has finished it. A wheel hanging off its
   links takes far longer, and she does not leave before it is done.

   THE CAUTION. A car stopped on the racing surface for most of a second,
   a wheel or a bumper lying in it, or somebody on foot, brings out the
   yellow; a man off the truck goes and picks it up. The pace car comes off pit
   road, the field runs up behind it in the order it is on the track, cars
   between it and the leader are waved round to the back, pit road opens
   when the leader is behind it, and the lap after the track is clear it
   drops off in turn 4 and the leader brings them to the line two by two.
   The leader goes when he likes inside the zone; past it, green comes out
   anyway. Nobody passes till then. If it would end under yellow, two more
   laps are run.

   DONE FOR. car.out (race_wear.js) says so. One whose engine let go with way
   on her rolls down pit road to her own stall if she will roll that far, one
   that ran dry the same, and is filled and sent; any other gets off the
   track as best she can and the trucks go to her.
============================================================ */
(function (root) {
  "use strict";
  const R = root && root.CBZ && root.CBZ.race;
  const core = (R && R.core) || (typeof require === "function" ? require("./race_core.js") : null);
  const PH = (R && R.physics) || (typeof require === "function" ? require("./race_physics.js") : null);
  const D = core.DIMS, L = D.L, PIT = core.PIT, G = 9.81;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const sdOf = (s) => core.ds(0, s);

  /* THE JOBS of a stop, seconds after the car stands still, for a crew of
     average hands (stop.k scales them). [from, to]. Side 0 is the wall side. */
  const JOBS = {
    loosen: [0.42, 0.86], jack: [0.55, 1.15], off: [1.15, 1.58], on: [1.58, 2.20], tight: [2.26, 2.74], drop: 2.92,
    round: 4.30,                       // everybody is at the far side by now
    fuelIn: 0.95, can: 4.0, swap: 1.3, // a can lasts this long, then the second one comes over the wall
    body: 1.1,                         // the tear-off is done and he has looked at her
  };
  const SIDE = JOBS.round - JOBS.loosen[0] + 0.05;                 // side 1 does the same beats this much later
  const CAN = 0.62;                    // of a tank in one can
  const PACE_V = 36, CATCH_V = 50, SLOW_V = 26;
  const LANE = PIT.fastU + 1.0;        // the lane they drive down pit road
  const IN0 = 23.5, IN1 = 8;            // the swing into a stall starts and ends this far before the mark
  const ZONE0 = -72, ZONE1 = -22;      // the restart zone, before the line
  const HOME = 78, HOMEU = PIT.boxU + 0.3;   // where the pace car waits: along the wall past the last stall, out of everybody's way
  const PEEL = PIT.inS - 34;           // where it drops off the banking

  function pitU(sd) {                  // the lane down the middle of pit road and its two blends
    const a = Math.abs(sd);
    if (a <= PIT.s1) return LANE;
    return LANE + (D.APRON_IN + 2.2 - LANE) * smooth((a - PIT.s1 - 2) / (PIT.outS - PIT.s1 - 4));
  }
  const swingIn = (d) => LANE + (PIT.boxU - LANE) * smooth((IN0 - d) / (IN0 - IN1));
  const onPitRoad = (car) => { const sd = sdOf(car.s); return sd > PIT.inS && sd < PIT.outS && car.u < pitU(sd) + 5; };

  const _f = {};
  /* hold a car to a path: at offset uP, running out at slope (du/ds), at speed vT */
  function follow(car, uP, slope, vT, out, hard) {
    const f = core.frame(car.s, _f), fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), v = car.speed, sp = car.spec;
    const head = Math.atan2(-(fx * f.nx + fz * f.nz), fx * f.tx + fz * f.tz);
    const k = f.k / Math.max(0.5, 1 + f.k * uP), av = Math.abs(v);
    const delta = Math.atan(sp.wb * k) + k * v * v / G * 0.010 - (Math.atan(slope) + head) * 0.9
      + Math.atan(1.6 * (car.u - uP) / (av + 6)) + (k * v - car.yawRate) * (0.05 + 0.06 * clamp((v - 20) / 30, 0, 1));
    out.steer = clamp(delta / sp.maxSteer, -1, 1);
    const e = vT - v; out.hold = false;
    out.throttle = e > 0 ? clamp(0.12 + e * 0.3, 0, hard ? 1 : 0.75) : 0;
    out.brake = e < -0.4 ? clamp(-e * 0.16 + 0.05, 0, 1) : 0;
    if (vT <= 0.05 && av < 0.7) { out.throttle = 0; out.brake = 1; out.hold = true; }
    return out;
  }
  // the speed that still stops (or slows to v1) in d metres at a m/s^2
  const brakeTo = (d, a, v1) => Math.sqrt(Math.max(0, (v1 || 0) * (v1 || 0) + 2 * a * Math.max(0, d)));

  function attach(S, o) {
    o = o || {};
    const bay = o.bay == null ? 7 : o.bay, rnd = o.random || Math.random;
    const say = o.on || function () {};
    const stalls = [];
    for (let i = 0; i < PIT.boxes; i++) if (i !== bay) stalls.push(i);
    const O = {
      S, state: "green", open: true, t: 0, since: 0, lap0: 0, cautions: 0, cautionLaps: 0,
      pace: { on: false, home: true, s: HOME, u: HOMEU, v: 0, yaw: 0, x: 0, y: 0, z: 0, lights: false, peel: false, spin: 0 },
      wrecks: [], busy: false, JOBS, SIDE, pitU, follow, onPitRoad, queue: [],
      stallOf: (e) => stalls[e.i % stalls.length], markS: (e) => PIT.boxS(stalls[e.i % stalls.length]),
      jobAt, fastest: 0,
    };

    // ---- each car's own sheet ----------------------------------------------------
    O.reset = function () {
      O.state = "green"; O.open = true; O.t = 0; O.since = 0; O.cautions = 0; O.cautionLaps = 0; O.wrecks.length = 0; O.queue.length = 0; O.rows.length = 0; O.busy = false; O.fastest = 0;
      Object.assign(O.pace, { on: false, home: true, s: HOME, u: HOMEU, v: 0, lights: false, peel: false });
      placePace(0); resetVeh();
      for (const e of S.entries) {
        const d = e.driver, pf = d && d.profile;
        e.pit = {
          stop: null, last: null, stops: 0, plan: "", mode: "", armed: false, pen: null, penLap: 0, loose: -1, looseT: 0, lost: -1,
          crew: e.player ? (o.crew || 1) : 0.93 + ((e.i * 37) % 11) / 11 * 0.22, saver: pf ? pf.patience : 0.5, gamble: pf ? pf.attack || 0 : 0.5, care: d && d.care != null ? d.care : 0.5,
          still: 0, bog: 0, dead: 0, react: 0, asked: false, wave: 0, want: null, bodied: false,
        };
        e.out = false; e.gone = false; e.foe = null; e.car.off = false; e.car.pitting = false;
      }
    };
    /* who put whom there: the last one whose doing a hard knock was (race_men.js
       works out the share), for the man who climbs out with something to say */
    if (S.men) S.men.onTouch = (A, B, mag, share) => {
      if (mag < 3) return; const a = S.entries[A.id], b = S.entries[B.id]; if (!a || !b) return;
      if (share > 0.35) b.foe = a; if (share < 0.65) a.foe = b;
    };

    // ---- rubber and fuel: read off the car ---------------------------------------------
    const lapFuel = (c) => c.fuelCap / (S.world.stint * 1.12);                          // liters a racing lap drinks
    O.capLaps = () => S.world.stint * 1.12;
    O.flat = (e) => { for (let i = 0; i < 4; i++) { const t = e.car.tires[i]; if (t.flat || t.leak > 0) return i; } return -1; };
    O.worst = (e) => { let w = 0; for (const t of e.car.tires) w = Math.max(w, t.wear); return w; };
    const limping = (e) => e.pit.lost >= 0 || !!(e.driver && e.driver.m && e.driver.m.limp);
    function fresh(e, i) {
      const n = e.pit; e.car.changeTires([i]);
      if (n.loose === i) n.loose = -1;
      if (n.lost === i) n.lost = -1;
    }

    // ---- the stop -------------------------------------------------------------------
    /* when job `name` of wheel w (0 FL 1 FR 2 RL 3 RR) starts and ends in this
       stop. The wall is on the car's right: wheels 1 and 3 are done first. */
    function jobAt(st, name, w) {
      const J = JOBS[name], far = w === 0 || w === 2, d = (far ? SIDE + st.lag0 : 0), x = st.slow[w] || 0;
      const late = name === "tight" ? x : 0;
      return [(J[0] + d) * st.k, (J[1] + d + late) * st.k];
    }
    function newStop(e) {
      const n = e.pit, c = e.car, laps = S.laps - Math.max(0, c.lap), short = laps <= 4 && O.worst(e) < 0.45 && O.flat(e) < 0 && n.lost < 0 && n.loose < 0;
      // enough to get home on, or all it holds (a fraction of the tank)
      const need = Math.min(c.fuelCap, (laps + 0.9) * lapFuel(c)) / c.fuelCap - c.fuel / c.fuelCap;
      const st = { t: 0, k: n.crew, slow: [0, 0, 0, 0], lag0: 0, done: false, up: false, half: false, side: 0, two: false, left: [0, 0, 0, 0], fuelT: 0, fuelNeed: need > 0.02 ? need : 0, can: 1,
        fresh: [0, 0, 0, 0], jobs: 0, body: null, mended: {}, tear: rnd() < 0.7, go: 0, by: e };
      // hands under pressure: one gun in a dozen does not bite the first time
      for (let i = 0; i < 4; i++) if (rnd() < 0.075) st.slow[i] = 0.7 + rnd() * 1.1;
      if (n.lost >= 0) st.slow[n.lost] = Math.max(st.slow[n.lost], 1.6);
      st.two = !e.player && short || (!e.player && n.want === "two");
      if (!e.player && n.want === "fuel") st.none = true;
      st.lag0 = Math.max(st.slow[1], st.slow[3]);
      return st;
    }
    O.half = (st) => (JOBS.drop + st.lag0) * st.k;                                   // the jack comes down on the wall side
    O.full = (st) => (JOBS.drop + SIDE + st.lag0 + Math.max(st.slow[0], st.slow[2])) * st.k;  // and on the far side
    O.fuelEnd = function (st) {                                                    // when the can comes out for good
      if (st.fuelNeed <= 0) return 0;
      const a = Math.min(st.fuelNeed, CAN), b = Math.max(0, st.fuelNeed - CAN);
      return (JOBS.fuelIn + a / CAN * JOBS.can + (b > 0 ? JOBS.swap + b / CAN * JOBS.can : 0)) * Math.sqrt(st.k);
    };
    /* WHAT THE BODY MAN DOES, worst first, one thing at a time and two at the
       most. z: which end or side; how: bar, tape, rip, pull; k: how much of it
       that mends (race_wear.js repair); part: what he has in his hands after. */
    function bodyJob(e, st) {
      const c = e.car, P = c.parts, W = c.wheels, m = st.mended, slow = O.state !== "green";
      for (let i = 0; i < 4; i++) if (W[i].broke) { const z = i < 2 ? "front" : "rear"; return { z, i, how: "bar", k: 1, secs: 13, must: true }; }
      if (st.jobs >= 2) return null;
      for (const z of ["front", "rear"]) {
        const part = z === "rear" ? (P.rearCover === 1 ? "rearCover" : "") : P.frontCover === 1 ? "frontCover" : P.splitter === 1 ? "splitter" : "";
        if (part && !m[z]) return slow ? { z, how: "tape", k: 0.75, secs: 5.4, part } : { z, how: "rip", k: 0.5, secs: 2.4, part };
      }
      let w = -1; for (let i = 0; i < 4; i++) if (W[i].rub > 0.25 && (w < 0 || W[i].rub > W[w].rub)) w = i;
      if (w >= 0) { const end = w < 2 ? "front" : "rear", side = w & 1 ? "right" : "left", z = c.damage[side] >= c.damage[end] ? side : end; if (!m[z]) return { z, how: "pull", k: 0.85, secs: 2.6 }; }
      if (!m.front && (c.damage.front > 0.3 || c.motor.water > 122 || c.motor.grille > 0.4)) return { z: "front", how: "pull", k: 0.7, secs: 3 };
      if (slow) for (const z of ["rear", "right", "left"]) if (!m[z] && c.damage[z] > 0.4) return { z, how: "pull", k: 0.5, secs: 3 };
      return null;
    }
    function bodyWork(e, st) {
      const j = st.body; if (st.t < JOBS.body * st.k) return;
      if (!j) { if (st.done && !st.idle) return; const q = bodyJob(e, st); st.idle = !q; if (q) { q.t0 = st.t + (st.jobs ? 0.7 : 0); q.t1 = q.t0 + q.secs * st.k; st.body = q; if (q.how !== "pull") say("mend", { e, how: q.how }); } return; }
      const c = e.car, k = clamp((st.t - j.t0) / (j.t1 - j.t0), 0, 1), on = j.part && k > 0 && k < 1;
      c.shoulder = on && j.how === "tape" ? smooth(k / 0.28) : 0; c.tug = on && j.how === "rip" ? Math.max(0, Math.sin((st.t - j.t0) * 5.6)) : 0;      // held up where it belongs; hauled at (race_car.js draws it)
      if (st.t < j.t1) return;
      if (j.how === "rip") { st.torn = S.world.take(j.part, c); if (j.part === "frontCover" && c.parts.splitter === 1) c.parts.splitter = 2; }
      c.repair(j.z, j.k); st.mended[j.z] = true; st.jobs++; st.body = null; st.idle = false;
    }
    function runStop(e, dt, gas) {
      const n = e.pit, st = n.stop, c = e.car, t0 = st.t; st.t += dt; const t = st.t;
      const H = O.half(st), F = O.full(st), jk = st.k;
      const j0 = JOBS.jack[1] * jk, j1 = (JOBS.jack[1] + SIDE + st.lag0) * jk;
      st.up = !st.none && (t >= j0 && t < H || !st.two && t >= j1 && t < F);
      st.half = st.none || t >= H; st.side = t < H ? 0 : 1;
      if (!st.none) for (let i = 0; i < 4; i++) {
        const far = i === 0 || i === 2; if (far && st.two) continue;
        const l = jobAt(st, "loosen", i), g = jobAt(st, "tight", i), hang = jobAt(st, "on", i);
        st.left[i] = t < l[0] ? 0 : t < g[1] ? 1 : 0;                               // the nut is off
        if (!st.fresh[i] && t >= hang[1]) { st.fresh[i] = 1; fresh(e, i); }
        if (e.player) for (const [nm, k] of [["loosen", 0], ["tight", 1]]) { const q = k ? g : l; if (t0 < q[0] && t >= q[0]) say(nm, { e, wheel: i, slow: k && st.slow[i] > 0 }); }
      }
      // the can
      const fs = Math.sqrt(st.k), a0 = JOBS.fuelIn * fs, a1 = a0 + JOBS.can * fs, b0 = a1 + JOBS.swap * fs;
      st.can = t < a1 ? 1 : 2;
      st.pour = st.fuelT < st.fuelNeed && (t > a0 && t < a1 || t > b0);
      if (st.pour) { const q = Math.min(st.fuelNeed - st.fuelT, dt / fs / JOBS.can * CAN); st.fuelT += q; c.addFuel(q * c.fuelCap); }
      bodyWork(e, st);
      const stay = st.body && (st.body.must || st.body.how === "tape" && !e.player);       // half a bumper is not left hanging when there is time to do it
      const jobs = st.none ? 0 : st.two ? H : F, end = Math.max(jobs, st.fuelNeed > 0 ? Math.min(O.fuelEnd(st), st.two || st.none ? O.fuelEnd(st) : Math.max(jobs, O.fuelEnd(st))) : 0);
      if (!st.done && t >= end && !stay) { st.done = true; st.go = t; say("ready", { e, t }); }
      // going: a car on the jack goes nowhere
      const wants = e.player && !e.driver ? gas : st.done && t > st.go + n.react;
      if (wants && !st.up && t > 0.25 && !(st.body && st.body.must)) {
        for (let i = 0; i < 4; i++) if (st.left[i]) n.loose = i; c.shoulder = c.tug = 0;
        n.looseT = 0; n.last = st; n.stops++; n.stop = null; n.mode = "out"; st.end = t; st.left[0] = st.left[1] = st.left[2] = st.left[3] = 0;
        n.pen = n.pen === "loose" ? null : n.pen;
        if (st.fresh[1] && st.fresh[0] && (!O.fastest || t < O.fastest)) O.fastest = t;
        say("away", { e, t, two: !st.fresh[0] && !!st.fresh[1], none: !st.fresh[1], loose: n.loose });
        return false;
      }
      return true;
    }

    // ---- driving a car that is not racing -------------------------------------------------
    const out = {}; const inp = (e) => out[e.i] || (out[e.i] = { steer: 0, throttle: 0, brake: 0, hold: false });
    // where this car's way down pit road runs, at sd
    function pathAt(e, sd) {
      const n = e.pit, mark = O.markS(e);
      if (n.mode === "in" && n.want !== "through") return swingIn(mark - sd);
      if (n.mode === "out" && sd < mark + 16) return PIT.boxU + (LANE - PIT.boxU) * smooth((sd - mark - 1.5) / 14);
      return pitU(sd);
    }
    // the nearest car ahead of this one that stands or drives in its way
    function pitAhead(e, sd) {
      let best = 1e9, who = null; const early = sd < PIT.s0 - 1 || sd > PIT.outS;
      for (const x of S.entries) {
        if (x === e || x.gone) continue; const c = x.car, d = core.ds(e.car.s, c.s), at = sd + d;
        if (d <= 0 || d > 75 || at > PIT.s0 && at < PIT.s1 && c.u > PIT.wallU) continue;        // (the other side of the wall)
        if (early && at < PIT.s0 ? c.u > D.INNER + 0.4 && Math.abs(c.u - e.car.u) > 2.6 : Math.abs(c.u - pathAt(e, at)) > 2.3) continue;
        if (d < best) { best = d; who = x; }
      }
      O._gap = best; return who;
    }
    /* down pit road, into the stall, out again. through = do not stop. */
    function pitDrive(e, dt, through) {
      const n = e.pit, c = e.car, sd = sdOf(c.s), mark = O.markS(e), I = inp(e);
      let uP, slope = 0, vT;
      if (sd < PIT.inS || sd > PIT.outS + 30) {                                        // still on the banking, coming down to it
        const d = sd > 0 ? PIT.inS - sd + L : PIT.inS - sd;
        const k = smooth((56 - d) / 48); uP = (D.INNER + 1.6) * (1 - k) + (D.APRON_IN + 2.4) * k; slope = d < 56 && d > 8 ? -0.09 : 0;
        vT = Math.min(brakeTo(d - 4, 8.2, PIT.speed - 0.6), O.state === "green" ? 90 : CATCH_V);
      } else if (sd > PIT.s0 - 1 && sd < PIT.s1 && c.u > PIT.wallU - 0.6) {             // came in too high: the wrong side of the wall. Round again
        n.mode = ""; n.asked = true; handBack(e); return null;
      } else if (n.mode === "in" && !through && sd > mark - 62) {                      // the swing in: round the tail of whoever has the stall before
        uP = swingIn(mark - sd); slope = (swingIn(mark - sd - 1) - swingIn(mark - sd + 1)) / 2;
        const d = mark - sd; vT = Math.min(PIT.speed - 0.7, brakeTo(d - 0.1, 3.4));
        if (d < 0.35) vT = 0;
        if (d < 0.5 && Math.abs(c.speed) < 0.5) { if (n.want === "park") { n.mode = "parked"; return hold(I); } n.mode = "box"; n.stop = newStop(e); n.react = 0.22 + rnd() * 0.3; n.asked = false; say("box", { e, stop: n.stop }); }
      } else {
        const past = n.mode === "out" ? sd - mark : 99, k = smooth((past - 1.5) / 14);
        uP = past < 16 ? PIT.boxU + (LANE - PIT.boxU) * k : pitU(sd); slope = past > 2 && past < 13 ? -0.36 : (pitU(sd + 2) - pitU(sd - 2)) / 4;
        vT = PIT.speed - (sd < PIT.s1 ? 0.55 : 0.4);
        if (sd > PIT.outS - 6) { vT = 60; if (n.mode === "out" || through) { n.mode = ""; n.want = null; if (n.pen === "through" && through) { n.pen = null; } handBack(e); } }
      }
      const who = pitAhead(e, sd);
      if (who && n.mode !== "box") { const g = O._gap - 5.6, vo = Math.max(0, who.car.speed); vT = Math.min(vT, brakeTo(g - 0.6 - vo * 0.12, 5, vo)); if (g < 0.5) vT = Math.min(vT, vo * 0.6); }
      // pulling out into the fast lane: not into the door of somebody coming down it
      if (n.mode === "out" && Math.abs(c.speed) < 7) for (const x of S.entries) { if (x === e || x.gone) continue; const d = sdOf(x.car.s) - sd; if (d < -1 && d > -13 && x.car.u < LANE + 2.6 && x.car.u > LANE - 3 && x.car.speed > 6) { vT = 0; } }
      return follow(c, uP, slope, vT, I, n.mode === "out" && sd > PIT.outS - 6);
    }
    // back to its own driver, on the line it is on
    function handBack(e) { const d = e.driver; if (!d) return; d.laneU = e.car.u; d.w = 1; d.passSide = 0; d.passT = 0; d.towT = 0; d.state = "race"; d.stuckT = 0; d.gridU = e.car.u; if (d.m) { d.m.pass = d.m.shove = d.m.evade = null; d.m.stuck = 0; } }

    const hold = (I) => { I.steer = 0; I.throttle = 0; I.brake = 1; I.hold = true; return I; };
    /* the race is over: round once more slowly and down pit road, each to his
       own stall. The player drives himself, for as long as he has the wheel. */
    function home(e, dt) {
      const n = e.pit, c = e.car, I = inp(e); if (n.mode === "parked") return hold(I); if (e.player && !e.driver || c.out && !n.mode) return null;
      if (e.driver) { e.driver.stuckT = 0; if (e.driver.state === "recover" && !n.mode) return null; }
      const d = core.wrapS(PIT.inS - c.s); if (!n.mode && d < 300 && d > 45) { n.mode = "in"; n.want = "park"; }
      return n.mode ? pitDrive(e, dt, false) : null;
    }

    const ROWS = O.rows = [];
    // the field on the track under yellow, by how far each is behind the pace car
    function line() {
      const P = O.pace, q = O.queue; q.length = 0;
      for (const e of S.entries) {
        if (e.gone || e.out || e.car.out || limping(e)) continue; const c = e.car, sd = sdOf(c.s);
        if (c.u < D.APRON_IN - 1.2 && sd > PIT.inS && sd < PIT.outS || e.pit.mode === "box" || e.pit.mode === "in" && sd > PIT.inS - 30) continue;   // on pit road
        if (e.driver && e.driver.state === "recover") continue;
        e._back = core.wrapS(P.s - c.s); q.push(e);
      }
      q.sort((a, b) => a._back - b._back);
      return q;
    }
    function cautionDrive(e, dt) {
      const c = e.car, n = e.pit, I = inp(e), q = O.queue, i = q.indexOf(e), P = O.pace, sd = sdOf(c.s);
      let vT = CATCH_V, uP = -1.2, ahead = null, gap = 1e9;
      if (i >= 0) {
        // waved round: up and past the pace car, then on round to the back of the line
        if (n.wave) { uP = 6.2; vT = 58; if (n.wave === 1 && e._back > L / 2) n.wave = 2; if (n.wave === 2 && e._back < L - 60 || !P.on) n.wave = 0; }
        else if (i === 0) { ahead = P.on && !P.peel ? P : null; gap = e._back - (P.on ? 6.5 : 0); }
        else { ahead = q[i - 1].car; gap = core.wrapS(ahead.s - c.s) - 5; if (q[i - 1].pit.wave) { ahead = P.on && !P.peel ? P : null; gap = e._back - 6.5; } }
      }
      const row = O.state === "one" ? ROWS.indexOf(e) : -1, two = row >= 0;
      if (two) {                                                                    // side by side: rows of two, the leader has the bottom, and nobody trades places
        uP = row & 1 ? 2.8 : -2.7;
        let k = row - 2; while (k >= 0 && (ROWS[k].out || ROWS[k].gone)) k -= 2;
        const lead = k < 0 ? (P.on && !P.peel ? P : row === 0 ? null : ROWS[0].car) : ROWS[k].car;
        ahead = lead; if (lead) { gap = core.wrapS(lead.s - c.s) - (k < 0 && lead !== P ? -0.6 : 5); if (gap > L / 2) gap -= L; }
      }
      if (ahead) {
        const want = two ? 3.4 : 6.5, va = ahead === P ? P.v : ahead.speed;
        vT = Math.min(CATCH_V, Math.max(0, va + clamp((gap - want) * 0.42, -14, 14)));
        if (gap > 25) vT = Math.min(gap > 130 ? 57 : CATCH_V, brakeTo(gap - want, 5, va));
      } else if (two) vT = PACE_V - 2.5;
      // past the wreck: slowly, and on the side it is not on
      for (const w of O.wrecks) { const d = core.ds(c.s, w.s); if (d > -14 && d < 95) { vT = Math.min(vT, brakeTo(d - 25, 6, SLOW_V)); if (d < 60 && Math.abs(uP - w.u) < 4.2) uP = w.u > 0.5 ? Math.max(D.INNER + 1.5, w.u - 5.2) : Math.min(D.WALL_U - 2.2, w.u + 5.2); } }
      if (limping(e)) { uP = D.INNER - 3.2; vT = Math.min(vT, 21); }                    // on a rim: down on the apron, and out of the way
      n._u = n._u == null ? c.u : n._u + clamp(uP - n._u, -3.4 * dt, 3.4 * dt);
      I.vT = vT;
      return follow(c, n._u, 0, vT, I);
    }

    // ---- what a crew chief decides for the other nine -------------------------------------------
    function wantsPit(e) {
      const n = e.pit, c = e.car, w = c.needs(), f = w.fuelLaps, left = S.laps - c.lap - core.wrapS(c.s) / L;
      if (c.finished) return "";
      if (w.flat || n.lost >= 0 || n.loose >= 0 && n.looseT > 0.8) return left < 0.9 ? "" : "four";
      if (n.pen === "through") return O.state === "green" ? "through" : "";
      if (left < 1.2 && f > left) return "";
      if (O.state === "green") {
        if (f < 1.9 + (1 - n.saver) * 0.6 && f < left + 0.15) return left < 5 && w.tires < 0.5 ? "fuel" : "four";
        if (left > 3 && w.tires > 0.86 + 0.06 * n.care) return "four";                    // the last fifth of a tire is a cliff
        if (left > 3 && w.body > 0.55 && !n.bodied) { n.bodied = true; return "four"; }
        return "";
      }
      if (!O.open || O.state === "one") return "";
      // nearly free now: whoever cannot get home on what is in it comes in, less a gambler or two
      if (f < left + 0.4 && c.fuel < c.fuelCap * 0.88 && !(n.gamble > 0.62 && f > left * 0.72)) return "four";
      if (left > 3 && (w.tires > 0.34 + n.gamble * 0.2 || w.body > 0.45)) return n.gamble > 0.55 || left < 7 ? "two" : "four";
      return "";
    }

    /* what this car does this step, or null: its own driver races on.
       demand = what its driver (or the player's thumbs) asked for. */
    O.drive = function (e, demand, dt, raw) {
      const n = e.pit, c = e.car; if (!n) return null;
      if (e.gone) return null;
      if (e.out) { const I = inp(e); I.steer = 0; I.throttle = 0; I.brake = 1; I.hold = true; return I; }
      const sd = sdOf(c.s);
      if (n.mode === "box" && n.stop) {
        const I = inp(e); I.steer = 0; I.throttle = 0; I.brake = 1; I.hold = true;
        if (runStop(e, dt, !!(raw && raw.throttle > 0.3 && !(raw.brake > 0.2)))) { I.rev = e.player && raw && raw.throttle > 0.3 ? 1 : 0; return I; }
      }
      if (S.phase === "done" || e.finishT) return home(e, dt);
      if (e.player && !(e.driver)) return playerDrive(e, demand, dt, raw, sd);
      // ---- the others
      if (n.mode && e.driver) { e.driver.stuckT = 0; e.driver.state = "race"; }        // (standing in a stall is not being stuck)
      const recovering = e.driver && e.driver.state === "recover";
      c.pitting = n.mode === "in";
      if (c.out && !n.mode) {
        // with way on her she will roll to her own stall; if not, he gets her off the track (race_men.js park)
        const d = core.wrapS(PIT.inS - c.s);
        if (c.out === "crash" || recovering || d < 45 || d > Math.min(330, c.speed * c.speed / 2.2)) return null;
        n.mode = "in"; n.want = c.out === "fuel" && S.laps - c.lap > 1 ? "four" : "park"; say("pitting", { e, why: n.want });
      }
      if (!n.mode && !recovering) {
        const d = core.wrapS(PIT.inS - c.s);
        if (d < (O.state === "green" ? 330 : 120) && d > 40) { if (!n.asked) { n.asked = true; const w = O.state !== "green" && n.askedC === O.cautions ? "" : wantsPit(e); if (O.open && O.state !== "green") n.askedC = O.cautions; if (w) { n.mode = "in"; n.want = w; say("pitting", { e, why: w }); } } }
        else n.asked = false;
      }
      if (n.mode) { if (recovering && Math.abs(c.u) < 10) return null; const I = pitDrive(e, dt, n.want === "through"); if (I) return I; }
      if (O.state !== "green" && !recovering) return cautionDrive(e, dt);
      // off a restart everybody keeps his row till they are into turn 1
      if (n.keep > 0 && !recovering) { n.keep = O.state === "green" && O.since < 7 && (sd < 128 || sd > 300) ? 1 : 0; if (n.keep) { const d = e.driver; if (d) { d.laneU = c.u; d.w = 1; d.passSide = 0; } const I = follow(c, n._u, 0, 60, inp(e)); I.throttle = demand.throttle; I.brake = demand.brake; return I; } n._u = null; }
      return null;
    };

    /* THE PLAYER. He drives. Pit road: come down onto the apron in turn 4 slow
       enough and the car runs the lane in; hold the gas and it sits on the
       limit; get on the brake near your sign and it swings into the stall and
       stops on the mark. Turn the wheel yourself and it is yours. Under yellow
       with nothing pressed it follows the car ahead; with the gas on it goes
       as fast as whoever is in front of it does. */
    const P2 = { steer: 0, throttle: 0, brake: 0, hold: false };
    function playerDrive(e, dem, dt, raw, sd) {
      const n = e.pit, c = e.car; raw = raw || P2;
      const hands = Math.abs(raw.steer || 0) > 0.22, gas = raw.throttle > 0.25, brk = raw.brake > 0.2;
      const d0 = core.wrapS(PIT.inS - c.s), entry = d0 < 46 && c.u < D.INNER - 0.8 && c.speed < 36 && c.speed > 1;
      const lane = sd > PIT.inS && sd < PIT.outS && c.u < pitU(sd) + 5.5;
      if (lane && !n.lane) { n.lane = true; n.in = true; if (c.speed > PIT.speed + 1.6 && n.pen !== "through") caught(e, "speed"); else if (!O.open && O.state !== "green") caught(e, "closed"); say("pitroad", { e, v: c.speed }); }
      if (!lane && n.lane) {
        n.lane = false; if (n.pen === "through" && !n.served && sd > PIT.s1) { n.pen = null; say("served", { e }); }
        n.mode = ""; n.served = false; say("offpit", { e });
      }
      if (lane || entry) {
        const mark = O.markS(e), I = inp(e), v = c.speed;
        const toMark = mark - sd, near = lane && sd > PIT.s0 - 6 && toMark > -1.6 && toMark < 46 && c.u < PIT.wallU, want = near && !n.stop && n.mode !== "out" && (brk || !gas && v < PIT.speed + 1);
        if (want && !hands) {
          follow(c, swingIn(toMark), (swingIn(toMark - 1) - swingIn(toMark + 1)) / 2, toMark < 0.35 ? 0 : Math.min(PIT.speed - 0.7, brakeTo(toMark - 0.1, 3.6)), I);
        } else {
          I.hold = false; I.brake = brk ? raw.brake : 0; I.throttle = gas ? raw.throttle : 0;
          const past = n.mode === "out" ? sd - mark : 99, uP = entry && !lane ? D.APRON_IN + 2.4 : past < 16 ? PIT.boxU + (LANE - PIT.boxU) * smooth((past - 1.5) / 14) : pitU(sd);
          if (!hands) { const g = follow(c, uP, past > 2 && past < 13 ? -0.36 : lane ? (pitU(sd + 2) - pitU(sd - 2)) / 4 : -0.05, v, _tmp); I.steer = g.steer; } else I.steer = dem.steer;
          const lim = lane && sd < PIT.outS - 3 ? PIT.speed : entry ? PIT.speed + 3 : 99;
          if (gas && v > lim - 0.5) { I.throttle = clamp((lim - v) * 0.7, 0, 0.5); if (v > lim + 0.4) I.brake = Math.max(I.brake, clamp((v - lim) * 0.3, 0.1, 0.8)); }
          const who = pitAhead(e, sd); if (who && gas && v > 2) { const vm = brakeTo(O._gap - 6.4, 5, Math.max(0, who.car.speed)); if (v > vm) { I.throttle = 0; I.brake = Math.max(I.brake, clamp((v - vm) * 0.3, 0, 1)); } }
        }
        // on the mark
        if (lane && !n.stop && n.mode !== "out" && Math.abs(v) < 0.45 && Math.abs(c.latSpeed) < 0.4 && Math.abs(toMark) < 1.7 && Math.abs(c.u - PIT.boxU) < 1.25 && !gas) {
          n.mode = "box"; n.stop = newStop(e); n.served = true; if (n.pen === "through") n.served = true; say("box", { e, stop: n.stop });
        }
        if (n.mode === "out" && sd > mark + 18) n.mode = "";
        return I;
      }
      if (O.state === "green") return null;
      // under yellow
      const A = cautionDrive(e, dt), lead = O.rows[0] === e && O.state === "one" && O.pace.peel;
      if (!hands && !gas && !brk) return A;
      const I = _own; I.hold = false; I.steer = hands ? dem.steer : A.steer; I.brake = Math.max(brk ? raw.brake : 0, 0); I.throttle = gas ? raw.throttle : 0;
      if (hands) n._u = c.u;
      const cap = lead ? (sd > ZONE0 && sd < 40 ? 99 : PACE_V - 1) : Math.min(CATCH_V, A.vT + 0.6);
      if (c.speed > cap - 0.4) { I.throttle = clamp((cap - c.speed) * 0.6, 0, 0.6); if (c.speed > cap + 0.8) I.brake = Math.max(I.brake, clamp((c.speed - cap) * 0.22, 0, 0.9)); }
      return I;
    }
    const _tmp = {}, _own = {};
    function caught(e, why) { const n = e.pit; if (n.pen) return; n.pen = "through"; n.why = why; n.penLap = e.car.lap; n.served = true; say("penalty", { e, why }); }

    // ---- the pace car, on its own rails ----------------------------------------------------------
    const _w = {};
    function placePace(dt) {
      const P = O.pace, f = core.frame(P.s, _f); core.toWorld(P.s, P.u, 0, _w);
      P.x = _w.x; P.z = _w.z; P.y = _w.y; const du = P._u0 == null || !dt || P.v < 0.5 ? 0 : (P.u - P._u0) / (P.v * dt); P._u0 = P.u;
      P.yaw = f.yaw - Math.atan(clamp(du, -0.6, 0.6)); P.bank = P.u >= D.INNER ? f.bank : 0; P.spin += P.v * (dt || 0) / 0.35;
    }
    function drivePace(dt) {
      const P = O.pace; if (P.home) { P.v = 0; return; }
      const sd = sdOf(P.s); let vT = PACE_V, uP = P.peel ? null : -1.2;
      const q = O.queue, lead = q[0];
      if (!P.peel) {
        // it goes slowly till it has the leader, and by the wreck
        if (sd > 0 && sd < PIT.outS && P.u < D.INNER) { uP = pitU(sd); vT = 24; if (sd > PIT.s1 + 8) uP = Math.max(uP, pitU(Math.min(PIT.outS, sd + 26))); }
        if (lead && lead._back < 14) vT = PACE_V + 4;
        else if (O.far && (O.farAt > 0 || O.far._back > 45) && P.u > D.INNER) vT = O.state === "one" ? PACE_V : 25;
        // slowly while they are in the pits, or everybody who stopped would be a lap down
        if (O.state === "yellow") vT = Math.min(vT, O.inPits ? 23 : O.tail > 330 ? 26 : PACE_V);
        for (const w of O.wrecks) { const d = core.ds(P.s, w.s); if (d > -14 && d < 80) { vT = Math.min(vT, 25); if (Math.abs(w.u - uP) < 4.2 && d < 60) uP = w.u > 0.5 ? Math.max(D.INNER + 1.5, w.u - 5.2) : Math.min(D.WALL_U - 2.2, w.u + 5.2); } }
      } else {                                                                      // off in turn 4, down pit road, back to where it waits
        const d = PIT.inS - sd;
        if (sd < PIT.inS + 2 && sd < 0) { uP = d > 34 ? D.INNER + 1.4 : D.APRON_IN + 2.6; vT = 44; if (d < 60) vT = Math.max(24, brakeTo(d, 7, 24)); }
        else { uP = HOME - sd < 26 ? HOMEU : pitU(sd); vT = Math.min(PIT.speed - 1, brakeTo(HOME - sd - 0.2, 3.4) + 0.3); if (HOME - sd < 0.4) { P.home = true; P.on = false; P.peel = false; P.lights = false; P.v = 0; } }
      }
      P.v += clamp(vT - P.v, -9 * dt, 6.5 * dt); const ur = Math.min(4.2 + P.v * 0.12, P.v * 0.42) * dt; P.u += clamp(uP - P.u, -ur, ur);
      P.s = core.wrapS(P.s + P.v * dt / Math.max(0.6, 1 + core.frame(P.s, _f).k * P.u));
      placePace(dt);
    }

    // ---- the caution -------------------------------------------------------------------------------
    function throwYellow(why) {
      O.state = "yellow"; O.since = 0; O.at = O.t; O.open = true; O.cautions++; O.lap0 = S.leaderLap; O.oneAt = 0;
      O.pace.lights = true;
      S.caution = S.world.caution = true; if (S.flag !== "checker") S.flag = "yellow";
      for (const e of S.entries) { e.pit._u = null; e.pit.wave = 0; if (!e.player && e.pit.mode === "in" && e.pit.want !== "through" && core.wrapS(PIT.inS - e.car.s) < 200 && core.wrapS(PIT.inS - e.car.s) > 45) { e.pit.mode = ""; e.pit.want = null; } }
      S.on.caution(true); S.on.flash("CAUTION", "yellow"); say("yellow", { why }); S.excite = 1;
    }
    function throwGreen() {
      O.state = "green"; O.open = true; O.since = 0; S.caution = S.world.caution = false; S.clearT = 0;
      if (S.flag !== "checker") S.flag = S.leaderLap >= S.laps - 1 ? "white" : "green";
      const q = line();
      q.forEach((e, i) => { const n = e.pit; n.react = 0.12 + (i >> 1) * 0.10 + rnd() * 0.12; n.wave = 0; n.keep = !e.player && ROWS.indexOf(e) >= 0 && n._u != null ? 1 : 0; if (!e.player || e.driver) { handBack(e); e.driver.launch = 0; } });
      S.on.caution(false); S.on.flash("GREEN FLAG", "green"); S.on.lights(0, true); S.excite = 1; S.trigger++; S.focusS = 0; say("green", {});
    }
    /* the pace car comes off pit road in front of whoever leads of those on the
       track; if they are all in the pits, in front of the first one out */
    function release(far) {
      const P = O.pace; let go = O.since > 34;
      if (far) { const d = core.wrapS(P.s - far.car.s), v = Math.max(20, far.car.speed); go = go || d > 6 * v - 105 && d < 6 * v - 5; }  // about six seconds from standing here to being up on the banking
      else for (const e of S.entries) if (!e.gone && (e.pit.mode === "out" || e.pit.lane) && P.s - sdOf(e.car.s) < 75 && P.s > sdOf(e.car.s) && e.car.speed > 9) go = true;
      if (go) { P.home = false; P.on = true; say("pace", {}); }
    }
    const live = (e) => !e.gone && !e.out;
    function giveUp(e) { const c = e.car; if (!c.out) c.out = "crash"; c.off = true; e.out = true; e.outT = S.raceT; e.outLap = c.lap; if (e.pit.mode !== "parked") e.pit.mode = ""; say("out", { e, why: c.out }); }
    function wreckWatch(dt) {
      // who is standing still, or sideways, where the others race
      O.wrecks.length = 0; let n = 0;
      for (const e of S.entries) {
        if (e.gone || e.finishT) continue; const c = e.car, p = e.pit, on = c.u > D.APRON_IN + 1.6;
        const stopped = on && Math.abs(c.speed) < 7 && S.raceT > 6;
        p.still = stopped ? p.still + dt : Math.max(0, p.still - dt * 2);
        const rec = e.driver && e.driver.state === "recover" && on;
        // in the grass, in nobody's way, and going nowhere
        p.bog = !on && !p.mode && !p.lane && Math.abs(c.speed) < 3 && S.raceT > 6 && !onPitRoad(c) ? p.bog + dt : 0;
        if (e.out && on || p.still > 0.75 || rec && p.still > 0.35) { n++; O.wrecks.push(O._wr[e.i] || (O._wr[e.i] = {})); const w = O._wr[e.i]; w.s = c.s; w.u = c.u; w.e = e; w.out = e.out; }
        // one that will not go any more, and one its driver has left there
        if (!e.out) {
          const ai = !e.player || !!e.driver, road = p.lane || onPitRoad(c);
          p.dead = c.out && Math.abs(c.speed) < 0.8 && !(p.mode === "box" && c.out !== "engine") ? p.dead + dt : 0;
          if (p.dead > (road && c.out === "fuel" ? 12 : ai ? 1.2 : 2.5) || (ai ? p.still > 12 && !!rec || p.still > 40 || p.bog > 14 : p.still > 45)) giveUp(e);
        }
      }
      // something off a car, lying where they race: that has to be fetched
      for (const d of S.world.debris) if (!d.fetch && d.big && d.still >= 1 && d.u > D.INNER - 0.5) { d.fetch = true; PICK.push({ h: d, part: d, t: 0, at: -1, truck: null }); }
      for (const p of PICK) if (p.part && p.t > 1.5 && p.part.u > D.INNER - 0.5) n++;
      if (S.hazards) for (const h of S.hazards) { n++; O.wrecks.push(h); }
      return n;
    }
    O._wr = {};

    // ---- the people who come for a wreck ------------------------------------------------------------
    /* Safety trucks and wreckers wait on the grass inside both turns, with an
       ambulance and a sweeper. They go to it along the apron, whichever way is
       nearer; the men see to the driver, the driver gets out and says what he
       thinks (the car that hit him knows it), the wrecker takes the car off by
       whichever end it can get at, the sweeper goes over the place. Every one
       of them is at a real (s, u); race_safety.js draws them.
       r.driver: in, climb, say, walk, home. r.at runs from when the truck is
       there (HELP: seconds of each part). */
    const VEH = O.veh = [
      { kind: "truck", home: 172, hu: -20.5 }, { kind: "truck", home: -178, hu: -20.5 },
      { kind: "wrecker", home: 183, hu: -21.5 }, { kind: "wrecker", home: -190, hu: -21.5 },
      { kind: "sweeper", home: 194, hu: -21 }, { kind: "ambulance", home: -201, hu: -21.5 },
    ];
    const HELP = O.HELP = { window: 2.9, out: 6.2, said: 9.8, home: 14.8, hook: 5.2, pick: 8 };
    const RES = O.rescues = [];
    const PICK = O.picks = [];                                                     // a thing lying on the track, a wheel or a bumper (part). Somebody goes and gets it
    O.litter = function (h) { S.hazards.push(h); PICK.push({ h, t: 0, at: -1, truck: null }); };
    function pick(dt) {
      for (let i = PICK.length - 1; i >= 0; i--) {
        const p = PICK[i]; p.t += dt;
        if (!p.truck && p.t > 1) { p.truck = byKind("truck", p.h.s); if (p.truck) { p.truck.job = p; p.truck.lights = true; } }
        if (p.truck && p.at < 0 && goTo(p.truck, p.h.s - 7, clamp(p.h.u - 1.6, D.APRON_IN + 1.5, D.WALL_U - 3), dt)) p.at = 0;
        if (p.part && !p.part.held && (p.part.gone || p.part.still < 1 && p.at >= 0)) { if (p.part.gone) p.at = HELP.pick; else p.at = -1; }        // somebody ran over it: it is somewhere else now
        if (p.at >= 0 && (p.at += dt) > HELP.pick && !(p.busy && p.at < 18)) {                // (not out of his hands)
          if (p.truck) p.truck.job = null; const k = S.hazards.indexOf(p.h); if (k >= 0) S.hazards.splice(k, 1); PICK.splice(i, 1);
          // and the small stuff round it, in the other hand
          for (let q = S.world.debris.length - 1; q >= 0; q--) { const d = S.world.debris[q]; if (d === p.part && !d.bed || !d.big && !d.held && Math.hypot(d.x - p.h.x, d.z - p.h.z) < 14) S.world.sweep(d); }
        }
      }
    }
    function resetVeh() { RES.length = 0; PICK.length = 0; S.hazards.length = 0; for (const v of VEH) { v.s = core.wrapS(v.home); v.u = v.hu; v.v = 0; v.dir = v.home > 0 ? -1 : 1; v.job = null; v.lights = false; v.brush = false; v.spin = 0; v.n = 0; placeVeh(v); v.yaw = v.want; } }
    function placeVeh(v) { const f = core.frame(v.s, _f); core.toWorld(v.s, v.u, 0, _w); v.x = _w.x; v.y = _w.y; v.z = _w.z; v.bank = v.u >= D.INNER ? f.bank : 0; v.want = f.yaw + (v.dir < 0 ? Math.PI : 0); }
    /* drive v to (ts, tu): along the apron, then across as it gets near, never
       sideways on the spot. True once it stands there. */
    function goTo(v, ts, tu, dt, vmax) {
      const d = core.ds(v.s, ts), a = Math.abs(d), dir = a > 2 ? Math.sign(d) : v.dir, side = Math.abs(tu - v.u);
      const near = a < side / 0.36 + 9, lane = near ? tu : Math.max(Math.min(v.u, D.APRON_IN + 1.6), D.APRON_IN + 1.3);
      if (dir !== v.dir && v.v > 0.4) v.v = Math.max(0, v.v - 8 * dt);
      else {
        v.dir = dir;
        const vt = Math.min(vmax || 26, Math.max(brakeTo(a - 0.2, 4.5), side > 0.6 && a > 1 ? 3 : 0));
        v.v += clamp(vt - v.v, -8 * dt, 5 * dt);
      }
      const u0 = v.u, ur = v.v * 0.44 * dt; v.u += clamp(lane - v.u, -ur, ur);
      v.s = core.wrapS(v.s + v.dir * v.v * dt); placeVeh(v);
      const lean = v.v > 0.4 ? Math.atan(clamp((v.u - u0) / (v.v * dt), -0.7, 0.7)) * v.dir : 0;
      let dy = v.want - lean - v.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); v.yaw += clamp(dy, -1.6 * dt, 1.6 * dt) * (v.v > 0.3 || a < 1 ? 1 : 0.3); v.spin += v.v * dt / 0.4;
      return a < 1.2 && v.v < 0.6;
    }
    const byKind = (k, s) => { let b = null, bd = 1e9; for (const v of VEH) if (v.kind === k && !v.job) { const d = Math.abs(core.ds(v.s, s)); if (d < bd) { bd = d; b = v; } } return b; };
    const send = (r, k) => { const v = byKind(k, r.s); if (v) { v.job = r; v.lights = true; } return v; };
    function rescue(dt) {
      for (const e of S.entries) if (e.out && !e.gone && e.pit.mode !== "parked" && !onPitRoad(e.car) && !RES.some((r) => r.e === e)) {
        const c = e.car, dmg = Math.max(c.damage.front, c.damage.rear, c.damage.left, c.damage.right);
        RES.push({ e, t: 0, st: "wait", at: 0, truck: null, wrecker: null, amb: null, sweep: null, s: c.s, u: c.u, s0: c.s, u0: c.u, hurt: dmg > 0.9, mood: null, foe: e.foe || null, driver: "in", swept: 0 });
      }
      let busy = false;
      for (let i = RES.length - 1; i >= 0; i--) {
        const r = RES[i], c = r.e.car; r.t += dt; r.at += dt;
        const next = (st) => { r.st = st; r.at = 0; };
        const side = r.u > -3 ? -1 : 1, toHome = r.wrecker ? Math.sign(core.ds(r.s0, r.wrecker.home)) || 1 : 1;   // they park below it, unless it is down on the apron
        if (r.st === "wait" || r.st === "help") {
          r.s = c.s; r.u = c.u; if (r.st === "wait") { r.s0 = r.s; r.u0 = r.u; }
          if (!r.truck && r.t > 0.7) r.truck = send(r, "truck");
          if (r.hurt && !r.amb && r.t > 1) r.amb = send(r, "ambulance");
          if (!r.wrecker && r.t > 1.4) r.wrecker = send(r, "wrecker");
          if (!r.sweep && r.t > 6) r.sweep = send(r, "sweeper");
        }
        if (r.st === "wait" && r.truck && goTo(r.truck, r.s0 - 9.5, clamp(r.u0 + side * 1.5, D.APRON_IN + 1.5, D.WALL_U - 3), dt)) next("help");
        if (r.amb && r.driver !== "home") goTo(r.amb, r.s0 - 19, clamp(r.u0 + side * 2.5, D.APRON_IN + 1.6, 2), dt);
        const wr = r.wrecker && (r.st === "wait" || r.st === "help" || r.st === "hook") && goTo(r.wrecker, r.s0 + toHome * 7.4, r.u0, dt);
        if (r.st !== "sweep" && r.sweep) goTo(r.sweep, r.s0 - 30, D.APRON_IN + 1.8, dt);
        if (r.driver !== "home" && r.st !== "wait") {
          const h = r.help = (r.help || 0) + dt;
          r.driver = h < HELP.window ? "in" : h < HELP.out ? "climb" : h < HELP.said ? "say" : h < HELP.home ? "walk" : "home";
          /* he has something to say to whoever put him there: he waits for him to come round */
          if (r.mood === "throw" && !r.threw && h > HELP.said - 2) {
            const f = r.foe.car, d = core.ds(f.s, r.s0), v = Math.max(8, f.speed);
            if (!live(r.foe) || (r.waited = (r.waited || 0) + dt) > 26) r.mood = "wave"; else { r.help -= dt; if (d > 0 && d < v * 1.05 + 1 && Math.abs(f.u - r.u0) < 14) r.threw = O.t; }
          }
          if (!r.mood && h > HELP.out - 0.3) {
            // what he thinks of him is what race_men.js says he does (nobody knows what you think: you throw it)
            const q = !r.foe || !live(r.foe) ? 0 : r.e.driver ? S.men.like(r.e.i, r.foe.i) : -1;
            r.mood = r.hurt ? "sit" : q < -0.55 || q < -0.25 && rnd() < r.e.driver.temper ? "throw" : "wave";
          }
        }
        if (r.st === "help") { if (r.driver !== "in" && r.driver !== "climb" && wr) { r.wrecker.dir = toHome; next("hook"); } }
        else if (r.st === "hook") { if (r.at > HELP.hook) { next("tow"); r.e.gone = true; hitch(r, 0); } }
        else if (r.st === "tow") {
          const w = r.wrecker; r.lift = Math.min(1, r.at / 1.2);
          if (r.at > 1.2 && !r.towed && !w.hold && goTo(w, w.home + 11 * w.n * Math.sign(w.home), w.hu - 3, dt, 18)) { w.job = null; w.lights = false; w.n++; r.lift = 0; r.towed = true; }
          hitch(r, dt); r.s = c.s; r.u = c.u;
          if (r.towed || !r.sweep) { if (r.sweep) next("sweep"); else if (r.towed) { RES.splice(i, 1); done(r); continue; } }
          // the sweeper does not wait for the car to be home, only for it to be out of the way
          if (r.sweep && !r.towed && Math.abs(core.ds(r.s0, w.s)) > 24) sweepUp(r, dt);
        } else if (r.st === "sweep") { sweepUp(r, dt); if (r.swept === 2) { RES.splice(i, 1); done(r); continue; } }
        if (r.st !== "tow" && r.st !== "sweep" || r.sweep && r.swept < 2 || r.wrecker && r.wrecker.job === r && r.wrecker.u > D.INNER - 2.6 || r.driver !== "home") busy = true;
      }
      // whoever has nothing to do goes home
      for (const v of VEH) {
        const r = v.job; if (r && v.kind === "truck" && r.driver === "home" && r.st !== "help" && r.st !== "hook" || r && v.kind === "ambulance" && r.driver === "home") v.job = null;
        if (!v.job && !v.hold && goTo(v, v.home + (v.kind === "wrecker" ? 11 * Math.max(0, v.n - 1) * Math.sign(v.home) : 0), v.hu, dt, 17)) v.lights = false;
        if (v.u > D.INNER - 2.6 && (v.job || v.lights)) busy = true;
      }
      O.busy = busy;
    }
    function sweepUp(r, dt) {
      const w = r.sweep; if (!w) { r.swept = 2; return; }
      if (r.swept === 0) { if (goTo(w, r.s0 - 10, clamp(r.u0, D.APRON_IN + 2, 6), dt)) r.swept = 1; }
      else if (r.swept === 1) { w.brush = true; for (let q = S.world.debris.length - 1; q >= 0; q--) { const d = S.world.debris[q]; if (!d.held && Math.hypot(d.x - w.x, d.z - w.z) < 2.6) S.world.sweep(d); } if (goTo(w, r.s0 + 14, clamp(r.u0 + 1.4, D.APRON_IN + 2, 7), dt, 7.5)) { r.swept = 2; w.brush = false; w.job = null; } }
    }
    function done(r) { for (const v of VEH) if (v.job === r) { v.job = null; v.brush = false; } }
    /* the towed end of the car sits on the wrecker's lift, the other wheels follow it */
    function hitch(r, dt) {
      const w = r.wrecker, c = r.e.car, hx = w.x - Math.sin(w.yaw) * 4.3, hz = w.z - Math.cos(w.yaw) * 4.3;
      if (r.end == null) {                                                        // by the nose or the tail: whichever is nearer the hook
        const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
        r.end = (hx - c.pos.x) * fx + (hz - c.pos.z) * fz > 0 ? 1 : -1;
        r.ax = c.pos.x - fx * 1.4 * r.end; r.az = c.pos.z - fz * 1.4 * r.end; r.pull = 0;
      }
      r.pull = Math.min(1, r.pull + dt / 1.2);
      const dx = hx - r.ax, dz = hz - r.az, d = Math.hypot(dx, dz) || 1, LEN = 1.4 + 2.05;
      if (d > LEN) { const k = (d - LEN) / d * (r.pull < 1 ? r.pull * 0.2 : 1); r.ax += dx * k; r.az += dz * k; }
      const yaw = Math.atan2(hx - r.ax, hz - r.az) + (r.end < 0 ? Math.PI : 0); let dy = yaw - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); c.yaw += dy * (r.pull < 1 ? Math.min(1, dt * 3) : 1);
      const fx = Math.sin(c.yaw) * r.end, fz = Math.cos(c.yaw) * r.end; c.pos.x = r.ax + fx * 1.4; c.pos.z = r.az + fz * 1.4;
      const nn = core.nearest(c.pos.x, c.pos.z, c.s, _w2); c.s = nn.s; c.u = nn.u; c.pos.y = core.surfaceY(c.s, c.u) + 0.14 * (r.lift || 0);
      c.pitch = r.end * 0.11 * (r.lift || 0); c.roll = 0; c.speed = 0; c.vel.x = c.vel.z = 0; c.yawRate = 0; c.fx.sparks = 0;
      for (const wh of c.wheels) if (w.v > 0.1) wh.spin += w.v * dt / 0.35 * r.end;
    }
    const _w2 = {};
    O.tick = function (dt) {
      O.t += dt; O.since += dt;
      if (S.alone) return;                                                             // one car against the clock: nothing to control
      const wrecks = wreckWatch(dt);
      const left = S.laps - S.leaderLap, racing = S.flag !== "checker";
      if (O.state === "green") {
        if (wrecks && racing && S.raceT > 4) {
          throwYellow("wreck");
          // it will not end behind a pace car: two more laps after this is cleaned up
          if (left <= 3 && S.extend) { S.extend(Math.max(0, 5 - left)); say("overtime", {}); }
        }
      } else {
        line(); const q = O.queue, P = O.pace;
        // the car that has gone the furthest has to be the first one behind the pace car: the others go round
        let far = null, tail = 0; for (const e of q) { if (e.pit.mode !== "in" && (!far || e.car.lapS > far.car.lapS + 0.01)) far = e; if (e._back < L - 25) tail = Math.max(tail, e._back); }
        const fi = O.farAt = q.indexOf(far); O.far = far;
        const inPits = O.inPits = S.entries.some((e) => live(e) && (e.pit.mode === "in" || e.pit.mode === "box" || e.pit.lane));
        const busy = wrecks > 0 || O.busy, toLine = core.wrapS(PEEL - P.s);
        O.tail = tail;
        if (P.home && !P.peel && O.state === "yellow" && O.since > 2) release(far);
        if (O.state === "yellow" && P.on && P.u > D.INNER) {
          if (fi > 0 && far._back < (inPits ? 110 : 420)) for (let i = 0; i < fi; i++) if (!q[i].pit.wave && q[i]._back < L / 2) { q[i].pit.wave = 1; say("wave", { e: q[i] }); }
          // everybody is out and in line, the track is clean: next time by, two by two
          if (!busy && !inPits && fi === 0 && far._back < 45 && (tail < 400 || O.t - O.at > 52) && toLine > 150) { O.state = "one"; O.open = false; O.since = 0; ROWS.length = 0; let bk = 0; for (const e of q) { e.pit.wave = 0; if (e._back - bk < 95) { ROWS.push(e); bk = e._back; } } say("one", { lead: far }); }
        } else if (O.state === "one") {
          if (busy) { O.state = "yellow"; O.open = true; O.since = 0; }
          else if (!P.peel && toLine < 8) { P.peel = true; say("peel", {}); }
          if (P.peel && ROWS.length) {
            const lead = ROWS[0], ls = sdOf(lead.car.s);
            if (O._go == null && ls > ZONE0 && ls < 60) O._go = ZONE0 + 4 + rnd() * (ZONE1 - ZONE0 - 12);
            const early = lead.player && !lead.driver ? lead.car.speed > PACE_V + 1.6 && ls > ZONE0 : ls > O._go;
            if (O._go != null && ls < 60 && (early || ls > ZONE1)) { O._go = null; throwGreen(); }
          }
        }
        if (left <= 2 && racing && S.extend) S.extend(1);                            // it does not end behind a pace car
        if (S.leaderLap > O.lap0) { O.cautionLaps += S.leaderLap - O.lap0; O.lap0 = S.leaderLap; }
      }
      drivePace(dt); rescue(dt); pick(dt);
      // the drivers' own yellow is not used: they are driven from here
      for (const e of S.entries) if (e.driver) { e.driver.yellow = O.state === "green" ? 0 : 0.5; e.driver.last = S.leaderLap >= S.laps - 1; }
      for (const e of S.entries) {
        const n = e.pit, c = e.car; if (e.gone) continue;
        if (n.react > 0 && O.state === "green") n.react -= dt;
        // a nut that was never done up: it shakes, then it is gone
        if (n.loose >= 0 && Math.abs(c.speed) > 15) {
          n.looseT += dt * Math.abs(c.speed) / 50;
          if (n.looseT > 20 && n.lost < 0) { n.lost = n.loose; n.loose = -1; const w = c.tires[n.lost]; w.flat = w.rim = true; w.psi = 0; c.yawRate += (n.lost & 1 ? -1 : 1) * 0.55; c.fx.sparks = 1; say("wheel", { e, wheel: n.lost, v: c.speed }); S.excite = 1; S.focusS = c.s; S.trigger++; }
        }
        // a penalty nobody serves
        if (n.pen === "through" && O.state === "green" && c.lap > n.penLap + 3 && !e.finishT) { n.pen = null; c.lapS -= L; c.lap = Math.max(0, c.lap - 1); c._lapHW = Math.floor(c.lapS / L); say("lapped", { e }); }
      }
    };
    /* what comes between a driver and his car: a wheel that is not done up, and
       the man in front of him at a restart */
    O.limit = function (e, I, dt) {
      const n = e.pit, c = e.car; if (!n || e.gone) return I;
      if (n.loose >= 0 && c.speed > 20) c.yawRate += Math.sin(O.t * 41) * 0.012 * clamp(n.looseT / 10, 0.3, 1.6);
      if (O.state !== "green" || !(n.react > 0) || e.player || n.mode !== "") return I;
      const X = n._lim || (n._lim = {}); X.steer = I.steer; X.brake = I.brake; X.hold = I.hold; X.throttle = Math.min(I.throttle, 0.35);
      return X;
    };
    S.officials = O;
    if (S.entries[0].car) O.reset();
    return O;
  }

  const api = { attach, JOBS, SIDE, pitU, follow, ZONE0, ZONE1, HOME };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) { const CBZ = root.CBZ = root.CBZ || {}; CBZ.race = CBZ.race || {}; CBZ.race.officials = api; }
})(typeof window !== "undefined" ? window : null);
