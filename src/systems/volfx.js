/* ============================================================
   systems/volfx.js — THE VOLUMETRIC FIRE AND SMOKE (CBZ.volfx), and the
   shared 3D noise every volume in the game marches (CBZ.volNoise).

   OWNER (2026-10-20, Cell Block Z): "the RPG explosion is very 2D, and fire
   sucks." Both were stacks of camera-facing sprites (city/crashfx.js's
   spawnPuff): a soft disc that turns to face you wherever you stand, so a
   fireball was a pile of flat cards and a debris fire was a fountain of
   orange dots. You can see them rotate as you walk round them.

   This file is the nuke's technique (city/nukefx.js: one box-proxy mesh, a
   fragment shader that marches a density field through it, Beer-Lambert
   extinction, a blackbody emission term) brought down to the scale of a
   rocket and a burning pile of debris, on THE SAME noise atlas. The atlas
   used to live inside nukefx.js; it lives here now and nukefx reads it, so
   there is one 64^3 noise volume in the game, built once in idle slices.

   WHAT A REAL HE DETONATION LOOKS LIKE (the reference this is built to):
     - the fireball reaches ~90% of its radius within about a millisecond and
       its luminous phase is over in tens of milliseconds: a short, hard
       flash, not a lingering orange ball. Here: white-hot for ~40 ms,
       through orange to nothing by ~0.2 s.
     - what is left is a dark grey-black ball of detonation soot and
       pulverised material that rolls and climbs quickly, lit on the side
       facing the light and from inside by the dying fire.
     - a ring of dust off the floor and the walls races out with the shock,
       in the colour of whatever was hit.
     - sparks (burning fragments) in fast straight streaks, a few embers.
     - indoors the smoke hits the ceiling and spreads under it.
   WHAT A FIRE LOOKS LIKE: a turbulent flame body, yellow-white at the root,
   orange in the middle, red and broken at the tips, leaning with the air;
   dark sooty smoke rising off the tips; the light on everything round it
   flickering with the flame.

   HOW IT IS DRAWN. Each live effect is one axis-aligned box mesh (BackSide,
   depth-tested, no depth write) sized at spawn to the room it is in: five
   short rays (up, and the four horizontals) against CBZ.losBlockers find the
   ceiling and the walls, and the box stops just short of them. Inside it the
   shader marches the field. Because the box never pokes through a wall or a
   ceiling, the walls in front of it occlude it and the walls behind it never
   swallow it. Every box shares ONE program (the materials differ only in
   uniform values), compiled at boot by core/fxwarm.js with everything else.

   COST (iPad): one draw call per live effect, frustum culled; empty box
   space is skipped on the envelope test without a texture fetch; step count
   rides the quality slider (CBZ.qScale) and is capped on phones. No lights
   are added: the fire's flicker drives crashfx's one pooled flash light
   (an added light would recompile every r128 material). No per-frame
   allocation. If the atlas has not finished building yet the shader falls
   back to ALU value noise on the same branch of the same program.

   Sparks are one LineSegments-style ribbon mesh (one draw call): each spark
   is a camera-facing quad stretched along its own velocity, bright at the
   head and fading to nothing at the tail, so a fragment reads as a streak.

   API
     CBZ.volfx.blast(x, y, z, o)   o: { P, soot:[r,g,b], dust:[r,g,b],
                                        nrm:{x,y,z}, floorY, dustOn, life }
                                   -> true when a volume was spawned
     CBZ.volfx.fire(x, y, z, o)    o: { size, dur, soot, smoke: 0 none of its own }  -> handle | null
                                   handle: { alive, flicker, x, y, z, size,
                                     set(x, y, z, size, vx, vz)  it moves with what burns and grows with it
                                     out(secs)                   it dies down over that long }
                                   (o.tall: a jet of flame, that many times as high for its width)
     CBZ.volfx.sparks(x, y, z, n, o)  o: { speed, nrm, ember, floorY, life, r (how far out they start) }
     CBZ.volfx.reset() / audit()
     CBZ.volNoise                  { done, tex, z, step(ms), finish(), arm(), onReady(fn) }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  if (CBZ.volfx) return;
  const THREE = window.THREE;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function floorAt(x, z, y) { return CBZ.floorAt ? (CBZ.floorAt(x, z, y) || 0) : 0; }
  let _rs = 0x2f6b31;
  function rng() { _rs = (_rs * 1103515245 + 12345) & 0x7fffffff; return _rs / 0x7fffffff; }
  function mobile() { return !!CBZ.isMobileDevice; }
  function q01() { return CBZ.qScale ? CBZ.qScale(0, 1) : 1; }

  /* ============================================================
     THE NOISE ATLAS (moved here from city/nukefx.js, unchanged).
     64^3 tileable noise stored as 64 slices of 64x64 in an 8x8 atlas with a
     1-texel wrap border (528x528 RGBA8), so it works in WebGL1 and 2 alike.
       R  perlin-worley billow (low frequency: the big cauliflower lumps)
       G  worley fbm           (mid: edge erosion)
       B  perlin fbm           (fine: wisps)
     Built in idle slices once a game is playing; finish() completes it
     synchronously (the nuke does that behind its whiteout).
     ============================================================ */
  const NS = 64, TILE = NS + 2, ATL = TILE * 8;
  const noise = { data: null, tex: null, z: 0, row: 0, done: false };
  const readyFns = [];
  function ihash(x, y, z, s) {
    let h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function wrapi(i, p) { i %= p; return i < 0 ? i + p : i; }
  /* THE LATTICE IS WORKED OUT ONCE, NOT ONCE A VOXEL.
     The atlas is 262,144 voxels and every voxel reads 40 perlin corners and
     108 worley cells. A corner's gradient was two hashes, an acos and five
     sin/cos, made again for every voxel that touched it, though there are
     only 41,536 corners and 15,832 cells in all the lattices together. That
     was 16 ms a slice on a desktop and 1.07 s for the atlas: 64 slow tasks in
     the first seconds of play, and whatever was not built yet when a nuke
     went off was finished inside the detonation (measured: 150 to 754 ms of
     "nuke detonation step", by how many slices were still owed).
     Each lattice point is now made the first time it is read and kept until
     the atlas is done: the same numbers in the same arithmetic, so the same
     bytes (tools/volnoise-check.mjs builds both and compares all 1,115,136).
     A point is three numbers; NaN means not made yet. 1.4 MB while building,
     dropped with the last slice. */
  let latG = {}, latF = {};
  function lattice(store, P, s) {
    const k = s * 64 + P;
    return store[k] || (store[k] = new Float64Array(P * P * P * 3).fill(NaN));
  }
  function perlin(x, y, z, P, s, T) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const w = zf * zf * zf * (zf * (zf * 6 - 15) + 10);
    const X0 = wrapi(xi, P), X1 = wrapi(xi + 1, P), Y0 = wrapi(yi, P), Y1 = wrapi(yi + 1, P), Z0 = wrapi(zi, P), Z1 = wrapi(zi + 1, P);
    let acc = 0;
    for (let c = 0; c < 8; c++) {
      const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
      const gx = dx ? X1 : X0, gy = dy ? Y1 : Y0, gz = dz ? Z1 : Z0;
      const o = ((gz * P + gy) * P + gx) * 3;
      let g0 = T[o];
      if (g0 !== g0) {
        const th = ihash(gx, gy, gz, s) * 6.2831853, ph = Math.acos(ihash(gx, gy, gz, s + 7) * 2 - 1);
        g0 = T[o] = Math.sin(ph) * Math.cos(th); T[o + 1] = Math.sin(ph) * Math.sin(th); T[o + 2] = Math.cos(ph);
      }
      const d = g0 * (xf - dx) + T[o + 1] * (yf - dy) + T[o + 2] * (zf - dz);
      acc += d * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
    }
    return acc;
  }
  // squared distance from (x, y, z) to the feature point of lattice cell (cx, cy, cz)
  function wcell(T, P, s, cx, cy, cz, wx, wy, wz, x, y, z) {
    const o = ((wz * P + wy) * P + wx) * 3;
    let h0 = T[o];
    if (h0 !== h0) { h0 = T[o] = ihash(wx, wy, wz, s); T[o + 1] = ihash(wx, wy, wz, s + 1); T[o + 2] = ihash(wx, wy, wz, s + 2); }
    const fx = cx + h0 - x;
    const fy = cy + T[o + 1] - y;
    const fz = cz + T[o + 2] - z;
    return fx * fx + fy * fy + fz * fz;
  }
  /* The nearest feature point of the 27 cells around the voxel. The voxel's
     own cell is read first, and a neighbour is read only if a point in it
     COULD be nearer than the nearest so far: a cell one step down an axis
     has no point closer than the voxel's offset along it. The minimum is
     over the same distances either way (a cell passed over could not have
     lowered it; WSAFE keeps rounding out of that claim). */
  const WSAFE = 1 - 1e-12;
  function worley(x, y, z, P, s, T) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const lx0 = xf * xf, lx2 = (1 - xf) * (1 - xf), ly0 = yf * yf, ly2 = (1 - yf) * (1 - yf), lz0 = zf * zf, lz2 = (1 - zf) * (1 - zf);
    let best = wcell(T, P, s, xi, yi, zi, wrapi(xi, P), wrapi(yi, P), wrapi(zi, P), x, y, z);
    if (best > 9) best = 9;
    for (let dz = -1; dz <= 1; dz++) {
      const lz = dz < 0 ? lz0 : dz > 0 ? lz2 : 0;
      if (lz * WSAFE >= best) continue;
      const cz = zi + dz, wz = wrapi(cz, P);
      for (let dy = -1; dy <= 1; dy++) {
        const lzy = lz + (dy < 0 ? ly0 : dy > 0 ? ly2 : 0);
        if (lzy * WSAFE >= best) continue;
        const cy = yi + dy, wy = wrapi(cy, P);
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy && !dz) continue;
          if ((lzy + (dx < 0 ? lx0 : dx > 0 ? lx2 : 0)) * WSAFE >= best) continue;
          const cx = xi + dx;
          const d = wcell(T, P, s, cx, cy, cz, wrapi(cx, P), wy, wz, x, y, z);
          if (d < best) best = d;
        }
      }
    }
    return Math.min(1, Math.sqrt(best));
  }
  const _vox = new Uint8Array(NS * NS * 4);
  // rows y0..y1 of slice z into the slice buffer
  function buildRows(z, y0, y1) {
    const f = 1 / NS;
    const G4 = lattice(latG, 4, 11), G8 = lattice(latG, 8, 12), G16 = lattice(latG, 16, 13), G16b = lattice(latG, 16, 41), G32 = lattice(latG, 32, 42);
    const F4 = lattice(latF, 4, 21), F6 = lattice(latF, 6, 31), F12 = lattice(latF, 12, 32), F24 = lattice(latF, 24, 33);
    for (let y = y0; y < y1; y++) for (let x = 0; x < NS; x++) {
      const px = x * f, py = y * f, pz = z * f;
      const pf = perlin(px * 4, py * 4, pz * 4, 4, 11, G4) * 0.62 +
                 perlin(px * 8, py * 8, pz * 8, 8, 12, G8) * 0.28 +
                 perlin(px * 16, py * 16, pz * 16, 16, 13, G16) * 0.10;
      const w1 = 1 - worley(px * 4, py * 4, pz * 4, 4, 21, F4);
      const p01 = clamp(pf * 0.9 + 0.5, 0, 1);
      const billow = clamp((p01 - (1 - w1)) / (1 - (1 - w1) * 0.999), 0, 1) * 0.55 + w1 * 0.45;
      const wg = (1 - worley(px * 6, py * 6, pz * 6, 6, 31, F6)) * 0.62 +
                 (1 - worley(px * 12, py * 12, pz * 12, 12, 32, F12)) * 0.26 +
                 (1 - worley(px * 24, py * 24, pz * 24, 24, 33, F24)) * 0.12;
      const pb = perlin(px * 16, py * 16, pz * 16, 16, 41, G16b) * 0.66 + perlin(px * 32, py * 32, pz * 32, 32, 42, G32) * 0.34;
      const o = (y * NS + x) * 4;
      _vox[o] = Math.round(clamp(billow, 0, 1) * 255);
      _vox[o + 1] = Math.round(clamp(wg, 0, 1) * 255);
      _vox[o + 2] = Math.round(clamp(pb * 0.9 + 0.5, 0, 1) * 255);
      _vox[o + 3] = 255;
    }
  }
  // the finished slice buffer into its atlas tile, with the 1-texel wrap border
  function storeSlice(z) {
    const tx = (z % 8) * TILE, ty = Math.floor(z / 8) * TILE;
    const D = noise.data;
    for (let j = 0; j < TILE; j++) {
      const sy = wrapi(j - 1, NS);
      for (let i = 0; i < TILE; i++) {
        const sx = wrapi(i - 1, NS);
        const si = (sy * NS + sx) * 4, di = ((ty + j) * ATL + tx + i) * 4;
        D[di] = _vox[si]; D[di + 1] = _vox[si + 1]; D[di + 2] = _vox[si + 2]; D[di + 3] = 255;
      }
    }
  }
  /* A STEP IS A FEW ROWS, NOT A SLICE, so a budget is kept to within a third
     of a millisecond (a step used to be one whole slice at the least: 16 ms).
     noiseWork says how the atlas got built: `steps` and `ms` in all, and
     `forced` / `forcedMs` for what a caller made it finish at once
     (step(null): the nuke, when it goes off before the atlas is done). */
  const NOISE_ROWS = 8;
  const noiseWork = { steps: 0, ms: 0, maxStepMs: 0, forced: 0, forcedMs: 0 };
  function noiseStep(budgetMs) {
    if (noise.done) return true;
    if (!noise.data) noise.data = new Uint8Array(ATL * ATL * 4);
    const t0 = performance.now();
    while (noise.z < NS) {
      const y1 = Math.min(NS, noise.row + NOISE_ROWS);
      buildRows(noise.z, noise.row, y1);
      noise.row = y1;
      if (y1 >= NS) { storeSlice(noise.z++); noise.row = 0; }
      if (budgetMs != null && performance.now() - t0 > budgetMs) break;
    }
    const ms = performance.now() - t0;
    noiseWork.steps++; noiseWork.ms = +(noiseWork.ms + ms).toFixed(2);
    if (budgetMs == null) { noiseWork.forced++; noiseWork.forcedMs = +(noiseWork.forcedMs + ms).toFixed(1); }
    else if (ms > noiseWork.maxStepMs) noiseWork.maxStepMs = +ms.toFixed(2);
    if (noise.z >= NS) {
      noise.tex = new THREE.DataTexture(noise.data, ATL, ATL, THREE.RGBAFormat);
      noise.tex.magFilter = THREE.LinearFilter;
      noise.tex.minFilter = THREE.LinearFilter;
      noise.tex.generateMipmaps = false;
      noise.tex.wrapS = noise.tex.wrapT = THREE.ClampToEdgeWrapping;
      noise.tex.needsUpdate = true;
      noise.done = true; noise.data = null;
      if (CBZ.packImage) { CBZ.freeDataAfterUpload(noise.tex); CBZ.packImage(noise.tex); }
      latG = latF = null;                       // the lattices are spent
      for (let i = 0; i < readyFns.length; i++) { try { readyFns[i](noise.tex); } catch (e) {} }
      readyFns.length = 0;
    }
    return noise.done;
  }
  let idleArmed = false;
  function armIdleBuild() {
    if (idleArmed || noise.done) return;
    idleArmed = true;
    const ric = window.requestIdleCallback;
    const tick = function (deadline) {
      if (noise.done) return;
      const budget = deadline && deadline.timeRemaining ? Math.max(1, deadline.timeRemaining() - 1) : 4;
      noiseStep(Math.min(budget, 6));
      if (!noise.done) {
        if (ric) ric(tick, { timeout: 2000 }); else setTimeout(tick, 50);
      }
    };
    setTimeout(function () { if (ric) ric(tick, { timeout: 1200 }); else tick(null); }, 250);
  }
  CBZ.volNoise = {
    get done() { return noise.done; },
    get tex() { return noise.tex; },
    get z() { return noise.z; },
    step: noiseStep,
    work: noiseWork,
    finish: function () { return noiseStep(null); },
    arm: armIdleBuild,
    onReady: function (fn) { if (noise.done) { try { fn(noise.tex); } catch (e) {} } else readyFns.push(fn); },
  };

  const scene = CBZ.scene;
  if (!scene) return;

  /* ============================================================
     THE VOLUME SHADER — one program, two fields (uMode 0 blast, 1 fire)
     ============================================================ */
  const VS = [
    "varying vec3 vWorld;",
    "void main() {",
    "  vec4 w = modelMatrix * vec4(position, 1.0);",
    "  vWorld = w.xyz;",
    "  gl_Position = projectionMatrix * viewMatrix * w;",
    "#ifdef HEAVY",
    "  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999);",
    "#endif",
    "}",
  ].join("\n");

  const FS = [
    "uniform sampler2D uNoise; uniform float uHasNoise;",
    "uniform vec3 uC; uniform vec3 uBoxMin; uniform vec3 uBoxMax;",
    "uniform float uMode; uniform float uT; uniform float uSteps; uniform float uSeed;",
    "uniform vec4 uBall;",    // fireball radius, fireball temperature, smoke radius, smoke rise
    "uniform vec4 uSmoke;",   // sigma, fade, ceiling squash, dust presence
    "uniform vec4 uShock;",   // shell radius, shell alpha, dust ring radius, dust ring height
    "uniform vec4 uFire;",    // flame height, base radius, intensity, smoke presence
    "uniform vec4 uHeat;",    // emission gain, core glow, fire-light gain, floor y (local)
    "uniform vec3 uNrm; uniform vec2 uWind; uniform float uCeil;",
    // HEAVY: the stick axis a carpet's merged cloud is drawn along (xyz from
    // uC, 0 for one bomb), the newest fireball's seat, and the heavy look
    // (dust share of the cloud, fine octave on, time scale, stalk weight)
    "uniform vec3 uSeg; uniform vec3 uFC; uniform vec4 uHv;",
    // Per-explosion-class visual archetype:
    //   x: fireBoost  (0.65 grenade .. 1.0 rpg .. 1.65 car/aircraft .. 1.9 fuel BLEVE)
    //   y: riseStretch (buoyant vertical elongation for fuel/aircraft plumes)
    //   z: jetPush    (directional outward thrust along uNrm for C4 / wall hits)
    //   w: dustShare  (0.06 fuel .. 0.45 rpg .. 0.65 grenade/c4/heavy ground burst)
    "uniform vec4 uStyle;",
    "#define uJet uHv.x",
    // A STREAK (fuel that catches in the air at a hundred metres a second): on, how far up from its tail it has gone out, how
    // much narrower its head is than its tail. The axis is uSeg, tail to head.
    "uniform vec3 uFlow;",
    "#ifdef HEAVY",
    "uniform mat4 projectionMatrix;",
    "#endif",
    "uniform vec3 uSoot; uniform vec3 uDust;",
    "uniform vec3 uKeyDir; uniform vec3 uKeyCol; uniform vec3 uAmb; uniform vec3 uGnd;",
    "uniform vec3 uFogCol; uniform vec3 uFogP; uniform float uTM;",
    "varying vec3 vWorld;",
    CBZ.smokeAirGLSL ? "#define CBZ_SMK 1\n" + CBZ.smokeAirGLSL : "",
    "float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }",
    "float vn(vec3 p) {",
    "  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(mix(h13(i), h13(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h13(i + vec3(0.0, 1.0, 0.0)), h13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),",
    "             mix(mix(h13(i + vec3(0.0, 0.0, 1.0)), h13(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h13(i + vec3(0.0, 1.0, 1.0)), h13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);",
    "}",
    // the shared atlas (city/nukefx.js reads the same texture), or ALU value
    // noise while the atlas is still being built
    "vec4 noise4(vec3 p) {",
    "  if (uHasNoise > 0.5) {",
    "    p = fract(p);",
    "    float zf = p.z * 64.0; float z0 = floor(zf); float fz = zf - z0; float z1 = mod(z0 + 1.0, 64.0);",
    "    vec2 inner = p.xy * 64.0 + 1.5;",
    "    vec2 t0 = vec2(mod(z0, 8.0), floor(z0 / 8.0)) * 66.0;",
    "    vec2 t1 = vec2(mod(z1, 8.0), floor(z1 / 8.0)) * 66.0;",
    "    return mix(texture2D(uNoise, (t0 + inner) / 528.0), texture2D(uNoise, (t1 + inner) / 528.0), fz);",
    "  }",
    "  vec3 q = p * 6.0;",
    "  float a = vn(q) * 0.65 + vn(q * 2.03 + 3.1) * 0.35;",
    "  float b = vn(q * 1.7 + 7.3);",
    "  return vec4(a, b, a * 0.5 + b * 0.5, 1.0);",
    "}",
    "float smax(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }",
    // Physically calibrated blackbody fire ramp: deep ember crimson -> rich
    // fiery orange -> luminous amber-gold -> incandescent core only at x > 0.88.
    "vec3 heatCol(float x) {",
    "  vec3 c = mix(vec3(0.0), vec3(0.45, 0.025, 0.002), smoothstep(0.02, 0.20, x));",
    "  c = mix(c, vec3(1.10, 0.20, 0.008), smoothstep(0.20, 0.48, x));",
    "  c = mix(c, vec3(1.45, 0.56, 0.045), smoothstep(0.48, 0.76, x));",
    "  c = mix(c, vec3(1.75, 1.08, 0.24), smoothstep(0.76, 0.92, x));",
    "  c = mix(c, vec3(2.25, 1.95, 1.30), smoothstep(0.92, 1.0, x));",
    "  return c;",
    "}",
    "vec3 smokeCentre() {",
    "  float wallMask = step(0.5, dot(uNrm, uNrm)) * (1.0 - smoothstep(0.5, 0.85, abs(uNrm.y)));",
    "  float jetProg = 1.0 - exp(-uT / 0.45);",
    "  float jetOut = uStyle.z * uBall.x * 0.55 * jetProg;",
    "  float outPush = mix(uBall.x * 0.32, uBall.x * 0.45 + min(uBall.z * 0.36, uBall.x * 1.05) * jetProg + jetOut, wallMask);",
    "  return uNrm * outPush + vec3(uWind.x * uT * 0.28, uBall.w, uWind.y * uT * 0.28);",
    "}",
    // Singularity-free Cartesian Hill-vortex advection: core rises, crown rolls
    // outward, outer rim curls down. Zero division by radial distance rho ->
    // completely eliminates vertical axis seams, feather-brush stalks and rings.
    // (It is turned about the cloud's own ring, a turn that dies out away from it. It used to
    // be pushed by the square of the distance: past the first second the noise was drawn out into
    // a fan of streaks from the seat, and folded over itself above it in ripples like a washboard.)
    "vec3 smokeCoord(vec3 d, vec3 along, float rs, float rollAmt, float eddyScale, vec3 windScroll, vec3 seed) {",
    "  float R = max(rs, 0.5);",
    "  float rho = length(d.xz);",
    "  vec2 m = vec2(rho - R * 0.52, d.y - R * 0.06);",
    "  float a = 0.85 * rollAmt * exp(-dot(m, m) / (R * R * 0.20)) * smoothstep(0.0, R * 0.34, rho);",
    "  float ca = cos(a), sa = sin(a);",
    "  vec2 n = vec2(m.x * ca - m.y * sa, m.x * sa + m.y * ca) + vec2(R * 0.52, R * 0.06);",
    "  vec3 q = vec3(d.xz * (n.x / max(rho, 1e-3)), n.y).xzy;",
    "  return (q - vec3(0.0, 0.34 * R * rollAmt, 0.0) + along + windScroll) / eddyScale + seed;",
    "}",
    // Multi-lobe asymmetric explosive envelope (~1 at core, 0 at skin, <0 outside; .y = dust surge share)
    "vec2 envBlast(vec3 q) {",
    "  float hs = dot(uSeg, uSeg) > 1e-4 ? clamp(dot(q, uSeg) / dot(uSeg, uSeg), 0.0, 1.0) : 0.0;",
    "  q -= uSeg * hs;",
    "  q *= 1.0 + uFlow.x * (uFlow.z * hs * hs + 0.20 * sin(hs * 8.0 + uSeed) + 0.12 * sin(hs * 19.0 + uSeed * 2.3));",
    "  vec3 sc = smokeCentre();",
    "  float rs = uBall.z;",
    "  float stretchY = 1.0 + uStyle.y * 0.42;",
    "  float sqY = max(0.35, (1.0 - 0.5 * uSmoke.z) * stretchY);",
    "  float sqXZ = 1.0 + 0.7 * uSmoke.z;",
    "  vec3 d0 = q - sc;",
    "  d0.y /= sqY; d0.xz /= sqXZ;",
    "  float e = 1.0 - length(d0) / rs;",
    // Three seeded asymmetric billowing shoulders & turbulent base lobes -> chaotic
    // multi-lobe explosive silhouette instead of a single symmetric sphere/peanut.
    "  float ang = uSeed * 6.283185;",
    "  vec3 off1 = vec3(cos(ang) * 0.44, -0.14 + uStyle.y * 0.16, sin(ang) * 0.44) * rs;",
    "  vec3 d1 = q - (sc + off1);",
    "  d1.y /= max(0.4, (1.0 - 0.4 * uSmoke.z) * (1.0 + uStyle.y * 0.25));",
    "  float e1 = (1.0 - length(d1) / (rs * 0.76)) - 0.05;",
    "  float ang2 = ang + 2.28;",
    "  vec3 off2 = vec3(cos(ang2) * 0.40, 0.18 + uStyle.y * 0.24, sin(ang2) * 0.40) * rs;",
    "  vec3 d2 = q - (sc + off2);",
    "  d2.y /= max(0.45, 1.0 - 0.35 * uSmoke.z);",
    "  float e2 = (1.0 - length(d2) / (rs * 0.70)) - 0.06;",
    "  float ang3 = ang + 4.35;",
    "  vec3 off3 = vec3(cos(ang3) * 0.34, -0.34, sin(ang3) * 0.34) * rs;",
    "  vec3 d3 = q - (sc + off3);",
    "  d3.xz /= 1.0 + 0.25 * uSmoke.z;",
    "  float e3 = (1.0 - length(d3) / (rs * 0.64)) - 0.08;",
    "  e = smax(e, e1, 0.22);",
    "  e = smax(e, e2, 0.20);",
    "  e = smax(e, e3, 0.20);",
    // Directional outward jet lobe along uNrm (C4 wall breaches & facade hits)
    "  float wallMask = step(0.5, dot(uNrm, uNrm)) * (1.0 - smoothstep(0.5, 0.85, abs(uNrm.y)));",
    "  if (wallMask > 0.5 && uStyle.z > 0.05) {",
    "    vec3 dJet = q - (sc + uNrm * (rs * (0.45 + 0.42 * uStyle.z)));",
    "    float eJet = (1.0 - length(dJet) / (rs * (0.58 + 0.22 * uStyle.z))) - 0.05;",
    "    e = smax(e, eJet, 0.22);",
    "  }",
    // Buoyant rising stem / fuel chimney (detaches over time via uHv.w; 0 on wall hits)
    "  float stalkW = uHv.w;",
    "  if (stalkW > 0.01) {",
    "    float h = clamp(dot(q, sc) / max(dot(sc, sc), 1e-3), 0.0, 1.0);",
    "    float stemR = rs * (0.40 + 0.14 * uStyle.y) * (1.18 - 0.32 * h);",
    "    float es = (1.0 - length(q - sc * h) / stemR) * (0.68 + 0.32 * h);",
    "    e = smax(e, es - 0.28 - (1.0 - stalkW) * 1.15, 0.18);",
    "  }",
    // Restrain smoke from ballooning deep behind a struck vertical building wall
    "  if (wallMask > 0.5) {",
    "    float behind = -dot(q, uNrm);",
    "    e -= smoothstep(0.55, 2.0, behind) * 1.75;",
    "  }",
    // Turbulent ground shock-dust rolling torus (NO flat circular flour pancake!)
    "  float dw = 0.0;",
    "  if (uSmoke.w > 0.001) {",
    "    float rho = length(q.xz); float yy = q.y - uHeat.w;",
    "    float rTube = max(uShock.z * 0.28, 0.42);",
    "    vec2 m = vec2((rho - uShock.z) / rTube, (yy - uShock.w * 0.36) / max(uShock.w * 0.62, 0.24));",
    "    float ring = (1.0 - length(m)) * smoothstep(uShock.z * 0.22, uShock.z * 0.68, rho);",
    "    float ed = ring - (1.0 - uSmoke.w) * 1.35 - smoothstep(uShock.w * 1.15, uShock.w * 1.9, yy) * 0.9;",
    "    if (wallMask > 0.5) ed -= smoothstep(0.45, 1.6, -dot(q, uNrm)) * 1.6;",
    "    dw = smoothstep(-0.08, 0.28, ed - e);",
    "    e = max(e, ed);",
    "  }",
    "  return vec2(e, dw);",
    "}",
    // a ray against a sphere at the seat: near and far hits
    "vec2 sphereHit(vec3 ro, vec3 rd, vec3 c, float r) {",
    "  vec3 oc = ro - c; float b = dot(oc, rd); float cc = dot(oc, oc) - r * r;",
    "  float h = b * b - cc; if (h <= 0.0) return vec2(-1.0);",
    "  h = sqrt(h); return vec2(-b - h, -b + h);",
    "}",
    "",
    "void main() {",
    "  vec3 ro = cameraPosition;",
    "  vec3 rd = normalize(vWorld - ro);",
    "  vec3 inv = 1.0 / (sign(rd) * max(abs(rd), vec3(1e-5)) + vec3(step(abs(rd), vec3(0.0))) * 1e-5);",
    "  vec3 ta = (uBoxMin - ro) * inv, tb = (uBoxMax - ro) * inv;",
    "  vec3 tmn = min(ta, tb), tmx = max(ta, tb);",
    "  float t0 = max(max(max(tmn.x, tmn.y), tmn.z), 0.0);",
    "  float t1 = min(min(tmx.x, tmx.y), tmx.z);",
    "  if (t1 <= t0) t1 = t0;",
    "  float n = max(uSteps, 4.0);",
    "  float stepL = (t1 - t0) / n;",
    // FOUR PIXELS, FOUR STARTS: each of a two by two block starts its march a quarter of a step on, and at the end the block
    // shares what it found: four times the steps for the same work, and no weave of dots over a cloud's edge.
    "  vec2 qp = mod(floor(gl_FragCoord.xy), 2.0);",
    "  float qi = qp.x + 2.0 * abs(qp.x - qp.y);",                       // 0 3 / 2 1, spread
    "  vec2 qb = floor(gl_FragCoord.xy * 0.5);",
    "  float jit = (qi + 0.15 + 0.7 * fract(52.9829189 * fract(dot(qb, vec2(0.06711056, 0.00583715))))) * 0.25;",
    "  float t = t0 + stepL * jit;",
    "  vec3 acc = vec3(0.0); vec3 accE = vec3(0.0); float T = 1.0; float tHit = -1.0;",
    "  vec3 seed = vec3(uSeed, uSeed * 1.73, uSeed * 0.61);",
    "  float far = 0.0;",
    "#ifdef HEAVY",
    // the step is the cloud's scale, not the box's (the box also holds the
    // dust skirt, which is wide and low): fine where the cloud is, skipped
    // fast where it is not
    "  stepL = min(stepL, uBall.z * 0.11);",          // (no finer than it ever was: the block of four does the rest)
    // FAR OFF A BLOCK IS A LUMP: shared out there it stood as a square step in the outline. The wider a pixel is on the cloud
    // the less is shared, the less the starts differ, and the finest grain (finer than a pixel by then) goes
    "  far = smoothstep(0.010, 0.028, 0.5 * (t0 + t1) * length(fwidth(rd)) * 0.7 / max(uBall.z, 0.5));",
    "  jit = mix(jit, 0.5, far);",
    "  t = t0 + stepL * jit;",
    // ---------------- THE HEAVY BLAST (a bomb, a cruise missile's warhead) ---
    // Same field as the light blast, drawn as a cloud that is metres to tens of
    // metres across: three octaves of billow, a hard cauliflower skin, and two
    // shadows per sample (the whole cloud's, read off the envelope toward the
    // sun, and the lump's own, one short tap toward the sun through the real
    // density), so every lump has a lit crown and a dark crevice. Deep inside
    // the sky light is occluded; the underside sees the ground's bounce.
    "  {",
    "    vec3 sc = smokeCentre();",
    "    float ts = max(1.0, uHv.z);",
    "    float rollAmt = 1.15 * (1.0 - exp(-uT / (1.8 * ts)));",
    "    vec3 Lk = uKeyDir;",
    "    float cosT = dot(rd, Lk);",
    "    float ph = 0.58 + 1.05 * pow(max(cosT, 0.0), 7.0) + 0.25 * max(-cosT, 0.0);",
    "    float rs = uBall.z;",
    "    float eddyScale = mix(uBall.x * 1.85, rs * 1.65, 0.48) + 0.45;",
    "    vec3 windScroll = vec3(-uWind.x, -0.45, -uWind.y) * (uT * 0.18 / ts);",
    "    float ageThin = 1.0 - uSmoke.y;",
    // A FUEL CLOUD (car, aircraft, fuel: they stretch as they rise) is one body of big smooth lumps. It does not go to crumbs
    // and rags as a charge's dust does: it swells, softens and thins where it is.
    "    float oil = smoothstep(0.55, 0.68, uStyle.y);",
    "    float erode = ageThin * mix(0.54, 0.16, oil);",
    "    float lumpA = mix(1.08, 0.72, oil), lumpB = mix(0.40, 0.12, oil);",
    "    float fadeK = smoothstep(0.0, 0.16, uSmoke.y) * (0.28 + 0.72 * uSmoke.y);",
    "    float tW = 0.0; float wSum = 0.0;",
    "    for (int i = 0; i < 120; i++) {",
    "      if (float(i) >= n * 2.0 || T < 0.018) break;",
    "      vec3 q = ro + rd * t - uC;",
    "      vec2 ev = envBlast(q);",
    "      if (ev.x > -0.42) {",
    "        float hs = dot(uSeg, uSeg) > 1e-4 ? clamp(dot(q, uSeg) / dot(uSeg, uSeg), 0.0, 1.0) : 0.0;",
    "        vec3 along = uSeg * hs;",
    "        vec3 d = q - along - sc;",
    "        vec3 c = smokeCoord(d, along * mix(1.0, 0.42, uFlow.x), rs, rollAmt, eddyScale, windScroll, seed);",
    "        vec4 n1 = noise4(c);",
    "        float base = ev.x + (n1.r - 0.5) * lumpA + (n1.g - 0.5) * lumpB;",
    // A CHARGE IN A WALL THROWS THE WALL OUT: rays of dust from the hole, long where there was much and gaps between
    "        if (uJet > 0.06 && ev.x < 0.5) { float jl = length(q); vec3 jd = q / max(jl, 0.05); float jn = noise4(jd * 0.33 + seed).g; base += uJet * ((jn - 0.52) * 3.4 * smoothstep(0.15, 0.9, jl / rs) + 0.30 * dot(jd, uNrm) - 0.10); }",
    // Break up the ground dust surge aggressively into churning wisps, never a flat disc
    "        if (ev.y > 0.15) base -= ev.y * ((0.55 - n1.g) * 0.72 + 0.18);",
    "        if (base - erode > -0.14) {",
    "          vec4 n2 = noise4(c * 2.85 + vec3(0.37, 0.11 - uT * 0.05 / ts, 0.73));",
    "          float det = (n2.r - 0.5) * 0.42 + (n2.g - 0.5) * 0.24;",
    "          if (uHv.y > 0.5 && base < 0.45) { vec4 n3 = noise4(c * 7.2 + vec3(0.71, 0.29 - uT * 0.07 / ts, 0.13)); det += (n3.g - 0.5) * 0.18 + (n3.b - 0.5) * 0.10; }",
    "          float b2 = base - erode + det * (1.0 - 0.6 * far) * mix(1.0, 0.55, oil) * (1.0 - smoothstep(0.20, 0.75, base) * 0.60);",
    "          float edgeHi = mix(0.20, mix(0.52, 0.85, oil), ageThin);",
    "          edgeHi += 0.45 * far;",
    "          float dens = smoothstep(-0.03 - 0.10 * far, edgeHi, b2) * (0.55 + 0.45 * smoothstep(0.06, 0.52, b2)) * mix(fadeK, uSmoke.y * uSmoke.y, oil);",
    "          if (ev.y > 0.25) dens *= mix(1.0, 0.52 * (0.45 + 0.75 * n2.g), ev.y);",
    "          float a = 1.0 - exp(-dens * uSmoke.x * stepL);",
    "          if (a > 0.002) {",
    // the cloud's own shadow: two envelope taps toward the light
    "            float o1 = envBlast(q + Lk * rs * 0.5).x;",
    "            float o2 = envBlast(q + Lk * rs * 1.25).x;",
    "            float big = max(o1 + 0.32 - erode, 0.0) * 1.45 + max(o2 + 0.30 - erode, 0.0) * 0.95;",
    // the lump's own shadow: the density one short step toward the light
    "            vec3 q2 = q + Lk * rs * 0.15;",
    "            float e2 = envBlast(q2).x;",
    "            float h2 = dot(uSeg, uSeg) > 1e-4 ? clamp(dot(q2, uSeg) / dot(uSeg, uSeg), 0.0, 1.0) : 0.0;",
    "            vec3 d2 = q2 - uSeg * h2 - sc;",
    "            vec4 nl = noise4(smokeCoord(d2, uSeg * h2 * mix(1.0, 0.42, uFlow.x), rs, rollAmt, eddyScale, windScroll, seed));",
    "            float bl = e2 - erode + (nl.r - 0.5) * lumpA + (nl.g - 0.5) * lumpB;",
    "            float loc = max(bl, 0.0) * 2.35;",
    "            float Ts = exp(-(big + loc) * 1.65);",
    "            float ms = 0.34 * exp(-(big + loc) * 0.40);",
    "            float up = clamp(0.5 + 0.5 * (q.y - sc.y) / rs, 0.0, 1.0);",
    "            float occ = exp(-max(ev.x, 0.0) * 1.5);",
    // Spatial separation: pitch-black hydrocarbon soot for fuel blasts, darker
    // detonation soot in the turbulent core, lighter masonry/earth dust on the
    // outer billow and ground surge.
    "            float coreDark = smoothstep(0.08, 0.58, base + (n2.r - 0.5) * 0.35) * (1.0 - ev.y) * (1.0 - ageThin * 0.50);",
    "            float dustBase = uStyle.w;",
    "            float dustFrac = clamp(mix(dustBase + 0.18 * (1.0 - clamp(uStyle.x - 1.0, 0.0, 1.0)), dustBase * 0.32, coreDark) + ev.y * 0.85 + ageThin * 0.18 * dustBase, 0.0, 1.0);",
    "            vec3 alb = mix(uSoot, uDust, dustFrac);",
    "            vec3 amb = mix(uGnd * 1.08, uAmb * 1.05, up) * (0.44 + 0.56 * occ);",
    "            vec3 fcNow = dot(uSeg, uSeg) > 1e-4 ? uFC : mix(uFC, sc, vec3(0.88, 0.55, 0.88));",
    "            if (uFlow.x > 0.5) fcNow = uFC - uSeg * (1.0 - max(hs, uFlow.y));",
    "            vec3 fq = q - fcNow;",
    "            float fDist2 = dot(fq, fq) / (uBall.x * uBall.x + 0.35);",
    "            float fl = uHeat.z / (1.0 + fDist2 * 0.75);",
    "            float powder = 1.0 - exp(-dens * 4.0);",
    "            vec3 lit = alb * (uKeyCol * (Ts * ph * 2.15 + ms) * (0.58 + 0.42 * powder) + amb) + (alb * 0.7 + vec3(mix(0.06, 0.022, oil))) * vec3(1.0, 0.36, 0.05) * fl;",
    // Turbulent boiling fireball: incandescent amber-gold crevices & glowing
    // orange hearts folded inside thick rolling hydrocarbon/detonation soot!
    "            vec3 fRel = fq; fRel.y /= 1.0 + uStyle.y * 0.48;",
    "            float rf = length(fRel) + (n1.r - 0.5) * uBall.x * 0.92 + (n2.g - 0.5) * uBall.x * 0.46;",
    "            float fireCell = 0.56 + 0.58 * n2.g + 0.28 * n1.r;",
    "            float hot = uBall.y * (1.0 - smoothstep(uBall.x * 0.18, uBall.x * 1.18, rf)) * fireCell * (0.75 + 0.22 * uStyle.x);",
    // Glowing interior fissures & crevices inside the rising turbulent cloud
    "            float crevice = smoothstep(0.25, 0.80, base + (n1.g - 0.5) * 0.68 + (n2.g - 0.5) * 0.44) * (1.0 - ev.y);",
    "            float fReach = exp(-length(fRel) / (uBall.x * (1.30 + 0.45 * uStyle.x) + 1.0));",
    "            hot = max(hot, uHeat.y * crevice * fReach * (0.72 + 0.34 * uStyle.x));",
    // Billowing soot folds wrap around cooling lobes from the outside in, while
    // allowing textured orange-gold fire to sculpt the surface at peak flash!
    "            float outerRim = smoothstep(0.38, 1.05, rf / max(uBall.x, 0.4));",
    "            float coolK = 1.0 - uBall.y;",
    "            float sootIn = smoothstep(0.34, 0.70, n2.r * 0.56 + n1.b * 0.26 + outerRim * (0.26 + 0.18 * coolK) + (0.60 - 0.14 * clamp(uStyle.x - 1.0, 0.0, 1.0)) * coolK);",
    "            hot = clamp(hot * (1.0 - 0.87 * sootIn), 0.0, 1.0);",
    "            vec3 em = heatCol(hot) * uHeat.x * hot * (0.52 + hot * 1.04) * mix(1.0, 0.5, oil);",
    "            float wgt = T * a;",
    "            acc += wgt * lit; accE += wgt * em;",
    "            tW += wgt * t; wSum += wgt;",
    "            T *= 1.0 - a;",
    "          }",
    "        }",
    "        t += stepL;",
    "      } else {",
    "        t += stepL * (1.0 + clamp((-ev.x - 0.42) * 4.2, 0.0, 6.5));",
    "      }",
    "      if (t > t1) break;",
    "    }",
    "    if (wSum > 1e-4) tHit = tW / wSum;",
    // the pressure wave: a crisp subtle refractive condensation shell for the first frames
    "    if (uShock.y > 0.002) {",
    "      vec2 hsh = sphereHit(ro, rd, uC + uFC, uShock.x);",
    "      float th = hsh.x > 0.0 ? hsh.x : hsh.y;",
    "      if (th > t0 && th < t1) {",
    "        vec3 nrm = (ro + rd * th - uC - uFC) / uShock.x;",
    "        float limb = 1.0 - abs(dot(rd, nrm));",
    "        float sa = uShock.y * pow(limb, 3.6);",
    "        acc += T * (uAmb * 1.25 + uKeyCol * 0.35 + uDust * 0.35) * sa;",
    "        T *= 1.0 - sa;",
    "      }",
    "    }",
    "  }",
    "#else",
    "  if (uMode < 0.5) {",
    // ---------------- THE STANDARD VOLUMETRIC BLAST ----------------
    // Adaptive fine stepping inside the cloud + full 2-octave cauliflower
    // sculpting + local lump self-shadowing + turbulent soot-veined fireball!
    "    vec3 sc = smokeCentre();",
    "    vec3 fc = mix(uNrm * uBall.x * 0.24, sc, vec3(0.88, 0.52, 0.88));",
    "    float rs = uBall.z;",
    "    stepL = min(stepL, rs * 0.13);",
    "    t = t0 + stepL * jit;",
    "    float rollAmt = 1.12 * (1.0 - exp(-uT / 1.65));",
    "    float eddyScale = mix(uBall.x * 1.75, rs * 1.60, 0.48) + 0.38;",
    "    vec3 windScroll = vec3(-uWind.x, -0.45, -uWind.y) * (uT * 0.18);",
    "    float ageThin = 1.0 - uSmoke.y;",
    "    float erode = ageThin * 0.52;",
    "    float fadeK = smoothstep(0.0, 0.15, uSmoke.y) * (0.28 + 0.72 * uSmoke.y);",
    "    vec3 Lk = uKeyDir;",
    "    float cosT = dot(rd, Lk);",
    "    float ph = 0.60 + 0.95 * pow(max(cosT, 0.0), 6.0) + 0.22 * max(-cosT, 0.0);",
    "    for (int i = 0; i < 90; i++) {",
    "      if (float(i) >= n * 2.0 || T < 0.02) break;",
    "      vec3 q = ro + rd * t - uC;",
    "      vec2 ev = envBlast(q);",
    "      if (ev.x > -0.38) {",
    "        vec3 d = q - sc;",
    "        vec3 c = smokeCoord(d, vec3(0.0), rs, rollAmt, eddyScale, windScroll, seed);",
    "        vec4 n1 = noise4(c);",
    "        float base = ev.x + (n1.r - 0.5) * 1.05 + (n1.g - 0.5) * 0.38;",
    "        if (uJet > 0.06 && ev.x < 0.5) { float jl = length(q); vec3 jd = q / max(jl, 0.05); base += uJet * ((noise4(jd * 0.33 + seed).g - 0.52) * 3.4 * smoothstep(0.15, 0.9, jl / rs) + 0.30 * dot(jd, uNrm) - 0.10); }",
    "        if (ev.y > 0.15) base -= ev.y * ((0.55 - n1.g) * 0.72 + 0.18);",
    "        if (base - erode > -0.10) {",
    "          vec4 n2 = noise4(c * 2.85 + vec3(0.37, 0.11 - uT * 0.05, 0.73));",
    "          float det = (n2.r - 0.5) * 0.40 + (n2.g - 0.5) * 0.22;",
    "          float b2 = base - erode + det * (1.0 - smoothstep(0.20, 0.72, base) * 0.58);",
    "          float dens = smoothstep(-0.03, mix(0.24, 0.54, ageThin), b2) * (0.52 + 0.48 * smoothstep(0.06, 0.50, b2)) * fadeK;",
    "          if (ev.y > 0.25) dens *= mix(1.0, 0.50 * (0.45 + 0.75 * n2.g), ev.y);",
    "          float a = 1.0 - exp(-dens * uSmoke.x * stepL);",
    "          if (a > 0.002) {",
    // Two-tap envelope shadow + short local lump self-shadow -> sculptural sunlit crowns & dark crevices
    "            float o1 = envBlast(q + Lk * rs * 0.50).x;",
    "            float o2 = envBlast(q + Lk * rs * 1.15).x;",
    "            float big = max(o1 + 0.30 - erode, 0.0) * 1.45 + max(o2 + 0.28 - erode, 0.0) * 0.90;",
    "            vec3 q2 = q + Lk * rs * 0.16;",
    "            float e2 = envBlast(q2).x;",
    "            vec4 nl = noise4(smokeCoord(q2 - sc, vec3(0.0), rs, rollAmt, eddyScale, windScroll, seed));",
    "            float loc = max(e2 - erode + (nl.r - 0.5) * 1.05 + (nl.g - 0.5) * 0.38, 0.0) * 2.2;",
    "            float Ts = exp(-(big + loc) * 1.60);",
    "            float ms = 0.32 * exp(-(big + loc) * 0.42);",
    "            float up = clamp(0.5 + 0.5 * (q.y - sc.y) / rs, 0.0, 1.0);",
    "            float occ = exp(-max(ev.x, 0.0) * 1.45);",
    "            float powder = 1.0 - exp(-dens * 3.8);",
    // Respect pitch-black soot for fuel/car/aircraft blasts (no artificial 0.14 grey floor!)
    "            float coreDark = smoothstep(0.10, 0.58, base + (n2.r - 0.5) * 0.35) * (1.0 - ev.y) * (1.0 - ageThin * 0.50);",
    "            float dustBase = uStyle.w;",
    "            float dustFrac = clamp(mix(dustBase + 0.16 * (1.0 - clamp(uStyle.x - 1.0, 0.0, 1.0)), dustBase * 0.32, coreDark) + ev.y * 0.85 + ageThin * 0.16 * dustBase, 0.0, 1.0);",
    "            vec3 alb = mix(uSoot, uDust, dustFrac);",
    "            vec3 amb = mix(uGnd * 1.06, uAmb * 1.04, up) * (0.44 + 0.56 * occ);",
    "            vec3 fq = q - fc;",
    "            float fl = uHeat.z / (1.0 + dot(fq, fq) / (uBall.x * uBall.x + 0.3));",
    "            vec3 lit = alb * (uKeyCol * (Ts * ph * 2.05 + ms) * (0.60 + 0.40 * powder) + amb) + (alb * 0.65 + vec3(0.06)) * vec3(1.0, 0.36, 0.05) * fl;",
    // Turbulent boiling fireball with vivid amber-orange crevices & dark soot folds
    "            vec3 fRel = fq; fRel.y /= 1.0 + uStyle.y * 0.45;",
    "            float rf = length(fRel) + (n1.r - 0.5) * uBall.x * 0.92 + (n2.g - 0.5) * uBall.x * 0.44;",
    "            float fireCell = 0.54 + 0.56 * n2.g + 0.26 * n1.r;",
    "            float hot = uBall.y * (1.0 - smoothstep(uBall.x * 0.18, uBall.x * 1.18, rf)) * fireCell * (0.76 + 0.22 * uStyle.x);",
    "            float crevice = smoothstep(0.25, 0.80, base + (n1.g - 0.5) * 0.64 + (n2.g - 0.5) * 0.40) * (1.0 - ev.y);",
    "            float fReach = exp(-length(fRel) / (uBall.x * (1.28 + 0.45 * uStyle.x) + 0.9));",
    "            hot = max(hot, uHeat.y * crevice * fReach * (0.72 + 0.34 * uStyle.x));",
    "            float outerRim = smoothstep(0.38, 1.05, rf / max(uBall.x, 0.35));",
    "            float coolK = 1.0 - uBall.y;",
    "            float sootIn = smoothstep(0.34, 0.70, n2.r * 0.56 + n1.b * 0.26 + outerRim * (0.26 + 0.18 * coolK) + (0.60 - 0.14 * clamp(uStyle.x - 1.0, 0.0, 1.0)) * coolK);",
    "            hot = clamp(hot * (1.0 - 0.86 * sootIn), 0.0, 1.0);",
    "            vec3 em = heatCol(hot) * uHeat.x * hot * (0.52 + hot * 1.05);",
    "            acc += T * a * lit; accE += T * a * em;",
    "            T *= 1.0 - a;",
    "            if (tHit < 0.0 && T < 0.6) tHit = t;",
    "          }",
    "        }",
    "        t += stepL;",
    "      } else {",
    "        t += stepL * (1.0 + clamp((-ev.x - 0.38) * 3.8, 0.0, 5.5));",
    "      }",
    "      if (t > t1) break;",
    "    }",
    // subtle refractive condensation shock shell
    "    if (uShock.y > 0.002) {",
    "      vec2 hs = sphereHit(ro, rd, uC, uShock.x);",
    "      float th = hs.x > 0.0 ? hs.x : hs.y;",
    "      if (th > t0 && th < t1) {",
    "        vec3 nrm = (ro + rd * th - uC) / uShock.x;",
    "        float limb = 1.0 - abs(dot(rd, nrm));",
    "        float sa = uShock.y * pow(limb, 3.6);",
    "        acc += T * (uAmb * 1.25 + uKeyCol * 0.35 + uDust * 0.35) * sa;",
    "        T *= 1.0 - sa;",
    "      }",
    "    }",
    "  } else {",
    // ---------------- THE FIRE (turbulent curling orange-amber flames + dark oily soot) ----------------
    "    float H = uFire.x, Rb = uFire.y;",
    "    stepL = min(stepL, max(Rb * 0.28, 0.08));",
    "    t = t0 + stepL * jit;",
    "    for (int i = 0; i < 48; i++) {",
    "      if (float(i) >= n * 1.5 || T < 0.025) break;",
    "      vec3 q = ro + rd * t - uC;",
    "      float u = q.y / H;",
    "      vec3 ql = q; ql.xz -= uWind * H * 0.32 * u * u;",
    "      float rho = length(ql.xz);",
    // wide turbulent base narrowing into dancing split tongues (never a flat clipped white cone)
    "      float r = Rb * (1.0 - 0.80 * smoothstep(0.0, 1.05, u)) * (0.76 + 0.24 * smoothstep(-0.04, 0.14, u));",
    "      float ef = min(min(1.0 - rho / max(r, 0.04), (1.06 - u) * 2.2), (u + 0.05) * 10.0);",
    "      if (ef > -0.65) {",
    "        vec3 c = vec3(ql.x / (Rb * 2.2), ql.y / (H * 1.05) - uT * 1.55, ql.z / (Rb * 2.2)) + seed;",
    "        vec4 n1 = noise4(c);",
    "        vec4 n2 = noise4(c * 2.4 + vec3(0.41, -uT * 0.9, 0.19));",
    "        float df = ef + (n1.r - 0.5) * 1.35 + (n2.g - 0.5) * 0.72 * (0.35 + u);",
    "        if (df > 0.02) {",
    "          float dens = smoothstep(0.02, 0.42, df) * uFire.z;",
    // Calibrated flame temperature: golden-yellow ONLY deep at fuel root, vivid
    // saturated orange through the body, deep crimson-red at licking tips!
    "          float core = 1.0 - clamp(rho / max(r, 0.04), 0.0, 1.0);",
    "          float temp = clamp(0.76 - u * 0.68 + core * 0.18 + (n2.g - 0.5) * 0.34, 0.06, 0.88) * (0.68 + 0.32 * uFire.z);",
    "          float a = 1.0 - exp(-dens * 5.2 * stepL);",
    "          vec3 em = heatCol(temp) * uHeat.x * (0.32 + temp * 0.85);",
    "          accE += T * a * em;",
    "          T *= 1.0 - a * 0.58;",
    "          if (tHit < 0.0 && a > 0.18) tHit = t;",
    "        }",
    "      }",
    // dark billowing soot rising immediately off the flame tips, warmly under-lit by the fire
    "      if (uFire.w > 0.001) {",
    "        float ys = q.y - H * 0.45;",
    "        if (ys > -0.35) {",
    "          float spread = smoothstep(uCeil - 1.2, uCeil, q.y) * (1.2 + H * 0.6);",
    "          vec2 off = uWind * max(ys, 0.0) * 0.38;",
    "          float rs = Rb * 0.65 + max(ys, 0.0) * (uCeil > 90.0 ? 0.24 : 0.40) + spread;",
    "          float es = 1.0 - length(q.xz - off) / rs;",
    "          if (es > -0.5) {",
    "            vec3 cs = vec3((q.x - off.x) / (rs * 1.85 + 0.5), (q.y - uT * 1.1) / 2.2, (q.z - off.y) / (rs * 1.85 + 0.5)) + seed * 1.31;",
    "            vec4 n2 = noise4(cs);",
    "            float b2 = es + (n2.r - 0.5) * 1.08 + (n2.g - 0.5) * 0.36;",
    "            if (b2 > 0.0) {",
    "              float ds = smoothstep(0.0, 0.48, b2) * smoothstep(-0.35, H * 0.45, ys) * uFire.w * (uCeil > 90.0 ? 0.82 * (1.0 - smoothstep(H * 1.5, H * 4.2 + 1.4, q.y)) : 1.0);",
    "              float a = 1.0 - exp(-ds * uSmoke.x * stepL);",
    "              float under = exp(-max(ys, 0.0) / max(H * 0.9, 0.35));",
    "              vec3 lit = uSoot * (uAmb + uKeyCol * 0.65 * clamp(0.35 + n2.b, 0.0, 1.0)) + vec3(1.0, 0.34, 0.04) * uFire.z * uHeat.z * under * 0.26;",
    "              acc += T * a * lit;",
    "              T *= 1.0 - a;",
    "              if (tHit < 0.0 && T < 0.6) tHit = t;",
    "            }",
    "          }",
    "        }",
    "      }",
    "      t += stepL;",
    "      if (t > t1) break;",
    "    }",
    "  }",
    "#endif",
    "  {",
    "    vec2 qs = (1.0 - far) * (0.5 - qp) * vec2(sign(dFdx(qp.x)), sign(dFdy(qp.y)));",                                             // (a pixel and its neighbour in the block: the middle of the two)
    "    vec4 qa = vec4(acc, T); qa += dFdx(qa) * qs.x; qa += dFdy(qa) * qs.y; acc = max(qa.rgb, 0.0); T = clamp(qa.a, 0.0, 1.0);",
    "    vec3 qe = accE; qe += dFdx(qe) * qs.x; qe += dFdy(qe) * qs.y; accE = max(qe, 0.0);",
    "  }",
    "  float alpha = 1.0 - T;",
    "  float eLum = dot(accE, accE);",
    "  if (alpha < 0.004 && eLum < 1e-5) discard;",
    "  float aEff = clamp(max(alpha, smoothstep(1e-5, 0.16, eLum) * 0.92), 1e-3, 1.0);",
    "  if (uFogP.x > 0.5) {",
    "    float dist = tHit > 0.0 ? tHit : t0;",
    "    float f = uFogP.x < 1.5 ? smoothstep(uFogP.y, uFogP.z, dist) : 1.0 - exp(-uFogP.y * uFogP.y * dist * dist);",
    "    acc = mix(acc, uFogCol * alpha, f); accE *= 1.0 - f;",
    "  }",
    "#if defined(HEAVY) && defined(HAS_FRAG_DEPTH)",
    "  {",
    "    float tD = tHit > 0.0 ? tHit : t0;",
    "    vec4 clip = projectionMatrix * viewMatrix * vec4(ro + rd * tD, 1.0);",
    "    gl_FragDepthEXT = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 0.999999);",
    "  }",
    "#endif",
    "  vec3 linCol = (acc + accE) / aEff;",
    "  if (uTM < 0.5) linCol = 1.0 - exp(-linCol);",
    "  gl_FragColor = vec4(linCol, 1.0);",
    "  #include <tonemapping_fragment>",
    "  #include <colorspace_fragment>",
    "  gl_FragColor = vec4(gl_FragColor.rgb * aEff, alpha);",
    "#ifdef CBZ_SMK",
    "  cbzSmokeOver(gl_FragColor, mat3(viewMatrix) * rd * (tHit > 0.0 ? tHit : clamp(dot(uC - ro, rd), t0, t1)));",
    "#endif",
    "}",
  ].join("\n");

  // global uniforms: ONE object per name, referenced by every material
  const G = {
    uNoise: { value: noise.tex }, uHasNoise: { value: noise.done ? 1 : 0 },
    uKeyDir: { value: new THREE.Vector3(0.35, 0.85, 0.25).normalize() },
    uKeyCol: { value: new THREE.Color(1, 1, 1) },
    uAmb: { value: new THREE.Color(0.45, 0.48, 0.52) },
    uGnd: { value: new THREE.Color(0.25, 0.23, 0.21) },
    uFogCol: { value: new THREE.Color(0.7, 0.75, 0.8) },
    uFogP: { value: new THREE.Vector3(0, 0, 0) },
    uTM: { value: 1 },
  };
  CBZ.volNoise.onReady(function (tex) { G.uNoise.value = tex; G.uHasNoise.value = 1; });

  const R0_ = CBZ.renderer;
  const FRAG_DEPTH = !!(R0_ && R0_.capabilities && (R0_.capabilities.isWebGL2 ||
    (R0_.extensions && R0_.extensions.has && R0_.extensions.has("EXT_frag_depth"))));
  function makeMat(heavy) {
    const U = {
      uNoise: G.uNoise, uHasNoise: G.uHasNoise,
      uKeyDir: G.uKeyDir, uKeyCol: G.uKeyCol, uAmb: G.uAmb, uGnd: G.uGnd, uFogCol: G.uFogCol, uFogP: G.uFogP, uTM: G.uTM,
      uC: { value: new THREE.Vector3() }, uBoxMin: { value: new THREE.Vector3() }, uBoxMax: { value: new THREE.Vector3() },
      uMode: { value: 0 }, uT: { value: 0 }, uSteps: { value: 16 }, uSeed: { value: 0 },
      uBall: { value: new THREE.Vector4(1, 0, 1, 0) }, uSmoke: { value: new THREE.Vector4(1, 1, 0, 0) },
      uShock: { value: new THREE.Vector4(1, 0, 1, 0.5) }, uFire: { value: new THREE.Vector4(1, 0.4, 0, 0) },
      uHeat: { value: new THREE.Vector4(4, 0, 0, -1) },
      uNrm: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector2() }, uCeil: { value: 99 },
      uSoot: { value: new THREE.Vector3(0.08, 0.075, 0.07) }, uDust: { value: new THREE.Vector3(0.4, 0.38, 0.35) },
      uSeg: { value: new THREE.Vector3() }, uFC: { value: new THREE.Vector3() }, uHv: { value: new THREE.Vector4(0, 1, 1, 0) },
      uStyle: { value: new THREE.Vector4(1.0, 0.15, 0.0, 0.45) }, uFlow: { value: new THREE.Vector3() },
    };
    const defs = {};
    if (heavy) { defs.HEAVY = 1; if (FRAG_DEPTH) defs.HAS_FRAG_DEPTH = 1; }
    const mat = new THREE.ShaderMaterial({
      uniforms: U, vertexShader: VS, fragmentShader: FS, defines: defs,
      transparent: true, depthWrite: false, depthTest: true,
      side: THREE.BackSide, fog: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    if (heavy) mat.extensions = { fragDepth: FRAG_DEPTH };
    return mat;
  }

  /* HEAVY slots: bombs and missile warheads (kg >= HEAVY_KG of TNT). Their
     own program (the HEAVY define above), outdoors-sized boxes that are refit
     every frame as the cloud climbs, and a carpet's stick merges into a few
     long clouds instead of one volume per bomb. A phone keeps fewer. */
  const BLAST_CAP = 8, FIRE_CAP = 10, HEAVY_CAP = 10, HEAVY_KG = 4;
  const slots = [];
  let unitBox = null, built = false, failed = false;
  function buildPools() {
    if (built || failed) return built;
    try {
      unitBox = new THREE.BoxGeometry(1, 1, 1);
      unitBox._shared = true;
      for (let i = 0; i < BLAST_CAP + FIRE_CAP + HEAVY_CAP; i++) {
        const kind = i < BLAST_CAP ? "blast" : i < BLAST_CAP + FIRE_CAP ? "fire" : "heavy";
        const m = new THREE.Mesh(unitBox, makeMat(kind === "heavy"));
        m.name = kind === "heavy" ? "volfxHeavy" : "volfx";
        if (kind === "heavy") m.frustumCulled = false;
        m.renderOrder = 9;
        m.visible = false;
        m.castShadow = false; m.receiveShadow = false;
        m.userData.noHit = true; m.userData.transient = true;
        m.raycast = function () {};
        scene.add(m);
        slots.push({ mesh: m, U: m.material.uniforms, kind: kind, live: false, t: 0, born: 0 });
      }
      built = true;
    } catch (e) { failed = true; }
    return built;
  }
  // built at load, hidden: core/fxwarm.js compiles the program at play start
  try { buildPools(); } catch (e) {}

  // ---- heavy/nuke raymarched box frustum visibility (zero-alloc) -----------
  const _vfFrustum = new THREE.Frustum(), _vfMat = new THREE.Matrix4(), _vfSph = new THREE.Sphere();
  let _vfReady = false;
  function prepFrustum() {
    const cam = CBZ.camera;
    if (!cam || !cam.projectionMatrix || !cam.matrixWorldInverse) { _vfReady = false; return; }
    _vfMat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _vfFrustum.setFromProjectionMatrix(_vfMat);
    _vfReady = true;
  }
  function isBoxVisible(bmin, bmax) {
    if (!_vfReady) return true;
    const cx = (bmin.x + bmax.x) * 0.5, cy = (bmin.y + bmax.y) * 0.5, cz = (bmin.z + bmax.z) * 0.5;
    const hx = (bmax.x - bmin.x) * 0.5, hy = (bmax.y - bmin.y) * 0.5, hz = (bmax.z - bmin.z) * 0.5;
    const r = Math.hypot(hx, hy, hz) * 1.2 + 6;
    const cp = CBZ.camera && CBZ.camera.position;
    if (cp) {
      const dx = cp.x - cx, dy = cp.y - cy, dz = cp.z - cz;
      if (dx * dx + dy * dy + dz * dz <= r * r) return true;
    }
    _vfSph.center.set(cx, cy, cz);
    _vfSph.radius = r;
    return _vfFrustum.intersectsSphere(_vfSph);
  }
  function openBox(x, y, z, hx, up, gy) {
    _box.ceil = false;
    _box.x0 = x - hx; _box.x1 = x + hx;
    _box.z0 = z - hx; _box.z1 = z + hx;
    _box.y0 = gy + 0.01;
    _box.y1 = Math.max(_box.y0 + 0.6, gy + up + (y - gy));
    return _box;
  }
  function isOpenAir(o) {
    return !!((o && (o._impact || o.outdoor)) || (CBZ.camera && CBZ.camera.position && CBZ.camera.position.y > 75));
  }

  /* ---- the room the effect is in --------------------------------------------- */
  const _rc = new THREE.Raycaster(), _ro = new THREE.Vector3(), _rd = new THREE.Vector3();
  function probe(x, y, z, dx, dy, dz, far) {
    if (!CBZ.losRaycast || !CBZ.losBlockers || !CBZ.losBlockers.length) return far;
    _ro.set(x, y, z); _rd.set(dx, dy, dz);
    _rc.set(_ro, _rd); _rc.near = 0; _rc.far = far;
    let hits;
    try { hits = CBZ.losRaycast(_rc, CBZ.losBlockers); } catch (e) { return far; }
    let best = far;
    if (hits) for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (h.distance > 0.02 && h.distance < best) best = h.distance;
    }
    return best;
  }
  const _box = { x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0, ceil: false };
  // half extents wanted (hx, up); floor gy; returns the box clipped to the room
  function fitRoom(x, y, z, hx, up, gy) {
    const py = Math.max(gy + 0.4, Math.min(y, gy + 1.6));
    const px = probe(x, py, z, 1, 0, 0, hx), nx = probe(x, py, z, -1, 0, 0, hx);
    const pz = probe(x, py, z, 0, 0, 1, hx), nz = probe(x, py, z, 0, 0, -1, hx);
    const cu = probe(x, Math.max(py, y), z, 0, 1, 0, up + 0.5);
    const top = Math.max(py, y) + cu;
    _box.ceil = cu < up + 0.5 - 1e-3;
    _box.x0 = x - Math.max(0.15, nx - 0.04); _box.x1 = x + Math.max(0.15, px - 0.04);
    _box.z0 = z - Math.max(0.15, nz - 0.04); _box.z1 = z + Math.max(0.15, pz - 0.04);
    _box.y0 = gy + 0.01;
    _box.y1 = Math.max(_box.y0 + 0.6, Math.min(gy + up + (y - gy), _box.ceil ? top - 0.04 : 1e9));
    return _box;
  }
  function place(s, B) {
    const U = s.U, m = s.mesh;
    U.uBoxMin.value.set(B.x0, B.y0, B.z0); U.uBoxMax.value.set(B.x1, B.y1, B.z1);
    m.position.set((B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, (B.z0 + B.z1) / 2);
    m.scale.set(B.x1 - B.x0, B.y1 - B.y0, B.z1 - B.z0);
    m.updateMatrix(); m.updateMatrixWorld(true);
    if (!m.parent) scene.add(m);
  }
  function heavyCap() { return mobile() ? 5 : Math.max(6, Math.round(6 + 4 * q01())); }
  function take(kind) {
    let best = null, n = 0;
    const cap = kind === "heavy" ? heavyCap() : 1e9;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i]; if (s.kind !== kind) continue;
      if (n++ >= cap) break;
      if (!s.live) return s;
      if (!best || s.born < best.born) best = s;
    }
    // full: recycle the oldest, but never a blast still in its first seconds
    if (best && (kind === "fire" || best.t > (kind === "heavy" ? (best.compact ? 2.5 : 6) : 2.5))) return best;
    return null;
  }

  /* ---- light and air: read off the scene's own lights, once a second -------- */
  let lightCd = 0;
  const _ld = new THREE.Vector3();
  function readLights(dt) {
    lightCd -= dt;
    if (lightCd > 0) return;
    lightCd = 0.12;
    G.uTM.value = CBZ.toneMappingOn ? 1 : 0;
    let key = null, kI = 0, hemi = null, amb = null;
    const ch = scene.children;
    for (let i = 0; i < ch.length; i++) {
      const o = ch[i];
      if (o.isDirectionalLight && o.visible && o.intensity > kI) { key = o; kI = o.intensity; }
      else if (o.isHemisphereLight && o.visible && !hemi) hemi = o;
      else if (o.isAmbientLight && o.visible && !amb) amb = o;
    }
    if (key) {
      _ld.copy(key.position);
      if (key.target) _ld.sub(key.target.position);
      if (_ld.lengthSq() > 1e-6) G.uKeyDir.value.copy(_ld.normalize());
      G.uKeyCol.value.copy(key.color).multiplyScalar(Math.min(1.5, key.intensity) * 0.6 * (CBZ.worldLook > 0 ? 0.62 : 1));
    } else G.uKeyCol.value.setRGB(0.5, 0.5, 0.5);
    const A = G.uAmb.value, Gd = G.uGnd.value;
    A.setRGB(0, 0, 0); Gd.setRGB(0, 0, 0);
    if (hemi) {
      // (a lightning flash spikes the hemisphere for a frame: a cloud sampled
      // on that frame stayed lit by it, blazing white under a black sky)
      const hi = Math.min(0.95, hemi.intensity) * 0.7 * (CBZ.worldLook > 0 ? 0.62 : 1);
      A.copy(hemi.color).multiplyScalar(hi);
      Gd.copy(hemi.groundColor).multiplyScalar(hi);
    }
    if (amb) {
      A.r += amb.color.r * amb.intensity * 0.7; A.g += amb.color.g * amb.intensity * 0.7; A.b += amb.color.b * amb.intensity * 0.7;
      Gd.r += amb.color.r * amb.intensity * 0.7; Gd.g += amb.color.g * amb.intensity * 0.7; Gd.b += amb.color.b * amb.intensity * 0.7;
    }
    if (!hemi && !amb) { A.setRGB(0.35, 0.37, 0.4); Gd.setRGB(0.2, 0.19, 0.18); }
    const f = scene.fog;
    if (f && f.isFogExp2) { G.uFogP.value.set(2, f.density, 0); G.uFogCol.value.copy(f.color); }
    else if (f && f.isFog) { G.uFogP.value.set(1, f.near, f.far); G.uFogCol.value.copy(f.color); }
    else G.uFogP.value.set(0, 0, 0);
  }
  function stepsFor(kind) {
    const q = q01();
    if (kind === "blast") return Math.round(Math.min(mobile() ? 22 : 36, 18 + 18 * q));
    return Math.round(Math.min(mobile() ? 18 : 30, 14 + 16 * q));
  }
  function windNow() {
    let wx = 1, wz = 0, sp = 0;
    if (CBZ.weatherWind) {
      try { const w = CBZ.weatherWind(); if (w) { if (Number.isFinite(w.x)) wx = w.x; if (Number.isFinite(w.z)) wz = w.z; sp = +w.speed || 0; } } catch (e) {}
    }
    const l = Math.hypot(wx, wz) || 1, s = Math.max(0.2, Math.min(3, sp * 0.3));
    return { x: wx / l * s, z: wz / l * s };
  }

  /* (AN EXPLOSIVE IS NOT FUEL. A high explosive's fire is over in a tenth of a second and what
     is left is black; a shell on a wall glowed orange for a second and a half, like petrol. Cars,
     aircraft and fuel keep their long fire.) */
  // Explosion archetype style presets -> [fireBoost, riseStretch, jetPush, dustShare, fireHold, fireTau, glowTau, riseMul, smokeMul]
  const STYLES = {
    blast:    { fireBoost: 1.05, riseStretch: 0.18, jetPush: 0.25, dustShare: 0.44, fireHold: 0.05, fireTau: 0.11, glowTau: 0.28, riseMul: 1.02, smokeMul: 1.05 },
    rpg:      { fireBoost: 1.25, riseStretch: 0.25, jetPush: 0.70, dustShare: 0.62, fireHold: 0.025, fireTau: 0.045, glowTau: 0.12, riseMul: 1.05, smokeMul: 1.05, rays: 0.8 },
    tank:     { fireBoost: 1.50, riseStretch: 0.20, jetPush: 0.95, dustShare: 0.80, fireHold: 0.034, fireTau: 0.022, glowTau: 0.07, riseMul: 1.05, smokeMul: 0.95, rays: 1 },
    grenade:  { fireBoost: 0.85, riseStretch: 0.02, jetPush: 0.15, dustShare: 0.58, fireHold: 0.012, fireTau: 0.03, glowTau: 0.06, riseMul: 0.72, smokeMul: 0.92 },
    c4:       { rays: 1, fireBoost: 1.0, riseStretch: 0.08, jetPush: 1.35, dustShare: 0.72, fireHold: 0.018, fireTau: 0.035, glowTau: 0.07, riseMul: 0.90, smokeMul: 1.18 },
    car:      { fireBoost: 1.60, riseStretch: 0.68, jetPush: 0.10, dustShare: 0.06, fireHold: 0.24, fireTau: 0.50, glowTau: 1.45, riseMul: 1.65, smokeMul: 1.32 },
    aircraft: { fireBoost: 1.65, riseStretch: 0.70, jetPush: 0.15, dustShare: 0.10, fireHold: 0.26, fireTau: 0.54, glowTau: 0.95, riseMul: 1.65, smokeMul: 1.38 },
    fuel:     { fireBoost: 1.75, riseStretch: 0.84, jetPush: 0.10, dustShare: 0.04, fireHold: 0.42, fireTau: 0.95, glowTau: 1.05, riseMul: 1.85, smokeMul: 1.46 },
    heavy:    { fireBoost: 1.38, riseStretch: 0.34, jetPush: 0.25, dustShare: 0.40, fireHold: 0.07, fireTau: 0.16, glowTau: 0.45, riseMul: 1.28, smokeMul: 1.30 },
    volcano:  { fireBoost: 1.18, riseStretch: 0.26, jetPush: 0.10, dustShare: 0.56, fireHold: 0.14, fireTau: 0.30, glowTau: 0.85, riseMul: 1.05, smokeMul: 1.18 },
    impact:   { fireBoost: 0.75, riseStretch: 0.05, jetPush: 0.15, dustShare: 0.76, fireHold: 0.06, fireTau: 0.12, glowTau: 0.28, riseMul: 0.75, smokeMul: 0.88 },
    // fuel alight in the slipstream: bright, soon out, and it goes along, it does not go up
    airfuel:  { fireBoost: 1.30, riseStretch: 0.70, jetPush: 0.0, dustShare: 0.04, fireHold: 0.24, fireTau: 0.62, glowTau: 0.60, riseMul: -2.9, smokeMul: 0.80 },
    airburst: { fireBoost: 1.22, riseStretch: 0.08, jetPush: 0.10, dustShare: 0.10, fireHold: 0.10, fireTau: 0.20, glowTau: 0.46, riseMul: 0.55, smokeMul: 0.92 },
  };
  function styleOf(o) {
    return (o && o.style && STYLES[o.style]) || STYLES.blast;
  }

  /* ============================================================
     THE BLAST
     ============================================================ */
  function blast(x, y, z, o) {
    o = o || {};
    if (!buildPools()) return false;
    if (o.kg >= HEAVY_KG || o.heavy) return heavyBlast(x, y, z, o);
    const s = take("blast");
    if (!s) return false;
    const st = styleOf(o);
    const P = clamp(o.P || 1, 0.3, 2.6);
    const sizeMul = o.fireSize || 1;
    const R0 = (0.78 + 0.78 * P) * sizeMul;             // fireball radius: grenade ~1.2m, RPG ~2.3m, car ~2.6m
    const life = (o.life || ((4.4 + 1.6 * P) * (0.75 + 0.25 * st.riseMul))) * (mobile() ? 0.82 : 1);
    const gy = o.floorY != null ? o.floorY : floorAt(x, z, y + 0.5);
    let nx = 0, ny = 0, nz = 0;
    if (o.nrm) { const l = Math.hypot(o.nrm.x || 0, o.nrm.y || 0, o.nrm.z || 0); if (l > 1e-4) { nx = o.nrm.x / l; ny = o.nrm.y / l; nz = o.nrm.z / l; } }
    const wallHit = Math.abs(ny) < 0.65 && Math.hypot(nx, nz) > 0.5;
    // Stand well clear of protruding facade pilasters/molding on wall hits so
    // the BackSide bounding box is never depth-culled behind decorative wall trim!
    const standOff = wallHit ? 0.82 : 0.28;
    const cx = x + nx * standOff, cy = Math.max(gy + 0.25, y + ny * 0.25), cz = z + nz * standOff;
    const rsMax = R0 * (0.95 + 0.52 * Math.sqrt(life));
    const riseMax = (R0 * 1.35 + 0.45 * life) * st.riseMul;
    const W = windNow();
    const hx = Math.max(rsMax * 1.55, R0 * 2.8 * 1.55) + 1.6 + Math.hypot(W.x, W.z) * life * 0.28 + (wallHit ? R0 * (1.8 + st.jetPush) : 0);
    const openAir = isOpenAir(o);
    const B = openAir
      ? openBox(cx, cy, cz, hx, riseMax + rsMax * (1.35 + st.riseStretch * 0.4), gy)
      : fitRoom(cx, cy, cz, hx, riseMax + rsMax * (1.35 + st.riseStretch * 0.4), gy);
    if (wallHit) {
      if (nx > 0.5) { B.x0 = Math.max(B.x0, x + 0.46); B.x1 = Math.max(B.x1, B.x0 + Math.max(4.5, hx)); }
      else if (nx < -0.5) { B.x1 = Math.min(B.x1, x - 0.46); B.x0 = Math.min(B.x0, B.x1 - Math.max(4.5, hx)); }
      if (nz > 0.5) { B.z0 = Math.max(B.z0, z + 0.46); B.z1 = Math.max(B.z1, B.z0 + Math.max(4.5, hx)); }
      else if (nz < -0.5) { B.z1 = Math.min(B.z1, z - 0.46); B.z0 = Math.min(B.z0, B.z1 - Math.max(4.5, hx)); }
    }
    s.live = true; s.t = 0; s.born = performance.now(); s.life = life; s.P = P; s.R0 = R0;
    s.st = st; s.brief = false;
    s.seatY = cy - gy; s.ceilL = B.ceil ? (B.y1 - cy) : 1e9; s.indoor = B.ceil; s.wallHit = wallHit;
    s.rsMax = rsMax;
    const U = s.U;
    U.uMode.value = 0;
    U.uC.value.set(cx, cy, cz);
    U.uNrm.value.set(nx, ny, nz);
    U.uWind.value.set(W.x, W.z);
    U.uSeed.value = rng() * 7.31;
    U.uSteps.value = stepsFor("blast");
    U.uHeat.value.set(5.4, 0, 0, gy - cy);
    U.uCeil.value = B.ceil ? B.y1 - cy : 99;
    const so = o.soot || [0.075, 0.07, 0.066];
    U.uSoot.value.set(so[0], so[1], so[2]);
    const du = o.dust || [0.42, 0.4, 0.37];
    U.uDust.value.set(du[0], du[1], du[2]);
    s.dustOn = o.dustOn !== false && !wallHit && (cy - gy) < 3 && st.dustShare >= 0.14;
    const dustShare = o.dustShare != null ? o.dustShare : (wallHit ? Math.max(st.dustShare, 0.56) : st.dustShare);
    U.uStyle.value.set(st.fireBoost, st.riseStretch, wallHit ? st.jetPush : 0, dustShare);
    place(s, B);
    blastUniforms(s, 1 / 60);            // the detonation frame already shows the flash
    s.mesh.visible = true;
    // a charge's smoke is a body of the air as well: people stand in it and before it. This volume is its flash alone
    if (leave(x, y, z, cx, cy, cz, R0, gy, o, { x: nx, y: ny, z: nz }, wallHit, B, hx) && /^(grenade|c4|blast|rpg|impact)$/.test(o.style || "blast")) { s.brief = true; s.life = 0.22; }
    return true;
  }
  /* WHAT HANGS IN THE AIR AFTERWARDS is not this file's: the dust that rolls out and stays for minutes, that one walks
     into and stands in, is a body of the air (systems/smokebodies.js). Shut in by a ceiling and four walls it fills the room. */
  function shutIn(B, hx) { return B.ceil && B.y1 - B.y0 < 9 && (B.x1 - B.x0) * (B.z1 - B.z0) < 420 && B.x1 - B.x0 < hx * 1.96 && B.z1 - B.z0 < hx * 1.96; }
  function leave(x, y, z, cx, cy, cz, R0, gy, o, n, wall, B, hx) {
    const SB = CBZ.smokeBodies; if (!SB || o.silent) return null;
    const room = !wall && B && shutIn(B, hx) ? { x0: B.x0, x1: B.x1, y0: B.y0, y1: B.y1, z0: B.z0, z1: B.z1 } : null;
    if (!room && !wall && cy - gy > R0 * 3.5) return null;                // (up on a front: it comes down as grit, not as a bank in the street)
    try { return SB.blast({ high: cy - gy, x: cx, y: cy, z: cz, R0: R0, gy: gy, dust: o.dust, soot: o.soot, style: o.style, nrm: wall ? n : null, room: room }); } catch (e) { return null; }
  }
  function blastUniforms(s, t) {
    const U = s.U, R0 = s.R0, life = s.life, st = s.st || STYLES.blast;
    U.uT.value = t;
    const rf = R0 * (0.42 + 0.66 * (1 - Math.exp(-t / 0.045)));
    const temp = t < st.fireHold ? 1 : Math.exp(-(t - st.fireHold) / st.fireTau);
    let rs = Math.max(rf * 1.04, R0 * (0.90 + 0.52 * Math.sqrt(Math.max(0, t - 0.04))));
    let rise = (R0 * 1.15 * (1 - Math.exp(-t / 0.72)) + 0.42 * t) * st.riseMul;
    // a ceiling stops the climb and the ball spreads flat under it
    let squash = 0;
    if (s.ceilL < 1e8) {
      const want = rise + rs * 0.6;
      if (want > s.ceilL) {
        squash = clamp((want - s.ceilL) / Math.max(0.5, rs), 0, 1);
        rise = Math.max(0, Math.min(rise, s.ceilL - rs * 0.35));
      }
    }
    const fadeStart = life * 0.30;
    const fade = s.brief ? clamp(1 - (t - 0.04) / 0.14, 0, 1) : t > fadeStart ? clamp(1 - (t - fadeStart) / Math.max(0.2, life - fadeStart), 0, 1) : 1;
    // bold sculptural optical density that thins naturally as the plume expands
    const sig = 3.1 * st.smokeMul * Math.pow(R0 / rs, 1.38) * (s.indoor ? 1.25 : 1);
    U.uBall.value.set(rf, temp, rs, rise);
    U.uSmoke.value.set(sig, fade * fade * (3 - 2 * fade), squash, s.dustOn ? clamp(1 - t / 2.8, 0, 1) * 0.78 : 0);
    U.uHv.value.x = (s.wallHit ? 1 : 0.35) * (st.rays || 0) * Math.exp(-t / 0.7);
    U.uHv.value.w = s.wallHit ? 0 : (0.28 + 0.42 * st.riseStretch) * Math.exp(-t / (1.2 + st.riseStretch * 2.4));
    U.uShock.value.set(R0 * 0.6 + 68 * t, t < 0.12 ? 0.18 * (1 - t / 0.12) : 0,
      R0 * (0.55 + 2.0 * (1 - Math.exp(-t / 0.32))), 0.28 + 0.78 * (1 - Math.exp(-t / 0.52)));
    U.uHeat.value.x = 2.85 * (0.82 + 0.18 * st.fireBoost);
    U.uHeat.value.y = (0.58 + 0.26 * st.fireBoost) * Math.exp(-t / st.glowTau);
    U.uHeat.value.z = (3.4 * Math.exp(-t / (st.fireTau * 1.45)) + 0.42 * Math.exp(-t / (st.glowTau * 1.35))) * st.fireBoost;
  }

  /* ============================================================
     THE HEAVY BLAST — bombs, aircraft crashes, fuel BLEVEs, tank rounds.
     ============================================================ */
  const _hb = { x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0, ceil: false };
  function heavyBlast(x, y, z, o) {
    const st = styleOf(o);
    const kg = Math.max(0.8, +o.kg || 1.35);
    const compact = !!o.compact || kg < HEAVY_KG;
    const sc = compact ? Math.min(1.45, Math.cbrt(kg / 0.9)) : Math.cbrt(kg / 0.9);
    const ts = Math.sqrt(sc);
    const R0 = (compact ? 1.78 : 2.05) * sc * (o.fireSize || 1);
    const gy = o.floorY != null ? o.floorY : floorAt(x, z, y + 0.5);
    const cy = Math.max(gy + 0.25, y);
    // Only merge true carpet-bomb sticks (kg >= 25); individual tank shells,
    // fuel BLEVE lobes and tactical rockets stay independent billowing plumes.
    if (o.merge !== false && !compact && kg >= 25 && o.style !== "fuel" && o.style !== "aircraft") {
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (s.kind !== "heavy" || !s.live || s.indoor || s.compact) continue;
        if (s.t > 5 * s.ts || Math.abs(cy - (s.cy + s.seg.y)) > s.R0 * 1.5) continue;
        const ex = s.cx + s.seg.x, ez = s.cz + s.seg.z;
        const near = Math.hypot(x - ex, z - ez);
        if (near > (s.R0 + R0) * 1.15 || near < 0.5) continue;
        const sl = Math.hypot(s.seg.x, s.seg.z);
        const nx = x - s.cx, nz = z - s.cz, nl = Math.hypot(nx, nz);
        if (sl > 1 && (s.seg.x * nx + s.seg.z * nz) / (sl * nl) < 0.85) continue;
        if (nl > 260) continue;
        s.seg.x = nx; s.seg.y = cy - s.cy; s.seg.z = nz;
        s.U.uSeg.value.set(s.seg.x, s.seg.y, s.seg.z);
        s.tF = 0; s.fcx = nx; s.fcy = cy - s.cy; s.fcz = nz;
        s.R0 = Math.max(s.R0, R0);
        s.life = Math.min(54, Math.max(s.life, s.t + s.life0 * 0.75));
        s.merged++;
        return true;
      }
    }
    const s = take("heavy");
    if (!s) return false;
    const baseLife = compact ? (5.4 * ts + 1.4) : Math.min(44, 9.5 * ts + 4.5);
    const life = (o.life > 0 ? +o.life : baseLife) * (mobile() ? 0.82 : 1);
    let nx = 0, ny = 0, nz = 0;
    if (o.nrm) { const l = Math.hypot(o.nrm.x || 0, o.nrm.y || 0, o.nrm.z || 0); if (l > 1e-4) { nx = o.nrm.x / l; ny = o.nrm.y / l; nz = o.nrm.z / l; } }
    const wallHit = Math.abs(ny) < 0.65 && Math.hypot(nx, nz) > 0.5;
    const px = x + nx * R0 * (wallHit ? 0.22 : 0.15), py = cy + ny * R0 * 0.15, pz = z + nz * R0 * (wallHit ? 0.22 : 0.15);
    const openAir = isOpenAir(o);
    const cu = openAir ? R0 * 3 : probe(px, py + 0.2, pz, 0, 1, 0, R0 * 3);
    const indoor = !openAir && cu < R0 * 3 - 1e-3;
    s.live = true; s.t = 0; s.tF = 0; s.born = performance.now();
    s.life = s.life0 = life; s.R0 = R0; s.sc = sc; s.ts = ts; s.kg = kg;
    s.compact = compact; s.wallHit = wallHit; s.st = st;
    s.cx = px; s.cy = py; s.cz = pz; s.gy = gy; s.indoor = indoor; s.merged = 0;
    s.seg = s.seg || { x: 0, y: 0, z: 0 }; s.seg.x = s.seg.y = s.seg.z = 0;
    s.fcx = nx * R0 * 0.12; s.fcy = ny * R0 * 0.1; s.fcz = nz * R0 * 0.12;
    s.seatY = py - gy; s.ceilL = indoor ? cu : 1e9;
    s.vel = o.vel ? { x: o.vel.x, y: o.vel.y, z: o.vel.z } : null; s.velDrag = o.velDrag || 1.5; s.velLead = o.velLead != null ? o.velLead : 0.16; s.velTaper = o.velTaper != null ? o.velTaper : 0.75; s.velFall = o.velFall != null ? o.velFall : 1.1; s.U.uFlow.value.set(s.vel ? 1 : 0, 0, 0);
    s.dustOn = o.dustOn !== false && !s.vel && !wallHit && (py - gy) < R0 * 0.6 && st.dustShare >= 0.12;
    s.windX = 0; s.windZ = 0;
    const U = s.U;
    U.uMode.value = 0;
    U.uC.value.set(px, py, pz);
    U.uNrm.value.set(nx, ny, nz);
    const W = windNow();
    U.uWind.value.set(W.x * ts, W.z * ts);
    U.uSeed.value = rng() * 7.31;
    U.uSteps.value = heavySteps();
    U.uCeil.value = indoor ? cu : 99;
    U.uSeg.value.set(0, 0, 0);
    const so = o.soot || [0.075, 0.07, 0.066];
    U.uSoot.value.set(so[0], so[1], so[2]);
    const du = o.dust || [0.42, 0.4, 0.37];
    U.uDust.value.set(du[0], du[1], du[2]);
    const dustShare = o.dustShare != null ? o.dustShare : (wallHit ? Math.max(st.dustShare, 0.52) : st.dustShare);
    U.uHv.value.set(dustShare, q01() > 0.45 && !mobile() ? 1 : 0, ts, 0);
    U.uStyle.value.set(st.fireBoost, st.riseStretch, wallHit ? st.jetPush : 0, dustShare);
    heavyUniforms(s, 1 / 60);
    s.mesh.visible = true;
    { const hx = 12; leave(x, y, z, px, py, pz, R0, gy, o, { x: nx, y: ny, z: nz }, wallHit, indoor ? fitRoom(px, py, pz, hx, 9, gy) : null, hx); }
    return true;
  }
  function heavySteps() {
    const q = q01();
    return Math.round(Math.min(mobile() ? 24 : 52, 22 + 30 * q));
  }
  function heavyUniforms(s, t) {
    const U = s.U, R0 = s.R0, ts = s.ts, life = s.life, st = s.st || STYLES.heavy;
    // it runs on with what it came out of, and the air stops it
    if (s.vel) { const k = s.velDrag, q = (1 - Math.exp(-k * (t + s.velLead))) / k; s.seg.x = s.vel.x * q; s.seg.z = s.vel.z * q; s.seg.y = Math.max(s.vel.y * q - s.velFall * t * t, s.gy + 1 - s.cy); U.uSeg.value.set(s.seg.x, s.seg.y, s.seg.z); s.fcx = s.seg.x; s.fcy = s.seg.y; s.fcz = s.seg.z; U.uFlow.value.set(1, clamp((t - 0.25) / (1.5 * ts), 0, 0.9), s.velTaper * Math.exp(-t / (2.2 * ts))); }
    U.uT.value = t;
    const tf = s.tF;                                       // the newest fireball's age
    const rf = R0 * (s.vel ? 0.26 + 0.82 * (1 - Math.exp(-tf / (0.22 * ts))) : 0.42 + 0.66 * (1 - Math.exp(-tf / (0.045 * ts))));
    const hold = st.fireHold * ts;
    const tau = st.fireTau * ts;
    const temp = tf < hold ? 1 : Math.exp(-(tf - hold) / tau);
    const growK = s.compact ? 0.54 : 0.66;
    let rs = Math.max(rf * 1.04, R0 * ((s.vel ? 0.34 + 0.54 * (1 - Math.exp(-t / (0.3 * ts))) : 0.88) + growK * Math.sqrt(Math.max(0, t / ts - 0.04))));
    let rise = (s.compact
      ? R0 * (0.72 * (1 - Math.exp(-t / (0.65 * ts))) + 2.0 * (1 - Math.exp(-t / (3.8 * ts))))
      : R0 * (1.05 * (1 - Math.exp(-t / (0.58 * ts))) + 4.4 * (1 - Math.exp(-t / (4.8 * ts))))) * (0.8 + 0.2 * st.riseMul);
    // (dust off a wall has nothing to climb on: it goes out, stands, and begins to come down)
    if (s.wallHit && st.rays) rise = R0 * 0.42 * (1 - Math.exp(-t / 0.7)) - 0.22 * t;
    let squash = (s.compact ? 0.10 : 0.18) * (1 - Math.exp(-t / (4 * ts)));
    if (s.indoor) {
      const want = rise + rs * 0.6;
      if (want > s.ceilL) {
        squash = clamp((want - s.ceilL) / Math.max(0.5, rs), 0, 1);
        rise = Math.max(0, Math.min(rise, s.ceilL - rs * 0.35));
      }
    }
    const fadeStart = life * (s.vel ? 0.12 : s.wallHit && st.rays ? 0.10 : s.compact ? 0.24 : 0.36);
    const fadeLin = t > fadeStart ? clamp(1 - (t - fadeStart) / Math.max(0.25, life - fadeStart), 0, 1) : 1;
    const fade = fadeLin * fadeLin * (3 - 2 * fadeLin);
    // Scale density gently with sc^0.45 (not 1/sc) so 500 lb bombs & BLEVEs stay
    // bold, dense, opaque cauliflower plumes instead of wispy translucent fog!
    let sig = (s.compact ? 2.65 : 3.15) * st.smokeMul * Math.pow(R0 / rs, 1.32) / Math.pow(s.sc, 0.45) * (s.indoor ? 1.25 : 1);
    if (s.vel) sig *= 1 / (1 + (st === STYLES.airfuel ? 0.55 : 0.2) * t / ts + Math.hypot(s.seg.x, s.seg.y, s.seg.z) / (rs * 14));      // (the same soot over a longer and longer way)
    const stalkW = s.wallHit || s.vel ? 0 : (s.compact ? 0.26 * Math.exp(-t / 0.95) : clamp(1 - t / (7.5 * ts), 0, 1));
    U.uBall.value.set(rf, temp, rs, rise);
    U.uSmoke.value.set(sig, fade, squash, s.dustOn ? clamp(1 - t / ((s.compact ? 3.5 : 5.5) * ts), 0, 1) * 0.85 : 0);
    U.uHv.value.x = (s.wallHit ? 1 : 0.35) * (st.rays || 0) * Math.exp(-t / (0.8 * ts));
    U.uHv.value.w = stalkW;
    const shock = !s.vel && tf < 0.13 * ts ? 0.18 * (1 - tf / (0.13 * ts)) : 0;
    U.uShock.value.set(R0 * 0.6 + 340 * tf, shock,
      R0 * (0.75 + (s.compact ? 2.4 : 3.2) * (1 - Math.exp(-t / (0.50 * ts)))),
      R0 * (0.20 + (s.compact ? 0.48 : 0.65) * (1 - Math.exp(-t / (1.2 * ts)))));
    U.uHeat.value.set(2.82 * (0.82 + 0.18 * st.fireBoost), (0.64 + 0.24 * st.fireBoost) * Math.exp(-tf / (st.glowTau * ts)),
      ((st.riseStretch > 0.6 ? 2.6 : 3.4) * Math.exp(-tf / (tau * (st.riseStretch > 0.6 ? 0.8 : 1.35))) + (st.riseStretch > 0.6 ? 0.10 : 0.44) * Math.exp(-tf / (st.glowTau * ts * (st.riseStretch > 0.6 ? 0.7 : 1.25)))) * st.fireBoost, s.gy - s.cy);
    // Let the burning fireball core climb gently with the rising hydrocarbon/bomb cloud
    const fLift = rise * (0.38 + 0.28 * st.riseStretch);
    U.uFC.value.set(s.fcx, s.fcy + fLift, s.fcz);
    // the box: the capsule's extent plus the cloud, outward wall push, and secondary lobes
    const sx = s.seg.x, sy = s.seg.y, sz = s.seg.z;
    const wv = U.uWind.value, drift = Math.hypot(wv.x, wv.y) * t * 0.28;
    const jetProg = 1 - Math.exp(-t / 0.45);
    const outPush = s.wallHit ? (rf * 0.45 + Math.min(rs * 0.36, rf * 1.05) * jetProg + st.jetPush * rf * 0.55 * jetProg) : rf * 0.32;
    const skirt = U.uSmoke.value.w > 0.01 ? U.uShock.value.z * 1.45 : 0;
    const hx = Math.max(rs * 1.95, skirt) + drift + outPush + 2.2;
    const top = Math.max(sy, 0) + rise + rs * (1.42 + st.riseStretch * 0.42) + 2.2;
    const bot = s.dustOn ? (s.gy + 0.01) : Math.max(s.gy + 0.01, s.cy + Math.min(0, sy) + (s.wallHit ? (rise - rs * 1.5 - 1.0) : (Math.min(0, rise - rs * 1.5) - 1.5)));
    const B = _hb;
    B.x0 = s.cx + Math.min(0, sx) - hx; B.x1 = s.cx + Math.max(0, sx) + hx;
    B.z0 = s.cz + Math.min(0, sz) - hx; B.z1 = s.cz + Math.max(0, sz) + hx;
    B.y0 = bot; B.y1 = Math.max(bot + 1.0, s.cy + (s.indoor ? Math.min(top, s.ceilL - 0.04) : top));
    if (s.indoor) {
      const R = fitRoom(s.cx, s.cy, s.cz, hx, s.ceilL, s.gy);
      B.x0 = Math.max(B.x0, R.x0); B.x1 = Math.min(B.x1, R.x1); B.z0 = Math.max(B.z0, R.z0); B.z1 = Math.min(B.z1, R.z1);
    }
    place(s, B);
  }

  /* ============================================================
     THE FIRE
     ============================================================ */
  function fire(x, y, z, o) {
    o = o || {};
    if (!buildPools()) return null;
    const s = take("fire");
    if (!s) return null;
    if (s.live && s.handle) s.handle.alive = false;
    const size = clamp(o.size || 1, 0.2, 3.6);
    const dur = Math.max(2, o.dur || 30);
    const gy = y != null ? y : floorAt(x, z);
    const tall = o.tall || 1, H = (0.55 + 1.25 * size) * tall, Rb = 0.26 + 0.38 * size;
    const W = windNow();
    const up = H * 4.4 + 2.2;
    const hx = Rb * 2.2 + H * 0.95 + Math.hypot(W.x, W.z) * H * 0.55 + 1.4;
    const B = fitRoom(x, gy + 0.3, z, hx, up, gy);
    s.live = true; s.t = 0; s.born = performance.now(); s.life = dur; s.dieT = 0; s.size = size; s.H = H; s.Rb = Rb;
    s.ph = rng() * 50; s.smoke = o.smoke != null ? +o.smoke : 1; s.emb = 0.2 + rng() * 0.3; s.tall = tall;
    const U = s.U;
    U.uMode.value = 1;
    U.uC.value.set(x, gy, z);
    U.uNrm.value.set(0, 0, 0);
    U.uWind.value.set(W.x, W.z);
    U.uSeed.value = rng() * 7.31;
    U.uSteps.value = stepsFor("fire");
    U.uCeil.value = B.ceil ? B.y1 - gy : 99;
    const so = o.soot || [0.036, 0.033, 0.031];
    U.uSoot.value.set(so[0], so[1], so[2]);
    U.uSmoke.value.set(2.1, 1, 0, 0);
    // Calibrated emission gain (1.85 vs old 3.2): rich fiery orange-amber tongues
    // with golden core, NEVER clipped solid white paper cones!
    U.uHeat.value.set(1.85, 0, 1, 0);
    place(s, B);
    s.handle = { alive: true, flicker: 0, x: x, y: gy, z: z, size: size, level: 0, room: shutIn(B, hx) ? { x0: B.x0, x1: B.x1, y0: B.y0, y1: B.y1, z0: B.z0, z1: B.z1 } : null, set: fireSet, out: fireOut };
    Object.defineProperty(s.handle, "s", { value: s });
    fireUniforms(s, 1 / 60);
    s.mesh.visible = true;
    return s.handle;
  }
  function fireSet(x, y, z, size, vx, vz) {
    const s = this.s; if (!this.alive || s.handle !== this) return false;
    const U = s.U, c = U.uC.value, dx = x - c.x, dy = y - c.y, dz = z - c.z, W = windNow();
    U.uWind.value.set(W.x - (vx || 0) * 0.45, W.z - (vz || 0) * 0.45);      // (carried along, it streams out behind)
    if (size && Math.abs(size - s.size) > 0.05 * s.size) {
      s.size = this.size = clamp(size, 0.2, 3.6); s.H = (0.55 + 1.25 * s.size) * s.tall; s.Rb = 0.26 + 0.38 * s.size;
      const hx = s.Rb * 2.2 + s.H * 0.95 + Math.hypot(U.uWind.value.x, U.uWind.value.y) * s.H * 0.55 + 1.4, B = fitRoom(x, y + 0.3, z, hx, s.H * 4.4 + 2.2, y);
      c.set(x, y, z); U.uCeil.value = B.ceil ? B.y1 - y : 99; place(s, B);
    } else if (dx * dx + dy * dy + dz * dz > 1e-4) {
      const a = U.uBoxMin.value, b = U.uBoxMax.value; c.set(x, y, z); a.x += dx; b.x += dx; a.y += dy; b.y += dy; a.z += dz; b.z += dz;
      s.mesh.position.x += dx; s.mesh.position.y += dy; s.mesh.position.z += dz; s.mesh.updateMatrix(); s.mesh.updateMatrixWorld(true);
    }
    this.x = x; this.y = y; this.z = z; return true;
  }
  function fireOut(secs) { const s = this.s; if (this.alive && s.handle === this) { s.life = s.t + Math.max(0.05, secs); s.dieT = Math.max(0.05, secs); } }
  function fireUniforms(s, t) {
    const U = s.U;
    U.uT.value = t;
    const grow = clamp(t / 0.8, 0, 1);
    const die = clamp((s.life - t) / (s.dieT || s.life * 0.3), 0, 1);
    const k = grow * die;
    const ph = s.ph + t;
    const flick = 0.82 + 0.1 * Math.sin(ph * 11.3) + 0.06 * Math.sin(ph * 23.1 + 1.7) + 0.04 * Math.sin(ph * 5.3);
    U.uFire.value.set(s.H * (0.45 + 0.55 * k) * (0.92 + 0.08 * flick), s.Rb * (0.6 + 0.4 * k), k * flick, clamp(k * 1.2, 0, 1) * 0.85 * s.smoke);
    U.uHeat.value.z = flick;
    if (s.handle) { s.handle.flicker = flick; s.handle.level = k; }
  }

  /* ============================================================
     SPARKS: streaks stretched along their own velocity
     ============================================================ */
  const SPARK_CAP = 320;
  const sp = {
    n: 0, x: new Float32Array(SPARK_CAP), y: new Float32Array(SPARK_CAP), z: new Float32Array(SPARK_CAP),
    vx: new Float32Array(SPARK_CAP), vy: new Float32Array(SPARK_CAP), vz: new Float32Array(SPARK_CAP),
    age: new Float32Array(SPARK_CAP), life: new Float32Array(SPARK_CAP), fl: new Float32Array(SPARK_CAP),
    ember: new Uint8Array(SPARK_CAP), heat: new Float32Array(SPARK_CAP),
  };
  let sparkMesh = null, sparkGeo = null;
  function buildSparks() {
    if (sparkMesh || failed) return sparkMesh;
    try {
      const V = SPARK_CAP * 4;
      sparkGeo = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      const oth = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      const col = new THREE.BufferAttribute(new Float32Array(V * 4), 4);
      const side = new THREE.BufferAttribute(new Float32Array(V), 1);
      for (let i = 0; i < SPARK_CAP; i++) { side.array[i * 4] = -1; side.array[i * 4 + 1] = 1; side.array[i * 4 + 2] = -1; side.array[i * 4 + 3] = 1; }
      [pos, oth, col].forEach(function (a) { if (a.setUsage) a.setUsage(THREE.DynamicDrawUsage); });
      sparkGeo.setAttribute("position", pos);
      sparkGeo.setAttribute("aOther", oth);
      sparkGeo.setAttribute("aCol", col);
      sparkGeo.setAttribute("aSide", side);
      const idx = new Uint16Array(SPARK_CAP * 6);
      for (let i = 0; i < SPARK_CAP; i++) {
        const b = i * 4, o = i * 6;
        idx[o] = b; idx[o + 1] = b + 2; idx[o + 2] = b + 1; idx[o + 3] = b + 1; idx[o + 4] = b + 2; idx[o + 5] = b + 3;
      }
      sparkGeo.setIndex(new THREE.BufferAttribute(idx, 1));
      sparkGeo.setDrawRange(0, 0);
      const mat = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,                                // (a ribbon turned to the screen has no back)
        uniforms: { uRes: { value: new THREE.Vector2(1280, 720) }, uWidth: { value: 1.15 } },
        vertexShader: [
          "uniform vec2 uRes; uniform float uWidth;",
          "attribute vec3 aOther; attribute vec4 aCol; attribute float aSide;",
          "varying vec4 vCol; varying float vEdge;",
          "void main() {",
          "  vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
          "  vec4 b = projectionMatrix * modelViewMatrix * vec4(aOther, 1.0);",
          "  if (a.w < 0.05 || b.w < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec4(0.0); vEdge = 0.0; return; }",
          "  vec2 sa = a.xy / a.w * uRes, sb = b.xy / b.w * uRes;",
          "  vec2 d = sa - sb; float l = length(d);",
          "  vec2 nrm = l > 1e-4 ? vec2(-d.y, d.x) / l : vec2(1.0, 0.0);",
          "  float w = uWidth * clamp(3.0 / a.w, 0.6, 1.6);",
          "  a.xy += nrm * aSide * w / uRes * a.w;",
          "  gl_Position = a;",
          "  vCol = aCol; vEdge = aSide;",
          "}",
        ].join("\n"),
        fragmentShader: [
          "varying vec4 vCol; varying float vEdge;",
          "void main() {",
          "  float e = 1.0 - abs(vEdge);",
          "  float a = vCol.a * smoothstep(0.0, 0.7, e);",
          "  if (a < 0.01) discard;",
          "  gl_FragColor = vec4(vCol.rgb * a, a);",
          "}",
        ].join("\n"),
        transparent: true, depthWrite: false, depthTest: true,
        blending: THREE.AdditiveBlending,
      });
      if (CBZ.smokeAir) CBZ.smokeAir.own(mat);
      sparkMesh = new THREE.Mesh(sparkGeo, mat);
      sparkMesh.name = "volfxSparks";
      sparkMesh.frustumCulled = false;
      sparkMesh.renderOrder = 10;
      sparkMesh.userData.noHit = true; sparkMesh.userData.transient = true;
      sparkMesh.raycast = function () {};
      sparkMesh.visible = false;
      scene.add(sparkMesh);
    } catch (e) { sparkMesh = null; }
    return sparkMesh;
  }
  try { buildSparks(); } catch (e) {}

  function sparks(x, y, z, count, o) {
    o = o || {};
    if (!buildSparks()) return 0;
    if (!sparkMesh.parent) scene.add(sparkMesh);
    const speed = o.speed || 14, ember = !!o.ember, r0 = o.r == null ? 0.15 : o.r;
    const gy = o.floorY != null ? o.floorY : floorAt(x, z, y + 0.5);
    const n0 = o.nrm || null;
    let made = 0;
    for (let k = 0; k < count; k++) {
      let i;
      if (sp.n < SPARK_CAP) i = sp.n++;
      else { i = (rng() * SPARK_CAP) | 0; }            // full: overwrite one at random
      // a direction on the sphere, pushed into the hemisphere the face opens to
      let dx = rng() * 2 - 1, dy = rng() * 2 - 1, dz = rng() * 2 - 1;
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      if (n0) { const d = dx * n0.x + dy * n0.y + dz * n0.z; if (d < 0) { dx -= 2 * d * n0.x; dy -= 2 * d * n0.y; dz -= 2 * d * n0.z; } }
      if (!ember && dy < -0.2 && y - gy < 0.6) dy = -dy;
      const v = ember ? (0.4 + rng() * 1.2) : speed * (0.4 + rng() * 0.8);
      sp.x[i] = x + dx * r0; sp.y[i] = y + dy * r0; sp.z[i] = z + dz * r0;
      sp.vx[i] = dx * v; sp.vy[i] = dy * v + (ember ? 1.2 + rng() * 1.4 : 1.5); sp.vz[i] = dz * v;
      sp.age[i] = 0; sp.life[i] = ember ? 1.4 + rng() * 1.6 : (o.life || 0.45) * (0.6 + rng() * 0.9);
      sp.fl[i] = gy; sp.ember[i] = ember ? 1 : 0; sp.heat[i] = 0.75 + rng() * 0.25;
      made++;
    }
    sparkMesh.visible = true;
    return made;
  }
  function stepSparks(dt) {
    if (!sparkMesh || !sp.n) { if (sparkMesh) { sparkMesh.visible = false; sparkGeo.setDrawRange(0, 0); } return; }
    // compact out the dead
    let w = 0;
    for (let i = 0; i < sp.n; i++) {
      sp.age[i] += dt;
      if (sp.age[i] >= sp.life[i]) continue;
      if (w !== i) {
        sp.x[w] = sp.x[i]; sp.y[w] = sp.y[i]; sp.z[w] = sp.z[i];
        sp.vx[w] = sp.vx[i]; sp.vy[w] = sp.vy[i]; sp.vz[w] = sp.vz[i];
        sp.age[w] = sp.age[i]; sp.life[w] = sp.life[i]; sp.fl[w] = sp.fl[i]; sp.ember[w] = sp.ember[i]; sp.heat[w] = sp.heat[i];
      }
      w++;
    }
    sp.n = w;
    const pos = sparkGeo.attributes.position.array, oth = sparkGeo.attributes.aOther.array, col = sparkGeo.attributes.aCol.array;
    for (let i = 0; i < sp.n; i++) {
      const em = sp.ember[i] === 1;
      const drag = em ? 0.9 : 0.6, g = em ? -0.6 : 9.8;
      const k = Math.max(0, 1 - drag * dt);
      sp.vx[i] *= k; sp.vz[i] *= k; sp.vy[i] = sp.vy[i] * k - g * dt;
      if (em) { sp.vx[i] += (rng() - 0.5) * 2 * dt; sp.vz[i] += (rng() - 0.5) * 2 * dt; }
      sp.x[i] += sp.vx[i] * dt; sp.y[i] += sp.vy[i] * dt; sp.z[i] += sp.vz[i] * dt;
      if (sp.y[i] < sp.fl[i] + 0.02 && sp.vy[i] < 0) {       // bounce off the floor, losing most of it
        sp.y[i] = sp.fl[i] + 0.02; sp.vy[i] *= -0.3; sp.vx[i] *= 0.5; sp.vz[i] *= 0.5;
      }
      const u = sp.age[i] / sp.life[i];
      const streak = em ? 0.05 : 0.032;
      const tx = sp.x[i] - sp.vx[i] * streak, ty = sp.y[i] - sp.vy[i] * streak, tz = sp.z[i] - sp.vz[i] * streak;
      const hot = sp.heat[i] * (1 - u);
      const r = 2.1, gg = em ? 0.62 + 0.72 * hot : 1.05 + 0.92 * hot, b = em ? 0.08 : 0.24 + 1.15 * hot * hot;
      const aH = (em ? 0.92 * (u < 0.1 ? u / 0.1 : 1) * (1 - u) : 1.0 * (1 - u * u)) * (0.85 + 0.15 * Math.sin(sp.age[i] * 40 + i));
      const o = i * 12, c = i * 16;
      // verts 0,1 = head (left/right), 2,3 = tail
      pos[o] = sp.x[i]; pos[o + 1] = sp.y[i]; pos[o + 2] = sp.z[i];
      pos[o + 3] = sp.x[i]; pos[o + 4] = sp.y[i]; pos[o + 5] = sp.z[i];
      pos[o + 6] = tx; pos[o + 7] = ty; pos[o + 8] = tz;
      pos[o + 9] = tx; pos[o + 10] = ty; pos[o + 11] = tz;
      oth[o] = tx; oth[o + 1] = ty; oth[o + 2] = tz;
      oth[o + 3] = tx; oth[o + 4] = ty; oth[o + 5] = tz;
      // the tail's "other" is projected BEYOND the head so its side vector
      // matches the head's (same screen direction)
      oth[o + 6] = tx * 2 - sp.x[i]; oth[o + 7] = ty * 2 - sp.y[i]; oth[o + 8] = tz * 2 - sp.z[i];
      oth[o + 9] = oth[o + 6]; oth[o + 10] = oth[o + 7]; oth[o + 11] = oth[o + 8];
      for (let v = 0; v < 4; v++) {
        const cc = c + v * 4;
        col[cc] = r; col[cc + 1] = gg; col[cc + 2] = b; col[cc + 3] = v < 2 ? aH : 0;
      }
    }
    const A = sparkGeo.attributes;
    A.position.clearUpdateRanges(); A.position.addUpdateRange(0, sp.n * 12); A.position.needsUpdate = true;
    A.aOther.clearUpdateRanges(); A.aOther.addUpdateRange(0, sp.n * 12); A.aOther.needsUpdate = true;
    A.aCol.clearUpdateRanges(); A.aCol.addUpdateRange(0, sp.n * 16); A.aCol.needsUpdate = true;
    sparkGeo.setDrawRange(0, sp.n * 6);
    sparkMesh.visible = sp.n > 0;
    const cv = CBZ.renderer && CBZ.renderer.domElement;
    if (cv) sparkMesh.material.uniforms.uRes.value.set(Math.max(1, cv.width) * 0.5, Math.max(1, cv.height) * 0.5);
    const pr = CBZ.renderer && CBZ.renderer.getPixelRatio ? CBZ.renderer.getPixelRatio() : 1;
    sparkMesh.material.uniforms.uWidth.value = 1.15 * pr;
  }

  /* ============================================================
     CLODS: what a bomb throws out of the ground — dirt, broken pavement,
     masonry — in dark streaks that arc out and fall, the radial fan every
     frame of a real ground burst shows in the first second. Drawn like the
     sparks (one ribbon mesh, one draw), but alpha-blended (they are dark
     matter, not light) and as wide as the lump really is, in metres.
     ============================================================ */
  const CLOD_CAP = 420;
  const cl = {
    n: 0, x: new Float32Array(CLOD_CAP), y: new Float32Array(CLOD_CAP), z: new Float32Array(CLOD_CAP),
    vx: new Float32Array(CLOD_CAP), vy: new Float32Array(CLOD_CAP), vz: new Float32Array(CLOD_CAP),
    age: new Float32Array(CLOD_CAP), life: new Float32Array(CLOD_CAP), fl: new Float32Array(CLOD_CAP),
    w: new Float32Array(CLOD_CAP), r: new Float32Array(CLOD_CAP), g: new Float32Array(CLOD_CAP), b: new Float32Array(CLOD_CAP),
    hot: new Float32Array(CLOD_CAP), landed: new Uint8Array(CLOD_CAP),
    trail: new Float32Array(CLOD_CAP),                     // metres flown since it last left dust behind it; -1: too small to
  };
  /* THE BIG LUMPS DRAW LINES. Every picture of a charge going off in the ground shows them: fingers of dust that arc out
     of the cloud, each with a lump of earth at its tip that is still shedding. A burning one draws smoke. */
  const TRAILS = CBZ.deviceClass === "phone" ? 6 : 14, TRAIL_T = 1.1;
  const _tr = { x: 0, y: 0, z: 0, n: 1, r: 0.03, vx: 0, vy: 0, vz: 0, vr: 0.25, life: 1, size: 0.1, grow: 0.5, drag: 2, buoy: -0.12, turb: 0.5, op: 0.4, temp: 0, rgb: [0, 0, 0], fin: 0.03, ground: 0 };
  function shed(i) {
    const GP = CBZ.gpuParticles; if (!GP) return;
    const w = cl.w[i], hot = cl.hot[i], k = 1 - cl.age[i] / TRAIL_T, c = _tr.rgb;
    _tr.x = cl.x[i]; _tr.y = cl.y[i]; _tr.z = cl.z[i]; _tr.vx = cl.vx[i] * 0.1; _tr.vy = cl.vy[i] * 0.1; _tr.vz = cl.vz[i] * 0.1;
    _tr.size = 0.09 + 0.6 * w; _tr.grow = 0.34 + 1.5 * w; _tr.life = 0.8 + 0.9 * k; _tr.op = 0.5 * k; _tr.temp = hot ? 0.9 * k : 0; _tr.ground = cl.fl[i];
    c[0] = hot ? 0.06 : Math.min(0.6, cl.r[i] * 2.1); c[1] = hot ? 0.055 : Math.min(0.6, cl.g[i] * 2.1); c[2] = hot ? 0.05 : Math.min(0.6, cl.b[i] * 2.1);
    GP.emit("dust", _tr);
  }
  let clodMesh = null, clodGeo = null;
  function buildClods() {
    if (clodMesh || failed) return clodMesh;
    try {
      const V = CLOD_CAP * 4;
      clodGeo = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      const oth = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      const col = new THREE.BufferAttribute(new Float32Array(V * 4), 4);
      const side = new THREE.BufferAttribute(new Float32Array(V * 2), 2);
      for (let i = 0; i < CLOD_CAP; i++) {
        const o = i * 8;
        side.array[o] = -1; side.array[o + 2] = 1; side.array[o + 4] = -1; side.array[o + 6] = 1;
      }
      [pos, oth, col, side].forEach(function (a) { if (a.setUsage) a.setUsage(THREE.DynamicDrawUsage); });
      clodGeo.setAttribute("position", pos);
      clodGeo.setAttribute("aOther", oth);
      clodGeo.setAttribute("aCol", col);
      clodGeo.setAttribute("aSide", side);          // x: -1 / +1 across, y: the width in metres
      const idx = new Uint16Array(CLOD_CAP * 6);
      for (let i = 0; i < CLOD_CAP; i++) {
        const b = i * 4, o = i * 6;
        idx[o] = b; idx[o + 1] = b + 2; idx[o + 2] = b + 1; idx[o + 3] = b + 1; idx[o + 4] = b + 2; idx[o + 5] = b + 3;
      }
      clodGeo.setIndex(new THREE.BufferAttribute(idx, 1));
      clodGeo.setDrawRange(0, 0);
      const mat = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { uRes: { value: new THREE.Vector2(640, 360) } },
        vertexShader: [
          "uniform vec2 uRes;",
          "attribute vec3 aOther; attribute vec4 aCol; attribute vec2 aSide;",
          "varying vec4 vCol; varying float vEdge; varying float vBack; varying float vLen;",
          "void main() {",
          "  vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
          "  vec4 b = projectionMatrix * modelViewMatrix * vec4(aOther, 1.0);",
          "  if (a.w < 0.1 || b.w < 0.1) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec4(0.0); vEdge = vBack = vLen = 0.0; return; }",
          "  vec2 sa = a.xy / a.w * uRes, sb = b.xy / b.w * uRes;",
          "  vec2 d = sa - sb; float l = length(d); d = l > 1e-3 ? d / l : vec2(0.0, 1.0);",
          // half the lump's true width in pixels at this depth, never under a pixel; below 0: the back end of it
          "  float hw = 0.5 * abs(aSide.y) * projectionMatrix[1][1] * uRes.y / a.w, px = max(0.8, hw), back = step(aSide.y, 0.0);",
          "  a.xy += (vec2(-d.y, d.x) * aSide.x + d * (1.0 - 2.0 * back)) * px / uRes * a.w;",
          "  gl_Position = a;",
          "  vCol = aCol; vCol.a *= clamp(hw / 0.8, 0.25, 1.0); vEdge = aSide.x;",
          // how far behind the lump's middle this is, and how far it went while the shutter was open, in half widths
          "  vLen = l / px; vBack = back > 0.5 ? vLen + 1.0 : -1.0;",
          "}",
        ].join("\n"),
        fragmentShader: [
          "varying vec4 vCol; varying float vEdge; varying float vBack; varying float vLen;",
          "void main() {",
          // a crumb of earth: rounded off at both ends, no edge that is the same twice, thinner where it only was
          "  float s = vCol.r * 91.0 + vCol.g * 37.0, n = sin(vEdge * 4.1 + s) * sin(vBack * 2.7 + s * 1.7) + 0.5 * sin(vEdge * 9.0 - vBack * 5.0 + s * 2.3);",
          "  float a = vCol.a * (1.0 - smoothstep(0.5, 0.8, length(vec2(vEdge, min(0.0, vBack) + max(0.0, vBack - vLen))) + 0.2 * n));",
          "  a *= 1.0 - min(1.0, vLen) * clamp(vBack / (vLen + 1.0), 0.0, 1.0);",
          "  if (a < 0.01) discard;",
          "  gl_FragColor = vec4(vCol.rgb, a);",
          "  #include <tonemapping_fragment>",
          "  #include <colorspace_fragment>",
          "}",
        ].join("\n"),
        transparent: true, depthWrite: false, depthTest: true,
        blending: THREE.NormalBlending, toneMapped: true,
      });
      if (CBZ.smokeAir) CBZ.smokeAir.own(mat);
      clodMesh = new THREE.Mesh(clodGeo, mat);
      clodMesh.name = "volfxClods";
      clodMesh.frustumCulled = false;
      clodMesh.renderOrder = 8;
      clodMesh.userData.noHit = true; clodMesh.userData.transient = true;
      clodMesh.raycast = function () {};
      clodMesh.visible = false;
      scene.add(clodMesh);
    } catch (e) { clodMesh = null; }
    return clodMesh;
  }
  try { buildClods(); } catch (e) {}

  /* clods(x, y, z, count, o)
       o.speed   m/s of the fastest throw (a Mk-84 throws ~70)
       o.size    the biggest lump, metres (smaller ones down to a third)
       o.col     [r,g,b] the ground's colour (darkened here: wet, fresh, in shadow)
       o.nrm     the face it came off (a wall hit throws out of the wall)
       o.cone    0..1, how upright the fan is (1 = a column of dirt, 0 = flat out)
       o.hot     0..1 of the lumps that leave burning (an incendiary fill, a fuel hit) */
  function clods(x, y, z, count, o) {
    o = o || {};
    if (!buildClods()) return 0;
    if (!clodMesh.parent) scene.add(clodMesh);
    const speed = o.speed || 30, size = o.size || 0.4, cone = o.cone == null ? 0.55 : o.cone;
    const gy = o.floorY != null ? o.floorY : floorAt(x, z, y + 0.5);
    const c = o.col || [0.32, 0.28, 0.24], n0 = o.nrm || null;
    let made = 0, trails = TRAILS;
    for (let k = 0; k < count; k++) {
      let i;
      if (cl.n < CLOD_CAP) i = cl.n++;
      else { i = (rng() * CLOD_CAP) | 0; for (let q = 0; q < 8 && !cl.landed[i]; q++) i = (i + 53) % CLOD_CAP; }      // (one that lies already, if there is one)
      // a fan about the face normal (the ground's is up), steep near its axis
      let dx, dy, dz;
      const az = rng() * 6.2832;
      // elevation: a ground burst throws mostly at 35-70 degrees, a few near vertical
      const el = 0.45 + (0.95 + 0.25 * cone) * Math.pow(rng(), 1.3 - 0.7 * cone);
      const ce = Math.cos(Math.min(1.5, el)), se = Math.sin(Math.min(1.5, el));
      if (n0 && Math.abs(n0.y) < 0.7) {
        // off a wall: out along the normal, spread about it
        const hx = n0.x, hz = n0.z, hl = Math.hypot(hx, hz) || 1;
        const tx = -hz / hl, tz = hx / hl;
        const u = (rng() - 0.5) * 1.6, v = rng() * 1.1 - 0.25;
        dx = hx / hl + tx * u; dy = v; dz = hz / hl + tz * u;
      } else { dx = Math.cos(az) * ce; dy = se; dz = Math.sin(az) * ce; }
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      const big = Math.pow(rng(), 2.2);                       // most lumps are small
      const v = speed * (0.3 + 0.7 * rng()) * (1 - 0.45 * big);
      cl.x[i] = x + dx * 0.5; cl.y[i] = Math.max(gy + 0.1, y) + dy * 0.5; cl.z[i] = z + dz * 0.5;
      cl.vx[i] = dx * v; cl.vy[i] = dy * v; cl.vz[i] = dz * v;
      cl.age[i] = -rng() * 0.05; cl.life[i] = 2.5 + rng() * 3.5 + v * 0.06;
      cl.fl[i] = gy; cl.w[i] = size * (0.3 + 0.7 * big);
      const sh = 0.55 + 0.45 * rng();
      cl.r[i] = c[0] * sh * 0.46; cl.g[i] = c[1] * sh * 0.44; cl.b[i] = c[2] * sh * 0.42;
      cl.hot[i] = rng() < (o.hot || 0) ? 1 : 0; cl.landed[i] = 0;
      cl.trail[i] = trails > 0 && big > 0.2 ? (trails--, 0) : -1;
      made++;
    }
    clodMesh.visible = true;
    return made;
  }
  function stepClods(dt) {
    if (!clodMesh || !cl.n) { if (clodMesh) { clodMesh.visible = false; clodGeo.setDrawRange(0, 0); } return; }
    let w = 0;
    for (let i = 0; i < cl.n; i++) {
      cl.age[i] += dt;
      if (cl.age[i] >= cl.life[i]) continue;
      if (w !== i) {
        cl.x[w] = cl.x[i]; cl.y[w] = cl.y[i]; cl.z[w] = cl.z[i];
        cl.vx[w] = cl.vx[i]; cl.vy[w] = cl.vy[i]; cl.vz[w] = cl.vz[i];
        cl.age[w] = cl.age[i]; cl.life[w] = cl.life[i]; cl.fl[w] = cl.fl[i]; cl.w[w] = cl.w[i];
        cl.r[w] = cl.r[i]; cl.g[w] = cl.g[i]; cl.b[w] = cl.b[i]; cl.hot[w] = cl.hot[i]; cl.landed[w] = cl.landed[i]; cl.trail[w] = cl.trail[i];
      }
      w++;
    }
    cl.n = w;
    const pos = clodGeo.attributes.position.array, oth = clodGeo.attributes.aOther.array;
    const col = clodGeo.attributes.aCol.array, sd = clodGeo.attributes.aSide.array;
    for (let i = 0; i < cl.n; i++) {
      if (cl.age[i] < 0) { for (let v = 0; v < 4; v++) col[i * 16 + v * 4 + 3] = 0; continue; }
      if (!cl.landed[i]) {
        // quadratic drag on a lump: fast small grit slows, big clods carry
        const sp = Math.hypot(cl.vx[i], cl.vy[i], cl.vz[i]);
        const k = Math.max(0, 1 - (0.012 / Math.max(0.05, cl.w[i])) * sp * dt);
        cl.vx[i] *= k; cl.vz[i] *= k; cl.vy[i] = cl.vy[i] * k - 9.81 * dt;
        cl.x[i] += cl.vx[i] * dt; cl.y[i] += cl.vy[i] * dt; cl.z[i] += cl.vz[i] * dt;
        if (cl.trail[i] >= 0) {
          cl.trail[i] += sp * dt;
          if (cl.age[i] >= TRAIL_T) cl.trail[i] = -1;
          else if (cl.trail[i] > 0.7 + 1.5 * cl.w[i]) { cl.trail[i] = 0; shed(i); }
        }
        const lie = cl.fl[i] + 0.3 * cl.w[i];
        if (cl.y[i] < lie && cl.vy[i] < 0) { cl.y[i] = lie; cl.landed[i] = 1; cl.life[i] = cl.age[i] + 6 + 5 * rng(); }
      }
      const u = cl.age[i] / cl.life[i];
      // the streak: what an open shutter sees of it
      const st = cl.landed[i] ? 0 : 0.012;
      const tx = cl.x[i] - cl.vx[i] * st, ty = cl.y[i] - cl.vy[i] * st, tz = cl.z[i] - cl.vz[i] * st;
      const a = 0.92 * (cl.landed[i] ? Math.min(1, (cl.life[i] - cl.age[i]) / 1.5) : 1 - u * u * u);
      const o = i * 12, c = i * 16, so = i * 8;
      pos[o] = cl.x[i]; pos[o + 1] = cl.y[i]; pos[o + 2] = cl.z[i];
      pos[o + 3] = cl.x[i]; pos[o + 4] = cl.y[i]; pos[o + 5] = cl.z[i];
      pos[o + 6] = tx; pos[o + 7] = ty; pos[o + 8] = tz;
      pos[o + 9] = tx; pos[o + 10] = ty; pos[o + 11] = tz;
      oth[o] = tx; oth[o + 1] = ty; oth[o + 2] = tz;
      oth[o + 3] = tx; oth[o + 4] = ty; oth[o + 5] = tz;
      oth[o + 6] = tx * 2 - cl.x[i]; oth[o + 7] = ty * 2 - cl.y[i]; oth[o + 8] = tz * 2 - cl.z[i];
      oth[o + 9] = oth[o + 6]; oth[o + 10] = oth[o + 7]; oth[o + 11] = oth[o + 8];
      const hot = cl.hot[i] ? Math.max(0, 1 - cl.age[i] / 1.6) : 0;
      for (let v = 0; v < 4; v++) {
        const cc = c + v * 4;
        col[cc] = cl.r[i] + hot * 1.6; col[cc + 1] = cl.g[i] + hot * 0.7; col[cc + 2] = cl.b[i] + hot * 0.15;
        col[cc + 3] = a;
        sd[so + v * 2 + 1] = v < 2 ? cl.w[i] : -cl.w[i];
      }
    }
    const A = clodGeo.attributes;
    A.position.clearUpdateRanges(); A.position.addUpdateRange(0, cl.n * 12); A.position.needsUpdate = true;
    A.aOther.clearUpdateRanges(); A.aOther.addUpdateRange(0, cl.n * 12); A.aOther.needsUpdate = true;
    A.aCol.clearUpdateRanges(); A.aCol.addUpdateRange(0, cl.n * 16); A.aCol.needsUpdate = true;
    A.aSide.clearUpdateRanges(); A.aSide.addUpdateRange(0, cl.n * 8); A.aSide.needsUpdate = true;
    clodGeo.setDrawRange(0, cl.n * 6);
    clodMesh.visible = cl.n > 0;
    const cv = CBZ.renderer && CBZ.renderer.domElement;
    if (cv) clodMesh.material.uniforms.uRes.value.set(Math.max(1, cv.width) * 0.5, Math.max(1, cv.height) * 0.5);
  }

  /* ============================================================
     GLARE: a fireball is brighter than anything a screen can show, so what
     sells it is what it does to the lens and the air round it — a soft bloom
     several times the fireball's own size (no star: news footage of a strike
     shows the bloom and the blown-out frame, not a filter effect). One pooled additive sprite per live glare (8), world-sized,
     depth-tested (a building in front of it hides it), never added as a
     light. city/nukefx.js and the heavy blasts both use it.
     ============================================================ */
  const GLARE_CAP = 12;
  const glares = [];
  let glareTex = null;
  function glareTexture() {
    if (glareTex) return glareTex;
    const S = 256, cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const x = cv.getContext("2d");
    const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0.0, "rgba(255,255,255,1)");
    g.addColorStop(0.06, "rgba(255,252,240,0.95)");
    g.addColorStop(0.16, "rgba(255,236,200,0.42)");
    g.addColorStop(0.35, "rgba(255,214,160,0.13)");
    g.addColorStop(0.65, "rgba(255,200,140,0.035)");
    g.addColorStop(1.0, "rgba(255,190,130,0)");
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    glareTex = new THREE.CanvasTexture(cv);
    glareTex.colorSpace = THREE.SRGBColorSpace;
    return glareTex;
  }
  function glareMat() {
    return new THREE.SpriteMaterial({ map: glareTexture(), color: 0xffffff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false, toneMapped: false });
  }
  /* A glare sprite is made by the first flash that needs one, so its program
     (an additive, fogless, untoned sprite: no other in the game) linked on
     the frame of the first heavy blast, and the noise atlas every volume
     marches went to the GPU on the frame of the first volume. Declared, so
     both are there before (core/fxwarm.js, THE DECLARED WARM SETS). The
     volumes' own programs are in the scene from load and need no telling;
     one of each is listed for the textures its uniforms hold. */
  (CBZ.warmSets || (CBZ.warmSets = [])).push({
    id: "volfx", order: 12,
    ready: function () { return typeof document !== "undefined" && !!CBZ.volNoise && CBZ.volNoise.done; },
    make: function () {
      const out = [];
      if (CBZ.warmStandIn) out.push(CBZ.warmStandIn(glareMat(), "", "s"));
      const one = {};
      for (let i = 0; i < scene.children.length; i++) {
        const o = scene.children[i], n = o.name;
        if ((n === "volfx" || n === "volfxHeavy" || n === "volfxSparks" || n === "volfxClods") && !one[n]) { one[n] = true; out.push(o); }
      }
      return out;
    },
  });
  function glare(x, y, z, o) {
    o = o || {};
    if (typeof document === "undefined") return null;
    let g = null;
    for (let i = 0; i < glares.length; i++) if (!glares[i].live) { g = glares[i]; break; }
    if (!g && glares.length < GLARE_CAP) {
      const sp = new THREE.Sprite(glareMat());
      sp.name = "volfxGlare"; sp.renderOrder = 70; sp.frustumCulled = false;
      sp.userData.noHit = true; sp.userData.transient = true; sp.raycast = function () {};
      scene.add(sp);
      g = { sp: sp, live: false };
      glares.push(g);
    }
    if (!g) {                                            // full: the dimmest goes
      g = glares[0];
      for (let i = 1; i < glares.length; i++) if (glares[i].peak * glares[i].k < g.peak * g.k) g = glares[i];
    }
    g.live = true; g.t = 0; g.x = x; g.y = y; g.z = z;
    g.r = o.r || 20; g.peak = o.peak == null ? 1 : o.peak; g.hold = o.hold || 0.05; g.tau = o.tau || 0.25;
    g.grow = o.grow || 0; g.k = 1; g.track = o.track || null;
    const c = o.col || [1, 0.92, 0.78];
    g.sp.material.color.setRGB(c[0], c[1], c[2]);
    g.sp.position.set(x, y, z);
    g.sp.visible = true;
    stepGlare(g, 0);
    return g;
  }
  function stepGlare(g, dt) {
    g.t += dt;
    const t = g.t;
    let k = t < g.hold ? 1 : Math.exp(-(t - g.hold) / g.tau);
    if (g.track) { try { const r = g.track(g, t); if (r === false) k = 0; else if (r != null) k = r; } catch (e) {} }
    g.k = k;
    if (k < 0.004) { g.live = false; g.sp.visible = false; return; }
    const s = g.r * (1 + g.grow * Math.min(1, t)) * (0.55 + 0.45 * k);
    g.sp.scale.set(s, s, 1);
    g.sp.position.set(g.x, g.y, g.z);
    g.sp.material.opacity = Math.min(1, g.peak * k);
  }
  function stepGlares(dt) { for (let i = 0; i < glares.length; i++) if (glares[i].live) stepGlare(glares[i], dt); }

  /* ============================================================
     THE FRAME — onAlways(9.55): after crashfx's puffs (9.5), before the
     rocket updater (52) whose detonation spawns a blast already posed for
     its first frame.
     ============================================================ */
  /* THE ATLAS IS BUILT BY THE FRAMES, FROM THE FIRST ONE. It used to wait for
     a game to be playing and then for idle time, a slice an idle callback:
     a busy game has no idle time (the callback's 2 s timeout gave one slice
     every two seconds, two minutes for the atlas), and Safari has no idle
     callback at all. A few rows a frame instead: 4 ms a frame before play
     (the menu, the loading screen), 1.5 ms once playing, so it is done
     within a couple of seconds of the page opening (0.27 s of work in all on
     a desktop) and nothing is left for a detonation to finish.
     CONFIG.VOL_NOISE_FRAME_BUILD = false: idle slices once playing, as
     before. CBZ.volNoise.work counts. */
  if (CBZ.CONFIG && CBZ.CONFIG.VOL_NOISE_FRAME_BUILD == null) CBZ.CONFIG.VOL_NOISE_FRAME_BUILD = true;
  function frame(dt) {
    if (!noise.done) {
      const playing = !!CBZ.game && CBZ.game.state === "playing";
      if (CBZ.CONFIG && CBZ.CONFIG.VOL_NOISE_FRAME_BUILD !== false) noiseStep(playing ? 1.5 : 4);
      else if (playing) armIdleBuild();
    }
    if (!built) return;
    const d = dt > 0.1 ? 0.1 : (dt > 0 ? dt : 0);
    let any = false;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (!s.live) continue;
      if (!any) { any = true; prepFrustum(); }
      s.t += d;
      if (s.t >= s.life) {
        s.live = false; s.mesh.visible = false;
        if (s.handle) { s.handle.alive = false; s.handle = null; }
        continue;
      }
      if (s.kind === "blast") blastUniforms(s, s.t);
      else if (s.kind === "heavy") { s.tF += d; heavyUniforms(s, s.t); s.mesh.visible = isBoxVisible(s.U.uBoxMin.value, s.U.uBoxMax.value); }
      else {
        fireUniforms(s, s.t);
        // embers lofted off the flame
        s.emb -= d;
        if (s.emb <= 0) {
          s.emb = (0.18 + rng() * 0.3) / Math.max(0.35, q01());
          const U = s.U.uC.value, k = s.handle ? s.handle.level : 1;
          if (k > 0.2) sparks(U.x + (rng() - 0.5) * s.Rb, U.y + s.H * (0.4 + rng() * 0.5), U.z + (rng() - 0.5) * s.Rb, 1, { ember: true, floorY: U.y });
        }
      }
    }
    if (any) readLights(d);
    stepSparks(d);
    stepClods(d);
    stepGlares(d);
  }
  if (CBZ.onAlways) CBZ.onAlways(9.55, frame);

  function reset() {
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      s.live = false; s.mesh.visible = false;
      if (s.handle) { s.handle.alive = false; s.handle = null; }
    }
    sp.n = 0;
    if (sparkMesh) { sparkMesh.visible = false; sparkGeo.setDrawRange(0, 0); }
    cl.n = 0;
    if (clodMesh) { clodMesh.visible = false; clodGeo.setDrawRange(0, 0); }
    for (let i = 0; i < glares.length; i++) { glares[i].live = false; glares[i].sp.visible = false; }
  }
  function audit() {
    let b = 0, f = 0, h = 0, merged = 0;
    for (let i = 0; i < slots.length; i++) if (slots[i].live) {
      if (slots[i].kind === "blast") b++; else if (slots[i].kind === "heavy") { h++; merged += slots[i].merged || 0; } else f++;
    }
    return {
      built: built, failed: failed, blasts: b, blastCap: BLAST_CAP, fires: f, fireCap: FIRE_CAP,
      heavy: h, heavyCap: heavyCap(), heavyMerged: merged, fragDepth: FRAG_DEPTH,
      heavySteps: heavySteps(),
      sparks: sp.n, sparkCap: SPARK_CAP, clods: cl.n, clodCap: CLOD_CAP,
      glares: glares.filter(function (g) { return g.live; }).length, noise: noise.done, noiseSlices: noise.z,
      steps: { blast: stepsFor("blast"), fire: stepsFor("fire") },
    };
  }
  // the room a place is in, or null in the open
  function room(x, y, z) { const gy = floorAt(x, z, y + 0.3), B = fitRoom(x, y, z, 12, 8, gy); return shutIn(B, 12) ? { x0: B.x0, x1: B.x1, y0: B.y0, y1: B.y1, z0: B.z0, z1: B.z1 } : null; }
  const _fires = [];
  function fires() { _fires.length = 0; for (let i = 0; i < slots.length; i++) if (slots[i].live && slots[i].handle && slots[i].handle.alive) _fires.push(slots[i].handle); return _fires; }
  CBZ.volfx = { fires: fires, room: room, blast: blast, fire: fire, sparks: sparks, clods: clods, glare: glare, reset: reset, audit: audit };
})();
