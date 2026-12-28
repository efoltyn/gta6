/* ============================================================
   core/lights.js — THE LIGHT RIG. One key, one sky/ground ambient,
   one bounce fill, and the single API every writer routes through.

   WHAT WAS WRONG: the whole game was lit by exactly two lights — a
   directional sun at 1.05 and a hemisphere at 0.85. Nothing bounced.
   A wall facing away from the sun received only the hemisphere's flat
   ground colour, so every shadow side of every building read as the
   same dead grey slab regardless of what it was standing next to, and
   interiors went to mud. Real daylight has three terms: the sun, the
   sky dome, and the LIGHT THE GROUND THROWS BACK UP. We now ship the
   third one — a cheap, shadow-less "bounce" directional aimed UP and
   roughly opposite the sun, tinted by the ground the player is standing
   on and scaled by how high the sun is. It costs nothing measurable
   (MeshLambertMaterial in r128 is Gouraud — extra directional lights are
   evaluated per VERTEX, not per pixel) and it is what makes the shadow
   side of a building read as "in shade" instead of "unlit".

   THE THREE-WRITER PROBLEM (and how it is resolved):
   core/daynight.js (@2), modes/survival.js (@93) and city/mode.js (@94)
   once wrote CBZ.sun.intensity / CBZ.hemi.intensity / sun.position
   directly, each clobbering the last, each with its own hard-coded literals.
   They now route through this shared owner:

     * CBZ.lightRig.daylight(dayness, duskness, sunColor) is now THE
       function that sets sun + hemi + bounce from the day clock. It is
       idempotent, it owns every literal, and it is what daynight.js
       calls. A mode that wants the same look with a different focus
       point calls it too — see CBZ.lightRig.cityFrame() below, which is
       the exact one-line replacement for city/mode.js's inline block.
     * core/gfx.js runs at order 94.5, AFTER every mode override, and calls
       cityFrame() again before applying the tone-map gain. The final city
       state therefore comes from the same owner as the earlier mode pass.

   SHADOWS: one 2048 PCFSoft ortho cascade, texel-snapped onto the
   player by daynight.js. The frustum HALF-SIZE is now owned here
   (CBZ.lightRig.setShadowFrustum) instead of being poked directly by
   each mode, so core/quality.js can hand it a per-tier value and every
   consumer of CBZ.shadowFrustumInfo() stays consistent.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const scene = CBZ.scene;
  CBZ.CONFIG = CBZ.CONFIG || {};

  // GFX_BOUNCE_LIGHT — the ground-bounce fill described above. Flip false
  // (or ?cfg_GFX_BOUNCE_LIGHT=0) to return to the exact two-light rig; the
  // light object still exists but is held at zero intensity so no shader
  // permutation churns when the flag or the quality tier moves.
  if (CBZ.CONFIG.GFX_BOUNCE_LIGHT == null) CBZ.CONFIG.GFX_BOUNCE_LIGHT = true;
  // GFX_SKY_AMBIENT — drive hemisphere sky/ground COLOURS from the day cycle
  // (instead of the fixed 0xeaf4ff / 0x6f7a55 pair). Off = old constant tint.
  if (CBZ.CONFIG.GFX_SKY_AMBIENT == null) CBZ.CONFIG.GFX_SKY_AMBIENT = true;
  // CITY_STREET_REALISM_V1 — one reversible vertical slice: cars sit on the
  // visible street surface, city night preserves real darkness, and the fixed
  // lamp pool supplies the localized light that replaces that ambient fill.
  // The query-string parser runs before this file, so ?cfg_...=0 retains the
  // former path for same-checkout A/B evidence.
  if (CBZ.CONFIG.CITY_STREET_REALISM_V1 == null) CBZ.CONFIG.CITY_STREET_REALISM_V1 = true;

  /* ---------------- the rig ------------------------------------------- */

  // Sky/ground ambient. The colours below are the DAY keyframe; daynight.js
  // drives them across the cycle when GFX_SKY_AMBIENT is on.
  const hemi = new THREE.HemisphereLight(0xeaf4ff, 0x6f7a55, 0.85);
  scene.add(hemi);

  // key light — the sun. casts the shadows that sell the blocky look.
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.05);
  sun.position.set(48, 90, -10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); // retuned live by core/quality.js
  const SC0 = 70;
  sun.shadow.camera.left = -SC0; sun.shadow.camera.right = SC0;
  sun.shadow.camera.top = SC0;  sun.shadow.camera.bottom = -SC0;
  sun.shadow.camera.near = 1;  sun.shadow.camera.far = 260;
  // A tighter frustum (core/quality.js now shrinks it per tier) buys real
  // shadow texels, and a tight frustum lets us trade depth bias for NORMAL
  // bias: offsetting the shadow lookup along the surface normal instead of
  // along depth kills acne without the peter-panning gap that a big depth
  // bias opens under every object's feet. That gap is exactly what made
  // contact shadows read as "floating decal" before.
  sun.shadow.bias = -0.00015;
  if ("normalBias" in sun.shadow) sun.shadow.normalBias = 0.022;
  scene.add(sun);

  const sunTarget = new THREE.Object3D();
  sunTarget.position.set(0, 0, 18);
  scene.add(sunTarget);
  sun.target = sunTarget;

  // GROUND BOUNCE. Aimed from below/behind relative to the sun so it fills
  // exactly the faces the sun cannot reach. Never casts (a shadow-casting
  // fill would double the single most expensive pass in the scene).
  const bounce = new THREE.DirectionalLight(0x8a7f68, 0.0);
  bounce.position.set(-30, -34, 22);
  bounce.castShadow = false;
  const bounceTarget = new THREE.Object3D();
  bounceTarget.position.set(0, 6, 0);
  scene.add(bounceTarget);
  bounce.target = bounceTarget;
  scene.add(bounce);

  CBZ.hemi = hemi;
  CBZ.sun = sun;
  CBZ.sunTarget = sunTarget;
  CBZ.bounce = bounce;
  CBZ.bounceTarget = bounceTarget;

  /* ---------------- authored day keyframes ----------------------------
     Every magic number the old three writers each carried their own copy
     of now lives here, once. `si`/`hi`/`bi` are LOGICAL intensities —
     core/gfx.js scales them for the installed tone map in finalize(). */
  const KEY = {
    day:   { sun: 0xfff4e0, si: 1.18, hi: 0.72, bi: 0.34, sky: 0xdcecff, gnd: 0x8b8a72 },
    dusk:  { sun: 0xff8a3a, si: 0.78, hi: 0.54, bi: 0.30, sky: 0xffcaa0, gnd: 0x6d5a4c },
    night: { sun: 0x6f86c0, si: 0.20, hi: 0.34, bi: 0.10, sky: 0x2c3c62, gnd: 0x161c2c },
  };
  CBZ.lightKeys = KEY;

  const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _c3 = new THREE.Color();
  const _sunDir = new THREE.Vector3();

  // Tier knobs, published by core/quality.js through CBZ.gfxTier. Defaults are
  // the "everything on" values so the rig is correct before quality.js parses.
  function tier() { return CBZ.gfxTier || { bounce: 1, shadowHalf: 0, lightGain: 1 }; }

  /* setShadowFrustum(half, far) — the ONLY sanctioned way to resize the ortho
     shadow box. Idempotent (a no-op when nothing changed), updates the
     projection matrix, and forces a shadow refresh so the old projection can
     never linger for a cadence interval after a mode switch. */
  let _half = SC0, _far = 260;
  const MP_DESKTOP_SHADOW_HALF = 76;
  function mpShadowCap() {
    return (CBZ.net && CBZ.net.active && !CBZ.isMobileDevice && CBZ.game && CBZ.game.mode === "city") ? MP_DESKTOP_SHADOW_HALF : 0;
  }
  function setShadowFrustum(half, far) {
    half = Math.max(12, +half || _half);
    const cap = mpShadowCap();
    if (cap && half > cap) {
      half = cap;
      far = half * 2.6 + 40;
    }
    far = Math.max(half * 2 + 20, +far || _far);
    const near = Math.max(10, 170 - half * 1.4);
    const cam = sun.shadow.camera;
    if (cam.right === half && cam.left === -half && cam.top === half && cam.bottom === -half && cam.far === far && cam.near === near) {
      _half = half; _far = far;
      return false;
    }
    _half = half; _far = far;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
    cam.near = near;
    cam.far = far;
    if (cam.updateProjectionMatrix) cam.updateProjectionMatrix();
    if (CBZ.requestShadowUpdate) CBZ.requestShadowUpdate(true);
    else if (CBZ.renderer) CBZ.renderer.shadowMap.needsUpdate = true;
    return true;
  }

  /* stabilizeShadow() — THE LAST WORD ON THE SUN'S SHADOW, every mode, every
     frame (core/gfx.js's @94.5 finalizer calls it after every writer).

     WHY (owner, iPad: "flickers when you move your look, fine when still"):
       · NO TEXEL SNAP IN THE CITY. cityFrame aimed the box at the raw player
         position, so every shadow refresh (10-18 Hz) slid the whole texel grid
         by a fraction of a texel and every shadow edge and every acne stripe
         re-quantised: the classic shimmer. daynight.js did snap, but in WORLD
         x/z, which is only the light's grid when the sun is straight overhead.
         The grid lives on the shadow camera's own right/up axes, so the snap
         has to be taken there.
       · NORMAL BIAS SIZED FOR THE WRONG MAP. 0.022 m was tuned for the
         prison's 140 m box on a 2048 map (0.07 m texels). The iPad runs the
         city on a 1024 map over a 340 m box: 0.33 m texels, fifteen times the
         bias. Every wall at a glancing angle to the sun self-shadowed in
         texel-sized stripes, a world-fixed high-frequency pattern that
         aliases differently every frame the view turns (and crawls as the
         sun moves). survival.js had found this for the island (0.2 for a
         0.26 m texel) and patched only its own mode; this is that rule for
         every box: the offset follows the texel.
     Snapping moves the target and the sun by the same light-space delta, so
     the light direction, and with it every shadow's shape, is untouched. */
  const _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _sz = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  // One texel of normal offset: the PCF-soft kernel reads +-1 texel round the
  // lookup, so a surface tilted theta from the light sees its own depth vary
  // by ~texel * sin(theta) inside the kernel; a texel of offset covers it to
  // grazing angles. (0.022 at a 0.33 m texel covered nothing past ~25 deg.)
  // Normal offset per shadow texel: 0.75 on crisp 2048/4096 maps for tight
  // contact shadows without peter-panning; 1.0 on coarser 1024 maps so grazing
  // walls stay free of self-shadow acne.
  const NB_MIN = 0.022, NB_MAX = 0.4;
  function stabilizeShadow() {
    const sh = sun.shadow, cam = sh && sh.camera;
    if (!cam) return 0;
    const map = sh.mapSize.x || 2048;
    const texel = (cam.right - cam.left) / map;
    if (!(texel > 0)) return 0;
    if ("normalBias" in sh) {
      const nbPerTexel = map >= 2048 ? 0.75 : 1.0;
      const nb = Math.max(NB_MIN, Math.min(NB_MAX, texel * nbPerTexel));
      if (Math.abs(sh.normalBias - nb) > 1e-4) sh.normalBias = nb;
    }
    // the shadow camera's basis, exactly as r128 builds it (lookAt with +y up)
    _sz.copy(sun.position).sub(sunTarget.position);
    if (_sz.lengthSq() < 1e-8) return texel;
    _sz.normalize();
    _sx.crossVectors(cam.up || _up, _sz);
    if (_sx.lengthSq() < 1e-8) _sx.set(1, 0, 0); else _sx.normalize();
    _sy.crossVectors(_sz, _sx);
    const T = sunTarget.position;
    const u = T.x * _sx.x + T.y * _sx.y + T.z * _sx.z;
    const v = T.x * _sy.x + T.y * _sy.y + T.z * _sy.z;
    const du = Math.round(u / texel) * texel - u, dv = Math.round(v / texel) * texel - v;
    const dx = _sx.x * du + _sy.x * dv, dy = _sx.y * du + _sy.y * dv, dz = _sx.z * du + _sy.z * dv;
    T.x += dx; T.y += dy; T.z += dz;
    sun.position.x += dx; sun.position.y += dy; sun.position.z += dz;
    return texel;
  }

  /* ---------------- THE DAY, KEYED ON WHERE THE SUN ACTUALLY IS --------
     daylight() used to blend three keyframes on `dayness` = max(0, sin(sun)),
     which is GEOMETRY, not light, and it had three real faults:
       · the key never left the sun. At night the "sun" kept 0.20 of intensity
         from UNDER the ground (daynight.js put it at sin(ang) * 95 < 0), so in
         the prison it lit only the undersides of things and no moon ever lit
         the yard;
       · there was no twilight. The instant the sun touched the horizon the
         whole rig was on its midnight keyframe: no afterglow, no blue hour;
       · colour temperature was one dusk orange smeared across |sin| < 0.33.
     Now every term is read off the sun's SIGNED height `up` (CBZ.sunHeight):
       · the SUN is the key while it is up. Its light dies over the last two
         degrees (extinction through the long air path) and its colour runs a
         temperature curve: ~1900 K red-orange on the horizon, ~3300 K gold at
         10 degrees, ~5500 K white by 35 degrees;
       · then a TWILIGHT with no key at all: shadowless sky light only, the
         ambient going mauve, then deep blue (the blue hour, sun 4..8 degrees
         down), then night;
       · then the MOON takes the key, from the opposite point of the sky
         (exactly where core/sky.js draws its disc), its strength set by the
         PHASE: an 8-day lunation off CBZ.dayTime, so some nights are moonlit
         and some are genuinely black, which is what a torch is for.
     KEY above stays as the published noon/night reference (nukefx reads it). */
  const SKYKEYS = [
    //  up      hemi   sky       ground
    [-0.40,   0.34, 0x2c3c62, 0x161c2c],   // night (the old KEY.night)
    [-0.17,   0.35, 0x2e4172, 0x171d2d],   // nautical twilight: the dome still faintly blue
    [-0.08,   0.40, 0x4862a4, 0x1c2337],   // THE BLUE HOUR
    [ 0.00,   0.47, 0xc49aa4, 0x4b4044],   // sunset: mauve-peach dome, the burn at the horizon
    [ 0.10,   0.52, 0xffc9a0, 0x6d5a4c],   // golden hour (the old KEY.dusk sky)
    [ 0.30,   0.60, 0xe8eeff, 0x86836c],
    [ 0.60,   0.68, 0xdcecff, 0x8b8a72],
    [ 1.00,   0.72, 0xdcecff, 0x8b8a72],   // noon (the old KEY.day, unchanged)
  ];
  const SUNKEYS = [
    //  up      key    colour (blackbody through the air path)
    [-0.035,  0.00, 0xff4a14],
    [ 0.00,   0.14, 0xff5e1f],   // ~1900 K, the disc on the horizon
    [ 0.06,   0.36, 0xff8a3a],   // ~2500 K (the old dusk key colour)
    [ 0.17,   0.58, 0xffbd78],   // ~3300 K golden hour
    [ 0.35,   0.82, 0xffe4bf],   // ~4600 K
    [ 0.60,   1.04, 0xfff4e0],   // ~5500 K
    [ 1.00,   1.18, 0xfff4e0],   // noon (the old KEY.day, unchanged)
  ];
  const MOON = { color: 0x7d93c8, key: 0.20, from: 0.04, full: 0.30 };
  const LUNATION = 8;           // in-game days, new moon -> new moon
  const TWILIGHT_KEY = -0.035;  // below this the sun no longer lights anything

  function smooth(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }
  // piecewise-linear lookup in one of the tables above (value + optional colour)
  function keyAt(table, up, col, outC) {
    const n = table.length;
    if (!(up > table[0][0])) { if (outC) outC.setHex(table[0][col]); return table[0][1]; }
    if (up >= table[n - 1][0]) { if (outC) outC.setHex(table[n - 1][col]); return table[n - 1][1]; }
    for (let i = 1; i < n; i++) {
      const b = table[i];
      if (up > b[0]) continue;
      const a = table[i - 1], k = (up - a[0]) / (b[0] - a[0]);
      if (outC) { outC.setHex(a[col]); _c2.setHex(b[col]); outC.lerp(_c2, k); }
      return a[1] + (b[1] - a[1]) * k;
    }
    return table[n - 1][1];
  }
  /* The moon's lit fraction, 0 (new) .. 1 (full). Offset so the first night of
     a fresh session is a bright moon, and the black nights come a few days in,
     once you have had the chance to find a torch. */
  function moonIllum() {
    const d = CBZ.dayTime ? +CBZ.dayTime() : 0;
    if (!Number.isFinite(d)) return 0.8;
    return 0.5 - 0.5 * Math.cos(((d + 2) / LUNATION) * Math.PI * 2);
  }
  function signedUp(dayness) {
    const u = Number(CBZ.sunHeight);
    if (Number.isFinite(u)) return u;
    return dayness > 0 ? dayness : -0.5;
  }
  // THE KEY IS THE MOON once the sun has stopped lighting anything
  function keyIsMoon(up) {
    if (up == null) up = signedUp(CBZ.dayness != null ? CBZ.dayness : 1);
    return up < TWILIGHT_KEY;
  }
  /* keyDir(angle, minUp, out) -> out = (cos, sin) of whichever body is the key
     (the sun, or the moon at the opposite point once twilight is over), its
     sin floored at `minUp` so the single ortho shadow map never renders a
     shadow a hundred metres long. Not normalised: each caller scales x/y into
     its own proportions. The disc core/sky.js draws stays at its true place;
     the floor only matters near the horizon, where the key is fading anyway. */
  function keyDir(ang, minUp, out) {
    const a = keyIsMoon(Math.sin(ang)) ? ang + Math.PI : ang;
    return out.set(Math.cos(a), Math.max(minUp, Math.sin(a)), 0);
  }

  /* daylight(dayness, duskness, sunColorOut)
     Writes sun colour/intensity, hemisphere intensity + sky/ground colours,
     and the bounce fill's colour/intensity for the current sun height.
     Returns the key's colour so the caller can publish it (core/sky.js reads
     CBZ.sunTint, not sun.color, because a mode override may have clobbered
     the light). `duskness` stays in the signature for old callers; the
     elevation tables above already carry the dusk. */
  let _illum = 1;
  function daylight(dayness, duskness, out) {
    const up = signedUp(dayness < 0 ? 0 : dayness > 1 ? 1 : dayness);
    _illum = moonIllum();
    CBZ.moonIllum = _illum;
    const sc = out || _c3;
    let si;
    if (!keyIsMoon(up)) {
      si = keyAt(SUNKEYS, up, 2, sc);
    } else {
      const mk = smooth(MOON.from, MOON.full, -up);
      sc.setHex(MOON.color);
      si = MOON.key * mk * (0.18 + 0.82 * _illum);
    }
    sun.color.copy(sc);
    sun.intensity = si;

    // THE SKY. A moonless sky is darker than a moonlit one, and so is the
    // light it throws: the night end of the table is scaled by the phase.
    let hi = keyAt(SKYKEYS, up, 2, CBZ.CONFIG.GFX_SKY_AMBIENT ? _c1 : null);
    const nightW = smooth(-0.10, -0.30, up);
    hi *= 1 - nightW * 0.38 * (1 - _illum);
    hemi.intensity = hi;
    if (CBZ.CONFIG.GFX_SKY_AMBIENT) {
      hemi.color.copy(_c1);
      keyAt(SKYKEYS, up, 3, hemi.groundColor);
    }

    // bounce: the ground throwing the key back up. Tinted by the hemisphere's
    // ground colour (which IS the local ground) warmed toward the key colour,
    // because bounced light carries the colour of what it bounced off.
    const bi = 0.34 * (si / 1.18);
    bounce.color.copy(hemi.groundColor).lerp(sc, 0.45);
    bounce.intensity = CBZ.CONFIG.GFX_BOUNCE_LIGHT ? bi * (tier().bounce != null ? tier().bounce : 1) : 0;
    // the city's night goes in HERE, at the first write of the frame, so the
    // sea, the rain and the smoke (which read these lights long before
    // cityFrame runs) are lit by the same night the street is
    if (CBZ.game && CBZ.game.mode === "city" && CBZ.CONFIG.CITY_STREET_REALISM_V1 !== false) { cityNight(); cityDay(); }
    else { place.night = place.day = 0; if (CBZ.setSkyTwice) CBZ.setSkyTwice(0); }
    return sc;
  }

  /* aimBounce() — park the bounce light under/behind the sun, pointing back
     up at the geometry. Called from finalize() with the FINAL sun position so
     it tracks whichever writer won this frame. */
  function aimBounce(focusX, focusY, focusZ) {
    if (!CBZ.CONFIG.GFX_BOUNCE_LIGHT) return;
    _sunDir.copy(sun.position).sub(sunTarget.position);
    const len = _sunDir.length() || 1;
    _sunDir.multiplyScalar(1 / len);
    // mirror the sun through the ground plane and swing it round: light
    // arriving from below and roughly opposite the key.
    bounceTarget.position.set(focusX, focusY, focusZ);
    bounce.position.set(
      focusX - _sunDir.x * 60,
      focusY - Math.abs(_sunDir.y) * 45 - 6,
      focusZ - _sunDir.z * 60
    );
  }

  /* aimSun(fx, fy, fz, ox, oy, oz) — put the key light at focus+offset and
     point it at the focus. Used by the mode overrides. */
  function aimSun(fx, fy, fz, ox, oy, oz) {
    sun.position.set(fx + ox, fy + oy, fz + oz);
    sunTarget.position.set(fx, fy, fz);
  }

  /* ---------------- THE CITY'S NIGHT IS A PLACE, NOT A LEVEL --------------
     Owner: "way smarter and better darkness which makes flashlights matter".

     WHAT WAS WRONG, measured through the real tone map (tools/night-check.mjs,
     the "before" column): one number dimmed the whole map by the sun's depth.
     So midnight grass under a full moon came out (7,16,22) and under no moon
     (5,12,21), downtown and the desert were lit exactly alike, the moon's key
     was cut by 78% at midnight, when it stands highest, and what you really
     saw at any distance was the haze, a mid blue (60,93,136) at every hour
     of the night. Nowhere was dark, so no lamp and no torch was worth having.

     NOW THE NIGHT IS ADDED UP FROM WHAT IS THERE:
       stars     the floor: a sky with no moon in it lights nothing you can
                 see. A field at new moon IS black.
       moon      the key (with its shadows) and a share of the sky, by its
                 PHASE and its height, and less by the cloud in front of it.
       town      the light a lit town throws about by itself (every lamp and
                 window, scattered): warm, only where the lamps are thick
                 (place.town, systems/nightsight.js counts them round the eye).
                 Cloud over a town gives some of it back.
       the eye   what you make out within a few steps, and only once you have
                 been in the dark a while (core/gfx.js, the adaptation).
     `place` is written once a frame by systems/nightsight.js and eased there;
     with nobody writing it the city is simply open country. */
  const place = {
    town: 0,          // 0..1 how thick the lamps are round the eye
    room: 0,          // 0..1 the eye is inside a lit building
    peek: null,       // out of doors: the lit building you can see into (the same record), or null
    roof: 0,          // 1 there is a roof over you, lit or not
    box: null,        // ...and the building: { cx, cz, c, s, hx, hz, y0, y1, soft }, metres and heading
    lit: 0,           // 0..1 how lit the spot you stand on is (lamps, beams)
    moon: 0,          // 0..1 moonlight reaching the ground now
    cloud: 0,         // 0..1 how much of the sky is closed
    night: 0,         // 0..1 how much of the night grade is in
    inside: 0,        // 0..1 by day: the eye is under a roof (systems/nightsight.js, eased there)
    day: 0,           // 0..1 how much of the open day's balance is in (cityDay)
  };
  // irradiance, in the rig's own units (colour x intensity)
  const NIGHT = {
    star: 0.012, moonSky: 0.040, town: 0.105, townCloud: 0.045, moonKey: 0.34,
    cool: [0.56, 0.74, 1.10], warm: [1.10, 0.98, 0.84],
    gndCool: 0.42, gndWarm: 0.62,        // what comes back up off the ground, as a share
  };
  /* A SMALL SCREEN HELD IN A LIT ROOM shows nothing below about ten of 255: on a phone the column
     that came down the road was a white dot in a black picture (r40). There the starlight is a hair
     stronger, in the picture only: the ground a third, the air twice that, so that roofs, trucks and
     men stand against the sky. Who sees whom (systems/nightsight.js) does not change. */
  const small = function () { return CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice; };
  const _nSky = new THREE.Color(), _nGnd = new THREE.Color();
  // how much of the night grade applies at a sun height: none while the sky is
  // still lit, all of it once nautical twilight is over
  function nightWeight(up) { return smooth(-0.05, -0.27, up); }
  // the moon's light on the ground: phase (a half moon gives far less than
  // half), height, cloud
  function moonLight(up, cloud) {
    return Math.pow(_illum, 1.6) * smooth(MOON.from, MOON.full, -up) * (1 - 0.9 * cloud);
  }
  /* ---------------- THE CITY'S DAY: SUN AND SHADE --------------------------
     Owner: every picture of ours looks flat. In numbers, at three in the
     afternoon (sun 1.07 at a cosine of 0.65, sky 0.69): a painted wall or a
     road got 1.2 in the sun and 0.56 in the shade, two to one. And whatever
     is a Standard surface (all paving, concrete and paint on High and Best)
     had the sky TWICE: once as this hemisphere and once more as the diffuse
     half of the baked sky (core/gfx.js envFollowsSky, about 1.4 at full
     strength), so its shade had 70% of its sunlight, and white came out of the
     film curve as 217 beside 239. A shadow that takes a tenth off is no shadow.
     On a clear afternoon the shade of a street has a quarter to a third of
     what the sun gives. So with the sun up and no roof over the eye:
       sun     x SUN_K          sky   x SKY_K
       the baked sky's diffuse half goes (its reflections stay): `skyTwice`
     which leaves lit ground where it was and takes the shade down to a third.
     CLOUD does what it does: it takes the sun away and gives a part of it back
     from everywhere. Until now an overcast sky changed nothing on the ground.
     Twilight and night have none of it (the ramp ends at six degrees), nor
     has a room: under a roof by day the numbers are the old ones, eased as an
     eye does it. No other mode is touched. */
  const DAY = { from: 0.10, full: 0.42, sun: 1.5, sky: 0.70, twice: 0.88, cloudSun: 0.90, cloudSky: 0.62, grey: [0.80, 0.82, 0.86] };
  function cityDay() {
    const up = signedUp(CBZ.dayness != null ? CBZ.dayness : 1), open = 1 - place.inside;
    const D = place.day = smooth(DAY.from, DAY.full, up) * open;
    const oc = place.cloud, light = smooth(-0.02, 0.2, up) * open;      // (cloud counts for as long as there is a sun to take away)
    const k0 = sun.intensity;
    let ks = 1 + (DAY.sun - 1) * D, kh = 1 - (1 - DAY.sky) * D;
    if (oc > 0 && light > 0) {
      const c = oc * light; ks *= 1 - DAY.cloudSun * c; kh += DAY.cloudSky * c;
      _nSky.setRGB(DAY.grey[0], DAY.grey[1], DAY.grey[2]).multiplyScalar(Math.max(hemi.color.r, hemi.color.g, hemi.color.b) / DAY.grey[2]);
      hemi.color.lerp(_nSky, 0.55 * c);
    }
    if (ks !== 1) sun.intensity = k0 * ks;
    if (kh !== 1) hemi.intensity *= kh;
    // the ground gives back what falls on it, of the sun and of a cloud's light
    if (ks !== 1) bounce.intensity *= Math.max(ks, 0.45);
    // Cool air between city blocks follows the open daylight, fading
    // back to the weather's own fog under cloud, at sunset and indoors.
    if (CBZ.setSkyTwice) CBZ.setSkyTwice(D * DAY.twice, D * (1 - oc));
  }
  /* what a shadow on open ground takes away on the SCREEN, 0..1: the sun's part of
     the light there, through the film curve (0.68 fits it within a few points from
     3% to 80% grey). The soft shapes under people and cars are as dark as this. */
  const WY = function (c) { return c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; };
  function sunShare(rise) {                       // rise: the sine of how high the key stands
    if (!(sun.intensity > 0)) return 0;
    const s = sun.intensity * rise * WY(sun.color), h = Math.max(1e-4, hemi.intensity * WY(hemi.color));
    const a = 1 - Math.pow(1 + s / h, -0.68);
    return keyIsMoon() ? Math.min(0.28, a) : a;       // (by night the lamps have more to say than the moon)
  }
  function cityNight() {
    const up = signedUp(CBZ.dayness != null ? CBZ.dayness : 1);
    const N = place.night = nightWeight(up);
    const W = CBZ.weather;
    const cloud = place.cloud = W && W.overcast > 0 ? Math.min(1, W.overcast) : 0;
    const moon = place.moon = moonLight(up, cloud);
    if (N <= 0) return;
    const T = place.town, c = NIGHT.cool, w = NIGHT.warm;
    const cool = (NIGHT.star * (small() ? 1.35 : 1) + NIGHT.moonSky * moon) * (1 - 0.35 * cloud * (1 - moon));
    const warm = NIGHT.town * T + NIGHT.townCloud * T * cloud;
    _nSky.setRGB(cool * c[0] + warm * w[0], cool * c[1] + warm * w[1], cool * c[2] + warm * w[2]);
    _nGnd.setRGB(cool * c[0] * NIGHT.gndCool + warm * w[0] * NIGHT.gndWarm,
      cool * c[1] * NIGHT.gndCool + warm * w[1] * NIGHT.gndWarm,
      cool * c[2] * NIGHT.gndCool + warm * w[2] * NIGHT.gndWarm);
    // blend IRRADIANCE, not colour and level apart (a bright blue at a low
    // level and a dim grey do not meet in the middle), then split it again so
    // the level still means "how bright" to everybody who reads it (the rain,
    // the dust, the sea): the colour's strongest channel goes to 0.40 at night,
    // what the night table's own sky has
    const h0 = hemi.intensity, C = hemi.color, G = hemi.groundColor;
    const c0 = Math.max(1e-3, C.r, C.g, C.b), ref = c0 * (1 - N) + 0.40 * N;
    C.multiplyScalar(h0 * (1 - N)).add(_nSky.multiplyScalar(N));
    G.multiplyScalar(h0 * (1 - N)).add(_nGnd.multiplyScalar(N));
    const lvl = Math.max(1e-4, C.r, C.g, C.b) / ref;
    C.multiplyScalar(1 / lvl); G.multiplyScalar(1 / lvl);
    hemi.intensity = lvl;
    // the key: the moon at its own strength (the twilight has no key at all)
    if (keyIsMoon(up)) {
      sun.intensity = NIGHT.moonKey * moon;
      bounce.intensity = 0.34 * (sun.intensity / 1.18) * (tier().bounce != null ? tier().bounce : 1) * (CBZ.CONFIG.GFX_BOUNCE_LIGHT ? 1 : 0);
    }
  }

  /* cityHaze(out): THE AIR AT NIGHT, in place of daynight.js's midnight haze
     (0x16243f, which is linear light: it came out of the tone map as a mid
     blue, brighter than anything it hung in front of). `out` is the hour's
     fog colour; the night's share of it becomes what is really in the air:
     starlight, the moon's own glow by its phase, a town's light on its haze.
     It stays a little over the land's own level, so a ridge, a roof line and
     a man on a road stand as shapes against the sky. core/sky.js takes the
     dome down by citySky() to match (its horizon IS this colour). */
  const HAZE = { star: 0.0135, moon: 0.024, town: 0.026, townCloud: 0.022, cool: [0.62, 0.84, 1.28], warm: [1.16, 0.98, 0.86] };
  function cityHaze(out) {
    const N = CBZ.CONFIG.CITY_STREET_REALISM_V1 !== false ? nightWeight(signedUp(1)) : 0;
    if (N <= 0) return out;
    const T = place.town, c = HAZE.cool, w = HAZE.warm;
    const a = HAZE.star * (small() ? 1.7 : 1) + HAZE.moon * place.moon, b = T * (HAZE.town + HAZE.townCloud * place.cloud);
    _nSky.setRGB(a * c[0] + b * w[0], a * c[1] + b * w[1], a * c[2] + b * w[2]);
    return out.lerp(_nSky, N);
  }
  // what is left of the authored night dome (1 = all of it): a moonless sky is
  // close to black, a full moon lights the whole air
  function citySky() {
    const N = CBZ.CONFIG.CITY_STREET_REALISM_V1 !== false ? nightWeight(signedUp(1)) : 0;
    return 1 - N * (1 - (0.20 + 0.42 * place.moon + 0.10 * place.town));
  }

  // cityKey(out): towards the city's key light, length 1 (whoever draws a shadow of his own asks here:
  // before cityFrame has run, core/daynight.js's sun stands elsewhere)
  function cityKey(out) {
    keyDir(Number.isFinite(CBZ.sunAngle) ? CBZ.sunAngle : 1.1, 0.27, out);
    out.z = -0.42; return out.normalize();
  }

  /* cityFrame(focus) — the ENTIRE per-frame city light override in one call:
     re-aim the sun onto the player, ride the shared day keyframes (the city's
     night is in them), and use the tier-owned shadow frustum.               */
  function cityFrame(focus) {
    if (!focus) return;
    const k = CBZ.dayness != null ? CBZ.dayness : 1;
    const d = CBZ.duskness || 0;
    daylight(k, d, CBZ.sunTint || (CBZ.sunTint = new THREE.Color()));
    // GOLDEN HOUR used to be a city-only patch here; daylight() now runs the
    // real colour-temperature curve for every mode, so it is not repeated.
    // THE SUN MOVES. This used to be a constant offset (70, 146, -50): the
    // city's key light hung at the same ~60 degree noon angle all day and all
    // night, so golden hour had short noon shadows and midnight was lit from
    // high overhead. Ride the real clock instead (CBZ.sunAngle, daynight.js):
    // east to west with a southern bias, low and raking at the ends of the
    // day, and after sunset the moon (the opposite point) takes the key.
    // Elevation is floored at ~15 degrees so a building's shadow stays inside
    // the tier's shadow box instead of streaking off to the horizon.
    cityKey(_sunDir);                            // sun by day, the moon once twilight is over
    aimSun(focus.x, 4, focus.z, _sunDir.x * 170, _sunDir.y * 170, _sunDir.z * 170);
    setShadowFrustum(tier().shadowHalf || 190, (tier().shadowHalf || 190) * 2.6 + 40);
    aimBounce(focus.x, 6, focus.z);
  }

  CBZ.lightRig = {
    sun: sun, hemi: hemi, bounce: bounce, target: sunTarget,
    keys: KEY,
    daylight: daylight,
    keyIsMoon: keyIsMoon,
    keyDir: keyDir,
    moonIllum: function () { return _illum; },
    cityHaze: cityHaze,
    citySky: citySky,
    place: place,                 // the city's night, by where the eye is (systems/nightsight.js writes town/room/lit)
    nightWeight: nightWeight,
    moonLight: moonLight,
    sunShare: sunShare,
    cityKey: cityKey,
    aimSun: aimSun,
    aimBounce: aimBounce,
    cityFrame: cityFrame,
    setShadowFrustum: setShadowFrustum,
    shadowHalf: function () { return _half; },
    stabilizeShadow: stabilizeShadow,
  };
})();
