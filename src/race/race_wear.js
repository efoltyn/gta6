/* ============================================================
   race/race_wear.js — WHAT A RACE DOES TO A CAR, AND TO THE TRACK.
   No THREE, no DOM. The race page turns it on (race_session create
   {real:true}); a car without it (Gang City's Bullring) is the plain
   race_physics car it always was.

   race_physics.js owns the forces. This file owns everything that
   CHANGES over a night and hands the forces one number per tyre, one
   for the engine and two for the air:

   TIRES    each one has a surface that heats with the sliding it does
            and cools in the air, a carcass that follows slowly, and a
            pressure that rises with the carcass. Cold on the restart,
            good after two laps, greasy when it is slid. Tread goes with
            the work, faster when hot; the last fifth is a cliff; past it
            the cords let go. A cut one leaks, goes flat, comes off the
            wheel in pieces and leaves the rim on the concrete.
   FUEL     burnt by the work the engine does; it is weight until then.
   MOTOR    water temperature: tucked under a bumper, or with the nose
            pushed in, it does not get its air. Then it loses power, then
            it lets go and puts oil down. One in a while drops a
            cylinder with nobody to blame.
   BODY     every knock is kept (car.hits) with the place, the direction
            and how deep it went, for race_car.js to bend the shell
            there. A fender pushed in reaches the tyre: it rubs, smokes,
            and wears itself clear or cuts it. Tie rods bend. Bumpers
            hang by a corner, drag, and come off.
   DEBRIS   what comes off lies on the track as a body: it slides, it is
            kicked by the next car, it can cut a tyre.
   GROOVE   the track is 64 by 19 cells of rubber, marbles and oil. Tyres
            lay rubber where they run and throw crumbs uphill. Rubber
            grips, then too much of it shines and does not; crumbs are
            ball bearings until somebody runs through them. So the bottom
            is quick early and the top comes in later. It stays from one
            race to the next: it is one night.
   AIR      a nose behind you takes the air off your spoiler, a car on
            your right rear quarter does it worse (you are loose under
            him), and a car in front takes it off your nose (you push).

   FOR THE PIT WALL AND THE HUD (all on the car):
     car.tires[i]     FL FR RL RR: { temp, core, psi, wear 0..1, rub 0..1,
                      flat, leak, rim, broke, laps }   (the same objects as
                      car.wheels[i], so nothing is kept twice)
     car.fuel, car.fuelCap (litres), car.fuelLaps()
     car.damage       front rear left right engine aero, 0..1
     car.parts        splitter frontCover spoiler rearCover: 0 on, 1 hanging, 2 gone
     car.motor        { water, health, cyl, blown }
     car.out          "" | "engine" | "crash" | "fuel" : it is not coming back round by itself
     car.changeTires(which)   "all" | "right" | "left" | [indexes]
     car.addFuel(l)           → litres that went in
     car.repair(zone, amount) zone "front"|"rear"|"left"|"right"|"all", 0..1:
                      fenders pulled off the tyres, loose parts cut away,
                      the dent beaten part of the way out, the toe set
     car.adjust(n)    wedge: + tightens (-1..1)
     car.needs()      { tires, fuelLaps, body, urgent, why }
   Who calls them: the crews and nobody else (race_officials.js).
============================================================ */
(function (root) {
  "use strict";
  const R = root && root.CBZ && root.CBZ.race;
  const core = (R && R.core) || (typeof require === "function" ? require("./race_core.js") : null);
  const D = core.DIMS, L = D.L, PIT = core.PIT;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const AIR = 24;                          // a summer night, C
  const TANK = 68, KG = 0.75, HALF = 25;   // litres, kg a litre, the kg of fuel inside SPEC.mass
  const HOT = [68, 97, 72, 92];            // where each compound works: the left side is a softer tyre that runs cooler
  const LAP_L = 0.37;                      // litres a lap flat out, before the race's own scale
  const WHEEL_X = [0.84, -0.84, 0.84, -0.84], WHEEL_Z = [1.397, 1.397, -1.397, -1.397];
  const PARTS = ["splitter", "frontCover", "spoiler", "rearCover"];

  function rng(seed) {
    let t = (seed >>> 0) || 1;
    return function () { t = (t + 0x6D2B79F5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  }

  // ---- the groove ------------------------------------------------------------
  const NS = 64, NU = 19, CELL = L / NS;
  function Groove() {
    this.NS = NS; this.NU = NU;
    this.rub = new Float32Array(NS * NU); this.mar = new Float32Array(NS * NU); this.oil = new Float32Array(NS * NU);
    this.seq = 0;                           // bumped when the picture has changed enough to redraw
    this.laneG = new Float32Array(NU);      // lap-average grip at each height, for the men to read
    this._t = 0;
    this.reset();
  }
  Groove.prototype.reset = function () {
    // practice has been run: a light groove at the bottom, some crumbs above it
    for (let i = 0; i < NS; i++) for (let j = 0; j < NU; j++) {
      const u = j - 8.5;
      this.rub[i * NU + j] = 0.42 * Math.exp(-Math.pow((u + 5.2) / 2.6, 2));
      this.mar[i * NU + j] = u > 0.5 && u < 8 ? 0.16 : u >= 8 ? 0.3 : 0;
      this.oil[i * NU + j] = 0;
    }
    this.read(); this.seq++;
  };
  function gripOf(rub, mar, oil) {
    const r = rub < 1 ? 0.034 * rub : 0.034 - 0.062 * Math.min(1, rub - 1);
    return (1 + r) * (1 - 0.13 * mar) * (1 - 0.42 * oil);
  }
  const cellU = (u) => clamp(u - D.INNER - 0.5, 0, NU - 1.001);
  /* grip under one tyre at (s, u): 1 = clean concrete */
  Groove.prototype.at = function (s, u) {
    if (u < D.INNER || u > D.WALL_U) return 1;
    const i = Math.floor(core.wrapS(s) / CELL) % NS, f = cellU(u), j = Math.floor(f), a = f - j, o = i * NU + j;
    const g0 = gripOf(this.rub[o], this.mar[o], this.oil[o]), g1 = gripOf(this.rub[o + 1], this.mar[o + 1], this.oil[o + 1]);
    return g0 * (1 - a) + g1 * a;
  };
  Groove.prototype.lane = function (u) { const f = cellU(u), j = Math.floor(f), a = f - j; return this.laneG[j] * (1 - a) + this.laneG[j + 1] * a; };
  Groove.prototype.read = function () {
    for (let j = 0; j < NU; j++) { let g = 0; for (let i = 0; i < NS; i++) g += gripOf(this.rub[i * NU + j], this.mar[i * NU + j], this.oil[i * NU + j]); this.laneG[j] = g / NS; }
  };
  /* one tyre rolled m metres here, sliding `slide` (0..1) of the time */
  Groove.prototype.roll = function (s, u, m, slide, rate) {
    if (u < D.INNER || u > D.WALL_U) return 0;
    const i = Math.floor(core.wrapS(s) / CELL) % NS, j = Math.round(cellU(u)), o = i * NU + j, k = m / CELL;
    const dirt = this.mar[o] * 0.8 + this.oil[o];
    this.rub[o] = Math.min(2, this.rub[o] + k * rate * (0.0030 + 0.018 * slide));
    this.mar[o] *= 1 - Math.min(0.5, 0.11 * k); this.oil[o] *= 1 - Math.min(0.5, 0.05 * k);
    // the crumbs roll uphill, off the edge of what is being run on
    for (let q = 2; q <= 5; q++) { const jj = j + q; if (jj < NU) this.mar[i * NU + jj] = Math.min(1, this.mar[i * NU + jj] + k * rate * (0.0004 + 0.010 * slide) / q); }
    return dirt;
  };
  Groove.prototype.spill = function (s, u, m) {
    const i = Math.floor(core.wrapS(s) / CELL) % NS, j = Math.round(cellU(u));
    for (let q = -1; q <= 1; q++) { const jj = j + q; if (jj >= 0 && jj < NU) this.oil[i * NU + jj] = Math.min(1, this.oil[i * NU + jj] + m * (q ? 0.45 : 1)); }
    this.seq++;
  };
  Groove.prototype.tick = function (dt, sweeping) {
    this._t += dt; if (this._t < 2) return;
    const k = this._t; this._t = 0;
    const oil = Math.exp(-k / (sweeping ? 9 : 70)), mar = sweeping ? Math.exp(-k / 22) : 1;       // the sweeper is out under the yellow
    for (let o = 0; o < NS * NU; o++) { this.oil[o] *= oil; this.mar[o] *= mar; }
    this.read(); this.seq++;
  };

  // ---- the car's own record --------------------------------------------------
  function Real(world, car, o) {
    this.w = world; this.car = car; this.o = o || {};
    this.power = 1; this.aF = 1; this.aR = 1; this.wedge = 0;
    this.gT = 1; this.gF = 1; this.gR = 1;   // tyre grip now, whole car / front / rear (no groove in it)
    this.fatigue = 0; this.steam = 0; this.miss = 0; this.oilT = 0;
    this.fate = null;
    this.hang = { splitter: 0, frontCover: 0, spoiler: 0, rearCover: 0 };
    this.drag = 1;
    if (!car.isPlayer) {
      const r = world.rand();
      if (r < 0.022) this.fate = { kind: "blow", at: (0.25 + world.rand() * 0.7) * world.laps * L };
      else if (r < 0.055) this.fate = { kind: "cylinder", at: (0.2 + world.rand() * 0.6) * world.laps * L };
    }
  }

  function newTire(w, temp) {
    w.temp = temp == null ? AIR + 22 : temp; w.core = w.temp - 4; w.cold = 30; w.psi = 30; w.wear = 0; w._wear = 0;
    w.rub = w.rub || 0; w.flat = false; w.leak = 0; w.rim = false; w.broke = w.broke || 0; w.laps = 0; w.cut = 0; w.cutAt = 0.7 + Math.random() * 1.6;
    w.dirt = 0; w.work = 0; w.grip = 1; w.roll = 1; w.shed = 0; w.tilt = w.tilt || 0;
  }

  // the direction and place of a knock in the car's own frame, kept for the shell
  const KEEP = 24;
  Real.prototype.dent = function (lx, lz, nx, nz, depth, wall, by, mag) {
    const car = this.car, H = car.hits, k = car.hitSeq % KEEP;
    const h = H[k] || (H[k] = {});
    h.lx = lx; h.lz = lz; h.nx = nx; h.nz = nz; h.depth = depth; h.wall = wall; h.by = by; h.mag = mag || 0; h.scrape = !mag; h.seq = ++car.hitSeq;
  };
  /* rx,rz: contact in the world from the car's centre; n points into this car */
  Real.prototype.hit = function (part, mag, rx, rz, nx, nz, other) {
    const car = this.car, w = this.w, cy = Math.cos(car.yaw), sy = Math.sin(car.yaw);
    const lx = rx * cy - rz * sy, lz = rx * sy + rz * cy, ln = nx * cy - nz * sy, lm = nx * sy + nz * cy;
    const depth = clamp((mag - 0.9) * (other ? 0.02 : 0.026), 0, 0.42);
    if (depth <= 0.004) return;
    this.dent(lx, lz, ln, lm, depth, !other, other ? other.id : -1, mag);
    // the sheet metal round a wheel goes onto the tyre
    for (let i = 0; i < 4; i++) {
      if (WHEEL_X[i] * lx < 0 && Math.abs(lx) > 0.3) continue;
      const d = Math.hypot(lz - WHEEL_Z[i], (Math.abs(lx) - 0.95) * 0.7), c = 1 - d / 1.35;
      if (c <= 0) continue;
      const t = car.wheels[i], push = depth * c;
      if (push > 0.045 && t.rub < 1) t.rub = Math.min(1, t.rub + (push - 0.045) * 5.5 * (0.4 + w.rand()));
      if (mag * c > 5 && !t.broke) {
        const s = i & 1 ? 1 : -1;
        if (i < 2) car.bent = clamp(car.bent + s * (w.rand() - 0.25) * 0.0011 * mag * c, -0.022, 0.022);
        t.tilt = clamp(t.tilt + s * 0.006 * mag * c, -0.12, 0.12);
      }
      if (mag * c > 12.5 && w.rand() < (mag * c - 12.5) * 0.14) { t.broke = 1; t.tilt = (i & 1 ? 1 : -1) * 0.3; if (!t.flat) t.leak = 40; }
    }
    if (mag > 1.4) w.say("hit", car, mag, other || null);
  };
  /* leaning on something and sliding along it: paint */
  Real.prototype.scrape = function (rx, rz, nx, nz, vt, j, other) {
    const car = this.car; car._rubT = (car._rubT || 0) + Math.abs(vt);
    if (car._rubT < 60 || Math.abs(vt) < 1.2) return;                      // one mark every few metres of it, not one a substep
    car._rubT = 0;
    const cy = Math.cos(car.yaw), sy = Math.sin(car.yaw), lx = rx * cy - rz * sy, lz = rx * sy + rz * cy;
    this.dent(lx, lz, nx * cy - nz * sy, nx * sy + nz * cy, 0.004, !other, other ? other.id : -1);
    if (!other) this.w.say("wall", car, 0.5, null);
  };

  Real.prototype.lose = function (key) {
    const car = this.car; if (car.parts[key] === 2) return;
    car.parts[key] = 2;
    const f = key === "splitter" || key === "frontCover" ? 2.2 : -2.3;
    this.w.drop(key, car, 0, f, key === "frontCover" || key === "rearCover");
  };

  // ---- before the forces: what the tyres, the engine and the air are worth now --
  Real.prototype.before = function (dt) {
    const car = this.car, W = car.wheels, g = this.w.groove, cy = Math.cos(car.yaw), sy = Math.sin(car.yaw);
    core.frame(car.s, _f);
    for (let i = 0; i < 4; i++) {
      const w = W[i];
      const T = w.temp * 0.55 + w.core * 0.45, dT = T - HOT[i];
      let m = 1 - (dT < 0 ? 2.6e-5 : 6.2e-5) * dT * dT;
      const e = w.psi / (30 * (HOT[i] + 273) / (AIR + 273)) - 1;
      m -= 1.1 * e * e;
      m *= 1 - 0.018 * (1 - Math.exp(-w.wear * 9)) - 0.046 * w.wear - 0.55 * Math.max(0, w.wear - 0.82);
      w.own = Math.max(0.5, m);
      if (w.flat) w.own = w.rim ? 0.36 : 0.46;
      else if (w.psi < 22) w.own *= 0.6 + 0.4 * w.psi / 22;
      if (w.broke) w.own *= 0.6;
      const px = WHEEL_X[i], pz = WHEEL_Z[i], wx = px * cy + pz * sy, wz = -px * sy + pz * cy;
      w.u = car.u + wx * _f.nx + wz * _f.nz;
      w.grip = w.own * g.at(car.s, w.u) * (1 - 0.10 * w.dirt);
      w.roll = w.flat ? (w.rim ? 7 : 11) : w.broke ? 9 : 1 + w.rub * 1.2;
    }
    this.gF = W[0].own * 0.32 + W[1].own * 0.68; this.gR = W[2].own * 0.34 + W[3].own * 0.66;
    this.gT = Math.min(this.gF, this.gR * 1.012);
    // the wedge: more weight across, the back sticks and the front does not
    W[0].grip *= 1 - 0.012 * this.wedge; W[1].grip *= 1 - 0.012 * this.wedge; W[2].grip *= 1 + 0.010 * this.wedge; W[3].grip *= 1 + 0.010 * this.wedge;
    const M = car.motor;
    this.power = M.blown || car.fuel <= 0 ? 0 : (M.cyl < 8 ? 0.80 : 1) * (1 - clamp((M.water - 116) * 0.012, 0, 0.45)) * (0.75 + 0.25 * M.health);
    if (car.fuel > 0 && car.fuel < TANK * 0.006 && Math.sin(car.t * 31) > 0.2) this.power *= 0.2;         // it is sucking air
    car.spec.mass = 1540 - HALF + car.fuel * KG;
    const P = car.parts;
    this.drag = 1 + (P.frontCover ? 0.09 : 0) + (P.rearCover ? 0.05 : 0) + (P.splitter ? 0.02 : 0);
    this.pF = (P.splitter === 2 ? 0.72 : 1) * (P.frontCover === 2 ? 0.82 : 1) * (1 - 0.30 * car.damage.front);
    this.pR = (P.spoiler === 2 ? 0.62 : 1) * (P.rearCover === 2 ? 0.93 : 1) * (1 - 0.22 * car.damage.rear);
    this.aF = this.pF * (1 - 0.11 * car.draft); this.aR = this.pR * (1 - (car._air || 0));
  };

  // ---- after them: what it cost ------------------------------------------------
  Real.prototype.after = function (dt) {
    const car = this.car, W = car.wheels, w = this.w, v = Math.abs(car.speed), M = car.motor, P = car.parts;
    for (let i = 0; i < 4; i++) {
      const t = W[i], heat = t.work / dt; t.work = 0;
      // scrub in watts → degrees; the rub is a brake on the tread
      t.temp += dt * (heat * HEAT + t.brakeHeat * 1.1 + t.rub * Math.min(1, v / 25) * 9 - (t.temp - AIR) * (0.012 + v * 0.0012) - (t.temp - t.core) * 0.30);
      t.core += dt * ((t.temp - t.core) * 0.075 - (t.core - AIR) * 0.006);
      t.temp = clamp(t.temp, AIR, 210); t.core = clamp(t.core, AIR, 180);
      if (!t.flat) {
        t.wear = Math.min(1.08, t.wear + dt * heat * WEAR * w.tireRate * (1 + Math.max(0, t.temp - 104) * 0.045) * (1 + 1.6 * t.rub));
        if (t.leak > 0) t.cold = Math.max(0, t.cold - t.leak * dt);
        t.psi = t.cold * (t.core + 273) / (AIR + 273);
        if (t.rub > 0.02 && v > 8) {                                          // it wears itself clear, or it wears through
          t.cut += t.rub * t.rub * dt * v / 50 * 0.17; t.rub *= Math.exp(-dt * v / 50 / 26);
          if (t.cut > t.cutAt && !t.leak) t.leak = 1.5 + w.rand() * 6;
        }
        if (t.wear > 0.985 && !t.leak && w.rand() < dt * 0.5 * (t.wear - 0.97) * 30) t.leak = 60;           // the cords
        if (t.temp > 172 && !t.leak && w.rand() < dt * 0.12) t.leak = 30;
        if (t.cold < 7) {
          t.flat = true; t.psi = 0; t.shed = 0;
          w.say("flat", car, i, null); w.chunks(car, i, 5);
        }
      } else {
        t.psi = 0; t.shed += dt * v;
        if (!t.rim && v > 14 && t.shed > 190) { t.rim = true; w.chunks(car, i, 9); w.drop("carcass", car, WHEEL_X[i], WHEEL_Z[i], true); }
        else if (!t.rim && v > 14 && w.rand() < dt * 5) w.chunks(car, i, 1);
        t.temp = Math.max(t.temp, Math.min(165, 60 + v * 3));
      }
      t._wear = t.wear;
      const dirt = w.groove.roll(car.s, t.u, v * dt, t.slip, w.rubberRate);
      t.dirt += clamp(dirt - t.dirt, -dt * 0.35, dt * 4) ; if (t.dirt < 0) t.dirt = 0;
    }
    // ---- fuel, motor
    if (car.fuel <= 0 && !car.out) car.out = "fuel";
    if (car.fuel > 0) car.fuel = Math.max(0, car.fuel - (this.joules || 0) * 1.05e-7 * w.burn - dt * 0.0006 * w.burn);
    this.joules = 0;
    if (!M.blown) {
      const air = clamp(v / 45, 0.24, 1.15) * (1 - 0.30 * car.draft) * (1 - 0.72 * car.damage.front) * (1 - 0.4 * M.grille);
      const heat = car.fuel <= 0 ? 0 : 0.10 + 0.25 * Math.min(1, v / 30) + 0.85 * car.throttle * clamp(car.rpm / 9000, 0.2, 1) * this.power;
      M.water += dt * (heat * 1.9 - (M.water - AIR) * air * 0.0235);
      M.water = Math.max(AIR, M.water);
      if (M.water > 122) M.health = Math.max(0, M.health - dt * (M.water - 122) * 0.0011);
      if (car.damage.engine > 0.75) M.health = Math.max(0, M.health - dt * 0.03 * car.throttle);
      if (this.fate && car.lapS > this.fate.at) { if (this.fate.kind === "blow") M.health = 0; else M.cyl = 7; this.fate = null; if (M.cyl < 8) w.say("cylinder", car, 0, null); }
      if (M.health <= 0) { M.blown = true; car.out = car.out || "engine"; this.oilT = 2.6; w.say("blow", car, 1, null); }
    } else if (this.oilT > 0) { this.oilT -= dt; if (v > 5) w.groove.spill(car.s, car.u, 0.55 * dt * Math.min(1, v / 20) * 4); }
    this.steam = M.blown ? Math.max(0.25, this.oilT / 2.6) : clamp((M.water - 124) / 14, 0, 1);
    car.fx.smoke = Math.max(car.fx.smoke, this.steam);
    // ---- parts hang, drag, go
    const Dm = car.damage;
    if (!P.splitter && Dm.front > 0.34) P.splitter = 1;
    if (!P.frontCover && Dm.front > 0.46) P.frontCover = 1;
    if (!P.rearCover && Dm.rear > 0.40) P.rearCover = 1;
    if (!P.spoiler && (Dm.rear > 0.62 || Dm.aero > 0.9)) this.lose("spoiler");
    for (let k = 0; k < 4; k++) {
      const key = PARTS[k]; if (P[key] !== 1) continue;
      this.hang[key] += dt * v / 45 * (0.5 + w.rand());
      if (this.hang[key] > (key === "splitter" ? 7 : 16)) this.lose(key);
      else if (v > 12) car.fx.drag = key === "rearCover" ? -1 : 1;                             // which end is striking sparks off the road
    }
    if (!P.frontCover && !P.rearCover && !P.splitter || P.frontCover === 2 && P.rearCover !== 1 || v < 12) if (P.frontCover !== 1 && P.rearCover !== 1 && P.splitter !== 1) car.fx.drag = 0;
    let broke = 0; for (let i = 0; i < 4; i++) broke += W[i].broke;
    if (!car.out && (broke > 0 || Dm.front + Dm.rear + Dm.left + Dm.right > 2.1)) car.out = "crash";
    this.fatigue = Math.min(1, this.fatigue + dt * (0.35 + Math.abs(car.g.lat) * 0.25) / 1500);
  };
  const HEAT = 3.05e-4, WEAR = 1.35e-8;     // set so a set lasts world.stint laps driven hard

  // ---- the world ---------------------------------------------------------------
  const _f = {}, _n = {};
  function world(o) {
    o = o || {};
    const W = {
      laps: o.laps || 8, rand: rng((o.seed || 17) * 2654435761), groove: new Groove(), debris: [], chunk: [],
      tireRate: 1, burn: 1, rubberRate: 1, night: 0, caution: false, stint: 0, cars: null,
      news: [], newsSeq: 0,
      reset(laps) {
        if (laps) W.laps = laps;
        W.night++; W.debris.length = 0; W.chunk.length = 0; W.news.length = 0;
        /* A STINT is the laps a set of tyres and a tank are good for, run hard.
           A sprint is run on one set with the last laps on worn ones; a long
           race is not. */
        const n = W.laps; W.stint = o.stint || (n <= 14 ? Math.max(11, n * 1.35) : clamp(n * 0.58, 15, 55));
        W.tireRate = 100 / W.stint; W.burn = TANK / (LAP_L * W.stint * 1.12);
        W.rubberRate = clamp(26 / n, 0.5, 2.6);
      },
      /* everything a night can do to a car, on this car */
      fit(car, q) {
        q = q || {};
        car.tires = car.wheels; car.world = W; car.real = new Real(W, car, q);
        for (const t of car.wheels) { t.rub = 0; t.broke = 0; t.tilt = 0; newTire(t); }
        car.fuelCap = TANK; car.fuel = Math.min(TANK, (W.laps * 1.12 + 2) / (W.stint * 1.12) * TANK);
        car.motor = { water: 84, health: 1, cyl: 8, blown: false, grille: 0 };
        car.parts = { splitter: 0, frontCover: 0, spoiler: 0, rearCover: 0 };
        car.hits = []; car.hitSeq = 0; car.fixSeq = 0; car.fixed = null; car.bent = 0; car.out = ""; car.fx.drag = 0; car._air = 0;
        car.fuelLaps = () => car.fuel / (LAP_L * W.burn);
        car.changeTires = (which) => {
          const I = which === "right" ? [1, 3] : which === "left" ? [0, 2] : Array.isArray(which) ? which : [0, 1, 2, 3];
          for (const i of I) { const t = car.wheels[i]; const rub = t.rub; newTire(t, AIR + 10); t.rub = rub * 0.35; }
        };
        car.addFuel = (l) => { const n = clamp(l, 0, TANK - car.fuel); car.fuel += n; if (car.fuel > 1 && car.out === "fuel") car.out = ""; return n; };
        car.repair = (zone, amount) => {
          const a = clamp(amount == null ? 0.5 : amount, 0, 1), Z = zone === "all" || !zone ? ["front", "rear", "left", "right"] : [zone], Dm = car.damage, P = car.parts;
          for (const z of Z) {
            Dm[z] *= 1 - 0.6 * a;
            const I = z === "front" ? [0, 1] : z === "rear" ? [2, 3] : z === "left" ? [0, 2] : [1, 3];
            for (const i of I) { const t = car.wheels[i]; t.rub *= 1 - a; t.cut *= 1 - a; if (a > 0.9 && t.broke) { t.broke = 0; } t.tilt *= 1 - 0.7 * a; }
            if (z === "front") { for (const k of ["splitter", "frontCover"]) if (P[k] === 1) P[k] = a > 0.6 ? 0 : 2; car.motor.grille *= 1 - a; car.bent *= 1 - a; car.real.hang.splitter = car.real.hang.frontCover = 0; }
            if (z === "rear") { if (P.rearCover === 1) P.rearCover = a > 0.6 ? 0 : 2; car.real.hang.rearCover = 0; }
          }
          Dm.aero *= 1 - 0.5 * a;
          if (car.out === "crash" && !car.wheels.some((t) => t.broke)) car.out = "";
          car.fixed = { zones: Z, amount: a }; car.fixSeq++;
        };
        car.adjust = (n) => { car.real.wedge = clamp(car.real.wedge + n, -1, 1); return car.real.wedge; };
        car.needs = () => {
          let wear = 0, flat = false, rub = 0; for (const t of car.wheels) { wear = Math.max(wear, t.wear); flat = flat || t.flat || t.leak > 0; rub = Math.max(rub, t.rub); }
          const fl = car.fuelLaps(), hang = Object.values(car.parts).includes(1), body = Math.max(rub, hang ? 0.6 : 0, car.motor.water > 122 ? 0.7 : 0);
          const why = car.out || (flat ? "flat" : fl < 1.5 ? "fuel" : body > 0.45 ? "body" : wear > 0.8 ? "tires" : "");
          return { tires: flat ? 1 : wear, flat, fuelLaps: fl, body, urgent: !!car.out || flat || fl < 1.5 || body > 0.45, why };
        };
        return car;
      },
      /* what happened, for whoever wants to show or hear it: the last 32 things */
      say(kind, car, mag, other) {
        const k = W.newsSeq % 32, e = W.news[k] || (W.news[k] = {});
        e.kind = kind; e.car = car; e.mag = mag; e.other = other; e.seq = ++W.newsSeq; e.s = car.s; e.u = car.u; e.x = car.pos.x; e.y = car.pos.y; e.z = car.pos.z;
      },
      // ---- what comes off
      drop(kind, car, lx, lz, big) {
        if (W.debris.length >= 16) W.debris.shift().gone = true;
        const cy = Math.cos(car.yaw), sy = Math.sin(car.yaw), x = car.pos.x + lx * cy + lz * sy, z = car.pos.z - lx * sy + lz * cy;
        W.debris.push({ kind, big: !!big, from: car.id, car: car.id, x, z, y: car.pos.y + 0.3, vx: car.vel.x * 0.86 + (W.rand() - 0.5) * 3, vy: 1.4 + W.rand() * 2.6, vz: car.vel.z * 0.86 + (W.rand() - 0.5) * 3,
          yaw: car.yaw, tip: 0, wy: (W.rand() - 0.5) * 9, wt: (W.rand() - 0.5) * 11, s: car.s, u: car.u, still: 0, t: 0, half: big ? 0.8 : 0.45, gone: false, own: 0.6 });
        W.say("part", car, big ? 1 : 0.4, null);
      },
      /* pulled off by hand: the same body, in somebody's grip. While d.held is
         set it is where he says it is (x y z yaw tip); let go, it falls. */
      take(kind, car) {
        const f = kind === "rearCover" ? -2.3 : 2.2, x = car.pos.x + Math.sin(car.yaw) * f, z = car.pos.z + Math.cos(car.yaw) * f;
        if (W.debris.length >= 16) W.debris.shift().gone = true;
        const d = { kind, big: false, from: car.id, car: car.id, x, z, y: car.pos.y + 0.4, vx: 0, vy: 0, vz: 0, yaw: car.yaw, tip: 0, wy: 0, wt: 0, s: car.s, u: car.u, still: 0, t: 0, half: 0.8, gone: false, own: 0, held: true };
        car.parts[kind] = 2; W.debris.push(d); return d;
      },
      chunks(car, i, n) {
        const cy = Math.cos(car.yaw), sy = Math.sin(car.yaw), x = car.pos.x + WHEEL_X[i] * cy + WHEEL_Z[i] * sy, z = car.pos.z - WHEEL_X[i] * sy + WHEEL_Z[i] * cy;
        for (let k = 0; k < n; k++) {
          if (W.chunk.length >= 48) W.chunk.shift();
          W.chunk.push({ x, y: car.pos.y + 0.3, z, vx: car.vel.x * (0.35 + W.rand() * 0.5) + (W.rand() - 0.5) * 7, vy: 1 + W.rand() * 5, vz: car.vel.z * (0.35 + W.rand() * 0.5) + (W.rand() - 0.5) * 7, r: 0.05 + W.rand() * 0.11, a: W.rand() * 6, w: (W.rand() - 0.5) * 18, t: 0, s: car.s });
        }
      },
      /* somebody has been and picked it up, or swept it up (the officials call this) */
      sweep(d) { const i = W.debris.indexOf(d); if (i >= 0) { W.debris.splice(i, 1); d.gone = true; } },
      before(cars, dt) {
        W.cars = cars;
        air(cars);
        for (let i = 0; i < cars.length; i++) if (cars[i].real) cars[i].real.before(dt);
      },
      after(cars, dt) {
        for (let i = 0; i < cars.length; i++) if (cars[i].real) cars[i].real.after(dt);
        W.groove.tick(dt, W.caution);
        fly(cars, dt);
      },
    };

    /* THE AIR ROUND A PACK. Worst when his nose is at your right rear wheel and
       you are turning left under him: that is the corner that holds the car. */
    function air(cars) {
      const n = cars.length;
      for (let i = 0; i < n; i++) { cars[i]._airT = 0; cars[i]._side = 0; }
      for (let i = 0; i < n; i++) {
        const A = cars[i]; if (A.speed < 20) continue;
        for (let j = 0; j < n; j++) {
          if (i === j) continue;
          const B = cars[j]; if (B.speed < 20) continue;
          const g = core.ds(A.s, B.s); if (g > 1.5 || g < -9) continue;          // B beside or behind A
          const du = B.u - A.u, ad = Math.abs(du);
          if (ad < 1.6 && g < -4.6) A._airT = Math.max(A._airT, 0.10 * clamp(1 - (-g - 4.9) / 2.6, 0, 1));            // on my bumper
          else if (ad > 1.7 && ad < 4.2 && g < -0.5 && g > -5.2) {
            const k = (1 - Math.abs(g + 2.7) / 2.6) * clamp((4.2 - ad) / 1.8, 0, 1);
            if (k > 0) { A._airT = Math.max(A._airT, (du > 0 ? 0.17 : 0.07) * k); A._side = Math.max(A._side, 0.08 * k); B._side = Math.min(B._side, -0.03 * k); }
          }
        }
      }
      for (let i = 0; i < n; i++) { const c = cars[i]; c._air = (c._air || 0) + (c._airT - (c._air || 0)) * 0.12; c._dragMul = (1 - 0.36 * c.draft) * (1 - 0.08 * (c._bump || 0)) * (1 + c._side) * (c.real ? c.real.drag : 1); }
    }

    /* what is lying about: it flies, slides, is swept up by a splitter and thrown */
    function fly(cars, dt) {
      const DB = W.debris;
      for (let k = DB.length - 1; k >= 0; k--) {
        const d = DB[k]; if (d.held) continue;
        d.t += dt; if (d.own > 0) d.own -= dt;
        core.nearest(d.x, d.z, d.s, _n); d.s = _n.s; d.u = _n.u;
        const gy = core.surfaceY(d.s, clamp(d.u, -40, D.WALL_U)) + 0.05;
        if (d.still < 1 || d.y > gy + 0.02) {
          d.vy -= 9.81 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.yaw += d.wy * dt; d.tip += d.wt * dt;
          if (d.y < gy) {
            d.y = gy; d.vy = d.vy < -1.2 ? -d.vy * 0.3 : 0;
            const sp = Math.hypot(d.vx, d.vz), f = Math.max(0, 1 - dt * 6.5 / Math.max(0.6, sp)); d.vx *= f; d.vz *= f; d.wy *= 1 - dt * 2.5; d.wt *= 1 - dt * 9;
            d.tip += (Math.round(d.tip / Math.PI) * Math.PI - d.tip) * Math.min(1, dt * 7);
            if (sp < 0.4) { d.still += dt; d.wy = 0; } else d.still = 0;
          }
          if (d.u > D.WALL_U - 0.4) { core.frame(d.s, _f); const vn = d.vx * _f.nx + d.vz * _f.nz; d.x -= _f.nx * (d.u - D.WALL_U + 0.4); d.z -= _f.nz * (d.u - D.WALL_U + 0.4); if (vn > 0) { d.vx -= _f.nx * vn * 1.3; d.vz -= _f.nz * vn * 1.3; } }
        }
        if (d.y < gy + 0.5) for (let i = 0; i < cars.length; i++) {
          const c = cars[i]; if (c.id === d.car && d.own > 0) continue;
          const dx = d.x - c.pos.x, dz = d.z - c.pos.z; if (dx * dx + dz * dz > 9) continue;
          const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), lx = dx * cy - dz * sy, lz = dx * sy + dz * cy, v = Math.hypot(c.vel.x, c.vel.z);
          if (Math.abs(lx) > 1 + d.half * 0.5 || Math.abs(lz) > 2.5 || v < 3) continue;
          // over it or into it: it goes the way the car is going, and up
          d.vx = c.vel.x * (0.55 + W.rand() * 0.5) + (W.rand() - 0.5) * 6; d.vz = c.vel.z * (0.55 + W.rand() * 0.5) + (W.rand() - 0.5) * 6;
          d.vy = 1.5 + W.rand() * Math.min(6, v * 0.13); d.wy = (W.rand() - 0.5) * 16; d.wt = (W.rand() - 0.5) * 16; d.still = 0; d.car = c.id; d.own = 0.5;
          if (c.real) {
            W.say("over", c, d.big ? 1 : 0.5, null);
            if (d.big) { c.damage.front = clamp(c.damage.front + 0.03, 0, 1); if (W.rand() < 0.35) c.motor.grille = Math.min(1, c.motor.grille + 0.35); }
            const t = c.wheels[(lx > 0 ? 0 : 1) + (W.rand() < 0.5 ? 0 : 2)];
            if (v > 18 && Math.abs(Math.abs(lx) - 0.84) < 0.35 && !t.leak && W.rand() < (d.kind === "carcass" ? 0.05 : 0.22)) t.leak = 1.2 + W.rand() * 5;
          }
          break;
        }
        if (d.t > 90 && d.still > 1 || d.u < D.APRON_IN - 3 && d.still > 6) { DB.splice(k, 1); d.gone = true; }
      }
      const C = W.chunk;
      for (let k = C.length - 1; k >= 0; k--) {
        const c = C[k]; c.t += dt; if (c.t > 26) { C.splice(k, 1); continue; }
        if (c.r < 0) continue;
        const gy = c.gy == null ? (c.gy = core.surfaceY(core.nearest(c.x, c.z, c.s, _n).s, Math.min(_n.u, D.WALL_U))) : c.gy;
        c.vy -= 9.81 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.a += c.w * dt;
        if (c.y < gy + 0.03) { c.y = gy + 0.03; c.gy = null; c.vy = Math.abs(c.vy) * 0.35; c.vx *= 0.75; c.vz *= 0.75; c.w *= 0.6; if (c.vx * c.vx + c.vz * c.vz < 0.3) { c.vx = c.vz = c.vy = c.w = 0; } }
      }
    }
    W.reset();
    return W;
  }

  const api = { world, TANK, WHEEL_X, WHEEL_Z, PARTS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) { const CBZ = root.CBZ = root.CBZ || {}; CBZ.race = CBZ.race || {}; CBZ.race.wear = api; }
})(typeof window !== "undefined" ? window : null);
