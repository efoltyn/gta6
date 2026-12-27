/* ============================================================
   race/race_session.js — ONE RACE, as rules. No THREE, no DOM.

   The grid → lights → laps → flag → cool-down loop, the standings and
   the field of drivers, in one place for both places a race is run:
     - Gang City's Bullring (city/speedway_race.js): the player's own
       character sits in one of the cars on the grid with the game's
       normal F, and the city's driving controls feed step();
     - games/race.html (race_game.js), the standalone test page.
   Both drive the SAME cars (race_physics) with the SAME drivers
   (race_ai), so there is one racing game, not two.

   create({ field, laps, playerSlot, playerNumber, auto, coolPlayer,
            seed }) → session
     session.phase      "idle" | "grid" | "race" | "done"
     session.entries    [{ i, number, name, player, car, driver,
                           finishT, place }]
     session.me         the player's entry (or null)
     session.layGrid()  every car in its grid box, standing still
     session.begin()    lay the grid and start the lights (true: it is laid already)
     session.step(dt, input)   input = the player's RAW {steer, throttle,
                        brake} (steer +1 = LEFT); the assist is applied
                        here so every surface steers the same car
     session.setPlayer(slot)   which car the player sits in (-1: none)
     THE FLAG           once the winner has it, every car gets it the next time
                        it comes to the line, however many laps it is down; who
                        does not come within CALLED seconds is not in the result
                        (it used to wait for him for ever)
     session.abandon()  the player left mid-race: everyone cools down
     session.standings()
     session.on         { lights(n, green), flash(text, kind),
                          finish(entry, place), results(order), caution(on) }
     session.hazards    what is on the racing surface that is not a car (a
                        person who got out, a body), as {s, u}; the host
                        fills it every frame. The drivers see each one as a
                        stopped car (they lift, brake and steer round it) and
                        a hazard during the race brings out the caution: the
                        yellow, the field slows, green 4 s after it is clear.
     session.officials  race control, if the host attached it (race_officials.js:
                        pit road, real cautions, penalties). It then drives any car
                        that is not racing and calls the cautions itself; an entry
                        it marks out (e.out) is not waited for, one it takes away
                        (e.gone) is no longer on the track. Without it: as above.
     create({real:true})   the race page: the cars wear, burn, bend and break
                        (race_wear.js, session.world) and have men in them
                        (race_men.js, session.men). The city's do not.
     session.extend(n)  n more laps than were advertised
     session.solo(e, s, v, laps)   e alone on the track, already rolling at s:
                        the clock from the next time he crosses the line, and
                        results() when he has done them (qualifying)
============================================================ */
(function (root) {
  "use strict";

  const R = root && root.CBZ && root.CBZ.race;
  const core = (R && R.core) || (typeof require === "function" ? require("./race_core.js") : null);
  const PH = (R && R.physics) || (typeof require === "function" ? require("./race_physics.js") : null);
  const AI = (R && R.ai) || (typeof require === "function" ? require("./race_ai.js") : null);
  // the race page only (create {real:true}): what a night does to the cars, and the men in them
  const part = (k, f) => (R ? R[k] : typeof require === "function" ? require(f) : null);

  const NAMES = ["Harlan", "Okafor", "Brandt", "Castillo", "Kessler", "Lindqvist", "Marchetti", "Pryce", "Tanaka", "Doyle", "Keane", "Sorensen"];
  const NUMBERS = [3, 8, 11, 22, 31, 42, 48, 54, 88, 91, 6, 99];
  // the field is dealt onto the grid MIXED (a grid sorted fastest-first is a procession)
  const GRID_MIX = [3, 7, 0, 5, 8, 1, 6, 2, 4, 9, 10, 11];
  const LOOP = core.DIMS.L / 64;  // 64 timing loops a lap, ~12 m spacing
  const HOLD = Object.freeze({ steer: 0, throttle: 0, brake: 1, hold: true });   // a foot on the brake that never reverses
  const CAUTION_PACE = 0.5;     // under yellow the field runs at half pace
  const CAUTION_CLEAR = 4;      // s of clear track before the green
  const CALLED = 40;            // s after the winner the race is over for whoever has not come home
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const ordinal = (n) => n + (n % 10 === 1 && n !== 11 ? "ST" : n % 10 === 2 && n !== 12 ? "ND" : n % 10 === 3 && n !== 13 ? "RD" : "TH");

  function create(o) {
    o = o || {};
    const FIELD = clamp(o.field || 10, 2, 12);
    let LAPS = clamp(o.laps || 8, 1, 60);
    const AUTO = !!o.auto;
    const COOL_PLAYER = o.coolPlayer !== false;
    const playerNumber = o.playerNumber || 17;
    const presets = AI.field(FIELD, o.seed || 17);
    const on = Object.assign({ lights() {}, flash() {}, finish() {}, results() {}, caution() {} }, o.on || {});

    const WEAR = o.real ? part("wear", "./race_wear.js") : null, MEN = o.real ? part("men", "./race_men.js") : null;
    const world = WEAR ? o.world || WEAR.world({ laps: LAPS, seed: o.seed || Date.now() % 1e6 + 1, stint: o.stint }) : null;
    const men = MEN && world ? MEN.paddock(world) : null;
    const entries = [];
    for (let i = 0; i < FIELD; i++) {
      entries.push({ i, number: NUMBERS[i], name: NAMES[i % NAMES.length], player: false, car: null, driver: null, finishT: 0, place: i + 1, preset: presets[GRID_MIX[i] % presets.length] });
    }
    const slot0 = o.playerSlot == null ? 5 : o.playerSlot;
    if (slot0 >= 0 && slot0 < FIELD) entries[slot0].number = playerNumber;

    const S = {
      phase: "idle", t: 0, lit: 0, holdT: 0, raceT: 0, doneT: 0, flag: "green",
      finishOrder: [], leaderLap: -1, leader: null, excite: 0, laps: LAPS, field: FIELD,
      entries, me: null, on, ordinal, world, men,
      hazards: [], caution: false, clearT: 0, trigger:0, duels:0, leadChanges:0, focusS:0,
    };

    /* WHO IS THE PLAYER. The page seats you in slot 5 (row 3, outside: you start
       mid-pack and race forward). The city seats you in whichever car you got
       into; that car keeps its own number, the others keep theirs. */
    S.setPlayer = function (slot) {
      S.me = null;
      for (const e of entries) {
        e.player = e.i === slot;
        if (e.player) { S.me = e; e.name = "You"; }
        else e.name = NAMES[e.i % NAMES.length];
        if (e.car) {
          e.car.isPlayer = e.player;
          e.car.assist.stab = e.player ? 0.5 : 0;
          // the car you take stops being an AI's; a car you leave gets no driver
          // (it brakes to a stop where you left it) — layGrid() deals the field
          if (e.player) e.driver = AUTO ? makeDriver(e) : null;
        }
      }
      return S.me;
    };
    function makeDriver(e) {
      if (e.player) return AUTO ? AI.create(e.car, { skill: 0.9, aggression: 0.4, seed: 4242, men }) : null;
      return AI.create(e.car, Object.assign({ name:e.name, seed: 1000 + e.i * 7919, men }, e.preset, world ? { seed: world.rand() * 1e6 | 0 } : null));
    }

    S.layGrid = function () {
      if (world) { LAPS = S.laps = clamp(o.laps || 8, 1, 60); world.reset(LAPS); }
      if (men) men.reset(!S.alone && (S.phase === "race" || S.phase === "done"));              // (a night has gone by since: half forgotten)
      S.alone = false;
      // the draw: nobody has qualified, so it is out of a hat (you keep your place in the middle of it)
      let draw = null;
      if (world && !entries.some((e) => Number.isInteger(e.gridSlot))) {
        const hat = []; for (let i = 0; i < FIELD; i++) if (!S.me || i !== S.me.i) hat.push(i);
        for (let i = hat.length - 1; i > 0; i--) { const k = world.rand() * (i + 1) | 0, t = hat[i]; hat[i] = hat[k]; hat[k] = t; }
        draw = entries.map((e) => (e.player ? e.i : hat.pop()));
      }
      for (const e of entries) {
        const index = Number.isInteger(e.gridSlot) && e.gridSlot>=0 && e.gridSlot<FIELD ? e.gridSlot : draw ? draw[e.i] : e.i;
        const slot = core.GRID.slot(index);
        e.startSlot=index;
        // Each car carries the last two laps of actual loop timestamps.
        e.loops=e.loops||new Float64Array(128);
        e.loops.fill(0); e.loop=-1;
        e.car = PH.createCar({ id: e.i, number: e.number, s: slot.s, u: slot.u, isPlayer: e.player, assist: e.player ? { stab: 0.5 } : undefined });
        if (world) world.fit(e.car, { name: e.name });
        e.driver = makeDriver(e);
        e.finishT = 0; e.laps = 0; e.place = index + 1;
      }
      S.phase = "idle"; S.finishOrder = []; S.leaderLap = -1; S.leader = null; S.flag = "green"; S.excite = 0;
      S.caution = false; if (world) world.caution = false; S.clearT = 0; S.trigger=0; S.focusS=0; S.duels=0; S.leadChanges=0;
      S.lit = 0; on.lights(0, false);                     // the gantry goes dark over a fresh grid
      if (S.officials) S.officials.reset();
    };
    /* a car that is not on the grid any more (the city: the player drove it
       somewhere, or a shove moved it) is re-made where it actually stands */
    S.placeCar = function (e, x, z, yaw) {
      const n = core.nearest(x, z);
      e.car = PH.createCar({ id: e.i, number: e.number, s: n.s, u: n.u, isPlayer: e.player, assist: e.player ? { stab: 0.5 } : undefined });
      e.car.pos.x = x; e.car.pos.z = z; e.car.yaw = yaw;
      e.driver = makeDriver(e);
      return e.car;
    };

    S.extend = function (n) { LAPS += Math.max(0, n | 0); S.laps = LAPS; if (world) world.laps = LAPS; };
    // laid: the grid is, already, and it is the one everybody has just walked down
    S.begin = function (laid) {
      if (!laid || S.phase !== "idle") { LAPS = S.laps = clamp(o.laps || 8, 1, 60); S.layGrid(); }
      S.phase = "grid"; S.t = 0; S.lit = 0; S.raceT = 0; S.doneT = 0;
      S.holdT = 0.4 + ((Date.now() % 1000) / 1000) * 1.1;   // the unpredictable wait with all five lit
      on.lights(0, false);
    };

    S.solo = function (e, s, v, laps) {
      S.layGrid(); LAPS = S.laps = clamp(laps, 1, 60); S.alone = true;
      for (const x of entries) x.car.off = x.gone = x !== e;
      const f = core.frame(s), c = e.car = PH.createCar({ id: e.i, number: e.number, s, u: -2, isPlayer: e.player, assist: e.player ? { stab: 0.5 } : undefined });
      if (world) { world.fit(c, { name: e.name }); c.fuel = Math.min(c.fuel, c.fuel / Math.max(1, c.fuelLaps()) * (laps + 2.5)); for (const t of c.tires) t.temp = t.core = 74; }     // a splash in it, and he has been round to warm them
      c.speed = v; c.vel.x = f.tx * v; c.vel.z = f.tz * v; c.yaw = f.yaw; e.driver = makeDriver(e);
      S.phase = "race"; S.t = S.raceT = S.doneT = 0;
    };

    // the laps it has, or will have at the line when it gets there (a lap down and home is not ahead of a car on the last one)
    const lapsOf = (e) => (e.finishT ? e.laps : e.out ? e.car.lap : Math.min(LAPS, e.car.lap + 1));
    S.standings = function () {
      // finished cars by laps, then in the order they took the flag; everyone else by progress
      const live = entries.slice().sort((a, b) => {
        if (a.finishT || b.finishT) {
          const d = lapsOf(b) - lapsOf(a); if (d) return d;
          if (a.finishT && b.finishT) return a.finishT - b.finishT;
          return a.finishT ? -1 : 1;
        }
        if (S.phase==="grid" || S.phase==="idle") return a.startSlot-b.startSlot;
        return (b.car.lapS || 0) - (a.car.lapS || 0) || a.startSlot-b.startSlot;
      });
      for (let i = 0; i < live.length; i++) live[i].place = i + 1;
      return live;
    };

    // Positive seconds from one entry to another, measured where both
    // crossed the same loop. No invented gap before the first timing line.
    S.interval = function (a,b) {
      if(!a || !b) return null;
      if(a.finishT && b.finishT && a.laps===b.laps) return Math.abs(a.finishT-b.finishT);
      if(a.loop<0 || b.loop<0 || Math.abs(a.loop-b.loop)>=128) return null;
      const k=Math.min(a.loop,b.loop)&127;
      return Math.abs(a.loops[k]-b.loops[k]);
    };
    function timing(e) {
      const c=e.car;
      if (e.finishT || c.trackCut || c.lapS<=e.prevS) return;
      const loop=Math.min(Math.floor(c.lapS/LOOP),LAPS*64);
      if(loop<=e.loop)return;
      // Reversing through a detector cannot beat a previously recorded split.
      for(let i=Math.max(e.loop+1,Math.ceil(e.prevS/LOOP));i<=loop;i++){
        e.loops[i&127]=S.raceT-(c.lapS-i*LOOP)/(c.lapS-e.prevS)*frameTime;
      }
      e.loop=loop;
    }
    // The same classifications feed the pylon, the grandstand video
    // screen and the HUD. These rows are requested at display cadence.
    S.board = function (order) {
      const ranked=order || S.standings(), lead=ranked[0], lap=clamp(lead.car.lap+1,1,LAPS);
      const rows=ranked.map((e,i)=>{
        const delta=S.interval(lead,e);
        const down=e.finishT ? lead.laps-e.laps : Math.floor((lead.car.lapS-e.car.lapS)/core.DIMS.L);
        const gap=!e.finishT && e.out ? "OUT" : down>0 ? "−"+down+" LAP" : delta==null ? "" : "+"+delta.toFixed(e.finishT ? 3 : 2);
        return {number:e.number,slot:e.i,name:e.name,place:i+1,driver:e.driverName||e.name,
          gap:i===0 ? "LEADER" : gap, best:e.car.bestLap, laps:e.finishT ? e.laps : e.car.lap,
          finish:e.finishT, style:e.driver?.tactic||""};
      });
      return {phase:S.phase,flag:S.flag,lap,laps:LAPS,rows};
    };
    function reaction(e,level) {
      S.focusS=e.car.s;
      S.excite=Math.min(1,S.excite+level);
      ++S.trigger;
    }
    function cool(e) {
      if (e.player && !COOL_PLAYER) return;
      if (!e.driver) e.driver = AI.create(e.car, { skill: 0.8, aggression: 0, seed: 99 });
      e.driver.cruise = 0.7;
    }
    S.abandon = function () {
      if (S.phase === "idle") return;
      for (const e of entries) if (!e.player) cool(e);
      if (S.phase !== "done") { S.phase = "done"; S.doneT = 0; S.flag = "checker"; }
    };

    function onLap(e) {
      const lap = e.car.lap;
      if (lap > S.leaderLap) {
        S.leaderLap = lap;
        if (lap === LAPS - 1 && !S.caution) S.flag = "white";
        if (lap >= LAPS) S.flag = "checker";
      }
      if (e === S.me && lap === LAPS - 1) on.flash("FINAL LAP", "white");
      if (!e.finishT && (lap >= LAPS || S.finishOrder.length)) {
        e.finishT = e.crossing; e.laps = lap; e.car.finished = true;
        S.finishOrder.push(e);
        if (S.finishOrder.length===1) reaction(e,1);
        cool(e);
        if (e === S.me) { const pl = S.standings().indexOf(S.me) + 1; on.flash(ordinal(pl), "chk"); on.finish(e, pl); S.excite = 1; }
      }
    }

    const cars = [], inputs = [], laps0 = [], seen = [], crossings=[];
    let frameTime=0;
    /* what the drivers look at: the field plus every hazard as a stopped car */
    const HZ = [];
    function sightOf() {
      const H = S.hazards;
      if (!H || !H.length) return cars;
      seen.length = 0;
      for (let i = 0; i < cars.length; i++) seen.push(cars[i]);
      for (let i = 0; i < H.length && i < 16; i++) {
        const h = H[i], z = HZ[i] || (HZ[i] = { id: -1 - i, s: 0, u: 0, speed: 0, vel: { x: 0, z: 0 }, lapS: 0, lap: 0, yaw: 0, isPlayer: false, hazard: true });
        z.s = h.s; z.u = h.u;
        seen.push(z);
      }
      return seen;
    }
    /* THE CAUTION. Somebody on the racing surface mid-race: the yellow comes
       out and every driver backs off to the caution pace until the track has
       been clear for CAUTION_CLEAR seconds. */
    function caution(dt) {
      const any = !!(S.hazards && S.hazards.length) ||
        entries.some(e=>e.driver?.state==="recover" && e.car.u>core.DIMS.INNER &&
          (Math.abs(e.car.speed)<12 || Math.abs(e.car.yawRate)>1.2));
      if (any) S.clearT = 0; else S.clearT += dt;
      const want = any || (S.caution && S.clearT < CAUTION_CLEAR);
      if (want !== S.caution) {
        S.caution = want;
        if (S.phase === "race" && S.flag !== "checker") S.flag = want ? "yellow" : S.leaderLap===LAPS-1 ? "white" : "green";
        else if (!want && S.flag === "yellow") S.flag = "green";
        on.caution(want);
        on.flash(want ? "CAUTION" : "GREEN FLAG", want ? "yellow" : "green");
      }
      for (const e of entries) if (e.driver) { e.driver.yellow = S.caution ? CAUTION_PACE : 0; e.driver.last = S.leaderLap >= LAPS - 1; }
    }
    // Stop between the two yellow lines in any marked stall. A rollout
    // or throttle input cancels the job, and a stopped car can only get
    // one set of tyres until it leaves the box.
    const PIT=core.PIT;
    function service(car,input,dt) {
      const sd=core.ds(0,car.s);
      const i=Math.round((sd-PIT.boxS(0))/PIT.boxLen);
      const inStall=Math.abs(car.u-PIT.boxU)<2.6 && i>=0 && i<PIT.boxes &&
        Math.abs(sd-PIT.boxS(i))<PIT.boxLen*.5-car.spec.halfLen;
      if(!inStall) { car.pit=null; return input; }
      if(car.pit?.done)return input;
      if(Math.abs(car.speed)>.75 || Math.abs(car.latSpeed)>.45 || input.throttle>.05 ||
            car.gear===-1 || car.finished) {car.pit=null;return input;}
      if(!car.pit) car.pit={stall:i,seconds:4,done:false};
      car.pit.seconds-=dt;
      if(car.pit.seconds<=0) {
        for(const w of car.wheels){w.temp=65;w.wear=0;}
        car.pit.done=true;
        car.pit.seconds=0;
        if(car.isPlayer) on.flash("GO", "green");
      }
      return HOLD;
    }
    const pin = { steer: 0, throttle: 0, brake: 0, hold: false };
    function playerIn(e, input, dt) {
      if (!input) return HOLD;
      pin.steer = PH.assistSteer(e.car, input.steer || 0, dt);
      pin.throttle = clamp(input.throttle || 0, 0, 1);
      pin.brake = clamp(input.brake || 0, 0, 1);
      pin.hold = !!input.hold;
      return pin;
    }

    /* step(dt, input): one frame of the whole field. The physics substeps
       itself (<= 1/120 s); dt is clamped to 0.1 there. */
    S.step = function (dt, input) {
      if (!(dt > 0)) return;
      dt=Math.min(.1,dt);
      cars.length = inputs.length = 0;
      const O=S.officials;
      for (const e of entries) if(!e.gone) cars.push(e.car);
      if (S.phase === "grid") {
        S.t += dt;
        // a beat to settle, then one lamp every 0.8 s, hold, all out
        const t = S.t - 1.2;
        const lit = t < 0 ? 0 : Math.min(5, 1 + Math.floor(t / 0.8));
        if (lit !== S.lit) { S.lit = lit; on.lights(lit, false); }
        if (lit === 5 && t > 4 * 0.8 + S.holdT) { S.phase = "race"; S.raceT = 0; reaction(entries.find(e=>e.startSlot===0)||entries[0],.7); on.lights(0, true); }
        for (const e of entries) inputs.push(HOLD);                // on the grid: feet on the brake
        PH.stepAll(cars, inputs, dt);
        return;
      }
      if (S.phase === "race") {
        S.raceT += dt;
        if(O) O.tick(dt); else caution(dt);
        const sight = sightOf();
        for (const e of entries) {
          if(e.gone) continue;
          const demand=e.driver ? e.driver.drive(e.car,sight,dt) : playerIn(e,input,dt);
          if(O) inputs.push(O.limit(e,O.drive(e,demand,dt,input)||demand,dt));
          else inputs.push(e.car.u<core.DIMS.APRON_IN || e.car.pit ? service(e.car,demand,dt) : demand);
        }
        frameTime=dt;
        for (const e of entries) {laps0[e.i]=e.car.lap; e.prevS=e.car.lapS;}
        PH.stepAll(cars, inputs, dt);
        crossings.length=0;
        let first=null, second=null;
        for (const e of entries) {
          const c=e.car;
          timing(e);
          if (c.lap>laps0[e.i]) {
            e.crossing=S.raceT-(c.t-c.lapStartT);
            crossings.push(e);
          }
          if(c.fx.impact && c.fx.impact.mag>8) reaction(e,.4);
          if(!first || c.lapS>first.car.lapS) {second=first; first=e;}
          else if(!second || c.lapS>second.car.lapS)second=e;
        }
        // The winner owns the flag, regardless of array order or frame rate.
        if(crossings.length>1) crossings.sort((a,b)=>a.crossing-b.crossing);
        for(const e of crossings)onLap(e);
        if (S.finishOrder.length) S.leader=S.finishOrder[0];
        else if (first) {
          if (S.leader && S.leader!==first && S.raceT>2.5) { S.leadChanges++; reaction(first,.55); }
          S.leader=first;
          if (second && S.raceT>4 && first.car.lapS-second.car.lapS<4.9 && !S.caution) {
            S.excite=Math.max(S.excite,first.car.lap===LAPS-1 ? .92 : .5);
            S.duels+=dt; S.focusS=first.car.s;
          }
        }
        // everyone home (or the player home and 25 s passed): the board
        const done = entries.every((e) => e.finishT || e.out || e.gone);
        if (done || (S.me && S.me.finishT && S.raceT - S.me.finishT > 25) || (S.finishOrder.length && S.raceT - S.finishOrder[0].finishT > CALLED)) {
          S.phase = "done"; S.doneT = 0;
          for (const e of entries) cool(e);
          on.results(S.standings());
        }
        S.excite = Math.max(0, S.excite - dt * 0.3);
        return;
      }
      // after the flag the others cool down and the player drives on; idle
      // (practice on a parked field) only the player's car moves
      S.doneT += dt;
      const idle = S.phase === "idle";
      if (!idle) { if (O) O.tick(dt); else caution(dt); }                // (the trucks at a wreck do not stop with the race)
      const sight = idle ? cars : sightOf();
      for (const e of entries) {
        if (e.gone) continue;
        const own = O && O.drive(e, null, dt, input);
        if (own) inputs.push(own);
        else if (e.player && (!e.driver || idle)) inputs.push(playerIn(e, input, dt));
        else if (e.driver && !idle) inputs.push(e.driver.drive(e.car, sight, dt));
        else inputs.push(HOLD);
      }
      PH.stepAll(cars, inputs, dt);
      S.excite = Math.max(0, S.excite - dt * 0.3);
    };
    /* the field comes to a stop where it is (the player got out and walked
       away): no more driving, brakes on */
    S.park = function () {
      for (const e of entries) { if (!e.player) e.driver = null; }
      S.phase = "idle";
    };

    S.setPlayer(slot0);
    return S;
  }

  const api = { create, NAMES, NUMBERS, ordinal };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    const CBZ = root.CBZ = root.CBZ || {};
    CBZ.race = CBZ.race || {};
    CBZ.race.session = api;
  }
})(typeof window !== "undefined" ? window : null);
