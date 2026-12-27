/* WHAT DRY SAND LOOKS LIKE, for every ground that is sand (frontier/land.js, world/textures_surface.js, city/biome_desert.js).

   Bare sand has nothing on it, so there are three things and no speckle:
     COLOUR   pale where the wind moves it, on crests and slip faces, redder on the old broad flanks and in the hollows, grey-buff
              gravel on some of the flats between. It changes over hundreds of metres and never from step to step.
     RIPPLES  a hand apart, half a finger high, across the wind, forking. They are light, not colour: a slope laid on the normal. They
              go with distance into nothing (the picture's own mips average them), so far sand neither shimmers nor changes its
              brightness. There are none where sand has just slid: there, faint tongues run down.
     THE DUNE'S OWN SHADOW  the shadow map ends seventy metres out. How high the land stands to the east and to the west of each point
              is known (world.js aHor), the sun goes over from the one to the other: long shadows, morning and evening, for nothing.

   One picture, 256 x 256, made here: r, g the ripples' slope; b the broad patches; a single grains.
   The formula is written twice, GLSL and JS (`soft`): change them together, and `key` with them.                                          */
(function (C) {
  "use strict";
  const N = 256, TILE = 4.8, WIND = (C.dunes && C.dunes.WIND) || { x: 0.9397, z: 0.3420 };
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
      const k = (y * N + x) * 4, h = at(x, y), dx = (at(x + 1, y) - at(x - 1, y)) * 0.5, dy = (at(x, y + 1) - at(x, y - 1)) * 0.5, gx = dx * (dx < 0 ? 1.25 : 0.85);
      BYTES[k] = max(0, min(255, 127.5 + 127.5 * gx)); BYTES[k + 1] = max(0, min(255, 127.5 + 127.5 * dy));
      BYTES[k + 2] = 255 * sm(0.16, 0.84, 0.50 * vn(x, y, 5, 3) + 0.27 * vn(x, y, 11, 4) + 0.15 * vn(x, y, 23, 5) + 0.08 * vn(x, y, 47, 6)); BYTES[k + 3] = 255 * (0.7 * h1(k, 9) + 0.3 * (0.5 + 0.5 * h));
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
uniform sampler2D uSandT;
uniform vec2 uSandAir;
/* alb: linear albedo; dN: added to the world normal; wn: that normal, one long; eye: metres to the lens; amount: how much of it is sand
   level: how flat and low it lies, 0..1: there the wind leaves gravel */
void cbzSand( inout vec3 alb, inout vec3 dN, vec3 wp, vec3 wn, float eye, float amount, float level ) {
  vec3 n = wn;
  float slip = smoothstep( 0.100, 0.140, 1.0 - n.y ), broad = texture2D( uSandT, wp.xz / 710.0 ).b, mid = texture2D( uSandT, wp.zx / 83.0 + 0.2 ).b - 0.5;
  float stony = level * smoothstep( 0.52, 0.58, broad + mid * 0.16 );                       // (the sand lies over its rim in tongues)
  float pale = clamp( smoothstep( 0.30, 0.78, broad + ( wp.y - 13.0 ) * 0.010 ) + slip * 0.20, 0.0, 1.0 );
  vec3 c = mix( mix( ${v3(RED)}, ${v3(PALE)}, pale ), ${v3(GRAVEL)}, stony * 0.85 ) * ( 1.0 + mid * mix( 0.07, 0.22, stony ) );
  vec2 g = vec2( 0.0 );
  if ( eye < 95.0 ) {
    if ( slip > 0.5 ) {
      // where it slid: tongues down the slope, a step wide
      vec2 dn = n.xz / max( length( n.xz ), 0.01 ), ac = vec2( -dn.y, dn.x );
      vec4 t = texture2D( uSandT, vec2( dot( wp.xz, ${X2} ) / 31.0, wp.y / 44.0 ) );     // (across the wind, and not across this pixel's own slope: three kilometres out a hair's turn of that is a step)
      float k = ( slip - 0.5 ) * 2.0 * ( 1.0 - smoothstep( 40.0, 95.0, eye ) );
      g = ac * ( t.r - 0.5 ) * 0.30 * t.b * k; c *= 1.0 + ( t.r - 0.5 ) * 0.10 * t.b * k;
    } else {
      float k = ( 1.0 - 2.0 * slip ) * ( 1.0 - 0.9 * stony ); vec2 q = vec2( dot( wp.xz, ${W2} ) + broad * 26.0, dot( wp.xz, ${X2} ) );
      vec4 a = texture2D( uSandT, vec2( q.x + q.y * 0.07, q.y ) / 15.7 + 0.37 ); c *= 1.0 + ( a.b - 0.5 ) * 0.30 * stony * ( 1.0 - smoothstep( 45.0, 95.0, eye ) ); vec2 r = ( a.rg - 0.5 ) * 0.20 * ( 1.0 - smoothstep( 45.0, 95.0, eye ) );
      if ( eye < 40.0 ) { vec4 b = texture2D( uSandT, q / ${TILE.toFixed(1)} ); float rk = ( 0.55 + 0.45 * a.b ) * ( 1.0 - smoothstep( 14.0, 40.0, eye ) ); r += ( b.rg - 0.5 ) * 0.38 * rk;
        c *= 1.0 + ( b.r - 0.5 ) * 0.17 * rk * k;      // (coarse pale grain on the ripple's back, fine dark dust in its lee: seen without a sun too)
        c *= 1.0 + ( b.a - 0.5 ) * mix( 0.16, 0.7, stony ) * ( 1.0 - smoothstep( 3.0, 12.0, eye ) ); }
      g = ( ${W2} * r.x + ${X2} * r.y ) * k;
    }
  }
  alb = mix( alb, c, amount ); dN -= vec3( g.x, 0.0, g.y ) * amount;
}
// the sun over the edge of the land: hor, its height to the east and to the west (tangent); L, where the light comes from
float cbzDuneShade( vec2 hor, vec3 L ) {
  float t = L.y / max( length( L.xz ), 0.001 ); return smoothstep( -0.035, 0.03, t - ( L.x > 0.0 ? hor.x : hor.y ) );
}
/* THE AIR OVER THE DESERT is dry. The street's haze closes at some five hundred metres, and the ridges stand further apart than that:
   one never saw two behind each other. x: how much of that haze is left there; y: the desert's own, pale by the kilometre. */
vec4 cbzAirMix( float eye, float amount ) { return vec4( 1.0 - amount * uSandAir.y, 1.0 - exp( -pow( eye / uSandAir.x, 1.6 ) ), 0.0, 0.0 ); }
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
        if (eye < 40) { const f2 = 0.38 * (0.55 + 0.45 * S(2, u, v)) * (1 - sm(14, 40, eye)) * mip(0.12), w0 = S(0, p / TILE, q / TILE) - 0.5; r0 += w0 * f2; m += w0 * f2 * 0.45 * k; r1 += (S(1, p / TILE, q / TILE) - 0.5) * f2; m += (S(3, p / TILE, q / TILE) - 0.5) * mix(0.16, 0.7, stony) * (1 - sm(3, 12, eye)) * mip(0.03); }
        g = [(WIND.x * r0 - WIND.z * r1) * k, (WIND.z * r0 + WIND.x * r1) * k];
      }
    }
    for (let i = 0; i < 3; i++) c[i] = mix(c[i], mix(mix(RED[i], PALE[i], pale), GRAVEL[i], stony * 0.85) * m, amount);
    if (E.dN) { E.dN[0] -= g[0] * amount; E.dN[2] -= g[1] * amount; }
    return c;
  }
  const uniforms = { uSandT: { value: null }, uSandAir: { value: { x: 1100, y: 1 } } };
  /* A PLAIN LAMBERT MATERIAL THAT IS SAND (Gang City's erg and its buttes). o.hor: its mesh has aHor; o.weight: aSand says how much of it is sand;
     o.come: { value } 0..1, how much of it has come: a tile that arrives in view is dissolved in, by a second program, and wears the first from then on */
  function dress(m, o) {
    C.sandLook.ready;
    m.onBeforeCompile = (sh) => {
      if (sh.vertexShader.indexOf("#include <project_vertex>") < 0 || sh.fragmentShader.indexOf("#include <color_fragment>") < 0) return;
      Object.assign(sh.uniforms, uniforms);
      const vary = "varying vec3 vSandP;\nvarying vec3 vSandN;\nvarying float vSandD;\n" + (o.hor ? "varying vec2 vHor;\n" : "") + (o.weight ? "varying float vSandW;\n" : "");
      sh.vertexShader = vary + (o.hor ? "attribute vec4 aHor;\n" : "") + (o.weight ? "attribute vec4 aSand;\n" : "") + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvSandP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vSandN = mat3( modelMatrix ) * objectNormal; vSandD = length( mvPosition.xyz );" + (o.hor ? " vHor = aHor.xy;" : "") + (o.weight ? " vSandW = aSand.x;" : ""));
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + vary + decl)
        .replace("#include <color_fragment>", "#include <color_fragment>\nvec3 cbzDN = vec3( 0.0 );\n{ vec3 sn = normalize( vSandN ); cbzSand( diffuseColor.rgb, cbzDN, vSandP, sn, vSandD, " + (o.weight ? "vSandW" : "1.0") + ", ( 1.0 - smoothstep( 0.03, 0.13, length( sn.xz ) / max( sn.y, 0.2 ) ) ) * ( 1.0 - smoothstep( 3.0, 11.0, vSandP.y ) ) ); }")
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize( normal + mat3( viewMatrix ) * cbzDN );");
      if (o.come) { sh.uniforms.uCome = o.come; sh.fragmentShader = "uniform float uCome;\n" + C.SIGHT_DITHER_GLSL + sh.fragmentShader.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif ( cbzDither( gl_FragCoord.xy ) >= uCome ) discard;"); }
      if (o.hor) sh.fragmentShader = shaded(sh.fragmentShader, "vHor");
    };
    const key = "cbzSandSkin|" + C.sandLook.key + (o.hor ? "h" : "") + (o.weight ? "w" : "") + (o.come ? "c" : ""); m.customProgramCacheKey = () => key; return m;
  }
  // the land's own long shadow, in the sun's light alone (the first of the lights): a lamp shines on it all the same
  const shaded = (fs, hor) => fs.replace("#include <lights_fragment_begin>", () => THREE.ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight );\n#if UNROLLED_LOOP_INDEX == 0\ndirectLight.color *= cbzDuneShade( " + hor + ".xy, inverseTransformDirection( directLight.direction, viewMatrix ) );\n#endif"));
  C.sandLook = {
    key: "sand2", decl, soft, bytes, dress, shaded, WIND, colours: { PALE, RED, GRAVEL }, uniforms,
    // (asked for by a material when it is made: the picture is ready by then)
    get ready() { uniforms.uSandT.value = tex(); return true; },
    // once a frame, by whoever draws a desert: the dry air is as clear as the device can show, and where the haze itself has closed in (under water, in a cloud of dust) it is that haze
    wind(fogFar) { const u = uniforms.uSandAir.value; u.x = max(1100, 1.6 * (fogFar || 0)); u.y = sm(230, 420, fogFar || 680); },
    shade: (hor, L) => sm(-0.035, 0.03, L[1] / max(Math.hypot(L[0], L[2]), 0.001) - (L[0] > 0 ? hor[0] : hor[1])),
    air: (eye) => 1 - exp(-Math.pow(eye / uniforms.uSandAir.value.x, 1.6)),
  };
})(window.CBZ || (window.CBZ = {}));
