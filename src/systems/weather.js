/* ============================================================
   systems/weather.js — Dynamic weather.

   Rain that comes and goes: a target intensity drifts over minutes
   so storms build, peak, and fade rather than snapping on/off. What falls is
   ONE instanced draw (THE FALL below): thousands of streaks, flakes or grains
   in a box that travels with the camera, moved entirely in the vertex shader
   by the one wind.

   Atmosphere:
   - fog darkens / desaturates a touch while it rains (restored when dry).
   - lightning: occasional bright flashes of CBZ.hemi + a rolling thunder
     tone — but ONLY at night (CBZ.sunHeight < 0), so daytime stays
     calm and the night storms feel genuinely ominous.

   Everything runs in onAlways so the weather keeps living on the title
   / pause screens too. A drop costs the CPU nothing.

   ------------------------------------------------------------------
   WEATHER IS AN ENGINE PILLAR, NOT A CITY FEATURE (2026-08-02).

   systems/disasters.js used to fork this file four times: the lightning
   storm, the flash flood, the hurricane and the blizzard each built their
   OWN CBZ.fx.particleCloud of rain or snow, and the hurricane additionally
   invented its own wind vector — so the game carried three unrelated wind
   fields (this one, the hurricane's, the tornado's Rankine core) and two
   unrelated rain implementations. A disaster that darkens the sky should
   be DRIVING the weather, not shipping a private copy of it.

       CBZ.weatherDrive({rain, snow, wind, windDir:{x,z}, fog, fogColor,
                         lightning}, holdSecs)

   is the one-line adoption. It OVERRIDES the drifting auto-storm for as
   long as the caller keeps re-asserting it (call it every frame from an
   `active()` and pass a short hold), then releases smoothly back to
   whatever the ambient weather was doing. Everything downstream — the
   pooled rain cloud, the fog darkening, the wet-asphalt material ramp
   (world/materials.js reads CBZ.weather.intensity), the wet-grip penalty
   (city/vehicles.js:2240), the night lightning, the sky's rain term — is
   already keyed off this module and needs no edit at all.

   `CBZ.weatherWind()` is the ONE wind vector. The tornado's Rankine field
   stays local to its own funnel (it is a different physical object) and
   already biases off this one.

   DYNAMIC_WEATHER stays the gate on the AMBIENT drifting storm — the thing
   the owner switched off because camera-centred sprites looked painted on
   the HUD. With it false the module is inert until something drives it,
   which is byte-identical to the old stub for every existing consumer:
   intensity stays 0, so no fog tint, no lightning, no wet asphalt, no
   particles. WEATHER_DRIVE=false additionally refuses the new API, which
   is the one-line revert to private per-disaster rain.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  // Never throw at load: bail unless the engine + THREE + scene/camera exist.
  if (!CBZ || !window.THREE || !CBZ.scene || !CBZ.camera) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  // The AMBIENT drifting storm. Off by default (owner call, unchanged).
  const AUTO = CFG.DYNAMIC_WEATHER === true;
  // The DRIVEN layer — a disaster (or any future scripted event) asking the
  // real weather for rain/snow/wind/fog. Independent one-line revert.
  if (CFG.WEATHER_DRIVE == null) CFG.WEATHER_DRIVE = true;
  const THREE = window.THREE;

  const scene = CBZ.scene;
  const cam = CBZ.camera;

  // ---- tunables -------------------------------------------------------
  // how many drops a full storm is, by the live quality tier
  const PHONE = CBZ.deviceClass === "phone", TABLET = CBZ.deviceClass === "tablet";
  const DROPS = PHONE ? 1800 : TABLET ? 3600 : 8000;
  function maxDrops() { return Math.round(DROPS * (CBZ.qScale ? CBZ.qScale(0.35, 1) : 0.6)); }
  // OWN STREAM. It used to bind CBZ.econ.rng — adding
  // draws to a SHARED stream, the exact order-fragility the determinism law
  // bans. Weather is runtime-only FX, so a private stream is correct.
  const rng = CBZ.seedStream ? CBZ.seedStream("weather") : Math.random;

  // ---- intensity state machine ---------------------------------------
  // intensity 0..1 eases toward `target`; target re-rolls every few mins.
  let intensity = 0;            // EFFECTIVE (max of ambient and driven)
  let autoI = 0, autoW = 0;     // the ambient storm's own eased state
  let target = 0;
  let phaseT = 6 + rng() * 8;   // seconds until first weather decision
  let wind = 0;                 // current wind SPEED (units/sec)
  let windTarget = 0;
  // ONE wind bearing for the whole game, as a unit vector. The old pair of
  // booleans (windAxis 0/1) could only blow along a world axis, which is why
  // the hurricane could not use it and grew its own.
  let windX = 1, windZ = 0;
  let windTX = 1, windTZ = 0;

  /* THE DAY'S WEATHER IS A LIST, the same on every machine: the n-th stretch of it comes from the
     world's seed and n alone. Two players in one room need only agree which one it is and how
     long it still lasts (CBZ.weatherDay; net/netcrowd.js). */
  let nth = 0;
  function rollWeather() {
    const rng = CBZ.seedStream ? CBZ.seedStream("weather:" + nth) : Math.random; nth++;
    // ~45% of the time it's dry-ish; otherwise a drizzle→downpour.
    const r = rng();
    if (r < 0.45) target = 0.0 + rng() * 0.08;          // basically clear
    else if (r < 0.78) target = 0.25 + rng() * 0.3;      // light/moderate rain
    else target = 0.7 + rng() * 0.3;                     // heavy storm
    // weather lasts on the order of minutes
    phaseT = 70 + rng() * 110;
    // new wind direction & strength each phase
    windTarget = rng() * (4 + target * 7);
    const a = rng() * Math.PI * 2;
    windTX = Math.cos(a); windTZ = Math.sin(a);
  }

  /* ---- THE DRIVEN LAYER --------------------------------------------------
     A caller asserts a weather STATE and a hold time. While the hold is live
     the driven values win; once it lapses they release over RELEASE seconds
     so a disaster ending does not snap the sky. Nothing accumulates, so a
     driver that dies mid-event simply stops being re-asserted. */
  const RELEASE = 3.5;          // seconds to bleed a lapsed drive back to ambient
  const drv = { rain: 0, snow: 0, ashfall: 0, wind: 0, wx: 1, wz: 0, fog: 0, fogColor: -1, lightning: 0, pool: 0, cover: -1, clear: 0, deck: 0 };
  let drvHold = 0;              // seconds of assertion left
  /* ASH KEEPS ITS OWN CLOCK. The deposit outlives the sky by design — the
     eruption's fog has to bleed back in three and a half seconds while the
     blanket on the ground lies there and erodes over minutes — so the ash
     hold is INDEPENDENT of drvHold. An ash-only assertion (the aftermath
     scar tick) must not keep drvHold alive, or the eruption's brown fog
     would be frozen over a finished eruption forever. */
  const ash = { x: 0, z: 0, wx: 1, wz: 0, amount: 0, reach: 60, lobe: 3, spread: 0.06 };
  let ashHold = 0;
  let snowMix = 0;              // 0 = rain look, 1 = snow look (eased)
  /* ASH GRAINS IN THE AIR — the third look of the ONE particle cloud. Fine
     tephra falls at 1-3 m/s (rain ~9, snow ~1.5) as small dark-grey grit, and
     standing in it is what an ashfall LOOKS like from the inside: the grains
     streaming past and the far side of the street gone grey. It is NOT rain:
     `ashfall` never enters `intensity`, because intensity is the wetness
     every road, tyre and puddle in the game reads, and ash does not make
     asphalt wet. It only feeds the particle count and the ash look. */
  let ashMix = 0;

  CBZ.weatherDrive = function (spec, holdSecs) {
    if (CFG.WEATHER_DRIVE === false || !spec) return false;
    if (Number.isFinite(spec.rain)) drv.rain = Math.max(0, Math.min(1, +spec.rain));
    if (Number.isFinite(spec.snow)) drv.snow = Math.max(0, Math.min(1, +spec.snow));
    if (Number.isFinite(spec.ashfall)) drv.ashfall = Math.max(0, Math.min(1, +spec.ashfall));
    // `pool`: metres of STANDING WATER the driver is asserting on the ground.
    // The one-word adoption for a flood — a caller that already darkens the
    // sky through this function floods the streets by adding one field, and
    // the swimmer, the drowning, the buoyancy and the gore medium follow
    // because they all read city/waterfield.js's mask. See groundTick().
    if (Number.isFinite(spec.pool)) drv.pool = Math.max(0, +spec.pool);
    // `cover`: 0..1 snow lying on the ground, asserted rather than accumulated
    // (a blizzard that has to whiten an island in 17 s cannot wait for the
    // ambient snowfall integrator). -1 means "don't override".
    if (Number.isFinite(spec.cover)) { drv.cover = Math.max(0, Math.min(1, +spec.cover)); drv.coverRate = spec.coverRate > 0 ? +spec.coverRate : 0; }
    if (Number.isFinite(spec.wind)) drv.wind = Math.max(0, +spec.wind);
    if (spec.windDir) {
      const m = Math.hypot(+spec.windDir.x || 0, +spec.windDir.z || 0);
      if (m > 1e-4) { drv.wx = (+spec.windDir.x) / m; drv.wz = (+spec.windDir.z) / m; }
    }
    if (Number.isFinite(spec.fog)) drv.fog = Math.max(0, Math.min(1, +spec.fog));
    if (spec.fogColor != null) drv.fogColor = +spec.fogColor;
    if (Number.isFinite(spec.lightning)) drv.lightning = Math.max(0, Math.min(1, +spec.lightning));
    drv.bolts = !!spec.bolts;            // (he throws his own, from where his storm is: no stray flash and thunder of ours on top)
    /* `clear`: 0..1, the cloud deck OPEN overhead here — a hurricane's eye.
       The overcast is normally rain-implied and clears over half a minute
       (WEATHER_SLOW_CLEAR), which would keep a grey lid over an eye that
       passes in seconds. A driver asserting `clear` caps the deck at
       1 - clear and opens it on the FAST ease; it closes again on the fast
       ease the moment the driver stops asserting it (the back wall). */
    /* `deck`: 0..1 cloud overhead said outright, for a sky that closes before
       anything falls out of it (a supercell, an ash cloud, a smoke pall). */
    drv.deck = Number.isFinite(spec.deck) ? Math.max(0, Math.min(1, +spec.deck)) : 0;
    drv.clear = Number.isFinite(spec.clear) ? Math.max(0, Math.min(1, +spec.clear)) : 0;
    /* `ash`: ashfall LYING ON THE GROUND, as a wedge rather than a scalar —
       the fall has a source, a bearing and an outside, and a caller that
       handed over one number could only ever paint the whole map. amount is
       NOT clamped to 1: it is peak deposit / blanket depth, and a big
       eruption lays several times the blanket depth on its axis. The shader
       clamps per fragment, so the >1 headroom is exactly the area of ground
       that reads as fully blanketed — and that area SHRINKING is how the
       aftermath thins. */
    if (spec.ash) {
      const A = spec.ash;
      if (Number.isFinite(A.srcX)) ash.x = +A.srcX;
      if (Number.isFinite(A.srcZ)) ash.z = +A.srcZ;
      const am = Math.hypot(+A.windX || 0, +A.windZ || 0);
      if (am > 1e-4) { ash.wx = (+A.windX) / am; ash.wz = (+A.windZ) / am; }
      if (Number.isFinite(A.amount)) ash.amount = Math.max(0, Math.min(6, +A.amount));
      if (A.reach > 0) ash.reach = +A.reach;
      if (A.lobe > 0) ash.lobe = +A.lobe;
      if (Number.isFinite(A.spread)) ash.spread = Math.max(0, Math.min(1, +A.spread));
      ashHold = Math.max(ashHold, holdSecs > 0 ? +holdSecs : 0.5);
    }
    // An ash-ONLY spec leaves the atmospheric hold alone (see the note on
    // ashHold above). Anything else — including an empty spec, which is what
    // every pre-ash caller effectively was — keeps the old behaviour exactly.
    const atmos = Number.isFinite(spec.rain) || Number.isFinite(spec.snow) || Number.isFinite(spec.ashfall) ||
      Number.isFinite(spec.pool) || Number.isFinite(spec.cover) ||
      Number.isFinite(spec.wind) || spec.windDir != null ||
      Number.isFinite(spec.fog) || spec.fogColor != null || Number.isFinite(spec.lightning);
    if (atmos || !spec.ash) drvHold = Math.max(drvHold, holdSecs > 0 ? +holdSecs : 0.5);
    return true;
  };
  // RELEASE IS NOT A SNAP. Dropping the hold lets the tick below bleed every
  // driven field to zero over RELEASE seconds — a disaster ending has to let
  // the rain thin out and the light come back, because that easing IS the
  // all-clear now that nothing prints one.
  CBZ.weatherRelease = function () { drvHold = 0; ashHold = 0; };
  /* THE CALM BETWEEN DISASTERS (systems/disasters.js's director). Release is
     the sky easing back; SETTLE is the island drying out: the snow a
     blizzard laid, the standing water and the storm deck all have to be gone
     within `secs`, because the next disaster starts on a clear island. The
     ambient clocks (seven minutes to melt, half a minute to clear) are for a
     world nobody is about to hit again. The ash blanket is NOT touched: it is
     a scar with its own erosion clock, like a crater or a burn. */
  let settleT = 0, settleCover = 0, settlePool = 0;
  CBZ.weatherSettle = function (secs) {
    drvHold = 0;
    secs = Math.max(0.05, +secs || 8);
    settleT = secs;
    settleCover = cover / secs; settlePool = Math.max(pool, poolAmb) / secs;
  };
  CBZ.weatherSettling = function () { return settleT > 0; };
  CBZ.weatherDay = {
    now: function () { return [nth, phaseT, autoI, autoW, poolAmb, cover, windX, windZ, overcast]; },
    set: function (a, all) {
      if (nth !== a[0]) { nth = Math.max(0, a[0] - 1); if (a[0] > 0) rollWeather(); }
      phaseT = a[1];
      if (all || Math.abs(autoI - a[2]) > 0.2) { autoI = a[2]; autoW = a[3]; }
      if (all) { poolAmb = a[4]; cover = a[5]; windX = a[6]; windZ = a[7]; overcast = a[8]; }
    },
    strike: function (a) { flash = a[0]; flashT = a[1]; pendingThunder = a[2]; strikeCD = 6; },
    said: null,                                              // (a bolt fell: [how bright, how long, thunder after])
  };
  // THE one wind vector. Anything that needs "which way is the wind blowing"
  // reads this — never a private bearing.
  const _windOut = { x: 1, z: 0, speed: 0 };
  CBZ.weatherWind = function () {
    _windOut.x = windX; _windOut.z = windZ; _windOut.speed = wind;
    return _windOut;
  };

  /* ---- THE FALL ----------------------------------------------------------
     What is in the air between you and the end of the street. It was up to 800
     dots moved one by one on the CPU inside 16 m, so a hurricane was a few
     white scratches and a blizzard was a dozen floating discs.

     Now: a box of seeds round the camera, wrapped by the vertex shader, one
     instanced quad each, drawn ALONG its own velocity (fall + wind) for the
     length a shutter would catch. Three looks of one program, by uMix:
       rain   thin glassy streaks, brighter against the dark, lying down as the
              wind gets up;
       snow   soft flakes that wander, and streak too when it blows;
       ash    small dark grit, slow.
     Lit by the sky it falls out of, so it glows in a lightning flash and is
     nearly invisible at night until it crosses a light. */
  const BOX = new THREE.Vector3(30, 18, 30);
  const fallU = {
    uCam: { value: new THREE.Vector3() }, uBox: { value: BOX }, uOff: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3(0, -25, 0) },
    uMix: { value: new THREE.Vector3(0, 0, 0) }, uOp: { value: 0 }, uT: { value: 0 }, uCol: { value: new THREE.Color(1, 1, 1) },
    // YOUR OWN LIGHT IN IT (systems/playerflashlight.js: the torch, the phone,
    // the car you drive): lens + gain, the way it points + the cosine of its
    // half-angle. A drop crossing the beam flares and is gone, and the ones
    // outside it stay as dark as the night: that is what rain looks like from
    // behind a torch. Gain 0 = no beam, no work.
    uLo: { value: new THREE.Vector4(0, 0, 0, 0) }, uLd: { value: new THREE.Vector4(0, 0, 1, 0.9) },
  };
  const fallGeo = new THREE.InstancedBufferGeometry();
  (function () {
    fallGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    fallGeo.setIndex([0, 1, 2, 0, 2, 3]);
    const sd = new Float32Array(DROPS * 4);
    for (let i = 0; i < sd.length; i++) sd[i] = rng();
    fallGeo.setAttribute("aS", new THREE.InstancedBufferAttribute(sd, 4));
    fallGeo.instanceCount = 0;
  })();
  const fallMat = new THREE.ShaderMaterial({
    uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), fallU),
    vertexShader: `
      attribute vec4 aS; uniform vec3 uCam, uBox, uOff, uVel, uMix; uniform float uT; uniform vec4 uLo, uLd;
      varying vec2 vQ; varying float vA; varying float vLit;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        float w = 0.78 + 0.44 * aS.w, sn = uMix.y, ash = uMix.z;
        vec3 mn = uCam - uBox * 0.5;
        vec3 p = aS.xyz * uBox + uOff * w;
        float wob = sn * 0.55 + ash * 0.3;
        p.xz += wob * vec2( sin( uT * 1.7 * w + aS.x * 40.0 ), cos( uT * 1.3 * w + aS.z * 40.0 ) );
        p = mod( p - mn, uBox ) + mn;
        vec3 v = uVel * w;
        float T = mix( mix( 0.026, 0.011, sn ), 0.006, ash );
        vec3 q = p - v * T;
        vec4 a = viewMatrix * vec4( p, 1.0 ), b = viewMatrix * vec4( q, 1.0 );
        float dist = length( a.xyz );
        vec2 d = b.xy - a.xy; float dl = length( d );
        vec2 dir = dl > 1e-4 ? d / dl : vec2( 0.0, 1.0 );
        // never thinner than about a pixel: a finer one is dimmer, not gone
        float wd = mix( mix( 0.0045, 0.020 + 0.022 * aS.w, sn ), 0.012, ash ), px = dist * 0.0011;
        float wide = max( wd, px );
        vec4 mvPosition = mix( a, b, position.y );
        mvPosition.xy += vec2( -dir.y, dir.x ) * position.x * wide;
        mvPosition.xy += dir * ( position.y * 2.0 - 1.0 ) * wide * max( sn, ash );
        vQ = vec2( position.x, position.y * 2.0 - 1.0 );
        vec3 e = abs( p - uCam ) / ( uBox * 0.5 );
        float edge = 1.0 - smoothstep( 0.72, 1.0, max( e.x, max( e.y, e.z ) ) );
        vA = edge * smoothstep( 0.5, 1.7, dist ) * min( 1.0, wd / px * mix( 1.5, 0.8, max( sn, ash ) ) );
        vLit = 0.0;
        if ( uLo.w > 0.0 ) {
          vec3 l = p - uLo.xyz; float ld = length( l );
          vLit = uLo.w * smoothstep( uLd.w, mix( uLd.w, 1.0, 0.75 ), dot( l, uLd.xyz ) / max( ld, 0.05 ) ) / ( 1.0 + ld * ld * 0.035 ) * smoothstep( 0.2, 1.2, ld );
        }
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uMix, uCol; uniform float uOp; varying vec2 vQ; varying float vA; varying float vLit;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float across = 1.0 - abs( vQ.x );
        float rain = across * ( 1.0 - smoothstep( 0.1, 1.0, abs( vQ.y ) ) );
        float r2 = dot( vQ, vQ );
        float dot_ = max( 0.0, 1.0 - r2 ); dot_ *= dot_;
        float a = mix( rain, dot_, max( uMix.y, uMix.z ) ) * vA * uOp;
        if ( a < 0.004 ) discard;
        gl_FragColor = vec4( uCol + vec3( 1.0, 0.95, 0.84 ) * vLit, a );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
  });
  const fall = new THREE.Mesh(fallGeo, fallMat);
  fall.frustumCulled = false; fall.renderOrder = 8; fall.visible = false; fall.name = "weather-fall";
  fall.matrixAutoUpdate = false; fall.raycast = CBZ.noRay;
  scene.add(fall);

  /* WHERE IT LANDS. A crown of spray where a drop hits the ground round you:
     a short-lived upright sprite, a few born every tick at the real floor
     height. It is what makes a street look rained ON. */
  const SPL = PHONE ? 60 : TABLET ? 110 : 240;
  const splGeo = new THREE.InstancedBufferGeometry();
  splGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  splGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const splAt = new THREE.InstancedBufferAttribute(new Float32Array(SPL * 4).fill(-9), 4);
  splAt.setUsage(THREE.DynamicDrawUsage);
  splGeo.setAttribute("aP", splAt);
  splGeo.instanceCount = SPL;
  const splU = { uT: fallU.uT, uCol: fallU.uCol, uOp: { value: 0 } };
  const splash = new THREE.Mesh(splGeo, new THREE.ShaderMaterial({
    uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), splU),
    vertexShader: `
      attribute vec4 aP; uniform float uT; varying vec2 vQ; varying float vU;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vU = ( uT - aP.w ) / 0.22;
        if ( vU < 0.0 || vU > 1.0 ) { gl_Position = vec4( 0.0, 0.0, 9.0, 1.0 ); return; }
        vec4 mvPosition = viewMatrix * vec4( aP.xyz, 1.0 );
        float s = 0.02 + 0.055 * sqrt( vU );
        mvPosition.xy += vec2( position.x * s, position.y * s * 1.1 );
        vQ = position.xy;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uCol; uniform float uOp; varying vec2 vQ; varying float vU;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        // a low crown: a bright foot and a few thrown beads
        float r = length( vec2( vQ.x, vQ.y * 0.9 ) );
        float foot = smoothstep( 0.9, 0.0, abs( vQ.x ) ) * smoothstep( 0.35, 0.0, vQ.y ) * ( 1.0 - vU );
        float beads = smoothstep( 0.16, 0.0, abs( r - mix( 0.3, 0.9, vU ) ) ) * smoothstep( 0.55, 1.0, sin( atan( vQ.y, vQ.x ) * 7.0 ) );
        float a = ( foot * 0.9 + beads * 0.5 ) * ( 1.0 - vU ) * uOp;
        if ( a < 0.01 ) discard;
        gl_FragColor = vec4( uCol, a );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true,
  }));
  splash.frustumCulled = false; splash.renderOrder = 8; splash.visible = false; splash.name = "weather-splash";
  splash.matrixAutoUpdate = false; splash.raycast = CBZ.noRay;
  scene.add(splash);
  let splHead = 0, sheetT = 0;
  const _look = new THREE.Vector3();

  function drawFall(dt, precipI, live) {
    const on = live > 0 && !indoors;
    fall.visible = on;
    fallU.uT.value = (fallU.uT.value + dt) % 3600;
    const hem = CBZ.hemi;
    const rainy = intensity * (1 - snowMix) * (1 - ashMix);
    if (on) {
      cam.getWorldDirection(_look);
      const c = fallU.uCam.value.copy(cam.position);
      // the box leads the eye: most of what falls falls where you are looking
      c.x += _look.x * BOX.x * 0.34; c.z += _look.z * BOX.z * 0.34;
      const fallV = (1 - snowMix) * (1 - ashMix) * 22 + snowMix * 1.9 + ashMix * 1.6 * (1 - snowMix);
      const v = fallU.uVel.value.set(windX * wind * 0.85, -fallV, windZ * wind * 0.85);
      const o = fallU.uOff.value.addScaledVector(v, dt);
      if (Math.abs(o.x) > 6000 || Math.abs(o.y) > 6000 || Math.abs(o.z) > 6000) o.set(0, 0, 0);
      fallU.uMix.value.set(1, snowMix, ashMix);
      fallGeo.instanceCount = live;
      fallU.uOp.value = snowMix * 0.95 + (1 - snowMix) * (0.30 + 0.34 * intensity) + ashMix * 0.3;
      // it is lit by the sky: water carries it bright, snow whiter, ash dark
      const S = CBZ.sun, k = hem ? hem.intensity : 0.7, sk = S ? S.intensity * 0.25 : 0.2;
      const r = hem ? hem.color.r : 0.85, g = hem ? hem.color.g : 0.9, b = hem ? hem.color.b : 1;
      const L = (k + sk) * (0.62 + 0.38 * snowMix);
      fallU.uCol.value.setRGB(r * L, g * L, b * L);
      const B = CBZ.playerFlashlight && CBZ.playerFlashlight.beam, dark = CBZ.nightAmount || 0;
      if (B && B.on && dark > 0.2) {
        const bx = B.x - B.ox, by = B.y - B.oy, bz = B.z - B.oz, bl = Math.max(0.05, Math.sqrt(bx * bx + by * by + bz * bz));
        fallU.uLo.value.set(B.ox, B.oy, B.oz, dark * (B.kind === "phone" ? 0.9 : 3.2));
        fallU.uLd.value.set(bx / bl, by / bl, bz / bl, B.cos);
      } else fallU.uLo.value.w = 0;
      if (ashMix > 0.001) fallU.uCol.value.lerp(_ashGrain.clone().multiplyScalar(Math.max(0.15, k)), ashMix);
    }
    // ---- splashes round your feet
    const wet = on && rainy > 0.08;
    splash.visible = wet;
    if (wet) {
      splU.uOp.value = Math.min(0.85, 0.25 + rainy * 0.7);
      const n = Math.min(SPL, Math.ceil(SPL * rainy * dt / 0.22)), A = splAt.array;
      const cx = cam.position.x + _look.x * 5, cz = cam.position.z + _look.z * 5;
      for (let i = 0; i < n; i++) {
        const a = rng() * 6.2832, r = Math.sqrt(rng()) * 9, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        let y = 0; try { y = CBZ.floorAt ? CBZ.floorAt(x, z) : 0; } catch (e) {}
        const k = splHead * 4; splHead = (splHead + 1) % SPL;
        A[k] = x; A[k + 1] = y + 0.01; A[k + 2] = z; A[k + 3] = fallU.uT.value + rng() * dt;
      }
      splAt.needsUpdate = true;
    }
    // ---- in a real wind the fall comes in SHEETS: banks of spray (or of
    // snow lifted back off the ground) driving past at the wind's own speed
    const GP = CBZ.gpuParticles, blow = Math.max(0, Math.min(1, (wind - 11) / 26)) * precipI;
    if (on && GP && blow > 0.03 && !cityFlying()) {
      sheetT -= dt;
      if (sheetT <= 0) {
        sheetT = (PHONE ? 0.22 : 0.075) / (0.35 + blow);
        const side = (rng() * 2 - 1) * 26, back = 20 + rng() * 14;
        const x = cam.position.x + _look.x * 9 - windX * back - windZ * side, z = cam.position.z + _look.z * 9 - windZ * back + windX * side;
        let y = 0; try { y = CBZ.floorAt ? CBZ.floorAt(x, z) : 0; } catch (e) {}
        const low = snowMix > 0.5;                       // spindrift hugs the ground, spray does not
        GP.emit("dust", { x: x, y: y + (low ? 0.4 + rng() * 2.2 : 1 + rng() * 6), z: z, n: PHONE ? 1 : 2, r: 2.5, rUp: 0.3,
          vx: windX * wind, vz: windZ * wind, vy: 0.3, vr: 2, life: 2.6, size: 1.6, grow: low ? 5.5 : 7.5, up: low ? 0.55 : 0.8,
          color: low ? 0xf2f7fc : 0xaab6c0, op: (low ? 0.42 : 0.17) * (0.4 + 0.6 * blow), drag: 0.25, buoy: 0, turb: 0.8, ground: y });
      }
    }
  }
  function cityFlying() { return cam.position.y > 90; }

  // ---- indoor suppression ---------------------------------------------
  // The cloud is camera-centred and "never runs dry", so without a guard it
  // rains INSIDE buildings too. Detect "under a roof" cheaply and hide the
  // cloud while indoors, re-showing it the instant we step back outside.
  // Mirrors src/city/death.js isIndoors(): a building floor/roof slab is
  // registered both as a CBZ.platforms entry (with `top` + footprint) AND as a
  // CBZ.losBlockers mesh, so a footprint test + a short up-ray cover both.
  // The test is THROTTLED to a few times/sec (not per-drop, not per-frame).
  let indoors = false;
  let indoorCD = 0;             // seconds until next indoor re-test
  const _upRay = new THREE.Raycaster();
  const _upOrigin = new THREE.Vector3(), _upDir = new THREE.Vector3(0, 1, 0);

  function testIndoors() {
    // Meaningful wherever the world registers walkable roofs: the open city,
    // and the survival island (world/disaster_arena.js's enterable towers push
    // real CBZ.platforms, which is exactly what disasters.js's own `sheltered`
    // check reads). Anywhere else there is no roof to be under, so weather is
    // always "outdoors" and behaves exactly as before.
    const g = CBZ.game;
    if (!g) return false;
    // The prison is interior architecture that registers NO platforms (the
    // cellblock pushes only colliders), so the geometric test below cannot
    // answer there — and "it rained inside the jail" is the other half of why
    // the ambient storm got turned off. Escape mode reads as indoors, period.
    if (g.mode === "escape") return true;
    if (g.mode !== "city" && g.mode !== "survival") return false;
    // In a car you're effectively outside the building-interior system (cars
    // drive on streets), so don't bother — keeps the rain on the windscreen.
    const P = CBZ.player;
    if (P && P.driving) return false;

    const px = cam.position.x, py = cam.position.y, pz = cam.position.z;

    // 1) overhead floor/roof slab covering us (cheap footprint scan)
    const plats = CBZ.platforms;
    if (plats) {
      const headY = py + 0.3; // camera already sits near head height
      for (let i = 0; i < plats.length; i++) {
        const p = plats[i];
        if (p.top == null) continue;
        if (p.top > headY && p.top < py + 28 &&
            px >= p.minX && px <= p.maxX && pz >= p.minZ && pz <= p.maxZ) return true;
      }
    }
    // 2) backstop: short up-ray hits a roof/ceiling LOS mesh
    const blk = CBZ.losBlockers;
    if (blk && blk.length) {
      _upOrigin.set(px, py + 0.2, pz);
      _upRay.set(_upOrigin, _upDir); _upRay.far = 26;
      if ((CBZ.losRaycast ? CBZ.losRaycast(_upRay, blk) : _upRay.intersectObjects(blk, false)).length) return true;
    }
    return false;
  }

  // ---- fog tinting ----------------------------------------------------
  // daynight.js rewrites scene.fog.color every frame, so we don't fight it
  // by storing a base — instead we darken whatever colour it currently is,
  // proportional to rain intensity, AFTER daynight has run (high order).
  const _fogTmp = new THREE.Color();
  // dark grey tephra grit (the point material is not lit: this is its final
  // colour before fog), authored so the grains read darker than the fog veil
  const _ashGrain = new THREE.Color(0.30, 0.285, 0.27);
  const FOG_DARK = 0x2a3340; // cool storm-grey we lerp toward

  // ---- lightning (Technique 2: storm flashes) --------------------------
  // Full-scene spike = BOTH light objects lights.js exposes: hemi (sky/
  // ground ambient fill) AND sun (the shadow-casting key light) get the
  // same additive bump, so a bolt reads on lit AND shadowed faces alike,
  // not just as a wash over the ambient term. Both are feature-detected —
  // lights.js always makes them in the real build, but this file must
  // never throw if a future headless/menu context is missing one.
  // Composes with daynight.js (order 2) instead of fighting it: daynight
  // rewrites hemi/sun.intensity every frame BEFORE weather ticks (order
  // 90), so "baseline" is re-sampled every frame a flash isn't active —
  // we only ever ADD on top of whatever daynight/city-mode last wrote.
  const hemi = CBZ.hemi || null;
  const sunL = CBZ.sun || null;
  let baseHemi = hemi ? hemi.intensity : 0.4;
  let baseSun = sunL ? sunL.intensity : 1.0;
  let flash = 0;            // current extra intensity from lightning
  let flashT = 0;          // remaining flash time
  let strikeCD = 5;        // cooldown before next possible strike
  let pendingThunder = 0;  // seconds until thunder follows the flash (delay)
  let strobeS = 0, strobeT = 0;  // an externally-requested flash (see CBZ.weatherStrobe)
  let flashBump = 0;       // the additive intensity a flash is contributing RIGHT NOW

  /* ---- OVERCAST: THE CLOUD DECK THE STORM IS FALLING OUT OF -----------
     OWNER, with a photograph of a real strike: "your lightning in the game
     is amazing, the issue is the sky is a nice blue sky with hardly any
     clouds during the lightning storm."

     It was. Rain, wind, wet asphalt, flashes and bolts were all wired — and
     the one thing every one of them implies, a sky with cloud in it, was
     nobody's job. core/sky.js had no weather input at all (its only read of
     this file sat behind a flag that has been false for months), so the dome
     stayed the clear-day gradient plus a cloudless daylight photo, and
     survival's mood tint just multiplied that blue by slate.

     So this is the number the sky was missing: how much cloud deck is
     overhead, 0..1, eased over seconds because weather does not cut. It is
     derived here rather than in the painter because THIS file is the one
     that knows the difference between drizzle, a driven disaster and a dry
     scripted strobe — and because a second system re-deriving "is it
     storming" from rain counts is exactly the fork this file exists to
     prevent. */
  let overcast = 0;
  const OC_EASE = 0.55;    // ~1.8 s time constant: the deck rolls in, never cuts
  /* THE END OF A STORM IS SLOWER THAN ITS START. Clouds are not rain: when a
     drive lapses the rain stops in seconds, but the deck it fell out of hangs
     over the street and BREAKS UP — and with core/sky.js's storm front, a
     slow fall is what lets the back edge visibly sweep the sky instead of
     the whole ceiling evaporating in two seconds. τ≈17 s on the way down, so
     a finished storm's sky clears over half a minute while the wet ground
     and fog release on their own faster curves. WEATHER_SLOW_CLEAR=false
     restores the symmetric ease. */
  const OC_EASE_DOWN = 0.06;

  /* PUBLISHED so a real drawn bolt can light the real scene. See the block in
     tryLightning that consumes it. Deliberately a REQUEST rather than a direct
     write: this file owns the daynight-relative baseline and the decay curve,
     and a caller that wrote hemi.intensity itself would be overwritten by
     daynight.js on the very next frame. */
  CBZ.weatherStrobe = function (strength, secs) {
    if (!(strength > 0)) return;
    strobeS = Math.max(strobeS, Math.min(3, strength));
    strobeT = Math.max(strobeT, Math.min(1, secs > 0 ? secs : 0.1));
  };

  function tryLightning(dt) {
    if (!hemi && !sunL) return;
    // remember the (daynight-driven) baseline so we add on top of it.
    if (flashT <= 0) {
      if (hemi) baseHemi = hemi.intensity;
      if (sunL) baseSun = sunL.intensity;
    }

    strikeCD -= dt;
    // A DRIVEN storm brings its own lightning: `lightning` is the driver
    // saying "this one throws bolts", which is what lets a daytime disaster
    // flash without loosening the ambient night-only rule below.
    // the SUN's height, not the key light's: past twilight the key is the
    // moon (core/lights.js), which sits above the horizon all night
    const night = (Number.isFinite(CBZ.sunHeight) ? CBZ.sunHeight < 0 : !!(CBZ.sun && CBZ.sun.position.y < 0)) || drv.lightning > 0.2;
    // STORM gate: night + storm-grade rain (rollWeather's "heavy storm"
    // branch targets 0.7+; 0.6 catches a storm easing in/out too) + a
    // deterministic (LCG, not Math.random) low-frequency roll + cooldown.
    const STORM = drv.lightning > 0.2 ? 0.25 : 0.6;
    if (night && !drv.bolts && intensity > STORM && strikeCD <= 0 && !(CBZ.net && CBZ.net.noSim && CBZ.net.noSim())) {
      // chance scales with how hard it's pouring
      const p = (intensity - STORM) * 0.7 * dt; // per-frame probability — kept low so strikes stay rare
      if (rng() < p) {
        flash = 0.9 + rng() * 1.3;            // brightness of the bolt
        flashT = 0.10 + rng() * 0.10;         // very brief
        strikeCD = 6 + rng() * 12;            // space strikes out — a storm has a handful, not a strobe
        // thunder arrives after a short, distance-y delay
        pendingThunder = 0.25 + rng() * 1.6;
        // double-flicker on big strikes
        if (rng() < 0.5) flashT += 0.06;
        if (CBZ.weatherDay.said) CBZ.weatherDay.said([flash, flashT, pendingThunder]);
      }
    }

    /* A STRIKE SOMEONE ELSE DREW. systems/lightningfx.js draws real bolts with
       real RETURN STROKES, and what a stroke does to a scene is LIGHT it — not
       tint a rectangle over the lens. That is exactly the hemi+sun bump this
       file already owns for its ambient sky flashes, so the bolt renderer pokes
       THIS, once per stroke, rather than opening a second lighting path that
       could disagree with daynight.js about what the baseline is. Applied here
       — after the baseline capture at the top, before the animation below — so
       a strobe lights the world on the frame it was asked for. Strength and
       duration are max-combined, so overlapping strikes never cancel. */
    if (strobeS > 0) {
      flash = Math.max(flash, strobeS);
      flashT = Math.max(flashT, strobeT);
      strobeS = 0; strobeT = 0;
    }

    // animate the active flash (fast attack, quick decay)
    if (flashT > 0) {
      flashT -= dt;
      // flicker so it reads like a real bolt rather than a fade
      const flick = 0.6 + 0.4 * Math.abs(Math.sin(CBZ.now * 0.05));
      // A STROKE LIGHTS THE CLOUD IT CAME OUT OF, and core/sky.js reads this to
      // flare the whole deck white on the frame the bolt fires — the single
      // most recognisable thing about the reference photograph is that the sky
      // is not dark during a strike, it is the brightest thing in frame.
      // Published as the bump ITSELF rather than a boolean, so the painter
      // rides the exact decay curve the lights are already using instead of
      // inventing a second one that could disagree with it. `Math.max(0,
      // flashT)` zeroes it on the frame the flash expires, so it cannot be
      // left stale if the dark-path early-out closes the tick right after.
      const bump = flash * flick * Math.max(0, flashT) * 6;
      flashBump = bump;
      if (hemi) hemi.intensity = baseHemi + bump;
      if (sunL) sunL.intensity = baseSun + bump * 0.7; // sun bump a touch softer — it's already the brighter light
    }

    // delayed recorded thunder after the visible flash — a sfx cue kept
    // separate from the flash itself (thunder always trails the light).
    if (pendingThunder > 0) {
      pendingThunder -= dt;
      if (pendingThunder <= 0 && CBZ.sfx) CBZ.sfx("thunder");
    }
  }

  /* ============================================================
     WEATHER LEAVES STATE ON THE GROUND (2026-08-03)

     OWNER, verbatim: "rain makes flash flood which is gang city water slowly
     filling the ground" and "blizzard should fill ground with white slowly
     just like how the top of the mountain tip in nat disaster has white".

     Weather used to be a thing that happened in the AIR and stopped existing
     the moment it stopped. Rain fell through the world and landed on nothing;
     a blizzard was a white fog with particles in it. Both are now integrators
     with memory:

       · rain fills CITY/waterfield.js's ground-water field — puddles in the
         low spots first, then kerb-deep, then a street that swims — and drains
         back over minutes when it stops. It never authors a water plane: the
         level is one number handed to CBZ.groundWaterSet, and swimming,
         drowning, buoyancy, boats, corpses and the gore medium all follow
         because they were already asking the water field.
       · snow lies. `cover` is a 0..1 scalar that whitens every large surface
         in the world through ONE shared uniform — the same trick as the
         island's snow-capped peak, except it is a live coverage blend instead
         of a second cone of white geometry, so it can arrive and melt.

     And it costs something. Six inches of moving water takes a person off
     their feet, two feet floats a car, and the water is COLD — the hazard
     tick below prices all three, plus the electrocution a submerged street
     light is, and every death lands in the killfeed with its own cause.

     Flags (each a one-line revert):
       WEATHER_GROUND_WATER  the field itself (declared in waterfield.js)
       CITY_RAIN_POOLS       ambient rain accumulating in the gang city
       WEATHER_SNOW_COVER    snow lying on the ground
       WEATHER_SURFACE_COAT  the shared wet/snow/waterline material blend
       WEATHER_FLOOD_HAZARD  knockdowns, sweeping, hypothermia, electrocution
     ============================================================ */
  if (CFG.WEATHER_GROUND_WATER == null) CFG.WEATHER_GROUND_WATER = true;
  if (CFG.CITY_RAIN_POOLS == null) CFG.CITY_RAIN_POOLS = true;
  if (CFG.WEATHER_SNOW_COVER == null) CFG.WEATHER_SNOW_COVER = true;
  if (CFG.WEATHER_SURFACE_COAT == null) CFG.WEATHER_SURFACE_COAT = true;
  if (CFG.WEATHER_FLOOD_HAZARD == null) CFG.WEATHER_FLOOD_HAZARD = true;

  // ---- the two integrators ---------------------------------------------
  // Numbers chosen so the owner's own storyboard reads: five sim-minutes of
  // hard rain leaves a sheen and gutter puddles (~0.13 m), not a flood; a
  // flood is something a DISASTER asserts, and it drains back over minutes.
  const RAIN_FILL = 0.00042;   // metres/sec of standing water at rain 1.0
  const POOL_DRAIN = 0.00075;  // metres/sec it soaks away when the rain stops
  const POOL_CAP_AMB = 0.55;   // rain alone can never make a two-metre flood
  const POOL_RISE = 1.60;      // metres/sec a driver may raise the level
  const POOL_FALL = 0.35;      // ...and how fast it is allowed to fall back
  const SNOW_FILL = 0.0060;    // coverage/sec at snowfall 1.0 (≈3 min to white)
  const SNOW_MELT = 0.0022;    // ...melting back over roughly seven minutes
  const SNOW_DRIVE = 0.055;    // a driven blizzard whitens on its own timescale
  let pool = 0, poolAmb = 0, poolPeak = 0;
  let cover = 0, coverPeak = 0;
  let ashPeakSeen = 0;         // the most veil this session ever carried
  let wetLook = 0;             // eased "how wet does the world look"

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

  function groundTick(dt) {
    const mode = CBZ.game ? CBZ.game.mode : null;
    // The gang city is the flag'd one: the island always accumulates (that is
    // the mode whose whole subject is weather), the city does it because the
    // owner asked for it and CITY_RAIN_POOLS is the one line that takes it out.
    const ambOk = CFG.WEATHER_GROUND_WATER !== false &&
      (mode === "survival" || CFG.CITY_RAIN_POOLS !== false);
    const rainNow = intensity * (1 - snowMix);
    if (ambOk) {
      poolAmb += (rainNow > 0.05 ? RAIN_FILL * rainNow : -POOL_DRAIN) * dt;
      if (poolAmb < 0) poolAmb = 0;
      if (poolAmb > POOL_CAP_AMB) poolAmb = POOL_CAP_AMB;
    } else poolAmb = 0;
    const want = Math.max(ambOk ? poolAmb : 0, CFG.WEATHER_GROUND_WATER === false ? 0 : drv.pool);
    const step = (want > pool ? POOL_RISE : POOL_FALL) * dt;
    pool += Math.max(-step, Math.min(step, want - pool));
    if (pool < 0.002) pool = 0;
    if (pool > poolPeak) poolPeak = pool;
    if (CBZ.groundWaterSet) CBZ.groundWaterSet(pool);
    if (pool > 0 && mode === "survival") wrapSurvivalWater();

    // ---- snow lying on the ground ----
    if (CFG.WEATHER_SNOW_COVER === false) cover = 0;
    else if (drv.cover >= 0) {
      const d = drv.cover - cover;
      const s = (drv.coverRate || SNOW_DRIVE) * dt;
      cover = clamp01(cover + Math.max(-s, Math.min(s, d)));
    } else {
      const snowNow = intensity * snowMix;
      cover = clamp01(cover + (snowNow > 0.05 ? SNOW_FILL * snowNow : -SNOW_MELT) * dt);
    }
    // settling (CBZ.weatherSettle): a melt and a drain that finish on time
    if (settleT > 0) {
      settleT -= dt;
      cover = settleT <= 0 ? 0 : Math.max(0, cover - settleCover * dt);
      poolAmb = settleT <= 0 ? 0 : Math.max(0, poolAmb - settlePool * dt);
      if (drv.cover >= 0) drv.cover = -1;
    }
    if (cover > coverPeak) coverPeak = cover;

    // ---- the LOOK: wet is rain now, damp is rain lately ----
    // (and what is melting on it: the island's calm, after a blizzard)
    const wetWant = Math.max(rainNow, Math.min(1, pool * 3.2), settleT > 0 && cover > 0.01 ? 0.75 : 0);
    wetLook += (wetWant - wetLook) * Math.min(1, dt * 0.5);
    if (wetLook < 0.002) wetLook = 0;
  }
  /* THE ISLAND ASKS A DIFFERENT ORACLE. city/swim.js answers "how deep is it
     here" from CBZ.waterField in the city but from CBZ.survFloodDepthAt on the
     survival island (world/disaster_arena.js owns a real height field there,
     which is better than a synthetic shelf and should stay). That function
     predates ground water by a wave, so without this the rain would fill the
     gang city's streets and leave the island's dry.

     So it is WRAPPED, once, lazily, the way city/killfeed.js wraps the kill
     paths: chain-preserving, degrade-safe, and it can only ever report MORE
     water — a dry point keeps its original (possibly negative) freeboard,
     because the flash-flood def's own threat() reads that sign. */
  let survWrapped = false;
  function wrapSurvivalWater() {
    if (survWrapped || !CBZ.survFloodDepthAt) return;
    survWrapped = true;
    const baseD = CBZ.survFloodDepthAt;
    CBZ.survFloodDepthAt = function (x, z) {
      const d = +baseD(x, z);
      const g = CBZ.groundWaterAt ? CBZ.groundWaterAt(x, z) : 0;
      return g > 0 ? Math.max(g, Number.isFinite(d) ? d : 0) : d;
    };
    /* THE MEAN-LEVEL TWIN GETS THE SAME RAIN. survFloodDepthMeanAt is the same
       water column measured against mean sea level instead of the live crest —
       the reading city/swim.js's bed test and CBZ.survWaterAt take, so that a
       passing swell cannot chatter the swim state (world/disaster_arena.js says
       why). It is a SIBLING of the function above, not a caller of it, so
       without this wrap a flash flood would fill the island's streets for the
       shader and the flood-threat AI and leave them dry for the swimmer — the
       exact split this whole wrap exists to prevent. */
    const baseM = CBZ.survFloodDepthMeanAt;
    if (baseM) CBZ.survFloodDepthMeanAt = function (x, z) {
      const d = +baseM(x, z);
      const g = CBZ.groundWaterAt ? CBZ.groundWaterAt(x, z) : 0;
      return g > 0 ? Math.max(g, Number.isFinite(d) ? d : 0) : d;
    };
    const baseY = CBZ.survSeaHeightAt;
    if (baseY) CBZ.survSeaHeightAt = function (x, z) {
      const y = +baseY(x, z);
      const g = CBZ.groundWaterSurfaceY ? CBZ.groundWaterSurfaceY(x, z) : -Infinity;
      return g > y ? g : y;
    };
  }

  // A new world (or a mode change) must not inherit the last one's puddles.
  CBZ.weatherGroundReset = function () {
    pool = poolAmb = 0; cover = 0; wetLook = 0; settleT = 0;
    ashHold = 0; ash.amount = 0; uAshK.value.set(0, 60, 3, 0.06);
    if (CBZ.groundWaterSet) CBZ.groundWaterSet(0);
  };

  /* ---- THE SURFACE COAT ---------------------------------------------------
     ONE shared uniform block, chained onto whatever onBeforeCompile a material
     already had (world/terrain_overhaul.js's terrainDayTint is the template
     this copies). Three effects, all at the FRAGMENT level so nothing is
     re-tessellated and no geometry is touched:

       uCbzWetK    rain darkening on up-facing faces
       uCbzPool    the WATERLINE — everything below the local pond surface is
                   blended to water, which is why the flood visibly climbs the
                   kerb instead of appearing as a flat sheet
       uCbzSnowK   snow lying on up-facing faces — the mountain-cap look,
                   engine-wide and animated

     `vCbzUp` is the world-space upness of the surface, computed once in the
     vertex program: snow and standing water land on horizontal faces and not
     on walls, which is the whole reason this reads as weather instead of a
     colour filter. Cost is a handful of fragment ops on big static surfaces
     and NOTHING at all while every scalar is zero (the branches early-out). */
  // (the grounds' own relief is wet by the same number: world/ground_relief.js grRain)
  const uSnow = { value: 0 }, uWet = CBZ.groundRelief ? CBZ.groundRelief.wet : { value: 0 };
  const uPool = { value: new THREE.Vector4(0, 0, 0, 0) };   // y, camX, camZ, radius
  const uSky = { value: new THREE.Vector4(0.55, 0.63, 0.72, 0) };  // sky rgb + clock
  /* ---- WHAT STANDING WATER MIRRORS ---------------------------------------
     The sky of this very picture: its light low down and overhead, as core/
     sky.js paints them (CBZ.skyMirror), so a puddle is never lighter than what
     it gives back, and under a storm it is slate. In a street the sight that
     leaves a puddle low does not get to the sky, it ends on a wall: how high
     what stands round the eye goes up is felt out by one ray a frame
     (skylineTick), and under that line the water shows a third of the light.
     And the rain falling into it: small rings, each where a drop fell and never
     there again, for the few metres in which one sees any.
       uCbzDomL  rgb the sky at the horizon, w how hard it rains
       uCbzDomT  rgb the sky overhead
       uCbzFar   rgb the sky as far ground gives it back
       uCbzHor   the sine of how high it goes up over every direction: its mean,
                 and once and twice round (cos, sin; cos, and sin in uCbzFar.w) */
  const SKYM = CBZ.skyMirror || (CBZ.skyMirror = { low: new THREE.Vector4(0.3, 0.34, 0.38, 0), top: new THREE.Vector4(0.12, 0.14, 0.17, 0), live: false });
  const uDom = { uCbzDomL: { value: SKYM.low }, uCbzDomT: { value: SKYM.top }, uCbzFar: { value: new THREE.Vector4(0.28, 0.32, 0.36, 0) }, uCbzHor: { value: new THREE.Vector4() } };
  const WATER = CBZ.groundRelief ? CBZ.groundRelief.water : { level: 0.67, dry: 0.14, band: 0.08, far: 0.278, tile: 80, field: { value: null }, at: { value: 1.3 } };
  const num = (v) => v.toFixed(4);
  /* WHERE THE HOLLOWS LIE is one small picture, made when the first rain begins
     (fieldTick): three sizes of soft noise over eighty metres, one look a pixel.
     It was worked out in every wet pixel, twelve hashes each, as far as one
     could see, and a street in the rain cost a fifth of the frame. */
  const N = 512;
  let fieldRow = 0, fieldD = null;
  function fieldTick() {
    if (!fieldD) fieldD = new Uint8Array(N * N);
    const grid = (n, salt) => { const v = new Float32Array((n + 1) * (n + 1)); for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const h = Math.sin((i % n) * 127.1 + (j % n) * 311.7 + salt) * 43758.5453; v[j * (n + 1) + i] = h - Math.floor(h); } return [n, v]; };
    const L = fieldTick.L || (fieldTick.L = [[0.55, grid(17, 2.11)], [0.30, grid(50, 7.1)], [0.15, grid(168, 13.7)]]);
    for (const end = Math.min(N, fieldRow + 24); fieldRow < end; fieldRow++) for (let x = 0; x < N; x++) {
      let s = 0;
      for (let k = 0; k < 3; k++) {
        const n = L[k][1][0], v = L[k][1][1], u = (x + 0.5) / N * n, w = (fieldRow + 0.5) / N * n, i = u | 0, j = (w | 0) * (n + 1) + i, a = u - i, b = w - (w | 0), f = a * a * (3 - 2 * a), g = b * b * (3 - 2 * b);
        s += L[k][0] * (v[j] + (v[j + 1] - v[j]) * f + (v[j + n + 1] - v[j] + (v[j] - v[j + 1] - v[j + n + 1] + v[j + n + 2]) * f) * g);
      }
      fieldD[fieldRow * N + x] = Math.round(s * 255);
    }
    if (fieldRow < N) return;
    const t = new THREE.DataTexture(fieldD, N, N, THREE.RedFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.name = "where water stands";
    t.onUpdate = function () { CBZ.packImage?.(t); };
    t.needsUpdate = true; t._shared = true; WATER.field.value = t; fieldD = fieldTick.L = null;
  }
  /* c the lit ground, v the way to the eye, d how far that is, p where it lies, pud how much of it is water. hash: the shader's own vec2 -> 0..1.
     What only is wet gives a breath of the sky back at a flat angle. The sky by its height, the houses' edge and the rings are worked out
     where water stands and is near enough to show them. */
  const WATER_GLSL = function (hash) { return "uniform vec4 uCbzDomL;\nuniform vec4 uCbzDomT;\nuniform vec4 uCbzFar;\nuniform vec4 uCbzHor;\n" +
    "vec3 cbzWater(vec3 c, vec3 v, float d, vec2 p, float pud, float w) {\n" +
    // (rain keeps it moving: at a flat angle one sees the little slopes that lean towards one, and they mirror less, and from higher up)
    "  float y = clamp(v.y, 0.0, 1.0), q = 1.0 - y, f = q * q; f = min(0.02 + 0.98 * f * f * q, 0.66);\n" +
    "  float k = f * (0.06 + 0.94 * pud) * w;\n" +
    "  if (k < 0.002) return c;\n" +
    "  float h = uCbzHor.x - uCbzHor.y * v.x - uCbzHor.z * v.z + uCbzHor.w * (v.x * v.x - v.z * v.z) + uCbzFar.w * v.x * v.z;\n" +
    "  if (pud < 0.02 || d > 60.0) return mix(c, uCbzFar.rgb * (1.0 - 0.65 * smoothstep(0.0, 0.12, h)), k);\n" +
    // (and no two houses are of a height: forty pieces of the round)
    "  vec2 e = abs(v.xz); float a = (v.z > 0.0 ? 30.0 : 10.0) + (v.z > 0.0 ? -10.0 : 10.0) * v.x / max(e.x + e.y, 1e-4); e = vec2(floor(a), 17.0);\n" +
    "  h *= mix(0.70 + 0.5 * " + hash + "(e), 0.70 + 0.5 * " + hash + "(vec2(mod(e.x + 1.0, 40.0), e.y)), smoothstep(0.3, 0.7, a - e.x));\n" +
    "  c = mix(c, mix(uCbzDomL.rgb, uCbzDomT.rgb, smoothstep(0.0, 0.50, y + 0.10)) * (1.0 - 0.65 * smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(h - 0.10, h + 0.10, y))), k);\n" +
    "  float r = pud * w * uCbzDomL.w;\n" +
    "  if (d < 8.0 && r > 0.01) {\n" +
    "    vec2 q = p * 2.6, g = floor(q); float t = uCbzSky.w * 1.25 + " + hash + "(g), n = floor(t); t -= n; n = mod(n, 61.0);\n" +
    "    vec2 o = vec2(" + hash + "(g + n * vec2(7.0, 3.0)), " + hash + "(g + n * vec2(2.0, 11.0) + 31.0));\n" +
    "    c += uCbzDomL.rgb * (0.035 * r * (1.0 - smoothstep(3.5, 8.0, d)) * step(fract(o.x * 7.0 + o.y * 3.0), 0.45) * smoothstep(0.05, 0.0, abs(length(q - g - 0.5 - (o - 0.5) * 0.4) - t * 0.28)) * (1.0 - t));\n" +
    "  }\n" +
    "  return c;\n}\n"; };
  /* ---- ASHFALL ON THE GROUND (2026-09-01) --------------------------------
     OWNER'S COMPLAINT, photographed: the volcano's deposit was a LEOPARD
     PRINT — hundreds of near-identical grey amoebas at partial coverage
     sitting on bright green grass. A quad field is the right primitive for a
     DRIFT and the wrong one for a VEIL, and ashfall is a veil first: the
     whole downwind sector goes uniformly grey (the ground's own colour
     desaturated and dimmed) long before anything is deep enough to have a
     shape. So the veil lives HERE, in the coat, where it costs a handful of
     fragment ops on the surfaces weather already lands on, and world/
     volcanofx.js's quads are demoted to the drifts they were always good at.

       uCbzAshP  x,z = the vent; z,w = the unit wind bearing
       uCbzAshK  x = amount (peak deposit / blanket depth, may exceed 1),
                 y = downwind reach (m), z = lobe exponent, w = spread

     The fragment recomputes the SAME wedge world/volcanofx.js's ledger
     integrates — k = (spread + (1-spread)*max(dot,0)^lobe) / (1 + (d/reach)^2)
     — so the picture and the damage agree about where the ash is by
     construction, not by two tables that have to be kept in step. Its own
     hold (ashHold) is separate from drvHold because the AFTERMATH keeps
     asserting the veil for minutes after the sky has finished releasing. */
  const uAshP = { value: new THREE.Vector4(0, 0, 1, 0) };
  // what the storm drives into the walls that face it: xy the wind, z how much
  // (systems/blizzard.js; 0 everywhere else)
  const uPlas = { value: new THREE.Vector3(1, 0, 0) };
  const uAshK = { value: new THREE.Vector4(0, 60, 3, 0.06) };
  /* ---- WHAT A WET STREET MIRRORS (night) ---------------------------------
     Lamps, lit windows, headlights, brake lights and the wall your own torch is
     on, each a small bright rectangle standing in the world (its middle, half
     its width, half its height, how bright). Wet ground is a mirror broken up by
     the grain under the film, so a light lies in it as a streak: as wide as
     itself and a little, and drawn out long towards you, because a facet tilted
     along your line of sight moves the picture far and one tilted across it
     hardly at all. In a puddle the film is still and it is nearly the lamp
     itself, upside down. No second render, no render target: a dozen multiplies
     a light for the ground's own pixels, only while the ground is wet.
       uCbzMirN  how many are on (0: the loop is skipped)
       uCbzMirP  xyz the middle, w half its width (m)
       uCbzMirC  rgb its light, w half its height (m)
     city/wetmirror.js fills them (CBZ.weatherMirror): the city's night only. */
  const MIR = CBZ.isMobileDevice ? 5 : 10;
  const uMirN = { value: 0 }, uMirP = { value: [] }, uMirC = { value: [] };
  for (let i = 0; i < MIR; i++) { uMirP.value.push(new THREE.Vector4(0, 1, 0, 1)); uMirC.value.push(new THREE.Vector4(0, 0, 0, 1)); }
  uMirP.value[0].cbzOnce = uMirC.value[0].cbzOnce = true;      // (changed between pictures only: sent to each program once a picture, tools/three/build.mjs)
  CBZ.weatherMirror = { max: MIR, n: uMirN, pos: uMirP.value, col: uMirC.value };
  /* WHY THE WATER IS NOT JUST A DARK PATCH. Two terms, both free:
     · a FRESNEL sky reflection — water read at a grazing angle is mostly sky,
       which is the single strongest cue that a surface is wet rather than
       painted, and the sky colour is handed in live so it works at night too;
     · a RIPPLE that modulates that reflection, so the sheet moves.
     This is STANDING rain. A flash flood is moving water with its own solved
     surface (systems/flashflood.js draws it from the routed field), so the
     old front-plane crest/foam/mud terms that lived here are gone. */
  const COAT_FS =
    "if (uCbzOn > uCbzDry) {\n" +
    "float cbzUp = vCbzUp * vCbzUp;\n" +
    /* A WET STREET IS DARK, AND THERE ARE HOLES IN IT. Rain darkens everything
       it soaks and mirrors nothing there; where the ground dips water stands,
       and that gives back what lies over it at a glancing angle (cbzWater).
       A ground with a relief has darkened itself before its light fell on it,
       so its highlights stayed bright, and knows where the water stands between
       its stones (world/ground_relief.js grRain): the same field, the same level. */
    "if (uCbzWetK > 0.001) {\n" +
    "  float cbzPud = -1.0, cbzWd = 0.0; vec3 cbzWv = vec3(0.0);\n#ifdef CBZ_GR\n  cbzPud = grPud; cbzWv = grV; cbzWd = grDist;\n#endif\n" +
    "  bool cbzOwn = cbzPud >= 0.0;\n" +
    "  vec2 cbzPq = vCbzWP.xz, cbzPx = dFdx(cbzPq), cbzPy = dFdy(cbzPq);\n" +
    // (what is dark already, wet turf, wet tar, cannot soak much darker)
    "  if (!cbzOwn && vCbzUp > 0.02) gl_FragColor.rgb *= 1.0 - 0.46 * uCbzWetK * cbzUp * smoothstep(0.0, 0.16, dot(gl_FragColor.rgb, vec3(0.333)));\n" +
    "  if (vCbzUp > 0.86) {\n" +
    "    if (cbzWd <= 0.0) { cbzWv = cameraPosition - vCbzWP; cbzWd = max(length(cbzWv), 1e-3); cbzWv /= cbzWd; }\n" +
    "    if (!cbzOwn) {\n" +
    // (half way between how long a pixel is on the ground and how wide; too far to tell one hollow from the next: their share of it)
    "      float cbzPl = sqrt(sqrt(dot(cbzPx, cbzPx) * dot(cbzPy, cbzPy))), cbzPf = " + num(WATER.far) + " * smoothstep(0.27, 1.20, cbzPl);\n" +
    "      cbzPud = clamp((textureLod(uCbzField, cbzPq * " + num(1 / WATER.tile) + ", log2(max(cbzPl * " + num(512 / WATER.tile) + ", 1.0))).r - uCbzLevel + cbzPf) / (" + num(WATER.band) + " + 2.0 * cbzPf), 0.0, 1.0);\n" +
    "      if (cbzPud > 0.0) { cbzPud *= cbzPud * (3.0 - 2.0 * cbzPud) * smoothstep(0.930, 0.985, vCbzUp); gl_FragColor.rgb *= 1.0 - 0.3 * cbzPud * uCbzWetK; }\n" +
    "    }\n" +
    "    gl_FragColor.rgb = cbzWater(gl_FragColor.rgb, cbzWv, cbzWd, cbzPq, cbzPud, uCbzWetK);\n" +
    "    if (uCbzMirN > 0.5 && cbzWd < 90.0) {\n" +
    "      float cbzMl = max(length(cbzWv.xz), 0.02), cbzWf = 1.0 - clamp(cbzWv.y, 0.0, 1.0); cbzWf *= cbzWf; cbzWf *= cbzWf;\n" +
    "      vec2 cbzMf = -cbzWv.xz / cbzMl; float cbzMt = cbzWv.y / cbzMl;\n" +      // on past this spot, and how fast the mirrored sight line climbs
    "      float cbzMs = mix(0.30, 0.06, cbzPud);\n" +                                // twice how far the film's facets lean
    "      vec3 cbzMg = vec3(0.0);\n" +
    "      for (int i = 0; i < " + MIR + "; i++) {\n" +
    "        vec3 cbzMd = uCbzMirP[i].xyz - vCbzWP; float cbzMa = dot(cbzMd.xz, cbzMf);\n" +
    "        float cbzMx = dot(cbzMd.xz, vec2(-cbzMf.y, cbzMf.x)), cbzMy = cbzMa * cbzMt - cbzMd.y, cbzMr = cbzMs * max(cbzMa, 0.0);\n" +
    "        float cbzMw = uCbzMirP[i].w * uCbzMirP[i].w + cbzMr * cbzMr * (0.004 + cbzMt * cbzMt), cbzMh = uCbzMirC[i].w * uCbzMirC[i].w + cbzMr * cbzMr;\n" +
    "        cbzMg += uCbzMirC[i].rgb * step(0.05, cbzMa) * exp(-min(cbzMx * cbzMx / cbzMw + cbzMy * cbzMy / cbzMh, 30.0)) * uCbzMirP[i].w * uCbzMirC[i].w / sqrt(cbzMw * cbzMh);\n" +
    "      }\n" +
    // turf drinks it: only what is not green gives a light back
    "      float cbzMk = 1.0 - 0.85 * smoothstep(0.36, 0.42, gl_FragColor.g / max(dot(gl_FragColor.rgb, vec3(1.0)), 1e-4));\n" +
    "      gl_FragColor.rgb += cbzMg * (0.05 + 0.95 * cbzWf) * (0.50 + 0.50 * cbzPud) * (0.82 + 0.36 * cbzCn(cbzPq * 5.7)) * cbzMk * uCbzWetK * (1.0 - smoothstep(55.0, 90.0, cbzWd));\n" +
    "    }\n" +
    "  }\n" +
    "}\n" +
    "if (uCbzPool.w > 0.0) {\n" +
    // The camera cell's pond level is only honest NEAR the camera, so the
    // effect fades out with distance — but the fade may only touch the BLEND,
    // never the depth. Fading the depth walks the waterline back down to the
    // ground and draws a curved false shoreline across the middle distance.
    "  float cbzFade = 1.0 - smoothstep(uCbzPool.w * 0.72, uCbzPool.w, length(vCbzWP.xz - uCbzPool.yz));\n" +
    "  float cbzD = uCbzPool.x - vCbzWP.y;\n" +
    "  if (cbzD > 0.0) {\n" +
    "    float cbzW = smoothstep(0.0, 0.05, cbzD) * cbzUp * cbzFade;\n" +
    "    vec3 cbzV = normalize(cameraPosition - vCbzWP);\n" +
    "    float cbzFres = pow(1.0 - clamp(cbzV.y, 0.0, 1.0), 3.0);\n" +
    "    float cbzRip = 0.5 + 0.5 * sin(vCbzWP.x * 2.3 + uCbzSky.w * 2.6) * sin(vCbzWP.z * 1.7 - uCbzSky.w * 2.1);\n" +
    // standing rainwater has the ground in it: brown, and lit by the sky it lies under
    "    vec3 cbzDeep = mix(gl_FragColor.rgb * 0.55, vec3(0.200, 0.160, 0.112) * (0.25 + 1.6 * dot(uCbzSky.rgb, vec3(0.333))), min(1.0, cbzD * 2.0));\n" +
    // the sky term is CAPPED well under 1: water read at a grazing angle really
    // is mostly sky, but letting it get there makes a flooded street read as a
    // pale sheet against pale asphalt — the flood has to stay unmistakably
    // DARKER than the road it covered.
    "    vec3 cbzWater = mix(cbzDeep, uCbzSky.rgb, clamp(cbzFres * (0.26 + 0.34 * cbzRip), 0.0, 0.58));\n" +
    "    gl_FragColor.rgb = mix(gl_FragColor.rgb, cbzWater, cbzW);\n" +
    "  }\n" +
    "}\n" +
    /* SNOW TAKES THE LIGHT AND KEEPS ITS SHAPE. It was one flat white
       (0.93) written over the ground whatever the light, so a buried street
       was a blank page in the gloom of the storm. It is lit by the sky that
       is falling (uCbzSky), rippled by the wind (sastrugi), bluer in the
       hollows, and it settles unevenly: the last of the road shows through
       in ruts and lees while it is still thin. */
    "if (uCbzSnowK > 0.001) {\n" +
    "  vec2 cbzSp = vCbzWP.xz;\n" +
    "  float cbzSn = cbzCn(cbzSp * 0.33) * 0.5 + cbzCn(vec2(cbzSp.x * 1.9 + cbzSp.y * 0.5, cbzSp.y * 0.55 - cbzSp.x * 0.2)) * 0.3 + cbzCn(cbzSp * 4.3) * 0.2;\n" +
    "  float cbzSk = clamp(uCbzSnowK * cbzUp * 1.7 - (1.0 - uCbzSnowK) * (1.0 - cbzSn) * 1.3, 0.0, 1.0);\n" +
    "  float cbzSl = clamp(dot(uCbzSky.rgb, vec3(0.333)) * 1.35, 0.04, 0.95);\n" +
    "  vec3 cbzSc = mix(vec3(0.80, 0.86, 0.96), vec3(1.0, 1.0, 1.0), smoothstep(0.25, 0.7, cbzSn)) * cbzSl * (0.86 + 0.22 * cbzSn);\n" +
    "  gl_FragColor.rgb = mix(gl_FragColor.rgb, cbzSc, cbzSk);\n" +
    /* THE WALL THAT FACES THE STORM IS PLASTERED: driven snow sticks to it in
       patches, thickest low down, and the lee wall beside it stays bare. */
    "  if (uCbzPlas.z > 0.001 && vCbzUp < 0.75) {\n" +
    "    vec3 cbzFn = cross(dFdx(vCbzWP), dFdy(vCbzWP)); cbzFn /= max(length(cbzFn), 1e-9);\n" +
    "    float cbzFw = smoothstep(0.30, 0.95, dot(cbzFn.xz, -uCbzPlas.xy));\n" +
    "    float cbzFa = dot(vCbzWP.xz, vec2(-uCbzPlas.y, uCbzPlas.x));\n" +
    "    float cbzFp = cbzCn(vec2(cbzFa * 0.55, vCbzWP.y * 0.42)) * 0.5 + cbzCn(vec2(cbzFa * 1.9, vCbzWP.y * 1.5) + 5.0) * 0.32 + cbzCn(vec2(cbzFa * 6.3, vCbzWP.y * 5.1)) * 0.18;\n" +
    "    float cbzFt = 0.86 - 0.52 * uCbzPlas.z * cbzFw;\n" +
    "    float cbzFk = smoothstep(cbzFt, cbzFt + 0.10, cbzFp) * step(0.01, cbzFw);\n" +
    "    gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.88, 0.92, 0.99) * cbzSl * (0.78 + 0.22 * cbzFp), cbzFk * 0.94);\n" +
    "  }\n" +
    "}\n" +
    /* ---- THE ASH VEIL. Last, because ash lands on top of whatever the
       weather already did to the surface. Zero-gated on the amount, so a
       build that never erupts renders exactly as before. */
    "if (uCbzAshK.x > 0.001) {\n" +
    "  vec2 cbzAv = vCbzWP.xz - uCbzAshP.xy;\n" +
    "  float cbzAd = max(length(cbzAv), 0.001);\n" +
    // the downwind lobe, same maths as the ledger's: a hard cosine wedge on
    // the wind bearing plus a small isotropic dusting near the vent, divided
    // by an inverse-square carry. Upwind (dot <= 0) keeps its own colour,
    // which is the entire reason ashfall reads as a HAZARD WITH AN OUTSIDE.
    "  float cbzAlb = pow(max(dot(cbzAv / cbzAd, uCbzAshP.zw), 0.0), uCbzAshK.z);\n" +
    "  float cbzAr = cbzAd / max(1.0, uCbzAshK.y);\n" +
    "  float cbzAk = (uCbzAshK.w + (1.0 - uCbzAshK.w) * cbzAlb) / (1.0 + cbzAr * cbzAr);\n" +
    "  float cbzAg = clamp(uCbzAshK.x * cbzAk, 0.0, 1.0) * cbzUp;\n" +
    "  if (cbzAg > 0.002) {\n" +
    // DRIFTS AND LEES, at three sizes that share nothing with any grid: ash
    // creeps out of the hollows first, lies deep and pale in the lees and lets
    // the ground show on the rises. (It was a pair of slow sines, with a quad
    // per ledger cell laid on top for the deep places: the quads are gone.)
    "    float cbzAn = cbzCn(vCbzWP.xz * 0.085) * 0.45 + cbzCn(vCbzWP.xz * 0.47 + 5.0) * 0.33 + cbzCn(vCbzWP.xz * 2.9 + 9.0) * 0.22;\n" +
    "    cbzAg = clamp(cbzAg * 1.25 - (1.0 - cbzAg) * (0.75 - cbzAn) * 1.1, 0.0, 1.0);\n" +
    "    float cbzAm = 0.62 + 0.78 * cbzAn;\n" +
    "    float cbzAlm = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));\n" +
    // A FILM IS THE GROUND SEEN THROUGH DUST: desaturated toward its own
    // luminance and a touch dimmer. The grass is still grass at this stage;
    // it has just stopped being green.
    "    vec3 cbzAdust = mix(gl_FragColor.rgb, vec3(cbzAlm) * vec3(0.97, 0.955, 0.93),\n" +
    "                        clamp(cbzAg * 2.4, 0.0, 1.0));\n" +
    /* THE BLANKET IS AN ALBEDO SWAP, NOT A PAINT BUCKET. A fixed grey (the
       snow term's trick) works for a blizzard because a blizzard does not
       touch the sun; an eruption drives sunInt down 78%, and a constant
       0.20 grey painted over that would GLOW. So the deposit's brightness
       is derived from the fragment's OWN lit luminance — compressed hard
       (pow 0.55) so a lawn, a beach and an asphalt road eighteen times
       darker all land within a factor of five of each other, which is what
       "uniformly grey" actually looks like, and lands at zero at midnight.
       NOT blue-shifted any more (owner, iPad/iPhone, 2026-10-14: "purple-ish
       speckles in the ash"): this colour is written AFTER lighting, so no sun
       ever multiplies it — the old (0.92, 0.99, 1.13) tint went to the screen
       as a blue-violet cast, and P3 phone panels saturate it. Ash is grey
       with a touch of warmth; the dust film above is the same. */
    "    vec3 cbzAcol = pow(max(cbzAlm, 1e-4), 0.55) * 0.30 * cbzAm * vec3(1.04, 1.0, 0.95);\n" +
    // never a full 1.0: the last few percent of the underlying material is
    // what keeps a buried road distinguishable from a buried lawn
    "    gl_FragColor.rgb = max(mix(cbzAdust, cbzAcol, min(0.94, cbzAg * cbzAg * (3.0 - 2.0 * cbzAg))), vec3(0.0));\n" +
    "  }\n" +
    "}\n}\n";

  /* ---- WHO WEARS IT, AND FROM WHEN ----------------------------------------
     FROM BEFORE HE IS LINKED, and never another program when the sky turns. The
     coat used to be put on at the first drop: some sixty materials became sixty
     more programs beside the dry ones, a hundred megabytes of them in the very
     minute it began to rain, and a phone's page ends at two gigabytes.
     So three asks here (tools/three/build.mjs, getProgram) whenever it works out
     which program a thing is drawn with, and the coat is woven into the text
     then, last of all hooks. A program has it for everyone who shares it or for
     no one (KINDS: core/fxwarm.js CBZ.programKind): two texts of one kind would
     be two programs. Whether the weather lies on a thing is a number of its own
     material (uCbzOn), so the small things that share a wall's program stay as
     they are, and in dry weather every pixel pays one comparison.
       WHAT is large outdoor ground: the ground plate, the roads, the merged
     batches, the big roofs, from COAT_MIN_R metres of bounding radius; and what
     its author says is ground (userData.coat; userData.noCoat: never). Never a
     person, never the sea, which has its own shader and its own idea of white. */
  const COAT_MIN_R = 34;
  const uDry = { value: 2 };                // over every uCbzOn while there is no weather
  const WORN = new WeakMap();               // material -> { value: 1 }, its own uCbzOn: the weather lies on it
  const OFF = { value: 0 };
  // the kinds of program that have the coat in them: as fxwarm tells them apart before anything is linked, and by three's own key
  const KINDS = new Set();
  const BARE = new Map(), BAREAS = new WeakMap();      // kind -> who was linked without it (weakly); and as what each was
  let worn = 0;
  /* The first large one of a kind comes after small ones of it were linked: they change over with it, and the dry program goes
     with the last of them. One that is not being drawn would hold it for as long as he is hidden: after ten seconds three
     forgets what it drew him with (that is all dispose does to a material), and he comes back as any new one does. */
  const LATE = []; let lateAt = 0;
  const kindOf = (m, o) => CBZ.programKind ? CBZ.programKind(m, o) : "";      // (disaster.html has no fxwarm: there three's key says it all)
  function newKind(k) {
    if (!k || KINDS.has(k)) return;
    KINDS.add(k);
    const L = BARE.get(k); if (!L) return;
    BARE.delete(k);
    for (const r of L) { const m = r.deref(); if (m) { BAREAS.delete(m); m.needsUpdate = true; LATE.push(r); } }
    lateAt = performance.now() + 10000;
  }
  function lateGo() {
    lateAt = 0; const R = CBZ.renderer, P = R && R.properties; if (!P) return;
    for (const r of LATE.splice(0)) {
      const m = r.deref(), q = m && P.has(m) ? P.get(m) : null; if (!q || !q.programs || q.cbzWaits) continue;
      let dry = q.__version !== m.version; q.programs.forEach((p) => { if (p.cbzCoat) dry = false; });
      if (dry) { m.dispose(); continue; }
      // (drawn since, but not again in this way, a list's or a single one's)
      if (R.cbzLetGo) q.programs.forEach((p, k) => {
        if (p.cbzCoat || p === q.currentProgram || !KINDS.has(k)) return;
        q.programs.delete(k); q.programVariants.clear(); if (q.cbzKinds && q.cbzKinds.get(p.cbzKind) === p) q.cbzKinds.delete(p.cbzKind);
        R.cbzLetGo(p);
      });
    }
    if (CBZ.letPrograms && CBZ.letPrograms((p) => p.cbzCoat !== true && KINDS.has(p.cacheKey))) lateAt = performance.now() + 10000;
  }
  function bare(m, k) {
    let was = BAREAS.get(m); if (!was) BAREAS.set(m, was = new Set()); else if (was.has(k)) return;
    was.add(k); let L = BARE.get(k); if (!L) BARE.set(k, L = []); L.push(new WeakRef(m));
  }
  const canWear = (m) => !!m && !!(m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial || m.isMeshBasicMaterial || m.isMeshToonMaterial);
  const _wide = new THREE.Vector3();
  function isGround(o) {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.material || o === CBZ.citySea) return false;
    const ud = CBZ.dataOf(o), g = o.geometry, a = g && g.attributes;
    // (all cars, and all small shapes, in one draw: that sphere is the whole world and no one's size)
    if (ud && (ud.waterSurface || ud.noCoat) || o.material._cbzCarSheet || g.isInstancedBufferGeometry || !a || !a.normal || !a.position) return false;
    /* `userData.coat` is the author's OPT-IN: the disaster island's outlying
       hills (bounding radius 16-23 m against a 34 m bar) are TERRAIN, and a
       size cannot know that. Measured: a blizzard whitened the sea-level plate
       and the refuge cone and left three green hills in a white island. */
    if (ud && ud.coat) return true;
    if (!g.boundingSphere) { const p = a.position; if (p._cbzHeld || p._cbzGO || !p.array) return false; try { g.computeBoundingSphere(); } catch (e) { return false; } }
    const k = CBZ.sizeOf(o, _wide);      // (asked of every wall there is: core/piece.js)
    return !!g.boundingSphere && g.boundingSphere.radius * Math.max(Math.abs(k.x), Math.abs(k.z)) >= COAT_MIN_R;
  }
  function wear(m) {
    if (!canWear(m) || m.transparent || WORN.has(m)) return;      // (a roof that is faded out later keeps its snow)
    WORN.set(m, { value: 1 }); worn++;
    // (drawn already without it: its program goes on drawing it until the new one is linked, and then it goes)
    const R = CBZ.renderer, q = R && R.properties && R.properties.has(m) ? R.properties.get(m) : null;
    if (!q || !q.programs || !q.programs.size) return;
    if (q.uniforms && q.uniforms.uCbzOn) { q.uniforms.uCbzOn = WORN.get(m); q.uniformsList = q._cbzULV = null; }
    for (const p of q.programs.values()) if (!p.cbzCoat) { m.needsUpdate = true; return; }
  }
  // told of everything that is about to be linked, before any of it is (core/fxwarm.js)
  const weatherSees = CBZ.weatherSees = function (o) {
    if (CFG.WEATHER_SURFACE_COAT === false || !isGround(o)) return;
    const ms = o.material;
    if (Array.isArray(ms)) { for (const m of ms) { wear(m); if (WORN.has(m)) newKind(kindOf(m, o)); } }
    else { wear(ms); if (WORN.has(ms)) newKind(kindOf(ms, o)); }
  };
  CBZ.weatherKind = (k) => KINDS.has(k);
  window.__cbzWeather = {
    wears: function (m, o, key) {
      if (!canWear(m) || CFG.WEATHER_SURFACE_COAT === false) return false;
      if (!WORN.has(m)) weatherSees(o);
      if (KINDS.has(key)) return true;
      const was = BAREAS.get(m); if (was && was.has(key) && !WORN.has(m)) return false;
      const k = kindOf(m, o);
      if (WORN.has(m) || KINDS.has(k)) { newKind(k); newKind(key); return true; }
      if (typeof WeakRef === "function") { if (k) bare(m, k); bare(m, key); }
      return false;
    },
    weave: function (m, sh) {
      const U = sh.uniforms, vs = sh.vertexShader, fs = sh.fragmentShader, at = ["#include <tonemapping_fragment>", "#include <fog_fragment>"].find((t) => fs.indexOf(t) >= 0);
      if (vs.indexOf("#include <fog_vertex>") < 0 || !at) return;      // unknown shader: leave it alone
      U.uCbzOn = WORN.get(m) || OFF; U.uCbzDry = uDry;
      U.uCbzSnowK = uSnow; U.uCbzWetK = uWet; U.uCbzPool = uPool; U.uCbzSky = uSky; U.uCbzAshP = uAshP; U.uCbzAshK = uAshK; U.uCbzPlas = uPlas;
      U.uCbzMirN = uMirN; U.uCbzMirP = uMirP; U.uCbzMirC = uMirC; U.uCbzField = WATER.field; U.uCbzLevel = WATER.at; Object.assign(U, uDom);
      sh.vertexShader = "varying vec3 vCbzWP;\nvarying float vCbzUp;\n" + vs.replace("#include <fog_vertex>",
        // the raw `normal` ATTRIBUTE, not `objectNormal`: MeshBasicMaterial's
        // vertex program never includes <beginnormal_vertex>, so objectNormal
        // does not exist there — and city/biome_snow.js's whole massif is
        // Basic. The attribute is declared in every non-raw shader prefix.
        "{ vec4 cbzQ = vec4(transformed, 1.0); vec3 cbzN = normal;\n#ifdef USE_INSTANCING\n  cbzQ = instanceMatrix * cbzQ; cbzN = mat3(instanceMatrix) * cbzN;\n#endif\n" +
        "  vCbzWP = (modelMatrix * cbzQ).xyz; cbzN = mat3(modelMatrix) * cbzN;\n" +
        // a zero-length normal (a collapsed quad, a degenerate batch vertex)
        // must not normalize() into NaN: Apple GPUs carry the NaN through
        // every mix() below into the pixel, where desktop ones flush it
        "  vCbzUp = clamp(cbzN.y / max(length(cbzN), 1e-5), 0.0, 1.0); }\n#include <fog_vertex>");
      sh.fragmentShader = "uniform float uCbzOn;\nuniform float uCbzDry;\nuniform float uCbzSnowK;\nuniform float uCbzWetK;\n" +
        "uniform vec4 uCbzPool;\nuniform vec4 uCbzSky;\n" +
        "uniform vec4 uCbzAshP;\nuniform vec4 uCbzAshK;\nuniform vec3 uCbzPlas;\n" +
        "uniform float uCbzMirN;\nuniform vec4 uCbzMirP[" + MIR + "];\nuniform vec4 uCbzMirC[" + MIR + "];\n" +
        // (a ground with a relief has asked for the picture of the hollows itself)
        (fs.indexOf("uniform sampler2D uCbzField;") < 0 ? "uniform sampler2D uCbzField;\nuniform float uCbzLevel;\n" : "") +
        "varying vec3 vCbzWP;\nvarying float vCbzUp;\n" +
        "float cbzCh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n" +
        "float cbzCn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cbzCh(i), cbzCh(i + vec2(1.0, 0.0)), f.x), mix(cbzCh(i + vec2(0.0, 1.0)), cbzCh(i + vec2(1.0, 1.0)), f.x), f.y); }\n" +
        WATER_GLSL("cbzCh") +
        fs.replace(at, () => COAT_FS + at);
    },
  };

  // whoever builds ground out of pieces no larger than a house says so himself
  // (world/disaster_arena.js: the island's shells, whose roofs stood bare in a blizzard)
  CBZ.weatherCoat = function (mat) { if (CFG.WEATHER_SURFACE_COAT === false || !canWear(mat)) return false; wear(mat); return true; };
  // the sky the coat is lit by and the snow lying (systems/snowpack.js draws the
  // same snow with a depth), and the walls the wind plasters
  CBZ.weatherCoatU = { sky: uSky, snow: uSnow, water: uDom, waterGLSL: WATER_GLSL };      // (water: for what the coat does not reach, frontier/land.js its streets)
  CBZ.weatherPlaster = function (wx, wz, k) { uPlas.value.set(wx, wz, clamp01(k)); };

  /* A TREE IN THE WEATHER. The trees draw as instances, which the coat above
     does not know, so an island stood up to its eaves in snow under green
     palms. Leaves and bark hold what lands on them: snow on whatever looks up
     and on the side the wind comes from, ash the same, and they go dark in the
     rain. Born on the material, so nothing recompiles when the sky turns. */
  CBZ.weatherLeafCoat = function (mat) {
    if (CFG.WEATHER_SURFACE_COAT === false || !mat || (mat.userData && mat.userData._cbzLeaf)) return false;
    const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : "";
    mat.onBeforeCompile = function (sh) {
      if (prev) prev.call(this, sh);
      if (sh.vertexShader.indexOf("#include <fog_vertex>") < 0 || sh.fragmentShader.indexOf("#include <tonemapping_fragment>") < 0) return;
      sh.uniforms.uCbzSnowK = uSnow; sh.uniforms.uCbzWetK = uWet; sh.uniforms.uCbzSky = uSky; sh.uniforms.uCbzPlas = uPlas; sh.uniforms.uCbzAshP = uAshP; sh.uniforms.uCbzAshK = uAshK;
      sh.vertexShader = "varying vec3 vCbzWP;\nvarying vec3 vCbzLn;\n" + sh.vertexShader.replace("#include <fog_vertex>",
        "{ vec4 cbzQ = vec4(transformed, 1.0); vec3 cbzM = normal;\n#ifdef USE_INSTANCING\n  cbzQ = instanceMatrix * cbzQ; cbzM = mat3(instanceMatrix) * cbzM;\n#endif\n" +
        "  vCbzWP = (modelMatrix * cbzQ).xyz; cbzM = mat3(modelMatrix) * cbzM; vCbzLn = cbzM / max(length(cbzM), 1e-5); }\n#include <fog_vertex>");
      sh.fragmentShader = "uniform float uCbzSnowK;\nuniform float uCbzWetK;\nuniform vec4 uCbzSky;\nuniform vec3 uCbzPlas;\nuniform vec4 uCbzAshP;\nuniform vec4 uCbzAshK;\nvarying vec3 vCbzWP;\nvarying vec3 vCbzLn;\n" +
        "float cbzLh(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }\n" +
        "float cbzLs(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);\n" +
        "  return mix(mix(mix(cbzLh(i), cbzLh(i + vec3(1.0, 0.0, 0.0)), f.x), mix(cbzLh(i + vec3(0.0, 1.0, 0.0)), cbzLh(i + vec3(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(cbzLh(i + vec3(0.0, 0.0, 1.0)), cbzLh(i + vec3(1.0, 0.0, 1.0)), f.x), mix(cbzLh(i + vec3(0.0, 1.0, 1.0)), cbzLh(i + vec3(1.0)), f.x), f.y), f.z); }\n" +
        sh.fragmentShader.replace("#include <tonemapping_fragment>",
          "gl_FragColor.rgb *= 1.0 - 0.26 * uCbzWetK;\n" +
          "if (uCbzSnowK > 0.001) {\n" +
          "  float cbzN = cbzLs(vCbzWP * 1.6) * 0.55 + cbzLs(vCbzWP * 5.3) * 0.45;\n" +
          "  float cbzU = (gl_FrontFacing ? 1.0 : -1.0) * vCbzLn.y;\n" +
          "  float cbzW = max(0.0, dot(vCbzLn.xz, -uCbzPlas.xy)) * uCbzPlas.z;\n" +
          "  float cbzK = smoothstep(0.22, 0.55, cbzU * 0.9 + cbzW * 0.75 + (cbzN - 0.5) * 0.95 - 0.5 * (1.0 - uCbzSnowK)) * smoothstep(0.03, 0.4, uCbzSnowK);\n" +
          "  float cbzL = clamp(dot(uCbzSky.rgb, vec3(0.333)) * 1.35, 0.04, 0.95);\n" +
          "  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(vec3(0.70, 0.78, 0.90), vec3(0.98, 0.99, 1.0), clamp(cbzU * 0.7 + cbzN * 0.5, 0.0, 1.0)) * cbzL, cbzK * 0.96);\n" +
          "}\n" +
          "if (uCbzAshK.x > 0.001) {\n" +
          "  vec2 cbzV = vCbzWP.xz - uCbzAshP.xy; float cbzD = max(length(cbzV), 0.001), cbzR = cbzD / max(1.0, uCbzAshK.y);\n" +
          "  float cbzA = clamp(uCbzAshK.x * (uCbzAshK.w + (1.0 - uCbzAshK.w) * pow(max(dot(cbzV / cbzD, uCbzAshP.zw), 0.0), uCbzAshK.z)) / (1.0 + cbzR * cbzR), 0.0, 1.0);\n" +
          "  float cbzG = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));\n" +
          "  float cbzJ = cbzA * smoothstep(-0.2, 0.7, vCbzLn.y + (cbzLs(vCbzWP * 2.1) - 0.5) * 0.8);\n" +
          "  gl_FragColor.rgb = mix(gl_FragColor.rgb, pow(max(cbzG, 1e-4), 0.55) * vec3(0.32, 0.31, 0.295), clamp(cbzJ * 1.6, 0.0, 0.92));\n" +
          "}\n#include <tonemapping_fragment>");
    };
    mat.customProgramCacheKey = function () { return "cbzLeaf|" + prevKey; };
    mat.userData = Object.assign({}, mat.userData, { _cbzLeaf: 1 });
    mat.needsUpdate = true;
    return true;
  };

  /* THE NET. Everything large was seen before it was linked; this is one look
     over the world when the weather begins (and again in another world), for
     what has grown since or came by another way. */
  let coatScanned = false;
  function coatScan() {
    if (coatScanned || CFG.WEATHER_SURFACE_COAT === false) return;
    coatScanned = true;
    if (scene && scene.traverse) scene.traverse(weatherSees);
  }

  function coatTick(dt) {
    if (CFG.WEATHER_SURFACE_COAT === false) return;
    // ...ash included: a volcano is the one event that puts something on the
    // ground without a drop of rain, and without this line the coat was never
    // scanned at all in an eruption-only session.
    const on = wetLook > 0.001 || cover > 0.001 || pool > 0.001 || ash.amount > 0.001;
    uDry.value = on ? 0.5 : 2;
    if (on) coatScan();
    if (wetLook > 0.001 && !WATER.field.value) fieldTick();
    WATER.at.value = WATER.level + WATER.dry * (1 - wetLook) + 0.5 * (1 - sstep(0, 0.2, wetLook));
    uWet.value = wetLook;
    uSnow.value = cover;
    if (ash.amount > ashPeakSeen) ashPeakSeen = ash.amount;
    uAshP.value.set(ash.x, ash.z, ash.wx, ash.wz);
    uAshK.value.set(ash.amount, Math.max(1, ash.reach), Math.max(0.2, ash.lobe), ash.spread);
    // The pond level is only honest near ONE point, and in the game that
    // point is the camera (it rides the player). A photography harness that
    // parks its own camera somewhere else may nominate the point instead —
    // CBZ.weatherPoolAnchor {x,z} — or the flooded street it is framing
    // renders bone dry. Unset (the shipped game), this line is the camera.
    const cp = CBZ.weatherPoolAnchor || cam.position;
    if (pool > 0.01 && CBZ.groundWaterLevelY) {
      const y = +CBZ.groundWaterLevelY(cp.x, cp.z);
      if (Number.isFinite(y)) uPool.value.set(y, cp.x, cp.z, 380);
      else uPool.value.set(0, 0, 0, 0);
    } else uPool.value.set(0, 0, 0, 0);
    // the sky the water reflects is whatever the sky IS this minute — the fog
    // colour daynight.js writes every frame, so the flood goes dark at night
    // instead of glowing like a lit pool.
    let fc = scene.fog && scene.fog.color;
    // (before the driven fog lerp above touched it: the island's own)
    if (CBZ.worldLook > 0 && CBZ.islandFog) fc = CBZ.islandFog;
    uSky.value.set(fc ? fc.r * 1.05 : 0.55, fc ? fc.g * 1.05 : 0.63, fc ? fc.b * 1.08 : 0.72,
      (CBZ.now || 0) * 0.001);
    SKYM.low.w = clamp01(intensity * (1 - snowMix));
    if (!SKYM.live && fc) { SKYM.low.set(fc.r * 0.85, fc.g * 0.85, fc.b * 0.85, SKYM.low.w); SKYM.top.set(fc.r * 0.4, fc.g * 0.4, fc.b * 0.42, 0); }      // (a page without core/sky.js)
    const lo = SKYM.low, hi = SKYM.top, F = uDom.uCbzFar.value;
    F.x = lo.x + (hi.x - lo.x) * 0.14; F.y = lo.y + (hi.y - lo.y) * 0.14; F.z = lo.z + (hi.z - lo.z) * 0.14;
    if (wetLook > 0.05) skylineTick(dt);
  }
  /* HOW HIGH WHAT STANDS ROUND THE EYE GOES UP: one short ray a frame, at four, twelve, twenty-seven and forty-five degrees in each
     of eight directions, by the camera's own measure (systems/camera.js clearDist). All of them round once a second; what they find
     comes in slowly, so walking past a gap between two houses opens it in the water as it opens in the street. */
  const LINE_UP = [0.07, 0.21, 0.45, 0.71], LINE_IS = [0, 0.13, 0.33, 0.58, 0.85], lineAt = new Float32Array(8), lineWas = new Float32Array(8);
  let lineI = 0, lineN = 0;
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  function skylineTick(dt) {
    const c = cam && cam.position; if (!c || !CBZ.camClearDist) return;
    const s = LINE_UP[lineN], a = lineI * Math.PI / 4, h = Math.sqrt(1 - s * s), far = Math.min(90, 34 / s), x = Math.cos(a) * h, z = Math.sin(a) * h;
    const hit = CBZ.camClearDist(c.x, c.y, c.z, c.x + x * far, c.y + s * far, c.z + z * far, 0.02) < far - 0.1;
    if (hit && lineN < 3) lineN++; else { lineWas[lineI] = LINE_IS[hit ? 4 : lineN]; lineI = (lineI + 1) & 7; lineN = 0; }
    const k = Math.min(1, dt * 2.5), H = uDom.uCbzHor.value;
    // (straight down a street the ray finds nothing, and yet there is only a slit of sky there: an open way is half as high as what stands beside it)
    for (let i = 0; i < 8; i++) lineAt[i] += (Math.max(lineWas[i], 0.5 * Math.max(lineWas[(i + 1) & 7], lineWas[(i + 7) & 7])) - lineAt[i]) * k;
    // (a street is open two ways and shut two ways: its mean, once round and twice round say as much as the eight)
    let m = 0, c1 = 0, s1 = 0, c2 = 0, s2 = 0;
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, v = lineAt[i]; m += v / 8; c1 += v * Math.cos(a) / 4; s1 += v * Math.sin(a) / 4; c2 += v * Math.cos(2 * a) / 4; s2 += v * Math.sin(2 * a) / 4; }
    H.set(m, c1, s1, c2); uDom.uCbzFar.value.w = 2 * s2;
  }

  /* ---- WHAT THE WATER DOES TO YOU ----------------------------------------
     THE SCIENCE, priced (owner's brief): six inches of fast water knocks a
     person down; two feet floats a vehicle; the killers are drowning,
     blunt trauma in the current, hypothermia, and electrocution from
     submerged utilities. Every one of those is a real state here, and none
     of it is a special case for one disaster — it is what deep moving water
     DOES, in any mode, whether a def asserted the level or the rain did. */
  const KNOCK_D = 0.15;      // six inches
  const KNOCK_V = 2.0;       // ...moving this fast
  const FLOAT_D = 0.60;      // two feet: a car is off its tyres
  const COLD_SECS = 26;      // immersion before the cold starts costing hp
  let shinKnockdowns = 0, carsFloated = 0, electrocutions = 0, coldDeaths = 0;
  const _fl = { x: 0, z: 0, speed: 0 };

  function survOn() { return CBZ.game && CBZ.game.mode === "survival" && CBZ.surv; }
  /* ONE HURT, FOUR ROSTERS. Each kind goes down the bus that owns it — the
     survival mode's own hurt(), the city's player-damage path, the police
     path, the ped path — so the killfeed reads the same cause whichever mode
     the flood happened in and no roster is damaged behind its owner's back. */
  function hurt(a, dmg, cause, kind) {
    if (!a || a.dead) return;
    if (kind === "player") {
      if (survOn() && CBZ.surv.hurt) CBZ.surv.hurt(CBZ.surv.playerActor || a, dmg, { cause: cause });
      else if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(dmg, a.pos.x, a.pos.z, cause, false, null, false);
      return;
    }
    if (kind === "bot") { if (CBZ.surv && CBZ.surv.hurt) CBZ.surv.hurt(a, dmg, { cause: cause }); return; }
    if (kind === "cop" && CBZ.cityHurtCop) {
      CBZ.cityHurtCop(a, dmg, { fromX: a.pos.x, fromZ: a.pos.z, cause: cause });
      return;
    }
    // systems/childsafe.js seals `hp` on children behind an accessor that
    // silently swallows decreases, so a raw write here would not throw — it
    // would just be a lie in the audit (damage counted, never applied).
    // Refuse it out loud instead: children are not flood casualties.
    if (a.child) return;
    a.hp = (a.hp == null ? 100 : a.hp) - dmg;
    if (a.hp <= 0 && CBZ.cityKillPed) CBZ.cityKillPed(a, { fromX: a.pos.x, fromZ: a.pos.z, force: 3, byPlayer: false }, cause);
  }
  function eachActor(fn) {
    if (survOn()) {
      const b = CBZ.bots || [];
      for (let i = 0; i < b.length; i++) if (!b[i].dead) fn(b[i], "bot");
      const pa = CBZ.surv.playerActor;
      if (pa && !pa.dead) fn(pa, "player");
      return;
    }
    const p = CBZ.cityPeds || [];
    for (let i = 0; i < p.length; i++) if (!p[i].dead && !p[i].inCar) fn(p[i], "ped");
    const c = CBZ.cityCops || [];
    for (let i = 0; i < c.length; i++) if (!c[i].dead) fn(c[i], "cop");
    const me = CBZ.city && CBZ.city.playerActor;
    if (me && !me.dead) fn(me, "player");
  }

  let hazT = 0, arcT = 0, arc = null, lampList = null, lampT = 0;
  function hazardTick(dt) {
    if (CFG.WEATHER_FLOOD_HAZARD === false || pool <= 0.02) {
      if (arc) arc = null;
      return;
    }
    const depthAt = CBZ.groundWaterAt;
    const flowAt = CBZ.groundWaterFlowAt;
    if (!depthAt || !flowAt) return;
    // the crowd is priced a few times a second, the player every frame — he is
    // the one who can feel the difference
    hazT -= dt;
    const crowd = hazT <= 0;
    if (crowd) hazT = 0.2;
    const P = CBZ.player;

    eachActor(function (a, kind) {
      const me = kind === "player";
      if (!a.pos) return;
      if (!me && !crowd) return;
      if (!me && CBZ.body && CBZ.body.busy(a)) return;
      const step = me ? dt : 0.2;
      const d = depthAt(a.pos.x, a.pos.z);
      if (d <= 0.02) { a._fwT = 0; return; }
      const f = flowAt(a.pos.x, a.pos.z, _fl);
      // SIX INCHES OF FAST WATER TAKES YOU OFF YOUR FEET
      if (d >= KNOCK_D && f.speed >= KNOCK_V && CBZ.body) {
        const p = Math.min(0.9, (f.speed - KNOCK_V) * 0.22 + (d - KNOCK_D) * 0.5) * step;
        if (Math.random() < p) {
          // FORCE MATTERS: systems/grapple.js reads >12 as a full launch with a
          // violent ragdoll, and water does not throw people through the air —
          // it takes their feet away. 4.5 + v/2 lands in the stagger/topple
          // band even in a 10 m/s torrent, which is the real injury.
          CBZ.body.hit(a, { dir: { x: f.x / (f.speed || 1), z: f.z / (f.speed || 1) },
            force: 4.5 + f.speed * 0.5, knockdown: 1.0 + Math.random() * 0.6 });
          shinKnockdowns++;
        }
      }
      // and once you are in it, it carries you
      if (d >= 0.25 && f.speed > 0.6) {
        const drag = Math.min(1, (d - 0.2) * 1.6) * f.speed * 0.55;
        if (me) {
          const ph = (P && (P._phys || (P._phys = { kx: 0, kz: 0 }))) || null;
          if (ph) { ph.kx = (ph.kx || 0) + f.x * drag * step; ph.kz = (ph.kz || 0) + f.z * drag * step; }
        } else {
          a.pos.x += f.x * drag * step * 0.5;
          a.pos.z += f.z * drag * step * 0.5;
          if (CBZ.collide) CBZ.collide(a.pos, 0.5);
        }
      }
      // BLUNT TRAUMA: debris in a torrent, not a gentle drift
      if (d >= 0.5 && f.speed >= 4.5 && Math.random() < 0.10 * step) {
        hurt(a, 7 + Math.random() * 9, "swept away by the flash flood", kind);
      }
      // HYPOTHERMIA: immersion has a clock, and it is the flood's quiet killer
      a._fwT = (a._fwT || 0) + (d >= FLOAT_D ? step : -step * 0.5);
      if (a._fwT < 0) a._fwT = 0;
      if (a._fwT > COLD_SECS) {
        const before = me ? null : a.hp;
        hurt(a, (2.2 + (a._fwT - COLD_SECS) * 0.12) * step, "died of hypothermia in the floodwater", kind);
        if (before != null && a.hp != null && a.hp <= 0 && before > 0) coldDeaths++;
      }
    });

    // THE CAR IS THE TRAP. vehicles.js already drowns the engine and tips you
    // out when the water takes it — what it cannot know is that you went under
    // with the cabin, so the air you surface with is the air you had left.
    if (P && P.pos) {
      const dCar = depthAt(P.pos.x, P.pos.z);
      if (P.driving && dCar >= FLOAT_D) {
        P._floodTrap = Math.min(6, (P._floodTrap || 0) + dt);
        if (P.breath != null) P.breath = Math.max(0, P.breath - dt * 6);
      } else if (P._floodTrap) {
        P._floodTrap -= dt * 0.5;
        if (P._floodTrap <= 0) P._floodTrap = 0;
        // still under, and it was the car that put you there
        if (dCar > 1.1 && P.breath != null && P.breath <= 0.2) {
          hurt(CBZ.city && CBZ.city.playerActor || CBZ.surv && CBZ.surv.playerActor || P,
            9 * dt, "drowned trapped in a car", "player");
        }
      }
    }

    // ELECTROCUTION — a submerged street-light base energises the water around
    // it. RARE, and it announces itself: the sparking at the waterline is the
    // tell, and it is the only warning there is.
    if (!survOn()) {
      lampT -= dt;
      if (!lampList || lampT <= 0) {
        lampT = 4;
        lampList = [];
        const A = CBZ.city && CBZ.city.arena;
        const sp = (A && A.streetProps) || [];
        const cp = cam.position;
        for (let i = 0; i < sp.length && lampList.length < 40; i++) {
          const s = sp[i];
          if (!s || s.type !== "lamp") continue;
          if (Math.abs(s.x - cp.x) > 90 || Math.abs(s.z - cp.z) > 90) continue;
          lampList.push(s);
        }
      }
      arcT -= dt;
      if (arc) {
        arc.t -= dt;
        if (arc.t <= 0) arc = null;
        else {
          if (CBZ.bulletImpact && Math.random() < dt * 26) {
            _v3a.set(arc.x + (Math.random() - 0.5) * 0.5, arc.y, arc.z + (Math.random() - 0.5) * 0.5);
            _v3b.set(0, 1, 0);
            try { CBZ.bulletImpact(_v3a, _v3b, { kind: "spark", power: 1.4 }); } catch (e) {}
          }
          eachActor(function (a, kind) {
            if (!a.pos || a._zapped) return;
            if (Math.hypot(a.pos.x - arc.x, a.pos.z - arc.z) > 3.6) return;
            if (depthAt(a.pos.x, a.pos.z) < 0.2) return;
            a._zapped = 1;
            electrocutions++;
            hurt(a, 260, "electrocuted in the floodwater", kind);
          });
        }
      } else if (arcT <= 0 && lampList && lampList.length) {
        arcT = 9 + Math.random() * 14;
        const s = lampList[(Math.random() * lampList.length) | 0];
        if (s && depthAt(s.x, s.z) >= 0.28) {
          const gy = CBZ.floorAt ? CBZ.floorAt(s.x, s.z) : 0;
          arc = { x: s.x, z: s.z, y: gy + depthAt(s.x, s.z), t: 1.6 };
          if (CBZ.sfxAt) CBZ.sfxAt("shoot_pistol", s.x, s.z, { volume: 0.25 });
          eachActor(function (a) { a._zapped = 0; });
        }
      }
    }

    // CARS FLOAT. vehicles.js sinks a car that finds itself over water and
    // world/water_float.js adopts the hull — this only COUNTS it, so the audit
    // can prove the two feet of water did something a flag could not fake.
    const cars = CBZ.cityCars;
    if (cars && crowd) for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || !c.pos || c._gwFloated) continue;
      if (depthAt(c.pos.x, c.pos.z) >= FLOAT_D && (c._flooded || c.dead)) { c._gwFloated = 1; carsFloated++; }
    }
  }
  const _v3a = new THREE.Vector3(), _v3b = new THREE.Vector3();

  // ---- main tick ------------------------------------------------------
  // order 90: late, so we darken fog AFTER daynight (order 2) sets it and
  // adjust hemi AFTER daynight has written its baseline this frame.
  CBZ.onAlways(90, function (dt) {
    if (!dt || dt <= 0) return;
    if (lateAt && performance.now() > lateAt) lateGo();

    // WEATHER OUTLIVES ITSELF NOW: puddles have to drain and snow has to melt
    // long after the last drop fell, so the dark path may only close when the
    // GROUND is dry too — otherwise a storm would leave the streets flooded
    // for the rest of the session.
    const groundLive = pool > 0.0005 || cover > 0.0005 || wetLook > 0.0005 || settleT > 0 ||
      drv.pool > 0.0005 || drv.cover >= 0 ||
      // the ash blanket is ground state too: skipping the tick while it is
      // still standing would freeze the veil on the island for the rest of
      // the match instead of letting it erode.
      ashHold > 0 || ash.amount > 0.0005;
    // DARK-PATH EARLY-OUT: with the ambient storm off and nothing driving,
    // the whole tick is skipped — the throttled indoor test used to scan
    // CBZ.platforms and raycast 5×/sec for a cloud that could never appear.
    // (`strobeS` is in the test because a drawn bolt can strike under a clear
    // sky — a scripted beat, a test harness — and the tick that consumes the
    // request must not be the one thing that got skipped.)
    // (`overcast` joins the test for the same reason the ground did: the deck
    // outlives the last drop by design, and a tick skipped while it is still
    // easing out would freeze a storm sky over a finished storm.)
    if (!AUTO && drvHold <= 0 && intensity === 0 && drv.fog <= 0 &&
        drv.lightning <= 0 && flashT <= 0 && strobeS <= 0 && pendingThunder <= 0 &&
        overcast <= 0.0005 && !groundLive) return;

    // ---- evolve the AMBIENT storm over minutes ----
    let ambient = 0, ambWind = 0;
    if (AUTO) {
      phaseT -= dt;
      if (phaseT <= 0) rollWeather();
      ambient = (autoI += (target - autoI) * Math.min(1, dt * 0.12));
      ambWind = (autoW += (windTarget - autoW) * Math.min(1, dt * 0.25));
    }

    // ---- the DRIVEN layer wins while it is being asserted ----
    if (drvHold > 0) {
      drvHold -= dt;
    } else {
      // released: bleed every driven field to zero so the sky eases back
      const k = Math.min(1, dt / RELEASE);
      drv.rain -= drv.rain * k; drv.snow -= drv.snow * k; drv.ashfall -= drv.ashfall * k;
      if (drv.ashfall < 0.004) drv.ashfall = 0;
      drv.wind -= drv.wind * k; drv.fog -= drv.fog * k;
      drv.lightning -= drv.lightning * k;
      drv.clear = 0; drv.deck = 0; drv.bolts = false;
      // the flood recedes with the storm that made it; the snow it laid down
      // goes back to melting on its own clock rather than snapping away
      drv.pool -= drv.pool * k;
      if (drv.pool < 0.004) drv.pool = 0;
      if (drv.cover >= 0) drv.cover = -1;
      if (drv.rain < 0.004 && drv.snow < 0.004) { drv.rain = drv.snow = 0; drv.fogColor = -1; }
    }
    // THE ASH RELEASES ON ITS OWN CLOCK (see ashHold). While the aftermath
    // scar tick keeps asserting it, this never runs; when the driver dies
    // mid-event the blanket bleeds off instead of being painted on forever.
    if (ashHold > 0) ashHold -= dt;
    else if (ash.amount > 0) {
      ash.amount -= ash.amount * Math.min(1, dt / RELEASE);
      if (ash.amount < 0.004) ash.amount = 0;
    }
    const drvI = Math.max(drv.rain, drv.snow);
    intensity = Math.max(ambient, drvI);
    // WIND: the driven bearing wins outright while driven (a hurricane's wind
    // IS the weather's wind), otherwise the ambient bearing eases in.
    const tgtWind = drvI > 0 || drv.wind > 0 ? drv.wind : ambWind;
    const bx = drvI > 0 || drv.wind > 0 ? drv.wx : windTX;
    const bz = drvI > 0 || drv.wind > 0 ? drv.wz : windTZ;
    wind += (tgtWind - wind) * Math.min(1, dt * 0.9);
    windX += (bx - windX) * Math.min(1, dt * 1.2);
    windZ += (bz - windZ) * Math.min(1, dt * 1.2);
    const wm = Math.hypot(windX, windZ) || 1; windX /= wm; windZ /= wm;
    if (intensity < 0.002) intensity = 0;

    // snow LOOK: fat slow white flakes instead of thin fast blue-grey streaks.
    // One material, two ends of a lerp — never a second particle system.
    const snowT = drvI > 0 ? (drv.snow / Math.max(1e-4, drvI)) : 0;
    snowMix += (snowT - snowMix) * Math.min(1, dt * 2.2);
    // the grains' share of the cloud: ash wins the look wherever it is the
    // heavier of the two precipitations falling through this camera
    const precipI = Math.max(intensity, drv.ashfall);
    const ashT = precipI > 0.002 ? (drv.ashfall >= intensity ? 1 : drv.ashfall / Math.max(1e-4, precipI)) : 0;
    ashMix += (ashT - ashMix) * Math.min(1, dt * 1.6);
    // ---- indoor check (throttled ~5x/sec, ONLY when precipitation is live &
    // below rooftop altitude — skipping on clear sunny days avoids 1.45 ms avg /
    // 21 ms max platform+raycast scans when zero raindrops exist). ----
    const live = Math.min(DROPS, Math.round(Math.pow(precipI, 0.8) * maxDrops()));
    if (live > 0 && (!cam || cam.position.y < 70)) {
      indoorCD -= dt;
      if (indoorCD <= 0) {
        indoors = testIndoors();
        indoorCD = 0.25;
      }
    } else {
      indoors = false;
    }
    // under a roof nothing falls: re-shows the instant the next throttled test
    // clears `indoors` after stepping back outside
    drawFall(dt, precipI, live);

    // ---- the cloud deck overhead (read by core/sky.js) ----
    // Three sources, max-combined, because a sky can be overcast for any of
    // them independently: rain implies the cloud it fell out of; a driver
    // asserting `lightning` IS declaring a storm whatever the rain says; and
    // a driver's own `fog` is its mood dial, which a whiteout uses to bring
    // the ceiling down without raining harder.
    let ocTarget = Math.min(1, Math.max(
      intensity * 1.25 - 0.05,
      drv.lightning * 0.95,
      drv.fog * 0.9, drv.deck));
    // an EYE overhead: the deck is open here whatever the rain implies
    if (drv.clear > 0) ocTarget = Math.min(ocTarget, 1 - drv.clear);
    const ocEase = drv.clear > 0 ? OC_EASE * 1.6
      : (ocTarget < overcast && CFG.WEATHER_SLOW_CLEAR !== false && settleT <= 0) ? OC_EASE_DOWN : OC_EASE;
    overcast += (ocTarget - overcast) * Math.min(1, dt * ocEase);
    if (overcast < 0.0004) overcast = 0;

    // ---- fog darkening while raining ----
    // A driver may nominate its OWN mood colour (a blizzard's whiteout is not
    // storm-grey) and its own strength, so the same one lerp serves both.
    const fogK = Math.max(intensity * 0.6, drv.fog);
    if (scene.fog && scene.fog.color && fogK > 0.001) {
      _fogTmp.setHex(drv.fogColor >= 0 ? drv.fogColor : FOG_DARK);
      // rain at night hangs in the night's own air: this slate is a daylight
      // grey, and it turned a wet midnight into a pale one
      if (CBZ.lightRig && CBZ.lightRig.cityHaze && CBZ.game && CBZ.game.mode === "city") CBZ.lightRig.cityHaze(_fogTmp);
      scene.fog.color.lerp(_fogTmp, Math.min(0.85, fogK));
    }

    // ---- lightning (night only, unless a driver explicitly asks for it) ----
    tryLightning(dt);

    // ---- and what the weather LEAVES: water on the ground, snow on it, and
    //      the price of standing in either ----
    groundTick(dt);
    coatTick(dt);
    hazardTick(dt);
  });

  // Leaving a mode must put the ground back. The sea already does this
  // (systems/disasters.js @28.05 zeroes the surge); the puddles are ours.
  let lastMode = null;
  CBZ.onAlways(28.06, function () {
    const m = CBZ.game ? CBZ.game.mode : null;
    if (m === lastMode) return;
    lastMode = m;
    if (CBZ.weatherGroundReset) CBZ.weatherGroundReset();
    if (CBZ.groundWaterForget) CBZ.groundWaterForget();
    // a new mode is a new WORLD: the survival island's ground did not exist
    // when the city was scanned, so the sweep has to be allowed to run again.
    coatScanned = false;
  });

  // ---- new-run / reset hygiene ---------------------------------------
  // If a fresh run starts (elapsed resets), keep current weather but make
  // sure no lightning flash is stuck "on" across the transition.
  let lastElapsed = 0;
  CBZ.onAlways(91, function () {
    const g = CBZ.game;
    if (!g) return;
    if (g.elapsed < lastElapsed - 0.5) {
      // run restarted: clear any in-flight flash so hemi isn't left bright.
      // daynight (order 2) re-asserts hemi.intensity every frame, so simply
      // dropping our additive flash is enough — no need to restore by hand.
      flashT = 0; flash = 0; flashBump = 0; pendingThunder = 0; strikeCD = 4 + rng() * 4;
    }
    lastElapsed = g.elapsed;
  });

  // expose a tiny read-only hook for other systems / debugging
  CBZ.weather = {
    get intensity() { return intensity; },
    get raining() { return intensity > 0.1; },
    get wind() { return wind; },
    get windX() { return windX; },
    get windZ() { return windZ; },
    get snow() { return snowMix; },
    get ashfall() { return drv.ashfall; },
    get driven() { return drvHold > 0; },
    // WHAT IS OVERHEAD. `overcast` is how much cloud deck the sky is carrying,
    // 0..1 (core/sky.js paints it); `flash` is the live additive intensity of
    // a lightning stroke, 0 between them.
    get overcast() { return overcast; },
    get flash() { return flashBump; },
    // WHAT THE WEATHER LEFT BEHIND — the two scalars anything downstream
    // needs to know the world is wet or white without asking three files.
    get groundWater() { return pool; },
    get snowCover() { return cover; },
    get wetness() { return wetLook; },
    // how blanketed the downwind axis is, 0..6 (1 = the blanket depth)
    get ashVeil() { return ash.amount; },
  };

  // Evidence for the ratchet: is the shared weather actually carrying the load
  // a disaster used to fork? `driven` proves the API is being used at all;
  // `auto` says whether the ambient storm is even running on this build.
  CBZ.weatherAudit = function () {
    return {
      auto: AUTO,
      driveOn: CFG.WEATHER_DRIVE !== false,
      driven: drvHold > 0,
      intensity: +intensity.toFixed(3),
      wind: +wind.toFixed(2),
      windDir: [+windX.toFixed(3), +windZ.toFixed(3)],
      snowMix: +snowMix.toFixed(3),
      indoors: indoors,
      /* ---- WEATHER LEAVES STATE ON THE GROUND: the evidence ----
         Every one of these is measured from live state. `privateWaterPlanes`
         is the ratchet that matters: the rain floods the city through the
         shared water field, so the count of meshes anybody built to fake a
         rising flood must stay at ZERO. */
      groundWater: +pool.toFixed(3),
      groundWaterPeak: +poolPeak.toFixed(3),
      snowCover: +cover.toFixed(3),
      snowCoverPeak: +coverPeak.toFixed(3),
      // THE ASH VEIL AS EVIDENCE: a nonzero amount with a live reach is the
      // proof the deposit is being drawn by the shared coat and not by five
      // thousand quads. `ashVeilPeak` survives the event's own release.
      ashVeil: +ash.amount.toFixed(3),
      ashVeilPeak: +ashPeakSeen.toFixed(3),
      ashReach: Math.round(ash.reach),
      wetness: +wetLook.toFixed(3),
      coatedMaterials: worn,
      shinKnockdowns: shinKnockdowns,
      carsFloated: carsFloated,
      electrocutions: electrocutions,
      hypothermiaDeaths: coldDeaths,
      privateWaterPlanes: CBZ.groundWaterAudit ? CBZ.groundWaterAudit().privateWaterPlanes : 0,
      flags: {
        groundWater: CFG.WEATHER_GROUND_WATER !== false,
        cityPools: CFG.CITY_RAIN_POOLS !== false,
        snowCover: CFG.WEATHER_SNOW_COVER !== false,
        coat: CFG.WEATHER_SURFACE_COAT !== false,
        hazard: CFG.WEATHER_FLOOD_HAZARD !== false,
      },
    };
  };
})();
