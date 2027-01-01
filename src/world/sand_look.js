/* WHAT DRY SAND LOOKS LIKE, for every ground that is sand (frontier/land.js, world/textures_surface.js, city/biome_desert.js, the shore of every
   sea: world/water_shore.js, warlord/desert.js, battle/arenas/erg.js).

   Bare sand has nothing on it, so there are three things and no speckle:
     COLOUR   pale where the wind moves it, on crests and slip faces, redder on the old broad flanks and in the hollows, grey-buff
              gravel on some of the flats between. It changes over hundreds of metres and never from step to step.
     RIPPLES  a hand apart, half a finger high, across the wind, forking. They are light, not colour: a slope laid on the normal. They
              go with distance into nothing (the picture's own mips average them), so far sand neither shimmers nor changes its
              brightness. There are none where sand has just slid: there, faint tongues run down.
              From the knees down one sees the grains, a dark one here and there, and now and then one throws the sun back.
     THE DUNE'S OWN SHADOW  the shadow map ends seventy metres out. How high the land stands to the east and to the west of each point
              is known (world.js aHor), the sun goes over from the one to the other: long shadows, morning and evening, for nothing.

   One picture, 256 x 256, made here: r, g the ripples' slope; b the broad patches; a single grains.
   The formula is written twice, GLSL and JS (`soft`): change them together, and `key` with them.

     decl               GLSL: cbzSand the whole of it; cbzSandLie how it lies, for sand of another colour (a beach is shell and quartz); cbzSandGlint
     trod()             GLSL and its picture, for sand that people walk over all day: cbzSandTrod
     bare()             GLSL and its two pictures, for what lies where the sand is thin: cbzBare, stones, cracked mud, the crust of a salt pan,
                        the beds in a cliff
     dress(m, o)        a plain Lambert's or Phong's material that is sand                                                                  */
(function (C) {
  "use strict";
  const N = 256, TILE = 4.8, FINE = 0.83, WIND = (C.dunes && C.dunes.WIND) || { x: 0.9397, z: 0.3420 };
  const PALE = [0.480, 0.319, 0.180], RED = [0.420, 0.243, 0.118], GRAVEL = [0.345, 0.268, 0.186];
  const { floor, sqrt, imul, min, max, abs, exp, cos, PI } = Math;
  const sm = (a, b, v) => { v = (v - a) / (b - a); v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); }, mix = (a, b, t) => a + (b - a) * t;
  let BYTES = null, TEX = null;
  /* Ripples draw themselves: noise, let through only at one wavelength and one direction, pushed to its limits and let through again. After three
     rounds there are crests, and where two sets of them do not fit they fork, as they do in sand. */
  function bytes() {
    if (BYTES) return BYTES;
    const h1 = (i, s) => { let h = imul(i | 0, 374761393) ^ imul(s | 0, 668265263); h = imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    let a = new Float32Array(N * N), b = new Float32Array(N * N); for (let i = 0; i < N * N; i++) a[i] = h1(i, 71) - 0.5;
    const kern = (r, f) => { const K = new Float32Array(2 * r + 1); for (let i = -r; i <= r; i++) K[i + r] = f(i); return K; };
    const U = kern(14, (i) => cos(2 * PI * i / 6.4) * exp(-i * i / 72)), V = kern(13, (i) => exp(-i * i / 72)), line = new Float32Array(N + 64);
    const pass = (src, dst, K, sx, sy) => { const r = K.length >> 1; for (let j = 0; j < N; j++) { for (let i = -r; i < N + r; i++) line[i + r] = src[j * sy + ((i + N) & 255) * sx]; for (let i = 0; i < N; i++) { let t = 0; for (let k = 0; k <= 2 * r; k++) t += line[i + k] * K[k]; dst[j * sy + i * sx] = t; } } };
    for (let q = 0; q < 3; q++) { pass(a, b, U, 1, N); pass(b, a, V, N, 1); let e = 0; for (let i = 0; i < N * N; i++) e += a[i] * a[i]; e = 1 / sqrt(e / (N * N)); for (let i = 0; i < N * N; i++) a[i] = Math.tanh(a[i] * e * 1.1); }
    const at = (x, y) => a[(y & 255) * N + (x & 255)], vn = (x, y, p, s) => { x = x / N * p; y = y / N * p; const i = floor(x), j = floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), h = (m, n) => h1((n % p) * 911 + (m % p), s); return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v); };
    BYTES = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      // (steeper down the wind than up it: a crest leans)
      const k = (y * N + x) * 4, dx = (at(x + 1, y) - at(x - 1, y)) * 0.5, dy = (at(x, y + 1) - at(x, y - 1)) * 0.5, gx = dx * (dx < 0 ? 1.25 : 0.85);
      BYTES[k] = max(0, min(255, 127.5 + 127.5 * gx)); BYTES[k + 1] = max(0, min(255, 127.5 + 127.5 * dy));
      BYTES[k + 2] = 255 * sm(0.16, 0.84, 0.50 * vn(x, y, 5, 3) + 0.27 * vn(x, y, 11, 4) + 0.15 * vn(x, y, 23, 5) + 0.08 * vn(x, y, 47, 6)); BYTES[k + 3] = 255 * (0.62 * h1(k, 9) + 0.38 * h1((y >> 1) * N + (x >> 1), 10));
    }
    return BYTES;
  }
  function tex() {
    if (TEX) return TEX;
    const t = new THREE.DataTexture(bytes(), N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = C.deviceClass === "phone" ? 4 : 8; t.name = "sand"; t.needsUpdate = true;
    if (!C.keepTextures && C.deviceClass === "phone" && C.freeDataAfterUpload) C.freeDataAfterUpload(t);
    return (TEX = t);
  }
  const v3 = (c) => "vec3(" + c.map((v) => v.toFixed(3)).join(",") + ")", W2 = "vec2(" + WIND.x.toFixed(4) + "," + WIND.z.toFixed(4) + ")", X2 = "vec2(" + (-WIND.z).toFixed(4) + "," + WIND.x.toFixed(4) + ")";
  const decl = `
#ifndef CBZ_SAND
#define CBZ_SAND
uniform sampler2D uSandT;
uniform vec2 uSandAir;
float cbzSdH( vec2 p ) { p = mod( p, 289.0 ); vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float cbzSdN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( cbzSdH( i ), cbzSdH( i + vec2( 1.0, 0.0 ) ), f.x ), mix( cbzSdH( i + vec2( 0.0, 1.0 ) ), cbzSdH( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
#ifdef CBZ_GR
float cbzSdAO = 1.0, cbzSdLow = 0.5; vec2 cbzSdRun = vec2( 0.0 );
// how high a ripple stands at q, 0..1: its slope a quarter of a wave up the wind (a wave's slope runs a quarter ahead of it, and only the slope is kept)
float cbzSdUp( vec2 q, vec2 dx, vec2 dy ) { return clamp( 0.5 + 1.3 * ( textureGrad( uSandT, ( q - vec2( 0.030, 0.0 ) ) / ${TILE.toFixed(1)}, dx, dy ).r - 0.5 ), 0.0, 1.0 ); }
#endif
// the ragged line where it ends, against grass or stone: 0..1
float cbzFray( vec2 p ) { return cbzSdN( p * 0.45 ) * 0.45 + cbzSdN( p * 2.1 ) * 0.35 + cbzSdN( p * 9.0 ) * 0.20; }
/* how it lies. c: its colour, shaded by grain and ripple; given back: the slope they add to the ground, east and south
   broad: the great patches here; slip: it slid here; stony: gravel; rip: how many of its ripples it has. Everything but c is 0..1 */
vec2 cbzSandLie( inout vec3 c, vec3 wp, vec3 n, float eye, float broad, float slip, float stony, float rip ) {
  if ( eye > 95.0 ) return vec2( 0.0 );
  if ( slip > 0.5 ) {
    // where it slid: tongues down the slope, a step wide
    vec2 dn = n.xz / max( length( n.xz ), 0.01 ), ac = vec2( -dn.y, dn.x );
    vec4 t = texture2D( uSandT, vec2( dot( wp.xz, ${X2} ) / 31.0, wp.y / 44.0 ) );     // (across the wind, and not across this pixel's own slope: three kilometres out a hair's turn of that is a step)
    float k = ( slip - 0.5 ) * 2.0 * ( 1.0 - smoothstep( 40.0, 95.0, eye ) );
    c *= 1.0 + ( t.r - 0.5 ) * 0.10 * t.b * k; return ac * ( t.r - 0.5 ) * 0.30 * t.b * k;
  }
  float k = ( 1.0 - 2.0 * slip ) * ( 1.0 - 0.9 * stony ) * rip; vec2 q = vec2( dot( wp.xz, ${W2} ) + broad * 26.0, dot( wp.xz, ${X2} ) );
  vec4 a = texture2D( uSandT, vec2( q.x + q.y * 0.07, q.y ) / 15.7 + 0.37 ); c *= 1.0 + ( a.b - 0.5 ) * 0.30 * stony * ( 1.0 - smoothstep( 45.0, 95.0, eye ) ); vec2 r = ( a.rg - 0.5 ) * 0.20 * ( 1.0 - smoothstep( 45.0, 95.0, eye ) );
  if ( eye < 40.0 ) {
#ifdef CBZ_GR
    // (its caller has said GR_BEGIN; who has not gets no relief)
    vec2 gx = vec2( dot( grAx, ${W2} ), dot( grAx, ${X2} ) ), gy = vec2( dot( grAy, ${W2} ), dot( grAy, ${X2} ) ); if ( grDist <= 0.0 ) { gx = dFdx( q ); gy = dFdy( q ); }
    float gs = grNear * k * grSee( 0.06 ); cbzSdAO = 1.0; cbzSdLow = 0.5;
    if ( gs > 0.003 ) {
      // a crest hides the lee behind it: down the sight in four steps, and the crossing between the last two
      vec2 ry = vec2( dot( grRay, ${W2} ), dot( grRay, ${X2} ) ) * ( 0.010 * gs ), tx = gx / ${TILE.toFixed(1)}, ty = gy / ${TILE.toFixed(1)}; float z = 0.0, pz = 0.0, d = 1.0 - cbzSdUp( q, tx, ty ), pd = d;
      for ( int i = 0; i < 4; i++ ) { if ( z >= d ) break; pz = z; pd = d; z += 0.25; d = 1.0 - cbzSdUp( q + ry * z, tx, ty ); }
      float up = pd - pz, un = z - d; z = mix( pz, z, clamp( up / max( up + un, 1e-4 ), 0.0, 1.0 ) ); q += ry * z;
      cbzSdLow = mix( 0.5, z, gs ); cbzSdAO = 1.0 - 0.11 * z * gs; c *= 1.0 + ( 0.13 - 0.16 * z ) * gs;
    }
    vec4 b = textureGrad( uSandT, q / ${TILE.toFixed(1)}, gx / ${TILE.toFixed(1)}, gy / ${TILE.toFixed(1)} );
#else
    vec4 b = texture2D( uSandT, q / ${TILE.toFixed(1)} );
#endif
    float rk = ( 0.55 + 0.45 * a.b ) * ( 1.0 - smoothstep( 14.0, 40.0, eye ) ); r += ( b.rg - 0.5 ) * 0.38 * rk;
    c *= 1.0 + ( b.r - 0.5 ) * 0.17 * rk * k;      // (coarse pale grain on the ripple's back, fine dark dust in its lee: seen without a sun too)
    c *= 1.0 + ( b.a - 0.5 ) * mix( 0.16, 0.7, stony ) * ( 1.0 - smoothstep( 3.0, 12.0, eye ) );
    // the grains themselves
    if ( eye < 9.0 ) { float gk = 1.0 - smoothstep( 1.5, 9.0, eye ); 
#ifdef CBZ_GR
      vec4 d = textureGrad( uSandT, q / ${FINE.toFixed(2)} + 0.4, gx / ${FINE.toFixed(2)}, gy / ${FINE.toFixed(2)} );
#else
      vec4 d = texture2D( uSandT, q / ${FINE.toFixed(2)} + 0.4 );
#endif
      c *= 1.0 + ( d.a - 0.5 ) * 0.44 * gk; c *= 1.0 - 0.45 * smoothstep( 0.93, 0.98, d.a ) * gk; }
  }
  return ( ${W2} * r.x + ${X2} * r.y ) * k;
}
/* alb: linear albedo; dN: added to the world normal; wn: that normal, one long; eye: metres to the lens; amount: how much of it is sand
   level: how flat and low it lies, 0..1: there the wind leaves gravel */
void cbzSand( inout vec3 alb, inout vec3 dN, vec3 wp, vec3 wn, float eye, float amount, float level ) {
  float slip = smoothstep( 0.100, 0.140, 1.0 - wn.y ), broad = texture2D( uSandT, wp.xz / 710.0 ).b, mid = texture2D( uSandT, wp.zx / 83.0 + 0.2 ).b - 0.5;
  float stony = level * smoothstep( 0.52, 0.58, broad + mid * 0.16 );                       // (the sand lies over its rim in tongues)
  float pale = clamp( smoothstep( 0.30, 0.78, broad + ( wp.y - 13.0 ) * 0.010 ) + slip * 0.20, 0.0, 1.0 );
  vec3 c = mix( mix( ${v3(RED)}, ${v3(PALE)}, pale ), ${v3(GRAVEL)}, stony * 0.85 ) * ( 1.0 + mid * mix( 0.07, 0.22, stony ) );
  vec2 g = cbzSandLie( c, wp, wn, eye, broad, slip, stony, 1.0 );
  alb = mix( alb, c, amount ); dN -= vec3( g.x, 0.0, g.y ) * amount;
#ifdef CBZ_GR
  if ( eye < 40.0 && slip <= 0.5 ) { grAO = mix( grAO, cbzSdAO, amount ); grLow = mix( grLow, cbzSdLow, amount ); grLean *= 1.0 - amount; grRg = mix( grRg, 0.88, amount ); grShine = mix( grShine, 0.30 * grNear, amount ); }
#endif
}
// a grain's own face that throws the sun back, one in a hundred. fp: metres a pixel covers; H: halfway between the eye and the sun
float cbzSandGlint( vec2 p, float fp, vec3 H ) {
  if ( fp > 0.03 ) return 0.0; vec2 q = floor( p / exp2( floor( log2( max( fp, 0.0015 ) ) ) ) ); if ( cbzSdH( q + 11.0 ) < 0.990 ) return 0.0;
  return 0.18 * smoothstep( 0.985, 0.999, dot( normalize( vec3( cbzSdH( q + 3.3 ) - 0.5, 0.55, cbzSdH( q + 7.9 ) - 0.5 ) ), H ) ) * ( 1.0 - smoothstep( 0.004, 0.03, fp ) );
}
// the sun over the edge of the land: hor, its height to the east and to the west (tangent); L, where the light comes from
float cbzDuneShade( vec2 hor, vec3 L ) {
  float t = L.y / max( length( L.xz ), 0.001 ); return smoothstep( -0.035, 0.03, t - ( L.x > 0.0 ? hor.x : hor.y ) );
}
/* THE AIR OVER THE DESERT is dry. The street's haze closes at some five hundred metres, and the ridges stand further apart than that:
   one never saw two behind each other. x: how much of that haze is left there; y: the desert's own, pale by the kilometre. */
vec4 cbzAirMix( float eye, float amount ) { return vec4( 1.0 - amount * uSandAir.y, 1.0 - exp( -pow( eye / uSandAir.x, 1.6 ) ), 0.0, 0.0 ); }
#endif
`;
  // one channel at (u, v), 1 = one tile; far: how far its mips have averaged it
  function S(c, u, v) { const B = BYTES || bytes(); u = (u - floor(u)) * N - 0.5; v = (v - floor(v)) * N - 0.5; const i = floor(u), j = floor(v), a = u - i, b = v - j, p = (x, y) => B[((y & 255) * N + (x & 255)) * 4 + c]; return mix(mix(p(i, j), p(i + 1, j), a), mix(p(i, j + 1), p(i + 1, j + 1), a), b) / 255; }
  // extra: { level, foot: metres a pixel covers, dN: [0, 0, 0] (added to) }
  function soft(c, x, y, z, nx, ny, nz, dist, amount, extra) {
    const E = extra || {}, eye = dist == null ? 5 : dist, n = [nx, ny, nz];
    const slip = sm(0.100, 0.140, 1 - n[1]), broad = S(2, x / 710, z / 710), mid = S(2, z / 83 + 0.2, x / 83 + 0.2) - 0.5, stony = (E.level || 0) * sm(0.52, 0.58, broad + mid * 0.16), pale = max(0, min(1, sm(0.30, 0.78, broad + (y - 13) * 0.010) + slip * 0.20));
    let g = [0, 0], m = 1 + mid * mix(0.07, 0.22, stony);
    // (the card averages what is smaller than a pixel; here it is faded by hand)
    const mip = (w) => 1 - sm(0.25, 0.9, (E.foot || eye / 500) / w);
    if (eye < 95) {
      if (slip > 0.5) { const l = max(Math.hypot(n[0], n[2]), 0.01), ax = -n[2] / l, az = n[0] / l, t = S(0, (z * WIND.x - x * WIND.z) / 31, y / 44) - 0.5, k = (slip - 0.5) * 2 * (1 - sm(40, 95, eye)) * mip(0.8) * S(2, (z * WIND.x - x * WIND.z) / 31, y / 44); g = [ax * t * 0.30 * k, az * t * 0.30 * k]; m += t * 0.10 * k; }
      else {
        const k = (1 - 2 * slip) * (1 - 0.9 * stony), p = x * WIND.x + z * WIND.z + broad * 26, q = -x * WIND.z + z * WIND.x, u = (p + q * 0.07) / 15.7 + 0.37, v = q / 15.7 + 0.37, f = 0.20 * (1 - sm(45, 95, eye)) * mip(0.39); m += (S(2, u, v) - 0.5) * 0.30 * stony * (1 - sm(45, 95, eye)); let r0 = (S(0, u, v) - 0.5) * f, r1 = (S(1, u, v) - 0.5) * f;
        if (eye < 40) { const f2 = 0.38 * (0.55 + 0.45 * S(2, u, v)) * (1 - sm(14, 40, eye)) * mip(0.12), w0 = S(0, p / TILE, q / TILE) - 0.5; r0 += w0 * f2; m += w0 * f2 * 0.45 * k; r1 += (S(1, p / TILE, q / TILE) - 0.5) * f2; m += (S(3, p / TILE, q / TILE) - 0.5) * mix(0.16, 0.7, stony) * (1 - sm(3, 12, eye)) * mip(0.03);
          if (eye < 9) { const f3 = (1 - sm(1.5, 9, eye)) * mip(0.006), d = S(3, p / FINE + 0.4, q / FINE + 0.4); m *= (1 + (d - 0.5) * 0.44 * f3) * (1 - 0.45 * sm(0.93, 0.98, d) * f3); } }
        g = [(WIND.x * r0 - WIND.z * r1) * k, (WIND.z * r0 + WIND.x * r1) * k];
      }
    }
    for (let i = 0; i < 3; i++) c[i] = mix(c[i], mix(mix(RED[i], PALE[i], pale), GRAVEL[i], stony * 0.85) * m, amount);
    if (E.dN) { E.dN[0] -= g[0] * amount; E.dN[2] -= g[1] * amount; }
    return c;
  }
  // cbzSdH and cbzSdN, here
  const fr = (v) => v - floor(v), sdH = (x, y) => { x = x - 289 * floor(x / 289); y = y - 289 * floor(y / 289); const a = fr(x * 0.1031), b = fr(y * 0.1031), d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33); return fr((a + b + 2 * d) * (a + d)); };
  const noise = (x, y) => { const i = floor(x), j = floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return mix(mix(sdH(i, j), sdH(i + 1, j), u), mix(sdH(i, j + 1), sdH(i + 1, j + 1), u), v); };
  const uniforms = { uSandT: { value: null }, uSandAir: { value: { x: 1100, y: 1 } } };
  const GLINT = `#include <opaque_fragment>
#if NUM_DIR_LIGHTS > 0
{ float fp = 0.7 * length( fwidth( vSandP ) ); if ( fp < 0.03 ) gl_FragColor.rgb += directionalLights[ 0 ].color * cbzSandGlint( vSandP.xz, fp, normalize( inverseTransformDirection( directionalLights[ 0 ].direction, viewMatrix ) + normalize( cameraPosition - vSandP ) ) ) * cbzSandK * min( 1.0, 4.0 * reflectedLight.directDiffuse.g ); }
#endif`;
  /* A PLAIN LAMBERT OR PHONG MATERIAL THAT IS SAND (Gang City's erg and its buttes, Warlord's ground, NPC War's dunes), over whatever program it has already.
       o.hor     its mesh has aHor
       o.weight  how much of it is sand: true, its mesh says so in aSand; or GLSL, asked when the material's own colour is made
       o.tone    GLSL: how light it lies there
       o.flat    [y0, y1]: under y0 the ground is low enough for gravel to lie bare, over y1 it is not (3, 11)
       o.come    { value } 0..1, how much of it has come: a tile that arrives in view is dissolved in, by a second program, and wears the first from then on */
  function dress(m, o) {
    C.sandLook.ready; const own = typeof o.weight === "string", prev = m.onBeforeCompile, was = Object.prototype.hasOwnProperty.call(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "", low = o.flat || [3, 11];
    m.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      if (sh.vertexShader.indexOf("#include <project_vertex>") < 0 || sh.fragmentShader.indexOf("#include <color_fragment>") < 0) return;
      Object.assign(sh.uniforms, uniforms);
      const vary = "varying vec3 vSandP;\nvarying vec3 vSandN;\nvarying float vSandD;\n" + (o.hor ? "varying vec2 vHor;\n" : "") + (o.weight && !own ? "varying float vSandW;\n" : ""), at = own ? "#include <alphamap_fragment>" : "#include <color_fragment>";
      sh.vertexShader = vary + (o.hor ? "attribute vec4 aHor;\n" : "") + (o.weight && !own ? "attribute vec4 aSand;\n" : "") + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvSandP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vSandN = mat3( modelMatrix ) * objectNormal; vSandD = length( mvPosition.xyz );" + (o.hor ? " vHor = aHor.xy;" : "") + (o.weight && !own ? " vSandW = aSand.x;" : ""));
      const lay = "\n#ifdef CBZ_GR\nGR_BEGIN\n#endif\ncbzSandK = " + (own ? "clamp( " + o.weight + ", 0.0, 1.0 )" : o.weight ? "vSandW" : "1.0") + ";\n{ vec3 sn = normalize( vSandN ), sc = diffuseColor.rgb; if ( cbzSandK > 0.002 ) { cbzSand( sc, cbzDN, vSandP, sn, vSandD, 1.0, ( 1.0 - smoothstep( 0.03, 0.13, length( sn.xz ) / max( sn.y, 0.2 ) ) ) * ( 1.0 - smoothstep( " + low[0].toFixed(1) + ", " + low[1].toFixed(1) + ", vSandP.y ) ) ); diffuseColor.rgb = mix( diffuseColor.rgb, sc" + (o.tone ? " * ( " + o.tone + " )" : "") + ", cbzSandK ); cbzDN *= cbzSandK;\n#ifdef CBZ_GR\ngrAO = mix( 1.0, grAO, cbzSandK ); grShine *= cbzSandK;\n#endif\n}\n#ifdef CBZ_GR\nif ( uGrWet > 0.002 ) diffuseColor.rgb *= grRain( grLow, grNear * cbzSandK, 0.0, 0.25, grSoak( diffuseColor.rgb ) );\n#endif\n}";
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + vary + decl + "\nvec3 cbzDN = vec3( 0.0 ); float cbzSandK = 0.0;")
        .replace(at, own ? lay + "\n" + at : at + "\n" + lay)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize( normal + mat3( viewMatrix ) * cbzDN );")
        .replace("#include <opaque_fragment>", GLINT);
      if (o.come) { sh.uniforms.uCome = o.come; sh.fragmentShader = "uniform float uCome;\n" + C.SIGHT_DITHER_GLSL + sh.fragmentShader.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif ( cbzDither( gl_FragCoord.xy ) >= uCome ) discard;"); }
      if (o.hor) sh.fragmentShader = shaded(sh.fragmentShader, "vHor");
      if (C.groundRelief) C.groundRelief.dress(sh, []);
    };
    const key = "cbzSandSkin|" + C.sandLook.key + (C.groundRelief ? C.groundRelief.key : "") + (o.hor ? "h" : "") + (o.weight ? own ? o.weight : "w" : "") + (o.tone || "") + low.join() + (o.come ? "c" : "") + "|" + was; m.customProgramCacheKey = () => key; m.needsUpdate = true; return m;
  }
  // the land's own long shadow, in the sun's light alone (the first of the lights): a lamp shines on it all the same
  const shaded = (fs, hor) => fs.replace("#include <lights_fragment_begin>", () => THREE.ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight );\n#if UNROLLED_LOOP_INDEX == 0\ndirectLight.color *= cbzDuneShade( " + hor + ".xy, inverseTransformDirection( directLight.direction, viewMatrix ) );\n#endif"));
  /* ---------------------------------------------------------------- the two that only some sands have, made when first asked for */
  const TAU = PI * 2, dice = (x, y, k) => { let h = (imul(x | 0, 374761393) + imul(y | 0, 668265263) + imul(k | 0, 1442695041)) | 0; h = imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  function tile(data, n, name) {
    const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = C.deviceClass === "phone" ? 2 : 6; t.name = name; t.needsUpdate = true;
    if (!C.keepTextures && C.deviceClass === "phone" && C.freeDataAfterUpload) C.freeDataAfterUpload(t); return t;
  }
  // a height tile's slopes (r, g: 127.5 is level, k the steepest) and how much sky a spot of it sees (b), its neighbourhood `sky` metres wide; put: a byte for each spot, for the fourth
  function relief(h, n, px, k, sky, name, put) {
    const M = n - 1, D = new Uint8Array(n * n * 4), enc = (v) => max(0, min(255, Math.round(127.5 + v * 127.5 / k))), R = max(2, Math.round(sky / px)), a = new Float32Array(n * n), b = new Float32Array(n * n);
    for (let y = 0; y < n; y++) { let q = 0; for (let x = -R; x <= R; x++) q += h[y * n + (x & M)]; for (let x = 0; x < n; x++) { a[y * n + x] = q / (2 * R + 1); q += h[y * n + ((x + R + 1) & M)] - h[y * n + ((x - R) & M)]; } }
    for (let x = 0; x < n; x++) { let q = 0; for (let y = -R; y <= R; y++) q += a[(y & M) * n + x]; for (let y = 0; y < n; y++) { b[y * n + x] = q / (2 * R + 1); q += a[((y + R + 1) & M) * n + x] - a[((y - R) & M) * n + x]; } }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x; D[i * 4] = enc((h[y * n + ((x + 1) & M)] - h[y * n + ((x + M) & M)]) / (2 * px)); D[i * 4 + 1] = enc((h[((y + 1) & M) * n + x] - h[((y + M) & M) * n + x]) / (2 * px));
      D[i * 4 + 2] = max(0, min(255, Math.round(170 + 85 * Math.tanh((h[i] - b[i]) / sky * 7)))); D[i * 4 + 3] = 255;
    }
    if (put) for (let i = 0; i < n * n; i++) put(D, i);
    return tile(D, n, name);
  }
  // smooth noise on a tile, `per` lumps across it, added to h
  function lumps(h, n, per, amp, seed) {
    const g = new Float32Array(per * per), W = new Float32Array(n), I = new Int32Array(n); for (let i = 0; i < per * per; i++) g[i] = dice(i, seed, 40) - 0.5;
    for (let x = 0; x < n; x++) { const u = x / n * per, a = u - floor(u); I[x] = floor(u); W[x] = a * a * (3 - 2 * a); }
    for (let y = 0; y < n; y++) { const j = I[y] * per, j1 = (I[y] + 1) % per * per, f = W[y]; for (let x = 0; x < n; x++) { const i = I[x], i1 = (i + 1) % per, w = W[x], t = g[j + i] * (1 - w) + g[j + i1] * w, u = g[j1 + i] * (1 - w) + g[j1 + i1] * w; h[y * n + x] += amp * (t + (u - t) * f); } }
  }
  /* WALKED OVER ALL DAY: loose sand holds no sole, a foot leaves a soft pit with a rim. Four metres of it, old ones everywhere and a few lines of
     people going somewhere; laid twice, at odds with itself, so that no tile shows. (What walks there now leaves its own: systems/ground_marks.js) */
  let TROD = null, BARE = null;
  function trod() {
    if (TROD) return TROD;
    const n = C.deviceClass === "phone" ? 256 : 512, M = n - 1, px = 4 / n, h = new Float32Array(n * n), w = new Float32Array(n * n); let seed = 0; const rnd = () => dice(++seed, 5, 31);
    lumps(h, n, 9, 0.034, 1); lumps(h, n, 19, 0.026, 2); lumps(h, n, 43, 0.012, 3); lumps(w, n, 23, 0.9, 5); lumps(w, n, 53, 0.9, 6); lumps(w, n, 117, 0.6, 7);      // (w: every edge crumbles its own way)
    const foot = (cx, cy, a, age, deep) => {
      const L = (0.125 + 0.035 * rnd()) / px, B = (0.058 + 0.050 * age) / px, c = cos(a), z = Math.sin(a), R = Math.ceil(L * 2), dep = deep * (1 - 0.6 * age), soft = 0.42 + 0.5 * age, side = (rnd() - 0.5) * 0.9, rough = 0.35 + 0.45 * age;
      for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) {
        const p = (u * c + v * z) / L, q = (-u * z + v * c) / (B * (1 + 0.18 * p)); let e = sqrt(p * p * p * p * 0.6 + p * p * 0.4 + q * q); if (e > 2.4) continue;
        const i = ((Math.round(cy) + v) & M) * n + ((Math.round(cx) + u) & M); e *= 1 + w[i] * rough;
        const in1 = 1 - sm(1 - soft, 1 + soft, e), low = -dep * (0.80 + 0.20 * cos(p * 6.0)), rim = dep * 0.42 * exp(-(e - 1.45) * (e - 1.45) * 4) * max(0, 1 - 0.5 * p + side * q); h[i] += (low - h[i] * 0.7) * in1 + rim * (1 - in1);
      }
    };
    for (let k = 0; k < 210; k++) foot(rnd() * n, rnd() * n, rnd() * TAU, 0.45 + 0.55 * rnd(), 0.052);
    for (let k = 0; k < 9; k++) { let x = rnd() * n, y = rnd() * n, a = rnd() * TAU; const age = 0.5 * rnd(), m = 4 + floor(rnd() * 4), st = (0.62 + 0.16 * rnd()) / px; for (let i = 0; i < m; i++) { const o = (i & 1 ? 1 : -1) * 0.085 / px; foot(x - Math.sin(a) * o, y + cos(a) * o, a + (i & 1 ? 0.12 : -0.12), age, 0.040); x += cos(a) * st; y += Math.sin(a) * st; a += (rnd() - 0.5) * 0.14; } }
    lumps(h, n, 97, 0.004, 4);
    return (TROD = { uniforms: { uSandF: { value: relief(h, n, px, 1.0, 0.12, "sand-trod") } }, glsl: `
#ifndef CBZ_TROD
#define CBZ_TROD
uniform sampler2D uSandF;
// how much of p is walked over, 0..1: people keep to their ways, the wind has the rest to itself
float cbzTrodden( vec2 p ) { return smoothstep( 0.22, 0.58, cbzSdN( p * 0.11 ) * 0.65 + cbzSdN( p * 0.53 + 7.7 ) * 0.35 ); }
#ifdef CBZ_GR
// (how deep it is trodden there, 0..1 of three centimetres: the third byte is its height against its neighbourhood)
float cbzTrodD( vec2 p, vec2 k, vec2 dx, vec2 dy ) {
  const mat2 M = mat2( 0.6, 0.8, -0.8, 0.6 );
  float d = k.x * ( 0.80 - textureGrad( uSandF, p / 4.0, dx / 4.0, dy / 4.0 ).z ); if ( k.y > 0.02 ) d += k.y * ( 0.80 - textureGrad( uSandF, M * p / 5.3 + 0.37, M * dx / 5.3, M * dy / 5.3 ).z ); return clamp( d * 2.1, 0.0, 1.0 );
}
#endif
// c: its colour, shaded (the bottom of a pit is in its own shade); given back: the slope. amount 0..1; fp: metres a pixel covers
vec2 cbzSandTrod( inout vec3 c, vec2 p, float fp, float amount ) {
  float far = 1.0 - smoothstep( 0.03, 0.13, fp ); if ( far <= 0.0 ) return vec2( 0.0 );
  float k1 = amount, k2 = k1 * smoothstep( 0.35, 0.65, cbzSdN( p * 2.3 - 3.1 ) * 0.4 + cbzSdN( p * 0.53 + 7.7 ) * 0.6 ); k1 *= 1.0 - 0.75 * k2;
#ifdef CBZ_GR
  // a rim hides the pit behind it: down the sight in four steps, and the crossing between the last two (its caller has said GR_BEGIN)
  vec2 dx = grAx, dy = grAy; if ( grDist <= 0.0 ) { dx = dFdx( p ); dy = dFdy( p ); }
  float gs = far * grNear * grSee( 0.10 ) * smoothstep( 0.02, 0.15, amount );   // (gone before the slopes are)
  cbzSdRun = vec2( 0.0 );
  if ( gs > 0.003 ) {
    vec2 ry = grRay * ( 0.030 * gs ), kk = vec2( k1, k2 ); float z = 0.0, pz = 0.0, d = cbzTrodD( p, kk, dx, dy ), pd = d;
    for ( int i = 0; i < 4; i++ ) { if ( z >= d ) break; pz = z; pd = d; z += 0.25; d = cbzTrodD( p + ry * z, kk, dx, dy ); }
    float up = pd - pz, un = z - d; z = mix( pz, z, clamp( up / max( up + un, 1e-4 ), 0.0, 1.0 ) ); cbzSdRun = ry * z; p += cbzSdRun;
    cbzSdLow = 0.5 + 0.9 * ( z - 0.35 ) * gs * min( 1.0, 2.0 * amount ); cbzSdAO *= 1.0 - 0.20 * z * gs; c *= 1.0 + 0.055 * amount * gs;
  }
  mat2 M = mat2( 0.6, 0.8, -0.8, 0.6 ); vec3 a = textureGrad( uSandF, p / 4.0, dx / 4.0, dy / 4.0 ).xyz, b = textureGrad( uSandF, M * p / 5.3 + 0.37, M * dx / 5.3, M * dy / 5.3 ).xyz;
#else
  vec3 a = texture2D( uSandF, p / 4.0 ).xyz, b = texture2D( uSandF, mat2( 0.6, 0.8, -0.8, 0.6 ) * p / 5.3 + 0.37 ).xyz;
#endif
  c *= 1.0 + far * 0.95 * ( ( a.z - 0.667 ) * k1 + ( b.z - 0.667 ) * k2 );
  return far * ( ( a.xy * 2.0 - 1.0 ) * k1 + mat2( 0.6, -0.8, 0.8, 0.6 ) * ( b.xy * 2.0 - 1.0 ) * k2 );
}
#endif
` });
  }
  /* WHERE THE SAND IS THIN: STONES (2 m), pebbles and cobbles half sunk, the fourth byte 0 for the ground between them and a stone's shade; and a CRUST (5 m)
     that dried and cracked into plates a metre across, the third byte how near a joint, the fourth the plate's own shade. */
  function stones(n) {
    const M = n - 1, px = 2 / n, h = new Float32Array(n * n), who = new Uint8Array(n * n); let seed = 0; const rnd = () => dice(++seed, 23, 61);
    lumps(h, n, 7, 0.012, 11); lumps(h, n, 31, 0.006, 12); lumps(h, n, 90, 0.004, 13);
    for (let k = 0; k < 1500; k++) {
      const R = (0.006 + 0.050 * Math.pow(rnd(), 5)) / px, cx = rnd() * n, cy = rnd() * n, a = rnd() * TAU, c = cos(a), z = Math.sin(a), flat = 0.62 + 0.3 * rnd(), p1 = rnd() * TAU, p2 = rnd() * TAU, p3 = rnd() * TAU, tx = (rnd() - 0.5) * 0.7, ty = (rnd() - 0.5) * 0.7, tone = 90 + floor(165 * rnd()), B = Math.ceil(R * 1.5), rise = R * px * (0.45 + 0.35 * rnd()), lie = h[(floor(cy) & M) * n + (floor(cx) & M)] - rise * 0.25;
      for (let v = -B; v <= B; v++) for (let u = -B; u <= B; u++) {
        const p = (u * c + v * z) / R, q = (-u * z + v * c) / (R * flat), r = sqrt(p * p + q * q); if (r > 1.5) continue;
        // broken stone: an outline with corners, a top that is a few flat faces
        const t = Math.atan2(q, p), e = r / (1 + 0.13 * Math.sin(2 * t + p1) + 0.10 * Math.sin(3 * t + p2) + 0.06 * Math.sin(5 * t + p3)); if (e >= 1) continue;
        const y = lie + rise * min(1, (1 - e) * 3.2) * (0.86 + tx * p * 0.5 + ty * q * 0.5), i = ((Math.round(cy) + v) & M) * n + ((Math.round(cx) + u) & M); if (y > h[i]) { h[i] = y; who[i] = tone; }
      }
    }
    return relief(h, n, px, 1.2, 0.03, "sand-stones", (D, i) => { D[i * 4 + 3] = who[i]; });
  }
  function crust(n) {
    const px = 5 / n, h = new Float32Array(n * n), bx = new Float32Array(n * n), by = new Float32Array(n * n), joint = new Float32Array(n * n), tone = new Uint8Array(n * n);
    lumps(bx, n, 11, 0.55, 21); lumps(by, n, 11, 0.55, 22); lumps(bx, n, 37, 0.22, 23); lumps(by, n, 37, 0.22, 24); lumps(h, n, 9, 0.010, 25); lumps(h, n, 60, 0.006, 26); lumps(h, n, 140, 0.004, 27);
    // how far a spot is from the joint between its plate and the next, `per` plates across the tile
    const plates = (per, salt, put) => {
      const X = new Float32Array(per * per), Y = new Float32Array(per * per); for (let i = 0; i < per * per; i++) { X[i] = 0.12 + 0.76 * dice(i, salt, 51); Y[i] = 0.12 + 0.76 * dice(i, salt, 52); }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = y * n + x, gx = x / n * per + bx[i] * per / 5, gy = y / n * per + by[i] * per / 5, cx = floor(gx), cy = floor(gy); let d1 = 9, d2 = 9, id = 0;
        for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const j = ((cy + v + per * 2) % per) * per + (cx + u + per * 2) % per, ex = cx + u + X[j] - gx, ey = cy + v + Y[j] - gy, d = sqrt(ex * ex + ey * ey); if (d < d1) { d2 = d1; d1 = d; id = j; } else if (d < d2) d2 = d; }
        put(i, (d2 - d1) * 0.5 / per * 5, id);
      }
    };
    plates(5, 1, (i, e, id) => { joint[i] = exp(-(e / 0.030) * (e / 0.030)); h[i] += 0.022 * joint[i] + 0.010 * exp(-e / 0.11); tone[i] = 60 + floor(195 * dice(id, 3, 53)); });
    plates(19, 2, (i, e) => { const f = exp(-(e / 0.012) * (e / 0.012)); h[i] -= 0.004 * f; joint[i] = max(joint[i], 0.35 * f); });
    return relief(h, n, px, 0.9, 0.05, "sand-crust", (D, i) => { D[i * 4 + 2] = Math.round(joint[i] * 255); D[i * 4 + 3] = tone[i]; });
  }
  function bare() {
    if (BARE) return BARE; const n = C.deviceClass === "phone" ? 256 : 512;
    return (BARE = { uniforms: { uStones: { value: stones(n) }, uCrust: { value: crust(n) } }, glsl: `
#ifndef CBZ_BARE
#define CBZ_BARE
uniform sampler2D uStones;
uniform sampler2D uCrust;
/* alb is told by its colour: a pale one with blue in it is a pan of salt, a green one grows something, the rest is earth and rock. up: how level it lies, 1 flat
   dx, dy: how wp changes from one pixel to the next. Given back: the slope to take off the normal */
vec3 cbzBare( inout vec3 alb, vec3 wp, float up, vec3 dx, vec3 dy ) {
  vec2 p = wp.xz, px = dx.xz, py = dy.xz, sl = vec2( 0.0 ); vec3 mul = vec3( 1.0 ), tilt = vec3( 0.0 ); mat2 R = mat2( 0.8, 0.6, -0.6, 0.8 );
  float d = max( length( dx ), length( dy ) ), st = 1.0 - smoothstep( 0.80, 0.95, up ), k1 = 1.0 - smoothstep( 0.3, 1.2, d ), k2 = 1.0 - smoothstep( 0.022, 0.085, sqrt( d * min( length( dx ), length( dy ) ) ) );
  float pan = smoothstep( 0.60, 0.65, alb.b / max( alb.r, 0.001 ) ) * smoothstep( 0.22, 0.32, alb.r ) * ( 1.0 - st ), n1 = cbzSdN( p * 0.8 + wp.y ), n2 = cbzSdN( p * 0.13 + 5.0 );
  // the beds in a cliff
  if ( st > 0.0 ) {
    float wob = cbzSdN( p * 0.05 ) * 5.0, bed = cbzSdN( vec2( wp.y * 0.55 + wob, 3.0 ) ), fine = cbzSdN( vec2( wp.y * 2.3 + wob * 3.0, 8.0 ) );
    mul *= 1.0 + st * ( ( bed - 0.5 ) * 0.55 + ( fine - 0.5 ) * 0.30 * k1 + ( n1 - 0.5 ) * 0.30 * k1 ); tilt.y = ( fine - 0.5 ) * 0.5 * k1 * st;
    sl += vec2( cbzSdN( p * 0.8 + vec2( 0.4, 0.0 ) + wp.y ) - n1, cbzSdN( p * 0.8 + vec2( 0.0, 0.4 ) + wp.y ) - n1 ) * ( 0.7 * k1 * st );
  }
  // what grows by the water grows in tufts, with the bare ground between them
  float gr = smoothstep( 0.98, 1.12, alb.g / max( alb.r, 0.001 ) );
  if ( gr > 0.0 ) {
    float t1 = cbzSdN( p * 1.3 + 2.0 ), t2 = cbzSdN( p * 4.3 ), t3 = cbzSdN( p * 14.0 ), kt = 1.0 - smoothstep( 0.03, 0.16, d ), tf = n2 * 0.30 + t1 * 0.34 + mix( 0.5, t2, k1 ) * 0.22 + mix( 0.5, t3, kt ) * 0.14;
    mul *= mix( vec3( 1.0 ), mix( vec3( 2.35, 1.42, 1.9 ), vec3( 0.80, 0.86, 0.72 ) * ( 0.62 + 0.55 * t2 + 0.35 * t3 * kt ), smoothstep( 0.36, 0.47, tf ) ), gr );
    sl += ( vec2( cbzSdN( p * 4.3 + vec2( 0.3, 0.0 ) ), cbzSdN( p * 4.3 + vec2( 0.0, 0.3 ) ) ) - t2 ) * ( 1.1 * gr * kt );
  }
  // stones: many here, few there, big ones here and there among the small
  float few = smoothstep( 0.30, 0.62, n2 * 0.6 + n1 * 0.4 );
  if ( pan < 1.0 && k2 > 0.0 && gr < 0.9 ) {
    float many = max( st, few ) * ( 1.0 - pan );
    vec4 a = textureGrad( uStones, p / 2.0, px / 2.0, py / 2.0 ), b = textureGrad( uStones, R * p / 4.9 + 0.37, R * px / 4.9, R * py / 4.9 );
    float ma = smoothstep( 0.10, 0.32, a.a ) * smoothstep( 0.05, 0.45, many + ( a.a - 0.6 ) * 0.5 ), mb = smoothstep( 0.10, 0.32, b.a ) * smoothstep( 0.45, 0.85, many + ( b.a - 0.6 ) * 0.5 );
    vec3 sa = mix( vec3( 0.62, 0.56, 0.52 ), vec3( 1.55, 1.42, 1.30 ), a.a * a.a ), sb = mix( vec3( 0.55, 0.50, 0.47 ), vec3( 1.50, 1.38, 1.27 ), b.a * b.a );
    vec3 m = mix( vec3( 1.06 ), sa, ma ); m = mix( m, sb, mb ); m *= 1.0 + ( mix( a.b, b.b, mb ) - 0.667 ) * 0.9;
    vec2 q = mix( ( a.xy * 2.4 - 1.2 ) * ( 0.25 + 0.75 * ma ), ( b.xy * 2.4 - 1.2 ) * R, mb );
    // and between them, mud that dried and cracked
    vec4 c = textureGrad( uCrust, p / 1.6 + 0.21, px / 1.6, py / 1.6 ); float mud = ( 1.0 - ma ) * ( 1.0 - mb ) * ( 1.0 - many ) * ( 1.0 - st ) * ( 1.0 - smoothstep( 0.012, 0.05, d ) );
    m *= ( 1.0 - 0.62 * c.b * mud ) * ( 1.0 + ( c.a - 0.6 ) * 0.18 * mud ); q -= ( c.xy * 1.8 - 0.9 ) * 0.6 * mud;
    mul *= mix( vec3( 1.0 ), m, k2 * ( 1.0 - pan ) ); sl += q * ( k2 * ( 1.0 - pan ) );
  }
  mul *= 1.0 - ( 1.0 - pan ) * ( 0.5 + 0.5 * ( 1.0 - k2 ) ) * 0.16 * ( few - 0.4 );
  // the crust of a pan: plates, grey and a little pink in their hollows, with a ridge of clean white salt along every joint
  if ( pan > 0.0 ) {
    float k3 = 1.0 - smoothstep( 0.06, 0.40, d ); vec2 pp = p + ( vec2( cbzSdN( p * 0.11 ), cbzSdN( p * 0.11 + 31.0 ) ) - 0.5 ) * 6.0; mat2 Q = mat2( 0.28, 0.96, -0.96, 0.28 );
    vec4 c = textureGrad( uCrust, pp / 5.0, px / 5.0, py / 5.0 ), e = textureGrad( uCrust, Q * pp / 9.3 + 0.4, Q * px / 9.3, Q * py / 9.3 ); float w = smoothstep( 0.35, 0.65, cbzSdN( p * 0.045 + 9.0 ) );
    float jt = mix( c.b, e.b, w ), tn = mix( c.a, e.a, w ); vec2 q = mix( c.xy * 1.8 - 0.9, ( e.xy * 1.8 - 0.9 ) * Q, w );
    mul *= mix( vec3( 1.0 ), mix( vec3( 0.93, 0.895, 0.890 ), vec3( 1.05 ), tn * 0.6 + n2 * 0.4 ) * ( 1.0 + ( n1 - 0.5 ) * 0.10 ) + vec3( 0.24, 0.25, 0.265 ) * jt, k3 * pan ); sl += q * ( 0.8 * k3 * pan );
  }
  alb *= mul; tilt.xz = sl; return tilt;
}
#endif
` });
  }
  C.sandLook = {
    key: "sand4", decl, soft, bytes, trod, bare, dress, shaded, tile, dice, noise, WIND, colours: { PALE, RED, GRAVEL }, uniforms,
    // (asked for by a material when it is made: the picture is ready by then)
    get ready() { uniforms.uSandT.value = tex(); return true; },
    // once a frame, by whoever draws a desert: the dry air is as clear as the device can show, and where the haze itself has closed in (under water, in a cloud of dust) it is that haze
    wind(fogFar) { const u = uniforms.uSandAir.value; u.x = max(1100, 1.6 * (fogFar || 0)); u.y = sm(230, 420, fogFar || 680); },
    shade: (hor, L) => sm(-0.035, 0.03, L[1] / max(Math.hypot(L[0], L[2]), 0.001) - (L[0] > 0 ? hor[0] : hor[1])),
    air: (eye) => 1 - exp(-Math.pow(eye / uniforms.uSandAir.value.x, 1.6)),
  };
})(window.CBZ || (window.CBZ = {}));
