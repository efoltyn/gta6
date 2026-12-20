/* ============================================================
   core/renderer.js — WebGL renderer, mounted into #game.

   THIS FILE ALSO OWNS THE ONE PLACE GLOBAL SHADER SURGERY HAPPENS.
   There is no EffectComposer in this project and there is not going to
   be one (CDN is blocked, nothing is vendored, and a render-target chain
   is exactly the draw-call regression this engine's budget forbids). So
   the two "post-processing" effects the world needs most are folded into
   the shader chunks every material already compiles, at zero extra draw
   calls and zero extra render targets:

     1. FILMIC TONE MAP + COLOUR GRADE (CBZ.CONFIG.RENDER_TONEMAP_V1)
        The renderer shipped at THREE.NoToneMapping — every bright surface
        (sun disc, neon, headlights, sunlit white plaster) hard-clipped to
        flat white instead of rolling off. We install ACES via r128's
        CustomToneMapping hook, which lets us append a real lift/gamma/gain
        + saturation grade INSIDE the same function: contrast around linear
        mid-grey, saturation restored (ACES desaturates), cool shadows and
        warm highlights. One extra ~12-ALU block per fragment, no passes.

     2. HEIGHT FOG / AERIAL PERSPECTIVE (CBZ.CONFIG.RENDER_HEIGHT_FOG_V1)
        THREE.Fog is a uniform slab: the top of a tower is as hazy as the
        gutter it stands in, and from an aircraft the whole world drowns in
        an even wash (which is why city/mode.js has to yank fog.far out to
        4200 the moment you leave the ground). We patch the fog chunks so
        density falls off with the MEAN world height of the camera and the
        fragment — peaks and rooftops emerge from the haze, the ground stays
        atmospheric, and altitude naturally clears the air.

     3. FOG IS NOW GRADED WITH EVERYTHING ELSE. In stock r128 the fog mix
        happens AFTER <tonemapping_fragment> and <encodings_fragment>, so
        the fog colour was the ONE thing on screen bypassing the output
        transform. With a tone map installed that would have visibly broken
        the load-bearing sky/fog seam law (core/sky.js forces the dome's
        horizon texel to equal scene.fog.color; the dome texel goes through
        tonemap+encode, so the fog it must match has to as well). The
        patched fog chunk runs fogColor through the identical
        toneMapping()/linearToOutputTexel() pair before mixing — the seam is
        now mathematically exact instead of approximately right.

   All three ride three's own WebGL hooks (outputColorSpace, CustomToneMapping,
   the fog ShaderChunks; three r187, NOT an OutputPass) and each is a one-line
   revert. The WebGPU renderer (?gpu=webgpu) has none of these hooks: they
   become nodes in the TSL phase (docs/plan/three-r187.md).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  CBZ.CONFIG = CBZ.CONFIG || {};

  // ---- feature flags ------------------------------------------------------
  // RENDER_TONEMAP_V1 (owner: "make the world like 100x realer feeling").
  // On → ACES filmic tone mapping + the in-shader film grade below. Flip false
  // (or ?cfg_RENDER_TONEMAP_V1=0) to return to the exact prior NoToneMapping
  // look. Light intensities in core/lights.js + core/daynight.js are tuned
  // against this being ON; core/gfx.js re-scales them when it is OFF.
  if (CBZ.CONFIG.RENDER_TONEMAP_V1 == null) CBZ.CONFIG.RENDER_TONEMAP_V1 = true;
  // RENDER_GRADE_V1 — the lift/gamma/gain + saturation half of the tone map.
  // false → plain ACES with no grade (still tone mapped).
  if (CBZ.CONFIG.RENDER_GRADE_V1 == null) CBZ.CONFIG.RENDER_GRADE_V1 = true;
  // RENDER_HEIGHT_FOG_V1 — aerial perspective (fog thins with altitude).
  if (CBZ.CONFIG.RENDER_HEIGHT_FOG_V1 == null) CBZ.CONFIG.RENDER_HEIGHT_FOG_V1 = true;
  // RENDER_FOG_GRADE_V1 — run fogColor through the output transform so the
  // sky-dome horizon seam stays exact under tone mapping. Only meaningful
  // while RENDER_TONEMAP_V1 is on.
  if (CBZ.CONFIG.RENDER_FOG_GRADE_V1 == null) CBZ.CONFIG.RENDER_FOG_GRADE_V1 = true;
  // Base exposure. ACES in three.js pre-divides by 0.6, so 1.0 already reads
  // close to the untonemapped midtones; >1 is the "punchier, not dimmer" knob.
  // core/gfx.js multiplies this by a live day/night term every frame.
  if (CBZ.CONFIG.RENDER_EXPOSURE == null) CBZ.CONFIG.RENDER_EXPOSURE = 1.16;
  // Aerial perspective shape: haze scale height (m) and the floor it decays to.
  if (CBZ.CONFIG.RENDER_FOG_HEIGHT == null) CBZ.CONFIG.RENDER_FOG_HEIGHT = 110;
  if (CBZ.CONFIG.RENDER_FOG_FLOOR == null) CBZ.CONFIG.RENDER_FOG_FLOOR = 0.30;
  // AERIAL_FOG_MELT — THE HORIZON MUST MELT, NOT END. Owner, from the B-2 at
  // 1750 m: "the horizon looks awful on the water, there must be fake horizon,
  // i hate fake shit." There is no fake horizon in the scene; what he is
  // seeing is the opposite failure — the REAL world stopping dead because
  // nothing ever finishes fogging it. Derivation and measurements in
  // installFog() below. `?cfg_AERIAL_FOG_MELT=0` reverts.
  if (CBZ.CONFIG.AERIAL_FOG_MELT == null) CBZ.CONFIG.AERIAL_FOG_MELT = true;

  function glslF(v, d) { return (+v).toFixed(d == null ? 4 : d); }

  /* ---------------- 1. tone mapping + film grade -----------------------
     three (r128 and still r187) ships an empty `vec3 CustomToneMapping( vec3 color ) { return color; }`
     stub at the end of the tonemapping_pars_fragment chunk precisely so an
     application can define its own curve. We replace the stub, then select
     THREE.CustomToneMapping. If the stub ever moves (a THREE upgrade), the
     replace is detected as a no-op and we fall back to stock ACES rather
     than shipping a broken shader. */
  let toneMode = null;
  (function installToneMap() {
    if (!CBZ.CONFIG.RENDER_TONEMAP_V1) return;
    if (!THREE.ACESFilmicToneMapping) return;
    toneMode = THREE.ACESFilmicToneMapping;
    if (!CBZ.CONFIG.RENDER_GRADE_V1 || !THREE.CustomToneMapping || !THREE.ShaderChunk) return;

    const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
    if (typeof chunk !== "string") return;
    const STUB = /vec3\s+CustomToneMapping\s*\(\s*vec3\s+color\s*\)\s*\{[^}]*\}/;
    if (!STUB.test(chunk)) return;   // unknown THREE build — keep stock ACES

    // GRADE CONSTANTS. Deliberately gentle: this multiplies EVERY pixel in
    // the game, so it is a look, not an effect.
    //   CONTRAST  power curve pivoted on linear mid-grey (0.18)
    //   SAT       ACES desaturates; put it back and a touch more
    //   GAIN/LIFT cool shadows, warm highlights — the standard film split
    const PIVOT = 0.18, CONTRAST = 1.075, SAT = 1.14;
    const GAIN = [1.025, 1.005, 0.982];
    const LIFT = [0.0015, 0.0032, 0.0072];

    // cbzLiftCut: how much of LIFT is taken away (0 = all of it stays, the
    // default every program reads). LIFT is a floor under black — black
    // reads as (5, 11, 20) — which is a look until there is nothing on screen
    // but black: the prison's blackout pushes it to 1 (CBZ.setBlackLevel).
    const custom = [
      "uniform float cbzLiftCut;",
      "vec3 CustomToneMapping( vec3 color ) {",
      // --- ACES, verbatim from three's own implementation (r128) ---
      "  const mat3 CBZ_ACESIn = mat3(",
      "    0.59719, 0.07600, 0.02840,",
      "    0.35458, 0.90834, 0.13383,",
      "    0.04823, 0.01566, 0.83777 );",
      "  const mat3 CBZ_ACESOut = mat3(",
      "     1.60475, -0.10208, -0.00327,",
      "    -0.53108,  1.10813, -0.07276,",
      "    -0.07367, -0.00605,  1.07602 );",
      "  color *= toneMappingExposure / 0.6;",
      "  color = CBZ_ACESIn * color;",
      "  color = RRTAndODTFit( color );",
      "  color = CBZ_ACESOut * color;",
      "  color = saturate( color );",
      // --- the grade ---
      "  color = pow( max( color / " + glslF(PIVOT) + ", vec3( 1e-5 ) ), vec3( " + glslF(CONTRAST) + " ) ) * " + glslF(PIVOT) + ";",
      "  float cbzLum = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );",
      "  color = mix( vec3( cbzLum ), color, " + glslF(SAT) + " );",
      "  color = color * vec3( " + GAIN.map(function (v) { return glslF(v); }).join(", ") + " )",
      "        + vec3( " + LIFT.map(function (v) { return glslF(v); }).join(", ") + " ) * ( 1.0 - cbzLiftCut );",
      // 1-LSB interleaved gradient noise dithering (eliminates 8-bit sky/fog banding
      // without lifting pure black on blackout frames)
      "  float cbzIgn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );",
      "  color += ( cbzIgn - 0.5 ) * ( 1.0 / 255.0 ) * mix( 0.075, 1.0, saturate( cbzLum * 4.0 ) );",
      "  return saturate( color );",
      "}",
    ].join("\n");

    THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(STUB, custom);
    toneMode = THREE.CustomToneMapping;
  })();

  /* ---------------- 2 + 3. fog: aerial perspective + graded colour ------
     fog_vertex already runs in every fogged shader AFTER project_vertex has
     built `mvPosition` (which includes skinning AND instancing), so we can
     recover the fragment's world-space height from it without a second
     matrix: viewMatrix's upper 3x3 is orthonormal, so
       worldPos = cameraPosition + transpose(R) * viewPos
     and the y component of that is a single dot product. That keeps the patch
     correct for InstancedMesh (the distant-building skyline proxies, the rain,
     the crowd) where a naive `modelMatrix * position` would be wrong.
     `cameraPosition` itself is NOT read from the uniform of that name — r128
     leaves it at zero on Lambert/Basic programs — it is derived from
     viewMatrix. See CAM_Y in installFog(); that one line is what makes the
     height fog and the melt reach terrain at all. */
  (function installFog() {
    if (!THREE.ShaderChunk) return;
    const wantHeight = !!CBZ.CONFIG.RENDER_HEIGHT_FOG_V1;
    const wantGrade = !!(CBZ.CONFIG.RENDER_FOG_GRADE_V1 && toneMode);
    if (!wantHeight && !wantGrade) return;

    const parsV = THREE.ShaderChunk.fog_pars_vertex;
    const vtx = THREE.ShaderChunk.fog_vertex;
    const parsF = THREE.ShaderChunk.fog_pars_fragment;
    const frg = THREE.ShaderChunk.fog_fragment;
    if (typeof parsV !== "string" || typeof vtx !== "string" ||
        typeof parsF !== "string" || typeof frg !== "string") return;
    if (frg.indexOf("fogColor") < 0) return;   // unknown THREE build — don't touch it

    /* CAM_Y — THE CAMERA'S WORLD HEIGHT, WITHOUT `cameraPosition`.
       r128 DECLARES `uniform vec3 cameraPosition` in both the vertex and the
       fragment prefix of EVERY program, but WebGLRenderer.setProgram only
       ever UPLOADS it for
         isShaderMaterial | isMeshPhongMaterial | isMeshToonMaterial |
         isMeshStandardMaterial | envMap
       (three.r128.min.js, the `y.map.cameraPosition` guard). MeshLambertMaterial
       and MeshBasicMaterial are NOT in that list, so in their programs
       `cameraPosition` is silently (0,0,0) — it compiles, it links, it reads
       zero. Everything below that used it was therefore a NO-OP on exactly the
       materials this feature exists for:
         • cbzAir = 1 - exp(-cameraPosition.y/2H) evaluated to 0, so
           AERIAL_FOG_MELT's `mix(factor, 1.0, cbzAir * cbzMelt)` changed
           nothing at all;
         • cbzHazeY went negative (it became the fragment's height RELATIVE to
           the eye), so max(...,0) pinned cbzHaze at 1.0 and the aerial
           perspective never thinned either.
       MEASURED, not asserted: from the B-2 at 1,760 m the 16 terrainBackdropTile
       meshes (Lambert + vertexColors + terrainFogScale 0.12) drew a bit-constant
       (181,217,228) band across the whole frame and 45 rows, ending in the hard
       edge the owner calls the fake horizon. Hiding those 16 meshes revealed
       (230,232,232) behind them — the sky dome's exact fog colour. The band was
       also provably fog-CAPABLE and merely never reached: swapping scene.fog for
       `new THREE.Fog(0xff0000, 10, 200)` painted it pure red, while
       `new THREE.Fog(0xff0000, 672, 4200)` (the live airborne range) left it
       bit-identical. A prior probe that read the melt as WORKING had sampled a
       MeshStandardMaterial (`batch-inert`), which is one of the types that does
       get the uniform — which is precisely how this hid.
       THE FIX IS A DERIVATION, NOT A NEW UNIFORM. `viewMatrix` IS uploaded for
       Lambert and Basic (same function, the adjacent guard), and it is the
       inverse of the camera's world matrix: for an orthonormal rotation R and
       camera position c, viewMatrix = [ Rᵀ | -Rᵀc ], so
         c = -R · viewMatrix[3].xyz   and   c.y = -dot( R ᵀ column 1, t )
       and column 1 of mat3(viewMatrix) IS Rᵀ's column 1, i.e. viewMatrix[1].xyz.
       One dot product, exact, no uniform added, no varying added, and correct
       for every material type including the ones that DO upload cameraPosition. */
    const CAM_Y = "( -dot( viewMatrix[1].xyz, viewMatrix[3].xyz ) )";

    /* ONE APPENDED VARYING BLOCK FOR BOTH FEATURES.
       cbzFogY  — the fragment's WORLD height (aerial perspective / the melt).
       cbzFogRaw— the TRUE view depth, captured at the tail of the chunk, i.e.
                  BEFORE any builder's post-multiply. world/terrain_overhaul.js's
                  `terrainFogScale` and world.js's ocean both rewrite `vFogDepth`
                  AFTER including this chunk, so `vFogDepth` downstream is a
                  LOOK, not a distance. AERIAL_FOG_MELT needs the real one.
       cbzFogUp — THE UP-COMPONENT OF THE LINE OF SIGHT, u in Duntley's contrast
                  transmittance law (see UNDERWATER ANISOTROPY below). +1 when
                  the fragment is straight above the eye, -1 straight below, 0
                  level. It costs nothing extra to derive: `dot( mvPosition.xyz,
                  viewMatrix[1].xyz )` is ALREADY the fragment's world height
                  RELATIVE TO THE CAMERA (viewMatrix[1].xyz is the world-Y row
                  of R-transpose — the same identity CAM_Y is built on), so
                  dividing it by the view-space radial length gives the exact
                  unit up-component with one length() and one divide. No camera
                  position, no second matrix, correct under skinning and
                  instancing because mvPosition already carries both.
                  NOTE the radial length and NOT vFogDepth: r128's fog_vertex
                  sets vFogDepth = -mvPosition.z, which is PLANAR depth, and
                  Δy/planar is not a unit vector's y off-axis (it reads 0.577
                  for a fragment 30° up instead of 0.500).
       APPEND, never rewrite: world.js's ocean, terrain_overhaul.js and
       src/vendor/WaterReflect.js all include these chunks and post-process
       `vFogDepth` right after. Appending leaves every one of those intact. */
    THREE.ShaderChunk.fog_pars_vertex = parsV +
      "\n#ifdef USE_FOG\n  varying float cbzFogY;\n  varying float cbzFogRaw;\n" +
      "  varying float cbzFogUp;\n#endif\n";
    THREE.ShaderChunk.fog_vertex = vtx +
      "\n#ifdef USE_FOG\n" +
      "  float cbzRelY = dot( mvPosition.xyz, viewMatrix[1].xyz );\n" +
      "  cbzFogY = " + CAM_Y + " + cbzRelY;\n" +
      "  cbzFogRaw = vFogDepth;\n" +
      "  cbzFogUp = cbzRelY / max( length( mvPosition.xyz ), 1e-4 );\n" +
      "#endif\n";
    THREE.ShaderChunk.fog_pars_fragment = parsF +
      "\n#ifdef USE_FOG\n  varying float cbzFogY;\n  varying float cbzFogRaw;\n" +
      "  varying float cbzFogUp;\n  uniform float cbzUwAniso;\n  uniform float cbzUwSil;\n  uniform vec4 cbzFarAir;\n#endif\n";

    const H = Math.max(1, +CBZ.CONFIG.RENDER_FOG_HEIGHT || 110);
    const FLOOR = Math.max(0, Math.min(0.95, +CBZ.CONFIG.RENDER_FOG_FLOOR));

    /* ---- 4. UNDERWATER ANISOTROPY — Duntley's contrast transmittance ------
       WHY FOG IS NOT A SPHERE UNDERWATER. Owner, 2026-08-29: "when my shark
       dives and goes underwater, it's seeing other sharks and fish distance is
       small af ... a shark is at sea level and then I dive and I can't see the
       shark anymore when it's decently close."

       He is right, and the reason is physics the old model never had. What you
       actually detect underwater is not brightness, it is CONTRAST against the
       background water in the same direction, and contrast does not decay the
       same way in every direction. Duntley (1963, "Light in the Sea", JOSA
       53:214) — the apparent contrast of a target at range r along a path of
       sight is

           C(r) = C0 * exp( -( c - K * u ) * r )

       where c is the BEAM attenuation coefficient of the water (absorption +
       scattering, the rate at which the target's own radiance difference is
       stripped out), K is the DIFFUSE attenuation coefficient of the ambient
       light field (the rate at which daylight dies with depth), and u is the
       upward component of the unit line of sight: +1 straight up, 0 level, -1
       straight down. The K*u term is not a fudge — it is the background you
       are judging the target against. Looking UP, the water behind the target
       is shallower than the water at your own eye, so the background is
       BRIGHTER than your local reference and the silhouette gains contrast
       with every metre; looking DOWN, the background is darker than your
       reference and the target washes into it.

       Detection at threshold contrast eps gives the sighting range

           R(u) = ln( |C0(u)| / eps ) / ( c - K * u )

       THREE.Fog carries one scalar range for the whole scene, so we cannot
       scale `fogFar` per fragment — but scaling the DISTANCE by the reciprocal
       is algebraically identical:

           smoothstep( near, far, d * m(u) ) saturates at
           d = far / m(u),  so  m(u) = R(0) / R(u).                        QED

       and m is the two-coefficient shape below. It is not linear in u, because
       R is not: |C0| is itself a function of direction. A body seen FROM BELOW
       is a silhouette against downwelling light whatever colour its belly is
       (Johnsen 2002, Proc R Soc B 269:243, computes the reflectance needed to
       hide from below and gets 1e8-1e16), while a body seen from ABOVE against
       the gloom is where countershading finally works. So the C0 asymmetry is
       almost entirely a DOWNWARD penalty, and it gets its own coefficient:

           m(u) = ( 1 - cbzUwAniso*u ) * ( 1 + cbzUwSil * max(0, -u) )

       world/water_underwater.js solves the full law at u = -1, 0, +1 and hands
       over the two numbers that make this exact at all three. Four ALU ops and
       one varying, no texture fetch, no new program variant.

       WHY THE SIGN IS THIS WAY ROUND, since the literature publishes both.
       Duntley/Tyler/Taylor 1959 (SIO Ref 59-39) write the exponent as
       (alpha - K cos theta) in the SWIMMER-CENTRED convention, where a
       downward path of sight has zenith angle 180 deg and cos theta = -1
       (Preisendorfer, Hydrologic Optics I sec 1.9, states this explicitly and
       works the example alpha - K cos theta = 0.43 - 0.17*(-0.50) = 0.51).
       The theory chapters of the same book use +K cos theta because they
       measure direction from the FIELD, not the swimmer. Two published forms,
       opposite signs, identical physics. cbzFogUp is +1 straight up, which is
       cos theta in the swimmer convention, hence the minus.

       WHY IT IS SAFE ABOVE WATER. `cbzUwAniso` is zero unless world/
       water_underwater.js is actively grading a submerged eye, and zero makes
       the multiplier exactly 1.0 — the same float, bit for bit, so no dry
       frame anywhere in the game changes by a single ULP. It has to be gated:
       an anisotropic range in air would break the seam law (a fragment at
       fogFar would no longer be fog.color, and core/sky.js paints the dome
       horizon with exactly that colour).

       WHY A UNIFORM AND NOT A BAKED CONSTANT. The obvious cheap gate is
       "camera below SEA_Y", but the shark sim is played on the flooded
       disaster island, whose surface is survFloodDepth's, not the city ocean's
       -0.48. The one authority on "is the eye wet, and in what" is
       water_underwater.js's own eyeDepth() against CBZ.citySeaHeightAt, so the
       value is pushed from there. See CBZ.setFogAniso below for how one float
       reaches every program without r128's per-material uniform plumbing. */
    const body = ["#ifdef USE_FOG",
      // THE ANISOTROPIC PATH LENGTH. A no-op (x 1.0) whenever both coefficients
      // are 0, which is every dry frame in the game — same float, bit for bit.
      // The max() is the clamp Kd/c -> 1 needs (the upward range would run to
      // infinity); 0.30 caps the look-up advantage at 3.3x the level range.
      "  float cbzFogD = vFogDepth * max( 0.30,",
      "    ( 1.0 - cbzUwAniso * cbzFogUp ) * ( 1.0 + cbzUwSil * max( 0.0, -cbzFogUp ) ) );",
      "  #ifdef FOG_EXP2",
      "    float cbzFogFactor = 1.0 - exp( - fogDensity * fogDensity * cbzFogD * cbzFogD );",
      "  #else",
      "    float cbzFogFactor = smoothstep( fogNear, fogFar, cbzFogD );",
      "  #endif",
      /* ---- THE OPEN-SEA AIR (cbzFarAir; CBZ.setFarAir below) ----------------
         Where the world is a sea with land standing in it kilometres apart
         (The Isles, world/archipelago.js) the scene's near fog would finish
         at fogFar and turn everything past it, the sea included, into the
         sky's colour, while the next island stood 7-15 km out: the sea
         visibly ENDED in a pale band and the islands floated above it. Owner,
         2026-10-22: "There's no reason to do fake horizons." So there the air
         is ONE law for everything drawn (the sea, its floor, the island you
         are on, every far island, a boat): the near fog up to fraction x of
         the slab, then a slow exponential toward the same horizon colour
         with extinction length y, and the visibility limit melting it onto
         exactly fog.color between z and w metres of view depth (the seam law
         at the END of the air, not at fogFar). y = 0 everywhere else, and
         then this is not even entered: every other frame in the game is bit
         for bit what it was. Never under water (a short fog is the water
         column's). */
      "  float cbzTailOn = ( cbzFarAir.y > 0.0 && fogFar >= 2000.0 ) ? 1.0 : 0.0;",
      "  #ifndef FOG_EXP2",
      "  if ( cbzTailOn > 0.5 ) {",
      "    float cbzTd1 = mix( fogNear, fogFar, cbzFarAir.x );",
      "    float cbzTa = smoothstep( fogNear, fogFar, cbzTd1 );",
      "    if ( cbzFogD > cbzTd1 ) cbzFogFactor = 1.0 - ( 1.0 - cbzTa ) * exp( -( cbzFogD - cbzTd1 ) / cbzFarAir.y );",
      "  }",
      "  #endif"];

    if (wantHeight) {
      body.push(
        // Mean of eye height and fragment height ~ the average haze density
        // along the ray. Looking down from an aircraft this clears the air
        // (you can see the city); standing in the street it does nothing.
        "  float cbzHazeY = 0.5 * ( cbzFogY + " + CAM_Y + " );",
        "  float cbzHaze = " + glslF(FLOOR) + " + " + glslF(1 - FLOOR) +
          " * exp( - max( cbzHazeY, 0.0 ) / " + glslF(H, 2) + " );"
      );

      /* ---- AERIAL_FOG_MELT: the world must reach fog.color before it ends --
         Owner, from the B-2 at 1750 m: "the horizon looks awful on the water,
         there must be fake horizon, i hate fake shit." There is no fake
         horizon. The world simply STOPS, at full saturation, against a sky
         that is pure fog colour. TWO independent faults put it there, and the
         second is much the larger — it was found by probe, not by reading:

         (1) THE CEILING. `cbzHaze` MULTIPLIES the fog factor, so it is not a
             density, it is a ceiling. At 1750 m a sea-level fragment has
             cbzHazeY = 875 m ~ 8 scale heights, exp(-875/110) ~ 3.5e-4, so
             cbzHaze collapses to the FLOOR: 0.30. Everything distant is
             capped at 30% fog however far away it is. Raising the FLOOR
             cannot fix this — a floor is still a ceiling — and raising it
             globally would drown the aerial view of the city, which is the
             entire point of the height fog.

         (2) THE TERRAIN NEVER ENTERS THE FOG SLAB AT ALL. world/
             terrain_overhaul.js's `CBZ.terrainFogScale(mat, scale)` appends
             `vFogDepth *= uFogScale` after this chunk, and every large ground
             surface in the game is wrapped in it: the continent plate at
             0.08 (city/continent.js), the snow massif and its ground at 0.12
             (city/biome_snow.js), the worldSurface sweep and world.js's own
             ground at 0.10. At 0.08 a plate 4200 m away reports a vFogDepth of
             336 m — BELOW fogNear (672) — so smoothstep(fogNear, fogFar, .)
             returns exactly 0. To reach full fog that plate would have to be
             fogFar/0.08 = 52,500 m away; the far plane is 7,000 m. Terrain
             fog was therefore UNREACHABLE BY CONSTRUCTION, at every distance
             a camera can see, and the ground ran at full colour straight into
             the sky. A probe confirmed it directly: swapping scene.fog for a
             pure RED Fog left those pixels bit-identical.
             The scale is not a bug to delete — its comment explains it stops
             the massif reading as a see-through sheet — but it is a NEAR-FIELD
             look, and it must not be able to veto the far-field seam law.

         THE RULE. Aerial perspective is a NEAR/MID-field look: it exists so
         you can see the ground you are flying over. The seam law is a FAR-
         field law: a pixel at the end of the fog slab must equal fog.color
         exactly, because that is what core/sky.js paints below the dome's
         horizon. Those two only conflict over the last stretch of the slab,
         so that is the only place we intervene, by exactly the amount the
         camera's altitude removed:

         cbzAir  — for a sea-level fragment (cbzFogY = 0) the mean height is
                   cameraPosition.y / 2, so the fog DEFICIT that the camera's
                   own altitude imposes is, normalised out of the (1 - FLOOR)
                   that altitude is allowed to take:
                       (1 - cbzHaze) / (1 - FLOOR) = 1 - exp(-yCam / 2H)
                   We hand back precisely that. It is not a tuned ramp; it is
                   the inverse of the term that caused the bug. At a standing
                   eye height of 1.7 m it evaluates to 0.0077, so the whole
                   correction is bounded by 0.0077 * (1 - FLOOR) = 0.0054 of a
                   fog mix — under 1.4/255 of a colour step even against a
                   full-contrast background. GROUND-LEVEL PLAY IS A NO-OP BY
                   CONSTRUCTION, not by a distance test that could drift.

         cbzMelt — runs on cbzFogRaw, the TRUE view depth captured at the tail
                   of fog_vertex before any builder's post-multiply. That is
                   what makes this immune to fault (2): whatever a surface has
                   done to its own vFogDepth for near-field taste, its distance
                   from the eye is still its distance from the eye, and the
                   melt is driven by that. It completes exactly where the base
                   fog saturates (fogFar), so any pixel at or beyond fogFar is
                   forced onto fog.color and the seam is closed by the slab's
                   own geometry — and because the melt LIFTS THE FACTOR rather
                   than scaling the haze, a surface whose base smoothstep is
                   pinned at zero still gets there. city/mode.js
                   guarantees camera.far >= fogFar + 900, so saturation always
                   happens STRICTLY INSIDE the frustum: the far plane can no
                   longer cut anything that is not already sky-coloured. It
                   starts at the slab midpoint because the melt has to read as
                   haze rather than as a painted band, and a band is an ANGULAR
                   measurement: airborne fogNear/fogFar are 672/4200, so at the
                   1750 m spawn the ramp spans atan(1750/2436) = 35.7° down to
                   atan(1750/4200) = 22.6° — 13.1° of depression, about a fifth
                   of the vertical FOV. (The old fuse's effective span was ~3°,
                   which is precisely what reads as a stripe.)

         MEASURED IN-ENGINE, not asserted. A CDP probe staged the real B-2
         spawn (tools/visual-presets/b2-spawn.mjs) and swapped scene.fog for a
         PURE RED Fog — note that r128 only re-uploads fog uniforms when the
         fog OBJECT IDENTITY changes (setProgram compares
         materialProperties.fog !== fog), so mutating fog.color in place
         proves nothing and will fool you. On a surface that DOES ride the
         slab, at 3504 m slant, the ceiling fix alone predicts 44% fog where
         the old ceiling gave 24%; the probe read ~47%.

         Cost: one extra varying and three ALU-only lines per fragment, no
         texture fetch, no uniform added, no new program variant — this edits
         the shared ShaderChunk once at load, so nothing keys a cache on it. */
      body.push("  cbzFogFactor *= cbzHaze;");

      if (CBZ.CONFIG.AERIAL_FOG_MELT) {
        body.push(
          "  #ifdef FOG_EXP2",
          // exp2 fog has no far plane; 1 - exp(-(d*sigma)^2) = 0.999 at
          // d*sigma = 2.63, so that is this slab's saturation depth.
          "    float cbzSatD = 2.63 / max( fogDensity, 1e-6 );",
          "    float cbzMelt = smoothstep( 0.5 * cbzSatD, cbzSatD, cbzFogRaw );",
          "  #else",
          "    float cbzMelt = smoothstep( mix( fogNear, fogFar, 0.5 ), fogFar, cbzFogRaw );",
          "  #endif",
          "  float cbzAir = 1.0 - exp( - max( " + CAM_Y + ", 0.0 ) / " + glslF(2 * H, 2) + " );",
          // Lift the FACTOR, not the haze: a builder that scaled its own
          // vFogDepth has already forced the base smoothstep to zero, so
          // multiplying it by anything is still zero.
          // (the open-sea air melts at the end of the air instead, below)
          "  cbzFogFactor = mix( cbzFogFactor, 1.0, cbzAir * cbzMelt * ( 1.0 - cbzTailOn ) );"
        );
      }
    }
    // the open-sea air's visibility limit: from any height, everything at or
    // past w metres of depth IS fog.color (the dome's horizon and everything
    // below it), so the sea's far edge, wherever the camera's far plane cuts
    // it, can only ever cut sky-coloured sea
    body.push("  if ( cbzTailOn > 0.5 ) cbzFogFactor = mix( cbzFogFactor, 1.0, smoothstep( cbzFarAir.z, cbzFarAir.w, cbzFogRaw ) );");

    body.push("  vec3 cbzFogCol = fogColor;");
    if (wantGrade) {
      // Put the fog through the SAME output transform the rest of the frame
      // already went through (tone map then encode) so a fully-fogged pixel
      // lands on exactly the colour core/sky.js paints into the dome horizon.
      body.push(
        "  #ifdef TONE_MAPPING",
        "    cbzFogCol = toneMapping( cbzFogCol );",
        "  #endif",
        "  cbzFogCol = linearToOutputTexel( vec4( cbzFogCol, 1.0 ) ).rgb;"
      );
    }
    body.push(
      "  gl_FragColor.rgb = mix( gl_FragColor.rgb, cbzFogCol, clamp( cbzFogFactor, 0.0, 1.0 ) );",   // (not saturate(): a ShaderMaterial's prefix has no <common>)
      "#endif"
    );
    THREE.ShaderChunk.fog_fragment = body.join("\n");
  })();

  // SAFE BOOT (systems/glcontext.js): this tab already lost its GPU context
  // once; come back without MSAA so the same boot does not hit the same wall
  let SAFE_BOOT = false;
  try { SAFE_BOOT = sessionStorage.getItem("cbz.safeboot") === "1"; } catch (e) {}
  CBZ.safeBoot = SAFE_BOOT;
  // THE renderer switch (tools/three/entry.js): WebGLRenderer, or the
  // WebGPURenderer behind ?gpu=webgpu
  const MOBILE = !!CBZ.isMobileDevice;
  // Multisampled or not is fixed for the life of the context, so it is decided
  // here, on the buffer this machine will really draw (config.js pixelPlan: a
  // phone by the megabytes of its largest buffer, not by its device pixel
  // ratio, which it never draws at). CBZ.bootAA says what was asked and why.
  const AA = CBZ.bootAA = CBZ.pixelPlan.antialias(CBZ.pixelPlan.machine());
  const renderer = THREE.createRenderer({
    antialias: AA.on,
    powerPreference: MOBILE ? "default" : "high-performance",
    stencil: false,                  // we never use the stencil buffer
  });
  renderer.setSize(innerWidth, innerHeight);
  // GFX_SHADER_DIAGNOSTICS — three queries LINK_STATUS + getProgramInfoLog for
  // EVERY compiled program when debug.checkShaderErrors is on (its default),
  // and each query forces a full CPU↔GPU pipeline sync while Metal finishes
  // the compile. Measured 2026-08-03 (M1 Pro, seed 90210): ~19s of a 47s
  // Play→city boot and ~7s of an 8s play window, because this game compiles
  // 200+ programs at boot (fxwarm prewarm) and bursts more mid-play. Off by
  // default; a broken shader now fails SILENT (mesh renders wrong/black), so
  // when debugging shaders boot with ?cfg_GFX_SHADER_DIAGNOSTICS=1.
  if (CBZ.CONFIG.GFX_SHADER_DIAGNOSTICS == null) CBZ.CONFIG.GFX_SHADER_DIAGNOSTICS = false;
  renderer.debug.checkShaderErrors = !!CBZ.CONFIG.GFX_SHADER_DIAGNOSTICS;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // r187: PCF is the soft one now (5 Vogel taps x hardware compare, shadow.radius wide); PCFSoftShadowMap was removed. res driven by core/quality.js
  // The sun creeps across the sky (core/daynight.js's per-mode day), so the shadow
  // map barely changes frame-to-frame. Re-rendering the entire scene from the
  // light's POV every frame is wasted work — instead we drive updates manually
  // (see the throttle below), which reclaims a full shadow pass on most frames.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // the film grade lives in a ShaderChunk; the node renderer gets plain ACES
  if (toneMode === THREE.CustomToneMapping && !renderer.isWebGLRenderer) toneMode = THREE.ACESFilmicToneMapping;
  if (toneMode) {
    renderer.toneMapping = toneMode;
    renderer.toneMappingExposure = +CBZ.CONFIG.RENDER_EXPOSURE || 1;
  }

  // Exposure control surface. core/gfx.js drives `mul` from the day/night
  // clock (a gentle eye-adaptation curve); anything else that needs a
  // momentary exposure push (a blast, a flashbang) can use the same call
  // without having to know the base value.
  CBZ.renderExposureBase = +CBZ.CONFIG.RENDER_EXPOSURE || 1;
  CBZ.toneMappingOn = !!toneMode;
  CBZ.setExposure = function (mul) {
    if (!toneMode) return 1;
    const e = CBZ.renderExposureBase * (mul == null ? 1 : +mul || 1);
    renderer.toneMappingExposure = e;
    return e;
  };

  document.getElementById("game").appendChild(renderer.domElement);

  CBZ.renderer = renderer;
  CBZ.canvas = renderer.domElement;
  // THE RENDER WALK SKIPS HIDDEN SUBTREES (core/matrixskip.js part 2,
  // STATIC_MATRIX_FREEZE). Installed HERE, before anything else wraps
  // render(), so it is the innermost wrapper: every visibility flip an outer
  // wrapper (lightpin, carinstances, profile) makes for a render is in place
  // before its scan.
  if (CBZ.walkPruneInstall) CBZ.walkPruneInstall(renderer);

  /* ============================================================
     CBZ.setFogAniso(aniso, sil) — TWO FLOATS, EVERY PROGRAM.

     `cbzUwAniso` and `cbzUwSil` (see installFog above) are uniforms the fog
     chunk declares but that r128 will never upload, because r128 only uploads uniforms that
     appear in the MATERIAL's own uniforms object, and there is no supported
     way to add one to every built-in material at once. A GLSL ES uniform with
     no initializer reads 0, and (0, 0) is exactly the dry no-op, so the
     DEFAULT is already correct and this function only ever has to move them
     OFF zero.

     So we write it the only way that reaches every shader without touching
     three's plumbing: walk the renderer's own program cache (renderer.info.
     programs, which IS WebGLPrograms' live array in r128), and for each
     program that actually compiled the uniform, bind it and set the float.
     `state.useProgram(null)` afterwards drops WebGLState's cached program id
     so the next setProgram re-binds properly instead of trusting a stale
     cache — bypassing the state cache without clearing it is how you get one
     mesh rendered with another material's uniforms.

     COST DISCIPLINE. Both are properties of the WATER, not of the frame: they
     are solved from c, Kd and the eye's contrast threshold, so they are
     effectively constant during a dive and (0, 0) the rest of the time.
     Quantised to 0.01, a whole dive costs one push going in and one coming
     out, and nothing in between. A push is ~3 GL calls per fogged program
     (~150 on a loaded city), so the amortised cost is far under a microsecond
     per frame. Programs compiled AFTER a push would miss it, so the cache
     LENGTH is part of the dirty test — but only while the values are non-zero,
     because a fresh program already reads the zeros we would be writing.
  ============================================================ */
  // The two pushes below and the shadow gate write straight into WebGL
  // programs / WebGLShadowMap. Under ?gpu=webgpu (a WebGPURenderer: no
  // ShaderChunk fog, no programs list) they are no-ops until the node port
  // (docs/plan/three-r187.md).
  const WEBGL = !!renderer.isWebGLRenderer;
  if (!WEBGL) { CBZ.setFogAniso = function () {}; CBZ.setFarAir = function () {}; CBZ.setBlackLevel = function () {}; }
  if (WEBGL) (function installFogAniso() {
    const gl = renderer.getContext();
    let sentA = 0, sentS = 0, sentLen = -1, sentLast = null;
    CBZ.setFogAniso = function (aniso, sil) {
      let a = +aniso, b = +sil;
      if (!Number.isFinite(a)) a = 0;
      if (!Number.isFinite(b)) b = 0;
      // 0.65 keeps the look-up multiplier at or above 0.35, which is the clamp
      // Kd/c -> 1 needs; 2.5 is a downward range of 1/3.5 of the level one,
      // past anything the C0 anchors can ask for.
      a = a < 0 ? 0 : (a > 0.65 ? 0.65 : a);
      b = b < 0 ? 0 : (b > 2.5 ? 2.5 : b);
      a = Math.round(a * 100) / 100;
      b = Math.round(b * 100) / 100;
      const list = renderer.info && renderer.info.programs;
      if (!list) return;
      const len = list.length;
      const last = len ? list[len - 1] : null;
      const quiet = (a === 0 && b === 0);
      const same = (a === sentA && b === sentS);
      if (same && (quiet || (len === sentLen && last === sentLast))) return;
      const start = (same && sentLen > 0 && len > sentLen && list[sentLen - 1] === sentLast) ? sentLen : 0;
      let touched = false;
      for (let i = start; i < len; i++) {
        const p = list[i];
        if (!p || !p.program || !p.getUniforms) continue;
        let m;
        try { m = p.getUniforms().map; } catch (e) { continue; }
        if (!m || !m.cbzUwAniso) continue;
        gl.useProgram(p.program);
        gl.uniform1f(m.cbzUwAniso.addr, a);
        if (m.cbzUwSil) gl.uniform1f(m.cbzUwSil.addr, b);
        touched = true;
      }
      if (touched) { try { renderer.state.useProgram(null); } catch (e) {} }
      sentA = a; sentS = b; sentLen = len; sentLast = last;
    };
  })();

  /* CBZ.setFarAir(a, L, d0, d1) — the open-sea air (installFog's cbzFarAir),
     pushed to every program the same way as the two floats above: (0, 0, 0,
     0), a GLSL uniform's own default, is "off", so only a mode that wants it
     ever pushes. world/archipelago.js calls it every frame while The Isles
     are up and CBZ.setFarAir(0) when they come down; a program compiled
     since the last push (the cache grew, or its newest entry changed) gets
     it on the next call. */
  if (WEBGL) (function installFarAir() {
    const gl = renderer.getContext();
    let sent0 = 0, sent1 = 0, sent2 = 0, sent3 = 0;
    let sentLen = -1, sentLast = null;
    CBZ.setFarAir = function (a, L, d0, d1) {
      let v0 = +a || 0, v1 = +L || 0, v2 = +d0 || 0, v3 = +d1 || 0;
      if (!(v1 > 0)) { v0 = 0; v1 = 0; v2 = 0; v3 = 0; }
      const list = renderer.info && renderer.info.programs;
      if (!list) return;
      const len = list.length;
      const last = len ? list[len - 1] : null;
      const same = v0 === sent0 && v1 === sent1 && v2 === sent2 && v3 === sent3;
      if (same && (v1 === 0 || (len === sentLen && last === sentLast))) return;
      const start = (same && sentLen > 0 && len > sentLen && list[sentLen - 1] === sentLast) ? sentLen : 0;
      let touched = false;
      for (let i = start; i < len; i++) {
        const p = list[i];
        if (!p || !p.program || !p.getUniforms) continue;
        let m;
        try { m = p.getUniforms().map; } catch (e) { continue; }
        if (!m || !m.cbzFarAir) continue;
        gl.useProgram(p.program);
        gl.uniform4f(m.cbzFarAir.addr, v0, v1, v2, v3);
        touched = true;
      }
      if (touched) { try { renderer.state.useProgram(null); } catch (e) {} }
      sent0 = v0; sent1 = v1; sent2 = v2; sent3 = v3;
      sentLen = len; sentLast = last;
    };
  })();

  /* CBZ.setBlackLevel(k) — the film grade's lifted black (installToneMap's
     LIFT), taken away by k, 0..1. Pushed to every program the same way as the
     two above: 0, the GLSL default, is today's look, so nothing pushes unless
     it wants a real black. Quantised to 0.05, written only on a change, and a
     program compiled while it is non-zero gets it on the next call.
     systems/prisonnight.js calls it every frame with the blackout's sky cut
     (0 outside the prison). */
  if (WEBGL) (function installBlackLevel() {
    const gl = renderer.getContext();
    let sent = 0, sentLen = -1, sentLast = null;
    CBZ.setBlackLevel = function (k) {
      let v = +k;
      if (!Number.isFinite(v)) v = 0;
      v = v < 0 ? 0 : (v > 1 ? 1 : v);
      v = Math.round(v * 20) / 20;
      const list = renderer.info && renderer.info.programs;
      if (!list) return;
      const len = list.length;
      const last = len ? list[len - 1] : null;
      const same = (v === sent);
      if (same && (v === 0 || (len === sentLen && last === sentLast))) return;
      const start = (same && sentLen > 0 && len > sentLen && list[sentLen - 1] === sentLast) ? sentLen : 0;
      let touched = false;
      for (let i = start; i < len; i++) {
        const p = list[i];
        if (!p || !p.program || !p.getUniforms) continue;
        let m;
        try { m = p.getUniforms().map; } catch (e) { continue; }
        if (!m || !m.cbzLiftCut) continue;
        gl.useProgram(p.program);
        gl.uniform1f(m.cbzLiftCut.addr, v);
        touched = true;
      }
      if (touched) { try { renderer.state.useProgram(null); } catch (e) {} }
      sent = v; sentLen = len; sentLast = last;
    };
  })();

  // One scheduler owns shadow refreshes. Previously this file requested a
  // shadow pass every 2-3 frames while daynight.js independently requested one
  // whenever the player crossed a ~7cm shadow texel; together those paths often
  // restored a full shadow-scene render every frame. Wall-clock scheduling is
  // stable at any display refresh rate: 18Hz while moving, 10Hz while still.
  let shadowDirty = true;
  let shadowForce = true;
  let lastShadowMs = -Infinity;
  let shadowFrame = 0, lastShadowFrame = -99;
  let lastShadowSunX = NaN, lastShadowSunY = NaN, lastShadowSunZ = NaN, lastShadowSunAng = NaN;
  const shadowStats = CBZ.shadowUpdateStats = { requests: 0, forced: 0, commits: 0, movingCommits: 0 };
  CBZ.requestShadowUpdate = function (force) {
    shadowStats.requests++;
    shadowDirty = true;
    if (force) { shadowForce = true; shadowStats.forced++; }
  };
  let lastShadowCamX = NaN, lastShadowCamZ = NaN, lastShadowBreachN = -1;
  CBZ.onAlways(1, function () {
    // A background tab can still receive very sparse animation callbacks on
    // some browsers. Do not spend one of those callbacks rebuilding a shadow
    // map; the elapsed interval guarantees an immediate refresh on return.
    if (typeof document !== "undefined" && document.visibilityState && document.visibilityState !== "visible") return;
    if (!renderer.shadowMap.enabled || !CBZ.sun || !CBZ.sun.castShadow) return;
    shadowFrame++;
    const p = CBZ.player;
    const cam = CBZ.camera;
    // TIER-3 SPLIT / CACHED SHADOW SCHEDULER:
    // 1) High-altitude cruise flight (>140 m): ground shadows are sub-pixel; skip shadow rebuilds (0 shadow draws).
    if (p && p._aircraft && cam && cam.position && cam.position.y > 140) return;
    const moving = !!(p && ((p.speed || 0) > 0.08 || Math.abs(p.vy || 0) > 0.08 || p.driving));
    const mob = !!CBZ.isMobileDevice;
    const lowGpu = !!CBZ.lowPowerGPU;
    const q = CBZ.qualityLevel != null ? CBZ.qualityLevel : 2;
    // 2) Texel-grid snap on the sun shadow target eliminates static shadow edge
    // swimming/shimmering when walking or driving smoothly through downtown.
    const sc = CBZ.sun.shadow && CBZ.sun.shadow.camera;
    const st = CBZ.sun.target && CBZ.sun.target.position;
    if (sc && st && sc.right > sc.left) {
      const res = (CBZ.sun.shadow.mapSize && CBZ.sun.shadow.mapSize.width) || 1024;
      const texel = (sc.right - sc.left) / Math.max(256, res);
      if (texel > 0.01 && texel < 4) {
        const sx = Math.round(st.x / texel) * texel;
        const sz = Math.round(st.z / texel) * texel;
        const dxS = sx - st.x, dzS = sz - st.z;
        if (Math.abs(dxS) > 1e-4 || Math.abs(dzS) > 1e-4) {
          st.x = sx; st.z = sz;
          CBZ.sun.position.x += dxS; CBZ.sun.position.z += dzS;
        }
      }
    }
    // 3) Static-world shadow caching: when stationary (no sun angle change, no
    // demolition/breach change, player moved <0.5 m), hold static building/tree
    // shadow map longer (1.5 Hz refresh for passing cars/peds) instead of
    // re-rasterizing 260 static shadow calls 3x/sec.
    const brN = CBZ.cityBreaches ? CBZ.cityBreaches.length : 0;
    const breachedNow = brN !== lastShadowBreachN;
    const cx = p && p.pos ? p.pos.x : 0, cz = p && p.pos ? p.pos.z : 0;
    const playerShift = !Number.isFinite(lastShadowCamX) || Math.hypot(cx - lastShadowCamX, cz - lastShadowCamZ) > 0.8;
    const jumped = !Number.isFinite(lastShadowCamX) || Math.hypot(cx - lastShadowCamX, cz - lastShadowCamZ) > 12;
    let hz;
    if (CBZ.deviceClass === "phone") hz = moving ? 3 : 1;
    else if (mob) hz = moving ? 6 : 1.5;
    else if (!lowGpu && q >= 4) hz = moving ? 8 : 2.0;
    else if (q >= 3) hz = moving ? 7 : 1.8;
    else hz = moving ? 6 : 1.5;
    const minGap = CBZ.deviceClass === "phone" ? 10 : (q >= 3 ? 4 : 5);
    const interval = 1000 / hz;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!shadowForce && !breachedNow && !jumped && (now - lastShadowMs < interval || (shadowFrame - lastShadowFrame) < minGap)) return;
    const sunPos = CBZ.sun.position;
    const sunAng = Number.isFinite(CBZ.sunAngle) ? CBZ.sunAngle : 0;
    const sunMoved = !Number.isFinite(lastShadowSunX) ||
      Math.abs(sunPos.x - lastShadowSunX) > 0.15 ||
      Math.abs(sunPos.y - lastShadowSunY) > 0.15 ||
      Math.abs(sunPos.z - lastShadowSunZ) > 0.15 ||
      Math.abs(sunAng - lastShadowSunAng) > 0.003;
    if (!moving && !playerShift && !breachedNow && !shadowForce && !shadowDirty && !sunMoved) return;
    if (shadowForce || breachedNow || shadowDirty || playerShift || sunMoved || now - lastShadowMs >= interval) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
      shadowForce = false;
      lastShadowMs = now;
      lastShadowFrame = shadowFrame;
      lastShadowSunX = sunPos.x; lastShadowSunY = sunPos.y; lastShadowSunZ = sunPos.z;
      lastShadowSunAng = sunAng;
      lastShadowCamX = cx; lastShadowCamZ = cz;
      lastShadowBreachN = brN;
      shadowStats.commits++;
      if (moving) shadowStats.movingCommits++;
    }
  });

  // Only an on-screen render may refresh the sun map. The CCTV feed and the
  // water mirror render into targets with parts of the scene hidden (cctv.js
  // hides every arena subtree outside its lens); a refresh that happened to
  // land inside one of those wrote a map missing those buildings' shadows,
  // and the main view then used it until the next refresh. needsUpdate stays
  // set, so the next on-screen render does the refresh instead.
  if (WEBGL) (function onScreenShadowPassOnly() {
    const sm = renderer.shadowMap, pass = sm.render;
    sm.render = function (lights, scene, camera) {
      if (!sm.autoUpdate && renderer.getRenderTarget() !== null) return;
      return pass.call(this, lights, scene, camera);
    };
  })();

  addEventListener("resize", () => {
    CBZ.camera.aspect = innerWidth / innerHeight;
    CBZ.camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    if (CBZ.refreshRenderScale) CBZ.refreshRenderScale();
  });
})();
