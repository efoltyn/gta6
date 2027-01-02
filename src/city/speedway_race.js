/* ============================================================
   city/speedway_race.js — RACING AT THE BULLRING, in the world.

   OWNER: "I didn't mean a game inside the game. I still want it to be the
   character. The controls should be from the game."

   So there is no race page over a frozen city any more. Ten stock cars stand
   on the Bullring's grid (city/island_speedway.js is the place). Each one is
   a real Gang City vehicle (CBZ.cityRegisterVehicle): you walk up to any of
   them as yourself and get in with the game's own F (a tap on touch), and it
   drives with the game's own pedals and wheel (W/S/A/D, SPACE, the touch
   GAS/BRAKE pedals and LEFT/RIGHT or tilt, the pad), the game's own chase
   camera and [V] seat view, the game's own speedometer (mph) and exit. What
   is the race's is only what a race needs:
     - the chassis: city/vehicles.js hands the step to car._raceHelm, which
       runs the whole field on the racing model (race_physics: tyres, loads,
       downforce, drafting, the banking, car-to-car contact) with the other
       nine cars driven by race_ai;
     - the rules: race_session.js, the SAME grid → lights → laps → flag loop
       games/race.html runs (one racing game, two places to run it).

   THE LOOP A PLAYER SEES. Sit in a car that is on the grid: the five lamps
   light over the start line and the field goes on green. Five laps. What
   it pays, what it counts for and who is out there is city/race_season.js:
   two heats and a final a day. Between them bring the car round to the line
   and stop, and they line up again; after the final
   drive on as long as you like. Get out (F) anywhere and walk away. Get out
   mid-race and the others cool down and stop. The field is back on the grid
   the next time you come up the tunnel (it is re-laid while you cannot see
   the track: underground, or outside the stadium).

   ON FOOT ON THE BANKING. Get out mid-race and you are standing on the
   racing surface while nine cars come round at racing speed: each one is a
   moving solid (city/carstrike.js, through vehicles.js's one runOver), so
   it hits you or anybody else out there exactly as a city car would. The
   drivers see a person on the track as a stopped car (race_session
   hazards): they lift, brake and steer round him, and the caution comes
   out until the track is clear.

   THE RACER STARTS IN HIS CAR. The racer origin stands you on the grid and
   asks seatOnGrid(): the moment the field exists you are in No. 17, on the
   grid, and the lights come on.

   THE PEOPLE WHO BELONG HERE. Pit crews at the boxes and marshals at their
   posts behind the wall are posted while the field is built (the street's
   spawners are closed out of the bowl: island_speedway.js).

   Phone: the ten cars are built when you are inside FIELD_R of the bowl
   (quality "low" on touch: 512 px liveries, the far LOD past 65 m) and given
   back past DROP_R. Nothing is stepped while the field is parked.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  const RACE = CBZ.race || {};
  if (!RACE.session || !RACE.physics || !RACE.car || !RACE.core || !RACE.ai || !CBZ.raceHud) return;
  const RC = RACE.core, D = RC.DIMS;

  const FIELD = 10, LAPS = 5, HOME_SLOT = 5, HOME_NUMBER = 17;
  const FIELD_R = 700;             // build the cars inside this distance of the bowl
  const DROP_R = 2800;             // give them back past this (and not in one of them)
  const OUT_OF_SIGHT_R = 250;      // outside the stands you cannot see the track
  const PARK_AFTER = 25;           // s of cool-down with nobody racing before the field stops
  const REDLINE = 9500, SEASON = () => CBZ.raceSeason || null;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const SW = () => CBZ.speedway;

  const F = {
    built: false, ses: null, cars: [], fx: null, root: null,
    told: false,             // his crew has said what the money is good for
    lineT: 0,                // s he has stood before the line with another one to come
    wantSeat: 0,             // s left to put the player in his car on the grid (the racer origin)
    staff: [],               // the pit crews and the marshals (posted rigs)
    hz: [], hzT: 0,          // people on the racing surface, as {s, u} for the drivers
    onGrid: false,           // every car is in its grid box and nothing has moved
    live: false,             // the field is being stepped with nobody at the wheel
    stepped: -1, frame: 0, poseT: 0, pylonT: 0,
  };

  /* the start-light tone (880 Hz a lamp, 1320 Hz the green), on the game's one audio context */
  function beep(go) {
    const ac = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null;
    if (!ac || ac.state !== "running") return;
    try {
      const o = ac.createOscillator(), gn = ac.createGain(), t = ac.currentTime;
      o.type = "sine"; o.frequency.value = go ? 1320 : 880;
      gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + (go ? 0.6 : 0.25));
      o.connect(gn); gn.connect(CBZ.audioSfxBus()); o.start(t); o.stop(t + 0.7);
    } catch (e) {}
  }

  // ---- the car as the world sees it (city coords) ----------------------------------
  function makeView() {
    return { pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, wheels: null, damage: null,
      fx: { backfire: 0, sparks: 0, smoke: 0, impact: null, impactSeq: 0 }, _imp: {},
      vel: { x: 0, z: 0 }, speed: 0, latSpeed: 0, steer: 0, rpm: 0, gear: 1 };
  }
  function toView(c, v) {
    const sw = SW();
    v.pos.x = sw.VX - c.pos.x; v.pos.y = c.pos.y; v.pos.z = sw.VZ - c.pos.z;
    v.yaw = sw.yawToCity(c.yaw); v.pitch = c.pitch; v.roll = c.roll;
    v.wheels = c.wheels; v.damage = c.damage;
    v.vel.x = -c.vel.x; v.vel.z = -c.vel.z;
    v.speed = c.speed; v.latSpeed = c.latSpeed; v.steer = c.steer; v.rpm = c.rpm; v.gear = c.gear;
    const f = c.fx, o = v.fx;
    o.backfire = f.backfire; o.sparks = f.sparks; o.smoke = f.smoke; o.impactSeq = f.impactSeq;
    if (f.impact) {
      const im = v._imp;
      im.x = sw.VX - f.impact.x; im.y = f.impact.y; im.z = sw.VZ - f.impact.z;
      im.nx = -f.impact.nx; im.nz = -f.impact.nz; im.mag = f.impact.mag; im.part = f.impact.part;
      o.impact = im;
    } else o.impact = null;
    return v;
  }
  /* pose one car (visual + the city record it IS) from its physics car */
  function pose(fc, dt, cockpit) {
    const c = fc.e.car, v = toView(c, fc.view);
    fc.visual.update(v, dt, CBZ.camera, cockpit);
    const r = fc.rec;
    r.heading = v.yaw; r.v = c.speed; r.vx = v.vel.x; r.vz = v.vel.z;
    r._yawRate = c.yawRate;
    r._slipAngle = Math.abs(c.speed) > 2 ? Math.atan2(c.latSpeed, Math.abs(c.speed)) : 0;
    r._steerInput = c.steer; r._steerAngle = c.wheels[0].steer;
    r._gear = c.gear; r._rev = clamp(c.rpm / REDLINE, 0, 1);
    r._drift = Math.abs(c.latSpeed);
  }
  function poseAll(dt) {
    const fp = !!(CBZ.carFpActive && CBZ.carFpActive());
    const P = CBZ.player;
    for (const fc of F.cars) pose(fc, dt, fp && P && P._vehicle === fc.rec);
    if (F.fx) F.fx.update(dt, CBZ.camera, (CBZ.renderer && CBZ.renderer.domElement.clientHeight) || window.innerHeight);
  }

  // ---- the driver's seat: the one door is the window on the left ------------------------
  function cabinInfo() {
    const RD = RACE.car.DIMS, E = RD.eye;
    const seat = { id: "driver", row: 0, col: "L", side: 1, x: RD.seatX, z: E.z - 0.1, cushionY: 0.3, w: 0.5, bench: false, isDriver: true,
      eye: { x: E.x, y: E.y, z: E.z }, roofY: RD.height - 0.05, doors: ["FL"] };
    return {
      dressed: true, baseY: 0.85, peakY: RD.height - 0.85, cx: E.z, w: 1.8,
      beltY: 0.85, roofY: RD.height, floorY: 0.12, zRear: -0.95, zFront: 0.75, rows: 1, kind: "stock1",
      cushionY: 0.3, seatX: RD.seatX, seatZ: E.z - 0.1, wheel: { x: RD.seatX, y: 0.79, z: 0.12, r: 0.17, rake: 0.36 },
      eye: { x: E.x, y: E.y, z: E.z }, doorX: RD.width / 2, windowTopY: RD.height - 0.1,
      seatLayout: { kind: "stock1", rows: 1, seats: [seat], doors: [{ id: "FL", side: 1, row: 0, z0: -0.8, z1: 0.35 }] },
    };
  }

  // ---- build / drop (time-sliced: 1 car per frame so joining near speedway never stalls 58 ms) ---
  function buildFieldStep() {
    const sw = SW(), root = sw.stadium.root;
    if (!F._buildSes) {
      F.root = root;
      F.ses = RACE.session.create({
        field: FIELD, laps: LAPS, playerSlot: HOME_SLOT, playerNumber: HOME_NUMBER, coolPlayer: false,
        on: {
          lights(n, green) {
            const st = sw.stadium; if (st.venue) st.venue.setLights(n, green);
            CBZ.raceHud.lights(n, green);
            if (n || green) beep(green);
          },
          flash: say,
          finish(e, place) {
            const pay = SEASON() ? SEASON().flag(place) : 0;
            CBZ.raceHud.finish({ place, time: e.finishT, rows: rows(F.ses), note: pay ? "+$" + pay.toLocaleString("en-US") : "" });
            if (pay && place && !F.told && CBZ.phoneNotify && CBZ.game.cityOrigin === "racer" && (g.cash || 0) >= 1200) { F.told = true; setTimeout(function () { try { CBZ.phoneNotify({ app: "messages", from: "Dale", text: "That's a car, that money. Go and see the dealer. You can't take number 17 home.", priority: 2 }); } catch (e) {} }, 14000); }
          },
        },
      });
      F.ses.on.results = function (order) { if (F.ses.me && F.ses.me.finishT) CBZ.raceHud.finish({ rows: rows(F.ses) }); if (SEASON()) SEASON().results(order); };
      F.ses.setPlayer(-1);
      F.ses.layGrid();
      F.fx = RACE.car.createFx(THREE, root, { quality: sw.QUALITY });
      F._buildLiv = RACE.car.liveries(FIELD);
      F._buildI = 0;
      F._buildSes = true;
      return;
    }
    const entries = F.ses.entries;
    if (F._buildI < entries.length) {
      const RD = RACE.car.DIMS, e = entries[F._buildI++];
      const visual = RACE.car.build(THREE, { number: e.number, livery: F._buildLiv[e.i], player: true, quality: sw.QUALITY, fx: F.fx });
      const grp = visual.group;
      grp.userData.raceCar = true;
      grp.userData.dynamic = true;
      grp.userData.cabinInfo = cabinInfo();
      if (CBZ.freeCanvasAfterUpload) {
        const seen = new Set();
        grp.traverse((o) => { const m = o.material, t = m && m.map; if (t && t.isCanvasTexture && !seen.has(t)) { seen.add(t); CBZ.freeCanvasAfterUpload(t); } });
      }
      root.add(grp);
      const view = makeView();
      toView(e.car, view);
      const rec = CBZ.cityRegisterVehicle(grp, {
        body: "coupe", style: "stockcar", persist: true, heading: view.yaw,
        model: { name: "No. " + e.number, value: 0, rarity: 0, body: "coupe" },
        dims: { width: RD.width, length: RD.bodyLength, height: RD.height, wheelbase: RD.wheelbase },
        color: parseInt(String(F._buildLiv[e.i].base || "#888888").replace("#", ""), 16) || 0x888888,
      });
      if (!rec) { visual.dispose(); return; }
      rec._raceCar = true; rec._raceEntry = e; rec.owned = true; rec.stolen = false;
      rec._raceHelm = helm;
      // the water, the tank and how far it goes, for the screen in it: the city's own of this very car (city/cardash.js)
      const read = () => (CBZ.carDash ? CBZ.carDash.read(rec) : null), motor = { water: 90 };
      Object.defineProperty(view, "motor", { get: () => { const G = read(); motor.water = G ? G.temp : 90; return motor; } });
      Object.defineProperty(view, "fuel", { get: () => { const T = CBZ.vehicleFuel && CBZ.vehicleFuel(rec); return T ? T.litres : 0; } });
      view.fuelLaps = () => { const G = read(); return G ? G.range / D.L : 9; };
      const fc = { e, visual, rec, view, paint: F._buildLiv[e.i].base }; faceOf(e.name);
      F.cars.push(fc);
      pose(fc, 0, false);
      return;
    }
    F._buildSes = false; F._buildLiv = null; F._buildI = 0;
    F.built = true; F.onGrid = true; F.live = false;
    postStaff();
  }
  function buildField() { while (!F.built) buildFieldStep(); }

  /* ---- THE PEOPLE WHO WORK HERE: a crew at the pit boxes, a marshal at each
     turn's post on the walkway behind the wall. Posted rigs (the one atom,
     CBZ.cityPostNpc): they are people, they react through the shared brain,
     and they go when the field is given back. */
  function postStaff() {
    dropStaff();
    if (!CBZ.cityPostNpc) return;
    const sw = SW(), PIT = RC.PIT, K = RACE.track && RACE.track.kit;
    const touch = sw.QUALITY === "low";
    const crew = touch ? 3 : 6, posts = touch ? [110, 500] : [110, 250, 380, 520, 650];
    const post = (cx, cz, y, yaw, job, outfit) => {
      const c = sw.toCity(cx, cz);
      let p = null;
      try { p = CBZ.cityPostNpc(c.x, c.z, { job, kind: "civilian", archetype: "worker", pin: true, face: sw.yawToCity(yaw), outfit, src: "speedway:staff" }); } catch (e) { p = null; }
      if (!p) return;
      p.pos.y = y;
      if (CBZ.citySetAttending) CBZ.citySetAttending(p, "working the races", "The Bullring");
      F.staff.push(p);
    };
    // the crews: one a box, the boxes nearest the middle of pit road first
    for (let k = 0; k < crew; k++) {
      const b = Math.min(PIT.boxes - 1, ((PIT.boxes / 2) | 0) + (k % 2 ? -1 : 1) * ((k + 1) >> 1));
      // behind the pit wall beside the team's war wagon, facing the stall over the wall
      const s = PIT.boxS(b) + 2.6, f = RC.frame(s), u = PIT.wallU + 0.95;
      post(f.x + f.nx * u, f.z + f.nz * u, Math.max(0, RC.surfaceY(s, u)) + 0.06, Math.atan2(-f.nx, -f.nz), "pit crew", [0xd4202b, 0xf2b705, 0x1b4fd8][k % 3]);
    }
    // the marshals: on the walkway behind the wall, facing the track
    if (K) for (const s0 of posts) {
      const sec = K.standSection(RC, s0, {}), f = RC.frame(s0), u = D.WALL_U + D.WALL_T + 0.7;
      post(f.x + f.nx * u, f.z + f.nz * u, sec.wallTop, Math.atan2(-f.nx, -f.nz), "track marshal", 0xf26a1b);
    }
  }
  function dropStaff() {
    for (const p of F.staff) if (p && !p.dead && CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(p); } catch (e) {} }
    F.staff.length = 0;
  }
  function dropField() {
    for (const fc of F.cars) {
      const i = CBZ.cityCars ? CBZ.cityCars.indexOf(fc.rec) : -1;
      if (i >= 0) CBZ.cityCars.splice(i, 1);
      fc.rec.dead = true; fc.rec._raceHelm = null;
      fc.visual.dispose();
    }
    if (F.fx) { F.fx.dispose(); F.fx = null; }
    dropStaff();
    F.cars = []; F.board = null; F.ses = null; F.built = false; F.onGrid = false; F.live = false;
    CBZ.raceHud.stop();
  }
  const byRec = (rec) => { for (const fc of F.cars) if (fc.rec === rec) return fc; return null; };

  /* the car stands where the world says it does (a shove, a respawn): the
     physics car is re-made there before anybody drives it */
  function syncFromRecord(fc) {
    const c = fc.e.car, sw = SW();
    const cx = sw.VX - fc.rec.pos.x, cz = sw.VZ - fc.rec.pos.z;
    if (Math.hypot(cx - c.pos.x, cz - c.pos.z) < 0.4) return;
    F.ses.placeCar(fc.e, cx, cz, (fc.rec.heading || 0) - Math.PI);
    F.onGrid = false;
  }
  function atGridBox(e) {
    const sl = RC.GRID.slot(e.startSlot ?? e.i), f = RC.frame(sl.s);
    return Math.hypot(e.car.pos.x - (f.x + f.nx * sl.u), e.car.pos.z - (f.z + f.nz * sl.u)) < 1.5;
  }

  // ---- stepping ------------------------------------------------------------------------
  const HIN = { steer: 0, throttle: 0, brake: 0, hold: false };
  let skidLast = [];
  function stepField(dt, input) {
    hazards(dt);
    F.ses.step(Math.min(dt, 0.1), input);
    F.stepped = F.frame;
    marks();
  }

  /* WHO IS ON THE RACING SURFACE: you on foot, anybody else (alive or not),
     as {s, u} in the circuit's frame. The drivers treat each one as a stopped
     car; any one of them brings out the caution. Sampled 10 times a second. */
  const _fr = {};
  function hazards(dt) {
    F.hzT -= dt;
    if (F.hzT > 0) return;
    F.hzT = 0.1;
    const H = F.hz; H.length = 0;
    const sw = SW(), P = CBZ.player;
    const onTrack = (x, z) => {
      if (!CBZ.speedwayFrame || !CBZ.speedwayFrame(x, z, _fr)) return false;
      return _fr.u > D.APRON_IN + 1 && _fr.u < D.WALL_U;
    };
    if (P && P.pos && !P.driving && onTrack(P.pos.x, P.pos.z)) H.push({ s: _fr.s, u: _fr.u, who: "player" });
    const L = CBZ.cityPeds;
    if (L) for (let i = 0; i < L.length && H.length < 12; i++) {
      const p = L[i];
      if (!p || !p.pos || p.inCar || p.culled) continue;
      if (sw.distance(p.pos.x, p.pos.z) > 200) continue;
      if (onTrack(p.pos.x, p.pos.z)) H.push({ s: _fr.s, u: _fr.u, who: p });
    }
    F.ses.hazards = H;
  }

  /* THE CARS ARE SOLID TO PEOPLE. Every field car that is moving goes through
     vehicles.js's one runOver (the car's real shape, carstrike.js) against
     you and everybody near it; the momentum a body takes off it comes back
     off the racing car's own velocity. The car you drive already does this
     in vehicles.js's helm seam. */
  function strikes(dt, mine) {
    if (!CBZ.cityCarRunOver) return;
    const P = CBZ.player;
    for (const fc of F.cars) {
      const c = fc.e.car, r = fc.rec;
      if (r === mine) continue;
      if (r.playerHitCD > 0) r.playerHitCD = Math.max(0, r.playerHitCD - dt);
      const v = Math.abs(c.speed);
      if (v < 3) continue;
      // cheap gate: only cars with somebody who could be near them
      if (P && P.pos && Math.hypot(r.pos.x - P.pos.x, r.pos.z - P.pos.z) > 160) continue;
      const v0 = r.v;
      CBZ.cityCarRunOver(r, v);
      if (r.v !== v0 && Math.abs(v0) > 0.1) {
        const k = Math.max(0, Math.min(1, r.v / v0));
        c.vel.x *= k; c.vel.z *= k;
      }
    }
  }
  /* rubber on the concrete: the driven (rear) wheels lay it past the tyres' peak */
  function marks() {
    const tr = SW().stadium.track;
    if (!tr || !tr.skid || F.ses.phase === "idle") return;
    for (const fc of F.cars) {
      const c = fc.e.car, w = c.wheels, sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
      for (let k = 2; k < 4; k++) {
        const key = fc.e.i * 4 + k, wl = w[k];
        if (!wl || wl.slip < 0.45 || Math.abs(c.speed) < 4) { skidLast[key] = null; continue; }
        const side = k === 2 ? 0.86 : -0.86;
        const x = c.pos.x + cy * side - sy * 1.4, z = c.pos.z - sy * side - cy * 1.4;
        const lm = skidLast[key];
        if (lm && Math.hypot(x - lm.x, z - lm.z) < 0.7) continue;
        tr.skid(x, c.pos.y + 0.02, z, c.yaw, 0.3, clamp((wl.slip - 0.45) * 2, 0.15, 1));
        skidLast[key] = { x, z };
      }
    }
  }

  /* THE HELM. city/vehicles.js's order-11 loop calls this with the game's own
     pedals and wheel for the car the player sits in. Returns {speed} when it
     owned the frame. */
  function helm(car, throttle, steer, handbrake, dt) {
    if (!F.built || !F.ses) return null;
    const fc = byRec(car);
    if (!fc) return null;
    const S = F.ses, e = fc.e;
    if (S.me !== e) {                                   // just sat down in this car
      syncFromRecord(fc);
      S.setPlayer(e.i);
      if (F.onGrid && S.phase === "idle" && atGridBox(e)) {
        const R = SEASON(), kind = R ? R.may() : "race";
        if (kind === "out") R.words("That's Keane's car now.", "Out you get. I'm sorry.");
        else { if (R) R.deal(S); show(kind); S.begin(); F.onGrid = false; pose(fc, 0, false); behind(fc); if (R) R.go(kind); }
      }
    }
    HIN.steer = clamp(steer, -1, 1);
    HIN.throttle = throttle > 0 ? throttle : 0;
    HIN.brake = Math.max(throttle < 0 ? -throttle : 0, handbrake ? 1 : 0);
    HIN.hold = !!handbrake && !(throttle < 0);          // SPACE holds the car; only the brake pedal backs it up
    stepField(dt, HIN);
    const c = e.car;
    // off the racing surface (pit lane, the infield) the buildings are solid to it too
    if (c.u < D.APRON_IN - 1 && CBZ.cityCollideVehicle) {
      poseAll(dt);
      const x0 = car.pos.x, z0 = car.pos.z;
      const moved = CBZ.cityCollideVehicle(car);
      if (moved > 0.001) {
        const dx = car.pos.x - x0, dz = car.pos.z - z0, m = Math.hypot(dx, dz);
        c.pos.x -= dx; c.pos.z -= dz;                                   // city → circuit (half a turn)
        const nx = -dx / m, nz = -dz / m, vIn = c.vel.x * nx + c.vel.z * nz;
        if (vIn < 0) { c.vel.x -= nx * vIn * 1.2; c.vel.z -= nz * vIn * 1.2; }
      }
    } else poseAll(dt);
    strikes(dt, car);
    // the engine you hear is the car's own rev and gear
    if (CBZ.carAudio) {
      const w = c.wheels, sl = Math.max(w[0].slip, w[1].slip, w[2].slip, w[3].slip);
      CBZ.carAudio.update(0.06 + clamp(c.rpm / REDLINE, 0, 1) * 0.9, c.throttle, sl, "muscle", c._shiftT > 0.05);
    }
    return { speed: Math.hypot(c.vel.x, c.vel.z) };
  }

  /* the player got out (or was taken out): a race in progress winds down */
  function playerLeft() {
    const S = F.ses;
    const R = SEASON();
    if (S.phase === "grid") { S.layGrid(); F.onGrid = true; F.live = false; if (R) R.drop(); }
    else if (S.phase === "race") { if (R) R.results(S.standings()); S.abandon(); F.live = true; }
    else if (S.phase === "done") F.live = true;
    S.setPlayer(-1);
    CBZ.raceHud.stop();
    poseAll(0);
  }

  /* THE CAMERA STANDS BEHIND HER, down the track, the field and the lamps ahead. The boom only swings behind a car that
     moves (vehicles.js chaseYaw, over 3 m/s), and he is put into this one from the side: he looked square at the wall
     until he drove, through all five lamps. */
  function behind(fc) { if (fc && CBZ.cam) { CBZ.cam.yaw = (fc.rec.heading || 0) + Math.PI; CBZ.cam.pitch = 0.17; } }
  // a race is about to start or on, with him in it: nothing is laid over it (systems/controls.js asks; nobody had
  // answered since the race moved out of its own page)
  CBZ.raceLive = function () { const S = F.ses, P = CBZ.player; return F.wantSeat > 0 || !!(S && P && P.driving && P._vehicle && P._vehicle._raceCar && (F.onGrid || CBZ.raceHud.on() || S.phase === "grid" || S.phase === "race")); };

  /* AND AGAIN. He has brought her round and stands before the line: the others are in
     their boxes when the light comes back. (They could only line up while nobody saw it:
     down the tunnel on foot and back, for every race.) */
  function again() {
    F.lineT = -6;
    const lay = function () {
      const S = F.ses, R = SEASON(); if (!S || !S.me || S.phase !== "done") return;
      if (R) R.deal(S); show("race"); S.begin(); F.onGrid = false;
      for (const fc of F.cars) { fc.visual.reset(); if (fc.rec._fuelCap != null) fc.rec._fuel = fc.rec._fuelCap; }
      poseAll(0); behind(byRec(CBZ.player && CBZ.player._vehicle)); if (R) R.go("race");
    };
    if (CBZ.cityCurtain) CBZ.cityCurtain(lay); else lay();
  }
  function atLine(c) { const s = RC.ds(0, c.s); return s > -80 && s < 8 && Math.abs(c.u) < D.HALF_W + 1 && Math.abs(c.speed) < 2.5; }

  // ---- the frame ------------------------------------------------------------------------
  CBZ.onUpdate(0.02, function () { F.frame++; });
  CBZ.onUpdate(11.3, function (dt) {
    if (!g || g.mode !== "city") return;
    const sw = SW(), P = CBZ.player;
    if (!sw || !P || !P.pos) return;
    // the field is built while the bowl can be seen (core/sight.js, from the
    // eye), not 700 m from the body: from the stands' far side or the air the
    // ten cars used to appear on the track
    const SG = CBZ.sight ? CBZ.sight() : null;
    const dist = Math.min(sw.distance(P.pos.x, P.pos.z), SG ? sw.distance(SG.x, SG.z) : Infinity);
    const noSim = !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim());
    if (!noSim && SEASON()) SEASON().tick(dt, F);
    const fieldR = Math.max(FIELD_R, SG ? SG.reach + 420 : 0);
    const inRace = !!(P.driving && P._vehicle && P._vehicle._raceCar);
    if (!F.built) {
      if (dist < fieldR && sw.ready()) {
        if (F.root && sw.stadium.root !== F.root) { F._buildSes = false; F._buildLiv = null; F._buildI = 0; F.cars.length = 0; }
        buildFieldStep();
      }
      return;
    }
    if (sw.stadium.root !== F.root || (dist > Math.max(DROP_R, fieldR + 600) && !inRace)) { dropField(); return; }
    const S = F.ses;
    const carsVis = inRace || (sw.stadium.shown && (dist < 380 || !!SG && SG.y > 12 && dist < SG.reach));      // (from the air one looks over the stands)
    for (const fc of F.cars) { if (fc.visual.group.visible !== carsVis) fc.visual.group.visible = carsVis; }
    if (S.me && !inRace) playerLeft();
    // THE RACER'S START: in his car on the grid, not beside it
    if (F.wantSeat > 0) {
      F.wantSeat -= dt;
      if (inRace) F.wantSeat = 0;
      else if (P && !P.dead && !P.driving && CBZ.cityEnterVehicle) {
        const fc = F.cars.find((c) => c.e.i === HOME_SLOT);
        if (fc && fc.rec && !fc.rec.dead) {
          let ok = false;
          try { ok = CBZ.cityEnterVehicle(fc.rec, { instant: true }) !== false; } catch (e) { ok = false; }
          if (ok && P.driving) F.wantSeat = 0;
        }
      }
    }
    if (inRace && S.me && S.phase === "done" && SEASON() && SEASON().more()) { if (F.lineT < 0 || atLine(S.me.car)) F.lineT += dt; else F.lineT = 0; if (F.lineT > 0.5) again(); }
    if (!inRace && F.live && !noSim) {
      stepField(dt, null);
      poseAll(dt);
      strikes(dt, null);
      if (S.phase === "done" && S.doneT > PARK_AFTER) S.park();
      if (S.phase === "idle") {
        let moving = false;
        for (const fc of F.cars) if (Math.abs(fc.e.car.speed) > 0.2) { moving = true; break; }
        if (!moving) F.live = false;
      }
    } else if (!inRace && F.stepped !== F.frame && sw.stadium.shown) {
      F.poseT -= dt;                                   // parked: a slow refresh keeps the near/far LOD right
      if (F.poseT <= 0) { F.poseT = 0.3; poseAll(0); }
    }
    // back on the grid while nobody can see the track: in the tunnel, or outside the stands
    if (!inRace && !F.onGrid) {
      const hidden = P.pos.y < -1.2 || dist > OUT_OF_SIGHT_R;
      if (hidden) {
        S.layGrid(); F.onGrid = true; F.live = false;
        for (const fc of F.cars) {
          fc.visual.reset();
          if (fc.rec._fuelCap != null) fc.rec._fuel = fc.rec._fuelCap;   // the crews fill them between races
        }
        poseAll(0);
      }
    }
    // the stadium's own boards: the scoring pylon and the crowd
    if (S.phase === "race" || S.phase === "grid" || F.board?.phase!==S.phase) {
      F.pylonT -= dt;
      if (F.pylonT <= 0 || F.board?.phase!==S.phase) {
        F.pylonT = 0.5;
        const st = S.standings(), ven = sw.stadium.venue;
        if (ven && ven.setPylon) ven.setPylon(st.map((e) => e.number));
        F.board=S.board(st);
      }
    }
    shown(dt, inRace);
  });

  /* what the venue's lights, flags and crowd read (island_speedway.js) */
  CBZ.speedwayRaceState = function () {
    const S = F.ses;
    if (!S) return null;
    return { active:S.phase==="race" || S.phase==="grid", phase: S.phase, excite: Math.max(0.05, S.excite || 0), flag: S.flag, leader: S.leader ? S.leader.number : 0, board:F.board, trigger:S.trigger, focusS:S.focusS };
  };
  /* for tools and tests: the field, the session and the helm */
  CBZ.speedwayRaceAudit = function () {
    const S = F.ses;
    return {
      built: F.built, onGrid: F.onGrid, live: F.live, phase: S ? S.phase : null, laps: LAPS,
      flag: S ? S.flag : null, caution: S ? !!S.caution : false, hazards: F.hz.length, staff: F.staff.length,
      me: S && S.me ? S.me.number : null, place: S && S.me ? S.me.place : null,
      leaderChanges:S?.leadChanges, board:F.board,
      cars: F.cars.map((fc) => ({ number: fc.e.number, x: +fc.rec.pos.x.toFixed(2), z: +fc.rec.pos.z.toFixed(2), mph: CBZ.speedMph ? Math.round(CBZ.speedMph(fc.rec.v)) : null })),
    };
  };
  /* the racer origin (city/origins.js): put him in his car on the grid as
     soon as the field exists (it is built when he is near the bowl) */
  function seatOnGrid() { F.wantSeat = 30; return true; }
  CBZ.speedwayRace = { F, helm, buildField, dropField, seatOnGrid, strikes, hazards, HOME_SLOT, LAPS };

  // ---- what the race shows (ui/race_hud.js) --------------------------------------------
  /* his rivals, as the title's own editor writes a person down (entities/player.js): build, skin, hair, its colour,
     beard, eyes, their shape, nose, frame; and how old */
  const LOOKS = {
    Harlan: [0, 1, 0, 5, 2, 4, 0, 1, 0, 47], Okafor: [0, 10, 1, 0, 3, 0, 0, 2, 0, 34], Brandt: [0, 1, 2, 4, 1, 4, 1, 0, 0, 31],
    Castillo: [0, 6, 0, 0, 4, 0, 0, 1, 0, 29], Kessler: [0, 0, 0, 2, 0, 5, 2, 1, 0, 38], Lindqvist: [0, 0, 9, 4, 0, 4, 1, 0, 0, 33],
    Marchetti: [0, 4, 3, 0, 1, 1, 0, 2, 0, 41], Pryce: [0, 2, 0, 6, 5, 4, 2, 1, 0, 61], Tanaka: [0, 3, 2, 0, 0, 0, 2, 0, 0, 27],
    Doyle: [0, 0, 3, 3, 5, 3, 0, 1, 0, 36], Keane: [0, 1, 1, 2, 1, 2, 0, 1, 0, 30],
  };
  function faceOf(name) {
    const a = LOOKS[name], look = a && CBZ.playerLookOptions && CBZ.playerLookOptions(a.slice(0, 9)), cat = CBZ.cityOutfitCatalog && CBZ.cityOutfitCatalog();
    return look ? CBZ.raceHud.face(Object.assign(look, { playerLook: a.slice(0, 9), age: a[9], outfit: cat && cat.racer }), "bullring:" + name) : null;
  }
  const say = (text, kind) => { if (kind === "yellow" || kind === "green") CBZ.raceHud.say(text, kind === "yellow" ? "warn" : "green"); };
  let rowsT = 0;
  function show(kind) {
    const sw = SW(), S = F.ses, o = RC.outline(0, 6), pts = [], R = SEASON() && SEASON().state(), c = sw.toCity(RC.frame(0).x, RC.frame(0).z);
    for (let i = 0; i < o.length; i += 2) { const p = sw.toCity(o[i], o[i + 1]); pts.push([p.x, p.z]); }
    CBZ.raceHud.start({
      id: "bullring", title: "Bullring · " + (kind === "practice" ? "Practice" : R && R.heat < 2 ? "Heat " + (R.heat + 1) : "Final"), laps: LAPS, me: S.me.i,
      track: { pts, closed: true, start: [c.x, c.z] },
      racers: F.cars.map((fc) => ({ key: fc.e.i, label: fc.e.name, num: fc.e.number, color: fc.paint,
        face: fc.e.player ? CBZ.raceHud.face({ ped: CBZ.city.playerActor, rig: CBZ.playerChar }) : faceOf(fc.e.name) })),
    });
  }
  // the order at the flag: the winner's time, then how far behind; a car still out there has nothing yet
  function rows(S) {
    return S.board().rows.map((r) => ({ key: r.slot, place: r.place, label: r.name, you: r.slot === (S.me && S.me.i), best: r.best || 0,
      time: !r.finish ? "" : r.place === 1 ? r.finish : r.gap }));
  }
  function gap(S, e) {
    if (!e) return null;
    const laps = Math.floor(Math.abs(e.car.lapS - S.me.car.lapS) / D.L);
    return laps ? laps + (laps > 1 ? " laps" : " lap") : S.interval(S.me, e);
  }
  const AT = {};
  function shown(dt, inRace) {
    const HUD = CBZ.raceHud, S = F.ses;
    if (HUD.on() !== "bullring") return;
    if (!inRace || !S || !S.me || S.phase === "idle") return HUD.stop();
    const order = S.standings(), me = S.me, car = me.car, tyre = car.wheels[1];
    for (const fc of F.cars) {
      const a = AT[fc.e.i] || (AT[fc.e.i] = {});
      a.x = fc.rec.pos.x; a.z = fc.rec.pos.z; a.heading = Math.PI / 2 - fc.view.yaw; a.place = fc.e.place;
    }
    const pit = car.pit && !car.pit.done;
    HUD.update({ time: me.finishT || S.raceT, lap: car.lap + 1, place: me.place, last: car.lastLap, best: car.bestLap,
      ahead: gap(S, order[me.place - 2]), behind: gap(S, order[me.place]), racers: AT,
      note: pit ? "Tires " + car.pit.seconds.toFixed(1) : car.trackCut ? "Lap does not count" : S.caution ? "Caution" : tyre.temp > 108 ? "Right front " + Math.round(tyre.temp) + "°C" : car.draft > 0.35 && car.speed > 20 ? "Draft" : "",
      tone: car.trackCut || tyre.temp > 108 ? "bad" : S.caution ? "warn" : "" });
    if (me.finishT && S.phase === "race" && (rowsT -= dt) <= 0) { rowsT = 0.5; HUD.finish({ rows: rows(S) }); }
  }
})();
