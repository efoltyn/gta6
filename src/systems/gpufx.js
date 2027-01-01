/* ============================================================
   systems/gpufx.js — CBZ.gpuParticles: THE particle engine.

   One engine for every fire, smoke, spark, ash, dust and tumbling rock in
   the game, simulated on the GPU with three r187 TSL compute and drawn as
   instanced geometry: a pool is a set of storage buffers, one compute pass
   and ONE draw call however many particles are alive. That is the
   WebGPURenderer (?gpu=webgpu). Under the WebGLRenderer, which is what every
   page ships, `on` is false and GP.emit is drawn by a second backend (see
   THE WEBGL BACKEND below): the same looks as closed-form vertex-shader
   flights, `GP.gl` true.

   THE LOOKS (one pool each, built on first use):
     smoke   lit, soft, billowing puffs: the scene's sun, sky and every
             clustered point light (core/clusterlights.js) light them, so a
             fire lights its own smoke from below. Buoyant while hot, carried
             by the wind, stirred by curl noise, they grow as they entrain air.
     dust    the same body, heavier and warmer-toned: a rock's impact, a
             collapse, a density current's grit. Sinks instead of rising.
     fire    incandescent gas: a flame tongue per particle, coloured by its
             own temperature on a blackbody ramp (white-yellow core, orange,
             dull red), additive, soft against the ground it burns on.
     spark   embers and spatter: tiny white-hot streaks stretched along
             their velocity, ballistic, bouncing off the ground, cooling red.
     ash     lit flakes: falling, fluttering, settling on the height field.
     rock    REAL 3D ROCKS (instanced lumpy icosahedra, MeshStandard-lit):
             rigid bodies that fall, bounce, roll and tumble down the height
             field on the GPU, glowing in their cracks while hot, and shedding
             lit ash/dust into the smoke pool as they go (GPU -> GPU, an
             atomic ring, no CPU in the loop).

   PHYSICS, per particle per frame (one compute pass per pool):
     gravity        g, scaled by (1 - buoyancy * temperature) for gases
     buoyancy       hot gas accelerates upward, then cools (per-look rate)
     wind           drag toward the wind velocity (CBZ.weatherWind, or
                    setWind), stronger with height (a log-ish profile)
     turbulence     curl noise (examples/jsm/tsl/math/curlNoise.js), so
                    smoke curls and fire licks instead of drifting straight
     ground         a baked HEIGHT FIELD (setGround): particles stop on it,
                    sparks and rocks bounce, rocks roll on its slope normal
     soft particles examples/jsm/tsl/utils/SoftParticles.js: a puff fades
                    where it meets the opaque scene, no hard intersection line

   API (all no-ops when !on)
     const GP = CBZ.gpuParticles
     GP.on                                    true under the WebGPU renderer on its real WebGPU backend, after init
     GP.emit(look, o)                         spawn o.n particles (see EMIT below)
     GP.rock(o)                               throw one rock {x,y,z,vx,vy,vz,size,temp,spin,shed}
     GP.setGround(groundAt, cx, cz, size, res)  bake the height field (sliced over frames)
     GP.ensureGround(groundAt, cx, cz, size)    the same, unless a covering field is already baked
     GP.setWind(x, y, z)                      override the wind (null = follow the weather)
     GP.light(look, o)                        (convenience) a clustered light, see clusterlights.js
     GP.clear([look])                         kill every particle (a mode reset)
     GP.stats()                               { pools: {look: {max, emitted, frameEmit}}, computeMs }
   EMIT o (every field optional):
     x y z                 where (world)          n        how many (default 1)
     r                     spawn radius (sphere)  rUp      vertical spread factor (default 1)
     vx vy vz              velocity               vr       random velocity spread (m/s)
     life lifeR            seconds, +- random     size grow  start size, end size (m)
     temp                  0..1 heat (buoyancy, glow, colour)
     tone                  smoke/dust: 0 white steam .. 0.5 ash grey .. 1 soot black
     buoy drag turb        override the look's buoyancy / wind coupling / turbulence
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  if (CBZ.gpuParticles) return;
  const THREE = window.THREE;
  const TSL = THREE.TSL;
  CBZ.CONFIG = CBZ.CONFIG || {};
  // ?cfg_GPU_PARTICLES=0 keeps the WebGPU renderer but turns the engine off
  if (CBZ.CONFIG.GPU_PARTICLES == null) CBZ.CONFIG.GPU_PARTICLES = true;

  const GP = {
    on: false,
    pools: {},
    computeMs: 0,
  };
  CBZ.gpuParticles = GP;
  // the no-op face, so a caller never null-checks
  GP.emit = function () { return 0; };
  GP.rock = function () { return false; };
  GP.setGround = function () {};
  GP.ensureGround = function () {};
  GP.setWind = function () {};
  GP.clear = function () {};
  GP.stats = function () { return { on: false }; };
  GP.light = function (look, o) { return CBZ.clusterLights ? CBZ.clusterLights.add(o) : null; };

  /* ---- the shared textures -------------------------------------------- */
  /* A 2x2 atlas of billowy puffs. Built on the CPU once (~10 ms) from a
     seeded value-noise fbm, so it is identical on every client and costs no
     fetch. R: density, a gaussian body whose silhouette is eaten by the fbm
     into cauliflower lobes and that is ZERO well inside the quad (a puff
     whose density reaches its quad's edge is drawn as a square: the "2D
     card" look); G: an erosion noise the look thresholds harder as the puff
     ages, so it thins into wisps instead of fading as a disc; B, A: the
     surface normal of the density read as a height (x, y), so every lobe
     takes the light on its own crown and shades its own crevice. */
  function* puffSteps() {
    const S = 256, H = S / 2, D = new Uint8Array(S * S * 4);
    const den = new Float32Array(H * H);
    let seed = 0x9e3779b9 >>> 0;
    const L = 64, lat = new Float32Array(L * L);
    for (let i = 0; i < L * L; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; lat[i] = seed / 4294967296; }
    const vn = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const a = lat[((yi & 63) * L) + (xi & 63)], b = lat[((yi & 63) * L) + ((xi + 1) & 63)];
      const c = lat[(((yi + 1) & 63) * L) + (xi & 63)], d = lat[(((yi + 1) & 63) * L) + ((xi + 1) & 63)];
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    };
    const fbm = (x, y, o) => { let s = 0, w = 0.5, f = 1, n = 0; for (let k = 0; k < o; k++) { s += w * vn(x * f, y * f); n += w; w *= 0.5; f *= 2.03; } return s / n; };
    for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
      const ox = (tx * 2 + ty) * 17.3 + 3.1, oy = (ty * 3 + tx) * 11.9 + 7.7;
      for (let y = 0; y < H; y++) for (let x = 0; x < H; x++) {
        const u = (x + 0.5) / H * 2 - 1, v = (y + 0.5) / H * 2 - 1;
        const r2 = u * u + v * v;
        const n1 = fbm(u * 2.6 + ox, v * 2.6 + oy, 5);
        const body = Math.exp(-r2 * 4.2);
        let d = body * (0.18 + 1.4 * n1);
        d = smooth(0.2, 0.78, d) * (1 - smooth(0.68, 0.9, Math.sqrt(r2)));
        den[y * H + x] = d; if (x === H - 1 && y % 24 === 23) yield;
      }
      for (let y = 0; y < H; y++) for (let x = 0; x < H; x++) {
        const u = (x + 0.5) / H * 2 - 1, v = (y + 0.5) / H * 2 - 1;
        const d = den[y * H + x];
        const xl = den[y * H + Math.max(0, x - 2)], xr = den[y * H + Math.min(H - 1, x + 2)];
        const yd = den[Math.max(0, y - 2) * H + x], yu = den[Math.min(H - 1, y + 2) * H + x];
        // the normal of the density as a height field, plus the ball it sits on
        let nx = (xl - xr) * 2.2 + u * 0.55, ny = (yd - yu) * 2.2 + v * 0.55;
        const nl = Math.hypot(nx, ny); if (nl > 0.95) { nx *= 0.95 / nl; ny *= 0.95 / nl; }
        const n2 = fbm(u * 5.3 + oy, v * 5.3 + ox, 4);
        const o = ((ty * H + y) * S + tx * H + x) * 4;
        D[o] = Math.round(255 * Math.max(0, Math.min(1, d)));
        D[o + 1] = Math.round(255 * n2);
        D[o + 2] = Math.round(255 * (0.5 + 0.5 * nx));
        D[o + 3] = Math.round(255 * (0.5 + 0.5 * ny)); if (x === H - 1 && y % 24 === 23) yield;
      }
    }
    const t = new THREE.DataTexture(D, S, S, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  }
  function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  let _atlas = null, _atlasJ = null, _noiseJ = null;
  function atlas() { return _atlas || (_atlas = whole(puffSteps, _atlasJ)); }
  // (what is made of it already, and the rest)
  function whole(steps, J) { const v = J && J.finish(); if (v) return v; const it = steps(); let r; while (!(r = it.next()).done); return r.value; }

  /* a TILEABLE value-noise fbm (R, G two octave sets), 128 x 128, repeat-
     wrapped: what a flame's licking scrolls through without a seam */
  let _noise = null;
  function noiseTex() { return _noise || (_noise = whole(noiseSteps, _noiseJ)); }
  function* noiseSteps() {
    const S = 128, D = new Uint8Array(S * S * 4);
    let seed = 0x7f4a7c15 >>> 0;
    const L = 64, lat = new Float32Array(L * L * 2);
    for (let i = 0; i < lat.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; lat[i] = seed / 4294967296; }
    const vn = (x, y, p, o) => {   // period p lattice cells
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const m = (v) => ((v % p) + p) % p;
      const at = (a, b) => lat[o + m(b) * L + m(a)];
      const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let r = 0, g = 0, w = 0.5, nw = 0;
      for (let k = 0, p = 4; k < 4; k++, p *= 2) {
        r += w * vn(x / S * p, y / S * p, p, 0);
        g += w * vn(x / S * p + 0.5, y / S * p + 0.5, p, L * L);
        nw += w; w *= 0.5;
      }
      const o = (y * S + x) * 4;
      D[o] = Math.round(255 * r / nw); D[o + 1] = Math.round(255 * g / nw); D[o + 2] = 0; D[o + 3] = 255; if (x === S - 1 && y % 16 === 15) yield;
    }
    const t = new THREE.DataTexture(D, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  }

  /* ============================================================
     THE WEBGL BACKEND — what every shipped page runs. The same GP.emit, drawn
     by a vertex shader instead of a compute pass: a particle is one row of a
     ring buffer (where and when it was born, how it was thrown, how it slows,
     what it is) and its whole flight is closed-form in its age (drag toward
     the wind, buoyancy to a terminal rise, a wandering that grows as it
     slows), so the CPU writes it once and never touches it again. Two pools:
       puff   smoke, dust, steam, spray, blown snow: lit by the sun and the sky
              through the atlas normals, eaten away into wisps as it ages
       glow   fire and sparks: the blackbody ramp, additive
     GP.on stays FALSE here: a caller that branches on it is choosing between
     its own WebGL picture and the compute engine's. GP.emit works either way.
     Extra EMIT fields this backend reads (all optional):
       color   authored hex, instead of tone       op    opacity 0..1
       rgb     [r, g, b] linear, the same
       fin     seconds until it is all there (0.35; what a hit throws out is there at once: 0.03)
       lie     true: a flame that lies along its velocity (a burning thing that flies)
       ground  the floor under it (else CBZ.floorAt) up   0..1, how flat it lies
     ============================================================ */
  function webgl() {
    const PHONE = CBZ.deviceClass === "phone", TABLET = CBZ.deviceClass === "tablet";
    const F = 24;                                       // floats a particle
    const DEF = {   // per look: drag, buoyancy, turbulence, opacity, tone
      smoke: { pool: "puff", drag: 0.7, buoy: 1.6, turb: 1.0, op: 0.55, tone: 0.5, life: 5, size: 1, grow: 5 },
      dust: { pool: "puff", drag: 1.3, buoy: 0.05, turb: 0.7, op: 0.5, tone: 0.42, life: 4, size: 0.9, grow: 4 },
      ash: { pool: "puff", drag: 1.8, buoy: -0.6, turb: 0.8, op: 0.8, tone: 0.75, life: 6, size: 0.08, grow: 0.1 },
      fire: { pool: "glow", drag: 1.4, buoy: 7, turb: 0.35, op: 0.9, tone: 0, life: 0.9, size: 0.8, grow: null, temp: 1 },
      spark: { pool: "glow", drag: 0.35, buoy: -7, turb: 0.3, op: 1, tone: 1, life: 1.6, size: 0.07, grow: 0.03, temp: 1 },
    };
    const CAP = { puff: PHONE ? 1000 : TABLET ? 1300 : 3600, glow: PHONE ? 800 : TABLET ? 1500 : 4200 };
    GP.cap = CAP;
    const uni = {
      uT: { value: 0 }, uWind: { value: new THREE.Vector3() },
      uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3) }, uSunC: { value: new THREE.Color(1, 1, 1) },
      uSky: { value: new THREE.Color(0.5, 0.5, 0.5) }, uGnd: { value: new THREE.Color(0.2, 0.2, 0.2) },
      uTex: { value: null }, uNz: { value: null },
    };
    const VERT = `
      attribute vec4 a0; attribute vec4 a1; attribute vec4 a2; attribute vec4 a3; attribute vec4 a4; attribute vec4 a5;
      uniform float uT; uniform vec3 uWind;
      varying vec2 vUv; varying vec4 vC; varying vec4 vK; varying vec2 vRot;
      #ifndef STREAK
        varying vec4 vWp;
      #endif
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        float age = uT - a0.w, life = a1.w;
        if ( age < 0.0 || age >= life ) { gl_Position = vec4( 0.0, 0.0, 9.0, 1.0 ); return; }
        float u = age / life, k = max( a3.x, 0.02 );
        float e = ( 1.0 - exp( -k * age ) ) / k;
        float sd = a2.z;
        vec3 W = uWind * mix( 0.3, 1.0, smoothstep( 0.0, 22.0, a0.y - a5.x + a1.y * e ) );
        vec3 p = a0.xyz + W * age + ( a1.xyz - W ) * e;
        p.y += a3.y / k * ( age - e );
        float am = a3.z * ( 1.0 - exp( -age * 0.7 ) ) * ( 0.6 + 0.12 * a2.y );
        p += am * vec3( sin( sd * 81.0 + age * 1.3 + a0.z * 0.7 ) + 0.5 * sin( sd * 37.0 + age * 2.9 ),
          0.55 * sin( sd * 53.0 + age * 1.7 + a0.x * 0.6 ), cos( sd * 67.0 + age * 1.1 + a0.x * 0.7 ) + 0.5 * cos( sd * 29.0 + age * 2.5 ) );
        float gr = 1.0 - ( 1.0 - u ) * ( 1.0 - u );
        float sz = mix( a2.x, a2.y, gr );
        p.y = max( p.y, a5.x + sz * 0.22 );
        float an = sd * 6.2832 + ( sd - 0.5 ) * age * 0.5;
        vRot = vec2( cos( an ), sin( an ) );
        vec2 q = position.xy;
        #ifdef STREAK
          // a spark is drawn along the way it is going
          vec3 vel = ( W * k + ( a1.xyz - W ) * k * exp( -k * age ) ) / k + vec3( 0.0, a3.y / k * ( 1.0 - exp( -k * age ) ), 0.0 );
          vec4 mv0 = viewMatrix * vec4( p, 1.0 );
          vec2 d2 = ( viewMatrix * vec4( vel, 0.0 ) ).xy; float dl = length( d2 );
          vec2 dir = dl > 0.01 ? d2 / dl : vec2( 0.0, 1.0 );
          float ln = a3.w > 0.5 ? 1.0 + min( dl * 0.9, 9.0 ) : 1.0;
          vec4 mvPosition = mv0;
          // (a spark is never thinner than a dot of the screen: a hair of light came and went between the pixels)
          if ( a3.w > 0.5 ) sz = max( sz, 0.0011 * clamp( -mv0.z, 0.0, 60.0 ) );
          // a tongue of flame stands along its own rise, taller than it is wide
          if ( a3.w <= 0.1 ) { dir = normalize( dir + vec2( 0.0, 1.2 ) ); ln = 1.55; }
          // (o.lie: torn off by the wind of its own way, it lies along its flight)
          else if ( a3.w <= 0.5 ) { ln = 2.3; }
          mvPosition.xy += ( dir * q.y * ln + vec2( dir.y, -dir.x ) * q.x ) * sz;
        #else
          vec4 mvPosition = viewMatrix * vec4( p, 1.0 );
          vec2 off = vec2( q.x * vRot.x - q.y * vRot.y, ( q.x * vRot.y + q.y * vRot.x ) * a5.z ) * sz;
          mvPosition.xy += off;
          float wf = 0.42 * exp2( - floor( log2( max( sz, 0.1 ) ) + 0.5 ) );
          // (each a little out of step, mostly up and down: the same lumps behind one another along a level look ran together into flat streaks)
          vWp = vec4( p + vec3( off, 0.0 ) * mat3( viewMatrix ) + ( fract( sd * vec3( 17.0, 31.0, 47.0 ) ) - 0.5 ) * vec3( 0.4, 0.7, 0.4 ) / wf, wf );
        #endif
        vUv = ( position.xy * 0.5 + 0.5 ) * 0.5 + 0.5 * vec2( floor( fract( sd * 7.3 ) * 2.0 ), floor( fract( sd * 13.7 ) * 2.0 ) );
        float fin = smoothstep( 0.0, clamp( a5.w / life, 0.001, 0.25 ), ( age + 0.016 ) / life );
        vC = vec4( a4.rgb, a5.y * fin );
        // how near the floor this pixel is, for the soft cut where it meets it
        float hy = ( viewMatrix[ 1 ].y * ( mvPosition.y - ( viewMatrix * vec4( p, 1.0 ) ).y ) ) + p.y - a5.x;
        // a puff you are standing inside does not fill the screen
        float nearF = smoothstep( 0.15, 1.0, -mvPosition.z / max( sz * 1.3, 0.4 ) );
        vC.a *= nearF;
        vK = vec4( u, a2.w * exp( -u * 11.0 ), hy / max( sz * 0.5, 0.05 ), a3.w );
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`;
    const FRAG = `
      uniform sampler2D uTex, uNz; uniform float uT; uniform vec3 uSun, uSunC, uSky, uGnd;
      varying vec2 vUv; varying vec4 vC; varying vec4 vK; varying vec2 vRot;
      #ifndef STREAK
        varying vec4 vWp;
      #endif
      #include <common>
      #include <fog_pars_fragment>
      vec3 bb( float t ) {
        vec3 a = mix( vec3( 0.35, 0.03, 0.004 ), vec3( 1.0, 0.22, 0.02 ), smoothstep( 0.0, 0.4, t ) );
        vec3 b = mix( a, vec3( 1.6, 0.78, 0.22 ), smoothstep( 0.35, 0.7, t ) );
        return mix( b, vec3( 2.6, 2.1, 1.5 ), smoothstep( 0.7, 1.0, t ) );
      }
      void main() {
        vec4 t = texture2D( uTex, vUv );
        #ifdef STREAK
          vec2 lq = fract( vUv * 2.0 ) * 2.0 - 1.0, fA = vec2( 0.0 );
          if ( vK.w > 0.5 ) {
            float a = smoothstep( 1.0, 0.1, length( lq ) ) * vC.a * ( 1.0 - vK.x );
            if ( a < 0.004 ) discard;
            fA = vec2( a, 0.0 ); gl_FragColor = vec4( bb( 1.0 - vK.x * 0.6 ) * vC.rgb * 1.6, 1.0 );
          } else {
            // ONE LICKING TONGUE: rooted low, closing to a tip, torn open by
            // noise that climbs through it faster than it rises; pale at the
            // root, orange through the body, dark red where it thins out
            float y = lq.y * 0.5 + 0.5, sd = vRot.x * 3.1 + vRot.y * 1.7;
            float n1 = texture2D( uNz, vec2( lq.x * 0.20 + sd, y * 0.30 - uT * 0.62 + sd ) ).r;
            float n2 = texture2D( uNz, vec2( lq.x * 0.46 - sd, y * 0.62 - uT * 1.15 ) ).g;
            float x = lq.x + ( n1 - 0.5 ) * 1.5 * y;
            float wid = 0.06 + 0.80 * pow( max( 0.0, 1.0 - y ), 0.72 ) * ( 0.55 + 0.45 * smoothstep( 0.0, 0.28, y ) );
            float h = 1.0 - abs( x ) / wid - 0.22 * y + ( n1 * 0.6 + n2 * 0.4 - 0.5 ) * ( 1.3 + 2.6 * y ) - vK.x * 0.5;
            float d = smoothstep( 0.0, 0.55, h ) * smoothstep( 0.0, 0.14, y ) * ( 1.0 - smoothstep( 0.86, 1.0, y ) );
            float T = clamp( 0.10 + h * 0.34 + ( 1.0 - y ) * 0.24 + ( n2 - 0.5 ) * 0.35 - vK.x * 0.32, 0.0, 0.80 );
            float a = d * vC.a * ( 1.0 - vK.x * vK.x );
            if ( a < 0.006 ) discard;
            // each sheet hides most of what burns behind it, so a deep fire goes
            // orange and structured instead of adding up to a white wall
            fA = vec2( a, a * 0.90 ); gl_FragColor = vec4( bb( T ) * vC.rgb * 0.86, 1.0 );
          }
        #else
          /* MANY PUFFS, ONE CLOUD. Each was a ball of its own: its lumps, its outline and its light were painted on the card,
             so a storey's dust hung round a tower as popcorn. The lumps are the AIR's now, read at the place in the world the
             pixel is (neighbours share them, and they run on from one puff into the next), the edge is soft, and the light
             falls on those lumps: brighter where the cloud thins toward the sun. A card keeps only a hint of its own body. */
          vec2 lq = fract( vUv * 2.0 ) * 2.0 - 1.0; float rr = dot( lq, lq );
          vec3 wq = vWp.xyz * vWp.w - vec3( 0.0, uT * 0.035, 0.0 );
          // (looked at along each axis as far as the eye does: along one alone the lumps were streaks)
          vec3 vd = abs( normalize( vWp.xyz - cameraPosition ) ); vd = max( vd - 0.3, 0.0 ) + 1e-3; vd /= vd.x + vd.y + vd.z;
          float nA = 0.0;
          #ifdef ONE_LOOK
            // (a phone: along the nearest axis alone)
            nA = texture2D( uNz, vd.z >= vd.x && vd.z >= vd.y ? wq.xy : vd.x >= vd.y ? wq.zy + vec2( 0.37, 0.0 ) : wq.xz + vec2( 0.0, 0.61 ) ).r;
          #else
          if ( vd.z > 0.03 ) nA += vd.z * texture2D( uNz, wq.xy ).r;
          if ( vd.x > 0.03 ) nA += vd.x * texture2D( uNz, wq.zy + vec2( 0.37, 0.0 ) ).r;
          if ( vd.y > 0.03 ) nA += vd.y * texture2D( uNz, wq.xz + vec2( 0.0, 0.61 ) ).r;
          #endif
          vec2 sl = vec2( dFdx( nA ), dFdy( nA ) ) / max( vec2( length( dFdx( wq ) ), length( dFdy( wq ) ) ), vec2( 1e-5 ) );
          // it goes by being EATEN, from the thin places in: the cut climbs and hardens, so an old cloud is rags with air
          // between them. (It used to go by turning transparent: a whole ball that faded out where it stood.)
          float er = vK.x * 0.16 + vK.x * vK.x, lump = nA * 0.66 + t.g * 0.34;
          float d = smoothstep( er, er + mix( 0.85, 0.45, smoothstep( 0.15, 0.8, vK.x ) ), max( 0.0, 1.0 - rr ) * max( 0.0, 1.0 - rr ) * ( 0.12 + 1.9 * lump ) );
          float a = d * vC.a * ( 1.0 - smoothstep( 0.44, 1.0, vK.x ) ) * smoothstep( -0.15, 0.75, vK.z );
          if ( a < 0.006 ) discard;
          vec2 n2 = ( t.ba * 2.0 - 1.0 ) * 0.30;
          n2 = vec2( n2.x * vRot.x - n2.y * vRot.y, n2.x * vRot.y + n2.y * vRot.x );
          vec3 N = normalize( vec3( n2 - clamp( sl * 0.08, -0.5, 0.5 ), 0.8 ) );
          vec3 L = normalize( ( viewMatrix * vec4( uSun, 0.0 ) ).xyz );
          float df = dot( N, L ) * 0.5 + 0.5; df = df * df * 0.72 + 0.12 + ( nA - 0.5 ) * 0.8;
          // light also comes THROUGH a thin puff that stands against the sun
          float thru = pow( max( 0.0, -L.z ), 3.0 ) * ( 1.0 - d ) * 0.8;
          float up = dot( N, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) * 0.5 + 0.5;
          vec3 c = vC.rgb * ( uSunC * ( df * 0.95 + thru ) + mix( uGnd, uSky, up ) );
          // fire-lit from below while it is new: in its folds, not all over
          c += bb( clamp( vK.y * 0.9, 0.0, 0.7 ) ) * vK.y * ( 0.15 + 0.85 * t.g * t.g ) * ( 1.0 - up ) * 0.8;
          gl_FragColor = vec4( c, a );
        #endif
        #ifdef STREAK
          // coloured first, thinned after: a flame's faint edge encoded as if
          // it were a faint colour came out violet
          #ifdef USE_FOG
            fA *= 1.0 - 0.85 * smoothstep( fogNear, fogFar, vFogDepth );
          #endif
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4( gl_FragColor.rgb * fA.x, fA.y );
          ${ String(THREE.ShaderChunk.fog_pars_fragment).indexOf("cbzSmokeOver") >= 0 ? "#ifdef USE_FOG\n cbzSmokeOver( gl_FragColor, cbzFogV );\n#endif" : "" }
        #else
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        #endif
      }`;
    const quad = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
    const pools = {};
    // the first puff of dust made both pictures in its own step, 60 ms: they are made beforehand, a few rows at a time
    window.addEventListener("DOMContentLoaded", function () { if (!CBZ.inPieces || _atlas) return; _atlasJ = CBZ.inPieces(puffSteps(), { name: "smoke's picture", soon: true }); _noiseJ = CBZ.inPieces(noiseSteps(), { name: "smoke's noise", soon: true }); });
    function pool(name) {
      let q = pools[name];
      if (q) return q;
      if (!CBZ.scene) return null;
      if (!uni.uTex.value) { uni.uTex.value = atlas(); uni.uNz.value = noiseTex(); }
      const n = CAP[name], glow = name === "glow";
      const data = new Float32Array(n * F);
      for (let i = 0; i < n; i++) data[i * F + 7] = -1;           // life < 0: never drawn
      const ib = new THREE.InstancedInterleavedBuffer(data, F, 1);
      ib.setUsage(THREE.DynamicDrawUsage);
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(quad, 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      for (let k = 0; k < 6; k++) g.setAttribute("a" + k, new THREE.InterleavedBufferAttribute(ib, 4, k * 4));
      g.instanceCount = 0;
      const mat = new THREE.ShaderMaterial({
        uniforms: Object.assign({}, THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uni),
        vertexShader: VERT, fragmentShader: FRAG, defines: glow ? { STREAK: "" } : PHONE ? { ONE_LOOK: "" } : {},
        transparent: true, depthWrite: false, fog: true,
        // fire adds its own light AND hides some of what is behind it
        blending: glow ? THREE.CustomBlending : THREE.NormalBlending,
      });
      if (glow) { mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor; mat.blendSrcAlpha = THREE.OneFactor; mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; }
      const m = new THREE.Mesh(g, mat);
      m.name = "gpufx-" + name; m.frustumCulled = false; m.visible = false; m.renderOrder = glow ? 10 : 9;
      m.matrixAutoUpdate = false;
      CBZ.scene.add(m);
      q = pools[name] = { name, n, data, ib, g, m, head: 0, hi: 0, until: -1, emitted: 0, lo: Infinity, up: -1, wrap: false };
      // what was written stays owed until the GPU has it: several ticks can
      // pass between two drawn frames
      ib.onUpload(function () { q.lo = Infinity; q.up = -1; q.wrap = false; });
      return q;
    }
    let T = 0;
    const _c = new THREE.Color();
    const R = Math.random;                                          // pictures only: nothing here decides anything
    GP.gl = true;
    GP.emit = function (look, o) {
      const D = DEF[look] || DEF.smoke, P = pool(D.pool);
      if (!P || !o) return 0;
      const sc = CBZ.qScale ? CBZ.qScale(0.5, 1) : 1;
      const want = Math.max(1, Math.round((o.n || 1) * (o.n > 2 ? sc : 1)));
      const n = Math.min(want, P.n >> 1);
      const life = (o.life != null ? +o.life : D.life), lr = o.lifeR != null ? +o.lifeR : 0.3, size = (o.size != null ? +o.size : D.size), grow = o.grow != null ? +o.grow : D.grow != null ? D.grow : size * 0.55;
      const drag = (o.drag != null ? +o.drag : D.drag), buoy = (o.buoy != null ? +o.buoy : D.buoy), turb = (o.turb != null ? +o.turb : D.turb), op = (o.op != null ? +o.op : D.op), temp = o.temp != null ? +o.temp : (D.temp || 0);
      const vx = o.vx || 0, vy = o.vy || 0, vz = o.vz || 0, vr = o.vr || 0, r = o.r || 0, ru = o.rUp != null ? +o.rUp : 1;
      let cr = 1, cg = 1, cb = 1;
      if (o.color != null || o.rgb) {
        if (o.rgb) { cr = o.rgb[0]; cg = o.rgb[1]; cb = o.rgb[2]; }
        else { _c.setHex(o.color); if (CBZ.lookColor) CBZ.lookColor(_c); cr = _c.r; cg = _c.g; cb = _c.b; }
        // crushed masonry is grey-tan whatever the wall was painted: a white
        // house or a green one threw a white or a green cloud
        // (o.wet: spray and snow, which ARE white)
        if (!o.wet) {
          const l = cr * 0.3 + cg * 0.59 + cb * 0.11, k = l > 0.34 ? (0.34 + (l - 0.34) * 0.3) / l : 1;
          cr = (cr * 0.55 + l * 0.47) * k; cg = (cg * 0.55 + l * 0.445) * k; cb = (cb * 0.55 + l * 0.41) * k;
        }
      }
      else if (D.pool !== "glow") { const t = o.tone != null ? +o.tone : D.tone; cr = t < 0.5 ? 0.62 + (0.22 - 0.62) * (t / 0.5) : 0.22 + (0.012 - 0.22) * ((t - 0.5) / 0.5); cg = cr * 0.98; cb = cr * 0.95; }
      let gy = o.ground;
      if (gy == null) { try { gy = CBZ.floorAt ? CBZ.floorAt(o.x, o.z) : 0; } catch (e) { gy = 0; } }
      if (!Number.isFinite(gy)) gy = -1e4;
      // over a hole the floor is the bottom of the shaft, and a cloud bigger
      // than the mouth spreads over the ground beside it: cut where it meets
      // THAT, or the street slices it off in a straight line
      const HS = CBZ.survHoles;
      if (HS) for (let h = 0; h < HS.length; h++) {
        const S = HS[h];
        if (gy < S.gy - 1 && size + grow > S.r * 0.35 && (o.x - S.x) * (o.x - S.x) + (o.z - S.z) * (o.z - S.z) < S.r * S.r * 1.3) { gy = S.gy; break; }
      }
      const flat = o.up != null ? +o.up : 1, fin = o.fin != null ? +o.fin : 0.35, spark = look === "spark" ? 1 : o.lie ? 0.3 : 0;
      if (P.head + n > P.n) { P.wrap = true; }
      const a = P.data;
      if (P.head < P.lo) P.lo = P.head;
      for (let i = 0; i < n; i++) {
        const k = P.head * F;
        P.head++; if (P.head > P.hi) P.hi = P.head; if (P.head > P.up) P.up = P.head;
        if (P.head >= P.n) P.head = 0;
        // a ball of births, denser toward the middle
        const th = R() * 6.2832, cz = R() * 2 - 1, sz = Math.sqrt(1 - cz * cz), rr = r * Math.pow(R(), 0.6);
        const L = life * (1 + (R() * 2 - 1) * lr), sv = 0.75 + R() * 0.5, tn = 0.86 + R() * 0.28;
        a[k] = o.x + Math.cos(th) * sz * rr; a[k + 1] = o.y + cz * rr * ru; a[k + 2] = o.z + Math.sin(th) * sz * rr; a[k + 3] = T + (o.delay || 0) + (o.over ? R() * o.over : 0);
        const wa = R() * 6.2832, wz = R() * 2 - 1, ws = Math.sqrt(1 - wz * wz), wv = vr * Math.sqrt(R());
        a[k + 4] = vx + Math.cos(wa) * ws * wv; a[k + 5] = vy + wz * wv * ru; a[k + 6] = vz + Math.sin(wa) * ws * wv; a[k + 7] = L;
        a[k + 8] = size * sv; a[k + 9] = grow * sv; a[k + 10] = R(); a[k + 11] = temp;
        a[k + 12] = drag; a[k + 13] = buoy; a[k + 14] = turb; a[k + 15] = spark;
        a[k + 16] = cr * tn; a[k + 17] = cg * tn; a[k + 18] = cb * tn; a[k + 19] = 0;
        a[k + 20] = gy; a[k + 21] = op * (0.8 + R() * 0.4); a[k + 22] = flat; a[k + 23] = fin;
        const end = a[k + 3] + L; if (end > P.until) P.until = end;
      }
      P.emitted += n;
      return n;
    };
    // both pools are built and linked while the player stands at spawn
    // (core/fxwarm.js, THE DECLARED WARM SETS): the first blast of a game has
    // its smoke on the frame it goes off
    (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "gpufx", order: 11, ready: function () { return !!CBZ.scene; },
      make: function () { return ["puff", "glow"].map(pool).filter(Boolean).map(function (q) { return q.m; }); } });
    GP.clear = function () {
      for (const k in pools) { const P = pools[k]; for (let i = 0; i < P.n; i++) P.data[i * F + 7] = -1; P.head = P.hi = 0; P.until = -1; P.wrap = true; P.g.instanceCount = 0; P.m.visible = false; }
    };
    GP.stats = function () { const p = {}; for (const k in pools) p[k] = { max: pools[k].n, emitted: pools[k].emitted, live: pools[k].until > T }; return { on: false, gl: true, pools: p, computeMs: 0 }; };
    CBZ.onAlways(95.5, function (dt) {
      // (a slice page has no fxwarm: its two pools are built and linked on its first frame, drawn with nothing in them)
      if (CBZ.micro && !pools.puff) { if (pool("puff")) pools.puff.m.visible = pool("glow").m.visible = true; return; }
      T += Math.min(0.1, dt || 0);
      let any = false;
      for (const k in pools) {
        const P = pools[k];
        if (P.wrap) { P.ib.clearUpdateRanges(); P.ib.needsUpdate = true; }
        else if (P.up > P.lo) { P.ib.clearUpdateRanges(); P.ib.addUpdateRange(P.lo * F, (P.up - P.lo) * F); P.ib.needsUpdate = true; }
        const on = P.until > T;
        P.m.visible = on;
        P.g.instanceCount = on ? P.hi : 0;
        if (!on) { P.head = P.hi = 0; }
        any = any || on;
      }
      if (!any) { if (T > 600) { T = 0; for (const k in pools) pools[k].until = -1; } return; }
      uni.uT.value = T;
      const w = CBZ.weatherWind ? CBZ.weatherWind() : null;
      if (w && Number.isFinite(w.x + w.z)) { const s = Number.isFinite(w.speed) ? w.speed : 0, m = Math.hypot(w.x, w.z) || 1; uni.uWind.value.set(w.x / m * s * 0.8, 0, w.z / m * s * 0.8); }
      const S = CBZ.sun, H = CBZ.hemi;
      if (S) {
        uni.uSun.value.copy(S.position); if (S.target) uni.uSun.value.sub(S.target.position);
        uni.uSun.value.normalize();
        uni.uSunC.value.copy(S.color).multiplyScalar(S.intensity);
      }
      if (H) { uni.uSky.value.copy(H.color).multiplyScalar(H.intensity); uni.uGnd.value.copy(H.groundColor || H.color).multiplyScalar(H.intensity * 0.6); }
    });
  }

  const R0 = CBZ.renderer;
  if (CBZ.CONFIG.GPU_PARTICLES === false || !R0 && !CBZ.micro) return;
  // (a slice page boots its renderer, a WebGL one, after its files: core/microboot.js)
  if (!R0 || R0.isWebGLRenderer) { webgl(); return; }
  if (!R0.isWebGPURenderer || !TSL) return;

  const {
    Fn, If, uniform, instancedArray, storage, instanceIndex, float, uint, int, vec2, vec3, vec4, mat4,
    hash, mix, smoothstep, clamp, max, min, exp, sqrt, sin, cos, length, normalize, dot, cross, abs,
    floor, fract, pow, texture, uv, positionLocal, cameraWorldMatrix, varying, select, atomicAdd,
  } = TSL;
  const curlNoise = THREE.Addons && THREE.Addons.curlNoise;
  const softParticles = THREE.Addons && THREE.Addons.softParticles;

  /* ---- THE SHARED FIELD: time, wind, gravity, the ground -------------- */
  const U = {
    dt: uniform(0), time: uniform(0), frame: uniform(0, "uint"),
    wind: uniform(new THREE.Vector3(1.2, 0, 0.4)),
    g: uniform(9.8),
    // the height field: origin x/z, size (m), resolution (cells a side), on
    gOrigin: uniform(new THREE.Vector2(-512, -512)), gSize: uniform(1024), gRes: uniform(2), gOn: uniform(0),
    gFlat: uniform(-1e5),       // ground for points outside the field (or no field)
  };
  const GRES = 256;
  const heights = instancedArray(new Float32Array(GRES * GRES), "float");
  // CPU copy for the bake slices and for CPU-side queries
  const hCPU = heights.value.array;
  let windOverride = null;
  const QS = function (lo, hi) { return CBZ.qScale ? CBZ.qScale(lo, hi) : hi; };

  /* the ground under (x, z), bilinear over the baked field (inlined node
     builders, not layout functions: a uniform read inside a shared layout
     function went missing from the second kernel that called it) */
  const heightAt = (px, pz) => {
    const res1 = U.gRes.sub(1.0);
    const u = px.sub(U.gOrigin.x).div(U.gSize).mul(res1);
    const v = pz.sub(U.gOrigin.y).div(U.gSize).mul(res1);
    const inside = U.gOn.greaterThan(0.5).and(u.greaterThanEqual(0.0)).and(v.greaterThanEqual(0.0)).and(u.lessThan(res1)).and(v.lessThan(res1));
    const uc = clamp(u, 0.0, res1.sub(1.001)), vc = clamp(v, 0.0, res1.sub(1.001));
    const iu = floor(uc), iv = floor(vc);
    const fu = uc.sub(iu), fv = vc.sub(iv);
    const i0 = uint(iv.mul(U.gRes).add(iu));
    const ri = uint(U.gRes);
    const h00 = heights.element(i0), h10 = heights.element(i0.add(uint(1)));
    const h01 = heights.element(i0.add(ri)), h11 = heights.element(i0.add(ri).add(uint(1)));
    return select(inside, mix(mix(h00, h10, fu), mix(h01, h11, fu), fv), U.gFlat);
  };
  const groundNormal = (px, pz) => {
    const e = max(U.gSize.div(U.gRes), 0.5);
    const hx0 = heightAt(px.sub(e), pz), hx1 = heightAt(px.add(e), pz);
    const hz0 = heightAt(px, pz.sub(e)), hz1 = heightAt(px, pz.add(e));
    return normalize(vec3(hx0.sub(hx1), e.mul(2.0), hz0.sub(hz1)));
  };

  /* the wind at a height: calm in the first metre, the free wind by ~30 m */
  const windAt = (y, gy) => {
    const hz = max(y.sub(gy), 0.0);
    const k = float(0.35).add(float(0.65).mul(smoothstep(0.0, 30.0, hz)));
    return U.wind.mul(k);
  };

  /* the blackbody ramp a temperature 0..1 glows on (linear, unclamped: the
     hot end is HDR and the tone map rolls it off) */
  const blackbody = (t) => {
    const c0 = vec3(0.35, 0.03, 0.004);   // dull red, ~600 C
    const c1 = vec3(1.0, 0.22, 0.02);     // orange, ~900 C
    const c2 = vec3(1.6, 0.78, 0.22);     // yellow, ~1100 C
    const c3 = vec3(2.6, 2.1, 1.5);       // white-yellow core
    const a = mix(c0, c1, smoothstep(0.0, 0.4, t));
    const b = mix(a, c2, smoothstep(0.35, 0.7, t));
    return mix(b, c3, smoothstep(0.7, 1.0, t));
  };

  /* ---- THE LOOKS --------------------------------------------------------
     max: particles in the pool (phone .. desktop); gpu: slots reserved for
     GPU-side spawns (the rocks shed into them); cool: temperature decay /s;
     buoy, drag, turb: defaults per particle; g: gravity coupling;
     bounce: restitution off the ground (0 = stop), stick: settle on it. */
  const LOOKS = {
    smoke: { max: [3000, 14000], gpu: 4096, cool: 0.22, buoy: 5.0, drag: 0.9, turb: 1.4, g: 0.15, bounce: 0, lit: true, order: 9 },
    dust:  { max: [1500, 8000], gpu: 1024, cool: 0.9, buoy: 1.2, drag: 1.1, turb: 1.0, g: 0.5, bounce: 0, lit: true, order: 9, slope: 0.8 },
    fire:  { max: [1500, 7000], gpu: 0, cool: 1.6, buoy: 14.0, drag: 1.2, turb: 2.6, g: 0.05, bounce: 0, lit: false, order: 10 },
    spark: { max: [600, 3000], gpu: 512, cool: 0.45, buoy: 1.5, drag: 0.25, turb: 1.2, g: 1.0, bounce: 0.35, lit: false, order: 11 },
    ash:   { max: [800, 4000], gpu: 0, cool: 0.5, buoy: 0.0, drag: 2.2, turb: 0.9, g: 0.08, bounce: 0, lit: true, order: 9 },
    rock:  { max: [48, 160], gpu: 0, cool: 0.08, buoy: 0, drag: 0.02, turb: 0, g: 1.0, bounce: 0.32, lit: true, order: 3 },
  };
  const SPAWN = 2048;     // spawn slots per pool per frame

  /* ============================================================
     A POOL: storage (P pos+age, V vel+life, A size0 size1 seed temp,
     B drag buoy turb tone), a CPU spawn staging buffer, a spawn kernel, an
     update kernel and one draw.
     ============================================================ */
  function makePool(name, shedInto) {
    const L = LOOKS[name];
    const MAX = Math.max(64, Math.round(QS(L.max[0], L.max[1])));
    const GPUN = Math.min(L.gpu, Math.floor(MAX / 3));
    const CPUN = MAX - GPUN;
    const isRock = name === "rock";
    /* ONE interleaved buffer per pool (a stage may bind only 8 storage
       buffers): lanes P pos+age, V vel+life, A size0 size1 seed temp,
       B drag buoy turb tone, and for a rock Q orientation, W spin+radius */
    const SW = isRock ? 6 : 4;
    const D = instancedArray(MAX * SW, "vec4");
    const lane = (k) => ({ element: (i) => D.element(uint(i).mul(uint(SW)).add(uint(k))) });
    const P = lane(0), V = lane(1), A = lane(2), B = lane(3);
    const Q = isRock ? lane(4) : null, W = isRock ? lane(5) : null;
    // the draw reads the same buffer read-only (a vertex stage may not write)
    const DR = storage(D.value, "vec4", MAX * SW).toReadOnly();
    const laneR = (k) => DR.element(instanceIndex.mul(uint(SW)).add(uint(k)));
    const stage = new Float32Array(SPAWN * SW * 4);
    const S = instancedArray(stage, "vec4");
    const pu = { n: uniform(0, "uint"), head: uniform(0, "uint"), cpuN: uniform(CPUN, "uint") };
    // GPU ring (shed particles land here): an atomic counter
    let gpuCounter = null;
    if (GPUN > 0 && R0.backend && R0.backend.isWebGPUBackend) {
      const ca = new THREE.StorageBufferAttribute(new Uint32Array(1), 1);
      gpuCounter = storage(ca, "uint", 1).toAtomic();
    }
    const pool = { name, L, MAX, CPUN, GPUN, SW, D, laneR, P, V, A, B, Q, W, S, stage, pu, gpuCounter,
      head: 0, pending: 0, emitted: 0, frameEmit: 0, mesh: null, kSpawn: null, kUpdate: null, shedInto: shedInto || null };

    // ---- spawn: copy the staged particles into the ring
    pool.kSpawn = Fn(() => {
      const i = instanceIndex;
      If(i.lessThan(pu.n), () => {
        const slot = pu.head.add(i).mod(pu.cpuN);
        const b = i.mul(uint(SW));
        P.element(slot).assign(S.element(b));
        V.element(slot).assign(S.element(b.add(uint(1))));
        A.element(slot).assign(S.element(b.add(uint(2))));
        B.element(slot).assign(S.element(b.add(uint(3))));
        if (isRock) {
          Q.element(slot).assign(S.element(b.add(uint(4))));
          W.element(slot).assign(S.element(b.add(uint(5))));
        }
      });
    })().compute(SPAWN);

    // ---- the update
    pool.kUpdate = isRock ? rockKernel(pool) : gasKernel(pool);
    return pool;
  }

  /* a GPU-side spawn into another pool's GPU ring (the rocks' shed) */
  function gpuSpawn(target, p, v, a, b) {
    if (!target || !target.gpuCounter) return;
    const k = atomicAdd(target.gpuCounter.element(0), uint(1)).toVar();
    const slot = target.pu.cpuN.add(k.mod(uint(target.GPUN)));
    target.P.element(slot).assign(p);
    target.V.element(slot).assign(v);
    target.A.element(slot).assign(a);
    target.B.element(slot).assign(b);
  }

  /* GAS / SPARK / ASH: integrate one particle */
  function gasKernel(pool) {
    const { P, V, A, B, MAX, L } = pool;
    const isSpark = pool.name === "spark", isAsh = pool.name === "ash";
    return Fn(() => {
      const i = instanceIndex;
      const v4 = V.element(i).toVar();
      If(v4.w.greaterThan(0.0), () => {
        const p4 = P.element(i).toVar();
        const a4 = A.element(i).toVar();
        const b4 = B.element(i).toVar();
        const dt = U.dt;
        const age = p4.w.add(dt);
        If(age.greaterThanEqual(v4.w), () => {
          V.element(i).assign(vec4(0.0));
          P.element(i).assign(vec4(0.0, -1e4, 0.0, 0.0));
        }).Else(() => {
          const pos = p4.xyz.toVar(), vel = v4.xyz.toVar();
          const temp = a4.w.mul(exp(dt.mul(-L.cool))).toVar();
          const gy = heightAt(pos.x, pos.z);
          // gravity, eased off by buoyancy while the gas is hot
          const up = b4.y.mul(temp).sub(U.g.mul(L.g));
          vel.y.addAssign(up.mul(dt));
          // drag toward the moving air
          const air = windAt(pos.y, gy);
          // (a plume is carried sideways by the wind it entrains, but its
          // vertical motion is its own buoyancy's: the vertical drag is a third)
          const kd = float(1.0).sub(exp(b4.x.negate().mul(dt)));
          const kdy = float(1.0).sub(exp(b4.x.negate().mul(dt).mul(0.33)));
          vel.addAssign(air.sub(vel).mul(vec3(kd, kdy, kd)));
          // curl turbulence: stronger in hot young gas, scaled by the look
          if (curlNoise && L.turb > 0) {
            const ph = pos.mul(isAsh ? 0.35 : 0.11).add(vec3(0.0, U.time.mul(isAsh ? 0.6 : 0.22), a4.z.mul(13.0)));
            const c = curlNoise(ph);
            vel.addAssign(c.mul(b4.z).mul(dt).mul(float(0.6).add(temp.mul(0.8))));
          }
          if (isAsh) {
            // a flake flutters: it sideslips as it falls, at its own phase
            const ph2 = U.time.mul(float(2.5).add(a4.z.mul(2.0))).add(a4.z.mul(40.0));
            vel.x.addAssign(sin(ph2).mul(0.9).mul(dt));
            vel.z.addAssign(cos(ph2.mul(1.3)).mul(0.9).mul(dt));
          }
          /* A DENSITY CURRENT FLOWS DOWNHILL. Dust is heavier than the air
             round it, so near the ground the slope's own gravity drives it
             down the fall line (and into the gullies): a base surge or a
             rockfall's grit runs down the cone as a billowing, ground-hugging
             cloud instead of hanging where it was thrown. */
          if (L.slope > 0) {
            const nS = groundNormal(pos.x, pos.z);
            const near = float(1.0).sub(smoothstep(a4.x.mul(0.6), a4.x.mul(2.5).add(2.0), pos.y.sub(gy)));
            const heavy = near.mul(float(1.0).sub(temp.mul(0.7))).mul(U.g).mul(L.slope).mul(dt);
            vel.x.addAssign(nS.x.mul(heavy)); vel.z.addAssign(nS.z.mul(heavy));
          }
          pos.addAssign(vel.mul(dt));
          // the ground: stop on it (gas spreads along it), sparks bounce
          const r = a4.x.mul(isSpark ? 0.05 : 0.35);
          If(pos.y.lessThan(gy.add(r)), () => {
            pos.y.assign(gy.add(r));
            if (L.bounce > 0) {
              const n = groundNormal(pos.x, pos.z);
              const vn = dot(vel, n);
              If(vn.lessThan(0.0), () => {
                vel.subAssign(n.mul(vn.mul(1.0 + L.bounce)));
                vel.mulAssign(0.7);
              });
            } else {
              vel.y.assign(max(vel.y, 0.0));
              const fr = exp(dt.mul(-4.0));
              vel.x.mulAssign(fr); vel.z.mulAssign(fr);
              if (isAsh) vel.mulAssign(0.0);
            }
          });
          P.element(i).assign(vec4(pos, age));
          V.element(i).assign(vec4(vel, v4.w));
          A.element(i).assign(vec4(a4.xyz, temp));
        });
      });
    })().compute(MAX);
  }

  /* ROCKS: rigid bodies on the height field */
  function rockKernel(pool) {
    const { P, V, A, B, Q, W, MAX } = pool;
    // the instance matrices the draw reads (written here every frame)
    const mAttr = new THREE.StorageInstancedBufferAttribute(new Float32Array(MAX * 16), 16);
    pool.mAttr = mAttr;
    const M = storage(mAttr, "mat4", MAX);
    // per-instance heat for the draw (temp, seed)
    const heatAttr = new THREE.StorageInstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    pool.heatAttr = heatAttr;
    const HT = storage(heatAttr, "vec4", MAX);
    return Fn(() => {
      const i = instanceIndex;
      const v4 = V.element(i).toVar();
      const live = v4.w.greaterThan(0.0);
      If(live, () => {
        const p4 = P.element(i).toVar(), a4 = A.element(i).toVar(), b4 = B.element(i).toVar();
        const q = Q.element(i).toVar(), w4 = W.element(i).toVar();
        const dt = U.dt;
        const age = p4.w.add(dt);
        const pos = p4.xyz.toVar(), vel = v4.xyz.toVar(), w = w4.xyz.toVar();
        const rad = w4.w;
        const temp = max(a4.w.sub(dt.mul(0.08).div(max(rad, 0.2))), 0.0).toVar();
        // gravity and a little air drag
        vel.y.subAssign(U.g.mul(dt));
        vel.mulAssign(float(1.0).sub(dt.mul(b4.x)));
        pos.addAssign(vel.mul(dt));
        const gy = heightAt(pos.x, pos.z);
        const contact = pos.y.lessThan(gy.add(rad)).toVar();
        If(contact, () => {
          const n = groundNormal(pos.x, pos.z);
          pos.y.assign(gy.add(rad));
          const vn = dot(vel, n);
          If(vn.lessThan(0.0), () => {
            // the bounce: restitution off the normal, falling off for slow hits
            const e = select(vn.lessThan(-2.5), float(0.32), float(0.0));
            vel.subAssign(n.mul(vn.mul(e.add(1.0))));
          });
          // ROLLING: friction drags the contact point toward rolling without
          // slipping, so w -> n x v / r and the slope's own gravity keeps it going
          const vt = vel.sub(n.mul(dot(vel, n)));
          const wRoll = cross(n, vt).div(max(rad, 0.1));
          w.assign(mix(w, wRoll, min(dt.mul(9.0), 1.0)));
          vel.subAssign(vt.mul(min(dt.mul(0.55), 1.0)));      // rolling resistance
        }).Else(() => {
          w.mulAssign(float(1.0).sub(dt.mul(0.05)));
        });
        // integrate the orientation: q += 0.5 dt (w,0) q
        const wq = vec4(w, 0.0);
        const dq = vec4(
          wq.w.mul(q.x).add(wq.x.mul(q.w)).add(wq.y.mul(q.z)).sub(wq.z.mul(q.y)),
          wq.w.mul(q.y).sub(wq.x.mul(q.z)).add(wq.y.mul(q.w)).add(wq.z.mul(q.x)),
          wq.w.mul(q.z).add(wq.x.mul(q.y)).sub(wq.y.mul(q.x)).add(wq.z.mul(q.w)),
          wq.w.mul(q.w).sub(wq.x.mul(q.x)).sub(wq.y.mul(q.y)).sub(wq.z.mul(q.z)),
        );
        q.assign(normalize(q.add(dq.mul(dt.mul(0.5)))));
        // come to rest: slow and on the ground for a while
        const speed = length(vel);
        const dead = age.greaterThan(v4.w);
        // SHED: a hot or fast rock leaves ash and grit behind it (GPU -> GPU)
        const shedP = pool.shedInto;
        const acc = b4.z.toVar();          // a rock's B.z is its shed accumulator
        if (shedP && shedP.gpuCounter) {
          /* ONE PUFF EVERY HALF ITS OWN SIZE OF PATH: an accumulator, not a
             dice roll (dice bunch up and leave gaps: a trail of beads). Up to
             two a frame, laid back along the frame's own step, so even a fast
             rock leaves a continuous streak. A cold block in the air sheds
             nothing; a hot one degasses; on the ground every rock kicks grit. */
          const s0 = rad.mul(1.2).add(0.35);
          const rate = b4.w.mul(speed.div(max(s0.mul(0.5), 0.15)).add(1.5)).mul(select(contact, float(1.0), smoothstep(0.15, 0.5, temp)));
          acc.addAssign(rate.mul(dt));
          for (let s = 0; s < 2; s++) {
            If(acc.greaterThanEqual(1.0).and(dead.not()), () => {
              acc.subAssign(1.0);
              const r2 = hash(i.mul(uint(2654435761)).add(U.frame.mul(uint(40503))).add(uint(17 + s * 101)));
              const r3 = hash(i.mul(uint(2246822519)).add(U.frame.mul(uint(97))).add(uint(91 + s * 57)));
              const off = vec3(r2.sub(0.5), r3.mul(0.5), r3.sub(r2)).mul(rad.mul(0.9));
              const back = vel.mul(dt.mul(s === 0 ? 0.25 : 0.75));
              const hot = temp;
              gpuSpawn(shedP,
                vec4(pos.sub(back).add(off), 0.0),
                vec4(vel.mul(0.22).add(vec3(0.0, float(0.6).add(hot.mul(2.5)), 0.0)), float(1.4).add(r2.mul(1.6)).add(rad.mul(1.2))),
                vec4(s0, rad.mul(3.6).add(1.8), r3, hot.mul(0.4)),
                vec4(0.8, float(1.2).add(hot.mul(5.0)), 1.2, float(0.62).add(hot.mul(0.2))));
            });
          }
          acc.assign(min(acc, 2.0));
        }
        If(dead, () => {
          V.element(i).assign(vec4(0.0));
          P.element(i).assign(vec4(0.0, -1e4, 0.0, 0.0));
        }).Else(() => {
          P.element(i).assign(vec4(pos, age));
          V.element(i).assign(vec4(vel, v4.w));
          A.element(i).assign(vec4(a4.xyz, temp));
          Q.element(i).assign(q);
          W.element(i).assign(vec4(w, rad));
          B.element(i).assign(vec4(b4.xy, acc, b4.w));
        });
      });
      // THE MATRIX the draw reads: position, orientation, the rock's own size
      // (a dead rock draws at scale 0)
      const pp = P.element(i), qq = Q.element(i), sz = select(V.element(i).w.greaterThan(0.0), W.element(i).w, float(0.0));
      const x2 = qq.x.add(qq.x), y2 = qq.y.add(qq.y), z2 = qq.z.add(qq.z);
      const xx = qq.x.mul(x2), xy = qq.x.mul(y2), xz = qq.x.mul(z2);
      const yy = qq.y.mul(y2), yz = qq.y.mul(z2), zz = qq.z.mul(z2);
      const wx = qq.w.mul(x2), wy = qq.w.mul(y2), wz = qq.w.mul(z2);
      const sx = sz, sy = sz.mul(A.element(i).y), sz2 = sz;
      M.element(i).assign(mat4(
        vec4(float(1.0).sub(yy.add(zz)).mul(sx), xy.add(wz).mul(sx), xz.sub(wy).mul(sx), 0.0),
        vec4(xy.sub(wz).mul(sy), float(1.0).sub(xx.add(zz)).mul(sy), yz.add(wx).mul(sy), 0.0),
        vec4(xz.add(wy).mul(sz2), yz.sub(wx).mul(sz2), float(1.0).sub(xx.add(yy)).mul(sz2), 0.0),
        vec4(pp.xyz, 1.0),
      ));
      HT.element(i).assign(vec4(A.element(i).w, A.element(i).z, sz, 0.0));
    })().compute(MAX);
  }

  /* ============================================================
     THE DRAWS
     ============================================================ */
  /* camera-facing quad corners in world space */
  const camRight = vec3(cameraWorldMatrix.element(0).x, cameraWorldMatrix.element(0).y, cameraWorldMatrix.element(0).z);
  const camUp = vec3(cameraWorldMatrix.element(1).x, cameraWorldMatrix.element(1).y, cameraWorldMatrix.element(1).z);

  function quadGeo() {
    const g = new THREE.PlaneGeometry(1, 1);
    return g;
  }

  function gasMesh(pool) {
    const { P, V, A, B, L, name } = pool;
    const lit = L.lit;
    const mat = lit ? new THREE.MeshLambertNodeMaterial() : new THREE.MeshBasicNodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide; mat.fog = true;
    const pA = pool.laneR(0), vA = pool.laneR(1), aA = pool.laneR(2), bA = pool.laneR(3);
    const life = vA.w, age = pA.w;
    const k = clamp(age.div(max(life, 0.001)), 0.0, 1.0);
    const seed = aA.z;
    const isSpark = name === "spark", isFire = name === "fire", isAsh = name === "ash";
    // size over life: gases grow as they entrain air (fast at first)
    let size = mix(aA.x, aA.y, float(1.0).sub(exp(k.mul(-3.2))));
    if (isFire) size = aA.x.mul(float(1.0).add(k.mul(0.6))).mul(float(1.0).sub(k.mul(k).mul(0.55)));
    if (isSpark) size = aA.x;
    const alive = select(life.greaterThan(0.0), float(1.0), float(0.0));
    // corner: rotated in the screen plane (gases), or stretched along the velocity (sparks)
    const c = positionLocal.xy;     // -0.5 .. 0.5
    let world, rotCS = vec2(1.0, 0.0);
    if (isSpark) {
      const vel = vA.xyz;
      const vs = length(vel);
      const dir = select(vs.greaterThan(0.01), vel.div(vs), camUp);
      const side = normalize(cross(dir, pA.xyz.sub(TSL.cameraPosition)).add(vec3(1e-4, 0.0, 0.0)));
      const len = size.mul(float(1.0).add(vs.mul(0.05).min(4.0)));
      world = pA.xyz.add(dir.mul(c.y.mul(len))).add(side.mul(c.x.mul(size)));
    } else {
      // a puff turns slowly as it rolls; a flame tongue stays upright
      const rot = isFire ? seed.sub(0.5).mul(0.5) : seed.mul(6.2832).add(age.mul(seed.sub(0.5).mul(0.5)));
      const cr = cos(rot), sr = sin(rot);
      rotCS = vec2(cr, sr);
      const rx = c.x.mul(cr).sub(c.y.mul(sr)), ry = c.x.mul(sr).add(c.y.mul(cr));
      // a tongue is taller than it is wide and stands on its base
      const wK = isFire ? 0.8 : 1.0, hK = isFire ? 1.7 : 1.0;
      const lift = isFire ? size.mul(0.55) : float(0.0);
      world = pA.xyz.add(camRight.mul(rx.mul(size).mul(wK))).add(camUp.mul(ry.mul(size).mul(hK).add(lift)));
    }
    mat.positionNode = world.mul(alive).add(vec3(0.0, float(-1e4).mul(float(1.0).sub(alive)), 0.0));
    // fragment: the puff's own shape from the atlas (variant by seed), eroded with age
    const tile = floor(seed.mul(3.999));
    const tUv = uv().mul(0.5).add(vec2(fract(tile.mul(0.5)), floor(tile.mul(0.5)).mul(0.5)));
    const tex = texture(atlas(), tUv);
    const vK = varying(k), vT = varying(aA.w), vTone = varying(bA.w), vSeed = varying(seed);
    let alpha, color;
    if (isFire) {
      /* A FLAME TONGUE, not a ball: wide and white-hot at its base, narrowing
         to a licking tip that the noise (scrolling UP, tileable) tears and
         bends; the colour is the gas's own temperature, hottest in the core
         and the root, dull red at the ragged edge and the tip. */
      const fu = uv();
      const y = fu.y, x = fu.x.sub(0.5).mul(2.0);
      const nUv = vec2(fu.x.mul(0.7).add(vSeed.mul(3.7)), y.mul(0.55).sub(U.time.mul(1.1)).add(vSeed.mul(1.9)));
      const n1 = texture(noiseTex(), nUv).r, n2 = texture(noiseTex(), nUv.mul(2.3).add(vec2(0.37, 0.11))).g;
      const n = n1.mul(0.65).add(n2.mul(0.35));
      // a teardrop: round at the root, tapering to a torn tip
      const width = pow(max(float(1.0).sub(y), 0.0), 0.7).mul(0.85).mul(smoothstep(-0.3, 0.1, y)).mul(float(0.7).add(n.mul(0.6)));
      const q = abs(x.add(n.sub(0.5).mul(0.95).mul(y))).div(max(width, 0.02));
      const top = float(0.62).add(n.mul(0.38));
      const body = float(1.0).sub(smoothstep(0.35, 1.0, q)).mul(float(1.0).sub(smoothstep(top.sub(0.25), top, y)));
      const core = pow(max(float(1.0).sub(q), 0.0), 2.0).mul(pow(max(float(1.0).sub(y), 0.0), 0.8));
      const heat = vT.mul(float(0.38).add(core.mul(0.66)));
      alpha = body.mul(body).mul(smoothstep(0.0, 0.12, vK)).mul(float(1.0).sub(smoothstep(0.55, 1.0, vK)));
      color = blackbody(heat).mul(0.42);
      mat.blending = THREE.AdditiveBlending;
    } else if (isSpark) {
      const sUv = uv().sub(0.5);
      const core = smoothstep(0.5, 0.0, length(vec2(sUv.x.mul(2.0), sUv.y)));
      alpha = core.mul(float(1.0).sub(smoothstep(0.7, 1.0, vK)));
      color = blackbody(vT.mul(0.85).add(0.15));
      mat.blending = THREE.AdditiveBlending;
    } else if (isAsh) {
      const aUv = uv().sub(0.5);
      alpha = smoothstep(0.5, 0.3, length(aUv)).mul(float(1.0).sub(smoothstep(0.8, 1.0, vK))).mul(0.9);
      color = mix(vec3(0.42, 0.41, 0.39), vec3(0.7, 0.69, 0.66), vSeed);      // burnt leaf and grass ash: pale grey
    } else {
      // smoke / dust: the billow; its edge eaten into wisps as it ages (the
      // erosion threshold climbs with age), never faded as a disc
      const erode = tex.g.mul(0.35).add(0.05).mul(vK.mul(1.3));
      const den = smoothstep(erode, erode.add(0.45), tex.r);
      const fadeIn = smoothstep(0.0, 0.05, vK), fadeOut = float(1.0).sub(smoothstep(0.55, 1.0, vK));
      const thick = name === "dust" ? 0.44 : 0.36;
      alpha = den.mul(fadeIn).mul(fadeOut).mul(thick);
      const tone = vTone;
      const base = name === "dust"
        ? mix(vec3(0.36, 0.31, 0.25), vec3(0.11, 0.095, 0.08), tone)
        : mix(mix(vec3(0.80, 0.80, 0.78), vec3(0.30, 0.29, 0.28), smoothstep(0.0, 0.5, tone)), vec3(0.035, 0.032, 0.03), smoothstep(0.5, 1.0, tone));
      color = base;
      // each lobe's own normal (the atlas), turned with the quad into view space
      const vR = varying(rotCS);
      const nt = vec2(tex.b, tex.a).mul(2.0).sub(1.0);
      const nv = vec2(nt.x.mul(vR.x).sub(nt.y.mul(vR.y)), nt.x.mul(vR.y).add(nt.y.mul(vR.x)));
      const nrm = normalize(vec3(nv, sqrt(max(float(1.0).sub(dot(nv, nv)), 0.04))));
      mat.normalNode = nrm;
      // the hot young underside glows on its own (the fire under it)
      mat.emissiveNode = blackbody(vT).mul(vT.mul(vT)).mul(smoothstep(0.25, -0.6, nrm.y)).mul(0.65);
    }
    if (softParticles && !isSpark) {
      try { alpha = softParticles({ opacity: alpha, distance: isFire ? 0.6 : 1.6 }); } catch (e) { /* no depth copy: hard edges */ }
    }
    mat.colorNode = color;
    mat.opacityNode = alpha;
    mat.alphaTest = 0.0;
    mat.premultipliedAlpha = false;
    if (isFire || isSpark) { mat.toneMapped = true; }
    const mesh = new THREE.Mesh(quadGeo(), mat);
    mesh.count = pool.MAX;
    mesh.frustumCulled = false;
    mesh.renderOrder = L.order;
    mesh.name = "gpufx-" + name;
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = mesh.receiveShadow = false;
    return mesh;
  }

  let _rockGeo = null;
  function rockGeo() {
    if (_rockGeo) return _rockGeo;
    let g = new THREE.IcosahedronGeometry(1, 2);
    // r187 polyhedra are non-indexed: a corner shared by six faces is moved
    // by a function of its POSITION, so it moves as one and the rock stays closed
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      // a broken block: a lumpy ball with a few big flat fracture faces
      let k = 0.88 + 0.2 * Math.sin(x * 3.1 + 1.3) * Math.sin(y * 2.7 + 0.4) * Math.sin(z * 3.3 + 2.2);
      k = Math.min(k, 1 / (1 + 0.55 * Math.max(0, x * 0.62 + y * 0.5 - 0.3)));
      k = Math.min(k, 1 / (1 + 0.6 * Math.max(0, -y * 0.8 + z * 0.3 - 0.35)));
      k = Math.min(k, 1 / (1 + 0.5 * Math.max(0, -x * 0.7 - z * 0.45 - 0.4)));
      p.setXYZ(i, x * k * 1.05, y * k * 0.84, z * k);
    }
    g.computeVertexNormals();     // per face (non-indexed): a rock has edges
    _rockGeo = g;
    return g;
  }
  function rockMesh(pool) {
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.93, metalness: 0.0 });
    const HT = storage(pool.heatAttr, "vec4", pool.MAX).toReadOnly();
    const h = HT.element(instanceIndex);
    const vTemp = varying(h.x), vSeed = varying(h.y);
    // basalt: near black, a little variation per block
    mat.colorNode = mix(vec3(0.045, 0.04, 0.037), vec3(0.11, 0.1, 0.095), vSeed);
    // the cracks glow while it is hot: a cellular-ish pattern off the local
    // position, opening wider the hotter the rock
    const pl = positionLocal.mul(3.1).add(vec3(vSeed.mul(9.0)));
    const crack = abs(sin(pl.x.add(sin(pl.y.mul(1.7)).mul(1.2))).mul(sin(pl.z.mul(1.3).add(sin(pl.x.mul(2.1))))));
    const open = smoothstep(float(0.18).add(vTemp.mul(0.3)), 0.0, crack);
    mat.emissiveNode = blackbody(vTemp).mul(open.mul(vTemp).add(vTemp.mul(vTemp).mul(0.25))).mul(1.6);
    const mesh = new THREE.InstancedMesh(rockGeo(), mat, pool.MAX);
    mesh.instanceMatrix = pool.mAttr;
    mesh.count = pool.MAX;
    mesh.frustumCulled = false;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.name = "gpufx-rock";
    mesh.renderOrder = pool.L.order;
    return mesh;
  }

  /* ============================================================
     THE ENGINE
     ============================================================ */
  let parent = null;
  function root() {
    if (parent && parent.parent) return parent;
    if (!CBZ.scene) return null;
    parent = new THREE.Group();
    parent.name = "gpufx";
    parent.matrixAutoUpdate = false;
    CBZ.scene.add(parent);
    for (const k in GP.pools) if (GP.pools[k].mesh) parent.add(GP.pools[k].mesh);
    return parent;
  }
  function pool(name) {
    let p = GP.pools[name];
    if (p) return p;
    if (!LOOKS[name]) return null;
    // a rock's kernel writes into its shed target's GPU ring: build that first
    p = makePool(name, name === "rock" ? pool("smoke") : null);
    GP.pools[name] = p;
    p.mesh = name === "rock" ? rockMesh(p) : gasMesh(p);
    const r = root(); if (r) r.add(p.mesh);
    return p;
  }

  /* CPU -> the staging buffer */
  const rnd = Math.random;
  function stageOne(p, x, y, z, vx, vy, vz, life, s0, s1, temp, drag, buoy, turb, tone) {
    if (p.pending >= SPAWN) return false;
    const o = p.pending * (p.name === "rock" ? 24 : 16), S = p.stage;
    S[o] = x; S[o + 1] = y; S[o + 2] = z; S[o + 3] = 0;
    S[o + 4] = vx; S[o + 5] = vy; S[o + 6] = vz; S[o + 7] = life;
    S[o + 8] = s0; S[o + 9] = s1; S[o + 10] = rnd(); S[o + 11] = temp;
    S[o + 12] = drag; S[o + 13] = buoy; S[o + 14] = turb; S[o + 15] = tone;
    p.pending++;
    return true;
  }
  function emit(look, o) {
    if (!GP.on || !o) return 0;
    const p = pool(look);
    if (!p || look === "rock") return 0;
    const L = p.L;
    const n = Math.max(0, Math.min(SPAWN, o.n == null ? 1 : o.n | 0));
    const x = +o.x || 0, y = +o.y || 0, z = +o.z || 0, r = +o.r || 0, rUp = o.rUp == null ? 1 : +o.rUp;
    const vx = +o.vx || 0, vy = +o.vy || 0, vz = +o.vz || 0, vr = +o.vr || 0;
    const life = o.life > 0 ? +o.life : 3, lifeR = o.lifeR != null ? +o.lifeR : life * 0.3;
    const s0 = o.size > 0 ? +o.size : 1, s1 = o.grow > 0 ? +o.grow : s0 * 3;
    const temp = o.temp != null ? +o.temp : 0;
    const drag = o.drag != null ? +o.drag : L.drag, buoy = o.buoy != null ? +o.buoy : L.buoy;
    const turb = o.turb != null ? +o.turb : L.turb, tone = o.tone != null ? +o.tone : 0.5;
    let k = 0;
    for (let i = 0; i < n; i++) {
      let dx = 0, dy = 0, dz = 0;
      if (r > 0) { do { dx = rnd() * 2 - 1; dy = rnd() * 2 - 1; dz = rnd() * 2 - 1; } while (dx * dx + dy * dy + dz * dz > 1); }
      const ex = vr ? (rnd() * 2 - 1) * vr : 0, ey = vr ? (rnd() * 2 - 1) * vr : 0, ez = vr ? (rnd() * 2 - 1) * vr : 0;
      if (!stageOne(p, x + dx * r, y + dy * r * rUp, z + dz * r, vx + ex, vy + ey, vz + ez,
        Math.max(0.05, life + (rnd() * 2 - 1) * lifeR), s0 * (0.8 + 0.4 * rnd()), s1 * (0.8 + 0.4 * rnd()), temp, drag, buoy, turb, tone)) break;
      k++;
    }
    p.emitted += k; p.frameEmit += k;
    return k;
  }
  function rock(o) {
    if (!GP.on || !o) return false;
    const p = pool("rock");
    if (!p || p.pending >= SPAWN) return false;
    const o6 = p.pending * 24, S = p.stage;
    const size = o.size > 0 ? +o.size : 0.6;
    // a random orientation, a tumble
    let qx = rnd() - 0.5, qy = rnd() - 0.5, qz = rnd() - 0.5, qw = rnd() - 0.5;
    const ql = Math.hypot(qx, qy, qz, qw) || 1; qx /= ql; qy /= ql; qz /= ql; qw /= ql;
    const sp = o.spin != null ? +o.spin : 4;
    S[o6] = +o.x || 0; S[o6 + 1] = +o.y || 0; S[o6 + 2] = +o.z || 0; S[o6 + 3] = 0;
    S[o6 + 4] = +o.vx || 0; S[o6 + 5] = +o.vy || 0; S[o6 + 6] = +o.vz || 0; S[o6 + 7] = o.life > 0 ? +o.life : 30;
    S[o6 + 8] = size; S[o6 + 9] = 0.75 + 0.3 * rnd(); S[o6 + 10] = rnd(); S[o6 + 11] = o.temp != null ? +o.temp : 0;
    S[o6 + 12] = 0.02; S[o6 + 13] = 0; S[o6 + 14] = 0; S[o6 + 15] = o.shed != null ? +o.shed : 1;
    S[o6 + 16] = qx; S[o6 + 17] = qy; S[o6 + 18] = qz; S[o6 + 19] = qw;
    S[o6 + 20] = (rnd() - 0.5) * sp; S[o6 + 21] = (rnd() - 0.5) * sp; S[o6 + 22] = (rnd() - 0.5) * sp; S[o6 + 23] = size;
    p.pending++; p.emitted++; p.frameEmit++;
    return true;
  }

  /* ---- the height field: baked off a groundAt, a slice of rows a frame -- */
  let bake = null;
  function setGround(groundAt, cx, cz, size, res) {
    if (typeof groundAt !== "function") { U.gOn.value = 0; bake = null; return; }
    res = Math.max(16, Math.min(GRES, res | 0 || GRES));
    size = size > 0 ? +size : 600;
    bake = { fn: groundAt, x0: (+cx || 0) - size / 2, z0: (+cz || 0) - size / 2, size, res, row: 0 };
    lastGround = { fn: groundAt, cx: +cx || 0, cz: +cz || 0, size };
  }
  /* the same field asked for twice (an eruption, then the wildfire it lights)
     is baked once; a covering field already in place is kept */
  let lastGround = null;
  function ensureGround(groundAt, cx, cz, size, res) {
    const L = lastGround;
    if (L && L.fn === groundAt && Math.abs(L.cx - cx) + Math.abs(L.cz - cz) + (size > L.size ? size - L.size : 0) < 1) return;
    if (L && L.fn === groundAt && L.size >= size + 2 * Math.max(Math.abs(L.cx - cx), Math.abs(L.cz - cz))) return;
    setGround(groundAt, cx, cz, size, res);
  }
  function bakeSlice(budgetMs) {
    if (!bake) return;
    const t0 = performance.now();
    const B = bake, step = B.size / (B.res - 1);
    while (B.row < B.res && performance.now() - t0 < budgetMs) {
      const z = B.z0 + B.row * step, o = B.row * B.res;
      for (let i = 0; i < B.res; i++) {
        let h = 0;
        try { h = +B.fn(B.x0 + i * step, z) || 0; } catch (e) { h = 0; }
        hCPU[o + i] = h;
      }
      B.row++;
    }
    if (B.row >= B.res) {
      heights.value.needsUpdate = true;
      U.gOrigin.value.set(B.x0, B.z0); U.gSize.value = B.size; U.gRes.value = B.res; U.gOn.value = 1;
      GP.ground = { x0: B.x0, z0: B.z0, size: B.size, res: B.res };
      bake = null;
    }
  }

  /* ---- the frame ---------------------------------------------------- */
  let frameNo = 0;
  function step(dt) {
    if (!GP.on) return;
    if (bake) bakeSlice(4);
    if (!root()) return;
    const R = CBZ.renderer;
    // the wind: the weather's, unless pinned
    if (windOverride) U.wind.value.copy(windOverride);
    else if (CBZ.weatherWind) {
      try {
        const w = CBZ.weatherWind();
        const sp = Math.max(0.6, +w.speed || 0);
        const L = Math.hypot(w.x, w.z) || 1;
        U.wind.value.set(w.x / L * sp, 0, w.z / L * sp);
      } catch (e) { /* keep the last wind */ }
    }
    U.g.value = (CBZ.TUNE && CBZ.TUNE.gravity > 0) ? Math.min(30, CBZ.TUNE.gravity) : 9.8;
    if (!(dt > 0)) return;
    dt = Math.min(dt, 1 / 20);
    U.dt.value = dt; U.time.value += dt; U.frame.value = ++frameNo;
    const t0 = performance.now();
    for (const k in GP.pools) {
      const p = GP.pools[k];
      if (p.pending > 0) {
        const SW = p.name === "rock" ? 24 : 16;
        p.S.value.needsUpdate = true;
        if (p.S.value.clearUpdateRanges) { p.S.value.clearUpdateRanges(); p.S.value.addUpdateRange(0, p.pending * SW); }
        p.pu.n.value = p.pending; p.pu.head.value = p.head;
        R.compute(p.kSpawn);
        p.head = (p.head + p.pending) % p.CPUN;
        p.pending = 0;
      }
      p.frameEmit = 0;
    }
    // rocks first: they shed into the gas pools this same frame
    if (GP.pools.rock) R.compute(GP.pools.rock.kUpdate);
    for (const k in GP.pools) if (k !== "rock") R.compute(GP.pools[k].kUpdate);
    GP.computeMs = performance.now() - t0;
  }

  function clear(look) {
    for (const k in GP.pools) {
      if (look && k !== look) continue;
      const p = GP.pools[k];
      p.pending = 0;
      // the CPU copy of the storage is all zeros (the GPU owns the live state): uploading it kills every particle
      p.D.value.array.fill(0); p.D.value.needsUpdate = true;
    }
  }

  function stats() {
    const out = { on: GP.on, backend: R0.cbzBackend, computeMs: +GP.computeMs.toFixed(3), pools: {} };
    for (const k in GP.pools) {
      const p = GP.pools[k];
      out.pools[k] = { max: p.MAX, emitted: p.emitted, gpuRing: p.GPUN };
    }
    if (GP.ground) out.ground = GP.ground;
    return out;
  }

  // the live face (after the renderer's init: compute before it throws)
  function goLive() {
    GP.on = true;
    GP.emit = emit;
    GP.rock = rock;
    GP.setGround = setGround;
    GP.ensureGround = ensureGround;
    GP.setWind = function (x, y, z) { windOverride = x == null ? null : new THREE.Vector3(+x || 0, +y || 0, +z || 0); };
    GP.clear = clear;
    GP.stats = stats;
    GP.pool = pool;
    GP.step = step;
    GP.U = U;
    GP.heightAtCPU = function (x, z) {
      const g = GP.ground; if (!g) return null;
      const u = (x - g.x0) / g.size * (g.res - 1), v = (z - g.z0) / g.size * (g.res - 1);
      if (u < 0 || v < 0 || u >= g.res - 1 || v >= g.res - 1) return null;
      const iu = u | 0, iv = v | 0, fu = u - iu, fv = v - iv, o = iv * g.res + iu;
      return (hCPU[o] * (1 - fu) + hCPU[o + 1] * fu) * (1 - fv) + (hCPU[o + g.res] * (1 - fu) + hCPU[o + g.res + 1] * fu) * fv;
    };
  }
  /* LIVE ONLY ON THE REAL WEBGPU BACKEND. The WebGPU renderer's WebGL2
     fallback (no navigator.gpu) runs compute as transform feedback, with no
     atomics and no storage reads in the vertex stage: the engine stays off
     there (on === false) and the callers keep their old builders. */
  (R0.cbzReady || Promise.resolve()).then(function () {
    if (!(R0.backend && R0.backend.isWebGPUBackend)) return;
    try { goLive(); } catch (e) { console.error("[gpufx] init", e); }
  });

  /* the clock: the GAME's dt while playing (so a frozen-rAF CBZ.stepSim
     storyboard advances it tick for tick), nothing while paused */
  if (CBZ.onAlways) {
    CBZ.onAlways(96.5, function (dt) {
      if (!GP.on) return;
      const playing = !CBZ.game || CBZ.game.state === "playing";
      try { step(playing ? dt : 0); } catch (e) { console.error("[gpufx]", e); GP.on = false; }
    });
  }
})();
