/* ============================================================
   city/roomfire.js — A FIRE IN A BUILDING, AS IT IS SEEN FROM THE STREET.

   city/structural.js decides which storeys burn and what that does to the
   house; this draws them. It used to be a flame sprite here and there on the
   wall for a minute. The real thing (film/refs/buildings_struck.md 11, 12)
   goes window by window and takes minutes:

     it grows     a dull glow low in one room, the glass goes grey, brown smoke
                  seeps out over the frame
     it flashes   the panes crack and fall, the whole room is alight, flames
                  come out of the upper half of the opening and up the front
     it burns     a minute or two; the next windows either side in turn; the
                  storey above when the flames have licked it long enough
     it dies      flames only inside, then embers, thin grey smoke
     it is out    a black hole, soot fanned up the wall over it: that stays

   ONE DRAW FOR ALL OF IT. A burning opening is up to four flat things, all
   instances of one mesh: the room behind the opening (fire, then charcoal),
   the sheet of flame outside it, the soot on the wall over it, and by night
   the light it throws on the wall. The free tongues, the smoke that leaves
   each window and the ash are the particle engine's (systems/gpufx.js); the
   great column over the roof is structural.js's one plume volume.

   PUBLIC  CBZ.roomFire = {
     floor(b, f, o)   storey f of building b begins to burn. o: { x, z where,
                      hot: burning fuel, it goes through the storey in seconds,
                      exit: [x,y,z] a second place }  -> handle
     heat(h)          how much of it burns now, 0..1 of its openings (weight)
     over(h)          it has burnt itself out
     clear(b)         the house is down, or new
     floors()         every storey that burns or has burnt (systems/smokebodies.js: the smoke inside)
     lamp(cam)        the strongest fire near the lens { x, y, z, k } or null
     stats() }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || CBZ.roomFire) return;
  const THREE = window.THREE, PHONE = CBZ.deviceClass === "phone", TABLET = CBZ.deviceClass === "tablet";
  const CAP = PHONE ? 560 : TABLET ? 800 : 2200, CELL = PHONE ? 4.6 : 2.5, F = 12, SEEN = PHONE ? 260 : 420;
  // seconds: growing, burning (and up to so much more), dying
  const GROW = 15, BURN = 62, MORE = 70, DIE = 45;
  let seed = 5021; function rnd() { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const sm = function (a, b, v) { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };

  // ---------------------------------------------------------------- the one mesh
  const VERT = [
    "attribute vec4 a0; attribute vec4 a1; attribute vec4 a2;",     // a0 middle of the foot + kind; a1 way out x, z, width, height; a2 heat, seed, soot, how far out of the wall
    "uniform vec3 uWind; uniform float uT;",
    "varying vec2 vUv; varying vec4 vK; varying vec3 vS;",
    "#include <common>", "#include <fog_pars_vertex>",
    "void main() {",
    "  vec3 n = vec3(a1.x, 0.0, a1.y), r = vec3(a1.y, 0.0, -a1.x);",
    "  vec2 q = position.xy; float out1 = a2.w;",
    "  if (a0.w > 0.5 && a0.w < 1.5) {",                              // a sheet of flame stands off the wall as it rises, and leans
    "    out1 += 0.55 * sin(min(q.y * 2.2, 1.57)) * (0.6 + 0.4 * a2.x);",
    "  }",
    "  vec3 p = a0.xyz + r * q.x * a1.z + vec3(0.0, q.y * a1.w, 0.0) + n * out1;",
    "  if (a0.w > 0.5 && a0.w < 1.5) p += (uWind - n * dot(uWind, n)) * 0.10 * q.y * q.y * a1.w;",
    "  vUv = vec2(q.x + 0.5, q.y); vK = vec4(a2.x, a2.y, a2.z, a0.w); vS = vec3(a1.z, a1.w, a0.y);",
    "  vec4 mvPosition = viewMatrix * vec4(p, 1.0);",
    "  gl_Position = projectionMatrix * mvPosition;",
    "  #include <fog_vertex>",
    "}"].join("\n");
  const FRAG = [
    "uniform sampler2D uNz; uniform float uT, uDay, uNight;",
    "varying vec2 vUv; varying vec4 vK; varying vec3 vS;",
    "#include <common>", "#include <fog_pars_fragment>",
    "vec3 bb(float t) { vec3 a = mix(vec3(0.0), vec3(0.42, 0.045, 0.006), smoothstep(0.0, 0.22, t)); a = mix(a, vec3(1.05, 0.25, 0.022), smoothstep(0.2, 0.5, t)); a = mix(a, vec3(1.6, 0.72, 0.14), smoothstep(0.48, 0.8, t)); return mix(a, vec3(2.3, 1.75, 0.9), smoothstep(0.8, 1.0, t)); }",
    "vec2 nz(vec2 p) { return texture2D(uNz, p).rg; }",
    "void main() {",
    "  float heat = vK.x, sd = vK.y, soot = vK.z, kind = vK.w; vec2 uv = vUv; float X = (uv.x - 0.5) * vS.x, Y = uv.y * vS.y;",
    "  vec3 add = vec3(0.0); float a = 0.0; vec3 dark = vec3(0.0);",
    "  if (kind < 0.5) {",                                             // THE ROOM
    "    vec2 n1 = nz(vec2(X * 0.16 + sd * 7.1, Y * 0.13 - uT * 0.23 + sd * 3.3)), n2 = nz(vec2(X * 0.41 - sd * 5.0, Y * 0.30 - uT * 0.52));",
    "    float f = n1.x * 0.62 + n2.y * 0.38;",
    // (low while it grows, then all of the opening; at the end only what lies on the floor)
    "    float top = mix(0.10, 1.25, smoothstep(0.12, 0.75, heat));",
    "    float body = smoothstep(top + 0.25, top - 0.45, uv.y + (f - 0.5) * 0.9);",
    "    float lick = smoothstep(0.30, 0.72, f + 0.16 * (1.0 - uv.y));",
    "    float t = body * (0.16 + 0.66 * lick * (0.62 + 0.5 * n1.y)) * smoothstep(0.02, 0.5, heat) * (1.06 - 0.5 * uv.y);",
    // black smoke rolls under the ceiling across it
    "    float roll = nz(vec2(X * 0.09 - uT * 0.035 + sd, Y * 0.22 + sd * 2.0 - uT * 0.05)).x;",
    "    float smoke = smoothstep(0.30, 0.86, uv.y + (roll - 0.5) * 1.0) * smoothstep(0.03, 0.4, heat);",
    "    add = bb(clamp(t, 0.0, 0.98)) * (1.0 - 0.90 * smoke);",
    // embers when it is over
    "    float em = smoothstep(0.62, 0.9, n2.x) * smoothstep(0.32, 0.0, uv.y) * (1.0 - smoothstep(0.1, 0.3, heat)) * smoothstep(0.004, 0.06, heat);",
    "    add += vec3(0.9, 0.16, 0.02) * em;",
    "    a = max(max(clamp(heat * 3.4, 0.0, 0.94), smoothstep(0.05, 0.5, soot) * 0.93), smoke * 0.8 * step(0.02, heat));",
    "    dark = vec3(0.016, 0.0145, 0.0135) * (0.5 + 0.9 * roll) * (0.35 + 0.65 * uDay);",
    "    float ed = smoothstep(0.0, 0.05, uv.x) * smoothstep(1.0, 0.95, uv.x); a *= mix(0.75, 1.0, ed);",
    "  } else if (kind < 1.5) {",                                      // THE SHEET OUTSIDE
    "    float y = uv.y; vec2 n1 = nz(vec2(X * 0.15 + sd * 3.7, Y * 0.10 - uT * 0.62 + sd)), n2 = nz(vec2(X * 0.36 - sd, Y * 0.24 - uT * 1.05 + sd * 2.0));",
    "    float x = abs(uv.x - 0.5 + (n1.y - 0.5) * 0.36 * y) * 2.0;",
    "    float wid = 0.92 - 0.42 * y;",
    "    float d = (1.0 - smoothstep(wid - 0.45, wid, x + (n2.x - 0.5) * 0.9 * (0.3 + y)));",
    "    float reach = heat * (0.55 + 0.75 * n1.x);",
    "    d *= smoothstep(reach + 0.12, reach - 0.30, y + (n2.y - 0.5) * 0.55) * smoothstep(0.0, 0.10, y);",
    "    float t = d * (0.92 - 0.55 * y) * (0.55 + 0.55 * n1.x);",
    "    add = bb(clamp(t, 0.0, 0.95)) * d; a = d * 0.72;",
    "  } else if (kind < 2.5) {",                                      // THE SOOT ON THE WALL
    "    float n = nz(vec2(X * 0.10 + sd * 5.0, Y * 0.06 + sd)).x, m = nz(vec2(X * 0.55 + sd, Y * 0.12)).y;",
    "    float x = abs(uv.x - 0.5) * 2.0, w = 0.62 + 0.30 * uv.y;",
    "    a = (1.0 - smoothstep(w - 0.42, w, x + (n - 0.5) * 0.5)) * pow(max(0.0, 1.0 - uv.y), 0.85) * smoothstep(0.0, 0.03, uv.y + 0.02);",
    "    a *= (0.92 + 0.6 * (m - 0.35)) * soot * 1.15; a = clamp(a, 0.0, 0.92); dark = vec3(0.020, 0.0185, 0.0175) * (0.25 + 0.75 * uDay);",
    "  } else {",                                                      // THE LIGHT IT THROWS ON THE WALL
    "    vec2 c = (uv - vec2(0.5, 0.42)) * vec2(2.0, 2.0); float r = length(c);",
    "    float fl = 0.78 + 0.22 * sin(uT * 9.0 + sd * 40.0) * sin(uT * 5.3 + sd * 17.0);",
    "    add = vec3(1.0, 0.36, 0.07) * pow(max(0.0, 1.0 - r), 1.8) * heat * fl * (0.05 + 0.55 * uNight); a = 0.0;",
    "  }",
    "  float lum = max(add.r, max(add.g, add.b)); if (a < 0.004 && lum < 0.004) discard;",
    "  gl_FragColor = vec4(add + dark * a, 1.0);",
    "  #ifdef USE_FOG\n  float fg = smoothstep(fogNear, fogFar, vFogDepth); a *= 1.0 - 0.6 * fg; gl_FragColor.rgb *= 1.0 - 0.6 * fg;\n  #endif",
    "  #include <tonemapping_fragment>", "  #include <colorspace_fragment>",
    "  gl_FragColor.a = a;",
    (THREE.ShaderChunk.fog_pars_fragment || "").indexOf("cbzSmokeOver") >= 0 ? "  #ifdef USE_FOG\n  cbzSmokeOver(gl_FragColor, cbzFogV);\n  #endif" : "",
    "}"].join("\n");

  function noise() {
    // tileable, two channels, soft: one 128 square for every flame
    const S = 128, D = new Uint8Array(S * S * 4); let q = 77; const r = function () { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 4294967296; };
    const ch = function (c) {
      const A = new Float32Array(S * S); let w = 1, sum = 0;
      for (const n of [4, 8, 16, 32]) {
        const L = []; for (let i = 0; i < n * n; i++) L.push(r());
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S * n, v = y / S * n, i = u | 0, j = v | 0, f = u - i, g = v - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), I = (i + 1) % n, J = (j + 1) % n; A[y * S + x] += w * ((L[j * n + i] * (1 - a) + L[j * n + I] * a) * (1 - b) + (L[J * n + i] * (1 - a) + L[J * n + I] * a) * b); }
        sum += w; w *= 0.55;
      }
      for (let i = 0; i < S * S; i++) D[i * 4 + c] = clamp((A[i] / sum - 0.5) * 1.75 + 0.5, 0, 1) * 255;
    };
    ch(0); ch(1); for (let i = 0; i < S * S; i++) { D[i * 4 + 2] = 0; D[i * 4 + 3] = 255; }
    const t = new THREE.DataTexture(D, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  const U = { uT: { value: 0 }, uDay: { value: 1 }, uNight: { value: 0 }, uNz: { value: null }, uWind: { value: new THREE.Vector3() } };
  let M = null;
  function mesh() {
    if (M) return M; if (!CBZ.scene) return null;
    U.uNz.value = noise();
    const D = new Float32Array(CAP * F), ib = new THREE.InstancedInterleavedBuffer(D, F, 1); ib.setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry();
    // (six rows: the sheet of flame is bent as it rises)
    const P = [], I = [], R = 5; for (let j = 0; j <= R; j++) P.push(-0.5, j / R, 0, 0.5, j / R, 0); for (let j = 0; j < R; j++) { const k = j * 2; I.push(k, k + 1, k + 3, k, k + 3, k + 2); }
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    for (let k = 0; k < 3; k++) g.setAttribute("a" + k, new THREE.InterleavedBufferAttribute(ib, 4, k * 4));
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ uniforms: Object.assign({}, THREE.UniformsUtils.clone(THREE.UniformsLib.fog), U), vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
    const o = new THREE.Mesh(g, m); o.name = "roomfire"; o.frustumCulled = false; o.visible = false; o.renderOrder = 7; o.matrixAutoUpdate = false; o.raycast = function () {}; CBZ.scene.add(o);
    M = { o: o, g: g, D: D, ib: ib };
    return M;
  }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "roomfire", order: 43, ready: function () { return !!CBZ.scene; }, make: function () { const q = mesh(); return q ? [q.o] : []; } });

  // ---------------------------------------------------------------- which openings a storey has
  // a cell: a window, or two metres and a half of a glass front
  function cellsOf(b, f) {
    const FH = b.FH || 3.2, gy = b.gy || 0, out = [], yaw = b.frameYaw || 0, c = Math.cos(yaw), s = Math.sin(yaw), hw = (b.w || 10) / 2, hd = (b.d || 10) / 2, y0 = f * FH, y1 = y0 + FH;
    const put = function (face, t, w, a, z) {
      const n = face === 0 ? [0, -1] : face === 1 ? [0, 1] : face === 2 ? [-1, 0] : [1, 0], x = face < 2 ? t : n[0] * hw, q = face < 2 ? n[1] * hd : t;
      out.push({ x: b.ox + x * c + q * s, z: b.oz - x * s + q * c, y: gy + a, w: w, h: z - a, nx: n[0] * c + n[1] * s, nz: -n[0] * s + n[1] * c, lx: x, lz: q });
    };
    const U0 = b.group && b.group.userData && b.group.userData.bld || b;      // (a lot may hold a copy of its building's record)
    for (const o of b.openings || U0.openings || []) {
      if (!o || o.t0 == null || o.y1 < y0 + 0.4 || o.y0 > y1 - 0.4) continue;
      const a = Math.max(o.y0, y0 + 0.05), z = Math.min(o.y1, y1 - 0.05), W = o.t1 - o.t0; if (W < 0.35 || z - a < 0.35) continue;
      const n = Math.max(1, Math.round(W / CELL)); for (let i = 0; i < n; i++) put(o.s, o.t0 + W * (i + 0.5) / n, W / n, a, z);
    }
    if (!out.length) {                                       // (no list of its openings: its panes, or a plain row of windows)
      const P = (b.windows || U0.windows || []).filter(function (g) { return g && g.hw > 0 && g.y > gy + y0 && g.y < gy + y1; });
      if (P.length) { const by = new Map(); for (const g of P) { const flat = g.hd <= g.hw, nx = flat ? 0 : Math.sign(g.x - b.ox) || 1, nz = flat ? Math.sign(g.z - b.oz) || 1 : 0, k = (flat ? "z" + nz : "x" + nx) + Math.round((flat ? g.x : g.z) / CELL); if (!by.has(k)) by.set(k, { x: g.x, z: g.z, y: g.y - g.hh, w: Math.min(CELL, Math.max(g.hw, g.hd) * 2), h: g.hh * 2, nx: nx, nz: nz, lx: g.x - b.ox, lz: g.z - b.oz }); } by.forEach(function (q) { out.push(q); }); }
      else for (let face = 0; face < 4; face++) { const W = face < 2 ? hw * 2 : hd * 2, n = Math.max(1, Math.round(W / 3.4)); for (let i = 0; i < n; i++) put(face, -W / 2 + W * (i + 0.5) / n, 1.2, y0 + 0.95, y0 + 2.45); }
    }
    return out;
  }

  const FLOORS = [];
  function floor(b, f, o) {
    o = o || {};
    for (const q of FLOORS) if (q.b === b && q.f === f && !q.out) return q;
    const C = cellsOf(b, f), hot = !!o.hot, x = o.x != null ? o.x : C.length ? C[(rnd() * C.length) | 0].x : b.ox, z = o.z != null ? o.z : C.length ? C[0].z : b.oz;
    for (const c of C) {
      let d = Math.hypot(c.x - x, c.z - z); if (o.exit) d = Math.min(d, Math.hypot(c.x - o.exit[0], c.z - o.exit[2]) + 2);
      // fuel runs through a storey; a fire goes from room to room
      c.at = hot ? 0.15 + d * 0.11 + rnd() * 1.6 : d * 2.6 + rnd() * 9; c.grow = hot ? 0.7 + rnd() * 1.2 : GROW * (0.7 + rnd() * 0.6); c.burn = BURN + rnd() * MORE + (hot ? 40 : 0); c.die = DIE * (0.7 + rnd() * 0.6);
      c.sd = rnd(); c.heat = 0; c.soot = 0; c.broke = false; c.puff = rnd() * 0.6; c.gone = 0;
      // (not a comb: a room with much in it burns like a torch, the one beside it hardly. By place, a few metres long)
      const u = (c.lx * 0.23 + c.lz * 0.31) + f * 2.7, v = 0.5 + 0.5 * Math.sin(u * 2.1 + 1.3 * Math.sin(u * 0.9 + b.ox)); c.big = 0.42 + 0.95 * v * v + rnd() * 0.28;
    }
    const F0 = { b: b, f: f, sx: x, sz: z, C: C, t: 0, hot: hot, heat: 0, out: false, end: C.reduce(function (m, c) { return Math.max(m, c.at + c.grow + c.burn + c.die); }, 1), seen: 0 };
    FLOORS.push(F0); if (FLOORS.length > (PHONE ? 14 : 40)) { const i = FLOORS.findIndex(function (q) { return q.out; }); if (i >= 0) FLOORS.splice(i, 1); }
    return F0;
  }
  const heat = function (h) { return h ? h.heat : 0; }, over = function (h) { return !h || h.out; };
  function clear(b) { for (let i = FLOORS.length - 1; i >= 0; i--) if (!b || FLOORS[i].b === b) FLOORS.splice(i, 1); dirty = true; }

  // the panes of an opening go with a crack and a fall of glass
  function crack(q, c) {
    c.broke = true; const g0 = q.b.group, L = q.b.windows || g0 && g0.userData && g0.userData.bld && g0.userData.bld.windows; if (!L || !CBZ.cityBreakPane) return; let n = 0;
    for (const g of L) { if (!g || g.shattered || Math.abs(g.y - c.y - c.h / 2) > c.h * 0.7 + 0.4 || Math.abs(g.x - c.x) > c.w * 0.62 + 0.35 || Math.abs(g.z - c.z) > c.w * 0.62 + 0.35) continue; if (n++ > 3) break; try { CBZ.cityBreakPane(g, { x: g.x, y: g.y, z: g.z, dx: c.nx, dz: c.nz, power: 0.45, mass: true, wave: true, bits: n > 1 }); } catch (e) {} }
  }
  let T = 0, dirty = false, turn = 0, spare = 0, lampAt = null, lampK = 0, lampNext = null;
  const W = { x: 1, z: 0, s: 3 };
  function wind() { if (!CBZ.weatherWind) return; try { const w = CBZ.weatherWind(); if (w && isFinite(w.x + w.z)) { const l = Math.hypot(w.x, w.z) || 1; W.x = w.x / l; W.z = w.z / l; W.s = isFinite(+w.speed) ? +w.speed : 3; } } catch (e) {} }

  function step(dt) {
    if (!FLOORS.length) { if (M && M.o.visible) { M.o.visible = false; M.g.instanceCount = 0; } lampAt = null; return; }
    const m = mesh(); if (!m) return;
    T += dt; wind();
    const cam = CBZ.camera && CBZ.camera.position, D = m.D, GP = CBZ.gpuParticles, night = clamp(CBZ.nightAmount || 0, 0, 1), CL = CBZ.collapse;
    let n = 0; spare = Math.min(spare + dt * (PHONE ? 30 : 150), PHONE ? 14 : 60); let bk = 0, bl = null;
    const put = function (c, kind, x, y, z, w, h, heat, soot, off) { if (n >= CAP) return; const o = n++ * F; D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = kind; D[o + 4] = c.nx; D[o + 5] = c.nz; D[o + 6] = w; D[o + 7] = h; D[o + 8] = heat; D[o + 9] = c.sd; D[o + 10] = soot; D[o + 11] = off; };
    // the soot first: everything that burns is drawn over it
    const near = FLOORS.filter(function (q) { q.t += dt; q.d = cam ? Math.hypot(q.b.ox - cam.x, q.b.oz - cam.z, ((q.b.gy || 0) + q.f * (q.b.FH || 3.2) - cam.y) * 0.6) : 0; return true; }).sort(function (a, b) { return a.d - b.d; });
    let work = PHONE ? 1 : 3;
    for (const q of near) {
      let sum = 0;
      for (const c of q.C) {
        const t = q.t - c.at;
        if (t <= 0) { c.heat = 0; continue; }
        const g = c.grow, e = g + c.burn;
        c.heat = t < g ? 0.3 * sm(0, g, t) : t < e ? 0.3 + (0.62 + 0.12 * Math.sin(T * 0.7 + c.sd * 40)) * sm(g, g + 2.2, t) * c.big : (0.3 + 0.62 * c.big) * (1 - sm(e, e + c.die * 0.55, t)) * 0.94 + 0.06 * (1 - sm(e, e + c.die, t));
        c.soot = Math.max(c.soot, 0.35 * sm(g * 0.4, g, t) + 0.65 * sm(g, g + 32, t)); sum += Math.min(1, c.heat);
        if (!c.broke && t > g && work > 0 && q.d < SEEN) { work--; crack(q, c); }
        if (((turn + (c.sd * 64 | 0)) & 31) === 0 && CL && CL.wallStands) c.gone = CL.wallStands(q.b.group, c.x - c.nx * 0.2, c.y + c.h * 0.5, c.z - c.nz * 0.2) ? 0 : 1;
      }
      q.heat = q.C.length ? sum / q.C.length : 0; if (q.t > q.end) { q.out = true; q.heat = 0; }
      if (q.d > SEEN * 2.4) continue;
      for (const c of q.C) if (!c.gone && c.soot > 0.02) put(c, 2, c.x, c.y + c.h * 0.92, c.z, c.w * 1.75, c.h * (2.1 + 1.5 * c.big), 0, c.soot, 0.075);
    }
    for (const q of near) {
      if (q.d > SEEN * 2.4) continue;
      for (const c of q.C) {
        if (c.heat <= 0 && c.soot <= 0.02) continue;
        if (!c.gone) put(c, 0, c.x, c.y, c.z, c.w, c.h, c.heat, c.soot, -0.27);
        else put(c, 0, c.x, c.y, c.z, c.w * 1.25, c.h, c.heat * 0.55, Math.max(0.7, c.soot), -5.5);      // (the back of the storey, black)
        if (c.heat > 0.34) {
          // (where the front is gone one looks into a black storey, with the fire low on its floor behind the edge and more of it farther in)
          if (c.gone) { if (c.sd < 0.75) put(c, 1, c.x, c.y - 0.05, c.z, c.w * (0.6 + 0.5 * c.big), c.h * (0.25 + 0.55 * c.big), Math.min(1, (c.heat - 0.3) * 1.3), 0, -1.2 - 3.5 * c.sd); }
          else put(c, 1, c.x, c.y + c.h * 0.3, c.z, c.w * (0.8 + 0.75 * c.big), c.h * (0.7 + 2.0 * c.big), Math.min(1, (c.heat - 0.3) * 1.5), 0, 0.02);
          if (q.d < SEEN && !c.gone) put(c, 3, c.x, c.y - c.h * 0.9, c.z, c.w * 3.2, c.h * 3.9, Math.min(1, c.heat), 0, 0.12);
        }
        if (cam) { const d = Math.hypot(c.x - cam.x, c.y - cam.y, c.z - cam.z), k = Math.min(1, c.heat) * (1 - d / 55); if (k > bk) { bk = k; bl = c; } }
        if (!GP || q.d > SEEN || c.heat < 0.08) continue;
        c.puff -= dt; if (c.puff > 0) continue;
        const h = Math.min(1, c.heat), far = q.d > 120 ? 2 : 1; if (spare < 2) { c.puff = 0.15; continue; }
        c.puff = (h > 0.4 ? 0.24 : 0.6) * far * (0.7 + rnd() * 0.6) * (PHONE ? 1.7 : 1); spare -= 2;
        const X = c.x + c.nz * (rnd() - 0.5) * c.w * 0.8, Z = c.z - c.nx * (rnd() - 0.5) * c.w * 0.8, Y = c.y + c.h * (0.72 + rnd() * 0.25);
        GP.emit("smoke", { x: X + c.nx * 0.35, y: Y, z: Z + c.nz * 0.35, n: 1, r: 0.25, vx: c.nx * (0.8 + h), vz: c.nz * (0.8 + h), vy: 1.2 + 2.2 * h, vr: 0.4, life: 4.5 + 3 * h, size: 0.8 + 0.5 * h, grow: (3.4 + 4.2 * h) * far, tone: h > 0.35 ? 0.97 : 0.7, op: h > 0.35 ? 0.5 : 0.28, buoy: 1.7, turb: 1.5, temp: h * 0.35, ground: -1e4 });
        if (h > 0.45 && far === 1) { GP.emit("fire", { x: X + c.nx * 0.3, y: c.y + c.h * (0.45 + rnd() * 0.4), z: Z + c.nz * 0.3, n: PHONE ? 1 : 2, r: 0.35, vx: c.nx * 1.1, vz: c.nz * 1.1, vy: 1.6, vr: 0.5, life: 0.8, size: 0.75 * c.big, grow: 0.5, op: 0.85, ground: -1e4 }); spare -= 1; }
        if (rnd() < 0.16 * h) GP.emit("spark", { x: X, y: Y, z: Z, n: 2, r: 0.3, vx: c.nx * 1.5 + W.x, vz: c.nz * 1.5 + W.z, vy: 2.5, vr: 1.4, life: 2.6, size: 0.05, buoy: 1.2 });
        if (rnd() < 0.10 * h) GP.emit("ash", { x: X + c.nx * 2, y: Y + 1, z: Z + c.nz * 2, n: 2, r: 1.5, vx: W.x * W.s * 0.5, vz: W.z * W.s * 0.5, vy: 0.8, vr: 0.8, life: 14, size: 0.05, grow: 0.06, op: 0.8 });
      }
    }
    turn++;
    m.g.instanceCount = n; m.o.visible = n > 0; if (n) { m.ib.clearUpdateRanges(); m.ib.addUpdateRange(0, n * F); m.ib.needsUpdate = true; }
    U.uT.value = T % 3600; U.uNight.value = night; U.uDay.value = 1 - night * 0.93; U.uWind.value.set(W.x * W.s, 0, W.z * W.s);
    lampK += (bk - lampK) * Math.min(1, dt * 4); if (bl) lampAt = bl; if (lampK < 0.02) lampAt = null;
    if (dirty) dirty = false;
  }
  const _l = { x: 0, y: 0, z: 0, k: 0 };
  function lamp() { if (!lampAt) return null; _l.x = lampAt.x + lampAt.nx * 1.6; _l.y = lampAt.y + 1.4; _l.z = lampAt.z + lampAt.nz * 1.6; _l.k = lampK * (0.82 + 0.18 * Math.sin(T * 11) * Math.sin(T * 6.1 + 1)); return _l; }
  CBZ.roomFire = { floors: function () { return FLOORS; }, floor: floor, heat: heat, over: over, clear: clear, lamp: lamp, step: step, stats: function () { return { floors: FLOORS.length, burning: FLOORS.filter(function (q) { return !q.out; }).length, drawn: M ? M.g.instanceCount : 0 }; } };
  if (CBZ.onUpdate) CBZ.onUpdate(34.48, function (dt) { if (dt > 0) step(Math.min(dt, 0.1)); });
})();
