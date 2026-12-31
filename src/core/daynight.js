/* ============================================================
   core/daynight.js — a slow day→dusk→night→dawn cycle. Drives the
   sun's angle/intensity/colour, the ambient hemisphere, fog colour,
   and cranks the tower searchlights up after dark (which is exactly
   when the stealth gets tense).
   Publishes the sky clock for core/sky.js: CBZ.sunAngle (where the
   sun/moon discs sit), CBZ.sunHeight (signed sin — sky.js blends its
   palette tables off it) and CBZ.sunTint (the blended sun colour —
   read here, not from CBZ.sun.color, because city/mode.js overwrites
   the light). The dome's COLOUR is no longer tinted here: sky.js
   paints real palette gradients (blue zenith over a burning horizon
   at dusk) straight into the dome canvas, and a whole-dome multiply
   was flattening that into one orange wash. The horizon seam is
   closed in sky.js at order 99, which repaints the dome's horizon
   stop to the FINAL scene.fog.color after every mode override.

   LIGHT WRITES NOW GO THROUGH core/lights.js. This file used to own
   its own copy of the sun/hemi keyframes (si/hi literals), which
   city/mode.js and modes/survival.js then each re-derived with THEIR
   own literals — three writers, three tuning tables, no way to add a
   fourth term (bounce fill, tone-map gain) without a fourth fight.
   The keyframes now live once in CBZ.lightRig.keys and this file calls
   CBZ.lightRig.daylight(dayness, duskness) for the whole rig. Mode
   overrides that still write the lights by hand are corrected — not
   fought — by CBZ.lightRig.finalize() at order 94.5 (core/gfx.js),
   which runs after every one of them.

   SHADOW RE-CENTERING (texel-snapped): the fixed ortho shadow frustum
   was parked at the world origin, so at city scale most of its shadow
   texels were spent on empty ground far from wherever the player
   actually is — the one place shadow resolution matters. Below we keep
   the day-night cycle's sun angle/colour/timing math untouched and
   ONLY translate the already-computed sun/target positions by the
   player's x/z; core/lights.js stabilizeShadow then snaps the box to
   whole texels on the shadow camera's own axes (the standard CSM
   "texel snapping" trick) after every mode has written the sun.
   city/mode.js (@94) and modes/survival.js (@93) run LATER in the frame
   and still win for their own arenas — this is just the shared default
   so any mode without its own override (or the player before a mode
   claims the light) also gets a player-following, swim-free shadow.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const sun = CBZ.sun, hemi = CBZ.hemi, scene = CBZ.scene, dome = CBZ.skyDome;
  const rig = CBZ.lightRig;

  /* ============================================================
     HOW LONG A DAY IS — one table, per mode, and nobody else types it.

     THE CITY RUNS A GTA DAY: 48 real minutes = 2 s per game minute = 2 real
     minutes per game hour. It used to be 150 s (6 s an hour), so dusk and
     the blue hour flashed past in seconds and night was a lighting effect
     sweeping by rather than a place you could be. Now dusk lasts minutes.

     THE PRISON (escape) keeps its 12-minute day (30 s per game hour): the
     timetable (count, yard, lights-out) is the escape game's pillar and
     systems/prisonschedule.js sizes every block off this table.
     THE ISLAND (survival) keeps 15 min so a disaster round holds its hour.
     THE ISLES (archipelago) run the city's GTA day: it is the world the city
     folds into, and its night is a place you sleep through in a bed, not a
     tint that sweeps past (modes/survival.js grades it, world/island_night.js
     lights it, world/island_lodging.js is where you spend it).
     Everything else (gungame, sharksim, menus) keeps the old 150 s.

     Nobody may hard-code a day length: read CBZ.dayCycleSeconds() (the
     current mode's), CBZ.hourSeconds(), or CBZ.DAY_SECONDS[mode].
     ?daysecs=N overrides the current mode's day (tuning, frozen-loop tools;
     ?daysecs=150 gives back the old toy city day).
     ============================================================ */
  const DEFAULT_CYCLE = 150;
  const MODE_CYCLE = { city: 48 * 60, escape: 720, survival: 900, sharksim: 600, archipelago: 48 * 60 };
  CBZ.DAY_SECONDS = MODE_CYCLE;         // the dial, published where it is read
  let urlDay = 0;
  try {
    const v = +new URLSearchParams((window.location && window.location.search) || "").get("daysecs");
    if (v > 0 && isFinite(v)) urlDay = v;
  } catch (e) {}
  function cycleSecs() {
    if (urlDay > 0) return urlDay;
    const m = CBZ.game && CBZ.game.mode;
    const v = m ? MODE_CYCLE[m] : 0;
    return v > 0 ? v : DEFAULT_CYCLE;
  }
  // "how long is a day here" — systems/dayplan.js (the prison timetable) and
  // city/schedule.js turn in-game hours into real seconds with this, so a
  // change above moves every timetable and nothing has to be retyped.
  CBZ.dayCycleSeconds = cycleSecs;
  CBZ.hourSeconds = function () { return cycleSecs() / 24; };
  const START_PHASE = 0.18; // mid-morning (~10:20)
  let t = START_PHASE;
  /* EVERY RUN STARTS IN THE MORNING, not only the first one of a page. The
     sky clock was set once at parse and then simply ran on across runs, so a
     story restarted forty minutes into a session ("sworn in this morning")
     opened at whatever hour the last life had reached: often night, and a
     new-moon night is a black sky. A mode that starts a run calls this; the
     pace clock (gameplay rhythm) is untouched. */
  CBZ.dayRestart = function () { t = START_PHASE; };
  // the sky clock, exposed for the multiplayer world save (net/netpersist.js):
  // no arg reads the phase 0..1; a number sets it (host restoring a saved day)
  CBZ.dayPhase = function (v) { if (v != null && isFinite(v)) t = (((+v) % 1) + 1) % 1; return t; };
  // the SKY CALENDAR: which day it is by the sun. Use it only for things
  // that pair with the hour of day (schedules, the moon, "tomorrow morning").
  // Gameplay rhythm (rent, faucets, ageing, elections) uses the PACE clock.
  let dayN = 0;
  CBZ.dayCount = function (v) { if (v != null && isFinite(v)) dayN = Math.max(0, Math.floor(+v)); return dayN; };
  CBZ.dayTime = function () { return dayN + t; };   // continuous sky-days-elapsed clock
  // seconds the ropeways have run, one count for all of them: in a room the host's (net/netseen.js), so a chair is where it is for everybody
  let ropeT = 0;
  CBZ.ropeTime = function (v) { if (v != null && isFinite(v)) ropeT = +v; return ropeT; };
  if (CBZ.onUpdate) CBZ.onUpdate(10.55, function (dt) { ropeT += dt; });

  /* ============================================================
     THE ONE CLOCK ON EVERY WALL, WRIST AND SCREEN.

     CBZ.clock reads the sky (dayPhase 0 = 06:00) and nothing else, in every
     mode (city, jail, island, disaster): a watch, a wall clock, the phone,
     a departure board and a dossier all ask here, so they can never differ.

       CBZ.clock.hour()        0..24, the minutes as the fraction
       CBZ.clock.text()        "3:07 PM"  (12 hour, no leading zero)
       CBZ.clock.textAt(h)     the same for any hour (0..24, wraps)
       CBZ.clock.textIn(secs)  what the clock will read `secs` real seconds
                               from now (a timetable that counts in seconds)
       CBZ.clock.hands(h?)     { h, m, s } angles in radians, clockwise from 12
       CBZ.clock.minute()      whole game minutes since midnight (changes
                               once a game minute: repaint on it)
       CBZ.clock.hang(site)    a wall/tower clock face asks for its hands,
                               or puts up a lit one (core/clockface.js: also
                               digits, screen and turn)
     ============================================================ */
  function clockHour() {
    const p = CBZ.dayPhase ? CBZ.dayPhase() : 0.1667;      // no sky: ten past ten
    return (((p * 24 + 6) % 24) + 24) % 24;
  }
  function clockMinuteAt(h) { return ((Math.floor(h * 60 + 1e-6) % 1440) + 1440) % 1440; }
  CBZ.clock = {
    hour: clockHour,
    minute: function () { return clockMinuteAt(clockHour()); },
    textAt: function (h) {
      h = +h; if (!isFinite(h)) h = 12;
      const mn = clockMinuteAt(h), H = Math.floor(mn / 60), M = mn % 60;
      return ((H % 12) || 12) + ":" + (M < 10 ? "0" : "") + M + (H < 12 ? " AM" : " PM");
    },
    text: function () { return CBZ.clock.textAt(clockHour()); },
    textIn: function (secs) { return CBZ.clock.textAt(clockHour() + (+secs || 0) / CBZ.hourSeconds()); },
    hands: function (h) {
      h = h == null ? clockHour() : +h;
      const TAU = Math.PI * 2, sec = ((h * 3600) % 60 + 60) % 60, m = (((h * 60) % 60) + 60) % 60 + sec / 60;
      return { h: (((h % 12) + 12) % 12) / 12 * TAU, m: m / 60 * TAU, s: sec / 60 * TAU };
    },
    _q: [],
    hang: function (site) { if (CBZ.clock._hang) return CBZ.clock._hang(site); CBZ.clock._q.push(site); return null; },
  };

  /* ============================================================
     THE PACE CLOCK — gameplay rhythm, not the sun.

     Hunger, rent, pay cycles, loot faucets, elections, approval, ageing,
     rebuild timers and restocks were all tuned when a day was 150 real
     seconds. Stretching the sky to 48 minutes must not make the game 19x
     slower, so those systems count PACE DAYS: one pace day is
     CBZ.PACE_DAY_SECONDS (150) real seconds of play, whatever the sun does.
     A plain real-time accumulator (persisted by net/netpersist.js), plus the
     same fraction of any sky skip, so sleeping through the night still
     moves the world on exactly as it used to.

       CBZ.paceTime()          continuous pace-days elapsed (getter/setter)
       CBZ.paceDay()           integer pace day
       CBZ.advanceClock(days)  THE skip: moves the sun, the sky calendar and
                               the pace clock together (sleep, wait, tools)
     ============================================================ */
  const PACE_DAY = 150;
  CBZ.PACE_DAY_SECONDS = PACE_DAY;
  let pace = 0;
  CBZ.paceTime = function (v) { if (v != null && isFinite(v)) pace = Math.max(0, +v); return pace; };
  CBZ.paceDay = function () { return Math.floor(pace); };
  CBZ.advanceClock = function (days) {
    days = +days;
    if (!(days > 0) || !isFinite(days)) return;
    const p = t + days;
    dayN += Math.floor(p);
    t = p - Math.floor(p);
    pace += days;
  };

  /* CBZ.dayJump(hour) — move the clock FORWARD to the next `hour` (0..24),
     as if the hours between had passed (sun, calendar and pace together).
     `dayJumps` counts the jumps: a timetable (systems/prisonschedule.js)
     replays the block it lands in, so jumping to 07:00 starts the yard move
     and to 18:30 the evening return exactly as the real hour would. */
  CBZ.dayJumps = 0;
  CBZ.dayJump = function (hour) {
    hour = +hour;
    if (!isFinite(hour)) return (t * 24 + 6) % 24;
    const want = (((hour - 6) / 24) % 1 + 1) % 1;
    const d = ((want - t) % 1 + 1) % 1;
    if (d > 1e-6) CBZ.advanceClock(d);
    CBZ.dayJumps++;
    return (t * 24 + 6) % 24;
  };

  // fog keyframes across the day (0..1). The LIGHT keyframes moved to
  // core/lights.js (CBZ.lightRig.keys) so all three writers share one table;
  // fog colour is still owned here because sky.js's horizon seam law is keyed
  // to scene.fog.color and nothing else may write it.
  // dusk fog is a touch deeper than the old 0xff9e6b pastel — the haze near
  // the streets goes warm, while the actual horizon BURN lives in sky.js.
  // Neutral blue-grey aerial perspective. The former saturated baby-blue fog
  // turned every fully fogged dry surface and distant mountain into what looked
  // like a second flat water material from aircraft.
  const FOG = { day: 0xb6c4c8, dusk: 0xf09a68, night: 0x16243f };

  const _a = new THREE.Color(), _b = new THREE.Color();
  const _key = new THREE.Vector3();
  function smooth(e0, e1, x) {
    const k = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return k * k * (3 - 2 * k);
  }
  // perceived darkness 0..1 from the sun's signed height (see nightAmount)
  function nightCurve(up) { return smooth(0.14, -0.20, up); }
  // how much of the daytime sky light is left (the haze follows this)
  function skyLight(up) { return smooth(-0.20, 0.25, up); }
  CBZ.nightCurve = nightCurve;
  function mixHex(h1, h2, k, out) { _a.setHex(h1); _b.setHex(h2); return out.copy(_a).lerp(_b, k); }
  // reused scratch colours — this runs every frame, so don't allocate here
  const sunC = new THREE.Color(), fogC = new THREE.Color();

  // fallback keyframes for the (impossible, but cheap to guard) case where
  // core/lights.js did not install the rig — keeps this file standalone-safe.
  const FALLBACK = { si: [0.20, 1.18], hi: [0.34, 0.72], sun: [0x6f86c0, 0xfff4e0], dusk: 0xff8a3a };

  // last texel-snapped recenter offset actually applied — compared each frame
  // so we only poke renderer.shadowMap.needsUpdate when the light truly moved
  // by a full texel (a sub-texel wobble is invisible; flagging it anyway would
  // just fight core/renderer.js's own tier-based update cadence for nothing).
  let _snapX = 0, _snapZ = 0, _snapWidth = 0;
  const sunTarget = CBZ.sunTarget;

  function blackoutWish() {
    let v = +CBZ.blackout || 0; const A = CBZ.blackoutAsk; if (A) for (const who in A) if (+A[who] > v) v = +A[who];
    return Math.max(0, Math.min(1, v));
  }
  CBZ.onAlways(2, function (dt) {
    const cyc = cycleSecs();
    if (t + dt / cyc >= 1) dayN++;            // midnight wrap → next calendar day
    t = (t + dt / cyc) % 1;
    if (dt > 0) pace += dt / PACE_DAY;        // gameplay pace: real seconds, never the sun

    // sun arcs across the sky; height drives "how day" it is
    const ang = t * Math.PI * 2;
    const up = Math.sin(ang);                 // -1 night .. 1 noon
    CBZ.sunAngle = ang; // core/sky.js places the sun/moon discs from this
    // published BEFORE the rig runs: lights.js keys every term off it
    CBZ.sunHeight = up;
    /* THE KEY COMES FROM THE SKY, NEVER FROM UNDER THE GROUND. This used to be
       (cos, sin, ...) straight through the night, i.e. a "sun" 95 m below the
       prison lighting the undersides of the catwalks. Past twilight the key
       is the MOON at the opposite point (where sky.js draws it), and either
       body's elevation is floored at ~12 degrees so the 70 m shadow box never
       has to hold a horizontal shadow. */
    if (rig && rig.keyDir) {
      rig.keyDir(ang, 0.2, _key);
      sun.position.set(_key.x * 80, _key.y * 95, -10);
    } else {
      sun.position.set(Math.cos(ang) * 80, Math.max(0.2, Math.abs(up)) * 95, -10);
    }
    if (sunTarget) sunTarget.position.set(0, 0, 18);

    // Re-center the frustum on the player (texel-snapped) instead of the
    // world origin — same relative sun offset/angle above, just translated.
    // Guarded: CBZ.player doesn't exist at boot/menu, and modes that run their
    // own override later this frame (city @94, survival @93) simply redo this
    // with their own focus point, so double-applying here is harmless.
    const P = CBZ.player && CBZ.player.pos;
    if (P && sunTarget) {
      const info = CBZ.shadowFrustumInfo ? CBZ.shadowFrustumInfo() : null;
      const texel = (info && info.texel > 0) ? info.texel : 0;
      // (the texel snap itself is taken in LIGHT space, after every writer,
      //  by core/lights.js stabilizeShadow; a world x/z floor here is only
      //  the light's grid when the sun is overhead)
      const ox = P.x, oz = P.z;
      sun.position.x += ox; sun.position.z += oz;
      sunTarget.position.x += ox; sunTarget.position.z += oz;
      // Normal movement marks the map dirty and lets renderer.js coalesce it.
      // A teleport or a mode-owned shadow-frustum resize must bypass that cap:
      // otherwise the old shadow projection can remain visible for up to one
      // cadence interval after an abrupt scene change.
      const dx = Math.abs(ox - _snapX), dz = Math.abs(oz - _snapZ);
      const width = info && info.width > 0 ? info.width : 140;
      const widthChanged = _snapWidth > 0 && Math.abs(width - _snapWidth) > 0.001;
      const moved = dx >= Math.max(texel || 0.001, 0.25) || dz >= Math.max(texel || 0.001, 0.25);
      const jumped = Math.max(dx, dz) > Math.max(8, width * 0.1);
      if (CBZ.renderer && (moved || widthChanged)) {
        if (CBZ.requestShadowUpdate) CBZ.requestShadowUpdate(_snapWidth === 0 || widthChanged || jumped);
        else CBZ.renderer.shadowMap.needsUpdate = true;
      }
      if (moved || widthChanged || _snapWidth === 0) { _snapX = ox; _snapZ = oz; }
      _snapWidth = width;
    }

    const dayness = Math.max(0, up);          // 0 at/under horizon (geometry)
    const duskness = Math.max(0, 1 - Math.abs(up) * 3); // glow near horizon

    // ---- the whole light rig in one call (sun colour+intensity, hemisphere
    //      intensity AND its sky/ground colours, and the ground-bounce fill).
    //      One shared keyframe table, so a mode override can reproduce the
    //      exact same look by calling the same function with its own focus.
    if (rig && rig.daylight) {
      rig.daylight(dayness, duskness, sunC);
    } else {
      mixHex(FALLBACK.sun[0], FALLBACK.sun[1], dayness, sunC);
      if (duskness > 0) { _b.setHex(FALLBACK.dusk); sunC.lerp(_b, duskness * 0.7); }
      sun.color.copy(sunC);
      sun.intensity = FALLBACK.si[0] + (FALLBACK.si[1] - FALLBACK.si[0]) * dayness;
      hemi.intensity = FALLBACK.hi[0] + (FALLBACK.hi[1] - FALLBACK.hi[0]) * dayness;
    }

    // ---- fog colour (the sky seam's source of truth — see sky.js @99) ----
    // The haze is lit by the SKY, and the sky stays bright long after the
    // sun is low: blending it on raw sin(sun) turned the fog 70% midnight-blue
    // an hour before sunset. Full day haze down to ~14 degrees, midnight haze
    // once nautical twilight is over.
    mixHex(FOG.night, FOG.day, skyLight(up), fogC);
    // the warm haze is SUNLIT haze: it outlives the disc by a few degrees,
    // then the blue hour owns the air (it was going brown at -7 degrees)
    const warmAir = duskness * Math.max(0, Math.min(1, 1 + up / 0.07));
    if (warmAir > 0) { _b.setHex(FOG.dusk); fogC.lerp(_b, warmAir * 0.6); }
    if (up < 0 && up > -0.2) { _b.setHex(0x2a3c6e); fogC.lerp(_b, Math.max(0, 1 - Math.abs(up + 0.1) / 0.1) * 0.5); }
    // Aerial perspective is BLUER than the light that made it (Rayleigh
    // scattering is what fog IS). Pushing the daytime haze a few percent
    // toward the hemisphere's sky colour is what stops distant geometry
    // reading as "the same grey, just faded".
    if (hemi && hemi.color && dayness > 0) {
      fogC.lerp(hemi.color, 0.14 * dayness * (1 - duskness));
    }

    // the city's night air is the place's own (core/lights.js cityHaze)
    if (rig && rig.cityHaze && CBZ.game && CBZ.game.mode === "city") rig.cityHaze(fogC);

    // the sky's sun DISC reads this (CBZ.sun.color gets overwritten by the
    // city's constant-light override at @94, so it can't be the source)
    (CBZ.sunTint || (CBZ.sunTint = new THREE.Color())).copy(sunC);
    if (scene.fog) scene.fog.color.copy(fogC);
    // dome tint stays WHITE here: sky.js paints the real palette (deep-blue
    // zenith over the sunset burn) into the canvas, and a global multiply
    // would double-apply the mood and kill the blue zenith at dusk. We still
    // write it EVERY frame so survival's disaster tint (@93, runs after us)
    // can't go stale when you leave that mode — sky.js divides its horizon
    // stop by whatever tint survives the frame, so the fog seam stays closed.
    /* ...but for THE CITY'S NIGHT, which takes the whole dome down (core/
       lights.js citySky: a moonless night furthest). The authored night
       palette is a mid blue once it has been through the tone map. It is the
       tint, not the painted colours, because the canvas is 8 bits of linear
       light and a zenith of (1, 1, 3) has three steps in it; and it is written
       here, first thing in the frame, because the sea reflects this dome long
       before sky.js runs. sky.js divides its horizon stop by it, so the seam
       with the haze stays exact. */
    const domeK = rig && rig.citySky && CBZ.game && CBZ.game.mode === "city" ? rig.citySky() : 1;
    if (dome) dome.material.color.setRGB(domeK, domeK, domeK);

    /* HOW DARK IT LOOKS, not where the sun is. `nightAmount` is what ~80
       consumers use to decide "lamps on" (street lights, windows, neon, car
       lamps, the searchlights' gain, water, guards' torches). It was
       1 - sin(sun), so it read 0.5 at 30 degrees of elevation: the lamps came
       on mid-afternoon (world/island_roads.js even carried a note about noon
       lamps). Now it is a twilight curve: 0 until the sun is ~8 degrees up,
       ~0.37 at sunset, ~0.55 two degrees under (the neon threshold), 1 once
       nautical twilight is over. Lights come on at dusk. */
    const nightAmt = nightCurve(up);
    CBZ.dayness = dayness;
    CBZ.duskness = duskness;
    CBZ.nightAmount = nightAmt;
    /* WHAT THE LAMPS AND THE WINDOWS BURN BY. The night, unless the country has put its
       lights out: CBZ.blackout, 0 as always .. 1 everything out, set by whoever has a reason
       (a script, a cheat), or a wish in CBZ.blackoutAsk under the asker's own name (.war: air
       raids, city/warhome.js). The highest wins and nobody writes over anybody. It goes over five seconds.
       Whatever is a light of the town asks litAmount; whatever asks how dark it is (the sky,
       car lamps, torches, who goes to bed) still asks nightAmount. Rooms keep their light
       inside: it is the street that sees none of it. */
    const boWant = CBZ.game && CBZ.game.mode === "city" ? blackoutWish() : 0, boNow = CBZ.blackoutNow || 0, boStep = Math.min(0.1, dt > 0 ? dt : 0) / 5;
    CBZ.blackoutNow = Math.abs(boWant - boNow) <= boStep ? boWant : boNow + Math.sign(boWant - boNow) * boStep;
    CBZ.litAmount = nightAmt * (1 - CBZ.blackoutNow);
    for (const sl of CBZ.searchlights) {
      // A KNOCKED-OUT LIGHT STAYS OUT. entities/searchlight.js drops a
      // sabotaged beam to 0.15/0.02/0.04 in its own updater — and core/loop.js
      // walks CBZ.updaters BEFORE CBZ.always, so this loop ran afterwards and
      // put every disabled tower straight back on full night gain. Sabotaging
      // a searchlight did nothing you could see, which is the whole point of
      // sabotaging one. (Found while giving escape mode a real night: the
      // longer the dark gets, the more that beam is worth killing.)
      if (sl.disabled > 0) continue;
      if (sl.selfLit) continue;   // entities/searchlight.js drives its own night gain
      if (sl.spot) sl.spot.intensity = 0.4 + nightAmt * 1.8;
      // ...AND A BEAM THAT IS HOLDING THE PLAYER OWNS ITS OWN OPACITY. The
      // other half of the same fault, found by the same route: searchlight.js
      // flushes the pool that has caught you to red and throbs it (its
      // JAIL_SEARCHLIGHT_DETECT feedback, the visible half of the heat
      // detection.js is applying), and this loop wrote the flat night ramp
      // straight back over both every frame. Being lit up looked exactly like
      // not being lit up. The lamp's GAIN still follows the night here; only
      // the caught-beam throb is left to the file that owns it.
      if (sl._hot) continue;
      if (sl.cone) sl.cone.material.opacity = 0.05 + nightAmt * 0.14;
      if (sl.pool) sl.pool.material.opacity = 0.12 + nightAmt * 0.22;
    }
  });
})();
