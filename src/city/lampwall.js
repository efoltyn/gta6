/* ============================================================
   city/lampwall.js — A STREET LAMP LIGHTS THE WALL BEHIND IT. (Gang City, Frontier)

   Eight lamps are lights (city/props.js: the eight nearest you), and they light
   walls, cars and people. Every other lamp of the street is a bright glass and a
   pool on the road, and the house front three metres behind it stood as black as
   one with no lamp at all: from fifty metres on a street was a row of spots on
   the ground between nothing.

   So every lamp has a patch of its own light on the one wall it stands before,
   and there it is what such a lamp throws there: a hooded lamp shines down, so it
   is brightest a little under the head and gone over it; the nearer the wall the
   smaller and the brighter. It ends where the wall ends. It is there always, as
   the pool on the road is, and one of the eight only adds to it what is close
   (a lamp of theirs gives a wall six metres off three steps of 255): so nothing
   jumps when a lamp becomes one of them. A lamp shot out or knocked over takes
   its patch along, and so does a house that comes down.

   COST: one mesh, one draw, two triangles a lamp, for the nearest ones. It is
   filled again when you have gone twenty metres; twice a second it is asked which
   lamps are out, and only what changed is written. No light object.
   PUBLIC: CBZ.lampWall = { count(), list(), step(dt), wallOf(lamp, lots) }
   LOAD: after city/props.js, city/shopglow.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = typeof window !== "undefined" && window.CBZ, THREE = typeof window !== "undefined" && window.THREE;
  if (!CBZ || !THREE || CBZ.lampWall) return;
  const CFG = CBZ.CONFIG || (CBZ.CONFIG = {}); if (CFG.LAMP_WALL == null) CFG.LAMP_WALL = true;
  const PHONE = !!CBZ.isMobileDevice, MAX = PHONE ? 72 : 160, FAR = PHONE ? 130 : 190, MOVED = 20, OFF = 0.16, REACH = 11, CELL = 32;
  let world = null, mesh = null, tint = null, shape = null, cells = null, lotsN = -1, at = null, acc = 0, age = 0, on = -1; const shown = [];

  const VERT = ["uniform float uR;", "attribute vec4 aTint;", "attribute vec4 aLamp;", "varying vec4 vTint;", "varying vec4 vLamp;", "varying vec2 vM;", "varying vec2 vUv2;",
    "void main() {", "  vTint = aTint; vLamp = aLamp;", "  vUv2 = position.xy * 2.0;",
    "  vec2 sc = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));", "  vM = position.xy * sc;",
    "  vTint.a *= 1.0 - smoothstep(0.6, 1.0, distance(cameraPosition.xz, (modelMatrix * instanceMatrix[3]).xz) / uR);",
    "  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);", "}"].join("\n");
  /* aLamp: where the lamp hangs, in the patch's own metres from its middle (x along the wall, y up), how far before the
     wall it hangs, and how far the patch reaches to the sides. THE LAW IS THE REAL LAMP'S (core/renderer.js
     LAMP_DECAY.hood, props.js: nothing past 18 m, nothing over the hood): on a wall, R metres off, (D / R) / R^2.1.
     Written after tone mapping like the road's pools (street_hardware.js), so it is rounded off at the top as the
     picture is: a wall four metres off takes 40 of 255, one beside the pole 80, one across a wide road 6. */
  const FRAG = ["uniform float uI;", "varying vec4 vTint;", "varying vec4 vLamp;", "varying vec2 vM;", "varying vec2 vUv2;",
    "void main() {", "  vec2 d = vM - vLamp.xy;", "  float v = -d.y, D = vLamp.z;", "  if (v <= 0.0 || vTint.a <= 0.0) discard;",
    "  float R2 = dot(d, d) + D * D, w = max(0.0, 1.0 - R2 * R2 / 104976.0);",
    "  float e = 5.5 * D * pow(R2, -1.55) * w * w;",
    "  float a = 0.34 * (1.0 - exp(-e / 0.34)) * smoothstep(0.0, 1.1, v) * (1.0 - smoothstep(0.6, 1.0, abs(d.x) / vLamp.w));",
    "  gl_FragColor = vec4(vTint.rgb * (a * vTint.a * uI), 1.0);", "}"].join("\n");

  // ---------------------------------------------------------------- the wall a lamp stands before
  function lotCells(A) {
    const L = A.lots || [], X = A.shopLots || [], n = L.length + X.length; if (cells && lotsN === n) return false; lotsN = n; cells = new Map(); const seen = new Set();
    for (const a of [L, X, A.homeLots || []]) for (const l of a) { if (!l || seen.has(l) || !l.building) continue; seen.add(l); const k = Math.floor(l.cx / CELL) + "," + Math.floor(l.cz / CELL), c = cells.get(k); if (c) c.push(l); else cells.set(k, [l]); }
    return true;
  }
  /* The nearest house front that looks at the lamp and has it before itself, or null: { x, z, ry, y0, w, h, u, v, D, l } the
     patch's middle and turn, its foot, its size, the lamp in it. `lots`: which houses to ask. */
  function wallOf(c, lots) {
    let best = null, bd = REACH;
    for (const l of lots) {
      const b = l.building; if (!b || !b.group || !(b.w > 0 && b.d > 0) || b._down || l.demolished) continue;
      const ox = Number.isFinite(b.ox) ? b.ox : l.cx, oz = Number.isFinite(b.oz) ? b.oz : l.cz, a = +b.frameYaw || 0, C = Math.cos(a), S = Math.sin(a), dx = c.x - ox, dz = c.z - oz, X = dx * C - dz * S, Z = dx * S + dz * C;
      if (Math.abs(X) < b.w / 2 && Math.abs(Z) < b.d / 2) return null;       // (it hangs in a room)
      for (let f = 0; f < 4; f++) {                                 // the four fronts: out along +z, +x, -z, -x
        const side = f & 1, s = f < 2 ? 1 : -1, half = (side ? b.w : b.d) / 2, wide = (side ? b.d : b.w) / 2, D = (side ? X : Z) * s - half, t = side ? -Z * s : X * s;
        if (D < 0.5 || D >= bd || Math.abs(t) > wide + 4) continue;
        const y0 = Number.isFinite(b.oy) ? b.oy : b.baseY || 0, top = Math.min(y0 + (b.storeys > 0 ? b.storeys * (b.FH || 3.4) : b.h || 3.4) + 0.2, c.y + 0.1); if (top - y0 < 1.6) continue;
        const r = Math.min(12, 3 + D * 1.7), u0 = Math.max(-wide + 0.1, t - r), u1 = Math.min(wide - 0.1, t + r); if (u1 - u0 < 0.8) continue;
        const mid = (u0 + u1) / 2, out = half + OFF, lx = side ? out * s : mid * s, lz = side ? -mid * s : out * s;
        bd = D; best = { x: ox + lx * C + lz * S, z: oz - lx * S + lz * C, ry: a + f * Math.PI / 2, y0: y0, w: u1 - u0, h: top - y0, u: t - mid, v: c.y - (y0 + top) / 2, D: Math.max(0.6, D - OFF), r: r, l: l };
      }
    }
    return best;
  }
  function wallFor(c) {
    if (c._wall !== undefined && c._wallN === lotsN && (c._wall || c._wallT > age)) return c._wall;      // (a shell that did not stand yet is asked for again a little later)
    const L = [], i = Math.floor(c.x / CELL), k = Math.floor(c.z / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = cells.get((i + a) + "," + (k + b)); if (q) for (const l of q) L.push(l); }
    c._wallN = lotsN; c._wallT = age + 12; return (c._wall = wallOf(c, L));
  }

  // ---------------------------------------------------------------- the one mesh
  function build(root) {
    const g = new THREE.PlaneGeometry(1, 1); tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); shape = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); g.setAttribute("aTint", tint); g.setAttribute("aLamp", shape);
    const m = new THREE.ShaderMaterial({ uniforms: { uI: { value: 0 }, uR: { value: 60 } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    if (CBZ.smokeAir) CBZ.smokeAir.own(m);
    mesh = new THREE.InstancedMesh(g, m, MAX); mesh.name = "lamp-walls"; mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false; mesh.renderOrder = 4; mesh.visible = false; mesh.userData.terrain = mesh.userData.roadPaint = mesh.userData.dynamic = true; root.add(mesh);
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(), COL = new THREE.Color();
  function fill(A, cam) {
    const L = A._lightCandidates || [], near = [];
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (c.kind !== "lamp") continue; const dx = c.x - cam.x, dz = c.z - cam.z, d = dx * dx + dz * dz; if (d < FAR * FAR) near.push([d, c]); }
    near.sort(function (a, b) { return a[0] - b[0]; }); shown.length = 0; let last = FAR * FAR;
    for (let i = 0; i < near.length; i++) {
      if (shown.length >= MAX) { last = near[i][0]; break; }
      const c = near[i][1], w = wallFor(c); if (!w) continue; const n = shown.length, o = n * 4;
      M.compose(P3.set(w.x, w.y0 + w.h / 2, w.z), Q.setFromAxisAngle(UP, w.ry), S3.set(w.w, w.h, 1)); mesh.setMatrixAt(n, M);
      shape.array[o] = w.u; shape.array[o + 1] = w.v; shape.array[o + 2] = w.D; shape.array[o + 3] = w.r + Math.max(0, Math.abs(w.u) - w.w / 2);
      COL.setHex(c.hex || 0xffc88a); if (COL.convertLinearToSRGB && THREE.ColorManagement && THREE.ColorManagement.enabled) COL.convertLinearToSRGB(); tint.array[o] = COL.r; tint.array[o + 1] = COL.g; tint.array[o + 2] = COL.b; tint.array[o + 3] = -1;      // (display values, as the pools')
      shown.push({ c: c, w: w });
    }
    R1 = Math.max(40, Math.sqrt(last) - MOVED);      // (gone, softly, before the next is put up or this one taken down)
    mesh.count = shown.length; mesh.instanceMatrix.needsUpdate = shape.needsUpdate = tint.needsUpdate = true; at = { x: cam.x, z: cam.z };
  }
  let R1 = 60;
  // which of them burn
  function state() {
    let turned = false;
    for (let i = 0; i < shown.length; i++) {
      const c = shown[i].c, l = shown[i].w.l, k = c.dead || c.ref && (c.ref.broken || c.ref.out) || l.demolished || l.building._down ? 0 : Math.min(1.4, c.k || 1);
      if (tint.array[i * 4 + 3] !== k) { tint.array[i * 4 + 3] = k; turned = true; }
    }
    if (turned) tint.needsUpdate = true;
  }
  function step(dt) {
    const g = CBZ.game, A = g && g.mode === "city" && CFG.LAMP_WALL !== false && CBZ.city && CBZ.city.arena, n = Math.max(0, Math.min(1, ((CBZ.litAmount || 0) - 0.1) / 0.9));
    if (!A || !A.root || !A._lightCandidates) { if (mesh) mesh.visible = false; return; }
    if (A !== world) { if (mesh) { if (mesh.parent) mesh.parent.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); } mesh = null; world = A; cells = null; lotsN = -1; at = null; age = 0; shown.length = 0; on = -1; }
    if (n <= 0.02) { if (mesh) mesh.visible = false; return; }
    if (!mesh) build(A.root);
    if (Math.abs(n - on) > 0.01) { on = n; mesh.material.uniforms.uI.value = n; }
    mesh.visible = shown.length > 0;
    const uR = mesh.material.uniforms.uR; uR.value = R1 < uR.value ? R1 : Math.min(R1, uR.value + 30 * (dt || 0));
    age += dt || 0; if ((acc += dt || 0) < 0.45) return; acc = 0;
    const cam = CBZ.camera && CBZ.camera.position; if (!cam) return;
    if (lotCells(A) || !at || Math.hypot(cam.x - at.x, cam.z - at.z) > MOVED || age - (at.t || 0) > 9) { fill(A, cam); at.t = age; }
    state(); mesh.visible = shown.length > 0;
  }
  if (CBZ.onAlways) CBZ.onAlways(7.45, step);
  CBZ.lampWall = { count: function () { return shown.length; }, list: function () { return shown; }, step: step, wallOf: wallOf, mesh: function () { return mesh; } };
})();
