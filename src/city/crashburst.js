/* ============================================================
   city/crashburst.js — THE MOMENT TWO CARS TOUCH, AND WHAT LIES THERE AFTER.

   What flies off a hit car is not light, it is bits: tempered glass in crumbs,
   lamp glass, black plastic, flakes of its paint, and the dry mud that sat
   under its arches. All of it is one mesh of small loose triangles in a ring
   (one draw call), thrown on over the tenth of a second the metal folds, with
   the speed the cars had. It bounces once, slides, and lies there: a bit at
   rest costs nothing and stays until the ring needs its place.
   What drifts (road dust, water boiling off a split radiator, the powder out of
   an airbag) and the few sparks steel makes are systems/gpufx.js's particles:
   written once, flown by the card.

     hit({x, z, y, v, ebs, nx, nz, a, b})   two cars, or a car and a wall
     scrape(x, z, y, v, vx, vz)             steel along steel
     thud(x, z, v)                          the back of a car comes down
     through(x, y, z, vx, vy, vz)           somebody goes through a screen, that way
     steam(car)                             its radiator is open: a cloud, then a wisp
     powder(x, y, z, vx, vz)                a bag has gone off in there
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE || !CBZ.scene || CBZ.crashBurst) return;
  const PHONE = CBZ.deviceClass === "phone", N = PHONE ? 420 : 1100, G = 9.8;
  let seed = 48611; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), pm = () => rnd() * 2 - 1;
  const q = () => (CBZ.qScale ? CBZ.qScale(0.4, 1) : 1) * (PHONE ? 0.42 : 1);
  const emit = (look, o) => { const P = CBZ.gpuParticles; if (P && P.emit) P.emit(look, o); };
  const floor = (x, z, y) => { const f = CBZ.floorAt ? +CBZ.floorAt(x, z, y) : 0; return isFinite(f) ? f : 0; };
  // kind: [smallest, largest (m), how long to how wide, bounce, slide, air]
  const K = { glass: [0.014, 0.038, 1.2, 0.34, 0.55, 0.35], lamp: [0.02, 0.055, 1.6, 0.3, 0.6, 0.3], plastic: [0.03, 0.13, 2.6, 0.28, 0.6, 0.4], paint: [0.012, 0.035, 1.5, 0.1, 0.8, 2.2], dirt: [0.012, 0.045, 1.1, 0.05, 1.2, 0.5], drop: [0.010, 0.022, 1.6, 0, 9, 0.5] };

  let mesh = null, pos, col, S = null, ring = 0, live = [], from = 1e9, to = -1, world = null, mat = null, used = 0;
  function build() {
    if (mesh) return true;
    pos = new Float32Array(N * 9); col = new Float32Array(N * 9); S = new Array(N);
    const g = new THREE.BufferGeometry(), a = new THREE.BufferAttribute(pos, 3); if (a.setUsage) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", a); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(N * 9), 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    mat = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 90, specular: 0x8fa3a8 }); mat._shared = true;
    mesh = new THREE.Mesh(g, mat); mesh.name = "crash_bits"; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.raycast = function () {};
    mesh.userData.noHit = true; mesh.visible = false; g.setDrawRange(0, 0); CBZ.scene.add(mesh);
    return true;
  }
  const _c = new THREE.Color();
  // one bit of `kind` from (x,y,z) at (vx,vy,vz), `wait` seconds from now
  function bit(kind, hex, x, y, z, vx, vy, vz, wait) {
    const k = K[kind], i = ring; ring = (ring + 1) % N; used = Math.max(used, i + 1);
    let s = S[i]; if (!s) s = S[i] = { i: i }; else if (s.on) s.on = false;
    const w = k[0] + (k[1] - k[0]) * Math.pow(rnd(), 2.2), a = rnd() * 6.283;
    s.k = k; s.kind = kind; s.x = x; s.y = y; s.z = z; s.vx = vx; s.vy = vy; s.vz = vz; s.w = w; s.l = w * (1 + (k[2] - 1) * rnd()); s.t = -(wait || 0); s.gy = null; s.hit = 0;
    s.a = a; s.b = rnd() * 6.283; s.wa = pm() * 22; s.wb = pm() * 22; s.on = true; s.skew = 0.2 + rnd() * 0.6;
    _c.setHex(hex); const d = 0.82 + rnd() * 0.36; for (let j = 0; j < 9; j += 3) { col[i * 9 + j] = _c.r * d; col[i * 9 + j + 1] = _c.g * d; col[i * 9 + j + 2] = _c.b * d; }
    put(s, true); if (live.indexOf(s) < 0) live.push(s);
  }
  // its triangle: two axes turned by its own two angles
  function put(s, hide) {
    const o = s.i * 9, n = mesh.geometry.attributes.normal.array; from = Math.min(from, s.i); to = Math.max(to, s.i);
    if (hide) { for (let j = 0; j < 9; j++) pos[o + j] = j % 3 === 1 ? -9e3 : 0; return; }
    const ca = Math.cos(s.a), sa = Math.sin(s.a), cb = Math.cos(s.b), sb = Math.sin(s.b), l = s.l * 0.5, w = s.w * 0.5;
    const ux = ca, uz = sa, vx = -sa * cb, vy = sb, vz = ca * cb;                              // (u lies level, v tips by b)
    pos[o] = s.x - ux * l - vx * w; pos[o + 1] = s.y - vy * w; pos[o + 2] = s.z - uz * l - vz * w;
    pos[o + 3] = s.x + ux * l - vx * w * s.skew; pos[o + 4] = s.y - vy * w * s.skew; pos[o + 5] = s.z + uz * l - vz * w * s.skew;
    pos[o + 6] = s.x + vx * w; pos[o + 7] = s.y + vy * w; pos[o + 8] = s.z + vz * w;
    let nx = sa * sb, ny = cb, nz = -ca * sb; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    for (let j = 0; j < 9; j += 3) { n[o + j] = nx; n[o + j + 1] = ny; n[o + j + 2] = nz; }
  }
  function step(dt) {
    if (!mesh) return;
    const W = CBZ.city && CBZ.city.arena || null; if (W !== world) { if (world) clear(); world = W; }
    for (let i = live.length - 1; i >= 0; i--) {
      const s = live[i]; if (!s.on) { live[i] = live[live.length - 1]; live.pop(); continue; }
      s.t += dt; if (s.t < 0) continue;
      const k = s.k, d = Math.max(0, 1 - k[5] * dt); s.vy -= G * dt; s.vx *= d; s.vz *= d; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.a += s.wa * dt; s.b += s.wb * dt;
      if (s.gy == null || (s.vy < 0 && s.y < s.gy + 0.5 && !s.asked)) { s.gy = floor(s.x, s.z, s.y + 0.3) + 0.014; s.asked = s.y < s.gy + 0.5; }
      if (s.y <= s.gy) {
        s.y = s.gy; s.hit++; const e = k[3];
        if (s.kind === "drop") { s.on = false; put(s, true); continue; }
        if (s.vy < -0.7 && s.hit < 5) { s.vy *= -e * (0.6 + rnd() * 0.6); s.vx *= 0.62; s.vz *= 0.62; s.vx += pm() * 0.3; s.vz += pm() * 0.3; s.wa = pm() * 14; s.wb = pm() * 14; }
        else {
          s.vy = 0; const v = Math.hypot(s.vx, s.vz), f = Math.max(0, 1 - k[4] * G * dt / Math.max(v, 0.01)); s.vx *= f; s.vz *= f; s.wa *= 0.8; s.wb = 0; s.b = Math.round(s.b / Math.PI) * Math.PI + (s.skew - 0.5) * 0.35;
          if (v < 0.12) { s.on = false; s.asked = false; s.gy = null; }
        }
      }
      put(s);
    }
    if (to >= from) {
      const A = mesh.geometry.attributes; for (const nme of ["position", "normal", "color"]) { const a = A[nme]; if (a.clearUpdateRanges) { a.clearUpdateRanges(); a.addUpdateRange(from * 9, (to - from + 1) * 9); } a.needsUpdate = true; }
      mesh.geometry.setDrawRange(0, used * 3); mesh.visible = used > 0; from = 1e9; to = -1;
    }
    if (spk.length) fly(dt); boil(dt);
  }
  function clear() { live.length = 0; boiling.length = 0; spk.length = 0; ring = used = 0; if (mesh) { for (let i = 0; i < N; i++) if (S[i]) S[i].on = false; mesh.visible = false; mesh.geometry.setDrawRange(0, 0); } from = 1e9; to = -1; }

  const paint = (c) => { if (!c) return null; const u = c.group && c.group.userData, h = u && u.paintHex != null ? u.paintHex : c.color; return typeof h === "number" ? h : null; };
  function hit(o) {
    build();
    const e = Math.max(0, o.ebs || 0), n = Math.min(1, e / 13), Q = q(), y0 = o.y != null ? o.y : floor(o.x, o.z), nx = o.nx || 0, nz = o.nz || 0, tx = -nz, tz = nx, T = 0.06;
    // the bits keep the speed of the car they were part of, and are squeezed out sideways and up between the two
    const va = o.va || { x: 0, z: 0 }, vb = o.vb || { x: 0, z: 0 }, wide = Math.max(1.1, o.wide || 1.5), side = 1.2 + e * 0.28;
    const spray = function (kind, hex, count, up, far, h0, h1) {
      count = Math.round(count * Q);
      for (let i = 0; i < count; i++) {
        const s = pm(), u = s * Math.min(wide, 1.9) * 0.5, V = rnd() < 0.5 ? va : vb, keep = 0.15 + rnd() * 0.55, r = Math.pow(rnd(), 1.6), f = side * far * r, back = pm() * f * 0.55;
        bit(kind, hex, o.x + tx * u + pm() * 0.12, y0 + h0 + (h1 - h0) * rnd(), o.z + tz * u + pm() * 0.12, V.x * keep + tx * (s * f + pm() * 0.6) + nx * back, up * (0.15 + r) * (0.4 + rnd()), V.z * keep + tz * (s * f + pm() * 0.6) + nz * back, rnd() * T);
      }
    };
    if (e > 1.2) spray("plastic", 0x15171a, 4 + 26 * n, 2.6, 1, 0.3, 0.8);
    if (e > 1.8) { spray("lamp", 0xdfe8ea, 8 + 26 * n, 2.8, 1.1, 0.55, 0.8); spray("lamp", 0xc26a1c, 2 + 5 * n, 2.4, 1, 0.5, 0.75); }
    if (e > 1) for (const c of [o.a, o.b]) { const h = paint(c); if (h != null) spray("paint", h, 4 + 16 * n, 2.4, 0.9, 0.35, 0.9); }
    if (e > 3.5) spray("glass", 0xb9cfc8, 30 + 210 * n, 3.6, 1.35, 0.75, 1.25);
    if (e > 2) spray("dirt", 0x4d4338, 14 + 60 * n, 1.5, 0.7, 0.12, 0.4);
    // dust shaken off everything, low, thrown outwards from under both of them
    const nd = Math.round((2 + 9 * n) * (PHONE ? 0.6 : 1));
    if (e > 1.6) for (let i = 0; i < nd; i++) { const s = pm(), f = (0.8 + 2.6 * n) * (0.4 + rnd()); emit("dust", { x: o.x + tx * s * wide * 0.6 + nx * pm() * 0.8, y: y0 + 0.15 + rnd() * 0.35, z: o.z + tz * s * wide * 0.6 + nz * pm() * 0.8, vx: tx * Math.sign(s) * f + (va.x + vb.x) * 0.12, vy: 0.25 + rnd() * 0.5, vz: tz * Math.sign(s) * f + (va.z + vb.z) * 0.12, vr: 0.3, life: 1.1 + rnd() * 1.1, size: 0.3, grow: 1.5 + n * 1.1, color: 0x9a8f80, op: 0.16 + 0.16 * n, ground: y0 }); }
    if (e > 3) sparks(o.x, y0 + 0.3, o.z, 3 + 11 * n, (va.x + vb.x) * 0.35 + tx * pm() * side, (va.z + vb.z) * 0.35 + tz * pm() * side, 2 + side * 0.7, y0);
  }
  /* STEEL ON ASPHALT: short orange lines, low, each its own way and its own moment; most of them hit the road and
     hop once. (They were born in one point in one frame and stood there as a white star.) */
  const spk = [];
  function sparks(x, y, z, n, vx, vz, vr, gy) {
    n = Math.round(n * (PHONE ? 0.6 : 1)); const l = Math.hypot(vx, vz) || 1;
    for (let i = 0; i < n; i++) spk.push({ t: rnd() * 0.13, x: x + pm() * 0.55, y: gy + 0.05 + rnd() * Math.max(0.05, y - gy), z: z + pm() * 0.55, vx: vx * (0.3 + rnd()) + pm() * vr * 0.6, vy: 0.3 + rnd() * rnd() * 2.6, vz: vz * (0.3 + rnd()) + pm() * vr * 0.6, g: gy, hop: rnd() < 0.55 });
  }
  function fly(dt) {
    for (let i = spk.length - 1; i >= 0; i--) {
      const s = spk[i]; if ((s.t -= dt) > 0) continue; spk[i] = spk[spk.length - 1]; spk.pop();
      const h = Math.max(0.01, s.y - s.g), T = (s.vy + Math.sqrt(s.vy * s.vy + 2 * 7 * h)) / 7, life = Math.min(0.42, T);
      emit("spark", { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, life: life, size: 0.013, grow: 0.007, temp: 0.52, ground: s.g });
      if (s.hop && T < 0.42) spk.push({ t: T, x: s.x + s.vx * T * 0.9, y: s.g + 0.02, z: s.z + s.vz * T * 0.9, vx: s.vx * 0.5 + pm(), vy: 0.6 + rnd() * 0.7, vz: s.vz * 0.5 + pm(), g: s.g, hop: false });
    }
  }
  function scrape(x, z, y, v, vx, vz) {
    build(); const gy = floor(x, z, y); sparks(x, gy + 0.5, z, 2 + v * 0.18, vx * 0.7, vz * 0.7, 1 + v * 0.05, gy);
    if (rnd() < 0.5 * q()) bit("paint", 0x2a2c30, x, gy + 0.6, z, vx * 0.5 + pm(), 0.8, vz * 0.5 + pm(), 0);
  }
  function thud(x, z, v) {
    build(); const y = floor(x, z), n = Math.min(1, v / 1.2);
    for (let i = 0; i < 4; i++) emit("dust", { x: x + pm() * 0.9, y: y + 0.12, z: z + pm() * 0.9, vx: pm() * 1.4, vy: 0.25, vz: pm() * 1.4, life: 0.9 + rnd() * 0.5, size: 0.2, grow: 1.1, color: 0x9a8f80, op: 0.13 * n, ground: y });
    for (let i = 0; i < 14 * n * q(); i++) bit("dirt", 0x4d4338, x + pm() * 0.8, y + 0.3, z + pm() * 0.8, pm() * 0.8, 0.1, pm() * 0.8, rnd() * 0.05);
  }

  /* A SIDE WINDOW is crumbs the size of a pea the moment it goes: most of them fall straight down where the pane was,
     half of those into the car, the rest are flung out, and all of it lies in a line under the door afterwards. */
  function pane(x, y, z, nx, nz, w, h, vx, vz) {
    build(); const n = Math.round(Math.min(90, 26 + 90 * w * h) * q()), ux = -nz, uz = nx;
    for (let i = 0; i < n; i++) { const u = pm() * w * 0.5, out = rnd() * rnd() * 2.6 - 0.35; bit("glass", 0xc3d6d0, x + ux * u, y + pm() * h * 0.45, z + uz * u, vx * 0.8 + nx * out + ux * pm() * 0.5, 0.2 + rnd() * 0.7, vz * 0.8 + nz * out + uz * pm() * 0.5, rnd() * 0.03); }
  }

  /* SOMEBODY LEAVES THROUGH A SCREEN: what was glass where he went is in the air all round him and going his way, the finest
     of it slowest, and it is down on the hood and the road before he has stopped. */
  function through(x, y, z, vx, vy, vz) {
    build(); const n = Math.round(260 * q()), l = Math.hypot(vx, vz) || 1, ux = vx / l, uz = vz / l;
    for (let i = 0; i < n; i++) {
      const k = 0.15 + 0.95 * Math.sqrt(rnd()), a = rnd() * 6.283, r = Math.sqrt(rnd()), s = Math.cos(a) * r, u = Math.sin(a) * r, f = (1.1 - k) * 3.4 + 0.5;
      bit("glass", 0xe2eeec, x - uz * s * 0.33, y + u * 0.25, z + ux * s * 0.33, vx * k - uz * s * f, vy + u * f + 0.9 * rnd(), vz * k + ux * s * f, rnd() * 0.035);
    }
    emit("dust", { x: x, y: y, z: z, n: PHONE ? 3 : 7, r: 0.2, vx: vx * 0.35, vy: 0.5, vz: vz * 0.35, vr: 0.9, life: 0.5, size: 0.10, grow: 1.5, color: 0xeef3f3, op: 0.20, drag: 3 });
  }

  /* ---- A SPLIT RADIATOR. Two bar of water at a hundred and five degrees: it
     flashes into a white cloud over the nose at once, goes on boiling out of the
     folded bonnet for a quarter of a minute, then only breathes. ---- */
  const boiling = [];
  function steam(car, hard) {
    for (const b of boiling) if (b.car === car) return; if (boiling.length > 5) boiling.shift();
    boiling.push({ car: car, t: 0, n: 0, hard: hard ? 1 : 0.6 });
    // the first of it is liquid: a fan of drops, and they are the colour of what is in there
    build(); const g = car.group; if (!g) return; const h = car.heading || 0, y = (car.pos.y || 0) + 0.5, L = nose(car), x = car.pos.x + Math.sin(h) * L, z = car.pos.z + Math.cos(h) * L;
    const m = Math.round(34 * q()); for (let i = 0; i < m; i++) bit("drop", 0x7f8f5c, x + pm() * 0.4, y + rnd() * 0.25, z + pm() * 0.4, (car.vx || 0) * 0.5 + pm() * 2.6, 0.6 + rnd() * 2, (car.vz || 0) * 0.5 + pm() * 2.6, rnd() * 0.16);
  }
  const nose = (car) => { const d = car.dims || {}, C = car._crash; return Math.max(0.6, (d.length || 4.6) / 2 - (C ? C.front : 0) - 0.3); };
  function boil(dt) {
    for (let i = boiling.length - 1; i >= 0; i--) {
      const b = boiling[i], c = b.car; b.t += dt;
      if (!c.group || !c.group.parent || c._husk || b.t > 70 || (c._parts && !c._parts.cool)) { boiling.splice(i, 1); continue; }
      if ((b.n -= dt) > 0) continue;
      const k = b.t < 0.9 ? 1 : b.t < 20 ? 0.62 - (b.t - 0.9) / 19.1 * 0.24 : 0.38 * (1 - (b.t - 20) / 50), cam = CBZ.camera.position;
      b.n = (0.032 + (1 - k) * 0.36) * (PHONE ? 1.7 : 1); if (Math.hypot(c.pos.x - cam.x, c.pos.z - cam.z) > 90) continue;
      const h = c.heading || 0, L = nose(c) + pm() * 0.25, w = pm() * 0.5, over = c._crash && c._crash.a, y = c.group.position.y + (over ? 0.5 : 0.78), first = b.t < 0.7;
      emit("smoke", { x: c.pos.x + Math.sin(h) * L + Math.cos(h) * w, y: y, z: c.pos.z + Math.cos(h) * L - Math.sin(h) * w, vx: (c.vx || 0) * 0.6 + pm() * (first ? 1.5 : 0.3), vy: (first ? 2.2 : 0.9) + rnd() * 0.5, vz: (c.vz || 0) * 0.6 + pm() * (first ? 1.5 : 0.3),
        life: 1.1 + k * 1.5 + rnd() * 0.5, size: 0.16 + 0.1 * k, grow: 0.9 + 1.3 * k, color: 0xf2f5f6, op: (0.07 + 0.3 * k) * b.hard, buoy: 1.4, turb: 0.5, drag: 1.5 });
    }
  }
  function boils(car) { for (const b of boiling) if (b.car === car) return true; return false; }
  function powder(x, y, z, vx, vz) {
    for (let i = 0; i < 5; i++) emit("dust", { x: x + pm() * 0.2, y: y + pm() * 0.12, z: z + pm() * 0.2, vx: vx + pm() * 0.7, vy: 0.12, vz: vz + pm() * 0.7, life: 2.2 + rnd() * 1.6, size: 0.18, grow: 0.8, color: 0xe9e6df, op: 0.26, drag: 2.4, turb: 0.2, buoy: 0.02 });
  }

  // (its one program, before the first crash: core/fxwarm.js)
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "crash-bits", order: 43, ready: function () { return !!(CBZ.game && CBZ.game.mode === "city"); }, make: function () { build(); return [mesh]; } });
  if (CBZ.onAlways) CBZ.onAlways(9.7, function (dt) { if (mesh && CBZ.game && CBZ.game.mode !== "city" && mesh.visible) mesh.visible = false; if (dt > 0 && (live.length || boiling.length || spk.length || to >= from)) step(Math.min(dt, 0.05)); });
  CBZ.crashBurst = { hit: hit, scrape: scrape, thud: thud, pane: pane, through: through, steam: steam, boils: boils, powder: powder, clear: clear, stats: function () { return { live: live.length, used: used, cap: N, boiling: boiling.length }; }, _step: step };
})();
