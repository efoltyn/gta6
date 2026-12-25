/* ============================================================
   units/kit/coat.js — CBZ.coat: WHAT AN ANIMAL IS COVERED IN.

   Every body used to be vertex colours on a smooth lofted shell. This
   dresses any skinned body in the thing itself:

     fur     strands with a length, a lay and a colour from root to tip, on
             layered shells near the lens (one instanced draw a body), and the
             same strands as shading on the skin under them and further off.
     hide    an elephant's or a rhino's skin: a net of cracks, folds, dust.
     blood   soaks in where it was hit: spreads, runs down, mats the coat,
             shines while wet and dries dark. CBZ.coat.stain().

   Coats are authored as screen colours; the light works in linear ones. The
   decode is here, once, for every body.

     CBZ.coat.dressGroup(group, id)    units/unitkit.js build() does it to every body
    CBZ.coat.dress(mesh, id, roles)   roles(boneIndex) -> "body" | "neck" |
         "head" | "jaw" | "ear" | "leg" | "foot" | "tail"
     CBZ.coat.stain(actor, point, { r, amt, run })   world point; r in metres
     CBZ.coat.stainMouth(actor, amt)   its own muzzle
     CBZ.coat.step(camera, dt)         once a frame: who wears shells
     CBZ.coat.SPEC                     one row a species, in metres
============================================================ */
(function () {
  "use strict";
  const W = typeof window !== "undefined" ? window : globalThis;
  const CBZ = W.CBZ || (W.CBZ = {});
  // len: guard hair on the body. w: a lock's width. leg/head: share of len there. lay: how flat it lies (0 on end, 1 flat).
  // ruff: extra length on neck and chest. dec: how far the authored colour is decoded. tip/root: brightness along a hair.
  const F = function (len, o) { return Object.assign({ kind: 0, len: len, w: 0.0045, leg: 0.45, head: 0.3, tail: 1, ruff: 1, lay: 0.75, dec: 1.75, gain: 1.12, root: 0.42, tip: 1.22, var: 0.3 }, o); };
  const H = function (o) { return Object.assign(F(0, { kind: 1, w: 0.03, dec: 1.7, gain: 1.05 }), o); };
  const SPEC = {
    lion: F(0.013, { mane: 0.105, tail: 0.7, dec: 1.0 }), white_lion: F(0.013, { mane: 0.105, dec: 1.0, gain: 0.95 }),
    bengal_tiger: F(0.017, { ruff: 1.5, dec: 1.6 }), cheetah: F(0.010), snow_leopard: F(0.034, { tail: 1.5, w: 0.006 }),
    brown_bear: F(0.052, { w: 0.0085, ruff: 1.35, head: 0.4, leg: 0.6, lay: 0.6, var: 0.42 }), black_bear: F(0.042, { w: 0.007, head: 0.25, leg: 0.6 }),
    polar_bear: F(0.045, { gain: 0.92, w: 0.008, head: 0.35, leg: 0.7, dec: 1.3, var: 0.16, root: 0.7 }),
    gorilla: F(0.040, { w: 0.007, head: 0.55, leg: 0.95, lay: 0.6, var: 0.4, dec: 1.25, gain: 1.0 }),
    gray_wolf: F(0.042, { dec: 1.0, w: 0.0065, ruff: 1.5, tail: 1.5, lay: 0.65 }), arctic_wolf: F(0.05, { w: 0.0065, ruff: 1.5, tail: 1.5, lay: 0.65, dec: 1.0, var: 0.15, root: 0.7 }),
    coyote: F(0.034, { dec: 1.0, w: 0.006, ruff: 1.4, tail: 1.6 }), red_fox: F(0.032, { dec: 1.0, w: 0.0055, ruff: 1.4, tail: 2 }), dog: F(0.016, { dec: 1.0, ruff: 1.2, tail: 1.3 }),
    bison: F(0.028, { hoof: 1, w: 0.0095, ruff: 2.6, head: 2.2, leg: 0.5, lay: 0.5, var: 0.45, dec: 1.0, gain: 1.55 }),
    wild_boar: F(0.036, { hoof: 1, w: 0.0075, ruff: 1.4, head: 0.6, leg: 0.3, var: 0.5, tip: 1.45, dec: 1.0, gain: 1.5 }),
    moose: F(0.024, { hoof: 1, ruff: 1.7, dec: 1.0, gain: 1.5 }), elk: F(0.016, { hoof: 1, ruff: 2.2, dec: 1.1 }), caribou: F(0.028, { hoof: 1, ruff: 2, dec: 1.1 }),
    whitetail_deer: F(0.011), white_stag: F(0.012, { dec: 1.35 }), mountain_goat: F(0.06, { w: 0.01, dec: 1.3, var: 0.18, root: 0.7 }),
    bighorn_sheep: F(0.018, { hoof: 1 }), goat: F(0.03, { hoof: 1, w: 0.007 }), sheep: F(0.055, { hoof: 1, w: 0.013, lay: 0.05, leg: 0.12, head: 0.12, dec: 1.35, var: 0.25, root: 0.6 }),
    raccoon: F(0.032, { tail: 1.4 }), cottontail_rabbit: F(0.016), jackrabbit: F(0.014), snowshoe_hare: F(0.018, { dec: 1.35 }),
    horse: F(0.0045, { hoof: 1, w: 0.0035, var: 0.14, lay: 0.9, dec: 1.0, gain: 0.85 }), zebra: F(0.0045, { hoof: 1, w: 0.0035, var: 0.12, lay: 0.9 }), cow: F(0.008, { hoof: 1, w: 0.004, var: 0.16 }), giraffe: F(0.006, { hoof: 1, w: 0.004, var: 0.16 }),
    african_elephant: H({ w: 0.055, dec: 1.0, gain: 1.35 }), white_rhino: H({ w: 0.042, dec: 1.6, gain: 0.9 }), pig: H({ w: 0.02, dec: 1.45, var: 0.12 }),
  };
  const NST = 8, up = "attribute vec4 coat;\nuniform vec4 uStA[" + NST + "];\nuniform vec4 uStB[" + NST + "];\nuniform float uStN;\nvarying vec3 vCoP;\nvarying vec4 vCoF;\nvarying vec3 vCoT;\nvarying float vCoH;\n";
  // how much blood stands at p (x: soaked, y: still wet): round where it was hit, drawn out downward where it ran
  const BLOOD = "vec2 coBlood( vec3 p, float n ) {\n  vec2 b = vec2( 0.0 );\n  for ( int i = 0; i < " + NST + "; i ++ ) {\n    if ( float( i ) >= uStN ) break;\n    vec3 d = p - uStA[ i ].xyz; float r = uStA[ i ].w;\n" +
    "    if ( d.y < 0.0 ) { d.y /= 1.0 + uStB[ i ].y; d.xz *= 1.0 + 0.55 * min( 1.0, - d.y / r ); }\n    float q = length( d ) / max( r, 1e-4 ) + ( n - 0.5 ) * 0.75;\n    float k = ( 1.0 - smoothstep( 0.55, 1.0, q ) ) * uStB[ i ].x;\n    b.x = max( b.x, k ); b.y = max( b.y, k * uStB[ i ].z );\n  }\n  return b; }\n";
  const NOISE = "float coH( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }\n" +
    "float coN( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );\n return mix( mix( mix( coH( i ), coH( i + vec3( 1, 0, 0 ) ), f.x ), mix( coH( i + vec3( 0, 1, 0 ) ), coH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( coH( i + vec3( 0, 0, 1 ) ), coH( i + vec3( 1, 0, 1 ) ), f.x ), mix( coH( i + vec3( 0, 1, 1 ) ), coH( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }\n" +
    // the net of cracks in thick skin: distance to the nearest cell wall (0 in the crack)
    "float coCrack( vec3 x ) { vec3 n = floor( x ), f = fract( x ); float a = 8.0, b = 8.0;\n for ( int k = - 1; k <= 1; k ++ ) for ( int j = - 1; j <= 1; j ++ ) for ( int i = - 1; i <= 1; i ++ ) { vec3 g = vec3( float( i ), float( j ), float( k ) ); vec3 r = g + vec3( coH( n + g ), coH( n + g + 17.0 ), coH( n + g + 41.0 ) ) - f; float d = dot( r, r ); if ( d < a ) { b = a; a = d; } else if ( d < b ) b = d; }\n return sqrt( b ) - sqrt( a ); }\n";
  const nb = function (n) { return (+n).toFixed(4); };

  function patch(mat, S, shell, U) {
    const before = mat.onBeforeCompile, keyOf = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null, had = keyOf ? keyOf() : "";
    mat.onBeforeCompile = function (sh, r) {
      if (before) before.call(mat, sh, r);
      for (const k in U) sh.uniforms[k] = U[k];
      sh.vertexShader = up + "uniform float uLayers;\n" + NOISE + BLOOD + sh.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vCoP = position; vCoF = coat; vCoH = 0.0;\n" + (shell ?
          "  {\n    float h = float( gl_InstanceID + 1 ) / uLayers; vCoH = h;\n    float wet = coBlood( position, 0.5 ).x;\n    float L = max( 0.0, coat.w ) * ( 1.0 - 0.62 * wet );\n" +
          // it stands up at the root and lies down toward the tip; the long hair of a mane hangs
          "    vec3 dir = normal * h * ( 1.0 - " + nb(S.lay * 0.55) + " * h ) + coat.xyz * h * h * " + nb(S.lay) + ";\n    dir.y -= h * h * smoothstep( 0.03, 0.1, L ) * 0.55;\n    transformed += dir * L;\n  }\n" : ""))
        .replace("#include <skinnormal_vertex>", "#include <skinnormal_vertex>\n  vec3 coT = coat.xyz;\n  #ifdef USE_SKINNING\n  coT = ( skinMatrix * vec4( coT, 0.0 ) ).xyz;\n  #endif\n  vCoT = ( modelViewMatrix * vec4( coT, 0.0 ) ).xyz;");
      sh.fragmentShader = up.replace("attribute vec4 coat;\n", "") + NOISE + BLOOD + sh.fragmentShader
        .replace("#include <color_fragment>", "#include <color_fragment>\n" +
          "  vec3 coCol = max( diffuseColor.rgb, vec3( 0.0 ) ); { float l = max( 0.004, dot( coCol, vec3( 0.3, 0.55, 0.15 ) ) ); coCol = mix( vec3( l ), coCol, 0.94 ) * pow( l, " + nb(S.dec - 1) + " ) * " + nb(S.gain) + "; coCol += vec3( 0.017, 0.0145, 0.0125 ) * ( 1.0 - smoothstep( 0.0, 0.06, l ) ); }\n" +
          "  float coPx = length( fwidth( vCoP ) ), coBig = coN( vCoP * 5.3 ), coSt = 0.5, coLk = 0.5, coGl = 0.0;\n  vec2 coBl = vec2( 0.0 );\n" +
          (S.kind ?
            "  float coFd = 1.0 - smoothstep( " + nb(S.w * 0.35) + ", " + nb(S.w * 1.1) + ", coPx );\n" +
            "  float coHide = step( 0.5, vCoF.w );\n" +
            "  float coC = 1.0, coC2 = 1.0;\n  if ( coHide * coFd > 0.01 ) { vec3 q = vCoP / " + nb(S.w) + " * vec3( 1.0, 0.62, 1.0 ); q += coN( q * 0.7 ) * 0.9; coC = smoothstep( 0.0, 0.26, coCrack( q ) ); coC2 = smoothstep( 0.0, 0.3, coCrack( q * 2.7 + 5.0 ) ); coC = mix( 1.0, coC * ( 0.55 + 0.45 * coC2 ), coFd ); }\n" +
            // folds go round the neck and the joints, dust lies on the back, mud on the legs
            "  float coFo = 0.5 + 0.5 * sin( vCoP.x * 21.0 + vCoP.y * 9.0 + coBig * 7.0 );\n" +
            "  coCol *= mix( 1.0, ( 0.5 + 0.5 * coC ) * ( 0.9 + 0.14 * coFo ) * ( 0.78 + 0.44 * coBig ), coHide );\n  coCol = mix( coCol, coCol * vec3( 1.16, 1.0, 0.82 ), coHide * coN( vCoP * 2.1 + 9.0 ) );\n  coSt = coC;\n"
            :
            "  float coLen = length( vCoF.xyz ) > 0.2 ? max( 0.0, vCoF.w ) : 0.0, coOn = smoothstep( 0.0002, 0.0014, coLen );\n" +
            "  vec3 coD = normalize( vCoF.xyz + vec3( 1e-5, 0.0, 0.0 ) );\n" +
            "  float coW = " + nb(S.w) + " * ( 1.0 + smoothstep( 0.04, 0.1, coLen ) * 1.6 );\n" +
            // a strand is a thread of noise drawn out along its lay; locks are the same thing five times as wide, bent by a slow swirl
            "  vec3 coP = vCoP + ( vec3( coN( vCoP * 9.0 ), coN( vCoP * 9.0 + 31.0 ), coN( vCoP * 9.0 + 67.0 ) ) - 0.5 ) * coLen * 0.9;\n" +
            "  vec3 coQ = ( coP - coD * dot( coP, coD ) * 0.88 ) / coW;\n" +
            "  coLk = coN( coQ * 0.21 );\n  coSt = coN( coQ ) * 0.6 + coN( coQ * 2.3 + 11.0 ) * 0.4;\n" +
            (shell ?
              // thinner toward the tip, tips drawn together into locks
              "  float coT0 = vCoH * ( 0.62 + 0.5 * ( 1.0 - coLk ) );\n  if ( coLen < 0.002 || coSt < 0.24 + coT0 * 0.52 ) discard;\n" +
              "  coCol *= mix( " + nb(S.root) + ", " + nb(S.tip) + ", vCoH ) * ( 1.0 + ( coSt - 0.55 ) * " + nb(S.var * 1.6) + " ) * ( 1.0 + ( coLk - 0.5 ) * " + nb(S.var * 1.7) + " );\n" :
              "  float coFd = coOn * ( 1.0 - smoothstep( 0.35, 1.3, coPx / coW ) ), coFl = coOn * ( 1.0 - smoothstep( 0.35, 1.3, coPx / ( coW * 4.6 ) ) );\n" +
              "  coCol *= 1.0 + ( coSt - 0.52 ) * " + nb(S.var * 2.4) + " * coFd + ( coLk - 0.5 ) * " + nb(S.var * 2.2) + " * coFl;\n") +
            "  coCol *= mix( 1.0, 0.86 + 0.28 * coBig, coOn );\n") +
          "  if ( uStN > 0.5 ) {\n    coBl = coBlood( vCoP, coN( vCoP * 26.0 ) * 0.6 + coN( vCoP * 90.0 ) * 0.4 );\n    vec3 coRed = mix( vec3( 0.052, 0.012, 0.007 ), vec3( 0.135, 0.004, 0.003 ), coBl.y ) * ( 0.7 + 0.6 * coSt );\n    coCol = mix( coCol, coRed, min( 0.96, coBl.x * 1.15 ) );\n  }\n  diffuseColor.rgb = coCol;")
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + (S.kind ?
          "  if ( coHide > 0.5 ) { vec3 dpx = dFdx( - vViewPosition ), dpy = dFdy( - vViewPosition ); vec3 r1 = cross( dpy, normal ), r2 = cross( normal, dpx ); float dt = dot( dpx, r1 ); float hh = coC * " + nb(S.w * 0.16) + " + coBig * 0.006; vec3 gr = sign( dt ) * ( dFdx( hh ) * r1 + dFdy( hh ) * r2 ); normal = normalize( abs( dt ) * normal - gr ); }\n" :
          "" + (shell ? "  normal = normalize( normal + normalize( vViewPosition ) * 0.38 * vCoH );\n" : "") + "  { vec3 T = vCoT - normal * dot( vCoT, normal ); float tl = length( T ); if ( tl > 1e-5 ) { T /= tl; vec3 B = cross( normal, T ); normal = normalize( normal + B * ( ( coSt - 0.5 ) * 0.9 + ( coLk - 0.5 ) * 0.8 ) * coOn " + (shell ? "" : "* coFd ") + "+ T * ( coLk - 0.5 ) * 0.35 * coOn ); } }\n"))
        .replace("#include <opaque_fragment>",
          // light that glances along the hair, light through its edge, and the shine of what is wet; as much of it as the sun reaches this spot
          "  #if NUM_DIR_LIGHTS > 0\n  {\n    vec3 V = normalize( vViewPosition ), L = directionalLights[ 0 ].direction; float lit = dot( reflectedLight.directDiffuse, vec3( 0.3333 ) ) / max( 0.02, dot( diffuseColor.rgb, vec3( 0.3333 ) ) );\n" +
          "    float ndh = max( 0.0, dot( normal, normalize( L + V ) ) );\n" +
          (S.kind ? "    outgoingLight += lit * vec3( 0.035 ) * pow( ndh, 12.0 ) * ( 0.4 + 0.6 * coSt );\n" :
            "    vec3 T = normalize( vCoT + 1e-5 ); float tdh = dot( T, normalize( L + V ) ); float sp = pow( sqrt( max( 0.0, 1.0 - tdh * tdh ) ), 42.0 );\n    float rim = pow( 1.0 - max( 0.0, dot( normal, V ) ), 3.0 );\n" +
            "    outgoingLight += coOn * lit * ( sp * ( 0.012 + 0.3 * coCol ) * ( 0.35 + coSt ) + rim * coCol * 0.7 ) * ( 1.0 - coBl.x );\n") +
          "    if ( vCoF.w < -0.02 ) outgoingLight += max( 0.35, lit ) * - vCoF.w * ( pow( ndh, 260.0 ) * 1.5 + pow( ndh, 20.0 ) * 0.10 );\n" +
          "    outgoingLight += min( lit, 1.6 ) * coBl.y * ( pow( ndh, 60.0 ) * 0.55 + pow( ndh, 14.0 ) * 0.07 );\n  }\n  #endif\n#include <opaque_fragment>");
    };
    const tag = "|coat4" + (shell ? "s" : "b") + [S.kind, S.dec, S.gain, S.w, S.lay, S.root, S.tip, S.var].join(",");
    mat.customProgramCacheKey = function () { return had + tag; };
    return mat;
  }

  // ---------------------------------------------------------------- the hair on one geometry
  const DONE = new WeakSet(), REC = new Set();
  function grow(geo, S, roles, id, mesh) {
    if (!geo || DONE.has(geo)) return; DONE.add(geo);
    if (mesh && CBZ.sculpt) { const t0 = performance.now(), ok = CBZ.sculpt.rehead(geo, id, mesh.userData.dims, mesh.userData.boneTable, S.dec <= 1); API.ms.push(id + " " + Math.round(performance.now() - t0)); if (ok && mesh.material.userData.felU) mesh.material.userData.felU.uTearW.value = 0; }
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, n = P.length / 3, SI = geo.attributes.skinIndex.array, SWt = geo.attributes.skinWeight.array, I = geo.index.array;
    // the parts of a body are lofted apart: eyes, teeth, claws and horns are pieces of their own, and wear nothing
    const pa = new Int32Array(n); for (let i = 0; i < n; i++) pa[i] = i;
    const root = function (i) { while (pa[i] !== i) { pa[i] = pa[pa[i]]; i = pa[i]; } return i; };
    for (let t = 0; t < I.length; t += 3) { const a = root(I[t]), b = root(I[t + 1]), c = root(I[t + 2]); pa[b] = a; pa[root(c)] = a; }
    const part = new Map(), role = new Array(n), ROLES = ["body", "neck", "head", "jaw", "ear", "leg", "foot", "tail"];
    for (let i = 0; i < n; i++) {
      let b = 0, bw = -1; for (let k = 0; k < 4; k++) if (SWt[i * 4 + k] > bw) { bw = SWt[i * 4 + k]; b = SI[i * 4 + k]; }
      role[i] = roles(b);
      const r = root(i); let c = part.get(r); if (!c) part.set(r, c = { n: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], by: {} });
      c.n++; c.by[role[i]] = (c.by[role[i]] || 0) + 1;
      for (let k = 0; k < 3; k++) { const v = P[i * 3 + k]; if (v < c.lo[k]) c.lo[k] = v; if (v > c.hi[k]) c.hi[k] = v; }
    }
    let skull = null, all = 0;
    part.forEach(function (c) { c.d = Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]); c.head = (c.by.head || 0) > c.n * 0.6; c.y0 = c.lo[1]; if (c.head && (!skull || c.n * c.d > skull.n * skull.d)) skull = c; all = Math.max(all, c.d); });
    const manes = geo.userData.mane || null, hair = geo.userData.hair || null, out = new Float32Array(n * 4);
    // the face runs from the back of the skull to the nose
    const fx0 = skull ? skull.lo[0] : 1e9, fx1 = skull ? skull.hi[0] : 1e9 + 1;
    for (let i = 0; i < n; i++) {
      const c = part.get(root(i)), R = role[i], x = P[i * 3], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], inMane = manes && i >= manes[0] && i < manes[1];
      let fx = -1, fy = -0.32, k = 1;
      if (R === "leg" || R === "foot") { fx = -0.22; fy = -1; k = R === "foot" ? S.leg * (S.hoof ? 0.25 : 0.45) : S.leg; }
      else if (R === "head" || R === "jaw") { const t = Math.max(0, Math.min(1, (x - fx0) / (fx1 - fx0))); fy = -0.15; k = S.head * (1.25 - 1.2 * t); if (R === "jaw") k *= 0.8; if (t > 0.9) k *= Math.max(0, (1 - t) * 10); }
      else if (R === "ear") { fx = -0.3; fy = 1; k = 0.28; }
      else if (R === "neck") k = S.ruff;
      else if (R === "tail") { fy = -0.5; k = S.tail; }
      else { k = 1 + (S.ruff - 1) * Math.max(0, Math.min(1, (x + 0.05) / 0.4)) * 0.8; if (ny < -0.5) k *= 1.2; }
      if (R === "bare" || c.d < all * 0.06 || (c.head && c !== skull && !inMane) || (R === "foot" && !S.hoof && c.d < all * 0.09)) k = 0;
      if (S.hoof && c.y0 < all * 0.012 && c.hi[1] < all * 0.13) k = 0;      // horn: what stands on the ground and goes no higher
      if (hair && hair[i] < 8) k = hair[i] > 0 ? hair[i] * (R === "head" || R === "jaw" || R === "ear" ? S.head * 1.6 : 1) : hair[i];
      let L = S.kind ? (k > 0 ? 1 : 0) : k < 0 ? k : S.len * k;
      if (inMane) { L = S.mane || S.len; fy = -0.75; }
      const d = fx * nx + fy * ny; let tx = fx - nx * d, ty = fy - ny * d, tz = -nz * d; const l = Math.hypot(tx, ty, tz) || 1;
      out[i * 4] = tx / l; out[i * 4 + 1] = ty / l; out[i * 4 + 2] = tz / l; out[i * 4 + 3] = L;
    }
    geo.setAttribute("coat", new W.THREE.Float32BufferAttribute(out, 4));
  }

  function uniforms() { const V = W.THREE.Vector4, a = [], b = []; for (let i = 0; i < NST; i++) { a.push(new V()); b.push(new V()); } return { uStA: { value: a }, uStB: { value: b }, uStN: { value: 0 }, uLayers: { value: 10 } }; }
  const SHARED = new Map();
  function twin(src, S, shell, U) {              // src: the body's own material before we touched it (a pattern's shader stays in it)
    const m = src.clone(); m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey; m.userData = src.userData; m._shared = src._shared; m.name = src.name; m.side = W.THREE.DoubleSide;      // (an armpit folded in a stride shows its own inside, not the ground behind)
    return patch(m, S, shell, U);
  }
  function pair(src, id) { const k = src.uuid + "|" + id; let p = SHARED.get(k); if (!p) { const U = uniforms(); SHARED.set(k, p = { src: src, U: U, base: twin(src, SPEC[id], false, U), shell: null }); } return p; }
  // the ears turn about THEIR roots: the bones were set for the old ears, and laid back these swung clear of the skull
  function seatEars(mesh) {
    const at = mesh.geometry.userData.earAt, T = mesh.userData.boneTable, D = mesh.userData.dims, K = mesh.skeleton; if (!at || !T || !D || !D.earP || K._ears) return; K._ears = true;
    const p = T.bindPoints(D);
    [T.BN.earL, T.BN.earR].forEach(function (i, s) { const d = new W.THREE.Vector3(at[0] - p[i][0], at[1] - p[i][1], (s ? 1 : -1) * at[2] - p[i][2]); K.bones[i].position.add(d); K.boneInverses[i].premultiply(new W.THREE.Matrix4().makeTranslation(-d.x, -d.y, -d.z)); });
  }
  function dress(mesh, id, roles) {
    const S = SPEC[id]; if (!S || !mesh || !mesh.isSkinnedMesh || CBZ.coat.off) return mesh;
    if (!mesh.geometry.attributes.normal || !mesh.geometry.index) return mesh;
    grow(mesh.geometry, S, roles, id, mesh); seatEars(mesh);
    const r = { mesh: mesh, id: id, S: S, roles: roles, P: pair(mesh.material, id), own: null, shell: null, st: [] };
    mesh.material = r.P.base; mesh.userData.coat = r; r.near = mesh.geometry; REC.add(r);
    return mesh;
  }
  function dressGroup(g, id) {
    if (!SPEC[id] && CBZ.dogRow && CBZ.dogRow(id)) id = "dog";
    if (!SPEC[id]) return g;
    g.traverse(function (o) {
      if (!o.isSkinnedMesh || o.userData.coat || !o.geometry.attributes.skinIndex) return;
      const T = o.userData.boneTable, B = g.userData.beast;
      if (T) dress(o, id, quadRoles(T)); else if (B && B.mesh === o && CBZ.beastKit) dress(o, id, beastRoles());
    });
    return g;
  }
  function rec(actor) {
    if (!actor) return null; if (actor._coat !== undefined && (!actor._coat || actor._coat.mesh.parent)) return actor._coat;
    let r = null; if (actor.group) actor.group.traverse(function (o) { if (!r && o.userData && o.userData.coat) r = o.userData.coat; });
    return (actor._coat = r);
  }

  // ---------------------------------------------------------------- blood
  let _v = null, _w = null;
  function bindPoint(mesh, p) {                   // the spot on the body, in the pose it was made in
    mesh.updateMatrixWorld(true);      // (brings bindMatrixInverse up to date)
    const T = W.THREE, A = mesh.geometry.attributes.position, n = A.count, step = Math.max(1, (n / 700) | 0); _v = _v || new T.Vector3(); _w = _w || new T.Vector3();
    let bi = 0, bd = 1e18; const at = function (i) { _v.fromBufferAttribute(A, i); mesh.applyBoneTransform(i, _v); _v.applyMatrix4(mesh.matrixWorld); const d = _v.distanceToSquared(p); if (d < bd) { bd = d; bi = i; } };
    for (let i = 0; i < n; i += step) at(i);
    const c = bi; for (let i = Math.max(0, c - step); i < Math.min(n, c + step); i++) at(i);
    return { x: A.getX(bi), y: A.getY(bi), z: A.getZ(bi) };
  }
  function own(r) {
    if (r.own) return r.own;
    const U = uniforms(), O = r.own = { src: r.P.src, U: U, base: twin(r.P.src, r.S, false, U), shell: null }; O.base._shared = false;
    r.mesh.material = O.base; if (r.shell) { r.shell.material = shellMat(r); } return O;
  }
  function soak(r, b, rad, amt, run) {
    const O = own(r), L = r.st; let s = null, sd = rad * 0.6;
    for (let i = 0; i < L.length; i++) { const d = Math.hypot(L[i].x - b.x, L[i].y - b.y, L[i].z - b.z); if (d < Math.max(sd, L[i].R * 0.5)) { s = L[i]; sd = d; } }
    if (s) { s.R = Math.min(s.R * 1.18 + rad * 0.15, 0.6); s.K = Math.min(1, s.K + amt * 0.4); s.run = Math.min(4, s.run + run * 0.4); s.t = 0; }
    else {
      if (L.length >= NST) { let o = 0; for (let i = 1; i < L.length; i++) if (L[i].R * L[i].K < L[o].R * L[o].K) o = i; L.splice(o, 1); }
      L.push({ x: b.x, y: b.y, z: b.z, R: rad, K: Math.min(1, amt), run: run, r: rad * 0.45, t: 0 });
    }
    r.live = true; put(r, 0); return O;
  }
  function put(r, dt) {
    const U = r.own.U; let live = false;
    for (let i = 0; i < r.st.length; i++) {
      const s = r.st[i]; s.t += dt; s.r += (s.R - s.r) * Math.min(1, dt * 1.6); const wet = Math.max(0, 1 - s.t / 75); if (wet > 0) live = true;
      U.uStA.value[i].set(s.x, s.y, s.z, s.r); U.uStB.value[i].set(s.K, s.run * Math.min(1, 0.15 + s.t * 0.22), 0.12 + 0.88 * wet, 0);
    }
    U.uStN.value = r.st.length; r.live = live;
  }
  function stain(actor, p, o) {
    const r = rec(actor); if (!r || !p) return false; o = o || {};
    const sc = r.mesh.matrixWorld.getMaxScaleOnAxis() || 1; _w = _w || new W.THREE.Vector3(); _w.set(p.x, p.y, p.z);
    soak(r, bindPoint(r.mesh, _w), Math.max(0.02, (o.r || 0.1) / sc), o.amt == null ? 0.9 : o.amt, o.run == null ? 1.4 : o.run); return true;
  }
  function stainMouth(actor, amt) {
    const r = rec(actor); if (!r) return false;
    if (!r.muz) { const A = r.mesh.geometry.attributes, P = A.position.array, SI = A.skinIndex.array; let b = null; for (let i = 0; i < P.length / 3; i++) { const R = r.roles(SI[i * 4]); if ((R === "head" || R === "jaw") && (!b || P[i * 3] > b.x)) b = { x: P[i * 3], y: P[i * 3 + 1], z: P[i * 3 + 2] }; } r.muz = b || { x: 0, y: 0, z: 0 }; r.muz.z = 0; }
    soak(r, r.muz, r.muzR || (r.muzR = 0.1 + 0.05 * (r.mesh.geometry.boundingSphere ? r.mesh.geometry.boundingSphere.radius : 1)), amt == null ? 0.6 : amt, 0.4); return true;
  }

  // ---------------------------------------------------------------- shells
  // (every coat can be torn from the first: made so at the first bite, it was a new shader in the middle of the fight)
  function shellMat(r) { const P = r.own || r.P; if (!P.shell) { P.shell = twin(P.src, r.S, true, P.U); P.shell.name += "-fur"; P.shell.side = W.THREE.FrontSide; if (CBZ.bodyGore && CBZ.bodyGore.shear) CBZ.bodyGore.shear(P.shell); } return P.shell; }
  function shellGeo(g) {
    let s = g.userData.coatShell; if (s) return s;
    s = new W.THREE.InstancedBufferGeometry(); for (const k in g.attributes) s.setAttribute(k, g.attributes[k]);
    // bare skin grows nothing: only the triangles with hair on them
    const I = g.index.array, A = g.attributes.coat.array, J = []; for (let t = 0; t < I.length; t += 3) if (A[I[t] * 4 + 3] > 0.0015 || A[I[t + 1] * 4 + 3] > 0.0015 || A[I[t + 2] * 4 + 3] > 0.0015) J.push(I[t], I[t + 1], I[t + 2]);
    s.setIndex(new W.THREE.BufferAttribute(new I.constructor(J), 1)); s.boundingSphere = g.boundingSphere; s.instanceCount = 1; s._shared = true; return (g.userData.coatShell = s);
  }
  function wear(r, layers) {
    const T = W.THREE, host = r.mesh; let g = host.geometry;
    if (!g.attributes.coat) grow(g, r.S, r.roles);
    if (!r.shell) {
      const m = r.shell = new T.SkinnedMesh(shellGeo(g), shellMat(r)); m.name = "coat-shells"; m.bindMode = host.bindMode; m.skeleton = host.skeleton; m.bindMatrix = host.bindMatrix; m.bindMatrixInverse = host.bindMatrixInverse;
      m.castShadow = false; m.receiveShadow = host.receiveShadow; m.frustumCulled = false; m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.updateMatrixWorld = m.updateWorldMatrix = function () {}; m.raycast = function () {};
      m.onBeforeRender = function () { m.matrixWorld.copy(host.matrixWorld); const P = r.own || r.P; m.geometry.instanceCount = P.U.uLayers.value; };
      CBZ.scene.add(m);
    }
    const s = shellGeo(g); if (r.shell.geometry !== s) r.shell.geometry = s;
    if (r.shell.material !== shellMat(r)) r.shell.material = shellMat(r);
    const Q = r.own || r.P; if (Q.at !== tick) { Q.at = tick; Q.U.uLayers.value = layers; }      // (nearest first: every body in one material wears as many)
    r.shell.visible = true;
  }
  /* AHEAD OF THE FIGHT (systems/bodygore.js warm): his fur is grown, the far body's too, and
     drawn once wherever the lens looks; it used to be done as he first came near, 200 ms of it
     in the middle of a charge. */
  function ready(r) {
    if (!r || r.S.kind || !r.S.len || !r.mesh.parent) return null;
    const li = r.near.userData.lite; if (li) grow(li, r.S, r.roles);
    const g = r.mesh.geometry; if (g !== r.near) { if (!r.near.attributes.coat) grow(r.near, r.S, r.roles); shellGeo(r.near); }
    wear(r, 4); r.show = 2; return r.shell;
  }
  const q = []; let sweep = 0, tick = 0;
  function step(cam, dt) {
    if (!cam || !CBZ.scene) return;
    const T = W.THREE, far = API.near, cap = API.cap, tan = Math.tan((cam.fov || 50) * Math.PI / 360); _v = _v || new T.Vector3(); _w = _w || new T.Vector3();
    cam.getWorldDirection(_w); q.length = 0; sweep += dt; tick++;
    const drop = sweep > 1; if (drop) sweep = 0;
    REC.forEach(function (r) {
      if (r.live && r.own) put(r, dt);
      if (r.shell) r.shell.visible = r.show > 0 && r.show-- > 0;
      let o = r.mesh, seen = true; while (o && o !== CBZ.scene) { if (!o.visible) seen = false; o = o.parent; }
      if (!o) { if (drop && r.was && r.shell) { CBZ.scene.remove(r.shell); r.shell = null; if (!r.mesh.parent) REC.delete(r); } r.was = true; return; }
      r.was = false; if (!seen) return;
      const li = r.near.userData.lite; if (li) { const g = r.mesh.geometry, d2 = _v.setFromMatrixPosition(r.mesh.matrixWorld).distanceToSquared(cam.position) * tan * tan, D = API.lite * API.lite; if (g === r.near && d2 > D * 1.2) { grow(li, r.S, r.roles); r.mesh.geometry = li; } else if (g === li && d2 < D) r.mesh.geometry = r.near; }
      if ( r.S.kind || !r.S.len) return;
      _v.setFromMatrixPosition(r.mesh.matrixWorld).sub(cam.position); const d = _v.length(); if (d > 4 && _v.dot(_w) < 0) return;
      const len = Math.max(r.S.len * (r.S.ruff > 1 ? 1.2 : 1), r.mesh.geometry.userData.mane ? 0.05 : 0), px = d * tan / (len * 520);      // a hair's length, in pixels of a 1040 line picture
      if (px < 1 / 1.6 && d < far) q.push({ r: r, d: d, px: 1 / px });
    });
    q.sort(function (a, b) { return a.d - b.d; });
    for (let i = 0; i < q.length && i < cap; i++) wear(q[i].r, Math.max(4, Math.min(i < 3 ? API.layers : API.layers >> 1, Math.round(3 + q[i].px * 1.1))));
  }
  const phone = !!CBZ.isMobileDevice;
  const API = CBZ.coat = { SPEC: SPEC, dress: dress, dressGroup: dressGroup, stain: stain, stainMouth: stainMouth, step: step, rec: rec, ready: ready, grow: grow, near: phone ? 14 : 30, lite: phone ? 6 : 17, cap: phone ? 3 : 9, layers: phone ? 8 : 16, off: false, ms: [],
    count: function () { let s = 0; REC.forEach(function (r) { if (r.shell && r.shell.visible) s++; }); return { dressed: REC.size, shells: s }; } };
  // who a quadRig bone is
  function quadRoles(T) {
    const m = {}, B = T.BN; for (const k in B) m[B[k]] = k === "tongue" ? "bare" : k === "head" || k === "jaw" ? k : /^ear/.test(k) ? "ear" : /^(ua|fa|th|sh)[LR]$/.test(k) ? "leg" : /^(hd|ft)[LR]$/.test(k) ? "foot" : /^neck/.test(k) ? "neck" : /^tail/.test(k) ? "tail" : "body";
    (T.LEGB || []).forEach(function (L) { m[L[0]] = m[L[1]] = "leg"; m[L[2]] = "foot"; for (let i = 3; i < L.length; i++) m[L[i]] = "foot"; });
    return function (b) { return m[b] || "body"; };
  }
  let _br = null;
  function beastRoles() {
    if (_br) return _br; const B = CBZ.beastKit.BONE, m = {};
    for (const k in B) if (Array.isArray(B[k])) B[k].forEach(function (b, i) { m[b] = i === B[k].length - 1 ? "foot" : "leg"; });
      else m[B[k]] = k === "head" || k === "jaw" ? k : /^ear/.test(k) ? "ear" : /^n\d/.test(k) ? "neck" : /^t\d/.test(k) ? "tail" : k === "lid" || /^k\d/.test(k) ? "head" : "body";
    return (_br = function (b) { return m[b] || "body"; });
  }
})();
