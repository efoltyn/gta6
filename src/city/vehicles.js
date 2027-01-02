/* ============================================================
   city/vehicles.js — REAL traffic + the cars you steal, drive, garage
   and sell.

   Ambient cars have a MODEL (real $ value) and a DRIVER on the same
   aggression spectrum as the peds. The traffic AI does proper road work:
     • lane discipline + car-FOLLOWING (no rear-ending the car ahead)
     • TURNING at intersections (picks a through/turn route)
     • full STOP at red lights (creep, then go on green)
     • AGGRESSIVE drivers speed, tailgate, run yellows/reds, shove
   Running a red near a cop is a VIOLATION → a traffic STOP: calm drivers
   pull over and take the ticket; aggressive ones FLEE (self-wanted → a
   pursuit). High-aggression peds can CARJACK an ambient car and rampage.

   Player driving owns the transform (physics.js bails when driving):
   WASD, follow-cam, run people over, crash, and drive a STOLEN car into
   the chop shop to cash it out (value scales with how rare the car is).

   BRAKE LIGHTS: every car's rear lamps flare when its driver is on the
   brake (slowing for a red / a queue / a ped, or held stopped). WHY: a
   street where you can SEE everyone obeying the rules is what makes
   blasting through it feel like breaking them — and a wall of brake
   lights ahead reads as "traffic" from a block away. Cost: TWO extra
   shared materials for the whole fleet (a bright clone per distinct
   tail material), swapped by pointer only when a car's braking state
   actually changes. No new meshes, so the model audit stays intact.

   HOLE-PROOFING: cars are the most-looked-at prop in a driving game — a
   visible gap reads as broken art (USER-FILMED BUG: "weird holes"). Every
   visual is passed through sealSeams (thin panels get epsilon-overlap;
   deck slabs riding a sloped hull get skirted DOWN into the body) plus
   ONE dark interior-shell box reusing a material the car already draws
   (merges into an existing batch bucket → zero extra draw calls), so a
   residual crack shows cabin-dark interior/floor pan, never daylight.
   crumpleCar clamps panel offsets so deformation can't tear the hull
   away from the merged static grille/bumpers/glass.

   DRIVING JUICE (PLAYER car only — AI traffic keeps just its brake
   lights): the getaway IS the show. A synthesized ENGINE VOICE
   (systems/audio.js CBZ.carAudio) revs with speed+throttle through
   fake gear steps; the [SPACE] handbrake breaks the rear loose for
   slides with a tyre screech; hard slip lays real RUBBER (one
   80-segment ring-buffer mesh = ONE draw call, oldest overwritten)
   and boils white smoke off the rear wheels. WHY: a corner you can
   hear taken flat and then read in skid marks afterwards is showing
   off — the game's whole point — without one extra HUD pixel.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const mat = CBZ.mat;
  const cmat = CBZ.cmat || mat;
  const boxGeo = CBZ.boxGeom || function (w, h, d) { return new THREE.BoxGeometry(w, h, d); };
  const g = CBZ.game;

  // SHINY material API (world/carfx.js → CBZ.vehicleMat), with a flat-lambert
  // fallback for headless/gallery. Routes the BOX-RIG fallback car's surfaces
  // through the same reflective env-mapped materials the detailed visual uses,
  // so the gallery / no-visual path also reads as polished, not toy-matte.
  function vmat(role, color, opts) {
    return (CBZ.vehicleMat) ? CBZ.vehicleMat(role, color, opts)
                            : cmat(color == null ? 0x888888 : color, opts);
  }

  /* ============================================================
     THE SPEEDOMETER IS ONE CONVERSION — CBZ.speedRead(v)

     OWNER (2026-08-15): "the normal cars in gang city show km/h on the
     speedometer not mph."

     He is reading a number that is too big for the label, and there were THREE
     different answers to "how fast is this car" in the repo, none of them the
     world's own:

       city/carcluster.js   v x 2.4    labelled MPH   (the instrument cluster)
       city/hud.js          v x 3      labelled MPH   (the fallback readout)
       city/roadrules.js    v x 2.4    posted limits compared in mph

     hud.js's own comment admits its 3 is a guess ("rough mph"), and 3 against
     2.4 is a 25% disagreement between two numbers that have appeared in the
     same corner of the same screen — which is the "TWO SPEEDS SHOWN IN BOTTOM
     RIGHT" the owner already complained about once, still there in the
     arithmetic after being fixed in the layout.

     AND 2.4 IS NOT RIGHT EITHER. A world unit in this game is a METRE — a man
     is 1.82 units tall, the prison is 248 x 244 units and is described as
     hectares — and `car.v` is units per second, because `pos.x += vx * dt` is
     the only integration there is. So the conversions are not a taste knob and
     never were:

         1 unit/s  =  2.23694 mph  =  3.6 km/h

     2.4 overstates every speed by 7.3%, which is exactly the flavour of wrong
     that makes a speedometer read like the other unit. It is derived here now,
     once, from the two definitions, and the three consumers ask instead of
     each typing their own. `CAR_SPEED_UNIT` picks the label ("mph" | "kmh")
     and BOTH branches come off the same metres-per-second, so the two can
     never disagree about how fast the car is — only about what to call it.

     SPEED_UNIT_V2=false restores the historical 2.4/3.0 pair at every site. */
  const MPS_PER_UNIT = 1;                 // a world unit is a metre
  const MPH_PER_MPS = 2.2369362920544;    // exact: 3600 / 1609.344
  const KMH_PER_MPS = 3.6;                // exact
  if (CBZ.CONFIG.SPEED_UNIT_V2 == null) CBZ.CONFIG.SPEED_UNIT_V2 = true;
  if (CBZ.CONFIG.CAR_SPEED_UNIT == null) CBZ.CONFIG.CAR_SPEED_UNIT = "mph";
  CBZ.speedMph = function (v) {
    const s = Math.abs(v || 0) * MPS_PER_UNIT;
    return CBZ.CONFIG.SPEED_UNIT_V2 === false ? s * 2.4 : s * MPH_PER_MPS;
  };
  // {n, unit, mph} — n/unit are what to DRAW, mph is the comparable number a
  // posted limit is expressed in, so a caller never converts a limit twice.
  CBZ.speedRead = function (v) {
    const mph = CBZ.speedMph(v);
    if (CBZ.CONFIG.CAR_SPEED_UNIT === "kmh") {
      const s = Math.abs(v || 0) * MPS_PER_UNIT;
      const kmh = CBZ.CONFIG.SPEED_UNIT_V2 === false ? mph * 1.609344 : s * KMH_PER_MPS;
      return { n: Math.max(0, Math.round(kmh)), unit: "KM/H", mph: mph };
    }
    return { n: Math.max(0, Math.round(mph)), unit: "MPH", mph: mph };
  };
  // a posted limit is authored in mph; this is how it is DRAWN
  CBZ.speedLimitRead = function (mphLimit) {
    if (!(mphLimit > 0)) return 0;
    return CBZ.CONFIG.CAR_SPEED_UNIT === "kmh"
      ? Math.round(mphLimit * 1.609344 / 5) * 5 : Math.round(mphLimit);
  };

  // CRASH SEVERITY THRESHOLDS — re-grounded in real-world crash data (NHTSA/IIHS).
  // The sim's speed unit ≈ 2.4 mph (sedan top ≈ 35u ≈ 80 mph; cruise 7-12u ≈ 20-30
  // mph), so the bands below map onto the real damage ladder:
  //   • < 5 mph  (≈ 2u)   : fender-bender — scratches/dents/bumper scuff only.
  //   • 10-15 mph(≈ 4-6u) : minor body damage, fully drivable.
  //   • 20-30 mph(≈ 8-13u): real body/frame damage — a "hard" crash.
  //   • 35-40+mph(≈ 14-17u): severe → total-loss territory — "catastrophic".
  // The OLD carHard:8 fired a "real crash" at ~13 mph closing AND mass-inflated
  // severity pushed slow bumps over it, so a parking-lot tap gutted the engine and
  // could reach a fireball. Bars raised so low-speed contact stays cosmetic and a
  // car survives many bumps before it's a wreck.
  const CP = CBZ.crashPhys;               // city/crashphys.js: what a crash does and what damage does to driving
  const CRASH = CBZ.cityCrashTune = {
    carHard: 14, carCatastrophic: 30,     // police and people read these: closing speed between two like cars
    pedLethal: 14,
    // Speedway loaners + race-grid cars are race-prepped, not disposable.
    // Crashes still crumple/smoke/disable them; bullets and blasts stay full force.
    raceCrashDamageMul: 0.72, raceForceFire: 44,
  };

  // ---- MARINE (boat) HANDLING — NO-DECOY FIX -------------------------------
  // playercars.js's FEEL table already tags style "boat" with `marine:true`,
  // but nothing downstream ever branched on it: a player who cycled into the
  // boat visual was still driving ordinary road physics wearing a hull mesh.
  // This is the minimal real branch: (a) a boat drifting over open water
  // skips the building/seawall wall-resolver + clampToCity — a hull nosing
  // out of the harbor toward the sea shouldn't crunch on the same knee-wall
  // collider that stops a pedestrian at the quay; (b) it rides at a fixed
  // near-water Y instead of the flat car y=0 (this engine has no terrain-
  // following suspension at all — every car sits at y=0 — so "float" here
  // just means "don't sit at the car height"); (c) slower/wider turning, tuned
  // in carDynamics below. No buoyancy sim — the bar is "reads like a boat,
  // not a car", not physical accuracy. WATER_Y is a shade above swim.js's
  // SURF_Y (-0.38, a half-submerged SWIMMER's chest height) since a boat
  // rides ON the surface, not in it.
  const WATER_Y = -0.12;
  // true iff this car's CURRENT handling class is the boat one — checks the
  // live playercars.js feel hook first (style-cycler can change it mid-drive)
  // and falls back to the model's own body so a freshly-entered boat (before
  // cityPromotePlayerCar has run) still reads as marine.
  function isMarineCar(car) {
    if (!car) return false;
    const feel = car._playerCarFeel;
    if (feel) return !!feel.marine;
    return !!(car.model && car.model.body === "boat");
  }
  /* DOES A BOAT LIE IN WATER? Two dozen of them are moored round a city and were asked it in every step by whoever solves
     contacts here, and by whoever does it at sea (world/sea_craft.js): a tenth of a millisecond, for boats that lay
     where they had lain. Asked again when one has moved at all, and twice a second (the water itself comes and goes). */
  function hullAfloat(c) {
    if (!CBZ.cityWaterAt || !c.pos) return false;
    const x = c.pos.x, z = c.pos.z, t = CBZ._matrixOwnStamp || 0;
    if (t > 0 && c._wetX === x && c._wetZ === z && t >= c._wetT && t - c._wetT < 30) return c._wet;
    c._wetX = x; c._wetZ = z; c._wetT = t; return (c._wet = !!CBZ.cityWaterAt(x, z));
  }
  CBZ.hullAfloat = hullAfloat;
  // feature-detected: swim.js exposes "is this point open water" (used for the
  // player's own swim state); reuse it here instead of re-deriving shorelines.
  function overWater(x, z) { return !!(CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)); }

  // ==========================================================================
  //  VEHICLES STAND ON THE GROUND  (CBZ.CONFIG.VEHICLE_TERRAIN, default ON)
  // ==========================================================================
  // OWNER, verbatim: "IT'S NOT LIKE DRIVING ON HILLS, IT'S LIKE DRIVING ON
  // WATER." He was describing arithmetic, not a feeling: EVERY car in this file
  // wrote `group.position.set(pos.x, 0, pos.z)` — a literal zero — at seven
  // separate sites, and the file's own comment admitted it ("this engine has no
  // terrain-following suspension — every car sits at y=0"). Measured against
  // the rendered country plate that is a mean 11.0 m and a max 22.9 m of green
  // ground passing through the bodywork.
  //
  // `seatCar` REPLACES those seven `position.set(x, 0, z)` calls — it is not a
  // parallel bookkeeping layer, it is the line the caller already wrote. One
  // call now buys ride height, terrain pitch and terrain roll.
  //
  // PROBE COUNT IS THE WHOLE PERFORMANCE STORY. CBZ.floorAt costs ~0.35 µs once
  // continent.js's TERRAIN_PHYSICS_MATCH grid is live (it was 6.03 µs against
  // the analytic field — 17x worse, and at that price this feature could not
  // ship). A NEAR car takes 4 probes (a wheel at each corner: height is their
  // mean, pitch and roll fall out of the differences); a FAR car takes 1 and
  // keeps its attitude flat, because nobody can see the attitude of a car they
  // cannot see. ~150 cars, mostly far: ≈ 300 probes/frame ≈ 0.1 ms/s.
  if (CBZ.CONFIG && CBZ.CONFIG.VEHICLE_TERRAIN == null) CBZ.CONFIG.VEHICLE_TERRAIN = true;
  const TERRAIN_ON = function () {
    return (!CBZ.CONFIG || CBZ.CONFIG.VEHICLE_TERRAIN !== false) && !!CBZ.floorAt;
  };
  // How hard the body is allowed to follow the ground. A real suspension is a
  // low-pass filter, not a rigid follower: without this a 40 m plate triangle
  // edge reads as a step, and cars twitch on it.
  // (ride height is not eased any more: it is the support, see terrainSeat)
  const TERRAIN_ATT_EASE = 6;      // 1/s on pitch/roll
  const TERRAIN_MAX_TILT = 0.8;    // rad (46 deg): past this no road car is still on its wheels; the support lifts the low end clear
  /* `fromY` IS WHAT LETS A CAR DRIVE ONTO STEEL. Passed, this consults
     CBZ.mpGroundAt — the SAME query the player's feet make (physics.js's
     groundAt calls it right after its static-platform loop) — so a car and a
     body agree about what the floor is on a trailer ramp, a boat deck, a lift,
     or anything any future rig declares. It is militaryvehicles.js's floorY,
     verbatim in shape, because that file already solved "even a tank can drive
     into the back" and a second answer would be a second answer.
     OMITTED, this is byte-identical to the terrain-only line it replaces, which
     is what keeps CBZ.cityCarGroundY's two-argument contract intact for every
     external caller and what keeps the cost off the ~240 probes a frame the
     ambient fleet makes. Only the car somebody is STEERING passes it: an AI
     lane-follower is never going to be driven up a ramp, and paying six rig
     tests per corner per car per frame so it could would be the quiet cost this
     repo keeps finding in itself.
     fromY also gates it honestly — mpGroundAt only offers support within
     STEP_UP of where you already are, so a car cannot levitate onto a deck it
     never touched. It has to come at the ramp from the bottom.

     …EXCEPT FROM ITS OWN CARGO FLOOR, WHICH IS THE ONE DECK THAT TRAVELS WITH
     THE CAR ASKING. `self` is what closes that, and it is not a hypothetical:
     a freight body's hold is a moving-platform rig anchored to its own group,
     so the deck is ALWAYS exactly deckTop() above the car, and "within STEP_UP
     of where you already are" is therefore permanently true for any hold
     shallower than 0.45 m. MEASURED on a live van (deck 0.26): the two REAR
     terrain corners sit inside the cargo box — the box runs to −0.47·len and
     the corners are sampled at ±0.45·len — and each came back 0.259 m high, so
     a van somebody was DRIVING was being held up by the floor of its own load
     space and settled ~0.13 m off the road, tail high. The semi measured 0.000
     on all four corners and always will: its deck is 0.95, which STEP_UP
     cannot reach from the ground, so it can never bootstrap. This was a
     van-only fault and it is the only body the flag ships shallow enough.
     The test is done in the ASKING CAR'S OWN FRAME, not by height, because
     height cannot tell the two cases apart: driving a van up a semi's ramp,
     the support is at the van's own feet (local y ≈ 0, well under its 0.26
     deck) and is taken; its own floor is at local y = deckTop and is refused.
     `self` omitted → byte-identical to the two-argument contract above. */
  const _ownLo = {};
  function ownCargoFloor(car, x, y, z) {
    const h = car && car.hold;
    if (!h || h.inert || !h.localOf) return false;
    const l = h.localOf(x, y, z, _ownLo);
    return !!l && l.y > h.deckTop() - 0.06;
  }
  function groundY(x, z, fromY, self) {
    if (!TERRAIN_ON()) return 0;
    const y = +CBZ.floorAt(x, z);
    let b = Number.isFinite(y) ? y : 0;
    // Mainland floorAt() is the broad land plane (0), while the asphalt the
    // player sees is a thin 4.0/6.5 cm render stack. Seat the local-y=0 tyre
    // bottoms on world.js's canonical rendered support instead. This stays in
    // the existing suspension query—no second transform writer, no cosmetic
    // wheel offset, and ramps/moving decks below can still raise the result.
    const A = CBZ.city && CBZ.city.arena;
    if (g.mode === "city" && (!CBZ.CONFIG || CBZ.CONFIG.CITY_STREET_REALISM_V1 !== false) && A && A.vehicleSurfaceY && A.vehicleSurfaceY !== A.groundHeightAt && !(CBZ.floorAt && CBZ.floorAt._solid)) {
      const surface = +A.vehicleSurfaceY(x, z);
      if (Number.isFinite(surface)) b = Math.max(b, surface);
    }
    // AN AI CAR ON A FLYOVER RIDES THE DECK. A road record with `elevated`
    // (the metro's arterial bridging a freeway) is a deck at r.y over a road
    // that keeps running underneath, so it cannot be a plain floor height —
    // and lane cars never ask the layered query below (fromY is the driven
    // car's alone). The car knows which record it is on; that is the answer.
    // (CBZ.roadDeckY is the one deck profile: flat r.y, linear r.ramp ends.)
    if (self && !self.player && self.road && self.road.elevated && CBZ.roadDeckY) {
      const dy = CBZ.roadDeckY(self.road, x, z);
      if (dy > b) b = dy;
    } else if (self && !self.player && CBZ.roadDeckUnder) {                 // (left standing on a bridge, or driven there without a road of its own)
      const dy = CBZ.roadDeckUnder(x, z, self._from != null ? self._from : self._terrY || 0);
      if (dy > b) b = dy;
    }
    if (fromY != null && self && (self.player || self._indoorCar) && CBZ.groundAt) {
      try {
        const py = CBZ.groundAt(x, z, fromY);
        if (Number.isFinite(py) && py > b && !ownCargoFloor(self, x, py, z)) b = py;
      } catch (e) {}
    }
    if (fromY != null && CBZ.mpGroundAt) {
      try {
        const t = CBZ.mpGroundAt(x, z, fromY, b);
        if (t > b && isFinite(t) && !ownCargoFloor(self, x, t, z)) b = t;
      } catch (e) {}
    }
    return b;
  }
  CBZ.cityCarGroundY = groundY;
  /* A CAR STANDS ON ITS WHEELS, AND THE GROUND IS SOLID UNDER EACH ONE.
     Owner: "driving up the mountain or the volcano, the car sinks into and
     overlaps the ground." Three faults, all here:
       1. the ride height was an EXPONENTIAL CHASE of the wheels' mean height
          (9 /s). Climbing at v up a slope s the ground rises v*s per second
          and a chase lags it by v*s/9: 20 m/s up a 1-in-2 volcano flank ran
          the car 1.1 m INTO the hill, and the same lag floated it 1.1 m over
          the slope coming down;
       2. the probes were at 45% of the car's length and width, not under
          the wheels, and nothing at all looked under the floor pan or the
          bumpers, so a crest went through the belly and a dip's far bank
          through the nose;
       3. the attitude was clamped at 0.55 rad (31 deg): any steeper flank,
          and the volcano is mostly steeper, buried the uphill end.
     Now: each wheel samples the ground under its own contact patch (the
     wheelbase and track), the floor pan and both bumpers are sampled too,
     and the ride height is the LOWEST height at which nothing of the car is
     below the ground on the attitude it actually has this frame. It is
     never under that (no chase upward: a tyre cannot be inside a hill); it
     drops toward it under gravity, so a car follows a descent and leaves the
     road over a crest it takes too fast. The attitude still eases (the
     springs), and the lift is computed on the eased attitude, so the easing
     can never put a wheel under ground either. The slope's gradient is kept
     (car._terrGX/_terrGZ) for the drive step's gravity along the hill. */
  const BELLY_CLEAR = 0.17;        // m, tyre contact to floor pan (a saloon's ~15-20 cm)
  const BUMPER_CLEAR = 0.24;       // m, tyre contact to the bumpers' lower edge
  /* THE FALL IS OVER: the body goes down onto its springs, and past what they can take it
     costs what a fall of that height costs (crashphys.js fall): wheels, tyres, the sump, the
     backs of the people in it. It cost the motor a little and nobody anything: off a ledge of
     eight metres at a hundred and on. (Vehicles fall at 19.2: h is what counts, so v is taken back to 9.81.) */
  const FALL_K = Math.sqrt(9.81 / 19.2), _drop = { dv: 0, v0x: 0, v0z: 0 };
  // (`ride`: share of it that counts, for a jump that was meant: off a ramp it comes down along its own flight, on all four)
  function touchDown(car, v, ride) {
    if (car._susp && CBZ.carDyn) CBZ.carDyn.suspKick(car._susp, -Math.min(v, 16) * LAND_HEAVE);
    if (v < 3) return;
    if (car.player) { if (CBZ.shake) CBZ.shake(Math.min(1.2, v * 0.05)); if (CBZ.carAudio && CBZ.carAudio.land) CBZ.carAudio.land(v); }
    const soft = CBZ.ground && CBZ.ground.under ? !/asphalt|setts/.test(CBZ.ground.under(car).on) : false, r = v * FALL_K * (soft ? 0.88 : 1) * (ride || 1);
    if (r <= CP.DROP || car.dead || car._husk || car._raceCar || !car.group || (car._playerCarFeel && car._playerCarFeel.marine)) return;
    let hurt = false; const two = onTwoWheels(car);
    if (!two) CP.partsOf(car).flats = car._flats | 0;
    if (!two) CP.fall(car._parts, r, (car._terrPitch || 0) * 2.5, function (k, i) { hurt = true; if (k === "flat") { car._flats |= 1 << i; emitTireSmoke(car, i & 1 ? -1 : 1); } });
    if (r > 6) damageEngine(car, (r - 6) * 2.4, false);
    if (hurt) {
      crashOf(car).jam = CP.drive(100, car._parts, 0, _hurtB).lock | car._parts.gone;
      if (CBZ.carFluids) CBZ.carFluids.add(car); if (car._flats) applyFlatVisual(car); if (CBZ.carDents) CBZ.carDents.show(car);
      if (r > 9 && CBZ.carHoodPose && CBZ.cityCarImpact) { const s = Math.sin(car.heading || 0), c = Math.cos(car.heading || 0), L = vehicleDims(car).length / 2; CBZ.cityCarImpact(car, { x: car.pos.x + s * L, y: (car._terrY || 0) + 0.3, z: car.pos.z + c * L }, { x: -s * 0.4, y: 0.9, z: -c * 0.4 }, Math.min(14, r)); }      // the nose has met the road
      crashBurst(car.pos.x, car.pos.z, r, r > 9, false, { x: 0, z: 0 });
    }
    if (!car.player) { crashOf(car).on = true; car._crash.hard = Math.max(car._crash.hard || 0, r); car.wreckT = Math.max(car.wreckT || 0, 0.4); }
    _drop.dv = r; _drop.v0x = car.vx || 0; _drop.v0z = car.vz || 0;
    peopleHit(car, _drop, "under", null, 0); if (car.player) hurtInside(car, _drop, "under", null, 0);
  }
  // Two centre-line contact patches. The side probes measure camber
  // for gravity only. Car-width support had a bike floating across a
  // traverse and body pitch was being applied about a world axis.
  function bikeSeat(car, dt) {
    const x = car.pos.x, z = car.pos.z, fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    const old = car._bikeHeight, from = old ?? car.pos.y;
    const fresh = old == null || !dt || car._seatX == null || Math.hypot(x - car._seatX,z - car._seatZ) > 14;
    const half = 0.71;
    const f = groundY(x + fx * half, z + fz * half, from, car);
    const b = groundY(x - fx * half, z - fz * half, from, car);
    const l = groundY(x + fz * .42, z - fx * .42, from, car);
    const r = groundY(x - fz * .42, z + fx * .42, from, car);
    const along = (f - b) / (2 * half), across = (l - r) / .84;
    car._terrGX = fx * along + fz * across; car._terrGZ = fz * along - fx * across;
    const slope = Math.max(-1.27,Math.min(1.27,-Math.atan(along)));
    const camber = Math.atan(across * Math.cos(slope));
    const center = groundY(x,z,from,car);
    const ground = Math.max((f+b)/2, center - .13);
    const airborne = !fresh && car._offGround;
    const vy0 = fresh ? 0 : car._terrVy || 0;
    const y = fresh ? ground : old + dt * (vy0 - 4.905 * dt);
    const vy = vy0 - 9.81 * dt;
    const rise = (car.vx || 0) * car._terrGX + (car.vz || 0) * car._terrGZ;
    const tangent = Math.max(-1.25,Math.min(1.25,-Math.atan2(vy, Math.max(3,Math.abs(car.v)))));
    const pitch0 = fresh ? slope : car._terrPitch;
    const off = y > ground + (airborne ? 0 : 0.035);
    // Accumulate only ballistic height. Suspension lift is for the wheels
    // visually clearing a change of grade, never an upward impulse.
    car._bikeHeight = Math.max(ground, y);
    const k = fresh ? 1 : 1 - Math.exp(-(off ? 3.2 : 27) * dt);
    car._terrPitch = pitch0 + ((off ? tangent : slope) - pitch0) * k;
    const bank = Math.max(-.30,Math.min(.30,camber * .44));
    car._terrRoll = fresh ? bank : (car._terrRoll || 0) + ((off ? 0 : bank) - (car._terrRoll || 0)) * (1 - Math.exp(-9*dt));
    car._seatX = x; car._seatZ = z;
    car._offGround = off;
    // Only the component into the landing face can hurt, even if the
    // bike and the landing both descend very fast. Rejoin the tangent
    // rather than turning a single step in the road into a launch ramp.
    car._terrVy = y > ground ? vy : Math.max(-48, Math.min(48, rise));
    const mismatch = Math.tan(car._terrPitch) + along;
    car._terrY = Math.max(y,ground + half * Math.abs(mismatch) * Math.cos(car._terrPitch));
    if (airborne && !off) {
      const normal = Math.max(0,rise-vy)/Math.hypot(1,along,across);
      const angle = Math.min(1, Math.abs(pitch0 - slope));
      const scale = car.model?.designStyle === "enduro" ? .70 : car.model?.designStyle === "rally" ? .79 : .96;
      const shock = normal * (scale + angle*.35);
      // touchDown converts the car solver's 19.2 gravity back to 9.81.
      car.pos.y = car._terrY;
      touchDown(car,shock/FALL_K);
    }
    return car._terrY;
  }
  function terrainSeat(car, near, dt) {
    if (!TERRAIN_ON()) { car._terrY = 0; car._terrPitch = 0; car._terrRoll = 0; return 0; }
    if (onTwoWheels(car)) {
      if (near && !car._airborne) return bikeSeat(car, dt);
      car._bikeHeight = null;
    }
    const h = +car.heading || 0;
    const fx = Math.sin(h), fz = Math.cos(h);
    const d = vehicleDims(car);
    const len = d && d.length ? d.length : 4.2;
    const half = Math.max(0.6, (d && d.wheelbase ? d.wheelbase : len * 0.6) * 0.5);   // axle to centre
    const halfW = Math.max(0.5, (d && d.width ? d.width : 1.9) * 0.42);                // contact patch to centre
    const halfL = Math.max(half + 0.2, len * 0.5);                                      // bumper to centre
    let gy, pitch = 0, roll = 0;
    let fL = 0, fR = 0, bL = 0, bR = 0, gC = -Infinity, gN = -Infinity, gT = -Infinity;
    // the DRIVEN car and indoor showroom/deck cars ask about floor slabs & moving decks
    const fromY = (car.player || car._indoorCar) ? (car._terrY != null ? car._terrY : (car.pos.y || 0)) : null;
    if (near) {
      // right vector = (fz, -fx) with this file's (sin,cos) forward convention
      const rx = fz, rz = -fx, px = car.pos.x, pz = car.pos.z, held = car._seatHeld;
      /* (one of the many in traffic asks under all seven points of him in every fourth picture; between them under his middle,
         and the slope he stands on is the one he had a metre ago) */
      if (held && car.ai && !car._offGround && !car._crash && dt > 0 && dt < 0.05 && ++held.n < 4 && Math.abs(held.h - h) < 0.03) {
        gC = groundY(px, pz, fromY, car); const m = gC + held.o, a = held.f * half, b = held.l * halfW;
        fL = m + a + b; fR = m + a - b; bL = m - a + b; bR = m - a - b; gN = gC + held.f * halfL; gT = gC - held.f * halfL;
      } else {
      fL = groundY(px + fx * half + rx * halfW, pz + fz * half + rz * halfW, fromY, car);
      fR = groundY(px + fx * half - rx * halfW, pz + fz * half - rz * halfW, fromY, car);
      bL = groundY(px - fx * half + rx * halfW, pz - fz * half + rz * halfW, fromY, car);
      bR = groundY(px - fx * half - rx * halfW, pz - fz * half - rz * halfW, fromY, car);
      gC = groundY(px, pz, fromY, car);
      gN = groundY(px + fx * halfL, pz + fz * halfL, fromY, car);
      gT = groundY(px - fx * halfL, pz - fz * halfL, fromY, car);
      if (car.ai && !car.player) { const H = held || (car._seatHeld = { n: 0, h: 0, o: 0, f: 0, l: 0 }); H.n = 0; H.h = h; H.f = ((fL + fR) - (bL + bR)) / (half * 4); H.l = ((fL + bL) - (fR + bR)) / (halfW * 4); H.o = (fL + fR + bL + bR) * 0.25 - gC; }
      }
      gy = (fL + fR + bL + bR) * 0.25;
      const tanF = ((fL + fR) - (bL + bR)) * 0.5 / (half * 2);     // rise per metre forward
      const tanL = ((fL + bL) - (fR + bR)) * 0.5 / (halfW * 2);    // rise per metre to the left (+r)
      car._terrGX = fx * tanF + rx * tanL; car._terrGZ = fz * tanF + rz * tanL;
      // nose-up is NEGATIVE rotation.x with this rig (see the airborne pitch,
      // which uses -vy), so climbing (front higher than back) pitches negative.
      pitch = -Math.atan(tanF);
      roll = Math.atan(tanL);
      if (pitch > TERRAIN_MAX_TILT) pitch = TERRAIN_MAX_TILT; else if (pitch < -TERRAIN_MAX_TILT) pitch = -TERRAIN_MAX_TILT;
      if (roll > TERRAIN_MAX_TILT) roll = TERRAIN_MAX_TILT; else if (roll < -TERRAIN_MAX_TILT) roll = -TERRAIN_MAX_TILT;
    } else {
      gy = groundY(car.pos.x, car.pos.z, fromY, car);
      car._terrGX = 0; car._terrGZ = 0;
    }
    // the springs: the attitude eases (a car that has never been seated
    // takes the ground's at once: no drop-in from y=0 when it spawns on a hill)
    // (in the air it points where it flies: its nose came down onto the ground under it and up the next hill with it)
    if (near && car._offGround && dt > 0) { pitch = Math.max(-0.4, Math.min(0.4, -Math.atan2(car._terrVy || 0, Math.max(6, Math.abs(car.v || 0))) * 0.8)); roll = car._terrRoll || 0; }
    const ka = dt > 0 ? 1 - Math.exp(-(car._offGround ? 2.4 : TERRAIN_ATT_EASE) * dt) : 1;
    car._terrPitch = car._terrPitch == null ? pitch : car._terrPitch + (pitch - car._terrPitch) * ka;
    car._terrRoll = car._terrRoll == null ? roll : car._terrRoll + (roll - car._terrRoll) * ka;
    // THE SUPPORT: the lowest ride height with every wheel, the floor pan and
    // both bumpers on or above the ground, on the attitude the car HAS
    let sup = gy;
    if (near) {
      const tp = Math.tan(car._terrPitch), tr = Math.tan(car._terrRoll);
      // a point at `along` (forward +) and `lat` (left +) sits at y - tp*along + tr*lat
      sup = Math.max(
        fL + tp * half - tr * halfW, fR + tp * half + tr * halfW,
        bL - tp * half - tr * halfW, bR - tp * half + tr * halfW,
        gC - BELLY_CLEAR,
        gN + tp * halfL - BUMPER_CLEAR, gT - tp * halfL - BUMPER_CLEAR);
    }
    // PUT SOMEWHERE ELSE (traffic taken from a hill to a valley, out of your sight) it stands on the ground there: it fell
    // the difference out of the sky, and a fall costs something now. (Nobody drives fourteen metres in a step)
    const px0 = car._seatX, pz0 = car._seatZ; car._seatX = car.pos.x; car._seatZ = car.pos.z;
    if (px0 != null && Math.abs(car.pos.x - px0) + Math.abs(car.pos.z - pz0) > 14) car._terrY = null;
    const prev = car._terrY;
    if (prev == null || !(dt > 0) || !Number.isFinite(prev)) { car._terrY = sup; car._terrVy = 0; car._offGround = false; return sup; }
    // off the ground it falls (the drive step's own gravity, CBZ.PHYS.G_VEHICLE);
    // on it, it rides the support at the support's own rate
    let vy = (car._terrVy || 0) - 19.2 * dt;
    let y = prev + vy * dt;
    // ...as fast as its own driving takes it up the slope under it, no faster. A kerb is fifteen
    // centimetres in ONE frame: read as a rate that was nine metres a second, and a car that put a
    // wheel on the pavement at a walking pace flew two metres high. A step is the springs' business.
    if (y <= sup) {
      const cv = Number.isFinite(car.vx) && Number.isFinite(car.vz) ? car.vx * (car._terrGX || 0) + car.vz * (car._terrGZ || 0) : (car.v || 0) * (fx * (car._terrGX || 0) + fz * (car._terrGZ || 0));
      // down again out of the air: onto its springs. And a kerb lifts the wheels at once, the body after them:
      // it stays where it was and the springs bring it up (the whole car went up thirteen centimetres in one frame)
      if (car._offGround && vy < -1.5 && near) touchDown(car, Math.max(0, cv - vy));          // (down a hill it meets the ground softly, against one hard)
      const step = sup - prev - Math.abs(cv) * dt * 1.15 - 0.012; if (step > 0.015 && near && !car._offGround && car._susp) car._susp.h = Math.max(-0.16, car._susp.h - step);
      vy = Math.max(-30, Math.min(30, (sup - prev) / dt, Math.max(0, cv) * 1.15 + 0.35)); y = sup; car._offGround = false;
    } else if (y > sup + 0.05) car._offGround = true;
    car._terrY = y; car._terrVy = vy;
    return y;
  }
  // THE call every ambient/AI/wreck site makes instead of writing a literal 0.
  //   seatCar(car, dt, extraY, near) — extraY is the site's own offset (a
  //   drowned wreck's -1.1, a boat's WATER_Y); `near` defaults to the car's own
  //   visibility, which every one of those sites already computed.
  // PARKED / ABANDONED hulls never enter the drive loop, so they kept the
  // literal y=0 they were spawned at — and a parked car sitting in the green at
  // the edge of a lot is EXACTLY the screenshot the owner sent. Seat them once,
  // and again only when something has moved them: a still car costs three float
  // compares a frame and no ground probe at all.
  function parkSeat(c) {
    if (c && c._yachtHoldCar) return;
    // a parked hull's body settles level on its springs (it may have been
    // abandoned mid-dive or mid-roll by whoever drove it last)
    if (c && c._susp && c.group) { bodyAttitude(c, 0, 0, 0, 0); c._susp = null; c._suspV = null; }
    if (!TERRAIN_ON() || !c || !c.group || !c.pos) return;
    if (c._parkX === c.pos.x && c._parkZ === c.pos.z && c._parkH === c.heading) return;
    c._parkX = c.pos.x; c._parkZ = c.pos.z; c._parkH = c.heading;
    c._from = c._terrY != null ? c._terrY : c.group.position.y || 0;      // (up on a bridge it stays up there)
    c._terrY = c._terrPitch = c._terrRoll = null;     // snap onto the hill, no drop-in
    seatCar(c, 0, 0, true); c._from = null;
  }
  /* DRAWN = its own meshes OR the instanced pools (city/carinstances.js).
     Everything that animates what you see (wheels, springs, brake lamps,
     the precise ground seat) asks this, not group.visible, or a pooled car
     would freeze its wheels and kill its brake lamps the moment it went
     into the pools. */
  function carDrawn(c) { return !!(c && c.group && (c.group.visible || c._proxy)); }
  CBZ.cityCarDrawn = carDrawn;
  // ...or in its far form while it has no body (src/frontier/far_forms.js): somebody may be looking at it all the same
  function carShown(c) { return carDrawn(c) || !!(CBZ.farForms && CBZ.farForms.has(c)); }
  function seatCar(c, dt, extraY, near) {
    const base = terrainSeat(c, near == null ? carDrawn(c) || c._farBody === true : !!near, dt || 0);
    let y = base + (extraY || 0);
    let px = c._terrPitch || 0, rz = c._terrRoll || 0;
    const C = c._crash;
    if (C && C.a) { y += C.y; rz += C.a; }                    // on its side, on its roof
    if (C && C.b) { px += C.b; y += Math.sin(Math.abs(C.b)) * C.half; }      // its tail thrown up (it stands on its other axle)
    c.group.position.set(c.pos.x, y, c.pos.z);
    // A BLOWN TIRE'S SAG. cityCarTireHit wrote rotation.x/z ONCE on an AI car
    // with the comment "the AI loop only writes rotation.y" — which stopped
    // being true the moment this function started writing a terrain attitude,
    // and the sag would have been erased on the very next frame. It composes
    // now, exactly the way the player car composes _pitch/_roll on top.
    if (c._flats || c._parts) { const L = flatLean(c); if (L) { px += L.pitch; rz += L.roll; } }
    if (c._bk === "motorcycle") c.group.rotation.set(px, c.heading, rz, "YXZ");
    else c.group.rotation.set(px, c.heading, rz);
    if (c.npcDriver && c.npcDriver.pos) c.npcDriver.pos.set(c.pos.x, y, c.pos.z);
    return base;
  }

  // ---- ROLLING WHEELS + A BODY ON SPRINGS, ON EVERY CAR YOU CAN SEE --------
  // Only the DRIVEN car ever spun its wheels; the ambient fleet slid along on
  // locked tyres. This turns them at the driven car's rate, steers the fronts
  // from the car's own yaw rate, and hangs the body on the same springs
  // (cardyn.suspStep), fed by the traffic car's real accelerations — so a
  // queue at a red light dips its noses as it stops and squats as it pulls
  // away, and a car rounding a corner leans out of it. Near cars only (70 m);
  // the wheel list is cached per visual (the [C] style-cycler rebuilds it).
  // `_wheelRolled` is a census flag for the ba preset.
  const AI_AX_MAX = 7, AI_AY_MAX = 7;   // m/s^2 clamps: a lane snap or a teleport is not a 3 g corner
  const AI_ATT_GAIN = 1.6;              // traffic brakes gently (2-3 m/s^2 -> ~0.6 deg real dive); x1.6 so the nod reads from the chase cam
  function wheelsOf(c, vis) {
    let list = c._wheelList;
    if (!list || c._wheelVis !== vis) {
      list = [];
      if (vis) {
        const tagged = vis.userData && vis.userData.playerWheels;
        if (tagged && tagged.length) list = tagged.slice();
        else vis.traverse(function (o) { if (o.userData && o.userData.playerWheel) list.push(o); });
      }
      c._wheelList = list; c._wheelVis = vis;
    }
    return list;
  }
  /* A WHEEL ROLLS ON THE ROAD: as far round as its own circle says for the way it went. (It was 1.6 radians
     a metre for all of them, half of what a 32 cm wheel does: every car slid on slow wheels.) At speed a
     spoke comes round further in one frame than the next one stands off it and the wheel seems to run
     backwards; it never turns further than the eye can follow forwards. */
  const _wheelBox = new THREE.Box3(), _wheelInv = new THREE.Matrix4(), _wheelLocal = new THREE.Matrix4();
  function wheelTurn(vis, list, way, dt) {
    let r = vis.userData._wheelR;
    if (!r) {
      const w = list[0], params = w.geometry && w.geometry.parameters;
      // An axis-aligned box fitted in world space gets wider at diagonals.
      // Use the tyre builder's radius directly on procedural wheels.
      r = params && params.radiusTop;
      if (!(r > 0)) {
        // Imported wheels can contain several nested meshes. Change basis
        // before fitting a box, once, so the starting heading never matters.
        w.updateWorldMatrix(true, true);
        _wheelInv.copy(w.matrixWorld).invert();
        w.traverse(function (o) {
          const q = o.isMesh && o.geometry;
          if (!q || !q.attributes.position) return;
          if (!q.boundingBox) q.computeBoundingBox();
          _wheelLocal.multiplyMatrices(_wheelInv, o.matrixWorld);
          _wheelBox.copy(q.boundingBox).applyMatrix4(_wheelLocal);
          const hi = _wheelBox.max, lo = _wheelBox.min;
          r = Math.max(r || 0, (hi.x - lo.x) / 2, (hi.y - lo.y) / 2, (hi.z - lo.z) / 2);
        });
        r *= vis.scale.x;
      }
      vis.userData._wheelR = r = r > 0.1 && r < 1.5 ? r : 0.33;
    }
    // +X spin sends the tread at the road toward -Z. The nose is +Z.
    // Keep the anti-strobe limit at 0.42 rad per frame at 30 Hz, and the
    // same angular speed at higher refresh rates. One long frame stays safe.
    const cap = dt > 0 ? Math.min(0.42, 12.6 * dt) : 0.42;
    return Math.max(-cap, Math.min(cap, way / r));
  }
  CBZ.carWheelTurn = wheelTurn;
  function rollWheels(c, dt) {
    if (!carDrawn(c) || !dt) { c._wheelRolled = false; return; }
    const cam = CBZ.camera.position;
    const dx = c.pos.x - cam.x, dz = c.pos.z - cam.z;
    // (from here on nobody poses it: level on its springs, not as it happened to lean: that was how it drove on to the fog)
    if (dx * dx + dz * dz > 70 * 70) { c._wheelRolled = false; c._suspV = null; if (c._pens) liftWheels(c); if (c._susp) { bodyAttitude(c, 0, 0, 0, 0); c._susp = null; } return; }
    const vis = (c.group.userData && c.group.userData.carVisual) || null;
    const list = wheelsOf(c, vis);
    if (!list.length) { c._wheelRolled = false; return; }
    const a = wheelTurn(vis, list, c.v * dt, dt);
    for (let i = 0; i < list.length; i++) list[i].rotation.x += a;
    if (CBZ.carWheelSteer) CBZ.carWheelSteer(c, list, dt, vis);   // front axle yaws with the arc (carwheels.js)
    c._wheelRolled = Math.abs(c.v) > 0.05;
    // ---- attitude from the car's real accelerations ----
    const CD = CBZ.carDyn;
    if (!CD) return;
    const v = c.v || 0;
    let dh = c.heading - (c._suspH == null ? c.heading : c._suspH);
    while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2;
    const yr = c._suspV == null ? 0 : dh / dt;
    const ax = c._suspV == null ? 0 : Math.max(-AI_AX_MAX, Math.min(AI_AX_MAX, (v - c._suspV) / dt));
    const ay = Math.max(-AI_AY_MAX, Math.min(AI_AY_MAX, v * yr));
    c._suspV = v; c._suspH = c.heading;
    const P = c._suspP || (c._suspP = CD.params(carDynamics(c), bodyKind(c), {}));
    const sp = c._susp || (c._susp = CD.newSusp());
    CD.suspStep(sp, ax * AI_ATT_GAIN, ay * AI_ATT_GAIN, P, dt);
    // road-wheel angle that produces this yaw rate on this wheelbase
    const steer = Math.abs(v) > 0.5 ? Math.max(-0.5, Math.min(0.5, Math.atan(P.L * yr / v))) : (c._aiSteer || 0);
    c._aiSteer = (c._aiSteer || 0) + (steer - (c._aiSteer || 0)) * Math.min(1, dt * 8);
    // its ruts, where there is anything to press: a street is one look at what it stands on
    if (CBZ.ground) { const G = c._ground, qx = G ? c.pos.x - G.x : 9, qz = G ? c.pos.z - G.z : 9; if (qx * qx + qz * qz > 9) CBZ.ground.pace(c); }
    if (dx * dx + dz * dz < 3600 && axles(c)) { const vx = Math.sin(c.heading) * v, vz = Math.cos(c.heading) * v; treads(c, 0, vx, vz, c._aiSteer, 2); if (Math.abs(v) > 5) throwUp(c, 0, vx, vz, dt); }
    else if (c._pens) liftWheels(c);
    bodyAttitude(c, sp.p, sp.r, sp.h, c._aiSteer);
  }
  /* THE SAME, FOR A CAR NOBODY DRIVES ANY MORE (thrown, slewing, coming to rest). It used to lie on
     its springs as stiff as a board from the blow on: only a rolling car was posed, and a hit one
     stands on its brake. Its pace is the car's real one along itself (it may be going backwards),
     each wheel turns only if nothing holds it, and it leans by what the road does to its tyres. */
  const _slK = { a: 12, y: 9 };
  function slideBody(c, dt, lock, ay) {
    if (!carDrawn(c) || !(dt > 0)) { c._wheelRolled = false; return; }
    const cam = CBZ.camera.position, dx = c.pos.x - cam.x, dz = c.pos.z - cam.z;
    if (dx * dx + dz * dz > 70 * 70) { rollWheels(c, dt); return; }
    const vis = (c.group.userData && c.group.userData.carVisual) || null, list = wheelsOf(c, vis), CD = CBZ.carDyn; if (!list.length || !CD) { c._wheelRolled = false; return; }
    const f = (c.vx || 0) * Math.sin(c.heading) + (c.vz || 0) * Math.cos(c.heading), a = wheelTurn(vis, list, f * dt, dt);
    for (let i = 0; i < list.length; i++) { const w = list[i], o = w.userData._so, x = w.position.x - (o ? o.x : 0), z = w.position.z - (o ? o.z : 0); if (!(lock >> ((x > 0 ? 0 : 1) + (z > 0 ? 0 : 2)) & 1)) w.rotation.x += a; }
    const ax = c._suspV == null ? 0 : Math.max(-_slK.a, Math.min(_slK.a, (f - c._suspV) / dt));
    // what drags under a folded nose: a few sparks and grit as long as it still goes
    if (c._crash && c._crash.front > 0.3 && !c._crash.b && Math.abs(f) + Math.abs(c.vx || 0) > 1.6 && (c._grT = (c._grT || 0) - dt) <= 0 && CBZ.crashBurst) { c._grT = 0.07; const L = (vehicleDims(c).length || 4.6) / 2 - c._crash.front - 0.1, w = carHash(c.pos.x * 9, c.pos.z * 9, 71) - 0.5; CBZ.crashBurst.scrape(c.pos.x + Math.sin(c.heading) * L + Math.cos(c.heading) * w, c.pos.z + Math.cos(c.heading) * L - Math.sin(c.heading) * w, c.group.position.y - 0.42, 6, (c.vx || 0) * 0.6, (c.vz || 0) * 0.6); }
    slideMarks(c, lock, f, (c.vx || 0) * Math.cos(c.heading) - (c.vz || 0) * Math.sin(c.heading));
    c._suspV = f; c._suspH = c.heading;
    const P = c._suspP || (c._suspP = CD.params(carDynamics(c), bodyKind(c), {})), sp = c._susp || (c._susp = CD.newSusp());
    CD.suspStep(sp, ax, Math.max(-_slK.y, Math.min(_slK.y, ay || 0)), P, dt);
    bodyAttitude(c, sp.p, sp.r, sp.h, c._aiSteer || 0);
    c._wheelRolled = lock !== 15 && Math.abs(f) > 0.05;
  }
  /* bodyAttitude(car, pitch, roll, heave, steer) — THE ONE WRITER of body
     attitude. The whole car group keeps the TERRAIN's pitch/roll (so all four
     tyres follow the hill); this tilts only the body visual on top of it and
     then moves each wheel by exactly the inverse, so the tyres stay on the
     road while the body dives, squats and rolls above them — which is what a
     suspension IS. Front wheels also turn by the road-wheel angle. Pure
     position/rotation writes on existing objects; no allocation.
     Skipped for visuals that aren't a sprung road body: aircraft/boat props,
     or a visual whose root carries its own authored tilt. A motorbike keeps
     rotation.z for its rider lean (playercars' leanRider). */
  function bodyAttitude(c, pitch, roll, heave, steer) {
    const vis = c.group && c.group.userData && c.group.userData.carVisual;
    if (!vis) return;
    const ud = vis.userData;
    if (ud.mainRotor || ud.boatProp) return;
    if (ud._suspY0 == null) {
      ud._suspY0 = vis.position.y;
      ud._suspOk = Math.abs(vis.rotation.x) < 1e-4 && Math.abs(vis.rotation.z) < 1e-4 && Math.abs(vis.rotation.y) < 1e-4;
    }
    if (!ud._suspOk) return;
    const lean = !!ud.leanRider;
    if (lean) roll = 0;
    vis.rotation.x = pitch;
    if (!lean) vis.rotation.z = roll;
    vis.position.y = ud._suspY0 + heave;
    const cp = Math.cos(pitch), spn = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const list = wheelsOf(c, vis);
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (w.parent !== vis) continue;
      const o = w.userData._so || (w.userData._so = { x: 0, y: 0, z: 0 });
      // the wheel's authored spot in the car's frame (flat-tyre drop included)
      const rx = w.position.x - o.x, ry = w.position.y - o.y, rz = w.position.z - o.z;
      // inverse of the body transform: q = Rz(-roll) Rx(-pitch) (rest - heave)
      const uy = ry - heave;
      const wy = uy * cp + rz * spn, wz = -uy * spn + rz * cp;
      const qx = rx * cr + wy * sr, qy = -rx * sr + wy * cr;
      o.x = qx - rx; o.y = qy - ry; o.z = wz - rz;
      w.position.set(qx, qy, wz);
      // steer the fronts (procedural wheels only: their Euler is spin-x on a
      // z-laid cylinder, and YXZ order puts the steer outermost; with y=0 the
      // reorder is the identical rotation, so the first write is seamless)
      if (rz > 0.05 && w.userData.playerWheel) {
        if (w.rotation.order !== "YXZ") w.rotation.order = "YXZ";
        w.rotation.y = steer + (w.userData.toe || 0);          // (a bent one never points where the wheel says)
      }
    }
  }

  // ---- RUN-OVER JUICE ------------------------------------------------------
  // A lethal run-over currently fires shake + a speed-bleed but — unlike a melee
  // land() (combat.js) — NO hit-stop and NO bass impact, so a kill at speed reads
  // LIGHTER than a punch. This restores the "thunk": a TINY hit-stop, a one-frame
  // car-speed "catch", and a bass-heavy impact voice scaled by impact speed.
  // WHY tiny: loop.js decrements CBZ.hitstop by the WORLD dt (clamped to 0.05s);
  // on the weak Mac at ~5 FPS one rendered frame ≈ 0.2s of wall-clock, so the
  // loop's clamped 0.05 drain means even a 0.05 hit-stop is ~ONE near-frozen
  // frame — long enough to read as weight, short enough not to swallow an input
  // sample. A bigger value here would eat a keypress at low FPS (research:
  // hitstop is "3–5 frames" — but that's at 60 FPS; at 5 FPS 3 frames is a
  // visible stall). Fired AT MOST ONCE per runOver() call (a car can clip
  // several bodies in one frame — we must never stack N hit-stops / spam the
  // audio channel). MP-SAFE: hit-stop scales this client's LOCAL sim dt only,
  // SFX/shake are local present-path effects, and we touch no networked state
  // beyond the car.v bleed the lethal path ALREADY applies here (host-sim value,
  // broadcast via snapshots like today); guests see the ragdoll via snapshots.
  // No ped HP / death / crime / witness / population logic is touched.
  if (CBZ.runoverJuice === undefined) CBZ.runoverJuice = true;   // default ON; honour an owner toggle
  let _s = 1234;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  let _trafficStopNoteT = 0;   // global cooldown for the ambient "traffic stop nearby" feed line
  const TR = () => (CBZ.CITY && CBZ.CITY.traf) || {};
  // multi-lane geometry (mirrors traffic.js): lane index → signed lateral offset.
  // ROAD-AWARE via CBZ.roadLaneCenter(r,dir,idx) / CBZ.roadLanesPerDir(r): a car
  // on a 3+3 highway now targets the right lane count/centres and sits outboard
  // of the median, instead of the old global-2-lane guess that hugged the centre-
  // line. Guard-called so a missing helper falls back to the old global math.
  const lanesPerDir = (r) => (CBZ.roadLanesPerDir ? CBZ.roadLanesPerDir(r) : Math.max(1, (TR().lanesPerDir != null ? TR().lanesPerDir : 2) | 0));
  const laneOffset = (r, dir, idx) => CBZ.roadLaneCenter(r, dir, idx);   // config.js: keep right on every axis

  /* ======================================================================
     THE INTELLIGENT DRIVER MODEL (Treiber, Hennecke & Helbing 2000)

     WHY THIS AND NOT MORE HEURISTICS. Ambient traffic here used to decide its
     speed with a stack of independent caps — "if the gap is under X, target
     the leader's speed times 0.85", "if the light is red, target
     distance × 1.25" — each reasonable alone and collectively the reason the
     owner reads our traffic as dumb. Threshold rules do nothing at all until
     their threshold trips and then act at full strength, so a queue of cars
     coasts, stamps on the brakes together, releases together, and concertinas.
     That is a real phenomenon in the WORLD (the phantom jam), but in the world
     it DAMPS OUT and here it amplified, because nothing in the rule set was
     continuous.

     IDM is one continuous equation and it is the standard answer:

         vdot = a · [ 1 − (v/v0)^delta − (sStar / s)² ]
         sStar = s0 + v·T + (v·dv) / (2·sqrt(a·b))

     v0 desired speed · s actual bumper gap · Δv closing rate (v − v_lead).
     The braking term is ALWAYS slightly on and grows as the square of how far
     inside your desired gap you are, so following looks like following.

     It is also COLLISION-FREE BY CONSTRUCTION: as s → s0 the braking term
     diverges, so the model cannot drive into the car in front as long as the
     integrator keeps up — which removes a whole class of shunt bug rather than
     patching it.

     EVERY HAZARD IS A LEADER. A red light is a stationary car on the stop
     line; a pedestrian in the lane is a stationary car where they stand. One
     equation, applied three times, replaces three unrelated heuristics — and
     each caller takes the MINIMUM acceleration, which is just "obey the
     scariest thing you can see".

     PARAMETERS are the published calibration, then bent by the driver
     personality this file already carries (`driver.aggr`, `reckless`): a
     maniac runs a 0.5 s headway and accelerates harder; a cautious driver runs
     1.8 s. δ = 4 is the canonical exponent (it controls how acceleration
     tapers as v → v0).

     Flag: CBZ.CONFIG.TRAFFIC_IDM — false restores the original cap stack and
     the original Euler step exactly, in one line.
     ====================================================================== */
  if (CBZ.CONFIG && CBZ.CONFIG.TRAFFIC_IDM == null) CBZ.CONFIG.TRAFFIC_IDM = true;
  const IDM = {
    s0: 2.0,        // jam distance — bumper gap at a dead stop
    T: 1.5,         // desired time headway (s), published calibration
    a: 1.9,         // max acceleration (m/s²) — above the 0.73 highway figure:
                    //   this is a city at game pace, and a car that pulls away
                    //   from a green like a real one feels better than one that
                    //   is technically correct on a motorway
    b: 2.6,         // comfortable deceleration (m/s²)
    bMax: 9.0,      // physical limit — the only hard clamp in the model
    delta: 4,       // acceleration exponent (canonical)
  };
  /* WHAT A DRIVER TAKES A CORNER AT: what his tyres hold there (city/groundgrip.js)
     and how high his load stands; the man running from the police a third more. And
     he slows down for it BEFORE it, at a foot's worth of braking, if he is going to
     turn: the route is known before the box (routeAt), the brake used to be hit in
     it, at two g. */
  const CORNER = { semi: 0.66, truck: 0.74, van: 0.88, suv: 0.93, pickup: 0.92, coupe: 1.08 };
  function cornerV(c) { const m = c._mul || 1; return (c.reckless ? 11 : 8) * (CORNER[bodyKind(c)] || 1) * Math.sqrt(m); }
  function easeTo(c, v1, dist) { const b = 2.8 * (0.3 + 0.7 * (c._mul || 1)) * (c.reckless ? 1.8 : 1); return Math.sqrt(v1 * v1 + 2 * b * Math.max(0, dist)); }
  // does his way go off here? -> 0 straight on, 1 it does; the way he would rather go in _rt.dir
  const _rt = { dir: null };
  function routeAt(c, node) {
    const ddx = c.destX - node.x, ddz = c.destZ - node.z, wantV = Math.abs(ddz) > Math.abs(ddx); _rt.dir = null;
    if (wantV !== c.vertical) { _rt.dir = wantV ? (ddz > 0 ? 1 : -1) : (ddx > 0 ? 1 : -1); return 1; }
    // right axis, wrong way -> turn off toward the larger cross component (two staircase turns flip a grid car around)
    if (((c.vertical ? ddz : ddx) >= 0 ? 1 : -1) !== c.dirSign) { _rt.dir = c.vertical ? (ddx > 0 ? 1 : -1) : (ddz > 0 ? 1 : -1); return 1; }
    return 0;
  }
  /* IS THIS CROSSING ON MY ROAD? A highway written down in two pieces that meet at a crossing has it in the
     list twice, and whoever asks for it gets the first: he who drove on the other piece was told it was not
     his. He asked nobody for the way through and never turned off there (every town of the Frontier that a
     route ends or begins in). The line decides, not the record. */
  function ofRoad(J, r) { return J.a === r || J.b === r || (!r.elevated && (r.vertical ? Math.abs(J.x - r.x) < 3 && Math.abs(J.z - r.z) <= r.len / 2 + J.hb + 3 : Math.abs(J.z - r.z) < 3 && Math.abs(J.x - r.x) <= r.len / 2 + J.ha + 3)); }
  // the piece of `road` that goes on from J in direction dir, or null
  function legOf(road, J, dir) { if (!road) return null; const left = (q) => q.len / 2 - (q.vertical ? J.z - q.z : J.x - q.x) * dir; if (left(road) >= 30) return road; const c = CBZ.roadContinuation ? CBZ.roadContinuation(road, dir) : null; return c && left(c) >= 30 ? c : null; }
  // a crossing of the grid, as the derived ones are written down
  /* THE CROSSING HAS ONE RECORD, the roads' own (roadrules.js roadJunctions). The grid's crossings had a second one here, with a
     list of its own of who may go: whoever drove a route and took the other record was on another list than those he crossed,
     and saw no lights there. */
  function boxOf(A, it) {
    const all = CBZ.roadJunctions ? CBZ.roadJunctions() : null; if (it._bx && it._bxOf === all) return it._bx; it._bxOf = all;
    return it._bx = all && CBZ.roadJunctionAt(it.x, it.z, 0) || { x: it.x, z: it.z, ha: it.hx || A.ROAD / 2, hb: it.hz || A.ROAD / 2, a: findRoad(A, true, it.x, it.z), b: findRoad(A, false, it.z, it.x) }; }
  // where he will leave the junction J, settled once, before he is there: { J, turn, dir, road, lane }
  // (off a full highway to the right, never across those who come: that let one through and stood them all)
  function across(c, dir) { return dir != null && dir * c.lane < 0 && !!(CBZ.trafficFull && CBZ.trafficFull(c)); }
  function planAt(c, A, J, d, offGrid) {
    if (c._plan && c._plan.J === J) return c._plan;
    const r = c.road, w = !r.vertical, q = c._plan = { J: J, turn: false, dir: 0, road: null, lane: 0 }, road = w ? J.a : J.b;
    if (c.destX == null || (Math.abs(c.destX - J.x) < 30 && Math.abs(c.destZ - J.z) < 30)) pickCarDest(c, A, offGrid);
    const over = r.len / 2 - ((r.vertical ? J.z - r.z : J.x - r.x) * c.dirSign), want = !!routeAt(c, J), dir = _rt.dir, must = c._mustTurn || (over < 24 && !(CBZ.roadContinuation && CBZ.roadContinuation(r, c.dirSign)));
    if (!road || !(must || (want && !c._rush && !across(c, dir) && c.turnCD <= d / Math.max(4, c.v))) || (CBZ.roadOpen && !CBZ.roadOpen(road))) return q;
    q.turn = true; q.dir = dir != null ? dir : rng() < 0.5 ? 1 : -1;
    q.road = legOf(road, J, q.dir); if (!q.road) { q.dir = -q.dir; q.road = legOf(road, J, q.dir) || road; }           // (beginTurn's own rule: not into a dead end)
    q.lane = laneOffset(q.road, q.dir, c.laneIdx != null ? c.laneIdx : 0); return q;
  }
  function IDM_ON() { return !CBZ.CONFIG || CBZ.CONFIG.TRAFFIC_IDM !== false; }

  // One IDM evaluation. `s` is the bumper gap to the hazard (pass 1e6 for the
  // free road), `dv` the closing rate. `c` supplies the personality.
  function idmAccel(v, v0, s, dv, c) {
    const aggr = (c && c.driver && c.driver.aggr) || 0.3;
    // a maniac tailgates and accelerates hard; a cautious driver leaves room.
    // (and on snow or in the rain: a longer gap, a lighter foot on either pedal)
    const m = c && c._mul ? c._mul : 1;
    const T = (c && c.reckless ? 0.5 : c && c._rush ? 1.1 : (1.9 - aggr * 1.1))      /* (on the way to work: close up) */ * (1 + 1.1 * (1 - m));
    const a = IDM.a * (c && c.reckless ? 1.35 : (0.85 + aggr * 0.5)) * (0.45 + 0.55 * m);
    const b = IDM.b * (c && c.reckless ? 1.25 : 1) * (0.4 + 0.6 * m);
    const free = 1 - Math.pow(v / Math.max(0.5, v0), IDM.delta);
    // s* may not go below the jam distance, and a NEGATIVE closing rate (the
    // leader pulling away) must not be allowed to shrink the desired gap below
    // s0 — that is the classic IDM sign trap and it makes cars creep forward
    // into a moving leader.
    const sStar = Math.max(IDM.s0, IDM.s0 + v * T + (v * dv) / (2 * Math.sqrt(a * b)));
    const ratio = sStar / Math.max(0.3, s);
    const acc = a * (free - ratio * ratio);
    return Math.max(-IDM.bMax * Math.min(1, 0.1 + 0.9 * m), Math.min(a, acc));
  }
  CBZ.cityTrafficIDM = idmAccel;      // exported so the airside/service AI can share it
  // Where a car's CENTRE stops for a red, measured back from the junction
  // centre: throat half-width h, + 0.6 m to the crosswalk, + its width xw,
  // + the 1.2 m MUTCD setback to the stop bar, + the bar's 0.6 m depth, +
  // a 0.2 m margin, + half the car. Pure, so a node check can prove the
  // front bumper lands behind the bar (see the stop-bar check in the wave).
  CBZ.cityStopPoint = function (h, xw, halfLen) { return h + 0.6 + xw + 1.2 + 0.6 + 0.2 + halfLen; };
  let brakeAt = 1e9;                  // per-car scratch: distance to a body in lane

  // ---- ambient car MODEL builder ----------------------------------------
  // Cars read as real vehicles: a low body with a chamfered roof/hood, a
  // separate glass-tinted greenhouse (windshield + side windows), four dark
  // wheels at the corners, pale emissive headlights + red taillights, and one
  // of seven BODY TYPES (hatch / sedan / SUV / pickup / van / muscle / coupe) with distinct
  // proportions. crumpleCar animates userData.body + userData.cabin, so those
  // two meshes stay the deformable hull (low at y≈0.78) and roof (y≈1.45).
  const WHEEL_GEO = new THREE.CylinderGeometry(0.45, 0.45, 0.42, 16);   // rounder tyre
  WHEEL_GEO._shared = true;
  const HUB_GEO = new THREE.CylinderGeometry(0.2, 0.2, 0.44, 8);
  HUB_GEO._shared = true;
  const WEDGE_GEOS = new Map();
  function boxMesh(w, h, d, material) { return new THREE.Mesh(boxGeo(w, h, d), material); }
  // a flat-topped wedge prism (a chamfered slab) used for the hull + roof so
  // the body isn't a plain box — tapered top, full-width bottom.
  function wedgeGeo(w, h, d, topFrac, noseFrac, tailFrac) {
    topFrac = topFrac == null ? 0.82 : topFrac;
    const key = [w, h, d, topFrac, noseFrac == null ? 1 : noseFrac, tailFrac == null ? 1 : tailFrac].join("|");
    const cached = WEDGE_GEOS.get(key); if (cached) return cached;
    const tw = (w * topFrac) / 2, bw = w / 2;
    const fz = (d * (noseFrac == null ? 1 : noseFrac)) / 2;   // front (+z) length
    const rz = (d * (tailFrac == null ? 1 : tailFrac)) / 2;   // rear  (-z) length
    const tf = fz * topFrac, tr = rz * topFrac;
    const y0 = -h / 2, y1 = h / 2;
    // 8 verts: bottom (full) then top (tapered, shorter)
    const v = [
      [-bw, y0, -rz], [bw, y0, -rz], [bw, y0, fz], [-bw, y0, fz],   // 0-3 bottom
      [-tw, y1, -tr], [tw, y1, -tr], [tw, y1, tf], [-tw, y1, tf],   // 4-7 top
    ];
    const faces = [
      [0, 1, 2], [0, 2, 3],   // bottom
      [4, 6, 5], [4, 7, 6],   // top
      [3, 2, 6], [3, 6, 7],   // front
      [1, 0, 4], [1, 4, 5],   // back
      [0, 3, 7], [0, 7, 4],   // left
      [2, 1, 5], [2, 5, 6],   // right
    ];
    const pos = [];
    for (const f of faces) for (const i of f) pos.push(v[i][0], v[i][1], v[i][2]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    geo._shared = true;
    WEDGE_GEOS.set(key, geo);
    return geo;
  }

  function mergeGeometryCopies(geos) {
    let vertices = 0;
    for (const geo of geos) vertices += geo.attributes.position.count;
    const pos = new Float32Array(vertices * 3);
    const nrm = new Float32Array(vertices * 3);
    let pi = 0;
    for (const geo of geos) {
      pos.set(geo.attributes.position.array, pi);
      if (geo.attributes.normal) nrm.set(geo.attributes.normal.array, pi);
      pi += geo.attributes.position.array.length;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    // THE SHADE RIDES ALONG. playercars.js bakes a per-vertex shade into the
    // cabin pieces (a `color` attribute their vertex-coloured materials read);
    // a merge that dropped it would draw every cabin black. Any piece in the
    // bucket that has one makes the bucket carry one, with white (no shade)
    // filled in for the pieces that do not.
    let anyColor = false;
    for (const geo of geos) if (geo.attributes.color) { anyColor = true; break; }
    if (anyColor) {
      const col = new Float32Array(vertices * 3);
      let ci = 0;
      for (const geo of geos) {
        const n = geo.attributes.position.count * 3;
        if (geo.attributes.color && geo.attributes.color.itemSize === 3) col.set(geo.attributes.color.array, ci);
        else col.fill(1, ci, ci + n);
        ci += n;
      }
      out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    }
    out.computeBoundingSphere();
    return out;
  }

  // ---- ALLOY RIM geometry (shared, built once): a bright wheel face = flat disc
  //      + 5 radial spokes + hub cap, baked into ONE geometry for a radius-0.45
  //      reference wheel and SCALED per car in addWheels. Replaces the old plain
  //      hub cylinder so wheels read as machined alloys, not black discs.
  let RIM_GEO = null;
  function buildRimGeo() {
    if (RIM_GEO) return RIM_GEO;
    try {
      const r = 0.45, width = 0.42, rimR = r * 0.66, parts = [];
      const pushNI = (g3) => { g3.computeVertexNormals(); parts.push(g3.index ? g3.toNonIndexed() : g3); };
      pushNI(new THREE.CylinderGeometry(rimR, rimR, width * 0.5, 16));   // rim face disc
      const spokeLen = rimR * 0.95, spokeW = r * 0.13, spokeT = width * 0.52;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const s = new THREE.BoxGeometry(spokeLen, spokeW, spokeT);
        s.translate(spokeLen * 0.5, 0, 0);
        s.applyMatrix4(new THREE.Matrix4().makeRotationY(a));
        pushNI(s);
      }
      pushNI(new THREE.CylinderGeometry(r * 0.17, r * 0.17, width * 0.62, 8));   // hub cap
      RIM_GEO = mergeGeometryCopies(parts);
      parts.forEach((g3) => g3.dispose && g3.dispose());
    } catch (e) {
      RIM_GEO = HUB_GEO;   // headless renderer w/o BufferGeometry baking: fall back to the old cap
    }
    RIM_GEO._shared = true;
    return RIM_GEO;
  }

  // Ambient-car parts never animate independently, except for the deformable
  // hull and cabin. Bake the rest into a few per-material meshes so richer car
  // silhouettes do not cost dozens of draw calls per traffic vehicle.
  /* ONE MERGED GEOMETRY PER CAR MODEL, NOT PER CAR. Every traffic car is a
     clone of a per-style template: same geometries, same transforms, only the
     paint MATERIAL differs. Merging per car minted a fresh ~2 MB non-indexed
     buffer set for every car on the map (the loft bodies doubled the tris, and
     this city has OOM-killed phones on geometry before). The merge result is a
     pure function of (source geometry ids + their matrices), so it is cached
     and flagged _shared: crashdeform.js copies a _shared geometry before it
     dents it (copy-on-write) and every teardown path skips _shared buffers. */
  const _mergeCache = new Map();
  function mergeKey(parts) {
    let k = "";
    for (let i = 0; i < parts.length; i++) {
      const e = parts[i].m.elements;
      k += parts[i].g.uuid + ":";
      for (let j = 0; j < 16; j++) k += Math.round(e[j] * 1e4) + ",";
      k += ";";
    }
    return k;
  }
  /* The same result as toNonIndexed()/clone() + applyMatrix4 per part and
     mergeGeometryCopies, written straight into the merged arrays: no per-part
     copies (they were ~16 MB of garbage per city build, all at the build's peak). */
  const _mnm = new THREE.Matrix3();
  /* (an attribute's numbers themselves: getX looks up the array, the stride and the kind of
     number anew for each of a hundred thousand corners. k, lo: what three divides a packed
     number by, and where it stops) */
  const PACKED = { Int8Array: 127, Uint8Array: 255, Uint8ClampedArray: 255, Int16Array: 32767, Uint16Array: 65535, Int32Array: 2147483647, Uint32Array: 4294967295 };
  function numbersOf(a) {
    const L = a.isInterleavedBufferAttribute, arr = L ? a.data.array : a.array, k = a.normalized ? PACKED[arr.constructor.name] || 1 : 1;
    return { a: arr, s: L ? a.data.stride : a.itemSize, o: L ? a.offset : 0, k: k, lo: k > 1 && /^Int/.test(arr.constructor.name) ? -1 : -Infinity };
  }
  CBZ.attrNumbers = numbersOf;                 // (city/carinstances.js merges a far car the same way)
  function mergePart(p, o, pos, nrm, col, uvs) {
    const g = p.g, idx = g.index ? g.index.array : null, A = g.attributes, P = numbersOf(A.position), n = idx ? idx.length : A.position.count, e = p.m.elements;
    const N = A.normal ? numbersOf(A.normal) : null, C = col && A.color && A.color.itemSize === 3 ? numbersOf(A.color) : null, U = uvs && A.uv ? numbersOf(A.uv) : null;
    _mnm.getNormalMatrix(p.m);
    const ne = _mnm.elements, pa = P.a, na = N && N.a, ca = C && C.a, ua = U && U.a, M = Math.max;
    for (let i = 0; i < n; i++, o += 3) {
      const v = idx ? idx[i] : i;
      let q = v * P.s + P.o;
      const x = M(pa[q] / P.k, P.lo), y = M(pa[q + 1] / P.k, P.lo), z = M(pa[q + 2] / P.k, P.lo);
      const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
      pos[o] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
      pos[o + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
      pos[o + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
      if (N) {
        q = v * N.s + N.o;
        const a = M(na[q] / N.k, N.lo), b = M(na[q + 1] / N.k, N.lo), c = M(na[q + 2] / N.k, N.lo);
        const X = ne[0] * a + ne[3] * b + ne[6] * c, Y = ne[1] * a + ne[4] * b + ne[7] * c, Z = ne[2] * a + ne[5] * b + ne[8] * c, k = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1);
        nrm[o] = X * k; nrm[o + 1] = Y * k; nrm[o + 2] = Z * k;
      }
      if (col) {
        if (C) { q = v * C.s + C.o; col[o] = M(ca[q] / C.k, C.lo); col[o + 1] = M(ca[q + 1] / C.k, C.lo); col[o + 2] = M(ca[q + 2] / C.k, C.lo); }
        else { col[o] = 1; col[o + 1] = 1; col[o + 2] = 1; }
      }
      if (U) { const t = (o / 3) * 2; q = v * U.s + U.o; uvs[t] = M(ua[q] / U.k, U.lo); uvs[t + 1] = M(ua[q + 1] / U.k, U.lo); }
    }
    return o;
  }
  const toEnd = function (it) { let q; do q = it.next(); while (!q.done); return q.value; };
  /* (these stop between two parts, core/loop.js inPieces: the first van of a kind in the
     street was merged in one go, eighteen milliseconds and more in one step, looks/r84) */
  function* mergeTransformed(parts) {
    let vertices = 0, anyColor = false, anyUv = false;
    for (const p of parts) {
      vertices += p.g.index ? p.g.index.count : p.g.attributes.position.count;
      if (p.g.attributes.color) anyColor = true;
      if (p.g.attributes.uv) anyUv = true;
    }
    const pos = new Float32Array(vertices * 3), nrm = new Float32Array(vertices * 3);
    const col = anyColor ? new Float32Array(vertices * 3) : null;
    // UVS RIDE THE MERGE: a textured part (a canvas livery decal, emergencykit.js)
    // merged without them samples one texel everywhere and vanishes under its
    // alphaTest. Buckets are per material, so a textured bucket is all textured.
    const uvs = anyUv ? new Float32Array(vertices * 2) : null;
    let o = 0, since = 0;
    for (const p of parts) {
      const was = o; o = mergePart(p, o, pos, nrm, col, uvs);
      if ((since += o - was) > 9000) { since = 0; yield; }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    if (col) out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    if (uvs) out.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    out.computeBoundingSphere();
    return out;
  }
  function* sharedMerge(parts) {
    const key = mergeKey(parts);
    let geo = _mergeCache.get(key);
    if (geo) return geo;
    geo = yield* mergeTransformed(parts);
    if (_mergeCache.has(key)) return _mergeCache.get(key);      // (somebody could not wait, and made it meanwhile)
    geo._shared = true;
    if (CBZ.putAway) CBZ.putAway(geo);
    _mergeCache.set(key, geo);
    return geo;
  }

  function mergeStaticCarParts(grp, keep) { return toEnd(mergeStaticSteps(grp, keep)); }
  function* mergeStaticSteps(grp, keep) {
    const isMesh = (o) => !!(o && o.geometry && o.material);
    const sourceParts = grp.children.reduce((n, o) => n + (isMesh(o) ? 1 : 0), 0);
    const buckets = new Map();
    for (const mesh of grp.children.slice()) {
      if (!isMesh(mesh) || keep.has(mesh) || Array.isArray(mesh.material) || mesh.geometry._cbzFar) continue;      // (a cabin and its light twin: one or the other is drawn)
      // renderOrder joins the bucket key: playercars.js's markGlassOrder puts
      // every transparent pane at 1 so the interior behind it is unambiguously
      // drawn first, and a merge that dropped that would silently undo it (the
      // merged mesh takes the PROTOTYPE's flags, and a bucket is only allowed
      // to hold meshes that agree on every flag it will inherit).
      const key = [mesh.material.id, mesh.castShadow ? 1 : 0, mesh.receiveShadow ? 1 : 0,
        mesh.renderOrder | 0].join("|");
      (buckets.get(key) || buckets.set(key, []).get(key)).push(mesh);
    }
    for (const meshes of buckets.values()) {
      if (meshes.length < 2) continue;
      const proto = meshes[0];
      let mergedGeo;
      if (proto.updateMatrix && proto.geometry.attributes && proto.geometry.attributes.position && proto.geometry.clone && proto.geometry.applyMatrix4) {
        mergedGeo = yield* sharedMerge(meshes.map((mesh) => { mesh.updateMatrix(); return { g: mesh.geometry, m: mesh.matrix.clone() }; }));
      } else {
        // Lightweight test renderers do not implement BufferGeometry baking.
        mergedGeo = proto.geometry;
      }
      const merged = new THREE.Mesh(mergedGeo, proto.material);
      merged.castShadow = proto.castShadow;
      merged.receiveShadow = proto.receiveShadow;
      merged.renderOrder = proto.renderOrder;
      if (proto.userData && proto.userData.carGlass) merged.userData.carGlass = true;
      merged.matrixAutoUpdate = false;
      grp.add(merged);
      meshes.forEach((mesh) => grp.remove(mesh));
      yield;
    }
    yield* mergePlainColourParts(grp, keep);
    if (CBZ.deviceClass === "phone" && CBZ.quantizeStaticAttrs) {
      yield;
      yield* CBZ.stepped(CBZ.quantizeStaticAttrs, null, [grp]);
      if (CBZ.gpuOnlyAttrs) {
        grp.traverse(function (o) {
          const g = o.geometry;
          if (!o.isMesh || !g || !g.attributes || !g.attributes.position || g.attributes.position.count < 64 || g._cbzGOSharedDone) return;
          g._cbzGOSharedDone = true;
          CBZ.gpuOnlyAttrs(g, ["normal", "color", "uv", "uv2"]);
        });
      }
    }
    grp.userData.sourceParts = sourceParts;
    grp.userData.drawMeshes = grp.children.reduce((n, o) => n + (isMesh(o) ? 1 : 0), 0);
  }

  /* ONE DRAW FOR EVERY PLAIN-COLOUR PART OF A CAR. After the per-material
     merge a car still drew 5-7 meshes whose materials differ ONLY in colour
     and emissive: the world/materials.js cmat() trim, badge, reflector,
     grille and housing colours carparts.js and playercars.js dress a body
     with (Lambert, or their identical Standard twin on a PBR tier). Each was
     its own draw call, ~6 of a car's ~22. They are merged here into ONE mesh
     whose geometry carries each part's colour as a vertex colour and its
     emissive x intensity as a per-vertex `cbzEmis`, drawn through one shared
     material (white, vertexColors, a one-line hook that reads the emissive
     off the vertex). diffuse x vColor and the emissive are the same numbers
     the separate materials fed the shader, so the picture is identical.
     The pair of materials (Lambert + Standard twin) is linked through
     _cbzTwin exactly like cmat's, so core/gfx.js's tier flip swaps it with
     the rest of the world, and the twin is listed in CBZ.pbrTwins so its
     envMap is back-filled like every other twin.
     NOT merged: tail lamps (setBrake swaps them), the shared head/tail lamp
     materials (carlamps.js pushes their emissive at night), anything
     textured, transparent, vertex-coloured, shader-hooked, tagged in
     userData (screens, glass, wheels, doors, occupants), nested, or kept. */
  const _vcMats = new Map();                 // flag signature -> { lam, std }
  function vcEmisHook(sh) {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 cbzEmis;\nvarying vec3 vCbzEmis;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvCbzEmis = cbzEmis;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCbzEmis;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance = vCbzEmis;");
  }
  function vcEmisKey() { return "cbzCarVcEmis"; }
  function vcMatFrom(src) {
    const m = src.clone();
    m.color.setRGB(1, 1, 1);
    if (m.emissive) m.emissive.setRGB(0, 0, 0);     // the hook supplies it; a hookless clone (a burnt wreck) has none
    m.emissiveIntensity = 1;
    m.vertexColors = true;
    m.onBeforeCompile = vcEmisHook;
    m.customProgramCacheKey = vcEmisKey;
    m._shared = true; m._cbzVcMerge = true;
    m.name = "car-vc-merge";
    return m;
  }
  const NOOP_OBC = THREE.Material.prototype.onBeforeCompile;
  const NOOP_ORENDER = THREE.Object3D.prototype.onBeforeRender;
  let _lampF, _lampT;
  function plainColourKey(o, keep) {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || keep.has(o) || o.visible === false || o.children.length) return null;
    if (o.onBeforeRender !== NOOP_ORENDER || o.frustumCulled === false) return null;
    for (const k in o.userData) if (k !== "noSeal") return null;
    const g = o.geometry, m = o.material;
    if (!g || !g.attributes || !g.attributes.position || g._cbzFar || (g.groups && g.groups.length)) return null;
    if (g.morphAttributes && g.morphAttributes.position && g.morphAttributes.position.length) return null;
    if (!m || Array.isArray(m) || m.visible === false || isTailMat(m)) return null;
    // the paint is the CAR'S OWN (recolorBody swaps it per car after the body is cloned)
    if (m._bodyPaint || (m._cbzTwin && m._cbzTwin._bodyPaint)) return null;
    if (_lampF === undefined) {
      _lampF = _lampT = null;
      try { if (CBZ.vehicleMat) { _lampF = CBZ.vehicleMat("lightFront"); _lampT = CBZ.vehicleMat("lightTail"); } } catch (e) { /* headless */ }
    }
    if (m === _lampF || m === _lampT) return null;
    const pbr = !!m._cbzPbr;
    const L = pbr ? m._cbzTwin : m;
    if (!L || L.type !== "MeshLambertMaterial" || !L._shared || L === _lampF || L === _lampT) return null;
    if (pbr && (m.type !== "MeshStandardMaterial" || L._cbzTwin !== m)) return null;
    const both = L._cbzTwin ? [L, L._cbzTwin] : [L];
    for (let i = 0; i < both.length; i++) {
      const q = both[i];
      if (q.vertexColors || q.transparent || q.opacity !== 1 || q.alphaTest || q.wireframe) return null;
      if (q.map || q.alphaMap || q.emissiveMap || q.lightMap || q.aoMap || q.specularMap || q.bumpMap || q.normalMap ||
          q.roughnessMap || q.metalnessMap || q.displacementMap) return null;
      if (q.onBeforeCompile !== NOOP_OBC || q.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) return null;
      if (q === L && q.envMap) return null;         // (a twin's envMap is CBZ.ENV, the same on all of them)
    }
    const T = pbr ? m : null;          // (every cmat twin is world/materials.js makeTwin's: same constants)
    return [pbr ? 1 : 0, L.side, L.flatShading ? 1 : 0, L.fog ? 1 : 0, L.depthTest ? 1 : 0, L.depthWrite ? 1 : 0,
      L.blending, L.colorWrite ? 1 : 0, L.toneMapped ? 1 : 0, L.dithering ? 1 : 0,
      L.polygonOffset ? L.polygonOffsetFactor + "/" + L.polygonOffsetUnits : 0,
      T ? [T.roughness, T.metalness, T.envMapIntensity, T.flatShading ? 1 : 0, T.side].join("/") : "-",
      o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0, o.renderOrder | 0].join("|");
  }
  /* THE TWIN FOLLOWS ITS SOURCES. cmat() mints a Lambert's Standard twin
     lazily, the first time it is asked for that colour on a PBR tier, and
     core/gfx.js then flips every mesh wearing the Lambert to it. So the
     merged Lambert has a twin exactly when EVERY source Lambert it stands
     for has one (a getter, read by gfx's swap): a car merged before the
     tier armed flips with the rest of the world when it does, never alone. */
  function vcMatsFor(key, srcs) {
    let rec = _vcMats.get(key);
    if (!rec) {
      const lam = vcMatFrom(srcs[0]);
      lam._cbzPbr = false;
      rec = { lam: lam, std: null, srcs: new Set() };
      Object.defineProperty(lam, "_cbzTwin", {
        configurable: true,
        get: function () {
          if (rec.std) return rec.std;
          let tw = null;
          for (const L of rec.srcs) { if (!L._cbzTwin) return undefined; tw = tw || L._cbzTwin; }
          if (!tw) return undefined;
          const std = vcMatFrom(tw);
          std._cbzPbr = true; std._cbzTwin = lam;
          if (CBZ.pbrTwins) CBZ.pbrTwins.push(std);   // core/gfx.js envBackfill keeps its envMap with the tier
          rec.std = std;
          return std;
        },
      });
      _vcMats.set(key, rec);
    }
    for (let i = 0; i < srcs.length; i++) rec.srcs.add(srcs[i]);
    return rec;
  }
  const _vcGeoCache = new Map();
  function* mergeVcParts(parts) {
    let key = "vcE|" + mergeKey(parts);
    for (let i = 0; i < parts.length; i++) {
      const c = parts[i].col, e = parts[i].emi;
      key += c.r.toFixed(6) + "," + c.g.toFixed(6) + "," + c.b.toFixed(6) + "/" + e[0].toFixed(6) + "," + e[1].toFixed(6) + "," + e[2].toFixed(6) + ";";
    }
    let geo = _vcGeoCache.get(key);
    if (geo) return geo;
    geo = yield* mergeTransformed(parts);
    if (_vcGeoCache.has(key)) return _vcGeoCache.get(key);
    const n = geo.attributes.position.count;
    const col = new Float32Array(n * 3), emi = new Float32Array(n * 3);
    let o = 0;
    for (let i = 0; i < parts.length; i++) {
      const g = parts[i].g, cnt = g.index ? g.index.count : g.attributes.position.count;
      const c = parts[i].col, e = parts[i].emi;
      for (let v = 0; v < cnt; v++, o += 3) {
        col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
        emi[o] = e[0]; emi[o + 1] = e[1]; emi[o + 2] = e[2];
      }
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("cbzEmis", new THREE.BufferAttribute(emi, 3));
    if (geo.attributes.uv) geo.deleteAttribute("uv");   // untextured parts only: the uv was never read
    geo._shared = true;
    if (CBZ.putAway) CBZ.putAway(geo);
    _vcGeoCache.set(key, geo);
    return geo;
  }
  /* THE MERGE CACHES ARE BOUNDED BY THE CARS THAT EXIST. Both caches above
     key on (source geometry + matrices [+ paint]), and the paint carries a
     per-car random tint, so their key space is every car ever built: on the
     disaster island every new match restocked the street with fresh tints and
     the caches (each entry a whole merged car body, ~1-2 MB, plus its far-LOD
     twins) grew by the match, never by what was standing. A prune keeps an
     entry only while something draws it: the scene, any car record (asleep,
     proxied or hidden included), a car's full-detail geometry parked behind its
     LOD twin, and the style templates. Everything else is disposed with its
     LOD twins (city/carlod.js CBZ.carLodForget). Called where a world scraps
     its cars (world/island_vehicles.js resetFleet); safe anywhere, one scene
     walk. Returns how many entries went. */
  /* EVERY GEOMETRY SOMETHING CAN STILL DRAW: one answer for both cleanups
     (this one, at a match reset, and the phone's shed below). This one did not
     know the finished-look templates (_bodyTpl): it freed their bodies, the
     next match cloned its cars from them, and on a phone, where the CPU copy
     is gone too, the renderer threw on every frame from then on. */
  function geosInUse(walked) {                                 // (walked: the scene's own, gone through already; lookFree)
    const used = walked || new Set();
    const take = function (r) { if (r && r.traverse) r.traverse(function (o) { if (o.geometry) used.add(o.geometry); }); };
    const doors = function (r) { if (r && (!r._lazy || r._made)) { if (r.doors) r.doors.forEach(take); take(r.lid); } };
    if (!walked) take(CBZ.scene);
    const L = CBZ.cityCars || [];
    for (let i = 0; i < L.length; i++) {
      const c = L[i]; if (!c || !c.group) continue;
      take(c.group);
      const vis = c.group.userData && c.group.userData.carVisual;
      doors(vis && vis._cbzDoorRig);
      const tr = c._lodTrack;
      if (tr && tr.full) for (let k = 0; k < tr.full.length; k++) used.add(tr.full[k]);
    }
    _bodyTpl.forEach(function (t) { if (t) { take(t); const r = t._cbzDoorRig; if (r) { if (r.doors) r.doors.forEach(take); take(r.lid); } } });
    if (CBZ.cityCarTemplates) CBZ.cityCarTemplates().forEach(take);
    return used;
  }
  function cachePrune() {
    if (!_mergeCache.size && !_vcGeoCache.size) return 0;
    const used = geosInUse();
    let n = 0;
    [_mergeCache, _vcGeoCache].forEach(function (M) {
      M.forEach(function (geo, key) {
        if (used.has(geo)) return;
        M.delete(key);
        if (CBZ.carLodForget) { try { CBZ.carLodForget(geo); } catch (e) {} }
        geo.dispose();
        n++;
      });
    });
    return n;
  }
  CBZ.cityCarCachePrune = cachePrune;
  CBZ.cityCarCacheSizes = function () { return { merge: _mergeCache.size, vc: _vcGeoCache.size, vcMats: _vcMats.size }; };

  function* mergePlainColourParts(grp, keep) {
    if (CBZ.CONFIG && CBZ.CONFIG.CAR_VC_MERGE === false) return;
    if (!THREE.BufferGeometry.prototype.deleteAttribute) return;
    const buckets = new Map();
    for (const o of grp.children) {
      const k = plainColourKey(o, keep);
      if (k) (buckets.get(k) || buckets.set(k, []).get(k)).push(o);
    }
    for (const [key, meshes] of buckets) {
      if (meshes.length < 2) continue;
      const parts = [];
      for (const mesh of meshes) {
        const m = mesh.material, L = m._cbzPbr ? m._cbzTwin : m;
        mesh.updateMatrix();
        const ei = L.emissiveIntensity != null ? L.emissiveIntensity : 1;
        const em = L.emissive || { r: 0, g: 0, b: 0 };
        parts.push({ g: mesh.geometry, m: mesh.matrix.clone(), col: L.color, emi: [em.r * ei, em.g * ei, em.b * ei] });
      }
      let geo;
      try { geo = yield* mergeVcParts(parts); } catch (e) { continue; }
      const proto = meshes[0], pm = proto.material;
      const mats = vcMatsFor(key, meshes.map((mesh) => mesh.material._cbzPbr ? mesh.material._cbzTwin : mesh.material));
      const merged = new THREE.Mesh(geo, (pm._cbzPbr && mats.lam._cbzTwin) || mats.lam);
      merged.castShadow = proto.castShadow;
      merged.receiveShadow = proto.receiveShadow;
      merged.renderOrder = proto.renderOrder;
      merged.userData.noSeal = true;
      merged.userData.vcMerge = meshes.length;
      merged.matrixAutoUpdate = false;
      grp.add(merged);
      meshes.forEach((mesh) => grp.remove(mesh));
      yield;
    }
  }

  /* ---- THE DOORS: shut ones are baked, open ones are live -----------------
     playercars.js builds every door as a hinged three-mesh group with a JSON
     spec in userData.carDoor (see buildCarDoors). Left in the tree that is 12
     extra draw calls and 16 extra matrix walks per traffic car, for doors that
     are shut 99.9% of the time. So: after the body merge, the doors are baked
     in their shut pose into ≤3 merged meshes per car and the live groups are
     PARKED OFF THE GRAPH (kept on visual._cbzDoorRig, not in userData — a
     THREE object in userData would break the JSON clone). CBZ.carDoorPose is
     the one verb: the first door that opens hides the bake and hangs all four
     live groups; the last one shutting puts the bake back. Nothing is ever
     rebuilt, so a door costs nothing until somebody goes through it. */
  const DOOR_ARC = 1.15;   // rad, fully open — a real front door stops at ~65°
  function* bakeShutDoors(visual) {
    const doors = [];
    let lid = null;
    for (const o of visual.children.slice()) {
      if (o.userData && o.userData.carDoor) doors.push(o);
      else if (o.userData && o.userData.carLid && !lid) lid = o;
    }
    if (!doors.length && !lid) return;
    const buckets = new Map();
    const leaves = lid ? doors.concat([lid]) : doors;
    for (const g of leaves) {
      g.rotation.set(0, 0, 0);
      g.updateMatrix();
      for (const m of g.children) {
        if (!m.geometry || !m.material || !m.geometry.attributes || !m.geometry.attributes.position) continue;
        m.updateMatrix();
        const mat4 = new THREE.Matrix4().multiplyMatrices(g.matrix, m.matrix);
        const key = m.material.id + "|" + (m.renderOrder | 0);
        (buckets.get(key) || buckets.set(key, { proto: m, parts: [] }).get(key)).parts.push({ g: m.geometry, m: mat4 });
      }
      visual.remove(g);
      g._cbzOpenT = 0;
    }
    const shut = [];
    for (const b of buckets.values()) {
      let merged;
      try { merged = new THREE.Mesh(yield* sharedMerge(b.parts), b.proto.material); }
      catch (e) { continue; }
      merged.castShadow = false;
      merged.receiveShadow = b.proto.receiveShadow;
      merged.renderOrder = b.proto.renderOrder;
      if (b.proto.userData && b.proto.userData.carGlass) merged.userData.carGlass = true;
      merged.userData.doorsShut = true; if (merged.material.userData.cabinCodes) merged.geometry._cbzFar = { up: 1 };      // (the cards inside: from afar the light cabin has walls of its own)
      merged.matrixAutoUpdate = false;
      visual.add(merged);
      shut.push(merged);
      yield;
    }
    let frontGlass = 0;
    for (const d of doors) if (d.children.some(m => m.userData.carGlass)) {
      const id = d.userData.carDoor.id;
      if (id === "FL") frontGlass |= 1;
      if (id === "FR") frontGlass |= 2;
    }
    visual._cbzDoorRig = { doors: doors, lid: lid, shut: shut, split: false, frontGlass };
  }
  function doorRigOf(car) {
    if (!car) return null;
    if (car._cbzDoorRig) return car._cbzDoorRig;
    const grp = car.group || car;
    if (!grp || !grp.userData) return null;
    const vis = grp.userData.carVisual || grp;
    return vis._cbzDoorRig || null;
  }
  /* The door specs of a car (plain JSON: id FL/FR/RL/RR, side ±1 = ±x, row,
     z0/z1, hinge), or null for a body with no real doors. */
  CBZ.carDoors = function (car) {
    const rig = doorRigOf(car);
    if (!rig) return null;
    if (rig._lazy && !rig._made) return rig._specs.slice();
    return rig.doors.map((g) => g.userData.carDoor);
  };
  /* Pose one door: t 0 = shut, 1 = fully open. Re-assert every frame you want
     it open, exactly as boarding.js's leaf contract says. Returns false when
     the car has no such door, so callers can fall back. */
  CBZ.carDoorPose = function (car, id, t) {
    if (car && car._proxy) wakeCar(car);           // a door moving is the real car's job
    const rig = doorRigOf(car);
    if (!rig) return false;
    let g = null;
    for (let i = 0; i < rig.doors.length; i++) if (rig.doors[i].userData.carDoor.id === id) { g = rig.doors[i]; break; }
    if (!g || !rig.shut.length) return false;
    t = Math.max(0, Math.min(1, +t || 0));
    g._cbzOpenT = t;
    const d = g.userData.carDoor; if (d.up) doorUp(g, d, t); else if (d.coach) doorCoach(g, d, t); else g.rotation.y = -d.side * DOOR_ARC * t;
    rigSplit(rig);
    return true;
  };
  /* A DOOR THAT GOES UP (carDoor.up: a Falcone's): it comes out of its frame a hand's
     breadth and then turns about the front of the car, tail first, to where it stands
     by itself. up: { y, z } its pivot in the leaf's own frame, a: how far (rad); r: and how
     far it leans out over the road while it does (a Saetta's stand like wings); x: how far
     from the car's middle it hangs, if from the roof (a Schwinge's). */
  const _dp = new THREE.Vector3();
  function doorUp(g, d, t) {
    const e = t * t * (3 - 2 * t), out = Math.min(1, t * 4); g.rotation.order = "YXZ"; g.rotation.set(d.up.a * e, -d.side * 0.13 * out, d.side * (d.up.r || 0) * e);
    const px = d.up.x == null ? 0 : d.side * d.up.x - d.hx;
    _dp.set(-px, -d.up.y, -d.up.z).applyEuler(g.rotation); g.position.set(d.hx + px + _dp.x, d.up.y + _dp.y, d.hz + d.up.z + _dp.z);
  }
  // A DOOR HUNG AT ITS BACK EDGE (carDoor.coach, how long it is): it opens against the wind, and one steps out forward (an Obelisk's rear ones)
  function doorCoach(g, d, t) { const a = d.side * 1.30 * t; g.rotation.y = a; g.position.set(d.hx + Math.sin(a) * d.coach, 0, d.hz - d.coach + Math.cos(a) * d.coach); }
  /* The first leaf that opens (a door or the lid) hides the bake and hangs
     every live leaf; the last one shutting puts the bake back. */
  function rigSplit(rig) {
    const vis = rig.shut.length ? rig.shut[0].parent : null;
    if (!vis) return;
    let any = !!(rig._windowDown || rig._glassSplit || (rig.lid && rig.lid._cbzOpenT > 0.002));
    for (let i = 0; !any && i < rig.doors.length; i++) if (rig.doors[i]._cbzOpenT > 0.002) any = true;
    if (any && !rig.split) {
      rig.split = true;
      for (let i = 0; i < rig.shut.length; i++) rig.shut[i].visible = false;
      for (let i = 0; i < rig.doors.length; i++) { rig.doors[i].visible = !rig.doors[i]._off; vis.add(rig.doors[i]); }
      if (rig.lid) { rig.lid.visible = true; vis.add(rig.lid); }
      if (CBZ.carDents) CBZ.carDents.late(vis, null, rig.lid ? rig.doors.concat([rig.lid]) : rig.doors);   // a dented car's doors are dented
    } else if (!any && rig.split) {
      rig.split = false;
      for (let i = 0; i < rig.shut.length; i++) rig.shut[i].visible = true;
      for (let i = 0; i < rig.doors.length; i++) vis.remove(rig.doors[i]);
      if (rig.lid) vis.remove(rig.lid);
    }
  }
  // Keep a car's live door leaves mounted when any door/lid window has shattered
  // so broken door glass stays open and its jagged frame teeth swing with the door.
  CBZ.carDoorRigSplit = function (car, hold) {
    if (hold && car && car._proxy) wakeCar(car);
    const rig = doorRigOf(car);
    if (!rig) return false;
    rig._glassSplit = !!hold;
    rigSplit(rig);
    return true;
  };
  // The front glass lives on the actual hinged leaf. Only a car exchanging
  // words needs live doors. Damage and the ordinary door hinges keep their
  // own claims on the split, including if a window breaks while descending.
  const driverWindows = new Map();
  function driverSide(c, other) {
    if (!other?.pos) return "FL";
    return (other.pos.x - c.pos.x) * Math.cos(c.heading) - (other.pos.z - c.pos.z) * Math.sin(c.heading) < 0 ? "FR" : "FL";
  }
  CBZ.cityDriverWindowAvailable = function (c, other) {
    if (!c?.group || c.dead || c.player || c._clearing || c._deferred || c._shed ||
        !occWanted(c) || occServiceRole(c) || c.model?.livery === "taxi") return false;
    const seat = c.occ?.seats[0], rig = doorRigOf(c);
    if (seat?.slot !== "driver" || seat.gone || seat.ped?.dead || seat.ped?.ko > 0 ||
        (!seat.ped && c.npcDriver) || !rig?.frontGlass) return false;
    const side = driverSide(c, other);
    return !!(rig.frontGlass & (side === "FL" ? 1 : 2)) && !c._parts?.doors?.[side] &&
      !CBZ.carDoorOpenT(c, side) && !CBZ.carGlass?.isBroken(c, "door_" + side);
  };

  // Each loft section has an upper edge and a sill at the same longitudinal
  // station. Follow that section's own rake as the edge travels down, clipping
  // the short front corners first. Never edit the fleet's shared geometry.
  function windowTracks(mesh) {
    const pos = mesh.geometry.attributes.position, tracks = [];
    let travel = 0;
    for (let i = 0; i < pos.count; i++) {
      let low = i;
      for (let j = 0; j < pos.count; j++) {
        if (Math.abs(pos.getZ(j) - pos.getZ(i)) < .0001 && pos.getY(j) < pos.getY(low)) low = j;
      }
      if (low === i) continue;
      const h = pos.getY(i) - pos.getY(low);
      travel = Math.max(travel, h);
      tracks.push({ i, h, x:pos.getX(i), y:pos.getY(i), slope:(pos.getX(low) - pos.getX(i)) / h });
    }
    return { tracks, travel };
  }
  function restWindow(w) {
    driverWindows.delete(w.car);
    w.mesh.geometry = w.original;
    w.mesh.visible = !w.mesh.userData._cbzBroken;
    w.moving.dispose();
    w.rig._windowDown = false;
    rigSplit(w.rig);
    if (w.neck && !w.ped.dead && w.ped.char?.neck === w.neck) w.neck.rotation.y = w.yaw;
  }
  CBZ.cityDriverWindow = function (c, down, other) {
    const old = driverWindows.get(c);
    if (old) { old.down = !!down; return true; }
    if (!down || !CBZ.cityDriverWindowAvailable(c, other)) return false;
    wakeCar(c);
    const rig = doorRigOf(c), side = driverSide(c, other), leaf = CBZ.carDoorGroup(c, side);
    const mesh = leaf?.children.find(m => m.userData.carGlass);
    if (!mesh?.visible || leaf._off || !rig.shut[0]?.parent) return false;
    const { tracks, travel } = windowTracks(mesh);
    if (travel < .08) return false;
    const ped = CBZ.carOccupantsReal(c, "driver")[0];
    if (!ped?.group || ped.inCar !== c || ped.group.parent !== seatFrame(c)) return false;
    const original = mesh.geometry, moving = original.clone();
    moving.attributes.position.setUsage(THREE.DynamicDrawUsage);
    moving.computeBoundingSphere();
    const neck = ped.char?.neck;
    driverWindows.set(c, { car:c, world:CBZ.city?.arena, rig, leaf, mesh, original, moving, tracks, travel, ped, neck,
      yaw:neck?.rotation.y || 0, side:side === "FL" ? 1 : -1, t:0, age:0, down:true });
    rig._windowDown = true;
    rigSplit(rig);
    return true;
  };
  CBZ.onUpdate(38.43, function (dt) {
    if (!driverWindows.size) return;
    for (const w of driverWindows.values()) {
      const c = w.car, p = w.ped;
      if (c.dead || c.player || c._clearing || c._sleep || !c.group?.parent || doorRigOf(c) !== w.rig ||
          w.leaf._off || w.mesh.userData._cbzBroken || p.dead || p.inCar !== c || p._occSeat?.gone ||
          CBZ.city?.arena !== w.world || g.mode !== (c._world || "city")) { restWindow(w); continue; }
      w.age += dt;
      if (p.ko > 0 || w.leaf._cbzOpenT > .002) w.down = false;
      const t = Math.max(0, Math.min(1, w.t + dt * (w.down ? 1 / .85 : -1 / .95)));
      if (!t && !w.down) { restWindow(w); continue; }
      if (t !== w.t) {
        w.t = t;
        // Hide the entire lowered pane, leaving its full template for repairs.
        w.mesh.visible = t < 1;
        w.mesh.geometry = t < 1 ? w.moving : w.original;
        if (t < 1) {
          const pos = w.moving.attributes.position, drop = w.travel * t * t * (3 - 2 * t);
          for (const r of w.tracks) {
            const dy = Math.min(drop, r.h);
            pos.setXY(r.i, r.x + r.slope * dy, r.y - dy);
          }
          pos.needsUpdate = true;
        }
      }
      // Glance across while stopped, acknowledge the offer with a short nod,
      // then watch the road. Never move the seat or the hands on the wheel.
      if (w.neck && p.char?.neck === w.neck && !(p.ko > 0)) {
        const k = w.down ? Math.min(1, w.age * 3, Math.max(0, (2.65 - w.age) * 2)) : 0;
        const gaze = w.side * k * Math.max(.24, 1.16 - Math.abs(c.v || 0) * .09);
        const r = w.neck.rotation;
        r.y += (w.yaw + gaze - r.y) * (1 - Math.exp(-9 * dt));
        if (k && w.age > .83 && w.age < 1.32) r.x = .18 * Math.sin(Math.PI * (w.age - .83) / .49);
      }
    }
  });
  /* THE BOOT LID / TAILGATE (playercars.js loftLid, city/cartrunk.js). The
     spec is the lid group's userData.carLid (kind, hinge, the cut, the trunk
     box under it); null = a body with no lid (a coupe's engine cover, a bike,
     a van's hold, a pickup's open bed). A visual that was never baked (a
     restyled player car) keeps its lid live in the tree: posed in place. */
  function liveLid(car) {
    const grp = car && (car.group || car);
    const vis = grp && grp.userData ? (grp.userData.carVisual || grp) : null;
    if (!vis || !vis.children) return null;
    for (let i = 0; i < vis.children.length; i++) {
      const o = vis.children[i];
      if (o.userData && o.userData.carLid) return o;
    }
    return null;
  }
  function lidOf(car) {
    const rig = doorRigOf(car);
    if (rig) return rig.lid || null;
    return liveLid(car);
  }
  CBZ.carLid = function (car) {
    const rig = doorRigOf(car);
    if (rig && rig._lazy && !rig._made) return rig._lidSpec;
    const g = lidOf(car);
    return g ? g.userData.carLid : null;
  };
  CBZ.carLidGroup = function (car) { return lidOf(car); };
  CBZ.carLidOpenT = function (car) { const rig = doorRigOf(car); if (rig && rig._lazy && !rig._made) return 0; const g = lidOf(car); return g ? (g._cbzOpenT || 0) : 0; };
  // t 0 = shut, 1 = up. Unlike a door it STAYS where it is put: nobody's
  // sweep shuts a trunk lid, its owner (cartrunk.js) does.
  CBZ.carLidPose = function (car, t) {
    if (car && car._proxy) wakeCar(car);
    const g = lidOf(car);
    if (!g) return false;
    t = Math.max(0, Math.min(1, +t || 0));
    g._cbzOpenT = t;
    g.rotation.x = (g.userData.carLid.openRx || 1.2) * t;
    const rig = doorRigOf(car);
    if (rig && rig.lid === g) rigSplit(rig);
    return true;
  };
  // the live door leaf group (hinge origin, swings with carDoorPose), or null
  CBZ.carDoorGroup = function (car, id) {
    const rig = doorRigOf(car);
    if (!rig) return null;
    for (let i = 0; i < rig.doors.length; i++) if (rig.doors[i].userData.carDoor.id === id) return rig.doors[i];
    return null;
  };
  CBZ.carDoorOpenT = function (car, id) {
    const rig = doorRigOf(car);
    if (!rig) return null;
    if (rig._lazy && !rig._made) { for (let i = 0; i < rig._specs.length; i++) if (rig._specs[i].id === id) return 0; return null; }
    for (let i = 0; i < rig.doors.length; i++) if (rig.doors[i].userData.carDoor.id === id) return rig.doors[i]._cbzOpenT || 0;
    return null;
  };

  // ---- HOLE-PROOFING (USER-FILMED BUG: "some cars have weird holes in them").
  //      Systematic, not per-model — runs on every visual BEFORE batching:
  //      • deck slabs (hood/trunk breaks, tonneau, roof caps) ride the body
  //        prism's SLOPING nose/tail, so their leading edge floats with an open
  //        slit under it → extend the box DOWN into the hull (the buried part
  //        is invisible; the exposed part reads as a proper panel edge).
  //      • racing stripes were authored ~0.19 above the hood line → settle
  //        them onto the deck and skirt them down a touch.
  //      • every other thin box (door seams, plates, lamps, glass slabs) gets
  //        a few cm of epsilon-overlap on its thin axes so abutting panels
  //        interpenetrate — backface culling can no longer show daylight
  //        through an exact-contact seam at grazing angles.
  //      Touches mesh.scale/position only (geometries are shared caches), and
  //      everything still merges into the same per-material buckets.
  function extendBoxDown(mesh, by) {
    const p = mesh.geometry.parameters, h = p.height;
    by = Math.min(by, mesh.position.y - h / 2 - 0.12);   // never punch below the floor pan
    if (by <= 0) return;
    mesh.scale.y *= (h + by) / h;
    mesh.position.y -= by / 2;                            // top edge stays put, bottom drops
  }
  function sealSeams(root, dims) {
    const hullW = (dims && dims.width) || 2;
    for (const o of root.children) {
      if (!o.geometry || !o.material || Array.isArray(o.material)) continue;
      if (o.userData && o.userData.playerWheel) continue;
      // A CABIN PANEL IS AUTHORED, NOT APPROXIMATE. Hole-proofing inflates
      // thin boxes and skirts wide flat ones downward, which is right for
      // exterior panel work and wrong inside a room: it would hang the
      // headliner 0.45 m into the cabin and eat the SCREEN LAW gap between a
      // display and its bezel. playercars.js's dressCabin marks the pieces
      // whose dimensions ARE the design.
      if (o.userData && o.userData.noSeal) continue;
      const p = o.geometry.parameters;
      if (!p || p.width == null || p.height == null || p.depth == null) continue;   // boxes only
      const flat = !o.rotation.x && !o.rotation.y && !o.rotation.z;
      // wide flat deck panel narrower than the hull → skirt it into the body
      if (flat && p.height <= 0.1 && p.width >= 1 && p.width < hullW && p.depth >= 0.4) {
        extendBoxDown(o, 0.45);
        continue;
      }
      // long thin hood stripe floated above the deck → settle + skirt
      if (flat && p.height <= 0.03 && p.width <= 0.3 && p.depth >= 2) {
        o.position.y -= 0.19;
        extendBoxDown(o, 0.18);
        continue;
      }
      if (p.width <= 0.09) o.scale.x *= (p.width + 0.04) / p.width;
      if (p.height <= 0.09) o.scale.y *= (p.height + 0.04) / p.height;
      if (p.depth <= 0.09) o.scale.z *= (p.depth + 0.04) / p.depth;
    }
  }
  // ONE dark interior shell + floor pan per car: whatever hairline seam
  // survives now shows a dark cabin/undercarriage instead of seeing clean
  // through the body from a low camera. It reuses the darkest opaque material
  // the car ALREADY draws, so it merges into that existing bucket — zero extra
  // draw calls, one extra source box (the allowed budget).
  function addInteriorShell(root, dims, fallbackMat) {
    const sw = ((dims && dims.width) || 2) * 0.78;
    const top = (dims && dims.shellTop) || (((dims && dims.height) || 1.5) * 0.55);
    const sd = ((dims && dims.length) || 4.4) * 0.78;
    let donor = null, lum = 9;
    for (const o of root.children) {
      const m = o.material;
      if (!o.geometry || !m || Array.isArray(m) || (o.userData && o.userData.playerWheel)) continue;
      if (!m.color || m.color.r == null) continue;
      if (m.transparent) continue;   // REAL GLASS: never build the opaque shell from a see-through pane
      // skip lamps: judge by actual GLOW (emissive luminance × intensity) —
      // dark trim has default intensity 1 but a black emissive, so it passes.
      const glow = m.emissive && m.emissive.r != null
        ? (m.emissive.r + m.emissive.g + m.emissive.b) * (m.emissiveIntensity == null ? 1 : m.emissiveIntensity) : 0;
      if (glow > 0.8) continue;
      const l = m.color.r + m.color.g + m.color.b;
      if (l < lum) { lum = l; donor = o; }
    }
    const m = donor ? donor.material : fallbackMat;
    if (!m || top - 0.14 <= 0.05) return;
    function block(depth, z) {
      if (depth <= 0.06) return;
      const b = boxMesh(sw, top - 0.14, depth, m);
      b.position.set(0, (top + 0.14) / 2, z);
      if (donor) { b.castShadow = donor.castShadow; b.receiveShadow = donor.receiveShadow; }
      root.add(b);
    }
    /* THE SHELL MUST NOT EAT THE ROOM.
       This one box exists to stop a low camera seeing daylight through a
       hairline panel seam, and for a car with no interior that was free. It is
       not free any more: its top sits at ~0.55·H, i.e. ABOVE a driver's hip
       point, so a solid slab through the middle of the car would bury the
       seats, the console and the seated body from the chest down and leave a
       flat dark plane where the footwell should be in first person.
       A cabin that publishes its own z-extent gets the shell in TWO pieces,
       nose and tail, and keeps its floor pan + door cards + bulkheads (which
       playercars.js's dressCabin builds, and which seal the room properly
       rather than by filling it). No cabin published → the single box, exactly
       as before, so the legacy box rig and every open frame are untouched. */
    const ci = root.userData && root.userData.cabinInfo;
    const hs = root.userData && root.userData.holdSpec;
    const carve = ci && ci.dressed && ci.zFront != null && ci.zRear != null;
    const half = sd / 2;
    // (a body with a hold and no cabin: the block stops at the hold's own forward wall)
    const holdF = hs && hs.floor ? Math.min(half, +hs.floor.z + Math.abs(+hs.floor.d) / 2) : null;
    if (!carve) {
      if (holdF == null) block(sd, 0);
      else block(half - holdF, (half + holdF) / 2);
      return;
    }
    const zF = Math.min(half, Math.max(-half, ci.zFront));
    const zR = Math.min(half, Math.max(-half, ci.zRear));
    block(half - zF, (half + zF) / 2);        // nose block, ahead of the windscreen
    /* A WALK-IN HOLD IS A ROOM, AND THE TAIL BLOCK WOULD FILL IT.
       Exactly the fault the paragraph above describes, one body back: on a van
       the published cabin covers only the CAB, so `zRear` sits at the cargo
       box's front face and the tail block is a solid dark slab spanning the
       whole load space from 0.14 m to 0.55·H. That was free when the box was a
       painted slab. It is not free now — it would bury the deck, the duffels
       and anybody standing on them, and the first plate of this feature would
       have photographed a black wall.
       Skipping it costs nothing the block was there to buy: its ONLY job is to
       stop a low camera seeing daylight through a hairline panel seam, and a
       hold is five real panels with real thickness, which seals the tail
       properly rather than by filling it. Same argument, same shape, as the
       cabin carve itself. */
    if (hs) return;
    block(zR + half, (zR - half) / 2);        // tail block, behind the backlight
  }

  function addWheels(grp, halfTrack, wz, r) {
    const wmat = vmat("tire", 0x131417, { emissive: 0x060708, ei: 0.2 });   // shiny rubber
    const rmat = vmat("rim", 0xc2c9d1, { emissive: 0x20242a, ei: 0.3 });     // bright alloy
    const rim = buildRimGeo();
    [[halfTrack, wz, -1], [-halfTrack, wz, 1], [halfTrack, -wz, -1], [-halfTrack, -wz, 1]].forEach(([wx, wzz, out]) => {
      const wh = new THREE.Mesh(WHEEL_GEO, wmat);
      wh.rotation.z = Math.PI / 2; wh.position.set(wx, r, wzz);
      wh.scale.set(r / 0.45, 1, r / 0.45); wh.castShadow = false; grp.add(wh);   // blob shadows ground cars
      // alloy rim proud of the OUTboard tyre face (sign per side keeps it facing out)
      const rd = new THREE.Mesh(rim, rmat);
      rd.rotation.z = out * Math.PI / 2;
      rd.position.set(wx, r, wzz);
      rd.scale.set(r / 0.45, 1, r / 0.45);
      rd.position.x += out * 0.13 * (r / 0.45);   // push the face outboard a touch
      rd.castShadow = false; grp.add(rd);
    });
  }

  // headlights (front, pale) + taillights (rear, red), as small emissive bars.
  // Colours/emissives are kept EXACTLY as before (the brake-light + crash dead-
  // lamp detectors key off these specific values); vmat just adds the glossy lens.
  function addLights(grp, w, hullTopY, frontZ, rearZ) {
    const head = vmat("lightFront", 0xeaf6ff, { emissive: 0xbfe6ff, ei: 0.85 });
    const tail = vmat("lightTail", 0xff3038, { emissive: 0xff2630, ei: 0.8 });
    const lx = w * 0.34;
    [lx, -lx].forEach((hx) => {
      const hl = boxMesh(0.4, 0.18, 0.06, head);
      hl.position.set(hx, hullTopY, frontZ + 0.02); grp.add(hl);
    });
    const tl = boxMesh(w * 0.86, 0.16, 0.07, tail);
    tl.position.set(0, hullTopY, rearZ - 0.02); grp.add(tl);
  }

  // ---- BRAKE LIGHTS -------------------------------------------------------
  // All tail lamps in the fleet use a handful of SHARED red-emissive materials
  // (cmat / playercars' sharedMat are cached singletons). We lazily build ONE
  // bright "braking" counterpart per distinct tail material (a pool of ~2-3 for
  // the entire city, ever) and flip a car's tail meshes between the two by
  // pointer when its braking state changes. Zero clones per car, zero per-frame
  // material work, and the merged-mesh part structure is untouched.
  const _brakeMats = new Map();           // tail material -> bright counterpart
  function isTailMat(m) {
    // A tail lamp = STRONG red emissive (the glow), regardless of the lens BODY
    // colour. carfx gives lamps a realistic DARK lens (color.r≈0.13) lit by a
    // bright emissive, so the old `color.r>0.78` clause (which assumed a bright
    // red body) wrongly rejected every carfx tail and broke brake lights. We now
    // key purely off the emissive: high red, low green/blue. This still excludes
    // headlights (pale-white emissive → green/blue high) and body PAINT (whose
    // emissive is a dim fraction of its colour, ~0.04-0.2 r, well under 0.78).
    if (!m || !m.emissive || m.emissive.r == null) return false;
    return m.emissive.r > 0.78 && m.emissive.g < 0.45 && m.emissive.b < 0.5;
  }
  function brakeMatFor(tailMat) {
    let b = _brakeMats.get(tailMat);
    if (!b) {
      b = tailMat.clone ? tailMat.clone() : tailMat;
      if (b !== tailMat) {
        if (b.color && b.color.setHex) b.color.setHex(0xff4a52);
        if (b.emissive && b.emissive.setHex) b.emissive.setHex(0xff0d18);
        b.emissiveIntensity = CBZ.carBrakeGlow || 2.2;      // (at night the tail lamps are up to 2.3 themselves: city/carlamps.js)
        b._shared = true;                 // never disposed by clearCars
      }
      _brakeMats.set(tailMat, b);
    }
    return b;
  }
  function tagTailMeshes(c) {
    const grp = c.group; if (!grp || !grp.traverse) return;
    const list = [];
    grp.traverse(function (o) {
      const m = o.material;
      if (m && !Array.isArray(m) && isTailMat(m)) { o._tailMat = m; list.push(o); }
    });
    c._tailMeshes = list;
    const v = grp.userData && grp.userData.carVisual; c._tailVisual = v ? v.id : null;      // (which body, not the body: it kept the old one)
    c._brakeOn = false;
  }
  function setBrake(c, on) {
    on = !!on;
    if (!c._tailMeshes) { c._brakeOn = on; return; }          // (no body: carinstances.js carForms lights them)
    // the [C] style-cycler can rebuild the visual under us — re-tag and re-apply
    const vis = (c.group && c.group.userData && c.group.userData.carVisual) || null;
    if ((vis ? vis.id : null) !== c._tailVisual) tagTailMeshes(c);
    if (c._brakeOn === on) return;
    c._brakeOn = on;
    for (let i = 0; i < c._tailMeshes.length; i++) {
      const mesh = c._tailMeshes[i];
      mesh.material = on ? brakeMatFor(mesh._tailMat) : mesh._tailMat;
    }
  }

  CBZ.carSetBrake = setBrake;
  CBZ.carBrakeMats = _brakeMats; CBZ.carBrakeMat = brakeMatFor;

  // tinted-glass greenhouse: a thin windshield slab + two side-window slabs
  // wrapped around the cabin so the cabin reads as a windowed passenger box.
  function addGlass(grp, cabinW, cabinD, cabinY, cabinH, raked) {
    // keep the tint colour (crash frost-glass detector keys off it); vmat adds gloss.
    const glass = vmat("glass", 0x16242e, { emissive: 0x0a151c, ei: 0.45 });
    const half = cabinD / 2;
    // windshield (front, raked back) + rear glass
    const wsW = cabinW * 0.9;
    [half + 0.01, -half - 0.01].forEach((zz, i) => {
      const gw = boxMesh(wsW, cabinH * 0.7, 0.05, glass);
      gw.position.set(0, cabinY, zz);
      gw.rotation.x = (i === 0 ? -1 : 1) * (raked ? 0.5 : 0.32);
      grp.add(gw);
    });
    // side windows
    [cabinW / 2 + 0.005, -cabinW / 2 - 0.005].forEach((xx) => {
      const sw = boxMesh(0.04, cabinH * 0.6, cabinD * 0.84, glass);
      sw.position.set(xx, cabinY, 0); grp.add(sw);
    });
  }

  // ---- REAL-GLASS CABIN FURNITURE (box rig) -------------------------------
  // With the shared vehicle glass genuinely transparent, an empty greenhouse
  // reads as a hollow shell. Give the legacy box rig a legible interior: two
  // front seat backs, a rear bench back, a dash slab and a steering wheel.
  // Everything reuses the trim material, so it all merges into the trim
  // bucket that already exists on every car — zero extra draw calls.
  function addCabinFurniture(grp, roofW, roofH, roofD, roofY, roofZ, trim) {
    if (CBZ.CONFIG && CBZ.CONFIG.VEHICLE_REAL_GLASS === false) return;
    const seatY = roofY - roofH * 0.12;
    [0.34, -0.34].forEach(function (sx) {
      const back = boxMesh(0.5, roofH * 0.62, 0.12, trim);
      back.position.set(sx * roofW, seatY, roofZ - roofD * 0.06); grp.add(back);
    });
    const bench = boxMesh(roofW * 0.74, roofH * 0.52, 0.12, trim);
    bench.position.set(0, seatY - roofH * 0.05, roofZ - roofD * 0.36); grp.add(bench);
    const dash = boxMesh(roofW * 0.8, 0.14, 0.28, trim);
    dash.position.set(0, roofY - roofH * 0.22, roofZ + roofD * 0.4); grp.add(dash);
    const wheel = boxMesh(0.3, 0.24, 0.05, trim);
    wheel.position.set(0.34 * roofW, roofY - roofH * 0.2, roofZ + roofD * 0.26);
    wheel.rotation.x = -0.55; grp.add(wheel);
  }

  // ---- VISIBLE OCCUPANTS ---------------------------------------------------
  // Sculpted seated humans merged into ONE shared vertex-coloured BufferGeometry
  // per (role, variant, seatPose) + ONE shared bodyMat material: 1 draw call
  // awake and 100% poolable by carinstances.js. Reuses CBZ.human.geometry
  // (head/neck/ears/nose, hair, brows, lips, beards) and CBZ.headwear.geometry
  // (police peaked cap, SWAT ballistic helmet, caps, beanies) so every driver
  // and passenger matches the game's real walking people instead of box blocks.
  const OCC_SKINS = [0xebc9ba, 0xdeb6a1, 0xcc9e84, 0xb8896c, 0x9a6e53, 0x79543f, 0x5f4131, 0x4b3428];
  const OCC_HAIRS = [0x161413, 0x2a1d16, 0x4a3121, 0x64432c, 0x8b6e47, 0xb59663, 0x6a301d, 0x8a857d];
  // 24 distinct grounded civilian commuter profiles (13 male, 11 female)
  const OCC_CIV_PROFILES = [
    { f: "m", sk: 0, hr: 1, hs: "swept", br: null,        out: "blazer",  c1: 0x2c323b, c2: 0xe6e8ec, tie: 0x7a242b, pn: 0x22262e, sh: "aviator" },
    { f: "f", sk: 1, hr: 2, hs: "waves", br: null,        out: "jacket",  c1: 0x9b7956, c2: 0x1e2126, tie: 0,        pn: 0x262930 },
    { f: "m", sk: 5, hr: 0, hs: "fade",  br: "goatee",    out: "jacket",  c1: 0x1e2024, c2: 0xbec3ca, tie: 0,        pn: 0x263242, sh: "wayfarer" },
    { f: "f", sk: 3, hr: 0, hs: "straight", br: null,        out: "collar",  c1: 0x2d4a6b, c2: 0xe8eaee, tie: 0,        pn: 0x242933 },
    { f: "m", sk: 2, hr: 3, hs: "messy", br: null,        out: "hoodie",  c1: 0x6b282e, c2: 0x542025, tie: 0,        pn: 0x2a2f38 },
    { f: "f", sk: 6, hr: 0, hs: "braids", br: null,        out: "blazer",  c1: 0xcfc4b2, c2: 0x1f2228, tie: 0,        pn: 0x23252a, sh: "wayfarer" },
    { f: "m", sk: 4, hr: 0, hs: "curly", br: "full",      out: "jacket",  c1: 0x3b4d3b, c2: 0xdedbd4, tie: 0,        pn: 0x2d2b28, hat: "ballcap", hc: 0x263128 },
    { f: "f", sk: 0, hr: 5, hs: "long",  br: null,        out: "sweater", c1: 0x5c7564, c2: 0xe6e4de, tie: 0,        pn: 0x2f3b4c },
    { f: "m", sk: 1, hr: 7, hs: "slick", br: "moustache", out: "blazer",  c1: 0x243044, c2: 0xd4e0ee, tie: 0x1d2b44, pn: 0x1d2432 },
    { f: "f", sk: 4, hr: 1, hs: "lowbun", br: null,        out: "jacket",  c1: 0x56354d, c2: 0xe5dfd9, tie: 0,        pn: 0x242329, sh: "aviator" },
    { f: "m", sk: 6, hr: 0, hs: "buzz",  br: null,        out: "collar",  c1: 0x3f4c5c, c2: 0x2d3744, tie: 0,        pn: 0x292d33 },
    { f: "f", sk: 2, hr: 6, hs: "curls", br: null,        out: "blazer",  c1: 0x2d3036, c2: 0xa4543d, tie: 0,        pn: 0x24262b },
    { f: "m", sk: 0, hr: 4, hs: "short", br: "full",      out: "jacket",  c1: 0x364d6b, c2: 0xe4e2dc, tie: 0,        pn: 0x2d333c, hat: "beanie", hc: 0x383c42 },
    { f: "f", sk: 5, hr: 0, hs: "afro",  br: null,        out: "collar",  c1: 0x8e6b3e, c2: 0x765731, tie: 0,        pn: 0x292c34 },
    { f: "m", sk: 3, hr: 1, hs: "receding", br: "goatee",    out: "tee",     c1: 0x38424d, c2: 0x2c343d, tie: 0,        pn: 0x28323e, sh: "wayfarer" },
    { f: "f", sk: 1, hr: 4, hs: "bob",   br: null,        out: "sweater", c1: 0x23262c, c2: 0x1c1e24, tie: 0,        pn: 0x2f3542, sh: "aviator" },
    { f: "m", sk: 7, hr: 0, hs: "cornrows", br: null,        out: "hoodie",  c1: 0x2f3b49, c2: 0x232d38, tie: 0,        pn: 0x22252b },
    { f: "f", sk: 0, hr: 2, hs: "pony",  br: null,        out: "jacket",  c1: 0x40546c, c2: 0xe7e5df, tie: 0,        pn: 0x29323e },
    { f: "m", sk: 2, hr: 1, hs: "short", br: null,        out: "jacket",  c1: 0x705842, c2: 0x364556, tie: 0,        pn: 0x2b2d30, hat: "ballcap", hc: 0x1f2836 },
    { f: "f", sk: 3, hr: 1, hs: "long",  br: null,        out: "blazer",  c1: 0x3b4840, c2: 0xe8e4dc, tie: 0,        pn: 0x26292d },
    { f: "m", sk: 5, hr: 0, hs: "fade",  br: "full",      out: "sweater", c1: 0x2d4c3e, c2: 0xe3e5e8, tie: 0,        pn: 0x25282e },
    { f: "f", sk: 7, hr: 0, hs: "pixie", br: null,        out: "collar",  c1: 0x7d3a3a, c2: 0x662e2e, tie: 0,        pn: 0x242830 },
    { f: "m", sk: 1, hr: 3, hs: "curly", br: "goatee",    out: "collar",  c1: 0x526478, c2: 0x415061, tie: 0,        pn: 0x2e2c29, sh: "aviator" },
    { f: "f", sk: 2, hr: 5, hs: "bob",   br: null,        out: "hoodie",  c1: 0x4d435e, c2: 0x3c344a, tie: 0,        pn: 0x262933 },
  ];
  // Service & commercial uniform profiles (never bright civilian shirts on service units)
  const OCC_SVC_PROFILES = {
    swat: [
      { f: "m", sk: 1, hr: 0, hs: "buzz", br: null, out: "swat", c1: 0x1b1f25, c2: 0x13161b, pn: 0x14171c, hat: "ballistic", hv: "swat", hc: 0x1a1e24, gog: true, bala: true, glove: 0x16191e },
      { f: "m", sk: 4, hr: 0, hs: "buzz", br: null, out: "swat", c1: 0x1d2128, c2: 0x14181e, pn: 0x15181d, hat: "ballistic", hv: "swat", hc: 0x1c2026, gog: true, bala: true, glove: 0x16191e },
    ],
    police: [
      { f: "m", sk: 1, hr: 1, hs: "buzz",  br: null,        out: "police", c1: 0x1c2d4a, c2: 0x132036, tie: 0x12151b, pn: 0x141f33, hat: "peaked", hv: "police", hc: 0x182640, sh: "aviator" },
      { f: "m", sk: 5, hr: 0, hs: "buzz",  br: "moustache", out: "police", c1: 0x1c2d4a, c2: 0x132036, tie: 0x12151b, pn: 0x141f33, hat: "peaked", hv: "police", hc: 0x182640 },
      { f: "f", sk: 2, hr: 2, hs: "bun",   br: null,        out: "police", c1: 0x1c2d4a, c2: 0x132036, tie: 0x12151b, pn: 0x141f33, hat: "peaked", hv: "police", hc: 0x182640, sh: "aviator" },
      { f: "m", sk: 3, hr: 1, hs: "buzz",  br: null,        out: "police", c1: 0x1c2d4a, c2: 0x132036, tie: 0x12151b, pn: 0x141f33, hat: "peaked", hv: "police", hc: 0x182640 },
    ],
    fire: [
      { f: "m", sk: 1, hr: 2, hs: "buzz", br: "moustache", out: "fire", c1: 0x202329, c2: 0xd4dc36, pn: 0x191c22, fireHelm: 0xb41e1e, glove: 0x292622 },
      { f: "m", sk: 4, hr: 0, hs: "buzz", br: null,        out: "fire", c1: 0x202329, c2: 0xd4dc36, pn: 0x191c22, fireHelm: 0xb41e1e, glove: 0x292622 },
      { f: "f", sk: 0, hr: 3, hs: "bun",  br: null,        out: "fire", c1: 0x202329, c2: 0xd4dc36, pn: 0x191c22, fireHelm: 0xb41e1e, glove: 0x292622 },
    ],
    ambulance: [
      { f: "m", sk: 2, hr: 1, hs: "short", br: null,       out: "ems", c1: 0x1b2b45, c2: 0xcfd936, pn: 0x152034 },
      { f: "f", sk: 0, hr: 2, hs: "pony",  br: null,       out: "ems", c1: 0x1b2b45, c2: 0xcfd936, pn: 0x152034 },
      { f: "m", sk: 5, hr: 0, hs: "buzz",  br: null,       out: "ems", c1: 0x1b2b45, c2: 0xcfd936, pn: 0x152034 },
    ],
    armored: [
      { f: "m", sk: 3, hr: 0, hs: "buzz", br: "goatee",    out: "armored", c1: 0x253244, c2: 0x171b22, pn: 0x171d27, hat: "ballcap", hc: 0x192230, sh: "wayfarer" },
      { f: "m", sk: 1, hr: 1, hs: "buzz", br: null,        out: "armored", c1: 0x253244, c2: 0x171b22, pn: 0x171d27, hat: "ballcap", hc: 0x192230 },
    ],
    taxi: [
      { f: "m", sk: 3, hr: 0, hs: "short", br: "moustache", out: "collar", c1: 0x3b4859, c2: 0x2c3645, pn: 0x25282e, hat: "ballcap", hc: 0x242830 },
      { f: "m", sk: 5, hr: 0, hs: "buzz",  br: null,        out: "jacket", c1: 0x3a3632, c2: 0xd9d7d0, pn: 0x23262b, sh: "aviator" },
      { f: "f", sk: 2, hr: 1, hs: "pony",  br: null,        out: "jacket", c1: 0x364a5e, c2: 0xe3e1db, pn: 0x262930 },
      { f: "m", sk: 1, hr: 7, hs: "short", br: "full",      out: "collar", c1: 0x4c4438, c2: 0x3a342b, pn: 0x272a30 },
    ],
    trucker: [
      { f: "m", sk: 1, hr: 3, hs: "buzz",  br: "full",      out: "jacket", c1: 0x5c4a38, c2: 0x7c342e, pn: 0x293342, hat: "ballcap", hc: 0x2f3b4a },
      { f: "m", sk: 4, hr: 0, hs: "short", br: "moustache", out: "collar", c1: 0x3b4754, c2: 0x2d3742, pn: 0x252930, hat: "ballcap", hc: 0x26292e, sh: "aviator" },
      { f: "m", sk: 2, hr: 1, hs: "buzz",  br: "goatee",    out: "hoodie", c1: 0x363b42, c2: 0x2a2e34, pn: 0x252a33, hat: "beanie",  hc: 0x2b3036 },
    ],
  };
  // Vehicles that MUST NEVER be populated by random civilian street peds.
  // Checked by both runtime flags and model/style metadata (since addOccupants
  // runs inside cityMakeCar before callers attach _swatVan / _patrolCar / etc.).
  function occServiceRole(c, body) {          // (body: the look he will have, for a car that has none yet)
    if (!c) return null;
    const m = c.model || {}, grp = body || c.group;
    const ds = m.detailStyle || (grp && grp.userData && grp.userData.carStyle) || "";
    if (c._swatVan || ds === "bearcat" || m.livery === "swat") return "swat";
    if (c._patrolCar || c._cruiser || c._rbBar || m.livery === "police" ||
        ds === "interceptor" || ds === "pursuit") return "police";
    if (ds === "firetruck" || m.livery === "fire") return "fire";
    if (c._emergency || ds === "ambulance" || m.livery === "ambulance") return "ambulance";
    if (c.armoredTruck || m.armoredTruck || ds === "armored" || m.designStyle === "armored") return "armored";
    if (c._driveby || c._motorcade || c._military || c._cineLocked || c._raceCar || c._custodyUnit || c._towTruck) return "crew";
    return null;
  }
  CBZ.carServiceRole = occServiceRole;   // police.js: is this car a police unit
  function occVisualHint(c, body) {
    if (!c) return null;
    const m = c.model || {}, grp = body || c.group;
    const ds = m.detailStyle || (grp && grp.userData && grp.userData.carStyle) || "";
    if (m.livery === "taxi" || m.designStyle === "cab") return "taxi";
    if (ds === "semi" || ds === "tanker" || ds === "van") return "trucker";
    return null;
  }
  const OCC_GEOS = new Map();
  let OCC_MAT = null;
  function occMat() {
    if (!OCC_MAT) {
      // Match character.js's exact human lighting curve (CBZ.bodyMat / CBZ_LOOK)
      // with ZERO flat-grey emissive wash — dark hair, navy uniforms, and matte
      // SWAT helmets stay rich and crisp while skin tones read true through glass.
      if (CBZ.bodyMat) {
        OCC_MAT = CBZ.bodyMat(0xffffff, { vc: true });
      } else {
        OCC_MAT = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
        if (CBZ.lookMat) CBZ.lookMat(OCC_MAT);
      }
      OCC_MAT._shared = true;
    }
    return OCC_MAT;
  }
  // Scratch helpers for building merged anatomical seated human geometries
  const _occM4b = new THREE.Matrix4(), _occM3 = new THREE.Matrix3();
  const _occQ = new THREE.Quaternion(), _occE = new THREE.Euler(), _occV = new THREE.Vector3();
  const _occV2 = new THREE.Vector3(), _occV3 = new THREE.Vector3();
  const _occCol = new THREE.Color();
  const _occPrims = Object.create(null);
  function occPrim(key, mk) { return _occPrims[key] || (_occPrims[key] = mk()); }
  // the scratch one seated body is written into (occGeo): grown by doubling, kept
  let _occSP = new Float32Array(3 * 8192), _occSN = new Float32Array(3 * 8192), _occSC = new Float32Array(3 * 8192), _occSX = new Uint8Array(4 * 8192);
  let _occSI = new Uint32Array(3 * 8192), _occNV = 0, _occNI = 0;
  // what the seated bodies hold (CBZ.cityOccGeoStats): geometries cached, their vertices, triangles and bytes of arrays
  const OCC_STATS = CBZ.cityOccGeoStats = { geos: 0, vertices: 0, triangles: 0, bytes: 0 };
  function occGrowF(a, n) { const b = new Float32Array(Math.max(a.length * 2, n)); b.set(a.subarray(0, _occNV * 3)); return b; }
  // room for nv more vertices and ni more indices
  function occRoom(nv, ni) {
    const needV = (_occNV + nv) * 3;
    if (needV > _occSP.length) { _occSP = occGrowF(_occSP, needV); _occSN = occGrowF(_occSN, needV); _occSC = occGrowF(_occSC, needV); const b = new Uint8Array(_occSP.length / 3 * 4); b.set(_occSX.subarray(0, _occNV * 4)); _occSX = b; }
    if (_occNI + ni > _occSI.length) { const b = new Uint32Array(Math.max(_occSI.length * 2, _occNI + ni)); b.set(_occSI.subarray(0, _occNI)); _occSI = b; }
  }
  // one vertex: where, its normal, and its colour under the upward-hemisphere form shade
  // (gently deepens under-chin / under-arm crevices)
  // (X, at xi: what it is, world/materials.js bodyFx, which the one material reads: bare skin, and the brow, the lips and the
  // shade that are in a face's; none: plain cloth)
  function occVert(x, y, z, nx, ny, nz, r0, g0, b0, ao, X, xi) {
    const o = _occNV * 3, kShade = 1 - ao + ao * (0.5 + 0.5 * ny), q = _occNV * 4;
    if (X) { _occSX[q] = X[xi]; _occSX[q + 1] = X[xi + 1]; _occSX[q + 2] = X[xi + 2]; _occSX[q + 3] = X[xi + 3];
      if (X[xi + 3] > 60 && X[xi + 3] < 126) { _occSX[q + 1] = 0; _occSX[q + 3] = 128; }      // (the stitches of a cuff are drawn round its own arm, world/materials.js cbzHem: baked into the car it is plain cloth)
    } else _occSX[q] = _occSX[q + 1] = _occSX[q + 2] = _occSX[q + 3] = 0;
    _occSP[o] = x; _occSP[o + 1] = y; _occSP[o + 2] = z;
    _occSN[o] = nx; _occSN[o + 1] = ny; _occSN[o + 2] = nz;
    _occSC[o] = r0 * kShade; _occSC[o + 1] = g0 * kShade; _occSC[o + 2] = b0 * kShade;
    _occNV++;
  }
  function occShadeHex(hex, k) {
    _occCol.setHex(hex).multiplyScalar(k);
    _occCol.r = Math.min(1, _occCol.r); _occCol.g = Math.min(1, _occCol.g); _occCol.b = Math.min(1, _occCol.b);
    return _occCol.getHex();
  }
  // a pair of glasses as one shape, its colours in its corners: the one a crowd wears (entities/eyewear.js)
  function occSpecs(style, form) { const E = CBZ.eyewear; return E && E.STYLES[style] ? E.geometry(style, form, true) : null; }
  function occMat4(px, py, pz, rx, ry, rz, sx, sy, sz) {
    _occE.set(rx || 0, ry || 0, rz || 0, "YXZ");
    _occQ.setFromEuler(_occE);
    _occV.set(px || 0, py || 0, pz || 0);
    _occV2.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
    return new THREE.Matrix4().compose(_occV, _occQ, _occV2);
  }
  // Build a smoothly contoured seated human (real character.js head/hair/face
  // + headwear + sculpted anatomical torso/collar/outerwear/seatbelt +
  // separated legs + articulated driving/passenger arms & curled hands).
  function occGeo(variant, role, isDriver, seatSide, hint, only) {      // (only: the body if it is made, else its name)
    if (CBZ.stickLook && CBZ.stickSeatedGeo) return CBZ.stickSeatedGeo(variant);   // STICK CITY: a seated stickman (entities/stickman.js)
    const isDrv = isDriver !== false;
    const side = seatSide < 0 ? -1 : 1;
    const svcList = role && OCC_SVC_PROFILES[role];
    const hintList = !svcList && hint && OCC_SVC_PROFILES[hint];
    const list = svcList || hintList || OCC_CIV_PROFILES;
    const idx = ((variant | 0) & 0x7fffffff) % list.length;
    const poseTag = isDrv ? ("D" + (idx % 3)) : (side > 0 ? "PL" : "PR");
    const key = (svcList ? role : (hintList ? hint : "civ")) + ":" + idx + ":" + poseTag;
    let geo = OCC_GEOS.get(key);
    if (geo || only) return geo || key;

    const prof = list[idx];
    const fem = prof.f === "f";
    const form = fem ? "f" : "m";
    const skinHex = OCC_SKINS[prof.sk % OCC_SKINS.length];
    const hairHex = OCC_HAIRS[prof.hr % OCC_HAIRS.length];
    const topHex  = prof.c1;
    const innerHex = prof.c2 != null ? prof.c2 : occShadeHex(topHex, 0.78);
    const pantsHex = prof.pn != null ? prof.pn : 0x262a33;
    const gloveHex = prof.glove != null ? prof.glove : null;
    const outKind = prof.out || "jacket";

    /* WRITTEN ONCE, INTO SCRATCH, WITH THE SOURCE'S OWN TRIANGLES. A seated
       body is ~4,450 triangles of lofts, spheres, cylinders and the real
       head. It was pushed corner by corner into three plain arrays (40,000
       numbers each, grown by doubling, then copied into float arrays) with
       a small array made for every triangle: 470 KB kept for each body, one
       per profile and pose, and 9.5 MB of garbage to make it (measured in
       V8 under Node, this builder alone). Measured 2026-12-20 in the phone
       world: 41 of them built during one bombing run, 19.2 MB kept, the
       largest thing the run's cars added.
       A corner's position, normal and shade are functions of its source
       vertex alone, so a source with normals goes in vertex by vertex with
       its own index: the same triangles, in the same order, with the same
       numbers at every corner (tools/occ-geo-check.mjs: all 135 bodies, bit
       for bit), 153 KB a body and 1.8 MB of garbage (what is left is the
       lofts' and limbs' own source geometry).
       CBZ.CONFIG.OCC_GEO_INDEXED === false: the old corner-by-corner layout. */
    const indexed = !(CBZ.CONFIG && CBZ.CONFIG.OCC_GEO_INDEXED === false);
    _occNV = 0; _occNI = 0;
    // Push any indexed or non-indexed BufferGeometry transformed by m4, with
    // subtle normal-based micro-AO so recessed creases and under-chin read 3D.
    // (his skin, wherever it shows, is skin; kind "hair": darker where it is shut in; any other: cloth, whatever it lies on)
    const BARE = CBZ.skinRec ? CBZ.skinRec(0, 0, 0) : null;
    function pushGeo(src, m4, hex, aoStrength, kind) {
      if (!src || !src.attributes || !src.attributes.position) return;
      const fx = src.attributes.bodyFx && src.attributes.bodyFx.array, own = src.attributes.color && src.attributes.color.array, bare = hex === skinHex ? BARE : null, X = kind ? null : fx || bare;
      const tint = (v, c, k) => { if (own) return c * own[v * 3 + k]; if (kind === "hair" && fx) { const o = fx[v * 4] / 255; return Math.pow(c, 1 + 0.45 * o) * (1 - 0.62 * o); } return c; };
      const pa = src.attributes.position, na = src.attributes.normal, ix = src.index;
      const count = ix ? ix.count : pa.count;
      const flip = m4 ? m4.determinant() < 0 : false;
      if (m4) _occM3.getNormalMatrix(m4);
      _occCol.setHex(hex);
      const r0 = _occCol.r, g0 = _occCol.g, b0 = _occCol.b;
      const ao = aoStrength == null ? 0.10 : aoStrength;
      if (indexed && na) {
        const nv = pa.count, base = _occNV;
        occRoom(nv, count);
        for (let vi = 0; vi < nv; vi++) {
          _occV.fromBufferAttribute(pa, vi);
          if (m4) _occV.applyMatrix4(m4);
          _occV2.fromBufferAttribute(na, vi);
          if (m4) _occV2.applyMatrix3(_occM3).normalize();
          occVert(_occV.x, _occV.y, _occV.z, _occV2.x, _occV2.y, _occV2.z, tint(vi, r0, 0), tint(vi, g0, 1), tint(vi, b0, 2), ao, X, X === fx ? vi * 4 : 0);
        }
        for (let k = 0; k + 2 < count; k += 3) {
          const a1 = k + (flip ? 2 : 1), a2 = k + (flip ? 1 : 2);
          _occSI[_occNI++] = base + (ix ? ix.getX(k) : k);
          _occSI[_occNI++] = base + (ix ? ix.getX(a1) : a1);
          _occSI[_occNI++] = base + (ix ? ix.getX(a2) : a2);
        }
        return;
      }
      // corner by corner: a source with no normals takes its face's, and the old layout
      occRoom(count, count);
      for (let k = 0; k + 2 < count; k += 3) {
        const i0 = ix ? ix.getX(k) : k;
        const i1 = ix ? ix.getX(k + (flip ? 2 : 1)) : k + (flip ? 2 : 1);
        const i2 = ix ? ix.getX(k + (flip ? 1 : 2)) : k + (flip ? 1 : 2);
        // fallback face normal if geometry lacks normals
        let fnx = 0, fny = 1, fnz = 0;
        if (!na) {
          _occV.fromBufferAttribute(pa, i0);
          _occV2.fromBufferAttribute(pa, i1);
          _occV3.fromBufferAttribute(pa, i2);
          if (m4) { _occV.applyMatrix4(m4); _occV2.applyMatrix4(m4); _occV3.applyMatrix4(m4); }
          _occV2.sub(_occV); _occV3.sub(_occV);
          _occV2.cross(_occV3).normalize();
          fnx = _occV2.x; fny = _occV2.y; fnz = _occV2.z;
        }
        for (let t = 0; t < 3; t++) {
          const vi = t === 0 ? i0 : t === 1 ? i1 : i2;
          _occV.fromBufferAttribute(pa, vi);
          if (m4) _occV.applyMatrix4(m4);
          let nx, ny, nz;
          if (na) {
            _occV2.fromBufferAttribute(na, vi);
            if (m4) _occV2.applyMatrix3(_occM3).normalize();
            nx = _occV2.x; ny = _occV2.y; nz = _occV2.z;
          } else {
            nx = fnx; ny = fny; nz = fnz;
          }
          if (indexed) _occSI[_occNI++] = _occNV;
          occVert(_occV.x, _occV.y, _occV.z, nx, ny, nz, tint(vi, r0, 0), tint(vi, g0, 1), tint(vi, b0, 2), ao, X, X === fx ? vi * 4 : 0);
        }
      }
    }
    function pushBox(cx, cy, cz, w, h, d, hex, rx, ry, rz, ao) {
      const g = occPrim("box", () => new THREE.BoxGeometry(1, 1, 1));
      pushGeo(g, occMat4(cx, cy, cz, rx, ry, rz, w, h, d), hex, ao);
    }
    function pushSphere(cx, cy, cz, rx, ry, rz, hex, seg, ao) {
      const s = seg || 10;
      const g = occPrim("sph" + s, () => new THREE.SphereGeometry(1, s, Math.max(6, (s * 0.7) | 0)));
      pushGeo(g, occMat4(cx, cy, cz, 0, 0, 0, rx, ry, rz), hex, ao);
    }
    /* AN ARM IS ONE SLEEVE. A tube through its joints, a radius at each, rounded where it bends and closed at both ends. (It
       was a stick, a ball and another stick, and every elbow showed the rim of a tin.) */
    function pushTube(P, R, hex, seg, ao) {
      const S = seg || 9, C = [], Q = [], mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      P.forEach((p, i) => {
        if (!i || i === P.length - 1) { C.push(p); Q.push(R[i]); return; }
        const ka = Math.min(0.45, R[i] * 1.05 / far(p, P[i - 1])), kb = Math.min(0.45, R[i] * 1.05 / far(p, P[i + 1])), a = mix(p, P[i - 1], ka), b = mix(p, P[i + 1], kb);
        C.push(a, mix(mix(a, b, 0.5), p, 0.55), b); Q.push(R[i] + (R[i - 1] - R[i]) * ka, R[i] * 1.03, R[i] + (R[i + 1] - R[i]) * kb);
      });
      const pos = [], idx = [], t = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), n = C.length;
      for (let r = 0; r < n; r++) {
        const a = C[Math.max(0, r - 1)], b = C[Math.min(n - 1, r + 1)]; t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        if (!r) u.set(Math.abs(t.x) > 0.8 ? 0 : 1, Math.abs(t.x) > 0.8 ? 1 : 0, 0);
        u.addScaledVector(t, -u.dot(t)).normalize(); w.crossVectors(u, t);
        for (let i = 0; i < S; i++) { const g = i / S * Math.PI * 2, c = Math.cos(g) * Q[r], d = Math.sin(g) * Q[r]; pos.push(C[r][0] + u.x * c + w.x * d, C[r][1] + u.y * c + w.y * d, C[r][2] + u.z * c + w.z * d); }
      }
      for (let r = 0; r < n - 1; r++) for (let i = 0; i < S; i++) { const j = (i + 1) % S, a = r * S, b = a + S; idx.push(a + i, b + i, b + j, a + i, b + j, a + j); }
      pos.push(...C[0], ...C[n - 1]); for (let i = 0; i < S; i++) { const j = (i + 1) % S, k = (n - 1) * S; idx.push(n * S, i, j, n * S + 1, k + j, k + i); }
      pushMade(pos, idx, hex, ao == null ? 0.11 : ao);
    }
    function pushMade(pos, idx, hex, ao) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); pushGeo(g, null, hex, ao); g.dispose(); }
    // Smooth closed multi-ring anatomical loft (for torso, vests, jackets, collars)
    function pushLoft(rings, hex, seg, ao, xOff) {
      const S = seg || 14;
      const ox = xOff || 0;
      const pos = [], idxArr = [];
      for (let r = 0; r < rings.length; r++) {
        const R = rings[r];
        const y = R.y, z = R.z, rx = R.rx, rz = R.rz;
        const backF = R.backF || 1;
        const frontF = R.frontF || 1;
        for (let i = 0; i < S; i++) {
          const a = (i / S) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const zz = sa >= 0 ? sa * rz * frontF : sa * rz * backF;
          pos.push(ox + ca * rx, y, z + zz);
        }
      }
      for (let r = 0; r < rings.length - 1; r++) {
        const b0 = r * S, b1 = (r + 1) * S;
        for (let i = 0; i < S; i++) {
          const j = (i + 1) % S;
          // outward CCW: (b0+i, b1+i, b1+j) and (b0+i, b1+j, b0+j)
          idxArr.push(b0 + i, b1 + i, b1 + j, b0 + i, b1 + j, b0 + j);
        }
      }
      // top & bottom caps
      const botC = pos.length / 3;
      pos.push(ox, rings[0].y, rings[0].z);
      const topC = pos.length / 3;
      const last = rings[rings.length - 1];
      pos.push(ox, last.y, last.z);
      const topBase = (rings.length - 1) * S;
      for (let i = 0; i < S; i++) {
        const j = (i + 1) % S;
        idxArr.push(botC, i, j);
        idxArr.push(topC, topBase + j, topBase + i);
      }
      pushMade(pos, idxArr, hex, ao == null ? 0.12 : ao);
    }

    // ---- 1. PELVIS & SEPARATED THIGHS / KNEES / SHINS ----------------------
    const hipW = fem ? 0.175 : 0.168;
    const thighX = fem ? 0.088 : 0.095;
    pushLoft([
      { y: 0.005, z: -0.01, rx: hipW * 0.94, rz: 0.115 },
      { y: 0.085, z: -0.015, rx: hipW * 1.04, rz: 0.130 },
      { y: 0.165, z: -0.030, rx: hipW * 0.92, rz: 0.112 },
    ], pantsHex, 12, 0.14);
    for (const s of [-1, 1]) {
      // driver right leg (s = -1) reaches slightly forward toward accelerator pedal
      const pedal = (isDrv && s < 0) ? 0.04 : 0;
      const hip = [s * thighX, 0.075, 0.02];
      const knee = [s * (thighX + (isDrv && s < 0 ? 0.015 : 0.030)), 0.105, 0.39 + pedal];
      const ankle = [s * (thighX + (isDrv && s < 0 ? 0.005 : 0.020)), -0.22, 0.49 + pedal * 1.5];
      pushTube([hip, knee, ankle], [fem ? 0.080 : 0.084, fem ? 0.060 : 0.064, 0.046], pantsHex, 9);
    }

    // ---- 2. ANATOMICAL TORSO (reclined naturally against seat backrest) ----
    const shX = fem ? 0.180 : 0.212;
    const torsoRings = fem ? [
      { y: 0.150, z: -0.032, rx: 0.142, rz: 0.102, backF: 0.95, frontF: 1.02 },
      { y: 0.265, z: -0.046, rx: 0.128, rz: 0.095, backF: 0.92, frontF: 1.00 },   // natural waist
      { y: 0.390, z: -0.062, rx: 0.150, rz: 0.108, backF: 0.90, frontF: 1.15 },   // ribcage
      { y: 0.485, z: -0.070, rx: 0.162, rz: 0.116, backF: 0.88, frontF: 1.26 },   // bust contour
      { y: 0.585, z: -0.078, rx: 0.172, rz: 0.102, backF: 0.92, frontF: 1.05 },   // upper chest / shoulders
      { y: 0.652, z: -0.082, rx: 0.112, rz: 0.078, backF: 0.95, frontF: 0.95 },   // trapezius slope
      { y: 0.682, z: -0.078, rx: 0.062, rz: 0.060 },                              // collar base
    ] : [
      { y: 0.150, z: -0.032, rx: 0.156, rz: 0.112, backF: 0.95, frontF: 1.04 },
      { y: 0.265, z: -0.046, rx: 0.154, rz: 0.110, backF: 0.94, frontF: 1.05 },
      { y: 0.395, z: -0.062, rx: 0.176, rz: 0.122, backF: 0.92, frontF: 1.10 },
      { y: 0.505, z: -0.074, rx: 0.198, rz: 0.128, backF: 0.90, frontF: 1.12 },   // broad chest
      { y: 0.595, z: -0.082, rx: 0.204, rz: 0.114, backF: 0.92, frontF: 1.04 },   // shoulders
      { y: 0.660, z: -0.084, rx: 0.132, rz: 0.084, backF: 0.95, frontF: 0.95 },   // trapezius
      { y: 0.688, z: -0.080, rx: 0.072, rz: 0.068 },                              // collar base
    ];
    pushLoft(torsoRings, topHex, 14, 0.12);

    // ---- 3. WHAT HE WEARS LIES ON HIM --------------------------------------
    // (the point of his chest in front of x, y, `lift` off it. Shirt, lapels, tie, badge and belt are pieces of cloth cut in
    // x, y and laid there. They were boxes and rods stuck to him: a jacket was a plank of shirt between two pipes)
    function chest(x, y, lift) {
      let a = torsoRings[0], b = a, t = 0; for (let i = 0; i < torsoRings.length - 1; i++) { a = torsoRings[i]; b = torsoRings[i + 1]; t = Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y))); if (y <= b.y) break; }
      const m = (q, w) => q + (w - q) * t, k = Math.min(0.94, Math.abs(x) / m(a.rx, b.rx)); return [x, y, m(a.z, b.z) + m(a.rz * (a.frontF || 1), b.rz * (b.frontF || 1)) * Math.sqrt(1 - k * k) + lift];
    }
    const frontZ = (y) => chest(0, y, 0)[2], chestZ = frontZ(0.50);
    // rows: [y, x from, x to], top to bottom (and one wherever his chest itself turns, or it would show through the cloth)
    function pushCloth(cut, hex, lift, nx, ao) {
      const rows = []; cut.forEach((r, i) => { const q = cut[i - 1]; if (q) for (let k = torsoRings.length - 1; k >= 0; k--) { const y = torsoRings[k].y, t = (q[0] - y) / (q[0] - r[0]); if (t > 0.04 && t < 0.96) rows.push([y, q[1] + (r[1] - q[1]) * t, q[2] + (r[2] - q[2]) * t]); } rows.push(r); });
      const pos = [], idx = [], N = nx || 2; rows.forEach((r) => { for (let i = 0; i <= N; i++) pos.push(...chest(r[1] + (r[2] - r[1]) * i / N, r[0], lift)); });
      for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < N; i++) { const a = r * (N + 1) + i, b = a + N + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
      pushMade(pos, idx, hex, ao == null ? 0.05 : ao);
    }
    const both = (rows, hex, lift, nx, ao) => { pushCloth(rows, hex, lift, nx, ao); pushCloth(rows.map((r) => [r[0], -r[2], -r[1]]), hex, lift, nx, ao); };
    const pushTie = (hex, end) => { pushCloth([[0.650, -0.013, 0.013], [0.622, -0.016, 0.016], [0.612, -0.010, 0.010]], occShadeHex(hex, 0.86), 0.012, 2); pushCloth([[0.614, -0.010, 0.010], [0.52, -0.017, 0.017], [end + 0.03, -0.023, 0.023], [end, -0.003, 0.003]], hex, 0.009, 2); };
    const pushCollar = (hex, w) => { pushLoft([{ y: 0.648, z: -0.076, rx: fem ? 0.074 : 0.084, rz: 0.076 }, { y: 0.690, z: -0.076, rx: fem ? 0.066 : 0.076, rz: 0.069 }], hex, 12, 0.08); both([[0.664, 0.012, 0.062], [0.640, 0.014, 0.070], [0.616, w || 0.030, 0.052]], hex, 0.010, 2); };
    if (outKind === "blazer") {
      // two lapels with their notch, one button, and the shirt in the V between them
      const v = 0.36, lap = occShadeHex(topHex, 0.88), at = (y) => 0.004 + 0.050 * Math.pow((y - v) / (0.655 - v), 0.9), wide = (y) => 0.010 + 0.052 * Math.min(1, (y - v) / 0.17);
      pushCloth([0.665, 0.60, 0.52, 0.44, v].map((y) => [y, -at(y) - 0.012, at(y) + 0.012]), innerHex, 0.002, 4);
      both([0.655, 0.612, 0.602, 0.53, 0.45, v + 0.004].map((y, i) => [y, at(y), at(y) + (i === 2 ? wide(y) + 0.012 : i < 2 ? wide(y) * 0.72 : wide(y))]), lap, 0.008, 2);
      pushCloth([[v + 0.002, 0.004, 0.016], [v - 0.011, 0.004, 0.016]], occShadeHex(topHex, 0.45), 0.010, 1); pushCloth([[v, -0.0015, 0.0015], [0.17, -0.004, 0.0015]], occShadeHex(topHex, 0.55), 0.004, 1);
      both([[0.285, 0.070, 0.128], [0.272, 0.070, 0.128]], occShadeHex(topHex, 0.80), 0.004, 2);
      if (prof.tie) pushTie(prof.tie, v - 0.01); pushCollar(innerHex);
    } else if (outKind === "jacket") {
      // open over a tee, a zip down each edge, a short collar turned down
      const at = (y) => 0.030 + 0.020 * Math.max(0, (y - 0.40) / 0.25) + 0.012 * Math.max(0, (0.40 - y) / 0.24), ys = [0.665, 0.60, 0.50, 0.40, 0.28, 0.165];
      pushCloth(ys.map((y) => [y, -at(y) - 0.012, at(y) + 0.012]), innerHex, 0.002, 4); both(ys.map((y) => [y, at(y), at(y) + 0.008]), 0x8d9298, 0.007, 1); both(ys.map((y) => [y, at(y) + 0.006, at(y) + 0.020]), occShadeHex(topHex, 0.84), 0.006, 1);
      both([[0.668, 0.040, 0.078], [0.640, 0.046, 0.094], [0.600, 0.052, 0.078]], occShadeHex(topHex, 0.82), 0.011, 2); both([[0.32, 0.092, 0.100], [0.25, 0.112, 0.120]], occShadeHex(topHex, 0.70), 0.004, 1);
      pushLoft([{ y: 0.640, z: -0.080, rx: fem ? 0.084 : 0.094, rz: 0.084, frontF: 0.80 }, { y: 0.690, z: -0.084, rx: fem ? 0.076 : 0.086, rz: 0.076, frontF: 0.72 }], occShadeHex(topHex, 0.86), 12, 0.08);
    } else if (outKind === "hoodie") {
      const hood = occShadeHex(topHex, 0.90);
      pushLoft([{ y: 0.630, z: -0.088, rx: fem ? 0.112 : 0.126, rz: 0.104, backF: 1.22, frontF: 0.92 }, { y: 0.672, z: -0.098, rx: fem ? 0.108 : 0.120, rz: 0.100, backF: 1.34, frontF: 0.86 }, { y: 0.698, z: -0.100, rx: fem ? 0.090 : 0.100, rz: 0.086, backF: 1.24, frontF: 0.84 }], hood, 14, 0.10);
      both([[0.628, 0.026, 0.032], [0.55, 0.030, 0.035], [0.500, 0.029, 0.034]], 0xd2d4d4, 0.006, 1); pushCloth([[0.300, -0.070, 0.070], [0.262, -0.096, 0.096], [0.185, -0.106, 0.106]], occShadeHex(topHex, 0.92), 0.006, 4); pushCloth([[0.303, -0.071, 0.071], [0.297, -0.074, 0.074]], occShadeHex(topHex, 0.72), 0.007, 4);
    } else if (outKind === "collar" || outKind === "sweater") {
      if (outKind === "collar") { pushCloth([[0.655, -0.012, 0.012], [0.60, -0.011, 0.011], [0.50, -0.011, 0.011]], occShadeHex(topHex, 0.90), 0.004, 1); for (const y of [0.622, 0.575, 0.528]) pushCloth([[y, -0.004, 0.004], [y - 0.008, -0.004, 0.004]], 0xe4e2dc, 0.007, 1); pushCollar(occShadeHex(topHex, 0.88)); }
      else { pushLoft([{ y: 0.648, z: -0.076, rx: fem ? 0.072 : 0.082, rz: 0.075 }, { y: 0.692, z: -0.076, rx: fem ? 0.065 : 0.075, rz: 0.068 }], innerHex, 12, 0.08); pushLoft([{ y: 0.638, z: -0.080, rx: fem ? 0.090 : 0.102, rz: 0.086 }, { y: 0.664, z: -0.080, rx: fem ? 0.078 : 0.090, rz: 0.078 }], occShadeHex(topHex, 0.84), 14, 0.08); }
    } else if (outKind === "tee") {
      pushLoft([{ y: 0.648, z: -0.080, rx: fem ? 0.084 : 0.096, rz: 0.082 }, { y: 0.668, z: -0.080, rx: fem ? 0.074 : 0.086, rz: 0.075 }], occShadeHex(topHex, 0.82), 14, 0.08);
    } else if (outKind === "police") {
      // collar and tie, his badge on his left, his name on his right, two pocket flaps, the shoulder straps
      pushCloth([[0.655, -0.013, 0.013], [0.40, -0.012, 0.012], [0.17, -0.012, 0.012]], occShadeHex(topHex, 0.88), 0.004, 1);
      if (prof.tie) pushTie(prof.tie, 0.35); pushCollar(innerHex);
      pushCloth([[0.553, 0.068, 0.096], [0.530, 0.064, 0.100], [0.507, 0.079, 0.085]], 0xd0d7e2, 0.010, 2, 0.02); pushCloth([[0.527, -0.108, -0.064], [0.514, -0.108, -0.064]], 0xc2c8d2, 0.008, 2, 0.02); both([[0.498, 0.052, 0.116], [0.478, 0.052, 0.116], [0.468, 0.078, 0.090]], occShadeHex(topHex, 0.84), 0.005, 2);
      for (const s of [-1, 1]) pushBox(s * (shX - 0.058), 0.660, -0.080, 0.080, 0.010, 0.034, 0x101828, 0, 0, -s * 0.36, 0.05);
      pushCloth([[0.622, 0.100, 0.126], [0.580, 0.100, 0.126]], 0x14171c, 0.022, 1);
    } else if (outKind === "swat" || outKind === "armored") {
      // Tactical MOLLE plate carrier vest over shirt + shoulder straps + front pouches
      const vestCol = outKind === "swat" ? 0x14171d : 0x181e28;
      pushLoft([
        { y: 0.23, z: -0.044, rx: (fem ? 0.148 : 0.172), rz: 0.126, backF: 1.0, frontF: 1.12 },
        { y: 0.44, z: -0.068, rx: (fem ? 0.174 : 0.205), rz: 0.138, backF: 1.0, frontF: 1.16 },
        { y: 0.58, z: -0.078, rx: (fem ? 0.165 : 0.195), rz: 0.126, backF: 1.0, frontF: 1.12 },
      ], vestCol, 12, 0.10);
      for (const s of [-1, 1]) {
        pushBox(s * 0.105, 0.635, -0.072, 0.056, 0.045, 0.125, vestCol, -0.12, 0, -s * 0.16, 0.08);
      }
      if (outKind === "swat") {
        // 3 magazine pouches + shoulder radio mic
        for (const px of [-0.068, 0, 0.068]) {
          pushBox(px, 0.34, chestZ + 0.028, 0.052, 0.115, 0.038, 0x1d222b, -0.10, 0, 0, 0.08);
        }
        pushBox(0.105, 0.57, frontZ(0.57) + 0.022, 0.032, 0.052, 0.026, 0x262c36, -0.15, 0, 0, 0.06);
      } else {
        // Security badge on vest
        pushBox(0.080, 0.52, chestZ + 0.022, 0.034, 0.042, 0.012, 0xcad2de, -0.12, 0.18, 0, 0.03);
      }
    } else if (outKind === "fire" || outKind === "ems") {
      // High-visibility lime/silver reflective safety bands + thick collar + chest badge/radio
      const hiVis = prof.c2 || 0xd4dc36;
      const silver = 0xdce2ea;
      pushLoft([
        { y: 0.648, z: -0.074, rx: fem ? 0.086 : 0.098, rz: 0.088 },
        { y: 0.706, z: -0.072, rx: fem ? 0.080 : 0.092, rz: 0.084 },
      ], occShadeHex(topHex, 0.85), 12, 0.08);
      // Chest reflective band (lime + silver center)
      pushLoft([
        { y: 0.445, z: -0.068, rx: (fem ? 0.168 : 0.204), rz: 0.128, backF: 0.94, frontF: 1.16 },
        { y: 0.492, z: -0.072, rx: (fem ? 0.172 : 0.208), rz: 0.130, backF: 0.94, frontF: 1.18 },
      ], hiVis, 14, 0.04);
      pushLoft([
        { y: 0.460, z: -0.070, rx: (fem ? 0.171 : 0.207), rz: 0.131, backF: 0.94, frontF: 1.19 },
        { y: 0.478, z: -0.071, rx: (fem ? 0.173 : 0.209), rz: 0.132, backF: 0.94, frontF: 1.19 },
      ], silver, 14, 0.02);
      if (outKind === "ems") {
        // Star-of-Life patch on left chest
        pushBox(0.082, 0.545, frontZ(0.545) + 0.004, 0.036, 0.036, 0.010, 0x2f6ec4, -0.12, 0.18, 0, 0.03);
      } else {
        // Lower hem reflective band on fire turnout coat
        pushLoft([
          { y: 0.245, z: -0.044, rx: (fem ? 0.140 : 0.165), rz: 0.118, backF: 0.96, frontF: 1.09 },
          { y: 0.290, z: -0.050, rx: (fem ? 0.145 : 0.170), rz: 0.120, backF: 0.96, frontF: 1.10 },
        ], hiVis, 14, 0.04);
      }
    }

    // ---- 4. THE BELT: a flat strap, over his shoulder from the pillar, across his chest to the buckle at his hip
    {
      const lift = outKind === "swat" || outKind === "armored" ? 0.030 : 0.013, W = 0.022, P = [[side * (shX + 0.010), 0.735, -0.200], [side * (shX - 0.060), 0.692, -0.090]], pos = [], idx = [];
      for (const [x, y, more] of [[0.67, 0.640, 0.024], [0.56, 0.560, 0.012], [0.34, 0.455], [0.06, 0.365], [-0.24, 0.280], [-0.52, 0.205]]) P.push(chest(side * x * (shX - 0.02), y, lift + (more || 0)));
      P.push([-side * (hipW * 1.02), 0.130, 0.015]);
      const t = new THREE.Vector3(), nn = new THREE.Vector3(), u = new THREE.Vector3();
      P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); nn.set(p[0], i < 2 ? 0.30 : 0.02, i < 2 ? 0.16 : 0.24).normalize(); u.crossVectors(nn, t).normalize(); pos.push(p[0] - u.x * W, p[1] - u.y * W, p[2] - u.z * W, p[0] + u.x * W, p[1] + u.y * W, p[2] + u.z * W); });
      for (let i = 0; i < P.length - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 3, a, a + 3, a + 1); }
      pushMade(pos, idx, 0x1a1d22, 0.05);
    }

    // ---- 5. ARMS, AND THE CROWD'S OWN HANDS: round the rim of the wheel, or down on his thighs
    const shortSleeve = outKind === "tee" || outKind === "collar" || outKind === "ems", FH = CBZ.fpHands, hk = fem ? 0.90 : 1.0;
    const armR0 = fem ? 0.047 : 0.057, armR1 = fem ? 0.036 : 0.044, wrR = fem ? 0.024 : 0.028;
    const handCol = gloveHex != null ? gloveHex : skinHex, gripMode = idx % 3;   // 0: 10-and-2, 1: 9-and-3, 2: relaxed 11-and-4
    const _f = new THREE.Vector3(), _t = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3();
    // his hand from its wrist: `to` the way the fingers go, `thumb` the side the thumb is on (fphands.js's frame: fingers -z, back +y)
    function pushHand(s, wrist, to, thumb, pose) {
      _f.copy(to).normalize(); _t.copy(thumb).addScaledVector(_f, -thumb.dot(_f)).normalize(); _x.copy(_t).multiplyScalar(s); _y.crossVectors(_f, _x).negate();
      const m = new THREE.Matrix4().makeBasis(_x, _y, _f.negate()).scale(_occV.set(hk, hk, hk)).setPosition(wrist[0], wrist[1], wrist[2]);
      if (FH && FH.bodyHandGeometry) pushGeo(FH.bodyHandGeometry(-s, pose, 2, gloveHex != null ? "glove" : "man"), m, handCol, 0.04);
      else pushSphere(wrist[0] + to.x * 0.05, wrist[1] + to.y * 0.05, wrist[2] + to.z * 0.05, 0.036, 0.032, 0.042, handCol, 8, 0.08);
    }
    for (const s of [-1, 1]) {
      // (from the side of his neck out over the shoulder and down: a sleeve starts there)
      const nk = [s * 0.040, fem ? 0.648 : 0.655, -0.084], sh = [s * (shX - 0.012), fem ? 0.585 : 0.588, -0.078]; let el, hold, to, thumb, pose;
      if (isDrv) {
        // `hold`: the point of the rim he has hold of; up the rim from there is where his thumb is
        if (gripMode === 0) { el = [s * (shX + 0.025), 0.405, 0.115]; hold = [s * 0.152, 0.562, 0.470]; thumb = [-s * 0.62, 0.72, 0.20]; }
        else if (gripMode === 1) { el = [s * (shX + 0.032), 0.385, 0.110]; hold = [s * 0.176, 0.510, 0.476]; thumb = [-s * 0.08, 0.94, 0.30]; }
        else { el = s > 0 ? [shX + 0.020, 0.425, 0.125] : [-(shX + 0.032), 0.365, 0.095]; hold = s > 0 ? [0.095, 0.606, 0.462] : [-0.160, 0.462, 0.470]; thumb = s > 0 ? [-0.86, 0.46, 0.14] : [-0.42, 0.84, 0.28]; }
        pose = "wheel"; to = _occV2.set(hold[0] - el[0], hold[1] - el[1] + 0.05, hold[2] - el[2]).normalize().clone();
      } else {
        el = [s * (shX + 0.022), 0.340, 0.005]; hold = [s * 0.100, 0.196, 0.330]; thumb = [-s, 0.12, 0.10]; pose = "relaxed"; to = new THREE.Vector3(-s * 0.16, -0.10, 1).normalize();
      }
      const reach = isDrv ? 0.078 * hk : 0.080 * hk, wrist = [hold[0] - to.x * reach, hold[1] - to.y * reach + (isDrv ? 0 : 0.016), hold[2] - to.z * reach];
      if (isDrv) wrist[0] += s * 0.024 * hk;                                                       // (the rim is in his palm, which faces in)
      const cuff = [wrist[0] - to.x * 0.012, wrist[1] - to.y * 0.012, wrist[2] - to.z * 0.012];
      if (shortSleeve) {
        const on = (k) => [sh[0] + (el[0] - sh[0]) * k, sh[1] + (el[1] - sh[1]) * k, sh[2] + (el[2] - sh[2]) * k];
        pushTube([on(0.36), el, cuff], [armR0 * 0.86, armR1 * 0.98, wrR * 1.02], skinHex, 9);
        pushTube([nk, sh, on(0.62)], [armR0 * 0.66, armR0, armR0 * 0.98], topHex, 10);
      } else {
        pushTube([nk, sh, el, cuff], [armR0 * 0.66, armR0, armR1 * 1.10, wrR * 1.24], topHex, 10);
        if (outKind === "fire") { const g = (k) => [el[0] + (cuff[0] - el[0]) * k, el[1] + (cuff[1] - el[1]) * k, el[2] + (cuff[2] - el[2]) * k]; pushTube([g(0.66), g(0.84)], [armR1 * 0.96, armR1 * 0.90], prof.c2 || 0xd4dc36, 9); }
        else if (outKind === "blazer" && prof.tie) pushTube([[cuff[0] - to.x * 0.01, cuff[1] - to.y * 0.01, cuff[2] - to.z * 0.01], [cuff[0] + to.x * 0.014, cuff[1] + to.y * 0.014, cuff[2] + to.z * 0.014]], [wrR * 1.14, wrR * 1.14], innerHex, 9);
      }
      pushHand(s, wrist, to, _occV3.set(thumb[0], thumb[1], thumb[2]), pose);
    }

    // ---- 6. REAL SCULPTED HEAD, NECK, FACE, HAIR & HEADWEAR ----------------
    // Uses character.js's exact 0.60 face frame + HEAD_SX/HEAD_SZ proportions.
    const hs = fem ? 0.372 : 0.388;
    const headYaw = isDrv ? (((idx % 5) - 2) * 0.024) : (((idx % 5) - 2) * 0.055);
    const headPitch = isDrv ? -0.015 : 0.025;
    const neckY = fem ? 0.684 : 0.692;
    const neckZ = -0.068;
    const HG = CBZ.human && CBZ.human.geometry, head = CBZ.human && CBZ.human.headParts ? CBZ.human.headParts({ build: form, skin: skinHex, hair: hairHex, hairStyle: prof.hs, beard: prof.br, age: prof.hr === 7 ? 58 : 30, face: idx }) : null;
    const neckM = occMat4(0, neckY, neckZ, headPitch, headYaw, 0, hs * (head ? head.sx : 0.74), hs, hs * (head ? head.sz : 0.87));
    const faceMat = (px, py, pz, rx, ry, rz, sx, sy, sz) =>
      _occM4b.copy(neckM).multiply(occMat4(px, py, pz, rx, ry, rz, sx, sy, sz)).clone();

    // (under a mask the head itself is dark: no skin at an edge of it, or at the goggles')
    if (head) pushGeo(head.head, faceMat(0, 0.30, 0), prof.bala ? 0x161a21 : skinHex, 0, prof.bala ? "knit" : undefined);
    else {      // (no character.js on the page: a skull and a neck)
      pushTube([[0, neckY - 0.06, neckZ - 0.01], [0, neckY + 0.08, neckZ]], [0.056, 0.050], skinHex, 10);
      pushSphere(0, neckY + 0.125, neckZ + 0.005, 0.088, 0.112, 0.102, skinHex, 12, 0.10);
    }

    // SWAT neck gaiter collar fold blending balaclava into tactical carrier
    if (prof.bala) {
      pushTube([[0, neckY - 0.065, neckZ - 0.01], [0, neckY + 0.035, neckZ]], [0.064, 0.058], 0x14171d, 10);
    }

    // the crowd's eyes, and his beard; brow, lids and lips are in the skin
    if (head && !prof.bala && !prof.gog) {
      const E = head.eyesAt; pushGeo(head.eyes, faceMat(E.position.x, 0.30 + E.position.y, E.position.z, 0, 0, 0, E.scale.x, E.scale.y, E.scale.z), 0xffffff, 0);
      if (head.beard) pushGeo(head.beard, faceMat(0, 0, 0), head.beardHex, 0.08, "hair");
    }

    // his hat, helmet or hood (entities/headwear.js), his own hair pressed under it, his glasses (entities/eyewear.js)
    const HW = CBZ.headwear, hats = [prof.bala && "balaclava", prof.fireHelm ? "firehat" : prof.hat].filter(Boolean).map((k) => HW && HW.plain && head ? HW.plain(k, form, k === prof.hat ? prof.hv || "" : "", { color: k === "balaclava" ? 0x161a21 : prof.fireHelm || prof.hc, metal: k === "peaked" ? "silver" : undefined }, head.id) : null).filter(Boolean);
    if (!prof.bala && HG && HG.hair) {
      const cut = HG.hair(head ? head.cut : prof.hs || "short", 0.60, true), lid = hats[0] && hats[0].cover;
      if (!lid || !lid.hide) pushGeo(lid ? HW.compressHair(cut, lid, form, 0.60, false, true) : cut, faceMat(0, 0, 0), hairHex, 0.06, "hair");
    }
    for (const h of hats) for (const q of h.parts) pushGeo(q.geo, faceMat(0, 0, 0), q.hex, 0.06, "cloth");
    const specs = prof.gog ? "breach" : prof.sh; if (specs) pushGeo(occSpecs(specs, form), faceMat(0, 0, 0), 0xffffff, 0.02);

    const phoneOcc = CBZ.deviceClass === "phone";
    geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(_occSP.slice(0, _occNV * 3), 3));
    if (phoneOcc) {
      const qn = new Int8Array(_occNV * 3), qc = new Uint8Array(_occNV * 3);
      for (let i = 0; i < _occNV * 3; i++) {
        const vn = Math.round(_occSN[i] * 127);
        qn[i] = vn < -127 ? -127 : (vn > 127 ? 127 : vn);
        const vc = Math.round(_occSC[i] * 255);
        qc[i] = vc < 0 ? 0 : (vc > 255 ? 255 : vc);
      }
      geo.setAttribute("normal", new THREE.BufferAttribute(qn, 3, true));
      geo.setAttribute("color", new THREE.BufferAttribute(qc, 3, true));
    } else {
      geo.setAttribute("normal", new THREE.BufferAttribute(_occSN.slice(0, _occNV * 3), 3));
      geo.setAttribute("color", new THREE.BufferAttribute(_occSC.slice(0, _occNV * 3), 3));
    }
    geo.setAttribute("bodyFx", new THREE.BufferAttribute(_occSX.slice(0, _occNV * 4), 4, true));
    if (indexed) geo.setIndex(new THREE.BufferAttribute(_occNV > 65535 ? _occSI.slice(0, _occNI) : Uint16Array.from(_occSI.subarray(0, _occNI)), 1));
    OCC_STATS.geos++; OCC_STATS.vertices += _occNV; OCC_STATS.triangles += (indexed ? _occNI : _occNV) / 3;
    OCC_STATS.bytes += _occNV * (phoneOcc ? 22 : 40) + (indexed ? _occNI * (_occNV > 65535 ? 4 : 2) : 0);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo._occEyeY = neckY + (head ? head.eyeY : 0.31) * hs;
    geo._occCrownY = geo.boundingBox ? Math.max(0.94, geo.boundingBox.max.y) : 0.96;
    geo._shared = true;
    if (phoneOcc && CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["position", "normal", "color", "bodyFx", "index"]);
    geo._occName = key; OCC_GEOS.set(key, geo);
    return geo;
  }
  function carHash(x, z, salt) {
    if (CBZ.hash01) return CBZ.hash01(x, z, salt);
    const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
    return s - Math.floor(s);
  }
  // seat anchor inside THIS car's cabin (unified visuals export cabinInfo;
  // the box rig gets an equivalent; a registered custom group has neither and
  // simply gets no occupant).
  function occSeatAnchor(grp) {
    const vis = grp.userData && grp.userData.carVisual;
    const ci = (vis && vis.userData && vis.userData.cabinInfo) || (grp.userData && grp.userData.cabinInfo);
    if (ci) return ci;
    // styles without an exported cabin frame (SUV/van/cybertruck templates):
    // derive a serviceable seat anchor from the vehicle dims so every driven
    // car still shows its driver. Proportions follow the road-car law
    // (greenhouse base ≈ 55% of H, slightly rear-of-centre cabin).
    const dims = (vis && vis.userData && vis.userData.vehicleDims) || (grp.userData && grp.userData.vehicleDims);
    if (!dims || !dims.height) return null;
    return {
      baseY: dims.height * 0.55,
      peakY: dims.height * 0.36,
      cx: -(dims.length || 4.4) * 0.04,
      w: (dims.width || 2) * 0.9,
    };
  }
  /* ==========================================================================
     OCCUPANCY IS A FACT, NOT A DRAW — CAR_OCCUPANCY_REAL

     OWNER, verbatim: "no npc gets out of the backseat, which should be 1/10 or
     whatever BUT NOT RANDOM CHANCE, REAL."

     What this file used to do, and why it could never satisfy that: the visible
     bodies were TWO meshes drawn at build time off a hash of the car's position
     (`_occDriver` always, `_occPass` at hash < 0.3), and the only body that
     could ever LEAVE a car was `car.npcDriver` — a field set exclusively by
     `cityNpcCarjack`. Those two facts had nothing to do with each other. The
     passenger you saw through the glass did not exist to any other system, so
     jacking the car ejected a person who was never in it and left behind a
     person who was.

     THE MODEL. Every populated car carries ONE record, `car.occ`, decided once
     from a LATCHED position hash (the point the car was populated at, kept even
     as it drives, so the fact cannot drift), modulated by the district it was
     populated in and the hour it was populated at:

         car.occ = { hx, hz, seats: [ {slot, side, row, h, blob, ped, react}, … ] }

     A seat is the SINGLE record for that person at every fidelity. Far away it
     is a merged vertex-coloured blob (`seat.blob`, the cheap body traffic has
     always used). Close up the SAME seat is promoted to a real rig through
     `npcLife.attach` — reusing a body the world was already running wherever
     one can be claimed (giglife.js's cabPassenger precedent), so a full crowd
     of car occupants costs the sim almost nothing new. Jack the car and the
     bodies that step out are exactly the seats you could see, on the side of
     the car their seat is on, because there is only ever one list.

     WHY A LATCHED HASH AND NOT A ROLL. `CBZ.hash01` over the populate point is
     the same determinism channel worldgen uses: the same car in the same seed
     is populated the same way on every client, on every reload, and — this is
     the part the owner asked for — the SAME WAY EVERY TIME YOU LOOK AT IT. A
     `rng() < 0.3` cannot promise any of that. Recycled traffic (traffic.js
     teleports a far idle car to a fresh road) re-latches deliberately through
     `CBZ.carOccupancyReseat`: it is a different car in a different place now,
     and pretending its old crew rode along would be the same lie backwards.
  ========================================================================== */
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.CAR_OCCUPANCY_REAL == null) CBZ.CONFIG.CAR_OCCUPANCY_REAL = true;
  if (CBZ.CONFIG.JACK_REACTIONS == null) CBZ.CONFIG.JACK_REACTIONS = true;
  function occOn() { return CBZ.CONFIG.CAR_OCCUPANCY_REAL !== false; }

  // how many bodies ride in THIS car, and who they are. Everything below is a
  // threshold on a stable channel — no draw, no rng, no per-look re-decision.
  /* THE SEATS ARE city/carseats.js's — one model for every body. This file
     used to carry its own four-slot table with the DRIVER at -X, i.e. every
     NPC drove from the passenger seat, mirror image of the wheel the player
     holds at +X. A slot is now a seat id of that model (driver, shotgun,
     frontC, rearL/C/R, thirdL/C/R), so a van's bench and an SUV's third row
     carry people too, and every occupant claims its seat in the ONE
     occupancy map (car.seatOcc) the player, companions and a future remote
     player share. */
  const SEATS = () => CBZ.carSeats || null;
  function modelSeats(c) { const S = SEATS(); const m = S && S.of(c); return m ? m.seats : null; }
  function occDistrictAt(c) {
    if (c.road && c.road.district) return String(c.road.district);
    if (CBZ.roadSegmentAt) { const r = CBZ.roadSegmentAt(c.pos.x, c.pos.z, 8); if (r && r.district) return String(r.district); }
    return "core";
  }
  function occHour() { return CBZ.cityHour ? CBZ.cityHour() : 12; }
  /* WHO SITS IN IT, of these seats: [seat, h, variant]. The origin is LATCHED: a car's crew is decided where it was populated
     (or where its bodies were first asked for, crewReady) and travels with it. */
  function crewOf(c, list) {
    const at = c._crewAt || (c._crewAt = { x: c.pos.x, z: c.pos.z, hour: occHour(), district: occDistrictAt(c) }), hx = at.x, hz = at.z, hour = at.hour, dist = at.district;
    const rush = (hour >= 7 && hour < 9.5) || (hour >= 16 && hour < 19);
    const night = hour >= 22 || hour < 5.5;
    const outlying = dist === "town" || dist === "island" || dist === "farmland" ||
                     dist === "desert" || dist === "snow" || dist === "forest";
    // A FRONT PASSENGER is common; a BACK SEAT is the owner's one-in-ten. Both
    // move with the hour the way real occupancy does — the commute runs two-up,
    // the 3 a.m. street runs alone, and a family car out of town runs full.
    let pFront = 0.20, pRear = 0.10;
    if (rush) { pFront += 0.11; pRear += 0.05; }
    if (night) { pFront -= 0.07; pRear -= 0.04; }
    if (outlying) { pRear += 0.05; pFront += 0.03; }
    if (dist === "highway") { pFront += 0.05; pRear += 0.03; }
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const S = list[i];
      const h = carHash(hx, hz, 601 + i * 7);
      let want;
      if (c._netArmoredSeats != null) want = !!(c._netArmoredSeats & (S.isDriver ? 1 : 2));
      else if (S.isDriver) want = true;                                // somebody is driving it
      else if (c.model && c.model.seatFill != null) want = h < c.model.seatFill;      // (a coach: so many of its chairs are taken)
      else if (c.model && c.model.livery === "taxi") want = S.row === 1 && S.side < 0 && h < 0.36;                     // (whoever pays sits behind; one cab in three is taken)
      else if (S.row === 0) want = h < (S.side ? pFront : pFront * 0.25);
      else if (S.row === 1) want = h < (S.side < 0 ? pRear : S.side > 0 ? pRear * 0.34 : pRear * 0.15);
      else want = h < pRear * 0.2;                                 // a third row is family day out
      if (want) out.push([S, h, (carHash(hx, hz, 640 + i * 3) * 24) | 0]);
    }
    return out;
  }
  function occDecide(c) {
    const seats = [];
    // An empty cabin can be reserved before its model arrives. Keep its
    // seat geometry for the crew, without first inventing a traffic crew.
    for (const [S, h, variant] of crewOf(c, c._left === "all" ? [] : modelSeats(c) || [])) {
      const st = {
        slot: S.id, side: S.side, row: S.row, h: h,
        variant: variant,
        blob: null, ped: null, spawned: false, react: null, armed: null,
      };
      if (SEATS().bodyIn(c, S.id)) continue;
      seats.push(st);
      SEATS().claim(c, S.id, { kind: "npc", ref: null, ambient: st });
    }
    const at = c._crewAt; c._crewAt = null;
    c.occ = { hx: at.x, hz: at.z, hour: at.hour, district: at.district, seats: seats, rigs: 0, jacked: false };
    return c.occ;
  }
  /* THE BODIES IN ITS SEATS ARE MADE BEFORE THE CAR IS, a piece a step: a head of hair pressed under a cap and what else is new of
     one was 20 to 45 ms in the step the car came. Asked once its look is there (whoever is due anyway does not wait: overdue). */
  const crewJobs = new Map(), crewSeats = new WeakMap();        // (the seats of a look, on the look itself)
  function crewReady(c) {
    if (CBZ.deviceClass !== "phone" || !CBZ.inPieces || !CBZ.charParts || !occWanted(c) || c._left === "all" || CBZ.stickLook) return true;
    const body = _bodyTpl.get(lookKey(CBZ.cityInferCarStyle(c.model) || "tesla-3", c.model)); if (!body) return true;
    let as = crewSeats.get(body); if (!as) crewSeats.set(body, as = { group: body, model: c.model });
    const list = modelSeats(as); if (!list) return true;
    const role = occServiceRole(c, body), hint = occVisualHint(c, body); let all = true;
    for (const [S, , variant] of crewOf(c, list)) {
      const make = (only) => occGeo(variant, role, !!S.isDriver, S.side, hint, only), key = make(true); if (typeof key !== "string") continue;
      const J = crewJobs.get(key); if (J && J.done) { crewJobs.delete(key); continue; }      // (it threw: the car finds out)
      if (!J) crewJobs.set(key, CBZ.inPieces(CBZ.charParts(function () { make(); }), { name: "a body in a car", soon: true }));
      all = false;
    }
    return all;
  }
  const bodyReady = function (c, first) { return lookReady(c.model, false, first) && crewReady(c); };
  // IS THIS SEAT'S PERSON CARRYING? Decided from the same stable channel, but
  // read LAZILY — gangs.js publishes turf after vehicles.js loads, and a gun in
  // a car is a fact about the neighbourhood, not about the chassis.
  function occArmed(c, seat) {
    if (seat.armed != null) return seat.armed;
    let p = 0.07;
    if (CBZ.cityGangOf) { try { if (CBZ.cityGangOf(c.occ.hx, c.occ.hz)) p = 0.21; } catch (e) {} }
    if (c.occ.hour >= 22 || c.occ.hour < 5.5) p += 0.04;
    if (seat.slot === "driver") p *= 0.72;                         // the wheel is busy
    seat.armed = carHash(c.occ.hx, c.occ.hz, 660 + seat.row * 5 + (seat.side > 0 ? 1 : 0)) < p;
    return seat.armed;
  }

  function addOccupants(c) {
    if (CBZ.CONFIG && CBZ.CONFIG.VEHICLE_REAL_GLASS === false) return;
    const grp = c.group; if (!grp) return;
    // bikes model their own rider (moto_rider); boats/helis are open frames
    if (/motorcycle|helicopter|boat/.test(grp.userData && grp.userData.carStyle || "")) return;
    /* ONE SEAT ANCHOR, ALWAYS. This used to read the raw greenhouse box and
       park the body a hand's width under the beltline at a scale guessed from
       the headroom — which on a sedan put the head at y=1.47 with the roof cap
       at 1.48, i.e. the driver's skull was INSIDE the roof and no camera on
       earth could see him. The audit counted him the whole time; that is the
       "an audit nobody has executed is not a measurement" trap, one level down
       (it was executed, and it counted a mesh, and a counted mesh is not a
       VISIBLE one). cabinFrame() is the one query that always answers with a
       real cushion and a real eye — authored where playercars.js dressed the
       cabin, derived from the greenhouse where it did not — so the body sits
       ON the seat and is scaled so ITS eye (occGeo puts the head ~0.86 over
       the seat surface) lands on the same eye height the player's own rig
       uses. Flag off keeps the original two lines, byte for byte. */
    const ci = cabinFrame(c); if (!ci || !ci.eye) return;
    const list = modelSeats(c); if (!list || !list.length) return;
    const s = Math.max(0.55, Math.min(1.0, (ci.eye.y - ci.cushionY) / 0.83));
    c._occFrame = { fit: s, halfW: Math.max(0.7, (ci.w || 1.8) * 0.5) };
    const occ = occDecide(c);
    // (nobody sits in a car nobody drives: who would is made when he is wanted, syncOccupants. 60 to 130 ms a car)
    c._occUnmade = bornParked ? !bornSeated : !occWanted(c);
    if (!c._occUnmade) for (const st of occ.seats) seatBody(c, st);
    syncOccupants(c, true);
  }
  CBZ.cityOccGeo = occGeo; CBZ.cityOccMat = occMat;      // (tools/frontier-mid-cars.mjs takes the seated people from here)
  /* WHO IS SEEN IN A CAR WITHOUT ITS BODY: [seat, his name in occGeo], of these seats (carinstances.js carForms). The same
     people as sit in it once it is built: decided where it is first seen, and latched. */
  CBZ.carCrewFar = function (c, list) {
    if (!occOn() || !occWanted(c) || c._left === "all" || CBZ.stickLook) return [];
    const as = { userData: { carStyle: CBZ.cityInferCarStyle ? CBZ.cityInferCarStyle(c.model) : "" } }, role = occServiceRole(c, as), hint = occVisualHint(c, as), out = [];
    const put = function (S, variant) { const q = occGeo(variant, role, !!S.isDriver, S.side, hint, true); out.push([S, typeof q === "string" ? q : q._occName]); };
    if (c.occ) { for (const st of c.occ.seats) { const S = !st.gone && list.find(function (q) { return q.id === st.slot; }); if (S) put(S, st.variant); } }
    else for (const [S, , variant] of crewOf(c, list)) if (!c._left || c._left.indexOf(S.id) < 0) put(S, variant);
    return out;
  };
  function seatBody(c, st) {
    const S = SEATS().seat(c, st.slot), ci = S && cabinFrame(c), grp = c.group; if (!S || !ci) return;
    const geo = occGeo(st.variant, occServiceRole(c), !!S.isDriver, S.side, occVisualHint(c));
    const m = st.blob = new THREE.Mesh(geo, occMat());
    const eyeRef = geo._occEyeY || 0.83;
    const crownRef = geo._occCrownY || 0.96;
    const sEye = Math.max(0.55, Math.min(1.0, ((S.eye ? S.eye.y : ci.eye.y) - S.cushionY) / eyeRef));
    const sRoof = (S.roofY - 0.045 - S.cushionY) / crownRef;
    m.position.set(S.x, S.cushionY, S.z);
    m.scale.setScalar(Math.max(0.5, Math.min(sEye, sRoof)));
    m.castShadow = false; m.receiveShadow = false;
    m.userData.occupant = true;                              // spare from any merge/batch pass
    // on the BODY, so a seated human pitches and rolls with the cabin
    ((grp.userData && grp.userData.carVisual) || grp).add(m);
    // the two legacy handles stay pointed at the real meshes: airside.js reads
    // `_occDriver` directly and gangs.js clears both.
    c._occDriver = c.occ.seats.find(q => q.slot === "driver")?.blob || null;
    c._occPass = c.occ.seats.find(q => q.slot !== "driver")?.blob || null;
  }
  // A CAR BORN PARKED IS BORN EMPTY. makeCar makes every car as traffic, and near
  // the camera a traffic car's seats are filled as it is built: a parked one made
  // there got a real driver before anybody could say it was parked, he counted as
  // its driver from then on, and nobody could take the car (cityAddParkedCar).
  let bornParked = false, bornSeated = false;      // (seated: parked by the book, and somebody is seen in it all the same, airside.js)
  // (the painted crew is in its car: city/carseats.js has the rule, for the glass and for everybody who asks who sits there)
  function occWanted(c) { return !bornParked && !!SEATS() && SEATS().crewed(c); }

  /* ---- REAL BODIES IN THE SEATS ------------------------------------------
     Near the player a seat stops being a blob and becomes a person. The body
     is CLAIMED wherever possible — npcLife.claimCity pulls somebody the world
     was already simulating (giglife.js's cabPassenger does exactly this for a
     fare) — so a street full of occupied cars adds bodies to seats, not to the
     population. Only when nobody can be claimed do we spawn.

     THE BUDGET IS THE WHOLE DESIGN. `OCC_RIG_D` is a hair past the
     interaction reach plus a sprint, and `OCC_RIG_CARS` caps how many cars may
     hold rigs at once, so the cost is bounded no matter how dense the jam.
     Everything past that ring stays a blob and costs one small mesh. */
  function occRigD() { return CBZ.isMobileDevice ? 26 : 36; }
  function occRigOff() { return CBZ.isMobileDevice ? 38 : 50; }
  function occRigForce() { return CBZ.isMobileDevice ? 54 : 68; }
  function occRigCap() { return CBZ.isMobileDevice ? 4 : 8; }
  const OCC_RIG_CARS = 8;                            // desktop ceiling (audit fallback)
  let occDeadCars = 0, occDeadN = 0;                 // rigged cars with nobody alive in them: last pass's count, and this one's
  let occRigCars = 0, occStat = { promoted: 0, claimed: 0, spawned: 0, jacks: 0, hostages: 0,
    react: { fight: 0, flee: 0, freeze: 0, beg: 0 } };
  /* WHERE A REAL BODY SITS, for ANY car seat — THE one placement. Traffic
     occupants (below), a drive-by crew (gangs.js), a motorcade detail, a cab
     driver and his fare (giglife.js), a gig rider (gigs.js) and a companion
     (boarding.js) all seat through CBZ.carSeatPlacement, because every one
     of them used to type its own and every one was wrong the same way.

     OWNER: "NPC driver cars — you see them OUTSIDE the car, slightly behind
     it." The old anchor was the bare cushion point, a 0.12 rad back pitch,
     no seat geometry and no scale: character.js's legacy chair pose keeps
     the hips a fixed height over the rig ROOT, so a full-size stylised adult
     rooted on the cushion sat hips-on-the-belt-line with his crown ~0.4 m up
     through the roof, leaning back through the pillar.

     Now it is exactly how the player sits his own seat (seatDriver) and how
     the door beats (boarding.js carSpec) land a body: rooted on the cabin
     FLOOR, in the car VISUAL's frame (so the body rides the suspension with
     the cabin), the cushion declared in the scaled group's units, and the
     scale from CBZ.carSeatFit — the ONE seated-fit solve — evaluated for the
     body actually claimed (npclife.js calls `fit(ch)` at attach, re-asserts
     the scale every sync and hands the body back its own size on detach). */
  function seatFrame(c) {
    const grp = c && c.group;
    return grp ? ((grp.userData && grp.userData.carVisual) || grp) : null;
  }
  // Distant cars start as an empty group. Refit anyone seated on that
  // temporary frame once the actual floor, wheel and suspension exist.
  function fitDeferredCrew(c) {
    function fit(p, id) {
      if (!p || p.dead || p.inCar !== c || p.group?.parent !== c.group || !p._npcAttached || p._npcAttached.carPose) return;
      const place = seatPlacement(c, seatFor(c, id));
      if (place) CBZ.npcLife?.attach?.(p, place.parent, place.anchor);
    }
    for (const id in c.seatOcc) fit(c.seatOcc[id]?.ref, id);
    fit(c.npcDriver, "driver");
    fit(c._gigFare, "rearR");
  }
  function seatPlacement(c, S) {
    const m = SEATS() && SEATS().of(c);
    const ci = m && m.ci;
    const parent = seatFrame(c);
    if (!S || !ci || !parent) return null;
    const id = S.id;
    return {
      parent: parent,
      anchor: {
        x: S.x, y: ci.floorY, z: S.z,
        // square to the car: the door beats (boarding.js carSpec) land every
        // body facing the seat's own heading, so the held seat must too
        pitch: 0, roll: 0, yaw: 0,
        pose: "sit", state: "sit",
        cushionH: Math.max(0.05, S.cushionY - ci.floorY), floorBelow: 0,
        seatKind: S.isDriver ? "car" : "carseat",
        fit: function (ch) { const F = CBZ.carSeatFit ? CBZ.carSeatFit(ch, c, id) : null; return F ? F.fit : 0.6; },
        carSeat: id,
      },
    };
  }
  function occPlacementFor(c, seat) {
    const S = SEATS() && SEATS().seat(c, seat.slot);
    return S ? seatPlacement(c, S) : null;
  }
  function occDraftOk(p, c) {
    if (!CBZ.npcLife || !CBZ.npcLife.draftableCity) return false;
    if (!CBZ.npcLife.draftableCity(p)) return false;
    // NEVER LET THE PLAYER SEE A BODY LEAVE THE PAVEMENT. giglife.js's
    // safeFareDraft is the shipped rule and this is it: far away is always
    // fine, near is only fine behind the camera.
    const P = CBZ.player; if (!P || !P.pos) return true;
    const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d2 = dx * dx + dz * dz;
    if (d2 > 90 * 90) return true;
    if (d2 < 40 * 40) return false;
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0, d = Math.sqrt(d2) || 1;
    return (Math.sin(yaw) * (dx / d) + Math.cos(yaw) * (dz / d)) < -0.15;
  }
  // SEAT ONE REAL BODY. Exported (CBZ.carOccupancySeat) because gangs.js seats
  // a drive-by crew into the same record — a crew rides in SEATS, not in a
  // private array beside them, which is what makes a drive-by car jackable
  // with the same reactions as any other occupied car.
  // he sits at once: he came standing, his head through the roof, and sank into the seat over the next half second
  function sitDown(ped) {
    const ch = ped.char; if (!ch || !ch.sitting || !CBZ.animChar) return;
    for (let i = 0; i < 8; i++) CBZ.animChar(ch, 0, 0.1);
  }
  function occSeatPed(c, seat, ped, opts) {
    if (!c || !seat || !ped) return false;
    const place = occPlacementFor(c, seat);
    if (!place || !CBZ.npcLife || !CBZ.npcLife.attach) return false;
    if (!CBZ.npcLife.attach(ped, place.parent, place.anchor)) return false;
    seat.ped = ped; seat.spawned = !!(opts && opts.spawned);
    ped.inCar = c; ped.controlled = true;
    ped._occCar = c; ped._occSeat = seat;
    if (seat.blob) seat.blob.visible = false;
    c.occ.rigs++;
    if (seat.slot === "driver" && !c.npcDriver) { c.npcDriver = ped; c._occOwnsDriver = true; }
    sitDown(ped);
    return true;
  }
  // how the painted body in that seat looks (the profile occGeo draws it from), or null
  function occLook(c, seat) {
    if (CBZ.stickLook || !seat || seat.variant == null || !seat.blob) return null;
    const hint = occVisualHint(c), L = (hint && OCC_SVC_PROFILES[hint]) || OCC_CIV_PROFILES, p = L[((seat.variant | 0) & 0x7fffffff) % L.length]; if (!p) return null;
    return { f: p.f === "f", build: p.f === "f" ? "f" : "m", skin: OCC_SKINS[p.sk % OCC_SKINS.length], hair: OCC_HAIRS[p.hr % OCC_HAIRS.length], hairStyle: p.hs, shirt: p.c1, pants: p.pn != null ? p.pn : 0x262a33 };
  }
  // Only the host promotes a traffic silhouette into a resident. Guests
  // either adopt a parked vehicle or receive a tracked vehicle from scratch.
  const remoteCabin = c => !!(c._netNid || c._netCar);
  // (calm: nobody has touched the car. He is dressed in pieces and stays the painted one behind the glass until he is ready)
  function occPromoteSeat(c, seat, calm) {
    if (seat.ped || !CBZ.npcLife || remoteCabin(c) || SEATS().bodyIn(c, seat.slot)) return false;
    // Never draft or spawn random civilian peds into SWAT vans, police cruisers,
    // emergency units, armored trucks, or crew-owned vehicles — and never
    // overwrite a driver seat already owned by an external driver (SWAT/cab/etc.).
    if (occServiceRole(c)) return false;
    if (seat.slot === "driver" && c.npcDriver && !c._occOwnsDriver) return false;
    const place = occPlacementFor(c, seat); if (!place) return false;
    /* THE ONE YOU SAW THROUGH THE GLASS IS THE ONE WHO SITS THERE. At twenty-six metres the painted driver
       became the first person to be had: a woman in a blue jacket turned into a bald man in red, and back
       again at thirty-eight. Whoever is taken is of the painted one's sex, and gets his skin, hair and clothes. */
    const look = occLook(c, seat);
    let ped = null, spawned = false, from = null;
    if (CBZ.npcLife.claimCity) {
      try { ped = CBZ.npcLife.claimCity("carOccupant", place, function (p) { if (look && p.gender && (p.gender === "f") !== look.f || !occDraftOk(p, c)) return false; from = { x: p.pos.x, y: p.pos.y, z: p.pos.z }; return true; }); } catch (e) { ped = null; }
    }
    if (ped) {
      ped._occFrom = from;
      // claimCity already attached it; finish the seat bookkeeping by hand.
      seat.ped = ped; ped.inCar = c; ped.controlled = true;
      ped._occCar = c; ped._occSeat = seat;
      c.occ.rigs++;
      if (seat.slot === "driver" && !c.npcDriver) { c.npcDriver = ped; c._occOwnsDriver = true; }
      occStat.claimed++;
    } else if (CBZ.npcLife.spawnCity) {
      const H = seat.H || (calm ? seat.H = {} : null); if (H && !calm && H.J) H.J.finish();          // (begun already: the rest of him now)
      try { ped = CBZ.npcLife.spawnCity("carOccupant", { x: c.pos.x, z: c.pos.z, rng: rng, parent: place.parent, anchor: place.anchor, soon: H }, look ? { gender: look.f ? "f" : "m" } : undefined); } catch (e) { ped = null; }
      if (!ped) return false;
      spawned = true; seat.H = null;
      seat.ped = ped; ped.inCar = c; ped.controlled = true;
      ped._occCar = c; ped._occSeat = seat; seat.spawned = true;
      c.occ.rigs++;
      if (seat.slot === "driver" && !c.npcDriver) { c.npcDriver = ped; c._occOwnsDriver = true; }
      occStat.spawned++;
    } else return false;
    if (seat.blob) seat.blob.visible = seat.slot === "driver" && !!ped._spawnHidden;
    if (look && CBZ.paintPerson && CBZ.crowdGPU && CBZ.crowdGPU.look) {
      const paint = function () { CBZ.paintPerson(ped, CBZ.crowdGPU.look(look)); };
      try {
        if (!calm || !CBZ.cityTailorLook) paint();
        else if (CBZ.cityTailorLook(ped, paint)) { ped._spawnHidden = true; ped._hidT = 0; ped.group.visible = false; if (seat.blob) seat.blob.visible = true; }
      } catch (e) {}
    }
    if (occArmed(c, seat) && !ped.armed) {
      ped.armed = true;
      ped.weapon = ped.weapon || (carHash(c.occ.hx, c.occ.hz, 690 + seat.row) < 0.7 ? "Pistol" : "SMG");
      ped.ammo = ped.ammo || 18;
      // the gun stays out of sight until it is drawn — a glove-box pistol is
      // not a threat display (actorweapons.js's own "gun away" intent flag).
      ped._holstered = true;
      if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(ped); } catch (e) {} }
    }
    occStat.promoted++; sitDown(ped);
    if (seat.harm > 0) seatHurt(c, seat, null, null);                                      // he was in a crash before you came near enough to see him
    return true;
  }
  /* WHO GETS OUT IN A MOMENT IS MADE IN THAT MOMENT. Whoever has had a knock and comes to speak to you, whoever has had enough of the
     shooting and runs, was made, painted and dressed in the step his door opened, 60 to 200 ms. True once all who are to be in it (or
     in `slot`) are there and dressed; false, he is still sitting there, ask again. A second and a half at the most. */
  function occSoon(c, slot) {
    if (!c.occ || !c.group || !occOn() || occServiceRole(c) || remoteCabin(c)) return true;
    const t = CBZ.waited ? CBZ.waited() : performance.now(); if (!(t - c._soonAsk < 1000)) c._soon0 = t; c._soonAsk = t; if (t - c._soon0 > 3500) return true;
    for (const st of c.occ.seats) {
      if (st.gone || (slot && st.slot !== slot)) continue;
      if (!st.ped) { if (st.slot === "driver" && c.npcDriver && !c._occOwnsDriver) continue; if (st.H && st.H.J && st.H.J.first) st.H.J.first(8); if (occPromoteSeat(c, st, true) && !c._occRigged) { c._occRigged = true; occRigCars++; } return false; }
      const p = st.ped; if (p._tailorJ && !p._tailorJ.done) { p._tailorJ.first(8); return false; }
      if (p._spawnHidden && !p.dead) { p._spawnHidden = false; p._hidT = 0; if (p.group) p.group.visible = true; }
    }
    return true;
  }
  function occPromote(c, all) {
    if (!c.occ || !c.group || remoteCabin(c)) return 0;
    // Non-civilian / service vehicles own their own personnel (SWAT team,
    // patrol officers, paramedics, guards, drive-by crew) and must never pull
    // random civilians off the street into their seats.
    if (occServiceRole(c)) return 0;
    // A FAILED CLAIM MUST NOT COST A SCAN PER FRAME. claimCity walks cityPeds;
    // if nobody is draftable (a quiet street, everybody in view) back off briefly.
    // On a successful promotion don't stall: let additional seats promote cleanly.
    const t = CBZ.now || 0;
    if (!all && t < (c._occTryT || 0)) return 0;
    let n = 0;
    for (let i = 0; i < c.occ.seats.length; i++) {
      const st = c.occ.seats[i];
      // A SEAT SOMEBODY LEFT STAYS EMPTY. Without the `gone` test the promoter
      // reads a vacated seat as an unfilled one and hands it a brand-new body —
      // measured: a car jacked once quietly refilled itself, 29 promotions
      // against 10 jacks, and the rig budget went to 12 cars against a cap of 3.
      if (st.ped || !SEATS().there(c, st)) continue;
      if (occPromoteSeat(c, st, !all)) { n++; if (!all) break; }   // one seat per tick unless forced
    }
    if (!all && !n) c._occTryT = t + 420;
    if (n && !c._occRigged) { c._occRigged = true; occRigCars++; }
    return n;
  }
  /* WHOEVER WAS BORROWED FROM A PAVEMENT GOES BACK TO ONE. He was let go where his car happened to be: in the fast lane at
     sixty, on foot, and the whole highway stood behind him. Where he came from, if nobody is looking there; else any
     pavement nobody is looking at. */
  function occHome(p) {
    const A = CBZ.city && CBZ.city.arena, unseen = function (q) { return !CBZ.npcTransitionSafe || CBZ.npcTransitionSafe(q.x, q.z, { minDistance: 24, maxDistance: 1e9, occlusion: true }); };
    let q = p._occFrom; p._occFrom = null; if (!p.pos || p.dead) return;
    for (let i = 0; i < 8 && !(q && unseen(q)) && A && A.randomSidewalkPoint; i++) q = A.randomSidewalkPoint();
    if (!q) return;
    p.pos.set(q.x, q.y || 0, q.z); p.path = null; if (p.target && p.target.set) p.target.set(q.x, 0, q.z);
    if (CBZ.bodyTeleported) CBZ.bodyTeleported(p);
  }
  // somebody you have shot is not handed back and painted whole again: out cold he
  // stays as he is, wounded he does until he is a street away
  function hurtStays(c, p) {
    if (p.dead) return false;
    if (p.ko > 0) return true;
    if (!(p.hp < (p.maxHp || 100))) return false;
    const P = CBZ.player && CBZ.player.pos; if (!P) return false;
    const x = c.pos.x - P.x, z = c.pos.z - P.z;
    return x * x + z * z < 120 * 120;
  }
  // HAND THE BODIES BACK. Off-camera inside occRigForce(), or cleanly once past
  // occRigForce() (where the sculpted occGeo matches the real rig through glass)
  // so distant cars in front of the camera never permanently deadlock the budget.
  function occDemote(c, force) {
    if (!c.occ || !c._occRigged || c._streetCourse || c._streetHandover) return false;
    if (!force) {
      const cm = CBZ.camera && CBZ.camera.position;
      const d2 = cm ? ((c.pos.x - cm.x) * (c.pos.x - cm.x) + (c.pos.z - cm.z) * (c.pos.z - cm.z)) : 1e9;
      const fd = occRigForce();
      if (d2 < fd * fd && CBZ.npcTransitionSafe &&
          !CBZ.npcTransitionSafe(c.pos.x, c.pos.z, { minDistance: 24, maxDistance: 80 })) return false;
    }
    // A BODY WITH A STORY STAYS, and the ones around it still go home. An
    // early `return` here used to abandon the sweep half-done, leaving the rig
    // count describing a car that no longer matched it.
    let left = 0;
    for (let i = 0; i < c.occ.seats.length; i++) {
      const st = c.occ.seats[i];
      const p = st.ped; if (!p) continue;
      if (p.dead && (p.culled || p.collected)) { seatLeft(c, st, p); continue; }              // (the morgue has had him: an empty seat)
      if (hurtStays(c, p)) { left++; continue; }
      if (p.dead || p.hostage || p._dbRole || p._njCarjack || p._inUnitSeat || p.armoredGuard || p.kind === "cop" || p._job || p._ride || p.recruited || st.frozen) { left++; continue; }
      try {
        if (st.spawned && CBZ.npcLife.destroyCity) CBZ.npcLife.destroyCity(p);
        else if (CBZ.npcLife.release) { CBZ.npcLife.release(p, { state: "walk" }); occHome(p); }
      } catch (e) { left++; continue; }
      p.inCar = null; p.controlled = false; p._occCar = null; p._occSeat = null;
      st.ped = null; st.spawned = false;
      if (st.blob && !st.gone) st.blob.visible = true;
      if (c.npcDriver === p && c._occOwnsDriver) { c.npcDriver = null; c._occOwnsDriver = false; }
    }
    c.occ.rigs = left;
    if (left || !c._occRigged) return false;
    c._occRigged = false; occRigCars = Math.max(0, occRigCars - 1);
    return true;
  }
  // Free a rig slot from a much farther rigged car so cars right beside the
  // player always win the live rig budget.
  function occReclaimFarRig(cm, myD2) {
    const list = CBZ.cityCars || [];
    let best = null, bestD2 = Math.max(myD2 * 2.2, 34 * 34);
    for (let i = 0; i < list.length; i++) {
      const other = list[i];
      if (!other || !other._occRigged || other.player || other.dead) continue;
      const ox = other.pos.x - cm.x, oz = other.pos.z - cm.z, od2 = ox * ox + oz * oz;
      if (od2 > bestD2) { bestD2 = od2; best = other; }
    }
    return best ? occDemote(best, bestD2 > 44 * 44) : false;
  }
  /* WHO ONLY DRIVES PAST. A person was made, dressed and seated for every car that came within reach, and unmade three seconds later:
     beside a full highway that was one after another, two milliseconds of every picture. Whoever goes by faster than one can walk up
     to him (seven metres a second, as seen from the player: not a car he drives along with) stays as he is behind the glass, the
     same skin, hair and clothes. Shot at, hit or dragged out he is a person at once, as ever (occPromote(c, true)). */
  let _plX = 0, _plZ = 0, _plVX = 0, _plVZ = 0;
  function playerPace(dt) {
    const P = CBZ.player && CBZ.player.pos; if (!P || !(dt > 0)) return; const vx = (P.x - _plX) / dt, vz = (P.z - _plZ) / dt, k = Math.min(1, dt * 6); _plX = P.x; _plZ = P.z;
    if (vx * vx + vz * vz > 120 * 120) return;      // (put somewhere else)
    _plVX += (vx - _plVX) * k; _plVZ += (vz - _plVZ) * k;
  }
  function passing(c) { const v = c.v || 0, h = c.heading || 0, x = Math.sin(h) * v - _plVX, z = Math.cos(h) * v - _plVZ; return x * x + z * z > 49; }
  function syncDriver(c, p) {
    if (!p.char) return;
    const target = Math.max(-1, Math.min(1, -(c._aiSteer || 0) * 1.4));
    const cur = p.char.driveSteer || 0;
    p.char.driveSteer = cur + (target - cur) * 0.18;
  }
  // (fresh: it is being built. Whoever makes one says in the next line whether anybody drives it: a real driver sat in a car meant to be empty)
  function syncOccupants(c, fresh) {
    if (c._bk === "motorcycle") {
      const rider = c.group?.userData?.carVisual?.userData?.leanRider;
      if (rider) rider.visible = !!(c.player || (c.npcDriver && !c.npcDriver.dead));
    }
    // Scripted drivers (including the motorcade) have no traffic seat record.
    const S = SEATS(), driver = c.npcDriver && c.npcDriver._npcAttached && S.bodyIn(c, "driver");
    if (driver) syncDriver(c, driver);
    if (!c._occDriver && !(c.occ && c.occ.seats.length)) return;
    const on = occWanted(c);
    if (on && c._occUnmade) { c._occUnmade = false; if (c.occ) for (const st of c.occ.seats) if (!st.blob && !st.gone) seatBody(c, st); }
    if (!c.occ) {                                     // legacy path
      if (c._occDriver) c._occDriver.visible = on && !S.bodyIn(c, "driver");
      if (c._occPass) c._occPass.visible = on && !S.bodyIn(c, "shotgun");
      return;
    }
    const seats = c.occ.seats;
    let alive = 0, dead = 0;
    for (let i = 0; i < seats.length; i++) {
      const st = seats[i];
      if (st.ped) { if (st.ped.dead) dead++; else alive++; }
      if (st.ped && st.ped.dead && (st.ped.culled || st.ped.collected)) { seatLeft(c, st, st.ped); continue; }
      const in_ = !bornParked && S.there(c, st), p = st.ped || (in_ && S.bodyIn(c, st.slot));
      if (p && p !== driver && st.slot === "driver") syncDriver(c, p);
      // a promoted seat shows its rig, not its blob; a seat somebody LEFT is
      // empty for good — the fact changed, so the glass must change with it.
      // A named crew has no placeholder mesh. Release the street spawn latch
      // inside the cabin as soon as each rider's outfit is ready, even then.
      if (on && p && !p.dead && p._spawnHidden && p.inCar === c && !st.gone &&
          p._npcAttached && !p._tailorJ && p.group?.parent === seatFrame(c)) {
        p._spawnHidden = false; p._hidT = 0; p.group.visible = true;
        CBZ.npcLife?.syncAttached?.(p, .25);
      }
      const want = in_ && (!p || !!(!p.dead && p._spawnHidden && !p.group?.visible));
      if (!st.blob) continue;
      if (st.blob.visible !== want) st.blob.visible = want;
    }
    if (dead && !alive && c._occRigged) occDeadN++;
    if (!on || fresh === true || remoteCabin(c)) return;
    // PROMOTION / DEMOTION. One seat per car per tick, bounded car count.
    const cm = CBZ.camera && CBZ.camera.position; if (!cm) return;
    const dx = c.pos.x - cm.x, dz = c.pos.z - cm.z, d2 = dx * dx + dz * dz;
    const rd = occRigD(), ro = occRigOff(), cap = occRigCap();
    if (d2 < rd * rd && CBZ.npcLife && CBZ.npcLife.attach && (c._occRigged || !passing(c))) {
      // (a car that holds only the dead does not stop the next one's people from being real: two of those at the most)
      if (c._occRigged || occRigCars - Math.min(2, occDeadCars) < cap || (d2 < 22 * 22 && occReclaimFarRig(cm, d2))) {
        occPromote(c, false);
      }
    } else if (d2 > ro * ro && c._occRigged) occDemote(c, false);
  }

  /* ============================================================
     THE PLAYER AT THE WHEEL — CAR_DRIVER_VISIBLE

     OWNER: "fix the appearance of how player driving car in third person like
     if player was driving towards you." Today his car is EMPTY, and it is
     empty on purpose: `occWanted` refuses `c.player`, and the drive loop
     force-hid the real rig every single frame because FPS/view toggles kept
     re-showing a STANDING body whose head came out through the roof.

     Hiding the body was never the fix — SEATING it is. Two things had to exist
     first, and now do: a cabin with a floor and a cushion to sit on
     (playercars.js's dressCabin), and a pose that reads as driving rather than
     as sitting at a desk (character.js's "drive" seat posture).

     WHY THE REAL RIG AND NOT THE CHEAP BLOB. Outfits are the game — the
     clothing store, the origins, the jewellery all land on THIS rig — and a
     player who dressed himself must be the person visible at the wheel of his
     own car. That is exactly ONE full rig, the one already built and animated
     for him; traffic keeps the merged vertex-coloured blob it has always used
     (addOccupants above), so a jam of sixty cars still costs sixty small
     meshes and not sixty skeletons. Near = real, far = cheap, and the split
     falls on the only body the player can inspect.

     HOW IT HOLDS THE SEAT. Per-frame world write from the car's own matrix —
     npclife.js's attach/syncAttached grammar minus the re-parent, because
     clothes.js, wounds.js and the weapon sockets all assume this rig is a
     direct child of the arena root. Everything else (the sink onto the
     cushion, the fold of the legs, the hands) is the shared seat solve, told
     `kind: "car"`.
  ============================================================ */
  // (this file guards every other CBZ.CONFIG read, because a headless harness
  // can load it without config.js — so the flag has to create the bag, not
  // assume it)
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.CAR_DRIVER_VISIBLE == null) CBZ.CONFIG.CAR_DRIVER_VISIBLE = true;

  const _drvV = new THREE.Vector3();
  const drv = { car: null, fit: 1, steer: 0, fpHid: false, leanHid: false };

  /* THE ONE CABIN QUERY. Hands back playercars.js's authored cabin frame when
     there is one, and derives an equivalent from the greenhouse box when there
     is not (the legacy box rig, a registered custom group),
     so no consumer ever has two code paths. null = this thing has no cabin at
     all — a bike, an open boat — and every caller degrades to nothing. */
  function cabinFrame(car) {
    const grp = car && (car.group || car);
    if (!grp || !grp.userData) return null;
    if (/motorcycle|helicopter|boat/.test(grp.userData.carStyle || "")) return null;
    const ci = occSeatAnchor(grp);
    if (!ci) return null;
    if (ci.dressed) return ci;
    /* A BOX WITH NO DRESSED CABIN (the legacy box rig, a registered custom
       group) still gets a whole seat model: the same carseats.js layout,
       read off the greenhouse, cached on the group so every query agrees. */
    if (grp.userData._cabinDerived && grp.userData._cabinDerived.src === ci.baseY + "|" + ci.peakY + "|" + ci.cx) {
      return grp.userData._cabinDerived;
    }
    const beltY = ci.baseY, gh = Math.max(0.16, ci.peakY), w = ci.w || 1.8;
    const roofY = beltY + gh;
    const dims = grp.userData.vehicleDims;
    const cl = Math.max(1.2, ((dims && dims.length) || 4.4) * 0.42);
    const zF = ci.cx + cl * 0.5, zR = ci.cx - cl * 0.5;
    const floorY = Math.max(0.05, beltY - Math.max(0.30, gh * 0.9));
    const S = CBZ.carSeats;
    const kind = S ? (S.KIND_BY_STYLE[grp.userData.carStyle] || null) : null;
    const L = S ? S.layout({ cabW: w, zR: zR, zF: zF, beltY: beltY, roofY: roofY, floorY: floorY }, kind) : null;
    if (!L) return null;
    const D = L.drive, drv = L.seats[0], rear = L.seats.find(function (x) { return x.row === 1; });
    const out = {
      baseY: beltY, peakY: gh, cx: ci.cx, w: w,
      beltY: beltY, roofY: roofY, floorY: D.floorY, zRear: zR, zFront: zF, rows: L.rows, kind: L.kind,
      zRoofRear: D.zTR,
      cushionY: D.cushionY, seatX: D.seatX, seatZ: D.seatZ, rearSeatZ: rear ? rear.z : null,
      wheel: { x: D.wheelX, y: D.wheelY, z: D.wheelZ, r: D.wheelR, rake: 0.42 },
      eye: { x: drv.eye.x, y: drv.eye.y, z: drv.eye.z },
      doorX: D.halfW, windowTopY: roofY - 0.05, dashTopY: D.dashTopY, dashFaceZ: D.dashFaceZ,
      seatLayout: { kind: L.kind, rows: L.rows, seats: L.seats, doors: L.doors },
      dressed: false, derived: true, src: ci.baseY + "|" + ci.peakY + "|" + ci.cx,
    };
    grp.userData._cabinDerived = out;
    return out;
  }
  CBZ.carCabinInfo = function (car) { return cabinFrame(car); };

  /* HOW BIG IS THE DRIVER? This rig is stylised — its head is 24% of its
     height where a real one is 13% (character.js says so in its own comment) —
     so a 1:1 adult folded into a real-sized cabin puts his crown ~0.2 m
     through the headliner. The cars are not the thing to change: their
     dimensions are published spec and the whole silhouette law hangs off them.
     So solve the seat solve BACKWARDS for the one uniform scale that lands
     this body's eye on the cabin's authored eye height, then cap it so the
     crown still clears the roof. It lands near 0.6 on a sedan and near 0.75 in
     a van, which is the same answer the merged blob has always reached by
     eyeballing a constant — except this one is derived, and it is per-body, so
     a woman or a teenager gets her own. */
  function fitSeatedRig(ch, ci) {
    const m = CBZ.charSeatMetrics ? CBZ.charSeatMetrics(ch) : null;
    if (!m) return 0.6;
    const cush = Math.max(0.02, ci.cushionY - ci.floorY);
    function solve(target, over) {
      if (!(target > 0)) return 1;
      // world hip = max(cush + hipPad*s, hipFloor*s); world eye/top = hip + over*s
      const a = (target - cush) / (m.hipPad + over);          // cushion branch
      if (a > 0 && cush >= (m.hipFloor - m.hipPad) * a) return a;
      return target / (m.hipFloor + over);                    // low-clamp branch
    }
    const s = Math.min(
      solve(ci.eye.y - ci.floorY, m.eyeOverHip),
      solve((ci.roofY - 0.05) - ci.floorY, m.topOverHip));
    return Math.max(0.50, Math.min(1.0, s));
  }

  function driverWanted(car) {
    if (CBZ.CONFIG.CAR_DRIVER_VISIBLE === false) return false;
    const P = CBZ.player, ch = CBZ.playerChar;
    if (!P || P.dead || P._aircraft) return false;            // cockpit_view owns aircraft
    if (!ch || !ch.group || !car || car.dead) return false;
    if (car._raceCar) return false;                            // a stock car carries its own helmeted driver
    return true;
  }

  /* WHICH CHAIR. The seat the player holds in the ONE occupancy map
     (city/carseats.js) — any seat of any body, a van's middle place or an
     SUV's third row as much as the wheel. A car he is in without a claim (a
     scripted seat, an old save) reads as the wheel, or as the passenger seat
     when passengerseat.js says he is riding. */
  function playerSeatOf(car) {
    const S = CBZ.carSeats; if (!S) return null;
    const own = S.playerSeat(car);
    if (own) return own;
    const pax = CBZ.cityPaxAboard && CBZ.cityPaxAboard(car);
    return S.seat(car, pax ? "shotgun" : "driver") || S.seat(car, "driver");
  }
  CBZ.carPlayerSeat = playerSeatOf;

  /* THE LIVE COCKPIT — only in the car the player sits in. Its instruments
     (city/cardash.js), the wheel turning with the steering input, and in
     driver first person a pair of forearms and hands ON the rim (the rig's
     own arms are hidden there: its shoulders are at the lens). They are his
     body's own, mirrored (fphands.js). */
  const live = { car: null, spin: null, hands: null };
  const _armInv = new THREE.Matrix4(), _armS = [new THREE.Vector3(), new THREE.Vector3()];
  function dropLive() {
    if (CBZ.carDash) CBZ.carDash.leave();
    if (live.hands && live.hands.parent) live.hands.parent.remove(live.hands);
    const arms = live.hands && live.hands.userData.arms;
    if (arms && arms.parent) arms.parent.remove(arms);
    if (live.spin) live.spin.rotation.z = 0;
    live.car = null; live.spin = null; live.hands = null;
  }
  function tickLive(car, vis, ci, ch, seat, fp, steerLeft) {
    if (live.car !== car) {
      dropLive();
      live.car = car;
      if (CBZ.carDash && !ci.dash) CBZ.carDash.fit(vis, ci);      // (a cab nobody gave a board gets one)
      if (CBZ.carDash) CBZ.carDash.board(car, vis, ci);           // its instruments (city/cardash.js), which run themselves from here
      const steer = vis.getObjectByName(ci.steerName || "cabin_steer");
      live.spin = steer ? (steer.getObjectByName("cabin_steer_spin") || null) : null;
    }
    // (his hands show from the driver's own eyes alone: there they are made at once, else when it is known how they close on this rim)
    if (live.spin && !live.hands && CBZ.carCabinHands && ch && ch.skinSlots) {
      const see = !!(fp && seat && seat.isDriver);
      if (see || CBZ.carCabinHandsReady(ci.wheel && ci.wheel.r, ci.wheel && ci.wheel.tube)) {
        live.hands = CBZ.carCabinHands(ci.wheel && ci.wheel.r, ci.wheel && ci.wheel.tube);
        live.spin.add(live.hands);
        // the ARMS hang off the steer group: the rim turns, the shoulders do not
        if (live.hands.userData.arms && live.spin.parent) live.spin.parent.add(live.hands.userData.arms);
      }
    }
    if (live.spin) live.spin.rotation.z = -steerLeft * 1.55;       // ~90° of wheel at full lock
    if (live.hands) {
      const on = !!(fp && seat && seat.isDriver);
      live.hands.visible = on;
      const arms = live.hands.userData.arms;
      if (arms) arms.visible = on;
      if (on && arms && live.hands.userData.tick && live.spin.parent) {
        // the driver's shoulders, carried into the steer group's frame: off
        // the seat's eye (right = -X, back = -Z in the car body)
        const steer = live.spin.parent;
        steer.updateMatrix();
        _armInv.copy(steer.matrix).invert();
        const eye = (seat && seat.eye) || ci.eye;
        for (let i = 0; i < 2; i++) {
          const x = i === 0 ? -1 : 1;
          if (eye) _armS[i].set(eye.x + x * 0.19, eye.y - 0.25, eye.z - 0.07).applyMatrix4(_armInv);
          else _armS[i].set(x * 0.20, 0.04, -0.50);
        }
        live.hands.userData.tick(live.spin, _armS);
      }
    }
  }

  /* THE ROOT IN THE SEAT, for a man driving and for a man dead at the wheel. */
  function inTheSeat(ch, car, vis, ci, seat, seatId, s) {
    const cush = seat ? seat.cushionY : ci.cushionY;
    vis.updateWorldMatrix(true, false);
    _drvV.set(seat ? seat.x : ci.seatX, ci.floorY, seat ? seat.z : ci.seatZ).applyMatrix4(vis.matrixWorld);
    ch.group.position.copy(_drvV);
    // the rig faces its own local +Z and so does the car body, so the car's
    // full attitude (terrain pitch, weight-transfer roll, heading) copies over
    // one-for-one — the driver leans with the car. The BODY's world
    // attitude (vehicles.js bodyAttitude: the spring-damper pitch/roll rides
    // the visual, not the group), so the seated rig tilts with the cabin he
    // is sitting in rather than ~3 degrees off it.
    vis.getWorldQuaternion(ch.group.quaternion);
    if (ch.group.scale.x !== s) ch.group.scale.setScalar(s);
    ch.group.visible = true;
    ch.sitting = true;
    ch.crouch = false; ch.slidePose = false; ch.pronePose = false; ch.typing = false;
    // cushion/floorBelow are GROUP-LOCAL (the seat solve runs inside the scaled
    // group), so the world clearance is divided back out by the fit.
    if (!ch.seatRef || ch.seatRef.kind !== "car" || ch.seatRef._fit !== s || ch.seatRef._seat !== seatId) {
      ch.seatRef = { cushion: (cush - ci.floorY) / s, floorBelow: 0, kind: "car", _fit: s, _seat: seatId };
    }
  }
  function seatDriver(car, dt) {
    const ch = CBZ.playerChar;
    const ci = cabinFrame(car);
    if (!ci) return false;
    const seat = playerSeatOf(car);
    const grp = car.group;
    const vis = (grp.userData && grp.userData.carVisual) || grp;
    const seatId = seat ? seat.id : "driver";
    if (drv.car !== car || drv.seatId !== seatId) {
      drv.car = car; drv.seatId = seatId; drv.steer = 0;
      drv.fit = fitSeatedRig(ch, seat
        ? { cushionY: seat.cushionY, floorY: ci.floorY, eye: seat.eye, roofY: seat.roofY }
        : ci);
    }
    inTheSeat(ch, car, vis, ci, seat, seatId, drv.fit);
    // the heading RATE is the steering signal a wheel nobody reports can
    // still show (a chauffeur, the traffic AI). +heading turns the nose toward
    // local +X, the car's left.
    let dh = car.heading - (car._drvHeading == null ? car.heading : car._drvHeading);
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    car._drvHeading = car.heading;
    const rateLeft = Math.max(-1, Math.min(1, (dh / Math.max(0.001, dt)) * 1.35));
    const atWheel = !!(seat && seat.isDriver) && !(CBZ.cityPaxAboard && CBZ.cityPaxAboard(car));
    // A PASSENGER HAS NO WHEEL: his hands ease back to rest.
    drv.steer += ((atWheel ? -rateLeft : 0) - drv.steer) * Math.min(1, dt * 8);
    ch.driveSteer = drv.steer;
    // FIRST PERSON: drop the parts of this body that are AT the camera — the
    // head and the chest — and keep the legs in the footwell.
    const fp = !!(CBZ.carFpActive && CBZ.carFpActive());
    if (drv.fpHid !== fp) {
      drv.fpHid = fp;
      if (ch.neck) ch.neck.visible = !fp;
      const sk = ch.skinSlots;
      if (sk) {
        const near = (sk.torso || []).concat(sk.collar || []);
        for (let i = 0; i < near.length; i++) if (near[i]) near[i].visible = !fp;
      }
    }
    /* THE ARMS GO TOO — the rig's shoulders are at the lens. The arm GROUPS
       are hidden (a prop socketed on a hand goes with them); at the wheel the
       live cockpit's own forearms hold the rim instead, and out of the window
       (CAR_FP_LEAN) the gun viewmodel's arms take over. */
    const armsHid = fp;
    if (drv.leanHid !== armsHid) {
      drv.leanHid = armsHid;
      const pr = ch.parts;
      if (pr) { if (pr.la) pr.la.visible = !armsHid; if (pr.ra) pr.ra.visible = !armsHid; }
    }
    const steerLeft = atWheel && Number.isFinite(car._steerInput) ? car._steerInput : rateLeft;
    tickLive(car, vis, ci, ch, seat, fp && !(CBZ.carLeanActive && CBZ.carLeanActive()), steerLeft);
    if (CBZ.animChar) CBZ.animChar(ch, 0, dt);
    return true;
  }

  /* Everything the seat owns, handed back. Called on exit, on death, on any
     frame the player is not driving (city/view.js's visibility pass) — the rig
     must never be left scaled down, folded, or missing its head. */
  function releaseDriver() {
    dropLive();
    const ch = CBZ.playerChar;
    /* A CAR SEAT NOBODY HERE IS HOLDING. The door beat (boarding.js, CBZ.
       moves.board) ends with the rig folded into the seat, scaled to its fit,
       and hands it to seatDriver. A car that does not want the walking rig
       at the wheel (a Bullring stock car: its own helmeted driver is you)
       never runs seatDriver, so drv.car stayed null and this returned early:
       the seated, wheel-holding, shrunk rig walked out of the car with you
       ("floating, holding a wheel"). A rig in a car seat with no door beat
       playing is stood up here, whoever folded it. */
    const orphan = !drv.car && ch && ch.seatRef && ch.seatRef.kind === "car" &&
      !(CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(CBZ.player));
    if (!drv.car && !orphan) return false;
    drv.car = null; drv.seatId = null; drv.steer = 0; drv.fit = 1;
    if (ch) {
      ch.sitting = false; ch.seatRef = null; ch.driveSteer = 0;
      ch.seatBlend = null; ch.postureSink = null; ch.seatLean = 0;   // (the rig refunds its own seat sink as it stands)
      if (ch.group) {
        ch.group.scale.setScalar(1);
        ch.group.rotation.x = 0; ch.group.rotation.z = 0;
      }
      if (ch.neck) ch.neck.visible = true;
      const sk = ch.skinSlots;
      if (sk) {
        const near = (sk.torso || []).concat(sk.collar || []);
        for (let i = 0; i < near.length; i++) if (near[i]) near[i].visible = true;
      }
      if (ch.parts) { if (ch.parts.la) ch.parts.la.visible = true; if (ch.parts.ra) ch.parts.ra.visible = true; }
    }
    drv.fpHid = false;
    drv.leanHid = false;
    return true;
  }
  CBZ.carDriverRelease = releaseDriver;
  /* DEAD IN YOUR SEAT. Whoever dies in his seat stays in it. The street's
     drivers did (npclife.js slumps them); you were put out on the road first
     and fell over beside the car. At the wheel your head goes down on it and
     the car rolls on with nobody driving it; in any other seat you sink where
     you sit, and somebody who is driving drives on. You stay with the car until
     the hospital. push {x, z}: the way the round was going. False = no seat to
     stay in (a bike, a boat), and the old way out. */
  let deadAt = null;
  CBZ.cityDieAtWheel = function (push, head) {
    const P = CBZ.player, car = P && P._vehicle, ch = CBZ.playerChar;
    // (his seat and his size in it are worked out here: whether the drive loop had already sat him down this frame does not matter)
    const ci = car && car.group && !car.dead ? cabinFrame(car) : null;
    if (!P || !P.driving || !ch || !ci) return false;
    // somebody else has the wheel (a cab, a friend): the car is his, nothing about how it goes is touched
    const seat = playerSeatOf(car), npcRide = !!(CBZ.cityPaxNpcRide && CBZ.cityPaxNpcRide(car)), driven = npcRide || !!(car.npcDriver && !car.npcDriver.dead), v = car.v || 0, vx = car.vx, vz = car.vz;
    const fit = drv.car === car ? drv.fit : fitSeatedRig(ch, seat ? { cushionY: seat.cushionY, floorY: ci.floorY, eye: seat.eye, roofY: seat.roofY } : ci);
    P.driving = false; P._vehicle = null;                  // (the chair stays his: carseats.js asks cityDeadAtWheel)
    if (CBZ.carAudio) CBZ.carAudio.stop();
    if (!driven) liftWheels(car);
    if (CBZ.cityDemotePlayerCar && !npcRide) CBZ.cityDemotePlayerCar(car);
    releaseDriver();                                       // (the first person's hidden head and hands come back)
    if (CBZ.cityPaxRelease) CBZ.cityPaxRelease(car);
    car.player = false;
    if (!driven) { car.ai = false; setBrake(car, false); }
    // nobody has it: the coasting a bailed-out car does (passengerseat.js), until it stops or meets something
    if (!driven) { car.v = v; car.vx = vx != null ? vx : Math.sin(car.heading || 0) * v; car.vz = vz != null ? vz : Math.cos(car.heading || 0) * v;
    car._runaway = v > 0.5; car.abandoned = true; if (v > 0.5) car.wreckT = Math.max(car.wreckT || 0, 9); }
    deadAt = { car, seat, fit, push: push || null, head: !!head, slumped: false };
    if (driven) CBZ.carDriverShock(car, null, push ? { x: P.pos.x - push.x * 8, z: P.pos.z - push.z * 8 } : null);
    holdDead();
    return true;
  };
  CBZ.cityDeadAtWheel = function (car) { return !!deadAt && deadAt.car === car; };
  function holdDead() {
    const D = deadAt, P = CBZ.player, ch = CBZ.playerChar;
    if (!D) return;
    const car = D.car, ci = car.group && car.group.parent && !car.dead ? cabinFrame(car) : null;
    if (!P.dead || !ci) {                                  // out of the hospital; or the car is gone, or blew up with you in it
      deadAt = null; if (CBZ.carSeats) CBZ.carSeats.releaseRef(car, P); releaseDriver();
      if (P.dead && CBZ.cityRagdoll && CBZ.city && CBZ.city.playerActor) CBZ.cityRagdoll(CBZ.city.playerActor, null, { x: Math.cos(car.heading || 0), y: 0.3, z: -Math.sin(car.heading || 0) }, 22);
      return;
    }
    const vis = (car.group.userData && car.group.userData.carVisual) || car.group;
    inTheSeat(ch, car, vis, ci, D.seat, D.seat ? D.seat.id : "driver", D.fit);
    P.pos.set(car.pos.x, car.group.position.y, car.pos.z); P.vy = 0;
    if (D.slumped || !CBZ.charSeatSlump) return;
    D.slumped = true;
    const h = car.heading || 0, p = D.push, sx = D.seat ? D.seat.x : 1, o = { driver: !D.seat || !!D.seat.isDriver, door: Math.abs(sx) < 0.2 ? 0 : sx < 0 ? -1 : 1, head: D.head };
    if (p) o.push = { x: p.x * Math.cos(h) - p.z * Math.sin(h), z: p.x * Math.sin(h) + p.z * Math.cos(h) };       // in his own frame
    const lies = CBZ.charSeatSlump(ch, rng() * 9 + 1, o);
    if (lies && lies.wheel) CBZ.carHornLean(car, null);
  }
  /* SOMEBODY LIES ON THE HORN: it sounds until he is pulled off it, the car
     burns, or its battery has had enough. While the car still rolls it wanders
     off its line, the way his weight hangs on the wheel. */
  const LEAN = [];
  CBZ.carHornLean = function (car, who) {
    if (!car || LEAN.some((q) => q.car === car)) return;
    LEAN.push({ car, who, t: 10 + rng() * 8, turn: (rng() < 0.5 ? -1 : 1) * (0.05 + 0.08 * rng()) });
  };
  /* SOMEBODY IS SHOT DEAD IN THE SEAT BESIDE HIM. The man at the wheel drove on
     as if nothing had been. He screams, and the rest is his nerve: a hard man
     puts his foot down and is gone, through whatever light there is, for a
     quarter of a minute; most stand on the brake, and once the car is still
     they are out of the door and running, and it stands there with the dead man
     in it. Whoever is too stiff with fright to get out drives after all. */
  const SHOCK = [], HORNS = [];
  CBZ.carDriverShock = function (car, who, from, quiet) {
    if (!car || car.dead || car.player || !car.pos) return false;
    if (from && from.x != null && who) car._shotAt = { x: from.x, z: from.z };          // (where they run from once it stands: leaveTick)
    if (SHOCK.some((q) => q.car === car)) return false;
    const d = car.npcDriver && !car.npcDriver.dead ? car.npcDriver : null;
    if (d === who || !(d || car.ai)) return false;
    if (d && !quiet && CBZ.voice && CBZ.voice.say) CBZ.voice.say(d, "besideMe");
    if (d) { d.fear = 10; d.alarmed = Math.max(d.alarmed || 0, 8); }
    if (!car.ai || (d && d._cbzDriving)) return true;                         // (a friend at the wheel: he goes where he was told)
    const hard = d ? (d.armed || d.gang ? 0.2 : 0) + (d.aggr || 0) > 0.55 : carHash(car.pos.x, car.pos.z, 0x5ec) < 0.3;
    SHOCK.push({ car, how: hard ? "go" : "brake", t: 0, x: from && from.x != null ? from.x : car.pos.x - Math.sin(car.heading || 0) * 6, z: from && from.z != null ? from.z : car.pos.z - Math.cos(car.heading || 0) * 6, v0: car.baseV, r0: car.reckless });
    return true;
  };
  function shockTick(dt) {
    for (let i = SHOCK.length - 1; i >= 0; i--) {
      const q = SHOCK[i], c = q.car; q.t += dt;
      if (!c.group || !c.group.parent || c.dead || c.player || c.abandoned || !c.ai) { SHOCK.splice(i, 1); continue; }
      if (q.how === "brake") {
        c._pullHoldT = 0.4; setBrake(c, true);
        if (!(Math.hypot(c.vx || 0, c.vz || 0) < 1.2 && q.t > 0.7) && q.t < 5) continue;
        if (q.t < 7 && !occSoon(c)) continue;
        c._pullHoldT = 0;
        if (occBail(c, q.x, q.z)) { SHOCK.splice(i, 1); continue; }
        q.how = "go"; q.t = 0;
      }
      c._pullFleeT = 0.4; c.reckless = true; c.baseV = Math.max(q.v0 || 0, ((CBZ.CITY && CBZ.CITY.traf && CBZ.CITY.traf.cruise) || [7, 12])[1] * 1.5);
      if (q.t > 15) { c.reckless = q.r0; c.baseV = q.v0; SHOCK.splice(i, 1); }
    }
  }
  CBZ.onUpdate(38.4, function (dt) {
    if (deadAt) holdDead();
    if (SHOCK.length) shockTick(dt);
    if (!LEAN.length && !HORNS.length) return;
    const c = CBZ.camera.position; let near = 80;
    // (a wire pinched under a folded nose: it sounds until the battery is out of it)
    for (let i = HORNS.length - 1; i >= 0; i--) { const q = HORNS[i]; if (!q.car.group || !q.car.group.parent || q.car.dead || q.car.player || !q.car._crash || (q.t -= dt) <= 0) { HORNS.splice(i, 1); continue; } if (q.w > 0) { q.w -= dt; continue; } near = Math.min(near, Math.hypot(q.car.pos.x - c.x, q.car.pos.z - c.z)); }
    for (let i = LEAN.length - 1; i >= 0; i--) {
      const q = LEAN[i], car = q.car, on = q.who ? occCorpseStays(car, q.who) : !!deadAt && deadAt.car === car;
      if (!on || car.dead || (q.t -= dt) <= 0) { LEAN.splice(i, 1); continue; }
      const v = Math.hypot(car.vx || 0, car.vz || 0);
      if (v > 1.5 && !car._airborne) { const a = q.turn * Math.min(1, v / 6) * dt, s = Math.sin(a), k = Math.cos(a), x = car.vx; car.heading += a; car.vx = x * k + car.vz * s; car.vz = car.vz * k - x * s; }
      near = Math.min(near, Math.hypot(car.pos.x - c.x, car.pos.z - c.z));
    }
    if (CBZ.hornHold) CBZ.hornHold(near < 80 ? near : null);
  });
  /* THE SEATED NUMBERS FOR ANY BODY IN ANY SEAT — the fit, the floor the
     root sits on and the cushion — exactly as seatDriver solves them, so the
     door beats (boarding.js) land a body in the pose the seat then holds. */
  CBZ.carSeatFit = function (ch, car, seatId) {
    const ci = cabinFrame(car);
    if (!ci || !ch) return null;
    const S = CBZ.carSeats;
    const seat = S ? S.seat(car, seatId || "driver") : null;
    const fit = fitSeatedRig(ch, seat
      ? { cushionY: seat.cushionY, floorY: ci.floorY, eye: seat.eye, roofY: seat.roofY }
      : ci);
    return {
      fit: fit, floorY: ci.floorY, cushionY: seat ? seat.cushionY : ci.cushionY,
      x: seat ? seat.x : ci.seatX, z: seat ? seat.z : ci.seatZ,
    };
  };
  CBZ.carDriverSeated = function () { return !!drv.car; };
  /* THE SEAT SOLVE, FOR A FRAME THIS LOOP DID NOT RUN. When somebody else is
     driving (city/boarding.js's companion errand) the player loop stands down,
     and the body in the cabin still has to be seated, scaled, leaned and
     animated. That is this function and nothing else, so the passenger file
     calls it rather than growing a second copy of a solve this one owns.
     Returns false when the thing has no cabin (a bike, a hull). */
  CBZ.carSeatPlayer = function (car, dt) {
    return !!(driverWanted(car) && seatDriver(car, dt || 0.016));
  };
  CBZ.carDriverAudit = function () {
    let occ = 0, cars = 0;
    const list = CBZ.cityCars || [];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.occ && c.occ.seats.length) {
        cars++;
        for (let k = 0; k < c.occ.seats.length; k++) if (!c.occ.seats[k].gone) occ++;
        continue;
      }
      if (!c._occDriver) continue;
      cars++; occ++; if (c._occPass) occ++;
    }
    return {
      driverFlag: CBZ.CONFIG.CAR_DRIVER_VISIBLE !== false,
      driverRigSeated: drv.car ? 1 : 0,
      driverFit: drv.car ? +drv.fit.toFixed(3) : null,
      npcOccupantCars: cars,
      npcOccupantMeshes: occ,      // merged blobs, NEVER full rigs — the budget
    };
  };

  /* THE RATCHET. `blobSeats` + `rigSeats` is the whole occupant budget; the
     rate rows are MEASURED, not claimed (the doctrine's "an audit nobody has
     executed is not a measurement"), so the back-seat number the owner asked
     for can be checked against the world instead of against this comment. */
  CBZ.carOccupancyAudit = function () {
    const list = CBZ.cityCars || [];
    let populated = 0, blobSeats = 0, rigSeats = 0, goneSeats = 0, armedSeats = 0;
    let backseatCars = 0, frontPassCars = 0, live = 0, frozen = 0, held = 0, rigCars = 0;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c.occ || !c.occ.seats.length) continue;
      const on = occWanted(c);
      if (on) live++;
      populated++;
      if (c._occRigged) rigCars++;
      let rear = 0, front = 0;
      for (let k = 0; k < c.occ.seats.length; k++) {
        const st = c.occ.seats[k];
        if (st.gone) { goneSeats++; continue; }
        if (st.ped) rigSeats++; else blobSeats++;
        if (st.armed) armedSeats++;
        if (st.frozen) frozen++;
        if (st.hostage) held++;
        if (st.row) rear++; else if (st.slot !== "driver") front++;
      }
      if (rear) backseatCars++;
      if (front) frontPassCars++;
    }
    return {
      flag: occOn(), reactFlag: CBZ.CONFIG.JACK_REACTIONS !== false,
      cars: list.length, populated: populated, driving: live,
      blobSeats: blobSeats, rigSeats: rigSeats, emptiedSeats: goneSeats,
      rigCars: rigCars, rigCap: occRigCap(), armedSeats: armedSeats,
      // MEASURED occupancy rates over the live world (owner asked for ~1/10 in
      // the back). These are read off the record, never off the constants.
      backseatRate: populated ? +(backseatCars / populated).toFixed(3) : 0,
      frontPassRate: populated ? +(frontPassCars / populated).toFixed(3) : 0,
      meanOccupants: populated ? +((blobSeats + rigSeats) / populated).toFixed(2) : 0,
      jacks: occStat.jacks, reactions: occStat.react,
      promoted: occStat.promoted, claimed: occStat.claimed, spawned: occStat.spawned,
      frozenSeated: frozen, hostagesHeld: held, hostagesTaken: occStat.hostages,
    };
  };

  // Every named model has a stable body class. The old random fallback could
  // turn a Prius or a Yellow Cab into a pickup/van, which made the traffic mix
  // look broken rather than varied. Unknown models fall back to a normal sedan.
  function modelBodyKind(model) {
    if (model && model.body) return model.body;
    const nm = model ? model.name : "";
    if (/F-150|Caravan|Sprinter|Transit|truck|pickup/i.test(nm)) return /Caravan|Sprinter|Transit|van/i.test(nm) ? "van" : "pickup";
    if (/van|cargo/i.test(nm)) return "van";
    if (/Charger|Mustang|Camaro|Challenger|muscle/i.test(nm)) return "muscle";
    if (/Cherokee|SUV|Model X|Model Y|Cybertruck|Escalade|Tahoe|Range/i.test(nm)) return "suv";
    if (/Corvette|911|370Z|Aventador|Enzo|Veyron|coupe|Ferrari|Porsche/i.test(nm)) return "coupe";
    if (/Prius|Civic|Golf|hatch/i.test(nm)) return "hatch";
    return "sedan";
  }
  const CAR_T = 1350;                       // kg in one unit of car.mass
  function vehicleProfile(model, body) {
    const s = model ? model.s || 1 : 1;
    const bk = body || modelBodyKind(model);
    /* WEIGHT is a real one now (city/crashphys.js BODY, kg): `mass` is the same
       number in the 1.35 t cars everything else counts in (carstrike.js, the
       cook-off). A loaded tractor-trailer is 27 t, not four saloons. */
    const own = ownMetal(model);
    let mass = CBZ.crashPhys.kg(own || bk) / CAR_T, repair = { coupe: 1.18, muscle: 1.1, suv: 1.12, pickup: 0.98, van: 0.94, semi: 0.72, truck: 0.78, hatch: 0.9 }[bk] || 1;
    if (bk === "boat") {
      const mSpec = CBZ.marineHulls && CBZ.marineHulls.specFor ? CBZ.marineHulls.specFor({ model: model }) : null;
      mass = mSpec && mSpec.massT > 0 ? mSpec.massT : 2.2;
      repair = 1.15;
    }
    if (s > 1.35 && !own) { mass *= 0.94; repair *= 1.25; }     // exotics are lighter and expensive to fix
    return { mass, repair };
  }
  // the name in crashphys.js BODY a model has a weight and a metal of its own under (its style; a bus line's style is the bus's), or null
  function ownMetal(model) {
    const s = model && (model.detailStyle || model.style), k = s && (CBZ.crashPhys.BODY[s] ? s : s.split("-")[0]), B = k && CBZ.crashPhys.BODY[k];
    return B && B.own ? k : null;
  }

  /* ONE FINISHED BODY PER LOOK, CLONED PER CAR. A road car's visual used to
     be finished per spawn: playercars.js handed out a clone of its style
     template, then THIS car's brand face and fleet livery were bolted on
     (carparts.js; a police cruiser's skin decals copy the door's own
     triangles), the seams sealed, the interior shell added, every part merged
     into its buckets (the merge itself was cached, its key and the walk were
     not) and the doors baked shut. 100-230 ms a cruiser, ambulance or parked
     car on a 4x-throttled core, at the moment it arrived.
     Everything in that list is a pure function of the LOOK: the silhouette,
     its marque, the fleet livery and the model's design bolt-ons. Only the
     paint is the car's own. So the finished body is built once per look,
     kept off the scene, every geometry and material on it marked _shared
     (crashdeform.js copies a _shared geometry before it dents it, every
     teardown skips _shared), and each car is a clone(true) of it with its
     door rig cloned beside it and its own paint minted by recolorBody. */
  const _bodyTpl = new Map();
  function lookKey(style, model) {
    const P = CBZ.carParts;
    const brand = (model && model.brand) || (P && P.brandForStyle ? P.brandForStyle(style) : "");
    // the catalog NAME and the fleet UNIT number (a cruiser's door and roof
    // carry it, emergencykit.js) are part of the look; the colour never is
    return style + "|" + brand + "|" + (model ? (model.name || "?") : "") + "|" + ((model && model.livery) || "") +
      "|" + ((model && model.designStyle) || "") + "|" + ((model && model.unit) || "") + "|" + (model ? (model.s || 1) : 1);
  }
  function lookOf(model) {
    const style = CBZ.cityInferCarStyle(model) || "tesla-3";
    const key = lookKey(style, model);
    let tpl = _bodyTpl.get(key);
    if (tpl === undefined) {
      const J = lookJobs.get(key); if (J) { lookJobs.delete(key); J.finish(); tpl = _bodyTpl.get(key); }        // (under way: the rest of it, now)
      if (tpl === undefined) { tpl = finishBody(style, model); _bodyTpl.set(key, tpl); }
    }
    return { style: style, tpl: tpl, key: key };
  }
  /* THE FIRST OF A LOOK ON A PHONE. The catalogue is never warmed there (MBs a look), so
     the first Hauler to come down your street was modelled from nothing in the step it was
     given its body: 45 to 1,100 ms on the Mac, by the model (own bench of the 26 street
     cars, 2026-12-22; 107 to 277 ms in the look runs), three times that on a phone, and
     again whenever a look had been let go of. Now it is begun when a car of it is on its
     way, a piece at a time after the steps (core/loop.js inPieces), and the car is given
     its body when the look is there. lookReady asks and answers; who cannot wait calls
     lookOf as ever. */
  const lookJobs = new Map();                  // key -> the job at it
  const lookWait = [];                         // cars whose cell has come and whose look has not (wakeSlice)
  function* lookSteps(model, style, key) {
    if (CBZ.cityCarTemplateSteps) { yield* CBZ.cityCarTemplateSteps(style, model); yield; }
    if (_bodyTpl.has(key)) return true;
    const tpl = yield* finishSteps(style, model);
    if (!_bodyTpl.has(key)) _bodyTpl.set(key, tpl);
    return true;
  }
  function lookReady(model, any, first) {        // (any: on every machine, not only where the catalogue is never warmed; first: the nearest car of all waits for nobody else's)
    if (!any && CBZ.deviceClass !== "phone" || !CBZ.inPieces || !CBZ.cityBuildPlayerCarVisual || !CBZ.cityInferCarStyle) return true;
    const style = CBZ.cityInferCarStyle(model) || "tesla-3", key = lookKey(style, model);
    // (who asks still means to have it: a car that stood parked between a hundred metres and sixty had its look made, let go of
    // after eight seconds as worn by nobody, and made again, all the while you stood there)
    if (_bodyTpl.has(key)) { lookJobs.delete(key); _lookSeen.set(key, performance.now()); return true; }
    let J = lookJobs.get(key);
    if (J && J.done) { lookJobs.delete(key); if (J.value !== true) return true; J = null; }        // (it threw: the old way finds out. Made and let go of since: again)
    // A template can finish after its car has left the queue. Release
    // that slot even when nobody asks for that model again.
    if (!J && lookJobs.size >= 4) for (const [id, job] of lookJobs) if (job.done) lookJobs.delete(id);
    if (!J) { if (lookJobs.size >= (first ? 6 : 4)) return false; lookJobs.set(key, J = CBZ.inPieces(lookSteps(model, style, key), { name: "car " + style, soon: !!first })); }
    return false;
  }
  /* A CAR BESIDE YOU WHOSE LOOK IS NOT MADE (you were put down there, or it came round a corner). It was finished whole in that step, 100
     to 210 ms on a phone. Now all hands go to it, a quarter of a second or two; only if it is still not there after a second and a
     half of steps (core/loop.js waited) is the rest of it done at once. -> has it waited long enough? */
  function overdue(c) {
    const style = CBZ.cityInferCarStyle(c.model) || "tesla-3", key = lookKey(style, c.model), t = CBZ.waited ? CBZ.waited() : performance.now();
    if (!(t - c._lookAsk < 4000)) c._lookAsk = c._lookT0 = t; else c._lookAsk = t;
    const made = _bodyTpl.has(key); if (made && !c._lookMade) c._lookT0 = t; c._lookMade = made;      // (now whoever sits in it: they have their own second and a half)
    let J = lookJobs.get(key); if (!J && !_bodyTpl.has(key) && CBZ.inPieces) lookJobs.set(key, J = CBZ.inPieces(lookSteps(c.model, style, key), { name: "car " + style, soon: true }));
    if (J && !J.done && J.first) J.first(t - c._lookT0 > 500 ? 14 : 9, t - c._lookT0 > 500 ? -1 : 0);
    return t - c._lookT0 > (t - c._lookT0 < 4000 && CBZ.sightCanSee && !CBZ.sightCanSee(c.pos.x, null, c.pos.z, 3) ? 4000 : 1500);      // (whom nobody sees has time)
  }
  /* THE FIRST OF A LOOK IS BUILT BEFORE IT IS NEEDED. Finishing a look the
     first time is the expensive part (the style's loft, cabin and doors in
     playercars.js, its face and livery): a cruiser was ~0.5 s on a 4x core.
     The emergency fleet (every police unit, the ambulance, the pumper, the
     SWAT truck) goes first in the desktop prefetch queue. A car needed
     before its turn takes the same job to completion in lookOf. */
  function fleetModels() {
    const EK = CBZ.emergencyKit, M = EK && EK.models;
    if (!M) return [];
    const out = [];
    (M.interceptor || []).forEach(function (m) { out.push(m); });
    (M.pursuit || []).forEach(function (m) { out.push(m); });
    ["ambulance", "firetruck", "towtruck", "bearcat"].forEach(function (k) { if (M[k]) out.push(M[k]); });
    return out;
  }
  function warmNow(list) {
    if (!CBZ.cityBuildPlayerCarVisual || !CBZ.cityInferCarStyle) return;
    for (let i = 0; i < list.length; i++) { try { lookOf(list[i]); } catch (e) {} }
  }
  let warmQ = null;
  /* WHAT IS WARMED IS WHAT THIS WORLD CAN SPAWN. A finished look is a whole
     body template (loft, cabin, doors, face: MBs) kept for the page's life.
     The city's streets can show any catalogue car and any fleet unit, so the
     city warms all of them. The disaster island stands four town models
     (world/island_vehicles.js CBZ.islandTownModels); warming the city's whole
     catalogue there filled memory with ~60 bodies no match could ever show,
     a few more every match (tools/probes/disaster-leak.mjs). A world that
     publishes its own list warms only that. */
  function warmIdle(only) {
    if (warmQ) return;
    const E = CBZ.cityEcon;
    warmQ = only ? only.slice() : fleetModels().concat((E && Array.isArray(E.CARS)) ? E.CARS : []);
    const step = function (dl) {
      // one look per slice, and only into a slice with room for it
      if (dl && !dl.didTimeout && dl.timeRemaining() < 8) { schedule(); return; }
      while (warmQ.length) {
        const m = warmQ.shift();
        if (!m || !CBZ.cityInferCarStyle) continue;
        const style = CBZ.cityInferCarStyle(m) || "tesla-3", key = lookKey(style, m);
        if (_bodyTpl.has(key) || lookJobs.has(key)) continue;
        if (CBZ.inPieces && g.mode === "city") {
          // One speculative look at a time, behind work a player can see.
          // A real spawn can take over at any yield, without building twice.
          const job = CBZ.inPieces((function* () {
            try { return yield* lookSteps(m, style, key); }
            finally {
              if (lookJobs.get(key) === job) lookJobs.delete(key);
              if (warmQ.length) schedule();
            }
          })(), { name: "fleet " + style, later: 2 });
          lookJobs.set(key, job);
          return;
        }
        try { lookOf(m); } catch (e) {}
        break;
      }
      if (warmQ.length) schedule();
    };
    const schedule = function () {
      if (window.requestIdleCallback) window.requestIdleCallback(step, { timeout: 3000 });
      else setTimeout(step, 200);
    };
    schedule();
  }
  CBZ.cityWarmCarLooks = function (list) { if (list) warmNow(list); else warmIdle(); };
  function markShared(root) {
    root.traverse(function (o) {
      if (o.geometry) o.geometry._shared = true;
      const m = o.material;
      if (Array.isArray(m)) m.forEach(function (x) { if (x) x._shared = true; });
      else if (m) m._shared = true;
    });
  }
  function finishBody(style, model) { return toEnd(finishSteps(style, model)); }
  function* finishSteps(style, model) {
    let visual = null;
    // model rides along so carparts.js can apply the BRAND face + per-model
    // identity (incl. the taxi roof sign the unified path used to drop).
    try { visual = CBZ.cityBuildPlayerCarVisual(style, null, null, model); } catch (e) { visual = null; }
    if (!visual) return null;
    yield;
    // Wheels stay as individual meshes (tagged playerWheel) so the driven car can
    // spin them; everything else merges into a few meshes — the city is draw-call
    // bound (core/profile.js), and an unmerged hero mesh per car would blow that.
    const keep = new Set();
    visual.traverse(function (o) { if (o.userData && o.userData.playerWheel) keep.add(o); });
    const rider = visual.userData.leanRider;
    if (rider) {
      // Keep the rider as a removable unit. His armour and limbs share
      // meshes, like the static panels on the bike.
      yield* mergeStaticSteps(rider, keep);
      rider.visible = false;
      // An actual rig reference in an Object3D userData block is JSON
      // serialised by every subsequent clone. Resolve it on the clone only.
      visual.userData.leanRider = true;
    }
    const s = model ? (model.s || 1) : 1;
    if (!visual.userData.vehicleDims) visual.userData.vehicleDims = { width: 2, length: 4.4 * s, height: 1.5, wheelbase: 2.7 };
    const dims = visual.userData.vehicleDims;
    // hole-proof the panel work before it gets baked into the merge buckets
    // (bikes/aircraft/boats have open frames by design — no shell, no sealing)
    if (!/motorcycle|helicopter|boat/.test(style)) {
      sealSeams(visual, dims);
      // A LOFTED BODY (playercars.js + carbody.js) is a closed shell with real
      // wheel wells and a sealed cabin: the dark hole-proofing blocks would
      // only poke through its curved hood and deck, so it gets none.
      if (!visual.userData.loftBody) addInteriorShell(visual, dims, null);
    }
    yield;
    yield* mergeStaticSteps(visual, keep);
    yield;
    yield* bakeShutDoors(visual);
    markShared(visual);
    const rig = visual._cbzDoorRig;
    if (rig) { rig.doors.forEach(markShared); if (rig.lid) markShared(rig.lid); }
    return visual;
  }
  function cloneBody(tpl) {
    const v = tpl.clone(true);
    // the handles playercars.js re-resolves on its own clones, re-resolved on ours
    const u = tpl.userData;
    if (u.mainRotor) v.userData.mainRotor = v.getObjectByName("heli_mainRotor");
    if (u.tailRotor) v.userData.tailRotor = v.getObjectByName("heli_tailRotor");
    if (u.boatProp) v.userData.boatProp = v.getObjectByName("boat_prop");
    if (u.leanRider) v.userData.leanRider = v.getObjectByName("moto_rider");
    // the door rig lives OFF the graph (bakeShutDoors): clone it beside the body
    const rig = tpl._cbzDoorRig;
    if (rig) {
      const shut = [];
      for (const o of v.children) if (o.userData && o.userData.doorsShut) shut.push(o);
      v._cbzDoorRig = lazyDoorRig(rig, shut);
    }
    return v;
  }
  /* A DOOR IS CLONED WHEN SOMEBODY USES IT. Every car used to clone its four
     live door leaves and its lid (each a group of meshes) beside the baked
     shut copy it draws: ~3.4k objects on the parked fleet at the downtown
     spawn, for doors that never open. The leaves are now cloned the first
     time anything asks for them (rig.doors / rig.lid: a door posed, a lid
     opened, gore, a respray of an opened car); until then the specs answer
     from the look's own leaves and a respray is remembered (`_paint`,
     playercars.js recolorBody) and painted on when they are made. */
  function lazyDoorRig(rig, shut) {
    const R = { shut: shut, split: false, frontGlass: rig.frontGlass, _lazy: true, _made: false, _paint: null, _d: null, _l: null,
      _specs: rig.doors.map(function (d) { return d.userData.carDoor; }), _lidSpec: rig.lid ? rig.lid.userData.carLid : null };
    function make() {
      if (R._made) return;
      R._made = true;
      R._d = rig.doors.map(function (d) { const c = d.clone(true); c._cbzOpenT = 0; return c; });
      R._l = rig.lid ? rig.lid.clone(true) : null;
      if (R._l) R._l._cbzOpenT = 0;
      if (R._paint != null && CBZ.cityRecolorCarBody) {
        for (let i = 0; i < R._d.length; i++) CBZ.cityRecolorCarBody(R._d[i], R._paint);
        if (R._l) CBZ.cityRecolorCarBody(R._l, R._paint);
      }
    }
    Object.defineProperty(R, "doors", { enumerable: true, configurable: true, get: function () { make(); return R._d; }, set: function (v) { make(); R._d = v; } });
    Object.defineProperty(R, "lid", { enumerable: true, configurable: true, get: function () { make(); return R._l; }, set: function (v) { make(); R._l = v; } });
    return R;
  }
  CBZ.cityCarBodyTemplates = function () { return { looks: _bodyTpl.size }; };

  // UNIFIED car visual: build the SAME detailed model the player drives, painted
  // for THIS car, so it looks identical parked, in traffic, and while driven —
  // no more swap-on-entry (a car was a small box rig until you stole it, then
  // popped into a different hero mesh of a different colour). Falls back to the
  // lightweight box rig when the visual system isn't loaded (headless / gallery).
  function buildCar(model, paintKeep) {
    if (!CBZ.cityBuildPlayerCarVisual || !CBZ.cityInferCarStyle) return buildCarBox(model);
    const grp = new THREE.Group();
    const bt = modelBodyKind(model);
    const baseColor = model ? model.color : 0x3c6fd6;
    // per-car clearcoat tint so a row of one model still reads as varied
    // (a body built again after it was shed keeps the paint it had: paintKeep)
    const tint = 0.86 + rng() * 0.28;
    const paintHex = paintKeep != null ? paintKeep : new THREE.Color(baseColor).multiplyScalar(tint).getHex();
    // (the street catalogue is a vehicle world's: the jail's yard van is not a reason to build it)
    // (a phone builds a look when the first car of it comes into range, never the catalogue)
    if (!warmQ && !(CBZ.isMobileDevice && g.mode === "city") && (g.mode === "city" || (CBZ.islandModeOn && CBZ.islandModeOn(g.mode)))) {
      const own = g.mode === "survival" && CBZ.islandTownModels ? CBZ.islandTownModels() : null;
      warmIdle(own);
    }
    const L = lookOf(model), style = L.style, tpl = L.tpl;
    if (!tpl) return buildCarBox(model);
    const visual = cloneBody(tpl);
    if (CBZ.cityRecolorCarBody) CBZ.cityRecolorCarBody(visual, paintHex);
    grp.add(visual);
    grp.userData.carVisual = visual;
    grp.userData.carStyle = style;
    grp.userData.bodyKind = bt;
    grp.userData.designStyle = (model && model.designStyle) || bt;
    grp.userData.vehicleDims = visual.userData.vehicleDims;
    grp.userData.paintHex = paintHex;
    grp.userData.lookKey = L.key;
    if (CBZ.carLodPrepare) CBZ.carLodPrepare(grp);   // city/carlod.js: queue this style's far-LOD twins (built over frames, once per style)
    return grp;
  }

  function buildCarBox(model) {
    const grp = new THREE.Group();
    const s = model ? model.s : 1;
    const len = 4.2 * s;
    const color = model ? model.color : 0x3c6fd6;
    // a steered palette: dim/lighten the model colour a touch per-car so a
    // row of the same model still varies, plus a clearcoat-ish emissive sheen.
    const tint = 0.86 + rng() * 0.28;
    const c3 = new THREE.Color(color).multiplyScalar(tint);
    const paintHex = c3.getHex();
    // shiny clearcoat body (fresh per car so it carries THIS colour + reflections)
    const paint = vmat("paint", paintHex, { emissive: c3.clone().multiplyScalar(0.18).getHex(), ei: 0.5 });
    const trim = vmat("plastic", 0x16181c, { emissive: 0x070809, ei: 0.25 });

    // Use the model's stable body class so named traffic always reads correctly.
    let bt = modelBodyKind(model);

    // shared dimensions, tuned per body type below
    let w = 2.0, hullH = 0.62, hullY = 0.7, wheelR = 0.45, halfTrack = 0.98;
    let roofW = 1.62, roofH = 0.66, roofD = len * 0.42, roofY = 1.45, roofZ = -0.1;
    let topFrac = 0.8, raked = false;

    if (bt === "sedan") {
      w = 1.94; hullH = 0.64; hullY = 0.72; wheelR = 0.46; halfTrack = 0.99;
      roofW = 1.56; roofH = 0.62; roofD = len * 0.42; roofY = 1.42; roofZ = -0.12; topFrac = 0.84;
    } else if (bt === "hatch") {
      w = 1.84; hullH = 0.66; hullY = 0.72; wheelR = 0.44; halfTrack = 0.94;
      roofW = 1.52; roofH = 0.74; roofD = len * 0.53; roofY = 1.48; roofZ = -0.2; topFrac = 0.88;
    } else if (bt === "suv") {
      w = 2.1; hullH = 0.9; hullY = 0.86; wheelR = 0.54; halfTrack = 1.06;
      roofW = 1.82; roofH = 0.84; roofD = len * 0.52; roofY = 1.78; roofZ = -0.04; topFrac = 0.92;
    } else if (bt === "pickup") {
      w = 2.08; hullH = 0.82; hullY = 0.82; wheelR = 0.54; halfTrack = 1.06;
      // cab sits forward; an open bed sits behind it
      roofW = 1.72; roofH = 0.76; roofD = len * 0.32; roofY = 1.66; roofZ = len * 0.18; topFrac = 0.94;
    } else if (bt === "muscle") { // long-hood American muscle: wide, low, fat rear
      w = 2.06; hullH = 0.6; hullY = 0.66; wheelR = 0.5; halfTrack = 1.03;
      roofW = 1.6; roofH = 0.56; roofD = len * 0.3; roofY = 1.3; roofZ = -0.2; topFrac = 0.8;
    } else if (bt === "van") { // tall slab-sided cargo box, short hood
      w = 2.14; hullH = 1.36; hullY = 1.06; wheelR = 0.5; halfTrack = 1.06;
      roofW = 1.96; roofH = 0.5; roofD = len * 0.4; roofY = 2.02; roofZ = len * 0.18; topFrac = 0.98;
    } else { // coupe — sports car: low, wide, raked
      w = 2.04; hullH = 0.5; hullY = 0.58; wheelR = 0.47; halfTrack = 1.01;
      roofW = 1.5; roofH = 0.52; roofD = len * 0.34; roofY = 1.18; roofZ = -0.16; topFrac = 0.74; raked = true;
    }

    // ---- HULL (the deformable body the crumpler caves in). chamfered wedge,
    //      kept centred at y≈0.78 so crumpleCar's 0.78-baseline math still lands. ----
    const body = new THREE.Mesh(wedgeGeo(w, hullH, len, topFrac, bt === "coupe" ? 0.92 : 1, 1), paint);
    body.position.y = 0.78; body.castShadow = false; grp.add(body);   // blob shadows ground cars
    // raise/lower the visual hull to its type's ride height without breaking the
    // crumpler baseline (it sets body.position.y = 0.78 - c*0.14): nudge via the
    // group children offset instead — keep body at 0.78 and float a skirt.
    if (hullY !== 0.7) body.position.y = 0.78 + (hullY - 0.72);

    // ---- ROOF / CABIN (the deformable greenhouse). ----
    const cabin = new THREE.Mesh(wedgeGeo(roofW, roofH, roofD, topFrac * 0.94, raked ? 0.6 : 0.8, 0.95), paint);
    cabin.position.set(0, roofY, roofZ); grp.add(cabin);
    grp.userData.body = body; grp.userData.cabin = cabin;   // crash crumpling
    grp.userData.crashBase = { bodyY: body.position.y, bodyZ: body.position.z, cabinY: cabin.position.y, cabinZ: cabin.position.z };

    // glass on the greenhouse
    addGlass(grp, roofW, roofD, roofY, roofH, raked);
    // legible interior behind the (now genuinely transparent) glass
    addCabinFurniture(grp, roofW, roofH, roofD, roofY, roofZ, trim);
    grp.userData.cabinInfo = { baseY: roofY - roofH / 2, peakY: roofH, cx: roofZ, w: roofW };

    // a contrasting belt-line / bumpers so the body isn't one flat colour
    const beltY = 0.78 + (hullY - 0.72) - hullH * 0.18;
    const belt = boxMesh(w + 0.04, 0.16, len * 0.96, trim);
    belt.position.set(0, Math.max(0.5, beltY), 0); grp.add(belt);

    // pickup bed walls (an open box behind the cab)
    if (bt === "pickup") {
      const bedY = 0.78 + (hullY - 0.72) + hullH * 0.32;
      const bedmat = paint;
      const sideD = len * 0.42;
      [w / 2 - 0.06, -w / 2 + 0.06].forEach((bx) => {
        const wall = boxMesh(0.1, 0.26, sideD, bedmat);
        wall.position.set(bx, bedY + 0.13, -len * 0.22); grp.add(wall);
      });
      const tail = boxMesh(w - 0.1, 0.26, 0.1, bedmat);
      tail.position.set(0, bedY + 0.13, -len * 0.44); grp.add(tail);
    }
    // coupe rear spoiler
    if (bt === "coupe") {
      const spoiler = boxMesh(w * 0.74, 0.07, 0.2, trim);
      spoiler.position.set(0, 0.78 + (hullY - 0.72) + hullH * 0.42, -len * 0.46); grp.add(spoiler);
    }
    // muscle: a black hood scoop + a low ducktail wing so it reads aggressive
    if (bt === "muscle") {
      const scoop = boxMesh(w * 0.36, 0.13, len * 0.18, trim);
      scoop.position.set(0, 0.78 + (hullY - 0.72) + hullH * 0.5, len * 0.26); grp.add(scoop);
      const wing = boxMesh(w * 0.8, 0.08, 0.16, trim);
      wing.position.set(0, 0.78 + (hullY - 0.72) + hullH * 0.5, -len * 0.46); grp.add(wing);
    }
    // van: a side-crease + a roof cap so the tall slab doesn't read as a brick
    if (bt === "van") {
      const cap = boxMesh(roofW + 0.06, 0.1, roofD, paint);
      cap.position.set(0, roofY + roofH * 0.5, roofZ); grp.add(cap);
    }
    if (bt === "hatch") {
      const spoiler = boxMesh(roofW * 0.92, 0.07, 0.16, trim);
      spoiler.position.set(0, roofY + roofH * 0.52, -len * 0.43); grp.add(spoiler);
    }

    // Small universal cues matter at traffic distance: mirrors, door cuts and a
    // rear plate make the silhouette read as a vehicle instead of stacked boxes.
    [1, -1].forEach((side) => {
      const mirror = boxMesh(0.18, 0.12, 0.26, trim);
      mirror.position.set(side * (roofW * 0.56), roofY - roofH * 0.18, roofZ + roofD * 0.28); grp.add(mirror);
      const seam = boxMesh(0.025, hullH * 0.68, 0.035, trim);
      seam.position.set(side * (w * 0.505), 0.78 + (hullY - 0.72) + hullH * 0.1, -len * 0.05); grp.add(seam);
    });
    const plate = boxMesh(w * 0.28, 0.14, 0.025, vmat("metal", 0xe8edf2, { emissive: 0x25282c, ei: 0.25 }));
    plate.position.set(0, 0.78 + (hullY - 0.72) - hullH * 0.08, -len * 0.5 - 0.085); grp.add(plate);

    if (model && model.livery === "taxi") {
      const sign = boxMesh(0.72, 0.22, 0.34, cmat(0xf8e46b, { emissive: 0x5a4a14, ei: 0.45 }));
      sign.position.set(0, roofY + roofH * 0.62, roofZ); grp.add(sign);
      const check = boxMesh(w + 0.025, 0.1, len * 0.48, trim);
      check.position.set(0, 0.78 + (hullY - 0.72) + hullH * 0.28, -len * 0.05); grp.add(check);
    }
    const detail = model && model.detailStyle;
    if (detail && /^tesla-/.test(detail)) {
      const roofGlass = boxMesh(roofW * 0.72, 0.035, roofD * 0.5, vmat("glass", 0x111d26, { emissive: 0x061018, ei: 0.35 }));
      roofGlass.position.set(0, roofY + roofH * 0.51, roofZ - roofD * 0.04); grp.add(roofGlass);
      const cleanNose = boxMesh(w * 0.72, 0.06, 0.03, paint);
      cleanNose.position.set(0, 0.78 + (hullY - 0.72) - hullH * 0.05, len * 0.5 + 0.02); grp.add(cleanNose);
    }
    if (detail === "cybertruck") {
      const cyberGlass = vmat("glass", 0x111d26, { emissive: 0x061018, ei: 0.35 });
      const tonneau = boxMesh(w * 0.86, 0.08, len * 0.34, trim);
      tonneau.position.set(0, roofY - roofH * 0.2, -len * 0.28); grp.add(tonneau);
      [1, -1].forEach((side) => {
        const sideGlass = boxMesh(0.035, roofH * 0.52, roofD * 0.7, cyberGlass);
        sideGlass.position.set(side * roofW * 0.51, roofY, roofZ); grp.add(sideGlass);
      });
    }
    if (detail && /ferrari|enzo|veyron|aventador|porsche/.test(detail)) {
      [1, -1].forEach((side) => {
        const intake = boxMesh(0.035, 0.18, len * 0.2, trim);
        intake.position.set(side * w * 0.505, 0.78 + (hullY - 0.72), -len * 0.05); grp.add(intake);
      });
    }

    // shared FRONT FASCIA: a dark grille + a slim bumper bar so every nose has a
    // face (and a chrome-ish bumper at the tail). Cheap boxes; one trim material.
    const noseY = 0.78 + (hullY - 0.72) - hullH * 0.05;
    const grille = boxMesh(w * 0.7, hullH * 0.55, 0.08, trim);
    grille.position.set(0, noseY, len * 0.5 - 0.03); grp.add(grille);
    [len * 0.5 + 0.02, -len * 0.5 - 0.02].forEach((bz) => {
      const bump = boxMesh(w * 0.96, 0.18, 0.12, trim);
      bump.position.set(0, 0.78 + (hullY - 0.72) - hullH * 0.38, bz); grp.add(bump);
    });

    addWheels(grp, halfTrack, len * (bt === "van" ? 0.34 : 0.32), wheelR);
    addLights(grp, w, 0.78 + (hullY - 0.72) + hullH * 0.05, len * 0.5, -len * 0.5);
    grp.userData.bodyKind = bt;
    grp.userData.designStyle = model && model.designStyle || bt;
    grp.userData.vehicleDims = { width: w, length: len, height: roofY + roofH * 0.5, wheelbase: len * (bt === "van" ? 0.68 : 0.64) };
    // same hole-proofing as the unified visual: seal thin-panel seams and drop
    // a dark interior shell inside the hull (merges into the trim/tire bucket)
    sealSeams(grp, { width: w });
    addInteriorShell(grp, { width: w, length: len, shellTop: 0.78 + (hullY - 0.72) + hullH * 0.45 }, trim);
    mergeStaticCarParts(grp, new Set([body, cabin]));
    return grp;
  }

  /* A CAR NOBODY CAN SEE IS NOT BUILT YET. In the streamed city (core/
     citystream.js) a car placed outside the keep circle (a lot's parked car
     across the continent, a marina's, a dealer row's) gets its record, its
     place in CBZ.cityCars and an EMPTY group now; the body (~5 ms and ~1 MB
     of geometry each, measured: 144 of them at the downtown spawn) is built
     by a streamer job when the player comes within sight, long before it can
     be seen (the keep circle is the fog band plus the playable radius). */
  const DEFER_DIMS = { width: 2, length: 4.6, height: 1.5, wheelbase: 2.7 };
  function materializeCar(c) {
    if (!c._deferred) return;
    c._deferred = false; c._builds = (c._builds | 0) + 1;
    c._shed = false;
    const built = buildCar(c.model, c.group && c.group.userData ? c.group.userData.paintHex : null);
    const grp = c.group;
    while (built.children.length) grp.add(built.children[0]);
    for (const k in built.userData) grp.userData[k] = built.userData[k];
    grp.visible = !c._sleep;          // (a shed sleeper built by its cell stays hidden until it wakes)
    const prof = vehicleProfile(c.model, grp.userData && grp.userData.bodyKind);
    c._bk = grp.userData && grp.userData.bodyKind;
    const d = grp.userData && grp.userData.vehicleDims;
    if (d) { if (c.dims && c.dims !== d) Object.assign(c.dims, d); else c.dims = d; grp.userData.vehicleDims = c.dims; }
    c.mass = prof.mass; c.repair = prof.repair;
    tagTailMeshes(c);
    if (c.seatOcc || c.npcDriver || c._gigFare) fitDeferredCrew(c);
    addOccupants(c);
    if (c._left && c._left !== "all" && c.occ) for (const st of c.occ.seats) if (c._left.indexOf(st.slot) >= 0) { st.gone = true; if (st.blob) st.blob.visible = false; if (SEATS()) SEATS().release(c, st.slot); }
    // (a body built again after a shed is dressed again: c._dress keeps every dressing)
    const hooks = c._afterBuild || (c._wasShed ? c._dress : null); c._afterBuild = null;
    if (hooks) for (const f of hooks) { try { f(c); } catch (e) { console.error("[car after-build]", e); } }
    c._builtN = c.group.children.length;
  }
  CBZ.cityMaterializeCar = materializeCar;
  // dress a car (livery, lightbar...) now, or the moment its body exists
  CBZ.cityWhenCarBuilt = function (c, fn) {
    if (!c) return;
    (c._dress || (c._dress = [])).push(fn);
    if (c._deferred) (c._afterBuild || (c._afterBuild = [])).push(fn);
    else fn(c);
  };
  /* THE ROOT A VEHICLE IS BUILT UNDER: the live vehicle world's. Gang City
     builds under its arena root; the disaster island (CBZ.VEHICLE_MODES,
     config.js) under the island's, so a car parked there is hidden and torn
     down with the island, never with a city that may not exist. */
  function vehicleRoot() {
    // the prison's staff lot (world/prisonoutside.js): its cars live in its
    // own dynamic group under the prison root, shown and hidden with the jail
    if (g.mode === "escape") return CBZ.prisonCarRoot || (CBZ.jailHost && CBZ.jailHost.on ? CBZ.scene : null);      // (a jail that stands in a country has no lot: what comes for him goes on with him, frontier/jail_heli.js)
    const A =(g.mode !== "city" && CBZ.surv && CBZ.surv.arena && CBZ.islandModeOn && CBZ.islandModeOn(g.mode))
      ? CBZ.surv.arena : (CBZ.city && CBZ.city.arena);
    return (A && A.root) || null;
  }
  CBZ.vehicleRoot = vehicleRoot;
  const _phoneDeferred = [];
  let _phoneDefCursor = 0;
  /* A BODY-LESS CAR PUT DOWN SOMEWHERE NEW waits on the pump. A car made
     outside a streamed slice waits on its birth cell's sliceAt instead (it
     materializes when that cell streams in). But the traffic bubble
     (city/traffic.js) recycles exactly those records to the road ahead of the
     player, and the cell they were born in may never stream. Measured in
     Frontier on the phone profile: 29 moving records with no body, three of
     them 16-55 m from the camera, and 2 bodies built in the whole fleet.
     city/roadrules.js roadPlace calls this for every relocation. */
  CBZ.carNeedsBody = function (c) {
    if (c && c._deferred && !c.dead && _phoneDeferred.indexOf(c) < 0) _phoneDeferred.push(c);
  };
  /* ONE MODEL, ONE COLOUR, EVERYWHERE. A catalogue car left the factory in
     its catalogue colour, so every Voltra Nova on every street was the same
     blue and every Adler 901 the same yellow: a kerb of parked cars or a queue
     at a light read as six clones in a row (buildCar's clearcoat tint only
     made the one hue a little lighter or darker). A street car now takes its
     paint from what is actually on the road (white, black, greys and silver
     are about three cars in four; blue and red most of the rest; a few
     beige, green, brown, orange, yellow), by a position hash (no rng draw,
     the seeded stream is untouched). The halo cars keep their launch colour
     more often. Liveried cars (taxi, police, emergency), the off-catalogue
     fleets, a car bought or pulled from a garage (citySpawnOwnedCar) and a car
     a caller paints (cityAddParkedCar's `color`, a gang's, a showroom's)
     keep theirs. */
  const STREET_PAINT = [
    [0xe9eaec, 22], [0x17181b, 19], [0x5a5e63, 16], [0xa8acb1, 14], [0x1e3350, 7], [0x8a1c1f, 7],
    [0xb7a98c, 3], [0x47607e, 3], [0x2e4434, 2], [0x4a3326, 2], [0xc4651f, 1], [0xd4b03c, 1],
  ];
  let _paintTot = 0;
  for (let i = 0; i < STREET_PAINT.length; i++) _paintTot += STREET_PAINT[i][1];
  const _paintC = new THREE.Color();
  function streetPaint(model, x, z) {
    const econ = CBZ.cityEcon;
    if (!model || model.livery || !econ || !econ.CARS || econ.CARS.indexOf(model) < 0) return null;
    const h = carHash(x, z, 0x5a1);
    const keep = model.rarity >= 0.9 ? 0.4 : 0.06;
    if (h < keep) return null;
    const own = model.paints, table = own || STREET_PAINT;             // (a car ordered in its own few colours: economy.js `paints`)
    let r = ((h - keep) / (1 - keep)) * (own ? own.reduce((n, q) => n + q[1], 0) : _paintTot);
    for (let i = 0; i < table.length; i++) {
      r -= table[i][1];
      if (r <= 0) return _paintC.setHex(table[i][0]).multiplyScalar(0.92 + carHash(x, z, 0x5a2) * 0.14).getHex();
    }
    return null;
  }
  CBZ.cityStreetPaint = streetPaint;
  /* WHICH CAR IS PARKED HERE. A parked car nobody asked a model for was a
     uniform pick over the catalogue, so a third of every kerb was hypercars
     (four Vitesse Millennes, four Falcone Tempestas on one downtown grid).
     It is weighted the way cars are owned now: everyday cars mostly, the
     sports cars now and then, the halo cars rarely, the odd taxi. Position
     hash, no rng draw. */
  let _parkPool = null;
  function parkedModelAt(x, z) {
    const econ = CBZ.cityEcon;
    if (!econ || !econ.CARS || !econ.CARS.length) return null;
    if (!_parkPool || _parkPool.n !== econ.CARS.length) {
      const list = []; let tot = 0;
      for (const m of econ.CARS) {
        const w = m.single ? 0 : m.livery ? 0.5 : m.rarity < 0.5 ? 6 : m.rarity < 0.8 ? 2.2 : m.rarity < 0.92 ? 0.6 : 0.12;
        tot += w; list.push({ m: m, c: tot });
      }
      for (const e of list) e.c /= tot;
      _parkPool = { n: econ.CARS.length, list: list };
    }
    const r = carHash(x, z, 77), L = _parkPool.list;
    for (let i = 0; i < L.length; i++) if (r <= L[i].c) return L[i].m;
    return L[L.length - 1].m;
  }
  CBZ.cityParkedModelAt = parkedModelAt;
  /* ONE SHAPE FOR EVERY CAR'S RECORD, as for people (entities/character.js Rig says why):
     what cars get sooner or later stands here from the start, empty. In Safari the first lot only (city/peds.js Ped says
     why: with 516 fields, as it was, every car had a shape and a map of 28 KB to itself): what one in fifty has. */
  const SAFARI = typeof navigator !== "undefined" && /Apple/.test(navigator.vendor || "");
  function Car() {
    this.group = this.pos = this.heading = this.vertical = this.model = this.v = this.vx = this.vz = this.color = this.stolen = this.player =
    this.ai = this.lane = this.road = this.dirSign = this.dead = this.driver = this.pullover = this.ranRedCD = this.turnCD = this.npcWanted =
    this.npcDriver = this.dwell = this.stopT = this.roadRageTarget = this.roadRageT = this.playerHitCD = this._bk = this.dims = this.mass =
    this.repair = this._deferred = this._builtN = this._persist = this.engineHp = this.baseV = this.abandoned = this.wreckT = this.reckless =
    this.spin = this.parked = this.turning = this.crumple = this.laneIdx = this.seatOcc = this.destX = this.destZ = this.occ = this._crewAt =
    this._routeDrive = this._terrY = this._parkX = this._terrPitch = this._terrRoll = this._parkZ = this._parkH = this._occOwnsDriver =
    this._mustTurn = this._parts = this._trafficStep = this._hullSpec = this._backT = this._offGround = this._berthId = this._thread =
    this._runaway = this._playerLeft = this._afterBuild = this._intActive = this._cruiser = this._sweepX = this._crash = this._sweepZ =
    this._terrVy = this._deckRig = this._terrGZ = this._proxyRetry = this._susp = this._seatModel = this._sweepF = this._fencePushAt =
    this._propParked = this._terrGX = this._wheelRolled = this._prevLane = this._dress = this._rageT = this._waitT = this._lampsOn = this._v0 =
    this._round = this._cside = this._yacht = this._roadBody = this._faceT = this._seatX = this._brakeOn = this._seatZ = this._suspV = this._askew =
    this._seaCrewed = this._garageTried = this._surfProf = this._occUnmade = this._left = this._wallHit = this._stuckT = this._csTable =
    this._occFrame = this._proxySwF = this._lodTrack = this._proxy = this._occDriver = this._occPass = this._wayHit = this._sleep =
    this._tailMeshes = this._through = this._barred = this._skirtT = this._tailVisual = this._arenaRoot = this._shed = this._wiOx = this._wiOz =
    this._wiOver = this._farD = this._farBody = this._farPass = this._farK = this._farRow = this._home = this._proxyRec = this._wasShed =
    this._kerbParked = this._lotParked = this._wayAt = this._ground = this._way = this.trafArch = this.honkCD = this.blockedT = this._cruiseTuned =
    this._wetX = this._wetZ = this._wetT = this._wet = this._vsl = this._acc = this._mul = this._late = this._greenAt = this._aidT = this._blobSlot =
    this._plan = this._hero = this._rbBar = this._wheelList = this._wheelVis = this._wsHead = this._wsSteer = this._suspH = this._suspP =
    this._aiSteer = this.npcViolation = this._marinaResident = this._motelParked = this.swayPhase = this._govParked = this._emergency = this.kind =
    this.state = this._off = this._shooT = this._heldT = this._from = this._segT = this._seg = this.steel = this._mk = this._mkOf = this._uturn =
    this._turnTry = this._emBank = this._emgBar = this._shooH = this.beaconT = this.cx = this.cz = this.fleeT = this.grp = this.police =
    this.roadDir = this.route = this.routeI = this.siren = this.stuckT = this.t = this.target = this.tx = this.tz = this._proxyTry = this.give =
    this._morgueScene = this._fow = this._fowX = this._fowZ = this._isMarineHull = this._wiWet = this._wiY = this._midWait = this._seatHeld =
    this._builds = this._nextJ = this._nextJDir = this._nextJR = this._offJ = this._offJR = this._threadBuf = this._route = this._parkFarHold =
    this._thinks = this._axle = this._foe = this._cabD = this._cabWas = this._fleetId = this._lawOrigin = this._mcHp = this._motorcade =
    this._shutIn = this._goJob = undefined; this._born = CBZ._matrixOwnStamp;
    if (!SAFARI) {
      this.mods = this.style = this._smoking = this._rrDrive = this._drivebyInRange = this._driveby = this._smkT = this._occRigged = this._crewIn =
      this._roll = this._tankHp = this._playerCarFeel = this._fluid = this._fuel = this._isFuelTanker = this._tankLeaks = this._tankExploded =
      this._waveHeave = this._stopJ = this._stopT = this._patrolCar = this._outT = this._jamT = this._trunkSpec = this._passed = this._panicT =
      this._deliveryStation = this._engAt = this._tankMaxHp = this._fuelCap = this._yield = this._rollNow = this._swatPhase = this._shotDmg =
      this._pitchNow = this._waveY = this._solids = this._matSwapN = this._prevLaneIdx = this._panicBailed = this._swatRetarget = this._luck =
      this._wakeStamp = this._wakePrevV = this._wakeThr = this.hold = this._wakeOx = this._wakeOz = this._panicWait = this._panicX = this._panicZ =
      this._occTryT = this._parked = this._milliCar = this._engLeak = this._indoorCar = this._indoorKind = this._indoorFloorY = this._showroomRec =
      this._noParkReclaim = this._stab = this._stabLift = this._flowVx = this._flowVz = this._skAir = this._grounded = this._stabDrop =
      this._emgClaimed = this._swatVan = this._swatAge = this._swatOrigin = this._swatTeam = this._parkedUnit = this._firehouse =
      this._firehouseBay = this._fixture = this._asks = this._matSwapF = this._asideT = this._world = this.owned = this.tgt = this.loadKg =
      this.speed = this.flung = this.armoredAggroed = this.armoredHull = this.detailStyle = this.lightsOff = this.lastCrashScore = this._pullHoldT =
      this._arrestRide = this._flats = this._onFire = this._pursuit = this._lift = this._yawRate = this._fuse = this._blast = this._burnByPlayer =
      this._perfBaseFeel = this._cbzDrive = this._airY = this._airVy = this._captive = this._unitResp = this._flooded = this._liftUp = this._mark =
      this._trunk = this._anchor = this._scrapeAmt = this._pitch = this._airPitch = this._gunSeenT = this._gigFare = this._odo = this._warm =
      this._warmAt = this._handbrake = this._dashD = this._boatRec = this._gigLate = this._jackDone = this._airRoll = this._airborne =
      this._gunLowered = this._yoursErrand = this._fireT = this._gunMount = this._rimT = this._steerInput = this._burnTickCD = this._modLaunchCD =
      this._huskT = this._gig = this._gigBest = this._standing = this._burnsOut = this._fuseOnly = this._everDriven = this._anchorLight =
      this._agroundNoted = this._post = this._deadNoted = this._boatKey = this._suspGy = this._gigProp = this._scrapeT = this._beltT = this._waterT =
      this._engineCutNoted = this._islandCar = this._campaignBaseV0 = this._mpBites = this._lockupRec = this._suspGv = this._tireT = this._duty =
      this._pullFleeT = this._callWay = this._calmT = this._backH = this._lawMv = this._lostYou = this._kept = this._heldBy = this._goes =
      this._twCol = this._standByT = this._steerAngle = this._rocketSide = this._black = this._losCD = this._lockupWasPersist = this._captSalvaged =
      this._cineLocked = this._repo = this._yachtHoldCar = this._unitShotT = this._gigKind = this._dyn = this._swatDeployT = this._bentT =
      this._csBrakeT = this._captives = this._pirArena = this._modFx = this._lorry = this._throttleCmd = this._roadblock = this._shotT =
      this._rbLeave = this._unitRamT = this._twLift = this._drift = this._noseT = this._skid = this._slipAngle = this._sentMen = this._unitFiredT =
      this._scrapped = this._trim = this._reap = this._exploded = this._dynP = this._modPodPick = this._custodyRide = this._crewCar =
      this._drvHeading = this._kites = this._fenceBreakAt = this._dynLast = this._military = this._captCrewed = this._unitRamTier = this._rocket =
      this._rocketKg = this._custodyUnit = this._gear = this._gigGoal = this._stopRefused = this._steerZ = this._bagCargo = this._csShapeKey =
      this._planing = this._callStuck = this._cage = this._islandSpot = this._husk = this._pauseT = this._rev = this._steerX = this._gigTarget =
      this._crashFire = this._cbzCrew = this._perf = this._lastThrottle = this._gunFree = this._weaponPropId = this._cbzCrushed = this._presGateCar =
      this._twRolled = this._pane = this._csShape = this._onApproach = this._islandBoat = this._prisonStaffCar = this._drvOut = this._flatVis =
      this._perfGearTorque = this._papers = this._pirateBoat = this._gigCompany = this._beatT = this._mate = this._returned = this._beltGun =
      this._cornerT = this._chopHis = this._gunHidden = this._rbForce = this._pairT = this._swatDeployIdx = this._callBest = this._radioT =
      this._iqSlot = this._holdFireT = this._stagDt = this._seizing = this._exitPt = this._swO = this._lead = this._rageBoost = this._sweepGoal =
      this._rush = this._carBlastId = this._cargo = this._cargoFor = this._legX = this._legZ = this._noCargo = this._pullSlowAt = this._revT =
      this._swatDeployed = this._under = this._overAt = this._overrun = this._press = this._crunch = this._crunchT = this._crunchN = this._tillBal =
      this._tillSpec = this.armoredCracked = this.armoredGuards = this.armoredGuardsOut = this.armoredHaul = this.armoredTruck = this.fullRoute =
      this._rearOpenT = this._rearPosed = this._emgRear = this._slipCD = undefined;
    }
  }
  Car.prototype = Object.prototype;
  function carRecord(o) { const c = new Car(); for (const k in o) c[k] = o[k]; return c; }
  // `paint`: a hex to build the body in, null for the model's own colour,
  // undefined for a street car's paint (streetPaint above)
  // (asNote: on any device a note in the book first, for one of the many on a full highway: city/traffic.js rush)
  let asNote = false;
  CBZ.cityMakeCarNote = function (x, z, heading, vertical, model, aggr) { asNote = true; try { return makeCar(x, z, heading, vertical, model, aggr); } finally { asNote = false; } };
  function makeCar(x, z, heading, vertical, model, aggr, paint) {
    if (paint === undefined) paint = streetPaint(model, x, z);
    const S = CBZ.slice;
    // (Gang City's streamed slice only: a stale city slice must never defer an
    // island car into a cell that will never be built)
    const outOfSlice = !!(g.mode === "city" && S && S.stream && CBZ.sliceKeeps && CBZ.sliceAt && !CBZ.sliceKeeps(x, z, 12));
    let phoneFar = false;
    if (!outOfSlice && g.mode === "city" && CBZ.deviceClass === "phone") {
      const P = CBZ.player, cam = CBZ.camera;
      const rx = (P && P.pos && (P.pos.x || P.pos.z)) ? P.pos.x : (S ? S.x : (cam ? cam.position.x : 0));
      const rz = (P && P.pos && (P.pos.x || P.pos.z)) ? P.pos.z : (S ? S.z : (cam ? cam.position.z : 0));
      const dx = x - rx, dz = z - rz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 62 * 62) phoneFar = true;
      else if (d2 > 28 * 28) {
        let built = 0;
        for (let i = 0; i < CBZ.cityCars.length; i++) {
          const cc = CBZ.cityCars[i];
          if (cc && !cc._deferred && !cc._shed && !cc.dead) built++;
        }
        // (or the look is not made yet: its body comes when it is, lookReady)
        if (built >= 22 || !lookReady(model)) phoneFar = true;
      }
      // (a parked one: it comes half a second later, without the picture standing for it. A motel's four were finished in the step he drove past, 200 ms each)
      else if (bornParked && g.state === "playing" && !CBZ.cardUp && !lookReady(model)) phoneFar = true;
    }
    if (outOfSlice || phoneFar || asNote) {
      const grp = new THREE.Group();
      grp.position.set(x, 0, z); grp.rotation.y = heading;
      grp.visible = false;
      if (paint != null) grp.userData.paintHex = paint;      // materializeCar builds it in this paint
      vehicleRoot().add(grp);
      const prof0 = vehicleProfile(model, null);
      const c = carRecord({
        group: grp, pos: grp.position, heading, vertical, model: model || null,
        v: 0, vx: 0, vz: 0, color: paint != null ? paint : (model ? model.color : 0x3c6fd6), stolen: false, player: false, ai: true,
        lane: 0, road: null, dirSign: 1, dead: false,
        driver: { aggr: aggr != null ? aggr : 0.3 },
        pullover: 0, ranRedCD: 0, turnCD: 1 + rng() * 2, npcWanted: 0, npcDriver: null, dwell: 0, stopT: 0,
        roadRageTarget: null, roadRageT: 0, playerHitCD: 0,
        _bk: null, dims: Object.assign({}, DEFER_DIMS),
        mass: prof0.mass, repair: prof0.repair,
        _deferred: true,
      });
      if (model && model.body !== "boat" && model.rarity >= 0.975 && rng() < 0.10) c.mods = { booster: true, factoryBooster: true };
      CBZ.cityCars.push(c);
      if (outOfSlice && !asNote) {
        CBZ.sliceAt({ minX: x - 4, maxX: x + 4, minZ: z - 4, maxZ: z + 4 }, function () { if (g.state !== "playing" || CBZ.cardUp || bodyReady(c)) materializeCar(c); else lookWait.push(c); }, { name: "car" });
      } else {
        _phoneDeferred.push(c);
      }
      return c;
    }
    const grp = buildCar(model, paint);
    grp.position.set(x, 0, z); grp.rotation.y = heading;
    vehicleRoot().add(grp);
    const prof = vehicleProfile(model, grp.userData && grp.userData.bodyKind);
    const c = carRecord({
      group: grp, pos: grp.position, heading, vertical, model: model || null,
      v: 0, vx: 0, vz: 0, color: paint != null ? paint : (model ? model.color : 0x3c6fd6), stolen: false, player: false, ai: true,
      lane: 0, road: null, dirSign: 1, dead: false,
      driver: { aggr: aggr != null ? aggr : 0.3 },
      pullover: 0, ranRedCD: 0, turnCD: 1 + rng() * 2, npcWanted: 0, npcDriver: null, dwell: 0, stopT: 0,
      roadRageTarget: null, roadRageT: 0, playerHitCD: 0,
      _bk: grp.userData && grp.userData.bodyKind, dims: grp.userData && grp.userData.vehicleDims,
      mass: prof.mass, repair: prof.repair,
    });
    // A tiny fraction of genuine halo cars leave the factory/tuner scene with
    // the same purchasable chop-shop booster already fitted. This is rarity,
    // not random clutter: only the top catalog tier can roll it.
    if (model && model.body !== "boat" && model.rarity >= 0.975 && rng() < 0.10) c.mods = { booster: true, factoryBooster: true };
    tagTailMeshes(c);                     // one traverse per car, at build time
    addOccupants(c);                      // visible driver (+ sometimes a passenger) through the real glass
    c._builtN = grp.children.length;
    if (g.mode !== "city" && CBZ.vehicleModeOn && CBZ.vehicleModeOn()) c._world = g.mode;
    CBZ.cityCars.push(c);
    return c;
  }

  /* A CAR THAT IS IN THE STREET ALREADY becomes one of mine as it stands (net/networld.js takeStreet: whoever
     held the town is gone): the same body, the same crew, on down the road it is on. */
  CBZ.cityTakeCar = function (c) {
    const prof = vehicleProfile(c.model, c._bk), run = !!c.ai && !c.dead, v = Math.max(0, c.v || 0);
    const as = carRecord({
      vertical: Math.abs(Math.cos(c.heading || 0)) > 0.7, vx: 0, vz: 0, color: c.color != null ? c.color : c.model ? c.model.color : 0x3c6fd6, stolen: false, player: false,
      lane: 0, road: null, dirSign: 1, dead: false, driver: { aggr: 0.3 }, pullover: 0, ranRedCD: 0, turnCD: 2, npcWanted: 0, npcDriver: null, dwell: 0, stopT: 0,
      roadRageTarget: null, roadRageT: 0, playerHitCD: 0, _bk: null, dims: Object.assign({}, DEFER_DIMS), mass: prof.mass, repair: prof.repair,
    });
    for (const k in as) if (c[k] === undefined) c[k] = as[k];
    c.ai = run; c._rush = false; c.baseV = run ? Math.max(8, v) : 0; c.reckless = false;
    CBZ.cityCars.push(c);
    if (run && !snapCarToRoad(c)) CBZ.cityRouteDrive(c, { mode: "rejoin", topV: c.baseV });
    if (c._deferred) CBZ.carNeedsBody(c);
    return c;
  };

  // Lightweight inspection hooks used by the vehicle audit/gallery tools.
  CBZ.cityVehicleBodyKind = modelBodyKind;
  // multiplayer: net code spawns real local cars (ownership transfer on enter/exit)
  CBZ.cityMakeCar = makeCar;
  CBZ.cityBuildAmbientCarVisual = function (modelName, paint) {
    // a catalog NAME, or a model record itself (the police cruiser and other
    // off-catalog fleets live in their own files, not in the econ catalog)
    const model = (modelName && typeof modelName === "object") ? modelName
      : (CBZ.cityEcon && CBZ.cityEcon.carByName ? CBZ.cityEcon.carByName(modelName) : null);
    return buildCar(model, paint);
  };
  // A drive-by / hit car used to be a crude placeholder box (gangs.js buildDbCar)
  // — the user's "fake-as-fuck car comes when a hit is sent". This builds the SAME
  // real detailed visual every other city car uses, painted in the gang's colour so
  // the rolling-up car reads as that crew's ride. A real model (rarity-weighted to
  // common street cars) carries the body/style; only the paint is overridden.
  // Returns null when the visual system isn't loaded (headless/gallery) so the
  // caller can keep its lightweight box fallback. Parity, not new cost: this is the
  // exact pipeline used by all traffic.
  CBZ.cityBuildGangCarVisual = function (color) {
    if (!CBZ.cityBuildPlayerCarVisual || !CBZ.cityInferCarStyle) return null;
    const econ = CBZ.cityEcon;
    let model = econ && econ.pickCar ? econ.pickCar(rng() < 0.1) : null;
    // paint it the gang's colour (shallow clone so the catalog entry is untouched)
    if (color != null) model = Object.assign({}, model || {}, { color: color });
    // buildCar runs the real cityBuildPlayerCarVisual pipeline (guarded above), so
    // this is the same detailed mesh all traffic uses — painted for this gang.
    return buildCar(model);
  };

  CBZ.spawnCityTraffic = function (n) {
    clearCars();
    const A = CBZ.city.arena; if (!A) return;
    // Spawn every real car now. Only the extra, unattached fleet templates
    // can wait. On a phone those are built on demand as before.
    if (!CBZ.isMobileDevice) warmIdle();
    _s = 1234 + n;
    const econ = CBZ.cityEcon;
    const reckFrac = TR().recklessFrac != null ? TR().recklessFrac : 0.18;
    const [cLo, cHi] = TR().cruise || [7, 12];
    // ADOPTED: city/roadrules.js's CBZ.roadPick is the ONE placement query
    // (see its header). It replaces the eight-line road/lane/x/z/heading draw
    // that used to live here — and with it we stop putting ambient cars inside
    // the airport keep-out, on the military apron and in open water, which is
    // what the owner was looking at when he said the spawning was dumb.
    // We pass OUR SEEDED STREAM (`rng`), so worldgen stays byte-identical per
    // seed; roadPick makes a bounded, fixed number of draws off it. The `:`
    // arm is the original body verbatim — one-line revert, and the only thing
    // that runs if roadrules.js is absent.
    if (CBZ.roadPickUsed) CBZ.roadPickUsed("vehicles:spawnCityTraffic");
    // (in play, when a town changes hands: none of them where he is looking)
    const seen = g.state === "playing" && !CBZ.cardUp && CBZ.npcTransitionSafe ? function (q) { return !CBZ.npcTransitionSafe(q.x, q.z, { minDistance: 60, maxDistance: 420, occlusion: true }); } : null;
    for (let i = 0; i < n; i++) {
      let r, x, z, lane, laneIdx, dirSign, heading;
      let spot = CBZ.roadPick ? CBZ.roadPick({ rng: rng, tries: 10, spread: 90 }) : null;
      if (seen) { for (let t = 0; t < 6 && spot && seen(spot); t++) spot = CBZ.roadPick({ rng: rng, tries: 10, spread: 90 }); if (!spot || seen(spot)) continue; }
      if (spot) {
        r = spot.road; x = spot.x; z = spot.z;
        lane = spot.lane; laneIdx = spot.laneIdx; dirSign = spot.dirSign; heading = spot.heading;
      } else {
        // roadPick exhausted its tries (a dense map where every candidate was
        // already occupied, or roadrules.js absent). The original body follows
        // — but it is wrapped in a few redraws that still refuse a keep-out
        // point, because falling back must not mean falling back INTO the
        // airfield. With roadrules absent roadPointOpen is undefined and this
        // degrades to exactly one pass of the original code.
        for (let t = 0; t < 6; t++) {
          r = A.roads[(rng() * A.roads.length) | 0];
          const along = (rng() - 0.5) * r.len * 0.85;
          dirSign = rng() < 0.5 ? 1 : -1;
          laneIdx = (rng() * lanesPerDir(r)) | 0;
          lane = laneOffset(r, dirSign, laneIdx);
          x = r.vertical ? r.x + lane : r.x + along;
          z = r.vertical ? r.z + along : r.z + lane;
          heading = r.vertical ? (dirSign > 0 ? 0 : Math.PI) : (dirSign > 0 ? Math.PI / 2 : -Math.PI / 2);
          if (!CBZ.roadPointOpen || CBZ.roadPointOpen(x, z)) break;
        }
      }
      const reckless = rng() < reckFrac;
      const aggr = reckless ? 0.65 + rng() * 0.35 : 0.15 + rng() * 0.35;
      const model = econ ? econ.pickCar(rng() < 0.12) : null;
      const c = makeCar(x, z, heading, r.vertical, model, aggr);
      c.road = r; c.lane = lane; c.dirSign = dirSign; c.laneIdx = laneIdx;
      c.baseV = (cLo + rng() * (cHi - cLo)) * (reckless ? (TR().aggrSpeedMul || 1.7) : 1);
      c.v = c.baseV * 0.6; c.reckless = reckless;
    }
    if (n > 0) spawnKerbParking(A);
    spawnIndoorCars();
  };

  // ---- MATERIALIZE ALL INDOOR / FIRST-FLOOR CARS (showrooms + Spire deck) ---
  // Every queued car from buildings.js showroomFloorBody / deckCars becomes a
  // real CBZ.cityCars vehicle resting cleanly on its floor slab so the player
  // can walk up, press [F], and drive ANY car straight out the door or glass.
  const _inV3 = new THREE.Vector3();
  function spawnIndoorCars() {
    const Q = CBZ._indoorCarQueue;
    if (!Q || !Q.length || !CBZ.cityAddParkedCar || !CBZ.city || !CBZ.city.arena) return 0;
    const root = vehicleRoot(), econ = CBZ.cityEcon;
    // (in play one a step, and only when its look is made: a showroom was all its cars in one step, 70 ms and more for each first of a look)
    const play = !CBZ.cardUp && g.state === "playing"; _inCarWait = false;
    let count = 0;
    for (let i = Q.length - 1; i >= 0; i--) {
      const sp = Q[i];
      if (!sp || !sp.group) { Q.splice(i, 1); continue; }
      if (!sp.group.parent) {
        if (sp.spawned && sp.car && sp.car._arenaRoot !== root) { sp.spawned = false; sp.car = null; }
        continue;
      }
      if (sp.spawned && sp.car && !sp.car.dead && sp.car._arenaRoot === root) continue;
      if (play) {
        const m = sp.model && econ && econ.carByName ? econ.carByName(sp.model.name) : null;
        if (count || m && !lookReady(m, true)) { _inCarWait = true; continue; }
      }
      sp.group.updateMatrixWorld(true);
      _inV3.set(sp.lx || 0, sp.ly != null ? sp.ly : 0.18, sp.lz || 0);
      sp.group.localToWorld(_inV3);
      // (in play a car, a blown-up one's successor too, is put on its pad only while nobody sees the pad)
      if (play && CBZ.unseen) { const now = CBZ.now || 0; sp.askedAt = sp.askedAt || now; if (!CBZ.unseen({ x: _inV3.x, y: _inV3.y, z: _inV3.z, r: 2.6, h: 1.8, waited: (now - sp.askedAt) / 1000 })) continue; }
      sp.askedAt = 0;
      const gy = (sp.group.rotation && sp.group.rotation.y) || 0;
      const wh = (sp.ang || 0) + gy;
      let c = null;
      try {
        c = CBZ.cityAddParkedCar(_inV3.x, _inV3.z, wh, {
          modelName: sp.model && sp.model.name,
          color: sp.color != null ? sp.color : (sp.model && sp.model.color),
          force: true,
        });
      } catch (e) { c = null; }
      if (!c) continue;
      c._indoorCar = true;
      c._indoorKind = sp.kind || "carlot";
      c._indoorFloorY = _inV3.y;
      c._showroomRec = sp.kind === "carlot" ? sp : null;
      c._noParkReclaim = true;
      c.pos.y = _inV3.y;
      c._terrY = _inV3.y;
      if (c.group) c.group.position.set(_inV3.x, _inV3.y, _inV3.z);
      sp.car = c;
      sp.spawned = true;
      sp.x = _inV3.x; sp.y = _inV3.y; sp.z = _inV3.z;
      count++;
    }
    return count;
  }
  CBZ.citySpawnIndoorCars = spawnIndoorCars;
  let _inCarScanT = 0, _inCarWait = false;
  CBZ.onUpdate(55.4, function (dt) {
    if (g.mode !== "city") return;
    _inCarScanT += dt || 0;
    if (_inCarScanT < (_inCarWait ? 0.05 : 0.8)) return;
    _inCarScanT = 0;
    const Q = CBZ._indoorCarQueue;
    if (Q && Q.length) {
      for (let i = 0; i < Q.length; i++) {
        if (Q[i] && !Q[i].spawned && Q[i].group && Q[i].group.parent) { spawnIndoorCars(); break; }
      }
    }
  });

  /* KERBSIDE PARKING. Not one car was ever parked along a downtown street:
     every cityAddParkedCar caller was an airport rank, a speedway paddock or
     a military apron, so the core grid read as a fresh model set with the
     traffic dropped in. A street is defined by the cars nobody is driving.
     This parks a deterministic (position-hashed, no rng draws) ~40% of the
     bays along the Midtown block faces and a thinner ~18% elsewhere on the
     grid, in the shoulder outboard of the outer travel lane (centre ROAD/2
     - 1.0 = 8.0 m off the road axis on an 18 m street. It was ROAD/2 - 0.85,
     which on a ~1.9 m wide car put the kerb-side tyres' outer walls at 9.1 m,
     past the kerb face at 9.0: the wheels stood on the kerb line. At 1.0 the
     tyre wall sits ~0.05 m off the kerb face in the gutter, which is how a
     car parallel-parks, and carAhead's 2.3 m lateral window still never
     mistakes it for the car in front in the outer lane at 5.4 m). Bays keep
     clear of the junction box, the crosswalk and stop bar (ROAD/2 + 6.5) and
     of the lot's own driveway. Capped at KERB_CAP cars: parked fixtures are
     matrix-held and frustum-culled, so the price is draw calls, not sim. */
  const KERB_CAP = 48;   // (was 64: the car parks behind the blocks hold the rest, city/downtown_blocks.js)
  function spawnKerbParking(A) {
    if (!CBZ.cityAddParkedCar || !A.roads || !A.xLines || !A.zLines) return;
    if (CBZ.CONFIG && CBZ.CONFIG.KERB_PARKING === false) return;
    for (const c of CBZ.cityCars) if (c._kerbParked && c._arenaRoot === A.root) return;   // already dressed
    const BAY = 6.4;
    const bays = [];
    // the driveway crossings of a block (the same list the street kit cut the
    // kerb for: world.js -> streetkit drives), so no bay stands across one
    const G = A.street && A.street.solve, NZb = G && G.NZ != null ? G.NZ : (A.zLines.length - 1);
    // A BUS STOP'S ZONE IS NOT A BAY. city/props.js publishes each stop's
    // 24 m of kerb (the kit paints it red and leaves its bays unmarked); a
    // car whose length reaches into one is not parked there. (Bays used to be
    // dealt along every kerb with a parking lane, bus stop or not.)
    const zones = A.busZones || [];
    const inBusZone = function (x, z) {
      for (let k = 0; k < zones.length; k++) {
        const zn = zones[k];
        if (Math.abs(x - zn.x) < zn.hx + (zn.vertical ? 0.4 : 2.4) && Math.abs(z - zn.z) < zn.hz + (zn.vertical ? 2.4 : 0.4)) return true;
      }
      return false;
    };
    let zoneSkipped = 0;
    for (const r of A.roads) {
      if (r.district || !r.grid) continue;                        // core grid only
      const lines = r.vertical ? A.zLines : A.xLines;
      const widths = r.vertical ? A.zWidths : A.xWidths;
      const li = r.vertical ? A.xLines.indexOf(r.x) : A.zLines.indexOf(r.z);
      if (li < 0) continue;
      /* EACH STREET PARKS BY ITS OWN SECTION. A car stands 1 m inside the
         kerb face, and only on a street with a parking lane beside its travel
         lanes (the avenue, the 12 m streets, the quays): Main Street's two
         lanes each way run kerb to kerb and the back lane is 7 m, so nobody
         parks on either. (Every street used to be the one 18 m section.) */
      const half = (r.w != null ? r.w : A.ROAD) / 2, SIDE = half - 1.0;
      const LN = CBZ.roadLanes ? CBZ.roadLanes(r) : null;
      const room = LN ? half - (LN.medianHalf + LN.lanesPerDir * LN.laneW) : 1.5;
      if (room < 1.4) continue;
      const core = !!(r.avenue || r.cls === "street");
      for (let j = 0; j < lines.length - 1; j++) {
        const h0 = (widths ? widths[j] : A.ROAD) / 2, h1 = (widths ? widths[j + 1] : A.ROAD) / 2;
        const a0 = lines[j] + h0 + 6.5, a1 = lines[j + 1] - h1 - 6.5;
        if (a1 - a0 < BAY) continue;
        const nb = Math.floor((a1 - a0) / BAY);
        const start = a0 + ((a1 - a0) - nb * BAY) / 2 + BAY / 2;
        for (let side = -1; side <= 1; side += 2) {
          // the block this face belongs to: a kerb to park at, and its crossings stay open
          const bi = r.vertical ? (side > 0 ? li : li - 1) : j;
          const bj = r.vertical ? j : (side > 0 ? li : li - 1);
          if (bi < 0 || bj < 0 || bi >= A.xLines.length - 1 || bj >= A.zLines.length - 1) continue;   // the quay's water side: no kerb
          const face = r.vertical ? (side > 0 ? "x-" : "x+") : (side > 0 ? "z-" : "z+");
          const dvs = G && G.drives ? G.drives[bi * NZb + bj] : null;
          for (let b = 0; b < nb; b++) {
            const along = start + b * BAY;
            const x = r.vertical ? r.x + side * SIDE : along;
            const z = r.vertical ? along : r.z + side * SIDE;
            let cut = false;
            if (dvs) for (const dv of dvs) if (dv.face === face && Math.abs(dv.at - along) < dv.half + 4) { cut = true; break; }
            if (cut) continue;
            if (inBusZone(x, z)) { zoneSkipped++; continue; }
            const h = carHash(x, z, 91);
            if (h > (core ? 0.4 : 0.18)) continue;
            // parked WITH the flow of its side of the street: the traffic
            // direction whose lanes sit on `side` (keep right, config.js)
            const flow = CBZ.roadLaneSideAxis(!!r.vertical, side);   // side ±1 → travel ±1 (the map is its own inverse)
            const heading = r.vertical ? (flow > 0 ? 0 : Math.PI) : (flow > 0 ? Math.PI / 2 : -Math.PI / 2);
            bays.push({ x, z, heading, pri: core ? h : 1 + h });
          }
        }
      }
    }
    bays.sort(function (a, b) { return a.pri - b.pri; });
    let made = 0;
    for (let k = 0; k < bays.length && made < KERB_CAP; k++) {
      const bay = bays[k];
      if (CBZ.roadPointOpen && !CBZ.roadPointOpen(bay.x, bay.z)) continue;
      // A small share of kerb bays hold real, unoccupied bikes. No cars
      // in the traffic pool are turned into motorbikes under their drivers.
      const bike = carHash(bay.x, bay.z, 890);
      const modelName = bike < .025 ? "Street Bike" : bike < .04 ? "Summit 450 Enduro" : bike < .05 ? "Ducati Superbike" : bike < .06 ? "Ridge 900 Rally" : null;
      const c = CBZ.cityAddParkedCar(bay.x, bay.z, bay.heading, { modelName });
      if (!c) continue;
      c._kerbParked = true; made++;
    }
    A.kerbParked = made;
    A.kerbBusZoneSkipped = zoneSkipped;
  }

  function clearCars() {
    for (let i = 0; i < sleepers.length; i++) if (sleepers[i]) sleepers[i]._clearing = true;
    while (sleepers.length) wakeCar(sleepers[sleepers.length - 1]);   // the sleep list never outlives its cars
    _phoneDeferred.length = 0; _phoneDefCursor = 0;
    if (CBZ.carInstances) CBZ.carInstances.releaseAll();                // nor does the proxy list
    const keep = [];
    for (const c of CBZ.cityCars) {
      // _persist records (farm tractor/combine — world fixtures registered via
      // cityRegisterVehicle) are built ONCE at world build; a traffic reset
      // must not strip their visuals out of the biome. They keep their slot.
      if (c._persist) { keep.push(c); continue; }
      if (CBZ.cityDemotePlayerCar) CBZ.cityDemotePlayerCar(c);
      if (c.group && c.group.parent) c.group.parent.remove(c.group);
      if (c.group) c.group.traverse(function (o) {
        if (o.geometry && !o.geometry._shared && o.geometry.dispose) o.geometry.dispose();
        if (o.material && !o.material._shared && o.material.dispose) o.material.dispose();
      });
    }
    CBZ.cityCars.length = 0;
    CBZ.carGrid = null; CBZ.carSleepList = null;
    for (const c of keep) CBZ.cityCars.push(c);
    // burnt-out hulks go with the fleet — the array is a ledger of records
    // this pass has just torn down, and a stale entry would let the eviction
    // in makeHusk re-dispose a group whose geometry is already freed.
    husks.length = 0;
  }
  CBZ.clearCityCars = clearCars;

  /* ---- SCRAP ONE CAR ------------------------------------------------------
     clearCars() tears down the WHOLE fleet, and until this existed there was
     no supported way to take a single record back out of the world again.
     Everywhere that needed one wrote its own four lines — racedrivers.js's
     despawn(), the chop-shop payout, the arena-root purges — and every place
     that FORGOT to write them leaked a car: a group welded to the arena root
     with a live record in CBZ.cityCars and nothing left holding a reference.
     island_speedway's loaner was exactly that bug, twenty times over on one
     grid. One entry point now, and it is idempotent: scrapping a car twice,
     or a car that was never registered, is a no-op rather than a double
     dispose of shared geometry. */
  /* AN ISLAND'S KERBSIDE LEAVES WITH THE ISLAND (world/island_town.js
     islandTownDrop). The parked fixtures (a kerb, a yard, a motorcade bay:
     _propParked, _arenaRoot) were only purged from the car list when the
     NEXT island parked its own, which out at sea between the isles is never:
     their records, and the car-ahead grid's cells holding them, kept the
     dropped island alive. Their meshes are under the island's root and go
     with its teardown, so this only lets go of the records. */
  CBZ.cityForgetParkedUnder = function (root) {
    if (!root) return 0;
    let n = 0;
    const P = CBZ.player;
    for (let i = CBZ.cityCars.length - 1; i >= 0; i--) {
      const c = CBZ.cityCars[i];
      if (!c || !c._propParked || c._arenaRoot !== root || (P && P._vehicle === c)) continue;
      CBZ.cityCars.splice(i, 1); n++;
    }
    if (n) { try { rebuildCarGrid(); } catch (e) {} }
    return n;
  };
  /* A CAR SOMEBODY SEES DOES NOT GO BEFORE HIS EYES. Whoever was done with one (a delivery, a convoy that was over, a car just
     sold) took it out by a clock or a distance, and it blinked out at the kerb. It stands there, or drives on as it did, until
     nobody sees it; taken or bought by him meanwhile, it is his. (made in this very step, or drawn nowhere: gone at once) */
  function seenCar(car, anywhere) {
    if (!anywhere && g.mode !== "city" || g.state !== "playing" || CBZ.cardUp || !CBZ.unseen || !car.pos || car._born === CBZ._matrixOwnStamp) return false;
    let o = car.group;
    if (car._deferred || car._shed) { if (!(CBZ.farForms && CBZ.farForms.has(car))) return false; }
    else if (!car._proxy) for (; !o || !o.isScene; o = o.parent) if (!o || !o.visible) return false;
    return !CBZ.unseen({ x: car.pos.x, y: car.pos.y || 0, z: car.pos.z, r: car.dims ? car.dims.length / 2 : 2.4, h: 1.6 });
  }
  CBZ.cityCarGone = function (car, out) {
    if (!car || car._goJob) return !!car;
    if (car.player || !seenCar(car)) { out(car); return true; }
    const owned = car.owned, stolen = car.stolen;
    car._goJob = CBZ.unseen({ get x() { return car.pos.x; }, get y() { return car.pos.y || 0; }, get z() { return car.pos.z; }, r: car.dims ? car.dims.length / 2 : 2.4, h: 1.6 }, function () {
      car._goJob = null;
      if (!car.player && !(car.owned && !owned) && !(car.stolen && !stolen)) out(car);
    });
    return true;
  };
  CBZ.cityScrapCar = function (car) { return !!car && !car._scrapped && CBZ.cityCarGone(car, scrapCar); };
  function scrapCar(car) {
    // (one that has no body gets none now, only to lose it: a tenth of a second)
    if (car && (car._deferred || car._shed)) { if (car._proxy && CBZ.carInstances) CBZ.carInstances.release(car); leaveSleep(car); } else wakeCar(car);
    if (!car || car._scrapped) return false;
    car._scrapped = true;
    // never scrap the car under the player — hand the seat back first
    if (car.player && CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (e) {} }
    if (CBZ.cityDemotePlayerCar) { try { CBZ.cityDemotePlayerCar(car); } catch (e) {} }
    try { turnOut(car); } catch (e) {}
    if (car._occRigged) { try { occDemote(car, true); } catch (e) {} }      // (whoever sat in it stayed behind, sitting in the road)
    if (car._heldBy && CBZ.vehicleHoldRelease) { try { CBZ.vehicleHoldRelease(car); } catch (e) {} }
    const i = CBZ.cityCars.indexOf(car);
    if (i >= 0) CBZ.cityCars.splice(i, 1);
    // (and the car-ahead grid: its cells kept the record, and through it the
    // island it was parked on, until the next car tick, which out at sea
    // between the isles does not come)
    if (i >= 0) { try { rebuildCarGrid(); } catch (e) {} }
    // a scrapped wreck leaves the husk list too: it held the record (and the
    // disposed rig's geometry arrays) until ten newer wrecks pushed it out,
    // across every new disaster match (tools/probes/disaster-leak.mjs)
    const hi = husks.indexOf(car);
    if (hi >= 0) husks.splice(hi, 1);
    car.dead = true;
    if (car.group) {
      if (car.group.parent) car.group.parent.remove(car.group);
      car.group.traverse(function (o) {
        if (o.isSprite) return;
        if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
        const m = o.material;
        if (Array.isArray(m)) m.forEach((x) => { if (x && !x._shared && x.dispose) { try { x.dispose(); } catch (e) {} } });
        else if (m && !m._shared && m.dispose) { try { m.dispose(); } catch (e) {} }
      });
    }
    return true;
  }

  // ---- CUSTOM-VISUAL VEHICLE REGISTRATION ---------------------------------
  // Turn an already-built THREE.Group (emergency truck, farm tractor) into a
  // first-class CBZ.cityCars record: enterable via the interaction system
  // (cityNearestCar scans cityCars), solid to all traffic (resolveCars), and
  // drivable by the order-11 player loop. The group is registered as its OWN
  // "carVisual" so cityPromotePlayerCar keeps the custom body instead of
  // swapping in a procedural silhouette; wheel meshes the caller tagged with
  // userData.playerWheel spin while driven. opts:
  //   record   — augment THIS object in place (e.g. traffic.js's emergency
  //              record keeps a single identity) instead of a fresh one.
  //   body     — bodyKind for handling/mass ("van", "pickup", ...).
  //   style    — playercars FEEL style for the driven feel (default "van").
  //   model    — {name, value, rarity, body} for HUD/chop-shop/handling tier.
  //   dims     — {width, length, height, wheelbase} collision + visual dims.
  //   heading, color, persist (survive traffic resets — world fixtures).
  CBZ.cityRegisterVehicle = function (grp, opts) {
    if (!grp || !CBZ.cityCars) return null;
    opts = opts || {};
    const body = opts.body || "van";
    const prof = vehicleProfile(opts.model || null, body);
    const dims = opts.dims || { width: 2.2, length: 5.4, height: 2.2, wheelbase: 3.2 };
    grp.userData.carVisual = grp;
    grp.userData.carStyle = opts.style || "van";
    grp.userData.bodyKind = body;
    grp.userData.vehicleDims = dims;
    const c = opts.record || carRecord({});
    const defaults = {
      group: grp, pos: grp.position, heading: opts.heading || 0, vertical: false,
      model: opts.model || null, v: 0, vx: 0, vz: 0,
      color: opts.color != null ? opts.color : 0xdde3e8,
      stolen: false, player: false, ai: false, lane: 0, road: null, dirSign: 1, dead: false,
      driver: { aggr: 0.2 }, pullover: 0, ranRedCD: 0, turnCD: 2, npcWanted: 0, npcDriver: null,
      dwell: 0, stopT: 0, roadRageTarget: null, roadRageT: 0, playerHitCD: 0,
      engineHp: 100, _bk: body, dims: dims,
      mass: prof.mass, repair: prof.repair,
    };
    for (const k in defaults) if (c[k] == null) c[k] = defaults[k];
    c._persist = !!opts.persist;
    tagTailMeshes(c);
    if (CBZ.cityCars.indexOf(c) < 0) CBZ.cityCars.push(c);
    return c;
  };

  /* ============================================================
     FREIGHT BODIES — a cargo box that is a ROOM
     ============================================================
     OWNER: "a semi truck with a cargo back that you can press on ipad or
     interact with E on desktop to open the back of the truck — and like
     elevators it is a space that can be filled by things. say you rob a bank:
     you bring a van and open the back of it... and drive to your warehouse."

     THIS FILE WRITES NO ROOM, NO DOOR, NO VERB AND NO LATCH. All of that is
     city/vehicle_hold.js, whose adoption contract is one call and which
     registers the E verb and the touch pill ONCE for every hold that will ever
     exist. What lives here is the three things only vehicles.js can know:

       (1) WHEN a car record exists to hang a hold on          — adoptHold
       (2) WHICH cars are eligible to be strapped down inside  — cargoCensus
       (3) WHERE the trucks are                                — the fleet placer

     ADOPTION IS LAZY, AND THAT IS A BUDGET, NOT AN OPTIMISATION. Every van in
     the city publishes a holdSpec, and a city holds dozens of vans. A hold is a
     moving-platform rig with decks and walls plus a 0.3 s latch sweep over the
     whole car list, and thirty of those idling for vans nobody is near is
     exactly the quiet cost this repo keeps finding in itself. So a hold is
     minted inside HOLD_NEAR and given back past HOLD_FAR — and NOTHING VISIBLE
     CHANGES either way, because a hold draws nothing: the box, the doors and
     the deck are art that is always there. That is what makes this budget free
     where the occupancy rig's (OCC_RIG_CARS) had to be careful.

     A LOADED HOLD IS NEVER RETIRED. retireHold refuses while the ramp is open
     or anything at all is aboard, so the van you filled with bank money keeps
     its room for as long as the money is in it, however far you drive. */
  const HOLD_NEAR2 = 90 * 90, HOLD_FAR2 = 200 * 200, HOLD_LIVE_MAX = 10;
  let holdAdopted = 0, holdRetired = 0, holdWatched = false, holdSweepT = 0;
  let holdDoorless = 0;

  /* WHERE THE SPEC ACTUALLY LIVES, and it is TWO places for one honest reason.
     A registered custom group (the semi) IS its own visual — cityRegisterVehicle
     sets `carVisual = grp` — so the spec is on the record's group. A catalogue
     car (the van) is built by buildCar(), which wraps playercars.js's template
     clone in a FRESH group and copies only the four fields it knows about; the
     holdSpec stays on the clone. Both frames are identical (the visual is added
     at the origin with no rotation and no scale), so the LOCAL METRES the
     contract asks for mean the same thing either way — but the lookup has to
     know about the wrapper or every van in the city is invisible to this wave.
     MEASURED: without the second clause, cityFreightAudit read `vans: 0` in a
     world holding 264 cars. */
  function holdSpecOf(c) {
    const ud = c && c.group && c.group.userData;
    if (!ud) return null;
    if (ud.holdSpec) return ud.holdSpec;
    const v = ud.carVisual;
    return (v && v !== c.group && v.userData && v.userData.holdSpec) || null;
  }

  /* THE ONE ADOPTION SITE. Everything that can ever carry freight goes through
     here — a van built by makeCar off the catalog, a semi registered by the
     fleet placer, anything a future builder publishes a holdSpec on. */
  function adoptHold(c) {
    wakeCar(c);
    if (!c || !c.group || !c.group.parent || c.dead) return null;
    if (c.hold && !c.hold.inert) return c.hold;
    if (!CBZ.vehicleHold) return null;
    const spec = holdSpecOf(c);
    if (!spec || !spec.floor) return null;
    /* RE-RESOLVE THE DOOR OFF THIS INSTANCE. playercars.js caches ONE template
       per silhouette and hands out clone(true)s that share userData BY
       REFERENCE (its own comment says so, and it is why the rotor/prop handles
       are re-resolved by name). A live Object3D stashed in a holdSpec would
       therefore be the TEMPLATE's door on every van in the city — one node,
       forty vans, and opening any of them would animate a mesh nobody can see.
       So the spec carries a NAME and the node is looked up here, every time. */
    let ramp = null;
    const R = spec.ramp;
    if (R && R.nodeName) {
      const node = c.group.getObjectByName(R.nodeName);
      // No node = the flag that draws it is off, or a merge ate it. A hold with
      // a declared-but-missing door would be a permanently sealed room, which
      // is worse than no hold: refuse, and let holdAudit count the absence.
      if (!node) { holdDoorless++; return null; }
      ramp = {
        node: node, w: R.w, len: R.len, x: R.x,
        sillZ: R.sillZ, sillTop: R.sillTop,
        closedRx: R.closedRx, openRx: R.openRx, dir: R.dir, seconds: R.seconds,
      };
    }
    const h = CBZ.vehicleHold(c, {
      id: spec.id, label: spec.label, floor: spec.floor,
      roof: spec.roof, walls: spec.walls, ramp: ramp, scale: spec.scale,
    });
    // vehicleHold stamps `c.hold` itself for a record host — never mirror it.
    if (!h || h.inert) return null;
    holdAdopted++;
    return h;
  }

  /* HOW MANY GROUND HOLDS ARE LIVE — COUNTED, NEVER TRACKED. The first draft
     kept a `holdLive` counter that adoptHold incremented and retireHold
     decremented, and it drifted within one probe run: vehicle_hold.js disposes
     a hold ITSELF when its host leaves the scene (an arena rebuild), which no
     decrement here can see. Measured: the counter read 5 against 4 real holds,
     and since the budget gate reads it, a long session would have quietly
     stopped minting holds altogether.
     That is the parallel-bookkeeping trap this repo's own doctrine names, and
     the answer is the one factions.js uses: do not mirror state somebody else
     owns — ask. It costs one pass over the car list per 0.4 s sweep, once, not
     once per car. */
  function liveGroundHolds() {
    let n = 0;
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c && c.hold && !c.hold.inert && holdSpecOf(c)) n++;
    }
    return n;
  }
  CBZ.cityVehicleHoldAdopt = adoptHold;

  function retireHold(c) {
    const h = c && c.hold;
    if (!h || h.inert || !h.dispose) return false;
    if (!h.closed) return false;                       // a door left open stays open
    const o = h.occupants();
    if (o.vehicles || o.cargo || o.actors || o.player) return false;
    h.dispose();
    c.hold = null;
    if (c.group && c.group.userData) c.group.userData.cargoHold = null;
    holdRetired++;
    return true;
  }

  /* WHAT MAY BE CHAINED DOWN IN A TRAILER. The census contract is
     CBZ.vehicleHoldWatch's (the CBZ.heliFleet pattern): a fleet owner pushes
     ONE function and every hold in the world can strap its machines down.
     Four refusals, and each is a decision:
       · dead / husk — vehicle_hold's own sweep filters `rec.destroyed`, which
         nothing in this file has ever set. A city car says `dead` (+ `_husk`
         for a standing wreck), so without this line a burnt-out hulk would
         chain itself into any trailer that parked over it.
       · player / ai / npcDriver — a machine somebody is driving owns its own
         pose, and an AMBIENT car is somebody driving. Latching a traffic car
         that happened to stop inside a trailer would put the hold and the AI
         lane-follower in a fight over the same transform every frame. What you
         CAN load is a car nobody is driving: parked, abandoned, or the one you
         drove up the ramp yourself and stepped out of.
       · a freight body — a hold inside a hold is a moving platform anchored to
         a group whose own pose is written by another moving platform. That may
         well work; it is not something this wave measured, and shipping an
         untested nesting is how a bug with no owner starts. */
  const _census = [];
  function cargoCensus() {
    _census.length = 0;
    const cars = CBZ.cityCars;
    if (!cars) return _census;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c.dead || c._husk || c.player || c.ai || c.npcDriver) continue;
      if (!c.group || !c.group.parent) continue;
      if (holdSpecOf(c)) continue;
      _census.push(c);
    }
    return _census;
  }

  CBZ.onUpdate(14.64, function (dt) {
    if (g.mode !== "city" || !CBZ.vehicleHold) return;
    if (!holdWatched && CBZ.vehicleHoldWatch) { CBZ.vehicleHoldWatch(cargoCensus); holdWatched = true; }
    holdSweepT -= dt || 0;
    if (holdSweepT > 0) return;
    holdSweepT = 0.4;
    const cm = CBZ.camera && CBZ.camera.position; if (!cm) return;
    const cars = CBZ.cityCars; if (!cars) return;
    let live = liveGroundHolds();
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || !c.group || !holdSpecOf(c)) continue;
      const dx = c.pos.x - cm.x, dz = c.pos.z - cm.z, d2 = dx * dx + dz * dz;
      if (!c.hold || c.hold.inert) {
        if (d2 < HOLD_NEAR2 && live < HOLD_LIVE_MAX && adoptHold(c)) live++;
      } else if (d2 > HOLD_FAR2) {
        if (retireHold(c)) live--;
      }
    }
  });

  /* ============================================================
     THE FLEET — where the trucks are
     ============================================================
     TWO PLACES, AND BOTH ARE PLACES THE WORLD ALREADY BUILT. This wave spawns
     no scenery and invents no coordinate: the Freeport's own published
     warehouse record says where its loading dock is and WHICH WAY IS OUT
     (govcomplex.js authored `out` for exactly this — its comment names "a
     parked truck, a spawn"), and the city's own lot grid says which blocks are
     industrial. If neither exists in a build, no truck exists in it, and that
     is the honest answer rather than a truck in a field.

     DETERMINISM: every choice is a position hash (carHash → CBZ.hash01), never
     the shared rng() stream, which is the same rule cityAddParkedCar states —
     an order-fragile draw here would move every car in the city. */
  const SEMI_MODEL = { name: "Bison Longhauler", value: 96000, rarity: 0.30, body: "semi", s: 1 };
  let fleetRoot = null, fleetDockDone = false, fleetWait = 0, fleetCount = 0;

  function placeSemi(x, z, heading, tag) {
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (!root || !CBZ.cityBuildPlayerCarVisual) return null;
    if (CBZ.cityWaterAt) { try { if (CBZ.cityWaterAt(x, z)) return null; } catch (e) {} }
    let v = null;
    // SEMI_TRUCK_V1 off → makeProcedural answers null and the yard stays empty.
    try { v = CBZ.cityBuildPlayerCarVisual("semi", null, null, SEMI_MODEL); } catch (e) { v = null; }
    if (!v) return null;
    /* THE SAME HOLE-PROOFING AND THE SAME MERGE buildCar() gives every other
       car, applied by hand because a registered custom group does not pass
       through it. This is not optional book-keeping — an unmerged semi is
       ~130 source meshes (five shell panels, twenty-eight corrugation ribs,
       twenty wheel parts, the whole cab), and the city is draw-call bound
       (core/profile.js). Merged, it is a handful of buckets.
       WHAT IS SPARED: the tyres, tagged playerWheel so the drive loop can spin
       them — and the tailgate, which needs no sparing at all because it is a
       GROUP and mergeStaticCarParts only ever bakes direct MESH children. That
       is the same property playercars.js's wheel-arch comment relies on, and it
       is exactly why the door was authored as a group. */
    const dims = v.userData.vehicleDims || { width: 2.5, length: 14.5, height: 3.31, wheelbase: 8.6 };
    const keep = new Set();
    v.traverse(function (o) { if (o.userData && o.userData.playerWheel) keep.add(o); });
    try {
      sealSeams(v, dims);
      // (an authored-closed body — the rebuilt tractor — needs no dark filler
      // block; one sized off the 2.5 m trailer would stand out past its hood)
      if (!v.userData.loftBody) addInteriorShell(v, dims, null);
      if (mergeStaticCarParts) mergeStaticCarParts(v, keep);
    } catch (e) { /* a lightweight test renderer without geometry baking */ }
    v.position.set(x, 0, z);
    v.rotation.y = heading;
    root.add(v);
    const c = CBZ.cityRegisterVehicle(v, {
      body: "semi", style: "semi", heading: heading, persist: true,
      color: 0xd8dde3, model: SEMI_MODEL, dims: dims,
    });
    if (!c) return null;
    c.ai = false; c.v = 0; c.baseV = 0; c.stolen = false;
    c._propParked = true; c._arenaRoot = root; c._cargoFleet = tag || "yard";
    parkSeat(c);                       // sit it on the real ground, not at y = 0
    fleetCount++;
    return c;
  }

  // for whoever needs a lorry somewhere else (src/frontier/convoy.js): the rig, and whether sixteen metres of it fit there
  CBZ.cityPlaceSemi = placeSemi;
  CBZ.citySemiFits = function (x, z, heading) { return spotClear(x, z, heading, 7.25, 1.6); };

  function freeportYard() {
    const L = CBZ.govComplexes;
    if (!L || !L.length) return null;
    for (let i = 0; i < L.length; i++) {
      const s = L[i];
      if (s && s.id === "freeport" && s.warehouse && s.warehouse.dock && s.warehouse.out) return s.warehouse;
    }
    return null;
  }

  /* BACKED ONTO THE DOCK. The rig's REAR is what has to face the shed, so its
     nose points along `out` — and forward at heading h is (sin h, cos h) in
     this engine, which makes the heading atan2(out.x, out.z) and nothing else.
     Two of the shed's three roller doors get a trailer (they are 9.4 m apart,
     govcomplex.js's own pitch); the middle one is left clear because a dock you
     cannot walk up to is a dock you cannot unload at. */
  function spawnDockFleet() {
    const W = freeportYard();
    if (!W) return false;
    const ox = W.out.x, oz = W.out.z;
    const h = Math.atan2(ox, oz);
    const px = oz, pz = -ox;                       // the dock face's own lateral axis
    let n = 0;
    for (const k of [-1, 1]) {
      // origin = dock point + out·(half the rig) so the trailer's tail sits at
      // the lip and the tailgate lands ON the deck when it drops.
      const x = W.dock.x + ox * 7.25 + px * (k * 9.4);
      const z = W.dock.z + oz * 7.25 + pz * (k * 9.4);
      if (!spotClear(x, z, h, 7.25, 1.6)) continue;
      if (placeSemi(x, z, h, "freeport-dock")) n++;
    }
    // and the van the owner actually named, on the apron beside them, through
    // the SHARED parked-car placer rather than a second one of our own.
    if (CBZ.cityAddParkedCar) {
      try {
        CBZ.cityAddParkedCar(W.apron.x - px * 6, W.apron.z - pz * 6, h, { modelName: "Bison Hauler" });
      } catch (e) {}
    }
    return n > 0;
  }

  /* IS THERE ROOM FOR SIXTEEN METRES OF TRUCK HERE? Asked of CBZ.collide — the
     SAME static-collider query collideVehicle makes for a driven car — at three
     points down the rig's own length. collide() resolves in place, so a probe
     that came back moved is a probe that was inside something. This is what
     lets a placement be authored as an intention ("a row along the yard") and
     still be safe in a world that was laid out by somebody else. */
  const _clearProbe = new THREE.Vector3();
  function spotClear(x, z, heading, halfLen, rad) {
    if (CBZ.cityWaterAt) { try { if (CBZ.cityWaterAt(x, z)) return false; } catch (e) {} }
    /* Nothing already PARKED here — a fixture on top of a fixture is a bug you
       only see from one angle. Deliberately only FIXTURES (`_propParked` /
       `_cargoFleet`), never ambient traffic: an AI car's position depends on
       how many frames have elapsed when this pass happens to run, so testing
       against one would make placement depend on the clock and the same seed
       would lay the yard out differently on every load. A parked fixture is
       placed by a position hash and is in the same place forever. */
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || !c.pos || !(c._propParked || c._cargoFleet)) continue;
      const dx = c.pos.x - x, dz = c.pos.z - z;
      if (dx * dx + dz * dz < 12 * 12) return false;
    }
    if (!CBZ.collide) return true;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    for (let t = -1; t <= 1; t++) {
      const ox = x + fx * halfLen * t, oz = z + fz * halfLen * t;
      _clearProbe.set(ox, 1.2, oz);
      try { CBZ.collide(_clearProbe, rad); } catch (e) { return true; }
      if (Math.abs(_clearProbe.x - ox) > 0.03 || Math.abs(_clearProbe.z - oz) > 0.03) return false;
    }
    return true;
  }

  /* THE YARD ROW — tractor units standing in the Freeport's own hardstanding.
     WHY NOT INDUSTRIAL LOTS, which is where a first draft put them: because
     there are none free. MEASURED on seed 90210 — 318 lots, of which 8 resolve
     to the industrial districts (7 and 8), and every one of the 8 carries a
     building. `lot.district` is an INDEX into arena.districts, not the string
     the first draft compared against, so that scan matched nothing and would
     have matched nothing even spelled correctly. Shipping the scan anyway
     because it "might find something on another seed" is exactly the dead
     branch doctrine bans.
     So the trucks go where the world actually built a place for trucks: the
     Freeport yard is 178 × 96 m of asphalt inside a fence with a shed, a dock
     and a racking hall, and govcomplex.js published its origin and its OUT
     direction. Every spot is still probed against the real colliders, so a
     future change to that yard's furniture cannot silently park a semi inside
     a container stack. */
  function spawnYardFleet() {
    const W = freeportYard();
    if (!W) return 0;
    const ox = W.out.x, oz = W.out.z, px = oz, pz = -ox;
    const h = Math.atan2(ox, oz);
    let n = 0;
    // A ROW, nose-out toward the gate, well clear of the dock lane (which runs
    // to +18.5 m out from the origin) and on the far side of the yard from it.
    for (let k = 0; k < 3; k++) {
      const lat = -46 + k * 15;
      const x = W.origin.x + ox * 34 + px * lat;
      const z = W.origin.z + oz * 34 + pz * lat;
      // hashed, so a seed that wants a busier or emptier yard gets one and it
      // is the SAME yard every time you load it
      if (carHash(x, z, 613) < 0.30) continue;
      if (!spotClear(x, z, h, 7.25, 1.6)) continue;
      if (placeSemi(x, z, h, "freeport-yard")) n++;
    }
    return n;
  }

  /* ============================================================
     CBZ.cityFreightAudit() — THE RATCHET for the ground half
     ============================================================
     holdAudit() owns the ROOM's numbers; this owns the FLEET's, because they
     are different facts with different authors and an audit that answered both
     could not be pinned by either.

     `doorless` IS THE NUMBER THAT MATTERS and it is pinned at 0: it counts
     freight bodies whose holdSpec named a hinged door node that the built group
     does not contain. That is a spec and its art disagreeing — a sealed room —
     and it is the one failure this design can produce silently, because the
     hold simply never appears and nothing looks broken.

     `overBudget` is the second invariant: live ground holds may never exceed
     HOLD_LIVE_MAX, or the lazy budget above is not a budget. Everything else is
     evidence printed beside them, so a "fix" that stops declaring freight
     bodies (bodies -> 0) cannot pass either number. */
  CBZ.cityFreightAudit = function () {
    let bodies = 0, semis = 0, vans = 0, withHold = 0, open = 0, loads = 0, fleet = 0;
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || !holdSpecOf(c)) continue;
      bodies++;
      if (c._bk === "semi") semis++; else vans++;
      if (c._cargoFleet) fleet++;
      const h = c.hold;
      if (h && !h.inert) {
        withHold++;
        if (h.open) open++;
        const o = h.occupants();
        loads += o.vehicles + o.cargo + o.actors;
      }
    }
    return {
      bodies: bodies, semis: semis, vans: vans, fleetPlaced: fleet,
      holds: withHold, rampsOpen: open, loads: loads,
      adopted: holdAdopted, retired: holdRetired,
      budget: HOLD_LIVE_MAX,
      overBudget: Math.max(0, withHold - HOLD_LIVE_MAX),
      doorless: holdDoorless,
    };
  };

  // ONE ENTRY POINT. The dock row goes down FIRST so the yard row's clearance
  // probe can see it — order is the only coupling between the two.
  function spawnCargoFleet() {
    if (!freeportYard()) return 0;
    const before = fleetCount;
    spawnDockFleet();
    spawnYardFleet();
    return fleetCount - before;
  }
  CBZ.citySpawnCargoFleet = spawnCargoFleet;

  /* ONE SHOT PER ARENA, AND IT RETRIES. govcomplex.js publishes the Freeport
     during world build, but a landmass rebuild re-runs both passes and the
     order between them is not ours to assume — asking once and giving up would
     make the fleet's existence depend on a race. Twelve seconds of sim, then we
     stop asking: a build with no Freeport is a legitimate build, and it gets no
     trucks rather than trucks in a field. */
  CBZ.onUpdate(55.2, function (dt) {
    if (g.mode !== "city") return;
    const A = CBZ.city && CBZ.city.arena, root = A && A.root;
    if (!root || !CBZ.cityBuildPlayerCarVisual) return;
    if (root !== fleetRoot) {
      fleetRoot = root; fleetDockDone = false; fleetWait = 0;
      // drop fixtures belonging to a torn-down arena, exactly as the parked-car
      // placer does — a stale record keeps a dead group's hold alive
      for (let i = CBZ.cityCars.length - 1; i >= 0; i--) {
        const old = CBZ.cityCars[i];
        if (old && old._cargoFleet && old._arenaRoot !== root) CBZ.cityCars.splice(i, 1);
      }
    }
    if (fleetDockDone) return;
    fleetWait += dt || 0;
    if (spawnCargoFleet() > 0 || fleetWait > 12) fleetDockDone = true;
  });

  // ---- EVERY CAR CONTROLLABLE (owner law: no dumb props) -------------------
  // A deterministic PARKED-but-REAL car for world/template builders: a full
  // cityCars record (enterable, drivable, damageable) that starts stationary
  // and survives traffic resets (world fixture). Model picked by position-hash
  // from the catalog (never the shared rng stream — order-safe), or by name.
  // Stale fixtures from a previous arena build are purged on the next spawn.
  if (CBZ.CONFIG && CBZ.CONFIG.CARS_ALL_DRIVABLE == null) CBZ.CONFIG.CARS_ALL_DRIVABLE = true;
  CBZ.cityAddParkedCar = function (x, z, heading, opts) {
    if (!vehicleRoot()) return null;
    if (CBZ.CONFIG && CBZ.CONFIG.CARS_ALL_DRIVABLE === false) return null;
    opts = opts || {};
    // A parked car IN THE SEA is never anything but a bug, whoever placed it.
    // Deliberately only the WATER half of roadPointOpen's test and not the
    // keep-out half: these are AUTHORED positions, and a builder parking staff
    // cars inside its own airside or motor pool is doing the right thing —
    // refusing those would silently delete legitimate world content to fix a
    // problem that lives in the AMBIENT paths (see roadrules.js). `force`
    // exists for a builder that genuinely means to put a car in the water
    // (a boat ramp, a flood set-piece).
    if (!opts.force && CBZ.cityWaterAt) {
      try { if (CBZ.cityWaterAt(x, z)) return null; } catch (e) {}
    }
    const root = vehicleRoot();
    // purge fixtures whose group belongs to a torn-down arena root OF THIS
    // WORLD (the island standing its fleet must not purge Gang City's kerbs,
    // which live under another root in another world on the same page)
    const world = (g.mode !== "city" && CBZ.vehicleModeOn && CBZ.vehicleModeOn()) ? g.mode : "city";
    for (let i = CBZ.cityCars.length - 1; i >= 0; i--) {
      const old = CBZ.cityCars[i];
      if (old._propParked && old._arenaRoot !== root && (old._world || "city") === world) CBZ.cityCars.splice(i, 1);
    }
    const econ = CBZ.cityEcon;
    // opts.model: a catalogue record handed in whole (the emergency fleet's
    // rows, CBZ.emergencyKit.models, are not in the economy's catalogue, so a
    // fire engine parked by name came out as the first car in the list)
    let model = opts.model || null;
    if (!model && opts.modelName && econ && econ.carByName) model = econ.carByName(opts.modelName);
    if (!model) model = parkedModelAt(x, z);
    let c = null;
    bornParked = true; bornSeated = !!opts.seated;
    try { c = makeCar(x, z, heading || 0, false, model, 0.2, opts.color != null ? null : undefined); } finally { bornParked = bornSeated = false; }
    c.ai = false; c.v = 0; c.baseV = 0; c.stolen = false;
    c._persist = true; c._propParked = true; c._arenaRoot = root; if (opts.seated) c._crewIn = true;      // (somebody steers it for its crew: airside.js)
    c._home = { x: x, z: z };             // where its owner left it (city/carthings.js: the same place, the same things in it)
    const dress = function (cc) {
      if (opts.color != null && cc.group) {
        // repaint deterministically via the shared recolor hook when present
        if (CBZ.cityRecolorCar) { try { CBZ.cityRecolorCar(cc, opts.color); } catch (e) {} }
      }
      syncOccupants(cc);                    // parked = empty; no ghost driver
    };
    if (opts.color != null) c.color = opts.color;
    (c._dress || (c._dress = [])).push(dress);
    if (c._deferred) (c._afterBuild || (c._afterBuild = [])).push(dress); else { dress(c); c._builtN = c.group.children.length; }
    return c;
  };

  /* THE REPAINT HOOK THAT WAS ONLY EVER CALLED. `cityAddParkedCar` has asked
     for `CBZ.cityRecolorCar` since the day it was written and nothing in the
     repo ever defined it, so every caller that passed a colour — a venue
     dressing its staff cars, a gang parking its fleet — silently got the
     position-hashed catalog paint instead. It is one line over the shared
     traversal; it never was worth a second implementation, only a definition. */
  CBZ.cityRecolorCar = function (car, color) {
    if (!car || color == null) return false;
    const root = (car.group && car.group.userData && car.group.userData.carVisual) || car.group;
    if (!root || !CBZ.cityRecolorCarBody) return false;
    CBZ.cityRecolorCarBody(root, color);
    car.color = color;
    return true;
  };

  function emptyRoadCar(x, z, model) {
    // Both garage delivery and Continue start with no traffic driver.
    const wasParked = bornParked;
    bornParked = true;
    try { return makeCar(x, z, 0, true, model, 0.2, null); }
    finally { bornParked = wasParked; }
  }

  // a car the player bought / pulled from a garage — owned, full value
  CBZ.citySpawnOwnedCar = function (x, z, modelName) {
    if (!CBZ.city || !CBZ.city.arena) return null;
    const econ = CBZ.cityEcon;
    const model = modelName && econ ? econ.carByName(modelName) : (econ ? econ.pickCar(true) : null);
    const c = emptyRoadCar(x, z, model);
    c.stolen = false; c.ai = false; c.owned = true; c.baseV = 0; c.v = 0;
    return c;
  };

  // A world fixture survives clearCars. Match its original parking spot,
  // not just a common model or a respray. Never claim a crew or mission car.
  function resumeRoadSource(model, owned, saved) {
    const root = vehicleRoot(), home = saved?.home;
    if (!root || !model || g.mode !== "city" || CBZ.net?.active || CBZ.net?.joining) return null;
    for (const c of CBZ.cityCars) {
      if (!c?._persist || c.model?.name !== model.name || c.model.unit !== model.unit || c._scrapped || c.dead || c.ai ||
          c._arenaRoot && c._arenaRoot !== root || c.group?.parent !== root || c._netNid || c._netArmed ||
          c._raceCar || c._cineLocked || c._navalMission || c._streetTitle || c._streetHandover ||
          c._lockupRec || c._heldBy || c._carBomb || c._onFire || c._husk || c._exploded || c.engineHp <= 0 ||
          c.npcDriver || c._crewIn || c.owned && !owned || c.stolen && owned) continue;
      if (home && c._home && Math.hypot(c._home.x - home.x, c._home.z - home.z) < 0.1) return c;
      if (model.single && (c.stolen || c.owned || c._propParked)) return c;
      if (!home && c.player && (c.stolen || c.owned) && (saved?.color == null || c.color === saved.color)) return c;
    }
    return null;
  }
  CBZ.cityResumeRoadSource = resumeRoadSource;
  CBZ.cityRestoreRoadCar = function (x, z, model, owned, saved) {
    if (g.mode !== "city" || !vehicleRoot() || !model?.name || CBZ.net?.active || CBZ.net?.joining ||
        !Number.isFinite(x) || !Number.isFinite(z)) return null;
    let c = resumeRoadSource(model, owned, saved);
    if (c) {
      // The old player record has already been reset. Release its stale
      // seat claim without running an exit animation or awarding title.
      if (c.player && CBZ.player?.driving) return null;
      wakeCar(c);
      CBZ.carSeats?.releaseRef(c, CBZ.player);
      c.player = false;
      c.pos.x = c.group.position.x = x;
      c.pos.z = c.group.position.z = z;
    } else {
      if (model.single && CBZ.cityCars.some(v => v?.model?.name === model.name && !v._scrapped)) return null;
      c = emptyRoadCar(x, z, model);
      // Parked loot and prior thefts are keyed to the original space.
      const home = saved?.home;
      if (Number.isFinite(home?.x) && Number.isFinite(home?.z)) c._home = { x: home.x, z: home.z };
    }
    // Resuming a hot car grants no title and emits no second theft.
    c.stolen = !owned; c.owned = !!owned;
    c.ai = false; c.road = null; c.baseV = c.v = c.vx = c.vz = 0;
    c.locked = false; c._runaway = false; c._trafficStep = null;
    showBoardingCar(c);
    return c;
  };

  CBZ.cityNearestCar = function (x, z, maxd, py) {
    let best = null, bd = maxd || 4;
    const refY = py != null ? py : (CBZ.player && CBZ.player.pos ? CBZ.player.pos.y : null);
    // c.dead skip: a sunk (CARS_NO_WATER) or exploded-awaiting-reap wreck must
    // never offer "Get in"/"Boost it" — you can't drive a dead hull.
    for (const c of CBZ.cityCars) {
      if (c.player || c.dead) continue;
      if (refY != null && Math.abs((c.pos.y || 0) - refY) > 2.35) continue;
      const d = Math.hypot(c.pos.x - x, c.pos.z - z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  };

  /* ---- CARJACKING: a ped with a reason (violent, fleeing the police, a
     grudge) takes a car. It used to be instant: the nearest ambient car
     within 6.5 m simply became his, whoever was driving it vanished into
     thin air and he vanished into the seat. Now it is the ONE pull-out verb
     (city/pullout.js): he walks to the driver's door, opens it (smashes the
     window if it is locked), drags the driver out, gets in, and only THEN
     is it his (npcTakeCar below, the old claim). A car that is moving is
     not jackable; a driver who floors it before the grab keeps his car.
     The player's own car is a target too when it is stopped and the ped has
     a reason to want it (a gang member, a man running from the police, the
     man you just hurt). */
  let npcDrivers = 0;
  const JACK_R = 11;
  // a lane for a car that has none (the player's own car, a parked one): the
  // road under it, in the direction it is already pointing
  function rejoinRoad(c, pad) {
    if (c.road) return true;
    const r = CBZ.roadSegmentAt ? CBZ.roadSegmentAt(c.pos.x, c.pos.z, pad || 3) : null;
    if (!r) return false;
    const fx = Math.sin(c.heading || 0), fz = Math.cos(c.heading || 0);
    const dir = r.vertical ? (fz >= 0 ? 1 : -1) : (fx >= 0 ? 1 : -1);
    c.road = r; c.vertical = r.vertical; c.dirSign = dir; c.laneIdx = 0;
    try { c.lane = laneOffset(r, dir, 0); } catch (e) { c.lane = 0; }
    c.turning = null;
    return true;
  }
  function jackTarget(ped, opts) {
    const PO = CBZ.pullOut, P = CBZ.player;
    let best = null, bd = JACK_R * JACK_R;
    const list = CBZ.cityCars || [];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || c.dead || c._heldBy || c._cineLocked || c._raceCar || !c.pos) continue;
      if (c.airClass || c.aircraft || (CBZ.isMarineHull && CBZ.isMarineHull(c))) continue;
      const dx = c.pos.x - ped.pos.x, dz = c.pos.z - ped.pos.z, dd = dx * dx + dz * dz;
      if (dd >= bd) continue;
      if (PO && (PO.busy(c) || PO.speedOf(c) > PO.MAX_V)) continue;
      if (c.player) {
        // the player's car: only a man with a reason, and only one he could drive off in
        if (!(opts.player && P && P.driving && P._vehicle === c)) continue;
        if (!c.road && !(CBZ.roadSegmentAt && CBZ.roadSegmentAt(c.pos.x, c.pos.z, 3))) continue;
      } else {
        // ambient traffic, or a carjacker's own ride; never a car somebody owns
        if (c.owned || !c.road || !(c.ai || c.npcDriver)) continue;
        if (c.npcDriver && (c.npcDriver === ped || c.npcDriver._cbzDriving)) continue;
      }
      bd = dd; best = c;
    }
    return best;
  }
  // the claim: the car is his and he drives it like he stole it
  // o.pad: how far off a road it may stand (3 m). A caller that steers it out with
  // cityRouteDrive itself (chase.js: a car parked in a yard) may reach further.
  function npcTakeCar(ped, car, target, o) {
    if (!ped || ped.dead || !car || car.dead || car.player) return false;
    if (car.npcDriver && car.npcDriver !== ped) ejectNpcDriver(car);
    if (!rejoinRoad(car, o && o.pad)) return false;
    if (CBZ.carBomb.start(car)) return false;
    if (!emptySeat(car, "driver")) return false;
    car.npcDriver = ped; car.ai = true; car.stolen = true; car.reckless = true;
    car.abandoned = false; car._playerLeft = false; car.wreckT = 0; car._jackDone = false;
    car.driver = car.driver || { aggr: 0.2 };
    car.driver.aggr = Math.max(0.8, ped.aggr || 0); car.baseV = ((TR().cruise || [7, 12])[1]) * (TR().aggrSpeedMul || 1.7);
    car.pullover = 0; car.npcWanted = 1;
    // A victim escalating from a contact event pursues that offender directly.
    // Autonomous carjackers still create general traffic chaos without
    // magically knowing to target the player.
    car.roadRageTarget = target && target.pos ? target : null; car.roadRageT = car.roadRageTarget ? 12 : 0;
    // (he himself at the wheel. His rig was hidden and the car's painted driver stood in for him, another man; and in a car its people had got out of, nobody)
    if (!CBZ.carOccupancySeat(car, "driver", ped)) { if (CBZ.carSeats) { CBZ.carSeats.release(car, "driver"); CBZ.carSeats.claim(car, "driver", { kind: "npc", ref: ped }); } ped.group.visible = false; }
    ped.inCar = car; ped.controlled = true;
    ped._njCarjack = true;                        // whose eject decrements the cap
    npcDrivers++;
    return true;
  }
  CBZ.cityNpcTakeCar = npcTakeCar;
  CBZ.cityNpcCarjack = function (ped, target, opts) {
    opts = opts || {};
    if (!ped || ped.dead || ped.inCar || !ped.pos || !ped.group) return false;
    if (npcDrivers >= 3) return false;            // bound the chaos
    const now = (CBZ.game && CBZ.game.elapsed) || 0;
    if ((ped._jackTryT || 0) > now) return false; // one look round per few seconds, not per frame
    ped._jackTryT = now + 3.5;
    const pl = CBZ.city && CBZ.city.playerActor;
    const car = jackTarget(ped, { player: !!(opts.flee || ped.gang || (target && (target === pl || target === CBZ.player))) });
    if (!car) return false;
    wakeCar(car);
    const PO = CBZ.pullOut;
    if (!PO) {
      // no pull-out verb loaded: the old instant claim, never a car with the player in it
      if (car.player) return false;
      if (!npcTakeCar(ped, car, target)) return false;
      if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(ped, 24, "carjacking");
      return true;
    }
    return !!PO.start(ped, car, {
      take: true, run: true,
      onDone: function (job) {
        if (!npcTakeCar(ped, car, target)) {
          // no lane to drive it down after all: he climbs back out his door
          const h = car.heading || 0;
          if (ped.pos && ped.pos.set) ped.pos.set(car.pos.x + Math.cos(h) * 1.9, ped.pos.y || 0, car.pos.z - Math.sin(h) * 1.9);
          if (ped.group && ped.group.position !== ped.pos) ped.group.position.set(ped.pos.x, ped.pos.y || 0, ped.pos.z);
          return;
        }
        if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(ped, 24, "carjacking");
        if (job.victims.length && !job.victimPlayer) CBZ.cityTagWitnesses?.(car.pos.x, car.pos.z, 45, "carjacking", ped);
      },
    });
  };

  /* ==========================================================================
     GETTING OUT OF A CAR — the door, the decision, and what it leaves behind.

     `ejectNpcDriver` used to be five lines: null the field, show the body,
     `pos.set(car.pos.x + 1.6, 0, car.pos.z)`. That single `+1.6` on X is the
     whole bug the owner filmed — it ignores which way the car is pointing, so
     half the time the driver materialised through his own door, into oncoming
     traffic, or inside a wall; it ignores the ground (a literal y = 0, the
     fault `seatCar` was written to end); and having no state to set, the man
     who was just dragged out of his own car at a junction simply resumed
     walking, with no fear, no gun, no memory and nothing filed.

     Everything below replaces those five lines. NOTHING here is a new system:
     the door side comes from the car's heading and the seat's own side, the
     exit runs through `CBZ.cityUnseat` (the ONE sanctioned seat exit), the
     decision runs through `CBZ.cityScare` + `CBZ.citySizeUp` (freeze-or-bolt
     and "does this person dare", both stable per person), the weapon appears
     through `CBZ.syncActorWeapon`, the crime and its witnesses through
     `CBZ.cityCrime`, and what the person REMEMBERS through
     `CBZ.cityRelShift` + `CBZ.cityTraitShift`.
  ========================================================================== */
  const _occOut = { x: 0, y: 0, z: 0 };
  function occDoorSpot(c, side, row, out, slotId) {
    out = out || _occOut;
    const h = c.heading || 0;
    const rx = Math.cos(h), rz = -Math.sin(h);          // car's local +X, in world
    const fx = Math.sin(h), fz = Math.cos(h);           // car's local +Z (forward)
    const dims = vehicleDims(c);
    const half = c._occFrame ? c._occFrame.halfW : (((dims && dims.width) || 1.9) * 0.5);
    let outD = half + 0.85;
    let alongZ = row ? -0.75 : 0.25;                    // rear doors are behind the B-pillar
    // THE SEAT'S OWN DOOR (city/carseats.js): the middle of the rear bench
    // leaves by the kerb-side rear door, a 2+2's back seat by the front one
    const S = slotId && SEATS() ? SEATS().seat(c, slotId) : null;
    const D = S && S.doorId ? SEATS().door(c, S.doorId) : null;
    if (D) { side = D.side; alongZ = D.zc; outD = Math.abs(D.x) + 0.85; }
    out.x = c.pos.x + rx * side * outD + fx * alongZ;
    out.z = c.pos.z + rz * side * outD + fz * alongZ;
    // A DOOR THAT OPENS INTO A WALL IS NOT AN EXIT. Same depenetration every
    // NPC mover uses; if the near side is blocked the body slides clear of it
    // rather than standing inside a facade.
    if (CBZ.collide) {
      out.y = 0;
      try { CBZ.collide(out, 0.42, 0, 1.7); } catch (e) {}
    }
    return out;
  }
  // Sample the same road, deck or ramp as the player leaving this car.
  function doorGround(c, x, z) {
    const y = +c.pos.y || 0;
    const ground = CBZ.groundAt ? +CBZ.groundAt(x, z, y + 1) : (CBZ.floorAt ? +CBZ.floorAt(x, z) : y);
    return Number.isFinite(ground) ? ground : y;
  }
  // cityScare chose a direction from inside the cabin, with the thief outside.
  // Once the rider lands on the other side of the thief, that same heading can
  // send him straight back across the bonnet. Keep valid escapes. Otherwise
  // try outwards first, then along either side of the street if boxed in.
  function fleeFromDoor(p, c) {
    if (!p || p.dead || p.inCar || p.state !== "flee" || !p.target || !p.pos || !c?.pos) return;
    const a = p.pos, h = c.heading || 0, fx = Math.sin(h), fz = Math.cos(h);
    const side = (a.x - c.pos.x) * fz - (a.z - c.pos.z) * fx < 0 ? -1 : 1;
    const nx = fz * side, nz = -fx * side;
    const dx = p.target.x - a.x, dz = p.target.z - a.z;
    if (dx * nx + dz * nz >= 0 && Math.hypot(dx, dz) > 1.2) return;
    const along = dx * fx + dz * fz < 0 ? -1 : 1;
    const end = {}, hit = {}, opts = { cars: true, skipCar: c };
    let best = -1, bx = a.x, bz = a.z;
    for (const turn of [0, along, -along]) {
      end.x = a.x + 10 * (turn ? turn * fx : nx);
      end.z = a.z + 10 * (turn ? turn * fz : nz);
      const blocked = CBZ.sweepCircle?.(a, end, 0.32, a.y, a.y + 1.7, hit, opts);
      const q = blocked ? hit : end, d = Math.hypot(q.x - a.x, q.z - a.z);
      if (d > best) { best = d; bx = q.x; bz = q.z; }
      if (d >= 6) break;
    }
    p.path = null; p.finalGoal = null;
    p.target.set(bx, 0, bz);
    p._fleeTill = Math.max(p._fleeTill || 0, (CBZ.now || 0) + 1800);
  }
  // put ONE body on the pavement beside its own door. Returns the ped.
  function occStepOut(c, seat, opts) {
    opts = opts || {};
    const p = seat.ped; if (!p) return null;
    const slot = opts.via || seat.slot, spot = occDoorSpot(c, seat.side, seat.row, null, slot);
    if (SEATS()) SEATS().release(c, seat.slot);
    const gy = doorGround(c, spot.x, spot.z);
    // (a bolter was already detached by cityScare, but he was IN this seat)
    const wasSeated = !!(p.group && (p._npcAttached || p._occCar === c));
    const exitAt = { x: spot.x, z: spot.z, y: gy };
    if (p._npcAttached && CBZ.cityUnseat) {
      try { CBZ.cityUnseat(p, { x: spot.x, z: spot.z, y: gy, state: p.dead ? "dead" : (opts.state || "walk") }); } catch (e) {}
    } else if (p.pos && p.pos.set) {
      p.pos.set(spot.x, gy, spot.z);
      if (p.group) { p.group.position.copy(p.pos); p.group.visible = !p._spawnHidden; }
      // a fleeing body already has a target it is running toward — never stomp it
      if (!opts.keepTarget && p.target && p.target.set) p.target.set(spot.x, 0, spot.z);
    }
    p.inCar = null; p.controlled = false;
    p._occCar = null; p._occSeat = null;
    seat.ped = null; seat.spawned = false; seat.frozen = false;
    seat.gone = true;                                   // THE SEAT IS EMPTY NOW
    if (seat.blob) seat.blob.visible = false;
    if (c.npcDriver === p) { c.npcDriver = null; c._occOwnsDriver = false; }      // (whoever had put him there: he does not drive it from the road)
    p._inUnitSeat = null;
    if (c.occ) c.occ.rigs = Math.max(0, c.occ.rigs - 1);
    // AN EMPTY CAR IS NOT A RIGGED CAR. The rig budget is a live count of cars
    // holding real bodies; a car everybody has climbed out of must give its
    // slot back or the cap silently strangles every promotion after it
    // (measured: 14 "rigged" cars against a cap of 3, all of them empty).
    if (c._occRigged && (!c.occ || c.occ.rigs <= 0)) { c._occRigged = false; occRigCars = Math.max(0, occRigCars - 1); }
    // OUT OF BALANCE, not teleported: a body shoved out of a seat needs a beat
    // to find its feet before its brain takes over.
    if (!p.dead) { p.speed = 0; p.pause = Math.max(p.pause || 0, opts.stumble === false ? 0.2 : 0.42); }
    /* HE GETS OUT, HE IS NOT PUT OUT. The detach above stands him at his
       door in one frame; a seated body the camera can see instead climbs
       out through that door on the shared car beats (boarding.js ->
       CBZ.moves.alight), ending on the same kerb spot. */
    let animated = false;
    const limp = wasSeated && !p.dead && p.ko > 0 && !opts.crawl;                            // pulled out of it unconscious: he goes down at the door
    if (limp && CBZ.verbs && CBZ.verbs.knockdown) { try { CBZ.verbs.knockdown(p, { ko: true, dur: p.ko, power: 0.3, dir: { x: spot.x - c.pos.x, z: spot.z - c.pos.z } }); } catch (e) {} }
    if (wasSeated && !p.dead && !limp && !opts.crawl && CBZ.boardingAlight) {                        // (nobody steps down from a car on its roof)
      try {
        animated = CBZ.boardingAlight(p, c, slot, {
          onDone: opts.keepTarget ? fleeFromDoor : null,
          fast: !!opts.fast, hurry: !!(opts.fast || opts.hurry || opts.keepTarget),
          victim: !!opts.victim,
          leaveOpen: opts.leaveOpen !== false,
          exit: exitAt,
        });
        // Detaching restores the pedestrian's visibility from before seating.
        // Roadside crews can even board and step out in the same tick. Reveal
        // them while the exit still has them inside the cabin, before aopen.
        if (animated) {
          p._spawnHidden = false; p._hidT = 0; p.group.visible = true;
          showBoardingCar(c);
          if (p._tailorJ && !p._tailorJ.done) p._tailorJ.finish?.();
        }
      } catch (e) {}
    }
    // (no beat for him: he was had from far off, hidden, and detaching gives him that back)
    if (!animated && wasSeated && p.group) { if (p._tailorJ && !p._tailorJ.done && p._tailorJ.finish) p._tailorJ.finish(); p._spawnHidden = false; p._hidT = 0; p.group.visible = true; }
    if (!animated && opts.keepTarget) fleeFromDoor(p, c);
    return p;
  }

  /* ---- THE DECISION TABLE -------------------------------------------------
     ONE decision per person, LATCHED on the seat, so the man who drew on you
     is the man who is still drawn on you two seconds later. Nothing here rolls
     a die: `citySizeUp` answers "does this person dare" off levels and backup,
     `cityScare` draws freeze-vs-bolt from the person's own stable roleHash and
     the live panic field, and `cityTraits` reads nerve/greed/loyalty off data
     the ped already carried.

        armed & dares & not bolting ............ FIGHT   (draws, turns on you)
        loyal armed passenger, driver fighting . FIGHT   (he does not leave his man)
        cityScare says bolt .................... FLEE    (out the far door, running)
        greedy + shaky, or already afraid ...... BEG     (hands up, pleading)
        otherwise .............................. FREEZE  (hands up, holds still)

     FREEZE IS THE ONE THAT MATTERS FOR A PASSENGER: a frozen passenger does
     not get out. Drive away with him and he is not a loose end, he is your
     hostage — the fields `social.js`'s hostage system and `restrain.js` read
     get set for real. */
  function occReact(c, seat, by, driverKind) {
    if (seat.react) return seat.react;
    const p = seat.ped; if (!p) return null;
    const T = CBZ.cityTraits ? CBZ.cityTraits(p) : null;
    const nerve = T ? T.nerve : (p.aggr == null ? 0.4 : p.aggr);
    const armed = !!p.armed;
    const dares = CBZ.citySizeUp ? !!CBZ.citySizeUp(p, by) : nerve > 0.6;
    // a steady person is harder to send running; cityScare adds this to its
    // bolt odds, so nerve bends the SHARED decision instead of forking it. A
    // passenger gets a little more, and it is not a thumb on the scale: he has
    // a door nobody is standing at, which is exactly what the front seats do
    // not have.
    const bias = (0.5 - nerve) * 0.30 + (seat.slot === "driver" ? 0 : 0.10);
    // HAND THE BODY BACK FOR THE LENGTH OF ONE QUESTION. `cityScare` refuses
    // any actor flagged `controlled` — correctly, because that flag means some
    // other system owns this body and a panic brain must not fight it for the
    // wheel. A seated occupant carries it, so asking freeze-or-bolt while the
    // flag was up returned "hold" EVERY TIME and the whole flee branch was
    // dead code (measured: 0 of 14 jacked people ran). We are about to stop
    // owning him either way, so we release him, ask, and only re-claim him if
    // the answer was to sit still.
    const wasCtl = p.controlled;
    p.controlled = false;
    const scare = CBZ.cityScare ? CBZ.cityScare(p, by, { seat: true, bias: bias })
      : (nerve < 0.4 ? "bolt" : "hold");
    if (scare !== "bolt") p.controlled = wasCtl;
    let kind;
    if (armed && dares && scare !== "bolt") kind = "fight";
    else if (seat.slot !== "driver" && driverKind === "fight" && armed && T && T.loyalty > 0.62) kind = "fight";
    else if (scare === "bolt") kind = "flee";
    else if (T && T.greed > 0.62 && nerve < 0.46) kind = "beg";
    else if (nerve < 0.28 || (p.fear || 0) > 6) kind = "beg";
    else kind = "freeze";
    seat.react = kind;
    if (occStat.react[kind] != null) occStat.react[kind]++;
    return kind;
  }
  // A GUN THAT DOES NOT APPEAR IS NOT A GUN. actorweapons.js sockets the prop;
  // `_holstered` is its own "gun away" intent flag, so drawing is un-setting it.
  function occDraw(p) {
    if (!p) return false;
    if (!p.armed) { p.armed = true; p.weapon = p.weapon || "Pistol"; p.ammo = p.ammo || 12; }
    p._holstered = false; p._gunLowered = false; p._gunHidden = false;
    if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(p); } catch (e) {} }
    return true;
  }
  function occHandsUp(p, secs) {
    p.surrender = true;
    p.surrenderT = Math.max(p.surrenderT || 0, secs);
    p.poseHandsUp = true;
    if (p.char) p.char.handsUp = true;
    p.rage = null;
  }
  function occApply(c, seat, kind, by) {
    const p = seat.ped; if (!p) return;
    const isDriver = seat.slot === "driver";
    // the decision travels WITH the person, not just with the seat he left —
    // a body on the pavement can still say what it decided.
    p._occLastReact = kind;
    if (kind === "fight") {
      occStepOut(c, seat, { state: "walk", stumble: false, victim: isDriver, fast: isDriver, hurry: true });
      occDraw(p);
      p.rage = by || (CBZ.city && CBZ.city.playerActor) || null;
      p.alarmed = Math.max(p.alarmed || 0, 8);
      p.aggr = Math.max(p.aggr || 0, 0.75);
      if (CBZ.cityTraitShift) CBZ.cityTraitShift(p, "nerve", +0.03);
    } else if (kind === "flee") {
      // Keep cityScare's route until his feet are down and his exit side is known.
      occStepOut(c, seat, { state: "flee", keepTarget: true, victim: isDriver, fast: isDriver });
      p.fear = Math.max(p.fear || 0, 9);
      p.alarmed = Math.max(p.alarmed || 0, 7);
      if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(p.pos.x, p.pos.z, 1);
    } else if (kind === "beg") {
      occStepOut(c, seat, { state: "walk", victim: isDriver, fast: isDriver });
      occHandsUp(p, 5.5);
      p.fear = 10;
      if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(p.pos.x, p.pos.z, 0.6);
    } else {                                                   // freeze
      if (isDriver) {                                          // his seat is taken — he goes
        occStepOut(c, seat, { state: "walk", victim: true, fast: true });
        occHandsUp(p, 4.0);
        p.fear = Math.max(p.fear || 0, 8);
      } else {
        // HE DOES NOT MOVE. Still attached, still in the seat, still yours.
        seat.frozen = true; seat.frozenT = 0;
        occHandsUp(p, 6.0);
        p.fear = Math.max(p.fear || 0, 9);
      }
    }
    // WHAT IT LEAVES ON HIM. The relationship moves through the one shared
    // ledger; the trait drift is the permanent half — a man dragged out of his
    // own car at gunpoint is a little less brave for the rest of his life.
    if (CBZ.cityRelShift) CBZ.cityRelShift(p, "carjacked", isDriver ? 1 : 0.6);
    if (CBZ.cityTraitShift) {
      CBZ.cityTraitShift(p, "nerve", kind === "fight" ? 0 : -0.06);
      CBZ.cityTraitShift(p, "snitch", +0.05);
    }
  }

  /* ---- THE JACK ---------------------------------------------------------- */
  /* A BODY THAT DIED IN ITS SEAT stays in it: a real rig, still attached to
     this car's seat record. It is somebody to pull out, not an empty chair. */
  function occCorpseStays(c, p) {
    return !!(p && p._npcAttached && p._occCar === c && p._occSeat && p._occSeat.ped === p);
  }
  /* WHOEVER IS SHOT IN A CAR HAS A SEAT IN IT. A cab's driver, a scripted one, a
     thief who took the wheel (his street rig is only hidden) sat in no seat record,
     and dead he was set down on the road beside his door. Asked just before he dies
     or goes out (peds.js cityKillPed, carSeatDown): he is put in the record, in his
     own body, dressed and drawn. False: nothing to sit in (a bike, a boat), or he
     is on his way through the door. */
  function noThief(p) { if (p._njCarjack) { p._njCarjack = false; npcDrivers = Math.max(0, npcDrivers - 1); } }
  CBZ.carKeepSeat = function (p) {
    const c = p && p.inCar; if (!c || !c.group || !c.group.parent || !p.group) return false;
    const held = occCorpseStays(c, p);
    if (!held) {
      if (c.dead || c._deferred || c._shed || remoteCabin(c) || !c._occFrame) return false;
      if (p._npcAttached) { const id = SEATS() && SEATS().seatOf(c, p); if (!id || !writeDown(c, id, p)) return false; }
      else {
        if (c.player || c.npcDriver !== p || (CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(p))) return false;
        if (!CBZ.carOccupancySeat(c, "driver", p)) return false;
        if (!c._occRigged) { c._occRigged = true; occRigCars++; }
      }
    }
    noThief(p);
    if (p._tailorJ && !p._tailorJ.done && p._tailorJ.finish) p._tailorJ.finish();          // (what he still had to put on he never would: dead he is not dressed)
    p._spawnHidden = false; p._hidT = 0; p.group.visible = true;
    if (p._occSeat.blob) p._occSeat.blob.visible = false;
    return true;
  };
  /* SHOT DOWN IN HIS SEAT, AND ALIVE (systems/vitals.js): there is no floor to fall on.
     He sinks where he sits (npclife.js) and bleeds; nobody is driving then. True: he is in a car. */
  CBZ.carSeatDown = function (p, secs, o) {
    const c = p && !p.dead && p.inCar; if (!c || !CBZ.carKeepSeat(p)) return false;
    p.ko = Math.max(p.ko || 0, secs || 0);
    const by = o && o.fromX != null ? { x: o.fromX, z: o.fromZ } : null;
    if (c.npcDriver === p && !c.player) { if (by) c._shotAt = by; nobodyDrives(c); }
    else if (by) CBZ.carDriverShock(c, p, by);
    return true;
  };
  function nobodyDrives(c) {
    c.abandoned = true; c.npcWanted = 0; c.stolen = false; c.roadRageTarget = null; c.roadRageT = 0; c.pullover = 0;
    c._routeDrive = null; c._rrDrive = null;
    c.wreckT = Math.max(c.wreckT || 0, 1.1);
  }
  // a man out of his seat for whoever lifts him (city/medics.js), dead or out cold: his seat is empty, he lies in their hands
  CBZ.carLiftOut = function (p) {
    const c = p && p._occCar, st = p && p._occSeat; if (!c || !st || st.ped !== p) return false;
    if (SEATS()) SEATS().release(c, st.slot);
    if (p._npcAttached && CBZ.cityUnseat) { try { CBZ.cityUnseat(p, { state: p.dead ? "dead" : "walk", keepPose: true }); } catch (e) {} }
    seatLeft(c, st, p); if (p.group) p.group.visible = true;
    return true;
  };
  /* THE CAR GOES, THEY DO NOT. Whoever still lies in one that is taken apart (a burnt
     shell nobody came for, a scrapped one) is put out on the road first. */
  function turnOut(c) {
    if (!c || !c.occ || !c.group || !c.group.parent) return;
    for (const st of c.occ.seats.slice()) { const p = st.ped; if (!p || !p.dead) continue; if (p.culled || p.collected) seatLeft(c, st, p); else occDragCorpse(c, st); }
  }
  /* DRAGGED OUT. Nobody climbs out of a seat dead: the body is unhooked
     where it sits, set in the open door, and goes out of it limp (the verlet
     ragdoll, the same one every near kill falls with) onto the road. */
  function occDragCorpse(c, st) {
    const p = st.ped; if (!p || !p.dead) return false;
    const spot = occDoorSpot(c, st.side, st.row, null, st.slot);
    if (SEATS()) SEATS().release(c, st.slot);
    let wx = p.pos ? p.pos.x : c.pos.x, wy = p.pos ? p.pos.y : 0, wz = p.pos ? p.pos.z : c.pos.z;
    if (p._npcAttached && CBZ.cityUnseat) { try { CBZ.cityUnseat(p, { state: "dead", keepPose: true }); } catch (e) {} }
    if (p.group && p.group.getWorldPosition) { const w = p.group.getWorldPosition(new THREE.Vector3()); wx = w.x; wy = w.y; wz = w.z; }
    if (c.npcDriver === p) { c.npcDriver = null; c._occOwnsDriver = false; }
    p.inCar = null; p.controlled = false; p._occCar = null; p._occSeat = null;
    st.ped = null; st.spawned = false; st.frozen = false; st.gone = true;
    if (st.blob) st.blob.visible = false;
    if (c.occ) c.occ.rigs = Math.max(0, c.occ.rigs - 1);
    if (c._occRigged && (!c.occ || c.occ.rigs <= 0)) { c._occRigged = false; occRigCars = Math.max(0, occRigCars - 1); }
    const ex = spot.x, ez = spot.z, gy = doorGround(c, ex, ez);
    const dl = Math.hypot(ex - wx, ez - wz) || 1, dx = (ex - wx) / dl, dz = (ez - wz) / dl;
    function place(x, y, z) {
      if (p.pos) p.pos.set(x, y, z);
      if (p.group) { p.group.position.set(x, y, z); p.group.visible = true; }
    }
    function drop(power) {
      if (CBZ.cityRagdoll) {
        try { if (CBZ.cityRagdoll(p, p.pos, { x: dx, y: 0.15, z: dz }, power)) return; } catch (e) {}
      }
      place(ex, gy, ez);
      // (no place in the solver for him: he falls there in his own rig, he does not sit on the road)
      if (CBZ.body && CBZ.body.knockdown) { try { CBZ.body.knockdown(p, { dir: { x: dx, z: dz }, force: 3, t: 9999 }); } catch (e) {} }
    }
    const job = CBZ.pullOut?.busy?.(c);
    if (job?.phase === "grab" && job.seat === st.slot) {
      // Keep the same slumped body under the thief's hand. His step back
      // lasts half a second. Give the body time to fall clear before entry.
      job.victims.push(p);
      const start = p.group?.quaternion?.clone();
      const tip = start && new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dz, 0, -dx), 0.36).multiply(start);
      let released = false;
      job.dragBody = function (t, cancelled) {
        if (released || !p.dead || p._gone || p._ragActive) return released && t < 0.84;
        if (!cancelled) {
          const u = Math.min(1, t / 0.56), f = u * u * (3 - 2 * u);
          const lift = 0.12 * 4 * f * (1 - f);
          place(wx + (ex - wx) * f, wy + (gy - wy) * f * f + lift, wz + (ez - wz) * f);
          if (tip) p.group.quaternion.slerpQuaternions(start, tip, f);
          if (u < 1) return true;
        }
        released = true;
        drop(1.3);
        return true;
      };
    } else {
      // A scripted instant takeover has no pull job to advance.
      place(wx + dx * 0.45, Math.max(wy, gy + 0.45), wz + dz * 0.45);
      drop(5);
    }
    return true;
  }
  function notePulledDriver(victims, ped) {
    if (Array.isArray(victims) && ped && !ped.dead && !victims.includes(ped)) victims.push(ped);
  }
  function occJack(c, by, victims) {
    if (!c) return 0;
    // A cash truck's crew belongs to its route. Pull the actual driver
    // through his door, then let the escort respond through its own AI.
    // Civilian panic can detach the driver early or freeze his partner.
    if (c.armoredTruck && c.occ) {
      const st = c.occ.seats.find(s => s.slot === "driver" && !s.gone);
      const driver = st?.ped;
      if (driver?.armoredGuard && !driver.dead) {
        notePulledDriver(victims, driver);
        driver._occLastReact = "fight";
        occStepOut(c, st, { state: "walk", victim: true, fast: true, stumble: false });
        c.occ.jacked = true; occStat.jacks++;
        c._occJackX = c.pos.x; c._occJackZ = c.pos.z;
        CBZ.cityArmored?.jacked?.(c, driver, by);
        return 1;
      }
    }
    // WHO IS IN IT is the seats' own answer (city/carseats.js): the one the glass shows, the door's words say and the hand gets hold of.
    if (!SEATS()) return 0;
    const who = atWheel(c), L = (c.occ && c.occ.seats) || [];
    // (nobody at the wheel, and it is nobody's car on the road: whoever sits beside it came with you, or waits for somebody. It is no jack)
    if (!who && !occWanted(c)) return 0;
    if (!occOn() || CBZ.CONFIG.JACK_REACTIONS === false) { if (who) takeOut(c, "driver", victims); return 0; }
    // WHAT YOU SAW IS WHAT GETS OUT. Every painted one becomes a real body before anybody answers: a blob cannot draw a gun or remember you.
    for (const st of L.slice()) if (!st.ped && SEATS().there(c, st)) CBZ.carSeatTake(c, st);
    atHome(c);
    // officers answer as officers (city/police.js); one who is dead or out cold at the wheel is lifted out first
    { const p = atWheel(c); if (p && p !== "ambient" && (p.dead || p.ko > 0) && occServiceRole(c)) takeOut(c, "driver", victims); }
    if (CBZ.cityPoliceCrewPulled && CBZ.cityPoliceCrewPulled(c, by, victims)) { c.occ && (c.occ.jacked = true); occStat.jacks++; return 1; }
    const seats = (c.occ && c.occ.seats) || [];
    let n = 0, driverKind = null;
    // the driver answers first; his crew read his answer before they choose.
    for (let i = 0; i < seats.length; i++) {
      if (seats[i].slot !== "driver" || !seats[i].ped || atWheel(c) !== seats[i].ped) continue;
      if (seats[i].ped.dead) { occDragCorpse(c, seats[i]); continue; }
      if (seats[i].ped.ko > 0) { notePulledDriver(victims, seats[i].ped); occStepOut(c, seats[i], { victim: true, fast: true }); n++; continue; }      // (out cold he answers nothing: he is lifted out)
      // A painted driver may have become a person only just above.
      // Report him before occApply releases the seat. Passengers react on their own.
      notePulledDriver(victims, seats[i].ped);
      driverKind = occReact(c, seats[i], by, null);
      occApply(c, seats[i], driverKind, by); n++;
    }
    for (let i = 0; i < seats.length; i++) {
      const st = seats[i];
      if (st.slot === "driver" || !st.ped || st.ped.dead || st.ped.ko > 0 || SEATS().sitter(c, st.slot) !== st.ped) continue;
      const k = occReact(c, st, by, driverKind);
      occApply(c, st, k, by); n++;
    }
    // whoever is still at the wheel has no record of the traffic's (a cab's driver, a scripted one): out he comes all the same
    if (atWheel(c)) takeOut(c, "driver", victims);
    if (n) {
      c.occ.jacked = true; occStat.jacks++;
      c._occJackX = c.pos.x; c._occJackZ = c.pos.z;
      // TAKING AN OCCUPIED CAR IS A DIFFERENT CRIME THAN BOOSTING AN EMPTY ONE,
      // and it happens in front of the people who were in it. cityCrime tags
      // the witnesses itself — we never re-derive a witness list.
      if (CBZ.cityCrime) CBZ.cityCrime(45, { x: c.pos.x, z: c.pos.z, type: "carjacking" });
    }
    return n;
  }

  // the ORIGINAL five lines, kept for a driver that never went through the
  // occupancy record (a carjacker's own body, a gig driver, a scripted rider)
  // — but with the door solved instead of a blind +1.6 on X.
  /* ---- BAILING OUT UNDER FIRE ---------------------------------------------
     A driver stuck in traffic with shooting RIGHT THERE does not sit in the
     queue waiting for the light. The same decision the jack uses (cityScare,
     stable per person, fed by the live panic field) says who runs: a runner
     is out his own door and gone, and his car is left standing in the lane
     with the door open, which is the free getaway car GTA always leaves you.
     The threat is a PLACE, not a gunman pointing at this seat, so cityScare
     has no muzzle to freeze anyone with: they all get out and run from it
     (the gunpoint freeze is for the jack, where somebody IS at the door).
     Returns how many ran. */
  const _bailThreat = { pos: { x: 0, z: 0 }, armed: false };
  function occBail(c, tx, tz) {
    if (!c || !c.occ || !occOn() || !occWanted(c) || CBZ.CONFIG.JACK_REACTIONS === false) return 0;
    if (c.npcDriver && (!c._occOwnsDriver || c.npcDriver._njCarjack)) return 0;       // a carjacker is not a commuter
    occPromote(c, true);
    _bailThreat.pos.x = tx; _bailThreat.pos.z = tz;
    let ran = 0;
    const seats = c.occ.seats;
    for (let i = 0; i < seats.length; i++) {
      const st = seats[i], p = st.ped;
      if (!p || st.gone || p.dead || p.ko > 0 || st.frozen || p.hostage || p._thief) continue;      // (a getaway driver is not frightened out of his own getaway by the fright he made)
      const wasCtl = p.controlled;
      p.controlled = false;                               // cityScare refuses a held body
      const ans = CBZ.cityScare ? CBZ.cityScare(p, _bailThreat, { seat: true, bias: 0.35 }) : "bolt";
      if (ans !== "bolt") { p.controlled = wasCtl; continue; }
      st.react = "flee";
      occStepOut(c, st, { state: "flee", keepTarget: true });
      p.fear = Math.max(p.fear || 0, 9);
      p.alarmed = Math.max(p.alarmed || 0, 7);
      ran++;
    }
    if (ran) {
      let driverGone = false;
      for (let i = 0; i < seats.length; i++) if (seats[i].slot === "driver" && seats[i].gone) driverGone = true;
      if (driverGone) {                                   // the DRIVER left: the car is dead weight now
        c.abandoned = true; c.ai = false; c.v = 0; c.vx = 0; c.vz = 0; c._panicT = 0;
        setBrake(c, false);
      }
      if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(c.pos.x, c.pos.z, 0.6);
    }
    return ran;
  }

  function legacyEject(car, pulled, victims, who) {
    const ped = who || car.npcDriver; if (!ped) return;
    notePulledDriver(victims, ped);
    noThief(ped); ped._swatPassenger = null; ped._swatDriver = false;
    if (car.npcDriver === ped) { car.npcDriver = null; car._occOwnsDriver = false; }
    const own = ped._occCar === car && ped._occSeat && ped._occSeat.ped === ped ? ped._occSeat : null;
    if (own) { if (ped.dead) occDragCorpse(car, own); else occStepOut(car, own, { victim: !!pulled, fast: !!pulled }); return; }
    const id = (CBZ.carSeats && CBZ.carSeats.seatOf(car, ped)) || "driver", S = CBZ.carSeats && CBZ.carSeats.seat(car, id);
    if (ped.dead && ped._npcAttached) { const st = writeDown(car, id, ped); if (st) { occDragCorpse(car, st); return; } }
    CBZ.carSeats?.releaseRef?.(car, ped);
    ped.inCar = null; ped.controlled = false;
    const spot = occDoorSpot(car, S && S.side < 0 ? -1 : 1, S ? S.row : 0, null, id);
    const gy = doorGround(car, spot.x, spot.z), attached = !!ped._npcAttached;
    if (attached && CBZ.cityUnseat) {
      try { CBZ.cityUnseat(ped, { x: spot.x, z: spot.z, y: gy, state: ped.dead ? "dead" : "walk" }); } catch (e) {}
    } else {
      ped.pos.set(spot.x, gy, spot.z);
      if (ped.group) { ped.group.position.copy(ped.pos); ped.group.visible = !ped._spawnHidden; }
      if (ped.target && ped.target.copy) ped.target.copy(ped.pos);
    }
    // whoever held his seat by a record of his own (boarding.js) does not hold it now
    if (ped._cbzSeat && ped._cbzSeat.veh === car) { const k = car._cbzCrew; if (k && k[ped._cbzSeat.id] === ped) k[ped._cbzSeat.id] = null; ped._cbzSeat = null; }
    // A man whose rig was hidden while the painted one was shown for him comes out of the cabin himself.
    if ((attached || pulled) && !ped.dead && CBZ.boardingAlight) {
      try {
        if (ped._spawnHidden) ped._tailorJ?.finish?.();
        CBZ.boardingAlight(ped, car, id, { fast: true, victim: true, leaveOpen: true, exit: { x: spot.x, z: spot.z, y: gy } });
      } catch (e) {}
    }
    if (!ped.dead) ped.pause = Math.max(ped.pause || 0, 0.4);
  }
  const ejectNpcDriver = function (car, pulled) { legacyEject(car, pulled); };
  // who is at the wheel now: his body, "ambient" (painted), or null. (You are not)
  function atWheel(c) { const p = SEATS() ? SEATS().sitter(c, "driver") : c.npcDriver; return p === "player" ? null : p; }
  // the man at the wheel whom a script hung there (a cab's, a commuter) answers like any other driver. (One of your own does not: he only gets out)
  function atHome(c) { const p = atWheel(c); if (p && p !== "ambient" && p._npcAttached && !p._occSeat && !p._cbzSeat && !p.companion && !p.recruited && !p.isPlayer) writeDown(c, "driver", p); }
  // out of that seat with whoever is in it: a real body by its door, dead or alive. False: he cannot be (another player's seat)
  function takeOut(c, id, victims) {
    const S = SEATS(); let p = S.sitter(c, id); if (!p) return true; if (p === "player" || remoteCabin(c)) return false;      // (one of the host's cars: he empties it, net/networld.js)
    const o = S.occupant(c, id); if (o && o.kind === "remote") return false;
    if (p === "ambient") { const st = S.record(c, id); p = CBZ.carSeatTake(c, st); if (!p && st.ped) p = st.ped; if (!p) { leaveSeat(c, st); return true; } }
    if (p.dead) { const st = writeDown(c, id, p); if (st) return occDragCorpse(c, st); }      // (a bike has no seats to write him in: he comes off it below)
    legacyEject(c, true, victims, p); return !S.sitter(c, id);
  }
  // nobody sits there, and nobody painted is seen there again
  function leaveSeat(c, st) { st.gone = true; if (st.blob) st.blob.visible = false; if (c.seatOcc && c.seatOcc[st.slot] && c.seatOcc[st.slot].ambient === st) SEATS().release(c, st.slot); }
  /* NOBODY SITS DOWN ON SOMEBODY. The last question before a seat is taken, whoever takes it: who is still in it gets out of it first. */
  function emptySeat(c, id, victims) { return !SEATS() || !SEATS().sitter(c, id) || takeOut(c, id, victims); }
  CBZ.cityNewHands = newHands; CBZ.carSeatEmpty = emptySeat; CBZ.carSeatsShow = syncOccupants;
  /* THE CAR IS SOMEBODY ELSE'S NOW: whoever was painted in it and did not become a person is not in it any more, and it is no
     unit's, no crew's and no wreck's with people in it. They sat there again when you got out. */
  function newHands(c) {
    if (c.occ) for (const st of c.occ.seats) if (!st.ped) leaveSeat(c, st);
    c._crewIn = false; c._leaving = false; c._burntIn = false; c._occUnmade = false;
  }

  // a man who took a car (cityNpcTakeCar) gets out of it: city/chase.js, a thief dumping his
  CBZ.cityNpcLeaveCar = ejectNpcDriver;

  /* ---- HOSTAGES, AND LETTING PEOPLE GO ------------------------------------
     A passenger who froze is not scenery. Drive off with him aboard and it is
     a kidnapping — filed through social.js's OWN hostage entry point, which
     sets `ped.hostage`, claims `g.cityHostage` and reports the crime, so every
     system that already reads those fields (restrain.js, police.js, vips.js,
     tells.js, the ransom flow) picks this up with no code here. */
  function occHostageTick(c, dt) {
    const seats = c.occ.seats;
    const jx = c._occJackX == null ? c.pos.x : c._occJackX;
    const jz = c._occJackZ == null ? c.pos.z : c._occJackZ;
    for (let i = 0; i < seats.length; i++) {
      const st = seats[i], p = st.ped;
      if (!p || !st.frozen) continue;
      if (p.dead) { st.frozen = false; continue; }
      if (!c.player) {
        // YOU LEFT HIM THERE. Terror does not hold forever — he comes out of
        // it, gets out, and remembers being let go.
        st.frozenT = (st.frozenT || 0) + dt;
        if (st.frozenT > 6 && !p.hostage) {
          occStepOut(c, st, { state: "flee", keepTarget: true });
          p.fear = Math.max(p.fear || 0, 8);
          if (CBZ.cityRelShift) CBZ.cityRelShift(p, "spared", 0.7);
          if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(p.pos.x, p.pos.z, 0.8);
        }
        continue;
      }
      st.frozenT = 0;
      if (p.hostage) continue;
      const dx = c.pos.x - jx, dz = c.pos.z - jz;
      if (dx * dx + dz * dz < 26 * 26) continue;                // still on the same corner
      if (CBZ.cityTakeHostage) { try { CBZ.cityTakeHostage(p); } catch (e) {} }
      p.hostage = true; p.controlled = true; p.inCar = c;
      st.hostage = true; occStat.hostages++;
      if (CBZ.cityRelShift) CBZ.cityRelShift(p, "passengerTaken", 1);
      if (CBZ.cityTraitShift) CBZ.cityTraitShift(p, "nerve", -0.12);
      if (CBZ.city && CBZ.city.note) CBZ.city.note("There's still somebody in the back.", 2.2);
    }
  }
  // LET THEM OUT. The counterpart verb — interact.js surfaces it on your own
  // car whenever somebody is still riding in it who did not choose to be.
  CBZ.carOccupancyRelease = function (c) {
    if (!c || !c.occ) return 0;
    let n = 0;
    for (let i = 0; i < c.occ.seats.length; i++) {
      const st = c.occ.seats[i], p = st.ped;
      if (!p || !(st.frozen || st.hostage)) continue;
      const wasHostage = !!p.hostage;
      occStepOut(c, st, { state: "flee", keepTarget: false });
      p.hostage = false; p.surrender = false; p.surrenderT = 0;
      if (p.char) p.char.handsUp = false;
      p.fear = Math.max(p.fear || 0, 7);
      if (wasHostage && CBZ.cityReleaseHostage) { try { CBZ.cityReleaseHostage(false); } catch (e) {} }
      if (CBZ.cityRelShift) CBZ.cityRelShift(p, "spared", 1);
      if (CBZ.cityTraitShift) CBZ.cityTraitShift(p, "snitch", -0.04);
      n++;
    }
    return n;
  };
  /* THE DRIVER GETS OUT AND COMES BACK (city/roadsense.js): his seat is kept for him,
     his car stands where it is. carDriverOut -> the man, or null (nobody real can be
     made of him: a service car, no seats, the budget spent). */
  CBZ.carDriverSoon = function (c) { return !c || c.dead || c._drvOut || occSoon(c, "driver"); };          // (ask till it is true, and he can be had at once)
  CBZ.carDriverOut = function (c) {
    if (!c || c.dead || c._drvOut || !c.occ || !occOn() || occServiceRole(c) || (c.npcDriver && !c._occOwnsDriver)) return null;
    let st = null; for (let i = 0; i < c.occ.seats.length; i++) if (c.occ.seats[i].slot === "driver") st = c.occ.seats[i];
    const p = st && CBZ.carSeatTake(c, st); if (!p || p.dead || p.hostage || st.frozen || p.child) return null;
    const spawned = st.spawned; occStepOut(c, st, { state: "idle", stumble: false }); p._spawnHidden = false; if (p.group) p.group.visible = true;          // (he was at the wheel, in view: getting out does not make him a newcomer)
    p.controlled = true; c._drvOut = { p: p, st: st, spawned: spawned }; return p;
  };
  CBZ.carDriverIn = function (c, p) {
    const o = c && c._drvOut; if (!o || o.p !== p) return false; const st = o.st; st.gone = false; if (SEATS()) SEATS().claim(c, st.slot, { kind: "npc", ref: p, ambient: st });
    if (occSeatPed(c, st, p, { spawned: o.spawned })) { if (!c._occRigged) { c._occRigged = true; occRigCars++; } return true; } p.controlled = false; st.gone = true; return false;
  };
  CBZ.vehicleDims = vehicleDims;
  CBZ.carDoorSpot = function (c) { const s = occDoorSpot(c, 1, 0, null, "driver"); return { x: s.x, z: s.z }; };
  CBZ.carOccupancyHeld = function (c) {
    if (!c || !c.occ) return null;
    for (let i = 0; i < c.occ.seats.length; i++) {
      const st = c.occ.seats[i];
      if (st.ped && (st.frozen || st.hostage)) return st.ped;
    }
    return null;
  };

  /* ---- A ROUND THROUGH THE WINDOW ----------------------------------------
     OWNER: "make it so i can shoot people thru car windows." The shot
     resolver (fpsmode.js) used to stop every round at the car's bounding box,
     so the glass you can see a driver through was a steel plate. A car is
     panels BELOW the beltline and glass ABOVE it; these two queries answer
     which one a round meets and who is sitting behind it, in the frame the
     cabin and the seats were built in (the body, so a car on a slope or
     rocking on its springs is tested where it is drawn).

     carGlassRay: does the ray come in through the greenhouse's side/end glass
     with nothing but air between the car's skin and the pane (the line is
     straight, so "above the belt where it enters the box and above the belt
     where it reaches the glass" is "above the belt the whole way")? Answers
     { tIn, tOut, through } in the caller's world metres: `through` = it left
     by the far glass too (and flies on); otherwise it ends in the seats, the
     floor or the roof. The roof and everything under the belt are metal and
     answer null: the panel takes it, as before. */
  const _gInv = new THREE.Matrix4(), _gO = new THREE.Vector3(), _gD = new THREE.Vector3();
  const _gA = new THREE.Vector3(), _gRay = new THREE.Raycaster(), _gNm = new THREE.Matrix3(), _gN = new THREE.Vector3();
  const _gMeshes = [];
  function carFrameLocal(c, ox, oy, oz, dx, dy, dz) {
    const grp = c.group;
    const frame = (grp.userData && grp.userData.carVisual) || grp;
    frame.updateWorldMatrix(true, false);
    _gInv.copy(frame.matrixWorld).invert();
    _gO.set(ox, oy, oz).applyMatrix4(_gInv);
    // a point one metre on, mapped the same way: the local step per world metre
    // (any scale on the body folds in, so t stays in world metres)
    _gD.set(ox + dx, oy + dy, oz + dz).applyMatrix4(_gInv).sub(_gO);
  }
  // Map a greenhouse surface hit in carVisual-local space to its exact pane ID
  // (windshield, rear, door_FL/FR/RL/RR, quarterL/R, roof) using the car's own door spans.
  function paneIdAtLocal(c, axis, lx, ly, lz, zMid) {
    if (axis === 1) return "roof";
    if (axis === 2) return lz >= zMid ? "windshield" : "rear";
    const side = lx >= 0 ? 1 : -1;
    const doors = CBZ.carDoors ? CBZ.carDoors(c) : null;
    if (doors && doors.length) {
      let bestD = null, bestDist = 0.25;
      for (let i = 0; i < doors.length; i++) {
        const d = doors[i];
        if (d.side !== side) continue;
        if (lz >= d.z0 - 0.04 && lz <= d.z1 + 0.04) return "door_" + d.id;
        const dc = Math.min(Math.abs(lz - d.z0), Math.abs(lz - d.z1));
        if (dc < bestDist) { bestDist = dc; bestD = d; }
      }
      if (bestD && lz > zMid - 0.5) return "door_" + bestD.id;
      return side > 0 ? "quarterL" : "quarterR";
    }
    return side > 0 ? (lz >= zMid ? "door_FL" : "door_RL") : (lz >= zMid ? "door_FR" : "door_RR");
  }
  function gatherCarGlassMeshes(c, out) {
    out.length = 0;
    const grp = c && c.group;
    if (!grp) return out;
    const vis = (grp.userData && grp.userData.carVisual) || grp;
    vis.traverse(function (o) {
      if (!o || !o.isMesh || !o.visible || !o.geometry) return;
      if (o.userData && (o.userData._cbzCarGlassTeeth || o.userData._cbzBroken || o.userData.goreDecal || o.userData.decal)) return;
      if (o.name === "cabin_screens" || o.name === "cabin_room" || o.name === "cabin_lite") return;
      const m = o.material;
      if (!m || Array.isArray(m) || m._lampGlass) return;
      if ((o.userData && o.userData.carGlass) || m.transmission > 0 || (m.transparent && m.opacity < 0.92 && !m._bodyPaint && !m._playerCarOwned)) {
        out.push(o);
      }
    });
    return out;
  }
  CBZ.carGlassRay = function (c, ox, oy, oz, dx, dy, dz, tEntry) {
    if (!c || !c.group || c.dead || c.bulletproof || c.armoredTruck) return null;
    const ci = cabinFrame(c); if (!ci) return null;
    const dims = (c.group.userData && c.group.userData.vehicleDims) || c.dims || {};
    const L = dims.length || 4.4;
    const belt = ci.beltY != null ? ci.beltY : ci.baseY;
    const roof = ci.roofY != null ? ci.roofY : ci.baseY + ci.peakY;
    const zR = ci.zRear != null ? ci.zRear : ci.cx - L * 0.21;
    const zF = ci.zFront != null ? ci.zFront : ci.cx + L * 0.21;
    const hw = (ci.w || 1.8) * 0.5;
    if (!(roof > belt + 0.1) || !(zF > zR)) return null;
    carFrameLocal(c, ox, oy, oz, dx, dy, dz);
    const lo = [_gO.x, _gO.y, _gO.z], ld = [_gD.x, _gD.y, _gD.z];
    // Slightly generous Z slack to catch raked windshield cowl / fastback backlight
    const mn = [-hw - 0.06, belt, zR - 0.28], mx = [hw + 0.06, roof + 0.04, zF + 0.32];
    let t0 = -Infinity, t1 = Infinity, a0 = -1, a1 = -1;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(ld[k]) < 1e-9) { if (lo[k] < mn[k] || lo[k] > mx[k]) return null; continue; }
      let ta = (mn[k] - lo[k]) / ld[k], tb = (mx[k] - lo[k]) / ld[k];
      if (ta > tb) { const s = ta; ta = tb; tb = s; }
      if (ta > t0) { t0 = ta; a0 = k; }
      if (tb < t1) { t1 = tb; a1 = k; }
    }
    if (t0 > t1 || t0 <= 0 || a0 === 1) return null;     // missed, started inside, or the roof/floor
    const te = Math.max(0, Math.min(tEntry == null ? t0 : tEntry, t0));
    if (lo[1] + ld[1] * te < belt - 0.04) return null;     // came through the door skin / hood first
    const zMid = (zR + zF) * 0.5;
    let tIn = t0, tOut = t1;
    let paneIn = paneIdAtLocal(c, a0, lo[0] + ld[0] * t0, lo[1] + ld[1] * t0, lo[2] + ld[2] * t0, zMid);
    let paneOut = a1 !== 1 ? paneIdAtLocal(c, a1, lo[0] + ld[0] * t1, lo[1] + ld[1] * t1, lo[2] + ld[2] * t1, zMid) : null;
    let nIn = null, nOut = null;

    // For cars within 75 m, refine entry/exit against the ACTUAL drawn glass meshes
    // (gives exact raked windshield surface point, slanted normal, and exact pane ID!).
    if (t0 < 75 && !c._proxy && c.group.visible) {
      gatherCarGlassMeshes(c, _gMeshes);
      if (_gMeshes.length) {
        c.group.updateWorldMatrix(true, true);
        _gRay.ray.origin.set(ox, oy, oz);
        _gRay.ray.direction.set(dx, dy, dz).normalize();
        _gRay.near = Math.max(0, t0 - 0.5);
        _gRay.far = t1 + 0.5;
        let firstH = null, lastH = null;
        for (let i = 0; i < _gMeshes.length; i++) {
          let its;
          try { its = _gRay.intersectObject(_gMeshes[i], false); } catch (e) { continue; }
          for (let j = 0; j < its.length; j++) {
            const h = its[j];
            if (!h.face) continue;
            if (!firstH || h.distance < firstH.distance) firstH = h;
            if (!lastH || h.distance > lastH.distance) lastH = h;
          }
        }
        const readHit = (h) => {
          _gNm.getNormalMatrix(h.object.matrixWorld);
          _gN.copy(h.face.normal).applyMatrix3(_gNm).normalize();
          const pid = (h.object.userData && h.object.userData.carPaneId) || null;
          // Local hit point to classify when body glass is still un-split
          _gA.copy(h.point).applyMatrix4(_gInv);
          const lN = _gN.clone().transformDirection(_gInv);
          const ax = Math.abs(lN.z) >= Math.abs(lN.x) * 0.78 ? 2 : 0;
          return {
            t: h.distance,
            pane: pid || paneIdAtLocal(c, ax, _gA.x, _gA.y, _gA.z, zMid),
            n: { x: _gN.x, y: _gN.y, z: _gN.z },
          };
        };
        if (firstH) {
          const r0 = readHit(firstH);
          // Only adopt firstH as entry if it's on the near half (not the far pane when entry is already broken!)
          if (r0.t <= (t0 + t1) * 0.52) {
            tIn = r0.t; paneIn = r0.pane;
            nIn = r0.n;
            if (nIn.x * dx + nIn.y * dy + nIn.z * dz > 0) { nIn.x = -nIn.x; nIn.y = -nIn.y; nIn.z = -nIn.z; }
          }
        }
        if (lastH && (!firstH || lastH.distance > firstH.distance + 0.12)) {
          const r1 = readHit(lastH);
          if (r1.t >= (t0 + t1) * 0.48) {
            tOut = r1.t; paneOut = r1.pane;
            nOut = r1.n;
            if (nOut.x * dx + nOut.y * dy + nOut.z * dz < 0) { nOut.x = -nOut.x; nOut.y = -nOut.y; nOut.z = -nOut.z; }
          }
        }
        _gMeshes.length = 0;
      }
    }
    const CG = CBZ.carGlass, lowered = driverWindows.get(c);
    // With no near triangle the cabin bounds normally stand in for a pane.
    // A lowered window leaves a real gap, including during a partial stroke.
    const opening = lowered?.t > 0 ? lowered.mesh.userData.carPaneId : "";
    return {
      tIn, tOut, through: a1 !== 1,
      paneIn, paneOut,
      nIn, nOut,
      brokenIn: (opening === paneIn && (!nIn || lowered.t === 1)) || !!(CG && CG.isBroken && CG.isBroken(c, paneIn)),
      brokenOut: (opening === paneOut && (!nOut || lowered.t === 1)) || !!(CG && CG.isBroken && paneOut && CG.isBroken(c, paneOut)),
    };
  };
  // Short-range melee ray against nearby cars' glass (punching / batting a car window)
  CBZ.carGlassMeleeRay = function (ox, oy, oz, dx, dy, dz, maxDist) {
    const nl = Math.hypot(dx, dy, dz) || 1; dx /= nl; dy /= nl; dz /= nl;
    const lim = maxDist || 2.8;
    const cars = CBZ.cityCars || [];
    let best = null, bestT = lim;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c.dead || !c.pos || !c.group) continue;
      if (Math.hypot(c.pos.x - ox, c.pos.z - oz) > lim + 5.5) continue;
      const gp = CBZ.carGlassRay(c, ox, oy, oz, dx, dy, dz, 0);
      if (!gp || gp.tIn > bestT || gp.brokenIn) continue;
      bestT = gp.tIn;
      best = {
        car: c, t: gp.tIn, pane: gp.paneIn,
        point: { x: ox + dx * gp.tIn, y: oy + dy * gp.tIn, z: oz + dz * gp.tIn },
        normal: gp.nIn || { x: -dx, y: -dy, z: -dz },
        dir: { x: dx, y: dy, z: dz },
      };
    }
    return best;
  };
  /* carDoorRay: the same question below the glass. Does this ray go in through the SIDE
     of the cabin, the sheet of a door (not the nose, the tail, the roof or the floor)?
     { tIn, tOut }: where it is through the skin, and where it leaves the cabin again.
     Armour is not sheet. Whether a round gets through is its caliber's (fpsmode.js). */
  CBZ.carDoorRay = function (c, ox, oy, oz, dx, dy, dz) {
    if (!c || !c.group || c.dead || c.bulletproof || c.armoredTruck) return null;
    const ci = cabinFrame(c); if (!ci) return null;
    const L = vehicleDims(c).length || 4.4, belt = ci.beltY != null ? ci.beltY : ci.baseY;
    const roof = ci.roofY != null ? ci.roofY : ci.baseY + ci.peakY, floor = ci.floorY != null ? ci.floorY : belt - 0.6;
    const zR = ci.zRear != null ? ci.zRear : ci.cx - L * 0.21, zF = ci.zFront != null ? ci.zFront : ci.cx + L * 0.21, hw = (ci.w || 1.8) * 0.5 + 0.06;
    carFrameLocal(c, ox, oy, oz, dx, dy, dz);
    if (Math.abs(_gD.x) < 1e-6) return null;
    const s = _gO.x > 0 ? 1 : -1, tIn = (s * hw - _gO.x) / _gD.x; if (!(tIn > 0) || _gD.x * s > 0) return null;
    const y = _gO.y + _gD.y * tIn, z = _gO.z + _gD.z * tIn;
    if (y < floor || y > belt + 0.06 || z < zR || z > zF) return null;
    let tOut = (-s * hw - _gO.x) / _gD.x;
    if (_gD.y > 1e-6) tOut = Math.min(tOut, (roof - _gO.y) / _gD.y); else if (_gD.y < -1e-6) tOut = Math.min(tOut, (floor - 0.1 - _gO.y) / _gD.y);
    return tOut > tIn ? { tIn, tOut } : null;
  };
  /* carSeatRay: the nearest seated body (the merged blob seats, which are
     what a car past the rig ring shows) the ray crosses between t0 and t1.
     A promoted seat is a real rig and the shot resolver already tests it
     like anyone; this covers the people who are still one cheap mesh.
     Answers { seat, t, head } or null; nothing is changed by asking. */
  CBZ.carSeatRay = function (c, ox, oy, oz, dx, dy, dz, t0, t1) {
    if (!c || !c.occ || !occWanted(c)) return null;
    let best = null, bestT = t1, bestHead = false;
    const seats = c.occ.seats;
    for (let i = 0; i < seats.length; i++) {
      const st = seats[i], m = st.blob;
      if (st.ped && !(st.ped._spawnHidden && !st.ped.dead) || st.gone || !m || !m.visible) continue;      // (still being dressed: the painted one is what you see and hit)
      m.updateWorldMatrix(true, false);
      const sc = m.scale.x || 1;
      // occGeo: head box centred (0, 0.84, -0.03), torso (0, 0.44, -0.05), lap (0, 0.1, 0.12)
      const parts = [[0.84, -0.03, 0.13, true], [0.44, -0.05, 0.25, false], [0.1, 0.12, 0.22, false]];
      for (let k = 0; k < parts.length; k++) {
        const P = parts[k];
        _gA.set(0, P[0], P[1]).applyMatrix4(m.matrixWorld);
        const r = P[2] * sc;
        const px = _gA.x - ox, py = _gA.y - oy, pz = _gA.z - oz;
        const tc = px * dx + py * dy + pz * dz;
        const d2 = px * px + py * py + pz * pz - tc * tc;
        if (d2 > r * r) continue;
        const t = tc - Math.sqrt(r * r - d2);
        if (t < t0 - 0.05 || t >= bestT) continue;
        best = st; bestT = Math.max(t0, t); bestHead = P[3];
      }
    }
    return best ? { seat: best, t: bestT, head: bestHead } : null;
  };
  /* THE PERSON IN THAT SEAT, NOW. A round is about to land on a blob: it
     becomes the real body the jack would have made (claimed or spawned, the
     seat's own armed fact applied) so the bullet lands on somebody who can
     bleed, die at the wheel and be pulled out. A service car (cruiser, SWAT,
     ambulance) owns its own people and never drafts a civilian into a
     uniform; its driver seat answers with the car's real driver if it has
     one. Returns the actor, or null when nobody real sits there. */
  CBZ.carSeatTake = function (c, st) {
    if (!c || !c.occ || !st) return null;
    if (st.ped) { if (st.ped.dead) return null; if (st.ped._spawnHidden) CBZ.carKeepSeat(st.ped); return st.ped; }
    if (st.gone || remoteCabin(c)) return null;
    { const p = SEATS().bodyIn(c, st.slot); if (p) return p.dead ? null : p; }
    if (occPromoteSeat(c, st)) {
      if (!c._occRigged) { c._occRigged = true; occRigCars++; }
      return st.ped || null;
    }
    // Patrol cruiser crew shot through the windshield/window: promote that exact
    // seat into a real police officer rig seated in the cruiser so bullets wound
    // or kill them right at the wheel!
    if (occServiceRole(c) === "police" && CBZ.cityPoliceSeatPromote) {
      try {
        const cop = CBZ.cityPoliceSeatPromote(c, st);
        if (cop) {
          if (!c._occRigged) { c._occRigged = true; occRigCars++; }
          return cop;
        }
      } catch (e) {}
    }
    if (st.slot === "driver" && c.npcDriver && !c.npcDriver.dead) return c.npcDriver;
    return serviceMan(c, st);
  };
  /* AN AMBULANCE'S DRIVER, A SOLDIER AT HIS LORRY'S WHEEL: no stranger off the street in a borrowed coat, somebody of that service, in
     its clothes (city/occupy.js posts him as it posts everybody at work). */
  const SERVICE = { ambulance: { job: "paramedic", armed: false }, fire: { job: "firefighter", armed: false }, armored: { job: "security guard", archetype: "security", kind: "security" } };
  function serviceMan(c, st) {
    const role = occServiceRole(c), K = SERVICE[role] || (role === "crew" ? c._military ? { job: "soldier", archetype: "soldier", kind: "military" } : { job: "driver" } : null), S = SEATS() && SEATS().seat(c, st.slot);
    if (!K || !S || !CBZ.cityPostNpc) return null; const look = occLook(c, st); let p = null;
    try { p = CBZ.cityPostNpc(c.pos.x, c.pos.z, Object.assign({ src: "car:" + role, controlled: true, allowVisibleSpawn: true, gender: look ? look.f ? "f" : "m" : undefined }, K)); } catch (e) { p = null; }
    if (!p) return null; p._spawnHidden = false; p._hidT = 0; if (p._tailorJ && !p._tailorJ.done) p._tailorJ.finish?.();
    if (!CBZ.carOccupancySeat(c, st.slot, p, { spawned: true })) { if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(p); return null; }
    if (!c._occRigged) { c._occRigged = true; occRigCars++; }
    if (st.harm > 0) seatHurt(c, st, null, null);
    return st.ped && !st.ped.dead ? st.ped : null;
  }

  /* ---- THE PUBLIC SEAT API (gangs.js rides on this) ---------------------- */
  // is anybody actually in this car right now?
  CBZ.carOccupantCount = function (c) { return c && SEATS() ? SEATS().aboard(c) : 0; };
  CBZ.carOccupied = function (c) { return CBZ.carOccupantCount(c) > 0; };
  // EMPTY THIS CAR OUT (gangs.js taking one over): every blob unparented,
  // every promoted rig handed back. The geometry is a shared per-variant cache
  // — unparent it, never dispose it.
  CBZ.carOccupancyClear = function (c) {
    if (!c) return;
    if (c._deferred) c._left = "all";
    if (c.occ) {
      for (let i = 0; i < c.occ.seats.length; i++) {
        const st = c.occ.seats[i];
        if (c.seatOcc?.[st.slot]?.ambient === st) SEATS()?.release(c, st.slot);
        if (st.ped && st.ped.dead && !st.ped.culled && !st.ped.collected && c.group && c.group.parent) occDragCorpse(c, st);      // (whoever empties it pulls him out of it)
        if (st.ped) {
          const p = st.ped;
          if (c._occOwnsDriver && c.npcDriver === p) c.npcDriver = null;
          try {
            if (st.spawned && CBZ.npcLife && CBZ.npcLife.destroyCity) CBZ.npcLife.destroyCity(p);
            else if (CBZ.npcLife && CBZ.npcLife.release) {
              CBZ.npcLife.release(p, { state: "walk" });
              // (nobody sees it: he is back where he came from, not on foot in the lane)
              if (p.pos && CBZ.npcTransitionSafe && CBZ.npcTransitionSafe(p.pos.x, p.pos.z, { minDistance: 24, maxDistance: 1e9, occlusion: true })) occHome(p);
            }
          } catch (e) {}
          p.inCar = null; p.controlled = false; p._occCar = null; p._occSeat = null;
          st.ped = null;
        }
        if (st.blob && st.blob.parent) st.blob.parent.remove(st.blob);
        st.blob = null; st.gone = true;
      }
      c.occ.seats.length = 0; c.occ.rigs = 0;
    }
    if (c._occRigged) { c._occRigged = false; occRigCars = Math.max(0, occRigCars - 1); }
    const keys = ["_occDriver", "_occPass"];
    for (let i = 0; i < keys.length; i++) {
      const m = c[keys[i]];
      if (m && m.parent) m.parent.remove(m);
      c[keys[i]] = null;
    }
    c._occOwnsDriver = false;
  };
  // seat a body the CALLER owns (a gang crew) into a named slot, so a drive-by
  // car answers "who is in it" through the same record every other car uses.
  const blankOcc = (c) => c.occ || (c.occ = { hx: c.pos.x, hz: c.pos.z, hour: occHour(), district: "core", seats: [], rigs: 0, jacked: false });
  const blankSeat = (S, armed) => ({ slot: S.id, side: S.side, row: S.row, h: 0, variant: 0, blob: null, ped: null, spawned: false, react: null, armed: armed });
  /* WHOEVER SITS IN IT HAS THE SEAT'S RECORD, and the same hands take him out of it. Hung on the cabin by a script (a cab's driver, a convoy's, a commuter's) he had
     none, and dead he was nobody's. He is not moved: only written down. -> the seat, or null */
  function writeDown(c, id, p) {
    const S = SEATS() && SEATS().seat(c, id); if (!S || !p) return null; blankOcc(c); let st = SEATS().record(c, id);
    if (st && st.ped) return st.ped === p ? st : null; if (!st) c.occ.seats.push(st = blankSeat(S, !!p.armed));
    st.ped = p; st.gone = false; st.spawned = false; st.react = null; if (st.blob) st.blob.visible = false; p._occCar = c; p._occSeat = st; c.occ.rigs++; if (!c._occRigged) { c._occRigged = true; occRigCars++; } return st;
  }
  CBZ.carOccupancySeat = function (c, slotName, ped, opts) {
    if (!c || !ped) return false;
    blankOcc(c);
    if (!c._occFrame) return false;                    // no cabin (bike/boat) — caller keeps its own
    const S = seatFor(c, slotName); if (!S) return false;
    let st = SEATS().record(c, S.id);
    if (st?.ped) return st.ped === ped;
    if (S.isDriver && c.npcDriver && c.npcDriver !== ped && !c.npcDriver.dead) return false;
    const fresh = !st;
    if (!st) st = blankSeat(S, !!(opts && opts.armed));
    const old = SEATS().occupant(c, S.id);
    if (!SEATS().claim(c, S.id, { kind: "npc", ref: ped, ambient: st })) return false;
    if (!occSeatPed(c, st, ped, opts)) {
      SEATS().release(c, S.id);
      if (old) SEATS().claim(c, S.id, old);
      return false;
    }
    if (fresh) c.occ.seats.push(st);
    st.gone = false; st.armed = opts && opts.armed != null ? !!opts.armed : st.armed;
    return true;
  };
  // { parent, anchor } for a named slot of THIS body (nearest real seat if
  // the body has no such slot) — null for a car with no cabin (bike, boat)
  CBZ.carSeatPlacement = function (c, slotName) {
    if (!c) return null;
    return seatPlacement(c, seatFor(c, slotName || "driver"));
  };
  // a named slot on THIS body: the seat itself, else the nearest thing to it
  // (a "rearR" asked of a two-seater is the passenger seat)
  function seatFor(c, id) {
    const S = SEATS(); if (!S) return null;
    const m = S.of(c); if (!m) return null;
    if (m.byId[id]) return m.byId[id];
    const want = /L$/.test(id) ? 1 : /R$/.test(id) ? -1 : 0;
    for (let i = m.seats.length - 1; i >= 0; i--) if (!m.seats[i].isDriver && m.seats[i].side === want) return m.seats[i];
    return m.seats[m.seats.length - 1];
  }
  // THE CAR MOVED HOUSE. traffic.js teleports a far idle car onto a fresh road;
  // it is a different car in a different place now, so its crew is re-decided
  // from the NEW point rather than riding along as a stale fact.
  CBZ.carOccupancyReseat = function (c) {
    if (c) { c._left = null; if (!c.occ) c._crewAt = null; }
    if (!c || !occOn() || !c.occ || !c._occFrame) return false;
    if (c._occRigged || SEATS().bodies(c, () => true)) return false;    // real bodies aboard: never
    CBZ.carOccupancyClear(c);
    addOccupants(c);
    return true;
  };
  CBZ.carOccupancyJack = occJack;
  // everybody who is painted in it becomes a person, now: a scene that needs them (frontier/coach.js). -> the living ones, driver first
  // (with a seat's name: only whoever sits there)
  CBZ.carOccupantsReal = function (c, slot) {
    if (!c || !c.occ) return [];
    if (slot) { const s = c.occ.seats.find(function (q) { return q.slot === slot && (q.ped || SEATS().there(c, q)); }); if (s && !s.ped && occPromoteSeat(c, s) && !c._occRigged) { c._occRigged = true; occRigCars++; } return s && s.ped && !s.ped.dead ? [s.ped] : []; }
    occPromote(c, true); return c.occ.seats.filter(function (s) { return s.ped && !s.ped.dead && !s.gone; }).map(function (s) { return s.ped; });
  };
  // THIS PERSON GETS OUT (a driver whose errand is done: city/assistant.js):
  // through their own door, on the shared car beats when the camera is near.
  CBZ.carOccupantStepOut = function (c, ped, opts) {
    if (!c || !c.occ || !ped) return null;
    for (let i = 0; i < c.occ.seats.length; i++) {
      const st = c.occ.seats[i];
      if (st.ped === ped) return occStepOut(c, st, opts || {});
    }
    return null;
  };

  // ---- how battered it is (car.crumple, 0..1: prices, police, missions read
  //      it). The metal of a real body is folded by crashdeform.js; only a box
  //      rig, which has no body of its own to fold, is squashed here. ----
  function crumpleCar(car, sev, impact) {
    car.crumple = Math.min(1, (car.crumple || 0) + sev);
    if (car._cside == null) car._cside = rng() < 0.5 ? -1 : 1;
    const c = car.crumple, grp = car.group, ud = grp.userData;
    if (CBZ.cityCarImpact && ud && ud.carVisual) return;
    grp.scale.set(1 - c * 0.14, 1 - c * 0.32, 1 - c * 0.12);
    const base = ud && ud.crashBase ? ud.crashBase : { bodyY: 0.78, bodyZ: 0, cabinY: 1.45, cabinZ: 0 };
    let front = 0, rear = 0, side = 0;
    if (impact) {
      const fx = Math.sin(car.heading || 0), fz = Math.cos(car.heading || 0);
      const sx = Math.cos(car.heading || 0), sz = -Math.sin(car.heading || 0);
      const f = impact.x * fx + impact.z * fz, s = impact.x * sx + impact.z * sz;
      if (Math.abs(f) >= Math.abs(s)) { if (f > 0) front = c; else rear = c; }
      else side = c * Math.sign(s || car._cside);
    } else side = c * car._cside;
    // Deformation stays CLAMPED to panel contact (USER-FILMED BUG: the old
    // bigger offsets tore the deformable hull/cabin away from the merged
    // STATIC panels — grille/bumpers/glass floated free with see-through
    // holes between them). These maxima keep every neighbour overlapping the
    // hull at full crumple, so a wreck reads caved-in, never hollowed-out.
    if (ud && ud.body) {
      ud.body.rotation.z = (side || c * car._cside) * 0.18;
      ud.body.position.y = base.bodyY - c * 0.14;
      ud.body.position.z = base.bodyZ + (rear - front) * 0.08;
      ud.body.scale.x = 1 - Math.abs(side) * 0.1;
      ud.body.scale.z = 1 - (front + rear) * 0.12;
    }
    if (ud && ud.cabin) {
      ud.cabin.rotation.x = -front * 0.22 + rear * 0.12;
      ud.cabin.rotation.z = (side || c * car._cside) * 0.12;
      ud.cabin.position.y = base.cabinY - c * 0.26;
      ud.cabin.position.z = base.cabinZ + (rear - front) * 0.08;
    }
  }
  // (ebs, a, b: city/crashburst.js throws what these two were made of; without it the old points)
  const _bh = {}, _bva = { x: 0, z: 0 }, _bvb = { x: 0, z: 0 };
  function crashBurst(x, z, speed, hard, catastrophic, dir, ebs, a, b, wide) {
    const B = CBZ.crashBurst; if (CBZ.cityCrashFX) CBZ.cityCrashFX(x, z, { speed, hard, catastrophic, dir, bare: !!B });
    if (!B) return;
    _bva.x = a ? a.vx || 0 : 0; _bva.z = a ? a.vz || 0 : 0; _bvb.x = b ? b.vx || 0 : _bva.x * 0.3; _bvb.z = b ? b.vz || 0 : _bva.z * 0.3;
    _bh.x = x; _bh.z = z; _bh.y = null; _bh.ebs = ebs == null ? speed * 0.3 : ebs; _bh.nx = dir ? dir.x || 0 : 0; _bh.nz = dir ? dir.z || 0 : 1; if (!_bh.nx && !_bh.nz) _bh.nz = 1; _bh.a = a; _bh.b = b; _bh.va = _bva; _bh.vb = _bvb; _bh.wide = wide || 1.5;
    if (a && a.group) _bh.y = a.group.position.y - (a._crash && a._crash.a ? a._crash.y : 0);
    B.hit(_bh);
  }

  // ============================================================
  //  MULTI-STAGE VEHICLE DAMAGE  —  intact → dented → SMOKING → FIRE → EXPLODE
  //  Engine HP (100 → 0) is the master health. Crashes, gunfire and ramming
  //  chip it. Thresholds (per the GTA wisp→flame→fireball model):
  //    < 45  : SMOKING  (engine wisps, light grey)
  //    <= 15 : ON FIRE  (orange flames, ticking burn HP + driver damage)
  //    <= 0  : EXPLODE  (cityExplosion fireball, car removed)
  //  Visuals are a tiny pooled-sprite emitter LOCAL to this module (crashfx's
  //  puff pool is private), so it stays cheap: only burning/smoking cars emit,
  //  capped, distance-culled, and reusing one shared radial texture.
  // ============================================================
  const SMOKE_AT = 45, FIRE_AT = 15;

  /* ============================================================
     CARS BLOW UP REALISTICALLY  (CBZ.CONFIG.CAR_COOKOFF_V2, default ON)

     OWNER: "make cars blow up realistically."

     What was wrong was not the fireball, it was the SEQUENCE, and it was four
     separate faults that all pulled the same way — toward "a car is a health
     bar that deletes itself":

       (1) `damageEngine(car, amount, fromGun)` took a BOOLEAN, and
           CBZ.cityDamageCar hardcoded `true` into it. So every source that was
           not a crash — a rifle round, an RPG, a nuke's shock front, a molotov
           — arrived as "gunfire", and gunfire's rule was `engineHp <= 0 =>
           explodeCar(car)` IN THE SAME FRAME. The crash path, meanwhile, ran a
           genuinely good arc (dented -> smoking -> a rolled chance of fire -> a
           long fuse -> half of them merely burn out). One of the two paths was
           realistic and the other was a switch, and the realistic one was
           unreachable from anything that shoots.
       (2) Because the pop was same-frame, a blast could never CASCADE: the
           first car to reach 0 HP deleted itself instantly, and its own
           detonation therefore happened inside the frame that killed it. A
           parking lot could not roll.
       (3) explodeCar disposed the mesh on the spot. Aircraft leave hulks; cars
           left nothing — the most destructive thing you can do to a street
           erased its own evidence.
       (4) Nobody ever got out. bailout.js is aircraft-only, and a burning car
           held its driver until it detonated with them in it.

     The flag changes the SOURCE OF TRUTH, not the numbers: `damageEngine`'s
     third argument becomes a MODE, and cityDamageCar passes the truth it was
     already being handed in `opts`. Each mode gets the arc its physics
     deserves, and every one of them ends in a FUSE — a readable beat between
     the hit and the fireball — because that beat is the whole difference
     between an explosion and a deletion:

       "gun"     a round finds the fuel line: instant FIRE, 2-5 s cook-off
                 (igniteCar's own weapon-fire fuse, untouched)
       "blast"   overpressure: ignition + a 0.4-1.6 s PER-CAR JITTERED fuse.
                 The jitter is the point — identical fuses would make a car
                 park detonate as one chord instead of a roll.
       "direct"  a heavy warhead's impact point ON the hull: a 0.2-0.4 s
                 fuel-flash. Effectively instant, but never same-frame, so the
                 eye always gets the flash before the fireball.
       "fire"    an already-burning car finishing itself.
       false     a CRASH. Byte-identical to before; this path was already right.

     Flag OFF => `damageEngine(car, amount, true)` exactly as before, no husk,
     no bail-out. One line back.
     ============================================================ */
  if (CBZ.CONFIG && CBZ.CONFIG.CAR_COOKOFF_V2 == null) CBZ.CONFIG.CAR_COOKOFF_V2 = true;
  function COOKOFF() { return !CBZ.CONFIG || CBZ.CONFIG.CAR_COOKOFF_V2 !== false; }

  // shared soft radial texture for all car smoke/flame sprites
  let _vfxTex = null;
  function vfxTex() {
    if (_vfxTex) return _vfxTex;
    const cv = document.createElement("canvas"); cv.width = cv.height = 48;
    const ctx = cv.getContext("2d"), r = 24, gr = ctx.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.4, "rgba(255,255,255,0.5)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 48, 48);
    _vfxTex = new THREE.Texture(cv); _vfxTex.needsUpdate = true; return _vfxTex;
  }
  const _vparts = [], _vpool = [];
  function getVPart(type) {
    let p = _vpool.pop();
    if (!p) {
      const m = new THREE.SpriteMaterial({ map: vfxTex(), depthWrite: false, transparent: true, opacity: 0 });
      p = new THREE.Sprite(m); p.renderOrder = 9; CBZ.scene.add(p);
    }
    // Use crashfx's turbulent fbm flame/smoke textures when available so car hood
    // fires look like real licking orange flames instead of glowing white radial orbs
    const assets = CBZ.cityBlastPuffAssets ? CBZ.cityBlastPuffAssets() : null;
    if (type === "fire" && assets && assets.fireTex && assets.fireTex.length) {
      p.material.map = assets.fireTex[(Math.random() * assets.fireTex.length) | 0];
    } else if (type !== "fire" && assets && assets.smokeB && assets.smokeB.length) {
      p.material.map = assets.smokeB[(Math.random() * assets.smokeB.length) | 0];
    } else {
      p.material.map = vfxTex();
    }
    p.material.blending = THREE.NormalBlending;
    p.visible = true; return p;
  }
  // emit one smoke / flame / tyre puff. type: "smoke" | "fire" | "tire"
  function spawnVPart(x, y, z, type) {
    const fire = type === "fire", GP = CBZ.gpuParticles;
    // (a burning motor has the flames every other fire has, systems/gpufx.js: tongues out of the gaps of the hood, soot off their tips)
    if (type !== "tire" && GP && (GP.on || GP.gl)) {
      if (fire) { for (let i = 0; i < 2; i++) { const h = 0.45 + Math.random() * 0.55; GP.emit("fire", { x: x + (Math.random() - 0.5) * 0.35, y: y + h * 0.1, z: z + (Math.random() - 0.5) * 0.35, vy: 0.5 + h, vr: 0.25, buoy: 1.4 + h, drag: 1.6, life: 0.34 + h * 0.26, size: h * 0.42, grow: h * 0.5, temp: 0.85 }); } }
      else GP.emit("smoke", { x: x, y: y + 0.1, z: z, vy: 0.9, vr: 0.3, life: 2.4 + Math.random(), size: 0.32, grow: 2.1, tone: 0.72, op: 0.36, buoy: 1.9, drag: 0.8 });
      return;
    }
    if (_vparts.length > 140) return;             // hard cap — never flood the GPU
    const p = getVPart(type);
    p.position.set(x, y, z);
    const base = type === "tire" ? 0.5 : (fire ? 0.45 : 0.85);
    p.scale.set(base, base, 1); p.material.opacity = 0;
    p.material.rotation = Math.random() * 6.28;
    _vparts.push({
      s: p, age: 0,
      life: type === "tire" ? 0.5 + Math.random() * 0.3 : (fire ? 0.38 + Math.random() * 0.26 : 1.15 + Math.random() * 0.7),
      base, pop: type === "tire" ? 1.4 : (fire ? 1.35 + Math.random() * 0.65 : 2.6 + Math.random() * 1.4),
      vy: type === "tire" ? 0.2 : (fire ? 2.4 + Math.random() * 1.4 : 1.5 + Math.random() * 0.8),
      vx: (Math.random() - 0.5) * (fire ? 0.45 : 0.9), vz: (Math.random() - 0.5) * (fire ? 0.45 : 0.9),
      type, maxOp: type === "tire" ? 0.38 : (fire ? 0.82 : 0.48),
    });
  }
  function emitTireSmoke(car, side) {
    const a = car.heading, hx = Math.sin(a), hz = Math.cos(a), sx = Math.cos(a), sz = -Math.sin(a);
    if (softUnder(car)) return;                              // (sand and snow do not burn rubber: throwUp)
    if (side == null) side = Math.random() < 0.5 ? 1 : -1;   // a slide boils BOTH rears (caller passes ±1)
    spawnVPart(car.pos.x - hx * 1.3 + sx * side * 0.95, (car.pos.y || 0) + 0.3, car.pos.z - hz * 1.3 + sz * side * 0.95, "tire");
  }

  /* WHAT THE WHEELS LEAVE (systems/ground_marks.js draws it, all of it in one draw).
     On a street a tyre writes only when it slips: rubber. On sand, snow and dirt it always
     writes, a rut under every wheel that rolls; the front pair is asked too when it runs beside
     the back one (steering, sliding). A wheel dragged sideways ploughs: its rut is as wide as the
     tyre is long, and the bank is on the side it goes to. A wheel has a pen of its own, taken
     when it first writes. */
  function wheelLine(c, i, kind, lx, lz, travel, w, amt, who) {
    const M = CBZ.marks, T = c._pens || (c._pens = [-1, -1, -1, -1]), s = Math.sin(c.heading), k = Math.cos(c.heading), slide = Math.sin(travel - c.heading);
    if (T[i] < 0 && (T[i] = M.slot(who)) < 0) return;
    const soft = kind === "tyre", R = c._rutK || (c._rutK = [0, 0, 0, 0]), wide = kind === "rubber" ? w * (1 + 0.6 * Math.abs(slide)) : soft ? w + 0.34 * Math.abs(slide) : w;
    if (soft) { R[i] = Math.abs(slide) > (R[i] ? 0.16 : 0.26) || amt > (R[i] ? 1.25 : 1.4) ? 1 : 0; if (R[i]) kind = "rut"; }      // (a tyre that slips wipes its own tread out)
    if (M.line(T[i], kind, c.pos.x + k * lx + s * lz, soft ? NaN : c.pos.y, c.pos.z - s * lx + k * lz, travel, wide, amt, soft ? Math.max(-1, Math.min(1, -1.3 * slide)) : 0, who) == null) T[i] = -1;
  }
  function liftWheels(c) { const T = c._pens; if (T) for (let i = 0; i < 4; i++) if (T[i] >= 0) { CBZ.marks.free(T[i]); T[i] = -1; } }
  const HARD = { asphalt: 1, setts: 1, grass: 1 };
  // sand, snow, dirt under it: what for a name; null on a street
  function softUnder(c) { const G = c._ground, on = G && G.on, k = on && CBZ.ground && CBZ.ground.lying ? CBZ.ground.lying(on) : on; return !k || HARD[k] ? null : k; }
  /* THE SAME UNDER EACH AXLE: a car half on the road has two wheels in the sand. Asked again every metre and a half it goes (his own
     every half metre) or when it has come round. c._axle: [front, back], null on a street. -> is either of them on something soft */
  function axles(c) {
    const p = c.pos, A = c._axle || (c._axle = { x: 1e9, z: 1e9, h: 9, f: null, b: null }), near = c.player ? 0.25 : 2.2, dx = p.x - A.x, dz = p.z - A.z;
    if (dx * dx + dz * dz > near || Math.abs(c.heading - A.h) > 0.35) {
      const R = CBZ.ground, wb = (vehicleDims(c).wheelbase || 2.8) / 2, s = Math.sin(c.heading) * wb, k = Math.cos(c.heading) * wb;
      A.x = p.x; A.z = p.z; A.h = c.heading;
      for (let i = 0; i < 2; i++) { const q = i ? -1 : 1, on = R ? R.lying(R.at(p.x + s * q, p.z + k * q, p.y)) : "asphalt"; A[i ? "b" : "f"] = HARD[on] ? null : on; }
    }
    return !!(A.f || A.b);
  }
  // slip 0..1: how hard the tyres work; vx, vz: where the car goes; steer: the front wheels' angle
  function treads(c, slip, vx, vz, steer, who) {
    if (!CBZ.marks) return; const soft = axles(c), A = c._axle, v = Math.hypot(vx, vz);
    const deck = soft && CBZ.city && CBZ.city.arena && CBZ.city.arena.groundDecalY ? c.pos.y - CBZ.city.arena.groundDecalY(c.pos.x, c.pos.z) : 0;      // (on a bridge over it, in the air)
    const turf = c._ground && c._ground.on === "grass";
    if (!soft && (turf || slip <= 0.25 || v < 0.6 && slip < 0.6) || soft && (v < 0.15 && slip < 0.3 || deck > 0.6)) { if (c._pens) liftWheels(c); return; }
    const d = vehicleDims(c), two = onTwoWheels(c), tw = two ? 0 : (d.width || 1.9) * 0.42, wb = (d.wheelbase || 2.8) / 2, w = two ? 0.12 : Math.max(0.15, Math.min(0.36, (d.width || 1.9) * 0.115));
    const spin = (who === 0 ? c._yawRate : c.spin) || 0, front = Math.abs(steer || 0) > 0.06 || slip > 0.35;
    for (let i = 0; i < 4; i++) {
      if (two && i & 1) continue;
      const loose = i < 2 ? A.f : A.b, still = !loose && (turf || slip <= 0.25);                      // (the pair that is on the road writes rubber or nothing)
      if (i < 2 && !front && A.b || still) { const T = c._pens; if (T && T[i] >= 0) CBZ.marks.lift(T[i]); continue; }
      // each wheel goes its own way when the car turns
      const lz = i < 2 ? wb : -wb, lx = i & 1 ? -tw : tw, ux = vx + spin * (lz * Math.cos(c.heading) - lx * Math.sin(c.heading)), uz = vz - spin * (lz * Math.sin(c.heading) + lx * Math.cos(c.heading));
      wheelLine(c, i, loose ? "tyre" : "rubber", lx, lz, v < 0.15 ? c.heading : Math.atan2(ux, uz), w, loose ? 1 + 0.9 * slip : Math.min(1.3, 0.35 + slip), who);
    }
  }
  /* AND WHAT THEY THROW: sand and snow off a wheel that slips, in the ground's own colour, and a low
     dust behind one that rolls fast. The white smoke is burnt rubber: only a street gives it. */
  const DUST = { sand: 0xe0c79a, dirt: 0x9a8264, snow: 0xeef3f8, packed: 0xe8eef4, ice: 0xe8eef4 };
  const _dust = { x: 0, y: 0, z: 0, n: 1, r: 0.22, rUp: 0.4, vx: 0, vy: 0.5, vz: 0, vr: 0.5, life: 1.3, size: 0.4, grow: 2, color: 0, op: 0.2, drag: 1.4, buoy: 0.12 };
  function throwUp(c, slip, vx, vz, dt) {
    axles(c); const on = c._axle.b; if (!on) return; const v = Math.hypot(vx, vz), wet = CBZ.weather ? +CBZ.weather.wetness || 0 : 0;
    const d = vehicleDims(c), two = onTwoWheels(c), s = Math.sin(c.heading), k = Math.cos(c.heading), wb = (d.wheelbase || 2.8) / 2, tw = two ? 0 : (d.width || 1.9) * 0.42;
    if (slip > 0.22 && (c._thrT = (c._thrT || 0) - dt) <= 0 && CBZ.hoofDirt && CBZ.hoofDirt.fling) {
      c._thrT = 0.05;
      const side = c._thrS = c._thrS === 1 ? -1 : 1, lx = tw * side, x = c.pos.x + k * lx - s * wb, z = c.pos.z - s * lx - k * wb, u = 2 + 5 * slip;
      CBZ.hoofDirt.fling(on, x, c.pos.y + 0.05, z, vx * 0.35 - s * u, 1.4 + 2.6 * slip, vz * 0.35 - k * u, 1.1 + slip, 5 + Math.round(9 * slip), on === "sand" ? 0.8 : 1);
    }
    const p = CBZ.gpuParticles; if (!p || wet > 0.25 && on !== "snow") return;
    const amt = Math.max(slip, Math.min(0.7, (v - 5) / 22) * (on === "packed" ? 0.4 : 1)); if (amt < 0.05 || (c._dstT = (c._dstT || 0) - dt) > 0) return; c._dstT = 0.10 - 0.04 * amt;
    const side = c._dstS = c._dstS === 1 ? -1 : 1, lx = tw * side, o = _dust;
    o.x = c.pos.x + k * lx - s * (wb + 0.35); o.y = c.pos.y + 0.18; o.z = c.pos.z - s * lx - k * (wb + 0.35); o.vx = vx * 0.22; o.vz = vz * 0.22; o.vy = 0.35 + 0.8 * amt;
    o.life = 0.9 + 1.5 * amt; o.size = 0.3 + 0.25 * amt; o.grow = 1.3 + 2.2 * amt; o.op = 0.07 + 0.2 * amt; o.color = DUST[on] || DUST.dirt; p.emit("dust", o);
  }
  /* WHERE IT WENT AFTER THE BLOW is written on the road by the tyres that did not turn or were pushed
     sideways: four lines that cross as it spins, and a scratch where a bare hub or a jammed rim dug in. */
  function slideMarks(c, lock, f, u) {
    if (!CBZ.marks) return; if (c._crash && (c._crash.a || c._crash.b)) { liftWheels(c); return; }
    const G = c._ground, p = c.pos; if (CBZ.ground && (!G || (p.x - G.x) * (p.x - G.x) + (p.z - G.z) * (p.z - G.z) > 2.2)) CBZ.ground.under(c);
    const v = Math.hypot(f, u), any = axles(c), A = c._axle, d = vehicleDims(c), tw = (d.width || 1.9) * 0.42, wb = (d.wheelbase || 2.8) / 2, gone = c._parts ? c._parts.gone : 0, spin = c.spin || 0;
    if (v < 0.3 && Math.abs(spin) < 0.2) { if (c._pens) liftWheels(c); return; }
    for (let i = 0; i < 4; i++) {
      const lx = (i & 1 ? -1 : 1) * tw, lz = (i & 2 ? -1 : 1) * wb, soft = any && (i & 2 ? A.b : A.f), bare = gone >> i & 1, slips = v > 1.2 && ((lock >> i) & 1 || Math.abs(u + spin * lz) > 1.1);
      if (!slips && !soft) { const T = c._pens; if (T && T[i] >= 0) CBZ.marks.lift(T[i]); continue; }
      const a = u + spin * lz, b = f - spin * lx;                                     // (how this wheel goes, to the side and along)
      wheelLine(c, i, soft ? "tyre" : bare ? "scratch" : "rubber", lx, lz, c.heading + Math.atan2(a, b), bare ? 0.09 : 0.2, soft ? 1.3 : 0.9, c.player ? 0 : 2);
    }
  }
  // per-frame: float + fade every live car particle. Cheap; runs only when any exist.
  CBZ.onAlways(9.6, function (dt) {
    if (g.mode !== "city" || !_vparts.length) return;
    for (let i = _vparts.length - 1; i >= 0; i--) {
      const p = _vparts[i]; p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) { p.s.visible = false; _vpool.push(p.s); _vparts.splice(i, 1); continue; }
      const sc = p.base + (p.pop - p.base) * (1 - (1 - t) * (1 - t));
      p.s.scale.set(sc, sc, 1);
      p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
      p.s.material.opacity = (t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88) * p.maxOp;
      const col = p.s.material.color;
      if (p.type === "fire") {
        // vivid orange-amber → deep crimson-ember (never clips to a flat white orb)
        col.setRGB(1.0 - t * 0.22, 0.58 - t * 0.44, 0.14 - t * 0.12);
      } else if (p.type === "tire") col.setRGB(0.82, 0.82, 0.84);   // burnout smoke is WHITE — vaporized rubber, not engine oil
      else col.setRGB(0.11, 0.11, 0.11);  // dark oily hood smoke
    }
  });

  // apply mechanical damage to a car's engine. fromGun/explosion may ignite or
  // pop it instantly at high amounts. CRASHES (fromGun=false) NEVER instant-pop:
  // reaching 0 HP from an impact leaves a DISABLED, SMOKING wreck — a fire (and
  // then an explosion) only develops over time via the burn fuse, mirroring the
  // real world where post-crash fires are rare (~0.2% of all crashes) and build
  // over minutes rather than detonating on contact (a fuel-tank fireball is a
  // Hollywood myth). Gunfire/explosive damage keeps the old instant-pop so those
  // weapons still cook a car off as before.
  // `mode`: false = a CRASH (unchanged, and the one path that was always
  // right); true = the legacy "gunfire" boolean; or one of the CAR_COOKOFF_V2
  // strings "gun" / "blast" / "direct" / "fire" (see the block above SMOKE_AT).
  function damageEngine(car, amount, mode) {
    if (!car || car.dead) return;
    if (car.engineHp == null) car.engineHp = 100;
    const fromGun = !!mode;                       // anything that is not a crash
    if (!fromGun && car._raceCar) amount *= CRASH.raceCrashDamageMul;
    car.engineHp = Math.max(-50, car.engineHp - amount);
    // what hurt it, kept apart: readers that must tell an attack from a
    // scrape (motorcade.js threatCheck) watch this, never the raw HP drop
    if (fromGun) car._shotDmg = (car._shotDmg || 0) + amount;
    if (car.engineHp <= 0 && !car._exploded) {
      if (fromGun) {
        // THE ENGINE IS GONE. What happens next is the mode's business, and it
        // is never the same frame unless the flag is off.
        //   `fuseOnly` matters: the cook-off gate in tickDamageStage explodes a
        //   weapon fire the moment `engineHp <= 0` OR the fuse runs out, and
        //   engineHp is ALREADY <= 0 here — so without it the "fuse" would
        //   expire on the very next tick and we would be back to the pop.
        if (!COOKOFF()) { explodeCar(car); return; }        // legacy: weapon hits pop instantly
        if (mode === "direct") igniteCar(car, false, { fuse: 0.2 + Math.random() * 0.2, fuseOnly: true, burnsOut: false, quiet: true });
        else if (mode === "blast") igniteCar(car, false, { fuse: 0.4 + Math.random() * 1.2, fuseOnly: true, burnsOut: false, quiet: true });
        else igniteCar(car, false, { fuseOnly: true });     // "gun"/"fire": the existing 2.4-4.6 s cook-off
        return;
      }
      // a crash that guts the motor DISABLES it: a smoking wreck
      car._smoking = true;
      return;
    }
    if (fromGun) {
      // Survived, but hurt past the fire line. A DIRECT heavy hit or a blast
      // that leaves the motor running still lights it (the fuel line is the
      // fuel line); the fuse is the ordinary weapon-fire one, so there is time
      // to run or to shoot it again.
      if (car.engineHp <= FIRE_AT && !car._onFire) igniteCar(car, false);
    }
    if (car.engineHp <= SMOKE_AT) car._smoking = true;
  }
  /* A CRASH FIRE HAS A CAUSE: running petrol and a spark, oil on a cooking
     engine (city/carfluids.js, by city/crashphys.js fluids). A gutted motor only
     smokes. */
  // crashFire = a slow post-crash burn (long cook-off); otherwise a weapon/molotov
  // fire that cooks off in a few seconds as before.
  // opts (all optional, all CAR_COOKOFF_V2 era — a 2-argument call is
  // byte-identical to before):
  //   fuse      explicit seconds to cook-off (a blast's 0.4-1.6, a direct
  //             heavy hit's 0.2-0.4) instead of the class default
  //   fuseOnly  the engine is ALREADY gone; only the fuse may fire it. Without
  //             this the `engineHp <= 0` half of the cook-off gate detonates on
  //             the next tick and the fuse is decorative.
  //   burnsOut  force / forbid the burn-out-instead-of-detonate outcome
  //   quiet     skip the bail-out prompt (a 0.3 s fuel flash is not advice)
  function igniteCar(car, crashFire, opts) {
    if (car.dead || car._exploded) return;
    opts = opts || {};
    // ALREADY BURNING. A second, HARDER hit on a car that is already alight
    // must be able to shorten its fuse — otherwise the blast that lights a car
    // at 1.4 s makes the direct rocket that follows meaningless, and "I shot
    // it again and nothing happened" is exactly the readability failure this
    // whole arc exists to fix. Only ever shortens; never relights, never
    // extends, never re-runs the bail-out.
    if (car._onFire) {
      if (opts.fuse != null && opts.fuse < car._fuse) {
        car._fuse = opts.fuse;
        if (opts.fuseOnly) car._fuseOnly = true;
        if (opts.burnsOut === false) car._burnsOut = false;
      }
      return;
    }
    car._onFire = true; car._smoking = true;
    car._crashFire = !!crashFire;
    // a FUSE: a weapon fire cooks off in a few seconds; a CRASH fire builds slowly
    // (real post-crash fires take minutes), giving plenty of time to bail. About
    // half of crash fires simply BURN OUT into a charred wreck instead of ever
    // exploding (a fuel-tank fireball is the exception, not the rule).
    car._fuse = opts.fuse != null ? opts.fuse : (crashFire ? (14 + Math.random() * 12) : (2.4 + Math.random() * 2.2));
    car._fuseOnly = !!opts.fuseOnly;
    car._burnsOut = opts.burnsOut != null ? !!opts.burnsOut
      : (crashFire && Math.random() < 0.5);            // crash fire that never detonates
    // NOBODY EVER GOT OUT. A burning car held its NPC driver until it
    // detonated with them inside — the one place in this game where a person
    // sat still for a fire. They bail through the existing eject and then run
    // through the ONE panic decision (peds.js's cityScare), so the flight is
    // the same contagious wave a gun in the street produces, not a bespoke
    // "run from car" brain. Only for a fuse long enough to actually beat: a
    // 0.3 s fuel flash kills whoever is in the seat, which is correct.
    if (COOKOFF() && car.npcDriver && !car.npcDriver.dead && car._fuse > 1.2) {
      const ped = car.npcDriver;
      ejectNpcDriver(car);
      car.abandoned = true; car.npcWanted = 0; car.stolen = false;
      car.roadRageTarget = null; car.roadRageT = 0; car.pullover = 0;
      car._routeDrive = null; car._rrDrive = null;
      car.wreckT = Math.max(car.wreckT || 0, 0.8);
      evacuate(car);                                           // and whoever was in it with him
      if (CBZ.cityScare) { try { CBZ.cityScare(ped, { pos: car.pos }, { bias: 0.9, seat: true }); } catch (e) {} }
    }
    // A BURNING CAR IS A THING PEOPLE BACK AWAY FROM. peds.js's decaying
    // spatial panic field is what every cityScare decision already reads, so
    // one call makes the whole pavement nervous and the next person to be
    // scared here bolts sooner — the same contagion a gunshot produces. No
    // second "run from fire" brain, and no cost when nobody is nearby.
    if (COOKOFF() && CBZ.cityPanicRaise) { try { CBZ.cityPanicRaise(car.pos.x, car.pos.z, 0.8); } catch (e) {} }
    if (!opts.quiet && CBZ.city && (car.player || nearCam(car, 60))) CBZ.city.note("The car's on fire, bail out!", 1.1);
  }
  /* THE FUEL LOAD IS THE PAYLOAD. A cook-off is a chemical event whose size is
     set by how much fuel the vehicle carries, and fuel capacity tracks vehicle
     size — which `car.mass` (vehicleProfile's: 1.05 coupe .. 1.85 van, sedan
     1.15; a truck's tank is bigger, its load is not fuel) already is. Feeding that to the "carcook" row's declared
     refE lets THE KINETIC LAW do the proportioning: cube root for the
     fireball, 2/3 power for the damage. A saloon prices at exactly 1.0, i.e.
     the numbers explodeCar has always used; a box van makes a 13% wider
     fireball and hits 27% harder. Nothing here picks a number per body type. */
  const CARCOOK_REF_E = 8.4e6;          // = the "carcook" row's refE; a saloon's tank
  function cookEnergy(car) {
    const m = car && car.mass > 0 ? Math.min(3.4, car.mass) : 1.15;
    return CARCOOK_REF_E * (m / 1.15);
  }

  /* WHO WAS IN IT WHEN IT BLEW UP IS STILL IN IT. The real ones die in their seats; the
     painted ones stay where they sit, burnt as the seats are (makeHusk), at no body more. */
  function burnIn(c) {
    if (c.npcDriver) CBZ.carKeepSeat(c.npcDriver);
    c._burntIn = true;
    if (!c.occ) return;
    for (const st of c.occ.seats.slice()) {
      const p = st.ped; if (!p || p.dead || p === c.npcDriver) continue;
      if (p.child) { occStepOut(c, st, { crawl: true }); continue; }
      CBZ.carKeepSeat(p);
      if (p.kind === "cop" && CBZ.cityHurtCop) CBZ.cityHurtCop(p, 1e6, { byPlayer: !!c._burnByPlayer, force: 0, cause: carCause(c, "killed in the crash") });
      else if (CBZ.cityKillPed) CBZ.cityKillPed(p, { dir: { x: Math.sin(c.heading || 0), y: 0, z: Math.cos(c.heading || 0) }, force: 0, fling: 0, byPlayer: !!c._burnByPlayer }, carCause(c, "killed in the crash"));
    }
  }
  function explodeCar(car, plantedByPlayer) {
    if (car._exploded) return;
    if (occWanted(car) || SEATS() && car.occ && !car.player && car.occ.seats.some((st) => SEATS().there(car, st))) burnIn(car);
    car._exploded = true; car.dead = true; car._onFire = false; car._smoking = false;
    const x = car.pos.x, z = car.pos.z;
    if (car.npcDriver) killNpcDriverInCar(car);
    car._carBomb = null;
    const byPlayer = plantedByPlayer == null ? !!(car._burnByPlayer || car.player) : plantedByPlayer;
    // ONE ORDNANCE VERB. The row carries what the inline call never could: a
    // structural coupling, a real fire term, the ordnance identity every
    // downstream wrapper reads — and, through `energy`, the vehicle's own size.
    //   `y`: cityExplosion treats a seat above 3 m as an AIRBURST and cancels
    //   its ground rings AND most of its damage footprint. A car parked on a
    //   hill is not an airburst. The old call passed no y at all (so the
    //   fireball always bloomed at y=1 regardless of terrain); we seat it on
    //   the car but CLAMP strictly under that threshold, which is honest on
    //   the flat, better on a slope, and cannot trip the airburst branch.
    const gy = car.group ? car.group.position.y : 0;
    const seatY = CBZ.blastSeatY ? Math.max(CBZ.blastSeatY(x, z), Math.min(2.9, (gy > 0 ? gy : 0) + 1.0))
                                 : Math.min(2.9, (gy > 0 ? gy : 0) + 1.0);
    if (CBZ.detonate && CBZ.CONFIG.ORDNANCE_BUS_ALL !== false) {
      CBZ.detonate(x, seatY, z, "carcook", { byPlayer: byPlayer, energy: cookEnergy(car) });
    } else if (CBZ.cityExplosion) {
      CBZ.cityExplosion(x, z, { power: 1.15, radius: 6.5, byPlayer: byPlayer, kind: "car" });
    }
    // B7: a wreck the PLAYER caused leaves scrap behind (systems/resources.js's
    // Scrap item) — a real reason to blow cars up beyond the spectacle.
    if (byPlayer && CBZ.cityEcon && CBZ.cityEcon.add) CBZ.cityEcon.add("Scrap", 2 + ((Math.random() * 5) | 0));
    // if the PLAYER was still inside, the blast handles their damage; eject them
    if (car.player && CBZ.player.driving) { CBZ.cityExitVehicle(); }
    // THE HUSK. Aircraft leave hulks and cars left NOTHING — the most
    // destructive thing you can do to a street erased its own evidence one
    // frame later. makeHusk keeps the wreck standing (charred, crazed,
    // buckled, hood gone, collider intact) and hands it to the SAME `_reap`
    // flag the reaper below has always consumed, just minutes later and only
    // once nobody is looking. Flag off / husk refused => the original teardown,
    // unchanged.
    if (!(COOKOFF() && makeHusk(car))) disposeCar(car);
  }
  CBZ.cityRetireNaval = function (car) { if (car?._navalMission && !car.player && !car._reap) disposeCar(car); };
  function disposeCar(car) {
    turnOut(car);
    if (car._occRigged) { try { occDemote(car, true); } catch (e) {} }
    if (car.npcDriver && car.npcDriver._npcAttached) legacyEject(car);
    // remove the wreck mesh now; DEFER the array splice to the reaper so we never
    // mutate cityCars mid-iteration (explodeCar fires from inside the AI loop).
    if (car.group && car.group.parent) car.group.parent.remove(car.group);
    if (car.group) car.group.traverse(function (o) {
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) o.geometry.dispose();
      if (o.material && !o.material._shared && o.material.dispose) o.material.dispose();
    });
    car._reap = true;
    _reapPending = true;
  }

  /* ============================================================
     THE BURNT-OUT HULK.

     Everything a wreck should look like was ALREADY written, in
     city/crashdeform.js, and explodeCar threw the car away before any of it
     could be read: the vertex craters, the sprung hood, the hanging door, the
     splayed wheel, the crazed glass, the bent chassis. `cityCarBurnOut` (this
     wave's one addition to that file) fires the lot from a single call and
     chars the paint on top. This function authors NO geometry and NO material
     of its own — it seats the wreck on the ground, asks crashdeform for the
     look, and turns the record into scenery.

     BUDGET: a cap on live husks (the oldest nobody sees goes first; only at
     twice the cap the farthest goes whoever looks), plus a lifetime, and it
     goes only once nobody sees it. The cap is also what protects the ambient
     TRAFFIC POOL — traffic.js recycles far cars to keep the streets busy, and
     a husk is a car it can never recycle, so an uncapped graveyard would
     quietly empty the city.
     ============================================================ */
  const HUSK_MAX = 10;                       // live burnt-out wrecks
  const HUSK_LIFE = 165;                     // seconds before it is allowed to go
  const husks = [];
  function makeHusk(car) {
    if (!car || !car.group || !car.group.parent) return false;
    if (car._husk) return true;
    // the oldest nobody sees, by the ordinary teardown. (It was the oldest, seen or not: the eleventh car to burn
    // in a street took the first out of it before your eyes.)
    while (husks.length >= HUSK_MAX) {
      let i = husks.findIndex((h) => !h || h._reap || !seenCar(h, true));
      if (i < 0) { if (husks.length < 2 * HUSK_MAX) break; i = 0; for (let k = 1; k < husks.length; k++) if (camD2(husks[k]) > camD2(husks[i])) i = k; }
      const old = husks.splice(i, 1)[0];
      if (old && !old._reap) disposeCar(old);
    }
    car._husk = true;
    car._huskT = 0;
    car.ai = false; car.abandoned = true; car.stolen = false; car.owned = false;
    car.v = 0; car.vx = 0; car.vz = 0; car.baseV = 0; car.spin = 0; car.wreckT = 0;
    car.npcWanted = 0; car.roadRageTarget = null; car.roadRageT = 0; car.pullover = 0;
    car._routeDrive = null; car._rrDrive = null;
    car._smoking = true;                     // a fresh hulk keeps seeping for a while
    car._flats = 15;                         // all four tyres are gone (bitmask: FL|FR|RL|RR)
    // (it weighs what it weighed: ram it and it goes, on its bare rims, like
    // any car nobody is holding; slideCar moves it)
    try { applyFlatVisual(car); } catch (e) {}     // rims on the road, no rubber left
    // Seat it on the real ground FIRST: seatCar writes group.rotation
    // wholesale, and on a rig whose carVisual IS the group
    // (cityRegisterVehicle's shape) doing it afterwards would erase the buckle.
    car._parkX = car._parkZ = car._parkH = null;
    // The traffic loop's distance cull only ever writes `visible` for a LIVE
    // ai/road car, so a wreck made from a far-off car would inherit
    // `visible=false` and be an invisible obstacle forever. A husk draws like
    // a parked car does — always.
    if (car.group) car.group.visible = true;
    try { seatCar(car, 0, 0, true); } catch (e) {}
    // crashdeform.js owns every part of the LOOK and already knew how to draw
    // all of it — craters, crazed glass, dead lamps, the hood gone, a splayed
    // corner, the buckled frame. This authors none of it.
    if (CBZ.cityCarBurnOut) { try { CBZ.cityCarBurnOut(car); } catch (e) {} }
    if (car._burntIn && car.occ && CBZ.carCharMat) for (const st of car.occ.seats) if (st.blob && !st.gone) st.blob.material = CBZ.carCharMat(st.blob.material);
    husks.push(car);
    return true;
  }
  // Ticked from the SAME order-38 pass that already owns the reaper, so this
  // adds no updater. A husk only leaves when it is old and nobody sees it.
  // one that burnt out in somebody else's hands
  CBZ.cityCarHusk = function (car) { if (!car || car._husk) return; wakeCar(car); car.dead = car._exploded = true; car._onFire = car._smoking = false; if (!makeHusk(car)) disposeCar(car); };
  const HUSK_SMOULDER = 34;                  // seconds a fresh hulk keeps seeping
  function stepHusk(car, dt) {
    car._huskT = (car._huskT || 0) + dt;
    // A fresh wreck SMOULDERS. Same pooled sprite emitter tickDamageStage
    // uses for a hurt engine, just slower and off the roofline rather than the
    // bonnet — the bonnet is somewhere else now.
    if (car._huskT < HUSK_SMOULDER && (car.group && car.group.visible) && nearCam(car, 95)) {
      car._smkT = (car._smkT || 0) + dt;
      if (car._smkT > 0.34) {
        car._smkT = 0;
        spawnVPart(car.pos.x + (Math.random() - 0.5) * 1.6, (car.pos.y || 0) + 1.5,
                   car.pos.z + (Math.random() - 0.5) * 1.6, "smoke");
      }
    }
    if (car._huskT < HUSK_LIFE) return;
    if (seenCar(car, true)) { car._huskT = HUSK_LIFE - 1; return; }      // (asked again in a second)
    const i = husks.indexOf(car);
    if (i >= 0) husks.splice(i, 1);
    disposeCar(car);
  }
  // CBZ.blastAudit() reads this — a husk count of zero after a car has been
  // blown up is the fastest proof the wreck is being deleted again.
  CBZ.cityCarHusks = function () {
    let n = 0;
    for (let i = 0; i < husks.length; i++) if (husks[i] && !husks[i]._reap) n++;
    return n;
  };
  // ordnance-bus adoption, declared at LOAD (CBZ.blastAudit()). An ARRAY
  // because this file loads before systems/impactbus.js does.
  (CBZ.ordnanceBusSites = CBZ.ordnanceBusSites || []).push("vehicles:carcook");
  // damage-stage tick for EVERY non-player car (smoke/fire/explode progresses
  // for ambient + abandoned wrecks too, independent of the AI lane logic), then
  // reap exploded wrecks — AFTER every per-car pass has finished this frame so we
  // never mutate cityCars mid-iteration.
  // (every vehicle world: a car that burns on the island cooks off on the
  // island, not only once somebody drives it back to Gang City)
  // Cached escape-only vehicle view so Prison Escape never iterates 500+
  // hidden Gang City cars on every frame across damage, collision, and tick.
  let _escCars = [], _escLen = -1, _escLast = null, _escFirst = null;
  function activeCars() {
    const all = CBZ.cityCars;
    if (g.mode !== "escape") return all;
    const n = all.length;
    const last = n ? all[n - 1] : null;
    const first = n ? all[0] : null;
    if (n !== _escLen || last !== _escLast || first !== _escFirst) {
      _escCars.length = 0;
      for (let i = 0; i < n; i++) {
        const c = all[i];
        if (c && c._world === "escape") _escCars.push(c);
      }
      _escLen = n; _escLast = last; _escFirst = first;
    }
    return _escCars;
  }

  let _reapPending = false;
  CBZ.onUpdate(38, function (dt) {
    if (!CBZ.vehicleModeOn(g.mode)) return;
    const cars = activeCars();
    let anyReap = _reapPending;
    occDeadCars = occDeadN; occDeadN = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c._sleep || c._proxy) {
        if (c._occRigged) occDemote(c, true);
        continue;    // parked + inert: asleep far, or drawn by carinstances.js
      }
      if ((c._world || "city") !== g.mode) continue;
      syncOccupants(c);                      // driver body appears/vanishes with control state
      // a passenger who froze in his seat: still there, still yours, and the
      // moment you actually drive off with him it stops being a jack.
      if (c.occ && c.occ.jacked) occHostageTick(c, dt);
      // A BURNT-OUT HULK still ages, on the reaper's own loop — no second
      // timer system. It is `dead`, so it falls out of every line below.
      if (c._husk) { if (!c._reap) stepHusk(c, dt); if (c._reap) anyReap = true; continue; }
      if (c.player || c.dead || c.engineHp == null) continue;
      tickDamageStage(c, dt);
      if (c._reap) anyReap = true;
    }
    if (anyReap) {
      _reapPending = false;
      const all = CBZ.cityCars;
      for (let i = all.length - 1; i >= 0; i--) if (all[i]._reap) all.splice(i, 1);
    }
  });
  function camD2(car) { const cm = CBZ.camera.position, dx = car.pos.x - cm.x, dz = car.pos.z - cm.z; return dx * dx + dz * dz; }
  function nearCam(car, r) {
    const cm = CBZ.camera.position, dx = car.pos.x - cm.x, dz = car.pos.z - cm.z;
    return dx * dx + dz * dz < r * r;
  }
  /* WHERE THE ENGINE IS (city/enginebay.js CBZ.carEngine): under the hood, or
     behind the seats of a mid-engined car, or 6 m ahead of a tractor-trailer's
     middle. Smoke and flames used to stand 1.7 m ahead of every car's centre. */
  function engineAt(car, up) {
    const E = CBZ.carEngine && CBZ.carEngine(car, car._engAt || (car._engAt = { at: { x: 0, y: 0, z: 0 } }));
    if (E && E.kind) { _eng.x = E.at.x; _eng.y = E.at.y + up; _eng.z = E.at.z; return _eng; }
    const a = car.heading || 0;                       // a boat, a bike: as ever
    _eng.x = car.pos.x + Math.sin(a) * 1.7; _eng.y = (car.pos.y || 0) + 0.9 + up; _eng.z = car.pos.z + Math.cos(a) * 1.7;
    return _eng;
  }
  const _eng = { x: 0, y: 0, z: 0 };
  // run the smoke/fire/explosion lifecycle for ONE car for this frame. Called for
  // the player's car (every frame) and for AI cars (time-sliced in the AI loop).
  // the smoke and the flames of a hurt motor, whoever's car it is
  function smoulder(car, dt) {
    if (!(car.player || nearCam(car, 95))) return;
    // SMOKING — engine wisps once the motor's hurt
    if (car._smoking || car.engineHp < SMOKE_AT) {
      car._smoking = true;
      car._smkT = (car._smkT || 0) + dt;
      if (car._smkT > (car._onFire ? 0.05 : 0.16)) {     // (fire smokes harder)
        car._smkT = 0; const E = engineAt(car, 0.2);
        spawnVPart(E.x + (Math.random() - 0.5) * 0.6, E.y, E.z + (Math.random() - 0.5) * 0.6, "smoke");
      }
    }
    if (!car._onFire) return;
    car._fireT = (car._fireT || 0) + dt;
    if (CBZ.fireNear) { const E = engineAt(car, 0.35); CBZ.fireNear(E.x, E.y, E.z, 1.6 * (0.45 + 0.75 * (CBZ.nightAmount || 0))); }
    if (car._fireT > 0.06) {
      car._fireT = 0; const E = engineAt(car, 0.1);
      spawnVPart(E.x + (Math.random() - 0.5) * 0.7, E.y, E.z + (Math.random() - 0.5) * 0.7, "fire");
    }
  }
  CBZ.cityCarSmoulder = smoulder;
  function tickDamageStage(car, dt) {
    if (car.dead || car._exploded) return;
    if (car.engineHp == null) return;          // never damaged → nothing to do
    smoulder(car, dt);
    if (!car._onFire || car._netNid) return;   // (the host's own car: it burns and goes up on his word)
    // ON FIRE — flames off the hood + a ticking burn that finishes the engine,
    // hurts the driver, and finally cooks off into the explosion.
    if (car._onFire) {
      car._burnByPlayer = car._burnByPlayer || car.player;
      car._fuse -= dt;
      // burn keeps eating the engine so even a parked burning weapon-fire car
      // eventually blows. A crash fire's engine is already gutted, so its cook-off
      // is governed by the (long) fuse alone — not an instantly-zero engineHp.
      if (!car._crashFire) car.engineHp -= 7 * dt;
      // tick damage to whoever's inside while it burns
      if (car.player && canHurtDriver()) {
        car._burnTickCD = (car._burnTickCD || 0) - dt;
        if (car._burnTickCD <= 0) { car._burnTickCD = 0.5; hurtDriver(6, car.pos.x, car.pos.z, "burned in the car", false, null, true); if (CBZ.player.dead) return; }
      }
      // cook-off: weapon fires blow when the burn finishes the engine or the
      // fuse runs out; a crash fire only when its (long) fuse expires — and a
      // _burnsOut crash fire just dies down into a charred, smoking wreck.
      if (car._crashFire) {
        if (car._fuse <= 0) {
          if (car._burnsOut) { car._onFire = false; car._smoking = true; car._fuse = 0; return; }
          explodeCar(car); return;
        }
      // `_fuseOnly` (CAR_COOKOFF_V2): the motor is already at or below zero
      // because that is WHY this fire started, so the engineHp half of the
      // test would fire on the very next tick and there would be no fuse at
      // all. This is the line that turns "the car pops" into "the car catches,
      // and then the car goes".
      } else if (car._fuse <= 0 || (car.engineHp <= 0 && !car._fuseOnly)) { explodeCar(car); return; }
    }
  }

  // ============================================================
  //  TIRES ARE A TARGET — shoot a wheel and THAT tire blows, instead of the
  //  round quietly chipping generic engine HP (USER-FILMED: "shooting cars
  //  feels wrong"). WHY: aiming for rubber is the classic chase-ender — it
  //  must read corner-exact: the struck wheel deflates, the body settles
  //  toward it, a front flat drags the nose, a rear flat kills the launch,
  //  and all four leaves you grinding along on the rims.
  //  State: car._flats bitmask — 1=front-left  2=front-right
  //                              4=rear-left   8=rear-right
  //  (left = the car's local +x side; forward = local +z, like heading math)
  // ============================================================
  /* THE ROUND IS FOLLOWED TO THE WHEEL, in the car's own frame (on any road, up any hill). It is stopped at the box round the car:
     from the side that is a hand from the rubber, from behind a metre short of it, and with "how near is it to a wheel" a car
     that was chased could not be shot down onto its rims, while a round through the wing took the tyre with it. `dir`: the way
     it flies; without one, straight in from the side it met. From in front or behind only the rubber under the bumper shows. */
  const _tyInv = new THREE.Matrix4(), _tyP = new THREE.Vector3(), _tyD = new THREE.Vector3(), _tyW = new THREE.Vector3(), TYRE_HALF = 0.13;
  function tireAt(car, p, dir) {
    const G = car.group; if (!p || p.y == null || !G) return 0;
    const d = vehicleDims(car), hx = (d.width || 2) * 0.5, hz = (d.length || 4.6) * 0.5;
    G.updateWorldMatrix(true, false); _tyInv.copy(G.matrixWorld).invert();
    const P = _tyP.set(p.x, p.y, p.z).applyMatrix4(_tyInv), D = _tyD;
    if (P.y > 1.6) return 0;
    if (dir) D.set(dir.x, dir.y, dir.z).transformDirection(_tyInv);
    else if (hx - Math.abs(P.x) < hz - Math.abs(P.z)) D.set(P.x > 0 ? -1 : 1, 0, 0); else D.set(0, 0, P.z > 0 ? -1 : 1);
    const ud = G.userData, vis = car._playerCarVisual || (ud && ud.carVisual), list = wheelsSeen(vis);
    let best = 1e9, bit = 0;
    const ask = function (x, y, z, r) {
      const s = x > 0 ? 1 : -1;
      // its outer wall: met from the side
      if (D.x * s < -1e-3) {
        const t = (x + s * TYRE_HALF - P.x) / D.x, u = P.y + D.y * t - y, v = P.z + D.z * t - z;
        if (t > -0.35 && t < 0.8 && t < best && u * u + v * v <= (r + 0.05) * (r + 0.05)) { best = t; bit = 1 << ((z > 0 ? 0 : 2) + (x > 0 ? 0 : 1)); return; }
      }
      // its tread: met from in front or behind, under the bumper
      const e = D.z > 0 ? -1 : 1; if (Math.abs(D.z) < 0.3 || (P.z - z) * e < 0) return;
      const t = (z + e * r * 0.8 - P.z) / D.z, u = P.y + D.y * t;
      if (t > -0.35 && t < 2.6 && t < best && P.y < y * 1.15 && u > -0.05 && u < y * 1.15 && Math.abs(P.x + D.x * t - x) < TYRE_HALF + 0.05) { best = t; bit = 1 << ((z > 0 ? 0 : 2) + (x > 0 ? 0 : 1)); }
    };
    for (let i = 0; i < list.length; i++) {
      const w = list[i], q = w.geometry && w.geometry.parameters; w.updateWorldMatrix(true, false);
      _tyW.setFromMatrixPosition(w.matrixWorld).applyMatrix4(_tyInv);
      ask(_tyW.x, _tyW.y, _tyW.z, Math.max(0.24, Math.min(0.9, (q && q.radiusTop) || _tyW.y)));
    }
    if (!list.length) for (const x of [1, -1]) for (const z of [1, -1]) ask(x * (hx - TYRE_HALF), 0.36, z * (d.wheelbase || 2.7) * 0.5, 0.36);
    return bit;
  }
  // body settles toward the dead corner(s) — tiny angles, but at a glance the
  // car reads "sitting wrong" exactly where you shot it.
  function flatLean(car) {
    const f = car._flats | 0, off = car._parts ? car._parts.gone : 0; if (!f && !off) return null;
    let roll = 0, pitch = 0;
    for (let i = 0; i < 4; i++) if (off & 1 << i) { roll += (i & 1 ? -1 : 1) * 0.062; pitch += (i & 2 ? -1 : 1) * 0.034; }   // down on its hub
    if (f & 1) { roll += 0.032; pitch += 0.02; }
    if (f & 2) { roll -= 0.032; pitch += 0.02; }
    if (f & 4) { roll += 0.032; pitch -= 0.02; }
    if (f & 8) { roll -= 0.032; pitch -= 0.02; }
    return { roll, pitch };
  }
  // deflate the struck corner's wheel MESH (radial squash + drop onto the rim).
  // Wheels stay unmerged + tagged playerWheel by the unified visual builder;
  // scale.x/z shrink the cylinder's radius and stay invariant under the spin
  // applied by cityUpdatePlayerCarVisual. Box rigs merge their wheels — they
  // skip the squash and keep just the body lean.
  function wheelsSeen(vis) {
    const wheels = (vis && vis.userData && vis.userData.playerWheels) || []; if (wheels.length || !vis) return wheels;
    const out = []; vis.traverse(function (o) { if (o.userData && o.userData.playerWheel) out.push(o); }); return out;
  }
  const FLAT = 0.96;
  function applyFlatVisual(car) {
    const ud = car.group && car.group.userData;
    const vis = car._playerCarVisual || (ud && ud.carVisual);
    car._flatVis = vis || null;
    if (!vis) return;
    const list = wheelsSeen(vis);
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      const bit = 1 << ((w.position.z > 0 ? 0 : 2) + (w.position.x > 0 ? 0 : 1));
      if (!(car._flats & bit) || w._flatSq) continue;
      w._flatSq = true;
      const r = (w.geometry && w.geometry.parameters && w.geometry.parameters.radiusTop) || 0.4;
      w.scale.x *= FLAT; w.scale.z *= FLAT;        // (the tyre is still on its rim, with the car's weight on it: flatLean puts its foot under the road. It was a third smaller at once, a toy's wheel)
      w.position.y -= r * 0.07;
    }
  }
  // new rubber all round
  function inflate(car) {
    car._flats = 0; const ud = car.group && car.group.userData, vis = car._playerCarVisual || (ud && ud.carVisual), list = wheelsSeen(vis);
    for (let i = 0; i < list.length; i++) { const w = list[i]; if (!w._flatSq) continue; w._flatSq = false; const r = (w.geometry && w.geometry.parameters && w.geometry.parameters.radiusTop) || 0.4; w.scale.x /= FLAT; w.scale.z /= FLAT; w.position.y += r * 0.07; }
  }
  CBZ.cityTyresMend = inflate;
  // the flats it already has, seen (a car taken out of a garage as it was put away)
  CBZ.cityTyresShow = function (car) { applyFlatVisual(car); const L = flatLean(car); if (L && !car.player && car.group) { car.group.rotation.x = L.pitch; car.group.rotation.z = L.roll; } };
  // PUBLIC: a bullet landed at `point` — if that's a wheel, blow the tire.
  // Returns true when the round hit rubber (callers soften engine damage).
  CBZ.cityCarTireHit = function (car, point, dir) {
    wakeCar(car);
    if (!car || car.dead || !point) return false;
    const bit = tireAt(car, point, dir);
    if (!bit) return false;
    if (car._flats == null) car._flats = 0;
    const side = (bit === 1 || bit === 4) ? 1 : -1;
    emitTireSmoke(car, side);                      // even re-shooting a flat coughs rubber
    if (car._flats & bit) return true;             // that corner's already dead
    car._flats |= bit;
    // the POP: a burst of shredded-rubber smoke + a bang you hear over the gun
    emitTireSmoke(car, side); emitTireSmoke(car, side);
    applyFlatVisual(car);
    const L = flatLean(car);
    if (L && !car.player) {                        // AI loop only writes rotation.y — set the sag once
      car.group.rotation.x = L.pitch; car.group.rotation.z = L.roll;
    }
    // a fresh flat under an AI driver: a brief swerve/wobble (the wreckT spin
    // machinery the crash path already uses), then LIMP to the curb and crawl —
    // a blown tire ends the cruise, it doesn't get floored through.
    if (car.ai && !car.player) {
      car.wreckT = Math.max(car.wreckT || 0, 0.7);
      car.spin = (car.spin || 0) + (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 0.9);
      car.baseV = Math.min(car.baseV || 9, 2.2);
      if (car.lane) {                                          // hug the curb (scaled to road width)
        const rd = (CBZ.CITY && CBZ.CITY.road) || 9;
        car.lane = (car.lane < 0 ? -1 : 1) * Math.max(2.2, rd / 2 - 1.5);
        car.laneIdx = lanesPerDir(car.road) - 1;
      }
      car.reckless = false;
    }
    return true;
  };

  // a round (or a bat) on a lamp puts that lamp out: whoever drives it drives dark on that side
  function lampHit(car, p) {
    const d = vehicleDims(car), h = car.heading || 0, dx = p.x - car.pos.x, dz = p.z - car.pos.z, y = (p.y || 0) - (car.group ? car.group.position.y : 0);
    const f = dx * Math.sin(h) + dz * Math.cos(h), u = dx * Math.cos(h) - dz * Math.sin(h), H = d.height || 1.5;
    if (Math.abs(f) < (d.length || 4.6) / 2 - 0.4 || Math.abs(Math.abs(u) - (d.width || 1.9) * 0.37) > 0.2 || y < H * 0.3 || y > H * 0.62) return;
    const bit = (u > 0 ? 1 : 2) << (f > 0 ? 0 : 2), P = CP.partsOf(car);
    if (P.lamps & bit) return;
    P.lamps |= bit; if (CBZ.carDents) CBZ.carDents.show(car);
  }

  // ---- PUBLIC: take damage from bullets / explosions elsewhere (combat, cops).
  //      amount is in engine-HP points; opts.byPlayer attributes the kill. A
  //      direct hit on an already-smoking car can light it; big hits pop it. ----
  /* WHAT DID THIS TO THE CAR. Owner, 2026-12-27: "says run over for the way I
     killed people when I nuked them". Everybody in a car that a bomb wrecks, and
     everybody the thrown wreck lands on, died "in the crash" or was "run over",
     and the feed made "You ran over ..." of both. A car remembers the blast that
     hit it for as long as it can still be moving or burning from it, and a
     nuclear one is not forgotten for the petrol tanks that go up after it. */
  const BLAST_MS = 25000;
  function noteBlast(car, cause, by) {
    const b = car._blast, t = CBZ.now || 0, c = cause || "explosion";
    if (b && t - b.t < BLAST_MS && /nuclear/.test(b.cause) && !/nuclear/.test(c)) return;
    car._blast = { cause: c, t: t, by: by };
  }
  function blastOf(car) { const b = car && car._blast; return b && (CBZ.now || 0) - b.t < BLAST_MS ? b : null; }
  function carCause(car, word) { const b = blastOf(car); return b ? b.cause : car && car._exploded ? "explosion" : word; }
  CBZ.cityCarCause = carCause;
  /* THE BOMB TAKES A CAR THAT IS ONLY A RECORD AS A RECORD. Every parked car under it was built whole (its body, its paint, the people
     in it) to be dented, crazed, burnt and thrown away in the next step: ten megabytes of a phone's memory for cars nobody saw. What
     the wave guts is gone; what it does not is hurt on paper, and is dented when it is built. True: it is seen to. */
  CBZ.cityBlastCarUnbuilt = function (car, amount, opts) {
    if (car && CBZ.netCarNotMine && CBZ.netCarNotMine(car)) return true;
    if (!car || !car._deferred || car.dead || car.player || car.owned || car.stolen || car._playerLeft || car.mods || car.npcDriver || car._raceCar || car._navalMission || car._emergency || car._lockupRec || car._carBomb) return false;
    noteBlast(car, opts && opts.cause, !!(opts && opts.byPlayer));
    car.engineHp = (car.engineHp == null ? 100 : car.engineHp) - amount;
    if (car.engineHp > 0) return true;
    car._exploded = car.dead = true;
    if (car._proxy && CBZ.carInstances) CBZ.carInstances.release(car);
    leaveSleep(car); disposeCar(car);
    return true;
  };
  CBZ.cityDamageCar = function (car, amount, opts) {
    if (car && CBZ.netCarStruck && CBZ.netCarStruck(car, amount, opts)) return;      // (another player's, or the host's: it is his to say what that did, net/netcars.js)
    wakeCar(car);
    if (!car || car.dead) return;
    // a race car's damage is the racing model's (crumple zones, parts off, smoke)
    if (car._raceCar) return;
    opts = opts || {};
    if (opts.byPlayer) car._burnByPlayer = true;
    if (opts.blast) noteBlast(car, opts.cause, !!opts.byPlayer);
    // YOU HIT A POLICE CAR: the officers in it report it themselves, at once
    // (police.js cityPoliceUnitHit). Before the engine maths, so a round that
    // kills the car is still a round fired at the men inside it.
    if (opts.byPlayer && CBZ.cityPoliceUnitHit) {
      try { CBZ.cityPoliceUnitHit(car, opts._wedgeHit ? "ram" : opts.blast ? "blast" : "shot", opts._wedgeHit ? CRASH.carHard : amount); } catch (e) {}
    }
    if (car.engineHp == null) car.engineHp = 100;
    // WHEEL SHOT: the round went into rubber, not the motor — blow that tire
    // and let only a sliver of the energy reach the engine block.
    const tire = opts.point ? CBZ.cityCarTireHit(car, opts.point, opts.dir) : false;
    if (tire) amount *= 0.25;
    else if (opts.point && !opts.blast) lampHit(car, opts.point);
    // tracer hits also visibly spark/dent the hull a touch
    if (!tire && opts.crumple) crumpleCar(car, Math.min(0.2, amount * 0.004));
    // exact-point dent: a small crater under the bullet-hole decal. The shot
    // resolver threads opts.point (world Vector3-ish), opts.normal (entry
    // face, toward the shooter) and opts.cal — caliber sets the dimple.
    if (!tire && opts.point && !opts.blast && CBZ.cityCarImpact) {
      const n = opts.normal || { x: 0, y: 0, z: 0 };
      CBZ.cityCarImpact(car, opts.point, { x: -(n.x || 0), y: -(n.y || 0), z: -(n.z || 0) },
        1.6 + (opts.cal || 1) * 1.5, { r: 0.22 + (opts.cal || 1) * 0.08 });
    }
    // TELL damageEngine THE TRUTH. This line used to read `damageEngine(car,
    // amount, true)` — one hardcoded boolean that flattened a rifle round, a
    // molotov, an RPG and a nuclear shock front into "gunfire", and gunfire's
    // rule was to POP the car the same frame its engine hit zero. Every caller
    // already declared what it was in `opts`; nothing was ever reading it.
    // Flag off => the literal `true`, byte-identical.
    // A creature bite is structural impact, never gunfire: no fireball grows
    // out of a shark's mouth, including when the cook-off feature is disabled.
    damageEngine(car, amount, (opts.bite || opts.crash) ? false : (COOKOFF()
      ? (opts.direct ? "direct" : opts.blast ? "blast" : opts.fire ? "fire" : "gun")
      : true));
    // A megalodon-sized bite that guts a marine engine tears open the hull.
    // Marking it dead hands that existing boat to water_float's wreck/sinking
    // owner on the next frame; the mesh remains, takes on water and disappears
    // below the surface instead of producing an unrelated Hollywood explosion.
    if (opts.bite && car.engineHp <= 0 && !car.dead) {
      car.dead = true; car.abandoned = true; car.ai = false; car.v = 0;
      car._onFire = false; car._smoking = false;
      if (car.npcDriver) killNpcDriverInCar(car);
      if (car.player && CBZ.player.driving && CBZ.cityExitVehicle) CBZ.cityExitVehicle();
    }
    // a driver taking fire doesn't keep cruising the speed limit — they FLOOR it
    // (unless the round just took a tire: you can't floor it on a flat)
    if (!tire && opts.byPlayer && car.ai && !car.dead && !car.npcDriver) {
      car.reckless = true;
      car.baseV = Math.max(car.baseV || 0, ((CBZ.CITY.traf && CBZ.CITY.traf.cruise) || [7, 12])[1] * 1.5);
    }
  };
  // PUBLIC: force a car to catch fire now (e.g. molotov, fuel-line shot, a
  // blast that wounded but did not gut it). `opts` is igniteCar's bag —
  // {fuse, fuseOnly, burnsOut, quiet} — so a caller with a reason to pick the
  // beat can, and the 2-argument call every existing site makes is unchanged.
  CBZ.cityCarIgnite = function (car, byPlayer, opts) {
    if (car && CBZ.netCarNotMine && CBZ.netCarNotMine(car)) return;
    wakeCar(car);
    if (!car || car.dead) return;
    if (car.engineHp == null || car.engineHp > FIRE_AT) car.engineHp = FIRE_AT;
    if (byPlayer) car._burnByPlayer = true;
    igniteCar(car, !!(opts && opts.crash), opts);
  };
  // PUBLIC: a motor running itself to death (no water, no oil: city/carfluids.js). Not a blow: nobody did it.
  CBZ.cityEngineWear = function (car, n) {
    if (!car || car.dead) return;
    car.engineHp = Math.max(0, (car.engineHp == null ? 100 : car.engineHp) - n);
    if (car.engineHp <= SMOKE_AT) car._smoking = true;
    if (car.engineHp <= 0 && !car.player && car.ai) { const C = crashOf(car); C.on = true; C.daze = Math.max(C.daze, 1); }     // it rolls to a stop, and settle() finds it dead
  };
  // PUBLIC: the tyres let go of the road (oil): it slides until they have it again
  CBZ.cityCarLoose = function (car, spin, t) {
    if (!car || car.dead || car.player) return;
    const C = crashOf(car), v = carVel(car); C.on = true; C.still = false; C.daze = Math.max(C.daze, t || 0.4); C.hard = Math.max(C.hard || 0, 4.5);     // he stands on the brake, which is the wrong thing to do
    car.vx = v.x; car.vz = v.z; car.spin = spin; car.wreckT = Math.max(car.wreckT || 0, C.daze); car.turning = false;
  };
  // PUBLIC: read damage stage for HUD/minimap. 0 intact,1 dented,2 smoke,3 fire
  CBZ.cityCarStage = function (car) {
    if (!car || car.engineHp == null) return (car && car.crumple > 0.25) ? 1 : 0;
    if (car._onFire) return 3;
    if (car.engineHp < SMOKE_AT) return 2;
    return car.crumple > 0.25 ? 1 : 0;
  };
  // a driver dies AT THE WHEEL (a fast crash into a building/post): the body
  // drops out and the now-driverless car careens to a dead stop and is abandoned.
  function killNpcDriverInCar(car) {
    const ped = car.npcDriver;
    // a body in its seat dies IN it, thrown the way the car was going (onto
    // the wheel); only the rider of something without a cabin drops out
    const stays = !!ped && (occCorpseStays(car, ped) || !ped.dead && CBZ.carKeepSeat(ped));
    if (!stays) ejectNpcDriver(car);
    const sp = Math.hypot(car.vx || 0, car.vz || 0);
    const fx = sp > 0.5 ? car.vx / sp : Math.sin(car.heading || 0), fz = sp > 0.5 ? car.vz / sp : Math.cos(car.heading || 0);
    if (ped && !ped.dead && CBZ.cityKillPed) CBZ.cityKillPed(ped, stays
      ? { dir: { x: fx, y: 0, z: fz }, force: 0, fling: 0, byPlayer: !!car._burnByPlayer }
      : { fromX: car.pos.x, fromZ: car.pos.z, force: 5, fling: 2, byPlayer: !!car._burnByPlayer }, carCause(car, "killed in the crash"));
    if (stays) { car.npcDriver = null; car._occOwnsDriver = false; }
    car.npcWanted = 0; car.stolen = false; car.roadRageTarget = null; car.roadRageT = 0; car.pullover = 0;
    car._routeDrive = null; car._rrDrive = null;
    car.abandoned = true;
    car.wreckT = Math.max(car.wreckT || 0, 1.0);
  }

  /* THE DRIVER IS HURT BY THE MODE HE IS IN. Gang City's injury (death.js:
     WASTED, the hospital) is the city's; on the disaster island a crash is
     the island's damage path (systems/modecaps.js hurtWorldPlayer -> surv.hurt
     -> CBZ.disasterHurt), so a wreck there eliminates you like anything else
     on the island instead of running a city death in a world with no city. */
  function canHurtDriver() { return g.mode === "city" ? !!CBZ.cityHurtPlayer : !!CBZ.hurtWorldPlayer; }
  function hurtDriver(dmg, x, z, cause, a4, a5, a6) {
    if (g.mode !== "city" && CBZ.hurtWorldPlayer) return CBZ.hurtWorldPlayer(dmg, x, z, cause);
    if (CBZ.cityHurtPlayer) return CBZ.cityHurtPlayer(dmg, x, z, cause, a4, a5, a6);
    return false;
  }

  // The charge belongs to one vehicle record, independent of its mesh
  // (which may be swapped for a distant parked car) and its next driver.
  CBZ.carBomb = (function () {
    const BOMB = "Car Bomb";
    function eligibleCar(c) {
      return !!(c?.pos && !c.dead && !c._exploded && !c._husk && !c._raceCar &&
        !c._cineLocked && !c._heldBy && !c._disaster && !c._onFire && !c.player &&
        !c._hullSpec && !c._bike && !c._reap && c.engineHp !== 0 && !(c.engineHp < 0) &&
        (c._world || "city") === "city" && Math.abs(c.v || 0) < 0.5);
    }
    const bombOwner = () => CBZ.carBombOwner?.() ?? "local";
    function armed(c) { return !!(c?._carBomb || c?._netArmed); }
    function arm(c, owner) {
      if (!eligibleCar(c) || armed(c)) return false;
      c._carBomb = { owner: owner ?? bombOwner(), ai: !!c.ai, driver: !!c.npcDriver };
      return true;
    }
    function consume() {
      if (!CBZ.cityEcon?.take(BOMB, 1)) return false;
      CBZ.cityWorldCommit?.();
      return true;
    }
    function refund() {
      CBZ.cityEcon.add(BOMB, 1);
      CBZ.cityWorldCommit?.();
      return true;
    }
    function withinReach(c) {
      const p = CBZ.player;
      return g.mode === "city" && !p.dead && !p.driving && !p._aircraft && !CBZ.cuffedPlayer?.on() &&
        eligibleCar(c) && !armed(c) && Math.abs((c.pos.y || 0) - p.pos.y) < 2 &&
        Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) <= 3.25;
    }
    function plant(c) {
      if (!withinReach(c) || !CBZ.cityEcon?.count(BOMB)) return false;
      if (CBZ.net?.guest?.()) return !!CBZ.netPlantCarBomb?.(c);
      const owner = bombOwner();
      if (!arm(c, owner)) return false;
      if (!consume()) { c._carBomb = null; return false; }
      CBZ.netCarBomb?.("arm", c, owner);
      CBZ.city.note("Car bomb armed · " + CBZ.cityEcon.count(BOMB) + " left", 2);
      return true;
    }
    // netseen replays the host's one carcook blast for every peer. The fire
    // event identifies the planter, including when another player drove it.
    function detonate(c, owner, pos) {
      const at = c?.pos || pos || CBZ.player.pos;
      if (c) c._carBomb = null;
      if (owner === bombOwner()) {
        const police=!!(c?._cruiser||c?._fleetId||c?._patrolCar||pos?.police);
        CBZ.cityCrime?.(120,{type:police?"police-bomb":"car-bomb",x:at.x,z:at.z,instant:true,law:true});
      }
      if (!c?.pos || CBZ.net?.guest?.() || c.dead || c._exploded) return true;
      wakeCar(c);
      c.engineHp = 0;
      c._burnByPlayer = owner === bombOwner();
      explodeCar(c, c._burnByPlayer);
      return true;
    }
    function start(c) {
      if (!c?._carBomb || c.dead || c._exploded || CBZ.net?.guest?.()) return false;
      const owner = c._carBomb.owner;
      c._carBomb = null;
      CBZ.netCarBomb?.("fire", c, owner);
      return detonate(c, owner);
    }
    function nearestBombTarget(x,z) {
      if (!CBZ.cityEcon?.count(BOMB)) return null;
      const targets = CBZ.net?.guest?.() ? CBZ.netBombTargets?.(x,z) : CBZ.cityCars;
      let best = null, dist = 3.25 ** 2;
      for (const c of targets || []) {
        if (!c?.pos) continue;
        const d = (c.pos.x - x) ** 2 + (c.pos.z - z) ** 2;
        if (d <= dist && withinReach(c)) { dist = d; best = c; }
      }
      return best;
    }
    let bombZone = false;
    CBZ.onUpdate(14.62, function () {
      if (bombZone || !CBZ.interactions?.registerZone) return;
      bombZone = true;
      CBZ.interactions.registerZone({
        id: "plant-car-bomb", kind: "car-bomb", thumb: true, near: 3.25, driving: false, prio: 5, radius: 3.25,
        find: nearestBombTarget,
        name: c => c.model?.name || (c._cruiser ? "Cruiser" : "Car"),
        options: [{ id: "car-bomb-arm", bad: true, slot: "i", thumb: true, label: "Plant car bomb",
          canShow: withinReach, onSelect: plant }],
      });
    });
    return { armed, arm, start, consume, refund, detonate, plant, eligible: eligibleCar };
  })();

  // ---- enter / exit ----
  CBZ.cityEnterVehicle = function (car, opts) {
    if (car?._navalMission || car?._landingBusy || car?._streetHandover) return false;
    if (!opts?.instant && car && CBZ.isMarineHull?.(car) &&
        (CBZ.player?._swim || CBZ.boatHelmFree && !CBZ.boatHelmFree(car))) return false;
    wakeCar(car);
    if (!car || car.player) return false;
    // CUFFED (CBZ.arrest.playerCuffed): no hand for the handle, none for the
    // wheel. A scripted seat (opts.instant: a mission or a transport puts you
    // there) is the only way in.
    if (!(opts && opts.instant) && CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) return false;
    /* TAKING THE WHEEL UNCHAINS IT. vehicle_hold.js's law is that a latched
       machine is released the instant somebody claims its controls — that is
       what makes driving one back OUT of a trailer possible at all, and
       militaryvehicles.js's driveArmor says it for armour. A city car has no
       equivalent controller, and this is the one door into its driver's seat:
       every path to driving (the interact verb, the touch pill, a jack, a
       mission) comes through here, so no future path can skip it. */
    // (on the chop shop's lift: not until it is down and he is done with it)
    if (car._onLift && CBZ.chopShop && !CBZ.chopShop.letGo(car)) return false;
    if (car._heldBy && CBZ.vehicleHoldRelease) {
      try { CBZ.vehicleHoldRelease(car); } catch (e) {}
    }
    // A superyacht car-deck vehicle lives under the yacht's moving hold until
    // entered: detach cleanly into world space so the player can drive it off!
    if (car._yachtHoldCar && car.group) {
      try {
        car.group.updateMatrixWorld(true);
        const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), we = new THREE.Euler(0, 0, 0, "YXZ");
        car.group.getWorldPosition(wp);
        car.group.getWorldQuaternion(wq);
        we.setFromQuaternion(wq, "YXZ");
        const vr = vehicleRoot();
        if (vr && car.group.parent !== vr) {
          if (car.group.parent) car.group.parent.remove(car.group);
          vr.add(car.group);
        }
        car.group.position.copy(wp);
        car.pos = car.group.position;
        car.heading = we.y;
        car.group.rotation.set(0, car.heading, 0);
        car._terrY = wp.y;
        car._yachtHoldCar = false;
      } catch (e) {}
    }
    if (car.dead || CBZ.carBomb.start(car)) return false;
    if(car._netArmed && car._netNid && CBZ.net?.guest?.()){
      CBZ.net.sendEv({e:"carReq",to:CBZ.net.hostId,nid:car._netNid});
      return false;
    }
    // THE PEOPLE IN IT ANSWER FIRST. occJack promotes every decided seat to a
    // real body, runs each one's decision, and puts the ones who leave beside
    // their OWN door. It degrades to the old single-driver eject when the flag
    // is off or the car never carried an occupancy record.
    // (a door arc that already dragged them out at the pull did the jack)
    if (!car._jackDone) occJack(car, (CBZ.city && CBZ.city.playerActor) || null);
    car._jackDone = false;
    if (car.npcDriver) ejectNpcDriver(car, true);
    if (!emptySeat(car, "driver")) return false;
    newHands(car);
    stopTrafficDriver(car);
    car.abandoned = false; car._playerLeft = false;
    const P = CBZ.player;
    P.driving = true; P._vehicle = car;
    car.player = true; car._beltT = 0;
    // THE WHEEL IS YOURS in the one seat map; anybody the jack left aboard
    // (a frozen passenger) keeps his own seat
    if (CBZ.carSeats) {
      CBZ.carSeats.releaseRef(car, P);
      CBZ.carSeats.release(car, "driver");
      CBZ.carSeats.claim(car, "driver", CBZ.carSeats.playerOccupant());
    }
    if (!car.stolen && !car.owned) {
      car.stolen = true;
      CBZ.cityCrime && CBZ.cityCrime(60, { x: car.pos.x, z: car.pos.z, type: "gta" });
      if (anyWitness(car.pos.x, car.pos.z, 22)) CBZ.city && CBZ.city.note("Grand Theft Auto!", 1.6);
      // EMERGENCY_STEALABLE: boosting a marked unit (police cruiser, ambulance,
      // fire engine) is instant heat — the force notices its own ride leaving.
      // cityAddStars is the star API another system publishes; fall back to the
      // wanted.js floor-to-N call so the stars land either way.
      if ((car._patrolCar || car._emergency) && (!CBZ.CONFIG || CBZ.CONFIG.EMERGENCY_STEALABLE !== false)) {
        if (CBZ.cityAddStars) CBZ.cityAddStars(2, "emergency vehicle theft");
        else if (CBZ.cityForceStars) CBZ.cityForceStars(2);
      }
      // Stealing an unbought dealership showroom car straight off the floor!
      if (car._showroomRec && !car._showroomBought) {
        car._showroomRec.stolen = true;
        const val = (car.model && car.model.value) || 0;
        const stars = val >= 50000 ? 2 : 1;
        if (CBZ.cityAddStars) CBZ.cityAddStars(stars, "showroom grand theft auto");
        else if (CBZ.cityForceStars) CBZ.cityForceStars(stars);
        if (CBZ.city && CBZ.city.note) CBZ.city.note("Showroom Grand Theft Auto! Smash out or hit the bay!", 2.4);
      }
    }
    // A car with a cabin SEATS the rig (CAR_DRIVER_VISIBLE, seatDriver on the
    // next tick); hiding it here blinked the body out for the frame between
    // the door beat landing him in the seat and the seat taking him.
    if (!(driverWanted(car) && cabinFrame(car))) CBZ.playerChar.group.visible = false;
    if (CBZ.cityPromotePlayerCar) CBZ.cityPromotePlayerCar(car);
    if (CBZ.carAudio) CBZ.carAudio.start();   // the motor turns over the moment you're in
    const worth = car.model ? ": " + car.model.name : "";   // value stays hidden until you chop it
    // a hull's controls are not a car's: Space stands you up onto your own
    // deck (city/boatwalk.js) and [V] is the wheel view, so the hint that
    // teaches the seat must teach THAT seat
    const helmHint = CBZ.isMarineHull && CBZ.isMarineHull(car) && CBZ.boatStandUp
      && (!CBZ.CONFIG || CBZ.CONFIG.BOAT_WALK !== false);
    // A KEY A THUMB CANNOT PRESS IS NOT A HINT. The seat swap is named only on
    // the surface that can reach it — on touch the SEAT pill is the control and
    // it already wears its own label.
    const seatHint = (CBZ.citySeatShift && !CBZ.touchMode &&
      (!CBZ.CONFIG || CBZ.CONFIG.PASSENGER_SEAT_V1 !== false)) ? "  [G] passenger" : "";
    // a race car needs no card: the start lights are the message
    if (!car._raceCar && !onTwoWheels(car) && g.mode === "city") CBZ.city && CBZ.city.note(helmHint
      ? "At the helm" + worth + "   [SPACE] get up  [V] wheel view"
      : "Driving" + worth + "   [F] out  [C] car style" + seatHint, 1.8);
    return true;
  };
  // Relinquish the lane at the driver's departure, even if the thief aborts.
  // The car keeps its last displayed position. A pending offscreen correction
  // must never rewind it under the two people standing at its door.
  function stopTrafficDriver(car) {
    car.ai = false; car.pullover = 0; car.turning = null;
    car.roadRageTarget = null; car.roadRageT = 0; car._routeDrive = null; car._rrDrive = null;
    car._trafficStep = null; car._acc = 0;
    car.v = car.vx = car.vz = 0;
    car._pullHoldT = car._pullFleeT = 0;
    setBrake(car, false);
    showBoardingCar(car);
  }
  /* THE JACK, AT THE DOOR. A carjack is not "sit down, then they leave":
     the door is pulled, the people in the car answer and get out through it,
     and only THEN do you get in. boarding.js calls this at the end of its
     pull beat; the seat commit (cityEnterVehicle) then skips its own jack. */
  CBZ.cityJackNow = function (car, by, victims) {
    if (!car || car.dead || car.player) return 0;
    wakeCar(car);
    const n = occJack(car, by || (CBZ.city && CBZ.city.playerActor) || null, victims);
    if (car.npcDriver) ejectNpcDriver(car, true);
    car.abandoned = true;
    stopTrafficDriver(car);
    car._jackDone = true;
    return n;
  };
  /* SEATS EMPTIED BY SOMEBODY'S HANDS (city/pullout.js). The player's own
     carjack is the whole car answering a gun (occJack above, cityJackNow);
     this is somebody else at the door: an officer pulling the driver out, a
     carjacker dragging a driver off his seat. Whoever sits in `slot` (an
     occupancy seat, promoted to a real body first, or the carjacker's own
     driver) is put out at his own door. opts.all empties every seat (a
     carjacker does not drive off with the passengers). opts.cop: an arrest,
     so nobody decides anything, they come out with their hands up.
     Otherwise each person makes the same kind of call a jack gets, with no
     player ledger in it (this is not your crime): a man with a gun and the
     nerve draws on the jacker, a scared one bolts, the rest are just out.
     Returns the bodies put out (an array, maybe empty). */
  function pulledReact(p, by) {
    const T = CBZ.cityTraits ? CBZ.cityTraits(p) : null;
    const nerve = T ? T.nerve : (p.aggr == null ? 0.4 : p.aggr);
    const dares = !!p.armed && (CBZ.citySizeUp ? !!CBZ.citySizeUp(p, by) : nerve > 0.6);
    if (dares) return "fight";
    const wasCtl = p.controlled;
    p.controlled = false;
    const scare = CBZ.cityScare ? CBZ.cityScare(p, by, { seat: true, bias: (0.5 - nerve) * 0.3 }) : (nerve < 0.35 ? "bolt" : "hold");
    if (scare !== "bolt") p.controlled = wasCtl;
    return scare === "bolt" ? "flee" : "out";
  }
  CBZ.cityPullOccupant = function (car, slot, by, opts) {
    opts = opts || {};
    const out = [];
    if (!car || car.dead) return out;
    wakeCar(car);
    slot = slot || "driver";
    const all = !!opts.all;
    if (all && !opts.cop && by && slot === "driver" && car.armoredTruck && car.npcDriver?.armoredGuard && !car.npcDriver.dead) {
      CBZ.cityJackNow(car, by, out);
      return out;
    }
    let driverOut = false;
    const dead = SEATS() && SEATS().bodyIn(car, slot);
    if (dead && dead.dead && takeOut(car, slot)) driverOut = slot === "driver";
    if (car.occ && occOn()) {
      const seats = car.occ.seats;
      for (const st of seats.slice()) if (!st.ped && SEATS().there(car, st)) CBZ.carSeatTake(car, st);      // (the others too: with nobody driving it the painted ones would be gone)
      atHome(car);
      if (CBZ.cityPoliceCrewPulled && CBZ.cityPoliceCrewPulled(car, by, out)) { car.abandoned = true; stopTrafficDriver(car); return out; }
      for (let i = 0; i < seats.length; i++) {
        const st = seats[i];
        if ((!all && st.slot !== slot) || !st.ped || st.gone || st.ped.dead || SEATS().sitter(car, st.slot) !== st.ped) continue;
        const p = st.ped;
        const kind = opts.cop ? "freeze" : pulledReact(p, by);
        st.react = kind === "out" ? "freeze" : kind;
        p._occLastReact = st.react;
        if (st.slot === "driver") driverOut = true;
        const pulled = st.slot === slot;
        occStepOut(car, st, { state: kind === "flee" ? "flee" : "walk", keepTarget: kind === "flee", stumble: true, victim: pulled, fast: pulled });
        if (kind === "fight" && by) {
          occDraw(p);
          p.rage = by; p.alarmed = Math.max(p.alarmed || 0, 8); p.aggr = Math.max(p.aggr || 0, 0.75);
        } else if (kind === "flee") {
          p.fear = Math.max(p.fear || 0, 9); p.alarmed = Math.max(p.alarmed || 0, 7);
          if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(p.pos.x, p.pos.z, 0.8);
        } else {
          if (opts.cop) occHandsUp(p, 5);
          p.fear = Math.max(p.fear || 0, 8);
        }
        out.push(p);
      }
    }
    if (SEATS() && SEATS().sitter(car, slot) && takeOut(car, slot, out) && slot === "driver") driverOut = true;
    if (all && car.npcDriver) { const p = car.npcDriver; ejectNpcDriver(car, slot === "driver"); driverOut = true; if (out.indexOf(p) < 0) out.push(p); }
    if (driverOut) {
      // nobody at the wheel: the car is where it stopped, door open
      car.abandoned = true;
      stopTrafficDriver(car);
    }
    return out;
  };
  CBZ.cityExitVehicle = function () {
    const P = CBZ.player, car = P._vehicle;
    // WHICH DOOR YOU CAME OUT OF: your seat's own (city/carseats.js), read
    // BEFORE the state is torn down. A rider in somebody else's car (an NPC at
    // the wheel, city/passengerseat.js cityRideVehicle) leaves the car to its
    // driver: it is not parked, not stopped, not demoted — he drives on.
    const seat = car ? playerSeatOf(car) : null;
    const paxSide = !!(CBZ.cityPaxAboard && car && CBZ.cityPaxAboard(car));
    const npcRide = !!(car && CBZ.cityPaxNpcRide && CBZ.cityPaxNpcRide(car));
    P.driving = false; P._vehicle = null;
    if (car && CBZ.carSeats) CBZ.carSeats.releaseRef(car, P);
    if (CBZ.carAudio) CBZ.carAudio.stop();    // key off — the engine voice dies with the seat
    if (car && !npcRide) liftWheels(car);
    if (car && !npcRide) {
      car.player = false; car.v = 0; car.vx = car.vz = 0; car.ai = false;
      car._playerLeft = true;             // nobody steers it now: a hit shoves it (order-37 slide)
      car._pitch = car._roll = 0;
      setBrake(car, false);               // parked — foot's off the pedal
      if (car.group) car.group.rotation.set(0, car.heading, 0);   // drop the weight-transfer lean
      if (CBZ.cityDemotePlayerCar) CBZ.cityDemotePlayerCar(car);
    }
    releaseDriver();          // unfold, un-scale, give the head back
    CBZ.playerChar.group.visible = true;
    if (car) {
      // The car's local +X is (cos h, -sin h) — its LEFT flank, the driver's
      // door; local +Z is (sin h, cos h). You stand clear of YOUR door.
      const D = seat && seat.doorId && CBZ.carSeats ? CBZ.carSeats.door(car, seat.doorId) : null;
      const h = car.heading || 0;
      const side = D ? D.side : (paxSide ? -1 : 1);
      const lx = D ? side * (Math.abs(D.x) + 0.7) : side * 1.6, lz = D ? D.zc : 0;
      // ON THE GROUND THERE: the floor at the door, not y = 0 (a race car
      // stands on 24 degrees of banking: the door side is up to 0.7 m off the
      // car's own height; a car on a ramp or a deck is not at sea level)
      const ex = car.pos.x + lx * Math.cos(h) + lz * Math.sin(h), ez = car.pos.z - lx * Math.sin(h) + lz * Math.cos(h);
      P.pos.set(ex, doorGround(car, ex, ez), ez);
      P.grounded = true; P.vy = 0;
      CBZ.playerChar.group.position.copy(P.pos);
    }
    if (CBZ.cityPaxRelease) CBZ.cityPaxRelease(car);
  };
  /* Is somebody OTHER than the player driving this car right now? The
     ambient driver in its occupancy seat, a carjacker, a companion on an
     errand. Used to decide what a passenger door means (ride, not theft). */
  CBZ.carNpcDriven = function (car) {
    return !!(car && !car.dead && !car.player && SEATS() && SEATS().wheel(car));
  };

  function anyWitness(x, z, r) {
    const r2 = r * r;
    for (const p of CBZ.cityPeds) { if (p.dead || p.vendor) continue; const dx = p.pos.x - x, dz = p.pos.z - z; if (dx * dx + dz * dz < r2) return true; }
    for (const c of CBZ.cityCops) { if (c.dead) continue; const dx = c.pos.x - x, dz = c.pos.z - z; if (dx * dx + dz * dz < r2) return true; }
    for (const m of (CBZ.cityMedics || [])) { if (!m || m.dead) continue; const dx = m.pos.x - x, dz = m.pos.z - z; if (dx * dx + dz * dz < r2) return true; }
    return false;
  }
  function copNear(x, z, r) {
    const r2 = r * r;
    for (const c of CBZ.cityCops) { if (c.dead) continue; const dx = c.pos.x - x, dz = c.pos.z - z; if (dx * dx + dz * dz < r2) return c; }
    return null;
  }

  // (the old dedicated F-to-enter/exit binding is GONE: car enter/boost/jack/
  //  step-out are option records in the interaction registry now — see
  //  city/interact.js "vehicle" / "vehicle:inside" registrations. One context
  //  system, every verb visible before you press it.)

  // ---- per-car DYNAMICS, derived from the model + how wrecked it is ---------
  // GTA-style arcade handling: a body type sets the base feel (a coupe darts,
  // an SUV/pickup is heavy & numb), the model's rarity (s) scales top speed +
  // grunt, and accumulated DAMAGE (engine HP) eats accel/grip/top-speed and
  // adds a bent-axle pull so a beat-up car drives like a beat-up car.
  // how its metal behaves: its own way if it has one (crashphys.js BODY own), else its kind's
  // (once a car: a crash, a push and a wheel's weight all ask it)
  function metalOf(car) { if (!car) return "sedan"; if (car._mk && car._mkOf === car.model) return car._mk; car._mkOf = car.model; return car._mk = ownMetal(car.model) || bodyKind(car); }
  function bodyKind(car) {
    if (car._bk) return car._bk;
    car._bk = modelBodyKind(car.model); return car._bk;
  }
  // what state it is in, for whoever looks at it: the chop shop's own sheet
  // (city/carworth.js), so the word on the card is the word on the price
  function vehicleCondition(car) {
    const L = car && CBZ.chopShop ? CBZ.chopShop.sheet(car) : null, pct = L ? L.pct : 1;
    return { pct: pct, label: CBZ.carWorth ? CBZ.carWorth.word(pct, !!(car && car._onFire)) : "clean", valueMul: Math.max(0.05, Math.pow(pct, 1.5) * (car && car._onFire ? 0.5 : 1)), sheet: L };
  }
  CBZ.cityVehicleCondition = vehicleCondition;

  // ---- WHAT IS UNDER IT: city/groundgrip.js, the one table and the one answer
  const TARMAC = { kind: "asphalt", mul: 1, roll: 0, soft: 1, slide: 0.8, dig: 0, wet: 0 };          // (a page without that file)
  function surfaceGripMul(car) { return CBZ.ground ? CBZ.ground.under(car) : TARMAC; }
  CBZ.cityCarSurfaceGrip = surfaceGripMul;

  // WHAT IS WRONG WITH IT, FOR WHOEVER DRIVES IT: crashphys.js's one table, read
  // from the motor, the parts a crash broke and the tyres that are flat
  function hurtOf(car, out) { const L = car.loadKg || 0; return CP.drive(car.engineHp == null ? 100 : car.engineHp, car._parts || null, car._flats | 0, out, L > 0 ? L / Math.max(300, carKg(car) - L) : 0, !!(car.mods && car.mods.runflat)); }
  CBZ.carDrive = function (car, out) { return hurtOf(car, out || {}); };                   // { power, top, gripF, gripR, brake, pull, drag, lock, shake }
  CBZ.carBroken = function (car) { return CP.partsOf(car); };                              // the parts themselves (the chop shop, the police report)

  /* HOW FAST CARS REALLY ARE. The tops below are real ones (a van 85 mph, an old saloon 109, the
     Kanzler 145, the Furia 192). They used to be half of that, and everything hung on it: to hold a
     van at 52 the chassis dragged it with six times real air and squeezed five gears under it, so it
     could not climb and lifting your foot was a brake. Gears, drag and pull are the real car's now.
     TOP_SHARE is the one thing held back: beyond TOP_FREE a car is governed to this share of what it
     could do, until somebody has driven them on a phone at speed. 1 = the real numbers. (The dial on
     the glass, systems/touch_vehicle.js, ends at 160: it needs to go on to 220 then.) */
  const TOP_SHARE = 0.85, TOP_FREE = 49;           // m/s: 110 mph
  function carDynamics(car, as) {
    const bk = bodyKind(car);
    const rarity = car.model ? Math.max(0, Math.min(1, car.model.rarity || 0)) : 0.35;
    // Base profile per body type. Wheelbase + steering lock feed a bicycle-model
    // yaw approximation; drag/rolling resistance control coast-down separately
    // from braking, so letting off the throttle no longer feels like braking.
    // GTA vehicle-class feel — super/sports grip + accel high, muscle grunty but
    // loose-tailed, SUV/van/pickup heavy & numb with weaker brakes.
    let accel = 30, top = 48, turn = 2.5, grip = 7.0, brake = 30;
    let wheelbase = 2.62, steerLock = 0.56, drag = 0.0065, rolling = 1.15;
    if (bk === "coupe") { accel = 38.6; top = 63.4; turn = 3.0; grip = 9.4; brake = 38; }
    else if (bk === "muscle") { accel = 39.2; top = 50; turn = 2.45; grip = 6.9; brake = 30; }   // fast in a line, tail steps out
    else if (bk === "sedan") { accel = 32; top = 50.4; turn = 2.6; grip = 7.4; brake = 32; }
    else if (bk === "suv") { accel = 25.5; top = 46.5; turn = 2.1; grip = 7.3; brake = 28.6; }
    else if (bk === "pickup") { accel = 25.4; top = 50.6; turn = 2.0; grip = 8.3; brake = 28.3; }
    else if (bk === "van") { accel = 25.3; top = 47.6; turn = 1.85; grip = 7.7; brake = 26.9; }
    else if (bk === "semi") { accel = 14; top = 41; turn = 1.05; grip = 3.6; brake = 11; }
    else if (bk === "truck") { accel = 18; top = 42; turn = 1.35; grip = 4.2; brake = 17; }
    else if (bk === "hatch") { accel = 23.2; top = 51.5; turn = 2.85; grip = 7.2; brake = 31; wheelbase = 2.42; steerLock = 0.6; }
    if (bk === "coupe") { wheelbase = 2.48; steerLock = 0.58; drag = 0.0055; rolling = 0.9; }
    else if (bk === "muscle") { wheelbase = 2.78; steerLock = 0.52; rolling = 1.05; }
    else if (bk === "suv") { wheelbase = 2.9; steerLock = 0.48; drag = 0.008; rolling = 1.4; }
    else if (bk === "pickup") { wheelbase = 3.08; steerLock = 0.46; drag = 0.0085; rolling = 1.5; }
    else if (bk === "van") { wheelbase = 3.18; steerLock = 0.44; drag = 0.009; rolling = 1.6; }
    /* THE TURNING CIRCLE IS THE WHOLE CHARACTER OF A TRUCK, and in a bicycle
       model it is `wheelbase / tan(steerLock)` — nothing else. 8.6 m of
       wheelbase against a 0.30 rad lock gives ~28 m, which is a real artic's
       kerb-to-kerb and is why you cannot take a downtown corner in one bite.
       Authoring a small `turn` and leaving the wheelbase at a car's would have
       made it feel sluggish rather than LONG: the yaw rate would be low but the
       swept path still a hatchback's, so the trailer would pivot on its own
       middle and the corner would come out fine. It has to be the geometry. */
    else if (bk === "semi") { wheelbase = 8.6; steerLock = 0.30; drag = 0.0165; rolling = 2.6; }
    // a rigid heavy: a pumper's 4.9 m wheelbase on a 0.40 rad lock is a ~11.5 m
    // turning circle, about what a real custom-cab engine sweeps kerb to kerb
    else if (bk === "truck") { wheelbase = 4.6; steerLock = 0.40; drag = 0.012; rolling = 2.0; }
    // Performance follows the model's market tier, not its visual length. The
    // old use of `s` accidentally made long vans faster than short sports cars.
    top *= 0.88 + rarity * 0.28;
    accel *= 0.9 + rarity * 0.22;
    // WHAT THE BRAKES COST. An old car on thin tyres stood as short as a new one worth twenty of it.
    if (bk === "coupe") accel *= 0.70 + 0.30 * Math.min(1, ((car.model && car.model.value) || 9000) / 22000);          // (looking fast is cheaper than being it)
    if (bk === "sedan" || bk === "hatch" || bk === "coupe" || bk === "suv" || bk === "muscle") brake *= 0.80 + 0.20 * Math.min(1, Math.max(0, ((car.model && car.model.value) || 9000) - 3800) / 26000);
    // the promoted player-car STYLE layers its GTA-class feel on top (a Veyron
    // grips and rockets, a van wallows) so swapping style ([C]) actually drives
    // differently — published by playercars.js as car._playerCarFeel.
    const feel = as || (car.player ? car._playerCarFeel : null);
    let roll = 0.6, drift = 1.0;
    if (feel) {
      accel *= feel.accel; top *= feel.top; turn *= feel.turn; grip *= feel.grip; brake *= feel.brake;
      roll = feel.roll == null ? 0.6 : feel.roll; drift = feel.drift == null ? 1.0 : feel.drift;
      if (feel.wb) wheelbase = feel.wb;
      if (feel.twoWheel) {
        const kind = car.model?.designStyle;
        wheelbase = 1.42;
        roll = 0;
        if (kind === "enduro" || kind === "rally") {
          const trail = kind === "enduro";
          top = trail ? 38 : 48;
          accel = trail ? 32 : 36;
          brake = trail ? 31 : 34;
          steerLock = trail ? 0.66 : 0.60;
          turn = trail ? 3.15 : 2.95;
          grip = trail ? 7.7 : 8.0;
          drift = 1.05;
        }
      }
      // MARINE: a hull doesn't carve like a car — it comes around SLOW and WIDE.
      // FEEL.boat's turn:1.0 is a straight sedan-rate multiplier (playercars.js
      // never branches on `marine` itself — that's this fix), so cut the yaw
      // rate + widen the effective turning circle here instead of in the FEEL
      // table: a long, low steerLock means holding full rudder still sweeps a
      // big arc rather than snapping the bow around like a wheeled steer lock.
      if (feel.marine) { top *= 33 / 48; turn *= 0.5; steerLock *= 0.55; wheelbase *= 1.6; }
    } else {
      if (bk === "coupe") { roll = 0.4; drift = 0.9; }
      else if (bk === "muscle") { roll = 0.7; drift = 1.35; }
      else if (bk === "suv") { roll = 1.1; drift = 1.05; }
      else if (bk === "pickup") { roll = 1.0; drift = 1.05; }
      else if (bk === "van") { roll = 1.3; drift = 1.1; }
      else if (bk === "semi") { roll = 1.5; drift = 1.25; }
      else if (bk === "truck") { roll = 1.35; drift = 1.15; }
    }
    // (what damage does to it is not here: hurtOf, applied to the finished chassis)
    // SURFACE: asphalt is the baseline; dirt/sand/snow/wet tarmac loosen the
    // tires' hold on the road. Sampled here (once per carDynamics call, i.e.
    // once a frame for the driven car) so callers don't each re-derive it.
    const surf = surfaceGripMul(car);
    let adhesion = surf.mul;
    if (feel?.twoWheel) {
      const trail = car.model?.designStyle === "enduro", rally = car.model?.designStyle === "rally";
      if (trail || rally) {
        const snow = surf.kind === "snow" || surf.kind === "packed";
        const loose = snow || surf.kind === "sand" || surf.kind === "grass" || surf.kind === "dirt";
        // Lugged tyres can dig into the surface, but still slip on snow,
        // oil and wet roads. Do not change the ground record for other cars.
        if (loose) adhesion = Math.min(0.94, adhesion * (snow ? trail ? 1.74 : 1.5 : trail ? 1.28 : 1.18));
      }
    }
    grip *= adhesion;                    // (how it drags and how it slides there: cardyn.js reads the same record)
    /* SLIPSTREAM. `_draft` (0..1) is written by racedrivers.js's one sweep over
       every car on track — the AI field AND this one — so the tow down a
       straight is symmetric and there is no second aero model living in the
       player's loop. Outside a race nothing writes it and this is a no-op. */
    if (car._draft > 0) {
      const gain = CBZ.DRAFT_TOP_GAIN == null ? 0.10 : CBZ.DRAFT_TOP_GAIN;
      top *= 1 + car._draft * gain;
      accel *= 1 + car._draft * 0.18;
      drag *= 1 - car._draft * 0.35;      // it is a DRAG reduction; say so
    }
    const stand = CP && !(feel && (feel.twoWheel || feel.marine)) ? rollOf(car) : null;                // how high its middle is and how wide it stands: the rollover's own numbers
    return { accel, top, turn, grip, brake, roll, drift, wheelbase, steerLock, drag, rolling, surfMul: adhesion, surfKind: surf.kind, ground: surf, h: stand ? stand.h : 0, limit: top > TOP_FREE ? Math.max(TOP_FREE, top * TOP_SHARE) : 0, t: stand ? stand.t : 0 };
  }
  /* WHAT A CAR CAN DO, whoever drives it (city/police.js: a chase is by what the cars are, not by a number):
     top, m/s; pull(v), m/s2 with the foot down; brake, m/s2. The same chassis numbers you drive on. */
  CBZ.cityCarPerf = function (car) {
    const k = car.group && car.group.userData && car.group.userData.carStyle; if (car._perf && car._perf.k === k) return car._perf;
    const D = carDynamics(car, CBZ.cityFeelFor ? CBZ.cityFeelFor(k) : null), e = 0.30 * D.accel; return (car._perf = { k: k, top: D.top, engine: e, brake: Math.min(10, 0.40 * D.brake), pull: function (v) { return e * Math.max(0, 1 - 0.8 * v / D.top) * (v >= D.top ? 0 : 1); } });
  };
  const NO_DIMS = { width: 2, length: 4.4, wheelbase: 2.7 };
  function vehicleDims(car) {
    return (car && (car._visualDims || car.dims)) || NO_DIMS;
  }
  /* WHICH VOICE (systems/carsound.js): the engine that lies under its lid says it (enginebay.js kindOf), a car
     with a file of its own says it itself, a motorcycle by what it is built as. */
  const VOICE = { i4: "sedan", v6: "v6", v8: "truck", v8c: "muscle", i6: "diesel", midi6: "diesel", flat6: "flat6", mid8: "sports", mid12: "v12", mid12g: "hyper", v12: "hush", v12c: "spyder", v8t: "massif", i8: "eight", ev: "ev" };
  CBZ.carVoice = engineFlavor;
  function engineFlavor(car) {
    const feel = car._playerCarFeel, cls = feel && feel.class, u = car.group && car.group.userData;
    if (cls === "motorcycle") return /chopper|cruiser|bobber|scrambler/i.test((car.model && (car.model.name + " " + (car.model.designStyle || ""))) || "") ? "twin" : "bike";
    const own = CBZ.carHero && u && CBZ.carHero[u.carStyle]; if (own && own.voice) return own.voice;
    const kind = CBZ.engineBay && CBZ.engineBay.kindOf ? CBZ.engineBay.kindOf(car) : null; if (kind && VOICE[kind]) return kind === "v8" && cls === "sports" ? "muscle" : VOICE[kind];
    if (cls === "super" || cls === "sports") return "sports";
    if (cls === "muscle" || cls === "lowrider") return "muscle";
    if (cls === "suv" || cls === "van" || cls === "boat" || cls === "helicopter") return "truck";
    const bk = bodyKind(car); return bk === "coupe" ? "sports" : bk === "muscle" ? "muscle" : /^(suv|pickup|van)$/.test(bk) ? "truck" : /^(semi|truck)$/.test(bk) ? "diesel" : "sedan";
  }
  // what it is doing, for the ear (one record, filled every driven frame)
  const _snd = {};
  function hear(car, S, D, voice) {
    const n = _snd, G = D.ground || {}, nm = (car.model && car.model.name) || ""; n.voice = voice; n.rev = 0.06 + S.rpm * 0.9; n.throttle = S.throttleOut; n.shifted = S.shifted; n.gear = S.gear; n.v = Math.hypot(S.vx, S.vy);
    n.skid = S.squeal; n.scrape = car._scrapeAmt || 0; n.air = !!(car._airborne || car._offGround); n.ground = G.on || "asphalt"; n.wet = G.wet || 0;
    if (car._sndTone == null) { let h = 7; for (let i = 0; i < nm.length; i++) h = (h * 31 + nm.charCodeAt(i)) % 9973; car._sndTone = 0.96 + (h % 100) / 1250; } n.tone = car._sndTone;      // no two models quite alike
    const u = car.group && car.group.userData; n.open = (car._playerCarFeel && car._playerCarFeel.twoWheel) || (u && u.carVisual && u.carVisual.userData.partCtx && u.carVisual.userData.partCtx.open) ? 1 : car._parts && car._parts.roof > 0.6 ? 0.6 : 0;
    return n;
  }
  // THE GEARBOX lives in city/cardyn.js now (gear points, per-gear torque
  // bands, the auto box with its upshift torque cut) — one owner, read by the
  // chassis step and the engine voice alike. modshop.js's Stage N still
  // reshapes a copy of the base table into car._perfGearTorque.
  CBZ.cityGearTorqueBase = CBZ.carDyn ? CBZ.carDyn.GEAR_TORQUE : null;
  /* ==VEHCOL:BEGIN== ----------------------------------------------------
     THE CAR IS A BOX. Until now the wall resolver treated every vehicle as a
     CIRCLE ~1.2 m across plus a smaller circle poked out at the nose. A 16 m
     semi was a 1.6 m disc with a nub: its flanks and tail went straight
     through walls, and on a diagonal the nose disc caught corners the body
     never touched (the phantom stop). The anti-tunnel sweep only ran for
     steps under 12 m, at most 8 samples, resolving the same discs.

     Now the body is its own oriented rectangle (vehicleDims: the SAME
     width/length every other system reads — no second set of numbers)
     tested against each collider box (AABB, or the oriented {cx,cz,hw,hd,yaw}
     body physics.js stores for diagonal chords) by the separating-axis
     theorem on the four face normals. Deepest contact is resolved first,
     up to four passes. Every contact reports a normal and a contact POINT,
     so crash damage lands where the metal met the wall (front / flank /
     rear) and an off-centre clip yaws the car.

     PURE: nothing in this block touches THREE, CBZ or the scene, so
     tools/test-vehicle-collide.mjs loads exactly this text in a node vm. */
  const VC = (function () {
    // A box: centre, right axis u (local +x), forward axis f (local +z),
    // half-width hw along u, half-length hl along f. For a car u/f come from
    // heading exactly as THREE's rotation.y lays them: right (cos h, -sin h),
    // forward (sin h, cos h) — the same frame physics.js's OBB colliders use.
    function box() { return { cx: 0, cz: 0, ux: 1, uz: 0, fx: 0, fz: 1, hw: 1, hl: 1 }; }
    function setCarBox(B, x, z, heading, hw, hl) {
      const s = Math.sin(heading || 0), c = Math.cos(heading || 0);
      B.cx = x; B.cz = z; B.ux = c; B.uz = -s; B.fx = s; B.fz = c; B.hw = hw; B.hl = hl;
      return B;
    }
    function setColliderBox(B, col) {
      if (col.yaw) {
        const s = Math.sin(col.yaw), c = Math.cos(col.yaw);
        B.cx = col.cx; B.cz = col.cz; B.ux = c; B.uz = -s; B.fx = s; B.fz = c;
        B.hw = col.hw; B.hl = col.hd;
      } else {
        B.cx = (col.minX + col.maxX) * 0.5; B.cz = (col.minZ + col.maxZ) * 0.5;
        B.ux = 1; B.uz = 0; B.fx = 0; B.fz = 1;
        B.hw = (col.maxX - col.minX) * 0.5; B.hl = (col.maxZ - col.minZ) * 0.5;
      }
      return B;
    }
    function radiusOn(B, ax, az) {
      const a = B.ux * ax + B.uz * az, b = B.fx * ax + B.fz * az;
      return B.hw * (a < 0 ? -a : a) + B.hl * (b < 0 ? -b : b);
    }
    // is the collider inside the body's vertical band? (physics.js's gate,
    // verbatim: a box with y0 is skipped when the body is wholly below or
    // wholly above it; undefined feet/head = every collider full-height)
    function inBand(col, feet, head) {
      return col.y0 == null || !(head <= col.y0 || feet >= col.y1);
    }
    /* SAT on the four face normals. Returns penetration depth (> 0 overlap,
       <= 0 separated) and fills out.{nx,nz} = the direction to move A out,
       out.own = 0 when the axis is A's face, 1 when it is B's.
       REF SIDE: when useRef is set the push side on each axis is chosen by
       where A's centre WAS (refX,refZ — last frame's resolved position), not
       where it is now. A body that got half-way through a thin wall is sent
       BACK the way it came, never popped out the far side. B's own faces are
       tried first and A's must beat them by 1 cm, so a car flush on a wall
       reads the wall's normal, not its own flank's. */
    function sat(A, B, useRef, refX, refZ, out) {
      let best = Infinity, bnx = 0, bnz = 0, own = 1;
      const dx = A.cx - B.cx, dz = A.cz - B.cz;
      const rx = useRef ? refX - B.cx : dx, rz = useRef ? refZ - B.cz : dz;
      for (let k = 0; k < 4; k++) {
        const ax = k === 0 ? B.ux : k === 1 ? B.fx : k === 2 ? A.ux : A.fx;
        const az = k === 0 ? B.uz : k === 1 ? B.fz : k === 2 ? A.uz : A.fz;
        const d = dx * ax + dz * az;
        const sr = rx * ax + rz * az;
        const s = sr > 0 ? 1 : (sr < 0 ? -1 : (d >= 0 ? 1 : -1));
        const pen = radiusOn(A, ax, az) + radiusOn(B, ax, az) - s * d;
        if (pen <= 0) { out.pen = pen; return pen; }
        const kOwn = k < 2 ? 1 : 0;
        if (kOwn === 1 ? pen < best : pen < best - 0.01) { best = pen; bnx = ax * s; bnz = az * s; own = kOwn; }
      }
      out.pen = best; out.nx = bnx; out.nz = bnz; out.own = own;
      return best;
    }
    /* Contact point for a SAT result, AFTER A has been pushed clear (so the
       two faces coincide). The incident box is the one whose vertex is
       deepest along the contact normal; if two of its vertices tie (a flank
       flush on a face) the edge is clipped to the reference face's extent
       and the midpoint taken — a truck's flank on a short wall stub reports
       the stub, not the middle of the truck. */
    function contact(A, B, nx, nz, own, out) {
      // own 1: B's face is the reference, A's corners are incident (deepest along -n)
      // own 0: A's face is the reference, B's corners are incident (deepest along +n)
      const I = own === 1 ? A : B, R = own === 1 ? B : A, sg = own === 1 ? -1 : 1;
      const tx = -nz, tz = nx;
      let m = -Infinity, m2 = -Infinity, t1 = 0, t2 = 0;
      for (let i = 0; i < 4; i++) {
        const su = (i & 1) ? 1 : -1, sf = (i & 2) ? 1 : -1;
        const vx = I.cx + I.ux * I.hw * su + I.fx * I.hl * sf;
        const vz = I.cz + I.uz * I.hw * su + I.fz * I.hl * sf;
        const depth = sg * (vx * nx + vz * nz), t = vx * tx + vz * tz;
        if (depth > m) { m2 = m; t2 = t1; m = depth; t1 = t; }
        else if (depth > m2) { m2 = depth; t2 = t; }
      }
      let tc = t1;
      if (m - m2 < 0.05) {
        const rc = R.cx * tx + R.cz * tz, rr = radiusOn(R, tx, tz);
        let lo = t1 < t2 ? t1 : t2, hi = t1 < t2 ? t2 : t1;
        if (lo < rc - rr) lo = rc - rr;
        if (hi > rc + rr) hi = rc + rr;
        tc = lo <= hi ? (lo + hi) * 0.5 : (t1 + t2) * 0.5;
      }
      // the reference face's plane along n
      const face = own === 1 ? (B.cx * nx + B.cz * nz) + radiusOn(B, nx, nz)
                             : (A.cx * nx + A.cz * nz) - radiusOn(A, nx, nz);
      out.px = tx * tc + nx * face; out.pz = tz * tc + nz * face;
      return out;
    }
    const _B = box(), _s = { pen: 0, nx: 0, nz: 0, own: 1 }, _bs = { pen: 0, nx: 0, nz: 0, own: 1 };
    const SLOP = 0.004;                     // leave a hair of air so a flush car is not "in" next frame
    /* Deepest-first world resolve. cols[0..n) are pre-filtered (band, self,
       null boxes). A is moved in place. hit (optional) gets the FIRST (i.e.
       deepest) contact: {count, nx, nz, px, pz, pen, col}. Returns the total
       push length. Up to `passes` (<= 4) rounds: each round finds the single
       deepest overlap among all candidates and resolves only that one, so an
       inside corner settles instead of two walls fighting over one push. */
    function resolve(A, cols, n, useRef, refX, refZ, hit, passes) {
      const ox = A.cx, oz = A.cz;
      if (hit) hit.count = 0;
      const P = passes || 4;
      for (let pass = 0; pass < P; pass++) {
        const aex = radiusOn(A, 1, 0), aez = radiusOn(A, 0, 1);
        let bestPen = 0, bestCol = null;
        for (let i = 0; i < n; i++) {
          const c = cols[i];
          // cheap reject on the conservative AABB every collider carries
          if (c.maxX < A.cx - aex || c.minX > A.cx + aex || c.maxZ < A.cz - aez || c.minZ > A.cz + aez) continue;
          setColliderBox(_B, c);
          const pen = sat(A, _B, useRef, refX, refZ, _s);
          if (pen > bestPen) { bestPen = pen; bestCol = c; _bs.nx = _s.nx; _bs.nz = _s.nz; _bs.own = _s.own; }
        }
        if (!bestCol) break;
        const push = bestPen + SLOP;
        A.cx += _bs.nx * push; A.cz += _bs.nz * push;
        if (hit) {
          if (hit.count === 0) {
            setColliderBox(_B, bestCol);
            contact(A, _B, _bs.nx, _bs.nz, _bs.own, hit);
            hit.nx = _bs.nx; hit.nz = _bs.nz; hit.pen = bestPen; hit.col = bestCol;
          }
          hit.count++;
        }
      }
      const mx = A.cx - ox, mz = A.cz - oz;
      return Math.sqrt(mx * mx + mz * mz);
    }
    function overlapsAny(A, cols, n, skipStamp) {
      const aex = radiusOn(A, 1, 0), aez = radiusOn(A, 0, 1);
      for (let i = 0; i < n; i++) {
        const c = cols[i];
        if (skipStamp && c._vcSkip === skipStamp) continue;
        if (c.maxX < A.cx - aex || c.minX > A.cx + aex || c.maxZ < A.cz - aez || c.minZ > A.cz + aez) continue;
        setColliderBox(_B, c);
        if (sat(A, _B, false, 0, 0, _s) > 1e-3) return true;
      }
      return false;
    }
    /* CONTINUOUS: walk A (fixed orientation) from (x0,z0) to (x1,z1) and
       return the fraction t of the FIRST touch (binary-refined), or -1 if the
       path is clear. Sample spacing is 1.6x the box's own radius along the
       motion, so no collider of any thickness fits between two samples —
       a car going sideways samples tighter than one going forward. Up to 16
       samples, no upper distance cap: 60 m/s at 10 fps is 6 m a step and is
       still swept. Colliders the box ALREADY overlaps at the start are left
       to the endpoint resolve (sweeping them would pin the car at t=0). */
    let _stamp = 0;
    function sweep(A, x0, z0, x1, z1, cols, n) {
      const dx = x1 - x0, dz = z1 - z0, dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < 1e-6 || !n) return -1;
      const mx = dx / dist, mz = dz / dist;
      const spacing = Math.max(0.2, 1.6 * radiusOn(A, mx, mz));
      const steps = Math.min(16, Math.ceil(dist / spacing));
      const sx = A.cx, sz = A.cz;
      const stamp = ++_stamp;
      A.cx = x0; A.cz = z0;
      {
        const aex = radiusOn(A, 1, 0), aez = radiusOn(A, 0, 1);
        for (let i = 0; i < n; i++) {
          const c = cols[i];
          if (c.maxX < x0 - aex || c.minX > x0 + aex || c.maxZ < z0 - aez || c.minZ > z0 + aez) continue;
          setColliderBox(_B, c);
          if (sat(A, _B, false, 0, 0, _s) > 1e-3) c._vcSkip = stamp;
        }
      }
      let tHit = -1, tLo = 0;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        A.cx = x0 + dx * t; A.cz = z0 + dz * t;
        if (overlapsAny(A, cols, n, stamp)) { tHit = t; break; }
        tLo = t;
      }
      if (tHit >= 0) {
        for (let k = 0; k < 7; k++) {
          const tm = (tLo + tHit) * 0.5;
          A.cx = x0 + dx * tm; A.cz = z0 + dz * tm;
          if (overlapsAny(A, cols, n, stamp)) tHit = tm; else tLo = tm;
        }
      }
      A.cx = sx; A.cz = sz;
      return tHit;
    }
    /* WALL IMPULSE for a rigid box with unit mass: v (m/s), w (rad/s, the
       heading rate: +w swings the nose toward +x at heading 0), contact lever
       r = contact - centre, normal n OUT of the wall. Restitution e on the
       normal speed, Coulomb friction mu on the tangential. The yaw comes out
       of the same impulse (lever x normal / inertia), so a square hit on the
       bumper centre does not spin and a corner clip does. Writes out.{vx,vz,
       w,vn} (vn = speed INTO the wall before the hit, 0 if separating). */
    function impulse(vx, vz, w, rx, rz, nx, nz, hw, hl, e, mu, out) {
      const I = (4 * hw * hw + 4 * hl * hl) / 12;       // box inertia per unit mass
      // point velocity: v + w x r, where w x r = w * (rz, -rx) in this frame
      const pvx = vx + w * rz, pvz = vz - w * rx;
      const vn = pvx * nx + pvz * nz;
      out.vx = vx; out.vz = vz; out.w = w; out.vn = 0;
      if (vn >= 0) return out;
      const kn = nx * rz - nz * rx;
      const jn = -(1 + e) * vn / (1 + kn * kn / I);
      let tvx = pvx - nx * vn, tvz = pvz - nz * vn;
      const vt = Math.sqrt(tvx * tvx + tvz * tvz);
      let jt = 0, tx = 0, tz = 0;
      if (vt > 1e-4) {
        tx = tvx / vt; tz = tvz / vt;
        const kt = tx * rz - tz * rx;
        jt = -Math.min(mu * jn, vt / (1 + kt * kt / I));
      }
      const Jx = nx * jn + tx * jt, Jz = nz * jn + tz * jt;
      out.vx = vx + Jx; out.vz = vz + Jz;
      out.w = w + (Jx * rz - Jz * rx) / I;
      out.vn = -vn;
      return out;
    }
    /* ONE STEP of the world contact, the sequence collideVehicle runs:
       A sits at this frame's integrated position; (ax,az) is last frame's
       resolved position when `anchored`. Every caller integrates FIRST and
       only then asks, so a fast frame can carry the body clean past a
       bollard, a signal pole or a guardrail with both ends outside it — so
       sweep the box from the anchor (any step over a quarter of the half-
       width), stop it at the first touch, resolve THAT contact, spend the
       rest of the step sliding along the face (the into-wall part of the
       remainder is dropped, the along-wall part kept), then resolve the
       endpoint deepest-first with the push side taken from the anchor.
       hit gets the FIRST contact of the step (the one the crash is about). */
    function move(A, anchored, ax, az, cols, n, hit, sweepOn) {
      if (hit) hit.count = 0;
      if (anchored && sweepOn) {
        const dx = A.cx - ax, dz = A.cz - az, dist = Math.sqrt(dx * dx + dz * dz);
        if (dist > A.hw * 0.25) {
          const ex = A.cx, ez = A.cz;
          const t = sweep(A, ax, az, ex, ez, cols, n);
          if (t >= 0) {
            A.cx = ax + dx * t; A.cz = az + dz * t;
            resolve(A, cols, n, true, ax, az, hit, 4);
            if (hit && hit.count) {
              let rx = dx * (1 - t), rz = dz * (1 - t);
              const rn = rx * hit.nx + rz * hit.nz;
              if (rn < 0) { rx -= hit.nx * rn; rz -= hit.nz * rn; }
              A.cx += rx; A.cz += rz;
            }
          }
        }
      }
      if (hit && hit.count) {
        // the sweep owns the step's first contact; the endpoint only adds passes
        const c0 = hit.count, nx = hit.nx, nz = hit.nz, px = hit.px, pz = hit.pz, pen = hit.pen, col = hit.col;
        resolve(A, cols, n, anchored, ax, az, hit, 4);
        const extra = hit.count;
        hit.nx = nx; hit.nz = nz; hit.px = px; hit.pz = pz; hit.pen = pen; hit.col = col;
        hit.count = c0 + extra;
      } else {
        resolve(A, cols, n, anchored, ax, az, hit, 4);
      }
      return A;
    }
    return { box, setCarBox, setColliderBox, radiusOn, inBand, sat, contact, resolve, sweep, overlapsAny, impulse, move };
  })();
  CBZ._vehCol = VC;
  /* ==VEHCOL:END== */
  function wallRadius(car) {
    const d = vehicleDims(car);
    return Math.max(1.05, Math.min(1.6, d.width * 0.58));
  }
  const _agroundN = { x: 0, z: 0 };        // scratch for the aground shore normal

  /* ---- THE HEIGHT GATE A CAR NEVER HAD ---------------------------------
     THE OWNER'S BUG, AND IT IS ONLY A BUG WHEN YOU DRIVE. Every call below
     used to be CBZ.collide(pos, radius) with NO feetY/headY, and physics.js
     is explicit about what that means: "Omit both args and EVERY collider
     acts full-height". Height-gated boxes are how this game draws anything
     you are meant to pass UNDER or OVER — gantry beams, balconies, canopies,
     upper-floor window bands, the arena's stand rails twenty metres up, the
     marina travel-lift's 8.7 m cross-beams. On foot they correctly ignore
     you. In a car every one of them was a wall standing in mid-air.

     MEASURED on the shipped world before this change, on the port alone
     (x -220..360, z -920..-480, sampled every 2 m): 68 ground points where a
     car is stopped by geometry that sits ENTIRELY ABOVE ITS ROOF — the worst
     a 16 x 12 m block of open ground you simply cannot drive across. Nothing
     is drawn there at car height because there is nothing there.

     The band is deliberately generous DOWNWARD (0.9 m below the chassis) so
     nothing a car should hit stops catching it: kerbs (y1 0.22), the harbour
     knee-wall (y1 0.55), the breakwater moles that start at y -1.4. Only
     geometry above the roof is released, which is the whole bug.

     The marine special-case above this function exists because of the same
     defect — a boat "crunching to a stop at the dock like it hit a building"
     on the harbour knee-wall — and it is left exactly as it is: it fires on
     open water before any of this runs.

     Revert: CBZ.CONFIG.VEH_HEIGHT_GATE = false (or ?cfg_VEH_HEIGHT_GATE=0). */
  const _span = { feet: 0, head: 0 };
  function wallSpan(car) {
    const C = CBZ.CONFIG || (CBZ.CONFIG = {});
    if (C.VEH_HEIGHT_GATE == null) C.VEH_HEIGHT_GATE = true;
    if (C.VEH_HEIGHT_GATE === false) { _span.feet = undefined; _span.head = undefined; return _span; }
    const base = car.pos.y || 0;
    const h = +vehicleDims(car).height;
    _span.feet = base - 0.9;
    _span.head = base + (isFinite(h) && h > 0.8 ? h : 1.9) + 0.15;
    return _span;
  }
  /* The per-car contact record collideVehicle leaves behind for whoever
     decides what the hit MEANS (the player's crash ladder, the wreck path,
     the lane AI). One object per car, made once, rewritten in place:
       count  0 = no wall this call; else how many resolve passes touched
       nx,nz  the wall normal, OUT of the wall (the direction the car moved)
       px,pz  the contact point on the wall face (where the metal met it)
       pen    depth of the deepest overlap before the push
       f      the collide frame it was written on (stale = not this frame) */
  let _vcFrame = 0;
  CBZ.onUpdate(0.01, function () { _vcFrame++; });
  const _carBox = VC.box();
  const _vcQuery = [];                     // broadphase out (reused)
  const _vcCand = [];                      // filtered candidates (reused)
  const _vcImp = { vx: 0, vz: 0, w: 0, vn: 0 };
  /* GLASS A CAR TOUCHES. Below a slow roll (bumper foam pressing a pane) the
     glass stops the car like any wall; at or above it the pane goes. The
     same for every car: glass does not know who is driving. */
  const GLASS_BREAK_SPD = 1.0;
  const _glassB = VC.box(), _glassS = { pen: 0, nx: 0, nz: 0, own: 1 }, _glassOne = [null];
  // the car's box A (this frame's position) against the pane collider's own
  // box, or anywhere along the swept step from last frame's resolved spot
  function glassTouch(A, c, anchored, ax, az, ox, oz) {
    VC.setColliderBox(_glassB, c);
    if (VC.sat(A, _glassB, false, 0, 0, _glassS) > 0.002) return true;
    if (!anchored || (Math.abs(ox - ax) < 1e-4 && Math.abs(oz - az) < 1e-4)) return false;
    _glassOne[0] = c;
    const t = VC.sweep(A, ax, az, ox, oz, _glassOne, 1);
    _glassOne[0] = null;
    return t >= 0;
  }
  function carTravelDir(car, out) {
    const vx = car.vx || 0, vz = car.vz || 0, vl = Math.hypot(vx, vz);
    if (vl > 0.05) { out.x = vx / vl; out.z = vz / vl; return out; }
    const h = car.heading || 0, sg = (car.v || 0) < 0 ? -1 : 1;
    out.x = Math.sin(h) * sg; out.z = Math.cos(h) * sg;
    return out;
  }
  const _glassDir = { x: 0, z: 1 };
  // burst the one pane, struck where the car's centre line meets it, at body
  // height, shards carried the way the car was going
  function smashPane(car, gp, ox, oz, carSpd) {
    const yc = gp.yc != null ? gp.yc : 1, ys = gp.ys != null ? gp.ys : 0;
    const t = Math.max(-gp.hw, Math.min(gp.hw, (ox - gp.x) * yc - (oz - gp.z) * ys));
    const h = +vehicleDims(car).height;
    const bodyY = (car.pos.y || 0) + (isFinite(h) && h > 0.8 ? h : 1.5) * 0.45;
    const d = carTravelDir(car, _glassDir);
    CBZ.cityBreakPane(gp, {
      x: gp.x + yc * t, y: Math.max(gp.y - gp.hh, Math.min(gp.y + gp.hh, bodyY)), z: gp.z - ys * t,
      dx: d.x, dz: d.z, power: Math.min(2.2, 0.9 + carSpd * 0.12),
    }, { directPlayer: !!car.player });
  }
  /* A HARD CRASH breaks the glass the crushed front reaches: panes inside the
     car's own footprint pushed out by how far the front folds past the
     bumper line (the hood riding up into a shop window, the body wrapping a
     pillar), at body height — colliderless window panes included. Nothing up
     the facade, nothing metres along it, nothing when what it hit was a pole
     or another car with no glass at the body. (cx,cz) = the car's centre
     where it met the wall; (dx,dz) = into the wall. */
  function crushGlass(car, cx, cz, catastrophic, dx, dz, vIn) {
    if (!CBZ.cityShatterBox) return 0;
    const d = vehicleDims(car);
    const hw = Math.max(0.3, (+d.width || 2) * 0.5), hl = Math.max(hw, (+d.length || 4.4) * 0.5);
    const fold = catastrophic ? 0.45 : 0.25;
    const h = +d.height, base = car.pos.y || 0;
    const top = base + (isFinite(h) && h > 0.8 ? h : 1.5) + (catastrophic ? 0.3 : 0.1);
    return CBZ.cityShatterBox(cx, cz, car.heading || 0, hw + fold, hl + fold, base + 0.1, top, {
      dx: dx, dz: dz, power: Math.min(2.2, 0.9 + (vIn || 0) * 0.06), directPlayer: !!car.player,
    });
  }
  const _postB = VC.box(), _postHit = { count: 0, nx: 0, nz: 0, px: 0, pz: 0, pen: 0, col: null }, _postOne = [null];
  function postNotch(C, A, col, hit) {
    const d = Math.max(0, C.postD - C[C.postF]), sg = C.postF === "rear" ? 1 : -1;        // how much deeper than the rest of that end
    _postB.hw = A.hw; _postB.hl = A.hl - d / 2; _postB.ux = A.ux; _postB.uz = A.uz; _postB.fx = A.fx; _postB.fz = A.fz;
    const bx = _postB.cx = A.cx + A.fx * sg * d / 2, bz = _postB.cz = A.cz + A.fz * sg * d / 2;
    _postOne[0] = col;
    if (VC.resolve(_postB, _postOne, 1, false, 0, 0, _postHit, 1) > 0) {
      A.cx += _postB.cx - bx; A.cz += _postB.cz - bz;
      if (!hit.count) { hit.count = 1; hit.nx = _postHit.nx; hit.nz = _postHit.nz; hit.px = _postHit.px; hit.pz = _postHit.pz; hit.pen = _postHit.pen; hit.col = col; }
    } else if (!VC.overlapsAny(A, _postOne, 1, 0)) C.post = null;                          // it has come off it
    _postOne[0] = null;
  }
  function wallHitOf(car) {
    return car._wallHit || (car._wallHit = { count: 0, nx: 0, nz: 0, px: 0, pz: 0, pen: 0, f: -1, col: null });
  }
  function collideVehicle(car) {
    if (!car || !car.pos) return 0;
    const hit = wallHitOf(car);
    hit.count = 0; hit.col = null; hit.f = _vcFrame;
    // MARINE: a boat out on open water has no buildings/seawall to bump — skip
    // the road-car wall resolver entirely so it can nose past the harbor's
    // knee-wall collider (height-gated for a JUMPING pedestrian, not a boat
    // hull sitting at y=0) instead of crunching to a stop at the dock like it
    // hit a building. Still resolves normally over land (a beached/marooned
    // boat, or the moment it noses back toward the quay, behaves like any car).
    if (isMarineCar(car) && overWater(car.pos.x, car.pos.z)) {
      car._sweepX = car.pos.x; car._sweepZ = car.pos.z; car._sweepF = _vcFrame;   // keep the sweep anchor fresh over water
      return 0;
    }
    if (!CBZ.queryCollidersNear) return 0;
    const ox = car.pos.x, oz = car.pos.z;
    const d = vehicleDims(car);
    const hw = Math.max(0.3, (+d.width || 2) * 0.5), hl = Math.max(hw, (+d.length || 4.4) * 0.5);
    const span = wallSpan(car);            // the car's own vertical band (above)
    // the metal it has left, wherever that is now (folded, or on its side)
    const A = carBox(car, _carBox), offX = A.cx - ox, offZ = A.cz - oz;
    const Cr = car._crash; let post = null;
    /* THE SWEEP ANCHOR is last frame's RESOLVED position — only if it really
       is last frame's (a lane car far from the camera skips this resolver for
       minutes; sweeping from where it was then would drag it back across the
       map) and only if the jump is one a moving car could make in a frame
       (respawn / teleport / hand-placed spawns are not motion). */
    let ax = car._sweepX == null ? null : car._sweepX + offX, az = car._sweepZ + offZ;
    let anchored = ax != null && car._sweepF != null && _vcFrame - car._sweepF <= 1;
    let sdx = 0, sdz = 0, sdist = 0;
    if (anchored) {
      sdx = A.cx - ax; sdz = A.cz - az; sdist = Math.sqrt(sdx * sdx + sdz * sdz);
      const spd = Math.max(Math.abs(car.v || 0), Math.hypot(car.vx || 0, car.vz || 0));
      if (sdist > Math.max(12, 4 + spd * 0.3)) anchored = false;
    }
    // ---- broadphase: one query covering the whole swept path + the body
    const bound = Math.sqrt(hw * hw + hl * hl);
    const qx = anchored ? (ox + ax) * 0.5 : ox, qz = anchored ? (oz + az) * 0.5 : oz;
    const reach = bound + (anchored ? sdist * 0.5 : 0) + 0.5;
    CBZ.queryCollidersNear(qx, qz, reach, _vcQuery);
    let n = 0;
    const self = car.group;
    const carSpd = Math.max(Math.abs(car.v || 0), Math.hypot(car.vx || 0, car.vz || 0));
    if (CBZ.trunksNear && carSpd > 0.2) for (let i = 0; i < CBZ.trunksNear.length; i++) CBZ.trunksNear[i](qx, qz, reach, _vcQuery);      // (the woods, whose trees are in no list: frontier/trees.js)
    let glassSmashed = false;
    let fenceKnocked = false;
    let fenceTouched = false;
    const isArmor = !!(car._tune || car.kind === "tank" || car.kind === "mlrs" || car.kind === "patriot" || (car.footW && car.footW >= 2.5));
    // what its wheels roll over: a car stubs them on a kerb, a lorry's stand a metre high, a hull climbs a garden wall
    const steps = (span.feet == null ? -1e9 : span.feet + 0.9) + (isArmor ? 0.6 : !carSpd ? 0 : (car.mass > 0 ? car.mass : 1.15) > 3.4 ? 0.36 : 0);
    const isPlayerVeh = !!(car.player || (CBZ.player && CBZ.player.driving && (CBZ.player._vehicle === car || isArmor)));
    const nowFenceMs = performance.now();
    const midFenceBreach = car._fenceBreakAt != null && (nowFenceMs - car._fenceBreakAt) < 600;
    const fenceMinSpd = isArmor ? 0.35 : (midFenceBreach ? 0.5 : (isPlayerVeh ? 1.6 : 2.8));
    const fencePushing = isPlayerVeh && (Math.abs(car._throttleCmd || 0) > 0.25 || isArmor) && carSpd >= 0.04;
    const fencePushReady = fencePushing && car._fencePushAt != null && (nowFenceMs - car._fencePushAt) >= 220;
    for (let i = 0; i < _vcQuery.length; i++) {
      const c = _vcQuery[i];
      if (c.minX == null) continue;
      if (c.pushProp) continue;      // a loose chair or stool: systems/pushables.js flings it, it never walls a car
      if (c._rb === car || (self && c.ref === self) || c.ref === car) continue;   // its own parked wall
      if (!VC.inBand(c, span.feet, span.head) || c.y1 != null && c.y1 < steps) continue;                        // bridge deck / gantry overhead, or a step
      // Breakable glass panes (storefronts, airport glass walls, lobbies): a
      // car rolling into one goes through it instead of bouncing off glass
      // like concrete. Only a pane its body really MEETS (glassTouch), and
      // only that pane — not every pane within 2.5 m on every floor above.
      if (c.ref && c.ref.isGlassRef && c.pane && carSpd >= GLASS_BREAK_SPD && CBZ.cityBreakPane &&
          glassTouch(A, c, anchored, ax, az, A.cx, A.cz)) {
        smashPane(car, c.pane, ox, oz, carSpd);
        glassSmashed = true;
        continue;
      }
      // Knock-downable security fences (military base & airport perimeters):
      // solid when walked into or nudged gently, knocked flat onto the ground
      // when driven or pushed through so the vehicle rolls straight over them.
      if (c.fencePanel && !c.fencePanel.down && CBZ.cityKnockFencePanel &&
          glassTouch(A, c, anchored, ax, az, A.cx, A.cz)) {
        fenceTouched = true;
        if (carSpd >= fenceMinSpd || fencePushReady) {
          const d = carTravelDir(car, _glassDir);
          CBZ.cityKnockFencePanel(c.fencePanel, {
            dx: d.x, dz: d.z, fromX: ox, fromZ: oz,
            speed: Math.max(carSpd, isArmor ? 7 : 5),
            directPlayer: isPlayerVeh, heavy: isArmor,
          });
          fenceKnocked = true;
          car._fenceBreakAt = nowFenceMs;
          continue;
        }
      }
      if (isArmor && c.debris && !c.fencePanel && c.y1 != null && c.y1 - (span.feet == null ? 0 : span.feet + 0.9) < 2.2) continue;      // a hull goes over the bricks it brought down
      if (Cr && (Cr.a || Cr.p) && c.y1 != null && c.y1 - (span.feet == null ? 0 : span.feet + 0.9) < 0.5) continue;      // going over it: what tripped it is under it now
      if (Cr && Cr.post === c) { post = c; continue; }        // the pole it is wrapped round stands in its own notch
      _vcCand[n++] = c;
    }
    if (fenceTouched && fencePushing && !fenceKnocked) {
      if (car._fencePushAt == null) car._fencePushAt = nowFenceMs;
    } else {
      car._fencePushAt = null;
    }
    if (glassSmashed) {
      // the pane takes some of the car's way with it, whoever is driving
      if (car.vx != null) car.vx *= 0.88;
      if (car.vz != null) car.vz *= 0.88;
      if (car.v != null) car.v *= 0.88;
      if (car.player && CBZ.shake) CBZ.shake(0.22);
    }
    if (fenceKnocked) {
      // knocking down chain-link steals a bit of momentum on a road car, barely slows a tank
      const keep = isArmor ? 0.96 : 0.86;
      if (car.vx != null) car.vx *= keep;
      if (car.vz != null) car.vz *= keep;
      if (car.v != null) car.v *= keep;
      if (!isArmor && car._susp && CBZ.carDyn) CBZ.carDyn.suspKick(car._susp, -0.35);
      if (isPlayerVeh && CBZ.shake) CBZ.shake(isArmor ? 0.12 : 0.24);
    }
    // ---- CONTINUOUS (VEH_COLLIDE_FIX) + deepest-first resolve: VC.move.
    const sweepOn = !CBZ.CONFIG || CBZ.CONFIG.VEH_COLLIDE_FIX !== false;
    if (n) VC.move(A, anchored, ax, az, _vcCand, n, hit, sweepOn);
    for (let i = 0; i < n; i++) _vcCand[i] = null;       // don't pin colliders past their life
    if (post) postNotch(Cr, A, post, hit);
    else if (Cr) Cr.post = null;
    car.pos.x = A.cx - offX; car.pos.z = A.cz - offZ;
    // MOVING WALLS (systems/platforms_moving.js: a boat's gunwales, a gangway,
    // a trailer/cargo-hold bay) live outside CBZ.colliders and answer the
    // body-circle contract only; ignore THIS vehicle's own hold/deck rig so a
    // van or semi never collides with its own cargo bulkhead & side walls!
    if (CBZ.mpCollide) {
      const prevIg = car.pos._ignoreRig;
      car.pos._ignoreRig = (car.hold && car.hold.rig) || car._deckRig || car.group;
      CBZ.mpCollide(car.pos, wallRadius(car), span.feet, span.head);
      car.pos._ignoreRig = prevIg;
    }
    car._sweepX = car.pos.x; car._sweepZ = car.pos.z; car._sweepF = _vcFrame;   // anchor for next frame's sweep
    return Math.hypot(car.pos.x - ox, car.pos.z - oz);
  }
  /* WALL SLIDE for anything that is not the player's crash ladder: take the
     impulse off the contact collideVehicle just reported — only the speed
     INTO the wall goes (restitution e), the rest glances on minus a little
     Coulomb friction, and an off-centre contact yaws the body (yawGain
     scales how much of the rigid-body yaw it takes; 0 = keep the heading).
     Writes car.vx/vz; returns the scratch {vx,vz,vn,w} (w = the clamped yaw
     change to add), or null if this frame had no wall. */
  function wallSlide(car, e, mu, yawGain) {
    const hit = car._wallHit;
    if (!hit || !hit.count || hit.f !== _vcFrame) return null;
    const d = vehicleDims(car);
    const hw = Math.max(0.3, (+d.width || 2) * 0.5), hl = Math.max(hw, (+d.length || 4.4) * 0.5);
    const h = car.heading || 0;
    const vx = car.vx == null ? Math.sin(h) * (car.v || 0) : car.vx;
    const vz = car.vz == null ? Math.cos(h) * (car.v || 0) : car.vz;
    VC.impulse(vx, vz, 0, hit.px - car.pos.x, hit.pz - car.pos.z, hit.nx, hit.nz, hw, hl, e, mu, _vcImp);
    if (_vcImp.vn <= 0) return _vcImp;
    car.vx = _vcImp.vx; car.vz = _vcImp.vz;
    let dw = _vcImp.w * (yawGain || 0);
    if (dw > 2.5) dw = 2.5; else if (dw < -2.5) dw = -2.5;
    _vcImp.w = dw;
    return _vcImp;
  }
  CBZ.cityCollideVehicle = collideVehicle;
  // the chassis feel record the driven-car loop hands city/cardyn.js
  // (CBZ.carDyn.params(D, kind)): published read-only so a controller that is
  // not the player's (the lab's car ingredient) steps the SAME car physics
  CBZ.cityCarDynamics = carDynamics;
  // PUBLIC so an ALTERNATIVE vehicle controller (world/water_helm.js takes the
  // whole frame for a marine hull) can still run the two per-frame duties the
  // player drive loop below owns and which are NOT specific to road physics:
  // hitting bodies with the hull, and the smoke -> fire -> explode damage
  // stager. Without these a boat could neither run down a swimmer nor ever
  // finish burning. Read-only exports; no behaviour changes here.
  CBZ.cityVehicleRunOver = runOver;
  CBZ.cityVehicleTickDamage = tickDamageStage;

  /* THE DEAD KEYBOARD. A player who has slid across to the shotgun seat is
     still IN this car — same P.driving, same P._vehicle, so the camera, the
     HUD, the minimap, the audio and the exit path all carry on believing what
     they already believed — but the pedals and the wheel are on the other side
     of the cabin now. Rather than gate throttle, brake, handbrake and steer in
     four places, the loop below reads its input out of an EMPTY BAG: every
     `k["w"]` is false, so the car runs the coast-and-friction branch it already
     has for a driver who is touching nothing. Nobody is driving, so the car
     rolls to a stop. That is not a special case; it is the arithmetic.
     (city/passengerseat.js owns the state; feature-detected, so with that file
     absent this is the live keyboard exactly as before.) */
  const NO_KEYS = Object.freeze(Object.create(null));
  // the chassis step's input record, reused every frame (no per-frame alloc)
  const _hurt = {};
  const _haze = { amt: 0 };
  const _dynIn = { throttle: 0, brake: 0, handbrake: false, steer: 0, air: false, flatPull: 0 };
  // ---- CHASE-CAMERA YAW (the driving camera's heading is steered from here)
  const CAM_YAW_RATE = 3.2;        // 1/s: the boom swings behind the car in ~0.3 s — lags a turn-in, then catches up
  const CAM_YAW_RATE_V = 0.04;     // extra 1/s per m/s: at speed it tracks tighter so the road stays centred
  const CAM_DRIFT_LOOK = 0.55;     // share of the body slip angle the camera swings toward: it looks where you're GOING in a drift
  const CAM_DRIFT_MAX = 0.7;       // rad cap on that swing, so a full spin never whips the view round
  const LAND_HEAVE = 0.12;         // m/s of body drop onto the springs per m/s of landing speed
  const BUMP_HEAVE = 0.35;         // share of the ground's vertical acceleration the sprung body lags (kerbs, crests)
  function paxIn(car) { return !!(CBZ.cityPaxAboard && CBZ.cityPaxAboard(car)); }
  /* CHASE YAW: behind the car, swung part-way toward where it is actually
     TRAVELLING when it slides (you see the corner exit mid-drift, not the kerb
     the nose points at). Reversing keeps the boom behind the heading — the
     velocity points the other way there, and following it would flip the
     whole view 180 degrees. Every driven car (the race car too) swings it. */
  function chaseYaw(car, vmag, dt) {
    if (!CBZ.cam || vmag <= 3 || (CBZ.camRecenterSuspended && CBZ.camRecenterSuspended())) return;
    const slip = car.v > 2 ? Math.max(-CAM_DRIFT_MAX, Math.min(CAM_DRIFT_MAX, (car._slipAngle || 0) * CAM_DRIFT_LOOK)) : 0;
    // body slip is measured toward the +heading side (the side +steer turns to)
    const target = car.heading + slip + Math.PI;
    const rate = CAM_YAW_RATE + CAM_YAW_RATE_V * vmag;
    CBZ.cam.yaw = CBZ.lerpAngle(CBZ.cam.yaw, target, 1 - Math.exp(-rate * dt));
  }

  // ---- player driving (order 11) ----
  CBZ.onUpdate(11, function (dt) {
    if (!CBZ.vehicleModeOn(g.mode)) return;
    const P = CBZ.player;
    if (!P.driving || !P._vehicle || P.dead) return;
    const car = P._vehicle;
    // SOMEBODY ELSE HAS THE WHEEL. When a companion is driving and the player
    // is riding, boarding.js's own driver loop integrates this car — running
    // this one on top of it would move it twice in a frame. The passenger file
    // owns the seat/camera/visual sync for that case and says so by returning
    // true here.
    if (CBZ.cityPaxChauffeured && CBZ.cityPaxChauffeured(car)) return;
    const k = paxIn(car) ? NO_KEYS : CBZ.keys;
    const D = carDynamics(car);
    // ---- THE MARINE HELM SEAM (world/water_helm.js) ------------------------
    // A hull is not a car. Everything below this line — the tyre grip model,
    // the friction circle, the fake 5-speed gearbox, the wheelbase bicycle
    // steer, the weight-transfer dive/squat — describes a thing with four
    // contact patches on tarmac, and a boat has none of it. The whole marine
    // model used to be the three multipliers at carDynamics()'s `feel.marine`
    // branch, which left a boat steering at zero throttle, never planing,
    // never drifting and pivoting at its own centre of gravity.
    //
    // CBZ.marineHelm returns TRUE only when it has fully owned the frame for
    // this hull (input, Froude-based drag with the wave-making hump, thrust-
    // vectored or rudder steering, sway damping, aft pivot, wave slamming,
    // quay collision, player/camera sync and engine audio). It returns FALSE —
    // having touched nothing — when the hull is beached, airborne off a stunt
    // ramp, has no registered spec, or the flag is off, and then this loop
    // runs exactly as it always has. carDynamics()'s marine branch stays put
    // as that fallback path.
    if (CBZ.marineHelm && CBZ.CONFIG.WATER_HELM !== false && CBZ.marineHelm(car, dt, D)) return;
    // ================= THE CHASSIS (city/cardyn.js) =======================
    // Everything that makes this a car and not a puck — tyre slip curves per
    // axle, the friction circle, load transfer, the handbrake locking the
    // rears, the gearbox, the body on its springs — lives in cardyn.js as a
    // pure step that tools/car-dyn-sim.mjs drives in node. This loop only
    // reads the pedals, hands them over, and writes the answer back onto the
    // car's public fields (car.v signed forward speed, car.vx/vz world
    // velocity, car.heading) that every other system already reads.
    const CD = CBZ.carDyn;
    // ---- pedals ----
    let throttle = 0;
    if (k["w"]) throttle += 1;
    if (k["s"]) throttle -= 1;
    // CARS_NO_WATER: a flooded engine takes no throttle (set in the water block
    // below once the grace window passes — during grace you can reverse out).
    if (car._flooded && (!CBZ.CONFIG || CBZ.CONFIG.CARS_NO_WATER !== false)) throttle = 0;
    // VEH_FUEL: a dry tank is the same statement as a drowned engine. city/
    // fuel.js prices the burn against `_lastThrottle`, the key actually held.
    car._lastThrottle = throttle;
    if (CBZ.fuelStarved && CBZ.fuelStarved(car)) throttle = 0;
    // A pink-slip loser pulls up under the normal tyre and brake model.
    // Reverse takes the opposite pedal. Steering stays live until stopped.
    if (car._streetHandover) throttle = Math.abs(car.v) > .5 ? -Math.sign(car.v) : 0;
    const handbrake = !!k[" "];   // SPACE = handbrake: locks the rear axle
    // The tilt/steer seam is a SECOND input surface, so the dead-keyboard rule
    // has to hold here too — an iPad left flat on the passenger's knee must not
    // steer a car nobody is driving.
    const touchSteer = (k !== NO_KEYS && CBZ.touchCarSteerValue) ? CBZ.touchCarSteerValue(car) : null;
    let steer = Number.isFinite(touchSteer) ? touchSteer : 0;
    if (!Number.isFinite(touchSteer)) {
      if (k["a"]) steer += 1;
      if (k["d"]) steer -= 1;
    }
    /* ================= THE RACE CAR SEAM (city/speedway_race.js) ========
       A Bullring stock car is driven by the racing model (src/race/: tyres
       with combined slip and load sensitivity, downforce, drafting, the
       banking, car-to-car contact) because it shares the track with nine AI
       drivers on the same model. It reads the SAME pedals and wheel as every
       other car (the keys above, the touch pedals, the tilt seam, the pad),
       and the camera, the seat, the exit and the HUD below are this loop's
       own: only the chassis step is the race's. The helm steps the whole
       field, poses the car and returns its speed, or null to decline. */
    if (car._raceHelm) {
      const rs = car._raceHelm(car, throttle, steer, handbrake, dt);
      if (rs) {
        const vmag = rs.speed;
        if (vmag > 6) runOver(car, vmag);
        else if (vmag > 0.6) creepInto(car, vmag);
        P.pos.set(car.pos.x, car.pos.y, car.pos.z);
        // the helmeted driver in the car is you: the walking rig waits outside
        // the frame, STANDING (the door beat left it folded in a seat)
        releaseDriver();
        CBZ.playerChar.group.position.copy(P.pos);
        CBZ.playerChar.group.visible = false;
        P.speed = vmag;
        chaseYaw(car, vmag, dt);
        return;
      }
    }
    // ---- sync the chassis state with whatever the world did to the car ----
    // (a wall ricochet, a PIT, a respawn, marine_helm handing a beached hull
    // back) — forward speed from car.v, sideways from the world velocity.
    rideDown(car, dt); tailStep(car, dt);                 // a crash is a tenth of a second long
    if (!(car._beltT > BELT_T)) car._beltT = (car._beltT || 0) + dt;
    const S = car._dyn || (car._dyn = CD.newState());
    const DP = car._dynP = CD.params(D, (car._playerCarFeel && (car._playerCarFeel.dyn || car._playerCarFeel.class)) || bodyKind(car), car._dynP);
    if (car._perfGearTorque) DP.torque = car._perfGearTorque;   // modshop Stage N reshapes the band
    const Hu = hurtOf(car, _hurt);                              // the car as it stands: crashphys.js drive
    DP.engine *= Hu.power; DP.fBias *= Hu.gripF; DP.rBias *= Hu.gripR; DP.brake *= Hu.brake;
    if (car._lift > 0) { const k = Math.max(0.06, 1 - car._lift); DP.fBias *= k; DP.brake *= 0.4 + 0.6 * k; }      // a rocket on the tail takes the weight off its nose (city/carrocket.js): it steers and brakes with what is left
    const h0 = car.heading || 0, sh0 = Math.sin(h0), ch0 = Math.cos(h0);
    S.heading = h0;
    S.vx = car.v || 0;
    S.vy = car.vx == null ? 0 : car.vx * ch0 - car.vz * sh0;
    if (!Number.isFinite(S.vy)) S.vy = 0;
    if (Number.isFinite(car._yawRate)) S.r = car._yawRate;
    // a car nobody has driven for a while (just entered, respawned, handed
    // back by AI) carries stale world velocity / yaw from whoever moved it
    // last — start it from its forward speed only, never with a phantom slide
    const nowMs = performance.now();
    if (car._dynLast == null || nowMs - car._dynLast > 300) { S.vy = 0; S.r = 0; S.shiftT = 0; }
    car._dynLast = nowMs;
    // a bent wheel comes round once a turn: the wheel trembles in your hands with it
    const spd0 = Math.hypot(S.vx, S.vy);
    if (Hu.shake) { car._bentT = (car._bentT || 0) + S.vx * dt / 0.33; if (car._susp) car._susp.rv += Math.sin(car._bentT) * Hu.shake * Math.min(1, spd0 / 12) * 3.5 * dt; }
    _dynIn.throttle = throttle > 0 ? throttle : 0;
    if (D.limit > 0 && S.vx > D.limit - 1) _dynIn.throttle *= Math.max(0, D.limit - S.vx);          // the governor takes the gas, never the brakes
    _dynIn.brake = throttle < 0 ? -throttle : 0;
    _dynIn.handbrake = handbrake;
    _dynIn.push = CBZ.carRocket && car.mods && car.mods.booster && CBZ.carRocket.burning(car) ? CBZ.carRocket.TOP : 0;      // m/s a rocket takes it to
    _dynIn.steer = steer;
    _dynIn.air = !!(car._airborne && (car._airY || 0) > 0.05) || !!car._offGround;
    _dynIn.flatPull = Hu.pull + (Hu.shake ? Math.sin(car._bentT) * Hu.shake * 0.006 : 0);
    /* THE HILL PULLS. Gravity along the slope the wheels are on (terrainSeat's
       gradient, last frame's): climbing costs the engine g*sin(theta), so a
       saloon labours up the volcano and stalls where its torque runs out;
       coasting, it rolls back down; across the slope it is a side force the
       tyres must hold, and on a flank steeper than their grip (~40 deg on
       loose ground) they cannot, and it slides off the line. Nothing on the
       flat changes (the gradient is zero there). */
    if (!_dynIn.air && !car._airborne && (car._terrGX || car._terrGZ)) {
      const gxs = car._terrGX || 0, gzs = car._terrGZ || 0, s2 = gxs * gxs + gzs * gzs;
      const k = -9.81 / (onTwoWheels(car) ? 1 + s2 : Math.sqrt(1 + s2));             // g*sin(theta) along the slope, downhill (real g: the chassis's torque is real)
      const ax = gxs * k, az = gzs * k;
      S.vx += (ax * sh0 + az * ch0) * dt;               // along the car (forward +)
      S.vy += (ax * ch0 - az * sh0) * dt;               // across it (the chassis's lateral axis)
      // past the tyres' grip on a loose flank the drive goes too: the wheels spin on scree
      const tanS = Math.sqrt(s2);
      if (tanS > 0.84) _dynIn.throttle *= Math.max(0, 1 - (tanS - 0.84) / 0.3);
    }
    /* AFTER A HIT the aids are off for a moment (no computer catches a car
       that has been thrown), and a car shoved broadside, or off its wheels,
       has no rolling wheels to steer with: that is a slide, not a drive. It is
       yours again as soon as the tyres bite. */
    const Cr = car._crash;
    _dynIn.aidsOff = !!(Cr && Cr.aids > 0);
    if (Cr && Cr.aids > 0) Cr.aids -= dt;
    // (a car nobody has hit yet ploughs in as any other: it asked for a crash first, and an unhurt one never went over on grass)
    const plough = !_dynIn.air && CP.digs(S.vy, D.ground.dig);
    if ((plough || Cr) && !(Cr && Cr.tip) && (plough || Cr.a || Cr.p || (Cr.on && Math.abs(S.vx) < 4.5))) thrown(car, Cr || crashOf(car), S, handbrake ? 12 : throttle * S.vx < 0 ? 15 : 0, steer, dt);
    else {
      // a thumb on LEFT and RIGHT is not a wheel (cardyn.js thumb); tilting the phone is one, and so are keys
      if (CBZ.touchMode && !Number.isFinite(touchSteer) && !_dynIn.aidsOff && !_dynIn.air && k !== NO_KEYS) _dynIn.steer = CD.thumb(S, Math.sign(steer), CBZ.ground ? CBZ.ground.line(car) : null, DP, dt, handbrake);
      CD.step(S, _dynIn, DP, dt); if (S.lt > 0.9 || S.lt < -0.9 || (Cr && Cr.tip)) onTwo(car, S, dt); }
    // what rubs, rubs: a tyre in its arch, a bare hub, a bumper on the road
    if (Hu.drag && !_dynIn.air) { const f = Hu.drag * dt; S.vx -= Math.abs(S.vx) < f ? S.vx : Math.sign(S.vx) * f; if (spd0 > 3 && (car._parts && (car._parts.gone || car._parts.bump.front === 1 || car._parts.bump.rear === 1))) car._scrapeAmt = Math.max(car._scrapeAmt || 0, Math.min(0.6, 0.2 + spd0 * 0.015)); }
    if (Hu.power <= 0 && !car._deadNoted) { car._deadNoted = true; if (CBZ.carAudio) CBZ.carAudio.stop(); CBZ.city && CBZ.city.note && CBZ.city.note("The engine is dead.", 1.8); }
    if (Cr && Cr.on && Cr.T <= 0 && Math.abs(S.vy) < 1.4 && Math.abs(S.r) < 0.8) Cr.on = false;
    car.heading = S.heading;
    car.v = S.vx;
    car._yawRate = S.r;
    car._steerInput = S.steer;         // passengerseat/air-roll/water wake read this, -1..1
    car._throttleCmd = throttle;       // sustained-push detection against knock-downable fences
    car._steerAngle = S.delta;         // road-wheel angle: the front tyres turn on screen
    car._slipAngle = S.beta;           // body slip: the chase camera looks into the drift
    const fwdX = Math.sin(car.heading), fwdZ = Math.cos(car.heading);
    const velX = fwdX * S.vx + fwdZ * S.vy, velZ = fwdZ * S.vx - fwdX * S.vy;
    const vmag = Math.hypot(S.vx, S.vy);
    car._drift = Math.abs(S.vy);
    // brake lights: the brake pedal while rolling, or the handbrake at speed
    setBrake(car, (S.braking && vmag > 0.4) || (handbrake && vmag > 1)); car._handbrake = handbrake;
    // ---- THE TYRES' RECEIPT: one honest slip number from the chassis ------
    // lateral slide past the peak, wheelspin, the locked handbrake rear and
    // brakes at the limit. It drives rubber, smoke, dust and the squeal.
    const skidAmt = S.skid;
    if (skidAmt > 0.3) {                               // white smoke boils off BOTH rears
      car._tireT = (car._tireT || 0) + dt;
      if (car._tireT > 0.13 - skidAmt * 0.06) { car._tireT = 0; emitTireSmoke(car, 1); emitTireSmoke(car, -1); }
    }
    // ALL FOUR SHOT OUT: grinding along on bare rims
    if (car._flats === 15 && vmag > 6) {
      car._rimT = (car._rimT || 0) + dt;
      if (car._rimT > 0.16) { car._rimT = 0; emitTireSmoke(car, 1); emitTireSmoke(car, -1); }
    }
    { const air = _dynIn.air; if (air) liftWheels(car); else { treads(car, skidAmt, velX, velZ, S.delta, 0); throwUp(car, skidAmt, velX, velZ, dt); } }
    // a haze behind tyres that burn (systems/dustfx.js)
    if (skidAmt > 0.3 && CBZ.cityDriftDust && !softUnder(car)) {
      const rd = vehicleDims(car), rb2 = (rd.wheelbase || 2.7) * 0.45, two2 = onTwoWheels(car), tw2 = two2 ? 0 : (rd.width || 2) * 0.4, y2 = (car.pos.y || 0) + 0.15; _haze.amt = skidAmt;
      CBZ.cityDriftDust(car.pos.x - fwdX * rb2 + fwdZ * tw2, y2, car.pos.z - fwdZ * rb2 - fwdX * tw2, _haze);
      if (!two2) CBZ.cityDriftDust(car.pos.x - fwdX * rb2 - fwdZ * tw2, y2, car.pos.z - fwdZ * rb2 + fwdX * tw2, _haze);
    }
    // ---- ENGINE VOICE: the chassis's own rpm (true in-gear ratio, clutch
    //      slip off the line, flare when the tyres light up, the dip on the
    //      upshift) and the tyres' squeal, which starts before the slide. ----
    car._gear = S.gear;
    car._rev = S.rpm;                 // the cabin tach reads the same rev the engine voice gets
    if (CBZ.carAudio && Hu.power > 0) {
      CBZ.carAudio.drive(hear(car, S, D, engineFlavor(car)));
    }
    // ---- THE BODY ON ITS SPRINGS: pitch / roll / heave from the specific
    //      forces the tyres just produced (cardyn.suspStep). Applied to the
    //      body VISUAL below, never the group — the wheels stay on the road. ----
    const sp = car._susp || (car._susp = CD.newSusp());
    CD.suspStep(sp, _dynIn.air ? 0 : S.ax, _dynIn.air ? 0 : S.ay, DP, dt);
    // the GROUP only carries what moves the wheels too: the sag of a blown tyre
    let pitchT2 = -(car._liftUp || 0), rollTarget = 0;
    if (car._flats || car._parts) {
      const FL = flatLean(car);
      if (FL) { pitchT2 += FL.pitch; rollTarget += FL.roll; }
      // [C] style-cycler swapped the visual under us — re-deflate the new wheels
      if (car._playerCarVisual && car._playerCarVisual !== car._flatVis) applyFlatVisual(car);
    }
    car._pitch = (car._pitch || 0) + (pitchT2 - (car._pitch || 0)) * Math.min(1, dt * 7);
    car._roll = (car._roll || 0) + (rollTarget - (car._roll || 0)) * Math.min(1, dt * 6);
    car.vx = velX; car.vz = velZ;
    const moveFromX = car.pos.x, moveFromZ = car.pos.z;
    car.pos.x += velX * dt; car.pos.z += velZ * dt;
    // Authored stunt ramps launch the whole vehicle into a proper ballistic
    // state. Horizontal momentum continues untouched; gravity, pitch/roll and
    // landing impulse are integrated here by the same car controller.
    if (!car._airborne && CBZ.cityStuntRampHit) {
      const launch = CBZ.cityStuntRampHit(car, moveFromX, moveFromZ, car.pos.x, car.pos.z, vmag);
      if (launch) {
        car._airborne = true; car._airY = Math.max(0.12, car._airY || 0);
        car._airVy = launch.vy; car._airPitch = -0.16; car._airRoll = 0;
        if (CBZ.shake) CBZ.shake(0.32);
      }
    }
    if (car._airborne) {
      car._airVy -= 19.2 * dt;
      car._airY += car._airVy * dt;
      const flightPitch = Math.max(-0.34, Math.min(0.30, -car._airVy * 0.026));
      car._airPitch += (flightPitch - (car._airPitch || 0)) * Math.min(1, dt * 4.5);
      const flightRoll = Math.max(-0.24, Math.min(0.24, -(car._steerInput || 0) * Math.min(1, vmag / 16) * 0.18));
      car._airRoll += (flightRoll - (car._airRoll || 0)) * Math.min(1, dt * 3.5);
      if (car._airY <= 0 && car._airVy < 0) {
        const impactV = -car._airVy;
        car._airY = 0; car._airVy = 0; car._airborne = false;
        // the body slams down onto its springs and bounces back up
        touchDown(car, impactV, 0.7);
        if (!P.driving || P._vehicle !== car || P.dead) return;
      }
    }
    // ---- WALLS: only the speed going INTO one is the hit (crashWall)
    const moved = car._airborne && car._airY > 0.55 ? 0 : collideVehicle(car);
    if (car._scrapeAmt > 0) car._scrapeAmt = Math.max(0, car._scrapeAmt - dt * 3);
    if (moved > 0.0005) {
      if (car._wallHit && car._wallHit.count) crashWall(car, car._wallHit, dt);
      else {                                                   // a boat's side, a trailer's bay: they answer with a push, not a face
        const nx = car.pos.x - (velX * dt + moveFromX), nz = car.pos.z - (velZ * dt + moveFromZ), nl = Math.hypot(nx, nz) || 1;
        const w = _pushHit; w.nx = nx / nl; w.nz = nz / nl; w.col = null; w.count = 1;
        const sup = collisionSupport(car, w.nx, w.nz); w.px = car.pos.x - w.nx * sup; w.pz = car.pos.z - w.nz * sup;
        crashWall(car, w, dt);
      }
      if (P.dead) return;                                      // death.js ejects + ragdolls the driver
    }
    // MARINE: a hull on open water rides the water surface instead of the flat
    // car-height y=0. Position is never forced back into the walkable-land
    // union; quays are enforced only by their visible collision geometry.
    /* WHICH WATER TEST, AND IT DEPENDS ON THE HULL. The same point under a
       bridge is water to the boat passing beneath and dry deck to the car
       driving over — and waterfield.js's isSurfaceWater cannot tell them
       apart, because the question carries no y and it has to keep the deck
       dry or every car on a causeway floods. So the split is made HERE,
       where the asker is known: a marine hull reads cityNavWaterAt (which
       adds the registered river channel under a deck), everything with
       wheels keeps cityWaterAt exactly as before.

       Without this a river cannot pass under a highway, and this country
       carries 31 link regions — city/river.js measured that there is no
       route from the harbour to any coast that avoids them all. With it in
       the shared oracle instead, the gate caught a car floating: CARS ON
       WATER: 1. */
    const isHull = isMarineCar(car);
    const onWater = isHull && CBZ.cityNavWaterAt
      ? !!CBZ.cityNavWaterAt(car.pos.x, car.pos.z)
      : overWater(car.pos.x, car.pos.z);
    const marine = isHull && onWater;
    // ---- BOAT_NO_LAND: the exact mirror of CARS_NO_WATER below. A road car
    // in the sea floods; a boat on the sand is AGROUND. water_helm.js keeps a
    // hull UNDER WAY from ever crossing the waterline, but a hull can still
    // ARRIVE on land another way — spawned there, launched off a stunt ramp,
    // left high and dry by a retreating surge — and from here the road path
    // would hand it tyre grip, a gearbox and a terrain seat: a speedboat
    // touring the city on its keel. Aground it keeps walking-pace way and no
    // more, which is enough to shove itself back off the beach and never
    // enough to drive anywhere. It is a clamp, not a stop: a boat you can't
    // refloat is a boat you've lost, and that punishes the wrong thing.
    // The waterline is a wall on THIS path too. water_helm.js owns the resolver
    // when it owns the frame; this is the same one call for the frames it does
    // not own (WATER_HELM off, a hull with no registered spec), so "a boat
    // cannot be driven onto land" holds whichever physics has the helm.
    if (marine && CBZ.marineShoreBlock) {
      try { CBZ.marineShoreBlock(car, car._hullSpec, dt); } catch (e) {}
    }
    if (isMarineCar(car) && !onWater
        && (!CBZ.CONFIG || CBZ.CONFIG.BOAT_NO_LAND !== false) && !car._airborne) {
      const AGROUND_MS = 2.2;                        // ~8 km/h — a shove, not a drive
      car.v *= Math.pow(0.30, dt);                   // sand and shingle, not tarmac
      car.v = Math.max(-AGROUND_MS, Math.min(AGROUND_MS, car.v));
      const gm = Math.hypot(car.vx || 0, car.vz || 0);
      if (gm > AGROUND_MS) { const f = AGROUND_MS / gm; car.vx *= f; car.vz *= f; }
      // AND ONLY TOWARD THE WATER. A crawl is still a drive — at 2.2 m/s a
      // patient player walks a speedboat across the map. The one way off a
      // beach is OFF it: way that carries the hull seaward is allowed (drive
      // off bow-first, or back off stern-first), way that would carry it
      // further up the sand is refused outright. Not damped — REFUSED. A held
      // throttle re-applies its acceleration every single frame, so any decay
      // gentle enough to feel like friction just finds an equilibrium and the
      // boat keeps crawling; the number this must beat is the throttle, not
      // the momentum. The shore gradient points water -> land, so the whole
      // test is one dot product.
      if (CBZ.waterField && CBZ.waterField.shoreGradient) {
        const gn = CBZ.waterField.shoreGradient(car.pos.x, car.pos.z, 6, _agroundN);
        const nose = Math.sin(car.heading) * gn.x + Math.cos(car.heading) * gn.z;
        if (!(-nose * car.v > 0)) { car.v = 0; car.vx = 0; car.vz = 0; }
      }
      if (!car._agroundNoted) {
        car._agroundNoted = true;
        CBZ.city && CBZ.city.note("Aground, back her off the beach.", 1.8);
      }
    } else if (car._agroundNoted) car._agroundNoted = false;
    // ---- CARS_NO_WATER: a road car is not a boat. Past a grace window (a
    // quick nose-dip can still reverse straight back out), open water floods
    // the engine: throttle dies (cut at the top of this loop), all momentum
    // hard-decays, the hull visibly SINKS, and after a beat the driver bails
    // into a swim (swim.js owns the water the frame P.driving turns false).
    // The drowned hull is marked dead — never enterable, never smoking (the
    // damage stager returns on dead, so no underwater fire/explosion).
    const noWater = !CBZ.CONFIG || CBZ.CONFIG.CARS_NO_WATER !== false;
    let sinkY = 0;
    if (noWater && !marine && onWater) {
      const GRACE = 0.35, SINK_T = 2.2, BAIL = 1.3, DEPTH = -1.6;
      /* THE SPLASH. world/water_impact.js's passive entry sweep cannot see this
         one: it watches a car's HEIGHT cross the live surface, and the driven
         car has no height to cross — over water this function skips
         terrainSeat entirely and seats the hull at a flat rideY of 0 until
         sinkY starts pulling it under, which is already a second after it went
         in. So a car driven off a quay at 25 m/s arrived in the bay in total
         silence with the sea undisturbed.

         The moment the wheels are over water IS the entry, and this branch is
         the only place in the game that knows it. One call, sized by the car's
         own speed and class, and CBZ.waterHit no-ops itself if the point turns
         out not to be over water after all. */
      if (!car._waterT && CBZ.waterHit) {
        const body = (car.model && car.model.body) || "";
        try {
          CBZ.waterHit(car.pos.x, CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(car.pos.x, car.pos.z) : 0, car.pos.z, {
            kind: "vehicle",
            mass: (body === "truck" || body === "bus") ? 4200 : 1400,
            // a car that RAMPED into the bay is falling as well as travelling,
            // and the fall is most of the momentum that makes the splash big
            speed: Math.max(3, Math.hypot(vmag || 0, Math.abs(car._airVy || 0))),
            vx: +car.vx || 0, vz: +car.vz || 0,
            src: car,
          });
        } catch (e) {}
      }
      car._waterT = (car._waterT || 0) + dt;
      if (car._waterT > GRACE) {
        car._flooded = true;
        const dec = Math.pow(0.05, dt);
        car.v *= dec; car.vx *= dec; car.vz *= dec;
        sinkY = DEPTH * Math.min(1, (car._waterT - GRACE) / SINK_T);
        if (CBZ.carAudio && !car._engineCutNoted) { car._engineCutNoted = true; CBZ.carAudio.stop(); CBZ.city && CBZ.city.note("Engine flooded!", 1.4); }
        if (car._waterT > GRACE + BAIL) {
          // driver bails: the car is a drowned wreck for good
          car.dead = true;
          car.group.position.set(car.pos.x, sinkY + Math.min(0, car._terrY || 0), car.pos.z);
          CBZ.cityExitVehicle();
          CBZ.city && CBZ.city.note("The car went under, swim!", 2.0);
          return;
        }
      }
    } else if (car._waterT) { car._waterT = 0; car._flooded = false; car._engineCutNoted = false; }
    // The driven car has no region clamp. Visible colliders, terrain and the
    // flood/swim path own the edge, so a quay or biome boundary can never act
    // like an invisible wall. Autonomous traffic keeps its containment path.
    // VEHICLE_TERRAIN: the driven car stands on the ground under it — the same
    // CBZ.floorAt the player's own feet use — and PITCHES AND ROLLS over the
    // hills. Marine hulls still ride WATER_Y, a swamped hull still sinks and an
    // airborne car still keeps its ballistic _airY, because all three are
    // OFFSETS FROM THE GROUND, not replacements for it. Weight-transfer
    // pitch/roll (_pitch/_roll) composes on top of the terrain's attitude, and
    // the terrain's is dropped entirely while airborne — a jumping car's
    // attitude belongs to the jump.
    let terrY = 0;
    if (!marine && !(noWater && onWater)) terrY = terrainSeat(car, true, dt);
    else { terrY = car._terrY = marine ? 0 : Math.min(0, car._terrY || 0); car._terrPitch = 0; car._terrRoll = 0; }      // (off a beach he goes in as deep as the sand took him, not up a step first)
    // A bad landing may have ejected the player. Do not seat or hide
    // the player a second time after throwYou has released the driver.
    if (!P.driving || P._vehicle !== car || P.dead) return;
    if (onTwoWheels(car)) car.group.rotation.order = "YXZ";
    const over = car._crash && car._crash.a ? car._crash : null;
    const tail = car._crash && car._crash.b && !car._airborne ? car._crash : null;
    const rideY = (marine ? WATER_Y : sinkY + terrY) + (car._airY || 0) + (over ? over.y : 0) + (tail ? Math.sin(Math.abs(tail.b)) * tail.half : 0);
    car.group.position.set(car.pos.x, rideY, car.pos.z);
    car.group.rotation.set(
      (car._pitch || 0) + (car._airPitch || 0) + (car._airborne ? 0 : (car._terrPitch || 0)) + (tail ? tail.b : 0),
      car.heading,
      (car._roll || 0) + (car._airRoll || 0) + (car._airborne ? 0 : (car._terrRoll || 0)) + (over ? over.a : 0));
    if (!car._airborne) {
      car._airPitch = (car._airPitch || 0) * Math.max(0, 1 - dt * 7);
      car._airRoll = (car._airRoll || 0) * Math.max(0, 1 - dt * 7);
    }
    // KERBS AND CRESTS: the sprung body lags the ground's vertical
    // acceleration (the wheels follow it, the body is thrown against its
    // springs), then settles through the same damper.
    if (!car._airborne && dt > 0) {
      const gv = car._suspGy == null ? 0 : (rideY - car._suspGy) / dt;
      const ga = car._suspGv == null ? 0 : (gv - car._suspGv) / dt;
      car._suspGy = rideY; car._suspGv = gv;
      if (sp && Math.abs(ga) < 400) sp.hv -= Math.max(-40, Math.min(40, ga)) * BUMP_HEAVE * dt;
    } else { car._suspGy = null; car._suspGv = null; }
    // the BODY rides its springs; the wheels stay planted and the fronts steer
    if (!isHull) bodyAttitude(car, sp.p, sp.r, sp.h, car._steerAngle || 0);
    else bodyAttitude(car, 0, 0, 0, 0);
    if (vmag > 6) runOver(car, vmag);
    else if (vmag > 0.6) creepInto(car, vmag);
    P.pos.set(car.pos.x, rideY, car.pos.z);
    // THE DRIVER. CAR_DRIVER_VISIBLE seats the player's real, dressed rig at
    // the wheel of his own car (see the block above); the `else` arm is the
    // pre-wave behaviour and the one-line revert — park the rig at the car's
    // ground point and hide it EVERY frame, because FPS/view toggles kept
    // re-showing a standing body whose head came out through the roof.
    if (!(driverWanted(car) && seatDriver(car, dt))) {
      if (drv.car) releaseDriver();
      CBZ.playerChar.group.position.copy(P.pos);
      CBZ.playerChar.group.visible = false;
    }
    P.speed = vmag;
    if (CBZ.cityUpdatePlayerCarVisual) CBZ.cityUpdatePlayerCarVisual(car, dt);
    chaseYaw(car, vmag, dt);
    // chop shop: idle a stolen/owned car in the bay to cash it out
    // multi-stage damage: smoke → fire → explode (ticking burn under the player)
    tickDamageStage(car, dt);
  });

  // ---- SOLID car-vs-car collision + crashes (spatially-near pairs, once a frame).
  //      Cars can no longer phase through each other; a fast impact WRECKS the
  //      AI cars (spin off-rails, smoke, lose control) and dramatically shakes
  //      the screen. The player keeps the wheel but loses most of their speed. ----
  const _cvOut = { x: 0, z: 0 };
  function carVel(car, out) {
    const o = out || _cvOut;
    if (car && Number.isFinite(car.vx) && Number.isFinite(car.vz) && (Math.abs(car.vx) + Math.abs(car.vz)) > 0.01) {
      o.x = car.vx; o.z = car.vz;
      return o;
    }
    const v = car ? car.v || 0 : 0, h = car ? car.heading || 0 : 0;
    o.x = Math.sin(h) * v; o.z = Math.cos(h) * v;
    return o;
  }
  /* ================= THE CRASH ============================================
     city/crashphys.js decides who leaves how fast, how deep the metal goes and
     what the motor loses; this block hands that to the cars and shows it. Every
     hit, into a car or a wall, whoever is driving, goes through crashCars or
     crashWall. car._crash is made on the first one and stays on the car:
       front rear left right   metres folded at each face. The box it collides
                               with is that much shorter (carBox).
       post postF postD        the thin thing it is wrapped round, and how deep
       T dvx dvz dw            the change of speed still to be handed over: a
                               crumple zone takes a tenth of a second to fold
       on                      nobody steers it: slideCar (thrown, for you) does,
                               until it has stopped (still) and its driver has
                               his wits back (daze, s)
       a p y                   how far over it has rolled, how fast, its lift
       b q half                nose down (+) or tail down on its other axle, how
                               fast, and how far that axle is from its middle
       aids                    s your stability control stays out of it */
  function crashOf(car) {
    return car._crash || (car._crash = { front: 0, rear: 0, left: 0, right: 0, post: null, postF: "front", postD: 0,
      T: 0, dvx: 0, dvz: 0, dw: 0, dq: 0, b: 0, q: 0, half: 1.4, on: false, still: false, daze: 0, hard: 0, a: 0, p: 0, y: 0, aids: 0 });
  }
  // everybody in it, and what it carries (car.loadKg: plates, a gun on the roof, a load)
  function peopleIn(car) {
    return (car.player ? 1 : 0) + (SEATS() ? SEATS().aboard(car) : 0);
  }
  function carKg(car) {
    const m = (car.mass > 0 ? car.mass : 1.15) * CAR_T, k = metalOf(car);
    // (a rigid heavy crashphys.js does not know by name: by its length. armour from the works, car.steel, weighs what it is)
    return (k === "truck" ? m * Math.max(0.6, Math.min(1.7, (vehicleDims(car).length || 7.5) / 7.5)) : m) + (car.steel > 0 ? car.steel * 1100 : 0) + (car.loadKg || 0) + 75 * peopleIn(car);
  }
  CBZ.carKg = carKg;                                  // THE weight of a car, as it stands
  const _rcA = VC.box(), _rcB = VC.box(), _rcS = { pen: 0, nx: 0, nz: 0, own: 1, px: 0, pz: 0 };
  // the car's footprint: the metal it has left, tipped the way it lies
  function carBox(car, B) {
    const d = vehicleDims(car), C = car._crash, h = car.heading || 0;
    let hw = Math.max(0.3, (+d.width || 2) * 0.5), hl = Math.max(hw, (+d.length || 4.4) * 0.5), x = car.pos.x, z = car.pos.z;
    if (C) {
      const f = C.front, r = C.rear, l = C.left * 0.6, q = C.right * 0.6;       // a flank caves, it does not go flat
      hl = Math.max(hw, hl - (f + r) / 2); hw -= (l + q) / 2;
      const s = Math.sin(h), c = Math.cos(h), al = (r - f) / 2; let u = (q - l) / 2;
      if (C.a) { const ca = Math.abs(Math.cos(C.a)), sa = Math.sin(C.a), H = (+d.height || 1.5) / 2; u = u * ca - H * sa; hw = hw * ca + H * Math.abs(sa); }
      x += s * al + c * u; z += c * al - s * u;
    }
    return VC.setCarBox(B, x, z, h, hw, hl);
  }
  // a car as crashphys.js wants it, at the speed it will have when the blow it is still taking is over
  const _cbA = { m: 1, I: 1, x: 0, z: 0, vx: 0, vz: 0, w: 0 }, _cbB = { m: 1, I: 1, x: 0, z: 0, vx: 0, vz: 0, w: 0 };
  function bodyOf(car, o, box) {
    o.low = 0;
    const d = vehicleDims(car), v = carVel(car), C = car._crash, T = C && C.T > 0;
    o.m = carKg(car); o.I = CP.yawI(o.m, d.width || 1.9, d.length || 4.6);
    o.x = box.cx; o.z = box.cz;
    o.vx = v.x + (T ? C.dvx : 0); o.vz = v.z + (T ? C.dvz : 0);
    o.w = (car.player ? car._yawRate || 0 : (C && C.on) || car.wreckT > 0 ? car.spin || 0 : 0) + (T ? C.dw : 0);
    return o;
  }
  function setVel(car, vx, vz, w) {
    car.vx = vx; car.vz = vz;
    const f = vx * Math.sin(car.heading || 0) + vz * Math.cos(car.heading || 0);
    if (car.player) { car.v = f; car._yawRate = w; }
    else if (car.wreckT > 0 || (car._crash && car._crash.on)) { car.v = Math.hypot(vx, vz); car.spin = w; }
    else car.v = Math.max(0, f);                                                       // its driver has it: only the pace changes
  }
  // leaned on, not hit: a car with nobody driving it goes along, against its own handbrake
  function nudge(car, vx, vz, w) {
    if (!car.player && !(car.ai && car.road) && !car.npcDriver) crashOf(car).on = true;
    if (car._crash) car._crash.T = 0;
    setVel(car, vx, vz, w);
  }
  // hand over the change from now to (vx,vz,w), over T seconds
  function handOver(car, vx, vz, w, T) {
    const C = crashOf(car), v = carVel(car);
    car.vx = v.x; car.vz = v.z;
    C.dvx = vx - v.x; C.dvz = vz - v.z; C.dw = w - (car.player ? car._yawRate || 0 : car.spin || 0); C.T = T;
  }
  function rideDown(car, dt) {
    const C = car._crash; if (!C || !(C.T > 0)) return;
    const k = dt >= C.T ? 1 : dt / C.T, dx = C.dvx * k, dz = C.dvz * k, dw = C.dw * k;
    C.dvx -= dx; C.dvz -= dz; C.dw -= dw; C.T -= dt;
    if (C.dq) { const q = C.dq * k; C.dq -= q; C.q += q; }
    const vx = (car.vx || 0) + dx, vz = (car.vz || 0) + dz;
    car.vx = vx; car.vz = vz;
    if (car.player) { car._yawRate = (car._yawRate || 0) + dw; car.v = vx * Math.sin(car.heading) + vz * Math.cos(car.heading); }
    else { car.spin = (car.spin || 0) + dw; car.v = Math.hypot(vx, vz); }
  }
  /* ITS TAIL COMES UP. The bumper that stops it is lower than its middle, so a car stopped by its nose
     goes on over its front wheels: a few degrees, half a second, and the back drops on its springs. */
  function tailStep(car, dt) {
    const C = car._crash; if (!C || !(C.b || C.q) || !(dt > 0)) return;
    if (C.a) { C.b = C.q = 0; return; }
    const s = Math.sign(C.b || C.q), h = C.half, g0 = CP.G * h / (1.9 + h * h);
    C.q -= s * g0 * dt; C.b += C.q * dt;
    if (C.b * s > 0 && Math.abs(C.b) < 0.6) return;
    const v = Math.abs(C.q); C.b = 0; C.q = v > 0.55 ? s * v * 0.2 : 0;                    // (it lands, and once more a little)
    const sp = car._susp; if (sp) { sp.pv -= s * v * 0.75; sp.hv -= Math.min(0.55, v * h * 0.28); }
    if (v > 0.4 && nearCam2(car.pos.x, car.pos.z, 60)) thud(car, s, v);
  }
  // which face of the car looks along (nx,nz)
  function faceAt(car, nx, nz) {
    const s = Math.sin(car.heading || 0), c = Math.cos(car.heading || 0), f = nx * s + nz * c, u = nx * c - nz * s;
    return Math.abs(f) >= Math.abs(u) ? (f > 0 ? "front" : "rear") : (u > 0 ? "left" : "right");
  }
  const kindFace = (f) => (f === "left" || f === "right" ? "side" : f);
  // steel in the way: what it was built with (car.steel 0..1: a president's car), plate bolted on that side, a bar or a blade in front of the nose
  const steelOn = (car, face) => (car.steel > 0 ? car.steel : 0) + (!car.mods ? 0 : (car.mods.plates && CBZ.carPlates ? CBZ.carPlates.cover(car, face) : 0) + (face === "front" && CBZ.carFittings ? CBZ.carFittings.front(car) : 0));
  const steel = (car, face, F) => { const k = steelOn(car, face); return k > 0 ? CP.plated(F, k) : F; };
  function nearCam2(x, z, r) { const c = CBZ.camera.position; return (x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) < r * r; }

  const _spec = { W: 1.9, L: 4.6, wb: 2.8, t: 1.6, rear: false, doors: null }, _hurtB = {};
  const rearEngine = (car) => !!(CBZ.engineBay && CBZ.engineBay.isRear(CBZ.engineBay.kindOf(car)));
  /* ONE CAR TAKES ITS SHARE: folded metal, the motor, the roll, the people,
     and whether its driver still has it. (nx,nz) points out of this car toward
     what it met at (px,pz); y the height of the blow; b the crash. */
  function takeHit(car, face, nx, nz, px, pz, y, b) {
    if (car.player && b.ebs > 1.2) CBZ.playLog?.log("crash",b.ebs,b.w);
    const C = crashOf(car), d = vehicleDims(car), W = kindFace(face) === "side" ? d.length || 4.6 : d.width || 1.9;
    C[face] += b.depth * Math.min(1, b.w / W);
    if (b.col && b.w < 0.75 && b.depth > 0.12 && kindFace(face) !== "side") { C.post = b.col; C.postF = face; C.postD = Math.max(b.depth, C.post === b.col ? C.postD + b.depth : 0); }
    const sev = 2 * b.ebs, shield = steelOn(car, face); let fold = null;                     // (as it was when it was hit: it may be off a moment later)
    if (b.depth > 0.015) {
      const s = Math.sin(car.heading || 0), c = Math.cos(car.heading || 0), rx = px - car.pos.x, rz = pz - car.pos.z, D = CBZ.carDoors ? CBZ.carDoors(car) : null;
      fold = CP.foldOf(face, rx * c - rz * s, rx * s + rz * c, -(nx * c - nz * s), -(nx * s + nz * c), b.depth, b.w, d.width || 1.9, d.length || 4.6);
      _spec.W = d.width || 1.9; _spec.L = d.length || 4.6; _spec.wb = d.wheelbase || _spec.L * 0.6; _spec.t = _spec.W * 0.84; _spec.rear = rearEngine(car); _spec.doors = D;
      const wet = CP.partsOf(car).cool; car._parts.flats = car._flats | 0;
      if (car.mods && car.mods.plates && CBZ.carPlates) CBZ.carPlates.bent(car, face, b.depth);
      if (car.mods && car.mods.booster && CBZ.carRocket) CBZ.carRocket.bent(car, face, b.depth);
      if (car.mods && (car.mods.bar || car.mods.wedge) && CBZ.carFittings) CBZ.carFittings.bent(car, face, b.depth);
      CP.breakParts(car._parts, fold, _spec, b.ebs, function (k, i) { if (k === "flat") { car._flats |= 1 << i; emitTireSmoke(car, i & 1 ? -1 : 1); } });
      C.jam = CP.drive(100, car._parts, 0, _hurtB).lock | car._parts.gone;
      if (car._raceCar && b.ebs * 2 >= CRASH.raceForceFire) car._parts.fuel = 1;            // a race car's fuel cell holds longer than a tank, not for ever
      if (CBZ.carFluids) CBZ.carFluids.add(car);
      if (!wet && car._parts.cool && CBZ.crashBurst && (car.engineHp == null || car.engineHp > 0) && nearCam2(car.pos.x, car.pos.z, 90)) CBZ.crashBurst.steam(car, b.ebs > 5);
    }
    if (b.ebs > 1.2) {
      // Reserve this tick for contact, witnesses and occupants. Background
      // pool growth can resume next tick, even on a slow device.
      if (car.player && CBZ.isMobileDevice) CBZ.cityImpactAt = CBZ.now;
      crumpleCar(car, Math.min(0.9, (b.ebs - 1) * 0.028), { x: nx, z: nz });
      if (CBZ.cityCarImpact) {
        const o = { depth: b.depth, fold: fold, vel: b.rel };
        const at = { x: px, y: (car.group ? car.group.position.y : 0) + (car.dims && car.dims.height || d.height || 1.5) * 0.4, z: pz }, into = { x: -nx, y: 0, z: -nz }, e = Math.max(b.ebs, Math.min(6, b.slip * 0.3));
        CBZ.cityCarImpact(car, at, into, e, o);                                             // (crashdeform.js spreads what it costs over the next frames)
      }
      if (car._flats) applyFlatVisual(car);
      // (the bar, the blade and the plate take it before the motor does)
      damageEngine(car, CP.engineLoss(b.ebs, face === (rearEngine(car) ? "rear" : "front")) / (1 + 1.1 * shield), false);
    }
    // the blow lands above or below its middle: it rocks on its springs, or goes over
    const P = rollOf(car), s = Math.sin(car.heading || 0), c = Math.cos(car.heading || 0);
    const lat = b.dx * c - b.dz * s, sc = b.scoop > 0 && Math.abs(C.a) < 0.35 ? CP.scoop(b.scoop) : 0; b.scoop = 0;
    // (scooped: up on the side the blade is under and over the other; end on, over the corner it caught; already going over, on the way it goes)
    const p = sc && Math.abs(C.p) > 0.5 ? Math.sign(C.p) * sc * 0.4 : sc ? -(Math.abs(lat) > 0.12 * b.dv ? Math.sign(lat) : -Math.sign((px - car.pos.x) * c - (pz - car.pos.z) * s) || 1) * sc : CP.kick(lat, y, P, b.trip);
    if (b.lean && Math.abs(C.a) > 0.6) C.p *= 0.6; b.lean = false;                         // (already over, and somebody leans on it: he holds it, he does not spin it)
    if (!car._susp && !car._husk && CBZ.carDyn && carDrawn(car)) car._susp = CBZ.carDyn.newSusp();
    if (Math.abs(p) > 0.62 || C.a) C.p += p; else if (car._susp) car._susp.rv += p * 0.8;
    const along = b.dx * s + b.dz * c; if (car._susp) car._susp.pv += along * -0.12;       // nose down as it stops
    // and over its front wheels, by how far its middle is above the bumper (hit from behind: its nose comes up, less)
    if (Math.abs(along) > 3.5 && !onTwoWheels(car) && !b.trip && kindFace(face) !== "side") {
      C.half = (d.wheelbase || (d.length || 4.6) * 0.6) / 2; const arm = Math.max(0.14, Math.min(0.32, P.h - y + 0.2)) * (along < 0 ? 1 : 0.45);
      C.dq = Math.max(-1.25, Math.min(1.25, -along * arm / (1.9 + C.half * C.half)));
    }
    if (CBZ.crashCabin && !onTwoWheels(car)) CBZ.crashCabin.jolt(car, along, lat, face === "front" && b.dv > 6.4 && !car._raceCar && !/semi|truck/.test(bodyKind(car)) && !CP.body(metalOf(car)).bare);
    if (car.player) {
      C.aids = Math.max(C.aids, b.dv > 2.5 ? Math.min(1.6, 0.3 + b.dv * 0.09) : 0);
      const f = b.vx * s + b.vz * c, u = b.vx * c - b.vz * s;
      if (b.dv > 2.5 && (Math.abs(u) > 2.5 || Math.abs(b.w1) > 1.2 || Math.abs(f) < 1)) C.on = true;
      car.lastCrashScore = Math.max(car.lastCrashScore || 0, Math.round(sev));
      peopleHit(car, b, face, fold, 0); hurtInside(car, b, face, fold, 0);
      return;
    }
    // a knock its driver drives on from; a real one he does not drive out of until it is over
    if (car._runaway && (b.dv > 5 || (!car.abandoned && (car.ai || (car.npcDriver && !car.npcDriver.dead))))) car._runaway = false;       // he has a foot for the brake now; or the motor has died in gear
    C.on = true; C.still = false;
    C.daze = Math.max(C.daze, b.dv < 1.5 ? 0.25 : b.dv < 6.4 ? 0.3 + b.dv * 0.17 : Math.min(4.6, 1 + b.dv * 0.2));      // (a hard one: he sits there and finds out what has happened)
    C.hard = Math.max(C.hard || 0, b.dv);
    car.wreckT = Math.max(car.wreckT || 0, C.daze);
    car.pullover = 0; car.turning = false;                                                 // whatever it was doing
    if (car._proxy && CBZ.cityWakeCar) CBZ.cityWakeCar(car);
    if (face === "front" && b.ebs > 6 && HORNS.length < 2 && carHash(car.pos.x, car.pos.z, 933) < 0.4) HORNS.push({ car: car, w: 0.25, t: 7 + 16 * carHash(car.pos.x, car.pos.z, 934) });
    peopleHit(car, b, face, fold, 0);
  }
  /* ---- THE PEOPLE IN IT. crashphys.js inside() says how each fares, by his belt,
     his seat, the side that was hit and how far the door came in. You put your
     belt on once you are under way: jump in and floor it and you have none. */
  const BELT_T = 2.5, CRASH_ONE = 1.6, YOURS = 0.45, _iw = { belt: true, bag: false, rear: false, face: null, near: false, intr: 0, rolls: 0, hole: false, u: 0 }, _io = {};
  // two wheels: no belt, no bag, no cage; he goes over the bars
  const onTwoWheels = (car) => bodyKind(car) === "motorcycle" || !!(car._playerCarFeel && car._playerCarFeel.twoWheel);
  function fare(car, b, face, fold, row, side, z, belt, u, rolls) {
    const w = _iw, P = car._parts, G = CBZ.carGlass, id = (row ? "R" : "F") + (side > 0 ? "L" : "R"); w.belt = belt; w.face = face; w.rear = row > 0; w.rolls = rolls || 0; w.u = u;
    w.bag = face === "front" && row === 0 && !/semi|truck/.test(bodyKind(car)) && !car._raceCar && !(w.bare = !!CP.body(metalOf(car)).bare);
    w.near = !!fold && fold.side && side !== 0 && (fold.p.x > 0) === (side > 0); w.intr = w.near ? CP.intrusion(fold, side * (vehicleDims(car).width || 1.9) * 0.42, z) : 0;
    w.hole = !!(G && G.isBroken(car, face === "front" ? "windshield" : "door_" + id)) || !!(P && P.doors[id] >= 2);
    w.open = onTwoWheels(car); if (w.open) { w.belt = w.bag = false; w.hole = true; w.near = false; }
    return CP.inside(b.dv, w, _io);
  }
  function hurtInside(car, b, face, fold, rolls) {
    if (!canHurtDriver()) return;
    const S = playerSeatOf(car), o = fare(car, b, face, fold, (S && S.row) || 0, S ? S.side || 0 : 1, (S && S.z) || 0, (car._beltT || 0) > BELT_T, carHash(car.pos.x, car.pos.z, 911), rolls), out = o.out;
    /* `harm` is out of a hundred, for anybody; you have two hundred in the city and take six tenths of
       what is dealt (death.js CITY_DR). You drive into more in an hour than he does in his life, so a car
       costs you YOURS of what it costs the man beside you: belted, a wall at 60 km/h is a tenth of you, at
       110 half, and from about 145 you do not get out. A CRASH IS ONE CRASH: the car comes off the wall
       into the lamp and back, and each of them was charged in full. Within CRASH_ONE only what a later knock
       has over the worst so far is added. (Two wheels: as it was, he is thrown clear and pays on the road.) */
    const P = CBZ.player, bike = g.mode !== "city" || onTwoWheels(car), now = (CBZ.now || performance.now()) / 1000, k = bike ? 1 : (P.maxHp || 200) / 100 / 0.6;
    let harm = o.harm;
    if (!bike) {
      harm *= YOURS;
      const was = car._crashT != null && now - car._crashT < CRASH_ONE ? car._crashPaid || 0 : 0;
      car._crashT = now; car._crashPaid = Math.max(was, harm); harm = Math.max(0, harm - was);
    }
    const dmg = Math.round(harm);
    if (dmg >= 6) hurtDriver(Math.round(dmg * k), car.pos.x, car.pos.z, rolls ? "rolled the car" : face === "under" ? "came down hard" : "car crash", false, null, dmg < 100);
    if (dmg >= 6 && !P.dead) P._hurtT = Math.max(P._hurtT || 0, Math.min(18, 3.5 + dmg * 0.22));
    if (out && !CBZ.player.dead) throwYou(car, out, b);
  }
  // everybody else in it. A face behind glass is made a person only if something happens to him that you can see.
  function peopleHit(car, b, face, fold, rolls) {
    if (b.dv < 4 && !rolls) return;
    const seats = car.occ && car.occ.seats, drv = car.npcDriver; let drvIn = false;
    if (seats) for (let i = 0; i < seats.length; i++) {
      const st = seats[i]; if (st.gone || (st.ped && st.ped.dead)) continue;
      if (st.ped && st.ped === drv) drvIn = true;
      const p = st.ped, kid = !!(p && p.child), S = SEATS() && SEATS().seat(car, st.slot), u = carHash(car.occ.hx + (rolls || 0) * 7, car.occ.hz, 900 + i * 13);
      const crook = !!(p && (p._njCarjack || p._dbRole || p.gang)), belt = kid || carHash(car.occ.hx, car.occ.hz, 960 + i * 17) < (crook ? CP.BELT.crook : car._crewIn ? CP.BELT.police : st.row ? CP.BELT.rear : CP.BELT.front);
      const o = fare(car, b, face, fold, st.row || 0, S ? S.side || 0 : st.side, (S && S.z) || 0, belt, u, rolls), harm = kid ? Math.min(20, o.harm) : o.harm, out = kid ? null : o.out;
      if (harm < 4) continue;
      st.harm = (st.harm || 0) + harm;
      const seen = nearCam2(car.pos.x, car.pos.z, 45);
      if (st.ped || ((st.harm >= 100 || out) && seen)) suffer(car, st, out, b);
      if (st.harm >= 100 && st.slot === "driver") { car.abandoned = true; car.npcWanted = 0; }
    }
    // a man with no seat record (a thief, a scripted driver)
    if (drv && !drv.dead && !drvIn && car.npcDriver === drv) {
      const o = fare(car, b, face, fold, 0, 1, 0, carHash(car.pos.x, car.pos.z, 961) < CP.BELT.crook, carHash(car.pos.x, car.pos.z, 917), rolls);
      if (o.harm >= (drv.hp || 100)) killNpcDriverInCar(car); else if (o.harm > 25) { drv.hp = Math.max(1, (drv.hp || 100) - o.harm); drv.fear = Math.max(drv.fear || 0, 6); }
    }
  }
  /* WHAT IS SLOW ABOUT IT WAITS ITS TURN. How each of them fares is settled at the
     contact; making a stranger a person, killing him and throwing him are each
     worth a frame, and there can be four of them in two cars. One a frame, those
     who are thrown first. */
  const ward = [];
  function suffer(car, st, out, b) {
    for (let i = 0; i < ward.length; i++) if (ward[i].st === st) { ward[i].out = ward[i].out || out; return; }
    ward.push({ car: car, st: st, out: out, v0x: b.v0x, v0z: b.v0z, made: !!st.ped });
    if (out) ward.sort(function (x, y) { return (y.out ? 1 : 0) - (x.out ? 1 : 0); });
  }
  function wardTick() {
    const w = ward.shift(), st = w.st; if (!w.car.group || !w.car.group.parent || st.gone) return;
    if (!st.ped) { if (w.made) return; const h = st.harm; st.harm = 0; const ok = occPromoteSeat(w.car, st, !w.out); st.harm = h; if (ok) { w.made = true; ward.unshift(w); } else if (!w.out && st.H && st.H.J) ward.push(w); return; }
    seatHurt(w.car, st, w.out, w);
  }
  // what has added up on this seat, on the person in it (also when a hurt stranger is first seen close: occPromoteSeat)
  function seatHurt(car, st, out, b) {
    const p = st.ped, harm = st.harm || 0; if (!p || p.dead || !(harm > 0)) return;
    st.harm = 0; const mine = !!car._burnByPlayer, v = carVel(car), l = Math.hypot(v.x, v.z) || 1, dir = { x: v.x / l, y: 0, z: v.z / l };
    if (out && !p.child && nearCam2(car.pos.x, car.pos.z, 60) && throwOut(car, st, out, b, harm)) return;
    if (p.kind === "cop" && CBZ.cityHurtCop) { CBZ.cityHurtCop(p, harm, { byPlayer: mine, dir: dir, force: 0, cause: carCause(car, "killed in the crash") }); return; }
    if (harm >= (p.hp || 100)) {
      if (p === car.npcDriver) killNpcDriverInCar(car);
      else if (CBZ.cityKillPed) CBZ.cityKillPed(p, { dir: dir, force: 0, fling: 0, byPlayer: mine }, carCause(car, "killed in the crash"));
      return;
    }
    p.hp = Math.max(1, (p.hp || 100) - harm); p.fear = Math.max(p.fear || 0, 5); p.alarmed = Math.max(p.alarmed || 0, 5);
    if (harm > 55 && p === car.npcDriver) car.abandoned = true;                               // in no state to drive
  }
  // the middle of his hips
  const _hipA = THREE ? new THREE.Vector3() : null, _hipB = THREE ? new THREE.Vector3() : null;
  function hipsOf(ch, out) {
    const P = ch && ch.parts; if (!P || !P.ll || !P.rl) return null;
    P.ll.getWorldPosition(out); P.rl.getWorldPosition(_hipB); return out.add(_hipB).multiplyScalar(0.5);
  }
  /* OUT THROUGH THE GLASS (city/ragdoll.js ragdollOut): he keeps the speed the car had before the hit, which is more
     than it has now, so he goes on out of his seat, head first through the screen, over the hood and into whatever it
     was. At most two of a car, never a child. */
  function throwOut(car, st, how, b, harm) {
    const p = st.ped, C = crashOf(car); if (!CBZ.ragdollOut || (C.thrown || 0) >= 2) return false;
    const ch = p.char, sd = st.side || 1, bike = onTwoWheels(car), pane = bike ? null : how === "front" ? "windshield" : "door_" + (st.row ? "R" : "F") + (sd > 0 ? "L" : "R");
    const fit = p.group ? p.group.scale.y : 1, at = hipsOf(ch, new THREE.Vector3());
    C.thrown = (C.thrown || 0) + 1;
    if (SEATS()) SEATS().release(car, st.slot);
    if (p._npcAttached && CBZ.cityUnseat) { try { CBZ.cityUnseat(p, { state: "walk", keepPose: true }); } catch (e) {} }
    seatLeft(car, st, p);
    if (p.group) { p.group.visible = true; if (at && hipsOf(ch, _hipA)) p.group.position.add(at).sub(_hipA); p.pos.copy(p.group.position); }      // (out of the seat he is his own size again: about his hips, not his heels)
    const dead = harm >= (p.hp || 100), dir = { x: Math.sin(car.heading || 0), y: 0, z: Math.cos(car.heading || 0) }, mine = !!car._burnByPlayer;
    let ok = false; try { ok = CBZ.ragdollOut(p, car, { pane: pane, side: sd, vx: b.v0x || 0, vz: b.v0z || 0, fit: fit }); } catch (e) {}
    if (!ok) {                                                                                // no slot for him: he lies where he would have come down
      const f = pane === "windshield" || !pane ? (vehicleDims(car).length || 4.6) * 0.5 + 1.4 : 0, w = f ? 0 : sd * ((vehicleDims(car).width || 1.9) / 2 + 0.8);
      p.pos.set(car.pos.x, car.group ? car.group.position.y : 0, car.pos.z); if (CBZ.bodyMove) CBZ.bodyMove(p.pos, dir.z * w + dir.x * f, 0, dir.z * f - dir.x * w, { posture: "down", cars: false });      // (as far as it is free: what the car hit stands there)
      p.pos.y = CBZ.floorAt ? +CBZ.floorAt(p.pos.x, p.pos.z, (car.group ? car.group.position.y : 0) + 0.5) || 0 : 0;
      if (p.group) p.group.position.copy(p.pos);
    }
    if (dead && p.kind === "cop" && CBZ.cityHurtCop) CBZ.cityHurtCop(p, harm + 200, { byPlayer: mine, dir: dir, force: 0 });
    else if (dead && CBZ.cityKillPed) CBZ.cityKillPed(p, { dir: dir, force: 0, fling: 0, byPlayer: mine }, carCause(car, "thrown from the car"));
    else { p.hp = Math.max(1, (p.hp || 100) - harm); p.fear = 9; }
    if (!p.dead) p.ko = Math.max(p.ko || 0, 3 + harm * 0.05);                                 // read when he comes to rest: how long he lies there
    if (st.slot === "driver") car.abandoned = true;
    return true;
  }
  // the seat is empty now, and every record says so (chase.js reads npcDriver, inCar and controlled)
  CBZ.carSeatLeft = seatLeft;
  function seatLeft(car, st, p) {
    p.inCar = null; p.controlled = false; p._occCar = null; p._occSeat = null;
    st.ped = null; st.spawned = false; st.frozen = false; st.gone = true; if (st.blob) st.blob.visible = false;
    if (car.npcDriver === p) { car.npcDriver = null; car._occOwnsDriver = false; }
    if (car.occ) car.occ.rigs = Math.max(0, car.occ.rigs - 1);
    if (car._occRigged && (!car.occ || car.occ.rigs <= 0)) { car._occRigged = false; occRigCars = Math.max(0, occRigCars - 1); }
  }
  // you, the same way
  function throwYou(car, how, b) {
    if (!CBZ.ragdollOut || !CBZ.cityExitVehicle) return;
    const P = CBZ.player, ch = CBZ.playerChar, C = crashOf(car), S = playerSeatOf(car), sd = S && S.side || 1, k = { vx: car.vx || 0, vz: car.vz || 0, spin: car._yawRate || 0 };
    const pane = onTwoWheels(car) ? null : how === "front" ? "windshield" : "door_" + (S && S.row ? "R" : "F") + (sd > 0 ? "L" : "R"), at = ch && hipsOf(ch, new THREE.Vector3()), fit = ch && ch.group ? ch.group.scale.y : 1;
    CBZ.cityExitVehicle();
    if (P.driving) return;                                                                    // (somewhere you cannot be put out)
    car.vx = k.vx; car.vz = k.vz; car.v = Math.hypot(k.vx, k.vz); car.spin = k.spin; C.on = true; C.still = false; car.abandoned = true;      // it goes on without you
    if (ch && ch.group) {
      if (at && hipsOf(ch, _hipA)) ch.group.position.add(at).sub(_hipA);
      P.pos.copy(ch.group.position);
    }
    CBZ.ragdollOut(CBZ.city && CBZ.city.playerActor || { isPlayer: true }, car, { pane: pane, side: sd, vx: b.v0x || 0, vz: b.v0z || 0, fit: fit });
    if (CBZ.city && CBZ.city.note) CBZ.city.note(onTwoWheels(car) ? "Over the bars." : "No belt.", 1.6);
  }
  /* THEY GET OUT OF IT, one after the other: a car that is not going anywhere, on
     its wheels, its side or its roof. Whoever was upside down goes out on his
     hands and knees; the hurt take their time. */
  const leaving = [];
  function evacuate(c) { c._leaving = !c._occUnmade; if (leaving.indexOf(c) < 0) { c._outT = 0.4 + carHash(c.pos.x, c.pos.z, 921) * 1.8; leaving.push(c); } }
  // a door that opens onto the other car's hood is no way out: the one across the seats, if that is free, or he waits
  function wayOut(c, st) {
    const W = CBZ.crashWitness; if (!W) return st.slot; const free = (id) => { const q = occDoorSpot(c, st.side, st.row, null, id); return !W.blocked(c, q.x, q.z) && !(c._parts && c._parts.doors && c._parts.doors[(SEATS() && SEATS().seat(c, id) || {}).doorId] === 1); };
    if (free(st.slot)) return st.slot;
    for (const id of st.row ? ["rearL", "rearR"] : ["driver", "shotgun"]) if (id !== st.slot && SEATS() && SEATS().seat(c, id) && !(c.occ && c.occ.seats.some((q) => q.slot === id && !q.gone)) && free(id)) return id;
    return null;
  }
  function leaveTick(dt) {
    for (let i = leaving.length - 1; i >= 0; i--) {
      const c = leaving[i]; if (!c.group || !c.group.parent || c.player || c.dead) { c._leaving = false; leaving.splice(i, 1); continue; }
      if ((c._outT -= dt) > 0) continue;
      if (Math.hypot(c.vx || 0, c.vz || 0) > 1.5) { c._outT = 0.2; continue; }                // nobody steps out of it while it is still going
      // they have just seen him shot: whoever runs from it is out of every door at once; the rest get out after
      if (c._shotAt) { if (!occSoon(c)) { c._outT = 0.03; continue; } const q = c._shotAt; c._shotAt = null; if (occBail(c, q.x, q.z)) { c._outT = 1.4; continue; } }
      if (c.npcDriver && c.npcDriver.dead && occCorpseStays(c, c.npcDriver)) { c.npcDriver = null; c._occOwnsDriver = false; }      // (he was hurt when it stopped, and died of it)
      c._outT = 1.1 + carHash(c.pos.x + leaving.length, c.pos.z + (c._outN = (c._outN || 0) + 1), 922) * 2.2; const over = CP.lying(c._crash ? c._crash.a : 0) !== 0, near = nearCam2(c.pos.x, c.pos.z, 45), seats = (c.occ && c.occ.seats) || []; let st = null, wait = 0;
      for (let k = 0; k < seats.length && !st; k++) { const q = seats[k]; if (q.gone || (q.ped && (q.ped.dead || q.ped.hostage)) || (!q.ped && (q.harm || 0) >= 100)) continue; if (q.ped && q.ped.ko > 0) { wait = 2.5; continue; }      // (out cold, or too far gone to move: he stays in it till he comes round or dies)
        if (!near && !q.ped) { if (CBZ.npcTransitionSafe && !CBZ.npcTransitionSafe(c.pos.x, c.pos.z, { minDistance: 45, maxDistance: 200, occlusion: true })) { wait = 2.5; continue; }      // (nobody is gone from his seat while you look)
          q.gone = true; if (q.blob) q.blob.visible = false; continue; } st = q; }
      if (!st && wait) { c._outT = wait; continue; }
      if (!st) { if (c.npcDriver && !c.npcDriver.dead) ejectNpcDriver(c); c._leaving = false; leaving.splice(i, 1); continue; }
      if ((!st.ped || st.ped._tailorJ) && !occSoon(c, st.slot)) { c._outT = 0.03; c._outN--; continue; }
      const p = st.ped || CBZ.carSeatTake(c, st); if (!p) { leaveSeat(c, st); continue; } if (p.dead || st.ped !== p) continue;
      const hurt = p.hp < (p.maxHp || 100) * 0.6, via = over ? st.slot : wayOut(c, st); if (!via) { if ((c._outN || 0) < 9) continue; leaving.splice(i, 1); continue; }     // (wedged in: they stay where they are until somebody cuts them out)
      occStepOut(c, st, { state: "walk", crawl: over, via: via });
      if (over) { p.fear = Math.max(p.fear || 0, 4); p.ko = Math.max(p.ko || 0, 1.6); } else p.fear = Math.max(p.fear || 0, 1);
      if (!over && CBZ.crashWitness) CBZ.crashWitness.out(p, c, hurt ? 45 : (p.maxHp || 100) - p.hp, 9);
    }
  }
  // the back of a car comes down on its tyres: dust off the arches, a dull bang
  function thud(car, s, v) {
    const h = car.heading || 0, k = -s * (car._crash ? car._crash.half : 1.4);
    if (CBZ.crashBurst) CBZ.crashBurst.thud(car.pos.x + Math.sin(h) * k, car.pos.z + Math.cos(h) * k, v);
    if (CBZ.carAudio && CBZ.carAudio.bump) { try { CBZ.carAudio.bump(v); } catch (e) {} }
  }
  function crashShow(x, z, v, ebs, dir, own, a, b, wide) {
    const hard = ebs >= CP.HARD, cat = ebs >= CP.TOTAL;
    if (!own && !nearCam2(x, z, 80)) return;
    crashBurst(x, z, v, hard, cat, dir, ebs, a, b, wide);
    if (a && ebs > 2.6 && CBZ.crashWitness) { const f = () => CBZ.crashWitness.saw(x, z, ebs, a, b); if (!(CBZ.impact && CBZ.impact.later && CBZ.impact.later("car.seen", f))) f(); }
    if (a && CBZ.crashScene) CBZ.crashScene.report(a, b, x, z, ebs);
    // felt through the car: shake and sound, never by slowing the world or taking your view
    if (CBZ.shake) CBZ.shake(own ? (cat ? 2.0 : hard ? 1.1 : Math.min(0.45, 0.08 + ebs * 0.05)) : Math.min(0.7, 0.08 + ebs * 0.04));
    if (CBZ.carAudio && CBZ.carAudio.crash) { const q = !own && CBZ.player && CBZ.player.pos; CBZ.carAudio.crash(ebs, q ? { dist: Math.hypot(x - q.x, z - q.z) } : null); }        // (it was the sound of a fist, as loud across the road as in your own car)
  }

  const _co = {}, _ck = { a: 0, b: 0, Ea: 0, Eb: 0 }, _ba = {}, _bb = {};
  function share(b, dvx, dvz, vx, vz, w1, depth, w, ebs, slip, rel, col) {
    b.dx = dvx; b.dz = dvz; b.dv = Math.hypot(dvx, dvz); b.v0x = vx - dvx; b.v0z = vz - dvz; b.vx = vx; b.vz = vz; b.w1 = w1; b.depth = depth; b.w = w; b.ebs = ebs; b.slip = slip; b.rel = rel; b.col = col; b.trip = false;
    return b;
  }
  // how much of two boxes lies face to face along the contact, and the sine between their faces
  function meeting(A, B, nx, nz, out) {
    const tx = -nz, tz = nx, a = A.cx * tx + A.cz * tz, b = B.cx * tx + B.cz * tz, ra = VC.radiusOn(A, tx, tz), rb = VC.radiusOn(B, tx, tz);
    out.over = Math.min(a + ra, b + rb) - Math.max(a - ra, b - rb);
    const x = Math.abs(A.fx * B.fz - A.fz * B.fx); out.sn = Math.min(x, Math.sqrt(Math.max(0, 1 - x * x)));
    return out;
  }
  const _mt = { over: 0, sn: 0 };
  /* TWO CARS MEET. A bumper at walking pace is a push; anything more is folded
     metal, and both of them are thrown the way their weights say. */
  // (part: only a corner caught, that share of the blow: the rest of both goes on past)
  function crashCars(a, b, nx, nz, px, pz, part) {
    const A = bodyOf(a, _cbA, _rcA), B = bodyOf(b, _cbB, _rcB), o = CP.contact(A, B, nx, nz, px, pz, 0.45, _co);
    if (part < 1 && o.vn > 0) { o.ax = A.vx + (o.ax - A.vx) * part; o.az = A.vz + (o.az - A.vz) * part; o.aw = A.w + (o.aw - A.w) * part; o.bx = B.vx + (o.bx - B.vx) * part; o.bz = B.vz + (o.bz - B.vz) * part; o.bw = B.w + (o.bw - B.w) * part; o.E *= part; }
    if (o.vn <= 0.02) return;
    if (o.vn < 1.2) { nudge(a, o.ax, o.az, o.aw); nudge(b, o.bx, o.bz, o.bw); return; }
    if (CBZ.road && CBZ.road.met) CBZ.road.met(a, b, o.vn, px, pz);
    meeting(_rcA, _rcB, nx, nz, _mt);
    const fa = faceAt(a, nx, nz), fb = faceAt(b, -nx, -nz), Ca = crashOf(a), Cb = crashOf(b);
    const Fa = steel(a, fa, CP.faceOf(metalOf(a), kindFace(fa), Ca[fa])), Fb = steel(b, fb, CP.faceOf(metalOf(b), kindFace(fb), Cb[fb]));
    let w = CP.width(_mt.over, _mt.sn, 0.4), k = CP.crush(o.E, w, Fa, Fb, _ck);
    if (_mt.sn > 0.09) { w = CP.width(_mt.over, _mt.sn, k.a + k.b); k = CP.crush(o.E, w, Fa, Fb, _ck); }
    const T = CP.rideTime(k.a + k.b, o.vn), ea = CP.barrier(k.Ea, A.m), eb = CP.barrier(k.Eb, B.m), ebs = Math.max(ea, eb), hard = ebs >= CP.HARD;
    const aInto = Math.max(0, A.vx * nx + A.vz * nz), bInto = Math.max(0, -(B.vx * nx + B.vz * nz)), aRammer = aInto >= bInto;
    const own = a.player || b.player, sev = 2 * ebs, y = (CP.body(metalOf(a)).b + CP.body(metalOf(b)).b) / 2;
    /* YOU RAMMED SOMEBODY (you brought the speed into the contact): into a
       police car it is the officers' own report (police.js cityPoliceUnitHit);
       a hard hit into an occupied car is reckless driving, called in by whoever
       saw it (law.js copWitness). */
    if (own && (a.player ? aRammer : !aRammer) && CBZ.economyMode && CBZ.economyMode()) {
      const other = a.player ? b : a; let police = false;
      if (CBZ.cityPoliceUnitHit) { try { police = !!CBZ.cityPoliceUnitHit(other, "ram", sev); } catch (e) {} }
      if (!police && hard && CBZ.cityCrime && CBZ.carOccupied && CBZ.carOccupied(other)) CBZ.cityCrime(20, { x: other.pos.x, z: other.pos.z, type: "reckless" });
    }
    if (own) { const mine = a.player ? aRammer : !aRammer; if (mine || a.player) a._burnByPlayer = true; if (mine || b.player) b._burnByPlayer = true; }
    handOver(a, o.ax, o.az, o.aw, T); handOver(b, o.bx, o.bz, o.bw, T);
    const rel = { x: A.vx - B.vx, z: A.vz - B.vz }, slip = o.slip, vn = o.vn;
    share(_ba, o.ax - A.vx, o.az - A.vz, o.ax, o.az, o.aw, k.a, w, ea, slip, rel, null);
    share(_bb, o.bx - B.vx, o.bz - B.vz, o.bx, o.bz, o.bw, k.b, w, eb, slip, { x: -rel.x, z: -rel.z }, null);
    _ba.lean = _bb.lean = true; _ba.scoop = b.mods && b.mods.wedge && fb === "front" ? vn : 0; _bb.scoop = a.mods && a.mods.wedge && fa === "front" ? vn : 0;        // (a ram's blade goes under what it meets)
    takeHit(a, fa, nx, nz, px, pz, y, _ba);
    takeHit(b, fb, -nx, -nz, px, pz, y, _bb);
    if (own && CBZ.cityRankEvent) CBZ.cityRankEvent("crash", { speed: sev, hard: hard, catastrophic: ebs >= CP.TOTAL, carA: a, carB: b });
    // (two cars meeting break no building's glass; one thrown into a shop front breaks it by touching it)
    crashShow(px, pz, vn, ebs, { x: nx, z: nz }, own, a, b, w);
  }

  /* WHAT RUNS OVER CARS AND IS NONE (city/overrun.js: tanks, the army's lorries). meet: the same crash, one side of it a hull
     (A as crashphys.js bodyOf, its box AB, F its face), `soft` the share of the blow that goes along; gives what the hull is left with. */
  CBZ.carLaw = {
    VC: VC, solid: solidCar, dims: vehicleDims, kg: carKg, box: carBox, rear: rearEngine,
    meet: function (A, AB, b, nx, nz, px, pz, F, soft, own) {
      const B = bodyOf(b, _cbB, carBox(b, _rcB)), o = CP.contact(A, B, nx, nz, px, pz, 0.45, _co); if (o.vn <= 0.02) return null;
      if (own) b._burnByPlayer = true; if (b._proxy) wakeCar(b);
      if (soft < 1) { o.bx = B.vx + (o.bx - B.vx) * soft; o.bz = B.vz + (o.bz - B.vz) * soft; o.bw = B.w + (o.bw - B.w) * soft; o.ax = A.vx + (o.ax - A.vx) * soft; o.az = A.vz + (o.az - A.vz) * soft; o.E *= soft; }
      if (o.vn < 1.2) { nudge(b, o.bx, o.bz, o.bw); return o; }
      meeting(AB, _rcB, nx, nz, _mt); const fb = faceAt(b, -nx, -nz), Fb = steel(b, fb, CP.faceOf(metalOf(b), kindFace(fb), crashOf(b)[fb])), w = CP.width(_mt.over, _mt.sn, 0.4), k = CP.crush(o.E, w, F, Fb, _ck), eb = CP.barrier(k.Eb, B.m), vn = o.vn;
      handOver(b, o.bx, o.bz, o.bw, CP.rideTime(k.a + k.b, vn));
      share(_bb, o.bx - B.vx, o.bz - B.vz, o.bx, o.bz, o.bw, k.b, w, eb, o.slip, { x: B.vx - A.vx, z: B.vz - A.vz }, null); _bb.scoop = 0; _bb.lean = true;
      takeHit(b, fb, -nx, -nz, px, pz, CP.body(metalOf(b)).b, _bb); crashShow(px, pz, vn, eb, { x: nx, z: nz }, !!(own || b.player), b, null, w); return o;
    },
    shift: function (b, dx, dz, dt) { b.pos.x += dx; b.pos.z += dz; if (b.player) { b.group.position.x = b.pos.x; b.group.position.z = b.pos.z; CBZ.player.pos.x = b.pos.x; CBZ.player.pos.z = b.pos.z; } else seatCar(b, dt); },
    // the weight is on it: it goes nowhere
    hold: function (b, dt) {
      const k = Math.exp(-dt * 7), C = crashOf(b); C.T = 0; const v = carVel(b); setVel(b, v.x * k, v.z * k, (b.player ? b._yawRate || 0 : b.spin || 0) * k); if (!b.player) { C.on = true; C.still = false; b.wreckT = Math.max(b.wreckT || 0, 1); }
    },
    // the first of it: whoever drives it is no driver any more, and all who can get out
    overrun: function (b, own) {
      if (b._proxy) wakeCar(b); const hurt = !b.dead && !b._overrun; b._overrun = true;
      if (hurt && CBZ.cityDamageCar) CBZ.cityDamageCar(b, 25, { crash: true, crumple: true, byPlayer: !!own, _wedgeHit: true });
      if (b.dead || b.player) return; b.ai = false; b.abandoned = true; b.npcWanted = 0; b.pullover = 0; b.turning = false; b._routeDrive = b._rrDrive = null; evacuate(b); b._outT = Math.min(b._outT, 0.35);
    },
    // the roof is on the seats
    inside: function (b, own, why) {
      if (own) b._burnByPlayer = true; const seats = (b.occ && b.occ.seats) || [], drv = b.npcDriver; let drvIn = false;
      for (let i = 0; i < seats.length; i++) {
        const st = seats[i], p = st.ped; if (st.gone || (p && p.dead)) continue; if (p && p === drv) drvIn = true;
        if (p && p.child) { occStepOut(b, st, { state: "walk", via: wayOut(b, st) || st.slot }); continue; }
        st.harm = 400; suffer(b, st, null, { v0x: 0, v0z: 0 });
      }
      if (drv && !drv.dead && !drvIn && b.npcDriver === drv) killNpcDriverInCar(b);
      if (b.player && canHurtDriver()) hurtDriver(9999, b.pos.x, b.pos.z, why || "crushed by a tank", false, null, false);
    },
    motor: function (b) { if (!b.dead) damageEngine(b, 200, false); },
    show: function (b) { if (b._flats) applyFlatVisual(b); if (CBZ.carFluids) CBZ.carFluids.add(b); if (CBZ.carDents) CBZ.carDents.show(b); },
  };

  /* A CAR AND SOMETHING THAT DOES NOT MOVE. hit = the contact collideVehicle
     found: only the speed INTO the face is the crash, the rest grinds along. */
  const _wb = VC.box(), _pushHit = { count: 0, nx: 0, nz: 1, px: 0, pz: 0, pen: 0, f: 0, col: null }, _meet = { x: 0, y: 0, z: 0, nx: 0, nz: 1, kg: 0, v: 0, E: 0, F: null, w: 0, h: 0, slip: 0, own: false, say: true, push: 0, house: true };
  function crashWall(car, hit, dt, again) {
    if (car._held && !again) { setVel(car, 0, 0, 0); return 0; }
    const box = carBox(car, _rcA), A = bodyOf(car, _cbA, box), nx = -hit.nx, nz = -hit.nz, col = hit.col, ST = CBZ.standing;
    // a kerb, a block, a flower bed: it takes the wheels away and the rest goes on over it
    const top = col && col.y1 != null ? col.y1 - (car.group ? car.group.position.y : 0) : 3, RP = rollOf(car), trip = top < RP.h, d = vehicleDims(car), own = !!car.player;
    A.low = 0; A.ux = Math.cos(car.heading || 0); A.uz = -Math.sin(car.heading || 0);
    let o = CP.contact(A, null, nx, nz, hit.px, hit.pz, 0.35, _co);
    if (o.vn <= 0.02) return 0;
    if (own && o.vn > 1.6) CBZ.playLog?.log("impact",o.vn,top);
    const face = faceAt(car, nx, nz), Cr = crashOf(car), wrapped = !!col && col === Cr.post, F = steel(car, face, CP.faceOf(metalOf(car), kindFace(face), wrapped ? Cr.postD : Cr[face]));
    /* DOES IT HOLD (city/standing.js)? A sign, a tree, a rail, somebody's wall, the front of a house: what is pressed harder than it
       stands goes, and the car goes on with what is left of its pace. A heavy one does it at a walk. */
    let R = null;
    if (ST && (o.vn >= 1.6 || A.m > 5000)) {
      const H = _meet; H.x = hit.px; H.y = car.pos.y || 0; H.z = hit.pz; H.nx = nx; H.nz = nz; H.kg = A.m; H.v = o.vn; H.E = o.E; H.F = F; H.slip = o.slip; H.own = own; H.house = o.E > 90 && (!trip || top > 0.1) && o.vn > 2; H.low = trip;      // (a front under its windows is no higher than a kerb of flowers: standing.js asks whose it is)
      H.w = kindFace(face) === "side" ? Math.min(2.6, d.length || 4.6) : d.width || 1.9; H.h = d.height || 1.5;
      // (the hole is where the car goes through, not where its corner touched: its middle, along its way, in the plane of the wall)
      { const tx = -nz, tz = nx, sl = Math.max(-0.8, Math.min(0.8, (A.vx * tx + A.vz * tz) / Math.max(0.5, A.vx * nx + A.vz * nz))), l = Math.hypot(1, sl), far = (hit.px - box.cx) * nx + (hit.pz - box.cz) * nz; H.dx = (nx + tx * sl) / l; H.dz = (nz + tz * sl) / l; H.cx = box.cx + (nx + tx * sl) * far; H.cz = box.cz + (nz + tz * sl) * far; }
      R = ST.meet(col, H); if (R && R.wait) { if (again !== "last") { if (!again) hold(car, hit); return o.vn; } R = null; }
    }
    if (!R && trip) { A.low = CP.low(Math.max(0.05, top * 0.6), RP); o = CP.contact(A, null, nx, nz, hit.px, hit.pz, 0.35, _co); if (o.vn <= 0.02) return 0; }
    if (o.vn < 1.6) {
      if (R) { setVel(car, A.vx + (o.ax - A.vx) * (1 - R.keep), A.vz + (o.az - A.vz) * (1 - R.keep), A.w); return o.vn; }
      setVel(car, o.ax, o.az, o.aw); if (car._crash) car._crash.T = 0;
      grind(car, hit, o.slip, dt);
      return o.vn;
    }
    let over = 1.6, sn = 0;
    if (col) { VC.setColliderBox(_wb, col); meeting(box, _wb, nx, nz, _mt); over = _mt.over; sn = _mt.sn; }
    let w = CP.width(over, sn, 0.4), k = CP.crush(o.E, w, F, null, _ck);
    if (sn > 0.09) { w = CP.width(over, sn, k.a); k = CP.crush(o.E, w, F, null, _ck); }
    Cr.n = (Cr.n || 0) + 1; Cr.vIn = o.vn;                                                 // (the probes count these)
    if (R) { if (!col || !col.give || col.give.mat) w = Math.max(w, 1.4); else w = 0.45; k.a = R.a; k.Ea = R.Ea; o.ax += (A.vx - o.ax) * R.keep; o.az += (A.vz - o.az) * R.keep; o.aw += (A.w - o.aw) * R.keep; }
    const vn = o.vn, slip = o.slip, E = R ? 0 : o.E, ebs = CP.barrier(k.Ea, A.m), hard = ebs >= CP.HARD;
    handOver(car, o.ax, o.az, o.aw, CP.rideTime(k.a, vn));
    share(_ba, o.ax - A.vx, o.az - A.vz, o.ax, o.az, o.aw, k.a, w, ebs, slip, { x: A.vx, z: A.vz }, R ? null : col); _ba.trip = trip && !R;
    takeHit(car, face, nx, nz, hit.px, hit.pz, top < 1 ? Math.max(0.05, top * 0.6) : CP.body(metalOf(car)).b, _ba);
    crashShow(hit.px, hit.pz, R ? Math.min(vn, 4 + ebs * 2) : vn, ebs, { x: hit.nx, z: hit.nz }, own, car, null, w);
    // what the building makes of it is the next frames' work (impactbus.js later): the car has enough to do in this one
    const cx = box.cx, cz = box.cz, px = hit.px, pz = hit.pz, after = (name, fn) => { if (!(CBZ.impact && CBZ.impact.later && CBZ.impact.later(name, fn))) fn(); };
    if (hard) after("car.shopglass", () => crushGlass(car, cx, cz, ebs >= CP.TOTAL, nx, nz, vn));
    if (own && CBZ.cityRankEvent) CBZ.cityRankEvent("crash", { speed: ebs, hard: hard, catastrophic: ebs >= CP.TOTAL, wall: true, car: car });
    // the wall that held has taken the same blow: its face shows it
    if (E > 160 && CBZ.cityDamageBuilding) after("car.wall", () => CBZ.cityDamageBuilding(px, (CBZ.floorAt ? CBZ.floorAt(px, pz) : 0) + 1.0, pz, E > 650 ? 1.4 : 0.8, { glass: false }));
    return vn;
  }
  /* THE HOUSE IS BEING CUT. Whether a front gives is known at once, the hole in it takes the cutter a frame or some; the car stands
     at the wall for these, with its pace put by, and goes on or is stopped. (Mostly it has none to wait for: `houseAhead`.) */
  const holds = [];
  function hold(car, hit) {
    const v = carVel(car); car._held = true; setVel(car, 0, 0, 0);
    holds.push({ car: car, vx: v.x, vz: v.z, w: car.player ? car._yawRate || 0 : car.spin || 0, t: 1.5, hit: { count: 1, nx: hit.nx, nz: hit.nz, px: hit.px, pz: hit.pz, pen: hit.pen, f: hit.f, col: hit.col } });
  }
  function stepHolds(dt) {
    for (let i = holds.length - 1; i >= 0; i--) {
      const H = holds[i], c = H.car; H.t -= dt; if (!c.group || !c.pos || c.dead) { c._held = false; holds.splice(i, 1); continue; }
      setVel(c, H.vx, H.vz, H.w); const S = CBZ.standing; S.waits = false; crashWall(c, H.hit, dt, H.t > 0 ? "more" : "last");
      if (S.waits && H.t > 0) { setVel(c, 0, 0, 0); continue; } c._held = false; holds.splice(i, 1);
    }
  }
  // what is heavy or fast enough has the house in its way cut before it is there
  let seeT = 0;
  function houseAhead(dt) {
    if (holds.length) stepHolds(dt); if ((seeT -= dt) > 0) return; seeT = 0.3; const P = CBZ.player, c = P && P.driving && P._vehicle, S = CBZ.structure; if (!c || !c.pos || !S || !S.aimAt || isMarineCar(c)) return;
    const v = carVel(c), l = Math.hypot(v.x, v.z), m = carKg(c); if (l < 4 || 0.0005 * m * l * l < (m > 6000 ? 90 : 450) || m < 6000 && CBZ.deviceClass === "phone") return;
    S.aimAt(c.pos.x, (c.pos.y || 0) + 1.2, c.pos.z, v.x / l, 0, v.z / l, 6 + l * 1.3);
  }
  CBZ.onUpdate(10.9, houseAhead);
  // an AI's car against something: a brush glances off, a blow is a crash like yours
  function bump(car, dt, e, mu, yaw) {
    const hit = car._wallHit; if (!hit || !hit.count || hit.f !== _vcFrame) return null; const v = carVel(car), vn = -(v.x * hit.nx + v.z * hit.nz);
    if (vn > 3.6 || vn > 0.6 && hit.col && hit.col.give && carKg(car) > 5000) { crashWall(car, hit, dt); return null; }
    return wallSlide(car, e, mu, yaw);
  }
  // something has come down on it (a post, a tree: city/standing.js): kJ on its roof at (x, z)
  CBZ.cityRoofHit = function (car, x, z, kJ) {
    if (!car || car.dead && car._husk || !(kJ > 1)) return; const d = vehicleDims(car), P = CP.partsOf(car), v = Math.min(9, Math.sqrt(kJ) * 1.1);
    P.roof = Math.min(1, P.roof + kJ / 90); if (CBZ.cityCarImpact) CBZ.cityCarImpact(car, { x: x, y: (car.group ? car.group.position.y : 0) + (d.height || 1.5), z: z }, { x: 0, y: -1, z: 0 }, 4 + v, { r: 0.8, depth: Math.min(0.45, kJ / 60) });
    if (car._susp) { car._susp.hv -= Math.min(1.4, v * 0.2); }
    if (CBZ.carAudio && CBZ.carAudio.crash) { const q = !car.player && CBZ.player && CBZ.player.pos; CBZ.carAudio.crash(Math.min(12, v), q ? { dist: Math.hypot(car.pos.x - q.x, car.pos.z - q.z) } : null); }
    if (car.player && CBZ.shake) CBZ.shake(Math.min(1, 0.2 + kJ / 40)); if (CBZ.carDents) CBZ.carDents.show(car);
  };
  // scraping along it: sparks, a screech, a line down the paint
  function grind(car, hit, along, dt) {
    if (along < 5 || !(dt > 0)) return;
    car._scrapeAmt = Math.min(0.8, 0.3 + along * 0.02);
    car._scrapeT = (car._scrapeT || 0) - dt;
    if (car._scrapeT > 0 || !(car.player || nearCam2(hit.px, hit.pz, 60))) return;
    car._scrapeT = 0.09;
    const f = faceAt(car, -hit.nx, -hit.nz), bit = f === "left" ? 1 : f === "right" ? 2 : 0;
    if (bit && !(CP.partsOf(car).mirrors & bit)) { car._parts.mirrors |= bit; if (CBZ.carDents) CBZ.carDents.show(car); }   // the first thing a flank gives up
    if (CBZ.crashBurst) CBZ.crashBurst.scrape(hit.px, hit.pz, car.group ? car.group.position.y : 0, along, car.vx || 0, car.vz || 0); else crashBurst(hit.px, hit.pz, along * 0.35, false, false, { x: hit.nx, z: hit.nz });
    if (car.player && CBZ.shake) CBZ.shake(0.06);
  }

  /* ---- SLIDING, ROLLING OVER, COMING TO REST ------------------------------ */
  const _sl = { h: 0, vx: 0, vz: 0, w: 0, ay: 0 }, _slP = { w2: 0.8, l2: 1.35, W: 1.9, L: 4.6, mu: 1, lock: 0, roll: 0.35, steel: false, dig: 0 };
  const _rlP = { h: 0.5, t: 1.6, W: 1.9, H: 1.5 }, _rl = { a: 0, p: 0, y: 0, still: true, hit: 0 };
  function rollOf(car) {
    const b = CP.body(metalOf(car)), d = vehicleDims(car);
    // (what stands on its roof lifts its middle: a gun up there and it goes over sooner)
    const up = CBZ.carGun ? CBZ.carGun.top(car) : 0, m0 = up > 0 ? carKg(car) - up : 0;
    const tall = CBZ.carFittings && car.mods && car.mods.lift ? CBZ.carFittings.high(car) : 0;
    _rlP.h = up > 0 ? (b.h * m0 + ((d.height || 1.5) + 0.4) * up) / (m0 + up) : b.h; _rlP.h += tall; _rlP.t = Math.min(b.t, (d.width || 1.9) - 0.12); _rlP.W = d.width || 1.9; _rlP.H = d.height || 1.5;
    return _rlP;
  }
  // one step of a car with nobody's hands on it: _sl in and out (heading, velocity, yaw)
  function thrownStep(car, C, S, lock, roll, rock, dt) {
    const d = vehicleDims(car), surf = surfaceGripMul(car), P = _slP;
    P.W = d.width || 1.9; P.L = d.length || 4.6; P.w2 = P.W * 0.42; P.l2 = (d.wheelbase || P.L * 0.6) / 2;
    P.mu = surf.mul; P.lock = lock | (C.jam || 0); P.roll = roll; P.dig = surf.dig;
    P.steel = Math.abs(C.a) > 0.7;
    const v0 = S.vx * Math.cos(S.h) - S.vz * Math.sin(S.h);
    if (S.vx || S.vz || S.w) CP.slide(S, dt, P); else S.ay = 0;
    const R = rollOf(car);
    if (C.a || C.p || (Math.abs(v0) > 2 && CP.tips(S.ay, R))) {
      const s0 = Math.sin(C.a); _rl.a = C.a; _rl.p = C.p;
      // the road turns it over only while its lower edge still slides: once it rolls as fast as it travels nothing pulls, faster and the road holds it back
      let ay = S.ay; if (P.steel && C.p) { const u1 = S.vx * Math.cos(S.h) - S.vz * Math.sin(S.h), slip = u1 + C.p * (R.h + (C.y || 0)); ay *= (u1 < 0 ? -1 : 1) * Math.max(-1, Math.min(1, slip / 0.8)); }
      CP.rolling(_rl, dt, ay, R, rock);
      C.a = _rl.a; C.p = _rl.p; C.y = _rl.y;
      const u = R.h * (Math.sin(C.a) - s0);                                                 // it goes over its edge, not on the spot
      car.pos.x += Math.cos(S.h) * u; car.pos.z -= Math.sin(S.h) * u;
      if (_rl.hit > 1.3) landed(car, C, _rl.hit);
      if (_rl.still && CP.lying(C.a) === 0) { C.a = C.p = C.y = 0; }
    } else _rl.still = true;
    return _rl.still && !S.vx && !S.vz && !S.w;
  }
  const _rb = { dv: 0, v0x: 0, v0z: 0 };
  // a side or a roof comes down on the road
  function landed(car, C, v) {
    if (CBZ.cityCarImpact) {                                                                // that side of it is stove in
      const q = CP.lying(C.a), d = vehicleDims(car);
      crumpleCar(car, Math.min(0.12, v * 0.03), null);
      const P = CP.partsOf(car); P.roof = Math.min(1, P.roof + v * (q === 2 ? 0.17 : 0.05));
      if (q === 2) CBZ.cityCarImpact(car, { x: car.pos.x, y: (car.group ? car.group.position.y : 0) - (d.height || 1.5), z: car.pos.z }, { x: 0, y: 1, z: 0 }, Math.min(16, 5 + v * 3), { r: 1.7 });
      else if (q) {
        const k = (q === 1 ? -1 : 1) * (d.width || 1.9) / 2, up = new THREE.Vector3(k, (d.height || 1.5) * 0.45, 0), into = new THREE.Vector3(-Math.sign(k), 0, 0);
        if (car.group) { car.group.updateMatrixWorld(true); up.applyMatrix4(car.group.matrixWorld); into.transformDirection(car.group.matrixWorld); }
        const dep = Math.min(0.14, v * 0.03), W = d.width || 1.9, L = d.length || 4.6, face = k > 0 ? "left" : "right";
        P.mirrors |= k > 0 ? 1 : 2;                                 // it lands on it
        CBZ.cityCarImpact(car, up, into, 6, { depth: dep, fold: CP.foldOf(face, k, 0, -Math.sign(k), 0, dep, L * 0.7, W, L), vel: { x: 0, z: 0 } });
      }
    }
    // every edge it lands on throws them about in there
    _rb.dv = Math.min(8, v * 1.6); _rb.v0x = car.vx || 0; _rb.v0z = car.vz || 0; C.turns = (C.turns || 0) + 1;
    peopleHit(car, _rb, null, null, C.turns); if (car.player) hurtInside(car, _rb, null, null, C.turns);
    if (!nearCam2(car.pos.x, car.pos.z, 90)) return;
    const over = CP.lying(C.a);
    crashBurst(car.pos.x, car.pos.z, 4 + v * 3, v > 2.6, false, { x: 0, z: 0 }, v * 1.7, car, null, 2.4);
    if (CBZ.sfx) CBZ.sfx(v > 2.2 ? "ko" : "punch");
    if (CBZ.shake) CBZ.shake(car.player ? Math.min(1, v * 0.3) : Math.min(0.4, v * 0.1));
    if (over && CBZ.cityCarFrost) CBZ.cityCarFrost(car, { slow: true });                                     // the glass goes with it
  }
  /* A car nobody is driving, for as long as it moves: traffic, a parked car, a
     police unit, a burnt-out shell; hit, or its driver shot or gone. */
  function slideCar(c, dt, A) {
    const C = crashOf(c), S = _sl;
    rideDown(c, dt);
    const drv = c.npcDriver, someone = !!(drv && !drv.dead && !(drv.ko > 0)) || (!c.abandoned && (c.ai || (!c._propParked && !c._playerLeft && peopleIn(c) > 0)));
    const light = someone && !c._runaway && (C.hard || 0) < 4 && !C.a, nowhere = !c.road && !c._routeDrive && !c.roadRageTarget;
    // a driver stands on the brake; a parked car has its handbrake on; a runaway rolls, in gear; bare rims do not turn
    // (hit hard, his foot is not on anything: it goes where the blow sends it, on tyres that turn and one that does not, in gear with a dead motor)
    const stunned = (C.hard || 0) > 6 && !c._husk && !C.a;
    // (a nose folded a hand and a half deep stands on its own wheels: it does not roll away, it grinds to a stop)
    const lock = c._husk ? 15 : c._runaway || light ? 0 : stunned ? (C.front > 0.3 ? 3 : 0) | (C.rear > 0.35 ? 12 : 0) : someone ? 15 : c.ai || c.stolen ? 0 : 12;
    setBrake(c, someone && lock === 15);
    if (!C.on || C.T <= 0) c.wreckT = (c.wreckT || 0) - dt;
    if (c.vx == null) { c.vx = Math.sin(c.heading) * (c.v || 0); c.vz = Math.cos(c.heading) * (c.v || 0); }
    S.h = c.heading || 0; S.vx = c.vx || 0; S.vz = c.vz || 0; S.w = c.spin || 0;
    const rest = thrownStep(c, C, S, lock, c._runaway ? 1.7 : stunned ? 3.4 : light && (nowhere || c.engineHp <= 8) ? 2.6 : 0.6, 0, dt);     // (its driver brakes a car that has died on him, or that has no road to go back to)
    c.heading = wrapPi(S.h); c.vx = S.vx; c.vz = S.vz; c.spin = S.w; c.v = Math.hypot(S.vx, S.vz);
    c.pos.x += c.vx * dt; c.pos.z += c.vz * dt;
    if (collideVehicle(c) > 0.0005 && c._wallHit && c._wallHit.count) crashWall(c, c._wallHit, dt);
    if (A && A.clampToCity) A.clampToCity(c.pos, wallRadius(c));
    // CARS_NO_WATER: a spun-out car that slides past a region gap onto open water drowns where it stopped
    if ((!CBZ.CONFIG || CBZ.CONFIG.CARS_NO_WATER !== false) && overWater(c.pos.x, c.pos.z)) {
      C.on = false; c.dead = true; c.abandoned = true; c.ai = false;
      if (c.npcDriver) ejectNpcDriver(c);
      seatCar(c, dt, -1.1, false);
      return;
    }
    tailStep(c, dt);
    seatCar(c, dt);
    if (light && !C.on) rollWheels(c, dt); else if (!C.a && !c._husk) slideBody(c, dt, lock | (C.jam || 0), S.ay); else c._wheelRolled = false;
    const dx = c.pos.x - CBZ.camera.position.x, dz = c.pos.z - CBZ.camera.position.z;
    moverVis(c, dx * dx + dz * dz);
    // a knock, and the tyres have it again: its driver never lost it
    const u = c.vx * Math.cos(c.heading) - c.vz * Math.sin(c.heading), fwd = c.vx * Math.sin(c.heading) + c.vz * Math.cos(c.heading);
    const held = light && !nowhere && C.T <= 0 && !finished(c, C) && Math.abs(u) < 0.8 && Math.abs(c.spin) < 0.4 && fwd > -0.5;
    if (!(rest && C.T <= 0) && !held) {
      if (C.on || c._runaway || !someone) c.wreckT = Math.max(c.wreckT, 0.12, C.daze);       // still going: nobody has it
      if (c.wreckT > 0) return;
    }
    if (C.on && !C.still) { C.still = true; c.wreckT = held ? 0 : C.daze; }                     // it has stopped; he sits there a moment
    if (c._runaway && rest) { c._runaway = false; c.wreckT = 0; }
    if (c.wreckT > 0) return;
    C.on = C.still = false;
    C.daze = 0; C.hard = 0; c.spin = 0; c.wreckT = 0;
    settle(c, C);
  }
  // a front wheel gone, two rears gone, a motor with nothing left: nobody is driving that anywhere (_hurtB: the rest of what is wrong with it)
  function finished(c, C) {
    const Hu = hurtOf(c, _hurtB), lost = c._parts ? c._parts.gone : 0;
    return CP.lying(C.a) !== 0 || (C.turns || 0) >= 3 || Hu.power < 0.2 ||      // (it has been over its roof, wherever it came to rest)
      (lost & 3) !== 0 || lost === 12 || Hu.drag > 3.2 || C.front > 0.8;
  }
  // it has stopped and the driver has his wits back: drive on, or get out
  function settle(c, C) {
    if (c._husk) return;
    const done = finished(c, C), Hu = _hurtB;
    if (done && !c.abandoned && c.ai) {
      c.abandoned = true; c.npcWanted = 0; c.stolen = false; c.roadRageTarget = null; c.roadRageT = 0; c._routeDrive = null; c._rrDrive = null;
    }
    C.turns = C.thrown = 0;
    if (done) c.crumple = Math.max(c.crumple || 0, 0.62);                                     // police.js, missions and the price list read this as a wreck: it is one
    if (c.abandoned) { c.ai = false; if (!c._playerLeft) evacuate(c); return; }
    // the rest limp: as fast as the motor, the tyres and what is dragging let them
    if (c.ai) { if (c._v0 == null) c._v0 = c.baseV || 9; const k = Hu.top * Math.min(Hu.gripF, Hu.gripR) / (1 + Hu.drag * 0.5); if (k < 0.97) { c.baseV = Math.max(1.6, Math.min(c.baseV || 9, c._v0 * k)); c.reckless = false; } }
    const r = c.road; if (!c.ai || !r || c._routeDrive || c.npcDriver && c.roadRageTarget) return;
    /* facing the other way: he goes the way he faces, and steers back into the lane as he rolls. (Not on a highway: the lanes of that
       way are on the far side of the middle. Whoever was spun round there stood askew against it for good, and all of them behind him) */
    if (r.district === "highway" && CBZ.roadLanesPerDir && CBZ.roadLanesPerDir(r) > 1) return;
    const lane = () => (r.vertical ? (c.dirSign > 0 ? 0 : Math.PI) : c.dirSign > 0 ? Math.PI / 2 : -Math.PI / 2);
    let off = wrapPi(c.heading - lane());
    if (Math.abs(off) > Math.PI / 2 && !(r.oneWay)) { c.dirSign *= -1; c.lane = -c.lane; c._mustTurn = false; off = wrapPi(c.heading - lane()); }
  }
  // the same for the car you are in: S is the chassis's own state (forward, sideways, yaw)
  function thrown(car, C, S, lock, steer, dt) {
    const s = Math.sin(S.heading), c = Math.cos(S.heading), Q = _sl, over = CP.lying(C.a) !== 0;
    Q.h = S.heading; Q.vx = s * S.vx + c * S.vy; Q.vz = c * S.vx - s * S.vy; Q.w = S.r;
    // on its side or its roof: throw the wheel left and right and it rocks, and it may come back over
    thrownStep(car, C, Q, lock, 0.5, over ? steer * 5.5 : 0, dt);
    const s1 = Math.sin(Q.h), c1 = Math.cos(Q.h);
    S.heading = Q.h; S.r = Q.w; S.vx = Q.vx * s1 + Q.vz * c1; S.vy = Q.vx * c1 - Q.vz * s1;
    S.ax = 0; S.ay = Q.ay; S.steer += (steer - S.steer) * Math.min(1, dt * 5); S.beta = 0; S.braking = lock === 15; S.throttleOut = 0; S.shifted = false;
    S.skid = C.a ? 0 : Math.min(1, Math.hypot(S.vx, S.vy) / 9); S.squeal = S.skid;
  }
  /* ON TWO WHEELS. All its weight is out and the inner wheels have left the road
     (cardyn.js S.lt). The outer ones still steer: turn the wheel the other way and it
     comes down again; hold it there and it goes past the point where it stands by
     itself, and then it is a rollover like any other and nobody drives it. */
  function onTwo(car, S, dt) {
    const R = rollOf(car); let C = car._crash;
    if (!(C && C.tip)) { if (!CP.tips(S.ay, R) && Math.abs(S.lt + 0.07 * S.ltv) < 1) return; C = crashOf(car); C.tip = true; C.p = Math.sign(S.lt) * Math.min(1.1, 0.15 + Math.abs(S.ltv) * 0.22); C.a = Math.sign(S.lt) * 0.004; }      // (the body swung out: it takes the wheels up with it)
    _rl.a = C.a; _rl.p = C.p; CP.rolling(_rl, dt, S.ay, R, 0); C.a = _rl.a; C.p = _rl.p; C.y = _rl.y;
    S.lt = Math.max(-1, Math.min(1, S.lt)); if (Math.abs(C.a) > Math.atan2(R.t / 2, R.h) * 0.96) { C.tip = false; C.on = true; return; }
    if (_rl.still || (Math.abs(C.a) < 0.012 && C.p * C.a <= 0 && !CP.tips(S.ay, R))) { if (car._susp && CBZ.carDyn) CBZ.carDyn.suspKick(car._susp, -Math.min(0.5, 0.12 + Math.abs(C.p) * 0.3)); C.tip = false; C.a = C.p = C.y = 0; }
  }
  const wrapPi = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
  // PUBLIC: straight again, every way a crash bent it (a shop, a sale, a pooled car handed out new)
  CBZ.cityCarUncrumple = function (car) {
    if (!car) return;
    car.crumple = 0; car._crash = null; car._wreckRec = null; car._kept = false; car.wreckT = 0; car.spin = 0; car._deadNoted = false;
    if (car._v0 != null) { car.baseV = car._v0; car._v0 = null; }
    if (car.group) car.group.scale.set(1, 1, 1);
    if (CBZ.cityCarImpactReset) CBZ.cityCarImpactReset(car);
    car._parts = null; inflate(car); car._smoking = false;
    if (CBZ.carFluids) CBZ.carFluids.drop(car);
    if (CBZ.crashCabin) CBZ.crashCabin.mend(car);
    car._parkX = null;
  };
  function collisionSupport(car, nx, nz) {
    const d = vehicleDims(car), h = car.heading || 0;
    const fx = Math.sin(h), fz = Math.cos(h), sx = Math.cos(h), sz = -Math.sin(h);
    return Math.abs(nx * fx + nz * fz) * d.length * 0.5 + Math.abs(nx * sx + nz * sz) * d.width * 0.5;
  }
  function collisionBound(car) {
    const d = vehicleDims(car);
    return Math.sqrt(d.width * d.width + d.length * d.length) * 0.5;
  }
  /* The cell and the eight round it hold everybody whose middle is nine metres away or less: two cars of LONG at most.
     A bus, a lorry, a semi is longer than that (the cars beside its nose went through it), so they are not in the grid
     but in a list of their own, a handful, asked by every car that moves. */
  const CAR_GRID_CELL = 9, LONG = 4.5, _long = [], _longR = [];
  // TIER-2 ZERO-ALLOC FLAT INT32 SPATIAL HASH GRID for resolveCars():
  // Eliminates ~150-300 per-frame bucket array allocations + Map.clear() GC churn.
  const CG_HASH_MASK = 4095;
  const _cgHead = new Int32Array(4096).fill(-1);
  let _cgNext = new Int32Array(1024);
  let _cgKey = new Int32Array(1024);
  const _cgTouched = new Int32Array(4096);
  let _cgTouchedN = 0;
  function _cgClear() {
    for (let i = 0; i < _cgTouchedN; i++) _cgHead[_cgTouched[i]] = -1;
    _cgTouchedN = 0;
  }
  function _cgHash(gx, gz) { return (((gx * 73856093) ^ (gz * 19349663)) & CG_HASH_MASK); }
  // A BURNT-OUT HULK IS STILL IN THE ROAD. `dead` used to mean "gone next
  // frame", so every collision path in this file skips it — correct then,
  // wrong now that a cook-off leaves a wreck standing for minutes. A husk is
  // solid, and it moves when it is hit like anything else its weight; there is
  // nothing left on it to damage (damageEngine and the dents stop at `dead`).
  // (race cars touch each other through the racing model's own contact, city/speedway_race.js)
  // (a car a disaster is carrying is out of the solve: CBZ.vehicleDisaster owns where it goes)
  function solidCar(c) {
    if (!c || (c.dead && !c._husk) || c._raceCar || c._disaster || !CBZ.vehicleInWorld(c, g.mode)) return false;
    // Marine boats over water are solved by the unified marine boat collider
    // (world/sea_craft.js @38.2), never the 9 m sedan road solver.
    if (isMarineCar(c) && hullAfloat(c)) return false;
    return true;
  }
  // something that can drive INTO a contact this frame (a parked car shoved
  // by one is a mover from then on: crashCars hands it velocity and slideCar moves it)
  function carMoving(c) {
    return !!(c.player || (c._crash && c._crash.on) || (c.ai && c.road) || c.wreckT > 0 || c._runaway || c.npcDriver || c.v || c.vx || c.vz);
  }
  /* HALF A SECOND BEFORE: whoever is fast, near the eye and on his way into another car. His metal is opened and
     copied now, a panel a frame (crashdeform.js brace), so that it folds in the frame it is touched. */
  let foreN = 0; const _fore = new THREE.Vector3();
  function foresee(cars, n) {
    const B = CBZ.carDents && CBZ.carDents.brace; if (!B) return; foreN++; let work = 0;
    for (let i = 0; i < n && work < 2; i++) {
      const a = cars[i]; if (!_rcAct[i] || (a.v || 0) < 6 && !a.player || !a.pos || !nearCam2(a.pos.x, a.pos.z, 45)) continue;
      const va = carVel(a), ax = va.x, az = va.z, v = Math.hypot(ax, az); if (v < 6) continue;
      if (a._foe && a._foeT > foreN && a._foe.group) { if (B(a, a._foeE) || B(a._foe, a._foeF)) work++; continue; }
      if (a._wallT > foreN) { if (B(a, a._foeE)) work++; continue; }
      if ((foreN + i) % 3) continue; a._foe = null;
      // a wall, a post, a parked lorry's side: something solid where his nose will be in a third of a second
      if (CBZ.collide && v > 8 && ((foreN + i) / 3 | 0) % 2 === 0) {
        const L = (vehicleDims(a).length || 4.6) / 2, ux = ax / v, uz = az / v, r = L + v * 0.33; let hitN = false;
        for (let k = 0; k < 2 && !hitN; k++) { const q = r - k * v * 0.15; _fore.x = a.pos.x + ux * q; _fore.y = a.pos.y || 0; _fore.z = a.pos.z + uz * q; const x0 = _fore.x, z0 = _fore.z; try { CBZ.collide(_fore, 0.7, (a.pos.y || 0) + 0.5, (a.pos.y || 0) + 1.2); } catch (e) {} hitN = Math.abs(_fore.x - x0) + Math.abs(_fore.z - z0) > 0.04; }
        if (hitN) { a._wallT = foreN + 40; a._foeE = ux * Math.sin(a.heading || 0) + uz * Math.cos(a.heading || 0) >= 0 ? 1 : -1; continue; }
      }
      for (let j = 0; j < n; j++) {
        const b = cars[j]; if (b === a || !b || !b.pos || !b.group) continue; const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz); if (d > 26 || d < 0.1 || Math.abs((b.pos.y || 0) - (a.pos.y || 0)) > 2.5) continue;
        const vb = carVel(b), rx = ax - vb.x, rz = az - vb.z, r2 = rx * rx + rz * rz, tt = (dx * rx + dz * rz) / Math.max(1e-6, r2); if (r2 < 30 || tt <= 0 || tt - 4 / Math.sqrt(r2) > 0.6) continue;
        const side = (c, x, z) => { const s = Math.sin(c.heading || 0), k = Math.cos(c.heading || 0); return x * s + z * k >= 0 ? 1 : -1; }, L = (vehicleDims(b).length || 4.6) / 2, k = Math.abs(rx * Math.cos(b.heading || 0) - rz * Math.sin(b.heading || 0)) / Math.sqrt(r2);
        if (Math.hypot(dx - rx * tt, dz - rz * tt) > 1.9 + (L - 1) * k) continue;
        a._foe = b; a._foeT = foreN + 50; a._foeE = side(a, dx, dz); a._foeF = side(b, -dx, -dz); break;
      }
    }
  }
  const _rcAct = [], _rcCars = [];
  /* A CORNER CAUGHT. Two cars that meet head-on with a hand's breadth of overlap are, half a metre into
     each other a frame later, closer to being side by side: the box test pushed them apart sideways and
     they passed at sixty without a mark. What had not touched yet a frame ago along the way they are
     going is the face that met. */
  function corner(a, b, pen, dt) {
    const va = carVel(a), vax = va.x, vaz = va.z, vb = carVel(b), rx = vax - vb.x, rz = vaz - vb.z, v = Math.hypot(rx, rz); if (v < 6 || pen < 0.17) return false;
    if (Math.abs(rx * _rcS.nx + rz * _rcS.nz) > v * 0.35) return false;                   // (the box test has it right)
    const s = Math.sin(a.heading || 0), c = Math.cos(a.heading || 0), f = rx * s + rz * c; if (Math.abs(f) < v * 0.85) return false;
    const k = f > 0 ? 1 : -1, ux = s * k, uz = c * k, gap = (_rcB.cx - _rcA.cx) * ux + (_rcB.cz - _rcA.cz) * uz, over = VC.radiusOn(_rcA, ux, uz) + VC.radiusOn(_rcB, ux, uz) - gap;
    if (gap <= 0 || over > v * dt * 1.5 + 0.06) return false;
    _rcS.nx = -ux; _rcS.nz = -uz; return true;
  }
  /* FLANK ALONG FLANK: nothing folds, everything on the side goes. Mirrors, a line of sparks, one long
     shallow dent, a little pace, and each is turned a little towards the other. */
  function swipe(a, b, nx, nz, px, pz, dt) {
    const va = carVel(a), vax = va.x, vaz = va.z, vb = carVel(b), tx = -nz, tz = nx, sl = (vax - vb.x) * tx + (vaz - vb.z) * tz, along = Math.abs(sl); if (along < 4 || !(dt > 0)) return;
    const near = nearCam2(px, pz, 70), y = 0.55;
    for (let i = 0; i < 2; i++) {
      const c = i ? b : a, sg = (i ? 1 : -1) * Math.sign(sl), mx = i ? -nx : nx, mz = i ? -nz : nz, m = Math.min(0.5, 4 * dt * (i ? carKg(a) / (carKg(a) + carKg(b)) : carKg(b) / (carKg(a) + carKg(b))) * 2);
      _pushHit.nx = -mx; _pushHit.nz = -mz; _pushHit.px = px; _pushHit.pz = pz; if (!i || c.player) grind(c, _pushHit, along, dt);
      const fc = faceAt(c, mx, mz); if (kindFace(fc) !== "side") continue;
      const bit = fc === "left" ? 1 : 2; if (near && !(CP.partsOf(c).mirrors & bit)) { c._parts.mirrors |= bit; if (CBZ.carDents) CBZ.carDents.show(c); }
      if (near && CBZ.cityCarImpact && !((c._swiped || 0) > (CBZ.now || 0))) {
        c._swiped = (CBZ.now || 0) + 1200; const d = vehicleDims(c), W = d.width || 1.9, L = d.length || 4.6, s = Math.sin(c.heading || 0), k = Math.cos(c.heading || 0), rx = px - c.pos.x, rz = pz - c.pos.z, dep = Math.min(0.07, 0.02 + along * 0.0016);
        CBZ.cityCarImpact(c, { x: px, y: (c.group ? c.group.position.y : 0) + y, z: pz }, { x: -mx, y: 0, z: -mz }, 3, { depth: dep, fold: CP.foldOf(fc, rx * k - rz * s, rx * s + rz * k, fc === "left" ? -1 : 1, 0, dep, Math.min(L * 0.8, 3.2), W, L), vel: { x: tx * sl, z: tz * sl } });
      }
      if (c.player || c.wreckT > 0 || (c._crash && c._crash.on)) { const v = carVel(c); setVel(c, v.x + tx * sg * m, v.z + tz * sg * m, (c.player ? c._yawRate || 0 : c.spin || 0) + 0.9 * dt * (((px - c.pos.x) * tz - (pz - c.pos.z) * tx) > 0 ? 1 : -1) * sg); }
    }
  }
  // (who drives over a bridge neither runs into nor waits for whoever drives under it)
  function level(a, b) { return Math.abs((a.group ? a.group.position.y : a.pos.y || 0) - (b.group ? b.group.position.y : b.pos.y || 0)) < 3.2; }
  function resolveCars(dt) {
    // (as they are now: a crash may take a car off the street before the round is over, and the numbers below are places in it)
    const all = activeCars(), n = all.length, cars = _rcCars;
    if (!n) return;
    cars.length = n; for (let i = 0; i < n; i++) cars[i] = all[i];
    _cgClear();
    if (_cgNext.length < n) {
      let sz = _cgNext.length; while (sz < n) sz <<= 1;
      _cgNext = new Int32Array(sz);
      _cgKey = new Int32Array(sz);
    }
    /* A LOAD IN A HOLD IS NOT IN THE DEPENETRATION SOLVE. It is standing
       INSIDE another car's OBB on purpose — that is what "drove into the back"
       means — so leaving it in would make the trailer and its own cargo shove
       each other apart at 37.6 every frame, against a latch re-asserted at
       12.7. Nothing else can reach it (it is inside a box), so removing it from
       the grid entirely is both correct and free. */
    /* TWO CARS AT REST CANNOT HIT EACH OTHER. A contact needs something
       moving into it: the driven car, traffic, a car still sliding off a
       crash. A street of parked cars used to be bucketed and pair-tested
       every frame for nothing (the island parks ~90). Only a pair with at
       least one MOVER is solved now, and a world with no mover at all
       (every parked island) does no work here past this one flag pass. */
    if (_rcAct.length < n) _rcAct.length = n;
    let movers = 0;
    for (let i = 0; i < n; i++) {
      const a = cars[i];
      const m = solidCar(a) && !a._heldBy && carMoving(a);
      _rcAct[i] = m;
      if (m) movers++;
    }
    if (!movers) {
      return;
    }
    foresee(cars, n);
    _long.length = 0;
    for (let i = 0; i < n; i++) {
      const a = cars[i]; if (!solidCar(a) || a._heldBy) continue;
      const r = collisionBound(a); if (r > LONG) { _longR[_long.length] = r; _long.push(i); continue; }
      const gx = Math.floor(a.pos.x / CAR_GRID_CELL) | 0, gz = Math.floor(a.pos.z / CAR_GRID_CELL) | 0;
      const key = ((gx + 1024) * 4096 + (gz + 1024)) | 0;
      const h = _cgHash(gx, gz);
      if (_cgHead[h] === -1) _cgTouched[_cgTouchedN++] = h;
      _cgKey[i] = key;
      _cgNext[i] = _cgHead[h];
      _cgHead[h] = i;
    }
    for (let i = 0; i < n; i++) {
      if (!_rcAct[i]) continue;                    // the outer car of every pair is a mover
      const a = cars[i], r = collisionBound(a), R = Math.ceil((r + LONG) / CAR_GRID_CELL);
      const gx = Math.floor(a.pos.x / CAR_GRID_CELL) | 0, gz = Math.floor(a.pos.z / CAR_GRID_CELL) | 0;
      for (let ox = -R; ox <= R; ox++) for (let oz = -R; oz <= R; oz++) {
        const cx = gx + ox, cz = gz + oz;
        const wantKey = ((cx + 1024) * 4096 + (cz + 1024)) | 0;
        for (let j = _cgHead[_cgHash(cx, cz)]; j !== -1; j = _cgNext[j]) {
          if (_cgKey[j] !== wantKey) continue;
          // mover-mover pairs once (from the lower index); mover-parked from the mover
          if (j === i || (j < i && _rcAct[j])) continue;
          pair(a, cars[j], dt);
        }
      }
      for (let k = 0; k < _long.length; k++) { const j = _long[k], f = r + _longR[k]; if (Math.abs(cars[j].pos.x - a.pos.x) < f && Math.abs(cars[j].pos.z - a.pos.z) < f && j !== i && !(j < i && _rcAct[j])) pair(a, cars[j], dt); }
    }
  }
  function pair(a, b, dt) {
    if (!solidCar(b) || !a.group || !a.group.parent || !b.group || !b.group.parent) return;
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d2 = dx * dx + dz * dz;
    const broadHit = collisionBound(a) + collisionBound(b);
    if (d2 > broadHit * broadHit || !level(a, b)) return;
    /* BOX AGAINST BOX. The old narrow phase measured both hulls along the
       line between their CENTRES — right for two cars nose to nose,
       wrong for everything else: two saloons side by side, one a metre
       ahead, touching by 20 cm, read as 1.9 m interpenetrated and were
       popped apart by that much in one frame (tools/test-vehicle-
       collide.mjs case 7), and a car nosed into a bus's flank near its
       end was separated along the diagonal. SAT on the four face normals gives the real overlap
       and the real contact normal; the mass-weighted split below is
       unchanged. */
    carBox(a, _rcA); carBox(b, _rcB);
    const pen = VC.sat(_rcA, _rcB, false, 0, 0, _rcS);
    if (pen <= 0) return;
    const part = corner(a, b, pen, dt) ? Math.min(1, 0.25 + pen * 1.15) : 1; if (part < 1) _rcS.own = 1;
    const nx = -_rcS.nx, nz = -_rcS.nz;                 // a -> b
    /* A CAR BEING DRIVEN INTO A TRAILER IS NOT CRASHING INTO IT. Once its
       nose is past the aperture it is standing INSIDE the truck's own OBB
       on purpose, and separating them is not just wrong-looking — a semi
       is seventeen saloons, so the depenetration weighting
       shoves the car straight back down the ramp and the load can never
       be driven aboard at all. That was the measured symptom: the ramp
       worked, the ground query worked, and the car bounced out.
       Asked only AFTER the broad phase has already said these two
       overlap, so the common case pays nothing. (Once it comes to REST it
       latches, `_heldBy` is set, and the grid loops above drop it from the
       solve entirely — this clause covers only the drive-in itself.) */
    if ((a.hold && !a.hold.inert && a.hold.contains(b.pos.x, b.pos.y + 0.4, b.pos.z)) ||
        (b.hold && !b.hold.inert && b.hold.contains(a.pos.x, a.pos.y + 0.4, a.pos.z))) return;
    // the crash first: what folds makes room. What is left over they cannot both
    // stand in, and the lighter one gives way.
    VC.contact(_rcA, _rcB, _rcS.nx, _rcS.nz, _rcS.own, _rcS);
    crashCars(a, b, nx, nz, _rcS.px, _rcS.pz, part);
    if (_co.vn < 1.2) swipe(a, b, nx, nz, _rcS.px, _rcS.pz, dt);
    carBox(a, _rcA); carBox(b, _rcB);
    const left = VC.sat(_rcA, _rcB, false, 0, 0, _rcS);
    if (left > 0) {
      const am = carKg(a), bm = carKg(b), aw = left * bm / (am + bm), bw = left - aw;
      a.pos.x += _rcS.nx * aw; a.pos.z += _rcS.nz * aw;
      b.pos.x -= _rcS.nx * bw; b.pos.z -= _rcS.nz * bw;
    }
    // keep visuals (and the player's position/camera) in sync this frame
    // The DRIVEN car's altitude and attitude belong to the drive step
    // (it composes _airY, sinkY, WATER_Y and the weight transfer); this
    // depenetration pass only owns XZ, so it must not re-seat it or a
    // shove mid-jump would snap the car to the ground for a frame.
    const ay = a.player ? a.group.position.y : seatCar(a, dt);
    const by = b.player ? b.group.position.y : seatCar(b, dt);
    if (a.player) { a.group.position.set(a.pos.x, ay, a.pos.z); CBZ.player.pos.set(a.pos.x, ay, a.pos.z); CBZ.playerChar.group.position.copy(CBZ.player.pos); }
    if (b.player) { b.group.position.set(b.pos.x, by, b.pos.z); CBZ.player.pos.set(b.pos.x, by, b.pos.z); CBZ.playerChar.group.position.copy(CBZ.player.pos); }
  }
  // run after the player (order 11) and the AI traffic (order 37) have moved
  CBZ.onUpdate(37.6, function (dt) {
    if (!CBZ.vehicleModeOn(g.mode)) return;
    if (ward.length) { const t = performance.now(); wardTick(); CBZ.crashSpent = performance.now() - t; }
    const noSim = !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim());
    if (!noSim || (CBZ.player && CBZ.player._vehicle) || ward.length || leaving.length) resolveCars(dt);
    if (leaving.length) leaveTick(dt);
  });

  /* A CAR AT WALKING PACE IS STILL 1.4 TONNES (systems/humancontact.js,
     CBZ.bodyImpact.car: the same impulse law every body-to-body contact
     uses, the car's mass against his, the bumper taking the legs). Below
     runOver's speeds nothing touched anybody: you could nose a car into a
     queue and the people stood in the bonnet. Now a creep pushes them out
     of the way (they step), ~5 km/h staggers them, ~10 km/h puts them down. */
  function creepInto(car, vmag) {
    const BI = CBZ.bodyImpact;
    if (!BI || !car.player) return;
    const hx = Math.sin(car.heading || 0), hz = Math.cos(car.heading || 0);
    const fwd = (car.v || 0) >= 0 ? 1 : -1;
    const CS = CBZ.carStrike;
    const reach = (vehicleDims(car).length || 4.4) * 0.5 + 1.2;
    const cast = castRoster();             // the city's peds, or this world's own cast
    for (let ci = 0; ci < cast.length; ci++) {
      const p = cast[ci];
      if (p.dead || p.inCar || p.culled || p._aboard === car || !p.pos) continue;      // (the prison's cast has no .pos)
      const dx = p.pos.x - car.pos.x, dz = p.pos.z - car.pos.z;
      if (dx * dx + dz * dz > reach * reach) continue;
      // the car's own footprint, swept by this frame's travel (carstrike.js);
      // the old box ahead of the centre only without it
      let hitInfo = null;
      if (CS) { hitInfo = CS.hit(car, p, vmag); if (!hitInfo || hitInfo.end === "side") continue; }
      else {
        const along = (dx * hx + dz * hz) * fwd, side = Math.abs(dx * hz - dz * hx);
        if (along < 0.6 || along > 2.9 || side > 1.25) continue;
      }
      if ((p._carHitUntil || 0) > (CBZ.now || 0)) continue;
      p._carHitUntil = (CBZ.now || 0) + 700;
      const imp = BI.car(p, car, vmag, hx * fwd, hz * fwd);
      if (imp.tier <= BI.NONE) continue;
      // the push goes along the car and off to the side he was already on
      const sgn = (dx * hz - dz * hx) >= 0 ? 1 : -1;
      let nx = hx * fwd + hz * sgn * 0.5, nz = hz * fwd - hx * sgn * 0.5;
      const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      BI.apply(p, Math.max(BI.BRUSH, imp.tier), { nx, nz, dv: imp.dv, e: imp.e, mode: g.mode, side: sgn });
      if (imp.tier >= BI.SHOVE) {
        p.alarmed = Math.max(p.alarmed || 0, 4);
        if (g.mode === "city") {
          const driver = car.player && !paxIn(car);
          if (p._mobAgent != null) CBZ.mob?.carContact?.(p, p.pos.x, p.pos.z, !!driver);
          if (CBZ.humanContact && CBZ.city) CBZ.humanContact.react(p, { mode: "city", source: driver ? CBZ.city.playerActor : car.npcDriver, kind: imp.tier >= BI.DOWN ? "run-over" : "shoved", severity: imp.tier >= BI.DOWN ? 0.8 : 0.5 });
          if (imp.tier >= BI.DOWN && CBZ.cityCrime && !paxIn(car)) CBZ.cityCrime(15, { x: p.pos.x, z: p.pos.z, type: "reckless" });
        } else if (imp.tier >= BI.DOWN && CBZ.hurtWorldActor) {
          // a bumper at walking-to-jogging pace bruises: priced by the energy it handed over
          CBZ.hurtWorldActor(p, Math.round(4 + imp.dv * imp.dv * 1.5), { dir: { x: nx, z: nz }, force: 2, cause: "run over", byPlayer: true });
        }
        // PUT DOWN BY A CAR: the bumper takes his legs for real (the strike
        // owns the body and takes the car's lost momentum); a shove is a step
        if (imp.tier >= BI.DOWN && CS && hitInfo) {
          p.ko = Math.max(p.ko || 0, 1.6 + vmag * 0.2);
          if (!CS.strike(p, car, hitInfo, vmag)) CS.cheapLoss(car);
        } else if (CS) CS.cheapLoss(car);
        else car.v *= 0.85;
      }
    }
  }

  /* WHAT A CAR COSTS SOMEBODY ON FOOT, in hundredths of a life: by the energy, and his own
     luck. 20 mph breaks a leg, 30 half kills him, at 40 most die and at 50 all. It was a
     line at 31 mph: over it always dead, under it nothing at all, as often as you liked. */
  const pedHarm = (p, v) => { const k = v / CRASH.pedLethal; return 64 * k * k * (0.7 + 0.8 * carHash(p.pos.x * 3.7, p.pos.z * 2.9, 37)); };
  // he lives: it hurts, he lies the longer for it, and who is badly hurt is an ambulance's
  function pedHurt(p, harm) {
    p.hp = Math.max(1, (p.hp == null ? 100 : p.hp) - harm); p.ko = Math.max(p.ko || 0, 2.2 + harm * 0.11);
    if (harm > 42 && CBZ.morgueWounded) { try { CBZ.morgueWounded(p); } catch (e) {} }
  }

  /* A PLAYER'S CAR HAS HIT SOMEBODY, as he says himself (net/networld.js "ran"): the same price as for anybody at
     a wheel, and the same body against the same car, where that car stands here. */
  CBZ.cityCarStruck = function (car, p, vmag, by) {
    const CS = CBZ.carStrike, hit = CS ? CS.hit(car, p, vmag) : null, harm = pedHarm(p, vmag), cop = p.kind === "cop" || (CBZ.cityCops || []).indexOf(p) >= 0;
    const imp = { fromX: car.pos.x, fromZ: car.pos.z, force: 8 + vmag * 0.35, fling: 4 + vmag * 0.3, car: car, strike: !!hit, attacker: by || null, byPlayer: false };
    if (p._mobAgent != null) CBZ.mob?.carContact?.(p, p.pos.x, p.pos.z, false);
    if (cop) { if (CBZ.cityHurtCop) CBZ.cityHurtCop(p, harm, imp); if (!p.dead) p.ko = Math.max(p.ko || 0, 2.2 + harm * 0.11); }
    else if (harm >= (p.hp == null ? 100 : p.hp)) { if (CBZ.cityKillPed) CBZ.cityKillPed(p, imp, "run over"); }
    else {
      pedHurt(p, harm); p.ko = Math.max(p.ko || 0, 2.2 + vmag * 0.2);
      p.alarmed = Math.max(p.alarmed || 0, 6); p.fear = Math.min(10, (p.fear || 0) + 3);
      if (by) { p.mem = by; if ((p.aggr || 0) >= 0.58) { p.rage = by; p.state = "fight"; } }
    }
    const struck = !!hit && CS.strike(p, car, hit, vmag);
    if (!struck && !p.dead && CBZ.body) CBZ.body.hit(p, { fromX: car.pos.x, fromZ: car.pos.z, force: 5 + vmag * 0.45, knockdown: true });
    return p.dead;
  };

  const _pBody = { pos: null, radius: 0.38 };
  /* any moving car against the people near it — for cars this file does not
     step (a Bullring stock car runs on the racing model, city/speedway_race.js) */
  CBZ.cityCarRunOver = function (car, vmag) { if (car && car.pos && vmag > 0) runOver(car, vmag); };
  function runOver(car, vmag) {
    const P = CBZ.player;
    const cityHit = g.mode === "city";
    // (a prisoner shut in the back of a cruiser is inside a car, not a man on
    // the road: a unit speeding to the call through that car is a crash, never
    // a run-over that kills him on the back bench, city/wanted.js ride)
    const caged = !!(CBZ.cityArrestSeated && CBZ.cityArrestSeated());
    if (!car.player && !P.dead && !P.driving && !caged && P._rideCar !== car && P._aboard !== car && P._atGun !== car && !(car.playerHitCD > 0)) {
      const pdx = P.pos.x - car.pos.x, pdz = P.pos.z - car.pos.z;
      // YOU ARE HIT BY THE CAR'S SHAPE, like everybody else (carstrike.js:
      // the footprint swept over this frame's travel; a 1.9 m circle round
      // the car's centre missed a man at the nose of a 5 m stock car and hit
      // one standing clear of its flank). The circle only without it.
      const CSp = CBZ.carStrike;
      const reachP = (vehicleDims(car).length || 4.4) * 0.5 + 2;
      let pHit = null;
      if (pdx * pdx + pdz * pdz < reachP * reachP) {
        if (CSp) { _pBody.pos = P.pos; _pBody.radius = P.radius || 0.38; pHit = CSp.hit(car, _pBody, vmag); }
        else if (pdx * pdx + pdz * pdz < 3.6) pHit = {};
      }
      if (pHit) {
        if (CSp && CSp.audit) { CSp.audit.playerHits = (CSp.audit.playerHits || 0) + 1; CSp.audit.lastPlayerV = vmag; }
        car.playerHitCD = 0.85;
        // you get hit the SAME way you hit others: your body meets the car's shape
        // (CS.strikeYou). Damage and shake scale hard with speed.
        // (whoever sits at the wheel did it, and he is somebody: he was only painted on the seat until now)
        if (cityHit && CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(Math.min(165, 12 + vmag * 5), car.pos.x, car.pos.z, carCause(car, "run over"), false, blastOf(car) ? null : car.npcDriver || (vmag > 6 && CBZ.carOccupantsReal(car, "driver")[0]) || null, vmag < 18, { car: car, speed: vmag });
        else if (!cityHit && CBZ.hurtWorldPlayer) CBZ.hurtWorldPlayer(Math.min(165, 12 + vmag * 5), car.pos.x, car.pos.z, "run over");
        const pa = cityHit ? (CBZ.city && CBZ.city.playerActor) : (CBZ.surv && CBZ.surv.playerActor);
        const met = !!(CSp && CSp.strikeYou && pHit.x != null && CSp.strikeYou(pa, car, pHit, vmag));
        if (!met && !P.dead && CBZ.body && pa) {
          if (vmag > 13) CBZ.body.fling(pa, { fromX: car.pos.x, fromZ: car.pos.z, force: 6 + vmag * 0.5, up: 4 + vmag * 0.24 });
          else CBZ.body.knockdown(pa, { fromX: car.pos.x, fromZ: car.pos.z, force: 8 + vmag * 0.4, t: 1.6 });
        }
        if (car.npcDriver && CBZ.cityNpcOffense) CBZ.cityNpcOffense(car.npcDriver, 48, "vehicular-assault");
        if (CBZ.shake) CBZ.shake(0.4 + Math.min(1.2, vmag * 0.05));
        // the car pays the momentum a 75 kg body takes, not a fixed 30 % (a full strike takes it as it happens)
        if (!CSp) car.v *= 0.7; else if (!met) CSp.cheapLoss(car, 75);
      }
    }
    // one-per-call latch so a car that clips SEVERAL bodies this frame still
    // fires exactly ONE hit-stop / impact voice / "catch" (never stack N).
    let juiced = false;
    bodyGrids();
    /* THE HIT IS THE CAR'S SHAPE (city/carstrike.js). It was a 1.79 m circle
       round the car's CENTRE: a saloon's nose is 2.2-2.3 m out, so the hit
       fired with the person already half a metre inside the bonnet, and a
       person by the front wheel was never inside the circle at all. Now the
       footprint, swept by this frame's travel; the circle only without it. */
    const CS = CBZ.carStrike;
    const _reach = Math.max(6, (vehicleDims(car).length || 4.4) * 0.5 + 1.5);
    const near = bodiesNear(_pedBodyGrid, _pedCand, car.pos.x, car.pos.z, _reach);   // near-miss ring: d2 < 34
    for (let ni = 0; ni < near.length; ni++) {
      const p = near[ni];
      // (a body with no .pos, the prison's inmates and guards, is not struck
      // here: city/carstrike.js answers null for it, and the near-miss and
      // cut-off lines below are the city's)
      if (p.dead || p.inCar || p._aboard === car || !p.pos) continue;
      const dx = p.pos.x - car.pos.x, dz = p.pos.z - car.pos.z;
      const _d2 = dx * dx + dz * dz;
      if (_d2 > _reach * _reach) continue;
      const hitInfo = CS ? CS.hit(car, p, vmag) : (_d2 < 3.2 ? {} : null);
      /* THE ONE THAT MISSED. A car doing 15 m/s that passes a metre from
         somebody is an event to that person even though nothing touched them —
         it is most of what makes driving through a crowd FEEL like something,
         and until now the only thing a pedestrian could notice was being hit.
         Costs nothing: this loop was already walking every ped, and the latch
         means one person can only be startled by you every few seconds. */
      if (!hitInfo && _d2 < 34 && car.player && vmag > 10 && !p.inCar &&
          (p._nearMissT || 0) <= (CBZ.now || 0)) {
        p._nearMissT = (CBZ.now || 0) + 4200;
        p.fear = Math.min(10, (p.fear || 0) + 1.6);
        p.alarmed = Math.max(p.alarmed || 0, 4);
        if (CBZ.cityRelShift) CBZ.cityRelShift(p, "nearMiss", 1);
        if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(p.pos.x, p.pos.z, 0.35);
        const sc = CBZ.cityScare && CBZ.city ? CBZ.cityScare(p, CBZ.city.playerActor, { bias: 0.14 }) : "hold";
        // the jump back, and what he yells after you (systems/voice.js)
        if (CBZ.voice && CBZ.city) CBZ.voice.react(p, "nearMiss", { by: CBZ.city.playerActor, speed: vmag,
          how: sc === "bolt" ? "sprint" : sc === "freeze" ? "freeze" : undefined });
      }
      /* CUT OFF. A car nosing slowly across a man's path a couple of metres
         in front of him is not danger, it is rudeness: he stops, squares up
         to the bonnet, and some people tell you so ("I'm walking here!"). */
      else if (!hitInfo && car.player && vmag > 1.2 && vmag <= 10 && _d2 < 20 && CBZ.voice && CBZ.city &&
          (p._cutT || 0) <= (CBZ.now || 0) && !p.inCar && p.state !== "flee") {
        const hx = Math.sin(car.heading || 0) * ((car.v || 0) >= 0 ? 1 : -1), hz = Math.cos(car.heading || 0) * ((car.v || 0) >= 0 ? 1 : -1);
        const dd = Math.sqrt(_d2) || 1;
        if ((dx * hx + dz * hz) / dd > 0.35) {
          p._cutT = (CBZ.now || 0) + 6000;
          CBZ.voice.react(p, "carCutoff", { by: CBZ.city.playerActor, speed: vmag });
        }
      }
      if (hitInfo) {
        if ((p._carHitUntil || 0) > (CBZ.now || 0)) continue;
        p._carHitUntil = (CBZ.now || 0) + 850;
        // Low-speed contact knocks a person over and makes them react. Only a
        // genuinely fast impact becomes a lethal run-over.
        // `car`: gore.js puts the blood on the panels that hit him; with the
        // strike (`strike`) it paints them where his body actually met them
        const imp = { fromX: car.pos.x, fromZ: car.pos.z, force: 8 + vmag * 0.35, fling: 4 + vmag * 0.3, car: car, strike: !!CS };
        if (hitInfo.x != null) imp.point = { x: hitInfo.x, y: hitInfo.y, z: hitInfo.z };
        const flung = car.player ? null : blastOf(car);          // a wreck the bomb threw: the bomb's dead, not a driver's
        if (flung) imp.byPlayer = flung.by; else if (!car.player) { imp.attacker = car.npcDriver || null; imp.byPlayer = false; }
        const harm = cityHit ? pedHarm(p, vmag) : 0, lethal = !p.dead && (cityHit ? harm >= (p.hp == null ? 100 : p.hp) : vmag >= CRASH.pedLethal);   // a genuine kill THIS contact
        // Capture the driver and impact before the victim is promoted, killed
        // or knocked down. By the next AI step the driver may have got out.
        if (cityHit && !p.dead && p._mobAgent != null) CBZ.mob?.carContact?.(p, p.pos.x, p.pos.z, !!car.player && !paxIn(car));
        // THE BODY MEETS THE CAR: dead (the kill just ragdolled him) or alive,
        // the strike engages his body with this car's real shape; false = no
        // full body for him (far, over budget): the cheap paths below stand
        let struck = false;
        if (!cityHit) {
          /* ANOTHER WORLD'S CAST (the island's survivors): the same strike, its
             mode's own damage funnel (systems/modecaps.js hurtWorldActor ->
             survival.js hurt/killBot) instead of the city's ped kill. The body
             is thrown ALONG the car's travel (a bonnet carries a man forward,
             it does not blow him radially off its centre), off to the side he
             was struck on; below the lethal speed he is knocked down and hurt
             by the energy (~v^2), above it he is killed and launched. */
          const tv = Math.hypot(car.vx || 0, car.vz || 0) > 0.5 ? 1 / Math.hypot(car.vx, car.vz) : 0;
          const hx2 = tv ? car.vx * tv : Math.sin(car.heading || 0) * ((car.v || 0) >= 0 ? 1 : -1);
          const hz2 = tv ? car.vz * tv : Math.cos(car.heading || 0) * ((car.v || 0) >= 0 ? 1 : -1);
          const side = (dx * hz2 - dz * hx2) >= 0 ? 1 : -1;
          let ux = hx2 + hz2 * side * 0.3, uz = hz2 - hx2 * side * 0.3;
          const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
          imp.dir = { x: ux, z: uz }; imp.cause = "run over";
          if (car.player && !paxIn(car)) { imp.byPlayer = true; imp.by = CBZ.player; }
          const k = vmag / CRASH.pedLethal;
          if (lethal) {
            imp.force = 6 + vmag * 0.45; imp.fling = Math.min(9, 3 + vmag * 0.28);
            if (CBZ.hurtWorldActor) CBZ.hurtWorldActor(p, 1000, imp);
            if (CS && p.dead) struck = CS.strike(p, car, hitInfo, vmag);
          } else {
            imp.force = 4 + vmag * 0.5; imp.fling = 0;
            if (CS) struck = CS.strike(p, car, hitInfo, vmag);
            if (!struck && CBZ.body) CBZ.body.hit(p, { dir: imp.dir, force: imp.force, knockdown: 1.2 + k * 1.6 });
            if (CBZ.hurtWorldActor) CBZ.hurtWorldActor(p, Math.round(70 * k * k), imp);
          }
        } else if (lethal) {
          CBZ.cityKillPed && CBZ.cityKillPed(p, imp, flung ? flung.cause : "run over");
          if (CS && p.dead) struck = CS.strike(p, car, hitInfo, vmag);
          // no full strike for him (over the body budget): the bumper still wears him
          if (CS && !struck && car.player && hitInfo.x != null && CBZ.goreCarStrike) CBZ.goreCarStrike(car, hitInfo.x, hitInfo.y + 0.1, hitInfo.z, car.pos.x - hitInfo.x, 0, car.pos.z - hitInfo.z, 0.8);
        } else {
          const offender = car.player && !paxIn(car) ? CBZ.city.playerActor : (car.npcDriver || null);
          pedHurt(p, harm); p.ko = Math.max(p.ko || 0, 2.2 + vmag * 0.2);
          p.alarmed = Math.max(p.alarmed || 0, 6);
          p.fear = Math.min(10, (p.fear || 0) + 3);
          if (offender) {
            p.mem = offender;
            if ((p.aggr || 0) >= 0.58) { p.rage = offender; p.state = "fight"; }
          }
          if (CS) struck = CS.strike(p, car, hitInfo, vmag);
          if (!struck && CBZ.body) CBZ.body.hit(p, { fromX: car.pos.x, fromZ: car.pos.z, force: 5 + vmag * 0.45, knockdown: true });
          if (offender && CBZ.voice) CBZ.voice.witness(p.pos.x, p.pos.z, "seeHit", { by: offender, victim: p }, 18);
          if (car.player) {
            CBZ.cityAlarm && CBZ.cityAlarm(p.pos.x, p.pos.z, 14, 0.8, CBZ.city.playerActor);
            // only a genuinely HARD impact is the 2★ vehicular-assault; a light
            // nudge (rolling into someone) is just 1★ reckless driving at low sev,
            // so it can't climb past the star-1 floor.
            if (paxIn(car)) { /* he is being driven: it is not his crime */ }
            else if (vmag >= CRASH.carHard) CBZ.cityCrime && CBZ.cityCrime(28, { x: p.pos.x, z: p.pos.z, type: "vehicular-assault" });
            else CBZ.cityCrime && CBZ.cityCrime(15, { x: p.pos.x, z: p.pos.z, type: "reckless" });
          } else if (car.npcDriver && CBZ.cityNpcOffense) CBZ.cityNpcOffense(car.npcDriver, 22, "vehicular-assault");
        }
        if (CBZ.shake) CBZ.shake((car.player ? 0.2 : 0.12) + Math.min(0.7, vmag * 0.025));
        // ---- THE THUNK (CBZ.runoverJuice, once per call, clean lethal only) ----
        // Make a kill-at-speed read as WEIGHT, matching melee's land(). A car
        // that mows a whole line still thunks exactly once (the `juiced` latch).
        if (lethal && CBZ.runoverJuice && !juiced) {
          juiced = true;
          // TINY, speed-scaled, hard-capped hit-stop. Base ~0.038s so even at
          // 5 FPS it's a single near-frozen frame (loop.js drains by the clamped
          // 0.05 world dt); never above 0.05 so it can't eat an input sample.
          // doHitstop() is Math.max-merged in loop.js, so the per-call latch +
          // this cap together guarantee it can't compound across bodies/frames.
          if (CBZ.doHitstop) CBZ.doHitstop(Math.min(0.05, 0.034 + vmag * 0.0009));
          // BASS-HEAVY impact voice, speed-scaled, camera-distance attenuated so
          // a far kill is quieter (dist convention used elsewhere in this file).
          // `ko` is the layered heavy-punch + low-pitched thud_real (the bass).
          if (CBZ.sfx) {
            const cm = CBZ.camera && CBZ.camera.position;
            const dist = cm ? Math.hypot(car.pos.x - cm.x, car.pos.z - cm.z) : 0;
            const hard = vmag >= CRASH.carHard;            // a normal-speed-or-faster kill
            const vol = Math.min(1, 0.62 + vmag * 0.012);  // louder the faster you hit
            // pitch DOWN slightly with speed → more bass/body on a heavy impact
            const pitch = Math.max(0.84, 1.02 - vmag * 0.006);
            CBZ.sfx("ko", { dist: dist, volume: vol, pitch: pitch });
          }
        }
        // THE CAR PAYS IN MOMENTUM, NOT A FIXED CUT. It used to lose 10-28 %
        // of its speed per body (a person "hooked" it). A 70 kg body off a
        // 1.4 t car is a few percent: the strike's contact impulses take it
        // off the car as they happen; a body with no full strike takes the
        // plastic-collision share here.
        if (!struck) { if (CS) CS.cheapLoss(car); else car.v *= lethal ? 0.9 : 0.72; }
      }
    }
    // ---- THE CROWDS (entities/crowdstore.js): a car into a march or a rally
    // ploughs through rows of the one store, any driver (yours is on you).
    // (Each body costs it a fifth of its speed: the store takes that off itself,
    // and whoever means no harm brakes for them there, whatever he drives.)
    if (vmag > 4 && CBZ.crowds && CBZ.crowds.runOver) {
      let n = 0;
      try { n = CBZ.crowds.runOver(car.pos.x, car.pos.z, 1.8, vmag, { byPlayer: !!car.player && !paxIn(car), car: car }); } catch (e) { n = 0; }
      if (n > 0) {
        if (car.player && CBZ.shake) CBZ.shake(0.2 + Math.min(0.5, vmag * 0.02));
        if (!juiced && car.player && CBZ.doHitstop && vmag >= CRASH.pedLethal) { juiced = true; CBZ.doHitstop(Math.min(0.05, 0.034 + vmag * 0.0009)); }
        if (car.player && !paxIn(car) && CBZ.cityCrime) CBZ.cityCrime(vmag >= CRASH.pedLethal ? 60 : 28, { x: car.pos.x, z: car.pos.z, type: "vehicular-assault" });
      }
    }
    // ---- WILDLIFE. OWNER: "they ... don't get hit by cars." They could not:
    // every loop in this function walks CBZ.cityPeds / the ambient crowd /
    // CBZ.cityCops, and animals live in a fourth list (CBZ.cityWildlife) that
    // nothing here had ever heard of — so a truck through a herd of elk was a
    // no-event for both parties. This is that loop, and it is deliberately the
    // ONLY thing this wave adds to this file: the damage MODEL (mass-scaled
    // lethal speed, energy going as v², the launch direction, the herd panic)
    // lives in wildlife.js where the species is, exactly as the ped kill lives
    // in cityKillPed. Same cheap squared-distance reject and the same
    // per-victim cooldown latch as the peds loop above, so the cost of a car
    // that hits nothing is one distance test per nearby animal.
    // AND IT IS BOUNDED. CBZ.cityWildlife is ~850 long — an order of magnitude
    // more than anything else this function walks — and runOver already runs
    // for every moving car in the world. A third full-length sweep per car per
    // frame is exactly how a surgical loop becomes a frame-rate bug, so only
    // cars near the camera sweep it. Nothing is lost: an animal struck by a car
    // nobody is within 240u of is a tree falling in a forest, and wildlife.js
    // has LOD-frozen it out of the simulation at that range anyway.
    const _wcam = CBZ.camera && CBZ.camera.position;
    const _wdx = _wcam ? car.pos.x - _wcam.x : 0, _wdz = _wcam ? car.pos.z - _wcam.z : 0;
    if (CBZ.cityWildlife && CBZ.cityWildlifeCarHit &&
        (!_wcam || _wdx * _wdx + _wdz * _wdz < WILD_SWEEP * WILD_SWEEP)) {
      const wl = bodiesNear(wildGrid(), _wildCand, car.pos.x, car.pos.z, _wildReach);
      for (let wi = 0; wi < wl.length; wi++) {
        const an = wl[wi];
        if (!an || an.dead || an.ridden || !an.pos) continue;
        const adx = an.pos.x - car.pos.x, adz = an.pos.z - car.pos.z;
        // a bull moose is a wider target than a rabbit — the reach scales with
        // the animal, which is the only species-aware number in this loop and
        // it comes off the species' own `scale`.
        const rr = 1.55 + ((an.species && an.species.scale) || 1) * 0.75;
        if (adx * adx + adz * adz > rr * rr) continue;
        if ((an._carHitUntil || 0) > (CBZ.now || 0)) continue;
        an._carHitUntil = (CBZ.now || 0) + 850;
        const hitDmg = CBZ.cityWildlifeCarHit(an, {
          v: vmag, vx: car.vx, vz: car.vz, lethal: CRASH.pedLethal,
          fromX: car.pos.x, fromZ: car.pos.z,
          // (nobody named means the player: every taxi that clipped a stray at the lights had been him)
          by: car.player ? null : (car.npcDriver || car),
        });
        if (hitDmg > 0) {
          if (CBZ.shake) CBZ.shake((car.player ? 0.18 : 0.1) + Math.min(0.6, vmag * 0.02));
          // the car HOOKS on the body, scaled by what it hit — clipping a hare
          // must not stop a truck, and a bison must not feel like a traffic cone.
          car.v *= Math.max(0.7, 1 - Math.min(0.3, ((an.species && an.species.scale) || 1) * 0.12));
        }
      }
    }
    for (const c of CBZ.cityCops) {
      if (c.dead) continue;
      const dx = c.pos.x - car.pos.x, dz = c.pos.z - car.pos.z;
      if (dx * dx + dz * dz > _reach * _reach) continue;
      const cHit = CS ? CS.hit(car, c, vmag) : (dx * dx + dz * dz < 3.2 ? {} : null);
      if (cHit) {
        if ((c._carHitUntil || 0) > (CBZ.now || 0)) continue;
        c._carHitUntil = (CBZ.now || 0) + 850;
        let struck = false; const harm = pedHarm(c, vmag);
        if (harm > 12) {
          CBZ.cityHurtCop && CBZ.cityHurtCop(c, harm, { fromX: car.pos.x, fromZ: car.pos.z, force: 8 + vmag * 0.3, fling: 3 + vmag * 0.2, attacker: car.player ? null : (car.npcDriver || null), byPlayer: !!car.player && !paxIn(car), cause: carCause(car, "run over") });
          if (!c.dead) c.ko = Math.max(c.ko || 0, 2.2 + harm * 0.11);
          if (CS) struck = CS.strike(c, car, cHit, vmag);
        } else {
          if (CS) { c.ko = Math.max(c.ko || 0, 2 + vmag * 0.2); struck = CS.strike(c, car, cHit, vmag); }
          if (!struck && CBZ.body) CBZ.body.hit(c, { fromX: car.pos.x, fromZ: car.pos.z, force: 5 + vmag * 0.4, knockdown: true });
        }
        if (!struck) { if (CS) CS.cheapLoss(car); else car.v *= 0.82; }
      }
    }
    for (const m of (CBZ.cityMedics || [])) {
      if (!m || m.dead || m.inCar) continue;
      const dx = m.pos.x - car.pos.x, dz = m.pos.z - car.pos.z;
      if (dx * dx + dz * dz > _reach * _reach) continue;
      const mHit = CS ? CS.hit(car, m, vmag) : (dx * dx + dz * dz < 3.2 ? {} : null);
      if (mHit) {
        if ((m._carHitUntil || 0) > (CBZ.now || 0)) continue;
        m._carHitUntil = (CBZ.now || 0) + 850;
        let struck = false; const harm = pedHarm(m, vmag);
        if (harm >= (m.hp == null ? 100 : m.hp)) {
          CBZ.cityKillPed && CBZ.cityKillPed(m, { fromX: car.pos.x, fromZ: car.pos.z, force: 8 + vmag * 0.3, fling: 3 + vmag * 0.2, attacker: car.player || blastOf(car) ? null : (car.npcDriver || null), byPlayer: car.player ? true : !!(blastOf(car) || {}).by }, car.player ? "run over" : carCause(car, "run over"));
          if (CS && m.dead) struck = CS.strike(m, car, mHit, vmag);
        } else {
          pedHurt(m, harm);
          if (CS) { m.ko = Math.max(m.ko || 0, 2 + vmag * 0.2); struck = CS.strike(m, car, mHit, vmag); }
          if (!struck && CBZ.body) CBZ.body.hit(m, { fromX: car.pos.x, fromZ: car.pos.z, force: 5 + vmag * 0.4, knockdown: true });
        }
        if (!struck) { if (CS) CS.cheapLoss(car); else car.v *= 0.82; }
      }
    }
    // ArmyRealm / Fort Brandt battle soldiers: regular cars knock down / run them over too
    if (cityHit && vmag >= 3.2 && CBZ.cityWar && CBZ.cityWar.runOver) {
      const cd = vehicleDims(car);
      const cwHits = CBZ.cityWar.runOver(car.pos.x, car.pos.z, car.heading || 0,
        (cd.width || 2.0) * 0.5, (cd.length || 4.4) * 0.5, car.v || vmag,
        { byPlayer: !!car.player, heavy: false });
      if (cwHits > 0) {
        if (car.player && CBZ.shake) CBZ.shake(0.22 + Math.min(0.6, vmag * 0.02));
        if (CBZ.sfx) CBZ.sfx("ko", { volume: Math.min(0.95, 0.55 + vmag * 0.015), pitch: 0.9 });
        car.v *= Math.max(0.75, Math.pow(0.92, cwHits));
      }
    }
  }

  /* ======================================================================
     UNIFIED ROAD-FIRST + SMART OFF-ROAD VEHICLE STEERING ENGINE
     (used by gang drive-bys/vans, road-rage pursuits, companion warehouse
     runs, and custody vans — ONE physics-sound driver instead of scattered
     straight-line beelines).

     1. Follows real roads in the right-hand lane via CBZ.roadGraph.plan()
        with filleted intersection corners and lateral-grip speed caps.
     2. CAN go off-road smoothly when the target/destination is on open
        passable ground (parks, lots, beaches, yards, backcountry) — slowing
        to a realistic off-road speed and using obstacle feelers + A* terrain
        routing around buildings, fences, water, and keep-outs.
     3. True Ackermann / bicycle speed-coupled turn-rate limit (no spinning
        in place or 400 deg/s RC-car snapping), traffic car braking & clean
        lane-passing, real reverse-and-3-point-turn unstick when boxed in,
        rolling/steering wheels, brake lamps, and seamless road re-entry
        (never crabbing sideways across buildings back to a stale car.road).
  ====================================================================== */
  const _rdBlkQ = [];
  const _rdFeelQ = [];
  const _feelRes = { c: 0, l1: 0, r1: 0, l2: 0, r2: 0, back: 0 };

  function wrapRad(a) {
    while (a > Math.PI) a -= 6.283185307179586;
    while (a < -Math.PI) a += 6.283185307179586;
    return a;
  }

  function colliderHitsCircle(c, x, z, r2, feet, head, ignoreCar) {
    if (!c || c.minX == null || c.pushProp) return false;
    // NOTE: Glass storefronts ARE solid walls to AI navigation (do not skip isGlassRef)
    if (ignoreCar && (c._rb === ignoreCar || c.ref === ignoreCar || (ignoreCar.group && c.ref === ignoreCar.group))) return false;
    if (!VC.inBand(c, feet, head)) return false;
    const cx = x < c.minX ? c.minX : (x > c.maxX ? c.maxX : x);
    const cz = z < c.minZ ? c.minZ : (z > c.maxZ ? c.maxZ : z);
    const dx = x - cx, dz = z - cz;
    return (dx * dx + dz * dz) < r2;
  }

  // An emergency crew may cross its own no-ambient-traffic zone on
  // departure. Keep water, physical obstacles and traffic checks active.
  function routeClass(car) {
    return car && (car._shutIn || car.police && car._yardExit != null) ? "emergency" : "ambient";
  }
  function vehicleBlockedAt(x, z, r, ignoreCar) {
    if (!isFinite(x) || !isFinite(z)) return true;
    if (overWater(x, z)) return true;
    if (CBZ.roadPointOpen && !CBZ.roadPointOpen(x, z, routeClass(ignoreCar))) return true;
    if (!CBZ.queryCollidersNear) return false;
    const rad = r != null ? r : 1.4;
    const r2 = rad * rad;
    const gy = groundY(x, z, null, ignoreCar);
    const feet = gy + 0.35, head = gy + 2.3;
    CBZ.queryCollidersNear(x, z, rad + 1.2, _rdBlkQ);
    for (let i = 0; i < _rdBlkQ.length; i++) {
      if (colliderHitsCircle(_rdBlkQ[i], x, z, r2, feet, head, ignoreCar)) return true;
    }
    return false;
  }
  CBZ.cityVehicleBlockedAt = vehicleBlockedAt;

  // nothing built between a car and (x, z)
  CBZ.cityDriveClear = function (car, x, z) { return !segmentBlocked(car.pos.x, car.pos.z, x, z, 1.15, car); };
  function segmentBlocked(x0, z0, x1, z1, r, ignoreCar) {
    const L = Math.hypot(x1 - x0, z1 - z0);
    if (L < 0.4) return false;
    const n = Math.max(1, Math.ceil(L / 0.85));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (vehicleBlockedAt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, r, ignoreCar)) return true;
    }
    return false;
  }

  function buildDriveWorld(arena, ignoreCar) {
    const A = arena || (CBZ.city && CBZ.city.arena) || null;
    const roads = (A && A.roads) || (CBZ.city && CBZ.city.roads) || null;
    const entryAt = (CBZ.cityNav && CBZ.cityNav.driveEntry) || null;
    const groundAt = (A && A.groundHeightAt)
      ? function (x, z) { return +A.groundHeightAt(x, z) || 0; }
      : function (x, z) { return groundY(x, z, null, ignoreCar); };
    return {
      roads: roads,
      entryAt: entryAt,
      groundAt: groundAt,
      waterAt: CBZ.cityWaterAt || null,
      blockedAt: function (x, z, r) { return vehicleBlockedAt(x, z, r != null ? r : 1.45, ignoreCar); },
    };
  }

  // Re-bind a car onto the nearest valid open road segment at its ACTUAL
  // position (matching heading + right-hand lane). Prevents stale-road
  // sideways crabbing after any off-road pursuit or maneuver.
  function snapCarToRoad(car, opts) {
    if (!car || !car.pos) return false;
    opts = opts || {};
    const maxDist = opts.maxDist != null ? opts.maxDist : 16;
    const x = car.pos.x, z = car.pos.z;
    if (joinBend(car)) return true;
    let r = CBZ.roadSegmentAt ? CBZ.roadSegmentAt(x, z, 3.0) : null;
    if (r && CBZ.roadOpen && !CBZ.roadOpen(r)) r = null;
    if (!r && CBZ.roadsNear) {
      const near = CBZ.roadsNear(x, z, maxDist);
      let bd = maxDist;
      for (let i = 0; i < near.length; i++) {
        const s = near[i];
        if (!s || (CBZ.roadOpen && !CBZ.roadOpen(s))) continue;
        const lat = s.vertical ? Math.abs(x - s.x) : Math.abs(z - s.z);
        const al = s.vertical ? Math.abs(z - s.z) : Math.abs(x - s.x);
        const hw = (s.w || 18) * 0.5;
        if (lat > hw + 7 || al > (s.len || 0) * 0.5 - 2) continue;
        if (lat < bd) { bd = lat; r = s; }
      }
    }
    if (!r) { car.road = null; return false; }
    const v = !!r.vertical;
    const half = (r.len || 0) * 0.5;
    const along = v ? (z - r.z) : (x - r.x);
    if (Math.abs(along) > half + 4) { car.road = null; return false; }
    const h = car.heading || 0;
    const fwdDot = v ? Math.cos(h) : Math.sin(h);
    let dirSign = fwdDot >= 0 ? 1 : -1;
    if (opts.towardX != null && opts.towardZ != null && Math.abs(car.v || 0) < 2) {
      const wantAlong = v ? (opts.towardZ - z) : (opts.towardX - x);
      if (Math.abs(wantAlong) > 4) dirSign = wantAlong >= 0 ? 1 : -1;
    }
    if (half - along * dirSign < 14 && half + along * dirSign >= 14) dirSign = -dirSign;
    const per = lanesPerDir(r);
    const latCur = v ? (x - r.x) : (z - r.z);
    let bestIdx = 0, bestOff = laneOffset(r, dirSign, 0), bestD = Math.abs(latCur - bestOff);
    for (let li = 1; li < per; li++) {
      const off = laneOffset(r, dirSign, li);
      const dd = Math.abs(latCur - off);
      if (dd < bestD) { bestD = dd; bestIdx = li; bestOff = off; }
    }
    car.road = r;
    car.vertical = v;
    car.dirSign = dirSign;
    car.laneIdx = bestIdx;
    car.lane = bestOff;
    car.turning = null;
    car._intActive = false;
    car._mustTurn = false;
    if (opts.destX != null && opts.destZ != null) { car.destX = opts.destX; car.destZ = opts.destZ; }
    return true;
  }
  CBZ.citySnapCarToRoad = snapCarToRoad;

  // Forward fan + rear obstacle feeler sweep (single broadphase query).
  // On-road: tight static-wall-only probe so curbs/lamps/traffic never yank a
  // car off asphalt into buildings (carAhead handles road traffic cleanly).
  // Off-road: full 7-angle clearance scoring around buildings, fences, parked
  // cars, water, and keep-outs.
  const _candAngs = [-0.82, -0.50, -0.24, 0, 0.24, 0.50, 0.82];
  let _feelB = new Float64Array(1024); const _feelN = [], _feelC = [];
  function feelObstacles(car, probeLen, ignoreTarget, checkBack, onRoad, wantDh) {
    const vd = vehicleDims(car);
    const hw = Math.max(0.85, (+vd.width || 2.0) * 0.5);
    const hl = Math.max(1.8, (+vd.length || 4.6) * 0.5);
    const h = car.heading || 0;
    const fx = Math.sin(h), fz = Math.cos(h);
    const noseX = car.pos.x + fx * (hl * 0.85), noseZ = car.pos.z + fz * (hl * 0.85);
    const gy = groundY(car.pos.x, car.pos.z, null, car);
    const feet = gy + 0.35, head = gy + 2.3;
    const qx = noseX + fx * (probeLen * 0.42), qz = noseZ + fz * (probeLen * 0.42);
    const qRad = probeLen * 0.68 + hl + hw + 2;
    if (CBZ.queryCollidersNear) CBZ.queryCollidersNear(qx, qz, qRad, _rdFeelQ);
    else _rdFeelQ.length = 0;

    const cars = CBZ.cityCars || [];
    const probeR = hw * (onRoad ? 0.64 : 0.84), probeR2 = probeR * probeR;

    /* WHAT CAN STAND IN HIS WAY AT ALL IS SORTED OUT ONCE. Each of five to twelve feelers
       asked every wall, post and hedge within twenty metres at each of its eight places:
       2.0 of Rivergate's 16 ms (phone profile, 2026-12-22), the dearest thing there. The
       bounds of what is at his height and within reach go in a list, each feeler takes from
       it what its own strip touches, and its places ask only those. */
    let nB = 0;
    {
      const far = probeLen + probeR + 0.1, fcx = car.pos.x, fcz = car.pos.z, R = far + hl;
      for (let i = 0; i < _rdFeelQ.length; i++) {
        const c = _rdFeelQ[i];
        if (!c || c.minX == null || c.pushProp || c.minX > fcx + R || c.maxX < fcx - R || c.minZ > fcz + R || c.maxZ < fcz - R) continue;
        if (c._rb === car || c.ref === car || (car.group && c.ref === car.group) || !VC.inBand(c, feet, head)) continue;
        if (nB * 4 + 4 > _feelB.length) { const g = new Float64Array(_feelB.length * 2); g.set(_feelB); _feelB = g; }
        _feelB[nB * 4] = c.minX; _feelB[nB * 4 + 1] = c.maxX; _feelB[nB * 4 + 2] = c.minZ; _feelB[nB * 4 + 3] = c.maxZ; nB++;
      }
      _feelC.length = 0;
      if (!onRoad) for (let i = 0; i < cars.length; i++) {
        const o = cars[i];
        if (!o || o === car || o === ignoreTarget || (o.dead && !o._husk) || !o.pos || Math.abs(o.v || 0) > 3.0) continue;
        const ax = o.pos.x - fcx, az = o.pos.z - fcz, q = 9 + hl + probeR + 1.1;
        if (ax * ax + az * az < q * q) _feelC.push(o);
      }
    }

    function castRay(angOff, maxD, fromBack) {
      const a = h + angOff;
      const rx = Math.sin(a), rz = Math.cos(a);
      const sx = fromBack ? (car.pos.x - fx * (hl * 0.85)) : noseX;
      const sz = fromBack ? (car.pos.z - fz * (hl * 0.85)) : noseZ;
      const step = 1.5, B = _feelB, ex = sx + rx * maxD, ez = sz + rz * maxD;
      const x0 = Math.min(sx, ex) - probeR, x1 = Math.max(sx, ex) + probeR, z0 = Math.min(sz, ez) - probeR, z1 = Math.max(sz, ez) + probeR;
      let nN = 0;
      for (let i = 0; i < nB; i++) { const k = i * 4; if (B[k] <= x1 && B[k + 1] >= x0 && B[k + 2] <= z1 && B[k + 3] >= z0) _feelN[nN++] = k; }
      for (let d = 0.8; d <= maxD; d += step) {
        const px = sx + rx * d, pz = sz + rz * d;
        for (let i = 0; i < nN; i++) {                 // (colliderHitsCircle, on the sorted bounds)
          const k = _feelN[i], dx = px < B[k] ? B[k] - px : px > B[k + 1] ? px - B[k + 1] : 0, dz = pz < B[k + 2] ? B[k + 2] - pz : pz > B[k + 3] ? pz - B[k + 3] : 0;
          if (dx * dx + dz * dz < probeR2) return d;
        }
        if (overWater(px, pz)) return d;
        if (CBZ.roadPointOpen && !CBZ.roadPointOpen(px, pz, routeClass(car))) return d;
        // Only scan stationary/slow cars off-road (on roads, carAhead + lane-passing owns traffic)
        if (!onRoad && d <= 9.0) {
          for (let i = 0; i < _feelC.length; i++) {
            const o = _feelC[i];
            const odx = o.pos.x - px, odz = o.pos.z - pz;
            if (odx * odx + odz * odz < (probeR + 1.0) * (probeR + 1.0)) return d;
          }
        }
      }
      return maxD;
    }

    _feelRes.c = castRay(0, probeLen, false);
    _feelRes.l1 = castRay(0.34, probeLen * 0.86, false);
    _feelRes.r1 = castRay(-0.34, probeLen * 0.86, false);
    _feelRes.l2 = castRay(0.76, probeLen * 0.72, false);
    _feelRes.r2 = castRay(-0.76, probeLen * 0.72, false);
    _feelRes.back = checkBack ? castRay(Math.PI, 5.2, true) : 5.2;

    // Score 7 candidate steering angles when off-road so we always thread the
    // cleanest open gap aligned with the goal (never blindly deflecting into another wall).
    let bestAng = wantDh || 0, bestScore = -1e9;
    if (!onRoad) {
      const wd = wantDh || 0;
      for (let i = 0; i < _candAngs.length; i++) {
        const ang = _candAngs[i];
        const maxD = probeLen * (1 - Math.abs(ang) * 0.22);
        const clr = castRay(ang, maxD, false);
        const frac = clr / Math.max(1, maxD);
        const alignPen = Math.abs(wrapRad(ang - wd)) * 0.42;
        const score = frac * 1.45 - alignPen - (clr < 2.6 ? 1.5 : 0);
        if (score > bestScore) { bestScore = score; bestAng = ang; }
      }
    }
    _feelRes.bestAng = bestAng;
    return _feelRes;
  }

  // Pick the closest reachable open road station when rejoining from off-road,
  // preferring a station with an unobstructed straight line onto the street.
  function pickRejoinRoadPoint(car, arena, bodyR) {
    const x = car.pos.x, z = car.pos.z;
    const h = car.heading || 0;
    const fx = Math.sin(h), fz = Math.cos(h);
    const roads = (CBZ.roadsNear && CBZ.roadsNear(x, z, 150)) || (arena && arena.roads) || [];
    let bestClear = null, bestClearD = 1e9;
    let bestAny = null, bestAnyD = 1e9;
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (!r || !(r.len > 14)) continue;
      if (CBZ.roadOpen && !CBZ.roadOpen(r)) continue;
      const v = !!r.vertical;
      if (!(r.len * 0.5 - 5 > 2)) continue;
      // (only where the deck lies: past the start of a bend the record runs on over grass)
      const mid = v ? r.z : r.x, lo = Math.max(-r.len * 0.5, r.deckLo != null ? r.deckLo - mid : -1e9) + 5, hi = Math.min(r.len * 0.5, r.deckHi != null ? r.deckHi - mid : 1e9) - 5;
      if (hi < lo) continue;
      const baseAlong = Math.max(lo, Math.min(hi, v ? (z - r.z) : (x - r.x)));
      const dir = (v ? fz : fx) >= 0 ? 1 : -1;
      const lane = laneOffset(r, dir, 0);
      // Sample nearby stations along the road (dense enough to align with park gates & driveways)
      const offs = [0, -8, 8, -16, 16, -24, 24, -36, 36, -48, 48];
      for (let k = 0; k < offs.length; k++) {
        const al = baseAlong + offs[k];
        if (al < lo || al > hi) continue;
        const px = v ? r.x + lane : r.x + al;
        const pz = v ? r.z + al : r.z + lane;
        if (vehicleBlockedAt(px, pz, bodyR * 0.85, car)) continue;
        const d = Math.hypot(px - x, pz - z);
        if (d < bestAnyD) { bestAnyD = d; bestAny = { x: px, z: pz }; }
        if (d < bestClearD && !segmentBlocked(x, z, px, pz, bodyR * 0.85, car)) {
          bestClearD = d; bestClear = { x: px, z: pz };
        }
      }
    }
    return bestClear ? { pt: bestClear, clear: true } : (bestAny ? { pt: bestAny, clear: false } : null);
  }

  function planCarRoute(car, rd, arena) {
    const RG = CBZ.roadGraph;
    if (!RG || !RG.plan) return false;
    const world = buildDriveWorld(arena, car);
    const G = world.roads ? RG.of(world.roads) : null;
    const vd = vehicleDims(car);
    const bodyR = Math.max(1.25, (+vd.width || 2.0) * 0.62);
    const avoidSeg = function (si, sg) {
      // (the streets of a drawn town are closed to strange traffic, their records lie beside the bend; the line they are driven on does not)
      if (sg && sg.line && sg.line.kind === "street") return false;
      return !!(CBZ.roadOpen && sg && sg.r && !CBZ.roadOpen(sg.r));
    };

    const curSeg = CBZ.roadSegmentAt ? CBZ.roadSegmentAt(car.pos.x, car.pos.z, 2.5) : null;
    const onRoadNow = !!(curSeg && (!CBZ.roadOpen || CBZ.roadOpen(curSeg)));

    let gx = rd.goalX, gz = rd.goalZ;
    let pl = null;

    // REJOIN mode: drive back onto the nearest reachable open road from off-road.
    // Uses direct clear access when available, or terrain A* around kiosks/fences/walls!
    if (rd.mode === "rejoin") {
      const pick = pickRejoinRoadPoint(car, arena, bodyR);
      if (!pick) return false;
      gx = pick.pt.x; gz = pick.pt.z;
      rd.goalX = gx; rd.goalZ = gz;
      if (pick.clear) {
        pl = { pts: [{ x: car.pos.x, z: car.pos.z }, { x: gx, z: gz }], radii: [0, 0], kind: "terrain", ok: true, ver: 0 };
      } else if (RG.terrain) {
        try {
          pl = RG.terrain({ x: car.pos.x, z: car.pos.z }, { x: gx, z: gz }, world, {
            maxGrade: 0.36, cell: 2.2, margin: 48, maxCells: 7000, r: Math.max(1.05, bodyR * 0.85),
          });
        } catch (e) { pl = null; }
      }
    }

    // DRIVEBY pass-through: extend destination ~45m past the target along its road
    // so the van rolls cleanly down the street firing instead of braking to a stop.
    if (!pl && rd.mode === "driveby" && rd.passThrough && G) {
      const sn = RG.snap(G, gx, gz);
      if (sn && sn.d <= 32) {
        const sg = G.segs[sn.si];
        if (sg && (!CBZ.roadOpen || CBZ.roadOpen(sg.r))) {
          const toX = gx - car.pos.x, toZ = gz - car.pos.z;
          const dir = (toX * sg.ux + toZ * sg.uz) >= 0 ? 1 : -1;
          const tPass = Math.max(4, Math.min(sg.len - 4, sn.t + dir * 48));
          const p = G.pt(sg, tPass);
          gx = p.x; gz = p.z;
        }
      }
    }

    if (!pl) {
      try {
        pl = RG.plan(world, { x: car.pos.x, z: car.pos.z }, { x: gx, z: gz }, {
          r: bodyR, offRoad: 170, avoidSeg: avoidSeg, maxGrade: 0.36, margin: 70, maxCells: 9000,
        });
      } catch (e) { pl = null; }
    }
    if (!pl || !pl.pts || pl.pts.length < 2) return false;

    // NO 180-DEGREE NARROW-STREET U-TURN: when already on a city street and the
    // shortest route immediately heads opposite our heading, drive forward to the
    // next intersection and loop smoothly around the block in real lanes!
    if (onRoadNow && pl.kind === "road" && pl.pts.length >= 2) {
      const h = car.heading || 0;
      const fx = Math.sin(h), fz = Math.cos(h);
      const d0x = pl.pts[1].x - pl.pts[0].x, d0z = pl.pts[1].z - pl.pts[0].z;
      const d0L = Math.hypot(d0x, d0z) || 1;
      const dot0 = (d0x * fx + d0z * fz) / d0L;
      const distGoal = Math.hypot(gx - car.pos.x, gz - car.pos.z);
      if (dot0 < -0.25 && distGoal > 24) {
        const v = !!curSeg.vertical;
        const half = (curSeg.len || 0) * 0.5;
        const along = v ? (car.pos.z - curSeg.z) : (car.pos.x - curSeg.x);
        const fSign = (v ? fz : fx) >= 0 ? 1 : -1;
        const roomFwd = half - along * fSign - 6;
        if (roomFwd > 10) {
          const stepFwd = Math.min(roomFwd, 42);
          const fwdPt = { x: car.pos.x + fx * stepFwd, z: car.pos.z + fz * stepFwd };
          let plFwd = null;
          try {
            plFwd = RG.plan(world, fwdPt, { x: gx, z: gz }, {
              r: bodyR, offRoad: 170, maxGrade: 0.36, margin: 70, maxCells: 9000,
              avoidSeg: function (si, sg) {
                return avoidSeg(si, sg) || (sg && sg.r === curSeg && distGoal > 30);
              },
            });
          } catch (e) { plFwd = null; }
          if (plFwd && plFwd.ok && plFwd.pts && plFwd.pts.length >= 2) {
            pl = {
              pts: [{ x: car.pos.x, z: car.pos.z }].concat(plFwd.pts),
              radii: [0].concat(plFwd.radii),
              kind: plFwd.kind, ok: true, ver: plFwd.ver || 0,
            };
            pl.radii[1] = Math.max(pl.radii[1] || 0, 11);
          }
        }
      }
    }

    // OFF-ROAD CONNECTOR SAFETY: roadGraph.plan() prepends a straight line from
    // an off-road start onto the first road point. If a building/kiosk/fence
    // sits in between, splice an obstacle-avoiding terrain A* entry leg instead!
    if (!onRoadNow && pl.kind === "road" && pl.pts.length >= 2 && RG.terrain) {
      const p1 = pl.pts[1];
      if (segmentBlocked(car.pos.x, car.pos.z, p1.x, p1.z, bodyR * 0.9, car)) {
        let entry = null;
        try {
          entry = RG.terrain({ x: car.pos.x, z: car.pos.z }, p1, world, {
            maxGrade: 0.36, cell: 2.2, margin: 45, maxCells: 6000, r: Math.max(1.05, bodyR * 0.85),
          });
        } catch (e) { entry = null; }
        if (entry && entry.ok && entry.pts && entry.pts.length >= 2) {
          pl.pts = entry.pts.concat(pl.pts.slice(2));
          pl.radii = entry.radii.concat(pl.radii.slice(2));
        }
      }
    }

    const bk = bodyKind(car);
    const topV = rd.capTop || rd.topV || Math.max(12, car.baseV || 14);          // (capTop, latA, brakeA, pull: a chase, city/police.js)
    const latA = rd.latA ? rd.latA : bk === "van" ? 3.8 : (bk === "suv" || bk === "pickup" ? 4.3 : 5.0);
    const P = RG.path(pl.pts, pl.radii, null);
    const capC = P.caps(topV, latA, rd.brakeA || 5.2, 1);
    const s0 = RG.projectS(P, car.pos.x, car.pos.z, 0, Math.min(P.len, 35));
    rd.route = {
      P: P, capC: capC, kind: pl.kind,
      tx: rd.goalX, tz: rd.goalZ, at: CBZ.now || 0,
      ver: pl.ver || 0,
    };
    rd.s = s0;
    rd.dirty = false;
    return true;
  }

  /* THE LINE TURNS BACK ON ITSELF: the door is on the other side of the street from the one he comes along, or
     he stood facing the wrong way. He turns about in the street as anybody does in a narrow one: over on full
     lock until the nose is at the edge, back the other way, forward again. -> { v, sg } while he is at it, or
     null. (He steered for a point behind him and drove off straight ahead, between the houses.) */
  const _ab = {}, _abR = { v: 0, sg: 1 };
  function turnAbout(car, rd, RG, feel, dh, top, now, dt) {
    const P = rd.route.P, h = car.heading || 0, fx = Math.sin(h), fz = Math.cos(h);
    RG.pathAt(P, Math.min(P.len, rd.s + 3), _ab);
    const want = Math.abs(wrapRad(_ab.h - h));
    let T = rd._about;
    if (!T) {
      // (the line runs the other way, or what he steers for lies behind his shoulder)
      if ((want < 1.9 && Math.abs(dh) < 1.35) || now < (rd._aboutNo || 0)) return null;
      T = rd._about = { sg: (_ab.x - car.pos.x) * fz - (_ab.z - car.pos.z) * fx < -1.2 ? -1 : 1, gear: 1, t: 0 };
    }
    T.t += dt;
    if (Math.abs(dh) < 0.6 || (want < 0.55 && Math.abs(dh) < 1.2) || T.t > 26) { if (T.t > 26) rd._aboutNo = now + 8000; rd._about = null; return null; }
    const hl = Math.max(1.8, (+vehicleDims(car).length || 4.6) * 0.5);
    // is this end of him over the edge of the street, and still going out?
    const out = function (d) {
      const x = car.pos.x + fx * hl * d, z = car.pos.z + fz * hl * d;
      RG.pathAt(P, RG.projectS(P, x, z, Math.max(0, rd.s - 20), Math.min(P.len, rd.s + 26)), _ab);
      const ox = x - _ab.x, oz = z - _ab.z;
      return ox * ox + oz * oz > 10.5 && (ox * fx + oz * fz) * d > 0;
    };
    if (T.gear > 0 ? out(1) || feel.c < 1.6 : out(-1) || feel.back < 1.6) T.gear = -T.gear;
    let v = T.gear > 0 ? Math.min(3, Math.max(0, top)) : -2.4;
    if (T.gear < 0) {                                   // (nobody is backed into)
      const hw = (+vehicleDims(car).width || 2) * 0.5 + 0.5, L = CBZ.cityPeds || [], me = CBZ.player;
      for (let i = -1; i < L.length; i++) {
        const o = i < 0 ? (me && !me.driving && !me.dead ? me : null) : L[i];
        if (!o || !o.pos || o.dead || o.inCar) continue;
        const dx = o.pos.x - car.pos.x, dz = o.pos.z - car.pos.z, a = -(dx * fx + dz * fz);
        if (a > 0 && a < hl + 2 && Math.abs(dx * fz - dz * fx) < hw) { v = 0; break; }
      }
    }
    _abR.v = v; _abR.sg = T.sg;
    return _abR;
  }

  /* THE CROSSINGS ON HIS LINE. Whoever drives a route in peace (a courier, a cab, a van, your car being brought)
     keeps to the lights and asks for his way through like everybody else (roadsense.js first). They went over
     every red there was. -> how fast he may go for it */
  // who stands or drives in his way, along his line and not along his nose: in the middle of a turn that pointed at the
  // one waiting at his bar on the other side, and each of the two stood for the other
  const _la = { v: 0, gap: 0, car: null, along: 0 };
  function lineAhead(car, rd, RG) {
    const P = rd.route.P, s = rd.s || 0, me = vehicleDims(car), hl = me.length * 0.5, hw = me.width * 0.5 + 0.2, look = 8 + Math.abs(car.v || 0) * 1.1, L = CBZ.cityCars, pl = rd.passLat || 0, fx = Math.sin(car.heading || 0), fz = Math.cos(car.heading || 0);
    let best = null, bs = 1e9, bh = 0;
    for (let i = 0; i < L.length; i++) {
      const o = L[i];
      if (!o || o === car || !o.pos || (o.dead && !o._husk) || o._heldBy) continue;
      const dx = o.pos.x - car.pos.x, dz = o.pos.z - car.pos.z, R = look + hl * 2 + 4;
      if (dx * dx + dz * dz > R * R || Math.abs((o.pos.y || 0) - (car.pos.y || 0)) > 3) continue;
      if (dx * fx + dz * fz < 0) continue;          // (beside him and behind his middle: that one waits for him. Two who pulled out side by side stood for each other)
      const od = vehicleDims(o), a = od.length * 0.5 + 0.2, b = od.width * 0.5 + hw, sn = Math.sin(o.heading || 0), cs = Math.cos(o.heading || 0);
      for (let q = hl * 0.6; q < look + hl && s + q < bs && s + q <= P.len + 1; q += 1) {
        RG.pathAt(P, s + q, _ab);
        const x = _ab.x + Math.cos(_ab.h) * pl - o.pos.x, z = _ab.z - Math.sin(_ab.h) * pl - o.pos.z;
        if (Math.abs(x * sn + z * cs) < a && Math.abs(x * cs - z * sn) < b) { bs = s + q; best = o; bh = _ab.h; break; }
      }
    }
    if (!best) return null;
    const ov = carVel(best);
    _la.v = Math.max(0, ov.x * Math.sin(bh) + ov.z * Math.cos(bh)); _la.gap = bs - s - hl; _la.car = best; _la.along = bs - s;
    return _la;
  }
  // does his line lead him sideways from where he stands
  function pullsOut(car, rd, RG) {
    const P = rd.route.P, h = car.heading || 0;
    RG.pathAt(P, Math.min(P.len, (rd.s || 0) + 11), _ab);
    return Math.abs((_ab.x - car.pos.x) * Math.cos(h) - (_ab.z - car.pos.z) * Math.sin(h)) > 1;
  }
  // before he pulls out from the kerb he looks who comes
  function comesBy(car) {
    const L = CBZ.cityCars, h = car.heading || 0, x = car.pos.x + Math.sin(h) * 4, z = car.pos.z + Math.cos(h) * 4;
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (!o || o === car || !o.pos || o.dead) continue;
      const v = carVel(o), w = v.x * v.x + v.z * v.z; if (w < 4) continue;
      const dx = o.pos.x - x, dz = o.pos.z - z; if (dx * dx + dz * dz > 3600) continue;
      const t = -(dx * v.x + dz * v.z) / w; if (t < 0 || t > 3.2) continue;
      if (Math.hypot(dx + v.x * t, dz + v.z * t) < 3.4) return true;
    }
    return false;
  }
  function crossingAt(A, x, z) {
    const it = A && !A.noGrid && A.xLines && A.nearestIntersection ? A.nearestIntersection(x, z) : null;
    if (it) { const B = boxOf(A, it); if (Math.abs(x - B.x) < B.ha && Math.abs(z - B.z) < B.hb) return B; }
    const J = CBZ.roadJunctionAt ? CBZ.roadJunctionAt(x, z, 0) : null;
    return J && Math.abs(x - J.x) < J.ha && Math.abs(z - J.z) < J.hb ? J : null;
  }
  function routeBar(car, rd, RG, A, now) {
    const P = rd.route.P, s = rd.s || 0, v = Math.max(0, car.v || 0), hl = Math.max(1.8, (+vehicleDims(car).length || 4.6) * 0.5);
    let K = rd._bar;
    if (K && (K.P !== P || s > K.s1 + hl)) K = rd._bar = null;
    if (!K) {
      if (rd._barP === P && s - rd._barAt < 1.5) return 1e9;           // (looked from here a moment ago)
      rd._barP = P; rd._barAt = s;
      const at = function (J, q) { RG.pathAt(P, q, _ab); return Math.abs(_ab.x - J.x) < J.ha && Math.abs(_ab.z - J.z) < J.hb; };
      for (let q = s + hl, end = Math.min(P.len, s + 44); q < end; q += 3) {
        RG.pathAt(P, q, _ab);
        const J = crossingAt(A, _ab.x, _ab.z);
        if (!J) continue;
        let a = q, b = q;
        while (a > s && at(J, a - 0.75)) a -= 0.75;
        while (b < P.len && b < q + 60 && at(J, b + 0.75)) b += 0.75;
        if (a <= s + hl) { q = b; continue; }                          // (he is in that one already)
        RG.pathAt(P, a, _ab);
        const g = A && !A.noGrid && A.xLines && A.nearestIntersection ? A.nearestIntersection(J.x, J.z) : null, it = g && boxOf(A, g) === J ? g : null, W = [];      // (its lights)
        K = rd._bar = { P: P, J: J, it: it, s0: a, s1: b, v: Math.abs(Math.cos(_ab.h)) > Math.abs(Math.sin(_ab.h)), way: W, green: now, late: false };
        for (let k = 0; k <= 12; k++) { RG.pathAt(P, a - 1 + (b - a + 2.2) * k / 12, _ab); W.push(_ab.x, _ab.z); }
        break;
      }
      if (!K) return 1e9;
    }
    const J = K.J, h = K.v ? J.hb : J.ha, xw = Math.max(1.8, Math.min(3, 0.32 * (K.v ? J.ha : J.hb))), bar = K.s0 - s - (CBZ.cityStopPoint(h, xw, hl) - h);
    const red = !!(K.it && !K.it.noSignal) && CBZ.cityIsRed(K.v);
    if (!red) K.green = now;
    K.late = red && v > 3 && (K.late || (bar < v * v / 13 && now - K.green < 900));
    if (bar > 12 + v * v / 5) return 1e9;
    const free = (!red || K.late) && !(CBZ.road && CBZ.road.coming && K.it && CBZ.road.coming(K.it, car)) && (!CBZ.road || CBZ.road.first(car, J, null, bar, K.way));
    return free || bar < -1.2 ? 1e9 : Math.sqrt(2 * 3.2 * Math.max(0, bar));
  }

  function stepRouteDrive(car, dt, arena) {
    const rd = car._routeDrive;
    if (!rd || !car.pos) return false;
    // (a place closed to cars is closed to those that would drive in. One that stands in it, taken from the President's
    // yard or off an airfield, drives out: it stood there for good, backing up on the spot)
    car._shutIn = !!(CBZ.roadKeepOutAt && CBZ.roadKeepOutAt(car.pos.x, car.pos.z, 0));
    const A = arena || (CBZ.city && CBZ.city.arena) || null;
    const RG = CBZ.roadGraph;
    const now = CBZ.now || 0;

    // Sync moving target if tracking an actor
    let targetCar = null;
    if (rd.target) {
      if (rd.target.dead || !rd.target.pos) {
        if (rd.mode === "pursuit") {
          car._routeDrive = null;
          if (!snapCarToRoad(car)) {
            car._routeDrive = { mode: "rejoin", topV: Math.max(10, car.baseV || 11), offRoadTopV: 8.0, allowOffRoad: true };
            return stepRouteDrive(car, dt, A);
          }
          return false;
        }
      } else {
        rd.goalX = rd.target.pos.x + (rd.leadX || 0);          // (a chase drives to where he is going: a route that ends behind him is braked for)
        rd.goalZ = rd.target.pos.z + (rd.leadZ || 0);
        if (rd.target.isPlayer && CBZ.player && CBZ.player.driving && CBZ.player._vehicle) {
          targetCar = CBZ.player._vehicle;
        } else if (rd.target.inCar) {
          targetCar = rd.target.inCar;
        }
      }
    }

    // Current road awareness: keep car.road accurate (on-road => real segment, off-road => null)
    const curSeg = CBZ.roadSegmentAt ? CBZ.roadSegmentAt(car.pos.x, car.pos.z, 2.5) : null;
    const onRoad = !!(curSeg && (!CBZ.roadOpen || CBZ.roadOpen(curSeg)));
    if (onRoad) {
      car.road = curSeg;
      car.vertical = !!curSeg.vertical;
      const h0 = car.heading || 0;
      car.dirSign = curSeg.vertical ? (Math.cos(h0) >= 0 ? 1 : -1) : (Math.sin(h0) >= 0 ? 1 : -1);
      const hw = (curSeg.w || 18) * 0.5;
      const latRaw = curSeg.vertical ? (car.pos.x - curSeg.x) : (car.pos.z - curSeg.z);
      car.lane = Math.max(-hw, Math.min(hw, latRaw));
    } else {
      car.road = null;
    }

    // REJOIN completion: once back on an open road, smoothly steer into the
    // right-hand lane until well-aligned before handing off to lane AI (avoids
    // any sudden heading snap on handoff).
    let rejoinAlignAim = null;
    if (rd.mode === "rejoin") {
      rd.rejoinT = (rd.rejoinT || 0) + dt;
      if (onRoad) {
        const h0 = car.heading || 0;
        const vSeg = !!curSeg.vertical;
        const fwdDot = vSeg ? Math.cos(h0) : Math.sin(h0);
        let dirM = fwdDot >= 0 ? 1 : -1;
        const halfM = (curSeg.len || 0) * 0.5;
        const alM = vSeg ? (car.pos.z - curSeg.z) : (car.pos.x - curSeg.x);
        if (halfM - alM * dirM < 14 && halfM + alM * dirM >= 14) dirM = -dirM;
        const bestOff = laneOffset(curSeg, dirM, 0);
        const latM = vSeg ? (car.pos.x - curSeg.x) : (car.pos.z - curSeg.z);
        const align = vSeg ? Math.abs(Math.cos(h0)) : Math.abs(Math.sin(h0));
        if (align > 0.96 && Math.abs(latM - bestOff) < 1.6 && snapCarToRoad(car)) {
          car._routeDrive = null;
          car.v = Math.max(3, Math.min(car.baseV || 10, car.v || 4));
          return false;
        }
        const aheadAl = Math.max(-halfM + 4, Math.min(halfM - 4, alM + dirM * 16));
        rejoinAlignAim = {
          x: vSeg ? (curSeg.x + bestOff) : (curSeg.x + aheadAl),
          z: vSeg ? (curSeg.z + aheadAl) : (curSeg.z + bestOff),
        };
      }
      if (rd.rejoinT > 16) {
        // Long off-road rejoin timeout: snap if near any road, else stand down cleanly
        snapCarToRoad(car, { maxDist: 28 });
        car._routeDrive = null;
        return false;
      }
    }

    const distToGoal = Math.hypot((rd.goalX || 0) - car.pos.x, (rd.goalZ || 0) - car.pos.z);

    // Replan route when needed (never per-frame)
    const needReplan = !rejoinAlignAim && (!rd.route || rd.dirty ||
      (rd.target && (now - rd.route.at > 1.35) && Math.hypot(rd.goalX - rd.route.tx, rd.goalZ - rd.route.tz) > 12));
    // (a line that was laid for him by hand is kept: the planner does not know those streets for roads, frontier/law.js)
    if (needReplan && rd.laid && rd.route && rd.route.P && RG) { rd.dirty = false; rd.s = RG.projectS(rd.route.P, car.pos.x, car.pos.z, Math.max(0, (rd.s || 0) - 12), rd.route.P.len); }
    else if (needReplan) planCarRoute(car, rd, A);

    // If pursuing an off-road target and road route ends at the kerb while target is still on open ground,
    // plan a short local terrain A* leg so the van drives cleanly around park fences/trees onto the off-road area.
    if (rd.mode === "pursuit" && rd.allowOffRoad && rd.route && rd.route.kind === "road" && RG && RG.terrain) {
      const rem = rd.route.P.len - (rd.s || 0);
      if (rem < 16 && distToGoal > 12 && distToGoal < 75 && (now - (rd._offPlanAt || 0) > 2.0)) {
        const entry = CBZ.cityNav && CBZ.cityNav.driveEntry ? CBZ.cityNav.driveEntry(rd.goalX, rd.goalZ) : null;
        if (!entry && !vehicleBlockedAt(rd.goalX, rd.goalZ, 1.15, car)) {
          rd._offPlanAt = now;
          const world = buildDriveWorld(A, car);
          const vd0 = vehicleDims(car);
          const bodyR0 = Math.max(1.05, (+vd0.width || 2.0) * 0.52);
          let tpl = null;
          try { tpl = RG.terrain({ x: car.pos.x, z: car.pos.z }, { x: rd.goalX, z: rd.goalZ }, world, { maxGrade: 0.36, cell: 2.2, margin: 42, maxCells: 6500, r: bodyR0 }); } catch (e) { tpl = null; }
          if (tpl && tpl.ok && tpl.pts && tpl.pts.length >= 2) {
            const P2 = RG.path(tpl.pts, tpl.radii, null);
            const offTop = rd.offRoadTopV || 8.5;
            rd.route = { P: P2, capC: P2.caps(offTop, 3.2, 4.5, 1), kind: "terrain", tx: rd.goalX, tz: rd.goalZ, at: now, ver: 0 };
            rd.s = 0;
          }
        }
      }
    }

    const vd = vehicleDims(car);
    const bk = bodyKind(car);
    const roadTop = rd.topV || Math.max(12, car.baseV || 14);
    const offTop = rd.offRoadTopV || 8.5;
    // on the curve of a highway or in a town's street: a road, though no open record lies under it (city/roadrules.js roadLines)
    const onLine = !onRoad && rd.route && rd.route.kind === "road" && CBZ.roadLineAt ? CBZ.roadLineAt(car.pos.x, car.pos.z, 1) : null;
    const maxSpd = onRoad ? roadTop : onLine ? (onLine.kind === "street" && !rd.capTop ? Math.min(roadTop, 13) : roadTop) : offTop;

    // ---- Choose lookahead aim point & target speed ----
    let aimX = rd.goalX, aimZ = rd.goalZ;
    let wantV = maxSpd;
    let holdingStandoff = false; rd._lineX = rd._lineZ = null;

    // Close-range tactical off-road pursuit (only when close, outdoors, and line of drive is clear!)
    const entryHit = (rd.mode === "pursuit" && CBZ.cityNav && CBZ.cityNav.driveEntry)
      ? CBZ.cityNav.driveEntry(rd.goalX, rd.goalZ) : null;
    const directPursuit = rd.mode === "pursuit" && rd.allowOffRoad && !entryHit &&
      distToGoal < (targetCar ? 28 : 22) &&
      !segmentBlocked(car.pos.x, car.pos.z, rd.goalX, rd.goalZ, 1.15, car);

    if (rejoinAlignAim) {
      aimX = rejoinAlignAim.x;
      aimZ = rejoinAlignAim.z;
      wantV = Math.min(maxSpd, 7.5);
    } else if (rd.ram && rd.mode === "pursuit" && distToGoal < 45 && !segmentBlocked(car.pos.x, car.pos.z, rd.goalX, rd.goalZ, 1.0, car)) {
      // TOLD TO RAM IT (city/crewdriver.js): flat out, and to where it will be when he gets there
      const tv = targetCar ? carVel(targetCar) : { x: 0, z: 0 }, t = Math.min(1.1, distToGoal / Math.max(9, Math.abs(car.v || 0)));
      aimX = rd.goalX + tv.x * t; aimZ = rd.goalZ + tv.z * t; wantV = roadTop;
    } else if (directPursuit) {
      if (targetCar) {
        // Vehicle chase: aim slightly behind the target's rear quarter so we pursue cleanly
        const th = targetCar.heading || 0;
        aimX = rd.goalX - Math.sin(th) * 4.0;
        aimZ = rd.goalZ - Math.cos(th) * 4.0;
        wantV = Math.min(maxSpd, Math.max(8, Math.abs(targetCar.v || 0) + 3.5));
        if (distToGoal < 7.5) wantV = Math.min(wantV, Math.max(2, Math.abs(targetCar.v || 0) * 0.9));
      } else {
        // Target on foot: pull up to a realistic firing standoff (~10-13m) instead of
        // doing frantic 3m bumper-car donuts on top of them
        if (distToGoal < 10.5) {
          wantV = 0;
          holdingStandoff = true;
        } else if (distToGoal < 17) {
          wantV = Math.min(maxSpd, Math.max(2.5, (distToGoal - 9.5) * 1.1));
        }
      }
    } else if (rd.route && rd.route.P && RG) {
      const P = rd.route.P;
      const sNew = RG.projectS(P, car.pos.x, car.pos.z, Math.max(0, (rd.s || 0) - 6), Math.min(P.len, (rd.s || 0) + 26));
      rd.s = Math.max(rd.s || 0, sNew);
      if (rd.laid || rd.heed || onLine) { RG.pathAt(P, rd.s, _ab); rd._off = Math.hypot(_ab.x - car.pos.x, _ab.z - car.pos.z) - Math.abs(rd.passLat || 0); }
      const rem = P.len - rd.s;
      // (in peace he looks less far down his line and takes a bend as the traffic does: at ten metres he cut every
      // left turn over the oncoming lane, and every right one over the car parked at the corner)
      const calm = rd.heed && car.ai && !car.reckless && rd.route.kind === "road";
      if (calm && !rd.route.calm) { rd.route.calm = true; rd.route.capC = P.caps(rd.topV, 3.4, 3.6, 1); }
      // Pull out before reaching the bumper, then look farther down the lane at speed.
      const sprint = rd.mode === "street" && car._streetCourse;
      const lookDist = sprint ? Math.max(3.3, (sprint.green ? 0.34 : 0.52) * Math.abs(car.v || 0)) :
        calm ? Math.max(3.6, Math.min(12, 3 + Math.abs(car.v || 0) * 0.45)) : Math.max(5.0, Math.min(rd.capTop ? 46 : 16.0, 5.0 + Math.abs(car.v || 0) * 0.65));
      const q = RG.pathAt(P, Math.min(P.len, rd.s + lookDist));
      // Apply smooth lane-pass offset (driver's LEFT = (+cos h, -sin h))
      const pLat = rd.passLat || 0; rd._lineX = q.x; rd._lineZ = q.z;
      aimX = q.x + Math.cos(q.h) * pLat;
      aimZ = q.z - Math.sin(q.h) * pLat;
      const rCap = RG.capAt(P, Math.min(P.len, rd.s + 2.0), rd.route.capC);
      wantV = Math.min(maxSpd, rCap);
      if (rd.stopDist > 0) {
        const dStop = Math.max(0, rem - rd.stopDist * 0.4);
        wantV = Math.min(wantV, Math.sqrt(2 * 4.5 * dStop));
      } else if (rd.mode === "pursuit" && !targetCar && distToGoal < 11.5) {
        wantV = 0;
        holdingStandoff = true;
      } else if (rem < 2.5 && rd.mode !== "rejoin") {
        // Reached end of road route (e.g., kerb outside building or end of drive-by pass)
        rd.arrived = true;
        wantV = Math.min(wantV, rd.mode === "driveby" ? 5.0 : 0);
      }
    } else {
      // Headless / no roadGraph fallback
      if (rd.stopDist > 0 && distToGoal < rd.stopDist + 8) {
        wantV = Math.min(maxSpd, Math.max(0, (distToGoal - rd.stopDist * 0.5) * 0.9));
      }
    }

    if (rd.mode === "street" && car._streetCourse) wantV = Math.min(wantV, CBZ.streetCourse.speed(car._streetCourse, dt));
    if (car._streetHandover) wantV = 0;
    if (rd.slowForFire && !holdingStandoff) wantV = Math.min(wantV, onRoad ? 9.5 : 6.5);

    // ---- Traffic car awareness & clean lane-passing around stopped cars ----
    let waitingTraffic = false;
    if (rd._past) {          // (he stays out until he is by all of it)
      const G = rd._past, a = (G.r.vertical ? car.pos.z : car.pos.x) * G.d;
      if (curSeg !== G.r || a > G.a || (G.t += dt) > 16) { rd._past = null; rd.passT = 0; } else rd.passT = 0.3;
    }
    const inPeace = !!(rd.heed && car.ai && !car.reckless && rd.route && rd.route.kind === "road" && rd.route.P && RG);
    const blk = holdingStandoff ? null : inPeace && !rd._about ? lineAhead(car, rd, RG) : carAhead(car);
    if (rd.capTop) {          // a chase threads the traffic (roadsense.js aside, below) and brakes only for what is still in its line
      if (blk && blk.car && blk.car !== targetCar) { const safe = Math.max(0, blk.v) + Math.sqrt(2 * 7 * Math.max(0, blk.gap - 2)); if (safe < wantV) { wantV = safe; waitingTraffic = blk.v > 1.5; } }
    } else if (blk && blk.car && blk.gap < 15) {
      const isTgtCar = targetCar && blk.car === targetCar;
      if (isTgtCar) {
        if (blk.gap < 4.5 && !rd.ram) wantV = Math.min(wantV, Math.max(0, blk.v * 0.85));
      } else {
        const stopped = blk.v < 1.5, CR = CBZ.road;
        if (inPeace && onRoad && CR && CR.free) {
          // in peace he goes round what will not move, when the other lane is free, and not round a queue
          // (he passed whoever stood at the red light, on the wrong side, into those who came)
          rd._queueT = stopped ? (rd._queueT || 0) + dt : 0;
          if (stopped && !rd._past && blk.gap < 12 && (CR.stands(blk.car) || (rd._queueT > 14 && !rd._bar))) {
            const O = CR.obstacle(car, blk, null);
            if (CR.free(car, O, car.lane + (curSeg.vertical ? 3.2 : -3.2) * car.dirSign)) rd._past = { r: curSeg, d: car.dirSign, a: CR.farSide(car, O) + (+vehicleDims(car).length || 4.6) * 0.5 + 0.8, t: 0 };
          }
          if (stopped && !rd._past) waitingTraffic = true;
        } else if (stopped && onRoad && blk.gap < 12 && (rd.passT || 0) <= 0) {
          // Check if pulling one lane LEFT is clear of obstacles
          const h0 = car.heading || 0;
          const px = car.pos.x + Math.cos(h0) * 3.2 + Math.sin(h0) * 5.0;
          const pz = car.pos.z - Math.sin(h0) * 3.2 + Math.cos(h0) * 5.0;
          if (!vehicleBlockedAt(px, pz, 1.35, car)) rd.passT = 2.8;
        }
        // (in a yard or on open ground nobody queues behind a parked car: the feelers below find the way round it, or back up.
        // It braked for one eight metres off and stood there for good)
        if (stopped && !onRoad && CR && CR.stands && CR.stands(blk.car)) wantV = Math.min(wantV, 4);
        else if ((rd.passT || 0) > 0 && ((rd.passLat || 0) > 1.4 || blk.gap > 2.2)) {
          // Pulling out / passing stopped traffic smoothly (keep creep speed so Ackermann steering turns!)
          wantV = Math.min(wantV, (rd.passLat || 0) > 1.4 ? 8.0 : 4.8);
        } else {
          const safeV = Math.max(0, blk.v + (blk.gap - 3.2) * 0.95);
          if (safeV < wantV) { wantV = safeV; if (!stopped) waitingTraffic = true; }
        }
      }
    }
    /* ---- PEOPLE. A car on a laid route (a marshal's, the one you sent for, a van with
       boxes) looks out for them as every car does (city/roadsense.js, the one rule): it finds
       its way past them, it swerves before it brakes, and it stops when there is none.
       Not for the one it is after, and not when it was told to ram. */
    let past = null;
    // Keep the open line while braking past a stopped car. Cutting back
    // as soon as its bumper trips carAhead would sideswipe it.
    if (!holdingStandoff && (wantV > 0.4 || (rd.mode === "street" && rd.passLat)) && CBZ.road) {
      const hot = !!car.reckless || rd.mode === "pursuit"; past = CBZ.road.aside(car, rd._lineX != null ? rd._lineX : aimX, rd._lineZ != null ? rd._lineZ : aimZ, dt, hot, !!rd.capTop);
      const W = CBZ.road.way(car); if (W && W.cap < wantV) { wantV = W.cap; waitingTraffic = true; }
      if (car._thread && car._thread.slow < wantV) wantV = car._thread.slow;
      if (!((rd.revT || 0) > 0) && CBZ.road.backs(car, dt)) { rd.revT = 1.35; rd.revSign = past < (rd.passLat || 0) - 0.2 || past < 0 ? 1 : -1; }
    } else car._thread = null;
    if (inPeace && !rd._joined) {
      if (Math.abs(car.v || 0) > 3 || (rd._joinT = (rd._joinT || 0) + dt) > 12 || !pullsOut(car, rd, RG) || !comesBy(car)) rd._joined = true;
      else { wantV = 0; waitingTraffic = true; }
    }
    if (inPeace && !rd._about && !((rd.revT || 0) > 0)) {
      const w = routeBar(car, rd, RG, A, now); if (w < wantV) { wantV = w; waitingTraffic = true; }
    }
    if ((rd.passT || 0) > 0) rd.passT = Math.max(0, rd.passT - dt);
    const passWant = past != null ? past : (rd.passT || 0) > 0 ? 3.2 : 0;
    rd.passLat = (rd.passLat || 0) + Math.max(-2.6 * dt, Math.min(2.6 * dt, passWant - (rd.passLat || 0)));

    // ---- Obstacle feelers + reverse-and-3-point-turn + Ackermann steering ----
    const rawH = Math.atan2(aimX - car.pos.x, aimZ - car.pos.z);
    const dh = wrapRad(rawH - (car.heading || 0));
    // (a street no strange traffic goes down, `noTraffic`, is not open: he who was sent along it is on his road all the same)
    const onRoadTrack = !!((onRoad || ((rd.laid || onLine) && rd._off < 3.4)) && !directPursuit && rd.route && rd.route.kind === "road");
    const drawn = onRoadTrack && !onRoad;          // (a line drawn by hand may cut a corner close by a house: he goes round that)
    const probeLen = Math.max(5.5, Math.min(12.5, 5.5 + Math.abs(car.v || 0) * 0.6));
    const feel = feelObstacles(car, probeLen, targetCar, (rd.revT || 0) > 0 || !!rd._about, onRoadTrack && !rd._about && !drawn, dh);
    const about = (onRoadTrack || rd._about || rd.laid) && !holdingStandoff && !rejoinAlignAim && rd.mode === "goto" && rd.route && rd.route.P && RG && !((rd.revT || 0) > 0)
      ? turnAbout(car, rd, RG, feel, dh, waitingTraffic ? wantV : 3, now, dt) : null;

    // Stuck detector -> real reverse + 3-point turn (never grind walls!)
    if ((rd.revT || 0) <= 0) {
      const moved = rd._lastX != null ? Math.hypot(car.pos.x - rd._lastX, car.pos.z - rd._lastZ) : 99;
      const spdNow = dt > 0.001 ? moved / dt : 99;
      const boxed = !about && !holdingStandoff && wantV > 1.2 && !waitingTraffic &&
        (spdNow < 0.55 || (!onRoadTrack && feel.c < 2.6 && Math.abs(dh) > 0.72));
      if (boxed) rd.stuckT = (rd.stuckT || 0) + dt;
      else rd.stuckT = Math.max(0, (rd.stuckT || 0) - dt * 2.0);
      if (!about && (rd.stuckT > 0.60 || (feel.c < 2.2 && Math.abs(dh) > 0.85 && rd.stuckT > 0.22))) {
        const cl = feel.l1 + feel.l2 * 0.8, cr = feel.r1 + feel.r2 * 0.8;
        rd.revT = 1.35;
        rd.stuckT = 0;
        // Swing nose toward clearer side / desired heading while backing away
        // (he who has a line drawn swings his nose to it: by the feelers it went back to where it had come from)
        rd.revSign = rd.laid && Math.abs(dh) > 0.35 ? (dh > 0 ? 1 : -1) : Math.abs(cl - cr) > 0.8 ? (cl > cr ? 1 : -1) : (dh >= 0 ? 1 : -1);
      }
    }
    rd._lastX = car.pos.x; rd._lastZ = car.pos.z;

    const L = Math.max(2.2, (+vd.wheelbase) || (bk === "van" ? 3.2 : 2.7));
    const steerLock = bk === "van" ? 0.50 : 0.56;
    let cmdV = wantV;
    let steerErr = dh;

    if ((rd.revT || 0) > 0) {
      rd.revT -= dt;
      if (feel.back < 2.0 || rd.revT <= 0) {
        rd.revT = 0;
        rd.stuckT = 0;
        if (!onRoadTrack) rd.dirty = true;
        cmdV = 0;
      } else {
        cmdV = -3.8;
        steerErr = (rd.revSign || 1) * 1.1;
      }
    } else if (about) {
      cmdV = about.v; steerErr = about.sg * 1.1;
    } else if (!holdingStandoff) {
      if (onRoadTrack && !(drawn && feel.c < Math.min(probeLen, 7.5))) {
        // ON A ROAD ALONG A ROADGRAPH LANE: trust the lane polyline!
        // Only brake if an unexpected solid barrier sits directly in our lane
        // (never swerve 66 deg off the asphalt onto the sidewalk/into a building).
        if (feel.c < Math.min(probeLen, 7.5)) {
          cmdV = Math.min(cmdV, Math.max(0, (feel.c - 2.2) * 1.25));
        }
      } else {
        // OFF-ROAD / DIRECT PURSUIT / TERRAIN A*: use 7-angle clearance scoring
        // so the van smoothly threads open ground around buildings/trees/kiosks.
        if (feel.c < probeLen) {
          cmdV = Math.min(cmdV, Math.max(0, (feel.c - 2.2) * 1.35));
          steerErr = feel.bestAng;
        } else {
          if (feel.l1 < 3.4 && feel.r1 > feel.l1 + 0.6) steerErr -= (3.4 - feel.l1) * 0.18;
          else if (feel.r1 < 3.4 && feel.l1 > feel.r1 + 0.6) steerErr += (3.4 - feel.r1) * 0.18;
        }
      }
      // Realistic cornering speed cap: vans & cars slow into sharp bends
      const absErr = Math.abs(steerErr);
      if (absErr > 0.18) {
        const cornerCap = rd.ram ? Math.max(9, 27 / (1 + absErr * 1.3)) : Math.max(3.2, (onRoad || onRoadTrack ? 12.0 : 7.8) / (1 + absErr * 2.1));
        cmdV = Math.min(cmdV, cornerCap);
      }
    }

    // Smooth longitudinal acceleration / braking
    const curV = car.v || 0;
    const dv = cmdV - curV;
    const rate = (cmdV >= 0 && curV >= 0) ? (dv > 0 ? (rd.pull != null ? rd.pull : 11.0) : (rd.brakeA || 20.0)) : 18.0;
    car.v = curV + Math.max(-rate * dt, Math.min(rate * dt, dv));
    if (holdingStandoff && Math.abs(car.v) < 0.2) car.v = 0;

    // True Ackermann speed-coupled yaw rate (ZERO spinning in place!)
    const maxYaw = Math.min(2.1, (Math.abs(car.v) / L) * Math.tan(steerLock), rd.latA ? (rd.latA + 1.5) / Math.max(3, Math.abs(car.v)) : 9);          // (tyres: nobody turns on the spot at a hundred)
    if (maxYaw > 0.001) {
      const stepH = Math.max(-maxYaw * dt, Math.min(maxYaw * dt, steerErr));
      car.heading = wrapRad((car.heading || 0) + stepH);
    }

    // ---- Integrate, collide, enforce water/keep-out, animate wheels & body ----
    const ox = car.pos.x, oz = car.pos.z;
    car.vx = Math.sin(car.heading) * car.v;
    car.vz = Math.cos(car.heading) * car.v;
    car.pos.x += car.vx * dt;
    car.pos.z += car.vz * dt;

    const pushed = collideVehicle(car);
    if (pushed > 0.02) {
      const slide = bump(car, dt, 0.08, 0.35, 0.14);
      if (slide) {
        const hx = Math.sin(car.heading), hz = Math.cos(car.heading);
        car.v = slide.vx * hx + slide.vz * hz;
        const dw = Math.max(-0.10, Math.min(0.10, slide.w * 0.35));
        car.heading = wrapRad(car.heading + dw);
        car.vx = hx * car.v; car.vz = hz * car.v;
      }
      if ((rd.revT || 0) <= 0) {
        rd.stuckT = (rd.stuckT || 0) + dt * 1.4;
      } else {
        // Only abort reverse if we backed INTO something behind us (wall normal
        // pointing forward along heading), never because the front corner grazed
        // the wall we are backing away from!
        const wh = car._wallHit;
        if (wh && wh.count && (wh.nx * Math.sin(car.heading) + wh.nz * Math.cos(car.heading)) > 0.35) {
          rd.revT = 0;
        }
      }
    }
    if (A && A.clampToCity) A.clampToCity(car.pos, wallRadius(car));

    // Hard safety net: never drive onto open water or into a closed keep-out
    if (overWater(car.pos.x, car.pos.z) || (CBZ.roadPointOpen && !CBZ.roadPointOpen(car.pos.x, car.pos.z, routeClass(car)))) {
      car.pos.x = ox; car.pos.z = oz;
      car.v = 0; car.vx = 0; car.vz = 0;
      if ((rd.revT || 0) <= 0) {
        rd.revT = 1.1;
        rd.revSign = rd.revSign ? -rd.revSign : 1;
        rd.dirty = true;
      }
    }

    seatCar(car, dt);
    if (CBZ.camera && CBZ.camera.position) {
      const cdx = car.pos.x - CBZ.camera.position.x, cdz = car.pos.z - CBZ.camera.position.z;
      moverVis(car, cdx * cdx + cdz * cdz);
    }
    rollWheels(car, dt);
    if (car.v > 6) runOver(car, car.v);
    setBrake(car, carShown(car) && (cmdV < curV - 0.6 || (Math.abs(car.v) < 0.35 && Math.abs(cmdV) < 0.5)));
    return true;
  }

  // how far a car would drive to (gx, gz): the route planCarRoute would give
  // it, nothing changed on the car (null when there is no road route)
  CBZ.cityRouteLength = function (car, gx, gz) {
    if (!car || !car.pos) return null;
    const rd = { mode: "goto", goalX: gx, goalZ: gz, topV: 13, s: 0 };
    try { if (!planCarRoute(car, rd, (CBZ.city && CBZ.city.arena) || null)) return null; } catch (e) { return null; }
    return rd.route && rd.route.P ? Math.max(0, rd.route.P.len - (rd.s || 0)) : null;
  };
  CBZ.cityRouteDrive = function (car, opts) {
    if (!car) return null;
    opts = opts || {};
    const prev = car._routeDrive;
    const rd = Object.assign({
      mode: "goto", goalX: car.pos ? car.pos.x : 0, goalZ: car.pos ? car.pos.z : 0,
      target: null, topV: Math.max(12, car.baseV || 14), offRoadTopV: 8.5,
      allowOffRoad: true, stopDist: 0, passThrough: false, slowForFire: false,
      route: null, s: 0, dirty: true, passLat: 0, passT: 0, revT: 0, stuckT: 0, arrived: false,
    }, opts);
    if (prev && prev.mode === rd.mode && prev.route && !opts.dirty &&
        Math.hypot((prev.goalX || 0) - rd.goalX, (prev.goalZ || 0) - rd.goalZ) < 8) {
      rd.route = prev.route; rd.s = prev.s; rd.dirty = false;
      rd.passLat = prev.passLat || 0; rd.passT = prev.passT || 0;
      rd.revT = prev.revT || 0; rd.revSign = prev.revSign; rd.stuckT = prev.stuckT || 0; rd.laid = prev.laid; rd._about = prev._about;
    }
    // in peace: on nobody's heels, and no faster than the traffic
    rd.heed = opts.heed != null ? opts.heed : rd.mode === "goto" && !rd.target && !rd.passThrough && !rd.ram && rd.topV <= 13;
    if (opts.route && opts.route.kind === "road") rd.laid = true;          // (somebody drew him his line)
    car._routeDrive = rd;
    return rd;
  };
  CBZ.cityClearRouteDrive = function (car, rejoinRoad) {
    if (!car) return;
    car._rrDrive = null;
    if (rejoinRoad) {
      if (snapCarToRoad(car)) { car._routeDrive = null; return; }
      car._routeDrive = {
        mode: "rejoin", goalX: car.pos ? car.pos.x : 0, goalZ: car.pos ? car.pos.z : 0,
        topV: Math.max(10, car.baseV || 11), offRoadTopV: 8.0, allowOffRoad: true, dirty: true,
      };
      return;
    }
    car._routeDrive = null;
  };
  CBZ.cityStepRouteDrive = stepRouteDrive;
  // still on his way although he is at the place, or hardly moves: he is turning about in the street, or his line
  // takes him past it to come back the right way round (whoever parks him by distance alone parks him across it)
  CBZ.cityRouteTurning = function (car) {
    const rd = car && car._routeDrive, P = rd && rd.route && rd.route.P;
    return !!(P && (rd._about || (P.len - (rd.s || 0) > 3 && Math.abs(wrapRad(P.h[P.n - 1] - (car.heading || 0))) > 1.5)));
  };

  function advanceRoadRage(car, dt, arena) {
    const target = car.roadRageTarget;
    if (!target || target.dead || car.roadRageT <= 0) {
      car.roadRageTarget = null; car.roadRageT = 0; car._rrDrive = null;
      if (car._routeDrive && car._routeDrive._fromRoadRage) {
        CBZ.cityClearRouteDrive(car, true);
        if (car._routeDrive) return stepRouteDrive(car, dt, arena);
      } else if (!car._routeDrive && !snapCarToRoad(car)) {
        CBZ.cityClearRouteDrive(car, true);
        if (car._routeDrive) return stepRouteDrive(car, dt, arena);
      }
      return false;
    }
    car.roadRageT -= dt;
    // Drive through the ONE road-first + smart off-road route driver so
    // road-rage cars & gang pursuit vans follow real streets to the target,
    // can peel off-road onto open ground cleanly, and never grind walls or spin.
    if (!car._routeDrive || car._routeDrive.target !== target || car._routeDrive.mode !== "pursuit") {
      const rd = CBZ.cityRouteDrive(car, {
        mode: "pursuit", target: target,
        goalX: target.pos.x, goalZ: target.pos.z,
        topV: Math.max(13, car.baseV || 14), offRoadTopV: 8.5,
        allowOffRoad: true, slowForFire: !!car._drivebyInRange,
      });
      if (rd) rd._fromRoadRage = true;
    } else {
      car._routeDrive.slowForFire = !!car._drivebyInRange;
    }
    return stepRouteDrive(car, dt, arena);
  }

  // ---- ambient traffic AI (order 37) ----
  // FAR-CAR LOD: full traffic AI is costly per car — world-collision raycasts
  // against ~1000 colliders AND a scan of every ped to brake for. A car BEYOND
  // the render-visibility cull (the player literally can't see it) doesn't need
  // that every frame, so we step it on a 1-in-3 stride with accumulated dt;
  // its straight-line motion stays continuous and it snaps back to full-rate
  // simulation the instant it matters (turning, wrecked, wanted, fleeing, or
  // back on screen). This is the single biggest CPU saving in the traffic loop.
  let _vframe = 0, _vslice = 0;
  const _vRemotes = [];
  const FARCAR_D2 = CBZ.deviceClass === "phone" ? (55 * 55) : (95 * 95);
  /* ONLY THE TRAFFIC AROUND YOU IS WHOLE MESHES. A moving car past
     carInstances.MOVE_R (45 m from the EYE, in 3D: from a helicopter the
     street below is not 0 m away) is drawn by city/carinstances.js's shared
     instanced pools, wheels, springs, brake lamps and seat blobs included,
     out to the fog ring, where it is hidden. A car the pools cannot take
     (warming, a promoted rig at the wheel, an emergency unit) draws itself
     out to 150 m, as before. `d2` is the ground distance the callers have;
     the height is added here. */
  /* BETWEEN TWO STEPS A FAR CAR ROLLS ON, by the way it took in the last one and what its speed was doing:
     a place and a heading, nothing asked and nothing decided. rollFrom notes where it stands before a step,
     rollOn carries it, takeBack undoes that before the next step (what pushed it meanwhile stays pushed).
     Keep this buffer separate from _roll, the chassis angle. Feeding an object to the wheel
     controller on takeover made the entire car's rotation matrix non-finite. */
  function rollFrom(c, T) {
    const q = c._trafficStep || (c._trafficStep = { on: false, seen: false, t: 0, T: 0, x: 0, y: 0, z: 0, h: 0, v: 0, ux: 0, uy: 0, uz: 0, sp: 0, a: 0, w: 0, dx: 0, dy: 0, dz: 0, dh: 0, px: 0, pz: 0 });
    q.T = T; q.x = c.pos.x; q.y = c.pos.y; q.z = c.pos.z; q.h = c.heading; q.v = c.v || 0; q.t = 0; q.seen = false;
  }
  function rollOn(c, dt) {
    const q = c._trafficStep; if (!q || !(q.T > 0) || !c.group || !carShown(c) || (c._proxyRec && c._proxyRec.inView === false)) return false;
    if (!q.seen) {                                    // the first frame after a step: what did it do?
      q.seen = true; const x = c.pos.x - q.x, z = c.pos.z - q.z, l = Math.hypot(x, z), v = Math.abs(c.v || 0);
      if (l < 0.02 || v < 0.15 || l > 60 * q.T + 1) q.sp = 0;
      else { q.ux = x / l; q.uz = z / l; q.uy = (c.pos.y - q.y) / l; q.sp = v; q.a = Math.max(-9, Math.min(6, (v - Math.abs(q.v)) / q.T)); if (q.a < -0.3) q.a *= 1.5; /* (whoever brakes brakes harder at the end: a hand short, never past where he stops) */ let h = c.heading - q.h; h = Math.atan2(Math.sin(h), Math.cos(h)); q.w = Math.abs(h) < 0.6 ? h / q.T : 0; }
    }
    if (!(q.sp > 0)) return false;
    q.t += dt; const u = Math.min(q.t, 0.4), stop = q.a < 0 ? Math.min(u, -q.sp / q.a) : u, s = q.sp * stop + 0.5 * q.a * stop * stop;
    q.dx = q.ux * s; q.dy = q.uy * s; q.dz = q.uz * s; q.dh = q.w * u; q.on = true;
    c.pos.x += q.dx; c.pos.y += q.dy; c.pos.z += q.dz; c.heading += q.dh; c.group.rotation.y = c.heading; q.px = c.pos.x; q.pz = c.pos.z; return true;
  }
  function takeBack(c) { const q = c._trafficStep; q.on = false; if (Math.abs(c.pos.x - q.px) > 1.5 || Math.abs(c.pos.z - q.pz) > 1.5) return;          // (somebody has put it elsewhere)
    c.pos.x -= q.dx; c.pos.y -= q.dy; c.pos.z -= q.dz; c.heading -= q.dh; }
  /* A PHONE DRAWS A CAR'S BODY WHILE THE CAR IS THIRTY POINTS LONG. Its simplified body is still ten thousand triangles, and it
     was drawn so out to the fog: 100,000 triangles and eighty draws of far traffic in one street (looks/r94). Past that its form
     is drawn (carinstances.js carForms: the same body to five centimetres, a third of a point there, in the same materials),
     50 m with the phone held sideways, up to 150 m upright or through a scope. Who has none: a car put on the street with a body
     of its own keeps it until it is eight points long, then he and whoever is not in the file go over to the two hundred
     triangles of src/frontier/far_forms.js. Whoever has a light bar on his roof keeps his body as before. */
  // Start the parked-car transition before its sleep radius even when a
  // tall phone viewport would keep the road model visible beyond it.
  let _parkFadeD2 = 0, _parkFadeFrame = -1;
  function parkedFadeD2() {
    if (_parkFadeFrame !== _vframe) {
      _parkFadeFrame = _vframe;
      const d = Math.max(60, Math.sqrt(CBZ.carSleepD2()) - 14);
      _parkFadeD2 = d * d;
    }
    return _parkFadeD2;
  }
  CBZ.carParkFadeD2 = parkedFadeD2;
  let _bodyD2 = 1e9, _bodyF = -1, _bodyPx = 1;
  // how far his own body is drawn
  function bodyReach(c) {
    const FF = CBZ.farForms, desktop = CBZ.deviceClass !== "phone" && !c._rush;
    if (!FF || !FF.can || desktop && c.ai || !FF.can(c)) return 1e12;
    const parked = sleepable(c);
    if (desktop && !parked) return 1e12;
    const CF = CBZ.carForms;
    if (_bodyF !== _vframe) {
      _bodyF = _vframe; const cam = CBZ.camera, ph = _bodyPx = (window.innerHeight || 800) * ((cam && cam.zoom) || 1) / (2 * Math.tan(((cam && cam.fov) || 60) * Math.PI / 360));
      const d = CF && CF.on() ? Math.max(50, Math.min(150, 4.6 * ph / 30)) : Math.max(60, Math.min(150, 4.6 * ph / 24)); _bodyD2 = d * d;
    }
    if (FF.own(c)) { const d = ownReach(c); return d * d; }
    return desktop ? parkedFadeD2() : parked ? Math.min(_bodyD2, parkedFadeD2()) : _bodyD2;
  }
  function ownReach(c) { return Math.max(60, Math.min(400, (+vehicleDims(c).length || 4.6) * _bodyPx / 8)); }
  CBZ.carBodyReach = bodyReach;
  function bodyD2(c) {
    const reach = bodyReach(c), FF = CBZ.farForms; if (reach >= 1e12) return reach;
    // (his form is laid over him, or stands ready to take his place, and then he goes: far_forms.js. Till then he stays, a third farther at the most)
    if (FF.full && (c._proxy || c.group && c.group.visible && !c._deferred) && !FF.full(c)) return reach * 1.8;
    return reach;
  }
  CBZ.carBodyD2 = bodyD2;
  CBZ.carBodyBase = function (rush) { return _bodyF === -1 || !rush && CBZ.deviceClass !== "phone" ? 1e12 : _bodyD2; };
  function moverVis(c, d2) {
    const CI = CBZ.carInstances;
    const cam = CBZ.camera && CBZ.camera.position;
    if (cam) { const dy = c.group.position.y - cam.y; d2 += dy * dy; }
    const body = bodyD2(c);
    if (d2 > (c._farBody ? body * 0.85 : body)) { c._farBody = true; if (c._proxy && CI) CI.release(c); c.group.visible = false; return false; }
    c._farBody = false;
    if (c._proxy) {
      if (CI && c._proxyRec && c._proxyRec.mover && d2 < CI.MOVE_OUT2) { CI.release(c); c.group.visible = true; return true; }
      c.group.visible = false; return false;                      // the pools draw it
    }
    // (the pools carry it out to the fog; a car they refuse draws itself, a
    // whole car of meshes, so only out to the 150 m it always had; but one that was drawn stays drawn: his
    // brake lights changed, his pool had to be found again, and beyond 150 m he was gone meanwhile)
    const was = c.group.visible !== false, out = moverD2();
    if (CI && d2 > CI.MOVE_IN2 && d2 < out && CI.acquire(c, true)) return false;
    if (d2 < 150 * 150 || (was && d2 < out)) { c.group.visible = true; return true; }
    c.group.visible = false; return false;
  }
  /* A MOVING CAR IS DRAWN UNTIL THE FOG HAS IT (owner 2026-12-21, iPhone,
     Frontier: cars "spawn in view, which looks dumb"). Moving traffic used
     the PARKED ring below, and on a phone that ring stops at 115 m (the
     Executive Floor 50 OOM, 69892964: it is sized for the hundreds of parked
     cars). Inside a 480 m phone fog a car driving toward you therefore
     appeared out of clear air at 115-150 m, which is exactly a spawn in view.
     Moving traffic is the handful round the player (city/traffic.js keeps a
     bubble of a dozen on a phone), drawn by the shared instanced pools with
     carlod's twins, so its ring is its own: out to the fog's end, capped per
     device. Never nearer than the parked ring or the 150 m it always had.
     city/carinstances.js and city/roadrules.js (where traffic may be born)
     read this one number. ?cfg_TRAFFIC_DRAW_FOG=0 is the old ring. */
  const MOVER_CAP = { phone: 520, tablet: 640, desktop: 760 };
  let _moverD2 = 150 * 150, _moverF = -1;
  function moverD2() {
    if (_moverF === _vframe) return _moverD2;
    _moverF = _vframe;
    const park = Math.sqrt(CBZ.carSleepD2());
    let f = Math.max(150, park);
    if (CBZ.CONFIG.TRAFFIC_DRAW_FOG !== false) {
      const far = CBZ.sight ? CBZ.sight().far : (+CBZ.cityFogFar || 150);
      f = Math.max(f, Math.min(MOVER_CAP[CBZ.deviceClass] || MOVER_CAP.desktop, far + 30));
    }
    _moverD2 = f * f;
    return _moverD2;
  }
  CBZ.carMoverD2 = moverD2;
  /* PARKED CARS SLEEP. ~500 cars live in cityCars and most are parked; both
     per-frame passes (37 AI, 38 damage/occupants) walked every one of them at
     every tier (measured 40-75 ms/frame at 4x CPU throttle on the iPad
     profile). A settled, undamaged, unoccupied parked car past SLEEP_D is put
     in `sleepers`, hidden (the same 150 m cull the moving traffic uses) and
     skipped by both passes. Waking is a round-robin slice of the sleep list
     per frame (never a scan of all 500) plus wakeCar() at every door into a
     car's state: damage, fire, tyres, entry, carjack, hold, scrap. */
  /* THE SLEEP RING IS THE FOG, NOT 150 m. A parked car used to vanish past
     150 m and reappear there: inside a 380 m (phone) or 760 m fog that is a
     car popping into view (owner: "anything that generates within view is
     slop"). Between 35 m and the fog a settled parked car is drawn by
     city/carinstances.js's shared instanced pools (far tier: carlod.js's
     sub-pixel twins), which costs no per-car work, so it can go all the way
     out; it only sleeps (hidden) where the fog has already made it
     invisible. CBZ.carSleepD2 is the one number both files read. */
  // (the fog THIS EYE has, core/sight.js: from the air it is kilometres,
  // and the ground fog left every parked car below a helicopter vanishing)
  // Cap car sleep radius to 520 m on desktop: a 4.5 m car past 520 m is <5 px,
  // and airborne fog stretches to 11 km which previously woke 266 continent-wide
  // cars (3,500+ raw draw calls & 2.5M tris) from 1,750 m altitude.
  CBZ.carSleepD2 = function () {
    const f0 = Math.max(150, (CBZ.sight ? CBZ.sight().far : (+CBZ.cityFogFar || 150)) + 30);
    // (past it, in Frontier, a parked car is drawn in its far form: src/frontier/far_forms.js)
    const f = CBZ.deviceClass === "phone" ? Math.min(115, f0) : Math.min(300, f0);
    return f * f;
  };
  let SLEEP_D2 = 150 * 150, WAKE_D2 = 140 * 140;
  const WAKE_SLICE = 24;
  /* A SHIP IS NOT A CAR. The rings below are a car's: a body at sixty metres, asleep past a hundred and fifteen. A yacht of a
     hundred and fifty metres is over him at sixty. A hull longer than twenty has three times its length, whatever else stands
     (there are few), and sleeps forty metres past that; its far form carries it from there to the haze (city/far_boats.js). */
  function hullRing(c) { const l = CBZ.farBoats ? CBZ.farBoats.loa(c) : 0; return l > 20 ? l * 3 : 0; }
  /* AND WHAT HAS NO FAR FORM AT ALL (an airfield's tugs and baggage trains, the farm's old lorry: put on the street with a body
     of its own, no catalogue car, no shape in src/frontier/far_forms.js) is drawn as itself to the end of the air: it went out
     like a lamp at a hundred and fifteen metres. There are a dozen of them in a world. */
  function plainRing(c) {
    const FF = CBZ.farForms; if (!FF || !FF.own || !FF.own(c) || c._indoorCar || (CBZ.farBoats && CBZ.farBoats.loa(c) > 0)) return 0;
    if (FF.knows(c)) return ownReach(c) + 24;      // (a lorry in its yard: itself until it is eight points long, then its far form)
    const f = (CBZ.sight ? CBZ.sight().far : (+CBZ.cityFogFar || 150)) + 30; return Math.min(1600, f);
  }
  function sleepAt2(c) { const h = hullRing(c), r = h ? h + 40 : plainRing(c); return r ? Math.max(SLEEP_D2, r * r) : SLEEP_D2; }
  function wakeAt2(c) { const h = hullRing(c), r = h || plainRing(c) - 10; return r > 0 ? Math.max(WAKE_D2, r * r) : WAKE_D2; }
  function sleepRing() { SLEEP_D2 = CBZ.carSleepD2(); const w = Math.sqrt(SLEEP_D2) - 10; WAKE_D2 = w * w; }
  const sleepers = [];
  let _wakeCursor = 0;
  /* THREE STATES, ONE DOOR. A parked car is AWAKE (draws itself), PROXIED
     (city/carinstances.js draws it inside a shared instanced pool, 35-150 m)
     or ASLEEP (hidden, past 150 m). Proxied and asleep both skip the two
     per-car passes; wakeCar() is the one exit from either, so every wake
     hook below (damage, fire, tyres, entry, carjack, hold, scrap, doors)
     brings a proxied car back as its real self too. */
  function sleepCar(c) {
    if (c._sleep) return;
    if (c._proxy && CBZ.carInstances) CBZ.carInstances.release(c);
    c._sleep = true;
    if (c.group) c.group.visible = false;
    sleepers.push(c);
    if (shedable(c)) shedCar(c);
  }
  function wakeCar(c) {
    if (!c) return;
    if (c._proxy && CBZ.carInstances) CBZ.carInstances.release(c);
    if (c._deferred && !c._clearing) materializeCar(c);
    if (c._sleep && c._shed && !c._clearing) materializeCar(c);
    leaveSleep(c);
  }
  // A moving car can have lost its body to distance culling without ever
  // sleeping. Once it stops at the door moverVis no longer runs to restore it.
  function showBoardingCar(c) {
    if (!c || c.dead || c._clearing || !c.group) return;
    if (c._proxy || c._deferred || c._sleep) wakeCar(c);
    if (c._proxy || c._deferred || c._shed) return;
    c._farBody = false; c._parkFarHold = false;
    c.group.visible = true;
    if (CBZ._matrixOwnStamp != null && c.group._cbzMatrixOwnedFrame === CBZ._matrixOwnStamp) c.group._cbzMatrixOwnedFrame = -1;
    if (c._lodTrack?.on) CBZ.carLodRestore?.(c);
  }
  function leaveSleep(c) {
    if (!c._sleep) return;
    c._sleep = false;
    if (c.group) c.group.visible = !c._deferred;
    const i = sleepers.indexOf(c);
    if (i >= 0) { sleepers[i] = sleepers[sleepers.length - 1]; sleepers.pop(); }
  }
  // A dispatch changes who drives this car, not where it is. Off-screen
  // vehicles keep their real position, damage and route. Follow the moving
  // record with the traffic streamer rather than waiting on the yard cell.
  CBZ.cityDispatchCar = function (c) {
    // (one whose look is not made yet gets its body when it is, unless it stands beside you: a cruiser's first was a tenth of a second)
    const near = c?._deferred && !lookReady(c.model, true) ? 40 : 320, far = p => !p || (c.pos.x-p.x)**2 + (c.pos.z-p.z)**2 > near*near;
    if (!c?._deferred || !far(CBZ.player?.pos) || !far(CBZ.camera?.position)) return wakeCar(c);
    if (c._proxy && CBZ.carInstances) CBZ.carInstances.release(c);
    leaveSleep(c);
    CBZ.carNeedsBody(c);
  };
  CBZ.cityWakeCar = wakeCar;
  CBZ.citySleepCar = sleepCar;

  /* ---- A PARKED CAR PAST THE FOG SHEDS ITS BODY (phone) -----------------
     A sleeping parked car (above: past the fog, hidden) kept its whole body:
     its nodes, its own paint material, and through them its look's
     geometry, so every car the streamer ever built stayed built (measured:
     11 MB of geometry only sleepers used at the downtown spawn, and it grows
     with every street you drive down). On a phone an untouched sleeper goes
     back to the state it was placed in (_deferred: the record, an empty
     group) and keeps what it needs to come back the same: its paint
     (userData.paintHex) and its dressing (c._dress, every cityWhenCarBuilt /
     cityAddParkedCar dressing, replayed). wakeCar builds it again, two a
     frame (wakeSlice), past the fog. A car anything happened to (damaged,
     holed, owned, stolen, left by the player, a wreck, an emergency or
     cargo unit, modded, something hung on it) keeps its body. One that is only
     dented is written down (city/crashdeform.js carWreck) and dented again.
     ?cfg_PHONE_CAR_SHED=0 keeps every body. */
  const hurt = (c) => !!(c.crumple || c._flats || c._parts || c._wreckRec || (c.engineHp != null && c.engineHp < 100));
  // why it keeps its body, in a word; "" : it may go
  function keeps(c) {
    if (!CBZ.isMobileDevice && !c._rush || CBZ.CONFIG.PHONE_CAR_SHED === false || (g.mode !== "city" && g.mode !== "archipelago")) return "no phone's city";
    const grp = c.group, u = grp && grp.userData;
    if (!grp || c._deferred || c._shed || !u || !u.carVisual) return "no body";
    if (u.paintHex == null) return "a body of its own";
    if (c.owned || c.stolen || c._playerLeft || c.abandoned || c._wrecked) return "yours";
    if (c._emergency || c._lockupRec || c.mods || c._cargoFleet || c._husk || c._onFire || c._smoking || c._burnByPlayer) return "a special one";
    if (grp.scale.x !== 1 || grp.scale.y !== 1 || grp.scale.z !== 1) return "squashed";
    if (c.occ && (c.occ.rigs || c.occ.jacked)) return "people in it";
    if (!remoteCabin(c)) {
      if (c.npcDriver?._npcAttached || c._gigFare?._npcAttached) return "people in it";
      if (SEATS()?.bodies(c, () => true)) return "people in it";
    }
    const rig = u.carVisual._cbzDoorRig, was = hurt(c), n = grp.children.length;
    if (was && !(CBZ.carWreck && CBZ.carWreck.away && CBZ.carWreck.away(c, true))) return "marks no record keeps";
    if (c._builtN == null || n !== c._builtN) return "something hangs on it";
    if (rig && rig.split && !was) return "doors open";                     // (a dented one's leaves are on for their glass and their dents, and come on again)
    return "";
  }
  const shedable = (c) => keeps(c) === "";
  CBZ.cityCarKeeps = keeps;
  function disposeOwn(root) {
    root.traverse(function (o) {
      const m = o.material;
      // (only the car's own paint, minted for it by recolorBody: everything else on a body is shared)
      if (Array.isArray(m)) { for (let i = 0; i < m.length; i++) if (m[i] && m[i]._bodyPaint && !m[i]._shared && m[i].dispose) m[i].dispose(); }
      else if (m && m._bodyPaint && !m._shared && m.dispose) m.dispose();
    });
  }
  const SHED_KEYS = ["carVisual", "carStyle", "bodyKind", "designStyle", "lookKey", "sourceParts", "drawMeshes"];
  function shedCar(c) {
    const grp = c.group, vis = grp.userData.carVisual;
    if (CBZ.carLodRestore) { try { CBZ.carLodRestore(c); } catch (e) {} }
    const worn = hurt(c) && CBZ.carWreck && CBZ.carWreck.away ? CBZ.carWreck.away(c) : null;
    c._lodTrack = null;
    disposeOwn(grp);
    const rig = vis && vis._cbzDoorRig;
    if (rig && (!rig._lazy || rig._made)) { for (let i = 0; i < rig.doors.length; i++) disposeOwn(rig.doors[i]); if (rig.lid) disposeOwn(rig.lid); }
    while (grp.children.length) grp.remove(grp.children[0]);
    for (let i = 0; i < SHED_KEYS.length; i++) delete grp.userData[SHED_KEYS[i]];
    // (who has got out of it stays out: built again it had a whole new crew, and whose van it was found a
    // stranger at his wheel)
    if (c.occ) { const S = c.occ.seats; c._left = !S.length ? "all" : S.filter(function (q) { return q.gone; }).map(function (q) { return q.slot; }); if (!c._left.length) c._left = null; }
    // (whoever sat in it still does: seen without its body, and when it has one again)
    c._crewAt = c.occ ? { x: c.occ.hx, z: c.occ.hz, hour: c.occ.hour, district: c.occ.district } : null;
    c.seatOcc = null; c.occ = null; c._occDriver = null; c._occPass = null; c._occFrame = null;
    c._tailMeshes = null; c._tailVisual = null; c._brakeOn = false;
    c._deferred = true; c._shed = true; c._wasShed = true;
    // (its numbers stand on the record; only the metal is laid again, among its other dressing)
    if (worn && worn.rec && !c._wreckRec && !c._wreckDress) { c._wreckDress = true; c._wreckPut = worn.rec; CBZ.carWreck.put(c, worn.rec); c._afterBuild = null; }
    else if (worn && (worn.rec || c._wreckRec)) c._wreckRec = c._wreckPut = worn.rec || {};
    grp.visible = false;
    shedStats.shed++;
  }
  const shedStats = { shed: 0, lookDrops: 0, geoFreed: 0, styleDrops: 0 };
  CBZ.cityCarShedAudit = function () {
    let shed = 0, built = 0, deferred = 0;
    for (const c of CBZ.cityCars || []) { if (c._shed) shed++; else if (c._deferred) deferred++; else built++; }
    return Object.assign({ shedNow: shed, built: built, deferred: deferred, looks: _bodyTpl.size, merge: _mergeCache.size, vc: _vcGeoCache.size }, shedStats);
  };
  /* ---- A LOOK NOBODY DRAWS IS LET GO (phone). A finished look (_bodyTpl: a
     whole body template, MBs) with no built car of it for LOOK_GRACE s is
     dropped with the merged geometry only it used (and that geometry's far
     LOD twins); a style's raw template (playercars.js) goes once no kept
     look is of that style. The next car of that look builds it again; the
     looks of the cars about to be built (deferred, inside the keep ring)
     are finished ahead in idle time so that build is a clone. */
  const LOOK_GRACE = 30000, LOOK_SWEEP = 3000;
  const _lookSeen = new Map();
  let _lookT = 0;
  const _prefetch = [];
  let _prefetchOn = false;
  function prefetchStep(dl) {
    _prefetchOn = false;
    if (dl && !dl.didTimeout && dl.timeRemaining() < 8) { schedulePrefetch(); return; }
    while (_prefetch.length) {
      const m = _prefetch.shift();
      if (!m || !CBZ.cityInferCarStyle) continue;
      const key = lookKey(CBZ.cityInferCarStyle(m) || "tesla-3", m);
      if (_bodyTpl.has(key)) continue;
      try { lookOf(m); } catch (e) {}
      break;
    }
    if (_prefetch.length) schedulePrefetch();
  }
  function schedulePrefetch() {
    if (_prefetchOn) return; _prefetchOn = true;
    if (window.requestIdleCallback) window.requestIdleCallback(prefetchStep, { timeout: 2000 }); else setTimeout(prefetchStep, 100);
  }
  function lookSweep(now) {
    if (!CBZ.isMobileDevice || CBZ.CONFIG.PHONE_CAR_LOOK_DROP === false || (g.mode !== "city" && g.mode !== "archipelago")) return;
    if (now - _lookT < LOOK_SWEEP) return;
    _lookT = now;
    const live = new Set();
    const cars = CBZ.cityCars || [];
    const cam = CBZ.camera && CBZ.camera.position;
    const isPhone = CBZ.deviceClass === "phone";
    const grace = isPhone ? 8000 : LOOK_GRACE;
    const pre = isPhone ? 0 : (SLEEP_D2 * 1.6);
    const preMax = isPhone ? 0 : 32;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i], ud = c.group && c.group.userData;
      if (ud && ud.lookKey && ud.carVisual) live.add(ud.lookKey);
      else if (preMax > 0 && c._deferred && c.model && cam && CBZ.cityInferCarStyle && _prefetch.length < preMax) {
        const dx = c.pos.x - cam.x, dz = c.pos.z - cam.z;
        if (dx * dx + dz * dz < pre) {
          const key = lookKey(CBZ.cityInferCarStyle(c.model) || "tesla-3", c.model);
          if (!_bodyTpl.has(key) && _prefetch.indexOf(c.model) < 0) { _prefetch.push(c.model); schedulePrefetch(); }
          live.add(key);
        }
      }
    }
    let dropped = null;
    _bodyTpl.forEach(function (tpl, key) {
      if (live.has(key) || !tpl) { _lookSeen.set(key, now); return; }
      const t = _lookSeen.get(key);
      if (t == null) { _lookSeen.set(key, now); return; }
      if (now - t < grace) return;
      _bodyTpl.delete(key); _lookSeen.delete(key);
      (dropped || (dropped = [])).push(tpl);
      shedStats.lookDrops++;
    });
    /* A RAW STYLE TEMPLATE IS ONLY A MOULD (phone). playercars.js keeps one
       per silhouette (24 at the downtown spawn, ~1 MB each, 8 MB of it no
       finished look shares) and a finished look never reads it again: it is
       only cloned when a NEW look of its style is finished. So a style no
       look has been finished from for 20 s goes, unless a look of it is
       queued to be finished (the prefetch) or the player is driving one; the
       next new look of it builds it again. ?cfg_PHONE_CAR_TEMPLATE_IDLE=0
       keeps them while any look of the style is kept (the old rule). */
    if (CBZ.cityCarTemplateTrim && CBZ.CONFIG.PHONE_CAR_TEMPLATE_IDLE !== false) {
      const keepNow = new Set();
      for (let i = 0; i < _prefetch.length; i++) { const st = CBZ.cityInferCarStyle ? CBZ.cityInferCarStyle(_prefetch[i]) : null; if (st) keepNow.add(st); }
      const P0 = CBZ.player, pv0 = P0 && P0._vehicle && P0._vehicle.group && P0._vehicle.group.userData;
      if (pv0 && pv0.carStyle) keepNow.add(pv0.carStyle);
      shedStats.styleDrops += CBZ.cityCarTemplateTrim(keepNow, 20000);
    }
    if (!dropped) return;
    // the geometry only the dropped looks drew: out of the merge caches, off the GPU (lookFree)
    const mine = freeing ? freeing.mine : new Set();
    const tMine = function (r) { if (r && r.traverse) r.traverse(function (o) { if (o.geometry) mine.add(o.geometry); }); };
    for (let i = 0; i < dropped.length; i++) { tMine(dropped[i]); const r = dropped[i]._cbzDoorRig; if (r) { r.doors.forEach(tMine); tMine(r.lid); } }
    // the raw style templates no kept look needs go first, so their geometry counts as free
    if (CBZ.cityCarTemplateTrim) {
      const keep = new Set();
      _bodyTpl.forEach(function (t, key) { keep.add(key.split("|")[0]); });
      const P = CBZ.player, pv = P && P._vehicle && P._vehicle.group && P._vehicle.group.userData;
      if (pv && pv.carStyle) keep.add(pv.carStyle);
      shedStats.styleDrops += CBZ.cityCarTemplateTrim(keep);
    }
    if (!freeing) freeing = { mine: mine, used: new Set(), stack: [CBZ.scene] };
  }
  /* WHO ELSE DRAWS WHAT A DROPPED LOOK DREW. The whole scene is gone through for that, and in one go it was 130 ms of one
     frame on a Mac whenever a look had not been seen for eight seconds (looks/r111/v61-switch, 7.0 s). A millisecond of it
     a step now; the memory comes back two seconds later. What is built meanwhile of a dropped look has its shapes from the
     same shelf (_mergeCache), so the cars and the moulds are asked once more at the end, before anything goes. */
  let freeing = null;
  function lookFree() {
    const F = freeing, S = F.stack, used = F.used, t0 = performance.now();
    for (let n = 1; S.length; n++) {
      const o = S.pop(), k = o.children; if (o.geometry) used.add(o.geometry);
      for (let i = 0; i < k.length; i++) S.push(k[i]);
      if ((n & 127) === 0 && performance.now() - t0 > 1) return;
    }
    freeing = null; const mine = F.mine; geosInUse(used);
    if (CBZ.carWheelCacheTrim) { try { shedStats.wheelDrops = (shedStats.wheelDrops || 0) + CBZ.carWheelCacheTrim(used); } catch (e) {} }
    [_mergeCache, _vcGeoCache].forEach(function (M) {
      M.forEach(function (geo, key) {
        if (!mine.has(geo) || used.has(geo)) return;
        M.delete(key);
        if (CBZ.carLodForget) { try { CBZ.carLodForget(geo); } catch (e) {} }
        geo.dispose();
        shedStats.geoFreed++;
      });
    });
  }
  if (CBZ.onAlways) CBZ.onAlways(37.9, function () { if (CBZ.isMobileDevice) { if (freeing) lookFree(); lookSweep(performance.now()); } });
  function sleepable(c) {
    return !c._navalMission && !c._marinePolice && !c._pirateBoat && !c._landingBusy && !c.player && !c.dead && !c.ai && !c._heldBy && !c._runaway && !c._raceCar && !(c.wreckT > 0) && !(c._crash && (c._crash.on || c._crash.a)) &&
      !c._onFire && !c._smoking && !c._husk && !(c.occ && c.occ.jacked) && !c.npcDriver && !c._disaster && !c._routeDrive;
  }
  CBZ.cityCarSleepable = sleepable;     // carinstances.js re-checks it on every proxy, every frame

  /* ============================================================
     THE DISASTER DOOR — CBZ.vehicleDisaster. The ONE way a disaster acts on a
     real vehicle. A disaster that physically carries a car off (the tornado's
     flyer, the tsunami's debris field, the flood's floating body, the
     meteor's blast wave, the sinkhole's throat, the hurricane's shove) takes
     it here first, and from then until it lets go the car's group is the
     disaster's: this file stops seating it (order 37 skips it, so no parkSeat
     snaps it back onto the road), it never sleeps or proxies (it is moving,
     it must draw itself), it leaves the car-vs-car solve, and whoever was
     driving it is put out. The car is billed the way the vehicle system bills
     any hit (cityDamageCar: dents, engine, the smoke/fire/cook-off ladder):
     a car a disaster has thrown is a wreck, so it is dead to the driver.
     Fire and debris need no door: cityCarIgnite / cityDamageCar (impactbus's
     blast sweep, collapse.js's crushCars) already are the vehicle's own.

       take(car, why)     -> true when the disaster now holds it
       release(car)       the disaster lets go: it is a wreck where it lies,
                          seated on the ground again by the parked pass
       held(car)          the cause it is held by, or null

     The island's car records (world/island_vehicles.js) route their `flung`
     flag through take/release, so every disaster that has always written
     `car.flung = true` goes through this door without knowing it exists.
     ============================================================ */
  function disasterTake(c, why) {
    if (!c || !c.group) return false;
    if (c._disaster) return true;
    // whoever is at the wheel is out first: a car the water or the wind has is not being driven
    if (c.player && CBZ.player && CBZ.player.driving && CBZ.player._vehicle === c && CBZ.cityExitVehicle) {
      try { CBZ.cityExitVehicle(); } catch (e) {}
    }
    wakeCar(c);
    c._disaster = why || "disaster";
    c._disasterTouched = true;
    c.ai = false; c.road = null; c.v = 0; c.vx = 0; c.vz = 0; c.wreckT = 0; c.spin = 0; c._runaway = false;
    if (c.group) c.group.visible = true;
    if (!c.dead && CBZ.cityDamageCar) { try { CBZ.cityDamageCar(c, 45, { crash: true, crumple: true, cause: c._disaster }); } catch (e) {} }
    c._wrecked = c._disaster;
    return true;
  }
  function disasterRelease(c) {
    if (!c || !c._disaster) return;
    c._disaster = null;
    // it lies where the disaster left it: the parked pass seats it on the ground there
    if (c.group) c.heading = c.group.rotation.y;
    c._parkX = c._parkZ = c._parkH = null;
  }
  CBZ.vehicleDisaster = {
    take: disasterTake,
    release: disasterRelease,
    held: function (c) { return (c && c._disaster) || null; },
  };
  const PROXY_IN2 = CBZ.deviceClass === "phone" ? 14 * 14 : 26 * 26;            // == carinstances.js PROXY_IN (it re-checks the band itself)
  const PHONE_DEF_WAKE2 = 60 * 60;
  const LOOK_AHEAD2 = 100 * 100;             // (a parked one is due at sixty metres, a moving one is begun forty before it is due)
  const PHONE_DEF_NEAR2 = 24 * 24;
  const PHONE_MAX_ACTIVE = CBZ.deviceClass === "phone" ? 10 : 20;
  /* A MOVING CAR HAS ITS BODY BEFORE IT CAN BE SEEN (phone; owner 2026-12-21:
     cars "spawn in view, which looks dumb"). A phone places a car past 62 m
     as a record with an empty group (makeCar's phoneFar) and this pump built
     the body when the car came within 60 m, or within 24 m once ten bodies of
     ANY kind existed, and never on a frame slower than 35 ms. For a parked
     car that is right: it sits in the pools' ring long before you reach it.
     A DRIVING car is the other way round: it comes to you, at up to 60 m/s
     closing on a highway, so a traffic car materialised 24-60 m in front of
     the windscreen, in plain view, and on a phone below ~28 fps it never got
     a body at all (an invisible car you could hit). And a moving body, once
     built, was never let go: they piled up wherever you had driven.
     So moving traffic has its own rule:
       BUILT   inside the mover ring (CBZ.carMoverD2: where the pools start
               drawing it, out in the fog) + TRAFFIC_LEAD, nearest first, up
               to PHONE_TRAFFIC_BODIES at once, so it has a body before the
               pools can show it. On a slow frame one is still built every
               TRAFFIC_SLOW_GAP s rather than none: a car the player will
               meet must not stay a ghost because the phone is at 27 fps.
       SHED    a plain ambient car back to its record (the parked shed below,
               the same door) once it is past that ring + 60 m from both the
               eye and the player, one a frame, so the bodies follow the
               traffic bubble (city/traffic.js) instead of the whole drive.
     Parked cars keep the 60/24 m rule and the ten-body cap unchanged.
     ?cfg_TRAFFIC_BODY_LEAD=0 is the old pump; ?cfg_PHONE_TRAFFIC_BODIES=N
     sets the moving-body budget (and with it the phone's traffic bubble).
     HARNESS TRAP: 14 is a guess at what a phone's memory holds beside the
     ten parked bodies (bodies share their look's geometry; each costs its
     own paint and node graph). Unmeasured on a device: check memRead().phone
     in Gang City downtown before raising it. */
  const PHONE_TRAFFIC_BODIES = Math.max(4, Math.min(24, (+CBZ.CONFIG.PHONE_TRAFFIC_BODIES | 0) || 14));
  CBZ.phoneTrafficBodies = PHONE_TRAFFIC_BODIES;   // city/traffic.js sizes a phone's bubble to it
  const TRAFFIC_LEAD = 90;            // m past the mover ring: 1.5 s at a 60 m/s closing speed
  const TRAFFIC_SHED_PAD = 60;        // hysteresis between building and shedding
  const TRAFFIC_SLOW_GAP = 0.3;       // s between traffic builds on a slow (>35 ms) phone frame
  let _trafSlowAt = -1e9, _trafShedCursor = 0;
  // a car that drives itself on the road graph (ambient, patrol, a route)
  function movingCar(c) { return !!(c && c.ai && !c.player && !c.dead && (c.road || c._routeDrive)); }
  // ... and one whose body may go back to a record: plain street traffic only
  function shedTraffic(c) {
    return movingCar(c) && c.road && !c._routeDrive && !c.npcDriver && !c._patrolCar && !c._emergency &&
      !c._raceCar && !c._persist && !c.turning && !(c.wreckT > 0) && !c.pullover && !c.roadRageTarget && !hurt(c) &&
      !(c.npcWanted > 0) && !c._heldBy && !c._disaster && !c._drvOut && !c._knock && !c._uturn && !c._round && !(c._crash && c._crash.on) && shedable(c);        // (nor one in the middle of something: its driver stands in the road beside it)
  }
  // one far traffic body back to its record (phone): true when one went
  /* WHOM HIS FAR FORM DRAWS NEEDS NO BODY (a phone's traffic; on every device whoever is on the way to work, city/traffic.js
     rush). It was built six hundred metres off, and drawn from sixty-five: the fourteen bodies stood far down the road while
     the nearest car had none. Now it is built a second before it is drawn (dueD2) and goes once it is not. */
  function byForm(c) { return (CBZ.deviceClass === "phone" || c._rush) && !!(CBZ.farForms && CBZ.farForms.can && CBZ.farForms.can(c)); }
  CBZ.carMoverVis = moverVis; CBZ.carDueD2 = dueD2; CBZ.cityShedCar = shedCar; CBZ.cityCarLookReady = lookReady; CBZ.cityCarOverdue = overdue;      // (a guest keeps the host's cars by the same rule: net/networld.js)
  function dueD2() { const r = _bodyF === -1 ? 150 : Math.sqrt(_bodyD2); return (r + 45) * (r + 45); }
  function shedFarTraffic(camx, camz, px, pz, out2) {
    const cars = CBZ.cityCars || [], n = cars.length, phone = CBZ.deviceClass === "phone", form2 = dueD2() * 1.5;
    if (!n) return false;
    for (let k = 0; k < Math.min(n, 32); k++) {
      _trafShedCursor = (_trafShedCursor + 1) % n;
      const c = cars[_trafShedCursor];
      // (the people in it were hung there while it was near: they go home first, wherever it stopped being looked at. A body
      // of fifty-five pieces each, and with one in it a car could not go back to its record)
      if (c && (phone || c._rush) && c._occRigged && !c.player && !c.dead && c.pos && Math.hypot(c.pos.x - camx, c.pos.z - camz) > 220 && Math.hypot(c.pos.x - px, c.pos.z - pz) > 220) { try { occDemote(c, true); } catch (e) {} }
      if (!c || c._deferred || c._shed || !phone && !c._rush || !shedTraffic(c)) continue;
      const dcx = c.pos.x - camx, dcz = c.pos.z - camz, dpx = c.pos.x - px, dpz = c.pos.z - pz;
      if (Math.min(dcx * dcx + dcz * dcz, dpx * dpx + dpz * dpz) < (byForm(c) && !carDrawn(c) ? form2 : out2)) continue;
      if (c._proxy && CBZ.carInstances) CBZ.carInstances.release(c);
      shedCar(c);
      _phoneDeferred.push(c);
      return true;
    }
    return false;
  }
  /* WHOSE BODY IS DUE FIRST: who is nearest now or will be a second and a half on, the way the player (and the car he sits in) is
     going. From a car at speed the ones ahead come before the ones just passed. */
  const _lead = { x: 0, z: 0, px: NaN, pz: NaN, t: 0 };
  function leadOn(px, pz) {
    const now = performance.now() / 1000, dt = Math.min(0.5, now - _lead.t); _lead.t = now;
    const x = (px - _lead.px) / Math.max(dt, 0.004), z = (pz - _lead.pz) / Math.max(dt, 0.004), v = Math.hypot(x, z); _lead.px = px; _lead.pz = pz;
    if (!(v < 120)) { _lead.x = _lead.z = 0; return; } const k = Math.min(1, dt * 4); _lead.x += (x * 1.5 - _lead.x) * k; _lead.z += (z * 1.5 - _lead.z) * k;      // (put down elsewhere: that was no speed)
  }
  function dueDist2(c, px, pz) { const x = c.pos.x - px, z = c.pos.z - pz, a = x - _lead.x, b = z - _lead.z; return Math.min(x * x + z * z, a * a + b * b); }
  function pumpPhoneDeferred(camx, camz, dt) {
    if (g.mode !== "city") return 0;
    const P = CBZ.player;
    const px = P && P.pos ? P.pos.x : camx, pz = P && P.pos ? P.pos.z : camz, py = P && P.pos ? (P.pos.y || 0) : 0;
    // Standing high inside a tower (e.g. Executive Floor 50 at y=160 m): never
    // materialize street-level deferred cars 50 floors underneath the floor slab.
    // (over the land you stand on: a seventh of Frontier lies higher than that by itself)
    if (P && !P._aircraft && py > 25 && py - (CBZ.frontier && CBZ.frontier.height ? CBZ.frontier.height(px, pz) : 0) > 25) return 0;
    const phone = CBZ.deviceClass === "phone"; leadOn(px, pz);
    const lead = CBZ.CONFIG.TRAFFIC_BODY_LEAD !== false;
    const leadR = Math.sqrt(moverD2()) + TRAFFIC_LEAD, lead2 = leadR * leadR, ahead2 = (leadR + 40) * (leadR + 40);
    if (lead) {
      const out = leadR + TRAFFIC_SHED_PAD;
      shedFarTraffic(camx, camz, px, pz, out * out);
    }
    // The rotating parked, traffic, stream and sleeper queues share one
    // build slot. Give the closest real body first refusal across all four.
    if (CBZ.FRONTIER || phone) {
      let nearest = null, dist = 42 * 42;
      const eyeY = CBZ.camera?.position?.y ?? py;
      for (const c of CBZ.cityCars || []) {
        if (!c || (!c._deferred && !c._sleep) || c.dead || c._clearing || !c.group?.parent || (c._world || "city") !== g.mode) continue;
        const q = c.pos, y = q.y || 0;
        const d = Math.min(dueDist2(c, px, pz) + (y-py)**2, (q.x-camx)**2 + (q.z-camz)**2 + (y-eyeY)**2);
        if (d < dist) { nearest = c; dist = d; }
      }
      if (nearest) {
        if (!nearest._deferred && !nearest._shed) wakeCar(nearest);
        else if (bodyReady(nearest, true) || (nearest.pos.x - px) ** 2 + (nearest.pos.z - pz) ** 2 < 16 * 16 && overdue(nearest)) {
          const now = performance.now() / 1000;
          if (!phone || dt <= 0.035 || now - _trafSlowAt >= (dist < 24 * 24 ? 0.10 : TRAFFIC_SLOW_GAP)) {
            wakeCar(nearest);
            _trafSlowAt = now;
            return 1;
          }
        }
      }
    }
    if (!_phoneDeferred.length) return 0;
    let active = 0, moving = 0;
    const all = CBZ.cityCars || [];
    for (let i = 0; i < all.length; i++) {
      const cc = all[i];
      if (cc && !cc._deferred && !cc._shed && !cc.dead) { active++; if (movingCar(cc) && (phone || cc._rush)) moving++; }          // (on a desktop the budget is the rush hour's: its other traffic always has bodies)
    }
    const due2 = dueD2(), most = phone ? PHONE_TRAFFIC_BODIES + (CBZ.trafficRush ? Math.min(14, CBZ.trafficRush() / 20 | 0) : 0) : 120;      // (twenty-eight on a full highway: with fourteen, seven of those within sixty metres had none)
    const slow = phone && dt > 0.035, DY = CBZ.FRONTIER ? 140 : 20;            // (a road up a hill is above you, not a floor above you)
    const maxBuilds = slow ? 0 : (phone ? 1 : 2);
    const n = Math.min(24, _phoneDeferred.length);
    let builds = 0, best = null, bestD2 = Infinity;
    for (let k = 0; k < n; k++) {
      if (!_phoneDeferred.length) break;
      if (_phoneDefCursor >= _phoneDeferred.length) _phoneDefCursor = 0;
      const c = _phoneDeferred[_phoneDefCursor];
      if (!c || c.dead || !c._deferred || !c.group || !c.group.parent) {
        _phoneDeferred[_phoneDefCursor] = _phoneDeferred[_phoneDeferred.length - 1];
        _phoneDeferred.pop();
        continue;
      }
      const dcx = c.pos.x - camx, dcz = c.pos.z - camz;
      const dpx = c.pos.x - px, dpz = c.pos.z - pz;
      const d2 = Math.min(dcx * dcx + dcz * dcz, dpx * dpx + dpz * dpz), soon2 = Math.min(d2, dueDist2(c, px, pz));
      const dy = Math.abs((c.pos.y || 0) - py);
      // (its look is begun well before the car is due: lookReady)
      const ship = hullRing(c), ship2 = ship * ship, goes = lead && movingCar(c), ready = soon2 < (goes ? ahead2 : Math.max(LOOK_AHEAD2, ship2 * 1.3)) && dy < DY ? bodyReady(c) : false;
      if (goes) { _phoneDefCursor++; continue; }          // (the moving ones: below)
      // (Frontier: ten PARKED ones, whatever drives by. Its far form is good to sixty metres, not to twenty-four)
      if (d2 < Math.max(PHONE_DEF_WAKE2, ship2) && dy < DY && (ready || d2 < 12 * 12 && overdue(c)) && (ship2 > 0 || (CBZ.FRONTIER ? active - moving : active) < PHONE_MAX_ACTIVE || (d2 < PHONE_DEF_NEAR2 && dy < 12))) {
        // (a slow phone built none at all: a parked car beside you stayed a thing you ran into and could not see. One every TRAFFIC_SLOW_GAP, as the moving ones have it)
        if (slow && !builds && (CBZ.FRONTIER || d2 < PHONE_DEF_NEAR2) && performance.now() / 1000 - _trafSlowAt >= TRAFFIC_SLOW_GAP) _trafSlowAt = performance.now() / 1000;
        else if (builds >= maxBuilds) { _phoneDefCursor++; continue; }
        builds++;
        _phoneDeferred[_phoneDefCursor] = _phoneDeferred[_phoneDeferred.length - 1];
        _phoneDeferred.pop();
        materializeCar(c);
        active++;
      } else {
        _phoneDefCursor++;
      }
    }
    // the nearest moving car of all that are due a body (of a slice of twenty-four it was one at a hundred metres, and one at thirty had none)
    if (builds < maxBuilds || slow) for (let i = 0; i < _phoneDeferred.length; i++) {
      const c = _phoneDeferred[i]; if (!c || c.dead || !c._deferred || !c.group || !c.group.parent || !movingCar(c) || !lead) continue;
      const ax = c.pos.x - camx, az = c.pos.z - camz, d2 = Math.min(ax * ax + az * az, dueDist2(c, px, pz));
      if (d2 >= bestD2 || d2 >= lead2 || Math.abs((c.pos.y || 0) - py) >= DY || d2 >= due2 && byForm(c) || !(bodyReady(c) || d2 < 28 * 28 && overdue(c))) continue;
      best = c; bestD2 = d2;
    }
    /* THE BODIES BELONG TO THE NEAREST. Fourteen had theirs until they were two hundred metres past the
       fog; whoever came meanwhile had none, stood before you unseen for a minute, and appeared at thirty
       metres. The farthest one nobody sees gives his up. */
    // (and only in the frame the other one gets it: a slow phone builds one every TRAFFIC_SLOW_GAP)
    const room = builds < maxBuilds || (slow && performance.now() / 1000 - _trafSlowAt >= TRAFFIC_SLOW_GAP);
    if (best && room && moving >= most && bestD2 > PHONE_DEF_NEAR2) {
      let far = null, fd = bestD2 * 1.21 + 400;
      for (let i = 0; i < all.length; i++) {
        const c = all[i]; if (!c || c._deferred || c._shed || !shedTraffic(c)) continue;
        const ax = c.pos.x - camx, az = c.pos.z - camz, d2 = ax * ax + az * az; if (d2 <= fd || (d2 < lead2 && !(byForm(c) && !carDrawn(c)) && CBZ.sightCanSee && CBZ.sightCanSee(c.pos.x, null, c.pos.z, 3))) continue; fd = d2; far = c;
      }
      if (far) { if (far._proxy && CBZ.carInstances) CBZ.carInstances.release(far); shedCar(far); _phoneDeferred.push(far); } else best = null;
    }
    if (best) {
      const now = (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
      const trickle = slow && now - _trafSlowAt >= TRAFFIC_SLOW_GAP;
      if (builds < maxBuilds || trickle) {
        const i = _phoneDeferred.indexOf(best);
        if (i >= 0) { _phoneDeferred[i] = _phoneDeferred[_phoneDeferred.length - 1]; _phoneDeferred.pop(); }
        materializeCar(best);
        builds++;
        if (slow) _trafSlowAt = now;
      }
    }
    return builds;
  }
  let _wakeLast = 0;
  function wakeSlice(camx, camz, dt) {
    let builds = pumpPhoneDeferred(camx, camz, dt) || 0, late = false;
    for (let k = Math.min(6, lookWait.length); k > 0 && builds < 1; k--) {      // (one a step, whichever has its look, or is close)
      const c = lookWait.shift(); if (!c || c.dead || !c._deferred || !c.group || !c.group.parent) continue;
      const dx = c.pos.x - camx, dz = c.pos.z - camz;
      if (bodyReady(c) || dx * dx + dz * dz < 28 * 28 && overdue(c)) { materializeCar(c); builds++; } else lookWait.push(c);
    }
    sleepRing();                        // the fog can change with the quality tier / weather
    // (a heavy frame puts a parked car off, never for good: on a machine whose every frame is heavy none came back)
    const heavy = dt > 0.035 || CBZ.frameWorkMs > 22, nowS = performance.now() / 1000;
    if (!heavy) _wakeLast = nowS;
    const maxBuilds = heavy && nowS - _wakeLast < 0.35 ? 0 : 1;
    const n = Math.min(WAKE_SLICE, sleepers.length);
    const P = CBZ.player;
    const highIndoorPhone = CBZ.deviceClass === "phone" && P && P.pos && P.pos.y > 25 && !P._aircraft &&
      P.pos.y - (CBZ.frontier && CBZ.frontier.height ? CBZ.frontier.height(P.pos.x, P.pos.z) : 0) > 25;
    for (let k = 0; k < n; k++) {
      if (!sleepers.length) return;
      if (_wakeCursor >= sleepers.length) _wakeCursor = 0;
      const c = sleepers[_wakeCursor];
      // (his parcel was freed, and he with it: this list kept him and all that hangs on him)
      if (c.group && CBZ.streamFreed && CBZ.streamFreed(c.group) && CBZ.cityCars.indexOf(c) < 0) { sleepers[_wakeCursor] = sleepers[sleepers.length - 1]; sleepers.pop(); continue; }
      if ((c._world || "city") !== g.mode) { _wakeCursor++; continue; }
      const dx = c.pos.x - camx, dz = c.pos.z - camz;
      const cy = CBZ.camera && CBZ.camera.position ? CBZ.camera.position.y : (P && P.pos ? P.pos.y : 0);
      const dy = (c.group && c.group.position ? c.group.position.y : (c.pos.y || 0)) - cy;
      // (a shed body is built again on waking: share frame build cap on phone)
      const near3 = dx * dx + dy * dy + dz * dz;            // (how far a body of his is drawn is asked last: it asks twelve things of him)
      if (c.dead || !sleepable(c) || (near3 < wakeAt2(c) && near3 < bodyD2(c) * 0.8 && !(highIndoorPhone && c._shed && Math.abs((c.pos.y || 0) - P.pos.y) > 25))) {
        if ((c._shed || c._deferred) && !c.dead && c !== (P && P._vehicle)) {
          if (builds >= maxBuilds || (!bodyReady(c) && !(dx * dx + dz * dz <= 28 * 28 && overdue(c)))) { _wakeCursor++; continue; }
          builds++; _wakeLast = nowS;
        }
        wakeCar(c);   // swap-remove: this index now holds another sleeper
      }
      // (he could not give his body up when he fell asleep, somebody sat in him or his dents were still being laid: asked again, one a step)
      else { if (!late && !c._deferred && near3 > sleepAt2(c) && shedable(c)) { late = true; shedCar(c); } _wakeCursor++; }
    }
  }
  CBZ.citySleepAudit = function () { return { sleeping: sleepers.length, cars: (CBZ.cityCars || []).length }; };     // == the group-visibility cull distance below

  // ---- CAR-AHEAD broad phase (the O(n²) killer) -----------------------------
  // carAhead() below is the traffic loop's hot path: it scans the ENTIRE car
  // list once (sometimes twice) PER car, PER frame, to find the nearest vehicle
  // in that driver's path. With ~66 ambient cars + parked/cop/player cars that's
  // a few thousand pair tests every frame on the average — and a single-frame
  // SPIKE when a light releases a cluster and every car simultaneously runs at
  // full rate (the far-car LOD stride below stops hiding the cost). Mirroring
  // peds.js / crowd.js, we rebuild ONE spatial hash of the cars per frame
  // (CBZ.makeGrid, alloc-free after warm-up) and let carAhead inspect only the
  // cells its speed-scaled lookahead actually reaches. The cars near a clustered
  // light are genuinely close (the grid can't conjure them apart), but every car
  // on a DIFFERENT block — the bulk of the list — is skipped, which is what
  // turns the all-pairs spike back into a local scan.
  //
  // CORRECTNESS: the grid only chooses the CANDIDATE set (bucketed from this
  // frame's start positions). The gap / along / lateral math in carAhead still
  // reads each candidate's LIVE o.pos exactly as the old full scan did, so the
  // steering decision is byte-identical. A car moves <~0.6m in one 60fps frame —
  // far less than the cell-quantised padding of the query box below — so a car
  // that should be a candidate can never have slipped out of the queried cells.
  // Reverse the flag and carAhead falls straight back to the original full scan.
  const CARAHEAD_GRID = true;      // default ON (proven peds/crowd pattern; candidate-complete)
  const CAR_AHEAD_CELL = 12;       // cell ≈ a couple of car lengths; query pads to cover `look`
  let _carGrid = null;
  const _carGridActive = [], _carGridSleep = [];
  function _carVec(c) { return c.pos; }
  function rebuildCarGrid() {
    if (!CARAHEAD_GRID) return;
    if (!_carGrid && CBZ.makeGrid) _carGrid = CBZ.makeGrid(CAR_AHEAD_CELL);
    if (!_carGrid) return;
    // bucket active non-sleeping cars carAhead would otherwise scan.
    const cars = CBZ.cityCars;
    _carGridActive.length = 0;
    _carGridSleep.length = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || !c.pos) continue;
      if (c._sleep) { _carGridSleep.push(c); continue; }
      _carGridActive.push(c);
    }
    _carGrid.rebuild(_carGridActive, _carVec);
    CBZ.carGrid = _carGrid;
    CBZ.carSleepList = _carGridSleep;
  }

  /* ---- BODIES NEAR A CAR (runOver + the brake-for-a-pedestrian scan) ------
     Both used to walk the WHOLE roster per car per frame: runOver swept every
     ped and all ~985 wild animals for every moving car within 240 m of the
     camera, and every calm lane car swept every ped again to find one in its
     lane. That is cars x (peds + animals) property reads a frame, for an
     answer that only ever involves bodies within ~20 m. One spatial hash of
     peds and one of animals per frame (built lazily on the first query of
     the frame, so a call from the player-car step before this pass gets the
     same fresh index), and each query visits only the cells its radius can
     reach, padded by BODY_MARGIN for anything that moved since the rebuild.
     Candidates come back IN ROSTER ORDER (insertion by the index stamped at
     rebuild), so first-match/early-out scans and every side effect that
     draws from the seeded rng fire in exactly the order the full scan did.
     The per-candidate tests read LIVE positions, byte-identical to before. */
  const BODY_CELL = 8, BODY_MARGIN = 3;
  let _pedBodyGrid = null, _wildBodyGrid = null, _bodyStamp = -1;
  const _pedCand = [], _wildCand = [], _laneCand = [];
  // (the prison's cast keeps its place on group.position and has no .pos)
  function _bodyVec(o) { return o.pos || (o.group && o.group.position) || _noVec; }
  const _noVec = { x: 1e9, z: 1e9 };
  const _wildLive = [];
  let _wildReach = 2.3;
  let _wildStamp = -1;
  /* WHO A CAR CAN HIT IS THE WORLD'S CAST. In Gang City that is the ped
     roster; in any other vehicle world (the disaster island's survivors) it
     is that mode's own actors (systems/modecaps.js CBZ.worldActors), and the
     same strike below runs on them: there is no second run-over anywhere. */
  const _worldCast = [];
  function castRoster() {
    if (g.mode === "city" || !CBZ.worldActors) return CBZ.cityPeds;
    try { CBZ.worldActors(_worldCast); } catch (e) { _worldCast.length = 0; }
    return _worldCast;
  }
  const _pedBodyList = [];
  let _bodyFrame = -1;
  function bodyGrids() {
    const st = CBZ._matrixOwnStamp || 0;
    if (_pedBodyGrid && (st === _bodyStamp || (_bodyFrame >= 0 && _vframe >= _bodyFrame && (_vframe - _bodyFrame) < 2))) return;
    _bodyStamp = st;
    _bodyFrame = _vframe;
    if (!_pedBodyGrid) _pedBodyGrid = CBZ.makeGrid(BODY_CELL);
    const _mpHost = !!(CBZ.net && CBZ.net.isHost && CBZ.net.isHost());
    const peds = (!_mpHost && g.mode === "city" && CBZ.cityPedsNear && CBZ.cityPedsNear()) || castRoster();
    _pedBodyList.length = 0;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p._parked || p._dormant || p.inCar || (!p.pos && !(p.group && p.group.position))) continue;
      p._vgi = i;
      _pedBodyList.push(p);
    }
    _pedBodyGrid.rebuild(_pedBodyList, _bodyVec);
  }
  // The wildlife index is built only on a frame that actually sweeps for
  // animals, and only holds the ones a sweeping car can reach: runOver sweeps
  // wildlife only for cars within WILD_SWEEP of the camera, so an animal
  // further than that plus its reach can never be hit this frame.
  const WILD_SWEEP = 240;
  const _wildNear = []; let _wildOf = null, _wildN = -1, _wildAge = 0;
  function wildGrid() {
    const st = CBZ._matrixOwnStamp || 0;
    if (st === _wildStamp && _wildBodyGrid) return _wildBodyGrid;
    _wildStamp = st;
    if (!_wildBodyGrid) _wildBodyGrid = CBZ.makeGrid(BODY_CELL);
    _wildLive.length = 0;
    const wl = CBZ.cityWildlife, cam = CBZ.camera && CBZ.camera.position;
    // (who may come that near is looked up one step in ten, with fifty metres to spare: a thousand animals of the whole
    // country, most of them in the sea, were asked in every step where they were)
    if (wl !== _wildOf || !wl || wl.length !== _wildN || ++_wildAge > 9) {
      _wildOf = wl; _wildN = wl ? wl.length : 0; _wildAge = 0; _wildNear.length = 0; let ms = 1;
      for (let i = 0; i < _wildN; i++) {
        const an = wl[i]; if (!an || !an.pos) continue;
        const sc = (an.species && an.species.scale) || 1; if (sc > ms) ms = sc;
        if (cam) { const dx = an.pos.x - cam.x, dz = an.pos.z - cam.z, R = WILD_SWEEP + 1.55 + sc * 0.75 + BODY_MARGIN + 50; if (dx * dx + dz * dz > R * R) continue; }
        an._vgi = i; _wildNear.push(an);
      }
      _wildReach = 1.55 + ms * 0.75;        // runOver's widest per-animal reach
    }
    for (let i = 0; i < _wildNear.length; i++) {
      const an = _wildNear[i];
      if (cam) {
        const sc = (an.species && an.species.scale) || 1, dx = an.pos.x - cam.x, dz = an.pos.z - cam.z, R = WILD_SWEEP + 1.55 + sc * 0.75 + BODY_MARGIN;
        if (dx * dx + dz * dz > R * R) continue;
      }
      _wildLive.push(an);
    }
    _wildBodyGrid.rebuild(_wildLive, _bodyVec);
    return _wildBodyGrid;
  }
  // every body whose cell can hold a hit within `r` of (x,z), in roster order
  function bodiesNear(grid, buf, x, z, r) {
    buf.length = 0;
    const C = Math.ceil((r + BODY_MARGIN) / BODY_CELL);
    const gx = grid.cellIndex(x), gz = grid.cellIndex(z);
    for (let cx = gx - C; cx <= gx + C; cx++) for (let cz = gz - C; cz <= gz + C; cz++) {
      const cell = grid.bucket(cx, cz); if (!cell) continue;
      for (let i = 0; i < cell.length; i++) {
        const p = cell[i];
        let at = buf.length;
        buf.push(p);
        while (at > 0 && buf[at - 1]._vgi > p._vgi) { buf[at] = buf[at - 1]; at--; }
        buf[at] = p;
      }
    }
    return buf;
  }

  /* ---- TRAFFIC HEARS GUNFIRE ---------------------------------------------
     Before this, a firefight in the middle of an avenue was invisible to the
     cars on it: they queued politely at the red with rounds going past the
     windscreen. Every gunshot (systems/gunfx.js) and blast in the game already
     goes through ONE bus, cityevents.js's cityPostEvent, so traffic listens
     there instead of growing a second noise system. A fixed ring of the last
     eight scares, deduplicated by place (an SMG burst is one scare, not ten);
     the per-car test is a handful of distance checks and is skipped outright
     when nothing has gone off for a few seconds. */
  const SCARE_N = 8, SCARE_LIFE = 5000;
  const scX = new Float32Array(SCARE_N), scZ = new Float32Array(SCARE_N), scR2 = new Float32Array(SCARE_N);
  const scT = new Float64Array(SCARE_N).fill(-1e9);
  let scHead = 0, scLast = -1e9, _scareHooked = false;
  function trafficHear(ev) {
    if (!ev || !ev.pos || (ev.type !== "gunshot" && ev.type !== "explosion")) return;
    const x = ev.pos.x || 0, z = ev.pos.z || 0, now = CBZ.now || 0;
    const r = Math.max(24, Math.min(55, (ev.radius || 30) * (ev.type === "explosion" ? 0.8 : 0.9)));
    const prev = (scHead + SCARE_N - 1) % SCARE_N;
    if (now - scT[prev] < SCARE_LIFE && (scX[prev] - x) * (scX[prev] - x) + (scZ[prev] - z) * (scZ[prev] - z) < 64) {
      scT[prev] = now; scR2[prev] = Math.max(scR2[prev], r * r); scLast = now; return;
    }
    scX[scHead] = x; scZ[scHead] = z; scR2[scHead] = r * r; scT[scHead] = now;
    scHead = (scHead + 1) % SCARE_N; scLast = now;
  }
  function hookScareBus() {
    if (_scareHooked || typeof CBZ.cityPostEvent !== "function") return;
    const inner = CBZ.cityPostEvent;
    CBZ.cityPostEvent = function (ev) {
      try { trafficHear(ev); } catch (e) {}
      return inner.apply(this, arguments);
    };
    _scareHooked = true;
  }
  // nearest live scare to (x,z) inside its radius, or -1
  function scareAt(x, z) {
    const now = CBZ.now || 0;
    if (now - scLast > SCARE_LIFE) return -1;
    let best = -1, bd = 1e18;
    for (let i = 0; i < SCARE_N; i++) {
      if (now - scT[i] > SCARE_LIFE) continue;
      const dx = scX[i] - x, dz = scZ[i] - z, d2 = dx * dx + dz * dz;
      if (d2 < scR2[i] && d2 < bd) { bd = d2; best = i; }
    }
    return best;
  }
  const _dread = { x: 0, z: 0, r: 0, age: 0, kind: "" };
  // cars that have somewhere to be when shooting starts, and cars that do not
  function panicsAtGunfire(c) {
    return !c._patrolCar && !c._emergency && !c._raceCar && !c.pullover && !c.roadRageTarget && !c._routeDrive &&
      !(c.npcDriver && !c._occOwnsDriver);
  }

  /* EVERY VEHICLE WORLD, ONE PASS. This pass was Gang City's alone, so a car
     parked in any other vehicle world (the disaster island, config.js
     CBZ.VEHICLE_MODES) was never seated, never slept and never proxied: each
     one drew its ~22 meshes itself, every frame, forever. The parked half
     below (seat, sleep, the carinstances.js pools, the knocked-car slide) has
     no opinion about which world it is in; only the traffic half (lanes,
     signals, the downtown grid) is the city's, and a car outside the city
     never has a lane. So the pass runs in every vehicle world over that
     world's own records, and the lane half is reached only in the city. */
  let _guestFastCache = false, _guestCarsN = -1, _guestWakeX = NaN, _guestWakeZ = NaN;
  CBZ.onUpdate(37, function (dt) {
    if (!CBZ.vehicleModeOn(g.mode)) return;
    const cityWorld = g.mode === "city";
    /* THE LANE WORLD: Gang City's arena, or the island in force presented as
       a street (world/island_town.js CBZ.econArena). Either one is a road
       list the lane keeper below drives; a vehicle world with no streets
       (the disaster island in survival) keeps the parked half only. */
    const A = cityWorld ? (CBZ.city && CBZ.city.arena) : (CBZ.econArena ? CBZ.econArena() : null);
    if (cityWorld && !A) return;
    if (A) hookScareBus();
    const baseDt = dt;
    const camx = CBZ.camera.position.x, camz = CBZ.camera.position.z;
    _vframe++; playerPace(dt);
    const noSim = !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim());
    let _remN = 0;
    if (!noSim && CBZ.net && CBZ.net.isHost && CBZ.net.isHost() && CBZ.netRemoteList) {
      _vRemotes.length = 0;
      CBZ.netRemoteList(_vRemotes);
      _remN = _vRemotes.length;
    }
    const boardingCar = CBZ.boarding?.playerCar?.();
    if (boardingCar) showBoardingCar(boardingCar);
    const carsList = activeCars();
    if (!carsList.length && !cityWorld) return;
    let guestFast = false;
    if (noSim) {
      if ((_vframe & 15) === 0 || carsList.length !== _guestCarsN) {
        _guestCarsN = carsList.length;
        _guestFastCache = true;
        for (let gi = 0; gi < carsList.length; gi++) {
          const gc = carsList[gi];
          if (gc && !gc._sleep && !gc._netNid && !gc._netOwned && !gc.player && !gc.dead && gc.ai && (gc.road || gc._routeDrive || gc.roadRageTarget)) {
            _guestFastCache = false;
            break;
          }
        }
      }
      guestFast = _guestFastCache;
    }
    if (A && !guestFast) {
      rebuildCarGrid();   // ONE rebuild per frame; carAhead queries it per car
      bodyGrids();        // the ped index for the lane-brake scan and runOver (wildGrid builds on demand)
    }
    if (noSim) {
      // dt is the frame cost signal for the streaming budget. Skipped scans cost nothing.
      const _moved = isNaN(_guestWakeX) || (camx - _guestWakeX) * (camx - _guestWakeX) + (camz - _guestWakeZ) * (camz - _guestWakeZ) > 1;
      if (_moved || (_vframe & 3) === 0) {
        wakeSlice(camx, camz, dt);
        _guestWakeX = camx; _guestWakeZ = camz;
      }
    } else {
      const _P = CBZ.player;
      const _pSpeed2 = _P
        ? (_P.driving && _P._vehicle
            ? ((_P._vehicle.v || 0) * (_P._vehicle.v || 0))
            : ((_P.vx || 0) * (_P.vx || 0) + (_P.vz || 0) * (_P.vz || 0)))
        : 0;
      const _inCombat = !!(_P && ((_P._fighting || 0) > 0 || (_P._combatT || 0) > 0));
      if (_pSpeed2 >= 64 || _inCombat || (_vframe & 1) === 0) wakeSlice(camx, camz, dt);
    }
    // THE DOWNTOWN GRID BOX (one road width of margin). Inside it the (N+1)^2
    // intersection grid — its signals, its stop lines, its turning — is the
    // whole truth, exactly as before. Outside it nearestIntersection only
    // CLAMPS to the grid's edge, so there a car turns at the real junctions
    // roadrules.js derives from the road list (metro arterials, towns,
    // mini-cities, the annex) instead.
    const gA = A || { ROAD: 0 };
    const gridX0 = (gA.minX != null ? gA.minX : -1e9) - gA.ROAD, gridX1 = (gA.maxX != null ? gA.maxX : 1e9) + gA.ROAD;
    const gridZ0 = (gA.minZ != null ? gA.minZ : -1e9) - gA.ROAD, gridZ1 = (gA.maxZ != null ? gA.maxZ : 1e9) + gA.ROAD;
    for (let _ci = 0; _ci < carsList.length; _ci++) {
      const c = carsList[_ci];
      /* A PARKED proxy (or a sleeper) is inert and skipped. A MOVING proxy is
         not: past carInstances.MOVE_R the far traffic is drawn by the pools
         (moverVis -> acquire(c, true)) and the pools FOLLOW the car
         (carinstances.js moveRec), so it must go on driving. This line used
         to skip every proxy, written when only parked cars were proxied: a
         car handed to the pools stopped dead on that frame with its speed
         still set and the queue behind it froze, so traffic on every road
         past 45 m from the eye stood still, and it never came back (moverVis,
         which releases it as you come near, is only reached from below). */
      if (c._sleep || (c._proxy && !(c._proxyRec && c._proxyRec.mover))) continue;
      if (guestFast && !c._netOwned && !c.player && !(c.wreckT > 0) && !(c._crash && c._crash.on)) {
        if (c._netNid || (c.ai && (c.road || c._routeDrive || c.roadRageTarget))) continue;
      }
      if (c._carBomb && (c.player || c.ai && !c._carBomb.ai || c.npcDriver && !c._carBomb.driver ||
          c.ai && Math.abs(c.v) > 0.5) && CBZ.carBomb.start(c)) continue;
      // a record of another world stacked on these coordinates is not here
      if ((c._world || "city") !== g.mode) continue;
      // A DISASTER IS CARRYING IT (CBZ.vehicleDisaster.take): its group is
      // the disaster's until it lets go, so nothing here may re-seat it; the
      // record only follows the yaw it is being thrown at
      if (c._disaster) { if (c.group) c.heading = c.group.rotation.y; continue; }
      // a Bullring race car is posed by its own race (city/speedway_race.js), parked or racing
      if (c._raceCar) continue;
      dt = baseDt;     // reset each car (a strided far car overrides this below)
      if (c._trafficStep && c._trafficStep.on) takeBack(c);          // (the piece it rolled on by itself since its last step: the step does it exactly)
      /* A CHAINED-DOWN LOAD HAS NO GROUND UNDER IT. This pass runs at 37 and
         vehicle_hold.js writes strapped freight at 12.7, so anything this loop
         does to a latched car is the LAST word — and what it does to a car with
         no `road` is parkSeat(), which re-seats it on the TERRAIN. Measured
         before the guard: a car driven into a trailer sat on the tarmac under
         the truck for exactly as long as the truck stood still, and slid along
         the road when it moved. `_heldBy` is the hold's own back-pointer, so
         there is nothing to keep in sync. */
      if (c._heldBy) continue;
      /* A CAR NOBODY IS STEERING NEEDS NO LANE. The wreck branch below is the
         only driverless-motion path this file owns — it bleeds speed, slides
         the real lateral momentum on the real surface, collides with buildings
         and settles as abandoned — and `c.ai && c.road` locked it out of
         exactly the car that needs it most: the one you have just thrown
         yourself out of, which by construction has neither (driving clears the
         AI flag, promotion clears the lane). Measured before this line: a car
         bailed from at 26 m/s stopped dead on the frame the door opened.
         `_runaway` is set in ONE place — city/passengerseat.js's jump — so no
         existing traffic case changes shape. */
      /* A CAR THAT HAS BEEN HIT IS NOBODY'S until it has come to rest: traffic,
         a parked car, a police unit, a roadblock, a burnt-out shell. */
      if (c._crash && c._crash.on && !c.player && !c._disaster && (!c.dead || c._husk)) { slideCar(c, baseDt, A); continue; }
      const knockable = !c.ai && !c.player && !c.dead && (c._propParked || c._playerLeft || c.abandoned);
      const runaway = c.wreckT > 0 && (c._runaway === true || knockable);
      const routeActive = !!(c.ai && (c._routeDrive || (c.npcDriver && c.roadRageTarget)));
      if (c.player || c.dead || (!runaway && !routeActive && (!c.ai || !c.road))) {
        if (!c.player && !c.dead) {
          // a parked car is not moving: drop whatever velocity the last shove
          // wrote, or carVel keeps reporting it and every later contact reads
          // a phantom closing speed (the "cars crash into a parked car" jitter)
          if (knockable && (c.v || c.vx || c.vz)) { c.v = 0; c.vx = 0; c.vz = 0; }
          // settled = parkSeat's own cache says nothing moved since last frame.
          // A settled parked car 60m+ from the camera is completely inert, so
          // its ~20-node subtree keeps last frame's world matrices — stamp it
          // and core/matrixskip.js skips the recompose (this was most of the
          // car half of the render matrix walk: parked cars vastly outnumber
          // traffic). Near cars stay live for door/entry/impact animation.
          const settled = c._parkX === c.pos.x && c._parkZ === c.pos.z && c._parkH === c.heading;
          parkSeat(c);
          if (settled && c.group) {
            if (((_vframe + _ci) & 7) === 0) {
              const pdx = c.pos.x - camx, pdz = c.pos.z - camz, pd2 = pdx * pdx + pdz * pdz;
              const pdy = c.group.position.y - CBZ.camera.position.y;
              const pd3 = pd2 + pdy * pdy;
              if ((pd3 > SLEEP_D2 && pd3 > sleepAt2(c) || pd3 > 3600 && pd3 > bodyD2(c)) && sleepable(c)) { sleepCar(c); continue; }      // (nobody's is under 60 m)
              // the proxy band is measured from the EYE (carinstances.js re-checks it in 3D)
              const highIndoorPhone = CBZ.deviceClass === "phone" && Math.abs(pdy) > 35 && !(CBZ.player && CBZ.player._aircraft);
              if (!c._deferred && !highIndoorPhone && pd3 > PROXY_IN2 && sleepable(c) && CBZ.carInstances && CBZ.carInstances.acquire(c)) continue;
              c._parkFarHold = pd2 > 3600;
              if (c._parkFarHold && CBZ.CONFIG.CAR_MATRIX_HOLD !== false) c.group._cbzMatrixOwnedFrame = CBZ._matrixOwnStamp;
            } else if (c._parkFarHold && CBZ.CONFIG.CAR_MATRIX_HOLD !== false) {
              c.group._cbzMatrixOwnedFrame = CBZ._matrixOwnStamp;
            }
          }
        }
        continue;
      }
      // off-screen, non-critical cars: skip 2 of every 3 frames, banking dt so
      // they still cover the same ground when they do tick.
      const _cdx = c.pos.x - camx, _cdz = c.pos.z - camz;
      // a DEAD driver at the wheel must be handled EVERY frame (eject + wreck), or
      // the far-car LOD skip below ghost-drives the corpse until its slice comes up.
      const _critical = c.turning || c.wreckT > 0 || (c.npcWanted | 0) >= 1 || c.pullover || c.roadRageTarget || c._routeDrive || c.abandoned || (c.npcDriver && c.npcDriver.dead);
      let _farCar = (_cdx * _cdx + _cdz * _cdz) > FARCAR_D2;
      if (_farCar && _remN) {
        for (let _ri = 0; _ri < _remN; _ri++) {
          const _rr = _vRemotes[_ri], _rq = _rr && (_rr.pos || (_rr.group && _rr.group.position));
          if (!_rq) continue;
          const _rdx = c.pos.x - _rq.x, _rdz = c.pos.z - _rq.z;
          if (_rdx * _rdx + _rdz * _rdz <= FARCAR_D2) { _farCar = false; break; }
        }
      }
      if (!_critical && _farCar) {
        if (c._vsl == null) c._vsl = (_vslice++ & 7);
        c._acc = (c._acc || 0) + baseDt;
        // PERF: default far-car stride is 3 (unchanged at Balanced+); Fastest/Fast
        // skip far cars even more often — same reasoning as the ped move() throttle
        // above, invisible traffic doesn't need per-frame simulation.
        const _q = CBZ.qualityLevel == null ? 4 : CBZ.qualityLevel;
        // (one of the many on a full highway, drawn by his far form two hundred metres off: a quarter of a second between two thoughts)
        const farStride = c._rush && c._deferred && baseDt < 0.034 && _cdx * _cdx + _cdz * _cdz > 40000 ? 8 : _q === 0 ? 6 : _q === 1 ? 5 : 4;
        if ((_vframe + c._vsl) % farStride !== 0) {
          // NOTHING about this car changes on a skipped frame — the stride
          // above is the guarantee — so its ~20-node subtree's world matrices
          // are still exactly right. Stamp it so core/matrixskip.js skips the
          // recompose too (the stamp expires next frame by construction; the
          // frame the car actually ticks it moves and is left unstamped).
          // ?cfg_CAR_MATRIX_HOLD=0 reverts.
          // ...IF IT STANDS, OR NOBODY SEES IT. A car that drives was held here for four to six frames and then
          // set a metre and a half on: at a hundred metres on a phone every car in the street moved in jerks.
          // Its driver thinks at this pace; the car rolls on every frame (rollOn).
          if (rollOn(c, baseDt)) continue;
          if (CBZ.CONFIG.CAR_MATRIX_HOLD !== false && c.group) c.group._cbzMatrixOwnedFrame = CBZ._matrixOwnStamp;
          continue;     // skipped this frame
        }
        dt = c._acc; c._acc = 0;                         // catch-up step
        rollFrom(c, dt);
      }
      // DRIVER SHOT DEAD AT THE WHEEL (cops / gunfire): the car careens to a
      // stop with nobody on the pedals. A real body in the seat STAYS there,
      // slumped where the round put it (npclife syncAttached poses it); only a
      // driver with no seat of his own (a carjacker, a scripted rider) drops out.
      if (c.npcDriver && c.npcDriver.dead) {
        if (occCorpseStays(c, c.npcDriver)) { c.npcDriver = null; c._occOwnsDriver = false; }
        else ejectNpcDriver(c);
        nobodyDrives(c);
      }
      // NOBODY AT THE WHEEL (thrown out of it, shot, a burst tyre), or a driver
      // still shaken: it goes where it is going until it stops
      if (c.wreckT > 0) { slideCar(c, dt, A); continue; }
      if (!A) continue;                  // lanes, signals and the grid below need a street world
      if (c.playerHitCD > 0) c.playerHitCD = Math.max(0, c.playerHitCD - dt);
      if (c.npcDriver && c.roadRageTarget && advanceRoadRage(c, dt, A)) continue;
      if (c._routeDrive && stepRouteDrive(c, dt, A)) continue;
      if (!c.road) {
        if (!snapCarToRoad(c)) {
          c.v *= Math.pow(0.08, dt);
          c.vx = Math.sin(c.heading) * c.v; c.vz = Math.cos(c.heading) * c.v;
          c.pos.x += c.vx * dt; c.pos.z += c.vz * dt;
          collideVehicle(c);
          seatCar(c, dt);
          rollWheels(c, dt);
          continue;
        }
      }
      if (c.ranRedCD > 0) c.ranRedCD -= dt;
      if (c.turnCD > 0) c.turnCD -= dt;

      // nobody at the wheel: he is out on the road (city/roadsense.js), his car waits for him
      if (c._drvOut) { c.v = 0; c.vx = 0; c.vz = 0; c.turning = false; seatCar(c, dt); setBrake(c, carShown(c)); continue; }
      // turning round in the street, there being no way on
      if (c._uturn && CBZ.road) { if (CBZ.road.stepTurn(c, dt)) { seatCar(c, dt); rollWheels(c, dt); const ux = c.pos.x - CBZ.camera.position.x, uz = c.pos.z - CBZ.camera.position.z; moverVis(c, ux * ux + uz * uz); setBrake(c, false); continue; } }

      // ---- mid-turn: arc smoothly through the intersection (no snap) ----
      if (c.turning) {
        const TP = c.turning;
        let tv = Math.min(c.baseV, TP.vMax ? TP.vMax * Math.sqrt(c._mul || 1) : cornerV(c));   // ease off to corner (a slip ramp carries its own)
        if (TP.vs) { const v1 = TP.vs[TP.seg + 1]; tv = Math.min(tv, Math.sqrt((v1 * v1 + 3 * Math.max(0, TP.cum[TP.seg + 1] - TP.t * TP.len)) * (c._mul || 1))); }
        // yield mid-arc: don't sweep the turn into a car crossing the box
        const blk = carAhead(c);
        // (a long curve is a road: he follows the one before him, and stops behind him)
        const queue = blk && TP.poly && blk.car && Math.cos((blk.car.heading || 0) - c.heading) > 0.5;
        if (queue) tv = Math.min(tv, blk.v + Math.sqrt(6 * Math.max(0, blk.gap - 2)));
        else if (blk && blk.gap < 5) tv = Math.min(tv, Math.max(0.8, blk.v * 0.5));
        const inWay = CBZ.road ? CBZ.road.way(c) : null; if (inWay) tv = Math.min(tv, inWay.cap);
        c.v += Math.max(-(2 + 8 * (c._mul || 1)) * dt, Math.min(6 * dt, tv - c.v));
        c.v = Math.max(inWay || queue ? 0 : 0.8, c.v);
        const T0 = c.turning; if (CBZ.road) { CBZ.road.skirt(c, dt); if (T0.offX != null) { c.pos.x -= T0.offX; c.pos.z -= T0.offZ; } }
        advanceTurn(c, dt);
        if (T0.off) { const os = Math.sin(c.heading), ok = Math.cos(c.heading); T0.offX = ok * T0.off; T0.offZ = -os * T0.off; c.pos.x += T0.offX; c.pos.z += T0.offZ; }
        c.vx = Math.sin(c.heading) * c.v; c.vz = Math.cos(c.heading) * c.v;   // see the lane branch
        seatCar(c, dt);
        rollWheels(c, dt);
        if (c.v > 9 && (c.reckless || c.pullover === 4)) runOver(c, c.v);
        const tdx = c.pos.x - CBZ.camera.position.x, tdz = c.pos.z - CBZ.camera.position.z;
        moverVis(c, tdx * tdx + tdz * tdz);
        setBrake(c, carShown(c) && tv < c.v - 0.4);   // easing off into the corner
        continue;
      }
      const r = c.road;

      // ---- GUNFIRE: floor it away, or stop and bail if it is right ahead ----
      let panicking = false, panicStop = false;
      if (panicsAtGunfire(c)) {
        const si = scareAt(c.pos.x, c.pos.z);
        if (si >= 0) {
          if (!(c._panicT > 0)) c._panicWait = 0;
          c._panicT = Math.max(c._panicT || 0, 5 + rng() * 3);
          c._panicX = scX[si]; c._panicZ = scZ[si];
        }
        if (c._panicT > 0) {
          c._panicT -= dt;
          if (c._panicT <= 0) c._panicBailed = false;    // calm again: the next scare is a new decision
          panicking = true;
          const fx = r.vertical ? 0 : c.dirSign, fz = r.vertical ? c.dirSign : 0;
          const ex = c._panicX - c.pos.x, ez = c._panicZ - c.pos.z;
          const ahead = ex * fx + ez * fz, d2 = ex * ex + ez * ez;
          // the shooting is in FRONT of me and close: do not drive into it
          panicStop = ahead > 0 && d2 < 22 * 22;
          // stuck (stopped for it, or boxed in a queue) near the shooting: get
          // out. Only near the player: the bodies have to be real to run.
          c._panicWait = c.v < 1.2 ? (c._panicWait || 0) + dt : 0;
          if (c._panicWait > 0.6 && d2 < 30 * 30 && !c._panicBailed) {
            const pdx = c.pos.x - CBZ.player.pos.x, pdz = c.pos.z - CBZ.player.pos.z;
            if (pdx * pdx + pdz * pdz < 45 * 45 && occSoon(c)) {
              c._panicBailed = true;                    // one decision per car, like a jack
              if (occBail(c, c._panicX, c._panicZ) && !c.ai) { seatCar(c, dt); continue; }
            }
          }
        }
      }

      // ---- A PLACE NOBODY DRIVES INTO (city/law.js: a bomb fell there, a house came down): he sees it over the bonnet, brakes,
      //      and turns round in the street. The ones after him too, for minutes.
      if (!panicStop && !c.reckless && !c._emergency && !c._patrolCar && !c.turning && CBZ.cityDreadAt && (c.turnCD || 0) <= 0 && r.district !== "highway") {
        const fx = r.vertical ? 0 : c.dirSign, fz = r.vertical ? c.dirSign : 0, look = 16 + (c.v || 0) * 1.6;
        if (CBZ.cityDreadAt(c.pos.x + fx * look, c.pos.z + fz * look, _dread) && _dread.kind === "blast") {
          const ex = _dread.x - c.pos.x, ez = _dread.z - c.pos.z;
          if (ex * fx + ez * fz > 0 && Math.abs(ex * fz - ez * fx) < 24) {                    // (it lies on his way, not a street over)
            if (ex * ex + ez * ez < 70 * 70) panicStop = true;
            if ((c.v || 0) < 1.5 && CBZ.road && CBZ.road.canTurn && !r.oneWay && !c._uturn && carShown(c) && CBZ.road.canTurn(c)) { CBZ.road.turn(c); seatCar(c, dt); continue; }
          }
        }
      }
      // ---- desired speed: cruise, modulated by lights, following, stops ----
      const mul = c._mul = CBZ.ground ? CBZ.ground.pace(c) : 1, calm = c.reckless ? 0.6 + 0.4 * mul : 0.42 + 0.58 * mul;      // how fast he dares, here and in this weather
      let target = panicStop ? 0 : (panicking ? c.baseV * 1.6 : c.baseV) * calm;
      // IDM_V2 collects the frame's most restrictive constraint as an
      // ACCELERATION rather than as a speed cap (see the block above idmAccel).
      // Each hazard below folds its own virtual-leader term in with Math.min;
      // the FREE-ROAD term is evaluated last, at the integrator, because the
      // desired speed itself can still change (a car that starts fleeing wants
      // to exceed its cruise, and a free term pinned to cruise would cap it).
      const useIdm = IDM_ON();
      let idmA = 1e9;                    // most restrictive hazard so far
      // a tight bend of the road ahead (highwaynet.js says how fast each can be taken): slower before it, not in it
      if (r.district === "highway" && CBZ.roadBendFor) { const e = CBZ.roadBendFor(r, c.dirSign), d = e && e.v < 28 ? (e.along - (r.vertical ? c.pos.z : c.pos.x)) * c.dirSign : -1; if (d > 0 && d < 300) target = Math.min(target, Math.sqrt(e.v * e.v + 4 * d)); }
      let idmDesired = target;           // v0 for the free-road term (a panicked driver floors it)

      // red-light stop (calm drivers; the reckless gamble on it). HIGHWAY +
      // arterial roads (the new mini-city/island network) have NO city-grid
      // intersection, so nearestIntersection can return null — treat that as
      // "no signal ahead" (open highway) instead of dereferencing undefined.
      let it = A.nearestIntersection(c.pos.x, c.pos.z);
      // an island town has no signal grid at all: every junction is a derived one
      const offGrid = !!A.noGrid || c.pos.x < gridX0 || c.pos.x > gridX1 || c.pos.z < gridZ0 || c.pos.z > gridZ1;
      // Off the grid, the clamped edge intersection only counts when this car's
      // road actually runs through it (a road leaving downtown on a grid line).
      // A car kilometres away whose along-coordinate happened to match an edge
      // intersection used to stop for that phantom red light.
      // (nor one out of sight along it: on the Frontier's two long highways the edge of Juniper's grid was
      // "the next junction" for forty kilometres, and nobody on them ever saw a crossing in another town)
      if (offGrid && it && ((r.vertical ? Math.abs(it.x - c.pos.x) : Math.abs(it.z - c.pos.z)) > A.ROAD || (r.vertical ? Math.abs(it.z - c.pos.z) : Math.abs(it.x - c.pos.x)) > 70)) it = null;
      // ...and there, the junction under the car is the derived one — but only
      // one THIS road is part of (a flyover or a parallel record is not ours).
      // Bucketed lookup (roadrules.js), so per car per frame is cheap.
      /* HE LOOKS FOR THE NEXT CROSSING at every fourth thought, not in every fourth picture: whoever is a way off thinks only
         every fourth or eighth picture himself, and if the two did not fall together he never looked at all. Three
         in four of them drove through every crossing without asking anybody. (Far off, every thought is a look.) */
      const looks = _farCar && !_critical || ((c._thinks = (c._thinks | 0) + 1) & 3) === 0;
      let offJ = null;
      if (offGrid && !it && CBZ.roadJunctionAt) {
        if (c._offJR === r && c._offJ === null && !looks) {
          offJ = null;
        } else {
          const J = CBZ.roadJunctionAt(c.pos.x, c.pos.z, 0);
          offJ = (J && ofRoad(J, r)) ? J : null;
          c._offJ = offJ; c._offJR = r;
        }
      }
      const distToInt = !it ? 1e9 : (r.vertical ? (it.z - c.pos.z) * c.dirSign : (it.x - c.pos.x) * c.dirSign);
      const red = !(it && it.noSignal) && CBZ.cityIsRed(r.vertical);   // (a bend has no lights)
      const stopGap = TR().stopGap || 6.5;
      // calm drivers ANTICIPATE the red — ease to a smooth stop at the line from
      // further out (reads clearly as obeying the signal). Reckless ones gamble.
      // WHERE THE STOP LINE ACTUALLY IS. `distToInt` is measured to the
      // junction's CENTRE, and 1.6 m short of a centre is ~7.4 m INSIDE an 18 m
      // box — cars were halting in the middle of the crossing. Nobody noticed
      // while a junction was an unmarked square; now that props.js paints a
      // real stop bar and crosswalk there, the paint said one thing and the
      // traffic did another. Derived from the junction's own geometry (half
      // widths + corner return + crosswalk + the MUTCD 1.2 m setback), so it
      // is right on an 18 m street and a 12 m town lane without a second
      // number. Degrade-safe: no junction record, or the street work reverted,
      // and it falls back to the old 1.6.
      //
      // AND THE BUMPER, NOT THE CENTRE, GOES TO THE LINE. `distToInt` is the
      // car's CENTRE, and the stop point used to be the bar itself, so a
      // stopped car's bonnet (half a car, ~2.3 m) hung over the bar and into
      // the crosswalk. The stop point is now the bar's APPROACH edge (the
      // painted bar is 0.6 m deep on the grid, 0.45 m where props.js paints
      // it: 0.6 covers both) plus half this car's length plus a 0.2 m margin,
      // so the front bumper stops just behind the paint whatever the body.
      // The IDM term below settles at its jam gap s0 short of whatever point
      // it is given, so it is handed that point pushed s0 forward.
      const halfLen = ((c.dims && c.dims.length > 0) ? c.dims.length : 4.6) / 2;
      // (the bar clears the CROSSING street's own half width: the grid's
      // streets are not one width any more, world.js it.hx / it.hz)
      const hCross = it && it.hx != null ? (r.vertical ? it.hz : it.hx) : A.ROAD / 2;
      let stopBack = CBZ.cityStopPoint(hCross, Math.max(1.8, Math.min(3.0, 0.16 * A.ROAD)), halfLen);
      if (CBZ.roadJunctionAt && it) {
        let J = it._cbzJ;
        if (!it._cbzJDone) {
          it._cbzJDone = true;
          try { J = CBZ.roadJunctionAt(it.x, it.z) || null; } catch (e) { J = null; }
          it._cbzJ = J;
        }
        if (J) {
          const h = r.vertical ? J.hb : J.ha;
          const xw = Math.max(1.8, Math.min(3.0, 0.16 * 2 * (r.vertical ? J.ha : J.hb)));
          stopBack = CBZ.cityStopPoint(h, xw, halfLen);
        }
      }
      // the look-ahead is measured from the STOP POINT, not the junction
      // centre. It used to be stopGap + 5 + ... = 11.5 m at a standstill,
      // SHORTER than the old 13.7 m stop point: a car waiting at the line fell
      // out of the red branch, crept forward until it was back inside 11.5 m
      // and braked there, bonnet in the crosswalk. A car already past the bar
      // (distToInt below the stop point by more than a metre) clears the box
      // instead of stopping in it.
      // (and as far as he needs to stop from: at thirty miles an hour he saw the red twenty-six metres off its middle)
      const redLookahead = Math.max(Math.max(stopGap, stopBack) + 5 + Math.min(11, c.v * 0.75), stopBack + 4 + c.v * c.v / 5.5);
      // (it turned as he was all but over the bar: he goes on through and the others let him. He braked, could not
      // stop, and stood in the box of a street that had green)
      if (!red) c._greenAt = CBZ.now || 0;
      c._late = red && it != null && distToInt > 0 && c.v > 3 && (c._late === true || (distToInt - stopBack < c.v * c.v / 13 && (CBZ.now || 0) - (c._greenAt || -1e9) < 900));          // (just now: one that has been red for a while he has seen)
      if (red && !c._late && !panicking && distToInt > Math.max(1.2, stopBack - 1.0) && distToInt < redLookahead) {   // nobody waits for a light under fire
        if (!c.reckless || c.driver.aggr < 0.8) {
          target = Math.min(target, Math.max(0, (distToInt - stopBack) * 1.25));
          // IDM_V2: a red light is a STATIONARY VIRTUAL LEADER parked on the
          // stop line. This is the textbook treatment (SUMO does exactly this)
          // and it is strictly better than the linear speed ramp above,
          // because the same equation that makes a car follow smoothly now
          // makes it ARRIVE smoothly — decelerating hard while far and fast,
          // easing off as it settles, instead of tracking a ruler-straight
          // ramp down to the line.
          if (useIdm) idmA = Math.min(idmA, idmAccel(c.v, Math.max(0.5, c.baseV), Math.max(0.4, distToInt - stopBack + IDM.s0), c.v, c));
        }
      }

      // NOT ONTO A CROSSING HE CANNOT LEAVE (city/roadsense.js enter): it is full beyond, somebody
      // lies on it, or a siren is coming. He waits at the bar, whatever his light says.
      c._barred = null;
      if (it && CBZ.road && !panicking && distToInt > Math.max(1.2, stopBack - 1.0) && distToInt < Math.max(redLookahead, 30)) {
        const why = CBZ.road.enter(c, it, distToInt);
        if (why && !(c._round && why === "body")) {
          c._barred = why; target = Math.min(target, Math.max(0, (distToInt - stopBack) * 1.25));
          if (useIdm) idmA = Math.min(idmA, idmAccel(c.v, Math.max(0.5, c.baseV), Math.max(0.4, distToInt - stopBack + IDM.s0), c.v, c));
        }
      }

      // HIS WAY THROUGH THE CROSSING: he asks for it before he is at it (city/roadsense.js first), lights or
      // none. A green one says which street goes, not who of the two that face each other: whoever turned
      // left drove into the one coming, and the two stood locked in the box.
      const stopsAtRed = red && !c._late && it && distToInt > stopBack - 1 && (!c.reckless || c.driver.aggr < 0.8);
      if (!A.noGrid && !panicking && !stopsAtRed && CBZ.road && CBZ.roadJunctionAt && !(it && it.noSignal)) {
        const reach = 14 + c.v * c.v / 5; let J = it ? (distToInt > 0 && distToInt - stopBack < reach ? boxOf(A, it) : null) : offJ;
        if (!J && !it) {
          const _sameR = c._nextJR === r && c._nextJDir === c.dirSign;
          const _cj = _sameR ? c._nextJ : undefined;
          const _cjBar = _cj ? ((r.vertical ? _cj.z - c.pos.z : _cj.x - c.pos.x) * c.dirSign - (r.vertical ? _cj.hb : _cj.ha) - 1.4 - halfLen) : 0;
          if (_sameR && _cj !== undefined && !looks && (_cj === null || (_cjBar > 3 && _cjBar < reach + 13))) {
            J = _cj;
          } else {
            for (let s = 13; !J && s < reach + 13; s += 13) { const q = CBZ.roadJunctionAt(c.pos.x + (r.vertical ? 0 : c.dirSign * s), c.pos.z + (r.vertical ? c.dirSign * s : 0), 0); if (q && ofRoad(q, r)) J = q; }
            c._nextJ = J || null; c._nextJR = r; c._nextJDir = c.dirSign;
          }
        }
        const dJ = J ? (r.vertical ? J.z - c.pos.z : J.x - c.pos.x) * c.dirSign : -1, bar = !J ? 0 : it ? distToInt - stopBack : dJ - (r.vertical ? J.hb : J.ha) - 1.4 - halfLen;
        if (J && dJ > 0 && bar < reach) {
          if (!CBZ.road.first(c, J, planAt(c, A, J, dJ, offGrid), bar, null, !!it)) {
            target = Math.min(target, Math.max(0, bar * 1.25));
            if (useIdm) idmA = Math.min(idmA, idmAccel(c.v, Math.max(0.5, c.baseV), Math.max(0.4, bar + IDM.s0), c.v, c));
          }
        }
      }

      /* THE BACK LANE'S STOP SIGNS (world.js it.stop: the axis that stops).
         A car coming down the lane stops with its bumper at the bar, waits a
         beat, and pulls out when nothing on the street is coming at the
         junction or in it; the street's own traffic runs through. A reckless
         driver rolls it. The junction is remembered once passed (c._stopJ),
         and forgotten when the car is nearer another one. */
      if (c._stopJ && c._stopJ.stop && c._stopJ !== it) { c._stopJ = null; c._stopT = 0; }
      if (it && it.stop && !offGrid) {
        const minor = it.stop === "x" ? !r.vertical : !!r.vertical;
        if (minor && it !== c._stopJ && !panicking && (!c.reckless || c.driver.aggr < 0.8) && c.pullover !== 4) {
          if (distToInt > stopBack - 1.2 && distToInt < stopBack + 40) {
            target = Math.min(target, Math.max(0, (distToInt - stopBack) * 1.2));
            if (useIdm) idmA = Math.min(idmA, idmAccel(c.v, Math.max(0.5, c.baseV), Math.max(0.4, distToInt - stopBack + IDM.s0), c.v, c));
            if (c.v < 0.4 && distToInt - stopBack < 1.6) {
              c._stopT = (c._stopT || 0) + dt;
              if (c._stopT > 1.1 && stopJunctionClear(it, r, c)) { c._stopJ = it; c._stopT = 0; }
            }
          } else if (distToInt <= stopBack - 1.2) c._stopJ = it;     // already over the bar
        }
      }

      /* THE STOP SIGN. An island town (world/island_town.js) has no signals:
         every crossing is signed STOP (world/island_roads.js paints the bar
         and plants the sign). A calm driver comes to a full stop with his
         bumper at the bar, counts a beat, and goes; a reckless one rolls it. */
      if (A.noGrid && !panicking && CBZ.roadJunctionAt && (!c.reckless || c.driver.aggr < 0.8) && c.pullover !== 4) {
        const _sameSR = c._nextSR === r && c._nextSDir === c.dirSign;
        const _csj = _sameSR ? c._nextSJ : undefined;
        const _csjBar = _csj ? ((r.vertical ? _csj.z - c.pos.z : _csj.x - c.pos.x) * c.dirSign - (r.vertical ? _csj.hb : _csj.ha) - 1.6 - halfLen) : 0;
        let SJ;
        if (_sameSR && _csj !== undefined && !looks && (_csj === null || Math.abs(_csjBar) > 3)) {
          SJ = _csj;
        } else {
          const sfx = r.vertical ? 0 : c.dirSign, sfz = r.vertical ? c.dirSign : 0;
          SJ = CBZ.roadJunctionAt(c.pos.x + sfx * 13, c.pos.z + sfz * 13, 0) || null;
          c._nextSJ = SJ; c._nextSR = r; c._nextSDir = c.dirSign;
        }
        // (a signalled crossing is the lights' business, above)
        if (SJ && (SJ.a === r || SJ.b === r) && !(A.signalAt && A.signalAt(SJ.x, SJ.z))) {
          if (SJ !== c._stopJ) {
            const dJ = r.vertical ? (SJ.z - c.pos.z) * c.dirSign : (SJ.x - c.pos.x) * c.dirSign;
            const stopAt = (r.vertical ? SJ.hb : SJ.ha) + 1.6 + halfLen;
            if (dJ > stopAt - 1.2) {
              target = Math.min(target, Math.max(0, (dJ - stopAt) * 1.2));
              if (useIdm) idmA = Math.min(idmA, idmAccel(c.v, Math.max(0.5, c.baseV), Math.max(0.4, dJ - stopAt + IDM.s0), c.v, c));
              if (c.v < 0.4 && dJ - stopAt < 1.6) { c._stopT = (c._stopT || 0) + dt; if (c._stopT > 1.1) { c._stopJ = SJ; c._stopT = 0; } }
            } else c._stopJ = SJ;              // already over the bar: this one is behind him
          }
        } else if (c._stopJ) { c._stopJ = null; c._stopT = 0; }
      }

      // Car-following. THE LEADER GAP AND CLOSING RATE ARE THE SAME TWO
      // NUMBERS EITHER WAY — what changed is what we do with them (see
      // idmAccel). The legacy arm is the original speed-cap heuristic; it
      // braked on a threshold (`gap < follow`) and so did nothing at all until
      // the gap was already short, which is what produced the concertina of
      // cars alternately coasting and stamping on the brakes. IDM's braking
      // term is continuous — it is always a little bit on — so a queue
      // compresses and releases smoothly and stop-and-go waves damp out
      // instead of amplifying.
      const ahead = carAhead(c);
      if (ahead) {
        const gap = ahead.gap;
        if (c._round && c._round.car === ahead.car) target = Math.min(target, gap > 0.5 ? 1.6 : 0);      // (he is steering out from behind it)
        else if (useIdm) {
          idmA = Math.min(idmA, idmAccel(c.v, Math.max(0.5, c.baseV), Math.max(0.3, gap), c.v - ahead.v, c));
        } else {
          const staticGap = Math.max(2.4, (TR().follow || 8) * 0.45);
          const headway = c.reckless ? 0.3 : (c.driver.aggr < 0.25 ? 0.9 : 0.62);
          const follow = staticGap + c.v * headway;
          if (gap < follow) target = Math.min(target, Math.max(0, ahead.v * (gap < follow * 0.4 ? 0.3 : 0.85)));
        }
      }

      // a signalled pull-over: comply (stop) unless fleeing
      if (c.pullover === 1) { if (c.driver.aggr >= 0.6 || c.npcWanted >= 1) { startFlee(c); } else { c.pullover = 2; } }
      if (c.pullover === 2 || c.pullover === 3) {
        target = 0;
        const enf = copNear(c.pos.x, c.pos.z, 7);
        if (enf) { c.pullover = 3; c.stopT += dt; if (c.stopT > 3) { c.pullover = 0; c.stopT = 0; CBZ.city && CBZ.city.note("" + (c.model ? c.model.name : "Driver") + " ticketed", 0.8); } }
        else { c.stopT += dt; if (c.stopT > 6) { c.pullover = 0; c.stopT = 0; } }   // no cop showed — drive on
      }
      if (c.pullover === 4) {
        target = c.baseV * 1.15; idmDesired = target;              // fleeing flat-out
        c.fleeT -= dt;
        if (c.fleeT <= 0) { c.pullover = 0; c.npcWanted = 0; c.stopT = 0; }   // lost them
      }
      // SOMEBODY IS AT MY DOOR (city/pullout.js): the driver either sits
      // frozen with his foot on the brake, or floors it before the hand lands
      if (c._pullHoldT > 0) { c._pullHoldT -= dt; target = 0; }
      if (c._pullFleeT > 0) { c._pullFleeT -= dt; target = Math.max(target, c.baseV * 1.5); idmDesired = target; }

      // SOMEBODY IN HIS WAY, standing or lying (city/roadsense.js: one sense and one rule for
      // everything that drives): one more thing to stop before, as the car ahead is
      const RS = CBZ.road, W = RS ? RS.way(c) : null;
      if (W) { if (useIdm) idmA = Math.min(idmA, idmAccel(c.v, Math.max(0.5, c.baseV), Math.max(0.3, W.d - W.gap + IDM.s0), c.v, c)); target = Math.min(target, W.cap); if (c._round && W.cap > 0) { idmA = 1; } }
      if (RS && r) {
        // round something: slowly. Somebody else's turn on a narrow stretch: he waits before it. A siren: to the kerb
        if (c._round) target = Math.min(target, RS.pace(c));
        const hd = RS.hold(c); if (hd != null) { if (useIdm) idmA = Math.min(idmA, idmAccel(c.v, Math.max(0.5, c.baseV), Math.max(0.3, hd + IDM.s0), c.v, c)); if (hd < 0.8) target = 0; }
        const Y = RS.yield(c); if (Y) { const l0 = r.vertical ? c.pos.x - r.x : c.pos.z - r.z; target = Math.min(target, Y.stop ? (Math.abs(Y.lat - l0) > 0.35 ? 2.6 : 0) : Y.go || 6); }
      }
      if ((c._knock && !c._goes) || c._standing || c._streetHandover) target = 0;             // (he has just touched somebody, or is out of his car)

      // HE IS GOING TO TURN THERE: off the gas in time, and into it at what the road holds
      if (!panicking && c.v > 5) {
        const node = distToInt < 48 && distToInt > 0 ? it : offJ, dN = !node ? 1e9 : node === it ? distToInt - (it.hx || A.ROAD / 2) : (r.vertical ? offJ.z - c.pos.z : offJ.x - c.pos.x) * c.dirSign - offJ.ha;
        if (node && dN > -1 && dN < 48 && !c._intActive) {
          if (c.destX == null || (Math.abs(c.destX - node.x) < 30 && Math.abs(c.destZ - node.z) < 30)) pickCarDest(c, A, offGrid);
          if (c._mustTurn || (c.turnCD <= dN / Math.max(4, c.v) && routeAt(c, node))) target = Math.min(target, easeTo(c, cornerV(c), dN));
        }
      }

      // ---- THE INTEGRATOR ---------------------------------------------------
      // Legacy: a symmetric clamp toward `target` — a bang-bang controller that
      // is either flat out or flat off, which is most of why traffic read as
      // robotic.
      // IDM_V2: BALLISTIC integration — v' = v + a·dt, then advance by the
      // AVERAGE of the old and new speed rather than by either one. This is not
      // a nicety: naive Euler under-integrates every braking step and leaves a
      // residual jitter that gets worse as the frame rate drops, and the
      // trapezoidal form costs one extra add. It is also what every serious
      // traffic simulator uses (SUMO included) in preference to both Euler and
      // RK4 — RK4's higher order buys nothing across the discrete events (lane
      // changes, turns) that a driving sim is full of.
      const vPrev = c.v;
      if (useIdm) {
        // THE FREE-ROAD TERM, evaluated now that the desired speed is final,
        // then the scariest hazard wins. This is just "obey whichever of the
        // open road, the leader, the red light and the body in the road gives
        // you the least acceleration".
        const acc = Math.min(idmA, idmAccel(c.v, Math.max(0.5, idmDesired), 1e6, 0, c));
        c.v = Math.max(0, c.v + acc * dt);
        // hard caps still win: a pull-over that says STOP means stop, and no
        // driver exceeds what the lights/peds block computed for them.
        const most = IDM.bMax * Math.min(1, 0.1 + 0.9 * (c._mul || 1));            // (nobody stops on snow as on a dry road)
        if (target <= 0.05) c.v = Math.max(0, Math.min(c.v, vPrev - most * dt));
        else if (c.v > target) c.v = Math.max(target, vPrev - most * dt);
      } else {
        const accel = (target > c.v ? 12 : 22) * (c.reckless ? 1.3 : 1);
        c.v += Math.max(-accel * dt, Math.min(accel * dt, target - c.v));
        c.v = Math.max(0, c.v);
      }

      // ---- JUNCTION DEADLOCK VALVE -----------------------------------------
      // The one failure class every source on traffic AI agrees is real and
      // that no shipped game has published a fix for: two cars each waiting for
      // the other inside a box, forever. A car that has been stopped INSIDE an
      // intersection long enough to be a bug rather than a queue is granted
      // right of way and forced to move. Cheap, unconditional, and it can only
      // ever unstick — it never creates a stop.
      // (off the grid the box is the derived junction's, when the car is in one)
      const jamD = it ? distToInt : (offJ ? (r.vertical ? offJ.z - c.pos.z : offJ.x - c.pos.x) * c.dirSign : 1e9);
      // (past the bar, that is: who waits at his red light is not in the box)
      const jamIn = it ? stopBack - 1.2 : offJ ? ((r.vertical ? offJ.hb : offJ.ha) || 9) + halfLen : 14;
      if (c.v < 0.35 && jamD > -14 && jamD < Math.min(14, jamIn)) {
        c._jamT = (c._jamT || 0) + dt;
        if (c._jamT > 3 && ahead && ahead.gap < 0.8 && Math.abs(ahead.car.v || 0) < 0.4 && CBZ.road) { c._backT = 1.8; c._jamT = 0; }
        if (c._jamT > 6 && !(ahead && ahead.gap < 0.8) && !(CBZ.road && (CBZ.road.way(c) || c._round || c._barred))) { c.v = Math.max(c.v, 2.2); if (!(CBZ.trafficFull && CBZ.trafficFull(c))) c._mustTurn = true; c._jamT = 0; }          // (never at somebody; and off a full highway nobody turns for it: one after the other swung across the lanes beside him)
      } else if (c._jamT) c._jamT = 0;

      // askew and nose to nose with something: a little way back, and he can swing in
      if (c.v < 0.15 && ahead && ahead.gap < 2.6 && Math.abs(ahead.car.v || 0) < 0.4 && Math.abs((r.vertical ? c.pos.x - r.x : c.pos.z - r.z) - c.lane) > 0.8 && !kerbed(c)) { c._askew = (c._askew || 0) + dt; if (c._askew > 2.5 && CBZ.road) { c._backT = 1.8; c._askew = 0; } } else c._askew = 0;
      // nose against somebody he wants round: five metres back, straight again, and out with more room (he stood before you for
      // as long as you did: a minute and more, with the street empty)
      if (c._round && W && W.p && !W.down && W.cap < 0.1 && c.v < 0.15 && !(c._backT > 0)) { c._noseT = (c._noseT || 0) + dt; if (c._noseT > 3.5) { c._backT = 4.6; c._backH = r.vertical ? (c.dirSign > 0 ? 0 : Math.PI) : (c.dirSign > 0 ? Math.PI / 2 : -Math.PI / 2); c._noseT = 0; } } else if (c._noseT) c._noseT = 0;
      if (c._backT > 0 && CBZ.road && CBZ.road.back(c, dt)) { seatCar(c, dt); const bx = c.pos.x - CBZ.camera.position.x, bz = c.pos.z - CBZ.camera.position.z; moverVis(c, bx * bx + bz * bz); setBrake(c, true); continue; }

      // ---- advance along the road ----
      const moveAxisZ = r.vertical;
      // ballistic position update: average of the two speeds across the step
      const vAdv = useIdm ? (vPrev + c.v) * 0.5 : c.v;

      // lane-keeping: EASE toward the lane line instead of pinning to it, so a
      // lane flip (overtake, U-turn, post-crash recovery) reads as a real
      // steered swerve, not a 4-metre sideways teleport. Reckless drivers WEAVE
      // (drunk/aggressive sway) within the lane so they read as bad drivers.
      const swayAmp = (c.reckless && !c._driveby) ? 0.35 : 0;
      let phaseRate = 0;
      if (swayAmp) { phaseRate = (1.6 + (c.driver.aggr - 0.6) * 1.4); c.swayPhase = (c.swayPhase || rng() * 6) + dt * phaseRate; }
      const sway = swayAmp ? Math.sin(c.swayPhase) * swayAmp : 0;
      const latNow = moveAxisZ ? c.pos.x - r.x : c.pos.z - r.z;
      // KEEP RIGHT as the baseline (lane-recover-right): a CALM, non-deviating
      // car whose lane offset somehow ended up on the WRONG side of the centre-
      // line (sign of c.lane ≠ sign of c.dirSign — e.g. a botched turn/U-turn
      // restore left it crossed over) is snapped back onto its proper right-hand
      // lane. We do NOT touch a car that is deliberately deviating — reckless
      // weavers, an active road-rage pass (_rageT, including the reckless
      // oncoming chicken-pass), a car mid-turn, or one pulling over — those OWN
      // their lane this frame. WHY: right-hand driving is the law of the road;
      // recklessness is the deviation ON TOP, not the default.
      if ((!c.reckless || c._driveby) && (c._rageT || 0) <= 0 && !c._round && !kerbed(c) && !c.turning && !c.pullover && !c.roadRageTarget) {
        const want = laneOffset(r, c.dirSign, c.laneIdx != null ? c.laneIdx : 0);
        if (c.lane * want < 0 || Math.abs(c.lane) < 0.2) c.lane = want;   // crossed over (or zeroed) → back to the right
      }
      const kerb = CBZ.road ? CBZ.road.yield(c) : null, latWant = kerb ? kerb.lat : c.lane + sway;
      /* HE STEERS. Where his nose points he goes, and it comes round no faster than a car turns: a
         circle of five metres, three and a quarter where he has to get round something, and no more
         sideways pull than his passengers would stand. The lane only says which way he would rather
         point it. (He was pushed to his line at 2.2 m/s and more, standing or not, and the nose was
         read off that push: whoever stood beside his line slid across the road on the spot, and every
         nose jumped, by 7 to 55 degrees in one frame, as a turn ended or a lane changed.) */
      const tight = !!(c._round || kerb), laneH = moveAxisZ ? (c.dirSign > 0 ? 0 : Math.PI) : (c.dirSign > 0 ? Math.PI / 2 : -Math.PI / 2), side = moveAxisZ ? c.dirSign : -c.dirSign;
      let nose = wrapPi(c.heading - laneH); if (Math.abs(nose) > 1.5) nose = Math.sign(nose) * Math.max(1.5, Math.abs(nose) - 1.6 * dt);      // (spun right round: he comes about, in a second and not at a stroke)
      const skew = tight || Math.abs(nose) > 0.5; if (skew && !tight && c.v > 3.5) c.v = Math.max(3.5, c.v - 6 * dt);        // (still across the road after a knock: slowly, till he is straight)
      const wide = !tight && Math.abs(latWant - latNow) > 4.6; if (wide && c.v > 6) c.v = Math.max(6, c.v - 5 * dt);           // (thrown off his road: slowly, and straight back across to it)
      const pull = wide ? 6 * Math.sign(latWant - latNow) : Math.max(-2.6, Math.min(2.6, (latWant - latNow) * (tight ? 2.2 : 1.25))), most_ = tight || wide ? 0.95 : c.reckless ? 0.36 : 0.3;
      const wantN = side * Math.max(-most_, Math.min(most_, Math.asin(Math.max(-1, Math.min(1, pull / Math.max(1.2, vAdv))))));
      const swing = Math.min(vAdv / (skew ? 3.25 : 5), (tight ? 6 : 4) / Math.max(1, vAdv)) * dt, nose1 = nose + Math.max(-swing, Math.min(swing, wantN - nose)), mid = (nose + nose1) / 2;
      const lat = latNow + side * Math.sin(mid) * vAdv * dt, go = c.dirSign * Math.cos(mid) * vAdv * dt;
      if (moveAxisZ) { c.pos.x = r.x + lat; c.pos.z += go; } else { c.pos.z = r.z + lat; c.pos.x += go; }
      c.heading = laneH + nose1;
      /* THE VELOCITY EVERYONE ELSE READS. carVel() (car-vs-car closing speed,
         carAhead's leader speed) trusts c.vx/c.vz whenever they are non-zero,
         and lane-following never wrote them: the last crash impulse or bump
         stayed frozen in them forever. A queued car carried a ghost 8 m/s, so
         its follower thought the leader was driving off and rear-ended it,
         and every nudge in a jam scored as a fresh crash. Written every frame
         from the motion this branch actually produced. */
      c.vx = Math.sin(c.heading) * c.v; c.vz = Math.cos(c.heading) * c.v;

      // crossing the intersection: ran-a-red check + ONE committed route choice
      // per box (the old per-frame coin-flip re-rolled every frame a car sat in
      // the intersection — most cars turned at almost every corner, so traffic
      // read as aimless wandering instead of people going somewhere).
      const insideInt = it != null && Math.abs(c.pos.x - it.x) < (it.hx || A.ROAD / 2) + 0.5 && Math.abs(c.pos.z - it.z) < (it.hz || A.ROAD / 2) + 0.5;
      if (c._late) c._through = true; else if (!insideInt) c._through = false;
      if (insideInt && red && !c._through && c.ranRedCD <= 0 && c.v > 4) {
        c.ranRedCD = 3; ranRed(c);
      }
      // off-grid: inside the box of a derived junction on this road (no signal
      // heads out there, so no red-light test — just the route choice)
      const insideJ = !insideInt && offJ != null &&
        Math.abs(c.pos.x - offJ.x) < offJ.ha + 0.5 && Math.abs(c.pos.z - offJ.z) < offJ.hb + 0.5;
      if ((insideInt || insideJ) && !c._intActive) {
        c._intActive = true;
        const node = insideInt ? it : offJ;
        // METHOD (PROCGEN.md #4): purposeful routing, not a coin flip. Every
        // ambient car carries a destination intersection; at each box it
        // turns exactly when turning reduces the remaining Manhattan
        // distance (the grid staircase citynav uses for peds). On arrival it
        // picks a fresh destination and drives on — traffic goes SOMEWHERE.
        if (c.destX == null || (Math.abs(c.destX - node.x) < 30 && Math.abs(c.destZ - node.z) < 30)) pickCarDest(c, A, offGrid);
        const plan = c._plan && c._plan.J === (insideJ ? offJ : it._bx) ? c._plan : null;      // (the way he has asked for is the way he goes)
        const wantTurn = plan ? plan.turn : !!routeAt(c, node), prefDir = plan ? plan.dir : _rt.dir;
        if (plan ? plan.turn : c.v > 1 && (c._mustTurn || (c.turnCD <= 0 && wantTurn))) {
          beginTurn(c, node, A, prefDir, insideJ ? offJ : null);
          if (c.turning) c._mustTurn = false;
        }
      } else if (!insideInt && !insideJ && c._intActive) { c._intActive = false; c._plan = null; }

      // an interchange slip ramp starting here (highways only; cheap reject)
      if (r.district === "highway" && !c.turning && !c.pullover && !c.roadRageTarget && trySlip(c, r, moveAxisZ)) {
        seatCar(c, dt);
        continue;
      }
      // a highway bend starting here (highwaynet.js): the curve is the road
      if (r.district === "highway" && !c.turning && !c.pullover && !c.roadRageTarget && takeBend(c, r, moveAxisZ)) {
        seatCar(c, dt);
        continue;
      }

      // approaching the end of the road: commit to turning off at the next
      // intersection; if there is none left, U-TURN at the dead end (swing into
      // the opposite lane and head back) — never teleport-wrap across the map.
      // (round while there is asphalt under his whole swing, not at the last metre: city/roadrules.js roadEndRoom)
      const along = moveAxisZ ? (c.pos.z - r.z) * c.dirSign : (c.pos.x - r.x) * c.dirSign;
      const lim = r.len / 2 - (r.len / 2 - along < 50 && CBZ.roadEndRoom ? CBZ.roadEndRoom(r, c.dirSign) : 2);
      // ...unless the street simply CARRIES ON: a record laid end to end with
      // this one on the same line (the metro splits every arterial where it
      // bridges a freeway). Then there is nothing to turn off for — the car
      // drives across the seam onto the next record, same lane index.
      const cont = (lim - along < 26 && CBZ.roadContinuation) ? CBZ.roadContinuation(r, c.dirSign) : null;
      // (nor where it bends: the curve begins two metres on, and is taken above)
      const bends = !cont && lim - along < 26 && r.district === "highway" && CBZ.roadBendFor ? CBZ.roadBendFor(r, c.dirSign) : null;
      const curve = !!bends && (bends.along - (moveAxisZ ? c.pos.z : c.pos.x)) * c.dirSign > (bends.own ? -12 : -30);
      if (lim - along < 26 && !cont && !curve) c._mustTurn = true;
      if (curve && along > lim) c._mustTurn = false;
      else if (along > lim && cont) {
        c.road = cont;
        c.lane = laneOffset(cont, c.dirSign, c.laneIdx != null ? c.laneIdx : 0);
        c._mustTurn = false; c._intActive = false;
      } else if (along > lim && CBZ.road && !r.oneWay && !c._uturn && carShown(c)) {
        CBZ.road.turn(c);                       // round on an arc, where somebody may be looking (city/roadsense.js)
      } else if (along > lim) {
        c.dirSign *= -1;
        c.lane = -c.lane;                       // back onto the right-hand side
        c.heading = moveAxisZ ? (c.dirSign > 0 ? 0 : Math.PI) : (c.dirSign > 0 ? Math.PI / 2 : -Math.PI / 2);
        c.v = Math.min(c.v, 4);                 // a U-turn is taken slow
        c._mustTurn = false;
      }

      // fleeing suspect caught: a cop right on it ends the chase, by
      // pulling the driver out (city/pullout.js) once the car is stopped
      if (c.pullover === 4) {
        const cop = copNear(c.pos.x, c.pos.z, CBZ.pullOut ? 10 : 3.2);
        if (cop) busted(c, cop);
      }

      // VEH_COLLIDE_FIX: walls are walls for AI traffic too. Ordinary lane-
      // following historically never consulted CBZ.colliders at all — the lane
      // math kept cars clear of buildings only as long as nothing (a botched
      // turn restore, a resolveCars shove, a prop dropped in the road) pushed
      // them off the centerline; then they clipped straight through geometry
      // with zero reaction. Near the camera (where it's visible) resolve the
      // hull like every driven car; a real push bleeds speed so the car reads
      // as having hit the thing, and the lane-keep above steers it back out.
      if ((!CBZ.CONFIG || CBZ.CONFIG.VEH_COLLIDE_FIX !== false) &&
          (_cdx * _cdx + _cdz * _cdz) < 110 * 110 && c.v > 0.5) {
        const pushedAI = collideVehicle(c);
        /* A lane car that clips something glances off it: only the speed
           INTO the face goes (the impulse, projected back on its heading, since
           lane driving owns the steering and steers it back out). A square
           hit stops it; a brush along a kerb or a parked truck barely slows
           it — the old version scaled speed by push DEPTH, so a 5 cm rub cost
           10% and a deep square hit could keep 25%. */
        if (pushedAI > 0.01) {
          const slide = bump(c, dt, 0.1, 0.3, 0);
          if (slide && slide.vn > 0) {
            const hx = Math.sin(c.heading || 0), hz = Math.cos(c.heading || 0);
            c.v = Math.max(0, slide.vx * hx + slide.vz * hz);
            c.vx = hx * c.v; c.vz = hz * c.v;
          }
        }
      }

      // keep a carjacker's body riding with the car so cops chase the right spot
      seatCar(c, dt);
      rollWheels(c, dt);
      // any moving car hits whoever's in front of it — calm drivers braked
      // above so they rarely connect; reckless ones plow straight through.
      if (c.v > 5) runOver(c, c.v);
      // simple distance cull: cars far from the camera stop drawing
      const cdx = c.pos.x - CBZ.camera.position.x, cdz = c.pos.z - CBZ.camera.position.z;
      moverVis(c, cdx * cdx + cdz * cdz);
      // brake lights flare while the driver is shedding speed (red / queue /
      // ped ahead) or held stopped — only swapped for cars you can see.
      setBrake(c, carShown(c) && (target < c.v - 0.6 || (c.v < 0.45 && target < 0.6)));
    }
  });

  const myHalfW = (c) => (vehicleDims(c).width || 1.9) * 0.5;
  function kerbed(c) { return !!(CBZ.road && CBZ.road.yield(c)); }
  // nearest car directly ahead of `c` — scanned in c's OWN heading frame, so it
  // sees EVERYTHING in its path: the car it's following, cross traffic sweeping
  // the intersection, a car mid-turn, the player's dumped getaway car. The old
  // same-road-only check made drivers blind to anything not in their exact lane
  // record — they'd plow into crossing traffic and phase past parked obstacles.
  // carAhead's running best, shared by the grid scan and the full-scan fallback
  // so BOTH paths run byte-identical per-candidate math. _caTest(c,o,...) folds
  // one candidate `o` into the best-so-far and returns the new bumper gap.
  let _caBest = null, _caBg = 1e9, _caAlong = 0;
  /* ROUND A BEND WHOEVER IS AHEAD IS NOT IN FRONT OF THE NOSE. In a curve of sixty metres one saw him at sixteen, going fifty:
     every queue in it was run into. So he is measured along the curve, if he is on it (or past it) in the same lane; and he
     of the next lane, who is in front of the nose, is not ahead. -> metres, 1e9 for one of another lane, -1 not on it */
  let _caCurve = null, _caTo = 0;
  function curveOf(c, look) {
    _caCurve = c.turning && c.turning.poly ? c.turning : null; _caTo = 0; if (_caCurve) return;
    const r = c.road; if (!r || r.district !== "highway" || c.turning || !CBZ.roadBendFor || r.len / 2 - ((r.vertical ? c.pos.z - r.z : c.pos.x - r.x) * c.dirSign) > 400) return;
    const e = CBZ.roadBendFor(r, c.dirSign), d = e && !e.own ? (e.along - (r.vertical ? c.pos.z : c.pos.x)) * c.dirSign : -1;
    if (d >= 0 && d < look) { _caCurve = e; _caTo = d; }
  }
  function onCurve(c, o) {
    const T = _caCurve, U = o.turning, mine = c.turning === T, X = mine ? T.road : T.exit, dir = mine ? T.dirSign : T.exitDir, idx = c.laneIdx | 0;
    if (o._crash && o._crash.on || o._round || c._round) return -1;
    if (U && U.poly) { if (U.road !== X || U.dirSign !== dir) return -1; if ((o.laneIdx | 0) !== idx) return 1e9; const a = mine ? T.len * (1 - T.t) - U.len * (1 - U.t) : _caTo + U.len * U.t; return a > 0 ? a : 1e9; }
    if (mine && o.road === X && o.dirSign === dir && (o.laneIdx | 0) === idx && !U) { const a = ((X.vertical ? o.pos.z - T.P2.z : o.pos.x - T.P2.x)) * dir; return a >= 0 ? T.len * (1 - T.t) + a : -1; }
    return -1;
  }
  function _caConsider(c, o, fx, fz, myHalf, look) {
    // `_husk` — a burnt-out wreck standing in the lane IS the car ahead. It is
    // `dead`, but traffic.js already knows what to do with a stationary
    // obstacle (its blockedT / `deadAhead` pull-around names exactly this
    // case), so letting the IDM see it is the whole fix — a queue forms, then
    // the queue goes round.
    if (o === c || (o.dead && !o._husk)) return;
    const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z;   // LIVE pos (same as old full scan)
    let along = _caCurve ? onCurve(c, o) : -1; const line = along >= 0;      // (round a bend: along the bend)
    if (!line) along = dx * fx + dz * fz;
    if (along <= 0 || along > look) return;
    const lat = line ? 0 : Math.abs(dx * fz - dz * fx);
    if (lat > (c._round || o._round ? Math.min(2.3, myHalfW(c) + vehicleDims(o).width * 0.5 + 0.12) : 2.3)) return;          // (one who steers past something sees how narrow it really is)
    if (!level(c, o)) return;
    const bumperGap = along - myHalf - vehicleDims(o).length * 0.5;
    if (bumperGap < _caBg) { _caBg = bumperGap; _caBest = o; _caAlong = along; }
  }
  function carAhead(c) {
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
    const myHalf = vehicleDims(c).length * 0.5;
    const look = 8 + Math.abs(c.v) * 1.1;          // speed-scaled lookahead
    _caBest = null; _caBg = 1e9; _caAlong = 0; curveOf(c, look);
    if (CARAHEAD_GRID && _carGrid) {
      // Visit only the cells the lookahead box can reach. Padding by `look` on
      // every side (floor/ceil over the radius — the standard variable-radius
      // hash query, same shape as CBZ.queryCollidersNear) guarantees we never
      // miss a candidate the old full scan would have found. A car only LOOKS
      // forward (along>0) but is bucketed by its centre, so a long obstacle
      // straddling a cell boundary just behind us must still be reachable — the
      // symmetric ±look box covers that with margin to spare.
      const gx0 = _carGrid.cellIndex(c.pos.x - look), gx1 = _carGrid.cellIndex(c.pos.x + look);
      const gz0 = _carGrid.cellIndex(c.pos.z - look), gz1 = _carGrid.cellIndex(c.pos.z + look);
      for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
        const cell = _carGrid.bucket(gx, gz); if (!cell) continue;
        for (let i = 0; i < cell.length; i++) _caConsider(c, cell[i], fx, fz, myHalf, look);
      }
    } else {
      // fallback (flag OFF / grid unavailable): the original whole-list scan.
      const cars = CBZ.cityCars;
      for (let i = 0; i < cars.length; i++) _caConsider(c, cars[i], fx, fz, myHalf, look);
    }
    const best = _caBest;
    _caBest = null;                // (a scratch, not a reference: it held the last car looked at, and its island, after both were gone)
    if (!best) return null;
    // how fast the obstacle is moving AWAY along our heading (crossing traffic
    // and oncoming cars project to ~0 → we brake instead of matching "speed")
    const ov = carVel(best);
    _caOut.v = Math.max(0, ov.x * fx + ov.z * fz);
    _caOut.gap = _caBg;
    _caOut.car = best;
    _caOut.along = _caAlong;
    return _caOut;
  }
  const _caOut = { v: 0, gap: 0, car: null, along: 0 };

  /* MAY A CAR AT A STOP SIGN PULL OUT? Nothing in the junction box, and
     nothing on the through street coming at it inside 30 m (about two
     seconds at the downtown's speeds). `it` the junction, `r` the waiting
     car's (minor) road. Read only by a car stopped at the bar. */
  function stopJunctionClear(it, r, c) {
    const bx = (it.hx || 9) + 2.5, bz = (it.hz || 9) + 2.5;
    const cars = CBZ.cityCars;
    for (let i = 0; i < cars.length; i++) {
      const o = cars[i];
      if (o === c || o.dead || !o.pos) continue;
      const dx = o.pos.x - it.x, dz = o.pos.z - it.z;
      if (Math.abs(dx) < bx && Math.abs(dz) < bz) {
        if ((o.v || 0) > 0.6 || o.turning) return false;       // something moving in the box
        continue;
      }
      const sp = Math.hypot(o.vx || 0, o.vz || 0) || Math.abs(o.v || 0);
      if (sp < 0.8) continue;                                     // parked or queued, not coming
      // on the through street: the other axis, within its own half width of the line
      if (r.vertical) {
        if (Math.abs(dz) > (it.hz || 9) + 0.5 || Math.abs(dx) > 30) continue;
        if (dx * (o.vx || 0) < 0) return false;                  // heading for the box
      } else {
        if (Math.abs(dx) > (it.hx || 9) + 0.5 || Math.abs(dz) > 30) continue;
        if (dz * (o.vz || 0) < 0) return false;
      }
    }
    return true;
  }

  // a fresh errand for an ambient car: a random far-ish intersection —
  // destination-driven turning replaces the old aimless 38% coin flip.
  function pickCarDest(c, A, offGrid) {
    // OFF THE GRID a destination is a real junction within a drive of here
    // (250 m .. 2.5 km), not a random downtown box kilometres away: a metro
    // car used to stair-step toward the downtown from every junction it met.
    if (offGrid && CBZ.roadJunctions) {
      const js = CBZ.roadJunctions();
      if (js && js.length) {
        let pick = null, alt = null;
        for (let k = 0; k < 8; k++) {
          const J = js[(rng() * js.length) | 0];
          const d = Math.hypot(J.x - c.pos.x, J.z - c.pos.z);
          if (CBZ.roadPointOpen && !CBZ.roadPointOpen(J.x, J.z)) continue;
          if (d < 250 || d > 2500) { if (!alt && d >= 60) alt = J; continue; }
          pick = J; break;
        }
        // (a sparse network with nothing in range: any other real junction —
        // always a box the car can arrive at, so it re-picks there)
        pick = pick || alt;
        if (pick) { c.destX = pick.x; c.destZ = pick.z; return; }
      }
    }
    const its = A.intersections;
    if (!its || !its.length) { c.destX = c.pos.x; c.destZ = c.pos.z; return; }
    let t = its[(rng() * its.length) | 0];
    // prefer somewhere actually worth driving to (2 tries for a far one)
    if (Math.hypot(t.x - c.pos.x, t.z - c.pos.z) < 90) t = its[(rng() * its.length) | 0];
    // ...and never AIM a car at a keep-out. The destination is what the
    // staircase router steers toward at every junction, so a destination
    // inside the airfield is a standing instruction to drive onto it.
    if (CBZ.roadPointOpen && !CBZ.roadPointOpen(t.x, t.z)) {
      for (let k = 0; k < 4; k++) {
        const t2 = its[(rng() * its.length) | 0];
        if (CBZ.roadPointOpen(t2.x, t2.z)) { t = t2; break; }
      }
    }
    c.destX = t.x; c.destZ = t.z;
  }

  // set up a smooth quarter-arc onto the perpendicular road. The arc is a
  // quadratic Bézier from the car's current lane position, through the corner
  // where the two lane centre-lines meet, out onto the new lane — so the car
  // sweeps the turn instead of teleporting + snapping its heading.
  function beginTurn(c, it, A, prefDir, J) {
    if (c._round) return;                                 // (first past what he is going round)
    const wantVertical = !c.vertical;
    // A DERIVED junction (off the downtown grid) already names both of its
    // roads: J.a is the vertical one, J.b the horizontal. Otherwise pass the
    // junction's ALONG coordinate too: roadCross needs both to prove the
    // segment it returns actually reaches this intersection.
    let road;
    if (J) {
      road = wantVertical ? J.a : J.b;
      if (road && CBZ.roadOpen && !CBZ.roadOpen(road)) road = null;
    } else road = findRoad(A, wantVertical, wantVertical ? it.x : it.z, wantVertical ? it.z : it.x);
    if (!road) return;
    let newDir = prefDir != null ? prefDir : (rng() < 0.5 ? 1 : -1);
    // don't turn INTO a dead end: if this direction runs out of road in a couple
    // of car lengths, take the other one (real drivers turn toward the city,
    // not the wall — and it kills the U-turn-right-after-turning read).
    { const on_ = legOf(road, it, newDir); if (on_) road = on_; else { newDir = -newDir; road = legOf(road, it, newDir) || road; } }
    // keep the car's lane INDEX through the turn → its offset on the new road.
    const idx = c.laneIdx != null ? c.laneIdx : 0;
    const newLane = laneOffset(road, newDir, idx);
    // clear of the box: past the half width of the road being LEFT (a
    // derived junction knows it; the downtown grid is one width everywhere)
    // (the grid's streets have their own widths now: the junction record
    // carries its box, world.js it.hx / it.hz)
    const lead = (J ? (wantVertical ? J.hb : J.ha) : (wantVertical ? (it.hz || A.ROAD / 2) : (it.hx || A.ROAD / 2))) + 1.2;

    // P0: where he is (a hand off his line, he was set onto it in one frame)
    const P0 = { x: c.pos.x, z: c.pos.z };
    // P2: out onto the new lane, just past the intersection
    const P2 = wantVertical ? { x: road.x + newLane, z: it.z + newDir * lead }
                            : { x: it.x + newDir * lead, z: road.z + newLane };
    // P1: the corner — intersection of the old lane line and the new lane line
    const P1 = c.vertical ? { x: c.road.x + c.lane, z: road.z + newLane }
                          : { x: road.x + newLane, z: c.road.z + c.lane };

    if (CBZ.road && !c._mustTurn && !CBZ.road.exit(road, newLane, newDir, P2.x, P2.z, c)) return;          // (no room round the corner: straight on, then)
    const len = Math.hypot(P1.x - P0.x, P1.z - P0.z) + Math.hypot(P2.x - P1.x, P2.z - P1.z);
    const endH = wantVertical ? (newDir > 0 ? 0 : Math.PI) : (newDir > 0 ? Math.PI / 2 : -Math.PI / 2);
    c.turning = { P0, P1, P2, len, t: 0, road, vertical: wantVertical, dirSign: newDir, lane: newLane, endH };
    c.turnCD = 3 + rng() * 3;
  }

  /* BRAKED OR KNOCKED ALONG BY SOMETHING ELSE in the middle of a long curve
     (he rolled to a stop, a bumper shoved him): he goes on from where he now
     is. He was put back to where the curve had last had him, twelve metres. */
  function findOnTurn(c, T) {
    const P = T.poly, C = T.cum, d0 = T.t * T.len; let bd = 1e9, bs = d0, bo = 0, bk = T.seg;
    for (let k = 0; k + 1 < P.length; k++) {
      if (C[k + 1] < d0 - 15 || C[k] > d0 + 60) continue;
      const a = P[k], L = Math.max(1e-6, C[k + 1] - C[k]), tx = (P[k + 1].x - a.x) / L, tz = (P[k + 1].z - a.z) / L, dx = c.pos.x - a.x, dz = c.pos.z - a.z;
      const s = Math.max(0, Math.min(L, dx * tx + dz * tz)), d = Math.hypot(dx - tx * s, dz - tz * s);
      if (d < bd) { bd = d; bs = C[k] + s; bk = k; bo = dx * tz - dz * tx; }
    }
    if (bd > 8) return;
    T.t = bs / T.len; T.seg = bk; T.off = (T.off || 0) + bo;                 // (and eases back onto his line: roadsense.js skirt)
  }
  // advance the in-progress turn arc by this frame's distance
  function advanceTurn(c, dt) {
    const T = c.turning;
    // (even along the curve: by its share of the two legs he went at one and a half times his speed on the
    // long one and at half of it on the short, and lost what he had gone past its end)
    let over = 0;
    if (T.poly && T.lx != null && Math.abs(c.pos.x - T.lx) + Math.abs(c.pos.z - T.lz) > 0.3) findOnTurn(c, T);
    if (T.poly) { T.t += (c.v * dt) / Math.max(0.5, T.len); over = (T.t - 1) * T.len; }
    else for (let k = 0; k < 2; k++) {
      const u = 1 - T.t, bx = 2 * u * (T.P1.x - T.P0.x) + 2 * T.t * (T.P2.x - T.P1.x), bz = 2 * u * (T.P1.z - T.P0.z) + 2 * T.t * (T.P2.z - T.P1.z), L = Math.max(0.5, Math.hypot(bx, bz));
      T.t += c.v * dt * 0.5 / L; if (T.t >= 1) { over = (T.t - 1) * L + (k ? 0 : c.v * dt * 0.5); break; }
    }
    if (T.t >= 1) {                                   // arrived — commit to the new road
      c.pos.x = T.P2.x + Math.sin(T.endH != null ? T.endH : c.heading) * over; c.pos.z = T.P2.z + Math.cos(T.endH != null ? T.endH : c.heading) * over;
      c.road = T.road; c.vertical = T.vertical; c.dirSign = T.dirSign; c.lane = T.lane;
      if (T.laneIdx != null) c.laneIdx = T.laneIdx;
      if (T.poly) c.heading = T.endH; else noseTo(c, T.endH, dt);
      c.turning = null;
      return;
    }
    if (T.poly) {                                     // a slip ramp: walk the polyline by arc length
      const d = T.t * T.len, P = T.poly, C = T.cum;
      while (T.seg < P.length - 2 && C[T.seg + 1] < d) T.seg++;
      const a = P[T.seg], b = P[T.seg + 1], L = Math.max(1e-6, C[T.seg + 1] - C[T.seg]);
      const u = Math.min(1, Math.max(0, (d - C[T.seg]) / L));
      c.pos.x = T.lx = a.x + (b.x - a.x) * u; c.pos.z = T.lz = a.z + (b.z - a.z) * u;
      // nose eases toward the segment heading (2 m stations on a 30 m radius
      // are 3.8 degrees apart: a raw per-segment heading would tick)
      const want = Math.atan2(b.x - a.x, b.z - a.z);
      let dh = want - c.heading; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
      c.heading += dh * Math.min(1, dt * 8);
      return;
    }
    const t = T.t, u = 1 - t;
    c.pos.x = u * u * T.P0.x + 2 * u * t * T.P1.x + t * t * T.P2.x;
    c.pos.z = u * u * T.P0.z + 2 * u * t * T.P1.z + t * t * T.P2.z;
    const dx = 2 * u * (T.P1.x - T.P0.x) + 2 * t * (T.P2.x - T.P1.x);
    const dz = 2 * u * (T.P1.z - T.P0.z) + 2 * t * (T.P2.z - T.P1.z);
    noseTo(c, Math.atan2(dx, dz), dt);                // nose follows the arc tangent
  }
  // round to that heading, no faster than a car comes round (a circle of three and a quarter metres)
  function noseTo(c, h, dt) { const d = wrapPi(h - c.heading), m = Math.abs(c.v || 0) * dt / 3.25 + 0.004; c.heading += Math.max(-m, Math.min(m, d)); }
  /* ---- INTERCHANGE SLIP RAMPS (city/interchange.js) -----------------------
     The interchange builds two at-grade slips at the Route 5 / Route 1 T, but
     no AI car ever drove one: traffic kept to its axis-aligned records and
     U-turned at the T. Under the old mixed lane contract a slip could not be
     driven the right way at both ends (it hugs the stem's lanes on one side
     and the through route's lanes on the other, and north-south roads ran
     left-hand). With everyone keeping right, each slip is a right-turn slip:
     forward from the stem's inbound lanes onto the through route, or in
     reverse from the through route onto the stem's outbound lanes. Which one
     is proven here from CBZ.roadLaneCenter, per slip, per end, so a slip that
     does not match the lanes is simply never offered.
     An offered slip is driven as a `c.turning` polyline: the car eases off
     its outer lane over the ramp's own taper, follows the ramp stations, and
     joins the other road's outer lane past the gore. */
  let _slipEntries = null, _slipSrc = null;
  function slipEntries() {
    const plans = CBZ.cityInterchanges ? CBZ.cityInterchanges() : null;
    if (!plans || !plans.length) return null;
    if (_slipSrc === plans && _slipEntries && _slipEntries._n === plans.length) return _slipEntries;
    _slipSrc = plans; _slipEntries = CBZ.citySlipEntries(plans); _slipEntries._n = plans.length;
    return _slipEntries;
  }
  // PURE over the plan records (a node check drives it): every drivable
  // slip movement as {road, dir, along, poly, exit:{road,dir,laneIdx,lane}}.
  CBZ.citySlipEntries = function (plans) {
    const out = [];
    const sgnf = function (v) { return v < 0 ? -1 : 1; };
    const onRoad = function (r, along) { return r && Math.abs(along - (r.vertical ? r.z : r.x)) < r.len / 2 - 20; };
    const sideOK = function (r, dir, pt) {
      const off = CBZ.roadLaneCenter(r, dir, 0), lat = r.vertical ? pt.wx - r.x : pt.wz - r.z;
      return sgnf(off) === sgnf(lat);
    };
    for (const G of plans) {
      if (!G || !G.slips || !G.stemRec || !G.thrRec) continue;
      const stem = G.stemRec, thr = G.thrRec;
      for (let k = 0; k < G.slips.length; k++) {
        const SL = G.slips[k], S = SL.S;
        if (!S || S.length < 8 || S[0].wx == null) continue;
        const A0 = S[0], B0 = S[S.length - 1], sEnd = B0.s;
        const mids = [];
        for (const p of S) if (p.s >= 45 && p.s <= sEnd - 45) mids.push({ x: p.wx, z: p.wz });   // 45 m easing legs: a 3.7 m lane shift at under 5 degrees
        if (mids.length < 4) continue;
        const mk = function (inRoad, inPt, inDir, outRoad, outPt, outDir, pts) {
          if (!sideOK(inRoad, inDir, inPt) || !sideOK(outRoad, outDir, outPt)) return;
          const inAlong = inRoad.vertical ? inPt.wz : inPt.wx;
          const outAlong = (outRoad.vertical ? outPt.wz : outPt.wx) + outDir * 5;
          if (!onRoad(inRoad, inAlong) || !onRoad(outRoad, outAlong)) return;
          const oi = CBZ.roadLanesPerDir(outRoad) - 1, oLane = CBZ.roadLaneCenter(outRoad, outDir, oi);
          const endP = outRoad.vertical ? { x: outRoad.x + oLane, z: outAlong } : { x: outAlong, z: outRoad.z + oLane };
          out.push({ key: (G.stemId || "") + ":" + k + ":" + (pts === mids ? "f" : "r"), road: inRoad, dir: inDir, along: inAlong,
            pts: pts, exit: { road: outRoad, dir: outDir, laneIdx: oi, lane: oLane, P: endP } });
        };
        // forward: the stem's inbound lanes onto the through route
        mk(stem, A0, sgnf(A0.whx), thr, B0, sgnf(B0.whz), mids);
        // reverse: the through route onto the stem's outbound lanes
        mk(thr, B0, -sgnf(B0.whz), stem, A0, -sgnf(A0.whx), mids.slice().reverse());
      }
    }
    return out;
  };
  /* HIGHWAY BENDS (city/highwaynet.js CBZ.highwayBendFor). Between two
     axis-aligned legs the deck sweeps a wide corner or an S-bend; a car
     reaching the curve's tangent point drives the deck's own centreline,
     offset by its lane, onto the next leg (same lane index). Always taken:
     there is no other road to stay on. */
  function takeBend(c, r, moveAxisZ) {
    const e = CBZ.roadBendFor ? CBZ.roadBendFor(r, c.dirSign) : null;
    if (!e) return false;
    const carAlong = moveAxisZ ? c.pos.z : c.pos.x;
    const d = (e.along - carAlong) * c.dirSign;
    if (d > 0 || d < (e.own ? -25 : -60)) return false;
    // the car's lateral offset, measured on the left normal of its travel
    const tx0 = moveAxisZ ? 0 : c.dirSign, tz0 = moveAxisZ ? c.dirSign : 0;
    const latX = moveAxisZ ? c.pos.x - r.x : 0, latZ = moveAxisZ ? 0 : c.pos.z - r.z;
    bendTurn(c, e, latX * -tz0 + latZ * tx0, 0);
    return true;
  }
  // from the car, past the point k0 of the curve, `off` to the right of its middle (from `at`, where he is, over
  // forty metres), onto the road it leads to
  function bendTurn(c, e, off, k0, at) {
    const P = e.pts, n = P.length, poly = [{ x: c.pos.x, z: c.pos.z }], vs = e.vs ? [e.vs[k0]] : null;
    // from the highway's lane to the street's and back, on an S along the highway
    const ease = function (a, b, v) { const w = !!e.exit.vertical; for (let i = 1; i < 8; i++) { const u = i / 8, s = u * u * (3 - 2 * u); poly.push({ x: a.x + (b.x - a.x) * (w ? s : u), z: a.z + (b.z - a.z) * (w ? u : s) }); vs.push(v); } };
    if (e.own) { off = 0; ease(poly[0], P[k0 + 1], e.vs[k0]); }
    for (let k = k0 + 1; k < n - 1; k++) {
      const a = P[k - 1], b = P[k + 1], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const tx = (b.x - a.x) / L, tz = (b.z - a.z) / L, u = at == null ? 1 : Math.min(1, Math.hypot(P[k].x - c.pos.x, P[k].z - c.pos.z) / 40), o = u < 1 ? at + (off - at) * u * u * (3 - 2 * u) : off;
      poly.push({ x: P[k].x - tz * o, z: P[k].z + tx * o }); if (vs) vs.push(e.vs[k]);
    }
    const X = e.exit, vert = !!X.vertical, idx = c.laneIdx != null ? c.laneIdx : 0;
    const lane = laneOffset(X, e.exitDir, idx);
    const outAlong = e.exitAlong + e.exitDir * 4;
    const endP = vert ? { x: X.x + lane, z: outAlong } : { x: outAlong, z: X.z + lane };
    if (e.own) ease(poly[poly.length - 1], endP, e.vs[n - 1]);
    poly.push(endP); if (vs) vs.push(e.vs[n - 1]);
    const cum = [0];
    for (let k = 1; k < poly.length; k++) cum.push(cum[k - 1] + Math.hypot(poly[k].x - poly[k - 1].x, poly[k].z - poly[k - 1].z));
    c.turning = { poly: poly, cum: cum, seg: 0, len: cum[cum.length - 1], t: 0, P2: endP,
      road: X, vertical: vert, dirSign: e.exitDir, lane: lane, laneIdx: idx,
      endH: vert ? (e.exitDir > 0 ? 0 : Math.PI) : (e.exitDir > 0 ? Math.PI / 2 : -Math.PI / 2),
      vMax: e.vs ? 0 : e.v || 31, vs: vs };                // a 750 m sweep is taken at cruise, a corner of forty metres at 25 mph
    c._mustTurn = false;
  }
  /* SOMEBODY LET GO OF A CAR IN THE MIDDLE OF A BEND (a chase that ended, a
     route driven to its end): no lane record lies under him there, and he was
     sent across the grass to the nearest one. He drives on round the curve. */
  function joinBend(c) {
    const l = CBZ.roadLineAt && CBZ.roadBendFor ? CBZ.roadLineAt(c.pos.x, c.pos.z, 0) : null; if (!l || l.kind !== "highway") return false;
    const h = c.heading || 0, fx = Math.sin(h), fz = Math.cos(h); let best = null, bd = l.half, bk = 0, bo = 0;
    for (const r of l.open) {
      if (r.noTraffic) continue;
      for (let dir = -1; dir < 2; dir += 2) {
        const e = CBZ.roadBendFor(r, dir); if (!e || e.own) continue;
        for (let k = 0; k + 1 < e.pts.length; k++) {
          const a = e.pts[k], b = e.pts[k + 1], L = Math.hypot(b.x - a.x, b.z - a.z); if (!(L > 0.01)) continue;
          const tx = (b.x - a.x) / L, tz = (b.z - a.z) / L, u = (c.pos.x - a.x) * tx + (c.pos.z - a.z) * tz, o = (c.pos.z - a.z) * tx - (c.pos.x - a.x) * tz;
          if (u < -2 || u > L + 2 || Math.abs(o) >= bd || tx * fx + tz * fz < 0.3) continue;
          bd = Math.abs(o); best = e; bk = k; bo = o;
        }
      }
    }
    if (!best || bk + 2 >= best.pts.length) return false;
    // the lane he is nearest to, on the right-hand side of the way he goes
    const X = best.exit, per = lanesPerDir(X); let li = 0; for (let i = 1; i < per; i++) if (Math.abs(Math.abs(laneOffset(X, best.exitDir, i)) - bo) < Math.abs(Math.abs(laneOffset(X, best.exitDir, li)) - bo)) li = i;
    c.laneIdx = li; c.road = X; c.vertical = !!X.vertical; c.dirSign = best.exitDir; c.lane = laneOffset(X, best.exitDir, li); c._intActive = false;
    bendTurn(c, best, Math.abs(c.lane), bk, bo);
    return true;
  }
  function trySlip(c, r, moveAxisZ) {
    const E = slipEntries();
    if (!E || !E.length) return false;
    const carAlong = moveAxisZ ? c.pos.z : c.pos.x;
    for (let i = 0; i < E.length; i++) {
      const e = E[i];
      if (e.road !== r || e.dir !== c.dirSign) continue;
      const d = (e.along - carAlong) * e.dir;            // metres until the ramp's taper starts
      if (d > 3 + c.v * 0.1 || d < -3) continue;
      if (c._slipKey === e.key) return false;             // already decided at this ramp
      c._slipKey = e.key;
      // the outer-lane car that is going this way takes it about half the
      // time; a car about to run out of road always does
      const per = CBZ.roadLanesPerDir(r);
      const outer = c.laneIdx == null || c.laneIdx >= per - 1;
      if (!c._mustTurn && !(outer && rng() < 0.5)) return false;
      const poly = [{ x: c.pos.x, z: c.pos.z }].concat(e.pts, [e.exit.P]);
      const cum = [0];
      for (let k = 1; k < poly.length; k++) cum.push(cum[k - 1] + Math.hypot(poly[k].x - poly[k - 1].x, poly[k].z - poly[k - 1].z));
      const X = e.exit, vert = !!X.road.vertical;
      c.turning = { poly: poly, cum: cum, seg: 0, len: cum[cum.length - 1], t: 0, P2: X.P,
        road: X.road, vertical: vert, dirSign: X.dir, lane: X.lane, laneIdx: X.laneIdx,
        endH: vert ? (X.dir > 0 ? 0 : Math.PI) : (X.dir > 0 ? Math.PI / 2 : -Math.PI / 2),
        vMax: 13 };                                       // 13 m/s on a 30 m radius = 0.57 g, a brisk ramp
      c._mustTurn = false;
      return true;
    }
    return false;
  }

  // Nearest perpendicular road at a junction. THE BUG THIS CARRIED FOR ITS
  // WHOLE LIFE: it matched purely on the cross coordinate and never checked
  // the junction actually lies ON the segment — so a downtown intersection at
  // x≈0 matched the AIRPORT CAUSEWAY record (x=0, vertical) hundreds of metres
  // south, the turning car adopted a road it was nowhere near, U-turned at the
  // "end" and drove the length of the airfield across runway 09/27. That is
  // the owner's "cars inside the airport near the runway", and it was never a
  // spawn. roadrules.js's CBZ.roadCross is this query with the containment
  // test restored (and closed segments skipped); the `:` arm is the original.
  function findRoad(A, vertical, coord, along) {
    if (CBZ.roadCross && along != null) {
      return CBZ.roadCross(A, vertical, vertical ? coord : along, vertical ? along : coord);
    }
    let best = null, bd = 9;
    for (const r of A.roads) { if (!!r.vertical !== !!vertical) continue; const v = vertical ? r.x : r.z; const d = Math.abs(v - coord); if (d < bd) { bd = d; best = r; } }
    return best;
  }

  // a car ran a red — a violation; a nearby cop starts a stop
  function ranRed(c) {
    c.npcViolation = (c.npcViolation || 0) + 1;
    const cop = copNear(c.pos.x, c.pos.z, 30);
    if (cop) {
      if (c.driver.aggr >= 0.6) { startFlee(c); }
      else {
        c.pullover = 1;
        // only surface this ambient line when it's actually near the player AND
        // not more than once every several seconds (complements the feed cooldown).
        if (nearCam(c, 60) && (CBZ.now || 0) - _trafficStopNoteT > 6000) {
          _trafficStopNoteT = CBZ.now || 0;
          CBZ.city && CBZ.city.note("Traffic stop nearby", 0.8);
        }
      }
    }
  }
  function startFlee(c) {
    if (c.pullover === 4) return;
    c.pullover = 4; c.npcWanted = Math.max(1, c.npcWanted); c.fleeT = 12 + rng() * 6;
    CBZ.city && CBZ.city.note("" + (c.model ? c.model.name : "A driver") + " is fleeing the police!", 1.2);
    // register the fleeing driver as an NPC offender the cops will chase
    if (CBZ.cityRegisterCarSuspect) CBZ.cityRegisterCarSuspect(c);
  }
  function busted(c, cop) {
    // THE ONE PULL-OUT: the officer walks to the driver's door and drags him
    // out (the job files the arrest). A car still moving is not caught yet.
    const PO = CBZ.pullOut;
    if (PO) {
      if (cop && !cop.dead && !cop._pulling && !PO.busy(c)) PO.copTry(cop, c, Math.hypot(cop.pos.x - c.pos.x, cop.pos.z - c.pos.z));
      return;
    }
    c.pullover = 0; c.npcWanted = 0; c.v = 0; c.baseV = Math.max(2, c.baseV * 0.5); c.reckless = false; c.driver.aggr = 0.2;
    if (c.npcDriver) { const ped = c.npcDriver; ejectNpcDriver(c); if (ped && CBZ.cityNpcArrest) CBZ.cityNpcArrest(ped); }
  }
  CBZ.cityVehiclesReset = function () {
    npcDrivers = 0;
    // nobody is still at a door of a car that no longer exists
    if (CBZ.pullOut && CBZ.pullOut.reset) { try { CBZ.pullOut.reset(); } catch (e) {} }
    // the occupant budget is a LIVE count, not a save — a fresh run starts with
    // no rigged cars and no remembered jack tally.
    occRigCars = 0;
    occStat = { promoted: 0, claimed: 0, spawned: 0, jacks: 0, hostages: 0,
      react: { fight: 0, flee: 0, freeze: 0, beg: 0 } };
    if (CBZ.cityCarDeformReset) CBZ.cityCarDeformReset();   // pristine fleet on a fresh run
    if (CBZ.carAudio) CBZ.carAudio.stop();   // a fresh run never inherits an orphaned motor
    if (CBZ.marks) CBZ.marks.reset();        // a new run starts on ground nobody has been on
    // retire any live smoke/flame sprites to the pool so a reset starts clean
    for (let i = _vparts.length - 1; i >= 0; i--) { _vparts[i].s.visible = false; _vpool.push(_vparts[i].s); }
    _vparts.length = 0;
  };
  // let police flag a car for a stop
  CBZ.cityCarPullover = function (c) { if (c && !c.player && c.pullover === 0) c.pullover = 1; };
})();
