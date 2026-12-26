/* ============================================================
   city/carflame.js — THE FIRE BEHIND A ROCKET ON A CAR.

   A stream of soft round puffs, born at the bell and blown straight back,
   opening and thinning as they go: a short blue-white heart at each bell, then
   yellow, orange, deep orange, nothing. It looks the same from the side and
   from behind, which is where the driver's own camera is. They are laid OVER
   one another and not added up: added, after the tone curve, orange on orange
   is white (it was one white cone, longer than the car). The same draw lays the
   light of it on the road, by how dark it is.

   One mesh a car, both bells; its numbers go in as uniforms, nothing is written
   per puff. No lamp: a light that comes and goes makes every shader in the
   street new.

     const f = CBZ.carFlame.make([[x, y, z], [x, y, z]])   the mouths, blowing to -z of the parent
     CBZ.carFlame.set(f, left, right, dt, groundY)         0..1 a bell
     CBZ.carFlame.LONG                                     metres at full thrust
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE) return;
  const N = 34, HEART = 10, LONG = 2.3, RAD = 0.22;
  const VS = [
    "attribute vec2 aC; attribute float aI; attribute float aK; attribute float aB;",
    "uniform float uT; uniform float uLong; uniform float uRad; uniform float uY; uniform vec2 uP;",
    "varying vec2 vC; varying float vU; varying float vK; varying float vA; varying float vH;",
    "float h11(float n) { return fract(sin(n * 91.7) * 43758.5453); }",
    "void main() {",
    "  float p = aB < 0.5 ? uP.x : uP.y;",
    "  vec3 m = (modelMatrix * vec4(position, 1.0)).xyz;",
    "  vec3 d = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, -1.0));",
    "  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);",
    "  vec3 U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);",
    "  float w = 0.90 + 0.07 * sin(uT * 41.0 + aB * 2.0) + 0.05 * sin(uT * 67.0 + aB);",
    "  float L = uLong * (0.30 + 0.70 * p) * w;",
    "  vec3 q = m; float u = 0.0; float a = p; float h = 0.5;",
    "  if (aK < 0.5) {",                                       // the stream
    "    float c = aI + uT * 3.4; u = fract(c); h = h11(floor(c) + aI * 7.0);",
    "    float r = uRad * (0.62 + 1.15 * u - 0.45 * u * u) * (0.84 + 0.32 * h) * (0.55 + 0.45 * p);",
    "    q += d * (L * u * (0.90 + 0.20 * h)) + (R * (h - 0.5) + U * (fract(h * 7.3) - 0.5)) * r * 0.55 * u;",
    "    q += (R * aC.x + U * aC.y) * r;",
    "    a *= smoothstep(0.0, 0.07, u) * pow(1.0 - u, 1.15) * 0.62;",
    "  } else if (aK < 1.5) {",                                // the heart
    "    u = aI; float r = uRad * (0.81 - 0.44 * u) * w * (0.63 + 0.37 * p);",
    "    q += d * (-0.13 + (0.18 + 0.25 * L) * u); q += (R * aC.x + U * aC.y) * r;",
    "    a *= (0.86 - 0.52 * u) * (0.67 + 0.33 * p);",
    "  } else {",                                              // its light on the road
    "    vec3 f = normalize(vec3(d.x, 0.0, d.z)); vec3 s = vec3(-f.z, 0.0, f.x);",
    "    q = vec3(m.x, uY + 0.035, m.z) + f * (0.9 + aC.y * 2.3) + s * aC.x * 1.7; a = 0.5 * (uP.x + uP.y) * w;",
    "  }",
    "  if (p < 0.02 && aK < 1.5) q = m;",
    "  vC = aC; vU = u; vK = aK; vA = a; vH = h;",
    "  gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);",
    "}",
  ].join("\n");
  const FS = [
    "uniform float uNight;",
    "varying vec2 vC; varying float vU; varying float vK; varying float vA; varying float vH;",
    "void main() {",
    "  float g = max(0.0, exp(-dot(vC, vC) * 3.2) - 0.0408) * 1.0425;",
    "  vec3 c; float a;",
    "  if (vK < 0.5) {",
    "    c = mix(vec3(1.50, 0.66, 0.16), vec3(1.30, 0.21, 0.012), smoothstep(0.05, 0.38, vU));",
    "    c = mix(c, vec3(0.55, 0.055, 0.006), smoothstep(0.45, 1.0, vU)) * (0.86 + 0.28 * vH);",
    "    a = g * vA;",
    "  } else if (vK < 1.5) {",
    "    vec3 core = mix(vec3(0.41, 0.78, 1.90), vec3(1.65, 1.30, 0.68), smoothstep(0.18, 0.81, vU));",
    "    c = mix(core, vec3(0.065, 0.23, 1.45), smoothstep(0.05, 0.55, dot(vC, vC))); a = g * vA;",
    "  }",
    "  else { c = vec3(1.00, 0.24, 0.035); a = g * g * vA * (0.05 + 0.40 * uNight); }",
    "  if (a < 0.004) discard;",
    "  gl_FragColor = vec4(c, a);",
    "  #include <tonemapping_fragment>",
    "  #include <colorspace_fragment>",
    "}",
  ].join("\n");
  let base = null;
  function material() {
    if (!base) { base = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uLong: { value: LONG }, uRad: { value: RAD }, uY: { value: 0 }, uNight: { value: 0 }, uP: { value: new THREE.Vector2() } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }); base.name = "car-flame"; base._shared = true; }
    if (CBZ.smokeAir) CBZ.smokeAir.own(base);
    return base;
  }
  // the first one is lit in the middle of a drive: its shader is made before that
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "car-flame", order: 47, ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && CBZ.warmStandIn); }, make: function () { return [CBZ.warmStandIn(material(), "")]; } });
  function make(mouths) {
    const P = [], C = [], I = [], K = [], B = [], X = []; let v = 0;
    const quad = (m, i, k, b) => { for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(m[0], m[1], m[2]); C.push(c[0], c[1]); I.push(i); K.push(k); B.push(b); } X.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4; };
    quad([(mouths[0][0] + mouths[mouths.length - 1][0]) / 2, mouths[0][1], mouths[0][2]], 0, 2, 0);
    mouths.forEach((m, b) => { for (let i = 0; i < N; i++) quad(m, i / N, 0, b); }); mouths.forEach((m, b) => { for (let i = 0; i < HEART; i++) quad(m, 1 - i / (HEART - 1), 1, b); });     // (the hearts last: on top of the stream)
    const g = new THREE.BufferGeometry(), put = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s)); put("position", P, 3); put("aC", C, 2); put("aI", I, 1); put("aK", K, 1); put("aB", B, 1); g.setIndex(X); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(mouths[0][0], mouths[0][1], mouths[0][2] - LONG / 2), LONG + 1.5);
    const mat = material().clone(), o = new THREE.Mesh(g, mat); mat.name = "car-flame"; o.name = "car_flame"; o.visible = false; o.castShadow = o.receiveShadow = false; o.renderOrder = 8; o.raycast = function () {}; o.userData.noHit = true; o.userData.dynamic = true; o.userData.carFlame = true;
    return o;
  }
  function set(o, l, r, dt, y) {
    if (!o) return;
    const u = o.material.uniforms, on = l > .02 || r > .02;
    o.visible = on;
    u.uP.value.set(on ? l : 0, on ? r : 0);
    if (!on) return;
    u.uT.value = (u.uT.value + (dt || 0)) % 97; u.uY.value = y || 0; u.uNight.value = Math.max(0, Math.min(1, CBZ.nightAmount || 0));
  }
  CBZ.carFlame = { make: make, set: set, LONG: LONG, RAD: RAD, VS: VS, FS: FS };
})();
