/* ============================================================
   systems/smokeair.js — THE SMOKE ONE STANDS IN (CBZ.smokeAir).

   Owner, 2026-12-24: "being inside smoke like a fire in a building you are in or a
   bomb fell or a volcano all smoke situations".

   Smoke was something seen from outside: flat puffs that cut the picture, or a box
   with a march in it that knew nothing of what stood in it, so a man in a cloud was
   either wholly before it or wholly behind it, and walking in was a jump.

   HERE THE SMOKE IS PART OF THE AIR. Every material of the game already asks the
   fog chunk (core/renderer.js installFog, core/groundmask.js) what the air between
   the eye and this very point does to it. This file adds the smoke to that
   question: from the eye to the surface, through every body of smoke on the way,
   how much light is lost and how much comes in from the side. So a wall, a hand,
   a pane, the sky behind it are each veiled by exactly the smoke before them; there
   is no card, no layer, no edge where one goes in, no second pass, no picture
   copied, and it costs nothing (one comparison) while the air is clear.

   TWO KINDS OF BODY
     cloud   a rounded body in the open: the dust of a fall, a grenade's bank, gas,
             ash. Its rim is torn by the noise; the sun is lost on its way in.
     air     a cloud so wide that it is the weather: it is as bright as the haze behind it
     room    a box (turned as the house is turned): smoke hangs from the ceiling
             down to a soft underside, thinner air under it. The share of the ray in
             the layer is worked out exactly, not sampled, so it has no steps.
   LAMPS     fire, headlamps, torches, muzzle flashes: light scattered in the smoke
             along the way (a cone for those that have a direction).

   The noise is worked out, not looked up: no texture unit in two hundred programs,
   nothing to load. It stands in the world and drifts with the body, so it does not
   swim when the head turns.

   systems/smokebodies.js decides WHAT smoke there is; this file only draws it and
   answers how far one sees through it:
     put(rec) / drop(rec)     a body (fields: see blank())
     lamp(rec) / dropLamp     a light in it
     hold                     the box of the house he stands in: a cloud in the
                              street is thinner in there by its `leak`
     clear(ax,ay,az,bx,by,bz) how much light gets from one place to another, 0..1
     thick(x,y,z)             extinction there, per metre (sight is about 3 / it)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.smokeAir) return;
  const DEV = CBZ.deviceClass, PHONE = DEV === "phone", TABLET = DEV === "tablet";
  const NV = PHONE ? 6 : TABLET ? 7 : 10, NL = PHONE ? 4 : 6, STEPS = PHONE ? 7 : TABLET ? 10 : 18;
  const HEAD = 6, VEC = 6, LV = 3, AT_L = HEAD, AT_V = HEAD + NL * LV, TOTAL = AT_V + NV * VEC;

  const CUTT = PHONE ? "0.03" : "0.015";
  let GLSL = `
uniform vec4 cbzSmk[ ${TOTAL} ];
float cbzPow = 1.0;                             // the lamps of the room the far end is in: 1 they burn, 0 the current is gone
float cbzSg( vec3 p ) { return dot( sin( p ), cos( p.yzx ) ); }
// lumps with round backs and sharp folds, about 0..1, middle 0.5
float cbzSn( vec3 p ) {
  float a = cbzSg( p );
  vec3 q = mat3( 0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6 ) * p * 2.07 + a * vec3( 0.45, -0.35, 0.4 );
  float b = cbzSg( q );
  q = q.zxy * 2.13 + b * vec3( 0.4, 0.45, -0.35 );
  return min( 1.0, abs( a ) * 0.38 + abs( b ) * 0.26 + abs( cbzSg( q ) ) * 0.15 );
}
// the two broad ones of it: enough to say on which side the light is
float cbzSb( vec3 p ) {
  float a = cbzSg( p );
  return abs( a ) * 0.38 + abs( cbzSg( mat3( 0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6 ) * p * 2.07 + a * vec3( 0.45, -0.35, 0.4 ) ) ) * 0.26 + 0.1;
}
float cbzSf( float y, float w ) { float k = y / w; return k > 12.0 ? y : w * log( 1.0 + exp( max( k, -30.0 ) ) ); }
// rgb: the colour of the smoke seen on the way, a: what is left of the light from the far end
vec4 cbzSmokeOn( vec3 v ) {
  float D = length( v ), T = 1.0; mat3 R = mat3( viewMatrix );
  vec3 rd = ( v / max( D, 1e-4 ) ) * R, ro = -viewMatrix[ 3 ].xyz * R, S = vec3( 0.0 ), L = cbzSmk[ 1 ].xyz;
  float jit = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  float N = cbzSmk[ 0 ].w, ph = dot( rd, L ); ph = 0.72 + 0.9 * pow( max( ph, 0.0 ), 6.0 ) + 0.2 * ph * ph;
  int nv = int( cbzSmk[ 0 ].x + 0.5 ), nl = int( cbzSmk[ 0 ].y + 0.5 );
  vec4 H0 = cbzSmk[ 3 ], H1 = cbzSmk[ 4 ];
  for ( int i = 0; i < ${NV}; i ++ ) {
    if ( i >= nv || T < ${CUTT} ) break;
    int k = ${AT_V} + i * ${VEC};
    vec4 A = cbzSmk[ k ], B = cbzSmk[ k + 1 ], C = cbzSmk[ k + 2 ], E = cbzSmk[ k + 3 ], O = cbzSmk[ k + 4 ], F = cbzSmk[ k + 5 ];
    vec3 o = ro - A.xyz, d = rd, l = L; mat2 M = mat2( C.x, C.y, -C.y, C.x );
    o.xz = M * o.xz; d.xz = M * d.xz; l.xz = M * l.xz;
    float ta, tb; bool room = A.w > 0.5 && A.w < 1.5;
    if ( room ) {
      vec3 iv = 1.0 / ( d + vec3( 1e-6 ) * ( step( 0.0, d ) * 2.0 - 1.0 ) ), a = ( -B.xyz - o ) * iv, b = ( B.xyz - o ) * iv, lo = min( a, b ), hi = max( a, b );
      ta = max( lo.x, max( lo.y, lo.z ) ); tb = min( hi.x, min( hi.y, hi.z ) );
    } else {
      vec3 q = o / B.xyz, e = d / B.xyz; float a = dot( e, e ), b = dot( q, e ), h = b * b - a * ( dot( q, q ) - 1.0 - 0.5 * C.w );
      if ( h <= 0.0 ) continue;
      h = sqrt( h ); ta = ( -b - h ) / a; tb = ( -b + h ) / a;
    }
    if ( room && ta < D && tb > D - 0.4 ) cbzPow = min( cbzPow, F.w );
    ta = max( ta, 0.0 ); if ( min( tb, D ) <= ta ) continue;
    // (no further than one sees in it: the steps are spent where they show. And they are laid by the body, not by what
    // stands in it: laid by the ground they ran over it in ripples)
    if ( ! room ) tb = min( tb, ta + 9.0 / B.w + 0.7 * min( B.x, min( B.y, B.z ) ) );
    float inn = clamp( ( 1.1 - dot( o / B.xyz, o / B.xyz ) ) * 3.0, 0.0, 1.0 );      // (how far in the eye is itself)
    vec3 e = l / B.xyz; float ea = 1.0 / dot( e, e ), len = tb - ta, t = ta, lum = dot( E.rgb, vec3( 0.333 ) );
    for ( int j = 0; j < ${STEPS}; j ++ ) {
      float u = ( float( j ) + 1.0 ) / N; if ( u > 1.001 || T < ${CUTT} ) break;
      float t1 = ta + len * u * ( 0.22 + 0.78 * u ), tm = mix( t, t1, 0.2 + 0.6 * jit ); if ( t >= D ) break; if ( t1 > D ) { t1 = D; tm = min( tm, D ); } float g = t1 - t;
      vec3 p = o + d * tm, w = ro + rd * tm; if ( ! room ) { vec3 q = p / B.xyz; if ( dot( q, q ) > 1.0 + 0.5 * C.w ) { t = t1; continue; } }
      vec3 nq = ( w - O.xyz ) * O.w; float n = mix( 0.5, cbzSn( nq ), 1.0 / ( 1.0 + 0.10 * g * g * O.w * O.w ) ), den, near = 1.0,      // (no finer than the steps can carry)
            day = F.w; vec3 amb = F.rgb;
      if ( room ) {
        float yl = C.z + ( abs( cbzSg( nq * vec3( 0.55, 0.2, 0.55 ) ) ) - 0.6 ) * C.w * 1.6, ya = o.y + d.y * t - yl, yb = o.y + d.y * t1 - yl, dy = yb - ya;
        float up = abs( dy ) > 0.02 ? ( cbzSf( yb, C.w ) - cbzSf( ya, C.w ) ) / dy : 1.0 / ( 1.0 + exp( -clamp( 0.5 * ( ya + yb ) / C.w, -30.0, 30.0 ) ) );
        // streaks that pass close by; and it is darkest under the ceiling, the floor gives light back
        float s1 = min( 1.0, 0.72 * abs( cbzSg( nq * 2.3 + n * 2.0 + vec3( 0.0, tm * 0.2, 0.0 ) ) ) );
        den = mix( E.w, 1.0, clamp( up, 0.0, 1.0 ) ) * ( 0.35 + 0.65 * n + 0.65 * s1 );
        amb *= mix( 1.45, 0.62, clamp( 0.5 + 0.5 * p.y / B.y, 0.0, 1.0 ) ) * ( 0.55 + 0.5 * n + 0.42 * s1 ); day = 0.0;
      } else {
        vec3 q = p / B.xyz; float r2 = dot( q, q ), rim = 1.0 - r2 + ( n - 0.5 ) * C.w;
        den = smoothstep( 0.0, E.w, rim );
        if ( den > 0.0 ) {
          // drifting shreds close to the eye, whatever the size of the body
          float nr = 1.0 / ( 1.0 + 0.04 * tm * tm ), s1 = min( 1.0, 0.75 * abs( cbzSg( ( w - O.xyz ) * vec3( 1.5, 1.9, 1.5 ) + n * 3.0 ) ) );
          den *= 0.60 + 0.80 * mix( 0.5, s1, nr ); near = mix( 1.0, ( 0.50 + 0.62 * s1 + 0.44 * n ) * ( 1.0 + 0.45 * rd.y ), nr * inn );
          float b = dot( q, e ) * ea, way = -b + sqrt( max( b * b - ( r2 - 1.0 ) * ea, 0.0 ) ), od = way * B.w * 0.55;
          float lump = clamp( 0.66 + ( n - ( T > 0.2 ? cbzSb( nq + L * 0.5 ) : 0.5 ) ) * 1.25, 0.2, 1.2 );
          if ( A.w > 1.5 ) { amb *= 0.8 + 0.4 * n; } else { day *= lump * ( exp( -od ) * ph + ( lum * lum * 0.5 + lum * 0.24 ) / ( 1.0 + 0.22 * od ) );
          float dn = min( max( 0.0, ( 0.7 - q.y ) * B.y ) * 0.5, max( 0.0, 1.0 - sqrt( r2 ) ) * min( B.x, min( B.y * 1.6, B.z ) ) * 1.1 ) * B.w; amb *= ( 0.35 + 0.65 * lump ) * mix( 1.0 / ( 1.0 + dn ), 1.0 / ( 1.0 + 0.16 * dn ), sqrt( lum ) ); }
        }
        if ( H1.w > 0.0 ) { vec2 h = w.xz - H0.xy; h = abs( vec2( H1.x * h.x - H1.y * h.y, H1.y * h.x + H1.x * h.y ) ) - H0.zw; if ( max( h.x, h.y ) < 0.0 && w.y < H1.z ) { den *= C.z; day *= 0.15; } }
      }
      if ( den > 0.001 ) {
        float a = 1.0 - exp( -den * B.w * g ); vec3 li = ( amb + cbzSmk[ 2 ].rgb * day ) * ( 0.72 + 0.56 * n ) * near;
        for ( int m = 0; m < ${NL}; m ++ ) {
          if ( m >= nl ) break;
          vec4 P = cbzSmk[ ${AT_L} + m * 3 ], Q = cbzSmk[ ${AT_L + 1} + m * 3 ], W = cbzSmk[ ${AT_L + 2} + m * 3 ];
          // all of this step's share at once (one over the square of the distance has a sum of its own): a lamp is
          // never stepped over. e: where the ray passes it, H: how near
          vec3 z = ro - P.xyz; float e1 = -dot( z, rd ), H = sqrt( max( dot( z, z ) - e1 * e1, 0.0 ) + P.w );
          float f = ( atan( ( t1 - e1 ) / H ) - atan( ( t - e1 ) / H ) ) / ( H * max( g, 1e-3 ) ); z += rd * clamp( e1, t, t1 ); float zl = length( z );
          f *= exp( -zl * min( B.w * 0.45, 0.8 ) );
          if ( W.w > 0.0 ) f *= smoothstep( W.w, mix( W.w, 1.0, 0.45 ), dot( z, W.xyz ) / max( zl, 0.01 ) );
          li += Q.rgb * f;
        }
        S += T * a * E.rgb * li; T *= 1.0 - a;
      }
      t = t1;
    }
  }
  // (the march stops where next to nothing is left: that rest is nothing, or it stands there in rings)
  return vec4( S / max( 1.0 - T, 1e-4 ), max( 0.0, ( T - ${CUTT} ) / ( 1.0 - ${CUTT} ) ) );
}
// a screen, a lit sign (toneMapped: false): its own colour goes to the glass as it is, the smoke before it does not. Where the
// picture itself is not toned either (a mirror, a camera's feed) nothing is
vec3 cbzSmokeTone( vec3 k ) {
  #ifdef TONE_MAPPING
    k = toneMapping( k );
  #else
    if ( linearToOutputTexel( vec4( 0.5 ) ).r > 0.6 ) k = CustomToneMapping( k );
  #endif
  return linearToOutputTexel( vec4( k, 1.0 ) ).rgb;
}
// for what is drawn with its own shader and its light already multiplied by its cover: fire, a flash
void cbzSmokeVeil( inout vec4 c, vec3 v ) { if ( cbzSmk[ 0 ].x < 0.5 ) return; vec4 s = cbzSmokeOn( v ); if ( s.a < 0.9985 ) c.rgb = c.rgb * s.a + cbzSmokeTone( s.rgb ) * ( 1.0 - s.a ) * c.a; }
void cbzSmokeOver( inout vec4 c, vec3 v ) {
  if ( cbzSmk[ 0 ].x < 0.5 ) return;
  vec4 s = cbzSmokeOn( v ); if ( s.a > 0.9985 ) return;
  float t = pow( max( s.a, 1e-4 ), 0.5 );      // (it shines: seen further than what is only lit)
  c.rgb = c.rgb * t + cbzSmokeTone( s.rgb ) * ( 1.0 - t ) * c.a;
}
// where this point is, before the lens, from nothing but the picture itself (own(), below)
vec3 cbzSmokeAt() {
  vec4 P = cbzSmk[ 5 ]; float z = gl_FragCoord.z * 2.0 - 1.0; z = 2.0 * P.z * P.w / ( P.w + P.z - z * ( P.w - P.z ) );
  return vec3( ( gl_FragCoord.xy / vec2( cbzSmk[ 0 ].z, cbzSmk[ 1 ].w ) * 2.0 - 1.0 ) * P.xy * z, -z );
}
// light laid on top of the picture: there is only less of it. (premultiplied: k 1; by its alpha: k 0)
void cbzSmokeLess( inout vec4 c, float k ) { if ( cbzSmk[ 0 ].x < 0.5 ) return; float t = pow( max( cbzSmokeOn( cbzSmokeAt() ).a, 1e-4 ), 0.6 ); c.rgb *= mix( 1.0, t, k ); c.a *= t; }
// a stain that only darkens what is under it (blood): through smoke it darkens less
void cbzSmokeStain( inout vec4 c, float k ) { if ( cbzSmk[ 0 ].x < 0.5 ) return; float t = cbzSmokeOn( cbzSmokeAt() ).a; c.rgb = mix( vec3( 1.0 ), c.rgb, t ); c.a *= mix( 1.0, t, k ); }
// a cloud, a fleck with an edge of its own: it goes over into the smoke's colour
void cbzSmokeMix( inout vec4 c ) { if ( cbzSmk[ 0 ].x < 0.5 ) return; vec4 s = cbzSmokeOn( cbzSmokeAt() ); if ( s.a < 0.9985 ) c.rgb = mix( cbzSmokeTone( s.rgb ), c.rgb, s.a ); }
// em: what the thing gives off itself (a lamp's glass, a screen), 0..1
void cbzSmokeIn( inout vec4 c, vec3 v, float em ) {
  if ( cbzSmk[ 0 ].x < 0.5 ) return;
  vec4 s = cbzSmokeOn( v );
#if defined( USE_FOG ) || defined( OPAQUE )
  if ( cbzPow < 0.99 ) c.rgb *= mix( mix( 0.55, 0.06, em ), 1.0, cbzPow );
#endif
  if ( s.a > 0.9985 ) return;
#ifdef CBZ_STAIN
  c.rgb = mix( vec3( 1.0 ), c.rgb, s.a );
#elif defined( USE_FOG ) || defined( OPAQUE )
  vec3 k = cbzSmokeTone( s.rgb );
  // what shines is seen further than what is only lit: about 8 / K against 3 / K
  // (the sky is bright, but it is no lamp: seen as one it burnt every cloud's rim white)
  float hot = em * cbzPow * step( dot( v, v ), 160000.0 );
  c.rgb = mix( k, c.rgb, pow( max( s.a, 1e-4 ), 1.0 - 0.55 * hot ) );
#else
  c.a *= s.a;                                  // (light drawn on top of the picture: there is only less of it)
#endif
}
`;
  CBZ.smokeAirGLSL = "";                       // (systems/volfx.js: a shader of its own takes this in)
  const state = { on: false, why: "" };
  (function install() {
    const SC = THREE.ShaderChunk, SL = THREE.ShaderLib;
    if (!SC || !SL || !CBZ.programUniforms) { state.why = "no chunks here"; return; }
    if (String(SC.fog_fragment).indexOf("cbzFogV") < 0) { state.why = "installFog is not there"; return; }
    const G = "#if defined( CBZ_SMK ) && ! defined( USE_FOG )\n";
    SC.fog_pars_vertex += "\n" + G + "  varying vec3 cbzFogV;\n#endif\n";
    SC.fog_vertex += "\n" + G + "  cbzFogV = mvPosition.xyz;\n#endif\n";
    const TM = String(SC.tonemapping_pars_fragment), mine = TM.indexOf("RRTAndODTFit") >= 0 && TM.indexOf("CustomToneMapping") >= 0;
    if (!mine) { state.why = "no curve"; return; }
    const STUB = "\nvec3 cbzSmokeAt() { return vec3( 0.0 ); }\nvoid cbzSmokeVeil( inout vec4 c, vec3 v ) {}\nvoid cbzSmokeOver( inout vec4 c, vec3 v ) {}\nvoid cbzSmokeLess( inout vec4 c, float k ) {}\nvoid cbzSmokeStain( inout vec4 c, float k ) {}\nvoid cbzSmokeMix( inout vec4 c ) {}\nvoid cbzSmokeIn( inout vec4 c, vec3 v, float em ) {}\n";
    GLSL = "#ifdef CBZ_SMOKE_ACTIVE\n#ifndef TONE_MAPPING\n" + TM + "\n#endif\n" + GLSL + "#else\n" + STUB + "#endif\n";
    SC.fog_pars_fragment += "\n" + G + "  varying vec3 cbzFogV;\n#endif\n#if defined( USE_FOG ) || defined( CBZ_SMK )\n" + GLSL + "#endif\n";
    SC.fog_fragment += "\n#if defined( CBZ_SMOKE_ACTIVE ) && ( defined( USE_FOG ) || defined( CBZ_SMK ) )\n  #if defined( LAMBERT ) || defined( PHONG ) || defined( STANDARD ) || defined( TOON )\n  cbzSmokeIn( gl_FragColor, cbzFogV, smoothstep( 0.2, 1.0, max( totalEmissiveRadiance.r, max( totalEmissiveRadiance.g, totalEmissiveRadiance.b ) ) ) );\n  #else\n  cbzSmokeIn( gl_FragColor, cbzFogV, smoothstep( 0.45, 0.95, max( gl_FragColor.r, max( gl_FragColor.g, gl_FragColor.b ) ) ) );\n  #endif\n#endif\n";
    // (three's own kinds have their place in the lens at hand, fog or none: the sky's dome, a glow, a sign; skip shadow/dashed/matcap)
    for (const k of ["basic", "lambert", "phong", "standard", "physical", "toon", "points", "sprite"]) {
      const s = SL[k]; if (!s || s.fragmentShader.indexOf("CBZ_SMK") >= 0 || s.vertexShader.indexOf("<fog_vertex>") < 0) continue;
      s.vertexShader = "#define CBZ_SMK 1\n" + s.vertexShader; s.fragmentShader = "#define CBZ_SMK 1\n" + s.fragmentShader;
    }
    state.on = true; CBZ.smokeAirGLSL = GLSL;
  })();
  const push = state.on ? CBZ.programUniforms({ cbzSmk: TOTAL * 4 }) : null;
  const U = new Float32Array(TOTAL * 4);

  // ------------------------------------------------------------------ the bodies
  const LIST = [], LAMPS = [], pick = [];
  function blank() {
    return { kind: 0,                 // 0 cloud, 1 room, 2 air
      x: 0, y: 0, z: 0, hx: 1, hy: 1, hz: 1, c: 1, s: 0,
      k: 0,                       // extinction at its thickest, per metre
      yl: 0, soft: 0.25, low: 0,  // room: the underside over its middle, how soft, the share of the smoke in the air below
      rag: 1.1, edge: 0.5, leak: 1,       // cloud: how torn, how soft its rim, how much of it gets into the house he is in
      ox: 0, oy: 0, oz: 0, grain: 1,      // where the noise has drifted to; lumps per metre
      r: 0.5, g: 0.5, b: 0.5,             // its own colour: what share of the light it throws back
      ar: 0.3, ag: 0.3, ab: 0.3, sun: 1,  // the light round it, and its share of the sun
      seen: 0 };
  }
  const put = (v) => { if (LIST.indexOf(v) < 0) LIST.push(v); return v; }, drop = (v) => { const i = LIST.indexOf(v); if (i >= 0) LIST.splice(i, 1); };
  const lamp = (v) => { if (LAMPS.indexOf(v) < 0) LAMPS.push(v); return v; }, dropLamp = (v) => { const i = LAMPS.indexOf(v); if (i >= 0) LAMPS.splice(i, 1); };

  // ------------------------------------------------------------------ the light there is
  const SUN = { x: 0.3, y: 0.8, z: 0.4, r: 1, g: 1, b: 1 }, SKY = { r: 0.4, g: 0.42, b: 0.46 }, _v = new THREE.Vector3();
  function light() {
    const sun = CBZ.sun, hemi = CBZ.hemi;
    if (sun && sun.position) {
      _v.copy(sun.position); if (sun.target) _v.sub(sun.target.position); if (_v.lengthSq() > 1e-6) { _v.normalize(); SUN.x = _v.x; SUN.y = _v.y; SUN.z = _v.z; }
      const k = Math.min(2, sun.intensity) * 0.52; SUN.r = sun.color.r * k; SUN.g = sun.color.g * k; SUN.b = sun.color.b * k;
    }
    if (hemi) { const k = Math.min(2, hemi.intensity) * 0.85; SKY.r = (hemi.color.r * 0.8 + hemi.groundColor.r * 0.2) * k; SKY.g = (hemi.color.g * 0.8 + hemi.groundColor.g * 0.2) * k; SKY.b = (hemi.color.b * 0.8 + hemi.groundColor.b * 0.2) * k; }
  }

  // ------------------------------------------------------------------ to the card
  // (the clock of the noise is the bodies' own drift: nothing here runs by itself)
  const HOLD = { on: false, x: 0, z: 0, hx: 0, hz: 0, c: 1, s: 0, top: 0 };
  function worth(v, ex, ey, ez) {
    // how much of the picture it can take: its size over its distance, its thickness
    const R = Math.max(v.hx, v.hy, v.hz), d = Math.max(0, Math.hypot(v.x - ex, v.y - ey, v.z - ez) - R), od = v.k * Math.min(v.hx, v.hz) * 2;
    return (1 - Math.exp(-od)) * R / (R + d) * (d <= 0 ? 4 : 1);
  }
  /* A SHADER OF ITS OWN (a lamp far off, a spark, a flame on a car) knows nothing of the fog chunk, and shone through the
     thickest smoke as if none were there. Handed over once, where it is made, it takes the same air as everything else. */
  function own(m) {
    if (!state.on || !m) return m; const stain = m.blending === THREE.CustomBlending && (m.blendDst === THREE.SrcColorFactor || m.blendSrc === THREE.DstColorFactor);
    if (!m.isShaderMaterial) { if (stain) { m.defines = Object.assign(m.defines || {}, { CBZ_STAIN: 1 }); m.needsUpdate = true; } return m; }
    const has = m.fragmentShader.indexOf("<fog_pars_fragment>") >= 0; if (m.fragmentShader.indexOf("cbzSmk[") >= 0 || m.fragmentShader.indexOf("<fog_fragment>") >= 0) return m;
    const f = m.fragmentShader, end = f.lastIndexOf("}"), at = f.search(/void\s+main\s*\(/); if (end < 0 || at < 0) return m;
    const add = m.blending === THREE.AdditiveBlending, one = m.blending === THREE.CustomBlending && m.blendSrc === THREE.OneFactor;
    const call = stain ? "cbzSmokeStain( gl_FragColor, " + (m.blendSrc === THREE.ZeroFactor ? "0.0" : "1.0") + " );" : one && m.blendDst === THREE.OneMinusSrcAlphaFactor ? "cbzSmokeOver( gl_FragColor, cbzSmokeAt() );" : one || m.premultipliedAlpha ? "cbzSmokeLess( gl_FragColor, 1.0 );" : add ? "cbzSmokeLess( gl_FragColor, 0.0 );" : m.blending === THREE.CustomBlending ? "cbzSmokeLess( gl_FragColor, 1.0 );" : "cbzSmokeMix( gl_FragColor );";
    m.fragmentShader = f.slice(0, at) + (has ? "" : CBZ.smokeAirGLSL) + f.slice(at, end) + "\n  " + call + "\n}" + f.slice(end + 1); m.needsUpdate = true; return m;
  }
  const SIZE = new THREE.Vector2(1, 1);
  const CUT = 0.004;
  function syncSmokeFlag(active) {
    if (typeof globalThis !== "undefined") {
      if (active) globalThis.__cbzFragFlags = (globalThis.__cbzFragFlags | 0) | 2;
      else globalThis.__cbzFragFlags = (globalThis.__cbzFragFlags | 0) & ~2;
    }
  }
  syncSmokeFlag(false);
  function draw(dt) {
    if (!push) return;
    const cam = CBZ.camera; if (!cam) return;
    const ex = cam.position.x, ey = cam.position.y, ez = cam.position.z; pick.length = 0;
    for (const v of LIST) { v._w = v.k > 1e-4 ? worth(v, ex, ey, ez) : 0; if (v._w > CUT) pick.push(v); else v.seen = Math.max(0, v.seen - dt * 2); }
    if (!pick.length) { syncSmokeFlag(false); if (U[0] !== 0) { U[0] = 0; push.all(U, 4); } return; }
    syncSmokeFlag(true);
    // too many: the ones that take least of the picture go, by degrees and not at once
    pick.sort((a, b) => b._w - a._w);
    for (let i = 0; i < pick.length; i++) { const v = pick[i], want = i < NV - 1 || pick.length <= NV ? 1 : 0; v.seen += Math.max(-dt * 1.4, Math.min(dt * 1.4 + (v._new ? 0 : 1), want - v.seen)); v._new = true; }
    if (pick.length > NV) { const keep = pick.filter((v) => v.seen > 0.01).slice(0, NV); pick.length = 0; for (const v of keep) pick.push(v); }
    // near ones first: what is before hides what is behind
    for (const v of pick) { const c = v.c, s = v.s, dx = ex - v.x, dz = ez - v.z, a = Math.abs(c * dx - s * dz) - v.hx, b = Math.abs(s * dx + c * dz) - v.hz, h = Math.abs(ey - v.y) - v.hy; v._d = Math.max(a, b, h, 0) > 0 ? Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(h, 0)) : -1 / (1 + Math.max(v.hx, v.hz)); }
    pick.sort((a, b) => a._d - b._d);
    light(); CBZ.renderer.getDrawingBufferSize(SIZE);
    let o = 0; const w4 = (a, b, c, d) => { U[o++] = a; U[o++] = b; U[o++] = c; U[o++] = d; };
    const L = LAMPS.filter((q) => q.k > 0.002).sort((a, b) => Math.hypot(a.x - ex, a.y - ey, a.z - ez) / (0.2 + a.k) - Math.hypot(b.x - ex, b.y - ey, b.z - ez) / (0.2 + b.k)), nl = Math.min(NL, L.length);
    w4(pick.length, nl, SIZE.x, Math.max(4, Math.round(STEPS * (CBZ.qScale ? CBZ.qScale(0.6, 1) : 1))));
    w4(SUN.x, SUN.y, SUN.z, SIZE.y); w4(SUN.r, SUN.g, SUN.b, 1);
    w4(HOLD.x, HOLD.z, HOLD.hx, HOLD.hz); w4(HOLD.c, HOLD.s, HOLD.top, HOLD.on ? 1 : 0); { const e = cam.projectionMatrix.elements; w4(1 / e[0], 1 / e[5], cam.near, cam.far); }
    for (let i = 0; i < NL; i++) { const q = i < nl ? L[i] : null; if (!q) { o += 12; continue; } w4(q.x, q.y, q.z, q.size || 0.5); w4(q.r * q.k, q.g * q.k, q.b * q.k, 0); w4(q.dx || 0, q.dy || 0, q.dz || 0, q.cone || 0); }
    for (const v of pick) {
      w4(v.x, v.y, v.z, v.kind); w4(v.hx, v.hy, v.hz, v.k * v.seen); const rm = v.kind === 1; w4(v.c, v.s, rm ? v.yl : v.leak, rm ? v.soft : v.rag);
      w4(v.r, v.g, v.b, rm ? v.low : v.edge); w4(v.ox, v.oy, v.oz, v.grain); w4(v.ar, v.ag, v.ab, v.sun);
    }
    push.all(U, o);
  }

  // ------------------------------------------------------------------ how far one sees through it
  function density(v, x, y, z) {
    const dx = x - v.x, dy = y - v.y, dz = z - v.z, a = (v.c * dx - v.s * dz) / v.hx, b = (v.s * dx + v.c * dz) / v.hz, h = dy / v.hy;
    if (v.kind === 1) { if (a > 1 || a < -1 || b > 1 || b < -1 || h > 1 || h < -1) return 0; const u = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, (dy - v.yl) / v.soft)))); return v.k * (v.low + (1 - v.low) * u); }
    const e = (1 - a * a - b * b - h * h) / v.edge; if (e <= 0) return 0; const q = e > 1 ? 1 : e; let k = v.k * q * q * (3 - 2 * q);
    if (HOLD.on && v.leak < 1) { const X = x - HOLD.x, Z = z - HOLD.z; if (Math.abs(HOLD.c * X - HOLD.s * Z) < HOLD.hx && Math.abs(HOLD.s * X + HOLD.c * Z) < HOLD.hz && y < HOLD.top) k *= v.leak; }
    return k;
  }
  function thick(x, y, z) { let k = 0; for (let i = 0; i < LIST.length; i++) if (LIST[i].k > 1e-4) k += density(LIST[i], x, y, z); return k; }
  function clear(ax, ay, az, bx, by, bz) {
    const N = LIST.length; if (!N) return 1; const ux = bx - ax, uy = by - ay, uz = bz - az, D2 = ux * ux + uy * uy + uz * uz, D = Math.sqrt(D2); let od = 0;
    for (let i = 0; i < N; i++) {
      const v = LIST[i]; if (v.k * D < 0.05) continue; const R2 = v.hx * v.hx + v.hy * v.hy + v.hz * v.hz; let t = D2 > 1e-6 ? ((v.x - ax) * ux + (v.y - ay) * uy + (v.z - az) * uz) / D2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + ux * t - v.x, py = ay + uy * t - v.y, pz = az + uz * t - v.z; if (px * px + py * py + pz * pz > R2) continue;
      const half = Math.sqrt(R2) / (D + 1e-3), a = t - half > 0 ? t - half : 0, b = t + half < 1 ? t + half : 1, n = 5; let s = 0;
      for (let j = 0; j < n; j++) { const u = a + (b - a) * (j + 0.5) / n; s += density(v, ax + ux * u, ay + uy * u, az + uz * u); }
      od += s / n * (b - a) * D; if (od > 5) return 0;
    }
    return Math.exp(-od);
  }
  CBZ.smokeAir = { state: state, blank: blank, put: put, drop: drop, own: own, lamp: lamp, dropLamp: dropLamp, hold: HOLD, sun: SUN, sky: SKY, list: LIST, lamps: LAMPS, draw: draw, light: light, thick: thick, clear: clear,
    NV: NV,
    stats: function () { return { bodies: LIST.length, drawn: U[0], lamps: U[1], eye: CBZ.camera ? +thick(CBZ.camera.position.x, CBZ.camera.position.y, CBZ.camera.position.z).toFixed(3) : 0 }; } };
  if (CBZ.onAlways) CBZ.onAlways(94.8, function (dt) { draw(dt > 0 ? Math.min(dt, 0.1) : 0); });
})();
