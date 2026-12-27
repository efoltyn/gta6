/* ============================================================
   world/isles_weather.js — WEATHER YOU SEE COMING, AND THE AIR'S OWN MARKS.

   The Isles lie in the trades: the wind comes out of the east-northeast all
   day and freshens in the afternoon, and the sea it raises is the shared
   sea's (world/water_spec.js reads the one wind). Out of it come:

     SQUALLS   a line two kilometres wide that walks down the wind at eleven
               metres a second. You see the towers and the grey curtain under
               them from six kilometres off, and whether it will miss you.
               The gust gets to you before the rain does; then the islands
               go, the sea goes white, and ten minutes later it is behind
               you. Lightning in it, and the thunder as late as it is far.
     FOG       some dawns a bank lies on the water between two islands until
               the sun burns it off. From outside it is a low white wall.
     SMOKE     stacks, funnels and the volcano: every plume leans down the
               same wind, and shows it to you from another island.

   All of it is billboards in ONE instanced draw, sorted by distance. The
   rain, the dark and the wind where you ARE go through CBZ.weatherDrive and
   CBZ.survEnv like any other weather; world/archipelago.js asks `air` for
   the haze.

     CBZ.islesWeather.at(x, z)      {rain, gust, fog} 0..1 there
     CBZ.islesWeather.air           {near, far, L}: the haze round you
     CBZ.islesWeather.murk          0..1, how little you can see
     CBZ.islesWeather.squall()      the live line, or null
     CBZ.islesWeather.call(d, off)  send one now (tools, tests)
     CBZ.isleSmoke(fn)              a moving source: fn(out) -> x,y,z,vx,vz,size
     CBZ.isleSmokePuff(x,y,z, vx,vy,vz, n)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE, MODE = "archipelago", TAU = Math.PI * 2;
  const PHONE = CBZ.deviceClass === "phone";
  const MAX = PHONE ? 130 : 300;
  const live = function () { return CBZ.game && CBZ.game.mode === MODE; };
  const smooth = function (a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const h1 = function (a, b) { return CBZ.hash01 ? CBZ.hash01(a, b, 0x5a11) : 0.5; };
  const secs = function () { return (CBZ.dayTime ? CBZ.dayTime() : 0) * (CBZ.dayCycleSeconds ? CBZ.dayCycleSeconds() : 2880); };

  /* ---- THE TRADE WIND ----------------------------------------------------- */
  const W = { x: -0.93, z: 0.37, sp: 6, sx: -0.93, sz: 0.37, ss: 6 };
  function trade(out) {
    const s = secs(), hr = ((CBZ.dayTime ? CBZ.dayTime() : 0) * 24 + 6) % 24;
    const a = 2.762 + 0.20 * Math.sin(s / 1370) + 0.09 * Math.sin(s / 310 + 2);      // bearing it blows TO: west-southwest
    out.x = Math.cos(a); out.z = Math.sin(a);
    out.sp = 4.2 + 2.6 * smooth(9, 15, hr) * (1 - smooth(17, 23, hr)) + 0.7 * Math.sin(s / 170) + 0.4 * Math.sin(s / 43);
    return out;
  }

  /* ---- THE SQUALL LINE ---------------------------------------------------- */
  const SPEED = 11, HALF = 1150, DEEP = 330, BASE = 330;
  let Q = null, nextQ = 240, nth = 0, flash = 0, boltT = 6, thunder = [];
  function call(dist, off) {
    const P = CBZ.player && CBZ.player.pos; if (!P) return null; const w = trade({});
    nth++;
    Q = { x: P.x - w.x * dist - w.z * off, z: P.z - w.z * dist + w.x * off, ux: w.x, uz: w.z, t: 0, life: (dist + 5200) / SPEED, k: 0, n: nth, hard: 0.7 + 0.3 * h1(nth, 5) };
    return Q;
  }
  function at(x, z) {
    const o = { rain: 0, gust: 0, fog: 0, d: 1e9 };
    if (Q) {
      const dx = x - Q.x, dz = z - Q.z, a = dx * Q.ux + dz * Q.uz, b = -dx * Q.uz + dz * Q.ux;
      const side = 1 - smooth(HALF * 0.8, HALF * 1.25, Math.abs(b));
      o.rain = Q.k * Q.hard * side * (1 - smooth(DEEP * 0.75, DEEP * 1.35, Math.abs(a)));
      o.gust = Q.k * Q.hard * (1 - smooth(HALF, HALF * 1.6, Math.abs(b))) * smooth(-900, -DEEP, a) * (1 - smooth(DEEP + 260, DEEP + 760, a));
      o.d = Math.max(Math.abs(a) - DEEP, Math.abs(b) - HALF, 0); o.a = a;
    }
    const F = bank();
    if (F && F.k > 0.01) o.fog = F.k * (1 - smooth(F.r * 0.72, F.r * 1.05, Math.hypot(x - F.x, z - F.z)));
    return o;
  }

  /* ---- THE DAWN FOG: one bank a day, two days in three --------------------- */
  const _F = { x: 0, z: 0, r: 0, k: 0, day: -1 };
  function bank() {
    const T = CBZ.dayTime ? CBZ.dayTime() : 0, day = Math.floor(T + 0.25), hr = (T * 24 + 6) % 24;
    _F.k = h1(day, 71) < 0.67 ? smooth(4.2, 5.8, hr) * (1 - smooth(8.2, 9.7, hr)) : 0;
    if (_F.k > 0 && _F.day !== day) {
      const I = CBZ.archipelago ? CBZ.archipelago.isles() : []; if (I.length < 2) return null;
      // it lies across one of the ways out of the first island
      const j = 1 + Math.floor(h1(day, 72) * (I.length - 1)), f = 0.24 + 0.14 * h1(day, 73); _F.day = day; _F.x = I[0].x + (I[j].x - I[0].x) * f; _F.z = I[0].z + (I[j].z - I[0].z) * f; _F.r = 1150 + 500 * h1(day, 74);
    }
    return _F.day === day ? _F : null;
  }

  /* ---- THE BILLBOARDS ------------------------------------------------------ */
  let mesh = null, aP, aS, aC;
  const rows = []; for (let i = 0; i < MAX; i++) rows.push({ d: 0, x: 0, y: 0, z: 0, k: 0, w: 1, h: 1, s: 0, a: 0, r: 0, g: 0, b: 0, sh: 0 }); let nr = 0;
  function put(kind, x, y, z, w, h, seed, a, r, g, b, shear) { if (nr >= MAX || a < 0.004) return; const o = rows[nr++]; o.k = kind; o.x = x; o.y = y; o.z = z; o.w = w; o.h = h; o.s = seed; o.a = a; o.r = r; o.g = g; o.b = b; o.sh = shear || 0; const c = CBZ.camera.position; o.d = (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) + (z - c.z) * (z - c.z); }
  const U = { uFog: { value: new THREE.Color() }, uL: { value: 9000 }, uLight: { value: new THREE.Color(1, 1, 1) }, uFlash: { value: 0 }, uFlashAt: { value: new THREE.Vector3() }, uT: { value: 0 } };
  function build() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    aP = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); aS = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); aC = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); for (const a of [aP, aS, aC]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aP", aP); g.setAttribute("aS", aS); g.setAttribute("aC", aC); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, fog: false, toneMapped: true,
      vertexShader: "attribute vec4 aP, aS, aC; uniform vec3 uFlashAt; uniform float uFlash; varying vec2 vQ; varying vec4 vC; varying vec3 vK; varying float vD, vF;\n#include <common>\n#include <logdepthbuf_pars_vertex>\nvoid main(){ vQ = position.xy; vC = vec4(aC.rgb, aS.w); vK = vec3(aP.w, aS.z, aS.y / max(1.0, aS.x)); vec3 c = aP.xyz; vec3 toC = cameraPosition - c; vec3 R, Up; if (aP.w > 0.5 && aP.w < 1.5) { vec2 f = normalize(toC.xz + vec2(1e-3)); R = vec3(f.y, 0.0, -f.x); Up = vec3(0.0, 1.0, 0.0); } else { R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); Up = aP.w > 2.5 ? vec3(0.0, 1.0, 0.0) : vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); } vec3 p = c + R * position.x * aS.x + Up * position.y * aS.y; if (aP.w > 0.5 && aP.w < 1.5) p += R * aC.w * (position.y - 1.0) * aS.y; vec4 mv = viewMatrix * vec4(p, 1.0); vD = length(mv.xyz); vec2 fa = (c.xz - uFlashAt.xz) / 420.0; vF = aP.w < 1.5 ? uFlash * exp(-dot(fa, fa)) : 0.0; gl_Position = projectionMatrix * mv;\n#include <logdepthbuf_vertex>\n}",
      fragmentShader: "uniform vec3 uFog, uLight; uniform float uL, uT; varying vec2 vQ; varying vec4 vC; varying vec3 vK; varying float vD, vF;\n#include <common>\n#include <logdepthbuf_pars_fragment>\nfloat h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }\nvoid main(){\n#include <logdepthbuf_fragment>\nfloat a; vec3 c = vC.rgb; vec2 q = vQ;\nif (vK.x > 0.5 && vK.x < 1.5) { float s = n(vec2(q.x * 26.0 + vK.y, q.y * 0.7 + uT * 0.9)) * 0.6 + n(vec2(q.x * 7.0 - vK.y, q.y * 0.4 + uT * 0.35)) * 0.6; a = (1.0 - smoothstep(0.35, 1.0, abs(q.x))) * smoothstep(-1.02, -0.86, q.y) * mix(0.62, 1.0, smoothstep(-0.8, 0.9, q.y)) * (0.35 + 0.75 * s) * (1.0 - smoothstep(0.86, 1.0, q.y)); c *= 0.82 + 0.3 * s; }\nelse { vec2 o = q * (vK.x > 2.5 ? vec2(2.4, 1.3) : vec2(1.7)) + vK.y; float f = n(o * 1.4) * 0.55 + n(o * 3.1 + 4.0) * 0.3 + n(o * 6.7 + 9.0) * 0.15; float r = length(q); a = 1.0 - smoothstep(0.38, 1.0, r + (f - 0.5) * 0.85); if (vK.x > 2.5) a *= smoothstep(-1.0, -0.3, q.y); float up = clamp(q.y * 0.5 + 0.5 + (f - 0.5) * 0.7, 0.0, 1.0); c *= mix(0.72, 1.28, up); }\na *= vC.a; if (a < 0.004) discard; c *= uLight; c += vec3(0.62, 0.68, 0.85) * vF * (vK.x < 0.5 ? 1.0 : 0.35); float fg = 1.0 - exp(-vD / uL); gl_FragColor = vec4(mix(c, uFog, fg), a * smoothstep(0.0, 60.0, vD));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" });
    m.name = "isles-air"; mesh = new THREE.Mesh(g, m); mesh.name = "isles-air"; mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.userData.dynamic = true;
  }

  /* ---- SMOKE --------------------------------------------------------------- */
  const movers = [], puffs = []; let still = null, stillN = -1;
  CBZ.isleSmoke = function (fn) { const h = { fn: fn, drop: function () { const i = movers.indexOf(h); if (i >= 0) movers.splice(i, 1); } }; movers.push(h); return h; };
  CBZ.isleSmokePuff = function (x, y, z, vx, vy, vz, n) { if (!live()) return; for (let i = 0; i < (n || 6) && puffs.length < (PHONE ? 14 : 36); i++) { const f = (i + 0.5) / (n || 6); puffs.push({ x: x + vx * f * 0.35, y: y, z: z + vz * f * 0.35, vx: vx * f, vy: vy + 0.5 * Math.random(), vz: vz * f, t: 0, L: 5 + 4 * Math.random(), s: Math.random() * 40, r: 0.6 + 0.8 * f }); } };
  function sources() {
    const I = CBZ.archipelago ? CBZ.archipelago.isles() : []; let n = 0; for (const i of I) if (i.terrain) n++;
    if (still && stillN === n) return still; still = []; stillN = n;
    if (CBZ.islandLandmarks) for (const i of I) if (i.terrain) for (const s of CBZ.islandLandmarks.smoke(i.terrain)) still.push(s);
    return still;
  }
  function plume(x, y, z, vx, vz, size, kind, t) {
    const c = CBZ.camera.position, d = Math.hypot(x - c.x, z - c.z); if (d > 14000) return;
    const N = PHONE ? 7 : d > 5000 ? 9 : 14, T = kind === "steam" ? 95 : 64, steam = kind === "steam", g = steam ? 0.72 : kind === "funnel" ? 0.20 : 0.30;
    for (let i = 0; i < N; i++) {
      const u = ((t / T + i / N + x * 0.013) % 1 + 1) % 1, age = u * T, w = Math.min(1, age / 9);
      const px = x + (W.sx * W.ss * 0.85 * w - vx) * age, pz = z + (W.sz * W.ss * 0.85 * w - vz) * age, py = y + size * (steam ? 34 : 20) * (1 - Math.exp(-age / 14)) + age * 0.25;
      const r = size * (1.6 + (steam ? 26 : 17) * Math.pow(u, 0.62)), wob = Math.sin(i * 2.4 + t * 0.05) * r * 0.25;
      put(0, px + wob, py, pz - wob, r, r * 0.8, i * 3.7 + x * 0.1, (steam ? 0.5 : 0.62) * smooth(0, 0.03, u) * Math.pow(1 - u, 1.3), g, g, g * 1.03);
    }
  }

  /* ---- EVERY FRAME ---------------------------------------------------------- */
  const S = { murk: 0, air: { near: 420, far: 5600, L: 25000 }, here: { rain: 0, gust: 0, fog: 0 } };
  const _t = { x: 0, z: 0, sp: 0 }, _c = new THREE.Color(), _d = new THREE.Color();
  let kr = 0, kg = 0, kf = 0, horn = 0;
  function reset() { Q = null; nextQ = 200; flash = 0; thunder.length = 0; puffs.length = 0; kr = kg = kf = 0; S.murk = 0; S.air.near = 420; S.air.far = 5600; S.air.L = 25000; still = null; }
  function tick(dt) {
    const P = CBZ.player && CBZ.player.pos; if (!P) return;
    // the line is born upwind of where you are and walks its own road
    if (Q) { Q.t += dt; Q.x += Q.ux * SPEED * dt; Q.z += Q.uz * SPEED * dt; Q.k = smooth(0, 70, Q.t) * (1 - smooth(Q.life - 130, Q.life, Q.t)); if (Q.t > Q.life) { Q = null; nextQ = 380 + 420 * h1(nth, 9); } }
    else if ((nextQ -= dt) <= 0) call(6200, (h1(nth + 1, 3) - 0.5) * 3800);
    const h = at(P.x, P.z), e = 1 - Math.exp(-dt / 5); kr += (h.rain - kr) * e; kg += (h.gust - kg) * (1 - Math.exp(-dt / 3)); kf += (h.fog - kf) * (1 - Math.exp(-dt / 7));
    S.here.rain = kr; S.here.gust = kg; S.here.fog = kf;
    trade(_t); const sp = _t.sp + kg * 11 + (kg > 0.05 ? kg * 2.2 * Math.sin((CBZ.now || 0) / 1000 * 1.1) : 0); let wx = _t.x, wz = _t.z; if (Q && kg > 0) { wx += (Q.ux - wx) * kg; wz += (Q.uz - wz) * kg; }
    W.x = wx; W.z = wz; W.sp = sp; const s1 = 1 - Math.exp(-dt / 30); W.sx += (wx - W.sx) * s1; W.sz += (wz - W.sz) * s1; W.ss += (sp - W.ss) * s1;
    const over = Q ? Q.k * (1 - smooth(300, 1500, h.d)) : 0;
    if (CBZ.weatherDrive) CBZ.weatherDrive({ rain: kr, wind: sp, windDir: { x: wx, z: wz }, fog: Math.min(0.8, kr * 0.55), deck: Math.max(over * 0.95, kf * 0.25), clear: kr < 0.03 && over < 0.03 ? 0.6 : 0, lightning: 0, snow: 0 }, 0.7);
    // the light under it, and what you can still see
    const E = CBZ.survEnv, C = CBZ.SURV_CLEAR_SKY, dk = Math.max(kr, over * 0.55);
    if (E && C) { E.sunInt = C.sunInt * (1 - 0.72 * dk) * (1 - 0.35 * kf); E.hemiInt = C.hemiInt * (1 - 0.22 * dk); E.fog = _c.setHex(C.fog).lerp(_d.setHex(0x66727c), dk * 0.85).lerp(_d.setHex(0xc9d2d6), kf * 0.8).getHex(); E.hemiColor = _c.setHex(C.hemiColor).lerp(_d.setHex(0xa9b6c2), dk * 0.8).getHex(); }
    S.murk = Math.max(Math.min(1, kr * 1.05), kf);
    const vis = Math.exp(Math.log(5600) + (Math.log(620) - Math.log(5600)) * Math.min(1, kr * 1.1)), vf = Math.exp(Math.log(vis) + (Math.log(150) - Math.log(vis)) * kf);
    S.air.far = Math.min(vis, vf); S.air.near = 420 * S.air.far / 5600; S.air.L = 25000 * Math.pow(S.air.far / 5600, 2.4) + 60;
    // the bolts in it: seen at once, heard when the sound has crossed the water
    flash = Math.max(0, flash - dt * 5.5);
    if (Q && Q.k > 0.5 && (boltT -= dt) <= 0) {
      boltT = 5 + Math.random() * 13; flash = 1; const b = (Math.random() - 0.5) * 2 * HALF, x = Q.x - Q.uz * b, z = Q.z + Q.ux * b, dd = Math.hypot(x - P.x, z - P.z); U.uFlashAt.value.set(x, BASE, z);
      if (dd < 1400 && CBZ.weatherStrobe) CBZ.weatherStrobe(1.6 * (1 - dd / 1800), 0.14);
      if (dd < 7000) thunder.push({ t: dd / 340, v: Math.min(1, 700 / (dd + 300)), x: x, z: z });
    }
    for (let i = thunder.length - 1; i >= 0; i--) if ((thunder[i].t -= dt) <= 0) { const q = thunder.splice(i, 1)[0]; if (CBZ.sfx) { try { CBZ.sfx("thunder", { volume: q.v }); } catch (er) {} } }
    // in the fog, whoever has a horn uses it (the ships: world/isles_sea.js)
  }
  function draw(dt) {
    nr = 0; const t = (CBZ.now || 0) / 1000, cam = CBZ.camera.position;
    const S0 = CBZ.sun, H0 = CBZ.hemi, F = CBZ.scene.fog, day = CBZ.isleDark ? 1 - CBZ.isleDark() : 1;
    U.uT.value = t % 1000; U.uFlash.value = flash; U.uFog.value.copy(F ? F.color : _c.setHex(0xc4d8ea)); U.uL.value = Math.max(300, 11000 * Math.pow(S.air.far / 5600, 1.6)); const li = 0.03 + 0.97 * day; U.uLight.value.setRGB(li, li, li); if (S0 && day > 0.05) U.uLight.value.lerp(_c.copy(S0.color).multiplyScalar(li), 0.35);
    if (Q && Q.k > 0.01) {
      const px = -Q.uz, pz = Q.ux, n = PHONE ? 7 : 11, dc = Math.max(0, at(cam.x, cam.z).d), near = smooth(150, 1100, dc);   // (over your head the sky's own deck is the cloud)
      for (let i = 0; i < n; i++) {
        const b = ((i + 0.5) / n * 2 - 1) * HALF * 1.05, j = h1(Q.n * 7 + i, 1), x = Q.x + px * b + Q.ux * (j - 0.5) * 260, z = Q.z + pz * b + Q.uz * (j - 0.5) * 260, edge = 1 - 0.45 * Math.abs(b) / HALF, w = HALF / n * 2.1;
        put(1, x, BASE * 0.5 - 4, z, w * 1.05, BASE * 0.56, i * 9.1, 0.74 * Q.k * Q.hard * near * edge, 0.20, 0.235, 0.265, 0.10 * (Q.ux * -(z - cam.z) + Q.uz * (x - cam.x) > 0 ? 1 : -1));
        put(0, x, BASE + 30, z, w * 1.5, 105, i * 5.3 + Q.n, 0.96 * Q.k * near, 0.12, 0.135, 0.155);
        put(0, x + Q.ux * 210, BASE - 22, z + Q.uz * 210, w * 1.2, 52, i * 3.3 + Q.n, 0.9 * Q.k * near, 0.085, 0.095, 0.11);     // the shelf that leads it
        const tow = 260 + 720 * h1(Q.n * 13 + i, 2) * edge; for (let k = 0; k < (PHONE ? 2 : 4); k++) { const f = (k + 1) / (PHONE ? 2 : 4), r = w * (1.25 - 0.35 * f); put(0, x + (h1(i, k) - 0.5) * 180 - Q.ux * 90 * f, BASE + tow * f, z + (h1(k, i) - 0.5) * 180 - Q.uz * 90 * f, r, r * 0.72, i * 2.1 + k * 7.7 + Q.n, 0.95 * Q.k * near, 0.2 + 0.5 * f, 0.215 + 0.5 * f, 0.24 + 0.5 * f); }
      }
    }
    const B = bank();
    if (B && B.k > 0.02) { const n = PHONE ? 10 : 22, dc = Math.hypot(cam.x - B.x, cam.z - B.z), near = smooth(B.r * 0.95, B.r * 1.4, dc); for (let i = 0; i < n; i++) { const a = i * 2.39996, r = B.r * Math.sqrt((i + 0.5) / n), x = B.x + Math.cos(a) * r, z = B.z + Math.sin(a) * r; put(3, x, 20, z, B.r * 0.42, 34 + 22 * h1(i, 4), i * 4.4 + t * 0.004, 0.72 * B.k * near, 0.74, 0.77, 0.79); } }
    for (const s of sources()) plume(s.x, s.y, s.z, 0, 0, s.size || 1, s.kind, t);
    const o = _o; for (let i = 0; i < movers.length; i++) { o.size = 1; o.vx = o.vz = 0; if (movers[i].fn(o) !== false) plume(o.x, o.y, o.z, o.vx, o.vz, o.size, "funnel", t); }
    for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.t += dt; if (p.t > p.L) { puffs.splice(i, 1); continue; } const d = Math.exp(-dt * 1.6); p.vx = p.vx * d + W.x * W.sp * 0.7 * (1 - d); p.vz = p.vz * d + W.z * W.sp * 0.7 * (1 - d); p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const u = p.t / p.L, r = p.r * (1 + 5 * Math.sqrt(u)); put(0, p.x, p.y, p.z, r, r * 0.85, p.s, 0.75 * Math.pow(1 - u, 1.6), 0.62, 0.62, 0.63); }
    // far ones first
    const L = rows; const m = nr; if (order.length !== m) { order.length = 0; for (let i = 0; i < m; i++) order.push(i); } order.sort(function (a, b) { return L[b].d - L[a].d; });
    for (let i = 0; i < m; i++) { const r = L[order[i]]; aP.setXYZW(i, r.x, r.y, r.z, r.k); aS.setXYZW(i, r.w, r.h, r.s, r.a); aC.setXYZW(i, r.r, r.g, r.b, r.sh); }
    mesh.geometry.instanceCount = m; mesh.visible = m > 0; for (const a of [aP, aS, aC]) { a.clearUpdateRanges(); a.addUpdateRange(0, m * 4); a.needsUpdate = true; }
  }
  const order = [], _o = { x: 0, y: 0, z: 0, vx: 0, vz: 0, size: 1 };
  let was = false;
  CBZ.onAlways(92.4, function (dt) {
    if (!live()) { if (was) { was = false; reset(); movers.length = 0; if (mesh && mesh.parent) mesh.parent.remove(mesh); if (CBZ.weatherRelease) CBZ.weatherRelease(); if (CBZ.survEnv && CBZ.SURV_CLEAR_SKY) Object.assign(CBZ.survEnv, CBZ.SURV_CLEAR_SKY); } return; }
    if (!was) { was = true; reset(); }
    if (CBZ.game.state === "playing") tick(Math.min(0.1, dt || 0));
  });
  CBZ.onAlways(94.1, function (dt) {
    if (!live() || !CBZ.camera) return; if (!mesh) build(); if (mesh.parent !== CBZ.scene) CBZ.scene.add(mesh); draw(CBZ.game.state === "playing" ? Math.min(0.1, dt || 0) : 0);
  });
  S.at = at; S.squall = function () { return Q; }; S.call = call; S.wind = W; S.bank = bank; S.reset = reset; S.count = function () { return nr; };
  CBZ.islesWeather = S;
})();
