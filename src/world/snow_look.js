/* ============================================================
   world/snow_look.js: WHAT SNOW IS, FOR EVERY MATERIAL THAT HAS IT ON IT.

   CBZ.snowLook is one description of snow in two languages. The card reads
   `decl` (GLSL), the board and the feet ask firmAt() (city/snowboard.js,
   CBZ.surfaceAt), and both work out the same integer hash, so where the ice is
   seen is where it is slid on. Change the two together: tools read `soft`.

   SNOW IS WHITE, but the picture is exposed for streets: at the .9 it truly gives back, all of a sunny
   slope was past the end of the scale, and its forms and every mark in it were gone. So it is written as .45. The blue
   of a snowfield is the sky's, and is only in the light of the shade
   (cbzSnowLight), never painted in. So is every form: drifts, wind ripples,
   sastrugi and the groomer's ribs are slopes the sun falls on and no stripes of
   colour. At noon they nearly vanish, and with a low sun they are all one sees.

     powder     drifts 9 to 14 m across, soft as a sheet
     packed     where the wind scours: sastrugi, 70 cm apart, along the wind,
                and ripples of 17 cm across it
     groomed    ribs an inch apart, in the five metre passes of the machine
     ice        dark for snow, smooth, wavy; near by one looks into it, further off the sky lies on it: scoured steep places,
                broken at their edges where the wind left a skin of snow

   Nothing here asks a texture for anything: the noise is arithmetic and brings its own
   slope, one evaluation where three taps were needed. What is smaller than a
   pixel is faded out by the pixel's own width before it can crawl.

     look.key, uniforms, decl, soft(), wind(), firmAt()     (what a material needs)
     look.strip(opts)      the material of a groomed run (frontier/ski.js, city/biome_snow.js)
     look.onRun(x, z)      is that on a groomed run
     look.runGeometry(o)   its mesh, and at(x, z): the height of that mesh, for whoever stands on it
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ) return;
  const WX = 0.620, WZ = 0.785;                          // the wind that laid it: aslant to the sun's own way, east to west, so every form of it shows
  const sm = (a, b, v) => { v = (v - a) / (b - a); v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };

  // ---- the one noise, twice --------------------------------------------------
  function H(i, j) {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) & 65535) / 65535;
  }
  function N(x, y) {
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
    const p = H(i, j), q = H(i + 1, j), r = H(i, j + 1), s = H(i + 1, j + 1);
    return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v;
  }
  /* How firm it lies: 0 powder, .45 settled, .75 packed by the wind, .88 a groomed
     run, 1 ice. slope in radians. */
  function firmAt(x, z, y, slope, onPiste) {
    if (onPiste) return 0.88 + 0.12 * sm(0.40, 0.49, slope) * sm(0.63, 0.80, N(x / 7.3 + 40.5, z / 7.3));
    const w = 0.62 * N(x / 38, z / 38) + 0.38 * N(x / 12.7 + 9.3, z / 12.7) + 0.16 * sm(120, 520, y);
    return 0.10 + 0.66 * sm(0.46, 0.68, w) + 0.24 * sm(0.80, 0.92, w) * sm(0.30, 0.50, slope);
  }

  const U = {
    uSnSun: { value: THREE ? new THREE.Vector4(0.3, 0.8, -0.3, 1) : { x: 0.3, y: 0.8, z: -0.3, w: 1 } },      // toward the sun; w: how blue the shade is, 1 under a clear day
    uSnShift: CBZ.worldShift || { value: THREE ? new THREE.Vector3() : { x: 0, y: 0, z: 0 } },
  };
  let hooked = false;
  function wind() {
    const s = CBZ.sun, t = CBZ.sunTarget, v = U.uSnSun.value; if (!s || !s.position) return;
    let x = s.position.x, y = s.position.y, z = s.position.z; if (t && t.position) { x -= t.position.x; y -= t.position.y; z -= t.position.z; }
    const l = Math.hypot(x, y, z) || 1, n = +CBZ.nightAmount || 0, W = CBZ.weather, o = W ? Math.max(+W.overcast || 0, +W.intensity || 0) : 0;
    v.x = x / l; v.y = y / l; v.z = z / l; v.w = Math.max(0, 1 - n) * (1 - sm(0.25, 0.85, o));
  }
  function hook() { if (!hooked && CBZ.onAlways) { hooked = true; CBZ.onAlways(91.72, wind); } }

  // (written when a material first asks: config.js, which knows what device this is, comes after this file)
  let text = "";
  const decl = () => { if (text) return text; const PHONE = CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice; return (text = `
#ifndef CBZ_SNOW
#define CBZ_SNOW
uniform vec4 uSnSun;
uniform vec3 uSnShift;
vec3 cbzSnD = vec3( 0.0 );      // what cbzSnow did to the normal, how firm it found it, how much sky the hollow sees
float cbzSnF = 0.0;
float cbzSnI = 0.0;             // how much of it is bare ice, as seen: ragged, where firm is smooth
float cbzSnA = 1.0;
float cbzSnH( ivec2 p ) {
  uint h = ( uint( p.x ) * 374761393u ) ^ ( uint( p.y ) * 668265263u );
  h = ( h ^ ( h >> 13u ) ) * 1274126177u;
  return float( ( h ^ ( h >> 16u ) ) & 65535u ) / 65535.0;
}
// value, and its slope along x and y
vec3 cbzSnN( vec2 q ) {
  vec2 i = floor( q ), f = q - i, u = f * f * ( 3.0 - 2.0 * f ), d = 6.0 * f * ( 1.0 - f );
  ivec2 k = ivec2( i );
  float a = cbzSnH( k ), b = cbzSnH( k + ivec2( 1, 0 ) ), c = cbzSnH( k + ivec2( 0, 1 ) ), e = cbzSnH( k + ivec2( 1, 1 ) ), m = a - b - c + e;
  return vec3( a + ( b - a ) * u.x + ( c - a ) * u.y + m * u.x * u.y, d.x * ( b - a + m * u.y ), d.y * ( c - a + m * u.x ) );
}
/* alb: linear. dN: added to the world normal. groom: 1 on a groomed run. */
void cbzSnow( inout vec3 alb, inout vec3 dN, vec3 wp, vec3 wn, float eye, float amount, float groom ) {
  vec2 p = wp.xz, w = vec2( ${WX.toFixed(3)} * p.x + ${WZ.toFixed(3)} * p.y, ${WX.toFixed(3)} * p.y - ${WZ.toFixed(3)} * p.x );      // along the wind, across it
  float px = fwidth( w.x ) + fwidth( w.y ), slope = acos( clamp( wn.y, 0.0, 1.0 ) );
  vec3 white = vec3( 0.43, 0.455, 0.485 );
  vec2 g = vec2( 0.0 );                                   // the slope of the small forms, along the wind and across it
  float firm, ao = 1.0;
  if ( groom > 0.5 ) {
    float ic = 0.0;
    if ( slope > 0.40 ) ic = smoothstep( 0.40, 0.49, slope ) * smoothstep( 0.63, 0.80, cbzSnN( p / 7.3 + vec2( 40.5, 0.0 ) ).x );
    firm = 0.88 + 0.12 * ic;
  } else {
    vec3 a = cbzSnN( p / 38.0 ), b = cbzSnN( p / 12.7 + vec2( 9.3, 0.0 ) );
    float x = 0.62 * a.x + 0.38 * b.x + 0.16 * smoothstep( 120.0, 520.0, wp.y );
    firm = 0.10 + 0.66 * smoothstep( 0.46, 0.68, x ) + 0.24 * smoothstep( 0.80, 0.92, x ) * smoothstep( 0.30, 0.50, slope );
    float pack = smoothstep( 0.35, 0.70, firm ), broad = 1.0 - smoothstep( 220.0, 900.0, eye );
    // (scoured places lie lower than the drifts beside them: the same noise is the drift)
    vec2 wide = -( a.yz * ( 0.62 * 1.5 / 38.0 ) + b.yz * ( 0.38 * 1.5 / 12.7 ) ) * broad;
    g += vec2( ${WX.toFixed(3)} * wide.x + ${WZ.toFixed(3)} * wide.y, ${WX.toFixed(3)} * wide.y - ${WZ.toFixed(3)} * wide.x );
    float k = 1.0 - smoothstep( 70.0, 190.0, eye );
    if ( k > 0.0 ) {
      // drifts: whalebacks along the wind, long on the side it comes from and short behind
      vec3 d = cbzSnN( w / vec2( 9.5, 4.6 ) + 3.7 );
      vec2 dg = d.yz * d.x * vec2( 1.0 / 9.5, 1.0 / 4.6 );
      dg.x *= dg.x < 0.0 ? 2.6 : 0.8;
      g += dg * 0.78 * k * ( 1.0 - 0.45 * pack );
      ao -= 0.24 * ( 1.0 - d.x ) * k;
      // the hand's breadth between: hollows and lips a metre apart
      float q = 1.0 - smoothstep( 0.07, 0.30, px );
      if ( q > 0.01 ) {
        vec3 n = cbzSnN( w / vec2( 1.55, 0.95 ) + vec2( 21.7, 4.1 ) + 0.55 * d.x );
        vec2 ng = n.yz * vec2( 1.0 / 1.55, 1.0 / 0.95 ) * ( 0.030 + 0.045 * n.x );
        ng.x *= ng.x < 0.0 ? 1.8 : 0.8;
        g += ng * q; ao -= 0.11 * ( 1.0 - n.x ) * q;
        if ( pack > 0.02 ) {
          // sastrugi: the wind has cut the crust into tongues, their noses toward it and undercut
          vec3 r = cbzSnN( vec2( w.x / 2.6 + 0.8 * n.x, w.y / 0.62 ) + vec2( 11.3, 0.3 ) );
          float t = clamp( ( r.x - 0.40 ) / 0.26, 0.0, 1.0 ), du = 6.0 * t * ( 1.0 - t ) / 0.26;
          vec2 rg = r.yz * vec2( 1.0 / 2.6, 1.0 / 0.62 ) * du * 0.052;
          rg.x *= rg.x > 0.0 ? 3.0 : 0.8;
          g += rg * pack * q; ao -= 0.18 * ( 1.0 - t ) * pack * q;
        }
        float f = 1.0 - smoothstep( ${PHONE ? "0.018, 0.045" : "0.030, 0.080"}, px );
        if ( f > 0.01 ) {
          // ripples: a hand apart, bent and broken, in patches where the snow is half firm
          float ph = 6.2832 * ( w.x / 0.17 + 0.95 * n.x + 1.4 * d.x ), m = smoothstep( 0.50, 0.72, d.x * 0.45 + n.x * 0.55 + 0.12 * pack ) * ( 1.0 - 0.6 * smoothstep( 0.6, 0.76, firm ) ) * f;
          g += vec2( cos( ph ) + 0.35 * cos( 2.0 * ph + 0.9 ), 0.5 * cos( ph ) * n.z ) * 0.070 * m;
        }
      }
${PHONE ? "" : `      float cr = 1.0 - smoothstep( 0.006, 0.022, px );
      if ( cr > 0.01 ) g += cbzSnN( p / 0.045 + 7.0 * d.x ).yz * 0.050 * cr * ( 1.0 - 0.5 * pack );        // the crumb of it`}
    }
    // (light goes from grain to grain in it and comes out less from a hollow: with no sun on it that is all there is to see it by)
    white *= mix( vec3( 1.0 ), vec3( 0.955, 0.965, 0.975 ), pack ) * mix( vec3( 1.0 ), vec3( 0.90, 0.945, 1.0 ), clamp( ( 1.0 - ao ) * 1.5, 0.0, 1.0 ) );
  }
  float ice = smoothstep( 0.90, 0.995, firm );
  if ( ice > 0.0 ) {
    // glazed: long low waves in it, and tongues of blown snow frozen on, along the wind
    float q = 1.0 - smoothstep( 0.10, 0.45, px ); vec3 e = cbzSnN( vec2( w.x / 1.9, w.y / 0.42 ) + 31.7 ), o = cbzSnN( w / vec2( 0.62, 0.47 ) + 5.9 );
    ice *= mix( 0.86, smoothstep( 0.20, 0.42, 0.62 * e.x + 0.18 * o.x + 0.45 * ice - 0.20 ), q );
    g = g * ( 1.0 - 0.85 * ice ) + ( e.yz * vec2( 0.012, 0.040 ) + o.yz * 0.030 ) * ice * q;
    white = mix( white, mix( vec3( 0.23, 0.31, 0.38 ), vec3( 0.35, 0.41, 0.46 ), mix( 0.5, o.x, q ) ), ice );
  }
  cbzSnI = ice;
  alb = mix( alb, white, amount );
  cbzSnD = vec3( -( ${WX.toFixed(3)} * g.x - ${WZ.toFixed(3)} * g.y ), 0.0, -( ${WZ.toFixed(3)} * g.x + ${WX.toFixed(3)} * g.y ) ) * amount;
  dN += cbzSnD; cbzSnF = firm; cbzSnA = ao;
}
/* The groomer's work. run: metres across the run and along it; side: the world direction (x, z) that the first of them grows in. */
void cbzCord( inout vec3 alb, inout vec3 dN, vec2 run, vec2 side, float eye ) {
  float s = run.y, u = run.x + 0.16 * sin( s * 0.093 ) + 0.05 * sin( s * 0.31 + 2.0 ), fw = fwidth( u );        // (nobody drives it dead straight)
  float q = u / 5.0 + 0.5, pass = floor( q ), t = ( q - pass - 0.5 ) * 5.0, ice = cbzSnI, way = mod( pass, 2.0 ) * 2.0 - 1.0;
  float tone = way * 0.6 + cbzSnH( ivec2( int( pass ), 7 ) ) - 0.5;
  // (ridden: the ribs are gone where the boards went)
  vec3 r = cbzSnN( vec2( run.x / 1.7, s / 13.0 ) + 5.1 ), l = cbzSnN( vec2( u / 0.45, s / 1.9 ) );
  float worn = smoothstep( 0.55, 0.80, r.x + 0.10 - 0.012 * abs( run.x ) + 0.16 * ( l.x - 0.5 ) );
  // ribs, an inch and a half apart, and the sections of the comb that drew them, which are seen further
  float k = 1.0 - smoothstep( 0.24, 0.52, fw / 0.036 ), c = 1.0 - smoothstep( 0.20, 0.50, fw / 0.30 );
  float d = sin( 6.28318 * u / 0.036 ) * ( 0.42 + 0.22 * l.x ) * k + sin( 6.28318 * u / 0.30 ) * 0.055 * c;
  d *= ( 1.0 - 0.88 * worn ) * ( 1.0 - 0.9 * ice );
  // the seam: what the tiller pushed aside, a low broken lip between two passes
  float e = 2.5 - abs( t ), sk = 1.0 - smoothstep( 0.03, 0.14, fw ), lip = 1.0 - smoothstep( 0.03, 0.10, e );
  d += sign( t ) * lip * ( 0.04 + 0.34 * cbzSnN( vec2( pass * 3.7, s / 0.23 ) ).x * l.x ) * sk * ( 1.0 - 0.7 * worn );
  d += l.y / 0.45 * 0.012 * ( 0.35 + worn ) * c + r.y / 1.7 * 0.05 * ( 1.0 - smoothstep( 60.0, 160.0, eye ) );
  vec3 dn = vec3( side.x, 0.0, side.y ) * d + vec3( -side.y, 0.0, side.x ) * ( 0.020 * tone - l.z / 1.9 * 0.05 * worn * c );        // (a pass driven up and one driven down take the light differently)
  dN += dn; cbzSnD += dn;
  alb *= 1.0 + ( 0.022 * tone + 0.020 * ( 1.0 - k ) * ( 1.0 - worn ) - 0.020 * lip * ( 1.0 - smoothstep( 0.2, 0.9, fw ) ) ) * ( 1.0 - ice );
}
/* After the lights. The glints go into \`direct\`, which every material adds up (a Lambert forgets \`spec\`) and which is dark in a shadow. */
void cbzSnowLight( inout vec3 direct, inout vec3 indirect, inout vec3 spec, vec3 wp, vec3 wn, float eye, float amount ) {
  indirect *= mix( vec3( 1.0 ), mix( vec3( 1.0 ), vec3( 0.82, 0.93, 1.12 ), uSnSun.w ) * cbzSnA, amount );
  if ( amount < 0.05 ) return;
  vec3 V = normalize( cameraPosition - uSnShift - wp ), L = uSnSun.xyz, B = normalize( V + L ), N = normalize( wn + cbzSnD );
  float ice = cbzSnI, nb = max( dot( N, B ), 0.0 ), fr = pow( 1.0 - max( dot( V, B ), 0.0 ), 5.0 );
  // crystals lie flat: toward a low sun the whole field shines a little, and ice like a wet road
  direct += direct * amount * ( ( 0.10 + 1.3 * fr ) * pow( nb, 26.0 ) * smoothstep( 0.2, 0.9, cbzSnF + 0.3 ) + ice * ( 1.4 + 9.0 * fr ) * pow( nb, 190.0 ) );
  // the sky in ice: next to nothing straight down, all of it along the ground. (indirect is that sky, less what the ice took: ~.6)
  if ( ice > 0.0 ) { float gl = 0.03 + 0.97 * pow( 1.0 - max( dot( N, V ), 0.0 ), 5.0 ); indirect = mix( indirect, indirect * ( 1.0 - 0.6 * gl ) + indirect * 2.6 * gl, ice * amount ); }
  /* SPARKLE. One crystal in a cell of an inch, nailed to the ground: it lights when the way it happens to lie throws
     the sun at the eye, so it winks as one walks and never swims. A pixel wide at any distance. */
  float far = 1.0 - smoothstep( 9.0, 20.0, eye );
  if ( far > 0.0 && ice < 0.5 ) {
    vec2 q = wp.xz / 0.025, c = floor( q ); ivec2 k = ivec2( c );
    float a = cbzSnH( k ), b = cbzSnH( k + ivec2( 517, 91 ) ), e = cbzSnH( k + ivec2( 77, 1203 ) );
    vec3 F = normalize( wn + vec3( a - 0.5, 0.0, b - 0.5 ) * 1.5 );
    float r = max( 0.0016, eye * 0.00075 ) / 0.025, m = 1.0 - smoothstep( r * 0.6, r * 1.3, length( q - c - 0.5 - vec2( b - 0.5, e - 0.5 ) * 0.5 ) );
    direct += direct * m * far * amount * smoothstep( 0.9960, 0.9990, dot( F, B ) ) * mix( 16.0, 5.0, smoothstep( 0.4, 0.88, cbzSnF ) );
  }
}
#endif
`); };

  /* The albedo alone, for tools/lib/soft-shot.mjs (which lights a surface by its mesh). */
  function soft(c, x, y, z, nx, ny, nz, dist, amount, groom) {
    const a = amount == null ? 1 : amount, slope = Math.acos(Math.max(0, Math.min(1, ny))), f = firmAt(x, z, y, slope, groom > 0.5), ice = sm(0.90, 0.995, f), k = groom > 0.5 ? 0 : sm(0.35, 0.70, f);
    const W = [0.43, 0.455, 0.485], P = [0.955, 0.965, 0.975], I = [0.29, 0.36, 0.42];
    for (let i = 0; i < 3; i++) { const w = W[i] * (1 + (P[i] - 1) * k); c[i] += (w + (I[i] - w) * ice - c[i]) * a; }
  }

  /* A GROOMED RUN: a strip of `pts` ([x, z] every few metres), half a width either side. The machine has filled the
     hollows of the land and shaved its edges, so the strip is the land smoothed, and lies on top of it. (side: every row lies this way; else across the line.) Its last metre
     and a half goes down into the snow beside it. at(x, z) is the height of these very triangles, -Infinity off them. */
  function runGeometry(o) {
    const P = o.pts, n = P.length, half = o.half, land = o.land, C = o.cols, m = C.length, lift = o.lift == null ? 0.06 : o.lift, pos = new Float32Array(n * m * 3), run = new Float32Array(n * m * 4), idx = [], far = new Float32Array(n);
    let s = 0; const X = (k, j) => (k * m + j) * 3;
    for (let k = 0; k < n; k++) {
      const a = P[Math.max(0, k - 1)], b = P[Math.min(n - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, sx = o.side ? o.side[0] : -(b[1] - a[1]) / l, sz = o.side ? o.side[1] : (b[0] - a[0]) / l; if (k) s += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
      for (let j = 0; j < m; j++) {
        const c = C[j], x = P[k][0] + sx * c, z = P[k][1] + sz * c, e = (k * m + j) * 4, rim = half - Math.abs(c) < 0.01; let y = land(x, z);
        if (rim) y -= 0.05; else {
          let q = o.smooth ? 0 : y, w = o.smooth ? 0 : 1; if (o.smooth) for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) { const g = (3 - Math.abs(u)) * (3 - Math.abs(v)); q += g * land(x + sx * u * o.smooth - sz * v * o.smooth, z + sz * u * o.smooth + sx * v * o.smooth); w += g; }
          y = Math.max(y, q / w) + lift;
        }
        far[k] = s;
        pos[X(k, j)] = x; pos[X(k, j) + 1] = y; pos[X(k, j) + 2] = z; run[e] = c; run[e + 1] = s; run[e + 2] = sx; run[e + 3] = sz;
      }
    }
    /* A LAND IN FACETS HAS EDGES, AND A PISTE HAS NONE. Every crest is rounded to o.round metres by building up its sides
       (never by cutting: the land would come through), and the hollows between are filled as far as the bank beside the
       run allows: nothing at the rim, 0.8 m in the middle. */
    if (o.round) for (let j = 1; j + 1 < m; j++) {
      const y = new Float32Array(n), top = new Float32Array(n), most = 0.10 + 0.80 * sm(0, 6, half - 1.5 - Math.abs(C[j])); for (let k = 0; k < n; k++) y[k] = pos[X(k, j) + 1];
      for (let k = 0; k < n; k++) { let b = y[k]; for (let q = k - 1; q >= 0 && far[k] - far[q] < 14; q--) b = Math.max(b, y[q] + (y[Math.min(n - 1, q + 1)] - y[Math.max(0, q - 1)]) / (far[Math.min(n - 1, q + 1)] - far[Math.max(0, q - 1)]) * (far[k] - far[q]) - (far[k] - far[q]) ** 2 / (2 * o.round)); for (let q = k + 1; q < n && far[q] - far[k] < 14; q++) b = Math.max(b, y[q] + (y[Math.min(n - 1, q + 1)] - y[Math.max(0, q - 1)]) / (far[Math.min(n - 1, q + 1)] - far[Math.max(0, q - 1)]) * (far[k] - far[q]) - (far[k] - far[q]) ** 2 / (2 * o.round)); top[k] = Math.min(b, y[k] + most); }
      for (let t = 0; t < 40; t++) for (let k = 1; k + 1 < n; k++) { const a = (far[k + 1] - far[k]) / (far[k + 1] - far[k - 1]); top[k] = Math.min(y[k] + most, Math.max(y[k], top[k - 1] * a + top[k + 1] * (1 - a))); }
      for (let k = 0; k < n; k++) pos[X(k, j) + 1] = top[k];
    }
    const tri = (a, b, c) => { const A = a * 3, B = b * 3, D = c * 3; (pos[B + 2] - pos[A + 2]) * (pos[D] - pos[A]) - (pos[B] - pos[A]) * (pos[D + 2] - pos[A + 2]) < 0 ? idx.push(a, c, b) : idx.push(a, b, c); };
    for (let k = 0; k + 1 < n; k++) for (let j = 0; j + 1 < m; j++) { const a = k * m + j; tri(a, a + 1, a + m); tri(a + 1, a + m + 1, a + m); }
    // no crest of the land comes through it: where one would, the three corners go up by what is missing
    // (trust: a land that is smooth by itself, and dear to ask)
    const inner = (v) => { const j = v % m; return j > 0 && j < m - 1; };
    for (let turn = 0; turn < (o.trust ? 0 : 4); turn++) {
      let bad = 0;
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i], b = idx[i + 1], c = idx[i + 2]; if (!inner(a) || !inner(b) || !inner(c)) continue; let miss = 0;
        for (const [u, v] of [[0.5, 0.5], [0.5, 0], [0, 0.5], [0.33, 0.33], [0.25, 0.75], [0.75, 0.25], [0.25, 0], [0.75, 0], [0, 0.25], [0, 0.75]]) { const w = 1 - u - v, f = (q) => pos[a * 3 + q] * w + pos[b * 3 + q] * u + pos[c * 3 + q] * v; miss = Math.max(miss, land(f(0), f(2)) + 0.012 - f(1)); }
        if (miss > 0) { bad++; for (const v of [a, b, c]) pos[v * 3 + 1] += miss; }
      }
      if (!bad) break;
    }
    // ---- which triangle is under (x, z): a grid of cells, each with its triangles
    const S = o.cell || 3; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); }
    const W = Math.floor((x1 - x0) / S) + 1, D = Math.floor((z1 - z0) / S) + 1, from = new Uint32Array(W * D + 1);
    const cells = (i, f) => { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, i0 = Math.floor((Math.min(pos[a], pos[b], pos[c]) - x0) / S), i1 = Math.floor((Math.max(pos[a], pos[b], pos[c]) - x0) / S), j0 = Math.floor((Math.min(pos[a + 2], pos[b + 2], pos[c + 2]) - z0) / S), j1 = Math.floor((Math.max(pos[a + 2], pos[b + 2], pos[c + 2]) - z0) / S); for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) f(j * W + q); };
    for (let i = 0; i < idx.length; i += 3) cells(i, (c) => { from[c + 1]++; }); for (let c = 0; c < W * D; c++) from[c + 1] += from[c];
    const list = new Uint16Array(from[W * D]), at0 = from.slice(); for (let i = 0; i < idx.length; i += 3) cells(i, (c) => { list[at0[c]++] = i / 3; });
    const ix = new (n * m > 65535 ? Uint32Array : Uint16Array)(idx), PY = Float32Array.from(pos);       // (a phone gives the mesh's own array away)
    function at(x, z) {
      const i = Math.floor((x - x0) / S), j = Math.floor((z - z0) / S); if (i < 0 || j < 0 || i >= W || j >= D) return -Infinity; let best = -Infinity;
      for (let q = from[j * W + i], e = from[j * W + i + 1]; q < e; q++) {
        const t = list[q] * 3, a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3, ax = PY[a], az = PY[a + 2], ux = PY[b] - ax, uz = PY[b + 2] - az, vx = PY[c] - ax, vz = PY[c + 2] - az, det = ux * vz - uz * vx; if (Math.abs(det) < 1e-9) continue;
        const px = x - ax, pz = z - az, u = (px * vz - pz * vx) / det, v = (ux * pz - uz * px) / det; if (u < -1e-5 || v < -1e-5 || u + v > 1.00001) continue;
        const y = PY[a + 1] + (PY[b + 1] - PY[a + 1]) * u + (PY[c + 1] - PY[a + 1]) * v; if (y > best) best = y;
      }
      return best;
    }
    let geo = null; if (THREE) { geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("aRun", new THREE.BufferAttribute(run, 4)); geo.setIndex(new THREE.BufferAttribute(ix.slice(), 1)); geo.computeVertexNormals(); geo.computeBoundingSphere(); }
    const G = { geo, at, minX: x0, maxX: x1, minZ: z0, maxZ: z1, length: s }; if (o.name) runs[o.name] = G; return G;
  }
  // the runs there are, and whether (x, z) is on one: the board, the feet and the wheels ask (their firmAt takes it)
  const runs = {};
  function onRun(x, z) { for (const k in runs) { const r = runs[k]; if (x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ && r.at(x, z) > -Infinity) return true; } return false; }
  /* across: the rim, then the columns to the last metre and a half, then the rim */
  function columns(half, inner) { const r = [-half, -(half - 1.5)], a = half - 1.5; for (let i = 1; i < inner; i++) r.push(-a + 2 * a * i / inner); r.push(a, half); return r; }

  /* The material of it. wrap(own, key) -> material lets a world put its own air round the hook (frontier/land.js highAir);
     without it the material is made here. The edge dissolves into the snow it lies on through the game's one dither. */
  function strip(o) {
    const half = o.half, mat = new THREE.MeshLambertMaterial(Object.assign({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, o.material || {})), dith = CBZ.SIGHT_DITHER_GLSL || "", lod = !!o.far;
    mat.name = "groomed snow"; mat.userData.soft = (c, x, y, z, nx, ny, nz, d) => soft(c, x, y, z, nx, ny, nz, d, 1, 1);
    const own = function (sh) {
      if (sh.vertexShader.indexOf("#include <project_vertex>") < 0 || sh.fragmentShader.indexOf("#include <color_fragment>") < 0) return;
      Object.assign(sh.uniforms, look.uniforms);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aRun;\nuniform vec3 uSnShift;\nvarying vec4 vSnRun;\nvarying vec3 vSnW;\nvarying vec3 vSnN;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvSnRun = aRun; vSnW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz - uSnShift; vSnN = mat3( modelMatrix ) * objectNormal;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + decl() + dith + "varying vec4 vSnRun;\nvarying vec3 vSnW;\nvarying vec3 vSnN;\nvec3 snDn = vec3( 0.0 ); vec3 snWn = vec3( 0.0, 1.0, 0.0 ); float snEye = 0.0;")
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n" + (dith && !lod ? `if ( cbzDither( gl_FragCoord.xy ) < smoothstep( ${(half - 1.75).toFixed(2)}, ${(half - 0.55).toFixed(2)}, abs( vSnRun.x ) + ( cbzSnN( vSnW.xz / 0.55 ).x - 0.5 ) * 0.9 ) ) discard;` : ""))
        .replace("#include <color_fragment>", "#include <color_fragment>\nsnWn = normalize( vSnN ); snEye = distance( cameraPosition - uSnShift, vSnW );\ncbzSnow( diffuseColor.rgb, snDn, vSnW, snWn, snEye, 1.0, 1.0 );\ncbzCord( diffuseColor.rgb, snDn, vSnRun.xy, normalize( vSnRun.zw ), snEye );")
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize( normal + mat3( viewMatrix ) * snDn );")
        .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n{ vec3 snSp = vec3( 0.0 ); cbzSnowLight( reflectedLight.directDiffuse, reflectedLight.indirectDiffuse, snSp, vSnW, snWn, snEye, 1.0 ); }");
    };
    const key = "cbz-run-" + look.key + "|" + half + (lod ? "f" : "");
    if (o.wrap) o.wrap(mat, own, key); else { mat.onBeforeCompile = own; mat.customProgramCacheKey = () => key; }
    return mat;
  }

  const look = CBZ.snowLook = { key: "snow3", get decl() { return decl(); }, get uniforms() { hook(); if (CBZ.worldShift) U.uSnShift = CBZ.worldShift; return U; }, soft, wind, firmAt, noise: N, onRun, strip, runGeometry, columns };
})();
