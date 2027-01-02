/* ============================================================
   src/world/water_spec.js — THE ONE WATER.

   What the sea is, written once and read by everything:

   1. THE WAVE FIELD. A Gerstner spectrum: two long swell rows from their own
      bearing, eight wind-sea bands (2-120 m, three fixed bearings each) and
      four capillary rows that exist only per pixel. The live wind sets every
      row's amplitude through a Pierson-Moskowitz envelope (peak ~0.88 U^2,
      Hs ~0.13 U^2/g, fetch-capped at 120 m / 4 m), and the water column under
      a point (the baked shore field) shoals each row to the shore. The SAME
      rows and the same live amplitudes drive the vertex displacement, the
      per-pixel analytic normal and the CPU twin (CBZ.waterWaveHeight / Slope
      / OrbitalAt / SurfaceAt), so every hull rides the crest that is drawn.
   2. THE OPTICS. cbzWaterShade(): one function every water surface ends in.
      Schlick Fresnel (F0 0.02) on the true normal, the dome's own sky in the
      reflected ray, Beer-Lambert body colour from the water column lit by the
      scene's lights, one GGX sun/moon lobe whose width is the slope variance
      the pixel cannot resolve, a crest glow, and one foam look.
   3. Materials, geometry, the shore field, entry rings, the tsunami face.

   Everything is closed-form on the shared clock; no Math.random anywhere.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const THREE = window.THREE;
  if (!THREE) return;

  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});

  // Flags other files read. WATER_V2 is the master switch the sibling water
  // files (buoyancy, wakes, underwater) gate on.
  if (CFG.WATER_V2 == null) CFG.WATER_V2 = true;
  if (CFG.WATER_UNDERWATER == null) CFG.WATER_UNDERWATER = true;
  if (CFG.WATER_BUOYANCY == null) CFG.WATER_BUOYANCY = true;
  if (CFG.WATER_WAKE_FX == null) CFG.WATER_WAKE_FX = true;
  if (CFG.WATER_ENTRY_PHYSICS == null) CFG.WATER_ENTRY_PHYSICS = true;
  function entryPhysicsOn() { return CFG.WATER_ENTRY_PHYSICS !== false && CFG.WATER_V2 !== false; }
  CBZ.waterEntryPhysicsOn = entryPhysicsOn;
  // The sea is alpha-blended over the seabed geometry under it; its alpha is
  // the light that crosses the surface and the water column (cbzWaterShade).
  if (CFG.SEA_TRANSLUCENT == null) CFG.SEA_TRANSLUCENT = true;
  function translucentOn() { return CFG.SEA_TRANSLUCENT !== false && CFG.WATER_V2 !== false; }
  CBZ.seaTranslucentOn = translucentOn;
  // Past this window the sheet is opaque (no seabed is drawn that far out).
  const CLARITY_NEAR = 25, CLARITY_FAR = 60;   // m from the eye: nothing past it is seen through
  const VEIL_K = 0.115;      // the veil's extinction per metre (green channel of the body model)

  // ============================================================
  //  1. THE WAVE SPECTRUM
  // ============================================================
  /* Two parts, split where the mesh stops carrying waves:
     ROWS (6-150 m): Gerstner rows the vertices displace and the CPU twin
       evaluates. Two swell rows from their own bearing; five wind bands
       (120 down to 6 m), each spread over five directions -60..+60 degrees
       about the wind with a cos^2s weight and its own irrational wavelength
       jitter, so the sum is short-crested (a crest runs a few wavelengths and
       ends) rather than a set of ruled lines. The wind rows turn with a slow
       (60 s) bearing.
     DETAIL (under ~5 m): a noise height field per pixel (cbzDetail): four
       octaves of value noise around 2 / 0.8 / 0.3 / 0.12 m in two layers
       drifting different ways with the wind, gust-modulated, its amplitude
       the short-wave share of the same spectrum; each octave fades into
       roughness as the pixel's footprint outgrows it. */
  const G_ACC = 9.81, TAU = Math.PI * 2, GOLD = 2.39996323;
  const GRP_SWELL = 0, GRP_WIND = 1;
  const WIND_BANDS = 5, BAND_DIRS = 5, SPREAD = Math.PI / 3;
  const LAM_MAX = 120, LAM_MIN = 6;
  const SWELL_DIR = Math.atan2(0.8, 0.6);     // the far-storm swell's travel bearing
  const SWELL_AMP = [0.08, 0.06];             // m: a low long swell under any wind
  const SHORE_AMP = 0.42;                     // m: the summed amplitude allowed at the waterline
  const SEA_BREEZE = 6.0;                     // m/s: the open sea is never calmer than this
  const INLAND_CALM = 0.26, RIVER_CALM = 0.15, HARBOUR_CALM = 0.35;
  const Q_MAX = 0.85;                         // crest sharpening: trochoidal, never a cusp
  CBZ.WATER_INLAND_CALM = INLAND_CALM;
  CBZ.WATER_SWELL_AMP = SHORE_AMP;
  const BAND_R = Math.pow(LAM_MIN / LAM_MAX, 1 / (WIND_BANDS - 1));
  function bandLam(b) { return LAM_MAX * Math.pow(BAND_R, b); }
  // the detail octaves: noise cell (m); a feature spans ~2 cells
  const DETAIL_CELL = [1.0, 0.4, 0.15, 0.06];
  const DETAIL_LAYERS = [2, 2, 2, 1];
  // row: [dirX, dirZ, k, omega, phase, lambda, group, shoalDepth, band, relAngle]
  // shoalDepth: the water depth (m) at which a row reaches full height; long
  // rows feel the bottom first. dirX/dirZ of wind rows follow the wind.
  const WAVES = [];
  (function buildSpectrum() {
    const push = function (lam, th, grp, band, rel) {
      const k = TAU / lam;
      const h = Math.max(3.5, Math.min(12, 0.1 * lam + 3));
      WAVES.push([Math.cos(th), Math.sin(th), k, Math.sqrt(G_ACC * k), 0, lam, grp, h, band, rel]);
    };
    push(150, SWELL_DIR - 0.10, GRP_SWELL, -1, 0);
    push(105, SWELL_DIR + 0.16, GRP_SWELL, -1, 0);
    for (let b = 0; b < WIND_BANDS; b++) {
      for (let j = 0; j < BAND_DIRS; j++) {
        const rel = (j / (BAND_DIRS - 1) - 0.5) * 2 * SPREAD + ((b * GOLD) % 1 - 0.5) * 0.18;
        const jit = 1 + 0.17 * (((j * 0.6180339887 + b * 0.4142135624) % 1) - 0.5);
        push(bandLam(b) * jit, rel, GRP_WIND, b, rel);
      }
    }
    WAVES.sort(function (a, b) { return b[5] - a[5]; });
    for (let i = 0; i < WAVES.length; i++) WAVES[i][4] = ((i * 0.618034) % 1) * TAU;
  })();
  const N_WAVES = WAVES.length;                                   // 27 (CPU surfaceEval unchanged)
  const N_GEO = N_WAVES;
  const N_PACK = Math.ceil(N_WAVES / 4);
  const LOW_WATER = !!(CBZ.isMobileDevice || (CBZ.qualityLevel != null && CBZ.qualityLevel <= 1));
  const N_FRAG_WAVES = LOW_WATER ? Math.min(12, N_WAVES) : N_WAVES;
  const N_DETAIL_OCT = LOW_WATER ? 2 : 4;
  CBZ.WATER_WAVES = WAVES;

  // ---- live state, shared by reference with every material ----
  const rowA = new Float32Array(N_PACK * 4);   // m, per row, before a surface's multipliers
  const rowTail = new Float32Array(N_PACK * 4);// slope variance of rows i..end (unresolved tail)
  const rowK = new Float32Array(N_WAVES * 4);  // kx, kz, omega, phase (the wind rows turn)
  const rowDirX = new Float32Array(N_GEO);     // precomputed r[0] * r[2] for CPU evalSum
  const rowDirZ = new Float32Array(N_GEO);     // precomputed r[1] * r[2] for CPU evalSum
  const waveCtl = new THREE.Vector4(Q_MAX, 0.05, 0.5, 0);   // x Gerstner Q, y mesh spacing per metre, z mesh spacing floor
  const waveSum = new THREE.Vector2(0.14, 0.3);         // summed amplitude: swell rows, wind rows
  const waveRough = new THREE.Vector4(0.01, 0, 6, 0);   // x base unresolved slope variance, y whitecap 0..1, z wind m/s
  const detailAmp = new THREE.Vector4(0, 0, 0, 0);      // per detail octave: noise amplitude (m)
  const detailVar = new THREE.Vector4(0, 0, 0, 0);      // per detail octave: its slope variance
  let arenaMulMax = 1;                                   // the roughest multiplier a surface asked for (Q budget)

  // ---- the wind: weather.js's vector, eased so the sea builds and dies ----
  const WIND = { x: 0.882, z: 0.471, speed: SEA_BREEZE, w01: 0.5, q: Q_MAX, hs: 0, lamP: 0, cap01: 0, mss: 0, stamp: -1, t: -1 };
  const windDirShade = new THREE.Vector2(0.882, 0.471);   // the slow bearing the wind rows and foam follow
  const _wt = { x: 1, z: 0, speed: 0 };
  function windTarget(out) {
    let x = 0.882, z = 0.471, sp = 0;
    if (typeof CBZ.weatherWind === "function") {
      try {
        const w = CBZ.weatherWind();
        if (w && Number.isFinite(w.x) && Number.isFinite(w.z) && (w.x * w.x + w.z * w.z) > 1e-6) {
          x = w.x; z = w.z; sp = Number.isFinite(+w.speed) ? +w.speed : 0;
        }
      } catch (e) {}
    } else if (CBZ.world && CBZ.world.wind && Number.isFinite(CBZ.world.wind.x)) {
      x = CBZ.world.wind.x; z = CBZ.world.wind.z; sp = +CBZ.world.wind.speed || 0;
    }
    const m = Math.hypot(x, z) || 1;
    out.x = x / m; out.z = z / m; out.speed = Math.max(SEA_BREEZE, sp);
    return out;
  }
  function smooth(e0, e1, x) { let t = (x - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  // PM energy (relative) in a band of geometric width around wavelength lam
  function pmBand(lam, wp) {
    const w = Math.sqrt(TAU * G_ACC / lam);
    return Math.pow(w, -4) * Math.exp(-1.25 * Math.pow(wp / w, 4));
  }
  const _bandE = new Float64Array(WIND_BANDS), _bandW = new Float64Array(WIND_BANDS);

  // The spectrum for the live wind: per-row amplitudes and directions, the Q
  // that keeps the Gerstner sum from looping, the detail field's amplitudes,
  // and the slope variance nothing resolves.
  function computeSpectrum() {
    const U = WIND.speed;
    const lamP = Math.min(0.88 * U * U, LAM_MAX);
    const wp = Math.sqrt(TAU * G_ACC / lamP);
    const hs = Math.min(4, 0.6 * 0.21 * U * U / G_ACC);
    // the bands the rows carry, and the virtual bands below them the detail carries
    let sum = 0, shortVar = 0;
    for (let b = 0; b < WIND_BANDS; b++) { _bandE[b] = pmBand(bandLam(b), wp); sum += _bandE[b]; _bandW[b] = 0; }
    const shortE = [];
    for (let b = WIND_BANDS; b < WIND_BANDS + 4; b++) { const e = pmBand(bandLam(b), wp); shortE.push(e); sum += e; }
    const sc = sum > 0 ? (hs / 4) * (hs / 4) / sum : 0;
    for (let q = 0; q < shortE.length; q++) { const k = TAU / bandLam(WIND_BANDS + q); shortVar += k * k * shortE[q] * sc; }
    // spreading: cos^2s(theta/2) about the wind, narrower in a stronger wind
    const s2 = 2 * (3 + 3 * Math.min(1, U / 20));
    const bx = windDirShade.x, bz = windDirShade.y, ba = Math.atan2(bz, bx);
    for (let i = 0; i < N_WAVES; i++) {
      const r = WAVES[i];
      if (r[6] === GRP_WIND) { const a = ba + r[9]; r[0] = Math.cos(a); r[1] = Math.sin(a); _bandW[r[8]] += Math.pow(Math.cos(r[9] * 0.5), s2); }
    }
    let res = 0, sS = 0, sW = 0;
    for (let i = 0; i < N_WAVES; i++) {
      const r = WAVES[i];
      let a;
      if (r[6] === GRP_SWELL) { a = r[5] > 120 ? SWELL_AMP[0] : SWELL_AMP[1]; sS += a; }
      else {
        const w = Math.pow(Math.cos(r[9] * 0.5), s2), wb = _bandW[r[8]];
        a = wb > 1e-9 ? Math.sqrt(2 * _bandE[r[8]] * sc * w / wb) : 0;
        sW += a;
      }
      rowA[i] = a;
      const kx = r[0] * r[2], kz = r[1] * r[2];
      rowK[i * 4] = kx; rowK[i * 4 + 1] = kz; rowK[i * 4 + 2] = r[3]; rowK[i * 4 + 3] = r[4];
      if (i < N_GEO) { rowDirX[i] = kx; rowDirZ[i] = kz; }
      res += 0.5 * (r[2] * a) * (r[2] * a);
    }
    // Cox-Munk: the total mean-square slope of a wind sea. What the rows do
    // not carry goes to the detail field (the short gravity waves the
    // spectrum puts there, and half of what is left) and to roughness.
    const cm = 0.003 + 0.00512 * U;
    const un = Math.max(0, cm - res - shortVar);
    const detTot = shortVar + 0.5 * un;
    for (let o = 0; o < 4; o++) {
      const S = detTot * (o < 2 ? 0.3 : 0.2);
      detailVar.setComponent(o, S);
      detailAmp.setComponent(o, DETAIL_CELL[o] * Math.sqrt(S / (0.373 * DETAIL_LAYERS[o])));
    }
    let tail = 0;
    for (let i = N_WAVES - 1; i >= 0; i--) {
      const ka = WAVES[i][2] * rowA[i];
      tail += 0.5 * ka * ka;
      rowTail[i] = tail;
    }
    // Q: sum(Q k a) < 0.9 at the roughest multiplier any surface uses
    let steep = 0;
    for (let i = 0; i < N_GEO; i++) steep += WAVES[i][2] * rowA[i];
    steep *= Math.max(1, arenaMulMax);
    WIND.q = Math.min(Q_MAX, 0.9 / Math.max(1e-6, steep));
    waveCtl.x = WIND.q;
    waveSum.set(sS, sW);
    let m0 = 0;
    for (let i = 0; i < N_GEO; i++) m0 += 0.5 * rowA[i] * rowA[i];
    WIND.hs = 4 * Math.sqrt(m0);
    WIND.lamP = lamP;
    // whitecap cover (Monahan ~U^3.41), as 0..1 of a gale's
    WIND.cap01 = Math.min(1, 3.84e-6 * Math.pow(U, 3.41) / 0.1) * smooth(5.5, 7.5, U);
    WIND.mss = cm;
    waveRough.set(0.5 * un + 0.0006, WIND.cap01, U, 0);
  }

  let _specT = -1e9, _specSpd = -1, _specDx = 0, _specDz = 0;
  function windTick() {
    const tNow = (typeof performance !== "undefined" ? performance.now() : Date.now()) * 0.001;
    const stamp = CBZ.now || Math.floor(tNow * 120);
    if (stamp === WIND.stamp) return WIND;
    const dt = WIND.t < 0 ? 1e3 : Math.min(2, Math.max(0, tNow - WIND.t));
    WIND.t = tNow; WIND.stamp = stamp;
    windTarget(_wt);
    // the bearing turns over ~25 s, the sea state builds over ~12 s
    const kd = 1 - Math.exp(-dt / 25), ks = 1 - Math.exp(-dt / 12), kv = 1 - Math.exp(-dt / 60);
    let nx = WIND.x + (_wt.x - WIND.x) * kd, nz = WIND.z + (_wt.z - WIND.z) * kd;
    const nm = Math.hypot(nx, nz);
    if (nm < 1e-3) { nx = _wt.x; nz = _wt.z; } else { nx /= nm; nz /= nm; }
    WIND.x = nx; WIND.z = nz;
    let sx = windDirShade.x + (nx - windDirShade.x) * kv, sz = windDirShade.y + (nz - windDirShade.y) * kv;
    const sm = Math.hypot(sx, sz);
    if (sm < 1e-3) { sx = nx; sz = nz; } else { sx /= sm; sz /= sm; }
    windDirShade.set(sx, sz);
    WIND.speed += (_wt.speed - WIND.speed) * ks;
    WIND.w01 = Math.max(0, Math.min(1, WIND.speed / 24));
    const dirDot = sx * _specDx + sz * _specDz;
    if (Math.abs(WIND.speed - _specSpd) > 0.02 || dirDot < 0.9999 || tNow - _specT >= 0.25) {
      _specT = tNow; _specSpd = WIND.speed; _specDx = sx; _specDz = sz;
      computeSpectrum();
    }
    tierCtl();
    return WIND;
  }
  CBZ.waterWind = function () { return windTick(); };

  // What builder-side physics wants to know about the sea, in one record.
  const _ss = { hs: 0, peakLen: 0, wind: 0, windDir: { x: 1, z: 0 }, cap01: 0 };
  CBZ.waterSeaState = function () {
    windTick();
    _ss.hs = WIND.hs; _ss.peakLen = WIND.lamP; _ss.wind = WIND.speed;
    _ss.windDir.x = WIND.x; _ss.windDir.z = WIND.z; _ss.cap01 = WIND.cap01;
    return _ss;
  };

  // ---- shared clock (the SIM clock once a match runs; wall time on a title)
  CBZ.waterClock = function () {
    const g = CBZ.game;
    const sim = CBZ.now;
    if (g && g.state !== "title" && Number.isFinite(sim) && sim > 0) return (sim * 0.001) % 3600;
    const ms = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    return (ms * 0.001) % 3600;
  };

  // ---- registered inland bodies (lakes): calm water, CPU and GPU ----------
  const MAX_INLAND = 4;
  CBZ.WATER_MAX_INLAND = MAX_INLAND;
  const SEA_LAMPS = 6;
  CBZ.WATER_SEA_LAMPS = SEA_LAMPS;
  let inlandRecs = [], inlandAll = [];
  const inlandVecs = [];
  for (let i = 0; i < MAX_INLAND; i++) inlandVecs.push(new THREE.Vector4(1e6, 1e6, 1.0, 0.0));
  function lakeOn() { return CFG.WATER_V2 !== false; }
  /* A LAKE IS ROUND, OR NEARLY. Whatever was filed as a body of water used to become a circle of half its longest side:
     the strip of quay by the Commerce Annex, 22 m by 208, lay as a lake of a hundred metres' radius over the whole
     harbour canal and made glass of it, which at a flat angle is a mirror of the white haze on the horizon (from the
     quay the water was a strip of snow; page, 2026-12-23). Quays, berths and rivers are not lakes. */
  CBZ.waterSyncInlandBodies = function (city) {
    inlandAll = [];
    const list = (city && city.waterBodies) || (CBZ.city && CBZ.city.arena && CBZ.city.arena.waterBodies) || [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (!b || b.berth || b.pts) continue;
      let cx, cz, r;
      if (b.kind === "circle") { cx = +b.cx; cz = +b.cz; r = +b.r; }
      else if (b.minX != null) {
        const w = +b.maxX - +b.minX, d = +b.maxZ - +b.minZ; if (!(Math.max(w, d) < 1.8 * Math.min(w, d))) continue;
        cx = (+b.minX + +b.maxX) / 2; cz = (+b.minZ + +b.maxZ) / 2; r = Math.max(w, d) / 2;
      } else continue;
      if (!Number.isFinite(cx) || !Number.isFinite(cz) || !(r > 0)) continue;
      inlandAll.push({ cx: cx, cz: cz, r: r, d: 0 });
    }
    inlandPick();
    return inlandVecs;
  };
  // the shader has room for four: the nearest to the eye (they were the first four of the whole country)
  function inlandPick() {
    const c = CBZ.camera && CBZ.camera.position;
    if (inlandAll.length > MAX_INLAND && c) { for (const b of inlandAll) b.d = Math.hypot(b.cx - c.x, b.cz - c.z) - b.r; inlandAll.sort(function (a, b) { return a.d - b.d; }); }
    inlandRecs = inlandAll.slice(0, MAX_INLAND);
    const lw = lakeOn() ? 1.0 : 0.0;
    for (let i = 0; i < MAX_INLAND; i++) {
      const rec = inlandRecs[i];
      if (rec) inlandVecs[i].set(rec.cx, rec.cz, rec.r, lw);
      else inlandVecs[i].set(1e6, 1e6, 1.0, 0.0);
    }
  }
  CBZ.waterInlandVectors = function () { return inlandVecs; };
  // 1 deep inside a registered lake, 0 on open sea (cbzInlandFactor's twin)
  function inlandAt(x, z) {
    if (!lakeOn()) return 0;
    let f = 0;
    for (let i = 0; i < inlandAll.length; i++) {
      const b = inlandAll[i];
      const dx = x - b.cx, dz = z - b.cz, c = b.r * 1.15, dd = dx * dx + dz * dz;
      if (dd >= c * c) continue;
      const v = 1 - smooth(b.r * 0.55, c, Math.sqrt(dd));
      if (v > f) f = v;
    }
    return f;
  }
  CBZ.waterInlandFactorAt = inlandAt;

  // ---- THE SHORE FIELD, READ ON THE CPU -----------------------------------
  // Every sea's baked field (RGBA8): R land ramp (the cut), G = 1 - depth/2.4,
  // B = depth/30, A = surf exposure. The CPU reads the very bytes the GPU
  // samples, bilinearly, so the shoaling a hull feels is the shoaling drawn.
  // cityGeo: the city's field (set when its sea is built); arenaGeo: the
  // island sea's (set by waterSetField / cleared by waterClearField).
  let cityGeo = null, arenaGeo = null;
  function geoFrom(tex, b) {
    const im = tex && tex.image;
    if (!im || !im.data || !(im.width > 1) || !b) return null;
    return { data: im.data, w: im.width, h: im.height, x0: b.x, z0: b.y, x1: b.z, z1: b.w };
  }
  /* WHAT IS ENCLOSED. The field's A carries two things, one above the other: 0 .. 1/4 how far a place is from being a
     harbour (0: land close by on both sides; the shader's `still`), 1/4 .. 1 how open it lies to the surf, as it was.
     A alone, the surf's measure, was taken for both at first: it reads the shore function as a distance and only within
     forty metres of the shore, so in Frontier it fell in patches and in a band along the beaches, and the shallows of
     Lantern Key had a dark straight edge. So a harbour is looked for by itself, on the picture of land and water: sixteen
     ways out from each square of water near land. Between two quays only the two along the canal are long; on any coast
     half of them are, in the corner of a bay a quarter. It has to be a hundred and fifty metres long, and runs out over four squares, never at a line.
     sgn: the shore function at each square, + land; tx, tz: a square's size. Returns 1 enclosed .. 0 open. */
  CBZ.waterEnclosed = function (sgn, MS, tx, tz) {
    const enc = new Float32Array(MS * MS), st = Math.min(tx, tz) * 0.5, near = [];
    const land = function (ix, iz) { return sgn[(iz < 0 ? 0 : iz >= MS ? MS - 1 : iz) * MS + (ix < 0 ? 0 : ix >= MS ? MS - 1 : ix)] >= 0; };
    for (let z = 0; z < MS; z++) for (let x = 0; x < MS; x++) {
      const i = z * MS + x; if (sgn[i] >= 0) continue;
      let by = false; for (let b = -2; b <= 2 && !by; b++) for (let a = -2; a <= 2; a++) if (land(x + a, z + b)) { by = true; break; }
      if (!by) continue;
      let open = 0;
      for (let k = 0; k < 16; k++) {
        const ca = Math.cos(k * Math.PI / 8) / tx, sa = Math.sin(k * Math.PI / 8) / tz; let free = 300;
        for (let d = st; d < 300; d += st) if (land(Math.round(x + ca * d), Math.round(z + sa * d))) { free = d; break; }
        open += smooth(140, 230, free);
      }
      enc[i] = 1 - smooth(0.16, 0.27, open / 16); if (enc[i] > 0) near.push(i);
    }
    // a harbour has a length: a nook of the shore under a hundred and fifty metres is none, and a trace is none
    const done = new Uint8Array(MS * MS), keep = [];
    for (const c0 of near) {
      if (done[c0] || enc[c0] < 0.3) continue; const q = [c0]; done[c0] = 1; let x0 = MS, x1 = 0, z0 = MS, z1 = 0;
      for (let h = 0; h < q.length; h++) { const x = q[h] % MS, z = q[h] / MS | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const i = (z + b) * MS + x + a; if (x + a < 0 || x + a >= MS || i < 0 || i >= done.length || done[i] || enc[i] < 0.3) continue; done[i] = 1; q.push(i); } }
      if (Math.max((x1 - x0 + 1) * tx, (z1 - z0 + 1) * tz) >= 150) for (const i of q) keep.push(i);
    }
    const raw = enc.slice(); enc.fill(0); near.length = 0;
    for (const i of keep) { enc[i] = raw[i]; near.push(i); }
    if (!near.length) return enc;
    // even within (the best of a square and its neighbours), soft at its ends (over water only: a canal one square wide keeps all of
    // it), then onto the land beside it, which the picture blends in
    let from = enc;
    for (let pass = 0; pass < 4; pass++) {
      const to = new Float32Array(MS * MS), best = pass === 0, last = pass === 3, seen = new Set();
      for (const c of near) for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) {
        const x = c % MS + a, z = (c / MS | 0) + b, i = z * MS + x; if (x < 0 || z < 0 || x >= MS || z >= MS || seen.has(i)) continue; seen.add(i);
        const dry = sgn[i] >= 0; if (dry !== last) { to[i] = from[i]; continue; }
        let n = 0, s = 0, m = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const p = x + u, q = z + v; if (p < 0 || q < 0 || p >= MS || q >= MS || sgn[q * MS + p] >= 0) continue; n++; s += from[q * MS + p]; m = Math.max(m, from[q * MS + p]); }
        to[i] = best ? m : n ? s / n : 0;
      }
      from = to;
    }
    // (and a rim of next to nothing round it: A goes up to 1/4 there, and only one square on to the surf's part, so that the last
    // of the harbour runs out over a whole square and not in the first metres of the next)
    const all = []; for (let i = 0; i < from.length; i++) if (from[i] > 0) all.push(i);
    for (const c of all) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = c % MS + a, i = c + b * MS + a; if (x >= 0 && x < MS && i >= 0 && i < from.length && !(from[i] > 0)) from[i] = 1e-6; }
    return from;
  };
  CBZ.waterShoreA = function (surf, enclosed) { return enclosed > 0 ? 0.25 * (1 - enclosed) : 0.25 + 0.75 * surf; };
  let _still = 0;                          // of the last fieldDepth: 0 the open sea .. 1 between two quays
  function fieldDepth(G, x, z) {
    _still = 0;
    if (!G) return 30;
    const u = (x - G.x0) / Math.max(1, G.x1 - G.x0), v = (z - G.z0) / Math.max(1, G.z1 - G.z0);
    if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return 30;
    const fx = u * G.w - 0.5, fz = v * G.h - 0.5;
    let ix = Math.floor(fx), iz = Math.floor(fz);
    const tx = fx - ix, tz = fz - iz;
    const x0 = ix < 0 ? 0 : ix > G.w - 1 ? G.w - 1 : ix, x1 = ix + 1 < 0 ? 0 : ix + 1 > G.w - 1 ? G.w - 1 : ix + 1;
    const z0 = iz < 0 ? 0 : iz > G.h - 1 ? G.h - 1 : iz, z1 = iz + 1 < 0 ? 0 : iz + 1 > G.h - 1 ? G.h - 1 : iz + 1;
    const d = G.data;
    const a = (z0 * G.w + x0) * 4, b = (z0 * G.w + x1) * 4, c = (z1 * G.w + x0) * 4, e = (z1 * G.w + x1) * 4;
    const g = ((d[a + 1] * (1 - tx) + d[b + 1] * tx) * (1 - tz) + (d[c + 1] * (1 - tx) + d[e + 1] * tx) * tz) / 255;
    const bl = ((d[a + 2] * (1 - tx) + d[b + 2] * tx) * (1 - tz) + (d[c + 2] * (1 - tx) + d[e + 2] * tx) * tz) / 255;
    _still = Math.max(0, 1 - ((d[a + 3] * (1 - tx) + d[b + 3] * tx) * (1 - tz) + (d[c + 3] * (1 - tx) + d[e + 3] * tx) * tz) / 63.75);
    const k = Math.min(1, Math.min(u, 1 - u, v, 1 - v) / 0.03), dep = Math.max(bl * 30, (1 - g) * 2.4);
    return k < 1 && dep > 0.8 ? 30 + (dep - 30) * k * k * (3 - 2 * k) : dep;
  }
  CBZ.waterFieldDepthAt = function (x, z, arena) { return fieldDepth(arena ? arenaGeo : cityGeo, x, z); };

  // ---- sea level and the one way to move it (storm tide, tsunami) ---------
  const SEA_Y_FALLBACK = -0.48;
  const SHORE_CUT_PER_M = 0.5, SHORE_CUT_MAX = 3.8;       // metres inland the sheet's edge moves for a metre of surge, and the most of it
  function shoreCutM(up) { return Math.min(SHORE_CUT_MAX, Math.max(0, up) * SHORE_CUT_PER_M); }
  let _surge = 0;
  function seaY() { return (CBZ.SEA_Y != null ? CBZ.SEA_Y : SEA_Y_FALLBACK) + _surge; }
  CBZ.waterSeaY = seaY;
  CBZ.waterSurge = function () { return _surge; };
  CBZ.waterSurgeSet = function (m) {
    _surge = Number.isFinite(+m) ? +m : 0;
    return _surge;
  };

  /* ---- ENTRY RINGS: what a body, a boat or a meteor does to the sea --------
     Each slot is a splash: (x, z, t0, amplitude) and (source radius, k0,
     life, serial). Two parts, closed-form, CPU and GPU identical:
       the CAVITY, a dent the size of the source that fills in ~sqrt(R/g);
       the RING, the deep-water dispersion of the splash: at radius r and age
       t the wave present is the one whose GROUP speed carries it there,
       k = g t^2 / 4 r^2, phase g t^2 / 4 r. Long waves lead, short ones
       trail, the packet centre runs out at the group speed of k0 and widens
       as it goes; amplitude falls as 1/sqrt(r) and with age, and is capped at
       a steepness of k a = 0.28 so even a metres-high meteor ring is a wave.
     The leading crest of a steep ring breaks white (the 4th component). */
  const MAX_SURFACE_IMPULSES = 8;
  const surfaceImpulses = [], surfaceImpulseShapes = [];
  for (let i = 0; i < MAX_SURFACE_IMPULSES; i++) {
    surfaceImpulses.push(new THREE.Vector4(0, 0, -1e6, 0));
    surfaceImpulseShapes.push(new THREE.Vector4(1, 1, 1, 0));
  }
  let surfaceImpulseSerial = 0;
  let lastSurfaceImpulse = null;
  const _surfaceImpulseSample = { h: 0, x: 0, z: 0, foam: 0 };
  // res: the resolution (m) the caller can carry: rings shorter than ~3x it fade
  function sampleSurfaceImpulses(x, z, t, res, out) {
    out = out || _surfaceImpulseSample;
    out.h = 0; out.x = 0; out.z = 0; out.foam = 0;
    if (!entryPhysicsOn()) return out;
    for (let i = 0; i < MAX_SURFACE_IMPULSES; i++) {
      const q = surfaceImpulses[i], sh = surfaceImpulseShapes[i];
      const age = t - q.z, life = sh.z;
      if (!(q.w > 0) || age < 0 || age >= life) continue;
      const dx = x - q.x, dz = z - q.y;
      const r = Math.sqrt(dx * dx + dz * dz);
      const Rs = sh.x, k0 = sh.y;
      const tau = 0.9 * Math.sqrt(Rs / G_ACC) + 0.12;
      const fill = Math.exp(-age / tau);
      const core = -q.w * Math.exp(-r * r / (Rs * Rs)) * fill;
      let dHdr = core * (-2 * r / (Rs * Rs));
      const re = r + 0.5 * Rs;
      const th = G_ACC * age * age / (4 * re);
      const kl = th / re;
      const u = (kl / k0 - 1) / 0.5;
      const lamL = TAU / Math.max(kl, 1e-4);
      const env = Math.exp(-u * u) * smooth(2.5 * res, 4 * res, lamL);
      const A = Math.min(q.w, 0.28 / k0) * Math.sqrt(Rs / (Rs + r)) * Math.exp(-age / life) * (1 - fill);
      const c = Math.cos(th), s = Math.sin(th);
      const ring = A * env * c;
      dHdr += A * env * s * kl;
      out.h += core + ring;
      if (r > 1e-5) { const k = dHdr / r; out.x += dx * k; out.z += dz * k; }
      const steep = A * env * kl;
      // the splash rim, and only the first crests near the source break: partial
      // cover, so the one foam look tears it into patches (never a ruled ring)
      const rim = Math.exp(-((r - Rs) / (0.5 * Rs)) * ((r - Rs) / (0.5 * Rs))) * fill * Math.min(1, q.w * 4) * 0.75;
      out.foam = Math.max(out.foam, Math.max(smooth(0.14, 0.28, steep) * smooth(0.3, 0.9, c) * (1 - smooth(1.2 * Rs, 3 * Rs, r)) * 0.7, rim));
    }
    return out;
  }
  // spec: { amplitude m, radius m (the source), wavelength m?, life s? }
  CBZ.waterSurfaceImpulse = function (x, z, spec) {
    if (!entryPhysicsOn()) return false;
    x = +x; z = +z; spec = spec || {};
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const t = CBZ.waterClock();
    const amp = Math.max(0.01, Math.min(6, +spec.amplitude || 0.12));
    const radius = Math.max(0.15, Math.min(40, +spec.radius || 0.8));
    const lam = Math.max(0.6, Math.min(160, +spec.wavelength || radius * 2.6));
    const k0 = TAU / lam;
    const T0 = Math.sqrt(TAU * lam / G_ACC);
    const life = Math.max(1, Math.min(60, +spec.life || Math.max(1.5, Math.min(40, 5 * T0))));
    // a free slot, else the one with the least energy left
    let slot = -1, weakest = 1e30;
    for (let i = 0; i < MAX_SURFACE_IMPULSES; i++) {
      const q = surfaceImpulses[i], sh = surfaceImpulseShapes[i];
      const age = t - q.z;
      if (!(q.w > 0) || age >= sh.z || age < 0) { slot = i; break; }
      const e = q.w * q.w * sh.x * Math.exp(-2 * age / Math.max(0.01, sh.z));
      if (e < weakest) { weakest = e; slot = i; }
    }
    const newE = amp * amp * radius;
    if (weakest < 1e30 && newE < weakest * 0.5 && slot >= 0 && surfaceImpulses[slot].w > 0 && t - surfaceImpulses[slot].z < surfaceImpulseShapes[slot].z) return false;
    const serial = ++surfaceImpulseSerial;
    surfaceImpulses[slot].set(x, z, t, amp);
    surfaceImpulseShapes[slot].set(radius, k0, life, serial);
    lastSurfaceImpulse = { x: x, z: z, amplitude: amp, radius: radius, wavelength: lam, life: life, serial: serial };
    return true;
  };
  CBZ.waterSurfaceImpulseClear = function () {
    for (let i = 0; i < MAX_SURFACE_IMPULSES; i++) {
      surfaceImpulses[i].set(0, 0, -1e6, 0);
      surfaceImpulseShapes[i].set(1, 1, 1, 0);
    }
    lastSurfaceImpulse = null;
  };
  CBZ.waterSurfaceImpulseAudit = function () {
    const t = CBZ.waterClock();
    let active = 0;
    for (let i = 0; i < MAX_SURFACE_IMPULSES; i++) {
      if (surfaceImpulses[i].w > 0 && t - surfaceImpulses[i].z >= 0 &&
          t - surfaceImpulses[i].z < surfaceImpulseShapes[i].z) active++;
    }
    return { active: active, capacity: MAX_SURFACE_IMPULSES,
      last: lastSurfaceImpulse ? Object.assign({}, lastSurfaceImpulse) : null };
  };

  // ============================================================
  //  2. THE WAVE FIELD ON THE CPU (term for term the vertex program)
  // ============================================================
  function camDist(x, z) {
    const cam = CBZ.camera;
    if (!cam) return 0;
    const dx = x - cam.position.x, dz = z - cam.position.z;
    return Math.sqrt(dx * dx + dz * dz);
  }
  // the mesh spacing at a distance from the eye (cbzMeshSpacing)
  function meshSpacing(dist, floor) { return Math.max(waveCtl.y * dist, Math.max(waveCtl.z, floor || 0)); }
  // where a surface point is: its shoaling depth, its calm, its multipliers
  const _ctxA = { mulS: 1, mulW: 1, depth: 30, calm: 1 }, _ctxB = { mulS: 1, mulW: 1, depth: 30, calm: 1 };
  function ctxAt(x, z, arena, mulS, mulW, out) {
    out.mulS = mulS; out.mulW = mulW;
    let depth = fieldDepth(arena ? arenaGeo : cityGeo, x, z), calm = 1; const still = _still;
    if (!arena) {
      const inl = inlandAt(x, z), riv = riverAt(x, z);
      calm = Math.min((1 + (INLAND_CALM - 1) * inl) * (1 + (RIVER_CALM - 1) * riv), 1 + (HARBOUR_CALM - 1) * still);
      depth *= 1 - Math.max(inl, riv);
    }
    out.depth = depth; out.calm = calm * CBZ.shoreCalmAt(x, z);
    return out;
  }
  function shoreFrac(C) { return Math.min(1, SHORE_AMP / Math.max(0.001, waveSum.x * C.mulS + waveSum.y * C.mulW)); }
  // the amplitude of row i at a context (cbzRowAmp)
  function rowAmp(i, C, fs) {
    const r = WAVES[i];
    const m = r[6] === GRP_SWELL ? C.mulS : C.mulW;
    return rowA[i] * m * C.calm * (fs + (1 - fs) * smooth(0, r[7], C.depth));
  }
  // Sum at PARAMETRIC (px,pz). out.h height, out.dx/dz the Gerstner shift and,
  // with deriv, the displaced sheet's slope (sx, sz) and fold (1 - J).
  const _ev = { h: 0, dx: 0, dz: 0, sx: 0, sz: 0, fold: 0 };
  function evalSum(px, pz, t, C, sp, deriv, out) {
    const Q = waveCtl.x, fs = shoreFrac(C);
    let h = 0, dx = 0, dz = 0, hx = 0, hz = 0, sxx = 0, szz = 0, sxz = 0;
    for (let i = 0; i < N_GEO; i++) {
      const r = WAVES[i];
      const lod = smooth(3, 5, r[5] / sp);
      if (lod <= 0) break;                    // rows are sorted long -> short
      const a = rowAmp(i, C, fs) * lod;
      if (!(a > 1e-7)) continue;
      const th = rowDirX[i] * px + rowDirZ[i] * pz - r[3] * t + r[4];
      const s = Math.sin(th), c = Math.cos(th);
      h += a * s;
      dx += Q * a * r[0] * c; dz += Q * a * r[1] * c;
      if (deriv) {
        const ka = r[2] * a;
        hx += ka * r[0] * c; hz += ka * r[1] * c;
        sxx += Q * ka * r[0] * r[0] * s; szz += Q * ka * r[1] * r[1] * s; sxz += Q * ka * r[0] * r[1] * s;
      }
    }
    out.h = h; out.dx = dx; out.dz = dz;
    if (deriv) {
      const ny = (1 - sxx) * (1 - szz) - sxz * sxz;
      const nx = -hz * sxz - (1 - szz) * hx;
      const nz = -sxz * hx - hz * (1 - sxx);
      const iy = 1 / Math.max(0.05, ny);
      out.sx = -nx * iy; out.sz = -nz * iy;
      out.fold = Math.max(0, 1 - ny);
    }
    return out;
  }
  // Height (and slope) at WORLD (x,z): one fixed-point step inverts the
  // Gerstner shift (sum Q k a < 0.9, so it converges to well under a cm), and
  // the second pass reads the context at the parametric point, as the GPU does.
  function surfaceEval(x, z, t, arena, mulS, mulW, deriv, out) {
    windTick();
    const sp = meshSpacing(camDist(x, z), 0);
    // fixed-point inversion of the Gerstner shift: two steps hold a gale's
    // steep crests to centimetres; shoaling depth/calm vary slowly over metres
    // so one context lookup covers both fixed-point steps.
    const ctx = ctxAt(x, z, arena, mulS, mulW, _ctxA);
    evalSum(x, z, t, ctx, sp, false, _ev);
    let px = x - _ev.dx, pz = z - _ev.dz;
    if (deriv) {
      evalSum(px, pz, t, ctx, sp, false, _ev);
      px = x - _ev.dx; pz = z - _ev.dz;
    }
    // the wave coming ashore (world/water_shore.js) stands on top of them
    const sf = CBZ.shoreSurfAt(px, pz, t, sp, _sf);
    px -= sf.dx; pz -= sf.dz;
    evalSum(px, pz, t, ctx, sp, deriv, _ev);
    const imp = sampleSurfaceImpulses(px, pz, t, sp * 1.2, _surfaceImpulseSample);
    out.h = _ev.h + sf.h + imp.h;
    if (deriv) { out.sx = _ev.sx + sf.sx + imp.x; out.sz = _ev.sz + sf.sz + imp.z; out.fold = _ev.fold; }
    return out;
  }
  const _se = { h: 0, sx: 0, sz: 0, fold: 0 }, _sf = {};
  // ampScale/chopScale given: an island surface's own multipliers (swell, wind)
  CBZ.waterWaveHeight = function (x, z, t, ampScale, chopScale) {
    if (!Number.isFinite(t)) t = CBZ.waterClock();
    const arena = Number.isFinite(ampScale);
    const ms = arena ? ampScale : 1, mw = arena ? (Number.isFinite(chopScale) ? chopScale : ampScale) : 1;
    return seaY() + surfaceEval(x, z, t, arena, ms, mw, false, _se).h;
  };
  CBZ.waterWaveSlope = function (x, z, t, out, ampScale, chopScale) {
    if (!Number.isFinite(t)) t = CBZ.waterClock();
    const arena = Number.isFinite(ampScale);
    const ms = arena ? ampScale : 1, mw = arena ? (Number.isFinite(chopScale) ? chopScale : ampScale) : 1;
    surfaceEval(x, z, t, arena, ms, mw, true, _se);
    out = out || {};
    out.x = _se.sx; out.z = _se.sz; out.fold = _se.fold;
    return out;
  };
  // Just the entry-ring term (m), for sheets that ride a plane fit of the swell.
  CBZ.waterImpulseHeightAt = function (x, z, t) {
    if (!Number.isFinite(t)) t = CBZ.waterClock();
    return sampleSurfaceImpulses(x, z, t, meshSpacing(camDist(x, z), 0) * 1.2, _surfaceImpulseSample).h;
  };
  CBZ.waterImpulseSample = function (x, z, t, out) {
    if (!Number.isFinite(t)) t = CBZ.waterClock();
    const s = sampleSurfaceImpulses(x, z, t, meshSpacing(camDist(x, z), 0) * 1.2, _surfaceImpulseSample);
    out = out || {};
    out.h = s.h; out.x = s.x; out.z = s.z; out.foam = s.foam;
    return out;
  };
  CBZ.waterImpulsesLive = function (t) {
    if (!entryPhysicsOn()) return false;
    if (!Number.isFinite(t)) t = CBZ.waterClock();
    for (let i = 0; i < MAX_SURFACE_IMPULSES; i++) {
      const q = surfaceImpulses[i];
      if (q.w > 0 && t - q.z >= 0 && t - q.z < surfaceImpulseShapes[i].z) return true;
    }
    return false;
  };
  // Orbital velocity of the surface water (m/s): a cork on a Gerstner row
  // rides a circle of radius a at omega; the small net drift is Stokes drift.
  CBZ.waterOrbitalAt = function (x, z, t, out) {
    if (!Number.isFinite(t)) t = CBZ.waterClock();
    out = out || {};
    windTick();
    const C = ctxAt(x, z, false, 1, 1, _ctxA), fs = shoreFrac(C), sp = meshSpacing(camDist(x, z), 0);
    let vx = 0, vz = 0;
    for (let i = 0; i < N_GEO; i++) {
      const r = WAVES[i];
      const lod = smooth(3, 5, r[5] / sp);
      if (lod <= 0) break;
      const a = rowAmp(i, C, fs) * lod;
      if (!(a > 1e-7)) continue;
      const th = r[2] * (r[0] * x + r[1] * z) - r[3] * t + r[4];
      const v = a * r[3] * Math.sin(th);
      vx += v * r[0]; vz += v * r[1];
    }
    out.x = vx; out.z = vz;
    return out;
  };
  // How big the sea is here relative to the open ocean (1 offshore, the
  // shore fraction at the waterline, less in a lake or river).
  function ampRatio(x, z, group) {
    windTick();
    const C = ctxAt(x, z, false, 1, 1, _ctxA), fs = shoreFrac(C);
    let a = 0, b = 0;
    for (let i = 0; i < N_GEO; i++) {
      if (group >= 0 && WAVES[i][6] !== group) continue;
      a += rowAmp(i, C, fs); b += rowA[i];
    }
    return b > 1e-6 ? a / b : 1;
  }
  CBZ.waterAmpAt = function (x, z) { return ampRatio(x, z, -1); };
  CBZ.waterChopAmpAt = function (x, z) { return ampRatio(x, z, GRP_WIND); };
  CBZ.waterDeepFactorAt = function (x, z) { return smooth(0, 12, fieldDepth(cityGeo, x, z)); };

  // ============================================================
  //  3. WHAT THE WATER TOUCHES — contact foam, river flow, the sky
  // ============================================================
  // CONTACT FOAM: the six nearest floating or standing things to the camera,
  // each a capsule (centre, half axis, radius, strength), from the
  // registries that already know where they are. CBZ.waterFoamSource(fn)
  // adds a provider; fn(push) calls push(x, z, hx, hz, radius, strength).
  // RIVER FLOW: the four channel segments nearest the camera; the CPU twin
  // CBZ.waterFlowAt reads the same four.
  const water2 = new THREE.Vector4(1, 1, 0, 0);    // y unused, z contact foam live, w river flow live
  const FOAM_N = 6;
  const foamA = [], foamB = [];
  for (let i = 0; i < FOAM_N; i++) foamA.push(new THREE.Vector4(0, 0, 0, 0));
  for (let i = 0; i < FOAM_N / 2; i++) foamB.push(new THREE.Vector4(0, 0, 0, 0));
  const FLOW_N = 4;
  const flowA = [], flowB = [];
  for (let i = 0; i < FLOW_N; i++) flowA.push(new THREE.Vector4(0, 0, 1, 0));
  for (let i = 0; i < FLOW_N / 2; i++) flowB.push(new THREE.Vector4(0, 0, 0, 0));
  const RIVER_SPEED = 0.95;

  const foamProviders = [];
  CBZ.waterFoamSource = function (fn) {
    if (typeof fn === "function" && foamProviders.indexOf(fn) < 0) foamProviders.push(fn);
    return fn;
  };
  const cand = [];
  let candN = 0, candCx = 0, candCz = 0;
  function pushFoam(x, z, hx, hz, r, s) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !(s > 0.01)) return;
    const dx = x - candCx, dz = z - candCz;
    const d2 = dx * dx + dz * dz;
    if (d2 > 260 * 260) return;
    let c = cand[candN];
    if (!c) c = cand[candN] = { x: 0, z: 0, hx: 0, hz: 0, r: 0, s: 0, d2: 0 };
    c.x = x; c.z = z; c.hx = +hx || 0; c.hz = +hz || 0; c.r = Math.max(0.15, +r || 0.5); c.s = s; c.d2 = d2;
    candN++;
  }
  function hullFoam(rec, moving) {
    if (!rec || rec.dead || !rec.pos || rec._far) return;
    const sp = rec._hullSpec || null;
    const loa = sp && sp.loa > 0 ? sp.loa : 6.2, beam = sp && sp.beam > 0 ? sp.beam : 2.1;
    const h = +rec.heading || 0;
    const v = Math.abs(+rec.v || 0);
    pushFoam(rec.pos.x, rec.pos.z, Math.sin(h) * loa * 0.40, Math.cos(h) * loa * 0.40, beam * 0.5,
      0.06 + Math.min(0.85, v * 0.09) * (moving ? 1 : 0.5));      // (a moored hull has a wet line round it, not a wash)
  }
  const _occ = [];
  let occTick = 0, foamWait = 0;
  function gatherFoam() {
    candN = 0;
    const cam = CBZ.camera;
    if (!cam) return;
    candCx = cam.position.x; candCz = cam.position.z;
    const cars = CBZ.cityCars;
    if (cars && cars.length) {
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (!c || c.dead || !c.pos) continue;
        const marine = c._hullSpec || (c._playerCarFeel && c._playerCarFeel.marine) || (c.model && c.model.body === "boat");
        if (marine) hullFoam(c, true);
      }
    }
    if (CBZ.seaCraft && typeof CBZ.seaCraft.list === "function") {
      const L = CBZ.seaCraft.list() || [];
      for (let i = 0; i < L.length; i++) if (L[i] && !L[i]._sinking) hullFoam(L[i], true);
    }
    const S = CBZ.sharkSeaScene;
    if (S && S.built && S.group && S.group.visible && S.obstacles) {
      for (let i = 0; i < S.obstacles.length; i++) {
        const o = S.obstacles[i];
        if (o) pushFoam(o.x, o.z, 0, 0, o.r || 0.3, 0.55);
      }
    }
    if (typeof CBZ.waterOccupants === "function") {
      let L = _occ;
      if ((++occTick % 3) === 1) { try { L = CBZ.waterOccupants(_occ); } catch (e) { L = null; } }
      if (L) for (let i = 0; i < L.length; i++) {
        const o = L[i];
        if (!o || o.kind === "boat") continue;
        if (!(o.submergence > 0.02) || o.submergence > 0.98) continue;
        const big = o.kind === "car";
        pushFoam(o.x, o.z, 0, 0, big ? 1.3 : 0.4, (o.moving ? 0.42 : 0.22) * (big ? 1.2 : 1));
      }
    }
    for (let i = 0; i < foamProviders.length; i++) {
      try { foamProviders[i](pushFoam); } catch (e) {}
    }
    for (let k = 0; k < FOAM_N; k++) {
      let best = -1, bd = 1e30;
      for (let i = 0; i < candN; i++) {
        const c = cand[i];
        if (c.d2 < 0) continue;
        const reach = Math.sqrt(c.hx * c.hx + c.hz * c.hz) + c.r;
        const d = Math.sqrt(c.d2) - reach;
        if (d < bd) { bd = d; best = i; }
      }
      const A = foamA[k], B = foamB[k >> 1];
      if (best < 0) {
        A.set(0, 0, 0, 0);
        if (k & 1) { B.z = 0; B.w = 0; } else { B.x = 0; B.y = 0; }
        continue;
      }
      const c = cand[best];
      c.d2 = -1;
      // fade out before a nearer source can take the slot, so a swap never pops
      const fade = 1 - Math.min(1, Math.max(0, (Math.max(0, bd) - 140) / 80));
      A.set(c.x, c.z, c.hx, c.hz);
      if (k & 1) { B.z = c.r; B.w = c.s * fade; } else { B.x = c.r; B.y = c.s * fade; }
    }
    water2.z = candN > 0 ? 1 : 0;
  }

  let flowSegs = null, flowSrc = null;
  function riverSegments() {
    const list = typeof CBZ.cityRivers === "function" ? CBZ.cityRivers() : null;
    if (!list || !list.length) { flowSegs = null; flowSrc = null; return null; }
    if (flowSrc === list.length && flowSegs) return flowSegs;
    const segs = [];
    for (let r = 0; r < list.length; r++) {
      const rv = list[r];
      const p = rv && rv.pts, h = rv && rv.half;
      if (!p || p.length < 2) continue;
      for (let i = 0; i + 1 < p.length; i++) {
        const hw = Array.isArray(h) ? (h[i] + h[i + 1]) * 0.5 : (+h || 40);
        segs.push({ x0: p[i].x, z0: p[i].z, x1: p[i + 1].x, z1: p[i + 1].z, hw: hw, d: 0 });
      }
    }
    flowSegs = segs; flowSrc = list.length;
    return segs;
  }
  const _usedSeg = [];
  function gatherFlow() {
    const cam = CBZ.camera;
    const segs = CFG.WATER_RIVER_FLOW === false ? null : riverSegments();
    if (!cam || !segs || !segs.length) {
      for (let i = 0; i < FLOW_N; i++) flowA[i].set(0, 0, 1, 0);
      for (let i = 0; i < FLOW_N / 2; i++) flowB[i].set(0, 0, 0, 0);
      water2.w = 0;
      return;
    }
    const cx = cam.position.x, cz = cam.position.z;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const vx = s.x1 - s.x0, vz = s.z1 - s.z0, L2 = vx * vx + vz * vz || 1;
      let t = ((cx - s.x0) * vx + (cz - s.z0) * vz) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      s.d = Math.hypot(cx - s.x0 - vx * t, cz - s.z0 - vz * t) - s.hw;
    }
    let live = 0;
    _usedSeg.length = 0;
    for (let k = 0; k < FLOW_N; k++) {
      let best = -1, bd = 1e30;
      for (let i = 0; i < segs.length; i++) {
        if (_usedSeg.indexOf(i) >= 0) continue;
        if (segs[i].d < bd) { bd = segs[i].d; best = i; }
      }
      const B = flowB[k >> 1];
      if (best < 0 || bd > 1500) {
        flowA[k].set(0, 0, 1, 0);
        if (k & 1) { B.z = 0; B.w = 0; } else { B.x = 0; B.y = 0; }
        continue;
      }
      _usedSeg.push(best);
      const s = segs[best];
      flowA[k].set(s.x0, s.z0, s.x1, s.z1);
      if (k & 1) { B.z = s.hw; B.w = RIVER_SPEED; } else { B.x = s.hw; B.y = RIVER_SPEED; }
      live++;
    }
    water2.w = live > 0 ? 1 : 0;
  }
  // CPU twin of cbzFlowAt(): (x, z) the surface current, f 0..1 inside a channel
  CBZ.waterFlowAt = function (x, z, out) {
    out = out || {};
    out.x = 0; out.z = 0; out.f = 0;
    if (!(water2.w > 0.5)) return out;
    for (let k = 0; k < FLOW_N; k++) {
      const A = flowA[k], B = flowB[k >> 1];
      const hw = (k & 1) ? B.z : B.x, sp = (k & 1) ? B.w : B.y;
      if (!(hw > 0)) continue;
      const abx = A.z - A.x, abz = A.w - A.y, L2 = Math.max(abx * abx + abz * abz, 1);
      let t = ((x - A.x) * abx + (z - A.y) * abz) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - A.x - abx * t, dz = z - A.y - abz * t;
      const d = Math.sqrt(dx * dx + dz * dz);
      const f = 1 - smooth(hw * 0.70, hw * 1.02, d);
      if (f > out.f) {
        const q = d / hw, il = 1 / Math.sqrt(L2), v = sp * (1 - 0.55 * q * q);
        out.x = abx * il * v; out.z = abz * il * v; out.f = f;
      }
    }
    return out;
  };
  const _flowQ = { x: 0, z: 0, f: 0 };
  function riverAt(x, z) { return CBZ.waterFlowAt(x, z, _flowQ).f; }

  function flowGLSL() {
    const L = ["uniform vec4 uFlowA[" + FLOW_N + "];", "uniform vec4 uFlowB[" + (FLOW_N / 2) + "];",
      "vec3 cbzFlowAt(vec2 p) {", "  vec3 best = vec3(0.0);"];
    for (let k = 0; k < FLOW_N; k++) {
      const hs = "uFlowB[" + (k >> 1) + "]." + ((k & 1) ? "zw" : "xy");
      L.push("  { vec4 a = uFlowA[" + k + "]; vec2 hs = " + hs + ";");
      L.push("    if (hs.x > 0.0) {");
      L.push("      vec2 ab = a.zw - a.xy; float L2 = max(dot(ab, ab), 1.0);");
      L.push("      float tt = clamp(dot(p - a.xy, ab) / L2, 0.0, 1.0);");
      L.push("      float d = length(p - a.xy - ab * tt);");
      L.push("      float f = 1.0 - smoothstep(hs.x * 0.70, hs.x * 1.02, d);");
      L.push("      if (f > best.z) { float q = d / hs.x; best = vec3(ab * inversesqrt(L2) * hs.y * (1.0 - 0.55 * q * q), f); }");
      L.push("    } }");
    }
    L.push("  return best;", "}");
    return L.join("\n");
  }
  function foamGLSL() {
    const L = ["uniform vec4 uFoamA[" + FOAM_N + "];", "uniform vec4 uFoamB[" + (FOAM_N / 2) + "];",
      "float cbzContactFoam(vec2 p) {", "  float f = 0.0;"];
    for (let k = 0; k < FOAM_N; k++) {
      const rs = "uFoamB[" + (k >> 1) + "]." + ((k & 1) ? "zw" : "xy");
      L.push("  { vec4 a = uFoamA[" + k + "]; vec2 rs = " + rs + ";");
      L.push("    if (rs.y > 0.0) {");
      L.push("      vec2 q = p - a.xy; float L2 = max(dot(a.zw, a.zw), 0.0001);");
      L.push("      float tt = clamp(dot(q, a.zw) / L2, -1.0, 1.0);");
      L.push("      float d = max(0.0, length(q - a.zw * tt) - rs.x);");
      L.push("      f = max(f, rs.y * exp(-d / (0.35 + rs.x * 0.45)));");
      L.push("    } }");
    }
    L.push("  return clamp(f, 0.0, 1.0);", "}");
    return L.join("\n");
  }

  // ---- THE LIGHT THE WATER SEES: shared uniform objects, one drive a frame.
  // Every water material (and the tsunami's face and flood sheets) holds
  // these same objects, so they can never disagree about the sky.
  //   uKeyDir/uKeyRad  the key light (sun by day, moon by night): direction
  //                    and colour x intensity, exactly what lights the land
  //   uSkyAmb          the hemisphere's sky light (ambient on the water body)
  //   uGlintDir/Rad    the visible disc the specular path points at, and its
  //                    radiance (the key's, cut by the cloud deck)
  //   uSkyTex/uSkyTint the dome's own painted sky; uSkyLow/High its analytic
  //                    stand-in (horizon = fog colour) when no dome exists
  const LIGHT = {
    uKeyDir: { value: new THREE.Vector3(-0.34, 0.84, 0.42).normalize() },
    uKeyRad: { value: new THREE.Color(1.0, 0.96, 0.88) },
    uSkyAmb: { value: new THREE.Color(0.55, 0.62, 0.72) },
    uGlintDir: { value: new THREE.Vector3(-0.34, 0.84, 0.42).normalize() },
    uGlintRad: { value: new THREE.Color(1.0, 0.96, 0.88) },
    uSkyTex: { value: null },
    uSkyTint: { value: new THREE.Vector4(1, 1, 1, 0) },
    uSkyLow: { value: new THREE.Color(0xb6c4c8) },
    uSkyHigh: { value: new THREE.Color(0x42699a) },
    uFoamTex: { value: null },
    uFoamLace: { value: null },
    uFoamLaceN: { value: 85 },
    uCaustic: { value: null },
    uSeaFar: { value: null },
    uWindDir: { value: windDirShade },
    uWaveRough: { value: waveRough },
    uPixAng: { value: 0.0012 },
  };
  CBZ.waterLightUniforms = function () {
    if (!LIGHT.uFoamTex.value) LIGHT.uFoamTex.value = CBZ.waterFoamTexture();
    if (!LIGHT.uFoamLace.value) { LIGHT.uFoamLace.value = foamLace(); LIGHT.uFoamLaceN.value = LIGHT.uFoamLace.value.image.width / 3; }
    if (!LIGHT.uCaustic.value) LIGHT.uCaustic.value = CBZ.waterCausticTexture();
    if (!LIGHT.uSeaFar.value) LIGHT.uSeaFar.value = seaFar();
    return LIGHT;
  };
  const skyRef = { tex: null, tint: new THREE.Color(1, 1, 1), top: null };
  function gatherSky() {
    skyRef.tex = null; skyRef.top = null;
    const dome = CBZ.skyDome || (CBZ.micro && CBZ.micro.skyDome) || null;
    const m = dome && dome.material;
    if (!m) return;
    if (m.map && m.map.image) {
      skyRef.tex = m.map;
      skyRef.tint.copy(m.color || skyRef.tint.setRGB(1, 1, 1));
    } else if (m.uniforms && m.uniforms.topColor) {
      skyRef.top = m.uniforms.topColor.value;
    }
  }
  /* The sky as water sees it: the dome's picture made small, with mips, so a
     rough sea mirrors a soft sky (the dome's own has none, and every cloud lay
     on the waves with a cut edge). Redrawn when the dome is, twice a second at most. */
  let mirTex = null, mirCtx = null, mirV = -1, mirSrc = null, mirT = -1e9;
  function skyMirror(tx) {
    const im = tx.image, now = performance.now();
    if (mirSrc === tx && (mirV === tx.version || now - mirT < 500)) return mirTex || tx;
    if (!im || im.data || !(im.width > 1)) return tx;
    if (!mirTex) {
      const W = CBZ.deviceClass === "phone" ? 128 : 256, c = document.createElement("canvas");
      c.width = W; c.height = W / 2;
      mirCtx = c.getContext("2d");
      mirTex = new THREE.CanvasTexture(c);
      mirTex.wrapS = THREE.RepeatWrapping;
      mirTex.generateMipmaps = true; mirTex.minFilter = THREE.LinearMipmapLinearFilter;
      mirTex.name = "cbz-sky-mirror";
      if (CBZ.texKeep) CBZ.texKeep(mirTex);
    }
    try { mirCtx.drawImage(im, 0, 0, mirTex.image.width, mirTex.image.height); } catch (e) { return tx; }
    mirTex.needsUpdate = true;
    mirSrc = tx; mirV = tx.version; mirT = now;
    return mirTex;
  }
  const _v3 = new THREE.Vector3(), _sunS = new THREE.Vector3();
  const _bodyC = new THREE.Color();
  function lightTick() {
    const L = LIGHT;
    // the angle one pixel spans: the footprint scale every water pixel uses
    const cam = CBZ.camera, cv = CBZ.renderer && CBZ.renderer.domElement;
    if (cam && cam.isPerspectiveCamera && cv && cv.height > 0) {
      L.uPixAng.value = 2 * Math.tan((cam.fov || 60) * Math.PI / 360) / ((cam.zoom || 1) * cv.height);
    }
    const sun = CBZ.sun, sunT = CBZ.sunTarget || (sun && sun.target) || null;
    if (sun && sunT) {
      _v3.copy(sun.position).sub(sunT.position);
      if (_v3.lengthSq() > 1e-6) L.uKeyDir.value.copy(_v3.normalize());
      const si = Number.isFinite(sun.intensity) ? sun.intensity : 1;
      L.uKeyRad.value.setRGB(sun.color.r * si, sun.color.g * si, sun.color.b * si);
    } else if (CBZ.sunTint) L.uKeyRad.value.copy(CBZ.sunTint);
    const hemi = CBZ.hemi;
    const fog = CBZ.scene && CBZ.scene.fog && CBZ.scene.fog.color;
    if (hemi && hemi.color) {
      const hi = Number.isFinite(hemi.intensity) ? hemi.intensity : 1;
      L.uSkyAmb.value.setRGB(hemi.color.r * hi, hemi.color.g * hi, hemi.color.b * hi);
    } else if (fog) L.uSkyAmb.value.copy(fog).multiplyScalar(0.7);
    // the glint follows the disc the sky draws (core/sky.js places it from
    // sunAngle; the moon opposite), not the key light's floored elevation
    const a = CBZ.sunAngle;
    let gw = 1;
    if (Number.isFinite(a)) {
      _sunS.set(Math.cos(a) * 80, Math.sin(a) * 95, -10).normalize();
      if (_sunS.y < 0) _sunS.set(Math.cos(a + Math.PI) * 80, Math.sin(a + Math.PI) * 95, -10).normalize();
      gw = smooth(0.0, 0.05, _sunS.y);
      L.uGlintDir.value.copy(_sunS);
    } else L.uGlintDir.value.copy(L.uKeyDir.value);
    const W = CBZ.weather;
    const oc = W ? Math.max(0, Math.min(1, +W.overcast || 0)) : 0;
    L.uGlintRad.value.copy(L.uKeyRad.value).multiplyScalar(gw * (1 - 0.92 * oc));
    if (fog) L.uSkyLow.value.copy(fog);
    if (skyRef.top) L.uSkyHigh.value.copy(skyRef.top);
    else L.uSkyHigh.value.copy(L.uSkyLow.value).multiplyScalar(0.55);
    const tx = CFG.WATER_SKY_REFLECT === false ? null : skyRef.tex;
    if (tx) {
      L.uSkyTex.value = skyMirror(tx);
      L.uSkyTint.value.set(skyRef.tint.r, skyRef.tint.g, skyRef.tint.b, 1);
    } else L.uSkyTint.value.w = 0;
    // the colour deep clear water shows under this light (the veil's target)
    const E = L.uKeyRad.value, A = L.uSkyAmb.value, ly = Math.max(0, L.uKeyDir.value.y);
    _bodyC.setRGB(BODY_RINF[0] * (E.r * ly + A.r), BODY_RINF[1] * (E.g * ly + A.g), BODY_RINF[2] * (E.b * ly + A.b));
  }
  // R-infinity of clear sea water (0.33 bb / (a + bb)), see cbzWaterShade
  const BODY_RINF = [0.33 * 0.010 / 0.460, 0.33 * 0.012 / 0.102, 0.33 * 0.013 / 0.073];

  let sceneStamp = -1, pickT = 0, _inlandEnvT = -1e9;
  function seaHiddenFarInland() {
    if (CBZ.seaShown !== false) return false;
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam) return false;
    const mode = CBZ.game && CBZ.game.mode;
    if ((CBZ.islandModeOn && mode && CBZ.islandModeOn(mode)) || mode === "archipelago") return false;
    if (CBZ.waterSurge && CBZ.waterSurge() > 0.5) return false;
    const P = CBZ.player;
    if (P && ((CBZ.citySwimming && CBZ.citySwimming()) || P._aquaticMount || (P._vehicle && CBZ.isMarineHull && CBZ.isMarineHull(P._vehicle)))) return false;
    return cam.y > 40 || (CBZ.waterField && typeof CBZ.waterField.coastAt === "function" && CBZ.waterField.coastAt(cam.x, cam.z) > 150);
  }
  function sceneTick() {
    const stamp = CBZ.now || Math.floor((typeof performance !== "undefined" ? performance.now() : Date.now()) * 0.12);
    if (stamp === sceneStamp) return;
    if (seaHiddenFarInland()) { _inlandEnvT = -1e9; return; }
    sceneStamp = stamp;
    windTick();
    if (inlandAll.length > MAX_INLAND && ++pickT % 90 === 0) inlandPick();
    const cam = CBZ.camera;
    const inland = !!(cam && cam.position && CBZ.waterField && typeof CBZ.waterField.coastAt === "function" &&
      CBZ.waterField.coastAt(cam.position.x, cam.position.z) > 200);
    if (inland) {
      const nowMs = CBZ.now || (typeof performance !== "undefined" ? performance.now() : Date.now());
      if (nowMs - _inlandEnvT >= 100) {
        _inlandEnvT = nowMs;
        gatherFoam();
        gatherFlow();
      }
    } else {
      if (CBZ.seaShown !== false || !(++foamWait & 3)) gatherFoam();          // (behind the houses, core/drawpack.js: now and then, for when he turns the corner)
      gatherFlow();
    }
    gatherSky();
    lightTick();
  }
  CBZ.waterSceneTick = sceneTick;

  // ============================================================
  //  4. SHARED GLSL
  // ============================================================
  function gnum(v) {
    let s = (+v).toPrecision(9);
    if (s.indexOf(".") < 0 && s.indexOf("e") < 0 && s.indexOf("E") < 0) s += ".0";
    return s;
  }
  // The rows: L = (lambda, shoal depth, group, k) is constant; K = (kx, kz,
  // omega, phase) is a uniform (the wind rows turn with the wind). Sorted
  // long -> short so loops can stop early. Amplitudes are packed 4 a vec4.
  const WAVE_GLSL = (function () {
    const Lr = [];
    for (let i = 0; i < N_WAVES; i++) {
      const r = WAVES[i];
      Lr.push("vec4(" + [r[5], r[7], r[6], r[2]].map(gnum).join(", ") + ")");
    }
    return [
      "uniform vec4 uRowA[" + N_PACK + "];",
      "uniform vec4 uRowTail[" + N_PACK + "];",
      "uniform vec4 uRowK[" + N_WAVES + "];",
      "uniform vec4 uWaveCtl;",
      "uniform vec2 uWaveSum;",
      "uniform vec4 uSeaMul;",          // x swell, y wind multiplier, z mesh spacing floor, w longest row drawn
      "uniform vec4 uDetailA;",         // the detail octaves' noise amplitudes (m)
      "uniform vec4 uDetailV;",         // ...and their slope variances
      "const vec4 CBZ_WL[" + N_WAVES + "] = vec4[" + N_WAVES + "](" + Lr.join(",\n  ") + ");",
      "float cbzShoreFrac(vec2 mul) { return min(1.0, " + gnum(SHORE_AMP) + " / max(0.001, dot(uWaveSum, mul))); }",
      "float cbzRowAmp(int i, vec2 mul, float depth, float calm, float fs) {",
      "  vec4 L = CBZ_WL[i];",
      "  float m = L.z < 0.5 ? mul.x : mul.y;",
      "  return uRowA[i >> 2][i & 3] * m * calm * (fs + (1.0 - fs) * smoothstep(0.0, L.y, depth));",
      "}",
      // the mesh spacing at a distance from the eye (radial and tangential
      // spacing are equal on the disc): rows shorter than ~4 of it cannot be
      // carried by vertices and are left to the pixel normal
      "float cbzMeshSpacing(float dist) { return max(uWaveCtl.y * dist, max(uWaveCtl.z, uSeaMul.z)); }",
      "vec3 cbzWaveDisp(vec2 p, float t, vec2 mul, float depth, float calm, float sp) {",
      "  float fs = cbzShoreFrac(mul); float Q = uWaveCtl.x;",
      "  vec3 d = vec3(0.0);",
      "  for (int i = 0; i < " + N_GEO + "; i++) {",
      "    vec4 L = CBZ_WL[i];",
      "    float lod = smoothstep(3.0, 5.0, L.x / sp);",
      "    if (lod <= 0.0) break;",
      "    if (L.x > uSeaMul.w) continue;",
      "    float a = cbzRowAmp(i, mul, depth, calm, fs) * lod;",
      "    vec4 K = uRowK[i];",
      "    float th = dot(p, K.xy) - t * K.z + K.w;",
      "    float c = cos(th);",
      "    vec2 dir = K.xy / L.w;",
      "    d += vec3(Q * a * dir.x * c, a * sin(th), Q * a * dir.y * c);",
      "  }",
      "  return d;",
      "}",
      // Per pixel: every row the pixel can resolve, faded as its wavelength
      // nears 2.5 pixel footprints (fp: the LONG axis of the footprint);
      // what fades goes into slope variance.
      // Returns (slope x, slope z, Jacobian, height); st = (summed amplitude, unresolved mss).
      "vec4 cbzWaveSurf(vec2 p, float t, vec2 mul, float depth, float calm, float fp, out vec2 st) {",
      "  float fs = cbzShoreFrac(mul); float Q = uWaveCtl.x;",
      "  float h = 0.0, hx = 0.0, hz = 0.0, sxx = 0.0, szz = 0.0, sxz = 0.0, asum = 0.0, mss = 0.0;",
      "  float cut = 2.5 * fp;",
      "  bool broke = false;",
      "  for (int i = 0; i < " + N_FRAG_WAVES + "; i++) {",
      "    vec4 L = CBZ_WL[i];",
      "    if (L.x < cut) { mss += uRowTail[i >> 2][i & 3] * mul.y * mul.y * calm * calm; broke = true; break; }",
      "    if (L.x > uSeaMul.w) continue;",
      "    float f = smoothstep(cut, cut * 1.6, L.x);",
      "    float a = cbzRowAmp(i, mul, depth, calm, fs);",
      "    float ka = L.w * a;",
      "    mss += 0.5 * ka * ka * (1.0 - f * f);",
      "    a *= f; ka *= f;",
      "    vec4 K = uRowK[i];",
      "    float th = dot(p, K.xy) - t * K.z + K.w;",
      "    float s = sin(th), c = cos(th);",
      "    vec2 dir = K.xy / L.w;",
      "    h += a * s; asum += a;",
      "    hx += ka * dir.x * c; hz += ka * dir.y * c;",
      "    float qs = Q * ka * s;",
      "    sxx += qs * dir.x * dir.x; szz += qs * dir.y * dir.y; sxz += qs * dir.x * dir.y;",
      "  }",
      N_FRAG_WAVES < N_WAVES ? "  if (!broke) mss += uRowTail[" + (N_FRAG_WAVES >> 2) + "][" + (N_FRAG_WAVES & 3) + "] * mul.y * mul.y * calm * calm;" : "",
      "  float ny = (1.0 - sxx) * (1.0 - szz) - sxz * sxz;",
      "  float nx = -hz * sxz - (1.0 - szz) * hx;",
      "  float nz = -sxz * hx - hz * (1.0 - sxx);",
      "  float iy = 1.0 / max(0.05, ny);",
      "  st = vec2(asum, mss);",
      "  return vec4(-nx * iy, -nz * iy, ny, h);",
      "}",
      /* THE DETAIL FIELD: short-crested chop under the rows. Value noise
         with its analytic gradient (quintic), lattice wrapped at 289 so the
         hash never sees a large coordinate; octaves around 2 / 0.8 / 0.3 /
         0.12 m, two layers drifting different ways so it boils instead of
         sliding; a 20-60 m gust field makes calmer and rougher lanes.
         Returns (slope x, slope z, unresolved mss). w: the wind bearing. */
      "float cbzNHash(vec2 i) { vec3 q = fract(vec3(i.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }",
      "vec3 cbzVNoiseD(vec2 p) {",
      "  vec2 i = floor(p), f = fract(p);",
      "  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);",
      "  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);",
      "  i = mod(i, 289.0);",
      "  vec2 i1 = mod(i + 1.0, 289.0);",
      "  float a = cbzNHash(i), b = cbzNHash(vec2(i1.x, i.y)), c = cbzNHash(vec2(i.x, i1.y)), d = cbzNHash(i1);",
      "  float k1 = b - a, k2 = c - a, k4 = a - b - c + d;",
      "  return vec3(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y - 0.5, du * (vec2(k1, k2) + k4 * u.yx));",
      "}",
      "float cbzGust(vec2 p, float t, vec2 w) { return 0.4 + 1.2 * (cbzVNoiseD(p * 0.025 - w * t * 0.04).x + 0.5); }",
      "vec3 cbzDetail(vec2 p, float t, float fp, vec2 w, float k) {",
      "  vec2 c = vec2(-w.y, w.x);",
      // layer B runs 50 degrees off the wind, at its own pace
      "  vec2 wb = w * 0.643 + c * 0.766; vec2 cb = vec2(-wb.y, wb.x);",
      "  float g = cbzGust(p, t, w) * k;",
      "  vec2 s = vec2(0.0); float left = 0.0;",
      "  for (int o = 0; o < " + N_DETAIL_OCT + "; o++) {",
      "    float cell = o == 0 ? 1.0 : (o == 1 ? 0.4 : (o == 2 ? 0.15 : 0.06));",
      "    float A = uDetailA[o] * g, V = uDetailV[o] * g * g;",
      "    float f = smoothstep(2.5 * fp, 4.0 * fp, 2.0 * cell);",
      "    left += V * (1.0 - f * f);",
      "    if (f <= 0.0) continue;",
      // phase speed of a wave the octave's size, for the drift
      "    float sp = sqrt(" + gnum(G_ACC) + " * cell / 3.14159) * 0.6;",
      "    vec2 qa = vec2(dot(p, w), dot(p, c)) / cell - vec2(sp * t / cell, 0.0) + float(o) * 17.3;",
      "    vec3 na = cbzVNoiseD(qa);",
      "    s += (w * na.y + c * na.z) * (A * f / cell);",
      "    if (o < 3) {",
      "      vec2 qb = vec2(dot(p, wb), dot(p, cb)) / (cell * 1.37) - vec2(sp * 0.7 * t / cell, 0.0) + float(o) * 5.1;",
      "      vec3 nb = cbzVNoiseD(qb);",
      "      s += (wb * nb.y + cb * nb.z) * (A * f / (cell * 1.37));",
      "    }",
      "  }",
      N_DETAIL_OCT < 4 ? "  left += (uDetailV[2] + uDetailV[3]) * g * g;" : "",
      "  return vec3(s, left);",
      "}",
    ].join("\n");
  })();
  CBZ.waterWaveDecl = function () { return WAVE_GLSL; };

  // Statements declaring hName/dxName/dzName (height and slope) at pExpr, for
  // sheets that only want the field as a height (world/tsunami_flow.js). The
  // program must include CBZ.waterWaveDecl() and the common uniforms.
  // ampExpr / chopExpr are the surface's swell and wind multipliers.
  CBZ.waterWaveGLSL = function (pExpr, tExpr, ampExpr, hName, dxName, dzName, chopExpr) {
    return [
      "float " + hName + " = 0.0;",
      "float " + dxName + " = 0.0;",
      "float " + dzName + " = 0.0;",
      "{",
      "  vec2 wvP = " + pExpr + "; vec2 wvT;",
      "  vec4 wvS = cbzWaveSurf(wvP, " + tExpr + ", vec2(" + ampExpr + ", " + (chopExpr || ampExpr) + "), 0.0, 1.0,",
      "    cbzMeshSpacing(length(wvP - cameraPosition.xz)) * 1.6, wvT);",
      "  " + hName + " = wvS.w; " + dxName + " = wvS.x; " + dzName + " = wvS.y;",
      "}",
    ].join("\n");
  };

  const INLAND_FN = [
    "uniform vec4 uInlandBodies[" + MAX_INLAND + "];",
    // length(), not distance(): a page shader with a local named `distance`
    // must still compile with this grafted in
    "float cbzInlandFactor(vec2 p) {",
    "  float f = 0.0;",
    "  for (int i = 0; i < " + MAX_INLAND + "; i++) {",
    "    vec4 b = uInlandBodies[i];",
    "    float d = length(p - b.xy);",
    "    f = max(f, b.w * (1.0 - smoothstep(b.z * 0.55, b.z * 1.15, d)));",
    "  }",
    "  return f;",
    "}",
  ].join("\n");

  // The baked shore field: R land ramp, G = 1 - depth/2.4, B = depth/30,
  // A = surf exposure. Outside it (or with none) the sea is open and deep.
  const FIELD_GLSL = [
    "uniform sampler2D uSeaLandMask;",
    "uniform vec4 uSeaLandBounds;",
    "uniform float uSeaHasLandMask;",
    "vec4 cbzWaterField(vec2 p) {",
    "  vec4 f = vec4(0.0, 0.0, 1.0, 1.0);",
    "  if (uSeaHasLandMask > 0.5) {",
    "    vec2 uv = (p - uSeaLandBounds.xy) / max(vec2(1.0), uSeaLandBounds.zw - uSeaLandBounds.xy);",
    // (its last part runs over into the open sea: no edge of the picture is ever a line in the water. Land stays land.)
    "    if (all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)))) { vec4 t = textureLod(uSeaLandMask, uv, 0.0); vec2 e = min(uv, 1.0 - uv); f = t.r > 0.4 ? t : mix(f, t, smoothstep(0.0, 0.03, min(e.x, e.y))); }",
    "  }",
    "  return f;",
    "}",
    "float cbzFieldDepth(vec4 f) { return max(f.b * 30.0, (1.0 - f.g) * 2.4); }",
  ].join("\n");

  // Entry rings, GLSL twin of sampleSurfaceImpulses: (height, dh/dx, dh/dz, foam).
  const IMPULSE_GLSL = [
    "uniform vec4 uWaterImpulses[" + MAX_SURFACE_IMPULSES + "];",
    "uniform vec4 uWaterImpulseShapes[" + MAX_SURFACE_IMPULSES + "];",
    "vec4 cbzEntryImpulse(vec2 p, float nowT, float res) {",
    "  vec4 o = vec4(0.0);",
    "  for (int i = 0; i < " + MAX_SURFACE_IMPULSES + "; i++) {",
    "    vec4 q = uWaterImpulses[i];",
    "    vec4 sh = uWaterImpulseShapes[i];",
    "    float age = nowT - q.z;",
    "    if (q.w <= 0.0 || age < 0.0 || age >= sh.z) continue;",
    "    vec2 dp = p - q.xy;",
    "    float r = length(dp);",
    "    float Rs = sh.x, k0 = sh.y;",
    "    float tau = 0.9 * sqrt(Rs / " + gnum(G_ACC) + ") + 0.12;",
    "    float fill = exp(-age / tau);",
    "    float core = -q.w * exp(-r * r / (Rs * Rs)) * fill;",
    "    float dHdr = core * (-2.0 * r / (Rs * Rs));",
    "    float re = r + 0.5 * Rs;",
    "    float th = " + gnum(G_ACC) + " * age * age / (4.0 * re);",
    "    float kl = th / re;",
    "    float u = (kl / k0 - 1.0) / 0.5;",
    "    float lamL = " + gnum(TAU) + " / max(kl, 0.0001);",
    "    float env = exp(-u * u) * smoothstep(2.5 * res, 4.0 * res, lamL);",
    "    float A = min(q.w, 0.28 / k0) * sqrt(Rs / (Rs + r)) * exp(-age / sh.z) * (1.0 - fill);",
    "    float c = cos(th), s = sin(th);",
    "    dHdr += A * env * s * kl;",
    "    o.x += core + A * env * c;",
    "    if (r > 0.00001) o.yz += dp * (dHdr / r);",
    "    float steep = A * env * kl;",
    "    float rr = (r - Rs) / (0.5 * Rs);",
    "    float rim = exp(-rr * rr) * fill * min(1.0, q.w * 4.0) * 0.75;",
    "    o.w = max(o.w, max(smoothstep(0.14, 0.28, steep) * smoothstep(0.3, 0.9, c) * (1.0 - smoothstep(1.2 * Rs, 3.0 * Rs, r)) * 0.7, rim));",
    "  }",
    "  return o;",
    "}",
  ].join("\n");

  /* THE SEA'S LEVEL UNDER A TRAVELLING WAVE: ahead of a tsunami front the
     sea sits aheadDrop lower, and the island's lee gets a smaller, later
     share. CPU twin: frontFormulaDrop() below.
       uSeaFront  (cx, cz, dx, dz)     uSeaFrontS (frontS, aheadDrop, surge)
       uSeaLee    (Lb, La, lc, Lw)     uSeaLee2   (D0, sMid, sMax, on)       */
  const LEE_EXP = 1.3, LEE_SPREAD = 0.35;
  const LEE_GLSL = CBZ.waterLeeGLSL = [
    "float cbzLeeShadowP(vec2 xz, vec4 F, vec4 L, vec4 L2) {",
    "  vec2 r = xz - F.xy;",
    "  float s = dot(r, F.zw);",
    "  float rl = dot(r, vec2(-F.w, F.z)) - L.z, rs = s - L2.y;",
    "  float e = pow(clamp(0.5 - 0.5 * rs / max(length(vec2(rl, rs)), 1.0), 0.0, 1.0), " + gnum(LEE_EXP) + ");",
    "  float D = L2.x + " + gnum(LEE_SPREAD) + " * max(0.0, s - L2.z);",
    "  return (1.0 - e) * (1.0 - smoothstep(L.w, L.w + D, abs(rl)));",
    "}",
  ].join("\n");
  CBZ.waterLeeUniformsFill = function (F, L, L2) {
    const e = waterEvent, lee = e && e.lee && e.lee.on ? e.lee : null;
    if (!lee) { L2.w = 0; return false; }
    F.set(+e.cx || 0, +e.cz || 0, +e.dx || 0, +e.dz || 0);
    L.set(+lee.b || 0, +lee.a || 0, +lee.lc || 0, Math.max(1, +lee.lw || 1));
    L2.set(Math.max(1, +lee.d0 || 20), +lee.sMid || 0, +lee.sMax || 0, 1);
    return true;
  };
  const FRONT_DROP_GLSL = [
    "uniform vec4 uSeaFront;",
    "uniform vec3 uSeaFrontS;",
    "uniform vec4 uSeaLee;",
    "uniform vec4 uSeaLee2;",
    LEE_GLSL,
    "float cbzLeeShadow(vec2 xz) { return cbzLeeShadowP(xz, uSeaFront, uSeaLee, uSeaLee2); }",
    "float cbzFrontDrop(vec2 xz) {",
    "  if (uSeaFrontS.y < 0.001 && uSeaLee2.w < 0.5) return 0.0;",
    "  vec2 rel = xz - uSeaFront.xy;",
    "  float lat = dot(rel, vec2(-uSeaFront.w, uSeaFront.z));",
    "  float wob = sin(lat * 0.017) * 3.8 + sin(lat * 0.043 + 1.7) * 1.8;",
    "  float fd = dot(rel, uSeaFront.zw) - uSeaFrontS.x + wob;",
    // crisp step under the breaking wall; wide gentle swell taper out past the flanks so no laser seam shoots to the horizon
    "  float ramp = mix(12.0, 82.0, smoothstep(280.0, 620.0, abs(lat)));",
    "  float fk = clamp((fd + 2.0) / ramp, 0.0, 1.0);",
    "  fk = fk * fk * (3.0 - 2.0 * fk);",
    "  float d = max(uSeaFrontS.y, 0.0) * fk;",
    "  if (uSeaLee2.w > 0.5) d += cbzLeeShadow(xz) * mix(uSeaLee.x, uSeaLee.y, fk);",
    "  return d;",
    "}",
  ].join("\n");

  // B's wake field (world/water_wake.js), evaluated when a material is built:
  // .xy extra slope, .z foam cover, .w height offset (m).
  function wakeDecl() {
    return (typeof CBZ.waterWakeGLSL === "function") ? CBZ.waterWakeGLSL() : "vec4 cbzWake(vec2 xz){ return vec4(0.0); }";
  }

  // Everything both stages of a sea program share.
  function commonDecl() {
    return [
      "uniform float uSeaTime;",
      "uniform float uSeaY;",
      WAVE_GLSL,
      FIELD_GLSL,
      INLAND_FN,
      flowGLSL(),
      IMPULSE_GLSL,
      FRONT_DROP_GLSL,
      CBZ.shoreGLSL(),
    ].join("\n");
  }
  CBZ.waterVertexDecl = function () {
    return [commonDecl(), wakeDecl(), "varying vec4 vSeaP;"].join("\n");
  };

  /* ============================================================
     THE OPTICS: ONE SHADING MODEL FOR EVERY WATER SURFACE
     ============================================================
     cbzWaterShade(P, fq, N, V, mss, depth, turb, foam, crest, allow, fp, t)
       fq     the foam pattern's coordinates (world xz on a sea, the face's own on a wall)
       P      world position; N the true surface normal; V toward the eye
       mss    slope variance the normal does not carry (roughness)
       depth  metres of water under the surface (the bed is that far down)
       turb   0 clear .. 1 a mud suspension
       foam   0..1 foam cover from every source
       crest  0..1 how far up a thin crest this is (backlit glow)
       allow  0..1 how much of the real geometry behind may show through
       fp     the pixel's footprint on the water (m)
     returns (straight colour, alpha): the sheet blends over the bed it covers,
     so alpha is the light the surface and the column stop.

     The body is a medium, not a paint: absorption a and backscatter bb per
     metre (clear sea: red dies first; silt raises both and browns it),
     R-infinity = 0.33 bb / (a + bb) lit by the scene's own sun and sky, and
     Beer-Lambert transmittance over the path down to the bed and back up.
     Scalar alpha cannot tint what is behind per channel, so the sheet lets it
     through at the most-absorbed channel's transmittance and the colour adds
     each channel's remainder against a sand estimate: never a negative
     colour. */
  const SHADE_BASE = [
    "uniform vec3 uKeyDir;",
    "uniform vec3 uKeyRad;",
    "uniform vec3 uSkyAmb;",
    "uniform vec3 uGlintDir;",
    "uniform vec3 uGlintRad;",
    "uniform sampler2D uSkyTex;",
    "uniform vec4 uSkyTint;",
    "uniform vec3 uSkyLow;",
    "uniform vec3 uSkyHigh;",
    "uniform sampler2D uFoamTex;",
    "uniform sampler2D uFoamLace;",
    "uniform float uFoamLaceN;",       // its texels a metre
    "uniform vec2 uWindDir;",
    "uniform vec4 uWaveRough;",
    "uniform float uPixAng;",          // radians one pixel spans (the footprint's scale)
    "float cbzHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }",
    // value noise, lattice wrapped so the hash never sees a large coordinate
    "float cbzSNoise(vec2 p) {",
    "  vec2 i = mod(floor(p), 289.0), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
    "  vec2 i1 = mod(i + 1.0, 289.0);",
    "  return mix(mix(cbzHash(i), cbzHash(vec2(i1.x, i.y)), f.x), mix(cbzHash(vec2(i.x, i1.y)), cbzHash(i1), f.x), f.y);",
    "}",
    /* The dome's radiance along a reflected ray, as a rough surface sees it:
       the unresolved facets spread the lobe (a blurrier mip) and, seen at a
       grazing angle, turn their mean reflection up the sky (facets facing the
       eye are the ones it sees), so a rough far sea mirrors the darker sky
       above the horizon instead of the white haze on it. */
    "vec3 cbzSky(vec3 R, float m) {",
    "  float ry = max(R.y, 0.0);",
    "  ry += (1.0 - ry) * clamp(m * 1.1, 0.0, 0.55);",
    "  vec3 a = mix(uSkyLow, uSkyHigh, smoothstep(0.0, 0.55, ry));",
    "  if (uSkyTint.w > 0.5) {",
    // (the dome's horizon is painted with distant land and haze: a mirror
    // starts six degrees over it, and there is one gradient, not two that meet)
    "    vec3 d = normalize(vec3(R.x, sqrt(ry * ry + 0.011), R.z));",
    "    float u = atan(d.z, -d.x) * 0.15915494 + 0.5;",
    "    float v = 1.0 - acos(clamp(d.y, -1.0, 1.0)) * 0.31830989;",
    "    a = textureLod(uSkyTex, vec2(u, v), clamp(log2(1.0 + 82.0 * m), 0.0, 6.0)).rgb * uSkyTint.rgb;",
    "  }",
    "  return a;",
    "}",
    "float cbzSchlick(float c) { float x = 1.0 - clamp(c, 0.0, 1.0); float x2 = x * x; return 0.02 + 0.98 * x2 * x2 * x; }",
    /* GLITTER IS COUNTED, NOT PAINTED. The sun finds a few of the thousands of
       facets under a pixel, each for a moment: bright points with dark water
       between, as many as the lobe says (mean 1). Points keep to about a
       pixel and a half at any distance; far off there are many in each. */
    "float cbzSpk(vec2 q, float t) {",
    "  float h = cbzHash(mod(floor(q), 289.0)), g = fract(h * 113.0), a = 0.5 + 0.5 * sin(6.2831853 * (h * 7.0 + t * (0.35 + 0.9 * g)));",
    // (a few are bright, most are faint)
    "  a *= a; a *= a; a *= a * a; float b = fract(g * 57.0); b *= b; b *= b;",
    "  return a * b * (1.0 - smoothstep(0.20, 0.62, length(fract(q) - 0.5)));",
    "}",
    "float cbzSparks(vec2 p, float px, float fp, float t) {",
    "  float l = log2(max(min(px * 1.25, sqrt(px * fp)), 0.0025) * 1.1), c = exp2(floor(l));",
    "  return mix(0.22 + 58.0 * mix(cbzSpk(p / c, t), cbzSpk(p / (2.0 * c) + 31.7, t), fract(l)), 1.0, smoothstep(1.0, 9.0, fp));",
    "}",
    "float cbzGGX(float nh, float m2) { float d = nh * nh * (m2 - 1.0) + 1.0; return m2 / (3.14159265 * d * d); }",
    /* ONE FOAM LOOK. Foam is a raft of bubbles with holes in it: as it ages
       the holes open and run together, what is between them thins to torn
       strands, and the strands break. uFoamLace is that raft (3 m a tile, rank
       ordered: the top c of it is a cover of c). A diffuse body lit by the key
       and the sky, lumpy, so it greys under overcast and goes dark at night;
       every scale finer than ~3 pixels is its mean. */
    "vec4 cbzFoamLook(vec2 p, float cov, vec3 N, float fp, float t) {",
    "  cov = clamp(cov, 0.0, 1.0);",
    "  vec2 w1 = vec2(cbzSNoise(p * 0.62 + t * 0.05), cbzSNoise(p * 0.62 + 17.3 - t * 0.04)) - 0.5;",
    "  vec2 w2 = vec2(cbzSNoise(p * 2.7 - t * 0.10), cbzSNoise(p * 2.7 + 5.1 + t * 0.08)) - 0.5;",
    "  vec2 q = (p + w1 * 0.62 + w2 * 0.13) / 3.0;",
    // (its mip by the footprint: it is asked inside a branch, where the pixels beside this one may not be)
    "  float lod = max(0.0, log2(fp * uFoamLaceN + 0.001) - 0.6);",
    "  float v = textureLod(uFoamLace, q, lod).r;",
    "  float blot = cbzSNoise(p * 0.45 + 3.7) * 0.6 + cbzSNoise(p * 1.4 - 8.1) * 0.4;",
    "  float a = clamp(cov + (blot - 0.5) * 1.1 * (1.0 - 0.75 * cov) * smoothstep(0.0, 0.12, cov), 0.0, 1.0);",
    "  float s = min(0.05 + 10.0 * fp, 0.75), far = smoothstep(0.08, 0.40, fp);",
    "  float o = mix(smoothstep(1.0 - a - 0.3 * s, 1.0 - a + 0.7 * s, v), cov * 0.92, far);",
    "  float v2 = textureLod(uFoamLace, q + uKeyDir.xz * (0.010 + fp * 0.33), lod).r;",
    "  float lump = clamp((v - v2) * 1.5, -0.42, 0.42) * (1.0 - far);",
    "  float alb = 0.47 + 0.13 * o + 0.12 * (blot - 0.5);",
    "  vec3 lit = alb * (uKeyRad * max(0.42 * uKeyDir.y + 0.58 * dot(N, uKeyDir) + lump, 0.0) + uSkyAmb * (0.70 + 0.30 * N.y) * (1.0 + 0.5 * lump));",
    "  return vec4(lit, clamp(o, 0.0, 0.97));",
    "}",
  ].join("\n");
  // the sky, Fresnel, the sun's lobe, the foam: for any surface that is wet (world/water_shore.js puts it on sand)
  CBZ.waterShadeBaseGLSL = function () { return SHADE_BASE; };
  // the light on a floor at p, mean 1: the net sways, and here and there one gives way to the other
  const CAUSTIC_GLSL = [
    "float cbzCaustic(sampler2D tx, vec2 p, float t, float lod) {",
    "  vec2 w = vec2(sin(p.y * 1.9 + t * 1.3) + sin(p.x * 1.1 - t * 0.9), sin(p.x * 2.3 - t * 1.1) + sin(p.y * 1.3 + t * 0.7));",
    "  float k = 0.5 + 0.5 * sin(p.x * 0.9 + p.y * 0.5 + t * 0.8 + 2.0 * sin(p.y * 0.7 - t * 0.5));",
    "  return 6.0 * mix(textureLod(tx, p * 0.21 + w * 0.014 + t * vec2(0.031, 0.017), lod).r, textureLod(tx, vec2(p.y, -p.x) * 0.26 + w.yx * 0.016 + t * vec2(-0.023, 0.029), lod).g, smoothstep(0.2, 0.8, k));",
    "}",
  ].join("\n");
  const SHADE_GLSL = SHADE_BASE + "\nuniform sampler2D uCaustic;\n" + CAUSTIC_GLSL + "\n" + [
    /* ENCLOSED WATER, set by whoever shades it before the call (the sea's own
       main; 0 for everybody else):
         cbzStill  0 open water .. 1 a harbour, a canal, a river between walls.
                   It is silty and green-grey, and nobody sees its bed: the
                   clear water of a beach over sunlit sand, which is what a
                   depth of two metres means out at sea, stood white between
                   two quays.
         cbzBank   how high the far shore stands over it (a sine): houses and
                   walls, or trees round a lake. The lowest degrees of the
                   sky, the white haze on the horizon, are behind them, so a
                   flat view of such water shows the dark front opposite and
                   only its ripples show pieces of sky. */
    "float cbzStill = 0.0; float cbzBank = 0.0;",
    // a breaking wave, set the same way: its churn's own pattern (xy) and how much of it there is, the light in its lip
    "vec3 cbzChurn = vec3(0.0); float cbzLip = 0.0; float cbzPit = 0.0;",
    // the bearing the ripples of the sand under it lie across (0: say nothing about them)
    "vec2 cbzBedR = vec2(0.0);",
    "vec4 cbzWaterShade(vec3 P, vec2 fq, vec3 N, vec3 V, float mss, float depth, float turb, float foam, float crest, float allow, float fp, float t) {",
    "  float m2 = clamp(mss, 0.0004, 0.5); float m = sqrt(m2);",
    "  float ndv = max(dot(N, V), 0.0);",
    // a rough sea never shows a facet edge-on: at grazing the mean slope turns facets back toward the eye
    "  float F = cbzSchlick(max(ndv, 1.1 * m));",
    "  vec3 R = reflect(-V, N);",
    "  vec3 sky = cbzSky(R, m);",
    "  if (cbzBank > 0.0) {",
    "    float ry = max(R.y, 0.0); ry += (1.0 - ry) * clamp(m * 1.1, 0.0, 0.55);",
    "    sky = mix((uKeyRad * 0.42 + uSkyAmb * 0.6) * vec3(0.20, 0.185, 0.16), sky, smoothstep(0.35 * cbzBank, 1.7 * cbzBank, ry));",
    "  }",
    "#ifdef CBZ_PLANAR",
    "  sky = cbzPlanar(sky, P, V, R, m);",
    "#endif",
    "  turb = clamp(turb, 0.0, 1.0);",
    "  float aer = clamp(foam, 0.0, 1.0);",
    // a coast's water is never as clear as the ocean's: fine sand and life in it, and less of both farther out
    "#ifdef CBZ_OWN_FLOOR",
    "  float coast = 0.0;",
    "#else",
    "  float coast = 1.0 - smoothstep(6.0, 28.0, depth);",
    "#endif",
    // clear tropical water: red dies in metres, blue carries; little scatter.
    // Heavy tsunami silt is dark charcoal-umber-slate (harbour mud, asphalt grit,
    // pulverized organics), NOT bright milk-chocolate: dark reflective body lets
    // glossy sky Fresnel, specular ripples and crisp white foam POP like Miyako 2011.
    "  vec3 ab = vec3(0.35, 0.045, 0.02) + turb * vec3(2.35, 2.55, 3.05) + cbzStill * vec3(0.55, 0.42, 0.62) + coast * vec3(0.060, 0.042, 0.050);",
    // (2026-12-21: dark, not black. At 0.34 the body sent back 4% of the light and
    // a flooded lawn under a storm was a sheet of tar; at 0.8 it is the brown of
    // a river in spate, still far darker than the sky it mirrors.)
    "  vec3 bb = vec3(0.0035, 0.0045, 0.0055) + turb * vec3(0.80, 0.65, 0.48) + aer * vec3(0.32) + cbzStill * vec3(0.050, 0.055, 0.042) + coast * vec3(0.0030, 0.0045, 0.0040);",
    "  vec3 ext = ab + vec3(0.02) + turb * vec3(9.5) + aer * vec3(0.65) + cbzStill * vec3(0.8);",
    "  vec3 Rinf = 0.33 * bb / (ab + bb);",
    "  vec3 L = uKeyDir;",
    // a clear body is lit through the surface; a suspension scatters at the
    // surface, so its light follows the surface's relief
    "  vec3 E = mix(uKeyRad * max(L.y, 0.0) + uSkyAmb, uKeyRad * max(dot(N, L), 0.0) + uSkyAmb * (0.55 + 0.45 * N.y), turb);",
    "  float cosT = sqrt(max(0.0, 1.0 - (1.0 - ndv * ndv) / 1.7769));",
    "  float pf = 1.0 + 1.0 / max(cosT, 0.2);",
    "  vec3 Tr = exp(-ext * max(depth, 0.0) * pf);",
    "  vec3 body = Rinf * E * (1.0 - Tr);",
    // light through a thin crest, looking toward the light
    "  vec3 Lh = normalize(vec3(L.x, max(L.y, 0.0) * 0.3, L.z));",
    "  float back = pow(clamp(dot(-V, Lh), 0.0, 1.0), 4.0);",
    "  body += uKeyRad * exp(-ext * 1.2) * (0.07 * back * clamp(crest, 0.0, 4.0) * (1.0 - 0.7 * turb));",
    "  body += (uKeyRad * (0.55 + 0.9 * back) + uSkyAmb) * exp(-(ab + vec3(0.10, 0.02, 0.10)) * 2.2) * (0.16 * cbzLip);",
    /* What lies behind the sheet shows through it only as far as physics
       lets it: (1 - Fresnel) of the surface (the flat one too, so a grazing
       view is a mirror) times the transmittance along the refracted path
       down the column. Near the eye the column is the first 2.5 m (a
       swimmer, a hull below its waterline); from ~30 m out it is the real
       depth, so deep water is opaque and only shallows show their sand. */
    "  float eyeD = length(cameraPosition - P);",
    // (blended on the column itself over a long range: a jump from 2.5 m to
    // the real depth a few metres out drew a disc on the sea round the camera)
    "  float colD = mix(min(max(depth, 0.0), 2.5), max(depth, 0.0), smoothstep(10.0, 90.0, eyeD));",
    "  vec3 TrV = exp(-ext * colD * pf);",
    "  float tb = TrV.g * clamp(allow, 0.0, 1.0);",
    // Refraction bends a low sight line steeply down, so from near the
    // surface you see the bed under the water in front of you, never a rock
    // or a reef far off under it. The rasteriser's ray runs on straight, so
    // deep water only shows what is behind it when you look down into it;
    // a film or the shallows (the bed is right there) show at any angle.
    "  tb *= mix(1.0, smoothstep(0.22, 0.55, abs(V.y)), smoothstep(0.3, 1.5, depth));",
    "  float Fs = max(F, cbzSchlick(abs(V.y)));",
    "  float kc = 1.0 - smoothstep(colD, colD + 1.0, depth);",
    "#ifdef CBZ_OWN_FLOOR",
    "  vec3 bedEst = vec3(0.36, 0.33, 0.26) * E;",
    "#else",
    "  vec3 bedEst = E;",
    // sand where the bent ray meets it: the net of light on it, and its ripples
    "  if (kc > 0.01 && depth < 9.0 && turb < 0.9) {",
    "    vec3 rt = refract(-V, N, 0.75); vec2 bp = P.xz + rt.xz * (max(depth, 0.0) / max(0.3, -rt.y));",
    "    float lit = 1.0, sky2 = 1.0, lod = log2(fp + 0.001);",
    "    if (fp < 0.06 && dot(cbzBedR, cbzBedR) > 0.0) {",
    "      vec2 q = vec2(bp.x * cbzBedR.y - bp.y * cbzBedR.x, dot(bp, cbzBedR)) + (vec2(cbzSNoise(bp * 0.53 + 7.7), cbzSNoise(bp * 0.11)) - 0.5) * 1.6;",
    "      vec2 r = textureLod(uCaustic, q / 4.8, max(0.0, lod + 5.74)).ba;",
    "      float rk = 0.4 * smoothstep(0.25, 0.6, cbzSNoise(bp * 0.19 + 3.3)) * (1.0 - smoothstep(0.03, 0.06, fp)), rs = (r.x * 1.6 - 0.8) * rk;",
    "      lit = max(0.0, 1.0 - rs * dot(L.xz, cbzBedR) / max(0.25, L.y)) * inversesqrt(1.0 + rs * rs); sky2 = 1.0 + (r.y - 0.667) * 0.9 * rk;",
    "    }",
    "    float c = 1.0 + (min(3.0, cbzCaustic(uCaustic, bp, t, max(1.6, lod + 6.4))) - 1.0) * 0.55 * smoothstep(0.05, 0.6, depth) * (1.0 - smoothstep(0.7, 1.7, depth)) * (1.0 - cbzStill) * (1.0 - 0.8 * smoothstep(0.05, 0.25, fp));",
    "    bedEst = uKeyRad * max(L.y, 0.0) * lit * c + uSkyAmb * sky2;",
    "  }",
    "  bedEst *= vec3(0.25, 0.225, 0.175);",
    "#endif",
    /* NEVER A NEGATIVE COLOUR. What lies behind shows at one strength tb for
       all three channels, and the colour made up each channel's difference
       (Tr - tb) against the sand estimate. tb is the GREEN transmittance and
       red dies first, so over a metre or more of clear water the red make-up
       went negative; divided by a small alpha and run through the tone curve
       (RRTAndODTFit comes out positive for negative input) it lit the clear
       shallows hot pink and magenta. Where the estimate applies (kc), tb now
       drops to the most-absorbed channel's transmittance and each channel's
       remainder is added as light, so the sand still gets kc*Tr + (1-kc)*tb
       per channel and nothing is ever negative. Unchanged wherever no
       channel was short. The pool (CBZ_OWN_FLOOR) keeps the green
       see-through: it composites its own tiled floor per channel in the same
       opaque fragment, and its tiles and caustic web need that strength. */
    "#ifdef CBZ_OWN_FLOOR",
    "  float tMin = tb;",
    "#else",
    "  float tMin = min(tb, min(Tr.r, min(Tr.g, Tr.b)));",
    "#endif",
    "  tb = mix(tb, tMin, kc);",
    "  vec3 sub = body + (Tr - tMin) * bedEst * kc;",
    "  vec3 col = mix(sub, sky, F);",
    // ONE lobe for the sun or the moon, as wide as the slope the pixel cannot
    // resolve; the glitter in it comes from the per-pixel normal
    "  vec3 H = normalize(uGlintDir + V);",
    "  float nh = max(dot(N, H), 0.0), vh = max(dot(V, H), 0.05), nl = max(dot(N, uGlintDir), 0.0);",
    "  float spec = 3.14159265 * cbzGGX(nh, m2) * cbzSchlick(vh) * nl / (4.0 * vh * vh);",
    // (its own path and nothing beside it: how steep a facet has to be to send it here, against how steep this sea's are)
    "  spec *= 1.0 - smoothstep(0.14, 0.32, sqrt(max(0.0, 1.0 - H.y * H.y)) / max(H.y, 0.05));",
    // (by the eye a glint is a shape on a ripple, which the normal draws; only farther off is it a point)
    "  if (spec > 0.004) col += uGlintRad * spec * mix(1.0, cbzSparks(P.xz, eyeD * uPixAng, fp, t), 0.6 * smoothstep(9.0, 40.0, eyeD));",
    // (no foam, no look at it: it was four noises and two pictures for every pixel of the sea)
    "  float foA = 0.0;",
    "  if (foam > 0.002) {",
    // (a steep front turns its face to the eye: finer than the flat sea round it)
    "    float ff = min(fp, eyeD * uPixAng / max(ndv, 0.05));",
    "    vec4 fo = cbzChurn.z < 0.99 ? cbzFoamLook(fq, foam, N, ff, t) : vec4(0.0);",
    "    if (cbzChurn.z > 0.01) { vec4 c = cbzFoamLook(cbzChurn.xy, foam, N, ff, t * 3.0); c.rgb *= 1.0 - cbzPit * vec3(1.0, 0.94, 0.88); fo = mix(fo, c, cbzChurn.z); }",
    "    col = mix(col, fo.rgb, fo.a); foA = fo.a;",
    "  }",
    "  float alpha = 1.0 - (1.0 - Fs) * tb * (1.0 - foA);",
    "  return vec4(col / max(alpha, 0.02), alpha);",
    "}",
    /* THE SURFACE FROM BELOW. Everything above the water stands in a window of
       49 degrees round the zenith: refract() carries the ray out, the sky is
       read there, and Schlick takes the light away towards the window's rim.
       Outside it the surface is a mirror of what is under it, never one tone:
       the mirrored ray runs down to the bed (depth) through its own length of
       water, so over sand it is bright where a wave tips it down and the blue
       of the distance where it lies flat, and in the deep it goes from that
       blue to near black. Every ripple slides the one over the other, which
       is what one sees moving. The web of the focused light lies on both.
       (P: where on the surface; eye: how deep the lens is; caustics were an
       additive sheet of their own 190 m across, laid flat through the waves.) */
    "vec4 cbzWaterShadeUnder(vec3 P, vec3 N, vec3 V, float mss, vec3 medium, float depth, float foam, float fp, float t) {",
    "  float eyeD = length(cameraPosition - P), eye = max(0.0, P.y - cameraPosition.y);",
    "  float lod = max(0.0, log2(fp * 54.0 + 0.001));",
    "  vec2 q1 = P.xz * 0.21 + vec2(t * 0.031, t * 0.017), q2 = vec2(P.z, -P.x) * 0.17 + vec2(-t * 0.023, t * 0.029);",
    "  float a = textureLod(uFoamTex, q1, lod).r, b = textureLod(uFoamTex, q2, lod).r;",
    "  float fine = 1.0 - smoothstep(18.0, 60.0, eyeD);",
    // the small ripples of the wind, which the footprint of the sea's own rows leaves out in a harbour
    "  vec2 rp = vec2(cbzSNoise(P.xz * 1.7 + vec2(t * 0.55, t * 0.2)) - cbzSNoise(P.xz * 1.1 - vec2(t * 0.3, t * 0.42)), cbzSNoise(P.zx * 1.5 + vec2(t * 0.35, -t * 0.5)) - cbzSNoise(P.zx * 0.9 + vec2(-t * 0.25, t * 0.33)));",
    "  vec3 n = -normalize(N + vec3(rp.x, 0.0, rp.y) * 0.20 * fine);",
    "  float cw = clamp(dot(n, V), 0.02, 1.0);",
    "  float k = 1.0 - 1.7769 * (1.0 - cw * cw);",
    "  float ct = sqrt(max(k, 0.0)), x = 1.0 - ct;",
    "  float win = (1.0 - x * x * x * x * x) * smoothstep(-0.02, 0.10 + 2.0 * mss, k);",
    "  vec3 rt = k > 0.0 ? refract(-V, n, 1.333) : vec3(-V.x, 0.0, -V.z);",
    "  vec3 ru = normalize(rt + vec3(0.0, 0.002, 0.0));",
    "  vec3 thru = exp(-vec3(0.075, 0.026, 0.014) * eye);",
    "  vec3 skyW = (cbzSky(ru, sqrt(clamp(mss, 0.0004, 0.5))) * 1.1 + uGlintRad * (pow(max(dot(ru, uGlintDir), 0.0), 220.0) * 3.0 + pow(max(dot(ru, uGlintDir), 0.0), 14.0) * 0.16)) * thru;",
    // the mirror: down to the bed and what is left of its light, or the dark under it
    "  vec3 r = reflect(-V, n); float down = max(-r.y, 0.015);",
    "  float len = depth / down;",
    "  vec3 E = (uKeyRad * max(uKeyDir.y, 0.0) + uSkyAmb) * exp(-vec3(0.075, 0.026, 0.014) * depth);",
    "  vec2 hit = P.xz + r.xz * min(len, 60.0);",
    "  float web = min(textureLod(uFoamTex, hit * 0.21 + vec2(t * 0.031, t * 0.017), lod + 1.0).r, textureLod(uFoamTex, vec2(hit.y, -hit.x) * 0.17 + vec2(-t * 0.023, t * 0.029), lod + 1.0).r);",
    "  vec3 bed = vec3(0.36, 0.33, 0.26) * E * (0.62 + 1.6 * web * exp(-0.12 * depth));",
    "  vec3 col = medium * mix(1.0, 0.22, smoothstep(0.02, 0.75, down));",
    "  col = mix(col, bed, exp(-vec3(0.16, 0.075, 0.06) * len));",
    "  col = mix(col, skyW, win);",
    // the light where the waves gather it, seen on their underside
    "  float g = min(a, b); g = g * g * fine * exp(-eye * 0.10);",
    "  col += (uKeyRad * 0.30 + uSkyAmb * 0.25) * thru * g * (0.5 + win);",
    // foam seen from under it: white from the light through it at the rim, a shadow in the window
    "  col = mix(col, E * 0.42, clamp(foam, 0.0, 1.0) * 0.7);",
    "  return vec4(col, 1.0);",
    "}",
  ].join("\n");
  CBZ.waterShadeGLSL = function () { return SHADE_GLSL; };

  /* WET GROUND, for an alpha-blended overlay over whatever ground is drawn
     under it: returns (A, B) with the result A + B * ground. Bottom up:
     a deposit (lit albedo, cover), the soaking (water in the pores darkens
     what is under it by ~45%), something lying on top (weed: lit colour,
     cover), and the water on it through cbzWaterShade: a film of a few
     millimetres where soaked (the gloss: sky by Fresnel and the sun lobe),
     real standing water where `film` is centimetres. Blend with
     alpha = 1 - B, colour = A / alpha. Needs CBZ.waterShadeGLSL() first. */
  CBZ.waterWetGroundGLSL = function () {
    return [
      "vec4 cbzWetGround(vec3 P, vec3 N, vec3 V, float soak, float film, vec3 depAlb, float depCover, vec3 topC, float topCover, float turbW, float fp, float t) {",
      "  vec3 E = uKeyRad * max(dot(N, uKeyDir), 0.0) + uSkyAmb * (0.55 + 0.45 * N.y);",
      "  vec3 A = depCover * depAlb * E; float B = 1.0 - depCover;",
      "  float dk = 0.45 * clamp(soak, 0.0, 1.0);",
      "  A *= 1.0 - dk; B *= 1.0 - dk;",
      "  A = A * (1.0 - topCover) + topC * E * topCover * (1.0 - 0.3 * soak); B *= 1.0 - topCover;",
      "  float flatW = smoothstep(0.004, 0.03, film);",
      "  float cw = max(clamp(soak, 0.0, 1.0), smoothstep(0.0, 0.004, film));",
      "  vec3 Nw = normalize(mix(N, vec3(0.0, 1.0, 0.0), flatW));",
      "  vec4 sh = cbzWaterShade(P, P.xz, Nw, V, mix(0.03, 0.003, flatW), film + 0.002 * soak, turbW, 0.0, 0.0, 1.0, fp, t);",
      "  float k = cw * sh.a;",
      "  A = cw * sh.rgb * sh.a + (1.0 - k) * A; B *= 1.0 - k;",
      "  return vec4(A, B);",
      "}",
    ].join("\n");
  };

  // The sea's own pieces: shore surf, whitecaps, contact foam, flow ripples, lamps.
  function seaFragLib() {
    return [
      SHADE_GLSL,
      "uniform vec4 uSwash;",          // w storm surge (m)
      "uniform vec4 uWater2;",
      foamGLSL(),
      CBZ.shorePixelGLSL(),
      /* ON THE LAND A SURGE COVERED there is no beach to break on: torn rafts
         of broken water sliding through, brown water between. */
      "float cbzFloodFoam(vec2 p, float depth, float t) {",
      "  float land = smoothstep(0.15, 0.6, uSwash.w) * (1.0 - smoothstep(uSwash.w - 0.25, uSwash.w + 0.35, depth));",
      "  if (land <= 0.0) return 0.0;",
      "  vec2 dr = uWindDir * t * 0.9;",
      "  float raft = smoothstep(0.56, 0.82, cbzSNoise(p * 0.17 - dr * 0.17) * 0.65 + cbzSNoise(p * 0.61 - dr * 0.61) * 0.35);",
      "  return land * (raft * 0.36 + 0.27 * (1.0 - smoothstep(0.0, 0.16, depth)));",
      "}",
      // the far tile at p: (slope, share of its variance this pixel averages away)
      "uniform sampler2D uSeaFar;",
      "vec3 cbzSeaFar(vec2 p, float t, vec2 w) {",
      "  vec2 q = vec2(dot(p, w), p.y * w.x - p.x * w.y);",
      "  vec3 a = texture(uSeaFar, q / 48.0 - vec2(t * 0.0625, 0.0)).xyz; vec2 s = a.xy * 6.0 - 3.0; float v = a.z * 9.0 - dot(s, s);",
      LOW_WATER ? "" : [
        "  vec3 b = texture(uSeaFar, vec2(q.x * 0.878 + q.y * 0.479, q.y * 0.878 - q.x * 0.479) / 31.0 - vec2(t * 0.0775, 0.0) + 0.37).xyz; vec2 r = b.xy * 6.0 - 3.0;",
        "  s = (s + vec2(r.x * 0.878 - r.y * 0.479, r.x * 0.479 + r.y * 0.878)) * 0.7071; v = 0.5 * (v + b.z * 9.0 - dot(r, r));",
      ].join("\n"),
      "  return vec3(w * s.x + vec2(-w.y, w.x) * s.y, clamp(v, 0.0, 1.0));",
      "}",
      // Whitecaps: steep crests (low Jacobian) only, more with the wind; far
      // away, where the crests are sub-pixel, their mean cover.
      "float cbzWhitecap(float J, float hN, float fp, vec2 p, float t) {",
      "  float cap = uWaveRough.y;",
      "  if (cap < 0.002) return 0.0;",
      "  float thr = mix(0.42, 0.10, sqrt(cap));",
      "  float c = smoothstep(thr, thr + 0.12, 1.0 - J) * smoothstep(0.05, 0.55, hN) * clamp(cap * 8.0, 0.0, 1.0);",
      // breaking is patchy along a crest: irregular patches, never a ruled claw
      "  c *= smoothstep(0.3, 0.7, cbzSNoise(p * 0.11 + vec2(t * 0.03, -t * 0.02)) * 0.7 + cbzSNoise(p * 0.37 - t * 0.05) * 0.3);",
      "  return mix(c, cap * 0.35, smoothstep(0.8, 10.0, fp));",
      "}",
      /* Short low ripples riding a current (rivers, the flood on the land):
         three rows across the flow, half carried by it and half standing
         against it (the waves a bed pins in fast water). (slope x, slope z, foam) */
      "vec3 cbzFlowRipple(vec2 p, vec2 v, float k, float fp, float t) {",
      "  float sp = length(v);",
      "  if (sp < 0.02 || k <= 0.0) return vec3(0.0);",
      "  vec2 d = v / sp; vec2 c = vec2(-d.y, d.x);",
      "  vec3 o = vec3(0.0);",
      "  for (int i = 0; i < 3; i++) {",
      "    float fi = float(i);",
      "    float lam = 1.7 * pow(0.6, fi);",
      "    float f = smoothstep(2.5 * fp, 4.0 * fp, lam);",
      "    if (f <= 0.0) break;",
      "    vec2 dir = normalize(d + c * (fi - 1.0) * 0.35);",
      "    float kk = " + gnum(TAU) + " / lam;",
      "    float ph = mod(fi, 2.0) < 0.5 ? kk * dot(dir, p - v * t) : kk * dot(dir, p) + fi * 1.7;",
      "    float a = (0.06 + 0.05 * min(sp, 4.0)) * k * f / kk;",
      "    o.xy += dir * (kk * a * cos(ph));",
      "    o.z = max(o.z, smoothstep(0.7, 1.0, sin(ph)) * smoothstep(1.5, 4.0, sp) * k);",
      "  }",
      "  return o;",
      "}",
      "uniform vec4 uSeaLamps[" + SEA_LAMPS + "];",
      "uniform vec4 uSeaLampC;",
      "vec3 cbzLampGlints(vec3 N, vec3 V, vec3 P, float m2) {",
      "  float acc = 0.0;",
      "  for (int i = 0; i < " + SEA_LAMPS + "; i++) {",
      "    if (float(i) >= uSeaLampC.w) break;",
      "    vec4 Lp = uSeaLamps[i];",
      "    vec3 Ld = Lp.xyz - P;",
      "    float dl = length(Ld);",
      "    vec3 Lu = Ld / max(dl, 0.01);",
      "    vec3 H = normalize(Lu + V);",
      "    float vh = max(dot(V, H), 0.05);",
      "    acc += cbzGGX(max(dot(N, H), 0.0), max(m2, 0.002)) * cbzSchlick(vh) * max(dot(N, Lu), 0.0) / (4.0 * vh * vh) * Lp.w / (1.0 + dl * 0.012);",
      "  }",
      "  return uSeaLampC.rgb * acc;",
      "}",
    ].join("\n");
  }
  CBZ.waterFragmentDecl = function () {
    return [commonDecl(), wakeDecl(), seaFragLib(), "varying vec4 vSeaP;"].join("\n");
  };
  CBZ.waterClarityGLSL = function () { return "uniform vec4 uClarity;"; };

  // ============================================================
  //  5. SHARED UNIFORMS
  // ============================================================
  // Never through UniformsUtils.merge(): it clones every value and severs the
  // references the drivers write through. Only the fog block is cloned.
  CBZ.waterCommonUniforms = function () {
    const u = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    const Lt = CBZ.waterLightUniforms();
    for (const k in Lt) u[k] = Lt[k];
    // the old names, the same objects (sheets that shade themselves read them)
    u.uSunDir = Lt.uKeyDir;
    u.uSunColor = Lt.uKeyRad;
    u.uSeaTime = { value: 0 };
    u.uSeaY = { value: CBZ.SEA_Y != null ? CBZ.SEA_Y : SEA_Y_FALLBACK };
    // a sheet's own tint hook (no water shader reads it; kept for callers)
    u.uSeaColor = { value: new THREE.Color(0x0a2a33) };
    u.uSeaLandMask = { value: null };
    u.uSeaLandBounds = { value: new THREE.Vector4(0, 0, 1, 1) };
    u.uSeaHasLandMask = { value: 0 };
    // The shoreline cut: the field's R ramp is discarded above this. Raising
    // it walks the waterline inland (a surge); 0.5 is the real coast.
    u.uShoreCut = { value: 0.5 };
    u.uSeaCutK = { value: 1 / 9 };           // the field's R runs from one end to the other in so many metres
    u.uSeaFront = { value: new THREE.Vector4(0, 0, 1, 0) };
    u.uSeaFrontS = { value: new THREE.Vector3(-1e9, 0, 0) };
    u.uSeaLee = { value: new THREE.Vector4(0, 0, 0, 1) };
    u.uSeaLee2 = { value: new THREE.Vector4(20, 0, 0, 0) };
    u.uInlandBodies = { value: inlandVecs };
    u.uWaterImpulses = { value: surfaceImpulses };
    u.uWaterImpulseShapes = { value: surfaceImpulseShapes };
    u.uImpLive = { value: 0 };
    u.uRowA = { value: rowA };
    u.uRowTail = { value: rowTail };
    u.uRowK = { value: rowK };
    u.uDetailA = { value: detailAmp };
    u.uDetailV = { value: detailVar };
    u.uWaveCtl = { value: waveCtl };
    u.uWaveSum = { value: waveSum };
    // x swell / y wind multiplier (an island's sea state), z the mesh spacing
    // floor, w the longest row this surface draws
    u.uSeaMul = { value: new THREE.Vector4(1, 1, 0, 1e5) };
    u.uSwash = { value: new THREE.Vector4(0, 0, 0, 0) };
    u.uSeaLamps = { value: [] };
    for (let i = 0; i < SEA_LAMPS; i++) u.uSeaLamps.value.push(new THREE.Vector4(0, -1e4, 0, 0));
    u.uSeaLampC = { value: new THREE.Vector4(1.0, 0.72, 0.42, 0) };
    u.uWater2 = { value: water2 };
    u.uFoamA = { value: foamA };
    u.uFoamB = { value: foamB };
    u.uFlowA = { value: flowA };
    u.uFlowB = { value: flowB };
    // x see-through allowance, z/w the distance window it lives in
    u.uClarity = { value: new THREE.Vector4(translucentOn() ? 1 : 0, 0, CLARITY_NEAR, CLARITY_FAR) };
    Object.assign(u, CBZ.shoreUniforms());
    if (typeof CBZ.waterWakeUniforms === "function") { try { Object.assign(u, CBZ.waterWakeUniforms()); } catch (e) {} }
    return u;
  };

  // Per-frame driver for any sea material's uniform block.
  CBZ.waterDriveCommonUniforms = function (u) {
    if (!u) return;
    // Skip per-frame specular/wave uniform updates when the sea is hidden and
    // camera is far inland; resumes immediately the frame seaShown flips true
    // or the camera approaches water. Always runs at least once for init.
    if (u._cbzDrivenOnce && seaHiddenFarInland()) return;
    u._cbzDrivenOnce = true;
    sceneTick();
    if (u.uSeaTime) u.uSeaTime.value = CBZ.waterClock();
    if (u.uImpLive) u.uImpLive.value = CBZ.waterImpulsesLive(u.uSeaTime ? u.uSeaTime.value : undefined) ? 1 : 0;
    if (u.uSeaY && !u.fixedSeaY) u.uSeaY.value = seaY();
    const ramp = CBZ.citySeaRamp || 9;
    if (u.uSeaCutK) u.uSeaCutK.value = 1 / ramp;
    if (u.uShoreCut) u.uShoreCut.value = 0.5 + shoreCutM(_surge) / ramp;
    if (u.uSeaFront) {
      const e = CBZ.waterEventGet ? CBZ.waterEventGet() : null;
      const lee = e && e.lee && e.lee.on ? e.lee : null;
      if (e && (e.aheadDrop > 0.001 || lee)) {
        u.uSeaFront.value.set(+e.cx || 0, +e.cz || 0, +e.dx || 0, +e.dz || 0);
        u.uSeaFrontS.value.set(Number.isFinite(e.frontS) ? +e.frontS : -1e9, Math.max(0, +e.aheadDrop || 0), _surge);
      } else u.uSeaFrontS.value.y = 0;
      if (u.uSeaLee) {
        if (lee) {
          u.uSeaLee.value.set(+lee.b || 0, +lee.a || 0, +lee.lc || 0, Math.max(1, +lee.lw || 1));
          u.uSeaLee2.value.set(Math.max(1, +lee.d0 || 20), +lee.sMid || 0, +lee.sMax || 0, 1);
        } else u.uSeaLee2.value.w = 0;
      }
    }
    if (u.uSwash) u.uSwash.value.w = Math.max(0, _surge);
    if (u.uClarity) {
      u.uClarity.value.x = translucentOn() && !u.noClarity ? 1 : 0;
      u.uClarity.value.z = CLARITY_NEAR; u.uClarity.value.w = CLARITY_FAR;
    }
    if (u.pond) return;
    veilDrive(u);
    causticDrive(u);
  };

  /* THE VEIL — what the water column does to a body seen through it. A
     submerged animal's own materials are patched with one Beer-Lambert term
     over the length of water between it and the eye (|CP| b / (a + b) for an
     eye a above and a fragment b below the surface), fading it toward the
     colour deep water has under the live light. Cached clone per source
     material; chained onto any onBeforeCompile it already has. The camera
     under water is world/water_underwater.js's business, so the veil stands
     down there. The eye is rebuilt from viewMatrix because Lambert materials
     are not sent cameraPosition. */
  const VEIL_U = {
    uVeilSeaY: { value: 0 },
    uVeilK: { value: VEIL_K },
    uVeilColor: { value: new THREE.Color(0x11384f) },
  };
  CBZ.waterVeilUniforms = VEIL_U;
  const _veilCache = new WeakMap();
  function veilBefore(shader) {
    if (shader.vertexShader.indexOf("#include <project_vertex>") < 0) return;
    if (shader.vertexShader.indexOf("#include <common>") < 0) return;
    if (shader.fragmentShader.indexOf("#include <tonemapping_fragment>") < 0) return;
    if (shader.fragmentShader.indexOf("#include <common>") < 0) return;
    shader.uniforms.uVeilSeaY = VEIL_U.uVeilSeaY;
    shader.uniforms.uVeilK = VEIL_U.uVeilK;
    shader.uniforms.uVeilColor = VEIL_U.uVeilColor;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCbzVeilW;")
      .replace("#include <project_vertex>",
        "#include <project_vertex>\n" +
        "vec4 cbzVeilP = vec4( transformed, 1.0 );\n" +
        "#ifdef USE_INSTANCING\n  cbzVeilP = instanceMatrix * cbzVeilP;\n#endif\n" +
        "vCbzVeilW = ( modelMatrix * cbzVeilP ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>",
        "#include <common>\nvarying vec3 vCbzVeilW;\nuniform float uVeilSeaY;\nuniform float uVeilK;\nuniform vec3 uVeilColor;")
      .replace("#include <tonemapping_fragment>",
        "vec3 cbzVeilEye = -vec3( dot( viewMatrix[0].xyz, viewMatrix[3].xyz ),\n" +
        "                         dot( viewMatrix[1].xyz, viewMatrix[3].xyz ),\n" +
        "                         dot( viewMatrix[2].xyz, viewMatrix[3].xyz ) );\n" +
        "float cbzAC = cbzVeilEye.y - uVeilSeaY;\n" +
        "float cbzBP = vCbzVeilW.y - uVeilSeaY;\n" +
        "if ( uVeilK > 0.0 && cbzAC > 0.0 && cbzBP < 0.0 ) {\n" +
        "  float cbzL = length( vCbzVeilW - cbzVeilEye ) * ( -cbzBP ) / max( 0.05, cbzAC - cbzBP );\n" +
        "  gl_FragColor.rgb = mix( uVeilColor, gl_FragColor.rgb, exp( -cbzL * uVeilK ) );\n" +
        "}\n#include <tonemapping_fragment>");
  }
  CBZ.waterVeilMaterial = function (mat) {
    if (!mat || !translucentOn()) return mat;
    if (mat.userData && mat.userData.cbzVeiled) return mat;
    const hit = _veilCache.get(mat);
    if (hit) return hit;
    if (mat.isShaderMaterial || mat.isRawShaderMaterial) return mat;
    let clone;
    try { clone = mat.clone(); } catch (e) { return mat; }
    const prev = mat.onBeforeCompile;
    const prevSrc = (prev && prev !== THREE.Material.prototype.onBeforeCompile) ? String(prev) : "";
    clone.onBeforeCompile = prev
      ? function (sh) { prev.call(this, sh); veilBefore(sh); }
      : veilBefore;
    clone.customProgramCacheKey = function () { return "cbzVeil|" + prevSrc; };
    clone.userData = Object.assign({}, clone.userData, { cbzVeiled: true });
    clone.needsUpdate = true;
    _veilCache.set(mat, clone);
    _veilCache.set(clone, clone);
    return clone;
  };
  CBZ.waterVeilApply = function (obj) {
    if (!obj || !translucentOn()) return false;
    let n = 0;
    obj.traverse(function (o) {
      if (!o.isMesh && !o.isSkinnedMesh) return;
      const m = o.material;
      if (!m) return;
      if (Array.isArray(m)) {
        let changed = false;
        const out = m.map(function (x) { const y = CBZ.waterVeilMaterial(x); if (y !== x) changed = true; return y; });
        if (changed) { o.material = out; n++; }
      } else {
        const y = CBZ.waterVeilMaterial(m);
        if (y !== m) { o.material = y; n++; }
      }
    });
    return n > 0;
  };
  function veilDrive() {
    VEIL_U.uVeilK.value = translucentOn() ? VEIL_K : 0;
    let y = seaY();
    if (CBZ.game && CBZ.islandModeOn && CBZ.islandModeOn(CBZ.game.mode) && CBZ.survSeaMeanY) {
      const iy = CBZ.survSeaMeanY();
      if (Number.isFinite(iy)) y = iy;
    }
    VEIL_U.uVeilSeaY.value = y;
    VEIL_U.uVeilColor.value.copy(_bodyC);
  }

  // ============================================================
  //  6. THE FOAM TILE AND THE CAUSTIC TILE (procedural, deterministic)
  // ============================================================
  // Foam: R and G are two bubble laces (cell walls of Worley noise at two
  // scales each, different seeds), histogram-flattened to 0..1 so a cover of
  // c keeps exactly the top c of the pattern. Tileable, integer-hashed.
  /* The froth: round holes of four sizes (60, 23, 10 and 4 cm across), big and
     small beside each other, summed and rank ordered so a cover of c keeps
     exactly the top c of it. */
  function foamLace() {
    const N = CBZ.deviceClass === "phone" ? 256 : 512, n2 = N * N, V = new Float32Array(n2);
    const ih = function (x, y, s) {
      let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };
    [[5, 0.46, 0.45], [13, 0.30, 0.45], [31, 0.17, 0.45], [70, 0.07, 0.3]].forEach(function (c) {
      const C = c[0], W = C + 2, PX = new Float32Array(W * W), PY = new Float32Array(W * W), PW = new Float32Array(W * W);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
        const a = (i + C - 1) % C, b = (j + C - 1) % C, q = j * W + i;
        PX[q] = i - 1 + ih(a, b, C); PY[q] = j - 1 + ih(a, b, C + 7); const w = 1 + c[2] * (ih(a, b, C + 3) * 2 - 1); PW[q] = 1 / (w * w);
      }
      for (let y = 0; y < N; y++) {
        const v = (y + 0.5) / N * C, iy = v | 0;
        for (let x = 0; x < N; x++) {
          const u = (x + 0.5) / N * C, q0 = iy * W + (u | 0);
          let f1 = 1e9, f2 = 1e9;
          for (let r = q0; r < q0 + 3 * W; r += W) for (let q = r; q < r + 3; q++) {
            const a = PX[q] - u, b = PY[q] - v, d = (a * a + b * b) * PW[q];
            if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
          }
          V[y * N + x] += c[1] * Math.sqrt(f1 / f2);
        }
      }
    });
    const H = new Uint32Array(4096), rank = new Uint8Array(4096), data = new Uint8Array(n2);
    for (let i = 0; i < n2; i++) H[Math.min(4095, V[i] * 4096 | 0)]++;
    for (let k = 0, sum = 0; k < 4096; k++) { sum += H[k]; rank[k] = Math.round(255 * sum / n2); }
    for (let i = 0; i < n2; i++) data[i] = rank[Math.min(4095, V[i] * 4096 | 0)];
    const t = new THREE.DataTexture(data, N, N, THREE.RedFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.name = "cbz-foam-lace"; t.needsUpdate = true;
    return t;
  }
  let foamTex = null;
  CBZ.waterFoamTexture = function () {
    if (foamTex) return foamTex;
    const N = 128;
    const ih = function (x, y, s) {
      let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };
    function walls(C, seed, out, wgt, width) {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / N * C, v = y / N * C, ix = Math.floor(u), iy = Math.floor(v);
        let f1 = 1e9, f2 = 1e9;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const cx = ix + dx, cy = iy + dy;
          const wx = ((cx % C) + C) % C, wy = ((cy % C) + C) % C;
          const px = cx + ih(wx, wy, seed), py = cy + ih(wx, wy, seed + 7);
          const d = (px - u) * (px - u) + (py - v) * (py - v);
          if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
        }
        const e = Math.sqrt(f2) - Math.sqrt(f1);
        const w = Math.max(0, 1 - e / width);
        const i = y * N + x;
        out[i] = Math.max(out[i], w * wgt);
      }
    }
    function flatten(a) {
      const idx = new Uint32Array(a.length);
      for (let i = 0; i < idx.length; i++) idx[i] = i;
      idx.sort(function (p, q) { return a[p] - a[q] || p - q; });
      const o = new Float32Array(a.length);
      for (let r = 0; r < idx.length; r++) o[idx[r]] = r / (idx.length - 1);
      return o;
    }
    const A = new Float32Array(N * N), B = new Float32Array(N * N);
    walls(6, 11, A, 1.0, 0.42); walls(17, 29, A, 0.82, 0.38);
    walls(5, 43, B, 1.0, 0.45); walls(13, 71, B, 0.85, 0.40);
    for (let i = 0; i < N * N; i++) { A[i] += ih(i, 3, 5) * 0.06; B[i] += ih(i, 9, 2) * 0.06; }
    const fa = flatten(A), fb = flatten(B);
    const data = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) {
      data[i * 4] = Math.round(fa[i] * 255); data[i * 4 + 1] = Math.round(fb[i] * 255);
      data[i * 4 + 2] = 0; data[i * 4 + 3] = 255;
    }
    foamTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    foamTex.wrapS = foamTex.wrapT = THREE.RepeatWrapping;
    foamTex.magFilter = THREE.LinearFilter;
    foamTex.minFilter = THREE.LinearMipmapLinearFilter;
    foamTex.generateMipmaps = true;
    foamTex.name = "cbz-water-foam";
    foamTex.needsUpdate = true;
    return foamTex;
  };

  // A tiling multi-direction ripple normal map. The sea no longer uses it
  // (its normal is analytic); world/water_wake.js's sheets still sample it.
  let rippleTex = null;
  CBZ.waterRippleTexture = function () {
    if (rippleTex) return rippleTex;
    const N = 256;
    const data = new Uint8Array(N * N * 4);
    const waves = [
      [2, 1, 0.34, 0.2], [3, -2, 0.23, 1.1], [5, 4, 0.14, 2.4],
      [7, -3, 0.09, 0.7], [11, 5, 0.055, 1.8], [13, -8, 0.035, 2.9],
    ];
    for (let y = 0; y < N; y++) {
      const v = y / N * Math.PI * 2;
      for (let x = 0; x < N; x++) {
        const u = x / N * Math.PI * 2;
        let dx = 0, dz = 0;
        for (let k = 0; k < waves.length; k++) {
          const w = waves[k], c = Math.cos(w[0] * u + w[1] * v + w[3]) * w[2];
          dx += w[0] * c; dz += w[1] * c;
        }
        const nx = -dx * 0.12, nz = -dz * 0.12, inv = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
        const q = (y * N + x) * 4;
        data[q] = Math.round((nx * inv * 0.5 + 0.5) * 255);
        data[q + 1] = Math.round((nz * inv * 0.5 + 0.5) * 255);
        data[q + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        data[q + 3] = 255;
      }
    }
    rippleTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    rippleTex.wrapS = rippleTex.wrapT = THREE.RepeatWrapping;
    rippleTex.magFilter = THREE.LinearFilter;
    rippleTex.minFilter = THREE.LinearMipmapLinearFilter;
    rippleTex.generateMipmaps = true;
    rippleTex.name = "cbz-water-ripples";
    rippleTex.needsUpdate = true;
    return rippleTex;
  };

  // Caustics: two orthogonal integer-frequency sine sums; the bright
  // filaments are where the field nulls. For seabed / hull light webs.
  /* THE SEA FARTHER OFF. A pixel there is longer than the wind's waves are, and
     only along the line of sight: the rows and the detail give up, and the
     water went to satin. This is a tile of the same wind sea (waves of 12 m
     to half a metre, thousands of them, summed by a Fourier transform), which
     the hardware reads along the long pixel. RG its slope / 3, B the slope's
     square / 9: what a pixel averages away stays known, and goes to roughness.
     The tile's own mean square slope is 1. */
  let farTex = null;
  function seaFar() {
    if (farTex) return farTex;
    const N = CBZ.deviceClass === "phone" ? 256 : 512, M = N - 1, L = 48, re = new Float32Array(N * N), im = new Float32Array(N * N);
    let sd = 0;
    const rnd = function () { const h = Math.sin(++sd * 78.233) * 43758.5453; return h - Math.floor(h); };
    for (let j = 0; j <= N / 2; j++) for (let i = 0; i < N; i++) {
      const kx = i < N / 2 ? i : i - N, k = Math.hypot(kx, j), lam = L / k;
      if (!(k > 0) || lam > 13 || lam < 4 * L / N || j === 0 && kx < 0) continue;
      const c = kx / k, a = Math.pow(k, -2) * Math.sqrt(0.12 + c * c * c * c) * smooth(4 * L / N, 8 * L / N, lam) * (1 - smooth(9, 13, lam));
      const r = a * Math.sqrt(-2 * Math.log(1 - 0.9999 * rnd())), p = TAU * rnd(), hr = r * Math.cos(p), hi = r * Math.sin(p);
      // the slopes as one complex picture: (i kx - ky) H, and the same for the wave's mirror image
      const q = j * N + i, m = ((N - j) & M) * N + ((N - i) & M);
      re[q] = -kx * hi - j * hr; im[q] = kx * hr - j * hi;
      re[m] = -kx * hi + j * hr; im[m] = -kx * hr - j * hi;
    }
    const cs = new Float32Array(N / 2), sn = new Float32Array(N / 2), bits = Math.round(Math.log2(N)), rv = new Uint16Array(N), xr = new Float32Array(N), xi = new Float32Array(N);
    for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(TAU * i / N); sn[i] = Math.sin(TAU * i / N); }
    for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i >> b & 1) r |= 1 << (bits - 1 - b); rv[i] = r; }
    const line = function (o, st) {
      for (let i = 0; i < N; i++) { const q = o + rv[i] * st; xr[i] = re[q]; xi[i] = im[q]; }
      for (let len = 2; len <= N; len <<= 1) for (let i = 0, h = len >> 1, w = N / len; i < N; i += len) for (let k = 0; k < h; k++) {
        const c = cs[k * w], d = sn[k * w], a = i + k, b = a + h, tr = xr[b] * c - xi[b] * d, ti = xr[b] * d + xi[b] * c;
        xr[b] = xr[a] - tr; xi[b] = xi[a] - ti; xr[a] += tr; xi[a] += ti;
      }
      for (let i = 0; i < N; i++) { re[o + i * st] = xr[i]; im[o + i * st] = xi[i]; }
    };
    for (let j = 0; j < N; j++) line(j * N, 1);
    for (let i = 0; i < N; i++) line(i, N);
    let v = 0;
    for (let i = 0; i < N * N; i++) v += re[i] * re[i] + im[i] * im[i];
    const k = 1 / Math.sqrt(v / (N * N)), D = new Uint8Array(N * N * 4), enc = function (x) { return Math.max(0, Math.min(255, Math.round(x * 255))); };
    for (let i = 0; i < N * N; i++) { const a = re[i] * k, b = im[i] * k; D[i * 4] = enc(0.5 + a / 6); D[i * 4 + 1] = enc(0.5 + b / 6); D[i * 4 + 2] = enc((a * a + b * b) / 9); D[i * 4 + 3] = 255; }
    farTex = new THREE.DataTexture(D, N, N, THREE.RGBAFormat);
    farTex.wrapS = farTex.wrapT = THREE.RepeatWrapping;
    farTex.magFilter = THREE.LinearFilter; farTex.minFilter = THREE.LinearMipmapLinearFilter; farTex.generateMipmaps = true;
    let an = 1;
    try { an = CBZ.renderer.capabilities.getMaxAnisotropy(); } catch (e) {}
    farTex.anisotropy = Math.min(LOW_WATER ? 4 : 16, an);
    farTex.name = "cbz-sea-far"; farTex.needsUpdate = true;
    return farTex;
  }

  /* SUNLIGHT ON A FLOOR UNDER WATER. Every ripple is a lens: the light of a
     square metre of surface falls on the bed as a net of bright lines with dim
     rooms between. Rays are sent down through two different patches of ripples
     and counted where they land: R and G hold the two nets (light / 6, mean 1).
     B and A are sand ripples (world/sand_look.js), slope and open sky, for
     the bed a sheet of water has to imagine under itself. */
  let causticTex = null;
  CBZ.waterCausticTexture = function () {
    if (causticTex) return causticTex;
    const N = 256, M = N - 1, data = new Uint8Array(N * N * 4), S = 512, sn = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) sn[i] = Math.sin(i / 1024 * TAU);
    let sd = 0;
    const rnd = function () { const h = Math.sin(++sd * 12.9898) * 43758.5453; return h - Math.floor(h); };
    for (let c = 0; c < 2; c++) {
      const W = [], D = new Float32Array(N * N);
      let cu = 0;
      for (let i = 0; i < 18; i++) {
        const k = 5 * Math.pow(13 / 5, rnd()), a = rnd() * TAU, kx = Math.round(k * Math.cos(a)), ky = Math.round(k * Math.sin(a));
        const A = Math.pow(Math.max(1, Math.hypot(kx, ky)), -1.7) * (0.6 + 0.8 * rnd());
        W.push([kx, ky, Math.floor(rnd() * 1024), A]); cu += 0.25 * A * A * (kx * kx * kx * kx + ky * ky * ky * ky);
      }
      const f = 0.55 / Math.sqrt(cu) * N / TAU, st = 1024 / S;
      // Sweep one wave across a row at a time. Its phase is integer-valued
      // and repeats every 1024 samples. Keep the original per-pixel addition
      // order and double precision up to the same Float32 splat below.
      const gx = new Float64Array(S), gy = new Float64Array(S);
      for (let y = 0; y < S; y++) {
        gx.fill(0); gy.fill(0);
        for (let i = 0; i < W.length; i++) {
          const w = W[i], kx = w[0], ky = w[1], amp = w[3], step = kx * st;
          let phase = ky * y * st + w[2];
          for (let x = 0; x < S; x++, phase += step) {
            const q = amp * sn[phase & 1023];
            gx[x] -= kx * q; gy[x] -= ky * q;
          }
        }
        for (let x = 0; x < S; x++) {
          const X = x * N / S + f * gx[x] + N, Y = y * N / S + f * gy[x] + N, i0 = Math.floor(X), j0 = Math.floor(Y), u = X - i0, v = Y - j0;
          const a = i0 & M, b = (i0 + 1) & M, e = (j0 & M) * N, g = ((j0 + 1) & M) * N;
          D[e + a] += (1 - u) * (1 - v); D[e + b] += u * (1 - v); D[g + a] += (1 - u) * v; D[g + b] += u * v;
        }
      }
      const per = N * N / (S * S);
      let sum = 0;
      for (let i = 0; i < N * N; i++) { D[i] = Math.min(6, D[i] * per); sum += D[i]; }
      for (let i = 0; i < N * N; i++) data[i * 4 + c] = Math.min(255, Math.round(D[i] * N * N / sum * 42.5));
    }
    // (that picture's waves run along its rows, and here they lie across: read turned. Their height is their slope, summed)
    const rip = CBZ.sandLook.bytes(), H = new Float32Array(N);
    for (let x = 0; x < N; x++) {
      let h = 0, m = 0;
      for (let y = 0; y < N; y++) { const g = rip[(x * N + y) * 4] / 127.5 - 1; data[(y * N + x) * 4 + 2] = Math.round(127.5 + 62 * g); H[y] = h += g; m += h / N; }
      const drift = h / N;
      for (let y = 0; y < N; y++) data[(y * N + x) * 4 + 3] = Math.max(0, Math.min(255, Math.round(170 + 44 * (H[y] - m - drift * (y - N / 2)))));
    }
    causticTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    causticTex.wrapS = causticTex.wrapT = THREE.RepeatWrapping;
    causticTex.magFilter = THREE.LinearFilter;
    causticTex.minFilter = THREE.LinearMipmapLinearFilter;
    causticTex.generateMipmaps = true;
    causticTex.name = "cbz-water-caustics";
    causticTex.needsUpdate = true;
    return causticTex;
  };

  // ============================================================
  //  7. THE SURFACE GEOMETRY
  // ============================================================
  // A camera-centred radial disc whose rings grow geometrically at the same
  // rate as the angular spacing (2 pi / sectors), so a quad is square at
  // every range: ~0.5 m at your feet, ~5 m at 100 m, ~50 m at a kilometre.
  // core/quality.js tiers pick the sector count; the ring count follows.
  const TIER_SECTORS = [72, 96, 128, 160, 192];
  const INNER_R = 0.5;
  // past the flight fog at any lens the game uses: core/sight.js ends the
  // air inside this radius (CBZ.SEA_DISC_R / the lens's corner), so the
  // disc's rim is fog colour in every frame
  const OUTER_R = 32000;
  CBZ.SEA_DISC_R = OUTER_R;
  CBZ.waterTierParams = function (tier) {
    if (!Number.isFinite(tier)) tier = CBZ.qualityLevel != null ? CBZ.qualityLevel : 2;
    tier = Math.max(0, Math.min(TIER_SECTORS.length - 1, tier | 0));
    const sectors = TIER_SECTORS[tier], spacing = TAU / sectors;
    const rings = Math.ceil(Math.log(OUTER_R / INNER_R) / Math.log(1 + spacing)) + 1;
    return { sectors: sectors, rings: rings, spacing: spacing };
  };
  function tierCtl() {
    const p = CBZ.waterTierParams();
    waveCtl.y = p.spacing; waveCtl.z = INNER_R;
  }

  CBZ.waterBuildSurfaceGeometry = function (opts) {
    opts = opts || {};
    const p = CBZ.waterTierParams(opts.tier);
    const NA = Math.max(8, (opts.sectors | 0) || p.sectors);
    const r0 = opts.innerRadius > 0 ? +opts.innerRadius : INNER_R;
    const r1 = opts.outerRadius > 0 ? +opts.outerRadius : OUTER_R;
    const NR = Math.max(8, (opts.rings | 0) || (Math.ceil(Math.log(r1 / r0) / Math.log(1 + TAU / NA)) + 1));
    const count = 1 + NR * NA;
    const pos = new Float32Array(count * 3);
    const nrm = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    pos[0] = 0; pos[1] = 0; pos[2] = 0;
    nrm[0] = 0; nrm[1] = 1; nrm[2] = 0;
    const growth = Math.pow(r1 / r0, 1 / Math.max(1, NR - 1));
    let rr = r0;
    for (let i = 0; i < NR; i++) {
      const ru = i / (NR - 1);
      for (let j = 0; j < NA; j++) {
        const a = (j / NA) * TAU;
        const k = 1 + i * NA + j;
        pos[k * 3] = Math.cos(a) * rr; pos[k * 3 + 1] = 0; pos[k * 3 + 2] = Math.sin(a) * rr;
        nrm[k * 3 + 1] = 1;
        uvs[k * 2] = ru; uvs[k * 2 + 1] = j / NA;
      }
      rr *= growth;
    }
    const triCount = NA + (NR - 1) * NA * 2;
    const idx = count > 65535 ? new Uint32Array(triCount * 3) : new Uint16Array(triCount * 3);
    let w = 0;
    for (let j = 0; j < NA; j++) {
      const j1 = (j + 1) % NA;
      idx[w++] = 0; idx[w++] = 1 + j1; idx[w++] = 1 + j;
    }
    for (let i = 0; i < NR - 1; i++) {
      const base = 1 + i * NA, next = 1 + (i + 1) * NA;
      for (let j = 0; j < NA; j++) {
        const j1 = (j + 1) % NA;
        idx[w++] = base + j; idx[w++] = base + j1; idx[w++] = next + j1;
        idx[w++] = base + j; idx[w++] = next + j1; idx[w++] = next + j;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    stampBounds(geo, r1);
    geo.userData.waterRadial = { rings: NR, sectors: NA, inner: r0, outer: r1 };
    return geo;
  };
  // The transform never moves (the disc is re-centred in the vertex program),
  // so the bounds are authored: XZ covers the disc and SEA_WORLD_BOUNDS, Y flat.
  function stampBounds(geo, r1) {
    const B = CBZ.SEA_WORLD_BOUNDS;
    let x0 = -r1, x1 = r1, z0 = -r1, z1 = r1;
    if (B && Number.isFinite(B.minX)) {
      x0 = Math.min(x0, B.minX); x1 = Math.max(x1, B.maxX);
      z0 = Math.min(z0, B.minZ); z1 = Math.max(z1, B.maxZ);
    }
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, 0, z1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0),
      Math.max(r1, Math.abs(x0), Math.abs(x1), Math.abs(z0), Math.abs(z1)) * 1.45);
  }
  /* OF THE SEA ONLY WHAT ONE SEES. The disc lies round the eye to the horizon and all of it was drawn in every
     picture: 19,000 triangles on a phone's lowest setting, 58,000 at the middle one, each corner with a dozen rows
     of waves to add up, in a street a kilometre from the water with houses on both sides. The packer
     (core/drawpack.js) asks here instead what of it to draw:
       - the sectors in the lens, and round a boat the nearest rings on every side (a wave moves sideways);
       - of each sector the rings beyond the first water in it. The coast is known: the field the shader cuts
         the land out with;
       - none of a sector whose water lies wholly behind houses (core/viewscope.js).
     A surge or a tsunami brings the sea over the land: then all of it, as before.
     coast: x, z of every cell of the field where water meets land; r: the half diagonal of a cell; wet(x, z): is
     there water there. */
  CBZ.waterSeaPick = function (coast, r, wet) {
    const SIDE = 6, NEAR = 45, rec = { i: null, k: 0, new: false };
    let NA = 0, NR = 0, grow = 0, geo = null, first = null, s0 = null, s1 = null, h0 = null, h1 = null, epoch = -1, px = 1e9, pz = 1e9, slack = 0, all = false, need = 0, fat = 0, have = -1;
    const ring = (d) => d <= INNER_R ? 0 : Math.max(0, Math.min(NR - 1, Math.floor(Math.log(d / INNER_R) / grow)));
    function shape(g) {
      const w = g.userData.waterRadial; geo = g; NA = w.sectors; NR = w.rings; grow = Math.log(w.outer / w.inner) / (NR - 1);
      first = new Float32Array(NA); s0 = new Int16Array(NA); s1 = new Int16Array(NA); h0 = new Int16Array(NA); h1 = new Int16Array(NA);
      if (rec.i && CBZ.drawPack) CBZ.drawPack.free(rec.i);
      rec.i = null;
      px = 1e9; epoch = have = -1;
    }
    // how far off the first water is, in each sector
    function shores(V) {
      slack = Math.max(6, V.y * 0.1); px = V.x; pz = V.z; const m = r + slack + SIDE, step = TAU / NA;
      if (wet(px, pz)) { first.fill(0); return; }
      first.fill(1e9);
      for (let i = 0; i < coast.length; i += 2) {
        const dx = coast[i] - px, dz = coast[i + 1] - pz, d = Math.sqrt(dx * dx + dz * dz); if (d <= m * 1.02) { first.fill(0); return; }
        const a = Math.atan2(dz, dx), w = Math.asin(m / d), t = d - m;
        for (let j = Math.floor((a - w) / step), e = Math.floor((a + w) / step); j <= e; j++) { const q = ((j % NA) + NA) % NA; if (t < first[q]) first[q] = t; }
      }
    }
    // the lens, laid on the water: from and to which bearing it sees (or everything: a pole of the sky is in it)
    let mid = 0, lo = 0, hi = 0;
    function wedge(V) {
      const pole = (s) => { const f = s * V.fy, a = s * V.ry, c = s * V.uy; return f > 0 && Math.abs(a) <= V.th1 * f * 1.1 && Math.abs(c) <= V.tv1 * f * 1.1; };
      const fl = Math.hypot(V.fx, V.fz); if (fl < 0.05 || pole(1) || pole(-1)) return false;
      const hx = V.fx / fl, hz = V.fz / fl; mid = Math.atan2(hz, hx); lo = hi = 0;
      for (let c = 0; c < 4; c++) { const a = c & 1 ? V.th1 : -V.th1, b = c & 2 ? V.tv1 : -V.tv1, x = V.fx + V.rx * a + V.ux * b, z = V.fz + V.rz * a + V.uz * b, t = Math.atan2(hx * z - hz * x, hx * x + hz * z); if (t < lo) lo = t; if (t > hi) hi = t; }
      return true;
    }
    function sectors(V, A, B, more) {
      const step = TAU / NA, iN = ring(NEAR) + 1, oc = V.oc, y0 = (CBZ.SEA_Y || 0) - 1, y1 = Math.max(V.y, y0 + 6); let n = 0;
      for (let j = 0; j < NA; j++) {
        A[j] = B[j] = 0; const t = first[j]; if (t > 1e8) continue;
        const i0 = ring(t), side = Math.asin(Math.min(1, SIDE / Math.max(t, NEAR))) + more; let inn = !all;
        if (inn) { let c = (j + 0.5) * step - mid; c -= TAU * Math.round(c / TAU); inn = c + step / 2 >= lo - side && c - step / 2 <= hi + side; } else inn = true;
        if (!inn) { if (t < NEAR) { A[j] = i0; B[j] = iN; } }
        else if (t > 40 && oc !== null) {
          const a = j * step, b = a + step;
          if (!oc.wall(V.x + Math.cos(a) * t, V.z + Math.sin(a) * t, V.x + Math.cos(b) * t, V.z + Math.sin(b) * t, y0, y1)) { A[j] = i0; B[j] = NR - 1; }
        } else { A[j] = i0; B[j] = NR - 1; }
        n += (B[j] - A[j]) * 6 + (A[j] === 0 && B[j] ? 3 : 0);
      }
      return n;
    }
    return function (V, sea) {
      const g = sea.geometry, U = sea.material.uniforms; if (!g.userData.waterRadial || !U) return null;
      if (_surge > 0.02 || U.uShoreCut && U.uShoreCut.value > 0.501 || U.uSeaFrontS && U.uSeaFrontS.value.y >= 0.001 || U.uSeaLee2 && U.uSeaLee2.value.w >= 0.5) return null;
      if (g !== geo) shape(g);
      if (epoch !== V.epoch) {
        epoch = V.epoch;
        if (Math.abs(V.x - px) > slack * 0.7 || Math.abs(V.z - pz) > slack * 0.7) shores(V);
        all = !wedge(V); need = sectors(V, s0, s1, 0.01);
        let ok = have >= 0; for (let j = 0; ok && j < NA; j++) if (s1[j] && (s0[j] < h0[j] || s1[j] > h1[j])) ok = false;
        if (ok && have > need * 2 + 900) { if (++fat > 12) ok = false; } else fat = 0;
        if (need && !ok) {
          fat = 0; const most = sectors(V, h0, h1, 0.14);
          if (!rec.i || rec.i.array.length < most) {      // (a fifth of the sea is all one usually sees of it)
            if (rec.i && CBZ.drawPack) CBZ.drawPack.free(rec.i);
            rec.i = new THREE.BufferAttribute(new g.index.array.constructor(Math.min(g.index.count, Math.ceil(most * 1.3))), 1); rec.i.setUsage(THREE.DynamicDrawUsage); rec.i._cbzPack = true;
          }
          const X = rec.i.array; let w = 0;
          for (let j = 0; j < NA; j++) {
            const e = h1[j]; if (!e) continue; const j1 = (j + 1) % NA;
            if (h0[j] === 0) { X[w++] = 0; X[w++] = 1 + j1; X[w++] = 1 + j; }
            for (let i = h0[j]; i < e; i++) { const b = 1 + i * NA, n = b + NA; X[w++] = b + j; X[w++] = b + j1; X[w++] = n + j1; X[w++] = b + j; X[w++] = n + j1; X[w++] = n + j; }
          }
          rec.k = have = w; rec.i.clearUpdateRanges(); rec.i.addUpdateRange(0, w); rec.i.needsUpdate = true; rec.new = true;
        }
      }
      return need ? rec : 0;
    };
  };
  CBZ.waterBuildSeaGeometry = function (tier) {
    return CBZ.waterBuildSurfaceGeometry({ tier: tier });
  };

  // ============================================================
  //  8. THE SHARED VERTEX BODY
  // ============================================================
  // wp0Expr: the undisplaced vertex in world space. Declares wXZ (parametric
  // point), wWorld, wNormal, wDisp, wHeight, wDist, wInland, wDepth, wCalm,
  // wSp and wImp (the entry rings). opts.arena: no lakes/rivers and the
  // island's own front handling; opts.worldXZ: the mesh is already laid out
  // in world XZ (not the camera disc).
  CBZ.waterVertexBody = function (wp0Expr, opts) {
    const arena = !!(opts && opts.arena);
    const L = [];
    L.push("vec4 wBase = " + wp0Expr + ";");
    L.push(opts && opts.worldXZ ? "vec2 wXZ = wBase.xz;" : "vec2 wXZ = vec2(cameraPosition.x + wBase.x, cameraPosition.z + wBase.z);");
    L.push("float wDist = length(wXZ - cameraPosition.xz);");
    L.push(arena ? "float wInland = 0.0; float wRiver = 0.0;" : "float wInland = cbzInlandFactor(wXZ); float wRiver = cbzFlowAt(wXZ).z;");
    L.push("vec4 wF = cbzWaterField(wXZ);");
    L.push("float wCalm = min(mix(1.0, " + gnum(INLAND_CALM) + ", wInland) * mix(1.0, " + gnum(RIVER_CALM) + ", wRiver), " + (arena ? "1.0" : "mix(" + gnum(HARBOUR_CALM) + ", 1.0, min(1.0, wF.a * 4.0))") + ");");
    L.push("float wDepth = cbzFieldDepth(wF) * (1.0 - max(wInland, wRiver));");
    L.push("vec4 wSh = cbzShoreAt(wXZ); float wShEx = cbzShEx; wCalm *= cbzSurfCalm(wSh.x, wShEx);");
    L.push("float wSp = " + (opts && opts.meshMinGLSL ? "max(cbzMeshSpacing(wDist), " + opts.meshMinGLSL + ")" : "cbzMeshSpacing(wDist)") + ";");
    L.push("vec3 wDisp = cbzWaveDisp(wXZ, uSeaTime, uSeaMul.xy, wDepth, wCalm, wSp) + cbzSurfDisp(wXZ, wSh, wShEx, uSeaTime, wSp);");
    L.push("vec4 wImp = cbzEntryImpulse(wXZ, uSeaTime, wSp * 1.2);");
    L.push("float wHeight = wDisp.y + wImp.x;");
    L.push("vec3 wWorld = vec3(wXZ.x + wDisp.x, wBase.y + wHeight" + (arena ? "" : " - cbzFrontDrop(wXZ)") + ", wXZ.y + wDisp.z);");
    L.push("wWorld.y += cbzWake(wWorld.xz).w;");
    L.push("vec3 wNormal = vec3(0.0, 1.0, 0.0);");
    L.push("vSeaP = vec4(wXZ, wCalm, wInland);");
    return L.join("\n");
  };

  // ============================================================
  //  8b. THE ONE SEA MATERIAL
  // ============================================================
  //   "city"      the camera disc; shoaling from the city's baked field,
  //               lakes and rivers calm it; the field's R ramp cuts dry land.
  //   "arena"     the same disc on an island's own field and sea state
  //               (uSeaMul); opts.vertexTail / fragInputs add the flood.
  //   "external"  geometry the caller displaces (or a flat sheet): its own
  //               position and normal, plus only the short rows (pixel ripple).
  // opts: { kind, name, fieldTex, fieldBounds, uniforms, vertexDecl,
  //   vertexTail, fragDecl, fragHead, fragInputs (before shading: may change
  //   depth, turb, foamC, slope, mss, allow, crest), fragTail (after shading:
  //   may change outColor, solid, outAlpha), fogScale, horizonFuse, transparent,
  //   depthWrite, cutGuard, worldXZ, meshMin }
  CBZ.waterSeaMaterial = function (opts) {
    opts = opts || {};
    const kind = opts.kind === "arena" || opts.kind === "external" ? opts.kind : "city";
    const U = opts.uniforms || CBZ.waterCommonUniforms();
    if (opts.fieldTex) {
      U.uSeaLandMask.value = opts.fieldTex;
      if (opts.fieldBounds) U.uSeaLandBounds.value.copy(opts.fieldBounds);
      U.uSeaHasLandMask.value = 1;
    }
    if (kind === "city" && U.uSeaHasLandMask.value > 0.5) cityGeo = geoFrom(U.uSeaLandMask.value, U.uSeaLandBounds.value);
    if (!U.uSeaOpacity) U.uSeaOpacity = { value: 1 };
    if (kind === "external") {
      if (!U.uClip) U.uClip = { value: new THREE.Vector4(0, 0, -1, 0) };
      if (!U.uPond) U.uPond = { value: 0 };               // 1: a pool of fresh water a man could wade
      // a page's own sheet: no long rows of ours on it, only the pixel ripple
      U.uSeaMul.value.w = 6.0;
    }
    const VARY = [
      "varying vec3 vSeaWorld;",
      "varying vec3 vSeaNormal;",
      "varying vec4 vSeaMisc;",          // x calm, y distance, z inland, w unused
    ].join("\n");
    const body = kind === "external" ? [
      "  vec4 wB = modelMatrix * vec4(position, 1.0);",
      "  vec3 wWorld = wB.xyz;",
      "  vec3 wNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);",
      "  float wDist = length(wWorld.xz - cameraPosition.xz);",
      "  float wCalm = 1.0; float wInland = 0.0;",
      "  vSeaP = vec4(wWorld.xz, 1.0, 0.0);",
    ].join("\n") : CBZ.waterVertexBody("modelMatrix * vec4(position, 1.0)", { arena: kind === "arena", worldXZ: !!opts.worldXZ, meshMinGLSL: opts.meshMinGLSL });
    const fogScale = Number.isFinite(opts.fogScale) ? opts.fogScale : (kind === "city" ? 0.66 : 1.0);
    const vs = [
      CBZ.waterVertexDecl(),
      opts.vertexDecl || "",
      VARY,
      "#include <fog_pars_vertex>",
      "void main() {",
      body,
      opts.vertexTail || "",
      "  vSeaWorld = wWorld;",
      "  vSeaNormal = wNormal;",
      "  vSeaMisc = vec4(wCalm, wDist, wInland, 0.0);",
      "  vec4 mvPosition = viewMatrix * vec4(wWorld, 1.0);",
      "  gl_Position = projectionMatrix * mvPosition;",
      "  #include <fog_vertex>",
      fogScale !== 1 ? "  #ifdef USE_FOG\n    vFogDepth *= " + gnum(fogScale) + ";\n  #endif" : "",
      "}",
    ].join("\n");
    const cut = kind === "city"
      // (a beach is as wet as its waves make it; a quay's edge and a river's bank are where the field says)
      ? "  bool byShore = sF.x < 900.0 && uShoreCut < 0.501 && uSeaFrontS.y < 0.001 && uSeaLee2.w < 0.5;\n" +
        "  if (uSeaHasLandMask > 0.5 && (byShore ? sF.x < -mix(1.5, 14.0, cbzShBk) : field.r > cbzShoreCutAt(vSeaWorld.xz))" + (opts.cutGuard ? " && " + opts.cutGuard : "") + ") discard;"
      : kind === "arena"
        ? "  if (uSeaHasLandMask > 0.5 && field.r > uShoreCut" + (opts.cutGuard ? " && " + opts.cutGuard : "") + ") discard;"
        : "  if (uClip.z > 0.0 && abs(vSeaWorld.x - uClip.x) < uClip.z && abs(vSeaWorld.z - uClip.y) < uClip.z) discard;";
    const fs = [
      kind === "city" && !opts.fragTail ? CBZ.waterPlanar?.bind(U, false) || "" : "",
      CBZ.waterFragmentDecl(),
      CBZ.waterClarityGLSL(),
      "uniform float uShoreCut;",
      "uniform float uSeaCutK;",
      "uniform float uSeaOpacity;",
      "uniform float uImpLive;",
      // the shoreline cut where the surge has actually arrived
      "float cbzShoreCutAt(vec2 xz) {",
      "  if (uSeaFrontS.y < 0.001 && uSeaLee2.w < 0.5) return uShoreCut;",
      "  return 0.5 + min(" + gnum(SHORE_CUT_MAX) + ", max(0.0, uSeaFrontS.z - cbzFrontDrop(xz)) * " + gnum(SHORE_CUT_PER_M) + ") * uSeaCutK;",
      "}",
      kind === "external" ? "uniform vec4 uClip;\nuniform float uPond;" : "",
      // how high the far bank stands over the water that way: a house's height at the first land
      kind !== "city" ? "" : [
        "float cbzFarBank(vec2 p, vec2 dir, float r0) {",
        "  float s0 = 0.0, D = 1e4;",
        "  for (int i = 0; i < 4; i++) {",
        "    float s1 = i == 0 ? 18.0 : i == 1 ? 48.0 : i == 2 ? 100.0 : 190.0, r1 = cbzWaterField(p + dir * s1).r;",
        "    if (r1 > 0.5 && D > 9e3) D = mix(s0, s1, clamp((0.5 - r0) / max(1e-3, r1 - r0), 0.0, 1.0));",
        "    s0 = s1; r0 = r1;",
        "  }",
        "  return min(0.24, 5.0 / (D + 4.0));",
        "}",
      ].join("\n"),
      opts.fragDecl || "",
      VARY,
      "#include <fog_pars_fragment>",
      "void main() {",
      "  vec4 field = cbzWaterField(vSeaWorld.xz);",
      kind === "external" ? "" : "  vec4 sF = cbzShoreAt(vSeaP.xy); float sEx = cbzShEx, sOp = cbzShOp, sBk = cbzShBk;",
      opts.fragHead || "",
      cut,
      "  float under = gl_FrontFacing ? 0.0 : 1.0;",
      "  vec3 V = normalize(cameraPosition - vSeaWorld);",
      // (a page's own sheet may be two triangles, 26 km across: a distance reckoned at its corners put every
      // pixel of it 13 km away, and the whole sea in front of the lens was the haze of the horizon)
      kind === "external" ? "  float dist = length(vSeaWorld.xz - cameraPosition.xz);" : "  float dist = vSeaMisc.y;",
      "  vec2 sp = vSeaP.xy;",
      /* The pixel's footprint on the water, its LONG axis, from the eye
         distance and the view's elevation: smooth across the mesh's
         triangles (a screen derivative of a per-triangle linear varying is
         constant per triangle and drew rays along the disc's sectors). */
      "  float eyeD = length(cameraPosition - vSeaWorld);",
      "  float fp = max(eyeD * uPixAng / max(abs(V.y), 0.04), 0.002);",
      "  vec3 rflow = uWater2.w > 0.5 ? cbzFlowAt(vSeaWorld.xz) : vec3(0.0);",
      "  float calm = vSeaMisc.x;",
      /* A LAKE OR A RIVER HAS A BODY. The depth used to be multiplied by
         (1 - max(lake, river channel)): ZERO in the middle of every lake and
         every river reach near the camera. Zero depth draws water as clear
         as glass, so the carved bed showed through: the Mercy River was a
         grey concrete capsule with a blue rim (the capsule is the shape of
         the four channel segments nearest the eye) and the Redhollow lake a
         white disc in a blue ring. A river now keeps the depth the shore
         field gives it, the same water from bank to bank; a lake, whose
         field knows no depth, has a body of its own (2.4 m and a little
         silt): dark water out to the shallows at its shore. */
      kind === "external" ? "  float depth = mix(30.0, 1.7, uPond); float fresh = uPond;"
        : "  float fresh = vSeaMisc.z; float depth = mix(cbzFieldDepth(field), 2.4, fresh);",
      /* ENCLOSED WATER (the shore field's A, CBZ.waterEnclosed) keeps
         the ripples the wind makes on the spot. Being sheltered takes the big
         waves away; it was taking the small ones with them, to a fourteenth,
         and water without ripples at a flat angle is a mirror of the horizon.
         Between its slicks they come and go in lanes. The bed of a harbour is
         out of sight at its quays, whatever a field of forty-metre squares
         makes of the depth there. */
      kind !== "city" ? "  float still = 0.0;" : "  float still = max(0.0, 1.0 - field.a * 4.0) * (1.0 - fresh) * (1.0 - smoothstep(0.1, 0.5, uSwash.w));",
      // (a town's beach on a channel is a beach: clean water over its own sand)
      kind === "city" ? "  still *= 1.0 - smoothstep(0.02, 0.45, sOp) * (1.0 - smoothstep(24.0, 70.0, sF.x));" : "",
      // off a stone wall the bed is silt and rubble, stirred up
      kind === "city" ? "  still = max(still, 0.55 * (1.0 - smoothstep(2.0, 8.0, sF.w)) * (1.0 - fresh));" : "",
      "  float rip = mix(max(calm, 0.8), 0.6, still);",
      "  float lane = 1.0;",
      "  if (still > 0.01) lane = mix(1.0, mix(0.35, 1.45, smoothstep(0.25, 0.75, cbzSNoise(sp * 0.13 + uWindDir * (uSeaTime * 0.06)))), still);",
      "  cbzStill = still; cbzBank = 0.06 * fresh;",
      kind === "city" ? "  if (still > 0.01) cbzBank = max(cbzBank, still * cbzFarBank(vSeaWorld.xz, normalize(vSeaWorld.xz - cameraPosition.xz + vec2(1e-3, 0.0)), field.r));" : "",
      "  vec2 wst;",
      "  vec4 ws = cbzWaveSurf(sp, uSeaTime, uSeaMul.xy, depth, calm, fp, wst);",
      "  vec2 slope = ws.xy;",
      kind === "external" ? "  { vec3 gN = normalize(vSeaNormal); slope += -gN.xz / max(0.2, gN.y); }" : "",
      kind === "external" ? "" : [
        "  float surfF = 0.0, thin = 1.0;",
        "  if (sF.x < 95.0 && sF.x > -12.0 && fresh < 0.01) {",
        "    float sfH = 0.0;",
        "    cbzBedR = normalize(sF.yz + vec2(0.35, 0.1));",
        "    if (sEx > 0.004) {",
        "      vec2 sl, ap; vec4 sw = cbzSurfPix(sp, sF, sEx, uSeaTime, fp, sl, ap);",
        "      slope += sl; sfH = sw.x; surfF = sw.y; cbzLip = sw.w;",
        "      cbzChurn = vec3(ap, smoothstep(0.2, 0.7, sw.z));",
        // churn is lumps the size of a head tumbling over each other
        "      if (sw.z > 0.03) {",
        "        float fs = min(fp, eyeD * uPixAng / max(0.05, dot(normalize(vec3(-slope.x, 1.0, -slope.y)), V)));",
        "        float k1 = 1.0 - smoothstep(0.12, 0.35, fs), k2 = 1.0 - smoothstep(0.04, 0.14, fs); cbzPit = 0.12;",
        "        if (k1 > 0.0) {",
        "          vec3 c1 = cbzVNoiseD(ap * 1.7 + vec2(uSeaTime * 0.7, -uSeaTime * 0.5)), c2 = cbzVNoiseD(ap * 4.6 - vec2(uSeaTime * 1.1, uSeaTime * 0.9));",
        "          slope += (c1.yz * 0.55 * k1 + c2.yz * 0.36 * k2) * sw.z;",
        "          cbzPit = mix(0.12, 0.24 * (1.0 - smoothstep(-0.28, 0.12, c1.x)) + 0.22 * mix(0.4, 1.0 - smoothstep(-0.25, 0.12, c2.x), k2), k1);",
        "        }",
        "      }",
        "    }",
        // what stands in the waves breaks them: white water round it, more as each crest arrives
        "    if (sF.w < 7.0) {",
        "      float E = 0.16 + 0.84 * min(1.0, sEx * 1.5), ring = exp(-max(0.0, sF.w - 0.5) / (0.30 + 1.25 * E));",
        "      surfF = max(surfF, ring * (0.30 + 0.62 * E) * (0.55 + 0.45 * sin(uSeaTime * 1.0472 - sF.w * 0.7 + 3.0 * cbzSNoise(sp * 0.11))) * (0.6 + 0.6 * cbzSNoise(sp * 0.7 + uSeaTime * 0.25)));",
        "    }",
        // the last metres: what lies under the sheet is the beach itself
        "    float still = cbzBeachStill(sF.x, sBk);",
        "    depth = max(0.0, mix(still, depth, smoothstep(" + (kind === "city" ? "60.0, 95.0" : "6.0, 34.0") + ", sF.x)) + sfH);",
        // (its edge is ragged, a hand's depth either way)
        "    float rag = cbzSNoise(sp * 0.83 + 2.7) * 0.6 + cbzSNoise(sp * 2.9) * 0.4 - 0.5;",
        "    thin = smoothstep(-0.01, 0.07, mix(still + sfH + rag * 0.20, 1.0, smoothstep(2.0, 5.0, sF.x)));",
        "  }",
      ].join("\n"),
      "  float J = ws.z;",
      "  float hN = clamp(ws.w / max(0.05, wst.x), -1.0, 1.0);",
      "  float mss = uWaveRough.x * uSeaMul.y * uSeaMul.y * rip * rip * lane;",
      // the short-crested chop under the rows (cbzDetail)
      "  vec3 dtl = cbzDetail(sp, uSeaTime, fp, normalize(uWindDir), uSeaMul.y * rip * mix(0.35, 1.0, smoothstep(0.0, 1.5, max(depth, 1.5 * still))));",
      "  slope += dtl.xy;",
      // what neither the rows nor the detail could draw at this size, the far tile does; the rest is roughness
      "  { float lost = wst.y + dtl.z * lane, far = smoothstep(0.10, 0.45, fp);",
      "    vec3 fs = cbzSeaFar(sp, uSeaTime, normalize(uWindDir)); float gf = far * lost * (0.45 + 1.1 * cbzSNoise(sp * 0.013 + 3.0 - uWindDir * (uSeaTime * 0.02)));",
      "    slope += fs.xy * sqrt(gf); mss += max(0.0, lost - gf * (1.0 - fs.z)); }",
      "  float foamC = 0.0;",
      "  if (uImpLive > 0.5) { vec4 eI = cbzEntryImpulse(sp, uSeaTime, fp); slope += eI.yz; foamC = max(foamC, eI.w); }",
      "  vec4 wk = cbzWake(vSeaWorld.xz);",
      "  slope += wk.xy; foamC = max(foamC, wk.z);",
      "  if (rflow.z > 0.01) { vec3 fr = cbzFlowRipple(vSeaWorld.xz, rflow.xy, rflow.z, fp, uSeaTime); slope += fr.xy; foamC = max(foamC, fr.z * 0.5); }",
      // the sea standing in the streets is full of the streets
      "  float turb = max(0.12 * fresh, 0.62 * smoothstep(0.2, 0.9, uSwash.w) * (1.0 - smoothstep(uSwash.w, uSwash.w + 5.0, depth)));",
      "  float crest = max(hN, 0.0);",
      "  float allow = uClarity.x * (1.0 - smoothstep(uClarity.z, uClarity.w, eyeD));",
      // the wave-made foam is kept apart so a surface's own inputs can gate it
      // (the flood owns its froth inside the run-up field)
      kind === "external" ? "  float surfF = 0.0;" : "  surfF = max(surfF, cbzFloodFoam(vSeaWorld.xz, depth, uSeaTime));",
      "  float capF = cbzWhitecap(J, hN, fp, vSeaWorld.xz, uSeaTime) * calm;",
      "  capF *= 1.0 - 0.8 * smoothstep(0.2, 0.9, uSwash.w) * (1.0 - smoothstep(uSwash.w, uSwash.w + 1.5, depth));",
      "  if (uWater2.z > 0.5 && dist < 240.0) foamC = max(foamC, cbzContactFoam(vSeaWorld.xz) * 0.85);",
      opts.fragInputs || "",
      "  foamC = max(foamC, max(surfF, capF));",
      "  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));",
      // outside Snell's window a swimmer sees the water column mirrored
      "  #ifdef USE_FOG",
      "    vec3 cbzTir = fogColor * 0.92;",
      "  #else",
      "    vec3 cbzTir = uSkyLow * 0.2;",
      "  #endif",
      "  vec4 sh = under > 0.5 ? cbzWaterShadeUnder(vSeaWorld, N, V, mss, cbzTir, max(depth, 0.4), foamC, fp, uSeaTime)",
      "    : cbzWaterShade(vSeaWorld, vSeaWorld.xz, N, V, mss, mix(depth, max(depth, 3.5 * smoothstep(0.0, 0.25, depth)), still), turb, clamp(foamC, 0.0, 1.0), crest, allow, fp, uSeaTime);",
      "  vec3 outColor = sh.rgb;",
      "  if (uSeaLampC.w > 0.5 && under < 0.5) outColor += cbzLampGlints(N, V, vSeaWorld, max(mss, 0.002)) * (1.0 - clamp(foamC, 0.0, 1.0)) / max(sh.a, 0.02);",
      "  float foam = foamC;",
      "  float solid = 0.0;",
      kind === "external" ? "  float outAlpha = 1.0;" : "  float outAlpha = thin;",
      opts.fragTail || "",
      opts.horizonFuse === true ?
        "  #ifdef USE_FOG\n  outColor = mix(outColor, fogColor, smoothstep(3600.0, 6400.0, dist));\n  #endif" : "",
      "  gl_FragColor = vec4(outColor, uSeaOpacity * max(sh.a, solid) * outAlpha);",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "  #include <fog_fragment>",
      "}",
    ].join("\n");
    const clear = translucentOn() || opts.transparent === true || U.uSeaOpacity.value < 0.999;
    const mat = new THREE.ShaderMaterial({
      name: opts.name || "CBZ Water",
      uniforms: U,
      vertexShader: vs,
      fragmentShader: fs,
      fog: true,
      transparent: clear,
      // the sea keeps its depth while blending; it draws after the bodies it shows
      depthWrite: opts.depthWrite == null ? true : !!opts.depthWrite,
      depthTest: true,
      side: THREE.DoubleSide,
    });
    mat.userData.waterUniforms = U;
    mat.userData.waterKind = kind;
    mat.userData.waterMode = "water-v4-" + kind;
    if (CBZ.groundMaskAttach) { try { CBZ.groundMaskAttach(mat); } catch (e) {} }
    seaMaterials.push(mat);
    return mat;
  };
  const seaMaterials = [];
  CBZ.waterSeaMaterials = function () { return seaMaterials; };

  // ============================================================
  //  8c. A BAKED SHORE FIELD FOR ANY HEIGHTFIELD WORLD
  // ============================================================
  //   R  0.5 - depth/8 m: > 0.5 is dry land (uShoreCut moves with sea level)
  //   G  1 - depth/2.4 m (fine depth in the shallows)
  //   B  depth/30 m
  //   A  surf exposure (1: open water everywhere an island meets the sea)
  // Baked in time slices into a private array and published whole when done,
  // so the GPU and the CPU (which reads tex.image.data) never see a half field.
  const FIELD_RANGE = 8.0;
  CBZ.waterFieldCut = function (surge, margin) {
    return 0.5 + ((+surge || 0) + (margin == null ? 0.6 : +margin)) / FIELD_RANGE;
  };
  CBZ.waterBakeField = function (o) {
    o = o || {};
    const isPhone = CBZ.deviceClass === "phone";
    const defN = isPhone ? 256 : 512;
    const N = Math.max(64, Math.min(isPhone ? 256 : 1024, o.size | 0 || defN));
    const cx = +o.cx || 0, cz = +o.cz || 0, half = Math.max(50, +o.half || 800);
    const groundAt = o.groundAt, seaY0 = Number.isFinite(+o.seaY) ? +o.seaY : 0;
    const data = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) { data[i * 4] = 0; data[i * 4 + 1] = 0; data[i * 4 + 2] = 255; data[i * 4 + 3] = 255; }
    let work = typeof groundAt === "function" ? new Uint8Array(data.length) : null;
    const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    const bounds = new THREE.Vector4(cx - half, cz - half, cx + half, cz + half);
    let row = 0, surf = null;
    const h = {
      tex: tex, bounds: bounds, shore: null, done: typeof groundAt !== "function", baked: true,
      step: function (ms) {
        if (h.done) return true;
        const now = function () { return typeof performance !== "undefined" ? performance.now() : Date.now(); };
        const until = now() + Math.max(0.5, +ms || 2);
        for (; row < N; row++) {
          if (now() > until) break;
          const z = cz - half + (row + 0.5) / N * half * 2;
          for (let c = 0; c < N; c++) {
            const x = cx - half + (c + 0.5) / N * half * 2;
            let g = +groundAt(x, z);
            if (!Number.isFinite(g)) g = seaY0 - 60;
            const depth = seaY0 - g;
            const q = (row * N + c) * 4;
            work[q] = Math.round(Math.max(0, Math.min(1, 0.5 - depth / FIELD_RANGE)) * 255);
            work[q + 1] = Math.round(Math.max(0, Math.min(1, 1 - depth / 2.4)) * 255);
            work[q + 2] = Math.round(Math.max(0, Math.min(1, depth / 30)) * 255);
            work[q + 3] = 255;
          }
        }
        if (row >= N) {
          if (work) { data.set(work); work = null; tex.needsUpdate = true; }
          // then the beach's own picture (world/water_shore.js), from the bed with nothing built on it
          if (o.beachAt && !h.shore) {
            surf = surf || CBZ.shoreField({ N: N, cx: cx, cz: cz, half: half, seaY: seaY0, height: o.beachAt, solid: o.solidAt, breaker: o.breaker, runup: o.runup, slope: o.slope });
            for (;;) { const r = surf.next(); if (r.done) { h.shore = r.value; surf = null; break; } if (now() > until) return false; }
          }
          h.done = true;
          if (h.onDone) { try { h.onDone(h); } catch (e) {} }
        }
        return h.done;
      },
    };
    return h;
  };

  // ============================================================
  //  9. MODE-SCOPED DISASTER WATER
  // ============================================================
  // The island / shark-sim sea: the one sea material in "arena" mode on the
  // camera disc, cut to the span the island's haze has to reach.
  CBZ.waterBuildDisasterGeometry = function (span, segments) {
    const outer = Math.max(400, (+span || 2048) * 0.78);
    const geo = CBZ.waterBuildSurfaceGeometry({ tier: CBZ.qualityLevel, outerRadius: outer });
    const rings = geo.userData.waterRadial.rings;
    // re-centred on the camera in the vertex program: the mesh sits at x = z = 0
    geo.userData.waterDisasterGrid = { span: +span || 2048, segments: segments | 0 || rings, radial: true, outer: outer };
    return geo;
  };

  // The islands' directors write their sea state as amp/chop around a calm
  // baseline of 0.86 / 0.72; the multiplier on the live spectrum is the ratio.
  const ARENA_AMP0 = 0.86, ARENA_CHOP0 = 0.72;
  function arenaMulS(amp) { return Math.max(0, Math.min(2.5, (Number.isFinite(+amp) ? +amp : ARENA_AMP0) / ARENA_AMP0)); }
  function arenaMulW(chop) { return Math.max(0, Math.min(2.5, (Number.isFinite(+chop) ? +chop : ARENA_CHOP0) / ARENA_CHOP0)); }
  CBZ.waterArenaMul = function (amp, chop, out) {
    out = out || {};
    out.s = arenaMulS(amp); out.w = arenaMulW(chop);
    return out;
  };

  CBZ.waterDisasterSurfaceY = function (x, z, meanY, amp, chop, t) {
    if (!Number.isFinite(t)) t = CBZ.waterClock();
    let wave = surfaceEval(x, z, t, true, arenaMulS(amp), arenaMulW(chop), false, _se).h;
    // a flood a metre deep carries no metre-high swell: inside the run-up
    // field the swell scales with the depth under it, as the vertex stage does
    const F = CBZ.tsuRunup && CBZ.tsuRunup.current ? CBZ.tsuRunup.current() : null;
    if (F) {
      const r = F.sample(x, z, _runSY);
      if (r.in > 0) { const k = Math.min(1, Math.max(0, r.depth / 2.5)); wave *= 1 - r.in + r.in * k; }
    }
    return meanY + wave;
  };
  const _runSY = {};

  /* ============================================================
     WHAT FLOODWATER LEAVES (2026-10-19). One look for the residue of every
     flood in the game: the flash flood's silt (systems/flashflood.js) and
     the tsunami's (world/tsunami_scene.js), and the waterline on the walls
     they stood against.

     OWNER: "it dries up way too fast and just leaves a weird colour on the
     ground. Wildfires leave a very real colour." The old films were one flat
     tint each (a 0.38-alpha brown box on the walls, an opaque brown sheet or
     a 64-cell grey veil on the ground) with a clock that dried them in 22 s.
     What the Ahr valley 2021, Derbyshire 2019 and the Tohoku "black tsunami"
     deposits look like instead:
       - a brown-grey MUD AND SILT FILM, thickest where the water was deep,
         slow and stood longest (the lows, the slack behind things), thin and
         patchy on the rises, so the ground shows through it;
       - dark, glossy and near-black-brown while wet; it dries from the thin
         edges and the high spots inward to a PALE grey-tan crust, the thick
         pans last, and those shrink into plates (mud cracks);
       - the drift the water carried, stranded in a ragged WRACK LINE at the
         high-water mark (twigs, grass, litter, the odd pale scrap);
       - on every wall a crisp dark tide line at the peak with a scum band
         under it and a mottled film below, darker while wet.
     Like the burn scar it is texture on the ground, never a colour pasted on
     it: per-cell inputs, world-space noise at three scales so the grid never
     shows, ragged edges. Seven value-noise taps a fragment: phone money.

     cbzFloodResidue(p, thick, dry, edge, comb, out gloss) -> (albedo, cover)
       p     world xz
       thick 0..1 how much settled here
       dry   0..1 the drying clock (0 just emerged, 1 long dry)
       edge  0..1 inside the high-water band, where the wrack is stranded
       comb  the direction the last of the water ran (zero: none)
     cbzWaterline(b, along, y, wet) -> (albedo, cover)
       b metres below the high-water line, along a coordinate along the wall
     ============================================================ */
  CBZ.floodResidueDrySecs = 150;
  CBZ.floodResidueGLSL = function () {
    return [
      "float cbzRsH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }",
      "float cbzRsN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
      "  return mix(mix(cbzRsH(i), cbzRsH(i + vec2(1.0, 0.0)), f.x), mix(cbzRsH(i + vec2(0.0, 1.0)), cbzRsH(i + vec2(1.0, 1.0)), f.x), f.y); }",
      "vec4 cbzFloodResidue(vec2 p, float thick, float dry, float edge, vec2 comb, out float gloss) {",
      "  float n1 = cbzRsN(p * 0.13);",            // ~8 m: where it settled thicker
      "  float n2 = cbzRsN(p * 0.61 + 5.3);",      // ~1.6 m mottling
      "  float n3 = cbzRsN(p * 2.7 - 3.1);",       // ~0.4 m grain
      // combed out along the last of the flow
      "  float cl = length(comb);",
      "  vec2 cd = cl > 0.01 ? comb / cl : vec2(1.0, 0.0);",
      /* NOT A COMB (2026-10-20): this was noise stretched 13:1 along the
         drain direction, looked up at (dot(p, perp), dot(p, dir)) with p the
         world position: long ruled smears across the whole aftermath, and on
         the flash flood (whose drain direction changes cell to cell) arcs
         swung about the world origin. What the last of the water leaves is
         irregular: lobes and tongues pushed a metre or two down the drain,
         an isotropic field displaced along it (bounded, so it never smears). */
      "  float stri = cl > 0.01 ? cbzRsN(p * 0.45 + cd * (n1 * 2.2 - 1.1) + 7.7) : 0.5;",
      // the mottling only where something settled (it used to lay a faint
      // film on every wetted cell, deposit or not)
      "  float th = clamp(thick * (0.62 + 0.76 * n1) + ((n2 - 0.5) * 0.26 + (stri - 0.5) * 0.2) * smoothstep(0.0, 0.12, thick), 0.0, 1.0);",
      // the drying front: thin film and the rises first, the thick lows last
      "  float dk = clamp(dry * 1.75 - th * 0.8 - (n2 - 0.5) * 0.34 - (n3 - 0.5) * 0.12, 0.0, 1.0);",
      "  float d = smoothstep(0.22, 0.52, dk);",
      "  vec3 wetC = mix(vec3(0.115, 0.090, 0.060), vec3(0.205, 0.160, 0.108), n2);",
      // dried silt and sand: a pale warm tan, browner where it lies thick
      "  vec3 dryC = mix(vec3(0.20, 0.172, 0.130), vec3(0.27, 0.235, 0.180), n2 * 0.6 + n3 * 0.4);",
      "  dryC *= mix(vec3(1.0), vec3(0.88, 0.82, 0.72), th);",
      "  vec3 col = mix(wetC, dryC, d);",
      // half-dry: a damp darker rim just behind the drying front
      "  col *= 1.0 - 0.22 * smoothstep(0.10, 0.22, dk) * (1.0 - smoothstep(0.22, 0.42, dk));",
      // thick dried mud shrinks into plates
      "  float cr = 1.0 - abs(cbzRsN(p * 1.15 + n2 * 0.7) * 2.0 - 1.0);",
      "  float crack = smoothstep(0.90, 0.97, cr) * smoothstep(0.45, 0.8, th) * smoothstep(0.62, 0.95, dk);",
      "  col *= 1.0 - 0.6 * crack;",
      // coverage: thick buries the ground, thin lets it through; wet soil darkens more
      "  float a = smoothstep(0.03, 0.5, th) * (0.5 + 0.48 * smoothstep(0.25, 0.75, th));",
      "  a = max(a, (1.0 - d) * smoothstep(0.0, 0.2, thick) * 0.6);",
      // a thin film that has dried is a dusting the ground shows through
      "  a *= mix(1.0, 0.3, d * (1.0 - smoothstep(0.3, 0.7, th)));",
      // water still standing in the deepest pockets
      "  float pud = smoothstep(0.74, 0.82, th + n3 * 0.06) * (1.0 - smoothstep(0.12, 0.5, dry * 1.3));",
      "  col = mix(col, vec3(0.074, 0.060, 0.043), pud);",
      "  a = max(a, pud);",
      // the wrack: what the water carried, dropped where it stopped
      "  float clump = smoothstep(0.55, 0.78, cbzRsN(p * 1.9 + 11.0) * 0.6 + n3 * 0.4);",
      "  float bits = smoothstep(0.80, 0.93, cbzRsN(p * 6.3 + 2.0));",
      // a sheet that carried nothing strands little
      "  edge *= 0.3 + 0.7 * smoothstep(0.0, 0.1, thick);",
      "  float wr = edge * clump;",
      "  col = mix(col, mix(vec3(0.026, 0.021, 0.014), vec3(0.07, 0.056, 0.038), n3), wr);",
      "  col = mix(col, vec3(0.30, 0.29, 0.26), edge * bits * (1.0 - wr) * 0.6);",
      "  a = max(a, max(wr * 0.95, edge * bits * 0.55));",
      "  gloss = (1.0 - d) * (0.35 + 0.65 * pud);",
      "  return vec4(col, clamp(a, 0.0, 1.0));",
      "}",
      "vec4 cbzWaterline(float b, float along, float y, float wet) {",
      "  b += (cbzRsN(vec2(along * 0.85, 3.0)) - 0.5) * 0.14;",
      "  if (b < 0.0) return vec4(0.0);",
      "  float drip = smoothstep(0.32, 0.78, cbzRsN(vec2(along * 2.1, y * 0.14)));",
      "  float mott = cbzRsN(vec2(along * 0.65, y * 0.55));",
      "  vec3 mud = mix(vec3(0.20, 0.172, 0.130), vec3(0.105, 0.086, 0.060), wet);",
      // the film is heaviest low down, where the water stood longest
      "  float a = mix(0.42, 0.76, smoothstep(0.08, 1.5, b)) * (0.78 + 0.28 * drip + 0.14 * mott);",
      "  a *= smoothstep(0.015, 0.08, b);",
      "  float line = 1.0 - smoothstep(0.05, 0.14, b);",
      "  float scum = smoothstep(0.12, 0.17, b) * (1.0 - smoothstep(0.30, 0.46, b)) * smoothstep(0.30, 0.58, cbzRsN(vec2(along * 3.6, y * 4.5)));",
      "  vec3 col = mud * (0.82 + 0.34 * mott);",
      "  col = mix(col, vec3(0.018, 0.016, 0.013), line);",
      "  col = mix(col, vec3(0.38, 0.36, 0.32), scum * 0.92);",
      "  return vec4(col, clamp(max(a, max(line * 0.96, scum * 0.85)), 0.0, 1.0));",
      "}",
    ].join("\n");
  };

  /* THE RUN-UP FIELD, READ ON THE GPU: world/tsunami_sheet.js's picture of the
     flow (surface, depth, current x and z; half floats, a square a texel).
     Returns (surface, depth, speed, inside weight) and the surface's slope. */
  const RUN_GLSL = [
    "uniform sampler2D uRunTex;",
    "uniform vec4 uRunB;",
    "uniform float uRunOn;",
    "vec4 cbzRun(vec2 xz, out vec2 grad) {",
    "  grad = vec2(0.0);",
    "  vec2 uv = (xz - uRunB.xy) / uRunB.z, g = uv * uRunB.w;",
    "  float w = clamp(min(min(g.x, g.y), min(uRunB.w - g.x, uRunB.w - g.y)) / 1.5, 0.0, 1.0);",
    "  if (w <= 0.0) return vec4(0.0);",
    "  float c = 1.0 / uRunB.w; vec4 a = textureLod(uRunTex, uv, 0.0);",
    "  grad = vec2(textureLod(uRunTex, uv + vec2(c, 0.0), 0.0).x - a.x, textureLod(uRunTex, uv + vec2(0.0, c), 0.0).x - a.x) * c * uRunB.w * uRunB.w / uRunB.z;",
    "  return vec4(a.x, max(a.y, 0.0), length(a.zw), w);",
    "}",
  ].join("\n");

  /* opts.kind "city": the same water for Gang City and Frontier (city/tsunami.js
     puts it on the world's own sea sheet while the sea is ashore and takes it
     off again): opts.uniforms is that sheet's live block, which keeps its own
     driver, its shore mask, its lakes and its air; this adds what the flood
     needs to it. One flood, every world. */
  CBZ.makeDisasterWaterMaterial = function (opts) {
    opts = opts || {};
    const CITY = opts.kind === "city";
    const U = CITY && opts.uniforms ? opts.uniforms : CBZ.waterCommonUniforms();
    // the director's sea state (0.86 / 0.72 is calm); uSeaMul carries the ratio
    U.uDisasterAmp = { value: Number.isFinite(opts.amp) ? +opts.amp : ARENA_AMP0 };
    U.uDisasterChop = { value: Number.isFinite(opts.chop) ? +opts.chop : ARENA_CHOP0 };
    if (!CITY) { U.uSeaMul.value.x = arenaMulS(U.uDisasterAmp.value); U.uSeaMul.value.y = arenaMulW(U.uDisasterChop.value); }
    U.uSeaOpacity = { value: Number.isFinite(opts.opacity) ? +opts.opacity : 1.0 };
    U.uDisasterOpacity = U.uSeaOpacity;
    U.uDisasterFoam = { value: Number.isFinite(opts.foam) ? +opts.foam : 0.45 };
    U.uDisasterTint = U.uSeaColor;
    // the silt field: where the water carries mud (world/tsunami_silt.js)
    U.uSiltTex = { value: null };
    U.uSiltB = { value: new THREE.Vector4(0, 0, 1, 0) };   // x0, z0, size, on
    U.uDwFrontC = { value: new THREE.Vector2(0, 0) };     // event origin, world XZ
    U.uDwFrontDir = { value: new THREE.Vector2(1, 0) };   // unit travel direction
    U.uDwFrontS = { value: -1e9 };                        // front position along it
    U.uDwFrontRun = { value: 110 };
    U.uDwAhead = { value: 0 };                            // m the sheet sits lower ahead of the front
    U.uDwMud = { value: new THREE.Color(0x17170f) };
    U.uDwFlow = { value: new THREE.Vector2(1, 0) };
    U.uDwFlowSpd = { value: 0 };
    U.uDwStand = { value: 0 };
    U.uDwChurn = { value: 0 };                            // 0..1.5: the boil behind the front
    U.uDwSed = { value: 0 };                              // 0..1: the event's own mud load
    // (cx, cz, r, sink): the sheet is pulled `sink` m down inside r so no
    // swell crest stripes the island's plain while the sea is calm
    U.uDwDryDisc = { value: new THREE.Vector4(0, 0, 0, 0) };
    U.uDwSilt = { value: new THREE.Color(0x10201f) };
    U.uDwFoam = { value: new THREE.Color(0x4b4d47) };
    // THE RUN-UP FIELD (world/tsunami_runup.js): while attached, the sheet
    // over its domain IS the field's surface, its swell scaled by the depth
    // under it, its dry cells discarded
    U.uRunTex = { value: null };
    U.uRunB = { value: new THREE.Vector4(0, 0, 1, 2) };   // x0, z0, size (m), cells per side
    U.uRunOn = { value: 0 };
    U.uRunRest = { value: -0.8 };

    const vDecl = [
      RUN_GLSL,
      "varying vec4 vRun;",
      "uniform vec4 uDwDryDisc;",
      "uniform vec2 uDwFrontC;",
      "uniform vec2 uDwFrontDir;",
      "uniform float uDwFrontS;",
      "uniform float uDwAhead;",
    ].join("\n");
    const vTail = [
      "  float dwDisc = 1.0 - smoothstep(uDwDryDisc.z - 8.0, uDwDryDisc.z, length(wWorld.xz - uDwDryDisc.xy));",
      "  wWorld.y -= uDwDryDisc.w * dwDisc;",
      // ahead of a tsunami front the island's plain keeps its calm-sea sink
      "  vec2 dwRel = wWorld.xz - uDwFrontC;",
      "  float dwLat = dot(dwRel, vec2(-uDwFrontDir.y, uDwFrontDir.x));",
      "  float dwWob = sin(dwLat * 0.017) * 3.8 + sin(dwLat * 0.043 + 1.7) * 1.8;",
      "  float dwAk = uDwAhead > 0.001 ? smoothstep(-2.0, 10.0, dot(dwRel, uDwFrontDir) - uDwFrontS + dwWob) : 0.0;",
      // (the city's sheet has already sunk by the front's drop: waterVertexBody)
      CITY ? "" : "  wWorld.y -= cbzFrontDrop(wWorld.xz) + dwAk * 3.0 * dwDisc * step(uDwDryDisc.w, 0.01);",
      "  vec2 rG = vec2(0.0);",
      "  vec4 rS = uRunOn > 0.5 ? cbzRun(wXZ, rG) : vec4(0.0);",
      "  if (rS.w > 0.0) {",
      "    float rk = clamp(rS.y / 2.5, 0.0, 1.0);",
      // subtle live hydraulic boil displacement in fast/steep floodwater so the torrent heaves
      "    float bSpd = smoothstep(0.6, 4.5, rS.z) * smoothstep(0.15, 1.2, rS.y);",
      "    float boilY = (sin(wXZ.x * 0.42 + uSeaTime * 3.1) * cos(wXZ.y * 0.37 - uSeaTime * 2.6) + 0.5 * sin((wXZ.x - wXZ.y) * 0.78 + uSeaTime * 4.4)) * 0.18 * bSpd;",
      "    wWorld.y = mix(wWorld.y, rS.x + wHeight * rk + boilY, rS.w);",
      "    wWorld.xz = mix(wWorld.xz, wXZ + wDisp.xz * rk, rS.w);",
      "  }",
      "  vRun = vec4(rS.y, rS.z, length(rG), rS.w);",
    ].join("\n");
    const fDecl = [
      RUN_GLSL,
      "varying vec4 vRun;",
      "uniform float uRunRest;",
      "uniform sampler2D uSiltTex;",
      "uniform vec4 uSiltB;",
      "uniform vec2 uDwFrontC;",
      "uniform vec2 uDwFrontDir;",
      "uniform float uDwFrontS;",
      "uniform vec2 uDwFlow;",
      "uniform float uDwFlowSpd;",
      "uniform float uDwChurn;",
      "uniform float uDwSed;",
      "uniform float uDwFrontRun;",
      "float cbzSilt(vec2 xz) {",
      "  if (uSiltB.w < 0.5) return 0.0;",
      "  vec2 uv = (xz - uSiltB.xy) / uSiltB.z;",
      "  float e = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));",
      "  if (e <= 0.0) return 0.0;",
      "  return textureLod(uSiltTex, uv, 0.0).r * clamp(e * 40.0, 0.0, 1.0);",
      "}",
      // value noise for the silt's mottling (a fract hash: no sin of large coordinates)
      "float cbzVNoise(vec2 p) {",
      "  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
      "  return mix(mix(cbzHash(i), cbzHash(i + vec2(1.0, 0.0)), f.x), mix(cbzHash(i + vec2(0.0, 1.0)), cbzHash(i + vec2(1.0, 1.0)), f.x), f.y);",
      "}",
    ].join("\n");
    /* THE FLOOD IS THE SEA. What makes the water on the land different is
       only what the one shading model is told: its depth (the run-up's), the
       mud it carries (the run-up on the land, the silt field at sea), its own
       surface slope, the current that ripples it and the froth where it runs
       fast and steep. No private colours, normals or highlights. */
    const fInputs = [
      "  float rLand = dwRun.w * smoothstep(uRunRest - 1.2, uRunRest + 0.3, dwRun.x - dwRun.y) * smoothstep(0.0, 0.03, dwRun.y);",
      "  float dwSilt = cbzSilt(vSeaWorld.xz);",
      "  if (dwSilt > 0.004) {",
      "    vec2 sq = vSeaWorld.xz * 0.035 + uDwFlow * uSeaTime * 0.012;",
      "    float sn = cbzVNoise(sq) * 0.62 + cbzVNoise(sq * 2.31 + 17.7) * 0.38;",
      "    dwSilt = clamp(dwSilt * (0.45 + 1.1 * sn) - 0.04, 0.0, 1.0);",
      "  }",
      "  turb = max(dwSilt, 0.90 * rLand);",
      // the bore's own load behind its front, laterally bounded & organically broken
      "  vec2 fRel = vSeaWorld.xz - uDwFrontC;",
      "  float fLat = dot(fRel, vec2(-uDwFrontDir.y, uDwFrontDir.x));",
      "  float fWob = sin(fLat * 0.017) * 3.8 + sin(fLat * 0.043 + 1.7) * 1.8;",
      "  float fdS = dot(fRel, uDwFrontDir) - uDwFrontS + fWob;",
      "  float fWing = 1.0 - smoothstep(260.0, 440.0, abs(fLat));",
      "  float behind = (1.0 - smoothstep(-3.0, 5.0, fdS)) * exp(min(0.0, fdS) / max(uDwFrontRun * 2.0, 1.0)) * fWing;",
      "  turb = max(turb, uDwSed * behind);",
      /* INSIDE THE RUN-UP FIELD:
         CRITICAL: open-sea cells inside the run-up square MUST look identical
         to the surrounding open ocean (ZERO visible square domain edge!).
         So flood turbidity, torrent boils, and current foam ribbons are gated
         strictly to FLOODED LAND (`rLand`), while open-sea churn behind the
         breaking bore is owned cleanly by `behind` / `uDwChurn * zone`.
         CRITICAL 2: all directional noise projections use the UNIFORM flow
         basis (`uFl`, `uCr`) — NEVER a spatially-varying gradient vector — so
         world coordinates never produce moire barcode stripes! */
      "  float rIn = dwRun.w;",
      "  float rL = rLand;",
      // only suppress shore surf / whitecaps on flooded land, NOT on the open sea inside the square
      "  surfF *= 1.0 - rL; capF *= 1.0 - rL;",
      "  if (rIn > 0.001) {",
      "    depth = mix(depth, dwRun.y, rIn);",
      "    float rk = clamp(dwRun.y / 2.2, 0.0, 1.0);",
      "    slope -= ws.xy * (1.0 - rk) * rIn;",
      "    mss = mix(mss, 0.007 + 0.014 * rk, rL);",
      "    if (rL > 0.004) {",
      "      float spd = min(max(dwRun.z, uDwFlowSpd * 0.42 * smoothstep(0.18, 0.9, dwRun.y)), 7.5);",
      "      turb = max(turb, rL * smoothstep(0.15, 1.8, spd) * max(uDwSed, 0.78));",
      "      vec2 uFl = normalize(uDwFlow + vec2(0.0001, 0.0));",
      "      vec2 uCr = vec2(-uFl.y, uFl.x);",
      "      float fT = 1.6;",
      "      float ph0 = fract(uSeaTime / fT), ph1 = fract(uSeaTime / fT + 0.5);",
      "      float fw = 1.0 - abs(ph0 * 2.0 - 1.0);",
      "      vec2 adv0 = uFl * (min(spd, 4.5) * ph0 * fT);",
      "      vec2 adv1 = uFl * (min(spd, 4.5) * ph1 * fT);",
      // organic dark/light mud swirls in the torrent
      "      float mSwirl = cbzVNoise((vSeaWorld.xz - adv0) * 0.075);",
      "      turb = clamp(turb * (0.80 + 0.26 * mSwirl), 0.0, 1.0);",
      "      slope += clamp(dwRunGv, vec2(-0.85), vec2(0.85)) * rL;",
      // flow-advected fine water ripples (glossy liquid relief)
      "      slope -= dtl.xy * rL;",
      "      float kf = rL * (0.42 + 0.72 * smoothstep(0.3, 3.2, spd)) * clamp(dwRun.y / 0.25, 0.0, 1.0);",
      "      vec3 fd0 = cbzDetail(vSeaWorld.xz - adv0, uSeaTime, fp, uFl, kf);",
      "      vec3 fd1 = cbzDetail(vSeaWorld.xz - adv1 + 17.3, uSeaTime, fp, uFl, kf);",
      "      vec3 fdd = fd0 * fw + fd1 * (1.0 - fw);",
      "      slope += fdd.xy * 1.15; mss += fdd.z * 0.35 * rL;",
      // boiling upwelling domes & heavy liquid heave (isotropic + uniform-basis, ZERO striping!)
      "      float wrp = cbzSNoise(vSeaWorld.xz * 0.075 + vec2(uSeaTime * 0.07, -uSeaTime * 0.05));",
      LOW_WATER ? "" : "      vec2 bq0 = vec2(dot(vSeaWorld.xz - adv0, uFl) * 0.10, dot(vSeaWorld.xz, uCr) * 0.18) + vec2(wrp * 0.85, wrp * 0.70);",
      LOW_WATER ? "" : "      float bN0 = cbzVNoise(bq0) * 0.62 + cbzVNoise(bq0 * 2.25 + 4.1) * 0.38;",
      LOW_WATER ? "" : "      float bNx = cbzVNoise(bq0 + vec2(0.22, 0.0)) * 0.62 + cbzVNoise((bq0 + vec2(0.22, 0.0)) * 2.25 + 4.1) * 0.38;",
      LOW_WATER ? "" : "      float bNz = cbzVNoise(bq0 + vec2(0.0, 0.22)) * 0.62 + cbzVNoise((bq0 + vec2(0.0, 0.22)) * 2.25 + 4.1) * 0.38;",
      LOW_WATER ? "" : "      float bAmp = rL * (0.20 + 0.34 * smoothstep(0.5, 4.0, spd)) * smoothstep(0.10, 0.55, dwRun.y) * (1.0 - smoothstep(0.35, 1.5, fp));",
      LOW_WATER ? "" : "      slope += (uFl * (bNx - bN0) + uCr * (bNz - bN0)) * (2.1 * bAmp);",
      // TASTEFUL MIYAKO TORRENT FOAM: ~80% glistening dark charcoal-umber water,
      // ~20% delicate current-streaked foam ribbons, eddy lace & breaking rapids!
      "      float Fr = dwRun.z / sqrt(9.81 * max(dwRun.y, 0.02));",
      "      float jump = smoothstep(0.85, 1.65, Fr) * smoothstep(0.04, 0.18, dwRunG);",
      "      float steepFace = smoothstep(0.28, 0.78, dwRunG) * smoothstep(0.10, 0.55, dwRun.y);",
      "      float lip = (1.0 - smoothstep(0.06, 0.36, dwRun.y)) * smoothstep(1.1, 2.8, dwRun.z);",
      "      vec2 ribQ0 = vec2(dot(vSeaWorld.xz - adv0, uFl) * 0.048, dot(vSeaWorld.xz, uCr) * 0.19) + vec2(wrp * 1.1, wrp * 1.6);",
      "      vec2 ribQ1 = vec2(dot(vSeaWorld.xz - adv1, uFl) * 0.048, dot(vSeaWorld.xz, uCr) * 0.19) + vec2(wrp * 1.1, wrp * 1.6) + 19.3;",
      "      float rib0 = cbzSNoise(ribQ0) * 0.58 + cbzSNoise(ribQ0 * 2.3 + 3.7) * 0.42;",
      "      float rib1 = cbzSNoise(ribQ1) * 0.58 + cbzSNoise(ribQ1 * 2.3 + 3.7) * 0.42;",
      "      float rib = mix(rib1, rib0, fw);",
      "      float ribbonMask = smoothstep(0.65, 0.87, rib);",
      "      float flowFoam = ribbonMask * smoothstep(0.7, 3.6, spd) * (0.28 + 0.28 * uDwChurn) * smoothstep(0.12, 0.50, dwRun.y);",
      "      float scumWeb = smoothstep(0.70, 0.88, cbzSNoise(vSeaWorld.xz * 0.11 + wrp * 1.6) * 0.6 + cbzSNoise(vSeaWorld.xz * 0.30 - wrp * 1.2) * 0.4) * smoothstep(0.20, 0.85, dwRun.y) * (0.14 + 0.12 * uDwChurn);",
      "      foamC = max(foamC, rL * max(max(jump * 0.85, steepFace * 0.72), lip * 0.85) * mix(0.35, 1.0, smoothstep(0.30, 0.72, rib)));",
      "      foamC = max(foamC, rL * max(flowFoam, scumWeb));",
      "      foamC = max(foamC, rL * (1.0 - smoothstep(0.015, 0.07, dwRun.y)) * smoothstep(0.006, 0.022, dwRun.y) * 0.28 * smoothstep(0.35, 0.75, rib));",
      "    }",
      "  }",
      // behind the bore at sea: organically streaked whitewater wake bounded to the wave flanks
      "  if (uDwChurn > 0.001) {",
      "    float zone = (1.0 - smoothstep(-3.0, 4.0, fdS)) * exp(min(0.0, fdS) / 42.0) * fWing;",
      "    if (zone > 0.004) {",
      "      vec2 cq = vec2(fdS * 0.042 - uSeaTime * 0.16, fLat * 0.12);",
      "      float cW = cbzSNoise(cq * 0.65 + 5.1);",
      "      float cN = cbzSNoise(cq + vec2(cW * 1.3, cW * 0.9)) * 0.62 + cbzSNoise(cq * 2.4 - cW * 1.4 + 3.3) * 0.38;",
      "      float trail = smoothstep(mix(0.64, 0.28, zone), mix(0.88, 0.62, zone), cN);",
      "      foamC = max(foamC, uDwChurn * zone * trail * (1.0 - rL) * 0.72);",
      "      mss += 0.014 * uDwChurn * zone * (0.4 + 0.6 * cN);",
      "      slope += vec2(cN - 0.5, cW - 0.5) * (0.28 * uDwChurn * zone);",
      "    }",
      "  }",
    ].join("\n");
    /* THE LAND IS THE OVERLAY'S, THE SEA IS THE SHEET'S. The camera disc's
       vertices are metres apart a hundred metres out; a run-up a metre deep
       over rising ground, interpolated that coarsely, lies under the ground.
       So the field's land is drawn by a grid at the field's own cells
       (runOverlaySync), same uniforms, same shading; one per-pixel test
       partitions them along one contour. */
    const RUN_LAND = "(dwRun.x - dwRun.y > uRunRest - 0.5)";
    const fHead = [
      "  vec4 dwRun = vec4(0.0); vec2 dwRunGv = vec2(0.0);",
      "  if (uRunOn > 0.5 && vRun.w > 0.01) {",
      "    dwRun = cbzRun(vSeaWorld.xz, dwRunGv);",
      "    if (dwRun.w > 0.5 && dwRun.y < 0.006) discard;",
      "    if (dwRun.w > 0.5 && " + RUN_LAND + ") discard;",
      "  }",
      "  float dwRunG = length(dwRunGv);",
    ].join("\n");
    const mat = CBZ.waterSeaMaterial({
      kind: CITY ? "city" : "arena", uniforms: U, name: opts.name || "CBZ Disaster Water",
      vertexDecl: vDecl, vertexTail: vTail, fragDecl: fDecl, fragInputs: fInputs, fragHead: fHead, cutGuard: "dwRun.w < 0.5",
      transparent: opts.transparent === true,
      depthWrite: opts.depthWrite == null ? (U.uSeaOpacity.value >= 0.999) : !!opts.depthWrite,
    });
    mat.opacity = U.uSeaOpacity.value;
    mat.userData.waterMode = "shared-disaster-fresnel";
    return mat;
  };

  // the flow's picture into a sheet's uniforms, and the flood's own surface over it (world/tsunami_sheet.js)
  function runDrive(target, u) {
    const S = CBZ.tsuSheet, T = S ? S.field() : null;
    if (T) { u.uRunTex.value = T.a; u.uRunB.value.set(T.F.x0, T.F.z0, T.F.size, T.F.n); u.uRunRest.value = T.F.restY; u.uRunOn.value = 1; }
    else u.uRunOn.value = 0;
    if (S) S.sync(target && target.isObject3D ? target.parent : null);
  }

  // Hand an arena sea its baked field (CBZ.waterBakeField handle).
  /* NO SHORE: the open sea between the isles (world/archipelago.js toSea).
     The sheet forgets the last island's land mask, and the baked field goes
     with it (it held the island's ground function). */
  CBZ.waterClearField = function (target) {
    const mat = target && target.material ? target.material : target;
    const u = mat && mat.userData && mat.userData.waterUniforms;
    if (!u) return false;
    if (u.uSeaHasLandMask) u.uSeaHasLandMask.value = 0;
    if (u.uSeaLandMask) u.uSeaLandMask.value = null;
    const old = mat.userData.waterField;
    if (old && old.baked && old.tex) { old.done = true; old.tex.dispose(); if (old.shore) old.shore.dispose(); }
    mat.userData.waterField = null;
    CBZ.shoreUse(null);
    if (mat.userData.waterKind === "arena") arenaGeo = null;
    return true;
  };
  CBZ.waterSetField = function (target, field) {
    const mat = target && target.material ? target.material : target;
    const u = mat && mat.userData && mat.userData.waterUniforms;
    if (!u || !field || !field.tex) return false;
    u.uSeaLandMask.value = field.tex;
    u.uSeaLandBounds.value.copy(field.bounds);
    u.uSeaHasLandMask.value = 1;
    /* A FIELD BAKED HERE IS THE SEA'S OWN: the one it replaces goes (each
       Isles island the sea moves to bakes a new 512x512 shore field; the old
       ones stayed on the GPU with their 1 MB arrays, 2 a round trip) */
    const old = mat.userData.waterField;
    if (old && old !== field && old.baked && old.tex && old.tex !== field.tex) { old.done = true; old.tex.dispose(); if (old.shore) old.shore.dispose(); }
    mat.userData.waterField = field;
    CBZ.shoreUse(field.shore);
    // the CPU twin reads the same bytes (published whole when a bake completes)
    if (mat.userData.waterKind === "arena") {
      arenaGeo = geoFrom(field.tex, field.bounds);
      if (field.baked && !field.done) field.onDone = function () { if (mat.userData.waterField === field) { arenaGeo = geoFrom(field.tex, field.bounds); CBZ.shoreUse(field.shore); } };
    }
    return true;
  };

  /* THE RUN-UP AND THE MUD ON A SHEET THAT HAS ITS OWN DRIVER (the city's):
     the field's texture, the land's own grid, the silt, the event's front.
     Once a frame after the sheet's own uniforms. */
  CBZ.waterDriveRunup = function (target, state) {
    const mat = target && target.material, u = mat && mat.userData && mat.userData.waterUniforms;
    if (!u || !u.uRunOn) return false;
    runDrive(target, u);
    siltDrive(u); frontDrive(u, state || {});
    if (Number.isFinite((state || {}).sediment)) u.uDwSed.value = Math.max(0, Math.min(1, +state.sediment));
    return true;
  };
  const _siltB = {};
  function siltDrive(u) {
    if (!u.uSiltB) return;
    const SL = CBZ.tsuSilt, stx = SL && SL.live ? SL.texture() : null;
    if (stx) {
      const b = SL.bounds(_siltB);
      u.uSiltTex.value = stx;
      u.uSiltB.value.set(b.x0, b.z0, b.size, 1);
    } else u.uSiltB.value.w = 0;
  }
  CBZ.waterDriveDisasterSurface = function (target, state) {
    const mat = target && target.material ? target.material : target;
    const u = mat && mat.userData && mat.userData.waterUniforms;
    if (!u) return false;
    CBZ.waterDriveCommonUniforms(u);
    // The island's field is in DEPTH units, so its land cut follows the live
    // surge in metres (the city's ramp cut written above does not apply).
    u.uShoreCut.value = CBZ.waterFieldCut(_surge, 0.6);
    // finish baking the field a slice per frame, off the load path
    const fld = mat.userData && mat.userData.waterField;
    if (fld && !fld.done) fld.step(2.5);
    // the sea on screen has its own shore in force: one page holds several worlds, and the last one left its own (city/world.js does the same)
    if (target.parent && target.parent.visible) { const s = fld && fld.shore || null; if (CBZ.shoreCurrent() !== s) CBZ.shoreUse(s); }
    state = state || {};
    if (u.uRunOn) runDrive(target, u);
    // the director's sea state, as multipliers on the live spectrum
    if (Number.isFinite(state.amp)) u.uDisasterAmp.value = +state.amp;
    if (Number.isFinite(state.chop)) u.uDisasterChop.value = +state.chop;
    u.uSeaMul.value.x = arenaMulS(u.uDisasterAmp.value);
    u.uSeaMul.value.y = arenaMulW(u.uDisasterChop.value);
    arenaMulMax = Math.max(u.uSeaMul.value.x, u.uSeaMul.value.y);
    if (u.uDwSed) u.uDwSed.value = Math.max(0, Math.min(1, +state.sediment || 0));
    if (Number.isFinite(state.foam)) u.uDisasterFoam.value = +state.foam;
    if (Number.isFinite(state.opacity)) {
      u.uDisasterOpacity.value = +state.opacity;
      mat.opacity = +state.opacity;
      if (+state.opacity < 0.999 && !mat.transparent) { mat.transparent = true; mat.needsUpdate = true; }
      /* SEA_TRANSLUCENT made this number mean something. Before it, the sea was
         built transparent:false and a runtime opacity was simply ignored by the
         renderer; now the sheet really does fade — so the moment it stops being
         a full-bodied sea it must also stop writing depth, or a half-faded
         tsunami punches a hole in everything behind it. */
      if (translucentOn() && mat.userData && mat.userData.waterUniforms === u) {
        const solid = +state.opacity >= 0.999;
        if (mat.depthWrite !== solid) mat.depthWrite = solid;
      }
    }
    siltDrive(u);                       // where the water is brown (world/tsunami_silt.js)
    // ---- the turbid-front block. Absent from `state` = untouched, so an
    //      existing caller keeps its clean water without knowing this exists.
    frontDrive(u, state);
    return true;
  };
  function frontDrive(u, state) {
    if (u.uDwFrontC) {
      if (state.frontC) u.uDwFrontC.value.set(+state.frontC[0] || 0, +state.frontC[1] || 0);
      if (state.frontDir) {
        const dx = +state.frontDir[0] || 0, dz = +state.frontDir[1] || 0;
        const l = Math.hypot(dx, dz) || 1;
        u.uDwFrontDir.value.set(dx / l, dz / l);
        // A caller that has a front but no opinion about the flow is flowing
        // the way the front is going, which is true of every bore.
        if (!state.flowDir && u.uDwFlow) u.uDwFlow.value.set(dx / l, dz / l);
      }
      if (state.flowDir && u.uDwFlow) {
        const fx = +state.flowDir[0] || 0, fz = +state.flowDir[1] || 0;
        const fl = Math.hypot(fx, fz) || 1;
        u.uDwFlow.value.set(fx / fl, fz / fl);
      }
      /* CAPPED, and not for physics. The undertow really does run past 9 m/s,
         but the detail tile is a ~24 m pattern: advecting it that fast smears
         it into a grey blur, so the SEEN speed saturates where the eye stops
         reading translation and starts reading motion blur. The direction is
         never capped, which is the half that carries the undertow. */
      if (Number.isFinite(state.flowSpeed) && u.uDwFlowSpd) {
        u.uDwFlowSpd.value = Math.max(0, Math.min(4.5, +state.flowSpeed));
      }
      if (Number.isFinite(state.stand) && u.uDwStand) {
        u.uDwStand.value = Math.max(0, Math.min(1, +state.stand));
      }
      if (Number.isFinite(state.frontS)) u.uDwFrontS.value = +state.frontS;
      if (u.uDwChurn) u.uDwChurn.value = Number.isFinite(state.churn) ? Math.max(0, Math.min(1.5, +state.churn)) : 0;
      if (u.uDwAhead) u.uDwAhead.value = Number.isFinite(state.aheadDrop) ? Math.max(0, +state.aheadDrop) : 0;
      if (Number.isFinite(state.frontRun)) u.uDwFrontRun.value = Math.max(1, +state.frontRun);
      if (state.mud != null) u.uDwMud.value.set(state.mud);
    }
  }

  /* ============================================================
     THE BORE FACE: ONE BREAKING BORE, SHARED BY BOTH TSUNAMIS.

     2026-09-27 REWRITE. The last version was a clean, glassy, pale mint
     Hokusai curl with a neat white cap and a backlit turquoise lip: a toy
     wave, and at landfall a tan striped curtain. Tohoku and Aceh footage
     shows neither. A tsunami bore is:

       a STEEP DARK WALL (green-grey offshore, brown/grey-black once it has
         scoured the shelf) whose front is
       a ROLLING WHITEWATER AVALANCHE: lumpy cauliflower boils of dirty foam
         tumbling forward over the crest and pouring down the wall in tongues,
       flecked with DEBRIS (planks, wreckage) carried inside the churn,
       with SPRAY AND MIST blown BACK off the crest by the wind, and
       a CHURNING SKIRT of foam where the foot meets the water ahead of it.
       Far out and small, all of that averages to a WHITE LINE on the horizon.

     So the geometry is not a curl any more. The path runs back tail -> crest
     -> a near-vertical front -> a low boiling skirt, and `curl` throws the
     upper front forward into an overhang that is itself a mass of boils.

     EVERYTHING MOVES ON THE GPU. The old face rewrote ~1550 vertices, ran
     computeVertexNormals and six CPU-animated foam layers every frame (seven
     draw calls). Now the per-frame CPU cost is a handful of uniform writes:
       draw 1  the wall (+ skirt), vertex shader displaces it (swell, throw,
               crest lobes, cellular boils) and takes its own normal by
               finite differences; fragment paints foam, holes, tongues,
               debris and the far white line.
       draw 2  crest spray + mist: GPU-animated point sprites.

     CBZ.tsuFaceBuild({width, height, rnd}) -> handle   (caller adds handle.group)
     CBZ.tsuFaceUpdate(handle, {t, dt, height, turbid, curl, foam, x, y, z,
                                dirX, dirZ, seaY?, fade?})
       seaY (optional, world y of the water surface) seats the skirt and the
       wake on the water; without it the live waterEvent level is used.
     CBZ.tsuFaceDispose(handle)

     THE LINEAR-HEX TRAP: every colour constant below is LINEAR and goes
     through ACES + sRGB, so it lands much lighter than it reads here.
     ============================================================ */
  // [forward z (m at H=34), height 0..1] massive swell back -> plunging crest -> concave hollow wall -> boiling skirt
  const TSU_PATH = [
    [-38.0, 0.00], [-25.0, 0.08], [-15.0, 0.24], [-8.0, 0.48], [-3.2, 0.76], [0.2, 0.94],
    [2.8, 1.00],                                                   // plunging crest
    [4.6, 0.94], [5.1, 0.80], [4.5, 0.62], [4.0, 0.44], [4.2, 0.27], [5.0, 0.14], // concave hollow face -> foot
    [7.2, 0.085], [10.6, 0.045], [15.0, 0.018], [20.5, 0.0],       // wide turbulent boiling skirt
  ];
  const TSU_CREST_K = 6, TSU_TOE_K = 12;
  /* THIS FACE IS THE WAVE AT SEA ONLY (2026-10-20). Once it breaks, the
     bore on the land is world/tsunami_whitewater.js: geometry laid on the
     run-up field's own fronts, and white water as lit volume. The face's
     32-column bending (tsuBoreBands) that tried to drag one straight wave
     along a ragged front is gone; at the crash the caller fades it out
     (`fade`) while the crash burst and the bore take over. */
  const TSU_COLS = 256;
  const TSU_ROWS = 54;

  function cmr(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t
      + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
      + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }
  /* Rows along the path, spaced by WEIGHTED arc length: the front and the
     crest carry the boils and get ~3x the row density of the back tail and
     the skirt. Returns [{k, z, yf, arc}] with z/arc in metres at H=34. */
  function tsuRowsLayout(rows) {
    const K = TSU_PATH, n = K.length, SUB = 24, S = [];
    for (let i = 0; i < n - 1; i++) {
      const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(n - 1, i + 2)];
      for (let s = 0; s < SUB; s++) {
        const u = s / SUB;
        S.push([i + u, cmr(a[0], b[0], c[0], d[0], u), cmr(a[1], b[1], c[1], d[1], u)]);
      }
    }
    S.push([n - 1, K[n - 1][0], K[n - 1][1]]);
    const arc = [0], wa = [0];
    for (let i = 1; i < S.length; i++) {
      const L = Math.hypot(S[i][1] - S[i - 1][1], (S[i][2] - S[i - 1][2]) * 34);
      const k = S[i][0];
      const w = k < TSU_CREST_K - 2 ? 0.55 : (k > TSU_TOE_K + 0.5 ? 1.5 : 1.6);
      arc.push(arc[i - 1] + L); wa.push(wa[i - 1] + L * w);
    }
    const out = [], tot = wa[wa.length - 1];
    let j = 1;
    for (let r = 0; r < rows; r++) {
      const target = tot * r / (rows - 1);
      while (j < wa.length - 1 && wa[j] < target) j++;
      const f = Math.max(0, Math.min(1, (target - wa[j - 1]) / Math.max(1e-6, wa[j] - wa[j - 1])));
      const L = (A, B) => A + (B - A) * f;
      out.push({ k: L(S[j - 1][0], S[j][0]), z: L(S[j - 1][1], S[j][1]), yf: L(S[j - 1][2], S[j][2]), arc: L(arc[j - 1], arc[j]) });
    }
    return out;
  }
  const smooth01 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  /* ---- shared GLSL: hashes, value fbm, a boiling cellular field ---------- */
  const TSU_GLSL_NOISE = [
    "float h21( vec2 p ) {",
    "  vec3 q = fract( vec3( p.xyx ) * 0.1031 );",
    "  q += dot( q, q.yzx + 33.33 );",
    "  return fract( ( q.x + q.y ) * q.z );",
    "}",
    "vec2 h22( vec2 p ) {",
    "  vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );",
    "  q += dot( q, q.yzx + 33.33 );",
    "  return fract( ( q.xx + q.yz ) * q.zy );",
    "}",
    "vec4 h42( vec2 p ) {",
    "  vec4 q = fract( vec4( p.xyxy ) * vec4( 0.1031, 0.1030, 0.0973, 0.1099 ) );",
    "  q += dot( q, q.wzxy + 33.33 );",
    "  return fract( ( q.xxyz + q.yzzw ) * q.zywx );",
    "}",
    "float vn( vec2 p ) {",
    "  vec2 i = floor( p ), f = fract( p );",
    "  f = f * f * ( 3.0 - 2.0 * f );",
    "  return mix( mix( h21( i ), h21( i + vec2( 1.0, 0.0 ) ), f.x ),",
    "              mix( h21( i + vec2( 0.0, 1.0 ) ), h21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );",
    "}",
    /* THE BOIL. Worley with every feature point orbiting on its own clock,
       SMOOTH-MINNED (log-sum-exp over the 3x3 cells) so the caps are
       rounded billows with soft creases between them. Plain F1 shades as
       flat Voronoi plates: styrofoam, not whitewater. .x = billow height
       0..1, .yz = the height's slope direction (weighted offset to the
       nearby centres), so the fragment gets its bump normal for free. */
    "vec3 cellB( vec2 q, float T ) {",
    "  vec2 i = floor( q ), f = fract( q );",
    "  float S = 0.0; vec2 G = vec2( 0.0 );",
    "  for ( int yy = -1; yy <= 1; yy++ ) {",
    "    for ( int xx = -1; xx <= 1; xx++ ) {",
    "      vec2 g = vec2( float( xx ), float( yy ) );",
    "      vec2 o = h22( i + g );",
    "      o = 0.5 + 0.38 * sin( T * ( 0.7 + o.yx * 1.1 ) + o * 6.2831 );",
    "      vec2 r = g + o - f;",
    "      float w = exp( -7.0 * dot( r, r ) );",
    "      S += w; G += w * r;",
    "    }",
    "  }",
    "  float d = -log( max( S, 1e-6 ) ) / 7.0;",
    "  return vec3( clamp( 1.0 - d * 1.9, 0.0, 1.0 ), G / max( S, 1e-6 ) );",
    "}",
  ].join("\n");

  function tsuLightUniforms() {
    return {
      uSunDir: { value: new THREE.Vector3(0.42, 0.79, -0.09) },
      uSunCol: { value: new THREE.Color(1.0, 0.96, 0.88) },
      uSkyCol: { value: new THREE.Color(0.62, 0.72, 0.86) },
      uGndCol: { value: new THREE.Color(0.22, 0.24, 0.18) },
    };
  }

  /* ============================================================
     THE WALL MATERIAL.
     Vertex: the rest pose (baked per vertex at build) is scaled to the live
     height, swayed, thrown forward by `curl`, lobed along the crest, seated
     on the sea at the skirt, and then BOILED: the cellular field, scrolling
     over the crest and down the front at the roll speed, pushes the surface
     out along its normal wherever the whitewater is. Normal = cross of two
     finite-difference neighbours run through the same function.
     Fragment: where the whitewater is (the torn lip, the foot, the skirt,
     the far white line) and the boil relief, then the sea's own
     cbzWaterShade on that normal and foam cover.
     ============================================================ */
  function tsuWallMaterial(light) {
    const uni = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    Object.assign(uni, {
      uTime: { value: 0 }, uTurbid: { value: 0 }, uCurl: { value: 0.5 }, uCurlN: { value: 0.4 },
      uH: { value: 34 }, uHs: { value: 1 }, uFoam: { value: 0.7 },
      uSkirt: { value: 1 }, uSeaLocal: { value: 0.5 },
      uLumpS: { value: 4 }, uLumpA: { value: 1.5 }, uRollV: { value: 3 },
      uLobe: { value: new THREE.Vector4() }, uLobeFrom: { value: 0.79 },
      uLP: { value: new THREE.Vector3() }, uHalfW: { value: 160 },
      uFade: { value: 1 },
    });
    // the light uniforms are SHARED objects across the face's materials
    uni.uSunDir = light.uSunDir; uni.uSunCol = light.uSunCol;
    uni.uSkyCol = light.uSkyCol; uni.uGndCol = light.uGndCol;
    // the water's one light and its shading library (cbzWaterShade)
    Object.assign(uni, CBZ.waterLightUniforms());

    const VERT = [
      "attribute vec4 aFace;",   // x (m), arc (m at build H), height fraction, side 0 back..1 front
      "attribute vec4 aFaceD;",  // d(yf)/d(arc), d(side)/d(arc), skirt 0..1, skirt distance 0..1
      "attribute vec3 aTx;",     // rest tangent per metre along the front
      "attribute vec3 aTs;",     // rest tangent per metre of arc
      "uniform float uTime, uTurbid, uCurl, uH, uHs, uSkirt, uSeaLocal, uLumpS, uLumpA, uRollV, uLobeFrom, uHalfW;",
      "uniform vec4 uLobe;",
      "uniform vec3 uLP;",
      "varying vec4 vFace;",
      "varying vec4 vAux;",      // skirt, skirt distance, roll mask, boil height
      "varying vec3 vWPos;",
      "varying vec3 vNrm;",
      "#include <fog_pars_vertex>",
      TSU_GLSL_NOISE,
      // where the whitewater is: broken avalanche boils on the plunging lip,
      // ragged cascading tongues down the upper wall, and the violent toe/skirt
      "float rollMask( float u, float side, float sk, float sdn ) {",
      "  float lo = mix( 0.82, 0.72, uTurbid );",
      "  float r = smoothstep( lo, lo + 0.22, u ) * mix( 0.25, 1.0, side ) * ( 1.0 - sk );",
      "  r = max( r, side * ( 1.0 - sk ) * ( 1.0 - smoothstep( 0.10, 0.28, u ) ) * 0.72 );",
      "  r = max( r, sk * ( 1.0 - smoothstep( 0.0, 0.85, sdn ) ) * ( 0.60 + 0.40 * uTurbid ) );",
      "  return r;",
      "}",
      "vec3 shape( vec3 p, float x, float arcL, float u, float side, float sk, float sdn ) {",
      "  float T = uTime;",
      "  float ch = 1.0 + uTurbid * 1.25;",
      "  float A0 = T * 1.55 + x * 0.048 + arcL * 0.045;",
      "  float A1 = -T * 2.15 + x * 0.089 - arcL * 0.03;",
      "  p.x += sin( A1 ) * 0.36 * u * ch;",
      "  p.y += ( sin( A0 ) * ( 0.18 + 0.78 * u ) + sin( A1 ) * 0.24 * u ) * ch;",
      "  p.z += sin( A0 * 0.77 ) * ( 0.10 + 0.82 * u ) * ch;",
      // organic wave-front curvature matching cbzFrontDrop (never a straight ruler)
      "  float frontCurve = -( sin( x * 0.017 ) * 3.8 + sin( x * 0.043 + 1.7 ) * 1.8 );",
      "  p.z += frontCurve * ( 0.35 + 0.65 * max( u, side ) );",
      // TRUE PLUNGING OCEAN BARREL: mid-face sucks concave inward while the
      // upper lip pitches boldly forward and hooks down into a curling overhang!
      "  float hollow = sin( clamp( ( u - 0.18 ) / 0.62, 0.0, 1.0 ) * 3.14159265 ) * side * ( 1.0 - sk );",
      "  p.z -= uCurl * 3.4 * uHs * hollow * ( 1.0 - 0.45 * uTurbid );",
      "  float cw = pow( clamp( u, 0.0, 1.0 ), 2.3 ) * mix( 0.35, 1.0, side ) * ( 1.0 - sk );",
      "  float lipCurve = 0.78 + 0.22 * sin( x * 0.055 + T * 0.9 + uLP.x ) + 0.14 * sin( x * 0.14 - T * 1.5 + uLP.y );",
      "  p.z += uCurl * 10.6 * uHs * cw * lipCurve;",
      "  float hook = smoothstep( 0.74, 0.98, u ) * smoothstep( 0.52, 0.92, side ) * ( 1.0 - sk );",
      "  p.y -= uCurl * 2.2 * uHs * hook * ( 1.0 - 0.35 * uTurbid ) * lipCurve;",
      // irregular plunging crest lobes & spilling foam teeth
      "  float lr = max( 0.0, ( u - uLobeFrom ) / ( 1.0 - uLobeFrom ) );",
      "  float lw = lr * lr * ( 1.0 - sk );",
      "  float lobe = sin( x * 0.036 + T * 0.85 + uLP.x ) * 0.60 + sin( x * 0.098 - T * 1.37 + uLP.y ) * 0.32",
      "             + sin( x * 0.243 + T * 2.31 + uLP.z ) * 0.20 + sin( x * 0.61 - T * 3.4 + uLP.x * 2.1 ) * 0.12;",
      "  float s1 = max( 0.0, sin( x * 0.31 + T * 2.9 + uLP.y * 1.7 ) );",
      "  float s2 = max( 0.0, sin( x * 0.145 - T * 1.9 + uLP.z * 2.3 ) );",
      "  float fg = s1 * s1 * s1 * 0.78 + s2 * s2 * 0.55;",
      "  p.y += lw * ( lobe * uLobe.x * 1.35 + fg * uLobe.z * 1.25 );",
      "  p.z += lw * ( lobe * uLobe.y * 1.25 + fg * uLobe.w * 1.25 );",
      // the skirt is SEATED ON THE SEA, a broad churning mound running out ahead
      "  float mound = uSeaLocal + 0.24 + ( 0.055 + 0.075 * uTurbid ) * uH * pow( 1.0 - sdn, 1.5 );",
      "  p.y = mix( p.y, mound, sk );",
      "  p.z += sk * sdn * ( uSkirt - 1.0 ) * 11.5 * ( uH / 34.0 );",
      "  return p;",
      "}",
      "float boil( float x, float arcL, float roll ) {",
      "  if ( roll < 0.01 ) return 0.0;",
      // A LITTLE LONGER DOWN THE FALL LINE, NOT COMBED (2026-10-20): at 2.4:1
      // the billows were ridges, and edge-on from the beach a field of
      // ridges is a field of lines. 1.25:1 keeps them pouring, and round.
      "  vec2 q = vec2( x / uLumpS, ( arcL - uTime * uRollV ) / ( uLumpS * 1.25 ) );",
      "  float a = cellB( q, uTime ).x;",
      "  float b = cellB( q * 2.13 + vec2( 5.2 + uTime * 0.25, 1.7 ), uTime * 1.3 ).x;",
      "  return a * 0.68 + b * 0.32;",
      "}",
      "void main() {",
      "  vec3 sc = vec3( 1.0, uHs, uHs );",
      "  float x = aFace.x, u = aFace.z, side = aFace.w, sk = aFaceD.z, sdn = aFaceD.w;",
      "  float arcL = aFace.y * uHs;",
      "  const float EX = 0.7, ES = 0.6;",
      "  vec3 p0 = shape( position * sc, x, arcL, u, side, sk, sdn );",
      "  vec3 px = shape( ( position + aTx * EX ) * sc, x + EX, arcL, u, side, sk, sdn );",
      "  float u2 = u + aFaceD.x * ES, sd2 = clamp( side + aFaceD.y * ES, 0.0, 1.0 );",
      "  vec3 ps = shape( ( position + aTs * ES ) * sc, x, arcL + ES * uHs, u2, sd2, sk, sdn );",
      "  vec3 n0 = normalize( cross( ps - p0, px - p0 ) );",   // outward
      "  float roll = rollMask( clamp( u, 0.0, 1.0 ), side, sk, sdn );",
      "  float amp = uLumpA * roll;",
      "  float b0 = boil( x, arcL, roll );",
      "  float bx = boil( x + EX, arcL, roll );",
      "  float bs = boil( x, arcL + ES * uHs, rollMask( clamp( u2, 0.0, 1.0 ), sd2, sk, sdn ) );",
      "  vec3 q0 = p0 + n0 * b0 * amp;",
      "  vec3 qx = px + n0 * bx * amp;",
      "  vec3 qs = ps + n0 * bs * amp;",
      "  vec3 nL = normalize( cross( qs - q0, qx - q0 ) );",
      "  vFace = vec4( x, arcL, u, side );",
      "  vAux = vec4( sk, sdn, roll, b0 );",
      "  vec4 wp = modelMatrix * vec4( q0, 1.0 );",
      "  vWPos = wp.xyz;",
      "  vNrm = normalize( mat3( modelMatrix ) * nL );",
      "  vec4 mvPosition = viewMatrix * wp;",
      "  gl_Position = projectionMatrix * mvPosition;",
      "  #include <fog_vertex>",
      "}",
    ].join("\n");

    const FRAG = [
      "uniform float uTime, uTurbid, uCurlN, uH, uHs, uFoam, uLumpS, uRollV, uHalfW, uFade;",
      "uniform vec3 uSunDir, uSunCol, uSkyCol, uGndCol;",
      SHADE_GLSL,
      "varying vec4 vFace;",
      "varying vec4 vAux;",
      "varying vec3 vWPos;",
      "varying vec3 vNrm;",
      "#include <fog_pars_fragment>",
      TSU_GLSL_NOISE,
      // the top octaves fade with distance: a metre octave on a nine-pixel wave crawls
      "float fbm( vec2 p, float fine ) {",
      "  float s = 0.0, w = 0.0, a = 0.5;",
      "  s += a * vn( p ); w += a; a *= 0.52; p *= 2.03;",
      "  s += a * vn( p ); w += a; a *= 0.52; p *= 2.07;",
      "  s += a * fine * vn( p ); w += a * fine;",
      "  return s / max( w, 0.0001 );",
      "}",
      "void main() {",
      "  vec3 toCam = cameraPosition - vWPos;",
      "  float dist = length( toCam );",
      "  vec3 V = toCam / max( dist, 0.001 );",
      "  float fine = 1.0 - smoothstep( 140.0, 560.0, dist );",
      /* THE FOOTPRINT, in the face's own metres (x along the front, arc up
         the profile): every octave smaller than ~2 pixels eases to its mean.
         Seen edge-on (the beach looking along a 300 m front) one pixel spans
         tens of metres of x, and metre cells resolved there as hairlines. */
      "  float fpw = max( length( vec2( dFdx( vFace.x ), dFdx( vFace.y ) ) ), length( vec2( dFdy( vFace.x ), dFdy( vFace.y ) ) ) );",
      "  fine = min( fine, 1.0 - smoothstep( 0.35, 1.1, fpw ) );",
      "  float x = vFace.x, arc = vFace.y, up = clamp( vFace.z, 0.0, 1.0 ), side = vFace.w;",
      "  float sk = vAux.x, sdn = vAux.y, roll = vAux.z, boilV = vAux.w;",
      "  float T = uTime, tb = uTurbid;",
      "  float fall = arc - T * uRollV;",
      "  float nA = fbm( vec2( x * 0.045, fall * 0.06 ), fine );",
      "  float nB = fbm( vec2( x * 0.30, fall * 0.34 ), fine );",
      // churn cells, round (a touch long down the fall line), filtered by footprint
      "  float kA = 1.0 - smoothstep( 0.22, 0.55, fpw / ( uLumpS * 0.55 ) );",
      "  float kB = 1.0 - smoothstep( 0.22, 0.55, fpw / ( uLumpS * 0.22 ) );",
      "  vec3 cA = kA > 0.01 ? cellB( vec2( x, fall * 0.8 ) / ( uLumpS * 0.55 ), T * 1.2 ) : vec3( 0.6, 0.0, 0.0 );",
      "  cA = mix( vec3( 0.6, 0.0, 0.0 ), cA, kA );",
      "  vec3 cB = ( fine > 0.03 && kB > 0.01 ) ? cellB( vec2( x, fall * 0.8 ) / ( uLumpS * 0.22 ) + 7.7, T * 1.7 ) : vec3( 0.6, 0.0, 0.0 );",
      "  cB = mix( vec3( 0.6, 0.0, 0.0 ), cB, kB * fine );",
      /* TORN CHURN (2026-10-20). This was FLOW STREAKS: noise at 15:1 and
         16:1 (x * 0.85 against fall * 0.055), "fine lines running with the
         water" by design, and the owner's "fake streaks / brush scratches"
         on every shot of the face. Whitewater pouring down a wall is torn
         into clots and holes, not ribbons: the same two scales now, round,
         domain-warped by the big churn, and filtered by footprint. */
      "  float stk = fbm( vec2( x, fall ) * 0.32 + vec2( nA, nB ) * 1.6, fine );",
      "  float stk2 = mix( 0.5, vn( vec2( x, fall ) * 0.95 - nB * 2.0 + 3.1 ), fine );",
      "  float streak = smoothstep( 0.30, 0.72, stk * 0.65 + stk2 * 0.35 );",
      // ---- foam coverage: ragged multi-lobed breaking avalanche, lacy face webs,
      // violent boiling toe — NEVER a smooth white frosting tube!
      "  float jag = fbm( vec2( x * 0.042 - T * 0.04, 3.7 ), 0.5 );",
      "  float jag2 = fbm( vec2( x * 0.17 + T * 0.08, 8.1 ), fine );",
      // uneven cascading foam tongues plunging down the upper concave wall
      "  float spillLobe = smoothstep( 0.42, 0.84, fbm( vec2( x * 0.052 + jag * 1.3, fall * 0.025 + 1.4 ), 0.5 ) );",
      "  float edge = mix( 0.92, 0.80, tb ) - ( jag - 0.5 ) * 0.16 - ( jag2 - 0.5 ) * 0.10 - 0.15 * spillLobe * ( 0.45 + 0.55 * uCurlN );",
      "  float rollF = smoothstep( edge - 0.025, edge + 0.075, up ) * smoothstep( 0.18, 0.68, side ) * ( 1.0 - sk );",
      // tear dramatic gaps and frothy fingers into the upper lip so it never reads as a solid white tube
      "  float lipBreak = smoothstep( 0.32, 0.76, nB * 0.55 + cA.x * 0.45 + 0.10 * spillLobe );",
      "  rollF *= mix( 0.34, 1.0, lipBreak );",
      // torn lacy foam tendrils sucked partway up the steep concave face (real breaking ocean waves)
      "  float webN = fbm( vec2( x * 0.20 + nA * 1.8, ( arc + T * uRollV * 0.55 ) * 0.16 ), fine );",
      "  float webN2 = mix( 0.5, vn( vec2( x * 0.62 - nB * 1.4, ( arc + T * uRollV * 0.9 ) * 0.48 ) ), fine );",
      "  float faceLace = side * ( 1.0 - sk ) * smoothstep( 0.16, 0.82, up ) * smoothstep( 0.60, 0.86, webN * 0.62 + webN2 * 0.38 ) * ( 0.45 + 0.45 * tb );",
      "  float backF = ( 1.0 - side ) * smoothstep( 0.84, 0.98, up + ( nB - 0.5 ) * 0.24 - spillLobe * 0.06 );",
      // the foot: turbulent whitewater boiling up the lower wall & spreading over the skirt
      "  float footTop = 0.12 + 0.15 * tb + ( jag2 - 0.5 ) * 0.12 + ( jag - 0.5 ) * 0.10;",
      "  float footF = side * ( 1.0 - sk ) * ( 1.0 - smoothstep( footTop - 0.04, footTop + 0.06, up ) );",
      "  float skirtF = sk * smoothstep( 0.24 - 0.14 * tb, 0.56, nB * 0.55 + cA.x * 0.45 ) * ( 1.0 - smoothstep( 0.30, 1.0, sdn ) );",
      "  float foam = max( max( rollF, max( backF, faceLace * 0.68 ) ), max( footF, skirtF ) );",
      // HOLES & TEARS: churn is ragged and aerated, letting dark translucent water gleam through
      "  float hole = 1.0 - smoothstep( 0.18 + 0.07 * tb, 0.44 + 0.08 * tb, cA.x * 0.55 + nB * 0.45 );",
      "  foam *= 1.0 - hole * mix( 0.82, 0.38, rollF );",
      "  float core = smoothstep( edge + 0.03, edge + 0.12, up ) * ( 1.0 - sk );",
      // FAR HORIZON WAVE (drawdown / shoreline / seaturns): keep the MASSIVE DARK OCEAN
      // BODY clearly readable under an uneven, sparkling, broken whitewater crest line —
      // NEVER turn the whole wave into a solid white plastic tube!
      "  float far = max( smoothstep( 260.0, 880.0, dist ), 1.0 - smoothstep( 4.0, 9.5, uH ) );",
      "  foam *= mix( mix( 0.26 + 0.74 * streak, 1.0, core * 0.60 ), 1.0, far * 0.65 );",
      "  foam = clamp( foam * ( 0.88 + 0.28 * uFoam ), 0.0, 1.0 );",
      "  float farCrest = smoothstep( 0.76 - jag * 0.12, 0.94, up + 0.12 * side ) * ( 1.0 - sk ) * ( 0.62 + 0.38 * jag2 );",
      "  float farToe = sk * ( 1.0 - smoothstep( 0.0, 0.55, sdn ) ) * ( 0.35 + 0.45 * jag );",
      "  foam = mix( foam, max( foam * 0.75, max( farCrest, farToe * 0.55 ) ), far );",
      // ---- normal
      "  vec3 nrm = normalize( vNrm );",
      "  if ( dot( nrm, V ) < 0.0 ) nrm = -nrm;",
      "  vec3 Tt = cross( vec3( 0.0, 1.0, 0.0 ), nrm );",
      "  float tl = length( Tt );",
      "  Tt = tl > 0.08 ? Tt / tl : vec3( 1.0, 0.0, 0.0 );",
      "  vec3 Bt = cross( nrm, Tt );",
      // glossy curved ribs being sucked UP the concave wave face
      "  vec2 rq = vec2( x * 0.22 + arc * 0.03, arc * 0.34 + T * uRollV * 0.42 );",
      "  float r0 = fbm( rq, fine ), rx = fbm( rq + vec2( 0.35, 0.0 ), fine ), ry = fbm( rq + vec2( 0.0, 0.35 ), fine );",
      "  vec2 rq2 = vec2( x * 0.75 - arc * 0.06, arc * 1.05 + T * uRollV * 1.1 ) + 17.0;",
      "  float s0 = vn( rq2 ), sx = vn( rq2 + vec2( 0.3, 0.0 ) ), sy = vn( rq2 + vec2( 0.0, 0.3 ) );",
      "  vec2 gW = ( vec2( rx - r0, ry - r0 ) * 3.8 + vec2( sx - s0, sy - s0 ) * 1.9 * fine ) * mix( 1.0, 0.42, smoothstep( 0.4, 0.9, 1.0 - dot( nrm, V ) ) );",
      "  vec2 gA = cA.yz * 3.2, gB = cB.yz * 3.2;",
      "  vec2 g = ( gA * 0.55 + gB * 0.35 * fine ) * foam + gW * ( 1.0 - foam );",
      "  vec3 N = normalize( nrm - ( Tt * g.x + Bt * g.y ) * 0.48 * ( 1.0 - far * 0.65 ) );",
      "  float ndl = max( dot( N, uSunDir ), 0.0 );",
      /* ONE WATER + LUMINOUS OCEAN BARREL SUBSURFACE SCATTERING:
         A towering ocean wall is NOT black cardboard. Light passing through the
         thin upper half and hollow curling barrel illuminates the water with rich
         deep sapphire-emerald-turquoise glow (shifting to murky dark jade/ochre as
         shelf sediment builds), while the deep concave undercut under the lip sits
         in dramatic barrel shadow so the sunlit overhanging crest POPS in 3D! */
      "  float band = side * ( 1.0 - sk ) * smoothstep( 0.44, 0.88, up ) * ( 1.0 - smoothstep( 0.92, 1.0, up ) );",
      "  float underC = side * ( 1.0 - sk ) * smoothstep( 0.50, 0.88, up ) * ( 1.0 - smoothstep( -0.65, 0.25, N.y ) );",
      "  float thinL = max( underC * 1.25, band * 0.85 ) * ( 0.78 + 0.44 * r0 );",
      "  float mssF = 0.004 + 0.024 * roll * ( 1.0 - foam ) + 0.015 * far;",
      "  vec4 shF = cbzWaterShade( vWPos, vec2( x, fall ) * 0.55, N, V, mssF, 30.0, tb, foam, thinL * 3.4, 0.0, fpw, T );",
      "  vec3 col = shF.rgb;",
      // Deep emerald-aquamarine SSS glow through the thin curling wall (visible from ALL angles,
      // brightest when clean in open sea, darkening to murky olive-jade as turbidity climbs)
      "  float sssMask = ( 1.0 - foam * 0.82 ) * ( 1.0 - sk ) * ( 1.0 - far * 0.55 );",
      "  float sssUp = smoothstep( 0.26, 0.86, up ) * mix( 0.45, 1.0, side );",
      "  float sunThru = 0.42 + 0.58 * clamp( dot( -V, normalize( uSunDir + vec3( 0.0, 0.35, 0.0 ) ) ) * 0.5 + 0.5, 0.0, 1.0 );",
      "  vec3 sssOcean = mix( vec3( 0.015, 0.14, 0.18 ), vec3( 0.04, 0.34, 0.32 ), smoothstep( 0.45, 0.88, up ) );",
      "  vec3 sssTurb  = vec3( 0.055, 0.068, 0.048 );",
      "  vec3 sssCol = mix( sssOcean, sssTurb, smoothstep( 0.12, 0.82, tb ) );",
      "  vec3 sssLit = uSkyAmb * 0.85 + uKeyRad * ( 0.65 * sunThru );",
      "  col += sssCol * sssLit * sssUp * sssMask * ( 0.65 + 0.65 * thinL ) * ( 0.55 + 0.65 * uCurlN );",
      // Dramatic barrel-cavity self-shadow tucked right beneath the overhanging plunging lip
      "  float cavity = side * ( 1.0 - sk ) * smoothstep( 0.25, 0.65, up ) * ( 1.0 - smoothstep( 0.72, 0.90, up ) ) * uCurlN * ( 1.0 - far );",
      "  col *= mix( 1.0, 0.64, cavity * ( 1.0 - foam * 0.5 ) );",
      // Brighten aerated lip crest slightly where sunlit foam catches grazing light
      "  col += vec3( 0.06, 0.07, 0.075 ) * rollF * foam * ( 0.4 + 0.6 * ndl ) * ( 1.0 - 0.5 * tb );",
      // ---- alpha: the back tail melts smoothly into the sea, the skirt is organic froth, the ends dissolve
      "  float a = mix( smoothstep( 0.0, 0.18, up ), 1.0, side );",
      "  a *= mix( 1.0, clamp( skirtF * 1.35 + 0.22 * ( 1.0 - smoothstep( 0.0, 0.92, sdn ) ), 0.0, 1.0 ), sk );",
      "  a *= 1.0 - smoothstep( 0.82, 1.0, abs( x ) / uHalfW );",
      // the crash hand-off: the wave comes down and the bore takes over
      "  a *= uFade;",
      "  if ( a < 0.02 ) discard;",
      "  gl_FragColor = vec4( col, a );",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "  #include <fog_fragment>",
      "}",
    ].join("\n");

    const mat = new THREE.ShaderMaterial({
      name: "CBZ Bore Face",
      uniforms: uni, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: true, side: THREE.DoubleSide, fog: true,
      extensions: { derivatives: true },
    });
    mat.userData.uni = uni;
    return mat;
  }

  /* ============================================================
     THE CREST SPRAY: one Points draw, fully GPU-animated.
     Three populations in one buffer:
       DROPLETS (kind 0): small, dense, launched up off the lip and dragged
         back and down by the wind.
       MIST (kind 1): soft puffs that rise and stream far back behind the
         crest; the plume you see torn off every big breaker.
       VEIL (kind 2): huge, faint, slow puffs hugging the crest and the top
         of the front. They are what dissolves the lip's silhouette into the
         sky: without them the crest is a hard cut-out edge, which is the
         single strongest "this is a mesh" tell.
     The wind blows toward local -z (against the travel), which is what
     tears plumes back off a real bore. Every sprite is a round, lumpy,
     alpha-falloff puff computed in the fragment shader: never a card, never
     a triangle, and it fades out before it reaches the lens.
     ============================================================ */
  function tsuSprayBuild(W, H, hJitAt, zJitAt, rnd0, light) {
    /* ONE draw off the caller's stream, then a private one: the sprite count
       is a look knob, and tuning it must never reroll the caller's seeded
       gameplay stream (the survival director's bearing, timing, crowd). */
    let st = (Math.floor(rnd0() * 4294967296) >>> 0) || 1;
    const rnd = function () {
      st = (st + 0x6D2B79F5) >>> 0;
      let t = st;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const N = Math.max(600, Math.min(1800, Math.round(W * 3.0)));
    const zs = H / 34;
    const pos = new Float32Array(N * 3), seed = new Float32Array(N * 4), kind = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = ((i + rnd()) / N - 0.5) * W * 0.96;
      pos[i * 3] = x;
      pos[i * 3 + 1] = hJitAt(x) * H;
      pos[i * 3 + 2] = 2.6 * zs + zJitAt(x);
      seed[i * 4] = rnd(); seed[i * 4 + 1] = rnd(); seed[i * 4 + 2] = rnd(); seed[i * 4 + 3] = rnd();
      const k = rnd();
      kind[i] = k < 0.26 ? 0 : (k < 0.50 ? 1 : (k < 0.62 ? 2 : 3));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    geo.setAttribute("aKind", new THREE.BufferAttribute(kind, 1));
    const uni = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    Object.assign(uni, {
      uTime: { value: 0 }, uHs: { value: 1 }, uH: { value: H }, uCurl: { value: 0.5 },
      uTurbid: { value: 0 }, uSpray: { value: 1 }, uWind: { value: 6 }, uScale: { value: 450 },
      uSeaLocal: { value: 0.5 }, uHalfW: { value: W * 0.5 }, uFade: { value: 1 },
      uClean: { value: new THREE.Color(0.86, 0.88, 0.88) },
      uMud: { value: new THREE.Color(0.42, 0.385, 0.32) },
    });
    uni.uSunCol = light.uSunCol; uni.uSkyCol = light.uSkyCol;
    const VERT = [
      "attribute vec4 aSeed;",
      "attribute float aKind;",
      "uniform float uTime, uHs, uH, uCurl, uTurbid, uSpray, uWind, uScale, uSeaLocal, uHalfW, uFade;",
      "uniform vec3 uClean, uMud, uSunCol, uSkyCol;",
      "varying vec4 vCol;",
      "varying vec3 vPuff;",   // seed, lumpiness, kind
      "#include <fog_pars_vertex>",
      "void main() {",
      "  vec4 s = aSeed;",
      "  float kd = aKind;",
      "  float L = kd > 2.5 ? 2.2 + 1.8 * s.y : ( kd > 1.5 ? 5.0 + 4.0 * s.y : ( kd > 0.5 ? 3.4 + 2.6 * s.y : 1.3 + 1.2 * s.y ) );",
      "  float cyc = uTime / L + s.x;",
      "  float life = fract( cyc );",
      "  float gen = floor( cyc );",
      "  float tt = life * L;",
      "  float sh = sqrt( max( 0.15, uHs ) );",
      "  vec3 p = position * vec3( 1.0, uHs, uHs );",
      "  p.x += ( fract( sin( gen * 12.9898 + s.z * 78.233 ) * 43758.5453 ) - 0.5 ) * 4.5;",
      // match the wave's organic lateral front curve + barrel overhang throw
      "  p.z -= sin( p.x * 0.017 ) * 3.8 + sin( p.x * 0.043 + 1.7 ) * 1.8;",
      "  p.z += uCurl * 9.8 * uHs * 0.86;",
      "  float size, a;",
      "  float ground = 1.0;",
      "  if ( kd > 2.5 ) {",
      /* THE FOOT BURST: ragged vertical erupting whitewater fans at the toe,
         blending naturally into the boiling skirt — never smooth white puffs. */
      "    float hmax = uH * ( 0.14 + 0.38 * s.w * s.w );",
      "    float g = 8.4;",
      "    float vy = sqrt( 2.0 * g * hmax );",
      "    p.y = uSeaLocal + 0.25 + max( 0.0, vy * tt - 0.5 * g * tt * tt );",
      "    p.z = position.z * uHs - ( sin( p.x * 0.017 ) * 3.8 + sin( p.x * 0.043 + 1.7 ) * 1.8 ) + ( 3.4 + 2.4 * s.z ) * uH / 34.0 + ( 2.2 + 4.4 * s.z ) * tt;",
      "    p.x += ( s.y - 0.5 ) * 3.2 * tt;",
      "    size = ( 1.8 + 3.0 * s.z ) * ( 0.4 + 0.6 * uHs ) * ( 0.55 + 1.0 * life );",
      "    a = 0.34 * smoothstep( 0.24, 0.70, uTurbid ) * smoothstep( 0.0, 0.12, life ) * pow( 1.0 - life, 1.4 );",
      "    ground = 0.0;",
      "  } else if ( kd > 1.5 ) {",
      /* LIP SHREDDERS: wispy spray & foam wisps torn directly off the crest */
      "    float dn = s.w;",
      "    p.y += -uH * 0.08 * dn + ( 0.35 + 1.1 * ( 1.0 - dn ) ) * sh * tt - dn * 1.7 * sh * tt - 1.6 * tt * tt;",
      "    p.z += ( 0.8 + 1.6 * dn + 1.3 * s.z ) * uH / 34.0 - uWind * 0.65 * ( 1.0 - dn ) * tt;",
      "    p.x += ( s.y - 0.5 ) * 1.4 * tt;",
      "    size = ( 2.8 + 4.6 * s.z ) * ( 0.35 + 0.65 * uHs ) * ( 0.7 + 0.7 * life );",
      "    a = 0.17 * ( 1.0 - 0.45 * dn ) * sin( 3.14159 * life );",
      "  } else if ( kd > 0.5 ) {",
      /* SPINDRIFT PLUMES: tight wind-sheared mist streaming right off the lip (no high floating polka dots) */
      "    p.y += uH * 0.01 + ( 0.6 + 1.7 * s.w ) * sh * tt - 2.6 * tt * tt;",
      "    p.z -= uWind * ( 1.35 * tt + 0.14 * tt * tt );",
      "    p.x += ( s.z - 0.5 ) * 1.8 * tt;",
      "    size = ( 3.4 + 5.2 * s.z ) * ( 0.4 + 0.6 * uHs ) * ( 0.8 + 1.2 * life );",
      "    a = 0.18 * sin( 3.14159 * life );",
      "  } else {",
      /* CRISP SPRAY DROPLETS & JETS whipped off the breaking lip */
      "    float vy = ( 2.4 + 6.4 * s.w ) * sh;",
      "    p.y += vy * tt - 4.8 * tt * tt;",
      "    p.z += ( 1.0 + 2.6 * s.z ) * tt - uWind * 0.85 * tt * tt;",
      "    p.x += ( s.z - 0.5 ) * 2.2 * tt;",
      "    size = ( 0.55 + 1.35 * s.y ) * ( 0.55 + 0.45 * uHs ) * ( 0.85 + 1.2 * life );",
      "    a = 0.56 * smoothstep( 0.0, 0.06, life ) * pow( 1.0 - life, 1.4 );",
      "  }",
      // no crest to tear where the wave has tapered into the sea
      "  a *= uSpray * mix( 1.0, smoothstep( 0.25, 0.6, position.y / max( 0.001, uH / uHs ) ), ground );",
      "  vec3 c = mix( uClean, uMud, smoothstep( 0.0, 0.75, uTurbid ) * mix( 0.10, 0.40, step( 2.5, kd ) ) ) * ( 0.92 + 0.08 * s.y );",
      "  vec3 lit = uSkyCol * 0.92 + uSunCol * 0.90;",
      "  vCol = vec4( c * lit, a * uFade );",
      "  vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );",
      "  float dz = -mvPosition.z;",
      "  vCol.a *= smoothstep( 1.5, 9.0, dz );",
      "  vPuff = vec3( s.z * 17.0 + gen * 3.1, s.w, kd );",
      "  gl_Position = projectionMatrix * mvPosition;",
      "  float psz = size * projectionMatrix[1][1] * uScale / max( 0.5, dz );",
      "  vCol.a *= smoothstep( 1.1, 3.2, psz );",
      "  gl_PointSize = vCol.a > 0.003 ? clamp( psz, 1.0, 260.0 ) : 0.0;",
      "  #include <fog_vertex>",
      "}",
    ].join("\n");
    const FRAG = [
      "varying vec4 vCol;",
      "varying vec3 vPuff;",
      "#include <fog_pars_fragment>",
      TSU_GLSL_NOISE,
      "void main() {",
      "  vec2 c = gl_PointCoord * 2.0 - 1.0;",
      "  float d = dot( c, c );",
      "  if ( d > 1.0 ) discard;",
      // SHREDDED SEA SPRAY, NEVER POLKA-DOT DISCS: wind-sheared anisotropic
      // multi-octave noise eats deep ragged holes & spray filaments into every sprite
      "  float ang = vPuff.x * 0.73;",
      "  float ca = cos( ang ), sa = sin( ang );",
      "  vec2 rc = vec2( ca * c.x - sa * c.y, sa * c.x + ca * c.y );",
      // droplets & spindrift shear along a streaked axis; foot bursts boil
      "  vec2 sq = vPuff.z > 2.5 ? rc * 2.4 : ( vPuff.z < 0.5 ? vec2( rc.x * 1.9, rc.y * 3.6 ) : vec2( rc.x * 1.6, rc.y * 2.8 ) );",
      "  vec2 q = sq + vec2( vPuff.x, vPuff.x * 0.67 );",
      "  float n1 = vn( q ), n2 = vn( q * 2.3 + vec2( 4.1, 1.9 ) ), n3 = vn( q * 5.1 - vec2( 2.3, 6.7 ) );",
      "  float n = n1 * 0.50 + n2 * 0.32 + n3 * 0.18;",
      "  float falloff = ( 1.0 - d ) * ( 1.0 - d );",
      "  float shred = vPuff.z < 0.5",
      "    ? smoothstep( 0.24, 0.72, n + 0.32 * ( 1.0 - d ) ) * smoothstep( 0.12, 0.55, n2 * 0.5 + n3 * 0.5 + 0.25 * ( 1.0 - d ) )",
      "    : smoothstep( 0.28, 0.78, n + 0.26 * ( 1.0 - d ) );",
      "  float a = vCol.a * falloff * shred;",
      "  if ( a < 0.005 ) discard;",
      // subtle internal light/shadow relief inside spray clumps (bright top, cooler underside)
      "  float shade = 0.80 + 0.28 * n1 - 0.12 * c.y;",
      "  gl_FragColor = vec4( vCol.rgb * shade, a );",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "  #include <fog_fragment>",
      "}",
    ].join("\n");
    const mat = new THREE.ShaderMaterial({
      name: "CBZ Bore Spray", uniforms: uni, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, fog: true,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    return { points: pts, geo: geo, mat: mat, count: N };
  }

  /* THE WAKE SHREDS ARE GONE (2026-10-20). Sixty flat tapered strips, one
     flat colour each, sliding back over the sea behind the front: from any
     height they read as exactly what they were, white lines painted on the
     water. The churn behind a bore is the sea's own surface (its froth, chop
     and boiling displacement: dwFroth / dwChopGrad / uDwChurn), and the
     breaking white water is volume on the bore's fronts
     (world/tsunami_whitewater.js). */
  CBZ.tsuFaceBuild = function (opts) {
    opts = opts || {};
    const H = Number.isFinite(opts.height) ? +opts.height : 34;
    const W = Number.isFinite(opts.width) ? +opts.width : 320;
    const zs = H / 34;
    const rnd = typeof opts.rnd === "function" ? opts.rnd : Math.random;
    const grp = new THREE.Group();
    const ROWS = TSU_ROWS, COLS = TSU_COLS;
    const geoms = [], mats = [];
    const light = tsuLightUniforms();

    /* The crest is not a ruler: per-column height and forward-lead jitter,
       drawn on ~10 m knots and smoothstepped between (per-column draws at
       this pitch would be corduroy), plus beating sines for runs of taller
       and lower crest, plus an end taper so the wave dies into the sea
       sideways instead of stopping on a vertical edge. */
    const zJit = [], hJit = [];
    const phA = rnd() * 6.283, phB = rnd() * 6.283, phC = rnd() * 6.283, phD = rnd() * 6.283;
    const KSTEP = Math.max(3, Math.round(10 / (W / COLS))), KN = Math.ceil(COLS / KSTEP) + 2;
    const knH = [], knZ = [];
    for (let k = 0; k < KN; k++) { knH.push(0.96 + rnd() * 0.08); knZ.push((rnd() - 0.5) * 2.0); }
    const knot = function (arr, c) {
      const f = c / KSTEP, i = Math.min(KN - 2, Math.floor(f)), a = f - i;
      return arr[i] + (arr[i + 1] - arr[i]) * a * a * (3 - 2 * a);
    };
    for (let c = 0; c <= COLS; c++) {
      const u = c / COLS;
      const edge = Math.min(1, Math.min(u, 1 - u) / 0.14);
      const taper = 0.08 + 0.92 * edge * edge * (3 - 2 * edge);
      const lf = 1 + 0.035 * Math.sin(u * 9.7 + phA) + 0.02 * Math.sin(u * 23 + phB) + 0.01 * Math.sin(u * 57 + phD);
      zJit.push(knot(knZ, c) + Math.sin(u * 6.9 + phC) * 1.8 + Math.sin(u * 31 + phD) * 0.6);
      hJit.push(knot(knH, c) * lf * taper);
    }
    let hMean = 0; for (let c = 0; c <= COLS; c++) hMean += hJit[c];
    hMean /= COLS + 1;
    let hVar = 0; for (let c = 0; c <= COLS; c++) { const d = hJit[c] - hMean; hVar += d * d; }
    const crestVar = Math.sqrt(hVar / (COLS + 1)) / Math.max(0.001, hMean);
    const endTaper = Math.min(hJit[0], hJit[COLS]) / Math.max(0.001, hMean);
    const colAt = (x) => Math.max(0, Math.min(COLS, Math.round((x / W + 0.5) * COLS)));

    // ---- the rest pose, baked once
    const lay = tsuRowsLayout(ROWS);
    let arcToe = 0, arcEnd = lay[ROWS - 1].arc;
    for (let r = 1; r < ROWS; r++) if (lay[r - 1].k <= TSU_TOE_K && lay[r].k >= TSU_TOE_K) {
      const f = (TSU_TOE_K - lay[r - 1].k) / Math.max(1e-6, lay[r].k - lay[r - 1].k);
      arcToe = lay[r - 1].arc + (lay[r].arc - lay[r - 1].arc) * f;
    }
    const rowSide = [], rowSk = [], rowSd = [];
    for (let r = 0; r < ROWS; r++) {
      const k = lay[r].k;
      rowSide.push(smooth01(TSU_CREST_K - 0.8, TSU_CREST_K + 0.8, k));
      rowSk.push(smooth01(TSU_TOE_K - 0.3, TSU_TOE_K + 1.0, k));
      rowSd.push(Math.max(0, Math.min(1, (lay[r].arc - arcToe) / Math.max(1e-6, arcEnd - arcToe))));
    }
    const n = ROWS * (COLS + 1);
    const pos = new Float32Array(n * 3);
    const face = new Float32Array(n * 4), faceD = new Float32Array(n * 4);
    const tx = new Float32Array(n * 3), ts = new Float32Array(n * 3);
    for (let r = 0; r < ROWS; r++) {
      const L = lay[r], yf = L.yf, side = rowSide[r];
      for (let c = 0; c <= COLS; c++) {
        const vi = r * (COLS + 1) + c, x = (c / COLS - 0.5) * W;
        pos[vi * 3] = x;
        pos[vi * 3 + 1] = yf * H * hJit[c];
        pos[vi * 3 + 2] = L.z * zs + zJit[c] * Math.max(Math.max(0, yf), side);
        face[vi * 4] = x; face[vi * 4 + 1] = L.arc * zs; face[vi * 4 + 2] = yf; face[vi * 4 + 3] = side;
      }
    }
    // tangents and d/darc of the row parameters, by central differences
    for (let r = 0; r < ROWS; r++) {
      const r0 = Math.max(0, r - 1), r1 = Math.min(ROWS - 1, r + 1);
      const da = Math.max(1e-4, (lay[r1].arc - lay[r0].arc) * zs);
      const dyf = (lay[r1].yf - lay[r0].yf) / da, dsd = (rowSide[r1] - rowSide[r0]) / da;
      for (let c = 0; c <= COLS; c++) {
        const vi = r * (COLS + 1) + c;
        const a0 = r0 * (COLS + 1) + c, a1 = r1 * (COLS + 1) + c;
        for (let k = 0; k < 3; k++) ts[vi * 3 + k] = (pos[a1 * 3 + k] - pos[a0 * 3 + k]) / da;
        const c0 = Math.max(0, c - 1), c1 = Math.min(COLS, c + 1);
        const b0 = r * (COLS + 1) + c0, b1 = r * (COLS + 1) + c1;
        const dx = Math.max(1e-4, pos[b1 * 3] - pos[b0 * 3]);
        for (let k = 0; k < 3; k++) tx[vi * 3 + k] = (pos[b1 * 3 + k] - pos[b0 * 3 + k]) / dx;
        faceD[vi * 4] = dyf; faceD[vi * 4 + 1] = dsd; faceD[vi * 4 + 2] = rowSk[r]; faceD[vi * 4 + 3] = rowSd[r];
      }
    }
    const idx = [];
    for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS; c++) {
      const a0 = r * (COLS + 1) + c, b0 = a0 + 1, a1 = a0 + COLS + 1, b1 = a1 + 1;
      idx.push(a0, a1, b0, b0, a1, b1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aFace", new THREE.BufferAttribute(face, 4));
    geo.setAttribute("aFaceD", new THREE.BufferAttribute(faceD, 4));
    geo.setAttribute("aTx", new THREE.BufferAttribute(tx, 3));
    geo.setAttribute("aTs", new THREE.BufferAttribute(ts, 3));
    geo.setIndex(idx);
    geoms.push(geo);
    const wallMat = tsuWallMaterial(light);
    const wu = wallMat.uniforms;
    wu.uH.value = H;
    wu.uHalfW.value = W * 0.5;
    wu.uLumpS.value = Math.max(1.6, Math.min(3.2, H * 0.16));
    wu.uLP.value.set(rnd() * 6.283, rnd() * 6.283, rnd() * 6.283);
    mats.push(wallMat);
    const wall = new THREE.Mesh(geo, wallMat);
    wall.renderOrder = 3;
    wall.frustumCulled = false;     // the vertex shader throws it well past its rest bounds
    grp.add(wall);

    const spray = tsuSprayBuild(W, H, (x) => hJit[colAt(x)], (x) => zJit[colAt(x)], rnd, light);
    spray.mat.uniforms.uFade = wu.uFade;         // ONE fade for wall and spray
    geoms.push(spray.geo); mats.push(spray.mat); grp.add(spray.points);

    return {
      group: grp, wall: wall, basePos: new Float32Array(pos),
      cols: COLS, rows: ROWS, baseH: H, width: W,
      // evidence: relative std-dev of crest height along the front (0 = a
      // ruler), and the end columns' height as a fraction of the mean
      crestVar: crestVar, endTaper: endTaper,
      spray: spray, light: light,
      drawCalls: 2, sprayCount: spray.count,
      foams: [spray.points], streaks: [],
      geoms: geoms, mats: mats,
    };
  };

  /* Per-frame: uniform writes only. The wall, the spray and the wake all
     animate on the GPU from the same clock and the same live height, so
     nothing can tear away from the lip it belongs to. */
  CBZ.tsuFaceUpdate = function (h, s) {
    if (!h || !h.wall) return false;
    s = s || {};
    const t = Number.isFinite(s.t) ? +s.t : 0;
    const H = Math.max(0.3, Number.isFinite(s.height) ? +s.height : h.baseH);
    const hs = H / Math.max(0.001, h.baseH);
    const turbid = Math.max(0, Math.min(1, Number.isFinite(s.turbid) ? +s.turbid : 0));
    const curl = Math.max(0, Math.min(1.6, Number.isFinite(s.curl) ? +s.curl : 0.5));
    const foamGain = Number.isFinite(s.foam) ? +s.foam : 0.7;

    if (Number.isFinite(s.x) && Number.isFinite(s.z)) h.group.position.set(s.x, +s.y || 0, s.z);
    if (Number.isFinite(s.dirX) && Number.isFinite(s.dirZ)) h.group.rotation.y = Math.atan2(s.dirX, s.dirZ);
    // where the sea is, in the face's own frame (the skirt and wake sit on it)
    let seaY = Number.isFinite(s.seaY) ? +s.seaY : NaN;
    if (!Number.isFinite(seaY)) {
      const ev = CBZ.waterEventGet ? CBZ.waterEventGet() : null;
      if (ev && Number.isFinite(ev.level)) seaY = ev.level;
    }
    const seaLocal = Number.isFinite(seaY) ? Math.max(-1, Math.min(H * 0.3, seaY - h.group.position.y)) : 0.5;

    const u = h.wall.material.uniforms;
    // s.fade 0..1: the crash hand-off (wall and spray together)
    u.uFade.value = Number.isFinite(s.fade) ? Math.max(0, Math.min(1, +s.fade)) : 1;
    u.uTime.value = t;
    u.uTurbid.value = turbid;
    u.uCurl.value = curl;
    u.uCurlN.value = Math.min(1, curl / 1.2);
    u.uH.value = H;
    u.uHs.value = hs;
    u.uFoam.value = foamGain;
    u.uSeaLocal.value = seaLocal;
    u.uSkirt.value = 0.75 + 0.45 * turbid;
    u.uLumpA.value = Math.max(0.25, Math.min(1.3, H * 0.032)) * (0.75 + 0.45 * turbid);
    u.uRollV.value = (2.4 + 2.6 * turbid + 1.2 * curl) * Math.sqrt(Math.max(0.2, hs));
    /* THE LIP TEARS HARDEST WHEN IT IS BROKEN: curl is smallest exactly then
       (the callers fold the overhang at the crash), so sediment drives the
       crest raggedness too. */
    u.uLobe.value.set(
      H * 0.013 * (0.35 + 0.80 * curl + 0.95 * turbid),
      (2.4 * curl + 3.2 * turbid) * hs,
      H * 0.013 * (0.25 + 1.05 * turbid + 0.35 * curl),
      (0.6 + 1.8 * turbid) * hs);
    u.uLobeFrom.value = 0.79 - 0.13 * turbid;

    // the scene's ACTUAL light, shared by all three materials
    const L = h.light, sun = CBZ.sun, hemi = CBZ.hemi;
    if (sun) {
      const sm = sun.matrixWorld.elements;
      const tg = sun.target && sun.target.matrixWorld ? sun.target.matrixWorld.elements : null;
      const dx = sm[12] - (tg ? tg[12] : 0), dy = sm[13] - (tg ? tg[13] : 0), dz = sm[14] - (tg ? tg[14] : 0);
      const len = Math.hypot(dx, dy, dz) || 1;
      L.uSunDir.value.set(dx / len, dy / len, dz / len);
      const si = sun.intensity;
      L.uSunCol.value.setRGB(sun.color.r * si, sun.color.g * si, sun.color.b * si);
    }
    if (hemi) {
      const hi = hemi.intensity;
      L.uSkyCol.value.setRGB(hemi.color.r * hi, hemi.color.g * hi, hemi.color.b * hi);
      L.uGndCol.value.setRGB(hemi.groundColor.r * hi, hemi.groundColor.g * hi, hemi.groundColor.b * hi);
    }

    if (h.spray) {
      const su = h.spray.mat.uniforms;
      su.uTime.value = t; su.uHs.value = hs; su.uH.value = H;
      su.uCurl.value = curl; su.uTurbid.value = turbid;
      // a wave standing up hard, or one breaking through a town, tears the most
      const burst = Number.isFinite(s.spray) ? Math.max(0, +s.spray) : 1;
      su.uSpray.value = Math.min(2.0, (0.45 + 0.55 * curl + 0.55 * turbid) * (0.6 + 0.5 * foamGain) * burst);
      su.uWind.value = 4.5 + 3.5 * Math.sqrt(Math.max(0.2, hs));
      su.uSeaLocal.value = seaLocal;
      const r = CBZ.renderer;
      const ph = r && r.domElement ? r.domElement.height : 900;
      su.uScale.value = ph * 0.5;
    }
    return true;
  };

  CBZ.tsuFaceDispose = function (h) {
    if (!h) return false;
    if (h.group && h.group.parent) h.group.parent.remove(h.group);
    for (let i = 0; i < (h.geoms || []).length; i++) h.geoms[i].dispose();
    for (let i = 0; i < (h.mats || []).length; i++) if (h.mats[i].dispose) h.mats[i].dispose();
    h.group = null; h.wall = null; h.spray = null; h.geoms = []; h.mats = [];
    return true;
  };

  // One arena-scoped physical descriptor. Directors publish phase/front/level;
  // swimmers, debris and tests sample it. A curling bore may still have a
  // presentation mesh because it is not a single-valued height field, but it
  // owns no second collision or wetness truth.
  let waterEvent = null;
  CBZ.waterEventSet = function (spec) {
    if (!spec) { waterEvent = null; return null; }
    if (!waterEvent || (spec.owner && waterEvent.owner !== spec.owner)) waterEvent = {};
    for (const k in spec) if (Object.prototype.hasOwnProperty.call(spec, k)) waterEvent[k] = spec[k];
    return waterEvent;
  };
  CBZ.waterEventGet = function () { return waterEvent; };
  CBZ.waterEventClear = function (owner) {
    if (!waterEvent || (owner && waterEvent.owner !== owner)) return false;
    waterEvent = null; return true;
  };
  /* THE CPU TWIN OF uDwAhead: metres the water at (x,z) sits BELOW the
     published mean because the tsunami front has not reached it yet. Every
     survival water query subtracts this, so the swimmer, the drowning test,
     the debris and the bots all agree with the sheet that is drawn. */
  // the island's shadow at (x, z) for a published lee record (cbzLeeShadow)
  function leeShadow(e, L, x, z) {
    const dx = +e.dx || 0, dz = +e.dz || 0, rx = x - (+e.cx || 0), rz = z - (+e.cz || 0);
    const s = rx * dx + rz * dz;
    const rl = (-rx * dz + rz * dx) - (+L.lc || 0), rs = s - (+L.sMid || 0);
    let c = 0.5 - 0.5 * rs / Math.max(Math.hypot(rl, rs), 1);
    c = c < 0 ? 0 : c > 1 ? 1 : c;
    const ex = Math.pow(c, LEE_EXP);
    const lw = Math.max(1, +L.lw || 1), D = Math.max(1, +L.d0 || 20) + LEE_SPREAD * Math.max(0, s - (+L.sMax || 0));
    let t = (Math.abs(rl) - lw) / D; t = t < 0 ? 0 : t > 1 ? 1 : t;
    return (1 - ex) * (1 - t * t * (3 - 2 * t));
  }
  CBZ.waterLeeShadow = function (x, z) {
    const e = waterEvent;
    return e && e.lee && e.lee.on ? leeShadow(e, e.lee, x, z) : 0;
  };
  function frontFormulaDrop(x, z) {
    const e = waterEvent;
    const L = e && e.lee && e.lee.on ? e.lee : null;
    if (!e || (!(e.aheadDrop > 0.001) && !L)) return 0;
    const dx = +e.dx || 0, dz = +e.dz || 0;
    const rx = x - (+e.cx || 0), rz = z - (+e.cz || 0);
    const lat = -rx * dz + rz * dx;
    const wob = Math.sin(lat * 0.017) * 3.8 + Math.sin(lat * 0.043 + 1.7) * 1.8;
    const fd = rx * dx + rz * dz - (Number.isFinite(e.frontS) ? +e.frontS : -1e9) + wob;
    const al = Math.abs(lat);
    const rt = al <= 280 ? 0 : al >= 620 ? 1 : (al - 280) / 340;
    const ramp = 12 + 70 * rt * rt * (3 - 2 * rt);
    let k = (fd + 2) / ramp; k = k < 0 ? 0 : k > 1 ? 1 : k;
    k = k * k * (3 - 2 * k);
    let d = Math.max(0, +e.aheadDrop || 0) * k;
    if (L) d += leeShadow(e, L, x, z) * ((+L.b || 0) + ((+L.a || 0) - (+L.b || 0)) * k);
    return d;
  }
  /* THE STRAIGHT FRONT, alone: what the SEA does (the drawn-back water ahead
     of the bore, the raised water behind it). The run-up field forces its
     open-sea cells to exactly this, so the sheet is continuous across the
     field's edge. */
  CBZ.waterFrontFormulaDrop = frontFormulaDrop;
  /* ...AND ON THE LAND, THE RUN-UP FIELD (world/tsunami_runup.js). While a
     field is attached its surface IS the water inside its domain: the drop
     is whatever puts the published mean onto the field's surface (a dry cell
     sits 0.6 m under its own bed, so every depth query reads it as dry).
     Its edge fades to the formula over a cell and a half. */
  const _runS = {};
  function runupField() { return CBZ.tsuRunup && CBZ.tsuRunup.current ? CBZ.tsuRunup.current() : null; }
  function runupMean() {
    const g = CBZ.game;
    return CBZ.survSeaMeanY && g && CBZ.islandModeOn && CBZ.islandModeOn(g.mode) ? CBZ.survSeaMeanY() : seaY();
  }
  CBZ.waterFieldMeanY = runupMean;                    // the sea's mean level the field hangs from, in whichever world is live
  CBZ.waterFrontDropAt = function (x, z) {
    const base = frontFormulaDrop(x, z);
    const F = runupField();
    if (!F) return base;
    const r = F.sample(x, z, _runS);
    if (!(r.in > 0)) return base;
    const d = runupMean() - r.eta;
    return r.in >= 1 ? d : base + (d - base) * r.in;
  };
  CBZ.waterEventSample = function (x, z, t, out) {
    out = out || {};
    const e = waterEvent;
    if (!e) { out.active = false; out.wet = false; return out; }
    const dx = Number.isFinite(e.dx) ? e.dx : 0, dz = Number.isFinite(e.dz) ? e.dz : 0;
    const s = (x - (+e.cx || 0)) * dx + (z - (+e.cz || 0)) * dz;
    const fd = s - (Number.isFinite(e.frontS) ? e.frontS : 1e9);
    const phase = e.phase || "";
    const wet = phase === "flooded" || phase === "drain" || (phase === "sweep" && fd <= (Number.isFinite(e.frontWet) ? e.frontWet : -2));
    const mean = Number.isFinite(e.level) ? e.level : 0;
    const amp = Number.isFinite(e.waveAmp) ? e.waveAmp : 1;
    const chop = Number.isFinite(e.chopAmp) ? e.chopAmp : amp;
    out.active = true; out.owner = e.owner || ""; out.kind = e.kind || ""; out.phase = phase;
    const drop = CBZ.waterFrontDropAt(x, z);
    out.wet = wet; out.frontDistance = fd; out.mean = mean - drop;
    out.height = CBZ.waterDisasterSurfaceY(x, z, mean - drop, amp, chop, t);
    let flow = wet && Number.isFinite(e.flow) ? e.flow : 0;
    /* THE RIVER BEHIND A BORE IS FASTEST RIGHT BEHIND IT. A tsunami front
       drags the water in its first few tens of metres at close to its own
       speed; further back the flood slows to a deep, heavy current. So the
       published flow is the flood's, and the last 45 m behind a live front
       run up to 2.2x it: caught near the wall you are going where it goes. */
    if (phase === "sweep" && e.kind === "tsunami" && fd < 0) flow *= 1 + 1.2 * Math.max(0, 1 + fd / 45);
    out.currentX = dx * flow; out.currentZ = dz * flow;
    /* ON THE LAND THE CURRENT IS THE FIELD'S: down the street it is running
       down, round the building it is splitting on, back to sea on the
       backwash — never one heading for the whole island. */
    const F = runupField();
    if (F) {
      const r = F.sample(x, z, _runS);
      if (r.in > 0) {
        // on the forced open sea the current stays the director's
        const k = r.in * (1 - r.forced);
        out.wet = r.in >= 1 ? r.depth > 0.05 : (r.depth > 0.05 || out.wet);
        out.currentX = out.currentX * (1 - k) + r.u * k;
        out.currentZ = out.currentZ * (1 - k) + r.v * k;
        out.runup = true; out.depth = r.depth; out.speed = r.speed;
        flow = Math.hypot(out.currentX, out.currentZ) * (r.u * dx + r.v * dz < 0 ? -1 : 1);
      }
    }
    out.foam = phase === "sweep" ? Math.max(0, 1 - Math.abs(fd) / Math.max(1, +e.frontWidth || 18)) : 0;
    /* THE SEDIMENT LOAD AND THE UNDERTOW, on the same descriptor, because they
       are the same water. `sediment` is the bore's own load (the wall's
       colour, the white water's dirt) and the honest "is this a debris soup"
       test for anything entrained in it; the SEA's colour is the silt field's
       (world/tsunami_silt.js), placed where the scour was. `undertow` is the flow being NEGATIVE — the drain dragging seaward —
       which is the half of a tsunami that actually drowns people, and it is a
       sign, not a second field. */
    out.sediment = out.wet && Number.isFinite(e.sediment) ? e.sediment : 0;
    out.undertow = flow < 0 ? -flow : 0;
    return out;
  };

  // The event's current at (x,z), the part of waterEventSample a hull needs
  // every probe (no height evaluation): the director's flow behind the front,
  // the run-up field's own velocity where it holds the water.
  function eventCurrent(x, z, out) {
    out.x = 0; out.z = 0;
    const e = waterEvent;
    if (!e) return out;
    const dx = Number.isFinite(e.dx) ? e.dx : 0, dz = Number.isFinite(e.dz) ? e.dz : 0;
    const fd = (x - (+e.cx || 0)) * dx + (z - (+e.cz || 0)) * dz - (Number.isFinite(e.frontS) ? e.frontS : 1e9);
    const phase = e.phase || "";
    const wet = phase === "flooded" || phase === "drain" || (phase === "sweep" && fd <= (Number.isFinite(e.frontWet) ? e.frontWet : -2));
    let flow = wet && Number.isFinite(e.flow) ? e.flow : 0;
    if (phase === "sweep" && e.kind === "tsunami" && fd < 0) flow *= 1 + 1.2 * Math.max(0, 1 + fd / 45);
    out.x = dx * flow; out.z = dz * flow;
    const F = runupField();
    if (F) {
      const r = F.sample(x, z, _runS);
      if (r.in > 0) {
        const k = r.in * (1 - r.forced);
        out.x = out.x * (1 - k) + r.u * k;
        out.z = out.z * (1 - k) + r.v * k;
      }
    }
    return out;
  }

  /* ============================================================
     THE ONE DOOR: CBZ.waterSurfaceAt(x, z, out)
     ============================================================
     Everything a hull, a swimmer or a piece of debris needs from the water
     at one point, from the same sources the shaders draw:
       y      the surface (swell, entry rings, the tsunami's drawdown and
              front, the run-up field on the land, the city's rain ponds)
       depth  the water column under it (0 where dry)
       vx,vz  the water's own velocity: the event current / run-up field,
              river channels, standing floodwater running off
       wet    1 where there is water
     Island modes (survival, the isles, shark sim) read the island's sea
     (CBZ.survSeaHeightAt: arena mean + front drop + arena-field shoaling +
     the run-up field) and its ground; the city reads citySeaHeightAt and its
     bathymetry; a page that hands its own moving surface (waterPageSurface)
     reads that; a page with an adopted sea reads that sheet's level. */
  const _cur = { x: 0, z: 0 }, _gwf = { x: 0, z: 0, speed: 0 };
  let pageSeaY = null, pageHeightAt = null, pageBedY = null;
  CBZ.waterPageSeaY = function (y) { if (Number.isFinite(+y)) pageSeaY = +y; return pageSeaY; };
  // a page whose sheet moves on the CPU (NPC War's OPEN WATER swell) hands
  // its own height and its bed, so this door answers the surface it draws
  CBZ.waterPageSurface = function (heightAt, bedY) {
    pageHeightAt = typeof heightAt === "function" ? heightAt : null;
    pageBedY = Number.isFinite(+bedY) ? +bedY : null;
  };
  CBZ.waterSurfaceAt = function (x, z, out) {
    out = out || {};
    const g = CBZ.game;
    let y, depth = 0, vx = 0, vz = 0;
    if (g && CBZ.islandModeOn && CBZ.islandModeOn(g.mode) && CBZ.survSeaHeightAt) {
      y = CBZ.survSeaHeightAt(x, z);
      const bed = CBZ.survSeaBedYAt ? CBZ.survSeaBedYAt(x, z) : y - 30;
      depth = Math.max(0, y - bed);
      eventCurrent(x, z, _cur);
      vx = _cur.x; vz = _cur.z;
    } else if (pageHeightAt) {
      y = +pageHeightAt(x, z);
      if (!Number.isFinite(y)) y = pageSeaY != null ? pageSeaY : 0;
      depth = pageBedY != null ? Math.max(0, y - pageBedY) : 30;
    } else if (CBZ.citySeaHeightAt && pageSeaY == null) {
      y = CBZ.citySeaHeightAt(x, z);
      const bedD = CBZ.citySeaBedDepth ? +CBZ.citySeaBedDepth(x, z) || 0 : 0;
      if (bedD > 0) depth = Math.max(0, bedD + (y - seaY()));
      const fl = CBZ.cityFloodDepthAt ? +CBZ.cityFloodDepthAt(x, z) || 0 : 0;
      if (fl > depth) depth = fl;
      const rv = CBZ.waterFlowAt(x, z, _flowQ);
      vx = rv.x; vz = rv.z;
      if (fl > 0 && CBZ.groundWaterFlowAt) {
        const w = CBZ.groundWaterFlowAt(x, z, _gwf);
        vx += w.x; vz += w.z;
      }
      if (waterEvent) { eventCurrent(x, z, _cur); vx += _cur.x; vz += _cur.z; }
    } else if (pageSeaY != null) {
      y = pageSeaY; depth = 30;
    } else {
      y = CBZ.waterWaveHeight(x, z);
      depth = 30;
    }
    out.y = y; out.depth = depth; out.vx = vx; out.vz = vz;
    out.wet = depth > 0.02 ? 1 : 0;
    return out;
  };

  /* ============================================================
     10. CAUSTICS ON THE FLOOR, POOLS, AND THE SEAS NOBODY ELSE DRIVES
     ============================================================ */

  /* ---- SEABED CAUSTICS ---------------------------------------------------
     The web of focused sunlight on a shallow sandy bottom. Applied to the
     FLOOR's own material (a patched clone, chained onto any hook it already
     has, exactly like the veil above), so it is right from above — seen
     through the translucent sea — and from below, with no extra geometry.
     Only fragments below the live sea level get it, it dims and blurs with
     the depth of water the light has crossed (gone by ~20 m), and it follows
     the sun. Uses the same tile, scale and drift as the shallow-water glints
     in cbzShadeSea, so the two line up. */
  const CAU_U = {
    uCauSeaY: { value: -0.48 },
    uCauTime: { value: 0 },
    uCauSun: { value: new THREE.Vector4(1, 1, 1, 0) },   // rgb sun * gain, w how much of the light here is the sun's (0 = off)
    uCauTex: { value: null },
    uCauWet: { value: 0 },                               // 1 while the lens is under (world/water_underwater.js)
  };
  CBZ.waterCausticUniforms = CAU_U;
  const _cauCache = new WeakMap();
  function cauBefore(shader) {
    if (shader.vertexShader.indexOf("#include <project_vertex>") < 0) return;
    if (shader.vertexShader.indexOf("#include <common>") < 0) return;
    if (shader.fragmentShader.indexOf("#include <tonemapping_fragment>") < 0) return;
    if (shader.fragmentShader.indexOf("#include <common>") < 0) return;
    if (!CAU_U.uCauTex.value) CAU_U.uCauTex.value = CBZ.waterCausticTexture();
    shader.uniforms.uCauSeaY = CAU_U.uCauSeaY;
    shader.uniforms.uCauTime = CAU_U.uCauTime;
    shader.uniforms.uCauSun = CAU_U.uCauSun;
    shader.uniforms.uCauTex = CAU_U.uCauTex;
    shader.uniforms.uCauWet = CAU_U.uCauWet;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCbzCauW;")
      .replace("#include <project_vertex>",
        "#include <project_vertex>\n" +
        "vec4 cbzCauP = vec4( transformed, 1.0 );\n" +
        "#ifdef USE_INSTANCING\n  cbzCauP = instanceMatrix * cbzCauP;\n#endif\n" +
        "vCbzCauW = ( modelMatrix * cbzCauP ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>",
        "#include <common>\n#define CBZ_CAU\nvarying vec3 vCbzCauW;\nuniform float uCauSeaY;\nuniform float uCauTime;\nuniform vec4 uCauSun;\nuniform float uCauWet;\nuniform sampler2D uCauTex;\n" + CAUSTIC_GLSL)
      .replace("#include <tonemapping_fragment>",
        "if ( uCauSun.w > 0.0 && vCbzCauW.y < uCauSeaY ) {\n" +
        "  float cbzCd = uCauSeaY - vCbzCauW.y;\n" +
        "  vec2 cbzCp = vCbzCauW.xz, cbzCx = dFdx( cbzCp ), cbzCy = dFdy( cbzCp );\n" +
        "  float cbzCl = max( 0.0, 0.5 * log2( max( dot( cbzCx, cbzCx ), dot( cbzCy, cbzCy ) ) + 1e-7 ) + 5.75 );\n" +
        // light that has crossed cd metres of water no longer focuses: the
        // web dims, and right at the waterline there is no lens yet
        "  float cbzCk = exp( -cbzCd * 0.22 ) * smoothstep( 0.05, 0.7, cbzCd ) * uCauSun.w * ( 1.0 - 0.8 * smoothstep( 1.4, 3.8, cbzCl ) );\n" +
        // (from above the water a net on a deeper bed is lost in the ripples over it)
        "  if ( uCauWet < 0.5 ) cbzCk *= 0.55 * ( 1.0 - smoothstep( 0.8, 1.9, cbzCd ) );\n" +
        "  gl_FragColor.rgb *= 1.0 + ( min( uCauWet < 0.5 ? 3.0 : 6.0, cbzCaustic( uCauTex, cbzCp, uCauTime, uCauWet < 0.5 ? max( 1.4, cbzCl + 0.6 ) : cbzCl ) ) - 1.0 ) * cbzCk;\n" +
        // SEEN FROM THE AIR A DEEP BED IS NOT THERE. Near the eye the sheet lets things show as if through two and a half metres
        // (a swimmer's legs): the rest of the column, down to this bed and up again, is taken here. Without it the open sea by a
        // swimmer's shoulder was as pale as the sand sixty metres down.
        "  if ( uCauWet < 0.5 && cbzCd > 2.5 ) {\n" +
        "    gl_FragColor.rgb = mix( vec3( 0.010, 0.052, 0.078 ) * uCauSun.rgb, gl_FragColor.rgb, exp( -vec3( 0.42, 0.13, 0.085 ) * ( cbzCd - 2.5 ) ) );\n" +
        "  }\n" +
        "}\n#include <tonemapping_fragment>");
  }
  CBZ.waterCausticMaterial = function (mat) {
    if (!mat || CFG.WATER_CAUSTICS === false) return mat;
    if (mat.userData && mat.userData.cbzCaustic) return mat;
    const hit = _cauCache.get(mat);
    if (hit) return hit;
    if (mat.isShaderMaterial || mat.isRawShaderMaterial) return mat;
    let clone;
    try { clone = mat.clone(); } catch (e) { return mat; }
    const prev = mat.onBeforeCompile;
    const prevSrc = (prev && prev !== THREE.Material.prototype.onBeforeCompile) ? String(prev) : "";
    clone.onBeforeCompile = prev ? function (sh) { prev.call(this, sh); cauBefore(sh); } : cauBefore;
    // (a material that names its own program keeps that name in this one: two
    // different materials can wear the same wrapper's source)
    const ownKey = Object.prototype.hasOwnProperty.call(mat, "customProgramCacheKey") ? mat.customProgramCacheKey : null;
    clone.customProgramCacheKey = function () { return "cbzCaustic|" + (ownKey ? ownKey.call(mat) : prevSrc); };
    clone.userData = Object.assign({}, clone.userData, { cbzCaustic: true });
    clone.needsUpdate = true;
    _cauCache.set(mat, clone);
    _cauCache.set(clone, clone);
    return clone;
  };
  CBZ.waterCausticsApply = function (obj) {
    if (!obj || CFG.WATER_CAUSTICS === false) return false;
    let n = 0;
    obj.traverse(function (o) {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      const y = CBZ.waterCausticMaterial(o.material);
      if (y !== o.material) { o.material = y; n++; }
    });
    return n > 0;
  };
  // driven from waterDriveCommonUniforms (one sea is always driven)
  function causticDrive(u) {
    CAU_U.uCauTime.value = u && u.uSeaTime ? u.uSeaTime.value : CBZ.waterClock();
    let y = u && u.uCauSeaY ? u.uCauSeaY.value : seaY();
    if (CBZ.game && CBZ.islandModeOn && CBZ.islandModeOn(CBZ.game.mode) && CBZ.survSeaMeanY) {
      const iy = CBZ.survSeaMeanY();
      if (Number.isFinite(iy)) y = iy;
    }
    CAU_U.uCauSeaY.value = y;
    CBZ.shoreDrive(CAU_U.uCauTime.value, y, _surge, waterEvent ? 0 : 1);
    const s = u && u.uSunColor ? u.uSunColor.value : null;
    const L = u && u.uSunDir ? u.uSunDir.value : null;
    const up = L ? Math.max(0, Math.min(1, (L.y + 0.05) / 0.35)) : 1;
    const day = Math.max(0, Math.min(1, CBZ.dayness == null ? 1 : +CBZ.dayness));
    const g = 0.85 * up * (0.25 + 0.75 * day);
    const W = CBZ.weather, share = 0.78 * up * day * (1 - 0.85 * (W ? Math.max(0, Math.min(1, +W.overcast || 0)) : 0));
    if (s) CAU_U.uCauSun.value.set(s.r * g, s.g * g, s.b * g, CFG.WATER_CAUSTICS === false ? 0 : Math.max(0.01, share));
  }

  /* ---- POOL WATER ---------------------------------------------------------
     Swimming pools, spas and fountain basins were opaque turquoise Lambert
     slabs. Real pool water is a still, clear surface: the sky and the sun on
     top (the same reflected dome every sea uses), a faint wind ripple, and
     THROUGH it the bright tiled floor with the sunlight caustic web dancing
     across it — that web is what makes a pool read as a pool from any
     distance. The floor is drawn here (the water slab is opaque, the basin is
     under it), at uPoolDepth below the surface, so no extra mesh is needed.
     One shared material; world XZ drives the pattern, so it survives
     batch.js merging. */
  let poolMat = null;
  CBZ.waterPoolMaterial = function () {
    if (poolMat) return poolMat;
    const U = CBZ.waterCommonUniforms();
    U.uPoolDepth = { value: 1.6 };
    U.uPoolSize = { value:new THREE.Vector3() };
    U.uSwimmer = { value:null };
    U.uSwimmerPos = { value:new THREE.Vector3(0,0,-1) };
    U.uPoolHit = { value: new THREE.Vector4(0,0,-100,0) };
    U.uPoolTile = { value: new THREE.Color(0x8fd8e6) };
    U.uPoolLine = { value: new THREE.Color(0x2c6f8a) };
    // still water: only the capillary rows, at a sheltered tenth of the wind
    U.uSeaMul.value.set(0, 0.12, 0, 1.4);
    const vs = [
      "varying vec2 vBasin;",
      "varying vec3 vPW;",
      "varying vec3 vPN;",
      "varying vec4 vSeaP;",
      "#include <fog_pars_vertex>",
      "void main() {",
      "  vec4 lp = vec4(position, 1.0);",
      "  vec4 ln = vec4(normal, 0.0);",
      "  #ifdef USE_INSTANCING",
      "    lp = instanceMatrix * lp; ln = instanceMatrix * ln;",
      "  #endif",
      "  vec4 wp = modelMatrix * lp;",
      "  vBasin = position.xz;",
      "  vPW = wp.xyz;",
      "  vPN = normalize((modelMatrix * ln).xyz);",
      "  vSeaP = vec4(wp.xz, 1.0, 0.0);",
      "  vec4 mvPosition = viewMatrix * wp;",
      "  gl_Position = projectionMatrix * mvPosition;",
      "  #include <fog_vertex>",
      "}",
    ].join("\n");
    const fs = [
      CBZ.waterPlanar?.bind(U, true) || "",
      CBZ.waterFragmentDecl(),
      "uniform float uPoolDepth;",
      "uniform vec4 uPoolHit;",
      "uniform vec3 uPoolSize;",
      "uniform sampler2D uSwimmer;",
      "uniform vec3 uSwimmerPos;",
      "uniform vec3 uPoolTile;",
      "uniform vec3 uPoolLine;",
      "varying vec2 vBasin;",
      "varying vec3 vPW;",
      "varying vec3 vPN;",
      "#include <fog_pars_fragment>",
      "void main() {",
      // (uPoolSize.z: 0 a rectangle, 1 round, 2 a garden pond: standing water over mud, no tiles; -n a rectangle with n steps down its -z end)
      "  bool pond = uPoolSize.z > 1.5; cbzStill = pond ? 1.0 : 0.0;",
      "  vec3 V = normalize(cameraPosition - vPW);",
      "  vec2 p = vPW.xz;",
      "  float fp = max(max(length(dFdx(p)), length(dFdy(p))), 0.002);",
      "  vec2 st;",
      "  vec4 ws = cbzWaveSurf(p, uSeaTime, uSeaMul.xy, 30.0, 1.0, fp, st);",
      "  vec3 dtl = cbzDetail(p, uSeaTime, fp, normalize(uWindDir), 0.12);",
      "  vec3 N = normalize(vec3(-(ws.x + dtl.x), 1.0, -(ws.y + dtl.y)));",
      // A damped circular wave packet, confined to this basin.
      "  vec2 deltaP = p - uPoolHit.xy;",
      "  float radiusP = length(deltaP);",
      "  float ageP = max(0.0, uSeaTime - uPoolHit.z);",
      "  float frontP = radiusP - ageP * 2.25;",
      "  float amplitudeP = uPoolHit.w * exp(-ageP*1.45-frontP*frontP*1.8);",
      "  N.xz += (deltaP / max(radiusP,0.05)) * amplitudeP * sin(frontP*21.0);",
      "  N = normalize(N);",
      "  vec3 E = uKeyRad * max(uKeyDir.y, 0.0) + uSkyAmb;",
      // the basin's side band is the tank wall
      "  if (vPN.y < 0.5) {",
      "    gl_FragColor = vec4(uPoolLine * E * 0.4, 1.0);",
      "  } else {",
      // the tiled floor seen through the surface (Snell shift by the depth)
      "    vec3 rt = refract(-V, N, 0.75);",
      "    vec2 fpp = p + rt.xz / max(0.2, -rt.y) * uPoolDepth;",
      "    vec2 tg = abs(fract(fpp / 0.25) - 0.5);",
      "    vec3 floorC = mix(uPoolTile, uPoolLine, smoothstep(0.47, 0.5, max(tg.x, tg.y)) * 0.35);",
      "    float deepP = uPoolDepth;",
      "    if (uPoolSize.z < -0.5) {",
      "      float down = (vBasin.y + 0.5) * uPoolSize.y / 0.36, stepN = floor(down);",
      "      if (stepN < -uPoolSize.z) { deepP *= (stepN + 1.0) / (1.0 - uPoolSize.z) * 0.6; float nose = fract(down); floorC = mix(floorC * 1.12, uPoolLine * 0.7, smoothstep(0.80, 0.84, nose)); }",
      "    }",
      "    if (pond) floorC = vec3(0.30, 0.27, 0.18);",
      "    float cau = cbzCaustic(uCaustic, fpp * 1.6, uSeaTime, max(0.0, log2(fp) + 6.4));",
      "    vec3 bed = floorC * (E + uKeyRad * max(uKeyDir.y, 0.0) * (cau - 1.0) * 0.55);",
      "    vec4 sh = cbzWaterShade(vPW, vPW.xz, N, V, uWaveRough.x * 0.02, uPoolDepth, 0.0, 0.0, 0.0, 1.0, fp, uSeaTime);",
      // the shade expects the floor behind it: composite it here, per channel
      "    float cosT = sqrt(max(0.0, 1.0 - (1.0 - dot(N, V) * dot(N, V)) / 1.7769));",
      "    vec3 Tr = exp(-(vec3(0.45, 0.09, 0.06) + 0.04) * deepP * (1.0 + 1.0 / max(cosT, 0.2)));",
      "    if (uPoolSize.x>0.0) {",
      "      vec2 sides=(vec2(0.5)-abs(vBasin))*uPoolSize.xy;",
      "      float wall=uPoolSize.z>0.5 ? (0.5-length(vBasin))*uPoolSize.x : min(sides.x,sides.y);",
      "      float edge=exp(-max(0.0,wall)*2.8);",
      // (on the basin, not on the sky the surface mirrors: from the side every pool was lilac)
      "      bed *= mix(vec3(1.0,0.76,0.98),vec3(0.62,0.33,0.54),edge);",
      "    }",
      "    vec3 c = sh.rgb * sh.a + bed * (1.0 - sh.a) * (Tr / max(Tr.g, 0.001));",
      "    if (uPoolSize.x>0.0) c += vec3(0.16,0.24,0.27)*amplitudeP*max(0.0,cos(frontP*21.0));",
      "    if (uSwimmerPos.z > 0.0) {",
      "      vec2 q = p + N.xz * 0.10 * uSwimmerPos.z;",
      "      vec2 uvBody = (q - uSwimmerPos.xy) * vec2(1.0,-1.0)/3.4 + 0.5;",
      "      if (all(greaterThan(uvBody,vec2(0.0))) && all(lessThan(uvBody,vec2(1.0)))) {",
      "        vec4 body = texture2D(uSwimmer,uvBody);",
      "        vec3 tint = body.rgb * vec3(0.51,0.83,0.94) + vec3(0.005,0.06,0.095);",
      "        c = mix(c,tint,body.a * exp(-0.38*uSwimmerPos.z));",
      "      }",
      "    }",
      "    gl_FragColor = vec4(c, 1.0);",
      "  }",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "  #include <fog_fragment>",
      "}",
    ].join("\n");
    poolMat = new THREE.ShaderMaterial({
      // (ahead of the paving it lies on, which has two steps of its own: from the far end of the Mall the pool went under)
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -7,
      name: "CBZ Pool Water", uniforms: U, vertexShader: vs, fragmentShader: fs, fog: true,
      defines: { CBZ_OWN_FLOOR: 1 },     // cbzWaterShade: the floor is composited here
    });
    poolMat.userData.waterUniforms = U;
    poolMat.userData.selfDrive = true;
    poolMat.userData.waterMode = "water-v4-pool";
    poolMat._shared = true;
    selfDriven.push(poolMat);
    return poolMat;
  };

  /* ---- THE SEAS NOBODY ELSE DRIVES ---------------------------------------
     The city sea is driven by city/world.js's day/night tick and the island
     sea by disaster_arena.js. Anything else built from this family (pools,
     a page's adopted sea) is driven here, once a frame, even while paused —
     a frozen pool next to a moving sea is the first thing an eye notices. */
  const selfDriven = [];
  CBZ.waterSelfDrive = function (mat) {
    if (mat && mat.userData && mat.userData.waterUniforms && selfDriven.indexOf(mat) < 0) selfDriven.push(mat);
    return mat;
  };
  function driveSelf() {
    if (!selfDriven.length) return;
    if (CBZ.seaShown === false) return;
    const g = CBZ.game;
    const waterOn = !CBZ.waterModeOn || CBZ.waterModeOn();
    for (let i = 0; i < selfDriven.length; i++) {
      const m = selfDriven[i];
      if (!m || !m.userData || !m.userData.waterUniforms) continue;
      if (m.visible === false || (m.userData.target && m.userData.target.visible === false)) continue;
      if (m.userData.waterMode === "water-v4-pool" && !waterOn && g && g.mode !== "city" && g.mode !== "archipelago" && g.mode !== "title") continue;
      CBZ.waterDriveCommonUniforms(m.userData.waterUniforms);
    }
  }
  if (CBZ.onAlways) CBZ.onAlways(93.6, driveSelf);
  else if (CBZ.onUpdate) CBZ.onUpdate(93.6, driveSelf);
  else {
    // a page that registers its loop after this file (microboot pages):
    // retry the hook on the next few animation frames
    let tries = 0;
    const hook = function () {
      if (CBZ.onAlways) { CBZ.onAlways(93.6, driveSelf); return; }
      if (CBZ.onUpdate) { CBZ.onUpdate(93.6, driveSelf); return; }
      if (++tries < 600 && typeof requestAnimationFrame === "function") requestAnimationFrame(hook);
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(hook);
  }

  CBZ.waterSpecReady = true;
})();
