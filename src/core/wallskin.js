/* ============================================================
   core/wallskin.js — WHAT A WALL IS MADE OF, SEEN FROM TWO METRES AND FROM TWO HUNDRED.

   A building's walls and trim are flat-coloured boxes, merged per tile and per building (core/batch.js), and a merged mesh can
   wear no picture: its uvs are each box's own. So the material is worked out in the shader from where a point stands, in
   metres: bricks of 215 x 65 mm in 10 mm joints, ashlar in courses, boards and tie holes in concrete, butt joints in a band of
   cast stone; then what weather does to it: rain streaks, soot, splash at the foot. No picture is stretched over anything, and
   it costs no draw: the same meshes, one more program.

   THE KIND travels with the corners. Four bits: the lowest bit of the 8-bit r and g a merged corner has anyway and the two
   lowest of its b (a level or three of 255, which nobody sees). A mesh that is not merged says it by its material (mat()).
   The fourth is LIT: a tower's crown, washed by floodlights after dark (add it to a kind).

     CBZ.wallSkin.KIND                    names -> numbers
     CBZ.wallSkin.mat(hex, kind, vc)      a Lambert of that colour and kind (shared; vc: it has a colour attribute)
     CBZ.wallSkin.wear(material)          a merged material reads the kind from its corners
     CBZ.wallSkin.kindOf(material)        0: nothing
     CBZ.wallSkin.night(n)                0..1: the floodlights

   EVERY PATTERN GOES TO ITS OWN MEAN, not to noise: a joint is a box filter over the pixel's own footprint, a brick's tone fades
   as bricks go under two pixels, and bricks are darkened by what their joints add. Past FAR metres nothing is left but the
   paint, which is what the building's far copy wears.
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  const THREE = window.THREE;
  if (!THREE || !THREE.MeshLambertMaterial) return;
  if (CBZ.CONFIG && CBZ.CONFIG.WALL_SKIN == null) CBZ.CONFIG.WALL_SKIN = true;
  if (CBZ.CONFIG && CBZ.CONFIG.WALL_SKIN === false) return;

  const LIT = 8, NIGHT = { value: 0 }, WET = { value: 0 };
  CBZ.onAlways?.(92.1, () => { WET.value = CBZ.weather?.wetness || 0; });
  const KIND = { none: 0, brick: 1, ashlar: 2, concrete: 3, pier: 4, band: 5, metal: 6, render: 7 };
  const LOW = CBZ.deviceClass === "phone";
  const OWN = Object.prototype.hasOwnProperty;

  /* ONE SHEET OF NOISE, shared by every wall: r grain, g blotches (sampled long and thin it is the rain's streaks), b and a the
     slope of the grain, so a rough face costs no second reading. It repeats without a seam. */
  const N = 256;
  let sheet = null;
  function noise() {
    if (sheet) return sheet;
    const rnd = CBZ.seedStream ? CBZ.seedStream("wallskin") : (function () { let s = 7; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
    const layer = function (cells, out, amp) {
      const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = rnd();
      for (let y = 0; y < N; y++) {
        const fy = y / N * cells, y0 = Math.floor(fy), v = fy - y0, sv = v * v * (3 - 2 * v), a = y0 % cells * cells, b = (y0 + 1) % cells * cells;
        for (let x = 0; x < N; x++) {
          const fx = x / N * cells, x0 = Math.floor(fx), u = fx - x0, su = u * u * (3 - 2 * u), x1 = (x0 + 1) % cells, x2 = x0 % cells;
          out[y * N + x] += amp * ((g[a + x2] * (1 - su) + g[a + x1] * su) * (1 - sv) + (g[b + x2] * (1 - su) + g[b + x1] * su) * sv);
        }
      }
    };
    const even = function (a) {          // to the middle: a mean of one half, two deviations inside 0..1
      let m = 0, s = 0; for (const v of a) m += v; m /= a.length; for (const v of a) s += (v - m) * (v - m); s = Math.sqrt(s / a.length) || 1;
      for (let i = 0; i < a.length; i++) a[i] = Math.max(0, Math.min(1, 0.5 + (a[i] - m) / s * 0.22)); return a;
    };
    const G = new Float32Array(N * N), B = new Float32Array(N * N);
    layer(128, G, 0.6); layer(64, G, 0.5); layer(32, G, 0.3); even(G);
    layer(4, B, 1); layer(8, B, 0.6); layer(16, B, 0.35); layer(40, B, 0.2); even(B);
    const D = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, dx = G[y * N + (x + 1) % N] - G[y * N + (x + N - 1) % N], dy = G[(y + 1) % N * N + x] - G[(y + N - 1) % N * N + x];
      D[i * 4] = G[i] * 255; D[i * 4 + 1] = B[i] * 255; D[i * 4 + 2] = Math.max(0, Math.min(255, 127.5 + dx * 200)); D[i * 4 + 3] = Math.max(0, Math.min(255, 127.5 + dy * 200));
    }
    const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = LOW ? 1 : 4; t.name = "wall-noise"; t._shared = true; t.needsUpdate = true;
    return (sheet = t);
  }
  const TEX = { value: null };

  const V_HEAD = "varying vec3 vWkP;\nvarying vec3 vWkN;\nflat varying float vWkK;\nuniform float wkFix;\n";
  const V_BODY =
    "\n{\n#ifdef USE_INSTANCING\n  mat4 wkM = modelMatrix * instanceMatrix;\n#else\n  mat4 wkM = modelMatrix;\n#endif\n" +
    "  vWkP = ( wkM * vec4( transformed, 1.0 ) ).xyz;\n" +
    "  vWkN = normal;\n  vWkN.x /= max( dot( wkM[0].xyz, wkM[0].xyz ), 1e-9 ); vWkN.y /= max( dot( wkM[1].xyz, wkM[1].xyz ), 1e-9 ); vWkN.z /= max( dot( wkM[2].xyz, wkM[2].xyz ), 1e-9 );\n  vWkN = normalize( mat3( wkM ) * vWkN );\n" +
    "  vWkK = wkFix;\n#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\n" +
    "  if ( wkFix < 0.0 ) { vec3 wkB = mod( floor( color.rgb * 255.0 + 0.5 ), vec3( 2.0, 2.0, 4.0 ) ); vWkK = wkB.r + 2.0 * wkB.g + 4.0 * wkB.b; }\n#endif\n}\n";

  // joints(x, w, f): how much of a pixel f wide at x (a cell is 1 long, its joint the first w of it) is joint
  const F_HEAD = "varying vec3 vWkP;\nvarying vec3 vWkN;\nflat varying float vWkK;\nuniform sampler2D wkTex;\n" + (LOW ? "#define WK_LOW\n" : "") +
    "uniform float wkNight;\nuniform float wkWet;\nvec3 wkGlow = vec3( 0.0 );\nvec3 wkBump = vec3( 0.0 );\nfloat wkRough = 0.86;\nfloat wkMetal = 0.0;\n" +
    "float wkJoint( float x, float w, float f ) { f = max( f, 1e-4 ); float a = x - 0.5 * f; a -= floor( a ); float b = a + f; return clamp( ( floor( b ) * w + min( fract( b ), w ) - min( a, w ) ) / f, 0.0, 1.0 ); }\n" +
    "float wkHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1130 ) ); float q = dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y + q ) * ( p.x * 17.0 + q ) ); }\n" +
    // the two edges of a joint: the wall falls into it over e metres and comes out of it again (y metres into the cell, the joint its first j)
    "float wkEdge( float y, float len, float j, float e ) { float d = min( y, len - y ); return smoothstep( 0.0, e, d ) - smoothstep( 0.0, e, abs( y - j ) ); }\n" +
    "vec3 wkWall( vec3 base ) {\n" +
    "  int k = int( vWkK + 0.5 ); float dist = length( vViewPosition );\n" +
    // floodlights: from below, a pool each three metres
    "  if ( k > 7 ) { k -= 8; if ( wkNight > 0.0 ) { vec3 fn = normalize( vWkN ); float s = dot( vWkP.xz, vec2( fn.z, - fn.x ) ), pool = 0.5 + 0.5 * cos( s * 2.1 );\n" +
    "    wkGlow = ( base * 0.72 + 0.03 ) * vec3( 1.0, 0.80, 0.54 ) * wkNight * ( 0.55 + 0.45 * pool ) * ( fn.y > 0.5 ? 0.12 : fn.y < -0.5 ? 1.2 : 1.0 ) * ( 1.0 - 0.8 * smoothstep( 250.0, 420.0, dist ) ); } }\n" +
    "  if ( k == 0 ) return base;\n" +
    "  vec3 n = normalize( vWkN );\n" +
    "  bool flatOne = abs( n.y ) > 0.6;\n" +
    "  vec3 T = flatOne ? vec3( 1.0, 0.0, 0.0 ) : normalize( vec3( n.z, 0.0, - n.x ) ), B = flatOne ? vec3( 0.0, 0.0, 1.0 ) : vec3( 0.0, 1.0, 0.0 );\n" +
    "  vec2 p = vec2( dot( vWkP, T ), dot( vWkP, B ) );\n" +
    // (the footprint from what lies before the eye: a street six kilometres from the origin has no millimetres left in vWkP)
    "  vec3 dx = dFdx( vViewPosition ), dy = dFdy( vViewPosition ), vT = mat3( viewMatrix ) * T, vB = mat3( viewMatrix ) * B;\n" +
    "  vec2 fw = vec2( abs( dot( dx, vT ) ) + abs( dot( dy, vT ) ), abs( dot( dx, vB ) ) + abs( dot( dy, vB ) ) );\n" +
    "  float shut = 1.0 - smoothstep( 180.0, 320.0, dist );\n" +
    "  wkRough = k == 6 ? 0.42 : k == 1 ? 0.93 : k == 3 ? 0.9 : 0.84; wkMetal = k == 6 ? 0.55 : 0.0;\n" +
    "  if ( shut <= 0.0 ) return base;\n" +
    "  float lum = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) );\n" +
    "  vec3 c = base; vec2 slope = vec2( 0.0 );\n" +
    "  float nearJ = 1.0 - smoothstep( 0.002, 0.007, max( fw.x, fw.y ) );\n" +
    "  float wet = 0.0, rough = 0.0;\n" +
    "  vec4 blot = texture2D( wkTex, p * 0.037 );\n" +
    "  vec4 streak = texture2D( wkTex, vec2( p.x * 0.19, p.y * 0.017 ) + 0.37 ); float rain = streak.g;\n" +
    // On phones reuse the runoff and blotch maps for grain and slopes.
    "#ifndef WK_LOW\n  vec4 grain = texture2D( wkTex, p * 1.7 );\n#else\n  vec4 grain = 0.5 + (vec4(streak.r, blot.r, streak.b, blot.a) - 0.5) * 0.34;\n#endif\n" +
    "  if ( k == 1 && ! flatOne ) {\n" +
    // BRICK, stretcher bond: 215 x 65 mm in 10 mm of mortar
    "    float row = floor( p.y / 0.075 ), u = p.x / 0.225 + 0.5 * mod( row, 2.0 );\n" +
    "    vec2 f = fw / vec2( 0.225, 0.075 ), id = vec2( floor( u ), row );\n" +
    "    float see = 1.0 - smoothstep( 0.35, 0.8, max( f.x, f.y ) );\n" +
    "    float jh = mix( 0.1333, wkJoint( p.y / 0.075, 0.1333, f.y * 1.3 ), see ), jv = mix( 0.0444, wkJoint( u, 0.0444, f.x * 1.3 ), see ), j = jh + jv - jh * jv;\n" +
    "    float h = wkHash( id ), h2 = wkHash( id.yx + 7.3 );\n" +
    "    vec3 mortar = mix( vec3( 1.0, 0.92, 0.80 ) * clamp( 0.07 + lum * 1.15, 0.05, 0.36 ), base, 0.35 );\n" +
    "    vec3 br = max( ( base - 0.171 * mortar ) / 0.829, base * 0.45 );\n" +
    "    br *= 1.0 + see * ( ( h - 0.5 ) * 0.42 - step( 0.93, h2 ) * 0.34 + 0.02 ) * ( 1.0 - 0.55 * smoothstep( 0.15, 0.55, lum ) );\n" +
    "    br.r *= 1.0 + see * ( h2 - 0.5 ) * 0.16;\n" +
    "    br *= 0.90 + 0.20 * grain.r;\n" +
    "    float y = fract( p.y / 0.075 ) * 0.075, x = fract( u ) * 0.225;\n" +
    "    mortar *= 1.0 - nearJ * 0.45 * smoothstep( 0.002, 0.010, y ) * step( y, 0.0102 );\n" +      // (the brick above throws its shadow into the bed)
    "    c = mix( br, mortar, j );\n" +
    "    slope = nearJ * 0.9 * vec2( wkEdge( x, 0.225, 0.010, 0.0035 ) * ( 1.0 - jh ), wkEdge( y, 0.075, 0.010, 0.0035 ) );\n" +
    "    wkRough = mix(0.82 + 0.12*h, 0.98, j);\n" +
    "    wet = 0.16; rough = 0.55;\n" +
    "  } else if ( k == 2 && ! flatOne ) {\n" +
    // ASHLAR: courses of 0.42 m, blocks of 0.95, joints a finger-nail wide
    "    float row = floor( p.y / 0.42 ), u = p.x / 0.95 + 0.5 * mod( row, 2.0 );\n" +
    "    vec2 f = fw / vec2( 0.95, 0.42 ), id = vec2( floor( u ), row );\n" +
    "    float see = 1.0 - smoothstep( 0.4, 1.0, max( f.x, f.y ) ), h = wkHash( id ), h2 = wkHash( id.yx + 3.1 );\n" +
    "    float jh = wkJoint( p.y / 0.42, 0.0167, f.y ), jv = wkJoint( u, 0.0074, f.x ), j = max( jh, jv );\n" +
    "    c = base * ( 1.0 + see * ( h - 0.5 ) * 0.15 ) * mix( vec3( 1.0 ), vec3( 1.04, 1.0, 0.93 ), see * ( h2 - 0.3 ) );\n" +
    "    c *= ( 0.95 + 0.10 * grain.r ) * ( 1.0 - 0.52 * j );\n" +
    "    float y = fract( p.y / 0.42 ) * 0.42, x = fract( u ) * 0.95;\n" +
    "    slope = nearJ * 0.8 * vec2( wkEdge( x, 0.95, 0.007, 0.005 ), wkEdge( y, 0.42, 0.007, 0.005 ) );\n" +
    "    wkRough = mix(0.72 + 0.11*h, 0.95, j);\n" +
    "    wet = 0.24; rough = 0.35;\n" +
    "  } else if ( k == 3 && ! flatOne ) {\n" +
    // CONCRETE as it left the shutter: lifts of 1.2 m, boards of 0.15, four ties to a panel, air holes
    "    vec2 f = fw / vec2( 0.15, 1.2 ); float lift = floor( p.y / 1.2 ), bd = floor( p.x / 0.15 + wkHash( vec2( lift, 5.0 ) ) );\n" +
    "    float see = 1.0 - smoothstep( 0.5, 1.2, f.x );\n" +
    "    float jh = wkJoint( p.y / 1.2, 0.010, f.y ), jv = wkJoint( p.x / 0.15 + wkHash( vec2( lift, 5.0 ) ), 0.027, f.x ) * see;\n" +
    "    c = base * ( 1.0 + see * ( wkHash( vec2( bd, lift ) ) - 0.5 ) * 0.13 + ( wkHash( vec2( lift, floor( p.x / 2.4 ) ) ) - 0.5 ) * 0.09 );\n" +
    "    c *= ( 0.94 + 0.12 * grain.r ) * ( 1.0 - 0.42 * jh ) * ( 1.0 - 0.18 * jv );\n" +
    "    vec2 q = vec2( fract( p.x / 1.2 + 0.25 ) - 0.5, fract( p.y / 1.2 + 0.25 ) - 0.5 ) * 1.2; q = abs( abs( q ) - 0.3 );\n" +
    "    float r = length( q ), e = max( fw.x, fw.y ); c *= 1.0 - 0.6 * (1.0 - smoothstep( 0.012 - 0.2 * e, 0.016 + e, r )) * ( 1.0 - smoothstep( 0.012, 0.05, e ) );\n" +
    "    c *= 1.0 - nearJ * 0.35 * smoothstep( 0.80, 0.9, grain.r );\n" +
    "    slope = nearJ * vec2( 0.35 * wkEdge( fract( p.x / 0.15 + wkHash( vec2( lift, 5.0 ) ) ) * 0.15, 0.15, 0.004, 0.003 ), 0.8 * wkEdge( fract( p.y / 1.2 ) * 1.2, 1.2, 0.012, 0.006 ) );\n" +
    "    wet = 0.34; rough = 0.6;\n" +
    "  } else if ( k == 4 || k == 5 ) {\n" +
    // CAST AND CARVED STONE: a pier is laid in drums (its beds only), a band butted end to end
    "    float a = k == 4 ? p.y / 0.62 : p.x / 1.24, f = k == 4 ? fw.y / 0.62 : fw.x / 1.24, j = flatOne ? 0.0 : wkJoint( a, k == 4 ? 0.0095 : 0.0055, f );\n" +
    "    float see = 1.0 - smoothstep( 0.4, 1.0, f );\n" +
    "    c = base * ( 1.0 + see * ( wkHash( vec2( floor( a ), k == 4 ? 1.0 : 2.0 ) ) - 0.5 ) * 0.09 ) * ( 0.95 + 0.10 * grain.r ) * ( 1.0 - 0.5 * j );\n" +
    "    slope = nearJ * 0.7 * ( k == 4 ? vec2( 0.0, wkEdge( fract( a ) * 0.62, 0.62, 0.006, 0.005 ) ) : vec2( wkEdge( fract( a ) * 1.24, 1.24, 0.007, 0.005 ), 0.0 ) );\n" +
    "    if ( flatOne ) slope = vec2( 0.0 );\n" +
    "    wet = 0.24; rough = 0.3;\n" +
    "  } else if ( k == 6 ) {\n" +
    // SHEET METAL: a stack joint a storey; no sheet is quite flat, so what it mirrors (sky above, street below) wavers
    // The seals and oxide film scatter more and conduct less than the
    // sheet. Both masks and the slow bow of the sheet share existing taps.
    "    float joint = flatOne ? 0.0 : wkJoint( p.y / 3.2 + 0.18, 0.0035, fw.y / 3.2 );\n" +
    "    float oxide = smoothstep(0.61, 0.92, 0.54*blot.g + 0.46*rain);\n" +
    "    float film = max(joint, oxide);\n" +
    "    wkRough = mix(wkRough, mix(0.32 + 0.12*blot.r, 0.79, film), shut);\n" +
    "    wkMetal = mix(wkMetal, 0.65 * (1.0 - film), shut);\n" +
    "    c = base * (0.97 + 0.06*grain.r) * (1.0 - 0.55*joint - 0.06*oxide); wet = 0.10; rough = 0.05;\n" +
    "    slope = (blot.ba - 0.5) * 0.055;\n" +
    "#ifndef STANDARD\n" +
    "    { vec3 ev = normalize( vWkP - cameraPosition ), rr = reflect( ev, n ); float cs = 1.0 - abs( dot( ev, n ) );\n" +
    "      float up = rr.y + 0.09 * sin( p.x * 4.1 + 2.0 * sin( p.y * 1.3 ) ) * ( 1.0 - smoothstep( 0.1, 0.4, max( fw.x, fw.y ) ) );\n" +
    "      c *= 0.80 + 0.40 * smoothstep( -0.25, 0.70, up ); c += ( 0.10 + 0.25 * base ) * cs * cs * cs * cs; }\n" +
    "#endif\n" +
    "  } else {\n" +
    "    c = base * ( 0.95 + 0.10 * grain.r ); wet = 0.26; rough = 0.4;\n" +
    "  }\n" +
    // THE WEATHER. Rain runs down in tongues, blotches lie under it, what faces down keeps its soot, what faces up its dust
    "  float run = smoothstep( 0.52, 0.86, rain ) - 0.24;\n" +
    "  if ( flatOne ) run = 0.0; run *= mix( 0.45, 1.0, smoothstep( 4.0, 30.0, dist ) );\n" +
    // Rain darkens porous walls in streaks. Downward faces stay sheltered.
    "  float damp = wkWet * smoothstep(-0.45, 0.25, n.y) * (0.32 + 0.68*rain);\n" +
    "  wkRough = clamp(wkRough + shut * (0.17*(grain.g - 0.5) - 0.30*damp), 0.20, 1.0);\n" +
    "  c *= 1.0 - wet * (run * (0.7 + 0.6 * blot.r) + 0.63 * damp);\n" +
    "  c *= 1.0 + ( blot.g - 0.5 ) * ( k == 6 ? 0.05 : 0.20 );\n" +
    // the foot of a wall (the city's streets lie at 0): what the pavement splashes up, in tongues, and the dark line it stands in
    "  if ( ! flatOne && vWkP.y > - 0.06 && vWkP.y < 1.4 ) {\n" +
    "    float y = max( vWkP.y, 0.0 ), sp = 1.0 - smoothstep( 0.0, 0.30 + 0.95 * rain, y );\n" +
    "    c *= mix( vec3( 1.0 ), vec3( 0.66, 0.61, 0.54 ), sp * ( k == 6 ? 0.45 : 0.80 ) ) * ( 1.0 - 0.40 * exp( - y / 0.05 ) );\n" +
    "  }\n" +
    "  if ( n.y < - 0.6 ) c *= 0.66; else if ( n.y > 0.6 ) c *= vec3( 0.86, 0.85, 0.80 );\n" +
    "  vec2 relief = (grain.ba - 0.5) * rough - slope;\n" +
    "  wkBump = (T * relief.x + B * relief.y) * (1.0 - 0.40*damp) * (1.0 - smoothstep(14.0, 40.0, dist));\n" +
    "  return mix( base, max( c, vec3( 0.0 ) ), shut );\n" +
    "}\n";

  function patch(sh, fix) {
    const v = sh.vertexShader, f = sh.fragmentShader;
    if (v.indexOf("#include <project_vertex>") < 0 || f.indexOf("#include <color_fragment>") < 0 || f.indexOf("#include <normal_fragment_maps>") < 0 && f.indexOf("#include <normal_fragment_begin>") < 0) return;
    if (!TEX.value) TEX.value = noise();
    sh.uniforms.wkTex = TEX; sh.uniforms.wkFix = { value: fix }; sh.uniforms.wkNight = NIGHT; sh.uniforms.wkWet = WET;
    sh.vertexShader = v.replace("#include <common>", "#include <common>\n" + V_HEAD).replace("#include <project_vertex>", "#include <project_vertex>" + V_BODY);
    const at = f.indexOf("#include <normal_fragment_maps>") >= 0 ? "#include <normal_fragment_maps>" : "#include <normal_fragment_begin>";
    // (vViewPosition is declared after common: the wall's own functions go where main begins)
    sh.fragmentShader = f.replace("void main() {", F_HEAD + "void main() {")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = wkWall( diffuseColor.rgb );")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += wkGlow;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif ( vWkK > 0.5 ) roughnessFactor = wkRough;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nif ( vWkK > 0.5 ) metalnessFactor = wkMetal;")
      .replace(at, at + "\nif ( vWkK > 0.5 ) normal = normalize( normal + mat3( viewMatrix ) * wkBump );");
  }

  function wear(m, kind) {
    const prev = OWN.call(m, "onBeforeCompile") ? m.onBeforeCompile : null, key = OWN.call(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "";
    const fix = kind == null ? -1 : kind;
    m._cbzWallSkin = true;
    m.onBeforeCompile = function (sh, r) { if (prev) prev.call(this, sh, r); patch(sh, fix); };
    m.customProgramCacheKey = function () { return key + "|wall4" + (LOW ? "l" : ""); };
    return m;
  }

  // what stands still goes on a sheet with its neighbours (core/drawpack.js): the corners take their kind along
  const STAND = { key: "wall", attrs: [], put: null, mat: function () {
    if (!this.made) { this.made = wear(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true })); this.made.name = "walls that stand still"; this.made._shared = true; }
    return this.made;
  } };

  const mats = new Map();
  CBZ.wallSkin = {
    KIND: KIND,
    LIT: LIT,
    night: function (n) { NIGHT.value = n; },
    stand: STAND,
    wear: wear,
    kindOf: function (m) { return m && m._cbzWK || 0; },
    mat: function (hex, kind, vc) {
      const k = hex * 32 + (kind | 0) * 2 + (vc ? 1 : 0);
      let m = mats.get(k); if (m) return m;
      m = new THREE.MeshLambertMaterial({ color: hex, vertexColors: !!vc }); m._shared = true; m._cbzWK = kind | 0;
      wear(m, kind | 0); mats.set(k, m); return m;
    },
  };
})();
