/* ============================================================
   src/deadwater/kit.js: the workshop DEAD WATER is built in.

   The page (games/ocean.html) stands on the shared engine: the body, the sea,
   the sky, the hull, the animals. What is here is only what no shared file
   had: one mesh out of many rusted parts (Mold), soft clouds in the water
   (puffs: silt, blood, torch smoke), bubbles, ropes that hang and drag, and a
   diver's sounds.

   Every file of the game registers with DW.def(); DW.build() runs them in
   script order once the engine is up.
============================================================ */
(function () {
  "use strict";
  const DW = (window.DW = { parts: [] });
  DW.def = function (fn) { DW.parts.push(fn); };
  DW.build = function () { const P = DW.parts; DW.parts = []; for (let i = 0; i < P.length; i++) P[i](); };
})();

DW.def(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  const V3 = THREE.Vector3;

  // ---- numbers -------------------------------------------------------------
  const clamp = DW.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const c01 = DW.c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = DW.lerp = (a, b, t) => a + (b - a) * t;
  DW.ez = (k, dt) => 1 - Math.exp(-k * dt);
  DW.sm = (a, b, v) => { const t = c01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  DW.wrap = (a) => { while (a > Math.PI) a -= 6.283185307; while (a < -Math.PI) a += 6.283185307; return a; };
  const H = (x, z, s) => CBZ.hash01(x, z, s);
  DW.rng = (name) => CBZ.seedStream("deadwater:" + name);
  // smooth value noise, 0..1, the same on every machine
  DW.noise = (x, z, salt) => CBZ.noise2(x, z, 1, salt);

  // ---- painted tiles (canvas, tileable) --------------------------------------
  function tileNoise(x, y, per, salt) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, w = (q) => ((q % per) + per) % per;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return lerp(lerp(H(w(ix), w(iy), salt), H(w(ix + 1), w(iy), salt), u), lerp(H(w(ix), w(iy + 1), salt), H(w(ix + 1), w(iy + 1), salt), u), v);
  }
  function paint(size, fn) {
    const c = document.createElement("canvas"); c.width = c.height = size;
    const g = c.getContext("2d"), im = g.createImageData(size, size), d = im.data, o = [0, 0, 0];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      fn(x / size, y / size, o);
      const q = (y * size + x) * 4;
      d[q] = c01(o[0]) * 255; d[q + 1] = c01(o[1]) * 255; d[q + 2] = c01(o[2]) * 255; d[q + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    return t;
  }
  const fbm = (u, v, per, salt) => tileNoise(u * per, v * per, per, salt) * 0.5 + tileNoise(u * per * 2, v * per * 2, per * 2, salt + 1) * 0.27 +
    tileNoise(u * per * 4, v * per * 4, per * 4, salt + 2) * 0.15 + tileNoise(u * per * 8, v * per * 8, per * 8, salt + 3) * 0.08;
  const T = DW.tex = {};
  const SZ = CBZ.isMobileDevice || CBZ.studio.touchDevice ? 128 : 256;
  // sea-eaten steel: scabs of rust lifting off, streaks running down, the pits between
  T.steel = paint(SZ, (u, v, o) => {
    const a = fbm(u, v, 5, 31), b = fbm(u, v, 14, 47), run = tileNoise(u * 26, v * 3, 26, 53) * (0.4 + 0.6 * tileNoise(u * 26, v * 3, 3, 59));
    const scab = DW.sm(0.47, 0.6, a), pit = DW.sm(0.62, 0.72, b);
    const l = 0.62 + b * 0.5 - scab * 0.16 - pit * 0.22 - run * 0.10;
    o[0] = l * (1 + scab * 0.20); o[1] = l * (1 - scab * 0.10); o[2] = l * (1 - scab * 0.26);
  });
  T.wood = paint(SZ, (u, v, o) => {
    const pl = Math.floor(u * 8), e = Math.abs(u * 8 - pl - 0.5) * 2;
    const g = tileNoise(u * 60, v * 5, 60, 71) * 0.4 + tileNoise(u * 120, v * 10, 120, 73) * 0.2, k = 0.62 + H(pl, 3, 77) * 0.25 + g * 0.35 - DW.sm(0.86, 0.98, e) * 0.5;
    o[0] = k; o[1] = k * 0.97; o[2] = k * 0.9;
  });
  T.sand = paint(SZ, (u, v, o) => {
    const w = fbm(u, v, 4, 81), rip = 0.5 + 0.5 * Math.sin((v * 12 + w * 1.6) * 6.283185), gr = H(Math.floor(u * SZ), Math.floor(v * SZ), 83);
    const l = 0.78 + rip * 0.11 + (w - 0.5) * 0.25 + (gr - 0.5) * 0.10;
    o[0] = l; o[1] = l * 0.985; o[2] = l * 0.95;
  });

  /* ---- MOLD: many parts, one mesh ------------------------------------------
     Parts are set in the frame of the thing (metres), pushed through m when a
     part belongs to something tilted. A corner carries its colour and how much
     open water it sees (occ: 1 outside, 0 the back of a cabin), so a cabin is
     dark until a lamp is brought into it. */
  const _v = new V3(), _n = new V3(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _s = new V3(1, 1, 1), _m = new THREE.Matrix4(), _p = new V3();
  const _c = new THREE.Color();
  class Mold {
    constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.o = []; this.i = []; this.m = null; this.occ = 1; this.tone = 1; }
    vert(x, y, z, nx, ny, nz, u, v, hex) {
      _v.set(x, y, z); _n.set(nx, ny, nz);
      if (this.m) { _v.applyMatrix4(this.m); _n.transformDirection(this.m); }
      this.p.push(_v.x, _v.y, _v.z); this.n.push(_n.x, _n.y, _n.z); this.u.push(u, v);
      _c.setHex(hex); const k = this.tone;
      this.c.push(_c.r * k, _c.g * k, _c.b * k); this.o.push(this.occ);
      return this.p.length / 3 - 1;
    }
    tri(a, b, c) { this.i.push(a, b, c); }
    box(w, h, d, x, y, z, hex, rx, ry, rz) {
      const own = this.m;
      _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e); _p.set(x, y, z);
      _m.compose(_p, _q, _s);
      this.m = own ? own.clone().multiply(_m) : _m.clone();
      const a = w / 2, b = h / 2, c = d / 2, k = 0.42;
      const F = [
        [1, 0, 0, [a, -b, c], [a, -b, -c], [a, b, -c], [a, b, c], d, h], [-1, 0, 0, [-a, -b, -c], [-a, -b, c], [-a, b, c], [-a, b, -c], d, h],
        [0, 1, 0, [-a, b, c], [a, b, c], [a, b, -c], [-a, b, -c], w, d], [0, -1, 0, [-a, -b, -c], [a, -b, -c], [a, -b, c], [-a, -b, c], w, d],
        [0, 0, 1, [-a, -b, c], [a, -b, c], [a, b, c], [-a, b, c], w, h], [0, 0, -1, [a, -b, -c], [-a, -b, -c], [-a, b, -c], [a, b, -c], w, h]];
      const ou = (x * 0.37 + z * 0.61) % 1, ov = (y * 0.53 + x * 0.17) % 1;
      for (const f of F) {
        const uu = f[7] * k, vv = f[8] * k;
        const i0 = this.vert(f[3][0], f[3][1], f[3][2], f[0], f[1], f[2], ou, ov, hex);
        this.vert(f[4][0], f[4][1], f[4][2], f[0], f[1], f[2], ou + uu, ov, hex);
        this.vert(f[5][0], f[5][1], f[5][2], f[0], f[1], f[2], ou + uu, ov + vv, hex);
        this.vert(f[6][0], f[6][1], f[6][2], f[0], f[1], f[2], ou, ov + vv, hex);
        this.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
      }
      this.m = own;
      return this;
    }
    // a, b, c, d round the edge; hexes may differ corner to corner
    quad(a, b, c, d, hex, hexB) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const U = Math.hypot(ux, uy, uz) * 0.42, W = Math.hypot(vx, vy, vz) * 0.42, ou = (a[2] * 0.42) % 1, ov = (a[1] * 0.42) % 1, h2 = hexB == null ? hex : hexB;
      const i = this.vert(a[0], a[1], a[2], nx, ny, nz, ou, ov, hex);
      this.vert(b[0], b[1], b[2], nx, ny, nz, ou + U, ov, hex); this.vert(c[0], c[1], c[2], nx, ny, nz, ou + U, ov + W, h2); this.vert(d[0], d[1], d[2], nx, ny, nz, ou, ov + W, h2);
      this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
      return this;
    }
    // a round bar, pipe or drum from a to b
    cyl(a, b, r0, r1, seg, hex, caps) {
      seg = seg || 8;
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1e-4;
      const t = [dx / L, dy / L, dz / L], ref = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      let ux = ref[1] * t[2] - ref[2] * t[1], uy = ref[2] * t[0] - ref[0] * t[2], uz = ref[0] * t[1] - ref[1] * t[0]; const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
      const wx = t[1] * uz - t[2] * uy, wy = t[2] * ux - t[0] * uz, wz = t[0] * uy - t[1] * ux;
      const i0 = this.p.length / 3, per = 6.283185307 * Math.max(r0, r1) * 0.42;
      for (let k = 0; k <= seg; k++) {
        const g = k / seg * 6.283185307, c = Math.cos(g), s = Math.sin(g), nx = ux * c + wx * s, ny = uy * c + wy * s, nz = uz * c + wz * s;
        this.vert(a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz, k / seg * per, 0, hex);
        this.vert(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, k / seg * per, L * 0.42, hex);
      }
      for (let k = 0; k < seg; k++) { const q = i0 + k * 2; this.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      if (caps !== false) for (let e = 0; e < 2; e++) {
        const P = e ? b : a, r = e ? r1 : r0, sg = e ? 1 : -1, c0 = this.vert(P[0], P[1], P[2], t[0] * sg, t[1] * sg, t[2] * sg, 0.5, 0.5, hex);
        for (let k = 0; k <= seg; k++) { const g = k / seg * 6.283185307, c = Math.cos(g) * r, s = Math.sin(g) * r; this.vert(P[0] + ux * c + wx * s, P[1] + uy * c + wy * s, P[2] + uz * c + wz * s, t[0] * sg, t[1] * sg, t[2] * sg, 0.5 + c, 0.5 + s, hex); }
        for (let k = 0; k < seg; k++) this.i.push(c0, c0 + 1 + k + (e ? 0 : 1), c0 + 1 + k + (e ? 1 : 0));
      }
      return this;
    }
    // a bent bar: rail, pipe run, davit
    pipe(pts, r, hex, seg) { for (let i = 0; i + 1 < pts.length; i++) this.cyl(pts[i], pts[i + 1], r, r, seg || 6, hex, i === 0 || i + 2 === pts.length); return this; }
    // a lump: boulder, coral head, rotten sack
    lump(x, y, z, rx, ry, rz, hex, salt, detail) {
      const g = new THREE.IcosahedronGeometry(1, detail == null ? 1 : detail), P = g.attributes.position, i0 = this.p.length / 3;
      const seen = new Map();
      for (let k = 0; k < P.count; k++) {
        let a = P.getX(k), b = P.getY(k), c = P.getZ(k); const q = Math.round(a * 50) + "," + Math.round(b * 50) + "," + Math.round(c * 50);
        let j = seen.get(q); if (j == null) { j = 0.72 + 0.5 * H(Math.round(a * 50) + salt, Math.round(c * 50) - salt, Math.round(b * 50) + 7); seen.set(q, j); }
        this.vert(x + a * rx * j, y + b * ry * j, z + c * rz * j, a, b, c, (a + c) * rx * 0.5, (b + c * 0.3) * ry * 0.5, hex);
      }
      for (let k = 0; k < P.count; k += 3) {
        const q = (i0 + k) * 3, p = this.p; _v.set(p[q + 3] - p[q], p[q + 4] - p[q + 1], p[q + 5] - p[q + 2]); _n.set(p[q + 6] - p[q], p[q + 7] - p[q + 1], p[q + 8] - p[q + 2]); _v.cross(_n).normalize();
        for (let e = 0; e < 3; e++) { const f = q + e * 3, l = 0.55; this.n[f] = lerp(_v.x, this.n[f], l); this.n[f + 1] = lerp(_v.y, this.n[f + 1], l); this.n[f + 2] = lerp(_v.z, this.n[f + 2], l); }
        this.i.push(i0 + k, i0 + k + 1, i0 + k + 2);
      }
      return this;
    }
    /* TIME ON THE BOTTOM: rust runs through the colour, silt and turf settle on
       whatever faces up. `up` is the world's up in this mold's frame. */
    age(up, o) {
      o = o || {}; const rust = o.rust == null ? 0.7 : o.rust, silt = o.silt == null ? 0.7 : o.silt, sc = new THREE.Color(o.siltHex || 0x8f8a6b), rc = new THREE.Color(o.rustHex || 0x7a4326), gc = new THREE.Color(o.turfHex || 0x5a6b43);
      const p = this.p, n = this.n, c = this.c;
      for (let k = 0; k < p.length; k += 3) {
        const x = p[k], y = p[k + 1], z = p[k + 2];
        const a = DW.noise(x * 0.42 + y * 0.31, z * 0.42 - y * 0.27, 101), b = DW.noise(x * 1.7 + y, z * 1.7 + y * 0.8, 103);
        const uk = n[k] * up.x + n[k + 1] * up.y + n[k + 2] * up.z;
        const r = rust * DW.sm(0.35, 0.72, a * 0.7 + b * 0.3), s = silt * DW.sm(0.35, 0.9, uk) * (0.55 + 0.45 * b), g = silt * 0.6 * DW.sm(0.5, 0.8, b) * DW.sm(-0.1, 0.5, uk), l = 0.78 + 0.34 * a;
        for (let e = 0; e < 3; e++) {
          const q = e === 0 ? "r" : e === 1 ? "g" : "b";
          let v = c[k + e]; v = lerp(v, rc[q], r); v = lerp(v, gc[q], g); v = lerp(v, sc[q], s); c[k + e] = v * l;
        }
      }
      return this;
    }
    geometry() {
      const g = new THREE.BufferGeometry(), nv = this.p.length / 3;
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.p), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.n), 3));
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.u), 2));
      g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(this.c), 3));
      g.setAttribute("occ", new THREE.BufferAttribute(new Float32Array(this.o), 1));
      g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      return g;
    }
    mesh(mat) { const m = new THREE.Mesh(this.geometry(), mat || DW.mat.steel); m.castShadow = m.receiveShadow = true; return m; }
  }
  DW.Mold = Mold;

  /* THE MATERIAL OF THINGS: colour per corner over a painted tile. occ keeps the
     sun and the sky out of a cabin and leaves a lamp its whole strength. */
  function occPatch(sh) {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float occ;\nvarying float vOcc;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvOcc = occ;");
    const chunk = THREE.ShaderChunk.lights_fragment_begin.replace(/getDirectionalLightInfo\( directionalLight, directLight \);/g, "getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= vOcc;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vOcc;")
      .replace("#include <lights_fragment_begin>", chunk)
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= vOcc;");
  }
  function thing(map, o) {
    const m = new THREE.MeshLambertMaterial(Object.assign({ map: map, vertexColors: true, side: THREE.DoubleSide }, o || {}));
    if (!CBZ.studio.touchDevice) { m.bumpMap = map; m.bumpScale = 1.6; }
    m.onBeforeCompile = occPatch; m.customProgramCacheKey = () => "dw-occ";
    m._shared = true;
    return m;
  }
  DW.mat = { steel: thing(T.steel), wood: thing(T.wood), plain: thing(null) };
  DW.occPatch = occPatch;

  /* ---- PUFFS: silt, blood, smoke, spray -------------------------------------
     One instanced sheet of soft discs that face the eye. The lamp lights them,
     so a beam shows in stirred silt and nowhere else. */
  const PN = CBZ.studio.touchDevice ? 260 : 520;
  const P = { n: 0, a: [] };
  const pg = new THREE.InstancedBufferGeometry();
  pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  pg.setIndex([0, 1, 2, 0, 2, 3]);
  const iA = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4), iB = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4), iC = new THREE.InstancedBufferAttribute(new Float32Array(PN), 1);
  iA.setUsage(THREE.DynamicDrawUsage); iB.setUsage(THREE.DynamicDrawUsage); iC.setUsage(THREE.DynamicDrawUsage);
  pg.setAttribute("aPos", iA); pg.setAttribute("aCol", iB); pg.setAttribute("aSeed", iC); pg.instanceCount = 0;
  const PU = DW.puffU = { uLampP: { value: new V3() }, uLampD: { value: new V3(0, 0, 1) }, uLampK: { value: 0 }, uAmb: { value: new THREE.Color(0.5, 0.5, 0.5) }, uFog: { value: new THREE.Vector2(1, 400) } };
  const pm = new THREE.ShaderMaterial({
    uniforms: PU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aPos; attribute vec4 aCol; attribute float aSeed; varying vec4 vC; varying vec2 vP; varying float vS;
      uniform vec3 uLampP, uLampD, uAmb; uniform float uLampK; uniform vec2 uFog;
      void main(){ vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0); vP = position.xy; vS = aSeed; float d = length(mv.xyz);
        vec3 L = aPos.xyz - uLampP; float ld = max(length(L), 0.4); float c = dot(L / ld, uLampD);
        float beam = smoothstep(0.86, 0.96, c) * uLampK * 5.0 / (1.0 + ld * ld * 0.35);
        vC = vec4(aCol.rgb * (uAmb + beam), aCol.a * (1.0 - smoothstep(uFog.x, uFog.y, d)) * smoothstep(0.15, 0.9, d - aPos.w * 0.25));
        float a = aSeed * 6.283; vec2 q = vec2(cos(a) * position.x - sin(a) * position.y, sin(a) * position.x + cos(a) * position.y);
        mv.xy += q * aPos.w; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec4 vC; varying vec2 vP; varying float vS;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + vS * 40.0) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){ float r = length(vP); if (r > 1.0) discard; float s = 1.0 - smoothstep(0.1, 1.0, r + (n(vP * 2.6 + vS * 9.0) - 0.5) * 0.6);
        gl_FragColor = vec4(vC.rgb, vC.a * s); 
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const puffMesh = new THREE.Mesh(pg, pm); puffMesh.frustumCulled = false; puffMesh.renderOrder = 6; puffMesh.name = "dw-puffs"; CBZ.scene.add(puffMesh);
  DW.puff = function (x, y, z, o) {
    let q = P.n < PN ? P.a[P.n] : null;
    if (P.n >= PN) { q = P.a[(Math.random() * PN) | 0]; if (o.keep !== true && q.keep) return null; } else { if (!q) q = P.a[P.n] = {}; P.n++; }
    q.x = x; q.y = y; q.z = z; q.vx = o.vx || 0; q.vy = o.vy || 0; q.vz = o.vz || 0;
    q.s = o.size || 0.3; q.g = o.grow || 0; q.life = q.t = o.life || 2; q.a = o.alpha == null ? 0.4 : o.alpha;
    _c.setHex(o.hex == null ? 0x8a8064 : o.hex); q.cr = _c.r; q.cg = _c.g; q.cb = _c.b;
    q.drag = o.drag == null ? 1.6 : o.drag; q.rise = o.rise || 0; q.sd = Math.random(); q.keep = !!o.keep; q.air = !!o.air; q.glow = o.glow || 0; q.g9 = o.gravity || 0;
    return q;
  };
  DW.puffClear = function () { P.n = 0; };
  DW.puffStep = function (dt) {
    const A = iA.array, B = iB.array, C = iC.array, cur = DW._cur || (DW._cur = { x: 0, y: 0, z: 0 });
    let n = 0;
    for (let i = 0; i < P.n;) {
      const q = P.a[i]; q.t -= dt;
      if (q.t <= 0) { P.n--; P.a[i] = P.a[P.n]; P.a[P.n] = q; continue; }
      const k = Math.exp(-q.drag * dt); q.vx *= k; q.vy = q.vy * k + (q.rise * (1 - k)) - q.g9 * dt; q.vz *= k;
      if (!q.air && DW.current) { DW.current(q.x, q.y, q.z, cur); q.x += cur.x * dt; q.z += cur.z * dt; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.s += q.g * dt; q.g *= Math.exp(-0.5 * dt);
      const f = q.t / q.life, a = q.a * Math.min(1, f * 2.2) * Math.min(1, (1 - f) * 9 + 0.15), j = n * 4;
      A[j] = q.x; A[j + 1] = q.y; A[j + 2] = q.z; A[j + 3] = q.s; const gl = 1 + q.glow * f;
      B[j] = q.cr * gl; B[j + 1] = q.cg * gl; B[j + 2] = q.cb * gl; B[j + 3] = a; C[n] = q.sd; n++; i++;
    }
    pg.instanceCount = n;
    if (n) { iA.needsUpdate = iB.needsUpdate = iC.needsUpdate = true; }
    puffMesh.visible = n > 0;
  };
  DW.puffCount = () => P.n;
  // a kick of silt off the bed, a deck, a shelf
  DW.silt = function (x, y, z, k) {
    const n = Math.max(1, Math.round(3 * k));
    for (let i = 0; i < n; i++) DW.puff(x + (Math.random() - 0.5) * 0.7 * k, y + Math.random() * 0.25, z + (Math.random() - 0.5) * 0.7 * k,
      { vx: (Math.random() - 0.5) * 0.7 * k, vy: 0.1 + Math.random() * 0.4 * k, vz: (Math.random() - 0.5) * 0.7 * k, size: 0.25 + 0.35 * Math.random() * k, grow: 0.22 * k, life: 6 + 6 * Math.random(), alpha: 0.32, drag: 1.1, hex: 0x8c8268 });
    if (DW.siltAdd) DW.siltAdd(x, y, z, k);
  };
  DW.bleed = function (x, y, z, k) {
    const n = Math.max(1, Math.round(4 * k));
    for (let i = 0; i < n; i++) DW.puff(x + (Math.random() - 0.5) * 0.2, y + (Math.random() - 0.5) * 0.2, z + (Math.random() - 0.5) * 0.2,
      { vx: (Math.random() - 0.5) * 0.5, vy: (Math.random() - 0.3) * 0.3, vz: (Math.random() - 0.5) * 0.5, size: 0.12 + 0.2 * Math.random(), grow: 0.20, life: 9 + 7 * Math.random(), alpha: 0.5, drag: 1.4, hex: 0x4a0d0c, rise: 0.02 });
    if (DW.scent) DW.scent(x, y, z, k);
  };

  /* ---- BUBBLES ---------------------------------------------------------------
     Air goes up at the speed of its size, swells as the water over it thins,
     gathers under a ceiling and spills round its edge, and breaks at the top.
     (The city's own pool lives inside its swimmer, city/swim.js; the rise and
     swell are its numbers.) */
  const BN = CBZ.studio.touchDevice ? 220 : 460;
  const bm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshPhongMaterial({ color: 0xd8f0f6, specular: 0xffffff, shininess: 90, transparent: true, opacity: 0.5, depthWrite: false }), BN);
  bm.frustumCulled = false; bm.count = 0; bm.renderOrder = 5; bm.name = "dw-bubbles"; CBZ.scene.add(bm);
  const B = []; const _bm = new THREE.Matrix4();
  const rise = (r) => (r < 0.006 ? 0.23 + r * 12 : Math.min(1.1, 0.71 * Math.sqrt(19.62 * r)));
  CBZ.waterBubbles = DW.bubbles = function (x, y, z, n, r, spread) {
    const top = DW.surfY(x, z); if (y > top - 0.05) return 0;
    spread = spread || 0.1;
    for (let i = 0; i < n && B.length < BN; i++) {
      const q = Math.max(0.002, (r || 0.006) * (0.4 + Math.random() * 1.2));
      B.push({ x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread * 0.7, z: z + (Math.random() - 0.5) * spread, r0: q, d0: Math.max(0, top - y), r: q, ph: Math.random() * 6.28, v: 0, cap: 0, t: 0 });
    }
    return n;
  };
  DW.bubbleClear = () => { B.length = 0; };
  DW.bubbleStep = function (dt) {
    let n = 0; const cur = DW._cur2 || (DW._cur2 = { x: 0, y: 0, z: 0 });
    for (let i = B.length - 1; i >= 0; i--) {
      const b = B[i]; b.t += dt;
      const top = DW.surfY(b.x, b.z), dep = Math.max(0, top - b.y);
      b.r = b.r0 * Math.cbrt((101 + 10 * b.d0) / (101 + 10 * dep));
      b.v += (rise(b.r) - b.v) * DW.ez(7, dt);
      let ny = b.y + b.v * dt;
      if (b.cap <= 0 && DW.ceilAt) { const c = DW.ceilAt(b.x, b.y, b.z, b.v * dt + 0.05); if (c != null) { ny = c - b.r * 0.4; b.cap = 0.9 + Math.random() * 3; b.v = 0; b.sx = (Math.random() - 0.5) * 0.3; b.sz = (Math.random() - 0.5) * 0.3; } }
      if (b.cap > 0) { b.cap -= dt; ny = b.y; b.x += b.sx * dt; b.z += b.sz * dt; }
      b.y = ny; b.ph += dt * (6 + 40 * Math.min(0.02, b.r));
      const w = Math.min(0.02, b.r * 0.8); DW.current(b.x, b.y, b.z, cur);
      b.x += (Math.sin(b.ph) * w * 6 + cur.x) * dt; b.z += (Math.cos(b.ph * 1.3) * w * 6 + cur.z) * dt;
      if (b.y >= top - b.r || b.t > 60) {
        if (b.r > 0.012 && CBZ.waterRippleAt) CBZ.waterRippleAt(b.x, b.z, Math.min(0.5, b.r * 8));
        B[i] = B[B.length - 1]; B.pop(); continue;
      }
      _bm.makeScale(b.r, b.r * (b.r > 0.02 ? 0.62 : 0.88), b.r).setPosition(b.x, b.y, b.z); bm.setMatrixAt(n++, _bm);
    }
    bm.count = n; if (n) bm.instanceMatrix.needsUpdate = true; bm.visible = n > 0;
  };

  /* ---- ROPE: a line with weight, drag and slack ------------------------------ */
  DW.Rope = class {
    constructor(n, r, hex, o) {
      o = o || {}; this.n = n; this.r = r; this.sink = o.sink == null ? 0.6 : o.sink; this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3);
      const S = this.S = o.sides || 5, g = this.g = new THREE.BufferGeometry();
      this.pos = new THREE.BufferAttribute(new Float32Array(n * S * 3), 3).setUsage(THREE.DynamicDrawUsage); this.nor = new THREE.BufferAttribute(new Float32Array(n * S * 3), 3).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("position", this.pos); g.setAttribute("normal", this.nor);
      const ix = []; for (let i = 0; i + 1 < n; i++) for (let k = 0; k < S; k++) { const a = i * S + k, b = i * S + (k + 1) % S; ix.push(a, a + S, b, b, a + S, b + S); }
      g.setIndex(ix);
      this.mesh = new THREE.Mesh(g, o.mat || new THREE.MeshLambertMaterial({ color: hex })); this.mesh.frustumCulled = false; this.mesh.visible = false;
      CBZ.scene.add(this.mesh); this.len = 1; this.cold = true;
    }
    show(on) { this.mesh.visible = !!on; if (!on) this.cold = true; return this; }
    lay(a, b, len) {     // put it at rest between two points at once
      const n = this.n, p = this.p, d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), sag = Math.sqrt(Math.max(0, len * len - d * d)) * 0.45;
      for (let i = 0; i < n; i++) { const t = i / (n - 1), s = 4 * t * (1 - t) * sag; p[i * 3] = a.x + (b.x - a.x) * t; p[i * 3 + 1] = a.y + (b.y - a.y) * t - s; p[i * 3 + 2] = a.z + (b.z - a.z) * t; }
      this.q.set(p); this.len = len; this.cold = false;
    }
    step(dt, a, b, len, o) {
      if (this.cold) this.lay(a, b || a, len);
      this.len = len; o = o || {};
      const n = this.n, p = this.p, q = this.q, L = len / (n - 1), cur = DW._cur3 || (DW._cur3 = { x: 0, y: 0, z: 0 });
      dt = Math.min(dt, 1 / 30); const dr = Math.exp(-(o.air ? 0.8 : 3.2) * dt), g = (o.air ? 9.8 : this.sink) * dt * dt, wet = !o.air;
      if (wet) DW.current(p[0], p[1], p[2], cur);
      for (let i = 0; i < n; i++) {
        const j = i * 3; let x = p[j], y = p[j + 1], z = p[j + 2];
        const up = wet && y > 0.3 ? 9.8 * dt * dt : g;
        const vx = (x - q[j]) * dr + (wet ? cur.x * (1 - dr) * dt : 0), vy = (y - q[j + 1]) * dr - up, vz = (z - q[j + 2]) * dr + (wet ? cur.z * (1 - dr) * dt : 0);
        q[j] = x; q[j + 1] = y; q[j + 2] = z; p[j] = x + vx; p[j + 1] = y + vy; p[j + 2] = z + vz;
      }
      const it = o.it || 10;
      for (let k = 0; k < it; k++) {
        p[0] = a.x; p[1] = a.y; p[2] = a.z; if (b) { const e = (n - 1) * 3; p[e] = b.x; p[e + 1] = b.y; p[e + 2] = b.z; }
        for (let i = 0; i + 1 < n; i++) {
          const j = i * 3, e = j + 3; let dx = p[e] - p[j], dy = p[e + 1] - p[j + 1], dz = p[e + 2] - p[j + 2]; const d = Math.hypot(dx, dy, dz) || 1e-6;
          if (d <= L) continue; const f = (d - L) / d * 0.5; dx *= f; dy *= f; dz *= f; p[j] += dx; p[j + 1] += dy; p[j + 2] += dz; p[e] -= dx; p[e + 1] -= dy; p[e + 2] -= dz;
        }
      }
      p[0] = a.x; p[1] = a.y; p[2] = a.z; if (b) { const e = (n - 1) * 3; p[e] = b.x; p[e + 1] = b.y; p[e + 2] = b.z; }
      if (o.floor) for (let i = 1; i < n - 1; i++) { const j = i * 3, f = DW.bedY(p[j], p[j + 2]) + 0.03; if (p[j + 1] < f) { p[j + 1] = f; q[j] = p[j]; q[j + 1] = f; q[j + 2] = p[j + 2]; } }
    }
    // straight from a list of points (a tight wire, a rode along the bed)
    set(fn) { const o = this._o || (this._o = { x: 0, y: 0, z: 0 }); for (let i = 0; i < this.n; i++) { fn(i / (this.n - 1), o); this.p[i * 3] = o.x; this.p[i * 3 + 1] = o.y; this.p[i * 3 + 2] = o.z; } this.q.set(this.p); this.cold = false; }
    draw() {
      if (!this.mesh.visible) return;
      const n = this.n, S = this.S, p = this.p, P = this.pos.array, N = this.nor.array;
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3; let tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], tz = p[b + 2] - p[a + 2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
        let ux, uy, uz; if (Math.abs(ty) > 0.9) { ux = 0; uy = tz; uz = -ty; } else { ux = -tz; uy = 0; uz = tx; } const m = Math.hypot(ux, uy, uz) || 1; ux /= m; uy /= m; uz /= m;
        const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
        for (let k = 0; k < S; k++) { const g = k / S * 6.283185307, c = Math.cos(g), s = Math.sin(g), j = (i * S + k) * 3, nx = ux * c + wx * s, ny = uy * c + wy * s, nz = uz * c + wz * s; N[j] = nx; N[j + 1] = ny; N[j + 2] = nz; P[j] = p[i * 3] + nx * this.r; P[j + 1] = p[i * 3 + 1] + ny * this.r; P[j + 2] = p[i * 3 + 2] + nz * this.r; }
      }
      this.pos.needsUpdate = this.nor.needsUpdate = true;
    }
    at(i, out) { const j = (i < 0 ? this.n + i : i) * 3; return out.set(this.p[j], this.p[j + 1], this.p[j + 2]); }
  };

  /* ---- SOUND ------------------------------------------------------------------
     Built, not recorded. Three ways in: `body` (your own breath and heart: never
     muffled), `wet` (heard through the water), `air` (heard above it, dull while
     your ears are under). */
  const M = CBZ.micro.sfx, S = DW.snd = { on: false };
  let ctx = null, bus = null, nb = null;
  function up() {
    if (!M.ctx) return false;
    if (!ctx) {
      ctx = M.ctx; bus = {};
      for (const k of ["body", "wet", "air"]) { const g = ctx.createGain(), f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = k === "wet" ? 2600 : 20000; g.connect(f); f.connect(M.master); bus[k] = { g: g, f: f }; }
      const n = ctx.sampleRate * 2; nb = ctx.createBuffer(1, n, ctx.sampleRate); const d = nb.getChannelData(0); let s = 9137; for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = s / 0x3fffffff - 1; }
    }
    return true;
  }
  S.wake = function () { M.resume(); S.on = up(); };
  S.under = function (k) { if (!up()) return; const t = ctx.currentTime; bus.air.f.frequency.setTargetAtTime(k > 0.5 ? 320 : 20000, t, 0.08); bus.air.g.gain.setTargetAtTime(k > 0.5 ? 0.55 : 1, t, 0.1); bus.wet.g.gain.setTargetAtTime(k > 0.5 ? 1 : 0.12, t, 0.1); };
  // the ears themselves: a hurt drum hears through wool
  S.ears = function (k) { if (!up()) return; const t = ctx.currentTime, f = 2600 * Math.pow(0.16, k); bus.wet.f.frequency.setTargetAtTime(f, t, 0.2); bus.body.f.frequency.setTargetAtTime(20000 * Math.pow(0.05, k), t, 0.2); };
  // noise through a band: f0 -> f1, peak at `at` of the way
  const hiss = S.hiss = function (o) {
    if (!up()) return; const t = ctx.currentTime + (o.when || 0), d = o.dur, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = nb; s.loop = true; s.playbackRate.value = o.rate || 1; f.type = o.type || "bandpass"; f.Q.value = o.q || 0.9; f.frequency.setValueAtTime(o.f0, t); f.frequency.linearRampToValueAtTime(o.f1 || o.f0, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain, t + d * (o.at || 0.3)); g.gain.linearRampToValueAtTime(0.0001, t + d);
    s.connect(f); f.connect(g); g.connect(bus[o.bus || "wet"].g); s.start(t, Math.random()); s.stop(t + d + 0.03);
  };
  const tone = S.tone = function (o) {
    if (!up()) return; const t = ctx.currentTime + (o.when || 0), d = o.dur, s = ctx.createOscillator(), g = ctx.createGain();
    s.type = o.type || "sine"; s.frequency.setValueAtTime(o.f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(12, o.f1 || o.f0), t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t + Math.max(0.004, d * (o.at || 0.06))); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(g); g.connect(bus[o.bus || "wet"].g); s.start(t); s.stop(t + d + 0.03);
  };
  // a held voice: {set(freq, gain), stop()}
  S.held = function (o) {
    if (!up()) return null; const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = nb; s.loop = true; s.playbackRate.value = o.rate || 1; f.type = o.type || "bandpass"; f.Q.value = o.q || 0.8; f.frequency.value = o.f || 400; g.gain.value = 0;
    s.connect(f); f.connect(g); g.connect(bus[o.bus || "wet"].g); s.start();
    return { set(fr, v) { const t = ctx.currentTime; if (fr) f.frequency.setTargetAtTime(fr, t, 0.07); g.gain.setTargetAtTime(Math.max(0, v), t, 0.07); }, stop() { g.gain.setTargetAtTime(0, ctx.currentTime, 0.08); try { s.stop(ctx.currentTime + 0.5); } catch (e) {} } };
  };
  S.near = (d, r) => c01(1 - d / r) ** 1.6;
  const vol = (at, r) => { const e = CBZ.camera.position; return at ? S.near(Math.hypot(at.x - e.x, at.y - e.y, at.z - e.z), r) : 1; };
  // breathing on a regulator: the valve cracks, air rushes in through a tight throat; out, it goes past the ears as bubbles
  S.inhale = (d, k, stiff) => { hiss({ bus: "body", dur: d, f0: 1500 - 500 * stiff, f1: 2300 - 900 * stiff, q: 1.4 + stiff * 2, gain: 0.10 + 0.10 * k, at: 0.25 }); hiss({ bus: "body", dur: 0.05, f0: 3200, gain: 0.08, q: 2 }); if (stiff > 0.4) tone({ bus: "body", dur: d, f0: 190, f1: 150, gain: 0.02 * stiff, type: "sawtooth", at: 0.3 }); };
  S.exhale = (d, k) => { hiss({ bus: "body", dur: d, f0: 620, f1: 330, q: 0.7, gain: 0.10 + 0.08 * k, at: 0.15 }); const n = Math.round(d * 13); for (let i = 0; i < n; i++) { const f = 190 + Math.random() * 420; tone({ bus: "body", when: d * (i + Math.random()) / n, dur: 0.05 + Math.random() * 0.06, f0: f, f1: f * 1.7, gain: 0.035 + Math.random() * 0.045, at: 0.2 }); } };
  S.gasp = () => { hiss({ bus: "body", dur: 0.55, f0: 900, f1: 1900, q: 0.8, gain: 0.3, at: 0.7 }); hiss({ bus: "body", when: 0.65, dur: 0.5, f0: 900, f1: 500, q: 0.8, gain: 0.16 }); };
  S.pop = () => { tone({ bus: "body", dur: 0.16, f0: 2100, f1: 2900, gain: 0.035, at: 0.5 }); hiss({ bus: "body", when: 0.15, dur: 0.05, f0: 1500, q: 1, gain: 0.22 }); tone({ bus: "body", when: 0.15, dur: 0.07, f0: 260, f1: 90, gain: 0.25 }); };
  S.squeal = (k) => tone({ bus: "body", dur: 0.5, f0: 3300 + 500 * k, f1: 3500 + 700 * k, gain: 0.006 + 0.022 * k, at: 0.5 });
  S.heart = (k) => { tone({ bus: "body", dur: 0.16, f0: 62, f1: 36, gain: 0.10 + 0.28 * k }); tone({ bus: "body", when: 0.22, dur: 0.16, f0: 54, f1: 32, gain: 0.07 + 0.2 * k }); };
  S.splash = (at, k) => { const v = vol(at, 70) * k; if (v < 0.01) return; hiss({ bus: "air", dur: 0.7 + 0.5 * k, f0: 1900, f1: 500, q: 0.4, gain: 0.5 * v, at: 0.05 }); hiss({ bus: "wet", dur: 0.9, f0: 500, f1: 160, q: 0.6, gain: 0.5 * v, at: 0.05 }); };
  S.thud = (at, k, b) => { const v = vol(at, 60) * k; if (v < 0.01) return; tone({ bus: b || "wet", dur: 0.35, f0: 95, f1: 34, gain: 0.55 * v }); hiss({ bus: b || "wet", dur: 0.22, f0: 420, f1: 140, gain: 0.3 * v, at: 0.04 }); };
  S.clank = (at, k, b) => { const v = vol(at, 60) * k; if (v < 0.01) return; for (const f of [410, 1130, 1870]) tone({ bus: b || "wet", dur: 0.5, f0: f * (0.96 + Math.random() * 0.08), gain: 0.10 * v * 410 / f + 0.02 * v, at: 0.01 }); hiss({ bus: b || "wet", dur: 0.06, f0: 2400, gain: 0.25 * v }); };
  // old steel taking a load: slow, rising, broken
  S.groan = (at, k) => { const v = vol(at, 110) * k; if (v < 0.01 || !up()) return; const n = 3 + (Math.random() * 3 | 0); let w = 0; for (let i = 0; i < n; i++) { const d = 0.35 + Math.random() * 0.8, f = 48 + Math.random() * 70; tone({ dur: d, when: w, f0: f, f1: f * (0.8 + Math.random() * 0.7), gain: 0.22 * v, type: "sawtooth", at: 0.4 }); tone({ dur: d, when: w, f0: f * 3.02, f1: f * 3.6, gain: 0.05 * v, type: "triangle", at: 0.5 }); w += d * 0.7; } };
  S.gull = (at) => { const v = vol(at, 120); if (v < 0.03) return; for (let i = 0; i < 3; i++) tone({ bus: "air", when: i * 0.26, dur: 0.2, f0: 1500, f1: 900 - i * 40, gain: 0.05 * v, type: "triangle", at: 0.2 }); };
  S.click = (at, k) => { const v = vol(at, 90) * k; if (v < 0.02) return; for (let i = 0; i < 9; i++) hiss({ when: i * (0.03 + 0.012 * Math.random()), dur: 0.012, f0: 2500, q: 3, gain: 0.3 * v, at: 0.1 }); };
  S.whistle = (at, k) => { const v = vol(at, 120) * k; if (v < 0.02) return; const f = 1300 + Math.random() * 700; tone({ dur: 0.35, f0: f, f1: f * 1.6, gain: 0.05 * v, at: 0.4 }); tone({ when: 0.33, dur: 0.3, f0: f * 1.6, f1: f * 1.05, gain: 0.045 * v, at: 0.3 }); };
  S.orca = (at, k) => { const v = vol(at, 170) * k; if (v < 0.02) return; const f = 620 + Math.random() * 260; tone({ dur: 0.8, f0: f, f1: f * 1.9, gain: 0.07 * v, type: "triangle", at: 0.5 }); tone({ dur: 0.8, f0: f * 2.01, f1: f * 3.7, gain: 0.03 * v, at: 0.5 }); };
  S.deep = (k) => { tone({ dur: 3.4, f0: 27, f1: 41, gain: 0.5 * k, at: 0.5 }); tone({ dur: 3.4, f0: 55, f1: 80, gain: 0.16 * k, type: "triangle", at: 0.6 }); };
  S.ping = (k) => tone({ bus: "air", dur: 0.7, f0: 1180, f1: 1120, gain: 0.05 * (k || 1), at: 0.02 });
  S.coin = () => { for (let i = 0; i < 3; i++) tone({ bus: "air", when: i * 0.07, dur: 0.22, f0: 1900 + i * 420, gain: 0.035, at: 0.02 }); };
  S.thunder = (k) => { hiss({ bus: "air", dur: 3.2, f0: 260, f1: 60, q: 0.3, type: "lowpass", gain: 0.9 * k, at: 0.06 }); };

  // ---- hands on a rig -----------------------------------------------------------
  // turn a head: o keeps the angles between frames, because the walk writes the neck too
  DW.lookTo = function (o, rig, yaw, pitch, k, dt) { const e = DW.ez(k, dt); o.lkY = (o.lkY || 0) + (yaw - (o.lkY || 0)) * e; o.lkX = (o.lkX || 0) + (pitch - (o.lkX || 0)) * e; rig.neck.rotation.y = o.lkY; rig.neck.rotation.x = o.lkX; };
  // a mesh made of a few plain shapes, for things worn and carried
  DW.toy = function (fn, mat) { const m = new Mold(); fn(m); return m.mesh(mat || DW.mat.plain); };
});
