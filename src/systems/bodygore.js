"use strict";
/* ============================================================================
   systems/bodygore.js — WHAT TEETH, CLAWS, HORNS AND WEIGHT DO TO A BODY.

   The injury is drawn IN THE SKIN, by the body's own material: every wound is a
   record in the mesh's rest space (so it rides the skin through every pose,
   the fall and the corpse), and the fragment shader opens it there — a torn
   cavity with a floor below the surface (parallax and relief), a pale rim of
   hide and fat, red muscle — then soaks the coat or the cloth round it, runs
   down it, shines while it is wet and goes brown as it dries. It replaces the
   stuck-on bite geometry for every body it takes (wounds.js bodyBite and
   creatureBiteChunk hand over here), and costs nothing until a body is hurt.

     CBZ.bodyGore.strike(attacker, victim, dmg)          one landed animal blow: kind, place
                                                         and size from the animal that struck it
     CBZ.bodyGore.mark(actor, wp, o)                     one injury at a world point
        o.kind  bite | claw | hole | slash | blunt | stain
        o.r     its half size, m      o.depth  how deep it is torn, m
        o.soak  how far blood spreads into the coat, m      o.run  how far it runs, m
        o.dir   the way the blow travelled (world)          o.by   the attacker
     CBZ.bodyGore.clear(actor)                           a rig handed to somebody else
     CBZ.bodyGore.audit()
   ========================================================================== */
(function () {
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const N = 10, NEAR2 = 60 * 60, BODIES = 40;
  const KIND = { bite: 0, claw: 1, hole: 2, blunt: 3, stain: 4, slash: 5 };
  const T = { value: 0 };
  const BODY = [];                                   // actors wearing blood, oldest first
  const AUD = { strikes: 0, marks: 0, merged: 0, far: 0, missed: 0, ms: 0, msMax: 0, warmed: 0 };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ------------------------------------------------------------ the shader */
  const DECL = `
#define BG_N ${N}
uniform int uBgN; uniform float uBgT; uniform float uBgS;
uniform vec4 uBgA[BG_N]; uniform vec4 uBgB[BG_N]; uniform vec4 uBgC[BG_N]; uniform vec4 uBgD[BG_N]; uniform vec4 uBgE[BG_N];
varying vec3 vBgP; varying vec3 vBgV;
float bgWet, bgCav, bgSoak;
float bgHash(vec3 p){ p = fract(p * .3183099 + vec3(.11, .17, .13)); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bgNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(bgHash(i), bgHash(i + vec3(1,0,0)), f.x), mix(bgHash(i + vec3(0,1,0)), bgHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bgHash(i + vec3(0,0,1)), bgHash(i + vec3(1,0,1)), f.x), mix(bgHash(i + vec3(0,1,1)), bgHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
// the opening, 0 whole .. 1 open, on the wound's own plane in units of its half size
float bgShape(vec2 p, float k, float sev, float sd){
  float n = bgNoise(vec3(p * 3.1, sd)) - .5, n2 = bgNoise(vec3(p * 9.0, sd + 7.)) - .5;
  if (k < .5) {
    float a = length(p * vec2(.86, 1.16)) + n * .62 + n2 * .26;
    float cav = smoothstep(.10, -.12, a - .78 * sev);
    vec2 q = abs(p) - vec2(.52, .80); q.y += .16 * n2;
    float pu = smoothstep(.17, .07, length(q * vec2(1.0, .5)));
    vec2 q2 = abs(p) - vec2(.17, .92);
    pu = max(pu, .75 * smoothstep(.10, .04, length(q2 * vec2(1., .7))));
    return max(cav, pu);
  }
  if (k < 1.5) {
    float yy = p.y / .27 + (bgNoise(vec3(p.x * 2.2, sd, 1.)) - .5) * .7, id = floor(yy + 2.);
    if (id < 0. || id > 3.) return 0.;
    float l = 1. - .42 * bgHash(vec3(id, sd, 3.)), x = (p.x + .2 * (bgHash(vec3(id, sd, 9.)) - .5)) / l;
    float w = .30 * sev * sqrt(max(0., 1. - x * x)) * (.62 + .9 * bgNoise(vec3(p.x * 7., id, sd)));
    return smoothstep(w, w * .45 - .02, abs(fract(yy) - .5) + n2 * .10) * step(.01, w);
  }
  if (k < 2.5) return smoothstep(.09, -.10, length(p * vec2(1., .86)) + n * .30 + n2 * .10 - .52);
  if (k < 3.5) {
    float w = .15 * sev * smoothstep(.62, .2, abs(p.x));
    return smoothstep(w, w * .3 - .01, abs(p.y + (bgNoise(vec3(p.x * 3., sd, 2.)) - .5) * .8) + n2 * .08) * step(.02, w);
  }
  if (k < 4.5) return 0.;
  float w5 = .20 * sqrt(max(0., 1. - p.x * p.x)) * (.6 + .8 * bgNoise(vec3(p.x * 5., 2., sd)));
  return smoothstep(w5, w5 * .4 - .02, abs(p.y + n * .22)) * step(.01, w5);
}
void bgBody(inout vec3 col, inout vec3 nrm, vec3 vp){
  bgWet = 0.; bgCav = 0.; bgSoak = 0.;
  if (uBgN < 1) return;
  vec3 P = vBgP * uBgS, V = normalize(vBgV);
  float H = 0., bruise = 0., dry = 1., deep = 0., rim = 0., thick = 0.;
  float px = length(fwidth(P)), fine = clamp(1.35 - px * 46., 0., 1.), fine2 = clamp(1.5 - px * 40., 0., 1.), fine3 = clamp(1.5 - px * 20., 0., 1.);     // (detail smaller than a pixel is not drawn)
  float fi = mix(.5, bgNoise(P * 46.), fine), md = bgNoise(P * 13.), str = 0.;
  for (int i = 0; i < BG_N; i++) {
    if (i >= uBgN) break;
    vec4 A = uBgA[i], B = uBgB[i], C = uBgC[i], D = uBgD[i], E = uBgE[i];
    vec3 d = P - A.xyz; float r = A.w, reach = r * 1.7 + D.x * 1.6 + D.y;
    if (dot(d, d) > reach * reach) continue;
    float age = max(0., uBgT - C.w), g = 1. - exp(-age * .32), al = dot(d, C.xyz);
    vec3 h = d - C.xyz * al;
    float hl = length(h), dn = exp(-age / 55.);
    // soaked in: long down the coat, short up it, its edge drawn out in clumps
    float sr = (r * .55 + D.x * (.25 + .75 * g)) * (.72 + .56 * md);
    float q = length(vec2(hl, al * (al > 0. ? .55 : 1.15)));
    float comb = mix(.5, bgNoise(vec3(h * 60. + C.xyz * al * 9.) + D.w), fine2);
    float s = smoothstep(sr * 1.05, sr * .55, q + (comb - .5) * sr * .75);
    // and it runs: a few lanes, each its own length
    float ln = mix(.5, bgNoise(h * 34. + D.w), fine3), rl = D.y * g * (.25 + 1.1 * bgNoise(h * 15. + D.w * 3.));
    float rn = smoothstep(.54, .66, ln) * step(0., al) * smoothstep(rl, rl * .88 - .002, al) * smoothstep(sr + r * .5, sr * .5, hl);
    s = max(s, rn);
    float tk = max(rn, smoothstep(sr * .75, sr * .2, q)) * D.z;
    // (what rubbed off on the one that did it: a wet film, thickest where it went in)
    if (B.w > 3.5 && B.w < 4.5) { s *= smoothstep(.95, .25, q / (sr * 1.1)) * smoothstep(.30, .72, bgNoise(P * 26. + D.w) * .8 + fi * .35) * .62; tk *= .3; }
    bgSoak = max(bgSoak, s); thick = max(thick, tk);
    if (s > .05) dry = min(dry, 1. - dn);
    // the opening itself
    vec3 nn = E.xyz, tt = B.xyz, bb = cross(nn, tt);
    float z = dot(d, nn), gate = smoothstep(-r * 1.5, -r * .7, z);
    if (B.w > 2.5 && B.w < 3.5) bruise = max(bruise, gate * smoothstep(r * 1.5, r * .4, length(d) + (md - .5) * r * .8) * (.35 + .65 * g));
    if (gate < .01 || E.w <= 0.) continue;
    vec2 uv = vec2(dot(d, tt), dot(d, bb)) / r;
    if (dot(uv, uv) > 2.6) continue;
    float c = bgShape(uv, B.w, D.z, D.w) * gate;
    if (c > .003) {
      vec2 vv = vec2(dot(V, tt), dot(V, bb)) / max(.35, dot(V, nn));
      float fl = bgShape(uv - vv * E.w / r * .9, B.w, D.z, D.w);
      if (c > bgCav) { str = bgNoise(vec3(uv.x * 3., uv.y * 26., D.w)); deep = fl; rim = c; }
      bgCav = max(bgCav, c); H -= c * E.w * (.55 + .25 * str * fine);
    }
    // the lip stands up round it
    float lip = bgShape(uv * .86, B.w, D.z, D.w) * gate; H += max(0., lip - c) * E.w * .28;
    thick = max(thick, lip * .8);
  }
  if (bgSoak < .004 && bgCav < .004 && bruise < .004) return;
  float wet = (1. - dry);
  col = mix(col, col * vec3(.52, .30, .34), bruise * .75 * (1. - bgSoak));
  vec3 blood = mix(vec3(.205, .006, .008), vec3(.085, .017, .013), dry * .85);
  blood *= mix(1.12, .62, thick) * (.78 + .44 * fi);
  // thin at its edge it only dyes what it lies on; thick it hides it
  vec3 dyed = col * mix(vec3(.40, .055, .05), vec3(.32, .13, .10), dry) + blood * .25;
  col = mix(col, mix(dyed, blood, smoothstep(.35, .95, bgSoak * (.55 + .6 * thick) + (fi - .5) * .35)), smoothstep(.02, .5, bgSoak));
  if (bgCav > .003) {
    vec3 muscle = mix(vec3(.17, .013, .013), vec3(.075, .004, .006), str * .8 + .2 * fi);
    vec3 fat = mix(vec3(.17, .016, .015), mix(vec3(.30, .12, .085), vec3(.17, .02, .018), smoothstep(.2, .6, md)), fine3);
    vec3 fl = mix(vec3(.018, .001, .002), muscle, smoothstep(.1, .85, deep));
    fl = mix(fat, fl, smoothstep(.25, .62, rim + (fi - .5) * .25));
    col = mix(col, fl, smoothstep(.04, .3, bgCav));
  }
  H += bgSoak * (comb_(P) - .5) * .003 * fine;
  H *= fine3;
  vec3 sx = dFdx(vp), sy = dFdy(vp), R1 = cross(sy, nrm), R2 = cross(nrm, sx);
  float det = dot(sx, R1); vec3 gr = sign(det) * (dFdx(H) * R1 + dFdy(H) * R2);
  vec3 nb = abs(det) * nrm - gr; float nl = length(nb);
  if (nl > 1e-12) nrm = normalize(mix(nrm, nb / nl, .7));
  bgWet = max(bgCav * .6, smoothstep(.25, .9, bgSoak) * (.30 + .7 * thick) * wet) * (.35 + .65 * fine3);
}
`.replace("void bgBody", "float comb_(vec3 p){ return bgNoise(p * vec3(70., 26., 70.)); }\nvoid bgBody");
  const V_DECL = "varying vec3 vBgP; varying vec3 vBgV;\n";
  const V_MAIN = `
vBgP = position;
{ mat3 bgM = mat3(modelViewMatrix);
#ifdef USE_SKINNING
  bgM = bgM * mat3(bindMatrixInverse * skinMatrix * bindMatrix);
#endif
  vBgV = -mvPosition.xyz * bgM; }
`;
  // wet blood answers the sun with a hard small highlight, and the sky at a grazing angle
  const F_SHINE = `
if (bgWet > .003) {
  vec3 bgE = normalize(vViewPosition);
  float bgF = pow(1. - clamp(dot(normal, bgE), 0., 1.), 4.);
  outgoingLight += bgWet * bgF * vec3(.13, .15, .17);
#if NUM_DIR_LIGHTS > 0
  vec3 bgHv = normalize(directionalLights[0].direction + bgE);
  float bgLit = clamp(dot(reflectedLight.directDiffuse, vec3(1.)) / (dot(diffuseColor.rgb, vec3(1.)) + .04) * 2.2, 0., 1.);
  float bgNh = max(0., dot(normal, bgHv));
  outgoingLight += bgWet * bgLit * (pow(bgNh, 70.) * .24 + pow(bgNh, 14.) * .10) * vec3(1., .93, .88);
#endif
}
`;
  function dress(mat) {
    // (Material.copy sends userData through JSON: the shared record is passed by hand)
    const ud = mat.userData; mat.userData = {};
    let c; try { c = mat.clone(); } finally { mat.userData = ud; }
    c.userData = ud;
    const U = blank();
    const own = mat.onBeforeCompile, key = mat.customProgramCacheKey ? mat.customProgramCacheKey() : "";
    c.onBeforeCompile = function (s, r) {
      if (own) own.call(mat, s, r);
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n" + V_DECL)
        .replace("#include <project_vertex>", "#include <project_vertex>\n" + V_MAIN);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + DECL)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nbgBody(diffuseColor.rgb, normal, -vViewPosition);")
        .replace("#include <opaque_fragment>", F_SHINE + "#include <opaque_fragment>");
    };
    c.customProgramCacheKey = function () { return "bg|" + key; };
    c._bg = { U: U, from: mat };
    return c;
  }
  /* FUR (units/kit/coat.js): the strands stand on shells of their own, over the skin. Over
     a torn place there is no hair, and round it what is left is short. Tested where the
     strand IS, not where it grows, or the coat uphill of a claw mark lies down across it. */
  const FUR = `
void bgFur(){
  if (uBgN < 1) return;
  vec3 P = vBgP * uBgS;
  for (int i = 0; i < BG_N; i++) {
    if (i >= uBgN) break;
    vec4 A = uBgA[i], B = uBgB[i], D = uBgD[i], E = uBgE[i];
    if (E.w <= 0.) continue;
    vec3 d = P - A.xyz; vec2 uv = vec2(dot(d, B.xyz), dot(d, cross(E.xyz, B.xyz))) / A.w;
    if (dot(uv, uv) > 3.4 || dot(d, E.xyz) < -A.w * 1.2) continue;
    if (bgShape(uv * .9, B.w, D.z, D.w) > .10) discard;
    if (vCoH > .4 && bgShape(uv * .72, B.w, D.z, D.w) > .10) discard;
  }
}
`;
  function blank() {
    const U = { uBgN: { value: 0 }, uBgT: T, uBgS: { value: 1 } };
    for (const k of "ABCDE") U["uBg" + k] = { value: Array.from({ length: N }, () => new THREE.Vector4(0, 0, 0, 0)) };
    return U;
  }
  const WHOLE = blank();
  function shear(mat, U) {
    if (!mat || mat._bgFur === U) return;
    const had = mat._bgFur; mat._bgFur = U;
    if (!had) {
      const own = mat.onBeforeCompile, key = mat.customProgramCacheKey();
      mat.onBeforeCompile = function (s, r) {
        own.call(mat, s, r); Object.assign(s.uniforms, mat._bgFur);
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n" + V_DECL)
          .replace("#include <skinning_vertex>", "vBgP = transformed; vBgV = vec3(0.);\n#include <skinning_vertex>");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + DECL + FUR)
          .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nbgFur();");
      };
      mat.customProgramCacheKey = function () { return "bgf|" + key; };
    }
    mat.needsUpdate = true;
  }
  const coatOf = (a) => (CBZ.coat && a && a.beast !== undefined && a.group ? CBZ.coat.rec(a) : null);
  // its shells wear what its skin wears
  function shearBody(a) {
    const c = a._coat; if (!c || !c.own || !c.own.shell || !a._bg) return;
    for (const W of a._bg.list) if (W.o === c.mesh) shear(c.own.shell, W.mat._bg.U);
  }
  const LIT = { MeshLambertMaterial: 1, MeshPhongMaterial: 1, MeshStandardMaterial: 1, MeshPhysicalMaterial: 1 };
  function takes(mat) { return mat && !Array.isArray(mat) && LIT[mat.type] && !mat.transparent && mat.normalMap == null; }

  /* ------------------------------------------------------------ the body's skin */
  // the drawn, lit, opaque meshes of a body (the eyes, the teeth and hidden parts are not skin)
  const SKIP = /^(eye|lid|lash|far|teeth|mouth|lip|hat-strap)/;
  function meshesOf(a) {
    const out = [];
    a.group.traverseVisible(function (o) {
      if (!o.isMesh || o.isInstancedMesh || SKIP.test(o.name)) return;
      const g = o.geometry;
      if (g && g.attributes.position && g.attributes.position.count > 30 && takes(o.material)) out.push(o);
    });
    return out;
  }
  const _m = new THREE.Matrix4(), _pre = new THREE.Matrix4(), _v = new THREE.Vector3(), _s = new THREE.Sphere();
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Vector3(), _tri = new THREE.Triangle(), _w = new THREE.Vector3();
  let WP = new Float32Array(0);
  // each vertex's strongest bone, read once a geometry
  const BONES = new WeakMap();
  function boneOf(g) {
    let B = BONES.get(g); if (B) return B;
    const W = g.attributes.skinWeight, I = g.attributes.skinIndex, n = W.count; B = new Uint16Array(n);
    for (let i = 0; i < n; i++) { let w = -1; for (let j = 0; j < 4; j++) { const x = W.getComponent(i, j); if (x > w) { w = x; B[i] = I.getComponent(i, j); } } }
    BONES.set(g, B); return B;
  }
  // rest -> world of one vertex's strongest bone (the whole mesh's, when it has none)
  function restMatrix(o, vi, out) {
    if (!o.isSkinnedMesh) return out.copy(o.matrixWorld);
    return boneMatrix(o, boneOf(o.geometry)[vi], out);
  }
  function boneMatrix(o, k, out) {
    const S = o.skeleton;
    // (an attached skin's bindMatrixInverse is only brought up to date by the render's own
    // updateMatrixWorld, and it cancels the mesh's matrix: leave both out)
    if (o.bindMode === "attached") out.copy(S.bones[k].matrixWorld); else out.multiplyMatrices(o.matrixWorld, o.bindMatrixInverse).multiply(S.bones[k].matrixWorld);
    return out.multiply(S.boneInverses[k]).multiply(o.bindMatrix);
  }
  // every vertex in the world, by its strongest bone: right to a centimetre, and cheap
  function worldVerts(o) {
    const g = o.geometry, P = g.attributes.position, n = P.count;
    if (WP.length < n * 3) WP = new Float32Array(n * 3 + 3000);
    const M = [];
    if (o.isSkinnedMesh) {
      const BO = boneOf(g);
      for (let i = 0; i < n; i++) {
        const k = BO[i], e = (M[k] || (M[k] = boneMatrix(o, k, new THREE.Matrix4()))).elements, x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        WP[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; WP[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; WP[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
    } else {
      const e = o.matrixWorld.elements;
      for (let i = 0; i < n; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        WP[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; WP[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; WP[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
    }
    return n;
  }
  /* the nearest skin to a world point: the mesh, the point in ITS rest space, the
     outward normal there. A face looking away from where the blow came from costs
     more than its distance, so a jaw inside the body marks the side it came in by. */
  function nearest(o, wp, from, max, best) {
    if (!o.isSkinnedMesh) {
      const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      _s.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      if (_s.center.distanceTo(wp) - _s.radius > Math.min(max, best ? best.cost : 1e9)) return best;
    }
    const n = worldVerts(o), g = o.geometry, X = g.index, nt = (X ? X.count : n) / 3;
    let lim = best ? best.cost : max;
    for (let t = 0; t < nt; t++) {
      const i = X ? X.getX(t * 3) : t * 3, j = X ? X.getX(t * 3 + 1) : t * 3 + 1, k = X ? X.getX(t * 3 + 2) : t * 3 + 2;
      const ax = WP[i * 3], ay = WP[i * 3 + 1], az = WP[i * 3 + 2];
      const e1 = Math.abs(WP[j * 3] - ax) + Math.abs(WP[j * 3 + 1] - ay) + Math.abs(WP[j * 3 + 2] - az) + Math.abs(WP[k * 3] - ax) + Math.abs(WP[k * 3 + 1] - ay) + Math.abs(WP[k * 3 + 2] - az);
      const dx = ax - wp.x, dy = ay - wp.y, dz = az - wp.z, rr = lim + e1;
      if (dx * dx + dy * dy + dz * dz > rr * rr) continue;
      _tri.a.set(ax, ay, az); _tri.b.set(WP[j * 3], WP[j * 3 + 1], WP[j * 3 + 2]); _tri.c.set(WP[k * 3], WP[k * 3 + 1], WP[k * 3 + 2]);
      if (_tri.getArea() < 1e-9) continue;
      _tri.closestPointToPoint(wp, _q); _tri.getNormal(_w);
      let cost = _q.distanceTo(wp);
      if (from) { const f = _w.x * from.x + _w.y * from.y + _w.z * from.z; if (f > 0) cost += f * 0.6 * max; }
      if (cost >= lim) continue;
      lim = cost;
      if (!best) best = { p: new THREE.Vector3(), n: new THREE.Vector3(), rest: new THREE.Vector3(), M: new THREE.Matrix4() };
      _tri.getBarycoord(_q, _c);
      const P = g.attributes.position;
      best.rest.set(0, 0, 0);
      best.rest.addScaledVector(_a.fromBufferAttribute(P, i), _c.x).addScaledVector(_a.fromBufferAttribute(P, j), _c.y).addScaledVector(_a.fromBufferAttribute(P, k), _c.z);
      best.cost = cost; best.p.copy(_q); best.n.copy(_w); best.o = o; best.vi = _c.x > _c.y && _c.x > _c.z ? i : _c.y > _c.z ? j : k;
    }
    if (best && best.o === o && best.done !== o) { restMatrix(o, best.vi, best.M); best.done = o; }
    return best;
  }
  function toRest(M, v, out) {                       // a world direction in the rest space
    const e = M.elements;
    out.set(e[0] * v.x + e[1] * v.y + e[2] * v.z, e[4] * v.x + e[5] * v.y + e[6] * v.z, e[8] * v.x + e[9] * v.y + e[10] * v.z);
    return out.lengthSq() > 1e-12 ? out.normalize() : out.set(0, -1, 0);
  }

  /* ------------------------------------------------------------ the records */
  const DOWN = new THREE.Vector3(0, -1, 0), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3();
  function wear(a, o) {
    let R = a._bg;
    if (!R) {
      R = a._bg = { list: [], row: a.row, group: a.group };
      BODY.push(a);
      if (BODY.length > BODIES) clear(BODY[0]);
    }
    let W = null;
    for (let i = 0; i < R.list.length; i++) if (R.list[i].o === o) { W = R.list[i]; break; }
    if (!W) { W = { o: o, n: 0, mat: dress(o.material), was: o.material }; R.list.push(W); o.material = W.mat; }
    else if (o.material !== W.mat && takes(o.material)) {     // somebody re-dressed it: the blood goes on over that
      const U = W.mat._bg.U, m2 = dress(o.material), U2 = m2._bg.U;
      for (const k in U) if (k !== "uBgT") U2[k].value = U[k].value;
      W.mat.dispose(); W.mat = m2; W.was = o.material; o.material = m2;
    }
    return W;
  }
  function put(a, o, M, rest, nrm, along, K, sev) {
    const W = wear(a, o), U = W.mat._bg.U;
    const e = M.elements, s = Math.hypot(e[0], e[1], e[2]) || 1;
    U.uBgS.value = s;
    _r.copy(rest).multiplyScalar(s);
    const A = U.uBgA.value, B = U.uBgB.value, C = U.uBgC.value, D = U.uBgD.value, E = U.uBgE.value;
    // the same place torn again opens further; it is not a second wound on top
    let k = -1, bd = 1e9;
    for (let i = 0; i < W.n; i++) {
      const d = Math.hypot(A[i].x - _r.x, A[i].y - _r.y, A[i].z - _r.z), same = B[i].w === K.k;
      if (same && d < (A[i].w + K.r) * 0.42 && d < bd) { bd = d; k = i; }
    }
    if (k >= 0) {
      A[k].w = Math.min(A[k].w * 1.08, K.r * (K.k === 4 ? 1.1 : 1.45));
      const cap = K.k === 4 ? 1.25 : 1.8;
      D[k].x = Math.min(D[k].x + K.soak * 0.2, K.soak * cap); D[k].y = Math.min(D[k].y + K.run * 0.2, K.run * cap);
      D[k].z = Math.min(1, D[k].z + 0.15 * sev); E[k].w = Math.min(E[k].w * 1.12, K.depth * 1.8);
      C[k].w = Math.max(C[k].w, T.value - 12);        // it runs again, from where it had spread to
      AUD.merged++;
      return W;
    }
    if (W.n < N) k = W.n++;
    else { let least = 1e9; for (let i = 0; i < N; i++) { const v = A[i].w * (B[i].w === 4 ? 0.3 : 1) + E[i].w; if (v < least) { least = v; k = i; } } }
    A[k].set(_r.x, _r.y, _r.z, K.r);
    toRest(M, nrm, _n);
    toRest(M, along, _t); _t.addScaledVector(_n, -_t.dot(_n));
    if (_t.lengthSq() < 1e-4) _t.set(_n.y, _n.z, _n.x).cross(_n);
    _t.normalize();
    B[k].set(_t.x, _t.y, _t.z, K.k);
    toRest(M, DOWN, _d);
    C[k].set(_d.x, _d.y, _d.z, T.value);
    D[k].set(K.soak, K.run, sev, Math.random() * 40);
    E[k].set(_n.x, _n.y, _n.z, K.depth);
    U.uBgN.value = W.n;
    return W;
  }
  function near(p) {
    const c = CBZ.camera && CBZ.camera.position;
    return !c || (p.x - c.x) * (p.x - c.x) + (p.z - c.z) * (p.z - c.z) < NEAR2;
  }
  const _K = { k: 0, r: 0.1, soak: 0.1, run: 0.2, depth: 0.03 }, _wp = new THREE.Vector3(), _al = new THREE.Vector3(), _from = new THREE.Vector3();
  /* one injury. Returns where it landed ({x,y,z,nx,ny,nz}) or null. */
  function mark(a, wp, o) {
    if (!a || !a.group || !a.group.parent || a.vehicle || a.child || a._childSafe) return null;
    if (!near(wp)) { AUD.far++; return null; }
    const t0 = performance.now();
    if (a._bg && (a._bg.group !== a.group || (a._bg.row !== a.row && !a.dead))) clear(a);
    a.group.updateWorldMatrix(true, true);
    _wp.set(wp.x, wp.y, wp.z);
    const from = o.dir ? _from.set(o.dir.x, o.dir.y || 0, o.dir.z).normalize() : null;
    const L = meshesOf(a), max = o.max || 1.2;
    let h = null;
    for (let i = 0; i < L.length; i++) h = nearest(L[i], _wp, from, max, h);
    if (!h) { AUD.missed++; return null; }
    _K.k = KIND[o.kind] || 0; _K.r = o.r || 0.08; _K.depth = o.depth != null ? o.depth : _K.r * 0.35;
    _K.soak = o.soak != null ? o.soak : _K.r * 1.6; _K.run = o.run != null ? o.run : _K.r * 3;
    const sev = clamp(o.sev != null ? o.sev : 0.8, 0.15, 1);
    const al = o.along ? _al.set(o.along.x, o.along.y, o.along.z) : from ? _al.copy(from) : _al.set(0, -1, 0);
    // an animal's blood is its coat's to hold (soaked, matted, run down the hair); the tear is ours
    const fur = coatOf(a), wet = fur && fur.mesh === h.o && _K.k !== KIND.stain;
    if (wet) {
      h.o.updateMatrixWorld(true);        // (brings bindMatrixInverse up to date: coat.js finds its spot through it)
      CBZ.coat.stain(a, h.p, { r: _K.r * 0.7 + _K.soak * 0.5, amt: _K.k === KIND.blunt ? 0.4 * sev : 0.45 + 0.35 * sev, run: clamp(_K.run / (_K.r + _K.soak), 0.3, 4) });
      _K.soak = Math.min(_K.soak, _K.r * 0.4); _K.run = 0;
    }
    put(a, h.o, h.M, h.rest, h.n, al, _K, sev);
    if (wet) shearBody(a);
    // a man is many pieces: his vest, his sleeve and his trousers each take their share of it
    if (L.length > 1) {
      const reach = _K.r + _K.soak + _K.run * 0.6, hit = h.o;
      for (let i = 0; i < L.length; i++) {
        const q = L[i], g = q.geometry;
        if (q === hit || q.isSkinnedMesh) continue;
        if (!g.boundingSphere) g.computeBoundingSphere();
        _s.copy(g.boundingSphere).applyMatrix4(q.matrixWorld);
        if (_s.center.distanceTo(h.p) - _s.radius * 0.8 > reach) continue;
        _m.copy(q.matrixWorld).invert(); _v.copy(h.p).applyMatrix4(_m);
        put(a, q, q.matrixWorld, _v, h.n, al, _K, sev);
      }
    }
    AUD.marks++; const ms = performance.now() - t0; AUD.ms += ms; AUD.msMax = Math.max(AUD.msMax, ms);
    const inv = _m.copy(h.o.matrixWorld).invert();
    return { x: h.p.x, y: h.p.y, z: h.p.z, nx: h.n.x, ny: h.n.y, nz: h.n.z, o: h.o, bone: h.o.isSkinnedMesh ? boneOf(h.o.geometry)[h.vi] : -1, rest: h.rest.clone(), loc: h.p.clone().applyMatrix4(inv) };
  }
  // where a mark is NOW (a bleeding wound follows its skin)
  function follow(h) {
    return function (out) {
      if (!h.o.parent) return false;
      (h.bone < 0 ? _pre.copy(h.o.matrixWorld) : boneMatrix(h.o, h.bone, _pre)); _v.copy(h.rest).applyMatrix4(_pre);
      out.x = _v.x; out.y = _v.y; out.z = _v.z; return true;
    };
  }
  function clear(a) {
    const i = BODY.indexOf(a); if (i >= 0) BODY.splice(i, 1);
    const R = a && a._bg; if (!R) return;
    a._bg = null; a._bgLast = null; a._bgDied = false;
    for (const W of R.list) { if (W.o.material === W.mat) W.o.material = W.was; W.mat.dispose(); }
  }

  /* ------------------------------------------------------------ an animal's blow
     What it did it with: its own act this instant (every species names it), else
     what that animal fights with. The sizes are real: a lion's canines stand
     6.5 cm apart and its paw rakes 10 cm wide; a brown bear's paw is 15 cm. */
  const WEAPON = [
    [/elephant/, "tusk"], [/rhino/, "horn"], [/bison|cow|buffalo/, "horn"], [/boar|pig/, "tuskcut"],
    [/horse|zebra|giraffe|deer|elk|moose|caribou|stag|sheep|goat/, "hoof"], [/gorilla/, "fist"], [/chicken/, "peck"],
  ];
  function weaponOf(a) {
    const id = String((a.species && a.species.id) || "");
    let act = "";
    if (a._tg) act = a._tg.mv; else if (a._lion) act = a._lion.act && a._lion.act.kind;
    else if (a._bear) act = a._bear.act && a._bear.act.kind; else if (a._el) act = a._elAct;
    else if (a._fel) act = (a._fel.F && a._fel.F.move) || a._fel.move; else if (a._horse) act = a._horse.act && a._horse.act.kind;
    act = String(act || a._apeStyle || a._atkStyle || "");
    if (/trample|stomp|knee|kick|crush|press/.test(act)) return "hoof";
    if (/swipe|swat|rear|slam|rake|cuff|pounce|leapon|trip/.test(act) && !/gorilla|elephant|horse/.test(id)) return "paw";
    if (/bite|hold|ride|mount|hug|maul|pin|grip/.test(act)) return "jaw";
    for (const w of WEAPON) if (w[0].test(id)) return w[1];
    return "jaw";
  }
  const _j = new THREE.Vector3(), _dir = { x: 0, y: 0, z: 0 }, _alo = { x: 0, y: 0, z: 0 };
  const _gi = { dir: _dir, amount: 1, mist: false, pool: false, player: false, sfx: false };
  const _trunk = new THREE.Vector3();
  function trunk(a) {
    const S = a.char && a.char.skinSlots, o = S && S.torso && S.torso[0] || meshesOf(a)[0];
    if (!o || !o.geometry) return null;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    o.updateWorldMatrix(true, false);
    return _trunk.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld);
  }
  function strike(att, t, dmg, force) {
    if (!att || !t || !t.group || t.vehicle || !(dmg > 0)) return null;
    if (!near(t.pos)) { AUD.far++; return null; }
    const now = T.value, held = now - (t._bgHitT || -9) < 0.25 && t._bgHitBy === att;
    if (held && !force) return null;                 // a hold bills its damage many times a second
    if (force !== "slam") { t._bgHitT = now; t._bgHitBy = att; }      // (the bite that follows a slam is a blow of its own)
    AUD.strikes++;
    const w = force || weaponOf(att), man = !t.beast, L = att.bodyL || (att.rad || 0.6) * 2.4;
    const hx = Math.cos(att.heading || 0), hz = Math.sin(att.heading || 0);
    // (where it is DRAWN: the group, not the sim's point, which leads it at a run)
    const tp = t.group.position, ap = att.group ? att.group.position : att.pos;
    let dx = tp.x - ap.x, dz = tp.z - ap.z;
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const lying = man && (t.downed || t.dead || (t.char && (t.char.koT > 0 || t.char.koPose || (t.char.fall && t.char.fall.on)))), tall = t.beast ? (t.eyeH || 1) : lying ? 0.35 : 1.75;
    // how much of the victim it took
    const frac = clamp(dmg / Math.max(20, t.maxHp > 1e7 ? 100 : t.maxHp), 0.03, 1), sev = clamp(0.45 + frac * 1.6, 0.45, 1);
    // the mouth, where its body has it now, brought to the victim's near side
    let y = tp.y + tall * 0.6;
    const J = CBZ.creatureJawWorld && !att._tg && !att._lion ? CBZ.creatureJawWorld(att) : null;
    if (J && isFinite(J.y) && w === "jaw") y = clamp(J.y, tp.y + 0.12, tp.y + tall * 0.95);
    const r = Math.random, sd = (r() - 0.5);
    const S = clamp(Math.cbrt((att._mass > 0 ? att._mass : 60) / 190), 0.35, 2.6);
    const o = { sev: sev, dir: _dir };
    let yy = y, side = sd * (t.beast ? (t.bodyL || 1) * 0.35 : 0.16);
    _dir.x = dx; _dir.y = -0.15; _dir.z = dz; _alo.x = -dz; _alo.y = 0; _alo.z = dx;
    if (w === "jaw") {
      // cats and bears take a man by the head, neck and shoulder, or whatever limb is in reach
      if (man && !lying) yy = tp.y + (r() < 0.6 ? 1.32 + r() * 0.2 : 0.75 + r() * 0.5);
      Object.assign(o, { kind: "bite", r: clamp(0.085 * S, 0.035, 0.2) * (0.85 + sev * 0.35), depth: 0.035 * S, soak: 0.16 * S * (0.6 + sev), run: 0.55 * S, along: _alo });
    } else if (w === "paw") {
      if (man && !lying) yy = tp.y + 0.95 + r() * 0.55;
      else yy = tp.y + tall * (0.45 + r() * 0.4);
      const sg = r() < 0.5 ? -1 : 1; _alo.x = -dz * sg; _alo.y = -0.75; _alo.z = dx * sg;
      Object.assign(o, { kind: "claw", r: clamp(0.19 * S, 0.07, 0.36) * (0.8 + sev * 0.4), depth: 0.022 * S, soak: 0.085 * S * (0.6 + sev), run: 0.5 * S, along: _alo });
    } else if (w === "horn" || w === "tusk") {
      yy = tp.y + tall * (0.4 + r() * 0.3);
      Object.assign(o, { kind: "hole", r: w === "tusk" ? 0.13 : 0.10, depth: 0.12, soak: 0.13 * (0.6 + sev), run: 0.8 });
    } else if (w === "tuskcut") {
      yy = tp.y + Math.min(0.75, tall * 0.6); _alo.x = 0; _alo.y = 1; _alo.z = 0;
      Object.assign(o, { kind: "slash", r: 0.10 + 0.05 * r(), depth: 0.035, soak: 0.12, run: 0.5, along: _alo });
    } else {
      yy = tp.y + tall * (w === "fist" ? 0.62 + r() * 0.3 : 0.4 + r() * 0.35);
      Object.assign(o, { kind: "blunt", r: clamp(0.13 * S, 0.08, 0.3), depth: 0.018, soak: 0.10 * sev * S, run: 0.35 * sev });
    }
    // no injury is bigger than what it is in
    if (t.beast) { const g = t.bodyW || 0.5; o.r = Math.min(o.r, g * 0.32); o.soak = Math.min(o.soak, g * 0.26); o.run = Math.min(o.run, g * 1.3); o.depth = Math.min(o.depth, g * 0.12); }
    o.max = Math.max(1.0, (t.rad || 0.5) * 2);
    _j.set(tp.x - dx * (t.rad || 0.35) * 0.8 - dz * side, yy, tp.z - dz * (t.rad || 0.35) * 0.8 + dx * side);
    if (lying) { _j.x = tp.x - dz * side * 3; _j.z = tp.z + dx * side * 3; _dir.x *= 0.3; _dir.z *= 0.3; _dir.y = -1; }
    let h = mark(t, _j, o);
    // a body thrown, held or fallen is not where its group stands: go by the trunk itself
    if (!h) {
      const c = trunk(t);
      if (c) { _j.set(c.x - dx * 0.2, c.y + 0.1, c.z - dz * 0.2); o.max = 1.6; h = mark(t, _j, o); }
    }
    if (!h) return null;
    const soft = o.kind === "blunt";
    if (!soft || frac > 0.5) t._bgLast = h;
    // the paw or the mouth that did it wears it
    if (w !== "slam" && (!soft || frac > 0.3)) bloody(att, w, S, sev);
    // ...the spray, out of the wound along the tear
    if (CBZ.goreImpact) {
      const f = r() < 0.5 ? -1 : 1;
      if (w === "paw" || w === "tuskcut") { _dir.x = dx * 0.3 - dz * f; _dir.z = dz * 0.3 + dx * f; _dir.y = 0.35; }
      else { _dir.x = h.nx; _dir.z = h.nz; _dir.y = 0.3; }
      _gi.amount = clamp((soft ? 0.35 : 0.7) + frac * 1.4, 0.35, 2); _gi.mist = !soft && frac > 0.45; _gi.pool = !soft; _gi.actor = t; _gi.sfx = false;
      try { CBZ.goreImpact(h.x, h.y, h.z, _gi); } catch (e) {}
    }
    /* ...and it bleeds: litres a second, by how big the hole is and whether a
       great vessel is under it (a neck or a thigh, one bite in three) */
    if (CBZ.goreBleed && !(soft && frac < 0.35)) {
      const big = clamp(o.r * (o.kind === "claw" ? 0.4 : 1) * 10, 0.2, 2), art = !soft && r() < 0.34 && (w === "jaw" || w === "horn" || w === "tusk");
      try { CBZ.goreBleed(t, { at: follow(h), lps: clamp(0.006 * big * (0.5 + sev) * (art ? 3 : 1), 0.003, 0.05), tau: art ? 40 : 55, dir: { x: h.nx, y: 0.3, z: h.nz }, vessel: art ? "neck" : null }); } catch (e) {}
    }
    return h;
  }
  /* blood on the one that did it: the muzzle, the horn or the tusk to its tip, the paw to
     the wrist. The place is read off the body once: every animal is built nose along +x,
     so its front end is its foremost skin, and its paws the foremost low skin each side. */
  const FRONT = new WeakMap();
  function frontOf(o) {
    const g = o.geometry;
    let F = FRONT.get(g);
    if (F) return F;
    const P = g.attributes.position; g.computeBoundingBox();
    const b = g.boundingBox, h = b.max.y - b.min.y, low = b.min.y + h * 0.20, up = b.min.y + h * 0.35;
    F = { tip: 0, L: 0, R: 0 }; let t = -1e9, l = -1e9, r = -1e9;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      if (y > up && x > t) { t = x; F.tip = i; }
      if (y < low) { if (z >= 0) { if (x > r) { r = x; F.R = i; } } else if (x > l) { l = x; F.L = i; } }
    }
    // (a body that names its hands is taken at its word: a gorilla's hang higher than its feet)
    const T = o.userData.boneTable, H = T && T.BN && T.BN.hdL != null ? [T.BN.hdL, T.BN.hdR] : null;
    if (H) { const B = boneOf(g); l = r = 1e9; for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (B[i] === H[0] && y < l) { l = y; F.L = i; } else if (B[i] === H[1] && y < r) { r = y; F.R = i; } } }
    FRONT.set(g, F);
    return F;
  }
  function bloody(att, w, S, sev) {
    if (!att.group || T.value - (att._bgWetT || -9) < 0.6 || w === "hoof" || w === "peck") return;
    att._bgWetT = T.value;
    let o = null;
    const L = meshesOf(att);
    for (let i = 0; i < L.length; i++) if (L[i].isSkinnedMesh && (!o || L[i].geometry.attributes.position.count > o.geometry.attributes.position.count)) o = L[i];
    if (!o) return;
    const F = frontOf(o), paw = w === "paw" || w === "fist", vi = paw ? (Math.random() < 0.5 ? F.L : F.R) : F.tip;
    restMatrix(o, vi, _pre); _v.fromBufferAttribute(o.geometry.attributes.position, vi);
    const e = _pre.elements, s = Math.hypot(e[0], e[1], e[2]) || 1;
    if (coatOf(att) && (paw || w === "jaw")) {
      o.updateMatrixWorld(true);
      if (paw) CBZ.coat.stain(att, _v.applyMatrix4(_pre), { r: 0.09 * S * (0.7 + 0.5 * sev), amt: 0.5 + 0.4 * sev, run: 0 });
      // (the lips and chin, wetted again as it dries; every bite spreading it painted the whole head)
      else if (T.value - (att._bgMouthT || -99) > 25) { att._bgMouthT = T.value; CBZ.coat.stainMouth(att, 0.4 + 0.3 * sev); }
      return;
    }
    // the blood goes back from the tip: over the lips and the chin, not up to the ears
    if (!paw) { _v.x -= 0.05 * S / s; if (w === "jaw") _v.y -= 0.02 * S / s; }
    _K.k = KIND.stain; _K.depth = 0; _K.r = (paw ? 0.06 : 0.05) * S; _K.soak = (paw ? 0.075 : 0.12) * S * (0.6 + 0.5 * sev); _K.run = paw ? 0 : 0.05 * S;
    _al.set(0, -1, 0); _c.set(0, 1, 0);
    put(att, o, _pre, _v, _c, _al, _K, 0.4 + 0.4 * sev);
  }
  /* it is dead of it: what still holds in it comes out of the last place that was opened,
     fast at first and then not (a man has five litres, an animal seven in a hundred of its
     weight, and about a third of that reaches the ground) */
  const DOWNED = [];
  function died(a) { if (a && a._bgLast && !a._bgDied && CBZ.goreBleed) { a._bgDied = true; DOWNED.push({ a: a, t: T.value + 1.1 }); } }
  // (once it has hit the ground: opened in the fall, the pool lay where the body no longer was)
  function drain(a) {
    const h = a._bgLast; if (!h || !a.group || !a.group.parent || !near(a.group.position)) return;
    const kg = a._mass > 0 ? a._mass : 80;
    try { CBZ.goreBleed(a, { at: follow(h), lps: clamp(0.055 * Math.cbrt(kg / 80), 0.012, 0.06), tau: 26 * clamp(Math.cbrt(kg / 80), 0.6, 2.2), dir: { x: h.nx, y: 0.2, z: h.nz }, vessel: "neck" }); } catch (e) {}
  }

  /* a round into an animal: a hole the size of a coin at most, on the side it came from, that
     mats the coat and runs. (A man's holes are wounds.js's, on his own rig.) */
  function shot(a, by, head) {
    const g = a && a.group, now = T.value;
    if (!g || now - (a._bgShotT || -9) < 0.12 || !near(g.position)) return;
    a._bgShotT = now;
    const p = g.position, q = by && by.group ? by.group.position : by && by.pos;
    let dx = q ? p.x - q.x : 1, dz = q ? p.z - q.z : 0; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const hx = Math.cos(a.heading || 0), hz = Math.sin(a.heading || 0), L = a.bodyL || 1.5, along = head ? L * 0.48 : (Math.random() * 0.6 - 0.22) * L, R = Math.max(0.3, (a.bodyW || 0.6));
    _dir.x = dx; _dir.y = 0; _dir.z = dz;
    const h = mark(a, { x: p.x + hx * along - dx * R, y: p.y + (a.eyeH || 1) * (head ? 0.95 : 0.55 + Math.random() * 0.25), z: p.z + hz * along - dz * R },
      { kind: "hole", r: 0.028, depth: 0.03, soak: 0.07, run: 0.35, sev: 0.8, dir: _dir, max: Math.max(1.2, R * 2) });
    if (h && !(a._bgLast && a.dead)) a._bgLast = h;
  }

  /* what a caller that found its own teeth hands over (units/kit/canid.js, creature_combat):
     wounds.js bodyBite / creatureBiteChunk come here with their own point, jaw and severity */
  function bite(a, wp, o) {
    o = o || {};
    const now = T.value;
    if (now - (a._bgBiteT || -9) < 0.12) return false;
    a._bgBiteT = now; a._bgHitT = now; a._bgHitBy = o.byActor || null;
    const jaw = clamp(o.jaw || 0.08, 0.03, 0.22), sev = clamp(o.sev || 0.6, 0.3, 1);
    const h = mark(a, wp, { kind: "bite", r: jaw * (1.0 + sev * 0.5), depth: jaw * 0.42, soak: jaw * (1.6 + 1.6 * sev), run: jaw * 6, sev: sev, dir: o.dir || null, max: 1.2 });
    if (!h) return false;
    a._bgLast = h;
    if (CBZ.goreImpact) { _dir.x = h.nx; _dir.y = 0.3; _dir.z = h.nz; _gi.amount = 0.4 + sev * 0.8; _gi.mist = false; _gi.pool = sev > 0.4; _gi.actor = a; try { CBZ.goreImpact(h.x, h.y, h.z, _gi); } catch (e) {} }
    if (CBZ.goreBleed) try { CBZ.goreBleed(a, { at: follow(h), lps: clamp(jaw * sev * 0.09, 0.002, 0.03), tau: 45, dir: { x: h.nx, y: 0.3, z: h.nz }, vessel: /throat|neck/.test(o.part || "") && sev > 0.6 ? "neck" : null }); } catch (e) {}
    if (o.byActor) bloody(o.byActor, "jaw", clamp(jaw / 0.09, 0.5, 2), sev);
    return true;
  }

  /* ------------------------------------------------------------ ahead of the first blow
     A dressed material is a program the browser has not built. One a frame, each
     body that can bleed near the lens is drawn once in it, unhurt, and put back. */
  const WARM = new Map(); let warmT = 0, undo = null;
  function warm() {
    if (undo) { undo.o.material === undo.c && (undo.o.material = undo.m); undo.o.frustumCulled = undo.f; undo = null; return; }
    const A = CBZ.bodyGore.actors ? CBZ.bodyGore.actors() : null;
    if (!A) return;
    for (let i = 0; i < A.length; i++) {
      const a = A[i];
      if (!a || a._bg || a.vehicle || a.dead || !a.group || !a.group.visible || a._bgWarm === a.group) continue;
      const c0 = coatOf(a);
      if (c0 && !c0._bgFur) { c0._bgFur = true; if (CBZ.coat.ready && CBZ.coat.ready(c0)) { return; } }
      const L = meshesOf(a);
      for (let j = 0; j < L.length; j++) {
        const m = L[j].material, k = m.uuid + (L[j].isSkinnedMesh ? "s" : "");
        if (WARM.has(k)) continue;
        const c = dress(m); WARM.set(k, c); AUD.warmed++;
        undo = { o: L[j], m: m, c: c, f: L[j].frustumCulled }; L[j].material = c; L[j].frustumCulled = false;     // (drawn wherever the lens looks: culled, it was never built)
        return;
      }
      for (let j = 0; j < L.length; j++) if (L[j].isSkinnedMesh) { boneOf(L[j].geometry); frontOf(L[j]); }
      a._bgWarm = a.group;
    }
  }
  /* ALL OF IT AT ONCE, while a page has its curtain down: every coat grown, every dressed
     material worn for one frame together, taken off on the next. One a frame during play was
     a program built every quarter of a second through the first seconds of the battle, each a
     frame of its own. Returns true while there is more to do. */
  let UNDO = null, warmMs = 0;
  function warmAll(also) {
    if (undo) warm();
    if (UNDO) { for (let i = UNDO.length - 1; i >= 0; i--) { const u = UNDO[i]; if (u.o.material === u.c) u.o.material = u.m; u.o.frustumCulled = u.f; } UNDO = null; }
    let A = CBZ.bodyGore.actors ? CBZ.bodyGore.actors() : null; const t0 = performance.now();
    if (also && also.length) A = (A || []).concat(also);
    if (!A) return false;
    const U = [];
    for (let i = 0; i < A.length; i++) {
      const a = A[i];
      if (!a || a._bg || a.vehicle || a.dead || !a.group || !a.group.visible || a._bgWarm === a.group) continue;
      const c0 = coatOf(a);
      if (c0 && !c0._bgFur) { c0._bgFur = true; if (CBZ.coat.ready) CBZ.coat.ready(c0); if (performance.now() - t0 > 120) { if (U.length) UNDO = U; return true; } }
      const L = meshesOf(a); let had = false;
      for (let j = 0; j < L.length; j++) {
        const m = L[j].material, k = m.uuid + (L[j].isSkinnedMesh ? "s" : "");
        if (!WARM.has(k)) { const c = dress(m); WARM.set(k, c); AUD.warmed++; U.push({ o: L[j], m: m, c: c, f: L[j].frustumCulled }); L[j].material = c; L[j].frustumCulled = false; had = true; }
        if (L[j].isSkinnedMesh) { boneOf(L[j].geometry); frontOf(L[j]); }
      }
      if (!had) a._bgWarm = a.group;
    }
    if (U.length) { UNDO = U; return true; }
    return false;
  }
  if (CBZ.onAlways) CBZ.onAlways(9.5, function (dt) {
    if (!(dt > 0)) return;
    T.value += dt; warmT -= dt;
    // (asked of the bodies, not told by the kill: a man of the infantry core falls without killMan)
    for (let i = 0; i < BODY.length; i++) if (BODY[i].dead && !BODY[i]._bgDied) died(BODY[i]);
    for (let i = DOWNED.length - 1; i >= 0; i--) if (T.value > DOWNED[i].t) drain(DOWNED.splice(i, 1)[0].a);
    for (let i = 0; i < BODY.length; i++) if (BODY[i]._coat) shearBody(BODY[i]);
    if (UNDO) warmAll(); else if (undo || warmT <= 0) { warm(); if (!undo) warmT = 0.05; }
  });
  CBZ.bodyGore = { shear: (mat) => shear(mat, WHOLE), strike: strike, mark: mark, bite: bite, shot: shot, clear: clear, actors: null, bodies: BODY, warm: warmAll,
    reset: function () { while (BODY.length) clear(BODY[0]); },
    audit: function () { return Object.assign({ bodies: BODY.length, wounds: BODY.reduce((n, a) => n + (a._bg ? a._bg.list.reduce((k, w) => k + w.n, 0) : 0), 0) }, AUD); } };
})();
