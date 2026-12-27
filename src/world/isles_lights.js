/* ============================================================
   world/isles_lights.js — LIGHT ON A DARK SEA.

   Three things a sailor steers by at night, none of them a THREE light:

   LAMPS. Every small light of the Isles that is not a street lamp: a buoy's
     flash, a ship's red, green and white, a lantern on stilts, the red eye
     on a chimney. One cloud of points, one draw; a lamp keeps a real size up
     close and never falls under a pixel or two, so a masthead light is still
     a spark eight kilometres off, dimming into the haze like everything else.
       CBZ.isleLamps(list, root)     fixed: {x, y, z, r, rgb, blink}; they go
                                     with `root` when it leaves the scene
       CBZ.isleLamp(fn)              moving: fn(out) fills x, y, z, r, rgb, k
                                     each frame and returns false when dark;
                                     returns a handle with .drop()
       CBZ.isleLampSet(fn)           many at once: fn(put, t)
   LIGHTHOUSES. CBZ.isleBeacon({x, y, z, period, flashes, len}): a lens that
     turns. Two beams sweep the haze, and when one crosses your eye the lens
     blazes: the count of flashes and the seconds between are that light's
     own, which is how you know which one you are looking at.
   THE SEA'S OWN LIGHT. In the dark, water that is stirred glows blue-green
     and fades: down a hull's flanks and in its wake, round a swimmer's
     hands, where a dolphin turns. Brighter the darker the night (the moon
     drowns it).
       CBZ.isleGlimmer(x, y, z, n, spread, k)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE, MODE = "archipelago", TAU = Math.PI * 2;
  const PHONE = CBZ.deviceClass === "phone";
  const MAXL = PHONE ? 140 : 260, MAXG = PHONE ? 160 : 420;
  const live = function () { return CBZ.game && CBZ.game.mode === MODE; };
  function dark() {
    // 0 by day .. 1 once the sun is well down
    const up = Math.sin(Number.isFinite(CBZ.sunAngle) ? CBZ.sunAngle : 0.95), d = CBZ.survIslandDayF ? CBZ.survIslandDayF(up) : 1;
    return 1 - d;
  }
  CBZ.isleDark = dark;

  /* ---- THE POINTS, FOR LAMPS AND FOR THE GLIMMER -------------------------- */
  const VS = "attribute vec4 aC; uniform float uPx, uMin; varying vec4 vC;\n#include <common>\n#include <logdepthbuf_pars_vertex>\nvoid main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = max(0.1, -mv.z), s = aC.w * uPx / d; gl_PointSize = clamp(max(s, uMin), 0.0, 260.0); vC = vec4(aC.rgb, exp(-d / 15000.0)); if (dot(aC.rgb, aC.rgb) < 1e-5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n#include <logdepthbuf_vertex>\n}";
  const FS = "varying vec4 vC;\n#include <common>\n#include <logdepthbuf_pars_fragment>\nvoid main(){\n#include <logdepthbuf_fragment>\nvec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; float c = exp(-r * 9.0) + 0.34 * exp(-r * 2.6) * (1.0 - r); gl_FragColor = vec4(vC.rgb * c * vC.a, 1.0); }";
  function cloud(n, name, minPx) {
    const g = new THREE.BufferGeometry(), P = new THREE.BufferAttribute(new Float32Array(n * 3), 3), C = new THREE.BufferAttribute(new Float32Array(n * 4), 4);
    P.setUsage(THREE.DynamicDrawUsage); C.setUsage(THREE.DynamicDrawUsage); g.setAttribute("position", P); g.setAttribute("aC", C); g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({ uniforms: { uPx: { value: 500 }, uMin: { value: minPx } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
    m.name = name; const p = new THREE.Points(g, m); p.name = name; p.frustumCulled = false; p.renderOrder = 6; p.userData.dynamic = true;
    return { mesh: p, g: g, P: P.array, C: C.array, n: 0, max: n, m: m,
      put: function (x, y, z, r, a, b, c) { if (this.n >= n) return; const i = this.n++; this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z; this.C[i * 4] = a; this.C[i * 4 + 1] = b; this.C[i * 4 + 2] = c; this.C[i * 4 + 3] = r * 7; },
      end: function () { g.setDrawRange(0, this.n); p.visible = this.n > 0; if (this.n) { P.needsUpdate = true; C.needsUpdate = true; P.clearUpdateRanges(); C.clearUpdateRanges(); P.addUpdateRange(0, this.n * 3); C.addUpdateRange(0, this.n * 4); } } };
  }
  let lamps = null, glim = null;

  const fixed = [], moving = [], beacons = [];
  CBZ.isleLamps = function (list, root) { if (list && list.length) fixed.push({ L: list, root: root || null }); };
  CBZ.isleLamp = function (fn) { const h = { fn: fn, drop: function () { const i = moving.indexOf(h); if (i >= 0) moving.splice(i, 1); } }; moving.push(h); return h; };
  // many moving lamps behind one door: fn(put, t), put(x, y, z, r, rgb, k)
  const sets = [];
  CBZ.isleLampSet = function (fn) { const h = { fn: fn, drop: function () { const i = sets.indexOf(h); if (i >= 0) sets.splice(i, 1); } }; sets.push(h); return h; };
  let setK = 1; const putLamp = function (x, y, z, r, rgb, k) { k = (k == null ? 1 : k) * setK; lamps.put(x, y, z, r, rgb[0] * k, rgb[1] * k, rgb[2] * k); };
  // the light standing here, and how full in the eye its beam is (null: no light of ours)
  CBZ.isleBeaconAt = function (x, z) { if (!live()) return null; for (let i = 0; i < beacons.length; i++) { const b = beacons[i]; if (Math.abs(b.x - x) < 1 && Math.abs(b.z - z) < 1) return b.lit ? b.blaze || 0 : 0; } return null; };
  CBZ.isleBeacon = function (o) { const b = Object.assign({ period: 10, flashes: 1, len: 520, r: 0.7, rgb: [1, 0.93, 0.78], ph: 0 }, o); beacons.push(b); b.drop = function () { const i = beacons.indexOf(b); if (i >= 0) beacons.splice(i, 1); }; return b; };

  /* ---- THE BEAMS ---------------------------------------------------------- */
  let beams = null; const MAXB = 32;
  function beamMesh() {
    // an open cone down +z, a unit long, a unit across at the far end; the
    // side you look along is thicker, so the edge of it is what shows least
    const N = 14, S = 5, pos = [], nor = [], along = [], idx = [];
    for (let s = 0; s <= S; s++) for (let i = 0; i <= N; i++) { const a = i / N * TAU, t = s / S, r = 0.02 + 0.98 * t; pos.push(Math.cos(a) * r, Math.sin(a) * r, t); nor.push(Math.cos(a), Math.sin(a), 0); along.push(t); }
    for (let s = 0; s < S; s++) for (let i = 0; i < N; i++) { const a = s * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("aT", new THREE.Float32BufferAttribute(along, 1)); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 } }, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      vertexShader: "attribute float aT; varying float vT, vE;\n#include <common>\n#include <logdepthbuf_pars_vertex>\nvoid main(){ vec4 w = instanceMatrix * vec4(position, 1.0); vec4 mv = modelViewMatrix * w; vec3 n = normalize((modelViewMatrix * vec4(mat3(instanceMatrix) * (normal / max(vec3(1e-6), vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), 1.0))), 0.0)).xyz); vE = abs(dot(n, normalize(-mv.xyz))); vT = aT; gl_Position = projectionMatrix * mv;\n#include <logdepthbuf_vertex>\n}",
      fragmentShader: "uniform float uK; varying float vT, vE;\n#include <common>\n#include <logdepthbuf_pars_fragment>\nvoid main(){\n#include <logdepthbuf_fragment>\nfloat a = pow(1.0 - vT, 1.7) * pow(vE, 1.4) * uK; gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * a, 1.0); }" });
    m.name = "isles-beams"; const im = new THREE.InstancedMesh(g, m, MAXB); im.name = "isles-beams"; im.frustumCulled = false; im.renderOrder = 5; im.count = 0; im.userData.dynamic = true; return im;
  }
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _d = new THREE.Vector3(), _o = { x: 0, y: 0, z: 0, r: 0.2, rgb: null, k: 1 };
  function stir(k) { return k <= 0 ? 0 : k * k * (3 - 2 * k); }

  /* ---- THE GLIMMER -------------------------------------------------------- */
  const G = { x: new Float32Array(MAXG), y: new Float32Array(MAXG), z: new Float32Array(MAXG), t: new Float32Array(MAXG), L: new Float32Array(MAXG), k: new Float32Array(MAXG), i: 0 };
  CBZ.isleGlimmer = function (x, y, z, n, spread, k) {
    if (!live() || glowK < 0.05) return;
    for (let i = 0; i < n; i++) { const j = G.i; G.i = (G.i + 1) % MAXG; const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * (spread || 0.4); G.x[j] = x + Math.cos(a) * r; G.y[j] = y + (Math.random() - 0.7) * 0.25; G.z[j] = z + Math.sin(a) * r; G.t[j] = 0; G.L[j] = 0.7 + Math.random() * 1.6; G.k[j] = (k || 1) * (0.5 + 0.7 * Math.random()); }
  };
  let glowK = 0, spawnT = 0;
  function sea(x, z) { return CBZ.survSeaHeightAt ? CBZ.survSeaHeightAt(x, z) : -0.8; }
  function stirred(dt) {
    // who is stirring it, near enough to see
    spawnT += dt; if (spawnT < 0.05) return; const h = Math.min(0.2, spawnT); spawnT = 0;
    const c = CBZ.camera.position, P = CBZ.player;
    const hull = function (r) {
      const p = r && r.pos; if (!p) return; const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz > 48400) return;
      const v = Math.hypot(r.vx || 0, r.vz || 0) || Math.abs(r.v || 0); if (v < 0.8) return;
      const s = r._hullSpec || r.dims || {}, L = s.loa || s.length || 6, B = s.beam || s.width || 2.2, sn = Math.sin(r.heading || 0), cs = Math.cos(r.heading || 0);
      const n = Math.min(10, Math.max(1, Math.round((1 + v * 0.7) * h * 10 * (PHONE ? 0.5 : 1))));
      for (let i = 0; i < n; i++) { const u = Math.random(), sd = Math.random() < 0.5 ? -1 : 1, lz = u < 0.6 ? -L * 0.5 - Math.random() * Math.min(26, v * 1.6) : L * (Math.random() - 0.35), lx = sd * B * (u < 0.6 ? 0.35 + Math.random() * 0.35 : 0.52); const x = p.x + lx * cs + lz * sn, z = p.z - lx * sn + lz * cs; CBZ.isleGlimmer(x, sea(x, z) + 0.05, z, 1, 0.5, Math.min(1.3, 0.35 + v * 0.07)); }
    };
    const L = CBZ.cityCars || []; for (let i = 0; i < L.length; i++) if (L[i] && L[i]._hullSpec && !L[i].dead) hull(L[i]);
    if (CBZ.seaCraft) { const S = CBZ.seaCraft.list(); for (let i = 0; i < S.length; i++) if (!S[i]._far) hull(S[i]); }
    if (P && P._swim && P.pos) { const v = Math.hypot(P.vx || 0, P.vz || 0), y = sea(P.pos.x, P.pos.z); if (Math.random() < 0.5 + v * 0.3) CBZ.isleGlimmer(P.pos.x, Math.min(y + 0.04, P.pos.y + 1.4), P.pos.z, 2, 0.9, 0.9); }
    const W = CBZ.cityWildlife || []; for (let i = 0; i < W.length; i++) { const a = W[i]; if (!a || a.dead || !a.pos || !a.species || !a.species.aquatic || Math.random() > 0.25) continue; const dx = a.pos.x - c.x, dz = a.pos.z - c.z; if (dx * dx + dz * dz > 14400) continue; const y = sea(a.pos.x, a.pos.z); if (a.pos.y > y - 2.2) CBZ.isleGlimmer(a.pos.x, Math.min(y + 0.03, a.pos.y + 0.3), a.pos.z, 1, 0.6, 0.7); }
  }

  CBZ.onAlways(94.2, function (dt) {
    if (!live()) { if (lamps && lamps.mesh.parent) { lamps.mesh.parent.remove(lamps.mesh); glim.mesh.parent.remove(glim.mesh); beams.parent.remove(beams); } fixed.length = moving.length = beacons.length = sets.length = 0; return; }
    const cam = CBZ.camera, SC = CBZ.scene; if (!cam || !SC) return;
    if (!lamps) { lamps = cloud(MAXL, "isles-lamps", PHONE ? 2.0 : 1.7); glim = cloud(MAXG, "isles-glimmer", 0); beams = beamMesh(); G.L.fill(0); }
    if (lamps.mesh.parent !== SC) { SC.add(lamps.mesh); SC.add(glim.mesh); SC.add(beams); }
    dt = Math.min(0.1, dt || 0); const t = (CBZ.now || 0) / 1000, D = dark(), air = CBZ.islesWeather ? CBZ.islesWeather.murk || 0 : 0, on = Math.max(stir((D - 0.25) / 0.4), stir((air - 0.45) / 0.3));
    const h = CBZ.renderer ? CBZ.renderer.domElement.height : 720, px = h / 2 * cam.projectionMatrix.elements[5]; lamps.m.uniforms.uPx.value = glim.m.uniforms.uPx.value = px;
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    lamps.n = 0;
    if (on > 0.01) {
      for (let i = fixed.length - 1; i >= 0; i--) {
        const F = fixed[i]; if (F.root) { let top = F.root; while (top.parent) top = top.parent; if (top !== SC) { if (F.seen) fixed.splice(i, 1); continue; } F.seen = true; if (!F.root.visible) continue; }
        for (let j = 0; j < F.L.length; j++) { const l = F.L[j], dx = l.x - cx, dz = l.z - cz, d2 = dx * dx + dz * dz; if (d2 > (l.blink ? 2.5e8 : 2.6e7)) continue; const k = on * (l.blink ? stir(Math.min(1, 1.4 * Math.max(0, Math.sin((t / l.blink + (l.x + l.z) * 0.13) * TAU)))) : 1); if (k > 0.02) lamps.put(l.x, l.y, l.z, l.r, l.rgb[0] * k, l.rgb[1] * k, l.rgb[2] * k); }
      }
      for (let i = 0; i < moving.length; i++) { _o.k = 1; _o.r = 0.2; _o.rgb = null; if (moving[i].fn(_o, t) === false || !_o.rgb) continue; const k = on * _o.k; lamps.put(_o.x, _o.y, _o.z, _o.r, _o.rgb[0] * k, _o.rgb[1] * k, _o.rgb[2] * k); }
    }
    if (on > 0.01) { setK = on; for (let i = 0; i < sets.length; i++) sets[i].fn(putLamp, t); }
    for (let i = 0; i < beacons.length; i++) beacons[i].lit = on > 0.01;
    // the lights that turn: `flashes` beams bunched together, one turn a period
    let bn = 0;
    if (on > 0.01) for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i], turn = (t / b.period + b.ph) * TAU, dx = cx - b.x, dz = cz - b.z, far = Math.hypot(dx, dz), to = Math.atan2(dx, dz); let blaze = 0.05;
      for (let f = 0; f < b.flashes; f++) {
        const a = turn + f * 0.42; let da = a - to; da = Math.atan2(Math.sin(da), Math.cos(da)); blaze = Math.max(blaze, Math.exp(-da * da / 0.006));
        if (far < 7000 && bn < MAXB) { _d.set(Math.sin(a), -0.004, Math.cos(a)).normalize(); _q.setFromUnitVectors(_z, _d); _p.set(b.x, b.y, b.z); const L = b.len * (1 - 0.45 * air); _s.set(L * 0.035, L * 0.035, L); _m.compose(_p, _q, _s); beams.setMatrixAt(bn++, _m); }
      }
      const k = on * blaze, r = b.r * (0.4 + 1.9 * blaze) * (1 + Math.min(3, far / 5000)); lamps.put(b.x, b.y, b.z, r, b.rgb[0] * k, b.rgb[1] * k, b.rgb[2] * k); b.blaze = blaze;
    }
    beams.count = bn; beams.visible = bn > 0; if (bn) { beams.instanceMatrix.needsUpdate = true; beams.material.uniforms.uK.value = on * (0.10 + 0.22 * air); }
    lamps.end();
    // the sea's own light: only a dark night shows it
    const moon = Number.isFinite(CBZ.moonIllum) ? CBZ.moonIllum : 0.5; glowK = stir((D - 0.55) / 0.35) * (1 - 0.55 * moon);
    glim.n = 0;
    if (glowK > 0.05 && CBZ.game.state === "playing") {
      stirred(dt);
      for (let i = 0; i < MAXG; i++) { if (G.t[i] >= G.L[i]) continue; G.t[i] += dt; const u = G.t[i] / G.L[i]; if (u >= 1) continue; const k = glowK * G.k[i] * Math.min(1, u * 8) * (1 - u) * (1 - u); glim.put(G.x[i], G.y[i], G.z[i], 0.035, 0.05 * k, 0.85 * k, 0.72 * k); }
    }
    glim.end();
  });
  CBZ.islesLights = { beacons: beacons, fixed: fixed, moving: moving, audit: function () { return { lamps: lamps ? lamps.n : 0, glimmer: glim ? glim.n : 0, beams: beams ? beams.count : 0, dark: dark(), glowK: glowK }; } };
})();
