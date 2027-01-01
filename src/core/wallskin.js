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

   THE JOINTS ARE DEEP, and no ray is marched to say so. On a phone a pixel is 10 mm wide at five metres, as wide as the joint
   itself: a ray a pixel would be a throw of dice. But a joint is a slot with straight sides, so what stands where is known:
   seen from the side its floor slides under one edge (by the depth times the slope of the look) and as much of the other side
   comes out; the sun leaves a band of the floor dark (the depth times the slope of the light). Floor, side and lit floor are
   three strips, and a strip under a pixel is two floors and two fracts (wkSpan: Quilez' filtered grid). So the depth, the sight
   line and the shadow are exact when a joint is ten pixels wide and right on the average when it is a fifth of one.
     to 9 m all of it, gone by 15; the worn edges as a slope to 40; courses and tones by the footprint; to 180-320 the weather.

   WHAT THE LIGHT FINDS. wkRough, wkMetal and the reflectance go to three's own physical shading where a tier has it
   (core/gfx.js). A phone's walls are Lambert: wkDirect and wkSky give them the same highlight from sun and lamps (GGX, in
   Zioma's form for phones) and the sky's (Karis' fit for the table, the two colours of the hemisphere light for a sky).

   SIX KILOMETRES OUT a float has half a millimetre left. So the shader never sees a place, only how far it is from a corner
   post near the eye (wkAt, every 64 m), and the post's own place in the bond, which is the same for a whole wall. A wall's
   direction is a whole number of 4096ths for the same reason: the product is then exact.
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  const THREE = window.THREE;
  if (!THREE || !THREE.MeshLambertMaterial) return;
  if (CBZ.CONFIG && CBZ.CONFIG.WALL_SKIN == null) CBZ.CONFIG.WALL_SKIN = true;
  if (CBZ.CONFIG && CBZ.CONFIG.WALL_SKIN === false) return;

  const LIT = 8, NIGHT = { value: 0 }, WET = { value: 0 }, POST = { value: new THREE.Vector3() };
  CBZ.onAlways?.(92.1, () => {
    WET.value = CBZ.weather?.wetness || 0;
    const c = CBZ.camera && CBZ.camera.position, a = POST.value;
    if (c && (Math.abs(c.x - a.x) > 48 || Math.abs(c.z - a.z) > 48)) a.set(Math.round(c.x / 64) * 64, 0, Math.round(c.z / 64) * 64);
  });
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

  // vWkA: the wall's own direction (x and z of T), how far along it the post stands, and the kind (16 more: it lies flat, along x; then y is how far up z the post stands)
  const V_HEAD = "varying vec3 vWkP;\nvarying vec3 vWkN;\nflat varying vec4 vWkA;\nuniform float wkFix;\nuniform vec3 wkAt;\n";
  const V_BODY =
    "\n{\n#ifdef USE_INSTANCING\n  mat4 wkM = modelMatrix * instanceMatrix;\n#else\n  mat4 wkM = modelMatrix;\n#endif\n" +
    "  vWkP = mat3( wkM ) * transformed + ( wkM[3].xyz - wkAt );\n" +
    "  vWkN = normal;\n  vWkN.x /= max( dot( wkM[0].xyz, wkM[0].xyz ), 1e-9 ); vWkN.y /= max( dot( wkM[1].xyz, wkM[1].xyz ), 1e-9 ); vWkN.z /= max( dot( wkM[2].xyz, wkM[2].xyz ), 1e-9 );\n  vWkN = normalize( mat3( wkM ) * vWkN );\n" +
    "  float wkK = wkFix;\n#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\n" +
    "  if ( wkFix < 0.0 ) { vec3 wkB = mod( floor( color.rgb * 255.0 + 0.5 ), vec3( 2.0, 2.0, 4.0 ) ); wkK = wkB.r + 2.0 * wkB.g + 4.0 * wkB.b; }\n#endif\n" +
    "  bool wkUp = abs( vWkN.y ) > 0.6;\n" +
    "  vec2 wkT = wkUp ? vec2( 1.0, 0.0 ) : floor( vec2( vWkN.z, - vWkN.x ) / max( length( vWkN.xz ), 1e-6 ) * 4096.0 + 0.5 ) / 4096.0;\n" +
    "  vWkA = wkUp ? vec4( 1.0, wkAt.z, wkAt.x, wkK + 16.0 ) : vec4( wkT, dot( wkAt.xz, wkT ), wkK );\n}\n";

  const F_HEAD = "varying vec3 vWkP;\nvarying vec3 vWkN;\nflat varying vec4 vWkA;\n#ifdef WK_HOUSE\nflat varying vec3 vWkC;\n#endif\nuniform sampler2D wkTex;\n" + (LOW ? "#define WK_LOW\n" : "") +
    "uniform float wkNight;\nuniform float wkWet;\n" +
    "bool wkIs = false;\nvec3 wkGlow = vec3( 0.0 );\nvec3 wkBump = vec3( 0.0 );\nvec3 wkF0 = vec3( 0.04 );\nfloat wkRough = 0.86;\nfloat wkMetal = 0.0;\n" +
    // how much of a highlight, how much of the depth, what of the open sky a joint sees
    "float wkShine = 0.0;\nfloat wkDeep = 0.0;\nfloat wkAo = 1.0;\n" +
    // the joints under this pixel (x the upright ones, y the beds), in cells: place, width, shift by the sight line, footprint, depth, share of floor seen, how far to trust it
    "vec2 wkJx = vec2( 0.0 ), wkJw = vec2( 0.0 ), wkJs = vec2( 0.0 ), wkJf = vec2( 1.0 ), wkJd = vec2( 0.0 ), wkJm = vec2( 0.0 );\nfloat wkSee = 1.0;\n" +
    // .. and what of the pixel's light comes from their floors and from their sides (signed: which way the side looks); the wall's frame, seen from the eye
    "vec2 wkFloor = vec2( 0.0 ), wkSide = vec2( 0.0 );\nvec3 wkT, wkB, wkN;\n" +
    // a wide joint of split stone: what of the sun its lit side throws into the shade of it, and how soft a broken edge leaves that shade (in cells)
    "#ifdef WK_HOUSE\nfloat wkFill = 0.0;\nvec2 wkSoft = vec2( 0.0 );\n#else\n#define wkFill 0.0\n#define wkSoft 0.0\n#endif\n" +
    // how much of a pixel f wide at x is strip: the first w of every cell
    "vec2 wkSpan( const in vec2 x, const in vec2 w, const in vec2 f ) { vec2 a = x - 0.5 * f; a -= floor( a ); vec2 b = a + f; return clamp( ( floor( b ) * w + min( fract( b ), w ) - min( a, w ) ) / f, 0.0, 1.0 ); }\n" +
    "float wkHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1130 ) ); float q = dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y + q ) * ( p.x * 17.0 + q ) ); }\n" +
    // how far a worn edge has dropped (1: all of it) at x; e: how wide the wear is, in cells
    "vec2 wkWorn( const in vec2 x, const in vec2 e ) { vec2 z = x - 0.5 * wkJw; z = 1.0 - clamp( ( abs( z - floor( z + 0.5 ) ) - 0.5 * wkJw ) / e, 0.0, 1.0 ); return z * z; }\n" +
    // what a joint's floor and side take of a light in direction L, beside the face's own n.l
    "float wkRelief( const in vec3 L, const in float nl ) {\n" +
    "  vec3 l = vec3( dot( L, wkT ), dot( L, wkB ), dot( L, wkN ) );\n" +
    "  float take = nl * ( 1.0 - wkFloor.x - wkFloor.y - abs( wkSide.x ) - abs( wkSide.y ) );\n" +
    "  if ( l.z > 0.0 ) {\n" +
    "    vec2 t = clamp( l.xy / max( l.z, 0.04 ), - 8.0, 8.0 ) * wkJd, a = max( - min( t, 0.0 ) - wkJs, 0.0 ), w = max( min( wkJw, wkJw - max( t, 0.0 ) - wkJs ) - a, 0.0 );\n" +
    "    take += l.z * dot( wkFloor, wkFill + ( 1.0 - wkFill ) * clamp( mix( w, wkSpan( wkJx - a, w, wkJf + wkSoft ), wkSee ) / max( wkJm, 1e-4 ), 0.0, 1.0 ) );\n" +
    "    take += dot( max( wkSide * l.xy, 0.0 ), min( wkJw / max( abs( t ), 1e-5 ), 1.0 ) ) + wkFill * l.z * ( abs( wkSide.x ) + abs( wkSide.y ) );\n  }\n" +
    "  return mix( nl, take, min( 1.0, wkDeep * 4.0 ) );\n}\n" +

    "#ifdef LAMBERT\n" +
    "void wkDirect( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {\n" +
    "  if ( ! directLight.visible ) return;\n  vec3 L = directLight.direction; float nl = saturate( dot( geometryNormal, L ) );\n" +
    "  if ( wkDeep > 0.0 ) nl = wkRelief( L, nl );\n" +
    "  vec3 back = material.diffuseColor;\n" +
    "  if ( wkShine > 0.0 && nl > 0.0 && directLight.color.g > 0.0 ) {\n" +
    "    vec3 h = normalize( L + geometryViewDir ); float nh = saturate( dot( geometryNormal, h ) ), lh = saturate( dot( L, h ) ), a = wkRough * wkRough, a2 = a * a, d = nh * nh * ( a2 - 1.0 ) + 1.0001, s = a2 / ( d * d * max( 0.1, lh * lh ) * ( 4.0 * a + 2.0 ) );\n" +
    "    back += wkF0 * ( wkShine * s / ( 1.0 + 0.2 * s ) );\n  }\n" +
    "  reflectedLight.directDiffuse += directLight.color * nl * RECIPROCAL_PI * back;\n}\n" +
    "#undef RE_Direct\n#define RE_Direct wkDirect\n" +
    // what the wall mirrors: the sky from above the roofs across the street, the street below them
    "void wkSky( const in vec3 n, const in vec3 v, inout ReflectedLight r ) {\n" +
    "  r.indirectDiffuse *= wkAo;\n" +
    "#if NUM_HEMI_LIGHTS > 0\n" +
    "  if ( wkShine > 0.0 ) {\n" +
    "    float nv = saturate( dot( n, v ) ), up = dot( reflect( - v, n ), viewMatrix[ 1 ].xyz );\n" +
    "    vec4 k = wkRough * vec4( - 1.0, - 0.0275, - 0.572, 0.022 ) + vec4( 1.0, 0.0425, 1.04, - 0.04 );\n" +
    "    vec2 ab = vec2( - 1.04, 1.04 ) * ( min( k.x * k.x, exp2( - 9.28 * nv ) ) * k.x + k.y ) + k.zw;\n" +
    "    vec3 e = clamp( wkF0 * ab.x + ab.y, 0.0, 1.0 ) * wkShine;\n" +
    "    r.directDiffuse *= 1.0 - e; r.indirectDiffuse *= 1.0 - e;\n" +
    "    r.indirectDiffuse += e * wkAo * RECIPROCAL_PI * mix( 0.62 * hemisphereLights[ 0 ].groundColor, hemisphereLights[ 0 ].skyColor, smoothstep( - 0.05 - 0.4 * wkRough, 0.50 + 0.4 * wkRough, up ) );\n" +
    "  }\n#endif\n}\n" +
    "#endif\n" +
    "#ifdef STANDARD\n" +
    "void wkDirect( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {\n" +
    "  IncidentLight l = directLight;\n" +
    "  if ( wkDeep > 0.0 ) { float nl = saturate( dot( geometryNormal, l.direction ) ); l.color *= min( wkRelief( l.direction, nl ) / max( nl, 0.02 ), 3.0 ); }\n" +
    "  RE_Direct_Physical( l, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n}\n" +
    "#undef RE_Direct\n#define RE_Direct wkDirect\n" +
    "void wkSky( const in vec3 n, const in vec3 v, inout ReflectedLight r ) { r.indirectDiffuse *= wkAo; r.indirectSpecular *= wkAo; }\n" +
    "#endif\n" +

    "vec3 wkWall( vec3 base ) {\n" +
    "  int k = int( vWkA.w + 0.5 ); float dist = length( vViewPosition );\n" +
    "  bool flatOne = k > 15; if ( flatOne ) k -= 16;\n" +
    // floodlights: from below, a pool each three metres
    "#ifndef WK_HOUSE\n  if ( k > 7 ) { k -= 8; if ( wkNight > 0.0 ) { vec3 fn = normalize( vWkN ); float s = ( flatOne ? vWkP.x : dot( vWkP.xz, vWkA.xy ) ) + vWkA.z, pool = 0.5 + 0.5 * cos( s * 2.1 );\n" +
    "    wkGlow = ( base * 0.72 + 0.03 ) * vec3( 1.0, 0.80, 0.54 ) * wkNight * ( 0.55 + 0.45 * pool ) * ( fn.y > 0.5 ? 0.12 : fn.y < -0.5 ? 1.2 : 1.0 ) * ( 1.0 - 0.8 * smoothstep( 250.0, 420.0, dist ) ); } }\n#endif\n" +
    "  if ( k == 0 ) return base;\n" +
    // (the tone a house has had from far off all along: its paint with the joints in it)
    "#ifdef WK_HOUSE\n  if ( k == 1 ) base = mix( base, vec3( 0.63, 0.60, 0.54 ), 0.088 ); else if ( k == 8 ) base = 0.90 * mix( base, base.bgr, 0.12 ) + vec3( 0.014, 0.013, 0.012 ) + 0.015 * base;\n#endif\n" +
    "  wkIs = true;\n" +
    "  vec3 n = normalize( vWkN ), T = flatOne ? vec3( 1.0, 0.0, 0.0 ) : vec3( vWkA.x, 0.0, vWkA.y ), B = flatOne ? vec3( 0.0, 0.0, 1.0 ) : vec3( 0.0, 1.0, 0.0 );\n" +
    "#ifdef WK_HOUSE\n  if ( ! flatOne ) B = cross( n, T );\n  vec2 p = vec2( dot( vWkP, T ), dot( vWkP, B ) + vWkC.x );\n#else\n  vec2 p = vec2( dot( vWkP, T ), dot( vWkP, B ) );\n#endif\n" +
    // (slab: a floor of concrete, or the underside of one. It lies in a house: no rain, no soot, no dust)
    "  vec2 from = vec2( vWkA.z, flatOne ? vWkA.y : 0.0 ); bool slab = k == 3 && flatOne, over = slab && n.y > 0.0;\n" +
    "  vec3 dx = dFdx( vViewPosition ), dy = dFdy( vViewPosition ); wkT = mat3( viewMatrix ) * T; wkB = mat3( viewMatrix ) * B;\n" +
    "  vec2 gx = vec2( dot( dx, wkT ), dot( dx, wkB ) ), gy = vec2( dot( dy, wkT ), dot( dy, wkB ) ), fw = abs( gx ) + abs( gy );\n" +
    // A DRESSED STONE of a house (facades/house_parts.js, HP.DRESSED): its corners' normals lean to its upper and its lower edge, so a pixel knows how far it is to either
    "#ifndef WK_HOUSE\n  float tip = vWkN.y / max( length( vWkN.xz ), 1e-5 ), tg = abs( dFdx( tip ) ) + abs( dFdy( tip ) ); vec2 rim = vec2( 9.0 ); vec3 lean = vec3( 0.0 );\n" +
    "  bool cut = ( k == 4 || k == 5 ) && ! flatOne && tg > 2e-5;\n" +
    "  if ( cut ) { vec3 m = normalize( vec3( vWkN.x, 0.0, vWkN.z ) ); lean = mat3( viewMatrix ) * ( m - n ); n = m; rim = max( vec2( 0.25 - tip, 0.25 + tip ) * fw.y / tg, 0.0 ); }\n#endif\n" +
    "  float wide = max( fw.x, fw.y ), shut = 1.0 - smoothstep( 180.0, 320.0, dist );\n" +
    "  wkRough = k == 6 ? 0.42 : k == 1 ? 0.93 : k == 3 ? 0.9 : 0.84; wkMetal = k == 6 ? 0.55 : 0.0;\n" +
    "  if ( shut <= 0.0 ) return base;\n" +
    "  float lum = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) ), near = 1.0 - smoothstep( 14.0, 40.0, dist );\n" +
    "  vec4 blot = texture2D( wkTex, p * 0.037 + fract( from * 0.037 ) ); float cg = length( vec2( dFdx( blot.g ), dFdy( blot.g ) ) );\n" +
    "  vec4 streak = texture2D( wkTex, vec2( p.x * 0.19 + fract( vWkA.z * 0.19 ) + 0.5 * sin( ( p.x + vWkA.z ) * 0.083 ), p.y * 0.043 + fract( from.y * 0.043 ) ) + 0.37 + vec2( 0.14 * ( blot.g - 0.5 ), 0.045 * ( blot.r - 0.5 ) ) ); float rain = streak.g;\n" +
    // THE GRAIN: clay and sand are even, stone lies in beds, a board leaves its own long fibres. Far off a phone makes do with the two it has read.
    "#ifdef WK_LOW\n  vec4 grain = 0.5 + ( vec4( streak.r, blot.r, streak.b, blot.a ) - 0.5 ) * 0.34;\n#else\n  vec4 grain = vec4( 0.5 );\n#endif\n" +
    "  if ( near > 0.0 ) {\n" +
    "    vec2 g = slab ? vec2( 0.47 ) : flatOne ? vec2( 1.7 ) : k == 8 ? vec2( 0.34, 0.58 ) : k == 2 ? vec2( 1.1, 2.3 ) : k == 3 ? vec2( 2.9, 0.43 ) : vec2( 1.7 ), at = p * g + fract( from * g ); if ( slab ) { mat2 turn = mat2( 0.84, 0.54, - 0.54, 0.84 ) * 0.47; at = turn * p + fract( turn * from ) + 0.14 * blot.g; }\n" +
    // (its own level: a branch has no slopes to ask. Within arm's length once more, five times finer: the sand itself)
    "#ifdef WK_LOW\n    vec2 q = fw * g * 256.0; float l = log2( max( 0.35 * ( q.x + q.y ), 1e-3 ) ), fine = 1.0 - smoothstep( 1.0, 3.0, dist ); vec4 s = textureLod( wkTex, at, l ), m = vec4( 0.0 );\n" +
    "    if ( fine > 0.0 ) m = textureLod( wkTex, at.yx * 5.0 + 0.21, l + 2.3 ) - 0.5;\n" +
    "#else\n    float fine = 1.0 - smoothstep( 2.5, 7.0, dist ); vec4 s = textureGrad( wkTex, at, gx * g, gy * g ), m = vec4( 0.0 );\n" +
    "    if ( fine > 0.0 ) m = textureGrad( wkTex, at.yx * 5.0 + 0.21, gx.yx * g.yx * 5.0, gy.yx * g.yx * 5.0 ) - 0.5;\n" +
    "#endif\n    s += vec4( m.r, 0.0, m.a, m.b ) * vec4( 0.6, 0.0, 0.8, 0.8 ) * fine;\n    s.ba = 0.5 + ( s.ba - 0.5 ) * g / max( g.x, g.y ); s.g = 0.5 + ( s.g - 0.5 ) * ( 1.0 - smoothstep( 5.0, 16.0, dist ) ); grain = mix( grain, s, near );\n  }\n" +

    // WHERE THE JOINTS RUN, in metres: how often, how wide, how deep
    "  vec2 per = vec2( 64.0 ), w = vec2( 0.0 ), deep = vec2( 0.0 ); float bond = 0.0, lift = 0.0, edge = 0.005, lip = 0.0024;\n" +
    "  if ( ! flatOne ) {\n" +
    "    if ( k == 1 ) { per = vec2( 0.225, 0.075 ); w = vec2( 0.010 ); deep = vec2( 0.0075 ); bond = 0.5; edge = 0.0065; lip = 0.0040; }\n" +       // BRICK, stretcher bond: 215 x 65 mm in 10 mm of mortar raked 7 mm deep
    "#ifdef WK_HOUSE\n" +
    "    else if ( k == 8 ) { per = vec2( 0.45, 0.22 ); w = vec2( 0.012 ); deep = vec2( 0.010 ); edge = 0.028; lip = 0.013; }\n" +        // STONE, split and laid in courses: each block stands out of its bed like a cushion
    "    else if ( k == 9 ) { per = vec2( 0.4, 0.2 ); w = vec2( 0.010 ); deep = vec2( 0.004 ); bond = 0.5; edge = 0.006; }\n" +           // BLOCK
    "#else\n" +
    "    else if ( k == 2 ) { per = vec2( 0.95, 0.42 ); w = vec2( 0.007 ); deep = vec2( 0.005 ); bond = 0.5; }\n" +                       // ASHLAR: courses of 0.42 m, blocks of 0.95, joints a finger-nail wide
    "    else if ( k == 3 ) { per = vec2( 0.15, 1.2 ); w = vec2( 0.004, 0.012 ); deep = vec2( 0.0015, 0.006 ); edge = 0.004; }\n" +       // CONCRETE as it left the shutter: lifts of 1.2 m, boards of 0.15
    "    else if ( k == 4 ) { if ( ! cut ) { per.y = 0.62; w.y = 0.0059; deep.y = 0.007; } }\n" +                                                     // CAST AND CARVED STONE: a pier is laid in drums (its beds only), a lintel is one stone
    "    else if ( k == 5 ) { per.x = 1.24; w.x = 0.0068; deep.x = 0.007; }\n" +                                                         // .. a band butted end to end
    "    else if ( k == 6 ) { per.y = 3.2; w.y = 0.0112; deep.y = 0.014; lift = 0.18; edge = 0.003; }\n#endif\n" +                               // SHEET METAL: a stack joint a storey
    "  }\n" +
    "#ifndef WK_HOUSE\n  else if ( over ) { per = vec2( 4.2 ); w = vec2( 0.005 ); deep = vec2( 0.012 ); edge = 0.003; lip = 0.001; }\n" +            // A FLOOR, floated and sawn into bays so that it cracks there
    "  else if ( slab ) { per = vec2( 2.4, 1.2 ); w = vec2( 0.005 ); deep = vec2( 0.002 ); edge = 0.004; }\n#endif\n" +                    // .. and from below as it left the sheets it was poured on
    "  float bay = from.y / per.y, y = p.y / per.y + fract( bay ) + lift, row = floor( y ) + floor( bay );\n" +
    // (a house is laid in common bond, a course of headers every sixth; no two courses of stone are cut to one length)
    "#ifdef WK_HOUSE\n  if ( k == 1 && mod( row, 6.0 ) > 4.5 ) per.x = 0.1125; if ( k == 8 ) per.x = 0.34 + 0.22 * wkHash( vec2( row, 5.0 ) );\n#endif\n" +
    "  float post = vWkA.z / per.x, x = p.x / per.x + fract( post ) + ( over ? 0.0 : k == 3 || k == 8 ? wkHash( vec2( row, 8.0 ) ) : bond * mod( row, 2.0 ) );\n" +
    "  vec2 id = vec2( w.x > 0.0 ? floor( x ) + floor( post ) : 0.0, w.y > 0.0 ? row : 0.0 );\n" +
    "  wkJf = max( fw * 1.3 / per, 1e-4 ); wkSee = 1.0 - smoothstep( 0.35, 0.85, max( wkJf.x, wkJf.y ) * 0.77 );\n" +
    "  float h = 0.5, h2 = 0.5; if ( wkSee > 0.0 ) { h = wkHash( id ); h2 = wkHash( id.yx + 7.3 ); }\n" +

    // WHAT OF THE PIXEL IS FACE, FLOOR AND SIDE. The stone is ragged along its edges and here and there a piece is out of it.
    "  vec2 open = vec2( 0.0 ), slope = vec2( 0.0 ); float j = 0.0, bed = 0.0, flank = 0.0, worn = 0.0;\n" +
    "  if ( w.x + w.y > 0.0 ) {\n" +
    "    float chip = k == 6 ? 0.0 : near * smoothstep( 0.66, 0.88, 0.4 * grain.r + 0.6 * grain.g ), rag = near * ( k == 1 ? 0.6 * grain.r + 0.9 * grain.g - 0.75 : grain.r - 0.5 ) * ( k == 6 ? 0.0 : k == 1 ? 0.0062 : 0.0012 );\n" +
    "    vec2 on = step( 1e-5, w ), r = clamp( on * rag, - 0.35 * w, 0.45 * w ), r0 = r;\n" +
    // (the edge of a split stone is no saw: it wanders over a hand's breadth, either side its own way)
    "#ifdef WK_HOUSE\n    if ( k == 8 ) { vec2 t = vec2( p.y, p.x + vWkA.z ), s = 6.2832 * vec2( wkHash( vec2( floor( x + 0.5 ) + floor( post ), row + 0.3 ) ), wkHash( vec2( floor( y + 0.5 ), 2.0 ) ) );\n" +
    "      r0 = near * 0.0038 * ( 0.6 * sin( t * 37.0 + s ) + 0.4 * sin( t * 89.0 + 2.3 * s ) ); r = near * 0.0038 * ( 0.6 * sin( t * 31.0 + 1.7 * s + 2.0 ) + 0.4 * sin( t * 79.0 + 3.1 * s ) );\n" +
    "      wkFill = 0.24; wkSoft = 0.006 / per; }\n#endif\n" +
    "    wkJw = ( w + r0 + r ) / per; wkJx = vec2( x, y ) + r0 / per;\n" +
    "    wkDeep = 1.0 - smoothstep( 9.0, 15.0, dist );\n" +
    "    open = wkJw; if ( wkSee > 0.0 ) open = mix( wkJw, wkSpan( wkJx, wkJw, wkJf ), wkSee ); wkJm = open;\n" +
    "    if ( wkDeep > 0.0 ) {\n" +
    "      wkN = mat3( viewMatrix ) * n; vec3 v = vViewPosition / dist;\n" +
    "      wkJd = deep * wkDeep / per; wkJs = clamp( - vec2( dot( v, wkT ), dot( v, wkB ) ) / max( dot( v, wkN ), 0.12 ) * wkJd, - wkJw, wkJw );\n" +
    "      vec2 seen = wkJw - abs( wkJs ); wkJm = min( open, mix( seen, wkSpan( wkJx - max( - wkJs, 0.0 ), seen, wkJf ), wkSee ) );\n" +
    "    }\n" +
    "    float past = 1.0 - open.y; wkFloor = vec2( past * wkJm.x, wkJm.y ); wkSide = vec2( past * ( open.x - wkJm.x ), open.y - wkJm.y );\n" +
    "    bed = wkFloor.x + wkFloor.y; flank = wkSide.x + wkSide.y; j = bed + flank; wkSide *= - sign( wkJs );\n" +
    "    if ( near * wkSee > 0.0 ) { vec2 e = edge * ( 1.0 + 1.6 * chip ) / per, a = on * wkWorn( wkJx - 0.5 * wkJf, e ), b = on * wkWorn( wkJx + 0.5 * wkJf, e ); worn = near * wkSee * 0.5 * max( a.x + b.x, a.y + b.y ) * ( 0.10 + 0.24 * chip );\n" +
    "      slope = near * wkSee * lip * ( 1.0 + 1.2 * chip ) * ( a - b ) / ( wkJf * per ) * ( 1.0 - smoothstep( 0.2, 0.6, wkJf ) ); }\n" +
    "  }\n" +

    "  vec3 c = base, floorC = base; float wet = 0.26, rough = 0.4, coat = 0.0;\n" +
    "  if ( k == 1 && ! flatOne ) {\n" +
    // old pointing is no brighter than its bricks, and lies in their shade: far off, where no depth is drawn, in the tone of it
    "    vec3 mortar = mix( vec3( 1.0, 0.92, 0.80 ) * clamp( 0.05 + lum * 0.85, 0.05, 0.40 ), base, 0.25 ), pale = mortar * 0.47, br = max( ( base - 0.171 * pale ) / 0.829, base * 0.5 );\n" +
    "    float burnt = 0.0; if ( wkSee > 0.0 ) {\n" +
    "    vec2 mid = fract( vec2( x, y ) ) - 0.5 - 0.5 * wkJw;\n" +
    "    br *= 1.0 + wkSee * ( ( h - 0.5 ) * 0.50 + 0.012 ) * ( 1.0 - 0.45 * smoothstep( 0.15, 0.55, lum ) ); br.r *= 1.0 + wkSee * ( h2 - 0.5 ) * 0.18;\n" +
    // one in six lay next to the fire: blue-black, at one end or all over
    "    burnt = wkSee * smoothstep( 0.82, 0.90, h2 ) * smoothstep( - 0.35, 0.45, ( h > 0.5 ? mid.x : - mid.x ) + 1.3 * ( h - 0.35 ) + 1.2 * ( grain.g - 0.5 ) );\n" +
    "    br = mix( br, dot( br, vec3( 0.34, 0.33, 0.33 ) ) * vec3( 0.50, 0.43, 0.39 ), 0.75 * burnt );\n" +
    "    slope += near * wkSee * ( 0.085 * vec2( h - 0.5, h2 - 0.5 ) + 0.17 * ( h2 - 0.3 ) * mid ); }\n" +                 // (no two bricks lie in one plane, and hardly one is flat)
    "    float pit = near * smoothstep( 0.70, 0.95, grain.r );\n" +
    "    br *= ( 0.90 + 0.20 * grain.r ) * ( 1.0 + 0.115 * ( 1.0 - smoothstep( 6.0, 15.0, dist ) ) + near * 0.30 * ( grain.g - 0.5 ) ) * ( 1.0 - 0.42 * near * smoothstep( 0.56, 0.88, grain.g ) ) * ( 1.0 + worn ) * ( 1.0 - 0.34 * pit );\n" +
    "    mortar *= 1.0 + near * 0.6 * ( grain.r - 0.5 );\n" +
    "    floorC = mix( pale, mortar, wkDeep ); c = mix( br, floorC, bed + flank * ( 1.0 - wkDeep ) );\n" +
    "    wkRough = mix( 0.88 + 0.12 * wkSee * ( h - 0.5 ) - 0.22 * burnt, 0.98, j );\n" +
    "    wet = 0.24; rough = 0.42;\n" +
    "#ifdef WK_HOUSE\n" +
    "  } else if ( k == 8 && ! flatOne ) {\n" +
    // split stone: what stands out is worn light, the hollows keep the dirt
    "    c = base * ( 1.055 + wkSee * ( h - 0.5 ) * 0.36 ) * mix( vec3( 1.0 ), vec3( 1.12, 1.0, 0.84 ), wkSee * ( h2 - 0.5 ) ) * ( 1.0 + 0.50 * ( grain.r - 0.5 ) + near * 0.22 * ( grain.g - 0.5 ) ) * ( 1.0 + worn );\n" +
    "    floorC = mix( vec3( 1.0, 0.95, 0.86 ) * lum, base, 0.6 ) * mix( 0.45, 0.72, wkDeep ); c = mix( c, floorC, bed + flank * ( 1.0 - wkDeep ) );\n" +
    "    slope += near * wkSee * 0.20 * vec2( h - 0.5, h2 - 0.5 ); wkRough = 0.92; wet = 0.24; rough = 0.95;\n" +
    "  } else if ( k == 9 && ! flatOne ) {\n" +
    "    c = base * ( 1.01 + wkSee * ( h - 0.5 ) * 0.14 ) * ( 0.88 + 0.24 * grain.r ); floorC = c * mix( 0.60, 0.84, wkDeep ); c = mix( c, floorC, bed + flank * ( 1.0 - wkDeep ) );\n" +
    "    wkRough = 0.95; wet = 0.30; rough = 0.7;\n" +
    "#else\n" +
    "  } else if ( k == 2 && ! flatOne ) {\n" +
    "    c = base * ( 1.0 + wkSee * ( h - 0.5 ) * 0.15 ) * mix( vec3( 1.0 ), vec3( 1.04, 1.0, 0.93 ), wkSee * ( h2 - 0.3 ) ) * ( 0.95 + 0.10 * grain.r ) * ( 1.0 + near * 0.16 * ( grain.g - 0.5 ) ) * ( 1.0 + worn );\n" +
    "    floorC = c * mix( 0.48, 0.74, wkDeep ); c = mix( c, floorC, bed + flank * ( 1.0 - wkDeep ) );\n" +
    "    slope += near * wkSee * 0.025 * vec2( h - 0.5, h2 - 0.5 );\n" +
    "    wkRough = mix( 0.775 + 0.11 * wkSee * ( h - 0.5 ), 0.95, j );\n" +
    "    wet = 0.24; rough = 0.24;\n" +
    "  } else if ( k == 3 && ! flatOne ) {\n" +
    "    c = base * ( 1.0 + wkSee * ( h - 0.5 ) * 0.13 + ( wkHash( vec2( row, floor( ( p.x + vWkA.z ) / 2.4 ) ) ) - 0.5 ) * 0.09 ) * ( 0.94 + 0.12 * grain.r );\n" +
    "    c *= ( 1.0 - mix( 0.42, 0.20, wkDeep ) * open.y ) * ( 1.0 - 0.18 * open.x ); floorC = c;\n" +
    "    slope.x += near * wkSee * 0.035 * ( h2 - 0.5 );\n" +
    // four ties to a panel: a cone 20 mm deep, grouted at the bottom. Its floor slides under the near rim, its far wall comes out.
    "    vec2 q = vec2( fract( ( p.x + vWkA.z ) / 1.2 + 0.25 ) - 0.5, fract( y + 0.25 ) - 0.5 ) * 1.2, s = sign( q ); q = ( abs( q ) - 0.3 ) * s;\n" +
    "    float r = length( q ), hole = ( 1.0 - smoothstep( 0.012 - 0.2 * wide, 0.016 + wide, r ) ) * ( 1.0 - smoothstep( 0.012, 0.05, wide ) );\n" +
    "    if ( hole > 0.0 ) {\n" +
    "      float low = 1.0 - wkDeep; if ( wkDeep > 0.0 ) { vec3 v = vViewPosition / dist; vec2 o = q - vec2( dot( v, wkT ), dot( v, wkB ) ) / max( dot( v, wkN ), 0.2 ) * 0.020 * wkDeep; low = mix( low, 1.0, 1.0 - smoothstep( 0.0105 - 0.4 * wide, 0.0115 + 0.8 * wide, length( o ) ) ); }\n" +
    "      c *= 1.0 - hole * mix( 0.30, 0.66, low ); slope += hole * ( 1.0 - low ) * 1.5 * q / max( r, 1e-3 );\n    }\n" +
    // air that stayed against the board: a hole of 2 to 5 mm in one hand's breadth of two
    "    if ( dist < 9.0 ) { float s = vWkA.z / 0.11; vec2 u = p / 0.11 + vec2( fract( s ), 0.0 ), i = floor( u ) + vec2( floor( s ), 0.0 ); float a = wkHash( i + 3.7 ), b = wkHash( i.yx + 11.3 ), o = length( ( fract( u ) - 0.2 - 0.6 * vec2( a, b ) ) * 0.11 ), m = 0.0006 + 0.0032 * a * a;\n" +
    "      c *= 1.0 - 0.55 * ( 1.0 - smoothstep( m - wide, m + wide + 0.0004, o ) ) * min( 1.0, m / max( wide, 1e-4 ) ) * ( 1.0 - smoothstep( 4.0, 9.0, dist ) ); }\n" +
    "    wet = 0.34; rough = 0.6;\n" +
    "  } else if ( slab ) {\n" +
    "    c = base * ( 1.0 + wkSee * ( h - 0.5 ) * ( over ? 0.12 : 0.24 ) ) * ( 0.90 + 0.20 * grain.r ) * ( 1.0 + near * 0.28 * ( grain.g - 0.5 ) ) * ( 1.0 + 0.40 * ( blot.g - 0.5 ) ) * ( 1.0 - ( over ? 0.55 : 0.38 ) * max( open.x, open.y ) ); floorC = c; wet = 0.0; rough = over ? 0.20 : 0.34;\n" +
    // what has dripped on it over the years, here and there
    "    if ( over && dist < 60.0 ) { vec2 u = p / 1.7 + fract( from / 1.7 ), i = floor( u ) + floor( from / 1.7 ); float a = wkHash( i + 21.0 ), r = 0.06 + 2.4 * a;\n" +
    "      if ( a < 0.15 ) c *= 1.0 - 0.34 * ( 1.0 - smoothstep( 20.0, 60.0, dist ) ) * ( 1.0 - smoothstep( 0.1 * r, r + wide, length( ( u - floor( u ) - 0.3 - 0.4 * vec2( wkHash( i.yx + 2.0 ), a * 6.0 ) ) * 1.7 ) + 2.0 * r * ( grain.g - 0.5 ) ) ); }\n" +
    "  } else if ( k == 4 || k == 5 ) {\n" +
    "    c = base * ( 1.0 + ( w.x + w.y > 0.0 ? wkSee : 0.0 ) * ( h - 0.5 ) * 0.09 ) * ( 0.95 + 0.10 * grain.r ); floorC = c * mix( 0.5, 0.76, wkDeep ); c = mix( c, floorC, bed + flank * ( 1.0 - wkDeep ) );\n" +
    "    wet = 0.24; rough = 0.3;\n" +
    // the mason's hand: a smooth margin along the edges, between them the strokes of a broad chisel, and arrises the years have rounded and chipped
    "    if ( cut && near > 0.0 ) {\n" +
    "      float r = 0.008 * ( 1.0 + 1.5 * smoothstep( 0.52, 0.80, 0.5 * grain.r + 0.5 * grain.g ) ), f = max( 1.3 * fw.y, r ), to = min( rim.x, rim.y ); vec2 a = near * r / f * max( 1.0 - rim / f, 0.0 );\n" +
    "      slope.y += 1.2 * ( a.y - a.x ); c *= 1.0 + 0.24 * a.x - 0.20 * a.y; rough = 0.62;\n" +
    "      float tool = near * smoothstep( 0.014, 0.020 + wide, to ) * ( 1.0 - smoothstep( 0.30, 0.75, wide / 0.016 ) ), ph = 6.2832 * ( ( p.x + 0.16 * p.y ) / 0.016 + fract( vWkA.z / 0.016 ) + 1.3 * ( grain.g - 0.5 ) + 2.2 * ( grain.r - 0.5 ) + wkHash( vec2( floor( p.y / 0.052 + 0.35 * sin( p.x * 23.0 ) ), 4.0 ) ) ); tool *= 0.25 + 1.2 * grain.r;\n" +
    "      slope.x += 0.20 * tool * cos( ph ); c *= ( 1.0 + 0.07 * tool * sin( ph ) ) * ( 1.0 + near * 0.26 * ( grain.g - 0.5 ) + 0.16 * ( blot.r + grain.r - 1.0 ) - 0.05 * near * smoothstep( 0.014, 0.020 + wide, to ) );\n" +
    "    }\n" +
    "  } else if ( k == 6 ) {\n" +
    // No sheet is quite flat, so what it mirrors (sky above, street below) wavers. The seals and oxide film scatter more and
    // conduct less than the sheet. Both masks and the slow bow of the sheet share existing taps.
    "    float oxide = smoothstep(0.61, 0.92, 0.54*blot.g + 0.46*rain);\n" +
    "    float film = max(j, oxide);\n" +
    "    wkRough = mix(wkRough, mix(0.40 + 0.10*blot.r, 0.72, film), shut);\n" +
    "    wkMetal = mix(wkMetal, 0.65 * (1.0 - 0.7 * film), shut);\n" +
    "    c = base * (0.97 + 0.06*grain.r) * (1.0 - mix( 0.55, 0.35, wkDeep )*j - 0.06*oxide); floorC = c; wet = 0.10; rough = 0.025;\n" +
    "    float X = p.x + vWkA.z, bow = X * 1.7 + 0.8 * sin( X * 0.73 ) + 6.2832 * wkHash( vec2( row, 9.0 ) );\n" +
    "    slope += ( blot.ba - 0.5 ) * 0.022 + ( 1.0 - smoothstep( 0.1, 0.5, wide ) ) * ( flatOne ? vec2( 0.006 ) : vec2( 0.012 * cos( bow ), 0.016 * sin( bow ) + 0.030 * ( y - row - 0.5 ) ) );\n" +
    // pop rivets on both sides of the seam, a hand apart
    "    if ( near > 0.0 && ! flatOne ) { float s = ( y - floor( y + 0.5 ) ) * 3.2 - 0.0056, show = near * ( 1.0 - smoothstep( 0.003, 0.009, wide ) );\n" +
    "      if ( abs( s ) < 0.045 && show > 0.0 ) { vec2 q = vec2( ( fract( ( p.x + vWkA.z ) / 0.18 ) - 0.5 ) * 0.18, abs( s ) - 0.027 ); float r = length( q ) / 0.0055, head = 1.0 - smoothstep( 0.85, 1.05, r );\n" +
    "        slope -= show * head * 1.1 * vec2( q.x, q.y * ( s < 0.0 ? - 1.0 : 1.0 ) ) / 0.0055; c *= 1.0 - show * 0.35 * ( smoothstep( 0.85, 1.05, r ) - smoothstep( 1.05, 1.8, r ) ); } }\n" +
    "#endif\n" +
    "  } else {\n" +
    // RENDER: each paint its own finish, from floated smooth to thrown on. Under both the hand of the plasterer, a hollow every foot or so, which a low sun finds
    "    float thrown = k == 10 ? 0.55 : 0.5 + 0.5 * sin( dot( base, vec3( 41.0, 67.0, 97.0 ) ) );\n" +
    "    c = base * ( 1.0 + mix( 0.12, 0.40, thrown ) * ( grain.r - 0.5 ) ) * ( 1.0 + near * 0.06 * ( grain.g - 0.5 ) ) * ( 1.0 - near * mix( 0.20, 0.50, thrown ) * smoothstep( 0.64, 0.90, grain.r ) ); slope += near * ( blot.ba - 0.5 ) * ( k == 10 ? 0.50 : mix( 0.24, 0.13, thrown ) ) * ( 1.0 - 0.6 * smoothstep( 5.0, 14.0, dist ) );\n" +
    "    wkRough = mix( 0.72, 0.94, thrown ); rough = mix( 0.34, 1.10, thrown ); wet = 0.32;\n" +
    "  }\n" +
    // what a plain coat shows with the years: hair cracks, and where it was made good or painted over, which takes the light otherwise
    "  if ( ( k == 7 || k == 3 || k == 10 ) && ( slab || ! flatOne ) && dist < 80.0 ) {\n" +
    "    float crack = near * smoothstep( 0.60, 0.76, rain ) * ( 1.0 - smoothstep( 0.3, 1.3, abs( blot.g - 0.47 + 0.005 * ( grain.g - 0.5 ) ) / max( cg, 1e-5 ) ) ) * min( 1.0, 0.0045 / max( wide, 1e-4 ) );\n" +
    "    c *= 1.0 - 0.50 * crack;\n" +
    "    if ( ! slab ) { vec2 q = vec2( p.x + vWkA.z, p.y ) * vec2( 0.2326, 0.3226 ), i = floor( q ); float a = wkHash( i + 1.7 );\n" +
    "    if ( a < ( i.y < 0.5 ? 0.36 : 0.15 ) ) { float b = wkHash( i.yx + 5.1 ); vec2 d = ( abs( q - i - 0.5 - 0.14 * vec2( b - 0.5, 0.5 - b ) ) - vec2( 0.16 + 0.62 * a, 0.12 + 0.20 * b ) ) * vec2( 4.3, 3.1 );\n" +
    "      coat = ( 1.0 - smoothstep( 40.0, 80.0, dist ) ) * ( 1.0 - smoothstep( - 0.03 - wide, 0.03 + wide, max( d.x, d.y ) + 0.04 * ( grain.g - 0.5 ) ) ); c *= 1.0 + coat * ( b < 0.55 ? - 0.10 : 0.09 ); wkRough -= 0.20 * coat; rough *= 1.0 - 0.45 * coat; } }\n" +
    "  }\n" +

    // whose light it is: the floor's share of the tone, the sides' (a pixel with neither asks nothing more of its lamps)
    "  if ( j > 0.0 && wkDeep > 0.0 ) {\n" +
    "    float of = bed * clamp( dot( floorC, vec3( 0.2126, 0.7152, 0.0722 ) ) / max( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 ), 0.0, 1.0 / max( bed, 1e-4 ) );\n" +
    "    wkFloor *= of / max( bed, 1e-4 ); wkSide *= ( 1.0 - of ) / max( 1.0 - bed, 1e-4 ); wkAo = 1.0 - wkDeep * ( k == 8 ? 0.42 * of + 0.30 * flank : 0.62 * of + 0.45 * flank );\n" +
    "  } else wkDeep = 0.0;\n" +

    // THE WEATHER. Rain runs down in tongues, blotches lie under it, what faces down keeps its soot, what faces up its dust
    "  float run = ( smoothstep( 0.40, 0.95, rain ) - 0.24 ) * ( 0.70 + 0.60 * smoothstep( 0.25, 0.80, blot.g ) ) * ( k == 7 || k == 3 || k == 10 ? 0.55 : 1.0 );\n" +
    "  if ( flatOne ) run = 0.0; run *= ( 1.0 - 0.8 * coat ) * mix( 0.55, 0.95, smoothstep( 4.0, 22.0, dist ) );\n" +
    // Rain darkens porous walls in streaks. Downward faces stay sheltered. Water stands on the beds and runs down in the joints: a film that hides the sand
    "  float damp = slab ? 0.0 : wkWet * smoothstep(-0.45, 0.25, n.y) * (0.32 + 0.68*rain), pool = damp * min( 1.0, j * 1.6 );\n" +
    "  wkRough = mix( clamp( wkRough + shut * ( k == 6 ? 0.06 : 0.17 ) * ( grain.g - 0.5 ), 0.20, 1.0 ), 0.30, 0.8 * shut * damp );\n" +
    "  wkRough = mix( wkRough, 0.24, pool * 0.85 );\n" +
    "  c *= 1.0 - wet * ( run * ( 0.7 + 0.6 * blot.r ) * vec3( 1.06, 1.0, 0.92 ) + 0.63 * damp ) - 0.22 * pool;\n  c *= 1.0 - ( k == 6 ? 0.0 : k == 1 || k == 3 ? 0.40 : 0.30 ) * damp * ( 1.0 - smoothstep( 40.0, 160.0, dist ) );\n" +
    // .. and a storey at a time: here the rain has washed a wall pale and cold, there the street has stayed on it, warm and dark
    "  if ( k == 6 ) c *= 0.975 + 0.05 * blot.g; else c *= mix( vec3( 1.11, 1.10, 1.08 ), vec3( 0.865, 0.885, 0.905 ), smoothstep( 0.22, 0.78, mix( 0.70 * blot.g + 0.30 * rain, 0.5, 0.7 * coat ) ) );\n" +
    "#ifdef WK_HOUSE\n" +
    // a house says where its eaves, its sills and its foot are: soot under the first, the drip's tongues under the second, the splash above the last
    "  if ( vWkC.z > 0.5 ) { float t = clamp( vHk.w, 0.0, 1.0 ), drip = smoothstep( 0.34, 0.80, rain );\n" +
    "    if ( vWkC.z < 1.5 ) c *= 1.0 - 0.44 * t * t * ( 0.65 + 0.7 * blot.g );\n" +
    "    else if ( vWkC.z < 3.5 ) c *= mix( vec3( 1.0 ), vec3( 0.50, 0.48, 0.42 ), ( 0.62 + 0.10 * vWkC.y ) * smoothstep( 0.10, 1.0, 1.0 - t + 0.7 * ( rain - 0.5 ) ) ) * ( 1.0 - 0.35 * exp( - t * 10.0 ) );\n" +
    "    else c *= 1.0 - ( 0.26 + 0.08 * vWkC.y ) * t * ( 0.08 + 1.05 * drip ); }\n" +
    "#else\n" +
    // the foot of a wall (the city's streets lie at 0): what the pavement splashes up, in tongues, and the dark line it stands in
    "  if ( ! flatOne && ! cut && vWkP.y > - 0.06 && vWkP.y < 1.4 ) {\n" +
    "    float y = max( vWkP.y, 0.0 ), sp = 1.0 - smoothstep( 0.0, 0.30 + 0.95 * rain, y );\n" +
    "    c *= mix( vec3( 1.0 ), vec3( 0.66, 0.61, 0.54 ), sp * ( k == 6 ? 0.45 : 0.80 ) ) * ( 1.0 - 0.40 * exp( - y / 0.05 ) );\n" +
    "  }\n" +
    "#endif\n" +
    "  if ( slab ) ; else if ( n.y < - 0.6 ) c *= 0.66; else if ( n.y > 0.6 ) c *= vec3( 0.86, 0.85, 0.80 );\n" +
    "  c = max( c, vec3( 0.0 ) );\n" +

    "  vec2 relief = ( ( grain.ba - 0.5 ) * rough * ( 1.0 - 0.6 * pool ) - slope ) * ( 1.0 - 0.55 * damp );\n" +
    "  wkBump = ( wkT * relief.x + wkB * relief.y ) * ( k == 6 ? 1.0 - smoothstep( 60.0, 140.0, dist ) : near );\n#ifndef WK_HOUSE\n  wkBump += lean;\n#endif\n" +
    // what a pixel cannot show of the worn edges it scatters: no edge sparkles
    "  wkRough = sqrt( sqrt( wkRough * wkRough * wkRough * wkRough + ( k == 6 ? 0.006 : w.x + w.y > 0.0 ? 0.045 : 0.01 ) * smoothstep( 0.001, 0.012, wide ) ) );\n" +
    "  wkShine = k == 6 ? 1.0 - smoothstep( 80.0, 260.0, dist ) : mix( slab ? 0.2 : 0.55, 1.0, damp ) * ( 1.0 - smoothstep( 25.0, 85.0, dist ) );\n" +
    "  c = mix( base, c, shut ); wkF0 = mix( vec3( k == 1 ? 0.020 : 0.034 ), c, wkMetal );\n" +
    "#ifdef LAMBERT\n  if ( k == 6 ) c *= 1.0 - 0.55 * wkMetal * wkShine;\n#endif\n" +
    "  return c;\n" +
    "}\n";

  const OURS = function (f) { return f
    .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += wkGlow;")
    .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif ( wkIs ) roughnessFactor = wkRough;")
    .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nif ( wkIs ) metalnessFactor = wkMetal;")
    .replace("#include <aomap_fragment>", "#include <aomap_fragment>\nif ( wkIs ) wkSky( normal, normalize( vViewPosition ), reflectedLight );");
  };
  function feed(sh) { if (!TEX.value) TEX.value = noise(); sh.uniforms.wkTex = TEX; sh.uniforms.wkNight = NIGHT; sh.uniforms.wkWet = WET; sh.uniforms.wkAt = POST; }
  function patch(sh, fix) {
    const v = sh.vertexShader, f = sh.fragmentShader;
    if (v.indexOf("#include <project_vertex>") < 0 || f.indexOf("#include <color_fragment>") < 0 || f.indexOf("#include <normal_fragment_maps>") < 0 && f.indexOf("#include <normal_fragment_begin>") < 0) return;
    feed(sh); sh.uniforms.wkFix = { value: fix };
    sh.vertexShader = v.replace("#include <common>", "#include <common>\n" + V_HEAD).replace("#include <project_vertex>", "#include <project_vertex>" + V_BODY);
    const at = f.indexOf("#include <normal_fragment_maps>") >= 0 ? "#include <normal_fragment_maps>" : "#include <normal_fragment_begin>";
    // (vViewPosition is declared after common: the wall's own functions go where main begins)
    sh.fragmentShader = OURS(f.replace("void main() {", F_HEAD + "void main() {"))
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = wkWall( diffuseColor.rgb );")
      .replace(at, at + "\nif ( wkIs ) normal = normalize( normal + wkBump );");
  }

  /* THE SAME STUFF ON WHAT IS NO BOX: the triangles a house is covered with (city/facades/house_skin.js) know their own face, where
     their courses start, and which of them lies under an eave, a sill or at the foot. Kinds 1 and 7, and three of their own: 8
     split stone in courses, 9 block, 10 mud. The pool's text says, before .vert: mat3 hA its corner's axes in the world, hO where
     that corner is, hN hT hB the face, float hK the kind, hY what to add to the height, hW its wear, hZ its zone; vHk.w runs up
     the zone. Where no kind is set .frag does what the pool has always done (other). */
  const COVER = {
    vars: "varying vec3 vWkP;\nvarying vec3 vWkN;\nflat varying vec4 vWkA;\nflat varying vec3 vWkC;\nuniform vec3 wkAt;\n",
    vert: "  { bool up = abs( hN.y ) > 0.6; vec2 t = up ? vec2( 1.0, 0.0 ) : floor( normalize( hT.xz ) * 4096.0 + 0.5 ) / 4096.0;\n" +
      "    vWkP = hA * transformed + ( hO - wkAt ); vWkN = hN; vWkA = vec4( t, dot( wkAt.xz, t ), hK ); if ( up ) { vWkA.y = wkAt.z; if ( hK > 0.5 ) vWkA.w += 16.0; } vWkC = vec3( dot( wkAt.xz, hB.xz ) + hY, hW, hZ ); }\n",
    none: "vWkP = vec3( 0.0 ); vWkN = vec3( 0.0, 1.0, 0.0 ); vWkA = vec4( 0.0 ); vWkC = vec3( 0.0 );\n",
    frag: function (sh, head, other) {
      feed(sh);
      sh.fragmentShader = OURS(sh.fragmentShader.replace("void main() {", "#define WK_HOUSE\n" + head + "\n" + F_HEAD + "void main() {"))
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif ( vWkA.w > 0.5 ) { diffuseColor.rgb = wkWall( diffuseColor.rgb ); normal = normalize( normal + wkBump ); } else " + other);
    },
  };

  function wear(m, kind) {
    const prev = OWN.call(m, "onBeforeCompile") ? m.onBeforeCompile : null, key = OWN.call(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "";
    const fix = kind == null ? -1 : kind;
    m._cbzWallSkin = true;
    m.onBeforeCompile = function (sh, r) { if (prev) prev.call(this, sh, r); patch(sh, fix); };
    m.customProgramCacheKey = function () { return key + "|wall9" + (LOW ? "l" : ""); };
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
    noise: noise,                            // (the rooms' surfaces read the same sheet: city/fitout.js)
    stand: STAND,
    cover: COVER,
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
