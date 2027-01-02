/* ============================================================
   city/playeraircraft.js — THE AIRPOWER YOU FLY YOURSELF.

   The apex of the empire: money → penthouse (home) → its HELICOPTER → the
   HANGAR → the F-22 RAPTOR. The home literally houses your force; missiles
   let you dominate or escape the city.

   This module owns the PLAYER-FLOWN aircraft (distinct from city/aircraft.js,
   which is the POLICE air threat, and city/playerair.js, which is the call-an-
   airstrike-from-the-phone system). Here you physically BOARD and FLY:

     • MISSILE HELICOPTER — yours the moment you own the penthouse
       (g.cityOwnsHeli). Parked on the rooftop helipad. Hovers, climbs, yaws,
       strafes; fires missiles from its nose.
     • F-22 RAPTOR — a buyable jet, based in the deck hangar once you own the
       hangar (g.cityOwnsHangar) AND buy the jet ($3M) at the hangar
       (g.cityOwnsJet). Always-forward arcade flight; wide fast turns.

   Built on the vehicles.js pattern: the player BOARDS on [F], we set
   P.driving=true so physics.js yields the transform, hide the player rig, and
   own the aircraft + player transform in an onUpdate AFTER physics. The
   existing GTA chase-cam (systems/camera.js, gated on player.driving) follows
   for free off player.pos + cam.yaw, which we steer behind the craft.

   Missiles fire through CBZ.cityFireMissile (Agent HOOKS owns it) so they reuse
   the real military missile pool + cityExplosion FX. EVERY cross-module global
   is feature-detected, so a missing sibling degrades gracefully and NOTHING
   here throws at load or worldgen.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };
  const boxGeo = CBZ.boxGeom || function (w, h, d) { return new THREE.BoxGeometry(w, h, d); };
  // one-line revert for the military-theft swap fix (commandeered base jets/
  // bombers/helis fly their REAL parked model instead of a generic stand-in)
  if (CBZ.CONFIG && CBZ.CONFIG.AIR_MILITARY_REUSE == null) CBZ.CONFIG.AIR_MILITARY_REUSE = true;
  // ---- NEW MATERIAL API (carfx.js) — fake-reflection env-mapped vehicle mats
  // for instant shine. Falls back to the flat cached cmat() if carfx hasn't
  // loaded, so nothing here breaks at worldgen and it auto-upgrades at runtime.
  // Roles: paint / glass / chrome / metal / rim / tire / lightFront / lightTail
  // / plastic / interior.
  function vmat(role, color, opts) {
    if (CBZ.vehicleMat) { try { return CBZ.vehicleMat(role, color, opts); } catch (e) {} }
    return cmat(color != null ? color : 0x808890, opts);
  }


  // ---- tunables --------------------------------------------------------
  // The dynamics are pure steps in city/aircraftphysics.js (heliStep,
  // planeStep); the tunables here are the per-craft knobs fed to them.
  const JET_PRICE   = 3000000;     // $3M for the F-22
  // FLIGHT_SPEED_V2: the heli's top speed (the planes' caps live in WING_V2).
  const FLIGHT_SPEED_V2 = !CBZ.CONFIG || CBZ.CONFIG.FLIGHT_SPEED_V2 !== false;
  const GROUND_PAD  = 1.2;         // never sink the belly below this over the floor

  // HELI feel (the dynamics live in aircraftphysics.js heliStep)
  const HELI_TOP    = FLIGHT_SPEED_V2 ? 50 : 34;     // top forward speed, m/s
  const HELI_VLIFT  = 16;          // ascend/descend speed (collective authority)
  const HELI_SPAN   = 9.6;         // main-rotor diameter, feeds ground-effect threshold
  const HELI_ETL_LO = 8.2;         // m/s (~16kt), ETL ramp start
  const HELI_ETL_HI = 12.3;        // m/s (~24kt), ETL ramp end (full lift efficiency)

  // Helis share the same stick layout. A light news ship answers sooner than
  // a troop carrier, whose larger disc and more powerful engines give it range.
  const ROTOR = {
    "heli-civil":   { top: 50, lift: 15, span: 10.6, response: 1.04 },
    "heli-news":    { top: 49, lift: 16, span: 10.6, response: 1.14 },
    "heli-police":  { top: 56, lift: 17, span: 10.6, response: 1.10 },
    "heli-medical": { top: 55, lift: 15, span: 10.6, response: 0.94 },
    "heli-vip":     { top: 59, lift: 14, span: 12.0, response: 0.90 },
    uh60_black_hawk:{ top: 64, lift: 15, span: 16.4, response: 0.82 },
    ah64_apache:    { top: 62, lift: 18, span: 14.6, response: 1.08 },
  };
  function rotorTop(craft) {
    const row = ROTOR[craft.flightProfile];
    return FLIGHT_SPEED_V2 && row ? row.top : HELI_TOP;
  }

  // JET feel
  const JET_MIN     = 38;          // min cruise the THROTTLE can be set to (engine idle floor —
                                    // airSPEED can still fall below this in a stall; see planeStep)
  const JET_MAX     = 120;         // top throttle (the legacy m/s throttle readout)

  // ---- per-class fixed-wing tuning (aircraftphysics.js planeStep flies it)
  //   vmax      max level airspeed (m/s)      thrust  engine accel at full throttle
  //   dragK     quadratic drag                vstall  below this, the wing stalls
  //   vminfly   below this, no lift at all    vr      rotate/takeoff speed
  //   gacc      brake decel scale             rollMax bank limit (rad)
  //   rollRate  rad/s roll at full stick      turnK   turn rate per sin(bank)
  //   pitchMax  nose limit (rad)              pitchRate rad/s nose at full stick
  //   bleed     airspeed lost per s per unit sin(pitch) climbing
  //   rollGain  bank tracking, including release (per s)   span  ground effect
  const WING_V2 = {
    prop:     { vmax: 110, thrust: 4.5, dragK: 0.000307, vstall: 20, vminfly: 16, vr: 24, wheel: 7, gacc: 9,  rollMax: 0.95, rollRate: 2.8, rollGain: 6.5, turnK: 0.78, pitchMax: 0.70, pitchRate: 0.85, bleed: 9.8, span: 10 },
    turboprop:{ vmax: 158, thrust: 6.3, dragK: 0.000210, vstall: 28, vminfly: 23, vr: 35, wheel: 10, gacc: 10, rollMax: 0.80, rollRate: 2.36, rollGain: 6.1, turnK: 0.66, pitchMax: 0.58, pitchRate: 0.70, bleed: 9.8, span: 17 },
    bizjet:   { vmax: 255, thrust: 9.3, dragK: 0.000120, vstall: 37, vminfly: 30, vr: 47, wheel: 13, gacc: 12, rollMax: 0.75, rollRate: 2.2, rollGain: 6.0, turnK: 0.64, pitchMax: 0.55, pitchRate: 0.65, bleed: 9.8, span: 20 },
    widebody: { vmax: 252, thrust: 8.3, dragK: 0.000110, vstall: 51, vminfly: 43, vr: 66, wheel: 31, gacc: 9,  rollMax: 0.54, rollRate: 1.3, rollGain: 4.8, turnK: 0.49, pitchMax: 0.34, pitchRate: 0.35, bleed: 9.8, span: 56 },
    bomber:   { vmax: 238, thrust: 8.4, dragK: 0.000124, vstall: 48, vminfly: 40, vr: 63, wheel: 28, gacc: 9,  rollMax: 0.52, rollRate: 1.21, rollGain: 4.8, turnK: 0.485, pitchMax: 0.36, pitchRate: 0.36, bleed: 9.8, span: 56 },
    // Flying wing. The drag rudders trade speed for yaw and the
    // flight computer settles the bank quickly when the stick centres.
    spirit:   { vmax: 254, thrust: 8.9, dragK: .000112, vstall: 43, vminfly: 35, vr: 59, wheel: 23, gacc: 10, rollMax: .61, rollRate: 1.72, rollGain: 5.6, turnK: 0.65, pitchMax: .39, pitchRate: .39, bleed: 9.8, span: 52.43, splitDrag: .32 },
    cargo:    { vmax: 204, thrust: 9.6, dragK: 0.000195, vstall: 42, vminfly: 34, vr: 54, wheel: 21, gacc: 11, rollMax: 0.64, rollRate: 1.56, rollGain: 5.1, turnK: 0.56, pitchMax: 0.46, pitchRate: 0.50, bleed: 9.8, span: 42 },
    // Thrust is the full rating. The last part of throttle opens the burner.
    harrier:  { vmax: 295, thrust: 14.7, dragK: .000145, vstall: 35, vminfly: 28, vr: 45, wheel: 9, gacc: 13, rollMax: .98, rollRate: 2.9, rollGain: 5.6, turnK: .70, pitchMax: .78, pitchRate: .99, bleed: 9.8, span: 9.25, corner: 140, cornerK: 1.05, turnBleed: 26, fight: 104, vtol: true },
    f16:      { vmax: 470, thrust: 14.6, burner: .30, dragK: .000060, vstall: 43, vminfly: 35, vr: 53, wheel: 10, gacc: 14, rollMax: 1.17, rollRate: 4.7, rollGain: 8, turnK: .83, pitchMax: .92, pitchRate: 1.17, bleed: 9.8, span: 9.96, corner: 202, cornerK: 1.14, turnBleed: 24, fight: 154 },
    f15:      { vmax: 535, thrust: 16.8, burner: .34, dragK: .000054, vstall: 48, vminfly: 39, vr: 62, wheel: 13, gacc: 15, rollMax: 1.1, rollRate: 3.1, rollGain: 6, turnK: .72, pitchMax: 1, pitchRate: 1.01, bleed: 9.8, span: 13.05, corner: 248, cornerK: 1.13, turnBleed: 20, fight: 177 },
    rafale:   { vmax: 451, thrust: 14.9, burner: .29, dragK: .000068, vstall: 38, vminfly: 31, vr: 51, wheel: 10, gacc: 14, rollMax: 1.16, rollRate: 4.0, rollGain: 7.5, turnK: .89, pitchMax: .95, pitchRate: 1.2, bleed: 9.8, span: 10.9, corner: 174, cornerK: 1.16, turnBleed: 28, fight: 131 },
    jet:      { vmax: 420, thrust: 13, burner: .26,  dragK: 0.0000606, vstall: 42, vminfly: 34, vr: 55, wheel: 11, gacc: 14, rollMax: 1.05, rollRate: 3.4, rollGain: 6.5, turnK: 0.76, pitchMax: 0.85, pitchRate: 1.05, bleed: 9.8, span: 10.8, corner: 210, cornerK: 1.12, turnBleed: 24, fight: 165 },
    airliner: { vmax: 240, thrust: 8.5, dragK: 0.000121, vstall: 46, vminfly: 38, vr: 62, wheel: 26, gacc: 9,  rollMax: 0.60, rollRate: 1.48, rollGain: 5.2, turnK: 0.55, pitchMax: 0.40, pitchRate: 0.42, bleed: 9.8, span: 34 },
  };
  /* THE ENGINES. A throttle setting is what the pilot asks for; this is what is
     turning. One small model for all of them, kept on the airframe (so an engine
     you left hot is still running down when you come back), stepped where the
     machine is flown: a spool that is lit or not and follows its load, the heat
     that follows the load and the wounds, the oil that follows the spool. The
     cockpit reads these numbers and nothing else (city/cockpit.js).
       idle   share of full speed it idles at    start  seconds from cold to idle
       tau    how it follows the throttle, s     down   how it runs down unlit, s
       hot    exhaust deg C at [idle, full]      oil    psi at full speed */
  const POWER = {
    piston: { idle: .3, start: 1.2, tau: .45, down: .7, hot: [420, 760], oil: 80 },
    prop:   { idle: .62, start: 2.6, tau: .9,  down: 4,  hot: [430, 760], oil: 60 },
    fan:    { idle: .22, start: 3,   tau: 1.2, down: 4.5, hot: [390, 860], oil: 52 },
    jet:    { idle: .64, start: 2.4, tau: .7,  down: 4,  hot: [360, 900], oil: 58 },
    shaft:  { idle: .63, start: 2.2, tau: .6,  down: 3.4, hot: [470, 810], oil: 66 },
  };
  const ENGINES = {
    prop: ["piston", 1], turboprop: ["prop", 2], cargo: ["prop", 4], bizjet: ["fan", 2], airliner: ["fan", 2], widebody: ["fan", 2],
    bomber: ["fan", 8], spirit: ["fan", 4], jet: ["jet", 1], f16: ["jet", 1], harrier: ["jet", 1], f15: ["jet", 2], rafale: ["jet", 2],
    heli: ["shaft", 2],
  };
  function enginesOf(craft) {
    const ud = craft.group.userData;
    if (ud.airEngines) return ud.airEngines;
    const row = ENGINES[craft.flightProfile] || ENGINES[craft.kind === "heli" ? "heli" : "jet"], n = row[1], list = [];
    for (let i = 0; i < n; i++) list.push({ n: 0, egt: 18, flow: 0, oil: 0, lit: false, health: 1, fire: false });
    return (ud.airEngines = { type: row[0], idle: POWER[row[0]].idle, list: list, power: 0, out: false, at: 0, fresh: true, torque: 0 });
  }
  // time passes for an engine nobody turns: it runs down and cools
  function enginesRest(E, dt) {
    const T = POWER[E.type];
    for (const e of E.list) { e.lit = false; e.flow = 0; e.n *= Math.exp(-dt / T.down); if (e.n < .004) e.n = 0; e.egt += (18 - e.egt) * (1 - Math.exp(-dt / 40)); e.oil = T.oil * Math.min(1, e.n / T.idle) * .5; }
    E.power = 0; E.torque = 0;
  }
  /* One step. `load` 0..1: the power asked of each engine (the lever; a
     helicopter's rotor, by what it is doing). Returns the engines. */
  function enginesStep(craft, dt, load) {
    const E = enginesOf(craft), T = POWER[E.type], now = CBZ.now || 0;
    // somebody has just sat down: they have run down since the last one left. Handed over in the air, or with the
    // rotor still turning, they are running
    if (E.fresh && E.at) enginesRest(E, Math.max(0, now - E.at) / 1000);
    if (E.fresh && (!craft.onGround || craft.rotorRate > 8)) { for (const e of E.list) { e.n = Math.max(e.n, T.idle + (1 - T.idle) * load); e.egt = T.hot[0]; e.oil = T.oil * .7; } E.power = 1; }
    E.at = now; E.fresh = false;
    const tank = craft.fuel, fed = !tank || tank.litres > 0, W = craft.wnd, L = E.list, N = L.length, ab = craft.afterburner || 0;
    let ready = 0, able = 0, flow = 0;
    for (let i = 0; i < N; i++) {
      const e = L[i], k = W ? Math.min(W.eng.length - 1, Math.floor(i * W.eng.length / N)) : 0;      // (a pod of two is one wound: city/airbreak.js)
      e.health = W && W.eng.length ? W.eng[k] : craft.hp <= 0 ? 0 : 1;
      e.fire = !!(W && W.fire === k + 1);
      e.lit = fed && e.health > 0 && !craft.destroyed;
      const full = e.health > .75 ? 1 : .8 + .27 * e.health;      // a hurt engine does not reach its speed
      if (e.lit) {
        const want = (T.idle + (1 - T.idle) * load) * full;
        if (e.n < T.idle * .98) e.n = Math.min(T.idle, e.n + T.idle * dt / T.start); else e.n += (want - e.n) * (1 - Math.exp(-dt / T.tau));
        e.flow = tank && CBZ.airFlow ? CBZ.airFlow(tank, load, ab) / N * Math.min(1, e.n / T.idle) : 0;
        ready += Math.max(0, Math.min(1, (e.n / T.idle - .6) / .3));
      } else {
        // out: it runs down, and the air keeps a fan or a propeller turning
        const mill = E.type === "shaft" || craft.onGround ? 0 : Math.min(.3, (craft.airspeed || 0) / ((craft.perfVmax || 200) * 1.6));
        e.n += (mill - e.n) * (1 - Math.exp(-dt / T.down)); if (e.n < .004) e.n = 0;
        e.flow = 0;
      }
      if (e.health > 0) able++;
      flow += e.flow;
      const heat = e.lit ? T.hot[0] + (T.hot[1] - T.hot[0]) * Math.min(1.1, load) + ab * 90 + (1 - e.health) * 190 : 18;
      e.egt += ((e.fire ? Math.max(heat, 700) + 260 : heat) - e.egt) * (1 - Math.exp(-dt / (e.lit ? 2.4 : 14)));
      e.oil += (T.oil * (e.n <= 0 ? 0 : .45 + .55 * Math.min(1, e.n)) * Math.min(1, e.n / (T.idle * .7)) * (.35 + .65 * Math.min(1, e.health * 1.25)) - e.oil) * (1 - Math.exp(-dt / 1.1));
    }
    // what they can give: nothing until they idle, nothing a moment after they go out
    const give = able ? ready / able : 1; E.power += (give - E.power) * (1 - Math.exp(-dt / (give > E.power ? .15 : .35)));
    E.out = !fed;
    if (CBZ.aircraftBurn) CBZ.aircraftBurn(craft, flow, dt);
    fuelWords(craft, fed);
    return E;
  }
  // said once each: the tanks are low, the tanks are dry
  function fuelWords(craft, fed) {
    const f = CBZ.aircraftFuel && CBZ.aircraftFuel(craft), t = craft.fuel;
    if (!f || _aircraftFlying() !== craft || craft._auto) return;
    if (!f.low) t.told = 0;
    else if (fed && !t.told) { t.told = 1; aircraftNote("Low fuel. Set down at an airfield or a pad, get out and refuel.", 4, "Flight Ops"); }
    else if (!fed && t.told !== 2) { t.told = 2; aircraftNote(craft.onGround ? "Out of fuel." : craft.kind === "heli" ? "Out of fuel. The rotor still turns: ride it down." : "Out of fuel. Glide her in.", 4, "Flight Ops"); }
  }
  /* What the rotor asks of its engines, share of full torque: a hover is dear,
     fifty knots is cheap, flat out is dear again, and a climb is on top. */
  function rotorLoad(craft) {
    const r = Math.min(1.1, (craft.rotorRate || 0) / 30), v = craft.airspeed || 0, top = craft.perfVmax || HELI_TOP, a = v / (top * .25), b = v / top;
    if (craft.onGround) return .13 * r * r + .3 * (craft.collective || 0);
    return Math.max(.08, Math.min(1.1, r * r * (.15 + .55 / Math.sqrt(1 + a * a) + .55 * b * b * b) + ((craft.vy || 0) - (craft._windAppliedY || 0)) * .022));
  }
  CBZ.cityWingRow = function (cls) { return WING_V2[cls] || null; };      // (the enemy flies the same aeroplane: city/aircraft.js flyPilot)
  // A heavy wing takes about 0.4 s of maximum roll rate to cross from
  // full bank to level. The flying wing responds faster, while fighters
  // still have the greatest roll and turn authority at their corner speed.
  // thrust is the full-throttle acceleration (m/s^2), so it IS the takeoff
  // roll: the prop reaches Vr in ~70 m, the jet ~120 m, an airliner or the B-2
  // ~240 m (Fort Brandt's strip is 360). It used to be 30 / 90 / 42 m/s^2,
  // 3 to 9 g, so every plane leapt off in a car length. dragK puts the
  // full-throttle level speed (sqrt(thrust/dragK)) ~10% over vmax so the cap
  // is reachable; bleed is g, so a climb costs what gravity says and only
  // the jet can hang on its thrust going straight up.
  // FLIGHT_CONTROLS_V2: standard flight grammar (WS pitch, AD roll/yaw, QE
  // rudder/strafe, held throttle on Space/Ctrl) with the mouse as pure free-look.
  // Flip false to restore the previous look-steers-the-nose bindings.
  function controlsV2() { return !CBZ.CONFIG || CBZ.CONFIG.FLIGHT_CONTROLS_V2 !== false; }

  // weapons
  const FIRE_CD     = 0.6;         // seconds between missiles
  // NO-FICTION NOTE: a `MISSILE_SPD = 60` used to sit here claiming to be the
  // "muzzle ejection speed for the dir hint" — it was referenced by NOTHING in
  // the repo (the real speed lives in city/aircraft.js's missileSpd()).
  const GUN_ROUNDS = 480, FLARE_BURSTS = 8, GUN_HZ = 22, GUN_NEAR = 380;      // cannon rounds, bursts of flares, rounds a second, m: nearer than this the trigger is the gun
  const HELI_AMMO   = 38;          // missiles before resupply
  const JET_AMMO    = 24;
  const RESUPPLY_AT_BASE = true;   // landing on the pad/hangar tops you back up

  // ---- DAMAGE / HP MODEL (new — previously the player aircraft had NO hp at
  // all; only the player's own body could be hurt). Hostile fire that hits the
  // CRAFT (gunship door-gun raking you while flying, a missile splash near you,
  // a hard collision) now damages the airframe. Control authority degrades as
  // damage rises (sloppier response, not an instant hard-lock), and the heli
  // gets a survivable AUTOROTATION fallback instead of an unrecoverable death
  // spiral once it's critically hurt or "out of engine". ----
  const CRAFT_MAX_HP   = 220;      // both craft share one scale for simplicity
  const CTRL_DEGRADE_AT = 0.45;    // below this hp fraction, authority starts degrading
  const CTRL_FLOOR     = 0.35;     // worst-case authority multiplier at 0 hp (never fully dead controls)
  const AUTOROTATE_AT  = 0.18;     // hp fraction at/below which the heli's engine is treated as out
  const AUTOROTATE_SINK = 6.5;     // m/s capped sink rate while autorotating (survivable on a flare)
  const FLARE_HEIGHT   = 9;        // metres above ground where a flare starts cushioning the touchdown
  const FLARE_SINK     = 2.2;      // m/s sink rate the flare bleeds you down to right at the ground

  // Fixed-wing touchdowns are graded, not a binary nose-angle tripwire. The
  // former `sink >= 10 || pitch < -0.35` made ordinary approaches explode on
  // contact because a mild descent naturally holds some negative pitch. Only
  // catastrophic slams are certain; hard landings carry a rising crash chance
  // and otherwise damage the airframe so a rough arrival still has consequence.
  function touchdownRisk(sink, pitch) {
    sink = Math.max(0, sink || 0); pitch = pitch || 0;
    const sinkSeverity = Math.max(0, Math.min(1, (sink - 6) / 10));
    const noseSeverity = Math.max(0, Math.min(1, (-pitch - 0.30) / 0.70));
    const severity = Math.max(sinkSeverity, noseSeverity);
    return {
      severity,
      chance: severity >= 1 ? 1 : severity * severity * 0.72,
      damage: severity > 0 ? 10 + severity * 65 : 0,
    };
  }
  let touchdownSeed = 0x6d2b79f5;
  function touchdownRoll() {
    touchdownSeed = (Math.imul(touchdownSeed ^ (touchdownSeed >>> 15), 1 | touchdownSeed) + 0x9e3779b9) | 0;
    return (touchdownSeed >>> 0) / 4294967296;
  }
  CBZ.aircraftTouchdownRisk = touchdownRisk;

  // ---- module state --------------------------------------------------------
  let heli = null;                 // the helicopter craft object (or null)
  let jet = null;                  // the F-22 craft object (or null)
  // stolenAir: a HOT flyable spawned from a base/airport prop (militaryvehicles.js
  // CBZ.citySpawnFlyableFromProp). KEPT SEPARATE from the owned heli/jet singletons
  // so commandeering a base chopper/airliner never clobbers (or launders into) the
  // penthouse heli or the Raptor — it's a throwaway hot bird that despawns on bail,
  // exactly like a stolen Raptor that never reached a hangar.
  let stolenAir = null;
  let G = null;                    // lazy shared geometry/material cache
  let _lastHeliFlag = false, _lastJetFlag = false;   // for ownership-flip detection
  let _hudEl = null;

  // the live vehicle world's root (city/vehicles.js CBZ.vehicleRoot: Gang
  // City's arena, or the disaster island's)
  function arenaRoot() {
    if (CBZ.vehicleRoot) return CBZ.vehicleRoot();
    const a = CBZ.city && CBZ.city.arena;
    return a ? a.root : null;
  }
  function tower() {
    if (!CBZ.cityMegaTower) return null;
    try { return CBZ.cityMegaTower(); } catch (e) { return null; }
  }
  /* FROM THE JAIL'S NUMBERS TO THE COUNTRY'S (frontier/jail.js: while he is in there the country hangs shifted round
     it). Whatever asks the land, the sea or the buildings' records asks with these; inside the wire the floor is the jail's. */
  const HERE = { x: 0, z: 0 };
  function land(x, z) { const W = CBZ.jailHost && CBZ.jailHost.on ? CBZ.worldShift.value : null; HERE.x = W ? x - W.x : x; HERE.z = W ? z - W.z : z; return HERE; }
  function floorY(x, z) {
    if (CBZ.jailHost && CBZ.jailHost.on) {
      const Q = CBZ.WORLD && CBZ.WORLD.wings; if (Q && x > Q.x0 && x < Q.x1 && z > Q.z0 && z < Q.z1) return 0;
      const L = land(x, z), F = CBZ.frontier; return F && F.height ? F.height(L.x, L.z) || 0 : 0;
    }
    // `floorAt` intentionally returns the fallback city datum (0) outside land.
    // Aircraft need the physical surface instead: over open water that is the
    // rendered sea, otherwise a hidden y=0 landing plane appears beneath them.
    if (CBZ.cityWaterAt) {
      try { if (CBZ.cityWaterAt(x, z)) return CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48; } catch (e) {}
    }
    if (CBZ.floorAt) { try { return CBZ.floorAt(x, z) || 0; } catch (e) { return 0; } }
    return 0;
  }
  CBZ.aircraftSurfaceY = floorY;   // read-only gameplay oracle used by audits
  // THE SEA IS NOT A RUNWAY. floorY answers the sea's surface over open water,
  // and the touchdown below used to grade a contact there like a runway: a
  // level arrival "landed" and the airframe rolled across the waves, free to
  // take off again (owner 2026-12-21: "planes don't crash in water, they just
  // glide over the surface"). Open water under the craft, with no deck or
  // pier between (craft._roof), is a DITCHING now: see ditchCraft.
  function openWaterAt(x, z) {
    if (!CBZ.cityWaterAt) return false;
    try { const L = land(x, z); return !!CBZ.cityWaterAt(L.x, L.z); } catch (e) { return false; }
  }
  function seaYAt(x, z) {
    if (CBZ.citySeaHeightAt) { try { const y = +CBZ.citySeaHeightAt(x, z); if (Number.isFinite(y)) return y; } catch (e) {} }
    return floorY(x, z);
  }
  function campaignActive() {
    try { return !!(CBZ.cityCampaignActive && CBZ.cityCampaignActive()); } catch (e) { return false; }
  }
  // Story mode owns the physical phone. Aircraft status/control prose goes there
  // instead of becoming another floating toast; if the campaign phone has not
  // loaded yet, silence is preferable to putting words back over the world.
  function aircraftNote(body, seconds, from) {
    if (campaignActive()) {
      if (CBZ.campaignUI && typeof CBZ.campaignUI.notify === "function") {
        try { CBZ.campaignUI.notify("personal", from || "Flight Ops", body); } catch (e) {}
      }
      return;
    }
    if (CBZ.city && CBZ.city.note) { try { CBZ.city.note(body, seconds); } catch (e) {} }
  }

  // ============================================================
  //  MODELS. The helicopters are city/airframes.js's, the jet is the F-35A
  //  unit (units/vehicles/f35.js). All that is built here is the hidden
  //  pilot silhouette the heli's cockpit eye solver reads, in two module
  //  singletons the disposer never frees (_shared).
  // ============================================================
  function assets() {
    if (G) return G;
    const shared = (o) => { if (o) o._shared = true; return o; };
    G = {
      mDark:   shared(vmat('metal', 0x1b1f26, { emissive: 0x060708, ei: 0.15 })),
      mGrey:   shared(vmat('metal', 0x707884, { emissive: 0x202329, ei: 0.25 })),
    };
    return G;
  }

  // the firing point: an EMPTY node, never a mesh. It used to be a glowing
  // 18 cm cube, and on Executive One (footL 12) it was pinned 6.6 m ahead of
  // the rotor mast, 3 m past the nose: the floating cube in front of the
  // President's helicopter.
  function addMuzzle(grp, x, y, z) {
    const m = new THREE.Object3D();
    m.name = "muzzle";
    m.position.set(x, y, z);
    grp.add(m);
    grp.userData.muzzle = m;                 // local-space muzzle node
    grp.userData.muzzleLocal = new THREE.Vector3(x, y, z);
  }

  /* ---- CIVIL HELICOPTERS are city/airframes.js's: one lofted light twin
     with real window holes, doors, cabin seats, rotor blur and lights, in
     civil, police, news, medical and VIP. Here we only add what a FLYABLE
     craft needs on top: the hidden pilot silhouette the cockpit eye solver
     reads, the nose point, the measured belly and the door the boarding arc
     opens. (The armed one is the AH-64 below, not a variant of this.) ------- */
  const _heliBelly = new Map();
  function buildHeliAirframe(opts) {
    opts = opts || {};
    const variant = opts.variant || (opts.vip ? "vip" : "civil");
    const grp = CBZ.airframes.build("heli", { variant: variant, livery: opts.livery });
    grp.name = opts.name || variant + "-heli";
    const rig = CBZ.airframes.rig(grp);
    const a = assets();
    // the pilot silhouette (eye reference for city/cockpit.js; hidden) in the
    // right-hand seat, where the pilot in command of a helicopter sits
    const pil = rig.meta.cabin.pilots[0];
    const heliPilot = new THREE.Group();
    const hpTorso = new THREE.Mesh(boxGeo(0.42, 0.46, 0.26), a.mDark); hpTorso.position.set(pil.x, -0.5 + 0.42 + 0.3, pil.z + 0.05); heliPilot.add(hpTorso);
    const hpHead = new THREE.Mesh(boxGeo(0.22, 0.22, 0.22), a.mGrey); hpHead.position.set(pil.x, -0.5 + 0.42 + 0.72, pil.z + 0.05); heliPilot.add(hpHead);
    heliPilot.visible = false;
    grp.add(heliPilot);
    grp.userData.pilot = heliPilot;
    // the pilot's door is the "canopy" the boarding arc swings open
    if (rig.doors.R) {
      const d = rig.doors.R;
      grp.userData.canopy = d.node;
      grp.userData.canopyDoor = "R";
      grp.userData.canopySill = { x: d.spec.skinX, z: d.spec.z, out: d.spec.skinX - 0.94 };
    }
    grp.userData.unarmed = true; grp.userData.muzzleLocal = new THREE.Vector3(0, -0.2, 3.7);
    // BELLY IS MEASURED, NOT TYPED: origin to the lowest point of the model
    if (!_heliBelly.has(variant)) {
      const bb = new THREE.Box3(), tb = new THREE.Box3();
      grp.updateMatrixWorld(true);
      grp.traverse(function (o) {
        if (!o.isMesh || o.userData.mk === "blur") return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        tb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); bb.union(tb);
      });
      _heliBelly.set(variant, Math.round(-bb.min.y * 1000) / 1000);
    }
    grp.userData.belly = _heliBelly.get(variant);
    // `pilot:false` — the caller seats its own crew (airtraffic.js does)
    if (opts.pilot !== false) seatCosmeticPilot(grp, "heli", opts.name || "Helicopter");
    return grp;
  }

  /* THE PLAYER'S ARMED HELICOPTER IS THE AH-64 APACHE (units/vehicles/
     ah64_apache.js), the same airframe Fort Brandt parks and NPC War flies:
     its rotors at their real rpm, its gear, its chin gun, its Hellfire rails
     (the missiles leave from them), its two crew. It used to be the civil
     light twin (city/airframes.js) with a "gunship" pod bolted on. Built
     through city/unitmodels.js; null until the unit file is on the page
     (placeHeli asks again when it lands). */
  function buildHeli() {
    if (!(CBZ.milModels && CBZ.milModels.has && CBZ.milModels.has("attackHeli"))) { wantUnit("attackHeli"); return null; }
    const made = CBZ.milModels.attackHeli();
    if (!made || !made.group) return null;
    const ud = made.group.userData;
    made.group.name = "AH-64 Apache";
    ud.groundOffset = 0;               // the wheels at the origin
    ud.belly = 0.02;
    return made.group;
  }
  // the head-of-state transport: deep green over white, gold cheat line
  function buildVipHeli(opts) {
    opts = opts || {};
    return buildHeliAirframe({ variant: "vip", name: opts.name || "Executive One", pilot: opts.pilot,
      livery: Object.assign({ body: 0x1f3b2d, belly: 0xe9e8e2, accent: 0xc9a24a }, opts.livery || {}) });
  }

  /* ---- THE JET IS THE F-35A. One model per machine: the fighter you own,
     the one parked on an island runway and the ones on Fort Brandt's flight
     line are all units/vehicles/f35.js (the airframe NPC War flies), built
     through city/unitmodels.js. Its own rig works its gear (up above 8 m),
     its bay doors (open for the release, shut behind it), its canopy (the
     boarding arc swings it on its hinge), its control surfaces, its nozzle
     glow and afterburner (off the throttle), and it carries its own pilot.
     The unit file is not on the page at boot: buildJet answers null until it
     is, and asks for it (wantF35); whoever wanted a jet asks again on its
     next pass (placeJet's heal pass, island_vehicles' runway). The old
     generic "F-22" built here out of taper boxes is deleted. ---------------- */
  // ONE LOAD PER UNIT FILE, then the owned fleet takes its place
  const _unitP = Object.create(null);
  function wantUnit(kind) {
    const M = CBZ.milModels;
    if (!M || !M.load || (M.has && M.has(kind)) || _unitP[kind]) return _unitP[kind] || null;
    _unitP[kind] = M.load([kind]).then(function () {
      _unitP[kind] = null;
      try { refreshFleet(); } catch (e) {}
    }).catch(function () { _unitP[kind] = null; });
    return _unitP[kind];
  }
  function f35Ready() { return !!(CBZ.milModels && CBZ.milModels.has && CBZ.milModels.has("jet")); }
  function wantF35() { return wantUnit("jet"); }
  CBZ.airWantJet = wantF35;
  function buildJet(o) {
    o = o || {};
    if (!f35Ready()) { wantF35(); return null; }
    const made = CBZ.milModels.jet({ nation: o.nation });
    if (!made || !made.group) return null;
    const grp = made.group, ud = grp.userData, rig = made.rig;
    grp.name = o.name || "F-35A";
    // the wheels stand on the deck at the origin (the unit's ground line)
    ud.groundOffset = 0;
    ud.belly = 0.02;
    // the internal load the bays show when they open: two AMRAAMs inboard,
    // a 2,000 lb JDAM on each heavy station (the player's missiles leave
    // from the AMRAAM stations, aircraft.js flies them)
    if (rig && rig.state) rig.state.load = "jdam";
    if (o.unarmed) ud.unarmed = true;
    return grp;
  }
  const BAY_SHOT = { wid: "aim120c" };
  // THE BAYS OPEN FOR THE SHOT. A craft whose airframe has weapon bays (the
  // F-35) keeps them shut until you pull the trigger; the doors take about a
  // second, the round leaves when they are open (flight loop below), and they
  // close a couple of seconds after the last one.
  function bayReady(craft) {
    const ud = craft.group && craft.group.userData, rig = ud && ud.rig, R = rig && rig.state;
    if (!rig || typeof rig.canFire !== "function" || !R || R.bayHold == null) return true;
    R.bayHold = Math.max(R.bayHold, R.clock + 2.4);       // ask for the doors (and keep them)
    if (rig.canFire(BAY_SHOT)) return true;
    if (!(craft._bayWait > 0)) craft._bayWait = 1.8;     // the shot waits on the doors
    return false;
  }

  // Shared runtime adapter for owned jets and adopted airport/base aircraft.
  // Modern exhausts use the reusable component; the tiny legacy branch keeps
  // third-party/older groups flyable without silently losing their effect.
  function powerJetPlumes(ud, power, time, lengthMul, radiusMul) {
    if (!ud || !ud.plume) return false;
    power = Math.max(0, Math.min(1, +power || 0));
    let modern = false;
    for (let i = 0; i < ud.plume.length; i++) {
      const p = ud.plume[i];
      if (CBZ.setRocketPlume && CBZ.setRocketPlume(p, power, time, lengthMul, radiusMul)) modern = true;
    }
    if (modern) return true;
    if (!ud.plumeMat) return false;
    const flick = 0.92 + Math.sin((+time || 0) * 1.7) * 0.08;
    const len = (0.35 + 1.5 * power) * flick * (lengthMul || 1);
    const rad = (0.55 + 0.45 * power) * (radiusMul || 1);
    for (let i = 0; i < ud.plume.length; i++) {
      ud.plume[i].visible = power > 0.01;
      ud.plume[i].scale.set(rad, len, rad);
    }
    ud.plumeMat.opacity = power > 0.01 ? 0.10 + 0.75 * power * power : 0;
    return true;
  }

  // ---- studio hook: pure mesh builders for tools/studio.mjs expr shots
  // (no arena/scene dependency — returns a fresh Object3D). Dev-only cost: nil.
  CBZ.debugBuildAircraft = { heli: buildHeli, civil: buildHeliAirframe, jet: function () { return buildJet(); }, vip: buildVipHeli };

  // ============================================================
  //  SPAWN / PLACEMENT
  // ============================================================
  function disposeGroup(obj) {
    if (!obj) return;
    if (obj.parent) obj.parent.remove(obj);
    obj.traverse(function (o) {
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
      const m = o.material;
      if (m && !m._shared && m.dispose) { try { m.dispose(); } catch (e) {} }
    });
  }

  // ---- SWAP-FIX contract with island_military.js: on a parked military craft
  // the live MAIN rotor mesh is tagged `userData.rotor` (spins about local Y)
  // and the tail rotor `userData.tailRotor` (spins about local X). Collect them
  // once at adoption so the per-frame spin is a flat array walk. Object3D-valued
  // tags are skipped here — that's our OWN builders' group.userData channel,
  // which spinRotors drives directly.
  function collectTaggedRotors(grp) {
    const mains = [], tails = [];
    if (grp && grp.traverse) {
      grp.traverse(function (o) {
        if (o === grp || !o.userData) return;
        if (o.userData.tailRotor) tails.push(o);
        else if (o.userData.rotor && !o.userData.rotor.isObject3D) mains.push(o);
      });
    }
    return { mains: mains, tails: tails };
  }
  // does a (possibly island-built) group expose a spinnable main rotor at all?
  function groupHasRotor(grp) {
    const ud = grp && grp.userData;
    if (ud && ud.rotor && ud.rotor.isObject3D) return true;    // builder-style pointer tag
    if (ud && ud.rotorcraft && ud.unitDrive) return true;      // an NPC War unit: it spins its own
    return collectTaggedRotors(grp).mains.length > 0;          // island-style mesh tags
  }

  // airClass is shared by the cockpit, weapons, network and AI. Keep that
  // contract while using the actual group to distinguish handling variants.
  function flightProfile(craft) {
    const rec = craft.sourceRec || {}, ud = craft.group.userData;
    const unit = rec.unitId || ud.unitId, model = ud.airframe || rec.airframeType;
    if (craft.kind === "heli") return ROTOR[unit] ? unit : ROTOR[model] ? model : "heli";
    if (CBZ.isFighterUnit?.(unit) && unit !== "f35") return unit;
    if (unit === "a400m" || rec.cargoLifter) return "cargo";
    if (unit === "b52") return "bomber";
    if (model === "single") return "prop";
    if (model === "bizjet" || model === "widebody" || model === "turboprop") return model;
    if (rec.b2 || unit === "b2_spirit") return "spirit";
    if (model === "narrowbody") return "airliner";
    if (rec.flightKind === "privatejet") return "bizjet";
    if (rec.flightKind === "turboprop") return "turboprop";
    return craft.airClass;
  }
  // A latched vehicle leaves with its carrier. Read the hold itself so a
  // mid-flight release changes the very next step, with no second manifest.
  function payloadRatio(hold) {
    let load = (hold.cargo?.length || 0) * 0.004 + (hold.actors?.length || 0) * 0.002;
    for (let i = 0; i < hold.vehicles.length; i++) {
      const rec = hold.vehicles[i].rec;
      load += rec && rec.kind === "tank" ? 0.18 : 0.065;
    }
    return Math.min(0.24, load);
  }

  function makeCraft(kind, opts) {
    opts = opts || {};
    const root = arenaRoot(); if (!root) return null;
    // Civilian airport theft reuses the exact parked airliner/private-jet group,
    // and (swap fix) so does a commandeered MILITARY jet/bomber/heli. Owned
    // craft keep using the purpose-built flight models.
    const grp = opts.group || (kind === "jet" ? buildJet({ unarmed: opts.armed === false }) : buildHeli());
    if (!grp) return null;               // the jet's unit file is still on its way
    if (opts.group) {
      // an adopted parked prop may have been matrix-frozen as static scenery by
      // the perf pass — the root moves every frame now, so wake its matrix.
      grp.matrixAutoUpdate = true;
    }
    if (!grp.parent) root.add(grp);
    const civilian = !!(opts.civilian || (opts.sourceRec && opts.sourceRec.civilian));
    const armed = !civilian && opts.armed !== false && !grp.userData.unarmed;
    // a unit airframe (the F-35, the AH-64) is real-size: the chase boom
    // comes off its footprint, the way a commandeered base machine's does
    const udC = grp.userData, dimC = udC.unitDrive && udC.aircraftDims;
    const footC = dimC ? Math.max(dimC.length || 0, dimC.span || 0) : 0;
    const craft = {
      kind, group: grp, muzzle: grp.userData.muzzleLocal || new THREE.Vector3(0, 0, 3),
      pos: grp.position, heading: 0, pitch: 0, roll: 0,
      vx: 0, vy: 0, vz: 0, speed: opts.speed != null ? opts.speed : (kind === "jet" ? JET_MIN : 0),
      throttle: opts.throttle != null ? opts.throttle : (kind === "jet" ? JET_MIN : 0),   // ENGINE power setting (jet only) — has an idle floor,
                                                 // unlike craft.speed (true airspeed), which can now sag
                                                 // below it in a stall (see planeStep).
      fireCD: 0,
      ammo: armed ? (kind === "jet" ? JET_AMMO : HELI_AMMO) : 0,
      maxAmmo: armed ? (kind === "jet" ? JET_AMMO : HELI_AMMO) : 0,
      gun: armed ? GUN_ROUNDS : 0, flares: armed ? FLARE_BURSTS : 0, gunAcc: 0, trig: false,      // (the fighter's cannon; flares: whoever is armed)
      rotorSpin: 0,
      belly: opts.belly != null ? opts.belly : (grp.userData.belly || 1.0),
      groundOffset: opts.groundOffset != null ? opts.groundOffset : grp.userData.groundOffset,
      modelYawOffset: opts.modelYawOffset || 0,
      externalGroup: !!opts.group,
      sourceRec: opts.sourceRec || null,
      civilian,
      armed,
      displayName: opts.name || (kind === "jet" ? "F-35A LIGHTNING II" : "AH-64 APACHE"),
      cameraBack: opts.cameraBack != null ? opts.cameraBack : (footC ? Math.max(9.5, Math.min(32, footC * 0.85)) : undefined),
      cameraUp: opts.cameraUp != null ? opts.cameraUp : (footC ? Math.max(10, Math.min(15, footC * 0.42)) : undefined),
      cameraAhead: opts.cameraAhead != null ? opts.cameraAhead : (footC ? Math.max(6, Math.min(18, footC * 0.5)) : undefined),
      // ---- damage / aero state (new) ----
      hp: CRAFT_MAX_HP, maxHp: CRAFT_MAX_HP,
      autorotating: false,     // heli engine-out fallback state
      stalled: false,          // jet (or heli rotor) currently past the stall AoA
      aoa: 0,                  // last computed angle-of-attack, deg (HUD/diagnostic)
      destroyed: false,
      // ---- flight model V2 state ----
      airClass: WING_V2[opts.airClass] ? opts.airClass
        : (kind === "heli" ? "heli"
        : (opts.civilian ? (opts.flightKind === "airliner" ? "airliner" : "prop") : "jet")),
      airspeed: 0,             // V2: every craft starts from a genuine standstill
      thr: null,               // V2 throttle 0..1 (lazily seeded on first V2 frame)
      sag: 0,                  // accumulated stall/gravity sink (m/s)
      onGround: true, _down: true,  // starts parked, not a touchdown
      rotorRate: null,         // eased rotor spin rate (spin-up/spin-down)
    };
    craft.flightProfile = flightProfile(craft);
    // Visible external rails are finite and stay spent across reboarding.
    const stores = grp.userData.rig?.state?.stores;
    if (armed && CBZ.isFighterUnit?.(udC.unitId) && udC.unitId !== "f35" && Array.isArray(stores)) {
      craft.maxAmmo = stores.length;
      craft.ammo = stores.filter(o => o.visible).length;
    }
    if (craft.flightProfile === "harrier") { craft.hover = true; craft.vector = 1; }
    if (craft.flightProfile === "bomber" || craft.flightProfile === "spirit") {
      craft.airClass = "airliner";
      grp.userData.cockpitClass = "bomber";
    }
    // island-tagged rotor meshes on an adopted group (military reuse) — collect
    // once, and un-freeze each so its local spin actually recomposes a matrix.
    craft.rotorParts = opts.group ? collectTaggedRotors(grp) : null;
    if (craft.rotorParts) {
      craft.rotorParts.mains.concat(craft.rotorParts.tails).forEach(function (o) { o.matrixAutoUpdate = true; });
    }
    grp.userData.craft = craft;
    if (CBZ.aircraftTank) CBZ.aircraftTank(craft);
    return craft;
  }

  const _craftEuler = new THREE.Euler();
  const _craftYawQ = new THREE.Quaternion();
  const _craftUp = new THREE.Vector3(0, 1, 0);
  const _milDrive = { thr: 0, agl: 0, speed: 0, vy: 0, pilot: "player" };
  const _milExit = { thr: 0, agl: 0, speed: 0, vy: 0, pilot: null };
  // pitch + = nose UP, roll + = RIGHT wing down, heading about world Y: the
  // one convention every flight step (heliStep, planeStep), the bailout
  // spiral and the chase cam share. Euler order YXZ is the aircraft order
  // (heading, then pitch about the wing, then roll about the fuselage). It
  // used to be three.js's default XYZ, which pitches about WORLD X after the
  // heading: correct only flying due north or south, and flying east or west
  // a climb showed as a bank. And rotation.x + tips a nose DOWN, so a plane
  // that was climbing showed its nose dipping.
  function setCraftRotation(craft, pitch, heading, roll) {
    if (!craft || !craft.group) return;
    const off = craft.modelYawOffset || 0;
    if (!off) {
      craft.group.rotation.order = "YXZ";
      craft.group.rotation.set(-(pitch || 0), heading, roll || 0);
      return;
    }
    // The airport meshes point down local +X, while the shared flight rig points
    // down +Z. Compose the model correction AFTER the complete flight attitude;
    // merely adding -90deg to Euler yaw makes pitch act like roll once airborne.
    craft.group.quaternion
      .setFromEuler(_craftEuler.set(-(pitch || 0), heading, roll || 0, "YXZ"))
      .multiply(_craftYawQ.setFromAxisAngle(_craftUp, off));
  }

  // ---- CRAFT DAMAGE: hostile fire/blast hitting the player's OWN flown
  // aircraft. Distinct from CBZ.cityHurtPlayer (the player's body HP, used
  // on foot / out of the cockpit) — this is the airframe's health. Control
  // authority degrades smoothly as hp drops (see controlAuthority below);
  // hitting 0 hp doesn't insta-kill the pilot, it forces the craft into its
  // damage fallback (autorotation for the heli; a stall/dive bias for the
  // jet) so a skilled player can still fight it down instead of a guaranteed
  // death the instant the bar empties.
  //
  // GETTING SHOT AT FEELS LIKE THE AIRFRAME TAKING IT, NOT A CUTSCENE: rounds
  // ring off the skin (a metallic smack + the whine of a skip), the airframe
  // jolts (camera shake on the chase view, a seat jolt in the cockpit), a
  // wedge on the screen rim points where it came from (eyes.js), and a hurt
  // airframe trails smoke (city/airbreak.js effects). The camera stays yours.
  function damageCraft(craft, dmg, fromX, fromZ) {
    if (!craft || craft.destroyed || dmg <= 0) return;
    // (nothing left of it, and hit again: it comes apart)
    if (craft.hp <= 0 && (craft.over = (craft.over || 0) + dmg) > 90 && !craft.onGround && !craft.lost && _aircraftFlying() === craft) { if (!CBZ.airBreak || !CBZ.airBreak.breakUp(craft)) { crashCraft(craft); return; } }
    craft.hp = Math.max(0, craft.hp - dmg);
    // where it hit, and what that does to her (city/airbreak.js): the skin, an engine, a wing, the tail
    if (CBZ.airBreak) { try { CBZ.airBreak.wound(craft, dmg / (craft.maxHp || 220), fromX, fromZ); } catch (e) {} }
    if (CBZ.shake) { try { CBZ.shake(Math.min(0.5, 0.08 + dmg * 0.01)); } catch (e) {} }
    if (CBZ.cockpitHitJolt) { try { CBZ.cockpitHitJolt(Math.min(1, 0.2 + dmg / 30)); } catch (e) {} }
    if (CBZ.hitFlash) { try { CBZ.hitFlash(Math.min(1, 0.25 + dmg / 40)); } catch (e) {} }
    if (fromX != null && fromZ != null && CBZ.eyes && CBZ.eyes.hitFrom) {
      try { CBZ.eyes.hitFrom(fromX, fromZ, Math.min(1, dmg / 30)); } catch (e) {}
    }
    if (CBZ.sfx) {
      try {
        CBZ.sfx("hit", { volume: Math.min(1.2, 0.5 + dmg * 0.04) });
        if (dmg < 25 && Math.random() < 0.45) CBZ.sfx("armor_hit", { volume: 0.65, ghost: true });
      } catch (e) {}
    }
  }
  // 0..1 multiplier applied to the pilot's control inputs (thrust/yaw/climb/
  // bank) — degrades gently from CTRL_DEGRADE_AT down to CTRL_FLOOR, never to
  // zero (a hurt bird is sloppy, not unflyable — keeps a damaged craft fun to
  // limp home in rather than a guaranteed loss).
  function controlAuthority(craft) {
    const frac = craft.maxHp > 0 ? craft.hp / craft.maxHp : 1;
    if (frac >= CTRL_DEGRADE_AT) return 1;
    const t = frac / CTRL_DEGRADE_AT;             // 0 (dead) .. 1 (at the degrade threshold)
    return CTRL_FLOOR + (1 - CTRL_FLOOR) * t;
  }
  // exposed so aircraft.js (gunfire/missile-splash near the player) can damage
  // the craft the player is actually flying without a hard dependency either
  // way — feature-detected from both sides.
  CBZ.cityPlayerAircraftDamage = function (dmg, fromX, fromZ) {
    const craft = _aircraftFlying();
    if (!craft) return false;
    damageCraft(craft, dmg, fromX, fromZ);
    return true;
  };
  CBZ.cityPlayerAircraftHp = function () {
    const craft = _aircraftFlying();
    return craft ? { hp: craft.hp, maxHp: craft.maxHp, kind: craft.kind } : null;
  };

  // systems/lockon.js UNIVERSAL-acquisition seam: the player's PARKED birds
  // (owned heli/jet + an adopted stolen craft) are lockable like any parked
  // car; the craft actually being FLOWN is the shooter platform, never a
  // target. Seek getter + square radius are cached per craft record so the
  // per-frame enumeration allocates nothing. cb(...) === false stops the walk.
  function craftLockSeek(craft) {
    if (!craft._lockSeek) {
      const d = airframeDims(craft);
      craft._lockRadius = Math.max(2.2, Math.min(6, (d && d.length ? d.length : 8) * 0.4));
      craft._lockSeek = function () {
        return !craft.destroyed && craft.pos && craft.group && craft.group.parent
          ? { x: craft.pos.x, y: craft.pos.y + 1.0, z: craft.pos.z }
          : null;
      };
    }
    return craft._lockSeek;
  }
  CBZ.cityPlayerAircraftEnumTargets = function (cb) {
    const flying = _aircraftFlying();
    for (let k = 0; k < 3; k++) {
      const craft = k === 0 ? heli : (k === 1 ? jet : stolenAir);
      if (!craft || craft === flying || craft.destroyed || !craft.pos || !craft.group || !craft.group.parent) continue;
      const seek = craftLockSeek(craft);
      if (cb(craft, seek, craft.pos.x, craft.pos.y + 1.0, craft.pos.z, craft._lockRadius, "aircraft") === false) return;
    }
  };

  // A machine of his comes to its base only while nobody sees that spot (it used to stand there all at once, bought from the phone or back after a wreck)
  const due = { heli: null, jet: null };
  function awaitBase(kind, x, y, z, place) {
    if (!CBZ.unseen) { place(true); return; }
    if (!due[kind] || due[kind].done) due[kind] = CBZ.unseen({ x: x, y: y, z: z, r: 9, h: 5 }, function () { if (g.mode === "city") place(true); });
  }
  // park the helicopter on the rooftop helipad
  function placeHeli(clear) {
    if (!g.cityOwnsHeli) { if (heli) { dropUnseen(heli.group); heli = null; } return; }
    const t = tower(); const pad = t && t.helipad;
    if (!pad) { return; }                   // no pad yet — try again on the next heal pass
    const px = pad.x, pz = pad.z, sy = pad.y != null ? pad.y : floorY(px, pz);
    const fresh = !heli;
    if (fresh) {
      if (!(CBZ.milModels && CBZ.milModels.has && CBZ.milModels.has("attackHeli"))) { wantUnit("attackHeli"); return; }
      if (clear !== true) { awaitBase("heli", px, sy, pz, placeHeli); return; }
      heli = makeCraft("heli"); if (!heli) return;
    }
    if (_aircraftFlying() === heli) return; // don't yank it out from under the pilot
    // left somewhere else: it is not fetched home while he can see it go or arrive
    if (!fresh && CBZ.unseen && Math.hypot(heli.pos.x - px, heli.pos.z - pz) > 3 && !(CBZ.unseen(heli.group) && CBZ.unseen({ x: px, y: sy, z: pz, r: 9, h: 5 }))) return;
    const py = (pad.y != null ? pad.y : floorY(px, pz)) + (heli.groundOffset != null ? heli.groundOffset : heli.belly);
    heli.pos.set(px, py, pz); heli._roof = pad.y ?? null; heli.onGround = true;
    heli.heading = 0; heli.pitch = 0; heli.roll = 0;
    heli.vx = heli.vy = heli.vz = 0; heli.speed = 0; heli.yawRate = 0; heli.bank = 0; heli.autorotating = false;
    setCraftRotation(heli, 0, 0, 0);
    if (RESUPPLY_AT_BASE) { heli.flares = FLARE_BURSTS; heli.ammo = heli.maxAmmo; heli.hp = heli.maxHp; rearmRig(heli); if (heli.fuel) heli.fuel.litres = heli.fuel.capacity; }
  }

  // base the F-35 on the deck hangar
  function placeJet(clear) {
    if (!g.cityOwnsJet) { if (jet) { dropUnseen(jet.group); jet = null; } return; }
    const t = tower(); const h = t && t.hangar;
    if (!h) { return; }
    const fresh = !jet;
    if (fresh) {
      if (!f35Ready()) { wantF35(); return; }
      if (clear !== true) { awaitBase("jet", h.x, h.y != null ? h.y : floorY(h.x, h.z), h.z, placeJet); return; }
      jet = makeCraft("jet"); if (!jet) return;
    }
    if (_aircraftFlying() === jet) return;
    if (!fresh && CBZ.unseen && Math.hypot(jet.pos.x - h.x, jet.pos.z - h.z) > 3 && !(CBZ.unseen(jet.group) && CBZ.unseen({ x: h.x, y: h.y, z: h.z, r: 9, h: 5 }))) return;
    // the jet stands in the tower's double-height bay, nose to the hangar
    // door (city/buildings.js makeMegaTower publishes the heading), wheels on
    // the deck's own surface
    const px = h.x, pz = h.z, hh = h.heading || 0;
    let deck = h.y != null ? h.y : floorY(px, pz);
    if (CBZ.surfaceTopAt) { const sy = CBZ.surfaceTopAt(px, pz, deck + 1.0, 0); if (sy != null && isFinite(sy) && sy > deck && sy < deck + 1.0) deck = sy; }
    const py = deck + (jet.groundOffset != null ? jet.groundOffset : jet.belly + 0.4);
    jet.pos.set(px, py, pz); jet._roof = deck;
    jet.heading = hh; jet.pitch = 0; jet.roll = 0;
    jet.vx = jet.vy = jet.vz = 0; jet.speed = JET_MIN; jet.throttle = JET_MIN;
    jet.airspeed = 0; jet.thr = null; jet.sag = 0; jet.onGround = true;
    setCraftRotation(jet, 0, hh, 0);
    if (RESUPPLY_AT_BASE) { jet.gun = GUN_ROUNDS; jet.flares = FLARE_BURSTS; jet.ammo = jet.maxAmmo; jet.hp = jet.maxHp; rearmRig(jet); if (jet.fuel) jet.fuel.litres = jet.fuel.capacity; }
  }

  // sold or lost: it leaves when nobody is looking at it
  function dropUnseen(obj) {
    if (CBZ.unseen && obj && obj.parent) CBZ.unseen(obj, function () { disposeGroup(obj); });
    else disposeGroup(obj);
  }

  // the airframe's own stores back on their racks (the F-35's AMRAAMs)
  function rearmRig(craft) {
    const rig = craft && craft.group && craft.group.userData.rig;
    if (rig && typeof rig.rearm === "function") { try { rig.rearm(); } catch (e) {} }
  }
  function refreshFleet() {
    // the owned machines' unit files, asked for as soon as they are owned (a
    // jet kept in the airport hangar is pulled out with no tower to park in)
    if (g.cityOwnsJet) wantF35();
    if (g.cityOwnsHeli) wantUnit("attackHeli");
    placeHeli();
    placeJet();
    _lastHeliFlag = !!g.cityOwnsHeli;
    _lastJetFlag = !!g.cityOwnsJet;
  }
  // expose for realestate / worldgen to nudge a re-place on ownership change
  CBZ.cityPlayerAircraftRefresh = refreshFleet;

  // ---- STEAL-TO-KEEP: spawn a HOT F-22 at (x,z) and board it immediately.
  // This is the trophy you risk your life for at the military base. It's marked
  // craft.hot=true: a hot jet is NOT yours yet — eject/die/leave and it despawns
  // (see the keep-gate + hot cleanup in onUpdate(12)). Land it inside an OWNED
  // hangar to launder it into a permanent g.cityOwnsJet. Storage.js calls this
  // both for the base steal AND when retrieving an already-kept jet from storage
  // (pass {owned:true} so it spawns already-yours, not hot).
  function spawnStolenJet(x, z, heading, opts) {
    opts = opts || {};
    const root = arenaRoot(); if (!root) return null;
    if (!f35Ready()) { wantF35(); return null; }   // the F-35's file is on its way
    // if a hot/parked jet object already exists and isn't being flown, recycle it
    if (jet && _aircraftFlying() !== jet) { dropUnseen(jet.group); jet = null; }
    const craft = makeCraft("jet"); if (!craft) return null;
    jet = craft;
    const gy = floorY(x, z);
    craft.pos.set(x, gy + (craft.groundOffset != null ? craft.groundOffset : craft.belly + GROUND_PAD), z);
    craft.heading = (heading || 0); craft.pitch = 0; craft.roll = 0;
    craft.vx = craft.vy = craft.vz = 0; craft.speed = JET_MIN; craft.throttle = JET_MIN;
    craft.group.position.copy(craft.pos);
    setCraftRotation(craft, 0, craft.heading, 0);
    craft.hot = !opts.owned;          // owned retrieval spawns already-yours
    enterAircraft(craft);
    return craft;
  }
  CBZ.citySpawnStolenJet = spawnStolenJet;

  function detachPropCollider(rec) {
    const col = rec && rec.collider;
    if (!col || rec._colliderDetached) return;
    if (rec._colliderHeight == null && col.y0 != null && col.y1 != null) {
      rec._colliderHeight = col.y1 - col.y0;
      rec._colliderY0Offset = col.y0 - (rec.pos.y || 0);
    }
    // (out of the grid in place, systems/physics.js: a splice + markCollidersDirty
    // cost the next query a rebuild of every box in the city)
    if (CBZ.colliderRemove) CBZ.colliderRemove(col);
    else {
      const i = CBZ.colliders ? CBZ.colliders.indexOf(col) : -1;
      if (i >= 0) CBZ.colliders.splice(i, 1);
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    rec._colliderDetached = true;
  }

  function restorePropCollider(rec) {
    const col = rec && rec.collider;
    if (!col || !rec.group) return;
    // Rebuild an AABB around the now-parked oriented footprint. It can be left
    // anywhere after a hijack, so the original gate bounds are no longer valid.
    const a = rec.group.rotation.y || 0;
    const ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a));
    const hw = Math.max(0.5, rec.colliderW || rec.footW || 3) * 0.5;
    const hl = Math.max(0.5, rec.colliderL || rec.footL || 5) * 0.5;
    const ex = ca * hw + sa * hl, ez = sa * hw + ca * hl;
    col.minX = rec.pos.x - ex; col.maxX = rec.pos.x + ex;
    col.minZ = rec.pos.z - ez; col.maxZ = rec.pos.z + ez;
    if (rec._colliderHeight != null) {
      col.y0 = rec.pos.y + (rec._colliderY0Offset || 0);
      col.y1 = col.y0 + rec._colliderHeight;
    }
    col._city = true;   // aircraft are city-world objects; never solid in the prison space
    // filed in place when it comes back; a box still in the array had its
    // bounds moved under the grid, and only that takes the rebuild
    if (CBZ.colliders && CBZ.colliders.indexOf(col) < 0 && CBZ.colliderAdd) CBZ.colliderAdd(col);
    else {
      if (CBZ.colliders && CBZ.colliders.indexOf(col) < 0) CBZ.colliders.push(col);
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    rec._colliderDetached = false;
  }

  function parkExternalCraft(craft) {
    if (!craft || !craft.externalGroup || !craft.sourceRec) return false;
    const rec = craft.sourceRec;
    if (rec.destroyed || craft.destroyed) return false;
    // ON WHAT IT STANDS ON. A bird set down on a roof pad was parked at the
    // terrain under the building (floorY), inside the tower; the roof is the
    // surface the landing clamp already measured (craft._roof).
    let gy = floorY(craft.pos.x, craft.pos.z);
    if (craft._roof != null && craft._roof > gy) gy = craft._roof;
    craft.pitch = craft.roll = 0;
    craft.vx = craft.vy = craft.vz = 0;
    craft.speed = 0;
    craft.airspeed = 0; craft.thr = null; craft.sag = 0; craft.onGround = true;
    craft.pos.y = gy + (craft.groundOffset != null ? craft.groundOffset : 0);
    setCraftRotation(craft, 0, craft.heading, 0);
    // keep the registry anchor honest if this rec's pos is a snapshot rather
    // than an alias of the group's live position (registerVehicle only aliases
    // when the rec arrives without one) — the collider rebuild reads rec.pos.
    if (rec.pos && rec.pos !== craft.pos) { rec.pos.x = craft.pos.x; rec.pos.y = craft.pos.y; rec.pos.z = craft.pos.z; }
    rec.heading = craft.heading + (craft.modelYawOffset || 0);
    rec.taken = false;
    rec.group.visible = true;
    rec.group.userData.craft = null;
    restorePropCollider(rec);
    if (stolenAir === craft) stolenAir = null;
    return true;
  }

  /* SOMEBODY FLEW IT HOME. You jumped, the crew kept it in the air and it is out of sight by now (city/bailout.js): it
     stands where you took it from, and can be taken again. One that has no such place is gone. */
  CBZ.airHome = function (craft) {
    if (!craft || craft.destroyed || _aircraftFlying() === craft) return false;
    if (craft.externalGroup && craft.sourceRec && craft.home) {
      craft.pos.x = craft.home.x; craft.pos.z = craft.home.z; craft.heading = craft.home.h; craft._roof = null;
      if (craft.group.position !== craft.pos) craft.group.position.set(craft.pos.x, craft.pos.y, craft.pos.z);
      const ud = craft.group.userData; if (ud.setGear) ud.setGear(1); if (ud.setBay) ud.setBay(0);
      if (parkExternalCraft(craft)) { craft.group.position.set(craft.pos.x, craft.pos.y, craft.pos.z); return true; }
    }
    if (stolenAir === craft) stolenAir = null; else if (jet === craft) jet = null;
    craft.destroyed = true; disposeGroup(craft.group); return true;
  };

  // ---- STEAL A FLYABLE FROM A PARKED PROP — the entry militaryvehicles.js calls
  // when you commandeer a base jet/bomber/helicopter or an airport airliner/
  // private jet. BOTH paths now attach the flight state to the EXACT parked
  // group: the distinct bomber/gunship silhouette you walked up to is the one
  // that takes off — no more swapping in a generic F-22/chopper stand-in. A
  // military heli only reuses its group when island_military.js tagged a live
  // rotor on it (userData.rotor); otherwise, and whenever the group is missing,
  // it falls back to the proven weaponised stand-in so blades never freeze
  // mid-air. Everything lives in the separate `stolenAir` slot so the owned
  // heli/Raptor singletons are untouched.
  // back: he sat in it when the game was left (CBZ.airRestore): nobody is thrown out of a seat that was his
  function spawnFlyableFromProp(rec, back) {
    if (!rec || !rec.pos || rec.destroyed) return null;
    const root = arenaRoot(); if (!root) return null;
    if (CBZ.player && CBZ.player._aircraft) return null;       // already airborne
    if (rec._ferry) return null;                               // somebody is flying it in to you
    // recycle a prior stolen bird if it's lying around un-flown
    if (stolenAir && _aircraftFlying() !== stolenAir) {
      if (!parkExternalCraft(stolenAir)) dropUnseen(stolenAir.group);
      stolenAir = null;
    }
    const craft = craftFromProp(rec);
    if (!craft) return null;
    stolenAir = craft;
    craft.home = { x: craft.pos.x, z: craft.pos.z, h: craft.heading || 0 };      // where it stood: who flies it home knows the way
    // ---- THE SEAT YOU ARE TAKING HAS SOMEBODY IN IT -----------------------
    // OWNER BUG (2026-07-27): "instead of throwing the pilot out and sitting in
    // the seat..." — the crew were never displaced at all. The player was handed
    // the controls while the captain sat in his chair for the whole flight.
    // This is the ONE call site on purpose: every route to the controls passes
    // through here (the door arc's handover, the flag-off instant path, and
    // cityAirborneStart), so no future path can quietly skip it. The crew leave
    // ALIVE and panicked — cityVacateFlightDeck is the un-killed twin of
    // citySpillCabin, and a hijacking is not a death, so nothing is logged to
    // the killfeed. Idempotent: a second call finds the seats already empty.
    if (back) { const cab = rec.group.userData.cabin; for (const s of cab && cab.seats || []) if (s.cockpit) s.reservedForNpc = false; }
    if (CBZ.cityVacateFlightDeck) { try { CBZ.cityVacateFlightDeck(rec, { byPlayer: !back }); } catch (e) {} }
    // A base bird is not yours: hot, impounded when you leave it. One you OWN
    // (bought, kept in your hangar, flown in to you) is yours in the air too:
    // it was flying hot, and a stand-in airframe was impounded on the apron.
    craft.hot = !(rec.owned && !rec.hot);
    craft.fromProp = true;                                    // so the keep-gate ignores it (only the Raptor launders)
    enterAircraft(craft);
    return craft;
  }
  CBZ.citySpawnFlyableFromProp = spawnFlyableFromProp;

  // THE FLIGHT STATE ON A PARKED PROP'S OWN GROUP: the airframe you walked up
  // to (or the one the ferry flies in to you) is the one that flies. Builds
  // the craft record and stands it where the prop stands; nobody is seated.
  function craftFromProp(rec) {
    const kind = rec.kind === "heli" ? "heli" : "jet";
    const civil = !!(rec.civilian && rec.kind === "plane");
    // THE SWAP FIX — reuse the real military airframe (flag-gated for revert)
    let milGroup = null;
    if (!civil && rec.group && rec.group.isObject3D &&
        (!CBZ.CONFIG || CBZ.CONFIG.AIR_MILITARY_REUSE !== false)) {
      if (kind !== "heli" || groupHasRotor(rec.group)) milGroup = rec.group;
    }
    // camera pull-back scales with the airframe footprint, so a bomber gets the
    // airliner-style frame while a fighter keeps the tight default chase cam.
    const foot = Math.max(rec.footW || 3, rec.footL || 5);
    // the civil chase boom comes straight off the airframe's real envelope:
    // back ~0.8 lengths, up ~1.2 fin heights, look-ahead ~half a length
    const dimLive = rec.aircraftDims || (rec.group && rec.group.userData && rec.group.userData.aircraftDims) || null;
    const dimL = dimLive ? dimLive.length : 20, dimH = dimLive ? dimLive.height : 6;
    const craft = makeCraft(kind, civil ? {
      group: rec.group,
      sourceRec: rec,
      civilian: true,
      armed: false,
      flightKind: rec.flightKind,     // airliner vs privatejet → V2 airClass
      name: (rec.model && rec.model.name) || "Airliner",
      modelYawOffset: rec.modelYawOffset != null ? rec.modelYawOffset : -Math.PI / 2,
      groundOffset: rec.groundOffset != null ? rec.groundOffset : 0,
      speed: 0,
      throttle: 0,
      cameraBack: Math.max(12, dimL * 0.8),
      cameraUp: Math.max(7, dimH * 1.2),
      cameraAhead: Math.max(8, dimL * 0.48),
    } : milGroup ? {
      group: milGroup,
      sourceRec: rec,
      armed: rec.armed !== false,     // military hardware keeps its missiles...
      airClass: rec.airClass || null, // ...but a freighter is not a fast mover
      name: (rec.model && rec.model.name) || (kind === "heli" ? "Military Gunship" : "Military Jet"),
      // military island models are built +Z-forward at heading 0 (rec supplies
      // an offset if a model deviates — same channel the airport recs use)
      modelYawOffset: rec.modelYawOffset != null ? rec.modelYawOffset : 0,
      groundOffset: rec.groundOffset != null ? rec.groundOffset : 0,
      cameraBack: Math.max(9.5, Math.min(32, foot * 0.85)),
      cameraUp: Math.max(10, Math.min(15, foot * 0.42)),
      cameraAhead: Math.max(6, Math.min(18, foot * 0.5)),
    } : null); if (!craft) return null;
    if (rec.left != null && rec.left < 1) craft.hp = craft.maxHp * Math.max(0.2, rec.left);      // (shot up when you left it: it has not healed meanwhile)
    // a reused military group has no builder muzzle — pin one to the model's
    // visual nose (respecting its yaw offset) so missiles leave the airframe,
    // not its centroid. An unarmed craft fires nothing, and an airframes.js
    // build already published its own muzzleLocal: neither gets one.
    const mud = craft.group.userData;
    if (milGroup && craft.armed !== false && !mud.unarmed && !mud.muzzle && !mud.muzzleLocal) {
      const yo = craft.modelYawOffset || 0, nose = (rec.footL || 5) * 0.55;
      addMuzzle(craft.group, Math.sin(-yo) * nose, 1.1, Math.cos(-yo) * nose);
      craft.muzzle = craft.group.userData.muzzleLocal;
    }
    // rec.heading is the parked MODEL yaw; convert back to the shared flight
    // heading before the per-model visual offset is reapplied.
    const heading = (rec.heading != null ? rec.heading : 0) - (craft.modelYawOffset || 0);
    const gy = floorY(rec.pos.x, rec.pos.z);
    const groundOffset = craft.groundOffset != null ? craft.groundOffset : craft.belly + GROUND_PAD;
    // Detach first. The aircraft itself is not a landing surface.
    if (craft.externalGroup) detachPropCollider(rec);
    craft.pos.copy(rec.pos);
    craft._roof = roofUnder(craft, craft.pos.y - groundOffset);
    craft.pos.y = Math.max(gy, craft._roof ?? gy) + groundOffset;
    craft.heading = heading; craft.pitch = 0; craft.roll = 0;
    craft.vx = craft.vy = craft.vz = 0;
    craft.speed = civil ? 0 : (kind === "jet" ? JET_MIN : 0);
    craft.group.position.copy(craft.pos);
    setCraftRotation(craft, 0, craft.heading, 0);
    return craft;
  }

  // ---- START THE RUN ALREADY IN THE AIR -----------------------------------
  // Every path into an aircraft in this game has, until now, begun on the
  // ground: you walk up to a parked airframe and board it. The PILOT origin
  // (city/origins.js) needs the opposite — the owner's b2code.html opens with
  // the player already at 1,750 m doing 232 m/s, and the reason that reads so
  // well is that it drops you INTO a situation instead of next to one.
  //
  // This is deliberately NOT a second boarding path. It is spawnFlyableFromProp
  // followed by the four state writes that turn a parked airframe into a
  // cruising one — altitude, heading, speed, and the velocity vector that
  // matches them — using the SAME forward convention the V2 integrator uses
  // (forward = sin(heading)·cos(pitch), sin(pitch), cos(heading)·cos(pitch),
  // flyWing below). Doing it here rather than in origins.js keeps that
  // convention in the one file that owns it; a mission that wants to open in
  // the air gets it for free.
  //
  // opts: {alt} metres ASL (default 1200) · {speed} m/s (default the craft's
  // own cruise) · {heading} radians · {pitch} radians (default level) ·
  // {x, z} where the flight begins (default over the stand it was parked on;
  // a map's own air start, city/origins.js).
  CBZ.cityAirborneStart = function (rec, opts) {
    opts = opts || {};
    const craft = spawnFlyableFromProp(rec);
    if (!craft) return null;
    if (Number.isFinite(opts.x) && Number.isFinite(opts.z)) { craft.pos.x = opts.x; craft.pos.z = opts.z; }
    const h = opts.heading != null ? opts.heading : craft.heading;
    const pitch = opts.pitch != null ? opts.pitch : 0;
    // Ground clearance is not optional: the airfield sits on terrain and a
    // "1,200 m" that is 1,200 m ASL over a 900 m mountain is 300 m AGL. Take
    // whichever of the two is higher so the opening shot is always sky.
    const gy = floorY(craft.pos.x, craft.pos.z);
    const alt = opts.here ? opts.alt : Math.max(opts.alt != null ? opts.alt : 1200, gy + 400);      // (here: taken over in flight, city/hijack.js)
    const spd = opts.speed != null ? opts.speed
      : (craft.kind === "heli" ? 18 : Math.max(JET_MIN, craft.cruise || 90));
    craft.pos.y = alt;
    craft.heading = h; craft.pitch = pitch; craft.roll = 0;
    craft.speed = spd;
    craft.throttle = spd;
    // THE WING FLIES `airspeed`, not `speed`. A parked airframe stands at
    // airspeed 0 with its throttle unset, and this used to leave both, so every
    // airborne start (the Pilot, in Gang City and in Frontier) began 1,750 m up
    // at a dead stop: stalled, nose falling, the stick mush for the first ten
    // seconds. Hand the wing the speed it was given; a null throttle is seeded
    // by flyWing to the setting that holds that speed level.
    if (craft.flightProfile === "harrier" && spd > WING_V2.harrier.vr) { craft.hover = false; craft.vector = 0; }
    craft.airspeed = spd; craft.thr = null; craft.sag = 0;
    if (CBZ.aircraftTank) CBZ.aircraftTank(craft, 0.85);      // (you did not get to look at the gauge first)
    craft.onGround = false; craft._down = false; craft.stalled = false; craft._roof = null;
    const cp = Math.cos(pitch);
    craft.vx = Math.sin(h) * cp * spd;
    craft.vy = Math.sin(pitch) * spd;
    craft.vz = Math.cos(h) * cp * spd;
    craft.group.position.copy(craft.pos);
    setCraftRotation(craft, craft.pitch, craft.heading, craft.roll);
    // the player marker rides the craft; re-sync it now that we have moved it
    const P = CBZ.player;
    if (P && P.pos) { P.pos.set(craft.pos.x, craft.pos.y, craft.pos.z); P.vy = 0; P.grounded = false; }
    // A craft entered on the apron has its gear down and its landing lights
    // on; one at cruise does not. Feature-detected — a craft with no gear
    // model simply skips it.
    if (craft.gearDown !== undefined) craft.gearDown = false;
    // Unit rigs derive velocity from their previous transform. Seed that
    // history at cruise, so the move from the apron is never a flight step.
    const ud = craft.group.userData;
    if (alt - gy >= 45 && CBZ.airframes && CBZ.airframes.poseGear) CBZ.airframes.poseGear(craft.group, 0);
    if (ud && (CBZ.isFighterUnit?.(ud.unitId) || ["b2_spirit", "a400m", "b52"].includes(ud.unitId)) && ud.rig) {
      if (ud.rig.settle) ud.rig.settle({agl:alt - gy});
      if (alt - gy >= 25) {
        if (ud.setGear) ud.setGear(0);
        else if (ud.rig.setGear) ud.rig.setGear(0);
      }
    }
    return craft;
  };

  /* ============================================================
     SAVED IN THE SEAT, AND BACK IN IT (city/origins.js Continue).
     CBZ.airSnapshot() is the aircraft you sit in as plain data: which one it
     is, whose, what is wrong with it, what it carries and every number the
     flight steps hand from one frame to the next. CBZ.airRestore(that) puts
     you back at its controls in the same instant of the same flight.
     THE SAME ONE: where it stood when the world put it there is saved with it.
     If one of its kind stands there now, that is the one that flies. If none
     does yet (its base is not built, its stand is out of sight), one is built
     where you are, and the one the world stands there later is taken away
     again (lateTwin): there are never two of it.
     ============================================================ */
  const FLIGHT_KEPT = ["heading", "pitch", "roll", "vx", "vy", "vz", "speed", "airspeed", "throttle", "thr", "sag",
    "yawRate", "bank", "vector", "_vtReverse", "hover", "rotorRate", "rotorSpin", "collective", "afterburner", "aoa", "stalled",
    "onGround", "_down", "_flew", "_fallV", "_gearCmd", "told", "hot"];
  const STORES_KEPT = ["ammo", "gun", "flares", "bombAmmo", "jdamAmmo", "clusterAmmo", "napalmAmmo", "nukeAmmo"];
  const WOUND_KEPT = ["tail", "tr", "fuel", "fire", "idle", "noTail", "over"];
  const plain = (v) => typeof v === "boolean" || Number.isFinite(v);
  // which machine a record is: a unit file's, or one of city/airframes.js's
  function airModel(rec) {
    const ud = rec.group && rec.group.userData || {}, unit = rec.b2 ? "b2_spirit" : rec.unitId || ud.unitId || null;
    if (unit) return { unit: unit, type: null };
    const t = rec.airframeType || ud.airframe || null;
    return { unit: null, type: t && t.slice(0, 4) === "heli" ? (t === "heli-vip" ? "vip" : "heli") : t };
  }
  function sameModel(rec, s) { const m = airModel(rec); return m.unit === (s.unit || null) && m.type === (s.type || null) && !!rec._motorcade === (s.role === "exec"); }
  // on the world itself. (The one on a yacht's deck is numbered from the yacht.)
  function inWorld(grp) {
    for (let p = grp.parent; p; p = p.parent) if (p.position && (Math.abs(p.position.x) + Math.abs(p.position.y) + Math.abs(p.position.z) > 0.01 || Math.abs(p.rotation.y) > 1e-4)) return false;
    return !!grp.parent;
  }
  CBZ.airSnapshot = function () {
    const c = _aircraftFlying(), rec = c && c.sourceRec;
    if (!c || c.destroyed || c.lost || c.slide || c.worldParked || !c.group || !inWorld(c.group)) return null;      // (coming apart, or on its belly: there is no flight to go back to)
    const ud = c.group.userData, s = { v: 2, x: c.pos.x, y: c.pos.y, z: c.pos.z, hp: c.hp };
    if (rec) {
      if (rec.destroyed) return null;
      Object.assign(s, airModel(rec)); if (!s.unit && !s.type) return null;
      s.role = rec._motorcade ? "exec" : "prop"; s.name = rec.model && rec.model.name;
      s.nation = rec.nation || null; s.owner = rec.owner || null; s.seed = rec.seed;
      s.rec = { hot: !!rec.hot }; for (const k of ["owned", "reboard", "armed"]) if (rec[k] != null) s.rec[k] = !!rec[k];
      if (ud.livery != null) s.livery = ud.livery;
      // one with a walk-in cabin, its seats and its doors (city/island_airport.js), not the bare hull
      s.cabin = !!(ud.cabin && ud.cabin.walk || ud.doorRig);
      const h = c.home; s.home = { x: rec._stand0 ? rec._stand0.x : h ? h.x : c.pos.x, z: rec._stand0 ? rec._stand0.z : h ? h.z : c.pos.z, h: h ? h.h : c.heading };
      if (rec._fromLine) s.line = rec._fromLine;
      const e = rec._storedAirEntry; if (e) s.stored = { place: e.place, lx: e.lx, lz: e.lz };
      if (rec._crewFlies) s.crew = true;
    } else if (c === heli) { s.role = "heli"; s.unit = "ah64_apache"; }
    else if (c === jet) { s.role = "jet"; s.unit = "f35"; }
    else return null;
    for (const k of FLIGHT_KEPT) if (plain(c[k])) s[k] = c[k];
    for (const k of STORES_KEPT) if (Number.isFinite(c[k])) s[k] = c[k];
    if (c.fuel) s.fuel = c.fuel.litres;
    const rig = CBZ.airframes && CBZ.airframes.rig && CBZ.airframes.rig(c.group);
    if (rig) { s.gear = rig.state.gear; s.flap = rig.state.flap; } else if (Number.isFinite(ud.gearDown)) s.gear = ud.gearDown;
    const E = ud.airEngines; if (E) s.engines = { power: E.power, torque: E.torque, list: E.list.map(function (e) { return [e.n, e.egt, e.oil]; }) };
    const W = c.wnd; if (W) { s.wnd = { eng: W.eng.slice(), wing: W.wing.slice() }; for (const k of WOUND_KEPT) if (plain(W[k])) s.wnd[k] = W[k]; }
    if (c._b2 && CBZ.strategicPayloadReadout) s.payload = CBZ.strategicPayloadReadout().payload;
    const f = c._auto; if (f) s.auto = { to: { x: f.to.x, y: f.to.y, z: f.to.z }, low: f.low, phase: f.phase, cruiseY: f.cruiseY, hold: f.hold, t: f.t };
    s.view = { cockpit: !!(CBZ.cockpitViewActive && CBZ.cockpitViewActive()) }; if (CBZ.camTouchZoom) s.view.zoom = CBZ.camTouchZoom(0);
    return s;
  };
  // the unit file it is built from, for whoever has to have it on the page first
  CBZ.airNeeds = function (s) { return s && typeof s.unit === "string" ? s.unit : null; };

  const _free = (r) => r && r.group && r.group.parent && !r.taken && !r.destroyed && !r._line && !r._ferry && !r._aiActive && (r.kind === "plane" || r.kind === "heli");
  // the one that stands where it came from
  function atHome(s) {
    const K = CBZ.airportKit, all = new Set((CBZ.cityMilitaryVehicles || []).concat(K && K.records ? K.records() : []));      // (the airport's are entered in the registry a tick later)
    let best = null, bd = 8;
    for (const r of all) {
      if (!_free(r) || !sameModel(r, s)) continue;
      if (s.line) { if (r._fromLine === s.line) return r; continue; }
      if (!s.home) { if (s.rec.hot === !!r.hot && !r.owned && (r.model && r.model.name) === s.name) return r; continue; }      // (a save from before the stand was kept)
      const q = r._stand0 || r.pos, d = Math.hypot(q.x - s.home.x, q.z - s.home.z); if (d < bd) { bd = d; best = r; }
    }
    return best;
  }
  function buildAgain(s) {
    const o = { hot: s.rec.hot, name: s.name, nation: s.nation || undefined, y: s.y, seed: s.seed, livery: s.livery };
    if (s.unit) return CBZ.citySpawnMilitaryUnit && CBZ.milModels && CBZ.milModels.has && CBZ.milModels.has(s.unit) ? CBZ.citySpawnMilitaryUnit(s.unit, s.x, s.z, s.heading, o) : null;
    const K = CBZ.airportKit, yaw = s.heading - Math.PI / 2;
    if (s.cabin && K && K.boardable && (s.type === "bizjet" || s.type === "narrowbody" || s.type === "widebody")) {
      const g0 = s.type === "bizjet" ? K.jet(s.x, s.z, yaw, s.livery) : K.airliner(s.x, s.z, yaw, s.livery, s.type); if (!g0) return null;
      g0.position.y = s.y; K.boardable(g0, s.x, s.z, yaw, 18, 18, s.name); return K.record(g0);
    }
    o.civilAirframe = s.type;
    return CBZ.citySpawnMilitaryUnit ? CBZ.citySpawnMilitaryUnit(s.type, s.x, s.z, s.heading, o) : null;
  }
  // the world has stood another of it where it came from
  let twin = null, twinT = 0;
  function takeAway(rec) {
    const K = CBZ.airportKit;
    detachPropCollider(rec); rec.taken = rec.destroyed = true; rec.reboard = false;
    if (K && K.record && K.record(rec.group)) K.stow(rec); else if (CBZ.cityUnregisterMilitaryVehicle) CBZ.cityUnregisterMilitaryVehicle(rec);
    rec.group.visible = false; if (rec.group.parent) rec.group.parent.remove(rec.group);
  }
  function lateTwin(dt) {
    if (!twin || (twinT -= dt) > 0) return; twinT = 0.5;
    if (twin.rec.destroyed) { twin = null; return; }
    for (const r of CBZ.cityMilitaryVehicles || []) {
      if (r === twin.rec || !_free(r) || r._storedAirEntry || !sameModel(r, twin.s)) continue;
      const q = r._stand0 || r.pos; if (Math.hypot(q.x - twin.s.home.x, q.z - twin.s.home.z) < 8) { if (!CBZ.unseen || CBZ.unseen(r.group)) { takeAway(r); twin = null; } return; }
    }
  }
  /* WHAT IT STOOD ON IS STILL UNDER IT (a ship's deck may have sailed). In the air: nothing to ask. */
  function held(s) {
    if (!s.onGround) return true;
    const gy = floorY(s.x, s.z), top = CBZ.surfaceTopAt ? CBZ.surfaceTopAt(s.x, s.z, s.y + 0.15, 0.5) : gy, on = Math.max(gy, Number.isFinite(top) ? top : gy);
    return s.y - on < 4 && !(on <= gy + 0.01 && openWaterAt(s.x, s.z));
  }
  // the rounds already gone are gone from the rails too
  function sparing(craft) {
    const ud = craft.group.userData, rig = ud.rig, gone = Math.max(0, craft.maxAmmo - craft.ammo), stores = rig && rig.state && rig.state.stores;
    if (ud.b2Spend) { const B = rig && rig.state && rig.state.bays || []; for (let n = 20 - (craft.bombAmmo | 0) - (craft.jdamAmmo | 0) - B.reduce(function (q, b) { return q + b.next; }, 0); n > 0; n--) ud.b2Spend(); }
    else if (rig && rig.spent) rig.spent(gone);
    else if (Array.isArray(stores) && craft.maxAmmo === stores.length) stores.forEach(function (o, i) { o.visible = i >= gone; });
  }
  CBZ.airRestore = function (s) {
    if (!s || _aircraftFlying() || !arenaRoot() || ![s.x, s.y, s.z, s.heading, s.hp].every(Number.isFinite)) return null;
    if (!(s.v >= 2)) {      // a save from before the flight was kept whole: a stolen one, in the air
      if (!(s.hp > 0)) return null;
      const v = s.speed || 0, cp = Math.cos(s.pitch || 0);
      s = Object.assign({}, s, { role: "prop", rec: { hot: true, owned: false, reboard: true }, hot: true, onGround: false, unit: s.unit || null, type: s.unit ? null : s.type,
        airspeed: v, throttle: v, hover: !!s.unit && s.unit === "harrier" && v < 40, vx: Math.sin(s.heading) * cp * v, vy: Math.sin(s.pitch || 0) * v, vz: Math.cos(s.heading) * cp * v });
      if (s.unit === "harrier") s.vector = s.hover ? 1 : 0;
    }
    if (!held(s)) return null;
    let craft = null, rec = null, entry = null;
    if (s.role === "heli") { if (!g.cityOwnsHeli) return null; if (!heli) heli = makeCraft("heli"); craft = heli; }
    else if (s.role === "jet") { if (!s.hot && !g.cityOwnsJet) return null; if (!jet) jet = makeCraft("jet"); craft = jet; }
    else {
      if (!s.rec || !s.unit && !s.type) return null;
      if (s.unit === "b2_spirit" && CBZ.strategicEnsureB2) CBZ.strategicEnsureB2();
      if (s.role === "exec" && CBZ.motorcade && CBZ.motorcade.standHelicopter) CBZ.motorcade.standHelicopter();
      entry = s.stored && CBZ.cityStorage && CBZ.cityStorage.airEntry ? CBZ.cityStorage.airEntry(s.stored) : null;
      rec = entry && _free(entry.rec) ? entry.rec : atHome(s);
      const made = !rec; if (made) rec = buildAgain(s); if (!rec) return null;
      Object.assign(rec, s.rec); if (s.owner) rec.owner = s.owner; if (s.nation) rec.nation = s.nation; if (s.role === "exec") rec._motorcade = true;
      craft = spawnFlyableFromProp(rec, true);
      if (!craft) { if (made) takeAway(rec); return null; }
      if (s.home) { rec._stand0 = { x: s.home.x, z: s.home.z }; craft.home = { x: s.home.x, z: s.home.z, h: s.home.h || 0 }; }
      if (s.line) { rec._fromLine = s.line; if (CBZ.airline && CBZ.airline.gone) CBZ.airline.gone(s.line); }
      else if (made && s.home && !entry) { twin = { rec: rec, s: s }; twinT = 0; }
      if (entry) entry.keep(rec);
    }
    if (!craft) return null;
    if (_aircraftFlying() !== craft) enterAircraft(craft);
    const ud = craft.group.userData;
    craft.pos.set(s.x, s.y, s.z);
    for (const k of FLIGHT_KEPT) if (plain(s[k])) craft[k] = s[k];
    if (!plain(s.thr)) craft.thr = null;
    // on its wheels, or clear of the ground it was clear of
    craft._roof = roofUnder(craft, s.y - restOf(craft));
    const on = Math.max(floorY(s.x, s.z), craft._roof == null ? -1e9 : craft._roof) + restOf(craft);
    if (s.onGround || craft.pos.y < on) craft.pos.y = on;
    craft.hp = Math.min(craft.maxHp, s.hp);
    for (const k of STORES_KEPT) if (Number.isFinite(s[k]) && Number.isFinite(craft[k])) craft[k] = Math.max(0, s[k]);
    if (s.wnd && CBZ.airBreak && CBZ.airBreak.prep(craft.group, craft.modelYawOffset)) craft.wnd = Object.assign({ tail: 1, tr: 1, fuel: 0, fire: 0, idle: 0, tubes: [], jolt: 0 }, s.wnd, { eng: s.wnd.eng.slice(), wing: s.wnd.wing.slice() });
    const E = enginesOf(craft);
    if (s.engines) { E.list.forEach(function (e, i) { const q = s.engines.list[i]; if (q) { e.n = q[0]; e.egt = q[1]; e.oil = q[2]; } }); E.power = s.engines.power; E.torque = s.engines.torque || 0; E.fresh = false; E.at = CBZ.now || 0; }
    sparing(craft);
    if (craft._b2) { craft._b2Init = true; if (s.payload && CBZ.strategicPayloadLoad) CBZ.strategicPayloadLoad(s.payload); }      // (aboard already: no word of welcome)
    craft.group.position.copy(craft.pos);
    setCraftRotation(craft, craft.pitch, craft.heading, craft.roll);
    const gear = Number.isFinite(s.gear) ? s.gear : gearTarget(craft, craft.pos.y - on, null), rig = CBZ.airframes && CBZ.airframes.rig && CBZ.airframes.rig(craft.group);
    if (rig) { CBZ.airframes.poseGear(craft.group, gear); if (Number.isFinite(s.flap)) rig.state.flap = s.flap; }
    else if (ud.rig) { if (ud.rig.settle) ud.rig.settle({ agl: craft.pos.y - on }); if (craft.kind !== "heli") { if (ud.setGear) ud.setGear(gear); else if (ud.rig.setGear) ud.rig.setGear(gear); } }
    craft.gearDown = gear >= 0.99;
    if (rec) rec._crewFlies = false;
    if (s.auto && craft.kind === "heli") {
      const back = function () { if (rec) rec._crewFlies = false; }, h = CBZ.airFlyTo({ to: s.auto.to, low: s.auto.low, onLanded: back, onFail: back });
      if (h) { Object.assign(craft._auto, { phase: s.auto.phase, cruiseY: s.auto.cruiseY, hold: s.auto.hold, t: s.auto.t }); if (rec) rec._crewFlies = !!s.crew; }
    }
    if (craft.fuel && Number.isFinite(s.fuel)) craft.fuel.litres = Math.max(0, Math.min(craft.fuel.capacity, s.fuel));      // (after the autopilot: he fills her up)
    const P = CBZ.player; P.pos.set(craft.pos.x, craft.pos.y, craft.pos.z); P.speed = craft.speed;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    if (s.view) { if (CBZ.camTouchZoom && s.view.zoom > 0) CBZ.camTouchZoom(Math.log(s.view.zoom / CBZ.camTouchZoom(0)) / 0.06); if (CBZ.cockpitSetView) CBZ.cockpitSetView(!!s.view.cockpit); }
    return craft;
  };

  /* ============================================================
     FLYABLES PARKED BY ANOTHER WORLD.
     Gang City's own birds are the penthouse heli and the Raptor (ownership
     flags, the mega-tower pad). Another vehicle world (config.js
     CBZ.VEHICLE_MODES: the disaster island, world/island_vehicles.js) parks
     its own machine somewhere it built, and flies it with exactly this file:
     the same airframe (city/airframes.js), the same heliStep, the same door
     arc, the same seat exit, the same crash. Nothing here knows about the
     island; the island says where, this file says how.

       CBZ.airParkFlyable({x, y, z, heading, variant, name, livery})
           -> craft   y is the SURFACE the skids stand on
       CBZ.airUnpark(craft)        tear it down (match reset)
       CBZ.airBoard(craft)         board it (the door arc, then the seat)
       CBZ.airParkedCraft()        the live list (for a world's prompts)
     A parked craft is solid to people on foot (one collider round the
     fuselage, `noAircraft` so no flight sweep ever crashes into it) and is
     never in the city's ownership/keep/hot-jet machinery.
     ============================================================ */
  const worldParked = [];
  function parkCollider(craft) {
    // a unit airframe publishes its body (the F-35: 15.7 m by 2.9 m); the
    // helicopter is the light twin's cabin
    const dimA = craft.group && craft.group.userData.aircraftDims, dimP = dimA && dimA.bodyL ? dimA : null;
    const len = dimP && dimP.bodyL ? dimP.bodyL : 8.2, wid = dimP && dimP.bodyW ? dimP.bodyW : 2.1, ht = dimP && dimP.height ? Math.min(3, dimP.height * 0.62) : 2.6;
    const h = craft.heading || 0, ca = Math.abs(Math.cos(h)), sa = Math.abs(Math.sin(h));
    // the cabin, not the tail boom's full reach: walk round the tail, not into the cab
    const ex = (ca * wid / 2 + sa * len / 2) * 0.8, ez = (sa * wid / 2 + ca * len / 2) * 0.8;
    const base = craft.pos.y - (craft.groundOffset != null ? craft.groundOffset : craft.belly);
    const c = craft._parkCol || (craft._parkCol = { minX: 0, maxX: 0, minZ: 0, maxZ: 0, y0: 0, y1: 0, ref: null, noAircraft: true, veh: null });
    c.veh = craft.group || craft.externalGroup || null;   // a box round a hull, not a wall (gore.js lands blood on the hull)
    c.minX = craft.pos.x - ex; c.maxX = craft.pos.x + ex;
    c.minZ = craft.pos.z - ez; c.maxZ = craft.pos.z + ez;
    c.y0 = base + 0.25; c.y1 = base + ht;
    if (CBZ.colliders && CBZ.colliders.indexOf(c) < 0 && CBZ.colliderAdd) CBZ.colliderAdd(c);   // (in place: see detachPropCollider)
    else {
      if (CBZ.colliders && CBZ.colliders.indexOf(c) < 0) CBZ.colliders.push(c);
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
  }
  function unparkCollider(craft) {
    const c = craft && craft._parkCol;
    if (!c || !CBZ.colliders) return;
    if (CBZ.colliderRemove) { CBZ.colliderRemove(c); return; }
    const i = CBZ.colliders.indexOf(c);
    if (i >= 0) { CBZ.colliders.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
  }
  function parkFlyable(o) {
    o = o || {};
    // kind "jet": the F-35A (buildJet), parked on a runway threshold (the
    // archipelago's airstrips); null until the unit file is on the page (the
    // caller asks again); default the heli (the VIP airframe: a civil machine,
    // never armed). o.armed: a jet carries its AMRAAMs in its bays and fires
    // them like the base jet ([LMB], the touch reticle); owner 2026-10-29 on
    // the Isles runway's F-35: "there's no weapon button with it".
    const isJet = o.kind === "jet";
    if (!arenaRoot() || (!isJet && !CBZ.airframes)) return null;
    const armed = isJet && o.armed === true;
    const grp = isJet ? buildJet({ unarmed: !armed, name: o.name }) : buildHeliAirframe({ variant: o.variant || "vip", name: o.name || "Helicopter", livery: o.livery, pilot: false });
    if (!grp) return null;
    const craft = makeCraft(isJet ? "jet" : "heli", { group: grp, armed: armed, name: o.name || (isJet ? "F-35A" : "Helicopter") });
    if (!craft) return null;
    craft.externalGroup = false;          // ours, built here: no airport registry behind it
    craft.rotorParts = null;
    craft.worldParked = true;
    craft._world = g.mode;
    // THE SKIDS ON THE DECK. The flight clamp's default rest height is the
    // belly plus GROUND_PAD, a margin for typed belly numbers; this
    // airframe's belly is MEASURED (buildHeliAirframe), so it rests on its skids.
    // A jet sits on its gear the way the hangar jet does (placeJet).
    craft.groundOffset = isJet ? (grp.userData.groundOffset != null ? grp.userData.groundOffset : craft.belly + 0.4) : craft.belly + 0.02;
    if (isJet) { craft.speed = JET_MIN; craft.throttle = JET_MIN; craft.airspeed = 0; craft.thr = null; craft.sag = 0; craft.onGround = true; }
    craft.heading = o.heading || 0; craft.pitch = 0; craft.roll = 0;
    craft.pos.set(o.x, (o.y || 0) + craft.groundOffset, o.z);
    craft.group.position.copy(craft.pos);
    setCraftRotation(craft, 0, craft.heading, 0);
    craft.rotorRate = 0;
    craft._parked = true;
    worldParked.push(craft);
    parkCollider(craft);
    return craft;
  }
  CBZ.airParkFlyable = parkFlyable;
  CBZ.airUnpark = function (craft) {
    const i = worldParked.indexOf(craft);
    if (i < 0) return false;
    if (_aircraftFlying() === craft) exitAircraft();
    worldParked.splice(i, 1);
    unparkCollider(craft);
    disposeGroup(craft.group);
    return true;
  };
  // o.pax: you get in the back, and the one who flies it stays where he is.
  // o.now: no walk to the door (somebody lifts you in)
  CBZ.airBoard = function (craft, o) {
    if (!craft || craft.destroyed || (worldParked.indexOf(craft) < 0 && craft !== heli) || _aircraftFlying()) return false;
    if (o && o.now) { craft._pax = !!o.pax; return enterAircraft(craft); }
    boardCraft(craft, !!(o && o.pax));
    return true;
  };
  /* A PLACE TO COME DOWN: flat, dry, open, off the road. near(): the closest one
     round a point, between `min` and `max` metres of it, that `ok` has nothing against. */
  const _lq = [];
  CBZ.airLandable = function (x, z) {
    const floor = function (a, b) { return CBZ.floorAt ? +CBZ.floorAt(a, b, 80) || 0 : 0; }, y = floor(x, z); let lo = y, hi = y;
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, px = x + Math.sin(a) * 9, pz = z + Math.cos(a) * 9, h = floor(px, pz);
      lo = Math.min(lo, h); hi = Math.max(hi, h); if (hi - lo > 2.2 || (CBZ.cityWaterAt && CBZ.cityWaterAt(px, pz))) return false;
    }
    if (CBZ.roadSegmentAt && CBZ.roadSegmentAt(x, z, 10)) return false;
    if (CBZ.queryCollidersNear) { _lq.length = 0; const a = CBZ.queryCollidersNear(x, z, 11, _lq) || _lq; for (let i = 0; i < a.length; i++) {
      // (it answers by the cells of its grid: how far off each really is, is asked here)
      const c = a[i], dx = Math.max(c.minX - x, 0, x - c.maxX), dz = Math.max(c.minZ - z, 0, z - c.maxZ);
      if ((c.y1 == null || c.y1 > y + 0.5) && dx * dx + dz * dz < 121) return false;
    } }
    return !(CBZ.airspace && CBZ.airspace.roofNear && CBZ.airspace.roofNear(x, z, 12) > hi + 4);
  };
  CBZ.airLandNear = function (x, z, min, max, ok) {
    for (let r = min; r <= max; r += 6) for (let k = 0, n = Math.max(12, Math.round(r / 2)); k < n; k++) {
      const a = k / n * Math.PI * 2, q = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r };
      let good = false; try { good = CBZ.airLandable(q.x, q.z); } catch (e) { good = false; }
      if (good && (!ok || ok(q))) return q;
    }
    return null;
  };
  CBZ.airParkedCraft = function () { return worldParked; };
  CBZ.airCraftDamage = function (craft, dmg, fromX, fromZ) { damageCraft(craft, dmg, fromX, fromZ); };
  // a craft torn apart by the world: flown, it is the full crash; parked, it
  // becomes a burnt, unboardable wreck where it stands
  CBZ.airWreck = function (craft) {
    if (!craft || craft.destroyed) return false;
    if (_aircraftFlying() === craft) { crashCraft(craft); return true; }
    craft.destroyed = true; craft.hp = 0; craft.rotorRate = 0;
    if (!CBZ.airBreak || !CBZ.airBreak.crash(craft.group, { x: craft.pos.x, y: craft.pos.y, z: craft.pos.z, vx: 0, vy: 0, vz: 0, kind: "parked", yaw: craft.modelYawOffset })) charAircraftWreck(craft.group);
    return true;
  };
  // the parked bird's collider leaves with the pilot and comes back where
  // it is set down (the exit settles it flat first)
  CBZ.onUpdate(12.6, function () {
    for (let i = 0; i < worldParked.length; i++) {
      const c = worldParked[i];
      const flown = _aircraftFlying() === c;
      if (flown || c.destroyed) { if (c._parked) { unparkCollider(c); c._parked = false; } continue; }
      if (!c._parked && c.onGround) { parkCollider(c); c._parked = true; }
    }
  });

  // ============================================================
  //  ENTER / EXIT (the vehicles.js board pattern)
  // ============================================================
  function _aircraftFlying() {
    const P = CBZ.player;
    return P && P._aircraft ? P._aircraft : null;
  }
  function craftLabel(c) { return (c && c.displayName) || (c && c.kind === "jet" ? "F-35" : "Heli"); }

  // CBZ.heliAudit() census provider (city/aircraft.js owns the audit; every
  // rotorcraft owner pushes ONE of these). The player's own bird counts as
  // CREWED — the player IS the crew — so the audit's `uncrewed` figure stays a
  // count of helicopters flying themselves rather than being poisoned by the
  // one rotorcraft that is definitionally occupied. The player's envelope is
  // deliberately NOT taken from heliSpec: that table describes AI air support,
  // and HELI_TOP here is the owner's own hand-tuned feel.
  CBZ.heliFleet = CBZ.heliFleet || [];
  CBZ.heliFleet.push(function () {
    const c = _aircraftFlying();
    if (!c || c.kind !== "heli" || !c.pos || !c.group || !c.group.parent) return null;
    const gy = CBZ.floorAt ? (+CBZ.floorAt(c.pos.x, c.pos.z) || 0) : 0;
    return [{
      role: "player", x: c.pos.x, y: c.pos.y, z: c.pos.z, agl: c.pos.y - gy,
      speed: Math.abs(c.speed || 0), orbitR: 0, crew: 1, roofTop: 0, downed: !!c.dead,
    }];
  });

  // ============================================================
  //  THE PILOT YOU CAN SEE  —  AIR_PILOT_VISIBLE
  //
  //  OWNER, on the chase camera: "looks good but you arent in the cockpit."
  //  He is right twice over. The two purpose-built airframes carried a PILOT
  //  SILHOUETTE that was a torso box, a head box and a stick — the pilot of a
  //  1998 game — and every other flyable machine in the world (the base jets,
  //  the bomber, a hijacked airliner, a stolen light single) carried nothing
  //  at all, so taking off in one left an empty canopy sliding across the sky.
  //
  //  NO NEW BODY SYSTEM IS WRITTEN HERE. The rig is `CBZ.makeCharacter` — the
  //  same rig as every pedestrian, cop and passenger in the game (the Rome
  //  test: the asset is the person, the flight suit is a costume) — and the
  //  pose is `CBZ.animChar` with `ch.sitting` and a declared `seatRef`, which
  //  is the shared chair solve that puts feet on the deck instead of on the
  //  cushion. The seat KIND is "helm", so the body gets character.js's
  //  existing DRIVE posture: hands out to the controls, shins reaching for the
  //  pedals, head up. That posture already existed and had exactly one
  //  consumer; a pilot is what it was describing all along.
  //
  //  WHERE THE BODY SITS IS NOT AUTHORED EITHER. `CBZ.cockpitSpec(craft)`
  //  already solves an eye point, a floor and a cushion for ANY airframe
  //  (city/cockpit.js derives them from the model), so the seat comes out of
  //  the cockpit generator and a new aeroplane costs zero lines — the same
  //  bargain the cockpit itself makes.
  //
  //  IT IS COSMETIC, AND THAT IS DELIBERATE. A body that represents the
  //  PLAYER must not be a shootable NPC sitting in the player's own seat.
  //  Crewed NPC aircraft keep going through `CBZ.npcLife.attach` (the real
  //  roster bodies, with consequences — city/aircraft.js); this is the mirror
  //  in the glass, and it wears the player's own outfit through
  //  `CBZ.cityRecolorRig` so the man in the canopy is recognisably you.
  //
  //  OFF → the old box silhouette (still built, still toggled) and nothing
  //  else. Degrade-safe at every step: no makeCharacter, no recolor, no
  //  animChar, no cockpitSpec — each one falls back rather than throwing.
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.AIR_PILOT_VISIBLE == null) CBZ.CONFIG.AIR_PILOT_VISIBLE = true;
  function pilotOn() { return !CBZ.CONFIG || CBZ.CONFIG.AIR_PILOT_VISIBLE !== false; }
  const pilotRigs = [];                 // every live cosmetic pilot, ticked below
  let flew = 0;                         // (which of them: who he is)

  // WHERE A BODY SITS IN THIS AIRFRAME, in the canonical cockpit frame
  // (+Z nose). Everything is read off the cockpit spec; the fallbacks are the
  // costume defaults, so a craft the generator cannot measure still seats a
  // pilot roughly right rather than at the origin.
  function pilotSeat(craft) {
    let spec = null;
    try { spec = CBZ.cockpitSpec ? CBZ.cockpitSpec(craft) : null; } catch (e) { spec = null; }
    if (!spec || !spec.eye) return null;
    const sc = +spec.scale > 0 ? +spec.scale : 1;
    const eye = spec.eye;
    // floorDrop and backDrop are eye-relative by construction, so the floor
    // plane and the cushion above it come straight out of the costume.
    const floorDrop = (spec.tub && +spec.tub.floorDrop > 0) ? +spec.tub.floorDrop : 1.10 * sc;
    const backDrop = (spec.seat && +spec.seat.backDrop > 0) ? +spec.seat.backDrop : 0.60 * sc;
    const yoke = !!(spec.stick && spec.stick.type === "yoke");
    // AN AIRFRAME WITH A CABIN has a real floor and a real seat there, and that is where he sits: hung from the eye point his boots
    // stood eleven centimetres under the floor of every helicopter (and out of the nose of it, in the grass).
    const grp = craft && craft.group, A = CBZ.airframes, rig = grp && A && A.rig ? A.rig(grp) : null, cab = rig && rig.meta && rig.meta.cabin, at = cab && cab.pilots && cab.pilots[0];
    if (at) {
      const s = (grp.scale && grp.scale.x) || 1;
      return { x: at.x * s, y: cab.floorY * s, z: (at.z + 0.03) * s, eyeY: eye.y, cushion: (cab.pilotCushion || 0.5) * s, cls: spec.id, yoke: yoke, deck: true };
    }
    return {
      x: eye.x, y: eye.y - floorDrop, z: eye.z + 0.04,
      eyeY: eye.y,
      cushion: Math.max(0.18, floorDrop - backDrop),
      cls: spec.id,
      // POSTURE FOLLOWS THE CONTROLS. character.js's "drive" posture reaches
      // the hands OUT to a rim — correct for a yoke, and on a fighter it puts
      // the pilot's forearm through the nose skin (measured, third plate).
      // A stick aircraft is flown with the hands down, which is the ordinary
      // upright chair pose. The spec already knows which this airframe is.
      yoke: yoke,
    };
  }
  CBZ.airPilotSeat = pilotSeat;

  // ONE node per airframe that converts the canonical cockpit frame into the
  // model's own: undoes the model yaw offset (exactly as city/cockpit.js's
  // anchor does) and cancels the group's authored scale, so seats are written
  // in real metres whatever the model was drawn at. Same shape as
  // city/aircraft.js's crewNode, for the same reason.
  function pilotNode(craft) {
    const grp = craft && craft.group;
    if (!grp) return null;
    const ud = grp.userData || (grp.userData = {});
    if (ud._airSeatNode && ud._airSeatNode.parent === grp) return ud._airSeatNode;
    const n = new THREE.Group();
    n.name = "aircrew";
    n.rotation.y = -(craft.modelYawOffset || 0);
    const s = (grp.scale && grp.scale.x) || 1;
    n.scale.setScalar(s > 0.001 ? 1 / s : 1);
    n.userData.dynamic = true;            // never batch/freeze a node carrying rigs
    n.userData.pilot = true;              // cockpitSightAudit skips crew, like the silhouette
    grp.add(n);
    ud._airSeatNode = n;
    return n;
  }
  CBZ.airPilotNode = pilotNode;

  // A FLIGHT SUIT IS A COSTUME (Rome test). Colours only — the rig underneath
  // is the game's one human, and who he is entities/heritage.js says, each
  // aeroplane its own (four skins were typed in here). The headgear is entities/headwear.js's (capKind):
  // a jet or bomber crew's closed shell with a dark visor (the full-face
  // "moto" lid, stripes toned down, is the closest cut in the library — no
  // flight helmet with an oxygen mask exists yet), the helicopter crew's aircrew helmet
  // (the ballistic shell), an airline captain's peaked cap. A light-aircraft
  // pilot flies bareheaded (the old `cap: 0` meant exactly that).
  const SUIT = {
    fighter:  { legs: 0x3c4436, torso: 0x46503c, collar: 0x323a2c, arms: 0x46503c, shoes: 0x22242a, cap: 0x1b2028, capKind: "moto", capAccent: 0x2a3038 },
    heli:     { legs: 0x33383f, torso: 0x3c434c, collar: 0x2a2f36, arms: 0x3c434c, shoes: 0x22242a, cap: 0x1b2028, capKind: "ballistic" },
    airliner: { legs: 0x1b2130, torso: 0xe9edf2, collar: 0x1b2130, arms: 0xe9edf2, shoes: 0x14161a, cap: 0x151c2e, capKind: "peaked:captain" },
    bomber:   { legs: 0x2c3128, torso: 0x343a2e, collar: 0x22261e, arms: 0x343a2e, shoes: 0x22242a, cap: 0x1b2028, capKind: "moto", capAccent: 0x2a3038 },
    prop:     { legs: 0x3a4152, torso: 0xd8d3c4, collar: 0x3a4152, arms: 0xd8d3c4, shoes: 0x2b2b2b },
  };

  // SETTLE THE POSE NOW, NOT OVER THE NEXT THIRD OF A SECOND. character.js's
  // chair solve is written in damp(current, target, rate, dt) — it CONVERGES
  // rather than snapping, which is right for a body that sits down in front of
  // you and wrong for one that must already be sitting the first time it is
  // drawn. One step with a large dt drives every damp onto its target
  // (exp(-12) ≈ 6e-6), so the body is seated on frame one whether that frame
  // is a boarding, a chase camera or a standalone studio render of the model.
  function settlePose(ch) {
    if (!CBZ.animChar) return false;
    try { CBZ.animChar(ch, 0, 1.0); } catch (e) { return false; }
    return true;
  }
  // How far above its own root plane does this rig's EYE sit, in the pose it
  // is currently in? Measured off the rig, never assumed: the crown of the
  // head is the top of its bounding box (the drive posture puts the hands out
  // in front at chest height, never above the head), and a human's eyes sit
  // just under a head-radius below the crown.
  const _pb = new THREE.Box3();
  function rigEyeHeight(ch) {
    if (!ch || !ch.group) return null;
    const g = ch.group;
    const keptY = g.position.y;
    g.position.y = 0;                       // measure from the root plane
    g.updateMatrixWorld(true);
    let out = null;
    try {
      _pb.setFromObject(g);
      if (Number.isFinite(_pb.max.y) && _pb.max.y > 0.2) {
        const hs = (g.userData && +g.userData.humanScale > 0) ? +g.userData.humanScale : 0.7;
        out = _pb.max.y - 0.19 * hs;        // crown → eye
      }
    } catch (e) { out = null; }
    g.position.y = keptY;
    g.updateMatrixWorld(true);
    return out;
  }

  // HOW DEEP IS THE AIRFRAME UNDER THIS SEAT?
  //
  // The cockpit spec's floor is a VIRTUAL tub — where the costume says a floor
  // belongs, which is the right answer for the first-person view and the wrong
  // one for a body somebody can see from outside. On a fighter the two
  // disagree by ~0.2 m and the difference is a shin hanging out through the
  // belly (measured, on the second plate of this feature).
  //
  // So the airframe is asked directly, and asked at the VERTEX level: a
  // sculpted fuselage's bounding box is its widest mid-section, which on a
  // taperBox nose is a fifth of a metre deeper than the skin actually is at
  // the cockpit station. Runs once per airframe, at build.
  const _fv = new THREE.Vector3(), _fm = new THREE.Matrix4(), _fi = new THREE.Matrix4();
  function bellyUnderSeat(craft, node, seat) {
    const grp = craft && craft.group;
    if (!grp || !node) return null;
    grp.updateWorldMatrix(true, true);
    node.updateWorldMatrix(true, false);
    _fi.copy(node.matrixWorld).invert();
    const z0 = seat.z - 0.10, z1 = seat.z + 0.55;      // hips to toes
    const xr = 0.34;                                   // the width of a seated man
    let lo = null;
    grp.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes) return;
      const ud = o.userData || {};
      if (ud.pilot || ud.cockpit || ud.gear) return;
      const pos = o.geometry.attributes.position;
      if (!pos || pos.count > 4000) return;            // a pathological mesh is not worth it
      _fm.copy(_fi).multiply(o.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        _fv.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(_fm);
        if (_fv.z < z0 || _fv.z > z1) continue;
        if (_fv.x < seat.x - xr || _fv.x > seat.x + xr) continue;
        if (_fv.y > seat.eyeY) continue;               // above the eye is not a floor
        if (lo == null || _fv.y < lo) lo = _fv.y;
      }
    });
    return lo;
  }

  // Build (once) the cosmetic body for a craft and park it in the seat. The
  // craft keeps it on `userData.pilot`, which is the handle the whole engine
  // already knows: enterAircraft shows it, exitAircraft hides it,
  // cockpit_view.js hides it while you are inside the head, cockpit.js reads
  // it for the eye point and cockpitSightAudit skips it. Nothing downstream
  // learns a new name.
  function buildPilotRig(craft, opts) {
    opts = opts || {};
    if (!pilotOn() || !craft || !craft.group || !CBZ.makeCharacter) return null;
    const seat = pilotSeat(craft);
    if (!seat) return null;
    const node = pilotNode(craft);
    if (!node) return null;
    let ch = null;
    // you sit there as yourself: your clothes used to go on a stranger's body
    const me = opts.player && CBZ.playerChar && CBZ.playerChar.look;
    const who = me ? Object.assign({}, me, { cap: null, capKind: null, badge: null }) : CBZ.somebody ? CBZ.somebody("pilot|" + seat.cls + "|" + (CBZ.WORLD_SEED | 0) + "|" + flew++, { fem: 9, age: seat.cls === "fighter" ? [26, 42] : [27, 60], duty: true }) : { skin: 0xba8b6f, hair: 0x2a2018 };
    try { ch = CBZ.makeCharacter(Object.assign({}, who, SUIT[seat.cls] || SUIT.fighter)); } catch (e) { ch = null; }
    if (!ch || !ch.group) return null;
    ch.sitting = true;
    // the shared chair solve: sink the model until the hips are ON the cushion
    // and the soles are ON the deck. "helm" selects the DRIVE posture.
    ch.seatRef = { cushion: seat.cushion, floorBelow: 0, kind: seat.yoke ? "helm" : "cockpit" };
    ch.group.position.set(seat.x, seat.y, seat.z);
    ch.group.rotation.y = 0;              // canonical +Z is the nose
    settlePose(ch);
    // PUT HIS EYES WHERE THE COCKPIT SAYS THE EYES ARE. Deriving the seat from
    // the cockpit FLOOR and trusting the chair solve to land the head at the
    // design eye assumes the rig's proportions — and it does not: the first
    // plate of this feature had the pilot's head and shoulders standing
    // proud of his own canopy. The rig knows its own height, so measure it
    // (once, after the pose has settled) and drop it until the eyes are on the
    // eye point. Self-correcting for a child rig, a big build, or any future
    // change to HUMAN_SCALE.
    let eyeAbove = rigEyeHeight(ch);
    if (seat.deck) {
      // his soles on the deck; a tall one is made to fit under the roof, never pushed through the floor
      const fit = eyeAbove > 0.2 && Number.isFinite(seat.eyeY) ? Math.max(0.85, Math.min(1, (seat.eyeY - seat.y + 0.06) / eyeAbove)) : 1;
      if (fit < 0.999) { ch.group.scale.setScalar(fit); ch.seatRef.cushion = seat.cushion / fit; settlePose(ch); }
    } else if (eyeAbove != null && Number.isFinite(seat.eyeY)) {
      // ...AND HE HAS TO FIT INSIDE THE AEROPLANE. If the seated body is
      // taller than the space between the design eye and the skin under the
      // seat, shrink him until he is not. This game's people are deliberately
      // large (a 2.05 m eye height) and a real fighter's cockpit is shallow,
      // so a few per cent is normal and invisible through tinted glass —
      // a boot sticking out of the keel is not. Floor of 0.62 so a
      // pathological measurement can never produce a doll.
      const belly = bellyUnderSeat(craft, node, seat);
      if (belly != null && eyeAbove > 0.2) {
        const room = seat.eyeY - belly - 0.05;
        const fit = Math.max(0.62, Math.min(1, room / eyeAbove));
        if (fit < 0.999) {
          ch.group.scale.setScalar(fit);
          eyeAbove *= fit;
        }
      }
      ch.group.position.y = seat.eyeY - eyeAbove;
    }
    ch.group.visible = false;             // shown when somebody takes the controls
    ch.group.userData.pilot = true;
    ch.group.userData.dynamic = true;
    // cockpit.js must never derive the eye point from the body it seated
    // (see eyeFromPilot) — this tag is that refusal.
    ch.group.userData.charRig = true;
    node.add(ch.group);
    const rig = { ch: ch, craft: craft, group: ch.group, me: me ? faceOfMine() : null };
    pilotRigs.push(rig);
    craft.group.userData.pilotRig = rig;
    return rig;
  }

  // which face, build and hair the player has now: his body in the seat is made again when he has changed them
  function faceOfMine() {
    const ch = CBZ.playerChar, L = ch && ch.look; if (!L) return null;
    return [L.build, L.skin, L.hair, L.hairStyle, L.beard, L.eye, L.heritage, L.face, L.physique, L.stature, ch.faceRest ? ch.faceRest.id : ""].join("|");
  }

  // THE PLAYER'S OWN CLOTHES. cityRecolorRig is the same paint path the
  // wardrobe, the portrait and the live player body all run through, so the
  // man in the canopy is wearing what you are wearing. Deferred to boarding
  // rather than done at build: the airframe is built long before anyone gets
  // in it, and the player changes clothes.
  function dressAsPlayer(rig) {
    if (!rig || rig.playerDressed || !CBZ.cityRecolorRig) return false;
    const w = (CBZ.cityOutfitGetEffective && CBZ.cityOutfitGetEffective()) ||
              (CBZ.cityOutfitGet && CBZ.cityOutfitGet()) || null;
    if (!w || !w.colors) return false;
    try { CBZ.cityRecolorRig(rig.ch, w.colors, w); } catch (e) { return false; }
    rig.playerDressed = true;
    return true;
  }

  // The ONE call every boarding path makes. Idempotent, and it never replaces
  // a body that is already there: an airframe that shipped its own crew (the
  // airliner's captain, a gunship's roster pilot) keeps it.
  function ensurePilot(craft, opts) {
    opts = opts || {};
    if (!pilotOn() || !craft || !craft.group) return null;
    const ud = craft.group.userData || {};
    // the airframe brought its own pilot (the F-35's suit and HMDS helmet):
    // he is the one in the seat; the flight shows and hides him
    if (ud.pilot && ud.pilot.userData && ud.pilot.userData.crewFigure) return null;
    if (ud.pilotRig) {
      if (!opts.player) return ud.pilotRig;
      // the body was built with the airframe, and it is somebody else's: he
      // gets out, and you sit there with your own face and in your clothes
      const was = ud.pilotRig;
      if (was.me === faceOfMine() || !faceOfMine()) { dressAsPlayer(was); return was; }
      const seen = was.group.visible, i = pilotRigs.indexOf(was);
      if (i >= 0) pilotRigs.splice(i, 1);
      if (was.group.parent) was.group.parent.remove(was.group);
      if (ud.pilot === was.group) ud.pilot = null;
      ud.pilotRig = null;
      const mine = buildPilotRig(craft, opts);
      if (mine) { ud.pilot = mine.group; mine.group.visible = seen; dressAsPlayer(mine); }
      return mine;
    }
    const rig = buildPilotRig(craft, opts);
    if (!rig) return null;
    if (opts.player) dressAsPlayer(rig);
    // Replace the old box silhouette rather than stacking a real body on top
    // of it — two pilots in one seat is worse than none.
    if (ud.pilot && ud.pilot !== rig.group) {
      ud.pilotBox = ud.pilot;
      ud.pilotBox.visible = false;
    }
    ud.pilot = rig.group;
    return rig;
  }
  CBZ.airEnsurePilot = ensurePilot;

  // Seat a body in a bare GROUP (a builder's output, before any craft record
  // exists). The purpose-built airframes call this at the end of their build
  // for exactly the reason they build a seat and a headrest there: an
  // aeroplane comes with a pilot's place in it, and boarding is what makes him
  // VISIBLE, not what makes him exist. It is also what lets a standalone
  // studio shot of the model show a crew.
  function seatCosmeticPilot(grp, airClass, name) {
    if (!pilotOn() || !grp) return null;
    try { return ensurePilot({ group: grp, airClass: airClass, displayName: name || "", modelYawOffset: 0 }); }
    catch (e) { return null; }
  }
  CBZ.airSeatCosmeticPilot = seatCosmeticPilot;

  // SEAT A REAL NPC IN THE SAME PLACE. city/aircraft.js scrambles roster
  // soldiers into base fighters and bombers; those are npclife bodies with
  // consequences (shootable through the glass, kill the pilot and the aircraft
  // falls), so they go in through CBZ.npcLife.attach and NOT through the
  // cosmetic path above. What they must NOT have is a second opinion about
  // where a seat is — a head through the canopy is the same defect whoever is
  // wearing it. So the anchor is solved HERE, by the same code, including the
  // eye correction: attach with the rig's own seated eye on the design eye
  // point rather than with its boots on a virtual floor.
  //   craftLike — { group, airClass, displayName, modelYawOffset }
  //   actor     — a cityPeds actor with .char and .group
  CBZ.airSeatActor = function (craftLike, actor) {
    if (!pilotOn() || !craftLike || !actor || !actor.group) return false;
    if (!CBZ.npcLife || !CBZ.npcLife.attach) return false;
    const seat = pilotSeat(craftLike);
    const node = seat ? pilotNode(craftLike) : null;
    if (!seat || !node) return false;
    const ch = actor.char;
    let y = seat.y;
    if (ch) {
      // pose it the way the anchor is about to, then ask how tall it is
      ch.sitting = true;
      ch.seatRef = { cushion: seat.cushion, floorBelow: 0, kind: seat.yoke ? "helm" : "cockpit" };
      settlePose(ch);
      const eyeAbove = rigEyeHeight(ch);
      if (!seat.deck && eyeAbove != null && Number.isFinite(seat.eyeY)) y = seat.eyeY - eyeAbove;
    }
    actor.group.visible = true;
    actor._seatHold = true;                 // syncAttached defends the facing
    let ok = false;
    try {
      ok = CBZ.npcLife.attach(actor, node, {
        x: seat.x, y: y, z: seat.z, yaw: 0, pose: "sit", state: "sit",
        cushionH: seat.cushion, floorBelow: 0,
      });
    } catch (e) { ok = false; }
    // attach rebuilds seatRef from the anchor and has no `kind` channel, so
    // the posture is re-declared here rather than by widening its API.
    if (ok && actor.char && actor.char.seatRef) actor.char.seatRef.kind = seat.yoke ? "helm" : "cockpit";
    if (ok) actor.inCar = false;
    return ok;
  };

  // Tick: one shared rig animation per VISIBLE cosmetic pilot. A parked
  // aeroplane's pilot is hidden and costs nothing; the damped chair solve
  // needs frames to settle, so it runs while you can see him and not
  // otherwise.
  CBZ.onUpdate(12.5, function (dt) {
    if (!pilotRigs.length || !CBZ.animChar) return;
    const camP = CBZ.camera && CBZ.camera.position;
    const playerCraft = CBZ.player && CBZ.player._aircraft;
    for (let i = pilotRigs.length - 1; i >= 0; i--) {
      const r = pilotRigs[i];
      const grp = r.craft && r.craft.group;
      // A craft that left the scene (disposed, or an external airframe handed
      // back to the airport) drops its rig AND its handle, so a later boarding
      // builds a fresh body instead of animating one nothing can see.
      // `wasParented` is the difference between "orphaned" and "not spawned
      // yet": a builder seats its pilot BEFORE the group is added to the world.
      if (grp && grp.parent) r.wasParented = true;
      if (!grp || (r.wasParented && !grp.parent) || r.craft.destroyed) {
        pilotRigs.splice(i, 1);
        if (grp && grp.userData && grp.userData.pilotRig === r) {
          grp.userData.pilotRig = null;
          if (grp.userData.pilot === r.group) grp.userData.pilot = grp.userData.pilotBox || null;
        }
        if (r.group.parent) r.group.parent.remove(r.group);
        continue;
      }
      // Distance-cull cockpit pilots on non-player airframes (>160 m 3D):
      // a 1.7 m pilot inside an airliner 3.8 km away is <0.1 px yet costs ~30 calls.
      if (camP && r.craft !== playerCraft && grp.visible !== false) {
        const gp = r.craft.pos || grp.position;
        if (gp) {
          const dx = gp.x - camP.x, dy = gp.y - camP.y, dz = gp.z - camP.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 160 * 160) {
            if (r.group.visible) { r.group.visible = false; r._distHid = true; }
            continue;
          } else if (r._distHid && d2 < 145 * 145) {
            r._distHid = false;
            r.group.visible = true;
          }
        }
      } else if (r._distHid) {
        r._distHid = false;
        r.group.visible = true;
      }
      // hidden pilot, or an airframe the ring cull has switched off — either
      // way nobody can see this body and the chair solve can wait
      if (!r.group.visible || grp.visible === false) continue;
      try { CBZ.animChar(r.ch, 0, dt); } catch (e) {}
    }
  });

  function enterAircraft(craft) {
    if (!craft || !craft.group) return false;
    const P = CBZ.player; if (!P) return false;
    if (P._vehicle && CBZ.cityExitVehicle) CBZ.cityExitVehicle();   // can't fly from a car
    P.driving = true;                       // physics.js yields the transform
    P._aircraft = craft;
    // (you got out a moment ago and the rotor has not stopped: it goes on from there)
    for (const s of spinDown) if (s.craft.group === craft.group && s.craft !== craft) craft.rotorRate = s.rate;
    enginesOf(craft).fresh = true;
    // The first flight tick and the first network snapshot both need the
    // bomber's actual handling and loadout, even before the HUD updates.
    if (CBZ.strategicEquipB2) CBZ.strategicEquipB2(craft);
    // A REAL BODY IN THE SEAT. Every route to the controls comes through here,
    // so every flyable airframe — the two purpose-built ones, a commandeered
    // base jet, the bomber, a hijacked airliner — gets a pilot the moment it
    // is occupied, wearing what the player is wearing.
    // (you are in the back of it: the one who flies it is the one in the seat)
    const pax = !!(craft._pax || (craft.sourceRec && craft.sourceRec._crewFlies));
    ensurePilot(craft, pax ? null : { player: true });
    // someone's at the controls now — show the cockpit pilot through the glass
    if (craft.group.userData && craft.group.userData.pilot) craft.group.userData.pilot.visible = true;
    P.vy = 0; P.grounded = false;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    // snap the player marker into the cockpit
    P.pos.set(craft.pos.x, craft.pos.y, craft.pos.z);
    // point the chase-cam down the craft's nose
    if (CBZ.cam) CBZ.cam.yaw = craft.heading + Math.PI;
    // Controls belong in pause/settings, not in a floating toast or a generic
    // house-door sample. Entry is self-evident from the moving hatch/canopy and
    // the live instrument strip.
    return true;
  }

  // ---- HOT-JET CLEANUP: military stand-ins vanish when abandoned; a civilian
  // external group is parked where it landed and returned to the hijack registry.
  // Never dispose an airport-owned model or a kept craft.
  function despawnHotJet(craft) {
    if (!craft || !craft.hot) return false;
    if (craft.externalGroup && craft.sourceRec) {
      const name = craftLabel(craft);
      parkExternalCraft(craft);
      runDown(craft);
      aircraftNote(name + " left where you landed. It remains hot and can be taken again.", 2.6, "Flight Ops");
      return true;
    }
    // null whichever module slot held it so we never dispose a kept craft. A
    // prop-sourced bird lives in `stolenAir`; the base Raptor lives in `jet`.
    // (it stands where you left it until you have gone from it: it was gone as you climbed out)
    if (stolenAir === craft) stolenAir = null; else if (jet === craft) jet = null;
    dropUnseen(craft.group);
    // a commandeered base machine is impounded; only the Raptor talks hangars.
    aircraftNote(craft.fromProp
      ? "The commandeered aircraft was impounded, military hardware doesn't stay yours."
      : "The stolen F-35 was impounded, you never got it to a hangar.", 2.6, "Flight Ops");
    return true;
  }

  /* THE END, SEEN. The view went from behind the machine to five metres off the dead man in one frame, into the middle of
     the fire. It stays where it was, a little further off and not in the ground, and looks at what happens there; then
     it goes to him, as after any death (city/camera.js plays the shot, systems/camera.js the rest). */
  function crashView(x, y, z, heavy) {
    const D = CBZ.cityCam && CBZ.cityCam.death, C = CBZ.camera && CBZ.camera.position; if (!D || !C) return; let dx = C.x - x, dz = C.z - z; const l = Math.hypot(dx, dz) || 1, r = Math.max(heavy ? 58 : 34, Math.min(80, l)); dx /= l; dz /= l; if (l < 0.5) { dx = 1; dz = 0; }
    const px = x + dx * r, pz = z + dz * r, g = Math.max(floorY(x, z), seaYAt(x, z)), py = Math.max(floorY(px, pz) + 6, g + r * 0.3, Math.min(C.y, g + r * 0.8));
    D.ext = { px: px, py: py, pz: pz, lx: x, ly: Math.max(y, g) + 3, lz: z, ox: x, oy: Math.max(y, g) + 6, oz: z, t: 0, dur: 2.6, fov: 54, _bx: C.x, _by: C.y, _bz: C.z }; D.ang0 = Math.atan2(dz, dx);
  }
  CBZ.airEjects = function (c) { return !!c && c.kind === "jet" && !c.civilian && c.airClass === "jet"; };
  // the glass goes, he goes, the seat's own fire under him
  function offSeat(craft) {
    const u = craft.group.userData || {}, p = craft.pos; if (u.pilot) u.pilot.visible = false; if (u.canopy) u.canopy.visible = false;
    if (CBZ.cityCrashSmoke) { try { CBZ.cityCrashSmoke(p.x, p.y + 1.5, p.z, { count: 3, scale: 0.8, shade: 0.7, flame: true }); } catch (e) {} }
    if (CBZ.sfx) { try { CBZ.sfx("explosion", { volume: 0.45, pitch: 1.7 }); } catch (e) {} } if (CBZ.shake) { try { CBZ.shake(0.6); } catch (e) {} }
  }
  // a rotor or a propeller on a parked machine that has just been left turns itself out
  function runDown(craft) {
    const E = craft.group.userData.airEngines, plane = craft.kind !== "heli" && E && E.list[0].n > .05 && CBZ.airframes && CBZ.airframes.rig(craft.group);
    if (!craft.externalGroup || !(plane || craft.kind === "heli" && craft.rotorRate > .3)) return;
    spinDown.push({ craft: craft, rate: craft.rotorRate || 0 });
  }
  function exitAircraft() {
    const P = CBZ.player; if (!P) return;
    const craft = P._aircraft;
    if (craft && craft.slide) { if (P.dead) { P.driving = false; P._aircraft = null; } else if (craft.speed < 3) leaveSlide(craft); return; }
    /* OUT OF HER IN THE AIR. A fighter has a seat with a rocket under it: at any height, whatever she is doing. Out of
       anything else he jumps, if there is height for it; too low, in a machine that falls, he stays where he is: the
       parking below would stand her flat on the ground. */
    if (craft && !craft.onGround && !P.dead && CBZ.cityBailOut) {
      const seat = CBZ.airEjects(craft), up = craft.pos.y - floorY(craft.pos.x, craft.pos.z);
      if (seat && CBZ.cityBailOut(craft, true)) { offSeat(craft); P.driving = false; P._aircraft = null; return; }
      if ((craft.lost || craft.hp <= 0) && up > 2.5 && up < 11) return;
    }
    // BAILOUT SEAM (city/bailout.js). Everything below this line assumes you
    // are stepping out of a PARKED aircraft: it zeroes the craft's attitude and
    // velocity, forces onGround, drops the gear and sets you on the floor
    // beside it. Run at 500m that is a magic trick — the abandoned plane
    // silently teleports flat and lands itself. When you leave an aircraft that
    // is actually flying, bailout.js takes ownership of BOTH halves instead:
    // the falling body and the pilotless machine. It returns true when it has
    // done so, and this function must then do nothing at all.
    // THE SEAT EMPTIES ON EVERY EXIT, INCLUDING THIS ONE. The bailout branch
    // returns before the hide below, so a pilotless machine used to fall out
    // of the sky with its pilot still sitting in it — invisible enough as a
    // torso box, unmissable now that it is a body.
    if (craft && craft.group && craft.group.userData && craft.group.userData.pilot) {
      craft.group.userData.pilot.visible = !!craft._pax;
      // a unit airframe re-poses its crew off that (the Black Hawk's door
      // gunners leave their guns with the pilots)
      if (craft.group.userData.unitDrive && CBZ.milAirDrive) {
        _milExit.afterburner = 0;
        _milExit.vector = craft.vector;
        _milExit.agl = Math.max(0, craft.pos.y - floorY(craft.pos.x, craft.pos.z) - (craft.groundOffset || 0));
        try { CBZ.milAirDrive(craft.group, _milExit, 1 / 60); } catch (e) {}
      }
    }
    if (craft && CBZ.cityBailOut && CBZ.cityBailOut(craft)) { P.driving = false; P._aircraft = null; return; }
    P.driving = false; P._aircraft = null;
    if (craft && craft.group && craft.group.userData && craft.group.userData.pilot) craft.group.userData.pilot.visible = !!craft._pax;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = true;
    // ejecting from a still-HOT stolen craft: if parked inside ANY owned hangar,
    // keep & store it permanently (GTA rule) instead of impounding it!
    const parkedInHangar = craft && settled(craft) && hangarKeepHit(craft);
    if (parkedInHangar && craft.hot) {
      craft.hot = false;
      if (craft.sourceRec) { craft.sourceRec.hot = false; craft.sourceRec.owned = true; craft.sourceRec.reboard = true; }
      if (craft.sourceRec && craft.sourceRec.unitId === "f35") { g.cityOwnsJet = true; _lastJetFlag = true; }
      if (CBZ.cityClearWanted) CBZ.cityClearWanted();
      else if (CBZ.city && CBZ.city.clearWanted) CBZ.city.clearWanted();
      if (CBZ.cityStorage && CBZ.cityStorage.captureCraft) {
        try { CBZ.cityStorage.captureCraft(craft); } catch (e) {}
      }
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    }
    if (craft && craft.hot) {
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = !P.dead;
      let px = craft.pos.x, pz = craft.pos.z;
      if (craft.externalGroup && craft.sourceRec) {
        // Leave the pilot beside the persistent airframe, not inside the solid
        // collider we restore when the commercial aircraft is parked.
        const r = Math.min(craft.sourceRec.footW || 6, craft.sourceRec.footL || 6) * 0.5 + 1.5;
        px += Math.cos(craft.heading) * r;
        pz -= Math.sin(craft.heading) * r;
      }
      const gy = floorY(px, pz);
      const sy = CBZ.surfaceTopAt ? CBZ.surfaceTopAt(px, pz, craft.pos.y - restOf(craft) + 0.2, 0) : gy;
      P.pos.set(px, Math.max(gy, sy ?? gy), pz);
      P.vy = 0; P.grounded = true;
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
      despawnHotJet(craft);
      return;
    }
    if (craft) {
      // settle the craft flat where it is, then drop the player onto the surface
      // beside it, never through the ground
      setCraftRotation(craft, 0, craft.heading, 0);
      craft.pitch = craft.roll = 0; craft.vx = craft.vy = craft.vz = 0; craft._windAppliedX = craft._windAppliedY = craft._windAppliedZ = 0; craft.speed = craft.kind === "jet" ? JET_MIN : 0;
      if (craft.kind === "jet") craft.throttle = JET_MIN;
      craft.airspeed = 0; craft.thr = null; craft.sag = 0; craft.onGround = true;
      const udX = craft.group && craft.group.userData;
      if (udX && udX.gear) udX.gear.visible = true;         // parked = gear down
      powerJetPlumes(udX, 0, 0);                            // engines back to cold
      // If this craft came from a boardable world/stored record, keep it right
      // where you parked it so you can re-board and fly it again (and if parked
      // inside an owned hangar, persist it in storage.js!).
      if (craft.sourceRec) {
        const sr = craft.sourceRec;
        // your own bird stands where you set it down, solid again, on the
        // roof it landed on (parkExternalCraft reads craft._roof)
        if (craft.externalGroup) parkExternalCraft(craft);
        runDown(craft);
        sr.taken = false;
        sr.reboard = true;
        sr.heading = craft.heading + (craft.externalGroup ? (craft.modelYawOffset || 0) : 0);
        if (sr.pos && sr.pos !== craft.group.position) sr.pos.copy(craft.group.position);
      }
      if (parkedInHangar && CBZ.cityStorage && CBZ.cityStorage.captureCraft) {
        try { CBZ.cityStorage.captureCraft(craft); } catch (e) {}
      }
      const ox = Math.sin(craft.heading) * 2.2, oz = Math.cos(craft.heading) * 2.2;
      const ex = craft.pos.x + ox, ez = craft.pos.z + oz;
      // ON what the skids stand on: the roof / deck / ground at the door
      // (it was max(terrain, belly height) — 1.2 m of air over a rooftop)
      const gy = floorY(ex, ez);
      const sy = CBZ.surfaceTopAt ? CBZ.surfaceTopAt(ex, ez, craft.pos.y - restOf(craft) + 0.2, 0) : gy;
      P.pos.set(ex, Math.max(gy, sy), ez);
      P.vy = 0; P.grounded = true;
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    }
  }
  // PUBLIC EXIT — same call, same end state; when the craft is settled on the
  // ground the door/canopy visibly opens FIRST (you see out through the
  // opening), the normal exit places you beside it, and the door closes once
  // you clear it (aircraft_doors.js). Crash/death/despawn callers use the
  // internal exitAircraft directly and stay instant.
  function exitAircraftWithDoors() {
    const P = CBZ.player;
    const craft = P && P._aircraft;
    if (craft && craft.slide) { exitAircraft(); return; }
    if (craft && craft._auto && !craft.onGround) return;      // (nobody opens that door in the air)
    if (craft && craft._auto) { const f = craft._auto; craft._auto = null; f.phase = "failed"; if (f.onFail) f.onFail("left"); }
    if (!craft || !CBZ.aircraftDoorArc) { exitAircraft(); return; }
    CBZ.aircraftDoorArc.exitCraft(craft, exitAircraft);
  }
  CBZ.cityPlayerAircraftExit = exitAircraftWithDoors;
  // Published for city/bailout.js, which flies the abandoned airframe after you
  // step out of it. Attitude MUST go through here — it is the one place that
  // undoes each model's yaw offset, and a pilotless plane written directly to
  // group.rotation would spiral sideways relative to its own nose.
  CBZ.citySetCraftRotation = setCraftRotation;
  CBZ.cityCraftFloorY = floorY;
  // TOUCH hooks (touch.js verb pills + touch_vehicle.js buttons): the [F] and
  // left-click handlers below are pointer-lock-gated, which a tablet never
  // satisfies — these call the same private functions those handlers end in.
  // Boarding routes through the same door arc the keyboard path uses.
  CBZ.cityAircraftFireMissile = function () { const c = _aircraftFlying(); if (c) fireMissile(c); };
  CBZ.cityAircraftBoardNearest = function () {
    const P = CBZ.player;
    if (!P || P._aircraft || P.driving || g.state !== "playing") return false;
    if (!(CBZ.vehicleModeOn ? CBZ.vehicleModeOn(g.mode) : g.mode === "city")) return false;
    const c = nearestBoardable(P.pos.x, P.pos.z, 6.5);
    if (!c) return false;
    boardCraft(c);
    return true;
  };

  // nearest owned, on-ground aircraft to the player (on foot)
  function nearestBoardable(x, z, maxd) {
    let best = null, bd = (maxd || 6) * (maxd || 6);
    const list = g.mode === "city" ? [heli, jet] : worldParked;
    list.forEach((c) => {
      if (!c || !c.group || c.destroyed || c._ferry || (c._world && c._world !== g.mode)) return;
      const dx = c.pos.x - x, dz = c.pos.z - z, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = c; }
    });
    return best;
  }

  // ============================================================
  //  BUY THE F-22 (at the hangar)
  // ============================================================
  // Is (x,z) inside an OWNED hangar's keep-zone? Two sources: the penthouse deck
  // hangar (g.cityOwnsHangar) and any hangar bought through storage.js (which
  // exposes CBZ.cityStorageHangarHit — feature-detected). Either one keeps a
  // stolen jet. A roomy radius so a fast jet doesn't skip past it.
  function settled(craft) {
    return craft.onGround && Math.abs(craft.vy) < 0.35 && craft.speed < 6;
  }
  function hangarKeepHit(craft) {
    const x = craft.pos.x, z = craft.pos.z;
    if (g.cityOwnsHangar) {
      const t = tower(); const h = t && t.hangar;
      if (h && (h.y == null || Math.abs(craft.pos.y - restOf(craft) - h.y) < 2)) {
        const hw = (h.w || 10) / 2 + 7, hd = (h.d || 10) / 2 + 7;
        if (Math.abs(x - h.x) <= hw && Math.abs(z - h.z) <= hd) return true;
      }
    }
    if (CBZ.cityStorageHangarHit) { try { if (CBZ.cityStorageHangarHit(x, z)) return true; } catch (e) {} }
    return false;
  }
  // THE F-22 CANNOT BE BOUGHT. It's a trophy you STEAL from the military base
  // (storage.js boards the parked base jet → CBZ.citySpawnStolenJet) and KEEP by
  // landing it in a hangar you own (the keep-gate in onUpdate(12) sets
  // g.cityOwnsJet). This stub stays as the old name so any caller degrades into
  // the steal-it notice instead of a money buy. WHY: a $3M button made the apex
  // jet just another purchase; risking your life to lift it off a 4★ base and
  // sweating it back to your hangar is the felt earn.
  /* A BASE F-35 IS THE TROPHY. Fort Brandt's fighters are the same F-35A
     your hangar keeps, so the one you lift off the flight line and land in a
     hangar you own is yours: it leaves the base's books (its stand stays
     empty) and becomes the owned jet. Bombers, helicopters and freighters are
     still impounded when you leave them. */
  function keepableFromBase(craft) {
    const rec = craft && craft.sourceRec;
    return !!(rec && rec.unitId === "f35" && !g.cityOwnsJet && !(jet && jet !== craft));
  }
  function adoptFromBase(craft) {
    const rec = craft.sourceRec;
    if (rec) { rec.taken = true; rec.kept = true; rec.destroyed = true; }       // off the base's books: never boardable as a base prop again
    craft.fromProp = false; craft.externalGroup = false; craft.sourceRec = null;
    if (stolenAir === craft) stolenAir = null;
    if (craft.group) {
      craft.group.userData.craft = craft;
      const ud = craft.group.userData;
      if (ud.unitVeh) ud.unitVeh.id = "owned:f35";
    }
    jet = craft;
  }
  function jetNotBuyable() {
    if (g.cityOwnsJet) { aircraftNote("The F-35 is already yours, it's in your hangar.", 2.4, "Flight Ops"); return false; }
    aircraftNote("The F-35 can't be bought, steal one from the military base and land it in a hangar you own.", 3.4, "Flight Ops");
    return false;
  }
  CBZ.cityBuyJet = jetNotBuyable;

  // ============================================================
  //  YOUR PARKED AIRCRAFT IS A RIDE (city/interactions.js): F boards the one
  //  you look at, a tap on it opens its verbs (Board). Flying, F out is
  //  systems/seat_exit.js's. The private [F] listener and the floating board
  //  glyph that stood in for it on touch are gone.
  // ============================================================
  function boardCraft(c, pax) {
    const P = CBZ.player; if (c) c._pax = pax === true;
    if (!c || !P || P._aircraft || P.driving) return;
    const doors = CBZ.aircraftDoorArc;
    if (!(doors && !doors.active && doors.boardCraft(c, enterAircraft))) enterAircraft(c);
  }
  let rideWired = false;
  function wireRide() {
    const II = CBZ.interactions;
    if (rideWired || !II || !II.registerSource) return;
    rideWired = true;
    II.registerSource({
      id: "src-owned-aircraft", thumb: "armed", rides: true, near: 5, kind: "owned-aircraft", layers: ["owned-aircraft"], prio: 8, driving: false,
      find: function (px, pz, ctx, push) {
        if (campaignActive()) return;
        [heli, jet].forEach((c) => {
          if (!c || !c.group || c === _aircraftFlying()) return;
          const d = Math.hypot(c.pos.x - px, c.pos.z - pz);
          if (d <= 6.5) push(c, d);
        });
        // (one that was flown here out of another world, and stands: frontier/jail_heli.js)
        for (const c of worldParked) { if (c._world !== "city" || c.destroyed || c._ferry || !c.group || c === _aircraftFlying()) continue; const d = Math.hypot(c.pos.x - px, c.pos.z - pz); if (d <= 6.5) push(c, d); }
      },
    });
    II.register("owned-aircraft", { id: "aircraft-board", slot: "e", ride: true, prio: 6, campaignSafe: true, label: "Board", onSelect: boardCraft });
    II.describe("owned-aircraft", function (c) { return { label: c === jet ? "Jet" : "Helicopter" }; });
  }

  // ============================================================
  //  FIRE MISSILES (left-click while flying)
  // ============================================================
  const _railPt = new THREE.Vector3();
  function fireMissile(craft) {
    if (!craft || craft.fireCD > 0) return;
    if (craft.armed === false) return;          // commercial aircraft do not grow F-22 weapons when hijacked
    if (craft.ammo <= 0) {
      aircraftNote(craft.worldParked && craft.kind === "jet" ? "Out of missiles. Stop on the runway stand to rearm." : "Out of missiles, land on the pad/hangar to resupply.", 1.6, "Flight Ops");
      return;
    }
    // an airframe with weapon bays fires when its doors are open
    if (!bayReady(craft)) return;
    craft._bayWait = 0;
    // world-space muzzle position + forward direction: a unit airframe names
    // its own launch point (the F-35's AMRAAM station in the open bay), and
    // its rig spends the round (the missile drops off its rack)
    const ud0 = craft.group.userData;
    const m = ud0.muzzle;
    let mx, my, mz;
    const lp = ud0.rig && CBZ.milAirPoint ? CBZ.milAirPoint(craft.group, "rail", craft.maxAmmo - craft.ammo, _railPt) : null;
    if (lp) { mx = lp.x; my = lp.y; mz = lp.z; }
    else if (m) { const wp = m.getWorldPosition(new THREE.Vector3()); mx = wp.x; my = wp.y; mz = wp.z; }
    else { mx = craft.pos.x; my = craft.pos.y; mz = craft.pos.z; }
    // forward dir from heading + pitch (the craft's nose vector)
    const cp = Math.cos(craft.pitch);
    let dx = Math.sin(craft.heading) * cp;
    let dy = Math.sin(craft.pitch);
    let dz = Math.cos(craft.heading) * cp;
    const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;

    // THE MILITARY MISSILE HOMES LIKE THE RPG. OWNER: "missiles on the military
    // jets and helicopters should have the same homing as the rpg." Every craft
    // the player flies armed — the stolen base jet, the gunship, the B-2's
    // defensive load — leaves through THIS one call, so declaring the site here
    // is the whole adoption: aircraft.js's ordnance law asks lockon.js the same
    // question the RPG asks (red lock ⇒ proportional homing, no lock ⇒ dead
    // straight) and CBZ.ordnanceAudit() counts this launcher by name. Distinct
    // ids for rotary and fixed wing because they are different fire geometries
    // and the audit should be able to say which one a player actually used.
    let fired = false;
    const hasLauncher = typeof CBZ.cityFireMissile === "function";
    if (hasLauncher) {
      const site = craft.kind === "heli" ? "air:heli-missile" : "air:jet-missile";
      try {
        fired = !!CBZ.cityFireMissile(mx, my, mz, dx, dy, dz, {
          byPlayer: true, site: site, baseSpeed: craft.speed || 0,
        });
      } catch (e) { fired = false; }
      if (!fired) return;   // pool saturated — never detonate a phantom blast 26 m ahead of the aircraft
    }
    if (!hasLauncher) {
      // graceful fallback ONLY when aircraft.js missile launcher is absent
      const reach = 26;
      const tx = mx + dx * reach, tz = mz + dz * reach;
      if (CBZ.detonate && CBZ.CONFIG && CBZ.CONFIG.ORDNANCE_BUS_ALL !== false) {
        try {
          CBZ.detonate(tx, CBZ.blastSeatY ? CBZ.blastSeatY(tx, tz) : 1.0, tz, "missile",
            { byPlayer: true, scale: 0.467, dirx: dx, dirz: dz });
        } catch (e) {}
      } else if (CBZ.cityExplosion) { try { CBZ.cityExplosion(tx, tz, { power: 1.4, radius: 8, byPlayer: true }); } catch (e) {} }
    }
    if (lp && CBZ.milAirFire) CBZ.milAirFire(craft.group, "rail", craft.maxAmmo - craft.ammo);
    craft.ammo--;
    craft.fireCD = FIRE_CD;
    if (CBZ.shake) { try { CBZ.shake(0.35); } catch (e) {} }
    if (CBZ.sfx) { try { CBZ.sfx("whoosh"); } catch (e) {} }
    // firing in the city is a crime → raises heat (guarded)
    if (CBZ.cityCrime) { try { CBZ.cityCrime(120, { x: craft.pos.x, z: craft.pos.z, type: "shots-fired" }); } catch (e) {} }
  }

  /* ONE TRIGGER FOR THE FIGHTER. A thumb has one place to rest and no time to choose:
     with a red square further off than a gun reaches it lets a missile go; near him,
     or with no square, it is the cannon for as long as it is held; and with nobody
     else in the sky it is the missile it always was. [G] is the cannon, always. */
  function fighter(craft) { return !!craft && craft.kind === "jet" && craft.airClass === "jet" && craft.armed !== false && !craft.civilian; }
  const FOE = { t: -1, d: 1e9, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, on: false };
  function foe(craft) {
    const now = CBZ.now || 0; if (now < FOE.t + 60 && now >= FOE.t) return FOE.on ? FOE : null; FOE.t = now; FOE.on = false; FOE.d = 1700;
    const T = CBZ.cityAirThreats ? CBZ.cityAirThreats() : null; if (!T) return null;
    // the one before your nose counts double: that is who you mean
    const cp = Math.cos(craft.pitch), nx = Math.sin(craft.heading) * cp, ny = Math.sin(craft.pitch), nz = Math.cos(craft.heading) * cp; let best = 1e9, pick = null;      // (who you are at stays who you are at, unless another is much nearer: the view and the ring jumped between two of them)
    for (let k = 0; k < 2; k++) { const L = k ? T.helis : T.jets; for (let i = 0; i < L.length; i++) { const q = L[i]; if (q.dist > 1700) continue; const dot = ((q.x - craft.pos.x) * nx + (q.y - craft.pos.y) * ny + (q.z - craft.pos.z) * nz) / (q.dist || 1), s = q.dist * (dot > 0.8 ? 0.5 : dot < -0.4 ? 1.7 : 1) * (FOE.id === (k ? 'h' : 'j') + q.id && now - FOE.at < 4000 ? 0.6 : 1) * (q.mode === 'attack' ? 0.8 : 1); if (s < best) { best = s; pick = (k ? 'h' : 'j') + q.id; FOE.on = true; FOE.d = q.dist; FOE.x = q.x; FOE.y = q.y; FOE.z = q.z; FOE.vx = q.vx || 0; FOE.vy = q.vy || 0; FOE.vz = q.vz || 0; } } }
    if (pick != null) { FOE.id = pick; FOE.at = now; }
    return FOE.on ? FOE : null;
  }
  function triggerIs(craft) {
    const f = foe(craft); if (!f) return craft.ammo > 0 ? "missile" : "gun";
    const L = CBZ.lockonState ? CBZ.lockonState() : null; return L && L.locked && f.d > GUN_NEAR && craft.ammo > 0 ? "missile" : "gun";
  }
  CBZ.cityIsFighter = fighter;
  /* WHAT THE GLASS SAYS (systems/touch_vehicle.js: a phone has no room for the line of numbers a desk has, and showed
     none of this: how much of her is left, what the trigger does just now, how many flares, and WHEN). A missile still
     a few hundred metres off goes for a flare, further away it finds you again, nearer it is past fooling (city/airfight.js).
     flare: "now" | "soon" (one is on its way) | "" */
  const ST = { left: 1, armed: false, trigger: "missile", missiles: 0, gun: 0, flares: 0, flare: "", missile: 0 };
  CBZ.cityAircraftStatus = function () {
    const c = _aircraftFlying(); if (!c) return null; const f = fighter(c), m = c.msl || 0;
    ST.left = c.maxHp > 0 ? Math.max(0, c.hp / c.maxHp) : 1; ST.armed = c.armed !== false; ST.missiles = c.ammo | 0; ST.gun = f ? c.gun | 0 : 0; ST.flares = c.flares | 0; ST.missile = m;
    ST.trigger = f && !c.onGround && triggerIs(c) === "gun" ? "gun" : "missile"; ST.flare = !(m > 0) || !(c.flares > 0) ? "" : m < 260 ? "" : m < 1000 ? "now" : "soon"; return ST;
  };
  // you and one of theirs in the air: the red square looks for him, not for what is parked below (systems/lockon.js)
  CBZ.cityInDogfight = function () { const c = _aircraftFlying(); if (!fighter(c) || c.onGround) return false; const f = foe(c); return !!f && f.y > floorY(f.x, f.z) + 14; };
  CBZ.cityAircraftTrigger = function (down) {
    const c = _aircraftFlying(); if (!c) return false; if (!down) { c.trig = false; return true; }
    if (fighter(c) && triggerIs(c) === "gun") c.trig = true; else fireMissile(c); return true;
  };
  CBZ.cityAircraftFlare = function () {
    const c = _aircraftFlying(); if (!c || c.armed === false || !(c.flares > 0) || c.onGround || !CBZ.airFight || (c.flareT || 0) > (CBZ.now || 0)) return false;
    c.flares--; c.flareT = (CBZ.now || 0) + 700; return CBZ.airFight.flares("you", c.pos.x, c.pos.y, c.pos.z, c.vx || 0, c.vy || 0, c.vz || 0);
  };
  const _shot = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, vx: 0, vy: 0, vz: 0, mine: true, by: null, dmg: 18 /* four hits bring an F-35 down; at twelve it took six, and in r37 nobody fell in 150 s */ }, _ld = { x: 0, y: 0, z: 0, t: 0 };
  // Hold the look control to frame a nearby fighter. The normal chase
  // camera stays with the pilot even when the nearest threat changes.
  const FV = { k: 0, on: false, d: 400, at: 400, u: [0, 0, 1], r: [0, 0, 0], who: null, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, vx: 0, vy: 1, vz: 0, fov: 60 };
  function fightView(craft, dt, off9, eye) {
    const unit = function (a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; a[0] /= l; a[1] /= l; a[2] /= l; return a; }, now = CBZ.now || 0; let W = CBZ.airWatch, f = null, w = null;
    if (eye && !off9 && !craft.lost && fighter(craft) && !craft.onGround && CBZ.camera && CBZ.camera.aspect && dt > 0) {
      /* TWO SECONDS BELONG TO THE WRECK, whoever else is there and wherever it is by now (you fly past it in one). Then
         the next of them who is after you, and you are shown him even if he is behind you; with nobody left, him under
         his parachute. (After the first kill of r45 one looked at green ground.) */
      if (W && W.next && now >= W.born + 2000) W = CBZ.airWatch = W.next;
      f = foe(craft); const on = W && W.pos && now < W.until && now >= W.from; if (on && ((!W.man && now < W.born + 2000) || !f || f.d > 1250)) f = w = W.pos;
    }
    let want = 0;
    if (f) {
      // (foe() looks sixteen times a second: where he is by now)
      const age = f.t > 0 ? Math.min(0.1, Math.max(0, (now - f.t) / 1000)) : 0;
      const x = f.x + (f.vx || 0) * age - craft.pos.x, y = f.y + (f.vy || 0) * age - craft.pos.y, z = f.z + (f.vz || 0) * age - craft.pos.z;
      const d = Math.hypot(x, y, z) || 1, U = [x / d, y / d, z / d];
      want = d < (FV.on ? 1650 : 1400) ? 1 : 0;
      /* ON HIM, NOT AFTER HIM: through a long lens a tenth of a second late is half way to the edge. Only when it is
         another one all at once (or a parachute) does the view swing over, in half a second. */
      const who = w ? (W.man ? "m" : "w") : f.id != null ? f.id : 0; if (FV.k < 0.02) { FV.r = [0, 0, 0]; FV.d = d; } else if (FV.who !== who) FV.r = [FV.u[0] - U[0], FV.u[1] - U[1], FV.u[2] - U[2]];
      FV.who = who; const e = Math.exp(-dt * 5.5); for (let i = 0; i < 3; i++) FV.r[i] *= e; const T = unit([U[0] + FV.r[0], U[1] + FV.r[1], U[2] + FV.r[2]]); FV.at = d;
      // (and never faster than a head turns: when one goes by thirty metres off, the view follows him round, it does not snap)
      const dot = Math.max(-1, Math.min(1, T[0] * FV.u[0] + T[1] * FV.u[1] + T[2] * FV.u[2])), a = Math.acos(dot), most = 3 * dt; if (FV.k < 0.02 || a <= most) FV.u = T; else { if (dot < -0.98) { T[1] += 0.3; unit(T); } const sa = Math.max(0.05, Math.sin(a)), p0 = Math.sin(a - most) / sa, p1 = Math.sin(most) / sa; for (let i = 0; i < 3; i++) FV.u[i] = FV.u[i] * p0 + T[i] * p1; unit(FV.u); }
      FV.d *= Math.exp(Math.max(-1.5 * dt, Math.min(1.5 * dt, Math.log(d / FV.d) * 3.5 * dt)));
    }
    FV.on = want > 0; FV.k += (want - FV.k) * (1 - Math.exp(-dt * (want ? 4 : 3))); if (FV.k < 0.003) { FV.k = 0; return null; }
    const asp = CBZ.camera.aspect, tall = asp < 1, D = Math.max(38, Math.min(230, FV.d * (FV.who === 'm' ? 0.55 : 0.3))), half = Math.max(0.12, Math.min(0.75, 0.5 * 11 / ((tall ? 0.38 * asp : 0.26) * D))), v = 2 * Math.atan(half), S = Math.max(60, FV.d), u = FV.u;
    // up is up, as long as he is not straight overhead
    let q = [-u[0] * u[1], 1 - u[1] * u[1], -u[2] * u[1]]; const lv = Math.abs(u[1]) < 0.96 ? 1 - Math.exp(-dt * 7) : 0, o = FV.vx * u[0] + FV.vy * u[1] + FV.vz * u[2], V = unit([FV.vx - u[0] * o, FV.vy - u[1] * o, FV.vz - u[2] * o]); if (lv) { unit(q); for (let i = 0; i < 3; i++) V[i] += (q[i] - V[i]) * (FV.k < 0.05 ? 1 : lv); unit(V); } FV.vx = V[0]; FV.vy = V[1]; FV.vz = V[2];
    const h = Math.min(D * 0.95, D * Math.tan(0.42 * v) * (S + D) / S), cx = craft.pos.x, cy = craft.pos.y, cz = craft.pos.z; FV.x = cx - u[0] * D + V[0] * h; FV.y = cy - u[1] * D + V[1] * h; FV.z = cz - u[2] * D + V[2] * h;
    const g = floorY(FV.x, FV.z) + 7; if (FV.y < g) FV.y = g;
    const a = unit([cx - FV.x, cy - FV.y, cz - FV.z]), far = Math.max(60, FV.at || S), b = unit([cx + u[0] * far - FV.x, cy + u[1] * far - FV.y, cz + u[2] * far - FV.z]), F = unit([a[0] * 0.55 + b[0] * 0.45, a[1] * 0.55 + b[1] * 0.45, a[2] * 0.55 + b[2] * 0.45]); FV.fx = F[0]; FV.fy = F[1]; FV.fz = F[2]; FV.fov = v * 180 / Math.PI;
    return FV;
  }
  CBZ.airFightView = function (dt, off, eye) { const c = _aircraftFlying(); if (!c) { FV.k = 0; return null; } return fightView(c, dt, off, eye); };
  // where he will be when your rounds are there, and how far your nose is off it (rad); null with nobody near enough
  function leadOf(craft) {
    const f = foe(craft); if (!f || f.d > 1150 || !CBZ.airFight) return null;
    CBZ.airFight.lead(craft.pos.x, craft.pos.y, craft.pos.z, craft.vx || 0, craft.vy || 0, craft.vz || 0, f.x, f.y, f.z, f.vx, f.vy, f.vz, _ld);
    const cp = Math.cos(craft.pitch), dx = _ld.x - craft.pos.x, dy = _ld.y - craft.pos.y, dz = _ld.z - craft.pos.z, d = Math.hypot(dx, dy, dz) || 1;
    _ld.d = d; _ld.off = Math.acos(Math.max(-1, Math.min(1, (dx * Math.sin(craft.heading) * cp + dy * Math.sin(craft.pitch) + dz * Math.cos(craft.heading) * cp) / d))); return _ld;
  }
  function gunTick(craft, dt) {
    const on = fighter(craft) && (craft.trig || !!(CBZ.keys && CBZ.keys["g"])) && craft.gun > 0 && !craft.onGround && CBZ.airFight; if (!on) { craft.gunAcc = 0; return; }
    craft.gunAcc = Math.min(3, (craft.gunAcc || 0) + dt * GUN_HZ);
    while (craft.gunAcc >= 1 && craft.gun > 0) {
      craft.gunAcc -= 1; craft.gun--; const cp = Math.cos(craft.pitch), S = _shot; S.dx = Math.sin(craft.heading) * cp; S.dy = Math.sin(craft.pitch); S.dz = Math.cos(craft.heading) * cp;
      // The lead ring is advisory. Fire along the nose on every device.
      S.x = craft.pos.x + S.dx * 8; S.y = craft.pos.y + S.dy * 8; S.z = craft.pos.z + S.dz * 8; S.vx = craft.vx || 0; S.vy = craft.vy || 0; S.vz = craft.vz || 0; CBZ.airFight.fire(S);
      if ((craft.gun & 1) && CBZ.muzzleFlash) { try { CBZ.muzzleFlash({ x: S.x, y: S.y, z: S.z }, { scale: 1.3, dir: S, life: 0.04 }); } catch (e) {} }
      if ((craft.gun % 3) === 0) { if (CBZ.sfx) CBZ.sfx("shoot_lmg", { pitch: 0.75, volume: 0.6 }); if (CBZ.shake) CBZ.shake(0.06); }
      if (craft.gun % 60 === 0 && CBZ.cityCrime) { try { CBZ.cityCrime(40, { x: craft.pos.x, z: craft.pos.z, type: "shots-fired" }); } catch (e) {} }
    }
  }

  // Declared at LOAD, not on the first trigger pull, so CBZ.ordnanceAudit()
  // reports what the world is WIRED with rather than what has been shot.
  if (CBZ.ordnanceSite) {
    try { CBZ.ordnanceSite("air:jet-missile", "missile"); CBZ.ordnanceSite("air:heli-missile", "missile"); } catch (e) {}
  }

  // left-click fires while flying (pointer-locked). activeCtx was called here
  // but never defined in this file: every mousedown anywhere threw.
  function activeCtx() { return (CBZ.vehicleModeOn ? CBZ.vehicleModeOn(g.mode) : g.mode === "city") && g.state === "playing"; }
  addEventListener("mousedown", function (e) {
    if (e.button !== 0) return;
    if (!activeCtx()) return;
    const craft = _aircraftFlying(); if (!craft) return;
    e.preventDefault();
    CBZ.cityAircraftTrigger(true);
  });
  addEventListener("mouseup", function (e) { if (e.button === 0) CBZ.cityAircraftTrigger(false); });
  CBZ.cityToggleVector = function () {
    const craft = _aircraftFlying();
    if (!activeCtx() || craft?.flightProfile !== "harrier" || craft.lost || craft.hp <= 0 || craft.slide) return false;
    craft.hover = !craft.hover;
    return true;
  };
  addEventListener("keydown", function (e) {
    if (!e.repeat && !e.metaKey && !e.ctrlKey && (e.key === "j" || e.key === "J") && !CBZ.phoneIsOpen?.() &&
        !e.target?.isContentEditable && !/^(INPUT|TEXTAREA)$/.test(e.target?.tagName)) CBZ.cityToggleVector();
  });
  addEventListener("keydown", function (e) { if (!e.repeat && (e.key === "x" || e.key === "X") && activeCtx() && _aircraftFlying()) CBZ.cityAircraftFlare(); });

  // ============================================================
  //  FLIGHT UPDATE — runs AFTER physics (order 12, just past vehicles' 11) and
  //  OWNS the aircraft + player transform while flying.
  // ============================================================
  // Flight has no hidden X/Z world box, backdrop-ring clamp or altitude
  // ceiling. The audit remains as a compatibility surface for diagnostics.
  CBZ.airspaceAudit = function () {
    const RING = CBZ.terrainRingRadii ? CBZ.terrainRingRadii() : null;
    return {
      ringNear: RING ? RING.near : 0, ringFar: RING ? RING.far : 0,
      boxHalfExtent: 0, hardRadius: 0, slackToRing: 0, bounded: false,
    };
  };

  // ---- spin every rotor a craft owns: the builder bars on OUR heli (group
  // userData.rotor/rotor2/trotor/trotor2 — 90° phase keeps the crossed bars a
  // true 4-blade star) AND any island-tagged meshes on a commandeered military
  // airframe (craft.rotorParts; mains spin about local Y, tails about local X).
  // Also fades the blur disc with rotor RATE: parked idle shows clean blades,
  // full power shows the translucent disc.
  function spinRotors(craft, dt, rate) {
    craft.rotorSpin += dt * rate;
    const ud = craft.group.userData || {};
    if (ud.rotor && ud.rotor.rotation) ud.rotor.rotation.y = craft.rotorSpin;
    if (ud.rotor2 && ud.rotor2.rotation) ud.rotor2.rotation.y = craft.rotorSpin + Math.PI / 2;
    if (ud.trotor && ud.trotor.rotation) ud.trotor.rotation.x = craft.rotorSpin * 5.6;
    if (ud.trotor2 && ud.trotor2.rotation) ud.trotor2.rotation.x = craft.rotorSpin * 5.6 + Math.PI / 2;
    const rp = craft.rotorParts;
    if (rp) {
      for (let i = 0; i < rp.mains.length; i++) rp.mains[i].rotation.y = craft.rotorSpin + i * (Math.PI / 2);
      for (let i = 0; i < rp.tails.length; i++) rp.tails[i].rotation.x = craft.rotorSpin * 5.6 + i * (Math.PI / 2);
    }
    if (ud.rotorDisc && ud.rotorDisc.material) {
      const target = Math.max(0, Math.min(1, (rate - 8) / 20)) * (CBZ.ROTOR_HAZE || 0.07);
      const m = ud.rotorDisc.material;
      m.opacity += (target - m.opacity) * Math.min(1, dt * 4);
    }
  }

  // THE AIRFRAME MOVES WITH THE FLYING. Real gear cycles (up after a positive
  // climb, down on a slow descent), control surfaces follow the attitude
  // RATES the flight model produces, flaps run out slow and low, props/fans
  // spool with the throttle, beacon on with the engines, strobes airborne,
  // landing lights low. City/airframes.js does the posing; this reads state.
  // Allow time for wheel travel, including the nine-second flying wing.
  // Use the prior command through the transition band to avoid cycling.
  function gearTarget(craft, agl, prior) {
    const row = WING_V2[craft.flightProfile || craft.airClass];
    const vs = row ? row.vstall * Math.sqrt(1 + (craft.load || 0)) : 20;
    const speed = craft.airspeed ?? craft.speed ?? 0;
    const vertical = craft.vy || 0, descent = Math.max(0, -vertical);
    if (craft.onGround || (craft.hover && speed < 70) || agl < 30 || (descent > .5 && agl < Math.min(220, Math.max(10 * descent, speed < vs * 1.7 ? 160 : 0)))) return 1;
    if (agl > 45 && (vertical > .5 || agl > 240 || (speed >= vs * 1.7 && descent < .1))) return 0;
    return prior ?? (agl < 45 ? 1 : 0);
  }
  function animateAirframe(craft, agl, dt) {
    const grp = craft.group, ud = grp.userData;
    const AF = CBZ.airframes;
    const rig = AF && AF.rig(grp);
    if (!rig) {
      // another module's model (military, the Raptor): its own simple hooks
      if (ud && ud.gear) ud.gear.visible = agl < 9;
      if (ud && ud.prop) ud.prop.rotation.z += dt * 61 * (ud.airEngines ? ud.airEngines.list[0].n : 0);
      // a military airframe is an NPC War unit (island_military.js unitBuild):
      // its own animate moves it (rotors, props, gear, surfaces, lights) off
      // what this flight is doing
      if (CBZ.milAirDrive && ud && ud.unitDrive) {
        // Advance a military rotor once per frame, at its spun-up rate.
        _milDrive.thr = craft.kind === "heli" ? (craft.rotorRate || 0) / 30 : craft.thr || 0;
        _milDrive.vector = craft.vector;
        _milDrive.afterburner = craft.afterburner;
        _milDrive.agl = agl;
        _milDrive.speed = Math.abs(craft.speed || 0); _milDrive.vy = craft.vy || 0;
        const wing = craft.kind !== "heli";
        _milDrive.gear = wing ? (craft._gearCmd = gearTarget(craft, agl, craft._gearCmd)) : null;
        CBZ.milAirDrive(grp, _milDrive, dt);
        const state = ud.rig?.state;
        if (wing && state) {
          const travel = state.gearK ?? (state.gearUp != null ? 1 - state.gearUp : state.gear);
          if (typeof travel === "number") {
            craft.gearDown = travel >= .99;
            if (ud.setGear) ud.gearDown = travel;
          }
        }
      }
      return;
    }
    const st = craft._afs || (craft._afs = { gear: rig.state.gear > 0.5 ? 1 : 0, running: true, _r: craft.roll || 0, _p: craft.pitch || 0, _h: craft.heading || 0 });
    const idt = 1 / Math.max(1e-3, dt);
    let dh = (craft.heading || 0) - st._h;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    const rr = ((craft.roll || 0) - st._r) * idt, pr = ((craft.pitch || 0) - st._p) * idt, hr = dh * idt;
    st._r = craft.roll || 0; st._p = craft.pitch || 0; st._h = craft.heading || 0;
    const C = WING_V2[craft.flightProfile || craft.airClass] || null;
    const vs = C ? C.vstall * Math.sqrt(1 + (craft.load || 0)) : 20;
    const as = craft.airspeed != null ? craft.airspeed : (craft.speed || 0);
    st.gear = gearTarget(craft, agl, st.gear);
    st.ail = Math.max(-1, Math.min(1, rr * 1.2 + (craft.roll || 0) * 0.4));
    st.elev = Math.max(-1, Math.min(1, pr * 1.5));
    st.rud = Math.max(-1, Math.min(1, craft.onGround ? hr * 1.2 : hr * 0.6));
    st.flap = (craft.onGround && as < (C ? C.vr : 30) * 1.1) || (!craft.onGround && agl < 300 && as < vs * 1.8) ? 0.65 : 0;
    // what turns is the engine, not the lever (a dry tank stops the propeller, a cold one winds up)
    const En = craft.kind === "heli" ? null : ud.airEngines;
    st.turn = En ? En.list[0].n : null; st.running = !En || En.list[0].n > .02;
    st.power = !En ? 1 : Math.max(0, (En.list[0].n - En.idle) / (1 - En.idle));
    st.lights = agl > 2 ? "on" : "nav";
    st.landing = agl < 250;
    st.rotor = false;                              // spinRotors owns a helicopter's rotor
    AF.animate(grp, st, dt);
    craft.gearDown = !rig.gear.length || rig.gear[0].userData.fixed || rig.state.gear >= 0.99;
  }

  // ============================================================
  //  THE FLIGHT MODEL. The dynamics are pure steps in aircraftphysics.js
  //  (planeStep for every fixed wing, heliStep for the helicopter); this
  //  file reads the controls and the world: ground-roll takeoffs, rooftop-
  //  aware ground clamp, wall strikes, touchdown judgement, rotor spin-up.
  //  The old V1 flyJet/integrate (camera-steered nose, a second stall model)
  //  is deleted.
  // ============================================================

  // tallest collider top at/below the craft's belly — the surface it can land
  // on (terrain OR a rooftop). Same CBZ.colliders data aircraft.js's AI uses.
  /* THE SURFACE UNDER THE SKIDS: CBZ.surfaceTopAt (systems/physics.js), the
     one rest-on query — terrain, every CBZ.platforms slab (a building's ROOF
     is a platform, not a collider), moving decks, and banded box tops.
     This used to scan CBZ.colliders alone for a banded box within 0.5 m:
     over the middle of a roof there is no collider, only the slab, so it
     answered "no roof" and the helicopter settled through the building.
     `fromY` is the belly's height — the caller passes the HIGHER of last
     frame's and this frame's, so a roof the craft sank past inside one step
     (a fast descent) is still the one it lands on.
     null means "nothing above the terrain"; zero is a legitimate deck height
     so it cannot also be the sentinel (the sea sits at -0.48). */
  function roofUnder(craft, fromY) {
    if (!CBZ.surfaceTopAt) return null;
    const x = craft.pos.x, z = craft.pos.z;
    if (fromY == null) fromY = craft.pos.y - restOf(craft);
    const top = CBZ.surfaceTopAt(x, z, fromY + 0.15, 0.5);
    const base = CBZ.floorAt ? (+CBZ.floorAt(x, z) || 0) : 0;
    return top > base + 0.01 ? top : null;
  }
  function aircraftColliderRef(c) {
    let o = c && c.ref;
    while (o) {
      if (o.userData && (o.userData.aircraftDims || o.userData.hijackable || o.userData.craft)) return true;
      o = o.parent;
    }
    return false;
  }

  function airframeDims(craft) {
    const rec = craft && craft.sourceRec;
    const d = (rec && rec.aircraftDims) || (craft && craft.group && craft.group.userData && craft.group.userData.aircraftDims);
    if (d) {
      const isHeli = craft && craft.kind === "heli";
      const rawFus = d.fuselage || (d.bodyW ? (isHeli ? Math.min(2.8, d.bodyW) : d.bodyW) : Math.min(3.2, (d.span || 8) * 0.16));
      return {
        length: Math.max(4, d.length || rec && (rec.footL || rec.footW) || 8),
        span: Math.max(3, d.span || rec && (rec.footW || rec.footL) || 7),
        height: Math.max(2, d.height || 3),
        fuselage: Math.max(1.1, rawFus),
      };
    }
    if (craft && craft.kind === "heli") return { length: 8.2, span: 8.4, height: 3.0, fuselage: 2.0 };
    return { length: 10.2, span: 8.0, height: 2.5, fuselage: 1.6 };
  }

  function recordAirframeDims(rec) {
    const d = rec && (rec.aircraftDims || (rec.group && rec.group.userData && rec.group.userData.aircraftDims));
    if (d) {
      const isHeli = rec && rec.kind === "heli";
      const rawFus = d.fuselage || (d.bodyW ? (isHeli ? Math.min(2.8, d.bodyW) : d.bodyW) : Math.min(3.2, (d.span || 8) * 0.16));
      return {
        length: Math.max(4, d.length || rec.footL || rec.footW || 8),
        span: Math.max(3, d.span || rec.footW || rec.footL || 7),
        height: Math.max(2, d.height || 3),
        fuselage: Math.max(1.1, rawFus),
      };
    }
    const fw = Math.max(3, rec.footW || 5), fl = Math.max(4, rec.footL || 8);
    return rec.kind === "heli"
      ? { length: fl, span: Math.max(fw, fl), height: 3, fuselage: Math.min(2.4, fw * 0.55) }
      : { length: fl, span: fw, height: 2.8, fuselage: Math.min(2.2, fw * 0.28) };
  }

  // Segment against an axis-aligned box. Bounds may already be expanded by a
  // sample radius. Only allocate when a hit exists; the normal is the entry
  // face and therefore the physically useful bounce/crash normal.
  function segmentBox(x0, y0, z0, x1, y1, z1, minX, maxX, minY, maxY, minZ, maxZ) {
    let enter = 0, exit = 1, nx = 0, ny = 0, nz = 0;
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    let a, b, n;
    if (Math.abs(dx) < 1e-8) { if (x0 < minX || x0 > maxX) return null; }
    else {
      a = (minX - x0) / dx; b = (maxX - x0) / dx; n = -1;
      if (a > b) { const q = a; a = b; b = q; n = 1; }
      if (a > enter) { enter = a; nx = n; ny = nz = 0; }
      if (b < exit) exit = b; if (enter > exit) return null;
    }
    if (Math.abs(dy) < 1e-8) { if (y0 < minY || y0 > maxY) return null; }
    else {
      a = (minY - y0) / dy; b = (maxY - y0) / dy; n = -1;
      if (a > b) { const q = a; a = b; b = q; n = 1; }
      if (a > enter) { enter = a; ny = n; nx = nz = 0; }
      if (b < exit) exit = b; if (enter > exit) return null;
    }
    if (Math.abs(dz) < 1e-8) { if (z0 < minZ || z0 > maxZ) return null; }
    else {
      a = (minZ - z0) / dz; b = (maxZ - z0) / dz; n = -1;
      if (a > b) { const q = a; a = b; b = q; n = 1; }
      if (a > enter) { enter = a; nz = n; nx = ny = 0; }
      if (b < exit) exit = b; if (enter > exit) return null;
    }
    if (enter < 0 || enter > 1 || exit < 0) return null;
    // A step that begins barely embedded still gets a usable outward normal.
    if (!nx && !ny && !nz) {
      if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) >= Math.abs(dz)) nx = dx > 0 ? -1 : 1;
      else if (Math.abs(dy) >= Math.abs(dz)) ny = dy > 0 ? -1 : 1;
      else nz = dz > 0 ? -1 : 1;
    }
    return { t: Math.max(0, enter), nx: nx, ny: ny, nz: nz };
  }

  // Five real airframe seats tightly matched to the visible hull: body mass,
  // nose, tail, and both wingtips (or rotor tips at the real rotor-mast height
  // for helicopters — never down at the skids/belly!).
  const AIRFRAME_SAMPLES = [
    { f: 0, r: 0, u: 0.34, rad: 0.36, maxRad: 1.25, part: "fuselage" },
    { f: 0.42, r: 0, u: 0.30, rad: 0.24, maxRad: 0.70, part: "nose" },
    { f: -0.40, r: 0, u: 0.34, rad: 0.22, maxRad: 0.65, part: "tail" },
    { f: -0.05, r: -0.43, u: 0.30, rad: 0.14, maxRad: 0.38, part: "left-wing" },
    { f: -0.05, r: 0.43, u: 0.30, rad: 0.14, maxRad: 0.38, part: "right-wing" },
  ];
  const HELI_SAMPLES = [
    { f: 0, r: 0, u: 0.34, rad: 0.34, maxRad: 0.95, part: "fuselage" },
    { f: 0.34, r: 0, u: 0.30, rad: 0.24, maxRad: 0.60, part: "nose" },
    { f: -0.42, r: 0, u: 0.42, rad: 0.20, maxRad: 0.50, part: "tail" },
    { f: 0, r: -0.41, u: 0.80, rad: 0.14, maxRad: 0.32, part: "left-wing" },
    { f: 0, r: 0.41, u: 0.80, rad: 0.14, maxRad: 0.32, part: "right-wing" },
  ];
  function samplesFor(craft) { return craft && craft.kind === "heli" ? HELI_SAMPLES : AIRFRAME_SAMPLES; }
  function seatRadius(dims, spec) {
    return Math.min(spec.maxRad || 1.2, Math.max(0.22, dims.fuselage * spec.rad));
  }

  // Exact 3D Euler(-pitch, heading, roll, "YXZ") local-to-world transform
  // matching setCraftRotation() verbatim: banking steeply past a building
  // genuinely narrows the horizontal wingspan by cos(roll).
  function sampleSeat(pos, craft, dims, spec, out) {
    const pitch = craft.pitch || 0, roll = craft.roll || 0, h = craft.heading || 0;
    const lx = spec.r * dims.span;
    const ly = (spec.u != null ? spec.u : 0.31) * dims.height;
    const lz = spec.f * dims.length;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const ch = Math.cos(h), sh = Math.sin(h);
    const x1 = lx * cr - ly * sr;
    const y1 = lx * sr + ly * cr;
    const y2 = y1 * cp + lz * sp;
    const z2 = -y1 * sp + lz * cp;
    out.x = pos.x + x1 * ch + z2 * sh;
    out.y = pos.y + y2;
    out.z = pos.z - x1 * sh + z2 * ch;
    return out;
  }

  // Real architectural obstacles an aircraft can crash into — never unbounded
  // y1==null sidewalk props (which previously defaulted to an invisible 18m
  // pillar on every fire hydrant, trash can, tree trunk, and lamppost!) and
  // never tiny street poles or low street furniture.
  function airObstacleCollider(c, craft) {
    if (!c || c.noAircraft || c.carCollider || aircraftColliderRef(c) || c === (craft.sourceRec && craft.sourceRec.collider)) return false;
    if (c.y1 == null) return false;
    if (c._city && g.mode !== "city" || c._prison && CBZ.prisonRoot && CBZ.prisonRoot.visible === false) return false;      // (another world's wall, in the same numbers)
    const y0 = c.y0 != null ? c.y0 : 0;
    const h = c.y1 - y0;
    const wx = (c.yaw && c.hw != null) ? c.hw * 2 : (c.maxX - c.minX);
    const wz = (c.yaw && c.hd != null) ? c.hd * 2 : (c.maxZ - c.minZ);
    if (h < 2.2 && (wx < 3.0 || wz < 3.0)) return false;        // low curbs, benches, planters, rubble bumps
    if (wx < 1.3 && wz < 1.3 && h < 12.0) return false;         // thin streetlights, signs, tree trunks, posts
    return true;
  }

  const _seat0 = { x: 0, y: 0, z: 0 }, _seat1 = { x: 0, y: 0, z: 0 };

  /* BROADPHASE FIRST. This walked ALL of CBZ.colliders (~140k in the city)
     once per airframe sample — five full passes, every flying frame, ~700k
     box tests. The frame it cost is what a fast craft then crossed in one
     step. The collider grid answers "what is near this swept path" for the
     price of a few buckets; same boxes, same tests, a tiny list. */
  const _sweepCols = [];
  function sweepCandidates(from, to, dims) {
    if (!CBZ.queryCollidersNear) return CBZ.colliders || [];
    const cx = (from.x + to.x) * 0.5, cz = (from.z + to.z) * 0.5;
    const half = Math.hypot(to.x - from.x, to.z - from.z) * 0.5;
    const body = Math.max(dims.length || 0, dims.span || 0) * 0.5 + Math.max(0.35, (dims.fuselage || 1) * 0.45);
    return CBZ.queryCollidersNear(cx, cz, half + body + 0.5, _sweepCols);
  }
  function sweepWorld(craft, from, to, dims, best) {
    const cols = sweepCandidates(from, to, dims);
    const samples = samplesFor(craft);
    for (let s = 0; s < samples.length; s++) {
      const spec = samples[s];
      sampleSeat(from, craft, dims, spec, _seat0); sampleSeat(to, craft, dims, spec, _seat1);
      const radius = seatRadius(dims, spec);
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!airObstacleCollider(c, craft)) continue;
        const y0 = c.y0 != null ? c.y0 : 0, y1 = c.y1;
        // Tiny slabs below the aircraft belly are owned by touchdown/terrain
        if (y1 - y0 < 0.7 && y1 < Math.min(_seat0.y, _seat1.y) - radius) continue;
        let q = null, wnx = 0, wnz = 0;
        if (c.yaw && c.hw != null && c.hd != null) {
          // Exact oriented-box test for rotated buildings (never test the bloated world AABB corners!)
          const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
          const r0x = _seat0.x - c.cx, r0z = _seat0.z - c.cz;
          const r1x = _seat1.x - c.cx, r1z = _seat1.z - c.cz;
          q = segmentBox(
            r0x * co - r0z * si, _seat0.y, r0x * si + r0z * co,
            r1x * co - r1z * si, _seat1.y, r1x * si + r1z * co,
            -c.hw - radius, c.hw + radius, y0 - radius, y1 + radius, -c.hd - radius, c.hd + radius
          );
          if (q) { wnx = q.nx * co + q.nz * si; wnz = -q.nx * si + q.nz * co; }
        } else {
          q = segmentBox(_seat0.x, _seat0.y, _seat0.z, _seat1.x, _seat1.y, _seat1.z,
            c.minX - radius, c.maxX + radius, y0 - radius, y1 + radius, c.minZ - radius, c.maxZ + radius);
          if (q) { wnx = q.nx; wnz = q.nz; }
        }
        if (!q || (best && q.t >= best.t)) continue;
        // Taxiing/rolling aircraft knock down chain-link security fences instead of detonating on thin wire
        if (c.fencePanel && !c.fencePanel.down && CBZ.cityKnockFencePanel) {
          CBZ.cityKnockFencePanel(c.fencePanel, {
            dx: _seat1.x - _seat0.x, dz: _seat1.z - _seat0.z,
            fromX: _seat0.x, fromZ: _seat0.z, speed: 14, directPlayer: true, heavy: true,
          });
          continue;
        }
        const px = _seat0.x + (_seat1.x - _seat0.x) * q.t;
        const py = _seat0.y + (_seat1.y - _seat0.y) * q.t;
        const pz = _seat0.z + (_seat1.z - _seat0.z) * q.t;
        best = { t: q.t, x: px, y: py, z: pz, nx: wnx, ny: q.ny, nz: wnz, collider: c, part: spec.part };
      }
    }
    return best;
  }

  function trafficRec(t) { const r = t._airRec || (t._airRec = { kind: t.kind === "heli" ? "heli" : "plane", traffic: t, modelYawOffset: 0, taken: false }); r.group = t.grp; r.pos = t.grp && t.grp.position; r.destroyed = !!t.downed || !t.grp || !t.grp.visible; r.aircraftDims = t.grp && t.grp.userData.aircraftDims || null; return r; }
  function sweepAircraft(craft, from, to, dims, best) {
    // (the light aeroplanes and helicopters of the traffic are as solid as the rest: one flew through them)
    const fleet = CBZ.cityAirTrafficList ? CBZ.cityAirTrafficList() : [], base = CBZ.cityMilitaryVehicles || [], list = fleet.length ? base.concat(fleet.map(trafficRec)) : base;
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || rec === craft._met || rec === craft.sourceRec || rec.destroyed || !rec.group || !rec.group.parent ||
          (rec.kind !== "plane" && rec.kind !== "heli") || (rec.taken && !rec._aiActive)) continue;
      const od = recordAirframeDims(rec), op = rec.pos || rec.group.position;
      const opx = rec._airSweepX == null ? op.x : rec._airSweepX;
      const opy = rec._airSweepY == null ? op.y : rec._airSweepY;
      const opz = rec._airSweepZ == null ? op.z : rec._airSweepZ;
      rec._airSweepX = op.x; rec._airSweepY = op.y; rec._airSweepZ = op.z;
      const oh = (rec.group.rotation.y || 0) - (rec.modelYawOffset || 0);
      const osh = Math.sin(oh), och = Math.cos(oh);
      const ocy = od.height * 0.31;
      const samples = samplesFor(craft);
      for (let s = 0; s < samples.length; s++) {
        const spec = samples[s];
        sampleSeat(from, craft, dims, spec, _seat0); sampleSeat(to, craft, dims, spec, _seat1);
        // Relative-motion sweep: subtract the other plane's previous/current
        // roots before transforming into its OBB. Two fast planes crossing in
        // one frame therefore cannot pass through each other.
        let dx0 = _seat0.x - opx, dz0 = _seat0.z - opz;
        let dx1 = _seat1.x - op.x, dz1 = _seat1.z - op.z;
        const lx0 = dx0 * och - dz0 * osh, lz0 = dx0 * osh + dz0 * och;
        const lx1 = dx1 * och - dz1 * osh, lz1 = dx1 * osh + dz1 * och;
        const ly0 = _seat0.y - (opy + ocy), ly1 = _seat1.y - (op.y + ocy);
        const radius = seatRadius(dims, spec);
        const body = segmentBox(lx0, ly0, lz0, lx1, ly1, lz1,
          -od.fuselage * 0.5 - radius, od.fuselage * 0.5 + radius,
          -ocy - radius, od.height - ocy + radius,
          -od.length * 0.5 - radius, od.length * 0.5 + radius);
        const wing = segmentBox(lx0, ly0, lz0, lx1, ly1, lz1,
          -od.span * 0.5 - radius, od.span * 0.5 + radius,
          -0.65 - radius, 0.65 + radius,
          -od.length * 0.19 - radius, od.length * 0.19 + radius);
        let q = body;
        if (wing && (!q || wing.t < q.t)) q = wing;
        if (!q || (best && q.t >= best.t)) continue;
        const nx = q.nx * och + q.nz * osh;
        const nz = -q.nx * osh + q.nz * och;
        const px = _seat0.x + (_seat1.x - _seat0.x) * q.t;
        const py = _seat0.y + (_seat1.y - _seat0.y) * q.t;
        const pz = _seat0.z + (_seat1.z - _seat0.z) * q.t;
        best = { t: q.t, x: px, y: py, z: pz, nx: nx, ny: q.ny, nz: nz,
          otherRec: rec, part: spec.part, otherPart: q === wing ? "wing" : "fuselage" };
      }
    }
    return best;
  }

  function sweptAirframeImpact(craft, from, to) {
    if (!craft || !from || !to) return null;
    const travel = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    if (travel < 0.015) return null;
    const dims = airframeDims(craft);
    let best = sweepWorld(craft, from, to, dims, null);
    best = sweepFar(craft, from, to, dims, best);
    best = sweepAircraft(craft, from, to, dims, best);
    return best;
  }
  /* THE FAR CITY IS SOLID TOO. sweepWorld only sees CBZ.colliders, and a
     building exists as colliders only once its near tile is built round the
     camera: at 250 m/s a jet out-runs the streamer, and a far tower drawn as
     an HLOD had nothing in it to hit. city/airspace.js holds every building
     in the world as a RECORD (footprint, yaw, height) and accepts a record
     hit only where no near collider covers it, so this never double-counts
     the near city and never invents a wall the real geometry lacks. Records
     only here: sweepWorld already did the colliders. */
  function sweepFar(craft, from, to, dims, best) {
    const AS = CBZ.airspace;
    if (!AS || !AS.sweep || g.mode !== "city") return best;
    // Sweep the exact same 3D-oriented airframe seats against far building records
    // so banked passes and helicopter rotor heights match near collisions 1:1.
    const samples = samplesFor(craft);
    for (let s = 0; s < samples.length; s++) {
      const spec = samples[s];
      sampleSeat(from, craft, dims, spec, _seat0); sampleSeat(to, craft, dims, spec, _seat1);
      const radius = seatRadius(dims, spec);
      const h = AS.sweep(_seat0.x, _seat0.y, _seat0.z, _seat1.x, _seat1.y, _seat1.z, radius, { colliders: false });
      if (!h || (best && h.t >= best.t)) continue;
      best = { t: h.t, x: h.x, y: h.y, z: h.z, nx: h.nx, ny: h.ny, nz: h.nz, collider: null, record: h.rec, lot: h.lot, part: spec.part };
    }
    return best;
  }
  CBZ.cityAircraftSweepProbe = function (craft, from, to) {
    const h = sweptAirframeImpact(craft, from, to);
    return h ? { t: h.t, x: h.x, y: h.y, z: h.z, nx: h.nx, ny: h.ny, nz: h.nz,
      part: h.part, building: !!h.collider, aircraft: !!h.otherRec, otherRec: h.otherRec || null, collider: h.collider || null } : null;
  };

  /* TWO IN THE AIR. A tenth of a second, and each goes on with what it has left and its own speed (Gol 1907: the smaller one
     landed, the other had lost half a wing). What touched is what comes off. The light one that meets a heavy one nose first is
     gone; one that is only clipped flies on, hurt. No fireball unless a tank is torn (city/airfire.js air). */
  function airMeet(craft, impact, speed) {
    const O = impact.otherRec, B = CBZ.airBreak, dm = airframeDims(craft), od = recordAirframeDims(O), wgt = function (d, heli) { return d.length * d.span * d.height * (heli ? 0.4 : 1) * (d.length > 24 ? 4.8 : d.length > 12 ? 14 : 4.5); }, m = wgt(dm, craft.kind === "heli"), mo = wgt(od, O.kind === "heli"), k = mo / (m + mo), at = { x: impact.x, y: impact.y, z: impact.z };
    craft._met = O; const other = B.sectionAt ? B.sectionAt(O.group, at, O.modelYawOffset) : "wingL", hard = speed * Math.sqrt(m / (m + mo)) > 11;
    const v0 = { x: craft.vx || 0, y: craft.vy || 0, z: craft.vz || 0 };
    if (CBZ.airFire) CBZ.airFire.air({ x: at.x, y: at.y, z: at.z, vx: v0.x * 0.5, vy: v0.y * 0.5, vz: v0.z * 0.5, tank: /wing/.test(other) && mo > 8000 && hard, R: Math.min(20, 5 + Math.cbrt(mo) * 0.35), k: Math.min(1.5, 0.45 + Math.cbrt(Math.min(m, mo)) / 40), small: Math.max(m, mo) < 6000 });
    // the other one
    if (hard) {
      if (O.traffic && CBZ.cityAirTrafficMeet) CBZ.cityAirTrafficMeet(O.traffic, other);
      else if (O.civilian && CBZ.cityDamageCivilAircraft) { O._struck = other; try { CBZ.cityDamageCivilAircraft(O, 9999, at, { byPlayer: true, collision: true }); } catch (e) {} }
      else if (CBZ.cityAircraftCollisionImpact) { try { CBZ.cityAircraftCollisionImpact(O, 9999, at); } catch (e) {} }
    } else B.hit(O.group, { frac: 0.25, x: at.x, y: at.y, z: at.z, yaw: O.modelYawOffset });
    // yours: slowed by what it met, turned by where it was met
    const part = impact.part || "nose", wing = part === "left-wing" ? "wingR" : part === "right-wing" ? "wingL" : null, s = wing === "wingL" ? -1 : 1, slow = 1 - 0.45 * k; craft.vx *= slow; craft.vz *= slow; craft.vy = (craft.vy || 0) * slow; craft.airspeed = (craft.airspeed || speed) * slow;
    if (CBZ.shake) CBZ.shake(1.3); if (CBZ.sfx) { try { CBZ.sfx("crash", { volume: 1.2 }); } catch (e) {} }
    if (hard && k > 0.7 && !wing && part !== "tail") { crashCraft(craft, at); return true; }          // nose first into something five times its weight
    if (hard && k > 0.22) {
      craft.hp = Math.min(craft.hp, craft.maxHp * 0.12); B.wound(craft, 0.4, at.x, at.z);
      if (!craft.lost) { if (craft.kind === "heli") { B.shed(craft.group, "tail", v0, craft.modelYawOffset); craft.lost = { kind: "boom", s: 1, t: 0 }; } else if (part === "tail") { B.shed(craft.group, "tail", v0, craft.modelYawOffset); craft.lost = { kind: "tail", s: s, t: 0 }; } else { const w = wing || (Math.random() < 0.5 ? "wingL" : "wingR"); B.shed(craft.group, w, v0, craft.modelYawOffset); craft.lost = { kind: "wing", s: w === "wingL" ? -1 : 1, t: 0 }; } }
    } else { damageCraft(craft, craft.maxHp * 0.4, at.x, at.z); craft.roll = (craft.roll || 0) + s * 0.5; }
    return false;
  }
  /* WHERE THE WHEELS CAN ROLL. The runway and its field, a road, the streets. Past that it is earth: a light aeroplane lands
     on it, a jet or an airliner sinks to its axles, slows hard, and at any speed its legs fold. */
  function paved(x, z) {
    for (const A of CBZ.airports || []) { const dx = x - A.x, dz = z - A.z; if (dx * dx + dz * dz > 6e6) continue; const c = Math.cos(A.yaw || 0), s = Math.sin(A.yaw || 0), lx = dx * c - dz * s, lz = dx * s + dz * c, L = A.runway.len / 2; if (Math.abs(lx) < L + 60 && Math.abs(lz) < (Math.abs(lx) > L - 40 ? 32 : 330)) return true; }
    const B = CBZ._militaryBase;
    if (B && x >= B.minX && x <= B.maxX && z >= B.minZ && z <= B.maxZ) return true;
    const F = CBZ.FRONTIER && CBZ.frontier;
    if (F && F.baseAt && F.baseAt(x, z) >= 0) return true;
    if (F && F.routes) { for (const r of F.routes) { const a = r[2] - r[0], b = r[3] - r[1], q = a * a + b * b || 1, t = Math.max(0, Math.min(1, ((x - r[0]) * a + (z - r[1]) * b) / q)); if (Math.hypot(x - r[0] - a * t, z - r[1] - b * t) < 11) return true; } return !!(F.townReach && F.places && F.places.some(function (p, i) { return Math.hypot(p[1] - x, p[2] - z) < 600 && F.townReach(i, x, z) < 4; })); }
    const A = CBZ.city && CBZ.city.arena; if (A && A.roads) for (const r of A.roads) { const u = r.vertical ? x - r.x : z - r.z, w = r.vertical ? z - r.z : x - r.x; if (Math.abs(u) < (r.w || 12) / 2 + 3 && Math.abs(w) < (r.len || 0) / 2 + 6) return true; } return !!(CBZ._militaryBase && CBZ._militaryBase.center && Math.hypot(x - CBZ._militaryBase.center.x, z - CBZ._militaryBase.center.z) < 500);
  }
  function rolling(craft, dt) {                                             // true: her legs have gone
    if (craft.kind === "heli" || airframeDims(craft).length < 12 || craft.slide || (craft.airspeed || 0) < 9) { craft._soft = 0; return false; } if ((craft._paveT = (craft._paveT || 0) - dt) <= 0) { craft._paveT = 0.15; craft._paved = craft._roof != null || paved(craft.pos.x, craft.pos.z); } if (craft._paved) { craft._soft = 0; return false; }
    craft._soft = (craft._soft || 0) + dt; craft.airspeed = Math.max(0, craft.airspeed - 5.5 * dt); craft.roll = Math.sin(craft._soft * 19) * 0.02; if (CBZ.shake && (craft._softS = (craft._softS || 0) - dt) <= 0) { craft._softS = 0.12; CBZ.shake(0.28); if (CBZ.cityDustKick) { try { CBZ.cityDustKick(craft.pos.x, craft.pos.y - (craft.groundOffset || 0) + 0.2, craft.pos.z, 1.1); } catch (e) {} } }
    return craft._soft > 0.7 && craft.airspeed > 24;
  }
  /* and her wheels leave three ruts there (systems/ground_marks.js), down to where she stops */
  function gearRuts(craft) {
    const M = CBZ.marks, G = CBZ.ground, p = craft.pos; if (!M || !G || craft.kind === "heli" || craft.slide) return;
    const R = craft._ruts || (craft._ruts = { p: [-1, -1, -1], x: 1e9, z: 1e9, lx: p.x, lz: p.z, soft: false, yaw: 0 }), mx = p.x - R.lx, mz = p.z - R.lz, m = Math.hypot(mx, mz);
    if (m < 0.05) return; R.lx = p.x; R.lz = p.z; if (m > 6) return; R.yaw = Math.atan2(mx, mz);
    if ((p.x - R.x) * (p.x - R.x) + (p.z - R.z) * (p.z - R.z) > 6) { R.x = p.x; R.z = p.z; const k = G.lying(G.at(p.x, p.z, p.y - (craft.groundOffset || 0))); R.soft = k !== "asphalt" && k !== "setts" && k !== "grass" && craft._roof == null; }
    if (!R.soft) { for (let i = 0; i < 3; i++) M.lift(R.p[i]); return; }
    const d = airframeDims(craft), big = d.length > 12, half = Math.max(0.9, d.length * 0.085), nose = d.length * 0.34, s = Math.sin(R.yaw), k = Math.cos(R.yaw);
    for (let i = 0; i < 3; i++) {
      const lx = i ? (i === 1 ? half : -half) : 0, lz = i ? -0.05 * d.length : nose; if (R.p[i] < 0 && (R.p[i] = M.slot(0)) < 0) continue;
      if (M.line(R.p[i], "tyre", p.x + k * lx + s * lz, NaN, p.z - s * lx + k * lz, R.yaw, big && i ? 0.6 : 0.24, big ? 2 : 1, 0, 0) == null) R.p[i] = -1;
    }
  }
  // a wing that comes down before the wheels do
  function tipLow(craft) { if (craft.kind === "heli") return 0; const d = airframeDims(craft); return Math.max(0, Math.sin(Math.abs(craft.roll || 0)) * d.span * 0.48 - d.height * (d.length < 10 ? 0.75 : 0.37)); }
  function resolveAirframeImpact(craft, from, attempted, impact) {
    if (!impact) return false;
    const speed = Math.max(craft.speed || 0, Math.hypot(craft.vx || 0, craft.vy || 0, craft.vz || 0));
    const rootT = Math.max(0, impact.t - 0.008);
    craft.pos.set(from.x + (attempted.x - from.x) * rootT,
      from.y + (attempted.y - from.y) * rootT,
      from.z + (attempted.z - from.z) * rootT);

    const catastrophic = speed >= (craft.kind === "heli" ? 15 : (craft.airClass === "airliner" ? 17 : 20));
    if (impact.otherRec && CBZ.airBreak && craft.pos.y - floorY(craft.pos.x, craft.pos.z) > 22) return airMeet(craft, impact, speed);
    if (impact.otherRec) {
      const damage = catastrophic ? 9999 : Math.max(18, speed * 3.2);
      if (impact.otherRec.civilian && CBZ.cityDamageCivilAircraft) {
        try { CBZ.cityDamageCivilAircraft(impact.otherRec, damage, impact, { byPlayer: true, collision: true }); } catch (e) {}
      } else if (CBZ.cityAircraftCollisionImpact) {
        try { CBZ.cityAircraftCollisionImpact(impact.otherRec, damage, impact); } catch (e) {}
      }
    }

    if (catastrophic) { crashCraft(craft, impact); return true; }

    // Taxi/slow contact: resolve to the time of impact, dent the airframe and
    // reflect the normal component instead of exploding for a parking bump.
    const vn = craft.vx * impact.nx + craft.vy * impact.ny + craft.vz * impact.nz;
    if (vn < 0) {
      craft.vx -= 1.35 * vn * impact.nx;
      craft.vy -= 1.15 * vn * impact.ny;
      craft.vz -= 1.35 * vn * impact.nz;
    }
    craft.vx *= 0.28; craft.vy *= 0.22; craft.vz *= 0.28;
    craft.airspeed = Math.hypot(craft.vx, craft.vz);
    craft.speed = craft.airspeed;
    craft.roll += impact.part === "left-wing" ? 0.18 : impact.part === "right-wing" ? -0.18 : 0;
    damageCraft(craft, Math.max(4, speed * 1.35));
    if (craft.hp <= 0) { crashCraft(craft, impact); return true; }
    return false;
  }

  const crashWrecks = [];
  // water: "ditch" | "crash" | null. A ditched airframe did not burn: it
  // keeps its paint and never smokes; any wreck stops smoking once the sea
  // has closed over it.
  function keepGroundCrashWreck(grp, x, z, heading, pitch, roll, belly, water) {
    if (!grp) return;
    if (water !== "ditch") charAircraftWreck(grp);
    const gy = floorY(x, z);
    grp.position.set(x, gy + Math.max(0.45, Math.min(1.4, (belly || 0.85) * 0.55)), z);
    grp.rotation.order = "YXZ";
    grp.rotation.set(Math.max(-0.32, Math.min(0.32, (pitch || 0) - 0.14)), heading || 0, (roll || 0) + 0.42);
    grp.visible = true;
    if (CBZ.unseenThin) CBZ.unseenThin(crashWrecks, 3, function (w) { return w.grp; }, function (w) { disposeGroup(w.grp); }, 5);
    crashWrecks.push({ grp: grp, x: x, y: gy + 0.55, z: z, age: 0, smokeT: 0, wet: !!water, smoke: water !== "ditch" });
  }
  function charAircraftWreck(grp) {
    if (!grp || (grp.userData && grp.userData.charred)) return;
    if (grp.userData) grp.userData.charred = true;
    grp.traverse(function (o) {
      if (!o || !o.isMesh || !o.material) return;
      const u = o.userData || {};
      const m0 = Array.isArray(o.material) ? o.material[0] : o.material;
      if (u.mk === "blur" || u.burn || u.plume || u.navLight ||
          (m0 && (m0.blending === THREE.AdditiveBlending || m0.depthWrite === false || (m0.transparent && m0.opacity < 0.55)))) {
        o.visible = false; return;
      }
      function charOne(src) {
        const m = src && src.clone ? src.clone() : src;
        if (m) {
          if (m.color && m.color.setRGB) {
            m.color.setRGB(0.09 + m.color.r * 0.08, 0.085 + m.color.g * 0.07, 0.08 + m.color.b * 0.07);
          } else if (m.color) m.color.multiplyScalar(0.18);
          if (m.emissive && m.emissive.setRGB) m.emissive.setRGB(0, 0, 0);
          else if (m.emissive) m.emissive.multiplyScalar(0.05);
          if (m.roughness != null) m.roughness = 0.96;
          if (m.metalness != null) m.metalness = Math.min(m.metalness, 0.15);
          if (m.clearcoat != null) m.clearcoat = 0;
          if (m.envMapIntensity != null) m.envMapIntensity = 0.15;
          if (m.envMap) m.envMap = null;
          if (m.map) m.map = null;
          m.transparent = false; m.opacity = 1; m.needsUpdate = true;
        }
        return m;
      }
      o.material = Array.isArray(o.material) ? o.material.map(charOne) : charOne(o.material);
    });
    if (grp.userData) {
      if (grp.userData.burn) grp.userData.burn.visible = false;
      if (grp.userData.rotorDisc) grp.userData.rotorDisc.visible = false;
    }
  }

  /* A DITCHING. Touching open water ends the flight, whatever the speed: the
     airframe swamps and goes under (world/water_float.js sinks the wreck to
     the seabed), and the sea takes the splash (world/water_impact.js).
       fast or nose-first  a crash like any other: crashCraft's strike, the
                           fireball, the lethal impact (water at 100 m/s is
                           concrete)
       slow and level      a heli settling onto the swell, a plane set down
                           near its stall speed, rolled off a quay: no
                           fireball, you are thrown clear into the water hurt
                           and swim; the hull floats a few seconds and sinks */
  function ditchCraft(craft, sink) {
    const speed = Math.hypot(craft.vx || 0, craft.vy || 0, craft.vz || 0);
    const rotor = craft.kind === "heli";
    const violent = (sink || 0) >= (rotor ? 9 : 14) || (craft.pitch || 0) < -0.45 || speed >= (rotor ? 28 : 95);
    craft.lastDitch = { sink: sink || 0, speed: speed, pitch: craft.pitch || 0, violent: violent };   // for audits
    crashCraft(craft, { x: craft.pos.x, y: seaYAt(craft.pos.x, craft.pos.z), z: craft.pos.z, water: violent ? "crash" : "ditch" });
  }
  // the kept wreck of a water crash: afloat a moment, swamping, then under
  function sinkWreck(grp, craft, water) {
    if (!grp || !CBZ.waterFloat) return;
    const d = airframeDims(craft);
    try {
      CBZ.waterFloat(grp, {
        len: d.length, beam: Math.max(1.2, Math.min(6, d.span * 0.35)), ride: 0.25,
        waterlog: water === "ditch" ? 0.2 : 0.75,
        tilt: false,              // it keeps the attitude it broke up in
        keepDead: true, kind: "wreck",
      });
    } catch (e) {}
  }

  // THE MACHINE LEAVES ITS OWNER. Its registry is told it is gone; the hull itself is city/airbreak.js's by now
  // (`own`: cut into its pieces, lying there, freed when there are too many). What it cannot take is kept as before.
  // o { x, z, water, building, speed, part, soft: whoever sat in the back is alive }
  function leaveWreck(craft, o) {
    const own = !!(CBZ.airBreak && CBZ.airBreak.owns(craft.group)), x = o.x, z = o.z, water = o.water, heavy = craft.airClass === "airliner";
    let kept = null;   // the wreck this crash leaves in the world (a water crash sinks it)
    if (craft.externalGroup && craft.sourceRec) {
      const rec = craft.sourceRec;
      rec.destroyed = true; rec.taken = true; rec.hot = false;
      rec.hijackable = false; rec.hp = 0;
      detachPropCollider(rec);
      if (rec.group && rec.group.userData) {
        rec.group.userData.craft = null;
        rec.group.userData.destroyed = true;
        rec.group.userData.hijackable = false;
        rec.group.userData.milKind = null;
        const cabin = rec.group.userData.cabin && rec.group.userData.cabin.passengerCabin;
        if (cabin) {
          cabin.state = "destroyed"; cabin.active = false;
          if (CBZ.citySpillCabin && !o.soft) {
            const gp = (rec.group && rec.group.position) || craft.pos || { x: 0, z: 0 };
            try { CBZ.citySpillCabin(cabin, gp.x, gp.z, true); } catch (e) {}
          }
        }
      }
      if (!own && water !== "ditch") charAircraftWreck(rec.group || craft.group);
      const wingTorque = o.part === "left-wing" ? 0.34 : o.part === "right-wing" ? -0.34 : 0;
      craft.roll += (heavy ? 0.28 : 0.42) + wingTorque;
      craft.pitch -= (heavy ? 0.10 : 0.18) + Math.min(0.18, o.speed * 0.002);
      setCraftRotation(craft, craft.pitch, craft.heading, craft.roll);
      if (!own && !o.building && (rec.group || craft.group)) {
        const wg = rec.group || craft.group;
        const wgy = floorY(wg.position.x, wg.position.z);
        wg.position.y = Math.max(wgy + 0.5, Math.min(wg.position.y, wgy + Math.max(0.6, (craft.belly || 1.2) * 0.6)));
        kept = wg;
      }
      if (stolenAir === craft) stolenAir = null;
    } else if (craft.worldParked) {
      if (!own && water !== "ditch") charAircraftWreck(craft.group);
      craft.roll += 0.42; craft.pitch -= 0.12;
      setCraftRotation(craft, craft.pitch, craft.heading, craft.roll);
      const gy = floorY(craft.pos.x, craft.pos.z);
      craft.pos.y = Math.max(gy + 0.4, Math.min(craft.pos.y, gy + craft.belly));
      craft.group.position.copy(craft.pos);
      if (craft.group.userData && craft.group.userData.rotorDisc) craft.group.userData.rotorDisc.visible = false;
      craft.rotorRate = 0;
      kept = craft.group;
    } else if (heli === craft) {
      const wg = heli.group;
      heli = null;
      if (!own && !o.building && wg && wg.parent) { keepGroundCrashWreck(wg, x, z, craft.heading, craft.pitch, craft.roll, craft.belly, water); kept = wg; }
      else disposeGroup(wg);
      placeHeli();
    } else if (jet === craft) {
      const wg = jet.group;
      jet = null;
      if (!own && !o.building && wg && wg.parent) { keepGroundCrashWreck(wg, x, z, craft.heading, craft.pitch, craft.roll, craft.belly, water); kept = wg; }
      else disposeGroup(wg);
      placeJet();
    } else {
      const wg = craft.group;
      if (!own && !o.building && wg && wg.parent) { keepGroundCrashWreck(wg, x, z, craft.heading, craft.pitch, craft.roll, craft.belly, water); kept = wg; }
      else disposeGroup(wg);
      if (stolenAir === craft) stolenAir = null;
    }
    if (water && kept && !own) sinkWreck(kept, craft, water);
  }

  /* DOWN WITHOUT WHEELS, or down too hard for them, but flat and not fast: no fireball. She lies on her belly and
     slides (city/airbreak.js has the body, the sparks, the furrow), he sits in her till she stands still, and then
     he is out beside her, hurt by how fast it was. A helicopter falls on its skids the same way, and its rotor goes. */
  const BELLY_MAX = { prop: 62, jet: 108, airliner: 112 };
  function bellyOk(craft, sink) {
    if (!CBZ.airBreak || craft.lost && craft.lost.kind !== "boom" || (craft.pitch || 0) < (craft.kind === "heli" ? -0.6 : -0.32) || Math.abs(craft.roll || 0) > (craft.kind === "heli" ? 0.8 : 0.55)) return false;
    return craft.kind === "heli" ? sink < 15 && craft.speed < 26 : sink < 15 && (craft.speed || 0) < (BELLY_MAX[craft.airClass] || 100);
  }
  function bellyLand(craft, sink) {
    const v = Math.hypot(craft.vx || 0, craft.vz || 0), rotor = craft.kind === "heli", hook = craft.group.userData.cabin && craft.group.userData.cabin.passengerCabin;
    CBZ.killReplay?.airImpact(craft, craft.pos, true);
    const S = CBZ.airBreak.crash(craft.group, { x: craft.pos.x, y: craft.pos.y, z: craft.pos.z, vx: craft.vx, vy: -sink, vz: craft.vz, kind: rotor ? "flat" : "belly", yaw: craft.modelYawOffset, byPlayer: true });
    if (!S) return false;
    S.carry = craft.group;                                // (whoever sits in the back slides along)
    const AI = CBZ.cityAircraftImpact; if (AI && AI.spare) { try { AI.spare(craft); } catch (e) {} }
    craft.destroyed = true; craft.hp = 0; craft.slide = S; craft.slideT = 0; craft.slideHurt = rotor ? 6 + sink * 2.6 + v * 0.5 : 5 + sink * 1.4 + v * 0.22; craft.vx = craft.vy = craft.vz = 0;
    if (CBZ.shake) { try { CBZ.shake(1); } catch (e) {} }
    if (CBZ.sfx) { try { CBZ.sfx("crash", { volume: 1 }); } catch (e) {} }
    leaveWreck(craft, { x: craft.pos.x, z: craft.pos.z, water: null, building: false, speed: v, soft: true });
    if (hook && hook.seats && hook.seats.length) evac.push({ hook: hook, S: S, i: 0, t: 1.5 });
    return true;
  }
  // those in the back: when she stands they come out by the door, one after the other; not all of them
  const evac = [];
  function stepEvac(dt) {
    for (let i = evac.length - 1; i >= 0; i--) {
      const E = evac[i]; if (E.S.freed) { evac.splice(i, 1); continue; } if (!E.S.still || (E.t -= dt) > 0) continue; E.t = 0.35;
      let a = null; while (E.i < E.hook.seats.length && !a) { a = E.hook.seats[E.i++].occupant; if (a && (a === CBZ.player || !a.group)) a = null; } if (!a) { evac.splice(i, 1); continue; }
      const dead = a.dead || (E.i * 7919 % 100) < 14; if (CBZ.cityUnseat) { try { CBZ.cityUnseat(a, { state: a.dead ? "dead" : "walk", keepPose: dead }); } catch (e) {} } if (dead && !a.dead && CBZ.cityKillPed) { try { CBZ.cityKillPed(a, { fromX: E.S.x, fromZ: E.S.z, force: 2, byPlayer: true }, "plane crash"); } catch (e) {} } else if (!a.dead) a.alarmed = 12;
    }
  }
  function slideStep(craft, dt) {
    const P = CBZ.player, S = craft.slide, p = S.whole || S.main; if (P.dead) { P.driving = false; P._aircraft = null; return; }
    if (p && !p.dead) { craft.pos.copy(p.g.position); craft.speed = Math.hypot(p.v.x, p.v.z); if (p.rammed && !craft.rammed) { craft.rammed = true; if (CBZ.cityHurtPlayer) { try { CBZ.cityHurtPlayer(Math.round(12 + craft.slideHurt), craft.pos.x, craft.pos.z, craft.kind === "heli" ? "helicopter crash" : "plane crash", false, null, false); } catch (e) {} } if (CBZ.shake) CBZ.shake(1.2); if (P.dead) { P.driving = false; P._aircraft = null; return; } } if (craft.speed > 3 && CBZ.shake && (craft.slideSh = (craft.slideSh || 0) - dt) <= 0) { craft.slideSh = 0.12; CBZ.shake(Math.min(0.5, 0.08 + craft.speed * 0.006)); } }
    P.pos.copy(craft.pos); P.speed = craft.speed; P.vy = 0; P.grounded = false; if (CBZ.playerChar && CBZ.playerChar.group) { CBZ.playerChar.group.position.copy(P.pos); CBZ.playerChar.group.visible = false; }
    if (S.still) craft.slideT += dt; if (craft.slideT > 1.1 || S.freed) leaveSlide(craft); hideHud();
  }
  function leaveSlide(craft) {
    const P = CBZ.player, S = craft.slide, p = S.whole || S.main, h = p && !p.dead ? new THREE.Euler().setFromQuaternion(p.g.quaternion, "YXZ").y : craft.heading, w = p ? Math.max(1.4, Math.min(p.R.f / 2, p.h.x)) : 1.4; let bx = craft.pos.x, bz = craft.pos.z;
    // beside the cabin, ahead of the wing, on whichever side is free
    const L = p ? p.R.L * 0.28 : 2; for (let i = 0; i < 6; i++) { const s = i & 1 ? 1 : -1, d = w + 1.3 + (i >> 1) * 1.6, x = craft.pos.x + Math.sin(h) * L - Math.cos(h) * d * s, z = craft.pos.z + Math.cos(h) * L + Math.sin(h) * d * s; bx = x; bz = z; const near = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, 0.4, []) : []; if (!near.some(function (c) { return x > c.minX - 0.4 && x < c.maxX + 0.4 && z > c.minZ - 0.4 && z < c.maxZ + 0.4 && (c.y1 == null || c.y1 > craft.pos.y - 1); })) break; }
    P.driving = false; P._aircraft = null; const top = CBZ.surfaceTopAt ? CBZ.surfaceTopAt(bx, bz, craft.pos.y + 0.5, 0) : 0; P.pos.set(bx, Math.max(floorY(bx, bz), top), bz); P.vy = 0; P.grounded = true; if (CBZ.bodyTeleported) { try { CBZ.bodyTeleported(P); } catch (e) {} }
    if (CBZ.playerChar && CBZ.playerChar.group) { CBZ.playerChar.group.visible = true; CBZ.playerChar.group.position.copy(P.pos); }
    if (CBZ.cityHurtPlayer) { try { CBZ.cityHurtPlayer(Math.round(Math.min(72, craft.slideHurt)), craft.pos.x, craft.pos.z, craft.kind === "heli" ? "helicopter crash" : "plane crash", false, null, false); } catch (e) {} }
  }

  // The fireball ending. An adopted external airframe becomes a persistent,
  // non-boardable wreck; it must never ride the normal F-exit path because that
  // path deliberately restores a pristine parked aircraft and its collider.
  function crashCraft(craft, impact) {
    if (!craft || craft.destroyed) return;
    // "ditch" | "crash" from ditchCraft, else a crash on land or into a wall
    const water = impact && impact.water ? impact.water : null;
    const preVx = craft.vx || 0, preVy = craft.vy || 0, preVz = craft.vz || 0;
    const impactSpeed = Math.max(craft.speed || 0, Math.hypot(preVx, preVy, preVz));
    craft.destroyed = true;
    const x = impact && impact.x != null ? impact.x : craft.pos.x;
    const y = impact && impact.y != null ? impact.y : craft.pos.y;
    const z = impact && impact.z != null ? impact.z : craft.pos.z;
    CBZ.killReplay?.airImpact(craft, {x, y, z}, water === "ditch");
    const heavy = craft.airClass === "airliner";
    // WHAT WAS HIT is the building at the contact point, not the collider the
    // sweep met first: a tower is storey-high wall pieces and 1.3 m slabs, and
    // a slab under the old "taller than 2.5 m" bar turned a strike on the
    // 30th floor into a crash on open ground. city/aircraftimpact.js
    // buildingAt answers it from the buildings themselves (Gang City records
    // and lots, the island's buildings).
    const AI = CBZ.cityAircraftImpact;
    const touched = impact && (impact.collider || impact.record) && !(impact.collider && aircraftColliderRef(impact.collider));
    const where = touched && AI && AI.buildingAt ? AI.buildingAt(x, y, z, { rec: impact.record || null, lot: impact.lot || null }) : null;
    const buildingHit = !!where || !!(touched && (impact.record ||
      ((impact.collider.y1 == null ? 18 : impact.collider.y1) - (impact.collider.y0 || 0)) > 2.5));
    // what was hit, for city/aircraftimpact.js's building strike (the blast
    // below is what it claims; a far-building RECORD has no collider for it
    // to find on its own)
    if (impact && (impact.collider || impact.record)) craft._airHit = { x: x, y: y, z: z, nx: impact.nx, nz: impact.nz, collider: impact.collider || null,
      rec: (where && where.rec) || impact.record || null, lot: (where && where.lot) || impact.lot || null,
      isle: (where && where.isle) || null, building: buildingHit };
    const major = buildingHit && impactSpeed >= (heavy ? 24 : 30);
    const power = heavy ? 3.2 : 2.4, radius = heavy ? 18 : 13;
    /* ONE STRIKE, ONE PATH. The crash is city/aircraftimpact.js's: it prices
       the airframe's mass and speed through the ordnance bus ONCE (the
       fireball, the people it reaches, the glass, the ledger at the struck
       storey, the collapse engine's hole, the fire, the ejecta, the airframe
       breaking up). The crash used to fire its own airstrike blast first,
       which charged the building through the blast chain before the strike
       priced it again: two hits for one plane. Off the city the strike
       detonates through that mode's own blast route. Only a contact the
       strike does not price (a slow bump under the strike speed, or no
       impact module on the page) keeps the plain blast. */
    let struck = null;
    if (water && CBZ.waterHit) {
      try {
        CBZ.waterHit(x, y, z, { kind: "vehicle", mass: heavy ? 72000 : craft.kind === "heli" ? 5200 : 12000,
          speed: Math.max(6, impactSpeed), vx: preVx, vz: preVz, src: craft.group || null });
      } catch (e) {}
    }
    // a ditching is a splash, not a fireball: no strike, no blast, and the
    // impact tracker is told so (its safety net would price one regardless)
    if (water === "ditch" && AI && AI.spare) { try { AI.spare(craft); } catch (e) {} }
    if (water === "ditch" && CBZ.airFire && craft.kind !== "heli") { const w = airframeDims(craft), h = Math.hypot(preVx, preVz) || 1; CBZ.airFire.water({ x: x, z: z, dx: preVx / h, dz: preVz / h, v: impactSpeed, sink: -preVy, span: w.span, cls: w.length > 24 ? "airliner" : w.length > 12 ? "jet" : "small", soft: true }); }
    if (water === "ditch" && CBZ.airBreak) { try { CBZ.airBreak.crash(craft.group, { x: x, y: y, z: z, vx: preVx, vy: preVy, vz: preVz, kind: "ditch", yaw: craft.modelYawOffset, byPlayer: true }); } catch (e) {} }
    if (water !== "ditch" && AI && CBZ.cityAircraftStrike) {
      try {
        struck = CBZ.cityAircraftStrike(craft, craft._airHit || { x: x, y: y, z: z, nx: impact && impact.nx, nz: impact && impact.nz },
          { group: craft.group, vx: craft.vx, vy: craft.vy, vz: craft.vz, speed: impactSpeed,
            heading: craft.heading, byPlayer: true, own: true, heli: craft.kind === "heli", entryDrawn: false });
      } catch (e) { struck = null; }
    }
    if (water !== "ditch" && (!struck || !struck.strike)) {
      // outside Gang City the crash is the shared ordnance bus's blast
      // (systems/impactbus.js -> modecaps.js): it hurts whoever stands there
      // through THAT mode's own damage path, never the city's
      if (g.mode !== "city" && CBZ.detonate) { try { CBZ.detonate(x, y, z, "missile", { scale: heavy ? 1.3 : 0.7 }); } catch (e) {} }
      else if (CBZ.cityAirstrikeExplosion) { try { CBZ.cityAirstrikeExplosion(x, z, { power, radius, byPlayer: true, y }); } catch (e) {} }
      else if (CBZ.cityExplosion) { try { CBZ.cityExplosion(x, z, { power: heavy ? 2.7 : 2.0, radius: heavy ? 15 : 10, byPlayer: true, y }); } catch (e) {} }
    }
    const runAfterCrash = water === "ditch" ? function () {} : function () {
      if (buildingHit && impactSpeed > 16 && CBZ.cityReportMajorIncident) {
        try { CBZ.cityReportMajorIncident(x, y, z, { kind: "aircraft-building-impact", severity: Math.min(2.5, (heavy ? 1.15 : 0.8) + impactSpeed / 70) }); } catch (e) {}
      }
      if (CBZ.cityCrashSmoke) {
        try {
          CBZ.cityCrashSmoke(x, y, z); CBZ.cityCrashSmoke(x - 1.2, y + 0.5, z + 0.8);
          if (heavy) CBZ.cityCrashSmoke(x + 2.4, y + 1.1, z - 1.6);
        } catch (e) {}
      }
    };
    if (CBZ.isMobileDevice && CBZ.impact && CBZ.impact.later) {
      CBZ.impact.later("air.incident", runAfterCrash);
    } else {
      runAfterCrash();
    }
    if (major && CBZ.cityCrime) {
      try { CBZ.cityCrime(260, { type: "catastrophic-aircraft-impact", x: x, z: z, instant: true }); } catch (e) {}
      if (CBZ.cityForceStars) { try { CBZ.cityForceStars(5); } catch (e) {} }
    }
    if (CBZ.shake) { try { CBZ.shake(heavy ? 1.8 : 1.2); } catch (e) {} }
    craft.hp = 0;
    craft.vx = craft.vy = craft.vz = 0;

    const P = CBZ.player;
    if (P && P._aircraft === craft) {
      P.driving = false; P._aircraft = null;
      // NEVER teleport the pilot straight down to the ground standing upright!
      // Release them at the REAL crash altitude just outside the hull/wall with
      // physical crash momentum: lethal high-speed crashes launch a real ragdoll
      // from the crash point, and survivable/invuln crashes throw the character
      // airborne & tumbling to hit the ground and knock down.
      let bx = Math.cos(craft.heading), bz = -Math.sin(craft.heading);
      if (impact && (impact.nx || impact.nz)) {
        const nl = Math.hypot(impact.nx, impact.nz) || 1;
        bx = impact.nx / nl; bz = impact.nz / nl;
      }
      const side = buildingHit ? 2.4 : (heavy ? 5.0 : 2.8);
      const px = x + bx * side;
      const pz = z + bz * side;
      const gy = floorY(px, pz);
      const py = Math.max(gy + 0.45, Math.min(craft.pos.y, y) + 0.45);
      P.pos.set(px, py, pz);
      P.grounded = false;
      // a ditching throws you clear into the water, not across it
      const fk = water === "ditch" ? 0.35 : 1;
      const flingVx = Math.max(-22, Math.min(22, (preVx * 0.25 + bx * (5.5 + Math.min(9.5, impactSpeed * 0.14))) * fk));
      const flingVz = Math.max(-22, Math.min(22, (preVz * 0.25 + bz * (5.5 + Math.min(9.5, impactSpeed * 0.14))) * fk));
      const flingVy = water === "ditch" ? 2.4 : Math.max(3.2, Math.min(12.5, 4.2 + Math.min(6.0, impactSpeed * 0.08)));
      P.vy = flingVy;
      if (CBZ.bodyTeleported) { try { CBZ.bodyTeleported(P); } catch (e) {} }
      if (CBZ.playerChar && CBZ.playerChar.group) {
        CBZ.playerChar.group.visible = true;
        CBZ.playerChar.group.position.copy(P.pos);
      }
      const crashCause = craft.kind === "heli" ? "helicopter crash" : "plane crash";
      // a ditching hurts (the belt, the canopy, the cold) but is survivable
      const crashDmg = water === "ditch" ? Math.min(55, Math.round(12 + impactSpeed * 0.4))
        : (impactSpeed >= 18 || (buildingHit && impactSpeed >= 14)) ? 9999 : Math.round(28 + impactSpeed * 2.6);
      if (CBZ.cityHurtPlayer && !P.dead) {
        try { CBZ.cityHurtPlayer(crashDmg, x, z, crashCause, false, null, false); } catch (e) {}
      }
      if (P.dead) {
        crashView(x, y, z, heavy);
        // Feed real crash velocity into the death ragdoll / fling so the body flies
        // out of the burning aircraft instead of standing on the sidewalk!
        if (CBZ.ragdollVelocity && CBZ.city && CBZ.city.playerActor) {
          try { CBZ.ragdollVelocity(CBZ.city.playerActor, flingVx, flingVy, flingVz); } catch (e) {}
        }
        if (P._death && !P._death.landed) {
          P._death.vx = flingVx; P._death.vy = flingVy; P._death.vz = flingVz;
        }
      } else {
        // Survived (low-speed impact, armor, or invuln): physically throw the
        // character airborne and tumbling into a knockdown — NEVER standing still!
        if (!P._phys) P._phys = { air: false, vx: 0, vy: 0, vz: 0, spin: 0, down: 0, kx: 0, kz: 0, fl: 0 };
        P._phys.air = true;
        P._phys.vx = flingVx;
        P._phys.vy = flingVy;
        P._phys.vz = flingVz;
        P._phys.spin = 6.5;
        P._phys.down = Math.max(P._phys.down || 0, 1.8);
      }
    }

    leaveWreck(craft, { x: x, z: z, water: water, building: buildingHit, speed: impactSpeed, part: impact && impact.part });
  }
  // Shared crash entry for disasters/tests and other city systems: it always
  // routes through the same persistent-wreck transition as a physical impact.
  CBZ.cityCrashPlayerAircraft = function (impact) {
    const craft = _aircraftFlying();
    if (!craft || craft.destroyed) return false;
    crashCraft(craft, impact || { x: craft.pos.x, y: craft.pos.y, z: craft.pos.z });
    return true;
  };

  // ---- FIXED WING: F-22, stolen jets, airliners, prop planes, the B-2. The
  // dynamics are CBZ.aeroPhysics.planeStep; this reads the controls.
  //   keyboard  W/S stick fore/aft (S pulls the nose up), A/D roll (bank to
  //             turn), Q/E rudder, Space/Shift throttle up, Ctrl down (and the
  //             wheel brakes on the runway)
  //   touch     the stick is the joystick, ANALOG (CBZ.touchStickAxis): push
  //             forward = nose down, pull back = nose up, sideways = bank.
  //             It used to fly through the WASD switches it also writes: full
  //             roll or nothing past a 0.28 dead band, so a slightly crooked
  //             pull held a full bank and the plane went round in circles.
  //             THR +/- pills hold Space/Ctrl. No rudder pills: the bank
  //             turns it, and on the runway the same push steers the wheel.
  // the angle between the nose and where she really goes, degrees, + = the nose above the path
  function angleOfAttack(craft) {
    const v = Math.hypot(craft.vx, craft.vy, craft.vz); if (craft.onGround || v < 5 || craft.hover) return 0;
    const cp = Math.cos(craft.pitch), sp = Math.sin(craft.pitch), along = craft.vx * Math.sin(craft.heading) + craft.vz * Math.cos(craft.heading);
    return Math.atan2(along * sp - craft.vy * cp, along * cp + craft.vy * sp) * 180 / Math.PI;
  }
  const _wingIn = { pitch: 0, roll: 0, yaw: 0, thr: 0 };
  const _wingEnv = { onGround: false, agl: 0, authority: 1, groundMul: 1 };
  function flyWing(craft, dt) {
    const k = CBZ.keys || {};
    const A = CBZ.aeroPhysics;
    const C = WING_V2[craft.flightProfile || craft.airClass] || WING_V2.jet;
    const hold = craft.flightProfile === "cargo" && craft.sourceRec?.hold?._hold;
    craft.load = hold ? payloadRatio(hold) : 0;
    const ramp = hold && hold.ramp ? hold.rampT : 0;
    if (craft.airspeed == null) craft.airspeed = craft.speed || 0;
    craft.perfVmax = C.vmax;   // published for the derived airspeed gauge (touch dial)

    // ground state off the cached landing surface (terrain or rooftop) —
    // measured against the craft's REST height (owned craft park GROUND_PAD
    // above the floor, so a raw belly-AGL test would never read "down")
    const gy = floorY(craft.pos.x, craft.pos.z);
    const surfY = craft._roof == null ? gy : Math.max(gy, craft._roof);
    const restY = surfY + (craft.groundOffset != null ? craft.groundOffset : craft.belly + GROUND_PAD);
    const agl = Math.max(0, craft.pos.y - restY);
    craft.onGround = agl < 0.3;
    // a plane handed over in the air (airborne starts, a bomber's first frame)
    // gets the throttle that holds the speed it already has, not idle
    if (craft.thr == null) {
      const rated = Math.min(1, C.dragK * (1 + ramp * .5) * craft.airspeed ** 2 / C.thrust);
      // Inverse of the dry/afterburner power curve for a level start.
      craft.thr = craft.onGround ? 0 : craft.hover ? 9.81 / C.thrust : !C.burner ? rated :
        rated <= 1 - C.burner ? .88 * rated / (1 - C.burner) : 1 - .12 * (1 - rated) / C.burner;
    }

    const inp = _wingIn;
    const ax = CBZ.touchStickAxis ? CBZ.touchStickAxis() : null;
    if (ax) {
      inp.pitch = -stickShape(ax.y);
      inp.roll = stickShape(ax.x);
      // A thumb halfway across the pad used to command just 35% bank.
      // Give it 55%, retaining the small dead zone and the full-stick limit.
      // Keep the existing nosewheel, hover and transition response.
      if (!craft.onGround && !craft.hover && !(craft.vector > .001)) {
        inp.roll *= 1 + .88 * (1 - Math.abs(inp.roll));
      }
    } else {
      inp.pitch = (k["s"] ? 1 : 0) - (k["w"] ? 1 : 0);
      inp.roll = (k["d"] ? 1 : 0) - (k["a"] ? 1 : 0);
    }
    inp.yaw = (k["e"] ? 1 : 0) - (k["q"] ? 1 : 0);
    inp.thr = ((k[" "] || k["shift"]) ? 1 : 0) - (k["control"] ? 1 : 0);
    // ONE THUMB FLIES, THE OTHER FIRES: nobody has a third for the throttle. In a fight,
    // on glass, hands off the power buttons, the engine keeps the speed that turns best
    // while you turn and gives everything when you do not.
    if (ax && !craft.hover && !inp.thr && fighter(craft) && !craft.onGround && CBZ.cityInDogfight()) { const hard = Math.abs(inp.roll) > 0.55, v = craft.airspeed || 0; inp.thr = hard ? (v > C.corner + 35 ? -1 : v < C.corner + 5 ? 1 : 0) : (craft.thr < 0.98 ? 1 : 0); if (hard && v > C.corner + 35 && craft.thr < 0.12) inp.thr = 0; }

    /* NOTHING LEFT: the engine is gone. No thrust, a fire, half a hand on the stick: you
       bring it down somewhere or you jump. (It flew on for a minute and a half and
       climbed 500 m with no health at all: the film of 2026-12-22.) */
    const dead = craft.maxHp > 0 && craft.hp <= 0;
    if (dead) { inp.thr = 0; craft.thr = Math.max(0, craft.thr - dt * 0.9); if (inp.pitch > 0) inp.pitch *= 0.5; if (!craft.told) { craft.told = true; if (CBZ.city && CBZ.city.note) CBZ.city.note("The engine is gone. Bring her down or " + (CBZ.airEjects(craft) ? "eject." : "jump."), 5); } } else craft.told = craft.told && craft.hp <= 0;
    const env = _wingEnv;
    const E = CBZ.airBreak ? CBZ.airBreak.effects(craft, dt) : null;
    env.onGround = craft.onGround; env.agl = agl; env.authority = controlAuthority(craft) * (E ? E.auth : 1); env.dead = dead;
    env.load = craft.load; env.ramp = ramp;
    // the lever asks, the engines answer (dry tanks: no thrust, the stick is whole, she glides)
    const rate = C.burner ? Math.min(1, craft.thr / .88) : craft.thr, En = enginesStep(craft, dt, rate);
    env.dead = dead || En.out && En.power < .05;
    env.thrustMul = (E ? E.thrust : 1) * En.power; env.yawPull = E ? E.yaw : 0; env.rollPull = E ? E.roll : 0; env.shake = E ? E.shake : 0; env.glide = env.dead ? 0.085 : E ? (1 - E.thrust) * 0.05 : 0;
    env.groundMul = (A && !craft.onGround && agl < C.span * 1.25) ? A.groundEffectMul(agl, C.span) : 1;
    if (!A || !A.planeStep) return;
    A.planeStep(craft, inp, dt, env, C);
    craft.speed = craft.airspeed; gunTick(craft, dt);
    craft.aoa = angleOfAttack(craft);

    // engine visuals: burner glow + throttle-driven plume
    const ud = craft.group.userData;
    // Legacy plume hooks must go cold too. Bypass every civilian nacelle.
    if (!ud.unitDrive && (ud.burn || ud.plume)) {
      const burn = craft.afterburner || 0;
      craft.rotorSpin += dt * 24;
      if (ud.burn) { ud.burn.visible = burn > 0; ud.burn.scale.z = burn * (1.4 + Math.sin(craft.rotorSpin) * .12); }
      powerJetPlumes(ud, burn, craft.rotorSpin, 1.55, .92);
    }
    // legacy throttle field kept in the old m/s scale for HUD/exit paths
    craft.throttle = JET_MIN + craft.thr * (JET_MAX - JET_MIN);
  }

  // ---- V2 HELICOPTER. The dynamics are CBZ.aeroPhysics.heliStep (pure, so a
  // node check can fly it); this reads the controls and the world around it.
  //   keyboard  W/S cyclic fore/aft, A/D lateral cyclic (slide at the hover,
  //             bank-and-turn at speed, the planes' A/D), Q/E pedals (nose
  //             turns in place, the planes' rudder keys), Space/Shift up,
  //             Ctrl down
  //   touch     the stick is the cyclic, ANALOG (CBZ.touchStickAxis), never
  //             the WASD switches it also writes; its sideways push is the
  //             pedals at the hover and the lateral cyclic at speed (below)
  const STICK_DEAD = 0.12;   // the touch stick's own dead zone (planes share it)
  function stickShape(v) {
    const a = Math.abs(v);
    if (a <= STICK_DEAD) return 0;
    const n = Math.min(1, (a - STICK_DEAD) / (1 - STICK_DEAD));
    // fine near the middle, full at the rim. It was n^1.6, which left half a
    // push at a quarter of the rate: a phone thumb never reaches the rim, so
    // the plane felt asleep. n^1.25 keeps the fine centre and answers a half push.
    return Math.sign(v) * Math.pow(n, 1.25);
  }
  const _heliIn = { cycF: 0, cycR: 0, pedal: 0, coll: 0 };
  const _heliEnv = { top: 0, vlift: 0, authority: 1, onGround: false, autorotating: false, sink: 0 };
  function flyHeliV2(craft, dt) {
    if (craft._auto) { autoStep(craft, dt); return; }         // you are in the back: the pilot flies
    const k = CBZ.keys || {};

    const inp = _heliIn;
    const ax = CBZ.touchStickAxis ? CBZ.touchStickAxis() : null;
    inp.pedal = (k["q"] ? 1 : 0) - (k["e"] ? 1 : 0);
    if (ax) {
      /* ONE STICK STEERS (touch has no pedal buttons, systems/touch_layout.js
         DECK_SIZE): at the hover the sideways push is the PEDALS, the nose
         turns in place to aim; at speed it is the lateral cyclic, which
         banks into the turn. The hand-over is heliStep's own cruise law
         (forward speed 4 -> 14 m/s), so the two never fight. */
      const side = stickShape(ax.x);
      const vf = craft.vx * Math.sin(craft.heading || 0) + craft.vz * Math.cos(craft.heading || 0);
      const t = Math.max(0, Math.min(1, (vf - 4) / 10)), cruise = t * t * (3 - 2 * t);
      inp.cycF = stickShape(ax.y);
      inp.cycR = side * cruise;
      inp.pedal = Math.max(-1, Math.min(1, inp.pedal - side * (1 - cruise)));
    } else {
      inp.cycF = (k["w"] ? 1 : 0) - (k["s"] ? 1 : 0);
      inp.cycR = (k["d"] ? 1 : 0) - (k["a"] ? 1 : 0);
    }
    inp.coll = ((k[" "] || k["shift"]) ? 1 : 0) - (k["control"] ? 1 : 0);
    heliPhysics(craft, inp, dt);
  }
  // ONE HELICOPTER STEP for whoever holds the controls: the player's keys
  // (above) or a pilot flying your bird in to you (the ferry, below). The
  // same envelope, ground effect, ETL, rotor and attitude either way.
  function heliPhysics(craft, inp, dt) {
    const A = CBZ.aeroPhysics;
    const E = CBZ.airBreak ? CBZ.airBreak.effects(craft, dt) : null, authority = controlAuthority(craft) * (E ? E.auth : 1);
    const row = ROTOR[craft.flightProfile];
    craft.perfVmax = rotorTop(craft);
    if (craft.rotorRate == null) craft.rotorRate = craft.onGround ? 0 : 30;
    const load = rotorLoad(craft), En = enginesStep(craft, dt, load);
    craft.autorotating = !!craft._noPilot || En.out || !!E && E.thrust <= 0 || (craft.maxHp > 0 && (craft.hp / craft.maxHp) <= AUTOROTATE_AT);
    En.torque += ((craft.autorotating ? 0 : load * En.power) - En.torque) * (1 - Math.exp(-dt / .35));

    // ETL + ground effect feed the collective's authority (rooftop-aware AGL,
    // measured against the skids' REST height)
    const baseY = floorY(craft.pos.x, craft.pos.z);
    const groundY = craft._roof == null ? baseY : Math.max(baseY, craft._roof);
    const restY = groundY + (craft.groundOffset != null ? craft.groundOffset : craft.belly + GROUND_PAD);
    const agl = Math.max(0, craft.pos.y - restY);
    craft.onGround = agl < 0.3;
    let etl = 1, groundMul = 1;
    if (A) {
      const fwd = craft.vx * Math.sin(craft.heading) + craft.vz * Math.cos(craft.heading);
      groundMul = A.groundEffectMul(agl, row ? row.span : HELI_SPAN);
      etl = A.etlMul(Math.max(0, fwd), HELI_ETL_LO, HELI_ETL_HI);
    }
    const env = _heliEnv;
    env.top = craft.perfVmax; env.authority = authority; env.onGround = craft.onGround;
    env.response = row ? row.response : 1;
    env.vlift = (row ? row.lift : HELI_VLIFT) * authority * (etl + (groundMul - 1) * 0.6);
    env.vlift *= E ? 0.35 + 0.65 * E.thrust : 1; env.spin = E ? E.spin : 0; env.noTail = !!(craft.wnd && craft.wnd.noTail);
    // Low-speed collective assist lets a held phone button set the skids
    // down. Fast approaches and engine-out flares still need pilot input.
    if (inp.coll < 0 && !craft._auto && !craft._ferry && !craft.autorotating) {
      const excess = Math.max(0, craft.speed - 6);
      env.vlift = Math.min(env.vlift, 1.65 + 0.68 * agl + 0.6 * excess);
    }
    if (inp.coll > 0) env.vlift *= (0.4 + 0.6 * Math.min(1, craft.rotorRate / 27)) * Math.min(1, (craft.rotorRate / 9) ** 2);      // (a disc that hardly turns lifts nothing)
    env.autorotating = craft.autorotating;
    if (craft.autorotating) {
      // engine out: capped sink, collective near the deck flares it off
      const flareT = agl < FLARE_HEIGHT ? 1 - agl / FLARE_HEIGHT : 0;
      env.sink = -AUTOROTATE_SINK + flareT * (AUTOROTATE_SINK - FLARE_SINK) * Math.max(0, inp.coll);
    }
    if (!A || !A.heliStep) return;
    /* THE AIR MASS MOVES. heliStep flies the craft through the AIR: its
       velocity is what the cyclic and collective ask of the rotor relative
       to the air around it. A world with weather (the disaster island's
       hurricane and tornado, world/island_vehicles.js) writes the air's own
       velocity on the craft (windX/windZ/windY, m/s) and the ground track is
       air velocity + wind, exactly as for a real helicopter: hover in a
       40 m/s wind and you are carried 40 m/s downwind unless you fly into
       it. Skids on the ground hold (friction), so a parked or landed craft
       is not blown about here; nothing written = still air = unchanged. */
    craft.vx -= craft._windAppliedX || 0; craft.vz -= craft._windAppliedZ || 0; craft.vy -= craft._windAppliedY || 0;
    A.heliStep(craft, inp, dt, env);
    const wOn = !craft.onGround || (craft.windY || 0) > 2;
    craft._windAppliedX = wOn ? (craft.windX || 0) : 0;
    craft._windAppliedZ = wOn ? (craft.windZ || 0) : 0;
    craft._windAppliedY = wOn ? (craft.windY || 0) : 0;
    craft.vx += craft._windAppliedX; craft.vz += craft._windAppliedZ; craft.vy += craft._windAppliedY;

    // rotor spin-up/down: the commanded rate is eased, so lifting off from
    // cold visibly winds the disc up and settling down lets it sigh back
    const busy = inp.coll || inp.cycF || inp.cycR || inp.pedal;
    // (engines out on the ground: nothing drives it and it stops; in the air the wind does)
    const wantRate = craft.autorotating ? (craft.onGround && En.out ? 0 : 18) : (craft.onGround && !busy ? 10 : 30) * (craft.onGround ? En.power : 1);
    craft.rotorRate += (wantRate - craft.rotorRate) * (1 - Math.exp(-dt * env.response * (wantRate > craft.rotorRate ? 1.65 : 0.9)));
    spinRotors(craft, dt, craft.rotorRate);
    craft.speed = Math.hypot(craft.vx, craft.vz);
    craft.airspeed = Math.hypot(craft.vx - craft._windAppliedX, craft.vz - craft._windAppliedZ);
    craft.aoa = 0; craft.stalled = false;
    // Drive both the lever and the engine displays from the commanded
    // collective. A trimmed hover takes power even with the buttons released.
    craft.collective = Math.max(0, Math.min(1, craft.onGround && inp.coll <= 0 ? 0 : 0.5 + 0.5 * inp.coll));
  }

  // ---- V2 integrator: rooftop-aware ground clamp, wall strikes, touchdown
  // judgement (slam/nose-first = crash), gear + prop-spin animation hooks ----
  // INTO THE TREETOPS: they break, and so does what flies into them. A light aeroplane does not come out the other side.
  function treetops(craft, dt) {
    if (!CBZ.treesStruck || craft.onGround || (craft._treeT = (craft._treeT || 0) - dt) > 0) return; const v = Math.hypot(craft.vx || 0, craft.vy || 0, craft.vz || 0), up = craft.pos.y - floorY(craft.pos.x, craft.pos.z); if (v < 8 || up > 32) { craft._treeT = 0.08; return; }
    craft._treeT = Math.max(0.03, Math.min(0.1, 4 / v)); const D = airframeDims(craft), l = Math.hypot(craft.vx, craft.vz) || 1, heli = craft.kind === "heli", n = CBZ.treesStruck({ x: craft.pos.x, z: craft.pos.z, r: Math.max(2, D.span * 0.42), low: craft.pos.y - (heli ? 0.4 : 0.2), top: craft.pos.y + D.height, dx: craft.vx / l, dz: craft.vz / l, v: v, most: 5 });
    if (!n) return; damageCraft(craft, Math.min(150, n * v * v * 0.012 * (craft.airClass === "airliner" ? 0.35 : craft.airClass === "jet" ? 0.8 : 1.3)), craft.pos.x + Math.sin(craft.heading) * 9, craft.pos.z + Math.cos(craft.heading) * 9);
    const k = Math.max(0.55, 1 - n * (craft.airClass === "airliner" ? 0.02 : 0.09)); craft.vx *= k; craft.vz *= k; if (craft.airspeed) craft.airspeed *= k; craft.roll += (Math.random() - 0.5) * 0.35 * Math.min(2, n);
  }
  function lookAhead(craft) {
    const S = CBZ.structure, v = Math.hypot(craft.vx || 0, craft.vy || 0, craft.vz || 0) || 1, d = airframeDims(craft); if (!S) return;
    try {
      if (S.airAhead) { S.airAhead(craft.pos.x, craft.pos.y + d.height * 0.3, craft.pos.z, craft.vx / v, (craft.vy || 0) / v, craft.vz / v, { v: v, span: d.span, fus: d.fuselage, roll: craft.roll || 0 }); return; }
      const A = CBZ.airspace, C = CBZ.collapse; if (!A || !C || !C.prepare || !S.lotAt) return; const k = 3, h = A.sweep(craft.pos.x, craft.pos.y, craft.pos.z, craft.pos.x + craft.vx * k, craft.pos.y + (craft.vy || 0) * k, craft.pos.z + craft.vz * k, 2); if (!h) return; const L = h.lot || h.rec && h.rec.lot || S.lotAt(h.x, h.z, 3); if (L && L.building) C.prepare(L.building, h.y, 6);
    } catch (e) {}
  }
  function integrateV2(craft, dt) {
    // (down is what the wheels say, not the last 0.3 m of air: a plane that came down at nineteen metres a second was "on the ground" one frame early and had simply landed)
    const wasAir = craft.kind === "heli" ? !craft.onGround : !craft._down; if (wasAir && (craft.vy || 0) < 0 && !craft.onGround) craft._fallV = craft.vy;
    const sweepFrom = craft._sweepFrom || (craft._sweepFrom = new THREE.Vector3());
    const attempted = craft._sweepAttempt || (craft._sweepAttempt = new THREE.Vector3());
    sweepFrom.copy(craft.pos);
    if (craft.travelX != null) {
      craft.pos.x += (craft.travelX + (craft._windAppliedX || 0)) * dt;
      craft.pos.y += (craft.travelY + (craft._windAppliedY || 0)) * dt;
      craft.pos.z += (craft.travelZ + (craft._windAppliedZ || 0)) * dt;
      craft.travelX = null;
    } else {
      // A breakup or disabled craft has its own instantaneous velocity.
      craft.pos.x += craft.vx * dt; craft.pos.y += craft.vy * dt; craft.pos.z += craft.vz * dt;
    }
    attempted.copy(craft.pos);
    treetops(craft, dt);
    const airframeHit = sweptAirframeImpact(craft, sweepFrom, attempted);
    if (airframeHit && craft._auto) pilotStops(craft._auto, craft, sweepFrom, airframeHit);
    else if (airframeHit && resolveAirframeImpact(craft, sweepFrom, attempted, airframeHit)) return;
    // landing surface: terrain OR the roof / deck under us, every frame (the
    // query is a grid lookup now), swept from the higher of the two bellies
    craft._roof = roofUnder(craft, Math.max(sweepFrom.y, craft.pos.y) - restOf(craft));
    const gy = floorY(craft.pos.x, craft.pos.z);
    const surfY = craft._roof == null ? gy : Math.max(gy, craft._roof);
    const minY = surfY + (craft.groundOffset != null ? craft.groundOffset : craft.belly + GROUND_PAD);
    // the same 0.3 m band flyWing/flyHeliV2 call "down": a gentle let-down
    // never dips below minY, the flight model just settles it there
    if (craft.pos.y < minY + 0.3 && craft._roof == null && openWaterAt(craft.pos.x, craft.pos.z)) {
      ditchCraft(craft, -(craft.vy || 0));
      return;
    }
    if (craft.kind !== "heli" && craft.pos.y > minY + 1.2) craft._down = false;
    if (craft.pos.y < minY || wasAir && craft.kind !== "heli" && craft.pos.y < minY + 0.3) {
      const sink = Math.max(-(craft.vy || 0), wasAir && craft.kind !== "heli" ? -(craft._fallV || 0) : 0); craft._down = true; craft._fallV = 0;
      if (craft.kind === "heli") {
        // hard landing: flaring the collective near the deck is a real skill
        if (craft.lost || sink > 7.6) {      // (the skids fold)
          craft.pos.y = minY; if (!bellyOk(craft, sink) || !bellyLand(craft, sink)) crashCraft(craft); return; }
        if (sink > FLARE_SINK * 1.6) damageCraft(craft, Math.min(60, (sink - FLARE_SINK) * 4));
      } else if (wasAir) {
        if (craft.lost) { crashCraft(craft); return; }
        // (transport gear is built for three metres a second and folds from six; a wing low at speed digs in and throws her round)
        const lenG = craft.kind === "heli" ? 0 : airframeDims(craft).length, td = touchdownRisk(sink * (lenG > 24 ? 1.45 : lenG > 17 ? 1.25 : 1), craft.pitch || 0), tip = tipLow(craft);
        if (tip > 0.05 && craft.speed > 22) {
          const s = (craft.roll || 0) > 0 ? -1 : 1; if (CBZ.airBreak) CBZ.airBreak.wound(craft, 0.12, craft.pos.x, craft.pos.z);      // (roll + = the right wing, which is -X)
          if (tip > 0.9 || sink > 7) { craft._tear = s; craft.pos.y = minY; crashCraft(craft); return; } craft.heading += s * 0.12; if (CBZ.shake) CBZ.shake(0.8); damageCraft(craft, 24 + tip * 60);
        }
        craft.lastTouchdown = { sink, pitch: craft.pitch || 0, severity: td.severity, crashChance: td.chance };
        // (nothing left to let the wheels down with: she comes in on her belly whatever he does)
        if (craft.hp <= 0 || td.chance > 0 && touchdownRoll() < td.chance) { craft.pos.y = minY; if (!bellyOk(craft, sink) || !bellyLand(craft, sink)) crashCraft(craft); return; }
        if (td.damage > 0) damageCraft(craft, td.damage);
        craft.pitch = Math.max(0, craft.pitch || 0) * 0.3;
        craft.sag = 0;
      }
      craft.pos.y = minY;
      if (craft.vy < 0) craft.vy = 0;
      craft.onGround = true;
    }
    if (craft.onGround) gearRuts(craft);
    if (craft.onGround && rolling(craft, dt) && bellyOk(craft, 1) && bellyLand(craft, 2)) return;
    // a house in the way is made ready for it, unseen (city/structural.js airAhead; without it, the cut alone)
    if (!craft.onGround && craft.speed > 28 && (craft._aheadT = (craft._aheadT || 0) - dt) <= 0 && craft.pos.y - gy < 420) { craft._aheadT = 0.1; lookAhead(craft); }
    // the machine that may be wanted in pieces is cut while it flies, a slice a frame (city/airbreak.js)
    if (!craft.onGround && !craft._cutting && craft.speed > 22 && CBZ.airBreak) { craft._cutting = true; try { CBZ.airBreak.prep(craft.group, craft.modelYawOffset); } catch (e) {} }
    // she flew, and nothing is left to let the wheels down with: however softly he sets her down, it is on her belly
    if (craft.kind !== "heli") { if (craft.pos.y > minY + 4) craft._flew = true; else if (craft.pos.y < minY + 0.3 && craft._flew) { craft._flew = false; if (craft.hp <= 0 && craft.speed > 12 && bellyOk(craft, 0)) { craft.pos.y = minY; if (bellyLand(craft, Math.max(1, -(craft.vy || 0)))) return; } } }
    animateAirframe(craft, craft.pos.y - surfY, dt); if (craft.wnd && CBZ.airBreak) CBZ.airBreak.stopped(craft, dt);
    craft.group.position.set(craft.pos.x, craft.pos.y, craft.pos.z);
    setCraftRotation(craft, craft.pitch || 0, craft.heading, craft.roll || 0);
  }

  CBZ.onUpdate(12, function (dt) {
    if (!(CBZ.vehicleModeOn ? CBZ.vehicleModeOn(g.mode) : g.mode === "city")) return;
    // left with its rotor still turning: it winds DOWN (the disc fades) and
    // stands. Your own used to turn on the roof for ever with nobody in it.
    for (let i = heli ? -1 : 0; i < worldParked.length; i++) {
      const c = i < 0 ? heli : worldParked[i];
      if (c === _aircraftFlying() || c._ferry || c.destroyed || !c.group || !(c.rotorRate > 0.05)) continue;
      c.rotorRate += (0 - c.rotorRate) * Math.min(1, dt * 0.35);
      spinRotors(c, dt, c.rotorRate);
    }
    const P = CBZ.player;
    const craft = P && P._aircraft;
    if (!craft || P.dead) {
      // dead while flying → eject so death.js takes over on the ground. A hot
      // stolen jet is lost on death (exitAircraft despawns it).
      if (craft && P && P.dead) exitAircraft();
      return;
    }
    if (craft.fireCD > 0) craft.fireCD = Math.max(0, craft.fireCD - dt);
    if (craft._bayWait > 0) {
      // the trigger was pulled with the bays shut: the round goes the moment
      // the doors are open (or never, if they jam past the wait)
      craft._bayWait -= dt;
      const rig = craft.group.userData.rig;
      if (rig && rig.canFire && rig.canFire(BAY_SHOT)) fireMissile(craft);
    }
    if (craft.slide) { slideStep(craft, dt); return; }
    if (craft.lost && CBZ.airBreak) { CBZ.airBreak.effects(craft, dt); CBZ.airBreak.lostStep(craft, dt); }
    else if (craft.kind === "heli") flyHeliV2(craft, dt); else flyWing(craft, dt);
    integrateV2(craft, dt);
    // a wall strike / slammed touchdown crashed the craft this frame —
    // crashCraft already ran exitAircraft, so the pilot owns the transform
    if (craft.destroyed || !P._aircraft) return;
    // ---- KEEP-GATE: land ANY stolen/borrowed plane or helicopter inside ANY
    // hangar you OWN (airport hangar, built compound hangar, or Spire deck
    // hangar), slow, and it becomes permanently yours & stored there!
    if (craft.hot && settled(craft) && hangarKeepHit(craft)) {
      const rec = craft.sourceRec;
      const isF35 = !!(rec && rec.unitId === "f35") || (!craft.fromProp && craft.kind === "jet");
      if (craft.fromProp && keepableFromBase(craft)) adoptFromBase(craft);
      craft.hot = false;
      if (rec) { rec.hot = false; rec.owned = true; rec.reboard = true; }
      if (isF35) { g.cityOwnsJet = true; _lastJetFlag = true; }
      if (CBZ.cityClearWanted) CBZ.cityClearWanted();
      else if (CBZ.city && CBZ.city.clearWanted) CBZ.city.clearWanted();
      const label = (rec && rec.model && rec.model.name) || craft.label || (isF35 ? "F-35A" : "Aircraft");
      if (CBZ.cityStorage && CBZ.cityStorage.captureCraft) {
        try { CBZ.cityStorage.captureCraft(craft); } catch (e) {}
      }
      if (campaignActive()) aircraftNote(label + " is yours.", 2.8, "Flight Ops");
      else if (CBZ.city && CBZ.city.big) CBZ.city.big(label + " stored");
      if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(isF35 ? 60 : 25);
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    }
    // own the player transform so physics.js (which bails on P.driving) and the
    // chase-cam (which follows player.pos) both track the aircraft
    P.pos.set(craft.pos.x, craft.pos.y, craft.pos.z);
    P.speed = craft.speed;
    P.vy = 0; P.grounded = false;
    if (CBZ.playerChar && CBZ.playerChar.group) {
      CBZ.playerChar.group.position.copy(P.pos);
      CBZ.playerChar.group.visible = false;
    }
    // The chase-cam (systems/camera.js, gated on player.driving) follows for
    // free off player.pos + cam.yaw. The HELI steers BY the mouse (look=heading)
    // so we leave cam.yaw to the mouse. The JET turns via A/D too, so gently ease
    // the cam back behind its nose so a long A/D turn doesn't lose the craft.
    // V2 CONTROLS recenter EVERY craft behind the nose (the mouse is free-look
    // now, so nothing else pulls the view around); legacy kept it to the jet
    // because the heli was steered BY the mouse. A deliberate mouse glance
    // suspends it for ~0.8s via camRecenterSuspended.
    if (CBZ.cam && CBZ.lerpAngle && (controlsV2() || craft.kind === "jet") &&
        !(CBZ.camRecenterSuspended && CBZ.camRecenterSuspended())) {
      // 0.04^dt: the chase swings in behind the nose with a ~0.3 s lag (it was
      // 0.15^dt, ~0.55 s, so a turn showed the camera catching up first)
      CBZ.cam.yaw = CBZ.lerpAngle(CBZ.cam.yaw, craft.heading + Math.PI, 1 - Math.pow(0.04, dt));
    }
    // the tanks fill while she stands on her own pad or in your hangar
    if (craft.fuel && craft.fuel.litres < craft.fuel.capacity && g.mode === "city" && settled(craft) && CBZ.aircraftTopUp) CBZ.aircraftTopUp(craft, dt);
    // resupply if you settle back onto the base
    if (RESUPPLY_AT_BASE && craft.armed && settled(craft) && (craft.ammo < craft.maxAmmo || craft.gun < GUN_ROUNDS || craft.flares < FLARE_BURSTS)) {
      const t = tower();
      // (an island's jet rearms on its island's runway stand, where it was
      // parked: the Isles have no tower, world/island_vehicles.js parkJet)
      const IA = craft.worldParked && CBZ.islandVehicles && CBZ.islandVehicles.arenaOf ? CBZ.islandVehicles.arenaOf() : null;
      const stand = IA && IA.airstrip && IA.airstrip.stand;
      const base = stand ? stand : craft.kind === "jet" ? (t && t.hangar) : (t && t.helipad);
      if (base) {
        const bx = base.x, bz = base.z;
        if (Math.hypot(craft.pos.x - bx, craft.pos.z - bz) < 8 && (base.y == null || Math.abs(craft.pos.y - restOf(craft) - base.y) < 2)) {
          rearmRig(craft);
          craft.ammo = craft.maxAmmo; craft.gun = GUN_ROUNDS; craft.flares = FLARE_BURSTS;
        }
      }
    }
    drawHud(craft);
  });

  // ============================================================
  //  HUD — tiny optional flight readout (altitude / missiles / craft)
  // ============================================================
  function hudEl() {
    if (_hudEl) return _hudEl;
    if (typeof document === "undefined" || !document.body) return null;
    const d = document.createElement("div");
    d.id = "cityFlightHud";
    // ZONE CHOICE (css/mobile.css zone map): the flight readout docks
    // TOP-CENTER at 150px. Bottom-center is the player vitals/hotbar cluster
    // (city hud MC) — the old bottom:96px strip sat right on top of it.
    // Top-left is the charpanel chip, top-right is the money/wanted column
    // with #cityKillFeed stacked under it (150/170px, right-anchored); the
    // top-center objective/job lines end well above 150. A narrow centered
    // one-line strip at 150 touches none of them at any viewport size.
    d.style.cssText = "position:fixed;left:50%;top:150px;transform:translateX(-50%);" +
      "font:600 13px/1.4 ui-monospace,Menlo,monospace;color:#cfe6ff;text-align:center;" +
      "background:rgba(8,12,18,0.48);padding:4px 9px;border-radius:7px;border:1px solid rgba(120,180,255,0.20);" +
      "pointer-events:none;z-index:60;display:none;text-shadow:0 1px 2px #000";
    document.body.appendChild(d);
    _hudEl = d;
    return d;
  }
  // ---- AIR-COMBAT RWR / THREAT MARKER OVERLAY (pooled, zero-alloc) ----
  // Shows chasing 5★ fighter jets and incoming hostile missiles while flying:
  // on-screen diamond reticle + distance when in view, and directional red edge
  // chevron when a bandit or missile is behind/flanking your aircraft.
  const RWR_MAX = 6;
  let _rwrWrap = null;
  const _rwrSlots = [];
  const _rwrProj = new THREE.Vector3();
  const _rwrCamPos = new THREE.Vector3();
  const _rwrCamDir = new THREE.Vector3();
  const _rwrToTgt = new THREE.Vector3();
  function ensureRwr() {
    if (_rwrWrap) return _rwrWrap;
    if (typeof document === "undefined" || !document.body) return null;
    const w = document.createElement("div");
    w.id = "cityAirRwr";
    w.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:58;overflow:hidden;display:none;";
    for (let i = 0; i < RWR_MAX; i++) {
      const m = document.createElement("div");
      m.style.cssText = "position:fixed;left:0;top:0;display:none;pointer-events:none;will-change:transform;";
      const icon = document.createElement("div");
      icon.style.cssText = "width:18px;height:18px;margin:0 auto;";
      const lbl = document.createElement("div");
      lbl.style.cssText = "font:700 10px/1.15 ui-monospace,Menlo,monospace;letter-spacing:.4px;" +
        "text-align:center;white-space:nowrap;margin-top:2px;text-shadow:0 1px 2px #000,0 0 5px #000;";
      m.appendChild(icon);
      m.appendChild(lbl);
      w.appendChild(m);
      _rwrSlots.push({ el: m, icon: icon, lbl: lbl, lastMode: "" });
    }
    document.body.appendChild(w);
    _rwrWrap = w;
    return w;
  }
  function hideRwr() {
    if (!_rwrWrap) return;
    _rwrWrap.style.display = "none";
    for (let i = 0; i < _rwrSlots.length; i++) _rwrSlots[i].el.style.display = "none";
  }
  function updateAirRwr(craft) {
    if (!craft || craft.onGround || campaignActive() || !CBZ.cityAirThreats || !CBZ.camera) {
      hideRwr();
      return null;
    }
    const th = CBZ.cityAirThreats();
    if (!th) { hideRwr(); return null; }
    const items = [];
    let inboundMsl = 0; craft.msl = 0;
    for (let i = 0; i < th.missiles.length; i++) {
      const m = th.missiles[i];
      if (!m || !m.inbound) continue;
      inboundMsl++; if (!(craft.msl > 0) || m.dist < craft.msl) craft.msl = m.dist;
      items.push({ kind: "msl", x: m.x, y: m.y, z: m.z, dist: m.dist, label: !CBZ.touchMode && craft.flares > 0 && m.dist > 260 && m.dist < 1000 ? "MSL [X]" : "MSL" });
    }
    for (let i = 0; i < th.jets.length; i++) {
      const j = th.jets[i];
      if (!j || j.dist > 1800) continue;
      items.push({ kind: "jet", x: j.x, y: j.y, z: j.z, dist: j.dist, label: j.label || "F-35" });
    }
    if (!items.length) {
      hideRwr();
      return { jets: 0, inboundMsl: 0 };
    }
    const wrap = ensureRwr();
    if (!wrap) return { jets: th.jets.length, inboundMsl: inboundMsl };
    wrap.style.display = "block";
    const cam = CBZ.camera;
    const W = window.innerWidth || 1280, H = window.innerHeight || 720;
    const padX = 52, padY = 58;
    const halfW = W * 0.5, halfH = H * 0.5;
    cam.getWorldPosition(_rwrCamPos);
    cam.getWorldDirection(_rwrCamDir);
    const pulse = 0.55 + 0.45 * Math.sin((CBZ.now || 0) * 0.016);      // (CBZ.now is milliseconds: by the second it was noise, not a pulse)

    const n = Math.min(RWR_MAX, items.length);
    for (let i = 0; i < RWR_MAX; i++) {
      const sl = _rwrSlots[i];
      if (i >= n) { sl.el.style.display = "none"; continue; }
      const it = items[i];
      _rwrToTgt.set(it.x - _rwrCamPos.x, it.y - _rwrCamPos.y, it.z - _rwrCamPos.z);
      const inFront = _rwrToTgt.dot(_rwrCamDir) > 0;
      _rwrProj.set(it.x, it.y, it.z).project(cam);
      let sx = (_rwrProj.x * 0.5 + 0.5) * W;
      let sy = (-_rwrProj.y * 0.5 + 0.5) * H;
      if (!inFront) {
        sx = W - sx;
        sy = H - sy;
        // push onto the viewport perimeter cleanly when directly behind
        const dx0 = sx - halfW, dy0 = sy - halfH;
        const mag = Math.hypot(dx0, dy0) || 1;
        sx = halfW + (dx0 / mag) * (W + H);
        sy = halfH + (dy0 / mag) * (W + H);
      }
      const onScreen = inFront && sx >= padX && sx <= W - padX && sy >= padY && sy <= H - padY;
      const isMsl = it.kind === "msl";
      const col = isMsl ? (pulse > 0.72 ? "#fff48a" : "#ff3b30") : "#ff5a36";

      if (onScreen) {
        const mode = isMsl ? "on-msl" : "on-jet";
        if (sl.lastMode !== mode) {
          sl.lastMode = mode;
          sl.icon.style.cssText = isMsl
            ? "width:14px;height:14px;margin:0 auto;border:2px solid #fff48a;transform:rotate(45deg);box-shadow:0 0 8px #ff3b30;"
            : "width:18px;height:18px;margin:0 auto;border:2px solid #ff5a36;transform:rotate(45deg);box-shadow:0 0 6px rgba(255,60,30,.7);";
        }
        sl.icon.style.borderColor = col;
        sl.el.style.transform = "translate(" + Math.round(sx) + "px," + Math.round(sy) + "px) translate(-50%,-50%)";
      } else {
        const vx = sx - halfW, vy = sy - halfH;
        const ang = Math.atan2(vy, vx);
        const maxX = halfW - padX, maxY = halfH - padY;
        const scaleX = Math.abs(vx) > 1e-4 ? maxX / Math.abs(vx) : 1e9;
        const scaleY = Math.abs(vy) > 1e-4 ? maxY / Math.abs(vy) : 1e9;
        const sc = Math.min(1, scaleX, scaleY);
        const ex = halfW + vx * sc, ey = halfH + vy * sc;
        const deg = Math.round(ang * 180 / Math.PI) + 90;
        if (sl.lastMode !== "off") {
          sl.lastMode = "off";
          sl.icon.style.cssText = "width:0;height:0;margin:0 auto;border-left:7px solid transparent;border-right:7px solid transparent;border-bottom:13px solid #ff5a36;filter:drop-shadow(0 0 4px #000);";
        }
        sl.icon.style.borderBottomColor = col;
        sl.icon.style.transform = "rotate(" + deg + "deg)";
        sl.el.style.transform = "translate(" + Math.round(ex) + "px," + Math.round(ey) + "px) translate(-50%,-50%)";
      }
      const distTxt = it.dist >= 1000 ? (it.dist / 1000).toFixed(1) + "km" : Math.round(it.dist) + "m";
      sl.lbl.textContent = (isMsl ? "⚠ " : "") + it.label + " " + distTxt;
      sl.lbl.style.color = col;
      sl.el.style.opacity = isMsl ? (0.65 + 0.35 * pulse).toFixed(2) : "0.92";
      sl.el.style.display = "block";
    }
    return { jets: th.jets.length, inboundMsl: inboundMsl };
  }

  /* THE SIGHT AND THE WARNING. A small cross where your nose points, and, near him, a
     ring where he will be when your rounds get there: put the cross in the ring. It
     closes when it is there. No words. And you hear his lock: slow ticks while he is
     looking at you, faster as it closes, one tone when a missile is on its way. */
  let _sight = null, _tickT = 0;
  function sight(craft, th, dt) {
    if (typeof document === "undefined" || !document.body || !CBZ.camera) return;
    const show = fighter(craft) && !craft.onGround && !campaignActive() && !(CBZ.phoneIsOpen && CBZ.phoneIsOpen());
    if (!_sight) {
      if (!show) return; const mk = function (css) { const d = document.createElement("div"); d.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:57;display:none;will-change:transform;box-sizing:border-box;" + css; document.body.appendChild(d); return d; };
      _sight = { cross: mk("width:22px;height:22px;background:linear-gradient(#fff,#fff) 50% 50%/20px 2px no-repeat,linear-gradient(#fff,#fff) 50% 50%/2px 20px no-repeat,linear-gradient(#0009,#0009) 50% 50%/22px 5px no-repeat,linear-gradient(#0009,#0009) 50% 50%/5px 22px no-repeat;"), ring: mk("border:3px solid #ffb62e;border-radius:50%;box-shadow:0 0 0 1.5px rgba(0,0,0,.65),inset 0 0 0 1.5px rgba(0,0,0,.65);"), on: null };
      _sight.cross.id = "airNose"; _sight.ring.id = "airLead";
    }
    const S = _sight, W = window.innerWidth || 1280, H = window.innerHeight || 720, put = function (el, x, y, z, r) {
      _rwrToTgt.set(x, y, z); CBZ.camera.getWorldPosition(_rwrCamPos); CBZ.camera.getWorldDirection(_rwrCamDir); if (_rwrToTgt.sub(_rwrCamPos).dot(_rwrCamDir) <= 0) { el.style.display = "none"; return; }
      _rwrProj.set(x, y, z).project(CBZ.camera); el.style.display = "block"; el.style.transform = "translate(" + ((_rwrProj.x * 0.5 + 0.5) * W - r).toFixed(1) + "px," + ((-_rwrProj.y * 0.5 + 0.5) * H - r).toFixed(1) + "px)";
    };
    if (!show) { S.cross.style.display = S.ring.style.display = "none"; return; }
    // Put both marks on the same sight plane. The cross cannot jump when
    // the range of the tracked aircraft changes or it leaves the screen.
    const L = leadOf(craft), cp = Math.cos(craft.pitch), d = 700;
    put(S.cross, craft.pos.x + Math.sin(craft.heading) * cp * d, craft.pos.y + Math.sin(craft.pitch) * d, craft.pos.z + Math.cos(craft.heading) * cp * d, 11);
    if (L && L.off < 1.2 && craft.gun > 0) {
      const on = Math.sin(L.off) * L.d < 4.5, r = on ? 14 : 19;
      if (S.on !== on) {
        S.on = on;
        S.ring.style.width = S.ring.style.height = r * 2 + "px";
        S.ring.style.borderColor = on ? "#ff3b30" : "#ffb62e";
      }
      const k = d / L.d;
      put(S.ring, craft.pos.x + (L.x - craft.pos.x) * k, craft.pos.y + (L.y - craft.pos.y) * k, craft.pos.z + (L.z - craft.pos.z) * k, r);
    } else S.ring.style.display = "none";
    // what you hear
    let lock = 0, msl = 0; if (th) { for (let i = 0; i < th.jets.length; i++) lock = Math.max(lock, th.jets[i].lock || 0); for (let i = 0; i < th.missiles.length; i++) if (th.missiles[i].inbound) msl++; }
    if ((_tickT -= dt) <= 0 && (msl || lock > 0.12)) { _tickT = msl ? 0.13 : 0.62 - 0.46 * lock; if (CBZ.sfx) try { CBZ.sfx("key", { pitch: msl ? 2.3 : 1.7, volume: msl ? 0.42 : 0.16 + 0.16 * lock }); } catch (e) {} }
  }
  // the tank, for whoever flies from outside and has no gauge before him
  function fuelStrip(craft) {
    const f = CBZ.aircraftFuel && CBZ.aircraftFuel(craft);
    return f ? "  " + (f.empty ? "NO FUEL" : (f.low ? "LOW FUEL " : "FUEL ") + Math.ceil(f.frac * 100) + "%") : "";
  }
  function drawHud(craft) {
    const el = hudEl(); if (!el) return;
    if (!craft || craft._pax || campaignActive()) { el.style.display = "none"; hideRwr(); if (_sight) _sight.cross.style.display = _sight.ring.style.display = "none"; return; }
    const alt = Math.max(0, craft.pos.y - floorY(craft.pos.x, craft.pos.z));
    el.style.display = CBZ.phoneIsOpen && CBZ.phoneIsOpen() ? "none" : "block";
    const hpPct = craft.maxHp > 0 ? Math.round(100 * craft.hp / craft.maxHp) : 100;
    const rwr = updateAirRwr(craft); sight(craft, CBZ.cityAirThreats ? CBZ.cityAirThreats() : null, CBZ.wallDt || 1 / 60);
    let warning = craft.autorotating ? "  ↻" : (craft.stalled ? "  ↘" : "");
    { const E = craft.wnd && CBZ.airBreak ? CBZ.airBreak.word(craft) : ""; if (E) warning += "  " + E; }
    if (rwr && rwr.inboundMsl > 0) {
      warning += "  ⚠ MISSILE";
      el.style.borderColor = "rgba(255,68,54,0.85)";
      el.style.color = "#ffd5cc";
    } else if (rwr && rwr.jets > 0) {
      warning += "  ▲" + rwr.jets + (rwr.jets > 1 ? " JETS" : " JET");
      el.style.borderColor = "rgba(255,140,70,0.55)";
      el.style.color = "#cfe6ff";
    } else {
      el.style.borderColor = "rgba(120,180,255,0.20)";
      el.style.color = "#cfe6ff";
    }
    // Instrument grammar, not a sentence: altitude, speed, ordnance, integrity.
    // No craft-name/ALT/SPD/MISSILES/HP label wall across the playfield.
    el.textContent = "↥" + alt.toFixed(0) + "m  ›" + (craft.speed || 0).toFixed(0) +
      (craft.armed === false ? "" : "  ◉" + craft.ammo + "/" + craft.maxAmmo + (fighter(craft) ? "  ▮" + craft.gun : "") + "  ✺" + craft.flares) +
      "  ♥" + hpPct + "%" + (craft.afterburner > .04 ? "  AB" : "") +
      fuelStrip(craft) +
      (craft.flightProfile === "harrier" && !CBZ.touchMode ? "  [J] " + (craft.hover ? (craft.speed > 24 ? "BRAKING" : "HOVER") : "FLIGHT") : "") + warning;
  }
  function hideHud() { if (_hudEl) _hudEl.style.display = "none"; if (_sight) _sight.cross.style.display = _sight.ring.style.display = "none"; hideRwr(); }

  /* ============================================================
     THE FERRY: A PILOT FLIES YOUR HELICOPTER TO A PAD.

     OWNER (2026-12-12): "add to my contacts the ability to call my assistant
     to bring ... a helicopter to pick me up too which goes to the nearest
     helipad but i need to own the helicopter ... first".

     The bird is YOURS (the penthouse helicopter, or an owned one standing in
     the world as a prop record) and a person flies it: a real actor in the
     seat (CBZ.airSeatActor, the same seat solve the base crews use), and the
     flight is the SAME step you fly (heliPhysics above: envelope, ground
     effect, ETL, rotor, attitude). What differs is only who moves the
     controls: an autopilot that spools up, lifts, climbs to a height that
     clears every roof between here and the pad (city/airspace.js knows the
     far towers as records), flies the line, slows on a glide down to the
     pad, holds over it and lets down onto the skids. A building in the way
     is not flown into: the pilot stops short and climbs. Then the pilot gets
     out on the pad and the bird stands there for you to board.

       CBZ.airFerry({ craft | rec, to:{x,y,z}, pilot, air:{x,z}, onLanded, onFail })
         craft   a craft of this file (the owned penthouse helicopter)
         rec     an owned helicopter prop (militaryvehicles.js record)
         to      the pad; y is the surface the skids stand on
         pilot   the actor at the controls (seated here, out on the pad)
         air     start already flying at (x,z), at cruise height (a bird
                 that comes in from out of sight)
       -> handle { craft, phase(), cancel() } or null
         low     metres (a height, not over the ground): the caller has looked at the
                 land along the line and says how high he flies. He keeps to that,
                 flies it briskly and drops the last forty metres in five seconds
     ============================================================ */
  const ferries = [];
  const spinDown = [];
  const FERRY_TOP = 42;              // m/s: HELI_TOP is the envelope; a pilot keeps a margin
  const _fIn = { cycF: 0, cycR: 0, pedal: 0, coll: 0 };
  function wrapPi(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function clamp1(v) { return v > 1 ? 1 : v < -1 ? -1 : v; }
  // the tallest roof along the line (near colliders and far records), +32 m
  function ferryCruiseY(x0, z0, x1, z1) {
    const AS = CBZ.airspace;
    let top = Math.max(floorY(x0, z0), floorY(x1, z1));
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 80));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      let h = floorY(x, z);
      if (AS && AS.topNear) { try { h = Math.max(h, +AS.topNear(x, z, 60) || 0); } catch (e) {} }
      if (h > top) top = h;
    }
    return top + 32;
  }
  function restOf(c) { return c.groundOffset != null ? c.groundOffset : c.belly + GROUND_PAD; }
  CBZ.airFerry = function (o) {
    o = o || {};
    if (g.mode !== "city" && !(CBZ.jailHost && CBZ.jailHost.on) || !o.to || !arenaRoot()) return null;
    let craft = o.craft || null, rec = null;
    if (!craft && o.rec) {
      rec = o.rec;
      if (rec.destroyed || rec.taken || rec._ferry || rec.kind !== "heli") return null;
      craft = craftFromProp(rec);
      if (!craft) return null;
      rec._ferry = true; rec.taken = true;
      // a stand-in airframe (the prop's own model has no rotor to turn) flies
      // instead: the prop is not in two places at once, nor solid where it was
      if (!craft.externalGroup && rec.group) { rec.group.visible = false; detachPropCollider(rec); }
    }
    if (!craft || craft.destroyed || craft._ferry || craft === _aircraftFlying() || craft.kind !== "heli") return null;
    const f = {
      craft: craft, rec: rec, to: { x: o.to.x, y: o.to.y != null ? o.to.y : floorY(o.to.x, o.to.z), z: o.to.z },
      pilot: o.pilot || null, low: o.low > 0 ? o.low : 0, phase: "spool", t: 0, onLanded: o.onLanded || null, onFail: o.onFail || null,
      cruiseY: 0, best: 1e9, stall: 0, downT: 0, hold: craft.heading || 0, dead: false,
    };
    craft._ferry = f;
    enginesOf(craft).fresh = true;
    if (CBZ.aircraftTank) CBZ.aircraftTank(craft, 0.6);      // (he has filled her up before he comes)
    craft.vx = craft.vy = craft.vz = 0;
    if (o.air) {
      // coming in from out of sight: already flying, nose on the pad
      const hd = Math.atan2(f.to.x - o.air.x, f.to.z - o.air.z);
      f.cruiseY = f.low || ferryCruiseY(o.air.x, o.air.z, f.to.x, f.to.z);
      craft.pos.set(o.air.x, f.low || Math.max(f.cruiseY, floorY(o.air.x, o.air.z) + 40), o.air.z);
      craft.heading = hd; craft.pitch = 0; craft.roll = 0;
      const v0 = f.low ? 44 : 28; craft.vx = Math.sin(hd) * v0; craft.vz = Math.cos(hd) * v0;
      craft.onGround = false; craft.rotorRate = 30; f.phase = "cruise";
      craft.group.position.copy(craft.pos);
      setCraftRotation(craft, 0, hd, 0);
    } else {
      f.cruiseY = f.low || ferryCruiseY(craft.pos.x, craft.pos.z, f.to.x, f.to.z);
    }
    if (f.pilot && CBZ.airSeatActor) { try { if (!CBZ.airSeatActor(craft, f.pilot)) f.pilot = null; } catch (e) { f.pilot = null; } }
    ferries.push(f);
    return {
      craft: craft,
      phase: function () { return f.phase; },
      // only before the skids leave the ground: a bird in the air comes down on its pad
      cancel: function () { if (f.phase !== "spool") return false; ferryEnd(f, "cancelled"); return true; },
    };
  };
  // a parked prop leaves the world (taken out of a hangar where nobody saw;
  // city/assistant.js brings it back in the air)
  CBZ.airStowProp = function (rec) {
    if (!rec || !rec.group || rec._ferry || rec.taken) return false;
    detachPropCollider(rec);
    rec.taken = true; rec.reboard = false;
    if (CBZ.cityUnregisterMilitaryVehicle) { try { CBZ.cityUnregisterMilitaryVehicle(rec); } catch (e) {} }
    disposeGroup(rec.group);
    return true;
  };
  CBZ.airOwnedHeli = function () { return g.cityOwnsHeli && heli && !heli.destroyed && heli.group ? heli : null; };
  CBZ.airFerries = function () { return ferries.map(function (f) { return { craft: f.craft, phase: f.phase, to: f.to }; }); };

  function ferryInputs(f, dt) {
    const c = f.craft, to = f.to, inp = _fIn;
    inp.cycF = 0; inp.cycR = 0; inp.pedal = 0; inp.coll = 0;
    if (f.dead) return inp;                         // nobody on the controls: it autorotates down
    const dx = to.x - c.pos.x, dz = to.z - c.pos.z, dist = Math.hypot(dx, dz);
    const h = c.heading || 0, fx = Math.sin(h), fz = Math.cos(h), rx = -fz, rz = fx;
    const padRest = to.y + restOf(c), agl = c.pos.y - (c._roof != null ? Math.max(c._roof, floorY(c.pos.x, c.pos.z)) : floorY(c.pos.x, c.pos.z)) - restOf(c);
    // the corridor ahead: a roof there lifts the cruise
    const AS = CBZ.airspace;
    if (AS && AS.corridorTop && !f.low && dist > 40 && f.phase !== "spool") {
      let ahead = 0;
      try { ahead = +AS.corridorTop(c.pos.x + fx * 70, c.pos.z + fz * 70, 30, fx, fz) || 0; } catch (e) { ahead = 0; }
      if (ahead + 26 > f.cruiseY) f.cruiseY = ahead + 26;
    }
    const pedalTo = function (want) { inp.pedal = clamp1(wrapPi(want - h) * 1.6); };
    if (f.phase === "spool") {
      inp.pedal = 0.0001;                           // hands on: the rotor winds up to flight rpm
      if (f.t > 3.4 && (c.rotorRate || 0) > 24) f.phase = "lift";
    } else if (f.phase === "lift") {
      inp.coll = 1;
      if (agl > 7) f.phase = "climb";
    } else if (f.phase === "climb" || f.phase === "cruise") {
      const want = Math.atan2(dx, dz), err = Math.abs(wrapPi(want - h));
      pedalTo(want);
      const low = c.pos.y < f.cruiseY - 12;
      let vWant = f.low ? Math.min(47, Math.max(0, (dist - 4) * 0.5)) : Math.min(FERRY_TOP, Math.max(0, (dist - 4) * 0.32));
      if (err > 0.6) vWant = Math.min(vWant, 6);
      if (low) vWant = Math.min(vWant, f.phase === "climb" ? 4 : 12);
      inp.cycF = clamp1(vWant / rotorTop(c));
      inp.coll = clamp1((f.cruiseY - c.pos.y) * 0.18);
      if (!low) f.phase = "cruise";
      if (dist < 90 && !low) f.phase = "approach";
    } else if (f.phase === "approach") {
      const want = Math.atan2(dx, dz);
      pedalTo(want);
      // a glide: the height comes off with the distance, never under the roofs
      const wantY = Math.max(padRest + 10, Math.min(f.cruiseY, padRest + 10 + dist * 0.55));
      const vWant = f.low ? Math.min(30, Math.max(0, dist * 0.42)) : Math.min(16, Math.max(0, dist * 0.3));
      inp.cycF = clamp1(vWant / rotorTop(c));
      inp.coll = clamp1((wantY - c.pos.y) * 0.2);
      // close in: hold the nose and slide onto the spot (steering for the
      // bearing over the pad itself would swing the nose round)
      if (dist < 18) { f.phase = "descend"; f.hold = h; }
    } else if (f.phase === "descend" || f.phase === "down") {
      // hold over the pad in both body axes, heading held, let down slowly
      pedalTo(f.hold);
      const along = dx * fx + dz * fz, lat = dx * rx + dz * rz;
      const vfW = Math.max(-4, Math.min(4, along * 0.5)), vrW = Math.max(-4, Math.min(4, lat * 0.5));
      inp.cycF = clamp1(vfW >= 0 ? vfW / rotorTop(c) : vfW / 12);
      inp.cycR = clamp1(vrW / 14);
      const slow = Math.hypot(c.vx, c.vz) < 1.6;
      const sink = (f.low && agl > 14 ? dist > 7 || Math.hypot(c.vx, c.vz) > 5 : dist > 4 || !slow) ? 0 : (f.low ? Math.min(11, 0.9 + agl * 0.55) : agl > 12 ? Math.min(14, 5 + (agl - 12) * 0.14) : 0.8 + agl * 0.3);
      inp.coll = f.phase === "down" ? -0.15 : clamp1(-sink / 16);
      if (dist > 4 && agl < 4) inp.coll = 0.25;        // drifted off: up and re-centre
      if (c.onGround && f.phase === "descend") { f.phase = "down"; f.downT = 0; }
    }
    return inp;
  }
  const _fFrom = new THREE.Vector3(), _fAtt = new THREE.Vector3();
  function ferryStep(f, dt) {
    const c = f.craft;
    f.t += dt;
    if (c.destroyed || !c.group || !c.group.parent) { ferryEnd(f, "lost"); return; }
    if (c === _aircraftFlying()) { ferryEnd(f, "taken"); return; }
    if (f.pilot && f.pilot.dead && !f.dead) { f.dead = true; c._noPilot = true; }   // nobody flying it now: it autorotates down
    heliPhysics(c, ferryInputs(f, dt), dt);
    _fFrom.copy(c.pos);
    c.pos.x += c.vx * dt; c.pos.y += c.vy * dt; c.pos.z += c.vz * dt;
    _fAtt.copy(c.pos);
    const hit = (f.phase === "spool" || f.phase === "down") ? null : sweptAirframeImpact(c, _fFrom, _fAtt);
    if (hit) pilotStops(f, c, _fFrom, hit);
    c._roof = roofUnder(c, Math.max(_fFrom.y, c.pos.y) - restOf(c));
    const gy = floorY(c.pos.x, c.pos.z), surfY = c._roof == null ? gy : Math.max(gy, c._roof);
    const minY = surfY + restOf(c);
    if (c.pos.y < minY) { c.pos.y = minY; if (c.vy < 0) c.vy = 0; c.onGround = true; }
    animateAirframe(c, c.pos.y - surfY, dt);
    c.group.position.set(c.pos.x, c.pos.y, c.pos.z);
    setCraftRotation(c, c.pitch || 0, c.heading, c.roll || 0);
    if (f.phase === "down") {
      f.downT += dt;
      if (f.downT > 1.4) ferryLanded(f, surfY);
    } else if (f.dead && c.onGround && f.phase !== "spool") {
      ferryLanded(f, surfY);
    }
    boxedIn(f, c, dt, surfY);
  }
  function pilotStops(f, c, from, hit) {
    c.pos.copy(from);
    if ((hit.ny || 0) > 0.6) {
      // a deck under the skids: it is down on it
      if (c.vy < 0) c.vy = 0;
      c.onGround = true;
    } else {
      // the pilot sees the wall: stop short, climb over it
      c.vx = 0; c.vz = 0; if (c.vy < 0) c.vy = 0;
      f.cruiseY = Math.max(f.cruiseY, c.pos.y + 15);
      if (f.phase === "approach" || f.phase === "descend") f.phase = "climb";
    }
  }
  // no progress in a long while (boxed in by towers it cannot see over): set down here
  function boxedIn(f, c, dt, surfY) {
    const d = Math.hypot(f.to.x - c.pos.x, f.to.z - c.pos.z);
    if (d < f.best - 1) { f.best = d; f.stall = 0; } else if (f.phase !== "spool" && f.phase !== "down" && f.phase !== "descend") f.stall += dt;
    if (f.stall > 40) { f.to.x = c.pos.x; f.to.z = c.pos.z; f.to.y = surfY; f.phase = "descend"; f.hold = c.heading; f.stall = 0; f.best = 0; }
  }
  /* ============================================================
     YOU ARE FLOWN. The helicopter you sit in, its own crew at the controls:
     the ferry's pilot (ferryInputs) on your own flight step, so it is the same
     machine in the same air, with you aboard. While he has a place to go your
     keys do nothing and nobody gets out in the air; on the ground it is an
     ordinary parked helicopter again.
       CBZ.airFlyTo({ to: {x, z, y?}, onLanded, onFail }) -> { phase(), to(x, z), craft } or null
     ============================================================ */
  function autoStep(c, dt) {
    const f = c._auto; f.t += dt;
    if (c.destroyed || (c.maxHp > 0 && c.hp <= 0)) { c._auto = null; f.phase = "failed"; if (f.onFail) f.onFail("lost"); return; }
    heliPhysics(c, ferryInputs(f, dt), dt);
    const gy = floorY(c.pos.x, c.pos.z);
    boxedIn(f, c, dt, c._roof == null ? gy : Math.max(gy, c._roof));
    if (f.phase === "down" && (f.downT += dt) > 1.2) { c._auto = null; c.vx = c.vy = c.vz = 0; f.phase = "landed"; if (f.onLanded) f.onLanded(c); }
  }
  // is somebody else flying the one you sit in (its record says so while its crew has you: city/frontvisit.js)?
  // Then there are no controls to show you and no door to open in the air (controls.js, touch_vehicle.js, seat_exit.js)
  CBZ.airFlown = function (c) { return !!(c && (c._auto || c.sourceRec && c.sourceRec._crewFlies)); };
  /* WHAT ONE HEARS OF IT: the nearest rotor that turns, whoever flies it. A loop of air
     chopped eleven times a second (two blades), the slap on top of it, quieter and duller
     the farther it is. (It was the prison's own, frontier/jail_heli.js; every other helicopter flew without a sound.) */
  let RS = null, rsC = null, rsT = 0;
  function rotorSound(c) {
    const X = CBZ.getAudioCtx && CBZ.getAudioCtx(), bus = CBZ.audioLoopBus && CBZ.audioLoopBus(); if (!X || !bus) return;
    if (!c) { if (RS) { const q = RS; RS = null; try { q.gain.gain.setTargetAtTime(0, X.currentTime, 0.3); q.src.stop(X.currentTime + 1.5); } catch (e) { /* gone */ } } return; }
    if (!RS) try {
      const n = Math.floor(X.sampleRate * 8 / 11), b = X.createBuffer(1, n, X.sampleRate), d = b.getChannelData(0); let seed = 77, lo = 0;
      for (let i = 0; i < n; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; const w = seed / 2147483648 - 1, p = (i / n * 8) % 1, chop = Math.exp(-p * 7); lo += (w - lo) * 0.18; d[i] = lo * (0.35 + 1.5 * chop) + Math.sin(p * 38) * Math.exp(-p * 16) * 0.5; }
      const src = X.createBufferSource(), f = X.createBiquadFilter(), gain = X.createGain(); src.buffer = b; src.loop = true; f.type = "lowpass"; gain.gain.value = 0;
      src.connect(f); f.connect(gain); gain.connect(bus); src.start(); RS = { src: src, f: f, gain: gain };
    } catch (e) { return; }
    const p = CBZ.camera ? CBZ.camera.position : CBZ.player.pos, d = Math.hypot(c.pos.x - p.x, c.pos.y - p.y, c.pos.z - p.z), t = X.currentTime, r = Math.max(0, Math.min(1.15, (c.rotorRate || 0) / 28));
    const near = _aircraftFlying() === c ? 0.6 : 1;                       // (through the cabin wall)
    RS.gain.gain.setTargetAtTime(r < 0.05 ? 0 : 0.55 * near * Math.min(1, 28 / (28 + d * 0.28)), t, 0.15); RS.f.frequency.setTargetAtTime((500 + 5200 / (1 + d / 70)) * (near < 1 ? 0.45 : 1), t, 0.2); RS.src.playbackRate.setTargetAtTime(Math.max(0.2, r), t, 0.2);
  }
  CBZ.onUpdate(12.9, function (dt) {
    if ((rsT -= dt) <= 0) {
      rsT = 0.25; rsC = null; const P = CBZ.player; if (!P || g.state !== "playing") { rotorSound(null); return; }
      let bd = 700; const see = function (c) { if (!c || c.kind !== "heli" || c.destroyed || !c.pos || !(c.rotorRate > 2)) return; const d = Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z); if (d < bd) { bd = d; rsC = c; } };
      see(_aircraftFlying()); for (const f of ferries) see(f.craft); for (const c of worldParked) see(c); for (const s of spinDown) see(s.craft);
      if (!rsC) rotorSound(null);
    }
    if (rsC) rotorSound(rsC);
  });
  CBZ.airFlyTo = function (o) {
    const c = _aircraftFlying();
    if (!c || c.kind !== "heli" || c.destroyed || !o || !o.to) return null;
    if (CBZ.aircraftTank) CBZ.aircraftTank(c, 0.6);
    const f = c._auto = { craft: c, rec: null, to: { x: o.to.x, y: o.to.y != null ? o.to.y : floorY(o.to.x, o.to.z), z: o.to.z }, pilot: null, low: o.low > 0 ? o.low : 0, phase: c.onGround ? "spool" : "climb", t: 0,
      onLanded: o.onLanded || null, onFail: o.onFail || null, cruiseY: o.low > 0 ? o.low : ferryCruiseY(c.pos.x, c.pos.z, o.to.x, o.to.z), best: 1e9, stall: 0, downT: 0, hold: c.heading || 0, dead: false };
    return {
      craft: c, phase: function () { return f.phase; },
      // the place has moved: he turns for it, unless he is already coming down
      to: function (x, z) { if (c._auto !== f || f.phase === "descend" || f.phase === "down") return false; f.to = { x: x, y: floorY(x, z), z: z }; f.best = 1e9; f.cruiseY = Math.max(f.cruiseY, ferryCruiseY(c.pos.x, c.pos.z, x, z)); if (f.phase === "approach") f.phase = "cruise"; return true; },
    };
  };
  function ferryOff(f) {
    const i = ferries.indexOf(f); if (i >= 0) ferries.splice(i, 1);
    f.craft._ferry = null; f.craft._noPilot = false;
    if (f.rec) f.rec._ferry = false;
  }
  // the bird stands on the pad: the pilot steps out, the bird is yours to board
  function ferryLanded(f, surfY) {
    const c = f.craft;
    c.vx = c.vy = c.vz = 0; c.speed = 0; c.onGround = true;
    if (f.pilot && CBZ.cityUnseat) {
      const h = c.heading || 0, rx = Math.cos(h), rz = -Math.sin(h);
      const w = (airframeDims(c).fuselage || 2) * 0.5 + 1.6;
      try { CBZ.cityUnseat(f.pilot, { x: c.pos.x + rx * w, z: c.pos.z + rz * w, y: surfY, ground: false, state: f.pilot.dead ? "dead" : "walk" }); } catch (e) {}
    }
    ferryOff(f);
    f.phase = "landed";
    if (f.rec) {
      const rec = f.rec;
      rec.owned = true; rec.hot = false; rec.reboard = true;
      if (c.externalGroup) parkExternalCraft(c);
      else {
        // the stand-in leaves; the prop stands where it set down
        rec.pos.set(c.pos.x, surfY + (rec.groundOffset || 0), c.pos.z);
        rec.heading = c.heading + (rec.modelYawOffset || 0);
        if (rec.group) { rec.group.position.copy(rec.pos); rec.group.rotation.set(0, rec.heading, 0); rec.group.visible = true; }
        rec.taken = false;
        restorePropCollider(rec);
        disposeGroup(c.group);
      }
    }
    // the blades run down (the penthouse bird's own idle spin eases its rate)
    if (c !== heli && c.externalGroup) spinDown.push({ craft: c, rate: Math.max(10, c.rotorRate || 10) });
    if (f.onLanded) { try { f.onLanded(f); } catch (e) {} }
  }
  function ferryEnd(f, why) {
    const c = f.craft;
    ferryOff(f);
    f.phase = "failed";
    if (f.pilot && f.pilot._npcAttached && CBZ.cityUnseat && c.onGround) {
      try { CBZ.cityUnseat(f.pilot, { state: f.pilot.dead ? "dead" : "walk" }); } catch (e) {}
    }
    if (f.rec) {
      const rec = f.rec;
      rec.taken = false;
      if (!c.destroyed) {
        if (c.externalGroup) parkExternalCraft(c);
        else { if (rec.group) rec.group.visible = true; restorePropCollider(rec); disposeGroup(c.group); }
      }
    }
    if (f.onFail) { try { f.onFail(f, why); } catch (e) {} }
  }
  CBZ.onUpdate(12.7, function (dt) {
    if (g.mode !== "city" && !(CBZ.jailHost && CBZ.jailHost.on)) {      // (the jail that stands in a country: one is flown in to him there)
      if (ferries.length) ferries.length = 0;
      spinDown.length = 0;
      while (crashWrecks.length) { const old = crashWrecks.pop(); if (old && old.grp) disposeGroup(old.grp); }
      return;
    }
    if (g.state !== "playing") return;
    if (evac.length) stepEvac(dt);
    for (let i = crashWrecks.length - 1; i >= 0; i--) {
      const w = crashWrecks[i];
      w.age += dt;
      if (!w.grp || !w.grp.parent || w.age > 45 && (!CBZ.unseenAge || CBZ.unseenAge(w, w.grp))) {
        if (w.grp) disposeGroup(w.grp);
        crashWrecks.splice(i, 1);
        continue;
      }
      if (w.smoke && w.age < 18 && CBZ.cityCrashSmoke && !(w.wet && w.grp.position.y < w.y - 0.8)) {
        w.smokeT -= dt;
        if (w.smokeT <= 0) {
          w.smokeT = 0.24;
          try { CBZ.cityCrashSmoke(w.x, w.y, w.z); } catch (e) {}
        }
      }
    }
    for (let i = ferries.length - 1; i >= 0; i--) {
      const f = ferries[i];
      try { ferryStep(f, dt); } catch (e) { ferryEnd(f, "error"); }
    }
    for (let i = spinDown.length - 1; i >= 0; i--) {
      const s = spinDown[i], c = s.craft, F = _aircraftFlying();
      if (!c.group || c.destroyed || F && F.group === c.group || c._ferry) { spinDown.splice(i, 1); continue; }
      if (c.kind !== "heli") {      // (its propellers, off the engines' own speed)
        const E = c.group.userData.airEngines; enginesRest(E, dt); E.at = CBZ.now || 0;
        animateAirframe(c, 0, dt);
        if (E.list[0].n < .02) { CBZ.airframes.animate(c.group, { gear: 1, turn: 0, running: false, lights: "nav" }, dt); spinDown.splice(i, 1); }
        continue;
      }
      s.rate += (0 - s.rate) * Math.min(1, dt * 0.35);
      spinRotors(c, dt, s.rate);
      if (s.rate < 0.3) spinDown.splice(i, 1);
    }
  });

  // ============================================================
  //  SELF-HEAL + RESET
  // ============================================================
  // a light watchdog: re-place/refresh when a city is (re)built or ownership
  // flips, and tear down the jet meshes if a flag drops. Runs cheap.
  CBZ.onUpdate(13, function (dt) {
    if (g.mode !== "city") {
      // another vehicle world flies its own parked craft: the readout stays
      // up while one of them is flown, and nothing below (Gang City's
      // ownership flags, the penthouse pad) applies there
      if (!(CBZ.vehicleModeOn && CBZ.vehicleModeOn(g.mode)) || !_aircraftFlying()) hideHud();
      return;
    }
    if (!arenaRoot()) return;
    const heliFlag = !!g.cityOwnsHeli, jetFlag = !!g.cityOwnsJet;
    // ownership flip (bought penthouse / jet, or a flag was cleared)
    if (heliFlag !== _lastHeliFlag) { placeHeli(); _lastHeliFlag = heliFlag; }
    if (jetFlag !== _lastJetFlag) { placeJet(); _lastJetFlag = jetFlag; }
    // self-heal: an owned craft that lost its mesh (city rebuilt → new arena root)
    if (heliFlag && (!heli || !heli.group || heli.group.parent !== arenaRoot())) {
      if (heli && _aircraftFlying() !== heli) { disposeGroup(heli.group); heli = null; }
      if (!heli) placeHeli();
    }
    if (jetFlag && (!jet || !jet.group || jet.group.parent !== arenaRoot())) {
      if (jet && _aircraftFlying() !== jet) { disposeGroup(jet.group); jet = null; }
      if (!jet) placeJet();
    }
    if (!_aircraftFlying()) hideHud();
    lateTwin(dt || 0);
    wireRide();
  });

  function teardown() {
    const P = CBZ.player;
    for (const f of ferries) { if (f.craft) f.craft._ferry = null; if (f.rec) { f.rec._ferry = false; f.rec.taken = false; } }
    ferries.length = 0; spinDown.length = 0; twin = null;
    for (const k in due) { if (due[k]) due[k].off(); due[k] = null; }
    if (P && P._aircraft) { P.driving = false; P._aircraft = null; }
    if (P && CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = !P.dead;
    disposeGroup(heli && heli.group); heli = null;
    disposeGroup(jet && jet.group); jet = null;
    if (stolenAir) {
      // A civilian prop group belongs to the airport landmass. World teardown
      // removes that root; disposing it here would free shared airport material /
      // geometry out from under the rebuild. Only module-built stand-ins are ours.
      if (stolenAir.externalGroup) {
        // A city/prison reset keeps the airport root alive. Park the exact flown
        // airframe and restore its detached collider before returning its registry
        // record; simply clearing `taken` left a boardable jet hanging in mid-air
        // with no physical hull after the handoff.
        if (stolenAir.sourceRec && stolenAir.sourceRec.destroyed) {
          detachPropCollider(stolenAir.sourceRec);
          stolenAir.sourceRec.taken = true;
          if (stolenAir.group && stolenAir.group.userData) stolenAir.group.userData.craft = null;
        } else if (stolenAir.group && stolenAir.group.parent && stolenAir.sourceRec) {
          parkExternalCraft(stolenAir);
        } else {
          if (stolenAir.sourceRec) stolenAir.sourceRec.taken = false;
          if (stolenAir.group && stolenAir.group.userData) stolenAir.group.userData.craft = null;
        }
      } else disposeGroup(stolenAir.group);
      stolenAir = null;
    }
    g.cityOwnsJet = false;          // heli/hangar flags belong to realestate's reset
    _lastHeliFlag = false; _lastJetFlag = false;
    hideHud();
  }
  CBZ.cityPlayerAircraftReset = teardown;

  // chain onto the vehicles reset so a new run clears our flight state too
  // (mode.js calls CBZ.cityVehiclesReset on every fresh run). Wrapping a sibling
  // global is the same hook aircraft.js uses for cityWantedReset.
  function bindResetChain() {
    if (CBZ.cityVehiclesReset && !CBZ.cityVehiclesReset._airWrapped) {
      const orig = CBZ.cityVehiclesReset;
      CBZ.cityVehiclesReset = function () { teardown(); return orig.apply(this, arguments); };
      CBZ.cityVehiclesReset._airWrapped = true;
      return true;
    }
    return false;
  }
  // vehicles.js may load before or after us; try now, else on the first tick.
  if (!bindResetChain()) {
    let _bound = false;
    CBZ.onUpdate(14, function () {
      if (_bound) return;
      if (bindResetChain()) _bound = true;
    });
  }

  // ---- WRAP cityHurtPlayer: while the player is flying their OWN aircraft,
  // most of an incoming hit should land on the AIRFRAME (new hp model above),
  // not bare flesh — you're sat inside an armoured cockpit, not standing in
  // the open. We intercept the body-damage call, redirect the bulk of it to
  // damageCraft(), and let a SMALL fraction still reach the pilot (so a
  // sustained beating is still a real threat, and a finishing blast that
  // blows the airframe apart can still kill you). combat.js/death.js define
  // the REAL cityHurtPlayer after we load (index.html order), so this binds
  // lazily on the same onUpdate(14) retry as the reset chain above — never
  // assume load order. Environmental/self-inflicted hits (no attacker info
  // we can attribute to "being shot at while flying", e.g. fall damage) are
  // passed through unchanged; we only intercept while P._aircraft is set.
  const CRAFT_ABSORB = 0.82;     // fraction of incoming damage the airframe eats while flying
  function bindHurtWrap() {
    if (CBZ.cityHurtPlayer && !CBZ.cityHurtPlayer._airWrapped) {
      const orig = CBZ.cityHurtPlayer;
      const wrapped = function (dmg, fromX, fromZ, reason, headshot, attacker, nonlethal, hit) {
        const P = CBZ.player;
        const craft = P && P._aircraft;
        if (craft && !craft.destroyed && dmg > 0) {
          const toCraft = dmg * CRAFT_ABSORB;
          const toPilot = dmg - toCraft;
          damageCraft(craft, toCraft, fromX, fromZ);
          if (toPilot > 0.05) return orig.call(this, toPilot, fromX, fromZ, reason, headshot, attacker, nonlethal, hit);
          return; // fully absorbed by the airframe this hit
        }
        return orig.apply(this, arguments);
      };
      wrapped._airWrapped = true;
      CBZ.cityHurtPlayer = wrapped;
      return true;
    }
    return false;
  }
  if (!bindHurtWrap()) {
    let _hurtBound = false;
    CBZ.onUpdate(14, function () {
      if (_hurtBound) return;
      if (bindHurtWrap()) _hurtBound = true;
    });
  }

  // ordnance-bus adoption, declared at LOAD (CBZ.blastAudit()). An ARRAY
  // because this file loads before systems/impactbus.js does.
  (CBZ.ordnanceBusSites = CBZ.ordnanceBusSites || []).push("air:player-missile-fallback");
})();
