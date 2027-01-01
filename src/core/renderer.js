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
  function glslV(a) { return "vec" + a.length + "( " + a.map(function (v) { return glslF(v, 9); }).join(", ") + " )"; }

  /* ---------------- 1. tone mapping + film grade -----------------------
     three (r128 and still r187) ships an empty `vec3 CustomToneMapping( vec3 color ) { return color; }`
     stub at the end of the tonemapping_pars_fragment chunk precisely so an
     application can define its own curve. We replace the stub, then select
     THREE.CustomToneMapping. If the stub ever moves (a THREE upgrade), the
     replace is detected as a no-op and we fall back to stock ACES rather
     than shipping a broken shader. */
  let toneMode = null;
  let fogGradeActive = false;
  let fogHeightH = 110;
  const GRADE_PIVOT = 0.18, GRADE_CONTRAST = 1.075, GRADE_SAT = 1.14;
  const GRADE_GAIN = [1.025, 1.005, 0.982];
  const GRADE_LIFT = [0.0015, 0.0032, 0.0072];
  /* THE DAYLIGHT PRINT (CBZ.setDayPrint; core/gfx.js, the city's days only).
     Measured through the curve above, a colour typed as a hex and lit by the
     noon sun (light about 2): sand 241 of 255, white paint 252, the day's haze
     230: one pale field, because a hex goes to the lamps as linear light and
     loses its colour on the way. Two things, both 0 at night and in every
     other game (and then the numbers above are all there is):
       cbzCurve  how far the curve's five numbers go over to CURVE_DAY: the same
                 blacks, a longer way up to white (sand 230, white paint 241, haze 217)
       cbzVib    colour given back before the curve, most to what is pale,
                 none to what is already strong (neon, a red sign) or grey.
                 A person has none of it: CBZ_LOOK has put skin and cloth
                 right already (world/materials.js). */
  const CURVE = [0.0245786, 0.000090537, 0.983729, 0.4329510, 0.238081];          // the ACES fit
  const CURVE_DAY = [0.01241, 0.000034, 1.078564, 0.750735, 0.178201];
  (function installToneMap() {
    if (!CBZ.CONFIG.RENDER_TONEMAP_V1) return;
    if (!THREE.ACESFilmicToneMapping) return;
    toneMode = THREE.ACESFilmicToneMapping;
    if (!CBZ.CONFIG.RENDER_GRADE_V1 || !THREE.CustomToneMapping || !THREE.ShaderChunk) return;

    const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
    if (typeof chunk !== "string") return;
    const STUB = /vec3\s+CustomToneMapping\s*\(\s*vec3\s+color\s*\)\s*\{[^}]*\}/;
    if (!STUB.test(chunk)) return;   // unknown THREE build — keep stock ACES

    // GRADE CONSTANTS (shared with hoisted cbzFogU CPU pre-transform below).
    const PIVOT = GRADE_PIVOT, CONTRAST = GRADE_CONTRAST, SAT = GRADE_SAT;
    const GAIN = GRADE_GAIN;
    const LIFT = GRADE_LIFT;
    fogGradeActive = true;

    // cbzLiftCut: how much of LIFT is taken away (0 = all of it stays, the
    // default every program reads). LIFT is a floor under black — black
    // reads as (5, 11, 20) — which is a look until there is nothing on screen
    // but black: the prison's blackout pushes it to 1 (CBZ.setBlackLevel).
    // cbzRod: 0..1, how far the eye has gone over to its rods (core/gfx.js, the
    // city's dark). Rods see no colour, so what is DARK on screen loses its
    // hue and leans to blue-grey, and whatever a lamp or a torch lights keeps
    // it: the colour comes back where the light is. 0 = the same floats as ever.
    const custom = [
      "uniform float cbzLiftCut;",
      "uniform float cbzRod;",
      "uniform float cbzCurve;",
      "uniform float cbzVib;",
      "uniform vec4 cbzGrade;",
      "vec3 CustomToneMapping( vec3 color ) {",
      // --- ACES, three's own (r128), its fit sliding to CURVE_DAY ---
      "  const mat3 CBZ_ACESIn = mat3(",
      "    0.59719, 0.07600, 0.02840,",
      "    0.35458, 0.90834, 0.13383,",
      "    0.04823, 0.01566, 0.83777 );",
      "  const mat3 CBZ_ACESOut = mat3(",
      "     1.60475, -0.10208, -0.00327,",
      "    -0.53108,  1.10813, -0.07276,",
      "    -0.07367, -0.00605,  1.07602 );",
      "  color *= toneMappingExposure / 0.6;",
      "  #ifndef CBZ_LOOK",
      "  if ( cbzVib > 0.0 ) {",
      "    float cbzMx = max( color.r, max( color.g, color.b ) ), cbzMn = min( color.r, min( color.g, color.b ) );",
      "    color = max( mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, 1.0 + cbzVib * cbzMn / max( cbzMx, 1e-4 ) ), vec3( 0.0 ) );",
      "  }",
      "  #endif",
      "  color = CBZ_ACESIn * color;",
      "  vec3 cbzA = mix( " + glslV(CURVE.slice(0, 3)) + ", " + glslV(CURVE_DAY.slice(0, 3)) + ", cbzCurve );",
      "  vec2 cbzB = mix( " + glslV(CURVE.slice(3)) + ", " + glslV(CURVE_DAY.slice(3)) + ", cbzCurve );",
      "  color = ( color * ( color + cbzA.x ) - cbzA.y ) / ( color * ( cbzA.z * color + cbzB.x ) + cbzB.y );",
      "  color = CBZ_ACESOut * color;",
      "  color = saturate( color );",
      // --- the grade ---
      "  color = pow( max( color / " + glslF(PIVOT) + ", vec3( 1e-5 ) ), vec3( " + glslF(CONTRAST) + " ) ) * " + glslF(PIVOT) + ";",
      "  float cbzLum = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );",
      "  color = mix( vec3( cbzLum ), color, " + glslF(SAT) + " + cbzGrade.w );",
      "  color = mix( color, cbzLum * vec3( 0.86, 1.0, 1.22 ), cbzRod * ( 1.0 - smoothstep( 0.004, 0.055, cbzLum ) ) );",
      "  color *= vec3( 1.0 ) + cbzGrade.xyz;",
      "  color = color * vec3( " + GAIN.map(function (v) { return glslF(v); }).join(", ") + " )",
      "        + vec3( " + LIFT.map(function (v) { return glslF(v); }).join(", ") + " ) * ( 1.0 - cbzLiftCut );",
      // 1-LSB interleaved gradient noise dithering (eliminates 8-bit sky/fog banding
      // without lifting pure black on blackout frames). It is added to linear
      // light and the sRGB encode comes after: one step of the screen is 1/13 of
      // that at black and 2.3 times it at white, which is what the fraction follows
      "  float cbzIgn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );",
      "  color += ( cbzIgn - 0.5 ) * ( 1.0 / 255.0 ) * ( 0.077 + 3.43 * cbzLum / ( cbzLum + 0.56 ) );",
      "  return saturate( color );",
      "}",
    ].join("\n");

    THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(STUB, custom);
    toneMode = THREE.CustomToneMapping;
  })();

  /* ---------------- 1a. the sun's map ends softly -----------------------
     Beyond its box nothing is in shadow, and the shadow of a house was cut
     through along a straight line that walked with you. In the outer eighth of
     the box it thins to nothing. */
  (function shadowEdge() {
    const SC = THREE.ShaderChunk; if (!SC || typeof SC.shadowmap_pars_fragment !== "string") return;
    const end = "\n\t\t\t}\n\t\t\treturn mix( 1.0, shadow, shadowIntensity );", s = SC.shadowmap_pars_fragment;
    if (s.indexOf(end) < 0) return;
    SC.shadowmap_pars_fragment = s.split(end).join("\n\t\t\t\tvec2 cbzRim = abs( shadowCoord.xy - 0.5 );\n\t\t\t\tshadow = mix( shadow, 1.0, smoothstep( 0.44, 0.498, max( cbzRim.x, cbzRim.y ) ) );" + end);
  })();

  /* ---------------- 1b. what the eye can still make out up close --------
     The city's night (core/lights.js) is allowed to be black: starlight on
     grass is under one step of an 8-bit screen. An eye in that dark still
     makes out its own hands, the body it belongs to and the ground a few
     steps ahead, and nothing past that. A hemisphere light cannot say
     "near": raised far enough to walk by, it lifts the whole field to one
     flat grey, which is the wash this replaces. So every lit surface takes a
     little light that dies with its distance from the eye:
       cbzEye.rgb  irradiance at the eye     cbzEye.w  how much of the noon
                                             environment's 10% night floor is
                                             taken away (core/gfx.js)
       cbzEyeR.xy  the distance it starts to fall at, and is gone by (m)
     Shaped by how squarely the surface faces the eye, so a body has form, and
     evened over albedo, so pale sand does not glow where asphalt is only just
     readable. In a lit room the same term is the room's own light, warm and
     ending at the room, so the street through its window stays black.
     No light object, no slot of core/lightpin.js's budget, no program
     variant: a chunk edited once at load, fed by programUniforms (CBZ.
     setNightEye). All zeros = nothing is added, in every other mode. */
  CBZ.LAMP_DECAY = { hood: 2.1, dip: 3.2 };       // (read by the city's night only: installNightEye below)
  (function installNightEye() {
    const SC = THREE.ShaderChunk;
    if (!SC || typeof SC.lights_pars_begin !== "string" || typeof SC.lights_fragment_begin !== "string") return;
    if (SC.lights_fragment_begin.indexOf("vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );") < 0) return;
    /* WHAT A LAMP DOES TO A ROAD. Headlights sit 0.7 m off the ground: at 25 m
       they strike the asphalt at under two degrees, and a matte (Lambert)
       surface gives back the cosine of that, 3% of the light. So a car's lamps
       lit a crash cushion forty metres off bright yellow and the road to it
       not at all. A real road is rough: every grain and pit has a face turned
       to the lamp, and an eye that sits near the lamp (at the wheel, behind a
       torch) sees exactly those faces. For the spot lights of the city's night:
         cbzEyeR.z  0..1, how much of the cosine is forgiven (light x
                    cos^(1-z) instead of x cos)
         cbzEyeR.w  how much harder a PALE surface throws it straight back
                    (lane paint, signs, crash cushions, a number plate: 0.85 and
                    up; sand and skin are not): the glass beads and prisms of
                    anything made to be seen at night
       Both 0 = the cosine law as ever, to the last bit.
       THE GRAIN. Forgiving the cosine of the BUMPED normal turned a road into
       crumpled foil: at two degrees half the aggregate faces away from the lamp
       (cosine 0, black) and the other half was raised to nearly full light. So
       the light is the smooth ground's, and the grain is a ripple on it
       (cbzGrain): a third either way at the most, less as the lamp climbs
       (cosine 0.28 and up it is exactly the bump map's own shading), gone past
       forty-five metres.
       TWO LAMPS THAT DO NOT SHINE UP. A spot or point light has no hood, so a
       car behind you lit the whole street to its roofs and a street lamp lit
       the storeys above itself. The light says which it is by its decay (a
       number no other light in the game uses, CBZ.LAMP_DECAY):
         dip   a car's lamps: full a metre over the lamp at ten metres, gone by
               two (the cut-off you see climb a wall as a car comes at it)
         hood  a street lamp: full on the ground and the shop front, gone by the
               second floor
       THE ROOM YOU ARE IN (cbzRoomA/B/C, CBZ.setRoomLight). At night a lit room
       was lit by what its walls gave off, and only city/fitout.js's walls give
       anything off: an airport's gate hall, 175 m of it under two hundred
       ceiling lights, was a night sky with lamps in it, because its builder's
       ceiling, walls and floor are plain surfaces. The light a building's
       ceiling throws is now said once, for the box you stand in: everything
       between those walls takes it, whoever built it, and nothing outside does.
       Strongest on what faces up, least on the ceiling itself. Not on top of
       the eye's own near light (the larger of the two), and not on a surface
       that already gives off its room's light (CBZ_SELF_LIT). The outer side of
       the outer wall is not the room's either: what looks out of the box within
       half a metre of its edge (a closed door, its frame, the pane over it) has
       the street's light and nothing else.
       THE NEAREST BIG FIRE (cbzFlameA/C, CBZ.setFlameLight, city/flare.js): one
       light far too large for a lamp, in the same place and for the same reason.
       It goes round the corner of a face a little (a flame is metres across).
       A FACE AT NIGHT IS NOT A PAIR OF EYES. Under one and the same light the
       white of an eye gave back nine times what dark skin does (a sclera of 0.9,
       skin of 0.1; it sits in a socket under a lid and is nearer 0.5), and by day
       the film curve hid it. Between two lamps, where the near light above is off,
       the skin went to black and the whites stayed: Kim and Mabel, downtown at
       22:48. So at night, for people only (CBZ_LOOK) and within a dozen metres of
       the lens, what the eye can make out in a black field it can make out here
       too: a little light with no source, evened harder over the tone of the skin
       than the ground's, so that dark skin gets most of it and a fair one hardly
       any. And whatever is wet (the only PHONG on a person: the eyes) gives back
       what a real one does. By day nothing of this is there. */
    SC.lights_pars_begin = [
      "uniform vec4 cbzEye;", "uniform vec4 cbzEyeR;",
      "uniform float cbzSkyTwice;",       // 0..1, how much of the baked sky's diffuse half is left out (core/gfx.js envFollowsSky)
      "uniform vec4 cbzRoomA;", "uniform vec4 cbzRoomB;", "uniform vec4 cbzRoomC;",       // middle x z and heading cos sin; half sizes, floor, lid; light, soft edge m
      "uniform vec4 cbzRoomD;", "uniform vec4 cbzRoomE;", "uniform vec4 cbzRoomG;", "uniform vec4 cbzRoomH;",       // two more he looks into from the street (the same light and edge)
      "uniform vec4 cbzFlameA;", "uniform vec4 cbzFlameC;",       // where, and how far it reaches; its light
      "vec3 cbzFlame( const in vec3 view, const in vec3 n ) {",
      "  vec3 v = ( viewMatrix * vec4( cbzFlameA.xyz, 1.0 ) ).xyz - view;",
      "  float d = length( v ), t = max( 0.0, 1.0 - d / cbzFlameA.w );",
      "  return cbzFlameC.rgb * t * t * clamp( ( dot( n, v ) / max( d, 0.01 ) + 0.15 ) / 1.15, 0.0, 1.0 );",
      "}",
      "vec3 cbzRoom( const in vec3 view, const in vec3 n, const in vec4 A, const in vec4 B ) {",
      "  vec3 w = ( view - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );",
      "  vec2 d = w.xz - A.xy, m = ( n * mat3( viewMatrix ) ).xz;",
      "  d = vec2( d.x * A.z - d.y * A.w, d.x * A.w + d.y * A.z );",
      "  m = vec2( m.x * A.z - m.y * A.w, m.x * A.w + m.y * A.z ) * sign( d );",
      "  d = abs( d ) - B.xy;",
      "  m = smoothstep( 0.35, 0.75, m ) * smoothstep( - 0.50, - 0.42, d ) * step( cbzRoomC.w, 0.5 );",       // what faces the street: a door leaf, its frame, a pane
      "  float o = max( max( d.x, d.y ), max( B.z - w.y, w.y - B.w ) ), up = dot( n, viewMatrix[ 1 ].xyz );",
      "  return cbzRoomC.rgb * ( 1.0 - max( m.x, m.y ) ) * ( 1.0 - smoothstep( 0.0, cbzRoomC.w, o ) ) * ( 0.80 + ( up > 0.0 ? 0.20 : 0.17 ) * up );",
      "}",
      "float cbzLampOn( const in float nl, const in float lv, const in vec3 alb ) {",
      "  float k = clamp( nl, 0.0, 1.0 );",
      "  float back = max( lv, 0.0 ); back *= back; back *= back; back *= back; back *= back; back *= back;",      // ^32: within ~15 degrees of the lamp
      "  return pow( max( k, 0.004 ), - cbzEyeR.z ) * smoothstep( 0.0, 0.010, nl ) * ( 1.0 + cbzEyeR.w * back * smoothstep( 0.80, 0.90, max( alb.r, max( alb.g, alb.b ) ) ) );",
      "}",
      "float cbzGrain( const in float bump, const in float nl, const in float dist ) {",
      "  return 1.0 + clamp( ( bump - nl ) / max( nl, 0.28 ), - 0.34, 0.34 ) * ( 1.0 - smoothstep( 14.0, 45.0, dist ) );",
      "}",
      // a reflector has no rim: its light thins to nothing. Three's cone ends in
      // one smoothstep, and forgiving the cosine lifted the tail of it to a
      // knife edge on the ground; cubed, it is a hot middle in a long skirt
      "float cbzSkirt( const in float t ) { return t * t; }", "",
    ].join("\n") + SC.lights_pars_begin;
    // (viewMatrix's second column is the world's up, seen from the lens; a light's
    // direction runs from the surface to the lamp, so this is the sine of how high
    // the lamp stands over the spot it lights)
    const RISE = "dot( directLight.direction, viewMatrix[ 1 ].xyz )";
    const SPOT = "getSpotLightInfo( spotLight, geometryPosition, directLight );", POINT = "getPointLightInfo( pointLight, geometryPosition, directLight );";
    const REST = "RE_Direct( directLight, geometryPosition, geometryNormal,";
    const at = SC.lights_fragment_begin.indexOf(SPOT), end = at < 0 ? -1 : SC.lights_fragment_begin.indexOf(REST, at);
    if (end >= 0) {
      const src = SC.lights_fragment_begin;
      SC.lights_fragment_begin = src.slice(0, at).replace("SpotLight spotLight;", "SpotLight spotLight;\n\tvec3 cbzSpotN;\n\tfloat cbzSpotL;")
        .replace(POINT, POINT + "\n\t\tif ( cbzEyeR.z > 0.0 && pointLight.decay > 2.05 && pointLight.decay < 2.15 ) directLight.color *= smoothstep( 0.18, 0.56, " + RISE + " );") + SPOT + [
        "",
        "\t\tcbzSpotN = geometryNormal;",
        "\t\tif ( cbzEyeR.z > 0.0 ) {",
        "\t\t\tcbzSpotN = nonPerturbedNormal;",
        "\t\t\tcbzSpotL = dot( cbzSpotN, directLight.direction );",
        "\t\t\tdirectLight.color *= cbzLampOn( cbzSpotL, dot( geometryViewDir, directLight.direction ), material.diffuseColor ) * cbzGrain( dot( geometryNormal, directLight.direction ), cbzSpotL, length( vViewPosition ) );",
        "\t\t\tdirectLight.color *= cbzSkirt( smoothstep( spotLight.coneCos, spotLight.penumbraCos, dot( directLight.direction, spotLight.direction ) ) );",
        "\t\t\tif ( spotLight.decay > 3.05 && spotLight.decay < 3.25 ) directLight.color *= smoothstep( - 0.20, - 0.10, " + RISE + " );",
        "\t\t}",
      ].join("\n") + src.slice(at + SPOT.length, end) + "RE_Direct( directLight, geometryPosition, cbzSpotN," + src.slice(end + REST.length);
    }
    SC.lights_fragment_begin = "#if defined( CBZ_LOOK ) && defined( PHONG )\n\tmaterial.diffuseColor *= 1.0 - 0.49 * cbzEyeR.z;\n\tmaterial.specularColor *= 1.0 - 0.60 * cbzEyeR.z;\n#endif\n" + SC.lights_fragment_begin + [
      "",
      "#if defined( RE_IndirectDiffuse )",
      "  vec3 cbzNear = vec3( 0.0 );",
      "  if ( cbzEyeR.y > 0.0 ) {",
      "    float cbzEyeK = 1.0 - smoothstep( cbzEyeR.x, cbzEyeR.y, length( vViewPosition ) );",
      "    cbzEyeK *= 0.55 + 0.45 * saturate( dot( geometryNormal, geometryViewDir ) );",
      "    cbzEyeK *= 0.40 / ( 0.12 + dot( material.diffuseColor, vec3( 0.2126, 0.7152, 0.0722 ) ) );",
      "    cbzNear = cbzEye.rgb * cbzEyeK;",
      "  }",
      "  #ifdef CBZ_LOOK",
      "  if ( cbzEyeR.z > 0.0 ) {",
      "    float cbzFaceK = cbzEyeR.z * ( 1.0 - smoothstep( 6.0, 14.0, length( vViewPosition ) ) );",
      "    cbzFaceK *= 0.55 + 0.45 * saturate( dot( geometryNormal, geometryViewDir ) );",
      "    cbzFaceK *= 0.20 / ( 0.04 + dot( material.diffuseColor, vec3( 0.2126, 0.7152, 0.0722 ) ) );",
      "    cbzNear = max( cbzNear, vec3( 1.02, 1.0, 1.04 ) * cbzFaceK );",
      "  }",
      "  #endif",
      "  #ifndef CBZ_SELF_LIT",
      "  if ( cbzRoomC.w > 0.0 ) {",
      "    cbzNear = max( cbzNear, cbzRoom( - vViewPosition, geometryNormal, cbzRoomA, cbzRoomB ) );",
      "    if ( cbzRoomE.x > 0.0 ) cbzNear = max( cbzNear, cbzRoom( - vViewPosition, geometryNormal, cbzRoomD, cbzRoomE ) );",
      "    if ( cbzRoomH.x > 0.0 ) cbzNear = max( cbzNear, cbzRoom( - vViewPosition, geometryNormal, cbzRoomG, cbzRoomH ) );",
      "  }",
      "  #endif",
      "  if ( cbzFlameA.w > 0.0 ) cbzNear += cbzFlame( - vViewPosition, geometryNormal );",
      "  irradiance += cbzNear;",
      "#endif",
      "",
    ].join("\n");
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
      "  varying vec3 cbzFogV;\n#endif\n";
    THREE.ShaderChunk.fog_vertex = vtx +
      "\n#ifdef USE_FOG\n" +
      // HOW FAR AWAY it is, not how far ahead (three's own -mvPosition.z). By depth the haze on one and the same hill grew and shrank
      // as you turned your head, and viewscope.js, which leaves things out by their real distance, took them away at the edge of the
      // picture before the haze had closed over them.
      "  vFogDepth = length( mvPosition.xyz );\n" +
      "  float cbzRelY = dot( mvPosition.xyz, viewMatrix[1].xyz );\n" +
      "  cbzFogY = " + CAM_Y + " + cbzRelY;\n" +
      "  cbzFogRaw = vFogDepth;\n" +
      // A DISTANCE IS NOT A STRAIGHT LINE BETWEEN THREE CORNERS. The length was taken at the corners and carried across: in the
      // middle of an airfield's lawn, one shape a kilometre long, the ground at your feet was as far off as its corners, and
      // white with haze (Eli's airport, 2026-12-24; only where the fog ends nearer than the corners, so one run had it and the
      // next had not). The place is carried across, and the length is taken in every point.
      "  cbzFogV = mvPosition.xyz;\n" +
      "#endif\n";
    THREE.ShaderChunk.fog_pars_fragment = parsF +
      "\n#ifdef USE_FOG\n  varying float cbzFogY;\n  varying float cbzFogRaw;\n" +
       "  varying vec3 cbzFogV;\n  uniform float cbzUwAniso;\n  uniform float cbzUwSil;\n  uniform vec4 cbzUwLit;\n  uniform vec4 cbzFarAir;\n  uniform vec4 cbzFogU;\n  uniform vec4 cbzSunAir;\n  uniform vec4 cbzSunDir;\n  uniform float cbzCityAir;\n#endif\n";

    const H = Math.max(1, +CBZ.CONFIG.RENDER_FOG_HEIGHT || 110);
    fogHeightH = H;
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
      // (what a builder has done to its own vFogDepth is a factor on it, and stays one; a shader that fills in vFogDepth by hand keeps it)
      "  float cbzFogLen = cbzFogRaw > 1e-3 ? length( cbzFogV ) : cbzFogRaw;",
      "  float cbzFogUp = dot( cbzFogV, viewMatrix[1].xyz ) / max( cbzFogLen, 1e-4 );",
      "  float cbzFogD = vFogDepth * ( cbzFogRaw > 1e-3 ? cbzFogLen / cbzFogRaw : 1.0 ) * max( 0.30,",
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
      "  #ifdef FOG_EXP2",
      "  const float cbzTailOn = 0.0;",
      "  #else",
      "  float cbzTailOn = ( cbzFarAir.y > 0.0 && fogFar >= 2000.0 ) ? 1.0 : 0.0;",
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
          "    float cbzMelt = smoothstep( 0.5 * cbzSatD, cbzSatD, cbzFogLen );",
          "  #else",
          "    float cbzMelt = smoothstep( mix( fogNear, fogFar, 0.5 ), fogFar, cbzFogLen );",
          "  #endif",
          "  float cbzAir = cbzFogU.w;",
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
    body.push("  if ( cbzTailOn > 0.5 ) cbzFogFactor = mix( cbzFogFactor, 1.0, smoothstep( cbzFarAir.z, cbzFarAir.w, cbzFogLen ) );");

    /* IN FRONTIER THE HAZE CLOSES AT ITS END, AT EVERY HEIGHT. The height term above keeps part of a thing's own colour for good:
       13 % of a chimney forty metres up, however far. In Gang City a far copy stands on behind it; here whatever is past the fog's
       end is left out (core/farcull.js, core/drawpack.js, the streamer), and a thing left out with an eighth of its colour is seen
       to go. By the fog's own distance: what has its fog scaled down (far houses, src/city/metro_fabric.js) keeps its air. */
    if (CBZ.FRONTIER) body.push("  #ifndef FOG_EXP2", "  cbzFogFactor = max( cbzFogFactor, smoothstep( 0.84 * fogFar, 0.995 * fogFar, cbzFogD ) );", "  #endif");
    /* THE LIGHT IN THE WATER, ON EVERYTHING IN IT. While the lens is under (cbzUwLit: the surface's height, a clock, how strong,
       how deep the eye is; z = 0 in every dry picture) the web that the waves throw runs over whatever stands there: a pile, a
       hull, a fish's back, a man's shoulders. It comes down the sun's slant, so on an upright side it runs in streaks. And what
       lies deeper than the eye has lost more light on the way down, red first. No pass, no picture, no material of its own: the
       lit kinds carry their place in the lens already (vViewPosition). The sea's bed has this from water_spec.js (CBZ_CAU). */
    body.push(
      "#if ( defined( LAMBERT ) || defined( PHONG ) || defined( STANDARD ) || defined( TOON ) ) && ! defined( CBZ_CAU )",
      "  if ( cbzUwLit.z > 0.0 ) {",
      "    vec3 cbzWp = ( -vViewPosition - viewMatrix[3].xyz ) * mat3( viewMatrix );",
      "    float cbzWd = cbzUwLit.x - cbzWp.y;",
      "    if ( cbzWd > 0.0 ) {",
      "      vec3 cbzWn = normalize( cross( dFdx( -vViewPosition ), dFdy( -vViewPosition ) ) ) * mat3( viewMatrix );",
      "      vec2 cbzWq = ( cbzWp.xz + cbzWp.y * vec2( 0.38, -0.27 ) ) * 1.32; float cbzWt = cbzUwLit.y;",
      "      float cbzWa = sin( cbzWq.x * 3.0 + cbzWq.y + cbzWt * 0.9 ) + sin( cbzWq.y * 3.0 - cbzWq.x * 2.0 - cbzWt * 1.1 ) + sin( cbzWq.x * 1.7 - cbzWq.y * 4.0 + cbzWt * 0.7 );",
      "      float cbzWb = sin( cbzWq.y * 2.0 - cbzWq.x * 4.0 + cbzWt * 0.8 ) + sin( cbzWq.x * 2.6 + cbzWq.y * 3.4 - cbzWt ) + sin( cbzWq.x - cbzWq.y * 2.7 + cbzWt * 1.3 );",
      "      float cbzWc = max( 0.0, 1.0 - sqrt( cbzWa * cbzWa + cbzWb * cbzWb ) * 0.42 ); cbzWc *= cbzWc;",
      "      float cbzWk = exp( -cbzWd * 0.13 ) * smoothstep( 0.05, 0.5, cbzWd ) * ( 1.0 - smoothstep( 12.0, 40.0, cbzFogRaw ) ) * clamp( 0.55 + 0.6 * cbzWn.y, 0.0, 1.0 );",
      "      gl_FragColor.rgb *= 1.0 + cbzUwLit.z * cbzWk * ( 1.15 * cbzWc - 0.14 );",
      "      gl_FragColor.rgb *= exp( -vec3( 0.040, 0.016, 0.009 ) * max( 0.0, cbzWd - cbzUwLit.w ) );",
      "    }",
      "  }",
      "#endif");
    if (wantGrade) {
      // Hoisted frame-constant fogColor tonemap + sRGB encode (cbzFogU.rgb)
      // avoids running a second ACES+grade+pow+sRGB per fogged pixel while
      // keeping `vec3 cbzFogCol` alias (read by frontier/land.js) and exact
      // linear fallback for non-tone-mapped render targets.
      body.push(
        "  #ifdef TONE_MAPPING",
        "    vec3 cbzFogCol = cbzFogU.rgb;",
        // THE HAZE TOWARD A LOW SUN IS LIT BY IT (CBZ.setDayPrint): cbzSunAir.rgb
        // is the colour of the air right under the sun, .w how much of it there is.
        // By the direction alone, and core/sky.js gives the dome's horizon the
        // very same mix, so the seam between the two stays exact all the way round.
        "    if ( cbzSunAir.w > 0.0 ) {",
        "      float cbzMu = max( dot( cbzFogV, mat3( viewMatrix ) * cbzSunDir.xyz ) / max( cbzFogLen, 1e-4 ), 0.0 ); cbzMu *= cbzMu;",
        "      cbzFogCol = mix( cbzFogCol, cbzSunAir.rgb, cbzMu * cbzMu * cbzSunAir.w );",
        "    }",
        "  #else",
        "    vec3 cbzFogCol = linearToOutputTexel( vec4( fogColor, 1.0 ) ).rgb;",
        "  #endif"
      );
    } else {
      body.push("  vec3 cbzFogCol = fogColor;");
    }
    // Street fog begins 54% of the way to the visibility limit. Until
    // then a facade six blocks away had the same contrast as one nearby.
    // Fill that gap in metres, independent of FOV, quality and draw range.
    // Scaled surfaces already carry terrain_overhaul's 7.5 km extinction
    // in linear light (metro fog scale .10 leaves .90 x 7500 = 6750).
    // Subtract its first-order contribution so the extra
    // veil falls to zero before the distant metro and hills take over.
    // The existing height coefficient clears a downward view from a plane.
    // Leave the final horizon mix last so it still joins the dome exactly.
    if (wantHeight) body.push(
      "#if defined( LAMBERT ) || defined( PHONG ) || defined( STANDARD ) || defined( TOON )",
      "  if ( cbzCityAir > 0.0 && cbzUwAniso == 0.0 && cbzUwLit.z == 0.0 && cbzFogLen > 45.0 ) {",
      "    float cbzPath = cbzFogLen - 45.0;",
      "    float cbzLongAir = max( cbzFogLen - cbzFogD, 0.0 ) / 6750.0;",
      "    float cbzVeil = max( 0.26 * cbzPath / ( cbzPath + 520.0 ) - cbzLongAir, 0.0 ) * cbzCityAir * cbzHaze;",
      "    float cbzAirLuma = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );",
      "    vec3 cbzAirTint = cbzFogCol * vec3( 0.73, 0.84, 0.98 );",
      "    gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( cbzAirLuma ), cbzVeil * 0.75 );",
      "    gl_FragColor.rgb = mix( gl_FragColor.rgb, cbzAirTint, cbzVeil );",
      "  }",
      "#endif"
    );
    body.push(
      "  float cbzFogF = clamp( cbzFogFactor, 0.0, 1.0 );",
      "  gl_FragColor.rgb = mix( gl_FragColor.rgb, cbzFogCol, cbzFogF );"
    );
    if (wantGrade) {
      body.push(
        "  #ifdef TONE_MAPPING",
        "    if ( cbzFogF > 0.02 ) {",
        "      float cbzIgnF = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );",
        "      gl_FragColor.rgb += ( cbzIgnF - 0.5 ) * ( 1.0 / 255.0 ) * cbzFogF;",
        "    }",
        "  #endif"
      );
    }
    body.push("#endif");
    THREE.ShaderChunk.fog_fragment = body.join("\n");
  })();

  // Honor legacy safe-boot tabs. Graphics recovery never creates one.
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
  if (CBZ.programBook) CBZ.programBook.attach(renderer);      // (core/programbook.js: last visit's programs)
  CBZ.canvas = renderer.domElement;
  // THE RENDER WALK SKIPS HIDDEN SUBTREES (core/matrixskip.js part 2,
  // STATIC_MATRIX_FREEZE). Installed HERE, before anything else wraps
  // render(), so it is the innermost wrapper: every visibility flip an outer
  // wrapper (lightpin, carinstances, profile) makes for a render is in place
  // before its scan.
  if (CBZ.walkPruneInstall) CBZ.walkPruneInstall(renderer);

  // The pushes below and the shadow gate write straight into WebGL
  // programs / WebGLShadowMap. Under ?gpu=webgpu (a WebGPURenderer: no
  // ShaderChunk fog, no programs list) they are no-ops until the node port
  // (docs/plan/three-r187.md).
  const WEBGL = !!renderer.isWebGLRenderer;

  /* programUniforms(names) -> push(v0, v1, ...) for one global look: `names`
     maps a GLSL uniform to how many of the pushed floats it takes (1, 4, or a
     list of vec4s: a multiple of 4; push.all(table, upTo) hands a whole table over
     and sends the lists only as far as they are filled: the smoke, systems/smokeair.js).
     Every uniform here defaults to 0 in GLSL and 0 means "off", so nothing is
     ever written until somebody wants it, and an unchanged value costs a compare.
     A NEW PROGRAM GETS THEM WHEN IT IS FIRST DRAWN WITH, and not before: to write into
     one is to ask for its uniforms, and that waits for the driver even when it has said
     that it is done. When the room's light changed after a tier had, 88 programs nobody had
     drawn with yet were asked in one frame: 677 ms (looks/r108/minute, city, 53.6 s). three
     says when it is about to (renderer.cbzFreshProgram, tools/three/build.mjs), and takes
     no more than two new ones into use a frame. */
  const looks = [];                                            // every look there is: { send, v, quiet() }
  function programUniforms(names) {
    const gl = renderer.getContext();
    const keys = Object.keys(names);
    let n = 0; for (const k of keys) n += names[k];
    const sent = new Float32Array(n), v = new Float32Array(n); let upTo = n;
    const send = function (p) {
      let m;
      try { m = p.getUniforms().map; } catch (e) { return false; }
      if (!m) return false;
      let o = 0, bound = false;
      for (const k of keys) {
        const u = m[k], w = names[k];
        if (u) {
          if (!bound) { gl.useProgram(p.program); bound = true; }
          if (w === 1) gl.uniform1f(u.addr, v[o]); else if (w === 4) gl.uniform4f(u.addr, v[o], v[o + 1], v[o + 2], v[o + 3]);
          else gl.uniform4fv(u.addr, v.subarray(o, o + Math.min(w, Math.max(4, upTo - o))));
        }
        o += w;
      }
      return bound;
    };
    looks.push({ send: send, quiet: function () { for (let i = 0; i < n; i++) if (v[i] !== 0) return false; return true; } });
    const out = function () {
      const list = renderer.info && renderer.info.programs;
      if (!list) return;
      let touched = false;
      for (let i = 0; i < list.length; i++) { const p = list[i]; if (p && p.program && p.cbzDrawn === true && send(p)) touched = true; }
      if (touched) { try { renderer.state.useProgram(null); } catch (e) {} }
      sent.set(v);
    };
    const push = function () {
      let same = true;
      for (let i = 0; i < n; i++) {
        const x = +arguments[i];
        v[i] = Number.isFinite(x) ? x : 0;
        if (v[i] !== sent[i]) same = false;
      }
      if (!same) out();
    };
    push.all = function (table, to) {
      let same = true; upTo = to || n;
      for (let i = 0; i < upTo; i++) { const x = table[i]; v[i] = x === x ? x : 0; if (v[i] !== sent[i]) same = false; }
      if (!same) out();
      upTo = n;
    };
    return push;
  }
  if (WEBGL) CBZ.programUniforms = programUniforms;
  if (WEBGL) renderer.cbzFreshProgram = function (p) {
    let touched = false;                                       // (a fresh program is born at 0)
    for (let i = 0; i < looks.length; i++) if (!looks[i].quiet() && looks[i].send(p)) touched = true;
    if (touched) renderer.state.useProgram(null);
  };
  const q = function (v, lo, hi, step) { v = +v; if (!Number.isFinite(v)) v = 0; v = v < lo ? lo : (v > hi ? hi : v); return Math.round(v / step) * step; };
  if (!WEBGL) {
    CBZ.setFogAniso = CBZ.setWaterLight = CBZ.setFarAir = CBZ.setBlackLevel = CBZ.setWorldLook = CBZ.setGrade = CBZ.setDrain = CBZ.setNightEye = CBZ.setRoomLight = CBZ.setFlameLight = CBZ.setSkyTwice = CBZ.setDayPrint = function () {};
  } else {
    // 0.65 keeps the look-up multiplier at or above 0.35, which is the clamp
    // Kd/c -> 1 needs; 2.5 is a downward range of 1/3.5 of the level one,
    // past anything the C0 anchors can ask for.
    const aniso = programUniforms({ cbzUwAniso: 1, cbzUwSil: 1 });
    // CBZ.setWaterLight(surface y, clock, strength, eye depth): world/water_underwater.js, while the lens is under; 0s when it is not
    const wet = programUniforms({ cbzUwLit: 4 });
    CBZ.setWaterLight = function (y, t, k, d) { if (k > 0) wet(y, t, k, d); else wet(0, 0, 0, 0); };
    CBZ.setFogAniso = function (a, sil) { aniso(q(a, 0, 0.65, 0.01), q(sil, 0, 2.5, 0.01)); };

    /* CBZ.setFarAir(a, L, d0, d1) — the open-sea air (installFog's cbzFarAir).
       world/archipelago.js calls it every frame while The Isles are up and
       CBZ.setFarAir(0) when they come down. */
    const farAir = programUniforms({ cbzFarAir: 4 });
    CBZ.setFarAir = function (a, L, d0, d1) { if (+L > 0) farAir(a, L, d0, d1); else farAir(0, 0, 0, 0); };

    /* CBZ.setNightEye(r, g, b, r0, r1, envCut, rod, rough, back) — the eye in
       the dark (installNightEye above, the rods in installToneMap) and what a
       lamp does to a rough or a pale surface (cbzLampOn). core/gfx.js calls it
       every frame: the city's night, or all zeros. Steps are coarse on
       purpose: each new value is written into every program there is. */
    const eye = programUniforms({ cbzEye: 4, cbzEyeR: 4, cbzRod: 1 });
    const stepE = CBZ.isMobileDevice ? 0.02 : 0.01;
    let curRod = 0, curLiftCut = 0;
    CBZ.setNightEye = function (r, g, b, r0, r1, envCut, rod, rough, back) {
      curRod = q(rod, 0, 1, 0.05);
      eye(q(r, 0, 4, stepE), q(g, 0, 4, stepE), q(b, 0, 4, stepE), q(envCut, 0, 1, 0.1),
        q(r0, 0, 60, 0.5), q(r1, 0, 60, 0.5), q(rough, 0, 0.9, 0.05), q(back, 0, 8, 0.25), curRod);
    };

    /* CBZ.setRoomLight(box, r, g, b) — the light under the ceiling of the
       building you stand in at night (installNightEye). box = { cx, cz, c, s,
       hx, hz, y0, y1, soft }, or null for none. core/gfx.js is its one caller. */
    const room = programUniforms({ cbzRoomA: 4, cbzRoomB: 4, cbzRoomC: 4 }), rooms2 = programUniforms({ cbzRoomD: 4, cbzRoomE: 4, cbzRoomG: 4, cbzRoomH: 4 });
    const box8 = function (b, at) { at.length = 0; if (b) at.push(q(b.cx, -1e5, 1e5, 0.1), q(b.cz, -1e5, 1e5, 0.1), b.c, b.s, q(b.hx, 0, 1e4, 0.1), q(b.hz, 0, 1e4, 0.1), q(b.y0, -1e4, 1e4, 0.1), q(b.y1, -1e4, 1e4, 0.1)); else at.push(0, 0, 1, 0, 0, 0, 0, 0); return at; }, B2 = [], B3 = [];
    CBZ.setRoomLight = function (b, r, g, bl, more) {                 // more: two boxes besides (the shops he looks into from the street)
      const on = !!b && r + g + bl > 0.02, x = box8(on && more ? more[0] : null, B2), y = box8(on && more ? more[1] : null, B3);
      rooms2(x[0], x[1], x[2], x[3], x[4], x[5], x[6], x[7], y[0], y[1], y[2], y[3], y[4], y[5], y[6], y[7]);
      if (!on) { room(0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0); return; }
      room(q(b.cx, -1e5, 1e5, 0.1), q(b.cz, -1e5, 1e5, 0.1), b.c, b.s, q(b.hx, 0, 1e4, 0.1), q(b.hz, 0, 1e4, 0.1), q(b.y0, -1e4, 1e4, 0.1), q(b.y1, -1e4, 1e4, 0.1),
        q(r, 0, 4, 0.05), q(g, 0, 4, 0.05), q(bl, 0, 4, 0.05), Math.max(0.05, b.soft || 0));
    };

    /* CBZ.setFlameLight(x, y, z, reach, r, g, b) — the nearest big fire
       (installNightEye). city/flare.js is its one caller; reach 0 is none. */
    const flame = programUniforms({ cbzFlameA: 4, cbzFlameC: 4 });
    CBZ.setFlameLight = function (x, y, z, w, r, g, b) { flame(q(x, -1e5, 1e5, 0.1), q(y, -1e4, 1e4, 0.1), q(z, -1e5, 1e5, 0.1), q(w, 0, 1e3, 0.5), q(r, 0, 8, 0.08), q(g, 0, 8, 0.04), q(b, 0, 8, 0.02), 0); };

    /* CBZ.setSkyTwice(k) — how much of the baked sky's DIFFUSE light is left out of
       every Standard surface, 0..1: the hemisphere gives that light already
       (core/lights.js cityDay, its one caller). 0 at night, in rooms, in other modes. */
    // The same daylight update carries the clear-sky share. No separate
    // walk of the program list, even while the weather is changing.
    const twice = programUniforms({ cbzSkyTwice: 1, cbzCityAir: 1 });
    CBZ.setSkyTwice = function (k, clear) {
      const dry = CBZ.CONFIG.AERIAL_HAZE_V1 !== false && !CBZ.cityCameraSubmerged?.();
      twice(q(k, 0, 1, 0.11), dry ? q(clear, 0, 1, 0.05) : 0);
    };

    /* CBZ.setBlackLevel(k) — the film grade's lifted black (installToneMap's
       LIFT), taken away by k, 0..1. core/gfx.js is its one caller, every
       frame: the prison blackout's sky cut (CBZ.skyCut, systems/
       prisonnight.js) or what the city's dark takes, 0 anywhere else. */
    const black = programUniforms({ cbzLiftCut: 1 });
    CBZ.setBlackLevel = function (k) { curLiftCut = q(k, 0, 1, 0.05); black(curLiftCut); };

    /* CBZ.setWorldLook(k) — 1 runs every LIT surface's colour through the
       look curve bodies already use (world/materials.js cbzLook), so a wall
       authored cream shows cream instead of clipping to paper white. The
       disaster game turns it on (modes/survival.js); 0 everywhere else. */
    const look = programUniforms({ cbzWorldLook: 1 });
    CBZ.setWorldLook = function (k) { look(q(k, 0, 1, 0.05)); };

    /* CBZ.setGrade(r, g, b, sat) — the disaster's own print: a gain per
       channel and a saturation, all as OFFSETS from 1 (0,0,0,0 = today). */
    const grade = programUniforms({ cbzGrade: 4 });
    let gR = 0, gG = 0, gB = 0, gS = 0, drain = 0, curSatOff = 0;
    const print = function () { curSatOff = q(gS - drain, -1, 1, 0.01); grade(gR, gG, gB, curSatOff); };
    CBZ.setGrade = function (r, g, b, sat) { gR = q(r, -0.6, 0.6, 0.01); gG = q(g, -0.6, 0.6, 0.01); gB = q(b, -0.6, 0.6, 0.01); gS = +sat || 0; print(); };
    // the colour going out of the world as you bleed (systems/eyes.js), 0..1: in the
    // print itself. A CSS filter on the canvas costs a phone a second full screen a frame.
    CBZ.setDrain = function (k) { drain = q(k, 0, 1, 0.1); print(); };

    /* CBZ.setDayPrint(curve, vib, low, dir, tint) — the daylight print
       (installToneMap's cbzCurve and cbzVib, 0..1 each) and the haze toward a
       low sun: `low` 0..1 how much, `dir` where the sun's disc stands, `tint`
       its light. core/gfx.js is its one caller, every frame; all zeros outside
       the city's day. */
    const day = programUniforms({ cbzCurve: 1, cbzVib: 1 });
    let curCurve = 0, curVib = 0, sunLow = 0;
    const sunDir = new THREE.Vector3(), sunTint = new THREE.Color(), curve5 = CURVE.slice();
    CBZ.setDayPrint = function (curve, vib, low, dir, tint) {
      curCurve = q(curve, 0, 1, 0.11); curVib = q(vib, 0, 1, 0.14);       // (five steps each, two counts of the screen at most)
      if (fogGradeActive) for (let i = 0; i < 5; i++) curve5[i] = CURVE[i] + (CURVE_DAY[i] - CURVE[i]) * curCurve;
      day(curCurve, curVib);
      sunLow = dir && tint ? q(low, 0, 1, 0.02) : 0;
      if (sunLow > 0) { sunDir.copy(dir); sunTint.copy(tint); }
    };

    // Frame-constant fog colour + aerial melt (cbzFogU), and the air under a low
    // sun (cbzSunAir, cbzSunDir): worked out here once, not in every point
    const fogU = programUniforms({ cbzFogU: 4, cbzSunAir: 4, cbzSunDir: 4 });
    const _fogCamPos = new THREE.Vector3(), _fogC = [0, 0, 0], _airC = [0, 0, 0];
    function linToSRGB(c) { return c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
    function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
    function smooth01(e0, e1, x) { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); }
    function fit(v) { return (v * (v + curve5[0]) - curve5[1]) / (v * (curve5[2] * v + curve5[3]) + curve5[4]); }
    // what the screen shows of a linear colour: installToneMap's function and the encode, number for number
    function shown(r, g, b, out) {
      const expScale = (renderer.toneMappingExposure || 1) / 0.6;
      r *= expScale; g *= expScale; b *= expScale;
      if (fogGradeActive && curVib > 0) {
        const l = r * 0.2126 + g * 0.7152 + b * 0.0722, s = 1 + curVib * Math.min(r, g, b) / Math.max(r, g, b, 1e-4);
        r = Math.max(0, l + (r - l) * s); g = Math.max(0, l + (g - l) * s); b = Math.max(0, l + (b - l) * s);
      }
      // ACES input matrix (column-major in GLSL mat3 -> row-dot here)
      const ar = fit(0.59719 * r + 0.35458 * g + 0.04823 * b), ag = fit(0.07600 * r + 0.90834 * g + 0.01566 * b), ab = fit(0.02840 * r + 0.13383 * g + 0.83777 * b);
      r = clamp01(1.60475 * ar - 0.53108 * ag - 0.07367 * ab);
      g = clamp01(-0.10208 * ar + 1.10813 * ag - 0.00605 * ab);
      b = clamp01(-0.00327 * ar - 0.07276 * ag + 1.07602 * ab);
      if (fogGradeActive) {
        r = Math.pow(Math.max(r / GRADE_PIVOT, 1e-5), GRADE_CONTRAST) * GRADE_PIVOT;
        g = Math.pow(Math.max(g / GRADE_PIVOT, 1e-5), GRADE_CONTRAST) * GRADE_PIVOT;
        b = Math.pow(Math.max(b / GRADE_PIVOT, 1e-5), GRADE_CONTRAST) * GRADE_PIVOT;
        const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
        const sat = GRADE_SAT + curSatOff;
        r = lum + (r - lum) * sat;
        g = lum + (g - lum) * sat;
        b = lum + (b - lum) * sat;
        const rodW = curRod * (1 - smooth01(0.004, 0.055, lum));
        if (rodW > 0) {
          r += (lum * 0.86 - r) * rodW;
          g += (lum * 1.00 - g) * rodW;
          b += (lum * 1.22 - b) * rodW;
        }
        r *= 1 + gR; g *= 1 + gG; b *= 1 + gB;
        const liftK = 1 - curLiftCut;
        r = clamp01(r * GRADE_GAIN[0] + GRADE_LIFT[0] * liftK);
        g = clamp01(g * GRADE_GAIN[1] + GRADE_LIFT[1] * liftK);
        b = clamp01(b * GRADE_GAIN[2] + GRADE_LIFT[2] * liftK);
      }
      out[0] = q(linToSRGB(r), 0, 1, 0.001); out[1] = q(linToSRGB(g), 0, 1, 0.001); out[2] = q(linToSRGB(b), 0, 1, 0.001);
      return out;
    }
    function updateFogUniform(scene, camera) {
      let camY = 0;
      if (camera) {
        if (camera.parent) { camera.getWorldPosition(_fogCamPos); camY = _fogCamPos.y; }
        else if (camera.position) camY = camera.position.y;
      }
      const air = q(1 - Math.exp(-Math.max(camY, 0) / (2 * fogHeightH)), 0, 1, 0.002);
      const f = scene && scene.fog;
      if (!f || !f.color) { fogU(0, 0, 0, air, 0, 0, 0, 0, 0, 0, 0, 0); return; }
      const F = shown(f.color.r, f.color.g, f.color.b, _fogC);
      if (sunLow > 0 && scene === CBZ.scene) {
        const A = shown(0.30 * f.color.r + 0.60 * sunTint.r, 0.30 * f.color.g + 0.60 * sunTint.g, 0.30 * f.color.b + 0.60 * sunTint.b, _airC);
        // (steps of 0.02: a new number is written into every program, and the sun takes ten seconds to go that far)
        fogU(F[0], F[1], F[2], air, q(A[0], 0, 1, 0.004), q(A[1], 0, 1, 0.004), q(A[2], 0, 1, 0.004), sunLow, q(sunDir.x, -1, 1, 0.02), q(sunDir.y, -1, 1, 0.02), q(sunDir.z, -1, 1, 0.02), 0);
      } else fogU(F[0], F[1], F[2], air, 0, 0, 0, 0, 0, 0, 0, 0);
    }
    const _origRenderFog = renderer.render.bind(renderer);
    renderer.render = function (scene, camera) {
      // A resolve has no fog shader. Sending zero here would cause two
      // walks of every compiled program per city frame.
      if (!scene?.userData?.cityOpticsPass) updateFogUniform(scene, camera);
      return _origRenderFog(scene, camera);
    };
  }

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
    const mpDesktop = !!(CBZ.net && CBZ.net.active && !mob);
    const lowGpu = !!CBZ.lowPowerGPU;
    const q = CBZ.qualityLevel != null ? CBZ.qualityLevel : 2;
    // 2) Light-space texel snapping is owned exclusively by core/lights.js
    // stabilizeShadow() at @94.5 (removing the competing world-X/Z snap here
    // fixes shadow edge shimmer and spurious sunMoved triggers).
    // 3) Static-world shadow caching + right-sized desktop cadence:
    const brN = CBZ.cityBreaches ? CBZ.cityBreaches.length : 0;
    const breachedNow = brN !== lastShadowBreachN;
    const cx = p && p.pos ? p.pos.x : 0, cz = p && p.pos ? p.pos.z : 0;
    const shiftThresh = mpDesktop ? 2.5 : 0.8;
    const playerShift = !Number.isFinite(lastShadowCamX) || Math.hypot(cx - lastShadowCamX, cz - lastShadowCamZ) > shiftThresh;
    const jumped = !Number.isFinite(lastShadowCamX) || Math.hypot(cx - lastShadowCamX, cz - lastShadowCamZ) > 12;
    let hz;
    if (CBZ.deviceClass === "phone") hz = moving ? 3 : 1;
    else if (mob) hz = moving ? 6 : 1.5;
    else if (mpDesktop) hz = moving ? 4 : 0.5;
    else if (!lowGpu && q >= 4) hz = moving ? 8 : 1.5;
    else if (q >= 3) hz = moving ? 6 : 1.5;
    else hz = moving ? 5 : 1;
    const minGap = CBZ.deviceClass === "phone" ? 10 : (mpDesktop ? 8 : (q >= 3 ? 4 : 6));
    const interval = 1000 / hz;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!shadowForce && !breachedNow && !jumped && (now - lastShadowMs < interval || (shadowFrame - lastShadowFrame) < minGap)) return;
    const sunPos = CBZ.sun.position;
    const sunT = CBZ.sun.target && CBZ.sun.target.position;
    const sunRelX = sunT ? sunPos.x - sunT.x : sunPos.x;
    const sunRelY = sunT ? sunPos.y - sunT.y : sunPos.y;
    const sunRelZ = sunT ? sunPos.z - sunT.z : sunPos.z;
    const sunAng = Number.isFinite(CBZ.sunAngle) ? CBZ.sunAngle : 0;
    const dsx = sunRelX - lastShadowSunX, dsy = sunRelY - lastShadowSunY, dsz = sunRelZ - lastShadowSunZ;
    const sunMoved = !Number.isFinite(lastShadowSunX) ||
      (dsx * dsx + dsy * dsy + dsz * dsz) > 0.5625 ||
      Math.abs(sunAng - lastShadowSunAng) > 0.005;
    if (!moving && !playerShift && !breachedNow && !shadowForce && !shadowDirty && !sunMoved) return;
    if (shadowForce || breachedNow || shadowDirty || playerShift || sunMoved || now - lastShadowMs >= interval) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
      shadowForce = false;
      lastShadowMs = now;
      lastShadowFrame = shadowFrame;
      lastShadowSunX = sunRelX; lastShadowSunY = sunRelY; lastShadowSunZ = sunRelZ;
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
  function onScreenShadowPassOnly() {
    const sm = renderer.shadowMap, pass = sm.render;
    sm.render = function (lights, scene, camera) {
      // The player's main colour pass can also target a screen buffer
      // with a depth texture. Mirrors and feeds still wait for that pass.
      const rt = renderer.getRenderTarget();
      if (!sm.autoUpdate && rt && !rt.cityOpticsMain) return;
      return pass.call(this, lights, scene, camera);
    };
  }
  if (WEBGL) {
    onScreenShadowPassOnly();
    // Three replaces shadowMap when the context returns.
    renderer.domElement.addEventListener("webglcontextrestored", onScreenShadowPassOnly);
  }

  /* A PHONE THAT IS TURNED SAYS ITS WIDTH TWICE. Safari sends "resize" while innerWidth is still the glass without the two
     strips at the notch (750 of 874), and says nothing when it becomes the whole of it: the picture stayed that narrow, with
     a dark bar at its right, until the phone was turned again (Eli, Dec 23, over the sea in a B-2). Whoever listens to
     "resize" hears it once more as soon as the size is another than the one it was told with. */
  let toldW = innerWidth, toldH = innerHeight;
  const sizeAgain = () => { if (innerWidth !== toldW || innerHeight !== toldH) dispatchEvent(new Event("resize")); };
  setInterval(sizeAgain, 350);
  if (window.visualViewport) visualViewport.addEventListener("resize", sizeAgain);
  addEventListener("resize", () => {
    toldW = innerWidth; toldH = innerHeight;
    CBZ.camera.aspect = innerWidth / innerHeight;
    CBZ.camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    if (CBZ.refreshRenderScale) CBZ.refreshRenderScale();
  });
})();
