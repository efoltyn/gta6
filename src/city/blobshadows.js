/* ============================================================
   city/blobshadows.js — EVERYTHING TOUCHES THE GROUND.

   WHY: the city's dynamic actors (full-rig peds, cops, cars) either
   visually FLOATED or paid for real sun-shadow casting — and the shadow
   pass re-renders every caster, so ~90 rigs + ~40 cars was a second
   city render nobody could actually see (a rig's shadow is a few px
   past 40u). Blob shadows are how every low-poly game grounds its
   movers: one soft radial-gradient quad under each body reads as
   ground contact at ANY distance, the whole pool costs ONE instanced
   draw call, and castShadow can go OFF on all dynamics — the frames
   come back from the sun pass. Buildings/props keep their real shadows
   (those long shapes are what sell the sun).

   HOW: a single InstancedMesh pool (cap 120) of ground-flattened quads
   sharing ONE radial-gradient CanvasTexture/material with the ambient
   crowd's shadow layer (CBZ.blobShadowMat — defined guarded in both
   files, first caller builds it). Slots are acquired by a TIME-SLICED
   scan over CBZ.cityPeds / CBZ.cityCops / CBZ.cityCars inside a ~45u
   gate, recycled past 52u (hysteresis so a body pacing the boundary
   doesn't flicker), and refreshed each frame with one cheap matrix
   compose per held slot — ZERO per-frame allocation. Cars get a
   stretched yaw-following ellipse sized off their real dims (fallback
   2.2×4.5); dead peds get a long smear so corpses read grounded too.
   The blob fades with CBZ.nightAmount (no hard sun, no hard shadow) —
   one shared-material opacity write also tunes the crowd layer.
   City-gated; headless builds no meshes and the update no-ops.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  // ---- ONE shared blob texture/material (same factory lives guarded in
  //      city/crowd.js so include order doesn't matter; the result is cached
  //      on CBZ._blobShadowMat and shared by BOTH instanced layers).
  CBZ.blobShadowMat = CBZ.blobShadowMat || function () {
    if (CBZ._blobShadowMat !== undefined) return CBZ._blobShadowMat;
    let tex = null;
    if (typeof document !== "undefined" && document.createElement && THREE.CanvasTexture) {
      const c = document.createElement("canvas"); c.width = c.height = 64;
      const ctx = c.getContext && c.getContext("2d");
      if (ctx) {
        const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
        grad.addColorStop(0, "rgba(0,0,0,0.34)");
        grad.addColorStop(0.55, "rgba(0,0,0,0.16)");
        grad.addColorStop(0.85, "rgba(0,0,0,0.03)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad; ctx.fillRect(0, 0, 64, 64);
        tex = new THREE.CanvasTexture(c);
      }
    }
    // headless / no-DOM: no texture → no material (callers guard on null)
    if (!tex || !THREE.MeshBasicMaterial) return (CBZ._blobShadowMat = null);
    CBZ._blobShadowMat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false,            // never occludes, never z-buffers
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3,   // beats beach sand (-1/-2), sits beneath gore decals
    });
    return CBZ._blobShadowMat;
  };

  /* THE SHADOW OF WHAT MOVES. The sun's map (core/quality.js) is made anew a few times a second, for what stands: whoever
     walks and whatever drives would drag its shadow after it, and a street of them was a second city to draw. So a person
     and a car have theirs laid on the ground, each frame where they are, for the whole bodies here and for the crowd's
     (entities/crowdgpu.js) alike:
       where he stands   dark under his feet, always
       the way it falls  legs, trunk and head, away from the sun, the softer the further from his feet; as long as the sun is
                         low, and exactly as dark as the shadow of a house (core/lights.js sunShare). In the shadow of a house
                         he has none.
     blobCast(out): out.x, out.y the way it falls (world x, z), out.z how long a man's is (m), out.w how dark (0: none).
     personShade(): one texture of both, the spot in its left half, the shadow in the right (feet below, head above). */
  const CAST_W = 0.95;                    // m: how wide that right half is on the ground
  const _key = new THREE.Vector3();
  CBZ.blobCast = function (out) {
    const s = CBZ.sun, t = s && s.target, R = CBZ.lightRig; out.x = 0; out.y = 1; out.z = 1; out.w = 0; if (!s || !t) return out;
    if (CBZ.game && CBZ.game.mode === "city" && R && R.cityKey) R.cityKey(_key); else _key.copy(s.position).sub(t.position).normalize();
    const h = Math.hypot(_key.x, _key.z); if (!(_key.y > 0.02) || h < 1e-3) return out;
    out.x = -_key.x / h; out.y = -_key.z / h; out.z = Math.max(0.5, Math.min(5.5, 1.78 * h / _key.y)); out.w = R && R.sunShare ? R.sunShare(_key.y) : 0.5; return out;
  };
  // the dark right under somebody: there under any sky, a little less by night
  CBZ.spotDark = function () { return 1 - 0.35 * (CBZ.nightAmount || 0); };
  /* groundShade(texture, vertex(shader), declared, alpha, cast, key): black laid on the ground, `alpha` of it (GLSL, over
     cbzMap at vCbzUv); as much of it as `cast` says (0..1) is the sun's shadow and is not there where the sun's own map has
     shade already. One shadow in another is one shadow. */
  CBZ.groundShade = function (tex, vertex, declared, alpha, cast, key) {
    const m = new THREE.ShadowMaterial({ color: 0, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 }), map = { value: tex };
    m.onBeforeCompile = function (sh) {
      sh.uniforms.cbzMap = map;
      sh.vertexShader = "varying vec2 vCbzUv;\n" + sh.vertexShader.replace("#include <begin_vertex>", "vCbzUv = uv;\n#include <begin_vertex>");
      if (vertex) vertex(sh);
      sh.fragmentShader = "uniform sampler2D cbzMap;\nvarying vec2 vCbzUv;\n" + (declared || "") + sh.fragmentShader.replace("opacity * ( 1.0 - getShadowMask() )", "opacity * ( " + alpha + " ) * mix( 1.0, getShadowMask(), " + cast + " )");
    };
    m.customProgramCacheKey = function () { return key; };
    return m;
  };
  let _shade = null;
  CBZ.personShade = function () {
    if (_shade || typeof document === "undefined" || !document.createElement || !THREE.CanvasTexture) return _shade;
    const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext && c.getContext("2d"); if (!x || !x.createImageData) return null;
    const I = x.createImageData(128, 128), D = I.data, ss = function (a, b, v) { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    // a part of him: from v0 to v1 of his height, middle at u metres, half as wide as r
    const part = function (u, v, m, r0, r1, v0, v1, soft) { const k = Math.max(0, Math.min(1, (v - v0) / (v1 - v0))), r = r0 + (r1 - r0) * k, e = Math.max(v0 - v, v - v1, 0) * 1.75, d = Math.hypot(Math.max(0, Math.abs(u - m) - r), e); return 1 - ss(0, soft, d); };
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
      let a;
      if (i < 64) { const u = (i + 0.5) / 32 - 1, v = (j + 0.5) / 64 - 1, d = Math.hypot(u, v); a = 0.62 * (1 - ss(0.05, 0.98, d)); }
      else {
        const u = ((i - 64 + 0.5) / 64 - 0.5) * CAST_W, v = 1 - (j + 0.5) / 128, w = v * 1.12 - 0.04, soft = 0.05 + 0.15 * Math.max(0, w);      // (row 0 of a canvas is its top: his head)
        a = Math.max(part(u, w, -0.1, 0.05, 0.085, 0, 0.48, soft), part(u, w, 0.1, 0.05, 0.085, 0, 0.48, soft), part(u, w, 0, 0.17, 0.2, 0.46, 0.8, soft), part(u, w, 0, 0.27, 0.24, 0.5, 0.78, soft) * 0.85, part(u, w, 0, 0.09, 0.07, 0.84, 0.95, soft * 0.8)) * (1 - 0.3 * Math.max(0, Math.min(1, w)));
        a *= ss(0, 0.05, 0.5 * CAST_W - Math.abs(u)) * ss(0, 0.03, v) * ss(0, 0.04, 1 - v);
      }
      D[(j * 128 + i) * 4 + 3] = Math.round(255 * a);
    }
    x.putImageData(I, 0, 0); _shade = new THREE.CanvasTexture(c); return _shade;
  };
  const _cast = { x: 0, y: 1, z: 1, w: 0 }, _at = { x: 0, y: 0, z: 0, map: false };

  const SMALL = CBZ.deviceClass === "phone";
  const CAP = SMALL ? 120 : 220;         // hard ceiling on pooled blobs (≈ rigs+cars ever inside the gate)
  const GATE2 = 45 * 45;                 // a person: acquire inside 45u — past that his is sub-pixel
  const DROP2 = 52 * 52;                 // release past 52u (hysteresis: no boundary flicker)
  const CAR_GATE2 = SMALL ? GATE2 : 90 * 90, CAR_DROP2 = SMALL ? DROP2 : 98 * 98;      // a car's is five metres of dark, and seen down the street
  const PED_SCAN = 22, CAR_SCAN = 12, COP_SCAN = 8;   // per-frame acquisition time-slice budgets
  const GY = 0.008;                      // sits below gore land decals (0.015) so shadows never smear over blood pools

  /* UNDER A CAR IT IS DARK, AND ITS EDGE IS THE CAR'S. A round soft spot at a third of black read as nothing under
     two metres by five of steel a hand above the road: cars stood on the picture. Its own quad: nearly black under
     the floor pan, darkest where the wheels stand, gone a hand's breadth outside the sills. One more draw call for
     every car, wreck and loose wheel there is. */
  let carMesh = null, carMat = null, manMesh = null, castMesh = null, castMat = null;
  /* ...AND ITS SHADOW AWAY FROM THE SUN. A car that drives has it on the ground (carCast): the outline of its body drawn
     out along the light, the cabin's narrower one behind it, as a sum of slices. A car that stands is in the sun's own map
     (carStand: two boxes of its size, one draw for all of them and only in that pass), so its shadow climbs the kerb and
     the wall as that of a house does. The one takes over from the other when it has stood for a moment. */
  let carCast = null, carBox = null, carStand = null; const STAND_T = 0.6;
  const px = new Float32Array(CAP), pz = new Float32Array(CAP), stood = new Float32Array(CAP), laid = new Float32Array(CAP);
  const inMap = function () { const L = CBZ.sun; return !!(L && L.castShadow && CBZ.renderer && CBZ.renderer.shadowMap && CBZ.renderer.shadowMap.enabled); };
  function carCastMat() {
    return CBZ.groundShade(null, function (sh) {
      sh.vertexShader = "attribute vec4 aBox;\nattribute float aDark;\nvarying vec2 vP;\nvarying vec4 vBox;\nvarying float vDark;\n" + sh.vertexShader.replace("#include <begin_vertex>",
        // aBox: half its width and length, and how far its roof's shadow falls to its right and ahead (m)
        "vec2 lo = min( - aBox.xy, aBox.zw - aBox.xy ) - 0.35, hi = max( aBox.xy, aBox.zw + aBox.xy ) + 0.35;\nvP = mix( lo, hi, uv ); vBox = aBox; vDark = aDark;\nvec3 transformed = vec3( vP.x, - vP.y, 0.0 );");
    }, ["varying vec2 vP;", "varying vec4 vBox;", "varying float vDark;",
      "float cbzCarDark() {",
      "  float a = 0.0;",
      "  for ( int i = 0; i < 9; i ++ ) {",
      "    float s = float( i ) / 8.0, top = step( 0.55, s );",
      "    vec2 q = abs( vP - vBox.zw * s ) - vBox.xy * mix( vec2( 0.97, 0.985 ), vec2( 0.80, 0.52 - 0.10 * s ), top ) + 0.12;",
      "    float d = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - 0.12, w = 0.05 + 0.16 * s;",
      "    a = max( a, 1.0 - smoothstep( - w, w, d ) );",
      "  }",
      "  return a * vDark;",
      "}", ""].join("\n"), "cbzCarDark()", "1.0", "city-car-cast-1");
  }
  // two boxes, one metre each way (scaled by its own): the body, and the cabin on it
  function carShape() {
    const p = [], x = [], box = function (w, l, y0, y1, w2, l2) { const o = p.length / 3; for (const q of [[w, l, y0], [w2, l2, y1]]) for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.push(c[0] * q[0] / 2, q[2], c[1] * q[1] / 2); for (const t of [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]) x.push(o + t[0], o + t[1], o + t[2], o + t[0], o + t[2], o + t[3]); };
    box(0.92, 0.97, 0.14, 0.56, 0.88, 0.93); box(0.86, 0.60, 0.56, 0.98, 0.68, 0.38);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(x); g.computeVertexNormals(); return g;
  }
  function carShade() {
    const c = document.createElement("canvas"); c.width = 64; c.height = 128; const x = c.getContext("2d"), I = x.createImageData(64, 128), D = I.data, ss = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) {
      const u = Math.abs((i + 0.5) / 32 - 1), v = Math.abs((j + 0.5) / 64 - 1), k = (1 - ss(0.62, 1, u)) * (1 - ss(0.78, 1, v)), w = Math.max(0, 1 - Math.hypot((u - 0.62) * 3.2, (v - 0.56) * 5));
      D[(j * 64 + i) * 4 + 3] = Math.round(255 * Math.min(0.9, k * (0.66 + 0.24 * w)));
    }
    x.putImageData(I, 0, 0); const t = new THREE.CanvasTexture(c);
    return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 });
  }
  // what has come off a car and lies about (a wheel): where it is while it flies, and where it came to rest
  const loose = [];
  CBZ.blobLoose = function (obj, r) { if (obj) { loose.push({ obj: obj, r: r || 0.36, x: 0, y: 0, z: 0, at: false, slot: -1 }); if (loose.length > 6) { const o = loose.shift(); if (o.slot >= 0 && mesh) { release(o.slot); mesh.instanceMatrix.needsUpdate = true; } } } };
  let mesh = null, built = false;
  const owner = new Array(CAP).fill(null);   // slot → ped/cop/car record (or null)
  const kind = new Uint8Array(CAP);          // 1 = ped-like rig, 2 = car
  const free = new Int32Array(CAP); let freeTop = 0;   // free-slot stack (no allocation, ever)
  let dum = null;                            // the ONE matrix-compose scratch (built with the mesh —
  let HIDE = null;                           // headless THREE stubs lack Matrix4, so never at module scope)
  let _UP = null, _N = null, _qBase = null, _qYaw = null, _qTilt = null, _vH = null, _vL = null, _vR = null;
  let pedCur = 0, carCur = 0, copCur = 0;    // rolling scan cursors (time-slicing)

  function build() {
    if (built) return; built = true;
    if (!THREE.InstancedMesh || !THREE.PlaneGeometry || !THREE.Matrix4 || !CBZ.scene) return;   // headless → render no-op
    const mat = CBZ.blobShadowMat(); if (!mat) return;
    dum = new THREE.Object3D();
    _UP = new THREE.Vector3(0, 1, 0);
    _N = new THREE.Vector3(0, 1, 0);
    _qBase = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    _qYaw = new THREE.Quaternion();
    _qTilt = new THREE.Quaternion();
    _vH = new THREE.Vector3();
    _vL = new THREE.Vector3();
    _vR = new THREE.Vector3();
    HIDE = new THREE.Matrix4();
    HIDE.makeScale(0.0001, 0.0001, 0.0001); HIDE.setPosition(0, -4000, 0);
    mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, CAP);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
    mesh.renderOrder = -6;
    mesh.name = "city-blob-shadows";
    // park EVERY slot off-map up front (identity instances would draw at the origin)
    freeTop = 0;
    for (let s = 0; s < CAP; s++) { mesh.setMatrixAt(s, HIDE); free[freeTop++] = s; }
    mesh.instanceMatrix.needsUpdate = true;
    // on the SCENE, not the arena root: city teardown nukes the arena, but the
    // pool survives resets (slots just free themselves when owners vanish).
    CBZ.scene.add(mesh);
    { // the two shapes of a person: his spot, and his shadow away from the sun
      const tex = CBZ.personShade();
      if (tex) {
        const half = function (k) { const g = new THREE.PlaneGeometry(1, 1), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + k) * 0.5); return g; }, one = function (g, m, name) { const q = new THREE.InstancedMesh(g, m, CAP); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.castShadow = q.receiveShadow = q.frustumCulled = false; q.renderOrder = -6; q.name = name; for (let s = 0; s < CAP; s++) q.setMatrixAt(s, HIDE); q.instanceMatrix.needsUpdate = true; CBZ.scene.add(q); return q; };
        const mt = function () { return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 }); };
        CBZ._personSpotMat = mt(); castMat = CBZ.groundShade(tex, null, "", "texture2D( cbzMap, vCbzUv ).a", "1.0", "city-person-cast-1"); manMesh = one(half(0), CBZ._personSpotMat, "city-people-spots"); castMesh = one(half(1), castMat, "city-people-shadows"); castMesh.receiveShadow = true;
      }
    }
    try { carMat = carShade(); } catch (e) { carMat = null; }
    if (carMat) {
      carMesh = new THREE.InstancedMesh(mesh.geometry, carMat, CAP); carMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); carMesh.castShadow = carMesh.receiveShadow = false; carMesh.frustumCulled = false; carMesh.renderOrder = -6; carMesh.name = "city-car-shadows";
      for (let s = 0; s < CAP; s++) carMesh.setMatrixAt(s, HIDE); carMesh.instanceMatrix.needsUpdate = true; CBZ.scene.add(carMesh);
      const g = new THREE.PlaneGeometry(1, 1); carBox = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); g.setAttribute("aBox", carBox); g.setAttribute("aDark", new THREE.InstancedBufferAttribute(laid, 1));
      for (const a of [carBox, g.attributes.aDark]) a.setUsage(THREE.DynamicDrawUsage);
      carCast = new THREE.InstancedMesh(g, carCastMat(), CAP); carCast.name = "city-car-shadows-cast"; carCast.receiveShadow = true; carCast.renderOrder = -6;
      carStand = new THREE.InstancedMesh(carShape(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false }), CAP); carStand.name = "city-cars-in-the-sun"; carStand.castShadow = true;
      carStand.onBeforeShadow = function () { carStand.count = CAP; }; carStand.onAfterShadow = function () { carStand.count = 0; };
      for (const M of [carCast, carStand]) { M.instanceMatrix.setUsage(THREE.DynamicDrawUsage); M.frustumCulled = false; M.userData.packAll = M.userData.dynamic = true; for (let s = 0; s < CAP; s++) M.setMatrixAt(s, HIDE); M.instanceMatrix.needsUpdate = true; CBZ.scene.add(M); }
      carStand.count = 0;
    }
  }

  const MOBILE_BLOB = SMALL;
  const lastX = MOBILE_BLOB ? new Float32Array(CAP).fill(NaN) : null;
  const lastZ = MOBILE_BLOB ? new Float32Array(CAP).fill(NaN) : null;
  const lastY = MOBILE_BLOB ? new Float32Array(CAP).fill(NaN) : null;
  let _blobFrame = 0;

  function release(s) {
    owner[s] = null;
    if (MOBILE_BLOB) { lastX[s] = NaN; lastZ[s] = NaN; lastY[s] = NaN; }
    mesh.setMatrixAt(s, HIDE); for (const M of [carMesh, manMesh, castMesh, carCast, carStand]) if (M) { M.setMatrixAt(s, HIDE); M.instanceMatrix.needsUpdate = true; }
    free[freeTop++] = s;
  }
  function freeAll() {
    if (!mesh) return;
    freeTop = 0;
    for (let s = 0; s < CAP; s++) {
      owner[s] = null;
      if (MOBILE_BLOB) { lastX[s] = NaN; lastZ[s] = NaN; lastY[s] = NaN; }
      mesh.setMatrixAt(s, HIDE); for (const M of [carMesh, manMesh, castMesh, carCast, carStand]) if (M) M.setMatrixAt(s, HIDE); free[freeTop++] = s;
    }
    loose.length = 0;
    mesh.instanceMatrix.needsUpdate = true; for (const M of [carMesh, manMesh, castMesh, carCast, carStand]) if (M) M.instanceMatrix.needsUpdate = true;
  }
  // does this record already hold a slot? (stale _blobSlot stamps are fine —
  // the owner[] check is the source of truth)
  function has(o) { const s = o._blobSlot; return s != null && s >= 0 && s < CAP && owner[s] === o; }
  function acquire(o, k) {
    const s = free[--freeTop];
    owner[s] = o; kind[s] = k; o._blobSlot = s; px[s] = pz[s] = NaN; stood[s] = 0; laid[s] = 0;
  }
  // a rig worth a blob: parented + visible + actually ON the ground.
  // Dead peds KEEP theirs (the corpse smear) until medics cull the body.
  function pedAlive(p) {
    return !!(p && p.pos && p.group && p.group.parent && p.group.visible && !p.inCar && !p._parked && !p.culled);
  }
  function carAlive(c) {
    // a PROXIED car (city/carinstances.js) is drawn by the instanced pool
    // with its own group hidden: it is on screen, so it keeps its blob
    return !!(c && c.pos && c.group && c.group.parent && (c.group.visible !== false || c._proxy));
  }

  // time-sliced acquisition: walk a small rolling window of one roster per
  // frame; anything eligible inside the gate grabs a free slot. Returns the
  // advanced cursor (cost stays bounded no matter how big the roster gets).
  function scan(list, cur, budget, k, ppx, ppz) {
    const n = list ? list.length : 0;
    if (!n) return 0;
    let i = cur % n;
    for (let t = 0; t < budget && t < n; t++) {
      if (!freeTop) break;
      const o = list[i]; i = (i + 1) % n;
      if (!o || has(o)) continue;
      if (k === 1 ? !pedAlive(o) : !carAlive(o)) continue;
      const dx = o.pos.x - ppx, dz = o.pos.z - ppz;
      if (dx * dx + dz * dz > (k === 2 ? CAR_GATE2 : GATE2)) continue;
      acquire(o, k);
    }
    return i;
  }

  function blobGroundY(x, z, objY, ignoreParent) {
    const A = CBZ.city && CBZ.city.arena;
    let g = NaN;
    if (A && A.groundDecalY) g = +A.groundDecalY(x, z);
    if (!isFinite(g) && CBZ.floorAt) g = +CBZ.floorAt(x, z);
    if (!isFinite(g)) g = 0;
    if (CBZ.groundAt) {
      let s = NaN;
      try { s = +CBZ.groundAt(x, z, objY != null ? objY + 0.45 : undefined, ignoreParent); } catch (e) { s = NaN; }
      if (isFinite(s) && s > g + 0.004) return s;
    }
    return g;
  }

  function setOrientedBlob(x, gy, z, yaw, sx, sy, objY, ignoreParent) {
    const d = 0.45;
    const gx0 = blobGroundY(x - d, z, objY, ignoreParent), gx1 = blobGroundY(x + d, z, objY, ignoreParent);
    const gz0 = blobGroundY(x, z - d, objY, ignoreParent), gz1 = blobGroundY(x, z + d, objY, ignoreParent);
    const dgx = (gx1 - gx0) / (2 * d), dgz = (gz1 - gz0) / (2 * d);
    // Reject step discontinuities (kerbs / edges) so the shadow never tilts vertically
    if (Math.abs(dgx) < 0.65 && Math.abs(dgz) < 0.65) {
      _N.set(-dgx, 1, -dgz).normalize();
      _qTilt.setFromUnitVectors(_UP, _N);
    } else {
      _qTilt.identity();
    }
    _qYaw.setFromAxisAngle(_UP, yaw);
    dum.position.set(x, gy, z);
    dum.quaternion.copy(_qTilt).multiply(_qYaw).multiply(_qBase);
    dum.scale.set(sx, sy, 1);
    dum.updateMatrix();
  }

  function lyingCenterAxis(o) {
    const ch = o && o.char;
    if (ch && ch.head && ch.parts && ch.parts.ll && ch.parts.rl) {
      if (o.group && o.group.updateMatrixWorld) o.group.updateMatrixWorld(false);
      ch.head.getWorldPosition(_vH);
      ch.parts.ll.getWorldPosition(_vL);
      ch.parts.rl.getWorldPosition(_vR);
      const px = (_vL.x + _vR.x) * 0.5, pz = (_vL.z + _vR.z) * 0.5;
      const hx = _vH.x - px, hz = _vH.z - pz;
      if (hx * hx + hz * hz > 0.04) {
        return {
          x: px + hx * 0.06,
          z: pz + hz * 0.06,
          yaw: Math.atan2(hx, hz),
        };
      }
    }
    const yw = o.char && o.char.group ? o.char.group.rotation.y : 0;
    return { x: o.pos.x, z: o.pos.z, yaw: yw };
  }

  // every held slot recomposes its quad each frame (position/yaw/scale only —
  // one Object3D compose per slot, the same cost peds/cars already pay per part).
  function updateSlots(ppx, ppz, dt) {
    _blobFrame++; CBZ.blobCast(_cast); const map = inMap(); let settled = 0;
    const turned = Math.abs(_cast.x - _at.x) + Math.abs(_cast.y - _at.y) + Math.abs(_cast.z - _at.z) > 0.02 || map !== _at.map; _at.map = map; if (turned) { _at.x = _cast.x; _at.y = _cast.y; _at.z = _cast.z; }
    for (let s = 0; s < CAP; s++) {
      const o = owner[s]; if (!o || kind[s] === 3) continue;
      if (kind[s] === 2 ? !carAlive(o) : !pedAlive(o)) { release(s); continue; }
      let x = o.pos.x, z = o.pos.z, oy = o.pos.y || 0;
      const dx = x - ppx, dz = z - ppz;
      const d2 = dx * dx + dz * dz;
      if (d2 > (kind[s] === 2 ? CAR_DROP2 : DROP2)) { release(s); continue; }   // recycle by distance
      let was = 0;
      if (kind[s] === 2) {
        // (a new one that is found standing has stood already)
        const m = Math.abs(x - px[s]) + Math.abs(z - pz[s]); was = stood[s]; stood[s] = m !== m ? (Math.abs(o.speed || 0) < 0.2 ? 9 : 0) : m > 0.012 ? 0 : stood[s] + dt; px[s] = x; pz[s] = z;
        if (map && stood[s] > STAND_T !== was > STAND_T) settled = Math.max(settled, d2 < 40 * 40 ? 2 : 1);
        // (nothing about him changes: his four quads lie as they lie)
        if (stood[s] > STAND_T + 1 && was > STAND_T + 1 && !(o._crash && (o._crash.on || o._crash.T > 0)) && !turned && (!carCast || laid[s] === (map ? 0 : 1))) continue;
      }
      if (MOBILE_BLOB && kind[s] !== 2) {
        if (d2 > 30 * 30 && ((_blobFrame ^ s) & 1) === 1) continue;
        if (Math.abs(x - lastX[s]) < 0.05 && Math.abs(z - lastZ[s]) < 0.05 && lastY[s] === lastY[s] && !(o._crash && (o._crash.on || o._crash.T > 0))) continue;
        lastX[s] = x; lastZ[s] = z; lastY[s] = oy;
      }

      if (kind[s] === 2) {
        // A van's own walkable cargo floor ends between the slope probes.
        // Exclude its platform from all five samples, keeping a trailer or
        // ramp the van rests on and the floor beneath a passenger's feet.
        const surfY = blobGroundY(x, z, oy, o.group);
        const overWater = !!(CBZ.cityWaterAt && CBZ.cityWaterAt(x, z) && surfY <= 0.25);
        const lift = Math.max(0, oy - surfY);
        if (overWater || lift > 4.5) { for (const M of [mesh, carMesh, carCast, carStand]) if (M) M.setMatrixAt(s, HIDE); continue; }
        const airScale = lift > 0.25 ? Math.max(0.25, 1 - (lift - 0.25) / 4.25) : 1;
        const dims = o.dims, C = o._crash, h = o.heading != null ? o.heading : o.group.rotation.y || 0;
        let W = (dims && dims.width) || 2.2, L = (dims && dims.length) || 4.5;
        // (a car folded at one end is that much shorter; on its side it stands on less, and beside where it stood)
        if (C) {
          L = Math.max(W * 0.8, L - (C.front || 0) - (C.rear || 0)); const al = ((C.rear || 0) - (C.front || 0)) / 2, sa = Math.sin(C.a || 0), H = (dims && dims.height) || 1.5, u = -H * 0.5 * sa; W = W * Math.abs(Math.cos(C.a || 0)) + H * Math.abs(sa);
          x += Math.sin(h) * al + Math.cos(h) * u; z += Math.cos(h) * al - Math.sin(h) * u;
        }
        const M = carMesh || mesh, big = carMesh ? 1.16 : 1.06;
        setOrientedBlob(x, surfY + 0.045, z, h, W * big * airScale, L * (carMesh ? 1.05 : 1.02) * airScale, oy, o.group);
        M.setMatrixAt(s, dum.matrix); if (carMesh) mesh.setMatrixAt(s, HIDE);
        if (carCast) {
          const H = ((dims && dims.height) || 1.5), stands = map && stood[s] > STAND_T, k = Math.min(3, _cast.z / 1.78) * H, fx = _cast.x * k, fz = _cast.y * k, sh = Math.sin(h), ch = Math.cos(h);
          laid[s] = stands ? Math.max(0, laid[s] - dt * 3) : Math.min(airScale, laid[s] + dt * 3); carCast.geometry.attributes.aDark.needsUpdate = true;
          if (laid[s] > 0.01 && _cast.w > 0.02) {
            carBox.setXYZW(s, W / 2, L / 2, fx * ch - fz * sh, fx * sh + fz * ch); carBox.needsUpdate = true;
            dum.position.set(x + _cast.x * lift * _cast.z / 1.78, surfY + 0.05, z + _cast.y * lift * _cast.z / 1.78); dum.scale.set(1, 1, 1); dum.updateMatrix(); carCast.setMatrixAt(s, dum.matrix);
          } else carCast.setMatrixAt(s, HIDE);
          if (stands) { dum.position.set(x, oy > surfY ? oy : surfY, z); dum.quaternion.copy(_qTilt).multiply(_qYaw); dum.scale.set(W, H, L); dum.updateMatrix(); carStand.setMatrixAt(s, dum.matrix); } else carStand.setMatrixAt(s, HIDE);
        }
        continue;
      }

      // Ped/cop: hide ground blob when sitting in furniture or lying on a raised bed/lounger
      const bed = o._propBed;
      const raisedBed = !!(bed && (bed.top != null ? (bed.top - (bed.y || 0)) > 0.14 : false));
      const bfBed = !!(o._bf && o._bf.on && o._bf.bedTop);
      if (raisedBed || bfBed || o._propSeat || (o.char && o.char.sitting)) {
        mesh.setMatrixAt(s, HIDE); if (manMesh) { manMesh.setMatrixAt(s, HIDE); castMesh.setMatrixAt(s, HIDE); }
        continue;
      }

      const isPropLie = !!(o._propLie || (o.char && o.char.lying));
      const fallDown = !!(o.char && o.char.fall && o.char.fall.on && o.char.fall.phase !== "getup" &&
        o.char.fall.variant !== "kneel" && o.char.fall.variant !== "liver");
      const isLying = !!(o.dead || o.ko > 0 || isPropLie || fallDown || (o._bf && o._bf.on));

      let yaw = 0, sx = 0.82, sy = 0.78, gyOff = 0.045;      // (a road is drawn some centimetres over the floor: at one centimetre nobody on tarmac had any dark under him)
      if (isLying) {
        const ca = lyingCenterAxis(o);
        x = ca.x; z = ca.z; yaw = ca.yaw;
      }
      let surfY = blobGroundY(x, z, oy);
      const bfTowel = o._bf && o._bf.towelTop;
      if (bed && bed.kind === "towel" && bed.top != null) {
        // towel quad is drawn at bed.y + 0.012 (bed.top is +0.02): sit 4 mm over the cloth, never floating
        surfY = Math.max(surfY, bed.top - 0.008);
        gyOff = 0.004;
      } else if (bfTowel && Math.hypot(x - bfTowel.x, z - bfTowel.z) <= bfTowel.r) {
        // dead/downed sunbather who died right on a beach towel: keep contact shadow 4 mm over the cloth
        surfY = Math.max(surfY, bfTowel.top);
        gyOff = 0.004;
      }
      // Never float a ground shadow over open water, or far below an airborne body
      const overWater = !!(CBZ.cityWaterAt && CBZ.cityWaterAt(x, z) && surfY <= 0.25);
      const lift = Math.max(0, oy - surfY);
      if (overWater || lift > 4.5) {
        mesh.setMatrixAt(s, HIDE); if (manMesh) { manMesh.setMatrixAt(s, HIDE); castMesh.setMatrixAt(s, HIDE); }
        continue;
      }
      const airScale = lift > 0.25 ? Math.max(0.25, 1 - (lift - 0.25) / 4.25) : 1;
      if (isPropLie) {
        // Sunbather / sleeper on flat ground or towel: tight subtle contact under torso & legs
        sx = 0.56 * airScale;
        sy = 1.48 * airScale;
      } else if (isLying) {
        // Corpse / downed body: realistic human contact footprint aligned with actual body
        sx = 0.72 * airScale;
        sy = 1.68 * airScale;
      } else {
        // Standing / walking ped: tight contact shadow directly under the feet
        const ss = (0.82 + Math.min(1, (o.speed || 0) * 0.15) * 0.12) * airScale;
        sx = ss; sy = ss * 0.94;
      }
      setOrientedBlob(x, surfY + gyOff, z, yaw, sx, sy, oy);
      const M1 = manMesh && !isPropLie ? manMesh : mesh; M1.setMatrixAt(s, dum.matrix); if (manMesh) (M1 === manMesh ? mesh : manMesh).setMatrixAt(s, HIDE);
      if (castMesh) {
        if (isLying || lift > 1.2 || !(_cast.w > 0.02)) castMesh.setMatrixAt(s, HIDE);
        else { const n = o.child ? 0.7 : 1, L = _cast.z * n; setOrientedBlob(x + _cast.x * L * 0.5, surfY + gyOff + 0.002, z + _cast.y * L * 0.5, Math.atan2(-_cast.x, -_cast.y), CAST_W * n, L, oy); castMesh.setMatrixAt(s, dum.matrix); }
      }
    }
    for (const q of loose) {
      if (q.slot < 0) { if (!freeTop) continue; q.slot = free[--freeTop]; owner[q.slot] = q; kind[q.slot] = 3; }
      if (q.obj && q.obj.parent) { q.x = q.obj.position.x; q.y = q.obj.position.y; q.z = q.obj.position.z; q.at = true; } else q.obj = null;
      const gy = q.at ? blobGroundY(q.x, q.z, q.y) : 0, up = q.y - gy; if (!q.at || up > 2.5) { (carMesh || mesh).setMatrixAt(q.slot, HIDE); continue; }
      const k = q.r * 2.3 * Math.max(0.5, 1 - Math.max(0, up - q.r) * 0.3); setOrientedBlob(q.x, gy + 0.045, q.z, 0, k, k, q.y); (carMesh || mesh).setMatrixAt(q.slot, dum.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true; for (const M of [carMesh, manMesh, castMesh, carCast, carStand]) if (M) M.instanceMatrix.needsUpdate = true;
    if (settled && CBZ.requestShadowUpdate) CBZ.requestShadowUpdate(false);      // let the normal throttled shadow cadence refresh without forced stalls
  }

  // after vehicles resolve (37.x/38) and peds move (34): blobs ride THIS
  // frame's final positions, never last frame's.
  CBZ.onUpdate(38.5, function (dt) {
    const g = CBZ.game;
    if (!g || g.mode !== "city") {
      if (mesh && mesh.visible) { mesh.visible = false; for (const M of [carMesh, manMesh, castMesh, carCast, carStand]) if (M) M.visible = false; freeAll(); }   // city-gated: other modes never see it
      return;
    }
    if (!built) build();
    if (!mesh) return;
    mesh.visible = true; for (const M of [carMesh, manMesh, castMesh, carCast, carStand]) if (M) M.visible = true;
    const P = CBZ.player; if (!P || !P.pos) return;
    // soft sun, soft contact: fade the SHARED material with the night clock —
    // one uniform write also tunes the crowd's instanced shadow layer.
    const mat = CBZ._blobShadowMat;
    if (mat) mat.opacity = 1 - 0.55 * (CBZ.nightAmount || 0); if (carMat) carMat.opacity = 1 - 0.3 * (CBZ.nightAmount || 0); if (CBZ._personSpotMat) CBZ._personSpotMat.opacity = CBZ.spotDark(); if (castMat) castMat.opacity = _cast.w; if (carCast) carCast.material.opacity = _cast.w;
    const ppx = P.pos.x, ppz = P.pos.z;
    updateSlots(ppx, ppz, dt > 0 ? Math.min(dt, 0.1) : 0.016);
    pedCur = scan(CBZ.cityPeds, pedCur, PED_SCAN, 1, ppx, ppz);
    copCur = scan(CBZ.cityCops, copCur, COP_SCAN, 1, ppx, ppz);
    carCur = scan(CBZ.cityCars, carCur, CAR_SCAN, 2, ppx, ppz);
  });
})();
