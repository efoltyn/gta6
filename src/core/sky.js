/* ============================================================
   core/sky.js — THE SKY AND THE EDGE OF THE WORLD.
   WHY: the world must never visibly end. The old dome was r=400 with
   depthWrite ON — anything past 400u got depth-rejected, so the far
   island/city VANISHED across town. Now: an r=850 dome (camera far is
   1000) that writes no depth, whose horizon is forced to EXACTLY the
   scene fog colour every frame (no seam between fogged ground and sky,
   in every mode, at every time of day), stars + sun + moon riding
   daynight's clock, and clouds over every inhabited region.
   NO HORIZON RINGS — owner's standing order (filmed it twice): no
   painted skyline cylinders, no window-light ring, no haze band. The
   horizon is the real sea + fog, nothing else. Do not re-add them.

   THE SUNSET PASS (user-filmed: skyline read as flat white paper
   cutouts, dusk read as one flat orange wash):
   - the dome canvas is now a TRUE multi-stop gradient driven by
     deliberate palette tables (day / dusk / night) — zenith stays deep
     blue at sunset while a wide warm BURN pinned to the sun's azimuth
     makes the horizon glow on the sun's side only. A uniform tint
     (the old daynight skyC multiply) mathematically cannot do this;
     daynight now leaves the dome tint white and this file owns colour.
   - the sun disc grows a big soft additive halo at golden hour/dusk.
   BUDGET: the authored daylight photograph is the one cloud source. Procedural
   box/billboard layers are retained only as dormant fallback code and are not
   mounted or updated, avoiding both the visual double-cloud and two draw calls.
   - assets/sky/day.jpg (2:1 equirect) is used as the day layer when it
     loads; it crossfades OUT at golden hour (the photo has no sunset
     in it) and the procedural gradient takes over.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const scene = CBZ.scene;
  const g = CBZ.game;

  // seeded prng so the skyline is the same city every session (players
  // learn the silhouette of "their" town — it reads as a place, not noise)
  function mulberry32(s) {
    return function () {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  /* ---------------- 0a. THE SKY AT ALTITUDE (SKY_ALTITUDE) -------------
     OWNER (with a screenshot from the pilot origin's B-2 at 1,750 m):
     "when too high sky goes black and the fake sky doesn't show… sun acts
     strange, rising from looking like its coming from the ground instead
     of coming from horizon."

     Both symptoms were ONE line. The rig followed the camera in x/z only
     (`rig.position.set(cam.x, 0, cam.z)`), so:
       • the r=850 BackSide dome was centred on SEA LEVEL. Above y=850 the
         camera is OUTSIDE the sphere, a back-faced sphere seen from
         outside draws nothing, and the sky is a black void. At 1,750 m
         you are twice the dome's radius above its centre.
       • the sun/moon/halo/glare sprites sit at radius 795 on that same
         rig, so their apparent direction was measured from a point
         1,750 m BELOW the eye. The sun at true elevation 0° appeared at
         asin(795·sin(0°) − 1750)/795 → far under the airframe: a glow
         coming up out of the terrain instead of a disc on the horizon.

     THE SUN IS AT INFINITY. Its apparent direction is the SAME from a
     kerb and from 5 km up, and that is exactly what centring the rig on
     the camera in all three axes restores — the disc lands on the real
     `CBZ.sun` direction at every altitude, for free, with no per-altitude
     correction of any kind. Nothing else has to move.

     This is only safe because the dome is a pure background: MeshBasic,
     depthWrite:false, depthTest:false, renderOrder −10000. It cannot
     occlude, depth-reject or z-fight with world geometry no matter where
     its centre sits, so wrapping it around the camera costs nothing.

     THE HORIZON LINE DOES NOT MOVE, AND THAT IS DERIVED, NOT LAZY. Our
     world is FLAT (scrolls/claude/doctrine.md — the true sphere was refused
     on arithmetic). On a flat sea the horizon is the vanishing line of
     the water plane, which sits at EXACTLY eye level at every altitude
     (atan(h/d) → 0 as d → ∞); only a curved earth dips it. So the
     painted horizon stays at v=0.5 and everything below it stays the
     pure fog colour — which is also what closes the seam at altitude:
     the water plate is clipped at camera.far (≥7000 m airborne), so
     between 0° and asin(1750/7000) = 14.5° of depression there is no
     geometry at all and the dome IS the distant sea. Painting a
     "horizon dip" there would be a fake band, and fake bands are banned
     by the same owner order as the skyline rings.
  --------------------------------------------------------------------- */
  if (CBZ.CONFIG.SKY_ALTITUDE == null) CBZ.CONFIG.SKY_ALTITUDE = true;

  // Barometric scale height of Earth's atmosphere. Pressure — and with it
  // the Rayleigh column that IS the blue of the sky — falls as exp(-h/H).
  const AIR_SCALE_H = 8500;   // m
  // Aerosol (haze/dust/water-vapour) scale height. Much lower than the gas
  // column: this is the layer that makes the bright band hugging the horizon.
  const HAZE_SCALE_H = 1200;  // m
  // What the sky tends toward once you have climbed out of the air that lit
  // it: not grey, but a deep violet-black — high-altitude skies desaturate
  // toward space, they do not fade toward the fog.
  const SPACE = new THREE.Color(0x040814);

  // Everything sky-distance lives on one rig that FOLLOWS the camera, so
  // the sky surrounds the player in all three worlds (escape z≈0,
  // survival z≈600, city z≈-700) — a dome pinned to origin showed as a
  // black "roof" over the far arenas.
  const rig = new THREE.Group();
  scene.add(rig);

  /* ---------------- 0. palette tables --------------------------------
     Deliberate keyframes instead of deriving every colour from the one
     fog colour (that derivation is exactly what made day rings read as
     white paper and dusk read flat). Day ring tints still TRACK the
     live fog (weather darkens them correctly) — but desaturated and
     stepped darker; dusk/night looks are authored here. */
  // UPPER-ATMOSPHERE BAND (`top`): the dome used to start at the zenith stop
  // and run straight down, so from an aircraft — where you are looking at a
  // lot of sky above the zenith line — the whole upper hemisphere was one
  // flat colour. A fourth, darker/denser stop above the zenith gives the sky
  // real vertical depth for the cost of one extra gradient stop in a canvas
  // repaint that is already throttled to <=10Hz.
  const PAL = {
    day: {
      top: new THREE.Color(0x14418f),   // thin air above the zenith
      zen: new THREE.Color(0x2a64c8),   // zenith blue
      mid: new THREE.Color(0x6fa3e8),   // mid-sky
    },
    dusk: {
      top: new THREE.Color(0x0e1636),
      zen: new THREE.Color(0x1d2c58),   // zenith STAYS deep blue at sunset
      mid: new THREE.Color(0x8a5f7e),   // mauve mid-band
      ringNear: new THREE.Color(0x2e2840), // dark backlit silhouette
      ringFar: new THREE.Color(0x4d3c52),  // one haze step lighter
      win: new THREE.Color(0xffa45e),      // window dots warm up
    },
    /* THE BLUE HOUR: sun 4..8 degrees down, the burn gone from the horizon,
       and the whole dome a deep saturated blue before it goes black. The
       palette used to fall from the dusk mauve straight to the night table
       the moment the sun crossed the horizon. */
    blue: {
      top: new THREE.Color(0x0a1334),
      zen: new THREE.Color(0x152b62),
      mid: new THREE.Color(0x2c4a8c),
    },
    night: {
      top: new THREE.Color(0x02030a),
      zen: new THREE.Color(0x05080f),
      mid: new THREE.Color(0x0c1428),
      ringNear: new THREE.Color(0x0a0e16), // near-black; windows carry it
      ringFar: new THREE.Color(0x121a2b),
    },
    /* THE STORM DECK (section 1b): what the cloud's underside sends down, as
       LINEAR light, not a screen hex. Overhead you look through the whole
       thickness of the cloud; near the horizon daylight comes in under it.
       `pale` is a bright grey overcast (a snow sky, a warm front), `black` is
       a supercell or a hurricane wall; deckDark picks between them. */
    storm: {
      paleTop: new THREE.Color(0.150, 0.170, 0.196), paleLow: new THREE.Color(0.360, 0.395, 0.430),
      blackTop: new THREE.Color(0.012, 0.015, 0.020), blackLow: new THREE.Color(0.115, 0.135, 0.155),
    },
    glow: { // the sunset burn, golden hour (sun up) → civil dusk (sun dipped)
      golden: new THREE.Color(0xffd98c),
      goldenMid: new THREE.Color(0xffb15e),
      civil: new THREE.Color(0xff7330),    // hot orange core
      civilMid: new THREE.Color(0xff5a57), // pink shoulder
    },
  };

  function css(c) {
    return "rgb(" + Math.round(c.r * 255) + "," + Math.round(c.g * 255) + "," + Math.round(c.b * 255) + ")";
  }
  function cssA(c, aa) {
    return "rgba(" + Math.round(c.r * 255) + "," + Math.round(c.g * 255) + "," + Math.round(c.b * 255) + "," + (+aa).toFixed(3) + ")";
  }

  /* ---------------- 1. the dome -------------------------------------
     r=850 < camera far (1000); depthWrite:false so it can never depth-
     reject real geometry behind/inside it. The canvas is repainted
     (throttled) so its horizon band ALWAYS equals scene.fog.color
     divided by the dome's tint — survival's env override multiplies the
     dome by material.color, so texel × tint must land exactly on the
     fog colour where sky meets ground. */
  let SKY_W = CBZ.deviceClass === "phone" ? 512
    : ((!CBZ.isMobileDevice && !CBZ.lowPowerGPU && (CBZ.qualityLevel || 0) >= 4) ? 2048 : 1024);
  let SKY_H = SKY_W >> 1, HORIZON_Y = SKY_H * 0.5; // v=0.5 = y-0 horizon
  const skyCanvas = document.createElement("canvas");
  skyCanvas.width = SKY_W; skyCanvas.height = SKY_H;
  skyCanvas._cbzKeepSize = true;
  const skyCtx = skyCanvas.getContext("2d");
  function makeSkyTex() {
    const t = new THREE.CanvasTexture(skyCanvas);
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    // THE DOME IS LIVE. It is repainted only when the light moves, and a still
    // mid-morning (the title screen, a role being picked) moves nothing for
    // minutes: core/texfree.js's sweep took that for a settled canvas, shrank
    // it to 1x1 after 30 s, and the first repaint of the run (Play moves the
    // camera and the fog) uploaded one pixel: the black sky at the start of a
    // fresh page. Never swept.
    if (CBZ.texKeep) CBZ.texKeep(t);
    return t;
  }
  let skyTex = makeSkyTex();
  const dome = new THREE.Mesh(
    // 48x32 rather than 32x20: at altitude the horizon ramp compresses to a
    // few degrees (see hazeK below) and a 9°-tall latitude band was wide
    // enough to facet it. One dome, 1536 quads — free, and it buys a clean
    // horizon line from an aircraft.
    new THREE.SphereGeometry(850, 48, 32),
    // This is a background, never world geometry. The old depth-tested sphere
    // sat only 850 m from the camera; once aircraft draw distance grew to
    // kilometres its lower hemisphere passed the depth test in front of dry
    // land and painted a fake light-blue/grey "second water" over the map.
    // Draw it first without touching/testing depth so every real land, ocean,
    // mountain and building deterministically overwrites it afterward.
    new THREE.MeshBasicMaterial({
      map: skyTex, side: THREE.BackSide, fog: false,
      depthWrite: false, depthTest: false, dithering: true,
    })
  );
  dome.renderOrder = -10000;
  dome.frustumCulled = false;
  rig.add(dome);
  dome.userData.noCoat = true;   // weather.js wets every upward surface; the zenith grew puddles
  CBZ.skyDome = dome; // modes/survival.js tints this for disaster moods

  // optional photo sky: assets/sky/day.jpg (equirect 2:1). Pre-downscaled
  // ONCE into an offscreen canvas so each repaint is a cheap blit, never a
  // 2048×1024 rescale. If the file is missing/broken we just stay procedural.
  let photoLayer = null, photoImg = null;
  function buildPhotoLayer(img) {
    if (!img) return;
    const pc = document.createElement("canvas");
    pc.width = SKY_W; pc.height = Math.floor(SKY_H * 0.66); // upper sky only; fog band owns the rest
    pc.getContext("2d").drawImage(img, 0, 0, img.width, img.height * 0.66, 0, 0, pc.width, pc.height);
    if (photoLayer) { photoLayer.width = 1; photoLayer.height = 1; }
    photoLayer = pc;
    forcePaint = true;
  }
  (function loadPhoto() {
    const img = new Image();
    img.onload = function () {
      if (!CBZ.isMobileDevice) photoImg = img;
      buildPhotoLayer(img);
    };
    img.onerror = function () { photoLayer = null; photoImg = null; };
    img.src = (CBZ.ASSET_ROOT || "") + "assets/sky/day.jpg";
  })();

  /* ---------------- 1b. THE STORM DECK, IN THE DOME'S OWN SHADER ------
     Owner, holding a photograph of a real strike: "the issue is the sky is a
     nice blue sky with hardly any clouds during the lightning storm." The
     first answer painted cloud into the dome's canvas from a tile, ten times
     a second: three tile widths round the horizon, blurred by the canvas
     size, near-white because a hex here goes to the tone map as a linear
     value (0x5b6874 is a light grey on screen), and cut off at its edge by a
     vertical line up the sky.

     Now the deck is a flat ceiling the shader looks up at. Each pixel of the
     dome projects its ray onto a plane overhead (curved down at the horizon),
     so cloud above you is large and cloud at the horizon is crushed into the
     last few degrees; it is warped fractal noise off one 256 px tile, moving
     with the ONE wind every frame, lit from the bright rim under the deck:
       body      dark straight up (the whole thickness of the cloud), paler
                 low down where daylight leaks in under it;
       relief    the underside's own lumps, shaded by a height difference
                 along the light: mammatus, rolls, hanging scud;
       front     coverage k moves a ragged edge ACROSS that plane from the
                 upwind horizon, so a storm arrives as a shelf overhead, and
                 the CPU can ask the same question of any direction (deckAt);
       stroke    a flash lights the cloud from inside round where it fired,
                 its lumps showing against the glow.
     The mood is two numbers off CBZ.survEnv (systems/disasters.js):
     deckDark 0..1 and deckTint (a hex the cloud leans to: a supercell's
     green, a smoke pall's brown). WebGL only; the node renderer keeps the
     plain gradient ceiling paintDeck lays into the canvas. */
  const DECK_N = 256;
  let deckTex = null;
  // (a generator, a piece an octave: its noise was 94 ms in one step, the step the weather turned in)
  function* deckSteps() {
    // R: broad masses  G: billows (round lobes with creases between them)  B: fine wisps  A: a second
    // broad field, for warping the other three. Every octave's period divides
    // the tile, so it wraps in both axes.
    const lat = function (P, seed) {
      const a = new Float32Array(P * P);
      for (let i = 0; i < P * P; i++) {
        let n = Math.imul(i + 1, 374761393) ^ Math.imul(seed + 7, 668265263);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        a[i] = ((n ^ (n >>> 16)) >>> 0) / 4294967296;
      }
      return a;
    };
    const field = function* (oct, seed, fold) {
      const f = new Float32Array(DECK_N * DECK_N);
      let norm = 0, lo = 9, hi = -9;
      for (let o = 0; o < oct.length; o++) {
        const O = oct[o], P = O[0], amp = O[1], L = lat(P, seed + o * 13), cell = DECK_N / P; norm += amp;
        for (let y = 0; y < DECK_N; y++) {
          const fy = y / cell, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
          const y0 = (iy % P) * P, y1 = ((iy + 1) % P) * P;
          for (let x = 0; x < DECK_N; x++) {
            const fx = x / cell, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
            const x0 = ix % P, x1 = (ix + 1) % P;
            const a = L[y0 + x0], b = L[y0 + x1], c = L[y1 + x0], d = L[y1 + x1];
            const v = (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
            f[y * DECK_N + x] += amp * (fold ? Math.sqrt(Math.abs(v * 2 - 1)) : v);
          }
        }
        yield;
      }
      for (let i = 0; i < f.length; i++) { f[i] /= norm; if (f[i] < lo) lo = f[i]; if (f[i] > hi) hi = f[i]; }
      for (let i = 0; i < f.length; i++) f[i] = (f[i] - lo) / (hi - lo);
      return f;
    };
    const R = yield* field([[4, 0.5], [8, 0.27], [16, 0.14], [32, 0.07]], 1, false);
    const G = yield* field([[8, 0.5], [16, 0.28], [32, 0.15], [64, 0.07]], 101, true);
    const B = yield* field([[16, 0.45], [32, 0.28], [64, 0.17], [128, 0.1]], 201, false);
    const A = yield* field([[4, 0.6], [8, 0.4]], 301, false);
    const px = new Uint8Array(DECK_N * DECK_N * 4);
    for (let i = 0; i < DECK_N * DECK_N; i++) { px[i * 4] = R[i] * 255; px[i * 4 + 1] = G[i] * 255; px[i * 4 + 2] = B[i] * 255; px[i * 4 + 3] = A[i] * 255; }
    yield;
    deckTex = new THREE.DataTexture(px, DECK_N, DECK_N, THREE.RGBAFormat);
    deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping;
    deckTex.magFilter = THREE.LinearFilter; deckTex.minFilter = THREE.LinearMipmapLinearFilter;
    deckTex.generateMipmaps = true; deckTex.anisotropy = 4;
    deckTex.needsUpdate = true;
    if (CBZ.texKeep) CBZ.texKeep(deckTex);
  }
  // -> the deck's noise, or null: it is being made, and the storm is still too thin to show it (thick: the rest of it now)
  let deckJob = null;
  function buildDeck(thick) {
    if (deckTex) return deckTex;
    if (!deckJob && CBZ.inPieces) deckJob = CBZ.inPieces(deckSteps(), { name: "the cloud deck", later: true });
    if (!deckJob) { for (const _ of deckSteps()); } else if (thick && !deckJob.done) deckJob.finish();
    if (deckTex) deckJob = null;
    return deckTex;
  }
  const _noDeck = new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1, THREE.RGBAFormat);
  _noDeck.needsUpdate = true;
  const deckU = {
    dkTex: { value: _noDeck },
    dkA: { value: new THREE.Vector4(0, 0, 1, 0) },        // coverage, front threshold, upwind x, upwind z
    dkB: { value: new THREE.Vector4(0, 0, 0, 0) },        // drift x, drift z, churn, flash
    dkC: { value: new THREE.Vector4(0, 1, 0, 0) },        // flash direction, world look
    dkTop: { value: new THREE.Color(0.03, 0.036, 0.045) },
    dkLow: { value: new THREE.Color(0.2, 0.23, 0.26) },
    dkFog: { value: new THREE.Color(0.5, 0.6, 0.7) },
    dkBand: { value: 0.3 },                                // sin(elevation) at the top of the fog band
  };
  const DECK_CURVE = 0.055;            // how soon the ceiling falls away to the horizon
  const DECK_FRAG = `
    {
      vec3 dkD = normalize( dkDir );
      float dkUp = dkD.y;
      if ( dkC.w > 0.0 ) diffuseColor.rgb = mix( diffuseColor.rgb, cbzLookSky( diffuseColor.rgb ), dkC.w );
      if ( dkA.x > 0.004 && dkUp > 0.0 ) {
        vec2 p = dkD.xz / ( dkUp + ${DECK_CURVE.toFixed(3)} );
        float far = length( p );
        vec2 mv = dkB.xy;
        vec4 w = texture2D( dkTex, p * 0.055 + mv * 0.45 );
        vec2 wp = ( w.ra - 0.5 );
        // the front: ragged, bulging, crossing the plane from upwind
        float s = dot( p, dkA.zw ) + ( w.r - 0.5 ) * 3.4 + ( texture2D( dkTex, p * 0.31 + mv ).g - 0.5 ) * 0.9;
        float cov = smoothstep( 0.0, 0.55, s - dkA.y );
        if ( cov > 0.002 ) {
          vec2 q = p * 0.062 + mv + wp * 0.12;
          vec2 L = normalize( vec2( 0.8, 0.6 ) - dkA.zw * 0.8 + 1e-4 ) * 0.016;
          float big = texture2D( dkTex, q ).r, big2 = texture2D( dkTex, q + L ).r;
          vec2 q2 = p * 0.145 + mv * 1.35 + wp * 0.26;
          float mid = texture2D( dkTex, q2 ).g, mid2 = texture2D( dkTex, q2 + L * 1.5 ).g;
          vec2 q3 = p * 0.40 + mv * 2.1 + wp * 0.5 + mid * 0.04;
          float fin = texture2D( dkTex, q3 ).b, fin2 = texture2D( dkTex, q3 + L * 1.4 ).b;
          float detail = 1.0 / ( 1.0 + far * 0.16 );
          float h = big * 0.60 + mid * 0.27 * ( 0.4 + 0.6 * detail ) + fin * 0.13 * detail;   // how low the cloud hangs here
          float h2 = big2 * 0.60 + mid2 * 0.27 * ( 0.4 + 0.6 * detail ) + fin2 * 0.13 * detail;
          float rel = clamp( ( h2 - h ) * 7.0, -1.0, 1.0 );                   // the lump's lit side
          float low = pow( clamp( 1.0 - dkUp, 0.0, 1.0 ), 4.0 );
          vec3 c = mix( dkTop, dkLow, low * 0.80 + 0.10 );
          c *= 0.66 + 0.75 * smoothstep( 0.66, 0.26, h );                     // thin places let light through
          c *= 1.0 + rel * 0.34;
          // scud: torn rags of cloud hanging under the base, moving faster
          vec2 q4 = p * 0.10 + mv * 2.8 + wp * 0.42;
          float rag = texture2D( dkTex, q4 ).r * 0.62 + texture2D( dkTex, q4 * 3.0 + mv ).b * 0.38;
          c = mix( c, dkTop * 0.75 + dkLow * 0.06, smoothstep( 0.56, 0.86, rag ) * 0.55 * detail );
          // the shelf: the lip of the front is the darkest, smoothest cloud there is
          float lip = 1.0 - smoothstep( 0.0, 1.7, s - dkA.y );
          c = mix( c, dkTop * ( 0.8 + 0.5 * mid ), lip * 0.7 * step( dkA.x, 0.98 ) );
          // the stroke, from inside
          if ( dkB.w > 0.002 ) {
            vec2 fp = dkC.xz / ( max( dkC.y, 0.02 ) + ${DECK_CURVE.toFixed(3)} );
            float fd = length( p - fp );
            float core = exp( -fd * fd * 0.22 ), wide = exp( -fd * 0.28 );
            c += dkB.w * vec3( 0.66, 0.76, 1.0 ) * ( core * ( 0.22 + 0.95 * h ) + wide * 0.13 * ( 0.4 + mid ) + 0.02 );
          }
          diffuseColor.rgb = mix( diffuseColor.rgb, c, cov );
        }
      }
      // the seam: sky meets the world's fog exactly, whatever was drawn above
      float dkOn = max( dkA.x, dkC.w );
      if ( dkOn > 0.0 ) {
        float bd = 1.0 - smoothstep( 0.0, dkBand, dkUp );
        diffuseColor.rgb = mix( diffuseColor.rgb, dkFog, dkUp <= 0.0 ? dkOn : bd * bd * dkOn );
      }
    }`;
  /* THE HORIZON UNDER A LOW SUN. The fog band below covers the burn with one and
     the same haze all the way round, sun or no sun. So the haze itself is lit
     toward the sun, in the land's fog (core/renderer.js installFog, where the
     same lines stand) and here, as far up as the band goes: at the horizon and
     under it both are the same colour for the same direction. */
  const SUN_AIR = `
    #ifdef TONE_MAPPING
    if ( cbzSunAir.w > 0.0 ) {
      vec3 dkW = normalize( dkDir );
      float cbzMu = max( dot( dkW, cbzSunDir.xyz ), 0.0 ); cbzMu *= cbzMu;
      float dkLowK = 1.0 - smoothstep( 0.0, dkBand, dkW.y );
      gl_FragColor.rgb = mix( gl_FragColor.rgb, cbzSunAir.rgb, cbzMu * cbzMu * cbzSunAir.w * dkLowK * dkLowK );
    }
    #endif`;
  const deckGpu = !!(CBZ.renderer && CBZ.renderer.isWebGLRenderer);
  if (deckGpu) {
    dome.material.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, deckU);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 dkDir;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tdkDir = position;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 dkDir;\n" +
        "uniform vec4 cbzSunAir;\nuniform vec4 cbzSunDir;\n" +      // (core/renderer.js setDayPrint fills them in)
        "uniform sampler2D dkTex;\nuniform vec4 dkA, dkB, dkC;\nuniform vec3 dkTop, dkLow, dkFog;\nuniform float dkBand;\n" +
        "vec3 cbzLookSky( vec3 c ) { c = clamp( c, 0.0, 1.0 ); return c * ( 0.1091 + c * ( 2.0307 + c * ( -6.4759 + c * ( 9.4101 - 4.0739 * c ) ) ) ); }")
        .replace("#include <color_fragment>", "#include <color_fragment>\n" + DECK_FRAG)
        .replace("#include <fog_fragment>", "#include <fog_fragment>\n" + SUN_AIR);
    };
    dome.material.customProgramCacheKey = function () { return "cbz-sky-deck-4"; };
    dome.material.needsUpdate = true;
  }

  /* HOW COVERED IS THAT PIECE OF SKY: 1 under the deck, 0 in clear air, for a
     direction (unit, y up). The shader's front without its noise, so what must
     die under cloud (the sun disc, its halo, the veiling glare) dies when the
     cloud it can see reaches it. */
  function frontAt(k) { return 17 - 36 * k; }         // the front's place on the deck plane, in deck heights
  function deckAt(x, y, z) {
    const k = frame.stormK;
    if (k < 0.01) return 0;
    const up = Math.max(0, y) + DECK_CURVE;
    const s = (x * frame.upX + z * frame.upZ) / up - frontAt(k);
    return s <= 0 ? 0 : s >= 0.55 ? 1 : s / 0.55;
  }
  // canvas azimuth u at the sun's own height (kept for the storm-edge preset)
  function stormSectorAt(u) {
    const a = u * Math.PI * 2, el = Math.max(0.05, Math.sin(CBZ.sunAngle == null ? 1.1 : CBZ.sunAngle)), c = Math.sqrt(Math.max(0, 1 - el * el));
    return deckAt(-Math.cos(a) * c, el, Math.sin(a) * c);
  }
  CBZ.stormSectorAt = stormSectorAt;

  // the node renderer has no dome shader: a flat ceiling in the canvas
  function paintDeck() {
    const k = frame.stormK;
    if (deckGpu || k < 0.01) return;
    const g = skyCtx.createLinearGradient(0, 0, 0, HORIZON_Y);
    g.addColorStop(0, cssA(deckU.dkTop.value, k));
    g.addColorStop(1, cssA(deckU.dkLow.value, k));
    skyCtx.fillStyle = g;
    skyCtx.fillRect(0, 0, SKY_W, Math.ceil(HORIZON_Y));
  }

  // horizon colour = fog ÷ tint (clamped) so (texel × tint) == fog exactly
  function horizonCss(fog, tint) {
    const r = Math.min(255, Math.round((fog.r / Math.max(tint.r, 0.004)) * 255));
    const gg = Math.min(255, Math.round((fog.g / Math.max(tint.g, 0.004)) * 255));
    const b = Math.min(255, Math.round((fog.b / Math.max(tint.b, 0.004)) * 255));
    return "rgb(" + r + "," + gg + "," + b + ")";
  }

  // frame state the painter reads (computed each frame, painted throttled)
  const frame = {
    glowU: 0, glowK: 0, photoK: 1, duskW: 0, spaceK: 0, hazeK: 1,
    // the storm deck: coverage 0..1, its drift in canvas px, and how much
    // daylight is left to light the thin gaps (a night deck has none).
    stormK: 0, stormU: 0, stormV: 0,
    // where the front comes from (unit, world xz) — LATCHED off the wind when
    // the storm first appears, because a front that re-anchored every frame
    // would slew across the sky whenever a gust turned.
    upX: -0.8, upZ: -0.6,
    flash: 0,
  };
  let stormEdgeLatched = false;
  const _zen = new THREE.Color(), _mid = new THREE.Color(), _top = new THREE.Color();
  const _hot = new THREE.Color(), _gmid = new THREE.Color();
  const _dkTint = new THREE.Color();

  function paintSky(fog, tint) {
    const hz = horizonCss(fog, tint);
    // THE HAZE BAND IS AN AEROSOL LAYER, SO IT THINS AS YOU LEAVE IT.
    // Sea-level band is 52 px of a 512 px / 180° canvas = 18.3°, shortened
    // at dusk so the burn reaches the waterline. `frame.hazeK` is the share
    // of the aerosol column still ABOVE the camera (exp(-h/1200): 1.00 on
    // the deck, 0.23 at 1,750 m, 0.015 at 5 km) — that is how much air a
    // near-horizontal sight line still has to cross, so it is how tall the
    // band should be. The 0.30 floor keeps ~5.5° of softness: a real
    // horizon from a jetliner is CRISP, never a hard cut, and a hard cut
    // here would read as exactly the painted band the owner banned.
    const fadeTop = HORIZON_Y - (52 - 26 * frame.duskW) * (SKY_H / 512) * (0.30 + 0.70 * frame.hazeK);
    // 1) multi-stop vertical gradient: zenith → mid → fog-horizon. The
    //    zenith keeps its own colour while only the low sky approaches the
    //    fog — the one thing a whole-dome tint could never do.
    const grd = skyCtx.createLinearGradient(0, 0, 0, SKY_H);
    grd.addColorStop(0, css(_top));
    grd.addColorStop(0.15, css(_zen));
    grd.addColorStop(0.28, css(_mid));
    grd.addColorStop(0.47, hz);
    grd.addColorStop(1, hz);
    skyCtx.fillStyle = grd; skyCtx.fillRect(0, 0, SKY_W, SKY_H);
    // 2) the photo sky owns clear daylight, fading out into golden hour —
    //    there is no sunset inside the jpg, the gradient has to take over
    if (photoLayer && frame.photoK > 0.01) {
      skyCtx.globalAlpha = frame.photoK;
      skyCtx.drawImage(photoLayer, 0, 0);
      skyCtx.globalAlpha = 1;
    }
    // 2b) ALTITUDE. Drawn AFTER the photo on purpose: assets/sky/day.jpg was
    //    shot from the ground and would otherwise paste a sea-level sky over
    //    the whole upper hemisphere at 5 km. `frame.spaceK` is the share of
    //    the air column already BELOW the camera (1 - exp(-h/8500) — 0.00 on
    //    the deck, 0.19 at 1,750 m, 0.45 at 5 km), i.e. exactly how much of
    //    the sky's own scattering source you have climbed out of, times how
    //    lit the sky is at all. It fades to zero at the top of the fog band,
    //    so the seam texel is untouched by construction.
    if (frame.spaceK > 0.008) {
      const gsp = skyCtx.createLinearGradient(0, 0, 0, fadeTop);
      gsp.addColorStop(0, cssA(SPACE, frame.spaceK));
      gsp.addColorStop(0.55, cssA(SPACE, frame.spaceK * 0.45));
      gsp.addColorStop(1, cssA(SPACE, 0));
      skyCtx.fillStyle = gsp; skyCtx.fillRect(0, 0, SKY_W, Math.ceil(fadeTop));
    }
    // 2c) THE STORM DECK, over the clear sky and over the photo — a cloud
    //     layer is the nearest thing in the sky and it occludes everything
    //     behind it, including the sun's own burn below. Drawn only down to
    //     `fadeTop`, so the fog band at step 4 melts it into the horizon for
    //     free and the seam law is untouched.
    paintDeck();
    // 3) THE BURN: a wide warm glow pinned to the sun's azimuth (canvas u),
    //    so the horizon goes hot orange/pink on the sun's side while the
    //    far side and zenith stay cool. Drawn 3× for the u=0/1 seam wrap;
    //    only above the horizon — below it the fog band owns everything.
    if (frame.glowK > 0.015) {
      // The burn is sunlight scattered by the LOW atmosphere, so its vertical
      // reach shrinks with the same aerosol column that sets the haze band:
      // from the deck it floods 79° of sky, from 1,750 m about 40°, from 5 km
      // about 28°. That is what turns a flat pink wash over the whole
      // windscreen into a burn that hugs the horizon the sun is rising out of.
      const gx = frame.glowU * SKY_W, ry = SKY_H * 0.44 * (0.35 + 0.65 * frame.hazeK);
      for (let i = -1; i <= 1; i++) {
        skyCtx.save();
        skyCtx.translate(gx + i * SKY_W, HORIZON_Y);
        skyCtx.scale(2.2, 1); // sunset glow is wide, not tall
        const g2 = skyCtx.createRadialGradient(0, 0, 0, 0, 0, ry);
        g2.addColorStop(0, cssA(_hot, 0.85 * frame.glowK));
        g2.addColorStop(0.38, cssA(_gmid, 0.45 * frame.glowK));
        g2.addColorStop(1, cssA(_gmid, 0));
        skyCtx.fillStyle = g2;
        skyCtx.fillRect(-ry, -ry, ry * 2, ry);
        skyCtx.restore();
      }
    }
    // 4) the fog band: sky melts into EXACTLY the fog colour at the horizon,
    //    and everything below the horizon IS the fog colour (no seam, ever).
    //    The band gets SHORTER at dusk so the burn reaches the waterline.
    // THE RAMP MUST REACH ALPHA 1 EXACTLY AT THE HORIZON ROW. It used to end
    // at HORIZON_Y + 4, so at the horizon itself the fade was only
    // (band)/(band+4) opaque — 87% at sea level, and 75% once the band thins
    // at altitude — while the row immediately below is the solid fog fill at
    // 100%. That step let a quarter of the sunset burn survive on one side of
    // a line and none on the other: a hard horizontal edge straight across
    // the sky, i.e. exactly the painted band this file bans. It was always
    // there; at sea level real geometry covers the row it happens on.
    const fade = skyCtx.createLinearGradient(0, fadeTop, 0, HORIZON_Y);
    fade.addColorStop(0, hz.replace("rgb", "rgba").replace(")", ",0)"));
    fade.addColorStop(1, hz.replace("rgb", "rgba").replace(")", ",1)"));
    skyCtx.fillStyle = fade; skyCtx.fillRect(0, fadeTop, SKY_W, HORIZON_Y - fadeTop);
    skyCtx.fillStyle = hz; skyCtx.fillRect(0, HORIZON_Y, SKY_W, SKY_H - HORIZON_Y);
    skyTex.needsUpdate = true;
  }

  /* ---------------- 2. NO horizon rings. EVER. ----------------------
     OWNER DECISION (stated twice, with screenshots): no painted skyline
     cutouts, no lit-window ring, no haze-band cylinder — every one of
     them reads as a fake "ring around the world" from any rooftop or
     aircraft. The horizon is the real sea plane melting into the fog
     and the dome's fog band. DO NOT ADD RING MESHES BACK. */

  /* ---------------- 3. stars -----------------------------------------
     They were switched off because they read as white dust floating in front
     of the terrain from an aircraft. That was a draw-order bug, not a reason
     to have no stars: they were TRANSPARENT points 780 m out, drawn after
     every opaque surface, so land two kilometres away failed the depth test
     against them and they painted over it; and the rig sat at sea level, so
     from altitude the "upper hemisphere" was below the camera, over the sea.
     Now they are OPAQUE-pass points drawn right after the dome and before
     anything else (renderOrder -5, no depth written), so every real surface
     overwrites them, and they hang on the CAMERA's height, never below its
     horizon. Shown on the isles' night (owner: "super dark ... stars,
     moon") and on the city's, by how far you are from its lamps. */
  const STARS = 800;
  const starGeo = new THREE.BufferGeometry();
  (function () {
    const rnd = mulberry32(777);
    const pos = new Float32Array(STARS * 3), col = new Float32Array(STARS * 3);
    for (let i = 0; i < STARS; i++) {
      const az = rnd() * Math.PI * 2;
      const up = 0.05 + 0.95 * rnd();                  // upper hemisphere only
      const hr = Math.sqrt(Math.max(0, 1 - up * up));
      const r = 780 * (0.97 + rnd() * 0.03);
      pos[i * 3] = Math.cos(az) * hr * r; pos[i * 3 + 1] = up * r; pos[i * 3 + 2] = Math.sin(az) * hr * r;
      const warm = rnd();                              // subtle blue↔warm spread
      const b = 0.72 + rnd() * 0.28;
      col[i * 3] = b * (0.85 + warm * 0.15); col[i * 3 + 1] = b * 0.92; col[i * 3 + 2] = b * (1.0 - warm * 0.18);
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  })();
  const starMat = new THREE.PointsMaterial({
    size: 1.7, sizeAttenuation: false, vertexColors: true,
    transparent: false, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
  });
  starMat.color.setScalar(0);
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -5; stars.visible = false;
  rig.add(stars);

  /* ---------------- 4. sun + moon sprites + dusk halo ----------------
     Placed from daynight's sun angle (CBZ.sunAngle) so the glowing disc
     in the sky IS the light that's hitting the streets. Additive, no
     depth write — the skyline rings silhouette against them at dusk.
     At golden hour/dusk the disc warms, swells slightly, and a big soft
     additive halo blooms around it (the burn made local). */
  function discTexture(stops) {
    const cv = document.createElement("canvas");
    cv.width = 128; cv.height = 128;
    const cx = cv.getContext("2d");
    const grd = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const s of stops) grd.addColorStop(s[0], s[1]);
    cx.fillStyle = grd; cx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  }
  function skySprite(tex, scale) {
    const m = new THREE.SpriteMaterial({
      map: tex, blending: THREE.AdditiveBlending, transparent: true,
      depthWrite: false, fog: false, opacity: 0,
    });
    const s = new THREE.Sprite(m);
    s.scale.set(scale, scale, 1);
    s.renderOrder = -4; s.visible = false;
    rig.add(s);
    return s;
  }
  const sunSpr = skySprite(discTexture([
    [0, "#ffffff"], [0.16, "#fff3c8"], [0.42, "rgba(255,205,110,0.55)"], [1, "rgba(255,170,60,0)"],
  ]), 95);
  const moonSpr = skySprite(discTexture([
    [0, "#f4f8ff"], [0.2, "#cfd9f2"], [0.45, "rgba(168,188,228,0.28)"], [1, "rgba(150,170,210,0)"],
  ]), 58);
  moonSpr.material.color.setHex(0xdfe8ff);
  // coreless, very soft falloff — pure glow, the white centre stays the disc's job
  const haloSpr = skySprite(discTexture([
    [0, "rgba(255,210,150,0.5)"], [0.4, "rgba(255,165,95,0.26)"], [1, "rgba(255,120,60,0)"],
  ]), 200);

  /* Sun glare stays on the dome. The city volume uses the same
     cloud occlusion and the sun's depth map to light the nearer air. */
  if (CBZ.CONFIG.GFX_SUN_GLARE == null) CBZ.CONFIG.GFX_SUN_GLARE = true;
  const glareSpr = skySprite(discTexture([
    [0, "rgba(255,246,225,0.55)"], [0.18, "rgba(255,228,175,0.30)"],
    [0.55, "rgba(255,190,130,0.10)"], [1, "rgba(255,160,90,0)"],
  ]), 600);
  glareSpr.renderOrder = -3.5;   // in front of the dome, behind the disc
  const _camFwd = new THREE.Vector3(), _sunDirV = new THREE.Vector3();

  /* ---------------- 5. legacy procedural clouds (disabled) ---------
     The daylight photograph already contains the coherent cloud field. The
     block-puff and radial-plane layers looked synthetic beside it, so do not
     render a second weather system over the authored sky. Keeping construction
     code dormant makes missing-photo fallback work easy to revisit without
     putting mixed cloud styles on screen now. */
  const PROCEDURAL_CLOUDS = false;
  const _p = new THREE.Vector3(); // shared by sun/moon sprite placement below
  let cloudMat = null, cloudInst = null, writeClouds = null;
  let bcMat = null, bcInst = null, writeBillboardClouds = null;
  if (PROCEDURAL_CLOUDS) {
    /* ---------------- legacy box cloud pool ---------------------------
       The old clouds were ~36 separate meshes (one draw call per puff) and
       only covered the prison + survival island — the city had an empty
       ceiling. Now every puff in every region is one instanced draw call,
       and clusters drift/wrap over all three worlds. */
    const PUFFS = [[0, 0, 0, 9], [6, -1, 1, 6], [-6, -1, -1, 7], [2, 2, 0, 5]];
    const clusters = [];
    function cloud(x, y, z, s, wrapMin, wrapMax) {
      clusters.push({ x: x, y: y, z: z, s: s, min: wrapMin, max: wrapMax });
    }
    // prison / escape (origin) — same spots as always
    cloud(-60, 70, -40, 1.4, -150, 150);
    cloud(50, 80, 30, 1.8, -150, 150);
    cloud(10, 75, 90, 1.2, -150, 150);
    cloud(-30, 85, 70, 1.6, -150, 150);
    // survival island
    if (CBZ.SURV && CBZ.SURV.arena) {
      const a = CBZ.SURV.arena;
      cloud(a.cx - 55, 74, a.cz - 45, 1.6, a.cx - 150, a.cx + 150);
      cloud(a.cx + 50, 84, a.cz + 35, 2.0, a.cx - 150, a.cx + 150);
      cloud(a.cx + 15, 78, a.cz + 85, 1.3, a.cx - 150, a.cx + 150);
      cloud(a.cx - 35, 88, a.cz + 55, 1.7, a.cx - 150, a.cx + 150);
      cloud(a.cx + 65, 72, a.cz - 65, 1.5, a.cx - 150, a.cx + 150);
    }
    // THE CITY — wide drift wrap across the whole span (center ≈ z=-700)
    const cc = (CBZ.CITY && CBZ.CITY.center) || { x: 0, z: -700 };
    cloud(cc.x - 180, 76, cc.z + 120, 1.7, cc.x - 280, cc.x + 280);
    cloud(cc.x + 40, 84, cc.z + 60, 2.1, cc.x - 280, cc.x + 280);
    cloud(cc.x + 190, 72, cc.z, 1.5, cc.x - 280, cc.x + 280);
    cloud(cc.x - 90, 88, cc.z - 60, 1.9, cc.x - 280, cc.x + 280);
    cloud(cc.x + 120, 78, cc.z - 120, 1.6, cc.x - 280, cc.x + 280);
    cloud(cc.x - 200, 82, cc.z, 1.4, cc.x - 280, cc.x + 280);
    cloud(cc.x, 92, cc.z + 160, 1.8, cc.x - 280, cc.x + 280);

    cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    cloudInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.6, 1), cloudMat, clusters.length * PUFFS.length
    );
    cloudInst.name = "procedural-box-clouds";
    cloudInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cloudInst.frustumCulled = false; // clusters span all three worlds
    scene.add(cloudInst); // world-anchored — NOT on the camera rig

    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
    writeClouds = function (dt) {
      for (let i = 0; i < clusters.length; i++) {
        const cl = clusters[i];
        cl.x += dt * 0.8;
        if (cl.x > cl.max) cl.x = cl.min;
        for (let p = 0; p < PUFFS.length; p++) {
          const pf = PUFFS[p];
          _p.set(cl.x + pf[0] * cl.s, cl.y + pf[1] * cl.s, cl.z + pf[2] * cl.s);
          _s.setScalar(pf[3] * cl.s);
          _m.compose(_p, _q, _s);
          cloudInst.setMatrixAt(i * PUFFS.length + p, _m);
        }
      }
      cloudInst.instanceMatrix.needsUpdate = true;
    };
    writeClouds(0);

    /* ---------------- 5b. billboard cloud layer (Technique 1) --------- */
    const BCLOUD_N = 26;
    const BCLOUD_RADIUS = 340;
    const BCLOUD_Y_MIN = 100, BCLOUD_Y_MAX = 150;
    const BCLOUD_DRIFT = 1.1;

    function billboardCloudTex() {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 64;
      const cx = cv.getContext("2d");
      const grd = cx.createRadialGradient(32, 32, 2, 32, 32, 30);
      grd.addColorStop(0, "rgba(255,255,255,0.85)");
      grd.addColorStop(0.5, "rgba(255,255,255,0.4)");
      grd.addColorStop(1, "rgba(255,255,255,0)");
      cx.fillStyle = grd; cx.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(cv);
    }

    let _bcSeed = 91771;
    function bcRng() { _bcSeed = (_bcSeed * 1103515245 + 12345) & 0x7fffffff; return _bcSeed / 0x7fffffff; }

    const bcTex = billboardCloudTex();
    bcMat = new THREE.MeshBasicMaterial({
      map: bcTex, color: 0xffffff, transparent: true, depthWrite: false,
      fog: true, side: THREE.DoubleSide,
    });
    const bcGeo = new THREE.PlaneGeometry(1, 1);
    bcInst = new THREE.InstancedMesh(bcGeo, bcMat, BCLOUD_N);
    bcInst.name = "procedural-billboard-clouds";
    bcInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    bcInst.frustumCulled = false;
    bcInst.renderOrder = -3;
    scene.add(bcInst);

    const bcPos = new Float32Array(BCLOUD_N * 3);
    const bcScale = new Float32Array(BCLOUD_N);
    function bcSeed(i, cx, cz, anywhere) {
      const a = bcRng() * Math.PI * 2;
      const r = (anywhere ? Math.sqrt(bcRng()) : (0.55 + bcRng() * 0.45)) * BCLOUD_RADIUS;
      const o = i * 3;
      bcPos[o] = cx + Math.cos(a) * r;
      bcPos[o + 1] = BCLOUD_Y_MIN + bcRng() * (BCLOUD_Y_MAX - BCLOUD_Y_MIN);
      bcPos[o + 2] = cz + Math.sin(a) * r;
      bcScale[i] = 55 + bcRng() * 70;
    }
    (function seedAll() {
      const cx = CBZ.camera.position.x, cz = CBZ.camera.position.z;
      for (let i = 0; i < BCLOUD_N; i++) bcSeed(i, cx, cz, true);
    })();

    const _bcM = new THREE.Matrix4(), _bcP = new THREE.Vector3(), _bcS = new THREE.Vector3();
    const _bcQ = new THREE.Quaternion();
    const BCLOUD_R2 = (BCLOUD_RADIUS + 40) * (BCLOUD_RADIUS + 40);
    writeBillboardClouds = function (dt) {
      const cx = CBZ.camera.position.x, cz = CBZ.camera.position.z;
      _bcQ.copy(CBZ.camera.quaternion);
      const driftX = BCLOUD_DRIFT, driftZ = BCLOUD_DRIFT * 0.35;
      for (let i = 0; i < BCLOUD_N; i++) {
        const o = i * 3;
        bcPos[o] += driftX * dt;
        bcPos[o + 2] += driftZ * dt;
        const dx = bcPos[o] - cx, dz = bcPos[o + 2] - cz;
        if (dx * dx + dz * dz > BCLOUD_R2) bcSeed(i, cx, cz, false);
        _bcP.set(bcPos[o], bcPos[o + 1], bcPos[o + 2]);
        _bcS.setScalar(bcScale[i]);
        _bcM.compose(_bcP, _bcQ, _bcS);
        bcInst.setMatrixAt(i, _bcM);
      }
      bcInst.instanceMatrix.needsUpdate = true;
    };
    writeBillboardClouds(0);
  }

  /* ---------------- per-frame sync ----------------------------------
     Runs at order 99 — AFTER daynight (@2), weather's fog lerp (@90),
     survival's env override (@93) and city's light override (@94) — so
     it reads the FINAL fog colour of the frame, whatever mode wrote it.
     That's the whole seam fix: horizon stop == scene.fog.color, always. */
  let forcePaint = true, lastPaintAt = -1e9;
  const lastFog = new THREE.Color(-1, -1, -1), lastTint = new THREE.Color(-1, -1, -1);
  let lastKDay = -1, lastGlowK = -1, lastGlowU = -1, lastPhotoK = -1, lastSkyCut = 0;
  let lastSpaceK = -1, lastHazeK = -1, lastStormK = -1;
  const _skyFull = new THREE.Color(1, 1, 1);
  /* WRITING THE TINT HAS TO BE IDEMPOTENT. Normally daynight (@2) resets the
     dome tint to white and survival (@93) re-asserts the disaster mood before
     this file touches it, so a fresh base arrives every frame and nothing can
     accumulate. But CBZ.skySync() runs skyFrame() by hand — frozen-loop tools
     call it between renders with no engine tick in between — and a second
     pass would then lerp and brighten a tint this file had ALREADY lerped and
     brightened. Remembering both sides of our own write closes it exactly: if
     the tint still is what we left, nobody else has had a turn, so restore
     the base we started from and redo the write. Cheap, and it means
     skyFrame() can be called any number of times for one world state. */
  const _tintBase = new THREE.Color(1, 1, 1), _tintWrote = new THREE.Color(-1, -1, -1);
  const _fogFallback = new THREE.Color(0xb6c4c8);
  function moved(a, b) {
    return Math.abs(a.r - b.r) > 0.006 || Math.abs(a.g - b.g) > 0.006 || Math.abs(a.b - b.b) > 0.006;
  }

  // The rig carries everything that is "at infinity" — the dome, the sun,
  // the moon, the halo and the veiling glare. Centring it on the CAMERA (not
  // on sea level) is what keeps the sky around you and the sun on the real
  // horizon at any altitude. See section 0a.
  let altY = 0;
  // a number somebody else owns, made safe to paint with
  function fin(v, d) { return (v == null || !Number.isFinite(v)) ? d : v; }
  function syncRig() {
    const cam = CBZ.camera.position;
    const hi = !!CBZ.CONFIG.SKY_ALTITUDE;
    /* A NON-FINITE CAMERA MUST NOT TAKE THE SKY WITH IT. `Math.max(0, NaN)`
       is NaN, and altY feeds frame.hazeK, which feeds `fadeTop`, which is a
       createLinearGradient stop — so ONE degenerate camera frame throws, and
       because the camera stays degenerate it throws EVERY FRAME for the rest
       of the match and the sky simply stops painting. Anything upstream can
       do this: a blast impulse that divided by a zero distance, an unclamped
       shake, a physics step that overflowed. The sky is the last consumer in
       that chain and it is the wrong place to find out about it, so it
       defends itself and leaves the camera bug to the camera. */
    const cx = Number.isFinite(cam.x) ? cam.x : 0;
    const cy = Number.isFinite(cam.y) ? cam.y : 0;
    const cz = Number.isFinite(cam.z) ? cam.z : 0;
    rig.position.set(cx, hi ? cy : 0, cz);
    altY = hi ? Math.max(0, cy) : 0;   // metres above mean sea level
  }

  /* THE SKY IN A PUDDLE: the painted sky and the deck over it, low down and overhead, in the numbers they are drawn with (and the
     lightning in them), for the water on the ground: systems/weather.js cbzWater. */
  const MIRROR = CBZ.skyMirror || (CBZ.skyMirror = { low: new THREE.Vector4(), top: new THREE.Vector4(), live: false });
  function looked(c, wl) { c = clamp01(c); return c + (c * (0.1091 + c * (2.0307 + c * (-6.4759 + c * (9.4101 - 4.0739 * c)))) - c) * wl; }      // (the dome's cbzLookSky)
  function lowSky(fog, mid, top, low, wl, f) { const k = frame.stormK; return fog * 0.65 + 0.35 * (looked(mid, wl) * (1 - k) + (top * 0.35 + low * 0.65) * 0.95 * k) + f; }
  function highSky(mid, zen, t, top, low, wl, f) { const k = frame.stormK; return looked((mid * 0.4 + zen * 0.6) * t, wl) * (1 - k) + (top * 0.85 + low * 0.15) * 0.95 * k + f; }
  function waterSky(t, fog, f) {
    const T = deckU.dkTop.value, L = deckU.dkLow.value, wl = deckGpu ? clamp01(fin(CBZ.worldLook, 0)) : 0;
    MIRROR.live = true;
    MIRROR.low.set(lowSky(fog.r, _mid.r * t.r, T.r, L.r, wl, f), lowSky(fog.g, _mid.g * t.g, T.g, L.g, wl, f), lowSky(fog.b, _mid.b * t.b, T.b, L.b, wl, f), MIRROR.low.w);
    MIRROR.top.set(highSky(_mid.r, _zen.r, t.r, T.r, L.r, wl, f), highSky(_mid.g, _zen.g, t.g, T.g, L.g, wl, f), highSky(_mid.b, _zen.b, t.b, T.b, L.b, wl, f), 0);
  }

  function skyFrame(dt) {
    syncRig();

    const fogNow = scene.fog ? scene.fog.color : _fogFallback;
    // the canvas is painted in authored colours; where the dome's shader runs
    // the look curve over it (the disaster island), the fog it is painted
    // against is the authored one too, and the shader's own seam puts the
    // horizon on the live fog exactly
    const fog = deckGpu && CBZ.worldLook > 0 && CBZ.fogAuthored ? CBZ.fogAuthored : fogNow;
    const tint = dome.material.color;

    if (tint.equals(_tintWrote)) tint.copy(_tintBase);
    _tintBase.copy(tint);
    // the city's night dome: core/daynight.js has already taken the tint down to
    // the night's own level (core/lights.js citySky)
    const cityNight = !!(CBZ.game && CBZ.game.mode === "city" && CBZ.lightRig && CBZ.lightRig.citySky);

    /* Same defence, one layer out: every one of these is written by somebody
       else (the day cycle, a disaster's weather drive), a `== null` test says
       nothing about NaN, and each of them reaches a gradient stop. Read them
       through `fin()` so a bad writer costs one wrong-looking frame instead
       of the sky for the rest of the run. */
    const night = fin(CBZ.nightAmount, 0);
    const dayness = fin(CBZ.dayness, 1);
    const duskness = fin(CBZ.duskness, 0);
    const a = fin(CBZ.sunAngle, 1.1);
    const up = fin(CBZ.sunHeight, Math.sin(a)); // signed sun height

    // ---- frame palette: blend the keyframe tables -------------------
    const kDay = clamp01(up * 2.2 + 0.05);   // full daytime sky by mid-morning
    const civil = clamp01(0.45 - up * 3.2);  // 0 = golden hour, 1 = sun dipped
    _top.copy(PAL.night.top).lerp(PAL.day.top, kDay).lerp(PAL.dusk.top, duskness * 0.6);
    _zen.copy(PAL.night.zen).lerp(PAL.day.zen, kDay).lerp(PAL.dusk.zen, duskness * 0.6);
    _mid.copy(PAL.night.mid).lerp(PAL.day.mid, kDay).lerp(PAL.dusk.mid, duskness * 0.85);
    // the blue hour: a bell centred ~6 degrees below the horizon
    const blueK = clamp01(1 - Math.abs(up + 0.10) / 0.09);
    if (blueK > 0) {
      _top.lerp(PAL.blue.top, blueK * 0.8);
      _zen.lerp(PAL.blue.zen, blueK * 0.85);
      _mid.lerp(PAL.blue.mid, blueK * 0.75);
    }
    // A CLOSED NIGHT (CBZ.skyCut, the prison's blackout — systems/prisonnight.js):
    // no moon, no sky glow, the dome goes black with the light it would have
    // thrown. The horizon stop is the fog colour, which the same cut has
    // already taken down, so the seam stays closed.
    const skyCut = clamp01(fin(CBZ.skyCut, 0));
    if (skyCut > 0) {
      _top.multiplyScalar(1 - skyCut);
      _zen.multiplyScalar(1 - skyCut);
      _mid.multiplyScalar(1 - skyCut);
    }
    // the deck's two lights: the mood (CBZ.survEnv.deckDark / deckTint) picks
    // pale or black cloud and leans it to a colour, the hour dims it
    {
      const e = CBZ.survEnv, st = PAL.storm;
      const on = CBZ.islandModeOn && CBZ.game && CBZ.islandModeOn(CBZ.game.mode);
      const dk = clamp01(on && e && e.deckDark != null ? e.deckDark : 0.55);
      // low cloud over a lit town is never black at night: it gives back the
      // streets, warmest and brightest low down, and what stands against it
      // (a funnel, a column) is seen by that
      // (Gang City and Frontier: the same law by place. Over open country the
      // underside of a night deck is black but for the moon behind it; over
      // the lamps it glows.)
      const pl = cityNight ? CBZ.lightRig.place : null;
      const nLum = pl ? 0.025 + 0.05 * pl.town + 0.03 * fin(CBZ.moonIllum, 0) : on ? 0.24 : 0.10;
      const nLow = pl ? 0.030 + 0.15 * pl.town + 0.03 * fin(CBZ.moonIllum, 0) : on ? 0.46 : 0.10;
      const lum = nLum + (1 - nLum) * kDay, low = nLow + (1 - nLow) * kDay;
      deckU.dkTop.value.copy(st.paleTop).lerp(st.blackTop, dk).multiplyScalar(lum);
      deckU.dkLow.value.copy(st.paleLow).lerp(st.blackLow, dk).multiplyScalar(low);
      if ((on || (pl && pl.town > 0.05)) && kDay < 1) { const w = (1 - kDay) * (pl ? pl.town : 1); deckU.dkLow.value.r *= 1 + 0.20 * w; deckU.dkLow.value.g *= 1 + 0.04 * w; deckU.dkLow.value.b *= 1 - 0.10 * w; }
      if (on && e && e.deckTint != null) {
        _dkTint.setHex(e.deckTint);
        const m = Math.max(_dkTint.r, _dkTint.g, _dkTint.b, 1e-3);
        _dkTint.multiplyScalar(1 / m);
        deckU.dkTop.value.multiply(_dkTint); deckU.dkLow.value.multiply(_dkTint);
      }
    }
    _hot.copy(PAL.glow.golden).lerp(PAL.glow.civil, civil);
    _gmid.copy(PAL.glow.goldenMid).lerp(PAL.glow.civilMid, civil);
    frame.duskW = duskness;
    frame.glowK = duskness;
    frame.photoK = clamp01((up - 0.3) * 4); // photo fades out entering golden hour
    // sun azimuth → canvas u (r128 SphereGeometry: x=-cos(2πu)·s, z=sin(2πu)·s)
    // — computed BEFORE the storm block so the deck can ask whether the sun's
    // side of the sky is actually covered.
    let gu = Math.atan2(-10, -Math.cos(a) * 80) / (Math.PI * 2);
    frame.glowU = gu - Math.floor(gu);

    /* ---- THE STORM (see section 1b) --------------------------------
       systems/weather.js owns "how much cloud is overhead" because it is the
       file that knows the difference between drizzle, a driven disaster and
       a dry scripted strobe. This file owns what that LOOKS like. */
    const W = CBZ.weather;
    frame.stormK = clamp01(W && typeof W.overcast === "number" ? W.overcast : 0);
    // LATCH THE FRONT where the wind was coming from when the storm first
    // showed: the deck advances downwind across the sky as coverage grows,
    // and it stays latched for the storm's whole life so the sky cannot slew.
    if (frame.stormK > 0.02 && !stormEdgeLatched) {
      stormEdgeLatched = true;
      const wx = W && typeof W.windX === "number" ? W.windX : 0.62;
      const wz = W && typeof W.windZ === "number" ? W.windZ : 0.42;
      const m = Math.hypot(wx, wz) || 1;
      frame.upX = -wx / m; frame.upZ = -wz / m;
    } else if (frame.stormK <= 0.01) {
      stormEdgeLatched = false;
    }
    if (frame.stormK > 0.002) {
      // the deck moves with the ONE wind systems/weather.js publishes. The
      // offsets are tile widths; the layers run at 0.45, 1, 1.35, 2.1 and 2.8
      // times it, so it is wrapped only where every one of them lands on a
      // whole tile (x20).
      const spd = W && typeof W.wind === "number" ? W.wind : 0;
      const dtc = Math.min(0.1, dt > 0 ? dt : 0);
      const v = dtc * (0.0022 + spd * 0.00042);
      frame.stormU = (frame.stormU + v * frame.upX) % 20;
      frame.stormV = (frame.stormV + v * frame.upZ) % 20;
      // A DECK OCCLUDES WHAT IS BEHIND IT. The clear-sky photograph, the
      // sunset burn, the sun disc, its halo and the veiling glare are all
      // things you cannot see through cloud, and leaving any of them running
      // under an overcast sky is the tell that the grey is a filter rather
      // than a ceiling.
      // Occlusion is asked PER AZIMUTH now: the photo spans the whole sky so
      // it fades on raw coverage, but the sunset burn lives at the sun's own
      // azimuth — beside an advancing front it keeps burning until the deck
      // actually reaches it, which is the owner's photograph exactly.
      frame.photoK *= 1 - frame.stormK;
      frame.glowK *= 1 - stormSectorAt(frame.glowU) * 0.88;
      /* AND THE DOME TINT HAS TO LET GO. modes/survival.js multiplies the
         whole dome by the disaster's fog colour (0x3a4150 for the storm) so
         the sky reads the mood — which was the only storm-sky mechanism
         there was, and which caps every texel at that slate. Now that the
         mood is PAINTED, that multiply can only crush it, so ease the tint
         back to white as the deck takes over. Legal, and deliberately here:
         this file runs at order 99, after daynight (@2, which rewrites the
         tint to white every frame) and after survival (@93) — it is the last
         writer of sky colour by design, and nothing accumulates because both
         of those re-assert the tint from scratch on the next frame. */
      // (in the city's night "white" is the night's own level, or a broken deck
      // at 2 a.m. would show a bright blue sky through its gaps)
      _skyFull.setScalar(cityNight ? clamp01(fin(CBZ.lightRig.citySky(), 1)) : 1);
      tint.lerp(_skyFull, clamp01(frame.stormK * 1.2));
    }
    /* THE STROKE LIGHTS THE CLOUD IT CAME OUT OF. The reference photograph is
       not a bright bolt on a dark sky — the whole sky is blazing, because a
       return stroke is a hundred million volts INSIDE the deck. Pushing the
       tint overbright (>1 is legal on a MeshBasicMaterial and clamps at the
       output) flares the entire painted sky on the frame the bolt fires, for
       free: no repaint, no second material, no extra draw. It rides the exact
       decay curve systems/weather.js is already using for the hemi/sun bump,
       so the sky, the lit faces and the shadowed faces all pulse together. */
    const fl = W && typeof W.flash === "number" ? W.flash : 0;
    if (fl > 0.004) {
      const fk = Math.min(1.6, fl * 0.75) * (deckGpu ? 0.35 * (1 - frame.stormK) : 0.35 + 0.65 * frame.stormK);
      // ceiling on the add: daynight.js (@2) rewrites this tint to white every
      // frame so nothing can accumulate here, but a bounded write costs one
      // Math.min and cannot blow the sky out if a future context ever skips it.
      tint.r = Math.min(2.4, tint.r + fk * 0.92);
      tint.g = Math.min(2.4, tint.g + fk * 0.97);
      tint.b = Math.min(2.4, tint.b + fk * 1.18);
    }
    // where in the deck it fired: a new flash picks a new place, or takes the
    // bearing the strike itself published (CBZ.skyFlashDir, a unit vector)
    if (fl > 0.02 && frame.flash <= 0.02) {
      const F = CBZ.skyFlashDir;
      if (F && Number.isFinite(F.x) && CBZ.now - (F.at || 0) < 400) deckU.dkC.value.set(F.x, Math.max(0.08, F.y), F.z, 0);
      else {
        const az = Math.random() * Math.PI * 2, el = 0.12 + Math.random() * 0.5, c = Math.sqrt(1 - el * el);
        deckU.dkC.value.set(Math.cos(az) * c, el, Math.sin(az) * c, 0);
      }
    }
    frame.flash = fl;
    // ---- altitude terms (section 0a) --------------------------------
    // spaceK: the share of the atmosphere already below you, scaled by how
    // lit the sky is at all — a night sky is black without any help, and
    // darkening the dusk burn would just mute the one thing worth seeing.
    // The 0.30 ceiling is a real limit, not taste: this ONE canvas carries
    // both the sky and the photo layer's cloud TOPS, and a cloud top at 5 km
    // is lit as brightly as one at sea level. The uncapped column term (0.45
    // at 5 km) would paint them grey, so the deepening stops where the sky
    // stops being the only thing it is darkening.
    frame.spaceK = Math.min(0.30, 1 - Math.exp(-altY / AIR_SCALE_H)) * kDay * (1 - duskness * 0.6);
    frame.hazeK = Math.exp(-altY / HAZE_SCALE_H);
    // (frame.glowU is computed above the storm block, where the deck needs it)

    _tintWrote.copy(tint);

    // ---- what water gives back of it (systems/weather.js cbzWater) --
    waterSky(tint, fogNow, 0.07 * Math.min(2, fl));

    // ---- the dome's shader ------------------------------------------
    if (deckGpu) {
      const wl = clamp01(fin(CBZ.worldLook, 0));
      // (made while the sky is still clear: weather can turn within three steps)
      if (deckU.dkTex.value === _noDeck && (frame.stormK > 0.002 || CBZ.game && CBZ.game.state === "playing" && !CBZ.cardUp)) deckU.dkTex.value = buildDeck(frame.stormK > 0.02) || _noDeck;
      deckU.dkA.value.set(frame.stormK, frontAt(frame.stormK), frame.upX, frame.upZ);
      deckU.dkB.value.set(frame.stormU, frame.stormV, 0, Math.min(2.2, fl));
      deckU.dkC.value.w = wl;
      deckU.dkFog.value.copy(fogNow);
      deckU.dkBand.value = Math.max(0.05, Math.sin(Math.PI * (52 - 26 * frame.duskW) / 512) * (0.30 + 0.70 * frame.hazeK));
    }

    // dome repaint — throttled (canvas refill + ~2MB upload is cheap at
    // <10Hz, wasteful at 60); fog/palette drift over seconds, not frames
    const du = Math.abs(frame.glowU - lastGlowU);
    const palMoved = Math.abs(kDay - lastKDay) > 0.02 ||
      Math.abs(skyCut - lastSkyCut) > 0.02 || (skyCut !== lastSkyCut && (skyCut === 0 || skyCut === 1)) ||
      Math.abs(frame.glowK - lastGlowK) > 0.02 ||
      (frame.glowK > 0.02 && Math.min(du, 1 - du) > 0.01) ||
      Math.abs(frame.photoK - lastPhotoK) > 0.03 ||
      Math.abs(frame.spaceK - lastSpaceK) > 0.015 ||
      Math.abs(frame.hazeK - lastHazeK) > 0.02 ||
      (!deckGpu && Math.abs(frame.stormK - lastStormK) > 0.012);
    const paintGap = (CBZ.isMobileDevice && frame.stormK > 0.02) ? 400 : 100;
    if (forcePaint || (CBZ.now - lastPaintAt > paintGap && (moved(fog, lastFog) || moved(tint, lastTint) || palMoved))) {
      paintSky(fog, tint);
      lastFog.copy(fog); lastTint.copy(tint);
      lastKDay = kDay; lastGlowK = frame.glowK; lastGlowU = frame.glowU; lastPhotoK = frame.photoK;
      lastSkyCut = skyCut;
      lastSpaceK = frame.spaceK; lastHazeK = frame.hazeK;
      lastStormK = frame.stormK;
      lastPaintAt = CBZ.now; forcePaint = false;
    }

    // THE STARS (see 3.): the isles and the city's own dark, fading in once the
    // blue hour is over, gone under a storm deck, a little fewer under a bright
    // moon, and all but gone over a lit town (its own light hides them: out on
    // the desert road the sky is full)
    {
      const gm = CBZ.game && CBZ.game.mode;
      let sk = gm === "archipelago" || cityNight ? clamp01((night - 0.6) / 0.35) * (1 - clamp01(frame.stormK * 1.5)) : 0;
      if (cityNight && sk > 0) sk *= 0.85 * (1 - 0.88 * CBZ.lightRig.place.town);
      sk *= (1 - 0.45 * fin(CBZ.moonIllum, 0.5)) * (1 - skyCut);
      stars.visible = sk > 0.01;
      if (stars.visible) {
        starMat.color.setScalar(sk);
        stars.position.set(0, fin(CBZ.camera.position.y, 0) - rig.position.y, 0);
      }
    }

    // sun + moon ride daynight's angle
    _p.set(Math.cos(a) * 80, Math.sin(a) * 95, -10).normalize();
    const sunY = _p.y;
    sunSpr.position.copy(_p).multiplyScalar(795);
    // NOTHING IN THE SKY SURVIVES THE DECK — but the deck is a SECTOR now,
    // so the question is whether the deck has reached the SUN's azimuth. A
    // sun blazing hard against the flank of an advancing shelf is the whole
    // drama of a storm edge; a sun bleeding through the deck itself is still
    // the "grey is a filter" tell, and still banned.
    const clear = 1 - stormSectorAt(frame.glowU);
    let sop = Math.min(1, dayness * 1.6 + duskness * 0.5) * (clear * clear);
    if (sunY < -0.02) sop = 0;
    CBZ.directSunVisibility = sop;
    sunSpr.visible = sop > 0.01;
    if (sunSpr.visible) {
      sunSpr.material.opacity = sop;
      if (CBZ.sunTint) sunSpr.material.color.copy(CBZ.sunTint);
      const coreS = 95 * (1 + duskness * 0.5); // the low sun looks bigger
      sunSpr.scale.set(coreS, coreS, 1);
    }
    // dusk halo: blooms with duskness, lingers a moment after the disc dips
    const hop = duskness * clamp01((sunY + 0.15) * 7) * clear;
    haloSpr.visible = hop > 0.015;
    if (haloSpr.visible) {
      haloSpr.position.copy(sunSpr.position);
      haloSpr.material.opacity = Math.min(1, hop);
      haloSpr.material.color.copy(_hot);
      const hs = 170 + 170 * duskness;
      haloSpr.scale.set(hs * 1.35, hs, 1); // wider than tall — it hugs the horizon
    }
    // veiling glare — opacity ramps hard with how directly you are looking at
    // the sun (pow 5 keeps it out of the frame until you actually turn into
    // it), scaled by how high and how warm the sun is. Tier 0 never gets it.
    {
      const tierOK = (CBZ.qualityLevel == null ? 2 : CBZ.qualityLevel) >= 1;
      let gop = 0;
      if (CBZ.CONFIG.GFX_SUN_GLARE && tierOK && sunY > -0.02) {
        _sunDirV.set(Math.cos(a) * 80, Math.sin(a) * 95, -10).normalize();
        CBZ.camera.getWorldDirection(_camFwd);
        const align = clamp01(_camFwd.dot(_sunDirV));
        gop = Math.pow(align, 5) * clamp01(sunY * 3 + 0.15) * (0.42 + duskness * 0.5);
        // Veiling glare is light scattered toward you by the air BETWEEN you
        // and the sun, so it thins with the same aerosol column as the haze
        // band (halved by 1,750 m). The 0.30 floor is not atmosphere — it is
        // the glare a lens or an eye makes on its own, which altitude cannot
        // take away. Without this the sunrise shot from the cockpit was one
        // flat cream wash with no horizon left in it.
        gop *= (0.30 + 0.70 * frame.hazeK) * clear * clear;
      }
      glareSpr.visible = gop > 0.008;
      if (glareSpr.visible) {
        glareSpr.position.copy(sunSpr.position);
        glareSpr.material.opacity = Math.min(0.95, gop);
        glareSpr.material.color.copy(CBZ.sunTint || _hot);
        const gs = 460 + 420 * duskness;
        glareSpr.scale.set(gs, gs, 1);
      }
    }
    _p.set(Math.cos(a + Math.PI) * 80, Math.sin(a + Math.PI) * 95, -10).normalize();
    moonSpr.position.copy(_p).multiplyScalar(795);
    // the PHASE (core/lights.js, 8-day lunation) sets how bright the disc is;
    // a new moon is a faint ashen disc, not a lamp
    const illum = fin(CBZ.moonIllum, 1);
    let mop = Math.min(1, Math.max(0, (night - 0.12) * 1.25)) * (0.12 + 0.88 * illum) * (1 - skyCut);
    if (_p.y < -0.02) mop = 0;
    moonSpr.visible = mop > 0.01;
    if (moonSpr.visible) moonSpr.material.opacity = mop;

    if (PROCEDURAL_CLOUDS) {
      writeClouds(dt);
      cloudMat.color.setScalar(0.35 + 0.65 * dayness).lerp(fog, 0.12 + night * 0.2 + duskness * 0.25);
      writeBillboardClouds(dt);
      const rainI = (CBZ.weather && typeof CBZ.weather.intensity === "number") ? CBZ.weather.intensity : 0;
      bcMat.color.setScalar(0.35 + 0.65 * dayness).lerp(fog, 0.12 + night * 0.2 + duskness * 0.25);
      bcMat.color.multiplyScalar(1 - rainI * 0.35);
      bcMat.opacity = 0.9 - rainI * 0.15;
    }
  }

  CBZ.onAlways(99, skyFrame);

  // Desktop Tier 4 upgrades the sky dome canvas to 2048x1024 for crisp zenith &
  // horizon photography; lower tiers / tablet stay 1024x512, phone stays 512x256.
  function syncSkyRes(level) {
    if (CBZ.isMobileDevice) return;
    const wantW = (!CBZ.lowPowerGPU && level >= 4) ? 2048 : 1024;
    if (wantW === SKY_W) return;
    SKY_W = wantW;
    SKY_H = wantW >> 1;
    HORIZON_Y = SKY_H * 0.5;
    skyCanvas.width = SKY_W;
    skyCanvas.height = SKY_H;
    const oldTex = skyTex;
    skyTex = makeSkyTex();
    dome.material.map = skyTex;
    dome.material.needsUpdate = true;
    if (oldTex) oldTex.dispose();
    if (photoImg) buildPhotoLayer(photoImg);
    forcePaint = true;
  }
  if (CBZ.onQualityChange) CBZ.onQualityChange(syncSkyRes);
  else (CBZ._pendingQualityListeners = CBZ._pendingQualityListeners || []).push(syncSkyRes);

  /* ---------------- the seam: CBZ.skySync() --------------------------
     Frozen-loop tools (tools/visual-compare.mjs presets stub out
     requestAnimationFrame and call renderer.render by hand) move the
     camera between renders with nothing left to follow it. Four presets
     had each hand-rolled `CBZ.skyDome.parent.position.set(cam.x, 0,
     cam.z)` — a private detail of this file, copied five times, and now
     WRONG at altitude. One call re-runs the whole frame sync (rig,
     palette, forced repaint, sun/moon/glare placement) against the
     camera as it stands right now. Degrade-safe by shape: a caller that
     does not have it falls back to its old inline line. */
  CBZ.skySync = function () {
    forcePaint = true;
    try { skyFrame(0); } catch (_) {}
    return altY;
  };

  // Numbers for the gate: everything a screenshot could only guess at.
  function elevDeg(x, y, z) {
    const L = Math.hypot(x, y, z);
    return L > 1e-6 ? Math.asin(Math.max(-1, Math.min(1, y / L))) * 180 / Math.PI : 0;
  }
  CBZ.skyAudit = function () {
    return {
      flag: !!CBZ.CONFIG.SKY_ALTITUDE,
      altY: +altY.toFixed(1),
      rigY: +rig.position.y.toFixed(1),
      camY: +CBZ.camera.position.y.toFixed(1),
      // must stay 0 — the eye is inside the dome at every altitude
      camOutsideDome: rig.position.distanceTo(CBZ.camera.position) >= 850 ? 1 : 0,
      spaceK: +frame.spaceK.toFixed(3),
      hazeK: +frame.hazeK.toFixed(3),
      // the storm deck, for the gate: coverage, whether the tile actually
      // built, and how far the sun/photo/burn have been shut down by it.
      stormK: +frame.stormK.toFixed(3),
      deck: deckTex ? 1 : 0,
      deckPerspective: deckGpu ? 1 : 0,
      // the front: on/off, where it is anchored, and how covered the SUN's
      // own azimuth is (0 = blazing clear beside the shelf, 1 = under it).
      stormEdge: 1,
      stormFrom: [+frame.upX.toFixed(2), +frame.upZ.toFixed(2)],
      sunCovered: +stormSectorAt(frame.glowU).toFixed(3),
      photoK: +frame.photoK.toFixed(3),
      sunOpacity: +(sunSpr.visible ? sunSpr.material.opacity : 0).toFixed(3),
      tintR: +dome.material.color.r.toFixed(3),
      // apparent elevation of the sun disc AS DRAWN, measured from the
      // camera, vs. the elevation of the light that is actually shading the
      // world. These two must AGREE at every altitude — they differed by
      // tens of degrees from an aircraft, and that difference is the whole
      // "sun rising out of the ground" bug.
      sunElevDeg: +(elevDeg(
        sunSpr.position.x + rig.position.x - CBZ.camera.position.x,
        sunSpr.position.y + rig.position.y - CBZ.camera.position.y,
        sunSpr.position.z + rig.position.z - CBZ.camera.position.z)).toFixed(2),
      lightElevDeg: +(elevDeg(Math.cos(CBZ.sunAngle == null ? 0 : CBZ.sunAngle) * 80,
        Math.sin(CBZ.sunAngle == null ? 0 : CBZ.sunAngle) * 95, -10)).toFixed(2),
    };
  };
})();
