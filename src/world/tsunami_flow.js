/* ============================================================
   world/tsunami_flow.js — THE FLOOD HITS THE BUILDINGS.

   What made the island's inundation read as a lake with towers standing in
   it: the water did not know the towers were there. A real tsunami flood is
   a river with no banks going THROUGH a town, and the thing every aerial of
   Miyako and Banda Aceh shows is what happens at each building: the water
   PILES UP against the upstream wall in a white bank, tears past the corners,
   and leaves a V of foam and a dark eddy behind it, like a bridge pier in a
   spate. That is the whole file.

   ONE InstancedMesh, one draw call: a square of water surface around every
   standing island building, rendered only while the flood is on it. The
   vertex stage runs the SAME swell table the sea sheet displaces by
   (CBZ.waterWaveGLSL with the arena's live amp/chop and the shared clock),
   so the foam rides the waves instead of floating through them, and lifts
   the upstream bank a metre or so where the water is piling against the
   wall. The fragment stage works out the foam cover (the bank, the corner
   tear, the wake V) in the building's own flow frame and draws it with the
   water's one foam look (world/water_spec.js cbzFoamLook), carried
   downstream with the current.

   The CPU side is a 10 Hz pass over the building list (a few dozen records)
   that asks the ONE water oracle (CBZ.survSeaMeanY / waterFrontDropAt) how
   deep the flood is at each building and writes an instance matrix. No
   geometry is built per event and nothing is allocated per frame.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const WAKE = 18;          // m of wake room past the building on every side
  const SEG = 28;           // plane subdivisions (the bank is displaced)
  let mesh = null, mat = null, rectAttr = null, flowAttr = null, forArena = null, maxN = 0;
  let acc = 0, live = false;
  const _m = new THREE.Matrix4();
  const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const _fs = {}, _mul = {};

  function arenaNow() { return CBZ.surv && CBZ.surv.arena ? CBZ.surv.arena : null; }

  // the foam sheet's material (exported so a compile probe can build one)
  function makeMaterial() {
    const U = CBZ.waterCommonUniforms();
    // the island sea's swell / wind multipliers (CBZ.waterArenaMul)
    U.uAmp = { value: 1 }; U.uChop = { value: 1 };
    U.uFlow = { value: new THREE.Vector2(1, 0) };
    U.uSpd = { value: 2 };

    const vs = [
      "uniform float uSeaTime;",
      "uniform float uAmp;",
      "uniform float uChop;",
      "uniform vec2 uFlow;",
      // the one wave function (and its live wind weights) the sea itself uses
      CBZ.waterWaveDecl ? CBZ.waterWaveDecl() : "",
      "attribute vec4 aRect;",          // half-w, half-d, depth k (0..1), seed
      "attribute vec2 aFlow;",          // unit flow heading at this building
      "varying vec2 vFlow;",
      "varying vec2 vL;",
      "varying vec4 vR;",
      "varying float vBank;",
      "varying vec3 vW;",
      "#include <fog_pars_vertex>",
      "void main() {",
      "  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);",
      "  vec2 org = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;",
      "  vL = wp.xz - org;",
      "  vR = aRect;",
      CBZ.waterWaveGLSL("wp.xz", "uSeaTime", "uAmp", "twH", "twDx", "twDz", "uChop"),
      "  vec2 q = abs(vL) - aRect.xy;",
      "  float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);",
      "  vec2 fl = dot(aFlow, aFlow) > 0.25 ? aFlow : uFlow;",
      "  vFlow = fl;",
      "  float ha = abs(fl.x) * aRect.x + abs(fl.y) * aRect.y;",
      "  float a = dot(vL, fl) / max(1.0, ha);",
      // the water piles against the upstream wall: up to ~1.4 m, falling
      // away over a few metres, scaled by how deep/fast the flood is there
      "  vBank = exp(-max(sd, 0.0) / 3.2) * smoothstep(0.35, -0.9, a) * aRect.z;",
      "  wp.y += twH + 0.07 + vBank * 1.4;",
      "  vW = wp.xyz;",
      "  vec4 mvPosition = viewMatrix * wp;",
      "  gl_Position = projectionMatrix * mvPosition;",
      "  #include <fog_vertex>",
      "}",
    ].join("\n");

    const fs = [
      "uniform float uSeaTime;",
      "uniform vec2 uFlow;",
      "uniform float uSpd;",
      "varying vec2 vL;",
      "varying vec4 vR;",
      "varying float vBank;",
      "varying vec2 vFlow;",
      "varying vec3 vW;",
      CBZ.waterShadeGLSL ? CBZ.waterShadeGLSL() : "",
      "#include <fog_pars_fragment>",
      "void main() {",
      "  vec2 q = abs(vL) - vR.xy;",
      "  float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);",
      "  if (sd < -0.05) discard;",      // inside the building: its walls own that
      "  vec2 fl = normalize(vFlow); vec2 cr = vec2(-fl.y, fl.x);",
      "  float a = dot(vL, fl), c = dot(vL, cr);",
      "  float ha = abs(fl.x) * vR.x + abs(fl.y) * vR.y;",   // half extent along the flow
      "  float hc = abs(fl.y) * vR.x + abs(fl.x) * vR.y;",   // and across it
      // turbulent advected warp so contact foam, bow cushions and downstream wakes
      // NEVER look like glowing airbrushed halos or straight diagonal laser rays!
      "  vec2 fq = vW.xz - fl * uSeaTime * uSpd;",
      "  float w1 = cbzSNoise(fq * 0.22 + vR.w * 17.0);",
      "  float w2 = cbzSNoise(fq * 0.58 - fl * uSeaTime * 0.6 + 9.3);",
      "  float turb = w1 * 0.62 + w2 * 0.38;",
      "  float sdW = max(sd + (turb - 0.5) * 1.45, 0.0);",
      // tight frothy contact cuff + churning upstream hydraulic pile-up cushion
      "  float contact = exp(-sdW / 0.65) * smoothstep(0.24, 0.72, turb + 0.12);",
      "  float upMask = smoothstep(0.15 * ha, -ha - 0.8, a + (w1 - 0.5) * 2.2);",
      "  float bank = exp(-sdW / 2.6) * upMask * smoothstep(0.18, 0.72, turb);",
      // swirling downstream eddies & broken wake ribbons off the corners (heavily domain-warped!)
      "  float da = a - ha;",
      "  float behind = smoothstep(-0.35 * ha, 1.5, da);",
      "  float spread = hc + max(da, 0.0) * 0.26 + (w1 - 0.5) * (2.6 + max(da, 0.0) * 0.24);",
      "  float edge = abs(abs(c + (w2 - 0.5) * 2.4) - spread);",
      "  float fade = exp(-max(da, 0.0) / 11.5);",
      "  float wakeNoise = smoothstep(0.38, 0.78, cbzSNoise(vec2(da * 0.14 - uSeaTime * uSpd * 0.22, c * 0.36) + w1 * 1.6));",
      "  float wake = exp(-edge / (1.35 + max(da, 0.0) * 0.08)) * behind * fade * wakeNoise * 0.62;",
      // turbulent corner shear boil
      "  float corner = exp(-length(vec2(max(abs(c) - hc, 0.0), a + ha)) / 2.0) * smoothstep(hc * 0.55, hc + 0.4, abs(c)) * smoothstep(0.28, 0.74, turb);",
      "  float spdK = smoothstep(0.7, 2.2, uSpd);",
      "  float cov = clamp((contact * 0.52 + bank * 0.92 + corner * 0.68 + wake) * vR.z * (0.35 + 0.65 * spdK), 0.0, 0.92);",
      "  if (cov < 0.04) discard;",
      "  float fp = max(max(length(dFdx(vW.xz)), length(dFdy(vW.xz))), 0.002);",
      "  vec4 fo = cbzFoamLook(fq, cov, vec3(0.0, 1.0, 0.0), fp, uSeaTime);",
      // blend mud-froth shadow at the edges so foam integrates cleanly into dark torrent water
      "  float edgeMud = smoothstep(0.06, 0.55, cov);",
      "  vec3 col = mix(fo.rgb * vec3(0.54, 0.50, 0.44), fo.rgb * vec3(0.92, 0.91, 0.88), edgeMud);",
      "  float alpha = fo.a * mix(0.55, 0.88, edgeMud);",
      "  if (alpha < 0.015) discard;",
      "  gl_FragColor = vec4(col, alpha);",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "  #include <fog_fragment>",
      "}",
    ].join("\n");

    const m = new THREE.ShaderMaterial({
      uniforms: U, vertexShader: vs, fragmentShader: fs,
      transparent: true, depthWrite: false, fog: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    m.name = "tsunami-flow-foam";
    return m;
  }
  CBZ.tsunamiFlowMaterial = makeMaterial;

  function build(arena) {
    const bs = arena.fragile || [];
    maxN = bs.length;
    if (!maxN || !CBZ.waterWaveGLSL || !CBZ.waterCommonUniforms) return false;
    const geo = new THREE.PlaneGeometry(1, 1, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const inst = geo;
    rectAttr = new THREE.InstancedBufferAttribute(new Float32Array(maxN * 4), 4);
    inst.setAttribute("aRect", rectAttr);
    // THE WATER'S OWN HEADING AT EACH BUILDING (the run-up field's current
    // round it): the bank piles on the face the water is actually hitting,
    // which down a side street is not the face toward the sea
    flowAttr = new THREE.InstancedBufferAttribute(new Float32Array(maxN * 2), 2);
    inst.setAttribute("aFlow", flowAttr);

    mat = makeMaterial();
    mesh = new THREE.InstancedMesh(inst, mat, maxN);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    mesh.name = "tsunami-flow";
    for (let i = 0; i < maxN; i++) mesh.setMatrixAt(i, _zero);
    mesh.instanceMatrix.needsUpdate = true;
    (arena.root || CBZ.scene).add(mesh);
    forArena = arena;
    return true;
  }

  function hide() {
    if (!mesh || !live) return;
    for (let i = 0; i < maxN; i++) mesh.setMatrixAt(i, _zero);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = false;
    live = false;
  }

  function tick(dt) {
    const g = CBZ.game;
    if (!g || !CBZ.islandModeOn || !CBZ.islandModeOn(g.mode)) return;
    const arena = arenaNow();
    const e = CBZ.waterEventGet ? CBZ.waterEventGet() : null;
    const on = !!(arena && e && e.kind === "tsunami" && e.phase && e.phase !== "warn");
    if (!on) { hide(); return; }
    if (forArena !== arena) {
      if (mesh && mesh.parent) mesh.parent.remove(mesh);
      mesh = null; forArena = null;
      if (!build(arena)) return;
    }
    const W = CBZ.survSeaWave ? CBZ.survSeaWave() : null;
    const U = mat.uniforms;
    if (CBZ.waterDriveCommonUniforms) CBZ.waterDriveCommonUniforms(U);
    if (W && CBZ.waterArenaMul) { const m = CBZ.waterArenaMul(W.amp, W.chop, _mul); U.uAmp.value = m.s; U.uChop.value = m.w; }
    const drain = e.phase === "drain";
    const fx = (drain ? -1 : 1) * (+e.dx || 0), fz = (drain ? -1 : 1) * (+e.dz || 0);
    const fl = Math.hypot(fx, fz) || 1;
    U.uFlow.value.set(fx / fl, fz / fl);
    const flow = Math.abs(+e.flow || 0);
    U.uSpd.value = Math.min(4.5, 0.6 + flow * 0.5);

    acc += dt || 0;
    if (acc < 0.1 && live) return;
    acc = 0;
    const mean = CBZ.survSeaMeanY ? CBZ.survSeaMeanY() : 0;
    const bs = arena.fragile, arr = rectAttr.array, fa = flowAttr.array;
    const RF = CBZ.tsuRunup && CBZ.tsuRunup.current ? CBZ.tsuRunup.current() : null;
    // how hard the water is hitting: the sweep's live bore, the standing
    // flood's slosh, the drain's undertow
    const force = Math.min(1, 0.35 + flow / 5);
    let any = false;
    for (let i = 0; i < maxN; i++) {
      const b = bs[i];
      // THE WATER AGAINST THE WALLS: with the run-up field on, the level and
      // the push are the street's round this building (its own cells are its
      // flooded interior), and the heading is the current there
      const RB = RF && b ? RF.buildingOf(b) : null;
      let lvl = b && !b.fallen ? mean - (CBZ.waterFrontDropAt ? CBZ.waterFrontDropAt(b.x, b.z) : 0) : -1e9;
      let hk = force;
      fa[i * 2] = 0; fa[i * 2 + 1] = 0;
      if (RB && !b.fallen) {
        lvl = RB.rimNow;
        hk = Math.min(1, 0.3 + Math.sqrt(Math.max(0, RB.hv2Now || 0)) / 6);
        let su = 0, sv = 0;
        const ox = (b.w || 8) * 0.5 + 2.5, oz = (b.d || 8) * 0.5 + 2.5;
        for (let q = 0; q < 4; q++) {
          const r = RF.sample(b.x + (q === 0 ? ox : q === 1 ? -ox : 0), b.z + (q === 2 ? oz : q === 3 ? -oz : 0), _fs);
          su += r.u || 0; sv += r.v || 0;
        }
        const sl = Math.hypot(su, sv);
        if (sl > 0.2) { fa[i * 2] = su / sl; fa[i * 2 + 1] = sv / sl; }
      }
      const depth = b ? lvl - (b.gy != null ? b.gy : 0) : -1;
      if (!b || b.fallen || depth < 0.25 || lvl > (b.gy || 0) + (b.h || 0) - 0.5) { mesh.setMatrixAt(i, _zero); arr[i * 4 + 2] = 0; continue; }
      const hw = (b.w || 8) * 0.5, hd = (b.d || 8) * 0.5;
      const S = 2 * (Math.max(hw, hd) + WAKE);
      _m.makeScale(S, 1, S); _m.setPosition(b.x, lvl, b.z);
      mesh.setMatrixAt(i, _m);
      arr[i * 4] = hw; arr[i * 4 + 1] = hd;
      // shallow water barely froths; a metre and more is a full bank
      arr[i * 4 + 2] = Math.min(1, depth / 1.2) * hk;
      arr[i * 4 + 3] = (i * 0.618) % 1;
      any = true;
    }
    mesh.instanceMatrix.needsUpdate = true;
    rectAttr.needsUpdate = true;
    flowAttr.needsUpdate = true;
    mesh.visible = any;
    live = true;
  }

  // after the arena's ocean drive (47.9) and wet-line (47.95)
  if (CBZ.onUpdate) CBZ.onUpdate(48.1, tick);

  CBZ.tsunamiFlowAudit = function () {
    return { built: !!mesh, visible: !!(mesh && mesh.visible), buildings: maxN };
  };
})();
