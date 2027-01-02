/* ============================================================
   world/tsunami_sheet.js: THE FLOOD ITSELF, as one sees it.

   The flow over the land (world/tsunami_runup.js) is a depth and a current in
   squares of two to three metres. It was drawn as one corner a square with a
   breaking wave of its own laid along its edge (tubes of lumps, balls of
   foam): a white hedge with a cow's hide, and flat brown plates behind it.

   What one sees of the real thing (film/refs/tsunami.md) is the water's own
   surface: brown-black, opaque, with a blunt dirty nose half a metre to three
   metres high that comes on in tongues, a skin that boils and draws streaks
   the way it runs, a rolling lip where it meets a wall, a hollow behind it,
   and little white. So that is what this is: ONE surface, laid where the lens
   looks.

   THE MESH is a fan before the eye: its spokes stand in the angle of the lens
   and its rings grow with their distance, so a corner is a hand wide at one's
   feet and two metres at a hundred metres. Looking down from the air it opens
   to the whole round. It does not move: it is laid out in the vertex program.

   ITS HEIGHT is read off the flow with a cubic filter (nothing of the squares
   shows), and at the edge it does not run out in a wedge as wide as a square:
   it keeps the depth behind it and comes down in a nose, broken into tongues.
   Under walls the street's water goes on, so no gap opens along a house.

   ITS SKIN is carried by the current of each place (two pictures of one
   pattern, each drifting for a second and a half and then taking over from
   the other), and drawn out along it into streaks. Mud lit by the scene's own
   sun and sky, the sky on it only at flat angles. Foam: thin, cream, in the
   streaks, at the nose, along walls and where it runs fast.

   Out at sea it lies over the sea's own sheet only as far as that is brown
   (world/tsunami_silt.js), and fades into it.

     CBZ.tsuSheet.sync(parent)   once a frame while a field is attached (water_spec.js calls it)
     CBZ.tsuSheet.field()        {tex, bed} of the attached field, for the sea's sheet
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const PHONE = CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice;
  const DRY = -0.3;                       // m of "depth" a dry square next to water counts as

  // ---- a number as sixteen bits, thousands of them a picture ------------------
  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  function half(v) {
    f32[0] = v; const b = u32[0], s = (b >>> 16) & 0x8000, e = ((b >>> 23) & 255) - 112;
    return e <= 0 ? s : e >= 31 ? s | 0x7bff : s | (e << 10) | ((b >>> 13) & 0x3ff);
  }

  /* THE FLOW AS PICTURES. a: surface, depth, current x, current z, a square a
     texel; a dry square carries the surface of the water beside it, so that
     the nose has something to fall from. b: the ground, and what stands on it. */
  const S = { F: null, a: null, da: null, b: null, db: null, E: null, D: null, U: null, V: null, k: null, t: -1, bed: -1, hm: -1 };
  function textures(F) {
    const n = F.n, N = n * n;
    if (S.F !== F || !S.a) {
      if (S.a) { S.a.dispose(); S.b.dispose(); }
      const mk = (d) => { const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.needsUpdate = true; return t; };
      S.F = F; S.da = new Uint16Array(N * 4); S.db = new Uint16Array(N * 4); S.a = mk(S.da); S.b = mk(S.db); S.a.name = "tsunami flow"; S.b.name = "tsunami ground";
      S.E = new Float32Array(N); S.D = new Float32Array(N); S.U = new Float32Array(N); S.V = new Float32Array(N); S.k = new Uint8Array(N); S.t = -1; S.bed = -1; S.hm = -1;
    }
    const down = F.fallenCount || 0;
    if (S.bed !== down) {
      S.bed = down;
      for (let k = 0; k < N; k++) { const b = F.bid[k], o = k * 4; S.db[o] = half(F.zb[k]); S.db[o + 1] = half(b >= 0 && F.blocks[b] && !F.blocks[b].fallen ? 1 : 0); S.db[o + 3] = 0; }
      S.b.needsUpdate = true;
    }
    if (S.t === F.t) return S;
    S.t = F.t;
    // how high it ever stood here, for the mud, and how many seconds it has been here (a front is young water): five times a second
    if (F.t - S.hm > 0.2 || F.t < S.hm) { S.hm = F.t; for (let k = 0; k < N; k++) { const o = k * 4, w = F.arrive[k]; S.db[o + 2] = half(F.forced[k] ? 2 : F.hmax[k]); S.db[o + 3] = half(F.forced[k] ? 60 : w >= 0 ? Math.min(60, F.t - w) : 0); } S.b.needsUpdate = true; }
    const E = S.E, D = S.D, U = S.U, V = S.V, K = S.k, h = F.h, zb = F.zb, u = F.u, v = F.v, bid = F.bid, B = F.blocks, arr = F.arrive;
    for (let k = 0; k < N; k++) {
      const b = bid[k], wall = b >= 0 && B[b] && !B[b].fallen;
      if (!wall && h[k] > 0.02) {
        /* THE BORE'S OWN HEIGHT. In squares this wide the flow's front is a ramp
           of fifteen metres; the real one is a step. Where water has just come
           in and runs, it is shown chest to head high. */
        const age = arr[k] >= 0 && !F.forced[k] ? F.t - arr[k] : 99, d = h[k]; let l = d;
        if (age < 9 && d < 2.3) { const s = Math.min(1, Math.max(0, (Math.sqrt(u[k] * u[k] + v[k] * v[k]) - 0.4) / 2.6)); l = d + 1.75 * s * (1 - d / 2.3) * Math.min(1, d * 22) * Math.min(1, (9 - age) / 4); }
        E[k] = zb[k] + l; D[k] = l; U[k] = u[k]; V[k] = v[k]; K[k] = 1; }
      else { E[k] = zb[k]; D[k] = wall ? -1 : -1; U[k] = V[k] = 0; K[k] = wall ? 3 : 0; }
    }
    // three squares out from the water: its surface goes on; under a wall its depth does too
    for (let p = 0; p < 3; p++) {
      const mark = p + 4;
      for (let j = 1; j < n - 1; j++) for (let i = 1, k = j * n + 1; i < n - 1; i++, k++) {
        const q = K[k];
        if (q === 1 || q >= 4) continue;
        let c = 0, e = 0, d = 0, x = 0, z = 0;
        for (let m = 0; m < 4; m++) { const r = m === 0 ? k - 1 : m === 1 ? k + 1 : m === 2 ? k - n : k + n, s = K[r]; if (s === 1 || (s >= 4 && s < mark)) { c++; e += E[r]; d += D[r]; x += U[r]; z += V[r]; } }
        if (!c) continue;
        E[k] = Math.max(e / c, zb[k]); D[k] = q === 3 ? d / c : DRY * (p + 1); U[k] = x / c; V[k] = z / c; K[k] = q === 3 ? mark : mark;
      }
    }
    const A = S.da;
    for (let k = 0, o = 0; k < N; k++, o += 4) { A[o] = half(E[k]); A[o + 1] = half(D[k]); A[o + 2] = half(U[k]); A[o + 3] = half(V[k]); }
    S.a.needsUpdate = true;
    return S;
  }

  /* THE PATTERN: one tile, 256 texels. r height, g b its slope, a the lace of
     foam (bubble walls between cells). Its octaves wrap, so it has no seam. */
  let tile = null;
  function pattern() {
    if (tile) return tile;
    const n = 256, H = new Float32Array(n * n), L = new Float32Array(n * n), hs = (x, y, s) => { let q = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296; };
    const oct = (x, y, c, s) => { const fx = x / n * c, fy = y / n * c, i = Math.floor(fx), j = Math.floor(fy); let a = fx - i, b = fy - j; a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10); const g = (p, q) => hs(((p % c) + c) % c, ((q % c) + c) % c, s); return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b; };
    const pts = []; const C = 11; for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) pts.push([(i + hs(i, j, 71)) / C * n, (j + hs(i, j, 72)) / C * n]);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const k = y * n + x;
      H[k] = oct(x, y, 4, 1) * 0.42 + oct(x, y, 9, 2) * 0.27 + oct(x, y, 21, 3) * 0.18 + oct(x, y, 47, 4) * 0.13;
      const wx = x + (oct(x, y, 7, 5) - 0.5) * 34, wy = y + (oct(x, y, 7, 6) - 0.5) * 34, ci = Math.floor(wx / n * C), cj = Math.floor(wy / n * C);
      let a = 1e9, b = 1e9;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const p = pts[(((cj + j) % C) + C) % C * C + (((ci + i) % C) + C) % C], px = p[0] + Math.floor((ci + i) / C) * n - wx, py = p[1] + Math.floor((cj + j) / C) * n - wy, d = Math.sqrt(px * px + py * py); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
      L[k] = Math.pow(Math.max(0, 1 - (b - a) / 9), 1.6) * (0.35 + 0.65 * oct(x, y, 13, 8)) + 0.28 * Math.pow(oct(x, y, 37, 9), 3);
    }
    const D = new Uint8Array(n * n * 4), at = (x, y) => H[((y + n) % n) * n + ((x + n) % n)], by = (q) => Math.max(0, Math.min(255, Math.round(q * 255)));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = y * n + x; D[k * 4] = by(H[k]); D[k * 4 + 1] = by(0.5 + (at(x + 1, y) - at(x - 1, y)) * 5); D[k * 4 + 2] = by(0.5 + (at(x, y + 1) - at(x, y - 1)) * 5); D[k * 4 + 3] = by(L[k]); }
    tile = new THREE.DataTexture(D, n, n, THREE.RGBAFormat); tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.magFilter = THREE.LinearFilter; tile.minFilter = THREE.LinearMipmapLinearFilter; tile.generateMipmaps = true; tile.anisotropy = PHONE ? 2 : 4; tile.name = "flood pattern"; tile.needsUpdate = true;
    return tile;
  }
  CBZ.floodPattern = pattern;

  const HEAD = [
    "uniform sampler2D uFlow; uniform sampler2D uGround; uniform vec4 uField;",      // x0, z0, size, squares a side
    "uniform sampler2D uPat; uniform float uT;",
    // the cubic filter in four looks
    "vec4 fCub(sampler2D s, vec2 xz) {",
    "  vec2 g = (xz - uField.xy) / uField.z * uField.w - 0.5, i = floor(g), f = g - i;",
    "  vec2 a = f * f, w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * a + 3.0 * a * f) / 6.0, w3 = a * f / 6.0, w2 = 1.0 - w0 - w1 - w3;",
    "  vec2 s0 = w0 + w1, s1 = w2 + w3, p0 = (i - 0.5 + w1 / s0) / uField.w, p1 = (i + 1.5 + w3 / s1) / uField.w;",
    "  return (textureLod(s, p0, 0.0) * s0.x + textureLod(s, vec2(p1.x, p0.y), 0.0) * s1.x) * s0.y + (textureLod(s, vec2(p0.x, p1.y), 0.0) * s0.x + textureLod(s, p1, 0.0) * s1.x) * s1.y;",
    "}",
  ].join("\n");

  // in a street half of what it covers lies in the shade of the houses
  const SHADE_V = "#include <common>\n#include <shadowmap_pars_vertex>", SHADE_F = "#include <common>\n#include <packing>\n#include <lights_pars_begin>\n#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>";

  /* WHAT IT LEAVES: mud wherever it stood, wet and dark first and drying paler,
     thicker in patches and drawn out the way the last of it ran, puddles that
     hold the sky, and at its farthest edge a line of sticks and rubbish. The
     sea bed it bares when it goes out is the same wet ground. Laid before the
     lens like the flood, a hand nearer than the ground, and it stays. */
  function mudMaterial(U0) {
    const U = Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), THREE.UniformsUtils.clone(THREE.UniformsLib.lights), CBZ.waterLightUniforms ? CBZ.waterLightUniforms() : {}, { uFlow: U0.uFlow, uGround: U0.uGround, uField: U0.uField, uPat: U0.uPat, uT: U0.uT, uFan: U0.uFan, uRest: U0.uRest, uDry: { value: 0 }, uStay: { value: 1 }, uBare: { value: 0 }, uBack: { value: 0 } });
    return new THREE.ShaderMaterial({
      name: "flood mud", uniforms: U, transparent: true, depthWrite: false, fog: true, lights: true, side: THREE.DoubleSide,
      vertexShader: [
        SHADE_V, HEAD, "uniform vec4 uFan; varying vec3 vW; varying vec3 vN; varying vec2 vM;", "#include <fog_pars_vertex>",
        "void main() {",
        "  float r = 0.6 * pow(uFan.w / 0.6, position.y), a = position.x * uFan.z;",
        "  vec2 p = cameraPosition.xz + vec2(uFan.x * cos(a) - uFan.y * sin(a), uFan.x * sin(a) + uFan.y * cos(a)) * r;",
        "  p = clamp(p, uField.xy + 0.5, uField.xy + uField.z - 0.5);",
        "  vec4 g = fCub(uGround, p); float e = 1.5;",
        "  vN = normalize(vec3(g.x - fCub(uGround, p + vec2(e, 0.0)).x, e, g.x - fCub(uGround, p + vec2(0.0, e)).x));",
        "  vW = vec3(p.x, g.x + 0.03, p.y); vM = vec2(g.z, g.y);",
        "  vec4 mvPosition = viewMatrix * vec4(vW, 1.0); float l = length(mvPosition.xyz); mvPosition.xyz *= 1.0 - min(0.42, l * 0.3) / l;",
        "  gl_Position = projectionMatrix * mvPosition;",
        "  vec4 worldPosition = vec4(vW, 1.0); vec3 transformedNormal = normalize((viewMatrix * vec4(vN, 0.0)).xyz);",
        "  #include <shadowmap_vertex>",
        "  #include <fog_vertex>",
        "}"].join("\n"),
      fragmentShader: [
        SHADE_F, CBZ.waterShadeGLSL(),
        "uniform sampler2D uPat; uniform float uRest; uniform float uDry; uniform float uStay; uniform float uBare; uniform float uBack; uniform vec4 uField; varying vec3 vW; varying vec3 vN; varying vec2 vM;",
        "#include <fog_pars_fragment>",
        "void main() {",
        "  vec2 p = vW.xz; vec4 A = texture2D(uPat, p * 0.09), B = texture2D(uPat, p * 0.43 + 0.2), C = mix(texture2D(uPat, p * 0.021 + 0.6), texture2D(uPat, mat2(0.80, 0.60, -0.60, 0.80) * p * 0.0061), 0.5), D = texture2D(uPat, p * 1.7);",
        "  vec2 fe = min(p - uField.xy, uField.xy + uField.z - p); float rim = smoothstep(2.0, 30.0, min(fe.x, fe.y));",
        "  float hm = vM.x + (A.r - 0.5) * 0.22 + (B.r - 0.5) * 0.08, m = smoothstep(0.03, 0.16, hm);",
        "  float bare = uBare * smoothstep(0.35, -0.25, vW.y - uRest + (A.r - 0.5) * 0.4);",
        "  float thick = clamp(C.r * 1.5 - 0.35 + (A.r - 0.5) * 0.9, 0.0, 1.0);",
        "  m *= smoothstep(0.004, 0.02, vM.x); float wrack = smoothstep(0.004, 0.02, vM.x) * smoothstep(0.02, 0.09, hm) * (1.0 - smoothstep(0.13, 0.30, hm)) * smoothstep(0.40, 0.62, B.a + D.r * 0.45);",
        "  float cov = max(m * mix(0.62, 0.97, thick) * uStay, bare * 0.72); cov = max(cov, wrack * 0.95 * uStay); cov = max(cov * uBack, bare * 0.72) * rim;",
        "  if (cov < 0.01) discard;",
        "  float wet = max((1.0 - uDry) * (0.55 + 0.45 * (1.0 - thick)), bare), pool = smoothstep(0.50, 0.38, C.r * 0.55 + A.r * 0.45 + uDry * 0.22);",
        "  vec2 sl = (B.gb - 0.5) * 0.5 + (D.gb - 0.5) * 0.45; vec3 N = normalize(vN + vec3(-sl.x, 0.0, -sl.y) * (1.0 - pool) * (0.35 + 0.65 * thick)), V = normalize(cameraPosition - vW);",
        "  float nl = max(dot(N, uKeyDir), 0.0), lit = getShadowMask(), ndv = max(dot(N, V), 0.02);",
        "  vec3 alb = mix(vec3(0.150, 0.120, 0.086), vec3(0.235, 0.200, 0.152), clamp(B.r * 0.8 + A.r * 0.4 - 0.1, 0.0, 1.0)); alb *= mix(1.15, 0.42, wet); alb = mix(alb, vec3(0.035, 0.028, 0.020), wrack * 0.85);",
        "  vec3 col = alb * (uKeyRad * lit * nl + uSkyAmb * (0.55 + 0.45 * N.y));",
        "  float shine = wet * mix(0.35, 1.0, pool), rough = mix(0.42, 0.05, pool), F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0) * (1.0 - 0.7 * rough); vec3 R = reflect(-V, N); R.y = abs(R.y);",
        "  col = mix(col, cbzSky(R, rough) * vec3(0.85, 0.83, 0.78), clamp(F * shine, 0.0, 0.7) * (1.0 - wrack));",
        "  vec3 H = normalize(uGlintDir + V); col += lit * shine * uGlintRad * 3.14159 * cbzGGX(max(dot(N, H), 0.0), rough * rough + 0.004) * 0.02 * nl * 0.25;",
        "  gl_FragColor = vec4(col, max(cov, pool * wet * m * uStay * rim * 0.9));",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "  #include <fog_fragment>",
        "}"].join("\n"),
    });
  }

  /* HOW HIGH IT STOOD, ON THE WALLS. Not a card before the house: the house's own
     mesh is drawn once more with this over it, so a deep doorway, a sill, a column
     each take the mark where they are. A dark line at the height, scum under it,
     mud below (world/water_spec.js cbzWaterline). Only big standing meshes near the
     eye, and never higher than the water has been. */
  let markMat = null; const MARKS = new Map(), MOST = PHONE ? 12 : 48, REACH = PHONE ? 70 : 130;
  function markMaterial(M) {
    const U = Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), THREE.UniformsUtils.clone(THREE.UniformsLib.lights), CBZ.waterLightUniforms ? CBZ.waterLightUniforms() : {}, { uGround: M.uGround, uField: M.uField, uDry: M.uDry, uStay: M.uStay });
    return new THREE.ShaderMaterial({
      name: "flood mark", uniforms: U, transparent: true, depthWrite: false, fog: true, lights: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      vertexShader: [SHADE_V, "varying vec3 vW;", "#include <fog_pars_vertex>", "void main() {", "  vec4 worldPosition = modelMatrix * vec4(position, 1.0); vW = worldPosition.xyz; vec3 transformedNormal = vec3(0.0);",
        "  vec4 mvPosition = viewMatrix * worldPosition; gl_Position = projectionMatrix * mvPosition;", "  #include <shadowmap_vertex>", "  #include <fog_vertex>", "}"].join("\n"),
      fragmentShader: [SHADE_F, CBZ.floodResidueGLSL ? CBZ.floodResidueGLSL() : "", "uniform sampler2D uGround; uniform vec4 uField; uniform float uDry; uniform float uStay; uniform vec3 uKeyDir; uniform vec3 uKeyRad; uniform vec3 uSkyAmb; varying vec3 vW;", "#include <fog_pars_fragment>",
        "void main() {",
        "  vec3 N = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(N, cameraPosition - vW) < 0.0) N = -N;",
        "  vec2 q = (vW.xz - uField.xy) / uField.z; if (q.x < 0.01 || q.y < 0.01 || q.x > 0.99 || q.y > 0.99) discard;",
        // the water that stood before this wall: a square and more out from it
        // (seven looks along eighteen metres of it, so that the line is as level as water was)
        "  vec2 o = N.xz * 1.6 / uField.w, tg = vec2(-N.z, N.x) / max(length(N.xz), 0.05) / uField.w; float lv = 0.0, lw = 0.0, gr = texture2D(uGround, q + o).r;",
        "  for (int i = -3; i <= 3; i++) { vec4 h = texture2D(uGround, q + o + tg * float(i)); float k = (h.b > 0.08 ? 1.0 : 0.0) * (4.0 - abs(float(i))); lv += (h.r + h.b) * k; lw += k; }",
        "  if (lw < 0.5) discard; lv /= lw; float b = lv - vW.y; if (b < -0.12 || N.y > 0.7 && vW.y - gr < 0.35) discard;",
        "  float al = dot(vW.xz, vec2(-N.z, N.x) + 0.001); vec4 m = b < 0.0 ? vec4(0.0) : cbzWaterline(b + 0.05, al * 0.22, vW.y, 1.0 - uDry); if (N.y > 0.7) m.a *= 0.8;",
        // the line itself, a hand high and black, and what hung on it: straw, twigs, scraps, in clumps
        "  float cl = smoothstep(0.42, 0.70, cbzRsN(vec2(al * 0.9, 7.0))), st = cbzRsN(vec2(al * 9.0 + vW.y * 5.0, vW.y * 38.0)), s2 = cbzRsN(vec2(al * 31.0, vW.y * 17.0 + al * 3.0));",
        "  m = mix(m, vec4(0.020, 0.016, 0.012, 0.95), smoothstep(-0.005, 0.010, b) * (1.0 - smoothstep(0.045, 0.065, b)));",
        "  float hang = cl * smoothstep(-0.10, -0.02, b - 0.05 * s2) * (1.0 - smoothstep(0.10, 0.34, b)) * smoothstep(0.52, 0.60, max(st, s2 * 0.96)); m = mix(m, vec4(mix(vec3(0.060, 0.044, 0.026), vec3(0.22, 0.18, 0.11), s2 * st * 1.6), 0.96), hang);",
        "  float a = m.a * uStay; if (a < 0.01) discard;",
        "  vec3 col = m.rgb * (uKeyRad * getShadowMask() * max(dot(N, uKeyDir), 0.0) + uSkyAmb * (0.62 + 0.38 * N.y));",
        "  gl_FragColor = vec4(col, a);", "  #include <tonemapping_fragment>", "  #include <colorspace_fragment>", "  #include <fog_fragment>", "}"].join("\n"),
    });
  }
  const _sph = new THREE.Sphere();
  function markWalk() {
    const c = CBZ.camera && CBZ.camera.position, R = mud && mud.parent; if (!c || !R || !S.b) return;
    if (!markMat) { markMat = markMaterial(mud.material.uniforms); if (CBZ.aerialHaze) CBZ.aerialHaze(markMat); }
    const F = mud.material.uniforms.uField.value, L = [];
    R.traverseVisible((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || o._floodMark || MARKS.has(o)) return;
      const u = o.userData || {}, m = Array.isArray(o.material) ? o.material[0] : o.material, g = o.geometry;
      if (!g || !g.attributes || !g.attributes.position || !m || m.transparent || m.isShaderMaterial || u.dynamic || u.noCoat || u.terrain || u.waterSurface || u.transient) return;
      if (!g.boundingSphere) return;                       // (never drawn yet)
      const w = _sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); if (!(w.radius > 4.5) || w.center.y - w.radius > 14) return;
      if (w.center.x + w.radius < F.x || w.center.z + w.radius < F.y || w.center.x - w.radius > F.x + F.z || w.center.z - w.radius > F.y + F.z) return;
      const d = Math.hypot(w.center.x - c.x, w.center.z - c.z) - w.radius; if (d < REACH) L.push([d, o]);
    });
    MARKS.forEach((k, o) => { let up = false; for (let p = o; p; p = p.parent) if (p === R) { up = true; break; } if (!up) unmark(o); });
    L.sort((a, b) => a[0] - b[0]);
    for (const [, o] of L) { if (MARKS.size >= MOST) break; const k = new THREE.Mesh(o.geometry, markMat); k._floodMark = true; k.name = "flood mark"; k.raycast = CBZ.noRay; k.matrixAutoUpdate = false; k.renderOrder = -0.97; k.castShadow = false; k.receiveShadow = true; k.frustumCulled = o.frustumCulled; k.userData = { transient: true, noCoat: true, packAll: true, dynamic: true }; o.add(k); k.matrixWorld.copy(o.matrixWorld); k.updateMatrixWorld(true); MARKS.set(o, k); }
  }
  function unmark(o) { const k = MARKS.get(o); if (k && k.parent) k.parent.remove(k); MARKS.delete(o); }
  function unmarkAll() { MARKS.forEach((k, o) => unmark(o)); }

  const REACHK = PHONE ? 1 : 2;
  // wake: the uniforms of the sheet, for the same water round a post (below)
  function material(wake) {
    const L = CBZ.waterLightUniforms ? CBZ.waterLightUniforms() : {};
    const U = Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), THREE.UniformsUtils.clone(THREE.UniformsLib.lights), L, {
      uFlow: { value: null }, uGround: { value: null }, uField: { value: new THREE.Vector4(0, 0, 1, 1) }, uPat: { value: pattern() }, uT: { value: 0 },
      uFan: { value: new THREE.Vector4(0, 1, 0.6, 400) },        // way of the lens x z, half the angle, how far
      uRest: { value: -0.48 }, uSilt: { value: null }, uSiltB: { value: new THREE.Vector4(0, 0, 1, 0) }, uRiver: { value: 0 },
    });
    const vs = [
      SHADE_V,
      HEAD,
      "uniform vec4 uFan; uniform float uRest;",
      "varying vec3 vW; varying vec3 vN; varying vec4 vF; varying vec4 vG; varying vec3 vX;",
      "#ifdef WAKE\nattribute vec4 iO; vec2 wA; vec4 wS;\n#endif",
      "#include <fog_pars_vertex>",
      /* The surface at a place: y, and in o: the depth with its tongues, how
         much of the nose this is (1 at the very edge, 0 in the body), the
         depth behind the edge, what stands here. */
      "float ageO;",
      "float skin(vec2 p0, out vec4 o, out vec2 cur) {",
      // past the square that is reckoned it goes on as it was at its edge, a hand lower every ten metres, till the ground has it
      "  vec2 p = clamp(p0, uField.xy + 2.0, uField.xy + uField.z - 2.0); float out_ = length(p0 - p);",
      "  vec4 q = fCub(uFlow, p), g = fCub(uGround, p); q.xy -= out_ * 0.010 * step(uRest - 0.4, g.x); p = p0;",
      "  cur = q.zw; float sp = length(cur), H = max(q.x - g.x, clamp(q.y, 0.0, 0.35));      // (over a bank the river's level and the street's are two: what falls between them is thin, and there)",
      "  float n1 = textureLod(uPat, p * 0.043 + vec2(uT * 0.013, -uT * 0.017), 2.0).r, n2 = textureLod(uPat, p * 0.17 - cur * 0.02 * sin(uT * 0.9), 1.0).r;",
      // tongues: only where it is an edge, and the more the higher it stands
      "  float edge = 1.0 - smoothstep(0.25, 0.95, q.y / max(H, 0.12));",
      "  float d = q.y + ((n1 - 0.5) * 0.95 + (n2 - 0.5) * 0.45) * min(H, 1.6) * edge * smoothstep(0.1, 0.5, H);",
      // a front comes in lunges: here it leaps, there it hangs back, and a second later the other way round
      "  float lunge = textureLod(uPat, p * 0.031 + vec2(uT * 0.061, uT * 0.043), 2.0).r - 0.5; d += lunge * 0.9 * edge * min(H, 1.8) * smoothstep(1.0, 3.5, sp);",
      "  float x = clamp(d / max(H, 0.08), 0.0, 1.0), up = 1.0 - pow(1.0 - x, 5.0);",
      "  float nose = edge * step(0.0, d);",
      // the roll of the lip, then the heave of fast water, then the pile before a wall
      "  float y = g.x + H * up;",
      "  y += nose * ((n2 - 0.35) * 0.9 + lunge * 0.8) * min(H, 1.8) * smoothstep(0.0, 0.4, x);",
      // young water tumbles: metre-wide heaps that rise and go under
      "  float yo = (1.0 - smoothstep(2.0, 11.0, g.w)) * smoothstep(1.2, 4.0, sp) * smoothstep(0.05, 0.55, d), h1 = textureLod(uPat, p * 0.21 - cur * 0.16 * fract(uT * 0.7), 1.0).r, h2 = textureLod(uPat, p * 0.21 - cur * 0.16 * fract(uT * 0.7 + 0.5) + 0.43, 1.0).r;",
      "  y += (mix(h1, h2, abs(fract(uT * 0.7) * 2.0 - 1.0)) - 0.44) * (1.5 + 1.1 * (1.0 - smoothstep(0.5, 4.0, g.w))) * yo;",
      "  float a = textureLod(uPat, p * 0.085 - cur * 0.055 * fract(uT * 0.31), 1.0).r, b = textureLod(uPat, p * 0.085 - cur * 0.055 * fract(uT * 0.31 + 0.5) + 0.37, 1.0).r, w = abs(fract(uT * 0.31) * 2.0 - 1.0);",
      "  y += (mix(a, b, w) - 0.5) * min(0.55, 0.05 + 0.085 * sp) * smoothstep(0.15, 1.2, d);",
      "#ifdef WAKE",
      /* ROUND A THING THAT STANDS IN IT (iO: x, z, how wide, its number): the
         water climbs before it (v squared over 2g), runs off to both sides in
         two ridges and leaves a hollow behind it that boils. */
      "  vec2 l = (p - iO.xy) / iO.z; float A = dot(l, wA), B = dot(l, vec2(-wA.y, wA.x)), J = min(1.3, wS.z * wS.z / 19.6 * 0.95 + 0.06) * smoothstep(0.1, 0.5, wS.y);",
      "  J *= 0.85 + 0.3 * sin(uT * 5.1 + iO.w * 6.0) * sin(uT * 3.3 + iO.w * 11.0);",
      "  float ab = abs(B), arm = ab - (0.95 + 0.42 * max(A + 0.3, 0.0));",
      "  y += J * (exp(-(A + 1.1) * (A + 1.1) * 1.6 - B * B * 0.55) + 0.55 * exp(-arm * arm * 5.0) * smoothstep(-0.9, -0.1, A) * exp(-max(A, 0.0) * 0.30) - 0.45 * exp(-B * B * 1.6) * smoothstep(0.2, 1.0, A) * exp(-max(A - 1.0, 0.0) * 0.45)) + 0.06;",
      "#endif",
      "  o = vec4(d, nose, H, g.y); ageO = g.w;",
      "  return d > 0.0 ? y : g.x - 0.35 + d;",
      "}",
      "void main() {",
      "  vec4 o, t; vec2 cur, c2; vX = vec3(0.0);",
      "#ifdef WAKE",
      "  wS = fCub(uFlow, iO.xy); wS = vec4(wS.x, wS.y, length(wS.zw), 0.0); vec2 cw = fCub(uFlow, iO.xy).zw; wA = wS.z > 0.05 ? cw / wS.z : vec2(1.0, 0.0);",
      "  float A0 = position.y * 12.0 - 3.0, B0 = position.x * (2.2 + 0.42 * max(A0, 0.0)); vec2 p = iO.xy + (wA * A0 + vec2(-wA.y, wA.x) * B0) * iO.z; float r = distance(p, cameraPosition.xz);",
      "  float y = skin(p, o, cur), e = max(0.12, 0.22 * iO.z), J = smoothstep(0.7, 3.0, wS.z) * smoothstep(0.15, 0.6, wS.y), ab = abs(B0), arm = ab - (0.95 + 0.42 * max(A0 + 0.3, 0.0));",
      // how much of it is seen (nothing at its rim), and its white: on the climb, on both ridges, in the boil behind
      "  vX.x = J * smoothstep(1.0, 0.72, abs(position.x)) * smoothstep(-3.0, -2.0, A0) * (1.0 - smoothstep(5.5, 9.0, A0));",
      "  vX.y = J * (0.75 * exp(-(A0 + 0.8) * (A0 + 0.8) * 2.0 - B0 * B0 * 0.6) + 0.6 * exp(-arm * arm * 6.0) * smoothstep(-0.9, 0.0, A0) * exp(-max(A0, 0.0) * 0.22) + 0.55 * exp(-B0 * B0 * 1.3) * smoothstep(0.4, 1.2, A0) * exp(-max(A0 - 1.0, 0.0) * 0.28));",
      "#else",
      "  float r = 0.6 * pow(uFan.w / 0.6, position.y), a = position.x * uFan.z;",
      "  vec2 dir = vec2(uFan.x * cos(a) - uFan.y * sin(a), uFan.x * sin(a) + uFan.y * cos(a));",
      "  vec2 p = cameraPosition.xz + dir * r;",
      "  float y = skin(p, o, cur), e = max(0.35, r * 0.012);",
      "#endif",
      "  vX.z = ageO;",
      "  float yx = skin(p + vec2(e, 0.0), t, c2), yz = skin(p + vec2(0.0, e), t, c2);",
      "  vN = normalize(vec3(y - yx, e, y - yz)); vW = vec3(p.x, y, p.y); vF = vec4(o.xyz, length(cur)); vG = vec4(cur, o.w, r);",
      // (over deep water it lies on the sea's own waves: a step nearer the eye, so that no crest of theirs comes through)
      "  float deep = 1.0 - smoothstep(uRest - 1.1, uRest - 0.35, y - o.x);",
      "  vec4 mvPosition = viewMatrix * vec4(vW, 1.0); float l = length(mvPosition.xyz); mvPosition.xyz *= 1.0 - deep * min(2.2, l * 0.12) / l;",
      "#ifdef WAKE\n  mvPosition.xyz *= 1.0 - min(0.12, l * 0.02) / l;\n#endif",
      "  gl_Position = projectionMatrix * mvPosition;",
      "  vec4 worldPosition = vec4(vW, 1.0); vec3 transformedNormal = normalize((viewMatrix * vec4(vN, 0.0)).xyz);",
      "  #include <shadowmap_vertex>",
      "  #include <fog_vertex>",
      "}",
    ].join("\n");
    const fs = [
      SHADE_F, CBZ.waterShadeGLSL(),
      "uniform sampler2D uPat; uniform float uT; uniform vec4 uField; uniform float uRest; uniform float uRiver; uniform sampler2D uSilt; uniform vec4 uSiltB; uniform sampler2D uGround;",
      "varying vec3 vW; varying vec3 vN; varying vec4 vF; varying vec4 vG; varying vec3 vX;",
      "#include <fog_pars_fragment>",
      "void main() {",
      "  float d = vF.x, nose = vF.y, H = vF.z, sp = vF.w; vec2 cur = vG.xy, p = vW.xz;",
      "  if (d < 0.015) discard;",
      "  vec2 fe = min(p - uField.xy, uField.xy + uField.z - p); float rim = smoothstep(1.0, 9.0, min(fe.x, fe.y));",
      "  float bed = vW.y - d, land = smoothstep(uRest - 1.1, uRest - 0.35, texture2D(uGround, (p - uField.xy) / uField.z).x);",
      "  float silt = 0.0; if (uSiltB.w > 0.5) silt = textureLod(uSilt, (p - uSiltB.xy) / uSiltB.z, 0.0).r;",
      /* THE CURRENT CARRIES THE PATTERN: two copies, each drifting with the
         water of its own place for a second and a half; the one that starts
         anew is not to be seen just then. */
      "  float T = 1.5, f0 = fract(uT / T), f1 = fract(uT / T + 0.5), w = abs(f0 * 2.0 - 1.0), c0 = floor(uT / T), c1 = floor(uT / T + 0.5);",
      "  vec2 q0 = p - cur * (f0 - 0.5) * T + vec2(0.37, 0.71) * c0 * 3.1, q1 = p - cur * (f1 - 0.5) * T + vec2(0.61, 0.29) * c1 * 3.7 + 11.0;",
      "  vec2 al = sp > 0.05 ? cur / sp : vec2(1.0, 0.0);",
      "  float run = smoothstep(0.4, 4.0, sp), far = smoothstep(30.0, 160.0, vG.w);",
      "  vec4 A = mix(texture2D(uPat, q0 * 0.115), texture2D(uPat, q1 * 0.115), w), B = mix(texture2D(uPat, q0 * 0.41 + 0.3), texture2D(uPat, q1 * 0.41 + 0.3), w), C = mix(texture2D(uPat, p * 0.013 + vec2(uT * 0.002, 0.0)), texture2D(uPat, mat2(0.80, 0.60, -0.60, 0.80) * p * 0.0047 + 0.31), 0.55);\n  C.r = (C.r - 0.5) * 1.35 + 0.5;",
      "  vec2 sl = (A.gb - 0.5) * (0.30 + 0.75 * run) + (B.gb - 0.5) * (0.35 + 0.55 * run) * (1.0 - far);",
      "  sl = mix(sl, sl * 1.5, nose);",
      "  vec3 N = normalize(vN + vec3(-sl.x, 0.0, -sl.y)), V = normalize(cameraPosition - vW);",
      "  float ndv = max(dot(N, V), 0.02), nl = max(dot(N, uKeyDir), 0.0), lit = getShadowMask(); vec3 KEY = uKeyRad * lit;",
      // LINES OF THE CURRENT: a coarse pattern averaged a few metres up and down the stream leaves only what lies along it
      "  float sk = 0.0; for (int i = -" + REACHK + "; i <= " + REACHK + "; i++) { vec2 so = al * float(i) * 1.7; sk += mix(texture2D(uPat, (q0 + so) * 0.10).r, texture2D(uPat, (q1 + so) * 0.10).r, w); } sk = clamp((sk / " + (2 * REACHK + 1).toFixed(1) + " - 0.5) * 3.4 + 0.5, 0.0, 1.0); sk = mix(sk, clamp(C.r, 0.0, 1.0), smoothstep(25.0, 110.0, vG.w));",
      "  float young = (1.0 - smoothstep(3.0, 13.0, vX.z)) * smoothstep(0.8, 3.0, sp);",
      // a boil: water that comes up from below, smooth in the middle, a rim of scum round it
      "  float boil = mix(texture2D(uPat, (q0) * 0.052).r, texture2D(uPat, (q1) * 0.052).r, w), eddy = run * smoothstep(0.60, 0.70, boil), rimB = run * smoothstep(0.54, 0.60, boil) * (1.0 - smoothstep(0.60, 0.68, boil));",
      // mud: near black where it is thick and turned over, greyer brown where it lies
      "  float th = clamp(C.r * 1.25 - 0.1 + (A.r - 0.5) * 0.5, 0.0, 1.0);",
      "  th = mix(th, sk, 0.45 * run) + 0.18 * eddy; vec3 alb = mix(vec3(0.024, 0.018, 0.012), vec3(0.080, 0.059, 0.038), clamp(th, 0.0, 1.0)); alb = mix(alb, vec3(0.125, 0.100, 0.070), (1.0 - smoothstep(0.02, 0.35, d)) * 0.7);",
      "  alb *= 1.0 - 0.35 * nose;",
      "  vec3 E = KEY * nl + uSkyAmb * (0.55 + 0.45 * N.y);",
      "  vec3 col = alb * E;",
      "  float rough = 0.16 + 0.22 * run + 0.25 * nose + 0.10 * far, lean = 0.08 + 0.15 * run + 0.18 * nose, F = 0.02 + 0.98 * pow(1.0 - max(ndv, sqrt(ndv * ndv + lean * lean)), 5.0) * (1.0 - 0.8 * rough);",
      "  vec3 R = reflect(-V, N); R.y = abs(R.y);",
      "  col = mix(col, cbzSky(R, rough) * vec3(0.80, 0.78, 0.74), clamp(F, 0.0, 0.50) * (1.0 - 0.35 * run * (1.0 - sk)));",
      "  vec3 Hv = normalize(uGlintDir + V); float m2 = rough * rough * 0.6, nh = max(dot(N, Hv), 0.0);",
      "  col += lit * uGlintRad * 3.14159 * cbzGGX(nh, m2) * 0.03 * nl * 0.25;",
      /* FOAM, thin and dirty. The lace is looked up three times along the
         current, so what survives all three is a streak that lies with it. */
      "  vec2 st = al * 0.85; float l0 = texture2D(uPat, q0 * 0.21).a, l1 = texture2D(uPat, q1 * 0.21).a;",
      "  if (run > 0.02) { l0 = (l0 + texture2D(uPat, (q0 + st) * 0.21).a + texture2D(uPat, (q0 - st) * 0.21).a) / 3.0; l1 = (l1 + texture2D(uPat, (q1 + st) * 0.21).a + texture2D(uPat, (q1 - st) * 0.21).a) / 3.0; }",
      "  float lace = mix(l0, l1, w), fine = B.a;",
      "  float steep = smoothstep(0.16, 0.6, 1.0 - vN.y * vN.y), wall = smoothstep(0.02, 0.35, vG.z) * smoothstep(0.3, 2.5, sp), fr = sp / sqrt(9.81 * max(d, 0.1));",
      "  float cov = 0.10 * run * smoothstep(0.35, 0.75, C.r + 0.2) + 0.50 * nose * smoothstep(0.5, 2.5, sp) * smoothstep(0.30, 0.62, C.g * 0.5 + A.r * 0.6) + 0.30 * steep * run * smoothstep(0.42, 0.66, A.r * 0.6 + boil * 0.4) + 0.26 * wall + 0.22 * smoothstep(0.8, 1.5, fr) * run;",
      "  cov += 0.25 * (1.0 - smoothstep(0.03, 0.16, d)) * smoothstep(0.3, 1.5, sp) * (1.0 - smoothstep(4.0, 12.0, vX.z));",
      "  float lip = (1.0 - smoothstep(0.4, 2.6, vX.z)) * smoothstep(1.0, 3.0, sp); cov += 0.62 * lip * smoothstep(0.34, 0.58, A.r * 0.5 + B.r * 0.5) + 0.20 * run * smoothstep(0.70, 0.95, sk) + 0.12 * rimB + young * 0.24 * smoothstep(0.50, 0.80, A.r + (vN.y - 0.9) * 0.6) + 0.16 * nose * smoothstep(1.0, 3.5, sp);",
      "#ifdef WAKE\n  cov += vX.y * 0.50;\n#endif",
      "  cov = clamp(cov, 0.0, 0.58);",
      "  float pat = lace * 0.75 + fine * 0.35, k = smoothstep(1.0 - cov * 1.45, 1.0 - cov * 1.45 + 0.34, pat + 0.42 * cov);",
      "  k = mix(k, cov * 0.55, far);",
      "  vec3 fo = mix(vec3(0.150, 0.118, 0.080), vec3(0.42, 0.375, 0.30), clamp(pat * 1.15 - 0.1, 0.0, 1.0)) * (KEY * max(nl, 0.12) + uSkyAmb);",
      "  col = mix(col, fo, k * 0.86);",
      /* THE RAFT. What it has torn loose and is too small to be a thing of its
         own: splinters, reeds, leaves, plastic, close together behind the front
         and along walls, in lines farther on. */
      "  float raft = clamp((1.0 - smoothstep(4.0, 26.0, vX.z)) * smoothstep(0.4, 1.4, vX.z) * 0.85 + wall * 0.5 + 0.30 * smoothstep(0.62, 0.85, sk) * run, 0.0, 1.0) * smoothstep(0.40, 0.62, C.g * 0.35 + boil * 0.45 + sk * 0.25) * (1.0 - smoothstep(45.0, 150.0, vG.w));",
      "  if (raft > 0.02) {",
      "    mat2 ro = mat2(0.80, 0.60, -0.60, 0.80); vec2 r0 = q0 * 0.33 + 0.17, r1 = q1 * 0.33 + 0.17, s0 = ro * q0 * 0.197, s1 = ro * q1 * 0.197; vec4 K0 = texture2D(uPat, r0), K1 = texture2D(uPat, r1), G = texture2D(uPat, (w < 0.5 ? s0 : s1) * 1.7 + 0.7);",
      "    float h0 = K0.r - textureLod(uPat, r0, 4.0).r + (texture2D(uPat, s0).r - textureLod(uPat, s0, 4.0).r) * 0.9, h1_ = K1.r - textureLod(uPat, r1, 4.0).r + (texture2D(uPat, s1).r - textureLod(uPat, s1, 4.0).r) * 0.9, ch = mix(smoothstep(0.045, 0.075, h0), smoothstep(0.045, 0.075, h1_), w); vec4 kk = w < 0.5 ? K0 : K1;",
      "    vec3 rc = G.r > 0.60 ? vec3(0.165, 0.115, 0.066) : G.r > 0.50 ? vec3(0.042, 0.044, 0.020) : G.r > 0.47 ? vec3(0.27, 0.26, 0.235) : vec3(0.078, 0.054, 0.032);",
      "    col = mix(col, rc * (0.65 + 0.8 * kk.b) * (KEY * max(uKeyDir.y, 0.15) + uSkyAmb), ch * raft * 0.85);",
      "    col *= 1.0 - 0.35 * raft * (1.0 - ch);",
      "  }",
      // over the sea's own sheet only as far as it is brown; a film over the ground lets it through
      "  float al2 = max(land, rim * smoothstep(0.02, 0.72 - 0.50 * uRiver, silt + (A.r + C.r - 1.0) * 0.16 * (1.0 - uRiver) * smoothstep(0.0, 0.15, silt)));",
      // (up a river: where it runs, it is this water, to the very foot of the bore)
      "  al2 = max(al2, uRiver * smoothstep(0.6, 2.6, sp + (A.r - 0.5) * 1.2));",
      "  al2 *= smoothstep(0.015, 0.10, d) * 0.97 + 0.03;",
      "#ifdef WAKE\n  al2 *= vX.x;\n#endif",
      "  if (al2 < 0.01) discard;",
      "  gl_FragColor = vec4(col, al2);",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "  #include <fog_fragment>",
      "}",
    ].join("\n");
    const m = new THREE.ShaderMaterial({ name: wake ? "flood wake" : "flood sheet", defines: wake ? { WAKE: 1 } : {}, uniforms: wake || U, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: true, fog: true, lights: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    return m;
  }

  let mesh = null, mud = null, since = 0, walk = 2, back = 0;
  const STAY = 420, FADE = 150;                 // s the mud lies, and s it takes to go under the traffic and the hoses
  /* WHAT STANDS IN IT: posts, trunks, cars, the corners of houses, the nearest of
     them. A patch of the same water is laid round each, finer, with its bow wave,
     its two ridges and its hollow (WAKE in the program). */
  let wakes = null; const WAKES = PHONE ? 24 : 90;
  function wakeMesh(U) {
    const A = PHONE ? 10 : 14, B = PHONE ? 16 : 26, P = [], I = []; for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) P.push(i / A * 2 - 1, j / B, 0);
    for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const k = j * (A + 1) + i; I.push(k, k + 1, k + A + 1, k + 1, k + A + 2, k + A + 1); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const q = new THREE.InstancedBufferAttribute(new Float32Array(WAKES * 4), 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute("iO", q); g.instanceCount = 0;
    wakes = new THREE.Mesh(g, material(U)); wakes.name = "flood wakes"; wakes.frustumCulled = false; wakes.renderOrder = -0.85; wakes.castShadow = false; wakes.receiveShadow = true; wakes.visible = false; wakes.material.depthWrite = false;
    Object.assign(wakes.userData, { waterSurface: true, noCoat: true, terrain: true, dynamic: true, underlay: true });
    return wakes;
  }
  const WL = [], _wb = [], _ws = {}; let wakeT = 0;
  function wakeSeek(dt) {
    const F = CBZ.tsuRunup && CBZ.tsuRunup.current(), c = CBZ.camera && CBZ.camera.position; if (!wakes) return;
    if (!F || !c || !mesh.visible) { wakes.visible = false; return; }
    if ((wakeT -= dt) > 0) return; wakeT = 0.25; WL.length = 0; const far = PHONE ? 55 : 110;
    const add = (x, z, r, most) => { const d = Math.hypot(x - c.x, z - c.z); if (d > (most || far)) return; const s = F.sample(x, z, _ws); if (!(s.in > 0.9) || s.depth < 0.12 || s.speed < 0.7 || s.forced > 0.5) return; WL.push([d / Math.sqrt(r), x, z, r]); };
    if (CBZ.cityBreakablesNear) for (const b of CBZ.cityBreakablesNear(c.x, c.z, far, _wb)) if (!b.smashed && (b.type === "tree" || b.type === "lamp" || b.type === "signal" || b.type === "shelter")) add(b.x, b.z, b.type === "shelter" ? 1.2 : 0.5);
    for (const q of CBZ.cityCars || []) if (q && q.pos && q.group && !q._tsuTaken) add(q.pos.x, q.pos.z, 1.5);
    const PB = CBZ.cityBeachPalms ? CBZ.cityBeachPalms() : null; if (PB && PB.list) for (const p of PB.list) if (!p._taken) add(p.x, p.z, 0.5);
    for (const b of F.blocks) { if (b.fallen || !(b.hNow > 0.15) || Math.hypot(b.x - c.x, b.z - c.z) > far + b.w) continue; const s = Math.sin(b.yaw || 0), k = Math.cos(b.yaw || 0); for (let i = 0; i < 4; i++) { const u = (i & 1 ? 0.5 : -0.5) * b.w, v = (i & 2 ? 0.5 : -0.5) * b.d; add(b.x + u * k + v * s + Math.sign(u) * 0.6, b.z - u * s + v * k + Math.sign(v) * 0.6, 2.0, far * 1.3); } }
    WL.sort((a, b) => a[0] - b[0]); const n = Math.min(WAKES, WL.length), g = wakes.geometry, A = g.attributes.iO;
    for (let i = 0; i < n; i++) { const w = WL[i]; A.setXYZW(i, w[1], w[2], w[3], (w[1] * 0.37 + w[2] * 0.71) % 1); }
    A.needsUpdate = true; g.instanceCount = n; wakes.visible = n > 0;
  }
  function fan() {
    const q = CBZ.qualityLevel != null ? CBZ.qualityLevel : 2, A = PHONE ? (q >= 2 ? 88 : 64) : 150, R = PHONE ? (q >= 2 ? 118 : 90) : 210, P = new Float32Array((A + 1) * (R + 1) * 3), I = new (P.length / 3 > 65535 ? Uint32Array : Uint16Array)(A * R * 6);
    let o = 0;
    for (let r = 0; r <= R; r++) for (let a = 0; a <= A; a++) { P[o++] = a / A * 2 - 1; P[o++] = r / R; P[o++] = 0; }
    o = 0;
    for (let r = 0; r < R; r++) for (let a = 0; a < A; a++) { const k = r * (A + 1) + a; I[o++] = k; I[o++] = k + 1; I[o++] = k + A + 1; I[o++] = k + 1; I[o++] = k + A + 2; I[o++] = k + A + 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return g;
  }
  function make() {
    mesh = new THREE.Mesh(fan(), material());
    mesh.name = "flood sheet"; mesh.frustumCulled = false; mesh.renderOrder = -0.9; mesh.castShadow = false; mesh.receiveShadow = true;
    Object.assign(mesh.userData, { waterSurface: true, noCoat: true, terrain: true, dynamic: true, underlay: true });
    // the fan stands before whichever lens draws it, this one and no other's
    mesh.onBeforeRender = function (r, s, cam) {
      const U = mesh.material.uniforms, e = cam.matrixWorld.elements, fx = -e[8], fy = -e[9], fz = -e[10], h = Math.hypot(fx, fz), t = Math.tan((cam.fov || 60) * Math.PI / 360) / (cam.zoom || 1), wide = Math.atan(t * (cam.aspect || 1) * 1.05 + 0.04);
      // looking up or down, the picture takes in more of the round
      const pitch = Math.asin(Math.max(-1, Math.min(1, fy))), low = Math.abs(pitch) + Math.atan(t), all = low > 1.35 || h < 0.05;
      const c = Math.cos(Math.min(1.35, low)); let a = all ? Math.PI : Math.min(Math.PI, Math.atan(Math.tan(wide) / Math.max(0.12, c)) + 0.05);
      if (h > 1e-4) U.uFan.value.set(fx / h, fz / h, a, U.uFan.value.w);
      U.uFan.value.z = a; mesh.material.uniformsNeedUpdate = true;
    };
    mud = new THREE.Mesh(mesh.geometry, mudMaterial(mesh.material.uniforms));
    mud.name = "flood mud"; mud.frustumCulled = false; mud.renderOrder = -0.95; mud.castShadow = false; mud.receiveShadow = true; mud.visible = false;
    Object.assign(mud.userData, { noCoat: true, terrain: true, dynamic: true, underlay: true });
    mud.onBeforeRender = mesh.onBeforeRender;
    wakeMesh(mesh.material.uniforms);
    if (CBZ.aerialHaze) { CBZ.aerialHaze(mesh.material); CBZ.aerialHaze(mud.material); CBZ.aerialHaze(wakes.material); }
    // both programs are asked for now, while the sea is still going out, and not when the water is in the street
    if (CBZ.programTicket) { CBZ.programTicket(mesh); CBZ.programTicket(mud); CBZ.programTicket(wakes); }
    return mesh;
  }
  function drop() { unmarkAll(); if (S.a) { S.a.dispose(); S.b.dispose(); } S.F = S.a = S.b = S.da = S.db = S.E = S.D = S.U = S.V = S.k = null; }
  // after the water: the mud dries and at last is gone; nothing of the flow is kept but its picture
  if (CBZ.onUpdate) CBZ.onUpdate(48.6, function (dt) {
    if (!mud || !S.a) return;
    wakeSeek(dt);
    // the walls near by are looked for every two seconds, once there has been water in the streets
    if (mud.visible && (walk -= dt) <= 0) { const F0 = CBZ.tsuRunup && CBZ.tsuRunup.current(); if (!F0 || F0.peakLandVol > 200) { walk = 2; markWalk(); } }
    if (CBZ.tsuRunup && CBZ.tsuRunup.current()) return;
    if (S.F) S.F = S.E = S.D = S.U = S.V = S.k = null;
    since += dt; const U = mud.material.uniforms; U.uDry.value = Math.min(1, since / 240); U.uStay.value = 1 - Math.max(0, Math.min(1, (since - STAY) / FADE)); U.uBare.value = 0;
    mesh.visible = false; U.uT.value = 0; reach(U);
    if (U.uStay.value <= 0 || !mud.parent) { mud.visible = false; drop(); }
  });
  function reach(U) { const c = CBZ.camera, F = U.uField.value; if (c) { const dx = Math.max(Math.abs(c.position.x - F.x), Math.abs(c.position.x - F.x - F.z)), dz = Math.max(Math.abs(c.position.z - F.y), Math.abs(c.position.z - F.y - F.z)); U.uFan.value.w = Math.hypot(dx, dz) + (PHONE ? 500 : 1000); } }

  CBZ.tsuSheet = {
    field() { const F = CBZ.tsuRunup && CBZ.tsuRunup.current(); return F ? textures(F) : null; },
    sync(parent) {
      const F = CBZ.tsuRunup && CBZ.tsuRunup.current ? CBZ.tsuRunup.current() : null;
      if (!F || !parent) { if (mesh) mesh.visible = false; return null; }
      const T = textures(F), m = mesh || make(), U = m.material.uniforms;
      if (m.parent !== parent) { parent.add(m); parent.add(mud); parent.add(wakes); }
      since = 0; mud.visible = true; const M = mud.material.uniforms, ev = CBZ.waterEventGet ? CBZ.waterEventGet() : null; M.uDry.value = 0; M.uStay.value = 1; if (F.t < 1) back = 0;
      // (nothing lies before the water has turned: while it comes in, its edge runs over clean ground)
      const turned = ev && (ev.phase === "drain" || !(ev.kind === "tsunami")) || !ev; if (turned && F.peakLandVol > 200) back = Math.min(1, back + 0.004); M.uBack.value = back; M.uBare.value = ev && ev.owner === "city-tsunami" ? Math.min(1, Math.max(0, (F.restY - 0.25 - (CBZ.waterSeaY ? CBZ.waterSeaY() : 0)) / 0.8)) : 0;
      m.visible = F.landVol > 0.5 || !!(CBZ.tsuSilt && CBZ.tsuSilt.live);
      U.uFlow.value = T.a; U.uGround.value = T.b; U.uField.value.set(F.x0, F.z0, F.size, F.n); U.uRest.value = F.restY; U.uRiver.value = F.river ? 1 : 0; U.uT.value = (CBZ.waterClock ? CBZ.waterClock() : 0) % 1200;
      reach(U);
      const SL = CBZ.tsuSilt, tx = SL && SL.live ? SL.texture() : null;
      if (tx) { const b = SL.bounds({}); U.uSilt.value = tx; U.uSiltB.value.set(b.x0, b.z0, b.size, 1); } else U.uSiltB.value.w = 0;
      if (CBZ.waterDriveCommonUniforms) CBZ.waterDriveCommonUniforms(U);
      return m;
    },
    wipe() { if (mesh) mesh.visible = mud.visible = wakes.visible = false; back = 0; drop(); },          // a new round: clean ground
    marks: () => MARKS.size, posts: () => WL,          // (what stands in the stream near by: [_, x, z, half its width])
    mesh: () => mesh, material: () => material(), wakeMaterial: () => material(material().uniforms), markMaterial: () => markMaterial(mudMaterial(material().uniforms).uniforms), mudMaterial: () => mudMaterial(material().uniforms),
  };
})();
