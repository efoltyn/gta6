/* ============================================================
   modes/shark_motes.js: ONE POOL OF SOFT GRAINS for everything in Shark Sim's
   sea that hangs in the water: sand a ray throws up, the breath out of its
   spiracles, silt off the bottom, scraps off a carcass, the sparks a body
   strikes out of the plankton at night. Two draw calls (one that covers, one
   that adds light), fixed arrays, nothing allocated while playing.

     CBZ.sharkMotes.put(x,y,z, vx,vy,vz, life, size, r,g,b,a, o)
        o.drag  1/s, how fast the water stops it   (default 1.6)
        o.fall  m/s it settles at                  (default 0)
        o.grow  size multiplier over its life      (default 1.6)
        o.glow  true = the pool that adds light
     CBZ.sharkMotes.sand(x,y,z, n, spread, up)     a puff of bottom
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.sharkMotes) return;
  const PHONE = !!CBZ.isMobileDevice;

  function dot(soft) {
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const g = c.getContext("2d"), G = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    G.addColorStop(0, "rgba(255,255,255,1)"); G.addColorStop(soft ? 0.35 : 0.2, "rgba(255,255,255," + (soft ? 0.55 : 0.8) + ")"); G.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = G; g.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  }
  function Pool(n, add) {
    const P = {
      n: n, i: 0, live: 0,
      p: new Float32Array(n * 3), c: new Float32Array(n * 4), s: new Float32Array(n),
      v: new Float32Array(n * 3), t: new Float32Array(n), T: new Float32Array(n), s0: new Float32Array(n), g: new Float32Array(n), a: new Float32Array(n), d: new Float32Array(n), f: new Float32Array(n),
    };
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(P.p, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(P.c, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aSize", new THREE.BufferAttribute(P.s, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({ size: 1, map: dot(!add), vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !add });
    mat.name = add ? "shark sim sparks" : "shark sim silt";
    mat.onBeforeCompile = function (sh) {
      sh.vertexShader = "attribute float aSize;\n" + sh.vertexShader.replace("gl_PointSize = size;", "gl_PointSize = size * aSize;");
    };
    mat.customProgramCacheKey = function () { return "shark-motes"; };
    P.mesh = new THREE.Points(geo, mat);
    P.mesh.name = mat.name; P.mesh.frustumCulled = false; P.mesh.renderOrder = 4; P.mesh.visible = false; P.mesh.userData.dynamic = true;
    return P;
  }
  let silt = null, spark = null;
  function pools() {
    if (silt) return true;
    if (!CBZ.scene) return false;
    silt = Pool(PHONE ? 170 : 380, false); spark = Pool(PHONE ? 120 : 260, true);
    CBZ.scene.add(silt.mesh); CBZ.scene.add(spark.mesh);
    return true;
  }
  const NONE = {};
  function put(x, y, z, vx, vy, vz, life, size, r, g, b, a, o) {
    if (!pools()) return;
    o = o || NONE;
    const P = o.glow ? spark : silt, i = P.i; P.i = (i + 1) % P.n;
    P.p[i * 3] = x; P.p[i * 3 + 1] = y; P.p[i * 3 + 2] = z;
    P.v[i * 3] = vx; P.v[i * 3 + 1] = vy; P.v[i * 3 + 2] = vz;
    P.c[i * 4] = r; P.c[i * 4 + 1] = g; P.c[i * 4 + 2] = b; P.c[i * 4 + 3] = 0;
    P.t[i] = 0; P.T[i] = life; P.s0[i] = size; P.g[i] = o.grow == null ? 1.6 : o.grow; P.a[i] = a; P.d[i] = o.drag == null ? 1.6 : o.drag; P.f[i] = o.fall || 0;
    P.live = 1; P.mesh.visible = true;
  }
  const R = Math.random, SAND = { drag: 1.9, fall: 0.10, grow: 2.6 }, GRIT = { drag: 1.2, fall: 0.55, grow: 1 };
  function sand(x, y, z, n, spread, up) {
    if (PHONE) n = Math.ceil(n * 0.6);
    for (let k = 0; k < n; k++) {
      const q = R() * 6.283, w = Math.sqrt(R()) * spread, cs = Math.cos(q), sn = Math.sin(q), e = 0.75 + R() * 0.4;
      if (k % 3) put(x + cs * w * 0.6, y + R() * 0.15, z + sn * w * 0.6, cs * w * 1.4, up * (0.3 + R() * 0.7), sn * w * 1.4, 1.6 + R() * 2.2, 0.35 + R() * 0.45, 0.60 * e, 0.52 * e, 0.38 * e, 0.42, SAND);
      else put(x + cs * w * 0.6, y + R() * 0.15, z + sn * w * 0.6, cs * w * 2.2, up * (0.6 + R()), sn * w * 2.2, 0.8 + R() * 0.8, 0.05 + R() * 0.05, 0.62 * e, 0.55 * e, 0.42 * e, 0.9, GRIT);
    }
  }
  function step(P, dt) {
    if (!P || !P.live) return;
    let n = 0;
    for (let i = 0; i < P.n; i++) {
      if (!(P.T[i] > 0)) continue;
      const t = P.t[i] += dt, k = t / P.T[i];
      if (k >= 1) { P.T[i] = 0; P.s[i] = 0; P.c[i * 4 + 3] = 0; continue; }
      n++;
      const j = i * 3, q = Math.max(0, 1 - P.d[i] * dt);
      P.v[j] *= q; P.v[j + 1] = P.v[j + 1] * q - P.f[i] * dt * P.d[i]; P.v[j + 2] *= q;
      P.p[j] += P.v[j] * dt; P.p[j + 1] += P.v[j + 1] * dt; P.p[j + 2] += P.v[j + 2] * dt;
      P.s[i] = P.s0[i] * (1 + (P.g[i] - 1) * Math.sqrt(k));
      P.c[i * 4 + 3] = P.a[i] * Math.min(1, k * 9) * (1 - k) * (1 - k * 0.4);
    }
    const G = P.mesh.geometry.attributes;
    G.position.needsUpdate = G.color.needsUpdate = G.aSize.needsUpdate = true;
    if (!n) { P.live = 0; P.mesh.visible = false; }
  }
  function clear() { for (const P of [silt, spark]) if (P) { P.T.fill(0); P.s.fill(0); P.live = 0; P.mesh.visible = false; } }
  CBZ.sharkMotes = { put: put, sand: sand, clear: clear, count: function () { return silt ? silt.live + spark.live : 0; } };
  CBZ.onAlways(95, function (dt) {
    if (!silt || !(silt.live || spark.live)) return;
    const g = CBZ.game;
    if (g.mode !== "sharksim" || g.state === "title") { clear(); return; }
    if (g.state === "paused") return;
    dt = !dt || dt > 0.1 ? 0.05 : dt;
    step(silt, dt); step(spark, dt);
  });
})();
