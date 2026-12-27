/* ============================================================
   world/sandprints.js: WHAT A FOOT LEAVES IN THE SAND.

   One instanced decal over whatever sand lies there: a hollow the shape of a
   foot, lit by the world's own sun and sky. It only multiplies, so its colour
   is the sand's, wet or dry. A print is pressed at the moment the gait puts a
   foot down (CBZ.footDown, entities/gait.js), on the spot the foot stands on.
   Near the sea the next wave takes it; elsewhere the wind fills it in.

   Where there is sand is asked of whoever lays it (the coast, the town beach,
   the desert): fn(x, z, out) -> 0..1, out.y the foot's height; it may set
   out.wet (0 dry .. 1 packed and wet) and out.life (seconds).
   NPC War and Desert Warlord press their own marks (battle/arenas/ground.js,
   warlord/sand.js) and do not load this file.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const ASK = ["shoreSandAt", "cityBeachSandAt", "desertSandAt"], _o = { y: 0, wet: 0, life: 0 };
  function sandAt(x, y, z) {
    let k = 0;
    for (let i = 0; i < ASK.length && k < 0.5; i++) {
      _o.y = y; _o.wet = 0; _o.life = 230;
      if (CBZ[ASK[i]]) k = CBZ[ASK[i]](x, z, _o);
    }
    return k;
  }
  CBZ.sandPrints = { at: sandAt };

  /* THE HOLLOWS. Three tiles, metres 0.22 by 0.44: a shoe in damp sand (its
     outline sharp, the heel deeper than the waist), the same shoe in dry sand
     (the walls have run in: a soft dent with a ragged rim), a bare foot in
     damp sand. RG: how the ground slopes there, B: how deep, A: how much of
     the texel is print. */
  const TW = 64, TH = 128, NT = 3, SW = 0.22, SH = 0.44;
  function join(a, b, k) { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; }
  function hollow(tile, x, y) {                                      // metres from the middle of the foot, y toward the toes -> height in metres
    const e = function (cx, cy, rx, ry) { return Math.hypot((x - cx) / rx, (y - cy) / ry); };
    let d;
    if (tile === 2) {
      d = join(join(e(0.002, -0.092, 0.031, 0.037), e(0.012, -0.02, 0.021, 0.066) + 0.10, 0.5), e(0.003, 0.05, 0.044, 0.040), 0.5);
      for (let i = 0; i < 5; i++) d = Math.min(d, e(-0.029 + i * 0.0165, (i ? 0.114 : 0.117) - i * i * 0.0021, i ? 0.0085 : 0.0125, i ? 0.0115 : 0.0165) * 0.55 + 0.42);
    } else d = join(join(e(0, -0.088, 0.036, 0.050), e(0.004, -0.02, 0.029, 0.066) + 0.06, 0.5), e(0.002, 0.052, 0.046, 0.090), 0.5);
    const s = tile === 1 ? 0.55 : 0.16, r = (d - 1) / s, depth = tile === 1 ? 0.020 : 0.013;
    const hole = 1 - Math.max(0, Math.min(1, 0.5 + 0.5 * r)), rim = Math.exp(-Math.pow((r - 1.1) / 0.8, 2)) * (tile === 1 ? 0.42 : 0.30);
    // the heel comes down first and the ball pushes off: both go deeper than the waist
    return depth * (rim - hole * hole * (3 - 2 * hole) * (0.8 + 0.2 * Math.cos(y * 44 - 0.2)));
  }
  function atlas() {
    const W = TW * NT, D = new Uint8Array(W * TH * 4), H = new Float32Array(TW * TH), dx = SW / TW, dy = SH / TH;
    const n = CBZ.noise2 || function () { return 0.5; };
    for (let t = 0; t < NT; t++) {
      for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
        const x = (i + 0.5) * dx - SW / 2, y = (j + 0.5) * dy - SH / 2, w = t === 1 ? 0.011 : 0.0035;
        // the edge of a hollow is as ragged as the grains it is made of
        H[j * TW + i] = hollow(t, x + (n(x * 1000, y * 1000, 17, 0x51 + t) - 0.5) * w, y + (n(x * 1000 + 400, y * 1000, 17, 0x57 + t) - 0.5) * w)
          + (n(x * 1000, y * 1000, 5.5, 0x5d + t) - 0.5) * (t === 1 ? 0.0028 : 0.0009) * Math.exp(-Math.pow(Math.hypot(x / 0.07, y / 0.16), 4));
      }
      for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
        const at = function (a, b) { return H[Math.max(0, Math.min(TH - 1, b)) * TW + Math.max(0, Math.min(TW - 1, a))]; };
        const o = (j * W + t * TW + i) * 4, h = at(i, j), u = (i + 0.5) / TW * 2 - 1, v = (j + 0.5) / TH * 2 - 1;
        const m = Math.max(0, Math.min(1, (1 - Math.max(Math.abs(u), Math.abs(v))) * 6));
        D[o] = Math.max(0, Math.min(255, 127.5 + (at(i + 1, j) - at(i - 1, j)) / (2 * dx) * 127.5 / 1.2));
        D[o + 1] = Math.max(0, Math.min(255, 127.5 + (at(i, j + 1) - at(i, j - 1)) / (2 * dy) * 127.5 / 1.2));
        D[o + 2] = Math.max(0, Math.min(255, (h + 0.024) / 0.036 * 255));
        D[o + 3] = m * 255;
      }
    }
    const tex = new THREE.DataTexture(D, W, TH, THREE.RGBAFormat);
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
    return tex;
  }

  let mesh = null, aP = null, head = 0, CAP = 0;
  function build() {
    CAP = CBZ.deviceClass === "phone" ? 220 : 700;
    const L = CBZ.waterLightUniforms(), geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);                                       // (uv.y then runs toward -Z: the toes are turned below)
    aP = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4).fill(-1e6), 4);
    aP.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aP", aP);
    const mat = new THREE.ShaderMaterial({
      name: "sand-prints",
      uniforms: {
        uMap: { value: atlas() }, uT: { get value() { return CBZ.waterClock(); }, set value(v) {} },
        uKeyDir: L.uKeyDir, uKeyRad: L.uKeyRad, uSkyAmb: L.uSkyAmb,
      },
      vertexShader: [
        "attribute vec4 aP;",                                         // pressed at, lasts, how deep, which tile
        "uniform float uT;",
        "varying vec2 vUv; varying vec3 vX; varying vec3 vY; varying vec3 vN; varying float vK;",
        "void main() {",
        "  mat4 M = modelMatrix * instanceMatrix; vec4 w = M * vec4(position, 1.0);",
        "  float a = (uT - aP.x) / max(aP.y, 0.01), D = distance(w.xyz, cameraPosition);",
        "  vK = aP.z * step(0.0, a) * (1.0 - smoothstep(0.35, 1.0, a)) * (1.0 - smoothstep(28.0, 60.0, D));",
        "  vUv = vec2((aP.w + uv.x) / " + NT.toFixed(1) + ", uv.y);",
        "  vX = normalize(M[0].xyz); vY = -normalize(M[2].xyz); vN = normalize(M[1].xyz);",
        "  gl_Position = vK > 0.01 ? projectionMatrix * viewMatrix * w : vec4(2.0, 2.0, 2.0, 1.0);",
        "}"].join("\n"),
      fragmentShader: [
        "uniform sampler2D uMap; uniform vec3 uKeyDir; uniform vec3 uKeyRad; uniform vec3 uSkyAmb;",
        "varying vec2 vUv; varying vec3 vX; varying vec3 vY; varying vec3 vN; varying float vK;",
        "void main() {",
        "  vec4 t = texture2D(uMap, vUv); vec2 g = (t.rg - 0.5) * 2.4;",
        "  vec3 n = normalize(vN - (vX * g.x + vY * g.y) * vK), L = uKeyDir;",
        "  float nl = max(dot(vN, L), 0.0), key = dot(uKeyRad, vec3(0.333)), sky = dot(uSkyAmb, vec3(0.333));",
        // the wall on the sun's side throws its shadow across the floor
        "  vec2 s = vec2(dot(L, vX), dot(L, vY)) / max(nl, 0.18) * 0.016;",
        "  float up = texture2D(uMap, vUv + s / vec2(" + (SW * NT).toFixed(3) + ", " + SH.toFixed(3) + ")).b;",
        "  float sh = smoothstep(0.10, 0.42, up - t.b);",
        "  float a = (sky * (0.45 + 0.55 * smoothstep(0.1, 0.68, t.b)) + key * max(dot(n, L), 0.0) * (1.0 - 0.9 * sh)) / max(sky + key * nl, 0.001);",
        // (the picture's own curve: what is multiplied is already on the screen's scale)
        "  a = pow(clamp(a, 0.03, 2.5), 0.62);",
        "  gl_FragColor = vec4(vec3(0.5 * mix(1.0, a, t.a * min(1.0, vK * 1.3))), 1.0);",
        "}"].join("\n"),
      transparent: true, depthWrite: false, side: THREE.DoubleSide,   // (a left foot is the right one mirrored)
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    mesh = new THREE.InstancedMesh(geo, mat, CAP);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false; mesh.renderOrder = -3; mesh.name = "sand-prints"; mesh.userData.dynamic = true;
    CBZ.scene.add(mesh);
  }

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qy = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  /* Press a foot in at (x, z). yaw: where the toes point; size 1 = a grown
     man's; bare: no shoe. */
  function press(x, y, z, yaw, size, bare, left) {
    if (sandAt(x, y, z) < 0.5) return false;
    if (!mesh) build();
    const wet = _o.wet, H = CBZ.floorAt, e = 0.3;
    if (H) { _n.set(H(x - e, z) - H(x + e, z), 2 * e, H(x, z - e) - H(x, z + e)); if (!(_n.x * _n.x + _n.z * _n.z < 0.5)) return false; _n.normalize(); } else _n.copy(UP);
    _q.setFromUnitVectors(UP, _n).multiply(_qy.setFromAxisAngle(UP, yaw + Math.PI));
    _m.compose(_p.set(x, y, z).addScaledVector(_n, 0.012 + (head % 7) * 0.0012), _q, _s.set(SW * size * (left ? -1 : 1), 1, SH * size));
    mesh.setMatrixAt(head, _m);
    const a = aP.array, i = head * 4;
    a[i] = CBZ.waterClock(); a[i + 1] = _o.life; a[i + 2] = 1 - 0.35 * wet; a[i + 3] = wet < 0.35 ? 1 : bare ? 2 : 0;
    const im = mesh.instanceMatrix;
    im.addUpdateRange(head * 16, 16); im.needsUpdate = true;
    aP.addUpdateRange(i, 4); aP.needsUpdate = true;
    head = (head + 1) % CAP;
    if (mesh.count < CAP) mesh.count++;
    return true;
  }
  CBZ.sandPrints.press = press;

  const NEAR2 = 55 * 55;
  // (entities/gait.js, at every touchdown of a body it walks; F: where the foot stands, leg: hip to sole, 0.665 m on a man)
  CBZ.footDown = function (ch, F, i, leg) {
    if (!CBZ.camera) return;
    const c = CBZ.camera.position, dx = F.x - c.x, dz = F.z - c.z;
    if (dx * dx + dz * dz > NEAR2) return;
    press(F.x, F.y, F.z, F.yaw, Math.max(0.5, Math.min(1.2, (leg || 0.665) / 0.665)), !!ch._fw && /bare/.test(ch._fw.style), i === 1);
  };
})();
