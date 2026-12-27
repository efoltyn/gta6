/* ============================================================
   src/deadwater/sea.js: the water DEAD WATER happens in.

   The bed (shelf, wreck grounds, the trench), what grows and lies on it, the
   shared sea laid over it, the shared sky and weather above it, the current,
   and the silt a diver stirs up. Everything else asks here how deep it is,
   where the surface stands and which way the water goes.
============================================================ */
DW.def(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, { clamp, c01, lerp, sm, ez } = DW;
  const scene = CBZ.scene;

  // ---- where things lie ------------------------------------------------------
  const TB = DW.TRENCH_BEARING = 0.35;
  const tx = Math.sin(TB), tz = Math.cos(TB);
  const site = (key, dist, off, yaw, len) => { const b = TB + off; return { key, x: Math.sin(b) * dist, z: Math.cos(b) * dist, dist, yaw, len }; };
  DW.SITES = [
    site("reef", 180, -1.9, 0.7, 15), site("pelican", 300, 1.4, 2.2, 26), site("trawler", 430, -0.8, -0.9, 32),
    site("boxship", 560, 0.6, 1.25, 72), site("aurora", 700, 0, TB + Math.PI, 92)];
  DW.LIP = 722;                         // how far out the shelf breaks
  const PROF = [[0, 3.4], [13, 2.7], [20, 0.9], [25, -0.6], [32, -3.2], [46, -5.4], [70, -8.8], [110, -12], [180, -14.5], [300, -21], [430, -29], [560, -37], [660, -44], [760, -49], [1100, -62]];
  function shelf(d) { for (let i = 1; i < PROF.length; i++) if (d < PROF[i][0]) { const a = PROF[i - 1], b = PROF[i], t = (d - a[0]) / (b[0] - a[0]); return lerp(a[1], b[1], t); } return -62; }
  const bedY = DW.bedY = function (x, z) {
    const d = Math.hypot(x, z); let y = shelf(d), k = sm(26, 80, d);
    for (let i = 0; i < DW.SITES.length; i++) { const s = DW.SITES[i], q = Math.hypot(x - s.x, z - s.z); if (q < s.len) k *= 0.25 + 0.75 * sm(s.len * 0.45, s.len, q); }
    y += ((DW.noise(x / 46, z / 46, 11) - 0.5) * 5.2 + (DW.noise(x / 12, z / 12, 13) - 0.5) * 1.5) * k + (DW.noise(x / 3.1, z / 3.1, 17) - 0.5) * 0.22;
    // the trench: a wall straight down, a floor no light reaches, the far side a long way over
    const s = x * tx + z * tz, l = -x * tz + z * tx;
    const lip = DW.LIP + (DW.noise(l / 38, 3, 19) - 0.5) * 26 * sm(20, 90, Math.abs(l));
    if (s > lip - 6 && Math.abs(l) < 420) {
      const side = 1 - sm(250, 420, Math.abs(l)), t = sm(lip, lip + 34, s) * (1 - sm(900, 1010, s));
      y -= t * side * (88 + (DW.noise(x / 15, z / 15, 23) - 0.5) * 16);
    }
    return y;
  };
  DW.trenchK = (x, z) => { const s = x * tx + z * tz, l = -x * tz + z * tx; return sm(DW.LIP - 60, DW.LIP + 40, s) * (1 - sm(250, 400, Math.abs(l))); };

  // ---- the surface ------------------------------------------------------------
  CBZ.SEA_Y = 0;
  const surfY = DW.surfY = (x, z) => CBZ.waterWaveHeight(x, z);
  const depthAt = (x, z) => Math.max(0, -bedY(x, z));
  CBZ.cityWaterAt = (x, z) => bedY(x, z) < -0.05;
  CBZ.citySeaHeightAt = surfY;
  CBZ.cityWaterDepthAt = CBZ.citySeaBedDepth = CBZ.citySeaBedDepthAt = depthAt;
  CBZ.citySeaBedY = CBZ.citySeaBedYAt = bedY;
  CBZ.waterModeOn = () => true;
  CBZ.waterSurfaceAt = function (x, z, out) { const d = depthAt(x, z); out.y = surfY(x, z); out.depth = d; out.wet = d > 0.05 ? 1 : 0; const c = DW.current(x, 0, z, _sc); out.vx = c.x; out.vz = c.z; return out; };
  const _sc = { x: 0, y: 0, z: 0 };

  /* THE CURRENT: the tide goes round once a day and turns; it is strongest at the
     top, dies along the bed, and pours over the lip of the trench. */
  const W = DW.sky = { squall: 0, wind: 6, windX: 0.8, windZ: 0.6, tide: 0, phase: 0, next: 0, t: 0, day: 0, rain: 0, gust: 0 };
  DW.current = function (x, y, z, out) {
    out = out || {}; const f = c01(1 + (y + 4) / 46) * (0.35 + 0.65 * c01((y - bedY(x, z)) / 3));
    const a = DW.TRENCH_BEARING + 1.25 + 0.5 * Math.sin(W.tide * 6.283), k = (0.16 + 0.14 * Math.sin(W.tide * 12.566) + 0.25 * W.squall) * f;
    out.x = Math.sin(a) * k; out.z = Math.cos(a) * k; out.y = 0; return out;
  };

  // ---- the bed, in tiles, built as they are come near to -------------------------
  const TS = 96, TN = CBZ.studio.touchDevice ? 20 : 30, tiles = new Map(), queue = [];
  const sandMat = CBZ.waterCausticMaterial(new THREE.MeshLambertMaterial({ map: DW.tex.sand, vertexColors: true }));
  const rockMat = CBZ.waterCausticMaterial(new THREE.MeshLambertMaterial({ map: DW.tex.steel, vertexColors: true }));
  DW.mat.rock = rockMat;
  const kelpU = { value: 0 };
  const kelpMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  kelpMat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = kelpU;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n{ vec3 ip = instanceMatrix[3].xyz; float h = max(position.y, 0.0); float a = uT * 0.9 + ip.x * 0.21 + ip.z * 0.17; transformed.x += (sin(a) * 0.16 + sin(a * 2.3 + h) * 0.05) * h * h * 0.35; transformed.z += cos(a * 0.8 + h * 0.6) * 0.12 * h * h * 0.35; }");
  };
  kelpMat.customProgramCacheKey = () => "dw-kelp";
  // one plant: seven blades off one foot
  const kelpGeo = (() => {
    const m = new DW.Mold(), r = DW.rng("kelp");
    for (let b = 0; b < 7; b++) {
      const a = b / 7 * 6.283 + r() * 0.5, H = 1.1 + r() * 1.3, lean = 0.12 + r() * 0.3, w = 0.05 + r() * 0.05; let px = Math.cos(a) * 0.05, pz = Math.sin(a) * 0.05, py = -0.15;
      for (let s = 0; s < 5; s++) {
        const y1 = (s + 1) / 5 * H, q = (s + 1) / 5, x1 = Math.cos(a) * (0.05 + lean * q * q * H), z1 = Math.sin(a) * (0.05 + lean * q * q * H), w0 = w * (s === 0 ? 0.5 : 1), w1 = w * (s === 4 ? 0.12 : 1), ox = -Math.sin(a), oz = Math.cos(a), wob = (s % 2 ? 1 : -1) * 0.025;
        m.quad([px - ox * w0, py, pz - oz * w0], [px + ox * w0, py, pz + oz * w0], [x1 + ox * w1 + wob, y1, z1 + oz * w1], [x1 - ox * w1 + wob, y1, z1 - oz * w1], s < 2 ? 0x3a3f1c : 0x56602a, 0x6a7434);
        px = x1 + wob; pz = z1; py = y1;
      }
    }
    return m.geometry();
  })();
  const _c = new THREE.Color(), _c2 = new THREE.Color(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  function inWreck(x, z, pad) { for (const s of DW.SITES) if (Math.hypot(x - s.x, z - s.z) < s.len * 0.55 + pad) return true; return false; }
  function makeTile(ix, iz) {
    const x0 = ix * TS, z0 = iz * TS, n = TN + 1, st = TS / TN, g = new THREE.BufferGeometry();
    const P = new Float32Array(n * n * 3), N = new Float32Array(n * n * 3), U = new Float32Array(n * n * 2), C = new Float32Array(n * n * 3), H = new Float32Array((n + 2) * (n + 2));
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) H[(j + 1) * (n + 2) + i + 1] = bedY(x0 + i * st, z0 + j * st);
    let deep = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, h = (a, b) => H[(j + b + 1) * (n + 2) + i + a + 1], x = x0 + i * st, z = z0 + j * st, y = h(0, 0);
      let nx = h(-1, 0) - h(1, 0), ny = 2 * st, nz = h(0, -1) - h(0, 1); const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z; N[k * 3] = nx; N[k * 3 + 1] = ny; N[k * 3 + 2] = nz; U[k * 2] = x * 0.22; U[k * 2 + 1] = z * 0.22;
      const w = DW.noise(x / 9, z / 9, 29), rock = c01(sm(0.80, 0.55, ny) + sm(0.62, 0.8, DW.noise(x / 17, z / 17, 31)) * 0.7 * (y < -4 ? 1 : 0));
      _c.setHex(y > 0.4 ? 0xd8c79a : 0xcdbf98).lerp(_c2.setHex(0x9d9a80), sm(-10, -40, y)); _c.lerp(_c2.setHex(0x5c5a4a), rock); if (y > 1.6) _c.lerp(_c2.setHex(0x5f7a3a), sm(1.6, 2.6, y + (w - 0.5) * 1.2));
      const t = 0.84 + 0.3 * w; C[k * 3] = _c.r * t; C[k * 3 + 1] = _c.g * t; C[k * 3 + 2] = _c.b * t; deep = Math.min(deep, y);
    }
    const I = new Uint16Array(TN * TN * 6); let q = 0;
    for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) { const a = j * n + i; I[q++] = a; I[q++] = a + n; I[q++] = a + 1; I[q++] = a + 1; I[q++] = a + n; I[q++] = a + n + 1; }
    g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.BufferAttribute(U, 2)); g.setAttribute("color", new THREE.BufferAttribute(C, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere();
    const root = new THREE.Group(); root.name = "dw-bed"; const bed = new THREE.Mesh(g, sandMat); bed.receiveShadow = true; root.add(bed);
    // stones and coral heads, thicker where the bed is rough; weed where there is light for it
    const R = [], mold = new DW.Mold(), rnd = CBZ.seedStream("deadwater:tile" + ix + ":" + iz); let nr = 0;
    for (let k = 0; k < 26; k++) {
      const x = x0 + rnd() * TS, z = z0 + rnd() * TS, y = bedY(x, z), pick = rnd(), big = rnd();
      if (y > -2.2 || inWreck(x, z, 1) || pick > 0.25 + DW.noise(x / 17, z / 17, 31)) continue;
      const r = 0.35 + big * big * 2.1, hex = [0x6f6a58, 0x5d5b4e, 0x7a6f58][(big * 3) | 0];
      mold.lump(x, y + r * 0.12, z, r, r * (0.5 + rnd() * 0.35), r * (0.7 + rnd() * 0.5), hex, k * 7 + 3, r > 1.2 ? 2 : 1); nr++;
      if (r > 0.8) R.push({ x, y: y + r * 0.1, z, r: r * 0.92 });
      if (y > -34) for (let e = 0; e < 3; e++) { const a = rnd() * 6.28, rr = r * (0.3 + rnd() * 0.5), cr = 0.10 + rnd() * 0.22; mold.lump(x + Math.cos(a) * rr, y + r * 0.55, z + Math.sin(a) * rr, cr, cr * (0.8 + rnd() * 0.9), cr, [0xb5684a, 0xc99a4e, 0x9a6f86, 0x8c9a55][(rnd() * 4) | 0], k * 11 + e, 1); }
    }
    if (nr) { mold.age({ x: 0, y: 1, z: 0 }, { rust: 0.15, silt: 0.5 }); const m = mold.mesh(rockMat); m.castShadow = false; root.add(m); }
    if (deep > -40) {
      const L = []; for (let k = 0; k < 130; k++) { const x = x0 + rnd() * TS, z = z0 + rnd() * TS, y = bedY(x, z), s = 0.6 + rnd() * 0.9; if (y < -2.6 && y > -26 && !inWreck(x, z, 0) && DW.noise(x / 14, z / 14, 37) > 0.56) L.push([x, y, z, s, rnd() * 6.28]); }
      if (L.length) { const im = new THREE.InstancedMesh(kelpGeo, kelpMat, L.length); L.forEach((l, i) => { _m4.compose(_p.set(l[0], l[1], l[2]), _q.setFromEuler(_e.set(0, l[4], 0)), _s.set(l[3], l[3] * (l[1] > -14 ? 1.5 : 0.9), l[3])); im.setMatrixAt(i, _m4); }); im.computeBoundingSphere(); root.add(im); }
    }
    root.traverse((o) => { o.matrixAutoUpdate = false; }); scene.add(root);
    return { root, rocks: R, x: x0 + TS / 2, z: z0 + TS / 2 };
  }
  const RNG = 1100;
  function tileStep(force) {
    const e = CBZ.camera.position, under = DW.camUnder, reach = under ? 74 : 60, cx = Math.floor(e.x / TS), cz = Math.floor(e.z / TS);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const ix = cx + i, iz = cz + j, key = ix + "," + iz; if (Math.hypot((ix + 0.5) * TS, (iz + 0.5) * TS) > RNG || tiles.has(key)) continue;
      const nx = clamp(e.x, ix * TS, ix * TS + TS) - e.x, nz = clamp(e.z, iz * TS, iz * TS + TS) - e.z; if (nx * nx + nz * nz > (reach + 40) * (reach + 40)) continue;
      tiles.set(key, null); queue.push([ix, iz, key]);
    }
    let n = force ? 99 : 1; while (n-- > 0 && queue.length) { const q = queue.shift(); tiles.set(q[2], makeTile(q[0], q[1])); }
    tiles.forEach((t) => { if (!t) return; const nx = Math.max(0, Math.abs(e.x - t.x) - TS / 2), nz = Math.max(0, Math.abs(e.z - t.z) - TS / 2); t.root.visible = nx * nx + nz * nz < reach * reach; });
  }
  DW.tilesNow = () => tileStep(true);
  // the islet is in every picture from the boat, so its tiles stand all the time
  for (let j = -1; j <= 0; j++) for (let i = -1; i <= 0; i++) { const t = makeTile(i, j); t.root.visible = true; t.keep = true; tiles.set(i + "," + j, t); Object.defineProperty(t.root, "visible", { get: () => !DW.camUnder || Math.hypot(CBZ.camera.position.x, CBZ.camera.position.z) < 160, set() {} }); }
  // big stones push a swimmer aside
  DW.rockPush = function (p, r) {
    const t = tiles.get(Math.floor(p.x / TS) + "," + Math.floor(p.z / TS)); if (!t) return false; let hit = false;
    for (const k of t.rocks) { const dx = p.x - k.x, dy = p.y - k.y, dz = p.z - k.z, d = Math.hypot(dx, dy, dz), m = k.r + r; if (d < m && d > 1e-4) { const f = (m - d) / d; p.x += dx * f; p.y += dy * f; p.z += dz * f; hit = true; } }
    return hit;
  };

  // ---- the shared sea over it ---------------------------------------------------
  const field = CBZ.waterBakeField({ groundAt: bedY, seaY: 0, cx: 0, cz: 0, half: 300, size: 256 }); while (!field.step(50)) { /* small, and behind the title */ }
  const U = CBZ.waterCommonUniforms(); U.uSeaY.value = 0;
  const seaMat = CBZ.waterSeaMaterial({ kind: "city", uniforms: U, fieldTex: field.tex, fieldBounds: field.bounds, name: "dead-water-sea" });
  const sea = new THREE.Mesh(CBZ.waterBuildSeaGeometry(), seaMat);
  sea.name = "world-sea"; sea.renderOrder = -1; sea.frustumCulled = false; sea.updateMatrix(); sea.matrixAutoUpdate = false; sea.userData.waterSurface = true;
  scene.add(sea); CBZ.citySea = sea; CBZ.citySeaMaterial = seaMat; CBZ.citySeaUniforms = U; CBZ.waterSelfDrive(seaMat);

  /* ---- SILT: stirred bottom hangs in the water for a minute or two. A handful of
     clouds, each with a place, a size and how thick it is; the shared underwater
     look asks how thick it is at the lens and closes the view to match. */
  const clouds = [];
  DW.siltAdd = function (x, y, z, k) {
    for (const c of clouds) if (Math.hypot(c.x - x, (c.y - y) * 1.5, c.z - z) < c.r * 0.8) { c.k = Math.min(1.6, c.k + 0.10 * k); c.r = Math.min(7, c.r + 0.16 * k); return; }
    clouds.push({ x, y, z, r: 1.6 + 0.8 * k, k: 0.16 * k }); if (clouds.length > 14) clouds.shift();
  };
  DW.siltAt = function (x, y, z) { let s = 0; for (const c of clouds) { const d = Math.hypot(c.x - x, (c.y - y) * 1.4, c.z - z); if (d < c.r) s += c.k * (1 - (d / c.r) ** 2); } return Math.min(1, s); };
  DW.siltClear = () => { clouds.length = 0; };
  function siltStep(dt) {
    for (let i = clouds.length - 1; i >= 0; i--) { const c = clouds[i], cu = DW.current(c.x, c.y, c.z, _sc), q = DW.shelter ? DW.shelter(c.x, c.y, c.z) : 0; c.x += cu.x * dt * (1 - q); c.z += cu.z * dt * (1 - q); c.r += 0.03 * dt; c.k -= dt * (0.004 + 0.012 * (1 - q)) * (0.4 + c.k); if (c.k < 0.02) clouds.splice(i, 1); }
  }
  CBZ.waterTurbidAt = function (x, z, out) { const e = CBZ.camera.position, s = DW.siltAt(x, e.y, z); out = out || {}; out.turb = s > 0.12 ? Math.min(1, s * 1.15) : 0; out.u = 0; out.v = 0; return out; };

  // ---- the sky's day and the weather's temper -------------------------------------
  CBZ.DAY_SECONDS.deadwater = 1500;
  CBZ.dayPhase(0.33);
  const seedW = DW.rng("weather"); let bolt = 8;
  DW.weatherReset = function () { W.squall = W.want = 0; W.next = 420; W.wind = 6; W.t = 0; CBZ.dayPhase(0.33); CBZ.dayCount(0); };
  W.next = 420; W.want = 0;
  DW.night = () => c01(CBZ.nightAmount == null ? 0 : +CBZ.nightAmount);
  function skyStep(dt) {
    W.t += dt; W.tide = (CBZ.dayPhase() * 2 + 0.15) % 1; W.phase = CBZ.dayPhase(); W.day = CBZ.dayCount();
    CBZ.DAY_SECONDS.deadwater = W.phase > 0.55 && W.phase < 0.96 ? 900 : 1500;
    // a squall makes up over a couple of minutes, blows, and goes; how long until the next is drawn when one ends
    W.next -= dt; if (W.next <= 0) { if (W.want > 0) { W.want = 0; W.next = 300 + seedW() * 420; } else { W.want = 0.55 + seedW() * 0.45; W.next = 170 + seedW() * 120; } }
    W.squall += clamp(W.want - W.squall, -dt / 70, dt / 95);
    W.gust = DW.noise(W.t * 0.23, 5, 41) * 2 - 1; W.wind = 6 + W.squall * 12 + W.gust * (1 + 3.5 * W.squall);
    const a = 0.93 + 0.7 * (DW.noise(W.t * 0.004, 9, 43) - 0.5) + W.squall * 0.5; W.windX = Math.sin(a); W.windZ = Math.cos(a); W.rain = sm(0.35, 0.8, W.squall);
    CBZ.weatherDrive({ rain: W.rain, deck: sm(0.08, 0.6, W.squall), wind: W.wind, windDir: { x: W.windX, z: W.windZ }, fog: 0.4 * W.squall, fogColor: 0x77838a, lightning: 0 }, 1.5);
    if (W.squall > 0.6) { bolt -= dt; if (bolt < 0) { bolt = 6 + Math.random() * 16; if (CBZ.weatherStrobe) { try { CBZ.weatherStrobe(0.8); } catch (e) {} } const k = 0.2 + Math.random() * 0.4; setTimeout(() => DW.snd.thunder(k), 700 + Math.random() * 2600); } }
  }

  // wind and sea in the ears, rain on the water
  let vWind = null, vRain = null, vDeep = null;
  function voices() {
    if (!DW.snd.on) return; if (!vWind) { vWind = DW.snd.held({ bus: "air", f: 380, q: 0.5 }); vRain = DW.snd.held({ bus: "air", f: 3200, q: 0.4 }); vDeep = DW.snd.held({ bus: "wet", f: 120, q: 0.6, type: "lowpass" }); if (!vWind) return; }
    vWind.set(300 + W.wind * 26, 0.02 + 0.006 * W.wind + 0.02 * Math.max(0, W.gust)); vRain.set(3000, 0.10 * W.rain); vDeep.set(110, DW.camUnder ? 0.10 : 0);
  }

  DW.seaStep = function (dt) {
    kelpU.value = CBZ.waterClock() % 6283; skyStep(dt); siltStep(dt); tileStep(false); voices();
    const e = CBZ.camera.position; DW.camUnder = e.y < surfY(e.x, e.z);
    DW.snd.under(DW.camUnder ? 1 : 0);
    const f = scene.fog; if (f) { DW.puffU.uFog.value.set(f.near, f.far); }
    if (!DW.camUnder && f) { f.near = 90 - 60 * W.squall; f.far = 1500 - 1050 * W.squall; }
    const L = 0.10 + 0.9 * c01(CBZ.dayness == null ? 1 : CBZ.dayness), dep = DW.camUnder ? Math.exp(Math.min(0, e.y) * 0.035) : 1; DW.puffU.uAmb.value.setRGB(0.62 * L * dep, 0.7 * L * dep, 0.74 * L * dep);
    DW.light = L * dep;
  };
});
