/* ============================================================
   city/fuel_hazards.js — FUEL LEAKS, SHOOTABLE OIL FIRE TRAILS &
   MASSIVE REALISTIC BLEVE EXPLOSIONS (TANKER TRUCKS + GAS STATIONS).

   Hooks cleanly into the existing engine seams (zero parallel raycasters):
     1. Wraps CBZ.cityDamageCar -> shooting a Fuel Tanker's cylinder punches
        a live pouring fuel leak that lays glossy dark oil/fuel puddles and
        moving slick trails on the street.
     2. Wraps CBZ.bulletImpact ->
          - Shooting ANY oil puddle on the ground ignites it immediately and
            propagates a fast-racing ribbon of flames along connected puddles!
          - Shooting ANY gas station pump punctures it (spraying fuel puddles
            onto the forecourt); shooting it again or igniting its puddle sets
            off a pump-to-pump chain reaction -> MASSIVE underground tank BLEVE!
     3. Wraps CBZ.cityExplosion -> nearby blasts detonate intact tankers,
        gas station pumps, and ignite oil pools.
     4. Multi-stage volumetric BLEVE explosion composer:
          - Blinding thermal flash + high-intensity block-lighting PointLight
          - Expanding supersonic Mach shockwave dome + ground pressure ring
          - 22-lobe billowing orange-white mushrooming hydrocarbon fireball
          - Towering 60 m pitch-black oily smoke column
          - 38 tumbling flaming steel shards & ember streaks
          - Physical destruction: collapsed charred gas station canopy +
            flaming pump stumps; ruptured blackened burning tanker hulk.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  if (!window.THREE) return;
  const THREE = window.THREE;

  const puddles = [];        // { mesh, x, y, z, r, targetR, lit, fireT, burnLife, nextSpreadT, nextFlameT }
  const leakStreams = [];    // { mesh, car, localPt, hitGround, life, nextPuddleT, lastX, lastZ }
  const pumpLeaks = [];      // { mesh, station, pump, life, nextPuddleT }
  const flames = [];         // { spr, vx, vy, vz, life, maxLife, s0, s1, isSmoke, rotSpeed }
  const domes = [];          // { mesh, life, maxLife, r0, r1, mat }
  const rings = [];          // { mesh, life, maxLife, r0, r1, mat }
  const chunks = [];         // { mesh, vx, vy, vz, rx, ry, rz, life, maxLife, fiery, nextSmokeT }
  const flashes = [];        // { light, sphere, life, maxLife, maxInt, r1 }
  const timers = [];         // { t, fn }
  const persistentFires = []; // { x, y, z, radius, life, nextPuffT }

  const MAX_PUDDLES = 120;
  const MAX_FLAMES = 420;
  const MAX_CHUNKS = 90;

  let _oilTex = null, _fireTex = null, _smokeTex = null, _scorchTex = null;
  let _puddleGeo = null, _scorchGeo = null, _chunkGeo = null, _sphereGeo = null, _ringGeo = null;
  let _oilMat = null, _streamMat = null, _scorchMat = null, _charMetalMat = null, _fieryChunkMat = null;

  function floorY(x, z, refY) {
    const A = CBZ.city && CBZ.city.arena;
    let g = NaN;
    if (A && A.groundDecalY) g = +A.groundDecalY(x, z);
    if (!isFinite(g) && CBZ.floorAt) {
      const y = +CBZ.floorAt(x, z, 30);
      if (isFinite(y)) g = y;
    }
    if (!isFinite(g)) g = 0;
    if (CBZ.groundAt) {
      let s = NaN;
      try { s = +CBZ.groundAt(x, z, refY != null ? refY : undefined); } catch (e) { s = NaN; }
      if (isFinite(s) && s > g + 0.004) return s + 0.012;
    }
    return g;
  }
  function isOpenWaterAt(x, z, y) {
    if (!CBZ.cityWaterAt || !CBZ.cityWaterAt(x, z)) return false;
    if (CBZ.groundAt) {
      try { const s = +CBZ.groundAt(x, z, (y != null ? y : 0) + 0.35); if (isFinite(s) && s > 0.25) return false; } catch (e) {}
    }
    return true;
  }
  function clampRadiusToSurface(x, z, gy, r) {
    let maxR = r;
    for (let i = 0; i < 8; i++) {
      const a = i * (Math.PI / 4), dx = Math.cos(a), dz = Math.sin(a);
      const bad = function (d) {
        const px = x + dx * d, pz = z + dz * d;
        if (isOpenWaterAt(px, pz, gy)) return true;
        const py = floorY(px, pz, gy + 0.35);
        return (gy - py) > 0.16;
      };
      if (bad(maxR)) {
        let lo = 0, hi = maxR;
        for (let it = 0; it < 5; it++) {
          const mid = (lo + hi) * 0.5;
          if (bad(mid)) hi = mid; else lo = mid;
        }
        if (lo < maxR) maxR = lo;
      }
    }
    return maxR;
  }
  const _fhUP = new THREE.Vector3(0, 1, 0), _fhN = new THREE.Vector3(), _fhQ = new THREE.Quaternion(), _fhQ2 = new THREE.Quaternion();
  const _fhNoop = function () {};
  function alignToSlope(mesh, x, z, r, yaw) {
    const f = CBZ.floorAt;
    if (f) {
      const h = Math.max(0.45, r * 0.5);
      const sx = (+f(x + h, z) - +f(x - h, z)) / (2 * h);
      const sz = (+f(x, z + h) - +f(x, z - h)) / (2 * h);
      if (isFinite(sx) && isFinite(sz) && Math.abs(sx) <= 0.45 && Math.abs(sz) <= 0.45) {
        _fhN.set(-sx, 1, -sz).normalize();
      } else _fhN.set(0, 1, 0);
    } else _fhN.set(0, 1, 0);
    _fhQ.setFromUnitVectors(_fhUP, _fhN);
    _fhQ2.setFromAxisAngle(_fhUP, yaw);
    mesh.quaternion.copy(_fhQ).multiply(_fhQ2);
  }

  /* WHAT RUNS OUT OF A MACHINE lies as the ground lets it: it has a source, a body that filled the low places, tongues
     down the fall of the road and drops beyond them, and an edge that breaks round every stone. Drawn a pixel at a time
     from two sizes of noise (one picture each, made while the game is warmed up). o: seed, rgb of the thick and of the
     thin, how dark each, run (0 round .. 1 a tongue towards +v), film (the colours oil has where it is thin). */
  CBZ.wetPatch = function (o) {
    /* PAINTED WHEN IT IS FIRST NEEDED, TWELVE ROWS AT A TIME (the first car that leaked stood the picture still for a tenth of a
       second), and the noise's corners are worked out once each: 9,000 sines for the picture, it was 885,000. */
    const S = CBZ.isMobileDevice ? 128 : 192, paint = function* (x) {
    const I = x.createImageData(S, S), D = I.data, H = new Float64Array(128 * 128).fill(-1);
    const h = (a, b) => { const k = (a + 64) * 128 + b + 64; if (H[k] >= 0) return H[k]; const s = Math.sin(a * 127.1 + b * 311.7 + o.seed * 17.3) * 43758.5453; return H[k] = s - Math.floor(s); }, n = (a, b) => { const i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; }, ss = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let j = 0; j < S; j++) { if (j % 12 === 11) yield; for (let i = 0; i < S; i++) {
      const u = (i + 0.5) / S * 2 - 1, v = (j + 0.5) / S * 2 - 1, big = n(u * 2.6 + 5, v * 2.1 + 9), mid = n(u * 7 + 3, v * 5 + 1), fine = n(u * 26, v * 26), run = o.run || 0;
      // (wide by the source, then in streaks: across it the noise is narrow, along it long)
      const q = Math.hypot(u * (1 + run * 0.7 * ss(-0.2, 1, v)), (v + run * 0.10) * (1 - run * 0.18)), tongue = run * ss(-0.1, 0.9, v) * (n(u * 9 + 2, v * 1.1) - 0.42) * 0.9;
      const e = 0.58 + (big - 0.5) * 0.52 + (mid - 0.5) * 0.22 + (fine - 0.5) * 0.10 + tongue, d = e - q, rim = ss(1, 0.90, Math.max(Math.abs(u), Math.abs(v)));
      let a = ss(0, 0.05, d) * rim, t = ss(0.05, 0.34, d + (mid - 0.5) * 0.12);
      if (a < 0.02 && d > -0.30) { const dr = n(u * 17 + 40, v * 17 + 8); a = ss(0.80, 0.86, dr) * ss(-0.30, -0.05, d) * 0.8 * rim; t = 0; }
      const k = (j * S + i) * 4, A = o.thin[3] + (o.thick[3] - o.thin[3]) * t; let r = o.thin[0] + (o.thick[0] - o.thin[0]) * t, g = o.thin[1] + (o.thick[1] - o.thin[1]) * t, b = o.thin[2] + (o.thick[2] - o.thin[2]) * t;
      if (o.film) { const w = ss(0.015, 0.05, d) * (1 - ss(0.08, 0.17, d)) * ss(0.42, 0.62, big * 0.5 + mid * 0.5) * o.film, p = d * 62 + mid * 4; r += w * (120 + 110 * Math.sin(p)); g += w * (95 + 95 * Math.sin(p + 2.1)); b += w * (120 + 115 * Math.sin(p + 4.2)); }
      D[k] = Math.max(0, Math.min(255, r)); D[k + 1] = Math.max(0, Math.min(255, g)); D[k + 2] = Math.max(0, Math.min(255, b)); D[k + 3] = Math.round(255 * a * A);
    } }
    x.putImageData(I, 0, 0); };
    let tx; if (CBZ.lazyCanvasTexture) tx = CBZ.lazyCanvasTexture(S, S, paint, { name: "wet-patch-" + o.seed });
    else { const c = document.createElement("canvas"); c.width = c.height = S; const it = paint(c.getContext("2d")); while (!it.next().done) {} tx = new THREE.CanvasTexture(c); }
    tx.colorSpace = THREE.SRGBColorSpace; return tx;
  };
  let _petrolMat = null;
  // PETROL IS NEARLY INVISIBLE: the road under it is wet and darker, and only its edge has a breath of colour
  function petrolMat() {
    if (_petrolMat) return _petrolMat;
    _petrolMat = new THREE.MeshLambertMaterial({ map: CBZ.wetPatch({ seed: 7, thick: [15, 15, 16, 0.42], thin: [20, 20, 21, 0.30], run: 0.35, film: 0.16 }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); _petrolMat._shared = true; _petrolMat.name = "petrol-film";
    return _petrolMat;
  }
  function makeOilTex() {
    if (_oilTex) return _oilTex;
    // black-brown and thick; only where it thins to nothing has it colours
    _oilTex = CBZ.wetPatch({ seed: 3, thick: [9, 7, 5, 0.97], thin: [24, 18, 13, 0.74], run: 0.3, film: 0.15 });
    return _oilTex;
  }

  function makeFireTex() {
    if (_fireTex) return _fireTex;
    const c = document.createElement("canvas"); c.width = 256; c.height = 256;
    const g = c.getContext("2d");
    g.clearRect(0, 0, 256, 256);
    // Realistic organic multi-lobe turbulent hydrocarbon flame billow (soft feathered edges — zero cartoon dark rings!)
    const lobes = [
      [128, 132, 74, 0.55], [98, 122, 58, 0.48], [156, 126, 56, 0.48],
      [118, 92, 54, 0.52], [142, 98, 50, 0.46], [108, 156, 52, 0.44],
      [148, 154, 48, 0.44], [80, 136, 42, 0.38], [174, 138, 40, 0.36],
      [128, 72, 40, 0.42], [104, 102, 42, 0.42], [152, 108, 40, 0.40],
      [122, 168, 42, 0.35], [88, 110, 36, 0.34], [166, 114, 34, 0.34],
    ];
    for (const [lx, ly, lr, a] of lobes) {
      const gr = g.createRadialGradient(lx, ly, lr * 0.05, lx, ly, lr);
      gr.addColorStop(0.0, `rgba(255, 218, 92, ${a})`);
      gr.addColorStop(0.32, `rgba(255, 132, 24, ${a * 0.92})`);
      gr.addColorStop(0.64, `rgba(210, 56, 10, ${a * 0.62})`);
      gr.addColorStop(0.86, `rgba(98, 22, 6, ${a * 0.22})`);
      gr.addColorStop(1.0, "rgba(32, 10, 4, 0.0)");
      g.fillStyle = gr;
      g.beginPath(); g.arc(lx, ly, lr, 0, Math.PI * 2); g.fill();
    }
    // Incandescent thermal heart pockets (hot yellow-white streaks inside the billowing orange plume)
    const cores = [
      [126, 124, 52, 0.85], [108, 118, 34, 0.72], [144, 126, 32, 0.72],
      [124, 100, 28, 0.68], [116, 140, 26, 0.62], [138, 108, 24, 0.62],
    ];
    for (const [lx, ly, lr, a] of cores) {
      const gr = g.createRadialGradient(lx, ly, lr * 0.04, lx, ly, lr);
      gr.addColorStop(0.0, `rgba(255, 253, 224, ${a})`);
      gr.addColorStop(0.42, `rgba(255, 218, 96, ${a * 0.78})`);
      gr.addColorStop(0.78, `rgba(255, 126, 22, ${a * 0.28})`);
      gr.addColorStop(1.0, "rgba(255, 80, 10, 0.0)");
      g.fillStyle = gr;
      g.beginPath(); g.arc(lx, ly, lr, 0, Math.PI * 2); g.fill();
    }
    _fireTex = new THREE.CanvasTexture(c);
    _fireTex.colorSpace = THREE.SRGBColorSpace;
    return _fireTex;
  }

  function makeSmokeTex() {
    if (_smokeTex) return _smokeTex;
    const c = document.createElement("canvas"); c.width = 256; c.height = 256;
    const g = c.getContext("2d");
    g.clearRect(0, 0, 256, 256);
    const lobes = [
      [128, 128, 76, 0.56], [96, 118, 56, 0.48], [158, 126, 54, 0.48],
      [124, 92, 52, 0.46], [134, 162, 50, 0.44], [84, 142, 42, 0.36],
      [170, 142, 40, 0.36], [110, 106, 44, 0.42], [148, 108, 42, 0.42],
    ];
    for (const [lx, ly, lr, a] of lobes) {
      const gr = g.createRadialGradient(lx, ly, lr * 0.08, lx, ly, lr);
      gr.addColorStop(0.0, `rgba(18, 16, 15, ${a})`);
      gr.addColorStop(0.46, `rgba(28, 25, 23, ${a * 0.78})`);
      gr.addColorStop(0.76, `rgba(38, 35, 33, ${a * 0.34})`);
      gr.addColorStop(1.0, "rgba(25, 24, 23, 0.0)");
      g.fillStyle = gr;
      g.beginPath(); g.arc(lx, ly, lr, 0, Math.PI * 2); g.fill();
    }
    _smokeTex = new THREE.CanvasTexture(c);
    _smokeTex.colorSpace = THREE.SRGBColorSpace;
    return _smokeTex;
  }

  function makeScorchTex() {
    if (_scorchTex) return _scorchTex;
    const c = document.createElement("canvas"); c.width = 256; c.height = 256;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.clearRect(0, 0, 256, 256);
    const gr = g.createRadialGradient(128, 128, 14, 128, 128, 124);
    gr.addColorStop(0.0, "rgba(8, 7, 7, 0.94)");
    gr.addColorStop(0.45, "rgba(18, 15, 13, 0.84)");
    gr.addColorStop(0.75, "rgba(32, 26, 22, 0.45)");
    gr.addColorStop(1.0, "rgba(24, 20, 18, 0.0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    // Radial blast streaks
    g.strokeStyle = "rgba(10, 8, 8, 0.55)";
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.lineWidth = 3 + (i % 4) * 2;
      g.beginPath();
      g.moveTo(128 + Math.cos(a) * 20, 128 + Math.sin(a) * 20);
      g.lineTo(128 + Math.cos(a) * (95 + (i % 3) * 14), 128 + Math.sin(a) * (95 + (i % 3) * 14));
      g.stroke();
    }
    _scorchTex = new THREE.CanvasTexture(c);
    _scorchTex.colorSpace = THREE.SRGBColorSpace;
    return _scorchTex;
  }

  function ensureShared() {
    if (!_puddleGeo) {
      _puddleGeo = new THREE.PlaneGeometry(2, 2);
      _puddleGeo.rotateX(-Math.PI / 2);
      _scorchGeo = new THREE.PlaneGeometry(2, 2);
      _scorchGeo.rotateX(-Math.PI / 2);
      _chunkGeo = new THREE.DodecahedronGeometry(0.32, 0);
      _sphereGeo = new THREE.SphereGeometry(1, 20, 14);
      _ringGeo = new THREE.RingGeometry(0.72, 1.0, 36);
      _ringGeo.rotateX(-Math.PI / 2);

      _oilMat = new THREE.MeshPhongMaterial({
        map: makeOilTex(), transparent: true, opacity: 0.96,
        specular: 0x2a2a2c, shininess: 70, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      });
      _streamMat = new THREE.MeshStandardMaterial({
        color: 0x131116, roughness: 0.10, metalness: 0.35, transparent: true, opacity: 0.92,
      });
      _scorchMat = new THREE.MeshBasicMaterial({
        map: makeScorchTex(), transparent: true, opacity: 0.90, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      _charMetalMat = new THREE.MeshStandardMaterial({
        color: 0x1b1918, roughness: 0.92, metalness: 0.22,
      });
      _fieryChunkMat = new THREE.MeshBasicMaterial({ color: 0xff8a24 });
    }
  }

  /* THE FIRST PUDDLE OF A GAME COST A THIRD OF A SECOND (phone profile, 22 Dec):
     its picture was painted and sent up in the frame the first car leaked, a
     fifth of a second after a crash. Painted once play has begun instead
     (core/fxwarm.js, the declared warm sets). */
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "fuel-spill", order: 45,
    ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && CBZ.warmStandIn); },
    make: function () { ensureShared(); return [CBZ.warmStandIn(_oilMat, "nu"), CBZ.warmStandIn(petrolMat(), "nu"), CBZ.warmStandIn(_scorchMat, "nu")]; } });

  function fxParent() {
    return (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
  }

  /* ============================================================
     1. OIL / FUEL PUDDLES ON GROUND
     ============================================================ */
  function spawnOilPuddle(x, z, opts) {
    opts = opts || {};
    const parent = fxParent();
    if (!parent) return null;
    const gy = floorY(x, z, opts.y != null ? opts.y + 0.35 : undefined);
    if (isOpenWaterAt(x, z, gy)) return null;
    const rawTarget = opts.radius != null ? opts.radius : (1.55 + Math.random() * 0.85);
    const targetR = clampRadiusToSurface(x, z, gy, rawTarget);
    if (targetR < 0.22) return null;
    ensureShared();
    // Avoid stacking duplicate puddles right on top of each other
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < 0.75) {
        const grown = Math.min(3.2, Math.max(p.targetR, (opts.radius || 1.9) + 0.35));
        p.targetR = Math.max(p.r, clampRadiusToSurface(p.x, p.z, p.y - 0.018, grown));
        p.burnLife = Math.max(p.burnLife, 22);
        return p;
      }
    }
    CBZ.unseenThin(puddles, MAX_PUDDLES - 1, (p) => p.mesh, (p) => { dropGlow(p); if (p.mesh && p.mesh.parent) p.mesh.parent.remove(p.mesh); }, MAX_PUDDLES + 40);
    const mesh = new THREE.Mesh(_puddleGeo, _oilMat);
    const r0 = Math.min(targetR, opts.startR != null ? opts.startR : 0.45);
    mesh.position.set(x, gy + 0.018 + (puddles.length % 5) * 0.0015, z);
    alignToSlope(mesh, x, z, targetR, Math.random() * Math.PI * 2);
    mesh.scale.set(r0, 1, r0);
    mesh.renderOrder = 2;
    mesh.raycast = _fhNoop;
    mesh.userData.fuelPuddle = true;
    mesh.userData.decal = true;
    mesh.userData.noHit = true;
    mesh.userData.goreDecal = true;
    parent.add(mesh);
    const rec = {
      mesh: mesh, x: x, y: gy + 0.018, z: z,
      r: r0, targetR: targetR,
      lit: false, fireT: 0, burnLife: 24,
      nextSpreadT: 0, nextFlameT: 0,
      ownerCar: opts.car || null,
      ownerStation: opts.station || null,
      byPlayer: !!opts.byPlayer,
    };
    puddles.push(rec);
    if (opts.ignite) ignitePuddle(rec, !!opts.byPlayer);
    return rec;
  }

  /* ============================================================
     2. VOLUMETRIC FLAME & BLACK OIL-SMOKE PUFFS
     ============================================================ */
  function spawnPuff(x, y, z, opts) {
    const parent = fxParent();
    if (!parent) return null;
    if (flames.length >= MAX_FLAMES) {
      const old = flames.shift();
      if (old && old.spr && old.spr.parent) old.spr.parent.remove(old.spr);
      if (old && old.mat) old.mat.dispose();
    }
    opts = opts || {};
    const isSmoke = !!opts.smoke;
    const assets = CBZ.cityBlastPuffAssets ? CBZ.cityBlastPuffAssets() : null;
    const tex = isSmoke
      ? ((assets && assets.smokeB && assets.smokeB.length) ? assets.smokeB[(Math.random() * assets.smokeB.length) | 0] : makeSmokeTex())
      : (assets && assets.flame) || makeFireTex();                            // (soft: the blast's fire picture has dark flecks in it, and fifty of those are a heap of wool)
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: isSmoke ? 0x080706 : 0xff5210,
      transparent: true,
      opacity: opts.opacity != null ? opts.opacity : (isSmoke ? 0.78 : 0.88),
      depthWrite: false,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const spr = new THREE.Sprite(mat);
    const s0 = opts.s0 != null ? opts.s0 : (isSmoke ? 1.8 : 1.4);
    spr.position.set(x, y, z);
    spr.scale.set(s0, s0, 1);
    spr.renderOrder = isSmoke ? 7 : (opts.additive ? 10 : 9);
    spr.userData.fuelFx = true;
    parent.add(spr);
    const rec = {
      spr: spr, mat: mat,
      vx: opts.vx || 0, vy: opts.vy != null ? opts.vy : (isSmoke ? 4.2 : 3.2), vz: opts.vz || 0,
      drag: opts.drag != null ? opts.drag : 0.96,
      life: 0, maxLife: opts.maxLife || (isSmoke ? 3.2 : 0.85),
      s0: s0, s1: opts.s1 != null ? opts.s1 : (s0 * 2.4),
      baseOpacity: mat.opacity,
      isSmoke: isSmoke,
      hot: isSmoke ? 0 : 0.85 + Math.random() * 0.3,
      rotSpeed: (Math.random() - 0.5) * 1.6,
    };
    flames.push(rec);
    return rec;
  }

  /* PETROL BURNS ORANGE: yellow where it leaves the ground, orange, then a dark red as
     it goes out. These are linear light (0xffaa44 was meant to be orange and came
     out as sand). Laid over one another, never added: added, orange is white. */
  function fireColor(c, u, k) {
    const a = Math.min(1, u / 0.3), b = Math.max(0, (u - 0.3) / 0.7);
    c.setRGB((1.45 - 0.15 * a - 0.95 * b) * k, (0.44 - 0.25 * a - 0.155 * b) * k, (0.055 - 0.046 * a - 0.006 * b) * k);
  }
  function addScorchDecal(x, z, radius) {
    const parent = fxParent();
    if (!parent) return;
    const gy = floorY(x, z, undefined);
    if (isOpenWaterAt(x, z, gy)) return;
    const r = clampRadiusToSurface(x, z, gy, radius);
    if (r < 0.22) return;
    ensureShared();
    const m = new THREE.Mesh(_scorchGeo, _scorchMat);
    m.position.set(x, gy + 0.020, z);
    alignToSlope(m, x, z, r, Math.random() * Math.PI * 2);
    m.scale.set(r, 1, r);
    m.renderOrder = 2;
    m.raycast = _fhNoop;
    m.userData.fuelFx = true;
    m.userData.decal = true;
    m.userData.noHit = true;
    m.userData.goreDecal = true;
    parent.add(m); burnt.push(m);
    CBZ.unseenThin(burnt, 60, (q) => q.parent && q, (q) => { if (q.parent) q.parent.remove(q); });
  }
  const burnt = [];

  /* ============================================================
     3. IGNITING PUDDLES & PROPAGATING FIRE TRAILS
     ============================================================ */
  /* HOW MUCH THERE IS TO BURN: 0 a drop of a leaking car's trail, 1 a tanker's
     load. A film on the road burns knee high with hardly any smoke, for seconds.
     Every drop of a trail used to burn like a tanker: a wall of puffs 20 m high,
     half a minute long, seventeen pictures for each.
     */
  const mix = (a, b, k) => a + (b - a) * k;
  const depth = (p) => Math.max(0, Math.min(1, (p.r - 0.65) / 1.15));
  /* WHAT BURNS OFF A PUDDLE, from the one particle engine (systems/gpufx.js), with the flames it draws for every other
     fire: tongues that stand on the wet and taper, a third of a metre over a film, a metre and a half over a pool, and
     soot that starts at their tips. (Round blurred balls over one another were no flame.) */
  const tongues = () => { const g = CBZ.gpuParticles; return g && (g.on || g.gl) ? g : null; };
  let _fs = 90187; const fr = () => ((_fs = (_fs * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  function dropGlow(p) { if (p.glow) { if (p.glow.parent) p.glow.parent.remove(p.glow); p.glow.material.dispose(); p.glow = null; } }
  function burnTongues(p, dt) {
    const GP = tongues(), D = depth(p), cam = CBZ.camera && CBZ.camera.position; if (!GP || !cam) return; const d = Math.hypot(cam.x - p.x, cam.z - p.z); if (d > 160) return;
    const end = Math.min(1, Math.max(0.15, p.burnLife * 0.5)), H = mix(0.34, 1.35, D) * end, q = (CBZ.qScale ? CBZ.qScale(0.45, 1) : 1) * (CBZ.isMobileDevice ? 0.6 : 1) * (d > 60 ? 0.5 : 1);
    let want = mix(26, 60, D) * Math.min(1.6, p.r * 0.7) * q * dt; let n = Math.floor(want); if (fr() < want - n) n++;
    for (let i = 0; i < n; i++) {
      const a = fr() * 6.283, u = Math.sqrt(fr()), x = p.x + Math.cos(a) * u * p.r * 0.86, z = p.z + Math.sin(a) * u * p.r * 0.86, h = H * (1.15 - 0.6 * u) * (0.7 + fr() * 0.6);
      GP.emit("fire", { x: x, y: p.y + h * 0.16, z: z, vx: (p.x - x) * 0.35 + (fr() - 0.5) * 0.4, vy: 0.45 + h * 1.0, vz: (p.z - z) * 0.35 + (fr() - 0.5) * 0.4, buoy: 1.2 + h * 1.2, drag: 1.6, life: 0.3 + h * 0.22 + fr() * 0.14, size: h * 0.44, grow: h * 0.5, temp: 0.72 + 0.2 * D, ground: p.y });
      if (fr() < mix(0.05, 0.16, D)) GP.emit("smoke", { x: x * 0.5 + p.x * 0.5, y: p.y + h * 1.25, z: z * 0.5 + p.z * 0.5, vy: 1.5 + h, vr: 0.35, life: 2.6 + h * 1.6, size: 0.3 + h * 0.3, grow: 1.6 + h * 1.9, tone: 0.95, op: mix(0.3, 0.62, D), buoy: 3.2, drag: 0.7 });
    }
  }
  // the road round it is lit: nobody's lamp is added for it (a new light is a new program for all there is)
  let _glowMat = null, _glowTex = null;
  function groundGlow(p) {
    const parent = fxParent(); if (!parent) return null;
    if (!_glowTex) { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), G = g.createRadialGradient(32, 32, 2, 32, 32, 32); G.addColorStop(0, "rgba(255,150,60,1)"); G.addColorStop(0.35, "rgba(255,112,34,0.5)"); G.addColorStop(1, "rgba(255,80,10,0)"); g.fillStyle = G; g.fillRect(0, 0, 64, 64); _glowTex = new THREE.CanvasTexture(c); _glowTex.colorSpace = THREE.SRGBColorSpace; }
    if (!_glowMat) _glowMat = new THREE.MeshBasicMaterial({ map: _glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 });
    const m = new THREE.Mesh(_puddleGeo, _glowMat.clone()); m.position.set(p.x, p.y + 0.02, p.z); m.quaternion.copy(p.mesh.quaternion); const s = p.targetR * 1.5 + 1.6; m.scale.set(s, 1, s); m.renderOrder = 3; m.raycast = _fhNoop; m.userData.fuelFx = m.userData.decal = m.userData.noHit = m.userData.goreDecal = true; parent.add(m);
    return m;
  }
  function ignitePuddle(p, byPlayer) {
    if (!p || p.lit) return false;
    p.lit = true;
    p.fireT = 0;
    const thin = 1 - depth(p);
    if (p.targetR < 1.2) p.burnLife = Math.min(p.burnLife, 4 + p.targetR * 4);      // a film has little in it
    p.nextSpreadT = 0.14;
    p.nextFlameT = 0;
    if (byPlayer) p.byPlayer = true;
    // Ignition flash burst + whoosh
    if (tongues()) { for (let i = 0; i < 4; i++) burnTongues(p, 0.12); } else spawnPuff(p.x, p.y + 0.7 - 0.4 * thin, p.z, { s0: p.r * 1.4, s1: p.r * (2.8 - 0.9 * thin), vy: 4.5 - 3.6 * thin, maxLife: 0.45 });
    if (thin < 0.5 && !tongues()) spawnPuff(p.x, p.y + 1.2, p.z, { smoke: true, s0: p.r * 1.1, s1: p.r * 3.0, vy: 3.6, maxLife: 2.2, opacity: 0.72 });
    if (CBZ.sfx) { try { CBZ.sfx("fire"); } catch (e) {} }
    return true;
  }

  function igniteAt(x, z, radius, opts) {
    opts = opts || {};
    const r = radius || 1.2;
    let hit = 0;
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      if (!p || p.lit) continue;
      if (Math.hypot(p.x - x, p.z - z) <= p.r + r) {
        if (ignitePuddle(p, !!opts.byPlayer)) hit++;
      }
    }
    return hit;
  }

  /* ============================================================
     4. HUGE REALISTIC MULTI-STAGE BLEVE EXPLOSION COMPOSER
        (Boiling Liquid Expanding Vapor Explosion — hydrocarbon)
        Routes through the real raymarched volumetric blast shader
        (CBZ.volfx) + shared pooled blast light & physics debris
        — zero primitive spheres, flat neon rings, or cartoon cards.
     ============================================================ */
  function detonateFuelMassive(x, y, z, opts) {
    opts = opts || {};
    const parent = fxParent();
    if (!parent) return;
    ensureShared();
    const scale = opts.scale != null ? opts.scale : 1.0;   // 1.0 = Fuel Tanker, 1.38 = Full Gas Station
    const gy = floorY(x, z);
    const cy = Math.max(gy + 1.2, y != null ? y : gy + 1.6);
    const byPlayer = !!opts.byPlayer;
    const charge = Math.round(68 * scale * scale * scale);

    // 1) Engine core blast: volumetric 3-octave HEAVY hydrocarbon BLEVE shader,
    //    pooled dynamic flash light, lens glare, blast damage, glass shatter, sound & shake
    if (CBZ.cityExplosion) {
      try {
        CBZ.cityExplosion(x, z, {
          power: 2.8 * scale, radius: 12 * scale, y: cy,
          byPlayer: byPlayer, kind: "fuel", charge: charge, cause: opts.cause || "fuel explosion",
        });
      } catch (e) {}
    } else if (CBZ.cityAirstrikeExplosion) {
      try {
        CBZ.cityAirstrikeExplosion(x, z, {
          power: 2.8 * scale, radius: 12 * scale, y: cy,
          byPlayer: byPlayer, kind: "fuel", charge: charge, cause: opts.cause || "fuel explosion",
        });
      } catch (e) {}
    }
    // Extra deep shockwave punch + delayed rumble
    if (CBZ.sfx) {
      try { CBZ.sfx("explosion", { volume: 1.4, dist: 0 }); } catch (e) {}
      timers.push({ t: 0.22, fn: () => { try { CBZ.sfx("explosion", { volume: 1.15, dist: 15 }); } catch (e) {} } });
    }
    if (CBZ.shake) { try { CBZ.shake(5.2 * scale); } catch (e) {} }

    // 2) Multi-lobe turbulent volumetric hydrocarbon vapor cloud (staggered rising cap +
    //    secondary ground-level vapor pocket) — gives BLEVEs an unmistakable towering silhouette
    const V = CBZ.volfx;
    if (V && V.blast) {
      const s3 = scale * scale * scale;
      // Rising upper mushroom head (spatially separated so it sculpts a towering
      // multi-lobe silhouette with rich black soot folds rather than stacking white cores)
      try {
        V.blast(x + 2.1 * scale, cy + 6.4 * scale, z - 1.5 * scale, {
          P: 2.45 * scale, kg: 34 * s3, style: "fuel", fireSize: 1.42,
          floorY: gy, life: 6.4 * Math.sqrt(scale),
          soot: [0.026, 0.024, 0.022], dust: [0.22, 0.20, 0.18], dustOn: false, merge: false,
        });
      } catch (e) {}
      // Staggered flanking vapor pocket at +0.09s
      timers.push({
        t: 0.09,
        fn: function () {
          if (!CBZ.volfx || !CBZ.volfx.blast) return;
          try {
            CBZ.volfx.blast(x - 3.8 * scale, cy + 1.6 * scale, z + 2.8 * scale, {
              P: 2.1 * scale, kg: 22 * s3, style: "fuel", fireSize: 1.32,
              floorY: gy, life: 5.6 * Math.sqrt(scale),
              soot: [0.028, 0.026, 0.024], dust: [0.22, 0.20, 0.18], dustOn: false, merge: false,
            });
          } catch (e) {}
        },
      });
      if (V.sparks) {
        V.sparks(x, cy + 1.0, z, Math.round(75 * scale), { speed: 24 * scale, floorY: gy, life: 0.85 });
        V.sparks(x, cy + 1.6, z, Math.round(38 * scale), { ember: true, floorY: gy });
      }
      if (V.clods) {
        V.clods(x, cy + 1.0, z, Math.round(68 * scale), {
          speed: 25 * scale, size: 0.34 * Math.sqrt(scale), col: [0.09, 0.08, 0.08],
          floorY: gy, cone: 0.48, hot: 0.90,
        });
      }
    }

    // 3) Real physical charred steel fragments via unified CBZ.debris (no fake floating boxes)
    if (CBZ.debris && CBZ.debris.chips) {
      try {
        CBZ.debris.chips(x, cy + 0.8, z, {
          kind: "metal", color: 0x1b1918, count: Math.round(24 * scale),
          power: 2.1 * scale, spread: 3.4 * scale, dust: false,
        });
      } catch (e) {}
    }

    // 4) Crater scorch decal + real volumetric ground oil fires + secondary chain propagation
    addScorchDecal(x, z, 11.0 * scale);
    if (V && V.fire) {
      try {
        V.fire(x, gy + 0.1, z, { r: 2.4 * scale, h: 4.8 * scale, life: 28 });
        V.fire(x + 2.2 * scale, gy + 0.1, z - 1.4 * scale, { r: 1.5 * scale, h: 3.2 * scale, life: 24 });
        V.fire(x - 1.8 * scale, gy + 0.1, z + 1.8 * scale, { r: 1.3 * scale, h: 2.8 * scale, life: 22 });
      } catch (e) {}
    }
    persistentFires.push({ x: x, y: gy + 0.3, z: z, radius: 5.5 * scale, life: 28, nextPuffT: 0, hasVolFire: !!(V && V.fire) });
    // Ignite any nearby puddles & set off nearby tankers/gas stations!
    igniteAt(x, z, 16 * scale, { byPlayer: byPlayer });
    if (!opts.noChain) {
      const cars = CBZ.cityCars || [];
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (!c || c.dead || !c.pos || c === opts.ignoreCar) continue;
        const d = Math.hypot(c.pos.x - x, c.pos.z - z);
        if (d < 22 * scale) {
          if (c._isFuelTanker && !c._tankExploded) {
            timers.push({ t: 0.35 + d * 0.02, fn: () => detonateTanker(c, { byPlayer: byPlayer }) });
          } else if (CBZ.cityDamageCar) {
            try { CBZ.cityDamageCar(c, 160 * scale, { byPlayer: byPlayer, blast: true, fromX: x, fromZ: z }); } catch (e) {}
          }
        }
      }
      const stations = CBZ.fuelStations || [];
      for (let i = 0; i < stations.length; i++) {
        const st = stations[i];
        if (!st || st.destroyed || st.detonateQueued || st === opts.ignoreStation) continue;
        if (Math.hypot(st.x - x, st.z - z) < 28 * scale) {
          timers.push({ t: 0.45, fn: () => detonateStation(st, { byPlayer: byPlayer }) });
        }
      }
      tanksNear(x, z, 13 * scale, { byPlayer: byPlayer }, opts.ignoreTank);
    }
  }

  /* ============================================================
     4b. STORAGE TANKS AND PUMP JACKS (CBZ.fuelTanks): anything that holds
         oil and is neither a car nor a petrol station. Whoever builds one adds
           { x, z, y, r, h, hp, scale, leak, blow(byPlayer) }
         y its foot, r and h what a bullet has to hit, leak true if a hole in it
         lays a puddle, blow() what the builder does with it when it goes (hide
         it, stand the wreck). Bullets, blasts and burning puddles reach it the
         way they reach a pump. It goes once.
     ============================================================ */
  const tanks = CBZ.fuelTanks = CBZ.fuelTanks || [];
  let tankCrimeAt = -1e9;
  function detonateTank(t, opts) {
    if (!t || t.destroyed || t.detonateQueued) return false;
    t.detonateQueued = true;
    const byPlayer = !!(opts && opts.byPlayer);
    // one charge for a tank farm, not one a tank
    if (byPlayer && CBZ.cityCrime && !((CBZ.now || 0) - tankCrimeAt < 9000)) { tankCrimeAt = CBZ.now || 0; try { CBZ.cityCrime(150, { x: t.x, z: t.z, type: "bombing" }); } catch (e) {} }
    timers.push({ t: opts && opts.delay != null ? opts.delay : 0.2, fn: function () {
      if (t.destroyed) return;
      t.destroyed = true;
      if (t.blow) { try { t.blow(byPlayer); } catch (e) { if (window.console) console.error("[fuel tank]", e); } }
      detonateFuelMassive(t.x, (t.y || 0) + Math.min(3, (t.h || 4) * 0.5), t.z, { scale: t.scale || 1, byPlayer: byPlayer, cause: "fuel explosion", ignoreTank: t });
      if (CBZ.volfx && CBZ.volfx.fire) { try { CBZ.volfx.fire(t.x, (t.y || 0) + 0.3, t.z, { size: Math.min(3.6, 1.2 + (t.r || 2) * 0.35), dur: 70 }); } catch (e) {} }
      persistentFires.push({ x: t.x, y: (t.y || 0) + 1, z: t.z, radius: Math.max(2, (t.r || 2) * 0.8), life: 70, nextPuffT: 0, hasVolFire: !!(CBZ.volfx && CBZ.volfx.fire) });
    } });
    return true;
  }
  // every tank whose skin is within `reach` of a point goes, the near ones first
  function tanksNear(x, z, reach, opts, skip) {
    for (let i = 0; i < tanks.length; i++) {
      const t = tanks[i];
      if (t === skip || t.destroyed || t.detonateQueued) continue;
      if (t.holds && t.holds(x, z, opts)) continue;          // (made to stand: an ammunition bunker, city/basestores.js)
      const d = Math.hypot(t.x - x, t.z - z) - (t.r || 2);
      if (d < reach) detonateTank(t, { byPlayer: !!(opts && opts.byPlayer), delay: 0.3 + Math.max(0, d) * 0.06 });
    }
  }

  /* ============================================================
     5. FUEL TANKER LEAKS & MASSIVE TANKER DETONATION
     ============================================================ */
  function isTanker(car) {
    return !!(car && (car._isFuelTanker || car.style === "tanker" || (car.group && car.group.userData && car.group.userData.isFuelTanker)));
  }

  function punctureTanker(car, worldPt, opts) {
    if (!car || car._tankExploded || !car.group) return false;
    opts = opts || {};
    ensureShared();
    car._isFuelTanker = true;
    car._tankLeaks = car._tankLeaks || [];
    if (car._tankLeaks.length >= 3) return true;

    // Convert world impact point into tanker local frame and clamp onto the cylindrical tank wall
    car.group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(car.group.matrixWorld).invert();
    const lp = worldPt ? new THREE.Vector3(worldPt.x, worldPt.y, worldPt.z).applyMatrix4(inv)
      : new THREE.Vector3(1.08, 1.85, -1.6 + (Math.random() - 0.5) * 2.5);
    const side = lp.x >= 0 ? 1 : -1;
    lp.x = side * 1.10;
    lp.y = Math.max(1.35, Math.min(2.65, lp.y));
    lp.z = Math.max(-4.1, Math.min(0.95, lp.z));

    // Build an arcing curved oil/fuel stream mesh pouring from the puncture hole to the ground!
    const curvePts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      curvePts.push(new THREE.Vector3(
        lp.x + side * (0.25 + t * 0.92),
        Math.max(0.04, lp.y * (1 - t * t)),
        lp.z + (Math.random() - 0.5) * 0.05
      ));
    }
    const streamGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 14, 0.068, 7, false);
    const streamMesh = new THREE.Mesh(streamGeo, _streamMat);
    streamMesh.userData.fuelFx = true;
    car.group.add(streamMesh);

    const leakRec = {
      mesh: streamMesh, car: car, localPt: lp, side: side,
      life: 45, nextPuddleT: 0, lastX: 1e9, lastZ: 1e9, byPlayer: !!opts.byPlayer,
    };
    car._tankLeaks.push(leakRec);
    leakStreams.push(leakRec);

    // Immediately drop a glossy puddle right where the stream lands!
    const landLocal = new THREE.Vector3(lp.x + side * 1.15, 0.05, lp.z);
    const landW = landLocal.applyMatrix4(car.group.matrixWorld);
    spawnOilPuddle(landW.x, landW.z, { radius: 2.1, startR: 0.75, car: car, byPlayer: !!opts.byPlayer });
    return true;
  }

  function detonateTanker(car, opts) {
    if (!car || car._tankExploded || !car.pos) return false;
    opts = opts || {};
    car._tankExploded = true;
    car.dead = true;
    car.ai = false;
    car.v = 0;
    car.engineHp = 0;
    car._onFire = true;
    const x = car.pos.x, z = car.pos.z, y = car.pos.y || floorY(x, z);

    // Remove active leak streams
    if (car._tankLeaks) {
      for (const l of car._tankLeaks) {
        if (l.mesh && l.mesh.parent) l.mesh.parent.remove(l.mesh);
        l.life = 0;
      }
      car._tankLeaks.length = 0;
    }

    // Eject player if driving it
    if (car.player && CBZ.player && CBZ.player.driving && CBZ.cityExitVehicle) {
      try { CBZ.cityExitVehicle(); } catch (e) {}
    }

    // Visually char & rupture the tanker cylinder into a blackened hulk
    ensureShared();
    if (car.group) {
      car.group.traverse(function (o) {
        if (o.isMesh) o.material = _charMetalMat;
        if (o.name === "tanker_cylinder") {
          o.scale.set(1.16, 0.66, 0.96);
          o.rotation.z = 0.24;
          o.position.y -= 0.38;
        }
      });
    }

    // Fire the HUGE BLEVE explosion!
    detonateFuelMassive(x, y + 2.1, z, {
      scale: 1.08, byPlayer: !!opts.byPlayer, ignoreCar: car, cause: "fuel tanker explosion",
    });
    return true;
  }

  /* ============================================================
     6. GAS STATION PUMP PUNCTURES, CHAIN REACTION & HUGE BLEVE
     ============================================================ */
  function puncturePump(station, pump, opts) {
    if (!station || !pump || station.destroyed || pump.destroyed) return false;
    opts = opts || {};
    ensureShared();
    if (!pump.leaking) {
      pump.leaking = true;
      pump.leakT = 0;
      // Add glossy pouring fuel stream spraying out of the punctured dispenser onto the forecourt
      const parent = fxParent();
      const cs = Math.cos(station.rotY || 0), sn = Math.sin(station.rotY || 0);
      const gx = pump.x + cs * 0.95, gz = pump.z - sn * 0.95;
      const gy = floorY(gx, gz);
      const pts = [
        new THREE.Vector3(pump.x, pump.y + 1.05, pump.z),
        new THREE.Vector3(pump.x + cs * 0.55, pump.y + 0.82, pump.z - sn * 0.55),
        new THREE.Vector3(gx, gy + 0.04, gz),
      ];
      const streamGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.042, 6, false);
      const mesh = new THREE.Mesh(streamGeo, _streamMat);
      mesh.userData.fuelFx = true;
      if (parent) parent.add(mesh);
      pumpLeaks.push({ mesh: mesh, station: station, pump: pump, gx: gx, gz: gz, life: 40, nextPuddleT: 0, byPlayer: !!opts.byPlayer });
      spawnOilPuddle(gx, gz, { radius: 2.4, startR: 0.85, station: station, byPlayer: !!opts.byPlayer });
      spawnOilPuddle(pump.x - cs * 0.85, pump.z + sn * 0.85, { radius: 1.9, startR: 0.65, station: station, byPlayer: !!opts.byPlayer });
      if (CBZ.sfx) { try { CBZ.sfx("steam"); } catch (e) {} }
    }
    return true;
  }

  function detonateStation(station, opts) {
    if (!station || station.destroyed || station.detonateQueued) return false;
    opts = opts || {};
    station.detonateQueued = true;
    const byPlayer = !!opts.byPlayer;

    // Stage 1: Cascading pump-to-pump & propane-cage detonations!
    let delay = 0;
    const pumps = station.pumps || [];
    for (let i = 0; i < pumps.length; i++) {
      const pm = pumps[i];
      if (!pm || pm.destroyed) continue;
      pm.destroyed = true;
      const d = delay;
      timers.push({
        t: d,
        fn: function () {
          if (CBZ.cityExplosion) {
            try { CBZ.cityExplosion(pm.x, pm.z, { power: 2.1, radius: 9, y: pm.y + 1.2, byPlayer: byPlayer, kind: "fuel", charge: 16 }); } catch (e) {}
          }
        },
      });
      delay += 0.28;
    }
    if (station.propane && !station.propane.destroyed) {
      station.propane.destroyed = true;
      const pr = station.propane;
      timers.push({
        t: delay,
        fn: function () {
          if (CBZ.cityExplosion) {
            try { CBZ.cityExplosion(pr.x, pr.z, { power: 2.4, radius: 11, y: pr.y + 1.0, byPlayer: byPlayer, kind: "fuel", charge: 24 }); } catch (e) {}
          }
        },
      });
      delay += 0.26;
    }

    // Stage 2: THE MASSIVE UNDERGROUND STORAGE TANK BLEVE + PHYSICAL STATION COLLAPSE!
    const executeMainBlast = function () {
      if (station.destroyed) return;
      station.destroyed = true;
      if (station.lot) station.lot.demolished = true;
      ensureShared();

      // Clean up pump leak streams for this station
      for (let i = pumpLeaks.length - 1; i >= 0; i--) {
        if (pumpLeaks[i].station === station) {
          if (pumpLeaks[i].mesh && pumpLeaks[i].mesh.parent) pumpLeaks[i].mesh.parent.remove(pumpLeaks[i].mesh);
          pumpLeaks.splice(i, 1);
        }
      }

      // Visually wreck the gas station: kill lights, collapse & char canopy, shatter glass, replace pumps with smoking stumps
      const ms = station.meshes || {};
      if (ms.canopyGlow) ms.canopyGlow.visible = false;
      if (ms.pool) ms.pool.visible = false;
      if (ms.pumpsSign) ms.pumpsSign.visible = false;
      if (ms.pumps) {
        ms.pumps.visible = false;
        if (CBZ.losBlockers) {
          const li = CBZ.losBlockers.indexOf(ms.pumps);
          if (li >= 0) CBZ.losBlockers.splice(li, 1);
        }
      }
      if (ms.glass) ms.glass.visible = false;
      if (ms.canopy) {
        ms.canopy.material = _charMetalMat;
        ms.canopy.position.y -= 2.25;
        ms.canopy.rotation.x = 0.16;
        ms.canopy.rotation.z = -0.14;
        ms.canopy.updateMatrixWorld(true);
      }
      if (CBZ.losGridDirty) CBZ.losGridDirty();

      // Add charred twisted pump stumps & persistent blazing fires on every pump island!
      const parent = station.group || fxParent();
      const Vf = CBZ.volfx;
      for (let i = 0; i < pumps.length; i++) {
        const pm = pumps[i];
        const stump = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.72, 1.32), _charMetalMat);
        stump.position.set(pm.lx, (station.deckY - station.y) + 0.54, pm.lz);
        stump.rotation.set(0.18, 0.12 * (i ? -1 : 1), 0.22);
        stump.castShadow = true;
        if (parent) parent.add(stump);
        if (Vf && Vf.fire) { try { Vf.fire(pm.x, pm.y + 0.15, pm.z, { r: 1.25, h: 2.9, life: 36 }); } catch (e) {} }
        persistentFires.push({ x: pm.x, y: pm.y + 0.4, z: pm.z, radius: 2.2, life: 36, nextPuffT: 0, hasVolFire: !!(Vf && Vf.fire) });
      }
      if (station.propane) {
        if (Vf && Vf.fire) { try { Vf.fire(station.propane.x, station.propane.y + 0.1, station.propane.z, { r: 1.1, h: 2.4, life: 32 }); } catch (e) {} }
        persistentFires.push({ x: station.propane.x, y: station.propane.y + 0.2, z: station.propane.z, radius: 1.8, life: 32, nextPuffT: 0, hasVolFire: !!(Vf && Vf.fire) });
      }

      // Fire the MASSIVE Gas Station BLEVE right from the forecourt canopy center!
      const cc = station.canopyCenter || { x: station.x, z: station.z, y: station.deckY + 2 };
      detonateFuelMassive(cc.x, station.deckY + 2.0, cc.z, {
        scale: 1.38, byPlayer: byPlayer, ignoreStation: station, cause: "gas station explosion",
      });
    };

    if (opts.instant) executeMainBlast();
    else timers.push({ t: Math.max(0.15, delay), fn: executeMainBlast });
    return true;
  }

  /* ============================================================
     7. HOOK ENGINE SEAMS (cityDamageCar, bulletImpact, cityExplosion)
        Each seam is wrapped AT MOST ONCE and preserves upstream wrapper
        flags (_armoredWrapped, _modWrapped, etc.) so peer wrappers never
        ping-pong / re-wrap each other.
     ============================================================ */
  let _dmgHooked = false, _impHooked = false, _expHooked = false;
  function installHooks() {
    // A) Wrap CBZ.cityDamageCar -> Fuel Tanker punctures + huge tanker BLEVE!
    if (!_dmgHooked && typeof CBZ.cityDamageCar === "function") {
      _dmgHooked = true;
      const origDmg = CBZ.cityDamageCar;
      const wrappedDmg = function (car, amount, opts) {
        opts = opts || {};
        if (isTanker(car) && !car._tankExploded) {
          if (opts.blast || opts.direct) {
            car._tankHp = (car._tankHp == null ? 55 : car._tankHp) - (amount || 40);
            if (car._tankHp <= 0 || amount >= 45) {
              detonateTanker(car, { byPlayer: !!opts.byPlayer });
              return;
            }
          } else if (!opts.bite && !opts.crash) {
            // Bullet hit on the Fuel Tanker -> puncture the cylinder so it leaks oil!
            car._tankHp = (car._tankHp == null ? 55 : car._tankHp) - (amount || 4);
            punctureTanker(car, opts.point, { byPlayer: !!opts.byPlayer });
            if (car._tankHp <= 0) {
              detonateTanker(car, { byPlayer: !!opts.byPlayer });
              return;
            }
          }
        }
        return origDmg.apply(this, arguments);
      };
      // Preserve any upstream wrapper stamps (armored.js, modshop.js)
      Object.assign(wrappedDmg, origDmg);
      wrappedDmg._fuelHazardsWrapped = true;
      CBZ.cityDamageCar = wrappedDmg;
    }

    // B) Wrap CBZ.bulletImpact -> shooting oil puddles starts fire; shooting gas pumps punctures/blows them!
    if (!_impHooked && typeof CBZ.bulletImpact === "function") {
      _impHooked = true;
      const origImp = CBZ.bulletImpact;
      const wrappedImp = function (pos, normal, opts) {
        const res = origImp.apply(this, arguments);
        if (pos && isFinite(pos.x) && isFinite(pos.z)) {
          // 1. Did bullet hit an oil puddle on the ground? -> START FIRE!
          igniteAt(pos.x, pos.z, 0.95, { byPlayer: true });

          // ...or an oil tank, or a pump jack?
          for (let i = 0; i < tanks.length; i++) {
            const t = tanks[i];
            if (t.destroyed || t.detonateQueued || Math.hypot(pos.x - t.x, pos.z - t.z) > (t.r || 2) + 0.5 || pos.y > (t.y || 0) + (t.h || 4) + 0.6) continue;
            t.hp -= 12 * ((opts && opts.power) || 1);
            if (t.leak && (t.holes = (t.holes || 0) + 1) <= 3) { const k = ((t.r || 2) + 1.1) / Math.max(0.1, Math.hypot(pos.x - t.x, pos.z - t.z)); spawnOilPuddle(t.x + (pos.x - t.x) * k, t.z + (pos.z - t.z) * k, { radius: 1.4 + 0.5 * t.holes }); }
            if (t.hp <= 0) detonateTank(t, { byPlayer: true });
            break;
          }
          // 2. Did bullet hit a Gas Station pump dispenser or propane cage?
          const stations = CBZ.fuelStations || [];
          for (let i = 0; i < stations.length; i++) {
            const st = stations[i];
            if (!st || st.destroyed || st.detonateQueued) continue;
            if (Math.abs(pos.x - st.x) > 18 || Math.abs(pos.z - st.z) > 18) continue;
            // Check propane cage
            if (st.propane && !st.propane.destroyed && Math.hypot(pos.x - st.propane.x, pos.z - st.propane.z) < 1.85 && pos.y < st.propane.y + 1.8) {
              st.propane.hp -= 12 * ((opts && opts.power) || 1);
              if (st.propane.hp <= 0) {
                detonateStation(st, { byPlayer: true });
                break;
              }
            }
            // Check each fuel dispenser pump
            const pumps = st.pumps || [];
            for (let k = 0; k < pumps.length; k++) {
              const pm = pumps[k];
              if (!pm || pm.destroyed) continue;
              if (Math.hypot(pos.x - pm.x, pos.z - pm.z) < 1.65 && pos.y >= pm.y - 0.3 && pos.y <= pm.y + 2.4) {
                pm.hp -= 12 * ((opts && opts.power) || 1);
                puncturePump(st, pm, { byPlayer: true });
                if (pm.hp <= 0) {
                  detonateStation(st, { byPlayer: true });
                }
                break;
              }
            }
          }
        }
        return res;
      };
      Object.assign(wrappedImp, origImp);
      wrappedImp._fuelHazardsWrapped = true;
      CBZ.bulletImpact = wrappedImp;
    }

    // C) Wrap CBZ.cityExplosion -> RPGs/grenades ignite oil puddles & blow up nearby tankers / stations
    if (!_expHooked && typeof CBZ.cityExplosion === "function") {
      _expHooked = true;
      const origExp = CBZ.cityExplosion;
      const wrappedExp = function (x, z, opts) {
        const res = origExp.apply(this, arguments);
        opts = opts || {};
        if (opts.cause === "fuel explosion" || opts.cause === "fuel tanker explosion" || opts.cause === "gas station explosion") return res;
        const r = ((opts.radius || 6) * (opts.power || 1)) + 4;
        igniteAt(x, z, r, { byPlayer: !!opts.byPlayer });
        const stations = CBZ.fuelStations || [];
        for (let i = 0; i < stations.length; i++) {
          const st = stations[i];
          if (!st || st.destroyed || st.detonateQueued) continue;
          if (Math.hypot(st.x - x, st.z - z) < r + 6) {
            timers.push({ t: 0.25, fn: () => detonateStation(st, { byPlayer: !!opts.byPlayer }) });
          }
        }
        tanksNear(x, z, r * 0.6, opts);
        return res;
      };
      Object.assign(wrappedExp, origExp);
      wrappedExp._fuelHazardsWrapped = true;
      CBZ.cityExplosion = wrappedExp;
    }
  }

  /* ============================================================
     8. PER-FRAME SIMULATION TICK
     ============================================================ */
  /* WHO STANDS IN IT. A third of a second at a time: burnt by it (a hundred points of
     health are gone in six seconds) and out of it, away from its middle; whoever is
     about to stand in it steps back. A child is never burnt, it runs. The charge
     against whoever lit it is made once a body, not at every breath of the fire. */
  let burnT = 0;
  function burnPeople() {
    let on = false; for (let i = 0; i < puddles.length && !on; i++) on = puddles[i].lit; if (!on) return;
    const now = CBZ.now || 0, P = CBZ.player, PA = CBZ.city && CBZ.city.playerActor;
    // the fire this body is in or beside: { p, d }, the deepest one
    const at = function (o) { let best = null, bd = 1.6; const y = o.y || 0; for (let i = 0; i < puddles.length; i++) { const p = puddles[i]; if (!p.lit || y > p.y + 0.9 || y < p.y - 1.2) continue; const dx = o.x - p.x, dz = o.z - p.z; if (Math.abs(dx) > p.r + 1.6 || Math.abs(dz) > p.r + 1.6) continue; const d = Math.sqrt(dx * dx + dz * dz) - p.r; if (d < bd) { bd = d; best = p; } } _in.p = best; _in.d = bd; return best; };
    const one = function (a) {
      if (!a || a.dead || !a.pos || a.inCar || a.isPlayer || a._parked || !at(a.pos)) return; const p = _in.p, inside = _in.d < 0.2, kid = !!(a.child || a.isChild);
      if (inside && !kid && CBZ.cityHurtPed) { const last = (a.hp || 0) <= 5, mine = p.byPlayer && (last || a._burnBy !== p.byPlayer || now - (a._burnAt || -1e9) > 20000); a._burnBy = p.byPlayer; a._burnAt = now; CBZ.cityHurtPed(a, 5, { byPlayer: mine, attacker: mine ? PA : null, cause: "burned", force: 1 }); if (a.dead) return; }
      a.fear = Math.min(10, (a.fear || 0) + 2); a.alarmed = Math.max(a.alarmed || 0, 5);
      if (a.kind === "cop" || a.controlled || (a.ko || 0) > 0) return;                       // (a policeman has a mind of his own, a man who is down cannot)
      if (now - (a._burnRun || -1e9) > 900) { a._burnRun = now; if (CBZ.cityFleeFrom) try { CBZ.cityFleeFrom(a, p.x, p.z); } catch (e) {} }
    };
    const A = CBZ.cityPeds || [], B = CBZ.cityCops || []; for (let i = 0; i < A.length; i++) one(A[i]); for (let i = 0; i < B.length; i++) one(B[i]);
    if (P && P.pos && !P.dead && !P.driving && CBZ.cityHurtPlayer && at(P.pos) && _in.d < 0.15) CBZ.cityHurtPlayer(5, _in.p.x, _in.p.z, "burned in a petrol fire", false, null, false, { kind: "fire" });
  }
  const _in = { p: null, d: 0 };
  function tick(dt) {
    if (!dt || dt <= 0) return;
    if (dt > 0.1) dt = 0.1;
    installHooks();

    // Deferred chain-reaction timers
    for (let i = timers.length - 1; i >= 0; i--) {
      timers[i].t -= dt;
      if (timers[i].t <= 0) {
        const fn = timers[i].fn;
        timers.splice(i, 1);
        try { fn(); } catch (e) {}
      }
    }

    // Active tanker leak streams -> drop expanding oil puddles (and trails if moving!)
    for (let i = leakStreams.length - 1; i >= 0; i--) {
      const l = leakStreams[i];
      l.life -= dt;
      if (l.life <= 0 || !l.car || l.car._tankExploded || !l.car.group || !l.car.group.parent) {
        if (l.mesh && l.mesh.parent) l.mesh.parent.remove(l.mesh);
        leakStreams.splice(i, 1);
        continue;
      }
      l.nextPuddleT -= dt;
      const landW = new THREE.Vector3(l.localPt.x + l.side * 1.15, 0.05, l.localPt.z).applyMatrix4(l.car.group.matrixWorld);
      const moved = Math.hypot(landW.x - l.lastX, landW.z - l.lastZ);
      if (l.nextPuddleT <= 0 || moved > 1.35) {
        l.nextPuddleT = 0.42;
        l.lastX = landW.x; l.lastZ = landW.z;
        spawnOilPuddle(landW.x + (Math.random() - 0.5) * 0.35, landW.z + (Math.random() - 0.5) * 0.35, {
          radius: 1.7 + Math.random() * 0.65, startR: 0.55, car: l.car, byPlayer: l.byPlayer,
        });
      }
    }

    // Active gas pump leaks -> spread puddles across forecourt
    for (let i = pumpLeaks.length - 1; i >= 0; i--) {
      const pl = pumpLeaks[i];
      pl.life -= dt;
      if (pl.life <= 0 || !pl.station || pl.station.destroyed) {
        if (pl.mesh && pl.mesh.parent) pl.mesh.parent.remove(pl.mesh);
        pumpLeaks.splice(i, 1);
        continue;
      }
      pl.nextPuddleT -= dt;
      if (pl.nextPuddleT <= 0) {
        pl.nextPuddleT = 0.85;
        const a = Math.random() * Math.PI * 2, d = 0.6 + Math.random() * 2.4;
        spawnOilPuddle(pl.gx + Math.cos(a) * d, pl.gz + Math.sin(a) * d, {
          radius: 1.85 + Math.random() * 0.65, station: pl.station, byPlayer: pl.byPlayer,
        });
      }
    }

    if ((burnT -= dt) <= 0) { burnT = 0.3; burnPeople(); }

    // Oil puddles: expand, burn, propagate fire trails, and detonate tankers / stations when flames arrive!
    for (let i = puddles.length - 1; i >= 0; i--) {
      const p = puddles[i];
      if (!p.mesh || !p.mesh.parent) { dropGlow(p); puddles.splice(i, 1); continue; }
      if (p.r < p.targetR) {
        p.r = Math.min(p.targetR, p.r + dt * 0.72);
        p.mesh.scale.set(p.r, 1, p.r);
      }
      if (!p.lit) continue;

      p.fireT += dt;
      p.burnLife -= dt;
      p.nextFlameT -= dt;
      p.nextSpreadT -= dt;

      // Spawn roaring orange oil flames + dark black soot smoke
      if (CBZ.fireNear) CBZ.fireNear(p.x, p.y + 0.55, p.z, Math.min(1, p.fireT * 2) * Math.min(1, Math.max(0, p.burnLife) * 0.5) * (0.9 + p.r * 0.8) * (0.45 + 0.75 * (CBZ.nightAmount || 0)));
      if (!p.glow) p.glow = groundGlow(p); if (p.glow) { const f = 0.75 + 0.16 * Math.sin(p.fireT * 13.1 + p.x) + 0.12 * Math.sin(p.fireT * 23.7 + p.z), k = Math.min(1, p.fireT * 3) * Math.min(1, Math.max(0, p.burnLife) * 0.6); p.glow.material.opacity = (0.16 + 0.42 * (CBZ.nightAmount || 0)) * f * k; }
      if (p.nextFlameT <= 0 && tongues()) {
        p.nextFlameT = 0.05; burnTongues(p, 0.05);
      } else if (p.nextFlameT <= 0) {
        const D = depth(p), R = Math.random;
        p.nextFlameT = mix(0.15, 0.06, D) + Math.random() * mix(0.06, 0.03, D);
        let fx = p.x, fz = p.z;
        // tongues all over it, tall in the middle and short at the rim
        for (let k = Math.round(mix(1, 4 * (CBZ.qScale ? CBZ.qScale(0.5, 1) : 1), D)); k > 0; k--) {
          const a = R() * Math.PI * 2, q = Math.sqrt(R()), d = q * p.r * 0.86, tall = 1 - 0.55 * q * D; fx = p.x + Math.cos(a) * d; fz = p.z + Math.sin(a) * d;
          spawnPuff(fx, p.y + mix(0.2, 0.32, D), fz, {
            s0: mix(0.6, 1.4, D), s1: mix(0.55, 0.85, D),                                       // (broad at its foot, a tongue at its top)
            vx: (R() - 0.5) * mix(0.3, 0.7, D) - (fx - p.x) * 0.35, vy: (mix(0.9, 2.5, D) + R() * mix(0.6, 1.8, D)) * tall, vz: (R() - 0.5) * mix(0.3, 0.7, D) - (fz - p.z) * 0.35,
            maxLife: mix(0.36, 0.50, D) + R() * mix(0.22, 0.38, D), opacity: mix(0.9, 0.95, D),
          });
        }
        if (R() < mix(0.10, 0.45, D)) {
          spawnPuff(fx, p.y + mix(0.6, 2.3, D), fz, {
            smoke: true, s0: mix(0.45, 1.2 + p.r * 0.4, D), s1: mix(1.3, 3.4 + p.r * 0.9, D),
            vy: mix(0.8, 3.6, D) + R() * mix(0.4, 2.0, D), maxLife: mix(0.9, 2.2, D) + R() * mix(0.4, 1.4, D), opacity: mix(0.28, 0.78, D),
          });
        }
      }

      // Propagate fire trail to neighboring oil puddles + back into leaking tankers & gas pumps!
      if (p.nextSpreadT <= 0) {
        p.nextSpreadT = 0.14;
        for (let j = 0; j < puddles.length; j++) {
          const q = puddles[j];
          if (q === p || q.lit) continue;
          if (Math.hypot(q.x - p.x, q.z - p.z) <= p.r + q.r + 1.45) {
            ignitePuddle(q, p.byPlayer);
          }
        }
        // Check if fire reached any Fuel Tanker!
        const cars = CBZ.cityCars || [];
        for (let k = 0; k < cars.length; k++) {
          const c = cars[k];
          if (!c || c._tankExploded || !c.pos || !isTanker(c)) continue;
          const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
          const hasLeak = c._tankLeaks && c._tankLeaks.length > 0;
          if (d < (hasLeak ? 5.8 : 4.2)) {
            if (!c._tankFuse) {
              c._tankFuse = true;
              // Fire licks up the leak stream for 0.45 s then MASSIVE BLEVE!
              spawnPuff(c.pos.x, (c.pos.y || 0) + 2.2, c.pos.z, { s0: 3.0, s1: 6.5, vy: 6.0, maxLife: 0.65 });
              timers.push({ t: 0.45, fn: () => detonateTanker(c, { byPlayer: p.byPlayer }) });
            }
          }
        }
        tanksNear(p.x, p.z, p.r + 0.8, { byPlayer: p.byPlayer, radius: 2 });
        // Check if fire reached any Gas Station pump or propane cage!
        const stations = CBZ.fuelStations || [];
        for (let s = 0; s < stations.length; s++) {
          const st = stations[s];
          if (!st || st.destroyed || st.detonateQueued) continue;
          const pumps = st.pumps || [];
          for (let k = 0; k < pumps.length; k++) {
            const pm = pumps[k];
            if (pm && !pm.destroyed && Math.hypot(pm.x - p.x, pm.z - p.z) < p.r + 2.6) {
              detonateStation(st, { byPlayer: p.byPlayer });
              break;
            }
          }
          if (!st.detonateQueued && st.propane && !st.propane.destroyed && Math.hypot(st.propane.x - p.x, st.propane.z - p.z) < p.r + 2.6) {
            detonateStation(st, { byPlayer: p.byPlayer });
          }
        }
      }

      if (p.burnLife <= 0) {
        addScorchDecal(p.x, p.z, p.r * 1.15);
        if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
        dropGlow(p); puddles.splice(i, 1);
      }
    }

    // Persistent aftermath fires on blown tankers & gas stations
    for (let i = persistentFires.length - 1; i >= 0; i--) {
      const f = persistentFires[i];
      f.life -= dt;
      f.nextPuffT -= dt;
      if (f.nextPuffT <= 0) {
        f.nextPuffT = f.hasVolFire ? (0.24 + Math.random() * 0.14) : (0.14 + Math.random() * 0.08);
        const a = Math.random() * Math.PI * 2, d = Math.random() * f.radius * 0.65;
        const fx = f.x + Math.cos(a) * d, fz = f.z + Math.sin(a) * d;
        if (!f.hasVolFire) {
          spawnPuff(fx, f.y + 0.65, fz, {
            s0: 1.2 + f.radius * 0.35, s1: 2.5 + f.radius * 0.65,
            vy: 3.4 + Math.random() * 2.0, maxLife: 0.65 + Math.random() * 0.35, opacity: 0.82,
          });
        }
        if (Math.random() < 0.72) {
          spawnPuff(fx, f.y + 2.0, fz, {
            smoke: true, s0: 1.8 + f.radius * 0.42, s1: 5.5 + f.radius * 1.0,
            vx: (Math.random() - 0.5) * 1.2, vy: 4.5 + Math.random() * 2.5, vz: (Math.random() - 0.5) * 1.2,
            maxLife: 4.5 + Math.random() * 2.8, opacity: 0.70,
          });
        }
      }
      if (f.life <= 0) persistentFires.splice(i, 1);
    }

    // Update volumetric flames & smoke sprites
    for (let i = flames.length - 1; i >= 0; i--) {
      const f = flames[i];
      f.life += dt;
      const u = f.life / f.maxLife;
      if (u >= 1 || !f.spr || !f.spr.parent) {
        if (f.spr && f.spr.parent) f.spr.parent.remove(f.spr);
        if (f.mat) f.mat.dispose();
        flames.splice(i, 1);
        continue;
      }
      f.vx *= Math.pow(f.drag, dt * 60);
      f.vz *= Math.pow(f.drag, dt * 60);
      f.spr.position.x += f.vx * dt;
      f.spr.position.y += f.vy * dt;
      f.spr.position.z += f.vz * dt;
      const s = f.s0 + (f.s1 - f.s0) * Math.pow(u, 0.72);
      f.spr.scale.set(s, s, 1);
      if (f.hot) fireColor(f.mat.color, u, f.hot);
      f.mat.rotation += f.rotSpeed * dt;
      f.mat.opacity = f.baseOpacity * (u < 0.15 ? u / 0.15 : Math.pow(1 - (u - 0.15) / 0.85, 1.35));
    }

    // Update thermal flash lights & spheres
    for (let i = flashes.length - 1; i >= 0; i--) {
      const fl = flashes[i];
      fl.life += dt;
      const u = fl.life / fl.maxLife;
      if (u >= 1) {
        if (fl.light && fl.light.parent) fl.light.parent.remove(fl.light);
        if (fl.sphere && fl.sphere.parent) fl.sphere.parent.remove(fl.sphere);
        if (fl.mat) fl.mat.dispose();
        flashes.splice(i, 1);
        continue;
      }
      fl.light.intensity = fl.maxInt * Math.pow(1 - u, 2.2);
      const su = Math.min(1, u * 6.5);
      fl.sphere.scale.setScalar(1.8 + fl.r1 * su);
      fl.mat.opacity = Math.max(0, 0.82 * Math.pow(1 - su, 1.5));
      fl.sphere.visible = su < 0.99;
    }

    // Update Mach shockwave domes
    for (let i = domes.length - 1; i >= 0; i--) {
      const d = domes[i];
      d.life += dt;
      const u = d.life / d.maxLife;
      if (u >= 1) {
        if (d.mesh && d.mesh.parent) d.mesh.parent.remove(d.mesh);
        if (d.mat) d.mat.dispose();
        domes.splice(i, 1);
        continue;
      }
      const r = d.r0 + (d.r1 - d.r0) * Math.pow(u, 0.55);
      d.mesh.scale.set(r, r * 0.72, r);
      d.mat.opacity = 0.18 * Math.pow(1 - u, 1.7);
    }

    // Update ground pressure rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life += dt;
      const u = r.life / r.maxLife;
      if (u >= 1) {
        if (r.mesh && r.mesh.parent) r.mesh.parent.remove(r.mesh);
        if (r.mat) r.mat.dispose();
        rings.splice(i, 1);
        continue;
      }
      const rad = r.r0 + (r.r1 - r.r0) * Math.pow(u, 0.58);
      r.mesh.scale.setScalar(rad);
      r.mat.opacity = 0.72 * Math.pow(1 - u, 1.6);
    }

    // Update flying debris chunks
    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i];
      c.life += dt;
      if (c.life >= c.maxLife || !c.mesh || !c.mesh.parent) {
        if (c.mesh && c.mesh.parent) c.mesh.parent.remove(c.mesh);
        chunks.splice(i, 1);
        continue;
      }
      c.vy -= 18.5 * dt;
      c.mesh.position.x += c.vx * dt;
      c.mesh.position.y += c.vy * dt;
      c.mesh.position.z += c.vz * dt;
      c.mesh.rotation.x += c.rx * dt;
      c.mesh.rotation.y += c.ry * dt;
      c.mesh.rotation.z += c.rz * dt;
      const gy = floorY(c.mesh.position.x, c.mesh.position.z);
      if (c.mesh.position.y < gy + 0.2) {
        c.mesh.position.y = gy + 0.2;
        c.vy = -c.vy * 0.35;
        c.vx *= 0.65; c.vz *= 0.65;
        c.rx *= 0.6; c.ry *= 0.6; c.rz *= 0.6;
      }
      c.nextSmokeT -= dt;
      if (c.fiery && c.nextSmokeT <= 0 && c.life < 2.2) {
        c.nextSmokeT = 0.08;
        spawnPuff(c.mesh.position.x, c.mesh.position.y, c.mesh.position.z, {
          smoke: true, s0: 0.65, s1: 2.1, vy: 1.5, maxLife: 0.9, opacity: 0.65,
        });
      }
    }
  }

  if (CBZ.onUpdate) {
    CBZ.onUpdate(42.6, tick);
  }
  installHooks();

  function clearFx() {
    timers.length = 0;
    persistentFires.length = 0;
    for (const p of puddles) if (p.mesh && p.mesh.parent) p.mesh.parent.remove(p.mesh);
    puddles.forEach(dropGlow); puddles.length = 0;
    for (const l of leakStreams) { if (l.mesh && l.mesh.parent) l.mesh.parent.remove(l.mesh); if (l.car && l.car._tankLeaks) l.car._tankLeaks.length = 0; }
    leakStreams.length = 0;
    for (const pl of pumpLeaks) if (pl.mesh && pl.mesh.parent) pl.mesh.parent.remove(pl.mesh);
    pumpLeaks.length = 0;
    for (const f of flames) { if (f.spr && f.spr.parent) f.spr.parent.remove(f.spr); if (f.mat) f.mat.dispose(); }
    flames.length = 0;
    for (const d of domes) { if (d.mesh && d.mesh.parent) d.mesh.parent.remove(d.mesh); if (d.mat) d.mat.dispose(); }
    domes.length = 0;
    for (const r of rings) { if (r.mesh && r.mesh.parent) r.mesh.parent.remove(r.mesh); if (r.mat) r.mat.dispose(); }
    rings.length = 0;
    for (const c of chunks) if (c.mesh && c.mesh.parent) c.mesh.parent.remove(c.mesh);
    chunks.length = 0;
    for (const fl of flashes) { if (fl.light && fl.light.parent) fl.light.parent.remove(fl.light); if (fl.sphere && fl.sphere.parent) fl.sphere.parent.remove(fl.sphere); if (fl.mat) fl.mat.dispose(); }
    flashes.length = 0;
  }

  CBZ.fuelHazards = {
    spawnOilPuddle: spawnOilPuddle,
    igniteAt: igniteAt,
    punctureTanker: punctureTanker,
    puncturePump: puncturePump,
    detonateTanker: detonateTanker,
    detonateStation: detonateStation,
    detonateFuelMassive: detonateFuelMassive,
    detonateTank: detonateTank,
    clearFx: clearFx,
    puddles: puddles,
    petrolMat: petrolMat,
    step: tick,
  };
})();
