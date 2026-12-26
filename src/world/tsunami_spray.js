/* ============================================================
   world/tsunami_spray.js: WHAT A FLOOD THROWS UP.

   Little, and only where water meets something: against a wall it is driving
   into (it climbs by v squared over 2g and falls back), off the nose where
   that trips over a kerb, at the foot of a fall, and torn from the crest
   while the wave is still at sea. Sheets of drops with a little mist in them,
   the colour of the water they came out of. (Before it there were a thousand
   and more shaded balls: a flood behind a hedge of cauliflowers.)

   One draw, a pool of quads, moved here (they are few), spawned from the
   attached flow (world/tsunami_runup.js).

     CBZ.tsuWhite.attach(parent) .detach() .seaFront({cx, cz, dx, dz, s, half}|null) .burst({x, z, dx, dz, width, y, H}) .stats()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE, PHONE = CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice, MAX = PHONE ? 210 : 900, EDGE = new Int32Array(1500);
  const P = new Float32Array(MAX * 12);            // x y z size, vx vy vz grow, age life seed alpha
  let mesh = null, iA = null, iB = null, parent = null, sea = null, n = 0, acc = 0, born = 0;
  const rnd = Math.random;                          // (for the eye only)

  // four spatters in one picture: drops thick in the middle, single ones far out, a breath of mist under them
  function atlas() {
    const N = 256, C = 128, D = new Uint8Array(N * N * 4), A = new Float32Array(N * N); let s = 91; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let c = 0; c < 4; c++) {
      const ox = (c & 1) * C, oy = (c >> 1) * C, put = (x, y, q, a) => { const R = Math.ceil(q); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const X = Math.round(x) + i, Y = Math.round(y) + j; if (X < 2 || Y < 2 || X > C - 3 || Y > C - 3) continue; const d = Math.hypot(X - x, Y - y) / q; if (d < 1) { const k = (oy + Y) * N + ox + X; A[k] = Math.min(1, A[k] + a * (1 - d * d)); } } };
      for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = Math.pow(r(), 0.7) * 38; put(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 8 + r() * 15, 0.16); }
      for (let i = 0; i < 520; i++) { const a = r() * 6.28, d = Math.pow(r(), 0.62) * 56, q = 0.8 + 2.4 * Math.pow(r(), 3) * (1 - d / 70); put(64 + Math.cos(a) * d, 64 + Math.sin(a) * d * (0.8 + 0.2 * r()), q, 0.35 + 0.5 * r()); }
    }
    for (let k = 0; k < N * N; k++) { D[k * 4] = D[k * 4 + 1] = D[k * 4 + 2] = 255; D[k * 4 + 3] = Math.round(A[k] * 255); }
    const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; t.name = "flood spray";
    return t;
  }
  function material() {
    const L = CBZ.waterLightUniforms ? CBZ.waterLightUniforms() : {};
    return new THREE.ShaderMaterial({
      name: "flood spray", transparent: true, depthWrite: false, fog: true,
      uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), { uMap: { value: atlas() }, uKeyDir: L.uKeyDir, uKeyRad: L.uKeyRad, uSkyAmb: L.uSkyAmb }),
      vertexShader: [
        "attribute vec4 iA; attribute vec4 iB; varying vec2 vUv; varying vec2 vK;",
        "#include <fog_pars_vertex>",
        "void main() {",
        "  float c = floor(iB.x * 3.999), a = iB.x * 40.0, u = iB.y;",
        "  vUv = (uv * 0.98 + 0.01 + vec2(mod(c, 2.0), floor(c * 0.5))) * 0.5; vK = vec2(iB.z, iB.w);",
        "  vec2 q = position.xy * iA.w * vec2(1.0, 1.0 + 0.7 * u); q = vec2(cos(a) * q.x - sin(a) * q.y, sin(a) * q.x + cos(a) * q.y);",
        "  vec4 mvPosition = viewMatrix * vec4(iA.xyz, 1.0); mvPosition.xy += q;",
        "  gl_Position = projectionMatrix * mvPosition;",
        "  #include <fog_vertex>",
        "}"].join("\n"),
      fragmentShader: [
        "uniform sampler2D uMap; uniform vec3 uKeyDir; uniform vec3 uKeyRad; uniform vec3 uSkyAmb; varying vec2 vUv; varying vec2 vK;",
        "#include <fog_pars_fragment>",
        "void main() {",
        "  float t = texture2D(uMap, vUv).a, a = t * vK.x; if (a < 0.012) discard;",
        "  vec3 col = mix(vec3(0.27, 0.225, 0.165), vec3(0.66, 0.65, 0.61), vK.y) * (uKeyRad * (0.30 + 0.25 * max(uKeyDir.y, 0.0)) + uSkyAmb);",
        "  gl_FragColor = vec4(col, a);",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "  #include <fog_fragment>",
        "}"].join("\n"),
    });
  }
  let white = null;
  function build() {
    if (mesh) return;
    const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.setIndex(q.index); g.setAttribute("position", q.attributes.position); g.setAttribute("uv", q.attributes.uv);
    iA = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); iB = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); iA.setUsage(THREE.DynamicDrawUsage); iB.setUsage(THREE.DynamicDrawUsage); g.setAttribute("iA", iA); g.setAttribute("iB", iB); g.instanceCount = 0;
    white = new Float32Array(MAX);
    mesh = new THREE.Mesh(g, material()); mesh.name = "flood spray"; mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.userData.dynamic = true;
    if (CBZ.programTicket) CBZ.programTicket(mesh);
  }
  // w: 0 mud .. 1 white
  function throwUp(x, y, z, vx, vy, vz, size, grow, life, alpha, w) {
    let i = n;
    if (n < MAX) n++; else { i = 0; let b = -1; for (let k = 0; k < MAX; k += 7) { const f = P[k * 12 + 8] / P[k * 12 + 9]; if (f > b) { b = f; i = k; } } }
    const o = i * 12; P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = size; P[o + 4] = vx; P[o + 5] = vy; P[o + 6] = vz; P[o + 7] = grow; P[o + 8] = 0; P[o + 9] = life; P[o + 10] = rnd(); P[o + 11] = alpha; white[i] = w; born++;
  }
  const _s = {};
  function spawn(F, dt) {
    const c = CBZ.camera && CBZ.camera.position; if (!c) return;
    // against walls: the side the water drives into
    const B = F.blocks;
    for (let m = 0; m < 10 && B.length; m++) {
      const b = B[(rnd() * B.length) | 0];
      if (b.fallen || !(b.hv2Now > 3) || Math.hypot(b.x - c.x, b.z - c.z) > 190 || !b.rim.length) continue;
      for (let t = 0; t < 3; t++) {
        const k = b.rim[(rnd() * b.rim.length) | 0], h = F.h[k]; if (h < 0.3) continue;
        const x = F.x0 + (k % F.n + 0.5) * F.cell, z = F.z0 + (((k / F.n) | 0) + 0.5) * F.cell, lx = x - b.x, lz = z - b.z, ex = Math.abs(lx) / (b.w * 0.5), ez = Math.abs(lz) / (b.d * 0.5), nx = ex > ez ? Math.sign(lx) : 0, nz = ex > ez ? 0 : Math.sign(lz), v = -(F.u[k] * nx + F.v[k] * nz);
        if (v < 1.6) continue;
        const fx = nx ? b.x + nx * (b.w * 0.5 + 0.25) : x + (rnd() - 0.5) * F.cell, fz = nz ? b.z + nz * (b.d * 0.5 + 0.25) : z + (rnd() - 0.5) * F.cell, up = v * (0.55 + 0.6 * rnd()), young = F.arrive[k] >= 0 && F.t - F.arrive[k] < 3.5 ? 1.5 : 0.7;
        throwUp(fx, F.zb[k] + h * (0.75 + 0.3 * rnd()), fz, nx * 0.7 + (rnd() - 0.5) * 1.6, up * young, nz * 0.7 + (rnd() - 0.5) * 1.6, 0.5 + 0.18 * v, 1.1 + 0.3 * v, 0.55 + 0.12 * v, 0.75, 0.35 + 0.3 * rnd());
      }
    }
    /* THE EDGE. It falls over its own feet: all along it lumps and sheets of dirty
       water are thrown forward and up, by the dozen where he can see it. */
    const t = F.t, n0 = F.n, N = n0 * n0, A = F.arrive; let e = 0;
    for (let k = 0; k < N; k++) {
      const w = A[k]; if (w < 0 || t - w > 1.5 || F.h[k] < 0.06) continue; const sp = F.u[k] * F.u[k] + F.v[k] * F.v[k]; if (sp < 3.2) continue;
      const x = F.x0 + (k % n0 + 0.5) * F.cell, z = F.z0 + (((k / n0) | 0) + 0.5) * F.cell, d = Math.abs(x - c.x) + Math.abs(z - c.z); if (d > 190 || rnd() * d > 34) continue;      // (thick where he is, thinner far off)
      EDGE[e++] = k; if (e >= EDGE.length) break;
    }
    const many = Math.min(e, PHONE ? 9 : 34);
    for (let m = 0; m < many; m++) {
      const k = EDGE[(rnd() * e) | 0], x = F.x0 + (k % n0 + rnd()) * F.cell, z = F.z0 + (((k / n0) | 0) + rnd()) * F.cell, u = F.u[k], v = F.v[k], sp = Math.hypot(u, v), big = Math.min(1.5, sp / 4), up = rnd();
      throwUp(x + u * 0.25, F.zb[k] + 0.9 + 1.3 * rnd() * big, z + v * 0.25, u * (0.9 + 0.6 * rnd()), (1.6 + 4.2 * up * up) * big, v * (0.9 + 0.6 * rnd()), (0.9 + 1.3 * rnd()) * big, 2.1, 0.55 + 0.5 * rnd(), 0.95, 0.25 + 0.6 * rnd());
    }
    /* WHAT STANDS IN THE WAY: a sheet goes up it when the edge comes, higher than
       a man; then it hisses round it as long as it runs. */
    const L = CBZ.tsuSheet && CBZ.tsuSheet.posts ? CBZ.tsuSheet.posts() : null;
    if (L) for (let m = 0; m < L.length; m++) {
      const o = L[m], k = F.cellAt(o[1], o[2]); if (k < 0) continue; const u = F.u[k], v = F.v[k], sp = Math.hypot(u, v), h = F.h[k]; if (sp < 1.4 || h < 0.12) continue;
      const age = A[k] >= 0 ? t - A[k] : 99, fresh = age < 2.6; if (rnd() > (fresh ? 0.85 : 0.07 * Math.min(2.2, sp / 2.5))) continue;
      const r = o[3], sx = -v / sp, sz = u / sp;
      for (let q = fresh ? (PHONE ? 1 : 3) : 1; q > 0; q--) { const l = (rnd() - 0.5) * 2 * r; throwUp(o[1] - u / sp * r * 0.8 + sx * l, F.zb[k] + h + 0.2 * rnd(), o[2] - v / sp * r * 0.8 + sz * l, u * 0.25 + sx * l * 1.6, (fresh ? 2.2 + 3.2 * rnd() : 0.7 + 1.1 * rnd()) * Math.min(1.5, sp / 4), v * 0.25 + sz * l * 1.6, (fresh ? 1.0 : 0.45) + 0.3 * r * rnd(), fresh ? 2.6 : 1.1, fresh ? 0.8 : 0.4, 0.95, 0.45 + 0.45 * rnd()); }
    }
    // the crest at sea: spindrift along the line, larger the farther it is
    if (sea && sea.s < 4) for (let m = 0; m < 5; m++) {
      const l = (rnd() - 0.5) * 2 * Math.min(sea.half, 260), x = sea.cx + sea.dx * sea.s - sea.dz * l, z = sea.cz + sea.dz * sea.s + sea.dx * l, d = Math.hypot(x - c.x, z - c.z); if (d > 420 || (CBZ.waterField && CBZ.waterField.shoreAt && CBZ.waterField.shoreAt(x, z) > -4)) continue;
      const y = CBZ.waterFieldMeanY ? CBZ.waterFieldMeanY() : 0, k = Math.max(1, d / 90);
      throwUp(x, y - 0.6 + rnd(), z, sea.dx * 5, 1.5 + 2 * rnd(), sea.dz * 5, 1.4 * k, 2.2 * k, 0.9 + 0.5 * rnd(), 0.4, 0.9);
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(48.4, function (dt) {
    if (!parent || !mesh) return;
    const F = CBZ.tsuRunup && CBZ.tsuRunup.current ? CBZ.tsuRunup.current() : null;
    acc += dt; if (F && acc > 0.05) { spawn(F, acc); acc = 0; }
    const a = iA.array, b = iB.array;
    for (let i = n - 1; i >= 0; i--) {
      const o = i * 12, t = (P[o + 8] += dt), L = P[o + 9];
      if (t >= L) { const l = --n; if (l !== i) { P.copyWithin(o, l * 12, l * 12 + 12); white[i] = white[l]; } continue; }
      P[o + 5] -= 9.81 * dt; const e = Math.exp(-0.7 * dt); P[o + 4] *= e; P[o + 6] *= e; P[o] += P[o + 4] * dt; P[o + 1] += P[o + 5] * dt; P[o + 2] += P[o + 6] * dt; P[o + 3] += P[o + 7] * dt;
    }
    for (let i = 0; i < n; i++) { const o = i * 12, q = i * 4, u = P[o + 8] / P[o + 9]; a[q] = P[o]; a[q + 1] = P[o + 1]; a[q + 2] = P[o + 2]; a[q + 3] = P[o + 3]; b[q] = P[o + 10]; b[q + 1] = u; b[q + 2] = P[o + 11] * Math.min(1, u * 8) * (1 - u) * (1.25 - 0.25 * u); b[q + 3] = white[i]; }
    mesh.geometry.instanceCount = n; mesh.visible = n > 0; if (n) { iA.needsUpdate = iB.needsUpdate = true; }
  });
  CBZ.tsuWhite = {
    attach(p) { build(); parent = p || CBZ.scene; if (mesh.parent !== parent) parent.add(mesh); },
    detach() { parent = null; sea = null; n = 0; if (mesh) { mesh.visible = false; if (mesh.parent) mesh.parent.remove(mesh); } },
    seaFront(s) { sea = s && isFinite(s.s) ? s : null; },
    burst(s) { if (!mesh || !s) return; const w = s.width || 60; for (let i = 0; i < 40; i++) { const l = (rnd() - 0.5) * w; throwUp(s.x - (s.dz || 0) * l, (s.y || 0) + 0.5 + rnd() * Math.min(3, s.H || 2), s.z + (s.dx || 0) * l, (s.dx || 0) * 5, 2 + 4 * rnd(), (s.dz || 0) * 5, 1.2, 2.6, 0.9 + 0.5 * rnd(), 0.6, 0.8); } },
    materials() { build(); return [mesh.material]; },
    stats: () => ({ live: n, cap: MAX, born, attached: !!parent }),
  };
})();
